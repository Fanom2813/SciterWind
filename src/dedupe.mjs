// Drop from a screen's style set what the shell's set (on <body>) already ships.
//
// The engine rule this relies on (verified): a nested set beats an outer set whatever the specificity,
// and outer rules still apply inside it. So moving a rule "out" makes it lose to every rule that stays in
// the screen. That is only safe if nothing left in the screen used to lose to it on the same property;
// otherwise it stays. Rules move whole: splitting one changes how its declarations cascade.

import postcss from "postcss";
import parser from "postcss-selector-parser";

const SIDES = ["top", "right", "bottom", "left"];
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"];

/** The longhands a property writes, so `margin` and `margin-top` count as the same slot. */
export function longhands(prop) {
  let m;
  if (prop.startsWith("--")) return [prop];
  // In Sciter these all end up in the element's flow: an inner `display: flex` resets an outer
  // `flex-direction: column` (seen in the demo), so they compete as one slot.
  if (/^(display|flow|flex-direction|flex-wrap|flex-flow|gap|row-gap|column-gap|border-spacing|grid(-.*)?|columns|column-count)$/.test(prop)) return ["layout"];
  if ((m = /^(margin|padding)(?:-(top|right|bottom|left))?$/.exec(prop))) return (m[2] ? [m[2]] : SIDES).map((s) => `${m[1]}-${s}`);
  if ((m = /^border(?:-(top|right|bottom|left))?(?:-(width|style|color))?$/.exec(prop)))
    return (m[1] ? [m[1]] : SIDES).flatMap((s) => (m[2] ? [m[2]] : ["width", "style", "color"]).map((p) => `border-${s}-${p}`));
  if ((m = /^border(?:-(top|bottom)-(left|right))?-radius$/.exec(prop))) return m[1] ? [`radius-${m[1]}-${m[2]}`] : CORNERS.map((c) => `radius-${c}`);
  // other shorthands: everything under the same first word is treated as one slot (conservative)
  if ((m = /^(font|background|outline|transition|animation|text-decoration|overflow|flex|list-style|mask|fill|stroke)(-|$)/.exec(prop))) return [m[1]];
  if (prop === "line-height") return ["font"];
  return [prop];
}

/** Specificity as one number, plus what the subject requires (tag, pseudo-element, exact attributes). */
export function analyse(selector) {
  let ids = 0, classes = 0, tags = 0;
  const add = (node) => {
    if (node.type === "id") ids++;
    else if (node.type === "class" || node.type === "attribute") classes++;
    else if (node.type === "tag") tags++;
    else if (node.type === "pseudo") {
      if (node.value === ":where") return;
      if (/^:(not|is|has)$/.test(node.value)) return void node.nodes?.[0]?.each(add);
      if (node.value.startsWith("::")) tags++; else classes++;
    }
  };
  const subject = { tag: null, pseudo: "", attrs: new Map() };
  parser((root) => {
    const nodes = root.first.nodes;
    nodes.forEach(add);
    let start = 0;
    nodes.forEach((n, i) => { if (n.type === "combinator") start = i + 1; });
    for (const n of nodes.slice(start)) {
      if (n.type === "tag") subject.tag = n.value.toLowerCase();
      else if (n.type === "pseudo" && n.value.startsWith("::")) subject.pseudo = n.value;
      else if (n.type === "attribute" && n.operator === "=") subject.attrs.set(n.attribute, n.value);
    }
  }).processSync(selector);
  return { spec: ids * 1e6 + classes * 1e3 + tags, ...subject };
}

const mayShareElement = (a, b) => a.pseudo === b.pseudo && !(a.tag && b.tag && a.tag !== b.tag) &&
  [...a.attrs].every(([k, v]) => !b.attrs.has(k) || b.attrs.get(k) === v);

/** One entry per (media, selector, declaration block), in cascade order. A rule is moved whole or not at all. */
function entries(root) {
  const out = [], cache = new Map();
  root.walkRules((rule) => {
    const media = [];
    for (let p = rule.parent; p && p.type !== "root"; p = p.parent) {
      if (p.type === "atrule" && /keyframes$/.test(p.name)) return;
      if (p.type === "atrule" && p.name === "media") media.unshift(p.params);
    }
    const decls = rule.nodes.filter((d) => d.type === "decl");
    const values = new Map(); // slot -> what this rule writes there
    for (const d of decls) for (const s of longhands(d.prop)) values.set(s, `${values.get(s) || ""}${d.prop}:${d.value};`);
    const body = decls.map((d) => `${d.prop}:${d.value}${d.important ? "!" : ""}`).join(";");
    for (const selector of rule.selectors) {
      if (!cache.has(selector)) cache.set(selector, analyse(selector));
      out.push({ rule, selector, info: cache.get(selector), values, order: out.length, important: decls.some((d) => d.important), key: `${media.join("&")}|${selector}|${body}` });
    }
  });
  return out;
}

/**
 * `screenCss` without the rules `shellCss` already provides. All arguments are `@set` files.
 * `between` are the sets that can sit between the two (screens that load this one): what they keep also
 * beats the shell, so it counts like a rule that stays.
 */
export function dedupe(screenCss, shellCss, between = []) {
  const shell = new Map(entries(postcss.parse(shellCss)).map((e) => [e.key, e.order]));
  const root = postcss.parse(screenCss), all = entries(root);
  const kept = new Set(), queue = [], bySlot = new Map();
  const keep = (e) => { if (!kept.has(e)) { kept.add(e); queue.push(e); } };
  for (const e of all) for (const s of e.values.keys()) (bySlot.get(s) || bySlot.set(s, []).get(s)).push(e);
  // !important does not move: it orders differently across sets
  for (const e of all) if (!shell.has(e.key) || e.important) keep(e);
  const loses = (a, b) => a.info.spec < b.info.spec || (a.info.spec === b.info.spec && a.order < b.order);
  // two rules that both move must keep their order: the shell file may list them the other way round
  for (const [slot, list] of bySlot) for (const a of list) for (const b of list) {
    if (a.order < b.order && a.info.spec === b.info.spec && a.values.get(slot) !== b.values.get(slot) && shell.get(a.key) > shell.get(b.key) && mayShareElement(a.info, b.info)) { keep(a); keep(b); }
  }
  const own = new Set(all.map((e) => e.key));
  for (const css of between) {
    const middle = entries(postcss.parse(css)), covers = new Set(middle.map((e) => e.key));
    for (const e of all) if (covers.has(e.key)) queue.push({ ...e, covers });
    // a host's element-less rules (`*`, tags) reach this screen even though it never names them
    for (const e of middle) if (!own.has(e.key) && e.info.spec < 1000) queue.push({ ...e, order: -1, covers });
  }
  while (queue.length) {
    const k = queue.pop();
    for (const [slot, value] of k.values) for (const r of bySlot.get(slot) || []) {
      // (a rule the host also holds is already ordered correctly inside the host)
      if (!kept.has(r) && !k.covers?.has(r.key) && loses(k, r) && r.values.get(slot) !== value && mayShareElement(k.info, r.info)) keep(r);
    }
  }
  const selectors = new Map(); // rule -> selectors that stay
  for (const e of all) { const list = selectors.get(e.rule) || selectors.set(e.rule, []).get(e.rule); if (kept.has(e)) list.push(e.selector); }
  for (const [rule, list] of selectors) { if (!list.length) rule.remove(); else if (list.length !== rule.selectors.length) rule.selectors = list; }
  root.walkAtRules("media", (at) => { if (!at.nodes.length) at.remove(); });
  return root.toString().trim() + "\n";
}
