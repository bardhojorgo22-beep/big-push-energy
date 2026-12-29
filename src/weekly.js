// Friday's clearance sale: one calm Slack message about the week's pushes, with the risky ones on top.
import fs from "node:fs/promises"; import path from "node:path";
import { connectorUrl } from "./connectors.js"; import { clean } from "./redact.js";

const esc = (s, n) => clean(String(s ?? ""), n).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[*_~`|]/g, " ");
const safe = (u) => (/^https:\/\/github\.com\/[\w./-]+$/.test(u ?? "") ? u : "https://github.com");

export function weekly(episodes, { now = Date.now(), days = 7 } = {}) {
  const week = episodes.filter((e) => e.source === "watch" && Date.parse(e.createdAt) > now - days * 864e5);
  if (!week.length) return null; // no pushes, no message
  const risky = week.flatMap((e) => e.facts.risks.filter((r) => r.level === "high").map((r) => ({ r, c: e.commit }))), n = (x, w) => `${x} ${w}${x === 1 ? "" : w.endsWith("sh") ? "es" : "s"}`;
  const sum = (k) => week.reduce((s, e) => s + e.facts[k], 0), head = `This week: ${n(week.length, "push")}, +${sum("additions")} −${sum("deletions")} lines, ${risky.length ? n(risky.length, "high risk") : "nothing high risk"}`;
  const rows = risky.slice(0, 8).map(({ r, c }) => `• <${safe(c.url)}|${esc(c.shortSha, 12)}> in ${esc(c.repo, 80)}: ${esc(r.title, 140)}. ${esc(r.check, 140)}`);
  if (risky.length > 8) rows.push(`…and ${risky.length - 8} more.`);
  const text = rows.length ? `*Worth a second look before the weekend*\n${rows.join("\n")}` : "No high risks were flagged. The rules read patterns, not meaning, so this isn't a promise.";
  return { text: head, unfurl_links: false, blocks: [{ type: "header", text: { type: "plain_text", text: head.slice(0, 150) } }, { type: "section", text: { type: "mrkdwn", text: text.slice(0, 2900) } },
    { type: "context", elements: [{ type: "mrkdwn", text: "Buck wanted to call this the Weekly Clearance Sale. We said no. He did it anyway." }] }] };
}

if (process.argv[1]?.endsWith("weekly.js")) {
  const data = process.env.BPE_DATA || "data", config = JSON.parse(await fs.readFile(path.join(data, "config.json"), "utf8")), dir = path.join(data, "episodes");
  const eps = await Promise.all((await fs.readdir(dir)).map(async (f) => JSON.parse(await fs.readFile(path.join(dir, f), "utf8")))), msg = weekly(eps);
  if (!msg || !config.slackChannel) console.log("Nothing to send."); else {
    const res = await fetch(`${await connectorUrl("slack")}/chat.postMessage`, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ channel: config.slackChannel, ...msg }) }), j = await res.json().catch(() => ({}));
    if (!j.ok) { console.error(`Slack said no (${j.error ?? res.status}).`); process.exitCode = 1; } else console.log("Sent.");
  }
}
