// Makes the sample channels with the real agent: node scripts/samples.mjs [id ...]
// STEP=pitch only writes, STEP=voice only records what is already written.
import fs from "node:fs/promises"; import path from "node:path";
const list = JSON.parse(await fs.readFile("samples/channels.json", "utf8")), only = process.argv.slice(2), step = process.env.STEP, file = (id) => path.join("samples", `${id}.json`);
for (const c of list.filter((c) => !only.length || only.includes(c.id))) {
  const t = Date.now();
  if (step !== "voice") {
    const [{ readPublicCommit }, { analyze }, { writePitch }, { stopModel }] = await Promise.all(["github", "analyze", "pitch", "model"].map((m) => import(`../src/${m}.js`)));
    const a = analyze(await readPublicCommit(c.url)), pitch = await writePitch(a, { log: (m) => console.log("  .", m.slice(0, 240)), budgetMs: 240_000 }); stopModel();
    await fs.writeFile(file(c.id), JSON.stringify({ id: c.id, createdAt: new Date().toISOString(), source: "sample", commit: a.commit, facts: a.facts, pitch, audio: null }, null, 1));
    console.log(`## ${c.id} | ${a.facts.verdict} | ${pitch.writer} | ${((Date.now() - t) / 1000).toFixed(0)}s\n${pitch.product} -- ${pitch.tagline}\n${pitch.lines.map((l) => `  ${l.mood}: ${l.text}`).join("\n")}`);
  }
  if (step !== "pitch") {
    const { speak } = await import("../src/voice.js"), e = JSON.parse(await fs.readFile(file(c.id), "utf8")), v = await speak(e.pitch.lines, path.join("samples", `${c.id}.wav`));
    e.pitch.lines = v.lines; e.audio = { url: `/audio/${c.id}.wav`, duration: v.duration, envelope: v.envelope }; await fs.writeFile(file(c.id), JSON.stringify(e, null, 1));
    console.log(`voiced ${c.id}: ${v.duration}s of show`);
  }
}
const made = []; for (const { id, label, blurb } of list) if (await fs.stat(file(id)).catch(() => null)) made.push({ id, label, blurb });
await fs.writeFile("samples/index.json", JSON.stringify(made, null, 1));
