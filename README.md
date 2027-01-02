<div align="center">

<img src="src/web/public/icon-512.png" width="96" alt="dekho icon" />

# dekho-git-diff

**A fast, private, GitHub-style review page for your local git changes.**

Run one command in any repo. Read every diff in a clean page. Stage files with one click. Nothing leaves your machine.

_"Dekho" (দেখো) is Bangla for "look"._

[![npm version](https://img.shields.io/npm/v/dekho-git-diff?logo=npm)](https://www.npmjs.com/package/dekho-git-diff)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%E2%89%A522.18-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue-3-42B883?logo=vue.js&logoColor=white)
![Runtime deps](https://img.shields.io/badge/server%20runtime%20deps-0-brightgreen)
![Local only](https://img.shields.io/badge/binds-127.0.0.1-lightgrey)

![dekho in Unified view with the Graphite theme](docs/screenshots/unified.png)

</div>

## Why

`git diff` in a terminal is hard to read for big changes. A pull request page is easy to read, but you must push first. **dekho** gives you the pull request view _before_ you commit, on your own machine.

## Features

|                              |                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| 🗂️ **Changes view**          | Staged, Unstaged and Untracked files in one list, with live refresh when files change. |
| 🌿 **Branch compare**        | Three-dot diff of any two branches, with a commit list to see one commit at a time.    |
| ➕ **Stage and unstage**     | Stage or unstage a whole file with one click, from the file list or the file header.   |
| ↔️ **Unified or Split**      | Switch the layout with `s`. Wrap long lines, hide whitespace changes, highlight words. |
| 📄 **One file or All files** | Focus on one file, or read every change in one stream. Press `o` to switch.            |
| 🌲 **Names or Tree**         | Show a flat list of file names, or a folder tree with folders that close.              |
| ✅ **Viewed marks**          | Mark files as viewed. A mark clears by itself when the diff of that file changes.      |
| 📦 **Large diffs**           | A file with more than 1,000 changed lines stays folded until you load it.              |
| 🧭 **Collapsible sidebar**   | Hide the sidebar with `\` to give the code more space.                                 |
| 🎨 **6 themes**              | Graphite (default), Ember dark, Ember light, Harbor, Paper, and System.                |
| 🔤 **Readable code**         | Bundled JetBrains Mono, Shiki syntax colors, code size 10–20 px.                       |
| ⌨️ **Keyboard first**        | Every action has a key. See the list below.                                            |

![dekho in Split view with the Paper theme and the folder tree](docs/screenshots/split-light.png)

## Quick start

You need Node 22.18 or later and git. In any git repo, run:

```bash
npx dekho-git-diff
```

The page opens in your browser.

To keep the command on your machine, install it globally:

```bash
npm install -g dekho-git-diff
dekho-git-diff
```

| Option       | What it does                                 |
| ------------ | -------------------------------------------- |
| `--port <n>` | Use this port on `127.0.0.1` (default: free) |
| `--no-open`  | Do not open the browser                      |
| `--help`     | Show the help                                |

## Keyboard shortcuts

| Key                   | Action                      |
| --------------------- | --------------------------- |
| `j` / `k`             | Next / previous file        |
| `v`                   | Mark the file as viewed     |
| `o`                   | One file / All files        |
| `s`                   | Unified / Split             |
| `w`                   | Wrap long lines             |
| `1` / `2`             | Changes / Branch compare    |
| `[` / `]`             | Previous / next commit      |
| `\`                   | Show or hide the sidebar    |
| `,`                   | Settings                    |
| `⌘ =` / `⌘ -` / `⌘ 0` | Code size up / down / reset |
| `Esc`                 | Close a popup               |

## Safe by design

dekho runs on your machine and touches your repo as little as possible.

- **Local only.** The server binds to `127.0.0.1` and rejects any other `Host` header, which stops DNS rebinding attacks.
- **Two writes, nothing more.** The only changes dekho makes are stage and unstage of whole files. It never commits, discards or checks out.
- **Strict write checks.** Write requests need the page's own `Origin` and `Content-Type: application/json`. Paths must be in the current change list.
- **No shell.** Git runs through `execFile`, with every path after `--` as a literal pathspec.
- **Zero runtime dependencies on the server.** It uses only Node built-ins.
- **Your data stays put.** Prefs live in browser `localStorage`. Viewed marks live in `.git/dekho/viewed.json`.

## How it works

```
 your repo ──► git (execFile) ──► Node http server ──► Vue 3 page
                    ▲                  │  127.0.0.1         │
                    └── fs.watch ──────┴── SSE "change" ────┘
```

The server reads the diff with git and parses it. It sends JSON to the page. When a file changes, it sends a Server-Sent Event, and the page loads the new data.

## Development

```bash
git clone https://github.com/Sumonta056/dekho-git-diff.git
cd dekho-git-diff
nvm use                 # Node 24 from .nvmrc
npm install
npm run dev:server      # API on port 4870
npm run dev:web         # Vite page
```

To run your local build as the `dekho-git-diff` command, use `npm run build`, then `npm link`.

Open `http://localhost:5173/?fixture` to see the page with sample data and no server.

| Command                | What it does                               |
| ---------------------- | ------------------------------------------ |
| `npm test`             | Vitest unit and server tests (temp repos)  |
| `npm run lint`         | ESLint                                     |
| `npm run format:check` | Prettier                                   |
| `npm run typecheck`    | `tsc` and `vue-tsc`, tests included        |
| `npm run build`        | Build the server and the page into `dist/` |

Commits follow [Conventional Commits](https://www.conventionalcommits.org). Husky runs ESLint, Prettier and the related tests before each commit.

**Docs:** [product spec](docs/spec.md) · [API contract](docs/api.md) · [glossary](GLOSSARY.md)

## License

[MIT](LICENSE). The bundled JetBrains Mono font uses the [SIL Open Font License 1.1](src/web/public/licenses/JetBrainsMono-OFL.txt). The page also bundles MIT libraries, listed in [THIRD-PARTY.txt](src/web/public/licenses/THIRD-PARTY.txt).
