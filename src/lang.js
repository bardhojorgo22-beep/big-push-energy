// Small helpers to tell code from comments and strings, in one linear pass per line.
// This is not a parser. It only has to be right often enough to keep the rules quiet on comments.

const EXT = {
  js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js', vue: 'js', svelte: 'js', astro: 'js',
  py: 'py', pyi: 'py', go: 'go', rs: 'rust', rb: 'ruby', rake: 'ruby', gemspec: 'ruby', java: 'java', kt: 'kotlin', kts: 'kotlin',
  scala: 'java', cs: 'java', swift: 'swift', c: 'c', h: 'c', cc: 'c', cpp: 'c', cxx: 'c', hpp: 'c', hh: 'c', m: 'c', mm: 'c',
  php: 'php', ex: 'elixir', exs: 'elixir', sh: 'sh', bash: 'sh', zsh: 'sh', fish: 'sh', ps1: 'sh', sql: 'sql', lua: 'lua',
  yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'toml', cfg: 'toml', conf: 'toml', env: 'toml', properties: 'toml', json: 'json', jsonc: 'json', json5: 'json',
  tf: 'tf', hcl: 'tf', tfvars: 'tf', css: 'css', scss: 'css', less: 'css', html: 'html', htm: 'html', xml: 'html', haml: 'html', slim: 'html', erb: 'html', ejs: 'html', svg: 'html',
  gradle: 'java', dart: 'java', zig: 'c', prisma: 'js', proto: 'java', graphql: 'yaml', nix: 'yaml', pl: 'py', r: 'py',
  md: 'text', mdx: 'text', rst: 'text', txt: 'text', adoc: 'text',
};
const CODE_LANGS = new Set(['js', 'py', 'go', 'rust', 'ruby', 'java', 'kotlin', 'swift', 'c', 'php', 'elixir', 'sh', 'sql', 'lua']);

export function baseName(path) { return path.slice(path.lastIndexOf('/') + 1); }

export function langOf(path) {
  const b = baseName(path).toLowerCase();
  if (/^(docker|container)file/.test(b)) return 'sh';
  if (/^(gemfile|rakefile|podfile|vagrantfile|brewfile)$/.test(b)) return 'ruby';
  if (b === 'makefile' || b === 'justfile') return 'sh';
  if (b.startsWith('.env')) return 'toml';
  if (b === 'go.mod') return 'go';
  const dot = b.lastIndexOf('.');
  return dot < 0 ? 'other' : EXT[b.slice(dot + 1)] || 'other';
}
export const isCodeLang = (lang) => CODE_LANGS.has(lang);

const HASH = new Set(['py', 'ruby', 'sh', 'yaml', 'toml', 'tf', 'elixir', 'php', 'other']);
const SLASH = new Set(['js', 'go', 'rust', 'java', 'kotlin', 'swift', 'c', 'php', 'tf', 'json']);
const BLOCK = new Set(['js', 'go', 'rust', 'java', 'kotlin', 'swift', 'c', 'php', 'tf', 'css', 'sql', 'json']);
const DASH = new Set(['sql', 'lua']);
const WORD = /[\w$]/;

