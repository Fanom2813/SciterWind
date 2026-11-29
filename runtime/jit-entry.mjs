// Entry for the in-Sciter runtime compiler bundle (built by `bun tools/build-runtime.mjs`).
//
// Sciter ignores stylesheets added after the document has loaded, so the runtime cannot inject CSS.
// compileInline() turns classes into per-class declarations the runtime applies as inline styles.
if (typeof globalThis.process === "undefined") globalThis.process = { env: {}, cwd: () => "/", platform: "sciter" };
import postcss from "postcss";
import { createCompiler } from "../src/compile.mjs";
export { createCompiler };

const unescapeCss = (s) => s.replace(/\\([0-9a-fA-F]{1,6}) ?/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");
const SIMPLE = /^\.((?:\\.|[^\s.#:[>+~,()])+)$/;           // .cls
const DARK = /^\.dark(?: |)\.((?:\\.|[^\s.#:[>+~,()])+)$/; // .dark .cls  or  .dark.cls

/**
 * @param {string[]} classes
 * @param {string} inputCss the runtime's Tailwind input (theme + utilities + variants, user tokens)
 * @returns {{rules: Array<{cls: string, dark: boolean, media: null | {op: string, px: number}, decls: Array<[string, string]>}>, skipped: string[]}}
 */
export async function compileInline(classes, inputCss) {
  const compiler = await createCompiler(inputCss);
  const { css } = compiler.build(classes);
  const rules = [];
  const handled = new Set();
  postcss.parse(css).walkRules((rule) => {
    if (rule.parent.type === "rule") return;
    let media = null;
    if (rule.parent.type === "atrule") {
      if (rule.parent.name !== "media") return;
      const m = /^\(width\s*(>=|<=|<|>|==)\s*([\d.]+)px\)$/.exec(rule.parent.params.trim());
      if (!m) return; // other media (orientation, system-ambience...) are not evaluated at runtime
      media = { op: m[1], px: +m[2] };
    }
    for (const sel of rule.selector.split(/\s*,\s*/)) {
      let m, dark = false;
      if ((m = SIMPLE.exec(sel))) dark = false;
      else if ((m = DARK.exec(sel))) dark = true;
      else continue;
      const decls = [];
      rule.walkDecls((d) => decls.push([d.prop, d.value]));
      const cls = unescapeCss(m[1]);
      rules.push({ cls, dark, media, decls });
      handled.add(cls);
    }
  });
  return { rules, skipped: classes.filter((c) => !handled.has(c)) };
}
