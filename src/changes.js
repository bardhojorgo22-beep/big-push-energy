// Writes the plain sentences that say what a commit does. No AI: every word comes from the diff.
import { clean, looksFake } from './redact.js';
import { baseName, isCodeLang, symbolOf, routeOf, indentOf } from './lang.js';
import { isExample } from './kinds.js';
import { dependencyChanges } from './deps.js';
import { valueChanges, pairLines, words } from './values.js';
import { statements } from './risks.js';

const DULL_NAME = /^(index|main|mod|lib|init|__init__|route|page|layout|utils?|types?|models?|views?|errors?|handlers?|settings|urls|config|package|app|server|client|helpers?|constants?|schema|migration|up|down)\.[\w.]+$/i;
export function shortPath(path) {
  const b = baseName(path);
  const p = path.split('/');
  return clean(DULL_NAME.test(b) && p.length > 1 ? p.slice(-2).join('/') : b, 80);
}
// Gives every file the short name that sentences use: the parent folder is added when the name alone is not clear.
export function nameFiles(files) {
  const count = new Map();
  for (const f of files) count.set(baseName(f.path), (count.get(baseName(f.path)) || 0) + 1);
  for (const f of files) f.short = count.get(baseName(f.path)) > 1 ? clean(f.path.split('/').slice(-2).join('/'), 80) : shortPath(f.path);
}
const n = (count, one, many = `${one}s`) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
function join(items, max = 3) {
  const u = [...new Set(items)];
  if (u.length > max + 1 || (u.length > max && max < 3)) return `${u.slice(0, max).join(', ')} and ${u.length - max} more`;
  return u.length > 1 ? `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}` : u[0] || '';
}
const tick = (s, max = 70) => `\`${clean(s, max).replace(/`/g, "'")}\``;
const quote = (s, max = 60) => `"${clean(s, max).replace(/"/g, "'")}"`;
const call = (s) => { const v = clean(s.name.replace(/^self\./, ''), 50); return s.type === 'function' ? `${v}()` : v; };
/** Half a statement (`const literal =`), a lone name (`value`) or a bare tag (`</div>`) tells a reader nothing. */
const tag = (s) => /^<\/?[\w.:-]*\s*\/?>?$/.test(s.trim());
const scrap = (s) => { const v = s.trim().replace(/[;,]+$/, ''); return tag(v) || /\s(?:[=+*/?:&|<-]|&&|\|\||and|or|in|of)$|^\w+:$/.test(v) || /^[A-Za-z_$][\w$]*$/.test(v); };
const squash = (s) => s.replace(/\s+/g, '');

