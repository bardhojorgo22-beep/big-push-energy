// "If you are not logged in, stop": noticed when it goes away, however it was written.
import test from "node:test"; import assert from "node:assert/strict"; import { run } from "./helpers.js";
const risks = (path, l) => run([[path, l]]).facts.risks, stop = (path, l) => risks(path, l).find((r) => r.id === "auth-stop-removed");
test("a removed plain login check is worth a look", () => {
  for (const [path, l, says] of [
    ["app.js", '-    if (page === "profile" && !isLoggedIn(getUser())) {\n-      show("home");\n-      return;\n-    }\n     show(page);', /logged in/],
    ["app.py", '-if not st.session_state.get("authenticated"):\n-    show_login()\n-    st.stop()\n main()', /logged in/],
    ["index.html", " <script>\n-  if (!u.emailVerified) {\n-    await signOut(auth);\n-  }\n   save();", /verified email/],
    ["api/invite.ts", '-  if (a?.currentLevel !== "aal2") return json({}, { status: 403 });\n   send();', /two-step/],
  ]) { const r = stop(path, l); assert.equal(r?.level, "medium", path); assert.match(r.title, says); }
});
test("kept, greeting-only and look-alike checks stay quiet", () => {
  for (const l of ["-  if (!isLoggedIn(u)) return;\n+  if (!isLoggedIn(user)) return;", "-  if (isLoggedIn(u)) {\n-    greet(u);\n-  }", "-  if (!pluggedIn) return;", "-  if (!ready) return;"]) assert.equal(stop("src/a.js", l), undefined, l);
});
test("a scanner that searches for csrf_exempt has not switched anything off", () => {
  assert.equal(risks("scan.go", "+var re = regexp.MustCompile(`@csrf_exempt\\b|csrf_exempt\\s*`)").some((r) => r.id === "auth-skipped"), false);
  assert.ok(risks("views.py", "+@csrf_exempt\n def pay(request):").some((r) => r.id === "auth-skipped"));
});
test("an answer of 401 or 403 that goes away is a removed check, whatever it looked at", () => {
  for (const [path, l, says] of [
    ["src/auth.js", " export function me(req, res) {\n-  if (!req.user) return res.status(401).end();\n   res.json(req.user);\n }", /logged in/],
    ["src/admin.js", " function wipe(req, res) {\n-  if (req.team.owner !== req.who) {\n-    log(req);\n-    return res.sendStatus(403);\n-  }\n   go();\n }", /permission/],
    ["api/orders.py", " def orders(request):\n-    if request.key not in KEYS:\n-        return Response(status=401)\n     return all()", /logged in/],
  ]) { const r = stop(path, l); assert.equal(r?.level, "medium", path); assert.match(r.title, says); }
});
test("reading somebody else's 401, moving a check or keeping it stays quiet", () => {
  for (const l of [
    " async function load() {\n-  if (reply.status === 401) throw new Error('log in again');\n   show(reply);\n }",
    " function a(req, res) {\n-  if (!req.user) return res.status(401).end();\n+  if (!req.user?.id) return res.status(401).json({});\n   go();\n }",
    " function a(req, res) {\n-  if (!req.body) return res.status(400).end();\n   go();\n }",
  ]) assert.equal(stop("src/a.js", l), undefined, l);
});
