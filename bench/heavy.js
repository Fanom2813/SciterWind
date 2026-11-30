// Heavy-page benchmark for the SciterCN demo (run by bench/ab.mjs). Every number is the best of N, in ms:
// each step mutates and then flushPaint()s, so it includes style, layout and paint.
(async () => {
  const PAGES = globalThis.PAGES || ["dashboard-01"]; // one page per call: the CLI drops evals longer than about 60s
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const body = document.body, $ = (s) => document.querySelector(s);
  const [x, y] = Window.this.box("position", "client", "screen");
  const once = (op) => { const t = Date.now(); op(); body.flushPaint(); return Date.now() - t; };
  const best = async (n, op) => { let m = 1e9; for (let i = 0; i < n; i++) { await raf(); m = Math.min(m, once(() => op(i))); } return m; };
  const size = (w, h = 800) => Window.this.move(x, y, w, h, "client");
  const out = {};
  for (const p of PAGES) {
    const app = $("body > div"); // the sidebar list is virtual, so a page's entry may not be in the DOM
    const r = {};
    size(1200); await wait(200);
    r.open = once(() => app.go("c/" + p)); await wait(600);
    r.els = document.querySelectorAll("*").length;
    await best(1, () => size(1230));
    r.resize = await best(8, (i) => size(i % 2 ? 1200 : 1260));
    r.resizeBp = await best(4, (i) => size(i % 2 ? 1250 : 1310));
    size(1200); await wait(100);
    r.sidebar = await best(4, () => $("#sidebar-trigger").click()); await wait(300);
    const main = $("[data-slot=sidebar-inset]") || $("main") || body;
    const target = main.querySelector("[data-slot=card]") || main.querySelector("table") || main.lastElementChild;
    r.hideShow = await best(6, () => target.classList.toggle("hidden"));
    target.classList.remove("hidden");
    const sc = [...document.querySelectorAll("[data-slot=sidebar-inset] *")].find((e) => e.scrollHeight > e.clientHeight + 100 && /auto|scroll/.test(e.style["overflow-y"] || e.style["overflow"] || ""));
    if (sc) { r.scroll = await best(10, (i) => sc.scrollTo({ top: 60 + (i % 5) * 80, behavior: "instant" })); }
    for (const [k, v] of Object.entries(r)) out[p + "." + k] = v;
  }
  return out;
})()
