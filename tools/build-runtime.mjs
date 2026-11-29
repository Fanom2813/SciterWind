// Builds runtime/sciterwind-jit.js: Tailwind v4 compiler + SciterWind translator for Sciter's QuickJS.
//   bun tools/build-runtime.mjs
// Steps: Bun bundles (browser target) → esbuild lowers syntax to ES2020 (Sciter's QuickJS has no
// public class fields) → patch method names QuickJS cannot parse (`static(...) {}`).
import path from "node:path";
import { $ } from "bun";

const root = path.resolve(import.meta.dir, "..");
const tmp = path.join(root, "runtime/.jit-bundle.js");
const out = path.join(root, "runtime/sciterwind-jit.js");

const result = await Bun.build({ entrypoints: [path.join(root, "runtime/jit-entry.mjs")], target: "browser", format: "esm", minify: false });
if (!result.success) { console.error(result.logs); process.exit(1); }
await Bun.write(tmp, await result.outputs[0].text());
await $`${path.join(root, "node_modules/.bin/esbuild")} ${tmp} --target=es2020 --format=esm --minify --log-level=warning --outfile=${out}`;
let code = await Bun.file(out).text();
// QuickJS (Sciter) rejects a class method named `static`; a computed name is equivalent.
code = code.replace(/([{};,])static\(/g, '$1["static"](');
await Bun.write(out, `/* SciterWind runtime compiler: Tailwind CSS v4 (MIT) + SciterWind translator. Generated; do not edit. */\n` + code);
await $`rm -f ${tmp}`;
console.log(`runtime/sciterwind-jit.js  ${(code.length / 1024).toFixed(0)} KB (gzip ~${(Bun.gzipSync(code).length / 1024).toFixed(0)} KB)`);
