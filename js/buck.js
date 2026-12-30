// Buck Pushwell: the drawing and the puppet strings. The stage calls update(dt) while something moves.
import { s, art } from "./dom.js";
import { lettering } from "./letters.js";

const INK = "#2a0d24", TAN = "#f08c3e", TAN_DARK = "#c95f1e", PALE = "#ffd9b0", HAIR = "#ffe88a", HAIR_DARK = "#e0a92e", FUR = "#4a2410";
const L1 = 74, L2 = 70; // upper arm, forearm

// ---------- the sweater, knitted from the diff ----------
const MOTIFS = { // 15 x 11 stitches. r red, w white, k black, b brown, g green, y yellow
  look: ["bb...........bb", "b.b.b.....b.b.b", ".bbb.......bbb.", "...bb.bbb.bb...", "....bbbbbbb....", "...bwwbbbwwb...", "...bwkbbbkwb...", "....bbbbbbb....", "....bbrrrbb....", ".....brrrb.....", "......bbb......"],
  stop: ["....wwwwwww....", "...wwwwwwwww...", "...wkkwwwkkw...", "...wkkwwwkkw...", "...wwwwkwwww...", "....wwwwwww....", ".r...wkwkw...r.", "..rr.wkwkw.rr..", "....rr...rr....", "....rr...rr....", "..rr.......rr.."],
  calm: ["...............", "...k.....k.....", "...kk...kk.....", "...kkkkkkk....k", "...kwkkkwk....k", "...kkkrkkk....k", "...kkkkkkkkk..k", "....kkkkkkkkkk.", "....kkkkkkkkkk.", "....kk.kk.kk...", "..............."],
};
const YARN = { r: "#e0162b", w: "#fffdf4", k: "#241033", b: "#8a4b1c", g: "#0f9a45", y: "#ffd400", z: "#2b2fd0", c: "#ffeccb", p: "#ff7ac0" };
const COLS = 29, CELL = 6.6;

function knit(facts) {
  const rows = [], blank = () => Array(COLS).fill("c"), pad = (t) => [...t].map((c) => (c === "." ? "g2" : c));
  const files = (facts?.files ?? []).filter((f) => f.additions || f.deletions);
  const fileRow = (f) => {
    const row = blank(), sum = f.additions + f.deletions, n = Math.max(5, Math.min(COLS - 2, Math.round(4 + Math.log2(sum + 1) * 2.1)));
    let del = Math.round((n * f.deletions) / sum);
    if (f.deletions && !del) del = 1;
    if (f.additions && del === n) del = n - 1;
    const from = Math.floor((COLS - n) / 2);
    for (let i = 0; i < n; i++) row[from + i] = i < n - del ? "g" : "r";
    return row;
  };
  const zig = (a, b) => { for (let y = 0; y < 3; y++) rows.push(blank().map((_, x) => ([0, 1, 2, 1][x % 4] === y ? a : [0, 1, 2, 1][x % 4] > y ? b : "c"))); };
  rows.push(blank());
  zig("z", "p");
  for (let i = 0; i < 4; i++) rows.push(files[i] ? fileRow(files[i]) : blank().map((c, x) => ((x + i) % 4 ? c : "y")));
  rows.push(blank().map((_, x) => (x % 2 ? "z" : "w")));
  for (const line of MOTIFS[facts?.verdict] ?? MOTIFS.look) rows.push([..."zgygggw", ...[...line].map((c) => (c === "." ? "g" : c)), ..."wgggygz"]);
  rows.push(blank().map((_, x) => (x % 2 ? "w" : "z")));
  for (let i = 4; i < 8; i++) rows.push(files[i] ? fileRow(files[i]) : blank().map((c, x) => ((x + i) % 4 ? c : "r")));
  zig("r", "g");
  while (rows.length < 29) rows.push(blank().map((_, x) => (x % 2 ? "r" : "g")));
  const paths = {};
  rows.forEach((row, y) => row.forEach((c, x) => {
    const X = (x - COLS / 2) * CELL, Y = 2 + y * CELL;
    (paths[c] ??= []).push(`M${X.toFixed(1)} ${Y.toFixed(1)}l3.3 3.4 3.3-3.4v4.3l-3.3 3.4-3.3-3.4z`);
  }));
  const g = s("g", {}, s("rect", { x: -100, y: -4, width: 200, height: 200, fill: "#b98a5a" }));
  for (const [c, d] of Object.entries(paths)) g.append(s("path", { d: d.join(""), fill: YARN[c] ?? YARN.c }));
  return g;
}

