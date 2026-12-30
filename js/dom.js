// Small DOM helpers. Rule for the whole page: text from a commit only ever goes through text nodes
// (h(), .textContent) after clean(), and links only through githubUrl().
const NS = "http://www.w3.org/2000/svg";

export const $ = (sel, root = document) => root.querySelector(sel);

/** h("p", {class: "x", onclick: fn}, "text", node) builds HTML. Strings become text nodes. */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}

/** s("path", {d}) builds one SVG element. */
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...kids.flat().filter(Boolean));
  return el;
}

/** Our own hand-written art, as a fragment. Only ever called with literals from this repo, never with commit text. */
export function art(markup) {
  const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${markup}</svg>`, "image/svg+xml");
  const out = document.createDocumentFragment();
  out.append(...document.importNode(doc.documentElement, true).childNodes);
  return out;
}

// Characters that reorder or hide text (the "Trojan Source" trick), and control characters.
const SNEAKY = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

/** Makes commit text safe to show: hidden and reordering characters become visible, length is limited. */
export function clean(value, max = 400) {
  const t = String(value ?? "").replace(/[\r\n\t]+/g, " ")
    .replace(SNEAKY, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}]`);
  const chars = [...t];
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : t;
}

/** Returns the URL only if it really is https://github.com/..., otherwise null. */
export function githubUrl(value) {
  try {
    const u = new URL(String(value));
    return u.protocol === "https:" && u.host === "github.com" && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

/** Link to a file at the commit, or null if the parts do not look right. */
export function fileUrl(commit, path, line) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(commit?.repo ?? "") || !/^[0-9a-f]{7,64}$/i.test(commit?.sha ?? "") || !path) return null;
  const at = Number.isInteger(line) && line > 0 ? `#L${line}` : "";
  return githubUrl(`https://github.com/${commit.repo}/blob/${commit.sha}/${String(path).split("/").map(encodeURIComponent).join("/")}${at}`);
}

export const calmMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const num = (n) => (Number(n) || 0).toLocaleString("en-US");
export const plural = (n, one, many = one + "s") => `${num(n)} ${Number(n) === 1 ? one : many}`;
