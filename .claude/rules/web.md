---
paths:
  - 'src/web/**'
---

# Page rules

- Colours: only the CSS variables in `src/web/theme.css`. No hex, `rgb()` or `hsl()` values in components. A new colour gets a token in all 6 themes (System, Ember dark, Ember light, Graphite, Harbor, Paper).
- Code text uses `var(--mono)` (JetBrains Mono, bundled in `src/web/fonts/`) and sizes from `var(--code-size)`. Ligatures stay off.
- Prefs live in `src/web/composables/usePrefs.ts`. A new pref gets a default, a check in `load()`, and a place in the settings popover. Defaults are set by the user; do not change them without asking.
- The page talks to the server only through `api` in `src/web/composables/useApi.ts`. Dev mode with `?fixture` must keep working: add fixture data in `src/web/fixture.ts` for a new endpoint.
- Accessibility: real `<button>` elements, `aria-label` on icon-only buttons, `aria-pressed` or `aria-expanded` on toggles, a visible `:focus-visible`, and every action works from the keyboard. A new shortcut also goes in the key list in `SettingsPopover.vue`.
- Keep each component under about 150 lines. Move logic into a plain `.ts` module (with a test) or a composable.
- Pure logic (tree building, row building, word diff, formatting) goes in a `.ts` file next to its `.test.ts`, not inside a `.vue` file.
