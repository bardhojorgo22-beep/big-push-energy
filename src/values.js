// Finds settings whose value changed in place, such as a timeout going from 15 to 60 minutes.
import { indentOf } from './lang.js';
import { NOT_REVIEWED } from './kinds.js';

function likeness(a, b) {
  const x = a.trim();
  const y = b.trim();
  const max = Math.max(x.length, y.length);
  if (!max) return 1;
  // `if (a)` grown into `if (a || b)` is the same line with more in it.
  const core = x.replace(/[\s{:;,)]+$/, '');
  if (core.length >= 5 && y.startsWith(core)) return 0.7;
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  const w = (t) => new Set(t.slice(0, 300).match(/[\w$]+/g) || []);
  const [i, j] = [w(x), w(y)];
  let both = 0;
  for (const t of i) if (j.has(t)) both++;
  return Math.max((p + s) / max, i.size + j.size > 4 ? (0.9 * both) / (i.size + j.size - both) : 0);
}

// Matches each removed line of a hunk to the added line that replaced it: [[old, new], ...].
export function pairLines(hunk) {
  const out = [];
  const L = hunk.lines;
  for (let i = 0; i < L.length; i++) {
    if (L[i].t !== '-') continue;
    let j = i;
    while (j < L.length && L[j].t === '-') j++;
    let k = j;
    while (k < L.length && L[k].t === '+') k++;
    const olds = L.slice(i, Math.min(j, i + 40));
    const news = L.slice(j, Math.min(k, j + 40));
    if (olds.length === news.length) olds.forEach((o, n) => { if (likeness(o.text, news[n].text) >= (olds.length === 1 ? 0.15 : 0.4)) out.push([o, news[n]]); });
    else {
      const used = new Set();
      for (const o of olds) {
        let best = -1;
        let score = 0.6;
        news.forEach((n, x) => { if (used.has(x)) return; const s = likeness(o.text, n.text); if (s > score) { score = s; best = x; } });
        if (best >= 0) { used.add(best); out.push([o, news[best]]); }
      }
    }
    i = k - 1;
  }
  return out;
}

