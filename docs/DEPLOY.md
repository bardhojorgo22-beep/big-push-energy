# Going live on one dollar

One short trial, so every step can be stopped, repeated or undone.

## Before
- [ ] Fly.io account made with GitHub. **No card, no plan.** If Fly.io asks for one, stop.
- [ ] `fly auth login` done on this computer. Or, from a phone: make an organization token that expires after 7 days, save it in the GitHub repo as the secret `FLY_API_TOKEN`, and run the **Deploy** workflow under Actions. In a fork, first put your own `ORG`, `SLACK_CHANNEL` and `TZ_NAME` in `.github/workflows/deploy.yml`: ours are written there.
- [ ] Connectors added in the dashboard (Sandboxes, Connectors): GitHub and Slack, both limited to the label `big-push-energy`.
- [ ] The Slack channel's ID (channel name, About, bottom of the window). Invite the connector's app to the channel.

- [ ] The watched repo is public. The script doesn't mark repos as private, so every push it sees is listed on the page.
- [ ] Everything is committed and pushed: `check` refuses anything else.

## Go
```sh
export ORG=my-org WATCH=me/my-repo SLACK_CHANNEL=C0123456
scripts/deploy.sh check   # runs the tests, changes nothing on Fly.io
scripts/deploy.sh up      # stops at the first problem; run it again to continue
```
`up` locks GitHub to that one repo and Slack to posting **before** a Sprite exists, sets Fly's own spending limit before anything is installed, and saves a checkpoint after the download.
It also adds two timers: a look for missed pushes every day at 08:00, and a Slack summary of the week on Fridays at 16:00. They use UTC unless `TZ_NAME` is set, for example `Europe/Tirane`.

## After
- [ ] Add `<address>/hook` as a push webhook on the watched repo (content type JSON, only pushes). Only the default branch is watched.
- [ ] Push something small. It should air, and reach Slack once, about two minutes later. The very first look only remembers where the repo is, so older commits don't air.
- [ ] Open the page on a phone, with sound on and off.
- [ ] `scripts/deploy.sh usage`: what did the last 7 days cost?

## Money
| Guard | Stops |
| - | - |
| 2 pitches an hour and 4 a day per visitor, 12 a day and 45 in total for everyone | new visitor pitches |
| Our own estimate at $0.60 | new visitor pitches, facts included; reruns and watched pushes go on |
| Our own estimate at $0.72 | the model for watched pushes too: facts and Slack go on, with a ready-made joke |
| Fly's limit of $0.45 a calendar month | the whole Sprite |

Fly's limit starts again on the 1st (UTC). On 1 January, look at December's usage and set `scripts/deploy.sh limit <0.95 minus December>`, so the page stays up for the judges.

## If it goes wrong
- `scripts/deploy.sh off` takes it off the air and deletes nothing; `on` brings it back.
- `scripts/deploy.sh update` sends new code without the big download.
- `fly sprites restore` goes back to the checkpoint.
- After the contest: remove Fly.io's access in GitHub, Settings, Applications, and delete the `FLY_API_TOKEN` secret if you made one.
