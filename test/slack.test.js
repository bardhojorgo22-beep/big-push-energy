import test from 'node:test';
import assert from 'node:assert/strict';
import { slackMessage, postToSlack } from '../src/slack.js';
import { listConnectors, forgetConnectors, explainMissing } from '../src/connectors.js';
import { startFakeGateway } from './fake-gateway.js';
import { run } from './helpers.js';

const episode = (files, title = 'Tidy up') => ({ ...run(files, title), pitch: { tagline: 'It slices, it dices, it drops your phone column!', lines: [] } });
const drop = [['db/migrations/3.sql', '+ALTER TABLE users DROP COLUMN phone;', 'added'], ['src/a.js', '+const a = 1;']];

test('message puts facts first and links the risky line', () => {
  const m = slackMessage(episode(drop), { tvUrl: 'https://tv.example.com/e/1' });
  const s = JSON.stringify(m);
  assert.match(m.blocks[0].text.text, /Stop and check/);
  assert.match(s, /https:\/\/github\.com\/acme\/shop\/blob\/[0-9a-f]{40}\/db\/migrations\/3\.sql#L1\|db\/migrations\/3\.sql:1>/);
  assert.match(s, /Watch the pitch/);
  assert.ok(s.indexOf('What changed') < s.indexOf('It slices'));
  assert.ok(!JSON.stringify(slackMessage(episode(drop))).includes('Watch the pitch'));
});

test('commit text cannot ping, link or style', () => {
  const evil = '<!channel> <@U123> <https://evil.test|click> *bold* & @here `x';
  const m = slackMessage(episode([[`src/<!everyone>.js`, "+throw new Error('<!here> please <http://a.b|look>');"]], evil), {});
  const texts = [m.text, ...m.blocks.flatMap((b) => [b.text?.text, ...(b.elements || []).map((e) => (typeof e.text === 'string' ? e.text : ''))])].filter(Boolean);
  for (const t of texts) {
    for (const [, inside] of t.matchAll(/<([^>]*)>/g)) assert.match(inside, /^https:\/\/github\.com\/acme\/shop\//);
    assert.ok(!/(^|\s)\*bold\*/.test(t));
    assert.ok(!t.includes('@here'));
  }
  assert.ok(texts[0].includes('&lt;!channel&gt;'));
});

test('stays inside Slack limits on a huge episode', () => {
  const e = episode(drop);
  e.commit.title = '<'.repeat(900);
  e.facts.changes = Array(5).fill('&<>'.repeat(400));
  e.facts.risks = Array(8).fill({ ...e.facts.risks[0], title: '&'.repeat(900), file: 'a/'.repeat(300) });
  const m = slackMessage(e, { tvUrl: 'https://tv.example.com' });
  assert.ok(m.blocks.length <= 50);
  for (const b of m.blocks) { if (b.text) assert.ok(b.text.text.length <= 3000); for (const x of b.elements || []) if (typeof x.text === 'string') assert.ok(x.text.length <= 3000); }
});

test('posts through the gateway with no key, retries once on 429, explains errors', async () => {
  const gw = await startFakeGateway();
  try {
    forgetConnectors();
    const c = await listConnectors({ gateway: gw.url });
    assert.ok(c.github.includes('/github/conn_gh1') && c.slack.includes('/slack/conn_sl1'));
    gw.next.push({ status: 429, headers: { 'retry-after': '1' }, body: { ok: false, error: 'ratelimited' } });
    const r = await postToSlack(episode(drop), { channel: 'C1', tvUrl: null, gateway: gw.url });
    assert.equal(r.ok, true);
    assert.equal(gw.posted.length, 1);
    assert.equal(gw.posted[0].channel, 'C1');
    assert.ok(gw.seen.every((x) => !x.headers.authorization));
    gw.next.push({ body: { ok: false, error: 'not_in_channel' } });
    await assert.rejects(postToSlack(episode(drop), { channel: 'C1', gateway: gw.url }), (e) => e.code === 'not_in_channel' && /\/invite/.test(e.message));
    await assert.rejects(postToSlack(episode(drop), { channel: '', gateway: gw.url }), /SLACK_CHANNEL/);
  } finally { await gw.close(); }
});

test('missing or restricted connectors are explained', async () => {
  const gw = await startFakeGateway({ slack: false, restricted: [{ provider: 'slack', access_reason: 'Name prefix does not match.' }] });
  try {
    forgetConnectors();
    assert.equal((await listConnectors({ gateway: gw.url })).slack, undefined);
    assert.match(await explainMissing('slack', { gateway: gw.url }), /may not use it.*prefix/);
  } finally { await gw.close(); }
  forgetConnectors();
  assert.deepEqual(await listConnectors({ gateway: 'http://127.0.0.1:9/v1/gateway' }), { github: undefined, slack: undefined });
});
