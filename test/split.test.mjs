// `build --split`: discovery, selector rewrite, and a real shell + two lazy screens in the engine.
import { test, expect } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { discover, excludeHost, toSet } from "../src/split.mjs";
import { dedupe } from "../src/dedupe.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const AGENT = path.resolve(HERE, "../../SciterAgent/sciteragent");

function app() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-split-"));
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  put("index.htm", `<html><head><link rel="stylesheet" href="tw.css"></head><body styleset="tw/app.css#app"><script type="module" src="main.js"></script></body></html>`);
  put("main.js", `import { Screen, syncDark } from "./tw/screen.js";
class App extends Element {
  page = "one";
  render() {
    return <body class="flex flex-row">
      <nav id="nav" class="w-40 p-4 bg-black dark:bg-white">nav</nav>
      <main class="w-[*] h-[*]"><Screen src={__DIR__ + "pages/" + this.page + ".js"} /></main>
    </body>;
  }
}
document.body.patch(<App />);
globalThis.go = (page) => document.body.componentUpdate({ page });
globalThis.dark = () => { document.documentElement.classList.toggle("dark"); syncDark(); };
`);
  put("parts/box.js", `export function Box() { return <div id="box" class="p-6 bg-red-600 dark:bg-blue-600">box</div>; }`);
  put("pages/one.js", `import { Box } from "../parts/box.js";
export default function One() { return <div class="flex flex-col gap-3"><Box /><div id="only1" class="h-[33px]">x</div></div>; }`);
  put("pages/two.js", `export default function Two() { return <div id="only2" class="h-[44px] mt-5">two</div>; }`);
  return dir;
}

test("every import() target is a screen; static imports stay with their importer", () => {
  const dir = app(), roots = discover(path.join(dir, "main.js"));
  const names = [...roots].map(([f, files]) => [path.relative(dir, f), files.map((x) => path.relative(dir, x)).sort()]);
  expect(names.map((n) => n[0]).sort()).toEqual(["main.js", "pages/one.js", "pages/two.js"]);
  expect(names.find((n) => n[0] === "pages/one.js")[1]).toEqual(["pages/one.js", "parts/box.js"]);
});

test("host exclusion and global/set partition", () => {
  expect(excludeHost(".a[data-x] *")).toBe(".a[data-x] :not(:root)");
  expect(excludeHost(".a > :not(.b)")).toBe(".a > :not(:root):not(.b)");
  expect(excludeHost(".a > [data-slot]")).toBe(".a > :not(:root)[data-slot]");
  expect(excludeHost(".a .b")).toBe(".a .b");
  expect(excludeHost("*")).toBe("*");
  const r = toSet(":root { --a: 1; } .p-1 { padding: 4px; } @media (min-width: 1px) { .x { width: 1px; } }", "s");
  expect(r.global.join()).toContain("--a");
  expect(r.set).toContain(".p-1");
  expect(r.set).toContain("@media");
});

test("dedupe: a screen drops what app.css has, unless a rule left behind would start winning", () => {
  const set = (name, body) => `@set ${name} {\n${body}\n}\n`;
  const shell = set("app", ".p-1 { padding: 4px; } .flex { display: flex; } .flex-col { flex-direction: column; } .text-sm { line-height: 1.4; } .leading-6 { line-height: 24px; }");
  const out = (body, between) => dedupe(set("s", body), shell, between);
  expect(out(".p-1 { padding: 4px; }")).not.toContain(".p-1");
  // `.p-0` stays and used to lose to the later `.p-1`
  expect(out(".p-0 { padding: 0; } .p-1 { padding: 4px; }")).toContain(".p-1");
  // a kept rule that comes later already wins: no need to keep the shared one
  expect(out(".p-1 { padding: 4px; } .p-2 { padding: 8px; }")).not.toContain(".p-1");
  // display and direction are one slot in Sciter
  expect(out(".block { display: block; } .flex-col { flex-direction: column; }")).toContain(".flex-col");
  // a host screen in between keeps `.text-sm`, so `.leading-6` must not move past it
  const host = set("h", ".text-sm { line-height: 1.4; }");
  const body = ".text-sm { line-height: 1.4; } .leading-6 { line-height: 24px; }";
  expect(out(body)).not.toContain(".leading-6");
  expect(out(body, [host])).toContain(".leading-6");
});

