---
name: ui-check
description: How to compare the dekho-git-diff page with the approved design in docs/design.html using Chrome DevTools MCP. Use after any change to a .vue file, CSS, or user-facing copy, when the ui-verifier agent runs, or when the user asks whether the page matches the design, works on a narrow screen, or works in every theme. Covers the dev fixture, the state map, themes, and the accessibility checklist.
---

# UI check against docs/design.html

`docs/design.html` is the approved design. It is one page with its own sample data. Some later decisions in `docs/spec.md` change it: stage and unstage buttons, the One file view with the "View all" link, the Names and Tree file list, Graphite as the default theme, JetBrains Mono, and the code size control. For those parts, check the page against `docs/spec.md`, not the design.

## 1. Start the servers

1. App with sample data: check if `http://localhost:5173/?fixture` answers (`curl -s -o /dev/null -w '%{http_code}' http://localhost:5173/`). If not, start it in the background:
   ```
   export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"; . "$NVM_DIR/nvm.sh"; nvm use --silent; npm run dev:web
   ```
   `?fixture` makes `useApi.ts` use `src/web/fixture.ts`, so no server or repo is needed. Stop Vite at the end only if you started it.
2. Design: open `file://<repo>/docs/design.html`. If Chrome blocks it, run `python3 -m http.server 4321 -d docs` and open `http://localhost:4321/design.html`.
3. Real data: use the `verify-in-browser` skill instead. It runs the built app on a temporary repo.

## 2. Map app states to design states

| App state                            | How to reach it in the app          | Design state                                   |
| ------------------------------------ | ----------------------------------- | ---------------------------------------------- |
| Changes mode, One file               | Load the page (default)             | Changes mode; compare one card only            |
| Changes mode, all files              | Click "View all" or press `o`       | Changes mode (one stream of cards)             |
| Branch compare                       | Click "Branch compare" or press `2` | Branch compare (key `2`)                       |
| Split layout                         | Settings → Split, or press `s`      | Split (key `s`)                                |
| Settings popover                     | Click the gear or press `,`         | Settings popover                               |
| Sidebar collapsed to a rail          | Press `\`                           | Rail (key `\`)                                 |
| Viewed file                          | Tick "Viewed" or press `v`          | Viewed card                                    |
| Stage buttons, Names/Tree list, size | Hover a file row; Settings          | No design view: check against `docs/spec.md`   |
| Empty state, error state             | Clean repo; stop the server         | Empty state; check error copy against the spec |

## 3. Use your own Chrome tab

All agents share one Chrome.

1. `new_page` for the app and `new_page` for the design, each with its own `isolatedContext` so that saved prefs do not leak in. Remember both page ids.
2. Call `select_page` before every action.
3. `close_page` on both tabs when you finish, even after an error.

## 4. Set the same state on both sides

- Prefs are in `localStorage` under the key `dekho-prefs` in the app, and in the design's `S` object. A fresh isolated context gives the app defaults: Graphite, 19px, Unified, Names, One file, wrap off, hide whitespace on.
- To match the design, set the same theme and layout on both sides through the settings popover.
- The fixture data and the design data are not the same files. Compare layout, type, colour and states, not the file names.

## 5. The matrix

| Viewport           | Themes                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| 760×800 (narrow)   | Graphite, Paper                                                                                               |
| 1440×900 (desktop) | System (emulate light and dark with `prefers-color-scheme`), Ember dark, Ember light, Graphite, Harbor, Paper |

Below 760px the sidebar stacks on top of the stream. Check that layout too.

## 6. What to compare

- Layout: sidebar width, card header, gutters, sticky header, stacking at 760px.
- Copy: labels, buttons, empty and error messages.
- Colour: tokens per theme. Use `get_css_styles` when unsure.
- Type: JetBrains Mono for code and paths, the code size, no ligatures (`!=` and `=>` show as 2 characters).
- Diff rows: line number columns fit the numbers, no empty number column for a new or deleted file, space around `+` and `−`.

## 7. Rules checklist

Check each item with `evaluate_script` or `get_css_styles`, not by eye alone. Also check `.claude/rules/web.md`.

1. **CSS variables only:** `grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' src/web/components src/web/App.vue` prints nothing.
2. **Every theme works:** no unreadable text, no white boxes in dark themes.
3. **Visible `:focus-visible`:** Tab through the page with `press_key`. Every focused control shows a ring.
4. **Keyboard use:** every action works with Tab, Enter, Space and the shortcuts in the settings popover.
5. **Real controls:** every clickable thing is a `<button>`, `<a>` or `<label>`. Icon-only buttons have `aria-label`. Toggles have `aria-pressed` or `aria-expanded`.
6. **No horizontal page scroll** at 760px: `document.documentElement.scrollWidth <= innerWidth`.
7. **Console clean:** `list_console_messages` shows no errors or Vue warnings.

## 8. Report

One block per finding:

```
[HIGH|MEDIUM|LOW] <state> @ <viewport> <theme>: <what is different or broken>
  App: <what the app shows>   Design or spec: <what it should show>
  Rule: <checklist item or rule file, if any>   Where: <file:line if you can find it>
  Evidence: <screenshot or measured value>
```

- HIGH: broken behaviour, a checklist violation, unreadable in a theme, content hidden.
- MEDIUM: clear visual difference from the design or spec.
- LOW: small spacing or polish differences.

End with `PASS` (no HIGH or MEDIUM) or `FAIL`, and the list of states you checked.
