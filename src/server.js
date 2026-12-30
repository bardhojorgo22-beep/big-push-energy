import http from "node:http";
import fs from "node:fs/promises";
import { createReadStream, readFileSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream";
import { Limits, Gate } from "./limits.js";
import { Studio } from "./studio.js";
import { Meter } from "./meter.js";
import { clean } from "./redact.js";
import { badge } from "./badge.js";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json" };
const SAFE = {
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

/** Which commit is running, as deploy.sh wrote it down: read once at start, so a forgotten restart shows. */
function readVersion(data) { try { return /^[0-9a-f]{7,40}/.exec(readFileSync(path.join(data, "version"), "utf8"))?.[0]; } catch { return undefined; } }

export function createApp({ studio, limits = new Limits(), publicDir = path.resolve("public"), trustProxy = !!process.env.BPE_TRUST_PROXY }) {
  const version = readVersion(studio.data);
  // a whole office shares one address: a page is 17 files, and waiting for a pitch is a question a second
  const files = new Gate(3000, 60_000), cheap = new Gate(900, 60_000), bell = new Gate(20, 60_000), listeners = new Set();
  studio.onEpisode = (e) => { if (e.source === "watch") for (const r of listeners) r.write(`event: episode\ndata: ${JSON.stringify({ id: e.id })}\n\n`); };

  const ipOf = (req) => (trustProxy && (req.headers["fly-client-ip"] || String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim())) || req.socket.remoteAddress || "?";
  const json = (res, code, body) => { res.writeHead(code, { ...SAFE, "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
  const body = (req, max) => new Promise((ok, no) => {
    let s = "", n = 0; req.setEncoding("utf8");
    req.on("data", (c) => { n += c.length; if (n > max) { no(Object.assign(new Error("Too long."), { code: 413 })); req.destroy(); } else s += c; });
    req.on("end", () => ok(s)); req.on("error", no);
  });
  async function file(req, res, full, cache) {
    const st = await fs.stat(full).catch(() => null);
    if (!st?.isFile() || !st.size) return json(res, 404, { error: "Nothing on this channel." });
    const etag = `"${st.size.toString(36)}-${Math.trunc(st.mtimeMs).toString(36)}"`;
    const head = { ...SAFE, "content-type": TYPES[path.extname(full)] ?? "application/octet-stream", "cache-control": cache, "accept-ranges": "bytes", etag };
    if (String(req.headers["if-none-match"] ?? "").split(",").some((t) => t.trim().replace(/^W\//, "") === etag)) { res.writeHead(304, head); return res.end(); }
    const m = [undefined, etag].includes(req.headers["if-range"]) && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ""); let start = 0, end = st.size - 1, code = 200;
    if (m) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); if (start > end) { res.writeHead(416, { "content-range": `bytes */${st.size}` }); return res.end(); } code = 206; head["content-range"] = `bytes ${start}-${end}/${st.size}`; }
    res.writeHead(code, { ...head, "content-length": end - start + 1 });
    if (req.method === "HEAD") return res.end();
    pipeline(createReadStream(full, { start, end }), res, () => {}); // closes the file too when a visitor leaves halfway; .pipe() never did
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://tv"), p = url.pathname, get = req.method === "GET" || req.method === "HEAD", ip = ipOf(req); let m;
      if (!(p.startsWith("/api/") || p === "/hook" ? cheap : files).ok(limits.key(ip))) return json(res, 429, { error: "Easy on the remote! Try again in a minute." });

      if (p === "/hook" && req.method === "POST") {
        // Only a doorbell. Whatever GitHub (or anyone) sends is thrown away; the agent looks for itself, so there is no secret to keep and nothing to forge.
        req.resume(); if (bell.ok("all")) studio.lookForPushes().catch(() => {});
        return json(res, 202, { ok: true });
      }
      if (p === "/api/pitch" && req.method === "POST") {
        if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "Send JSON, please." });
        let link; try { link = JSON.parse(await body(req, 2000)).url; } catch (e) { return json(res, e.code ?? 400, { error: "That didn't look like a link." }); }
        const r = await studio.request(String(link ?? ""), { take: () => limits.take(ip), refund: () => limits.refund(ip) });
        return r.error ? json(res, r.code ?? 400, { error: r.error }) : json(res, 202, { job: r.job });
      }
      if (!get) return json(res, 405, { error: "This channel only plays." });
      if (p === "/api/state") return json(res, 200, { ...(await studio.state()), live: { enabled: studio.live && !(studio.meter?.spent() >= studio.meter?.visitorCap), leftToday: limits.leftToday() } });
      if ((m = /^\/api\/episodes\/([a-z0-9-]{4,40})$/.exec(p))) { const e = await studio.episode(m[1]); return e ? json(res, 200, e) : json(res, 404, { error: "That rerun is gone." }); }
      if ((m = /^\/api\/jobs\/([a-z0-9-]{4,40})$/.exec(p))) { const j = studio.job(m[1]); return j ? json(res, 200, j) : json(res, 404, { error: "That order got lost." }); }
      if ((m = /^\/audio\/([a-z0-9-]{4,40})\.wav$/.exec(p))) return await file(req, res, await studio.audioFile(m[1]), "public, max-age=31536000, immutable");
      if (p === "/api/events") {
        if (studio.meter?.spent() >= studio.meter?.visitorCap) return res.writeHead(204, SAFE).end(); // 204 tells the browser not to call back: an open line keeps the meter running
        if (listeners.size >= 100) return json(res, 503, { error: "The switchboard is full." });
        res.writeHead(200, { ...SAFE, "content-type": "text/event-stream", "cache-control": "no-store" }); res.write("retry: 10000\n\n"); listeners.add(res);
        const beat = setInterval(() => res.write(": on air\n\n"), 25_000), end = setTimeout(() => res.end(), 10 * 60_000);
        res.on("close", () => { clearInterval(beat); clearTimeout(end); listeners.delete(res); }); return;
      }
      if (p === "/healthz") return json(res, 200, { ok: true, ...(version ? { version } : {}), ...(studio.meter ? { dollars: +studio.meter.spent().toFixed(4) } : {}) });
      if (p === "/badge.svg") { const svg = badge(studio.index); res.writeHead(200, { ...SAFE, "content-type": TYPES[".svg"], "cache-control": "public, max-age=300", "content-length": Buffer.byteLength(svg) }); return res.end(req.method === "HEAD" ? undefined : svg); }
      const full = path.normalize(path.join(publicDir, p === "/" ? "index.html" : decodeURIComponent(p)));
      if (!full.startsWith(publicDir + path.sep) || full.includes("\0")) return json(res, 404, { error: "Nothing on this channel." });
      if (p === "/" && /^https:\/\/[\w.-]+$/.test(studio.config?.tvUrl ?? "")) { // share cards need a full address
        const e = url.searchParams.get("e") ?? "", ep = /^[a-z0-9-]{3,40}$/i.test(e) ? await studio.episode(e) : null;
        const title = ep && !ep.private ? `Buck is selling: ${clean(ep.pitch.product, 60)}`.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) : "Big Push Energy";
        const page = (await fs.readFile(full, "utf8")).replace('content="/og.jpg"', `content="${studio.config.tvUrl}/og.jpg"`).replace('og:title" content="Big Push Energy"', () => `og:title" content="${title}"`);
        res.writeHead(200, { ...SAFE, "content-type": TYPES[".html"], "cache-control": "no-cache", "content-length": Buffer.byteLength(page) }); return res.end(req.method === "HEAD" ? undefined : page);
      }
      return await file(req, res, full, p === "/" ? "no-cache" : "public, max-age=300");
    } catch (e) {
      if (!(e instanceof URIError)) console.error("request failed:", e.message);
      if (!res.headersSent) json(res, 500, { error: "Technical difficulties. Please stand by." }); else res.destroy();
    }
  });
}

if (import.meta.main ?? process.argv[1]?.endsWith("server.js")) {
  const studio = new Studio(); await studio.open();
  const env = (k, d) => (process.env[k] ? +process.env[k] : d);
  const limits = new Limits({ everyoneDay: env("BPE_PITCHES_A_DAY", 10), total: env("BPE_PITCHES_TOTAL", Infinity), file: path.join(studio.data, "limits.json") });
  // The money guard is only for a machine that costs money: set BPE_SPEND_CAP (dollars) to switch it on.
  if (process.env.BPE_SPEND_CAP) studio.meter = new Meter({ file: path.join(studio.data, "meter.json"), before: env("BPE_SPENT_BEFORE", 0), visitorCap: env("BPE_SPEND_CAP"), modelCap: env("BPE_SPEND_CAP") + 0.12 }).start();
  const app = createApp({ studio, limits }); app.requestTimeout = 20_000;
  app.listen(+(process.env.PORT || 8080), process.env.HOST || "0.0.0.0", () => console.log("THE PUSH CHANNEL is on air, port", app.address().port));
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, async () => { await studio.close(); process.exit(0); });
}
