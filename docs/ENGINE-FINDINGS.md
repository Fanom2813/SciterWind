# Sciter engine findings behind SciterWind

Tested on Sciter 6.0 (sciter-js SDK, macOS, Skia backend) through SciterAgent: real pages, read back with
`getBoundingClientRect`, `getComputedStyle` and `@debug` `getStyleRulesOfElement().usedStyleProperties`.
`test/layout.test.mjs` re-checks the most important ones. Where these findings disagree with the SDK docs,
the engine result wins; those cases are marked **(docs differ)**.

## Selectors and at-rules

| Construct | Result |
|---|---|
| Escaped class names: `.hover\:x`, `.w-1\/2`, `.p-0\.5`, `.\[width\:77px\]`, `.data-\[state\=open\]\:x`, `.group\/item`, `.\!x`, `.-x` | ✅ |
| Hex escape with space terminator `.\32 xl\:x` | ❌ use `.\32xl\:x` |
| `:has()`, `::marker`, `:nth-child(odd)`, `:not(:last-child)`, `~`, `>` | ✅ |
| `:is()`, `:where()`, `:not(a, b)` lists, `:nth-child(2 of .x)` | ❌ the whole rule is dropped |
| `:focus-visible`, `:focus-within`, `:enabled`, `:required`, `:indeterminate`, `:target`, `:open`, `::placeholder`, `::selection`, `::file-selector-button`, `::backdrop`, `:user-invalid` | ❌ (Sciter has `:tab-focus`, `:owns-focus`, `:expanded`, `:popup`, `:empty` for empty inputs) |
| `@media (min-width: …)`, `@media (width >= …)`, `@media screen and (…)`, `@supports` | ✅ |
| `@media (width >= …)` reacts to **window** resizing | ✅ **(docs differ: the docs say screen size)** |
| `@media (prefers-color-scheme)`, `(hover: hover)`, `(prefers-reduced-motion)`, comma lists, `not all and` | ❌ |
| Built-in media vars: `system-ambience` ("light"/"dark"), `orientation-portrait`, `high-contrast`… usable as `@media (system-ambience == "dark")` | ✅ |
| Custom media vars via `Window.this.mediaVars({twW: 1024})` and `@media (twW >= 640)` | ✅ |
| `@layer`, `@container`, CSS nesting `&` | ❌ |
| One unparsable at-rule (e.g. range syntax in some contexts) | can invalidate the rest of that `<style>` block, so test each construct in its own block |
| A rule matching `::before`/`::after` without `content` | Sciter **creates** the pseudo boxes (empty rows, phantom grid cells) |

## Style sets, themes, file watching

