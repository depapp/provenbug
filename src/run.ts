import { runAgent, type AgentResult, type AgentState, type RepairInfo, type TraceTurn } from './agent.js';
import { BrowserSession, type ActionRecord } from './browser.js';
import type { IssueDetails, PostingPermission } from './github.js';
import type { Llm, LlmCallRecord } from './llm.js';
import { generateSpec, rewriteSpecOrigin } from './testgen.js';
import { verifySpec, type VerifyResult } from './verify.js';

export type Verdict = 'proven' | 'not_reproduced' | 'unproven';

export type Phase =
  | 'reproducing'
  | 'replaying'
  | 'verifying'
  | 'proven'
  | 'not_reproduced'
  | 'unverified';

export interface PhaseStats {
  turns: number;
  actions: number;
  seconds: number;
}

export interface ModelUsage {
  model: string;
  calls: number;
}

export interface Stats {
  turns: number;
  actions: number;
  seconds: number;
  agent: PhaseStats;
  verification: { runs: number; seconds: number };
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
  trace: TraceTurn[];
  tried?: string[];
  missing?: string;
  verification?: VerifyResult;
  fixedBuild?: FixedBuildResult;
  comment?: string;
}

export type ProgressEvent = (
  | { type: 'start'; url: string; report: string; issue?: IssueDetails; post?: PostingPermission }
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
  | { type: 'screenshot'; screenshot: string }
  | { type: 'fixed'; passes: boolean; seconds: number }
  | { type: 'error'; message: string }
  | { type: 'verdict'; result: ReproResult }
) & { at?: number };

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
  agentActions: number,
  agentMs: number,
  verificationRuns: number,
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
  const turns = records.length;
  return {
    turns,
    actions: agentActions,
    seconds: roundSeconds(Date.now() - startedAt),
    agent: { turns, actions: agentActions, seconds: roundSeconds(agentMs) },
    verification: { runs: verificationRuns, seconds: roundSeconds(verificationMs) },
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
  let agentActions = 0;
  let agentMs = 0;
  let verificationRuns = 0;
  let verificationMs = 0;
  let trace: TraceTurn[] = [];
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

  const checkFixedBuild = async (
    spec: string,
    assertion: string,
  ): Promise<{ result: FixedBuildResult; seconds: number } | undefined> => {
    if (!fixedUrl) return undefined;
    const fixedStarted = Date.now();
    const rewritten = rewriteSpecOrigin(spec, url, fixedUrl);
    const replay = await browser.replay(rewritten, assertion);
    verificationRuns += 1;
    return {
      result: { url: fixedUrl, passes: replay.outcome.kind === 'passed' && !replay.outcome.failed },
      seconds: roundSeconds(Date.now() - fixedStarted),
    };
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
      agentActions = agent.actions;
      trace = agent.trace;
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
          stats: buildStats(records, agentActions, agentMs, verificationRuns, verificationMs, startedAt),
          trace,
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
      let fixedCheck: { result: FixedBuildResult; seconds: number } | undefined;
      try {
        const replay = await browser.replay(spec, agent.assertion, {
          onScreenshot: async (screenshot) => {
            lastScreenshot = screenshot;
            await emit({ type: 'screenshot', screenshot });
          },
        });
        verificationRuns += 1;
        if (!replay.ok) {
          verification = {
            proven: false,
            runs: [replay.outcome],
            error: replay.error,
          };
        } else {
          await emit({ type: 'phase', phase: 'verifying', run: 1, total: 3 });
          const verifyPromise = verifySpec(spec, agent.assertion, {
            onRun: async (_outcome, runNumber, total) => {
              await emit({ type: 'phase', phase: 'verifying', run: runNumber, total });
            },
          });
          const fixedPromise = checkFixedBuild(spec, agent.assertion);
          const [verified, fixed] = await Promise.all([verifyPromise, fixedPromise]);
          verification = verified;
          verificationRuns += verification.runs.length;
          fixedCheck = fixed;
        }
        await emit({ type: 'verify', attempt: attemptNumber, result: verification });
      } finally {
        verificationMs += Date.now() - verificationStarted;
      }

      const fixedFailed = Boolean(verification.proven && fixedCheck && !fixedCheck.result.passes);
      if (verification.proven && !fixedFailed) {
        const fixedBuild = fixedCheck?.result;
        if (fixedCheck) {
          await emit({ type: 'fixed', passes: fixedCheck.result.passes, seconds: fixedCheck.seconds });
        }
        const result: ReproResult = {
          verdict: 'proven',
          steps,
          spec,
          screenshot: lastScreenshot,
          expected: agent.expected,
          actual: agent.actual,
          stats: buildStats(records, agentActions, agentMs, verificationRuns, verificationMs, startedAt),
          trace,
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
          error: fixedFailed
            ? 'The generated test failed on the buggy build but also failed on the fixed build, so it does not prove the bug. Select the steps that actually reach the buggy state and assert the behaviour that changes on the fix.'
            : (verification.error ?? 'Verification failed'),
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
        stats: buildStats(records, agentActions, agentMs, verificationRuns, verificationMs, startedAt),
        trace,
        verification,
        fixedBuild: fixedCheck?.result,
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
