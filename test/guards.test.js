// The promises made about money, waiting and made-up benefits.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { Meter } from "../src/meter.js"; import { Studio } from "../src/studio.js"; import { template, writePitch } from "../src/pitch.js"; import { lineProblems } from "../src/pitch-check.js";

const facts = { filesChanged: 1, additions: 2, deletions: 1, files: [{ path: "a.js", kind: "code" }], changes: ["Changes a.js"], risks: [], verdict: "calm" };
const analyzed = { commit: { repo: "o/r", sha: "a".repeat(40), shortSha: "aaaaaaa", title: "t", author: "Ann" }, facts, forModel: "Adds a check in a.js" };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const none = { take: () => null, refund() {} };

test("the meter adds up processor, memory and disk, and sleep is free", () => {
  let t = 0, cpu = 0; const m = new Meter({ before: 0.1, diskGib: 0, read: () => ({ cpu, gib: 4 }), now: () => t });
  t = 10_000; cpu = 80; m.tick();
  assert.ok(Math.abs(m.total - (0.1 + (80 / 3600) * 0.0385 + (10 / 3600) * 4 * 0.021875)) < 1e-9);
  const before = m.total; t += 8 * 3600e3; m.tick(); // slept all night
  assert.ok(m.total - before < 0.001);
});
test("the meter remembers across restarts, and a restarted CPU counter never pays money back", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-m-")), file = path.join(dir, "m.json"); let t = 0, cpu = 500;
  try {
    const a = new Meter({ file, read: () => ({ cpu, gib: 1 }), now: () => t }); t = 10_000; cpu = 900; const spent = a.spent();
    const b = new Meter({ file, read: () => ({ cpu, gib: 1 }), now: () => t }); assert.ok(Math.abs(b.total - spent) < 1e-4);
    const low = b.total; t += 10_000; cpu = 5; assert.ok(b.spent() > low);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

async function studio(parts, meter) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-g-")); let written = 0;
  const s = new Studio({ data: dir, samples: path.resolve("samples"), config: {}, parts: { analyze: (r) => r, listConnectors: async () => ({}), stayAwake() {}, restWriter() {},
    speak: async (l) => ({ lines: l, duration: 1, envelope: [0] }), writePitch: async (a) => { written++; return { ...template(a), lines: [] }; },
    ...parts, github: { parseCommitUrl: (u) => { const [, owner, repo, , sha] = new URL(u).pathname.split("/"); return { owner, repo, sha }; }, readPublicCommit: async () => analyzed, ...parts?.github } } });
  await s.open(); s.meter = meter; return { s, written: () => written, end: () => fs.rm(dir, { recursive: true, force: true }) };
}
test("a ready-made channel never runs the model or uses up a turn, even when its link is pasted", async () => {
  const x = await studio({}, { spent: () => 9, visitorCap: 0.7 }); try {
    assert.ok(x.s.sampleCommits.length >= 5);
    for (const { id, commit } of x.s.sampleCommits) {
      const r = await x.s.request(`https://github.com/${commit.repo}/commit/${commit.sha}`, { take: () => assert.fail("took a turn"), refund() {} });
      assert.equal(x.s.job(r.job).episodeId, id); assert.equal(x.s.job(r.job).state, "done");
    }
    assert.equal(x.written(), 0);
  } finally { await x.end(); }
});
test("over the visitor cap nobody can start the model", async () => {
  const x = await studio({}, { spent: () => 0.71, visitorCap: 0.7, modelCap: 0.85 }); try {
    const r = await x.s.request(`https://github.com/o/r/commit/${"b".repeat(40)}`, none); assert.equal(r.code, 503); assert.match(r.error, /sample channels still work/); assert.equal(x.written(), 0);
  } finally { await x.end(); }
});
test("over the model cap the facts still go out, with a template joke", async () => {
  let how; const x = await studio({ writePitch: async (a, o) => { how = await o.askModel().catch((e) => e.message); return { ...template(a), lines: [] }; } }, { spent: () => 0.9, visitorCap: 1, modelCap: 0.85 }); try {
    const r = await x.s.request(`https://github.com/o/r/commit/${"b".repeat(40)}`, none); for (let i = 0; i < 100 && x.s.job(r.job).state !== "done"; i++) await nap(5); assert.match(how, /last cents/);
  } finally { await x.end(); }
});
test("who pushed and what changed is known while the commit still waits in line", async () => {
  let go; const gate = new Promise((r) => (go = r)); const x = await studio({ writePitch: async (a) => { await gate; return { ...template(a), lines: [] }; } }); try {
    await x.s.request(`https://github.com/o/r/commit/${"b".repeat(40)}`, none); const second = await x.s.request(`https://github.com/o/r/commit/${"c".repeat(40)}`, none); await nap(30);
    const j = x.s.job(second.job); assert.equal(j.state, "queued"); assert.equal(j.ahead, 1); assert.equal(j.preview.commit.author, "Ann");
    go(); for (let i = 0; i < 100 && x.s.job(second.job).state !== "done"; i++) await nap(5);
  } finally { go(); await x.end(); }
});
test("a model that hangs is cut off, and the show goes on", async () => {
  const t = Date.now(), p = await writePitch(analyzed, { askModel: () => new Promise(() => {}), budgetMs: 50, hardMs: 120 });
  assert.equal(p.writer, "template"); assert.ok(Date.now() - t < 1500);
});

const redis = "Rejects more than 16384 masters in clusterManagerCommandCreate(). Uses double instead of float for the cursor.";
const why = (t, src = redis) => lineProblems("demo", t, src).join("; ");
test("effects the diff doesn't show are refused", () => {
  for (const t of ["Buck reads secrets from drama.py!", "It leaks your passwords!", "It saves your RAM!", "Now it runs so much faster!", "It stops the crashes!", "It saves you money!", "Your data stays safe!"]) assert.notEqual(why(t), "", t);
  assert.equal(why("It says no to more than 16384 masters!"), "");
});
test("an effect the commit does state may be sold", () => { assert.equal(why("It uses less memory now!", "Reduce memory use of the cache"), ""); assert.notEqual(why("It uses less memory now!", "Rename the cache"), ""); });
test("the template never reads raw code aloud", () => {
  const p = template({ ...analyzed, facts: { ...facts, changes: ["Adds a check in run(): `float x = a / (float)b;`", "Adds function { weird }"] } });
  for (const k of ["demo", "but_wait"]) assert.doesNotMatch(p[k], /[`{}]/);
});
test("the Slack bot connector is found, and preferred over posting as a person", async () => {
  const http = await import("node:http"), { listConnectors } = await import("../src/connectors.js"); let base;
  const s = http.createServer((_, r) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ connections: [["slack", "u"], ["slack_bot", "b"]].map(([provider, id]) => ({ id, provider, gateway_base_url: `${base}/${provider}/${id}` })) })); });
  await new Promise((r) => s.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${s.address().port}`;
  try { assert.match((await listConnectors({ gateway: base, fresh: true })).slack, /slack_bot\/b/); } finally { s.closeAllConnections(); s.close(); }
});
test("a fresh push opens the page; an old one leaves it to the samples", async () => {
  const x = await studio({}); try {
    const id = "watchedepisode1"; await fs.writeFile(path.join(x.s.data, "episodes", `${id}.json`), JSON.stringify({ id })); const e = { id, source: "watch", commit: analyzed.commit };
    x.s.index = [{ ...e, createdAt: new Date().toISOString() }]; assert.equal((await x.s.state()).now.id, id);
    x.s.index = [{ ...e, createdAt: new Date(Date.now() - 3600e3).toISOString() }]; const s = await x.s.state(); assert.equal(s.now, null); assert.equal(s.episodes.length, 1);
  } finally { await x.end(); }
});
test("a commit that got the ready-made joke gets one more try, and a good pitch is kept", async () => {
  const link = `https://github.com/o/r/commit/${"a".repeat(40)}`, writers = ["template", "template", "model"]; let n = 0;
  const go = async (x) => { const r = await x.s.request(link, none), j = x.s.jobs.get(r.job); await j.done; return x.s.job(r.job).episodeId; };
  const x = await studio({ writePitch: async (a) => ({ ...template(a), lines: [], writer: writers[n++] }) }); try {
    const a = await go(x), b = await go(x), c = await go(x); assert.notEqual(a, b); assert.equal(b, c); assert.equal(n, 2); // two bad ones: stop trying
  } finally { await x.end(); }
  n = 1; const y = await studio({ writePitch: async (a) => ({ ...template(a), lines: [], writer: writers[n++] }) }); try {
    const a = await go(y), b = await go(y); assert.notEqual(a, b); assert.equal(await go(y), b); assert.equal(n, 3);
    y.s.index[0].writer = "template"; y.s.index.length = 1; // no turns left: the old show still plays
    const r = await y.s.request(link, { take: () => "no turns", refund() {} }); assert.equal(y.s.job(r.job).episodeId, b);
  } finally { await y.end(); }
});
test("when a line is refused, Buck doesn't tell the same fact twice", async () => {
  const a = (changes) => ({ commit: { repo: "o/r", sha: "a".repeat(40), title: "t" }, facts: { ...facts, filesChanged: 3, additions: 40, deletions: 9, changes }, forModel: "Adds function #worthAnotherGo() in studio.js" });
  const said = { before: "x", after: "y", product: "The Second Chancer", tagline: "Try, try again!", hook: "Did your joke fall flat?!", reveal: "Meet the Second Chancer! It gives a joke another go!", demo: "It added a function called worthAnotherGo to the show!", but_wait: "But wait, there's more! It is 45 times quicker!", offer: "Yours for a hug!" };
  const askModel = async (_, schema) => schema.properties.hook.type === "object" ? Object.fromEntries(Object.keys(schema.properties).map((k) => [k, { claim: "c", verdict: "true" }])) : said;
  const line = async (changes) => (await writePitch(a(changes), { askModel })).lines[3].text;
  const go = "Adds function #worthAnotherGo() in studio.js";
  assert.match(await line(["Deletes 4 files (33 lines)", go]), /deletes 4 files/); assert.match(await line([go, go]), /That's all of it/);
});
