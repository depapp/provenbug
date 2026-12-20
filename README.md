# ProvenBug

ProvenBug turns a bug report into a failing Playwright test. A browser agent reproduces the bug, writes the test, and runs it three times to check that it fails on the assertion itself. If you give it a fixed build, it also checks that the test passes there.

## Example

Issue: [tastejs/todomvc#1736](https://github.com/tastejs/todomvc/issues/1736) — "todomvc vue: complete the list in the 'active' tab, get a weird list"

> http://todomvc.com/examples/vue/#/active
> when I input todo item  for example :  todo1, todo2, todo3
> then I click the 'Active' tab and I tap 'todo1' to mark it as completed, then the list for the active todos shows like this:
> √  todo2
> todo3
> actually, the checkbox of the 'todo2' should not be checked .

ProvenBug drove the Vue example in Chromium and wrote this spec (`out/vue/repro.spec.ts`):

```ts
import { test, expect } from '@playwright/test';

test('reproduces the reported bug', async ({ page }) => {
  await page.goto('http://127.0.0.1:4373')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).fill('todo1')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).press('Enter')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).fill('todo2')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).press('Enter')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).fill('todo3')
  await page.getByRole('textbox', { name: 'What needs to be done?' }).press('Enter')
  await page.getByRole('link', { name: 'Active' }).click()
  await page.getByRole('listitem').filter({ hasText: 'todo1' }).getByRole('checkbox').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'todo2' }).getByRole('checkbox')).not.toBeChecked()
});
```

All 3 verification runs failed on the final assertion with a matcher mismatch (`Expected: not checked`, `Received: checked`), and the same spec passed on the fixed build. Timings for this and the other targets are in the table under [Models and Fireworks Nexus](#models-and-fireworks-nexus).

## How it works

1. **Read the report.** Paste text with `--report`, or pass `--issue owner/repo#n` and ProvenBug fetches the title and body through the GitHub REST API.
2. **Drive the browser.** A tool-calling loop (up to 25 model turns) snapshots the page as numbered refs and uses `click`, `fill`, `select`, `press`, `inspect`, `read`, `goto` and `reset`. Every action records the Playwright locator code that reproduces it.
3. **Pick minimal steps.** The agent calls `conclude_reproduced` with only the recorded action numbers needed to reach the buggy state and one awaited web-first assertion of the expected behaviour.
4. **Replay from a clean context.** The generated spec runs from a fresh browser context at the start URL. The assertion locator must resolve to one element and fail with a matcher mismatch.
5. **Run 3 times and classify.** The Playwright test runner runs the spec 3 times. The verdict is `proven` only if all 3 fail on the final assertion line with a matcher mismatch (`Expected` / `Received`), not on an earlier step and not as a strict-mode violation, missing element or locator timeout. With `--fixed-url`, the spec must also pass on the fixed build. If verification fails, the error is fed back to the agent once to repair the test; otherwise the verdict is `unproven`.

A report that does not reproduce returns `verdict: "not_reproduced"`, a list of what was tried, what information is missing, and a screenshot; it does not produce a spec. The issue comment version posts the same tried/missing summary.

## Why the proof rules exist

| False proof | What rejects it |
| --- | --- |
| Exploratory steps left in | `conclude_reproduced` keeps only the selected action numbers; the spec starts with a fresh `page.goto` and replays in a clean context, so steps that rely on leftover state fail before the assertion or are not in the spec. |
| Unawaited or non-web-first assertion | `src/assertion.ts` rejects unawaited `expect`, non-web-first matchers, `textContent()`-style value extraction and `getByText` string locators for text assertions. |
| Locator that also breaks after the fix | With `--fixed-url`, the same spec is replayed against the fixed build; if it still fails there, the run is `unproven` (or sent back for one repair), not `proven`. |
| Selector failure before the assertion | `src/verify.ts` classifies each run; a failure before the assertion line, a strict-mode violation, element-not-found or a locator timeout is `earlier` or `broken`, never `assertion`. |

## Quick start

Requires Node 22.

```bash
git clone https://github.com/depapp/provenbug.git
cd provenbug
npm install
npx playwright install chromium
cp .env.example .env
# edit .env: set FIREWORKS_API_KEY (PROVENBUG_MODEL defaults to auto)
```

Run the demo shop (buggy on `http://127.0.0.1:4173`, fixed on `http://127.0.0.1:4174`):

```bash
npm run shop
npm run shop:fixed
```

Start the local web UI on `http://127.0.0.1:4180` (it binds to `127.0.0.1` by default; set `HOST=0.0.0.0` to listen on another interface). The Host/Origin check accepts only `localhost`, `127.0.0.1` and `[::1]` by default; when you expose the server, list the hostnames or IP addresses you browse it through in `PROVENBUG_ALLOWED_HOSTS` (comma-separated):

```bash
npm run web
HOST=0.0.0.0 PROVENBUG_ALLOWED_HOSTS=192.168.1.20,shop.local npm run web
```

The web UI has three hash routes: **New run** (`#/new`) with the form, live issue preview and example cards; **Runs** (`#/runs`) with session stats, filters, search and a runs table; and **Run detail** (`#/runs/:id`) with a live trace waterfall, a step inspector (browser screenshot, observation, matcher error), the generated test with the failing assertion highlighted, expected vs observed, and the issue comment preview/copy/post flow. A dark mode toggle is persisted in localStorage and follows `prefers-color-scheme` by default; on phones the sidebar becomes a bottom tab bar. `GET /api/runs` lists the retained runs and `GET /api/config` returns the configured model and post allow-list (never keys).

CLI examples:

```bash
# Pasted report against the demo shop, with the fixed build checked too
npx provenbug repro --url http://127.0.0.1:4173 \
  --report "I added a Widget (\$5.00) and applied coupon SAVE10. The total went to \$4.50. I clicked Apply again with the same coupon and the total dropped to \$4.00. The coupon should only apply once, so the total should stay \$4.50." \
  --fixed-url http://127.0.0.1:4174 \
  --out out/coupon

# A real GitHub issue
npx provenbug repro --url http://127.0.0.1:4373 \
  --issue tastejs/todomvc#1736 \
  --fixed-url http://127.0.0.1:4374 \
  --out out/1736

# Post the verdict, steps, spec and stats as an issue comment
PROVENBUG_POST_ALLOW=owner/repo GITHUB_TOKEN=... \
  npx provenbug repro --url http://127.0.0.1:4373 \
  --issue owner/repo#123 --post
```

`npm run repro -- ...` is equivalent to `npx provenbug repro ...`. `--issue` uses `GITHUB_TOKEN` when set (optional for public repos). `--post` requires `GITHUB_TOKEN` and the repo to be listed in `PROVENBUG_POST_ALLOW` (comma-separated `owner/repo` entries); otherwise it refuses to post.

## Real issues demo

`demo/todomvc/serve.sh` clones `tastejs/todomvc` into `${PROVENBUG_TODOMVC_DIR:-/tmp/provenbug-todomvc}`, creates git worktrees for the buggy parent and the fix commit, and serves the static examples:

| Issue | Framework | Fix commit | Buggy parent | Buggy / fixed URLs |
| --- | --- | --- | --- | --- |
| [tastejs/todomvc#1869](https://github.com/tastejs/todomvc/issues/1869) | jQuery | `1ec9083f` | `62b95020` | `http://127.0.0.1:4273` / `:4274` |
| [tastejs/todomvc#1736](https://github.com/tastejs/todomvc/issues/1736) | Vue | `1dc30913` | `187b55f1` | `http://127.0.0.1:4373` / `:4374` |

```bash
demo/todomvc/serve.sh
```

The web UI's **Real issues** examples fill in these URLs and issue references; the **Demo shop** examples fill in the reports and shop URLs.

## Models and Fireworks Nexus

ProvenBug calls the Fireworks OpenAI-compatible chat-completions endpoint with plain `fetch` (no SDK):

- `PROVENBUG_BASE_URL` — default `https://api.fireworks.ai/inference/v1`
- `FIREWORKS_API_KEY` — required
- `PROVENBUG_MODEL` — default `auto`, the Fireworks Nexus router

The response's `model` field is recorded for every turn, so stats show which model actually served each call; tokens and cost come from `usage` (including `usage.cost`). The code was written with OpenCode routed through Fireworks Nexus.

Results from real runs in this repo, measured on the author's machine against the demo targets with model `auto` (Nexus returned `deepseek-v4p1-flash-1214-ultrafast` for every call in these runs):

| Target | Verdict | Turns | Seconds | Tokens | Cost |
| --- | --- | --- | --- | --- | --- |
| Demo shop: remove leaves total (`out/final-shop-1`) | proven | 4 | 6.96 | 10,984 | $0.0020 |
| Demo shop: coupon applied twice (`out/final-shop-2`) | proven | 6 | 8.24 | 17,693 | $0.0019 |
| Demo shop: quantity 10 total (`out/final-shop-3`) | proven | 4 | 6.79 | 11,092 | $0.0020 |
| Demo shop: invalid coupon (`out/final-shop-4`) | not_reproduced | 7 | 6.92 | 21,274 | $0.0035 |
| TodoMVC Vue #1736 (`out/final-1736-1`) | proven | 10 | 10.70 | 31,813 | $0.0019 |
| TodoMVC jQuery #1869 (`out/final-1869-1`) | proven | 16 | 20.45 | 62,322 | $0.0176 |

## Limits

- It needs a URL it can reach; it does not start or deploy your app (the GitHub Action can run a configurable start command).
- No login or auth flows yet; it drives an unauthenticated browser context.
- Visual-only bugs (layout, colour) are only catchable through DOM/CSS state the agent can inspect; it does not compare pixels.
- Timing-dependent bugs may come back `unproven`, because verification replays from a clean context and requires three consistent assertion failures.
- It has been tried on two TodoMVC issues and the demo shop, not on a broad benchmark.

## Development

```bash
npm test          # vitest unit tests plus the demo-shop integration test
npm run typecheck # tsc --noEmit
```

`src/` layout:

- `llm.ts` — OpenAI-compatible chat-completions client with retries and per-call model, token, cost and latency records.
- `browser.ts` — Playwright session, compact numbered snapshots, actions that record locator code, console/request error capture.
- `assertion.ts` — validates awaited web-first assertions and stable locators.
- `agent.ts` — tool-calling reproduction loop, step selection, repair and trace.
- `testgen.ts` — builds a standalone `@playwright/test` spec from selected steps and the assertion.
- `verify.ts` — clean replay and 3-run verification with failure classification.
- `run.ts` — orchestrates the run, verdicts and progress events.
- `comment.ts` — formats the GitHub issue comment for proven, unproven and not-reproduced results.
- `github.ts` — issue references, GitHub issue fetch, posting allow-list and comment posting.
- `cli.ts` — the `provenbug repro` CLI.
- `server.ts` + `web/` — local web UI with SSE streaming, live trace waterfall, step inspector, proof tabs, dark mode, phone layout and Geist fonts; `GET /api/runs` and `GET /api/config` back the runs list and sidebar.

`demo/shop/` has the dependency-free buggy shop (`npm run shop`, fixed with `npm run shop:fixed`) and its four reports in `demo/shop/BUGS.md`. `demo/todomvc/` has the real-issue serving script and notes.

`action.yml` is a composite GitHub Action and `.github/workflows/provenbug.yml` shows it running when an issue gets the `repro` label; `.github/workflows/ci.yml` runs typecheck and tests on push and pull requests.

## Author

Built by [Depa Panjie Purnama](https://github.com/depapp) for the Fireworks Ultra-fast Buildathon.

## License

MIT — see [LICENSE](LICENSE).
