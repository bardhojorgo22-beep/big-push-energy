// What Buck may not say on air. Used by the page and by the agent (src/pitch-check.js), so there is one list.
// "kill the process" may be said when the commit says it. These may not, whoever wrote them, and neither may a web address.
const NEVER = /\b(shit\w*|fuck\w*|bitch\w*|asshole\w*|bastard\w*|sex|sexy|sexual\w*|porn\w*|nudes?|nazi\w*|hitler|idiot\w*|stupid|moron\w*|retard(?:s|ed)?|rape[ds]?|rapist\w*)\b/i;
const ADVERT = /https?:\/\/|\bwww\.|\w\.(?:com|biz|casino|ru)\b|\bdot (?:com|org|net)\b/i;

/** Not for television: an insult or an advert, also inside a code name like boss_is_an_idiot. */
export const unfit = (s) => ADVERT.test(s) || NEVER.test(String(s).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/_+/g, " "));
/** The name Buck shouts. The fine print keeps the real one. */
export const shoutFor = (author) => (unfit(author) || !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(String(author).replace(/[\u115f\u1160\u3164\uffa0]/g, "")) ? "Somebody" : String(author));
