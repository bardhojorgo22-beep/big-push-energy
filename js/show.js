// The show: one clock drives captions, mouth, poses, cuts and stickers. Frames are only drawn while something moves.
import { $, h, s, clean, calmMotion, plural } from "./dom.js";
import { makeBuck } from "./buck.js";
import * as set from "./set.js";
import { lettering } from "./letters.js";
import { Spears } from "./spears.js";
import { sfx, setOn, unlock } from "./sound.js";
import { unfit, shoutFor } from "./air.js";

const BUCK = [250, 229], HITS_TO_QUIET = 6;
const CAMS = { wide: [320, 240, 1], buck: [262, 206, 1.17], face: [258, 172, 1.62], mid: [262, 196, 1.34], product: [500, 296, 1.72], card: [262, 262, 1.17] };
const BEATS = {
  look: { yell: ["hype", "present", "slam", "viewer", "wow"], normal: ["present", "me", "viewer", "shrug"], whisper: ["secret"], legal: ["legal"] },
  stop: { yell: ["wow", "slam", "worry", "viewer"], normal: ["worry", "present", "viewer", "shrug"], whisper: ["secret"], legal: ["legal"] },
  calm: { yell: ["present", "shrug", "bored"], normal: ["bored", "present", "shrug"], whisper: ["secret"], legal: ["legal"] },
};
const BEGGING = ["Hello?", "Is this thing on?", "I can see you", "My mouth is moving", "I practised this", "Press M", "Please. Press M", "Read my lips", "I will wait"];
const OUCH = ["OOF! That is foam. I can tell. I am a professional.", "HEY! This blazer is a rental!", "ACK! We have a store policy on spears!", "OW! Emotionally!", "HMPH! I sell those, you know.",
  "YOWCH! Right in the enthusiasm!", "OUCH! Fine! I'll put you down as a MAYBE!", "YEP! I see we have a question from the audience!", "GAH! Right in the wallet! Luckily, it was EMPTY!", "EEK! Good arm! Have you considered television?"];
const WIG = "NOT THE HAIR! It's real! Ignore the billboard!";
const STAND = "HEY! You break it, you merge it!";

