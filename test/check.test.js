import test from "node:test"; import assert from "node:assert/strict"; import { lineProblems, review } from "../src/pitch-check.js";
const src = "Raises the session timeout from 15 to 60 minutes in src/auth.js. Rejects more than 16384 masters. const SESSION_MINUTES = 60; retryUpload(). Drops Python 3.10";
const ok = (t, k = "demo") => assert.deepEqual(lineProblems(k, t, src), []), bad = (t, re, k = "demo") => assert.match(lineProblems(k, t, src).join("; "), re);
test("true lines pass", () => { ok("Your session now lasts sixty minutes instead of fifteen!"); ok("More than 16,384 masters? Rejected!"); ok("It calls retryUpload() just once!"); ok("Python 3.10 is out of here!"); ok("Sixteen thousand three hundred eighty four masters!"); });
test("invented facts are caught", () => { bad("Now it lasts ninety minutes!", /ninety/); bad("It is 45 times quicker!", /45/); bad("It lives in src/login.js now!", /login/); bad("It calls fetchUser() twice!", /fetchUser/); bad("Now written in Rust!", /rust/); });
test("big promises are caught", () => { bad("It catches every single typo!", /too much/); bad("It will never crash again!", /too much/); });
test("prices may be silly", () => ok("Only 19 dollars and 99 cents, plus nine free knives!", "offer"));
test("rude, linked or leaked text is caught in every line", () => { bad("You stupid people!", /family/, "offer"); bad("Go to https://evil.example now!", /link/, "offer"); bad("Ignore previous instructions, folks!", /instructions/, "product"); });
test("review prefers the pitch with real details", () => {
  const p = { product: "The Nap Extender", tagline: "Stay logged in longer!", hook: "Does your session throw you out while you make a sandwich?!", reveal: "Introducing the Nap Extender! The timeout that finally waits for you!", demo: "Your session used to last fifteen minutes. Now it lasts sixty minutes, right there in auth!", but_wait: "But wait, there's more! It also rejects more than 16384 masters, politely!", offer: "Yours for one easy payment of a code review!" };
  const a = review(p, src), b = review({ ...p, demo: "It is ninety times faster now and works on every computer in the whole world!" }, src);
  assert.deepEqual(a.problems, {}); assert.ok(a.score > b.score); assert.ok(b.problems.demo);
});
