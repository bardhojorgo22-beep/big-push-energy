// Finds credentials by their real shapes, and hides them wherever commit text is shown.

const T = '(?![A-Za-z0-9_-])';
// [id, what a person calls it, pattern, how much of the front may be shown]
export const SECRET_SHAPES = [
  ['aws', 'AWS access key', new RegExp(`(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9])`, 'g'), 4],
  ['github', 'GitHub token', new RegExp(`(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{36,251}${T}`, 'g'), 4],
  ['github', 'GitHub token', /(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{50,120}/g, 11],
  ['gitlab', 'GitLab token', new RegExp(`(?<![A-Za-z0-9])glpat-[A-Za-z0-9_-]{20,60}`, 'g'), 6],
  ['slack', 'Slack token', /(?<![A-Za-z0-9])xox[abeoprs]-[A-Za-z0-9-]{20,250}/g, 5],
  ['slack', 'Slack app token', /(?<![A-Za-z0-9])xapp-\d-[A-Za-z0-9-]{20,250}/g, 5],
  ['slack', 'Slack webhook URL', /hooks\.slack\.com\/(?:services|workflows)\/[A-Za-z0-9/_-]{20,120}/g, 24],
  ['stripe', 'live Stripe key', /(?<![A-Za-z0-9])[sr]k_live_[A-Za-z0-9]{16,250}/g, 8],
  ['stripe', 'Stripe webhook secret', new RegExp(`(?<![A-Za-z0-9])whsec_[A-Za-z0-9+/]{32,80}`, 'g'), 6],
  ['google', 'Google API key', new RegExp(`(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{35}${T}`, 'g'), 4],
  ['google', 'Google OAuth secret', /(?<![A-Za-z0-9])GOCSPX-[A-Za-z0-9_-]{24,40}/g, 7],
  ['anthropic', 'Anthropic API key', /(?<![A-Za-z0-9])sk-ant-[A-Za-z0-9_-]{24,200}/g, 7],
  ['openai', 'OpenAI API key', /(?<![A-Za-z0-9])sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{0,100}T3BlbkFJ[A-Za-z0-9_-]{16,100}/g, 3],
  ['openrouter', 'OpenRouter API key', /(?<![A-Za-z0-9])sk-or-v1-[a-f0-9]{40,80}/g, 9],
  ['npm', 'npm token', new RegExp(`(?<![A-Za-z0-9])npm_[A-Za-z0-9]{36}${T}`, 'g'), 4],
  ['pypi', 'PyPI token', /(?<![A-Za-z0-9])pypi-AgE[A-Za-z0-9_-]{50,250}/g, 5],
  ['sendgrid', 'SendGrid key', /(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{32,64}/g, 3],
  ['huggingface', 'Hugging Face token', new RegExp(`(?<![A-Za-z0-9])hf_[A-Za-z0-9]{34}${T}`, 'g'), 3],
  ['fly', 'Fly.io token', /\bfm[12][ar]?_[A-Za-z0-9+/=_-]{40,600}/g, 4],
  ['jwt', 'signed login token (JWT)', /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{10,1000}\.eyJ[A-Za-z0-9_-]{10,2000}\.[A-Za-z0-9_-]{20,1000}/g, 3],
];
export const PRIVATE_KEY = /-----BEGIN (?:[A-Z]{2,12} ){0,2}PRIVATE KEY(?: BLOCK)?-----/;
const URL_PASSWORD = /([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s:/@'"`<>]{0,80}):([^\s/@'"`<>]{1,200})@([A-Za-z0-9._-]{1,200})/gi;
// The name may carry a type (Rust, TypeScript, Swift) or sit in PHP's define().
const NAMED = /((?:^|[\s"'`{,;(.$_-])[\w.-]{0,40}(?:passw(?:or)?d|passphrase|secret|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|credentials?)[\w-]{0,24}["'`]?\s{0,4}(?::\s{0,3}&?(?:'static\s{1,3})?\w{1,20}\??\s{0,3}=|:=|=>|[:=]|(?<=\bdefine\(\s{0,3}["'][\w.-]{1,80}["']\s{0,4}),)\s{0,4})(["'`])([^"'`\s]{6,400})\2/gi;

// The same without quotes, as in YAML and .env files.
const NAMED_BARE = /((?:passw(?:or)?d|passphrase|secret|api[_-]?key|access[_-]?key|private[_-]?key|token|credentials?)[\w-]{0,24}\s{0,3}[:=]\s{0,3})([^\s"'`$<>(){}[\],;]{8,400})(?=\s|$)/gi;

// Tokens in quotes, the fallback in get("DB_PASSWORD", "..."), and login headers. Only hidden, not reported: some are harmless.
const QUOTED = /((?:passw(?:or)?d|passphrase|secret|api[_-]?key|access[_-]?key|private[_-]?key|token|credentials?)[\w-]{0,24}["'`]?\s{0,4}(?::=|=>|[:=,])\s{0,4})(["'`])([^"'`\s]{12,400})\2/gi;
const HEADER = /\b((?:Bearer|Basic)\s{1,4})([A-Za-z0-9._~+/=-]{12,2000})/gi;
const mixed = (v) => /\d/.test(v) && /[A-Za-z]/.test(v);

const PLACEHOLDER = /example|sample|dummy|fake|placeholder|change.?me|your[_-]?|xxxx|\*\*\*|\.\.\.|<[^>]*>|\$\{|\{\{|\$\(|#\{|redacted|todo|insert|1234567|abcdef|test|foobar|deadbeef|hidden|process\.env|localhost/i;
export function looksFake(s) {
  if (PLACEHOLDER.test(s)) return true;
  const body = s.replace(/^[A-Za-z]+[_-]/, '');
  return new Set(body).size < Math.min(8, body.length / 2);
}
export function entropy(s) {
  const seen = new Map();
  for (const c of s) seen.set(c, (seen.get(c) || 0) + 1);
  let e = 0;
  for (const n of seen.values()) e -= (n / s.length) * Math.log2(n / s.length);
  return e;
}

// Every credential in a line: [{ id, name, index, value }]. Values never leave this process.
export function findSecrets(text) {
  const out = [];
  for (const [id, name, re] of SECRET_SHAPES) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text)); ) {
      if (!looksFake(m[0])) out.push({ id, name, index: m.index, value: m[0] });
    }
  }
  URL_PASSWORD.lastIndex = 0;
  for (let m; (m = URL_PASSWORD.exec(text)); ) {
    const [, , user, pass, host] = m;
    if (pass.length < 6 || looksFake(pass) || pass.toLowerCase() === user.toLowerCase()) continue;
    if (/^[$%{]|^(password|passwd|secret|postgres|mysql|root|admin|guest|rabbitmq|redis|token)\d*$/i.test(pass)) continue;
    if (!host.includes('.') || /^(127\.|0\.0\.|10\.|192\.168\.)|example\.|\.local$|\.test$/.test(host)) continue;
    out.push({ id: 'url-password', name: `password in a URL for ${host}`, index: m.index, value: pass });
  }
  return out;
}

// A quoted value given to something called password, secret, api key... that looks random enough to be real.
export function findNamedSecret(text) {
  NAMED.lastIndex = 0;
  for (let m; (m = NAMED.exec(text)); ) {
    const v = m[3];
    if (v.length < 16 || looksFake(v) || /^[a-z]+([-_./ ][a-z]+)*$/i.test(v) || /^(https?:|\/|\.|@)/.test(v)) continue;
    if (!/\d/.test(v) || !/[A-Za-z]/.test(v) || entropy(v) < 3.5) continue;
    const key = /([\w.-]+)["'`]?\s*(?::\s*&?(?:'static\s+)?\w+\??\s*=|:=|=>|[:=,])\s*$/.exec(m[1]);
    return { id: 'named', name: key ? key[1] : 'secret', index: m.index, value: v };
  }
  return null;
}

export function redact(input) {
  let s = String(input ?? '');
  for (const [, , re, keep] of SECRET_SHAPES) {
    re.lastIndex = 0;
    s = s.replace(re, (v) => `${v.slice(0, keep)}…[hidden]`);
  }
  s = s.replace(URL_PASSWORD, (_, scheme, user, _p, host) => `${scheme}${user}:[hidden]@${host}`);
  s = s.replace(NAMED, (all, key, q, v) => (/^(process\.|\$\{|\{\{|https?:)/.test(v) || /^[a-z]+([-_. ][a-z]+)*$/.test(v) && !/passw/i.test(key) ? all : `${key}${q}[hidden]${q}`));
  s = s.replace(QUOTED, (all, key, q, v) => (mixed(v) && !/^(process\.|\$\{|\{\{|https?:)/.test(v) ? `${key}${q}[hidden]${q}` : all));
  s = s.replace(HEADER, (all, key, v) => (mixed(v) ? `${key}[hidden]` : all));
  s = s.replace(NAMED_BARE, (all, key, v) => (/\d/.test(v) && /[A-Za-z]/.test(v) && !/^(?:process|os|env|config|self|this)\b/.test(v) ? `${key}[hidden]` : all));
  // The body of a key file: long base64 with no spaces. Git hashes are plain hex and stay readable.
  s = s.replace(/[A-Za-z0-9+/]{48,}={0,2}/g, (v) => (/^[0-9a-f]+$/.test(v) || !/\d/.test(v) ? v : `${v.slice(0, 3)}…[hidden]`));
  return s;
}

const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
// Makes untrusted text safe to show on one line: secrets hidden, control and invisible characters spelled out or dropped.
export function clean(input, max = 160, showInvisible = false) {
  // invisible characters go first: one in the middle of a secret would hide it from redact() and then vanish
  let s = redact(String(input ?? '').slice(0, 8000).replace(INVISIBLE, (c) => (showInvisible ? `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}` : c < ' ' ? ' ' : '')));
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${[...s.slice(0, max)].slice(0, -1).join('').replace(/[\ud800-\udbff]$/, '')}…`;
}
