// "Order now": a silly receipt for the commit on screen. The jokes are ours, the numbers and warnings are the real ones.
import { $, h, clean, num, plural } from "./dom.js";

const TERMS = {
  stop: ["RETURNS: yes, please. git revert is free today.", "This product is under recall. Read the warnings first."],
  look: ["RETURNS: keep git revert near a window.", "Batteries and a second reviewer not included."],
  calm: ["RETURNS: git revert, 24 hours a day.", "Looks calm. So does a sleeping goose."],
};

/** Rows for the receipt: [what, price or number, class]. Kept apart from the page so it can be tested. */
export function receiptRows(ep) {
  const f = ep.facts ?? {}, risks = f.risks ?? [];
  return [
    ["1 x " + clean(ep.pitch?.product, 60), "$0.00", "big"],
    [plural(f.filesChanged ?? 0, "file"), "incl."],
    ["Lines, fresh", `+${num(f.additions)}`], ["Lines, thrown out", `-${num(f.deletions)}`],
    ["Yelling", "FREE"], ["Yelling, removal of", "$49.99"], ["Foam spear, trade-in", "-$49.99"],
    ...risks.slice(0, 5).map((r) => [`WARNING: ${clean(r.title, 110)}`, "real", "warn"]),
    ...(risks.length > 5 ? [[`and ${risks.length - 5} more warnings`, "real", "warn"]] : []),
    ["TOTAL", "$0.00", "total"],
  ];
}

export function order(ep) {
  const box = $("#receipt") ?? document.body.appendChild(h("dialog", { id: "receipt", "aria-labelledby": "receipt-h" })), sha = clean(ep.commit?.shortSha || ep.commit?.sha?.slice(0, 7), 12);
  const bars = [...(ep.commit?.sha ?? "big push energy")].map((c) => h("i", { class: `w${1 + (c.charCodeAt(0) % 4)}` }));
  box.replaceChildren(h("div", { class: "slip" },
    h("h2", { id: "receipt-h" }, "The Push Channel"), h("p", {}, "Thank you for not hanging up!"), h("p", {}, "Order ", h("bdi", {}, sha), ", served by BUCK"), h("p", {}, h("bdi", {}, clean(ep.commit?.repo, 100))),
    h("table", {}, h("tbody", {}, receiptRows(ep).map(([a, b, c]) => h("tr", { class: c }, h("th", { scope: "row", dir: "auto" }, a), h("td", {}, b))))),
    ...(TERMS[ep.facts?.verdict] ?? TERMS.look).map((t) => h("p", {}, t)), h("p", {}, "This is a joke receipt. Nothing was sold."), h("div", { class: "barcode", "aria-hidden": "true" }, bars)),
    h("form", { method: "dialog" }, h("button", { class: "key" }, "Hang up")));
  box.onclick = (e) => { if (e.target === box) box.close(); };
  box.showModal(); box.scrollTop = 0; // the button at the bottom gets the focus, the title should still show first
}
