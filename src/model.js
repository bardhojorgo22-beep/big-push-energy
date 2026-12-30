// Runs the small language model with llama.cpp on this machine, only while it is needed:
// a sleeping or idle Sprite shouldn't pay for two gigabytes of memory.
import { spawn } from "node:child_process";
import path from "node:path";

const DIR = process.env.BPE_MODELS || path.resolve("models");
const FILE = process.env.BPE_MODEL || path.join(DIR, "writer.gguf");
const BIN = process.env.BPE_LLAMA || path.join(DIR, "llama", "llama-server");
const PORT = +(process.env.BPE_LLAMA_PORT || 8099);
const URL_SET = process.env.BPE_LLAMA_URL; // use a llama-server that is already running
const REST_MS = 90_000;

let child, ready, timer, busy = 0;

async function start() {
  // the model gets a bare environment: nothing in it is worth stealing, and it stays that way
  child = spawn(BIN, ["-m", FILE, "--host", "127.0.0.1", "--port", String(PORT), "-c", "8192", "-t", process.env.BPE_THREADS || "8", "-tb", process.env.BPE_THREADS_BATCH || "8", "--parallel", "2",
    // A Sprite only hands out memory that programs hold themselves, not what the disk cache uses. So the weights are
    // loaded, not mapped: mapped, they were thrown out and read again from disk all the time. No spare caches either.
    "--load-mode", process.env.BPE_LOAD_MODE || "dio", "--cache-ram", "0", "--ctx-checkpoints", "0"],
    { env: { PATH: process.env.PATH, LD_LIBRARY_PATH: path.dirname(BIN) }, stdio: "ignore" });
  const mine = child; let dead = null;
  mine.on("error", (e) => { dead = e; }); mine.on("exit", (c) => { dead ??= new Error(`the model stopped (${c})`); if (child === mine) child = ready = undefined; });
  for (let i = 0; i < 240; i++) {
    if (dead) throw dead;
    try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) { await new Promise((r) => setTimeout(r, 50)); if (!dead) return; } } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  mine.kill(); throw new Error("the model took too long to start");
}

process.on("exit", () => child?.kill()); // never leave the model running on its own
export function stopModel() { clearTimeout(timer); child?.kill(); child = ready = undefined; }

/** Asks for JSON that fits `schema`. Returns the parsed object. */
export async function ask(messages, schema, { temperature = 0.8, maxTokens = 520, timeoutMs = 120_000, slot = -1 } = {}) {
  clearTimeout(timer); busy++; const t0 = Date.now(), secs = () => ((Date.now() - t0) / 1000).toFixed(1); let up;
  try {
    if (!URL_SET) ready ??= start(); try { await ready; } catch (e) { ready = undefined; throw e; } up = secs();
    const res = await fetch(`${URL_SET || `http://127.0.0.1:${PORT}`}/v1/chat/completions`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ messages, temperature, top_p: 0.95, max_tokens: maxTokens, cache_prompt: true, id_slot: slot, chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_schema", json_schema: { name: "answer", schema } } }),
    });
    if (!res.ok) throw new Error(`the model answered ${res.status}`);
    const j = await res.json(), t = j.timings ?? {}; // numbers only: commit text stays out of the log
    console.log(`model: awake after ${up} s, read ${t.prompt_n} tokens at ${t.prompt_per_second?.toFixed(0)}/s, wrote ${t.predicted_n} at ${t.predicted_per_second?.toFixed(1)}/s, ${secs()} s in all`);
    return JSON.parse(j.choices[0].message.content);
  } catch (e) { console.log(`model: gave up after ${secs()} s (${up ? "answering" : "waking up"}): ${e.message.slice(0, 80)}`); throw e; } finally {
    if (--busy === 0) { timer = setTimeout(stopModel, REST_MS); timer.unref(); }
  }
}
