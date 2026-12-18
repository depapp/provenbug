#!/usr/bin/env bash
set -euo pipefail

ROOT="${PROVENBUG_TODOMVC_DIR:-/tmp/provenbug-todomvc}"
REPO="$ROOT/repo"
JQUERY_FIX="1ec9083f"
VUE_FIX="1dc30913"

if [ ! -d "$REPO/.git" ]; then
  mkdir -p "$ROOT"
  git clone https://github.com/tastejs/todomvc.git "$REPO"
fi

for commit in "$JQUERY_FIX" "$VUE_FIX"; do
  if ! git -C "$REPO" cat-file -e "${commit}^{commit}" 2>/dev/null; then
    git -C "$REPO" fetch origin "$commit"
  fi
done

git -C "$REPO" worktree prune

ensure_worktree() {
  local dir="$1"
  local commit="$2"
  if [ -d "$dir/examples" ]; then
    return
  fi
  git -C "$REPO" worktree add --detach "$dir" "$commit"
}

ensure_worktree "$ROOT/jquery-buggy" "${JQUERY_FIX}^"
ensure_worktree "$ROOT/jquery-fixed" "$JQUERY_FIX"
ensure_worktree "$ROOT/vue-buggy" "${VUE_FIX}^"
ensure_worktree "$ROOT/vue-fixed" "$VUE_FIX"

pids=()
cleanup() {
  if [ "${#pids[@]}" -gt 0 ]; then
    kill "${pids[@]}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

serve() {
  local dir="$1"
  local port="$2"
  python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dir" &
  pids+=("$!")
}

serve "$ROOT/jquery-buggy/examples/jquery" 4273
serve "$ROOT/jquery-fixed/examples/jquery" 4274
serve "$ROOT/vue-buggy/examples/vue" 4373
serve "$ROOT/vue-fixed/examples/vue" 4374

echo "Serving TodoMVC targets:"
echo "  jQuery buggy http://127.0.0.1:4273  fixed http://127.0.0.1:4274"
echo "  Vue    buggy http://127.0.0.1:4373  fixed http://127.0.0.1:4374"
wait
