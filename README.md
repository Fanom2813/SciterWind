# SciterWind

**Write Tailwind CSS classes in [Sciter](https://sciter.com) apps.**

AI agents (and most front-end developers) already know Tailwind. SciterWind lets them use it in a
Sciter UI unchanged: `class="flex items-center gap-4 p-4 rounded-lg bg-primary hover:bg-primary/90 md:grid-cols-3 dark:text-white"`.

It works like Tailwind itself: a build step scans your sources and writes **one small stylesheet
with only the classes you use**. The difference is that the CSS is written in Sciter's dialect.
Tailwind v4 generates the CSS, and SciterWind translates every rule into CSS the Sciter engine
actually applies. Each translation was verified in the engine.

| Light (indigo) | Dark + emerald theme, switched at runtime |
|---|---|
| ![](docs/images/demo-light.png) | ![](docs/images/demo-dark-emerald.png) |

The [demo](demo/index.htm) is plain Tailwind markup. Nothing in it is Sciter-specific.

## Quick start

Requires [Bun](https://bun.sh) (`bun install` in this repo), or use the standalone binary from `bun run build:bin`.

```sh
cd your-sciter-app
sciterwind init                          # sciterwind.css (theme tokens) + sciterwind.js (runtime helpers)
sciterwind dev --run "scapp index.htm"   # build tw.css, watch, start the app, live-reload on every save
```

```html
<link rel="stylesheet" href="tw.css">
<script type="module">import * as tw from "sciterwind.js"; tw.live();</script>
```

`sciterwind` here means `bun /path/to/SciterWind/bin/sciterwind.mjs` or `dist/sciterwind`. A
typical page builds in 30–100 ms. The demo dashboard (120 rules, preflight and tokens included) comes to 12.9 KB.

## The build, automated

| Situation | What runs |
|---|---|
| Developing | `sciterwind dev [--run "scapp index.htm"]`. It rebuilds on every save (only when the CSS changes) and `tw.live()` reloads the running app. Markup and script edits reload too. `live()` does nothing unless `dev` is running, so it can stay in the page. |
| Without the app | `sciterwind build -w` |
| Committing | `sciterwind hook install` adds a git pre-commit hook that rebuilds `tw.css` and stages it |
| CI / scripts | `sciterwind build --json`, which prints `{files, candidates, rules, bytes, ms, changed, unsupported[], rejected[]}` |
| Vendored files | `-x "lib/**"` or `@source not "lib/vendor.js";` in sciterwind.css. `@source "../shared";` adds sources. Generated bundles (`*.min.js`, `sciterwind-jit.js`) are never scanned. A token that makes Tailwind emit invalid CSS is isolated, skipped and reported (`rejected`). |
| Distribution | `bun run build:bin` produces `dist/sciterwind`, one executable with no `node_modules` (all CSS is embedded) |

## Per-screen CSS (`--split`)

Sciter re-matches every loaded rule when it restyles, so a large stylesheet makes resizing and theme
changes slow. `sciterwind build --split main.js` ships each screen only its own CSS:

```html
<link rel="stylesheet" href="tw.css">          <!-- theme variables and keyframes only -->
<body styleset="tw/app.css#app">               <!-- what main.js imports statically -->
```

```js
import { Screen, syncDark } from "./tw/screen.js";   // generated
<Screen src={__DIR__ + "pages/" + name + ".js"} />    // renders the module's default export
```

A screen's file holds only what `app.css` does not already give it. In Sciter a nested set beats an outer one
whatever the specificity, so a shared rule is dropped from a screen only when nothing left there (or in a
screen that loads it) would start winning over it; otherwise it is repeated. Small screens shrink a lot,
screens with many rules of their own only a little. To ship less:

- Keep the entry's imports small; `app.css` is always loaded.
- `@source not "data.js";` for files that hold data rather than markup.

Screens are discovered from `import()`, `loadScreen()` and `<Screen src>`; there is no list to keep.
A statically imported page still works, but its CSS lands in the importer's file (the size report shows
it). SciterCN: set `"split": "main.js"` in components.json.

Limits (engine behaviour):
- A selector inside a screen cannot depend on an element outside it. `dark:` is handled (call
  `syncDark()` after toggling `.dark` on `<html>`); `group-*`, `peer-*` or `rtl:` whose marker is in the
  shell do not reach into a screen.
- Shell rules do apply inside screens, so keep the entry's imports small.
- Class names built from pieces (`"bg-" + color`) are not found, as with Tailwind.
- A screen mounted inside another screen is deduplicated correctly only if the build can see the load
  (`import()`, `loadScreen()` or `<Screen src>` in the outer screen's files).
- Components that read the window size when they mount now mount after the screen has loaded.

Things to know:

- A bare `import()` loads the code but attaches no CSS. Use `<Screen src>`, or `loadScreen()` and put the
  returned `styleset` (plus `data-sw-screen`) on a wrapper element.
- `<Screen>` lays its page out in a column, like a `flex-col` parent.
- Anything you append to `<body>` yourself is outside the screen's styles. SciterCN's dialogs, sheets and
  drawers handle this.

## Themes

Themes work the same way as in Tailwind v4. Tokens are CSS variables declared in `@theme`, and
every utility reads them, so **changing a token re-themes the app at runtime** without a rebuild:

```css
/* sciterwind.css */
@import "sciterwind";
@theme {
  --color-primary: var(--color-indigo-600);
  --color-surface: var(--color-white);
  --radius-card: 12px;
}
.dark          { --color-primary: var(--color-indigo-400); --color-surface: var(--color-slate-900); }
.theme-emerald { --color-primary: var(--color-emerald-600); }
```

```js
import * as tw from "sciterwind.js";
tw.setDark(true);                              // .dark on <html> (dark: applies); window material follows
tw.followSystemTheme();                        // follow OS theme changes; setDark() still overrides
tw.setTheme("emerald");                        // .theme-emerald on <html>
tw.setTokens({ "color-primary": "#a855f7" });  // live token override
```

For fast switching, put colours in variables and use `dark:` only where a variable cannot do it. Don't
theme with `Window.this.mediaVar()`: in a variables-only test it was about 100 times slower than the class.

## Classes built at runtime

The build sees every class written in full in your sources. That covers maps such as
`{ok: "bg-green-500", bad: "bg-red-500"}`, and `@source inline("bg-{green,red}-500");` in
sciterwind.css also works. For classes that only exist at runtime:

```js
await tw.startRuntime({ themeUrl: "sciterwind.css" });
```

- Sciter ignores stylesheets added after the page has loaded (verified: `<style>`, `<link>`, `styleset` and
  `CSS.set` all fail). So the runtime compiles new classes in the app, using the bundled Tailwind v4 +
  SciterWind (`runtime/sciterwind-jit.js`, 136 KB gzip, ~35 ms per batch), and applies them as
  **inline styles**.
- At runtime it handles plain utilities, `dark:` and width breakpoints, and it re-applies them on resize and on class changes.
  It does not handle `hover:`/`focus:` or child selectors (`space-*`, `items-*`).
- In dev, it records those classes in `.sciterwind/runtime-classes.txt`, and the next build makes them
  static, so they end up in `tw.css` with full variant support.

## For agents

```sh
sciterwind skill install            # ~/.claude/skills/sciterwind/SKILL.md  (--project for ./.claude/skills)
sciterwind explain mx-auto ring-2   # Tailwind's CSS vs the Sciter CSS, and why
```

The skill tells agents to write ordinary Tailwind, which classes to avoid (with the Sciter alternative), how
themes and dynamic classes work, and to verify with [SciterAgent](../SciterAgent).

## What works

See **[docs/COVERAGE.md](docs/COVERAGE.md)**. It is generated from all 23,286 Tailwind v4.3 classes and
103 variant probes, and every emitted declaration is checked in the Sciter engine.

- **14,021 of 16,966 classes (82.6%) work**, natively or translated. This excludes Tailwind's 6,320 `mask-*` classes,
  because CSS masks don't exist in Sciter.
- **75 of 103 variant probes work**:
  - interaction states: `hover`, `focus`, `focus-visible`, `focus-within`, `active`, `disabled`
  - structural: `first`/`last`/`odd`/`even`/`nth-*`
  - relational: `group-*`, `peer-*`, `has-*` (including arbitrary `has-[…]`), `not-*`, `in-*`
  - attributes: `aria-*`, `data-*`
  - form states: `checked`, `required`, `invalid`, `open`, `placeholder-shown`
  - responsive and environment: all breakpoints, `min-*`/`max-*`, `dark`, `not-dark`, `print`, `portrait`/`landscape`, `motion-safe`
  - pseudo-elements: `before`, `after`, `marker`, `selection`, `placeholder` (as `:empty`)
- Sciter's own states are variants too:
  - `expanded:`, `collapsed:`, `current:`
  - `tab-focus:`, `owns-focus:`
  - `popup:`, `owns-popup:`
  - `busy:`, `drag-over:`, `animating:`
- `@apply` works: nested rules are flattened.
- Known engine limits with no translation are listed in [docs/ENGINE-FINDINGS.md](docs/ENGINE-FINDINGS.md):
  - percent heights against auto-height parents resolve to 0;
  - `%` offsets inside `*`-sized parents resolve to 0;
  - keyframes that end at `auto` leave the element at 0;
  - padded multi-column grids lose their padding in an auto height.

### How the translations work (examples)

| Tailwind writes | Sciter gets | Why |
|---|---|---|
| `mx-auto` → `margin-inline: auto` | `margin-left: *; margin-right: *` | `auto` margins don't center in Sciter; flex units do |
| `grid-cols-3` → `repeat(3, minmax(0, 1fr))` | `1fr 1fr 1fr` | `minmax(0,1fr)` tracks are rejected |
| `items-center` | container `content-vertical-align: middle` + children `vertical-align: middle; min-height: max-content` | Sciter flex ignores `align-items` and stretches children |
| `flex-col items-center`, `md:flex-col items-center` | children `align-self: center` (inside the breakpoint for `md:`) | the column axis, including responsive direction switches |
| `justify-between` | springs between children (`margin-left: *`) | `space-between` is ignored |
| `bg-red-500/50` → `color-mix(in oklab, …)` | `morph(var(--color-red-500), opacity:50%)` | no `color-mix()`; `morph()` keeps the token live |
| `rotate-45 -translate-x-1/2` | one `transform:` composed from `--tw-*` variables | no individual transform properties |
| `md:` → `@media (width >= 48rem)` | `@media (width >= 768px)` | rem → px (width queries follow the window in Sciter 6) |
| `has-[button]:p-0` → `:has(:is(button))` | `:has(button)` | `:is`/`:where` unwrapped at any depth; `:not(a, b)` → `:not(a):not(b)` |
| `focus-visible:` / `focus-within:` | `:tab-focus` / `:owns-focus` | Sciter state names |
| `2xl:` → `.\32 xl\:` | `.\32xl\:` | Sciter rejects the space-terminated escape |
| `truncate` | + `max-width: 100%` | Sciter sizes a nowrap block to its content |
| `skew-x-12` → `skewX()` | `skew(x, y)` inside the composed transform | no `skewX()`/`skewY()` (they invalidate the whole transform) |
| `shadow-md` (2 layers) | layers in reverse order | Sciter paints the last layer on top |
| `ring-2 ring-offset-2` | `.ring-2.ring-offset-2 { box-shadow: 0 0 0 4px ring, 0 0 0 2px offset }` | no `calc()` with `var()` inside a shadow |
| `bg-radial` | `radial-gradient(ellipse, …)` | Sciter renders nothing without a shape |
| `[--card-spacing:--spacing(4)]`, `translate-x-2` | `--card-spacing: 1rem`, `--tw-translate-x: 0.5rem` | `calc()` stored in a variable is never evaluated |
| `w-[min(var(--x),40px)]` | `clamp(-99999px, var(--x), 40px)` | no `min()`/`max()` |
| `bg-[color-mix(in_srgb,A_30%,B)]` | `morph(A, B, mix:70%)` | no `color-mix()` |
| `grid gap-4` (no columns) | + `grid-auto-columns: 1fr` | Sciter sizes the implicit column to its content, so stacks and footers shrink |
| `font-sans` → `var(--font-sans)` (a comma list) | the stack inlined at each use (+ a `@media MacOS` Helvetica Neue rule) | Sciter uses only the first item of a list held in a variable |
| `grid gap-4` (no columns) | `display: flex; flex-direction: column`; `grid` + `grid-cols-*` pairs restore `display: grid` | Sciter's grid content-sizes the implicit column and drops padding from a border-box auto height |
| `absolute`, `fixed` | + `z-index: auto` | otherwise Sciter doesn't make them the containing block of their absolute children |
| `oklch(1 0 0 / 10%)` (shadcn dark tokens) | `morph(oklch(1 0 0), opacity:10%)` | Sciter computes oklch with alpha wrongly |
| `w-full` in a grid cell or a `flex-wrap` row | `width: *` (under `.grid`, `.flex-wrap`) | % resolves against the whole grid / the border box there |
| `translate-x-[calc(100%-2px)]` | `translate(100%) translate(-2px)` | calc() with % doesn't work in transforms |
| `placeholder:text-*` | `:empty` | Sciter has no `::placeholder`; an input showing its placeholder is `:empty` |
| `tr` borders (`[&_tr]:border-b`) | cells inherit the row's top/bottom border (preflight) | Sciter doesn't paint `<tr>` borders |
| `w-full max-w-sm` | `width: clamp(var(--tw-min-w, 0px), 100%, var(--tw-max-w, 99999px))`; `max-w-sm` also sets `--tw-max-w` | Sciter's max/min-width don't limit a % width |
| Tailwind's `--tw-*` variables (`inherits: false`) | reset on every element, only for the families used | Sciter custom properties always inherit |
| `--text-sm--line-height: calc(1.25/0.875)` | `1.428571` (truncated) | Sciter rounds a 20.0004px line box up to 21px |

### Text rendering

Measured against Chrome on the same markup (`bun run test:text`). Two problems were fixed:

- **Sciter can't reach macOS's system font** (San Francisco) by name. `system-ui`/`-apple-system` silently
  become Helvetica, whose metrics drew text up to 3px higher than Chrome (large text), and about 1px higher
  for buttons, badges and labels. When the font stack starts with a system-font alias (Tailwind's default
  does), macOS gets Helvetica Neue instead, which sits where Chrome puts San Francisco. A custom
  `--font-sans` is left alone. Font stacks are written literally at each use, because Sciter reads only the
  first family of a list stored in a variable.
- Unitless line-heights are truncated, so line boxes keep Chrome's pixel height.

The worst difference vs Chrome went from 3px to 1.5px, and `text-xs` badges are the remaining case. The
preflight also sets a 16px root (Sciter defaults to about 10pt, which would shrink every `rem`), drops the
`::before/::after` reset (it makes Sciter create pseudo boxes), and neutralises the fixed height of
Sciter's built-in button/input style-sets, so padding works.

## What does not work

These are documented per class in [docs/COVERAGE.md](docs/COVERAGE.md). The big ones:

- **No engine support:**
  - `aspect-*`, `object-fit`/`object-position`
  - `sticky`
  - filters and `backdrop-*`
  - CSS masks, `mix-blend-*`
  - 3D transforms
  - container queries
  - `columns-*`, `line-clamp-*`, `order-*`
  - `flex-*-reverse`
  - `col-span-full`, `grid-auto-rows`
  - scroll snap/margin/padding
  - `accent-*`, `file:`, `backdrop:`
  - `contents`, `user-select`
- **Partly translatable:**
  - `min()`/`max()` become `clamp()`, unless an argument contains `calc()` or there are more than two arguments.
  - `calc()` inside a custom property is computed at build time, unless it mixes units (`calc(100% - 2px)`), because Sciter never evaluates `calc()` stored in a variable.
  - Likewise, a `calc()` max/min width (`max-w-[calc(100%-2rem)]`) still can't limit a `%` width.
- **Approximations:**
  - `justify-around`/`justify-evenly` (springs)
  - `basis-*` (`w-*`/`h-*`)
  - `w-fit` (`max-content`)
  - `dvh` (`vh`)
  - `not-dark:` (checks `.dark` on `<html>`)
- **Combining utilities:** `shadow-*` + `ring-*` on one element don't stack (the last one wins), because Sciter can't build a shadow list from variables.
  - `ring-N` + `ring-offset-M` do work: combined rules are emitted for every pair used, including under variants.
  - Transforms and gradients compose.

Engine facts behind all of this: [docs/ENGINE-FINDINGS.md](docs/ENGINE-FINDINGS.md).

## How it works

```
your files ──scan (Bun.Glob)──▶ candidates ──Tailwind v4 compile──▶ Tailwind CSS
   + .sciterwind/runtime-classes.txt                                    │
                                     src/translate.mjs (postcss) ◀──────┘
                                     ├─ flatten nesting, resolve --tw-* chains, keep theme tokens
                                     ├─ color-mix → morph, logical → physical, auto → *, repeat → tracks
                                     ├─ normalise selectors (:is/:where/:not lists/:has lists), map pseudo-classes
                                     ├─ @media → px / Sciter media vars, drop @layer/@property/@container
                                     └─ Sciter fixes: alignment (+ responsive direction), truncate, escapes, text
                                                                        │
                                                                  tw.css (only what you use)
```

| Path | Contents |
|---|---|
| `bin/sciterwind.mjs` | CLI (build, dev, explain, init, hook, skill) |
| `src/compile.mjs` | Tailwind with the SciterWind entry; CSS embedded via import attributes |
| `src/translate.mjs` | the translator; every rule records `tr:`/`drop:` notes |
| `src/scan.mjs` | candidate extraction |
| `css/preflight.css`, `css/variants.css` | Sciter preflight and Sciter-friendly variants |
| `runtime/sciterwind.js` | page helpers: themes, `live()`, `startRuntime()` |
| `runtime/sciterwind-jit.js` | in-app compiler (`bun run build:runtime`: Bun bundle → esbuild ES2020 → QuickJS patches) |
| `skills/sciterwind/SKILL.md` | the Claude skill |
| `tools/` | `coverage.mjs`, `engine-probe.mjs`, `text-vs-chrome.mjs`, `vcenter.mjs` (verified through SciterAgent) |

## Tests

```sh
bun run test           # translator unit tests (~0.3 s)
bun run test:layout    # 40 geometry/color/pixel checks in the real engine via SciterAgent (one window)
bun run test:runtime   # runtime classes + dev live reload, end to end (one window, temp project)
bun run test:text      # text placement vs Chrome (needs Google Chrome)
bun run coverage       # regenerate docs/COVERAGE.md (all classes, ~20 s, one hidden window)
```

## License

MIT, see [LICENSE](LICENSE). Bundled libraries: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
