// Builds a copy of the page that needs no server: only the sample channels, for when the Sprite's credit is gone.
//   node scripts/reruns.mjs [folder]   ->   put the folder on any static host, at the root of a domain
import fs from "node:fs/promises"; import path from "node:path";
const out = path.resolve(process.argv[2] ?? "reruns"), j = (f, x) => fs.writeFile(path.join(out, f), JSON.stringify(x));
await fs.cp("public", out, { recursive: true }); for (const d of ["api/episodes", "audio"]) await fs.mkdir(path.join(out, d), { recursive: true });
const samples = JSON.parse(await fs.readFile("samples/index.json", "utf8"));
for (const { id } of samples) { await fs.copyFile(`samples/${id}.json`, path.join(out, "api/episodes", id)); await fs.copyFile(`samples/${id}.wav`, path.join(out, "audio", `${id}.wav`)); }
await j("api/state", { now: null, episodes: [], samples, live: { enabled: false, leftToday: 0 }, status: { github: false, slack: false, watching: [] } });
await fs.writeFile(path.join(out, "_headers"), `/*\n  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self' blob:\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/api/*\n  Content-Type: application/json\n`);
console.log(`reruns are in ${out}`);
