// Every sound effect is made here from oscillators and noise. Nothing plays until the visitor turns the TV on.
let ctx, out, hiss, on = false;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    out = ctx.createGain();
    out.connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  setOn(true);
}
/** Turns effects on or off; the audio engine sleeps while off. */
export function setOn(v) {
  on = v;
  if (v && ctx && navigator.audioSession) try { navigator.audioSession.type = "playback"; } catch { /* only iPhones have it: the silent switch would mute the effects but not the voice */ }
  if (ctx) (v ? ctx.resume() : ctx.suspend())?.catch?.(() => {});
}

const env = (peak, at, len, attack = .005) => {
  const g = ctx.createGain();
  g.gain.setValueAtTime(.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(.0001, at + len);
  g.connect(out);
  return g;
};
function tone(type, f0, f1, at, len, peak, through) {
  const o = ctx.createOscillator(), g = env(peak, at, len, .008);
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + len);
  through ? (o.connect(through), through.connect(g)) : o.connect(g);
  o.start(at); o.stop(at + len + .02);
}
function noise(at, len, peak, type, f0, f1 = f0, q = 1, attack = .005) {
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  n.buffer = hiss; n.loop = true;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, at);
  f.frequency.exponentialRampToValueAtTime(f1, at + len);
  n.connect(f).connect(env(peak, at, len, attack));
  n.start(at, Math.random() * .5); n.stop(at + len + .02);
}
const lowpass = (f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = f; b.Q.value = q; return b; };
const vowel = (f, q = 6) => { const b = ctx.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = q; return b; };

const SOUNDS = {
  sting(t) { // cheap synth brass: ba-da-BAAA
    [[0, .12, [262, 330, 392]], [.14, .12, [262, 330, 392]], [.29, .7, [349, 440, 523, 698]]].forEach(([d, len, notes]) =>
      notes.forEach((f) => [-4, 5].forEach((c) => tone("sawtooth", f * 2 ** (c / 1200), f * 2 ** (c / 1200), t + d, len, .035, lowpass(2200, 2)))));
    noise(t + .29, .5, .05, "highpass", 6000);
  },
  alarm(t) { // recall: two falling honks
    [0, .34].forEach((d) => [220, 277, 311].forEach((f) => tone("sawtooth", f, f * .84, t + d, .3, .09, lowpass(1500))));
  },
  horn(t) { // the horn from the back of a van that sells other horns
    [[0, .13], [.18, .13], [.36, .13], [.54, .75]].forEach(([d, len]) => [311, 392, 466].forEach((f) => [-9, 8].forEach((c) => tone("sawtooth", f * 2 ** (c / 1200), f * .985, t + d, len, .06, lowpass(2600, 1.5)))));
  },
  till(t) { // cash register
    noise(t, .05, .12, "bandpass", 1800, 1200, 2); noise(t + .08, .05, .12, "bandpass", 2600, 1500, 2);
    [2093, 2637, 3322].forEach((f) => tone("sine", f, f, t + .15, .7, .05));
    noise(t + .2, .25, .05, "bandpass", 700, 300, 1);
  },
  whoosh(t) { noise(t, .3, .4, "bandpass", 500, 2600, 1.2, .12); },
  thunk(t) { tone("sine", 210, 70, t, .16, .4); noise(t, .06, .14, "lowpass", 900); tone("triangle", 340, 260, t + .05, .22, .06); },
  pop(t) { tone("sine", 380, 900, t, .08, .1); },
  slam(t) { tone("sine", 130, 45, t, .2, .4); noise(t, .1, .16, "lowpass", 500); },
  grunt(t) {
    const f = 120 + Math.random() * 50;
    [[620, .8], [1050, .4]].forEach(([v, p]) => tone("sawtooth", f * 1.25, f * .72, t, .26, p, vowel(v)));
  },
  ooh(t) { // six people who were promised sandwiches
    for (let i = 0; i < 6; i++) { const f = 170 + i * 34 + Math.random() * 12; tone("sawtooth", f, f * 1.18, t + Math.random() * .09, .8, .22, vowel(420 + i * 25, 4)); }
  },
  zap(t) { noise(t, .22, .1, "highpass", 1200); tone("square", 90, 60, t, .12, .03); },
  off(t) { tone("sine", 900, 40, t, .4, .12); },
};
export function sfx(name) {
  if (!on || !ctx || ctx.state === "closed" || !SOUNDS[name]) return;
  if (ctx.state !== "running") ctx.resume()?.catch?.(() => {}); // an iPhone stops it when the screen locks
  SOUNDS[name](ctx.currentTime + .01);
}
