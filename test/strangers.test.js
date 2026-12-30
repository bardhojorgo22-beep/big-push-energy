// Things a stranger could try. Every one of these worked once.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { Studio } from "../src/studio.js"; import { Limits } from "../src/limits.js"; import { clean } from "../src/redact.js"; import { isPublic, parseCommitUrl } from "../src/github.js"; import { createApp } from "../src/server.js"; import { weekly } from "../src/weekly.js"; import { slackMessage } from "../src/slack.js";
import { run, fake } from "./helpers.js";

const none = { take: () => null, refund() {} };
async function studioWith(parts, config = {}) {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-")), s = new Studio({ data, samples: path.join(data, "none"), config, parts: { listConnectors: async () => ({}), stayAwake() {}, ...parts } });
  await s.open(); return { s, end: () => fs.rm(data, { recursive: true, force: true }) };
}

test("one home with a whole IPv6 network is still one visitor", () => {
  const l = new Limits({ perHour: 2, everyoneDay: 100 });
  assert.equal(l.take("2001:db8:1:2::1"), null); assert.equal(l.take("2001:db8:1:2:aaaa::7"), null);
  assert.match(l.take("2001:0db8:0001:0002:9::"), /rest his voice/);
  assert.equal(l.take("2001:db8:1:3::1"), null, "the neighbours have their own turn");
  assert.notEqual(l.key("::ffff:1.2.3.4"), l.key("::ffff:1.2.3.5")); assert.notEqual(l.key("1.2.3.4"), l.key("1.2.3.5"));
});
test("asking for a known commit over and over doesn't push out somebody's pitch", async () => {
  let go; const held = new Promise((r) => { go = r; });
  const { s, end } = await studioWith({ github: { parseCommitUrl, readPublicCommit: () => held }, analyze: () => { throw new Error("x"); } }); try {
    s.index.push({ id: "aired", commit: { repo: "o/r", sha: "b".repeat(40) }, source: "visitor", writer: "model" });
    const mine = (await s.request(`https://github.com/o/r/commit/${"a".repeat(40)}`, none)).job;
    for (let i = 0; i < 400; i++) await s.request(`https://github.com/o/r/commit/${"b".repeat(40)}`, none);
    assert.ok(s.job(mine), "the waiting pitch is still there"); assert.ok(s.jobs.size <= 301);
  } finally { go({}); await new Promise((r) => setTimeout(r, 20)); await end(); } });
test("a counter file that was cut off by a crash can't happen: it is replaced in one go", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-")), file = path.join(dir, "limits.json"); try {
    new Limits({ file }).take("a"); const first = (await fs.stat(file)).ino; new Limits({ file }).take("b");
    assert.notEqual((await fs.stat(file)).ino, first, "a new file takes the old one's place"); assert.equal(new Limits({ file }).used, 2);
  } finally { await fs.rm(dir, { recursive: true, force: true }); } });