const ribs = (w, h, n) => Array.from({ length: n }, (_, i) => `<path d="M${(-w / 2 + (w / n) * (i + .5)).toFixed(1)} 0v${h}" stroke="${i % 2 ? "#e0162b" : "#0f9a45"}" stroke-width="${(w / n).toFixed(1)}"/>`).join("");

const HANDS = { // drawn pointing along +x from the wrist at (0,0)
  open: `<path d="M-4-13C4-18 14-17 20-15L40-24C47-26 49-17 42-14L28-8 48-10C55-10 55-1 48-1L29-1 46 5C52 8 49 15 43 13L25 8 34 16C38 21 32 26 27 22L12 14C4 15-2 14-4 13Z"/><path d="M16-15C12-26 18-36 23-33 28-30 23-22 25-16" /><path class="f" d="M2 6C8 9 14 8 18 5" fill="none"/>`,
  point: `<path d="M-4-13C6-19 18-18 26-14L56-13C64-12 64-2 56-2L28-1C34 1 34 8 28 9 32 12 28 18 22 17 20 20 10 19 4 16L-4 13Z"/><path class="f" d="M28-1C22-2 18 0 17 3M28 9C22 9 19 9 17 10M10-15C10-24 18-27 21-22L24-15" fill="none"/>`,
  fist: `<path d="M-4-13C2-20 12-22 22-19 33-18 36-8 34 0 35 12 26 19 14 18 6 19 0 16-4 13Z"/><path class="f" d="M34-8C28-9 23-8 21-6M35 1C28 0 24 0 21 2M32 10C26 9 23 9 20 10M8-20C14-12 22-10 27-16" fill="none"/>`,
};

const ARM = (side) => `<g data-arm="${side}"><path data-n="o" fill="none" stroke="${INK}" stroke-width="55" stroke-linecap="butt" stroke-linejoin="round"/><path data-n="s" fill="none" stroke="#69bde0" stroke-width="47" stroke-linecap="round" stroke-linejoin="round"/><path data-n="p" fill="none" stroke="url(#plaid)" stroke-width="47" stroke-linecap="round" stroke-linejoin="round"/><g data-n="h"><g transform="translate(-14 0)"><rect x="-6" y="-21" width="22" height="42" rx="6" fill="${YARN.w}" stroke="${INK}" stroke-width="4"/><path d="M-1-19v38M5-19v38M11-19v38" stroke="#e0162b" stroke-width="3"/></g>${Object.entries(HANDS).map(([k, d]) => `<g data-hand="${k}" fill="${TAN}" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" transform="translate(6 0) scale(1 ${side === "l" ? -1 : 1})">${d}</g>`).join("")}</g></g>`;

const BODY = `
<g data-n="torso">
  <path d="M-32-4C-60 6-96 6-108 44L-118 200H118L108 44C96 6 60 6 32-4Z" fill="#69bde0" stroke="${INK}" stroke-width="5"/>
  <path d="M-32-4C-60 6-96 6-108 44L-118 200H118L108 44C96 6 60 6 32-4Z" fill="url(#plaid)"/>
  <g data-n="sweater" clip-path="url(#chest)"></g>
  <path d="M-46-2L-88 60-94 200M46-2L88 60 94 200" stroke="${INK}" stroke-width="5" fill="none"/>
  <g stroke="${INK}" stroke-width="4" stroke-linejoin="round" fill="#3f8fc0"><path d="M-42-6L-72 2-108 40-94 47-104 62-90 134-84 62Z"/><path d="M42-6L72 2 108 40 94 47 104 62 90 134 84 62Z"/></g>
  <g fill="url(#plaid)" opacity=".7"><path d="M-42-6L-72 2-108 40-94 47-104 62-90 134-84 62Z"/><path d="M42-6L72 2 108 40 94 47 104 62 90 134 84 62Z"/></g>
  <g data-n="bulbs"></g>
  <g transform="translate(-62 118) rotate(-7)"><rect x="-23" y="-13" width="46" height="26" rx="3" fill="#fff" stroke="${INK}" stroke-width="3"/><rect x="-23" y="-13" width="46" height="9" fill="#e0162b"/><g data-n="tag"></g></g>
  <g transform="translate(0 -14)"><path d="M-37-9Q0 6 37-9L41 13Q0 33-41 13Z" fill="#0f9a45" stroke="${INK}" stroke-width="5"/><g clip-path="url(#neck)"><g transform="translate(0 -12)">${ribs(84, 44, 13)}</g></g><path d="M-37-9Q0 6 37-9L41 13Q0 33-41 13Z" fill="none" stroke="${INK}" stroke-width="4.5"/></g>
</g>`;

