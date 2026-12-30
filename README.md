# BIG PUSH ENERGY

**Someone pushed code. Buck Pushwell is already yelling about it.**

### [Turn on the TV: big-push-energy-casod.sprites.app](https://big-push-energy-casod.sprites.app)

![Buck Pushwell, hit by foam spears, selling a commit](docs/spears.jpg)

- **What it is:** an agent on a [Fly.io Sprite](https://fly.io/sprites) that reads the pushes to a GitHub repo's default branch.
- **Why it's funny:** Buck, a late-night TV salesman, *sells* the commit in about 30 seconds, in a pitch written and voiced from the real diff. You can throw foam spears at him, or press Mute.
- **Why it's useful:** **the fine print** next to the TV has a verdict, what changed, each risk, what to check, and links to the file and line. The same facts go to the team on Slack.

Built for Fly.io [Hack-mas 2026](https://fly.io/hackmas). His sweater is knitted from the diff: green stitches for added lines, red ones for removed lines.

## Try it

Open [the page](https://big-push-energy-casod.sprites.app), press **Turn on the TV**, change channels, throw things. Then paste a link to any public GitHub commit.
He yells the author's name after about a second and the facts appear. His own pitch takes one to two minutes. No sign-up.
The live demo runs on one dollar, so there are limits on new pitches: 2 an hour and 4 a day per visitor, 12 a day and 45 in all for everyone. The five sample channels don't count.
If the live page is asleep for good, there is a [backup copy](https://bardhojorgo22-beep.github.io/big-push-energy/) with only the sample channels.

## How it works

```
git push ──> /hook (a doorbell) ──> GitHub connector: what really changed?
                                          │
                     rules, no AI:  facts, risks, verdict
                                          │
              small local model: the jokes, then a fact check
                                          │
                       local voice ──> The Push Channel
                                          │
                       Slack connector: the facts, one joke, "Watch the pitch"
```

- **Facts come from rules, jokes from AI.** `src/risks.js` finds things like dropped tables, removed login checks, committed secrets,
  disabled TLS checks and invisible characters. The model never decides what is risky, and Buck's small print is read straight from the rules.
- **Buck may exaggerate feelings, not facts.** Plain code looks for numbers, names and technologies that aren't in the diff,
  then the model rereads the claims it makes about the change as a strict fact checker. The joke price and the silly questions are not checked. Lines that fail are replaced. Some mistakes still get through: trust the fine print.
- **Free and local.** The writer is Qwen3.5-4B through llama.cpp, the voice is Kyutai's Pocket TTS, with Kokoro-82M as the understudy. All of it runs on the Sprite's processor. No AI account, no AI key.
- **It sleeps.** The model only stays in memory while it is needed (loaded, not mapped: a Sprite's dynamic memory [throws mapped files out](DEVLOG.md)), and the page hangs up its live connection after 3 quiet minutes, so the Sprite can nap.

- **Nobody has to press anything.** A push wakes the Sprite; the agent reads the change, judges it, writes and records the show, and tells the team. If a push slips through, it looks again every morning.

## No secrets on the Sprite

- GitHub and Slack are reached through [Sprites connectors](https://docs.fly.io/sprites/sprites-2/connectors). The tokens stay with Fly.io.
- The webhook needs no secret either. It is only a doorbell: whatever arrives is thrown away, and the agent asks GitHub itself.
- Commit text is untrusted. It can't reach a shell, HTML or Slack formatting, secrets that the rules recognise are hidden, and the model has no tools to misuse.
- A visitor's link is read anonymously, never through the owner's connector, so nobody can use the demo to look into private repos.
- **Everything it watches is public on the page by default.** A repo marked `"private": true` in `data/config.json` is never listed; only the unguessable link in Slack opens its shows.
  `deploy.sh` doesn't set that mark, and `up` and `update` overwrite the file, so don't point the script at a private repo.
- The public demo is limited per visitor, per day, in total and by queue length. It estimates its own cost and stops visitor pitches at $0.60.

## Run it

You need Node 22+. The page and the sample channels work straight after `git clone` with `npm start`.
New pitches also need the setup step: x64 Linux (WSL works), about 4 GB of memory and 6 GB of disk.

```bash
git clone https://github.com/bardhojorgo22-beep/big-push-energy && cd big-push-energy
bash scripts/setup.sh     # about 3.5 GB: the model, the voices and llama.cpp
npm start                 # http://localhost:8080
npm test
```

At home you paste commit links, 2 an hour and 4 a day. Watching a repo and Slack need the connectors, so they only work on a Sprite.

On a Sprite, with [flyctl](https://fly.io/docs/flyctl/install/) signed in:

```bash
export ORG=my-org WATCH=me/my-repo SLACK_CHANNEL=C0123456789
scripts/deploy.sh check   # runs the tests, changes nothing on Fly.io
scripts/deploy.sh up      # stops at the first problem, safe to repeat
```

First connect GitHub and Slack under **Connectors** in the Fly.io dashboard and invite the Slack app to the channel. The script then narrows GitHub to that one repo and Slack to posting,
and sets a spending limit before it installs anything. The full checklist is in [docs/DEPLOY.md](docs/DEPLOY.md). At the end, add `https://<your sprite>/hook` as a webhook for pushes on the repo.

## Good to know

- The rules read patterns, not meaning. "Looks calm" is not a code review.
- Four of the five sample channels, including both dangerous commits, come from a [pretend shop](https://github.com/bardhojorgo22-beep/big-push-energy/tree/demo-shop); Redis is a real commit. The bad ones are bad on purpose. The samples were made by the agent itself; we picked good takes.
- `DEVLOG.md` shows how it was built, with real output, including the pitches that went wrong.

## Credits

Buck, the set, the lettering and the sound effects are original, drawn and synthesised in code. Built by Joani with Claude Code.
Model: [Qwen3.5-4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) (Apache-2.0). Voice: [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) by Kyutai (code MIT, [model](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning) CC BY 4.0).
Buck sounds like Pocket TTS's built-in voice "javert", which a volunteer gave away under CC0 through [Kyutai's voice donations](https://huggingface.co/kyutai/tts-voices). They have nothing to do with this project and never said any of this.
The ready-made shows, the filler and the intro were recorded once with [Chatterbox](https://huggingface.co/onnx-community/chatterbox-ONNX) (MIT), which acts better but is too slow for a live show (`scripts/drama.py`).
[Praat](https://github.com/YannickJadoul/Parselmouth) (Parselmouth, GPL-3.0-or-later) bends the melody, so he yells, leans on words and whispers.
Understudy: [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (Apache-2.0).
Runtime: [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT), [kokoro-js](https://www.npmjs.com/package/kokoro-js) (Apache-2.0), which installs [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL-3.0-or-later) for pronunciation.
A few test fixtures are small public commits from other projects, under their own licenses (`test/fixtures/manifest.json`).

[MIT](LICENSE)
