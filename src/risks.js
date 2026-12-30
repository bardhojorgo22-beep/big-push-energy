// Rules a careful reviewer would raise, with no AI. Few false alarms matter more than many rules:
// only lines that are new in this change count, never comments, docs, vendored or generated files.
import { clean, findSecrets, findNamedSecret, PRIVATE_KEY, looksFake } from './redact.js';
import { langOf, isCodeLang, symbolOf, routeOf, indentOf, baseName } from './lang.js';
import { NOT_REVIEWED, isExample } from './kinds.js';
import { dependencyChanges } from './deps.js';
import { valueChanges } from './values.js';

const RANK = { high: 0, medium: 1, low: 2 };
const squash = (s) => s.replace(/\s+/g, ' ').trim();
const show = (s, n = 60) => clean(s, n);
const list = (names, max = 3) => {
  const u = [...new Set(names)];
  const head = u.slice(0, max).map((n) => show(n, 50));
  if (u.length > max) return `${head.join(', ')} and ${u.length - max} more`;
  return head.length > 1 ? `${head.slice(0, -1).join(', ')} and ${head[head.length - 1]}` : head[0] || '';
};
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// ---------- one line at a time ----------
// { id, level, langs?, kinds?, re (on code), bare? (test with strings blanked), not?, say(match, ctx) }
const js = ['js'];
const USERISH = /\b(req|request|params|query|body|input|argv|args|user\w*|payload|headers?|url|filename|event|data)\b/i;
const LINE_RULES = [
  // Certificates
  { id: 'tls-off', level: 'high', re: /rejectUnauthorized["']?\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED["'\]]*\s*[:=]\s*["']?0|InsecureSkipVerify\s*[:=]\s*true|CURLOPT_SSL_VERIFY(?:PEER|HOST)\s*(?:,|=>)\s*(?:false|0)|danger_accept_invalid_(?:certs|hostnames)\(\s*true|\bVERIFY_NONE\b|_create_unverified_context|check_hostname\s*=\s*False|verify\s*=\s*False(?=\s*[,)])|ssl_verify["']?\s*[:=]\s*(?:false|0)|strict-ssl["']?\s*[= ]\s*false|TrustAllCerts|ALLOW_ALL_HOSTNAME_VERIFIER|\bNoopHostnameVerifier\.INSTANCE|\bDangerousAcceptAnyServerCertificateValidator\b|ServerCertificate(?:Custom)?ValidationCallback\s*\+?=[^;]{0,80}=>\s*true\b|\b(?:h|set(?:SSL|Default)?H)ostnameVerifier\s*[({][^;]{0,60}->\s*true\b|\bHttp::withoutVerifying\(\)|->withoutVerifying\(\)/,
    not: /add_argument|jwt|def /,
    title: () => 'HTTPS certificate checking is turned off', why: 'Anyone on the network path can pretend to be the server and read or change the traffic.', check: 'Turn it back on, or trust the one certificate you need.' },
  // CORS
  { id: 'cors-open', level: 'medium', re: /access-control-allow-origin["'`]?\s*[,:=]\s*["'`]?\*|\borigin["']?\s*:\s*["'`]\*["'`]|allow_?origins["']?\s*[:=]\s*(?:\[\]string\{|\[)?\s*["'`]\*["'`]|AllowAllOrigins\s*[:=]\s*true|CORS_ORIGIN_ALLOW_ALL\s*=\s*True|CORS_ALLOW_ALL_ORIGINS\s*=\s*True|\.use\(\s*cors\(\s*\)\s*\)|\.permissive\(\)/i,
    title: () => 'Any website may now call this from a browser', why: 'CORS is set to allow every origin.', check: 'Confirm this is a public endpoint; otherwise list the sites that need it.' },
  // Shell and eval
  { id: 'shell-input', level: 'high', langs: js, re: /(?:^|[^.\w$]|\b(?:cp|child_process|childProcess)\.)(?:exec|execSync|execAsync)\(\s*(?:`[^`]*\$\{|(["'])[^"'`]*\1\s*\+)/,
    title: () => 'A shell command is built from a variable', why: 'If any part of it comes from a user, they can run their own commands on the server.', check: 'Use execFile or spawn with a list of arguments instead of one string.' },
  { id: 'shell-input', level: 'high', langs: ['py'], re: /\bos\.(?:system|popen)\(\s*(?:f["'][^"']*\{|["'][^"']*["']\s*(?:%|\+|\.format))|\bsubprocess\.\w+\(\s*(?:f["'][^"']*\{|["'][^"']*["']\s*(?:%|\+|\.format)).*shell\s*=\s*True/,
    title: () => 'A shell command is built from a variable', why: 'If any part of it comes from a user, they can run their own commands on the server.', check: 'Pass a list of arguments and drop shell=True.' },
  { id: 'shell-input', level: 'high', langs: ['ruby', 'php'], re: /(?:^|[^.\w])(?:system|exec|spawn|shell_exec|passthru|popen)\s*\(?\s*"[^"]*(?:#\{|\$\w)/,
    title: () => 'A shell command is built from a variable', why: 'If any part of it comes from a user, they can run their own commands on the server.', check: 'Pass the arguments separately, or escape them.' },
  { id: 'shell-input', level: 'medium', langs: ['go', 'rust', 'java', 'kotlin'], re: /exec\.Command(?:Context)?\([^"]*"(?:sh|bash|cmd)",\s*"(?:-c|\/c)",\s*(?!")[^)]|getRuntime\(\)\.exec\(\s*(?:"[^"]*"\s*\+|\w+\s*\+)/,
    title: () => 'A shell command is built from a variable', why: 'If any part of it comes from a user, they can run their own commands on the server.', check: 'Call the program directly with separate arguments.' },
  { id: 'eval-input', level: 'medium', langs: ['js', 'py', 'php', 'ruby'], bare: true, re: /(?:^|[^.\w$>:])(?:eval|new Function)\(\s*[A-Za-z_$][^)]*\)/, not: /\b(?:def|function|func|fn)\s+eval|literal_eval/,
    title: () => 'Text is run as code with eval', why: 'Whoever controls that text controls the program.', check: 'Parse the value instead of running it.' },
  { id: 'unsafe-load', level: 'medium', langs: ['py', 'ruby', 'php'], bare: true, re: /\bpickle\.loads?\(|\byaml\.(?:load|unsafe_load)\((?!.*(?:SafeLoader|CSafeLoader|safe))|\bMarshal\.load\(|(?:^|[^\w>])unserialize\(\s*\$/,
    title: () => 'Data is loaded in a way that can run code', why: 'A crafted file or message can take over the process when it is loaded.', check: 'Use JSON or the safe loader unless you produced the data yourself.' },
  { id: 'raw-html', level: 'medium', langs: js, re: /dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*(?!["'`])[\w$]|\.innerHTML\s*\+?=\s*(?:[\w$]+(?:[.[(]|\s*[;,]?\s*$)|`[^`]*\$\{)|\.insertAdjacentHTML\([^,]+,\s*(?:[\w$]|`[^`]*\$\{)/, not: /sanitiz|purify|escape|highlight/i,
    title: () => 'Raw HTML is put into the page', why: 'If the text can come from a user, their script runs in other people\'s browsers.', check: 'Set it as text, or clean it with a sanitizer first.' },
  // Auth switched off by a flag
  { id: 'auth-skipped', level: 'high', re: /verify_signature["']?\s*[:=]\s*(?:False|false)|algorithms?["']?\s*[:=]\s*\[?\s*["']none["']|skip_(?:before_action|before_filter)\s+:(?:authenticate|authorize|require_|verify_)\w*|\bcsrf\(\)\s*\.\s*disable\(\)|\bcsrf\(\s*(?:\w*Configurer::disable|\(?(\w+)\)?\s*->\s*\1\.disable\(\))|\bcsrf\s*\{\s*(?:it\.)?disable\(\)|@csrf_exempt|web\.ignoring\(\)/,
    title: (m) => (/csrf/.test(m[0]) ? 'Forged-request (CSRF) protection is turned off here' : /signature|none/.test(m[0]) ? 'Login tokens are accepted without checking their signature' : 'The login check is skipped here'),
    why: 'Requests that used to be refused can now get through.', check: 'Confirm it is meant, and that something else protects this path.' },
  { id: 'auth-skipped', level: 'medium', re: /@AllowAnonymous\b|\[AllowAnonymous\]|@PermitAll\b|\.permitAll\(\)|permission_classes\s*=\s*[[(]\s*(?:permissions\.)?AllowAny/,
    title: () => 'This is opened to people who are not logged in', why: 'Everyone on the internet can call it.', check: 'Confirm it returns nothing private and is rate limited.' },
  { id: 'cookie-weak', level: 'medium', re: /\b(httpOnly|secure)["']?\s*:\s*false/i, langs: ['js', 'php', 'go'], not: /process\.env|localhost/,
    title: (m) => (/http/i.test(m[1]) ? 'A cookie can now be read by scripts (httpOnly is false)' : 'A cookie may now travel without HTTPS (secure is false)'), why: 'Login cookies set this way are easier to steal.', check: 'Set it to true for anything that identifies a user.' },
  { id: 'weak-random', level: 'medium', langs: js, bare: true, re: /\b\w*(?:token|secret|password|otp|session_?id|api_?key|nonce|reset_?code)\w*\s*[:=][^=].*Math\.random\(\)/i,
    title: () => 'A secret value is made with Math.random()', why: 'Its output can be predicted, so the value can be guessed.', check: 'Use crypto.randomUUID() or crypto.randomBytes().' },
  { id: 'secret-logged', level: 'medium', bare: true, re: /\b(?:console\.(?:log|info|debug|error|warn)|print(?:ln|f)?!?|log(?:ger)?\.\w+|fmt\.Print\w*|logging\.\w+|puts)\s*\(?[^;]*?\b(password|passwd|(?:client|api|app)_?secret|api_?key|access_?token|refresh_?token|private_?key)\b(?!\s*(?:=|\?|&&|===?|is\b|\.length|\())/i,
    not: /REDACT|mask|hidden|prompt|input\(|!!|\bhas[A-Z]\w*\s*:/i, title: (m) => `${show(m[1], 30)} is written to the log`, why: 'Logs are copied to many places and read by many people.', check: 'Log an id or nothing instead.' },
  // Left behind
  { id: 'debug-left', level: 'low', bare: true, langs: ['js', 'py', 'ruby', 'php', 'rust'], re: /^\s*debugger\s*;?\s*$|\bbinding\.(?:pry|irb)\b|^\s*byebug\s*$|\bpdb\.set_trace\(\)|^\s*breakpoint\(\)|\bdbg!\(|^\s*(?:dd|var_dump)\(\s*\$/,
    title: () => 'A debugging stop was left in', why: 'It can freeze the program or print internals for users.', check: 'Remove it before release.' },
  { id: 'debug-left', level: 'low', langs: js, re: /^\s*console\.log\(\s*(["'`])(?:here|test(?:ing)?|debug|asdf|xxx|wtf|foo|\d+|>+|=+|-+|\*+)[^"'`]{0,12}\1/i,
    title: () => 'A leftover debug print', why: 'It adds noise for whoever reads the logs next.', check: 'Remove it.' },
  // Swallowed errors
  { id: 'error-hidden', level: 'low', langs: ['js', 'java', 'kotlin', 'php'], re: /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*\}/, raw: /\/[/*]/,
    title: () => 'Errors are caught and dropped', why: 'When this fails, nobody will find out.', check: 'Log the error, or write down why it is safe to ignore.' },
  // Machines
  { id: 'chmod-777', level: 'medium', re: /\bchmod\s+(?:-R\s+)?0?777\b|\bos\.chmod\([^,]+,\s*0o?777|chmodSync\([^,]+,\s*0?o?["']?777/, title: () => 'Files are made writable by everyone (777)', why: 'Any user or process on the machine can change them.', check: 'Use 755 for folders and programs, 644 for files.' },
  { id: 'pipe-to-shell', level: 'medium', kinds: ['ci', 'code', 'config'], langs: ['sh', 'yaml', 'other'], re: /\b(?:curl|wget)\b[^|;&]{0,300}\|\s*(?:sudo\s+)?(?:-E\s+)?(?:ba|z|da)?sh\b/, title: () => 'A script is downloaded and run without a check', why: 'If that site is ever changed or hacked, its code runs here.', check: 'Pin a version and compare a checksum before running it.' },
  { id: 'tls-off', level: 'medium', langs: ['sh', 'yaml'], re: /\bcurl\b[^|;&]{0,200}\s(?:-k|--insecure)\b|\bwget\b[^|;&]{0,200}--no-check-certificate/, title: () => 'A download ignores HTTPS certificate errors', why: 'The file can be swapped on the way.', check: 'Remove the flag, or check a checksum.' },
  { id: 'infra-public', level: 'medium', langs: ['tf', 'yaml', 'json', 'js', 'py'], re: /\b(?:block_?public_?(?:acls|policy)|ignore_?public_?acls|restrict_?public_?buckets)["']?\s*[:=]\s*["']?false/i, title: () => 'Storage is no longer blocked from being made public', why: 'One wrong setting on a file or bucket now shows it to everyone.', check: 'Keep the block on unless every file in there is meant for the public.' },
  { id: 'infra-public', level: 'medium', langs: ['json'], re: /^\s*["']Principal["']\s*:\s*(?:["']\*["']|\{\s*["']AWS["']\s*:\s*["']\*["'])/, title: () => 'An access policy now names everyone ("Principal": "*")', why: 'Anyone on the internet gets what this policy allows, unless a condition limits it.', check: 'Name the accounts that need it, or confirm the content is public.' },
  { id: 'cors-open', level: 'medium', re: /\bcors_?allow_?all\w*["']?\s*[:=]\s*(?:\w+\()?["']?true/i, not: /CORS_ALLOW_ALL_ORIGINS\s*=\s*True/i, title: () => 'Any website may now call this from a browser', why: 'CORS is set to allow every origin.', check: 'Confirm this is a public endpoint; otherwise list the sites that need it.' },
  { id: 'infra-public', level: 'medium', langs: ['tf', 'yaml', 'json'], re: /\bacl\s*=\s*"public-read(?:-write)?"|publicly_accessible\s*=\s*true|PubliclyAccessible["']?\s*:\s*["']?true/, title: (m) => (/acl/.test(m[0]) ? 'A storage bucket is made public' : 'A database gets a public address'), why: 'It becomes reachable from the whole internet.', check: 'Confirm nothing private is in it, or keep it on the private network.' },
  { id: 'infra-delete-guard', level: 'medium', langs: ['tf'], re: /\b(deletion_protection|prevent_destroy)\s*=\s*false|\b(force_destroy|skip_final_snapshot)\s*=\s*true/, title: (m) => `Protection against deleting data is off (${m[1] || m[2]})`, why: 'One wrong apply can delete it for good.', check: 'Turn it back on once this change is applied.' },
  { id: 'container-root', level: 'medium', langs: ['yaml'], re: /^\s*-?\s*privileged:\s*true\b/, title: () => 'A container runs with full access to its host', why: 'Breaking into the container means owning the machine.', check: 'Grant the single capability it needs instead.' },
  // CI
  { id: 'ci-write-all', level: 'medium', kinds: ['ci'], re: /^\s*permissions:\s*write-all\b/, title: () => 'The CI job may write to everything in the repository', why: 'A bad step or action could push code or releases.', check: 'List only the permissions the job needs.' },
];

function sqlInjection(code, lang) {
  const lit = /(["'`])\s*(?:SELECT\s[^"'`]*\bFROM\b|INSERT\s+INTO\b|UPDATE\s+[\w."[\]]+\s+SET\b|DELETE\s+FROM\b)/i.exec(code);
  const py = lang === 'py' ? /\bf(["'])\s*(?:SELECT\s.*\bFROM\b|INSERT\s+INTO\b|UPDATE\s+\S+\s+SET\b|DELETE\s+FROM\b)/i.exec(code) : null;
  if (!lit && !py) return null;
  if (/\b(?:logger|log|console|print|raise|throw|Error)\b/.test(code.slice(0, lit?.index ?? 0))) return null;
  let m = null;
  if (lang === 'js') {
    if (lit[1] === '`') {
      // sql`...` and friends pass values separately, which is the safe way
      if (/[\w$)\]>]$/.test(code.slice(0, lit.index))) return null;
      m = /(=\s*|LIKE\s*|'%?|\bIN\s*\(\s*|VALUES\s*\([^)]*)?\$\{\s*([\w$.[\]()]+)/i.exec(code.slice(lit.index));
    } else m = /(=\s*'?|LIKE\s*'?%?|')?["']\s*\+\s*([\w$.[\]()]+)/i.exec(code.slice(lit.index + 1));
  } else if (lang === 'py') {
    if (py) m = /(=\s*'?|LIKE\s*'?%?|'|\bIN\s*\(\s*|VALUES\s*\([^)]*)?\{\s*([\w.[\]()]+)/i.exec(code.slice(py.index));
    else m = /(=\s*'?|')?%s'?[^"]*["']\s*%\s*\(?\s*([\w.]+)/i.exec(code.slice(lit.index)) || /(=\s*'?|')?["']\s*\+\s*([\w.]+)/i.exec(code.slice(lit.index + 1));
  } else if (lang === 'ruby') m = lit[1] === '"' ? /(=\s*'?|'|\bIN\s*\(\s*)?#\{\s*([\w.@[\]:]+)/i.exec(code.slice(lit.index)) : null;
  else if (lang === 'php') m = /(=\s*'?|'|LIKE\s*'?%?)?(?:["']\s*\.\s*|\{?)(\$\w+)/i.exec(code.slice(lit.index + 1));
  else if (lang === 'go') m = /Sprintf\($/.test(code.slice(0, lit.index)) ? /(=\s*'?|')?%[sv]'?[^"`]*["`]\s*,\s*([\w.]+)/i.exec(code.slice(lit.index)) : /(=\s*'?|')?["`]\s*\+\s*([\w.]+)/i.exec(code.slice(lit.index + 1));
  else if (lang === 'java' || lang === 'kotlin') m = /(=\s*'?|'|LIKE\s*'?%?)?(?:"\s*\+\s*|\$\{?)([A-Za-z_][\w.()]*)/i.exec(code.slice(lit.index + 1));
  if (!m) return null;
  const name = m[2];
  if (/^[A-Z][A-Z0-9_]+$/.test(name) || /placeholder|columns?|fields?|where|clause|table|schema|limit|offset|order|sort|join|prefix|suffix|quote|escape|sanitiz|\bint\(|Number\(|parseInt/i.test(name)) return null;
  return { value: Boolean(m[1]), name };
}

// ---------- statements ----------
const ID = '(?:IF\\s+(?:NOT\\s+)?EXISTS\\s+)?((?:[`"\\[]?[\\w$-]+[`"\\]]?\\.)?[`"\\[]?[\\w$-]+[`"\\]]?)';
const name = (s) => s.replace(/[`"[\]]/g, '').replace(/^public\./, '');
const SQL = {
  dropTable: new RegExp(`\\bDROP\\s+TABLE\\s+${ID}`, 'gi'),
  create: new RegExp(`\\bCREATE\\s+(?:UNLOGGED\\s+)?TABLE\\s+${ID}`, 'gi'),
  temp: new RegExp(`\\bCREATE\\s+(?:TEMP|TEMPORARY)\\s+TABLE\\s+${ID}`, 'gi'),
  alter: new RegExp(`\\bALTER\\s+TABLE\\s+(?:ONLY\\s+)?${ID}`, 'i'),
  dropColumn: new RegExp(`\\bDROP\\s+COLUMN\\s+${ID}`, 'gi'),
  addColumn: new RegExp(`\\bADD\\s+(?:COLUMN\\s+)?${ID}\\s+([^,;]*)`, 'gi'),
  truncate: new RegExp(`(?:^|;|\\bexecute\\b\\W*|["'\`(])\\s*TRUNCATE\\s+(?:TABLE\\s+)?${ID}`, 'i'),
  del: new RegExp(`(?:^|["'\`(;])\\s*DELETE\\s+FROM\\s+${ID}`, 'i'),
  upd: new RegExp(`(?:^|["'\`(;])\\s*UPDATE\\s+${ID}\\s+SET\\s`, 'i'),
};

const UP = /^\s*(?:def\s+(?:up|change|upgrade)\b|(?:exports\.|public\s+)?(?:async\s+)?(?:function\s+)?up\s*[(=:]|export\s+(?:async\s+)?(?:function|const)\s+up\b|--\s*(?:\+goose|\+migrate|migrate:)\s*Up)/i;
const DOWN = /^\s*(?:def\s+(?:down|downgrade|self\.down)\b|(?:exports\.|public\s+)?(?:async\s+)?(?:function\s+)?down\s*[(=:]|export\s+(?:async\s+)?(?:function|const)\s+down\b|--\s*(?:\+goose|\+migrate|migrate:)\s*Down)/i;

// Splits the new lines of a migration into statements, leaving out the "undo" half.
export function statements(file) {
  if (/\.down\.sql$|\/down\.sql$|rollback/i.test(file.path)) return [];
  const out = [];
  const sql = file.lang === 'sql';
  for (const h of file.hunks) {
    let down = false;
    let cur = null;
    const flush = () => { if (cur) { cur.text = cur.text.slice(0, 4000); out.push(cur); } cur = null; };
    for (const l of h.lines) {
      if (l.t === '-') continue;
      if (DOWN.test(l.text)) { flush(); down = true; } else if (UP.test(l.text)) { flush(); down = false; }
      if (down) continue;
      if (l.t !== '+') { flush(); continue; }
      const t = l.code.trim();
      if (!t) { if (!sql) flush(); continue; }
      if (!cur) cur = { text: t, line: l.n, raw: l.text, lines: [l] };
      else if (cur.text.length < 4000) { cur.text += ` ${t}`; cur.lines.push(l); }
      if (t.endsWith(';') || (!sql && !/[,({\\]$|<<[~-]?\w+/.test(t) && cur.text.length > 2000)) flush();
      else if (!sql && !/[,({\[]$|<<[~-]?['"]?\w+/.test(t) && !/<<[~-]?['"]?\w+/.test(cur.text) && !/[`"]{3}|\(\s*`/.test(cur.text)) flush();
    }
    flush();
  }
  return out;
}

function migrationRisks(file, add) {
  const stmts = statements(file);
  const all = stmts.map((s) => s.text).join('\n').slice(0, 200_000);
  const created = new Set();
  for (const re of [SQL.create, SQL.temp]) { re.lastIndex = 0; for (let m; (m = re.exec(all)); ) created.add(name(m[1])); }
  for (const m of all.matchAll(/\b(?:create_table|createTable|op\.create_table|Schema::create)\s*\(?\s*[:"'`]([\w.]+)/g)) created.add(m[1]);
  // SQLite cannot alter a table, so tools copy it to new_X, drop X and rename. No data is lost.
  const rebuilt = new Set([...all.matchAll(/\bRENAME\s+TO\s+[`"[]?([\w$]+)/gi)].map((m) => m[1]));
  const at = (s, needle) => { const l = s.lines.find((x) => x.code.toLowerCase().includes(String(needle).toLowerCase())) || s.lines[0]; return { line: l.n, raw: l.text }; };
  const lost = 'The data in it is gone once this runs, and undoing the commit will not bring it back.';
  for (const s of stmts) {
    const q = s.text;
    SQL.dropTable.lastIndex = 0;
    for (let m; (m = SQL.dropTable.exec(q)); ) {
      const t = name(m[1]);
      if (created.has(t) || rebuilt.has(t)) continue;
      add({ id: 'drop-table', level: 'high', items: [t], title: (n) => `Deletes the database ${n.length > 1 ? 'tables' : 'table'} ${list(n)}`, why: lost, check: 'Take a backup and make sure no running code still reads it.', file, ...at(s, t) });
    }
    const alter = SQL.alter.exec(q);
    const table = alter ? name(alter[1]) : '';
    if (alter) {
      const col = (id, c, level, title, why, check) => add({ id, level, items: [table ? `${table}.${c}` : c], title, why, check, file, ...at(s, c) });
      SQL.dropColumn.lastIndex = 0;
      for (let m; (m = SQL.dropColumn.exec(q)); ) col('drop-column', name(m[1]), 'high', (n) => `Deletes the database ${n.length > 1 ? 'columns' : 'column'} ${list(n)}`, lost, 'Ship the code that stops using it first, then drop it.');
      SQL.addColumn.lastIndex = 0;
      for (let m; (m = SQL.addColumn.exec(q)); ) {
        if (/^(CONSTRAINT|PRIMARY|UNIQUE|INDEX|KEY|FOREIGN|CHECK|VALUE|FULLTEXT)$/i.test(m[1]) || created.has(table)) continue;
        if (/\bNOT\s+NULL\b/i.test(m[2]) && !/\bDEFAULT\b|\bGENERATED\b|\bSERIAL\b|\bIDENTITY\b|AUTO_INCREMENT/i.test(m[2])) col('not-null', name(m[1]), 'high', (n) => `Adds a required column with no default: ${list(n)}`, 'The migration fails on any table that already has rows.', 'Add a default, or add it empty, fill it in, then make it required.');
      }
      for (const m of q.matchAll(/\bALTER\s+(?:COLUMN\s+)?[`"[]?([\w$]+)[`"\]]?\s+SET\s+NOT\s+NULL/gi)) col('not-null', m[1], 'medium', (n) => `Makes an existing column required: ${list(n)}`, 'It fails if any existing row is empty there.', 'Count the empty rows in production first.');
      for (const m of q.matchAll(/\bALTER\s+(?:COLUMN\s+)?[`"[]?([\w$]+)[`"\]]?\s+(?:SET\s+DATA\s+)?TYPE\s+(\w+)/gi)) col('column-type', m[1], 'medium', (n) => `Changes the type of ${list(n)}`, 'A big table can be locked while every row is rewritten.', 'Try it on a copy of production and time it.');
      for (const m of q.matchAll(/\bRENAME\s+(?:COLUMN\s+)?[`"[]?([\w$]+)[`"\]]?\s+TO\s+[`"[]?([\w$]+)/gi)) if (!/^(TO|COLUMN)$/i.test(m[1])) add({ id: 'rename-column', level: 'medium', items: [`${table}.${m[1]} to ${m[2]}`], title: (n) => `Renames ${list(n)}`, why: 'Servers still running the old code will look for the old name.', check: 'Plan for both names to work during the deploy.', file, ...at(s, m[1]) });
    }
    let m;
    if ((m = SQL.truncate.exec(q))) add({ id: 'truncate', level: 'high', items: [name(m[1])], title: (n) => `Empties the ${n.length > 1 ? 'tables' : 'table'} ${list(n)}`, why: 'Every row is deleted at once, with no undo.', check: 'Confirm this is the right table and take a backup.', file, ...at(s, m[1]) });
    const whole = q.replace(/["'`)\s;]+$/, '');
    if ((m = SQL.del.exec(q)) && !/\bWHERE\b|\bUSING\b|\bJOIN\b|\bLIMIT\b/i.test(whole)) add({ id: 'delete-all', level: 'high', items: [name(m[1])], title: (n) => `Deletes every row in ${list(n)}`, why: 'The DELETE has no WHERE, so it is not limited to some rows.', check: 'Add a WHERE, or confirm the table should end up empty.', file, ...at(s, 'delete') });
    if ((m = SQL.upd.exec(q)) && !/\bWHERE\b|\bFROM\b|\bJOIN\b/i.test(whole) && !new RegExp(`ADD\\s+(?:COLUMN\\s+)?`, 'i').test(all)) add({ id: 'update-all', level: 'medium', items: [name(m[1])], title: (n) => `Rewrites every row in ${list(n)}`, why: 'The UPDATE has no WHERE, so it touches the whole table.', check: 'Confirm that is meant, and how long it will lock the table.', file, ...at(s, 'update') });

    // The same operations written in a migration language
    const dsl = (re, id, level, title, why, check, pick = (x) => [x[2] ? `${x[1]}.${x[2]}` : x[1]]) => {
      for (const x of q.matchAll(re)) { if (created.has(x[1])) continue; add({ id, level, items: pick(x), title, why, check, file, ...at(s, x[2] || x[1]) }); }
    };
    const dropT = (n) => `Deletes the database ${n.length > 1 ? 'tables' : 'table'} ${list(n)}`;
    const dropC = (n) => `Deletes the database ${n.length > 1 ? 'columns' : 'column'} ${list(n)}`;
    const planT = 'Take a backup and make sure no running code still reads it.';
    const planC = 'Ship the code that stops using it first, then drop it.';
    dsl(/\b(?:drop_table|dropTable|dropTableIfExists|op\.drop_table|Schema::drop(?:IfExists)?)\s*\(?\s*[:"'`]([\w.]+)/g, 'drop-table', 'high', dropT, lost, planT);
    dsl(/\bDeleteModel\(\s*(?:name\s*=\s*)?["'](\w+)["']/g, 'drop-table', 'high', dropT, lost, planT);
    dsl(/\b(?:remove_column|op\.drop_column|removeColumn|dropColumn)\s*\(?\s*[:"'`]([\w.]+)["'`]?\s*,\s*[:"'`](\w+)/g, 'drop-column', 'high', dropC, lost, planC);
    dsl(/(?:->|\btable\.|\bt\.)(?:dropColumn|remove)\s*\(?\s*\[?\s*[:"'`](\w+)/g, 'drop-column', 'high', dropC, lost, planC);
    dsl(/\bRemoveField\(\s*(?:model_name\s*=\s*)?["'](\w+)["']\s*,\s*(?:name\s*=\s*)?["'](\w+)["']/g, 'drop-column', 'high', dropC, lost, planC);
    for (const x of q.matchAll(/\bremove_columns\s*\(?\s*:(\w+)((?:\s*,\s*:\w+)+)/g)) add({ id: 'drop-column', level: 'high', items: x[2].split(',').map((c) => c.replace(/[:\s]/g, '')).filter(Boolean).map((c) => `${x[1]}.${c}`), title: dropC, why: lost, check: planC, file, ...at(s, x[1]) });
    if (file.lang === 'ruby') {
      for (const x of q.matchAll(/\badd_column\s*\(?\s*:(\w+)\s*,\s*:(\w+)\s*,(.*)/g)) if (/null:\s*false/.test(x[3]) && !/default:/.test(x[3]) && !created.has(x[1])) add({ id: 'not-null', level: 'high', items: [`${x[1]}.${x[2]}`], title: (n) => `Adds a required column with no default: ${list(n)}`, why: 'The migration fails on any table that already has rows.', check: 'Add a default, or add it empty, fill it in, then make it required.', file, ...at(s, x[2]) });
      dsl(/\bchange_column\s*\(?\s*:(\w+)\s*,\s*:(\w+)/g, 'column-type', 'medium', (n) => `Changes the type of ${list(n)}`, 'A big table can be locked while every row is rewritten.', 'Try it on a copy of production and time it.');
      dsl(/\bchange_column_null\s*\(?\s*:(\w+)\s*,\s*:(\w+)\s*,\s*false/g, 'not-null', 'medium', (n) => `Makes an existing column required: ${list(n)}`, 'It fails if any existing row is empty there.', 'Count the empty rows in production first.');
      dsl(/\brename_column\s*\(?\s*:(\w+)\s*,\s*:(\w+)/g, 'rename-column', 'medium', (n) => `Renames the column ${list(n)}`, 'Servers still running the old code will look for the old name.', 'Plan for both names to work during the deploy.');
    }
  }
}

// A migration named "drop_..." whose dropping happens through a helper we cannot read.
function namedDrop(file, add) {
  const b = baseName(file.path === 'migration.sql' ? '' : /\/migration\.sql$/.test(file.path) ? file.path.split('/').at(-2) : file.path).toLowerCase();
  if (file.status !== 'added' || !/(^|[\d_-])(drop|remove|delete|purge)[_-]/.test(b) || /index|constraint|foreign|fkey|trigger|default|not_null|function|unique|duplicate|setting|enum|permission/.test(b)) return;
  const l = file.hunks.flatMap((h) => h.lines).find((x) => x.t === '+' && /drop|remove|delete|purge/i.test(x.code) && !/class |def /.test(x.code));
  // A plain DELETE with a WHERE can be read and judged; only the unreadable kind is worth a warning.
  if (l && !/\bWHERE\b/i.test(l.code)) add({ id: 'drop-named', level: 'medium', title: () => `The migration ${show(b.replace(/^\d+[_-]/, '').replace(/\.\w+$/, ''), 60)} looks like it deletes stored data`, why: 'Deleted data does not come back when the commit is undone.', check: 'Read exactly what it removes, and take a backup first.', file, line: l.n, raw: l.text });
}

// ---------- removed login checks ----------
const GUARD = /(?:@|\b)(requireAuth\w*|require_auth\w*\b(?!\s*[=:])|(?<=^\s*\[)Authorize(?=\s*[\](,])|(?<=\$this->)authorize(?=\()|IsGranted|denyAccessUnlessGranted|require_?login|login_required|permission_required|user_passes_test|require_permissions?|ensure_?(?:Authenticated|LoggedIn|Admin)\w*|isAuthenticated|is_authenticated|authenticate_user!?|authenticate!|authorize!|authorize_\w+!?|verifyToken|verify_token|verifyJwt|verify_jwt\w*|jwt\.verify|jwtVerify|checkAuth\w*|check_?permissions?|has_?permission\w*|requirePermission\w*|requireRole\w*|hasRole|has_role|requireAdmin\w*|require_admin\w*|isAdmin|is_admin|is_superuser|PreAuthorize|RolesAllowed|Secured|UseGuards|Authenticated|AuthGuard|authMiddleware|auth_middleware|AuthRequired|BasicAuth|csrfProtection|verify_authenticity_token|protect_from_forgery|timingSafeEqual|ConstantTimeCompare|compare_digest)\b/i;
const GUARD_ALL = new RegExp(GUARD.source, 'gi');

// "if (!loggedIn) return": the plain version of a guard, with no well-known name to look for.
const ASKS = [['being logged in', /(?:^|[^a-z])(?:is_?)?(?:logged_?in|signed_?in|authenticated)\b/i], ['a verified email', /email_?verified\b/i], ['two-step login', /\baal2\b|\b(?:has_?)?(?:totp|mfa|2fa|two_?factor)\w*/i]];
const STOPS = /\b(?:return|redirect\w*|raise|throw|abort|exit|stop|sign_?out|deny)\b/i;
// Whatever the condition looks at, an answer of 401 or 403 is somebody being refused.
const REFUSES = /\b(?:401|403)\b|\bunauthori[sz]ed\b|\bforbidden\b/i;
/** What follows the condition on the same line: "if (x) return y" gives " return y". */
function afterIf(s) {
  if (!/^\s*\(/.test(s)) { const m = /:(?!=)|\{|\bthen\b/.exec(s); return m ? s.slice(m.index + m[0].length) : ''; }
  for (let i = 0, deep = 0; i < s.length; i++) if (s[i] === '(') deep++; else if (s[i] === ')' && !--deep) return s.slice(i + 1);
  return '';
}
function refusal(gone, addedCode) {
  const indent = (l) => /^\s*/.exec(l.code || '')[0].length;
  for (let i = 0; i < gone.length; i++) {
    const m = /\b(?:if|unless)\b(.*)/.exec(gone[i].code || ''); if (!m) continue;
    const then = afterIf(m[1]), body = [then];
    for (let k = i + 1; k < gone.length && k < i + 7 && (!gone[k].code?.trim() || indent(gone[k]) > indent(gone[i])); k++) body.push(gone[k].code || '');
    const text = body.join('\n'), cond = then ? m[1].slice(0, m[1].length - then.length) : m[1];
    // "if (reply.status === 401)" reads somebody else's refusal; that is not a guard.
    if (REFUSES.test(text) && !REFUSES.test(cond) && !REFUSES.test(addedCode)) return { what: /403|forbidden/i.test(text) ? 'permission' : 'being logged in', line: gone[i] };
  }
  return null;
}
function plainStop(gone, came, added) {
  for (let i = 0; i < gone.length; i++) {
    const m = /\b(?:if|unless)\b(.*)/.exec(gone[i].code || ''); if (!m) continue;
    const [what, re] = ASKS.find(([, x]) => x.test(m[1])) || [];
    if (!what || !(/^\s*unless/.test(gone[i].code) || /!|\bnot\b|\bfalse\b/i.test(m[1])) || re.test(added)) continue;
    if (gone.slice(i, i + 14).some((l, k) => STOPS.test(k ? l.bare : /\b(?:if|unless)\b(.*)/.exec(l.bare)?.[1] || ''))) return { what, line: gone[i] };
  }
  return null;
}

// ---------- rate limits taken off, and logins that last longer ----------
const LIMITER = /^\s*(?:@|\w+\.(use|get|post|put|patch|delete|all)\().*?\b(\w*rate_?limit\w*|\w*limiter|slowDown|ThrottlerGuard)\b/i;
const SPAN = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800, y: 31536000 };
const lasts = (l) => { const m = /\b(?:expires_?in|max_?age|setExpirationTime)\b["']?\s*[:=(]\s*["'](\d+)\s*(ms|[smhdwy])[a-z]*["']/i.exec(l.code || ''); return m && { secs: m[1] * SPAN[m[2].toLowerCase()], say: `${m[1]}${m[2]}` }; };
function limitsLoosened(file, add, files) {
  if (file.status === 'removed') return;
  const added = files.flatMap((f) => f.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+').map((l) => l.bare.toLowerCase()))).join('\n');
  for (const h of file.hunks) { let b = 0, j = 0, came = [], symbol = false, timed = [], olds = 0, login = null; h.lines.forEach((l, i) => {
    if (l.t !== '-') return;
    if (i >= j) { // a new block of removed lines b..j: looked at once, not again for each of its lines
      b = j = i; while (j < h.lines.length && h.lines[j].t === '-') j++;
      came = []; for (let k = j; k < h.lines.length && h.lines[k].t === '+'; k++) came.push(h.lines[k]);
      symbol = h.lines.slice(b, j).some((x) => symbolOf(x.code, file.lang)); timed = came.map((c) => ({ c, v: lasts(c) })).filter((x) => x.v); olds = 0;
    }
    const m = LIMITER.exec(l.bare), rack = file.lang === 'ruby' && /^\s*throttle\s*\(?\s*["']/.test(l.code), name = rack ? 'throttle' : m?.[2], was = lasts(l);
    // A route or function that goes away takes its limit with it.
    const gone = !rack && ((m?.[1] && !/^(use|all)$/i.test(m[1]) && !came.some((c) => routeOf(c.code, file.lang))) || symbol);
    if (name && !gone && !added.includes(name.toLowerCase())) add({ id: 'limit-removed', level: 'medium', items: [show(name, 40)], title: (n) => `Takes off the rate limit ${list(n)}`, why: 'One visitor or bot can now send as many requests as they like, for example to guess passwords.', check: 'Confirm another limit covers this.', file, line: came[0]?.n ?? h.lines[j]?.n ?? l.o, raw: l.text });
    if (!was) return;
    // Several lifetimes in one block: compare with the line that says the same thing, else with the one in the same place.
    const rest = (x) => squash(x.code).replace(/["']\d+\w*["']/, ''), self = rest(l), own = (x) => rest(x.c) === self, twin = timed[olds++], now = twin && own(twin) ? twin : timed.slice(0, 40).find(own) ?? twin;
    if (now && now.v.secs > was.secs && (login ??= /token|jwt|session|cookie|auth|login|sign/i.test(`${file.path} ${h.lines.map((x) => x.code).join(' ')}`))) add({ id: 'login-longer', level: 'medium', items: [`${was.say} to ${now.v.say}`], title: (n) => `Logins or tokens now last longer: ${list(n)}`, why: 'A stolen or forgotten login stays useful for longer.', check: 'Confirm the new value fits your security rules.', file, line: now.c.n, raw: now.c.text });
  }); }
}

function authRemoved(file, add, files) {
  if (file.status === 'removed') return;
  const added = file.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+').map((l) => l.bare)).join('\n');
  const addedCode = file.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+').map((l) => l.code || '')).join('\n');
  const elsewhere = files.filter((f) => f !== file && f.kind === 'code').flatMap((f) => f.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+').map((l) => l.bare.toLowerCase()))).join('\n');
  for (const h of file.hunks) {
    for (let i = 0; i < h.lines.length; i++) {
      if (h.lines[i].t !== '-') continue;
      let j = i;
      while (j < h.lines.length && h.lines[j].t === '-') j++;
      const gone = h.lines.slice(i, j);
      let k = j;
      while (k < h.lines.length && h.lines[k].t === '+') k++;
      const came = h.lines.slice(j, k);
      const guards = gone.filter((l) => GUARD.test(l.bare) && !/^\s*(?:import|from|use|require|using|#include|export \{)\b|require\(|^\s*(?:const|let|var|type|interface)?\s*[\w$]+\??\s*:\s*\w+[;,]?\s*$/.test(l.bare));
      // Whole functions or handlers going away take their checks with them; that is not a hole.
      const holds = gone.some((l) => symbolOf(l.code, file.lang) || (routeOf(l.code, file.lang) && !came.some((c) => routeOf(c.code, file.lang)?.path === routeOf(l.code, file.lang).path)) || /^\s*(?:class|def)\b/.test(l.bare));
      const wasUsed = guards.filter((g) => {
        const word = GUARD.exec(g.bare)[1].toLowerCase();
        const calls = /[(@!]|^\s*\[Authorize\b|^\s*(?:before_action|prepend_before_action|protect_from_forgery)|,\s*\w+\s*,/.test(g.bare);
        return calls && !added.toLowerCase().includes(word);
      });
      if (wasUsed.length && !holds && !came.some((l) => GUARD.test(l.bare)) && !/auth|permission|guard|login|csrf|role/i.test(came.map((l) => l.bare).join(' '))) {
        const g = wasUsed[0];
        const what = GUARD.exec(g.code)[1];
        const route = came.map((l) => routeOf(l.code, file.lang)).find(Boolean) || h.lines.slice(j, j + 6).filter((l) => l.t !== '-').map((l) => routeOf(l.code, file.lang)).find(Boolean);
        let owner = null;
        for (let b = i - 1; b >= 0 && !owner && !route; b--) if (h.lines[b].t !== '-') owner = symbolOf(h.lines[b].code, file.lang);
        const where = route ? ` on ${show(`${route.method} ${route.path}`.trim(), 50)}` : owner?.type === 'function' ? ` in ${show(owner.name, 40)}()` : '';
        const moved = elsewhere.includes(what.toLowerCase());
        add({ id: 'auth-removed', level: moved ? 'medium' : 'high', items: [show(what, 40)], title: (n) => `Removes the ${list(n)} check${where}`, why: moved ? 'The same check was added in another file, so it may only have moved.' : 'People who used to be stopped here may now get through.', check: 'Confirm another check covers this, and test it while logged out.', file, line: came[0]?.n ?? h.lines[j]?.n ?? g.o, raw: g.text });
      } else {
        const p = !holds && (plainStop(gone, came, added) || refusal(gone, addedCode));
        if (p) add({ id: 'auth-stop-removed', level: 'medium', items: [p.what], title: (n) => `Removes a check for ${list(n)}`, why: 'People who used to be stopped here may now get through.', check: 'Confirm another check covers this, and test it while logged out.', file, line: came[0]?.n ?? h.lines[j]?.n ?? p.line.o, raw: p.line.text });
      }
      i = j - 1;
    }
  }
}

// A new write route beside others that ask for login first.
function openRoute(file, add) {
  if (!['js', 'py'].includes(file.lang)) return;
  const mw = /\(\s*["'`][^"'`]*["'`]\s*,\s*(?:\[?\s*)([\w$.]*(?:auth|login|permission|guard|protect|admin)[\w$.]*)/i;
  let sibling = null;
  for (const h of file.hunks) for (const l of h.lines) if (l.t !== '-' && file.lang === 'js') sibling ||= routeOf(l.code, 'js') && mw.exec(l.code)?.[1];
  if (!sibling) return;
  const old = new Set(file.hunks.flatMap((h) => h.lines.filter((l) => l.t !== '+').map((l) => { const r = routeOf(l.code, 'js'); return r ? r.method + r.path : ''; })));
  for (const h of file.hunks) for (const l of h.lines) {
    if (l.t !== '+') continue;
    const r = routeOf(l.code, 'js');
    if (!r || !/POST|PUT|PATCH|DELETE/.test(r.method) || old.has(r.method + r.path) || mw.test(l.code) || /login|signup|sign-?in|register|webhook|callback|health|auth/i.test(r.path) || !/=>|function|,\s*[\w$.]+\s*\)/.test(l.code)) continue;
    add({ id: 'open-route', level: 'medium', items: [`${r.method} ${r.path}`], title: (n) => `${list(n)} has no login check`, why: `The routes next to it use ${show(sibling, 40)}; this one does not.`, check: `Add ${show(sibling, 40)}, or confirm it should be public.`, file, line: l.n, raw: l.text });
  }
}

function ciRisks(file, add) {
  const news = file.hunks.flatMap((h) => h.lines.filter((l) => l.t === '+'));
  const old = file.hunks.flatMap((h) => h.lines.filter((l) => l.t === '-').map((l) => l.code));
  const seen = file.hunks.flatMap((h) => h.lines.filter((l) => l.t !== '-').map((l) => l.code)).join('\n');
  for (const l of news) {
    const prt = /^\s*-?\s*pull_request_target\b|\[[^\]]*\bpull_request_target\b/.test(l.code);
    const head = /ref:\s*\$\{\{\s*github\.(?:event\.pull_request\.head\.(?:sha|ref)|head_ref)/.test(l.code);
    if ((prt || head) && /pull_request_target/.test(seen) && /github\.(?:event\.pull_request\.head\.|head_ref)/.test(seen) && /actions\/checkout/.test(seen)) {
      add({ id: 'ci-untrusted', level: 'high', title: () => 'CI runs strangers\' pull request code with the repository\'s secrets', why: 'pull_request_target has access to secrets, and this job checks out the contributor\'s code.', check: 'Use pull_request, or never run the code you checked out.', file, line: l.n, raw: l.text });
    } else if (prt) add({ id: 'ci-pr-target', level: 'medium', title: () => 'CI now runs on pull_request_target', why: 'Pull requests from strangers start this job with access to secrets.', check: 'Make sure it never checks out or runs the pull request\'s code.', file, line: l.n, raw: l.text });
    const inj = /\$\{\{\s*(github\.(?:head_ref|event\.(?:issue\.(?:title|body)|pull_request\.(?:title|body|head\.ref)|comment\.body|review\.body|head_commit\.message)))/.exec(l.code);
    if (inj && !/^\s*-?\s*[\w-]+:\s*["']?\$\{\{[^}]*\}\}["']?\s*$/.test(l.code) && !/^\s*-?\s*(?:if|with|group|ref|name|title|key)\s*:/.test(l.code)) {
      add({ id: 'ci-injection', level: 'high', title: () => `CI pastes ${show(inj[1], 50)} into a script`, why: 'Whoever writes that text can put shell commands in it.', check: 'Pass it through env: and use "$VAR" in the script.', file, line: l.n, raw: l.text });
    }
    const uses = /\buses:\s*["']?([\w.-]+)\/([\w./-]+)@([\w./-]+)/.exec(l.code);
    if (uses && !/^[0-9a-f]{40}$/.test(uses[3]) && !/^(actions|github|docker)$/i.test(uses[1])) {
      const act = `${uses[1]}/${uses[2]}`;
      const before = old.find((o) => o.includes(`${act}@`));
      const wasPinned = before && /@[0-9a-f]{40}/.test(before);
      if (before && !wasPinned) continue;
      const branch = /^(main|master|develop|latest|HEAD)$/.test(uses[3]);
      add({ id: 'ci-unpinned', level: branch || wasPinned ? 'medium' : 'low', items: [`${act}@${uses[3]}`], title: (n) => (wasPinned ? `${list(n)} is no longer pinned to an exact commit` : `CI runs ${list(n)}, which is not pinned to a commit`), why: 'Its owner, or someone who takes over their account, can change what runs in your CI.', check: 'Pin it to the full commit hash of the version you reviewed.', file, line: l.n, raw: l.text });
    }
  }
}

function infraOpen(file, add) {
  for (const h of file.hunks) h.lines.forEach((l, i) => {
    if (l.t !== '+' || !/["']?(?:0\.0\.0\.0\/0|::\/0)["']?/.test(l.code)) return;
    if (/destination|route|egress/i.test(l.code)) return;
    let way = '';
    const block = [];
    for (let b = i; b >= 0 && b > i - 25; b--) {
      if (h.lines[b].t === '-') continue;
      const c = h.lines[b].code;
      block.push(c);
      const m = /\b(ingress|egress|aws_route|route_table|SecurityGroupIngress|SecurityGroupEgress|source_ranges)\b/i.exec(c);
      if (m) { way = /ingress|source_ranges/i.test(m[1]) ? 'in' : 'out'; break; }
      if (b !== i && /^\s*\}?\s*(resource|module|data)\b/.test(c)) break;
    }
    if (/source_ranges|cidr_blocks|CidrIp|cidr/i.test(l.code) && !way) way = 'in';
    if (way !== 'in') return;
    const ports = [...block, ...h.lines.slice(i, i + 8).filter((x) => x.t !== '-').map((x) => x.code)].join('\n').match(/\b(?:from_port|to_port|FromPort|ToPort|ports?)["']?\s*[=:]\s*\[?\s*["']?(\d+)/g)?.map((p) => /(\d+)$/.exec(p)[1]) || [];
    if (ports.length && ports.every((p) => p === '443' || p === '80')) return;
    const known = { 22: 'SSH', 3389: 'remote desktop', 5432: 'PostgreSQL', 3306: 'MySQL', 6379: 'Redis', 27017: 'MongoDB', 9200: 'Elasticsearch', 1433: 'SQL Server' };
    const p = ports.find((x) => known[x]) || ports[0];
    add({ id: 'infra-open', level: 'high', title: () => (p ? `Port ${p}${known[p] ? ` (${known[p]})` : ''} is opened to the whole internet` : 'A firewall rule lets in the whole internet'), why: 'Bots find an open port within minutes and start guessing passwords.', check: 'Limit it to your office, VPN or private network range.', file, line: l.n, raw: l.text });
  });
}

// Known token shapes keep their public prefix when shown; a password is hidden whole.
const hideAll = (s) => (s.id === 'url-password' ? s.value : null);
const SECRET_FILE = /(^|\/)(\.env(\.(local|prod|production|live|staging))?|id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(p12|pfx|jks|keystore|ppk)|\.netrc|\.pgpass|\.htpasswd|credentials\.json|service[-_]?account[\w-]*\.json|client_secret[\w.-]*\.json|kubeconfig|\.dockercfg)$/i;

function secretRisks(file, add, was) {
  const testy = file.kind === 'test' || isExample(file.path) || /mock|fixture|testdata/i.test(file.path);
  if (file.kind === 'lock' || file.kind === 'asset') return;
  const b = baseName(file.path);
  if (file.status !== 'removed' && SECRET_FILE.test(file.path) && !testy) {
    const filled = file.hunks.flatMap((h) => h.lines).find((l) => l.t === '+' && /^\s*(?:export\s+)?\w*(SECRET|PASSWORD|PASSWD|TOKEN|API_?KEY|PRIVATE)\w*\s*=\s*["']?(?!["']?\s*$)/i.test(l.text) && !looksFake(l.text.split('=').slice(1).join('=')));
    const env = b.toLowerCase().startsWith('.env');
    if (!env || filled || file.status === 'added') add({ id: 'secret-file', level: !env || filled ? 'high' : 'medium', items: [b], title: (n) => (env ? `${list(n)} is committed${filled ? ' with real-looking secrets in it' : ''}` : `The key file ${list(n)} is committed`), why: 'Everyone who can read the repository, now or later, can read what is in it.', check: env ? 'Remove it from git, ignore it, and replace any real values.' : 'Remove it from git and replace the key.', file, line: filled?.n ?? null, raw: filled ? `${/^\s*(?:export\s+)?(\w+)/.exec(filled.text)[1]}=[hidden]` : file.path });
  }
  for (const h of file.hunks) {
    h.lines.forEach((l, i) => {
      if (l.t === ' ') return;
      const pem = PRIVATE_KEY.exec(l.text);
      if (l.t === '-') {
        const gone = testy ? null : findSecrets(l.text)[0];
        if (gone && gone.id !== 'jwt') add({ id: 'secret-removed', level: 'medium', title: () => `Removes a ${gone.name}, but it is still in the git history`, why: 'Anyone with the repository can look at older commits and copy it.', check: 'Replace the key at the provider; deleting the line is not enough.', file, line: h.lines.find((x, k) => k > i && x.n)?.n ?? null, raw: l.text, only: hideAll(gone) });
        return;
      }
      if (testy) return;
      if (pem) {
        const next = h.lines[i + 1]?.text?.trim() || '';
        const inline = l.text.slice(pem.index + pem[0].length);
        if ((/^[A-Za-z0-9+/=]{40,}$/.test(next) && !looksFake(next)) || /(?:\\n|\s)[A-Za-z0-9+/=]{40,}/.test(inline)) add({ id: 'secret', level: 'high', title: () => 'A private key is in the code', why: 'Anyone who can read the repository can now act as its owner, even after it is deleted.', check: 'Replace the key now, then remove it from the code.', file, line: l.n, raw: pem[0] });
        return;
      }
      for (const s of findSecrets(l.text)) {
        if (s.id === 'jwt' && file.kind === 'docs') continue;
        const article = /^[aeio]/i.test(s.name) || /^AWS/.test(s.name) ? 'An' : 'A';
        add({ id: 'secret', level: 'high', title: () => `${article} ${s.name} is in the code`, why: 'Anyone who can read the repository can use it, even after the line is deleted.', check: 'Replace it at the provider now, then load it from the environment.', file, line: l.n, raw: l.text, only: hideAll(s), found: s.value });
      }
      if (file.kind === 'docs' || file.kind === 'generated') return;
      const named = findNamedSecret(l.text);
      if (named && !findSecrets(l.text).length && !was.has(squash(l.text))) add({ id: 'secret-maybe', level: 'medium', title: () => `${show(named.name, 40)} looks like a real secret written in the code`, why: 'It is a long random value, and git keeps it forever.', check: 'If it is real, replace it and load it from the environment.', file, line: l.n, raw: l.text, only: named.value });
    });
  }
}

function hiddenCharacters(file, add) {
  if (file.kind === 'lock' || file.kind === 'asset' || file.kind === 'docs') return;
  for (const h of file.hunks) for (const l of h.lines) {
    if (l.t !== '+') continue;
    const rtl = /[\u0590-\u08ff\ufb1d-\ufefc]/.test(l.text);
    if (/[\u202a-\u202e\u2066-\u2069]/.test(l.text) && !rtl) {
      add({ id: 'hidden-text', level: 'high', title: () => 'Invisible characters reorder this code on screen', why: 'What a reviewer sees is not what the computer runs (the "Trojan Source" trick).', check: 'Delete the characters and read the line again.', file, line: l.n, raw: l.text, invisible: true });
    } else if (/[A-Za-z0-9_$][\u200b\u2060\u180e\ufeff\u00ad]+[A-Za-z0-9_$]/.test(l.bare || '')) {
      add({ id: 'hidden-text', level: 'medium', title: () => 'An invisible character sits inside a name', why: 'Two names that look the same are different to the computer.', check: 'Retype the name by hand.', file, line: l.n, raw: l.text, invisible: true });
    } else if (/[A-Za-z][\u0400-\u04ff\u0370-\u03ff]|[\u0400-\u04ff\u0370-\u03ff][A-Za-z]/.test(l.bare || '') && /[A-Za-z_$]*(?:[A-Za-z][аеорсхуіјѕԁΑΒΕΖΗΙΚΜΝΟΡΤΥΧο]|[аеорсхуіјѕԁΑΒΕΖΗΙΚΜΝΟΡΤΥΧο][A-Za-z])/.test(l.bare)) {
      add({ id: 'hidden-text', level: 'medium', title: () => 'A name mixes look-alike letters from two alphabets', why: 'It reads like a normal name but is a different one.', check: 'Retype the name by hand.', file, line: l.n, raw: l.text });
    }
  }
}

function testRisks(files, add) {
  const codeTouched = files.some((f) => f.kind === 'code' && f.status !== 'removed' && f.additions > 0);
  const goneCode = files.filter((f) => f.kind === 'code' && f.status === 'removed').map((f) => baseName(f.path).toLowerCase().split('.')[0]);
  const movedTo = new Set(files.filter((f) => f.kind === 'test' && f.status === 'added').map((f) => baseName(f.path).toLowerCase()));
  const shrinking = files.filter((f) => f.kind === 'code').reduce((n, f) => n + f.deletions - f.additions * 2, 0) > 0;
  const dead = files.filter((f) => {
    if (f.kind !== 'test' || f.status !== 'removed' || !isCodeLang(f.lang)) return false;
    const stem = baseName(f.path).toLowerCase().replace(/[._-]?(tests?|spec|e2e)\b/g, '').replace(/^test_/, '').split('.')[0];
    return !movedTo.has(baseName(f.path).toLowerCase()) && !goneCode.some((g) => g === stem || g.includes(stem) || stem.includes(g));
  });
  if (dead.length && codeTouched && !shrinking) add({ id: 'tests-deleted', level: 'medium', items: dead.map((f) => baseName(f.path)), title: (n) => `${n.length > 1 ? `${n.length} test files are` : `The test file ${list(n)} is`} deleted while the code changes`, why: `${plural(dead.reduce((n, f) => n + f.deletions, 0), 'line')} of tests no longer protect this code.`, check: 'Ask what now covers the same cases.', file: dead[0], line: null, raw: dead[0].path });
  for (const f of files) {
    if (f.kind !== 'test' || !isCodeLang(f.lang)) continue;
    for (const h of f.hunks) h.lines.forEach((l, i) => {
      if (l.t !== '+') return;
      const c = l.bare;
      const near = h.lines.slice(Math.max(0, i - 2), i + 1).map((x) => x.code || '').join('\n');
      let kind = '';
      if (f.lang === 'js' && /(?:^|[^\w$.])(?:it|test|describe|suite)\.only\(|^\s*f(?:it|describe)\(/.test(c)) kind = 'only';
      else if (f.lang === 'js' && /(?:^|[^\w$.])(?:it|test|describe|suite)\.skip\(\s*["'`]|^\s*x(?:it|describe|test)\(/.test(l.code) && /\.skip\(|^\s*x/.test(c)) kind = 'skip';
      else if (f.lang === 'py' && /^\s*@(?:pytest\.mark\.skip\b(?!if)|(?:unittest\.)?skip\()/.test(c)) kind = 'skip';
      else if (f.lang === 'go' && /^\s*t\.Skip(?:f|Now)?\(/.test(c) && !/\bif\b/.test(near)) kind = 'skip';
      else if (f.lang === 'rust' && /^\s*#\[ignore/.test(l.code)) kind = 'skip';
      else if ((f.lang === 'java' || f.lang === 'kotlin') && /^\s*@(?:Disabled|Ignore)\b(?!On|If|For)/.test(c)) kind = 'skip';
      if (!kind) return;
      const wasThere = h.lines.some((x) => x.t === '-' && /skip|xit|only|ignore|Disabled/i.test(x.text));
      if (wasThere) return;
      if (kind === 'only') add({ id: 'test-only', level: 'medium', title: () => 'A leftover ".only" stops every other test in the file from running', why: 'The suite will look green while testing almost nothing.', check: 'Remove .only.', file: f, line: l.n, raw: l.text });
      else add({ id: 'test-skipped', level: codeTouched ? 'medium' : 'low', items: [String(l.n)], title: (n) => (n.length > 1 ? `${n.length} tests are switched off` : 'A test is switched off'), why: codeTouched ? 'It is skipped in the same change that touches the code.' : 'A skipped test protects nothing and is easily forgotten.', check: 'Fix it, or link the issue that will bring it back.', file: f, line: l.n, raw: l.text });
    });
  }
}

function dependencyRisks(files, add) {
  const d = dependencyChanges(files);
  for (const c of d) {
    if (c.dev && !c.odd) continue;
    if (c.odd) add({ id: 'dependency-source', level: 'medium', items: [c.name], title: (n) => `${list(n)} is installed straight from a URL or git branch`, why: 'What you get can change without a new version number.', check: 'Use a published version, or pin the exact commit.', file: c.file, line: c.line, raw: c.raw });
    else if (c.type === 'add' && !c.indirect && !c.action) add({ id: 'dependency-added', level: 'low', items: [c.name], title: (n) => `Adds ${n.length > 1 ? `${n.length} new dependencies` : 'a new dependency'}: ${list(n, 4)}`, why: 'Its code, and everything it depends on, now runs inside this project.', check: 'Check that it is maintained and is the package you meant.', file: c.file, line: c.line, raw: c.raw });
    else if (c.major && !c.indirect && !c.action) add({ id: 'dependency-major', level: 'medium', items: [`${c.name} ${c.from} to ${c.to}`], title: (n) => `Major version jump: ${list(n)}`, why: 'A new major version is allowed to break things that used to work.', check: 'Read its release notes for breaking changes.', file: c.file, line: c.line, raw: c.raw });
    else if (c.type === 'down') add({ id: 'dependency-down', level: 'low', items: [`${c.name} ${c.from} to ${c.to}`], title: (n) => `Goes back to an older version: ${list(n)}`, why: 'Older versions can bring back fixed bugs and security holes.', check: 'Make sure the reason is written down.', file: c.file, line: c.line, raw: c.raw });
  }
  for (const f of files) {
    if (baseName(f.path) === 'package.json') for (const h of f.hunks) for (const l of h.lines) {
      const m = l.t === '+' && /^\s*"(preinstall|install|postinstall)"\s*:\s*"([^"]+)"/.exec(l.code);
      if (m && !h.lines.some((x) => x.t === '-' && x.text.includes(`"${m[1]}"`))) add({ id: 'install-script', level: 'medium', title: () => `A script now runs on every install (${m[1]})`, why: 'It runs on every developer\'s machine and in CI, before anyone looks at the code.', check: 'Read what it does, or make it a separate command.', file: f, line: l.n, raw: l.text });
    }
    if (/^(package-lock\.json|yarn\.lock)$/.test(baseName(f.path))) for (const h of f.hunks) for (const l of h.lines) {
      const m = l.t === '+' && /"?resolved"?:?\s+"(?:git\+)?(https?|ssh):\/\/(?:[^/"@]*@)?([^/"]+)/.exec(l.text);
      if (m && !/(^|\.)(npmjs\.org|yarnpkg\.com|npmjs\.com|npm\.jsr\.io)$/.test(m[2])) add({ id: 'lock-source', level: 'medium', items: [m[2]], title: (n) => `The lockfile downloads a package from ${list(n)}`, why: 'It is not the usual npm registry, and lockfile edits are easy to miss in review.', check: 'Confirm that address is yours or expected.', file: f, line: l.n, raw: l.text });
    }
  }
  const locks = files.filter((f) => f.kind === 'lock');
  if (locks.length && !files.some((f) => f.kind === 'deps') && files.some((f) => f.kind === 'code' || f.kind === 'config')) {
    const f = locks[0];
    add({ id: 'lock-only', level: 'low', title: () => `${baseName(f.path)} changed but no dependency list did`, why: 'Installed versions move without anyone having asked for it in the open.', check: 'Confirm it was regenerated on purpose.', file: f, line: null, raw: f.path });
  }
}

function valueRisks(files, add) {
  for (const v of valueChanges(files)) {
    const f = v.file;
    if (f.kind === 'test' || NOT_REVIEWED.has(f.kind) || f.kind === 'deps' || isExample(f.path)) continue;
    const k = v.key.toLowerCase();
    const nums = v.kind === 'number' || v.kind === 'duration';
    const base = { file: f, line: v.line, raw: v.raw, items: [`${v.label} from ${v.from} to ${v.to}`] };
    if (v.kind === 'bool') {
      const guard = /(^|[_.-])?(secure|http_?only|verify\w*|csrf\w*|auth\w*|require\w*(?:auth|login|mfa|2fa)\w*|ssl\w*|tls\w*|encrypt\w*|sandbox\w*|validate\w*|rate_?limit\w*)$/.test(k) && !/^(authenticated|authoriz(ed|ing)|authenticating)$/.test(k);
      if (guard && /^false$/i.test(v.to)) add({ ...base, id: 'guard-off', level: 'high', title: () => `${show(v.key, 40)} is switched from true to false`, why: 'It reads like a protection, and it is now off by default.', check: 'Confirm it is meant for production, not left over from local testing.' });
      if (/^debug$/.test(k) && /^true$/i.test(v.to)) add({ ...base, id: 'debug-on', level: 'medium', title: () => 'Debug mode is switched on', why: 'Debug pages often show source code, settings and secrets to visitors.', check: 'Make sure production sets it to false.' });
      continue;
    }
    if (!nums) continue;
    const words = v.label.toLowerCase();
    const money = /\b(price|cost|fee|tax|vat|discount|commission|credit|payout|amount)\b/.test(words) && !/\b(cost factor|bcrypt)\b/.test(words);
    const login = /\b(session|token|jwt|cookie|otp|password|login)\b/.test(words) && /\b(timeout|ttl|expir\w*|age|lifetime|duration|max|attempts|length)\b/.test(words);
    const limit = /\b(timeout|limit|max|retries|retry|rate|quota|threshold|pool|concurrency|ttl|replicas|memory|workers)\b/.test(words);
    if (money) add({ ...base, id: 'money-changed', level: 'medium', title: (n) => `A money value changes: ${list(n)}`, why: 'Customers or invoices may be affected as soon as this ships.', check: 'Confirm the number with whoever owns pricing.' });
    else if (login) add({ ...base, id: 'login-limit', level: 'medium', title: (n) => `Login safety setting changes: ${list(n)}`, why: v.up ? 'A stolen or forgotten login stays useful for longer.' : 'People may be logged out or locked out sooner than they expect.', check: 'Confirm the new value fits your security rules.' });
    else if (limit) add({ ...base, id: 'limit-changed', level: 'low', title: (n) => `A limit changes: ${list(n)}`, why: 'Limits like this usually only matter under load, when it is too late to notice.', check: 'Make sure the services around it can cope with the new value.' });
  }
}

function sizeRisk(files, add) {
  const real = files.filter((f) => f.kind === 'code' || f.kind === 'config' || f.kind === 'migration');
  const del = real.reduce((n, f) => n + f.deletions, 0);
  const ins = real.reduce((n, f) => n + f.additions, 0);
  if (del >= 400 && del > ins * 3) {
    const big = [...real].sort((a, b) => b.deletions - a.deletions);
    add({ id: 'big-delete', level: del >= 1500 ? 'medium' : 'low', title: () => `Removes ${plural(del, 'line')} of code across ${plural(real.filter((f) => f.deletions).length, 'file')}`, why: 'Something nobody mentioned may still depend on part of it.', check: `Search for remaining uses, starting with ${show(baseName(big[0].path), 50)}.`, file: big[0], line: null, raw: `${big[0].path}: -${big[0].deletions}` });
  }
}

const AUTH_PATH = /(^|[/_.-])(auth|authn|authz|oauth2?|login|sessions?|permissions?|jwt|csrf|passwords?|acl|rbac|policies|policy)([/_.-]|$)/i;

/** "Effect": "Deny" in the same policy statement: it names everyone in order to refuse them. */
function denies(lines, i) {
  for (const step of [-1, 1]) for (let k = i + step; k >= 0 && k < lines.length && Math.abs(k - i) < 20; k += step) {
    const c = lines[k].t === '-' ? '' : lines[k].code;
    if (/["']Effect["']\s*:/.test(c)) return /:\s*["']Deny/.test(c);
    if (step < 0 ? /\{\s*$/.test(c) : /^\s*\}\s*,?\s*(?:\{|\]|$)/.test(c)) break;
  }
  return false;
}
/** The first added line that isn't an import, to point at. */
const firstReal = (f) => { const l = f.hunks.flatMap((h) => h.lines).find((x) => x.t === '+' && x.code.trim() && !/^\s*(import|from|use|using|require)\b/.test(x.code)); return { line: l?.n ?? null, raw: l?.text ?? f.path }; };
/** Whole words in the path only: "recharge" and "checkout" (git) are not about money. */
const MONEY = new Set(['payment', 'payments', 'billing', 'invoice', 'invoices', 'invoicing', 'refund', 'refunds', 'payout', 'payouts', 'paypal', 'stripe']);
const handlesMoney = (p) => { const w = p.replace(/\.[^./]+$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/); return w.some((x, i) => MONEY.has(x) || (x === 'charge' && w[i + 1] === 'card')); };

// data.files must already have .kind, .lang and annotated lines (analyze() does this).
export function findRisks(data, { deadline = Infinity } = {}) {
  const found = new Map();
  const secretsSeen = new Set();
  const add = (r) => {
    if (r.found) { if (secretsSeen.has(r.found)) return; secretsSeen.add(r.found); }
    const key = `${r.id}:${r.level}:${r.items ? '' : r.title([])}`;
    const old = found.get(key);
    if (old) { old.places++; if (r.items) old.items.push(...r.items); return; }
    found.set(key, { ...r, items: r.items ? [...r.items] : [], places: 1, order: found.size });
  };
  const files = data.files;
  const late = () => Date.now() > deadline;

  for (const f of files) {
    if (late()) break;
    // Lines that were already there and only moved are not news.
    const was = new Set();
    for (const h of f.hunks) for (const l of h.lines) if (l.t === '-') was.add(squash(l.text));
    secretRisks(f, add, was);
    hiddenCharacters(f, add);
    if (NOT_REVIEWED.has(f.kind) || f.status === 'removed') continue;
    if (f.kind === 'migration' || f.lang === 'sql') { if (f.kind !== 'test') { migrationRisks(f, add); if (f.kind === 'migration' && ![...found.values()].some((r) => r.file === f)) namedDrop(f, add); } }
    if (f.kind === 'ci') ciRisks(f, add);
    if (f.kind === 'test' || isExample(f.path)) continue;
    if (f.kind === 'code' || f.kind === 'config') { authRemoved(f, add, files); limitsLoosened(f, add, files); openRoute(f, add); }
    if (['tf', 'yaml', 'json'].includes(f.lang)) infraOpen(f, add);
    for (const h of f.hunks) {
      for (let i = 0; i < h.lines.length; i++) {
        const l = h.lines[i];
        if (l.t !== '+' || !l.code.trim() || was.has(squash(l.text))) continue;
        for (const r of LINE_RULES) {
          if ((r.langs && !r.langs.includes(f.lang)) || (r.kinds && !r.kinds.includes(f.kind))) continue;
          const text = r.bare ? l.bare : l.code;
          const m = r.re.exec(text);
          if (!m || r.not?.test(text) || r.raw?.test(l.text)) continue;
          // The rule text itself, in a list of patterns, is not an offence.
          if (!r.bare && new RegExp('^\\s*(?:re|pattern|regex)\\s*[:=]').test(l.code)) continue;
          if (r.id === 'auth-skipped' && /\\[bsw]/.test(l.code)) continue; // a scanner's own search pattern
          if (/Principal/.test(m[0]) && denies(h.lines, i)) continue;
          const level = r.id === 'shell-input' && !USERISH.test(text) && r.level === 'high' ? 'medium' : r.level;
          add({ id: r.id, level, title: () => r.title(m), why: r.why, check: r.check, file: f, line: l.n, raw: l.text });
        }
        const inj = isCodeLang(f.lang) && f.lang !== 'sql' ? sqlInjection(l.code, f.lang) : null;
        if (inj) add({ id: 'sql-built', level: inj.value ? 'high' : 'medium', items: [inj.name], title: (n) => `A database query is glued together with ${list(n)}`, why: 'If that value comes from a user, they can read or change any data.', check: 'Pass it as a query parameter instead.', file: f, line: l.n, raw: l.text });
        if (f.kind !== 'migration' && isCodeLang(f.lang) && f.lang !== 'sql') {
          const q = /["'`]\s*(DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|DROP\s+TABLE(?:\s+IF\s+EXISTS)?)\s+[`"]?([\w.]+)[`"]?\s*;?\s*(["'`])/i.exec(l.code);
          if (q) add({ id: 'sql-wipe', level: 'medium', items: [q[2]], title: (n) => `The code can now wipe the ${n.length > 1 ? 'tables' : 'table'} ${list(n)}`, why: `${q[1].toUpperCase().split(/\s+/)[0]} with no condition removes everything in it.`, check: 'Confirm it can never run against production data by accident.', file: f, line: l.n, raw: l.text });
        }
        // except: pass, and catch { } over two lines
        const next = h.lines.slice(i + 1).find((x) => x.t !== '-');
        if (next && next.t === '+') {
          if (f.lang === 'py' && /^\s*except(?:\s+(?:Base)?Exception(?:\s+as\s+\w+)?)?\s*:\s*$/.test(l.code) && /^\s*pass\s*$/.test(next.code) && !/#/.test(next.text + l.text)) add({ id: 'error-hidden', level: 'low', title: () => 'Every error here is silently ignored', why: 'When this fails, nobody will find out, not even you.', check: 'Catch the one error you expect and log the rest.', file: f, line: l.n, raw: l.text });
          if (['js', 'java', 'kotlin', 'php'].includes(f.lang) && /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*$/.test(l.code) && /^\s*\}/.test(next.text)) add({ id: 'error-hidden', level: 'low', title: () => 'Errors are caught and dropped', why: 'When this fails, nobody will find out.', check: 'Log the error, or write down why it is safe to ignore.', file: f, line: l.n, raw: l.text });
        }
      }
      if (late()) break;
    }
    const logic = f.hunks.some((h) => h.lines.some((l) => l.t !== ' ' && /\b(?:if|verify|compare|allow|deny|expire|match|panic|raise|throw)\b|[=!]==?/.test(l.bare)));
    if (f.kind === 'code' && f.status === 'modified' && isCodeLang(f.lang) && AUTH_PATH.test(f.path.replace(/\.[^.]+$/, '')) && logic) {
      add({ id: 'auth-touched', level: 'low', items: [baseName(f.path)], title: (n) => `Login or permission code changes in ${list(n)}`, why: 'A small mistake here lets the wrong people in.', check: 'Get a second pair of eyes, and test with a user who should be refused.', file: f, ...firstReal(f) });
    }
    if (f.kind === 'code' && f.status === 'modified' && isCodeLang(f.lang) && handlesMoney(f.path) && logic) {
      add({ id: 'money-touched', level: f.additions + f.deletions >= 30 ? 'medium' : 'low', items: [baseName(f.path)], title: (n) => `Payment code changes in ${list(n)}`, why: 'A mistake here charges the wrong amount, charges twice, or not at all.', check: 'Try it in the payment provider\'s test mode, also with a retry and a refused card.', file: f, ...firstReal(f) });
    }
  }
  if (!late()) { testRisks(files, add); dependencyRisks(files, add); valueRisks(files, add); sizeRisk(files, add); }

  const ids = new Set([...found.values()].map((r) => r.id));
  // Say a thing once: the strong finding replaces the vague one.
  if ([...ids].some((i) => i !== 'auth-touched' && /^(auth|login)-/.test(i))) for (const [k, r] of found) if (r.id === 'auth-touched') found.delete(k);
  if (ids.has('money-changed')) for (const [k, r] of found) if (r.id === 'money-touched') found.delete(k);
  if (ids.has('ci-untrusted')) for (const [k, r] of found) if (r.id === 'ci-pr-target') found.delete(k);

  return [...found.values()]
    .sort((a, b) => RANK[a.level] - RANK[b.level] || a.order - b.order)
    .slice(0, 8)
    .map((r) => {
      const more = !r.items.length && r.places > 1 ? ` (${r.places} places)` : '';
      // Hide the exact value too, in case only this rule recognised it.
      const raw = r.only ? String(r.raw).split(r.only).join('[hidden]') : r.raw;
      return { id: r.id, level: r.level, title: clean(r.title(r.items) + more, 200), why: r.why, check: r.check, file: clean(r.file.path, 200), line: r.line ?? null, evidence: clean(raw, 160, r.invisible) };
    });
}

export function verdictOf(risks) {
  if (risks.some((r) => r.level === 'high')) return 'stop';
  return risks.some((r) => r.level === 'medium') ? 'look' : 'calm';
}
