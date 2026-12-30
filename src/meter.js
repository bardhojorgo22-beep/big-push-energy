// Counts what this machine costs, so the demo stops itself before the credit runs out instead of after.
// Prices: https://docs.fly.io/sprites (CPU time actually used, memory in use, hot disk), only while the Sprite is awake.
import { readFileSync } from "node:fs";
import { replaceFile } from "./limits.js";

const CPU_HOUR = 0.0385, GIB_HOUR = 0.021875, DISK_HOUR = 0.000683, EVERY = 10_000;

export function readMachine() {
  const c = readFileSync("/proc/stat", "utf8").split("\n", 1)[0].trim().split(/\s+/).slice(1).map(Number); // user nice system idle iowait irq softirq steal
  const m = readFileSync("/proc/meminfo", "utf8"), kb = (k) => +(m.match(new RegExp(`^${k}:\\s+(\\d+)`, "m"))?.[1] ?? 0);
  return { cpu: (c[0] + c[1] + c[2] + (c[5] || 0) + (c[6] || 0) + (c[7] || 0)) / 100, gib: (kb("MemTotal") - kb("MemFree")) / 2 ** 20 };
}

export class Meter {
  /** before: dollars spent on installing. visitorCap: no more visitor pitches. modelCap: watched pushes stop using the model too. */
  constructor({ file = null, before = 0, visitorCap = 0.7, modelCap = 0.85, diskGib = 5, read = readMachine, now = Date.now } = {}) {
    Object.assign(this, { file, visitorCap, modelCap, diskGib, read, now }); this.total = before;
    try { const s = +JSON.parse(readFileSync(file, "utf8")).dollars; if (Number.isFinite(s)) this.total = Math.max(before, s); } catch { /* first evening */ }
    this.last = null; this.tick();
  }
  tick() {
    let m; try { m = this.read(); } catch { return; } const t = this.now(), l = this.last; this.last = { ...m, t }; if (!l) return;
    const awake = Math.min(t - l.t, 2 * EVERY) / 3.6e6; // a longer gap means the Sprite was asleep, and sleep is free
    const cpu = (m.cpu >= l.cpu ? m.cpu - l.cpu : m.cpu) / 3600; // the counter starts again after a cold start
    this.total += cpu * CPU_HOUR + awake * ((m.gib + l.gib) / 2 * GIB_HOUR + this.diskGib * DISK_HOUR);
    if (this.file) try { replaceFile(this.file, JSON.stringify({ dollars: +this.total.toFixed(5) })); } catch (e) { console.error("meter:", e.message); }
  }
  spent() { this.tick(); return this.total; }
  start() { this.timer = setInterval(() => this.tick(), EVERY); this.timer.unref(); return this; }
}
