// Text placement: Sciter (SciterWind CSS) vs Chrome (Tailwind's own CSS), same markup.
//   bun tools/text-vs-chrome.mjs
// Each fixture element is rendered in both engines; text ink rows are found inside the element box
// (against the element's own background) and compared. "delta" = Sciter ink top - Chrome ink top
// (negative = Sciter draws the text higher). Chrome is the reference Tailwind designs are judged by.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createCompiler } from "../src/compile.mjs";
import { extractCandidates } from "../src/scan.mjs";
import { sciteragent, closeProbe } from "./engine-probe.mjs";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-text-"));

// Typical Tailwind text-in-a-box patterns. Solid backgrounds, no shadows, so ink detection is exact.
const fixture = `
<div class="p-4 flex flex-col gap-3 items-start bg-white">
  <button class="t rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">New project</button>
  <button class="t rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white">Small button</button>
  <button class="t rounded-lg bg-indigo-600 px-5 py-2.5 text-base font-semibold text-white">Large button</button>
  <span class="t rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">On track</span>
  <span class="t rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800">Pending review</span>
  <a class="t rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900">Dashboard</a>
  <div class="t flex items-center justify-center size-9 rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">AW</div>
  <div class="t flex items-center justify-center size-12 rounded-full bg-rose-100 text-lg font-bold text-rose-700">MB</div>
  <label class="t bg-slate-100 px-2 py-1 text-sm font-medium text-slate-700">Email address</label>
  <div class="t flex items-center gap-2 h-10 bg-slate-100 px-3 text-sm text-slate-700">Row label</div>
  <h2 class="t bg-slate-100 px-2 text-2xl font-bold text-slate-900">Heading 2xl</h2>
  <p class="t bg-slate-100 px-2 text-base text-slate-700">Body text base</p>
</div>`;
const candidates = extractCandidates(fixture);

// Chrome: Tailwind's real output (with its preflight). Sciter: SciterWind output.
const { compile } = await import("tailwindcss");
const twDir = path.dirname(Bun.resolveSync("tailwindcss/package.json", import.meta.dir));
const tw = await compile(`@import "tailwindcss";`, { base: twDir, loadStylesheet: async (id, base) => {
  const f = id === "tailwindcss" ? path.join(twDir, "index.css") : path.join(twDir, id.replace(/^tailwindcss\//, ""));
  return { path: f, base, content: fs.readFileSync(f, "utf8") };
} });
const chromeCss = tw.build([...candidates]);
const sciterCss = (await createCompiler()).build(candidates).css + (process.env.EXTRA_CSS || "");

const page = (css, extra = "") => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="margin:0">${fixture}${extra}</body></html>`;
// Chrome writes element rects into the DOM so we can read them back with --dump-dom.
const rectScript = `<script>window.onload=()=>{const o=[...document.querySelectorAll('.t')].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height]});const d=document.createElement('pre');d.id='rects';d.textContent=JSON.stringify(o);document.body.append(d);}</script>`;
fs.writeFileSync(path.join(dir, "chrome.htm"), page(chromeCss, rectScript));
fs.writeFileSync(path.join(dir, "sciter.htm"), page(sciterCss));

const W = 700, H = 760;
const chromeArgs = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${W},${H}`];
Bun.spawnSync([CHROME, ...chromeArgs, `--screenshot=${path.join(dir, "chrome.png")}`, `file://${path.join(dir, "chrome.htm")}`], { stderr: "ignore" });
const dom = Bun.spawnSync([CHROME, ...chromeArgs, "--dump-dom", `file://${path.join(dir, "chrome.htm")}`], { stderr: "ignore" }).stdout.toString();
const chromeRects = JSON.parse(/<pre id="rects">([^<]*)<\/pre>/.exec(dom)[1]);

sciteragent("open", path.join(dir, "sciter.htm"), "--no-check");
sciteragent("viewport", String(W), String(H));
sciteragent("screenshot", path.join(dir, "sciter.png"));
const res = sciteragent("eval", "--await", "--timeout", "120000", `(async () => {
  const dist = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
  function ink(img, [x, y, w, h]) {
    // central 70% of the width avoids rounded corners; background sampled on the top row, centre
    const x0 = Math.ceil(x + w * 0.15), x1 = Math.floor(x + w * 0.85), y0 = Math.ceil(y), y1 = Math.floor(y + h) - 1;
    const bg = img.colorAt(Math.round(x + w / 2), Math.ceil(y) + 1);
    let top = -1, bot = -1;
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const c = img.colorAt(xx, yy); if (c && dist(c, bg) > 0.6) { if (top < 0) top = yy; bot = yy; break; } }
    return { top: top - Math.round(y), bottom: Math.round(y + h) - 1 - bot, h: Math.round(h) };
  }
  const els = [...document.querySelectorAll(".t")];
  const sRects = els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const simg = await Graphics.Image.load("file://${path.join(dir, "sciter.png")}");
  const cimg = await Graphics.Image.load("file://${path.join(dir, "chrome.png")}");
  const cRects = ${JSON.stringify(chromeRects)};
  return JSON.stringify(els.map((e, i) => ({ text: e.innerText.trim(), cls: e.className.replace(/^t /, ""), s: ink(simg, sRects[i]), c: ink(cimg, cRects[i]) })));
})()`);
closeProbe();

const rows = JSON.parse(res.result);
console.log("element".padEnd(16), "  Sciter h top bot | Chrome h top bot | Δh  Δtop  Δcenter");
let worst = 0;
for (const r of rows) {
  const dCenter = ((r.s.top - r.s.bottom) - (r.c.top - r.c.bottom)) / 2;
  worst = Math.max(worst, Math.abs(dCenter));
  const f = (o) => [o.h, o.top, o.bottom].map((v) => String(v).padStart(3)).join(" ");
  console.log(r.text.slice(0, 16).padEnd(16), "  ", f(r.s), "   |  ", f(r.c), "  |", String(r.s.h - r.c.h).padStart(3), String(r.s.top - r.c.top).padStart(5), String(dCenter).padStart(7));
}
console.log(`\nworst centering difference vs Chrome: ${worst}px   (files in ${dir})`);
