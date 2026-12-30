// The no-server copy must also work in a subfolder, such as GitHub Pages.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process";
test("the copy is complete and has no path from the root", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "reruns-")); execFileSync(process.execPath, ["scripts/reruns.mjs", d]); const read = (f) => fs.readFileSync(path.join(d, f), "utf8");
  const { samples } = JSON.parse(read("api/state")); assert.ok(samples.length >= 5);
  for (const { id } of samples) { const url = JSON.parse(read(`api/episodes/${id}`)).audio.url; assert.match(url, /^\.\//); assert.ok(fs.statSync(path.join(d, url)).size > 1000); }
  for (const f of ["index.html", "js/main.js", "hype/hype.json"]) assert.doesNotMatch(read(f), /["`]\/(?:api|audio|js|hype|style|favicon|og|\?)/, f);
  fs.rmSync(d, { recursive: true });
});
