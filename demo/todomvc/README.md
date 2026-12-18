# TodoMVC real-issue targets

These are real TodoMVC bugs used as end-to-end checks for ProvenBug:

- **tastejs/todomvc#1869** — jQuery: after clearing completed todos, the filter resets to `all`. Fixed in `1ec9083f`; the buggy worktree is its parent `62b95020`.
- **tastejs/todomvc#1736** — Vue: completing a todo in the Active tab reuses checkbox state by list position. Fixed in `1dc30913`; the buggy worktree is its parent `187b55f1`.

## Serve the four targets

```bash
demo/todomvc/serve.sh
```

The script clones `https://github.com/tastejs/todomvc.git` into
`${PROVENBUG_TODOMVC_DIR:-/tmp/provenbug-todomvc}/repo` if needed, checks out the
buggy and fixed commits as git worktrees, and serves the static examples with
`python3 -m http.server`:

| Target | URL | Worktree |
| --- | --- | --- |
| jQuery buggy | http://127.0.0.1:4273 | `jquery-buggy` (`1ec9083f^`) |
| jQuery fixed | http://127.0.0.1:4274 | `jquery-fixed` (`1ec9083f`) |
| Vue buggy | http://127.0.0.1:4373 | `vue-buggy` (`1dc30913^`) |
| Vue fixed | http://127.0.0.1:4374 | `vue-fixed` (`1dc30913`) |

Use the matching buggy URL as the app URL and the fixed URL as the fixed-build
URL in the CLI or web UI. The web UI's **Real issues** presets already fill in
these URLs and issue references.
