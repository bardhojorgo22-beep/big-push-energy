// Unusual pushes through the whole path: doorbell, reading, rules, show, Slack payload. Only GitHub, Slack and the model are stand-ins.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { createApp } from '../src/server.js'; import { Studio } from '../src/studio.js'; import { writePitch } from '../src/pitch.js'; import { forgetConnectors } from '../src/connectors.js'; import * as github from '../src/github.js'; import { startFakeGateway } from './fake-gateway.js';

const sha = (n) => String(n).padStart(4, '0').repeat(10), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (filename, patch, more) => { const a = (patch?.match(/^\+/gm) ?? []).length, d = (patch?.match(/^-/gm) ?? []).length; return { filename, status: 'modified', additions: a, deletions: d, changes: a + d, ...(patch && { patch }), ...more }; };
const commit = (n, message, files, more) => ({ sha: sha(n), parents: [{}], commit: { message, author: { name: 'Ana', date: '2026-12-30T08:00:00Z' } }, author: { login: 'ana' }, files, ...more });
const cart = file('src/cart.js', '@@ -1 +1 @@\n-const maxItems = 10;\n+const maxItems = 20;'), drop = file('db/migrations/002_drop.sql', '@@ -0,0 +1 @@\n+DROP TABLE customers;', { status: 'added' });
const moved = (a, b) => file(b, null, { status: 'renamed', previous_filename: a });
const one = commit(1, 'One', [cart]), two = commit(2, 'Two', [cart]);
const compare = (status, from, list) => ({ status, total_commits: list.length, base_commit: from, commits: list.map(({ files, ...c }) => c), files: list.flatMap((c) => c.files) });

