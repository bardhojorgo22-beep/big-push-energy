// Builds small invented diffs for tests. Lines start with '+', '-' or ' '.
import { fromPatch } from '../src/diff.js';
import { analyze } from '../src/analyze.js';

export function patchOf(files, title = 'Change things') {
  let s = `From ${'a1b2c3d4'.repeat(5)} Mon Sep 17 00:00:00 2001\nFrom: Test Person <t@example.com>\nDate: Tue, 29 Dec 2026 10:00:00 +0000\nSubject: [PATCH] ${title}\n\n---\n`;
  for (const [path, body, status] of files) {
    const lines = body.replace(/^\n/, '').replace(/\n$/, '').split('\n');
    const old = lines.filter((l) => l[0] !== '+').length;
    const now = lines.filter((l) => l[0] !== '-').length;
    s += `diff --git a/${path} b/${path}\n`;
    if (status === 'added') s += 'new file mode 100644\n--- /dev/null\n';
    else s += `${status === 'removed' ? 'deleted file mode 100644\n' : ''}--- a/${path}\n`;
    s += status === 'removed' ? '+++ /dev/null\n' : `+++ b/${path}\n`;
    s += `@@ -${status === 'added' ? 0 : 1},${old} +${status === 'removed' ? 0 : 1},${now} @@\n${lines.join('\n')}\n`;
  }
  return s;
}
export const run = (files, title) => analyze(fromPatch(patchOf(files, title), { repo: 'acme/shop' }));
export const ids = (files) => run(files).facts.risks.map((r) => r.id);
export const says = (files, title) => run(files, title).facts.changes;

// Fake credentials with real shapes, joined here so the repository never holds one.
const mix = 'q7Zt2LmX9vBn4KcR8wYp3HsD6fGj5TaE1uQoViNbMlPkWxSrCyAzUeIdFhOg0J';
export const fake = {
  github: ['gh', 'p_', mix.slice(0, 36)].join(''),
  aws: ['AK', 'IA', 'Q7ZT2LMX9VBN4KCR'].join(''),
  stripe: ['sk', '_li', 've_', mix.slice(3, 33)].join(''),
  slack: ['xo', 'xb-', '7301846295-', '8462957301-', mix.slice(5, 29)].join(''),
  google: ['AI', 'za', mix.slice(2, 37)].join(''),
  password: mix.slice(8, 24),
  random: mix.slice(10, 42),
};
export const pem = ['-----BEGIN ', 'PRIVATE', ' KEY-----'].join('');
export const pemBody = (mix + mix.split('').reverse().join('')).slice(0, 64);
