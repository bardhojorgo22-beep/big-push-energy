// When GitHub or Slack is slow, broken or out of calls: no push goes missing, none is told twice, nobody waits for nothing.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import http from "node:http"; import os from "node:os"; import path from "node:path";
import { Studio } from "../src/studio.js"; import { readPublicCommit, readPush } from "../src/github.js"; import { template } from "../src/pitch.js"; import { forgetConnectors } from "../src/connectors.js";

const awake = setInterval(() => {}, 1000); test.after(() => clearInterval(awake)); // a waiting fetch alone does not keep Node 22 running
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), sha = (c) => c.repeat(40);
const commit = (c) => ({ sha: sha(c), parents: [{}], commit: { message: `Commit ${c}`, author: { name: "Ana", date: "2026-12-29T10:00:00Z" } }, stats: { additions: 1, deletions: 1 }, files: [{ filename: `src/${c}.js`, status: "modified", additions: 1, deletions: 1, changes: 2, patch: "@@ -1 +1 @@\n-const a = 1;\n+const a = 2;" }] });
// One small server is both connectors. broken(path) may answer in its place: { status, body } or "slow", or "drip" (headers, then silence).
async function world({ watch = "o/r", timeoutMs = 500 } = {}) {
  const w = { list: ["1"], broken: () => null, seen: [], posted: [], timeoutMs }; let base;
  const server = http.createServer(async (req, res) => {
    for await (const _ of req); const p = req.url; w.seen.push(p); const send = (s, b) => { res.writeHead(s, { "content-type": "application/json" }); res.end(typeof b === "string" ? b : JSON.stringify(b)); };
    const bad = w.broken(p); if (bad === "slow") return; if (bad === "drip") { res.writeHead(200, { "content-type": "application/json" }); return res.write("["); } if (bad) return send(bad.status, bad.body ?? "{}");
    if (p === "/list") return send(200, { connections: ["github", "slack"].map((x) => ({ provider: x, gateway_base_url: `${base}/${x}` })) });
    if (p.includes("chat.postMessage")) { w.posted.push(p); return send(200, { ok: true, channel: "C1", ts: "1" }); }
    if (p.includes("/commits?")) return send(200, w.list.map(commit));
    const cmp = /compare\/(.)\w+\.\.\.(.)/.exec(p); if (cmp) { const a = w.list.slice(w.list.indexOf(cmp[2]), w.list.indexOf(cmp[1])).reverse().map(commit); return send(200, { status: "ahead", total_commits: a.length, commits: a, files: a.flatMap((c) => c.files) }); }
    return send(200, commit(p.split("/commits/")[1][0]));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${server.address().port}`;
  const before = process.env.SPRITE_GATEWAY_URL; process.env.SPRITE_GATEWAY_URL = base; forgetConnectors(); w.base = base;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-out-")), real = await import("../src/github.js"), slack = await import("../src/slack.js");
  w.make = async (parts = {}) => { const s = new Studio({ data: dir, samples: dir, config: { watch: [{ repo: watch }], slackChannel: "C1" }, parts: { stayAwake() {}, restWriter() {},
    github: { ...real, latestCommits: (r, b, o) => real.latestCommits(r, b, { ...o, timeoutMs: w.timeoutMs }), readPush: (x, o) => real.readPush(x, { ...o, timeoutMs: w.timeoutMs }) },
    slack: { postToSlack: (e, o) => slack.postToSlack(e, { ...o, timeoutMs: w.timeoutMs, maxWaitMs: 0 }) },
    writePitch: async (a) => ({ ...template(a), lines: [] }), speak: async (l) => ({ lines: l, duration: 1, envelope: [0] }), ...parts } });
    s.retryMs = [20, 40, 60]; await s.open(); await nap(80); w.studio = s; return s; };
  w.end = async () => { clearTimeout(w.studio?.retry); server.closeAllConnections(); server.close(); if (before === undefined) delete process.env.SPRITE_GATEWAY_URL; else process.env.SPRITE_GATEWAY_URL = before; forgetConnectors(); await nap(20); await fs.rm(dir, { recursive: true, force: true }); };
  return w;
}
const BAD = { slow: "slow", "stops halfway": "drip", 403: { status: 403 }, 429: { status: 429 }, 500: { status: 500 }, "broken JSON": { status: 200, body: "{oops" } };

test("a push of several commits isn't cut down to its last one because GitHub had one bad moment", async () => {
  const w = await world(); w.list = ["3", "2", "1"]; const ask = { repo: "o/r", before: sha("1"), after: sha("3") }, o = { allow: "o/r", timeoutMs: 500, pauseMs: 10 }; try {
    for (const [name, bad] of Object.entries(BAD)) {
      let fails = 1; w.broken = (p) => (p.includes("/compare/") && fails-- > 0 ? bad : null); assert.equal((await readPush(ask, o)).count, 2, name);
      fails = 99; assert.equal((await readPush(ask, o)).title, "Commit 3", `${name}, every time: the newest commit is still told`); assert.equal(fails, 97, "two tries, not more");
    }
    for (const bad of [{ status: 404 }, { status: 200, body: `"${"x".repeat(6_100_000)}"` }]) { // the old commit is gone, or it is all too much: asking again won't help
      let asked = 0; w.broken = (p) => (p.includes("/compare/") ? (asked++, bad) : null); assert.equal((await readPush(ask, o)).title, "Commit 3"); assert.equal(asked, 1);
    }
  } finally { await w.end(); }
});
for (const [name, bad] of Object.entries(BAD)) test(`GitHub answers a push with "${name}": it is told later, once, without a new ring`, async () => {
  const w = await world(); try {
    const s = await w.make(); w.list = ["2", "1"]; let fails = 2; w.broken = (p) => (p.startsWith("/github") && fails-- > 0 ? bad : null);
    await s.lookForPushes(); assert.equal(w.posted.length, 0);
    for (let i = 0; i < 600 && !w.posted.length; i++) await nap(10); await nap(120);
    assert.equal(w.posted.length, 1); assert.equal(s.index.length, 1); await s.lookForPushes(); assert.equal(w.posted.length, 1);
  } finally { await w.end(); }
});
test("GitHub stays down: a few more looks, then quiet until the next ring", async () => {
  const w = await world(); try {
    const s = await w.make(); w.list = ["2", "1"]; w.broken = (p) => (p.startsWith("/github") ? { status: 500 } : null); w.seen.length = 0;
    const asked = () => w.seen.filter((p) => p.startsWith("/github")).length; await s.lookForPushes(); for (let i = 0; i < 300 && asked() < 4; i++) await nap(10); await nap(200); assert.equal(asked(), 4);
    w.broken = () => null; await s.lookForPushes(); assert.equal(w.posted.length, 1);
  } finally { await w.end(); }
});
test("a push that was read but couldn't be made is not made over and over", async () => {
  const w = await world(); let n = 0; try {
    const s = await w.make({ writePitch: async () => { n++; throw new Error("disk full"); } }); w.list = ["2", "1"]; await s.lookForPushes(); await nap(250); assert.equal(n, 1);
  } finally { await w.end(); }
});
test("Slack slow, down or broken: the show airs, once, and the next push is told", async () => {
  const w = await world(); try {
    const s = await w.make(); let n = 0;
    for (const bad of Object.values(BAD)) { w.list = [String(n + 2), ...w.list]; w.broken = (p) => (p.includes("chat.postMessage") ? bad : null); const t = Date.now(); await s.lookForPushes(); n++; assert.equal(s.index.length, n); assert.ok(Date.now() - t < 5000); }
    w.broken = () => null; w.list = ["9", ...w.list]; await s.lookForPushes(); assert.equal(w.posted.length, 1); assert.equal(s.index.length, n + 1);
  } finally { await w.end(); }
});
test("a visitor always gets a plain sentence, soon", async () => {
  const url = `https://github.com/o/r/commit/${sha("a")}`, res = (s, b, h) => new Response(b, { status: s, headers: h });
  const hang = (_, o) => new Promise((_, no) => o.signal.addEventListener("abort", () => no(o.signal.reason)));
  const drip = async (_, o) => res(200, new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("{")); o.signal.addEventListener("abort", () => c.error(o.signal.reason)); } }), { "content-type": "text/plain" });
  const cases = { hang: [hang, /too long/], drip: [drip, /too long/], 403: [async () => res(403, "{}"), /right now/], 429: [async () => res(429, "{}"), /slow down/], 404: [async () => res(404, "{}"), /no public commit/], 500: [async () => res(500, "oops"), /right now/], json: [async () => res(200, "{oops"), /not a commit/], big: [async () => res(200, "x".repeat(7e6)), /too big/] };
  for (const [name, [doFetch, want]] of Object.entries(cases)) { const t = Date.now(); await assert.rejects(readPublicCommit(url, { doFetch, timeoutMs: 60 }), (e) => { assert.equal(e.friendly, true, `${name}: ${e.message}`); assert.match(e.message, want, name); return true; }); assert.ok(Date.now() - t < 5000, name); }
});
test("the Slack message is sent once more only when it surely never arrived", async () => {
  // the pitch takes longer than the connector list is remembered, so the list is read again just before Slack
  const w = await world(); let bad = () => null; try {
    const s = await w.make({ speak: async (l) => { forgetConnectors(); w.broken = bad; return { lines: l, duration: 1, envelope: [0] }; } }), once = (re, answer) => { let n = 1; return (p) => (re.test(p) && n-- > 0 ? answer : null); };
    const tries = () => w.seen.filter((p) => p.includes("chat.postMessage")).length;
    for (const [i, [what, broken, arrived, asked]] of [["no connector list", once(/^\/list/, { status: 500 }), 1, 1], ["out of calls", once(/chat\.post/, { status: 429 }), 1, 2], ["no answer", once(/chat\.post/, "slow"), 0, 1], ["500", once(/chat\.post/, { status: 500 }), 0, 1], ["always out of calls", (p) => (/chat\.post/.test(p) ? { status: 429 } : null), 0, 2]].entries()) {
      w.broken = () => null; w.posted.length = w.seen.length = 0; bad = broken; w.list = [String(i + 2), ...w.list]; await s.lookForPushes(); assert.equal(w.posted.length, arrived, what); assert.equal(tries(), asked, what);
    }
  } finally { await w.end(); }
});
