// Motion checks in the real Sciter engine (needs SciterAgent, macOS GUI session):
//   bun test/motion.test.mjs
// Transitions are sampled with requestAnimationFrame (30ms timers starve the animation clock); keyframe
// animations are judged by pixels. A long-lived SciterAgent session can freeze all animation, so the probe
// session is closed first. See docs/ENGINE-FINDINGS.md round 13.

import path from "node:path";
import os from "node:os";
import { createCompiler } from "../src/compile.mjs";
import { extractCandidates } from "../src/scan.mjs";
import { evalPage, closeProbe, sciteragent } from "../tools/engine-probe.mjs";

// Each transition reaches a different width: Sciter shares one easing/duration between elements whose
// target rules are identical (engine bug), which would blur what each check measures.
const body = `
<div id="spin" class="animate-spin [animation-duration:8s] w-[80px] h-[12px] bg-black m-10"></div>
<div id="fade" class="animate-in fade-in-0 duration-[4000ms] w-[60px] h-[20px] bg-black"></div>
<div id="t1" class="h-1 w-0 bg-black transition-all duration-1000 ease-linear"></div>
<div id="t2" class="h-1 w-0 bg-black transition-[width] duration-1000 ease-quart-out"></div>
<div id="t3" class="h-1 w-0 bg-black transition-[width] duration-1000 ease-linear delay-500"></div>
<div id="t4" class="h-1 w-0 bg-black transition-[width]"></div>
<!-- targets: w-[400px] w-[300px] w-[200px] w-[100px] -->
`;
// tw-animate-css style enter keyframes with only a `from` step: the build adds the `to` step Sciter needs
const input = `@import "sciterwind";
@keyframes enter { from { opacity: var(--tw-enter-opacity, 1); transform: translate(var(--tw-enter-translate-x, 0), 0) scale(var(--tw-enter-scale, 1)); } }
@utility animate-in { animation: enter var(--tw-duration) var(--tw-ease) both; }
@utility fade-in-* { --tw-enter-opacity: calc(--value(number) / 100); }`;
const c = await createCompiler(input);
const { css } = c.build(extractCandidates(body));
const html = `<html><head><style>${css}</style></head><body>${body}</body></html>`;

closeProbe();
evalPage(html, "1", "motion-test.htm");
// the spin and the 4s fade are judged 300ms in (at 0ms neither has moved yet)
sciteragent("eval", "--await", "new Promise((r) => setTimeout(() => r(1), 300))");
const shot = path.join(os.tmpdir(), `sw-motion-${process.pid}.png`);
sciteragent("screenshot", shot);
const expr = `(async () => {
  const img = await Graphics.Image.load("file://${shot}");
  const px = (id, dx, dy) => { const b = document.getElementById(id).getBoundingClientRect(); const c = img.colorAt(Math.round(b.left + dx), Math.round(b.top + dy)); return c ? Math.round(c.r * 255) : -1; };
  const fade = px("fade", 30, 10), spinEnd = px("spin", 72, 6), spinMid = px("spin", 40, 6);
  const $ = (i) => document.getElementById(i);
  const targets = { t1: 400, t2: 300, t3: 200, t4: 100 };
  const t0 = Date.now();
  for (const [id, w] of Object.entries(targets)) { $(id).classList.remove("w-0"); $(id).classList.add("w-[" + w + "px]"); }
  const s = {}; for (const id in targets) s[id] = [];
  while (Date.now() - t0 < 1250) { await new Promise((r) => requestAnimationFrame(r)); const t = Date.now() - t0; for (const id in targets) s[id].push([t, $(id).getBoundingClientRect().width / targets[id]]); }
  const at = (id, ms) => { let b = s[id][0]; for (const x of s[id]) if (Math.abs(x[0] - ms) < Math.abs(b[0] - ms)) b = x; return +b[1].toFixed(2); };
  return JSON.stringify({ fade, spinEnd, spinMid, t1: [at("t1", 250), at("t1", 500), at("t1", 750)], t2: [at("t2", 250), at("t2", 500)], t3: [at("t3", 300), at("t3", 750), at("t3", 1200)], t4: [at("t4", 60), at("t4", 300)] });
})()`;
const res = sciteragent("eval", "--await", "--timeout", "20000", expr);
if (res.result === undefined) { console.error(JSON.stringify(res).slice(0, 800)); process.exit(1); }
const r = JSON.parse(res.result);
closeProbe();

const near = (a, b, tol = 0.08) => Math.abs(a - b) <= tol;
const checks = [
  // 8s per turn: 300ms+ in, the bar's right end has left its row while the centre stays black
  ["animate-spin rotates (keyframes completed with a from step)", r.spinEnd > 128 && r.spinMid < 128, [r.spinEnd, r.spinMid]],
  ["from-only enter keyframes + fade-in-0 fade in (the build adds the to step)", r.fade > 60, r.fade],
  ["transition-all duration-1000 ease-linear: linear over 1s (all expanded, duration via --tw-duration)", near(r.t1[0], 0.25) && near(r.t1[1], 0.5) && near(r.t1[2], 0.75), r.t1],
  ["ease-quart-out (Sciter easing token) is front-loaded", r.t2[0] > 0.55 && r.t2[1] > 0.85, r.t2],
  ["delay-500 holds the start", r.t3[0] < 0.05 && near(r.t3[1], 0.25, 0.1) && near(r.t3[2], 0.7, 0.12), r.t3],
  ["transition defaults: 150ms", r.t4[0] < 0.9 && r.t4[1] === 1, r.t4],
];
let failed = 0;
for (const [name, ok, got] of checks) { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  (got ${JSON.stringify(got)})`}`); }
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
