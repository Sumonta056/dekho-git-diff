---
name: verify-in-browser
description: Run the built dekho-git-diff app on a throwaway git repo and drive it in Chrome DevTools MCP to prove a change works with real git data. Use after any change to the server, the API, staging, the file list, or any UI behaviour, before you tell the user it is done. Never test stage or unstage on the user's real repos.
---

# Verify in the browser

## 1. Build

```
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"; . "$NVM_DIR/nvm.sh"; nvm use --silent; npm run build
```

## 2. Make a throwaway repo

Use the scratchpad directory, never the project or a user repo. Shape the repo for the change you test. A good default:

```
R=<scratchpad>/try-repo
rm -rf "$R" && mkdir -p "$R/src/api" && cd "$R"
git init -q -b main && git config user.email t@t && git config user.name t
printf 'line\n%.0s' {1..120} > src/api/service.ts && echo '# readme' > README.md
git add -A && git commit -qm init
sed -i '' '100s/.*/changed line/' src/api/service.ts
printf 'export const a = 1;\n' > src/api/new.ts
echo '# readme v2' > README.md
```

Add what the change needs: a staged file (`git add`), a rename (`git mv`), a deleted file, a second branch with commits for Branch compare, a binary file, or a file over 1,000 changed lines.

## 3. Start the server

Run in the background from inside the throwaway repo, on a fixed port:

```
cd "$R" && node <project>/dist/server/cli.js --no-open --port 4873
```

## 4. Drive it

1. `new_page` on `http://127.0.0.1:4873/` with a new `isolatedContext`, so that defaults apply and old prefs do not leak in.
2. Use `evaluate_script` to click and read state, and return JSON you can check: the card paths shown, the group of a file, counts, computed font size, `localStorage['dekho-prefs']`.
3. After a stage or unstage click, check the real repo state too: `git -C "$R" status --short`.
4. Take one screenshot of the final state.
5. `list_console_messages` with types `error` and `warn` must be empty.

## 5. Clean up

1. `close_page` on your tab.
2. Stop the server: `pkill -f "dist/server/cli.js --no-open --port 4873"`. The background task then reports exit code 144. That is expected.
3. `rm -rf "$R"`.

## 6. Report

Give the user a table: each check, what you did, and the measured result. Say plainly what you did not check.
