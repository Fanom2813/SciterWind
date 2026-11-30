// SciterWind translator: rewrites Tailwind v4 CSS output into CSS the Sciter engine understands.
//
// Every rewrite here is backed by an engine test (see docs/engine-findings.md). Each rule that is
// changed or dropped records a note so the coverage report can say what worked, what was
// translated, and what failed.

import postcss from "postcss";
import selectorParser from "postcss-selector-parser";

// ---------------------------------------------------------------------------------------------
// Tables

// Tailwind "composition" variables that stay live (as real Sciter variables) so that several
// utilities can combine on one element: `from-red-500 to-blue-500`, `ring-2 ring-blue-500`, ...
// Everything else in --tw-* is resolved statically inside its own rule.
const LIVE_VARS = new Set([
  "--tw-gradient-from", "--tw-gradient-via", "--tw-gradient-to",
  "--tw-gradient-from-position", "--tw-gradient-via-position", "--tw-gradient-to-position", "--tw-text-shadow-color", "--tw-content",
  "--tw-ring-color", "--tw-ring-offset-color", "--tw-shadow-color", "--tw-inset-shadow-color", "--tw-inset-ring-color",
  "--tw-border-style", "--tw-outline-style", "--tw-scrollbar-thumb", "--tw-scrollbar-track", "--tw-duration", "--tw-ease", "--tw-delay",
  "--tw-enter-opacity", "--tw-enter-scale", "--tw-enter-rotate", "--tw-enter-translate-x", "--tw-enter-translate-y", "--tw-exit-opacity", "--tw-exit-scale", "--tw-exit-rotate", "--tw-exit-translate-x", "--tw-exit-translate-y",
  "--tw-translate-x", "--tw-translate-y", "--tw-rotate", "--tw-scale-x", "--tw-scale-y", "--tw-skew-x", "--tw-skew-y",
]);
const LIVE_DEFAULTS = {
  "--tw-gradient-from": "transparent", "--tw-gradient-via": "transparent", "--tw-gradient-to": "transparent",
  "--tw-gradient-from-position": "0%", "--tw-gradient-via-position": "50%", "--tw-gradient-to-position": "100%",
  "--tw-content": '""', "--tw-flex-dir": "row", "--tw-col-wrap": "wrap", "--tw-max-w": "99999px", "--tw-min-w": "0px", "--tw-max-h": "99999px", "--tw-min-h": "0px",
  "--tw-ring-color": "currentcolor", "--tw-ring-offset-color": "#fff", "--tw-shadow-color": "rgb(0 0 0 / 0.1)", "--tw-inset-shadow-color": "rgb(0 0 0 / 0.05)",
  "--tw-inset-ring-color": "currentcolor", "--tw-text-shadow-color": "rgb(0 0 0 / 0.1)", "--tw-border-style": "solid", "--tw-outline-style": "solid",
  "--tw-scrollbar-thumb": "rgb(128 128 128 / 0.6)", "--tw-scrollbar-track": "transparent",
  "--tw-duration": "150ms", "--tw-ease": "cubic-bezier(0.4, 0, 0.2, 1)", "--tw-delay": "0s",
  "--tw-enter-opacity": "1", "--tw-enter-scale": "1", "--tw-enter-rotate": "0deg", "--tw-enter-translate-x": "0px", "--tw-enter-translate-y": "0px", "--tw-exit-opacity": "1", "--tw-exit-scale": "1", "--tw-exit-rotate": "0deg", "--tw-exit-translate-x": "0px", "--tw-exit-translate-y": "0px",
  "--tw-translate-x": "0px", "--tw-translate-y": "0px", "--tw-translate-x2": "0px", "--tw-translate-y2": "0px", "--tw-rotate": "0deg", "--tw-scale-x": "1", "--tw-scale-y": "1", "--tw-skew-x": "0deg", "--tw-skew-y": "0deg",
};
// Sciter has skew(x, y) but no skewX()/skewY() (an unknown function invalidates the whole transform).
// The second translate() carries the px part of calc(P% ± Npx) offsets, which Sciter cannot evaluate.
const SCITER_TRANSFORM = "translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0)) translate(var(--tw-translate-x2, 0px), var(--tw-translate-y2, 0px)) rotate(var(--tw-rotate, 0deg)) skew(var(--tw-skew-x, 0deg), var(--tw-skew-y, 0deg)) scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))";

// Logical properties -> physical (LTR). Sciter ignores several logical forms (e.g. margin-block).
const LOGICAL = {
  "margin-inline": ["margin-left", "margin-right"], "margin-block": ["margin-top", "margin-bottom"],
  "margin-inline-start": ["margin-left"], "margin-inline-end": ["margin-right"], "margin-block-start": ["margin-top"], "margin-block-end": ["margin-bottom"],
  "padding-inline": ["padding-left", "padding-right"], "padding-block": ["padding-top", "padding-bottom"],
  "padding-inline-start": ["padding-left"], "padding-inline-end": ["padding-right"], "padding-block-start": ["padding-top"], "padding-block-end": ["padding-bottom"],
  inset: ["top", "right", "bottom", "left"], "inset-inline": ["left", "right"], "inset-block": ["top", "bottom"],
  "inset-inline-start": ["left"], "inset-inline-end": ["right"], "inset-block-start": ["top"], "inset-block-end": ["bottom"],
  "border-inline-width": ["border-left-width", "border-right-width"], "border-block-width": ["border-top-width", "border-bottom-width"],
  "border-inline-start-width": ["border-left-width"], "border-inline-end-width": ["border-right-width"],
  "border-block-start-width": ["border-top-width"], "border-block-end-width": ["border-bottom-width"],
  "border-inline-color": ["border-left-color", "border-right-color"], "border-block-color": ["border-top-color", "border-bottom-color"],
  "border-inline-start-color": ["border-left-color"], "border-inline-end-color": ["border-right-color"],
  "border-block-start-color": ["border-top-color"], "border-block-end-color": ["border-bottom-color"],
  "border-inline-style": ["border-left-style", "border-right-style"], "border-block-style": ["border-top-style", "border-bottom-style"],
  "border-inline-start-style": ["border-left-style"], "border-inline-end-style": ["border-right-style"],
  "border-block-start-style": ["border-top-style"], "border-block-end-style": ["border-bottom-style"],
  "border-start-start-radius": ["border-top-left-radius"], "border-start-end-radius": ["border-top-right-radius"],
  "border-end-start-radius": ["border-bottom-left-radius"], "border-end-end-radius": ["border-bottom-right-radius"],
  "inline-size": ["width"], "block-size": ["height"], "min-inline-size": ["min-width"], "max-inline-size": ["max-width"],
  "min-block-size": ["min-height"], "max-block-size": ["max-height"],
};
const SHORTHAND_4 = new Set(["inset"]); // value may have 1-4 parts

// Properties Sciter does not implement (engine-verified). Declarations are dropped with a note.
const UNSUPPORTED_PROPS = {

  "object-fit": "no object-fit: use a background-image with background-size",
  "object-position": "no object-position",
  order: "no order: reorder the DOM",

  "mix-blend-mode": "no mix-blend-mode", isolation: "no isolation", "will-change": "no will-change",
  "user-select": "no user-select", "-webkit-user-select": "no user-select",
  "scroll-behavior": "no scroll-behavior", "touch-action": "no touch-action", "accent-color": "no accent-color",
  "text-underline-offset": "no text-underline-offset", "font-variant-numeric": "no font-variant-numeric",
  "-webkit-line-clamp": "no line-clamp", "line-clamp": "no line-clamp", "-webkit-box-orient": "no line-clamp",
  "table-layout": "no table-layout", perspective: "no 3D", "perspective-origin": "no 3D", "backface-visibility": "no 3D",
  "transform-style": "no 3D", "container-type": "no container queries", "container-name": "no container queries",
  "field-sizing": "no field-sizing", "scroll-snap-type": "no scroll snapping", "scroll-snap-align": "no scroll snapping",
  "scroll-snap-stop": "no scroll snapping", "forced-color-adjust": "no forced colors", "mask-image": "no CSS masks",
  "mask-size": "no CSS masks", "mask-position": "no CSS masks", "mask-repeat": "no CSS masks", "mask-clip": "no CSS masks",
  "mask-origin": "no CSS masks", "mask-mode": "no CSS masks", "mask-type": "no CSS masks", "mask-composite": "no CSS masks",
  "-webkit-mask-image": "no CSS masks",
  "text-wrap": "no text-wrap balance/pretty", hyphens: "no hyphens", "-webkit-hyphens": "no hyphens", columns: "no multi-column layout",
  "break-before": "no column breaks", "break-after": "no column breaks", "break-inside": "no column breaks",
  "box-decoration-break": "no box-decoration-break", "-webkit-box-decoration-break": "no box-decoration-break",
  resize: "no resize", appearance: "no appearance", "overflow-wrap": "no overflow-wrap (use break-words → word-wrap)",
  "scroll-margin": "no scroll-margin", "scroll-padding": "no scroll-padding",
  "-webkit-font-smoothing": "no font smoothing control", "-moz-osx-font-smoothing": "no font smoothing control",
  "text-rendering": "no text-rendering", "font-feature-settings": "no font-feature-settings", "font-variation-settings": "no font-variation-settings",
  "font-stretch": "no font-stretch", "text-decoration-skip-ink": "no text-decoration-skip-ink", "content-visibility": "no content-visibility",
  "color-scheme": "no color-scheme", "transform-box": "no transform-box", "overscroll-behavior-inline": "use overscroll-behavior",
  "-webkit-text-fill-color": "no text-fill-color", "-webkit-background-clip": "no background-clip:text", "-webkit-tap-highlight-color": "n/a",
  "-webkit-text-size-adjust": "n/a", "tab-size": null, 
  "scrollbar-gutter": "no scrollbar-gutter", "outline-offset": null, "stroke-dasharray": null, "contain": "no contain", "zoom": "no zoom",
  "anchor-name": "no anchor positioning", "position-anchor": "no anchor positioning", "position-area": "no anchor positioning",
  "interpolate-size": "no interpolate-size", "transition-behavior": "no transition-behavior", "word-spacing": null,
};
const UNSUPPORTED_VALUES = [
  [/^position$/, /^sticky$/, "no position:sticky"],
  [/^display$/, /^(contents|flow-root|list-item|table-caption|table-column-group|table-column|table-footer-group|table-header-group|table-row-group)$/, "display value not supported by Sciter"],
  [/^flex-direction$/, /reverse/, "no reversed flex direction"],
  [/^flex-wrap$/, /wrap-reverse/, "no wrap-reverse"],
  [/^background-clip$/, /^text$/, "no background-clip:text"],
  [/^justify-content$/, /^(stretch|normal|baseline)$/, "justify-content value not supported"],
  [/^(align|place)-content$/, /^space-|^(stretch|normal|baseline)$/, "align-content distribution not supported"],
  [/^background-repeat$/, /^(round|space)$/, "background-repeat round/space not supported"],
  [/^grid-(column|row)$/, /(-1|\/\s*span|^span\s+\d+\s*\/)/, null], // handled in fixGridLine
  [/^(width|height|min-width|max-width|min-height|max-height)$/, /^(-webkit-fill-available|stretch)$/, "stretch sizing not supported"],
  [/.*/, /\d(?:cqw|cqh|cqi|cqb|lh|rlh|cap|ic)\b/, "container/line-height unit not supported"],
];

// Pseudo-classes / elements Sciter understands natively (docs/md/css/selectors.md + engine tests).
const NATIVE_PSEUDO = new Set([
  ":hover", ":active", ":focus", ":visited", ":link", ":checked", ":disabled", ":empty", ":root", ":first-child", ":last-child",
  ":only-child", ":first-of-type", ":last-of-type", ":only-of-type", ":nth-child", ":nth-last-child", ":nth-of-type",
  ":nth-last-of-type", ":not", ":has", ":lang", ":read-only", ":invalid", ":current", ":expanded", ":collapsed", ":popup",
  ":owns-popup", ":tab-focus", ":owns-focus", ":focusable", ":busy", ":incomplete", ":animating", ":drag-over", ":drag-source",
  ":drop-target", ":ltr", ":rtl", ":theme", ":window-root", ":node",
  "::before", "::after", "::marker", ":before", ":after",
]);
const PSEUDO_MAP = {
  "::placeholder": ":empty", // Sciter puts an input that shows its placeholder in :empty (engine-verified)
  ":focus-visible": ":tab-focus", ":focus-within": ":owns-focus", ":placeholder-shown": ":empty", ":user-invalid": ":invalid",
  ":any-link": ":link", ":popover-open": ":popup", ":open": ":expanded",
};
const PSEUDO_REWRITE = { // pseudo -> selector fragment
  ":enabled": ":not(:disabled)", ":read-write": ":not(:read-only)", ":required": "[required]", ":optional": ":not([required])",
  ":valid": ":not(:invalid)", ":user-valid": ":not(:invalid)",
};
const UNSUPPORTED_PSEUDO_NOTE = {
  "::placeholder": null, "::selection": null, "::file-selector-button": "no ::file-selector-button",
  "::backdrop": "no ::backdrop", "::first-letter": "no ::first-letter", "::first-line": "no ::first-line",
  "::details-content": "no ::details-content", ":target": "no :target", ":indeterminate": "no :indeterminate",
  ":default": "no :default", ":autofill": "no :autofill", ":in-range": "no :in-range", ":out-of-range": "no :out-of-range",
  ":inert": "no :inert", ":starting-style": "no @starting-style", ":dir": "use :ltr / :rtl", ":is": null, ":where": null,
  ":-webkit-autofill": "no :autofill", "::-webkit-details-marker": "n/a", "::-webkit-scrollbar": "use Sciter scrollbar stylesets",
};

// ---------------------------------------------------------------------------------------------
// Value helpers

