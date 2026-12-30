// What is kept on disk has to survive a full disk, a kill and a file that went bad.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process";
import { Limits } from "../src/limits.js"; import { Meter } from "../src/meter.js"; import { Studio } from "../src/studio.js"; import { createApp } from "../src/server.js"; import { template } from "../src/pitch.js";

const analyzed = { commit: { repo: "o/r", sha: "a".repeat(40), shortSha: "aaaaaaa", title: "t", author: "Ann" }, facts: { filesChanged: 1, additions: 2, deletions: 1, files: [], changes: ["Changes a.js"], risks: [], verdict: "calm" }, forModel: "Changes a.js" };
const link = (c) => `https://github.com/o/r/commit/${c.repeat(40)}`;
const show = (id, n = 0, source = "visitor") => ({ id, createdAt: new Date(1.7e12 + n * 1000).toISOString(), source, commit: { ...analyzed.commit, sha: String(n).padStart(40, "0") }, facts: analyzed.facts, pitch: { product: "p", lines: [], writer: "model" }, audio: null });
async function folder() { const dir = await fs.mkdtemp(path.join(process.env.BPE_TEST_TMP || os.tmpdir(), "bpe-disk-")); for (const d of ["episodes", "audio"]) await fs.mkdir(path.join(dir, d)); return { dir, at: (...p) => path.join(dir, ...p), end: () => fs.rm(dir, { recursive: true, force: true }) }; }
async function studio(dir, parts = {}) {
  const s = new Studio({ data: dir, samples: path.join(dir, "none"), config: {}, parts: { analyze: (r) => r, listConnectors: async () => ({}), stayAwake() {}, restWriter() {}, writePitch: async (a) => ({ ...template(a), lines: [], writer: "model" }), speak: async (l, f) => { await fs.writeFile(f, "sound"); return { lines: l, duration: 1, envelope: [0] }; },
    ...parts, github: { parseCommitUrl: (u) => { const [, owner, repo, , sha] = new URL(u).pathname.split("/"); return { owner, repo, sha }; }, readPublicCommit: async (u) => ({ ...analyzed, commit: { ...analyzed.commit, sha: u.slice(-40) } }), ...parts.github } } });
  await s.open(); return s;
}
async function make(s, c) { let back = 0; const r = await s.request(link(c), { take: () => null, refund: () => back++ }); await s.jobs.get(r.job).done; return { ...s.job(r.job), back }; }

