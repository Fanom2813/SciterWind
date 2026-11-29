// End-to-end layout checks in the real Sciter engine (needs SciterAgent, macOS GUI session):
//   bun test/layout.test.mjs
// Builds SciterWind CSS for a fixture written in plain Tailwind, opens it with SciterAgent and
// measures geometry/colors. One window, about two seconds.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createCompiler } from "../src/compile.mjs";
import { extractCandidates } from "../src/scan.mjs";
import { evalPage, closeProbe, sciteragent } from "../tools/engine-probe.mjs";

// Pixel-checked elements (px(...)) must stay at the TOP of the fixture: Sciter screenshots stop at the
// screen height (~1150px) even when the viewport is taller.
const body = `
<table class="w-[200px]"><tbody><tr class="border-b-4 border-red-600"><td id="tdb" class="p-1">a</td></tr><tr><td>b</td></tr></tbody></table>
<div class="relative h-[40px] w-[200px]"><div id="sw" class="absolute left-0 top-0 h-4 w-4 bg-black translate-x-[calc(100%-2px)]"></div></div>
<div class="bg-black p-2 w-16" style="--color-ab: oklch(1 0 0 / 50%)"><div id="ok" class="h-3 w-10 bg-[oklch(1_0_0/50%)]"></div></div>
<div class="relative h-[100px] w-[60px] bg-white"><div id="ctr" class="absolute inset-y-0 my-auto left-0 h-5 w-5 bg-black"></div></div>
<div class="w-[80px] h-[80px] bg-white p-5"><div id="org" class="w-10 h-10 bg-black scale-50 origin-bottom"></div></div>
<div class="bg-black p-2 w-16"><div id="amul" class="h-3 w-10 bg-a15/30"></div></div>
<div id="mx" class="w-[100px] mx-auto h-2"></div>
<div id="grid" class="grid grid-cols-3 gap-[10px] w-[320px]"><div id="g1" class="h-2"></div><div id="g2" class="h-2"></div><div id="g3" class="h-2"></div></div>
<div id="row" class="flex items-center gap-2 h-[100px] w-[600px]"><input id="inp" class="px-3 py-2 border w-[150px]"><button id="btn" class="px-4 py-2">Go</button><span id="badge" class="px-2 py-0.5">B</span></div>
<div id="between" class="flex justify-between w-[300px]"><div class="w-[50px] h-2"></div><div id="b2" class="w-[50px] h-2"></div></div>
<div id="end" class="flex justify-end w-[300px]"><div id="e1" class="w-[50px] h-2"></div></div>
<div id="col" class="flex flex-col items-center w-[300px]"><div id="c1" class="w-[50px] h-2"></div></div>
<div class="flex w-[400px]"><div class="w-[50px] h-2"></div><div class="flex-1 min-w-0"><p id="trunc" class="truncate">A very long project name that must truncate instead of pushing the badge out of the row</p></div><div id="after" class="w-[60px] h-2"></div></div>
<div id="pill" class="rounded-full size-10 bg-primary/50"></div>
<div id="txt" class="text-sm p-4">x</div>
<div id="bp" class="w-[10px] md:w-[77px] 2xl:w-[99px] h-2"></div>
<div class="dark"><div id="dk" class="text-black dark:text-white">d</div></div>
<div id="grad" class="bg-linear-to-r from-red-500 to-blue-500 h-2"></div>
<div id="rdir" class="flex md:flex-col items-center w-[300px] h-[80px]"><div id="rd1" class="w-[50px] h-2"></div></div>
<div class="rotate-45 w-10 h-10"><div id="leak" class="translate-x-2 w-4 h-4"></div></div>
<div class="flex gap-2"><div id="sbt" class="w-[60px] h-[40px] overflow-y-auto scrollbar-thin scrollbar-thumb-red-500"><div class="h-[300px]"></div></div><div id="sbn" class="w-[60px] h-[40px] overflow-y-auto scrollbar-none scrollbar-thumb-red-500"><div class="h-[300px]"></div></div><div id="sbc" class="w-[60px] h-[40px] overflow-y-auto scrollbar-thumb-red-500"><div class="h-[300px]"></div></div></div>
<div class="p-6 bg-white"><div id="sr" class="w-[40px] h-[20px] bg-white rounded-md ring-2 ring-blue-500 shadow-[0_10px_0_0_#000]"></div></div>
<div id="gsf" class="grid grid-cols-3 w-[300px]"><div class="h-1"></div><div id="gsf2" class="col-span-full h-1"></div></div>
<div class="p-6 bg-white"><div id="ro" class="w-[20px] h-[20px] bg-white ring-2 ring-offset-2 ring-blue-500 ring-offset-white"></div></div>
<div id="mn" class="w-[min(var(--spacing-x),40px)] h-2" style="--spacing-x: 300px"></div>
<div id="mix" class="w-10 h-4 bg-[color-mix(in_srgb,#ff0000_50%,#0000ff)]"></div>
<div id="wmax" class="w-full max-w-[200px] h-2"></div>
<div id="wsm" class="w-full sm:max-w-[150px] h-2"></div>
<div id="dlg" class="fixed top-1/2 left-1/2 w-full -translate-x-1/2 sm:max-w-sm h-4"></div>
<div class="h-[60px]"><div id="hfull" class="h-full w-4"></div></div>
<div class="flex w-[400px]"><div id="wflex" class="w-full max-w-[120px] h-2"></div><div class="w-[50px] h-2"></div></div>
<div id="dg" class="grid gap-4 w-[300px] p-4"><div class="grid gap-2"><label>Name</label><input id="dgi" class="w-full border px-2"></div><div id="dgf" class="-mx-4 -mb-4 border-t p-4">footer</div></div>
<div id="g3" class="grid grid-cols-3 w-[300px]"><div id="g3a">a</div><div>b</div><div>c</div></div>
<div class="flex items-start w-[400px]"><div id="gpad" class="grid py-1.5 px-2 border"><div>February</div></div></div>
<div class="grid grid-cols-3 w-[300px]"><div><div id="gw" class="w-full h-2"></div></div><div>b</div><div>c</div></div>
<div class="flex flex-wrap w-[300px] p-4"><div id="fw" class="w-full h-2"></div></div>
<div class="relative h-[120px]"><div id="dlgf" class="fixed left-[300px] top-[500px] w-[200px] h-[80px] bg-gray-200"><button id="close" class="absolute top-4 right-4 size-4 bg-red-600"></button></div></div>
<div class="flex flex-col items-stretch w-fit"><button id="st" class="size-8 bg-blue-600"></button><div class="w-20 h-2"></div></div>
<span class="flex w-[300px]"><span id="trf" class="truncate">Some text that is here</span></span>
<span class="flex w-[80px]"><span id="trn" class="truncate">Some text that is here</span></span>
<div class="flex w-[200px] p-5"><div id="frw" class="w-full h-2"></div></div>
<div id="nc" class="ml-[calc(--spacing(2)-1px)] w-4 h-2"></div>
<div class="flex w-80"><span id="mw0" class="min-w-0">text here</span></div>
<div class="flex flex-col h-[200px]"><div id="bas" class="basis-1/2 bg-gray-200">x</div></div>
<div class="flex flex-row gap-4 w-[600px]"><div id="ovr" class="flex flex-1 flex-col overflow-hidden border p-4"><p>line</p><p>line</p><p>line</p></div></div>
<div class="grid grid-cols-3 gap-2 w-[600px]"><div id="ovg" class="flex flex-col overflow-hidden border p-4"><p>line</p><p>line</p></div><div>b</div><div>c</div></div>
<div class="flex flex-col h-[200px] w-[300px]"><div class="h-[30px]">header</div><div id="ovs" class="flex-1 overflow-hidden"><div class="h-[500px]">tall</div></div></div>
<div class="flex flex-col h-[200px] w-[300px]"><div class="h-[30px]">header</div><div id="ova" class="flex-1 overflow-auto"><div class="h-[500px]">tall</div></div></div>
<div class="flex"><span id="mwc" class="flex flex-col min-w-0">column item</span></div>
<div class="flex items-center gap-2"><button class="size-4">x</button><span id="sro" class="sr-only">Toggle Sidebar</span></div>
<div class="flex h-16 items-center"><div id="sa" class="w-px h-4 self-auto bg-black"></div></div>
<div id="nfx" class="flex flex-col lg:flex w-[300px]"><div class="w-10 h-2"></div><div id="nfx2" class="w-10 h-2"></div></div>
<div id="nit" class="flex items-center flex-wrap p-4 gap-4 flex-col items-stretch w-[400px]"><div id="nic" class="flex flex-1 flex-col gap-1"><div>Title</div><p>Description</p></div><div id="nia" class="flex items-center gap-2"><button>Go</button></div></div>
<div id="nss" class="flex items-center w-[300px] h-[60px]"><div id="nss1" class="w-10 h-4 self-start"></div><div id="nss2" class="w-10 h-4"></div></div>
<div class="flex w-[400px]"><div id="nwa" class="w-full sm:w-auto h-2">auto</div><div class="w-10 h-2"></div></div>
<div class="flex w-[400px]"><span id="nlc" class="inline-flex line-clamp-1 gap-1">Breadcrumb item text</span></div>
<div id="nab" class="relative w-[200px] h-10"><div id="nabs" class="absolute left-2 right-1 w-5 h-5 top-0"></div></div>
<div id="nsb" class="relative h-64 w-[300px]"><div id="nsbi" class="absolute inset-y-0 left-0 h-full w-20"></div></div>
<p id="nl4" class="line-clamp-4 text-xs w-[220px]">alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon</p>
<div class="grid grid-cols-6 gap-2 w-[600px]"><div id="nsq" class="aspect-square"></div><div></div><div></div><div></div><div></div><div></div></div>
<div id="nav" class="aspect-video w-[320px]"></div>
<div id="gcards" class="grid grid-cols-3 gap-4 w-[600px]"><div id="gcard" class="flex flex-col gap-6 py-6 border"><div class="grid gap-1.5 px-6"><div>Title</div><div>Description</div></div><div class="px-6">Body</div></div><div>b</div><div>c</div></div>
`;
const input = `@import "sciterwind"; @theme { --color-primary: #ff0000; --color-a15: oklch(1 0 0 / 15%); }`;
const c = await createCompiler(input);
const { css } = c.build(extractCandidates(body));
const html = `<html><head><style>${css}</style></head><body>${body}</body></html>`;

