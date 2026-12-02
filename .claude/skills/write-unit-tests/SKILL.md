---
name: write-unit-tests
description: How to write Vitest tests for dekho-git-diff. Use when writing or changing any *.test.ts file, when a logic file under src/ needs its test, when the Stop hook reports a missing test, or when the test-writer agent runs. Covers the test path rule, the exempt list, the patterns for server routes and pure modules, and the mutation check that proves each test can fail.
---

# Write unit tests

## Where tests live

Rule: `src/<path>/<Name>.ts` → `src/<path>/<Name>.test.ts` (next to the source).

| Source                 | Test                                      |
| ---------------------- | ----------------------------------------- |
| `src/web/tree.ts`      | `src/web/tree.test.ts`                    |
| `src/server/parse.ts`  | `src/server/parse.test.ts`                |
| `src/server/stage.ts`  | `src/server/server.test.ts` (route tests) |
| `src/web/viewedKey.ts` | `src/web/rows.test.ts`                    |

The `exempt` list in `.claude/project.json` names the files that need no own test file: `.vue` components, composables, entry files, the dev fixture, and the server modules that `src/server/server.test.ts` covers through the HTTP routes. A new server module that a route uses also goes in that list, and its behaviour goes in `server.test.ts`. Check paths without running the suite:

```
.claude/hooks/require-tests.sh --dry-run src/web/newThing.ts
```

## Setup

- Vitest runs in the `node` environment (`vitest.config.ts`). There is no DOM and no component mounting.
- Imports use the `.ts` extension: `import { buildTree } from './tree.ts';`.
- `npm run typecheck` checks the test files through `tsconfig.test.json`.
- Run one file: `npm test -- src/web/tree.test.ts`. Run all: `npm test`.

## Patterns

### Server routes (`src/server/server.test.ts`)

- `makeRepo()` makes a temporary git repo. `write()`, `commit()` and `g()` change it. Never point a test at a real repo.
- `start(root)` starts the server on a free port. `call(port, path, opts)` sends a raw request with your own `Host`, `Origin` and `Content-Type`. `getJson()` reads a 200 response.
- For each route, test the happy path, each security check (wrong `Host`, missing or wrong `Origin`, wrong `Content-Type`, path not in the change list), and the git edge cases: a rename, a repo before the first commit, an untracked file, a deleted file.
- After a write route, check the repo state through `/api/changes` or `g(root, ...)`, not through the response body only.

### Pure modules (`src/web/*.ts`, `src/server/parse.ts`)

- Plain function tests. Build small inputs inline.
- Assert the full output with `toEqual` when it is short. For trees and rows, map to readable strings first (see `src/web/tree.test.ts`).
- Cover the edges named in `docs/spec.md` and `docs/api.md`: empty input, files in the repo root, renames, binary and large files, whitespace-only changes.

### Time

Pass `now` as an argument (see `relTime` in `src/web/format.ts`). Do not use real waits. Use `vi.useFakeTimers()` only when the code reads the clock itself.

## Write tests from the spec, not the code

- Every expected value comes from `docs/spec.md`, `docs/api.md`, or `docs/design.html`. Never copy an output from the code under test.
- Name each test after the behaviour: `it('unstages both sides of a staged rename')`.
- One behaviour per test.

## Prove each test can fail

For each new test:

1. Copy the source file to a backup in the scratchpad.
2. Make one real mutation that breaks the behaviour: flip a comparison, change a constant, drop a line, swap two branches.
3. Run the test. It must fail, and the message must point at that behaviour.
4. Restore the file from the backup and check with `cmp` that it is the same. Run again. It must pass.

When the code does not exist yet (red phase), the first failing run is the proof.

## Never

- Never weaken an assertion, add `.skip` or `.only`, or delete a test to get green. Fix the code or ask.
- Never mock the unit under test, and never mock git: use a temporary repo.
- No comments in test files unless the user asks.
