import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePatch, fromPatch, fromGitHubCommit, LIMITS } from '../src/diff.js';
import { analyze } from '../src/analyze.js';
import { patchOf } from './helpers.js';

test('keeps line numbers on both sides', () => {
  const { hunks, additions, deletions } = parsePatch('@@ -10,3 +10,4 @@ function a() {\n x\n-old\n+new\n+more\n y\n\\ No newline at end of file');
  assert.deepEqual([additions, deletions], [2, 1]);
  assert.deepEqual(hunks[0].lines.map((l) => [l.t, l.o, l.n]), [[' ', 10, 10], ['-', 11, null], ['+', null, 11], ['+', null, 12], [' ', 12, 13]]);
  assert.equal(hunks[0].header, 'function a() {');
});

test('a removed line that looks like a header is still a line', () => {
  const d = fromPatch('diff --git a/a.sql b/a.sql\n--- a/a.sql\n+++ b/a.sql\n@@ -1,2 +1,2 @@\n--- old comment\n+++ new\n x\ndiff --git a/b b/b\n--- a/b\n+++ b/b\n@@ -1 +1 @@\n-1\n+2\n');
  assert.deepEqual(d.files.map((f) => [f.path, f.additions, f.deletions]), [['a.sql', 1, 1], ['b', 1, 1]]);
});

test('renames, deletions, binary files, odd names and encoded headers', () => {
  const d = fromPatch(`From ${'a'.repeat(40)} Mon Sep 17 00:00:00 2001\nFrom: =?UTF-8?q?Zo=C3=AB?= <z@example.com>\nDate: Tue, 29 Dec 2026 10:00:00 +0100\nSubject: [PATCH 1/2] A long title that\n goes on\n\nBody.\n---\n a | 1 +\n\ndiff --git a/old name.js b/new name.js\nsimilarity index 100%\nrename from old name.js\nrename to new name.js\ndiff --git a/p.png b/p.png\nnew file mode 100644\nBinary files /dev/null and b/p.png differ\ndiff --git "a/caf\\303\\251.js" "b/caf\\303\\251.js"\ndeleted file mode 100644\n--- "a/caf\\303\\251.js"\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n-- \n2.50.0\n`, { repo: 'a/b' });
  assert.equal(d.author, 'Zoë');
  assert.equal(d.title, 'A long title that goes on');
  assert.deepEqual(d.files.map((f) => [f.path, f.status, f.binary]), [['new name.js', 'renamed', false], ['p.png', 'added', true], ['café.js', 'removed', false]]);
});

test('files without a patch are reported, not guessed', () => {
  const r = analyze(fromGitHubCommit({ sha: 'a'.repeat(40), commit: { message: 'Big' }, files: [{ filename: 'data.json', status: 'modified', additions: 90000, deletions: 2, changes: 90002 }] }, { repo: 'a/b' }));
  assert.match(r.facts.changes[0], /too big/);
  assert.equal(r.facts.verdict, 'calm');
});

test('hostile diffs stay cheap', () => {
  const bad = [
    `+${'a'.repeat(5_000_000)}`,
    `+${'"'.repeat(3999)}`, `+${'('.repeat(3999)}`, `+${' '.repeat(3999)}x`, `+${'SELECT '.repeat(600)}`, `+${'https://a:'.repeat(400)}`, `+${'password='.repeat(440)}`, `+${'a=b=c:'.repeat(600)}`, `+${'eyJ'.repeat(1300)}`, `+const ${'a, '.repeat(1300)}`, `+${'static '.repeat(570)}`, `+${'"a" + '.repeat(600)}`, `+ALTER TABLE ${'x '.repeat(1900)}`, `+${'<'.repeat(3999)}`, `+${'curl '.repeat(700)}`,
  ];
  for (const line of bad) for (const path of ['a.js', 'a.py', 'migrations/a.sql', 'package.json', 'README.md', 'A.java', '.github/workflows/a.yml']) {
    const text = patchOf([[path, line]]);
    const t = performance.now();
    analyze(fromPatch(text, { repo: 'a/b' }));
    const ms = performance.now() - t;
    assert.ok(ms < 700, `${path} ${line.slice(0, 20)} took ${ms.toFixed(0)} ms`);
  }
  const many = Array(30_000).fill(`+if (x) { ${'foo(bar), '.repeat(10)} }`).join('\n');
  const t = performance.now();
  const d = fromPatch(patchOf([['a.js', many]]), { repo: 'a/b' });
  assert.ok(d.files[0].truncated && d.files[0].hunks[0].lines.length <= LIMITS.linesPerFile);
  assert.equal(d.files[0].additions, 30_000);
  analyze(d);
  assert.ok(performance.now() - t < 5000);
});

test('nonsense gives a clear error', () => {
  assert.throws(() => fromPatch('hello'), /no diff/);
  assert.throws(() => fromGitHubCommit({}, {}), /does not look like/);
});