const expr = `(async () => {
  await new Promise((r) => setTimeout(r, 80));
  const debug = await import("@debug");
  const used = (id, p) => JSON.stringify(debug.getStyleRulesOfElement(document.getElementById(id)).usedStyleProperties[p]);
  const R = (id) => document.getElementById(id).getBoundingClientRect();
  const rel = (id, host) => { const a = R(id), b = R(host); return { left: Math.round(a.left - b.left), top: Math.round(a.top - b.top), w: Math.round(a.width), h: Math.round(a.height) }; };
  const cs = (id, p) => String(getComputedStyle(document.getElementById(id))[p]);
  return JSON.stringify({
    mx: Math.round(R("mx").left), g2: rel("g2", "grid"), g3: rel("g3", "grid"),
    inp: rel("inp", "row"), btn: rel("btn", "row"), badge: rel("badge", "row"),
    b2: rel("b2", "between"), e1: rel("e1", "end"), c1: rel("c1", "col"),
    trunc: Math.round(R("trunc").width), after: Math.round(R("after").left),
    pillRadius: used("pill", "border-top-left-radius-x"), pillBg: cs("pill", "background-color"),
    txtFont: cs("txt", "font-size"), txtPad: Math.round(R("txt").height),
    bp: Math.round(R("bp").width), dk: cs("dk", "color"), grad: cs("grad", "background-image"),
    winW: Math.round(document.documentElement.getBoundingClientRect().width), rd1: rel("rd1", "rdir"),
    leak: cs("leak", "transform"), wmax: Math.round(R("wmax").width), wsm: Math.round(R("wsm").width), dlg: Math.round(R("dlg").width), hfull: Math.round(R("hfull").height), wflex: Math.round(R("wflex").width), dgi: Math.round(R("dgi").width), dgf: rel("dgf", "dg"), g3a: Math.round(R("g3a").width), gpad: [Math.round(R("gpad").width), Math.round(R("gpad").height)], gcard: Math.round(R("gcard").height), gw: Math.round(R("gw").width), sro: [Math.round(R("sro").width), Math.round(R("sro").height), cs("sro", "opacity")], sa: Math.round(R("sa").top - document.getElementById("sa").parentNode.getBoundingClientRect().top), ovr: Math.round(R("ovr").height), ovg: Math.round(R("ovg").height), ovs: Math.round(R("ovs").height), ova: Math.round(R("ova").height), mwc: Math.round(R("mwc").width), mw0: Math.round(R("mw0").width), bas: [Math.round(R("bas").width), Math.round(R("bas").height)], ctr: [px("ctr", 10, -5), px("ctr", 10, 15)], org: [px("org", 10, 5), px("org", 20, 35)], trf: [Math.round(R("trf").width), Math.round(R("trf").height)], trn: Math.round(R("trn").width), frw: Math.round(R("frw").width), nc: Math.round(R("nc").left), amul: px("amul", 20, 6), amulBox: [Math.round(R("amul").left), Math.round(R("amul").top), Math.round(R("amul").width), Math.round(R("amul").height)], fw: Math.round(R("fw").width), tdb: px("tdb", 5, R("tdb").height - 2), swl: [px("sw", 10, 8), px("sw", 18, 8)], ok: px("ok", 5, 2), close: [Math.round(R("close").left - R("dlgf").left), Math.round(R("close").top - R("dlgf").top)], st: Math.round(R("st").width), roGap: px("ro", -1, 10), roRing: px("ro", -3, 10), srRing: px("sr", -1, 10), sbt: [px("sbt", 57, 3), px("sbt", 52, 3)], sbn: px("sbn", 57, 3), sbc: px("sbc", 55, 3), srShadow: px("sr", 20, 27), gsf: Math.round(R("gsf2").width), mn: Math.round(R("mn").width), nfx: rel("nfx2", "nfx"), nic: rel("nic", "nit"), nia: rel("nia", "nit"), nss: [rel("nss1", "nss").top, rel("nss2", "nss").top], nwa: Math.round(R("nwa").width), nlc: [Math.round(R("nlc").width), Math.round(R("nlc").height)], nabs: rel("nabs", "nab"), nsbi: Math.round(R("nsbi").height), nl4: Math.round(R("nl4").height), nsq: [Math.round(R("nsq").width), Math.round(R("nsq").height)], nav: Math.round(R("nav").height), mix: px("mix", 5, 2),
  });
})()`;

