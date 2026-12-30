// The natural voice runs as a separate program. When it is missing, slow or silent, the show still has to be recorded.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path"; import { execFile } from "node:child_process"; import { fileURLToPath } from "node:url";
const voice = new URL("../src/voice.js", import.meta.url).href, lines = [{ mood: "yell", text: "One!" }, { mood: "fact", text: "", hold: 2 }, { mood: "legal", text: "Two." }];
/** python: the body of a pretend voice program. */
async function record(body) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bpe-say-")), py = path.join(dir, "python"), out = path.join(dir, "o.wav");
  await fs.writeFile(py, `#!${process.execPath}\n${body}`, { mode: 0o755 });
  const js = `import { speak } from ${JSON.stringify(voice)}; const v = await speak(${JSON.stringify(lines)}, ${JSON.stringify(out)}); console.log(JSON.stringify(v));`;
  try { return await new Promise((ok) => execFile(process.execPath, ["--input-type=module", "-e", js], { cwd: fileURLToPath(new URL("..", import.meta.url)), env: { ...process.env, BPE_PYTHON: py, TRANSFORMERS_OFFLINE: "1", HF_HUB_OFFLINE: "1" } }, (e, stdout, stderr) => ok({ v: stdout ? JSON.parse(stdout.trim().split("\n").at(-1)) : null, stderr }))); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
const GOOD = `let s = ""; process.stdin.on("data", (d) => s += d).on("end", () => { const o = JSON.parse(s); if (o.lines.some((l) => !l.text || !l.mood)) process.exit(3); for (const l of o.lines) { const x = new Float32Array(24000).map((_, i) => Math.sin(i / 20) * .5), n = Buffer.alloc(4); n.writeUInt32LE(x.length); process.stdout.write(n); process.stdout.write(Buffer.from(x.buffer)); } });`;
test("every spoken line gets its recording, and a pause stays a pause", async () => {
  const { v } = await record(GOOD);
  assert.equal(v.lines.length, 3); assert.equal(+(v.lines[1].end - v.lines[1].start).toFixed(2), 2);
  assert.ok(v.lines[0].end - v.lines[0].start > .9 && v.lines[2].start >= v.lines[1].end); assert.ok(v.envelope.some((x) => x > .3));
});
test("a voice that stops early or says nothing is not used", async () => {
  for (const body of ["process.exit(1)", "process.stdin.resume()", GOOD.replace("of o.lines", "of o.lines.slice(1)")]) { const { stderr } = await record(body); assert.match(stderr, /natural voice: the voice stopped/); }
});

test("the installer's sound check sends what the voice expects", async () => {
  const sh = await (await import("node:fs/promises")).readFile(new URL("../scripts/voice.sh", import.meta.url), "utf8");
  const order = JSON.parse(sh.match(/echo '(\{.*\})' \|/)[1]);
  assert.ok(order.voice && order.lines.length && order.lines.every((l) => l.text && l.mood)); // without a mood it failed live, and the old voice spoke
});