test("a full disk doesn't wipe the counters or the list of seen pushes", { skip: process.platform === "win32" }, async () => {
  const x = await folder(); try {
    await fs.writeFile(x.at("limits.json"), JSON.stringify({ all: [Date.now()], used: 40 })); await fs.writeFile(x.at("meter.json"), JSON.stringify({ dollars: 0.66 })); await fs.writeFile(x.at("seen.json"), JSON.stringify({ "o/r#": "old" }));
    const url = (f) => JSON.stringify(new URL(`../src/${f}`, import.meta.url)), code = `import { Limits } from ${url("limits.js")}; import { Meter } from ${url("meter.js")}; import { Studio } from ${url("studio.js")};
      const at = ${JSON.stringify(x.dir + "/")}; let t = 0; new Limits({ file: at + "limits.json", total: 45 }).take("1.2.3.4"); new Meter({ file: at + "meter.json", read: () => ({ cpu: 1, gib: 1 }), now: () => (t += 10000) }).tick();
      const s = new Studio({ data: at, samples: at + "none", config: {}, parts: { stayAwake() {}, github: { latestCommits: async () => [{ sha: "new" }] } } }); await s.open(); s.config.watch = [{ repo: "o/second" }]; await s.lookForPushes(); console.log("still running");`;
    const r = spawnSync("sh", ["-c", 'ulimit -f 0; exec "$0" --input-type=module -e "$1"', process.execPath, code], { encoding: "utf8" }); // no file may grow: every write fails half way, as on a full disk
    assert.match(r.stdout, /still running/, r.stderr); assert.match(r.stderr, /limits: EFBIG[^]*meter: EFBIG[^]*o\/second: EFBIG/);
    assert.equal(new Limits({ file: x.at("limits.json") }).used, 40); assert.equal(new Meter({ file: x.at("meter.json") }).total, 0.66); assert.deepEqual(JSON.parse(await fs.readFile(x.at("seen.json"), "utf8")), { "o/r#": "old" });
  } finally { await x.end(); }
});
test("no room for a second file: the counters are still kept", async () => {
  const x = await folder(); try {
    for (const f of ["limits.json.new", "meter.json.new"]) await fs.mkdir(x.at(f)); // stands in for a disk without one free block
    await fs.writeFile(x.at("limits.json"), JSON.stringify({ all: [], used: 40 })); await fs.writeFile(x.at("meter.json"), JSON.stringify({ dollars: 0.6600012345 })); // longer than what comes next
    let t = 0; new Limits({ file: x.at("limits.json"), total: 45 }).take("1.2.3.4"); const m = new Meter({ file: x.at("meter.json"), read: () => ({ cpu: t / 1000, gib: 1 }), now: () => t }); t = 10_000; m.tick();
    assert.equal(new Limits({ file: x.at("limits.json") }).used, 41); assert.ok(Math.abs(new Meter({ file: x.at("meter.json") }).total - m.total) < 1e-5); assert.ok(m.total > 0.6601);
  } finally { await x.end(); }
});
test("a show that can't be saved gives the turn back, leaves nothing behind, and the next one works", async () => {
  const x = await folder(); let full = true; try {
    const s = await studio(x.dir, { speak: async (l, f) => { await fs.writeFile(f, "sound"); if (full) await fs.rename(x.at("episodes"), x.at("gone")); return { lines: l, duration: 1, envelope: [0] }; } });
    const a = await make(s, "b"); assert.equal(a.state, "failed"); assert.equal(a.back, 1); assert.equal(s.index.length, 0); assert.deepEqual(await fs.readdir(x.at("audio")), []);
    full = false; await fs.rename(x.at("gone"), x.at("episodes")); const b = await make(s, "c"); assert.equal(b.state, "done"); assert.ok(await s.episode(b.episodeId));
  } finally { await x.end(); }
});
test("old shows go, sound included, and one that won't go doesn't spoil the new show", async () => {
  const x = await folder(); try {
    for (let i = 0; i < 80; i++) { await fs.writeFile(x.at("episodes", `show${i}.json`), JSON.stringify(show(`show${i}`, i))); if (i) await fs.writeFile(x.at("audio", `show${i}.wav`), "sound"); }
    await fs.mkdir(x.at("audio", "show0.wav")); // stands in for a file that can't be deleted
    const s = await studio(x.dir), a = await make(s, "b"); assert.equal(a.state, "done", a.error); assert.equal(a.back, 0);
    const b = await make(s, "c"); assert.equal(b.state, "done"); assert.equal(s.index.length, 80);
    const left = await fs.readdir(x.at("episodes")), sound = await fs.readdir(x.at("audio")); assert.equal(left.length, 80); assert.ok(!left.includes("show0.json") && !left.includes("show1.json") && !sound.includes("show1.wav") && sound.includes("show2.wav"));
  } finally { await x.end(); }
});
test("half-written, empty and missing files: the server starts, and playing them doesn't stop it", async () => {
  const x = await folder(); let app; try {
    for (const f of ["config.json", "seen.json", "limits.json", "meter.json"]) await fs.writeFile(x.at(f), f < "m" ? "" : '{"dol');
    await fs.writeFile(x.at("episodes", "empty1.json"), ""); await fs.writeFile(x.at("episodes", "half1.json"), JSON.stringify(show("half1")).slice(0, 90)); await fs.writeFile(x.at("episodes", "good1.json"), JSON.stringify(show("good1")));
    await fs.writeFile(x.at("audio", "good1.wav"), ""); // the machine was cut off before the sound reached the disk
    const s = await studio(x.dir); assert.deepEqual(s.index.map((e) => e.id), ["good1"]); assert.equal(new Limits({ file: x.at("limits.json") }).used, 0); assert.equal(new Meter({ file: x.at("meter.json"), before: 0.2 }).total, 0.2);
    app = createApp({ studio: s, limits: new Limits() }); await new Promise((r) => app.listen(0, "127.0.0.1", r)); const get = (p, o) => fetch(`http://127.0.0.1:${app.address().port}${p}`, o).then((r) => r.status, (e) => e.cause?.code ?? e.message);
    assert.equal(await get("/api/episodes/good1"), 200); assert.equal(await get("/api/episodes/half1"), 404); assert.equal(await get("/audio/none1.wav"), 404);
    assert.equal(await get("/audio/good1.wav"), 404); assert.equal(await get("/audio/good1.wav", { headers: { range: "bytes=0-" } }), 404); assert.equal(await get("/healthz"), 200);
  } finally { app?.closeAllConnections(); app?.close(); await x.end(); }
});
