#!/usr/bin/env bash
# PostToolUse: run Prettier (project config + .prettierignore) on the edited .ts/.tsx file only.
set -euo pipefail

file="$(jq -r '.tool_input.file_path // ""')"
case "$file" in *.ts | *.tsx) ;; *) exit 0 ;; esac
[[ -f "$file" ]] || exit 0

proj="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$proj"
prettier=("$proj/node_modules/.bin/prettier")
[[ -x "${prettier[0]}" ]] || prettier=(pnpm exec prettier)

if ! out="$("${prettier[@]}" --write --log-level warn "$file" 2>&1)"; then
  printf 'Prettier could not format %s (likely a syntax error):\n%s\n' "$file" "$out" >&2
  exit 2 # shown to Claude so it fixes the file
fi
exit 0
