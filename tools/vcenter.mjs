// Measure vertical centering of text inside elements, in the real Sciter engine.
//   bun tools/vcenter.mjs demo/index.htm "#new" "aside a" "span.rounded-full" ...
// For each element: screenshot pixels inside its box, find the rows that contain text ink
// (pixels that differ from the element's own background), and report the empty space above and
// below. offset = (gapTop - gapBottom) / 2 → 0 is centered, negative = text sits high.
import path from "node:path";
import { openPage, closeProbe, sciteragent } from "./engine-probe.mjs";

const [page, ...selectors] = process.argv.slice(2);
if (!page || !selectors.length) { console.error("usage: bun tools/vcenter.mjs PAGE SELECTOR..."); process.exit(2); }
const shot = path.join(process.env.TMPDIR || "/tmp", `sciterwind-vcenter-${process.pid}.png`);

openPage(page);
sciteragent("viewport", "1200", "800");
sciteragent("screenshot", shot);
const result = sciteragent("eval", "--await", "--timeout", "120000", `(async () => {
  const sels = ${JSON.stringify(selectors)};
  const img = await Graphics.Image.load("file://${shot}");
  const dist = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
  const out = [];
  for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    const x0 = Math.ceil(r.left) + 4, x1 = Math.floor(r.right) - 4, y0 = Math.ceil(r.top) + 1, y1 = Math.floor(r.bottom) - 1;
    if (x1 - x0 < 4 || y1 - y0 < 4) continue;
    const bg = img.colorAt(x0, Math.round((r.top + r.bottom) / 2));
    let top = -1, bot = -1;
    for (let y = y0; y <= y1; y++) { for (let x = x0; x <= x1; x++) { const c = img.colorAt(x, y); if (c && dist(c, bg) > 0.35) { if (top < 0) top = y; bot = y; break; } } }
    if (top < 0) continue;
    const gapTop = top - Math.round(r.top), gapBot = Math.round(r.bottom) - 1 - bot;
    out.push({ sel, text: (el.innerText || el.value || "").trim().slice(0, 24), h: Math.round(r.height), gapTop, gapBot, offset: (gapTop - gapBot) / 2 });
  }
  return JSON.stringify(out);
})()`);
closeProbe();
const rows = JSON.parse(result.result);
for (const r of rows) console.log(`${(r.offset > 0 ? "+" : "") + r.offset.toFixed(1).padStart(4)}  h=${String(r.h).padStart(3)} top=${String(r.gapTop).padStart(2)} bottom=${String(r.gapBot).padStart(2)}  ${r.sel}  "${r.text}"`);
const worst = Math.max(...rows.map((r) => Math.abs(r.offset)));
console.log(`\n${rows.length} elements, worst offset ${worst.toFixed(1)}px`);
