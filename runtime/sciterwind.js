// SciterWind runtime for Sciter pages (optional).
//
//   <script type="module">
//     import * as tw from "sciterwind.js";
//     tw.followSystemTheme();      // themes
//     tw.live();                   // dev: reload the page when tw.css is rebuilt
//     tw.startRuntime();           // style classes created at runtime (inline styles; recorded for the next build)
//   </script>
//
// Nothing here is required for utilities, variants or breakpoints: those are plain CSS in tw.css.

const root = () => document.documentElement;
const here = (file) => new URL(file, import.meta.url).href;

// ------------------------------------------------------------------------------------------------
// Themes

/** Turn dark mode on/off (adds/removes `.dark` on <html>; SciterWind's `dark:` variant is class based).
 *  The window's material tone follows. */
export function setDark(on) {
  root().classList.toggle("dark", !!on);
  try { Window.this.ambience = on ? "dark" : "light"; } catch (e) {}
}

/** Is dark mode on? */
export function isDark() { return root().classList.contains("dark"); }

/** The OS theme as Sciter reports it: "dark" | "light". */
export function systemTheme() { return Window.this.mediaVars()["system-ambience"] === "dark" ? "dark" : "light"; }

/** Keep `.dark` in sync with the OS theme. Returns a function that stops following. */
export function followSystemTheme() {
  // Only a change of the OS theme counts: setDark() itself fires "mediachange", and focusing the window
  // must not undo a manual choice.
  let os = systemTheme();
  setDark(os === "dark");
  const apply = () => { const now = systemTheme(); if (now !== os) { os = now; setDark(now === "dark"); } };
  Window.this.on("mediachange", apply);
  Window.this.on("activate", apply);
  return () => Window.this.off(apply);
}

/** Switch named theme: removes any `theme-*` class on <html> and adds `theme-<name>` (null clears). */
export function setTheme(name) {
  const el = root();
  for (const c of [...el.classList]) if (c.startsWith("theme-")) el.classList.remove(c);
  if (name) el.classList.add(`theme-${name}`);
}

/** Override design tokens live: setTokens({ "color-primary": "#a855f7", spacing: "5px" }). */
export function setTokens(tokens) {
  const vars = {};
  for (const [k, v] of Object.entries(tokens)) vars[k.replace(/^--/, "")] = v;
  document.style.variables(vars);
}

/** Read a design token's current value: token("color-primary"). */
export function token(name) { return document.style.variables()[name.replace(/^--/, "")]; }

// ------------------------------------------------------------------------------------------------
// Live reload (development)

/**
 * Reload the page whenever the generated stylesheet changes (pair with `sciterwind dev` or
 * `sciterwind build --watch`). Sciter keeps the rules of a detached stylesheet applied, so a full
 * reload is the reliable way to pick up new CSS; it takes a few milliseconds for a local page.
 * Uses sys.fs.watch when the host allows file I/O (scapp, SciterAgent), otherwise polls.
 * Active only while `sciterwind dev` runs (marker file .sciterwind/dev.json), so it can stay in the page.
 * @param {{href?: string, interval?: number, force?: boolean, sources?: boolean}} [opts]
 *   href: stylesheet to watch (default: the first <link> ending in tw.css); sources: also reload on
 *   .htm/.js/.css edits next to the page (needs @sys)
 */
