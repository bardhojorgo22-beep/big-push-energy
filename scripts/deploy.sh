#!/usr/bin/env bash
# Puts BIG PUSH ENERGY on a Sprite. Needs flyctl 0.5.34+ and `fly auth login`. Uses about 5 GB of the Sprite's disk.
#   ORG=my-org WATCH=me/my-repo SLACK_CHANNEL=C0123456 scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ORG:?Set ORG to your Fly.io organization (fly orgs list)}"
S=${SPRITE:-big-push-energy}; APP=/home/sprite/bpe
on() { fly sprites exec -o "$ORG" -s "$S" "$@"; }

fly sprites info -o "$ORG" "$S" >/dev/null 2>&1 || fly sprites create -o "$ORG" "$S" --label big-push-energy --skip-console
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git archive --format=tar.gz -o "$T/app.tgz" HEAD
fly sprites file push -o "$ORG" -s "$S" "$T/app.tgz" /tmp/app.tgz
on -- sh -c "mkdir -p $APP/data && tar xzf /tmp/app.tgz -C $APP && rm /tmp/app.tgz"
on --timeout 30m -- bash "$APP/scripts/setup.sh"

URL=$(fly sprites url -o "$ORG" "$S" | grep -oE 'https://[^ ]+' | head -1)
WATCH=${WATCH:-} SLACK_CHANNEL=${SLACK_CHANNEL:-} URL=$URL node -e '
  const e = process.env; console.log(JSON.stringify({ watch: e.WATCH.split(",").filter(Boolean).map((repo) => ({ repo })), slackChannel: e.SLACK_CHANNEL || null, tvUrl: e.URL }, null, 2))' > "$T/config.json"
fly sprites file push -o "$ORG" -s "$S" "$T/config.json" "$APP/data/config.json"

fly sprites services register -o "$ORG" "$S" http --port 8080 --protocol http --restart always --cwd "$APP" \
  --env BPE_TRUST_PROXY=1 --env BPE_BUDGET_MS=45000 \
  --env BPE_PITCHES_A_DAY="${PITCHES_A_DAY:-10}" --env BPE_PITCHES_TOTAL="${PITCHES_TOTAL:-45}" --env TRANSFORMERS_OFFLINE=1 -- node src/server.js
fly sprites config update -o "$ORG" "$S" --url-auth public
# A second pair of eyes in case GitHub's doorbell gets lost: wake up every morning and look.
fly sprites automations create -o "$ORG" "$S" morning-rounds --cron '0 8 * * *' --timezone "${TZ_NAME:-UTC}" \
  --exec --after sleep_if_woken --timeout 5m -- curl -fsS -X POST http://127.0.0.1:8080/hook || true
fly sprites automations create -o "$ORG" "$S" clearance-sale --cron "0 16 * * FRI" --timezone "${TZ_NAME:-UTC}" \
  --exec --after sleep_if_woken --timeout 2m -- sh -c "cd $APP && node src/weekly.js" || true
echo "On air: $URL"
echo "Next: connect GitHub and Slack under Connectors in the Fly.io dashboard, allow the Sprite \"$S\","
echo "and add $URL/hook as a push webhook on the watched repo (no secret needed: it is only a doorbell)."
