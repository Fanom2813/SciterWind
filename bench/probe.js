// Runs inside the app (SciterAgent eval): each op mutates, then flushPaint() forces style + layout + paint.
(async () => {
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const body = document.body, root = document.documentElement;
  const time = async (n, op) => {
    const s = [];
    for (let i = 0; i < n; i++) { await raf(); const t = Date.now(); op(i); body.flushPaint(); s.push(Date.now() - t); }
    s.sort((a, b) => a - b); return s[0];
  };
  const [x, y] = Window.this.box("position", "client", "screen"), [w, h] = Window.this.box("dimension", "client");
  const out = { elements: document.querySelectorAll("*").length };
  out.themeToggleMs = await time(6, i => root.classList.toggle("dark"));
  out.resizeMs = await time(10, i => Window.this.move(x, y, i % 2 ? w : w - 120, h, "client"));
  Window.this.move(x, y, w, h, "client");
  const leaf = document.querySelector("header span");
  out.leafClassMs = await time(10, i => leaf.classList.toggle("underline"));
  out.rootClassMs = await time(6, i => body.classList.toggle("bench-x"));
  const sc = [...document.querySelectorAll("*")].filter(e => /auto|scroll/.test(e.style["overflow-y"] || "")).sort((a, b) => b.childElementCount - a.childElementCount)[0];
  if (sc) { out.scrollFrameMs = await time(20, i => sc.scrollTo({ top: (i % 10) * 40 })); sc.scrollTo({ top: 0 }); }
  return out;
})()
