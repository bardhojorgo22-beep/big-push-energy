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
  child = spawn(BIN, ["-m", FILE, "--host", "127.0.0.1", "--port", String(PORT), "-c", "8192", "-t", process.env.BPE_THREADS || "8", "--parallel", "2"],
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
  clearTimeout(timer); busy++;
  try {
    if (!URL_SET) ready ??= start(); try { await ready; } catch (e) { ready = undefined; throw e; }
    const res = await fetch(`${URL_SET || `http://127.0.0.1:${PORT}`}/v1/chat/completions`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ messages, temperature, top_p: 0.95, max_tokens: maxTokens, cache_prompt: true, id_slot: slot, chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_schema", json_schema: { name: "answer", schema } } }),
    });
    if (!res.ok) throw new Error(`the model answered ${res.status}`);
    return JSON.parse((await res.json()).choices[0].message.content);
  } finally {
    if (--busy === 0) { timer = setTimeout(stopModel, REST_MS); timer.unref(); }
  }
}
