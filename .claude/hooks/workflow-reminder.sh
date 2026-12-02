#!/usr/bin/env bash
cat <<'MSG'
dekho-git-diff workflow: for any feature, bug fix, or requirement change, run the /feature skill loop (plan, approval, failing tests, implement, lint/typecheck/test, UI check, review).
Every logic file src/<path>/<Name>.ts ships with its test next to it: src/<path>/<Name>.test.ts (exempt files: .claude/project.json).
After any UI change, run the ui-verifier agent against docs/design.html and the decisions in docs/spec.md.
Never commit or push without asking the user first.
MSG
exit 0
