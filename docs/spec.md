# dekho-git-diff — spec

Settled in the design grill on 2026-11-30. Terms are in `GLOSSARY.md`.
Design reference: https://claude.ai/artifact/FAfnRsaoaaE3fw91GhbEBh (a copy is in `docs/design.html`).

## What it is
A CLI that you run inside any git repo: `npx dekho-git-diff`. It starts a local web server on `127.0.0.1` with a free port and opens the browser. The page shows the diff of that one repo. It is read-only.

## Decisions
| # | Decision |
|---|---|
| 1 | One repo for each process. Bind to `127.0.0.1` only. Reject requests whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>` (DNS rebinding). |
| 2 | Read-only. No stage, unstage, discard or commit. |
| 3 | Two modes: **Changes** (Staged and Unstaged in one list, Untracked inside Unstaged) and **Branch compare**. |
| 4 | Branch compare is three-dot (`base...head`). A commit list lets you see the combined diff or one commit. |
| 5 | A file that is staged and unstaged shows two times, once in each group. |
| 6 | Layout: one stream of all files (design B), colors from theme "Ember" (design C), one left sidebar with every control. The sidebar can collapse to a rail. Settings are in a popup from the gear icon. |
| 7 | Unified layout by default, Split as an option. Wrap long lines, hide whitespace changes (`git diff -w`), highlight changed words. |
| 8 | Themes: System (Ember dark/light), Ember dark, Ember light, Graphite, Harbor, Paper. Prefs are kept in browser `localStorage`. |
| 9 | Live refresh: the server watches the repo and `.git` and pushes a `change` event (Server-Sent Events). The page reloads its data. |
| 10 | Viewed marks are stored in `.git/dekho/viewed.json` with a hash of the file's diff. A changed diff clears the mark. |
| 11 | A file with more than 1,000 changed lines is folded with a "Load diff" button. A binary file shows "Binary file changed" and the sizes. |
| 12 | Syntax colors with Shiki, in the browser bundle. |
| 13 | Keys: `j`/`k` file, `v` viewed, `s` split, `w` wrap, `1`/`2` mode, `[`/`]` commit, `\` sidebar, `,` settings, `Esc` close popup. |
| 14 | First version is local only (`npm link`). Publish to npm later. |

## Stack
- Server: Node 22+, TypeScript, only Node built-ins (`node:http`, `node:child_process` `execFile` with no shell, `node:fs` `watch`, `node:util` `parseArgs`). No runtime dependencies.
- Web: Vue 3 + Vite, built into `dist/web` and served by the server. Shiki is bundled.
- Tests: Vitest. Server tests run against temporary git repos.
- Git commands always pass user values after `--` or as separate `execFile` arguments, never through a shell.
