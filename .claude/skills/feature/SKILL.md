---
name: feature
description: The required loop for every change to dekho-git-diff. Use for any new feature, bug fix, UI tweak, or requirement change, and whenever the user types /feature <description>. Plan, get approval, write failing tests, implement, check, verify in the browser and against docs/design.html, review, then ask before committing.
---

# /feature: plan, red, green, verify, review

Run these steps in order. Do not skip a step. Do not start the next step until the current one is done.

Input: `$ARGUMENTS` is the request. If it is empty or vague, ask the user with AskUserQuestion before step 1. Screenshots from the user often need a question: ask what they mean before you guess.

## 1. Read

1. Read `CLAUDE.md` (the Rules section) and the rule file in `.claude/rules/` for the area you touch.
2. Read the decisions in `docs/spec.md` that the request touches, and `docs/api.md` for any server change.
3. Find the matching part of `docs/design.html`. The design predates some decisions (stage buttons, One file view, file list modes, Graphite default). Where they differ, `docs/spec.md` wins.
4. Read every file you plan to change, and its test next to it.
5. If the request changes a product rule, draft the exact edit to `docs/spec.md`. It goes into the plan. The requirement changes first, then the tests, then the code.

## 2. Plan and get approval

Write a short plan:

- Goal in one sentence.
- Requirement edit (if any), quoted.
- Files to add or change, with `file:line` where it helps.
- Tests to add or change: `src/<path>/<Name>.ts` → `src/<path>/<Name>.test.ts`, or `src/server/server.test.ts` for routes. List the behaviours each test checks.
- UI touched: components and states, or "none".
- New packages: name them. Each one needs the `vet-before-install` check and the user's approval.
- Risks and open questions.

Ask for approval with AskUserQuestion. Offer "Approve", "Change the plan", and "Stop". Write no code before the user approves.

## 3. Red: failing tests first

1. Spawn the `test-writer` agent. Give it the approved plan, the spec sections, and the test paths. Tell it the code does not exist or is not changed yet.
2. When it returns, run the new tests yourself: `npm test -- <paths>`.
3. Check that each one fails for the right reason: a missing behaviour or a wrong value. A failure from a typo or a bad import is not red. Send those back.
4. Do not edit the tests to make them easier. If a test is wrong about the requirement, say why and ask the user.

## 4. Green: implement

1. Write the smallest code that makes the tests pass. Follow `CLAUDE.md` and `.claude/rules/`.
2. No code comments unless the user asks.
3. A new route follows the `add-api-route` skill.
4. Run the tests you are working on with `npm test -- <paths>` until they pass.

## 5. Check

```
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

All must pass. The Stop hook runs the first 4 and blocks the turn if they fail or a test is missing. Never weaken or delete a test to get green.

## 6. Browser check (only if UI or server behaviour changed)

1. Use the `verify-in-browser` skill: build, start the app on a temporary repo, and drive the change in Chrome DevTools. Never stage or unstage files in a real repo to test.
2. If any `.vue` file or CSS changed, spawn the `ui-verifier` agent with the touched components and states.
3. Fix every HIGH or MEDIUM finding. Ask the user about anything that looks like a design choice. Re-run step 5.

## 7. Review

1. Spawn the `code-reviewer` agent on the diff (`git diff HEAD` plus untracked files). Give it the plan.
2. For each finding, fix it or write one line on why you decline it.
3. If you changed code, re-run step 5.

## 8. Report and ask

Report to the user:

- What changed, with `file:line` links.
- Evidence: the pass lines from lint, typecheck, test and build, the red-to-green test list, and the browser result.
- Review findings you fixed and any you declined, with reasons.

Then propose a conventional commit message, for example `feat(web): add file list modes`. Ask with AskUserQuestion before you run `git commit`. Never push unless the user says so.
