// The studio, the product on its stand, and the on-screen graphics.
import { s, art, clean, plural } from "./dom.js";
import { lettering, drawable } from "./letters.js";

const INK = "#2a0d24";
export const MOOD = { // each verdict is a different show
  look: { bands: ["#1417a8", "#2b1fc0", "#5522cc", "#8424cc", "#b526bd", "#dd2aa2", "#f53d7e", "#ff6a55", "#ff9a3c", "#ffc93a"], ray: "#fff36b", curtain: ["#d11a8a", "#ff6ac0", "#7d0f5c"] },
  stop: { bands: ["#2b0210", "#48040f", "#6d0711", "#930b12", "#b71213", "#d42015", "#ea3a17", "#f8601c", "#ff8a24", "#ffb534"], ray: "#ffcf1f", curtain: ["#6d0a12", "#c8323a", "#3a040a"] },
  calm: { bands: ["#8a8f6a", "#979a70", "#a4a578", "#b1b081", "#bdba8b", "#c8c496", "#d2cda2", "#dbd6af", "#e4debc", "#ece7ca"], ray: "#f7f2d6", curtain: ["#7f8c78", "#aab59f", "#59634f"] },
};

export function paintSet(svg, verdict) {
  const m = MOOD[verdict] ?? MOOD.look, calm = verdict === "calm";
  // hard-edged bands: the gradient of a machine with 256 colours, using ten of them
  let out = m.bands.map((c, i) => `<rect x="-60" y="${-30 + i * 42}" width="760" height="43" fill="${c}"/>`).join("");
  if (!calm) out += `<g fill="${m.ray}" opacity=".3">${Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, b = a + .2; return `<path d="M250 170L${(250 + 760 * Math.cos(a)).toFixed()} ${(170 + 760 * Math.sin(a)).toFixed()} ${(250 + 760 * Math.cos(b)).toFixed()} ${(170 + 760 * Math.sin(b)).toFixed()}Z"/>`; }).join("")}</g>`;
  else out += `<g fill="#fff" stroke="#6b705a" stroke-width="3"><path d="M380-6h190l-14 30H394z"/><path d="M60-6h190l-14 30H74z"/></g><path d="M394 24h162l60 330H330z M74 24h162l60 330H10z" fill="#fffbe0" opacity=".35"/>`;
  // foil curtains, both sides
  const strip = (x, i) => `<path d="M${x}-20h19l-3 430h-13z" fill="${m.curtain[i % 3]}"/>`;
  const side = (from, n) => Array.from({ length: n }, (_, i) => strip(from + i * 14, i)).join("");
  out += side(-52, calm ? 6 : 9) + side(calm ? 612 : 584, 9);
  // plaster columns with plastic poinsettias
  const col = (x) => `<g transform="translate(${x} 62)"><path d="M-22 150H22V420H-22Z" fill="#f6ecff" stroke="${INK}" stroke-width="4"/><path d="M-12 160V410M0 160V410M12 160V410" stroke="#b7a3d8" stroke-width="5"/><path d="M-32 134H32L24 152H-24Z" fill="#fff" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
    <g transform="translate(0 112)"><path d="M-16 22L-12 4H12L16 22Z" fill="#d9a520" stroke="${INK}" stroke-width="3.500"/><g fill="#e0162b" stroke="${INK}" stroke-width="2.500">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="translate(0 -10) rotate(${r})" d="M0 0C-12-12-8-24 0-32 8-24 12-12 0 0Z"/>`).join("")}</g><circle cy="-10" r="6" fill="#ffd400" stroke="${INK}" stroke-width="2"/></g></g>`;
  if (!calm) out += col(92);
  else out += `<g transform="translate(92 330)" stroke="#5c614d" stroke-width="4" fill="none"><path d="M-60-60H60L48 70H-48Z" fill="#d8dcc6"/><path d="M-57-30H57M-54 0H54M-50 32H50M-36-60L-30 70M-12-60L-10 70M12-60L10 70M36-60L30 70"/></g>`;
  if (verdict === "stop") out += `<g>${Array.from({ length: 24 }, (_, i) => `<path d="M${-60 + i * 34} 0h17l-16 22h-17z" fill="#ffd400"/><path d="M${-43 + i * 34} 0h17l-16 22h-17z" fill="#1a0a10"/>`).join("")}</g>`;
  svg.replaceChildren(art(out));
}

export function counter(verdict) {
  const c = verdict === "calm" ? ["#a9ab93", "#8b8e77", "#c7c9b2"] : verdict === "stop" ? ["#8e0f1a", "#5d0710", "#d43a34"] : ["#0fb3a6", "#0a7d86", "#6ff0dc"];
  return art(`<path d="M-60 384H700V520H-60Z" fill="${c[0]}" stroke="${INK}" stroke-width="5"/><path d="M-60 384H700V396H-60Z" fill="${c[2]}"/><path d="M-60 396H700" stroke="${INK}" stroke-width="3"/><g fill="${c[1]}">${Array.from({ length: 15 }, (_, i) => `<path d="M${-40 + i * 52} 404h22v100h-22z"/>`).join("")}</g>`);
}

// ---------- the product: one gadget per kind of change ----------
const st = `stroke="${INK}" stroke-width="4.500" stroke-linejoin="round" stroke-linecap="round"`;
const PRODUCTS = {
  code: `<path d="M-26-20H26L36-104H-36Z" fill="#c9f6ff" ${st}/><path d="M-32-62H32L26-20H-26Z" fill="#7dff4a"/><path d="M-20-50h14M4-38h14M-14-32h10M8-54h12" stroke="#0f7a2c" stroke-width="5"/><path d="M-42-118H42V-102H-42Z" fill="#ff2f92" ${st}/><path d="M-12-134H12V-118H-12Z" fill="#ffd400" ${st}/><path d="M-26-20H26L36-104H-36Z" fill="none" ${st}/><path d="M-36-20H36L48 34H-48Z" fill="#ff5a1f" ${st}/><circle cx="-18" cy="9" r="9" fill="#fff" ${st}/><circle cx="16" cy="9" r="9" fill="#ffd400" ${st}/><path d="M-18 9l5-6" ${st}/><path d="M36-90C62-90 62-40 32-40" fill="none" ${st}/>`,
  migration: `<path d="M-46-96V14C-46 40 46 40 46 14V-96Z" fill="#c8cede" ${st}/><path d="M-46-58C-46-32 46-32 46-58M-46-20C-46 6 46 6 46-20" fill="none" ${st}/><ellipse cy="-96" rx="46" ry="18" fill="#eef1fa" ${st}/><path d="M-46-14C-46 12 46 12 46-14V8C46 32-46 32-46 8Z" fill="#ffd400"/><path d="M-46-14C-46 12 46 12 46-14M-46 8C-46 32 46 32 46 8" fill="none" ${st}/><path d="M12-96C30-130 52-124 48-104" fill="none" stroke="#e0162b" stroke-width="10" stroke-linecap="round"/><g fill="#ff5a1f" ${st}><path d="M-22-100C-34-122-16-128-18-148 0-136-2-124 4-118 8-126 6-130 4-134 20-124 16-104 8-98Z"/></g><path d="M-6-102C-10-112 0-114-2-122 8-114 8-104 4-100Z" fill="#ffd400"/><path d="M-20 6l8 8M-12 6l-8 8M12 8l8 8M20 8l-8 8" stroke="${INK}" stroke-width="5"/>`,
  deps: `<g fill="#d99a4e" ${st}><path d="M-54-26H54V34H-54Z"/><path d="M-40-78H40V-26H-40Z" fill="#e8b26a"/><path d="M-24-118H26V-78H-24Z" fill="#f2c98a"/></g><g stroke="#ff2f92" stroke-width="7" fill="none"><path d="M0-118V34M-54 4H54M-40-52H40M-24-98H26"/></g><path d="M0-118C-28-146-30-116 0-118 28-146 32-116 0-118Z" fill="#ff2f92" ${st}/><path d="M-46-14h14M30 22h14M-32-68h10" stroke="#8f5a1e" stroke-width="4"/>`,
  docs: `<g transform="rotate(-5)"><path d="M-44-112H34L50-100V30L34 34H-44Z" fill="#fffdf0" ${st}/><path d="M-52-116H30V32H-52Z" fill="#1f8fe0" ${st}/><path d="M-52-116H-38V32H-52Z" fill="#0d5fa8" ${st}/><path d="M-26-96H20V-52H-26Z" fill="#ffd400" ${st}/><path d="M-18-84H12M-18-74H12M-18-64H2" stroke="${INK}" stroke-width="5"/><path d="M-26-30H20M-26-16H20M-26-2H4" stroke="#bfe3ff" stroke-width="6"/><path d="M10 32V58L18 48 26 58V32Z" fill="#e0162b" ${st}/></g>`,
  config: `<path d="M-56-86H56V32H-56Z" fill="#8f7bff" ${st}/><path d="M-44-74H44V-42H-44Z" fill="#12331a" ${st}/><path d="M-36-54l12-10 12 8 14-12 12 10 20-8" stroke="#7dff4a" stroke-width="4" fill="none"/><g ${st}><circle cx="-34" cy="-16" r="13" fill="#ffd400"/><circle cx="0" cy="-16" r="13" fill="#ff5a1f"/><circle cx="34" cy="-16" r="13" fill="#2ee6ff"/><path d="M-34-16l8-8M0-16v-12M34-16l-10-6"/><path d="M-42 12H42V22H-42Z" fill="#fff"/></g><path d="M-6 6h12v22h-12z" fill="#e0162b" ${st}/><path d="M40-86V-128" ${st}/><circle cx="40" cy="-130" r="8" fill="#ff2f92" ${st}/>`,
  test: `<path d="M-16-122H16V-70L50 14C56 34 44 34 34 34H-34C-44 34-56 34-50 14L-16-70Z" fill="#dff8ff" ${st}/><path d="M-30-22H30L48 16C52 30 44 30 34 30H-34C-44 30-52 30-48 16Z" fill="#ff2f92"/><circle cx="-10" cy="0" r="8" fill="#ffb3dc"/><circle cx="16" cy="12" r="6" fill="#ffb3dc"/><circle cx="6" cy="-34" r="6" fill="#ff2f92" ${st}/><path d="M-24-134H24V-120H-24Z" fill="#ffd400" ${st}/><path d="M-26-30l16 16 30-36" fill="none" stroke="#0f9a45" stroke-width="11"/><path d="M-16-122V-70L-50 14C-56 34-44 34-34 34H34C44 34 56 34 50 14L16-70V-122" fill="none" ${st}/>`,
  ci: `<path d="M-60 0H60V24H-60Z" fill="#3b3a4c" ${st}/><g fill="#c8cede" ${st}><circle cx="-42" cy="12" r="9"/><circle cx="-14" cy="12" r="9"/><circle cx="14" cy="12" r="9"/><circle cx="42" cy="12" r="9"/></g><path d="M-14-40H30V0H-14Z" fill="#d99a4e" ${st}/><path d="M8-40V0" stroke="#ff2f92" stroke-width="7"/><path d="M-50 0V-92L10-116 20-74" fill="none" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/><path d="M-50 0V-92L10-116 20-74" fill="none" stroke="#ffd400" stroke-width="11" stroke-linejoin="round"/><path d="M4-74H36V-60H28V-48M4-74V-60H12V-48" fill="none" ${st}/><circle cx="-50" cy="-92" r="9" fill="#e0162b" ${st}/>`,
  asset: `<path d="M-60-106H60V30H-60Z" fill="#e2ac22" ${st}/><path d="M-44-90H44V14H-44Z" fill="#8fe0ff" ${st}/><circle cx="22" cy="-66" r="13" fill="#ffd400"/><path d="M-42 12L-14-40 6-10 20-28 42 12Z" fill="#0f9a45"/><path d="M-44-90H44V14H-44Z" fill="none" ${st}/>`,
};
const SAME = { lock: "deps", generated: "ci" };
const ORDER = ["migration", "ci", "config", "deps", "code", "test", "docs", "asset", "lock", "generated"];

/** The commit's main kind: the kind of the worst risk's file, else the kind with most changed lines. */
export function mainKind(facts) {
  const files = facts?.files ?? [], risky = facts?.risks?.[0]?.level === "high" && files.find((f) => f.path === facts.risks[0].file);
  if (risky) return risky.kind;
  const sum = {};
  for (const f of files) sum[f.kind] = (sum[f.kind] ?? 0) + f.additions + f.deletions;
  if (sum.deps && !sum.code) return "deps";
  return ORDER.filter((k) => sum[k]).sort((a, b) => sum[b] - sum[a])[0] ?? "code";
}
export function product(kind) {
  const g = s("g", {});
  g.append(art(PRODUCTS[kind] ?? PRODUCTS[SAME[kind]] ?? PRODUCTS.code));
  return g;
}
export const stand = () => art(`<ellipse cx="0" cy="42" rx="86" ry="17" fill="#8c5a08" ${st}/><path d="M-86 32V42A86 17 0 0 0 86 42V32Z" fill="#c98a12" ${st}/><ellipse cx="0" cy="32" rx="86" ry="17" fill="#ffd84a" ${st}/><path d="M-60 28q26-9 60-9" stroke="#fff7cf" stroke-width="5" fill="none"/>`);

// ---------- graphics ----------
export function star(points, R, r) {
  let d = "";
  for (let i = 0; i < points * 2; i++) { const a = (i / points) * Math.PI - Math.PI / 2, q = i % 2 ? r : R * (i % 4 ? 1 : .94); d += `${i ? "L" : "M"}${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`; }
  return d + "Z";
}
const at = (g, x, y, more = "") => { g.setAttribute("transform", `translate(${x} ${y})${more}`); return g; };

/** Splits "ONLY $0.00 PLUS TECHNICAL DEBT" into the big price and the small rest. */
export function splitPrice(text) {
  const t = clean(text, 60), m = t.match(/\$\s?[\d.,]*\d/);
  return m ? { big: m[0].replace(/\s/g, ""), before: t.slice(0, m.index).trim(), after: t.slice(m.index + m[0].length).replace(/^[\s,.*]+/, "").trim() } : { big: t, before: "", after: "" };
}

export function priceBurst(pitch, verdict) {
  const g = s("g", {}), stop = verdict === "stop", calm = verdict === "calm", p = splitPrice(pitch.price || "$0.00");
  const shape = stop ? "M-40-96H40L96-40V40L40 96H-40L-96 40V-40Z" : star(calm ? 9 : 18, 108, calm ? 88 : 84);
  g.append(s("path", { d: shape, fill: "#1a0b2e", transform: "translate(6 7)" }), s("path", { d: shape, fill: stop ? "#fff" : calm ? "#e9e3b8" : "#ff2412", stroke: INK, "stroke-width": 4, "stroke-linejoin": "round" }),
    s("path", { d: shape, fill: stop ? "#e3120b" : calm ? "#cdbf62" : "#ffe600", transform: `scale(${stop ? .9 : .86})` }));
  const ink = stop ? "#fff" : INK, old = clean(pitch.oldPrice || "", 22);
  if (old) {
    const o = at(lettering(old, { size: 24, width: 104, fill: ink, edge: "none", weight: .62 }), 0, stop ? -58 : -50);
    const w = (o.box?.width ?? 90) / 2 + 7;
    g.append(o, s("path", { d: `M${-w} ${stop ? -52 : -44}L${w} ${stop ? -64 : -56}`, stroke: stop ? "#ffd400" : "#ff2412", "stroke-width": 4 }));
  }
  if (p.before) g.append(at(lettering(p.before, { size: 14, width: 80, fill: ink, edge: "none", weight: .7 }), 0, stop ? -34 : -29));
  g.append(at(lettering(p.big, { size: 48, width: p.after || p.before ? 142 : 150, height: p.after || p.before ? 50 : 78, rows: 4, fill: stop ? "#ffe600" : calm ? "#6b6330" : "#ff2412", edge: stop ? "#5d0710" : "#fff", side: INK, depth: 1.5, slant: .12 }), -2, 1));
  if (p.after) g.append(at(lettering(p.after, { size: 15, width: 120, height: 38, rows: 2, fill: ink, edge: "none", weight: .7 }), 0, 45));
  return g;
}

export function sticker(text, tone = 0) {
  const [bg, fg, edge] = [["#ff2f92", "#fff", INK], ["#2ee6ff", "#fff", "#0b2a8a"], ["#7dff4a", "#ffe600", "#0b5a22"], ["#e3120b", "#ffe600", "#4a0508"], ["#d6cf9c", "#fff", "#6b6330"]][tone];
  return s("g", {}, s("path", { d: star(12, 70, 54), fill: INK, transform: "translate(4 5) scale(1.2 .92)" }), s("path", { d: star(12, 70, 54), fill: bg, stroke: INK, "stroke-width": 3.5, transform: "scale(1.2 .92)" }),
    lettering(text, { size: 34, width: 112, height: 62, rows: 2, fill: fg, edge, side: edge, depth: 1.4, slant: .15 }));
}

export function ident() {
  const g = s("g", {});
  g.append(art(`<path d="M0 34L26 6 52 34H38V52H14V34Z" fill="#1a0b2e" transform="translate(3 4)"/><path d="M0 34L26 6 52 34H38V52H14V34Z" fill="#ffd400" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/><path d="M8 32L26 12 44 32" fill="none" stroke="#fff6b8" stroke-width="4"/>`));
  g.append(at(lettering("The", { size: 11, fill: "#fff", edge: INK, anchor: "start", slant: .2 }), 60, 13), at(lettering("Push", { size: 23, fill: ["#fff", "#8fd8ff", "#1f5fe0"], edge: INK, side: "#ff2f92", depth: 1.6, anchor: "start", slant: .2 }), 59, 28), at(lettering("Channel", { size: 11.5, fill: "#ffd400", edge: INK, anchor: "start", slant: .2 }), 58, 47));
  return g;
}

export function lowerThird(pitch, verdict) {
  const [a, b, c, d] = verdict === "stop" ? ["#ff5a3c", "#b30d12", "#5c0408", "#ffd400"] : verdict === "calm" ? ["#c4c8ac", "#8d9277", "#5f6450", "#f2efd8"] : ["#4f7bff", "#1a2bd0", "#0b0f6b", "#ffd400"];
  const g = s("g", {});
  g.append(art(`<defs><linearGradient id="l3" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".48" stop-color="${b}"/><stop offset=".52" stop-color="${c}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
    <path d="M18 368H622L606 436H2Z" fill="#000" opacity=".45" transform="translate(6 6)"/><path d="M18 368H622L606 436H2Z" fill="url(#l3)"/><path d="M18 368H622L619 375H23Z" fill="#fff" opacity=".75"/><path d="M4 430H607L606 436H2Z" fill="#000" opacity=".5"/><path d="M18 368H24L8 436H2Z" fill="#fff" opacity=".5"/><path d="M0 436H640V451H0Z" fill="${d}"/>`));
  const name = clean(pitch.product, 60) || "Mystery commit";
  const t = lettering(name, { size: 38, width: 560, fill: verdict === "calm" ? "#fff" : ["#fff", "#ffe98a", "#ffb800"], edge: "#12083a", side: verdict === "calm" ? "#4a4e3c" : "#ff2f92", depth: 1.3, slant: .18 });
  g.append(at(t, 308, 388));
  const tag = s("text", { x: 308, y: 429, "text-anchor": "middle", "font-family": "Arial, Helvetica, sans-serif", "font-weight": 700, "font-style": "italic", "font-size": 15.5, fill: "#fff" });
  tag.textContent = clean(pitch.tagline, 90);
  if (tag.textContent.length > 66) tag.setAttribute("textLength", 565), tag.setAttribute("lengthAdjust", "spacingAndGlyphs");
  g.append(tag);
  return g;
}

export function recallStamp() {
  return s("g", {}, s("rect", { x: -112, y: -41, width: 224, height: 82, fill: "#fff", "fill-opacity": .93, stroke: "#e3120b", "stroke-width": 7 }), s("rect", { x: -103, y: -32, width: 206, height: 64, fill: "none", stroke: "#e3120b", "stroke-width": 2.5 }),
    at(lettering("Product", { size: 23, width: 190, fill: "#e3120b", edge: "none" }), 0, -15), at(lettering("Recall", { size: 33, width: 190, fill: "#e3120b", edge: "none" }), 0, 13));
}

export function customers(n, unhappy) {
  const g = s("g", {}), digits = String(n).padStart(6, "0").slice(-6);
  g.append(art(`<path d="M0 0H122V50H0Z" fill="#000" opacity=".4" transform="translate(4 4)"/><path d="M0 0H122V50H0Z" fill="#c8cede" stroke="${INK}" stroke-width="3"/><path d="M2 2H120L116 6H6V44L2 48Z" fill="#fff"/>`));
  const label = s("text", { x: 61, y: 16, "text-anchor": "middle", "font-family": "Arial, sans-serif", "font-weight": 700, "font-size": 9.5, fill: INK });
  label.textContent = unhappy ? "WORRIED CUSTOMERS" : "SATISFIED CUSTOMERS";
  g.append(label);
  [...digits].forEach((d, i) => g.append(s("rect", { x: 8 + i * 18, y: 21, width: 16, height: 23, fill: "#14101f" }), at(lettering(d, { size: 15, fill: unhappy ? "#ff5a4a" : "#ffd400", edge: "none" }), 16 + i * 18, 32.5)));
  return g;
}

/** Short stickers for the pitch, from the real numbers. */
export function stickerLines(ep) {
  const f = ep.facts, stop = f.verdict === "stop", calm = f.verdict === "calm" && f.additions + f.deletions <= 6;
  const count = `${f.additions >= f.deletions ? "+" : "-"}${plural(Math.max(f.additions, f.deletions), "line")}!`;
  if (ep.hype) return ["Yo!", "Who dis?", "Live!", "Hot!", "Wow!", "Hold on!"];
  if (stop) return ["Recall!", count, "But wait!", plural(f.risks.length, "warning") + "!", "Read it first!", "No refunds!"];
  if (calm) return ["Meh!", count, "It's fine", plural(f.filesChanged, "file") + "!", "Whatever", "Bye!"];
  return ["New!", count, "But wait!", plural(f.filesChanged, "file") + "!", f.risks.length ? "Check it!" : "Wow!", "Act now!"];
}
export { lettering, drawable };
