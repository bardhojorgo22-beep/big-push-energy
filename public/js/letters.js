// The channel's own lettering: letter skeletons on a 10-high grid, drawn with a fat stroke.
// One set gives the chunky extruded TV titles and, with a thin round stroke, Buck's marker-pen cue cards.
import { s } from "./dom.js";

const O = "M2.5 0Q5 0 5 2.5V7.5Q5 10 2.5 10T0 7.5V2.5Q0 0 2.5 0Z", S = "M4.9 0H2.3Q0 0 0 2.45T2.3 4.9H2.7Q5 4.9 5 7.45T2.7 10H.1";
const P = "M0 10V0H2.6Q5 0 5 2.8T2.6 5.6H0";
const G = { // letter: [width, skeleton]
  A: [6, "M-.5 11.8L3 -1.6L6.5 11.8M1.2 7.2H4.8"], B: [5.2, "M0 0H3Q4.9 0 4.9 2.4T3 4.8H0M3 4.8Q5.2 4.8 5.2 7.4T3 10H0V0"],
  C: [5, "M5 1.7Q4.7 0 2.5 0T0 2.5V7.5Q0 10 2.5 10T5 8.3"], D: [5, "M0 0H2.3Q5 0 5 2.7V7.3Q5 10 2.3 10H0Z"],
  E: [4.2, "M4.2 0H0V10H4.2M0 5H3.6"], F: [4, "M4 0H0V10M0 5H3.4"],
  G: [5, "M5 1.5Q4.6 0 2.5 0T0 2.5V7.5Q0 10 2.5 10T5 7.5V6.2H3.4"], H: [5, "M0 0V10M5 0V10M0 5H5"], I: [0, "M0 0V10"],
  J: [4, "M4 0V7.6Q4 10 2 10H0"], K: [5.4, "M0 0V10M5.8 -1.6L.6 5.6M2 3.8L6 11.8"], L: [3.8, "M0 0V10H3.8"],
  M: [7, "M0 11.6V-1L3.5 7.4L7 -1V11.6"], N: [5.2, "M0 11.6V-1.2L5.2 11.2V-1.6"], O: [5, O], P: [5, P], Q: [5, O + "M3 7L5.6 11"],
  R: [5.2, P + "M2.8 5.6L5.5 11.8"], S: [5, S], T: [5, "M-.2 0H5.2M2.5 0V10"], U: [5, "M0 0V7.5Q0 10 2.5 10T5 7.5V0"],
  V: [6, "M-.5 -1.6L3 11.8L6.5 -1.6"], W: [9, "M-.5 -1.6L2.2 11.2L4.5 .6L6.8 11.2L9.5 -1.6"], X: [5.4, "M-.5 -1.6L5.9 11.6M5.9 -1.6L-.5 11.6"],
  Y: [5.4, "M-.6 -1.6L2.7 5.6L6 -1.6M2.7 5.4V10"], Z: [4.8, "M0 0H4.6L.2 10H4.8"],
  0: [5, O], 1: [2, "M-.2 1.6L2 .2V10"], 2: [5, "M0 1.7Q.4 0 2.5 0T5 2.5Q5 4.2 3.4 5.8L.2 10H5"],
  3: [5, "M.2 0H2.4Q4.8 0 4.8 2.4T2.3 4.8M1.7 4.8H2.3Q5 4.8 5 7.4T2.4 10H0"], 4: [5.4, "M4 10V0L0 6.8H5.4"],
  5: [5, "M4.8 0H.4V4.6H2.4Q5 4.6 5 7.3T2.4 10H0"], 6: [5, "M4.5 0H2.5Q0 0 0 2.5V7.5Q0 10 2.5 10T5 7.3T2.5 4.7H0"],
  7: [5, "M0 0H4.8L1.8 11.6"], 8: [5, "M2.5 4.8Q.2 4.8 .2 2.4T2.5 0T4.8 2.4T2.5 4.8Q0 4.8 0 7.4T2.5 10T5 7.4T2.5 4.8Z"],
  9: [5, "M.5 10H2.5Q5 10 5 7.5V2.5Q5 0 2.5 0T0 2.7T2.5 5.3H5"],
  "!": [0, "M0 0V5.8M0 9.8V10"], "?": [5, "M0 2.5Q0 0 2.5 0T5 2.5T2.5 5V6M2.5 9.8V10"], ".": [0, "M0 9.8V10"], ",": [.8, "M.9 8.8L-.1 10.7"],
  "'": [0, "M0 0V1.8"], '"': [2.6, "M0 0V1.8M2.9 0V1.8"], "-": [2.6, "M0 5H2.6"], "+": [4.6, "M0 5H4.6M2.3 2.7V7.3"], ":": [0, "M0 3V3.2M0 9.6V9.8"],
  $: [5, "M4.7 1.6H2.3Q.1 1.6 .1 3.3T2.3 5H2.7Q4.9 5 4.9 6.7T2.7 8.4H.3M2.5 -3V1.5M2.5 8.5V13"], "%": [6, "M5.6 -1.4L.4 11.6M.2 .6V2M5.8 8V9.4"], "/": [4, "M0 11.8L4 -1.6"], "*": [3, "M0 1L3 4M3 1L0 4M1.5 .4V4.6"],
  "&": [5.6, "M5.6 10L1 3.4Q0 0 2.4 0T4 2.4Q4 4 1.6 5Q0 6 0 7.6Q0 10 2.6 10Q5 10 5.4 5.8"], "#": [5.4, "M1.6 0L.9 10M4.6 0L3.9 10M0 3.2H5.4M-.2 6.8H5.2"],
  "(": [1.6, "M1.6 0Q0 1.6 0 5T1.6 10"], ")": [1.6, "M0 0Q1.6 1.6 1.6 5T0 10"], "=": [4, "M0 3H4M0 7H4"], _: [4, "M0 10H4"], " ": [1.4, ""],
};
const FAT = 2.75, GAP = .75;