// One line in, { code, bare, state } out. code: comments removed. bare: string contents removed too.
function scan(text, lang, state) {
  let code = '';
  let bare = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    if (state === '/*' || state === '<!--') {
      const close = state === '/*' ? '*/' : '-->';
      const end = text.indexOf(close, i);
      if (end < 0) return { code, bare, state };
      i = end + close.length;
      state = '';
      continue;
    }
    if (state === '"""' || state === "'''") {
      const end = text.indexOf(state, i);
      if (end < 0) return { code, bare, state };
      i = end + 3;
      state = '';
      continue;
    }
    const c = text[i];
    const two = text.substr(i, 2);
    if (BLOCK.has(lang) && two === '/*') { state = '/*'; i += 2; continue; }
    if (SLASH.has(lang) && two === '//' && text[i - 1] !== ':') break;
    if (DASH.has(lang) && two === '--') break;
    if ((lang === 'html' || lang === 'js') && c === '<' && text.startsWith('<!--', i)) { state = '<!--'; i += 4; continue; }
    if (c === '#' && HASH.has(lang) && (i === 0 || /\s/.test(text[i - 1]) || lang === 'py') && !(lang === 'php' && text[i + 1] === '[')) break;
    if (lang === 'py' && (text.startsWith('"""', i) || text.startsWith("'''", i))) {
      const q = text.substr(i, 3);
      // A docstring stands alone on its line; a string being assigned or passed is data and stays visible.
      const alone = !code.trim() || /^[rRuUbBfF]+$/.test(code.trim());
      const end = text.indexOf(q, i + 3);
      if (alone) {
        if (end < 0) return { code: '', bare: '', state: q };
        i = end + 3;
        continue;
      }
      code += text.slice(i, end < 0 ? n : end + 3);
      bare += '""';
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      if (c === "'" && (lang === 'rust' || lang === 'html' || (i > 0 && WORD.test(text[i - 1]) && lang !== 'py' && lang !== 'php'))) {
        const ch = /^'(?:\\.|[^\\'])'/.exec(text.substr(i, 5));
        if (!ch) { code += c; bare += ' '; i++; continue; }
      }
      let j = i + 1;
      while (j < n && text[j] !== c) j += text[j] === '\\' && lang !== 'sql' ? 2 : 1;
      const stop = Math.min(j + 1, n);
      code += text.slice(i, stop);
      bare += c + c;
      i = stop;
      continue;
    }
    code += c;
    bare += c;
    i++;
  }
  return { code, bare, state };
}

// Does this side of the hunk begin inside a block comment or a docstring?
function startState(lines, lang) {
  if (BLOCK.has(lang)) {
    for (const l of lines) {
      const open = l.text.indexOf('/*');
      const close = l.text.indexOf('*/');
      if (close >= 0 && (open < 0 || close < open)) return '/*';
      if (open >= 0) return '';
    }
  }
  if (lang === 'py') {
    let before = '';
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].text.trim();
      const q = t.indexOf('"""');
      if (q >= 0) {
        // Code right after a bare """ means that one closed the text, not opened it.
        const after = lines.slice(i + 1).find((l) => l.text.trim())?.text.trim() || '';
        const codeNext = /^(?:return|def|class|if|for|with|raise|self\.|@\w|async def|[\w.]+\s*(?:=|\())/.test(after);
        const opensAfterBlock = before ? /[:(,=]$/.test(before) : !codeNext;
        return (t === '"""' && !opensAfterBlock) || (q > 0 && t.endsWith('"""') && t.indexOf('"""') === t.length - 3 && !/[=(,rfbu]\s*$/i.test(t.slice(0, q)) && !opensAfterBlock) ? '"""' : '';
      }
      if (t) before = t;
    }
  }
  return '';
}

const RULE_WIDTH = 600; // rules look at this much of a line; people do not write longer ones

// Adds .code and .bare to every line of a hunk, for the old and new side separately.
export function annotate(hunk, lang) {
  for (const side of ['-', '+']) {
    const lines = hunk.lines.filter((l) => l.t === ' ' || l.t === side);
    let state = startState(lines, lang);
    for (const l of lines) {
      const text = l.text.length > RULE_WIDTH ? l.text.slice(0, RULE_WIDTH) : l.text;
      const r = scan(text, lang, state);
      state = r.state;
      let { code, bare } = r;
      if (BLOCK.has(lang) && /^\s*\*(\s|$)/.test(text)) { code = ''; bare = ''; }
      if (l.t === side || side === '+') { l.code = code; l.bare = bare; }
    }
  }
}

export const indentOf = (s) => { let i = 0; while (s[i] === ' ' || s[i] === '\t') i++; return i; };

const NOT_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'else', 'do', 'await', 'new', 'throw', 'super', 'typeof', 'with', 'elif', 'sizeof', 'defined', 'match', 'loop', 'try', 'case', 'using', 'lock', 'foreach', 'when', 'in', 'of', 'expect', 'it', 'test', 'describe', 'beforeEach', 'afterEach']);
const params = (s) => {
  const open = s.indexOf('(');
  if (open < 0) return null;
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')' && --d === 0) return s.slice(open + 1, i).trim();
  }
  return null;
};

