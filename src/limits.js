// Keeps the public demo from being emptied by one person, or by everyone.
import { createHash, randomBytes } from "node:crypto";

const HOUR = 3600e3, DAY = 24 * HOUR;

export class Limits {
  constructor({ perHour = 4, perDay = 10, everyoneDay = 80, now = Date.now } = {}) {
    Object.assign(this, { perHour, perDay, everyoneDay, now });
    this.salt = randomBytes(16); // addresses are only kept hashed, in memory, and the salt dies with the process
    this.visits = new Map(); this.all = [];
  }
  #clean() {
    const old = this.now() - DAY;
    this.all = this.all.filter((t) => t > old);
    for (const [k, v] of this.visits) { const n = v.filter((t) => t > old); n.length ? this.visits.set(k, n) : this.visits.delete(k); }
  }
  key(ip) { return createHash("sha256").update(this.salt).update(String(ip)).digest("base64url").slice(0, 16); }
  leftToday() { this.#clean(); return Math.max(0, this.everyoneDay - this.all.length); }
  /** null when allowed (and counted), otherwise a sentence for the visitor */
  take(ip) {
    this.#clean(); const t = this.now(), k = this.key(ip), mine = this.visits.get(k) ?? [];
    if (this.all.length >= this.everyoneDay) return "Buck has sold out for today! The reruns still work, and he restocks tomorrow.";
    if (mine.length >= this.perDay) return `That's ${this.perDay} pitches today, you're our best customer! Come back tomorrow, or watch the reruns.`;
    if (mine.filter((x) => x > t - HOUR).length >= this.perHour) return "Buck needs to rest his voice. Try again in an hour, or watch a rerun.";
    mine.push(t); this.visits.set(k, mine); this.all.push(t); return null;
  }
  /** a pitch that failed for a reason that isn't the visitor's fault is given back */
  refund(ip) { const m = this.visits.get(this.key(ip)); m?.pop(); this.all.pop(); }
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
