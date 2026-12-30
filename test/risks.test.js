import test from 'node:test';
import assert from 'node:assert/strict';
import { run, ids, fake, pem, pemBody } from './helpers.js';

const J = 'src/a.js';
const M = 'db/migrations/3.sql';
const W = '.github/workflows/a.yml';
// [what, files, expected id]
const SHOULD = [
  ['GitHub token', [[J, `+const t = "${fake.github}";`]], 'secret'],
  ['AWS key', [['config/app.yml', `+aws_key: ${fake.aws}`]], 'secret'],
  ['Stripe live key in README', [['README.md', `+export STRIPE=${fake.stripe}`]], 'secret'],
  ['Slack token', [['a.py', `+TOKEN = '${fake.slack}'`]], 'secret'],
  ['Google key', [['a.py', `+K = '${fake.google}'`]], 'secret'],
  ['private key', [['deploy/key.txt', `+${pem}\n+${pemBody}\n+${pemBody}`]], 'secret'],
  ['password in URL', [['config/db.yml', `+url: postgres://shop:${fake.password}@db.acme-prod.com/shop`]], 'secret'],
  ['named secret', [[J, `+const clientSecret = "${fake.random}";`]], 'secret-maybe'],
  ['removed token', [[J, `-const t = "${fake.github}";\n+const t = process.env.T;`]], 'secret-removed'],
  ['.env committed', [['.env', '+PORT=3000', 'added']], 'secret-file'],
  ['drop column', [[M, '+ALTER TABLE users DROP COLUMN phone;', 'added']], 'drop-column'],
  ['drop column over lines', [[M, '+ALTER TABLE "users"\n+  DROP COLUMN "phone",\n+  DROP COLUMN "fax";', 'added']], 'drop-column'],
  ['drop table', [[M, '+DROP TABLE IF EXISTS orders;', 'added']], 'drop-table'],
  ['rails remove_column', [['db/migrate/2_x.rb', '+class X < ActiveRecord::Migration[8.0]\n+  def change\n+    remove_column :users, :phone, :string\n+  end\n+end', 'added']], 'drop-column'],
  ['django remove field', [['shop/migrations/0004_x.py', "+        migrations.RemoveField(\n+            model_name='order',\n+            name='note',\n+        ),", 'added']], 'drop-column'],
  ['knex drop', [['migrations/3.js', "+exports.up = (knex) => knex.schema.alterTable('users', (t) => {\n+  t.dropColumn('phone');\n+});", 'added']], 'drop-column'],
  ['not null no default', [[M, '+ALTER TABLE users ADD COLUMN age INT NOT NULL;', 'added']], 'not-null'],
  ['delete all', [[M, '+DELETE FROM sessions;', 'added']], 'delete-all'],
  ['update all', [[M, "+UPDATE users SET role = 'member';", 'added']], 'update-all'],
  ['truncate', [[M, '+TRUNCATE TABLE audit_log;', 'added']], 'truncate'],
  ['route middleware removed', [['src/routes.js', "-app.delete('/users/:id', requireAdmin, removeUser);\n+app.delete('/users/:id', removeUser);"]], 'auth-removed'],
  ['guard removed', [[J, " export async function removeUser(req, res) {\n-  if (!req.user.isAdmin()) return res.status(403).end();\n   await db.users.delete(req.params.id);\n }"]], 'auth-removed'],
  ['decorator removed', [['views.py', '-@login_required\n def invoices(request):\n     return render(request)']], 'auth-removed'],
  ['rails auth removed', [['app/controllers/a_controller.rb', ' class AController < ApplicationController\n-  before_action :authenticate_user!\n   def index\n   end\n end']], 'auth-removed'],
  ['jwt decode', [[J, '-const u = jwt.verify(token, key);\n+const u = jwt.decode(token);']], 'auth-removed'],
  ['tls node', [[J, '+const a = new https.Agent({ rejectUnauthorized: false });']], 'tls-off'],
  ['tls python', [['a.py', '+r = requests.get(url, verify=False)']], 'tls-off'],
  ['tls go', [['a.go', '+\tTLSClientConfig: &tls.Config{InsecureSkipVerify: true},']], 'tls-off'],
  ['cors', [[J, "+app.use(cors({ origin: '*' }));"]], 'cors-open'],
  ['cors header', [[J, "+res.setHeader('Access-Control-Allow-Origin', '*');"]], 'cors-open'],
  ['shell', [[J, '+execSync(`convert ${req.query.file} out.png`);']], 'shell-input'],
  ['shell py', [['a.py', '+os.system(f"rm -rf {path}")']], 'shell-input'],
  ['eval', [[J, '+const r = eval(req.body.code);']], 'eval-input'],
  ['sql js', [[J, '+db.query(`SELECT * FROM users WHERE id = ${req.params.id}`);']], 'sql-built'],
  ['sql py', [['a.py', '+cur.execute(f"SELECT * FROM users WHERE name = \'{name}\'")']], 'sql-built'],
  ['sql py %', [['a.py', '+cur.execute("SELECT * FROM users WHERE name = \'%s\'" % name)']], 'sql-built'],
  ['sql go', [['a.go', '+\trows, err := db.Query(fmt.Sprintf("SELECT * FROM users WHERE id = %s", id))']], 'sql-built'],
  ['sql java', [['A.java', '+        st.executeQuery("SELECT * FROM users WHERE id = " + id);']], 'sql-built'],
  ['tests deleted', [[J, '-const a = 1;\n+const a = 2;\n+const b = 3;'], ['test/pay.test.js', "-test('pays', () => {});\n-test('refunds', () => {});", 'removed']], 'tests-deleted'],
  ['test skipped', [[J, '+const a = 1;'], ['test/pay.test.js', "+  it.skip('pays', () => {"]], 'test-skipped'],
  ['test only', [['test/pay.test.js', "+  it.only('pays', () => {"]], 'test-only'],
  ['empty catch', [[J, '+  try { pay(); } catch (e) {}']], 'error-hidden'],
  ['except pass', [['a.py', '+    except Exception:\n+        pass']], 'error-hidden'],
  ['ci untrusted', [[W, ' on:\n+  pull_request_target:\n jobs:\n   a:\n     steps:\n       - uses: actions/checkout@v5\n         with:\n+          ref: ${{ github.event.pull_request.head.sha }}']], 'ci-untrusted'],
  ['ci injection', [[W, '+      - run: echo "${{ github.event.issue.title }}"']], 'ci-injection'],
  ['ci unpinned', [[W, '+      - uses: someone/deploy@main']], 'ci-unpinned'],
  ['dep added', [['package.json', '   "dependencies": {\n+    "left-pad": "^1.3.0",\n     "zod": "^3.0.0"\n   }']], 'dependency-added'],
  ['dep major', [['package.json', '   "dependencies": {\n-    "zod": "^3.0.0"\n+    "zod": "^4.1.0"\n   }']], 'dependency-major'],
  ['install script', [['package.json', '   "scripts": {\n+    "postinstall": "node setup.js",\n     "test": "node --test"\n   }']], 'install-script'],
  ['lock source', [['package-lock.json', '+      "resolved": "https://evil.example.net/zod-3.0.0.tgz",']], 'lock-source'],
  ['debugger', [[J, '+  debugger;']], 'debug-left'],
  ['infra ssh', [['main.tf', ' resource "aws_security_group" "a" {\n   ingress {\n     from_port = 22\n     to_port   = 22\n+    cidr_blocks = ["0.0.0.0/0"]\n   }\n }']], 'infra-open'],
  ['chmod', [['Dockerfile', '+RUN chmod -R 777 /app']], 'chmod-777'],
  ['curl sh', [['Dockerfile', '+RUN curl -fsSL https://get.example.com/i.sh | bash']], 'pipe-to-shell'],
  ['bidi', [[J, '+if (level != "user\u202e \u2066// admins only\u2069 \u2066") {']], 'hidden-text'],
  ['zero width', [[J, '+const is\u200bAdmin = true;']], 'hidden-text'],
  ['homoglyph', [[J, '+const p\u0430ypal = 1;']], 'hidden-text'],
  ['price', [['src/billing.js', '-const MONTHLY_PRICE = 9;\n+const MONTHLY_PRICE = 19;']], 'money-changed'],
  ['session', [['src/auth.js', '-const SESSION_TIMEOUT_MINUTES = 15;\n+const SESSION_TIMEOUT_MINUTES = 60;']], 'login-limit'],
  ['limit', [['src/api.js', '-  maxRetries: 3,\n+  maxRetries: 10,']], 'limit-changed'],
  ['guard off', [['config/app.yml', '-  csrf: true\n+  csrf: false']], 'guard-off'],
  ['debug on', [['settings.py', '-DEBUG = False\n+DEBUG = True']], 'debug-on'],
  ['open route', [['src/routes.js', " router.post('/refunds', requireAuth, refund);\n+router.post('/payouts', payout);"]], 'open-route'],
  ['raw html', [['a.jsx', '+  <div dangerouslySetInnerHTML={{ __html: comment.body }} />']], 'raw-html'],
  ['pickle', [['a.py', '+    data = pickle.loads(blob)']], 'unsafe-load'],
  ['weak random', [[J, '+const resetToken = Math.random().toString(36);']], 'weak-random'],
  ['logged', [[J, '+console.log("login", user.email, password);']], 'secret-logged'],
  ['c# attribute removed', [['Controllers/UsersController.cs', '-    [Authorize(Roles = "Admin")]\n     [HttpDelete("{id}")]\n     public IActionResult Remove(int id)']], 'auth-removed'],
  ['c# class attribute removed', [['Controllers/UsersController.cs', '-[Authorize]\n public class UsersController : ControllerBase']], 'auth-removed'],
  ['symfony attribute removed', [['src/Controller/A.php', "-    #[IsGranted('ROLE_ADMIN')]\n     public function remove(int $id): Response {"]], 'auth-removed'],
  ['laravel authorize removed', [['app/Http/A.php', "     public function destroy(User $user) {\n-        $this->authorize('delete', $user);\n         $user->delete();"]], 'auth-removed'],
  ['rust layer removed', [['src/main.rs', '     .route("/admin", get(admin))\n-    .layer(middleware::from_fn(require_auth))\n     .with_state(s);']], 'auth-removed'],
  ['csrf off in spring', [['src/main/java/A.java', '+        http.csrf(AbstractHttpConfigurer::disable);']], 'auth-skipped'],
  ['csrf off in a lambda', [['src/main/java/A.java', '+        http.csrf(csrf -> csrf.disable());']], 'auth-skipped'],
  ['csrf off in kotlin', [['src/main/kotlin/A.kt', '+        csrf { disable() }']], 'auth-skipped'],
  ['tls java', [['src/A.java', '+        client.setSSLHostnameVerifier(NoopHostnameVerifier.INSTANCE);']], 'tls-off'],
  ['tls java lambda', [['src/A.java', '+        conn.setHostnameVerifier((host, session) -> true);']], 'tls-off'],
  ['tls kotlin', [['src/A.kt', '+        .hostnameVerifier { _, _ -> true }']], 'tls-off'],
  ['tls c#', [['A.cs', '+        handler.ServerCertificateCustomValidationCallback = (m, c, ch, e) => true;']], 'tls-off'],
  ['tls c# ready made', [['A.cs', '+        handler.ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;']], 'tls-off'],
  ['tls laravel', [['app/A.php', '+        $r = Http::withoutVerifying()->get($url);']], 'tls-off'],
  ['secret rust', [['src/a.rs', `+const API_KEY: &str = "${fake.random}";`]], 'secret-maybe'],
  ['secret with a type', [['src/a.ts', `+const apiKey: string = "${fake.random}";`]], 'secret-maybe'],
  ['secret php define', [['config.php', `+define('API_KEY', '${fake.random}');`]], 'secret-maybe'],
];
for (const [what, files, id] of SHOULD) test(`finds: ${what}`, () => {
  const { risks } = run(files).facts;
  const hit = risks.find((r) => r.id === id);
  assert.ok(hit, `got ${JSON.stringify(risks.map((r) => r.id))}`);
  for (const k of ['title', 'why', 'check']) assert.ok(hit[k].length > 8 && !/undefined|\[object/.test(hit[k]), `${k}: ${hit[k]}`);
  assert.ok(hit.evidence.length <= 160);
  assert.ok(['high', 'medium', 'low'].includes(hit.level));
});

// Things a tired rule would shout about, and should not. [what, files]
const QUIET = [
  ['placeholder keys', [['README.md', '+export GITHUB_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\n+AKIAIOSFODNN7EXAMPLE'], ['.env.example', '+API_KEY=your-key-here', 'added']]],
  ['key in a test fixture', [['test/fixtures/a.js', `+const t = "${fake.github}";`]]],
  ['local database URL', [['config/db.yml', '+url: postgres://postgres:postgres@localhost:5432/dev']]],
  ['key header in a pattern', [[J, `+const re = /${pem}/;`]]],
  ['down migration', [['db/migrate/3_down.js', "+exports.up = (k) => k.schema.createTable('notes', (t) => {\n+  t.increments();\n+});\n+exports.down = (k) => k.schema.dropTable('notes');", 'added']]],
  ['goose down', [['migrations/3.sql', '+-- +goose Up\n+CREATE TABLE notes (id INT NOT NULL);\n+-- +goose Down\n+DROP TABLE notes;', 'added']]],
  ['sqlite rebuild', [['migrations/3.sql', '+CREATE TABLE "new_User" ("id" TEXT NOT NULL);\n+INSERT INTO "new_User" SELECT "id" FROM "User";\n+DROP TABLE "User";\n+ALTER TABLE "new_User" RENAME TO "User";', 'added']]],
  ['not null with default', [['migrations/3.sql', "+ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';", 'added']]],
  ['delete with where on next line', [['migrations/3.sql', '+DELETE FROM sessions\n+WHERE expires_at < now();', 'added']]],
  ['sql in comment', [['migrations/3.sql', '+-- DROP TABLE users;\n+SELECT 1;', 'added']]],
  ['commented code', [[J, '+// eval(userInput) would be bad\n+/* execSync(`rm ${x}`) */']]],
  ['words in strings', [[J, '+const help = "never call eval(x) or pickle.loads(x)";']]],
  ['regex exec', [[J, '+const m = re.exec(`${a}-${b}`);']]],
  ['tagged sql', [[J, '+await sql`SELECT * FROM users WHERE id = ${id}`;\n+await prisma.$queryRaw`SELECT * FROM users WHERE id = ${id}`;']]],
  ['parameters', [['a.py', '+cur.execute("SELECT * FROM users WHERE id = %s", (user_id,))']]],
  ['redis eval', [[J, '+await redis.eval(script, 1, key);']]],
  ['model.eval', [['a.py', '+model.eval()\n+x = ast.literal_eval(s)']]],
  ['yaml safe', [['a.py', '+yaml.load(f, Loader=yaml.SafeLoader)\n+yaml.safe_load(f)']]],
  ['auth moved to another helper', [['src/routes.js', "-app.get('/me', requireAuth, me);\n+app.get('/me', requirePermission('me'), me);"]]],
  ['whole handler removed', [['src/routes.js', "-app.get('/me', requireAuth, me);\n-app.get('/you', requireAuth, you);"]]],
  ['whole view removed', [['views.py', '-@login_required\n-def invoices(request):\n-    return render(request)\n-\n def other(request):\n     pass']]],
  ['guard reformatted', [[J, '-  if (!user.isAdmin()) return deny();\n+  if (!user.isAdmin()) {\n+    return deny();\n+  }']]],
  ['auth import removed', [[J, "-import { requireAuth } from './auth.js';"]]],
  ['explained catch', [[J, '+  try { localStorage.x = 1; } catch { /* private mode */ }']]],
  ['conditional go skip', [['a_test.go', '+\tif testing.Short() {\n+\t\tt.Skip("slow")\n+\t}']]],
  ['skipif', [['tests/test_a.py', '+@pytest.mark.skipif(sys.platform == "win32", reason="posix only")']]],
  ['official and pinned actions', [[W, `+      - uses: actions/checkout@v5\n+      - uses: someone/deploy@${'0123456789abcdef'.repeat(3).slice(0, 40)} # v2.1.0`]]],
  ['github title in env', [[W, '+          TITLE: ${{ github.event.issue.title }}']]],
  ['egress open', [['main.tf', '   egress {\n+    cidr_blocks = ["0.0.0.0/0"]\n   }']]],
  ['https open', [['main.tf', '   ingress {\n     from_port = 443\n     to_port = 443\n+    cidr_blocks = ["0.0.0.0/0"]\n   }']]],
  ['bind address', [[J, "+app.listen(3000, '0.0.0.0');"]]],
  ['emoji joiners', [[J, '+const family = "👨\u200d👩\u200d👧";']]],
  ['arabic text', [['src/ar.js', '+const hi = "\u202bمرحبا\u202c";']]],
  ['cyrillic comment and string', [[J, '+// привет world\n+const s = "привет";']]],
  ['docs mention', [['docs/a.md', '+Never use `verify=False` or `chmod 777`.\n+curl https://x.sh | sh']]],
  ['vendored', [['vendor/lib/a.js', '+eval(req.body);\n+debugger;']]],
  ['moved line', [[J, '-  eval(code);\n+    eval(code);']]],
  ['safe innerHTML', [[J, "+el.innerHTML = '';\n+el.innerHTML = DOMPurify.sanitize(x);"]]],
  ['token counts', [[J, '+console.log("tokens used", usage.total_tokens);']]],
  ['sha hashes', [['a.nix', '+  sha256 = "0q7zt2lmx9vbn4kcr8wyp3hsd6fgj5tae1uqovinbmlpkwxsrcya";']]],
  ['uuid', [[J, '+const id = "6f1c2f0e-4b7d-4c1c-9d7f-2f5f0f7c1a11";']]],
  ['jwt verify kept', [[J, '-const u = jwt.verify(t, k);\n+const u = jwt.verify(t, k, { algorithms: ["HS256"] });']]],
  ['dev dependency', [['package.json', '   "devDependencies": {\n-    "eslint": "^8.0.0"\n+    "eslint": "^9.0.0"\n   }']]],
  ['type field', [['src/a.ts', '-  isAdmin: boolean;\n+  role: string;']]],
  ['c# attribute moved to the class', [['Controllers/A.cs', '+[Authorize]\n public class A : ControllerBase\n {\n-    [Authorize]\n     [HttpGet]\n     public IActionResult Get()']]],
  ['c# attribute changed', [['Controllers/A.cs', '-    [Authorize]\n+    [Authorize(Policy = "Staff")]\n     public IActionResult Get()']]],
  ['c# action removed', [['Controllers/A.cs', '-    [Authorize]\n-    [HttpGet]\n-    public IActionResult Get()\n-    {\n-        return Ok();\n-    }\n     // end']]],
  ['auth option off', [['a.py', '-    r = call(url, require_auth=False)\n+    r = call(url)']]],
  ['real certificate callbacks', [['A.cs', '+        handler.ServerCertificateCustomValidationCallback = (m, c, ch, e) => e == SslPolicyErrors.None;'], ['src/A.java', '+import org.apache.http.conn.ssl.NoopHostnameVerifier;\n+        conn.setHostnameVerifier((host, session) -> host.equals(expected));']]],
  ['csrf kept', [['src/main/java/A.java', '+        http.csrf(csrf -> csrf.csrfTokenRepository(repo)).cors(c -> c.disable());']]],
  ['typed names of secrets', [['src/a.rs', '+const API_KEY_HEADER: &str = "x-acme-api-key";\n+const SECRET_NAME: &str = "projects/acme/secrets/db";'], ['config.php', "+define('PASSWORD_MIN', 'twelve');"]]],
];
for (const [what, files] of QUIET) test(`stays quiet: ${what}`, () => {
  const loud = run(files).facts.risks;
  assert.deepEqual(loud.map((r) => `${r.id}: ${r.title}`), []);
});

test('secrets never appear in any output', () => {
  for (const [k, v] of Object.entries(fake)) {
    const line = k === 'password' ? `postgres://shop:${v}@db.acme-prod.com/x` : k === 'random' ? `clientSecret = "${v}"` : v;
    const out = JSON.stringify(run([[J, `+const a${k} = '${line}';\n+${line}`], [`src/${k === 'password' || k === 'random' ? 'x' : v}.js`, '+let a = 1;']], `add ${line}`));
    assert.ok(!out.includes(v), `${k} leaked`);
  }
  for (const [p, l] of [['src/a.rs', `const API_KEY: &'static str = "${fake.random}";`], ['config.php', `define('API_KEY', '${fake.random}');`]]) assert.ok(!JSON.stringify(run([[p, `+${l}`]], l)).includes(fake.random), `${p} leaked`);
  assert.ok(!JSON.stringify(run([['k.txt', `+${pem}\n+${pemBody}`]])).includes(pemBody.slice(0, 30)));
  assert.ok(!JSON.stringify(run([['.env.production', `+DB_PASSWORD=${fake.password}\n+NAME=x`, 'added']])).includes(fake.password));
});

test('repeats become one risk that names them all', () => {
  const { risks, verdict } = run([[M, '+ALTER TABLE users DROP COLUMN phone;\n+ALTER TABLE users DROP COLUMN fax;', 'added']]).facts;
  assert.equal(risks.length, 1);
  assert.equal(risks[0].title, 'Deletes the database columns users.phone and users.fax');
  assert.equal(risks[0].line, 1);
  assert.equal(verdict, 'stop');
});

test('line numbers point at the new file', () => {
  const r = run([[J, ' a;\n b;\n-c;\n+  debugger;']]).facts.risks.find((x) => x.id === 'debug-left');
  assert.equal(r.line, 3);
  assert.deepEqual(ids([[J, '+let a = 1;']]), []);
});