const ASSIGN = /^\s*(?:-\s+)?(?:(?:export|pub|public|private|protected|static|final|readonly|const|let|var|val|int|long|float|double|size_t|unsigned|uint\d*|int\d*|bool|boolean|String|string|constexpr)\s+){0,5}(?:self\.|this\.)?["']?([A-Za-z_$@][\w$.-]{0,60})["']?\s*(?::\s*[A-Za-z_&'][\w<>&' :[\]]{0,30}?)?\s*(?::=|=>|=|:)\s*(\S.*?)[,;]?\s*$/;
const DEFINE = /^\s*#\s*define\s+(\w+)\s+(\S.*?)\s*$/;
const CALL = /([\w$]+)\(\s*([^()]{1,60}|[^()]{0,40}\([^()]{0,40}\)[^()]{0,40})\)/;

export function assignment(code) {
  const m = DEFINE.exec(code) || ASSIGN.exec(code);
  return m ? { key: m[1], value: m[2] } : null;
}

const UNIT_MS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const UNIT_NAME = [[86_400_000, 'day'], [3_600_000, 'hour'], [60_000, 'minute'], [1000, 'second'], [1, 'millisecond']];
const WORD_UNIT = { ms: 'ms', msec: 'ms', millis: 'ms', milliseconds: 'ms', millisecond: 'ms', s: 's', sec: 's', secs: 's', second: 's', seconds: 's', m: 'm', min: 'm', mins: 'm', minute: 'm', minutes: 'm', h: 'h', hr: 'h', hour: 'h', hours: 'h', d: 'd', day: 'd', days: 'd' };
const TIMEISH = /timeout|ttl|expir|age$|interval|duration|delay|lifetime|window|wait|period|backoff|cooldown/i;

export function words(id) {
  return id.replace(/^.*\./, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_$@-]+/g, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

// A number, a product of numbers, or a duration. Returns { n, ms?, size? } or null.
function numeric(value, key) {
  const v = value.trim().replace(/^["'`]|["'`]$/g, '').replace(/(\d)_(?=\d)/g, '$1');
  let m = /^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)$/.exec(v);
  if (m) {
    const u = WORD_UNIT[m[2].toLowerCase()];
    if (u) return { n: +m[1], ms: +m[1] * UNIT_MS[u] };
    if (/^([kmgtp]i?b?|b)$/i.test(m[2])) return { n: +m[1], text: `${m[1]} ${m[2]}`, size: +m[1] * 1024 ** 'bkmgtp'.indexOf(m[2][0].toLowerCase()) };
    return /^[uUlLfFn]+$/.test(m[2]) ? { n: +m[1] } : null;
  }
  m = /^(?:(\d+)\s*\*\s*)?time\.(Millisecond|Second|Minute|Hour)(?:\s*\*\s*(\d+))?$/.exec(v);
  if (m) return { n: +(m[1] || m[3] || 1), ms: +(m[1] || m[3] || 1) * UNIT_MS[{ Millisecond: 'ms', Second: 's', Minute: 'm', Hour: 'h' }[m[2]]] };
  m = /^(?:Duration::from_|Duration\.of|timedelta\()(millis|secs|seconds|minutes|hours|days)\s*[(=]\s*(\d+)\)?\)?$/i.exec(v);
  if (m) return { n: +m[2], ms: +m[2] * UNIT_MS[WORD_UNIT[m[1].toLowerCase()]] };
  m = /^(\d+)\.(seconds?|minutes?|hours?|days?)$/.exec(v);
  if (m) return { n: +m[1], ms: +m[1] * UNIT_MS[WORD_UNIT[m[2]]] };
  if (!/^-?[\d.]+(?:\s*[*/]\s*[\d.]+){0,6}$/.test(v)) return null;
  const parts = v.split(/\s*([*/])\s*/);
  let n = +parts[0];
  for (let i = 1; i < parts.length; i += 2) n = parts[i] === '*' ? n * +parts[i + 1] : n / +parts[i + 1];
  if (!Number.isFinite(n)) return null;
  const w = words(key);
  const last = w[w.length - 1] || '';
  const unit = last.length > 1 ? WORD_UNIT[last] : undefined;
  if (unit) return { n, ms: n * UNIT_MS[unit] };
  if (parts.length > 1 && TIMEISH.test(key)) return { n, ms: parts.includes('1000') ? n : n * 1000 };
  return { n };
}

const num = (n) => (Number.isInteger(n) && Math.abs(n) >= 10_000 ? n.toLocaleString('en-US') : String(+n.toFixed(4)));
function duration(ms) {
  for (const [size, unit] of UNIT_NAME) if (ms >= size && Number.isInteger((ms / size) * 2)) return { n: ms / size, unit };
  return { n: ms, unit: 'millisecond' };
}

const PLAIN = new Set(['timeout', 'max', 'min', 'limit', 'enabled', 'default', 'value', 'size', 'ttl', 'age', 'count', 'interval', 'delay', 'retries', 'attempts', 'port', 'rate', 'price', 'amount', 'length', 'level', 'mode', 'type', 'version', 'maxage', 'expires', 'duration']);
// `session: { timeout: 60 }` should read as "session timeout".
function parentName(hunk, line, key) {
  if (!PLAIN.has(key.toLowerCase()) && words(key).length > 1) return '';
  const L = hunk.lines;
  const depth = indentOf(line.text);
  for (let i = L.indexOf(line) - 1, n = 0; i >= 0 && n < 60; i--, n++) {
    const t = L[i].text;
    if (L[i].t === '-' || !t.trim() || indentOf(t) >= depth) continue;
    const m = /^\s*(?:(?:export|const|let|var|static)\s+)*["']?([A-Za-z_][\w-]{1,40})["']?\s*(?::|=>|=|:=)?\s*(?:[\w$.]*\(?\s*\{)?\s*$/.exec(L[i].code || t);
    return m && !/^(else|try|do|if|return|services?|default|options|config|settings|module|exports|props|with|env)$/i.test(m[1]) ? m[1] : '';
  }
  return '';
}

const BOOL = /^(true|false|on|off|yes|no)$/i;
const STR = /^(?:[a-z]{0,2}"([^"]{0,120})"|'([^']{0,120})'|`([^`$]{0,120})`)$/;
const seen = new WeakMap();
// [{ file, line, key, label, kind: 'number'|'duration'|'bool'|'string', from, to, up, raw }]
export function valueChanges(files) {
  if (seen.has(files)) return seen.get(files);
  const out = [];
  seen.set(files, out);
  for (const f of files) {
    if (NOT_REVIEWED.has(f.kind)) continue;
    for (const h of f.hunks) for (const [o, n] of pairLines(h)) {
      if (!o.code?.trim() || !n.code?.trim() || o.code.length > 400 || out.length > 200) continue;
      let a = assignment(o.code);
      let b = assignment(n.code);
      if (!a || !b || a.key !== b.key || a.value === b.value) {
        // f(500) -> f(800)
        const x = CALL.exec(o.code);
        const y = CALL.exec(n.code);
        if (!x || !y || x[1] !== y[1] || o.code.slice(0, x.index) !== n.code.slice(0, y.index) || x[2] === y[2] || x[2].includes(',')) continue;
        if (!numeric(x[2], '') || !numeric(y[2], '')) continue;
        a = { key: x[1], value: x[2], call: true };
        b = { key: y[1], value: y[2], call: true };
      }
      if (/^(return|if|case|elif|else)$/.test(a.key)) continue;
      const base = { file: f, line: n.n, key: a.key, raw: n.text, call: Boolean(a.call) };
      const parent = parentName(h, n, a.key);
      let w = words(a.key);
      if (parent) w = [...words(parent).filter((x) => !w.includes(x)), ...w];
      const p = numeric(a.value, a.key);
      const q = numeric(b.value, b.key);
      if (p && q) {
        const sizes = p.size !== undefined && q.size !== undefined;
        if ((p.size !== undefined) !== (q.size !== undefined)) continue;
        if (p.ms !== undefined && q.ms !== undefined) {
          if (p.ms === q.ms) continue;
          if (WORD_UNIT[w[w.length - 1]] && w.length > 1) w = w.slice(0, -1);
          const x = duration(p.ms);
          const y = duration(q.ms);
          // 15 to 60 minutes reads better than 15 minutes to 1 hour
          const [lo, hi] = p.ms < q.ms ? [x, y] : [y, x];
          const size = UNIT_NAME.find((n) => n[1] === lo.unit)[0];
          const same = Math.max(p.ms, q.ms) / size;
          if (lo.unit !== hi.unit && Number.isInteger(same) && same <= 90) { hi.n = same; hi.unit = lo.unit; }
          const s = (v) => `${num(v.n)} ${v.unit}${v.n === 1 ? '' : 's'}`;
          out.push({ ...base, label: w.join(' '), kind: 'duration', from: x.unit === y.unit ? num(x.n) : s(x), to: s(y), up: q.ms > p.ms });
        } else if (p.n !== q.n || sizes) {
          out.push({ ...base, label: a.call ? `${a.key}()` : w.join(' '), kind: 'number', from: p.text || num(p.n), to: q.text || num(q.n), up: sizes ? q.size > p.size : q.n > p.n });
        }
        continue;
      }
      if (BOOL.test(a.value) && BOOL.test(b.value)) { out.push({ ...base, label: w.join(' '), kind: 'bool', from: a.value, to: b.value, up: /true|on|yes/i.test(b.value) }); continue; }
      const s = STR.exec(a.value);
      const t = STR.exec(b.value);
      if (s && t) out.push({ ...base, label: w.join(' '), kind: 'string', from: s[1] ?? s[2] ?? s[3], to: t[1] ?? t[2] ?? t[3], up: null });
      else if (f.lang === 'yaml' && /^[\w.:/-]{1,80}$/.test(a.value) && /^[\w.:/-]{1,80}$/.test(b.value)) out.push({ ...base, label: w.join(' '), kind: 'string', from: a.value, to: b.value, up: null });
    }
  }
  return out;
}
