import test from 'node:test';
import assert from 'node:assert/strict';
import { says, run, fake } from './helpers.js';

// [what, files, first sentence (exact)]
const SAY = [
  ['timeout in minutes', [['src/auth.js', '-const SESSION_TIMEOUT_MINUTES = 15;\n+const SESSION_TIMEOUT_MINUTES = 60;']], 'Raises the session timeout from 15 to 60 minutes (auth.js)'],
  ['nested, in milliseconds', [['src/auth.js', ' const config = {\n   session: {\n-    maxAge: 15 * 60 * 1000,\n+    maxAge: 2 * 60 * 60 * 1000,\n   },\n }']], 'Raises the session max age from 15 minutes to 2 hours (auth.js)'],
  ['go duration', [['conn.go', '-\tdialTimeout := 5 * time.Second\n+\tdialTimeout := 30 * time.Second']], 'Raises the dial timeout from 5 to 30 seconds (conn.go)'],
  ['yaml', [['deploy/app.yaml', '-  replicas: 2\n+  replicas: 6']], 'Raises the replicas from 2 to 6 (deploy/app.yaml)'],
  ['C define', [['src/net.c', '-#define MAX_CLIENTS 100\n+#define MAX_CLIENTS 500']], 'Raises the max clients from 100 to 500 (net.c)'],
  ['switch', [['src/flags.ts', '-  newCheckout: false,\n+  newCheckout: true,']], 'Turns on `newCheckout` (flags.ts)'],
  ['new function', [['src/upload.ts', ' const a = 1;\n+\n+export async function retryUpload(file: File, times = 3) {\n+  return send(file, times);\n+}']], 'Adds function retryUpload() in upload.ts'],
  ['route gone', [['src/routes.js', "-app.get('/v1/export', exportAll);"]], 'Removes the route GET /v1/export (routes.js)'],
  ['python route', [['api.py', '+@app.post("/refunds")\n+def refund(order_id: int):\n+    return do(order_id)']], 'Adds the route POST /refunds (api.py)'],
  ['go method', [['store.go', '+func (s *Store) Purge(ctx context.Context) error {\n+\treturn nil\n+}']], 'Adds function Purge() in store.go'],
  ['rust', [['src/lib.rs', '+pub fn parse_date(s: &str) -> Option<Date> {\n+    None\n+}']], 'Adds function parse_date() in src/lib.rs'],
  ['ruby', [['app/cart.rb', '+  def empty?\n+    items.none?\n+  end']], 'Adds function empty?() in cart.rb'],
  ['java', [['src/Cart.java', '+    public Money total(List<Item> items) {\n+        return sum(items);\n+    }']], 'Adds function total() in Cart.java'],
  ['C', [['src/a.c', '+static int read_all(int fd, char *buf) {\n+    return 0;\n+}']], 'Adds function read_all() in a.c'],
  ['parameter', [['src/a.ts', '-export function send(file: File) {\n+export function send(file: File, signal: AbortSignal) {\n   return go(file);\n }']], 'send() now also takes `signal` (a.ts)'],
  ['rename', [['src/a.js', '-function getUser(id) {\n+function fetchUser(id) {\n   return db.get(id);\n }']], 'Renames getUser() to fetchUser() in a.js'],
  ['table', [['db/migrations/4.sql', '+CREATE TABLE refunds (\n+  id BIGINT PRIMARY KEY,\n+  amount INT NOT NULL\n+);', 'added']], 'Creates the database table refunds'],
  ['column', [['db/migrate/4_x.rb', '+  def change\n+    add_column :orders, :note, :text\n+  end', 'added']], 'Adds the database column orders.note'],
  ['dependency', [['package.json', '   "dependencies": {\n-    "express": "^4.19.2"\n+    "express": "^5.1.0"\n   }'], ['package-lock.json', '-      "version": "4.19.2",\n+      "version": "5.1.0",']], 'Updates express from 4.19.2 to 5.1.0'],
  ['python dependency', [['requirements.txt', '-requests==2.31.0\n+requests==2.32.3']], 'Updates requests from 2.31.0 to 2.32.3'],
  ['cargo', [['Cargo.toml', ' [dependencies]\n+serde = { version = "1.0", features = ["derive"] }']], 'Adds the dependency serde 1.0'],
  ['environment variable', [['src/a.js', '+const region = process.env.UPLOAD_REGION;']], 'Reads the environment variable UPLOAD_REGION (a.js)'],
  ['typo', [['README.md', '-Install teh package\n+Install the package']], 'Docs only: changes "teh" to "the" in README.md'],
  ['condition', [['src/a.py', ' def ship(order):\n-    if order.total > 50:\n+    if order.total >= 100:\n         return FREE']], 'In ship() (a.py), `order.total > 50` becomes `order.total >= 100`'],
  ['comment', [['src/a.js', '-// old words\n+// new words']], 'Only comments change in a.js'],
  ['moved', [['src/a.js', '-function slug(s) {\n-  return s;\n-}'], ['src/b.js', '+function slug(s) {\n+  return s;\n+}']], 'Moves slug() from a.js to b.js'],
  ['runtime', [['go.mod', '-go 1.22\n+go 1.24']], 'Now needs Go 1.24; before it was 1.22 (go.mod)'],
];
for (const [what, files, want] of SAY) test(`says: ${what}`, () => assert.equal(says(files)[0], want));

