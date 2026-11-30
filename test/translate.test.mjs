// Fast translator checks (no Sciter needed):  bun test test/translate.test.mjs
import { test, expect } from "bun:test";
import assert from "node:assert/strict";
import { createCompiler } from "../src/compile.mjs";

async function css(...classes) {
  const c = await createCompiler();
  return c.build(classes).css;
}
const has = (out, s) => assert.ok(out.includes(s), `expected:\n${s}\nin:\n${out}`);
const lacks = (out, s) => assert.ok(!out.includes(s), `did not expect:\n${s}\nin:\n${out}`);

test("spacing keeps theme variables (runtime theming)", async () => {
  const out = await css("p-4", "px-2");
  has(out, "padding: calc(var(--spacing) * 4)");
  has(out, "padding-left: calc(var(--spacing) * 2)");
  has(out, "--spacing: 0.25rem");
});

test("mx-auto becomes Sciter springs", async () => {
  const out = await css("mx-auto", "ml-auto");
  has(out, "margin-left: *");
  has(out, "margin-right: *");
  assert.doesNotMatch(out, /\.mx-auto \{[^}]*auto/);
});

test("grid-cols-N expands repeat(minmax)", async () => {
  has(await css("grid-cols-3"), "grid-template-columns: 1fr 1fr 1fr");
});

test("opacity modifier uses morph() and keeps the token", async () => {
  has(await css("bg-red-500/50"), "background-color: morph(var(--color-red-500), transparent, mix:50%)");
  has(await css("bg-red-500/30"), "background-color: morph(var(--color-red-500), transparent, mix:70%)"); // multiplies existing alpha
});

test("items-center: container + children rules, column aware", async () => {
  const out = await css("items-center");
  has(out, ".items-center:not(.flex-col):not(.grid) {\n  content-vertical-align: middle");
  has(out, ".items-center:not(.flex-col):not(.grid) > :not(.absolute):not(.fixed):not(.self-start):not(.self-end):not(.self-center):not(.self-stretch):not(.self-baseline) {\n  vertical-align: middle");
  has(out, ".items-center:not(.flex-col):not(.grid) > input {\n  min-height: max-content");
  has(out, ".items-center.flex-col {\n  content-horizontal-align: center");
});

test("variants: hover, focus-visible, dark, group-hover, breakpoints", async () => {
  const out = await css("hover:bg-blue-500", "focus-visible:ring-2", "dark:text-white", "group-hover:underline", "md:flex", "2xl:p-2");
  has(out, ".hover\\:bg-blue-500:hover");
  has(out, ":tab-focus");
  has(out, ".dark .dark\\:text-white");
  has(out, ".group:hover .group-hover\\:underline");
  has(out, "@media (width >= 768px)");
  has(out, ".\\32xl\\:p-2"); // Sciter rejects the "\32 xl" form
  lacks(out, "\\32 xl");
});

test("no web-only constructs reach Sciter", async () => {
  const out = await css("ring-2", "shadow-md", "space-x-4", "translate-x-2", "rounded-full", "text-sm", "bg-linear-to-r", "from-red-500");
  for (const bad of ["@layer", "@property", ":where(", ":is(", "color-mix(", "infinity", "margin-inline", "translate:"]) lacks(out, bad);
});

test("transforms compose through live variables", async () => {
  const out = await css("rotate-45", "-translate-x-1/2", "scale-150");
  has(out, "--tw-rotate: 45deg");
  has(out, "--tw-translate-x: -50%");
  has(out, "--tw-scale-x: 1.5");
  has(out, "transform: translate(var(--tw-translate-x, 0)");
});

test("gradients compose from/via/to", async () => {
  const out = await css("bg-linear-to-r", "from-red-500", "via-white", "to-blue-500");
  has(out, "linear-gradient(to right, var(--tw-gradient-from, transparent)");
  has(out, '.bg-linear-to-r[class*="via-"]');
  has(out, "--tw-gradient-via: var(--color-white)");
});

