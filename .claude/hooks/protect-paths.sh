#!/usr/bin/env bash
# PreToolUse guard for the "Hard Boundaries" in CLAUDE.md.
# - A guarded write becomes a permission prompt: the user approves or rejects each one.
# - With no human in the loop (bypassPermissions, dontAsk, auto, unknown modes) it is denied.
# - New ADRs (NNNN-kebab.md, unused number, "- Status: Proposed") and new golden fixtures
#   may be created freely. Existing ones are guarded.
# - The Bash check is a best-effort tripwire, not a sandbox.
set -euo pipefail

if ! command -v jq >/dev/null 2>&1; then
  echo "protect-paths hook: jq is required but not installed, so the edit was refused." >&2
  exit 2
fi

input="$(cat)"
tool="$(jq -r '.tool_name // ""' <<<"$input")"
mode="$(jq -r '.permission_mode // "default"' <<<"$input")"
proj="${CLAUDE_PROJECT_DIR:-$(pwd)}"

decide() { # $1 = what is protected and why
  local decision reason
  case "$mode" in
    default | acceptEdits | plan)
      decision=ask
      reason="Protected path (CLAUDE.md Hard Boundaries): $1. Approve only if you asked for this change."
      ;;
    *)
      decision=deny
      reason="Protected path (CLAUDE.md Hard Boundaries): $1. Blocked: no one is present to approve it in '$mode' mode. Stop and ask the user."
      ;;
  esac
  jq -n --arg d "$decision" --arg r "$reason" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: $d, permissionDecisionReason: $r}}'
  exit 0
}

# ---------- Bash ----------
if [[ "$tool" == "Bash" ]]; then
  cmd="$(jq -r '.tool_input.command // ""' <<<"$input")"

  pm_re='(^|[[:space:];&|(])(pnpm|npm|yarn|bun)[[:space:]]+(add|remove|rm|un|uninstall|up|update|upgrade|link|unlink|patch|patch-commit)([[:space:]]|$)|(^|[[:space:];&|(])(pnpm|npm|bun)[[:space:]]+(install|i)[[:space:]]+[^-[:space:]]'
  if grep -Eq "$pm_re" <<<"$cmd"; then
    decide "changing dependencies edits package.json / pnpm-lock.yaml"
  fi

  # Drop harmless redirects (2>&1, >/dev/null) before looking for writes.
  cleaned="$(sed -E 's/[0-9]*>&[0-9-]+//g; s/[0-9&]*>>?[[:space:]]*\/dev\/null//g' <<<"$cmd")"
  guarded_re='(^|[^[:alnum:]_.-])(package\.json|pnpm-lock\.yaml|CLAUDE\.md|\.nvmrc|vite\.config\.ts|vitest\.config\.ts|eslint\.config\.js|playwright\.config\.ts|tsconfig[^[:space:]]*\.json|\.env|\.github/|docs/decisions/|src/engine/__fixtures__/|src/db/migrations/|src/data/|\.claude/settings[^[:space:]]*\.json|\.claude/hooks/)'
  write_re='(^|[[:space:];&|(])(rm|mv|cp|tee|touch|truncate|ln|dd|chmod|unlink)([[:space:]]|$)|sed[[:space:]]+(-[[:alpha:]]*i|--in-place)|perl[[:space:]]+-[[:alpha:]]*i|git[[:space:]]+(checkout|restore|apply|stash|mv|rm)|--write|--fix|>'
  if grep -Eq "$guarded_re" <<<"$cleaned" && grep -Eq "$write_re" <<<"$cleaned"; then
    decide "this shell command appears to write to a protected path"
  fi
  exit 0
fi

# ---------- File tools ----------
case "$tool" in Edit | Write | MultiEdit | NotebookEdit) ;; *) exit 0 ;; esac

path="$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$input")"
[[ -z "$path" ]] && exit 0
case "$path" in /*) abs="$path" ;; *) abs="$proj/$path" ;; esac
[[ "$abs" == "$proj/"* ]] || exit 0 # outside the project
rel="${abs#"$proj"/}"
rel="${rel#./}"

case "$rel" in
  package.json | pnpm-lock.yaml | CLAUDE.md | .nvmrc | vite.config.ts | vitest.config.ts | \
    eslint.config.js | playwright.config.ts | tsconfig*.json | .env | .env.*)
    decide "$rel"
    ;;
  .github/* | src/db/migrations/* | src/data/* | .claude/hooks/* | .claude/settings*.json)
    decide "$rel"
    ;;
  src/engine/__fixtures__/*)
    if [[ -e "$abs" ]]; then decide "$rel already exists; expected golden values change only with approval"; fi
    ;;
  docs/decisions/*)
    if [[ -e "$abs" ]]; then decide "$rel is an existing ADR; supersede it with a new ADR instead"; fi
    name="${rel#docs/decisions/}"
    if [[ ! "$name" =~ ^([0-9]{4})-[a-z0-9-]+\.md$ ]]; then decide "new ADR files must be named NNNN-kebab-title.md"; fi
    num="${BASH_REMATCH[1]}"
    if compgen -G "$proj/docs/decisions/${num}-*" >/dev/null; then decide "ADR number $num is already used"; fi
    if ! jq -e '(.tool_input.content // "") | contains("\n- Status: Proposed")' <<<"$input" >/dev/null; then
      decide "a new ADR must start as '- Status: Proposed'"
    fi
    ;;
esac
exit 0