/** Upper-cases and maps to letters we can draw; returns null if the text needs a real font (another script). */
export function drawable(text) {
  const t = String(text).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[‘’`]/g, "'").replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, "-").replace(/…/g, "...").replace(/[\p{Extended_Pictographic}\ufe0f\u200d]/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
  return t && [...t].every((c) => G[c]) ? t : null;
}

const widthOf = (t, fat, gap) => [...t].reduce((w, c) => w + G[c][0] + fat + gap, -gap);

function skeleton(t, fat, gap) {
  let x = fat / 2, d = "";
  for (const c of t) {
    const [w, path] = G[c];
    d += shift(path, x);
    x += w + fat + gap;
  }
  return d;
}
const cache = new Map();
function shift(path, dx) { // moves a skeleton sideways, so a whole line is one path
  const key = path;
  let tokens = cache.get(key);
  if (!tokens) cache.set(key, tokens = [...path.matchAll(/([MLQTHVZ])([^MLQTHVZ]*)/g)].map((m) => [m[1], (m[2].match(/-?\d*\.?\d+/g) || []).map(Number)]));
  return tokens.map(([c, n]) => c + (c === "V" || c === "Z" ? n.join(" ") : c === "H" ? n.map((v) => r(v + dx)).join(" ") : n.map((v, i) => r(i % 2 ? v : v + dx)).join(" "))).join("");
}
const r = (n) => Math.round(n * 100) / 100;

/** Breaks words over at most `rows` lines so the longest line is as short as possible. */
export function balance(text, rows) {
  const words = text.split(" ");
  let best = [text], size = text.length;
  const go = (from, left, acc) => {
    if (left === 1 || from >= words.length - 1) {
      const lines = [...acc, words.slice(from).join(" ")].filter(Boolean), m = Math.max(...lines.map((l) => l.length));
      if (m < size - 1) [best, size] = [lines, m];
      return;
    }
    for (let i = from + 1; i <= words.length; i++) go(i, left - 1, [...acc, words.slice(from, i).join(" ")]);
  };
  if (words.length < 24) for (let k = 2; k <= rows; k++) go(0, k, []);
  return best;
}

let ids = 0;
/**
 * Title lettering centred on (0,0). Options: size (cap height), width (fits inside), rows, fill (colour or [top, middle, bottom]),
 * edge (outline colour), side (extrusion colour), depth, slant, anchor (start|middle), marker (thin pen strokes).
 */
export function lettering(text, { size = 40, width = 1e4, height = 1e4, rows = 1, fill = "#fff", edge = "#1a0b2e", side = null, depth = 0, slant = 0, anchor = "middle", marker = false, weight = 1 } = {}) {
  const g = s("g", { "aria-hidden": "true" });
  const t = drawable(text);
  if (!t) { // a script we have no letters for: use the system font, still fitted
    const label = [...String(text)].slice(0, 40).join(""), px = Math.min(size * 1.25, (width / Math.max(4, [...label].length)) * 1.5);
    const node = s("text", { "font-size": px, "font-weight": 900, "font-family": "Arial, sans-serif", "text-anchor": anchor, y: px * .35, fill: Array.isArray(fill) ? fill[0] : fill, stroke: marker ? null : edge, "stroke-width": px * .12, "paint-order": "stroke" });
    node.textContent = label;
    g.append(node);
    return g;
  }
  const fat = marker ? 1.15 : FAT * weight, gap = marker ? 1.5 : GAP, lines = rows > 1 ? balance(t, rows) : [t];
  const wide = Math.max(...lines.map((l) => widthOf(l, fat, gap))), lead = 10 + fat + (marker ? 3 : 2.1), tall = lead * lines.length;
  const k = Math.min(size / (10 + fat), width / (wide + 10 * Math.abs(slant)), height / tall), id = `lt${++ids}`;
  const defs = s("defs"), body = s("g", { transform: `scale(${r(k)}) skewX(${-slant * 45})`, fill: "none", "stroke-miterlimit": 3, "stroke-linecap": marker ? "round" : "square", "stroke-linejoin": marker ? "round" : "miter" });
  g.append(defs, body);
  lines.forEach((line, i) => {
    const w = widthOf(line, fat, gap), row = s("g", { transform: `translate(${anchor === "start" ? 0 : r(-w / 2)} ${r((i - (lines.length - 1) / 2) * lead - 5)})` }), d = skeleton(line, fat, gap);
    body.append(row);
    if (marker) return row.append(s("path", { d, stroke: fill, "stroke-width": fat }));
    const clip = (name, m) => defs.append(s("clipPath", { id: id + name + i }, s("rect", { x: -9, y: r(-fat / 2 - m), width: r(w + 18), height: r(10 + fat + 2 * m) })));
    const e = .85;
    clip("a", 0); clip("b", e);
    const layer = (colour, sw, c, dx = 0, dy = 0) => row.append(s("g", { transform: dx || dy ? `translate(${r(dx)} ${r(dy)})` : null }, s("path", { d, stroke: colour, "stroke-width": r(sw), "clip-path": `url(#${id + c + i})` })));
    if (depth) for (let n = 5; n > 0; n--) layer(n === 5 ? edge : side || edge, fat + 2 * e, "b", (depth * n) / 5, (depth * n) / 5);
    layer(edge, fat + 2 * e, "b");
    let paint = fill;
    if (Array.isArray(fill)) { // chrome-style fill with a hard horizon
      const [a, b, c] = fill;
      defs.append(s("linearGradient", { id: id + "g", gradientUnits: "userSpaceOnUse", x1: 0, y1: -1.4, x2: 0, y2: 11.4 },
        s("stop", { offset: 0, "stop-color": a }), s("stop", { offset: .5, "stop-color": b }), s("stop", { offset: .52, "stop-color": c ?? a }), s("stop", { offset: 1, "stop-color": a })));
      paint = `url(#${id}g)`;
    }
    layer(paint, fat, "a");
  });
  g.box = { width: wide * k, height: tall * k };
  return g;
}
