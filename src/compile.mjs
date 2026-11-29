// SciterWind compile step: Tailwind v4 generates CSS for exactly the candidates found, then the
// translator turns it into Sciter CSS.
//
// All stylesheets SciterWind needs are imported as text so `bun build --compile` embeds them:
// the standalone executable works without node_modules.

import path from "node:path";
import { compile as twCompile } from "tailwindcss";
import twIndex from "tailwindcss/index.css" with { type: "text" };
import twTheme from "tailwindcss/theme.css" with { type: "text" };
import twPreflight from "tailwindcss/preflight.css" with { type: "text" };
import twUtilities from "tailwindcss/utilities.css" with { type: "text" };
import swPreflight from "../css/preflight.css" with { type: "text" };
import swVariants from "../css/variants.css" with { type: "text" };
import postcss from "postcss";
import { translate } from "./translate.mjs";

// What `@import "sciterwind";` expands to: Tailwind's theme and utilities, SciterWind's preflight
// (instead of Tailwind's, which assumes a browser) and Sciter-friendly variants.
export const SCITERWIND_ENTRY = `
@import "tailwindcss/theme.css" layer(theme);
@import "sciterwind/preflight.css";
@import "tailwindcss/utilities.css" layer(utilities);
@import "sciterwind/variants.css";
`;

const EMBEDDED = {
  sciterwind: SCITERWIND_ENTRY,
  "sciterwind/index.css": SCITERWIND_ENTRY,
  "sciterwind/preflight.css": swPreflight,
  "sciterwind/variants.css": swVariants,
  tailwindcss: twIndex,
  "tailwindcss/index.css": twIndex,
  "tailwindcss/theme.css": twTheme,
  "tailwindcss/preflight.css": twPreflight,
  "tailwindcss/utilities.css": twUtilities,
};

async function loadStylesheet(id, base) {
  if (id in EMBEDDED) return { path: id, base, content: EMBEDDED[id] };
  const file = path.resolve(base, id);
  return { path: file, base: path.dirname(file), content: await Bun.file(file).text() };
}

async function loadModule(id, base) {
  const file = path.resolve(base, id);
  return { path: file, base: path.dirname(file), module: (await import(file)).default };
}

/**
 * Create a compiler for an input stylesheet (the user's CSS: `@import "sciterwind"; @theme {...}`).
 * Returns { build(candidates) -> {css, rules}, raw(candidates) -> tailwind css }.
 * Note: Tailwind's compiler accumulates candidates across build() calls.
 */
export async function createCompiler(inputCss = `@import "sciterwind";`, { base = process.cwd(), important = false } = {}) {
  const make = () => twCompile(inputCss, { base, loadStylesheet, loadModule });
  const compiler = await make();
  const parses = (css) => { try { postcss.parse(css); return true; } catch { return false; } };
  // A junk token from a scanned file can make Tailwind emit CSS that cannot be parsed. Find the offending
  // candidates by bisection (fresh compilers: Tailwind's build() is cumulative) and leave them out.
  async function findBad(list) {
    if (!list.length) return [];
    if (parses((await make()).build(list))) return [];
    if (list.length === 1) return list;
    const mid = list.length >> 1;
    return [...(await findBad(list.slice(0, mid))), ...(await findBad(list.slice(mid)))];
  }
  return {
    raw: (candidates) => compiler.build([...candidates]),
    build(candidates) {
      return translate(compiler.build([...candidates]), { important });
    },
    /** Like build(), but survives candidates that produce invalid CSS: returns them in `rejected`. */
    async buildSafe(candidates) {
      const list = [...candidates];
      const css = compiler.build(list);
      if (parses(css)) return { ...translate(css, { important }), rejected: [] };
      const rejected = await findBad(list);
      const bad = new Set(rejected);
      const fresh = await make();
      return { ...translate(fresh.build(list.filter((c) => !bad.has(c))), { important }), rejected };
    },
  };
}
