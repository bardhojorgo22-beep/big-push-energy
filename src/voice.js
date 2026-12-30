// Turns a pitch into one audio file with a timing for every line and a loudness curve for the mouth.
// Pocket TTS runs on this machine's processor, with Kokoro as the understudy: no key, no account, nothing leaves the Sprite.
import fs from "node:fs/promises"; import { existsSync } from "node:fs"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";

export const RATE = 24000;
const VOICE = process.env.BPE_VOICE || "javert", UNDERSTUDY = "am_fenrir";
const here = (p) => fileURLToPath(new URL(p, import.meta.url)), PYTHON = process.env.BPE_PYTHON || here("../models/voice/bin/python");
// How loud each mood ends up. The acting itself (melody, tempo, stressed words) happens in say.py.
const DRAMA = process.env.BPE_SAY; // scripts/drama.py, only for the ready-made shows
const NATURAL = {
  yell: { drive: 3.1, gain: 1, room: 0.05, gap: 0.09 },
  normal: { drive: 2.5, gain: 0.82, room: 0.03, gap: 0.12 },
  whisper: { drive: 1.9, gain: 0.72, room: 0, gap: 0.22 },
  yo: { drive: 3.4, gain: 1, room: 0.1, gap: 0.05 },
  legal: { drive: 2.2, gain: 0.66, room: 0, gap: 0.15 },
};
// speed is given to the voice model; pitch > 1 raises the voice afterwards (which also speeds it up)
const MOODS = {
  yell: { speed: 1.24, pitch: 1.07, drive: 3.2, gain: 1, room: 0.16, gap: 0.16 },
  normal: { speed: 1.26, pitch: 1.03, drive: 2.0, gain: 0.86, room: 0.08, gap: 0.15 },
  whisper: { speed: 1.14, pitch: 0.97, drive: 1.2, gain: 0.6, room: 0.03, gap: 0.2 },
  yo: { speed: 0.62, pitch: 1.1, drive: 3.4, gain: 1, room: 0.2, gap: 0.05 },
  legal: { speed: 1.62, pitch: 1.05, drive: 1.6, gain: 0.62, room: 0, gap: 0.15 },
};

const MONTHS = "January February March April May June July August September October November December".split(" ");

