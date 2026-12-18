# ProvenBug: build notes for coding agents

ProvenBug turns a bug report into a failing Playwright test. Keep the code small, typed and readable. Comments only where the code is not obvious.

## Stack
- Node 22, TypeScript (ESM, strict), run with `tsx`. Tests with `vitest`. Browser with `playwright` (chromium).
- The LLM is called through the OpenAI-compatible Fireworks endpoint with plain `fetch` (no SDK):
  `PROVENBUG_BASE_URL` (default `https://api.fireworks.ai/inference/v1`), `FIREWORKS_API_KEY`, `PROVENBUG_MODEL` (default `auto`, the Nexus router).
  Never write a key into a file. `.env` is git-ignored; ship `.env.example`.

## Layout
- `src/llm.ts`      chat-completions call with tools, retries on 429/5xx, records per-call model, tokens, cost (`usage.cost`) and latency.
- `src/browser.ts`  Playwright session: `snapshot()` returns a compact numbered list of visible interactive and text elements (role, name, value) each with a stable ref; actions `goto`, `click(ref)`, `fill(ref,text)`, `select(ref,value)`, `press(key)`, `read()`. Every action records the Playwright locator code that reproduces it (prefer getByRole/getByLabel/getByText/getByTestId; fall back to CSS), and captures console errors and failed requests.
- `src/agent.ts`    tool-calling loop (max 25 steps). Tools: the browser actions, `conclude_reproduced({expected, actual, assertion})` and `conclude_not_reproduced({tried, missing})`. `assertion` is one Playwright `expect(...)` line stating the EXPECTED behaviour, so it fails while the bug exists.
- `src/testgen.ts`  builds a standalone `@playwright/test` spec from the recorded steps plus the assertion.
- `src/verify.ts`   runs the generated spec 3 times with the Playwright test runner (JSON reporter). Verdict `proven` only if all 3 runs fail AND fail on the final assertion line, not on an earlier step (a broken selector is not a proven bug). If verification fails, feed the error back to the agent once to repair the test.
- `src/run.ts`      orchestrates: report -> agent -> testgen -> verify -> result `{verdict, steps, spec, screenshot, expected, actual, stats}`; emits typed progress events.
- `src/cli.ts`      `provenbug repro --url <url> (--report <text> | --issue <owner/repo#n>) [--post] [--out dir]`. `--issue` reads the issue with the GitHub REST API (`GITHUB_TOKEN` optional for public repos); `--post` comments the verdict, steps, the spec in a code block and stats on the issue. Not-reproduced posts what was tried and what information is missing.
- `src/server.ts` + `web/`  a local web UI (no framework, one HTML file, one CSS, one JS): paste a report and URL, watch steps stream live over SSE with the current screenshot, then see the verdict, the generated test, the 3 red runs, and the stats (steps, seconds, tokens, cost, model). Must look polished and work on a phone-width screen.
- `demo/shop/`      a tiny dependency-free buggy shop served by `node demo/shop/server.js` on :4173 with three real, deterministic bugs, each documented in `demo/shop/BUGS.md` with a realistic user-style report:
  1. removing an item from the cart leaves the total unchanged;
  2. the coupon SAVE10 is applied again on every click of Apply;
  3. quantity above 9 is treated as text, so the line total is wrong (e.g. 10 x $5 shows $5.00... pick a concrete deterministic wrong value).
  Also one report in BUGS.md describing a bug that does NOT exist, for the not-reproduced path.
- `test/`           vitest unit tests for testgen, verify's failure classification, the snapshot ref mapping, and the agent loop with a fake LLM; one integration test that runs the browser layer against the demo shop without an LLM.

## Rules
- The generated spec must be self-contained and readable: a maintainer should be able to paste it into their repo.
- No dead code, no placeholder functions, no TODOs.
- `npm test`, `npm run typecheck` must pass before you stop.
