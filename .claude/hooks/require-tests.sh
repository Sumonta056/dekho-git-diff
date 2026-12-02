#!/usr/bin/env bash
set -u
ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$ROOT" || exit 0
. "$ROOT/.husky/nvm.sh" >/dev/null 2>&1
exec node "$ROOT/.claude/hooks/require-tests.mjs" "$@"
