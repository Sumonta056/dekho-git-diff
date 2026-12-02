---
paths:
  - 'src/server/**'
  - 'src/shared/**'
---

# Server rules

- The server binds to `127.0.0.1` only. Every request goes through the `Host` check in `src/server/server.ts`. Never remove or loosen it (it stops DNS rebinding).
- Write routes (`PUT`, `POST`) need an `Origin` equal to the page origin. The stage routes also reject a missing `Origin` and need `Content-Type: application/json`. A new write route copies these checks.
- The only changes to the repo are stage and unstage of whole files (`docs/spec.md` decision 2). No discard, no commit, no hunk staging, no checkout. Ask the user before you add any other git write.
- Run git only through `gitRun` / `git` in `src/server/git.ts`. Pass paths as `literal(path)` after `--`. Check refs with `checkRef`. Never build a shell string.
- A path from the client must be in the current change list before git touches it (see `applyStage` in `src/server/stage.ts`).
- Errors: throw `HttpError(status, message)` for bad input. The message is shown to the user, so write it as a plain sentence. `GitError` becomes a 500 and its stderr goes only to the server log.
- Every route and every rule about it is in `docs/api.md`. Change `docs/api.md` and `src/shared/types.ts` (`API`) in the same change as the route.
- Every route has tests in `src/server/server.test.ts` that use a temporary repo from `makeRepo()`.
