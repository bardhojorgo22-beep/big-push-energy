// The recordings on air were made with scripts/drama.py, see there.
// Records Buck's filler once, so nobody waits in silence and no model runs for it: node scripts/hype.mjs
// Nothing here may claim anything about a commit: he hasn't read it yet, and he says so.
import fs from "node:fs/promises"; import { speak } from "../src/voice.js";
const F = { mood: "fact", text: "", hold: 2.9 };
const y = (text, more = {}) => ({ mood: "yell", text, ...more }), n = (text) => ({ mood: "normal", text }), w = (text) => ({ mood: "whisper", text });
const HYPE = [
  { mood: "yo", text: "YOOOOOO!", say: "Yo! Yo! Yo!" }, y("LOOK WHO JUST PUSHED!!!", { say: "Look who just pushed!" }), F,
  y("I have NOT read it yet, and I already LOVE it!"), n("My writer is typing the pitch right now, with one finger!"), F,
  y("Do NOT touch that dial! I glued it on myself!"), n("Operators are standing by! One of them is a mop!"), F,
  y("Is it a big change? Is it a small change? I am sweating EITHER WAY!"), w("My mother is watching tonight. She thinks I'm a doctor."), F,
  y("Those facts on your screen are REAL! That's why they won't let me near them!"), n("This sweater is one hundred percent polyester, and so am I!"), F,
  y("Order in the next ten minutes, and absolutely NOTHING happens! But order ANYWAY!"), w("I can hear the writer crying. That means it's going well."), F,
  y("I once sold a man his own toaster! TWICE!"), n("Shipping is free! Handling is emotional!"), F,
  y("STAY right there! I have a wig, a dream, and four minutes of air time!"),
];
const INTRO = [{ mood: "yo", text: "YOOOOOO!", say: "Yo! Yo! Yo!" }, y("This is BUCK PUSHWELL! And have I got a PUSH for YOU!", { say: "This is Buck Pushwell! And have I got a push for you!" })];
await fs.mkdir("public/hype", { recursive: true }); const out = {};
for (const [name, lines] of Object.entries({ hype: HYPE, intro: INTRO })) {
  const v = await speak(lines, `public/hype/${name}.wav`);
  out[name] = { lines: v.lines.map(({ say, hold, ...l }) => l), audio: { url: `/hype/${name}.wav`, duration: v.duration, envelope: v.envelope } };
  console.log(name, v.duration, v.lines.map((l) => `${l.start}-${l.end} ${l.text}`).join("\n  "));
}
await fs.writeFile("public/hype/hype.json", JSON.stringify(out));
