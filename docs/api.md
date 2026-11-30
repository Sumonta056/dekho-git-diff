# dekho-git-diff — API contract

The types live in `src/shared/types.ts`; paths are in `API`. All responses are JSON unless noted. The server binds to `127.0.0.1` only.

## Endpoints

| Method and path | Query or body | Returns |
|---|---|---|
| `GET /api/repo` | — | `RepoInfo` |
| `GET /api/changes` | `ws=0\|1` | `ChangesResponse` |
| `GET /api/compare` | `base`, `head`, `commit` (optional), `ws` | `CompareResponse` |
| `GET /api/file` | `source=staged\|unstaged\|compare`, `path`, `base`, `head`, `commit`, `ws` | `FileDiff` |
| `GET /api/viewed` | — | `ViewedState` |
| `PUT /api/viewed` | body `ViewedRequest` | `ViewedState` |
| `GET /api/events` | — | Server-Sent Events |

## Rules

- **Repo.** `defaultBase` is `main` if that branch exists, else `master`, else the first branch. `branch` is null on a detached `HEAD`.
- **Changes.** `ws=1` means `git diff -w` (hide whitespace changes). Untracked files are in `unstaged` with status `U`. A file that is staged and unstaged appears in both arrays.
- **Compare.** Three-dot compare (`base...head`). `commit` (full or short sha) limits `files` to that one commit's diff; `commits` is always the full list. `empty` is a human message when there is nothing to show (same branch, or head has no commits that base lacks), else null.
- **File.** Returns one `FileDiff` with `tooLarge: false` and all hunks. The page calls it for "Load diff". `base`, `head` and `commit` are used only with `source=compare`.
- **Large diffs.** A `FileDiff` with more than `LARGE_DIFF_LINES` (1,000) changed lines comes with `tooLarge: true` and `hunks: []`, but correct `additions` and `deletions`.
- **Binary files.** `binary: true`, `hunks: []`, `oldSize` and `newSize` in bytes (null when that side does not exist).
- **hash.** sha1 hex of that file's raw diff text. A Viewed mark whose hash differs from the file's current `hash` counts as cleared.
- **language.** A Shiki language id guessed from the file extension (`ts`, `vue`, `json`, `java`, …), or `text`.
- **Viewed.** Stored in `.git/dekho/viewed.json`. `marks` maps a key to the hash that was viewed. The client builds `key` as `<source>:<base>...<head>:<path>` for compare and `<source>::<path>` otherwise. `PUT` with `viewed: true` sets the mark to `hash`; `viewed: false` removes it.
- **Events.** `text/event-stream`, event name `change`, data is `ChangeEvent` JSON (`at` = epoch ms). Sent, debounced about 300 ms, when files in the repo or `.git` change. The page reloads its data.
- **Errors.** JSON `{ "error": "<message>" }` with status 400 (bad input), 403 (bad `Host` header: only `127.0.0.1:<port>` and `localhost:<port>` are allowed), 404 (unknown path or file), 500 (git failed).
