// Locks that were real but untested: each of these could be taken out and every other test still passed.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { createApp } from "../src/server.js"; import { Studio } from "../src/studio.js"; import { Limits } from "../src/limits.js"; import { template } from "../src/pitch.js";
import { parseCommitUrl } from "../src/github.js"; import { clean, findSecrets, redact } from "../src/redact.js"; import { run, fake } from "./helpers.js";

const facts = { filesChanged: 1, additions: 2, deletions: 1, files: [{ path: "a.js", status: "modified", additions: 2, deletions: 1, kind: "code" }], changes: ["Changes a.js"], risks: [], verdict: "calm" };
const commit = (repo, sha) => ({ repo, sha, shortSha: sha.slice(0, 7), url: `https://github.com/${repo}/commit/${sha}`, author: "A", title: "t", date: "2026-12-29T00:00:00Z", branch: "main", count: 1 });
async function onAir({ config = {}, meter, ...app } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-k-")); let head = "1".repeat(40);
  const studio = new Studio({ data: path.join(dir, "data"), samples: path.join(dir, "none"), config, parts: {
    github: { parseCommitUrl, isPublic: async () => true, readPublicCommit: async (u) => { const t = parseCommitUrl(u); return { commit: commit(`${t.owner}/${t.repo}`, t.sha) }; }, latestCommits: async () => [{ sha: head }], readPush: async ({ repo, after }) => ({ commit: commit(repo, after) }) },
    analyze: (r) => ({ commit: r.commit, facts, forModel: "x" }), listConnectors: async () => ({}), stayAwake() {}, restWriter() {}, slack: {},
    writePitch: async (a) => ({ ...template(a), lines: [] }), speak: async (lines) => ({ lines, duration: 1, envelope: [0] }) } });
  await studio.open(); studio.meter = meter; const server = createApp({ studio, ...app }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const order = async (c, headers) => (await fetch(`${base}/api/pitch`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ url: `https://github.com/o/r/commit/${c.repeat(40)}` }) })).status;
  return { studio, base, order, push: (sha) => { head = sha; }, end: async () => { server.closeAllConnections(); server.close(); await fs.rm(dir, { recursive: true, force: true }); } };
}

test("neither a private push nor a visitor's pitch is announced on the public event line", { timeout: 10_000 }, async () => {
  const s = await onAir({ config: { watch: [{ repo: "o/hidden", private: true }, { repo: "o/open" }] } }); try {
    while (s.studio.looking || Object.keys(s.studio.seen).length < 2) await new Promise((r) => setTimeout(r, 5)); // the first look only takes notes
    const line = (await fetch(`${s.base}/api/events`)).body.getReader(); let heard = "";
    assert.equal(await s.order("b"), 202); while (!s.studio.index.length) await new Promise((r) => setTimeout(r, 5)); // a visitor's pitch, for that visitor only
    s.push("2".repeat(40)); await s.studio.lookForPushes(); // the private one is made first, so it would be heard first
    const [open, hidden] = [false, true].map((p) => s.studio.index.find((e) => e.source === "watch" && e.private === p).id);
    while (!heard.includes(open)) heard += new TextDecoder().decode((await line.read()).value); await line.cancel();
    assert.equal(heard.split("event: episode").length - 1, 1); assert.ok(!heard.includes(hidden), "whoever hears the id can open the episode");
  } finally { await s.end(); }
});

