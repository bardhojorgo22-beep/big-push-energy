// Turns GitHub commit JSON, compare JSON or a plain .patch into one shape, with hard limits on size.
// CommitData: { repo, sha, url, author, title, message, date, branch, count, truncated,
//               files: [{ path, oldPath, status, additions, deletions, binary, patchMissing, truncated,
//                         hunks: [{ header, lines: [{ t: '+'|'-'|' ', o, n, text }] }] }] }

export const LIMITS = { line: 4000, linesPerFile: 3000, lines: 12000, files: 300, message: 4000, input: 8_000_000 };

const STATUS = { added: 'added', removed: 'removed', renamed: 'renamed', copied: 'added', modified: 'modified', changed: 'modified', unchanged: 'modified' };
const cut = (s, n) => { const v = String(s ?? ''); return v.length > n ? v.slice(0, n) : v; };
const firstLine = (s) => cut(cut(s, LIMITS.message).split('\n', 1)[0].trim(), 300);

// Yields lines without splitting the whole text first, so one giant line costs nothing.
function reader(text) {
  let pos = 0;
  const end = Math.min(text.length, LIMITS.input);
  return {
    next() {
      if (pos >= end) return null;
      let nl = text.indexOf('\n', pos);
      if (nl < 0 || nl > end) nl = end;
      let stop = Math.min(nl, pos + LIMITS.line);
      if (stop === nl && stop > pos && text[stop - 1] === '\r') stop--;
      const line = text.slice(pos, stop);
      pos = nl + 1;
      return line;
    },
    back(line) { pos -= line; },
    get pos() { return pos; },
    set pos(p) { pos = p; },
  };
}

const HUNK = /^@@ -(\d{1,9})(?:,(\d{1,9}))? \+(\d{1,9})(?:,(\d{1,9}))? @@ ?(.*)$/;

// Reads one hunk's body using its line counts, so a removed line that reads "-- x" is not taken for a file header.
function readHunk(r, m, budget) {
  let o = +m[1];
  let n = +m[3];
  let left = m[2] === undefined ? 1 : +m[2];
  let right = m[4] === undefined ? 1 : +m[4];
  const hunk = { header: cut(m[5], 200), lines: [] };
  let adds = 0;
  let dels = 0;
  while (left > 0 || right > 0) {
    const at = r.pos;
    const line = r.next();
    if (line === null) break;
    const t = line[0] ?? ' ';
    if (t === '\\') continue;
    if (t !== '+' && t !== '-' && t !== ' ') { r.pos = at; break; }
    const text = line.slice(1);
    const keep = budget.file > 0 && budget.all > 0;
    if (keep) { budget.file--; budget.all--; } else budget.hit = true;
    if (t === '+') { if (keep) hunk.lines.push({ t, o: null, n, text }); n++; right--; adds++; }
    else if (t === '-') { if (keep) hunk.lines.push({ t, o, n: null, text }); o++; left--; dels++; }
    else { if (keep) hunk.lines.push({ t, o, n, text }); o++; n++; left--; right--; }
  }
  return { hunk, adds, dels };
}

export function parsePatch(patch, budget = { file: LIMITS.linesPerFile, all: LIMITS.lines }) {
  const r = reader(String(patch ?? ''));
  const hunks = [];
  let additions = 0;
  let deletions = 0;
  for (let line; (line = r.next()) !== null; ) {
    const m = HUNK.exec(line);
    if (!m) continue;
    const got = readHunk(r, m, budget);
    additions += got.adds;
    deletions += got.dels;
    if (got.hunk.lines.length) hunks.push(got.hunk);
  }
  return { hunks, additions, deletions, truncated: Boolean(budget.hit) };
}

function filesFromJson(list) {
  const files = [];
  const all = { all: LIMITS.lines };
  for (const f of Array.isArray(list) ? list.slice(0, LIMITS.files) : []) {
    if (!f || typeof f.filename !== 'string') continue;
    const budget = { file: LIMITS.linesPerFile, all: all.all };
    const p = typeof f.patch === 'string' ? parsePatch(f.patch, budget) : { hunks: [], truncated: false };
    all.all = budget.all;
    files.push({
      path: cut(f.filename, 400),
      oldPath: f.previous_filename ? cut(f.previous_filename, 400) : null,
      status: STATUS[f.status] || 'modified',
      additions: Number(f.additions) || 0,
      deletions: Number(f.deletions) || 0,
      binary: typeof f.patch !== 'string' && !f.changes && f.status !== 'renamed',
      patchMissing: typeof f.patch !== 'string' && f.changes > 0,
      truncated: p.truncated,
      hunks: p.hunks,
    });
  }
  return files;
}

