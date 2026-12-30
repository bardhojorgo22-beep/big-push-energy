// The Slack message. It has to be useful to someone who never presses play, so facts come first and the joke last.
import { connectorUrl } from './connectors.js';
import { clean } from './redact.js';

// & < > are the only characters Slack treats as markup openers: this stops <!channel>, <@user> and fake links.
export const escapeSlack = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ZWSP = '\u200b';
// Commit text also may not style the message (* _ ~ `) or wake up addresses and @names.
const tame = (t) => escapeSlack(t.replace(/([a-z][a-z0-9+.-]*:)\/\//gi, `$1${ZWSP}//`).replace(/@(?=\w)/g, `@${ZWSP}`).replace(/(?<!\w)[*_~`]|[*_~`](?!\w)/g, `${ZWSP}$&${ZWSP}`));
export const plain = (s, max = 200) => tame(clean(s, max));
// One of our own sentences: `code` in backticks stays code, the rest is tamed.
const sentence = (s, max = 260) => clean(s, max).split(/(`[^`]*`)/).map((p) => (/^`[^`]+`$/.test(p) ? `\`${escapeSlack(p.slice(1, -1))}\`` : tame(p))).join('');
const link = (url, text) => `<${escapeSlack(url).replace(/\|/g, '%7C')}|${plain(text, 120).replace(/\|/g, '/')}>`;
const safeRepo = (r) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r || '');
const http = (u) => { try { return /^https?:$/.test(new URL(u).protocol) ? u : null; } catch { return null; } };

const VERDICT = {
  stop: [':red_circle:', 'Stop and check this one'],
  look: [':large_yellow_circle:', 'Worth a second look'],
  calm: [':large_green_circle:', 'Nothing risky found'],
};
const MARK = { high: ':red_circle:', medium: ':large_yellow_circle:', low: ':white_circle:' };
const cap = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/&[a-z]{0,4}$|<[^>]*$/, '')}…`);

export function slackMessage(episode, { tvUrl = null } = {}) {
  const { commit = {}, facts = {}, pitch } = episode;
  const risks = facts.risks || [];
  const [dot, verdict] = VERDICT[facts.verdict] || VERDICT.calm;
  // Low risks keep the green dot, but "nothing found" above a list of findings would be wrong.
  const words = risks.length && dot === VERDICT.calm[0] ? `Looks calm, ${risks.length} small ${risks.length === 1 ? 'note' : 'notes'}` : verdict;
  const changes = facts.changes || [];
  const commitUrl = safeRepo(commit.repo) && /^[0-9a-f]{7,40}$/i.test(commit.sha || '') ? (/^https:\/\/github\.com\//.test(commit.url || '') ? commit.url : `https://github.com/${commit.repo}/commit/${commit.sha}`) : null;
  const short = commit.shortSha || (commit.sha || '').slice(0, 7);
  const fileUrl = (r) => (commitUrl ? `https://github.com/${commit.repo}/blob/${commit.sha}/${r.file.split('/').map(encodeURIComponent).join('/')}${r.line ? `#L${r.line}` : ''}` : null);
  const where = (r) => { if (!r.file) return ''; const t = `${r.file.length > 60 ? `…/${r.file.split('/').slice(-2).join('/')}` : r.file}${r.line ? `:${r.line}` : ''}`; const u = fileUrl(r); return u && !r.file.includes('…') ? link(u, t) : plain(t, 120); };

  const facts1 = [`*${plain(commit.author, 60) || 'Someone'}* pushed ${commit.count > 1 ? `${Number(commit.count)} commits` : `${commitUrl ? link(commitUrl, short) : plain(short)}`} to *${plain(commit.repo, 100)}*${commit.branch ? ` (${plain(commit.branch, 60)})` : ''}`,
    `${Number(facts.filesChanged) || 0} ${facts.filesChanged === 1 ? 'file' : 'files'}, +${Number(facts.additions) || 0} −${Number(facts.deletions) || 0}`];
  const blocks = [
    { type: 'section', text: { type: 'mrkdwn', verbatim: true, text: cap(`${dot} *${words}*\n${plain(commit.title, 200)}`, 2900) } },
    { type: 'context', elements: [{ type: 'mrkdwn', verbatim: true, text: cap(facts1.join('  ·  '), 1900) }] },
  ];
  if (changes.length) blocks.push({ type: 'section', text: { type: 'mrkdwn', verbatim: true, text: cap(`*What changed*\n${changes.slice(0, 5).map((c) => `• ${sentence(c)}`).join('\n')}`, 2900) } });
  if (risks.length) {
    const rows = risks.slice(0, 4).map((r) => `${MARK[r.level] || MARK.low} *${plain(r.title, 200)}*\n${[where(r), `${plain(r.why, 200)} ${plain(r.check, 200)}`].filter(Boolean).join('\n')}`);
    // Leave whole risks out rather than cut one in half, so "and N more" always survives.
    while (rows.length > 1 && rows.join('\n\n').length > 2800) rows.pop();
    const more = risks.length - rows.length;
    blocks.push({ type: 'section', text: { type: 'mrkdwn', verbatim: true, text: `*Check before you relax*\n${cap(rows.join('\n\n'), 2800)}${more ? `\n\nand ${more} more` : ''}` } });
  }
  const joke = pitch?.tagline || pitch?.lines?.find((l) => l.mood !== 'legal')?.text;
  if (joke) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', verbatim: true, text: cap(`:tv: ${plain(joke, 160)}`, 600) }] });
  const buttons = [];
  if (http(tvUrl)) buttons.push({ type: 'button', text: { type: 'plain_text', text: 'Watch the pitch' }, url: String(tvUrl).slice(0, 3000), action_id: 'watch_pitch' });
  if (commitUrl) buttons.push({ type: 'button', text: { type: 'plain_text', text: commit.count > 1 ? 'See the changes' : 'See the commit' }, url: commitUrl, action_id: 'see_commit' });
  if (buttons.length) blocks.push({ type: 'actions', elements: buttons });
  // Shown in notifications and to screen readers. A locked phone shows about 100 characters, so the risk goes before the title.
  const text = cap(risks[0] ? `${words}: ${plain(risks[0].title, 160)}${risks.length > 1 ? `, and ${risks.length - 1} more` : ''}. ${plain(commit.repo, 100)}: ${plain(commit.title, 150)}` : `${words}: ${plain(commit.title, 150)} (${plain(commit.repo, 100)})`, 500);
  return { text, blocks, unfurl_links: false, unfurl_media: false };
}