// Real shapes, made-up values, joined here so the repository never holds one.
const mix = "q7Zt2LmX9vBn4KcR8wYp3HsD6fGj5TaE1uQoViNbMlPkWxSrCyAzUeIdFhOg0J", hex = "7f3a9c1e5b8d2064".repeat(4);
const SHAPES = {
  "GitHub token": ["github", "_pat_", mix.slice(0, 22), "_", mix.slice(4, 40)], "GitLab token": ["gl", "pat-", mix.slice(0, 20)], "Slack app token": ["xa", "pp-1-", mix.slice(0, 30)],
  "Slack webhook URL": ["hooks.sl", "ack.com/services/", "T0", mix.slice(0, 8), "/B0", mix.slice(8, 16), "/", mix.slice(16, 40)], "Stripe webhook secret": ["wh", "sec_", mix.slice(0, 32)],
  "Google OAuth secret": ["GOC", "SPX-", mix.slice(0, 28)], "Anthropic API key": ["sk-", "ant-", "api03-", mix.slice(0, 40)], "OpenAI API key": ["sk-", "proj-", mix.slice(0, 20), "T3Blbk", "FJ", mix.slice(20, 40)],
  "OpenRouter API key": ["sk-", "or-v1-", hex], "npm token": ["np", "m_", mix.slice(0, 36)], "PyPI token": ["py", "pi-AgE", mix.slice(0, 30), "-", mix.slice(30, 60)], "SendGrid key": ["S", "G.", mix.slice(0, 22), ".", mix.slice(10, 53)],
  "Hugging Face token": ["h", "f_", mix.slice(0, 34)], "Fly.io token": ["fm", "2_", mix.slice(0, 44)], "signed login token (JWT)": ["ey", "J", mix.slice(0, 20), ".ey", "J", mix.slice(20, 50), ".", mix.slice(5, 45)],
};
for (const [name, parts] of Object.entries(SHAPES)) test(`found and hidden: ${name}`, () => {
  const key = parts.join(""), end = key.slice(-12);
  assert.ok(findSecrets(`x = ${key}`).some((s) => s.name === name && s.value === key), "found");
  assert.ok(!redact(`x = ${key}`).includes(end), "hidden");
  const out = run([["src/a.js", `+const a = '${key}';`]], `Use ${key}`);
  assert.ok(out.facts.risks.some((r) => r.id === "secret" && r.level === "high" && r.title.includes(name)), JSON.stringify(out.facts.risks.map((r) => r.title))); assert.ok(!JSON.stringify(out).includes(end), "nowhere in the episode");
});
test("a password without quotes is hidden too, as in .env files, YAML and commit titles", () => {
  for (const [line, value] of [[`DB_PASSWORD=${fake.password}`, fake.password], [`api_key: ${fake.random}`, fake.random], [`export AUTH_TOKEN=${fake.random}`, fake.random]]) {
    assert.ok(!redact(line).includes(value), "hidden"); assert.ok(!JSON.stringify(run([["deploy/app.yml", `+${line}`]], `Set ${line}`)).includes(value), "nowhere in the episode");
  }
});
test("a secret is hidden before a long line is cut, so no half of it stays", () => {
  for (const key of [fake.github, fake.stripe, SHAPES["Anthropic API key"].join("")]) for (let max = 44; max < 80; max += 5) assert.ok(!clean(`${"word ".repeat(8)}${key}`, max).includes(key.slice(9, 13)), `cut at ${max}`);
});

test("one visitor gets so many pitches an hour and a day, all visitors together so many a day, and a day later it starts again", () => {
  const HOUR = 3600e3; let t = 1e12; const l = new Limits({ perHour: 2, perDay: 3, everyoneDay: 5, now: () => t }), ok = (ip) => assert.equal(l.take(ip), null);
  ok("a"); ok("a"); assert.match(l.take("a"), /Try again in an hour/); t += HOUR + 1; ok("a"); t += HOUR + 1; assert.match(l.take("a"), /3 pitches today/);
  ok("b"); ok("c"); assert.equal(l.leftToday(), 0); assert.match(l.take("d"), /sold out for today/); assert.equal(l.leftToday(), 0);
  t += 24 * HOUR + 1; assert.equal(l.leftToday(), 5); ok("a"); ok("d"); assert.equal(l.leftToday(), 3);
});
test("with no settings at all, a crowd still can't empty the demo", () => {
  const l = new Limits(), made = (n, ip) => Array.from({ length: n }, (_, i) => l.take(ip(i))).filter((x) => x === null).length;
  assert.equal(made(50, () => "one"), 2); assert.equal(made(500, (i) => `other ${i}`), 8);
});

test("behind the proxy, as on the live site, a made-up address doesn't buy more turns", async () => {
  const s = await onAir({ trustProxy: true, limits: new Limits({ perHour: 1, perDay: 9, everyoneDay: 99 }) }); try {
    assert.equal(await s.order("a", { "x-forwarded-for": "1.1.1.1, 7.7.7.7" }), 202); // the proxy writes the last one, the visitor may invent the rest
    assert.equal(await s.order("b", { "x-forwarded-for": "2.2.2.2, 7.7.7.7" }), 429);
    assert.equal(await s.order("c", { "fly-client-ip": "8.8.8.8", "x-forwarded-for": "3.3.3.3" }), 202); assert.equal(await s.order("d", { "fly-client-ip": "8.8.8.8", "x-forwarded-for": "4.4.4.4" }), 429);
    assert.equal(await s.order("e", { "x-forwarded-for": "9.9.9.9" }), 202, "two people behind one proxy are two people");
  } finally { await s.end(); }
});

