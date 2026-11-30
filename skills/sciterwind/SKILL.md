---
name: sciterwind
description: Style Sciter (sciter-js) desktop UIs with ordinary Tailwind CSS classes via SciterWind — write class="flex items-center gap-4 p-4 bg-primary hover:bg-primary/90 md:grid-cols-3 dark:text-white" in .htm/.js/.jsx and build tw.css (only the classes used, translated to Sciter CSS); set up themes with @theme tokens and switch them at runtime; know which Tailwind utilities Sciter cannot do and what to use instead. Use whenever creating or restyling UI in a Sciter app, or when a Sciter page has a tw.css / sciterwind.css.
---

# SciterWind

Tailwind CSS v4 class names for Sciter. Write normal Tailwind; SciterWind compiles the classes your
files use and translates them to CSS the Sciter engine applies. CLI: `{{SCITERWIND}}`
(below written as `sciterwind`). Update this skill with `sciterwind skill install`.

## Setup (once per app)
```sh
sciterwind init                         # sciterwind.css (theme tokens) + sciterwind.js (runtime helpers)
sciterwind dev --run "scapp index.htm"  # build tw.css, watch, live-reload the app on every save
```
```html
<link rel="stylesheet" href="tw.css">
<script type="module">import * as tw from "sciterwind.js"; tw.live(); </script>
```
Always link tw.css: Sciter ignores an inline `<style>` block of 32 KB or more.
`tw.live()` only acts while `sciterwind dev` runs. Without dev mode: `sciterwind build` (or `-w`).
Commit `tw.css`; `sciterwind hook install` adds a pre-commit hook that rebuilds it.

## Writing styles
- Use Tailwind exactly as on the web: spacing, sizing, colors with `/opacity`, flex, grid, gap,
  typography, borders, radius, shadows, gradients (`bg-linear-to-r from-* via-* to-*`), transforms,
  transitions, arbitrary values (`w-[123px]`, `bg-[#0af]`).
- Variants: `hover: focus: focus-visible: active: disabled: checked: first: last: odd: even:`
  `group-*: peer-*: has-*: not-*: data-[state=open]: aria-*: open: required: invalid:`
  `sm: md: lg: xl: 2xl: max-*: min-[…]:` (follow the window width), `dark:` (class `.dark` on an ancestor),
  `print: portrait: landscape: motion-safe:`.
- Sciter-only variants: `expanded: collapsed: current: node: tab-focus: owns-focus: focusable: popup: owns-popup: busy:`
  `incomplete: animating: drag-over: drag-source: drop-target: window-root:`; others via `[&:theme(dark)]:`.
- Not sure a class works? `sciterwind explain <class>` prints Tailwind's CSS, the Sciter CSS and why.
- Build output lists classes Sciter cannot support; fix those, do not ignore them.

## Motion
`transition-*`, `duration-*`, `ease-*`, `delay-*`, `animate-*` work as written (translated to Sciter's transition
shorthand and complete keyframes). Extra Sciter curves: `ease-quad-out`, `ease-quart-out`, … and `ease-snappy`.
Feedback `duration-100 ease-snappy`; panels `duration-200 ease-quart-out`; animate opacity/transform.
Sciter does not restyle when only a `data-*` attribute changes from script: toggle a class too.
Script motion: `el.replaceContent(jsx, {effect, duration, ease})`, `el.morphContent(step, {duration, ease})`.
Details: docs/MOTION.md in the SciterWind repo.

## Themes
Tokens live in `sciterwind.css` under `@theme { --color-primary: …; --radius-card: 12px; }` and give
utilities `bg-primary`, `text-primary/80`, `rounded-card`. Theme classes override tokens:
`.dark { --color-primary: … }`, `.theme-ocean { … }`. Switch at runtime (no rebuild):
`tw.setDark(true)`, `tw.followSystemTheme()`, `tw.setTheme("ocean")`, `tw.setTokens({"color-primary": "#a855f7"})`.
Prefer theme variables over `dark:` utilities. `setDark()` also sets `Window.this.ambience`.

## Performance (measured in the engine)
- **No `vh`/`vw` on elements that stay on screen** (`h-screen`, `h-svh`, `w-screen`): one matched viewport unit makes every
  window resize restyle the whole page (6 ms → 100+ ms per step). Use `h-full` or `flex-1` (body already fills the window).
  `min-h-screen` is safe: the build turns it into `height:*`. Short-lived popups (`max-h-[80vh]` in a dialog) are fine.
- Restyles cost stylesheet size × displayed elements: render long lists with `behavior: virtual-list`, and hide inactive
  views with `hidden` (display:none subtrees are cheap).

## Dynamic class names
The build only sees class names written in full somewhere in the sources. For `bg-${tone}-500`,
write a map of full names (`{ok: "bg-green-500", bad: "bg-red-500"}`) or add
`@source inline("bg-{green,red}-500");` to sciterwind.css. `tw.startRuntime()` styles unseen classes
at runtime with inline styles (base, `dark:`, breakpoints only; no hover/focus) and in dev records them
in `.sciterwind/runtime-classes.txt` so the next build makes them static.

## Not available in Sciter (use instead)
| Avoid | Use |
|---|---|
| `object-cover/contain` on `<img>` | a div with `bg-[url(...)] bg-cover bg-center` |
| `sticky` | a fixed header outside the scroll area (`flex flex-col h-screen` + `overflow-y-auto` body) |
| `drop-shadow-*`, `mix-blend-*`, `mask-*` (filters and `backdrop-blur-*` work; at most two filter utilities combine per element) | `shadow-*`, solid or `/opacity` colors |
| `order-*`, `flex-row-reverse`, `flex-col-reverse` | reorder the markup |
| `row-span-*`, `grid-rows-*` with auto rows | nested grids (`col-span-full` works next to a `grid-cols-N`) |
| `columns-*`, `@container`/`@sm:` | breakpoints |
| `shadow-*` + `ring-*` on a checkbox/radio (other elements combine them) | `border-*` + `ring-*` |
| `file:`, `backdrop:` | (not stylable) |
| `scrollbar-gutter-*`, `scrollbar-track-*` (the track does not paint) | `scrollbar-thin` / `scrollbar-none` / `scrollbar-thumb-*` work (build only, not runtime mode) |
| `h-full` inside an auto-height parent or a scroll container (resolves to 0) | give the parent a height, or use flex (`flex-1`) |
| `md:flex-col` + `items-*`/`justify-*` | works (alignment follows the active direction) |
| `flex-col flex-wrap` with a fixed height (wrapping columns) | never wraps in SciterWind (the column stays one column) |

Differences to keep in mind: Sciter flex items do not shrink (`shrink-0` is the default); `basis-*`
maps to `w-*` (row) / `h-*` (`flex-col`); `calc()` mixing units inside a custom property
(`[--x:calc(100%-2px)]`) cannot work (Sciter never evaluates calc() in variables; same-unit ones are
folded at build time). Exclude vendored files that list class names: `@source not "lib/x.js";`.

## Verify
Check the result in the real engine with SciterAgent (skill `sciteragent`): `open`, `screenshot`,
`css` (lists declarations Sciter ignored), `doctor`.
