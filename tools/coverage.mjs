// Coverage: every Tailwind v4 class and variant -> SciterWind translation -> verified by the Sciter engine.
//
//   node tools/coverage.mjs            full run (all classes, engine verification)
//   node tools/coverage.mjs --no-engine   translation only (fast)
//   node tools/coverage.mjs --filter bg-   only classes starting with "bg-"
//
// Writes docs/coverage.json and docs/COVERAGE.md.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { __unstable__loadDesignSystem } from "tailwindcss";
import postcss from "postcss";
import { translate } from "../src/translate.mjs";
import { probeDeclarations, closeProbe } from "./engine-probe.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, "..");
const TW_DIR = path.dirname(require.resolve("tailwindcss/package.json"));
const args = process.argv.slice(2);
const noEngine = args.includes("--no-engine");
const filter = args.includes("--filter") ? args[args.indexOf("--filter") + 1] : null;

const variantsCss = fs.readFileSync(path.join(ROOT, "css/variants.css"), "utf8");
const ds = await __unstable__loadDesignSystem(`@import "tailwindcss/theme.css" layer(theme); @import "tailwindcss/utilities.css" layer(utilities); ${variantsCss}`, {
  base: ROOT,
  loadStylesheet: async (id, base) => { const p = path.join(TW_DIR, id.replace(/^tailwindcss\//, "")); return { path: p, base, content: fs.readFileSync(p, "utf8") }; },
});

// Theme variables (for the probe page and for the translator's nested-var decisions)
const themeVars = new Map();
for (const [name, entry] of ds.theme.entries()) themeVars.set(name, entry.value);
const rootCss = `:root{${[...themeVars].map(([k, v]) => `${k}:${v}`).join(";")}}`;
const themeTranslated = translate(rootCss).css;

// ------------------------------------------------------------------ candidates
let classes = ds.getClassList().map(([n]) => n);
if (filter) classes = classes.filter((c) => c.startsWith(filter));

// one probe per variant, applied to a utility it can affect
const variantSamples = [];
for (const v of ds.getVariants()) {
  const util = v.name === "placeholder" || v.name === "selection" ? "text-red-500" : "bg-red-500";
  const vals = v.values?.length ? [v.values[0]] : [];
  const make = (name) => `${name}:${util}`;
  if (v.name === "*" || v.name === "**") variantSamples.push({ variant: v.name, candidate: make(v.name) });
  else if (vals.length && !["group", "peer", "not", "in", "has"].includes(v.name)) variantSamples.push({ variant: v.name, candidate: make(`${v.name}${v.hasDash ? "-" : ""}${vals[0]}`) });
  else if (v.isArbitrary) {
    const arb = { has: "has-[.x]", not: "not-[.x]", group: "group-[.x]", peer: "peer-[.x]", in: "in-[.x]", nth: "nth-[3n+1]", "nth-last": "nth-last-[3n+1]",
      "nth-of-type": "nth-of-type-[3n+1]", "nth-last-of-type": "nth-last-of-type-[3n+1]", supports: "supports-[display:grid]", min: "min-[712px]", max: "max-[712px]",
      data: "data-[state=open]", aria: "aria-[sort=ascending]", "@min": "@min-[400px]", "@max": "@max-[400px]", "@": "@md" }[v.name];
    if (arb) variantSamples.push({ variant: v.name, candidate: make(arb) });
    else variantSamples.push({ variant: v.name, candidate: make(v.name) });
  } else variantSamples.push({ variant: v.name, candidate: make(v.name) });
  // compound: group-*/peer-*/not-*/in-*/has-* with a state
  if (["group", "peer", "not", "in", "has"].includes(v.name)) variantSamples.push({ variant: `${v.name}-hover`, candidate: make(`${v.name}-hover`) });
}
// sanity: the group/peer with arbitrary samples are also worth having
const variantCandidates = variantSamples.map((s) => s.candidate);

// ------------------------------------------------------------------ translate each candidate
function familyOf(c) {
  let base = c.replace(/^-/, "");
  const roots = [...ds.utilities.keys()].sort((a, b) => b.length - a.length);
  for (const r of roots) if (base === r || base.startsWith(r + "-")) return r;
  return base.split("-")[0];
}

const entries = [];
const allCandidates = [...classes.map((c) => ({ kind: "class", candidate: c })), ...variantSamples.map((s) => ({ kind: "variant", candidate: s.candidate, variant: s.variant }))];
const raw = ds.candidatesToCss(allCandidates.map((x) => x.candidate));
allCandidates.forEach((x, i) => {
  const css = raw[i];
  if (!css) { entries.push({ ...x, status: "unknown", reasons: ["Tailwind produced no CSS"] }); return; }
  const out = translate(css, { themeVars });
  const decls = []; const selectors = [];
  postcss.parse(out.css).walkDecls((d) => { decls.push(`${d.prop}: ${d.value}`); if (!selectors.includes(d.parent.selector)) selectors.push(d.parent.selector); });
  const notes = [...new Set(out.rules.flatMap((r) => r.notes))];
  const dropped = out.rules.filter((r) => r.dropped).map((r) => r.dropped);
  entries.push({ ...x, family: x.kind === "class" ? familyOf(x.candidate) : x.variant, tw: css.trim(), sciter: out.css.trim(), decls, selectors,
    translations: notes.filter((n) => n.startsWith("tr:")).map((n) => n.slice(3)),
    drops: [...new Set([...notes.filter((n) => n.startsWith("drop:")).map((n) => n.slice(5)), ...dropped])] });
});

// ------------------------------------------------------------------ engine verification
let engine = {};
if (!noEngine) {
  const unique = [...new Set(entries.flatMap((e) => (e.decls || []).filter((d) => !d.startsWith("--"))))];
  console.error(`probing ${unique.length} unique declarations in Sciter...`);
  const t0 = Date.now();
  engine = probeDeclarations(unique, themeTranslated + `\n@keyframes spin{to{transform:rotate(360deg)}} @keyframes ping{75%,100%{transform:scale(2);opacity:0}} @keyframes pulse{50%{opacity:.5}} @keyframes bounce{0%,100%{transform:translateY(-25%)}50%{transform:none}}`);
  closeProbe();
  console.error(`engine probe done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

// Declarations whose effect cannot be observed by the probe but are known good (engine tests in docs/engine-findings.md)
// filter and backdrop-filter render (pixel-verified, docs/ENGINE-FINDINGS.md round 11) but are not readable in usedStyleProperties.
const UNOBSERVABLE = /^(grid-auto-columns|transition|transition-[\w-]+|animation[\w-]*|content|cursor|pointer-events|z-index|grid-column[\w-]*|grid-row[\w-]*|grid-area|justify-self|align-self|place-self|flex-shrink|outline-offset|text-selection-[\w-]+|list-style-position|vertical-align|visibility|overflow-[xy]|border-collapse|caption-side|empty-cells|text-indent|tab-size|white-space|word-break|word-wrap|text-overflow|font-style|font-variant|text-transform|letter-spacing|text-decoration-style|text-decoration-thickness|text-decoration-color|transform-origin|list-style-type|list-style-image|clear|float|overscroll-behavior[\w-]*|break-\w+|background-attachment|background-origin|background-blend-mode|filter|backdrop-filter):/;

// height: width(56.25%) (aspect-*) renders (pixel-verified, round 11) but reads back empty.
const UNOBSERVABLE_VALUE = /:\s*(?:.*[\s(,])?(width|height)\(/;
// Values equal to the engine default cannot change usedStyleProperties.
const DEFAULT_VALUE = /^[\w-]+:\s*(inherit|initial|unset|revert|none|auto|normal)$|^(max-width|max-height):\s*none$/;
for (const e of entries) {
  if (!e.decls) continue;
  const props = e.decls.filter((d) => !d.startsWith("--"));
  const ignored = noEngine ? [] : props.filter((d) => engine[d] && engine[d].length === 0 && !UNOBSERVABLE.test(d) && !UNOBSERVABLE_VALUE.test(d) && !DEFAULT_VALUE.test(d));
  e.engineIgnored = ignored;
  const effective = props.length - ignored.length + e.decls.filter((d) => d.startsWith("--")).length;
  // pair-only utilities (col-span-full → `.grid-cols-N > .col-span-full`) emit nothing on their own
  if (!e.decls.length && !e.drops.length && e.translations.some((t) => /^grid-(column|row) 1 \/ -1/.test(t))) e.status = "translated";
  else if (!e.decls.length || effective === 0) e.status = "unsupported";
  else if (e.drops.length || ignored.length) e.status = "partial";
  else if (e.translations.length) e.status = "translated";
  else e.status = "native";
  if (e.status === "unsupported" && !e.drops.length && ignored.length) e.drops = ignored.map((d) => `engine ignores \`${d}\``);
}

// ------------------------------------------------------------------ report
fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs/coverage.json"), JSON.stringify({ tailwind: require("tailwindcss/package.json").version, generated: new Date().toISOString(), engineVerified: !noEngine, entries }, null, 0));

const S = ["native", "translated", "partial", "unsupported", "unknown"];
const ICON = { native: "✅", translated: "🔁", partial: "⚠️", unsupported: "❌", unknown: "❔" };
const count = (list) => Object.fromEntries(S.map((s) => [s, list.filter((e) => e.status === s).length]));
const classEntries = entries.filter((e) => e.kind === "class");
const varEntries = entries.filter((e) => e.kind === "variant");
const tot = count(classEntries);
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) : "0") + "%";

let md = `# SciterWind coverage\n\nGenerated by \`node tools/coverage.mjs\` against Tailwind CSS v${require("tailwindcss/package.json").version}` +
  `${noEngine ? " (translation only, engine verification skipped)" : ", every declaration verified in the Sciter engine"}.\n\n` +
  `| Status | Meaning | Classes | Share |\n|---|---|---:|---:|\n` +
  `| ✅ native | Tailwind's CSS works in Sciter as is | ${tot.native} | ${pct(tot.native, classEntries.length)} |\n` +
  `| 🔁 translated | rewritten to Sciter CSS, all of it applies | ${tot.translated} | ${pct(tot.translated, classEntries.length)} |\n` +
  `| ⚠️ partial | some declarations dropped or ignored | ${tot.partial} | ${pct(tot.partial, classEntries.length)} |\n` +
  `| ❌ unsupported | nothing usable in Sciter | ${tot.unsupported} | ${pct(tot.unsupported, classEntries.length)} |\n` +
  (tot.unknown ? `| ❔ unknown | Tailwind generated no CSS | ${tot.unknown} | ${pct(tot.unknown, classEntries.length)} |\n` : "") +
  `| **total** | | **${classEntries.length}** | |\n\n`;
{
  const nm = classEntries.filter((e) => !/^-?mask-/.test(e.candidate));
  const ok = nm.filter((e) => e.status === "native" || e.status === "translated").length;
  md += `Tailwind v4 ships ${classEntries.length - nm.length} \`mask-*\` classes (CSS masks do not exist in Sciter). ` +
    `Without them, **${ok} of ${nm.length} classes (${pct(ok, nm.length)}) work** natively or translated.\n\n` +
    `"Native" and "translated" mean every declaration the class produces was applied by the Sciter engine ` +
    `(\`@debug\` usedStyleProperties against an unstyled probe), or is a property the probe cannot observe but an engine ` +
    `geometry test covers (see docs/ENGINE-FINDINGS.md).\n\n`;
}

// variants
md += `## Variants (${varEntries.length} probes)\n\n| Variant | Status | Sciter output / reason |\n|---|---|---|\n`;
for (const e of varEntries) {
  const how = e.status === "unsupported" || e.status === "unknown" ? (e.drops || e.reasons || []).join("; ") : (e.selectors || []).join(" , ").replace(/\|/g, "\\|") + (e.translations?.length ? ` — ${e.translations.join("; ")}` : "");
  md += `| \`${e.variant}\` (\`${e.candidate}\`) | ${ICON[e.status]} ${e.status} | ${how.replace(/\n/g, " ").slice(0, 220)} |\n`;
}

// families
const fams = new Map();
for (const e of classEntries) { if (!fams.has(e.family)) fams.set(e.family, []); fams.get(e.family).push(e); }
const famRows = [...fams].sort((a, b) => a[0].localeCompare(b[0]));
md += `\n## Utilities by family\n\n| Family | Classes | ✅ | 🔁 | ⚠️ | ❌ | Notes |\n|---|---:|---:|---:|---:|---:|---|\n`;
for (const [fam, list] of famRows) {
  const c = count(list);
  const reasons = [...new Set(list.flatMap((e) => [...(e.drops || []), ...(e.engineIgnored || []).map((d) => `engine ignores \`${d.split(":")[0]}\``)]))].slice(0, 3);
  const trs = [...new Set(list.flatMap((e) => e.translations || []))].slice(0, 2);
  const note = [...reasons, ...trs.map((t) => `🔁 ${t}`)].join("; ").replace(/\|/g, "\\|");
  md += `| \`${fam}\` | ${list.length} | ${c.native} | ${c.translated} | ${c.partial} | ${c.unsupported} | ${note.slice(0, 260)} |\n`;
}

// unsupported detail
md += `\n## Unsupported and partial classes\n\nGrouped by reason; up to 12 example classes each.\n\n`;
const byReason = new Map();
for (const e of classEntries.filter((e) => e.status === "unsupported" || e.status === "partial")) {
  const rs = e.drops?.length ? e.drops : (e.engineIgnored || []).map((d) => `engine ignores \`${d.split(":")[0]}\``);
  for (const r of rs.length ? rs : ["unknown"]) { const k = `${e.status === "partial" ? "⚠️" : "❌"} ${r}`; if (!byReason.has(k)) byReason.set(k, []); byReason.get(k).push(e.candidate); }
}
for (const [r, list] of [...byReason].sort((a, b) => b[1].length - a[1].length)) md += `- **${r}** (${list.length}): ${list.slice(0, 12).map((c) => `\`${c}\``).join(", ")}${list.length > 12 ? ", …" : ""}\n`;

fs.writeFileSync(path.join(ROOT, "docs/COVERAGE.md"), md);
console.log(JSON.stringify({ classes: classEntries.length, ...tot, variants: count(varEntries) }));