const CURLS = [[-72,-162,1.05],[-44,-196,1],[-2,-196,1.15],[40,-196,1],[76,-168,1],[-34,-152,1.1],[8,-154,1],[44,-150,1.05],[-62,-124,.8],[66,-122,.85],[-14,-122,.7],[24,-124,.7]].map(([x, y, k], i) => `<path transform="translate(${x} ${y}) rotate(${i * 77}) scale(${k})" d="M0 0C5-3 7 4 1 7-8 9-13-2-7-9 2-17 17-10 16 4"/>`).join("");
const HEAD = `
<g data-n="head">
  <path d="M-26-12V6H26V-12Z" fill="${TAN_DARK}"/>
  <g fill="${TAN}" stroke="${INK}" stroke-width="4.5"><path d="M-55-84C-74-92-76-62-56-58Z"/><path d="M55-84C74-92 76-62 56-58Z"/></g>
  <path d="M-56-104C-61-56-60-26-36-2Q-18 14 0 14T36-2C60-26 61-56 56-104Q52-144 0-146-52-144-56-104Z" fill="${TAN}" stroke="${INK}" stroke-width="5"/>
  <path d="M-54-104C-48-112 48-112 54-104 50-142 26-143.500 0-143.500S-50-142-54-104Z" fill="${PALE}"/>
  <path d="M-22-136q12-7 26-4" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>
  <path d="M4-144c-4-14 8-14 4-26" stroke="${INK}" stroke-width="2.500" fill="none"/>
  <g transform="translate(26 -126) rotate(20)" fill="#fff" stroke="#b9a58c" stroke-width="1.500"><rect x="-14" y="-4" width="28" height="8"/><rect x="-4" y="-12" width="8" height="24"/></g>
  <path d="M55-100C59-56 58-28 35-3Q24 9 6 12C34-8 42-40 38-100Z" fill="${TAN_DARK}" opacity=".75"/>
  <path d="M-8 6Q0 0 8 6" stroke="${TAN_DARK}" stroke-width="4" fill="none" stroke-linecap="round"/>
  <g fill="#ff6a4d" opacity=".55"><ellipse cx="-41" cy="-56" rx="12" ry="8"/><ellipse cx="41" cy="-56" rx="12" ry="8"/></g>
  <g stroke="${TAN_DARK}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M-36-66q12 8 24 1M36-66q-12 8-24 1"/></g>
  <g data-n="eyes"><g fill="#fff" stroke="${INK}" stroke-width="4"><ellipse cx="-23" cy="-86" rx="16" ry="17"/><ellipse cx="23" cy="-86" rx="16" ry="17"/></g>
    <g data-n="pupils"><circle cx="-23" cy="-86" r="6.500" fill="#1467c8"/><circle cx="23" cy="-86" r="6.500" fill="#1467c8"/><circle cx="-23" cy="-86" r="3.600" fill="${INK}"/><circle cx="23" cy="-86" r="3.600" fill="${INK}"/><circle cx="-25" cy="-89" r="1.800" fill="#fff"/><circle cx="21" cy="-89" r="1.800" fill="#fff"/></g>
    <path data-n="lidl" fill="${TAN}" stroke="${INK}" stroke-width="3.500"/><path data-n="lidr" fill="${TAN}" stroke="${INK}" stroke-width="3.500"/></g>
  <g data-n="glasses" fill="#bfe8ff" fill-opacity=".45" stroke="#d4a017" stroke-width="4"><path d="M-46-84h34v8q-17 22-34 0zM46-84h-34v8q17 22 34 0zM-12-82h24"/></g>
  <path data-n="mouth" fill="#5a0a1c" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path data-n="tongue" fill="#ff6f86"/>
  <path data-n="teeth" fill="#fffef6"/><path data-n="gaps" fill="none" stroke="#cfd6e4" stroke-width="1.600"/>
  <path data-n="lip" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M-10-72C-20-54-14-48 0-48S20-54 10-72" fill="${TAN}" stroke="${INK}" stroke-width="4.500" stroke-linecap="round"/><ellipse cx="-4" cy="-58" rx="5" ry="4" fill="#ffc48d"/>
  <g data-n="tache"><path d="M0-51C-14-57-32-54-43-42-52-32-62-33-64-44-76-28-62-10-42-17-24-22-12-28 0-35 12-28 24-22 42-17 62-10 76-28 64-44 62-33 52-32 43-42 32-54 14-57 0-51Z" fill="${FUR}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M-52-24Q-34-24-12-42M52-24Q34-24 12-42" stroke="#8a4b1c" stroke-width="3" fill="none" stroke-linecap="round"/></g>
  <path data-n="browl" d="M-20-6Q0-16 20-3L18 7Q0-5-19 5Z" fill="${FUR}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path data-n="browr" d="M20-6Q0-16-20-3L-18 7Q0-5 19 5Z" fill="${FUR}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
  <g data-n="sweat" fill="#9fe4ff" stroke="#1c6fb0" stroke-width="2.500"><path data-drop="0" d="M-46-100c-6 9-7 14 0 15 7-1 6-6 0-15z"/><path data-drop="1" d="M48-108c-6 9-7 14 0 15 7-1 6-6 0-15z"/><path data-drop="2" d="M-6-122c-5 8-6 12 0 13 6-1 5-5 0-13z"/></g>
  <g data-n="sign" display="none" transform="translate(0 -142)"><g data-n="board"><path d="M-46-22L-26 6M46-22L26 6M-46-14H46" stroke="${INK}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M-46-22L-26 6M46-22L26 6M-46-14H46" stroke="#c8cede" stroke-width="3.500" fill="none" stroke-linecap="round"/><rect x="-90" y="-84" width="180" height="66" rx="3" fill="#fffef4" stroke="${INK}" stroke-width="5"/><rect x="-84" y="-78" width="168" height="54" fill="none" stroke="#e0162b" stroke-width="3"/><g fill="#ffd400" stroke="${INK}" stroke-width="2.500"><circle cx="-90" cy="-84" r="6"/><circle cx="90" cy="-84" r="6"/><circle cx="-90" cy="-18" r="6"/><circle cx="90" cy="-18" r="6"/></g></g></g>
  <g data-n="wig"><g transform="translate(0 -9)">
    <path d="M-62-70C-84-84-92-116-80-138-104-150-98-190-70-196-66-226-26-238-4-222 26-244 72-226 74-198 104-192 104-152 82-138 94-116 84-84 62-70 66-92 60-108 50-114 30-104 14-112 6-122-6-106-34-102-50-114-60-108-66-92-62-70Z" fill="${HAIR}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-80-138C-66-132-54-136-46-148M-70-196C-52-198-40-188-38-172M-4-222C8-212 10-196 0-184M74-198C56-198 46-188 46-172M82-138C68-134 56-138 50-150M-50-114C-40-124-36-134-38-146M6-122C16-134 32-136 44-130" fill="none" stroke="${HAIR_DARK}" stroke-width="5" stroke-linecap="round"/>
    <g fill="none" stroke="${HAIR_DARK}" stroke-width="5" stroke-linecap="round">${CURLS}</g>
    <path d="M-62-178C-54-194-38-204-22-204M20-212C36-216 50-210 58-198M-80-116Q-82-100-70-88" fill="none" stroke="#fffbe0" stroke-width="7" stroke-linecap="round"/>
    <path d="M54-190l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="#fff" stroke="${INK}" stroke-width="2.500"/>
  </g></g>
  <g data-n="mic" fill="none"><path d="M-60-74C-104-150-70-206 0-208S104-150 60-74" stroke="${INK}" stroke-width="0"/><path d="M62-66C70-34 56-16 36-14" stroke="${INK}" stroke-width="6"/><circle cx="60" cy="-72" r="14" fill="#33313f" stroke="${INK}" stroke-width="4"/><circle cx="60" cy="-72" r="6" fill="#e0162b"/><ellipse cx="33" cy="-13" rx="9" ry="8" fill="#1b1a24" stroke="${INK}" stroke-width="3"/><path d="M29-17q3-2 6 0" stroke="#7b7990" stroke-width="2"/></g>
</g>`;