function splitTopLevel(value, sep = ",") {
  const out = []; let depth = 0, cur = "", quote = null;
  for (const ch of value) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (depth === 0 && (sep === " " ? /\s/.test(ch) : ch === sep)) { if (sep !== " " || cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim() || sep === ",") out.push(cur.trim());
  return out;
}

// Find `name(` ... matching `)` occurrences; replace via fn(argsString) -> string.
function replaceFn(value, name, fn) {
  let out = "", i = 0;
  const re = new RegExp(`(^|[^\\w-])${name}\\(`, "g");
  let m;
  while ((m = re.exec(value))) {
    const start = m.index + m[1].length, argStart = re.lastIndex;
    let depth = 1, j = argStart;
    for (; j < value.length && depth; j++) { if (value[j] === "(") depth++; else if (value[j] === ")") depth--; }
    out += value.slice(i, start) + fn(value.slice(argStart, j - 1));
    i = j; re.lastIndex = j;
  }
  return out + value.slice(i);
}

function resolveVars(value, ctx, depth = 0) {
  if (depth > 12 || !value.includes("var(")) return value;
  return replaceFn(value, "var", (args) => {
    const parts = splitTopLevel(args, ",");
    const name = parts[0].trim();
    const fallback = parts.length > 1 ? parts.slice(1).join(",").trim() : undefined;
    if (name.startsWith("--tw-")) {
      if (LIVE_VARS.has(name)) {
        const def = fallback !== undefined && fallback !== "" ? resolveVars(fallback, ctx, depth + 1) : (ctx.initial.get(name) ?? LIVE_DEFAULTS[name] ?? "");
        return def && !def.includes("var(") ? `var(${name}, ${def})` : `var(${name})`;
      }
      if (ctx.local.has(name)) return resolveVars(ctx.local.get(name), ctx, depth + 1);
      if (ctx.initial.has(name)) return resolveVars(ctx.initial.get(name), ctx, depth + 1);
      return fallback !== undefined ? resolveVars(fallback, ctx, depth + 1) : "";
    }
    // Theme / user variable. Sciter cannot nest var() inside a var() fallback.
    if (fallback === undefined || fallback === "") return `var(${name})`;
    const fb = resolveVars(fallback, ctx, depth + 1);
    if (!fb.includes("var(")) return `var(${name}, ${fb})`;
    return ctx.theme.has(name) ? `var(${name})` : fb;
  });
}

function fixColorMix(value, notes) {
  return replaceFn(value, "color-mix", (args) => {
    const parts = splitTopLevel(args, ",");
    // parts[0] = "in oklab", parts[1] = "A 50%", parts[2] = "transparent" | "B"
    const a = parts[1] || "", b = (parts[2] || "").trim();
    const m = /^(.*?)\s+(-?[\d.]+%|var\([^)]*\)|calc\(.*\))\s*$/.exec(a.trim());
    const color = fixColorMix((m ? m[1] : a).trim(), notes); let pct = m ? m[2] : "100%";
    if (color.includes("__DROP__")) return "__DROP__";
    if (b === "transparent" && pct === "100%") return color;
    if (/currentcolor/i.test(color)) { notes.push("drop:opacity on currentColor is not supported"); return "__DROP__"; }
    if (!/%$/.test(pct)) { notes.push("drop:computed opacity in color-mix"); return "__DROP__"; }
    // Mixing toward transparent MULTIPLIES alpha (a token that is already 15% stays 15% × p), where
    // morph(…, opacity:p) would replace it; on opaque colours both are identical (engine-verified).
    if (b === "transparent") return `morph(${color}, transparent, mix:${+(100 - parseFloat(pct)).toFixed(3)}%)`;
    // color-mix(A p%, B [q%]): Sciter's morph(A, B, mix:r%) where r is B's share (engine-verified syntax)
    const bm = /^(.*?)\s+(-?[\d.]+)%\s*$/.exec(b);
    const colorB = fixColorMix((bm ? bm[1] : b).trim(), notes);
    if (colorB.includes("__DROP__") || /currentcolor/i.test(colorB)) { notes.push("drop:color-mix with currentColor"); return "__DROP__"; }
    const pa = m ? parseFloat(pct) : bm ? 100 - parseFloat(bm[2]) : 50;
    notes.push("tr:color-mix(A, B) → morph(A, B, mix:%)");
    return `morph(${color}, ${colorB}, mix:${+(100 - pa).toFixed(3)}%)`;
  });
}

