import { runAgent, type AgentResult, type AgentState, type RepairInfo } from './agent.js';
import { BrowserSession, type ActionRecord } from './browser.js';
import type { Llm, LlmCallRecord } from './llm.js';
import { generateSpec, rewriteSpecOrigin } from './testgen.js';
import { replaySpec, verifySpec, type VerifyResult } from './verify.js';

export type Verdict = 'proven' | 'not_reproduced' | 'unproven';

export type Phase =
  | 'reproducing'
  | 'replaying'
  | 'verifying'
  | 'proven'
  | 'not_reproduced'
  | 'unverified';

export interface PhaseStats {
  steps: number;
  seconds: number;
}

export interface ModelUsage {
  model: string;
  calls: number;
}

export interface Stats {
  steps: number;
  seconds: number;
  agent: PhaseStats;
  verification: PhaseStats;
  promptTokens: number;
  completionTokens: number;
  tokens: number;
  cost: number;
  model: string;
  models: ModelUsage[];
  llmCalls: number;
}

export interface FixedBuildResult {
  url: string;
  passes: boolean;
}

export interface ReproResult {
  verdict: Verdict;
  steps: ActionRecord[];
  spec: string;
  screenshot: string;
  expected: string;
  actual: string;
  stats: Stats;
  tried?: string[];
  missing?: string;
  verification?: VerifyResult;
  fixedBuild?: FixedBuildResult;
}

export type ProgressEvent =
  | { type: 'start'; url: string; report: string }
  | { type: 'phase'; phase: Phase; run?: number; total?: number }
  | {
      type: 'step';
      step: number;
      actionNumber?: number;
      description: string;
      tool: string;
      args: Record<string, unknown>;
      observation: string;
      model: string;
      ms: number;
      screenshot?: string;
      phase?: 'reproduce' | 'repair';
      repair?: boolean;
    }
  | { type: 'spec'; spec: string; expected?: string; actual?: string }
  | { type: 'verify'; attempt: number; result: VerifyResult }
  | { type: 'fixed'; passes: boolean; seconds: number }
  | { type: 'error'; message: string }
  | { type: 'verdict'; result: ReproResult };

export interface RunOptions {
  url: string;
  report: string;
  llm: Llm;
  fixedUrl?: string;
  onEvent?: (event: ProgressEvent) => void | Promise<void>;
}

function roundSeconds(ms: number): number {
  return Number((ms / 1000).toFixed(2));
}

function buildStats(
  records: LlmCallRecord[],
  agentSteps: number,
  agentMs: number,
  verificationSteps: number,
  verificationMs: number,
  startedAt: number,
): Stats {
  const promptTokens = records.reduce((sum, record) => sum + record.promptTokens, 0);
  const completionTokens = records.reduce((sum, record) => sum + record.completionTokens, 0);
  const modelCounts = new Map<string, number>();
  for (const record of records) {
    const name = record.model || 'unknown';
    modelCounts.set(name, (modelCounts.get(name) ?? 0) + 1);
  }
  const models = [...modelCounts.entries()].map(([model, calls]) => ({ model, calls }));
  return {
    steps: agentSteps + verificationSteps,
    seconds: roundSeconds(Date.now() - startedAt),
    agent: { steps: agentSteps, seconds: roundSeconds(agentMs) },
    verification: { steps: verificationSteps, seconds: roundSeconds(verificationMs) },
    promptTokens,
    completionTokens,
    tokens: promptTokens + completionTokens,
    cost: records.reduce((sum, record) => sum + record.cost, 0),
    model: models.map((entry) => entry.model).join(', '),
    models,
    llmCalls: records.length,
  };
}