test('an error with quotes inside is told whole', () => {
  const s = says([['src/A.php', ' function check($file, $part) {\n+    throw new DeployException("{$file} has \\"{$part}\\", which cannot be checked.");\n }']]).join('\n');
  assert.match(s, /Adds the error "\{\$file\} has '\{\$part\}', which cannot be checked\."/);
});

test('a parameter that only became the last one is not a change', () => {
  const params = (a, b) => says([['src/Metadata.java', ` public class Metadata {\n     public Metadata(final Topology topology,\n-${a}\n+${b}\n         this.topology = topology;\n-        this.log = logContext.logger(getClass());\n     }\n }`]]).join('\n');
  const pad = ' '.repeat(20);
  assert.doesNotMatch(params(`${pad}final HostInfo host,\n-${pad}final LogContext logContext) {`, `${pad}final HostInfo host) {`), /becomes/);
  assert.match(says([['src/a.py', ' def stop(self):\n-    x = self.close\n+    x = self.close()']]).join('\n'), /becomes/);
});

test('brief: author note, no filler, no secrets, small', () => {
  const r = run([['src/pay/utils.js', ' function pay(a) {\n-  go(a);\n+  await go(a, 3);\n+  log(a);\n }'], ['test/pay.test.js', "+test('pays twice', () => {});"]],
    `Retry payments\n\n## Why\nThe bank drops **one in fifty** calls, see [the ticket](https://x.test/1).\nWe now try 3 times with ${fake.github}.\n\nCloses #12\n\nSigned-off-by: A <a@b.c>\nCo-authored-by: B <b@b.c>`);
  assert.match(r.forModel, /Author's note: Why: The bank drops one in fifty calls, see the ticket\. We now try 3 times/);
  assert.ok(!/Signed|Co-auth|https:|Closes|\*\*/.test(r.forModel), r.forModel);
  assert.ok(!r.forModel.includes(fake.github));
  assert.ok(!/Changes how/.test(r.forModel));
  assert.ok(r.forModel.length <= 3000);
  assert.ok(r.anchors.includes('src/pay/utils.js'));
});

test('files that share a name get their folder', () => {
  const s = says([['web/cart.js', '+function a1() {\n+  x();\n+}'], ['api/cart.js', '+function b1() {\n+  x();\n+}']]).join('\n');
  assert.match(s, /web\/cart\.js/);
  assert.match(s, /api\/cart\.js/);
});

test('always says something, five sentences at most', () => {
  for (const files of [[['x', '+y']], [['a.png', '+z']], [['src/a.weird', '-a\n+b']], [['a.css', '-  color: red;\n+  color: blue;']]]) {
    const c = says(files);
    assert.ok(c.length >= 1 && c.length <= 5 && c.every((x) => x.length > 8), JSON.stringify(c));
  }
});
test('half statements, lone names and bare tags are not news; settings and versions are', () => {
  const said = (l, path = 'src/a.js') => says([[path, l]]).join(' | ');
  for (const l of ['+const literal =', '+  value,', '+SplitButtonGroup', '-</div>\n+</Panel>']) assert.doesNotMatch(said(` go();\n${l}\n stop();`), /`(const literal =|value|SplitButtonGroup|<\/div>)`/, l);
  assert.match(said(' A=1\n-SHOP_KEY=\n B=2', '.env.example'), /SHOP_KEY=/);
});
test('a translation update names the languages, and keeps other news and English texts', () => {
  const w = '-  "a": "x",\n+  "a": "y",', some = [['locales/sv.json', w], ['locales/pt-BR/app.json', w], ['config/locales/devise.nl.yml', '-  a: x\n+  a: y']];
  assert.deepEqual(says(some), ['Updates the translations for 3 languages: Swedish, Brazilian Portuguese and Dutch']);
  const more = says([...some, ['src/pay.js', '+export function retry() {\n+  go();\n+}']]); assert.match(more[0], /3 languages/); assert.match(more[1], /retry/);
  for (const files of [some.slice(0, 2), [['src/lang/go.js', w], ['src/lang/js.js', w], ['src/lang/py.js', w]], [['locales/en.json', w]]]) assert.doesNotMatch(says(files).join(), /translations for/);
});