/** How a line is said aloud: code names become words, symbols go away. The caption keeps the original. */
export function spoken(text, shout = false) {
  const lower = (w) => (shout ? w : w.toLowerCase()); // the acting voice needs to know what he shouts
  return text
    .replace(/\b(BUCK|DUCK|TRUCK)(S?)\b/g, (w) => w[0] + w.slice(1).toLowerCase()) // shouted, a speech recogniser heard his name as a swear word
    .replace(/https?:\/\/\S+/g, "the link")
    // left alone, a date is read as a range ("20 26 to 12 to 30") and C# as C
    .replace(/\b((?:19|20)\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?![\w-])/g, (_, y, m, d) => `${MONTHS[m - 1]} ${+d}, ${y}`)
    .replace(/\b([CF])#(?!\w)/g, "$1 sharp")
    .replace(/\bsrc\b/g, "source").replace(/\bauth\b/gi, "awth").replace(/\b(\w)-(?=\w-|\w\b)/g, "$1 ")
    .replace(/[`*_~#<>{}[\]|\\^]+/g, " ")
    .replace(/\(\)/g, "")
    .replace(/--?([a-z])/gi, " $1")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\.(js|ts|py|rb|go|rs|java|sql|yml|yaml|json|md|c|h)\b/gi, (_, e) => " dot " + e.toUpperCase().split("").join(" "))
    // the voice knows dollars and cents by itself, but only while the price is whole
    .replace(/\$[\d,]+\.\d\d?\b(?!\.\d)|(\d)\.(\d)/g, (all, a, b) => (a ? `${a} point ${b}` : all))
    .replace(/(\w)\/(\w)/g, "$1 $2")
    // the voice spells out words in capitals: only real abbreviations may stay
    .replace(/\b[A-Z]{4,}\b/g, (w) => (/^(HTTP|HTML|JSON|YAML|HTTPS|CORS)$/.test(w) ? w : lower(w)))
    .replace(/\b(?!(?:API|SQL|CSS|TLS|SSL|URL|CPU|GPU|RAM|CLI|SDK|AWS|JWT|DNS|TCP|UDP|XML|CSV|PDF|CI|ID|UI|DB|IP|TV|A M|PM|AM|OK|I|A)\b)[A-Z]{2,3}\b/g, lower)
    .replace(/\s+/g, " ").trim();
}

let engine;
export async function loadVoice() {
  engine ??= (async () => {
    const { KokoroTTS } = await import("kokoro-js");
    return KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
  })();
  try { return await engine; } catch (e) { engine = undefined; throw e; }
}

/** One program run per show: every line in, every recording out. */
function sayAll(lines, timeoutMs = 170_000) {
  return new Promise((yes, no) => {
    const p = spawn(PYTHON, [...(DRAMA ? [] : ["-I"]), DRAMA || here("./say.py")], { env: { ...(DRAMA ? process.env : {}), PATH: process.env.PATH, HOME: process.env.HOME, HF_HOME: here("../models/hf"), HF_HUB_OFFLINE: "1", VOICE_THREADS: process.env.VOICE_THREADS ?? "4" }, timeout: DRAMA ? 3_000_000 : timeoutMs, killSignal: "SIGKILL" }), out = []; let err = "";
    p.stdout.on("data", (d) => out.push(d)); p.stderr.on("data", (d) => { err = (err + d).slice(-400); if (DRAMA) process.stderr.write(d); }); p.on("error", no); p.stdin.on("error", () => {});
    p.on("close", (code) => {
      const b = Buffer.concat(out), clips = [];
      for (let i = 0; i + 4 <= b.length; ) { const n = b.readUInt32LE(i) * 4; if (i + 4 + n > b.length) break; clips.push(new Float32Array(new Uint8Array(b.subarray(i + 4, i + 4 + n)).buffer)); i += 4 + n; }
      code === 0 && clips.length === lines.length && clips.every((c) => c.length > 2000) ? yes(clips) : no(new Error(`the voice stopped (${code}): ${err.trim().split("\n").at(-1)}`));
    });
    p.stdin.end(JSON.stringify({ voice: VOICE, keep: KEEP, lines }));
  });
}
const KEEP = "HTTP HTML JSON YAML HTTPS CORS API SQL CSS TLS SSL URL CPU GPU RAM CLI SDK AWS JWT DNS TCP UDP XML CSV PDF CI ID UI DB IP TV PM AM OK JS TS PY RB GO RS SH MD YML".split(" ");
const words = (l) => l.say ?? spoken(l.text);
/** The recordings for a show, in the natural voice if it is installed and works, otherwise in the understudy's. */
async function record(lines) {
  if (existsSync(PYTHON)) try {
    const raw = await sayAll(lines.map((l) => ({ text: l.say ?? spoken(l.text, true), mood: l.mood })));
    return raw.map((x, i) => { const m = NATURAL[lines[i].mood] ?? NATURAL.normal; return { clip: stage(trim(x), m), gap: m.gap }; });
  } catch (e) { if (DRAMA) throw e; console.error("natural voice:", e.message); }
  const tts = await loadVoice(), out = [];
  for (const l of lines) { const m = MOODS[l.mood] ?? MOODS.normal, raw = await tts.generate(words(l), { voice: UNDERSTUDY, speed: m.speed }); out.push({ clip: studio(resample(trim(raw.audio), m.pitch), m), gap: m.gap }); }
  return out;
}

function trim(x) {
  const lim = 0.012; let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < lim) a++;
  while (b > a && Math.abs(x[b]) < lim) b--;
  return x.subarray(Math.max(0, a - 1200), Math.min(x.length, b + 1400));
}

function resample(x, ratio) {
  const n = Math.floor(x.length / ratio) - 1, y = new Float32Array(Math.max(0, n));
  for (let i = 0; i < n; i++) { const p = i * ratio, k = p | 0, f = p - k; y[i] = x[k] * (1 - f) + (x[k + 1] ?? 0) * f; }
  return y;
}

function biquad(x, type, freq, q, db = 0) { // RBJ cookbook filters
  const w = (2 * Math.PI * freq) / RATE, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === "high") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = b1; a2 = 1 - al / A; }
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** The late-night TV sound: less boom, more bite, squashed flat, a cheap studio's echo. */
function studio(x, m) {
  let y = biquad(x, "high", 130, 0.7);
  y = biquad(y, "peak", 2800, 0.9, 5);
  let env = 0;
  for (let i = 0; i < y.length; i++) {
    const a = Math.abs(y[i]); env += (a - env) * (a > env ? 0.02 : 0.0006);
    y[i] = Math.tanh(y[i] / Math.max(0.12, env * 1.6) * 0.34 * m.drive) * m.gain * 0.8;
  }
  const out = new Float32Array(y.length + (m.room ? 3600 : 0)); out.set(y);
  if (m.room) for (const [d, g] of [[620, 1], [1130, 0.7], [1870, 0.5], [2910, 0.3]]) for (let i = 0; i < y.length; i++) out[i + d] += y[i] * g * m.room;
  return out;
}

/** The acting voice only gets a soft ceiling and a little room: squashing it flat would undo the acting. */
function stage(x, m) {
  const y = biquad(x, "high", 85, 0.7), out = new Float32Array(y.length + (m.room ? 3600 : 0));
  for (let i = 0; i < y.length; i++) out[i] = y[i] = Math.tanh(y[i] * m.drive) * m.gain;
  if (m.room) for (const [d, g] of [[620, 1], [1130, 0.7], [1870, 0.5], [2910, 0.3]]) for (let i = 0; i < y.length; i++) out[i + d] += y[i] * g * m.room;
  return out;
}

export function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.max(-1, Math.min(1, samples[i])) * 32000 | 0, 44 + i * 2);
  return b;
}

/** lines: [{text, mood}] -> the same lines with start/end, plus the audio file and mouth curve */
export async function speak(lines, file) {
  const takes = await record(lines.filter((l) => !l.hold)), parts = []; let at = 0.15 * RATE | 0; const timed = [];
  for (const line of lines) {
    if (line.hold) { timed.push({ ...line, start: +(at / RATE).toFixed(2), end: +(at / RATE + line.hold).toFixed(2) }); at += line.hold * RATE | 0; continue; }
    const { clip, gap } = takes.shift();
    parts.push([at, clip]);
    timed.push({ ...line, start: +(at / RATE).toFixed(2), end: +((at + clip.length) / RATE).toFixed(2) });
    at += clip.length + (gap * RATE | 0);
  }
  const all = new Float32Array(at + 0.3 * RATE);
  for (const [o, c] of parts) for (let i = 0; i < c.length; i++) all[o + i] += c[i];
  let peak = 0; for (const v of all) peak = Math.max(peak, Math.abs(v)); for (let i = 0; i < all.length; i++) all[i] *= 0.93 / (peak || 1);
  const hop = RATE / 25, envelope = [];
  for (let i = 0; i < all.length; i += hop) { let s = 0; const e = Math.min(all.length, i + hop); for (let k = i; k < e; k++) s += all[k] ** 2; envelope.push(+Math.min(1, Math.sqrt(s / hop) * 2.6).toFixed(2)); }
  await fs.writeFile(file, wav(all));
  return { lines: timed, duration: +(all.length / RATE).toFixed(2), envelope };
}
