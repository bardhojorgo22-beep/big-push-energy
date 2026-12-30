import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { createApp } from "../src/server.js"; import { Studio } from "../src/studio.js"; import { badge } from "../src/badge.js";

const push = (id, verdict, more = {}) => ({ id, verdict, source: "watch", private: false, commit: { repo: "o/open", sha: "a1b2c3d4".repeat(5) }, createdAt: "2026-12-30T10:00:00Z", ...more });
const words = (svg) => /<title>(.*?)<\/title>/.exec(svg)[1];
const saved = (id, verdict, createdAt, more = {}) => ({ id, createdAt, source: "watch", commit: { repo: "o/open", sha: "a1b2c3d4".repeat(5), title: "t" }, facts: { verdict }, pitch: { product: "P", writer: "model" }, ...more });

/** a real studio over saved episodes; anything that would cost money or time throws */
async function get(episodes, method = "GET") {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-badge-")); await fs.mkdir(path.join(dir, "episodes"));
  for (const e of episodes) await fs.writeFile(path.join(dir, "episodes", `${e.id}.json`), JSON.stringify(e));
  const used = [], no = (n) => () => { used.push(n); throw new Error(n); }, parts = Object.fromEntries(["analyze", "writePitch", "speak", "listConnectors", "stayAwake", "restWriter"].map((n) => [n, no(n)]));
  const studio = new Studio({ data: dir, samples: path.join(dir, "none"), config: { watch: [] }, parts }); await studio.open();
  const server = createApp({ studio }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try { const r = await fetch(`http://127.0.0.1:${server.address().port}/badge.svg`, { method }); return { status: r.status, headers: r.headers, text: await r.text(), used }; }
  finally { server.closeAllConnections(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}

test("the badge says each verdict, in the picture and for screen readers", () => {
  for (const [v, say] of [["calm", "Looks calm"], ["look", "Worth a look"], ["stop", "Stop and check this one"]]) {
    const svg = badge([push("a", v)]); assert.equal(words(svg), `As seen on The Push Channel. o/open at a1b2c3d: ${say}`);
    assert.ok(svg.includes(`>${say}</text>`), v); assert.ok(svg.includes(">AS SEEN ON THE PUSH CHANNEL</text>")); assert.match(svg, /^<svg [^>]*height="28"[^>]*role="img"/);
  }
});
test("no pushes yet, or a verdict it doesn't know: the badge never claims calm", () => {
  for (const index of [[], undefined, [push("a", "toString")], [push("a", undefined)]]) { const svg = badge(index); assert.ok(svg.includes(">Stay tuned!</text>")); assert.ok(!svg.includes("Looks calm")); }
  assert.equal(words(badge([])), "As seen on The Push Channel. No pushes to show yet");
});
test("only watched, public pushes count, and a private one leaves no trace", () => {
  const hidden = push("p", "stop", { private: true, commit: { repo: "o/hidden", sha: "f".repeat(40) } }), visitor = push("v", "stop", { source: "visitor" });
  assert.equal(badge([hidden]), badge([])); assert.equal(badge([visitor]), badge([]));
  assert.equal(badge([hidden, visitor, push("a", "calm"), push("b", "look")]), badge([push("a", "calm")]));
});
test("names from outside can't leave the text", () => {
  const svg = badge([push("a", "calm", { commit: { repo: `o/"><script>alert('1')</script>&\u0000\u202e`, sha: `"/><a>` } })]);
  assert.ok(!/<script|<a>|\u0000|\u202e/.test(svg)); assert.ok(svg.includes("&#60;script&#62;")); assert.equal(svg.match(/<title>/g).length, 1);
  assert.ok(!/&(?!#\d+;)/.test(svg), "every & is an escape"); assert.ok(badge([push("a", "calm", { commit: { repo: "x".repeat(5000), sha: "b".repeat(40) } })]).length < 4000);
});
test("nothing in the picture runs, loads or needs inline styles", () => {
  assert.ok(!/<script|<style|style=|href|url\(|\son\w+=|@import|<image|<foreignObject/i.test(badge([push("a", "stop")])));
});
test("GET /badge.svg: the newest public push, kept briefly, without waking the model", async () => {
  const r = await get([saved("aaaaaaaa", "calm", "2026-12-28T10:00:00Z"), saved("bbbbbbbb", "look", "2026-12-29T10:00:00Z"), saved("cccccccc", "stop", "2026-12-30T10:00:00Z", { private: true, commit: { repo: "o/hidden", sha: "f".repeat(40) } })]);
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/svg+xml"); assert.equal(r.headers.get("cache-control"), "public, max-age=300"); assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.match(words(r.text), /Worth a look$/); assert.ok(!/hidden|fffffff|Stop and/.test(r.text)); assert.deepEqual(r.used, []);
  const none = await get([]); assert.equal(none.status, 200); assert.match(none.text, /Stay tuned!/);
  const only = await get([saved("cccccccc", "stop", "2026-12-30T10:00:00Z", { private: true })]); assert.equal(only.text, none.text); assert.equal(only.headers.get("content-length"), none.headers.get("content-length"));
  const head = await get([], "HEAD"); assert.equal(head.status, 200); assert.equal(head.text, "");
});