const DEFS = `<defs>
  <pattern id="plaid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M0 7H30M7 0V30" stroke="#ffe04d" stroke-width="4" opacity=".85"/><path d="M0 21H30M21 0V30" stroke="#d6339a" stroke-width="7" opacity=".5"/><path d="M0 14H30M14 0V30" stroke="#fff" stroke-width="1.500" opacity=".8"/></pattern>
  <clipPath id="chest"><path d="M-46-4L-88 60-94 200H94L88 60 46-4Z"/></clipPath>
  <clipPath id="neck"><path d="M-37-9Q0 6 37-9L41 13Q0 33-41 13Z"/></clipPath></defs>`;

// Where hands go, relative to the bottom of the neck. l/r: [x, y, hand, wrist angle in degrees]
export const POSES = {
  present: { l: [-158, 60, "open", 196], r: [172, 52, "point", 6] },
  hype: { l: [-150, -92, "open", 250], r: [150, -98, "open", -70], brow: 1, rot: -2 },
  slam: { l: [-150, -40, "fist", 230], r: [92, 148, "fist", 70], brow: -1, rot: 4 },
  me: { l: [-66, 118, "fist", 10], r: [176, 30, "open", -20], brow: .6, rot: 3 },
  viewer: { l: [-150, 120, "fist", 190], r: [120, 80, "point", 30], brow: -.6, rot: -4 },
  wow: { l: [-92, -36, "open", -80], r: [92, -36, "open", -100], brow: 1.3 },
  secret: { l: [-96, 148, "fist", 60], r: [74, -34, "open", -112], brow: .4, rot: -7, look: [6, 1], x: -8 },
  legal: { l: [-70, 96, "fist", 10], r: [76, 124, "point", 190], brow: .2, rot: 1, look: [-3, 6], lid: .4, glasses: true },
  worry: { l: [-104, 150, "fist", 70], r: [30, 16, "fist", 200], brow: 1.1, tilt: 1, rot: 3, look: [-6, 0] },
  bored: { l: [-112, 152, "fist", 60], r: [50, 14, "fist", -150], brow: -.4, lid: .5, rot: 7, x: 6, look: [3, 3] },
  shrug: { l: [-142, 40, "open", 215], r: [142, 40, "open", -35], brow: .5, lid: .4, rot: -5 },
  rest: { l: [-104, 146, "fist", 50], r: [104, 146, "fist", 130], brow: 0 },
  card: { l: [-134, 74, "fist", -6], r: [150, 80, "fist", 184], brow: 1, tilt: .6 },
};

