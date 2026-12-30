// Wires the page together: state, channels, form, live events.
import { $, h, clean, num, plural } from "./dom.js";
import { Show } from "./show.js";
import { renderFacts, renderTrouble } from "./facts.js";
import { order } from "./receipt.js";

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const facts = $("#facts"), msg = $("#formmsg"), say = (t) => { $("#say").textContent = t; };
let state = null, current = null, turnedOn = false, busy = false, waiting = null, before = null, loadNo = 0;

const show = new Show({ say, onState(s) {
  if ((s === "down" || s === "break") && document.activeElement?.matches("#throw, #replay")) $("#aim").focus({ preventScroll: true }); // a disabled button drops the keyboard focus
  $("#throw").disabled = s === "off" || s === "down" || s === "break";
  $("#replay").disabled = s === "break" || busy;
  if (s === "idle" && waiting && !busy) { const id = waiting; waiting = null; setTimeout(() => interrupt(id), 900); }
} });

async function api(path, options) {
  let res;
  try { res = await fetch(path, { ...options, headers: { accept: "application/json", ...options?.headers } }); } catch { throw new Error("The studio did not answer. Check your connection and try again."); }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.error ? clean(body.error, 240) : res.status === 404 ? "That episode is not in the archive." : "The studio had a problem. Try again in a minute."), { status: res.status });
  return body;
}
const SHARE = "Send this show to a friend";
const usable = (ep) => ep && ep.facts && ep.commit && ep.pitch;

