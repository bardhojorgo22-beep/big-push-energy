// Reads commits. Two separate doors:
//   readPush / latestCommits  use the owner's connector, for repositories on the owner's list only;
//   readPublicCommit          is for visitors, never touches the connector, and so can only see public code.
import { fromGitHubCommit, fromGitHubCompare, fromPatch } from './diff.js';
import { connectorUrl, friendly } from './connectors.js';

const MAX_BYTES = 6_000_000;
const TIMEOUT_MS = 12_000;
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{7,40}$/i;
const FULL_SHA = /^[0-9a-f]{40}$/i;
const ZERO = /^0{40}$/;
const HOW = 'Paste a link to one public GitHub commit, like https://github.com/owner/repo/commit/abc1234.';

// -> { owner, repo, sha }, or throws a friendly error
export function parseCommitUrl(input) {
  const text = String(input ?? '').trim();
  if (!text || text.length > 400 || /[\s\\]/.test(text) || /[^\x21-\x7e]/.test(text)) throw friendly(HOW);
  let u;
  try { u = new URL(/^(?:www\.)?github\.com\//i.test(text) ? `https://${text}` : text); } catch { throw friendly(HOW); }
  if (u.protocol !== 'https:' || !/^(www\.)?github\.com$/.test(u.hostname) || u.port || u.username || u.password) throw friendly(HOW);
  const m = /^\/([^/]+)\/([^/]+)\/(?:commit|pull\/\d{1,9}\/(?:commits|changes))\/([^/]+?)(?:\.(?:patch|diff))?\/?$/.exec(u.pathname);
  if (!m) throw friendly(/^\/[^/]+\/[^/]+\/pull\/\d+/.test(u.pathname) ? 'That is a whole pull request. Open its Commits tab and paste the link to one commit.' : HOW);
  const [, owner, repo, sha] = m;
  const name = repo.replace(/\.git$/, '');
  if (!NAME.test(owner) || !REPO.test(name) || /^\.{1,2}$/.test(name) || !SHA.test(sha)) throw friendly(HOW);
  return { owner, repo: name, sha: sha.toLowerCase() };
}

const trouble = (e) => friendly(e?.name === 'TimeoutError' ? 'GitHub took too long to answer. Try again in a moment.' : 'GitHub could not be reached. Try again in a moment.', { cause: e });

// Reads a body but stops at the cap, whatever the server claims about its size.
async function readText(res, max = MAX_BYTES) {
  if (Number(res.headers.get('content-length')) > max) { await res.body?.cancel().catch(() => {}); throw friendly('That commit is too big for one pitch. Try a smaller one.', { tooBig: true }); }
  const chunks = [];
  let size = 0;
  try {
    if (res.body) for await (const c of res.body) {
      size += c.length;
      if (size > max) throw friendly('That commit is too big for one pitch. Try a smaller one.', { tooBig: true });
      chunks.push(c);
    }
  } catch (e) { throw e.friendly ? e : trouble(e); } // the headers came, then the line went quiet
  return Buffer.concat(chunks).toString('utf8');
}

const HEADERS = { 'user-agent': 'big-push-energy', 'x-github-api-version': '2022-11-28' };
async function get(url, { accept = 'application/vnd.github+json', timeoutMs = TIMEOUT_MS, doFetch = fetch } = {}) {
  try {
    return await doFetch(url, { headers: { ...HEADERS, accept }, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw trouble(e);
  }
}

// A renamed repository answers with a redirect. Follow it only to the same kind of address.
async function getPublic(url, options) {
  const { hostname } = new URL(url);
  let at = url;
  for (let hop = 0; hop < 3; hop++) {
    const res = await get(at, options);
    if (res.status < 300 || res.status > 399) return res;
    await res.body?.cancel().catch(() => {});
    let next;
    try { next = new URL(res.headers.get('location'), at); } catch { break; }
    const okPath = hostname === 'api.github.com' ? /^\/(repos|repositories)\//.test(next.pathname) : /^\/[^/]+\/[^/]+\/commit\/[0-9a-f]+\.patch$/i.test(next.pathname);
    if (next.protocol !== 'https:' || next.hostname !== hostname || next.port || next.username || !okPath) break;
    at = next.href;
  }
  throw friendly('GitHub sent that link somewhere unexpected, so it was not followed.');
}

const MISSING = 'GitHub has no public commit at that link. Private repositories do not work here.';

// For visitors. -> CommitData
export async function readPublicCommit(url, options = {}) {
  const { owner, repo, sha } = parseCommitUrl(url);
  const name = `${owner}/${repo}`;
  let api = null;
  try { api = await getPublic(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}`, options); } catch (e) { if (!e.friendly) throw e; }
  if (api?.ok) {
    const text = await readText(api);
    let data;
    try { data = fromGitHubCommit(JSON.parse(text), { repo: name }); } catch { throw friendly('GitHub sent something that is not a commit. Try another one.'); }
    return hasFiles(data);
  }
  await api?.body?.cancel().catch(() => {});
  if (api && (api.status === 404 || api.status === 422)) throw friendly(MISSING);
  // Out of free API calls for this hour (or the API is down): the public patch page has the same diff.
  const res = await getPublic(`https://github.com/${owner}/${repo}/commit/${sha}.patch`, { ...options, accept: 'text/plain' });
  if (res.status === 404) { await res.body?.cancel().catch(() => {}); throw friendly(MISSING); }
  if (!res.ok || !/^text\/plain/.test(res.headers.get('content-type') || '')) { await res.body?.cancel().catch(() => {}); throw friendly(res.status === 429 ? 'GitHub is asking us to slow down. Try again in a few minutes.' : 'GitHub could not show that commit right now. Try again in a moment.'); }
  const text = await readText(res);
  try { return hasFiles(fromPatch(text, { repo: name, sha: FULL_SHA.test(sha) ? sha : null })); } catch (e) { throw e.friendly ? e : friendly('That commit has no code changes to pitch. Merge commits are often empty; try the one before it.'); }
}
function hasFiles(data) {
  if (!data.files.length) throw friendly('That commit has no code changes to pitch. Merge commits are often empty; try the one before it.');
  return data;
}

// Can a stranger open this repository? Asked without the connector. No clear answer is an error, so the push waits for the next look.
export async function isPublic(repo, options = {}) {
  const res = await get(`https://github.com/${checkRepo(repo, [repo])}`, { ...options, accept: 'text/html' });
  await res.body?.cancel().catch(() => {});
  if (res.status === 429 || res.status >= 500) throw friendly('GitHub could not say whether that repository is public.');
  return res.status === 200;
}

// ---------- the owner's repositories, through the connector ----------
export function allowedRepos(value = process.env.WATCH_REPOS) {
  return (Array.isArray(value) ? value : String(value || '').split(/[\s,]+/)).filter((r) => { const [o, n, x] = r.split('/'); return x === undefined && NAME.test(o || '') && REPO.test(n || '') && !/^\.{1,2}$/.test(n); });
}
function checkRepo(repo, allow) {
  const hit = allowedRepos(allow).find((r) => r.toLowerCase() === String(repo).toLowerCase());
  if (!hit) throw new Error('That repository is not on the watch list (WATCH_REPOS).');
  return hit;
}
async function viaConnector(path, options) {
  const root = options.baseUrl || await connectorUrl('github', options);
  const res = await get(`${root}${path}`, options);
  if (!res.ok) {
    const body = (await readText(res, 20_000).catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    if (res.status === 404) throw Object.assign(new Error(`GitHub found nothing at ${path.split('?')[0]}. Check the name, and that the connector may read this repository.`), { gone: true });
    if (res.status === 403 && /endpoint not allowed|denies all/i.test(body)) throw new Error('The GitHub connector\'s access rules do not allow this Sprite to read that address.');
    throw Object.assign(new Error(`The GitHub connector answered ${res.status}.${res.status === 403 || res.status === 429 ? ' It may be out of requests for this hour.' : ''}`), { status: res.status });
  }
  return JSON.parse(await readText(res));
}
const readOne = async (repo, sha, branch, options) => fromGitHubCommit(await viaConnector(`/repos/${repo}/commits/${sha}`, options), { repo, branch });

// Newest first. -> [{ sha, title, author, date }]. An empty repository gives the all-zero sha, as in GitHub's own push messages, so its first commit counts as a push.
export async function latestCommits(repo, branch, options = {}) {
  const name = checkRepo(repo, options.allow);
  const q = new URLSearchParams({ per_page: String(options.count || 10) });
  if (branch) q.set('sha', String(branch).slice(0, 250));
  const list = await viaConnector(`/repos/${name}/commits?${q}`, options).catch((e) => { if (e.status === 409) return [{ sha: '0'.repeat(40) }]; throw e; });
  return (Array.isArray(list) ? list : []).filter((c) => FULL_SHA.test(c?.sha || '')).map((c) => ({ sha: c.sha, title: String(c.commit?.message || '').split('\n', 1)[0].slice(0, 300), author: String(c.commit?.author?.name || '').slice(0, 100), date: c.commit?.author?.date || null }));
}

// One push: one commit, or everything between two points. -> CommitData
export async function readPush({ repo, before, after, branch = null }, options = {}) {
  const name = checkRepo(repo, options.allow);
  if (!FULL_SHA.test(after || '') || ZERO.test(after)) throw new Error('That push has no new commit to read (a deleted branch looks like this).');
  // No usable starting point: a new branch, or the first time we look.
  if (!FULL_SHA.test(before || '') || ZERO.test(before) || before === after) return readOne(name, after, branch, options);
  let json = null;
  // Falling back on the newest commit hides the others for good, so a bad moment gets a second try first.
  for (let go = 0; go < 2 && !json; go++) {
    try { json = await viaConnector(`/repos/${name}/compare/${before}...${after}`, options); } catch (e) {
      if (e.gone || e.tooBig) break; // force-pushed: the old commit may be gone
      if (!go) await new Promise((r) => setTimeout(r, options.pauseMs ?? 3000));
    }
  }
  if (json?.status === 'behind') throw Object.assign(new Error('The branch was moved back to an older commit, so there is nothing new to read.'), { nothingNew: true });
  // A forced push ('diverged') is read whole too: the risky commit may not be the last one.
  if (!json?.commits?.length || json.commits.length === 1) return readOne(name, after, branch, options);
  return fromGitHubCompare(json, { repo: name, branch });
}