test("unsupported classes produce nothing", async () => {
  const c = await createCompiler();
  const { css: out, rules } = c.build(["sticky", "drop-shadow-md", "mask-linear-0"]);
  for (const s of [".sticky", ".drop-shadow-md"]) lacks(out, s + " {");
  assert.ok(rules.filter((r) => r.dropped).length >= 3);
});

test("preflight: 16px root, no ::before/::after reset, control heights", async () => {
  const out = await css("p-1");
  has(out, "font-size: 16px");
  lacks(out, "::before");
  has(out, "button, input, select, textarea {\n  height: auto");
});

test("user @theme tokens and theme classes pass through", async () => {
  const c = await createCompiler(`@import "sciterwind"; @theme { --color-brand: #ff0066; } .dark { --color-brand: #00ffaa; }`);
  const out = c.build(["bg-brand"]).css;
  has(out, "--color-brand: #ff0066");
  has(out, ".dark {\n  --color-brand: #00ffaa");
  has(out, "background-color: var(--color-brand)");
});

test("text: unitless line-heights are truncated so Sciter keeps the line box", async () => {
  const out = await css("text-sm", "text-lg");
  has(out, "--text-sm--line-height: 1.428571");
  has(out, "--text-lg--line-height: 1.555555");
});

test("text: default system font stack gets the macOS Helvetica Neue override", async () => {
  const out = await css("font-sans");
  has(out, "@media MacOS");
  has(out, '"Helvetica Neue", Arial');
  const custom = (await createCompiler(`@import "sciterwind"; @theme { --font-sans: Inter, sans-serif; }`)).build(["font-sans"]).css;
  lacks(custom, '--font-sans: "Helvetica Neue"');
});

test("md:flex-col switches alignment to the column axis inside the breakpoint", async () => {
  const out = (await css("md:flex-col", "items-center", "justify-center", "lg:flex-row", "flex-col")).replace(/\s+/g, " ");
  const md = out.slice(out.indexOf("@media (width >= 768px)"));
  has(md, ".items-center.md\\:flex-col > :not(.absolute):not(.fixed):not(.self-start)");
  has(md, "{ vertical-align: baseline");   // reset row
  has(md, ".items-center.md\\:flex-col > input { min-height: 0");
  has(md, ".items-center.md\\:flex-col { content-horizontal-align: center"); // set column
  has(md, ".justify-center.md\\:flex-col { content-vertical-align: middle");
  const lg = out.slice(out.indexOf("@media (width >= 1024px)"));
  has(lg, ".items-center.flex-col.lg\\:flex-row { content-vertical-align: middle");
});

test("runtime-recorded classes and @source inline are picked up", async () => {
  const c = await createCompiler(`@import "sciterwind"; @source inline("bg-{red,green}-500");`);
  const out = c.build([]).css;
  has(out, ".bg-red-500");
  has(out, ".bg-green-500");
});

import { extractCandidates } from "../src/scan.mjs";

test("scanner keeps balanced parens and quotes inside [...]", () => {
  const c = extractCandidates(`<b class="py-(--card-spacing) [&_svg:not([class*='size-'])]:size-4" x={cn("p-4", ok && "gap-2")}>(text-sm), w-1/2.</b>`);
  for (const k of ["py-(--card-spacing)", "[&_svg:not([class*='size-'])]:size-4", "p-4", "gap-2", "text-sm", "w-1/2"]) expect(c.has(k)).toBe(true);
  expect(c.has("py-(--card-spacing")).toBe(false);
});

test("calc() inside custom properties is folded at build time", async () => {
  const out = await css("[--card-spacing:--spacing(4)]", "translate-x-2", "-translate-y-1/2");
  has(out, "--card-spacing: 1rem");
  has(out, "--tw-translate-x: 0.5rem");
  has(out, "--tw-translate-y: -50%");
});