export async function runRepro(options: RunOptions): Promise<ReproResult> {
  const { url, report, llm, fixedUrl, onEvent } = options;
  const startedAt = Date.now();
  let records: LlmCallRecord[] = [];
  let agentSteps = 0;
  let agentMs = 0;
  let verificationSteps = 0;
  let verificationMs = 0;
  let lastScreenshot = '';

  const emit = async (event: ProgressEvent): Promise<void> => {
    if (onEvent) await onEvent(event);
  };

  await emit({ type: 'start', url, report });
  await emit({ type: 'phase', phase: 'reproducing' });

  const browser = await BrowserSession.launch();
  const captureScreenshot = async (): Promise<void> => {
    try {
      lastScreenshot = await browser.screenshot();
    } catch {
      lastScreenshot = lastScreenshot || '';
    }
  };

  const checkFixedBuild = async (spec: string, assertion: string): Promise<FixedBuildResult | undefined> => {
    if (!fixedUrl) return undefined;
    const fixedStarted = Date.now();
    try {
      const rewritten = rewriteSpecOrigin(spec, url, fixedUrl);
      const fixedVerification = await verifySpec(rewritten, assertion, { runs: 1 });
      verificationSteps += fixedVerification.runs.length;
      const outcome = fixedVerification.runs[0];
      const passes = Boolean(outcome && outcome.kind === 'passed');
      await emit({ type: 'fixed', passes, seconds: roundSeconds(Date.now() - fixedStarted) });
      return { url: fixedUrl, passes };
    } finally {
      verificationMs += Date.now() - fixedStarted;
    }
  };

  try {
    await browser.open(url);
    let agentState: AgentState | undefined;
    let repairInfo: RepairInfo | undefined;

    for (let attemptNumber = 1; attemptNumber <= 2; attemptNumber++) {
      const phase: 'reproduce' | 'repair' = attemptNumber === 1 ? 'reproduce' : 'repair';
      if (phase === 'repair') {
        await emit({ type: 'phase', phase: 'reproducing' });
      }

      const agentStarted = Date.now();
      const agent: AgentResult = await runAgent({
        llm,
        browser,
        url,
        report,
        state: agentState,
        repair: phase === 'repair' ? repairInfo : undefined,
        phase,
        onStep: async (event) => {
          let screenshot: string | undefined;
          if (onEvent) {
            try {
              screenshot = await browser.screenshot();
              lastScreenshot = screenshot;
            } catch {
              screenshot = undefined;
            }
          }
          await emit({
            type: 'step',
            step: event.step,
            actionNumber: event.actionNumber,
            description: event.description,
            tool: event.tool,
            args: event.args,
            observation: event.observation,
            model: event.model,
            ms: event.ms,
            screenshot,
            phase: event.phase,
            repair: event.repair,
          });
        },
      });
      agentMs += Date.now() - agentStarted;
      agentState = agent.state;
      records = agent.records;
      agentSteps = agent.steps;
      const allSteps = [...browser.steps];

      if (!agent.reproduced) {
        await captureScreenshot();
        const result: ReproResult = {
          verdict: 'not_reproduced',
          steps: allSteps,
          spec: '',
          screenshot: lastScreenshot,
          expected: '',
          actual: '',
          stats: buildStats(records, agentSteps, agentMs, verificationSteps, verificationMs, startedAt),
          tried: agent.tried,
          missing: agent.missing,
        };
        await emit({ type: 'phase', phase: 'not_reproduced' });
        await emit({ type: 'verdict', result });
        return result;
      }

      const steps = agent.selectedSteps
        .map((number) => allSteps[number - 1])
        .filter((step): step is ActionRecord => step !== undefined);
      const spec = generateSpec({ startUrl: url, steps, assertion: agent.assertion });
      await emit({ type: 'spec', spec, expected: agent.expected, actual: agent.actual });
      await emit({ type: 'phase', phase: 'replaying' });

      const verificationStarted = Date.now();
      let verification: VerifyResult;
      try {
        const replay = await replaySpec(spec, agent.assertion);
        verificationSteps += 1;
        if (!replay.ok) {
          verification = {
            proven: false,
            runs: [replay.outcome],
            error: replay.error,
          };
        } else {
          await emit({ type: 'phase', phase: 'verifying', run: 1, total: 3 });
          verification = await verifySpec(spec, agent.assertion, {
            onRun: async (_outcome, runNumber, total) => {
              await emit({ type: 'phase', phase: 'verifying', run: runNumber, total });
            },
          });
          verificationSteps += verification.runs.length;
        }
        await emit({ type: 'verify', attempt: attemptNumber, result: verification });
      } finally {
        verificationMs += Date.now() - verificationStarted;
        await captureScreenshot();
      }

      if (verification.proven) {
        const fixedBuild = await checkFixedBuild(spec, agent.assertion);
        const result: ReproResult = {
          verdict: 'proven',
          steps,
          spec,
          screenshot: lastScreenshot,
          expected: agent.expected,
          actual: agent.actual,
          stats: buildStats(records, agentSteps, agentMs, verificationSteps, verificationMs, startedAt),
          verification,
          fixedBuild,
        };
        await emit({ type: 'phase', phase: 'proven' });
        await emit({ type: 'verdict', result });
        return result;
      }

      if (attemptNumber === 1) {
        repairInfo = {
          assertion: agent.assertion,
          spec,
          error: verification.error ?? 'Verification failed',
        };
        continue;
      }

      const result: ReproResult = {
        verdict: 'unproven',
        steps,
        spec,
        screenshot: lastScreenshot,
        expected: agent.expected,
        actual: agent.actual,
        stats: buildStats(records, agentSteps, agentMs, verificationSteps, verificationMs, startedAt),
        verification,
      };
      await emit({ type: 'phase', phase: 'unverified' });
      await emit({ type: 'verdict', result });
      return result;
    }
  } finally {
    await browser.close();
  }

  throw new Error('Reproduction loop ended without a result');
}
