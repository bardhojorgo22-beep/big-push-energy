// Eight whole commits, five real ones (author emails removed) and three invented; see manifest.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromPatch } from '../src/diff.js';
import { analyze } from '../src/analyze.js';

const read = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
for (const x of JSON.parse(read('manifest.json'))) test(`${x.real ? 'real' : 'invented'}: ${x.file}`, () => {
  const { commit, facts, forModel, anchors } = analyze(fromPatch(read(x.file), { repo: x.repo }));
  assert.equal(facts.verdict, x.verdict);
  assert.ok(facts.changes[0].startsWith(x.first), facts.changes[0]);
  assert.deepEqual(facts.risks.map((r) => r.id).sort(), [...(x.risks || [])].sort());
  assert.match(commit.sha, /^[0-9a-f]{40}$/);
  assert.ok(forModel.length > 100 && forModel.length <= 3000 && anchors.length > 3);
  assert.ok(facts.files.every((f) => f.path && f.kind && f.status));
});
