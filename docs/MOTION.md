# Motion in SciterWind

Engine facts behind this page: `docs/ENGINE-FINDINGS.md` round 13. Checked by `bun test/motion.test.mjs`.

## Tailwind classes, as written
| Classes | Sciter CSS |
|---|---|
| `transition`, `transition-colors`, `-opacity`, `-shadow`, `-transform`, `transition-[height]` | one `transition` shorthand per property: `color var(--tw-ease, …) var(--tw-duration, 150ms) var(--tw-delay, 0s), …` |
| `transition-all` | expanded to `color, background-color, border-color, opacity, box-shadow, transform, width, height, left, top, right, bottom` (Sciter does not animate `all`) |
| `transition-none` | `transition: none` |
| `duration-*`, `ease-*`, `delay-*` | set `--tw-duration`, `--tw-ease`, `--tw-delay` (reset per element, so they do not leak to children) |
| `animate-spin/ping/pulse/bounce`, `animate-[…]`, your own `@keyframes` | keyframes get the missing `from`/`to` step, `translateX/Y` → `translate(x, y)` |

Runtime mode (inline styles) emits the same declarations and variables but is not engine-checked for motion; keyframes must come from the build.

## Snappy choices
Tailwind's defaults stay (150ms, `cubic-bezier(0.4, 0, 0.2, 1)`). Sciter's own curves are available as
`ease-quad-out`, `ease-cubic-out`, `ease-quart-out`, `ease-quint-out`, `ease-expo-out`, `ease-sine-*`, `ease-circ-*`,
`ease-back-out`, `ease-elastic-out` (each also `-in`, `-in-out`) and `ease-snappy` (= quad-out).
- press/hover feedback: `transition-colors duration-100 ease-snappy`
- menus, popovers, tooltips: `duration-150 ease-quart-out` (enter), `duration-100 ease-quad-in` (exit)
- panels, sheets, accordions: `duration-200 ease-quart-out`; animate `opacity` and `transform`, which only repaint

## Avoid
- `steps()` and unknown easing names (the transition jumps).
- Keyframes that animate layout (`width`, `height`): they do not relayout. Use a transition on the property, or `morphContent`.
- Starting a transition or animation only by setting a `data-*` attribute from script: Sciter does not restyle for it. Toggle a class as well (or re-render the element), or set the attribute when the element is created.
- Two elements with identical target rules but different `duration-*`/`ease-*`: Sciter gives both the first one's settings.

## Enter and exit (shadcn `animate-in fade-in-0 zoom-in-95 slide-in-from-top-2`)
Not built into SciterWind (SciterCN ships them in its stylesheet). Pattern that works in Sciter:
```css
@keyframes enter { from { opacity: var(--tw-enter-opacity, 1); transform: translate(var(--tw-enter-translate-x, 0), var(--tw-enter-translate-y, 0)) scale(var(--tw-enter-scale, 1)) rotate(var(--tw-enter-rotate, 0deg)); } }
@utility animate-in { animation: enter var(--tw-duration) var(--tw-ease) both; }
@utility fade-in-* { --tw-enter-opacity: calc(--value(number) / 100); }
```
The build adds the `to` step, folds the `calc()` (Sciter cannot evaluate calc() in a variable) and keeps the
`--tw-enter-*` / `--tw-exit-*` variables live. Reading `--tw-duration`/`--tw-ease` makes `duration-*`/`ease-*` apply.
Exit animations need the element to stay until `animationend` (remove it then).

## Script-driven motion (native APIs, engine-verified)
- `el.replaceContent(<New/>, {effect: "slide-left", duration: 200, ease: "quad-out"})`: animated content swap,
  returns a promise. Effects: blend, blend-atop, slide-*, slide-over-*, remove-*, scroll-*. Good for tabs, carousels, steppers.
- `el.morphContent(p => { …; return true; }, {duration: 200, ease: "quart-out"})` and
  `el.animate(p => …, {duration, ease})`: a step callback with eased progress 0…1 at the frame rate. Use for
  height (accordion), numbers, or anything CSS cannot animate. `el.animate(step, {FPS: 30})` loops until the step returns false.
- `el.scrollTo({top, behavior: "smooth"})`: smooth scrolling with a fixed short curve.
- `el.paintForeground = gfx => …` (+ `el.requestPaint()`): custom drawing, e.g. spinners and progress rings.
- `el.popup(popup, {animationType: "blend" | "inflate" | "slide" | "roll", animationDuration})`: popup window
  appearance (accepted; the motion itself could not be screenshotted).