const HELP = {
  not_in_channel: 'The Slack app is not in that channel. Type /invite and the app\'s name there, then try again.',
  channel_not_found: 'Slack does not know that channel. Use the channel ID (it starts with C), and invite the app if it is private.',
  is_archived: 'That Slack channel is archived.',
  missing_scope: 'The Slack connector may not post messages. Add the chat:write scope to it in the Fly.io dashboard.',
  invalid_auth: 'The Slack sign-in no longer works. Reconnect Slack in the Fly.io dashboard.',
  token_revoked: 'The Slack sign-in was revoked. Reconnect Slack in the Fly.io dashboard.',
  account_inactive: 'The Slack account behind the connector is switched off.',
  invalid_blocks: 'Slack refused the layout of the message.',
  msg_too_long: 'The message was too long for Slack.',
  restricted_action: 'A workspace rule stops the app from posting there.',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// -> { ok: true, channel, ts }. Throws an Error with .code and a plain sentence otherwise.
export async function postToSlack(episode, { channel = process.env.SLACK_CHANNEL, tvUrl = null, timeoutMs = 10_000, maxWaitMs = 30_000, ...options } = {}) {
  if (!channel) throw Object.assign(new Error('No Slack channel is set (SLACK_CHANNEL).'), { code: 'no_channel' });
  const root = options.baseUrl || await connectorUrl('slack', options);
  const body = JSON.stringify({ channel, ...slackMessage(episode, { tvUrl }) });
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`${root}/chat.postMessage`, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      // It may have arrived, so posting again could show it twice.
      throw Object.assign(new Error('Slack did not answer in time.'), { code: 'no_answer', cause: e });
    }
    const json = await res.json().catch(() => null);
    if (res.status === 429 || json?.error === 'ratelimited') {
      const wait = Math.max(0, Number(res.headers.get('retry-after')) || 1) * 1000;
      if (attempt === 0 && wait <= maxWaitMs) { await sleep(wait); continue; }
      throw Object.assign(new Error('Slack is asking us to slow down.'), { code: 'ratelimited' });
    }
    if (res.ok && json?.ok) return { ok: true, channel: json.channel, ts: json.ts };
    const code = json && typeof json.error === 'string' && /^[a-z_]{1,60}$/.test(json.error) ? json.error : `http_${res.status}`;
    throw Object.assign(new Error(HELP[code] || (res.status === 403 ? 'The Slack connector\'s access rules do not allow this Sprite to post.' : `Slack said no (${code}).`)), { code });
  }
}