test("engine: shell and screens are styled, switching and dark mode work", () => {
  const dir = app();
  const b = spawnSync(process.execPath, [path.join(HERE, "../bin/sciterwind.mjs"), "build", "--cwd", dir, "--split", "main.js"], { encoding: "utf8" });
  expect(b.status, b.stderr).toBe(0);
  expect(fs.readFileSync(path.join(dir, "tw.css"), "utf8").match(/--color-black:/g)).toHaveLength(1);
  expect(fs.readdirSync(path.join(dir, "tw")).sort()).toEqual(["app.css", "pages-one.css", "pages-two.css", "screen.js"]);
  const probe = `(async () => {
    const wait = () => new Promise((r) => setTimeout(r, 700));
    const q = (s) => document.querySelector(s), css = (s, p) => q(s) ? getComputedStyle(q(s))[p] + "" : null;
    const h = (s) => q(s) ? q(s).state.box("height", "border") : null, o = {};
    await wait();
    o.navWidth = q("#nav").state.box("width", "border"); o.boxPad = css("#box", "paddingLeft"); o.only1 = h("#only1");
    o.light = [css("#nav", "backgroundColor"), css("#box", "backgroundColor")];
    dark(); await wait();
    o.dark = [css("#nav", "backgroundColor"), css("#box", "backgroundColor")];
    go("two"); await wait();
    o.only2 = h("#only2"); o.gone = !q("#box"); o.hosts = document.querySelectorAll("[data-sw-screen]").length; o.hostDark = q("[data-sw-screen]").classList.contains("dark");
    go("one"); await wait();
    o.back = h("#only1");
    return o;
  })()`;
  const run = (...args) => spawnSync(AGENT, ["--session", "split-test", ...args], { encoding: "utf8" });
  run("open", path.join(dir, "index.htm"));
  const res = run("eval", "--await", probe, "--timeout", "30000"), logs = run("errors");
  run("close");
  const r = JSON.parse(res.stdout).result;
  expect(r, logs.stdout).toBeDefined();
  expect(r.navWidth).toBe(160);
  expect(r.boxPad).toBe("24");
  expect(r.only1).toBe(33);
  expect(r.dark[0]).not.toBe(r.light[0]);
  expect(r.dark[1]).not.toBe(r.light[1]);
  expect(r.only2).toBe(44);
  expect(r.gone).toBe(true);
  expect(r.hosts).toBe(1);
  expect(r.hostDark).toBe(true);
  expect(r.back).toBe(33);
}, 90000);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
test("engine: dev + startRuntime with --split: screen classes are not recompiled, no reload loop, screen edits reload", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-live-"));
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  fs.copyFileSync(path.join(HERE, "../runtime/sciterwind.js"), path.join(dir, "sciterwind.js"));
  fs.copyFileSync(path.join(HERE, "../runtime/sciterwind-jit.js"), path.join(dir, "sciterwind-jit.js"));
  put("index.htm", '<html><head><link rel="stylesheet" href="tw.css"></head><body styleset="tw/app.css#app"><script type="module" src="main.js"></script></body></html>');
  put("main.js", 'import * as tw from "./sciterwind.js"; import { Screen } from "./tw/screen.js";\ndocument.body.patch(<body><div id="host"></div><Screen src={__DIR__ + "pages/one.js"} /></body>);\ntw.live(); setTimeout(async () => { try { console.log("RT start"); const rt = await tw.startRuntime({ interval: 100, record: false }); await rt.refresh(); console.log("RT dynamic " + JSON.stringify([...rt.dynamic.keys()])); } catch (e) { console.error("RT " + e + " " + e.stack); } }, 400);');
  put("pages/one.js", 'export default function One() { return <div id="only" class="h-[33px] w-[120px]">x</div>; }');
  const dev = spawn(process.execPath, [path.join(HERE, "../bin/sciterwind.mjs"), "dev", "--cwd", dir, "--split", "main.js"], { stdio: "ignore" });
  const run = (...a) => spawnSync(AGENT, ["--session", "live-split", ...a], { encoding: "utf8" }).stdout;
  const ev = (x) => JSON.parse(run("eval", x)).result;
  try {
    await sleep(2500); run("open", path.join(dir, "index.htm"), "--no-check"); await sleep(8000);
    const out = run("logs");
    expect(out).toContain("RT dynamic");
    expect(out).not.toContain("h-[33px]");                       // already in the screen's set
    expect(out.match(/RT start/g)).toHaveLength(1);              // reading tw.css must not reload the page
    expect(ev('document.querySelector("#only").getAttribute("style") || ""')).toBe("");
    put("pages/one.js", 'export default function One() { return <div id="only" class="h-[55px] w-[120px]">x</div>; }');
    await sleep(4000);
    expect(ev('document.querySelector("#only").state.box("height","border")')).toBe(55); // screen edit reloads
  } finally { run("close"); dev.kill(); }
}, 60000);