export async function live({ href, interval = 400, force = false, sources = true } = {}) {
  // Only while `sciterwind dev` runs (it writes .sciterwind/dev.json next to the project); a no-op in production.
  if (!force) {
    try { const r = await fetch(new URL(".sciterwind/dev.json", location.href).href); if (!r.ok && r.status) return { mode: "off" }; await r.text(); }
    catch (e) { return { mode: "off" }; }
  }
  const link = href ? null : [...document.querySelectorAll("link[rel=stylesheet]")].find((l) => /(^|\/)tw\.css(\?|$)/.test(l.getAttribute("href") || ""));
  const url = new URL(href || link?.getAttribute("href") || "tw.css", location.href).href;
  // Never reload from inside a timer callback: the document would be destroyed while the engine is still
  // processing that timer (crash in on_element_timer). Close watchers, then post the reload.
  let reloading = false, watcher = null;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    try { watcher?.close(); } catch (e) {}
    document.post(() => Window.this.load(location.href));
  };
  try {
    const sys = await import("@sys");
    if (sys.fs && sys.fs.watch && url.startsWith("file://")) {
      const file = decodeURIComponent(url.replace(/^file:\/\//, "").replace(/[?#].*$/, ""));
      // Merely reading a watched file raises an event on macOS (startRuntime reads tw.css, so does every
      // page load): reload only if it was written since this page started watching.
      const since = Date.now() / 1000;
      // (synchronous stat: nothing may still be pending when a reload replaces the document)
      const changed = (path, then) => { let t = Infinity; try { t = +sys.fs.sync.stat(path).st_mtime; } catch (e) {} if (t >= since) then(); };
      watcher = sys.fs.watch(file, () => changed(file, reload));
      if (sources) {
        // Source edits (markup, scripts, other CSS) reload too, a moment later so the rebuild of tw.css lands first.
        const dir = file.replace(/[^/]*$/, "");
        const srcWatcher = sys.fs.watch(dir, (p) => {
          if (/(^|\/)\.sciterwind\/|(^|\/)tw\.css$|\.(png|jpg|gif|svg|ttf|otf|woff2?)$/.test(p) || !/\.(htm|html|js|mjs|jsx|css|json)$/.test(p)) return;
          changed(dir + p, () => setTimeout(() => reload(), 150)); // reload() posts the load; it never runs inside this timer
        });
        // --split: a screen's CSS can change while tw.css stays the same
        let setWatcher = null;
        // (only if it exists: stat returns null, not an error, and closing a watcher on a missing folder takes the engine down)
        try { if (sys.fs.sync.stat(dir + "tw")) setWatcher = sys.fs.watch(dir + "tw/", (p) => { if (/\.css$/.test(p)) changed(dir + "tw/" + p, () => setTimeout(() => reload(), 150)); }); } catch (e) {}
        const prevClose = watcher;
        watcher = { close() { try { prevClose.close(); } catch (e) {} try { srcWatcher.close(); } catch (e) {} try { setWatcher?.close(); } catch (e) {} } };
      }
      document.on("beforeunload", () => { try { watcher.close(); } catch (e) {} });
      return { mode: "watch", file };
    }
  } catch (e) { /* no @sys in this host: poll */ }
  let last = null;
  const poll = async () => {
    try { const t = await (await fetch(url)).text(); if (last !== null && t !== last) return reload(); last = t; } catch (e) {}
    setTimeout(poll, interval);
  };
  poll();
  return { mode: "poll", url };
}

// ------------------------------------------------------------------------------------------------
// Runtime classes

let runtime = null;

/** Adds to `set` the class names the loaded stylesheets already define: tw.css and, with --split, the
 *  style sets attached so far. `read` remembers files, so calling again only reads new screens. */
async function staticClasses(set, read) {
  const unescape = (s) => s.replace(/\\([0-9a-fA-F]{1,6}) ?/g, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");
  const files = [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => [l.getAttribute("href"), true])
    .concat([...document.querySelectorAll("[styleset]")].map((el) => [el.getAttribute("styleset").replace(/#[^#]*$/, ""), false]));
  for (const [href, isLink] of files) {
    if (!href || read.has(href)) continue;
    read.add(href);
    try {
      const text = await (await fetch(new URL(href, location.href).href)).text();
      if (isLink && !/Generated by SciterWind/.test(text)) continue;
      for (const m of text.matchAll(/\.((?:\\.|[^\s.#:[>+~,(){}])+)/g)) set.add(unescape(m[1]));
    } catch (e) {}
  }
  return set;
}

/**
 * Style classes that appear at runtime (built in JS, loaded data, user input) and are not in tw.css.
 *
 * Sciter ignores stylesheets added after load, so these classes are compiled in the app (bundled
 * Tailwind v4 + SciterWind, sciterwind-jit.js) and applied as **inline styles**. Supported at runtime:
 * plain utilities, `dark:` and width breakpoints (`md:`, `max-lg:`, `min-[712px]:`). State variants
 * (`hover:`, `focus:`, `group-*`...) and child selectors (`space-x-*`, `items-*`) need tw.css; in dev,
 * `record: true` writes the classes to .sciterwind/runtime-classes.txt so the next build includes them.
 *
 * @param {{theme?: string, themeUrl?: string, interval?: number, record?: boolean}} [opts]
 * @returns {Promise<{refresh: () => Promise<number>, stop: () => void, dynamic: Map}>}
 */
export async function startRuntime({ theme, themeUrl, interval = 300, record = true } = {}) {
  if (runtime) return runtime;
  const t0 = Date.now();
  const covered = new Set(), sheets = new Set();
  const [{ compileInline }] = await Promise.all([import(here("sciterwind-jit.js")), staticClasses(covered, sheets)]);
  let userCss = theme || "";
  if (!userCss && themeUrl) userCss = await (await fetch(new URL(themeUrl, location.href).href)).text();
  const input = `@import "tailwindcss/theme.css" layer(theme);\n@import "tailwindcss/utilities.css" layer(utilities);\n@import "sciterwind/variants.css";\n` +
    userCss.replace(/@import\s+["']sciterwind["'];?/g, "");

  const seen = new Set(covered);          // classes already handled (static or compiled)
  const dynamic = new Map();              // class -> [{dark, media, decls}]
  const applied = new WeakMap();          // element -> Set of props we set
  const recorded = new Set();
  const winW = () => document.documentElement.getBoundingClientRect().width;
  const mediaOk = (m, w) => !m || (m.op === ">=" ? w >= m.px : m.op === "<" ? w < m.px : m.op === "<=" ? w <= m.px : m.op === ">" ? w > m.px : w === m.px);

  function applyTo(el, w) {
    const cls = (el.getAttribute("class") || "").split(/\s+/).filter((c) => dynamic.has(c));
    const want = {};
    if (cls.length) {
      const dark = !!el.closest(".dark");
      // base first, then breakpoints in ascending order, then dark (Tailwind's output order)
      const entries = cls.flatMap((c) => dynamic.get(c)).filter((r) => mediaOk(r.media, w) && (!r.dark || dark));
      entries.sort((a, b) => (a.media ? 1 : 0) - (b.media ? 1 : 0) || (a.media?.px || 0) - (b.media?.px || 0) || (a.dark ? 1 : 0) - (b.dark ? 1 : 0));
      // runtime classes come from the live DOM, which may hold app data: never set script-binding properties
      // (also dropped by the translator) and never fetch url() resources from a class seen only at runtime
      for (const r of entries) for (const [p, v] of r.decls) if (!/^(aspect|prototype|behavior)$/i.test(p) && !/url\(/i.test(v)) want[p] = v;
    }
    const before = applied.get(el) || new Set();
    if (!cls.length && !before.size) return;
    const vars = {}, props = {};
    for (const [p, v] of Object.entries(want)) (p.startsWith("--") ? vars : props)[p.startsWith("--") ? p.slice(2) : p] = v;
    for (const p of before) if (!(p in want)) { if (p.startsWith("--")) vars[p.slice(2)] = null; else el.style.removeProperty(p); }
    if (Object.keys(props).length) el.style.set(props);
    if (Object.keys(vars).length) { try { el.style.variables(vars); } catch (e) {} }
    applied.set(el, new Set(Object.keys(want)));
  }

  async function refresh() {
    await staticClasses(covered, sheets); // a screen loaded since last time brings its own classes
    covered.forEach((c) => seen.add(c));
    const fresh = new Set();
    const els = [...document.querySelectorAll("[class]")];
    for (const el of els) for (const c of (el.getAttribute("class") || "").split(/\s+/)) if (c && !seen.has(c)) fresh.add(c);
    if (fresh.size) {
      fresh.forEach((c) => seen.add(c));
      const { rules } = await compileInline([...fresh], input);
      for (const r of rules) { if (!dynamic.has(r.cls)) dynamic.set(r.cls, []); dynamic.get(r.cls).push(r); }
      if (record) recordClasses(rules.map((r) => r.cls).concat([...fresh].filter((c) => /[:[\-]/.test(c))));
    }
    if (dynamic.size) { const w = winW(); for (const el of els) applyTo(el, w); }
    return fresh.size;
  }

  async function recordClasses(list) {
    const add = list.filter((c) => !recorded.has(c) && !covered.has(c));
    if (!add.length) return;
    add.forEach((c) => recorded.add(c));
    try {
      const sys = await import("@sys"); const sctr = await import("@sciter");
      if (!sys.fs || !location.href.startsWith("file://")) return;
      const dir = decodeURIComponent(location.href.replace(/^file:\/\//, "").replace(/[^/]*$/, "")) + ".sciterwind/";
      try { await sys.fs.mkdir(dir); } catch (e) {}
      let prev = "";
      try { prev = sctr.decode(await sys.fs.readFile(dir + "runtime-classes.txt")); } catch (e) {}
      const all = new Set(prev.split(/\s+/).filter(Boolean)); add.forEach((c) => all.add(c));
      const f = await sys.fs.open(dir + "runtime-classes.txt", "w"); await f.write(sctr.encode([...all].sort().join("\n") + "\n")); await f.close();
    } catch (e) { /* no file access in this host */ }
  }

  let pending = null;
  const schedule = () => pending || (pending = refresh().finally(() => { pending = null; }));
  await refresh();
  const onChange = () => schedule();
  const onResize = () => { if (dynamic.size) { const w = winW(); for (const el of document.querySelectorAll("[class]")) applyTo(el, w); } };
  document.on("contentchange", onChange);
  Window.this.on("size", onResize);
  const timer = setInterval(schedule, interval); // classList changes do not fire contentchange
  runtime = { dynamic, refresh: schedule, startupMs: Date.now() - t0, stop() { clearInterval(timer); document.off(onChange); Window.this.off(onResize); runtime = null; } };
  return runtime;
}