export function fromGitHubCommit(json, { repo, branch = null } = {}) {
  if (!json || typeof json.sha !== 'string' || !json.commit) throw new Error('That does not look like a GitHub commit.');
  const message = cut(json.commit.message, LIMITS.message);
  return {
    repo,
    sha: json.sha,
    url: `https://github.com/${repo}/commit/${json.sha}`,
    author: cut(json.commit.author?.name || json.author?.login || 'someone', 100),
    title: firstLine(message),
    message,
    date: json.commit.author?.date || json.commit.committer?.date || null,
    branch,
    count: 1,
    totals: json.stats ? { additions: Number(json.stats.additions) || 0, deletions: Number(json.stats.deletions) || 0 } : null,
    truncated: Array.isArray(json.files) && json.files.length >= LIMITS.files,
    files: filesFromJson(json.files),
  };
}

// A push of several commits. The title is the newest commit's; `commits` keeps all the titles.
export function fromGitHubCompare(json, { repo, branch = null } = {}) {
  const commits = Array.isArray(json?.commits) ? json.commits : [];
  const last = commits[commits.length - 1];
  if (!last?.commit) throw new Error('That push has no new commits to read.');
  const own = commits.filter((c) => !(c.parents?.length > 1));
  const lead = own[own.length - 1] || last;
  const count = Number(json.total_commits) || commits.length;
  const base = json.base_commit?.sha;
  return {
    repo,
    sha: last.sha,
    url: count > 1 && base ? `https://github.com/${repo}/compare/${base.slice(0, 12)}...${last.sha.slice(0, 12)}` : `https://github.com/${repo}/commit/${last.sha}`,
    author: cut(lead.commit.author?.name || lead.author?.login || 'someone', 100),
    title: firstLine(lead.commit.message),
    message: cut(lead.commit.message, LIMITS.message),
    date: last.commit.author?.date || null,
    branch,
    count,
    commits: commits.slice(-20).map((c) => firstLine(c.commit?.message)),
    totals: null,
    truncated: (json.files?.length || 0) >= LIMITS.files,
    files: filesFromJson(json.files),
  };
}

