// What Safari needs from the page. Nobody can hear a test, and this is not Safari: it only checks what the code asks the browser for.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Show } from "../public/js/show.js";
import { sfx, setOn, unlock } from "../public/js/sound.js";

const made = [], contexts = [];
globalThis.location = new URL("http://localhost/");
globalThis.Audio = class { constructor(src = "") { Object.assign(this, { src, loads: 0 }); made.push(this); } load() { this.loads++; } pause() {} };
const node = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === "connect" ? (to) => to : /^(gain|frequency|Q)$/.test(k) ? (o[k] = node()) : () => {}), set: (o, k, v) => ((o[k] = v), true) });
globalThis.window = { AudioContext: class {
  constructor() { Object.assign(this, { state: "running", currentTime: 0, sampleRate: 8, resumed: 0 }); contexts.push(this); }
  createGain() { return node(); } createOscillator() { return node(); } createBuffer() { return { getChannelData: () => [] }; }
  resume() { this.resumed++; return Promise.reject(new Error("not now")); } suspend() {}
} };

test("an effect before there is an audio engine is silent, not an error", () => {
  setOn(true);
  assert.doesNotThrow(() => sfx("whoosh"));
  assert.equal(contexts.length, 0);
});
test("one audio element says every pitch, and it is loaded during the tap", () => {
  const show = Object.assign(Object.create(Show.prototype), { ep: { audio: { url: "/a.mp3" } } });
  show.wake();
  assert.deepEqual([made.length, show.audio.src, show.audio.loads], [1, "http://localhost/a.mp3", 1]);
  show.wake(); // unmuting halfway must not start the recording again
  assert.equal(show.audio.loads, 1);
  show.stopAudio(); show.ep = { audio: { url: "/b.mp3" } }; show.wake();
  assert.deepEqual([made.length, show.audio.src, show.audio.loads], [1, "http://localhost/b.mp3", 2]);
  show.stopAudio(); show.ep = { audio: { url: "https://elsewhere.example/c.mp3" } }; show.wake();
  assert.deepEqual([made.length, show.audio.src], [1, ""]);
});
test("the silent switch is only overruled once the sound is on, and a sleeping engine is woken", () => {
  Object.defineProperty(globalThis, "navigator", { value: { audioSession: { type: "auto" } }, configurable: true });
  setOn(false); sfx("pop");
  assert.equal(navigator.audioSession.type, "auto");
  unlock();
  assert.equal(navigator.audioSession.type, "playback");
  const ctx = contexts.at(-1), n = ctx.resumed;
  sfx("pop"); assert.equal(ctx.resumed, n);
  ctx.state = "interrupted"; sfx("pop"); assert.equal(ctx.resumed, n + 1); // an iPhone after the screen was locked
});
test("a click is placed by the picture as it is drawn, zoom included", () => {
  const el = { getBoundingClientRect: () => ({ left: -100, top: 20, width: 1280, height: 960 }) };
  assert.deepEqual(Show.prototype.toStage(540, 500, el), { x: 320, y: 240 });
});
test("sizes that must fit the screen leave room for Safari's toolbar", () => {
  const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
  assert.match(css, /\(100vh - 104px\)[^}]*\(100dvh - 104px\)/);
  assert.match(css, /max-height: calc\(100vh - 24px\); max-height: calc\(100dvh - 24px\)/);
});
