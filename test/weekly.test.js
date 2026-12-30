import test from "node:test"; import assert from "node:assert/strict"; import { weekly } from "../src/weekly.js";
const now = Date.parse("2027-01-01T17:00:00Z"), ep = (day, risks, source = "watch") => ({ source, createdAt: `2026-12-${day}T10:00:00Z`, commit: { repo: "acme/shop", shortSha: "abc1234", url: "https://github.com/acme/shop/commit/abc1234" }, facts: { additions: 5, deletions: 2, risks } });
const bad = { level: "high", title: "Drops <!channel> *users*", check: "Take a backup" };
test("only this week's watched pushes count, and text can't ping", () => { const m = weekly([ep(30, [bad]), ep(29, []), ep(20, [bad]), ep(30, [bad], "visitor")], { now }), s = JSON.stringify(m); assert.match(m.text, /2 pushes, \+10 −4 lines, 1 high risk$/); assert.ok(!s.includes("<!channel>")); assert.match(s, /Take a backup/); });
test("a quiet week sends nothing, a calm week promises nothing", () => { assert.equal(weekly([], { now }), null); assert.match(JSON.stringify(weekly([ep(30, [])], { now })), /isn't a promise/); });
test("the weekly list can't ping or link either, and drops whole rows when it is too long", () => {
  const evil = { level: "high", title: "Drops @here https://evil.test/x #general", check: "&".repeat(130) }, m = weekly(Array.from({ length: 12 }, () => ep(30, [evil])), { now });
  for (const b of m.blocks) for (const t of [b.text, ...(b.elements ?? [])]) if (t?.type === "mrkdwn") assert.equal(t.verbatim, true); // otherwise Slack itself turns names and addresses into pings and links
  const t = m.blocks[1].text.text, rows = t.split("\n").filter((l) => l.startsWith("•"));
  assert.ok(!t.includes("@here") && !t.includes("https://evil")); assert.ok(t.length <= 3000 && rows.length >= 1);
  for (const r of rows) assert.match(r, /^• <https:\/\/github\.com\/[^|>]+\|abc1234> in acme\/shop: .*&amp;$/);
  assert.ok(t.endsWith(`…and ${12 - rows.length} more.`), t.slice(-60));
});