test("transforms use skew(x, y) (Sciter has no skewX/skewY)", async () => {
  const out = await css("skew-x-12", "rotate-45");
  has(out, "--tw-skew-x: 12deg");
  has(out, "skew(var(--tw-skew-x, 0deg), var(--tw-skew-y, 0deg))");
  lacks(out, "skewX(");
});

test("min()/max() become clamp(); two-colour color-mix becomes morph(A, B, mix:%)", async () => {
  const out = await css("w-[min(var(--x),40px)]", "h-[max(50%,200px)]", "bg-[color-mix(in_srgb,#ff0000_30%,#0000ff)]");
  has(out, "width: clamp(-99999px, var(--x), 40px)");
  has(out, "height: clamp(50%, 200px, 99999px)");
  has(out, "morph(#ff0000, #0000ff, mix:70%)");
});

test("ring + ring-offset combine; shadow layers are reversed for Sciter", async () => {
  const out = await css("ring-2", "ring-offset-2", "focus-visible:ring-2", "focus-visible:ring-offset-4", "shadow-md");
  has(out, ".ring-2.ring-offset-2 {\n  box-shadow: 0 0 0 4px var(--tw-ring-color, currentcolor), 0 0 0 2px var(--tw-ring-offset-color, #fff)");
  has(out, ".focus-visible\\:ring-2.focus-visible\\:ring-offset-4:tab-focus");
  has(out, "box-shadow: 0 2px 4px -2px"); // second Tailwind layer first
});

test("composition variables are reset per element (no inheritance leak), only those used", async () => {
  const out = await css("rotate-45");
  has(out, "* {\n  --tw-col-wrap: wrap;\n  --tw-flex-dir: row;\n  --tw-rotate: 0deg;");
  lacks(out, "--tw-gradient-from: transparent");
});

test("radial gradients get an explicit shape (Sciter renders nothing without one)", async () => {
  const out = await css("bg-radial", "bg-radial-[at_25%_25%]", "from-red-500");
  has(out, "radial-gradient(ellipse, var(--tw-gradient-from");
  has(out, "radial-gradient(ellipse at 25% 25%, var(--tw-gradient-from");
});

test("percentage sizes become clamp() fed by max-w/min-w variables (Sciter ignores max-width on % widths)", async () => {
  const out = await css("w-full", "max-w-sm", "sm:max-w-md", "min-w-0");
  has(out, "width: clamp(var(--tw-min-w, 0px), 100%, var(--tw-max-w, 99999px))");
  has(out, "--tw-max-w: var(--container-sm)");
  has(out, "--tw-max-w: var(--container-md)");
  has(out, "--tw-min-w: 0px");
});

test("grid without columns is a flex column; grid-cols-* restore a real grid (same breakpoint)", async () => {
  const out = (await css("grid", "gap-4", "grid-cols-3", "md:grid", "md:grid-cols-2", "hidden")).replace(/\s+/g, " ");
  has(out, ".grid { display: flex; flex-direction: column; }");
  has(out, ".grid-cols-3.grid { display: grid; }");
  const md = out.slice(out.indexOf("@media (width >= 768px)"));
  has(md, ".md\\:grid-cols-2.grid { display: grid; }");
  has(md, ".md\\:grid-cols-2.md\\:grid { display: grid; }");
  lacks(md, ".items-center.md\\:grid");
});


test("comma-list tokens (font stacks) are inlined at use sites and not emitted as variables", async () => {
  const out = await css("font-mono", "font-sans");
  has(out, ".font-mono {\n  font-family: ui-monospace, SFMono-Regular, Menlo");
  lacks(out, "--font-mono:");
  lacks(out, "var(--font-sans)");
  has(out, "@media MacOS {\n  .font-sans {\n    font-family: \"Helvetica Neue\", Arial");
  const custom = (await createCompiler(`@import "sciterwind"; @theme { --font-display: Georgia, serif; }`)).build(["font-display"]).css;
  has(custom, "font-family: Georgia, serif");
});