const TEST_NAME = {
  js: /^\s*(?:it|test)(?:\.\w+)*\(\s*(["'`])(.{1,200}?)\1/,
  py: /^\s*(?:async\s+)?def\s+(test_\w+)/, go: /^func\s+(Test\w+|Fuzz\w+)/, rust: /^\s*(?:async\s+)?fn\s+(\w+)\(\)/,
  ruby: /^\s*(?:it|specify|test)\s+(["'])(.{1,200}?)\1/, java: /^\s*(?:public\s+)?void\s+(\w+)\s*\(/, kotlin: /^\s*fun\s+(`[^`]+`|\w+)\(\)/,
  php: /^\s*public\s+function\s+(test\w+)/, elixir: /^\s*test\s+(["'])(.{1,200}?)\1/,
};
function testName(code, lang) {
  const m = TEST_NAME[lang]?.exec(code);
  return m ? (m[2] ?? m[1]).replace(/^test_/, '').replace(/_/g, ' ') : null;
}

// The function that a changed line sits in.
export function ownerOf(hunk, i, lang) {
  const L = hunk.lines;
  let depth = indentOf(L[i].text) || 0;
  if (!L[i].text.trim()) depth = 99;
  let closed = false;
  for (let b = i - 1; b >= 0; b--) {
    const l = L[b];
    if (l.t === '-' || !l.text.trim()) continue;
    const d = indentOf(l.text);
    if (d === 0 && /^[}\])]|^end\b/.test(l.text)) closed = true;
    if (d < depth || (d === 0 && depth === 0)) {
      const s = symbolOf(l.code, lang);
      if (s?.type === 'function' && !(depth === 0 && d === 0)) return s;
      if (d < depth) depth = d;
      if (s && s.type !== 'function') return s;
    }
  }
  if (closed || depth === 0) return null;
  // git repeats the enclosing line after the @@ marks
  return hunk.header ? symbolOf(hunk.header.trimEnd(), lang) : null;
}

function symbols(files) {
  const added = [];
  const removed = [];
  for (const f of files) {
    if (f.kind !== 'code' && f.kind !== 'config') continue;
    for (const h of f.hunks) h.lines.forEach((l, i) => {
      if (l.t === ' ') return;
      const s = symbolOf(l.code, f.lang);
      if (!s || /^test_|^Test[A-Z]/.test(s.name) || /#\[(?:\w+::)?test/.test(h.lines[i - 1]?.text || '')) return;
      let size = 1;
      for (let k = i + 1; k < h.lines.length && h.lines[k].t !== (l.t === '+' ? '-' : '+') && (indentOf(h.lines[k].text) > indentOf(l.text) || !h.lines[k].text.trim()); k++) size++;
      (l.t === '+' ? added : removed).push({ ...s, file: f, hunk: h, line: l, indent: indentOf(l.text), size });
    });
  }
  return { added, removed };
}

function splitParams(p) {
  const out = [];
  let d = 0;
  let cur = '';
  for (const c of p) {
    if ('([{<'.includes(c)) d++;
    if (')]}>'.includes(c)) d--;
    if (c === ',' && d <= 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter((x) => x !== '*' && x !== '/' && x !== 'self' && x !== '&self');
}
const paramName = (p, lang) => {
  const s = p.replace(/^(?:public|private|protected|readonly|final|const|mut|\.\.\.|\*+|&)+\s*/, '').replace(/@\w+(?:\([^)]*\))?\s*/g, '');
  if (lang === 'java' || lang === 'c') return /([A-Za-z_]\w*)\s*(?:\[\])?\s*(?:=.*)?$/.exec(s)?.[1];
  return /^\$?[A-Za-z_][\w$]*/.exec(s)?.[0];
};

// The declared return type, where the language writes one after the parameters.
function returnOf(s) {
  if (s.type !== 'function') return '';
  return /\)\s*(?:->|:)\s*([\w[\]|<>., &:']{2,60}?)\s*[:{]?\s*$/.exec(s.line.code)?.[1]?.trim() || '';
}

function symbolSentences(files, put) {
  const { added, removed } = symbols(files);
  const used = new Set();
  const take = (...x) => x.forEach((s) => used.add(s));
  const small = (f) => (isExample(f.path) ? -30 : 0);
  // Same name on both sides: the signature changed, or it moved.
  for (const r of removed) {
    const same = added.filter((x) => !used.has(x) && x.name === r.name && x.type === r.type);
    const a = same.find((x) => x.file === r.file) || same[0];
    if (!a) continue;
    take(a, r);
    if (a.file !== r.file) { put(56, 'moved', `Moves ${call(a)} from ${r.file.short} to ${a.file.short}`, a.name); continue; }
    const [was, is] = [returnOf(r), returnOf(a)];
    if (was && is && was !== is && a.params === r.params) put(74, 'signature', `${call(a)} can now return ${tick(is, 50)} instead of ${tick(was, 50)} (${a.file.short})`, a.name);
    if (a.params === null || r.params === null || a.params === r.params) continue;
    const old = splitParams(r.params).map((p) => paramName(p, a.file.lang)).filter(Boolean);
    const now = splitParams(a.params).map((p) => paramName(p, a.file.lang)).filter(Boolean);
    const plus = now.filter((p) => !old.includes(p));
    const minus = old.filter((p) => !now.includes(p));
    if (plus.length && !minus.length) put(74, 'signature', `${call(a)} now also takes ${join(plus.map((p) => tick(p, 30)))} (${a.file.short})`, a.name);
    else if (minus.length && !plus.length) put(74, 'signature', `${call(a)} no longer takes ${join(minus.map((p) => tick(p, 30)))} (${a.file.short})`, a.name);
    else if (plus.length) put(70, 'signature', `${call(a)} takes ${join(plus.map((p) => tick(p, 30)))} instead of ${join(minus.map((p) => tick(p, 30)))} (${a.file.short})`, a.name);
  }
  // Declaration replaced by the same declaration under another name
  for (const f of files) for (const h of f.hunks) for (const [o, w] of pairLines(h)) {
    const r = removed.find((x) => x.line === o && !used.has(x));
    const a = added.find((x) => x.line === w && !used.has(x));
    if (!r || !a || r.type !== a.type || (r.params || '') !== (a.params || '')) continue;
    const x = words(r.name);
    const y = words(a.name);
    const lines = h.lines;
    const at = lines.indexOf(w);
    if (!x.some((t) => y.includes(t)) && lines[at + 1]?.t !== ' ') continue;
    take(r, a);
    put(70, 'renamed', `Renames ${call(r)} to ${call(a)} in ${f.short}`, a.name);
  }
  const groups = (list, verb, base) => {
    const by = new Map();
    for (const s of list) {
      if (used.has(s) || s.file.status === (verb === 'Adds' ? 'added' : 'removed')) continue;
      // Methods of a new class are part of the class.
      if (list.some((c) => c !== s && !used.has(c) && c.file === s.file && c.hunk === s.hunk && c.type !== 'function' && c.indent < s.indent && c.line !== s.line && s.hunk.lines.indexOf(c.line) < s.hunk.lines.indexOf(s.line))) continue;
      // Helpers nested inside a new function too.
      if (s.type === 'function' && list.some((c) => c !== s && c.file === s.file && c.hunk === s.hunk && c.type === 'function' && c.indent < s.indent && s.hunk.lines.indexOf(c.line) < s.hunk.lines.indexOf(s.line) && s.hunk.lines.indexOf(s.line) <= s.hunk.lines.indexOf(c.line) + c.size)) continue;
      const key = `${s.file.path}|${s.type === 'function' ? 'function' : s.type}`;
      by.set(key, [...(by.get(key) || []), s]);
    }
    for (const g of by.values()) {
      const f = g[0].file;
      const names = [...new Set(g.sort((a, b) => b.size - a.size).map(call))];
      const comp = g[0].type === 'function' && /\.(jsx|tsx|vue|svelte)$/.test(f.path) && /^[A-Z]/.test(g[0].name);
      const type = comp ? 'component' : g[0].type;
      const label = comp ? names.map((x) => x.replace(/\(\)$/, '')) : names;
      const list2 = names.length > 4 ? `${names.length} ${type}${type === 'class' ? 'es' : 's'} ${verb === 'Adds' ? 'to' : 'from'} ${f.short}: ${join(label)}` : `${type}${names.length > 1 ? (type === 'class' ? 'es' : 's') : ''} ${join(label)} ${verb === 'Adds' ? 'in' : 'from'} ${f.short}`;
      put(base + Math.min(8, g[0].size / 5) + small(f), verb === 'Adds' ? 'added' : 'gone', `${verb} ${list2}`, g.map((x) => x.name).join(' '));
    }
  };
  groups(added, 'Adds', 72);
  groups(removed, 'Removes', 68);
}

function routeSentences(files, put) {
  const plus = new Map();
  const minus = new Map();
  for (const f of files) {
    if (f.kind !== 'code') continue;
    for (const h of f.hunks) for (const l of h.lines) {
      const r = l.t !== ' ' && routeOf(l.code, f.lang);
      if (r) (l.t === '+' ? plus : minus).set(`${r.method} ${clean(r.path, 60)}`.trim(), f);
    }
  }
  const news = [...plus].filter(([r]) => !minus.has(r));
  const gone = [...minus].filter(([r]) => !plus.has(r));
  if (news.length === 1 && gone.length === 1 && news[0][1] === gone[0][1]) { put(88, 'route', `Changes the route ${gone[0][0]} to ${news[0][0]} (${news[0][1].short})`, news[0][0]); return; }
  const f = (list) => { const p = [...new Set(list.map(([, x]) => x.short))]; return p.length === 1 ? ` (${p[0]})` : ''; };
  const eg = (list) => (list.every(([, x]) => isExample(x.path)) ? 40 : 0);
  if (news.length) put(88 - eg(news), 'route', `Adds the ${news.length > 1 ? 'routes' : 'route'} ${join(news.map(([r]) => r))}${f(news)}`, news.map(([r]) => r).join(' '));
  if (gone.length) put(87 - eg(gone), 'route', `Removes the ${gone.length > 1 ? 'routes' : 'route'} ${join(gone.map(([r]) => r))}${f(gone)}`, gone.map(([r]) => r).join(' '));
}

const bare = (s) => clean(s.replace(/[`"[\]:]/g, '').replace(/^public\./, ''), 60);
function databaseSentences(files, put) {
  const g = { create: [], drop: [], add: [], remove: [], index: [], unindex: [], value: [], rename: [], type: [], rebuild: [], wipe: [] };
  for (const f of files) {
    if (f.kind !== 'migration' && f.lang !== 'sql') continue;
    if (f.kind === 'test') continue;
    const made = new Set();
    for (const s of statements(f)) {
      const q = s.text;
      const all = (re, fn) => { for (const m of q.matchAll(re)) fn(m); };
      const ID = '(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+)?([`"\\[]?[\\w$-]+[`"\\]]?(?:\\.[`"\\[]?[\\w$-]+[`"\\]]?)?)';
      const table = bare(new RegExp(`\\bALTER\\s+TABLE\\s+(?:ONLY\\s+)?${ID}`, 'i').exec(q)?.[1] || '');
      const col = (c) => (table ? `${table}.${bare(c)}` : bare(c));
      all(new RegExp(`\\bCREATE\\s+(?:UNLOGGED\\s+)?TABLE\\s+${ID}`, 'gi'), (m) => { made.add(bare(m[1])); g.create.push(bare(m[1])); });
      all(/\b(?:create_table|createTable|op\.create_table|Schema::create)\s*\(?\s*[:"'`]([\w.]+)/g, (m) => { made.add(m[1]); g.create.push(m[1]); });
      all(/\bCreateModel\(\s*name\s*=\s*["'](\w+)/g, (m) => g.create.push(m[1]));
      all(new RegExp(`\\bDROP\\s+TABLE\\s+${ID}`, 'gi'), (m) => made.has(bare(m[1])) || g.drop.push(bare(m[1])));
      all(/\b(?:drop_table|dropTable(?:IfExists)?|Schema::drop(?:IfExists)?)\s*\(?\s*[:"'`]([\w.]+)/g, (m) => g.drop.push(m[1]));
      if (!/\b(?:WHERE|USING|LIMIT|JOIN)\b/i.test(q)) all(/(?:^|["'`(;])\s*(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+([^\s;,()]+)/gi, (m) => made.has(bare(m[1])) || g.wipe.push(bare(m[1])));
      if (table) {
        all(new RegExp(`\\bADD\\s+(?:COLUMN\\s+)?${ID}\\s+\\w`, 'gi'), (m) => /^(CONSTRAINT|PRIMARY|UNIQUE|INDEX|KEY|FOREIGN|CHECK|VALUE|FULLTEXT|COLUMN)$/i.test(bare(m[1])) || g.add.push(col(m[1])));
        all(new RegExp(`\\bDROP\\s+COLUMN\\s+${ID}`, 'gi'), (m) => g.remove.push(col(m[1])));
        all(/\bRENAME\s+COLUMN\s+(\S+)\s+TO\s+([^\s;]+)/gi, (m) => g.rename.push(`${col(m[1])} to ${bare(m[2])}`));
        all(/\bALTER\s+COLUMN\s+(\S+)\s+(?:SET\s+DATA\s+)?TYPE\s+(\w+)/gi, (m) => g.type.push(`${col(m[1])} to ${bare(m[2])}`));
      }
      all(/\bALTER\s+TYPE\s+(?:"?\w+"?\.)?"?(\w+)_new"?\s+RENAME\s+TO\s+"?(\w+)/gi, (m) => g.rebuild.push(bare(m[2])));
      all(/\bALTER\s+TYPE\s+(\S+)\s+ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'([^']+)'/gi, (m) => g.value.push([bare(m[1]).replace(/^public\./, ''), m[2]]));
      all(/\b(?:add_column|op\.add_column|addColumn)\s*\(?\s*[:"'`](\w+)["'`]?\s*,\s*(?:sa\.Column\()?\s*[:"'`](\w+)/g, (m) => g.add.push(`${m[1]}.${m[2]}`));
      all(/\bAddField\(\s*model_name\s*=\s*["'](\w+)["']\s*,\s*name\s*=\s*["'](\w+)/g, (m) => g.add.push(`${m[1]}.${m[2]}`));
      all(/\badd_(?:reference|belongs_to)\s*\(?\s*:(\w+)\s*,\s*:(\w+)/g, (m) => g.add.push(`${m[1]}.${m[2]}_id`));
      all(/\b(?:remove_column|op\.drop_column|removeColumn)\s*\(?\s*[:"'`](\w+)["'`]?\s*,\s*[:"'`](\w+)/g, (m) => g.remove.push(`${m[1]}.${m[2]}`));
      all(/\bRemoveField\(\s*model_name\s*=\s*["'](\w+)["']\s*,\s*name\s*=\s*["'](\w+)/g, (m) => g.remove.push(`${m[1]}.${m[2]}`));
      all(/(?:->|\btable\.)dropColumn\s*\(?\s*\[?\s*["'](\w+)/g, (m) => g.remove.push(m[1]));
      all(/\brename_column\s*\(?\s*:(\w+)\s*,\s*:(\w+)\s*,\s*:(\w+)/g, (m) => g.rename.push(`${m[1]}.${m[2]} to ${m[3]}`));
      all(/\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?\S+\s+ON\s+(?:ONLY\s+)?([^\s(]+)(?:\s+USING\s+\w+)?\s*\(([^)]{1,120})\)/gi, (m) => made.has(bare(m[1])) || g.index.push(`${bare(m[1])} (${bare(m[2])})`));
      all(/\badd_index\s*\(?\s*:(\w+)\s*,\s*(\[[^\]]{1,120}\]|:\w+)/g, (m) => made.has(m[1]) || g.index.push(`${m[1]} (${bare(m[2])})`));
      all(/\bremove_index\s*\(?\s*:(\w+)\s*,\s*(?:column:\s*)?(\[[^\]]{1,120}\]|:\w+)/g, (m) => g.unindex.push(`${m[1]} (${bare(m[2])})`));
      all(/\bDROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?([^\s;,]+)/gi, (m) => g.unindex.push(bare(m[1])));
    }
  }
  const t = (l, one) => (new Set(l).size > 1 ? `${one}s` : one);
  if (g.drop.length) put(97, 'database', `Deletes the database ${t(g.drop, 'table')} ${join(g.drop)}`, g.drop.join(' '));
  if (g.remove.length) put(96, 'database', `Deletes the database ${t(g.remove, 'column')} ${join(g.remove)}`, g.remove.join(' '));
  if (g.wipe.length) put(94, 'database', `Deletes every row in ${join(g.wipe)}`, g.wipe.join(' '));
  if (g.create.length) put(90, 'database', `Creates the database ${t(g.create, 'table')} ${join(g.create)}`, g.create.join(' '));
  if (g.add.length) put(86, 'database', `Adds the database ${t(g.add, 'column')} ${join(g.add)}`, g.add.join(' '));
  if (g.rename.length) put(86, 'database', `Renames the database ${t(g.rename, 'column')} ${join(g.rename)}`);
  if (g.type.length) put(84, 'database', `Changes the type of ${join(g.type)}`);
  if (g.index.length) put(78, 'database', `Adds a database index on ${join(g.index, 2)}`);
  if (g.unindex.length) put(78, 'database', `Removes the database index on ${join(g.unindex, 2)}`);
  if (g.rebuild.length) put(82, 'database', `Rebuilds the database list ${join(g.rebuild)} with different values`, g.rebuild.join(' '));
  if (g.value.length) { const v = g.value.filter((x) => x[0] === g.value[0][0]); put(82, 'database', `Adds ${join(v.map((x) => clean(x[1], 40)))} to the database list ${v[0][0]}`, v.map((x) => x[1]).join(' ')); }
}

function dependencySentences(files, put, only) {
  const d = dependencyChanges(files);
  const base = only ? 92 : 62;
  const ups = d.filter((c) => c.type === 'up' && !c.indirect);
  const say = (c) => `${clean(c.name, 60)} ${c.from ? `${clean(c.from, 20)} to ` : ''}${clean(c.to, 20)}`.trim();
  const sets = [[ups.filter((c) => !c.action), 'dependency', 'dependencies', 0], [ups.filter((c) => c.action), 'build tool', 'build tools', -4]];
  for (const [list, one, many, less] of sets) {
    list.sort((a, b) => Number(b.major) - Number(a.major) || Number(a.dev) - Number(b.dev));
    if (list.length === 1) put(base + less, 'deps', `Updates ${clean(list[0].name, 60)} from ${clean(list[0].from, 20) || 'any version'} to ${clean(list[0].to, 20)}${list[0].dev && !list[0].action ? ' (used only in development)' : ''}`, list[0].name);
    else if (list.length) put(base + less, 'deps', `Updates ${n(list.length, one, many)}: ${join(list.map(say))}`, list.map((c) => c.name).join(' '));
  }
  const pick = (type) => d.filter((c) => c.type === type && !c.indirect && !c.action);
  const adds = pick('add');
  const gone = pick('remove');
  const downs = d.filter((c) => c.type === 'down' && !c.indirect);
  if (adds.length) put(base + 6, 'deps', `Adds the ${adds.length > 1 ? 'dependencies' : 'dependency'} ${join(adds.map(say))}`, adds.map((c) => c.name).join(' '));
  if (gone.length) put(base + 4, 'deps', `Removes the ${gone.length > 1 ? 'dependencies' : 'dependency'} ${join(gone.map((c) => clean(c.name, 60)))}`, gone.map((c) => c.name).join(' '));
  if (downs.length) put(base + 5, 'deps', `Goes back to an older version: ${join(downs.map(say))}`);
  const deep = d.filter((c) => c.type === 'up' && c.indirect);
  if (deep.length && !ups.length) put(base - 20, 'deps', `Updates ${n(deep.length, 'indirect dependency', 'indirect dependencies')}: ${join(deep.map(say))}`);
}

function valueSentences(files, put) {
  const by = new Map();
  for (const v of valueChanges(files)) {
    if (v.file.kind === 'test' || v.file.kind === 'migration' || v.file.status !== 'modified') continue;
    const where = v.file.short;
    const less = isExample(v.file.path) ? 40 : 0;
    const from = clean(v.from, 50);
    const to = clean(v.to, 50);
    const key = v.key.toLowerCase();
    if (/^version(_?(name|number|string))?$|^__version__$|^appversion$/.test(key) && /^v?\d+\.\d/.test(to)) { by.set('version', [66, `Bumps the version from ${from} to ${to} (${where})`, 'version release']); continue; }
    if (v.file.kind === 'deps' || /^(uses|rev|image|sha256|integrity|resolved|hash)$/.test(key) || key.length < 3) continue;
    const css = v.file.lang === 'css';
    let text;
    let score = 84;
    if (v.kind === 'bool') { text = /^(true|on|yes)$/i.test(to) ? `Turns on ${tick(v.key, 40)} (${where})` : `Turns off ${tick(v.key, 40)} (${where})`; score = 82; } else if (v.kind === 'string') {
      if (looksFake(to) && /key|token|secret|pass/i.test(key)) continue;
      if (/passw|secret|token|key$/i.test(key)) { text = `Changes the value of ${tick(v.key, 40)} (${where})`; } else if (!to && !from) continue;
      else text = `Changes ${clean(v.label, 40)} from ${quote(from, 45)} to ${quote(to, 45)} (${where})`;
      score = css ? 40 : 66;
    } else {
      const verb = /\b(port|id|index|code|status|year|date)\b/.test(v.label) || css || Number(from) < 0 || Number(to) < 0 ? 'Changes' : v.up ? 'Raises' : 'Lowers';
      text = v.call ? `Changes the value given to ${clean(v.label, 40)} from ${from} to ${to} (${where})` : `${verb} the ${clean(v.label, 50)} from ${from} to ${to} (${where})`;
      if (v.call || css || !/[a-z]{3}/.test(v.label)) score = 50;
    }
    const k = `${v.label}|${from}|${to}`;
    if (!by.has(k)) by.set(k, [score - less, text, v.key]);
  }
  for (const [s, t, w] of by.values()) put(s, 'value', t, w);
}

const RUNTIME = [[/^\s*requires-python\s*=\s*["']([^"']+)/, 'Python'], [/^\s*"node"\s*:\s*"([^"]+)"/, 'Node.js'], [/^go (\d[\d.]+)/, 'Go'], [/^\s*rust-version\s*=\s*"([^"]+)"/, 'Rust'], [/^\s*"php"\s*:\s*"([^"]+)"/, 'PHP'], [/required_ruby_version\s*=?\s*["']([^"']+)/, 'Ruby']];
function runtimeSentences(files, put) {
  for (const f of files) if (f.kind === 'deps') for (const h of f.hunks) for (const [o, w] of pairLines(h)) for (const [re, name] of RUNTIME) {
    const a = re.exec(o.text);
    const b = re.exec(w.text);
    if (a && b && a[1] !== b[1]) put(90, 'value', `Now needs ${name} ${clean(b[1], 30)}; before it was ${clean(a[1], 30)} (${f.short})`, name);
  }
}

const ENV = /\bprocess\.env\.([A-Z][A-Z0-9_]{2,})|\bprocess\.env\[["']([A-Z][A-Z0-9_]{2,})|\bimport\.meta\.env\.([A-Z][A-Z0-9_]{2,})|\bos\.(?:environ(?:\.get)?\s*[[(]|getenv\()\s*["']([A-Z][A-Z0-9_]{2,})|\bos\.(?:Getenv|LookupEnv)\("([A-Z][A-Z0-9_]{2,})|\benv::var(?:_os)?\("([A-Z][A-Z0-9_]{2,})|\bENV(?:\.fetch\(|\[)["']([A-Z][A-Z0-9_]{2,})|\bSystem\.getenv\("([A-Z][A-Z0-9_]{2,})|\benv\(["']([A-Z][A-Z0-9_]{2,})/g;
const FLAG = /(?:\.(?:option|requiredOption|addOption|add_argument|StringVar|BoolVar)\w*\(\s*|\blong(?:\s*=\s*|\()|Option\(\s*)["'](?:-\w,\s*)?(?:["']\s*,\s*["'])?(--)?([a-z][a-z0-9]*(?:-[a-z0-9]+)*)|flag\.(?:String|Bool|Int|Duration|StringSlice)\w*\s*[({][^"]{0,20}"([a-z][a-z0-9-]+)"/g;
function settingSentences(files, put) {
  const env = new Map();
  const oldEnv = new Set();
  const flags = new Map();
  const oldFlags = new Set();
  for (const f of files) {
    if (f.kind !== 'code' && f.kind !== 'config') continue;
    for (const h of f.hunks) for (const l of h.lines) {
      if (!l.code || l.code.length > 500) continue;
      for (const m of l.code.matchAll(ENV)) { const v = m.slice(1).find(Boolean); if (l.t === '+') env.set(v, f); else oldEnv.add(v); }
      for (const m of l.code.matchAll(FLAG)) { const v = `--${m[2] || m[3]}`; if (l.t === '+' && (m[1] || m[3] || /add_argument|ption\(|long/.test(m[0]))) flags.set(v, f); else if (l.t !== '+') oldFlags.add(v); }
    }
  }
  const e = [...env].filter(([v]) => !oldEnv.has(v) && !/^(NODE_ENV|HOME|PATH|CI|DEBUG)$/.test(v));
  if (e.length) put(80, 'setting', `Reads the environment ${e.length > 1 ? 'variables' : 'variable'} ${join(e.map(([v]) => clean(v, 50)))} (${e[0][1].short})`, e.map(([v]) => v).join(' '));
  const g = [...flags].filter(([v]) => !oldFlags.has(v));
  if (g.length) put(82, 'setting', `Adds the command-line ${g.length > 1 ? 'options' : 'option'} ${join(g.map(([v]) => v))} (${g[0][1].short})`, g.map(([v]) => v).join(' '));
}

const IF = /^\s*(?:\}\s*)?(?:(?:else\s+)?if|elif|elsif|unless)\b\s*(?=\S)/;
// The condition of an if, without the statement that may follow it on the same line.
function conditionOf(code) {
  const m = IF.exec(code);
  if (!m || code.length > 400) return null;
  let s = code.slice(m[0].length).trim();
  if (s[0] === '(') {
    let d = 0;
    let i = 0;
    for (; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) break; }
    if (i < s.length && !/^\s*(?:and|or|&&|\|\||[=!<>+*/.-])/.test(s.slice(i + 1))) return s.slice(1, i).trim();
  }
  // Go: if err := f(); err != nil
  const parts = s.replace(/\s*\{\s*$/, '').split(/;\s*/);
  if (parts.length === 2 && /:?=/.test(parts[0]) && parts[1]) s = /^\w+\s*[!=]=\s*nil$|^!?ok$/i.test(parts[1]) ? parts[0] : parts[1];
  s = s.replace(/\s\{\s.*$/, '').replace(/\s*(?:\{|:|then)\s*$/, '').replace(/\s*(?:\band|\bor|&&|\|\|)?\s*\(?\s*$/, '');
  if (s[0] === '(' && !s.includes(')')) s = s.slice(1);
  return s.trim() || null;
}
const ERR = /(?:throw\s+new\s+[\w.]+|raise\s+[\w.]+|new\s+[\w.]*(?:Error|Exception)|errors\.New|fmt\.Errorf|panic!?|bail!|anyhow!|abort|jv_string|error|assert\w*\([^"'`]{0,80}(?:'.'[^"'`]{0,40})?,)\s*\(?\s*(?:\w+\(|\d+\s*,\s*)?\s*f?(["'`])((?:\\.|(?!\1)[^\\]){8,160})\1/;
// A line without what only ends it: a comma, a bracket, or the ")" that closes a list begun on an earlier line.
const endless = (s) => { let t = squash(s).replace(/[;,{\s]+$/, ''); while (t.endsWith(')') && t.split(')').length > t.split('(').length) t = t.slice(0, -1).replace(/[;,{\s]+$/, ''); return t; };
// Text people read, such as help output or messages: only words inside quotes changed.
function textSentences(files, put) {
  const valued = new Set(valueChanges(files).map((v) => v.raw));
  for (const f of files) {
    if (f.kind !== 'code' || f.status !== 'modified' || !isCodeLang(f.lang)) continue;
    const less = isExample(f.path) ? 30 : 0;
    for (const h of f.hunks) for (const [o, w] of pairLines(h)) {
      if (!o.code?.trim() || o.code === w.code || o.bare !== w.bare || valued.has(w.text) || !/["'`]/.test(w.bare)) continue;
      const x = wordFix(o.text, w.text);
      if (!x) continue;
      const flag = /(?:^|[\s"'`])(--[a-z][a-z0-9-]+)/.exec(w.text);
      const d = [/^\(?(-?[\d.]+)/.exec(x[0]), /^\(?(-?[\d.]+)/.exec(x[1])];
      if (flag && d[0] && d[1] && /default\s*(?:is|:|=)?\s*$/i.test(w.text.slice(0, w.text.lastIndexOf(x[1])))) put(65 - less, 'text', `Default in the ${flag[1]} help text goes from ${d[0][1]} to ${d[1][1]} (${f.short})`, flag[1]);
      else {
        const s = [/["'`]([^"'`]{3,70})["'`]/.exec(o.code)?.[1], /["'`]([^"'`]{3,70})["'`]/.exec(w.code)?.[1]];
        if (/https?:|^[\w./@-]+$/.test(s[1] || '') || !/\s/.test(w.code.trim())) continue;
        const [a, b] = s[0] && s[1] && s[0] !== s[1] ? s : x;
        put(56 - less, 'text', `Changes the text ${quote(a, 70)} to ${quote(b, 70)} (${f.short})`, b);
      }
    }
  }
}

// What happens inside functions that already existed.
function bodySentences(files, put, small) {
  const touched = new Map();
  const valued = new Set(valueChanges(files).map((v) => v.raw));
  for (const f of files) {
    if ((!['code', 'config', 'migration', 'ci'].includes(f.kind)) || f.status === 'added' || f.status === 'removed') continue;
    const less = isExample(f.path) ? 30 : 0;
    for (const h of f.hunks) {
      const pairs = pairLines(h);
      const paired = new Set(pairs.flat());
      const fresh = new Set();
      // Functions that are new here, not ones whose first line was edited.
      const names = (t) => h.lines.filter((l) => l.t === t).map((l) => symbolOf(l.code, f.lang)?.name).filter(Boolean);
      const before = names('-');
      for (const x of names('+')) if (!before.includes(x)) fresh.add(x);
      const same = new Set(pairs.filter(([o, w]) => squash(o.code || '') === squash(w.code || '')).flat());
      h.lines.forEach((l, i) => {
        if (l.t === ' ' || !l.code?.trim() || same.has(l) || symbolOf(l.code, f.lang) || /^\s*@\w/.test(l.code) || /^\s*(import|from|use|using|#include|require)\b/.test(l.code)) return;
        const o = ownerOf(h, i, f.lang);
        const owner = o && !fresh.has(o.name) ? o : null;
        if (o && !owner) return;
        const key = `${f.path}|${owner?.name || ''}`;
        const had = touched.get(key) || { f, owner, add: 0, del: 0 };
        if (l.t === '+') had.add++; else had.del++;
        touched.set(key, had);
        if (l.t !== '+') return;
        const inside = owner ? (owner.type === 'function' ? ` in ${call(owner)}` : ` in ${call(owner)}`) : '';
        const where = inside ? `${inside} (${f.short})` : ` in ${f.short}`;
        const c = conditionOf(l.code);
        if (c && !paired.has(l) && !/^\w*err(or)?\s*!==?\s*(nil|null|undefined)$|:=/i.test(c) && c.length > 4 && c.length < 140 && !/[{(,&|]$/.test(c)) put(64 - less, 'check', `Adds a check${where}: ${tick(c, 110)}`, `${owner?.name || ''} ${c}`);
        const e = ERR.exec(l.code);
        if (e && !h.lines.some((x) => x.t === '-' && x.code.includes(e[2]))) put(67 - less, 'error', `Adds the error ${quote(e[2].replace(/\\(["'`])/g, '$1'), 80)}${where}`, `${owner?.name || ''} ${e[2]}`);
      });
      if (!small) continue;
      for (const [o, w] of pairs) {
        if (!o.code?.trim() || !w.code?.trim() || valued.has(w.text) || (o.bare === w.bare && isCodeLang(f.lang) && /\s/.test(wordFix(o.text, w.text)?.[1] || '')) || endless(o.code) === endless(w.code) || symbolOf(w.code, f.lang) || /^\s*(import|from|use|using|#include|require)\b/.test(w.code)) continue;
        if (tag(o.code) || tag(w.code)) continue;
        const i = h.lines.indexOf(w);
        const owner = ownerOf(h, i, f.lang);
        const where = owner ? `In ${call(owner)} (${f.short})` : `In ${f.short}`;
        const [a, b] = [conditionOf(o.code), conditionOf(w.code)];
        const about = `${owner?.name || ''} ${w.code}`;
        const strip = (s) => s.trim().replace(/[;,{\s]+$/, '');
        if (a && b && a !== b && a.length < 120 && b.length < 120) put(66 - less, 'edit', `${where}, ${tick(a, 110)} becomes ${tick(b, 110)}`, about);
        else if (strip(o.code).length < 75 && strip(w.code).length < 75 && strip(w.code).length > 5) put(57 - less, 'edit', `${where}, ${tick(strip(o.code), 75)} becomes ${tick(strip(w.code), 75)}`, about);
      }
    }
  }
  textSentences(files, put);
  if (small) for (const f of files) {
    if (!['code', 'config', 'migration', 'ci'].includes(f.kind) || f.status !== 'modified') continue;
    const count = new Map();
    for (const h of f.hunks) {
      for (const x of h.lines) count.set(squash(x.text), (count.get(squash(x.text)) || 0) + 1);
    }
    for (const h of f.hunks) {
      const paired = new Set(pairLines(h).flat());
      h.lines.forEach((l, i) => {
        const t = l.code?.trim();
        if (l.t === ' ' || !t || t.length < 6 || t.length > 90 || paired.has(l) || symbolOf(l.code, f.lang) || routeOf(l.code, f.lang) || IF.test(l.code) || !/[A-Za-z]{3}/.test(t)) return;
        // Moved lines, bare strings (Go imports) and errors already quoted above add nothing.
        if (count.get(squash(l.text)) > 1 || /^["'`][^"'`]*["'`],?$/.test(t) || ERR.test(l.code)) return;
        if (/^(import|from|use|using|#include|require|return|export|package|else|end|break|continue)\b|^[)\]}]|[({[]$|=>$/.test(t)) return;
        const near = (k) => { const x = h.lines[i + k]; return x && x.t === l.t && x.code?.trim(); };
        if (near(1) && near(-1)) return; // the middle of a longer block says little on its own
        const o = ownerOf(h, i, f.lang);
        if (o && h.lines.some((x) => x.t !== ' ' && symbolOf(x.code, f.lang)?.name === o.name)) return;
        if (scrap(t) && !/^@\w/.test(t)) return;
        const next = /^@\w/.test(t) || /^#\[/.test(t) ? h.lines.slice(i + 1).find((x) => x.t !== '-' && !/^\s*[@#]/.test(x.text)) : null;
        const target = next?.t === ' ' && next.code.trim().length < 80 ? tick(next.code.replace(/[;{]\s*$/, ''), 60) : o ? call(o) : '';
        const line = tick(t.replace(/[;,]$/, ''), 90);
        const where = f.short;
        put(55 - (isExample(f.path) ? 30 : 0), 'line', target ? `${l.t === '+' ? 'Adds' : 'Removes'} ${line} ${l.t === '+' ? 'to' : 'from'} ${target} (${where})` : `${l.t === '+' ? 'Adds' : 'Removes'} ${line} in ${where}`, `${o?.name || ''} ${t}`);
      });
    }
  }
  for (const f of files) {
    if (f.kind !== 'code' || f.status !== 'modified') continue;
    const side = (t) => f.hunks.flatMap((h) => h.lines.filter((l) => l.t === t && l.code?.trim() && /\w{3}/.test(l.code)));
    const news = side('+');
    const olds = side('-');
    if (olds.length < 2 || olds.length !== news.length || olds.map((l) => squash(l.code)).sort().join('\n') !== news.map((l) => squash(l.code)).sort().join('\n') || f.hunks.reduce((s, h) => s + pairLines(h).length, 0) >= olds.length) continue;
    put(58, 'order', `Changes the order of ${n(news.length, 'line')} in ${f.short}, such as ${tick(news[0].code, 90)}`, news[0].code);
  }
  const list = [...touched.values()].filter((t) => t.owner?.type === 'function').sort((a, b) => b.add + b.del - a.add - a.del);
  const byFile = new Map();
  for (const t of list) byFile.set(t.f, [...(byFile.get(t.f) || []), t]);
  for (const [f, t] of byFile) {
    const plus = t.reduce((s, x) => s + x.add, 0);
    const minus = t.reduce((s, x) => s + x.del, 0);
    put(46 + Math.min(6, (plus + minus) / 20) - (isExample(f.path) ? 30 : 0), 'body', `Changes how ${join(t.map((x) => call(x.owner)))} ${t.length > 1 ? 'work' : 'works'} in ${f.short} (${plus} ${plus === 1 ? 'line' : 'lines'} added, ${minus} removed)`, t.map((x) => x.owner.name).join(' '));
  }
}

function configSentences(files, put) {
  const trigger = { push: 'on push', pull_request: 'on pull requests', schedule: 'on a schedule', workflow_dispatch: 'when started by hand', release: 'on releases' };
  for (const f of files) if (f.kind === 'ci' && f.status === 'modified') for (const h of f.hunks) for (const l of h.lines) {
    const t = l.t !== ' ' && trigger[/^ {2}(\w+):/.exec(l.code)?.[1]];
    if (t && !h.lines.some((x) => x !== l && x.t !== l.t && x.t !== ' ' && x.code.trim() === l.code.trim())) put(70, 'config', `${f.short} ${l.t === '+' ? 'now also runs' : 'no longer runs'} ${t}`);
  }
  const all = new Map();
  const count = new Map();
  for (const f of files) {
    if ((f.kind !== 'config' && f.kind !== 'ci') || f.status !== 'modified') continue;
    for (const h of f.hunks) {
      const old = new Set(h.lines.filter((l) => l.t === '-').map((l) => /^\s*-?\s*["']?([\w.-]+)/.exec(l.code)?.[1]));
      for (const l of h.lines) {
        if (l.t !== '+') continue;
        const env = baseName(f.path).startsWith('.env');
        if (/(^|\/)(locales?|i18n|lang|translations?)\//i.test(f.path) || /\blocales?\b/.test(f.path)) { const w = /[:=]\s*["']?(.{4,120}?)["']?,?\s*$/.exec(l.code); if (w && /en\b|en[-_]/.test(f.path)) put(41, 'words', `Adds the on-screen text ${quote(w[1], 80)} (${f.short})`); continue; }
        const m = /^\s*(?:-\s+)?["']?([A-Za-z_][\w.-]{1,50})["']?\s*(=>|[:=])\s*(\S.{0,80}?)?,?\s*$/.exec(l.code);
        if (!m || old.has(m[1]) || /^(uses|name|run|with|if|id|steps|https?)$/.test(m[1]) || /[{[(|>]$/.test(m[3] || '{')) continue;
        const text = env ? m[1] : `${m[1]}${m[2] === ':' ? ': ' : ' = '}${m[3]}`;
        const k = `${text}|${f.kind}`;
        count.set(k, (count.get(k) || 0) + 1);
        if (!all.has(k)) all.set(k, { f, text });
      }
    }
  }
  const by = new Map();
  for (const [k, v] of all) by.set(v.f, [...(by.get(v.f) || []), { ...v, times: count.get(k) }]);
  for (const [f, list] of by) {
    const one = list.map((x) => `${tick(x.text, 60)}${x.times > 1 ? ` (${x.times} places)` : ''}`);
    put(f.kind === 'ci' ? 58 : 63, 'config', `Adds the ${list.length > 1 ? 'settings' : 'setting'} ${join(one, 3)} in ${f.short}`, list.map((x) => x.text).join(' '));
  }
}

function fileSentences(files, put) {
  const what = { test: 'test file', docs: 'document', config: 'config file', ci: 'CI workflow', migration: 'migration', asset: 'asset', code: 'file', deps: 'file' };
  const add = files.filter((f) => f.status === 'added' && f.kind !== 'lock' && f.kind !== 'generated');
  const gone = files.filter((f) => f.status === 'removed' && f.kind !== 'lock' && f.kind !== 'generated');
  const code = (l) => l.filter((f) => f.kind === 'code' || f.kind === 'config' || f.kind === 'ci');
  const inside = (f, t) => {
    const s = f.hunks.flatMap((h) => h.lines.filter((l) => l.t === t).map((l) => ({ s: symbolOf(l.code, f.lang), d: indentOf(l.text), pub: /\b(export|pub|public|func\s+(?:\([^)]*\)\s*)?[A-Z])/.test(l.code) })).filter((x) => x.s));
    const top = s.filter((x) => x.d === Math.min(...s.map((y) => y.d)));
    return [...new Set((top.some((x) => x.pub) ? top.filter((x) => x.pub) : top).map((x) => call(x.s)))];
  };
  const base = (l) => (l.every((f) => isExample(f.path)) ? 45 : 76);
  const a = code(add);
  if (a.length && a.length <= 2) for (const f of a) {
    const syms = inside(f, '+');
    const trig = f.kind === 'ci' && /\/workflows\//.test(f.path) ? workflowTrigger(f) : '';
    put(base([f]), 'file', `Adds the new ${f.additions ? `${what[f.kind]} ${f.short} (${n(f.additions, 'line')})` : `file ${f.short}`}${syms.length ? ` with ${join(syms)}` : ''}${trig}`, `${f.path} ${syms.join(' ')}`);
  } else if (a.length) put(base(a), 'file', `Adds ${a.length} new files: ${join([...a].sort((x, y) => y.additions - x.additions).map((f) => f.short))}`, a.map((f) => f.path).join(' '));
  const g = code(gone);
  if (g.length && g.length <= 2) for (const f of g) { const syms = inside(f, '-'); put(base([f]) - 2, 'filegone', `Deletes ${f.short}${f.deletions ? ` (${n(f.deletions, 'line')})` : ''}${syms.length ? `, which held ${join(syms)}` : ''}`, `${f.path} ${syms.join(' ')}`); } else if (g.length) put(base(g) - 2, 'filegone', `Deletes ${g.length} files (${n(g.reduce((s, f) => s + f.deletions, 0), 'line')}): ${join([...g].sort((x, y) => y.deletions - x.deletions).map((f) => f.short))}`, g.map((f) => f.path).join(' '));
  const moved = files.filter((f) => f.status === 'renamed' && f.oldPath);
  const folder = (p) => clean(p.slice(0, Math.max(0, p.lastIndexOf('/'))) || 'the top folder', 60);
  if (moved.length === 1) {
    const f = moved[0];
    const same = baseName(f.path) === baseName(f.oldPath);
    put(64, 'rename', same ? `Moves ${f.short} from ${folder(f.oldPath)} to ${folder(f.path)}` : `Renames ${clean(baseName(f.oldPath), 60)} to ${clean(baseName(f.path), 60)}`, f.path);
  } else if (moved.length) put(62, 'rename', `Moves or renames ${moved.length} files, such as ${clean(baseName(moved[0].oldPath), 50)} to ${clean(moved[0].path, 70)}`);
  const pics = files.filter((f) => f.kind === 'asset' && f.status !== 'renamed'); // a move is told above, and it replaces nothing
  if (pics.length) put(38, 'asset', pics.length === 1 ? `${{ added: 'Adds', removed: 'Deletes' }[pics[0].status] || 'Replaces'} the file ${pics[0].short}` : `${pics.every((f) => f.status === pics[0].status) && { added: 'Adds', removed: 'Deletes' }[pics[0].status] || 'Changes'} ${pics.length} images or other binary files`);
}

function workflowTrigger(f) {
  const t = f.hunks.flatMap((h) => h.lines.map((l) => l.code)).slice(0, 40).join('\n');
  const m = /^on:\s*(?:\[([^\]]+)\]|(\w+)\s*$|\n((?:\s+.*\n?)+))/m.exec(t);
  if (!m) return '';
  const names = (m[1] || m[2] || m[3] || '').match(/\b(push|pull_request_target|pull_request|schedule|workflow_dispatch|release|workflow_run|issues|issue_comment)\b/g);
  const say = { push: 'on push', pull_request: 'on pull requests', pull_request_target: 'on pull requests with secrets', schedule: 'on a schedule', workflow_dispatch: 'by hand', release: 'on releases', workflow_run: 'after another workflow', issues: 'on issues', issue_comment: 'on comments' };
  return names ? `, which runs ${join(names.map((x) => say[x]))}` : '';
}

function testSentences(files, put, only) {
  const plus = [];
  const minus = new Set();
  const changed = [];
  for (const f of files) {
    if (f.kind !== 'test' || !isCodeLang(f.lang)) continue;
    changed.push(f);
    for (const h of f.hunks) h.lines.forEach((l, i) => {
      if (l.t === ' ') return;
      const t = testName(l.code, f.lang);
      if (!t || (f.lang === 'rust' && !/#\[(?:\w+::)?test/.test(h.lines[i - 1]?.text || '')) || ((f.lang === 'java' || f.lang === 'kotlin') && !/@(?:Test|ParameterizedTest)/.test((h.lines[i - 1]?.text || '') + (h.lines[i - 2]?.text || '')))) return;
      if (l.t === '+') plus.push(t); else minus.add(t);
    });
  }
  const news = [...new Set(plus)].filter((t) => !minus.has(t));
  const gone = [...minus].filter((t) => !plus.includes(t));
  const base = only ? 80 : 44;
  if (news.length === 1 && gone.length === 1) put(base, 'test', `Rewrites the test ${quote(gone[0], 70)} as ${quote(news[0], 70)}`, news[0]);
  else if (news.length) put(base, 'test', `Adds ${n(news.length, 'test')}: ${join(news.map((t) => quote(t, 70)), 2)}`, news.join(' '));
  else if (changed.length && !gone.length) put(base - 14, 'test', `Updates the tests in ${join(changed.map((f) => f.short))}`);
  if (gone.length > news.length) put(base + 2, 'test', `Removes ${n(gone.length, 'test')}: ${join(gone.map((t) => quote(t, 70)), 2)}`);
}

function wordFix(o, w) {
  const a = o.split(/(\s+)/);
  const b = w.split(/(\s+)/);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const x = a.slice(s, a.length - e).join('').trim();
  const y = b.slice(s, b.length - e).join('').trim();
  return x && y && x.length < 50 && y.length < 60 ? [x, y] : null;
}

function docSentences(files, put, only) {
  const docs = files.filter((f) => f.kind === 'docs');
  if (!docs.length) return;
  const base = only ? 86 : 32;
  const names = join(docs.map((f) => f.short));
  const heads = [];
  const fixes = [];
  let lines = 0;
  for (const f of docs) for (const h of f.hunks) {
    const pairs = pairLines(h);
    lines += h.lines.filter((l) => l.t !== ' ').length;
    for (const l of h.lines) {
      const m = l.t === '+' && /^#{1,4}\s+(.{2,80})$/.exec(l.text);
      if (m && !h.lines.some((x) => x.t === '-' && x.text.startsWith('#'))) heads.push(m[1]);
    }
    for (const [o, w] of pairs) { const x = wordFix(o.text, w.text); if (x) { const end = /[.,;:]$/; if (end.test(x[0]) && x[0].at(-1) === x[1].at(-1)) { x[0] = x[0].slice(0, -1); x[1] = x[1].slice(0, -1); } fixes.push([...x, f]); } }
  }
  const lead = only ? 'Docs only: ' : '';
  const cap = (s) => (lead ? lead + s[0].toLowerCase() + s.slice(1) : s);
  if (fixes.length && lines <= 6) { const [a, b, f] = fixes[0]; put(base, 'docs', cap(`Changes ${quote(a, 50)} to ${quote(b, 60)} in ${f.short}`)); } else if (heads.length) put(base, 'docs', cap(`Adds the ${heads.length > 1 ? 'sections' : 'section'} ${join(heads.map((x) => quote(x, 50)))} to ${names}`), heads.join(' '));
  else {
    const plus = docs.reduce((s, f) => s + f.additions, 0);
    const minus = docs.reduce((s, f) => s + f.deletions, 0);
    put(base, 'docs', cap(minus > plus * 2 && minus > 3 ? `Cuts ${n(minus, 'line')} from ${names}${plus ? ` and adds ${plus}` : ''}` : `Updates ${names} (${plus} ${plus === 1 ? 'line' : 'lines'} added, ${minus} removed)`));
    if (only) {
      const first = (t) => docs.flatMap((f) => f.hunks.flatMap((h) => h.lines)).find((l) => l.t === t && /[A-Za-z]{3}.*\s.*[A-Za-z]{3}/.test(l.text) && !/^\s*(```|\||<)/.test(l.text));
      const say = (l) => quote(l.text.replace(/^[\s#>*-]+/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`_]{1,3}/g, ''), 110);
      const gone = minus > plus ? first('-') : null;
      if (gone) put(base - 3, 'docs2', `No longer says: ${say(gone)}`);
      const fresh = first('+');
      if (fresh) put(base - 4, 'docs3', `New text: ${say(fresh)}`);
    }
  }
}

function quietSentences(files, put) {
  const live = files.filter((f) => f.kind === 'code' && f.status === 'modified' && f.hunks.length);
  const comments = live.filter((f) => f.hunks.every((h) => h.lines.every((l) => l.t === ' ' || !l.code?.trim())));
  const space = live.filter((f) => !comments.includes(f) && squash(f.hunks.flatMap((h) => h.lines.filter((l) => l.t === '-').map((l) => l.text)).join('')) === squash(f.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+').map((l) => l.text)).join('')));
  const all = (l) => l.length && l.length === files.length;
  if (comments.length) put(all(comments) ? 90 : 34, 'comments', `Only comments change in ${join(comments.map((f) => f.short))}`);
  if (space.length) put(all(space) ? 90 : 34, 'space', `Only spacing or line breaks change in ${join(space.map((f) => f.short))}`);
}

function fallback(files) {
  const f = [...files].sort((a, b) => b.additions + b.deletions - a.additions - a.deletions);
  if (!f.length) return 'This commit changes no files';
  const missing = f.every((x) => x.patchMissing || x.binary || !x.hunks.length);
  if (f.length === 1) return `Changes ${clean(f[0].path, 90)} (${n(f[0].additions, 'line')} added, ${f[0].deletions} removed)${missing && f[0].patchMissing ? '; the diff is too big for GitHub to show' : ''}`;
  const top = new Map();
  for (const x of f) { const d = x.path.split('/').slice(0, 2).join('/'); top.set(d, (top.get(d) || 0) + 1); }
  const [dir, many] = [...top].sort((a, b) => b[1] - a[1])[0];
  return many > 1 && many >= f.length / 2 && f.length > 4 ? `Touches ${f.length} files, ${many === f.length ? 'all' : 'mostly'} in ${clean(dir, 60)}/` : `Touches ${f.length} files, mainly ${join(f.map((x) => x.short))}`;
}

const LANGS = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
/** "locales/pt-BR/app.json", "l10n/sv.js" and "locales/doorkeeper.pt-BR.yml" are translations. English is where new texts are born, so it isn't. */
function languageOf(path) {
  const m = /(?:^|\/)(?:locales?|l10n|i18n|translations?|lang)\/(.+)$/i.exec(path); if (!m) return null;
  for (const x of [m[1].split('/')[0], ...m[1].split('/').pop().split('.').slice(0, -1)].filter((s) => /^[a-z]{2,3}(?:[-_@][A-Za-z]{2,4})?$/.test(s))) {
    try { const name = LANGS.of(x.replace(/[_@]/, '-')); if (name) return /^English/.test(name) || /^en\b/.test(x) ? null : name; } catch { /* not a language */ }
  }
  return null;
}

// 1 to 5 sentences, most telling first.
export function describeChanges(data) {
  const names = new Map(data.files.map((f) => [f, languageOf(f.path)])), langs = [...new Set([...names.values()].filter(Boolean))];
  if (langs.length < 3) return describe(data);
  // a translation update: which languages, not forty foreign words
  const rest = data.files.filter((f) => !names.get(f)), all = (x) => data.files.every((f) => !names.get(f) || f.status === x);
  const of = `${all('removed') ? 'Removes the' : all('added') ? 'Adds' : 'Updates the'} translations for ${langs.length} languages: ${join(langs)}`;
  return rest.length ? [of, ...describe({ ...data, files: rest })].slice(0, 5) : [of];
}

function describe(data) {
  const { files } = data;
  const out = [];
  const topic = new Set(words((data.title || '').replace(/[^\w$]+/g, '_')).filter((w) => w.length > 3 && !/^(this|that|with|from|into|when|update|change|remove|added|adds|support|make|using)$/.test(w)));
  const put = (score, group, text, about = '') => {
    if (!text || !Number.isFinite(score)) return;
    const hit = topic.size && about && !(group === 'test' && score < 60) ? words(String(about).slice(0, 600).replace(/[^\w$]+/g, '_')).some((w) => topic.has(w) || topic.has(w.replace(/s$/, '')) || topic.has(`${w}s`)) : false;
    out.push({ score: score + (hit ? 9 : 0), group, text: text.replace(/\s+/g, ' ').trim(), i: out.length });
  };
  const kinds = new Set(files.map((f) => f.kind));
  const just = (...k) => [...kinds].every((x) => k.includes(x));
  const lines = files.filter((f) => f.kind === 'code').reduce((s, f) => s + f.additions + f.deletions, 0);
  databaseSentences(files, put);
  routeSentences(files, put);
  valueSentences(files, put);
  settingSentences(files, put);
  runtimeSentences(files, put);
  if (!out.length) for (const f of files) {
    if (f.kind !== 'migration' || f.status !== 'added') continue;
    const s = f.hunks.flatMap((h) => h.lines.map((l) => l.t === '+' && symbolOf(l.code, f.lang))).find((x) => x?.type === 'function' && !/^(up|down|change)$/.test(x.name));
    put(70, 'database', `Adds the database migration ${f.short}${s ? ` (${call(s)})` : ''}`, f.path);
  }
  symbolSentences(files, put);
  fileSentences(files, put);
  dependencySentences(files, put, just('deps', 'lock', 'ci', 'config'));
  configSentences(files, put);
  bodySentences(files, put, lines <= 40);
  const edited = files.filter((f) => f.status !== 'renamed' || f.additions || f.deletions); // a file that only moved was not updated
  testSentences(edited, put, just('test'));
  docSentences(edited, put, just('docs'));
  quietSentences(files, put);

  out.sort((a, b) => b.score - a.score || a.i - b.i);
  const picked = [];
  const per = {};
  const limit = { database: 3, value: 3, route: 2, deps: 3, added: 2, gone: 2, file: 2, filegone: 2, check: 2, error: 1, edit: 2, line: 2, body: 1, config: 2, signature: 2 };
  for (const s of out) {
    if (picked.length >= 5) break;
    if ((per[s.group] || 0) >= (limit[s.group] || 1) || picked.some((p) => p.text === s.text)) continue;
    // Details of weak interest are noise beside a clear story.
    if (picked.length >= 3 && s.score < 45) continue;
    // "Changes how x() works" says little: only when nothing better is known.
    if (s.group === 'body' && picked.some((p) => !['test', 'docs', 'asset', 'words'].includes(p.group))) continue;
    if (s.group === 'filegone' && per.gone) continue;
    per[s.group] = (per[s.group] || 0) + 1;
    picked.push(s);
  }
  const res = picked.map((p) => p.text);
  if (!res.length) res.push(fallback(files));
  else if (files.length > 12 && res.length < 5) res.push(fallback(files));
  return res;
}
