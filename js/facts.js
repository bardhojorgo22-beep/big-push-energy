// "The fine print": the plain, useful half of the page.
import { h, s, clean, githubUrl, fileUrl, num, plural } from "./dom.js";

const VERDICTS = {
  stop: ["Stop and check this one", (n) => `${plural(n, "warning")} below. Read before you ship.`, "M15 3H29L41 15V29L29 41H15L3 29V15Z", "#b80d07", "M22 11V25M22 31V33"],
  look: ["Worth a look", (n) => (n ? `${plural(n, "thing")} to check below.` : "Nothing alarming, but it touches real code."), "M22 3L43 40H1Z", "#ffcf33", "M22 16V27M22 33V34.500"],
  calm: ["Looks calm", (n) => (n ? `${plural(n, "small note")} below.` : "No risky patterns found. That is a rule check, not a promise."), "M22 3A19 19 0 1 0 22 41 19 19 0 1 0 22 3Z", "#0a6b2d", "M13 23L20 30 32 15"],
};
const LEVEL = { high: "High risk", medium: "Medium risk", low: "Low risk" };

const bdi = (text, max, dir) => h("bdi", { dir }, clean(text, max));
const link = (href, ...kids) => (href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...kids) : h("span", {}, ...kids));

function when(iso) {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** `code` in a sentence becomes <code>, still as plain text nodes */
export const withCode = (t) => t.split("`").map((x, i, all) => (i % 2 && i < all.length - 1 ? h("code", { class: "in" }, x) : x));

export function renderFacts(root, ep, { back } = {}) {
  const { commit: c = {}, facts: f = {}, pitch = {} } = ep, risks = f.risks ?? [], files = f.files ?? [];
  const [head, line, shape, colour, mark] = VERDICTS[f.verdict] ?? VERDICTS.look;
  const icon = s("svg", { viewBox: "0 0 44 44", "aria-hidden": "true" }, s("path", { d: shape, fill: colour }), s("path", { d: mark, fill: "none", stroke: f.verdict === "look" ? "#231a00" : "#fff", "stroke-width": 5, "stroke-linecap": "round", "stroke-linejoin": "round" }));

  const row = (x) => h("tr", {},
    h("th", { scope: "row", class: "path" }, link(x.status === "removed" ? githubUrl(c.url) : fileUrl(c, x.path), bdi(x.path, 200, "ltr")), x.status && x.status !== "modified" ? ` (${clean(x.status, 20)})` : ""),
    h("td", { class: "kind" }, clean(x.kind, 14)),
    h("td", { class: "n" }, h("span", { class: "add" }, `+${num(x.additions)}`), h("span", { class: "del" }, `−${num(x.deletions)}`)));
  const body = h("tbody", {}, files.slice(0, 8).map(row));
  const rest = files.slice(8);
  const more = rest.length ? h("button", { type: "button", onclick: () => { body.append(...rest.map(row)); more.remove(); body.children[8]?.querySelector("a")?.focus(); } }, `Show ${rest.length} more files`) : null;

  const gist = document.querySelector("#gist"); // on a phone the verdict has to be on the first screen, not a scroll away
  if (gist) { gist.hidden = false; gist.className = `gist ${VERDICTS[f.verdict] ? f.verdict : "look"}`; gist.replaceChildren(icon.cloneNode(true), h("span", {}, h("strong", {}, head), h("span", {}, clean(risks[0]?.title ?? f.changes?.[0] ?? c.title, 110).replace(/`/g, ""))), h("b", { "aria-hidden": "true" }, "▾")); }
  root.replaceChildren(
    ...(back ? [h("p", { class: "note" }, "A new push just came in. ", h("button", { type: "button", onclick: back }, "Back to what you were reading"))] : []),
    h("h2", { class: "title" }, "The fine print"), h("p", { class: "sub" }, "This part is actually useful."),
    h("div", { class: "verdict" }, icon, h("p", {}, h("strong", {}, head), h("span", {}, line(risks.length)))),
    h("div", { class: "meta" },
      h("p", { class: "msg" }, bdi(c.title, 240)),
      h("p", { class: "who" }, bdi(c.author || "Unknown author", 80), " in ", bdi(c.repo, 140), c.branch ? [" on ", bdi(c.branch, 80)] : "", when(c.date) ? `, ${when(c.date)}` : "", c.count > 1 ? `, ${num(c.count)} commits` : ""),
      h("p", {}, link(githubUrl(c.url), `See ${clean(c.shortSha || String(c.sha ?? "").slice(0, 7), 12)} on GitHub`))),
    h("h3", {}, "What changed"),
    h("ul", { class: "changes" }, (f.changes?.length ? f.changes : ["No summary available. See the files below."]).map((t) => h("li", { dir: "auto" }, withCode(clean(t, 400))))),
    h("h3", {}, risks.length ? "Check before you ship" : "Risks"),
    risks.length ? h("ul", { class: "risks" }, risks.map((r) => h("li", {},
      h("h4", {}, h("span", { class: `lvl ${LEVEL[r.level] ? r.level : "low"}` }, LEVEL[r.level] ?? LEVEL.low), clean(r.title, 160)),
      h("p", { dir: "auto" }, clean(r.why, 400)),
      r.check ? h("p", { class: "check", dir: "auto" }, clean(r.check, 400)) : null,
      r.file ? h("p", { class: "where" }, link(fileUrl(c, r.file, r.line), bdi(r.file, 200, "ltr"), r.line ? `:${Number(r.line)}` : "")) : null,
      r.evidence ? h("code", { class: "ev", dir: "ltr" }, bdi(r.evidence, 200)) : null))) : h("p", {}, "The rules found nothing risky in this diff. They check patterns, not meaning, so a quick read is still a good idea."),
    h("h3", {}, `${plural(f.filesChanged ?? files.length, "file")}, `, h("span", { class: "add" }, `+${num(f.additions)}`), h("span", { class: "del" }, `−${num(f.deletions)}`)),
    h("table", { class: "files" }, h("caption", { class: "sr" }, "Files changed, with their kind and lines added and removed"), body), more ?? "",
    !pitch.lines?.length ? "" : h("details", {}, h("summary", {}, "What Buck says, in writing"), (pitch.lines ?? []).map((l) => h("p", { dir: "auto" }, clean(l.text, 400))),
      h("p", { class: "knit" }, pitch.writer === "model" ? "Jokes by a small local AI model, checked against the facts above. The facts are from rules, not AI." : "This pitch came from a template. The facts above are from rules, not AI.")),
    h("p", { class: "knit" }, "Buck’s sweater is knitted from this diff. Each striped row is a file: green stitches were added, red ones removed."));
}

export function renderTrouble(root, message, retry) {
  root.replaceChildren(h("h2", { class: "title" }, "The fine print"), h("p", { class: "sub" }, "This part is actually useful, once it loads."), h("p", { class: "note" }, message, " ", retry ? h("button", { type: "button", onclick: retry }, "Try again") : ""));
}
