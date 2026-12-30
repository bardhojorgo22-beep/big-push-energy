// Mistakes found while rereading the night's work, each with the input that showed it.
import test from "node:test"; import assert from "node:assert/strict"; import { run, says } from "./helpers.js"; import { writePitch } from "../src/pitch.js";
const risks = (...files) => run(files).facts.risks;
test("a longer token and fewer login attempts are two findings, not one false sentence", () => {
  const t = risks(["src/auth.js", "-  expiresIn: '15m',\n+  expiresIn: '30d',\n x();\n-const MAX_LOGIN_ATTEMPTS = 10;\n+const MAX_LOGIN_ATTEMPTS = 3;"]).map((r) => r.title);
  assert.ok(t.some((x) => /last longer: 15m to 30d$/.test(x)), t.join(" | ")); assert.ok(t.some((x) => /attempts from 10 to 3$/.test(x) && !/longer/.test(x)), t.join(" | "));
});
test("900 milliseconds is not 900 minutes", () => {
  const longer = (a, b) => risks(["src/session.js", `-  maxAge: '${a}',\n+  maxAge: '${b}',`]).find((r) => /last longer/.test(r.title))?.title;
  assert.equal(longer("1h", "900ms"), undefined); assert.match(longer("5000ms", "10m"), /5000ms to 10m/); assert.match(longer("10 mins", "2 hours"), /10m to 2h/);
});
test("one CORS setting is one place", () => assert.deepEqual(risks(["settings.py", "+CORS_ALLOW_ALL_ORIGINS = True"]).map((r) => r.title), ["Any website may now call this from a browser"]));
test("a huge deletion doesn't use up the time for the files after it", () => {
  const gone = Array.from({ length: 3000 }, (_, i) => `-  value ${i} is here, some more text`).join("\n"), t0 = Date.now();
  const r = risks(["src/data.js", `${gone}\n x();`], ["src/net.js", "+  fetchIt({ rejectUnauthorized: false });"]);
  assert.ok(r.some((x) => x.file === "src/net.js"), r.map((x) => x.id).join()); assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
});
test("translations that are deleted or new are not called updated", () => {
  const all = (l, status) => says(["sv", "nl", "da"].map((x) => [`locales/${x}.json`, l, status]))[0];
  assert.match(all('-  "a": "x"', "removed"), /^Removes the translations for 3/); assert.match(all('+  "a": "x"', "added"), /^Adds translations for 3/); assert.match(all('-  "a": "x"\n+  "a": "y"'), /^Updates the translations for 3/);
});
test("a fact without a name in it is not told twice either", async () => {
  const facts = { filesChanged: 3, additions: 40, deletions: 9, verdict: "calm", risks: [], files: [{ path: "a.js", kind: "code" }], changes: ["Deletes 4 files (33 lines)", "Adds function #retry() in studio.js"] };
  const said = { before: "x", after: "y", product: "The Second Chancer", tagline: "Try, try again!", hook: "Did your joke fall flat?!", reveal: "Meet the Second Chancer! It gives a joke another go!", demo: "It is 77 times quicker!", but_wait: "But wait, there's more! It is 45 times quicker!", offer: "Yours for four easy payments of one warm hug!" };
  const askModel = async (_, schema) => schema.properties.hook.type === "object" ? Object.fromEntries(Object.keys(schema.properties).map((k) => [k, { claim: "c", verdict: "true" }])) : said;
  const { lines } = await writePitch({ commit: { repo: "o/r", sha: "a".repeat(40), title: "t" }, facts, forModel: "Adds function #retry() in studio.js" }, { askModel });
  assert.match(lines[2].text, /deletes 4 files/i); assert.match(lines[3].text, /retry/); assert.doesNotMatch(lines[3].text, /deletes 4 files/i);
});
test("two lifetimes in one block are each compared with their own old value", () => {
  const longer = (l) => risks(["src/token.js", l]).find((r) => /last longer/.test(r.title))?.title, a = (v) => `  access: sign(u, { expiresIn: '${v}' }),`, b = (v) => `  refresh: sign(r, { expiresIn: '${v}' }),`;
  assert.match(longer(`-${a("15m")}\n-${b("7d")}\n+${a("10m")}\n+${b("30d")}`) ?? "nothing", /longer: 7d to 30d$/);
  assert.equal(longer(`-${a("15m")}\n-${b("7d")}\n+${b("7d")}\n+${a("15m")}`), undefined);
});
test("a policy that refuses everyone doesn't let everyone in", () => {
  const says = (effect) => risks(["policy.json", `+    {\n+      "Sid": "TlsOnly",\n+      "Effect": "${effect}",\n+      "Principal": "*",\n+      "Action": "s3:*",\n+      "Condition": { "Bool": { "aws:SecureTransport": "false" } }\n+    }`]).some((r) => /names everyone/.test(r.title));
  assert.equal(says("Deny"), false); assert.equal(says("Allow"), true);
});