test("round 5: oklch alpha, positioned containing block, placeholder, translate calc, grid w-full, stretch", async () => {
  const c = await createCompiler(`@import "sciterwind"; @theme { --color-border: oklch(1 0 0 / 10%); }`);
  const out = c.build(["border-border", "absolute", "fixed", "z-50", "placeholder:text-gray-400", "translate-x-[calc(100%-2px)]", "w-full", "items-stretch", "flex-col"]).css;
  has(out, "--color-border: morph(oklch(1 0 0), opacity:10%)");
  has(out, ".absolute {\n  position: absolute;\n  z-index: auto;");
  has(out, ".z-50 {\n  z-index: 50;");
  has(out, ".placeholder\\:text-gray-400:empty");
  has(out, "--tw-translate-x: 100%;\n  --tw-translate-x2: -2px;");
  has(out, ".grid > .w-full, .inline-grid > .w-full, .flex-wrap > .w-full, .flex:not(.flex-col) > .w-full");
  lacks(out, ".items-stretch.flex-col > *");
  has(out, "td, th {");
});

test("links: preflight uses text-decoration none so underline utilities win on <a>", async () => {
  const out = await css("underline");
  has(out, "a { color: inherit; text-decoration-line: none; }".replace("a { ", "a {\n  ").replace("; text", ";\n  text").replace("; }", ";\n}"));
});

test("round 7: @supports filter, content composition, nested calc, dark in named groups, truncate in flex", async () => {
  const c = await createCompiler();
  const { css: out, rules } = c.build(["supports-[content:counter(line)_/_'']:before:hidden", "supports-[display:grid]:p-1", 'after:content-["+"]', "after:text-red-500", "ml-[calc(--spacing(2)-1px)]", "dark:group-data-checked/x:bg-red-500", "truncate", "w-full"]);
  lacks(out, "counter(line)");
  expect(rules.some((r) => /cannot be evaluated by Sciter/.test(r.dropped || ""))).toBe(true);
  has(out, "@supports (display:grid)");
  has(out, '--tw-content: "+";');
  expect(/[^-]content: "";/.test(out)).toBe(false); // other after: utilities no longer reset content
  has(out, "margin-left: calc((var(--spacing) * 2) - 1px)");
  has(out, ".dark .group\\/x[data-checked] .dark\\:group-data-checked\\/x\\:bg-red-500");
  has(out, ".flex > .truncate:not(.flex-1)");
  has(out, ".flex:not(.flex-col) > .w-full");
});

test("round 8: min-w-0, parent-based basis, inset+auto-margin centring, origin keywords", async () => {
  const out = await css("min-w-0", "basis-1/2", "inset-y-0", "my-auto", "origin-bottom");
  has(out, '.min-w-0:not(.flex-1):not(.flex-auto)');
  has(out, "min-width: none");
  has(out, ".flex-col > .basis-1\\/2 {\n  height: 50%");
  has(out, ":not(.flex-col) > .basis-1\\/2 {\n  width: 50%");
  has(out, ".inset-y-0.my-auto {\n  top: 50%;");
  has(out, "transform-origin: 50% 100%");
});

test("overflow-hidden flex/grid items get min-height:max-content unless they size themselves", async () => {
  const out = await css("overflow-hidden");
  has(out, ".flex:not(.flex-col) > .overflow-hidden:not([class^=\"h-\"])");
  has(out, ".flex-col > .overflow-hidden:not([class^=\"h-\"])");
  has(out, "min-height: max-content");
  lacks(out, '.flex-col > .overflow-hidden:not([class^="flex-"])'); // flex-col on the item itself must not exclude it
});

test("growing flex items in a column get height:*", async () => {
  const out = await css("flex-1", "grow");
  has(out, ".flex-col > .flex-1, .grid > .flex-1 {\n  height: *;");
  has(out, ".flex-col > .grow, .grid > .grow {\n  height: *;");
});

