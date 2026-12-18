import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeArtifacts } from '../src/cli.js';
import type { ReproResult } from '../src/run.js';

function makeResult(overrides: Partial<ReproResult> = {}): ReproResult {
  return {
    verdict: 'not_reproduced',
    steps: [],
    spec: '',
    screenshot: '',
    expected: '',
    actual: '',
    stats: {
      turns: 0,
      actions: 0,
      seconds: 0,
      agent: { turns: 0, actions: 0, seconds: 0 },
      verification: { runs: 0, seconds: 0 },
      promptTokens: 0,
      completionTokens: 0,
      tokens: 0,
      cost: 0,
      model: '',
      models: [],
      llmCalls: 0,
    },
    trace: [],
    ...overrides,
  };
}

describe('writeArtifacts', () => {
  it('removes stale artifacts that the current result does not produce', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'provenbug-out-'));
    try {
      await writeFile(path.join(dir, 'repro.spec.ts'), 'old spec', 'utf8');
      await writeFile(path.join(dir, 'screenshot.png'), 'old shot');
      await writeArtifacts(
        dir,
        makeResult({ screenshot: `data:image/png;base64,${Buffer.from('new').toString('base64')}` }),
      );
      await expect(stat(path.join(dir, 'repro.spec.ts'))).rejects.toThrow();
      expect(await readFile(path.join(dir, 'screenshot.png'), 'utf8')).toBe('new');
      expect(JSON.parse(await readFile(path.join(dir, 'result.json'), 'utf8')).verdict).toBe(
        'not_reproduced',
      );

      await writeArtifacts(dir, makeResult({ screenshot: '' }));
      await expect(stat(path.join(dir, 'screenshot.png'))).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
