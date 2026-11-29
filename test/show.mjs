// Usage: node test/show.mjs class1 class2 ...   -> prints Tailwind output vs SciterWind output
import { createCompiler } from "../src/compile.mjs";
const c = await createCompiler();
const args = process.argv.slice(2);
if (process.env.RAW) console.log(c.raw(args));
const out = c.build(args);
console.log(out.css.replace(/:root\s*\{[^}]*\}/s, ":root{…}"));
for (const r of out.rules) if (r.notes.length || r.dropped) console.log("#", r.selector, r.dropped ? "DROPPED: " + r.dropped : "", r.notes.join(" | "));
