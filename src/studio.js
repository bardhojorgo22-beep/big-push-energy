// The agent's day: look for pushes, make episodes one at a time, keep them, tell Slack.
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { analyze } from "./analyze.js";
import { writePitch } from "./pitch.js";
import { speak } from "./voice.js";
import * as github from "./github.js";
import * as slack from "./slack.js";
import { listConnectors } from "./connectors.js";
import { save } from "./save.js";

const newId = () => BigInt("0x" + randomBytes(12).toString("hex")).toString(36).padStart(18, "0");
const read = async (f, or) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return or; } };
const MAX_WAITING = 5, KEEP_VISITOR = 80, KEEP_WATCH = 200;

/** While there is work, a Sprite must not fall asleep between two requests. Harmless anywhere else. */
function stayAwake() { execFile("sprite-env", ["keep-awake", "--for", "3m"], { timeout: 5000 }, () => {}); }

/** The writer needs about 3 GB. If nobody is waiting for it, it leaves before the voice comes in. */
async function restWriter() { (await import("./model.js")).stopModel(); }

/** What the writer went through, for the log: which lines were refused, never what they said. */
const note = (m) => console.log(`pitch: ${/^(try \d+: \S+|fact check|model: .{0,60})/.exec(m)?.[0] ?? "?"} ${[...m.matchAll(/"?(product|tagline|hook|reveal|demo|but_wait|offer)"?: ?/g)].map((x) => x[1]).join(" ")}`);

export class Studio {
  constructor({ data = process.env.BPE_DATA || path.resolve("data"), samples = path.resolve("samples"), config, parts = {} } = {}) {
    Object.assign(this, { data, samplesDir: samples, config, waiting: [], jobs: new Map(), onEpisode: () => {}, live: true, retryMs: [20_000, 60_000, 90_000] });
    this.parts = { analyze, writePitch, speak, github, slack, listConnectors, stayAwake, restWriter, ...parts };
  }