export function makeBuck() {
  const root = s("g", {});
  root.append(art(DEFS + BODY + ARM("l") + HEAD + `<g data-n="paper"><g transform="translate(-34 104) rotate(-8)"><rect x="-30" y="-38" width="60" height="78" fill="#fffdf2" stroke="${INK}" stroke-width="4"/><path d="M-22-26h44M-22-18h40M-22-10h44M-22-2h36M-22 6h44M-22 14h30M-22 22h44M-22 30h20" stroke="#8d889b" stroke-width="3"/></g></g><g data-n="card"></g>` + ARM("r")));
  const n = {};
  root.querySelectorAll("[data-n]").forEach((e) => { if (!e.closest("[data-arm]")) n[e.dataset.n] = e; });
  const arms = {};
  root.querySelectorAll("[data-arm]").forEach((a) => { const o = { g: a }; a.querySelectorAll("[data-n]").forEach((e) => (o[e.dataset.n] = e)); o.hands = [...a.querySelectorAll("[data-hand]")]; arms[a.dataset.arm] = o; });
  n.tag.append(lettering("Buck", { size: 12, width: 40, fill: INK, edge: "none" }));
  n.tag.setAttribute("transform", "translate(0 4)");

  // what the hair was hiding: he rents out his head
  const ad = lettering("Your ad here", { size: 25, width: 154, fill: "#e0162b", edge: "none" }), rate = lettering("Low rates, high forehead", { size: 11, width: 154, fill: INK, edge: "none" });
  ad.setAttribute("transform", "translate(0 -58)"); rate.setAttribute("transform", "translate(0 -35)"); n.board.append(ad, rate);

  // string lights over the shoulders of the sweater
  const bulbs = [[-52, 36], [-28, 50], [0, 55], [28, 50], [52, 36]].map(([x, y], i) => s("ellipse", { cx: x, cy: y + 6, rx: 4.6, ry: 6.5, fill: ["#ffd400", "#ff2f92", "#2ee6ff", "#ff5a1f", "#7dff4a"][i], stroke: INK, "stroke-width": 2 }));
  n.bulbs.append(s("path", { d: "M-66 18Q-40 52 0 54T66 18", fill: "none", stroke: INK, "stroke-width": 2.5 }), ...bulbs);

  const cur = { lx: -104, ly: 146, la: 50, rx: 104, ry: 146, ra: 130, rot: 0, x: 0, y: 0, brow: 0, tilt: 0, lid: 0, px: 0, py: 0, open: 0, wide: 1, bl: 1, br: -1 };
  const want = { ...cur }, wig = { on: true, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, bob: 0, vb: 0 };
  let hands = ["fist", "fist"], blink = 0, clock = 0, sweat = 0, hit = 0, hitDir = 1, tired = 0;

  const show = (el, v) => el.setAttribute("display", v ? "inline" : "none");
  function arm(a, sx, sy, x, y, ang, bend) {
    let dx = x - sx, dy = y - sy, d = Math.hypot(dx, dy) || 1;
    const m = Math.min(d, L1 + L2 - 1);
    dx *= m / d; dy *= m / d; d = m;
    const k = Math.max(.12, Math.sqrt(Math.max(0, L1 * L1 - ((d * d + L1 * L1 - L2 * L2) / (2 * d)) ** 2)) / d), t = (d * d + L1 * L1 - L2 * L2) / (2 * d * d);
    const ex = sx + dx * t - dy * k * bend, ey = sy + dy * t + dx * k * bend, hx = sx + dx, hy = sy + dy;
    const p = `M${sx} ${sy}Q${ex.toFixed(1)} ${ey.toFixed(1)} ${hx.toFixed(1)} ${hy.toFixed(1)}`;
    // softer than a straight elbow, reads as cloth
    const c = `M${sx} ${sy}L${ex.toFixed(1)} ${ey.toFixed(1)}L${hx.toFixed(1)} ${hy.toFixed(1)}`;
    for (const e of [a.s, a.p]) e.setAttribute("d", k > .5 ? p : c);
    const q = 20 / (Math.hypot(ex - sx, ey - sy) || 1); // the ink starts a little way down the sleeve
    a.o.setAttribute("d", `M${(sx + (ex - sx) * q).toFixed(1)} ${(sy + (ey - sy) * q).toFixed(1)}` + (k > .5 ? p : c).slice(`M${sx} ${sy}`.length));
    a.h.setAttribute("transform", `translate(${hx.toFixed(1)} ${hy.toFixed(1)}) rotate(${ang.toFixed(1)}) translate(14 0)`);
  }

  const api = {
    root, n, wig,
    pose(name) {
      const p = POSES[name] ?? POSES.rest;
      [want.lx, want.ly, , want.la] = p.l; [want.rx, want.ry, , want.ra] = p.r;
      // elbows hang down for raised or stretched arms and stick out when the hand is low and close
    want.bl = p.l[1] - 42 > (-94 - p.l[0]) * .9 && p.l[1] > 42 ? 1 : -1; want.br = p.r[1] - 42 > (p.r[0] - 94) * .9 && p.r[1] > 42 ? -1 : 1;
    hands = [p.l[2], p.r[2]];
      Object.assign(want, { rot: p.rot ?? 0, x: p.x ?? 0, brow: p.brow ?? 0, tilt: p.tilt ?? 0, lid: Math.max(p.lid ?? 0, tired), px: p.look?.[0] ?? 0, py: p.look?.[1] ?? 0 });
      show(n.glasses, !!p.glasses); show(n.paper, !!p.glasses); show(n.card, name === "card");
      for (const [i, k] of ["l", "r"].entries()) arms[k].hands.forEach((e) => show(e, e.dataset.hand === hands[i]));
    },
    /** 0..1 loudness for the mouth */
    talk(v, wide = 1) { want.open = v; want.wide = wide; },
    blink() { blink = .16; },
    sweat(level) { sweat = level; show(n.sweat, level > 0); },
    tired(v) { tired = v; },
    flinch(dir = 1) { hit = 1; hitDir = dir; wig.vb += 260; },
    look(x, y) { want.px = x; want.py = y; },
    dress(facts) { n.sweater.replaceChildren(knit(facts)); },
    card(text, small) {
      const g = s("g", { transform: "translate(0 54) rotate(-2)" }, s("rect", { x: -98, y: -58, width: 196, height: 116, rx: 3, fill: "#fffef4", stroke: INK, "stroke-width": 5 }));
      const a = lettering(text, { marker: true, size: 40, width: 158, height: small ? 74 : 94, rows: 3, fill: "#1a1020" });
      if (small) a.setAttribute("transform", "translate(0 -14)");
      g.append(a);
      if (small) { const b = lettering(small, { marker: true, size: 15, width: 168, fill: "#d3122a" }); b.setAttribute("transform", "translate(0 40)"); g.append(b); }
      n.card.replaceChildren(g);
    },
    wigOff(dir = 1) { if (!wig.on) return; wig.on = false; show(n.sign, true); Object.assign(wig, { vx: 190 * dir, vy: -330, va: 260 * dir }); },
    wigOn() { show(n.sign, false); Object.assign(wig, { on: true, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0 }); },
    /** true while a loose wig is still flying */
    get flying() { return !wig.on && wig.y < 420; },
    update(dt, still) {
      clock += dt;
      const e = 1 - Math.exp(-dt * 11), f = 1 - Math.exp(-dt * 24);
      for (const k in cur) cur[k] += (want[k] - cur[k]) * (still ? 1 : k === "open" || k === "wide" ? f : e);
      blink = Math.max(0, blink - dt); hit = Math.max(0, hit - dt * 2.2);
      const beat = still ? 0 : cur.open, bob = -beat * 7 + (still ? 0 : Math.sin(clock * 2) * 1.2), rot = cur.rot + (still ? 0 : Math.sin(clock * 9) * beat * 2.2 + hit * 13 * hitDir);
      n.head.setAttribute("transform", `translate(${(cur.x + hit * 10 * hitDir).toFixed(2)} ${bob.toFixed(2)}) rotate(${rot.toFixed(2)})`);
      n.torso.setAttribute("transform", `translate(0 ${(-beat * 2).toFixed(2)})`);
      const jig = still ? 0 : beat * 9;
      arm(arms.l, -94, 42, cur.lx - jig * .3, cur.ly - jig, cur.la - jig, cur.bl);
      arm(arms.r, 94, 42, cur.rx + jig * .3, cur.ry - jig, cur.ra + jig, cur.br);

      // mouth: a wide salesman grin that opens downwards
      const o = Math.max(0, cur.open), w = (30 + 6 * cur.wide - o * 7), top = -37, low = top + 7 + o * 38, up = top + 3;
      n.mouth.setAttribute("d", `M${-w} ${top}Q0 ${up + 6} ${w} ${top}Q${w * .8} ${low + 3} 0 ${low + 4}T${-w} ${top}Z`);
      const th = Math.min(13, 5 + o * 14);
      n.teeth.setAttribute("d", `M${-w + 2} ${top + 1}Q0 ${up + 6} ${w - 2} ${top + 1}Q${w * .8} ${top + th + 2} 0 ${top + th + 3}T${-w + 2} ${top + 1}Z`);
      n.gaps.setAttribute("d", [-.6, -.3, 0, .3, .6].map((q) => `M${(q * w).toFixed(1)} ${top + 2}v${th}`).join(""));
      n.tongue.setAttribute("d", o > .3 ? `M${-w * .55} ${low - 2}Q0 ${low - 16 * o} ${w * .55} ${low - 2}Q0 ${low + 5} ${-w * .55} ${low - 2}Z` : "M0 0");
      n.lip.setAttribute("d", `M${-w} ${top}Q${-w * .8} ${low + 3} 0 ${low + 4}T${w} ${top}`);
      n.tache.setAttribute("transform", `translate(0 ${(-o * 5).toFixed(1)}) rotate(${(still ? 0 : Math.sin(clock * 13) * o * 3).toFixed(1)} 0 -40)`);

      const lid = Math.max(cur.lid, blink > 0 ? 1 : 0, hit > .55 ? .9 : 0), y = -17 + 34 * lid, x = Math.sqrt(Math.max(0, 1 - (y / 17) ** 2)) * 16;
      for (const [el, cx] of [[n.lidl, -23], [n.lidr, 23]]) el.setAttribute("d", lid < .04 ? "M0-86" : `M${(cx - x).toFixed(1)} ${(-86 + y).toFixed(1)}A16 17 0 ${lid > .5 ? 1 : 0} 1 ${(cx + x).toFixed(1)} ${(-86 + y).toFixed(1)}Z`);
      n.pupils.setAttribute("transform", `translate(${cur.px.toFixed(1)} ${cur.py.toFixed(1)})`);
      const by = -110 - cur.brow * 9 - beat * 5;
      n.browl.setAttribute("transform", `translate(-25 ${by.toFixed(1)}) rotate(${(-cur.tilt * 20 + (cur.brow < 0 ? 16 : 0)).toFixed(1)})`);
      n.browr.setAttribute("transform", `translate(25 ${(by - (cur.brow > .3 && !cur.tilt ? 4 : 0)).toFixed(1)}) rotate(${(cur.tilt * 20 - (cur.brow < 0 ? 16 : 0)).toFixed(1)})`);

      if (wig.on) { // springy hair
        wig.vb += (-wig.bob * 190 - wig.vb * 9 - beat * 90) * dt;
        wig.bob = still ? 0 : wig.bob + wig.vb * dt;
        const k = Math.max(-12, Math.min(26, wig.bob));
        n.wig.setAttribute("transform", `translate(0 ${(-k * .5).toFixed(1)}) rotate(${(k * .35).toFixed(1)} 0 -110)`);
      } else if (wig.y < 420) {
        wig.vy += 900 * dt; wig.x += wig.vx * dt; wig.y += wig.vy * dt; wig.a += wig.va * dt;
        n.wig.setAttribute("transform", `translate(${wig.x.toFixed(1)} ${wig.y.toFixed(1)}) rotate(${wig.a.toFixed(1)} 0 -150)`);
      }
      show(n.wig, wig.on || wig.y < 420);
      if (sweat) n.sweat.querySelectorAll("path").forEach((d, i) => {
        const p = still ? .3 : (clock * .55 + i * .37) % 1;
        d.setAttribute("transform", `translate(${[-3, 3, 1][i] * p * 3} ${(p * 62).toFixed(1)})`); d.setAttribute("opacity", p > .85 ? ((1 - p) * 6.6).toFixed(2) : 1);
      });
      bulbs.forEach((b, i) => b.setAttribute("fill-opacity", still || Math.floor(clock * 1.1 + i * .5) % 2 ? 1 : .45));
    },
  };
  api.pose("rest"); api.sweat(0); api.dress(null);
  return api;
}
