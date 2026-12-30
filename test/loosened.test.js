// Protections that get weaker instead of disappearing with a bang.
import test from "node:test"; import assert from "node:assert/strict"; import { run } from "./helpers.js";
const ids = (p, l) => run([[p, l]]).facts.risks.map((r) => r.id);
const LOOSE = [
  ["token lasts longer", "src/token.js", "-  expiresIn: '15m',\n+  expiresIn: '30d',", "login-longer"], ["storage block off", "main.tf", "-  block_public_acls = true\n+  block_public_acls = false", "infra-public"],
  ["policy for everyone", "policy.json", '+      "Principal": "*",\n+      "Action": "s3:GetObject"', "infra-public"], ["cors switch", "src/config.ts", "+  CORS_ALLOW_ALL: boolFromEnv(true),", "cors-open"],
  ["limiter middleware", "src/app.js", "-app.use('/login', loginLimiter);\n app.post('/login', login);", "limit-removed"], ["limiter decorator", "views.py", '-@limiter.limit("5 per minute")\n def login():', "limit-removed"],
  ["rateLimit()", "src/app.js", "-app.use(rateLimit({ max: 5 }));\n app.listen(3000);", "limit-removed"], ["rack throttle", "app/a.rb", "-  throttle('logins/ip', limit: 5)\n   x", "limit-removed"]];
for (const [n, p, l, id] of LOOSE) test(`notices: ${n}`, () => assert.ok(ids(p, l).includes(id), ids(p, l).join()));
const FINE = [
  ["shorter token", "src/token.js", "-  expiresIn: '30d',\n+  expiresIn: '15m',", "login-longer"], ["image cache", "src/images.js", "-  maxAge: '1h',\n+  maxAge: '7d',", "login-longer"],
  ["block on", "main.tf", "+  block_public_acls = true", "infra-public"], ["cors switch off", "a.env", "+CORS_ALLOW_ALL=false", "cors-open"], ["scroll throttle", "src/ui.js", "-window.on('scroll', throttle(draw, 50));\n go();", "limit-removed"],
  ["limiter swapped", "src/app.js", "-app.use('/login', loginLimiter);\n+app.use('/login', loginLimiter, log);", "limit-removed"], ["route deleted with its limit", "src/app.js", "-app.post('/old', loginLimiter, old);\n go();", "limit-removed"],
  ["skip inside quoted test text", "test/a.test.js", "+    added: [\"it.skip('clamps', () => {\"],", "test-skipped"]];
for (const [n, p, l, id] of FINE) test(`leaves alone: ${n}`, () => assert.ok(!ids(p, l).includes(id), ids(p, l).join()));
