import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { createApp } from "../src/server.js"; import { Studio } from "../src/studio.js"; import { Limits } from "../src/limits.js"; import { template } from "../src/pitch.js";

const facts = { filesChanged: 1, additions: 2, deletions: 1, files: [{ path: "a.js", status: "modified", additions: 2, deletions: 1, kind: "code" }], changes: ["Changes a.js"], risks: [], verdict: "calm" };
const commit = (sha, repo = "o/r") => ({ repo, sha, shortSha: sha.slice(0, 7), url: `https://github.com/${repo}/commit/${sha}`, author: "A", title: "t", date: "2026-12-29T00:00:00Z", branch: "main", count: 1 });
async function setup({ config, limits, parts = {}, slow = 0 } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-")), told = []; let head = "1".repeat(40), made = 0;
  const github = {
    parseCommitUrl(u) { const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/commit\/([0-9a-f]{7,40})$/.exec(u); if (!m) throw Object.assign(new Error("Paste a link to a public GitHub commit."), { friendly: true }); return { owner: m[1], repo: m[2], sha: m[3] }; },
    readPublicCommit: async (u) => { if (u.includes("/gone/")) throw Object.assign(new Error("GitHub doesn't know that commit."), { friendly: true }); return { commit: commit(u.split("/").pop(), u.split("/").slice(3, 5).join("/")) }; },
    isPublic: async (repo) => repo !== "o/secret", latestCommits: async () => [{ sha: head }], readPush: async ({ repo, after }) => ({ commit: commit(after, repo) }),
  };
  const studio = new Studio({ data: dir, samples: path.join(dir, "none"), config, parts: {
    github, analyze: (r) => ({ commit: r.commit, facts, forModel: "x" }), listConnectors: async () => ({ github: "g", slack: "s" }), stayAwake() {},
    writePitch: async (a) => { made++; await new Promise((r) => setTimeout(r, slow)); const p = template(a); return { ...p, lines: [{ text: p.hook, mood: "yell" }], writer: "model" }; },
    speak: async (l, f) => { await fs.writeFile(f, Buffer.alloc(1000)); return { lines: l.map((x) => ({ ...x, start: 0, end: 1 })), duration: 1, envelope: [0] }; },
    slack: { postToSlack: async (e, o) => { told.push([e, o]); } }, ...parts } });
  await studio.open(); const server = createApp({ studio, limits }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (p, body, headers = {}) => { const r = await fetch(base + p, body === undefined ? { headers } : { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }); return { status: r.status, headers: r.headers, json: await r.json().catch(() => null) }; };
  const finish = async (job) => { for (let i = 0; i < 200; i++) { const j = (await call(`/api/jobs/${job}`)).json; if (j.state === "done" || j.state === "failed") return j; await new Promise((r) => setTimeout(r, 10)); } throw new Error("never finished"); };
  return { studio, server, base, call, finish, told, push: (s) => { head = s; }, made: () => made, end: async () => { server.closeAllConnections(); server.close(); await fs.rm(dir, { recursive: true, force: true }); } };
}
const link = (c, repo = "o/r") => ({ url: `https://github.com/${repo}/commit/${c.repeat(40)}` });

test("a visitor's commit becomes an episode with sound; the same commit isn't made twice", async () => {
  const s = await setup(); try {
    const a = await s.call("/api/pitch", link("a")); assert.equal(a.status, 202); const j = await s.finish(a.json.job); assert.equal(j.state, "done");
    const e = await s.call(`/api/episodes/${j.episodeId}`); assert.equal(e.json.commit.sha, "a".repeat(40)); assert.equal((await fetch(s.base + e.json.audio.url)).status, 200);
    const part = await fetch(s.base + e.json.audio.url, { headers: { range: "bytes=10-19" } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 10);
    const b = await s.call("/api/pitch", link("a")); assert.equal((await s.finish(b.json.job)).episodeId, j.episodeId); assert.equal(s.made(), 1);
    assert.equal((await s.call("/api/state")).json.episodes.length, 0, "strangers' commits are not listed for everyone");
  } finally { await s.end(); } });
test("limits: per visitor, for everyone, and failures are given back", async () => {
  const s = await setup({ limits: new Limits({ perHour: 2, everyoneDay: 5, total: 5 }) }); try {
    const f = await s.call("/api/pitch", link("f", "gone/r")); const j = await s.finish(f.json.job); assert.match(j.error, /doesn't know/);
    for (const c of "ab") await s.finish((await s.call("/api/pitch", link(c))).json.job);
    const no = await s.call("/api/pitch", link("c")); assert.equal(no.status, 429); assert.match(no.json.error, /rest his voice/); assert.equal((await s.call("/api/state")).json.live.leftToday, 3);
    assert.equal((await s.call("/api/pitch", link("d"), { "x-forwarded-for": "9.9.9.9" })).status, 429, "a made-up address header doesn't help");
  } finally { await s.end(); } });
test("bad requests get a friendly no", async () => {
  const s = await setup(); try {
    for (const b of [{ url: "https://evil.example/o/r/commit/aaaaaaa" }, { url: "https://github.com@evil.example/" }, {}, "{", { url: 5 }]) assert.equal((await s.call("/api/pitch", b)).status, 400);
    assert.equal((await s.call("/api/pitch", { url: "x".repeat(5000) }).catch(() => ({ status: 413 }))).status, 413);
    for (const p of ["/..%2f..%2fpackage.json", "/%2e%2e/package.json", "/api/episodes/..%2f..%2fseen", "/audio/..%2fx.wav", "/%00", "/%zz"]) assert.ok([404, 500].includes((await s.call(p)).status), p);
    const r = await s.call("/api/state"); assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
  } finally { await s.end(); } });
test("a queue that is full says so", async () => {
  const s = await setup({ slow: 150, limits: new Limits({ perHour: 50, perDay: 50 }) }); try {
    const all = await Promise.all([..."0123456789"].map((c) => s.call("/api/pitch", link(c)))); assert.ok(all.some((r) => r.status === 429 && /operators/.test(r.json.error))); assert.ok(all.filter((r) => r.status === 202).length >= 5);
  } finally { await s.end(); } });
test("the doorbell: a new push airs once and is told to Slack; private pushes stay off the public page", async () => {
  const s = await setup({ config: { watch: [{ repo: "o/open" }, { repo: "o/hidden", private: true }], slackChannel: "C1", tvUrl: "https://tv.example/" } }); try {
    await new Promise((r) => setTimeout(r, 50)); assert.equal(s.told.length, 0, "nothing is announced at first start");
    const ev = await fetch(s.base + "/api/events"), rd = ev.body.getReader(); await rd.read();
    s.push("2".repeat(40)); for (let i = 0; i < 3; i++) assert.equal((await s.call("/hook", "not even json")).status, 202);
    for (let i = 0; i < 100 && s.told.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    await new Promise((r) => setTimeout(r, 60)); assert.equal(s.told.length, 2); assert.match(s.told[0][1].tvUrl, /^https:\/\/tv\.example\/\?e=/);
    const st = (await s.call("/api/state")).json, text = JSON.stringify(st); assert.equal(st.episodes.length, 1); assert.ok(!text.includes("hidden"), "no trace of the private repo");
    const heard = new TextDecoder().decode((await rd.read()).value); assert.match(heard, /event: episode/); assert.ok(heard.includes(st.episodes[0].id)); await rd.cancel();
    const hidden = s.told.find(([e]) => e.private)[0]; assert.equal((await s.call(`/api/episodes/${hidden.id}`)).status, 200, "the link from Slack works"); assert.ok(hidden.id.length >= 18);
    const again = await s.call("/api/pitch", { url: `https://github.com/o/hidden/commit/${"2".repeat(40)}` }); assert.notEqual((await s.finish(again.json.job)).episodeId, hidden.id);
  } finally { await s.end(); } });
test("if the voice breaks, the pitch still airs with captions", async () => {
  const s = await setup({ parts: { speak: async () => { throw new Error("no voice"); } } }); try {
    const j = await s.finish((await s.call("/api/pitch", link("a"))).json.job); const e = (await s.call(`/api/episodes/${j.episodeId}`)).json; assert.equal(e.audio, null); assert.ok(e.pitch.lines[0].end > 1);
  } finally { await s.end(); } });

test("the shared count survives a restart, and the last pitch is the last", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-l-")), file = path.join(dir, "limits.json"), make = () => new Limits({ perHour: 9, perDay: 9, everyoneDay: 9, total: 3, file });
  let l = make(); assert.equal(l.take("a"), null); assert.equal(l.take("b"), null); l = make(); assert.equal(l.leftToday(), 1); assert.equal(l.take("c"), null); assert.match(l.take("d"), /one dollar/); l.refund("c"); l = make(); assert.equal(l.leftToday(), 1);
  assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(file, "utf8"))), ["all", "used"], "nothing about visitors is kept"); await fs.rm(dir, { recursive: true });
});

