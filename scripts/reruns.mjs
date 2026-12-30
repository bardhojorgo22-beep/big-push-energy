// Builds a copy of the page that needs no server: only the sample channels, for when the Sprite's credit is gone.
//   node scripts/reruns.mjs [folder]   ->   put the folder on any static host, also in a subfolder (GitHub Pages)
import fs from "node:fs/promises"; import path from "node:path";
const out = path.resolve(process.argv[2] ?? "reruns"), j = (f, x) => fs.writeFile(path.join(out, f), JSON.stringify(x));
await fs.cp("public", out, { recursive: true }); for (const d of ["api/episodes", "audio"]) await fs.mkdir(path.join(out, d), { recursive: true });
const samples = JSON.parse(await fs.readFile("samples/index.json", "utf8"));
for (const { id } of samples) { await fs.copyFile(`samples/${id}.json`, path.join(out, "api/episodes", id)); await fs.copyFile(`samples/${id}.wav`, path.join(out, "audio", `${id}.wav`)); }
await j("api/state", { backup: "https://big-push-energy-casod.sprites.app/", now: null, episodes: [], samples, live: { enabled: false, leftToday: 0 }, status: { github: false, slack: false, watching: [] } });
await fs.writeFile(path.join(out, "_headers"), `/*\n  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data:; media-src 'self' blob:\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/api/*\n  Content-Type: application/json\n`);
// The live page lives at the root of its domain; the copy may not. Every path becomes relative to the page.
const edit = async (f, pairs) => { const p = path.join(out, f); let t = await fs.readFile(p, "utf8"); for (const [a, b] of pairs) { if (!t.includes(a)) throw new Error(`${f}: "${a}" is gone, fix scripts/reruns.mjs`); t = t.replaceAll(a, b); } await fs.writeFile(p, t); };
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; object-src 'none'; base-uri 'none'; img-src 'self' data:; media-src 'self' blob:">`; // hosts that ignore _headers
await edit("index.html", [['content="/og', 'content="./og'], ['href="/', 'href="./'], ['src="/', 'src="./'], ["<head>", `<head>\n${CSP}`]]);
await edit("js/main.js", [['"/api/', '"./api/'], ["`/api/", "`./api/"], ['events = new EventSource("./api/events");', "return; // no server, so no live pushes"], ['"/hype/', '"./hype/'], ["`/?e=", "`./?e="], ["`${location.origin}/?e=${encodeURIComponent(current.id)}`", "new URL(`./?e=${encodeURIComponent(current.id)}`, location.href).href"]]);
for (const { id } of samples) await edit(`api/episodes/${id}`, [['"/audio/', '"./audio/']]);
if ((await fs.readFile(path.join(out, "hype/hype.json"), "utf8")).includes('"/hype/')) await edit("hype/hype.json", [['"/hype/', '"./hype/']]);
await fs.writeFile(path.join(out, ".nojekyll"), "");
console.log(`reruns are in ${out}`);
