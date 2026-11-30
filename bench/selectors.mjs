// Microbenchmark: marginal restyle cost of 1000 NON-matching rules of each selector shape on 600 elements.
// bun bench/selectors.mjs   (opens one SciterAgent window per shape)
import { $ } from "bun";
const A = new URL("../../SciterAgent/sciteragent", import.meta.url).pathname;
const dir = process.env.TMPDIR + "swsel";
await $`mkdir -p ${dir}`;
const NOTS = ":not(.absolute):not(.fixed):not(.self-start):not(.self-end):not(.self-center):not(.self-stretch):not(.self-baseline)";
const SHAPES = {
  none: null,
  class: (i) => `.z${i}`,
  "star": (i) => `.z${i} > *`,
  "nots-7": (i) => `.z${i}:not(.flex-col):not(.grid) > ${NOTS}`,
  "nots-1": (i) => `.z${i} > :not(.absolute)`,
  "first-child": (i) => `.z${i} > :not(:first-child)`,
  "tag-subject": (i) => `.z${i} > table`,
  "class-subject": (i) => `.z${i} > .zz`,
  "desc-star": (i) => `.z${i} *`,
};
const rows = Array.from({ length: 100 }, (_, r) => `<div class="flex row item r${r % 7}">${'<div class="item cell flex p2"><span class="item txt">x</span></div>'.repeat(2)}<span class="item">y</span></div>`).join("");
const only = process.argv.slice(2);
for (const [name, f] of Object.entries(SHAPES)) {
  if (only.length && !only.includes(name)) continue;
  let css = `.flex{display:flex}.on .txt{color:red}`;
  if (name === "vars") css += `*{${Array.from({ length: 41 }, (_, i) => `--v${i}:0px;`).join("")}}`;
  if (f) for (let i = 0; i < 600; i++) css += `${f(i)}{color:blue}\n`;
  await Bun.write(`${dir}/s.css`, css);
  await Bun.write(`${dir}/${name}.htm`, `<html><head><link rel="stylesheet" href="s.css"></head><body>${rows}</body></html>`);
  await $`${A} --session sel open ${dir}/${name}.htm`.quiet();
  const r = await $`${A} --session sel eval --await ${`(async()=>{const s=[];for(let i=0;i<15;i++){await new Promise(r=>requestAnimationFrame(r));const t=Date.now();document.body.classList.toggle("on");document.body.flushPaint();s.push(Date.now()-t)}s.sort((a,b)=>a-b);return s[0]})()`} --timeout 100000`.nothrow().json().catch(()=>({}));
  console.log(name.padEnd(16), r.result, "ms");
  await $`${A} --session sel close`.quiet();
}
