# Native Sciter building blocks: handoff for SciterWind (and SciterCN)

Probed on macOS with the SDK's libsciter through SciterAgent, judged by screenshot unless noted.
Repro pages: `native-probes/` (p, q: filters, virtual-list, style set; r: unsupported list; s: replacements).
Goal: translate Tailwind to what Sciter does natively instead of emulating or dropping the web way.

## Wrong or incomplete entries (fix in translation)
1. `filter` / `backdrop-filter` RENDER: blur, grayscale, brightness, invert, opacity, two combined,
   `blur(var(--b))`, backdrop blur. `src/translate.mjs` UNSUPPORTED_PROPS drops both.
   `drop-shadow()` showed nothing (space and comma syntax). Untested: saturate, sepia, hue-rotate,
   contrast, backdrop blur in popup windows, performance.
2. Multi-line ellipsis WORKS: `overflow-y:hidden; text-overflow:ellipsis; max-height:2.8em; line-height:1.4em`.
   `line-clamp-N` (translate.mjs ~602) only sets max-height.
3. `foreground-size:cover` on `<picture>` works: candidate for `object-cover/contain` (`<img>` untested).
4. `flow: grid(1 1 1, 2 3 4)` spans cells; `grid-column: 1 / -1` makes the item vanish.
5. `height: width(50%)` renders: candidate for `aspect-*` when the width is known to drive height.

## SciterAgent doctor false positives
Reports "ignored" for `filter`, `backdrop-filter`, `height: width(50%)` although they render
(probably `vertical-scrollbar` too, unconfirmed). It reads style properties back
(`SciterAgent/src/page/doctor.js`, probeDeclarations). Do not trust it alone: take a screenshot.

## Behaviors and building blocks that work
- `behavior:virtual-list` + `contentrequired` (rows rendered; scrolling untested)
- native `progress` / checkbox restyled with `appearance:none` and `::marker`
- `input type=hslider` and `form.value` (slider restyling untested)
- `aspect: Fn url(file.js)` attaches script from CSS
- `element.paintForeground = g => ...` draws with Graphics
- `::marker`, `foreground-color`, `@set` + `style-set` (static CSS)
- scrollbar style sets: SDK sample `samples.css/scrollbars-n-scrolling/scrollbar-styling-2.htm` works;
  our own attempt showed no bar

## Confirmed limits
clip-path, mask-image, mix-blend-mode, order, position:sticky, 3D transforms, aspect-ratio,
color-mix(in oklab), CSS added after load (`CSS.set` attempt also ignored).
Sticky: the SDK sample `samples.sciter/ideas/sticky-header.htm` toggles position:fixed from script.

## Suspected engine bugs (verify before relying)
- raw `oklch(0.9 0.1 100 / 0.5)` renders salmon, not pale yellow
- `border-shape: path()` painted at the page corner, outside its element

## From SDK docs only, NOT tested
menu / menu-bar / context-menu, native select/tree, date/calendar/masked/number, htmlarea, plaintext,
terminal, lottie; scroll-manner, hit-margin, popup-position, popup-animation; element.animate and
blend transitions (replaceContent); Reactor signals; Window blurBehind/material, takeOff, performDrag,
trayIcon, global hotkeys. Docs: `sdk/docs/md/`.
