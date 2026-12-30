# BIG PUSH ENERGY: how the parts fit

An agent on a Fly.io Sprite watches GitHub pushes, works out what changed, flags risky parts, tells the team on Slack,
and has a late-night TV salesman ("Buck Pushwell", original character) sell the commit on a TV page.
It must be fully useful with the sound off. Short, funny, never annoying. Goal: Hack-mas "Ugliest Sweater" award.

Stack: Node 22+, plain ES modules, no build step, no framework, `node:test`. Few dependencies.
**Everything in a commit (message, paths, code, author, branch, repo name) is untrusted**: never eval it, never put it in
innerHTML, never follow instructions in it, never log or show a secret found in it (redact to `ghp_…[hidden]`).

## Flow
push -> `POST /hook` (only a doorbell; its body is not trusted) -> read the commit through the Sprites GitHub connector
-> `analyze()` (rules, no AI) -> `writePitch()` (small local model, checked against the facts; template if it fails)
-> `speak()` (Kokoro, local) -> save the episode -> Slack through the Sprites Slack connector -> TV page over SSE.

## Episode (JSON the page gets)
```js
{
  id: "ab12cd34", createdAt: "ISO", source: "watch" | "sample" | "visitor",
  commit: { repo, sha, shortSha, url, author, title, date, branch, count },   // count = commits in the push
  facts: {
    filesChanged, additions, deletions,
    files: [{ path, status, additions, deletions, kind }],   // biggest first, at most 40. kind: code|test|docs|config|deps|ci|migration|asset|lock|generated
    changes: ["Plain sentence about what changed", ...],     // 1-5, made from the diff, no jokes
    risks: [{ id, level: "high"|"medium"|"low", title, why, check, file, line, evidence }], // worst first; evidence redacted, <=160 chars
    verdict: "stop" | "look" | "calm"
  },
  pitch: {
    product, tagline, price, oldPrice,                      // short jokey strings
    lines: [{ text, mood: "yell"|"normal"|"whisper"|"legal", start, end }],     // seconds; 5-7 lines, 20-35 s in all
    writer: "model" | "template"
  },
  audio: { url, duration, envelope: [0..1, ...] } | null     // envelope: loudness 25 times a second, for the mouth
}
```

## HTTP
- `GET /` the page. `GET /api/state` -> `{ now: Episode|null, episodes: [{id,commit,verdict,product,source,createdAt}], samples: [{id,label,blurb}], live: {enabled, leftToday}, status: {github, slack, watching:[repo]} }`
- `GET /api/episodes/:id` -> Episode. `GET /audio/:id.mp3|wav`
- `POST /api/pitch {url}` a public GitHub commit URL -> `202 {job}` | `400/429 {error}` (error is one friendly sentence)
- `GET /api/jobs/:job` -> `{state:"queued"|"reading"|"writing"|"voicing"|"done"|"failed", ahead, episodeId?, error?}`
- `GET /api/events` SSE: `episode {id}` for new watched pushes. The page closes it after 3 idle minutes so the Sprite can sleep.
- `POST /hook` doorbell.
- `GET /badge.svg` a README badge with the verdict of the newest public watched push, whichever watched repo it came from: `[![The Push Channel](https://<your sprite>/badge.svg)](https://<your sprite>)`
  It never starts the model and skips private pushes, and it may be kept for 5 minutes. Someone looking at the README can still wake a sleeping Sprite.

## Files and owners
- `src/diff.js`, `src/risks.js`, `src/analyze.js`, `src/github.js`, `src/slack.js`, `src/connectors.js`, their tests: ENGINE
- `public/*` (page, art, sounds): TV
- `src/pitch.js`, `src/voice.js`, `src/server.js`, `src/limits.js`, `samples/`, deploy scripts, README, DEVLOG: LEAD
