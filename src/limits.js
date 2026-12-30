// Keeps the public demo from being emptied by one person, or by everyone.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";

const HOUR = 3600e3, DAY = 24 * HOUR;

/** Replaces a file in one go: a crash halfway through must not leave a cut-off file, because that would start the count at zero. */
export function replaceFile(file, text) { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); }

/** One home gets a whole IPv6 network (its first four groups), so that is one visitor. */
function network(ip) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.toLowerCase().split("%")[0].split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}

export class Limits {
  /** file: keeps the shared count across restarts (times only, nothing about visitors). total: how many live pitches there will ever be. */
  constructor({ perHour = 2, perDay = 4, everyoneDay = 10, total = Infinity, file = null, now = Date.now } = {}) {
    Object.assign(this, { perHour, perDay, everyoneDay, total, file, now });
    this.salt = randomBytes(16); // addresses are only kept hashed, in memory, and the salt dies with the process
    this.visits = new Map(); this.all = []; this.used = 0;
    try { const s = JSON.parse(readFileSync(file, "utf8")); this.all = s.all.filter(Number.isFinite); this.used = +s.used || 0; } catch { /* first evening */ }
  }
  #clean() {
    const old = this.now() - DAY;
    this.all = this.all.filter((t) => t > old);
    for (const [k, v] of this.visits) { const n = v.filter((t) => t > old); n.length ? this.visits.set(k, n) : this.visits.delete(k); }
  }
  #save() { if (this.file) try { replaceFile(this.file, JSON.stringify({ all: this.all, used: this.used })); } catch (e) { console.error("limits:", e.message); } }
  key(ip) { return createHash("sha256").update(this.salt).update(network(String(ip))).digest("base64url").slice(0, 16); }
  leftToday() { this.#clean(); return Math.max(0, Math.min(this.everyoneDay - this.all.length, this.total - this.used)); }
  /** null when allowed (and counted), otherwise a sentence for the visitor */
  take(ip) {
    this.#clean(); const t = this.now(), k = this.key(ip), mine = this.visits.get(k) ?? [];
    if (this.used >= this.total) return "Buck has sold his last live pitch: this demo runs on one dollar. The sample channels still work!";
    if (this.all.length >= this.everyoneDay) return "Buck has sold out for today! The reruns still work, and he restocks tomorrow.";
    if (mine.length >= this.perDay) return `That's ${this.perDay} pitches today, you're our best customer! Come back tomorrow, or watch the reruns.`;
    if (mine.filter((x) => x > t - HOUR).length >= this.perHour) return "Buck needs to rest his voice. Try again in an hour, or watch a rerun.";
    mine.push(t); this.visits.set(k, mine); this.all.push(t); this.used++; this.#save(); return null;
  }
  /** a pitch that failed for a reason that isn't the visitor's fault is given back */
  refund(ip) { const m = this.visits.get(this.key(ip)); m?.pop(); this.all.pop(); this.used = Math.max(0, this.used - 1); this.#save(); }
}

/** a simple "at most n per window" gate for doorbells and cheap requests */
export class Gate {
  constructor(n, ms, now = Date.now) { Object.assign(this, { n, ms, now }); this.hits = new Map(); }
  ok(k) {
    const t = this.now(); if (this.hits.size > 5000) this.hits.clear();
    const h = (this.hits.get(k) ?? []).filter((x) => x > t - this.ms);
    if (h.length >= this.n) return false; h.push(t); this.hits.set(k, h); return true;
  }
}
