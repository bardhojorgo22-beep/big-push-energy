// CommitData (from diff.js) in, facts out. No AI and no network here.
import { annotate, langOf, symbolOf, baseName } from './lang.js';
import { kindOf } from './kinds.js';
import { clean, findSecrets, redact } from './redact.js';
import { findRisks, verdictOf } from './risks.js';
import { describeChanges, nameFiles } from './changes.js';
import { dependencyChanges } from './deps.js';
import { valueChanges, words } from './values.js';

const BUDGET_MS = 2000; // a hostile diff may cost this much, not more

const BORING = /^\s*(?:import\b|from\s+\S+\s+import|use\s+[\w:{]|using\s|#include|package\s|require\b|require\(|export\s+(?:\*|\{)|[\s{}()[\];,]*$|(?:end|else|fi|done|pass|break|return;?|try|do)\s*[:{]?\s*$)/;
function tellingLines(data, max = 18) {
  const topic = words((data.title || '').replace(/[^\w$]+/g, '_')).filter((w) => w.length > 3);
  const list = [];
  let order = 0;
  // Tests and docs are full of made-up examples. Beside real changes a small model takes them for what the program does.
  const real = data.files.some((f) => !['test', 'docs', 'lock', 'generated', 'asset'].includes(f.kind) && f.hunks.length);
  for (const f of data.files) {
    if (real && (f.kind === 'test' || f.kind === 'docs')) continue;
    if (f.kind === 'lock' || f.kind === 'generated' || f.kind === 'asset') continue;
    const weight = { migration: 5, code: 4, ci: 3, config: 3, deps: 3, docs: data.files.every((x) => x.kind === 'docs') ? 4 : 0 }[f.kind] ?? 2;
    let taken = 0;
    for (const h of f.hunks) for (const l of h.lines) {
      order++;
      if (l.t === ' ' || order > 6000) continue;
      // Names of settings are news; their values in an .env file never are.
      const text = /(^|\/)\.env/i.test(f.path) ? l.code?.replace(/=.*$/, '=[hidden]') : f.kind === 'docs' ? l.text : l.code;
      if (!text?.trim() || BORING.test(text) || text.trim().length < 6) continue;
      const low = text.toLowerCase();
      let s = weight + (l.t === '+' ? 1 : 0);
      if (topic.some((w) => low.includes(w))) s += 2;
      if (/["'`][^"'`]{6,}["'`]/.test(text)) s += 1;
      if (/\d/.test(text)) s += 0.5;
      if (symbolOf(l.code, f.lang)) s += 2;
      if (/\b(?:if|throw|raise|return|DROP|DELETE|ALTER|CREATE)\b/.test(text)) s += 1;
      s -= taken++ * 0.12;
      const key = l.t + text.replace(/\s+/g, '');
      list.push({ s, order, f, l, text, key });
    }
  }
  const seen = new Set();
  return list.sort((a, b) => b.s - a.s || a.order - b.order).filter((x) => !seen.has(x.key) && seen.add(x.key)).slice(0, max).sort((a, b) => a.order - b.order);
}

const shorten = (s, max) => clean(s, max);

// What the author wrote under the title, as plain prose: no trailers, links or markdown.
export function authorNote(message, max = 450) {
  const lines = String(message || '').split('\n').slice(1);
  const keep = [];
  let code = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (/^(```|~~~)/.test(l)) { code = !code; continue; }
    if (code || /^[A-Z][A-Za-z-]{2,30}(?:-by|-By|-Id|-to|-Session|-ID|-Link):\s/.test(l) || /^(cc|refs?|see also|see|closes|fixes|resolves|related|part of|bug|issue|pr|link)\b:?\s*(?:[\w./-]*#\d+|https?:\S+)[\s,.;#\d]*$/i.test(l) || /^[-=*_]{3,}$/.test(l) || /^[|<]/.test(l)) continue;
    keep.push(l.replace(/^#{1,6}\s+(.*?)[.:]?$/, '$1:').replace(/^(?:[*+-]|\d+\.)\s+/, ''));
  }
  let s = keep.join('\n').replace(/!?\[([^\]\n]{0,200})\]\([^)\n]{0,400}\)/g, '$1').replace(/<?https?:\/\/[^\s>)]+>?/g, '').replace(/[*_]{2,3}|`/g, '').replace(/\(\s*\)/g, '');
  s = clean(s.replace(/\n{2,}/g, '\n').replace(/([^.!?:;,])\n(?=[A-Z])/g, '$1. '), 4000);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return stop > max * 0.5 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

// Sentences that only count lines teach a small model nothing.
const FILLER = /^(?:Changes how .* works? in |Changes |Updates )[^"`]* \(\d+ lines? added, \d+ removed\)$|^Updates the tests in /;

function briefFor(data, facts, lines) {
  const c = data;
  const out = [
    `Repo: ${shorten(c.repo, 80)}`,
    `Commit title: ${shorten(c.title, 160)}`,
    `Size: ${facts.filesChanged} ${facts.filesChanged === 1 ? 'file' : 'files'}, ${facts.additions} lines added, ${facts.deletions} removed`,
  ];
  const note = authorNote(c.message);
  if (note) out.push(`Author's note: ${note}`);
  if (c.count > 1 && c.commits?.length > 1) out.push(`Other commits in this push: ${c.commits.filter((t) => t !== c.title).slice(-3).map((t) => shorten(t, 90)).join('; ')}`);
  const good = facts.changes.filter((s) => !FILLER.test(s));
  out.push(
    'What changed:',
    ...(good.length ? good : facts.changes).map((s) => `- ${shorten(s, 230)}`),
  );
  if (facts.risks.length) out.push('Risks found:', ...facts.risks.slice(0, 3).map((r) => `- ${r.level}: ${shorten(r.title, 150)}. ${r.why}`));
  else out.push('Risks found: none');
  let text = out.join('\n');
  if (lines.length) {
    text += '\nLines from the diff:';
    let file = null;
    for (const x of lines) {
      let add = x.f === file ? '' : `\n${x.f.short}${x.f.kind === 'test' ? ' (a test: made-up examples, not what the program does)' : ''}`;
      add += `\n${x.l.t} ${shorten(x.text, 110)}`;
      if (text.length + add.length > 2900) break;
      file = x.f;
      text += add;
    }
  }
  return text.slice(0, 3000);
}

function anchorsFor(data, facts, lines, brief) {
  const out = new Set();
  const put = (s) => { const v = clean(s, 80); if (v && !v.includes('[hidden]') && (v.length > 1 || /\d/.test(v)) && out.size < 160) out.add(v); };
  const [owner, name] = String(data.repo || '').split('/');
  put(data.repo); put(name); put(owner);
  for (const n of [facts.filesChanged, facts.additions, facts.deletions]) out.add(String(n));
  for (const v of valueChanges(data.files)) { put(v.key); put(v.label); if (!/passw|secret|token|key$/i.test(v.key) || v.kind !== 'string') { put(v.from); put(v.to); } }
  for (const d of dependencyChanges(data.files)) { put(d.name); if (d.from) put(d.from); if (d.to) put(d.to); }
  for (const f of facts.files.slice(0, 15)) { put(f.path); put(baseName(f.path)); }
  for (const f of data.files) for (const h of f.hunks) for (const l of h.lines) { const s = l.t !== ' ' && symbolOf(l.code, f.lang); if (s) put(s.name); }
  for (const x of lines) {
    const safe = clean(x.text, 300); // whole line first, so a secret loses its value before it is cut out of context
    for (const m of safe.matchAll(/["'`]([^"'`]{3,60})["'`]/g)) put(m[1]);
    for (const m of safe.matchAll(/[A-Za-z_$][\w$]*(?:[._-][A-Za-z_$][\w$]*)*/g)) if (m[0].length > 3 && /[A-Z_$.\-\d]/.test(m[0].slice(1))) put(m[0]);
  }
  for (const m of authorNote(data.message).matchAll(/[A-Za-z_$][\w$]*(?:[._-][A-Za-z_$][\w$]*)*/g)) if (m[0].length > 3 && /[A-Z_$.\-\d]/.test(m[0].slice(1))) put(m[0]);
  for (const m of brief.matchAll(/\d+(?:[.,]\d+)*/g)) put(m[0]);
  return [...out];
}

export function prepare(data) {
  for (const f of data.files) {
    f.kind = kindOf(f.path);
    f.lang = langOf(f.path);
    for (const h of f.hunks) annotate(h, f.lang);
  }
  nameFiles(data.files);
  return data;
}

// -> { commit, facts, forModel, anchors }; the shapes of commit and facts are in docs/CONTRACT.md
export function analyze(commitData) {
  const data = prepare(commitData);
  const deadline = Date.now() + BUDGET_MS;
  const sum = (k) => data.files.reduce((n, f) => n + f[k], 0);
  const risks = findRisks(data, { deadline });
  const facts = {
    filesChanged: data.files.length,
    additions: data.totals?.additions ?? sum('additions'),
    deletions: data.totals?.deletions ?? sum('deletions'),
    files: [...data.files].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions).slice(0, 40)
      .map((f) => ({ path: clean(f.path, 200), status: f.status, additions: f.additions, deletions: f.deletions, kind: f.kind })),
    changes: describeChanges(data).map((s) => clean(s, 260)),
    risks,
    verdict: verdictOf(risks),
  };
  const commit = {
    repo: clean(data.repo, 140), sha: data.sha, shortSha: data.sha ? data.sha.slice(0, 7) : null, url: data.url,
    author: clean(data.author, 60), title: clean(data.title, 200) || '(no title)', date: data.date,
    branch: data.branch ? clean(data.branch, 100) : null, count: data.count || 1,
  };
  const lines = tellingLines(data);
  const forModel = briefFor(data, facts, lines);
  return { commit, facts, forModel, anchors: anchorsFor(data, facts, lines, forModel) };
}

export { findSecrets, redact };
