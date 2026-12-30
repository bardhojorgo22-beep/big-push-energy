// Is this machine being slowed down? Six short bursts of work, with what the kernel says about waiting. ~50 s, ~100 CPU seconds.
import { Worker, isMainThread, workerData } from "node:worker_threads"; import fs from "node:fs"; import { fileURLToPath } from "node:url";
if (!isMainThread) { const end = Date.now() + workerData; let n = 0, x = 1.1; while (Date.now() < end) { for (let i = 0; i < 1e5; i++) x = Math.sqrt(x * 1.7 + i); n++; } (await import("node:worker_threads")).parentPort.postMessage(n + (x > 1e99 ? 1 : 0)); }
else {
  const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
  const stat = () => { const c = read("/proc/stat").split("\n")[0].trim().split(/\s+/).slice(1).map(Number); return { user: c[0] + c[2], steal: c[7] }; };
  console.log("cpu.max", read("/sys/fs/cgroup/cpu.max").trim() || "none", "|", read("/sys/fs/cgroup/cpu.stat").split("\n").filter((l) => /thrott|periods/.test(l)).join(" ") || "no throttle counters");
  for (const n of [1, 4, 4, 4, 8, 1]) {
    const a = stat(), t = Date.now();
    const w = await Promise.all(Array.from({ length: n }, () => new Promise((r) => new Worker(fileURLToPath(import.meta.url), { workerData: 5000 }).on("message", r))));
    const b = stat(); console.log(`${n} workers: ${Math.round(w.reduce((x, y) => x + y, 0) / n)} per worker, used ${((b.user - a.user) / 100).toFixed(1)} CPU s, stolen ${((b.steal - a.steal) / 100).toFixed(1)}, wall ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
}