function fixMinMax(value, notes) {
  // Sciter has clamp() but no min()/max(): min(a, b) = clamp(-HUGE, a, b), max(a, b) = clamp(a, b, HUGE)
  // (engine-verified, also with var() and %). calc() inside clamp() is not accepted, nor are >2 arguments.
  if (!/(^|[^\w-])(min|max)\(/.test(value)) return value;
  let failed = false;
  const conv = (name) => (args) => {
    const parts = splitTopLevel(args, ",").map((x) => simplifyCalc(x.trim()));
    if (parts.length !== 2 || parts.some((x) => /calc\(|(^|[^\w-])(min|max)\(/.test(x))) { failed = true; return `${name}(${args})`; }
    const unitless = parts.every((x) => /^-?[\d.]+$/.test(x));
    const huge = unitless ? "99999" : "99999px";
    return name === "min" ? `clamp(-${huge}, ${parts[0]}, ${parts[1]})` : `clamp(${parts[0]}, ${parts[1]}, ${huge})`;
  };
  const out = replaceFn(replaceFn(value, "min", conv("min")), "max", conv("max"));
  if (failed) { notes.push("drop:min()/max() with calc() or more than two arguments"); return "__DROP__"; }
  notes.push("tr:min()/max() → clamp()");
  return out;
}

function expandRepeat(value) {
  // repeat(3, minmax(0, 1fr)) -> 1fr 1fr 1fr   (Sciter rejects minmax(0,1fr) tracks)
  let v = replaceFn(value, "repeat", (args) => {
    const [n, ...rest] = splitTopLevel(args, ",");
    const count = parseInt(n, 10); const track = rest.join(",").trim();
    if (!(count > 0) || count > 64) return `repeat(${args})`;
    return Array(count).fill(track).join(" ");
  });
  v = v.replace(/minmax\(\s*0(?:px)?\s*,\s*([\d.]+fr)\s*\)/g, "$1");
  return v;
}

function percentToNumber(v) { const m = /^(-?[\d.]+)%$/.exec(v.trim()); return m ? String(+m[1] / 100) : v.trim(); }

// ---------------------------------------------------------------------------------------------
// Declarations

const SCRIPT_PROPS = /^(aspect|prototype|behavior)$/i;

function translateDecls(rule, ctx, notes) {
  lineClamp(rule, notes);
  transitionRule(rule, ctx, notes);
  const local = new Map();
  rule.walkDecls((d) => { if (d.prop.startsWith("--tw-") && d.parent === rule) local.set(d.prop, d.value); });
  const vctx = { local, initial: ctx.initial, theme: ctx.theme };
  const add = []; // [prop, value] pairs replacing the current declaration

  for (const d of [...rule.nodes]) {
    if (d.type !== "decl") continue;
    let { prop, value } = d;
    const important = d.important;
    // Sciter properties that bind script (aspect/prototype run functions or load a script file; behavior attaches
    // native controllers). No Tailwind utility emits them; an arbitrary-property class such as
    // [prototype:X_url(x.js)] would otherwise turn a class name into code (runtime mode reads class names from the DOM).
    if (SCRIPT_PROPS.test(prop)) { notes.push(`drop:${prop} binds script; never emitted from a class`); d.remove(); continue; }

    if (prop.startsWith("--tw-")) {
      if (LIVE_VARS.has(prop)) {
        let v = fixOklchAlpha(simplifyCalc(fixColorMix(resolveVars(value, vctx), notes)), notes);
        if (prop.startsWith("--tw-scale")) v = percentToNumber(v);
        if (prop.startsWith("--tw-skew")) v = v.replace(/^skew[XY]\((.*)\)$/, "$1"); // Tailwind stores skewX(12deg)
        if (/calc\(/.test(v)) { const ev = evalCalcValue(v, ctx.themeValues); if (ev !== null) { v = ev; notes.push("tr:calc() in a custom property evaluated at build time"); } }
        // translate calc(P% ± Npx): split into P% and a second translate of ±Npx (chained translate() works)
        const tm = /^--tw-translate-([xy])$/.exec(prop) && /^calc\(\s*(-?[\d.]+%)\s*([+-])\s*([\d.]+(?:px|rem|em))\s*\)$/.exec(v);
        if (tm) {
          const axis = prop.endsWith("x") ? "x" : "y";
          d.value = tm[1];
          d.after(postcss.decl({ prop: `--tw-translate-${axis}2`, value: (tm[2] === "-" ? "-" : "") + tm[3] }));
          notes.push("tr:translate calc(% ± px) → two chained translate()");
          continue;
        }
        if (v.includes("__DROP__") || v === "") d.remove(); else d.value = v;
      }
      else d.remove();
      continue;
    }
    if (prop.startsWith("--")) { // theme or user variable
      let v = fixOklchAlpha(simplifyCalc(fixColorMix(resolveVars(value, vctx), notes)), notes);
      if (/calc\(/.test(v)) { const ev = evalCalcValue(v, ctx.themeValues); if (ev !== null) v = ev; }
      if (v.includes("__DROP__")) d.remove(); else d.value = v;
      continue;
    }

    value = simplifyCalc(resolveVars(value, vctx).trim());
    if (/infinity/.test(value)) value = value.replace(/calc\(\s*infinity\s*\*\s*1px\s*\)/g, "9999px").replace(/calc\(\s*-?infinity[^)]*\)/g, (m) => (m.includes("-infinity") ? "-99999" : "99999"));
    value = fixColorMix(value, notes);
    if (value.includes("__DROP__")) { d.remove(); continue; }
    value = fixOklchAlpha(value, notes);
    if (/\d(dvh|svh|lvh|dvw|svw|lvw)\b/.test(value)) { value = value.replace(/(\d)(d|s|l)v(h|w)\b/g, "$1v$3"); notes.push("tr:dvh/svh/lvh → vh (no difference on desktop)"); }
    if (/^(unsafe|safe)\s+/.test(value)) value = value.replace(/^(unsafe|safe)\s+/, "");
    if (prop === "opacity" && /%$/.test(value)) value = percentToNumber(value);
    if (prop === "overflow" || prop === "overflow-x" || prop === "overflow-y") value = value.replace(/\bclip\b/g, "hidden");
    value = fixMinMax(value, notes);
    if (value === "__DROP__") { d.remove(); continue; }
    if (value === "" || /^,|,\s*,|,\s*$/.test(value)) { d.remove(); continue; }

    // filter / backdrop-filter render in Sciter (blur, brightness, contrast, grayscale, hue-rotate, invert,
    // opacity, saturate, sepia; engine-verified by pixels), but var() inside them and drop-shadow() do nothing.
    // Tailwind's composite of --tw-* variables is resolved per utility here; filterPairs() combines two.
    if (prop === "filter" || prop === "backdrop-filter") {
      let fv = replaceFn(value, "var", (args) => { const [n, ...fb] = splitTopLevel(args, ","); const t = ctx.themeValues?.get(n.trim()); return t ?? (fb.length ? fb.join(",").trim() : `var(${args})`); });
      if (/drop-shadow\(/.test(fv)) { fv = replaceFn(fv, "drop-shadow", () => ""); notes.push("drop:drop-shadow() renders nothing in Sciter"); }
      fv = fv.replace(/\s+/g, " ").trim();
      if (!fv) { d.remove(); continue; }
      if (/var\(/.test(fv)) { notes.push("drop:var() inside filter is ignored by Sciter"); d.remove(); continue; }
      if (fv !== value) notes.push("tr:filter composite → this utility's function (Sciter ignores var() in filters)");
      value = fv;
      const fns = fv.match(/[a-z-]+(?=\()/g) || [];
      if (fns.length === 1) ctx.filters?.push({ rule, prop, fn: fns[0], value: fv });
    }
    if (prop === "clip-path") { if (/inset\(50%\)/.test(value)) rule.__clipHidden = true; if (value.trim() === "none") rule.__clipNone = true; }
    if (prop === "-webkit-backdrop-filter") { d.remove(); continue; } // vendor duplicate of backdrop-filter
    if (/^(scroll-margin|scroll-padding)/.test(prop) || prop === "clip-path") {
      notes.push(`drop:no ${prop.replace(/-(top|right|bottom|left|inline|block|start|end)+$/g, "").replace(/-(inline|block)(-start|-end)?$/, "")}`); d.remove(); continue;
    }
    if (prop in UNSUPPORTED_PROPS) {
      const why = UNSUPPORTED_PROPS[prop];
      if (why !== null) { notes.push(`drop:${why}`); d.remove(); continue; }
    }
    let dropped = false;
    for (const [pp, vv, why] of UNSUPPORTED_VALUES) {
      if (why && pp.test(prop) && vv.test(value)) { notes.push(`drop:${why}`); d.remove(); dropped = true; break; }
    }
    if (dropped) continue;

    let out = [[prop, value]];

    // logical -> physical
    if (LOGICAL[prop]) {
      const targets = LOGICAL[prop];
      if (SHORTHAND_4.has(prop)) {
        const p = splitTopLevel(value, " ");
        const [t, r = t, b = t, l = r] = p;
        out = [["top", t], ["right", r], ["bottom", b], ["left", l]];
      } else if (targets.length === 2) {
        const p = splitTopLevel(value, " ");
        out = [[targets[0], p[0]], [targets[1], p[1] ?? p[0]]];
      } else out = [[targets[0], value]];
      notes.push(`tr:${prop} → ${targets.join("/")}`);
    }

    out = out.flatMap(([p, v]) => {
      // margin auto -> Sciter flex unit
      if (/^margin(-(top|right|bottom|left))?$/.test(p) && /\bauto\b/.test(v)) { notes.push("tr:margin auto → * (Sciter spring)"); return [[p, v.replace(/\bauto\b/g, "*")]]; }
      if (p === "margin" && /\bauto\b/.test(v)) return [[p, v.replace(/\bauto\b/g, "*")]];
      // individual transform properties -> composed transform
      if (p === "translate" || p === "rotate" || p === "scale") {
        // Direct values (rotate: 45deg, translate: 10px 20px, scale: 150%) feed the live variables.
        const parts = splitTopLevel(v, " ");
        const set = [];
        if (p === "rotate") {
          if (parts.length > 1) { notes.push("drop:3D rotate"); return []; }
          if (!parts[0].startsWith("var(")) set.push(["--tw-rotate", parts[0]]);
        } else {
          const names = p === "translate" ? ["--tw-translate-x", "--tw-translate-y"] : ["--tw-scale-x", "--tw-scale-y"];
          if (parts.length > 2) { notes.push(`drop:3D ${p}`); return []; }
          const vals = parts.length === 1 && p === "scale" ? [parts[0], parts[0]] : parts;
          vals.forEach((x, i) => { if (x && !x.startsWith("var(") && names[i]) set.push([names[i], p === "scale" ? percentToNumber(x) : x]); });
        }
        if (!notes.includes(`tr:${p} → transform`)) notes.push(`tr:${p} → transform`);
        return [...set, ["transform", SCITER_TRANSFORM]];
      }
      if (p === "background-image" && /(linear|radial|conic)-gradient\(\s*var\(--tw-gradient-stops/.test(d.value)) {
        const kind = /(linear|radial|conic)-gradient/.exec(d.value)[1];
        if (kind === "conic") { notes.push("drop:conic gradients"); return []; }
        let pos = simplifyCalc(resolveVars(local.get("--tw-gradient-position") || "", vctx)).replace(/\s*in\s+[\w-]+(\s+(shorter|longer|increasing|decreasing)\s+hue)?/g, "").trim();
        // Sciter's radial-gradient() needs an explicit shape (bare stops render nothing; engine-verified)
        if (kind === "radial" && !/^(circle|ellipse)\b/.test(pos)) pos = pos ? `ellipse ${pos}` : "ellipse";
        if (!/\bat\b/.test(pos) || kind === "radial") {
          const from = "var(--tw-gradient-from, transparent) var(--tw-gradient-from-position, 0%)", to = "var(--tw-gradient-to, transparent) var(--tw-gradient-to-position, 100%)", via = "var(--tw-gradient-via, transparent) var(--tw-gradient-via-position, 50%)";
          const head = pos ? pos + ", " : "";
          notes.push("tr:gradient → from/to variables (via-* uses a [class*=via-] rule)");
          ctx.viaRules.push({ rule, value: `${kind}-gradient(${head}${from}, ${via}, ${to})` });
          return [[p, `${kind}-gradient(${head}${from}, ${to})`]];
        }
        notes.push("drop:gradient position not supported"); return [];
      }
      if (p === "transform") {
        if (/var\(--tw-(rotate-x|rotate-y|rotate-z|skew-x|skew-y)/.test(d.value) || /^\s*$/.test(v)) {
          // Tailwind's composite transform; Sciter gets the 2D composite instead.
          if (/rotate[XYZ]?\(|skew/.test(v) && !/perspective|rotateX|rotateY|translateZ|translate3d/.test(v)) return [["transform", SCITER_TRANSFORM]];
          notes.push("drop:3D transform"); return [];
        }
        if (/translate3d|translateZ|rotateX|rotateY|rotateZ|perspective|matrix3d|scale3d|scaleZ/.test(v)) { notes.push("drop:3D transform"); return []; }
        return [[p, v]];
      }
      // Sciter sizes the implicit column of a template-less grid to its content (web: stretches), which
      // breaks the `grid gap-4` vertical-stack pattern. One stretched implicit column restores it;
      // grid-cols-*/auto-cols-* still override (engine-verified).
      // A grid without columns is a vertical stack (`grid gap-4`). Sciter's grid gets that wrong twice:
      // the implicit column is content-sized, and with border-box the auto height drops padding and
      // border (engine-verified). A flex column is the same layout and measures correctly; a real grid
      // is restored by combined rules wherever grid-cols-*/grid-rows-*/grid-flow-col is used with it.
      if (p === "display" && /^(inline-)?grid$/.test(v) && !rule.nodes.some((n) => n.type === "decl" && /^grid-(template-columns|template-rows|template|auto-flow)$/.test(n.prop))) {
        notes.push("tr:grid without columns → flex column (real grid when grid-cols-*/grid-rows-* are used)");
        ctx.gridRules?.push(rule);
        return [[p, v === "grid" ? "flex" : "inline-flex"], ["flex-direction", "column"], ["__gridstack", v]];
      }
      // Sciter makes a positioned element the containing block of its absolute children only when it declares
      // z-index or overflow (any value); otherwise they are placed against the window or a farther ancestor
      // (engine-verified: the close button of a fixed dialog vanished). z-index:auto is the default, so it is
      // neutral; z-* utilities still override it.
      if (p === "position" && /^(absolute|fixed)$/.test(v) && !rule.nodes.some((n) => n.type === "decl" && n.prop === "z-index")) {
        notes.push("tr:position → + z-index:auto (makes it a containing block in Sciter)");
        return [[p, v], ["z-index", "auto"]];
      }
      // Sciter keeps the flex direction in the same slot as display: a later display:flex rule (`flex-col lg:flex`)
      // resets it to row, and flex-wrap in a column becomes a vertical wrap that puts every child of an
      // auto-height column in its own column (engine-verified). The direction travels in a non-inheriting
      // variable instead, and flex-wrap turns into nowrap in a column (the web never wraps an auto-height column).
      if (p === "display" && /^(inline-)?flex$/.test(v) && !rule.nodes.some((n) => n.type === "decl" && n.prop === "flex-direction")) {
        return [[p, v], ["flex-direction", "var(--tw-flex-dir, row)"]];
      }
      if (p === "flex-direction" && (v === "row" || v === "column")) {
        return [[p, v], ["--tw-flex-dir", v], ["--tw-col-wrap", v === "column" ? "nowrap" : "wrap"]];
      }
      if (p === "flex-wrap" && v === "wrap") { notes.push("tr:flex-wrap → nowrap inside a column (Sciter would wrap an auto-height column)"); return [[p, "var(--tw-col-wrap, wrap)"]]; }
      // A matched viewport unit makes Sciter re-match the whole document on every window resize (engine-measured:
      // 6ms → 100ms per resize step). `height: *` with a max-content floor is "at least the window, growing with
      // content" without one; fullViewportMinHeight() emits it where no h-*/size-* utility owns the height.
      if (p === "min-height" && /^100[sdl]?vh$/.test(v) && rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
        notes.push("tr:min-height:100vh → height:* (viewport units restyle the whole page on every resize)");
        ctx.viewportMin?.push(rule);
        return [["--tw-min-h", "0px"]];
      }
      // no aspect-ratio in Sciter, but `height: width(N%)` sizes the height from the used width (fixed, %, flex *;
      // engine-verified). An explicit h-* later in the cascade still wins, as on the web.
      if (p === "aspect-ratio") {
        if (v === "auto") return [["height", "auto"]];
        const rv = /var\(/.test(v) ? evalCalcValue(v, ctx.themeValues) ?? v : v; // aspect-video: var(--aspect-video) = 16 / 9
        const m = /^([\d.]+)\s*(?:\/\s*([\d.]+))?$/.exec(rv);
        if (!m || !+m[1]) { notes.push("drop:aspect-ratio value not understood"); return []; }
        notes.push("tr:aspect-ratio → height: width(N%)");
        return [["height", `width(${+((+(m[2] || 1) / +m[1]) * 100).toFixed(4)}%)`]];
      }
      if (p === "grid-auto-rows") { notes.push("drop:grid-auto-rows has no effect in Sciter"); return []; }
      if (p === "grid-auto-columns") {
        const nv = expandRepeat(v); if (nv !== v) notes.push("tr:minmax(0,1fr) → 1fr"); return [[p, nv]];
      }
      if (p === "grid-template-columns" || p === "grid-template-rows") {
        const nv = expandRepeat(v); if (nv !== v) notes.push("tr:repeat(minmax) → explicit tracks");
        if (/subgrid|repeat\(/.test(nv)) { notes.push("drop:grid template not supported"); return []; }
        return [[p, nv]];
      }
      if ((p === "grid-column" || p === "grid-row") && /-1|span\s+\d+\s*\/\s*span/.test(v)) {
        const m = /^span\s+(\d+)\s*\/\s*span\s+\d+$/.exec(v);
        if (m) { notes.push("tr:span N / span N → span N"); return [[p, `span ${m[1]}`]]; }
        // col-span-full / row-span-full: Sciter drops an item placed with `1 / -1` (it vanishes) and an oversized
        // `span 99` adds implicit tracks, so spanFull() emits `1 / span N` under every grid-cols-N / grid-rows-N
        if (/^1\s*\/\s*-1$/.test(v.trim()) && rule.selector) { ctx.spanFull?.push({ sel: rule.selector.trim(), media: rule.parent?.type === "atrule" && rule.parent.name === "media" ? rule.parent.params : null, prop: p }); notes.push(`tr:${p} 1 / -1 → 1 / span N under each grid-${p === "grid-column" ? "cols" : "rows"}-N`); return []; }
        if (/-1/.test(v)) { notes.push("drop:negative grid lines not supported"); return []; }
      }
      if (p === "justify-content") {
        if (v === "flex-end") { notes.push("tr:flex-end → end"); return [[p, "end"]]; }
        if (v === "flex-start") return [[p, "start"]];
        if (v === "space-between") { notes.push("tr:space-between → springs between children"); return [["__between", "1"]]; }
        if (v === "space-around") { notes.push("tr:space-around → springs around children"); return [["__around", "1"]]; }
        if (v === "space-evenly") { notes.push("tr:space-evenly → springs (approximate)"); return [["__evenly", "1"]]; }
        if (v === "center safe" || v === "safe center") return [[p, "center"]];
      }
      if (p === "align-items") {
        const map = { center: "middle", "flex-start": "top", start: "top", "flex-end": "bottom", end: "bottom", baseline: "top", "last baseline": "bottom" };
        if (v in map) { notes.push(`tr:align-items:${v} → content-vertical-align`); return [["__items", map[v]]]; }
        if (v === "stretch") { notes.push("tr:items-stretch → children height:*"); return [["__stretch", "1"]]; }
      }
      // align-self:auto would override the centring that items-* gives children in Sciter; auto means "follow
      // the parent", which is what our items-* rules already do, so the declaration is dropped
      if (p === "align-self" && v === "auto") { notes.push("tr:align-self:auto → (parent alignment applies)"); return []; }
      if (p === "align-self") {
        const va = { center: "middle", "flex-start": "top", start: "top", "flex-end": "bottom", end: "bottom" }[v];
        if (va) {
          // in a row whose items-* set content-vertical-align, vertical-align alone lands the child off its spot
          // when siblings align differently (engine-verified: self-start 11px down); springs on the free side fix it
          if (rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
            const sel = rule.selector.trim();
            const m = { top: [["margin-bottom", "*"]], bottom: [["margin-top", "*"]], middle: [["margin-top", "*"], ["margin-bottom", "*"]] }[va];
            const nr = postcss.rule({ selector: [".flex", ".inline-flex"].map((x) => `${x}:not(.flex-col) > ${sel}`).join(", ") });
            m.forEach(([mp, mv]) => nr.append(postcss.decl({ prop: mp, value: mv }))); nr.__generated = true; nr.__rowChild = true;
            ctx.afterRules?.push([rule, nr]);
            const mc = { top: [["margin-right", "*"]], bottom: [["margin-left", "*"]], middle: [["margin-left", "*"], ["margin-right", "*"]] }[va];
            const nc = postcss.rule({ selector: `.flex-col > ${sel}` });
            mc.forEach(([mp, mv]) => nc.append(postcss.decl({ prop: mp, value: mv }))); nc.__generated = true; nc.__colChild = true;
            ctx.afterRules?.push([nr, nc]);
          }
          return [[p, v.replace("flex-", "")], ["vertical-align", va]];
        }
        if (v === "stretch") return [[p, v], ["height", "*"]];
      }
      if (p === "align-content" || p === "place-content") {
        const map = { center: "middle", "flex-start": "top", start: "top", "flex-end": "bottom", end: "bottom" };
        if (v in map) return [["content-vertical-align", map[v]]];
      }
      if (/^(width|height|min-width|max-width|min-height|max-height)$/.test(p) && v === "fit-content") { notes.push("tr:fit-content → max-content"); return [[p, "max-content"]]; }
      // Sciter's max-width/min-width do not limit a percentage width (w-full max-w-sm stays 100%;
      // engine-verified). Percentage sizes become clamp() whose bounds max-w-*/min-w-* set through
      // per-element variables, which also makes responsive variants (sm:max-w-sm) work.
      if ((p === "width" || p === "height") && /^-?[\d.]+%$/.test(v)) {
        const a = p === "width" ? "w" : "h";
        notes.push(`tr:${p} % → clamp() so min/max-${p} apply`);
        return [[p, `clamp(var(--tw-min-${a}, 0px), ${v}, var(--tw-max-${a}, 99999px))`]];
      }
      // min-width:0 makes a flex item 0 wide in Sciter; `none` behaves like the web's min-width:0 (engine-verified)
      // min-width:0 on a flex item that does not size itself makes it 0 wide in Sciter; `none` gives the natural
      // width. With flex-1/w-* (the truncate pattern) 0 is right, so only bare min-w-0 items get `none`.
      if (p === "min-width" && /^0(px)?$/.test(v) && rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
        const nr = postcss.rule({ selector: `${rule.selector.trim()}${SIZES_FLEX}${SIZES_W}` });
        nr.append(postcss.decl({ prop: "min-width", value: "none" })); nr.__generated = true;
        ctx.afterRules?.push([rule, nr]);
        notes.push("tr:min-w-0 → none unless the item sizes itself (Sciter would size it to 0)");
        return [[p, "0px"], ["--tw-min-w", "0px"]];
      }
      if (/^(min|max)-(width|height)$/.test(p) && !/calc\(|clamp\(/.test(v)) {
        const [kind, dim] = p.split("-"); const a = dim === "width" ? "w" : "h";
        const bound = v === "none" ? "99999px" : v === "0" ? "0px" : v;
        if (/^(auto|max-content|min-content)$/.test(v)) return [[p, v]];
        return [[p, v], [`--tw-${kind}-${a}`, bound]];
      }
      // min-width:0 makes a flex item 0 wide in Sciter; `none` behaves like the web's min-width:0 (engine-verified)
      // a single keyword origin is read as the x position (origin-bottom = bottom-centre on the web)
      if (p === "transform-origin" && /^(top|bottom|left|right|center)$/.test(v)) {
        const map = { top: "50% 0%", bottom: "50% 100%", left: "0% 50%", right: "100% 50%", center: "50% 50%" };
        notes.push("tr:transform-origin keyword → x y percentages"); return [[p, map[v]]];
      }
      if (p === "flex-grow") { notes.push("tr:flex-grow → flex shorthand"); return [["flex", `${v} 1 auto`]]; }
      if (p === "flex-basis") {
        if (v === "auto") return [];
        notes.push("tr:flex-basis → width (row) / height (flex-col)"); return [["__basis", v]];
      }
      if (p === "flex-shrink") { if (v === "0") return [[p, v]]; notes.push("drop:Sciter never shrinks flex items"); return []; }
      if (p === "flex" && v === "auto") return [["flex", "1 1 auto"]];
      if (p === "flex" && v === "initial") return [["flex", "0 1 auto"]];
      if (p === "word-wrap" || (p === "overflow-wrap" && v === "break-word")) return [["word-wrap", "break-word"]];
      if (p === "caret-color") { notes.push("tr:caret-color → text-selection-caret-color"); return [["text-selection-caret-color", v]]; }
      if (p === "transition-property") {
        const list = splitTopLevel(v, ",").filter((x) => !x.startsWith("--") && !/^(translate|scale|rotate|filter|backdrop-filter|-webkit-backdrop-filter|text-decoration-color|fill|stroke|outline-color|display|visibility|content-visibility|overlay|pointer-events)$/.test(x));
        if (!list.length) return [];
        return [[p, list.map((x) => (x === "translate" || x === "rotate" || x === "scale" ? "transform" : x)).join(", ")]];
      }
      if (p === "transition-timing-function" || p === "animation-timing-function") {
        if (/linear\(/.test(v)) { notes.push("drop:linear() easing"); return []; }
      }
      // scrollbar-width / scrollbar-color → Sciter scrollbar style sets (@set, emitted by scrollbarSets()).
      // The sets read --tw-scrollbar-thumb/track, so scrollbar-thumb-* recolours them (engine-verified).
      if (p === "scrollbar-width") {
        if (v === "auto") { notes.push("tr:scrollbar-auto → native scrollbars (no style set)"); return []; }
        const set = { none: "sw-none", thin: "sw-thin" }[v];
        if (set) { ctx.scrollSets?.add(set); notes.push(`tr:scrollbar-width:${v} → vertical/horizontal-scrollbar: ${set} style set`); return [["vertical-scrollbar", set], ["horizontal-scrollbar", `${set}-h`]]; }
      }
      if (p === "scrollbar-color") {
        if (rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
          // colour only: the regular-width set, unless scrollbar-thin/none on the same element picks its own
          const sel = rule.selector.trim(); ctx.scrollSets?.add("sw");
          const nr = postcss.rule({ selector: `${sel}:not([class*="scrollbar-thin"]):not([class*="scrollbar-none"])` }); nr.__generated = true;
          nr.append(postcss.decl({ prop: "vertical-scrollbar", value: "sw" }), postcss.decl({ prop: "horizontal-scrollbar", value: "sw-h" }));
          ctx.afterRules?.push([rule, nr]);
        }
        notes.push("tr:scrollbar-color → --tw-scrollbar-thumb/track read by the scrollbar style set");
        return [];
      }
      if (p === "box-shadow" || p === "text-shadow") {
        // shadow-[0_0_0_1px_red] means var(--tw-shadow-color, red), but the * reset defines --tw-shadow-color and
        // Sciter takes a var() fallback only for an undefined variable (no keyword un-defines one; engine-verified),
        // so an arbitrary shadow's own colour is written in statically
        if (rule.selector && /shadow-\\\[/.test(rule.selector)) {
          const nv = v.replace(/var\((--tw-(?:inset-|text-)?shadow-color),\s*([^()]*(?:\([^()]*\))?[^()]*)\)/g, (m, name, fb) => (fb.trim() && fb.trim() !== LIVE_DEFAULTS[name] ? fb.trim() : m));
          if (nv !== v) { notes.push("tr:arbitrary shadow colour written statically (shadow-<color> cannot recolour it)"); v = nv; }
        }
      }
      if (p === "box-shadow") {
        // drop empty "0 0 #0000" layers left after resolving Tailwind's composite
        const layers = splitTopLevel(v, ",").filter((l) => l && !/^0 0 #0000$/.test(l) && l !== "0 0 0 0 transparent");
        if (!layers.length) return [[p, "none"]];
        // Sciter paints shadow layers last-on-top (CSS: first on top), so reverse them (engine-verified)
        if (layers.length > 1) notes.push("tr:box-shadow layers reversed (Sciter paints the last on top)");
        return [[p, layers.reverse().join(", ")]];
      }
      if (p === "border-style" && v === "hidden") return [[p, "none"]];
      if (p === "white-space" && v === "pre-line") return [[p, "pre-wrap"]];
      if (p === "text-decoration-line" && v === "line-through") return [["text-decoration-line", "line-through"]];
      if (p === "vertical-align" && rule.selector && /\.align-/.test(rule.selector)) return [[p, v]];
      if (p === "font-size" && /^(var\(|[\d.]+(rem|px|em))/.test(v)) return [[p, v]];
      if (p === "line-height" && /^calc\(\s*[\d.]+\s*\/\s*[\d.]+\s*\)$/.test(v)) {
        const [a, b] = v.slice(5, -1).split("/").map(Number); return [[p, String(+(a / b).toFixed(4))]];
      }
      return [[p, v]];
    });

    if (out.length === 1 && out[0][0] === d.prop && out[0][1] === d.value) continue;
    for (const [p, v] of out) add.push({ before: d, prop: p, value: v, important });
    d.remove();
  }
  // Insert replacements (dedupe same prop keeps last).
  for (const a of add) {
    const decl = postcss.decl({ prop: a.prop, value: a.value, important: a.important });
    rule.append(decl);
  }
  // truncate: Sciter sizes a nowrap block to its content, not its container; cap it (engine-verified)
  const has = (pp, vv) => rule.nodes.some((n) => n.type === "decl" && n.prop === pp && (!vv || n.value === vv));
  if (has("text-overflow", "ellipsis") && has("white-space", "nowrap") && !has("max-width")) {
    rule.append(postcss.decl({ prop: "max-width", value: "100%" }));
    notes.push("tr:truncate → adds max-width:100%");
    // An overflow-hidden box in a fixed-height row shrinks to the row's content height in Sciter (a line-clamp-1
    // value in an h-7 py-2 trigger got 10px for a 20px line and hung at the top); keep at least one line, which
    // lets items-center centre it as on the web (engine-verified).
    if (!has("min-height")) rule.append(postcss.decl({ prop: "min-height", value: "max-content" }));
    // As a flex item an overflow-hidden box collapses to 0×0 in Sciter; max-content (capped by max-width)
    // shows the text and still truncates in a narrow row (engine-verified). Not when the item sizes itself.
    if (rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
      const sel = rule.selector.trim();
      const nr = postcss.rule({ selector: [".flex", ".inline-flex"].map((p) => `${p} > ${sel}${SIZES_FLEX}${SIZES_W}`).join(", ") });
      nr.append(postcss.decl({ prop: "width", value: "max-content" }));
      nr.append(postcss.decl({ prop: "min-height", value: "max-content" }));
      nr.__generated = true;
      ctx.afterRules?.push([rule, nr]);
    }
  }
  // sr-only relies on clip-path, which Sciter lacks, so its 1px box shows a sliver of text; hide it with opacity.
  // not-sr-only (clip-path:none + static) restores it. Detected from the declarations, so variants work too.
  {
    const dv = (pp) => rule.nodes.find((n) => n.type === "decl" && n.prop === pp)?.value;
    if (rule.__clipHidden && dv("width") === "1px" && dv("height") === "1px") { rule.append(postcss.decl({ prop: "opacity", value: "0" })); notes.push("tr:sr-only → + opacity:0 (no clip-path in Sciter)"); }
    if (rule.__clipNone && dv("position") === "static") { rule.append(postcss.decl({ prop: "opacity", value: "1" })); notes.push("tr:not-sr-only → + opacity:1"); }
  }
  // A growing flex item in a COLUMN parent is not constrained by flex alone in Sciter: `flex-1 overflow-auto`
  // in a fixed-height column grows to its content instead of scrolling (engine-verified). height:* does it.
  const flexDecl = rule.nodes.find((n) => n.type === "decl" && n.prop === "flex");
  if (flexDecl && /^[1-9][\d.]*(\s|$)/.test(flexDecl.value.trim()) && rule.selector && !/[\s>+~,]/.test(rule.selector.trim())) {
    const sel = rule.selector.trim();
    const nr = postcss.rule({ selector: `.flex-col > ${sel}, .grid > ${sel}` });
    nr.append(postcss.decl({ prop: "height", value: "*" })); nr.__generated = true; nr.__colChild = true;
    ctx.afterRules?.push([rule, nr]);
    notes.push("tr:growing flex item in a column → height:* (Sciter does not constrain it otherwise)");
  }
  // overflow-hidden flex/grid items collapse to their minimum height in Sciter (shadcn Cards measured 24-34px;
  // engine-verified). min-height:max-content restores the content height. Not for items that size themselves
  // (h-*/min-h-*/max-h-*/size-*), not for flex-sized items in a column, and not for scroll containers.
  if (rule.selector && !/[\s>+~,]/.test(rule.selector.trim()) && rule.nodes.some((n) => n.type === "decl" && /^overflow(-y)?$/.test(n.prop) && /^(hidden|clip)$/.test(n.value))
      && !rule.nodes.some((n) => n.type === "decl" && /^(min-|max-)?height$/.test(n.prop))) { // sr-only etc. size themselves
    const sel = rule.selector.trim();
    const nr = postcss.rule({ selector: [
      `.flex:not(.flex-col) > ${sel}${SIZES_H}`, `.inline-flex:not(.flex-col) > ${sel}${SIZES_H}`, `.grid > ${sel}${SIZES_H}${SIZES_FLEX}`,
      `.flex-col > ${sel}${SIZES_H}${SIZES_FLEX}`,
    ].join(", ") });
    nr.append(postcss.decl({ prop: "min-height", value: "max-content" })); nr.__generated = true;
    ctx.afterRules?.push([rule, nr]);
    notes.push("tr:overflow-hidden flex/grid item → min-height:max-content (Sciter collapses it)");
  }
  // same property twice in one rule (fallback + @supports version): keep the last
  const seen = new Set();
  [...rule.nodes].reverse().forEach((n) => { if (n.type !== "decl") return; if (seen.has(n.prop) && !n.prop.startsWith("__")) n.remove(); else seen.add(n.prop); });
  rule.walkDecls((d) => { d.raws.before = "\n  "; d.raws.between = ": "; });
  rule.raws.after = "\n"; rule.raws.semicolon = true;
}

// line-clamp-N relies on display:-webkit-box, which Sciter lacks; left in place it turns an inline-flex item
// into a min-content box (one word per line). Sciter has no lh unit and no multi-line ellipsis either, so
// line-clamp-1 becomes truncate (a one-line max-height overflows instead of wrapping) and line-clamp-N
// uses Sciter's multi-line ellipsis.
// Transitions (engine-verified, docs/ENGINE-FINDINGS.md round 13): Sciter animates only through the `transition`
// shorthand. Longhands alone jump to the end and longhands added to a shorthand are ignored, so Tailwind's
// transition-* utilities become one shorthand per property that reads --tw-ease / --tw-duration / --tw-delay
// (var() works there), and duration-* / ease-* / delay-* only set those variables. `all` jumps: it is expanded.
const TRANSITION_ALL = ["color", "background-color", "border-color", "opacity", "box-shadow", "transform", "width", "height", "left", "top", "right", "bottom"];
const TRANSITION_SKIP = /^(--.*|filter|backdrop-filter|-webkit-backdrop-filter|text-decoration-color|fill|stroke|outline-color|display|visibility|content-visibility|overlay|pointer-events)$/;
function litVars(v, ctx, depth = 0) {
  if (depth > 6 || !v.includes("var(")) return v;
  return replaceFn(v, "var", (args) => {
    const [n, ...fb] = splitTopLevel(args, ",");
    const name = n.trim(), f = fb.length ? litVars(fb.join(",").trim(), ctx, depth + 1) : undefined;
    if (/^--tw-(ease|duration|delay)$/.test(name)) return `var(${name}${f ? `, ${f}` : ""})`;
    const t = ctx.themeValues?.get(name);
    if (t !== undefined) return litVars(t, ctx, depth + 1);
    return f ?? `var(${args})`;
  });
}
function transitionRule(rule, ctx, notes) {
  const get = (p) => rule.nodes.find((n) => n.type === "decl" && n.prop === p);
  const tp = get("transition-property"), tf = get("transition-timing-function"), td = get("transition-duration"), tl = get("transition-delay");
  if (!tp && !tf && !td && !tl) return;
  const setVar = (name, value) => { const d = get(name); if (d) d.value = value; else rule.append(postcss.decl({ prop: name, value })); };
  if (tp) {
    const ease = tf ? litVars(tf.value, ctx) : "var(--tw-ease, cubic-bezier(0.4, 0, 0.2, 1))";
    const dur = td ? litVars(td.value, ctx) : "var(--tw-duration, 150ms)";
    const delay = tl ? litVars(tl.value, ctx) : "var(--tw-delay, 0s)";
    [tp, tf, td, tl].forEach((d) => d?.remove());
    if (tp.value.trim() === "none") { rule.append(postcss.decl({ prop: "transition", value: "none" })); return; }
    let list = tp.value.trim() === "all" ? TRANSITION_ALL : splitTopLevel(tp.value, ",").map((x) => x.trim()).map((x) => (/^(translate|scale|rotate)$/.test(x) ? "transform" : x)).filter((x) => x && !TRANSITION_SKIP.test(x));
    list = [...new Set(list)];
    if (tp.value.trim() === "all") notes.push(`tr:transition-property:all → ${TRANSITION_ALL.join(", ")} (Sciter does not animate \`all\`)`);
    if (!list.length) return;
    rule.append(postcss.decl({ prop: "transition", value: list.map((p) => `${p} ${ease} ${dur} ${delay}`).join(", ") }));
    notes.push("tr:transition longhands → transition shorthand (Sciter ignores the longhands)");
    return;
  }
  // modifiers: only the variables the shorthand reads
  if (td) { setVar("--tw-duration", litVars(td.value, ctx)); td.remove(); notes.push("tr:transition-duration → --tw-duration (read by the transition shorthand)"); }
  if (tf) { setVar("--tw-ease", litVars(tf.value, ctx)); tf.remove(); notes.push("tr:transition-timing-function → --tw-ease (read by the transition shorthand)"); }
  else { const e = get("--tw-ease"); if (e) e.value = litVars(e.value, ctx); }
  if (tl) { setVar("--tw-delay", litVars(tl.value, ctx)); tl.remove(); notes.push("tr:transition-delay → --tw-delay (read by the transition shorthand)"); }
}

// @keyframes: Sciter runs an animation only when it has both a from and a to step (engine-verified), and has no
// translateX/Y, scaleX/Y, skewX/Y. Missing ends get the identity of the animated opacity/transform.
const singleAxisTransform = (v) => v.replace(/\btranslateX\(([^()]+)\)/g, "translate($1, 0)").replace(/\btranslateY\(([^()]+)\)/g, "translate(0, $1)")
  .replace(/\bscaleX\(([^()]+)\)/g, "scale($1, 1)").replace(/\bscaleY\(([^()]+)\)/g, "scale(1, $1)")
  .replace(/\bskewX\(([^()]+)\)/g, "skew($1, 0deg)").replace(/\bskewY\(([^()]+)\)/g, "skew(0deg, $1)");
function identityOf(prop, v) {
  if (prop === "opacity") return "1";
  if (prop !== "transform") return null;
  if (v.trim() === "none") return "none";
  // replaceFn handles nested parentheses: translate(var(--x, 0), var(--y, 0)) → translate(0, 0)
  for (const [fn, id] of [["rotate", "rotate(0deg)"], ["scale", "scale(1)"], ["translate", "translate(0, 0)"], ["skew", "skew(0deg, 0deg)"]]) v = replaceFn(v, fn, () => id);
  return v;
}
function completeKeyframes(root, log) {
  root.walkAtRules("keyframes", (at) => {
    const steps = at.nodes.filter((n) => n.type === "rule");
    const keys = steps.flatMap((r) => splitTopLevel(r.selector, ",").map((x) => x.trim()));
    const props = new Map();
    steps.forEach((r) => r.walkDecls((d) => { if (d.prop === "transform") d.value = singleAxisTransform(d.value); if (!d.prop.startsWith("animation-") && !props.has(d.prop)) props.set(d.prop, d.value); }));
    const added = [];
    for (const [names, sel, first] of [[["from", "0%"], "from", true], [["to", "100%"], "to", false]]) {
      if (keys.some((k) => names.includes(k))) continue;
      const r = postcss.rule({ selector: sel });
      for (const [p, v] of props) { const iv = identityOf(p, v); if (iv !== null) r.append(postcss.decl({ prop: p, value: iv })); }
      if (!r.nodes.length) continue;
      if (first) at.prepend(r); else at.append(r);
      added.push(sel);
    }
    if (added.length) log.push({ selector: `@keyframes ${at.params}`, notes: [`tr:keyframes ${added.join(" + ")} added (Sciter animates only with both ends)`] });
  });
}

function lineClamp(rule, notes) {
  const lc = rule.nodes.find((n) => n.type === "decl" && n.prop === "-webkit-line-clamp");
  if (!lc) return;
  for (const n of [...rule.nodes]) if (n.type === "decl" && (n.prop === "display" && /-webkit-box|^block$/.test(n.value) || /^(-webkit-box-orient|-webkit-line-clamp|line-clamp)$/.test(n.prop))) n.remove();
  const add = (p, v) => rule.append(postcss.decl({ prop: p, value: v }));
  const v = lc.value.trim();
  if (v === "unset" || v === "none") { add("max-height", "none"); add("white-space", "normal"); notes.push("tr:line-clamp-none → undo the clamp"); return; }
  if (v === "1") { add("white-space", "nowrap"); add("text-overflow", "ellipsis"); notes.push("tr:line-clamp-1 → truncate"); return; }
  if (/^\d+$/.test(v)) {
    // Sciter's multi-line ellipsis: overflow-y:hidden (not overflow:hidden) + text-overflow:ellipsis + max-height
    // shows the full lines that fit and ends the last with "…". Fewer than N lines' room collapses the text
    // into one overflowing line, so the height is generous: N × 1.6em fits N lines for line-heights 1.33-1.6
    // (every text-* size) and stays below N+1 lines up to N = 4 (engine-verified).
    for (const n of [...rule.nodes]) if (n.type === "decl" && n.prop === "overflow") n.remove();
    add("overflow-y", "hidden"); add("text-overflow", "ellipsis"); add("max-height", `${+(+v * 1.6).toFixed(3)}em`);
    rule.__clamp = +v;
    notes.push(`tr:line-clamp-${v} → Sciter multi-line ellipsis (overflow-y + max-height)`); return;
  }
  notes.push("drop:line-clamp with a non-numeric value");
}

// ---------------------------------------------------------------------------------------------
// Selectors

// Sciter computes oklch() WITH alpha wrongly (oklch(1 0 0 / 50%) renders as black at 50%; channels are lost),
// while oklch() without alpha and morph(…, opacity:) are right (engine-verified). shadcn's dark theme uses
// oklch(1 0 0 / 10%) for borders and inputs.
function fixOklchAlpha(value, notes) {
  if (!/oklch\(/i.test(value)) return value;
  return replaceFn(value, "oklch", (args) => {
    const m = /^(.*?)\s*\/\s*([\d.]+%?)\s*$/.exec(args.trim());
    if (!m) return `oklch(${args})`;
    const a = m[2].endsWith("%") ? m[2] : `${+(parseFloat(m[2]) * 100).toFixed(3)}%`;
    if (!notes.includes("tr:oklch(… / a) → morph(oklch(…), opacity:a)")) notes.push("tr:oklch(… / a) → morph(oklch(…), opacity:a)");
    return `morph(oklch(${m[1].trim()}), opacity:${a})`;
  });
}

// Class tests for "this element sizes itself" (attribute selectors: ^= / " x" so that min-w-0 or
// flex-col do not match themselves).
const SIZES_FLEX = ':not(.flex-1):not(.flex-auto):not(.flex-initial):not([class*="flex-["]):not(.grow):not([class*="grow-"]):not([class*="basis-"])';
// children that align themselves (self-*) keep their own alignment against the parent's items-* rules
const SELF_X = ":not(.self-start):not(.self-end):not(.self-center):not(.self-stretch):not(.self-baseline)";
const SIZES_W = ':not([class^="w-"]):not([class*=" w-"])';
const SIZES_H = ':not([class^="h-"]):not([class*=" h-"]):not([class*="min-h-"]):not([class*="max-h-"]):not([class^="size-"]):not([class*=" size-"])';

// Static calc() evaluation for custom properties. Sciter never evaluates calc() stored in a custom property
// (`--x: calc(var(--spacing) * 2); width: var(--x)` does nothing; engine-verified), so such values are
// computed at build time, substituting static theme tokens. Returns null when it cannot be computed.
function evalCalcValue(value, themeValues, depth = 0) {
  if (depth > 6) return null;
  let v = value.trim();
  v = replaceFn(v, "var", (args) => {
    const [name, ...fb] = splitTopLevel(args, ",");
    const t = themeValues.get(name.trim());
    if (t !== undefined && !/var\(/.test(t)) return t;
    if (t !== undefined) { const r = evalCalcValue(t, themeValues, depth + 1); if (r !== null) return r; }
    return fb.length ? fb.join(",").trim() : "__UNRESOLVED__";
  });
  if (v.includes("__UNRESOLVED__")) return null;
  const src = v.replace(/calc\(/g, "(");
  let i = 0;
  const ws = () => { while (/\s/.test(src[i])) i++; };
  function num() {
    ws();
    if (src[i] === "(") { i++; const r = sum(); ws(); if (src[i] !== ")") throw 0; i++; return r; }
    if (src[i] === "-" ) { i++; const r = num(); return { n: -r.n, u: r.u }; }
    const m = /^(\d*\.?\d+)([a-z%]*)/i.exec(src.slice(i));
    if (!m) throw 0;
    i += m[0].length;
    return { n: parseFloat(m[1]), u: m[2] };
  }
  function prod() {
    let a = num();
    for (;;) {
      ws(); const op = src[i];
      if (op !== "*" && op !== "/") return a;
      i++; const b = num();
      if (op === "*") { if (a.u && b.u) throw 0; a = { n: a.n * b.n, u: a.u || b.u }; }
      else { if (b.u) throw 0; a = { n: a.n / b.n, u: a.u }; }
    }
  }
  function sum() {
    let a = prod();
    for (;;) {
      ws(); const op = src[i];
      if (op !== "+" && op !== "-") return a;
      i++; const b = prod();
      if (a.u !== b.u && a.n !== 0 && b.n !== 0) throw 0;
      a = { n: op === "+" ? a.n + b.n : a.n - b.n, u: a.u || b.u };
    }
  }
  try {
    const r = sum(); ws();
    if (i !== src.length) return null;
    return `${+r.n.toFixed(6)}${r.u}`;
  } catch { return null; }
}

// Expand :is()/:where() in one complex selector into an equivalent list Sciter can parse.
function expandIs(selector, depth = 0) {
  const sel = selectorParser().astSync(selector).nodes[0];
  let target = null;
  sel.walkPseudos((p) => { if (!target && (p.value === ":is" || p.value === ":where")) target = p; });
  if (!target || depth > 8) return [selector];
  if (target.parent !== sel) return [selector]; // nested: handled by normalizeSelector
  const idx = sel.index(target);
  let s = idx, e = idx;
  while (s > 0 && sel.nodes[s - 1].type !== "combinator") s--;
  while (e < sel.nodes.length - 1 && sel.nodes[e + 1].type !== "combinator") e++;
  const str = (nodes) => nodes.map((n) => n.toString()).join("");
  const before = str(sel.nodes.slice(0, s)), after = str(sel.nodes.slice(e + 1));
  const compound = str(sel.nodes.slice(s, e + 1).filter((n) => n !== target));
  const out = [];
  for (const arg of target.nodes) {
    const nodes = arg.nodes;
    const combIdx = nodes.map((n, i) => (n.type === "combinator" ? i : -1)).filter((i) => i >= 0);
    const argStr = arg.toString().trim();
    if (!combIdx.length) { out.push(before + argStr.replace(/^\*(?=[.#:[])/, "") + compound + after); continue; }
    if (!compound) { out.push(before + argStr + after); continue; }
    const k = combIdx[combIdx.length - 1];
    const head = str(nodes.slice(0, k + 1));            // "P > "
    const tail = str(nodes.slice(k + 1)).trim();        // last compound of the argument
    // X:where(P *) is an ancestor condition: put it at the start of the whole selector, so
    // `.group[data-checked] .x:where(.dark *)` becomes `.dark .group[data-checked] .x`, not `.group… .dark .x`
    if (tail === "*") out.push(head + before + compound + after);
    else out.push(before + head + tail.replace(/^\*(?=[.#:[])/, "") + compound + after);
  }
  return out.map((x) => x.trim());
}

// Rewrite one complex selector into an equivalent list without :is()/:where(), without
// multi-argument :not() (Sciter rejects lists: :not(a, b) → :not(a):not(b)) and without multi-argument
// :has() (:has(a, b) → two selectors). Works at any nesting depth, e.g. :has(:is(button)),
// :not(:has(:disabled, [data-disabled])).
function normalizeSelector(selector, depth = 0) {
  if (depth > 16) return [selector];
  const sel = selectorParser().astSync(selector).nodes[0];
  let target = null;
  sel.walkPseudos((p) => {
    if (target) return;
    if (p.value === ":is" || p.value === ":where" || ((p.value === ":not" || p.value === ":has") && p.nodes.length > 1)) target = p;
  });
  if (!target) return [selector];
  const again = (list) => list.flatMap((x) => normalizeSelector(x, depth + 1));
  if (target.parent === sel) {
    if (target.value === ":is" || target.value === ":where") return again(expandIs(selector));
    const args = target.nodes.map((n) => n.toString().trim());
    if (target.value === ":not") { target.replaceWith(selectorParser.string({ value: args.map((a) => `:not(${a})`).join("") })); return again([sel.toString().trim()]); }
    // :has(a, b) == :has(a) OR :has(b)
    return again(args.map((a) => { const clone = selectorParser().astSync(selector).nodes[0]; let done = false; clone.walkPseudos((p) => { if (!done && p.value === ":has" && p.nodes.length > 1 && p.toString() === target.toString()) { p.replaceWith(selectorParser.string({ value: `:has(${a})` })); done = true; } }); return clone.toString().trim(); }));
  }
  // nested inside an outer pseudo's argument: normalise that argument, then the outer list
  const container = target.parent, outer = container.parent;
  const variants = normalizeSelector(container.toString().trim(), depth + 1);
  const rebuilt = `${outer.value}(${outer.nodes.map((n) => (n === container ? variants.join(", ") : n.toString().trim())).join(", ")})`;
  outer.replaceWith(selectorParser.string({ value: rebuilt }));
  return again([sel.toString().trim()]);
}

function rewriteSelector(selector, notes) {
  const branches = selectorParser().astSync(selector).nodes.map((n) => n.toString().trim()).flatMap((b) => normalizeSelector(b));
  const kept = []; let firstBad = null;
  for (const b of branches) {
    let bad = null;
    const out = selectorParser((root) => {
      root.walkPseudos((p) => {
        const v = p.value.toLowerCase();
        if (v === ":dir" && p.nodes?.length) { const d = String(p.nodes[0]).trim(); p.value = d === "rtl" ? ":rtl" : ":ltr"; p.nodes = []; const n = `tr::dir(${d}) → :${d}`; if (!notes.includes(n)) notes.push(n); return; }
        if (PSEUDO_MAP[v]) { const n = `tr:${v} → ${PSEUDO_MAP[v]}`; if (!notes.includes(n)) notes.push(n); p.value = PSEUDO_MAP[v]; return; }
        if (PSEUDO_REWRITE[v]) {
          const n = `tr:${v} → ${PSEUDO_REWRITE[v]}`; if (!notes.includes(n)) notes.push(n);
          const repl = selectorParser().astSync(PSEUDO_REWRITE[v]).nodes[0].nodes;
          repl.forEach((x) => p.parent.insertBefore(p, x.clone())); p.remove(); return;
        }
        if (!NATIVE_PSEUDO.has(v)) bad = bad || UNSUPPORTED_PSEUDO_NOTE[v] || `selector ${v} not supported`;
      });
      root.walkAttributes((a) => { if (a.insensitive) bad = bad || "case-insensitive attribute selector"; });
    }).processSync(b);
    if (bad) { firstBad = firstBad || bad; continue; }
    if (!kept.includes(out)) kept.push(out);
  }
  for (let i = 0; i < kept.length; i++) {
    // Sciter rejects ":has( > x)" (space before the combinator) but accepts ":has(> x)"
    kept[i] = kept[i].replace(/:has\(\s+/g, ":has(");
    // Sciter rejects complex selectors in :not(), which kills the rule. ":not(A *)" (not inside A) is
    // approximated by ":root:not(A)" as a prefix — exact when A (e.g. .dark) is toggled on <html>.
    const m = /:not\(([^()\s]+) \*\)/.exec(kept[i]);
    if (m) {
      kept[i] = `:root:not(${m[1]}) ` + kept[i].replace(m[0], "");
      const n = `tr::not(${m[1]} *) → :root:not(${m[1]}) prefix`; if (!notes.includes(n)) notes.push(n);
    }
  }
  if (!kept.length) return { selector: null, why: firstBad || "unsupported selector" };
  if (firstBad) notes.push(`tr:dropped selector branch (${firstBad})`);
  if (branches.length > 1 || /:is\(|:where\(/.test(selector)) notes.push("tr::is()/:where() expanded");
  // Sciter's parser rejects the standard "\\32 xl" hex escape (space terminator); "\\32xl" works.
  return { selector: kept.join(", ").replace(/\\3(\d) (?=[^\s0-9a-fA-F])/g, "\\3$1") };
}

// ---------------------------------------------------------------------------------------------
// At-rules

const MEDIA_FEATURE = /\(\s*(min-width|max-width|width)\s*(:|>=|<=|<|>)\s*([\d.]+)(px|rem|em)\s*\)/g;

function translateMedia(params, opts, notes) {
  let p = params.trim();
  if (/^not\b/.test(p) && /hover\s*:\s*hover/.test(p)) return null;
  if (/hover\s*:\s*hover/.test(p)) { p = p.replace(/\(\s*hover\s*:\s*hover\s*\)/g, "").replace(/^\s*and\s*|\s*and\s*$/g, "").trim(); if (!p) return ""; }
  if (/prefers-reduced-motion\s*:\s*no-preference/.test(p)) return "";
  if (/prefers-reduced-motion\s*:\s*reduce/.test(p)) return null;
  // Sciter exposes the OS theme as the built-in media variable "system-ambience" (engine-verified)
  if (/prefers-color-scheme\s*:\s*dark/.test(p)) { notes.push("tr:prefers-color-scheme → (system-ambience == \"dark\")"); return `(system-ambience == "dark")`; }
  if (/prefers-color-scheme\s*:\s*light/.test(p)) { notes.push("tr:prefers-color-scheme → (system-ambience == \"light\")"); return `(system-ambience == "light")`; }
  if (/orientation\s*:\s*portrait/.test(p)) { notes.push("tr:orientation → orientation-portrait media var"); return "orientation-portrait"; }
  if (/orientation\s*:\s*landscape/.test(p)) { notes.push("tr:orientation → orientation-landscape media var"); return "orientation-landscape"; }
  if (/^print$/.test(p)) return "print";
  if (/prefers-contrast\s*:\s*more/.test(p)) { notes.push("tr:prefers-contrast → high-contrast media var"); return "high-contrast"; }
  if (/pointer|any-pointer|any-hover|forced-colors|inverted-colors|prefers-contrast|scripting|update|color-gamut|hover\s*:\s*none/.test(p)) return null;
  // Width queries react to window resizing in Sciter 6 (engine-verified). Convert rem/em to px.
  let changed = false;
  const out = p.replace(MEDIA_FEATURE, (m, feat, op, num, unit) => {
    changed = unit !== "px" || changed;
    const px = +(+num * (unit === "px" ? 1 : 16)).toFixed(3);
    const o = op === ":" ? (feat === "min-width" ? ">=" : feat === "max-width" ? "<=" : "==") : op;
    return `(width ${o} ${px}px)`;
  });
  if (changed) notes.push("tr:breakpoint rem → px");
  return out;
}

// Insert a selector fragment into the subject (last) compound of a complex selector.
function onSubject(sel, frag) {
  let depth = 0, cut = 0, quote = null;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (depth === 0 && (ch === " " || ch === ">" || ch === "+" || ch === "~")) cut = i + 1;
  }
  const head = sel.slice(0, cut), subject = sel.slice(cut);
  const pe = subject.search(/::?(before|after|marker)\b/);
  return pe >= 0 ? head + subject.slice(0, pe) + frag + subject.slice(pe) : head + subject + frag;
}

// Tailwind declares its composition variables `inherits: false`; Sciter custom properties always inherit,
// so a parent's rotate-45 or ring-blue-500 would reach children using another utility of the family.
// Reset the variables this stylesheet actually uses on every element (cheap: measured ~8% on a full
// restyle of 3000 elements with all 20 variables; usually far fewer are used).
function resetLiveVars(root) {
  const used = new Set();
  root.walkDecls((d) => { for (const m of d.value.matchAll(/var\((--tw-[\w-]+)/g)) if (LIVE_DEFAULTS[m[1]] !== undefined) used.add(m[1]); });
  // always: runtime classes (inline styles) rely on the static reset so a child's `flex` does not inherit
  // its parent's column direction
  if (root.nodes.some((n) => n.type === "rule" || n.type === "atrule")) { used.add("--tw-flex-dir"); used.add("--tw-col-wrap"); }
  if (!used.size) return;
  const rule = postcss.rule({ selector: "*" });
  for (const v of [...used].sort()) rule.append(postcss.decl({ prop: v, value: LIVE_DEFAULTS[v] }));
  rule.walkDecls((d) => { d.raws.before = "\n  "; d.raws.between = ": "; });
  rule.raws.after = "\n";
  // before the first utility rule (after theme and preflight), so utilities set them afterwards
  let anchor = null;
  root.each((n) => { if (!anchor && n.type === "rule" && n.selector === "*") anchor = n; });
  if (anchor) anchor.after(rule); else root.prepend(rule);
}

// `grid` became a flex column (see translateDecls). Where grid-cols-*/grid-rows-*/grid-flow-col is used
// together with a grid utility, restore a real grid with a combined rule — same breakpoint only, any
// variant suffix: .grid.md\:grid-cols-2 inside md, .md\:grid.grid-cols-3 inside md, .grid.has-…:has(…).
function restoreGrids(ctx, important) {
  const mediaOf = (r) => (r.parent?.type === "atrule" && r.parent.name === "media" ? r.parent : null);
  for (const g of ctx.gridRules) {
    if (!g.parent) continue;
    const gsel = g.selector.trim();
    if (!/^\.(?:\\.|[^\s.:#[>+~,])+$/.test(gsel)) continue; // plain class utilities only (grid, md:grid)
    const display = g.nodes.find((n) => n.type === "decl" && n.prop === "display")?.value === "inline-flex" ? "inline-grid" : "grid";
    for (const c of ctx.gridCols) {
      if (!c.parent) continue;
      const gm = mediaOf(g), cm = mediaOf(c);
      if (gm && cm && gm.params !== cm.params) continue;
      const host = cm || gm; // the narrower condition
      const sel = splitTopLevel(c.selector, ",").map((s) => onSubject(s, gsel)).join(", ");
      const nr = postcss.rule({ selector: sel });
      nr.append(postcss.decl({ prop: "display", value: display, important }));
      if (host) host.append(nr); else c.after(nr);
    }
  }
}

// w-full inside grid cells resolves against the whole grid, and inside a padded flex row (wrapping or not)
// against the border box (engine-verified). `width: *` fills the available space correctly there (and respects
// max-width), but not for inline form controls in a plain block, so it is limited to those parents.
function fullWidthInGrids(root, important) {
  const add = [];
  root.walkDecls("width", (d) => {
    const r = d.parent;
    if (r.type !== "rule" || !/clamp\(var\(--tw-min-w, 0px\), 100%, var\(--tw-max-w, 99999px\)\)/.test(d.value)) return;
    const sels = splitTopLevel(r.selector, ",").filter((s) => !/[\s>+~]/.test(s.trim()) && /^\./.test(s.trim()));
    if (sels.length) add.push({ r, sels });
  });
  const PARENTS = [".grid", ".inline-grid", ".flex-wrap", ".flex:not(.flex-col)", ".inline-flex:not(.flex-col)"];
  const under = (sels) => sels.flatMap((s) => PARENTS.map((p) => `${p} > ${s.trim()}`)).join(", ");
  for (const { r, sels } of add) {
    const nr = postcss.rule({ selector: under(sels) });
    nr.append(postcss.decl({ prop: "width", value: "*", important }));
    r.after(nr);
  }
  if (!add.length) return;
  // Those rules outrank responsive width utilities (w-full sm:w-auto stayed `*`): repeat every width set inside
  // @media under the same parents, so the breakpoint's own width wins again.
  const fullRules = new Set(add.map((a) => a.r));
  root.walkAtRules("media", (m) => {
    m.each((r) => {
      if (r.type !== "rule" || r.__generated || fullRules.has(r)) return;
      const w = r.nodes.filter((n) => n.type === "decl" && n.prop === "width").pop();
      const sels = splitTopLevel(r.selector, ",").filter((s) => /^\.(?:\\.|[^\s.:#[>+~,])+$/.test(s.trim()));
      if (!w || !sels.length) return;
      const nr = postcss.rule({ selector: under(sels) }); nr.__generated = true;
      nr.append(postcss.decl({ prop: "width", value: w.value, important: w.important || important }));
      r.after(nr);
    });
  });
}

// left + right + width on a positioned box: CSS ignores `right` (ltr), Sciter stretches the box between the
// insets and ignores the width (engine-verified); likewise top + bottom + height. right/bottom utilities
// become auto when the element also has a left/top and a width/height utility.
function overConstrainedInsets(root, important) {
  // Not for full/fraction/auto sizes: Sciter resolves a % height of an absolute box as 0, so with bottom:auto
  // `absolute inset-y-0 h-full` collapsed (SciterCN sidebars); the stretched insets give the same box there.
  const relative = (a) => [`${a}-full`, `${a}-auto`, ...Array.from({ length: 11 }, (_, i) => `${a}-${i + 1}/`)].map((c) => `:not([class*="${c}"])`).join("");
  const W = ['[class^="w-"]', '[class*=" w-"]', '[class^="size-"]', '[class*=" size-"]'].map((x) => x + relative("w") + relative("size"));
  const H = ['[class^="h-"]', '[class*=" h-"]', '[class^="size-"]', '[class*=" size-"]'].map((x) => x + relative("h") + relative("size"));
  const add = [];
  root.walkRules((r) => {
    if (r.__generated || !/^\.(?:\\.|[^\s.:#[>+~,])+$/.test(r.selector.trim())) return;
    const d = Object.fromEntries(r.nodes.filter((n) => n.type === "decl").map((n) => [n.prop, n.value]));
    const sel = r.selector.trim();
    // a lone right-* needs a left-* on the element; inset-x-*/inset-* set both themselves
    if (d.right !== undefined && d.right !== "auto") add.push({ r, sels: W.map((w) => `${sel}${d.left === undefined ? '[class*="left-"]' : ""}${w}`), prop: "right" });
    if (d.bottom !== undefined && d.bottom !== "auto") add.push({ r, sels: H.map((h) => `${sel}${d.top === undefined ? '[class*="top-"]' : ""}${h}`), prop: "bottom" });
  });
  for (const { r, sels, prop } of add) {
    const nr = postcss.rule({ selector: sels.join(", ") }); nr.__generated = true;
    nr.append(postcss.decl({ prop, value: "auto", important }));
    r.after(nr);
  }
}

// inset-y-0 + my-auto (+ h-*) centres an absolute box on the web. In Sciter top:0 + bottom:0 makes it ignore its
// height and stretch, auto margins or not (engine-verified). For each pair used (same variant suffix and
// media), centre it with top:50% and the composed transform's second translate (-50%).
function centerAbsolute(root, important) {
  const decls = (r) => Object.fromEntries(r.nodes.filter((n) => n.type === "decl").map((n) => [n.prop, n.value]));
  const split = (sel) => { const m = /^(\.(?:\\.|[^\s.:#[>+~,])+)(.*)$/.exec(sel.trim()); return m && !sel.includes(",") ? { cls: m[1], suffix: m[2] } : null; };
  const insets = [], margins = [];
  root.walkRules((r) => {
    const d = decls(r);
    const y = d.top === "0px" && d.bottom === "0px", x = d.left === "0px" && d.right === "0px";
    if (y || x) insets.push({ r, y, x });
    const my = d["margin-top"] === "*" && d["margin-bottom"] === "*", mx = d["margin-left"] === "*" && d["margin-right"] === "*";
    if (my || mx) margins.push({ r, my, mx });
  });
  for (const i of insets) for (const m of margins) {
    if (i.r.parent !== m.r.parent && !(i.r.parent.type === "atrule" && m.r.parent.type === "atrule" && i.r.parent.params === m.r.parent.params)) continue;
    const a = split(i.r.selector), b = split(m.r.selector);
    if (!a || !b || a.suffix !== b.suffix) continue;
    const doY = i.y && m.my, doX = i.x && m.mx;
    if (!doY && !doX) continue;
    const nr = postcss.rule({ selector: `${a.cls}${b.cls}${a.suffix}` });
    const add = (p, v) => nr.append(postcss.decl({ prop: p, value: v, important }));
    if (doY) { add("top", "50%"); add("bottom", "auto"); add("margin-top", "0"); add("margin-bottom", "0"); add("--tw-translate-y2", "-50%"); }
    if (doX) { add("left", "50%"); add("right", "auto"); add("margin-left", "0"); add("margin-right", "0"); add("--tw-translate-x2", "-50%"); }
    add("transform", SCITER_TRANSFORM);
    const later = i.r.parent.index(i.r) > m.r.parent.index(m.r) ? i.r : m.r;
    later.after(nr);
  }
}

// line-clamp-N next to a text-*/leading-* utility: the line height is known, so the clamp is exact. Sciter shows a
// line once most of it fits, so the height is N + 1/4 lines (engine-verified: fewer than N lines' room collapses
// the text into one line, half a spare line shows a clipped extra line).
function clampLines(root, ctx, important) {
  const split = (sel) => { const m = /^(\.(?:\\.|[^\s.:#[>+~,])+)(.*)$/.exec(sel.trim()); return m && !sel.includes(",") ? { cls: m[1], suffix: m[2] } : null; };
  const clamps = [], sizes = [];
  root.walkRules((r) => {
    if (r.__generated) return;
    if (r.__clamp) clamps.push(r);
    const lh = r.nodes.find((n) => n.type === "decl" && n.prop === "line-height");
    if (!lh || !split(r.selector)) return;
    const v = evalCalcValue(lh.value, ctx.themeValues);
    const m = v && /^([\d.]+)(px|rem|em)?$/.exec(v);
    if (m) sizes.push({ r, n: +m[1], u: m[2] || "em", leading: !r.nodes.some((n) => n.type === "decl" && n.prop === "font-size") });
  });
  sizes.sort((a, b) => a.leading - b.leading); // leading-* after text-*: it overrides the size's line height
  for (const c of clamps) for (const s of sizes) {
    if (c.parent !== s.r.parent && !(c.parent.type === "atrule" && s.r.parent.type === "atrule" && c.parent.params === s.r.parent.params)) continue;
    const a = split(c.selector), b = split(s.r.selector);
    if (!a || !b || a.suffix !== b.suffix) continue;
    const nr = postcss.rule({ selector: `${a.cls}${b.cls}${a.suffix}` }); nr.__generated = true;
    nr.append(postcss.decl({ prop: "max-height", value: `${+(s.n * (c.__clamp + 0.25)).toFixed(4)}${s.u}`, important }));
    (c.parent === s.r.parent && c.parent.index(c) > s.r.parent.index(s.r) ? c : s.r).after(nr);
  }
}

// before:/after: backdrop-filter (the translucent-menu layer `before:absolute before:inset-0 before:-z-1
// before:backdrop-blur-2xl`): Sciter paints that pseudo element over the children whatever its z-index, so the
// blur hides the content (an empty white popup). The host element's own backdrop-filter blurs the same backdrop
// under the content (engine-verified), so the declaration moves to the host.
function pseudoBackdrop(root) {
  root.walkRules((rule) => {
    if (rule.__generated === "pseudoBackdrop" || rule.parent?.type === "atrule" && /keyframes$/.test(rule.parent.name)) return;
    const decls = rule.nodes.filter((n) => n.type === "decl" && n.prop === "backdrop-filter");
    if (!decls.length) return;
    const parts = splitTopLevel(rule.selector, ",").map((s) => s.trim());
    if (!parts.every((s) => /::?(before|after)$/.test(s))) return;
    const host = postcss.rule({ selector: parts.map((s) => s.replace(/::?(before|after)$/, "")).join(", ") });
    host.__generated = "pseudoBackdrop";
    for (const d of decls) host.append(d.clone());
    for (const d of decls) d.remove();
    rule.after(host);
    if (!rule.nodes.some((n) => n.type === "decl" && n.prop !== "content")) rule.remove();
  });
}

// Two filter utilities on one element (backdrop-blur-2xl backdrop-saturate-150): each rule carries only its own
// function (Sciter cannot compose them through variables), so emit the pair statically, in Tailwind's order.
const FILTER_ORDER = ["blur", "brightness", "contrast", "grayscale", "hue-rotate", "invert", "opacity", "saturate", "sepia"];
function filterPairs(ctx, important) {
  const split = (sel) => { const m = /^(\.(?:\\.|[^\s.:#[>+~,])+)(.*)$/.exec(sel.trim()); return m && !sel.includes(",") ? { cls: m[1], suffix: m[2] } : null; };
  const fs = ctx.filters.filter((f) => f.rule.parent);
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    let [a, b] = [fs[i], fs[j]];
    if (a.prop !== b.prop || a.fn === b.fn) continue;
    if (a.rule.parent !== b.rule.parent && !(a.rule.parent.type === "atrule" && b.rule.parent.type === "atrule" && a.rule.parent.params === b.rule.parent.params)) continue;
    const sa = split(a.rule.selector), sb = split(b.rule.selector);
    if (!sa || !sb || sa.suffix !== sb.suffix) continue;
    if (FILTER_ORDER.indexOf(a.fn) > FILTER_ORDER.indexOf(b.fn)) [a, b] = [b, a];
    const nr = postcss.rule({ selector: `${sa.cls}${sb.cls}${sa.suffix}` }); nr.__generated = true;
    nr.append(postcss.decl({ prop: a.prop, value: `${a.value} ${b.value}`, important }));
    const later = fs[i].rule.parent.index(fs[i].rule) > fs[j].rule.parent.index(fs[j].rule) && fs[i].rule.parent === fs[j].rule.parent ? fs[i].rule : fs[j].rule;
    later.after(nr);
  }
}

// min-h-screen / min-h-svh: `height: *` only where no h-*/size-* utility sets the height (Tailwind orders min-height
// after height, so an unguarded rule would beat h-full on the same element).
const NO_OWN_HEIGHT = ':not([class^="h-"]):not([class*=" h-"]):not([class^="size-"]):not([class*=" size-"])';
function fullViewportMinHeight(ctx, important) {
  for (const r of ctx.viewportMin) {
    if (!r.parent) continue;
    const nr = postcss.rule({ selector: onSubject(r.selector.trim(), NO_OWN_HEIGHT) }); nr.__generated = true;
    nr.append(postcss.decl({ prop: "height", value: "*", important }), postcss.decl({ prop: "min-height", value: "max-content", important }));
    r.after(nr);
  }
}

// ring-N + ring-offset-M on one element: Sciter cannot compute calc(N + var(--offset)) inside a shadow,
// so emit the combination statically for every pair present (same variant suffix, same media).
function ringOffsets(ctx, important, log) {
  if (!ctx.rings.length || !ctx.offsets.length) return;
  const used = new Set();
  const split = (sel) => { const m = /^(\.(?:\\.|[^\s.:#[>+~,])+)(.*)$/.exec(sel.trim()); return m && !sel.includes(",") ? { cls: m[1], suffix: m[2] } : null; };
  for (const r of ctx.rings) for (const o of ctx.offsets) {
    if (r.parent !== o.parent && !(r.parent.type === "atrule" && o.parent.type === "atrule" && r.parent.params === o.parent.params)) continue;
    const a = split(r.sel), b = split(o.sel);
    if (!a || !b || a.suffix !== b.suffix || r.inset) continue;
    const nr = postcss.rule({ selector: `${a.cls}${b.cls}${a.suffix}` });
    // CSS order is [offset, ring]; Sciter paints the last layer on top, so [ring, offset]
    nr.append(postcss.decl({ prop: "box-shadow", value: `0 0 0 ${r.px + o.px}px ${r.color}, 0 0 0 ${o.px}px var(--tw-ring-offset-color, #fff)`, important }));
    used.add(o.original);
    const later = r.rule.parent && o.rule.parent ? (r.parent.index(r.rule) > o.parent.index(o.rule) ? r.rule : o.rule) : null;
    if (later?.parent) later.after(nr); else r.parent.append(nr);
  }
  for (const e of log) if (e.dropped && used.has(e.selector)) { delete e.dropped; e.notes.push("tr:ring-offset → combined .ring-N.ring-offset-M rules"); }
}

// shadow-* + ring-* on one element: both are box-shadow and the later utility wins. Sciter's ::marker is an
// extra layer covering the padding box (engine-verified), so the pair moves the shadow onto it and the element
// keeps the ring. Checkbox and radio draw their glyph with ::marker, so they are excluded (no shadow there).
const MARKER_EXCL = ':not([type="checkbox"]):not([type="radio"])';
function shadowRings(ctx, important) {
  const split = (sel) => { const m = /^(\.(?:\\.|[^\s.:#[>+~,])+)((?::[\w-]+(?:\([^)]*\))?|\[[^\]]*\])*)$/.exec(sel.trim()); return m && !sel.includes(",") ? { cls: m[1], suffix: m[2] } : null; };
  const mediaOf = (r) => (r.parent?.type === "atrule" ? r.parent : null);
  const seen = new Set();
  for (const s of ctx.shadows) for (const r of ctx.rings) {
    if (!s.rule.parent || !r.rule.parent || r.inset) continue;
    const sm = mediaOf(s.rule), rm = mediaOf(r.rule);
    if (sm && rm && (sm.name !== rm.name || sm.params !== rm.params)) continue;
    const a = split(s.sel), b = split(r.sel);
    if (!a || !b || a.cls === b.cls) continue;
    const suffix = a.suffix === b.suffix ? a.suffix : a.suffix + b.suffix;
    const sel = `${a.cls}${b.cls}${suffix}${MARKER_EXCL}`;
    const key = `${sm?.params || rm?.params || ""}|${sel}`;
    if (seen.has(key)) continue; seen.add(key);
    // element: the ring (unless ring-offset-* has its own combined rule); ::marker: the shadow
    const el = postcss.rule({ selector: `${sel}:not([class*="ring-offset-"])` }); el.__generated = true;
    el.append(postcss.decl({ prop: "box-shadow", value: r.value, important }));
    const mk = postcss.rule({ selector: `${sel}::marker` }); mk.__generated = true;
    mk.append(postcss.decl({ prop: "size", value: "*" }), postcss.decl({ prop: "border-radius", value: "inherit" }), postcss.decl({ prop: "box-shadow", value: s.value, important }));
    // the layer is hit-testable and covers the whole element: without this it swallows every click on the children
    mk.append(postcss.decl({ prop: "hit-margin", value: "-10000px" }));
    const host = sm || rm;
    if (host) host.append(el, mk);
    else { const later = s.parent.index(s.rule) > r.parent.index(r.rule) ? s.rule : r.rule; later.after(mk); later.after(el); }
  }
}

// Scrollbar style sets used by scrollbar-* utilities. Only the slider (thumb) paints in our probes; the track
// colour is set too but did not show. Wheel scrolling keeps working with sw-none.
function scrollbarSets(root, ctx) {
  const parts = (axis, w, r) => {
    const dim = axis === "v" ? "width" : "height";
    return [[".prev, .next", "display: none"], [".base", `${dim}: ${w}`], [".base, .next-page, .prev-page", "background: var(--tw-scrollbar-track, transparent)"],
      [".slider", `background: var(--tw-scrollbar-thumb, rgb(128 128 128 / 0.6)); border-radius: ${r}`], [".corner", "background: transparent"]];
  };
  const defs = { sw: (a) => parts(a, "10dip", "5dip"), "sw-thin": (a) => parts(a, "6dip", "3dip"),
    "sw-none": (a) => [[".base", `${a === "v" ? "width" : "height"}: 0`], [".prev, .next, .slider, .next-page, .prev-page, .corner", "display: none"]] };
  for (const name of [...ctx.scrollSets].sort()) for (const axis of ["v", "h"]) {
    const at = postcss.atRule({ name: "set", params: axis === "v" ? name : `${name}-h` });
    for (const [sel, body] of defs[name](axis)) {
      const r = postcss.rule({ selector: sel });
      for (const decl of body.split(";")) { const i = decl.indexOf(":"); if (i > 0) r.append(postcss.decl({ prop: decl.slice(0, i).trim(), value: decl.slice(i + 1).trim() })); }
      at.append(r);
    }
    root.append(at);
  }
}

// col-span-full / row-span-full under each grid template present: `.grid-cols-3 > .col-span-full`.
function spanFull(ctx, important) {
  const mediaOf = (r) => (r.parent?.type === "atrule" && r.parent.name === "media" ? r.parent : null);
  for (const { sel: ssel, media, prop } of ctx.spanFull) {
    if (ssel.includes(",")) continue;
    const tpl = prop === "grid-column" ? "grid-template-columns" : "grid-template-rows";
    for (const c of ctx.gridCols) {
      if (!c.parent) continue;
      const d = c.nodes.find((n) => n.type === "decl" && n.prop === tpl);
      const csel = c.selector.trim();
      if (!d || !/^\.(?:\\.|[^\s.:#[>+~,])+$/.test(csel)) continue;
      const n = splitTopLevel(d.value.trim(), " ").length;
      const cm = mediaOf(c);
      if (cm && media && cm.params !== media) continue;
      const nr = postcss.rule({ selector: `${csel} > ${ssel}` }); nr.__generated = true;
      nr.append(postcss.decl({ prop, value: `1 / span ${n}`, important }));
      // root rules go right after the template rule (before @media blocks) so responsive pairs win
      if (cm) cm.append(nr);
      else if (media) { const at = postcss.atRule({ name: "media", params: media }); at.append(nr); c.root().append(at); }
      else c.after(nr);
    }
  }
}

// Sciter uses only the FIRST item of a comma list held in a custom property: `--font-sans: ui-sans-serif,
// system-ui, sans-serif` never falls back past an unknown first family, and a multi-layer shadow keeps
// only its first layer (engine-verified; SciterAgent also reports css-parse warnings). Such tokens are
// inlined at their use sites. Font stacks that start with a system alias additionally get a macOS
// rule using Helvetica Neue: Sciter cannot reach San Francisco and its Helvetica fallback draws text
// up to 3px higher than Chrome (tools/text-vs-chrome.mjs).
const SYSTEM_ALIAS = /^["']?(ui-sans-serif|system-ui|-apple-system|BlinkMacSystemFont)["']?$/;
function inlineListTokens(root) {
  const defs = new Map(); // --name -> value (top-level :root definitions only; later wins)
  root.walkDecls(/^--/, (d) => { if (d.parent.type === "rule" && d.parent.parent?.type === "root" && /(^|,)\s*:root\b/.test(d.parent.selector)) defs.set(d.prop, d.value); });
  const resolve = (name, depth = 0) => {
    const v = defs.get(name);
    if (v === undefined || depth > 8) return null;
    const m = /^var\((--[\w-]+)\)$/.exec(v.trim());
    return m ? resolve(m[1], depth + 1) : v.replace(/\s*\n\s*/g, " ");
  };
  const isList = (v) => v !== null && splitTopLevel(v, ",").length > 1;
  const macOf = (stack) => {
    const fams = splitTopLevel(stack, ",");
    if (!SYSTEM_ALIAS.test(fams[0] || "")) return null;
    return ['"Helvetica Neue"', "Arial", ...fams.filter((f) => !SYSTEM_ALIAS.test(f) && !/^["']?(Helvetica Neue|Arial)["']?$/.test(f))].join(", ");
  };
  const macRules = [];
  root.walkDecls((d) => {
    if (d.prop.startsWith("--") || !d.value.includes("var(--")) return;
    let mac = null;
    const nv = replaceFn(d.value, "var", (args) => {
      const [name] = splitTopLevel(args, ",");
      const val = resolve(name.trim());
      if (!isList(val)) return `var(${args})`;
      if (d.prop === "font-family" || d.prop === "font") mac = macOf(val);
      return val;
    });
    if (nv === d.value) return;
    d.value = nv;
    if (mac && d.parent.type === "rule") macRules.push({ rule: d.parent, prop: d.prop, value: d.value.replace(/^.*$/, mac) });
  });
  // The list-valued tokens themselves only produce css-parse warnings in Sciter; every use is inlined now.
  root.walkDecls(/^--/, (d) => {
    if (d.parent.type === "rule" && d.parent.parent?.type === "root" && /(^|,)\s*:root\b/.test(d.parent.selector) && isList(resolve(d.prop))) d.remove(); // the list itself and aliases of it
  });
  for (const { rule, prop, value } of macRules) {
    const at = postcss.atRule({ name: "media", params: "MacOS" });
    at.append(postcss.rule({ selector: rule.selector }).append(postcss.decl({ prop, value })));
    if (rule.parent.type === "atrule" && rule.parent.name === "media") {
      // keep the variant's media condition: @media (width >= …) { @media MacOS {…} } is not valid in Sciter
      at.params = `${rule.parent.params} && MacOS`;
      rule.parent.after(at);
    } else rule.after(at);
  }
}

// Values that undo an alignment declaration of the other axis.
const AXIS_RESET = { "content-vertical-align": "top", "content-horizontal-align": "left", "vertical-align": "baseline", "min-height": "0", "align-self": "auto",
  "margin-left": "0", "margin-right": "0", "margin-top": "0", "margin-bottom": "0", height: "auto", width: "auto" };

// Some child rules are keyed on the parent's direction class (flex-1 / basis-* heights, self-* margins), which a
// breakpoint can override. Each such rule must follow the switch: the base parent keeps it only outside the
// breakpoint (:not + the inverse query), and a parent switching INTO that direction gains it inside.
function columnChildren(root, switches) {
  const children = [];
  root.walkRules((r) => { if ((r.__colChild || r.__rowChild) && r.parent === root) children.push(r); });
  const invert = (p) => /^\(width (>=|<) [\d.]+px\)$/.test(p) ? p.replace(/>=|</, (o) => (o === "<" ? ">=" : "<")) : null;
  for (const r of children) {
    const dir = r.__colChild ? "column" : "row";
    const isBase = r.__colChild ? (p) => p === ".flex-col" : (p) => /^\.(inline-)?flex:not\(\.flex-col\)$/.test(p);
    const parts = splitTopLevel(r.selector, ",").map((s) => {
      const t = s.trim(), i = t.indexOf(" > ");
      return { parent: t.slice(0, i), child: t.slice(i + 3) };
    });
    const keyed = parts.filter((x) => isBase(x.parent));
    if (!keyed.length) continue;
    const emit = (media, parent) => media.append(r.clone({ selector: [...new Set(keyed.map((x) => `${parent(x)} > ${x.child}`))].join(", ") }));
    // switching into this direction: a column parent is any element with the class; a row one started as .flex-col
    for (const sw of switches.filter((s) => s.dir === dir)) emit(sw.media, () => (dir === "column" ? sw.sel : `.flex-col${sw.sel}`));
    const away = switches.filter((s) => s.dir !== dir && invert(s.media.params));
    if (!away.length) continue;
    const min = (s) => +(/>= ([\d.]+)/.exec(s.media.params)?.[1] ?? NaN);
    for (const sw of away) {
      const outside = postcss.atRule({ name: "media", params: invert(sw.media.params) });
      // `sm:flex-row md:flex-row`: the smaller breakpoint already switched, so its own rule decides
      const earlier = [...new Set(away.filter((o) => min(o) < min(sw)).map((o) => `:not(${o.sel})`))].join("");
      emit(outside, (x) => `${x.parent}${sw.sel}${earlier}`);
      r.after(outside);
    }
    const not = [...new Set(away.map((s) => `:not(${s.sel})`))].join("");
    r.selector = parts.map((x) => `${x.parent}${isBase(x.parent) ? not : ""} > ${x.child}`).join(", ");
  }
}

// md:flex-col / lg:flex-row etc.: inside the variant's @media, alignment utilities switch axis.
// Resets of the inactive axis come first, settings of the active axis after them, so combinations
// such as items-center + justify-center do not fight.
function responsiveDirection(root, align, important, gridStacks = new Set()) {
  const switches = [];
  root.walkRules((r) => {
    if (r.parent?.type !== "atrule" || r.parent.name !== "media") return;
    const sel = r.selector.trim();
    if (!/^\.[^\s,>+~]+$/.test(sel) || gridStacks.has(r)) return; // md:grid's flex column is not a direction switch
    r.walkDecls("flex-direction", (d) => { if (d.value === "column" || d.value === "row") switches.push({ media: r.parent, sel, dir: d.value }); });
  });
  if (!switches.length) return;
  columnChildren(root, switches);
  if (!align.length) return;
  for (const sw of switches) {
    const resets = [], sets = [];
    for (const a of align) {
      if (a.media && a.media !== sw.media.params) continue; // responsive alignment only pairs with the same breakpoint
      const toCol = sw.dir === "column";
      const subject = (s) => onSubject(s, toCol ? sw.sel : ".flex-col" + sw.sel);
      for (const x of a.entries) {
        const sel = a.sels.map((s) => subject(s) + x.suffix).join(", ");
        if ((x.axis === "row") === toCol) resets.push({ sel, decls: x.decls.filter(([p]) => p in AXIS_RESET).map(([p]) => [p, AXIS_RESET[p]]) });
        else sets.push({ sel, decls: x.decls });
      }
    }
    for (const x of [...resets, ...sets]) {
      if (!x.decls.length) continue;
      const nr = postcss.rule({ selector: x.sel });
      x.decls.forEach(([p, v]) => nr.append(postcss.decl({ prop: p, value: v, important })));
      sw.media.append(nr);
    }
  }
}

const UNWRAP_SUPPORTS = /color-mix|lab\(|in lab|in oklab|oklch|-webkit-hyphens|-moz-orient|margin-trim|rgb\(from/;

// CSS nesting (Tailwind leaves it in @apply output and user CSS): Sciter has none. Hoist nested rules
// (`&:hover`, `& > x`, `x`) and at-rules (`@media` inside a rule) to the top level, keeping order.
function flattenNesting(root) {
  const combine = (parentSel, childSel) => {
    const parents = splitTopLevel(parentSel, ","), out = [];
    for (const c of splitTopLevel(childSel, ",")) for (const p of parents) out.push(c.includes("&") ? c.replace(/&/g, p) : `${p} ${c}`);
    return out.join(", ");
  };
  let changed = true, guard = 0;
  while (changed && guard++ < 20) {
    changed = false;
    root.walkRules((rule) => {
      const nested = rule.nodes.filter((n) => n.type === "rule" || (n.type === "atrule" && ["media", "supports", "container"].includes(n.name)));
      if (!nested.length || rule.parent?.type === "atrule" && rule.parent.name === "keyframes") return;
      changed = true;
      let anchor = rule;
      for (const n of nested) {
        // feature tests we unwrap anyway (color-mix, lab, ...): keep their declarations in place
        if (n.type === "atrule" && n.name === "supports" && UNWRAP_SUPPORTS.test(n.params) && n.nodes.every((c) => c.type === "decl")) { n.replaceWith(n.nodes); continue; }
        n.remove();
        if (n.type === "rule") { n.selector = combine(rule.selector, n.selector); anchor.after(n); anchor = n; }
        else {
          // @media inside .x { decls; &:hover {} }  →  @media { .x { decls } .x:hover {} }
          const wrapped = postcss.rule({ selector: rule.selector });
          for (const c of [...n.nodes]) { c.remove(); wrapped.append(c); }
          n.append(wrapped);
          anchor.after(n); anchor = n;
        }
      }
      if (!rule.nodes.length) rule.remove();
    });
  }
}

// Same selector twice in a row (Tailwind's color-mix fallback + @supports version): later wins.
function mergeDuplicates(root) {
  root.walk((node) => {
    if (node.type !== "rule") return;
    const prev = node.prev();
    if (!prev || prev.type !== "rule" || prev.selector !== node.selector) return;
    const props = new Set(); node.walkDecls((d) => props.add(d.prop));
    prev.walkDecls((d) => { if (props.has(d.prop)) d.remove(); });
    if (!prev.nodes.length) prev.remove();
  });
}

// Simplify calc() left behind by variable resolution: calc(x * 0) -> 0, calc(1 - 0) -> 1, calc(x * 1) -> x.
function flattenNestedCalc(v) {
  // calc(calc(a) - 1px) → calc((a) - 1px): Sciter rejects nested calc() ("function 'calc' not found"), parentheses work
  return replaceFn(v, "calc", (args) => `calc(${args.replace(/calc\(/g, "(")})`);
}

function simplifyCalc(v) {
  v = flattenNestedCalc(v);
  let prev;
  do {
    prev = v;
    v = v.replace(/calc\(\s*1\s*-\s*0\s*\)/g, "1").replace(/calc\(\s*(-?[\d.]+)\s*\)/g, "$1");
    // Truncate (not round): Sciter rounds fractional line boxes up, so 14px * 1.4286 = 20.0004 becomes a
    // 21px line and text sits 1px high. 1.428571 keeps it at 20px (measured against Chrome).
    v = v.replace(/calc\(\s*([\d.]+)\s*\/\s*([\d.]+)\s*\)/g, (m, a, b) => String(Math.floor((a / b) * 1e6) / 1e6));
    v = v.replace(/calc\(\s*([\d.]+)\s*\/\s*([\d.]+)\s*\*\s*100%\s*\)/g, (m, a, b) => `${+((100 * a) / b).toFixed(6)}%`);
    v = v.replace(/calc\(\s*(-?[\d.]+)(px|rem|em|%|deg)\s*\*\s*-1\s*\)/g, (m, a, u) => `${-a}${u}`);
    v = v.replace(/calc\(\s*(-?[\d.]+)%\s*\*\s*-1\s*\)/g, (m, a) => `${-a}%`);
    v = v.replace(/calc\(\s*(-?[\d.]+)px\s*\+\s*0px\s*\)/g, "$1px");
    v = replaceFn(v, "calc", (args) => {
      const t = args.trim();
      let m;
      if ((m = /^(.*\S)\s*\*\s*0$/.exec(t)) && !/[+\-]\s/.test(m[1].replace(/\([^()]*\)/g, ""))) return "0";
      if ((m = /^(.*\S)\s*\*\s*1$/.exec(t))) return /^calc\(|^var\(|^[\d.]+\w*$/.test(m[1]) ? m[1] : `calc(${m[1]})`;
      if ((m = /^calc\((.*)\)$/.exec(t)) && balanced(m[1])) return `calc(${m[1]})`;
      return `calc(${args})`;
    });
  } while (v !== prev);
  return v;
}
function balanced(s) { let d = 0; for (const ch of s) { if (ch === "(") d++; else if (ch === ")" && --d < 0) return false; } return d === 0; }

// ---------------------------------------------------------------------------------------------
// Main

/**
 * @param {string} css Tailwind output
 * @param {{breakpoints?: "window"|"screen", important?: boolean, onRule?: Function}} opts
 * @returns {{css: string, rules: Array<{selector: string, notes: string[], dropped?: string}>}}
 */
export function translate(css, opts = {}) {
  opts = { ...opts };
  const root = postcss.parse(css);
  const initial = new Map();
  const theme = new Set(opts.themeVars ? opts.themeVars.keys() : []);
  const log = [];

  // pass 1: collect and strip
  root.walkAtRules((at) => {
    if (at.name === "property") {
      at.walkDecls("initial-value", (d) => initial.set(at.params.trim(), d.value));
      at.remove();
    }
  });
  root.walkAtRules("layer", (at) => {
    if (!at.nodes) { at.remove(); return; }
    if (at.params.trim() === "properties") { at.remove(); return; }
  });
  const themeValues = new Map(opts.themeVars ? [...opts.themeVars] : []);
  root.walkDecls((d) => { if (d.prop.startsWith("--") && !d.prop.startsWith("--tw-")) { theme.add(d.prop); if (d.parent?.selector && /:root/.test(d.parent.selector)) themeValues.set(d.prop, d.value); } });
  // unwrap layers (innermost first)
  let found = true;
  while (found) { found = false; root.walkAtRules("layer", (at) => { found = true; at.replaceWith(at.nodes); }); }

  flattenNesting(root);

  // @supports: unwrap color-mix/lab feature tests (we translate those values ourselves)
  for (let pass = 0; pass < 4; pass++) { let unwrapped = false; root.walkAtRules("supports", (at) => {
    if (UNWRAP_SUPPORTS.test(at.params)) { at.replaceWith(at.nodes); unwrapped = true; return; }
    // supports-backdrop-filter: / supports-[filter:…]: Sciter renders both, so a lone test of them is true
    // (not-supports-… is false). Evaluated here: Sciter itself crashed on some @supports conditions.
    const fm = /^\s*(not\s*)?\(\s*(-webkit-)?(backdrop-filter|filter)\s*:[^()]*(\([^()]*\))?[^()]*\)\s*$/.exec(at.params);
    if (fm) { if (fm[1]) at.remove(); else { at.replaceWith(at.nodes); unwrapped = true; } return; }
    // Sciter crashes on conditions it cannot parse (e.g. `(content:counter(line) / '')`); keep only plain
    // (property: value) tests joined by and/or/not, drop the rest (their rules would not apply anyway).
    const simple = at.params.replace(/\(\s*[\w-]+\s*:\s*[\w#%.\s-]+\)/g, "X").replace(/\b(and|or|not)\b/g, "").replace(/[\sX()]/g, "");
    if (simple) { at.walkRules((r) => log.push({ selector: r.selector, notes: [], dropped: `@supports ${at.params} cannot be evaluated by Sciter` })); at.remove(); }
  }); if (!unwrapped) break; }

  // at-rules Sciter does not support
  root.walkAtRules((at) => {
    if (["container", "starting-style", "scope", "counter-style", "position-try", "view-transition"].includes(at.name)) {
      at.walkRules((r) => log.push({ selector: r.selector, notes: [], dropped: `@${at.name} not supported` }));
      at.remove();
    }
  });

  // media
  root.walkAtRules("media", (at) => {
    const notes = [];
    const t = translateMedia(at.params, opts, notes);
    if (t === null) { at.walkRules((r) => log.push({ selector: r.selector, notes, dropped: `@media ${at.params} not supported` })); at.remove(); return; }
    if (t === "") { at.walkRules((r) => { r.__notes = (r.__notes || []).concat(["tr:@media " + at.params + " → always"]); }); at.replaceWith(at.nodes); return; }
    if (notes.length) at.walkRules((r) => { r.__notes = (r.__notes || []).concat(notes); });
    at.params = t;
  });

  // rules
  const ctxBase = { initial, theme, themeValues, viaRules: [], align: [], rings: [], offsets: [], gridRules: [], gridCols: [], afterRules: [], filters: [], shadows: [], spanFull: [], viewportMin: [], scrollSets: new Set() };
  root.walkRules((rule) => {
    if (rule.__generated) return;
    if (rule.parent?.type === "atrule" && rule.parent.name === "keyframes") { translateDecls(rule, ctxBase, []); return; }
    const notes = rule.__notes ? [...rule.__notes] : [];
    const original = rule.selector;
    // :root, :host -> :root
    if (/:host/.test(rule.selector)) rule.selector = rule.selector.split(",").map((s) => s.trim()).filter((s) => !s.startsWith(":host")).join(", ") || ":root";

    // ::selection: Sciter styles selection with text-selection-* properties on the element itself
    if (/::selection/.test(rule.selector)) {
      rule.selector = rule.selector.split(",").map((s) => s.replace(/\s*\*?::selection/g, (m) => (m.trim().startsWith("*") ? " *" : ""))).join(", ");
      rule.walkDecls((d) => { if (d.prop === "color") d.prop = "text-selection-color"; else if (d.prop === "background-color") d.prop = "text-selection-background-color"; });
      notes.push("tr:::selection → text-selection-* properties");
    }

    const r = rewriteSelector(rule.selector, notes);
    if (!r.selector) { log.push({ selector: original, notes, dropped: r.why }); rule.remove(); return; }
    rule.selector = r.selector;

    if (rule.nodes.some((n) => n.type === "decl" && (/^grid-template-(columns|rows)$/.test(n.prop) || (n.prop === "grid-auto-flow" && /column/.test(n.value))))) ctxBase.gridCols.push(rule);
    // ring-offset-*: record before translation removes its --tw-* declarations
    rule.walkDecls("--tw-ring-offset-width", (d) => { if (d.parent === rule && /^[\d.]+px$/.test(d.value.trim())) ctxBase.offsets.push({ rule, parent: rule.parent, sel: rule.selector, original, px: parseFloat(d.value) }); });
    translateDecls(rule, ctxBase, notes);
    rule.walkDecls("box-shadow", (d) => {
      const m = /^(inset )?0 0 0 ([\d.]+)px (var\(--tw-ring-color[^)]*\)\)?|[^,]+)$/.exec(d.value.trim());
      if (m && /ring/.test(original)) ctxBase.rings.push({ rule, parent: rule.parent, sel: rule.selector, inset: !!m[1], px: parseFloat(m[2]), color: m[3], value: d.value });
      else if (!m && /(^|[:.\\])shadow-/.test(original) && !/inset|text-shadow/.test(original + d.value) && !/^(none|0 0 #0000)$/.test(d.value.trim())) ctxBase.shadows.push({ rule, parent: rule.parent, sel: rule.selector, value: d.value });
    });
    for (let i = notes.length - 1; i >= 0; i--) if (notes.indexOf(notes[i]) !== i) notes.splice(i, 1);

    // markers produced by declaration translation (direction-dependent flex alignment).
    // Each entry: axis (row|col), selector suffix (children), declarations. Row rules exclude .flex-col,
    // column rules require it; responsive direction classes (md:flex-col) are handled after the walk.
    const sels = splitTopLevel(rule.selector, ",");
    const entries = [];
    let basis = null;
    const E = (axis, suffix, decls) => entries.push({ axis, suffix, decls });
    rule.walkDecls(/^__/, (d) => {
      if (d.prop === "__between") { E("row", " > :not(:first-child)", [["margin-left", "*"]]); E("col", " > :not(:first-child)", [["margin-top", "*"]]); }
      if (d.prop === "__items") {
        // Sciter flex ignores align-items and stretches children; content-vertical-align on the container
        // plus vertical-align/min-height on the children gives real cross-axis alignment (engine-verified).
        const h = { top: "left", middle: "center", bottom: "right" }[d.value];
        const self = { top: "start", middle: "center", bottom: "end" }[d.value];
        E("row", "", [["content-vertical-align", d.value]]);
        E("row", ` > :not(.absolute):not(.fixed)${SELF_X}`, [["vertical-align", d.value]]);
        // inputs lose their vertical padding in a flex row unless min-height is max-content (engine-verified);
        // on other elements (grids) that rule would drop padding instead, so only form controls get it
        for (const ctl of ["input", "textarea", "select"]) E("row", ` > ${ctl}`, [["min-height", "max-content"]]);
        E("col", "", [["content-horizontal-align", h]]);
        E("col", ` > :not(.absolute):not(.fixed)${SELF_X}`, [["align-self", self]]);
      }
      if (d.prop === "__around") { E("row", " > *", [["margin-left", "*"], ["margin-right", "*"]]); E("col", " > *", [["margin-top", "*"], ["margin-bottom", "*"]]); }
      if (d.prop === "__evenly") {
        E("row", " > *", [["margin-left", "*"]]); E("row", " > :last-child", [["margin-right", "*"]]);
        E("col", " > *", [["margin-top", "*"]]); E("col", " > :last-child", [["margin-bottom", "*"]]);
      }
      if (d.prop === "__basis") basis = d.value; // follows the PARENT's direction (vertical carousel tracks)
      // __stretch: Sciter flex stretches children by default, so only undo an items-* that also matches
      // (shadcn merges `items-center` + `items-stretch`; the later one wins on the web). Initial values,
      // so children's own w-*/size-*/self-* still apply.
      if (d.prop === "__stretch") {
        E("row", "", [["content-vertical-align", "top"]]);
        E("row", ` > :not(.absolute):not(.fixed)${SELF_X}`, [["align-self", "stretch"]]);
        E("col", "", [["content-horizontal-align", "left"]]);
        E("col", ` > :not(.absolute):not(.fixed)${SELF_X}`, [["align-self", "stretch"]]);
      }
      d.remove();
    });
    rule.walkDecls("justify-content", (d) => {
      const map = { center: "middle", end: "bottom", start: "top" };
      if (map[d.value]) E("col", "", [["content-vertical-align", map[d.value]]]);
    });
    // grids (stacks and real grids) keep native alignment, so row rules skip .grid as well
    const extraBasis = basis === null ? [] : [
      { sel: sels.map((s) => `.flex-col > ${s.trim()}`), decls: [["height", basis]] },
      { sel: sels.map((s) => `:not(.flex-col) > ${s.trim()}`), decls: [["width", basis]] },
    ];
    const extra = [...extraBasis, ...entries.map((x) => ({ sel: sels.map((s) => onSubject(s, x.axis === "row" ? ":not(.flex-col):not(.grid)" : ".flex-col") + x.suffix), decls: x.decls }))];
    if (entries.length) ctxBase.align.push({ sels, media: rule.parent?.type === "atrule" ? rule.parent.params : null, entries, anchorParent: rule.parent });
    let anchor = rule;
    for (const x of extra) {
      const nr = postcss.rule({ selector: x.sel.join(", ") });
      nr.__generated = true;
      if (extraBasis[0] === x) nr.__colChild = true;
      x.decls.forEach(([p, v]) => nr.append(postcss.decl({ prop: p, value: v, important: !!opts.important })));
      anchor.after(nr); anchor = nr;
    }

    if (opts.important) rule.walkDecls((d) => { if (!d.prop.startsWith("--")) d.important = true; });
    if (!rule.nodes.length) {
      rule.remove();
      if (extra.length) { log.push({ selector: original, out: extra.map((x) => x.sel.join(", ")).join(" | "), notes }); return; }
      // pair-only utilities (col-span-full): their rules are emitted under the parents that make them meaningful
      if (notes.some((n) => /^tr:grid-(column|row) 1 \/ -1/.test(n))) { log.push({ selector: original, out: `.grid-cols-N > ${rule.selector}`, notes }); return; }
      log.push({ selector: original, notes, dropped: notes.find((n) => n.startsWith("drop:"))?.slice(5) || "nothing left after translation (composition-only utility)" });
      return;
    }
    log.push({ selector: original, out: rule.selector, notes });
  });

  for (const { rule, value } of ctxBase.viaRules) {
    if (!rule.parent) continue;
    const nr = postcss.rule({ selector: splitTopLevel(rule.selector, ",").map((x) => onSubject(x, '[class*="via-"]')).join(", ") });
    nr.append(postcss.decl({ prop: "background-image", value, important: !!opts.important }));
    rule.after(nr);
  }
  for (const [r, nr] of ctxBase.afterRules) if (r.parent) r.after(nr);
  fullViewportMinHeight(ctxBase, !!opts.important);
  centerAbsolute(root, !!opts.important);
  ringOffsets(ctxBase, !!opts.important, log);
  shadowRings(ctxBase, !!opts.important);
  filterPairs(ctxBase, !!opts.important);
  clampLines(root, ctxBase, !!opts.important);
  fullWidthInGrids(root, !!opts.important);
  overConstrainedInsets(root, !!opts.important);
  restoreGrids(ctxBase, !!opts.important);
  spanFull(ctxBase, !!opts.important);
  scrollbarSets(root, ctxBase);
  completeKeyframes(root, log);
  pseudoBackdrop(root);
  resetLiveVars(root);
  responsiveDirection(root, ctxBase.align, !!opts.important, new Set(ctxBase.gridRules));
  mergeDuplicates(root);

  inlineListTokens(root);

  // Classes that still use a viewport unit: correct, but each matched one makes every resize restyle the whole page.
  const viewport = new Set();
  root.walkDecls((d) => {
    if (d.prop.startsWith("--") || !/\d[sdl]?v(?:w|h|min|max)\b/.test(d.value) || d.parent.type !== "rule") return;
    viewport.add(d.parent.selector.split(",")[0].trim());
  });

  // remove empty at-rules
  root.walkAtRules((at) => { if (at.nodes && !at.nodes.length) at.remove(); });

  return { css: root.toString(), rules: log, theme, viewport: [...viewport] };
}