test("the share card gets a full address, and only from a clean one", async () => {
  for (const [tvUrl, want] of [["https://tv.example", /og:image" content="https:\/\/tv\.example\/og\.jpg"/], ['https://x"><script>', /og:image" content="\/og\.jpg"/]]) {
    const s = await setup({ config: { watch: [], slackChannel: null, tvUrl } }); try { assert.match(await (await fetch(s.base + "/")).text(), want); } finally { await s.end(); }
  }
});

test("a shared link names its show, harmlessly, and never a private one", async () => {
  const s = await setup({ config: { watch: [], slackChannel: null, tvUrl: "https://tv.example" } }); try {
    const j = await s.finish((await s.call("/api/pitch", link("a"))).json.job), file = path.join(s.studio.data, "episodes", `${j.episodeId}.json`), ep = JSON.parse(await fs.readFile(file, "utf8"));
    const page = async (q) => /og:title" content="([^\n]*)">/.exec(await (await fetch(`${s.base}/?e=${q}`)).text())[1];
    ep.pitch.product = `The "$&" <script>`; await fs.writeFile(file, JSON.stringify(ep));
    assert.equal(await page(j.episodeId), "Buck is selling: The &#34;$&#38;&#34; &#60;script&#62;");
    for (const q of ["nope123", "..%2f..%2fseen", ""]) assert.equal(await page(q), "Big Push Energy");
    ep.private = true; await fs.writeFile(file, JSON.stringify(ep)); assert.equal(await page(j.episodeId), "Big Push Energy");
  } finally { await s.end(); }
});

test("an office full of visitors behind one address can all open the page and wait for a pitch", async () => {
  const s = await setup(); try {
    const get = async (p, n) => { const r = await Promise.all(Array.from({ length: n }, () => fetch(s.base + p).then(async (x) => { await x.arrayBuffer(); return x.status; }))); return r.filter((x) => x === 429).length; };
    let no = 0; for (let i = 0; i < 6; i++) no += await get("/js/dom.js", 60) + await get("/api/state", 60); assert.equal(no, 0); // about 20 page loads and 6 people waiting
    for (let i = 0; i < 10; i++) no += await get("/api/state", 60); assert.ok(no > 0, "but not without end");
    assert.equal(await get("/", 1), 0, "and the page itself still opens");
  } finally { await s.end(); }
});
test("a visitor who leaves in the middle of the sound doesn't leave the file open", { skip: process.platform !== "linux" }, async () => {
  const s = await setup(); try {
    const wav = path.join(s.studio.data, "audio", "long-tape.wav"); await fs.writeFile(wav, ""); await fs.truncate(wav, 32 * 1024 * 1024);
    const open = async () => (await Promise.all((await fs.readdir("/proc/self/fd")).map((f) => fs.readlink(`/proc/self/fd/${f}`).catch(() => "")))).filter((f) => f === wav).length;
    for (let i = 0; i < 5; i++) { const stop = new AbortController(), r = await fetch(s.base + "/audio/long-tape.wav", { signal: stop.signal }), rd = r.body.getReader(); await rd.read(); if (!i) assert.equal(await open(), 1); stop.abort(); await rd.read().catch(() => {}); }
    for (let i = 0; i < 100 && (await open()); i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(await open(), 0);
  } finally { await s.end(); } });
test("a file that hasn't changed isn't sent twice, and a changed one is never glued to an old half", async () => {
  const s = await setup(); try {
    const wav = path.join(s.studio.data, "audio", "same-tape.wav"), get = (headers) => fetch(s.base + "/audio/same-tape.wav", { headers }); await fs.writeFile(wav, "0123456789");
    const tag = (await get({})).headers.get("etag"); assert.ok(tag);
    for (const t of [tag, `W/${tag}`, `"old", ${tag}`]) { const r = await get({ "if-none-match": t }); assert.equal(r.status, 304, t); assert.equal(await r.text(), ""); assert.equal(r.headers.get("etag"), tag); }
    assert.equal((await get({ range: "bytes=2-3", "if-range": tag })).status, 206);
    await fs.writeFile(wav, "a longer tape"); const r = await get({ range: "bytes=2-3", "if-range": tag }); assert.equal(r.status, 200); assert.equal(await r.text(), "a longer tape");
    assert.equal((await get({ "if-none-match": tag })).status, 200);
  } finally { await s.end(); } });
