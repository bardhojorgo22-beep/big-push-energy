import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommitUrl, readPublicCommit, readPush, latestCommits } from '../src/github.js';
import { forgetConnectors } from '../src/connectors.js';
import { startFakeGateway } from './fake-gateway.js';
import { patchOf } from './helpers.js';

const sha = (c) => c.repeat(40);
const commit = (id, title, patch = '@@ -1 +1 @@\n-const a = 1;\n+const a = 2;') => ({ sha: id, parents: [{}], commit: { message: `${title}\n\nBecause.`, author: { name: 'Ana', date: '2026-12-29T10:00:00Z' } }, stats: { additions: 1, deletions: 1 }, files: [{ filename: 'src/a.js', status: 'modified', additions: 1, deletions: 1, changes: 2, patch }] });

test('accepts only links to one GitHub commit', () => {
  const s = sha('a');
  for (const u of [`https://github.com/o/r/commit/${s}`, `https://github.com/o/r/commit/abc1234`, `github.com/o/r/commit/${s}`, `https://www.github.com/o/r/pull/12/commits/${s}`, `https://github.com/o/r/pull/12/changes/${s}`, `https://github.com/o/r/commit/${s}?diff=split#L1`, `https://github.com/o/r/commit/${s}.patch`]) {
    const p = parseCommitUrl(u);
    assert.equal(p.owner, 'o'); assert.equal(p.repo, 'r'); assert.match(p.sha, /^[0-9a-f]+$/);
  }
  for (const u of ['', null, 'hello', `http://github.com/o/r/commit/${s}`, `https://github.com.evil.test/o/r/commit/${s}`, `https://github.com@evil.test/o/r/commit/${s}`, `https://user:x@github.com/o/r/commit/${s}`, `https://github.com:444/o/r/commit/${s}`, `https://api.github.com/repos/o/r/commits/${s}`, 'https://github.com/o/r/commit/main', 'https://github.com/o/r/pull/3', 'https://github.com/o/r', `https://github.com/o/../commit/${s}`, `https://github.com/o/%2e%2e/commit/${s}`, `https://github.com/o/r/commit/${s}/../../x`, 'file:///etc/passwd', `https://github.com/o/r\\@evil/commit/${s}`, `https://github.com/o/r/commit/${s} x`]) {
    assert.throws(() => parseCommitUrl(u), (e) => e.friendly === true && e.message.length < 160, String(u));
  }
});

const reply = (status, body, headers = {}) => new Response(status === 304 ? null : body, { status, headers });
test('visitors: API first, patch page when the API is out of calls, never the connector', async () => {
  const s = sha('b');
  const url = `https://github.com/o/r/commit/${s}`;
  const asked = [];
  const via = (map) => async (u, o) => { asked.push(u); assert.equal(o.headers.authorization, undefined); return map(u); };
  const a = await readPublicCommit(url, { doFetch: via(() => reply(200, JSON.stringify(commit(s, 'One')))) });
  assert.equal(a.title, 'One');
  const patch = patchOf([['src/a.js', '-const a = 1;\n+const a = 2;']], 'From the patch');
  const b = await readPublicCommit(url, { doFetch: via((u) => (u.startsWith('https://api.') ? reply(403, '{}') : reply(200, patch, { 'content-type': 'text/plain; charset=utf-8' }))) });
  assert.equal(b.title, 'From the patch');
  assert.ok(asked.every((u) => /^https:\/\/(api\.)?github\.com\//.test(u)));
  await assert.rejects(readPublicCommit(url, { doFetch: via(() => reply(404, '{}')) }), (e) => e.friendly && /no public commit/.test(e.message));
  await assert.rejects(readPublicCommit(url, { doFetch: via(() => reply(302, '', { location: 'http://169.254.169.254/x' })) }), (e) => e.friendly);
  assert.ok(!asked.some((u) => u.includes('169.254')));
  await assert.rejects(readPublicCommit(url, { doFetch: via((u) => (u.startsWith('https://api.') ? reply(403, '{}') : reply(200, 'x'.repeat(7_000_000), { 'content-type': 'text/plain' }))) }), (e) => e.friendly && /too big/.test(e.message));
  await assert.rejects(readPublicCommit(url, { doFetch: async () => { throw new TypeError('fetch failed'); } }), (e) => e.friendly);
});

test('owner: one commit, several commits, new branch, forced push, and only listed repositories', async () => {
  const gw = await startFakeGateway({ commits: { 'acme/shop': [commit(sha('3'), 'Three'), commit(sha('2'), 'Two'), commit(sha('1'), 'One')], 'acme/secret': [commit(sha('9'), 'Hidden')] } });
  const o = { gateway: gw.url, allow: 'acme/shop' };
  forgetConnectors();
  try {
    assert.deepEqual((await latestCommits('acme/shop', 'main', o)).map((c) => c.title), ['Three', 'Two', 'One']);
    const many = await readPush({ repo: 'acme/shop', before: sha('1'), after: sha('3'), branch: 'main' }, o);
    assert.equal(many.count, 2); assert.equal(many.title, 'Three'); assert.equal(many.branch, 'main'); assert.match(many.url, /compare/);
    assert.equal((await readPush({ repo: 'acme/shop', before: sha('2'), after: sha('3') }, o)).count, 1);
    assert.equal((await readPush({ repo: 'acme/shop', before: sha('0'), after: sha('2') }, o)).title, 'Two');
    assert.equal((await readPush({ repo: 'acme/shop', before: sha('7'), after: sha('2') }, o)).title, 'Two');
    await assert.rejects(readPush({ repo: 'acme/shop', before: sha('2'), after: sha('0') }, o), /no new commit/);
    const n = gw.seen.length;
    await assert.rejects(readPush({ repo: 'acme/secret', before: null, after: sha('9') }, o), /watch list/);
    await assert.rejects(latestCommits('acme/shop/../secret', 'main', o), /watch list/);
    assert.equal(gw.seen.length, n);
  } finally { await gw.close(); }
});
