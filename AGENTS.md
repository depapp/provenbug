# ProvenBug: build notes for coding agents

ProvenBug turns a bug report into a failing Playwright test. Keep the code small, typed and readable. Comments only where the code is not obvious.

## Stack
- Node 22, TypeScript (ESM, strict), run with `tsx`. Tests with `vitest`. Browser with `playwright` (chromium).
- The LLM is called through the OpenAI-compatible Fireworks endpoint with plain `fetch` (no SDK):
  `PROVENBUG_BASE_URL` (default `https://api.fireworks.ai/inference/v1`), `FIREWORKS_API_KEY`, `PROVENBUG_MODEL` (default `auto`, the Nexus router).
  Never write a key into a file. `.env` is git-ignored; ship `.env.example`.

## Layout
- `src/llm.ts`      chat-completions call with tools, retries on 429/5xx, records per-call model, tokens, cost (`usage.cost`) and latency.
- `src/browser.ts`  Playwright session: `snapshot()` returns a compact numbered list of visible interactive and text elements (role, name, value, state, classes, href) each with a stable ref, plus a diff from the previous snapshot; actions `goto`, `click(ref)`, `fill(ref,text)`, `select(ref,value)`, `press(key)`, `inspect(ref)`, `reset()`, `read()`. Every action records the Playwright locator code that reproduces it (prefer getByRole/getByLabel/getByText/getByTestId; fall back to CSS), and captures console errors and failed requests.
- `src/assertion.ts` validates the final assertion: awaited, single-line, web-first matcher only, stable locator (no `getByText` string literal for text assertions), no `textContent()`/value extraction.
- `src/agent.ts`    tool-calling loop (max 25 steps). Tools: the browser actions, `conclude_reproduced({steps, expected, actual, assertion})` and `conclude_not_reproduced({tried, missing})`. `steps` selects only the minimal recorded action numbers; `assertion` is one Playwright `expect(...)` line stating the EXPECTED behaviour, so it fails while the bug exists. Tracks trace turns and a one-shot repair phase.
- `src/testgen.ts`  builds a standalone `@playwright/test` spec from the selected steps plus the assertion; rewrites origins for fixed-build checks.
- `src/verify.ts`   clean in-process replay plus 3 runs of the generated spec with the Playwright test runner (JSON reporter). Classifies each failure as `assertion`, `earlier`, `broken`, `passed` or `other`; verdict `proven` only if all 3 fail on the final assertion line with a matcher mismatch. If verification fails, the error is fed back to the agent once to repair the test.
- `src/run.ts`      orchestrates: report -> agent -> testgen -> replay -> verify -> optional fixed-build check -> result `{verdict, steps, spec, screenshot, expected, actual, stats}` (`verdict` is `proven`, `not_reproduced` or `unproven`); emits typed progress events.
- `src/comment.ts`  formats the issue comment for proven/unproven (steps, spec, verification runs, stats) and not-reproduced (what was tried, what is missing) results.
- `src/github.ts`   parses issue refs, fetches issues with the GitHub REST API, checks `PROVENBUG_POST_ALLOW` + `GITHUB_TOKEN` posting permission, and posts comments.
- `src/cli.ts`      `provenbug repro --url <url> (--report <text> | --issue <owner/repo#n | github.com issue URL>) [--post] [--out dir] [--fixed-url <url>]`. `--issue` reads the issue with the GitHub REST API (`GITHUB_TOKEN` optional for public repos); `--post` comments the result on the issue.
- `bin/provenbug.mjs` executable launcher so `npx provenbug` works from a checkout.
- `src/server.ts` + `web/`  a local web UI (no framework, one HTML file, one CSS, one JS): a printed case-file dossier on warm paper with a narrow filing rail and a wide right sheet; local OFL fonts under `web/fonts` (Newsreader, IBM Plex Mono; installed via `@fontsource` devDependencies, served by the server, no runtime network requests). Paste a report or issue and URL, watch steps stream live over SSE with the current screenshot, then see the rubber-stamp verdict, generated test, 3 red verification runs, fixed-build pass and stats in prose. Two-column desktop layout, phone-width layout with the filing form collapsing to a summary line, auto-scrolling step ledger, exhibit sections and details / issue-comment text tabs.
- `demo/shop/`      a tiny dependency-free buggy shop served by `node demo/shop/server.js` on :4173 (fixed mode `--fixed` / `FIXED=1` on :4174) with three real, deterministic bugs, each documented in `demo/shop/BUGS.md` with a realistic user-style report:
  1. removing an item from the cart leaves the total unchanged;
  2. the coupon SAVE10 is applied again on every click of Apply;
  3. quantity above 9 is treated as text, so the line total is wrong (10 x $5 shows $5.00 instead of $50.00).
  Also one report in BUGS.md describing a bug that does NOT exist, for the not-reproduced path.
- `demo/todomvc/`   `serve.sh` clones tastejs/todomvc, creates buggy/fixed worktrees for issues #1869 (jQuery, fix `1ec9083f`) and #1736 (Vue, fix `1dc30913`), and serves them on :4273/:4274 and :4373/:4374; `README.md` documents the targets.
- `action.yml` + `.github/workflows/`  composite GitHub Action (inputs: `url`, `start-command`, `fireworks-api-key`, `model`), example issue-label workflow and CI workflow.
- `test/`           vitest unit tests for testgen, assertion validation, verify's failure classification, the snapshot ref mapping, GitHub/comment helpers, the server API and the agent loop with a fake LLM; one integration test that runs the browser layer against the demo shop without an LLM.

## Rules
- The generated spec must be self-contained and readable: a maintainer should be able to paste it into their repo.
- No dead code, no placeholder functions, no TODOs.
- `npm test`, `npm run typecheck` must pass before you stop.
