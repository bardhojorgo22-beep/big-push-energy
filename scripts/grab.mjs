// How much memory does this Sprite really hand out? Asks for more in steps of 256 MB, stops by itself, gives it all back. ~20 s.
import fs from "node:fs"; const num = (k) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(fs.readFileSync("/proc/meminfo", "utf8"))?.[1] ?? 0) / 1048576;
const hidden = () => num("MemTotal") - ["MemFree", "Buffers", "Cached", "AnonPages", "Slab", "KernelStack", "PageTables"].reduce((n, k) => n + num(`(?:^|\\n)${k}`), 0);
const say = (t) => console.log(`${t}: available ${num("MemAvailable").toFixed(2)} GiB, swap free ${num("SwapFree").toFixed(2)}, unaccounted ${hidden().toFixed(2)}`); const nap = (ms) => new Promise((r) => setTimeout(r, ms));
say("before"); let all = []; for (let i = 1; i <= 10; i++) { if (num("MemAvailable") < 0.25) { say("stopping, too little left"); break; } all.push(Buffer.alloc(268435456, i)); await nap(1200); say(`${(i * 0.25).toFixed(2)} GiB taken`); }
all = []; globalThis.gc?.(); await nap(1500); say("given back"); await nap(5000); say("5 s later"); process.exit(0);
