// Reads dependency lists in the common languages and says which packages moved.
import { baseName } from './lang.js';

const JSON_SKIP = /^(version|node|npm|yarn|pnpm|bun|packageManager|name|main|module|types|type|license|browser|engines|vscode|php|description|homepage|url|email|test|build|start|lint|dev|\$schema)$/;
const DEVISH = /^(@types\/|@typescript-eslint\/|eslint|prettier|vitest|@vitest|jest|mocha|chai$|nyc$|c8$|supertest|typescript$|husky|lint-staged|@testing-library\/|pytest|ruff$|black$|mypy|rubocop|rspec|tsx$|nodemon|playwright|@playwright)/;
const versionish = (v) => v.length < 120 && (/^[\^~<>=v!\s]*\d[\w.*+\-|<>=~^\s,]*$/.test(v) || /^(latest|next|\*|(workspace|catalog|npm|git|git\+\w+|https?|github|file|link):.*)$/.test(v) || /^[\w-]+\/[\w.-]+(#.+)?$/.test(v));

function section(hunk, i) {
  for (let b = i; b >= 0; b--) {
    if (hunk.lines[b].t === '-' && b !== i) continue;
    const t = hunk.lines[b].text;
    const m = /^\s{0,8}"(\w+)"\s*:\s*\{\s*$/.exec(t) || /^\s*\[([^\]]+)\]\s*$/.exec(t);
    if (m) return m[1];
  }
  return '';
}

function read(file, hunk, i) {
  const t = hunk.lines[i].text;
  if (t.length > 500) return null;
  const b = baseName(file.path).toLowerCase();
  let m;
  if (b === 'package.json' || b === 'composer.json') {
    m = /^\s*"([^"]{1,100})"\s*:\s*"([^"]{1,200})"/.exec(t);
    if (!m || JSON_SKIP.test(m[1]) || !versionish(m[2])) return null;
    const s = section(hunk, i);
    if (s && !/dependencies|require|overrides|resolutions|catalog/i.test(s)) return null;
    return { name: m[1], ver: m[2], dev: /dev|peer/i.test(s) || DEVISH.test(m[1]), odd: /^(git|https?:|github:)|^[\w-]+\/[\w.-]+/.test(m[2]) };
  }
  if (/^(requirements|constraints)|^pyproject\.toml$|^setup\.(py|cfg)$|^pipfile$/.test(b)) {
    if (/^\s*#/.test(t)) return null;
    m = /^\s*["']?([A-Za-z][\w.-]{1,60})(?:\[[\w, -]*\])?\s*([=~!<>]=?=?\s*\d[\w.*]*(?:\s*,\s*[=~!<>]=?=?\s*[\w.*]+){0,4})/.exec(t);
    if (m && /^([=~!<>]=|[<>])/.test(m[2])) return { name: m[1], ver: m[2].trim(), dev: DEVISH.test(m[1]) || /dev|test|lint/i.test(section(hunk, i)) || /dev|test/.test(b), skip: /^(python|requires-python)$/i.test(m[1]) };
    const s = section(hunk, i);
    if (/depend|packages/i.test(s) && (m = /^\s*([A-Za-z][\w.-]{1,60})\s*=\s*(?:"([\^~<>=\d][^"]*)"|\{[^}]*version\s*=\s*"([^"]+)")/.exec(t))) return { name: m[1], ver: m[2] || m[3], dev: /dev|test/i.test(s), skip: m[1] === 'python' };
    if (/^requirements/.test(b) && (m = /^\s*([A-Za-z][\w.-]{1,60})\s*$/.exec(t))) return { name: m[1], ver: '', dev: false };
    if (/^requirements/.test(b) && (m = /^\s*(?:-e\s+)?(?:([\w.-]+)\s*@\s*)?git\+\S{1,200}\/([\w-]+)(?:\.git)?(?:@([\w.-]+))?/.exec(t))) return { name: m[1] || m[2], ver: m[3] || 'git', odd: !/^[0-9a-f]{40}$/.test(m[3] || '') };
    return null;
  }
  if (b === 'go.mod') {
    m = /^\s*(?:require\s+)?([\w-]+(?:\.[\w-]+)+(?:\/[\w.~-]+)*)\s+(v\d[\w.+-]*)(\s*\/\/\s*indirect)?/.exec(t);
    return m ? { name: m[1], ver: m[2], indirect: Boolean(m[3]) } : null;
  }
  if (b === 'cargo.toml') {
    const s = section(hunk, i);
    if (s && !/dependencies/.test(s)) return null;
    m = /^\s*([A-Za-z][\w-]{0,60})\s*=\s*(?:"([\^~<>=\d][^"]*)"|\{[^}]*\bversion\s*=\s*"([^"]+)")/.exec(t);
    if (m && !/^(version|edition|rust-version|resolver)$/.test(m[1])) return { name: m[1], ver: m[2] || m[3], dev: /dev-/.test(s) };
    m = /^\s*([A-Za-z][\w-]{0,60})\s*=\s*\{[^}]*\bgit\s*=\s*"/.exec(t);
    return m ? { name: m[1], ver: 'git', odd: !/\brev\s*=/.test(t) } : null;
  }
  if (b === 'gemfile' || b.endsWith('.gemspec')) {
    m = /^\s*(?:gem|\w+\.add_(?:runtime_|development_)?dependency)\s*\(?\s*["']([\w-]+)["'](?:\s*,\s*["']([^"']+)["'])?/.exec(t);
    return m ? { name: m[1], ver: m[2] || '', dev: /development/.test(t) || DEVISH.test(m[1]), odd: /\bgit(?:hub)?:/.test(t) && !/\bref:/.test(t) } : null;
  }
  if (b === 'pom.xml') {
    m = /<version>([\w.-]+)<\/version>/.exec(t);
    if (m) {
      for (let k = i - 1; k >= 0 && k > i - 6; k--) { const a = /<artifactId>([\w.-]+)<\/artifactId>/.exec(hunk.lines[k].text); if (a) return { name: a[1], ver: m[1] }; }
      return null;
    }
    m = /<([\w-]+(?:\.[\w-]+)*)\.version>([\w.-]+)<\//.exec(t);
    return m && m[1] !== 'java' ? { name: m[1], ver: m[2] } : null;
  }
  if (/\.gradle(\.kts)?$/.test(b)) {
    m = /["'][\w.-]+:([\w.-]+):(\d[\w.-]*)["']/.exec(t) || /\bid\s*\(?\s*["']([\w.-]+)["']\s*\)?\s*version\s*["']([\w.-]+)["']/.exec(t);
    return m ? { name: m[1], ver: m[2], dev: /\btest\w*(?:Implementation|Runtime)/i.test(t) } : null;
  }
  if (b === 'libs.versions.toml') return (m = /^\s*([\w-]+)\s*=\s*"(\d[\w.-]*)"/.exec(t)) ? { name: m[1], ver: m[2] } : null;
  if (b.endsWith('.csproj') || b === 'directory.packages.props') return (m = /<Package(?:Reference|Version)\s+Include="([\w.-]+)"\s+Version="([^"]+)"/.exec(t)) ? { name: m[1], ver: m[2] } : null;
  if (b === 'mix.exs') return (m = /\{:(\w+),\s*"([^"]+)"/.exec(t)) ? { name: m[1], ver: m[2] } : null;
  if (b === '.pre-commit-config.yaml') {
    m = /^\s*rev:\s*["']?([\w.-]+)["']?(?:\s*#\s*(?:frozen:\s*)?(v?[\d.]+))?/.exec(t);
    if (!m) return null;
    for (let k = i - 1; k >= 0 && k > i - 6; k--) { const r = /repo:\s*\S*\/([\w.-]+)/.exec(hunk.lines[k].text); if (r) return { name: r[1], ver: m[2] || m[1], dev: true, action: true }; }
    return null;
  }
  if (file.kind === 'ci' && (m = /\buses:\s*["']?([\w.-]+\/[\w./-]+)@([\w./-]+)["']?(?:\s*#\s*(?:tag=)?(v?\d[\w.]*))?/.exec(t))) return { name: m[1], ver: m[3] || m[2], action: true };
  if (/^dockerfile/.test(b) && (m = /^\s*FROM\s+(?:--platform=\S+\s+)?([\w./-]+):([\w.-]+)/i.exec(t))) return { name: `${m[1]} image`, ver: m[2], action: true };
  return null;
}

const parts = (v) => (/(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(v) || []).slice(1).map((x) => +(x || 0));
const isHash = (v) => /^[0-9a-f]{7,40}$/.test(v) && !/^\d+$/.test(v);
const tidy = (v) => { const s = v.replace(/^[\^~=\s]+(?=v?\d)/, '').replace(/^v(?=\d)/, ''); return isHash(s) ? s.slice(0, 7) : s; };

const seen = new WeakMap();
// [{ name, type: 'add'|'remove'|'up'|'down', from, to, major, dev, indirect, action, odd, file, line, raw }]
export function dependencyChanges(files) {
  if (seen.has(files)) return seen.get(files);
  const out = new Map();
  for (const f of files) {
    if (f.kind !== 'deps' && f.kind !== 'ci' && !/^(\.pre-commit-config\.yaml|dockerfile.*)$/i.test(baseName(f.path))) continue;
    if (f.status === 'added' || f.status === 'removed') continue;
    const olds = new Map();
    const news = new Map();
    const still = new Set();
    for (const h of f.hunks) h.lines.forEach((l, i) => {
      const d = read(f, h, i);
      if (!d || d.skip) return;
      if (l.t === ' ') still.add(d.name);
      else (l.t === '-' ? olds : news).set(d.name, { ...d, line: l.n, raw: l.text });
    });
    const put = (c) => {
      const key = `${c.name}|${c.type}`;
      const had = out.get(key);
      if (!had) out.set(key, { ...c, file: f });
      else if (!c.dev) had.dev = false;
    };
    for (const [name, n] of news) {
      const o = olds.get(name);
      if (!o) { if (!still.has(name)) put({ ...n, type: 'add', from: '', to: tidy(n.ver) }); continue; }
      if (o.ver === n.ver) continue;
      const a = parts(o.ver);
      const b = parts(n.ver);
      const hashes = isHash(n.ver) || isHash(o.ver);
      let way = 0;
      for (let i = 0; i < 3 && !way; i++) way = Math.sign((b[i] || 0) - (a[i] || 0));
      put({ ...n, type: hashes || way >= 0 ? 'up' : 'down', from: tidy(o.ver), to: tidy(n.ver), major: !hashes && a.length > 0 && b.length > 0 && b[0] > a[0] && b[0] < 1000 });
    }
    for (const [name, o] of olds) if (!news.has(name) && !still.has(name)) put({ ...o, type: 'remove', from: tidy(o.ver), to: '' });
  }
  // A package that moved between lists is not new.
  for (const [k, c] of [...out]) if (c.type === 'add' && out.has(`${c.name}|remove`)) { out.delete(k); out.delete(`${c.name}|remove`); }
  const res = [...out.values()];
  seen.set(files, res);
  return res;
}