| Construct | Result |
|---|---|
| Nested set vs outer set | the inner one wins whatever the specificity (only outer `!important` beats it); outer rules still apply inside |
| Inner `display: flex` over outer `flex-direction: column` | the inner one wins: the row layout comes back |
| `@media` custom variables and `window-ambience` inside a set | ✅ |
| `ui-ambience` (in Sciter's docs) | ❌ undefined here; use `system-ambience` |
| `Window.this.ambience = "dark"` | fires `mediachange`; `system-ambience` still reports the OS |
| Reading a file watched with `sys.fs.watch` (macOS) | raises an event |
| `sys.fs.sync.stat(missing)` | returns `null`, no error; watching then closing a missing folder crashes the engine |

## Values

| Construct | Result |
|---|---|
| `var(--x)`, `var(--x, fallback)`, `:root` variables, `calc()`, `clamp()`, `rem`, `oklch()`, `rgb(r g b / a)`, `#rrggbbaa` | ✅ |
| Nested fallback `var(--a, var(--b))`, empty variable `--a: ;`, `rgb(var(--channels))` | ❌ |
| `min()`, `max()`, `color-mix()`, `round()`, `calc(infinity * 1px)`, `fit-content` | ❌ |
| `morph(color, opacity:50%)`, also with `var()` | ✅ (`morph(currentcolor, …)` gives a wrong colour) |
| Variables inside `transform` functions and gradient colour stops | ✅ |
| Custom properties inherit (no `@property inherits:false`) | always |
| Changing variables at runtime: class toggle, `document.style.variables({...})` | ✅ every dependent rule updates |
| Adding CSS after the document has loaded: a `<style>` (via `innerHTML` or `textContent`), a new `<link>` (file or `data:`), `styleset="file.css#set"`, `CSS.set` on existing or JSX-created elements | ❌ ignored (a class-toggle control restyles fine); only a `<style>` inserted while the document is still loading applies. Runtime styling must use inline styles (`element.style.set`). SciterCN confirmed it with shadcn's ChartStyle `<style>`; chart colours went to inline `--color-*` custom properties on the chart container instead. |
| Swapping `tw.css` in place (detaching the `<link>`) | ❌ detached rules stay applied; `Window.this.load(location.href)` reloads and picks up the new file ✅ |
| `@sys` (fs, fs.watch, spawn) | needs the host to enable `SCITER_SET_SCRIPT_RUNTIME_FEATURES` (scapp does; SciterAgent now does) |
| Root font size | system font (≈10pt / 13.3px), **not 16px**, so the preflight sets 16px |
| `opacity: 50%` | ❌ use `0.5` |

## Properties

- **Ignored:**
  - sizing and positioning: `inset`, `aspect-ratio`, `object-fit`, `position: sticky`
  - logical margins: `margin-block`
  - individual transforms: `translate`, `rotate`, `scale`
  - effects: `filter`, `backdrop-filter`, `mix-blend-mode`, `mask-*`, `clip-path`
  - text: `text-wrap`, `text-underline-offset`, `font-variant-numeric`, `line-clamp`, `columns`, `hyphens`, `user-select`
  - rendering hints: `isolation`, `will-change`
  - scrolling and input: `scroll-behavior`, `scroll-margin`/`scroll-padding`, `touch-action`
  - form styling: `accent-color`, `caret-color` (Sciter: `text-selection-caret-color`)
  - layout: `table-layout`, `display: contents`
- **Applied:** `padding-inline`, `gap`, `row-gap`/`column-gap`, `display: flex|grid|inline-flex`,
  `flex-direction: column`, `flex-wrap`, `flex` shorthand, `grid-column: span N`, `grid-column-start`,
  `grid-template-columns: 1fr 1fr` / `repeat(3, 1fr)`, `grid-auto-columns`, `place-items`, `justify-items`,
  `align-self`, `box-shadow` (multiple layers), `text-shadow`, `transition-*`, `animation` (also through `var()`).

## Flex and grid behaviour (geometry tests)

| Tailwind expectation | Sciter |
|---|---|
| `justify-content: center` | ✅ |
| `justify-content: flex-end` | ❌; `end` ✅ |
| `space-between`, `space-around`, `space-evenly` | ❌; springs (`margin-left: *` on children, `border-spacing: *`) ✅ |
| `align-items: *` | ❌ ignored completely; children **stretch** by default |
| Cross-axis centring | container `content-vertical-align: middle` + children `vertical-align: middle; min-height: max-content` ✅ (keeps input/button padding; `align-self` alone loses input padding) |
| Column direction | `justify-*` → `content-vertical-align`; `items-*` → children `align-self` |
| `align-self: center` | ✅ |
| `flex-grow: 1` alone | ❌; `flex: 1 1 auto` ✅ |
| `flex-basis`, `order`, `flex-direction: *-reverse` | ❌ |
| `flex-shrink` | items never shrink; `shrink-0` is effectively the default |
| `margin: auto` | ❌; `margin-left/right: *` ✅ |
| `grid-template-columns: repeat(N, minmax(0, 1fr))` | ❌; `1fr …` ✅ |
| `grid-column: 1 / -1`, `2 / 4`, `grid-row: span N`, `grid-auto-rows` | ❌ |
| `truncate` inside `flex-1 min-w-0` | needs `max-width: 100%` on the nowrap block |

## Built-in controls

- `<button>`, `<input>`, `<textarea>` and `<select>` get their look and behaviour from built-in style-sets
  (`style-set: std-button` with `style-set-base: std-button-base`, `std-edit`/`std-edit-base`, …).
- The visual set fixes heights (button `height: 1.4em`). Under `box-sizing: border-box` that squashes Tailwind
  padding, so the preflight resets `height: auto`.
- **Built-in** sets lose to author rules, so utilities override them. Sets **you define** with `@set` win over
  author rules, so don't redefine sets to restyle controls.
- `border: 0 solid` (shorthand with a unitless 0) is drawn as a visible border; use `border-width: 0; border-style: solid`.

## Text placement (vs Chrome, `tools/text-vs-chrome.mjs`)

- On macOS Sciter cannot load San Francisco by name. `system-ui`, `-apple-system`, `ui-sans-serif`, `SF Pro`,
  `Inter` (when it isn't installed) and even `Lucida Grande` resolve to the same Helvetica-metric font.
  Loading `/System/Library/Fonts/SFNS.ttf` through `@font-face` works, but the variable font's weights do not
  vary (400 = 700).
- Helvetica in Sciter draws text higher than Chrome draws San Francisco: about 0.5–1px for 12–16px UI text,
  and 2–3px for 18–24px. Even with the same font, Sciter places Helvetica about 1px higher than Chrome.
- `"Helvetica Neue"` in Sciter lands where Chrome puts San Francisco: 0px for large text, within 1.5px
  for `text-xs`. Arial is also close.
- Unitless line-heights: Sciter rounds the line box up (14px × 1.4286 = 20.0004 → 21px). Truncated values
  (1.428571) give Chrome's 20px.
- `baseline-shift` has no effect on text inside a line box.
- Font weight does not change vertical placement.

## Scripts and lifecycle

- Sciter's QuickJS has no public class fields and cannot parse a method named `static(…) {}`. Bundles are
  lowered to ES2020, and `static(` is rewritten to `["static"](`. BigInt works.
- Calling `Window.this.load()` from inside a `setTimeout` callback crashes the engine (abort in
  `html::view::on_element_timer`). Close `sys.fs.watch` watchers first, then defer with `document.post()`.
- `contentchange` fires on `document` when elements are added or removed (append, innerHTML), not when
  classes change through `classList`.
- `fetch()` of a local file returns fresh content every time (no cache), but rejects query strings on `file://` URLs.

## More engine rules (round 3)

| Construct | Result |
|---|---|
| `--x: calc(...)`, then `var(--x)` anywhere (width, padding, inside `translate()`) | ❌ never evaluated (reads as 0 or invalid), even without var() inside the calc. A literal `calc()` in a property works. SciterWind folds such values at build time. |
| `transform: skewX()` / `skewY()` | ❌ invalidates the whole transform; `skew(x, y)` ✅ |
| `box-shadow: var(--a)`, or a layer with var() inside | ✅ |
| `box-shadow: var(--a), var(--b)` or `var(--a), <literal>` | ❌ |
| `box-shadow` with several layers | painted **last on top** (CSS: first on top) |
| `calc(3px + var(--x))` as a shadow spread | ❌ |
| `radial-gradient(red, blue)` without a shape | ❌ renders nothing; `radial-gradient(ellipse, …)` / `circle` ✅ (also with var() stops and `at …`) |
| `clamp(a, b, c)` with var() and % | ✅, which gives `min()`/`max()`; `calc()` inside `clamp()` ❌ |
| `morph(A, B, mix:30%)` | ✅ two-colour mix (the second colour is the second argument); `morph(A, mix:…, B)` ❌ |
| Per-element reset `* { --tw-…: … }` for 20 variables | ~8% slower full restyle on 3000 elements, no memory growth |
| CSS transitions (`transition: opacity 2s linear`) on class change | ✅ (sampled mid-way) |
| Transition on an element shown by `element.popup()` with `:popup { opacity: 1 }` | the element reports `:popup` and `state.animating`; popups render in their own layer, so a window screenshot can't confirm it visually |
| `popup-animation:` property | reported ignored by the SciterCN session; pass the animation in `element.popup()` options instead |
| `width: 100%` (or any %) + `max-width`/`min-width` | ❌ the % width is not limited, in block, fixed and grid alike (found by the SciterCN session, reproduced). `width: *` and `clamp(min, P%, max)` ✅ (also with var() bounds). SciterWind emits clamp() bounded by `--tw-max-w`/`--tw-min-w`, which the max-w-*/min-w-* utilities set. |
| `getComputedStyle(el).display` / used style for `display:grid` | reports `block`, though the grid layout is applied |
| `display:grid` with no column template | ❌ the implicit column is sized to content (web: stretches), so `grid gap-4` stacks, `w-full` children and `-mx-4` footers shrink (found by the SciterCN session, reproduced). `grid-auto-columns: 1fr` ✅, which SciterWind adds unless columns are defined. |
| Custom property holding a comma list (`--font-sans: ui-sans-serif, system-ui, sans-serif`, multi-layer shadow tokens) | ⚠️ SciterAgent `doctor` reports `css-parse: unrecognized property name syntax` (found by the SciterCN session). Through `var()` only the **first** item is used: no font fallback past an unknown first family, and only the first shadow layer. The same lists written literally work. SciterWind inlines such tokens at use sites and drops them from `:root`. |

## Round 5 (shadcn port findings, mostly from the SciterCN session, reproduced here)

| Construct | Result |
|---|---|
| `oklch(L C H / a)` | ❌ wrong colour (white at 50% renders as black at 50%; channels lost). `oklch()` without alpha ✅; `morph(oklch(L C H), opacity:a)` ✅, also through `var()`. SciterWind rewrites to `morph()`. |
| Absolute child of an `absolute`/`fixed` parent | ❌ placed against the window or a farther `relative` ancestor (a fixed dialog's close button vanished) unless the parent declares `z-index` or `overflow` (any value, `z-index:auto` works). SciterWind adds `z-index:auto` to positioned rules. |
| `border-box` grid, auto height | ❌ leaves out padding and border (34px instead of 48px). The template-less grid ("stack") is translated to a flex column; real multi-column grids with padding still have this. |
| Implicit grid column | content-sized (web: stretches). Covered by the flex-column translation. |
| `width: 100%` in a grid cell / a padded `flex-wrap` row | resolves against the whole grid / the border box. `width: *` ✅ there (it also respects `max-width`), but `width: *` breaks inline form controls in a plain block and `align-self`-centred children, so it is only used under `.grid`, `.inline-grid` and `.flex-wrap`. |
| `transform: translate(calc(100% - 2px), 0)` | ❌; chained `translate(100%, 0) translate(-2px, 0)` ✅ (SciterWind splits such values). `getBoundingClientRect()` does not include transforms. |
| `<tr>` borders | ❌ not painted; cells can inherit them (`td { border-bottom-*: inherit }`), which the preflight does. `caption-side` is ignored. |
| Input showing its placeholder | is `:empty`, so `placeholder:` maps to `:empty`. `::placeholder` does not exist. |
| Flex `align-items: stretch` | the default; an explicit `> * { width: * }` rule would override children's own widths (removed). |
| Percent heights (`height: 100%`, `*`, `max-height: 100%`) against an auto-height parent or in scroll containers | resolve to 0 (web: auto). No translation; give the parent a height. |
| Absolute children with `%` offsets/heights inside a flex-sized (`*`) parent | resolve to 0. |
| `@keyframes` ending at `auto` (`to { height: var(--x, auto) }`) | leaves the element at 0 after the animation; animate to a length. |
| Crash reports (SciterCN) | `html::overlapping_x` in `block_horizontal::calc_intrinsic_widths` when two SVGs in a flex-row button swap `display` on re-render; `getBoundingClientRect()` during a Reactor update. |
| Not reproduced here | `grid-template-columns: auto 1fr` splitting 50/50 (auto column was content-width in my test); bare text in `flex justify-center` not centred (it was centred). |
| `a { text-decoration: inherit }` (shorthand or longhand), a less specific rule | ❌ beats `.underline { text-decoration-line: underline }` on links (found by the SciterCN session). With `a { text-decoration-line: none }` the utility wins in every rule form; the preflight uses that. A link inside an underlined parent does not show the parent's line. |
| `morph(A, transparent, mix:p%)` | multiplies A's alpha by (1 − p): a 15% token at `/30` gives 4.5%. `morph(A, opacity:p%)` replaces the alpha instead. On opaque colours both are identical (no darkening). SciterWind uses the mix form for opacity modifiers. |
| Window screenshots | stop at the screen height (~1150px here) even when the viewport is taller; pixel checks must stay above that. |

## Round 7 (AI/chat components, SciterCN reports, reproduced where marked)

| Construct | Result |
|---|---|
| `@supports (content:counter(line) / '')` and other non-trivial conditions | 💥 engine crash (reported). SciterWind keeps only plain `(property: value)` conditions joined by and/or/not, and drops the rest. |
| Nested `calc(calc(a) - 1px)` | ❌ "function 'calc' not found" on every restyle (reproduced); parentheses `calc((a) - 1px)` ✅. Inner calc() is flattened. |
| `content: var(--tw-content)` on pseudo-elements | ✅, so `--tw-content` stays a live variable and other `after:` utilities no longer reset content to `""`. |
| `X:where(.dark *)` inside a group selector | ancestor conditions now go at the start (`.dark .group… .x`) |
| Overflow-hidden flex item (`<span class="flex"><span class="truncate">`) | ❌ collapses to 0×0 (reproduced). `width: max-content; min-height: max-content` (+ `max-width: 100%`) shows the text and still truncates in a narrow row; SciterWind adds that for truncate items of flex parents unless they size themselves. |
| `%` width of a flex-row child | resolves against the parent's border box (reproduced: 200 instead of 160). `w-full` gets `width: *` under flex rows. |
| `w-fit max-w-[80%]` | reported: renders at 80% even for short text (max-content + percentage max-width). |
| `role="radio"` on a div | reported: Sciter applies native radio behaviour and the div stops painting. Avoid role="radio" on styled divs, or use a real input. |
| Specificity | Sciter has no `:where()`, so group/peer variant selectors carry the group's class weight: `.group[data-checked] .x` (0,3,0) vs Tailwind's (0,2,0). Within group variants, order matches Tailwind, but a group variant now beats a single-variant utility regardless of order. |
| "A grid's children sometimes don't paint" | reported, not reproduced; no repro yet. |

## Round 8 (sidebar, calendar, carousel, toasts: SciterCN reports, reproduced where marked)

| Construct | Result |
|---|---|
| `min-width: 0` on a flex item that doesn't size itself | ❌ the item becomes 0 wide (reproduced); `none`/`unset` give the natural width. With `flex-1` (the truncate pattern) 0 is needed. SciterWind emits `none` only for items without flex-*/w-*/grow/basis-* classes. |
| `basis-*` | follows the parent's direction now (`.flex-col > X` sets height, otherwise width) |
| Absolute box with `top:0; bottom:0` and an explicit height | ❌ the height is ignored and the box stretches, with auto margins or `*` (reproduced). `inset-y-0` + `my-auto` (and `inset-x-0 mx-auto`, `inset-0 m-auto`) pairs become top/left 50% plus a −50% second translate. |
| Single-keyword `transform-origin: bottom` | ❌ read as the x position (reproduced); two values work. Keywords become percentage pairs. |
| `position: fixed` when `<html>` scrolls | reported: scrolls with the page |
| `el.style.transform = "translateX(…)"` | reported: rejected; `translate(x, y)` works (CSS output already uses translate()) |
| `el.style.transition = …` at runtime | reported: cannot be set |
| `truncate` without an explicit height | reported: clips descenders |
| Absolutely positioned `<select>` | reported: inflates its parent |

## Round 9

| Construct | Result |
|---|---|
| `overflow: hidden` (or `clip`) flex/grid item | ❌ collapses to its minimum height (reproduced: a 3-line card measured 34px instead of 137px; found by the SciterCN session). `min-height: max-content` ✅. SciterWind adds it, except for items with h-*/min-h-*/max-h-*/size-*, flex-sized items in a column, and scroll containers. |
| Growing flex item in a column (`flex-1 overflow-auto` inside `h-[200px] flex-col`) | ❌ `flex: 1 1 0%` alone grows to the content (500px) instead of taking the remaining space, so nothing scrolls (reproduced). `height: *` ✅ gives the remaining 170px. SciterWind adds it for flex-1/grow/flex-auto items of column (and grid-stack) parents. |
| Attribute class tests | `[class*=" flex-"]` also matches `flex-col`, and `[class*="w-"]` matches `min-w-0`; exclusions list the exact sizing classes instead |
| `sr-only` (Tailwind hides it with `clip-path: inset(50%)`) | the 1px box shows a sliver of text in Sciter (no clip-path). SciterWind adds `opacity: 0`; not-sr-only restores `opacity: 1`. |
| `align-self: auto` on a child of an items-center row | ❌ overrides the centring (the child goes to the top; reproduced). Dropped, since auto means "follow the parent". |

## Round 10

| Construct | Result |
|---|---|
| `display: flex` after `flex-direction: column` (`flex-col lg:flex`) | ❌ the later display rule resets the flow to a row (reproduced). The direction travels in a non-inheriting `--tw-flex-dir` variable that every `display:flex` rule reads; `flex-col`/`flex-row` set it. |
| `flex-direction: column` + `flex-wrap: wrap` | ❌ becomes a vertical wrap: with auto height every child gets its own column, so the box ends up wide and short and the children sit side by side (reproduced; with a fixed height it wraps like the web). `flex-wrap` reads `--tw-col-wrap`, which a column sets to `nowrap` (the web never wraps an auto-height column). |
| `align-self: auto` on a column child | ❌ shrinks the child to its content (6px); in a row it stretches. `align-self: stretch` ✅ stretches in both directions and keeps an explicit `w-*`/`h-*`. `items-stretch` emits it to undo a co-present `items-center`. |
| Row with `content-vertical-align: middle` + a child with `vertical-align: top` | ❌ the child lands 11px down and pushes its centred sibling to 33px (reproduced). `align-self` alone positions row children correctly; with the container setting, a `*` margin on the free side fixes it. `self-start/end/center` add those springs (both directions). |
| `left` + `right` + `width` (and `top` + `bottom` + `height`) on an absolute box | ❌ stretches between the insets and ignores the width; CSS ignores `right`/`bottom` (reproduced). `right-*`/`bottom-*` (and `inset-*`) become auto when a left/top and a width/height utility are present. |
| `display: -webkit-box` (`line-clamp-*`) | ❌ unknown; an inline-flex item shrinks to min-content (one word per line). No `lh` unit (`2lh` = 2px) and no multi-line ellipsis. `line-clamp-1` becomes truncate, `line-clamp-N` an overflow-hidden box `N × 1.5em` high. |
| Width fill rule vs responsive widths | `.flex:not(.flex-col) > .w-full { width: * }` outranked `sm:w-auto`; width rules inside `@media` are repeated under the same parents. |
| SVG path arcs with packed flags (`A7 7 0 1115.71 9`) | reported by SciterCN: not rendered (lucide `cloud-upload`); write the flags separated (`0 1 1 15.71 9`). |
| `element.box("width", "inner")` inside a timer | reported: returns `{}` |
| `Intl`, `toLocaleString` | reported: not available |
| % heights of absolute children in a fixed-height box | reported: resolve to 0 |
| `aspect-square` cells in `grid-cols-6` | reported: collapse (no aspect-ratio in Sciter) |

## Round 11 (native building blocks, docs/NATIVE-BUILDING-BLOCKS.md, re-verified by pixels)

| Construct | Result |
|---|---|
| `filter`: blur, brightness, contrast, grayscale, hue-rotate, invert, opacity, saturate, sepia | ✅ render (pixel-checked). They read back empty in `usedStyleProperties`, so read-back probes (SciterAgent doctor, our coverage probe) wrongly called them ignored. The doctor and coverage now skip them. |
| `backdrop-filter: blur()` | ✅ blurs what is behind. `-webkit-backdrop-filter` is dropped silently. |
| `var()` inside filter (`blur(var(--b))`, `var(--a,) var(--b,)`) | ❌ no effect; only a lone `filter: var(--x)` worked. Tailwind's composite is resolved per utility; two filter utilities on one element get a combined `.a.b` rule. |
| `drop-shadow()` | ❌ renders nothing (space and comma syntax); dropped. |
| `grayscale(100%) brightness(50%)` (this order) | ⚠ brightness was lost in one run; Tailwind's order (brightness before grayscale) renders right. |
| `@supports (backdrop-filter: …)` | evaluated at build time: true (`supports-backdrop-filter:`), `not` → false. |
| Multi-line ellipsis | ✅ `overflow-y: hidden` (not `overflow: hidden`) + `text-overflow: ellipsis` + `max-height` shows the full lines that fit and ends the last with "…". Room for fewer than N lines (or exactly one) collapses the text into one overflowing line; about half a spare line shows a clipped extra line. `line-clamp-N` uses N × 1.6em, exact `N + ¼` lines when a text-*/leading-* utility is present. |
| `height: width(N%)` | ✅ height from the used width (fixed, %, flex `*`). `aspect-*` translates to it; grid-cols-6 `aspect-square` cells are square. |
| `<img>` in SciterAgent sessions | could not load images (file path or data URI) in this harness, so `foreground-size` for `object-cover/contain` stays unverified. |

## Round 12 (native-adoption audit, judged by pixels and geometry)

| Construct | Result |
|---|---|
| `grid-column: 1 / span N` in an N-column grid | ✅ spans all tracks. `1 / -1` makes the item vanish; an oversized `span 12` in 3 columns adds implicit tracks (the next row's cells shrink to 25px). `col-span-full`/`row-span-full` emit `1 / span N` under every `grid-cols-N`/`grid-rows-N` present. |
| `X::marker { size:*; border-radius:inherit; box-shadow:… }` | ✅ an extra layer under the content: its shadow shows together with a ring box-shadow on the element (text input, button, textarea, div). With padding + border it covers the padding box only, so the shadow starts inside the border. `::shadow` with the same CSS painted nothing. On checkbox/radio `::marker` is the glyph (it was replaced), on number input, select and hslider the shadow did not show. Used for `shadow-*` + `ring-*` on one element. |
| the same `::marker` layer and clicks | ❌ it hit-tests above the children and swallows every click (popover, menus, cards with `shadow-*`+`ring-*`). ✅ `hit-margin:-10000px` on the layer lets clicks through and keeps the shadow; `pointer-events:none` does not. |
| `--x: initial | unset | none | inherit` and `--x: ;` | ❌ none of them un-define a variable: `var(--x, fallback)` then renders nothing (or keeps the inherited value), never the fallback. A fallback is used only for a variable that is undefined. Arbitrary shadows (`shadow-[… #f00]`) therefore get their colour written in, because the `*` reset defines `--tw-shadow-color`. |
| `:incomplete` (img that failed to load), `:focusable` (button), `:window-root` (html) | ✅ match; added as variants together with `drag-source:`, `drop-target:`, `node:` (from docs, not exercised). |
| Default scrollbars | not drawn in macOS screenshots (overlay bars), with `overflow-y: scroll` or `auto`. |
| `vertical-scrollbar: name` + `@set name { .base{width:6dip} .slider{background:…} … }` | ✅ the slider draws with `overflow-y: scroll`, `auto` and `scroll-indicator` (not with `hidden-scroll`). `var()` inside the set resolves from the element and its ancestors. Widths 3, 6 and 8dip render. The track (`.base`, `.next-page`, `.prev-page` background) never painted. A set whose parts are hidden (`.base{width:0}` + `display:none` parts) shows no bar and the box still scrolls with the wheel; `overflow: hidden-scroll` too. Used for `scrollbar-thin` (6dip), `scrollbar-none`, and `scrollbar-thumb-*` (10dip set reading `--tw-scrollbar-thumb`). Inline styles from the runtime cannot define a set, so these utilities need the build. |
| Inline `<style>` of 32 KB or more | ❌ the whole block is ignored (32,655 bytes applied, 32,782 did not). A linked stylesheet of 53 KB applies; two inline blocks each under 32 KB apply. Link `tw.css`, never paste it into `<style>`. |

## Round 13 (motion: isolated timing tests, requestAnimationFrame sampling + pixels)

| Construct | Result |
|---|---|
| `transition: width quint-in 1000ms` (shorthand, one element) | ✅ follows its curve exactly (quint-in 0/0.03/0.2, quint-out 0.76/0.97/1, linear 0.25/0.5/0.75 at 250/500/750ms). |
| `transition-property` + `-duration` + `-timing-function` longhands alone | ❌ jump to the end (also with `transition-property: all` or a list). Earlier "linear for everything" results came from longhand elements borrowing another element's settings (next row). |
| Longhand modifier on top of a shorthand (`transition-duration: 500ms` in another rule) | ❌ ignored; the shorthand's values win. |
| `transition: all …` | ❌ jumps. A comma list of named properties animates each one. |
| `var()` in the shorthand (easing, duration, delay; defined, inherited or fallback) | ✅ works. |
| Delay in the shorthand (`… 1000ms 400ms`, or `var(--d)`) | ✅ starts 400ms late. |
| Easing names | ✅ `linear`, `ease`, `ease-in/out/in-out`, `cubic-bezier()`, and `quad`, `cubic`, `quart`, `quint`, `sine`, `expo`, `circ`, `back`, `elastic`, `x-back` × `-in/-out/-in-out`. `bounce-in/out` behave swapped against the usual naming. `steps()`, `x-elastic-*` and unknown names jump. |
| Several elements whose TARGET rules have identical content (`div.b.on{width:400px}`, or `#a.on{…}` / `#b.on{…}` with the same declarations) | ⚠ engine bug: all take the easing AND duration of the first one to transition, even when started 100–600ms later or with different transition classes. Target rules with different content keep their own settings. |
| `@keyframes` with only a `from` (or only a `to`, or only `50%`) | ❌ never runs. Both ends are needed; the build now adds the missing end (identity opacity/transform). Tailwind's `spin`, `ping`, `pulse` were affected. |
| `var()` inside `@keyframes` (opacity, `translate(var(--x), 0) scale(var(--s))`) | ✅ read from the animated element. |
| `translateX()`/`translateY()` in keyframes | ❌ unknown; `translate(x, y)` works (the build rewrites them). `rotate`, `scale`, `translate` animate. |
| `animation: var(--animate-spin)`, `animation-duration` longhand overriding a shorthand, `var()` duration | ✅ |
| Keyframe animation of `width` | ⚠ the value changes but layout is only recomputed while something else relayouts (a running transition); animate layout with transitions or `morphContent` instead. |
| A `data-*` attribute set from script (`setAttribute`, `attributes[]`, `dataset`) | ❌ does not restyle: `[data-open]{…}` rules, their transitions and animations do not apply until something else restyles the element (class change on it or an ancestor, a non-data attribute change). Present at creation it works. |
| Starting an animation | by a class added later ✅, an `open` attribute ✅, `:hover` ✅, `data-*` attribute ❌ (row above). |
| `element.replaceContent(jsx, {effect, duration, ease})` | ✅ returns a promise resolving at the end (614ms for 600ms), content swapped. Effects listed in sdk/docs/md/DOM/Element/README.md. |
| `element.morphContent(step, {duration, ease})`, `element.animate(step, {duration, ease})` | ✅ step(progress) about 60 times a second with eased progress (quad-out 0.44 at 250ms of 1000ms); return false (morph) / false (animate) to stop. `animate(step, {FPS: 30})` runs at about 30. |
| `element.scrollTo({top, behavior: "smooth"})` | ✅ animated, fixed fast curve (about 300ms for 600px), no duration option. |
| `element.paintForeground = gfx => …` | ✅ draws. |
| `element.popup(el, {animationType: "slide", animationDuration})` | ? returns a window object; popup windows cannot be screenshotted, motion unverified. |
| SciterAgent harness | ⚠ a long-lived session sometimes freezes every animation (values never advance); close and reopen the session. Sampling with a 30ms `setTimeout` loop can also starve the animation clock; use `requestAnimationFrame`. |

## Round 14 (select popup: pixels, including macOS `screencapture` of popup windows)
| Case | Result |
|---|---|
| `::before { position:absolute; inset:0; z-index:-1; backdrop-filter: blur(40px) }` (the translucent-menu layer) | ❌ painted over the children whatever the z-index (`isolate` on the host does not help): the 40px blur hides all content, leaving an empty white box. The host's own `backdrop-filter` keeps the content visible → the build moves a `::before`/`::after` backdrop-filter to the host. |
| `overflow:hidden` + `white-space:nowrap` box (truncate, line-clamp-1) in a fixed-height row (`h-7 py-2` button) | ❌ shrinks to the row's content height (10px for a 20px line), so the text hangs at the top. `min-height: max-content` keeps the line and `items-center` centres it as on the web → added to every truncate rule. |
| Element popup windows (`el.popup`, SciterCN menus/selects) | ✅ visible to macOS `screencapture -x` about 0.5s after opening (not to SciterAgent screenshots). |
| Native `<select>` dropdown popup | ? never appears in `screencapture`, even unstyled; `:owns-popup` and `:expanded` are set while open (an open-state ring on the select works). `<option>` takes markup; `select > caption / button / popup` are styleable. |

## Round 15 (performance: `bench/`, timed with `flushPaint()`, best of N)

| Case | Result |
|---|---|
| Window resize, no viewport units (3000 rules, breakpoints present) | ✅ about 6 ms per step: layout only |
| Window resize while **any element matches a rule with `vw`/`vh`** (even one leaf, even through `var()` or `calc()`) | ⚠ the whole document is re-matched on every step: about 100 ms on the same page. Rules that match nothing are free. **(not in the docs)** |
| `height: *` on a child of body | ✅ fills the window and grows with taller content; no restyle on resize |
| `min-height: 100%` | ❌ does not resolve against body |
| Crossing a width breakpoint | full restyle (expected) |
| Restyle cost | grows linearly with selector branches × displayed elements; `display:none` subtrees are cheap. Per branch: plain class cheapest; `> *`, `> :not(…)` subjects, `[class*=]` and `:has()` cost more |

SciterWind translates `min-height: 100vh/svh/dvh` (`min-h-screen`, `min-h-svh`) to `height: *; min-height: max-content`
(skipped when an `h-*`/`size-*` utility is on the element) and the build lists the classes that still use viewport units.

## Round 16: virtual lists and per-page styles

| Probe | Result |
|---|---|
| `behavior: virtual-list` with a Reactor component | works when `render()` returns the rows now in the buffer; a component without that is emptied by a re-render (the first version here also crashed the SciterAgent host) |
| SciterCN demo sidebar (107 rows) as a virtual list, best of 3 | chat/overview elements down by 214; theme toggle 327 → 254 ms (overview), 787 → 638 ms (dashboard-01); startup footprint in scapp 41 → 36 MB |
| Page-only stylesheet (hand-pruned, 420 → 93 KB), dashboard-01, best of 2 | theme toggle 808 → 377 ms, breakpoint crossing 554 → 233 ms |
| `@set` for per-page styles | ❌ `.dark .x` does not match when `.dark` is outside the set's host; global rules still apply inside; `style-set: name url(file.css)` did not apply in the test |
| Correction: that virtual-list sidebar was removed | scrolling broke in real use (mixed row heights, 40-row window): up/down loop; in a scripted wheel test it stopped at row 40 without requesting more |
| Sidebar collapse, click to first frame (SciterCN demo chat page) | about 0.34-0.8 s although the click handler returns in 2 ms; a flushPaint timing right after click() misses it, time to the next requestAnimationFrame |

