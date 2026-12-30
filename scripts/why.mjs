// Times one pitch where it really runs: node scripts/why.mjs <commit url>
import { cpus, totalmem } from "node:os"; import { readFileSync } from "node:fs";
import { readPublicCommit } from "../src/github.js"; import { analyze } from "../src/analyze.js"; import { writePitch } from "../src/pitch.js"; import { ask, stopModel } from "../src/model.js"; import { readMachine } from "../src/meter.js";
const t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1), c0 = readMachine().cpu;
console.log(cpus().length, "x", cpus()[0]?.model, "|", (totalmem() / 2 ** 30).toFixed(1), "GiB |", (readFileSync("/proc/cpuinfo", "utf8").match(/\b(avx2|avx512f|avx512_vnni|avx_vnni|amx_int8|fma)\b/g) ?? []).filter((x, i, a) => a.indexOf(x) === i).join(" "));
const a = analyze(await readPublicCommit(process.argv[2])); console.log(at(), "read; the brief has", a.forModel.length, "letters");
const small = { type: "object", properties: { a: { type: "string", enum: ["yes"] } }, required: ["a"] };
await ask([{ role: "user", content: "Say yes." }], small, { maxTokens: 10 }); console.log(at(), "model is up");
const p = await writePitch(a, { log: (m) => console.log(at(), m.slice(0, 200)), budgetMs: 45_000, hardMs: 200_000, askModel: async (m, s, o) => { const t = Date.now(), r = await ask(m, s, o); console.log(at(), `asked, ${m.map((x) => x.content).join("").length} letters in, ${JSON.stringify(r).length} out, ${((Date.now() - t) / 1000).toFixed(1)} s`); return r; } });
stopModel(); console.log(at(), "done,", p.writer, "|", p.product, "| CPU seconds", Math.round(readMachine().cpu - c0)); process.exit(0);