  async open() {
    await fs.mkdir(path.join(this.data, "episodes"), { recursive: true }); await fs.mkdir(path.join(this.data, "audio"), { recursive: true });
    this.config ??= await read(path.join(this.data, "config.json"), {});
    this.config = { watch: [], slackChannel: null, tvUrl: null, ...this.config };
    this.seen = await read(path.join(this.data, "seen.json"), {});
    this.sampleList = await read(path.join(this.samplesDir, "index.json"), []);
    this.sampleCommits = (await Promise.all(this.sampleList.map(({ id }) => read(path.join(this.samplesDir, `${id}.json`))))).filter((e) => e?.commit).map((e) => ({ id: e.id, commit: e.commit }));
    this.index = [];
    for (const f of await fs.readdir(path.join(this.data, "episodes"))) { const e = await read(path.join(this.data, "episodes", f)); if (e?.id) this.index.push(this.#card(e)); }
    this.index.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (this.config.watch.length) this.lookForPushes().catch((e) => console.error("watching:", e.message));
  }
  async close() { const { stopModel } = await import("./model.js"); stopModel(); }

  #card(e) { return { id: e.id, commit: e.commit, verdict: e.facts.verdict, product: e.pitch.product, source: e.source, createdAt: e.createdAt, private: !!e.private, writer: e.pitch.writer }; }

  async state() {
    const listed = this.index.filter((e) => e.source === "watch" && !e.private).slice(0, 20).map(({ private: _, writer: __, ...e }) => e);
    const links = await this.#links();
    // a fresh push opens the show; after half an hour a first-time visitor gets the best sample instead, and the push is a rerun
    const fresh = listed[0] && (!this.sampleList.length || Date.now() - Date.parse(listed[0].createdAt) < 30 * 60_000);
    return { now: fresh ? await this.episode(listed[0].id) : null, episodes: listed, samples: this.sampleList,
      status: { github: !!links.github, slack: !!links.slack && !!this.config.slackChannel, watching: this.config.watch.filter((w) => !w.private).map((w) => w.repo) } };
  }
  async #links() {
    if (this.linksAt > Date.now() - 60_000) return this.links;
    this.links = await this.parts.listConnectors().catch(() => ({})); this.linksAt = Date.now(); return this.links;
  }

  async episode(id) { if (id === "index") return null; return (await read(path.join(this.data, "episodes", `${id}.json`))) ?? (await read(path.join(this.samplesDir, `${id}.json`))) ?? null; }
  async audioFile(id) { const a = path.join(this.data, "audio", `${id}.wav`); return (await fs.stat(a).catch(() => null)) ? a : path.join(this.samplesDir, `${id}.wav`); }

  job(id) {
    const j = this.jobs.get(id); if (!j) return null;
    return { state: j.state, ahead: j.state === "queued" ? this.waiting.indexOf(j) + (this.working ? 1 : 0) : 0, episodeId: j.episodeId, error: j.error, preview: j.state === "done" ? undefined : j.preview };
  }

  /** A visitor asks for a pitch of a public commit. */
  async request(link, { take, refund }) {
    if (!this.live) return { code: 503, error: "Live pitches are off right now. The reruns still work!" };
    let target; try { target = this.parts.github.parseCommitUrl(link); } catch (e) { return { code: 400, error: e.message }; }
    const key = `${target.owner}/${target.repo}@${target.sha}`.toLowerCase();
    const broke = this.meter?.spent() >= this.meter?.visitorCap;
    const known = [...this.jobs.values()].findLast((j) => j.key === key && !j.private && j.state !== "failed") ?? this.#aired(target);
    if (known && !this.#worthAnotherGo(known, broke)) return { job: known.id };
    if (broke) return { code: 503, error: "Buck has shouted his way through the whole budget: this demo runs on one dollar. The sample channels still work!" };
    if (this.waiting.length >= MAX_WAITING) return known ? { job: known.id } : { code: 429, error: "All our operators are busy! Try again in a minute." };
    const no = take(); if (no) return known ? { job: known.id } : { code: 429, error: no };
    return { job: this.#queue({ key, refund, source: "visitor", fetch: () => this.parts.github.readPublicCommit(link) }).id };
  }
  /** the same commit twice costs nothing: hand back the pitch that was already made */
  #aired({ owner, repo, sha }) {
    const e = [...this.index, ...(this.sampleCommits ?? [])].find((x) => !x.private && x.commit.repo.toLowerCase() === `${owner}/${repo}`.toLowerCase() && x.commit.sha.startsWith(sha.toLowerCase()));
    if (!e) return null; const j = { id: newId(), key: "", state: "done", episodeId: e.id }; this.#remember(j); return j;
  }
  /** Buck fell back on the ready-made joke for this commit. He gets one more try, not endless ones. */
  #worthAnotherGo(job, broke) {
    const e = this.index.find((x) => x.id === job.episodeId); if (broke || !e || e.source !== "visitor" || e.writer !== "template") return false;
    return this.index.filter((x) => x.source === "visitor" && x.commit.repo === e.commit.repo && x.commit.sha === e.commit.sha).length < 2;
  }
  #remember(j) { this.jobs.set(j.id, j); if (this.jobs.size > 300) this.jobs.delete([...this.jobs.values()].find((x) => x !== j && (x.state === "done" || x.state === "failed"))?.id); } // never one that somebody is still waiting for

  #queue(j) {
    j.id = newId(); j.state = "queued"; j.done = new Promise((r) => { j.finish = r; }); this.#remember(j); this.waiting.push(j);
    // the diff is read at once, even with a line at the counter: who pushed and what changed shouldn't wait for the jokes
    j.reading = (async () => { const a = this.parts.analyze(await j.fetch()); j.preview = { commit: a.commit, facts: a.facts }; return a; })();
    j.reading.catch((e) => { const i = this.waiting.indexOf(j); if (i >= 0) { this.waiting.splice(i, 1); this.#fail(j, e); j.finish(); } });
    this.#work(); return j;
  }
  #fail(j, e) {
    j.refund?.(); j.state = "failed"; j.nothingNew = e.nothingNew; j.error = e.friendly ? e.message : "Something fell off the set. Try another commit.";
    if (!e.friendly) console.error("episode:", e.message);
  }

  async #work() {
    if (this.working) return; this.working = true;
    try { for (let j; (j = this.waiting.shift());) { this.parts.stayAwake(); await this.#make(j); j.finish(); } } finally { this.working = false; }
  }

  async #make(j) {
    try {
      j.state = "reading"; const a = await j.reading;
      j.state = "writing"; const t0 = Date.now(), thrifty = this.meter?.spent() >= this.meter?.modelCap; // almost out of money: the facts still go out, with a ready-made joke
      const pitch = await this.parts.writePitch(a, { log: note, ...(thrifty ? { askModel: async () => { throw new Error("saving the last cents"); } } : {}) });
      console.log(`pitch: ${pitch.writer}, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${j.source}`);
      await this.parts.restWriter(); j.state = "voicing"; const id = newId(); let audio = null;
      try {
        const v = await this.parts.speak(pitch.lines, path.join(this.data, "audio", `${id}.wav`));
        pitch.lines = v.lines; audio = { url: `/audio/${id}.wav`, duration: v.duration, envelope: v.envelope };
      } catch (e) { console.error("voice:", e.message); pitch.lines = silentTiming(pitch.lines); }
      const ep = { id, createdAt: new Date().toISOString(), source: j.source, ...(j.private ? { private: true } : {}), commit: a.commit, facts: a.facts, pitch, audio };
      await fs.writeFile(path.join(this.data, "episodes", `${id}.json`), JSON.stringify(ep)).catch(async (e) => { await this.#drop(id); throw e; });
      this.index.unshift(this.#card(ep)); await this.#tidy();
      j.episodeId = id; j.state = "done"; j.episode = ep;
      if (!ep.private) this.onEpisode(ep);
    } catch (e) { this.#fail(j, e); }
  }

  /** a file that won't go is not worth losing a new show over */
  async #drop(id) { for (const f of [`episodes/${id}.json`, `audio/${id}.wav`]) await fs.rm(path.join(this.data, f), { force: true }).catch((e) => console.error("tidy:", e.message)); }
  async #tidy() {
    for (const [src, keep] of [["visitor", KEEP_VISITOR], ["watch", KEEP_WATCH]]) for (const old of this.index.filter((e) => e.source === src).slice(keep)) {
      this.index.splice(this.index.indexOf(old), 1);
      await this.#drop(old.id);
    }
  }

  /** Called by the doorbell, at start and by the timer: is there anything new on the watched branches? */
  async lookForPushes(again = 0) {
    if (this.looking) { this.lookAgain = true; return; }
    this.looking = true; clearTimeout(this.retry); let failed;
    try {
      do {
        this.lookAgain = failed = false; this.parts.stayAwake();
        for (const w of this.config.watch) try { await this.#check(w); } catch (e) { failed ||= !e.wasRead; console.error(`${w.repo}:`, e.message); }
      } while (this.lookAgain);
    } finally { this.looking = false; }
    // GitHub had a bad moment and rings only once: look a few more times, then wait for the next ring
    if (failed && again < this.retryMs.length) this.retry = setTimeout(() => this.lookForPushes(again + 1).catch(() => {}), this.retryMs[again]).unref();
  }
  async #check(w) {
    const key = `${w.repo}#${w.branch ?? ""}`, newest = (await this.parts.github.latestCommits(w.repo, w.branch, { allow: this.config.watch.map((x) => x.repo) }))[0]; if (!newest) return;
    const before = this.seen[key];
    if (before === newest.sha) return;
    if (before) {
      // Forgetting to mark a private repo must not put it on the page: strangers see what GitHub shows strangers.
      if (!w.private && !(await this.parts.github.isPublic(w.repo))) w.private = true;
      const j = this.#queue({ key: `${w.repo}@${newest.sha}`.toLowerCase(), source: "watch", private: !!w.private, fetch: () => this.parts.github.readPush({ repo: w.repo, before, after: newest.sha, branch: w.branch }, { allow: this.config.watch.map((x) => x.repo) }) });
      await j.done; if (j.state !== "done" && !j.nothingNew) throw Object.assign(new Error(j.error), { wasRead: !!j.preview }); // stays unseen, so the next look tries again
      if (!j.nothingNew) await this.#tell(j.episode);
    }
    this.seen[key] = newest.sha; save(path.join(this.data, "seen.json"), this.seen);
  }
  async #tell(ep) {
    if (!this.config.slackChannel) return;
    const tvUrl = this.config.tvUrl ? `${this.config.tvUrl.replace(/\/$/, "")}/?e=${ep.id}` : null;
    for (let go = 0; go < 2; go++) try { await this.parts.slack.postToSlack(ep, { channel: this.config.slackChannel, tvUrl }); return; } catch (e) {
      console.error("slack:", e.message); if (go || (e.code && e.code !== "ratelimited")) return; // once more only if it surely never arrived: never tell twice
      await new Promise((r) => setTimeout(r, this.retryMs[0]));
    }
  }
}

/** reading speed, for the rare case that the voice fails */
export function silentTiming(lines) {
  let t = 0.2; return lines.map((l) => { const d = Math.max(1.6, l.text.split(/\s+/).length / 2.9), r = { ...l, start: +t.toFixed(2), end: +(t + d).toFixed(2) }; t += d + 0.25; return r; });
}
