// Ask the real Sciter engine which CSS declarations it applies.
// Uses SciterAgent (open + eval) and @debug usedStyleProperties, compared against an unstyled probe.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const SA = process.env.SCITERAGENT || path.resolve(import.meta.dir, "../../SciterAgent/sciteragent");
const SESSION = process.env.SCITERAGENT_SESSION || "sciterwind-probe";
const TMP = process.env.SCITERWIND_TMP || fs.mkdtempSync(path.join(os.tmpdir(), "sciterwind-"));

export function sciteragent(...args) {
  const p = Bun.spawnSync([SA, "--session", SESSION, ...args], { stdout: "pipe", stderr: "pipe" });
  const out = p.stdout.toString();
  try { return JSON.parse(out); } catch { throw new Error(`sciteragent ${args[0]} failed: ${out || p.stderr.toString()}`); }
}
const sa = sciteragent;

/** Open an existing page file (relative links keep working). */
export function openPage(file) { return sa("open", path.resolve(file), "--no-check"); }

const PAGE_SCRIPT = String.raw`
globalThis.__probe = async function (decls, containers) {
  const debug = await import("@debug");
  const tick = (ms) => new Promise((r) => setTimeout(r, ms));
  const used = (e) => { try { return debug.getStyleRulesOfElement(e).usedStyleProperties || {}; } catch (x) { return {}; } };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const out = {};
  for (let start = 0; start < decls.length; start += 250) {
    const chunk = decls.slice(start, start + 250);
    const html = containers.map((layout) =>
      '<pb-host style="' + layout + ';width:40px;height:40px;overflow:hidden;position:absolute;left:-20000px;top:0"><pb-item style="display:block">x</pb-item>' +
      chunk.map((d) => '<pb-item style="display:block;' + esc(d) + '">x</pb-item>').join("") + "</pb-host>").join("");
    document.body.insertAdjacentHTML("beforeend", html);
    await tick(20);
    const hosts = [...document.body.querySelectorAll("pb-host")];
    const lists = hosts.map((h) => [...h.children]);
    const bases = lists.map((els) => used(els[0]));
    chunk.forEach((d, i) => {
      const changed = [];
      lists.forEach((els, c) => { const u = used(els[i + 1]); for (const k of Object.keys(u)) if (!same(u[k], bases[c][k]) && !changed.includes(k)) changed.push(k); });
      if (!changed.length) {
        const k = d.indexOf(":"), prop = d.slice(0, k).trim(), value = d.slice(k + 1).trim();
        const probe = lists[0][0];
        try { probe.style.setProperty(prop, value); const v = probe.style.getPropertyValue(prop); if (v) changed.push(prop + "(readback)"); probe.style.removeProperty(prop); } catch (x) {}
      }
      out[d] = changed;
    });
    hosts.forEach((h) => h.remove());
  }
  return JSON.stringify(out);
};`;

/** decls: ["color: red", ...]; rootCss: CSS with :root variables the declarations may reference. Returns {decl: [changedProps]} */
export function probeDeclarations(decls, rootCss = "") {
  const file = path.join(TMP, "engine-probe.htm");
  fs.writeFileSync(file, `<html><head><style>html{font-size:16px} body{margin:0}</style><style>${rootCss}</style></head><body><script>${PAGE_SCRIPT}</script></body></html>`);
  const opened = sa("open", file, "--no-check");
  if (opened.ok === false) throw new Error(JSON.stringify(opened));
  const results = {};
  const containers = ["flow:horizontal", "display:flex", "display:grid;grid-template-columns:20px 20px;grid-template-rows:20px 20px"];
  const BATCH = 1500;
  for (let i = 0; i < decls.length; i += BATCH) {
    const part = decls.slice(i, i + BATCH);
    const dataFile = path.join(TMP, "decls.json");
    fs.writeFileSync(dataFile, JSON.stringify(part));
    const r = sa("eval", "--await", "--timeout", "600000", `__probe(${JSON.stringify(part)}, ${JSON.stringify(containers)})`);
    if (r.result === undefined) throw new Error(JSON.stringify(r).slice(0, 500));
    Object.assign(results, JSON.parse(r.result));
  }
  return results;
}

export function closeProbe() { try { sa("close"); } catch {} }

/** Render a full page (html string) and evaluate an expression; returns parsed result. */
export function evalPage(html, expr, name = "page.htm") {
  const file = path.join(TMP, name);
  // Sciter drops a whole inline <style> block of 32 KB or more (engine-verified), so the CSS goes to a linked file
  const css = name.replace(/\.htm$/, ".css");
  html = html.replace(/<style>([\s\S]*?)<\/style>/, (m, body) => { fs.writeFileSync(path.join(TMP, css), body); return `<link rel="stylesheet" href="${css}">`; });
  fs.writeFileSync(file, html);
  sa("open", file, "--no-check");
  const r = sa("eval", "--await", "--timeout", "600000", expr);
  return r.result;
}

if (import.meta.main) {
  const decls = process.argv.slice(2);
  console.log(JSON.stringify(probeDeclarations(decls, ":root{--c:#f00;--s:4px}"), null, 1));
  closeProbe();
}