function put(ep, { play = false, back } = {}) {
  if (!usable(ep)) throw new Error("That episode arrived broken. Try another channel.");
  current = ep; $("#order").hidden = false; $("#share").hidden = !!ep.private || !ep.id; $("#share").textContent = SHARE;
  renderFacts(facts, ep, { back });
  show.load(ep);
  if (play && turnedOn) show.play();
  else if (turnedOn) { show.set("idle"); show.rest(); show.caption("Press Replay to hear the pitch."); }
  else show.preview();
  document.title = `${clean(ep.pitch.product, 60)} | Big Push Energy`;
  mark();
}
async function open(id, opts = {}) {
  const n = ++loadNo;
  try {
    const ep = await api(`./api/episodes/${encodeURIComponent(id)}`);
    if (n !== loadNo) return;
    put(ep, opts);
    if (opts.push !== false) history.pushState({ id }, "", `./?e=${encodeURIComponent(id)}`);
    say(`Now showing: ${clean(ep.commit.title, 120)}`);
  } catch (e) {
    if (n !== loadNo) return;
    if (current) { msg.textContent = e.message; } else renderTrouble(facts, e.message, boot);
    throw e;
  }
}
let allReruns = false;
let greeted = false; // he only introduces himself once
const pick = (id) => { if (busy) return; msg.textContent = ""; open(id, { play: true }).then(() => { if (matchMedia("(max-width: 860px)").matches) scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, () => {}); };

function mark() {
  document.querySelectorAll("[data-id]").forEach((b) => { const on = b.dataset.id === current?.id; if (b.classList.contains("ch")) b.setAttribute("aria-pressed", on); else on ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current"); });
}

function drawState() {
  const had = document.activeElement?.dataset?.id, box = document.activeElement?.closest?.("#channels, #reruns"); // these buttons are about to be replaced
  $("#channels").replaceChildren(...(state.samples ?? []).slice(0, 5).map((x, i) => h("button", { type: "button", class: "key ch", "data-id": x.id, title: clean(x.blurb, 160), "aria-pressed": "false", onclick: () => pick(x.id) }, h("b", { "aria-hidden": "true" }, String(i + 2)), h("span", {}, clean(x.label, 40)))));
  const st = state.status ?? {}, on = (v) => v === true || v?.connected === true || /^(connected|ok|on)$/i.test(v ?? "");
  const watching = (st.watching ?? []).map((r) => clean(r, 60));
  if (state.backup) $("#status").replaceChildren(h("li", { class: "off" }, "Backup copy: only the sample channels. The live version runs on a tiny budget and is mainly for the judges. ", h("a", { href: state.backup }, "Live version")));
  else $("#status").replaceChildren(
    h("li", { class: on(st.github) ? "on" : "off" }, on(st.github) ? "GitHub connected" : "GitHub not connected"),
    h("li", { class: on(st.slack) ? "on" : "off" }, on(st.slack) ? "Slack connected" : "Slack not connected"),
    h("li", { class: watching.length ? "on" : "off" }, watching.length ? ["Watching ", h("bdi", {}, watching[0]), watching.length > 1 ? ` and ${plural(watching.length - 1, "more repo", "more repos")}` : ""] : "Watching no repos yet"));
  const live = state.live ?? {}, left = Number(live.leftToday) || 0;
  $("#left").textContent = state.backup ? "This is the backup copy, so new pitches are off here. The sample channels all work." : !live.enabled ? "Live pitches are off right now. The sample channels and reruns still work." : left > 0 ? `${plural(left, "live pitch", "live pitches")} left today. The facts take seconds, Buck takes a minute or two.` : "Today's live pitches are used up. The sample channels and reruns still work.";
  $("#sell").disabled = busy || !live.enabled || left < 1;
  const list = state.episodes ?? [];
  $("#reruns").replaceChildren(...(list.length ? list.slice(0, 12).map((e, i) => {
    const d = new Date(e.createdAt), time = Number.isNaN(+d) ? "" : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return h("li", { class: i > 2 && !allReruns ? "more" : "" }, h("button", { type: "button", "data-id": e.id, onclick: () => pick(e.id) }, h("small", { class: "t" }, time), h("span", {}, h("b", {}, h("bdi", {}, clean(e.product, 80))), h("small", { class: "r" }, h("bdi", {}, clean(e.commit?.repo, 80)), ": ", h("bdi", {}, clean(e.commit?.title, 110)))), h("small", { class: `v-${e.verdict}` }, { stop: "Stop", look: "Look", calm: "Calm" }[e.verdict] ?? "")));
  }) : [h("li", {}, (state.backup ? "Reruns only play on the live version." : "No reruns yet. Paste a commit above to make the first one."))]));
  if (list.length > 3 && !allReruns) $("#reruns").append(h("li", { class: "all" }, h("button", { type: "button", onclick: () => { allReruns = true; drawState(); $("#reruns").children[3]?.querySelector("button")?.focus({ preventScroll: true }); } }, `Show all ${Math.min(12, list.length)} reruns`)));
  mark();
  if (had && box) box.querySelector(`[data-id="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
async function refresh() { state = await api("./api/state"); drawState(); }

async function boot() {
  try { await refresh(); } catch (e) { return renderTrouble(facts, e.message, boot); }
  const asked = new URLSearchParams(location.search).get("e");
  if (asked) { try { await open(asked, { push: false }); return; } catch { msg.textContent = "That rerun is not in the archive any more. Here is what is on now."; } }
  const pickId = state.now?.id ?? state.samples?.[0]?.id ?? state.episodes?.[0]?.id;
  if (state.now && usable(state.now)) put(state.now);
  else if (pickId) await open(pickId, { push: false }).catch(() => {});
  else renderTrouble(facts, "Nothing is on yet. Paste a public GitHub commit to start the first show.");
}

// ---------- buttons ----------
function setMuted(m, remember = true) {
  show.setMuted(m);
  $("#mute").setAttribute("aria-pressed", m);
  if (remember) store.set("bpe.muted", m ? "1" : "0");
}
function turnOn(quiet) {
  if (!current) return;
  turnedOn = true;
  if (quiet !== undefined) setMuted(quiet);
  show.play({ intro: !greeted }); greeted = true;
  if ($("#screen").getBoundingClientRect().top < 0) document.querySelector(".tv").scrollIntoView(); // small screens: the button is below the picture
  $("#aim").focus({ preventScroll: true });
}
$("#turnon").onclick = () => turnOn(false);
$("#turnon-quiet").onclick = () => turnOn(true);
$("#mute").onclick = () => setMuted(!show.muted);
$("#replay").onclick = () => turnOn();
$("#order").onclick = () => order(current);
$("#share").onclick = async () => {
  const b = $("#share"), url = new URL(`./?e=${encodeURIComponent(current.id)}`, location.href).href, title = `Buck is selling: ${clean(current.pitch.product, 60)}`;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) return navigator.share({ title, url }).catch(() => {}); // closing the sheet is fine
  try { await navigator.clipboard.writeText(url); b.textContent = "Link copied. Poor friend."; say("Link copied"); } catch { b.textContent = url; }
};
$("#throw").onclick = () => show.throwRandom();

addEventListener("pointerup", () => show.tapped()); addEventListener("keyup", () => show.tapped());
const aim = $("#aim");
let byKey = false;
aim.addEventListener("click", (e) => {
  if (show.state === "off") return turnOn();
  if (e.detail === 0 && (byKey || !(e.clientX || e.clientY))) return show.throwAtCross(); // Space or Enter, or a screen reader's click without a place
  const p = show.toStage(e.clientX, e.clientY);
  show.hideCross(); show.throwAt(p.x, p.y);
});
aim.addEventListener("pointerdown", () => { byKey = false; });
aim.addEventListener("blur", () => show.hideCross());
aim.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
  byKey = true;
  if (d) { e.preventDefault(); if (show.state !== "off") show.aim(...d); }
});
addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "m" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest?.("input, textarea")) return;
  setMuted(!show.muted);
});
addEventListener("popstate", () => { const id = new URLSearchParams(location.search).get("e"); if (busy) return; if (id) open(id, { push: false }).catch(() => {}); else if (state?.now) put(state.now); });

// ---------- a visitor's own commit ----------
const NOTES = { queued: (j) => (j.ahead > 0 ? `${plural(j.ahead, "commit")} ahead of yours. The facts are already here.` : "You are next."), reading: () => "Fetching the diff from GitHub and checking it for risks.", writing: () => "The facts are ready in the fine print. A small local model is writing the pitch, then checking it for fibs.", voicing: () => "Buck is in the booth. He does his own reverb." };

$("#pitch").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const input = $("#url"), url = input.value.trim(), fail = (t) => { msg.textContent = t; input.setAttribute("aria-invalid", "true"); input.focus(); msg.scrollIntoView({ block: "nearest" }); };
  msg.textContent = ""; input.removeAttribute("aria-invalid");
  if (!url) return fail("Paste a commit link first. It looks like https://github.com/owner/repo/commit/abc1234.");
  let ok = false;
  try { const u = new URL(url); ok = u.protocol === "https:" && /^(www\.)?github\.com$/.test(u.host) && /^\/[^/]+\/[^/]+\/(pull\/\d+\/)?commits?\/[0-9a-f]{7,64}/i.test(u.pathname); } catch { /* not a link */ }
  if (!ok) return fail("That is not a GitHub commit link. Open a commit on GitHub and copy its address. It ends in /commit/ and a long code.");
  if (document.activeElement === $("#sell")) $("#aim").focus({ preventScroll: true });
  busy = true; $("#sell").disabled = $("#replay").disabled = true; $("#sell").textContent = "Selling…";
  if (matchMedia("(max-width: 860px)").matches) scrollTo({ top: 0 });
  try {
    turnedOn = greeted = true; show.hypeStart(); $("#progress").textContent = "Sending your commit to the studio.";
    const { job } = await api("./api/pitch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
    let last = "", misses = 0, shown = false;
    for (const end = Date.now() + 12 * 60e3; ; await new Promise((r) => setTimeout(r, shown ? 1000 : 200))) {
      if (Date.now() > end) throw new Error("This one is taking too long. Try a smaller commit, or come back in a few minutes.");
      let j;
      try { j = await api(`./api/jobs/${encodeURIComponent(job)}`); misses = 0; } catch (err) { if ((err.status && err.status !== 429) || ++misses > 6) throw err; await new Promise((r) => setTimeout(r, 2000)); continue; }
      if (j.state === "failed") throw new Error(clean(j.error, 240) || "The pitch did not work out. Try another commit.");
      if (j.state === "done") { await show.hypeEnd(); await open(j.episodeId, { play: true }); input.value = ""; break; }
      // the useful part is ready long before the jokes are
      if (!shown && j.preview?.facts && j.preview.commit) { shown = true; show.hypeFacts(j.preview); renderFacts(facts, { ...j.preview, pitch: {} }); say(`${clean(j.preview.commit.author, 60)} pushed! The facts are ready. The pitch is still being written.`); }
      const note = NOTES[j.state]?.(j) ?? "Working on it.";
      if (note !== last) { $("#progress").textContent = last = note; }
    }
  } catch (err) {
    if (current) { show.load(current); renderFacts(facts, current); } show.endBreak(); fail(err.message);
  } finally {
    busy = false; $("#replay").disabled = false; $("#sell").textContent = "Sell it"; $("#progress").textContent = "";
    refresh().catch(() => { $("#sell").disabled = false; });
  }
});

// ---------- live pushes ----------
// The stream keeps a paid machine awake, so it closes after 3 quiet minutes and comes back with the visitor.
let events = null, idleTimer = 0, lastPoke = 0;
const QUIET = Number(new URLSearchParams(location.search).get("quiet")) || 180000;
function connect() {
  if (events) return;
  return; // no server, so no live pushes
  events.addEventListener("episode", (e) => { let id; try { id = JSON.parse(e.data).id; } catch { return; } if (typeof id === "string") arrived(id); });
}
function poke() {
  const now = Date.now();
  if (events && now - lastPoke < 2000) return;
  lastPoke = now;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { events?.close(); events = null; }, QUIET);
  if (!events) { connect(); if (state) refresh().catch(() => {}); }
}
["pointermove", "pointerdown", "keydown", "scroll"].forEach((t) => addEventListener(t, poke, { passive: true }));
document.addEventListener("visibilitychange", () => { if (!document.hidden) poke(); });

function arrived(id) {
  refresh().catch(() => {});
  if (busy || show.state === "play" || show.state === "break" || show.state === "down") waiting = id; // never cut off a pitch or a visitor's own job
  else interrupt(id);
}
async function interrupt(id) {
  let ep;
  try { ep = await api(`./api/episodes/${encodeURIComponent(id)}`); } catch { return; }
  if (!usable(ep) || busy) return;
  before = current;
  const y = scrollY;
  await show.newsFlash(ep);
  const old = before, reading = facts.contains(document.activeElement);
  put(ep, { play: true, back: old ? () => { put(old); facts.focus(); } : null });
  if (reading) facts.focus({ preventScroll: true });
  scrollTo({ top: y });
  say(`New push to ${clean(ep.commit.repo, 80)}: ${clean(ep.commit.title, 120)}`);
}

setMuted(store.get("bpe.muted") === "1", false);
api("./hype/hype.json").then((t) => show.stock(t), () => {});
boot().then(poke);
