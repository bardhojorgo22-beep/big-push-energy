// Payment code gets a second look; words that only sound like money don't.
import test from "node:test"; import assert from "node:assert/strict"; import { run } from "./helpers.js";
const risk = (path, n = 1) => run([[path, "-  if (a) go();\n" + "+  if (a === b) go(a);\n".repeat(n).trimEnd()]]).facts.risks.find((r) => r.id === "money-touched");
test("payment code is noted, and a bigger change to it is worth a look", () => {
  for (const p of ["src/billing/plan.js", "lib/PaymentService.ts", "app/refunds.py", "server/chargeCard.handler.ts"]) { assert.equal(risk(p)?.level, "low", p); assert.equal(risk(p, 40)?.level, "medium", p); }
});
test("look-alikes and tests of payments stay quiet", () => {
  for (const p of ["src/recharge.js", "git/checkout.go", "src/striped-row.js", "src/chargeBattery.js", "test/payment.test.js", "docs/billing.md"]) assert.equal(risk(p, 40), undefined, p);
});
