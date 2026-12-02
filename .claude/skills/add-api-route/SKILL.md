---
name: add-api-route
description: The steps to add or change an HTTP route in the dekho-git-diff server. Use when a feature needs a new /api endpoint, a new write action on the repo, or a change to the request or response shape of an existing route.
---

# Add or change an API route

Read `.claude/rules/server.md` first.

## 1. Decide

- Read-only route: `GET`. A change to the repo or to dekho state: `POST` or `PUT`.
- A git write that is not stage or unstage of whole files changes `docs/spec.md` decision 2. Stop and ask the user before you plan it.

## 2. Contract first

1. Add the path to `API` in `src/shared/types.ts`, and request and response types if they are new.
2. Add the route to the table in `docs/api.md`, and add a rule line: what git runs, which list the path must be in, and every error status.

## 3. Tests (red)

In `src/server/server.test.ts`, add a `describe` block that uses `makeRepo()` and `start()`:

- The happy path, checked through the repo state (`/api/changes` or `g(root, ...)`).
- Git edge cases: rename, before the first commit, untracked, deleted.
- For a write route: wrong `Origin` → 403, missing `Origin` → 403, wrong `Content-Type` → 415, bad body → 400, path not in the list → 400, and the repo stays unchanged.

Run `npm test -- src/server/server.test.ts` and see the new tests fail.

## 4. Implement

1. Put the git logic in its own module (like `src/server/stage.ts`), and add that file to `exempt` in `.claude/project.json`, because `server.test.ts` covers it.
2. Parse the body with a small `parse...Request` function that throws `HttpError(400, ...)`.
3. Run git with `gitRun(root, [...args, '--', ...paths.map(literal)])`. Map an `index.lock` error to `HttpError(409, ...)`.
4. In `src/server/server.ts`, add the route in the right method branch, after the `Host` check, with the `Origin` and `Content-Type` checks for a write route.

## 5. Page

1. Add a call to `api` in `src/web/composables/useApi.ts`.
2. Add the same path to `src/web/fixture.ts`, so that `?fixture` dev mode still works.
3. After a write, call `refresh()` at once. Do not wait for the file watcher.

## 6. Prove it

Run the `/feature` checks, then the `verify-in-browser` skill on a throwaway repo.
