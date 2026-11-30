// alternating A/B rounds, minimum per metric:  bun ab.mjs rounds name=dir.htm ... (probe from env PROBE)
import { $ } from "bun";
const A = new URL("../../SciterAgent/sciteragent", import.meta.url).pathname;
const [rounds, ...vs] = process.argv.slice(2);
const probe = await Bun.file(process.env.PROBE).text(), best = {};
for (let r = 0; r < +rounds; r++) for (const v of vs) {
  const [name, page, css] = v.split("=");
  if (css) await Bun.write(page.replace(/[^/]*$/, "tw.css"), Bun.file(css));
  await $`${A} --session abx open ${page}`.quiet().nothrow();
  const res = await $`${A} --session abx eval --await ${probe} --timeout ${process.env.TIMEOUT || 600000}`.quiet().nothrow().json().catch(() => ({}));
  await $`${A} --session abx close`.quiet().nothrow();
  const o = (best[name] ||= {});
  for (const [k, x] of Object.entries(res.result || {})) o[k] = k in o ? Math.min(o[k], x) : x;
  console.log(r, name, JSON.stringify(res.result || res));
}
console.log("MIN"); for (const [k, v] of Object.entries(best)) console.log(k.padEnd(14), JSON.stringify(v));
