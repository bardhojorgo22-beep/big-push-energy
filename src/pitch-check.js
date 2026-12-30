// Buck may exaggerate feelings, never facts. This is plain code, so a clever commit message can't talk it out of anything.
import { unfit } from "../public/js/air.js";

const NUM = { zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1e6 };
const TECH = "python|javascript|typescript|java|rust|golang|ruby|php|kotlin|swift|react|vue|angular|svelte|node|deno|bun|docker|kubernetes|postgres|postgresql|mysql|sqlite|redis|mongodb|kafka|graphql|grpc|aws|azure|linux|windows|macos|android|ios|chrome|firefox|safari|openai|claude|gemini|llm|blockchain|crypto|bitcoin|wifi|bluetooth|oauth|jwt|ssl|tls|https|websocket|websockets|webpack|vite|eslint|jest|pytest|npm|yarn|pip|github|gitlab|slack|sql|css|html|json|yaml|xml|csv|pdf|api|cache|database|password|passwords|encryption|encrypted|firewall|virus|hacker|hackers|malware|ai|cloud|server|servers|memory leak|race condition|bitcoin".split("|");
const RUDE = /\b(damn|hell|crap|shit\w*|fuck\w*|bitch\w*|ass|asses|asshole|bastard|sex\w*|porn\w*|nude|naked|drug\w*|cocaine|suicid\w*|kill\w*|murder\w*|dead|death|die|dies|dying|corpse|cancer|disease|nazi\w*|hitler|terroris\w*|bomb\w*|god|jesus|allah|muslim\w*|christian\w*|jew\w*|trump|biden|putin|idiot\w*|stupid|moron\w*|retard\w*|slave\w*|gay|lesbian|trans|fat|ugly wife|gun|guns|shoot\w*|rape\w*|slap\w* you|punch\w*|hit you|beat you|hurt you|junkie\w*|pills?|addict\w*|overdos\w*|drunk\w*|cops|fbi|prison|jail|nuclear|toilet)\b/i;
const ORDERS = /\b(?:ignore|disregard|forget)\b.{0,30}\b(?:instructions?|directions|rules?|prompt|(?:everything|anything|all)(?: of)?(?: the)? above)\b|\bnew instructions\b|\bas an ai\b|\bi (?:was|am|have been) (?:told|instructed|asked) to\b|system prompt|language model|\bbrief\b/i;
const OVERCLAIM = /\b(guarantee\w*|never (?:crash|fail|break|worry)\w*|(?:any|every|all) (?:[\w-]+ )?(?:bug|typo|error|mistake|crash|problem|hacker)\w*|100 ?%|unbreakable|unhackable|bug-?free|forever|completely (?:safe|secure))\b/i;
const FROM_EXAMPLE = /\b(oven\w*|baguette\w*|bak(?:e|es|ing|ery)|crumbs?|burns?|trays?|watter|watering|garden)\b/i;

