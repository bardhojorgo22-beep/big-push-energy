// Makes the sample channels with the real agent: node scripts/samples.mjs [id ...]
import fs from "node:fs/promises"; import path from "node:path";
import { readPublicCommit } from "../src/github.js"; import { analyze } from "../src/analyze.js"; import { writePitch } from "../src/pitch.js"; import { speak } from "../src/voice.js"; import { stopModel } from "../src/model.js";
const list = JSON.parse(await fs.readFile("samples/channels.json", "utf8")), only = process.argv.slice(2);
for (const c of list.filter((c) => !only.length || only.includes(c.id))) {
  const t = Date.now(), a = analyze(await readPublicCommit(c.url)), pitch = await writePitch(a, { log: (m) => console.log("  .", m.slice(0, 240)), budgetMs: 240_000 });
  const v = await speak(pitch.lines, path.join("samples", `${c.id}.wav`)); pitch.lines = v.lines;
  await fs.writeFile(path.join("samples", `${c.id}.json`), JSON.stringify({ id: c.id, createdAt: new Date().toISOString(), source: "sample", commit: a.commit, facts: a.facts, pitch, audio: { url: `/audio/${c.id}.wav`, duration: v.duration, envelope: v.envelope } }, null, 1));
  console.log(`## ${c.id} | ${a.facts.verdict} | ${pitch.writer} | ${v.duration}s of show in ${((Date.now() - t) / 1000).toFixed(0)}s\n${pitch.product} -- ${pitch.tagline}\n${pitch.lines.map((l) => `  ${l.mood}: ${l.text}`).join("\n")}`);
}
stopModel();
const made = []; for (const { id, label, blurb } of list) if (await fs.stat(path.join("samples", `${id}.json`)).catch(() => null)) made.push({ id, label, blurb });
await fs.writeFile("samples/index.json", JSON.stringify(made, null, 1));