test("files next to the public folder (settings, private episodes) can't be fetched", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-p-")), publicDir = path.join(dir, "public"); for (const d of ["public", "public-old", "data"]) await fs.mkdir(path.join(dir, d));
  for (const f of ["config.json", "data/config.json", "public-old/x.txt"]) await fs.writeFile(path.join(dir, f), "keep out"); await fs.writeFile(path.join(publicDir, "a.txt"), "welcome");
  const s = await onAir({ publicDir }); try {
    const get = async (p) => { const r = await fetch(s.base + p); return [r.status, await r.text()]; }; assert.deepEqual(await get("/a.txt"), [200, "welcome"]);
    for (const p of ["/..%2fconfig.json", "/..%2fdata%2fconfig.json", "/%2e%2e%2fconfig.json", "/..%2fpublic-old%2fx.txt", "/x/..%2f..%2fconfig.json"]) { const [status, text] = await get(p); assert.equal(status, 404, p); assert.ok(!text.includes("keep out"), p); }
  } finally { await s.end(); await fs.rm(dir, { recursive: true, force: true }); }
});

test("once the budget is spent the page says so, and no open line keeps the machine awake", async () => {
  let spent = 0.1; const s = await onAir({ meter: { spent: () => spent, visitorCap: 0.7, modelCap: 0.85 } }); try {
    const live = async () => (await (await fetch(`${s.base}/api/state`)).json()).live.enabled, line = async () => { const r = await fetch(`${s.base}/api/events`); await r.body?.cancel(); return r.status; };
    assert.equal(await live(), true); assert.equal(await line(), 200); spent = 0.7; assert.equal(await live(), false); assert.equal(await line(), 204);
  } finally { await s.end(); }
});

test("only eight risks are shown, so the serious one comes first, and it decides the verdict", () => {
  const small = ["debugger;", "try { pay(); } catch (e) {}", "app.use(cors({ origin: '*' }));", "const r = eval(code);", "el.innerHTML = comment.body;", "const resetToken = Math.random().toString(36);", 'console.log("login", password);', "res.cookie('a', b, { httpOnly: false });", "fs.chmodSync(file, 0o777);"];
  const quiet = run([["src/a.js", small.map((l) => `+${l}`).join("\n")]]).facts; assert.equal(quiet.risks.length, 8); assert.equal(quiet.verdict, "look");
  const loud = run([["src/a.js", [...small, "const a = new https.Agent({ rejectUnauthorized: false });"].map((l) => `+${l}`).join("\n")]]).facts;
  assert.equal(loud.risks[0].id, "tls-off"); assert.equal(loud.risks.length, 8); assert.equal(loud.verdict, "stop");
});
test("a committed key file is a reason to stop, whatever is in it", () => {
  for (const file of ["deploy/id_rsa", "certs/shop.p12", "config/credentials.json"]) { const { risks, verdict } = run([[file, "+x", "added"]]).facts; assert.ok(risks.some((r) => r.id === "secret-file" && r.level === "high"), file); assert.equal(verdict, "stop"); }
});

test("an inner error stays inside, and a push that failed is tried again at the next ring", { timeout: 10_000 }, async () => {
  const s = await onAir({ config: { watch: [{ repo: "o/open" }] } }), { github } = s.studio.parts, { readPush } = github, nap = () => new Promise((r) => setTimeout(r, 5)); try {
    while (s.studio.looking || !Object.keys(s.studio.seen).length) await nap();
    github.readPublicCommit = github.readPush = async () => { throw new Error("connect ECONNREFUSED /run/inner.sock"); };
    assert.equal(await s.order("a"), 202); const job = [...s.studio.jobs.keys()].at(-1); while (s.studio.job(job).state !== "failed") await nap();
    const told = await (await fetch(`${s.base}/api/jobs/${job}`)).text(); assert.match(told, /fell off the set/); assert.doesNotMatch(told, /inner/);
    s.push("2".repeat(40)); await s.studio.lookForPushes(); assert.equal(s.studio.index.length, 0);
    github.readPush = readPush; await s.studio.lookForPushes(); assert.equal(s.studio.index.length, 1);
  } finally { await s.end(); }
});