const LOOP_FROM = 3; // the filler starts again after "look who just pushed"
/** What Buck may shout while the pitch is being written: only things the rules have already found. */
export function factLines({ commit: c, facts: f }) {
  const n = f.risks.length, out = [{ text: `FACT: ${plural(f.filesChanged, "file")} changed. ${f.additions} lines in, ${f.deletions} out.`, card: `+${f.additions} -${f.deletions} lines` }];
  out.push(n ? { text: `FACT: ${plural(n, "warning")}. ${unfit(f.risks[0].title) ? "It is in the fine print" : clean(f.risks[0].title, 110)}.`, card: `${plural(n, "warning")}!` } : { text: "FACT: our rules found nothing scary. They read patterns, not minds.", card: "No warnings" });
  for (const x of f.changes.filter((x) => !unfit(x)).slice(0, 4)) out.push({ text: `FACT: ${clean(x, 130).replace(/`/g, "")}`, card: "Real fact" });
  if (f.risks[0] && !unfit(f.risks[0].check)) out.push({ text: `CHECK: ${clean(f.risks[0].check, 130)}`, card: "Check this" });
  return out;
}
/** Which part of the head is at x, y (0,0 is the neck). Without the hair there is a billboard up there. */
export function headPart(x, y, wigOn) {
  if (wigOn && (x / 104) ** 2 + ((y + 164) / 74) ** 2 < 1) return "wig";
  if ((x / 64) ** 2 + ((y + 66) / 84) ** 2 < 1) return "face";
  return !wigOn && Math.abs(x) < 92 && y > -228 && y < -158 ? "sign" : null;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Small words that belong to what comes next. A caption doesn't end on one, and the ones in OPENS make a good start for the next.
const OPENS = new Set("and or but nor so if when while because that which who where until than to of in on at by for from with without into onto over under after before about like as".split(" "));
const LEANS = new Set([...OPENS, ..."a an the this these those my your his her its our their is are was were be been am do does did has have had can could will would should must may might not no every each any some very too more i we he she they what how why it's that's there's you're i'm we're they're he's she's don't doesn't didn't can't won't isn't".split(" ")]);
/** How bad it is to cut between two words: nothing after a sentence, a lot after a small word. */
function cutCost(a, b) {
  if (/[.!?…]["'”’)]*$/.test(a)) return 0;
  if (/[,;:–—]["'”’)]*$/.test(a)) return .08;
  const bare = (w) => w.toLowerCase().replace(/’/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  if (LEANS.has(bare(a))) return 9;
  return OPENS.has(bare(b)) ? .25 : /^\p{Lu}\p{Ll}/u.test(a) && /^\p{Lu}\p{Ll}/u.test(b) ? .9 : .5; // a name stays together
}
/** The cheapest way to cut a text into pieces of at most max letters: few, even, and ending at a pause. */
function pieces(text, max) {
  const w = text.split(" ").filter(Boolean), best = [{ cost: 0 }];
  for (let i = 1; i <= w.length; i++) for (let j = i - 1, n = w[j].length; j >= 0 && (n <= max || j === i - 1); n += 1 + (w[--j]?.length ?? 0)) {
    const lonely = i - j === 1 && n < 10 && w.length > 1 ? 3 : 0, cost = best[j].cost + .35 + (1 - Math.min(1, n / max)) ** 2 + lonely + (i < w.length ? cutCost(w[i - 1], w[i]) : 0);
    if (!best[i] || cost < best[i].cost) best[i] = { cost, from: j };
  }
  const out = [];
  for (let i = w.length; i; i = best[i].from) out.unshift(w.slice(best[i].from, i).join(" "));
  return out;
}
/** Cuts a line into caption-sized pieces with times, weighted by length. */
export function captionsFor(lines, max = 74) {
  const out = [];
  for (const l of lines ?? []) {
    const text = clean(l.text, 400).replace(/\S{34,}/g, (w) => w.match(/.{1,24}/gu).join(" ")), parts = pieces(text, max);
    const sum = parts.reduce((n, p) => n + p.length, 0) || 1;
    let t = l.start;
    for (const p of parts) { const d = ((l.end - l.start) * p.length) / sum; out.push({ text: p, start: t, end: t + d }); t += d; }
  }
  return out;
}

export class Show {
  constructor({ onState, say }) {
    Object.assign(this, { onState, say, state: "off", muted: false, t: 0, hits: 0, ouch: 0, line: -1, beat: 0, keepUntil: 0, raf: 0, last: 0, sound: false });
    this.bg = $("#bg"); this.actors = $("#actors"); this.gfx = $("#gfx"); this.cam = $("#cam"); this.cc = $("#cc"); this.cardEl = $("#card");
    this.buck = makeBuck();
    this.buckAt = s("g", { transform: `translate(${BUCK[0]} ${BUCK[1]}) scale(.92)` }, this.buck.root);
    this.prod = s("g", { transform: "translate(494 308)" });
    this.bench = s("g"); this.air = s("g"); this.stuckSet = s("g");
    this.cross = s("g", { visibility: "hidden" }, s("circle", { r: 20, fill: "none", stroke: "#000", "stroke-width": 7 }), s("circle", { r: 20, fill: "none", stroke: "#fff", "stroke-width": 3 }), s("path", { d: "M-30 0H-10M10 0H30M0-30V-10M0 10V30", stroke: "#fff", "stroke-width": 3 }));
    // hands rest on the counter, so the counter goes behind Buck's arms but over his jacket hem
    this.actors.replaceChildren(this.stuckSet, this.bench, this.buckAt, this.prod, this.air, this.cross);
    this.spears = new Spears(this.air, (x, y) => this.hitTest(x, y), (part, side) => this.onHit(part, side));
    // a full picture even before the first episode arrives
    set.paintSet(this.bg, "look"); this.bench.replaceChildren(set.counter("look")); this.prod.replaceChildren(set.stand(), set.product("code"));
    this.gfx.replaceChildren(s("g", { transform: "translate(20 14)" }, set.ident()), set.lowerThird({ product: "Big Push Energy", tagline: "Stay tuned" }, "look"));
    this.buck.update(1, true);
    this.caption("Stay tuned. The studio is warming up.");
    this.frame = this.frame.bind(this);
    document.addEventListener("visibilitychange", () => (document.hidden ? this.pause() : this.resume()));
  }

  /** Which kind of show this is. A safe commit still gets the full glitter; only a tiny one gets the beige set and a bored Buck. */
  get tone() { const { verdict: v, additions: a, deletions: d } = this.ep.facts; return v === "calm" && (this.ep.hype || a + d > 6) ? "look" : v; }

  // ---------- loading ----------
  load(ep, keep = false) { // keep: the same show goes on, only the facts behind it are new
    if (!keep) { this.stopAudio(); clearTimeout(this.timer); this.spears.clear(); this.buck.wigOn(); Object.assign(this, { t: 0, line: -1, hits: 0, interrupted: 0, wall: null }); }
    this.ep = ep;
    const f = ep.facts, v = this.tone;
    this.captions = captionsFor(ep.pitch.lines, this.room());
    this.length = Math.max(ep.audio?.duration || 0, ep.pitch.lines?.at(-1)?.end || 0) + .5;
    set.paintSet(this.bg, v);
    this.bench.replaceChildren(set.counter(v));
    this.gadget = set.product(set.mainKind(f));
    this.prod.replaceChildren(set.stand(), this.gadget);
    this.buck.dress(f); this.buck.sweat(v === "stop" ? 1 : 0); this.buck.tired(v === "calm" ? .42 : 0);
    this.burst = s("g", {}, set.priceBurst(ep.pitch, v));
    this.stick = s("g"); this.count = s("g", { transform: "translate(12 308)" });
    this.stamp = s("g", { transform: "translate(494 268) rotate(-9) scale(.84)" });
    if (v === "stop") this.stamp.append(set.recallStamp());
    this.gfx.replaceChildren(s("g", { transform: v === "stop" ? "translate(20 28)" : "translate(20 14)" }, set.ident()), s("g", { transform: "translate(546 100) rotate(7) scale(.84)" }, this.burst), this.count, this.stamp, set.lowerThird(ep.pitch, v), this.clock = s("g"), this.stick, this.shout = s("g")); this.left = null;
    this.customers = v === "stop" ? 41 : 3;
    this.tally();
    this.ticker();
    $("#legal").textContent = v === "stop" ? "Do not ship while tired. Buck is a cartoon and has never read your database." : "Offer void in production. Merge conflicts not included. Buck is a cartoon.";
    this.closeCard();
  }
  /** An offer that ends in ten seconds, forever. */
  countdown(t) {
    const left = 9 - Math.floor(t % 10); if (left === this.left) return; this.left = left;
    const again = left === 9 && t > 5, g = s("g", { transform: "translate(12 130)" }), inner = s("g", {}, s("rect", { width: 122, height: 40, fill: "#14082e", stroke: "#ffd400", "stroke-width": 3 }));
    const say = (text, y, size, fill) => { const l = lettering(text, { size, width: 110, fill, edge: "none" }); l.setAttribute("transform", `translate(61 ${y})`); inner.append(l); };
    say(again ? "Extended!" : "Offer ends in", 11, 10, "#fff"); say(`00:0${left}`, 27, 17, left < 4 ? "#ff5a4a" : "#ffd400"); g.append(inner); this.clock.replaceChildren(g);
    if (again) this.boing(inner);
  }
  tally(n = 0) { this.customers = Math.max(0, this.customers + n); this.count.replaceChildren(set.customers(this.customers, this.tone === "stop")); }
  ticker() {
    const { commit: c, facts: f } = this.ep, box = $("#ticker");
    const bits = () => [h("b", {}, "CALL 555-0100 "), "(do not call) ", clean(c.repo, 60), " ", clean(c.shortSha, 12), " by ", clean(shoutFor(c.author), 40), ". ", h("b", {}, plural(f.filesChanged, "file"), " changed, ", plural(f.risks.length, "warning"), ". "), "Operators are asleep. "];
    box.replaceChildren(h("span", {}, bits()), h("span", {}, bits()));
    this.roll?.cancel(); this.roll = null;
    if (calmMotion()) return;
    const half = box.scrollWidth / 2;
    this.roll = box.animate([{ transform: "translateX(0)" }, { transform: `translateX(${-half}px)` }], { duration: half * 17, iterations: Infinity });
    if (this.state !== "play") this.roll.pause();
  }

  // ---------- states ----------
  set(state) {
    this.state = state;
    $("#screen").classList.toggle("off", state === "off"); $(".tv").classList.toggle("lit", state === "play"); if (state !== "play") this.clock?.replaceChildren();
    $("#start").hidden = state !== "off"; $("#badge").hidden = state === "off";
    $("#aim").setAttribute("aria-label", state === "off" ? "The TV is off. Press to switch it on." : "Aim at Buck. Arrow keys move the target, Space throws a foam spear.");
    state === "play" ? this.roll?.play() : this.roll?.pause();
    this.osd();
    this.onState?.(state);
  }
  /** The set before it is switched on: a full picture, frozen, silent. */
  preview() {
    this.set("off");
    const v = this.tone;
    this.buck.pose(v === "stop" ? "worry" : v === "calm" ? "bored" : "hype");
    if (v !== "stop" && v !== "calm") this.buck.pose("present");
    this.buck.talk(v === "calm" ? .05 : v === "stop" ? .3 : .8);
    this.shot("wide");
    this.captions = captionsFor(this.ep.pitch.lines, this.room());
    const first = this.captions[0]?.text ?? "Stay tuned.";
    this.caption(this.captions[1]?.start < this.ep.pitch.lines[0].end - .01 ? first + "…" : first);
    this.buck.update(1, true);
    this.stick.replaceChildren();
  }
  async play({ intro = false } = {}) {
    if (!this.ep) return;
    this.stopAudio(); clearTimeout(this.timer); this.closeCard();
    if (this.hits >= HITS_TO_QUIET) this.hits = 0;
    if (!this.buck.wig.on) this.buck.wigOn();
    Object.assign(this, { t: 0, line: -1, interrupted: 0, beat: 0, begged: 0, captionNow: null });
    this.set("play");
    this.captions = captionsFor(this.ep.pitch.lines, this.room());
    if (!this.muted) { unlock(); this.wake(); }
    sfx(this.tone === "stop" ? "alarm" : "sting");
    if (this.ep.hype) this.startClock();
    else if (intro && this.intro && !this.muted) this.entrance();
    else this.startClock(this.muted ? 0 : .75);
    this.go();
  }

  // ---------- the loud parts ----------
  /** Recorded filler: { hype, intro }, each with lines and audio. */
  stock(tapes) { this.tapes = tapes; this.intro = tapes?.intro; if (tapes?.intro) { this.introAudio = new Audio(tapes.intro.audio.url); this.introAudio.preload = "auto"; } }
  /** The first thing anyone sees when the TV goes on. The pitch waits for it. */
  entrance() {
    const ms = this.intro.audio.duration * 1000;
    this.interrupted = performance.now() + ms; this.captionNow = null;
    this.introAudio.currentTime = 0; this.introAudio.play().catch(() => {}); sfx("horn");
    this.caption("YOOOOOO! This is BUCK PUSHWELL! And have I got a PUSH for YOU!");
    this.buck.pose("wow"); this.shot("wide"); this.yell("Yoooooo!", "", 1000); this.confetti();
    this.after = [setTimeout(() => { if (this.state === "play") { this.yell("Buck", "Pushwell!", 1900); this.buck.pose("slam"); this.shake(1.6); sfx("slam"); this.confetti(); } }, 1000)];
  }
  /** Letters as big as the screen. */
  yell(big, small = "", ms = 1600) {
    clearTimeout(this.shoutTimer); const g = s("g", { transform: "translate(320 212)" }), inner = s("g", { transform: null });
    const top = lettering(big, { size: small ? 120 : 150, width: 560, fill: ["#fff", "#fff27a", "#ffc400"], edge: "#12083a", side: "#ff2f92", depth: 3, slant: .16 });
    inner.append(s("path", { d: set.star(22, 330, 250), fill: "#e3120b", stroke: "#12083a", "stroke-width": 8, transform: "scale(1 .66)" }), s("path", { d: set.star(22, 330, 250), fill: "#ffd400", transform: "scale(.88 .57)" }), top);
    if (small) { top.setAttribute("transform", "translate(0 -46)"); const low = lettering(small, { size: 96, width: 500, height: 130, rows: 2, fill: ["#fff", "#9ff3ff", "#2ee6ff"], edge: "#12083a", side: "#e3120b", depth: 3, slant: .16 }); low.setAttribute("transform", "translate(0 66)"); inner.append(low); }
    g.append(inner); this.shout.replaceChildren(g);
    if (!calmMotion()) inner.animate([{ transform: "scale(3) rotate(-14deg)", opacity: 0 }, { transform: "scale(.86) rotate(3deg)", opacity: 1, offset: .5 }, { transform: "scale(1.06) rotate(-3deg)", offset: .75 }, { transform: "scale(1) rotate(-2deg)" }], { duration: 380, easing: "ease-out", fill: "forwards" });
    this.shoutTimer = setTimeout(() => this.shout.replaceChildren(), ms);
  }
  confetti(n = 46) {
    if (calmMotion()) return;
    const colours = ["#ff2f92", "#ffd400", "#2ee6ff", "#7dff4a", "#fff"], g = s("g");
    for (let i = 0; i < n; i++) {
      const x = 320 + (Math.random() - .5) * 120, bit = s("rect", { x: -5, y: -9, width: 10, height: 18, fill: colours[i % 5] }), dx = (Math.random() - .5) * 760, up = -120 - Math.random() * 240;
      bit.animate([{ transform: `translate(${x}px, 250px)` }, { transform: `translate(${x + dx * .7}px, ${250 + up}px) rotate(${dx}deg)`, offset: .35, easing: "ease-in" }, { transform: `translate(${x + dx}px, 520px) rotate(${dx * 3}deg)` }], { duration: 1500 + Math.random() * 900, easing: "ease-out", fill: "both" });
      g.append(bit);
    }
    this.gfx.append(g); setTimeout(() => g.remove(), 2500);
  }
  /** A visitor pressed Sell it: Buck starts shouting before anyone knows what the commit is. */
  hypeStart() {
    const tape = this.tapes?.hype; if (!tape) return false;
    this.before = this.state;
    this.load({ hype: true, commit: { repo: "Reading the real diff", shortSha: "", author: "somebody", title: "", sha: "0" }, audio: tape.audio, facts: { filesChanged: 0, additions: 0, deletions: 0, files: [], changes: [], risks: [], verdict: "look" }, pitch: { product: "Somebody pushed!", tagline: "Reading the real diff right now", price: "$?.??", oldPrice: "", lines: this.tapeLines([{ text: "The facts are on their way.", card: "One moment" }]) } });
    this.play(); sfx("horn"); this.yell("Yoooooo!", "", 1100); this.confetti();
    this.after = [setTimeout(() => { if (this.ep.hype && !this.named) this.yell("Somebody", "pushed!!!", 5000); }, 1000)]; this.named = false;
    return true;
  }
  tapeLines(facts) { let i = 0; return this.tapes.hype.lines.map((l) => (l.mood === "fact" ? { ...l, ...facts[i++ % facts.length] } : l)); }
  /** The diff has been read: now he knows who did it, and there is something true to show. */
  hypeFacts({ commit, facts }) {
    if (!this.ep?.hype || this.named) return; this.named = true; this.after?.forEach(clearTimeout);
    const who = [...clean(shoutFor(commit.author), 60)].slice(0, 18).join("").trim() || "Somebody";
    this.load({ ...this.ep, commit, facts, pitch: { ...this.ep.pitch, product: `${who} pushed!`, tagline: "The facts are in. The pitch is on its way.", lines: this.tapeLines(factLines({ commit, facts })) } }, true);
    this.captionNow = null; this.roll?.play();
    if (this.state !== "play") return;
    this.yell("Yoooooo!", `${who} pushed!!!`, 2600); this.confetti(); this.shake(1.6); sfx("horn");
    this.caption(this.shouted = `YOOOOOO! ${who.toUpperCase()} PUSHED!!!`); this.holdCaption = performance.now() + 1500;
  }
  /** Lets him finish the sentence before the real pitch cuts in. */
  async hypeEnd() {
    if (this.state !== "play" || !this.ep?.hype) return;
    const l = this.ep.pitch.lines[Math.max(0, this.line)], left = l && !this.muted ? l.end - this.t : 0;
    await wait(Math.min(4200, Math.max(0, left * 1000)));
  }
  startClock(delay = 0) {
    this.wall = performance.now() + delay * 1000 - this.t * 1000;
    if (this.ep.audio?.url && !this.muted) {
      const a = this.audio ??= this.makeAudio();
      clearTimeout(this.audioTimer);
      this.audioTimer = setTimeout(() => {
        if (this.state !== "play" || this.muted) return;
        if (this.t < a.duration || !a.duration) { if (Math.abs(a.currentTime - this.t) > .2) a.currentTime = this.t; this.speak(a); }
      }, delay * 1000);
    }
  }
  /** Safari allows sound per audio element, and only one that was loaded during a tap. So one element says every pitch. */
  makeAudio() {
    const url = new URL(this.ep.audio.url, location.href), a = this.voice ??= new Audio();
    a.preload = "auto"; a.src = url.origin === location.origin ? url.href : ""; a.load();
    return a;
  }
  /** Called during a tap, so the voice may start later. */
  wake() { if (this.ep?.audio?.url) this.audio ??= this.makeAudio(); }
  /** Plays the voice. If the browser refuses, the captions keep going and the set says how to get the sound. */
  speak(a) {
    const go = this.goes = (this.goes ?? 0) + 1, last = () => go === this.goes && a === this.audio;
    a.play().then(() => { if (last()) { this.sound = true; this.setBlocked(false); } }, (e) => { if (last()) { this.sound = false; this.setBlocked(e?.name === "NotAllowedError"); } });
  }
  setBlocked(b) { if (!!this.blocked === b) return; this.blocked = b; if (b) this.wall = performance.now() - this.t * 1000; this.osd(); }
  /** Any tap counts as permission: the voice joins in where the captions are. */
  tapped() { if (!this.blocked || this.muted || this.state !== "play") return; unlock(); this.audio?.load(); this.startClock(); }
  stopAudio() { clearTimeout(this.audioTimer); this.after?.forEach(clearTimeout); this.introAudio?.pause(); if (this.audio) { this.audio.pause(); this.audio = null; } this.sound = false; this.blocked = false; }
  hush() { clearTimeout(this.audioTimer); this.audio?.pause(); this.introAudio?.pause(); this.sound = false; }

  setMuted(m) {
    this.muted = m;
    setOn(!m && this.state !== "off");
    if (this.state === "play" && !this.interrupted) { if (m) { this.hush(); this.wall = performance.now() - this.t * 1000; this.begged = 0; this.nextCard = 0; } else { unlock(); this.wake(); this.startClock(); } this.beatAt = 0; } else if (!m && this.state !== "off") unlock();
    if (this.state === "idle") this.rest();
    this.osd(); this.go(600);
  }
  osd() { $("#osd").textContent = this.state === "off" ? "" : this.muted ? "MUTE" : this.blocked ? "TAP FOR SOUND" : ""; }

  pause() { // tab hidden: no frames, no sound
    cancelAnimationFrame(this.raf); this.raf = 0;
    if (this.state === "play") { this.hush(); this.held = true; }
    this.roll?.pause(); clearTimeout(this.timer);
  }
  resume() {
    if (this.held) { this.held = false; if (this.state === "play") { if (!this.interrupted) this.startClock(); this.roll?.play(); } }
    this.go(400);
    if (this.state === "idle") this.idleTick();
  }

  // ---------- the loop ----------
  go(ms = 0) {
    this.keepUntil = Math.max(this.keepUntil, performance.now() + ms);
    if (!this.raf && !document.hidden) { if (this.slept) this.spears.stuck.forEach((sp) => (sp.age += (performance.now() - this.slept) / 1000)); this.slept = 0; this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }
  frame(now) {
    this.raf = requestAnimationFrame(this.frame);
    if (now - this.last < 30) return; // about 30 frames a second is plenty for television
    const dt = Math.min(.08, (now - this.last) / 1000), still = calmMotion();
    this.last = now;
    if (this.state === "play") this.advance(now);
    this.buck.update(dt, still);
    this.spears.update(dt, still);
    if (this.state === "play" || this.spears.busy || this.buck.flying || now < this.keepUntil) return;
    cancelAnimationFrame(this.raf); this.raf = 0; this.slept = now;
    clearTimeout(this.dropTimer);
    if (this.spears.next != null) this.dropTimer = setTimeout(() => this.go(200), this.spears.next * 1000);
  }
  advance(now) {
    if (this.interrupted) { // he is complaining; the pitch waits
      this.buck.talk(Math.max(0, Math.sin(now / 55)) * .8);
      if (now < this.interrupted) return;
      this.interrupted = 0; this.captionNow = null; this.beatAt = 0;
      this.startClock();
    }
    const a = this.audio;
    if (this.sound && a && !a.paused && !a.ended) { this.t = a.currentTime; this.wall = now - this.t * 1000; }
    else this.t = Math.max(0, (now - this.wall) / 1000);
    const t = this.t, lines = this.ep.pitch.lines ?? [];
    if (this.tone !== "calm") this.countdown(t);
    if (t >= this.length || (this.ep.hype && t >= this.ep.audio.duration - .15)) {
      if (!this.ep.hype) return this.finish();
      this.t = lines[LOOP_FROM].start; this.line = LOOP_FROM - 1; this.captionNow = null; this.beatAt = 0; this.audio?.pause(); return this.startClock();
    }

    const i = lines.findLastIndex((l) => t >= l.start);
    if (i !== this.line && i >= 0) { this.line = i; this.beat = 0; this.beatAt = 0; if (!i) this.begged = 0; this.onLine(i, lines[i]); }
    const cap = this.captions.findLast((c) => t >= c.start);
    if (cap && cap !== this.captionNow && !(now < this.holdCaption)) { this.captionNow = cap; this.caption(cap.text); }

    // mouth: the recorded loudness, or a made-up murmur if there is no recording
    const env = this.ep.audio?.envelope, l = lines[i], talking = l && t < l.end;
    const v = env?.length ? env[Math.min(env.length - 1, Math.floor(t * 25))] ?? 0 : talking ? Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3 + 1)) : 0;
    const quiet = l?.mood === "whisper" ? .6 : l?.mood === "legal" ? .75 : 1;
    this.buck.talk(Math.min(1, v * quiet * (this.muted ? 1.35 : 1.1)), .5 + .5 * Math.sin(t * 7.7));
    this.act(t, l);
  }
  onLine(i, l) {
    if (l.mood === "fact") { this.stick.replaceChildren(); sfx("till"); if (!this.muted) { this.buck.card(clean(l.card, 40), "Real fact"); this.buck.pose("card"); this.shot("card"); } return; }
    const first = i === 0, stop = this.tone === "stop", calm = this.tone === "calm";
    const text = set.stickerLines(this.ep)[i % 6];
    this.stick.replaceChildren();
    if (l.mood !== "whisper" && l.mood !== "legal") {
      const x = i % 2 ? 90 : 94, y = i % 2 ? 214 : 236;
      const g = s("g", { transform: `translate(${x} ${y}) rotate(${i % 2 ? 8 : -10}) scale(.95)` }), inner = s("g", {}, set.sticker(text, stop ? 3 : calm ? 4 : i % 3));
      g.append(inner); this.stick.append(g);
      this.boing(inner); sfx("pop");
    }
    if (i === 2 || (l.mood === "yell" && !first && i % 2 === 0)) { this.boing(this.burst); sfx("till"); }
    if (stop && i === 1) this.boing(this.stamp.firstChild);
    this.tally(stop ? 13 : calm ? (i === 3 ? -1 : 0) : 1 + ((i * 7) % 4));
  }
  boing(el) { if (el && !calmMotion()) el.animate([{ transform: "scale(.2)" }, { transform: "scale(1.22)", offset: .55 }, { transform: "scale(.93)", offset: .78 }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" }); }

  act(t, l) { // a new pose, and maybe a new camera, every couple of seconds
    if (l?.mood === "fact" && !this.muted) { this.beatAt = l.end; return; }
    if (t < (this.beatAt ?? 0)) return;
    this.beatAt = t + (this.muted ? 2.5 : 1.75);
    const v = this.tone, mood = l?.mood ?? "normal", n = this.beat++, seed = Math.max(0, this.line) + n;
    if (this.muted && (n % 2 === 0 || this.begged > 3)) return this.beg();
    const list = (BEATS[v] ?? BEATS.look)[mood] ?? BEATS.look.normal, pose = list[seed % list.length];
    this.buck.pose(pose);
    if (pose === "slam") { sfx("slam"); this.shake(); }
    const cams = mood === "whisper" ? ["face", "mid"] : mood === "legal" ? ["mid"] : this.line === 1 && n === 0 ? ["product"] : this.line === 0 && n === 0 ? ["wide"] : ["buck", "wide", "mid", "wide"];
    this.shot(cams[seed % cams.length]);
    if (Math.random() < .4) this.buck.blink();
  }
  beg() { // muted: cue cards, getting less dignified
    const n = this.begged = (this.begged ?? 0) + 1, f = this.ep.facts;
    const [text, small] = n === 1 ? [this.ep.pitch.product, "Sound is off"] : n === 3 ? [`${plural(f.filesChanged, "file")} +${f.additions} -${f.deletions}`, "Real numbers"] : [BEGGING[(n - (n > 3 ? 3 : 2)) % BEGGING.length]];
    this.buck.card(clean(text, 40), small); this.buck.pose("card"); this.buck.look(0, 2);
    this.shot(n % 3 ? "card" : "wide");
    if (n > 4) this.shake(.6);
  }
  shot(name) {
    const [cx, cy, k] = CAMS[calmMotion() ? "wide" : name];
    const x = Math.min(0, Math.max(100 * (1 - k), 50 - (cx / 640) * 100 * k)), y = Math.min(0, Math.max(100 * (1 - k), 50 - (cy / 480) * 100 * k));
    this.view = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) scale(${k})`;
    this.cam.style.transform = this.view;
  }
  shake(k = 1) {
    if (calmMotion()) return;
    this.cam.animate([[0, 0], [0, 1.1 * k], [.4 * k, -.7 * k], [-.3 * k, .4 * k], [0, 0]].map(([x, y]) => ({ transform: `translate(${x}%, ${y}%) ${this.view}` })), { duration: 260 });
  }
  caption(text) { this.cc.textContent = text; }
  /** letters that fit on the two-line caption display */
  room() { const px = parseFloat(getComputedStyle(this.cc).fontSize) || 16; return Math.max(34, Math.min(90, Math.floor((this.cc.clientWidth - 34) / (px * .6)) * 2 - 8)); }

  finish() {
    this.stopAudio(); this.t = 0;
    this.set("idle"); this.stick.replaceChildren();
    sfx("ooh");
    this.rest();
    this.caption("That was the whole pitch. Replay it, or try another channel.");
    this.idleSince = performance.now();
    this.idleTick();
  }
  rest() { this.buck.pose(this.tone === "stop" ? "worry" : "rest"); this.buck.talk(0); this.shot("wide"); this.go(700); }
  idleTick() { // one small thing every few seconds, then nothing at all
    clearTimeout(this.timer);
    if (this.state !== "idle" || document.hidden || calmMotion() || performance.now() - this.idleSince > 120000) return;
    this.timer = setTimeout(() => { this.buck.blink(); this.buck.look((Math.random() - .5) * 12, (Math.random() - .4) * 5); this.go(500); this.idleTick(); }, 3200 + Math.random() * 3500);
  }

  // ---------- spears ----------
  toStage(clientX, clientY, el = this.actors) { const r = el.getBoundingClientRect(); return r.width ? { x: (clientX - r.left) / r.width * 640, y: (clientY - r.top) / r.height * 480 } : { x: 320, y: 240 }; } // getScreenCTM() forgets the camera's zoom in Safari
  hitTest(x, y) {
    const local = (el) => { const p = new DOMPoint(x, y).matrixTransform(this.actors.getScreenCTM()); return p.matrixTransform(el.getScreenCTM().inverse()); };
    const { head, torso } = this.buck.n, p = local(head), q = local(torso);
    const part = headPart(p.x, p.y, this.buck.wig.on);
    if (part === "wig") { const w = local(this.buck.n.wig); return { part, parent: this.buck.n.wig, x: w.x, y: w.y }; } // the spear leaves with the hair
    if (part) return { part, parent: head, x: p.x, y: p.y };
    if (Math.abs(q.x) < 122 && q.y > -6 && q.y < 142) return { part: "body", parent: torso, x: q.x, y: q.y };
    const g = local(this.prod);
    if (Math.abs(g.x) < 66 && g.y > -150 && g.y < 52) return { part: "product", parent: this.prod, x: g.x, y: g.y };
    return { part: "set", parent: this.stuckSet, x, y };
  }
  throwAt(x, y) {
    if (this.state === "down" || this.state === "break" || this.state === "off") return;
    sfx("whoosh");
    this.spears.throwAt(x, y, calmMotion());
    this.go(900);
  }
  /** A throw from the remote: a random spot on Buck, hair included. */
  throwRandom() {
    const spots = [[250, 60], [268, 165], [200, 300], [292, 300], [235, 190], [190, 95]], [x, y] = spots[Math.floor(Math.random() * spots.length)];
    const m = this.cross; m.setAttribute("visibility", "hidden");
    this.throwAt(x + Math.random() * 16 - 8, y + Math.random() * 16 - 8);
  }
  aim(dx, dy) {
    const c = this.crossAt ??= { x: 250, y: 170 };
    c.x = Math.max(20, Math.min(620, c.x + dx)); c.y = Math.max(20, Math.min(440, c.y + dy));
    this.cross.setAttribute("transform", `translate(${c.x} ${c.y})`); this.cross.setAttribute("visibility", "visible");
  }
  throwAtCross() { this.aim(0, 0); this.throwAt(this.crossAt.x, this.crossAt.y); }
  hideCross() { this.cross.setAttribute("visibility", "hidden"); }

  onHit(part, side) {
    sfx("thunk");
    if (part === "set") return;
    if (part === "product") {
      if (!calmMotion()) this.gadget.animate([{ transform: "rotate(0)" }, { transform: `rotate(${14 * side}deg)` }, { transform: `rotate(${-9 * side}deg)` }, { transform: "rotate(0)" }], { duration: 600 });
      return this.complain(STAND, 1500);
    }
    this.hits++;
    this.buck.flinch(side);
    const hadWig = this.buck.wig.on;
    if (part === "wig" || (part === "face" && this.hits > 1)) this.buck.wigOff(side);
    sfx("grunt");
    if (this.hits >= HITS_TO_QUIET) return this.goDown();
    if (hadWig && !this.buck.wig.on) { sfx("ooh"); this.boing(this.buck.n.board); this.shot("wide"); this.complain(WIG, 2600, "wow"); } else this.complain(OUCH[this.ouch++ % OUCH.length], 1500);
  }
  complain(text, ms, pose = "viewer") {
    this.caption(text); this.buck.pose(pose);
    if (this.state === "play") { this.hush(); this.interrupted = performance.now() + ms; }
    else { clearTimeout(this.grumble); this.buck.talk(.6); this.grumble = setTimeout(() => { if (this.state === "idle") { this.buck.talk(0); this.rest(); } }, ms); }
    this.go(ms + 700);
  }
  goDown() {
    const was = this.state;
    this.hush(); sfx("off"); this.interrupted = 0;
    this.set("down"); this.shot("wide");
    this.caption("[Technical difficulties. The facts are still on.]");
    this.say("Buck has gone quiet. The facts are still on the page.");
    this.card("bars", [h("div", { class: "box" }, this.wigPicture(), title("Please stand by", { size: 40, rows: 1 }), h("p", {}, "Our salesman is out of hair and out of words. It was only foam. The facts are still on."), h("button", { type: "button", onclick: () => this.revive(was) }, "Bring Buck back"))]);
    this.keepUntil = 0;
  }
  revive(was) {
    this.hits = 0; this.spears.clear(); this.buck.wigOn(); this.closeCard(); this.interrupted = 0;
    const l = this.ep.pitch.lines?.[Math.max(0, this.line)];
    if (was === "play" && l) { this.t = l.start; this.line--; this.captionNow = null; this.beatAt = 0; this.set("play"); sfx("zap"); this.startClock(); this.go(); }
    else { this.set("idle"); this.caption("I am back. I am fine. Please stop."); this.rest(); this.idleSince = performance.now(); this.idleTick(); }
    $("#aim").focus({ preventScroll: true });
  }

  // ---------- full-screen cards ----------
  /** A frozen copy of Buck for the cards. */
  portrait(pose, sign) {
    const b = makeBuck();
    if (this.ep) b.dress(this.ep.facts);
    if (sign) b.card(sign);
    b.pose(pose); b.talk(pose === "wow" ? .7 : .1); b.update(1, true);
    return s("svg", { viewBox: "-160 -262 320 400", class: "portrait", "aria-hidden": "true" }, b.root);
  }
  wigPicture() { const w = this.buck.n.wig.cloneNode(true); w.setAttribute("transform", "rotate(-14 0 -150)"); w.setAttribute("display", "inline"); return s("svg", { viewBox: "-120 -262 240 200", class: "lostwig", "aria-hidden": "true" }, w); }
  card(kind, nodes) { this.cardEl.className = `card ${kind}`; this.cardEl.replaceChildren(...nodes); this.cardEl.hidden = false; }
  closeCard() { this.cardEl.hidden = true; this.cardEl.replaceChildren(); }
  endBreak() { // failed: back to whatever was on
    this.closeCard(); this.stopAudio(); this.shout?.replaceChildren();
    if (this.before === "off") return this.preview();
    this.set("idle"); this.caption("False alarm, folks! I yelled for NOTHING! And I'd do it again!"); this.rest(); this.idleSince = performance.now(); this.idleTick();
  }
  async newsFlash(ep) {
    this.hush(); this.set("break"); sfx("alarm");
    this.card("news", [title("We interrupt this program", { size: 44, rows: 2 }), h("p", {}, "New push to ", h("bdi", {}, clean(ep.commit.repo, 80))), this.portrait("wow")]);
    this.caption(`New push: ${clean(ep.commit.title, 90)}`);
    await wait(2600);
  }
}

function title(text, opts) {
  const w = 440, rows = opts.rows, hgt = rows * 52 + 8, svg = s("svg", { viewBox: `${-w / 2} ${-hgt / 2} ${w} ${hgt}`, role: "img", "aria-label": text });
  svg.append(lettering(text, { width: w - 16, height: hgt - 4, fill: ["#fff", "#ffe98a", "#ffb800"], edge: "#12083a", side: "#ff2f92", depth: 1.4, slant: .16, ...opts }));
  return svg;
}