/** Rings the doorbell after every step, then a few times more: whatever was said, was said to Slack. */
async function air(start, steps, { slow = 0 } = {}) {
  const list = [...start], compares = {}, gw = await startFakeGateway({ commits: { 'acme/shop': list }, compares }), data = await fs.mkdtemp(path.join(os.tmpdir(), 'bpe-'));
  process.env.SPRITE_GATEWAY_URL = gw.url; forgetConnectors();
  const studio = new Studio({ data, samples: path.join(data, 'none'), config: { watch: [{ repo: 'acme/shop', branch: 'main' }], slackChannel: 'C1', tvUrl: 'https://tv.example' }, parts: { github: { ...github, isPublic: async () => true }, stayAwake() {}, restWriter: async () => {},
    writePitch: async (a) => { await wait(slow); return writePitch(a, { askModel: async () => { throw new Error('no model here'); } }); }, speak: async (l) => ({ lines: l.map((x) => ({ ...x, start: 0, end: 1 })), duration: 1, envelope: [0] }) } });
  const app = createApp({ studio }), ring = () => fetch(`http://127.0.0.1:${app.address().port}/hook`, { method: 'POST', body: '{}' }), settle = async () => { do await wait(25); while (studio.looking || studio.working); };
  try {
    await studio.open(); await new Promise((r) => app.listen(0, '127.0.0.1', r)); await settle(); assert.equal(gw.posted.length, 0, 'nothing is announced at first start');
    for (const s of steps) { Object.assign(compares, s.compares); list.splice(0, s.instead ? list.length : 0, ...(s.instead ?? [s.push])); await ring(); await wait(s.pause ?? 0); }
    await settle(); for (let i = 0; i < 3; i++) { await ring(); await settle(); }
    const shows = await Promise.all((await studio.state()).episodes.map((e) => studio.episode(e.id))), said = JSON.stringify([gw.posted, shows.map((e) => [e.commit.author, e.commit.title, e.facts, e.pitch])]);
    assert.doesNotMatch(said, /undefined|NaN|\bnull (?!,)|Invalid Date|\[object/); assert.equal(shows.length, gw.posted.length);
    return { told: gw.posted.map((m) => JSON.stringify(m)), shows: shows.reverse(), facts: shows[0]?.facts, commit: shows[0]?.commit };
  } finally { app.closeAllConnections(); app.close(); await gw.close(); await fs.rm(data, { recursive: true, force: true }); }
}

test('a forced push with several new commits: all of them are read, not only the last', async () => {
  const a = commit(3, 'Clean the database', [drop]), b = commit(4, 'Fix a typo', [cart]);
  const r = await air([two, one], [{ instead: [b, a, one], compares: { [`${sha(2)}...${sha(4)}`]: compare('diverged', two, [a, b]) } }]);
  assert.equal(r.told.length, 1); assert.equal(r.facts.verdict, 'stop'); assert.equal(r.commit.count, 2); assert.match(r.told[0], /Deletes the database table customers/);
  const amended = commit(5, 'Two, better', [cart]), s = await air([two, one], [{ instead: [amended, one], compares: { [`${sha(2)}...${sha(5)}`]: compare('diverged', two, [amended]) } }]);
  assert.equal(s.told.length, 1); assert.equal(s.commit.title, 'Two, better'); assert.equal(s.commit.count, 1);
});
test('a branch that is moved back brings nothing new: an old commit is not announced again, the next one is', async () => {
  const back = { instead: [one], compares: { [`${sha(2)}...${sha(1)}`]: compare('behind', two, []) }, pause: 60 };
  assert.equal((await air([two, one], [back])).told.length, 0);
  const r = await air([two, one], [back, { push: commit(3, 'Three', [cart]) }]); assert.equal(r.told.length, 1); assert.equal(r.commit.title, 'Three'); assert.equal(r.commit.count, 1);
});
test('the first commit in an empty repository is announced', async () => {
  const r = await air([], [{ push: commit(1, 'Hello', [file('index.js', '@@ -0,0 +1 @@\n+start(8080);', { status: 'added' })], { parents: [] }) }]);
  assert.equal(r.told.length, 1); assert.equal(r.commit.title, 'Hello');
});
test('files that only move are not called replaced or changed', async () => {
  assert.deepEqual((await air([one], [{ push: commit(2, 'Tidy', [moved('a/logo.png', 'a/brand.png')]) }])).facts.changes, ['Renames logo.png to brand.png']);
  const r = await air([one], [{ push: commit(2, 'Tidy', [moved('a.png', 'img/a.png'), moved('b.png', 'img/b.png'), moved('c.js', 'src/c.js')]) }]);
  assert.deepEqual(r.facts.changes, ['Moves or renames 3 files, such as a.png to img/a.png']); assert.equal(r.facts.verdict, 'calm');
});
test('moves and binary files are told as what they are', async () => {
  const added = (f) => file(f, null, { status: 'added' }), removed = (f) => file(f, null, { status: 'removed' });
  for (const [files, says] of [
    [[moved('a.js', 'src/a.js')], ['Moves a.js from the top folder to src']], [[moved('src/a.js', 'a.js')], ['Moves a.js from src to the top folder']],
    [[moved('src/a.js', 'test/a.js')], ['Moves a.js from src to test']], [[moved('guide.md', 'docs/guide.md')], ['Moves guide.md from the top folder to docs']],
    [[added('data/model.dat')], ['Adds the new file data/model.dat']], [[removed('app.sqlite')], ['Deletes app.sqlite']],
    [[added('a.png'), added('b.png')], ['Adds 2 images or other binary files']], [[removed('a.png'), removed('b.png')], ['Deletes 2 images or other binary files']], [[added('a.png'), removed('b.png')], ['Changes 2 images or other binary files']],
  ]) { const r = await air([one], [{ push: commit(2, 'Files', files) }]); assert.equal(r.told.length, 1); assert.deepEqual(r.facts.changes, says); }
});
test('thirty commits are one message; three quick pushes are told once each, together or apart', async () => {
  const many = Array.from({ length: 30 }, (_, i) => commit(100 + i, `Step ${i + 1}`, [i === 4 ? drop : file(`src/m${i}.js`, `@@ -1 +1 @@\n-let a = 1;\n+let a = ${i + 2};`)]));
  const r = await air([one], [{ instead: [...many].reverse().concat(one) }]); assert.equal(r.told.length, 1); assert.equal(r.commit.count, 30); assert.equal(r.facts.verdict, 'stop'); assert.match(r.told[0], /pushed 30 commits/);
  const q = await air([one], [{ push: two, pause: 30 }, { push: commit(3, 'Three', [drop]), pause: 30 }, { push: commit(4, 'Four', [cart]) }], { slow: 120 });
  assert.equal(q.shows.reduce((n, e) => n + e.commit.count, 0), 3, 'every commit is in exactly one message'); assert.ok(q.shows.some((e) => e.facts.verdict === 'stop'));
});
test('merge, revert, empty, binary, bot and nameless commits: one message each, and true', async () => {
  const merge = commit(3, 'Merge pull request #7 from ana/cart', [], { parents: [{}, {}] });
  const m = await air([one], [{ instead: [merge, two, one], compares: { [`${sha(1)}...${sha(3)}`]: compare('ahead', one, [two, merge]) } }]); assert.equal(m.told.length, 1); assert.equal(m.commit.title, 'Two', 'the title of the work, not of the merge');
  const person = (name, login) => ({ author: login && { login }, commit: { message: 'Quiet', author: name === null ? null : { name, date: null } } });
  for (const [c, says, who] of [
    [commit(2, `Revert "One"\n\nThis reverts commit ${sha(1)}.`, [file('src/cart.js', '@@ -1 +1 @@\n-const maxItems = 20;\n+const maxItems = 10;')]), /^Lowers the max items from 20 to 10/, 'Ana'],
    [commit(2, 'Trigger the build', []), /^This commit changes no files$/, 'Ana'],
    [commit(2, 'New logo', [file('logo.png')]), /^Replaces the file logo\.png$/, 'Ana'],
    [commit(2, 'Quiet', [cart], person('dependabot[bot]', 'dependabot[bot]')), /max items/, 'dependabot[bot]'],
    [commit(2, 'Quiet', [cart], person('', null)), /max items/, 'someone'], [commit(2, 'Quiet', [cart], person(null, null)), /max items/, 'someone'],
  ]) { const r = await air([one], [{ push: c }]); assert.equal(r.told.length, 1, c.commit.message); assert.match(r.facts.changes[0], says); assert.equal(r.commit.author, who); assert.equal(r.facts.verdict, 'calm'); }
});
