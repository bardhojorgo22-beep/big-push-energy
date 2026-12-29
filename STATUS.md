# STATUS

Goal: Hack-mas entry (https://fly.io/hackmas), aiming for the Ugliest Sweater award. **Deadline: 2 January 2027, 09:00 Tirana** (midnight PST on 1 January).

## Decided
- Facts and risks come from plain rules; a small local model only writes the jokes; `pitch-check.js` rejects claims that aren't in the diff.
- Model and voice run on the Sprite itself (llama.cpp, Kokoro-82M): no key, no account, no cost beyond the $1 credit.
- The GitHub webhook is only a doorbell. GitHub is read and Slack is written through Sprites connectors. No secret is stored on the Sprite.
- Fly's $1 credit without a card ends 7 days after sign-up, and judging runs to 7 January: sign up on 31 December or 1 January, not earlier. Never add a card.

## State
- Voice works: 30 s of speech in about 20 s, and a speech recogniser understands it.
- Server, limits, queue and private-repo handling are tested with stand-ins.
- In progress: diff engine (branch `engine`, ~/bpe-engine), TV page (branch `tv`, ~/bpe-tv), choosing the model (~/bpe-lab/models).

## Next
1. Compare the models on real commits, pick one. 2. Merge `engine` and `tv`. 3. Make the sample episodes. 4. README, DEVLOG, deploy script.
5. Public GitHub repo. 6. Joani: sign up at Fly.io, connect GitHub and Slack, then deploy. 7. Demo video, post and submit only after Joani's yes.
