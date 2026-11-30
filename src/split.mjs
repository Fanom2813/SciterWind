// Per-screen CSS (`build --split main.js`). Sciter re-matches every loaded rule on restyle and ignores
// <style>/<link> added later, but it does load style sets on demand. So:
//   tw.css            theme variables, fonts, keyframes (global)
//   tw/app.css        `@set app` for everything the entry imports statically (goes on <body>)
//   tw/<screen>.css   `@set <screen>` for each lazily loaded module: only what app.css does not already give it
//   tw/screen.js      loadScreen() / <Screen/>, which attach the right file
// A screen is whatever is loaded with import(), loadScreen() or <Screen src>: nothing to list by hand.

import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { createCompiler } from "./compile.mjs";
import { scanFiles } from "./scan.mjs";
import { dedupe } from "./dedupe.mjs";
import screenRuntime from "../runtime/screen.js" with { type: "text" };

const STATIC = /(?:^|[\n;}])\s*(?:import|export)\s+(?:[\w*{}\s,$]+?\s+from\s+)?["'](\.{1,2}\/[^"']+)["']/g;
const LAZY = /\b(?:import|loadScreen)\s*\(\s*((?:__DIR__\s*\+\s*)?(?:["'`])[^)\n]*)/g;
const SCREEN_SRC = /<Screen\b[^>]*?\bsrc=\{?\s*((?:__DIR__\s*\+\s*)?["'`][^}\n>]*)/g;
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");

/** Files named by a lazy-load argument. `"./pages/" + name + ".js"` and `./pages/${name}.js` mean every match. */
function lazyTargets(arg, from) {
  const parts = [...arg.replace(/^__DIR__\s*\+\s*/, "").matchAll(/(["'`])((?:(?!\1).)*)\1/g)].map((m) => m[2]);
  if (!parts.length) return [];
  const concatenated = /["'`]\s*\+/.test(arg);
  let spec = concatenated ? parts[0] + "*" + (parts.length > 1 ? parts.at(-1) : "") : parts[0].replace(/\$\{[^}]*\}/g, "*");
  if (/^__DIR__/.test(arg) && !spec.startsWith(".")) spec = "./" + spec;
  if (!spec.startsWith(".")) return [];
  const full = path.resolve(path.dirname(from), spec);
  if (!spec.includes("*")) return fs.existsSync(full) ? [full] : [];
  const cut = full.slice(0, full.indexOf("*")), base = cut.slice(0, cut.lastIndexOf("/") + 1);
  if (!fs.existsSync(base)) return [];
  return [...new Bun.Glob(full.slice(base.length)).scanSync({ cwd: base })].map((f) => path.join(base, f)).filter((f) => f !== from);
}

/** The module graph: for each root (entry + every lazy target) the files it imports statically. */
export function discover(entry) {
  const cache = new Map();
  const parse = (file) => {
    if (!cache.has(file)) {
      const src = stripComments(fs.readFileSync(file, "utf8"));
      const statics = [...src.matchAll(STATIC)].map((m) => path.resolve(path.dirname(file), m[1])).filter((f) => fs.existsSync(f));
      cache.set(file, { statics, lazy: [...src.matchAll(LAZY), ...src.matchAll(SCREEN_SRC)].flatMap((m) => lazyTargets(m[1], file)) });
    }
    return cache.get(file);
  };
  const roots = new Map(), queue = [path.resolve(entry)];
  roots.loads = new Map(); // root -> the screens its files load
  while (queue.length) {
    const root = queue.shift();
    if (roots.has(root)) continue;
    const files = new Set(), walk = (f) => {
      if (files.has(f) || !/\.(m?js|jsx)$/.test(f)) return;
      files.add(f);
      const m = parse(f);
      m.statics.forEach(walk);
      queue.push(...m.lazy);
    };
    walk(root);
    roots.set(root, [...files]);
    roots.loads.set(root, new Set([...files].flatMap((f) => parse(f).lazy)));
  }
  return roots;
}

export const slug = (root, file) => path.relative(root, file).replace(/\.(m?js|jsx)$/, "").replace(/[^\w-]+/g, "-");

const GLOBAL_SELECTOR = /^(:root|html|body|\.dark)(\.[\w-]+)?$/;

/** Start of the subject (last compound) of a selector. */
function subjectStart(s) {
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { i++; continue; }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (!depth && " >+~".includes(c)) start = i + 1;
  }
  return start;
}

// Inside a set, `A *`, `A > :not(x)` or `A [data-x]` also match the set's host, which has no such ancestor
// (engine-verified: it recoloured a whole page). Exclude the host from subjects without a class or tag.
export function excludeHost(selector) {
  const at = subjectStart(selector), subject = selector.slice(at);
  if (!at || !/^[*:[]/.test(subject) || /^::/.test(subject)) return selector;
  return selector.slice(0, at) + (subject.startsWith("*") ? ":not(:root)" + subject.slice(1) : ":not(:root)" + subject);
}

/** Translated CSS → { global, set }: theme variables and at-rules stay global, style rules go in the set. */
export function toSet(css, name) {
  const globals = [], scoped = [];
  const place = (node, g, s) => {
    if (node.type === "comment") return;
    if (node.type === "atrule") {
      if (node.name !== "media") return void g.push(node.toString());
      const inner = [[], []];
      node.each((n) => place(n, ...inner));
      inner.forEach((list, i) => list.length && (i ? s : g).push(`@media ${node.params} {\n${list.join("\n")}\n}`));
      return;
    }
    if (node.selectors.every((x) => GLOBAL_SELECTOR.test(x.trim()))) return void g.push(node.toString());
    node.selectors = node.selectors.map(excludeHost);
    s.push(node.toString());
  };
  postcss.parse(css).each((n) => place(n, globals, scoped));
  return { global: globals, set: `@set ${name} {\n${scoped.join("\n")}\n}\n` };
}

/** Build tw.css + tw/*.css for the graph under `entry`. `extra` are candidates every file needs. */
export async function buildSplit({ cwd, entry, output, inputCss, base, important, extra = [], exclude = [] }) {
  const entryFile = path.resolve(cwd, entry), roots = discover(entryFile);
  const dir = path.join(path.dirname(output), "tw"), root = path.dirname(dir);
  fs.mkdirSync(dir, { recursive: true });
  const skip = exclude.map((g) => new Bun.Glob(g));
  const built = new Map(); // root file -> its complete set
  const all = new Set(), screens = [], unsupported = new Map(), written = new Set(["screen.js"]);
  const write = (file, text) => { if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) fs.writeFileSync(file, text); };
  for (const [file, files] of roots) {
    const name = file === entryFile ? "app" : slug(root, file);
    const candidates = await scanFiles(files.filter((f) => !skip.some((g) => g.match(path.relative(cwd, f)))));
    for (const c of extra) candidates.add(c);
    for (const c of candidates) all.add(c);
    // a fresh compiler each time: Tailwind's build() accumulates candidates
    const compiler = await createCompiler(inputCss, { base, important });
    const { css, rules } = await compiler.buildSafe(candidates);
    for (const r of rules) if (r.dropped && /^\./.test(r.selector || "")) unsupported.set(r.selector, r.dropped);
    // set names are document-wide: two files declaring the same name would share one set
    built.set(file, { name, files: files.length, full: toSet(css, name).set });
  }

  // app.css sits on <body>, so a screen only needs what that does not already give it. A screen loaded by
  // another screen has that one's set in between, so hosts are finished before what they load.
  const shell = built.get(entryFile).full, done = new Map();
  const hostsOf = (file, seen = new Set()) => {
    for (const [host, loads] of roots.loads) if (host !== entryFile && host !== file && !seen.has(host) && loads.has(file)) { seen.add(host); hostsOf(host, seen); }
    return seen;
  };
  const finish = (file, busy = new Set()) => {
    if (done.has(file)) return done.get(file);
    const { full } = built.get(file);
    busy.add(file);
    // screens that load each other: use the other one's full set, which is the cautious choice
    const between = [...hostsOf(file)].map((h) => (busy.has(h) ? built.get(h).full : finish(h, busy)));
    done.set(file, file === entryFile ? full : dedupe(full, shell, between));
    return done.get(file);
  };
  for (const [file, { name, files, full }] of built) {
    const set = finish(file);
    write(path.join(dir, `${name}.css`), set);
    written.add(`${name}.css`);
    screens.push({ name, files, bytes: set.length, shared: full.length - set.length });
  }
  for (const f of fs.readdirSync(dir)) if (f.endsWith(".css") && !written.has(f)) fs.rmSync(path.join(dir, f));
  write(path.join(dir, "screen.js"), screenRuntime);
  // The global part comes from ONE compile of every class. Joining each file's globals would reorder the
  // theme blocks, leaving `--x: var(--x)` last, which crashes Sciter.
  const whole = await (await createCompiler(inputCss, { base, important })).buildSafe(all);
  write(output, `/* Generated by SciterWind (split). Global part; styles are in tw/. */\n${toSet(whole.css, "app").global.join("\n")}\n`);
  return { screens, unsupported: [...unsupported], output };
}
