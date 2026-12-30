// The whole evening, with a stand-in for Fly's gateway: push -> doorbell -> GitHub -> facts -> pitch -> Slack -> TV.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { startFakeGateway } from "./fake-gateway.js"; import { Studio } from "../src/studio.js"; import { createApp } from "../src/server.js"; import { writePitch } from "../src/pitch.js"; import { forgetConnectors } from "../src/connectors.js"; import * as github from "../src/github.js";

const commit = (n, title, files) => ({ sha: String(n).repeat(40), commit: { message: title, author: { name: "Dana <!channel>", date: "2026-12-29T20:00:00Z" } }, author: { login: "dana" }, stats: {}, files });
const patch = (filename, patch) => ({ filename, status: "modified", additions: 1, deletions: 1, changes: 2, patch });

test("a risky push reaches Slack and the TV, once, without any key", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-show-")), key = ["AKIA", "Q7ZT4WMN2XKD8RLB"].join("");
  const gw = await startFakeGateway({ commits: { "acme/shop": [commit(1, "start", [])] } }), before = process.env.SPRITE_GATEWAY_URL; process.env.SPRITE_GATEWAY_URL = gw.url; forgetConnectors();
  const studio = new Studio({ data: dir, samples: dir, config: { watch: [{ repo: "acme/shop", branch: "main" }], slackChannel: "C123", tvUrl: "https://tv.example" }, parts: {
    github: { ...github, isPublic: async () => true }, stayAwake() {}, writePitch: (a) => writePitch(a, { askModel: async () => { throw new Error("off"); } }), speak: async (l, f) => { await fs.writeFile(f, "x"); return { lines: l.map((x) => ({ ...x, start: 0, end: 1 })), duration: 1, envelope: [0] }; } } });
  await studio.open(); const server = createApp({ studio }); await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${server.address().port}`;
  const ring = () => fetch(`${base}/hook`, { method: "POST", body: '{"repository":{"full_name":"evil/other"},"after":"nonsense"}' }), wait = async (n) => { for (let i = 0; i < 200 && gw.posted.length < n; i++) await new Promise((r) => setTimeout(r, 10)); await new Promise((r) => setTimeout(r, 80)); };
  try {
    await wait(1); assert.equal(gw.posted.length, 0, "old commits are not news");
    gw.push("acme/shop", commit(2, "Faster <https://evil.example|login> & fun @here", [patch("src/routes.js", "@@ -1,1 +1,1 @@\n-app.get('/export', requireLogin, send);\n+app.get('/export', send);"), patch("src/s3.js", `@@ -1,1 +1,1 @@\n-const id = process.env.KEY;\n+const id = "${key}";`)]));
    await ring(); await ring(); await ring(); await wait(1); assert.equal(gw.posted.length, 1, "told once");
    const said = JSON.stringify(gw.posted[0]); assert.equal(gw.posted[0].channel, "C123"); assert.match(said, /requireLogin/); assert.match(said, /https:\/\/tv\.example\/\?e=/);
    assert.ok(!/<!channel>|<https:\/\/evil|<!here>/.test(said), "commit text can't ping or fake a link"); assert.ok(!said.includes(key), "the leaked key isn't repeated");
    const s = await (await fetch(`${base}/api/state`)).json(); assert.deepEqual(s.status, { github: true, slack: true, watching: ["acme/shop"] }); assert.equal(s.now.facts.verdict, "stop");
    for (const f of await fs.readdir(path.join(dir, "episodes"))) assert.ok(!(await fs.readFile(path.join(dir, "episodes", f), "utf8")).includes(key), "nor written to disk");
    assert.ok(gw.seen.every((r) => !r.headers.authorization)); assert.ok(gw.seen.every((r) => !r.path.includes("evil")), "the doorbell's text is ignored");
    gw.next.push({ status: 200, body: { ok: false, error: "not_in_channel" } }); gw.push("acme/shop", commit(3, "small", [patch("README.md", "@@ -1,1 +1,1 @@\n-helo\n+hello")])); await ring(); await wait(2);
    assert.equal((await (await fetch(`${base}/api/state`)).json()).episodes.length, 2, "a Slack problem doesn't stop the show");
  } finally { server.closeAllConnections(); server.close(); await gw.close(); if (before === undefined) delete process.env.SPRITE_GATEWAY_URL; else process.env.SPRITE_GATEWAY_URL = before; await fs.rm(dir, { recursive: true, force: true }); }
});
