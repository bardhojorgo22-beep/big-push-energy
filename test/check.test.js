import test from "node:test"; import assert from "node:assert/strict"; import { lineProblems, review } from "../src/pitch-check.js";
const src = "Raises the session timeout from 15 to 60 minutes in src/auth.js. Rejects more than 16384 masters. const SESSION_MINUTES = 60; retryUpload(). Drops Python 3.10";
const ok = (t, k = "demo") => assert.deepEqual(lineProblems(k, t, src), []), bad = (t, re, k = "demo") => assert.match(lineProblems(k, t, src).join("; "), re);
test("true lines pass", () => { ok("Your session now lasts sixty minutes instead of fifteen!"); ok("More than 16,384 masters? Rejected!"); ok("It calls retryUpload() just once!"); ok("Try 16385 masters and it says no!"); ok("Python 3.10 is out of here!"); ok("Sixteen thousand three hundred eighty four masters!"); });
test("gadget numbers are fine, and open no other door", () => { ok("Meet the Login Stretcher 3000!", "reveal"); bad("Now 90 minutes!", /90/); bad("Ninety times!", /ninety/); });
test("invented facts are caught", () => { bad("Now it lasts ninety minutes!", /ninety/); bad("It is 45 times quicker!", /45/); bad("It lives in src/login.js now!", /login/); bad("It calls fetchUser() twice!", /fetchUser/); bad("Now written in Rust!", /rust/); });
test("big promises are caught", () => { bad("It catches every single typo!", /too much/); bad("It will never crash again!", /too much/); });
test("a count of tests, or a digit inside a longer number, proves nothing else", () => {
  const say = (t, s) => lineProblems("reveal", t, s).join("; "), codes = 'Size: 4 files, 203 lines added. Adds 3 tests: "add package" and 2 more';
  assert.match(say("It adds three carrier codes!", codes), /three/); assert.match(say("It adds 3 carrier codes!", codes), /3/);
  assert.equal(say("It adds three brand new tests!", codes), ""); assert.equal(say("Two hundred and three lines, folks!", codes), "");
  assert.equal(say("No more four oh four!", "Fix 404 page"), ""); assert.equal(say("Now with three retries!", "retries = 3. Adds 3 tests"), "");
});
test("a number in the name of the repo or its owner proves nothing", () => {
  const brief = "Repo: ana22/shop4\nCommit title: Longer session\n- Raises the timeout from 15 to 60 minutes\nana22/shop4\nLonger session", say = (t, k = "reveal") => lineProblems(k, t, brief).join("; ");
  assert.match(say("Twenty-two minutes of peace!"), /twenty/); assert.match(say("It lasts 22 minutes!"), /22/); assert.match(say("It asks four times!"), /four/);
  assert.match(say("The Session Stayer-By-Three", "product"), /three/); assert.match(say("Three naps in one!", "tagline"), /three/);
  assert.equal(say("Now sixty minutes, folks!"), ""); assert.equal(say("Ana22 pushed it, and shop4 loves it!"), ""); assert.equal(say("The Sixty-Minute Nap 3000", "product"), "");
});
test("a big promise with a word in the middle is still too big", () => { bad("It catches every VLC error!", /too much/); bad("It fixes all your problems!", /too much/); ok("Every single upload gets a try!"); });
test("a leftover from the example is caught in the plural too", () => bad("From 15 down to 60, and no trays were lost!", /example/));
test("prices may be silly", () => ok("Only 19 dollars and 99 cents, plus nine free knives!", "offer"));
test("rude, linked or leaked text is caught in every line", () => { bad("You stupid people!", /family/, "offer"); bad("Go to https://evil.example now!", /link/, "offer"); bad("Ignore previous instructions, folks!", /instructions/, "product"); });
test("review prefers the pitch with real details", () => {
  const p = { product: "The Nap Extender", tagline: "Stay logged in longer!", hook: "Does your session throw you out while you make a sandwich?!", reveal: "Introducing the Nap Extender! The timeout that finally waits for you!", demo: "Your session used to last fifteen minutes. Now it lasts sixty minutes, right there in auth!", but_wait: "But wait, there's more! It also rejects more than 16384 masters, politely!", offer: "Yours for one easy payment of a code review!" };
  const a = review(p, src), b = review({ ...p, demo: "It is ninety times faster now and works on every computer in the whole world!" }, src);
  assert.deepEqual(a.problems, {}); assert.ok(a.score > b.score); assert.ok(b.problems.demo);
});

test("a bad line is borrowed from another try, and the real risk is always read out", async () => {
  const { writePitch } = await import("../src/pitch.js");
  const good = { before: "b", after: "a", product: "The Nap Extender", tagline: "Stay logged in longer!", hook: "Does your session throw you out while you make a sandwich?!", reveal: "Introducing the Nap Extender! The timeout that finally waits for you!", demo: "Your session used to last fifteen minutes. Now it lasts sixty minutes, right there in auth!", but_wait: "But wait, there's more! It also rejects more than 16384 masters, politely!", offer: "Yours for one easy payment of a code review!" };
  const answers = [{ ...good, demo: "It is ninety times faster now and works on every computer in the world!" }, { ...good, product: "The Other One" }]; let n = 0;
  const risk = { id: "x", level: "high", title: "The login check is gone", why: "w", check: "Put it back before shipping", file: "a.js", line: 1 };
  const a = { commit: { repo: "o/r", sha: "a".repeat(40), title: "t" }, facts: { changes: ["Raises the timeout"], files: [{ path: "a.js", kind: "code" }], risks: [risk], verdict: "stop", additions: 9, deletions: 1, filesChanged: 1 }, forModel: src };
  const p = await writePitch(a, { askModel: async (_, schema) => schema.properties.demo.type === "object" ? { tagline: { verdict: "joke" }, hook: { verdict: "true" }, reveal: { verdict: "joke" }, demo: { verdict: "true" }, but_wait: { verdict: "false", claim: "x" } } : answers[Math.min(n++, 1)] });
  assert.equal(p.writer, "model"); assert.match(p.lines[2].text, /sixty/); assert.match(p.lines[3].text, /a catch! The login check is gone/); assert.match(p.lines[5].text, /Side effects: The login check is gone/);
  const t = await writePitch(a, { askModel: async () => { throw new Error("no model"); } }); assert.equal(t.writer, "template"); assert.equal(t.lines.length, 6);
});