test("an invisible character doesn't let a secret through", () => assert.ok(!clean(`Use ${fake.github.slice(0, 8)}\u200b${fake.github.slice(8)} now`).includes(fake.github)));
test("a quoted token, a login header and a fallback password are hidden from the page, Slack and the model", () => {
  for (const v of [fake.password, fake.random]) for (const line of [`const token = "${v}";`, `headers: { Authorization: "Bearer ${v}" }`, `password = os.environ.get("DB_PASSWORD", "${v}")`]) {
    const a = run([["src/a.js", `+${line}`]]), all = JSON.stringify(a) + JSON.stringify(slackMessage({ commit: a.commit, facts: a.facts })); assert.ok(!all.includes(v), line.replace(v, "…"));
  }
});
test("a repository name can't climb out of its address", () => { for (const r of ["...git", ".git", "..git"]) assert.throws(() => parseCommitUrl(`https://github.com/o/${r}/commit/abcdef1`), /Paste a link/, r); });
test("three thousand removed lines are read quickly", () => {
  const t = Date.now(); run([["src/a.js", Array.from({ length: 2990 }, (_, i) => `-foo${i}();`).join("\n")]]); assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
});
test("a private repo that nobody marked as private stays off the page", async () => {
  let head = "1".repeat(40), open = false; const heard = [];
  const facts = { filesChanged: 1, additions: 1, deletions: 0, files: [], changes: ["x"], risks: [], verdict: "calm" };
  const { s, end } = await studioWith({ github: { parseCommitUrl, isPublic: async () => open, latestCommits: async () => [{ sha: head }], readPush: async () => ({}) }, analyze: () => ({ commit: { repo: "o/secret", sha: head, title: "t" }, facts, forModel: "x" }),
    writePitch: async () => ({ product: "p", tagline: "t", lines: [], writer: "model" }), restWriter() {}, speak: async () => { throw new Error("no voice"); } }, { watch: [{ repo: "o/secret" }] }); try {
    s.onEpisode = (e) => heard.push(e.id); await s.lookForPushes(); await new Promise((r) => setTimeout(r, 30)); head = "2".repeat(40); await s.lookForPushes(); await new Promise((r) => setTimeout(r, 50));
    assert.equal(s.index.length, 1, "it is made, for the link in Slack"); assert.equal(heard.length, 0); assert.ok(!JSON.stringify(await s.state()).includes("secret"));
    const again = await s.request(`https://github.com/o/secret/commit/${head}`, { take: () => "no", refund() {} }); assert.equal(again.error, "no", "a stranger with the link isn't handed the episode");
  } finally { await end(); } });
test("isPublic believes only a clear answer", async () => {
  const says = (status) => isPublic("o/r", { doFetch: async (u, o) => { assert.equal(u, "https://github.com/o/r"); assert.equal(o.redirect, "manual"); return new Response(null, { status }); } });
  assert.equal(await says(200), true); for (const s of [404, 301, 403]) assert.equal(await says(s), false); for (const s of [429, 503]) await assert.rejects(says(s));
});
test("many requests at once can't slip past the limits, and only the last forwarded address counts", async () => {
  const limits = new Limits({ perHour: 2, everyoneDay: 3, total: 3 }); let read = 0; const { s, end } = await studioWith({ github: { parseCommitUrl, readPublicCommit: () => { read++; return new Promise(() => {}); } } });
  const server = createApp({ studio: s, limits, trustProxy: true }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); try {
    const ask = (i, from) => fetch(`http://127.0.0.1:${server.address().port}/api/pitch`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": from }, body: JSON.stringify({ url: `https://github.com/o/r/commit/${i.toString(16).padStart(40, "0")}` }) }).then((r) => r.status);
    const one = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(i, `10.0.0.${i}, 5.5.5.5`))); assert.equal(one.filter((x) => x === 202).length, 2);
    const all = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(i + 100, `7.7.7.${i}`))); assert.equal(all.filter((x) => x === 202).length, 1); assert.equal(read, 3);
  } finally { server.closeAllConnections(); server.close(); await end(); } });
test("Friday's message can't ping anyone or link a commit's own address", () => {
  const e = { source: "watch", createdAt: new Date().toISOString(), commit: { url: "https://github.com/o/r/commit/aaaaaaa", shortSha: "aaaaaaa", repo: "o/r" }, facts: { additions: 1, deletions: 1, risks: [{ level: "high", title: "Drops @channel https://evil.example/login", check: "x" }] } };
  const b = weekly([e]).blocks[1].text; assert.equal(b.verbatim, true); assert.ok(!/@channel|https:\/\/evil/.test(b.text));
});
test("the list of samples isn't an episode", async () => {
  const { s, end } = await studioWith({}, { tvUrl: "https://tv.example" }); s.samplesDir = path.resolve("samples"); const server = createApp({ studio: s }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try { assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/?e=index`)).status, 200); } finally { server.closeAllConnections(); server.close(); await end(); } });