evalPage(html, "1", "layout-test.htm");
sciteragent("viewport", "1000", "1800"); // the whole fixture must be inside the screenshot
const shot = path.join(os.tmpdir(), `sw-layout-${process.pid}.png`);
sciteragent("screenshot", shot);
const __res = (sciteragent("eval", "--await", "--timeout", "60000", expr.replace("(async () => {", `(async () => { const img = await Graphics.Image.load("file://${shot}"); const px = (id, dx, dy) => { const b = document.getElementById(id).getBoundingClientRect(); const yy = Math.round(b.top + dy); if (yy >= img.height) return "offscreen (screenshots stop at the screen height)"; const c = img.colorAt(Math.round(b.left + dx), yy); if (!c) return "offscreen"; return [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(","); };`)));
if (__res.result === undefined) { console.error(JSON.stringify(__res).slice(0, 800)); process.exit(1); }
const r = JSON.parse(__res.result);
closeProbe();

const checks = [
  ["mx-auto centers", Math.abs(r.mx - (r.winW - 100) / 2) <= 2, r.mx],
  ["grid-cols-3 + gap: 2nd col at 110", Math.abs(r.g2.left - 110) <= 2, r.g2.left],
  ["grid-cols-3 + gap: 3rd col at 220", Math.abs(r.g3.left - 220) <= 2, r.g3.left],
  ["items-center: input keeps padding (≥36px)", r.inp.h >= 36, r.inp.h],
  ["items-center: input centered", Math.abs(r.inp.top - (100 - r.inp.h) / 2) <= 2, r.inp.top],
  ["items-center: button centered, not stretched", r.btn.h < 60 && Math.abs(r.btn.top - (100 - r.btn.h) / 2) <= 2, r.btn],
  ["items-center: inline badge centered", r.badge.h < 40 && Math.abs(r.badge.top - (100 - r.badge.h) / 2) <= 2, r.badge],
  ["justify-between: last child at the end", Math.abs(r.b2.left - 250) <= 2, r.b2.left],
  ["justify-end", Math.abs(r.e1.left - 250) <= 2, r.e1.left],
  ["flex-col items-center", Math.abs(r.c1.left - 125) <= 2, r.c1.left],
  ["truncate inside flex-1 min-w-0", r.trunc <= 290 && Math.abs(r.after - 340) <= 2, [r.trunc, r.after]],
  ["rounded-full radius", /9999|px/.test(r.pillRadius) && !/infinity/.test(r.pillRadius), r.pillRadius],
  ["bg-primary/50 uses the token", /^#FF00007F$/i.test(r.pillBg), r.pillBg],
  ["text-sm is 14px (16px root)", /14px|10\.5pt/.test(r.txtFont), r.txtFont],
  ["p-4 is 16px each side", r.txtPad >= 52, r.txtPad],
  ["md: applies at this width, 2xl: does not", r.winW >= 768 && r.winW < 1536 ? r.bp === 77 : true, [r.bp, r.winW]],
  ["dark: class variant", /#FFFFFF/i.test(r.dk), r.dk],
  ["md:flex-col + items-center centers horizontally (wide window)", r.winW >= 768 ? Math.abs(r.rd1.left - 125) <= 2 && r.rd1.top <= 2 : Math.abs(r.rd1.top - 36) <= 3, r.rd1],
  ["no --tw-* leak: child of rotate-45 is not rotated", /rotate\(0deg\)|rotate\(\[0,"deg"\]\)|0deg/.test(r.leak) && !/45/.test(r.leak), r.leak],
  ["shadow-* + ring-* both show (shadow moved to ::marker)", /^\d{1,2},1[0-4]\d,2[3-5]\d$/.test(r.srRing) && r.srShadow === "0,0,0", [r.srRing, r.srShadow]],
  ["scrollbar-thin + scrollbar-thumb-red-500: 6dip red thumb; scrollbar-none: no bar; colour alone: regular bar", /^2[0-5]\d,\d{1,2},\d{1,2}$/.test(r.sbt[0]) && !/^2[0-5]\d,\d{1,2},\d{1,2}$/.test(r.sbt[1]) && !/^2[0-5]\d,\d{1,2},\d{1,2}$/.test(r.sbn) && /^2[0-5]\d,\d{1,2},\d{1,2}$/.test(r.sbc), [r.sbt, r.sbn, r.sbc]],
  ["col-span-full spans all grid-cols-3 tracks", r.gsf === 300, r.gsf],
  ["ring-offset-2: white gap, then the ring", r.roGap === "255,255,255" && /^(5[0-9]|[0-9]{1,2}),1[0-4][0-9],2[3-5][0-9]$/.test(r.roRing), [r.roGap, r.roRing]],
  ["min() via clamp()", r.mn === 40, r.mn],
  ["two-colour color-mix via morph()", /^12[0-9],0,12[0-9]$/.test(r.mix), r.mix],
  ["w-full + max-w-[200px] is limited (Sciter ignores max-width on % widths)", r.wmax === 200, r.wmax],
  ["w-full + sm:max-w-[150px] (responsive bound)", r.winW >= 640 ? r.wsm === 150 : r.wsm === r.winW, r.wsm],
  ["dialog pattern: fixed w-full sm:max-w-sm = 384px", r.winW >= 640 ? r.dlg === 384 : true, r.dlg],
  ["h-full fills the parent height", r.hfull === 60, r.hfull],
  ["w-full max-w-[120px] inside flex", r.wflex === 120, r.wflex],
  ["grid gap-4 stack: nested input fills the column", r.dgi === 268, r.dgi],
  ["grid gap-4 stack: -mx-4 -mb-4 footer spans the full width", r.dgf.w === 300 && r.dgf.left === 0, r.dgf],
  ["grid-cols-3 still overrides the implicit column", r.g3a === 100, r.g3a],
  ["padded grid stack keeps its padding (py-1.5 + border = 32px tall, not 24)", r.gpad[1] >= 30 && r.gpad[0] > 30, r.gpad],
  ["cards in grid-cols-3 (card header is a grid stack) keep their height", r.gcard >= 100, r.gcard],
  ["opacity modifier multiplies existing alpha (15% × 30% ≈ 4.5% white)", /^(1[0-3]|9),(1[0-3]|9),(1[0-3]|9)$/.test(r.amul), [r.amul, r.amulBox]],
  ["truncate as a flex item shows its text (not 0×0)", r.trf[0] > 100 && r.trf[1] > 10, r.trf],
  ["truncate as a flex item still truncates in a narrow row", r.trn === 80, r.trn],
  ["w-full in a padded flex row = content box (160px)", r.frw === 160, r.frw],
  ["nested calc ml-[calc(--spacing(2)-1px)] = 7px", r.nc === 7, r.nc],
  ["min-w-0 flex item keeps its natural width (not 0)", r.mw0 > 40, r.mw0],
  ["basis-1/2 in a flex-col parent sets the height (100 of 200)", r.bas[1] === 100, r.bas],
  ["inset-y-0 my-auto h-5 is centred (pixels: just above the untransformed top black, 15px below empty)", r.ctr[0] === "0,0,0" && r.ctr[1] !== "0,0,0", r.ctr],
  ["origin-bottom scale-50 shrinks toward the bottom centre", r.org[0] !== "0,0,0" && r.org[1] === "0,0,0", r.org],
  ["overflow-hidden card (flex-1) in a flex row keeps its content height", r.ovr > 100, r.ovr],
  ["overflow-hidden card in a grid keeps its content height", r.ovg > 80, r.ovg],
  ["flex-1 overflow-hidden region in a 200px column gets the remaining 170px", r.ovs === 170, r.ovs],
  ["flex-1 overflow-auto region in a 200px column gets 170px (so it scrolls)", r.ova === 170, r.ova],
  ["min-w-0 on a flex flex-col item keeps its natural width", r.mwc > 40, r.mwc],
  ["flex-col lg:flex stays a column (display:flex does not reset the direction)", r.nfx.top > 0 && r.nfx.left === 0, r.nfx],
  ["flex-wrap flex-col items-center items-stretch: children stacked and stretched", r.nia.top > r.nic.top && r.nic.w >= 360 && r.nia.w >= 360, [r.nic, r.nia]],
  ["self-start in an items-center row sits at the top, sibling stays centred", r.nss[0] === 0 && Math.abs(r.nss[1] - 22) <= 1, r.nss],
  ["w-full sm:w-auto in a flex row takes its content width", r.nwa < 100, r.nwa],
  ["line-clamp-1 on an inline-flex item stays on one line", r.nlc[1] <= 30 && r.nlc[0] > 100, r.nlc],
  ["absolute left-2 right-1 w-5 keeps its width", r.nabs.w === 20 && r.nabs.left === 8, r.nabs],
  ["absolute inset-y-0 h-full keeps the full height (no bottom:auto with % sizes)", r.nsbi === 256, r.nsbi],
  ["line-clamp-4 text-xs shows exactly 4 lines (64px)", r.nl4 === 64, r.nl4],
  ["aspect-square grid cell is square; aspect-video 320 wide is 180 tall", r.nsq[0] === r.nsq[1] && r.nsq[0] > 80 && r.nav === 180, [r.nsq, r.nav]],
  ["sr-only stays a 1px invisible box", r.sro[0] <= 1 && r.sro[1] <= 1 && /^0/.test(String(r.sro[2])), r.sro],
  ["self-auto keeps the items-center centring", r.sa === 24, r.sa],
  ["w-full inside a grid-cols-3 cell fills the cell", r.gw === 100, r.gw],
  ["w-full inside a padded flex-wrap row", r.fw === 268, r.fw],
  ["tr border-b is painted (via cells)", /^2[0-3][0-9],[0-9]{1,2},[0-9]{1,2}$/.test(r.tdb), r.tdb],
  ["translate-x-[calc(100%-2px)] moves the square by 14px (pixels: x+10 empty, x+18 black)", r.swl[0] !== "0,0,0" && r.swl[1] === "0,0,0", r.swl],
  ["oklch(1 0 0 / 50%) is half-white, not black", /^12[0-9],12[0-9],12[0-9]$/.test(r.ok), r.ok],
  ["absolute close button inside a fixed dialog", Math.abs(r.close[0] - 168) <= 1 && r.close[1] === 16, r.close],
  ["items-stretch keeps the child's own size-8", r.st === 32, r.st],
  ["gradient from/to", /linear-gradient/.test(r.grad) && /#FB2C36/i.test(r.grad), r.grad],
];
let failed = 0;
for (const [name, ok, got] of checks) { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  (got ${JSON.stringify(got)})`}`); }
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
