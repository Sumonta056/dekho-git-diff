---
paths:
  - '**/*.test.ts'
---

# Test rules

- Tests sit next to the file they test: `src/<path>/<Name>.ts` → `src/<path>/<Name>.test.ts`. See the `write-unit-tests` skill.
- Git tests run in a temporary repo from `makeRepo()` in `src/server/server.test.ts`. Never run git commands against this repo or the user's repos in a test.
- Test what a caller or user can observe: HTTP status and JSON for the server, return values for pure modules.
- Expected values come from `docs/spec.md`, `docs/api.md` or the design, not from running the code.
- Never weaken an assertion, add `.skip` or `.only`, or delete a test to get green.
- No code comments in test files.
