// How a line is prepared for the voice. These check the text only: nobody can hear a test.
import test from "node:test";
import assert from "node:assert/strict";
import { spoken } from "../src/voice.js";

test("a price stays whole, so the voice says dollars and cents", () => {
  // "$1,182 point 42" came out as "1182 dollars point 42"
  assert.equal(spoken("It cost $1,182.42 last month!"), "It cost $1,182.42 last month!");
  assert.equal(spoken("Only $0.45."), "Only $0.45.");
  // everything else with a point is still said with one
  assert.equal(spoken("from 0.45 to v4.20.0"), "from 0 point 45 to v4 point 20 point 0");
  assert.equal(spoken("$1.2M and $0.002"), "$1 point 2M and $0 point 002");
});

test("C# is not said as C", () => {
  assert.equal(spoken("Rewrites the C# client, not the F# one"), "Rewrites the C sharp client, not the F sharp one");
  assert.equal(spoken("Fixes #123 in Cart#total and C++"), "Fixes 123 in Cart total and C++");
});

test("a date is said as a date, not as a range", () => {
  // the voice turns 12-30 into "12 to 30"
  assert.equal(spoken("Expires 2026-12-30!"), "Expires December 30, 2026!");
  assert.equal(spoken("api-version 2024-06-01"), "api version June 1, 2024");
  assert.equal(spoken("lines 10-20, part 2026-13-45, 2026-12-30-7"), "lines 10-20, part 2026-13-45, 2026-12-30-7");
});

test("the acting voice is told what to shout, but never his own name", () => {
  assert.equal(spoken("It lasts SIXTY minutes, and the API is OLD!", true), "It lasts SIXTY minutes, and the API is OLD!");
  assert.equal(spoken("It lasts SIXTY minutes, and the API is OLD!"), "It lasts sixty minutes, and the API is old!");
  assert.equal(spoken("BUCK sells it for TEN BUCKS!", true), "Buck sells it for TEN Bucks!");
});
