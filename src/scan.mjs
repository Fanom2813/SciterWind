// Candidate scanner: pulls every token that could be a Tailwind class out of source files.
// Over-collecting is fine (Tailwind ignores tokens that are not classes); missing one is not.

import path from "node:path";

export const DEFAULT_CONTENT = ["**/*.{htm,html,js,mjs,jsx,ts,tsx,tis,md,svg}"];
const IGNORE = /(^|\/)(node_modules|\.git|\.codegraph|build|dist|\.sciterwind)(\/|$)|(^|\/)sciterwind(-jit)?\.js$|\.min\.js$|(^|\/)tw\.css$/;

// Split source text into class candidates. Whitespace always separates (Tailwind uses "_" for spaces);
// quotes, backticks, <>{};\ separate only outside [...] arbitrary values, so
// `[&_svg:not([class*='size-'])]:size-4` stays one token.
const HARD = new Set([" ", "\t", "\n", "\r", "\f"]);
const SOFT = new Set(['"', "'", "`", "<", ">", "{", "}", ";", "\\"]);

function* tokens(text) {
  let cur = "", depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (HARD.has(ch) || (depth === 0 && SOFT.has(ch))) { if (cur) yield cur; cur = ""; depth = 0; continue; }
    if (ch === "[") depth++;
    else if (ch === "]" && depth > 0) depth--;
    cur += ch;
    if (cur.length > 512) { cur = ""; depth = 0; }
  }
  if (cur) yield cur;
}

const count = (s, ch) => s.split(ch).length - 1;

/** Strip punctuation that wraps classes in code — `(foo)`, `foo,`, `=foo` — but keep balanced parens: `py-(--x)`. */
function trim(tok) {
  tok = tok.replace(/^[(=,]+(?=[^(]*$|[\w!-])/, (m) => (count(tok, ")") >= count(tok, "(") ? "" : m));
  for (;;) {
    const last = tok[tok.length - 1];
    if (last === ")" && count(tok, ")") > count(tok, "(")) tok = tok.slice(0, -1);
    else if (last === "," || last === "." || last === "=" || (last === ":" && !tok.endsWith("::"))) tok = tok.slice(0, -1);
    else break;
  }
  return tok;
}

export function extractCandidates(text, into = new Set()) {
  for (let raw of tokens(text)) {
    if (raw.length > 256) continue;
    const tok = trim(raw);
    if (!tok || !/[a-z]/.test(tok)) continue;
    into.add(tok);
    // className={cx("a", ok && "b")}, class:list={...}, attr="x"
    if (tok.includes("=") && !tok.includes("[")) for (const part of tok.split("=")) if (part && /[a-z]/.test(part)) into.add(trim(part));
  }
  return into;
}

/** Files under baseDir matching the glob patterns (Bun.Glob), skipping node_modules/.git/build/dist. */
export function listFiles(baseDir, patterns = DEFAULT_CONTENT, exclude = [], excludeGlobs = []) {
  const files = new Set();
  const ex = exclude.map((e) => path.resolve(baseDir, e));
  const exGlobs = excludeGlobs.map((g) => new Bun.Glob(g));
  for (const pattern of patterns) {
    for (const rel of new Bun.Glob(pattern).scanSync({ cwd: baseDir, onlyFiles: true, dot: false })) {
      if (IGNORE.test(rel) || exGlobs.some((g) => g.match(rel))) continue;
      const abs = path.resolve(baseDir, rel);
      if (!ex.some((e) => abs === e || abs.startsWith(e + path.sep))) files.add(abs);
    }
  }
  return [...files];
}

export async function scanFiles(files) {
  const set = new Set();
  await Promise.all(files.map(async (f) => { try { extractCandidates(await Bun.file(f).text(), set); } catch {} }));
  return set;
}