// The function, class or type that a line of code declares, or null.
export function symbolOf(code, lang) {
  if (!code || code.length > 500) return null;
  let m;
  const s = code.trim();
  const fn = (name, from = s) => (NOT_NAMES.has(name) ? null : { type: 'function', name, params: params(from) });
  const ty = (type, name) => ({ type: type === 'struct' || type === 'record' || type === 'object' ? 'type' : type, name, params: null });
  switch (lang) {
    case 'js':
      if ((m = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/.exec(s))) return fn(m[1], s.slice(m[0].length));
      if ((m = /^(?:export\s+)?(?:const|let|var)\s+([\w$]+)(?:\s*:\s*[^=]+)?\s*=\s*(?:async\s*)?(?:function\b|\(|[\w$]+\s*=>)/.exec(s)) && (/=>/.test(s) || /function\b/.test(s) || /\(\s*$/.test(s) || /\(\{?\s*$/.test(s))) {
        const rest = s.slice(s.indexOf('=') + 1).trim();
        return fn(m[1], rest);
      }
      if ((m = /^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(class|interface|enum)\s+([\w$]+)/.exec(s))) return ty(m[1], m[2]);
      if ((m = /^(?:export\s+)?type\s+([\w$]+)\s*(?:<[^=]*)?=/.exec(s))) return ty('type', m[1]);
      if ((m = /^(model|enum)\s+(\w+)\s*\{$/.exec(s))) return ty('type', m[2]);
      if (/^\s/.test(code) && (m = /^(?:(?:public|private|protected|static|async|override|get|set)\s+)*\*?(#?[\w$]+)\s*(?:<[^(]*>)?\(/.exec(s)) && /\{$/.test(s) && !/=>/.test(s.slice(0, m[0].length)) && params(s) !== null && /^\)\s*(?::[^{]*)?\{$/.test(s.slice(s.indexOf('(') + params(s).length + 1).replace(/^\s*/, ''))) return fn(m[1]);
      return null;
    case 'py':
      if ((m = /^(?:async\s+)?def\s+(\w+)/.exec(s))) return fn(m[1]);
      if ((m = /^class\s+(\w+)/.exec(s))) return ty('class', m[1]);
      return null;
    case 'go':
      if ((m = /^func\s+(?:\([^)]*\)\s*)?(\w+)/.exec(s))) return fn(m[1], s.slice(m[0].length));
      if ((m = /^type\s+(\w+)\s+(?:struct|interface|func)\b/.exec(s))) return ty('type', m[1]);
      return null;
    case 'rust':
      if ((m = /^(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|const|unsafe|extern(?:\s+"[^"]*")?)\s+)*fn\s+(\w+)/.exec(s))) return fn(m[1]);
      if ((m = /^(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|union)\s+(\w+)/.exec(s))) return ty(m[1] === 'union' ? 'type' : m[1], m[2]);
      return null;
    case 'ruby':
      if ((m = /^def\s+((?:self\.)?[\w]+[?!=]?)/.exec(s))) return fn(m[1]);
      if ((m = /^(class|module)\s+([\w:]+)/.exec(s))) return ty(m[1], m[2]);
      return null;
    case 'elixir':
      if ((m = /^defp?\s+(\w+[?!]?)/.exec(s))) return fn(m[1]);
      if ((m = /^defmodule\s+([\w.]+)/.exec(s))) return ty('module', m[1]);
      return null;
    case 'php':
      if ((m = /^(?:(?:public|private|protected|static|final|abstract)\s+)*function\s+&?(\w+)/.exec(s))) return fn(m[1]);
      if ((m = /^(?:(?:final|abstract|readonly)\s+)*(class|interface|trait|enum)\s+(\w+)/.exec(s))) return ty(m[1], m[2]);
      return null;
    case 'kotlin':
    case 'swift':
      if ((m = /^(?:[\w@]+\s+)*?(?:fun|func)\s+(?:<[^>]*>\s*)?(?:[\w<>]+\.)?(\w+)/.exec(s))) return fn(m[1]);
      if ((m = /^(?:[\w]+\s+)*?(class|interface|struct|enum|protocol|object)\s+(\w+)/.exec(s))) return ty(m[1], m[2]);
      return null;
    case 'java':
      if ((m = /^(?:(?:public|private|protected|static|final|abstract|sealed|partial|internal)\s+)*(class|interface|enum|record|struct)\s+(\w+)/.exec(s))) return ty(m[1], m[2]);
      if (!/;$/.test(s) && (m = /^(?:(?:public|private|protected|static|final|abstract|synchronized|override|virtual|async|internal|default)\s+)*(?:<[^>]*>\s*)?[\w.]+(?:<[^(]*>)?(?:\[\])*\s+(\w+)\s*\(/.exec(s)) && !/^(return|new|throw|else)\b/.test(s)) return fn(m[1]);
      return null;
    case 'c':
      if ((m = /^(?:typedef\s+)?(struct|enum|class|union)\s+(\w+)\s*(?::[^{]*)?\{?$/.exec(s))) return ty(m[1] === 'union' ? 'type' : m[1], m[2]);
      if (!/^\s/.test(code) && !/[;=]/.test(s) && (m = /^[A-Za-z_][\w\s*&:<>,]*?[\s*&]((?:\w+::)?~?\w+)\s*\(/.exec(s))) return fn(m[1]);
      return null;
    case 'sh':
      if ((m = /^(?:function\s+)?([\w-]+)\s*\(\)\s*\{?$/.exec(s))) return fn(m[1]);
      return null;
    case 'lua':
      if ((m = /^(?:local\s+)?function\s+([\w.:]+)/.exec(s))) return fn(m[1]);
      return null;
    default: return null;
  }
}

const ROUTERS = /(?:^|[^\w$])(app|router|server|api|routes?|group|fastify|mux|r|e|g|rg|v\d|[\w$]*(?:Router|Routes|App|Api|_router|_api|_app|_bp|Blueprint)|bp|blueprint)\.(get|post|put|patch|delete|query|route|websocket|GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*(['"`])(\/[^'"`\s]{0,120})\3/;
// The HTTP route that a line declares: { method, path } or null.
export function routeOf(code, lang) {
  if (!code || code.length > 500) return null;
  let m;
  if ((m = ROUTERS.exec(code)) && (lang === 'js' || lang === 'go' || lang === 'py')) {
    let method = m[2].toUpperCase();
    if (method === 'ROUTE') {
      const w = /methods\s*=\s*[[(]([^\])]*)/.exec(code);
      method = w ? w[1].replace(/['"\s]/g, '').replace(/,$/, '').split(',').join('/') : lang === 'py' ? 'GET' : '';
    }
    return { method, path: m[4] };
  }
  if (lang === 'go' && (m = /\.Handle(?:Func)?\(\s*["`](?:([A-Z]+) )?(\/[^"`\s]*)["`]/.exec(code))) return { method: m[1] || '', path: m[2] };
  if ((lang === 'java' || lang === 'kotlin') && (m = /^\s*@(Get|Post|Put|Patch|Delete)Mapping\(\s*(?:(?:value|path)\s*=\s*)?\{?\s*"([^"]*)"/.exec(code))) return { method: m[1].toUpperCase(), path: m[2] };
  if (lang === 'js' && (m = /^\s*@(Get|Post|Put|Patch|Delete)\(\s*(?:(['"`])([^'"`]*)\2)?\s*\)/.exec(code)) && m[3]) return { method: m[1].toUpperCase(), path: m[3] };
  if (lang === 'php' && (m = /\bRoute::(get|post|put|patch|delete|any)\(\s*['"]([^'"]*)['"]/.exec(code))) return { method: m[1].toUpperCase(), path: m[2] };
  if (lang === 'ruby' && (m = /^\s*(get|post|put|patch|delete)\s+['"]([^'"]+)['"]\s*(?:,|=>|do\b)/.exec(code))) return { method: m[1].toUpperCase(), path: m[2] };
  return null;
}
