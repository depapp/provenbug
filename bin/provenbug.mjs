#!/usr/bin/env node
import 'tsx/esm';
const { main } = await import('../src/cli.ts');
await main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