// RFC 2047 words, as `git format-patch` writes non-English names and titles.
function decodeWords(s) {
  return s.replace(/\?=\s+=\?/g, '?==?').replace(/=\?([\w-]{1,20})\?([bq])\?([^?]{0,400})\?=/gi, (all, _cs, enc, body) => {
    try {
      const bytes = enc.toLowerCase() === 'b'
        ? Buffer.from(body, 'base64')
        : Buffer.from(body.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
      return bytes.toString('utf8');
    } catch { return all; }
  });
}

function unquote(p) {
  if (!p.startsWith('"')) return p.replace(/\t.*$/, '');
  const body = p.slice(1, p.lastIndexOf('"') > 0 ? p.lastIndexOf('"') : undefined);
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== '\\') { bytes.push(...Buffer.from(body[i])); continue; }
    const oct = /^[0-7]{3}/.exec(body.slice(i + 1, i + 4));
    if (oct) { bytes.push(parseInt(oct[0], 8)); i += 3; } else { i++; bytes.push(...Buffer.from({ n: '\n', t: '\t' }[body[i]] ?? body[i] ?? '')); }
  }
  return Buffer.from(bytes).toString('utf8');
}
const stripSide = (p) => { const u = unquote(p); return u === '/dev/null' ? null : u.replace(/^[ab]\//, ''); };

// `diff --git a/X b/X`: both halves are the same path unless a rename line says otherwise.
function pathFromGitLine(line) {
  const rest = line.slice('diff --git '.length);
  if (rest.startsWith('"')) { const m = /(?: |^)("?b\/.*)$/.exec(rest); return m ? stripSide(m[1]) : null; }
  const half = (rest.length - 1) / 2;
  if (rest[half] === ' ' && rest.slice(2, half) === rest.slice(half + 3)) return rest.slice(2, half);
  const at = rest.indexOf(' b/');
  return at > 0 ? rest.slice(at + 3) : null;
}

export function fromPatch(text, { repo = '', sha = null, url = null, branch = null } = {}) {
  const r = reader(String(text ?? ''));
  const head = { author: 'someone', title: '', date: null, message: '' };
  const files = [];
  const all = { all: LIMITS.lines };
  let f = null;
  let budget = null;
  let truncated = String(text ?? '').length > LIMITS.input;
  let inHead = true;
  let inMessage = false;
  let field = '';
  const start = (path) => {
    if (f) all.all = budget.all;
    if (files.length >= LIMITS.files) { truncated = true; f = { hunks: [], additions: 0, deletions: 0 }; budget = { file: 0, all: 0 }; return; }
    f = { path: cut(path || 'unknown', 400), oldPath: null, status: 'modified', additions: 0, deletions: 0, binary: false, patchMissing: false, truncated: false, hunks: [] };
    budget = { file: LIMITS.linesPerFile, all: all.all };
    files.push(f);
  };
  for (let line; (line = r.next()) !== null; ) {
    if (line.startsWith('diff --git ')) { inHead = false; start(pathFromGitLine(line)); continue; }
    if (inHead) {
      let m;
      if (inMessage) {
        if (line === '---') { inMessage = false; field = 'stat'; } else if (head.message.length < LIMITS.message) head.message += `\n${line}`;
      } else if (field === 'stat') { /* diffstat */ }
      else if (!sha && (m = /^From ([0-9a-f]{40}) /.exec(line))) sha = m[1];
      else if ((m = /^(From|Date|Subject): (.*)$/.exec(line))) {
        field = m[1];
        if (field === 'From') head.author = m[2];
        else if (field === 'Date') head.date = m[2];
        else head.title = m[2];
      } else if (/^\s/.test(line) && field === 'Subject') head.title += ` ${line.trim()}`;
      else if (/^\s/.test(line) && field === 'From') head.author += ` ${line.trim()}`;
      else if (line === '' && field) inMessage = true;
      if (!line.startsWith('--- ')) continue;
      inHead = false;
    }
    if (line.startsWith('--- ')) {
      const at = r.pos;
      const next = r.next();
      if (next?.startsWith('+++ ')) {
        const a = stripSide(line.slice(4));
        const b = stripSide(next.slice(4));
        if (!f || f.hunks.length || (f.path !== b && f.path !== a)) start(b || a);
        if (!a) f.status = 'added';
        else if (!b) f.status = 'removed';
        else if (a !== b && f.status !== 'added') { f.status = 'renamed'; f.oldPath = a; }
      } else r.pos = at;
      continue;
    }
    if (!f) continue;
    if (line.startsWith('new file mode')) f.status = 'added';
    else if (line.startsWith('deleted file mode')) f.status = 'removed';
    else if (line.startsWith('rename from ')) { f.status = 'renamed'; f.oldPath = unquote(line.slice(12)); }
    else if (line.startsWith('rename to ')) f.path = unquote(line.slice(10));
    else if (line.startsWith('Binary files ') || line === 'GIT binary patch') f.binary = true;
    else {
      const m = HUNK.exec(line);
      if (!m) continue;
      const got = readHunk(r, m, budget);
      f.additions += got.adds;
      f.deletions += got.dels;
      if (got.hunk.lines.length) f.hunks.push(got.hunk);
      if (budget.hit) f.truncated = true;
    }
  }
  if (!files.length) throw new Error('There is no diff to read in that commit.');
  const title = decodeWords(head.title).replace(/^\[PATCH[^\]]{0,20}\]\s*/, '');
  const date = head.date && !Number.isNaN(Date.parse(head.date)) ? new Date(head.date).toISOString() : null;
  return {
    repo, sha, branch, count: 1, date, totals: null, truncated, files,
    url: url || (repo && sha ? `https://github.com/${repo}/commit/${sha}` : null),
    author: cut(decodeWords(head.author).replace(/\s*<[^<>]*>\s*$/, '').replace(/^"(.*)"$/, '$1'), 100) || 'someone',
    title: firstLine(title),
    message: cut(`${title}\n${head.message}`, LIMITS.message),
  };
}
