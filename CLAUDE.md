# CLAUDE.md — dekho-git-diff

dekho-git-diff is a local CLI that serves a review page for the git changes in one repo, and it can stage and unstage whole files. A Node `http` server (`src/server/`, runs git with `execFile`) serves a Vue 3 + Vite page (`src/web/`); prefs are in browser `localStorage`, and Viewed marks are in `.git/dekho/viewed.json`.

## Commands

- Node is pinned in `.nvmrc` (24). Prefix every command with `source ~/.nvm/nvm.sh && nvm use --silent &&`. Never change the nvm default.
- `npm install`, `npm run build`, `npm run typecheck`
- `npm run dev:server` (API on port 4870) and `npm run dev:web` (Vite). `http://localhost:5173/?fixture` runs the page on sample data with no server.
- `npm run lint`, `npm run lint:fix`, `npm run format`, `npm run format:check`
- `npm test`, `npm test -- <paths>`
- Run the built app in any repo: `node <this repo>/dist/server/cli.js [--port <n>] [--no-open]`.

## Structure

```
src/server/   HTTP server, git calls, diff parser, stage routes, file watcher
src/shared/   API paths and types shared by server and page
src/web/      Vue page: components/, composables/, pure logic modules (*.ts + *.test.ts), theme.css, fonts/
docs/         spec.md (decisions), api.md (API contract), design.html (approved design)
.claude/      project.json, settings.json, hooks/, rules/, skills/, agents/
```

## Workflow (enforced)

- Every feature, bug fix, UI tweak or requirement change goes through the `/feature` skill: read → plan → approval → failing tests (`test-writer`) → implement → lint/format/typecheck/test/build → browser check (`verify-in-browser`, `ui-verifier`) → review (`code-reviewer`) → ask before commit.
- A requirement change edits `docs/spec.md` first (and `docs/api.md` for the API), then the tests, then the code.
- Every logic file has a test next to it: `src/<path>/<Name>.ts` → `src/<path>/<Name>.test.ts`. Exempt files (components, composables, entry files, server modules covered by `src/server/server.test.ts`) are listed in `.claude/project.json`. Patterns: `write-unit-tests` skill.
- A new or changed route follows the `add-api-route` skill.
- Hooks in `.claude/settings.json`: after each edit, ESLint and Prettier run on the file; at turn end, `require-tests.sh` blocks on a missing test or a failing lint, format, typecheck or test run.
- Git hooks: pre-commit runs lint-staged (ESLint, Prettier, `vitest related`); commit-msg runs commitlint (conventional commits, for example `feat(web): add file list modes`).
- Never commit or push without asking.

## Source of truth

- `docs/spec.md`: product decisions. Read it before changing behaviour. Where it differs from the design, it wins.
- `docs/api.md`: every route, its rules and its error codes.
- `docs/design.html`: the approved design. The `ui-verifier` agent compares UI changes with it.
- `GLOSSARY.md`: project terms.
- `.claude/project.json`: paths, test rule, exempt files, checks, design file and dev URL used by the hooks and agents.

## Rules

1. **No code comments** unless the user asks for them.
2. **Repo writes:** the only change dekho makes to a repo is stage or unstage of whole files. No discard, commit, checkout or hunk staging without a change to `docs/spec.md` decision 2 that the user approves.
3. **Server security:** keep the `Host` check, the `Origin` and `Content-Type` checks on write routes, `literal()` paths after `--`, and the change-list check on client paths. Details: `.claude/rules/server.md`.
4. **Testing git:** tests and manual checks use a throwaway repo. Never stage, unstage or run git writes in the user's real repos to test.
5. **Styling:** CSS variables from `src/web/theme.css` only; every one of the 6 themes must work. Code uses `var(--mono)` and `var(--code-size)`, with ligatures off.
6. **Accessibility:** real buttons, `aria-label` on icon-only buttons, a visible `:focus-visible`, every action usable by keyboard. New shortcuts go in the settings key list.
7. **Size:** keep each component under about 150 lines. Pure logic goes in a `.ts` module with a test.
8. **Defaults:** the user set the default prefs (Graphite, 19px, Unified, Names, One file, wrap off, hide whitespace on). Do not change them without asking.
9. **Dependencies:** every new package, font or download needs the `vet-before-install` report and the user's approval first.
10. **Timers and listeners:** clear every interval, timeout and event listener on unmount.