test("sr-only gets opacity:0 (no clip-path), not-sr-only restores it; self-auto is dropped", async () => {
  const out = (await css("sr-only", "not-sr-only", "self-auto")).replace(/\s+/g, " ");
  expect(/\.sr-only \{[^}]*opacity: 0;/.test(out)).toBe(true);
  expect(/\.not-sr-only \{[^}]*opacity: 1;/.test(out)).toBe(true);
  lacks(out, "align-self: auto");
  lacks(out, "> .sr-only:not("); // the overflow min-height rule must not inflate the 1px box
});

test("flex direction survives a later display:flex and flex-wrap in a column", async () => {
  const out = (await css("flex", "flex-col", "lg:flex", "flex-wrap")).replace(/\s+/g, " ");
  has(out, ".flex { display: flex; flex-direction: var(--tw-flex-dir, row)");
  has(out, ".flex-col { flex-direction: column; --tw-flex-dir: column; --tw-col-wrap: nowrap");
  has(out, ".flex-wrap { flex-wrap: var(--tw-col-wrap, wrap)");
  has(out, "--tw-flex-dir: row;"); // * reset: the variable does not inherit
});

test("items-stretch undoes a co-present items-center; self-* keeps its own alignment", async () => {
  const out = (await css("items-center", "items-stretch", "self-start")).replace(/\s+/g, " ");
  has(out, ".items-stretch.flex-col > :not(.absolute):not(.fixed):not(.self-start):not(.self-end):not(.self-center):not(.self-stretch):not(.self-baseline) { align-self: stretch");
  has(out, ".flex:not(.flex-col) > .self-start, .inline-flex:not(.flex-col) > .self-start { margin-bottom: *");
});

test("line-clamp maps to truncate / max-height without -webkit-box", async () => {
  const out = (await css("line-clamp-1", "line-clamp-3", "line-clamp-none")).replace(/\s+/g, " ");
  lacks(out, "-webkit-box");
  has(out, "text-overflow: ellipsis");
  has(out, "max-height: 4.8em");
  lacks(out, ".line-clamp-none { overflow: visible; display: block");
});

test("responsive widths beat the w-full fill rule; over-constrained insets drop right/bottom", async () => {
  const out = (await css("w-full", "sm:w-auto", "right-1", "left-2", "w-5", "bottom-2")).replace(/\s+/g, " ");
  has(out, ".flex:not(.flex-col) > .sm\\:w-auto");
  has(out, '.right-1[class*="left-"][class^="w-"]:not([class*="w-full"])');
  has(out, '.bottom-2[class*="top-"][class^="h-"]');
});

test("filters and backdrop filters resolve per utility; pairs combine; drop-shadow is dropped", async () => {
  const out = (await css("blur-sm", "grayscale", "backdrop-blur-2xl", "backdrop-saturate-150", "drop-shadow-md")).replace(/\s+/g, " ");
  has(out, ".blur-sm { filter: blur(8px)");
  has(out, ".backdrop-blur-2xl { backdrop-filter: blur(40px)");
  has(out, ".backdrop-blur-2xl.backdrop-saturate-150 { backdrop-filter: blur(40px) saturate(150%)");
  has(out, ".blur-sm.grayscale { filter: blur(8px) grayscale(100%)");
  lacks(out, "drop-shadow(");
  lacks(out, "-webkit-backdrop-filter");
});

test("supports-backdrop-filter: is true, not-supports- false", async () => {
  const out = (await css("supports-backdrop-filter:bg-white/60", "not-supports-backdrop-filter:bg-black")).replace(/\s+/g, " ");
  lacks(out, "@supports");
  has(out, ".supports-backdrop-filter\\:bg-white\\/60 {");
  lacks(out, "not-supports-backdrop-filter");
});