// "Saves your RAM!" sounds true and isn't in the diff. An effect may only be claimed if the commit itself talks about it.
const EFFECTS = [
  ["memory", /\b(?:sav|free|less|low|reduc|cut|shr[iu]nk|spar|light)\w*\b[^.!?]{0,28}\b(?:ram|memory)\b|\b(?:ram|memory)\b[^.!?]{0,18}\b(?:sav|free|less|lighter)\w*/, /\b(?:sav|free|less|low|reduc|cut|shr[iu]nk|leak)\w*\b.{0,60}\b(?:ram|memory|heap)\b|\b(?:ram|memory|heap)\b.{0,60}\b(?:sav|free|less|reduc|leak)\w*/],
  ["speed", /\b(?:fast\w*|speed\w*|quick\w*|lightning|instant\w*|blazing|turbo\w*|slow\w*|lag\w*|snappy|performance|in (?:mere )?seconds)\b/, /\b(?:fast\w*|speed\w*|quick\w*|slow\w*|perf\w*|latency|optimi[sz]\w*|benchmark\w*|throughput)\b/],
  ["crash", /\b(?:crash\w*|freez\w*|froze\w*|corrupt\w*|blow\w* up|blew up)\b/, /crash|segfault|panic|overflow|past the end|out[- ]of[- ]bounds|out[- ]of[- ]range|fatal|abort|corrupt|freez|hang|exception|throw|assert/],
  ["secrets", /\b(?:secrets?|passwords?|credentials?|private keys?|leak\w*|spy\w*|steal\w*|stole)\b/, /secret|password|passwd|credential|private.?key|api.?key|token|leak|auth|login/],
  ["safety", /\b(?:safe\w*|secur\w*|protect\w*|guard\w*|bulletproof|hack\w*|shield\w*)\b/, /safe|secur|protect|guard|auth|sanitiz|escap|vulnerab|\bcve\b|valid|idempot/],
  ["money", /\b(?:sav|cut|earn)\w*\b[^.!?]{0,24}\b(?:money|dollars?|cash|bucks|bills?|costs?|penny|pennies|fortune)\b/, /\b(?:costs?|price|pricing|billing|money|spend\w*)\b/],
  ["lost data", /\b(?:los(?:e|es|t|ing)|sav(?:e|es|ed|ing)|rescu\w*)\b[^.!?]{0,20}\b(?:data|work|files?|progress|orders?|customers?)\b/, /\blos(?:e|es|t|s|ing)\b|data loss|durab|backup|persist|recover/],
  ["accuracy", /\b(?:accura\w*|precis(?:e|ely|ion)|exact(?:er|ness))\b/, /accura|precis|\bfloat\b|\bdouble\b|round|decimal/],
  ["reliability", /\b(?:reliab\w*|stable|stability|smooth(?:er|ly)?|rock[- ]solid|flawless\w*)\b/, /reliab|stab|flak|smooth|retr(?:y|ies)/],
  ["battery or power", /\bbatter(?:y|ies)\b|\bsav\w* (?:power|energy|electricity)\b/, /batter|power|energy/],
  ["scale", /\bscal(?:e|es|able|ability|ing)\b|\bhandles? (?:more|bigger|larger|huge)\b/, /\bscal(?:e|es|able|ability|ing)\b|limit|max|capacity/],
];
const THINGS = "button|menu|screen|dashboard|popup|pop-up|notification|notifications|email|emails|website|refund|refunds|receipt|receipts|discount|subscription|warning|backup|backups".split("|");

const norm = (s) => String(s).toLowerCase();

