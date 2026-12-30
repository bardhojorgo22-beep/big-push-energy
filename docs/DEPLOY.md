# Going live on one dollar

One short trial, so every step can be stopped, repeated or undone.

## Before
- [ ] Fly.io account made with GitHub. **No card, no plan.** If Fly.io asks for one, stop.
- [ ] `fly auth login` done on this computer. Or, from a phone: make an organization token that expires after 7 days, save it in the GitHub repo as the secret `FLY_API_TOKEN`, and run the **Deploy** workflow under Actions.
- [ ] Connectors added in the dashboard (Sandboxes, Connectors): GitHub and Slack, both limited to the label `big-push-energy`.
- [ ] The Slack channel's ID (channel name, About, bottom of the window). Invite the connector's app to the channel.

## Go
```sh
export ORG=my-org WATCH=me/my-repo SLACK_CHANNEL=C0123456
scripts/deploy.sh check   # changes nothing
scripts/deploy.sh up      # stops at the first problem; run it again to continue
```
`up` locks GitHub to that one repo and Slack to posting **before** a Sprite exists, sets Fly's own spending limit before anything is installed, and saves a checkpoint after the download.

## After
- [ ] Add `<address>/hook` as a push webhook on the watched repo (content type JSON, only pushes).
- [ ] Push something small. It should air, and reach Slack once.
- [ ] Open the page on a phone, with sound on and off.
- [ ] `scripts/deploy.sh usage`: what did all this cost?

## Money
| Guard | Stops |
| - | - |
| 45 visitor pitches in total, 12 a day | the model for visitors |
| Our meter at $0.60 | visitor pitches; reruns and facts go on |
| Fly's limit of $0.45 a calendar month | the whole Sprite |

Fly's limit starts again on the 1st (UTC). On 1 January, look at December's usage and set `scripts/deploy.sh limit <0.95 minus December>`, so the page stays up for the judges.

## If it goes wrong
- `scripts/deploy.sh off` takes it off the air and deletes nothing; `on` brings it back.
- `scripts/deploy.sh update` sends new code without the big download.
- `fly sprites restore` goes back to the checkpoint.
- After the contest: remove Fly.io's access in GitHub, Settings, Applications.
