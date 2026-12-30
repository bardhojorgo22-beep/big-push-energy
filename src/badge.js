// GET /badge.svg: a small sign for a README with the verdict on the newest public push. Only shapes and text; it reads the list in memory, so it costs nothing to make.
import { clean } from "./redact.js";

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MARK = 'fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"';
// words, how wide they are drawn, background, ink, and the same three signs as on the page (44 units wide)
const SAYS = {
  calm: ["Looks calm", 70, "#0a6b2d", "#fff", "M22 3A19 19 0 1 0 22 41 19 19 0 1 0 22 3Z", "M13 23L20 30 32 15"],
  look: ["Worth a look", 80, "#ffcf33", "#1d1206", "M22 3L43 40H1Z", "M22 16V27M22 33V34.5"],
  stop: ["Stop and check this one", 154, "#b80d07", "#fff", "M15 3H29L41 15V29L29 41H15L3 29V15Z", "M22 11V25M22 31V33"],
};
const WAITING = ["Stay tuned!", 74, "#2b170c", "#fff", "M3 9H41V35H3Z", "M12 22H13M22 22H22.5M31 22H32"];
const SEAM = 234; // where the blue sign ends

/** Buck, 28 pixels high: a set with rabbit ears, big hair, a bigger moustache */
const BUCK = '<path d="M12 7L7 2M18 7L23 2" stroke="#ffcf33" stroke-width="1.5" stroke-linecap="round"/><rect x="4" y="6" width="22" height="18" rx="3" fill="#ffcf33"/><rect x="6" y="8" width="18" height="14" rx="2" fill="#7fd6ff"/>'
  + '<path d="M9 22V13H21V22Z" fill="#f2b48a"/><path d="M8 15C7 8 23 8 22 15L20 13H10Z" fill="#4a2508"/><path d="M12 15.500H13.500M16.500 15.500H18" stroke="#1d1206" stroke-width="1.600"/><path d="M15 17C12 16 10 18 9.500 20 12 20 14 20 15 19 16 20 18 20 20.500 20 20 18 18 16 15 17Z" fill="#4a2508"/>';

/** @param index the studio's list, newest first. Private pushes and visitors' commits are skipped as if they weren't there. */
export function badge(index = []) {
  const e = index.find((x) => x.source === "watch" && !x.private), known = e && Object.hasOwn(SAYS, e.verdict);
  const [say, long, back, ink, shape, mark] = known ? SAYS[e.verdict] : WAITING, w = SEAM + 34 + long + 9;
  const title = `As seen on The Push Channel. ${known ? `${esc(clean(e.commit.repo, 80))} at ${esc(clean(e.commit.sha, 80).slice(0, 7))}: ${say}` : "No pushes to show yet"}`;
  // textLength keeps the words inside their box whatever font the reader has
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="28" viewBox="0 0 ${w} 28" role="img"><title>${title}</title>`
    + `<path d="M${SEAM - 2} 0H${w - 5}a5 5 0 0 1 5 5V23a5 5 0 0 1-5 5H${SEAM - 2}Z" fill="${back}"/><path d="M5 0H${SEAM}${"l5 3.5-5 3.5".repeat(4)}H5A5 5 0 0 1 0 23V5A5 5 0 0 1 5 0Z" fill="#1a2bd0"/>${BUCK}`
    + `<g font-family="Verdana,Geneva,DejaVu Sans,Arial,sans-serif" font-weight="bold" font-size="11"><text x="33" y="18" fill="#ffe14d" textLength="195" lengthAdjust="spacingAndGlyphs">AS SEEN ON THE PUSH CHANNEL</text>`
    + `<text x="${SEAM + 34}" y="18" fill="${ink}" textLength="${long}" lengthAdjust="spacingAndGlyphs">${say}</text></g>`
    + `<g transform="translate(${SEAM + 11} 5.500) scale(.4)"><path d="${shape}" fill="${ink}"/><path d="${mark}" stroke="${back}" ${MARK}/></g></svg>`;
}
