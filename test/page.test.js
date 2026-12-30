// The page's text handling: hostile commit text must stay text, links must stay on GitHub.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { clean, fileUrl, githubUrl } from "../public/js/dom.js";
import { captionsFor, headPart } from "../public/js/show.js";
import { splitPrice, mainKind } from "../public/js/set.js";
import { balance, drawable } from "../public/js/letters.js";

test("hidden and reordering characters become visible", () => {
  assert.equal(clean("a\u202Eexe.txt"), "a[U+202E]exe.txt");
  assert.equal(clean("a\nb\u0000"), "a b[U+0000]");
  assert.equal([...clean("😀".repeat(50), 10)].length, 10);
  assert.equal(clean(null), "");
});
test("only real github.com links survive", () => {
  for (const bad of ["javascript:alert(1)", "http://github.com/a/b", "https://github.com.evil.io/a", "https://x@github.com/a", "//github.com/a", "", null]) assert.equal(githubUrl(bad), null);
  assert.equal(githubUrl("https://github.com/a/b/commit/abcdef1"), "https://github.com/a/b/commit/abcdef1");
});
test("file links are encoded and need a sane repo and sha", () => {
  const c = { repo: "a/b", sha: "abcdef1" };
  assert.equal(fileUrl(c, "src/x y#.js", 3), "https://github.com/a/b/blob/abcdef1/src/x%20y%23.js#L3");
  assert.equal(fileUrl({ ...c, repo: "a/b/../c" }, "x"), null);
  assert.equal(fileUrl({ ...c, sha: "main" }, "x"), null);
});
test("captions stay inside their line, in order, and lose no words", () => {
  const lines = [{ text: "one two three four five six seven eight nine ten eleven twelve", start: 1, end: 5 }, { text: "z".repeat(120), start: 5, end: 8 }];
  const caps = captionsFor(lines, 34);
  assert.equal(caps.filter((c) => c.start < 4.999).map((c) => c.text).join(" "), lines[0].text);
  assert.ok(caps.every((c, i) => c.end > c.start && c.text.length <= 40 && (!i || c.start >= caps[i - 1].end - 1e-6)));
  assert.ok(Math.abs(caps.at(-1).end - 8) < 1e-6);
});
test("the billboard can only be hit once the hair is gone", () => {
  assert.equal(headPart(0, -200, true), "wig");
  assert.equal(headPart(0, -200, false), "sign");
  assert.equal(headPart(80, -170, false), "sign");
  for (const on of [true, false]) { assert.equal(headPart(0, -60, on), "face"); assert.equal(headPart(150, -200, on), null); assert.equal(headPart(0, 60, on), null); }
});
test("the receipt's barcode does not restyle the full-screen cards", () => {
  const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8"), show = readFileSync(new URL("../public/js/show.js", import.meta.url), "utf8");
  for (const [, kind] of show.matchAll(/this\.card\("(\w+)"/g)) assert.doesNotMatch(css, new RegExp("(^|[},])\\s*\\." + kind + "\\b", "m"), kind);
});
test("white words on the red and pink remote buttons are easy to read", () => {
  const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  for (const key of ["throw", "mute"]) {
    const stops = css.match(new RegExp("^\\.key\\." + key + " \\{ background: linear-gradient\\((#\\w{6}), (#\\w{6})\\)", "m")).slice(1);
    for (const c of stops) assert.ok(1.05 / (light(c) + .05) >= 4.5, `${key} ${c}`);
  }
});
test("price is split into the big number and the rest", () => {
  assert.deepEqual(splitPrice("ONLY $0.00 PLUS TECHNICAL DEBT"), { big: "$0.00", before: "ONLY", after: "PLUS TECHNICAL DEBT" });
  assert.equal(splitPrice("your dignity").big, "your dignity");
});
test("the product follows the risky file, then the biggest kind", () => {
  const files = [{ path: "a.js", kind: "code", additions: 90, deletions: 0 }, { path: "m.sql", kind: "migration", additions: 2, deletions: 0 }];
  assert.equal(mainKind({ files, risks: [{ level: "high", file: "m.sql" }] }), "migration");
  assert.equal(mainKind({ files, risks: [] }), "code");
  assert.equal(mainKind({ files: [], risks: [] }), "code");
});
test("lettering falls back for scripts it cannot draw", () => {
  assert.equal(drawable("Café 3000 🎅"), "CAFE 3000");
  assert.equal(drawable("שלום"), null);
  assert.deepEqual(balance("plus technical debt", 2), ["plus", "technical debt"]);
});
test("no risky DOM calls, outside addresses or inline code in the page", () => {
  const dir = new URL("../public/", import.meta.url);
  for (const f of ["index.html", "style.css", ...readdirSync(new URL("js/", dir)).map((n) => "js/" + n)]) {
    const t = readFileSync(new URL(f, dir), "utf8");
    assert.doesNotMatch(t, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
    assert.doesNotMatch(t.replace(/https:\/\/github\.com|http:\/\/www\.w3\.org\/2000\/svg/g, ""), /https?:\/\//, f);
    if (f.endsWith("html")) assert.doesNotMatch(t, /\sstyle=|\son\w+=|<script(?![^>]*src=)/);
  }
});
