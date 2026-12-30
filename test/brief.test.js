// Buck only hears about what the program does, not about the examples in its tests.
import test from "node:test"; import assert from "node:assert/strict"; import { run } from "./helpers.js";
const T = ["test/rules.test.js", '+  ["token", "expiresIn: 900 days"],'], D = ["DEVLOG.md", "+It found one in app.py after 77 minutes."];
test("examples in tests and docs stay out of the brief when real code changed", () => {
  const { forModel } = run([["src/rules.js", "+export function watch(rule) {\n+  return rule.level;\n+}"], T, D]);
  assert.match(forModel, /watch/); assert.doesNotMatch(forModel, /900 days|77 minutes/);
});
test("a commit of only tests shows them, marked as examples", () => assert.match(run([T]).forModel, /made-up examples[^]*900 days/));
