import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { receiptRows } from "../public/js/receipt.js";
test("the receipt carries the real numbers and every real warning", () => {
  for (const id of ["login", "typo", "cleanup"]) {
    const ep = JSON.parse(fs.readFileSync(`samples/${id}.json`, "utf8")), rows = receiptRows(ep), text = rows.map((r) => r.join(" ")).join("\n");
    assert.ok(text.includes(ep.pitch.product)); assert.ok(text.includes(`+${ep.facts.additions}`)); assert.equal(rows.filter((r) => r[2] === "warn").length, Math.min(ep.facts.risks.length, 6)); for (const r of ep.facts.risks.slice(0, 5)) assert.ok(text.includes(r.title), r.title);
  }
});
test("a broken or huge commit still gets a receipt", () => {
  assert.equal(receiptRows({}).at(-1)[0], "TOTAL");
  const rows = receiptRows({ facts: { risks: Array.from({ length: 40 }, (_, i) => ({ title: `r${i}\u202e` })) }, pitch: { product: "x".repeat(900) } });
  assert.ok(rows.length < 16); assert.ok(rows.every((r) => r[0].length < 140 && !r[0].includes("\u202e"))); assert.match(rows.at(-2)[0], /35 more/);
});
