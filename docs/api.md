# dekho-git-diff — API contract

The types live in `src/shared/types.ts`; paths are in `API`. All responses are JSON unless noted. The server binds to `127.0.0.1` only.

## Endpoints

| Method and path     | Query or body                                                              | Returns            |
| ------------------- | -------------------------------------------------------------------------- | ------------------ |
| `GET /api/repo`     | —                                                                          | `RepoInfo`         |
| `GET /api/changes`  | `ws=0\|1`                                                                  | `ChangesResponse`  |
| `GET /api/compare`  | `base`, `head`, `commit` (optional), `ws`                                  | `CompareResponse`  |
| `GET /api/file`     | `source=staged\|unstaged\|compare`, `path`, `base`, `head`, `commit`, `ws` | `FileDiff`         |
| `GET /api/viewed`   | —                                                                          | `ViewedState`      |
| `PUT /api/viewed`   | body `ViewedRequest`                                                       | `ViewedState`      |
| `POST /api/stage`   | body `{ "path": string }`                                                  | `{ "ok": true }`   |
| `POST /api/unstage` | body `{ "path": string }`                                                  | `{ "ok": true }`   |
| `GET /api/events`   | —                                                                          | Server-Sent Events |

## Rules

- **Repo.** `defaultBase` is `main` if that branch exists, else `master`, else the first branch. `branch` is null on a detached `HEAD`.
- **Changes.** `ws=1` means `git diff -w` (hide whitespace changes). Untracked files are in `unstaged` with status `U`. A file that is staged and unstaged appears in both arrays. At most 500 untracked files are diffed; `untrackedSkipped` (optional) is how many more there are. An untracked file over 5 MB is not diffed: it comes with `tooLarge: true`, `hunks: []`, `additions` and `deletions` 0 and `newSize` in bytes, and `/api/file` answers 400 "File is too large to show" for it.
- **Compare.** Three-dot compare (`base...head`). `commit` (full or short sha) limits `files` to that one commit's diff; `commits` is always the full list. `empty` is a human message when there is nothing to show (same branch, head has no commits that base lacks, or the two branches have no common history: then `files` is `[]` and `commits` is filled), else null.
- **Whitespace.** With `ws=1`, a file whose only change is whitespace is left out. Renames, new or deleted empty files and mode changes stay. `wsHidden` (optional, on `ChangesResponse` and `CompareResponse`) is how many files were left out; 0 with `ws=0`.
- **File.** Returns one `FileDiff` with `tooLarge: false` and all hunks. The page calls it for "Load diff". `base`, `head` and `commit` are used only with `source=compare`.
- **Large diffs.** A `FileDiff` with more than `LARGE_DIFF_LINES` (1,000) changed lines, or whose raw diff text is over 512 KB (`LARGE_DIFF_BYTES` in `src/server/parse.ts`), comes with `tooLarge: true` and `hunks: []`, but correct `additions` and `deletions`. A whole diff over 64 MB is a 500 with "The diff is too large to load (over 64 MB)."
- **Binary files.** `binary: true`, `hunks: []`, `oldSize` and `newSize` in bytes (null when that side does not exist).
- **hash.** sha1 hex of that file's diff header (the lines before the first hunk, which hold the full blob ids), so `ws=0` and `ws=1` give the same hash for the same file state. Binary files, and diffs without blob ids, hash the whole raw diff text. A Viewed mark whose hash differs from the file's current `hash` counts as cleared.
- **language.** A Shiki language id guessed from the file extension (`ts`, `vue`, `json`, `java`, …), or `text`.
- **Viewed.** Stored in `.git/dekho/viewed.json`. `marks` maps a key to the hash that was viewed. The client builds `key` as `compare:<base>...<head>@<commit or all>:<path>` for compare and `<source>::<path>` otherwise. `PUT` with `viewed: true` sets the mark to `hash`; `viewed: false` removes it.
- **Stage.** `POST /api/stage` runs `git add -A` for a path in `unstaged`. `POST /api/unstage` runs `git restore --staged` for a path in `staged` (`git rm --cached` before the first commit). A rename includes its `oldPath`. Both need `Origin` equal to the page origin (403 otherwise, also when it is missing) and `Content-Type: application/json` (415 otherwise). A path that is not in that list is a 400. A held `index.lock` is a 409.
- **Events.** `text/event-stream`, event name `change`, data is `ChangeEvent` JSON (`at` = epoch ms). Sent, debounced about 300 ms, when files in the repo or `.git` change. On Linux the server polls `git status` and `HEAD` every 2 s instead of watching. Changes under `node_modules/` and, at the repo root, `dist/`, `build/`, `.nuxt/`, `.next/`, `target/`, `out/`, `coverage/` are ignored. At most 20 clients; the 21st gets 503. The page reloads its data.
- **Errors.** JSON `{ "error": "<message>" }` with status 400 (bad input), 403 (bad `Host` header: only `127.0.0.1:<port>` and `localhost:<port>` are allowed), 404 (unknown path or file), 409 (another git command holds the index lock), 413 (`PUT` or `POST` body over 64 KB: "Request body is too large."), 415 (stage body is not JSON), 500 (git failed, or git ran over 30 s and was stopped), 503 (too many event clients).