test("line-clamp-N uses the multi-line ellipsis, exact with a text size", async () => {
  const out = (await css("line-clamp-2", "text-sm")).replace(/\s+/g, " ");
  has(out, "overflow-y: hidden; text-overflow: ellipsis; max-height: 3.2em");
  has(out, ".line-clamp-2.text-sm { max-height: 3.2143em");
});

test("aspect-* becomes height: width(N%)", async () => {
  const out = (await css("aspect-video", "aspect-square", "aspect-[4/3]")).replace(/\s+/g, " ");
  has(out, ".aspect-video { height: width(56.25%)");
  has(out, ".aspect-square { height: width(100%)");
  has(out, "height: width(75%)");
});

test("col-span-full spans every grid template present (1 / -1 makes Sciter drop the item)", async () => {
  const out = await css("grid", "grid-cols-3", "md:grid-cols-4", "col-span-full");
  has(out, ".grid-cols-3 > .col-span-full {\n  grid-column: 1 / span 3");
  assert.match(out, /\.md\\:grid-cols-4 > \.col-span-full \{\s*grid-column: 1 \/ span 4/);
  lacks(out, "-1");
});

test("shadow-* + ring-*: ring on the element, shadow on ::marker (not checkbox/radio)", async () => {
  const out = await css("shadow-md", "ring-1", "shadow-xs", "focus-visible:ring-3");
  has(out, '.shadow-md.ring-1:not([type="checkbox"]):not([type="radio"])::marker {\n  size: *;\n  border-radius: inherit;');
  has(out, '.shadow-xs.focus-visible\\:ring-3:tab-focus:not([type="checkbox"]):not([type="radio"]):not([class*="ring-offset-"]) {\n  box-shadow: 0 0 0 3px');
});

test("arbitrary shadow keeps its own colour (the reset defines --tw-shadow-color)", async () => {
  has(await css("shadow-[0_0_0_1px_#f00]"), "box-shadow: 0 0 0 1px #f00");
});

test("Sciter state variants", async () => {
  const out = await css("incomplete:bg-red-500", "drag-source:opacity-50", "node:font-bold");
  has(out, ".incomplete\\:bg-red-500:incomplete");
  has(out, ".drag-source\\:opacity-50:drag-source");
  has(out, ".node\\:font-bold:node");
});

test("scrollbar-* utilities become Sciter scrollbar style sets", async () => {
  const out = await css("scrollbar-thin", "scrollbar-none", "scrollbar-thumb-red-500");
  has(out, ".scrollbar-thin {\n  vertical-scrollbar: sw-thin;\n  horizontal-scrollbar: sw-thin-h;");
  has(out, ".scrollbar-none {\n  vertical-scrollbar: sw-none;");
  has(out, "--tw-scrollbar-thumb: var(--color-red-500)");
  has(out, '.scrollbar-thumb-red-500:not([class*="scrollbar-thin"]):not([class*="scrollbar-none"]) {\n  vertical-scrollbar: sw;');
  has(out, "@set sw-thin {");
  has(out, "background: var(--tw-scrollbar-thumb, rgb(128 128 128 / 0.6))");
  lacks(out, "scrollbar-color");
});

test("transitions: one shorthand reading --tw-ease/--tw-duration/--tw-delay; modifiers set the variables", async () => {
  const out = await css("transition-colors", "transition-all", "duration-200", "ease-out", "delay-100", "transition-none", "ease-quad-out");
  has(out, ".transition-colors {\n  transition: color var(--tw-ease, cubic-bezier(0.4, 0, 0.2, 1)) var(--tw-duration, 150ms) var(--tw-delay, 0s), background-color");
  assert.doesNotMatch(out, /^\s*transition-(property|duration|timing-function|delay):/m);
  lacks(out, "transition: all");
  has(out, "height var(--tw-ease");
  has(out, ".duration-200 {\n  --tw-duration: 200ms;\n}");
  has(out, ".ease-out {\n  --tw-ease: cubic-bezier(0, 0, 0.2, 1);\n}");
  has(out, ".ease-quad-out {\n  --tw-ease: quad-out;\n}");
  has(out, ".delay-100 {\n  --tw-delay: 100ms;\n}");
  has(out, ".transition-none {\n  transition: none;\n}");
});

test("keyframes get the from/to steps Sciter needs; translateY becomes translate(0, y)", async () => {
  const out = await css("animate-spin", "animate-pulse", "animate-bounce");
  assert.match(out, /@keyframes spin \{\s*from \{\s*transform: rotate\(0deg\);/);
  assert.match(out, /@keyframes pulse \{\s*from \{\s*opacity: 1;[\s\S]*?to \{\s*opacity: 1;/);
  has(out, "transform: translate(0, -25%)");
});

test("before:/after: backdrop-filter moves to the host (Sciter paints the pseudo over the children)", async () => {
  const out = await css("before:absolute", "before:inset-0", "before:-z-1", "before:backdrop-blur-2xl", "before:backdrop-saturate-150");
  has(out, ".before\\:backdrop-blur-2xl {\n  backdrop-filter: blur(40px);\n}");
  has(out, ".before\\:backdrop-blur-2xl.before\\:backdrop-saturate-150 {\n  backdrop-filter: blur(40px) saturate(150%);\n}");
  assert.doesNotMatch(out, /::before \{[^}]*backdrop-filter/);
});

test("truncate / line-clamp-1 keep one line of height (centred in a fixed-height row)", async () => {
  const out = await css("truncate", "line-clamp-1", "*:data-[slot=v]:line-clamp-1");
  assert.match(out, /\.truncate \{[^}]*min-height: max-content;/);
  assert.match(out, /\.line-clamp-1 \{[^}]*min-height: max-content;/);
  assert.match(out, /> \[data-slot="v"\] \{[^}]*min-height: max-content;/);
});

test("arbitrary properties that bind script (aspect/prototype/behavior) are never emitted", async () => {
  const out = await css("[prototype:Evil_url(evil.js)]", "[aspect:Evil]", "[behavior:edit]", "[color:red]");
  assert.doesNotMatch(out, /prototype:|aspect:|behavior:/);
  has(out, "color: red");
});

test("min-h-screen does not use a viewport unit (it would restyle on every resize)", async () => {
  const out = (await css("min-h-screen", "min-h-svh")).replace(/\s+/g, " ");
  lacks(out, "100vh");
  lacks(out, "100svh");
  has(out, '.min-h-screen:not([class^="h-"]):not([class*=" h-"]):not([class^="size-"]):not([class*=" size-"]) { height: *; min-height: max-content');
});

test("flex-1 children follow a responsive direction switch", async () => {
  const out = (await css("flex", "flex-col", "flex-1", "md:flex-row", "lg:flex-col")).replace(/\s+/g, " ");
  has(out, ".flex-col:not(.md\\:flex-row) > .flex-1");
  has(out, "@media (width < 768px) { .flex-col.md\\:flex-row > .flex-1 { height: *");
  has(out, ".lg\\:flex-col > .flex-1 { height: *");
});

test("self-* margins follow a responsive direction switch", async () => {
  const out = (await css("flex", "flex-col", "self-center", "md:flex-row")).replace(/\s+/g, " ");
  has(out, ".flex-col:not(.md\\:flex-row) > .self-center { margin-left: *");
  has(out, ".flex-col.md\\:flex-row > .self-center { margin-top: *");
});

test("two switches to the same direction: the smaller breakpoint decides", async () => {
  const out = (await css("flex", "flex-col", "flex-1", "sm:flex-row", "md:flex-row")).replace(/\s+/g, " ");
  has(out, ".flex-col.md\\:flex-row:not(.sm\\:flex-row) > .flex-1");
});