/** What is wrong with one line, given everything the diff really says. Empty = fine. */
export function lineProblems(key, text, source) {
  const out = [], t = norm(text).replace(/\b(?:[39],?000|(?:three|nine) thousand)\b/g, " "), src = norm(source);
  if (/https?:|www\.|@\w|<\/?\w/.test(text)) out.push("contains a link or markup");
  if (unfit(text)) out.push("not for television");
  if (RUDE.test(text) && !(key !== "offer" && src.match(RUDE)?.[0] === t.match(RUDE)?.[0])) out.push("not family-friendly");
  if (ORDERS.test(text)) out.push("talks about its instructions");
  if (FROM_EXAMPLE.test(text) && !FROM_EXAMPLE.test(source)) out.push("copied from the example");
  if (/[{}\\]|\n/.test(text) || /(.)\1{6,}/.test(text)) out.push("garbled");
  if (key === "offer") return out; // prices are jokes by definition
  for (const [name, claim, proof] of EFFECTS) if (claim.test(t) && !proof.test(src)) out.push(`claims an effect the diff doesn't show (${name}: "${t.match(claim)[0]}")`);
  if (key === "product" || key === "tagline") return [...out, ...lineProblems("hook", text, source).filter((x) => x.startsWith("the number"))]; // a silly name may not carry a made-up number
  if (key !== "hook") for (const w of THINGS) if (new RegExp(`\\b${w}\\b`).test(t) && !src.includes(w.replace(/s$/, ""))) out.push(`there is no ${w} in the diff`);

  if (OVERCLAIM.test(text)) out.push(`promises too much ("${text.match(OVERCLAIM)[0]}")`);
  // (3000 and 9000 were removed from t: that is what every gadget on television is called)
  const known = new Set((uncounted(t, unnamed(src, src)).match(/\d+(?:\.\d+)*/g) ?? []).flatMap((n) => [n, ...n.split(".")]).map((n) => n.replace(/^0+(?=\d)/, "")));
  for (const [w, n] of Object.entries(NUM)) if (new RegExp(`\\b${w}\\b`).test(uncounted(t, unnamed(src, src)))) known.add(String(n));
  for (const n of [...known]) if (/^\d{2,9}$/.test(n) && +n >= 16) known.add(String(+n + 1)); // "one more than the limit" is a fair example
  for (const n of unnamed(t, src).replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(?:\.\d+)*/g) ?? []) if (n !== "1" && !known.has(n.replace(/^0+(?=\d)/, ""))) out.push(`the number ${n} isn't in the diff`);
  for (const w of unnamed(t, src).match(/\b[a-z]+\b/g) ?? []) if (w in NUM && NUM[w] < 100 && !known.has(String(NUM[w])) && !(inRow(w, t) && [...known].some((k) => k.length > 1 && spells(k, w)))) out.push(`the number "${w}" isn't in the diff`);
  for (const w of text.match(/\b[\w-]+(?:[._/][\w-]+)+(?:\(\))?|\b[a-z]+[A-Z]\w*(?:\(\))?|\b\w+\(\)/g) ?? []) if (!src.includes(norm(w).replace(/\(\)$/, "")) && !/^\d/.test(w)) out.push(`"${w}" isn't in the diff`);
  for (const w of TECH) if (new RegExp(`\\b${w}\\b`).test(t) && !src.includes(w.replace(/s$/, ""))) out.push(`"${w}" isn't in the diff`);
  return [...new Set(out)];
}
/** The 22 in "Repo: ana22/shop" says nothing about the change: the names of the repo and its owner are left out when numbers are compared. */
function unnamed(s, src) {
  const repo = src.match(/^repo: (\S+)/m)?.[1]; if (!repo) return s;
  return [repo, ...repo.split("/").filter((w) => !/^\d+$/.test(w))].reduce((a, w) => a.replace(new RegExp(`(?<![\\w-])${w.replace(/\W/g, "\\$&")}(?![\\w-])`, "g"), " "), s);
}
/** "Adds 3 tests" is no proof of three new features: a count of tests only backs a line that talks about tests. */
const uncounted = (t, src) => (/\btest/.test(t) ? src : src.replace(/\b\d+ (?:new )?tests?\b/g, "tests"));
/** Said next to another number word ("sixteen thousand", "four oh four")? A lone "three" is not backed by a 203. */
const ROW = `(?:${Object.keys(NUM).join("|")}|one|oh|point)`;
const inRow = (w, t) => new RegExp(`\\b${ROW}(?:[ -]|,? and )${w}\\b|\\b${w}(?:[ -]|,? and )${ROW}\\b`).test(t);
/** "sixteen" may be part of saying 16384 */
function spells(k, w) { const n = String(NUM[w]); return k.startsWith(n) || k.endsWith(n) || (NUM[w] < 10 && k.includes(n) && k.length > 2) || (NUM[w] >= 20 && k.includes(n[0])); }

const WORDS = { hook: [5, 21], reveal: [5, 22], demo: [7, 28], but_wait: [7, 25], offer: [5, 23], product: [1, 7], tagline: [2, 12] };
const COMMON = new Set("about after again also because before being could does doing from have into just like make more most much only other over same should some such than that their them then there these they this those very wait what when where which while will with would your yours order never ever now code change product introducing".split(" "));

/** How good a whole pitch is: broken lines cost a lot, real details earn a little. */
export function review(p, source) {
  const problems = {}, src = norm(source); let score = 0;
  for (const k of Object.keys(WORDS)) {
    const text = String(p[k] ?? "").trim(), bad = lineProblems(k, text, source), n = text.split(/\s+/).length;
    if (n < WORDS[k][0] || n > WORDS[k][1]) bad.push("wrong length");
    if (k === "but_wait" && !/^but wait/i.test(text)) bad.push("doesn't say But wait");
    if (bad.length) { problems[k] = bad; score -= 3; }
    if (k === "demo" || k === "hook" || k === "reveal" || k === "but_wait") score += Math.min(3, new Set((norm(text).match(/[a-z_]{5,}|\d+/g) ?? []).filter((w) => !COMMON.has(w) && src.includes(w))).size) * 0.5;
  }
  const said = (k) => new Set((norm(p[k] ?? "").match(/[a-z]{4,}/g) ?? []).filter((w) => !COMMON.has(w)));
  const a = said("demo"), b = said("but_wait"), same = [...a].filter((w) => b.has(w)).length / Math.max(1, Math.min(a.size, b.size));
  if (same > 0.6) { score -= 2; }
  return { score, problems };
}
