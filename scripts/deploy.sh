#!/usr/bin/env bash
# Puts BIG PUSH ENERGY on a Sprite, in steps that are safe to repeat. It never touches plans or cards.
#   scripts/deploy.sh check            looks at everything, changes nothing
#   scripts/deploy.sh up               check, lock the connectors, create, limit, install, start, test
#   scripts/deploy.sh update           new code only: no new download
#   scripts/deploy.sh test | usage | limit 0.60 | off | on
# Settings (environment): ORG, WATCH=me/my-repo, SLACK_CHANNEL=C0123456. Optional: SPRITE, FLY, MONTH_LIMIT, SPEND_CAP.
set -euo pipefail
cd "$(dirname "$0")/.."
FLY=${FLY:-$(command -v fly || command -v flyctl || echo fly)}; export FLY_NO_UPDATE_CHECK=1
S=${SPRITE:-big-push-energy}; LABEL=big-push-energy; APP=/home/sprite/bpe; DO=${1:-check}; SAID= AT=
MONTH_LIMIT=${MONTH_LIMIT:-0.45}   # dollars per calendar month (UTC): Fly itself stops the Sprite there. Two months fit in the $1.
SPEND_CAP=${SPEND_CAP:-0.60}       # dollars in total: our own meter stops visitor pitches there, the reruns keep going
say() { AT=$*; printf '\n== %s\n' "$*"; }
die() { SAID=1; printf '\nSTOPPED: %s\nNothing after this point was done. Fix it and run the same command again.\n' "$*" >&2; exit 1; }
bye() { local c=$?; rm -rf "$T"; [ "$c" = 0 ] || [ -n "$SAID" ] || printf '\nSTOPPED: "%s" failed%s. The reason is just above.\nNothing after this point was done. Fix it and run the same command again.\n' "$DO" "${AT:+ at \"$AT\"}" >&2; }
cents() { [[ $1 =~ ^0\.([1-9][0-9]?|0[1-9])$ ]]; } # 0.01 to 0.99. Not zero: that could mean "no limit"
: "${ORG:?Set ORG to your Fly.io organization (fly orgs list)}"
sp() { "$FLY" sprites "$@"; }
on() { sp exec -o "$ORG" -s "$S" "$@"; }
api() { sp api -o "$ORG" "$@"; }
exists() { sp info -o "$ORG" "$S" >/dev/null 2>&1; }
url() { sp url -o "$ORG" "$S" | grep -oE 'https://[^ ]+' | head -1; }

check() {
  say "Checking, nothing is changed"
  command -v "$FLY" >/dev/null || die "flyctl is not installed"
  if [ -n "${FLY_API_TOKEN:-}" ]; then # a token for one organization: it can't answer "who am I", so ask for something it may see
    sp list -o "$ORG" >/dev/null || die "Fly.io does not accept the token for '$ORG'"
  else
    "$FLY" auth whoami >/dev/null 2>&1 || die "not signed in: run '$FLY auth login', or set FLY_API_TOKEN"
    "$FLY" orgs list 2>/dev/null | grep -qw -- "$ORG" || die "the organization '$ORG' is not in '$FLY orgs list'"
  fi
  [ -z "$(git status --porcelain)" ] || die "there are uncommitted changes"
  git fetch -q origin && [ "$(git rev-parse HEAD)" = "$(git rev-parse '@{u}')" ] || die "this commit is not on GitHub yet"
  [[ -z ${WATCH:-} || $WATCH =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "WATCH must be one repo, like me/my-repo"
  [[ -z ${SLACK_CHANNEL:-} || $SLACK_CHANNEL =~ ^[CG][A-Z0-9]{6,}$ ]] || die "SLACK_CHANNEL must be the channel's ID, like C0123456"
  cents "$MONTH_LIMIT" && cents "$SPEND_CAP" || die "MONTH_LIMIT and SPEND_CAP must be under one dollar, like 0.45"
  [ -n "${WATCH:-}" ] || echo "note: WATCH is empty, so no pushes will be watched"
  [ -n "${SLACK_CHANNEL:-}" ] || echo "note: SLACK_CHANNEL is empty, so nothing goes to Slack"
  env -u FLY_API_TOKEN node --test </dev/null >/tmp/bpe-tests.txt 2>&1 || { grep -E "^ *(✖|not ok)|Error|expected|actual" /tmp/bpe-tests.txt | head -40; die "tests fail, see /tmp/bpe-tests.txt"; }
  grep -E '^(ℹ|#) (pass|fail) ' /tmp/bpe-tests.txt; echo "ready: $(git log --oneline | head -1)"
}

# GitHub's permission covers every repo of the account. Fly's gateway narrows it to the one we watch, and Slack to posting.
lock() {
  say "Locking the connectors"
  api /v1/oauth/connections > "$T/conns.json" || die "could not read the connectors"
  WATCH=${WATCH:-} LABEL=$LABEL node -e '
    const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), all = Array.isArray(j) ? j : j.connections ?? j.data ?? [], { WATCH, LABEL } = process.env;
    for (const c of all) {
      const allowed_endpoints = c.provider === "github" ? [WATCH ? `/repos/${WATCH}/*` : "/none"] : /^slack(_bot)?$/.test(c.provider) ? ["/chat.postMessage"] : null;
      if (allowed_endpoints) console.log(c.id + "\t" + JSON.stringify({ access_policy: { sprite_labels: [LABEL], allowed_endpoints } }));
    }' "$T/conns.json" > "$T/lock.tsv"
  [ -s "$T/lock.tsv" ] || { [ -z "${WATCH:-}${SLACK_CHANNEL:-}" ] || die "no GitHub or Slack connector found; add them in the Fly.io dashboard"; echo "no connectors yet"; return; }
  while IFS=$'\t' read -r id body; do
    api "/v1/oauth/connections/$id" -X PUT -H 'Content-Type: application/json' -d "$body" >/dev/null </dev/null || die "could not lock connector $id"
    api "/v1/oauth/connections/$id" </dev/null | WANT=$body node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const c = JSON.parse(s), p = (c.connection ?? c).access_policy ?? {}, w = JSON.parse(process.env.WANT).access_policy;
        const same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b); if (p.allow_all || !same(p.sprite_labels, w.sprite_labels) || !same(p.allowed_endpoints, w.allowed_endpoints)) process.exit(1); console.log("locked to", w.allowed_endpoints.join(", ")); });' || die "connector $id did not keep its lock"
  done < "$T/lock.tsv"
}

create() {
  if exists; then echo "the Sprite is already there"; else say "Creating the Sprite"; sp create -o "$ORG" "$S" --label "$LABEL" --skip-console --max-ram-gb 5 --max-cpus 8 --idle-timeout 30s || die "could not create the Sprite"; fi
  sp spend-limit set -o "$ORG" "$S" "$MONTH_LIMIT" || { sp stop -o "$ORG" "$S" || true; die "Fly did not accept the spending limit, so the Sprite was stopped"; }
}

push() {
  say "Sending the code"
  git archive --format=tar.gz -o "$T/app.tgz" HEAD
  sp file push -o "$ORG" -s "$S" "$T/app.tgz" /tmp/app.tgz
  on -- sh -c "mkdir -p $APP/data && tar tzf /tmp/app.tgz >/dev/null && tar xzf /tmp/app.tgz -C $APP" || die "the code did not arrive whole or could not be unpacked" # looks first: half an archive must not touch the running show. /tmp/app.tgz stays: it belongs to root there
  URL=$(url) || die "the Sprite has no address"
  WATCH=${WATCH:-} SLACK_CHANNEL=${SLACK_CHANNEL:-} URL=$URL node -e '
    const e = process.env; console.log(JSON.stringify({ watch: e.WATCH ? [{ repo: e.WATCH }] : [], slackChannel: e.SLACK_CHANNEL || null, tvUrl: e.URL }, null, 2))' > "$T/config.json"
  git rev-parse --short HEAD > "$T/version"; sp file push -o "$ORG" -s "$S" "$T/version" "$APP/data/version"
  sp file push -o "$ORG" -s "$S" "$T/config.json" "$APP/data/config.json"
}

serve() {
  say "Going on air"
  sp services register -o "$ORG" "$S" http --port 8080 --protocol http --restart always --cwd "$APP" \
    --env BPE_TRUST_PROXY=1 --env BPE_THREADS=4 --env BPE_BUDGET_MS=45000 --env BPE_HARD_MS=150000 --env BPE_SPEND_CAP="$SPEND_CAP" --env BPE_SPENT_BEFORE="${SPENT_BEFORE:-0.05}" \
    --env BPE_PITCHES_A_DAY="${PITCHES_A_DAY:-12}" --env BPE_PITCHES_TOTAL="${PITCHES_TOTAL:-45}" --env TRANSFORMERS_OFFLINE=1 -- node src/server.js
  sp services restart -o "$ORG" "$S" http || die "the new code is there, but the old one is still running" # registering the same service again changes nothing
  sp config update -o "$ORG" "$S" --url-auth public
}

smoke() {
  say "Testing the real address"
  local u id; u=$(url) || die "the Sprite has no address"
  for i in $(seq 20); do curl -fsS -m 10 "$u/healthz" 2>/dev/null && break; [ "$i" = 20 ] && die "it does not answer at $u"; sleep 3; done; echo
  [ "$DO" != update ] || curl -fsS -m 10 "$u/healthz" | grep -q "\"$(git rev-parse --short HEAD)\"" || die "the old version is still answering"
  curl -fsS -m 20 "$u/" | grep -q "Big Push Energy" || die "the page is wrong"
  id=$(curl -fsS -m 20 "$u/api/state" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.error("status:",JSON.stringify(j.status),JSON.stringify(j.live));console.log(j.samples[0].id)})')
  [ "$(curl -s -m 30 -o /dev/null -w '%{http_code}' "$u/audio/$id.wav")" = 200 ] || die "the sample has no sound"
  [ "$(curl -s -m 20 -o /dev/null -w '%{http_code}' --path-as-is "$u/..%2fdata/config.json")" = 404 ] || die "a private file can be read"
  echo "all good: $u"
}

T=$(mktemp -d); trap bye EXIT
case $DO in
  check) check ;;
  up)
    check; lock; create; push
    say "Installing the models, about 3.5 GB"; on --timeout 30m -- bash "$APP/scripts/setup.sh" || die "the installation stopped halfway; it continues where it was"
    sp checkpoint create -o "$ORG" -s "$S" --comment "models installed" || echo "note: no checkpoint"
    serve; smoke
    # In case GitHub's doorbell gets lost: look once every morning.
    sp automations create -o "$ORG" "$S" morning-rounds --cron '0 8 * * *' --timezone "${TZ_NAME:-UTC}" --exec --after sleep_if_woken --timeout 5m -- curl -fsS -X POST http://127.0.0.1:8080/hook || echo "note: no morning rounds"
    # Friday's clearance sale: the week's pushes in one calm Slack message.
    sp automations create -o "$ORG" "$S" friday-sale --cron '0 16 * * FRI' --timezone "${TZ_NAME:-UTC}" --exec --after sleep_if_woken --timeout 5m -- sh -c "cd $APP && node src/weekly.js" || echo "note: no Friday message"
    sp usage -o "$ORG" "$S" || true
    echo "Next: add $(url)/hook as a push webhook on ${WATCH:-the watched repo} (no secret: it is only a doorbell)." ;;
  update) check; exists || die "there is no Sprite yet: use 'up'"; push
    on --timeout 15m -- bash "$APP/scripts/voice.sh" || echo "note: no natural voice, the old one speaks"
    serve; smoke ;;
  test) smoke ;;
  why) # times one pitch on the Sprite, without touching the running show
    [[ ${2:-} =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/commit/[0-9a-f]{7,40}$ ]] || die "give the link of a public commit"
    sp file push -o "$ORG" -s "$S" scripts/why.mjs "$APP/scripts/why.mjs" >/dev/null
    T1=${THREADS:-4}; on --timeout 5m -- sh -c "cd $APP && BPE_LLAMA_PORT=8098 BPE_THREADS=$T1 node scripts/why.mjs $2"; sp usage -o "$ORG" "$S" --start 1h ;;
  logs) sp logs -o "$ORG" --service http --no-tail "$S" | tail -"${2:-60}" ;;
  usage) sp usage -o "$ORG" "$S" --start 7d; sp spend-limit -o "$ORG" "$S" ;;
  limit) cents "${2:-}" || die "give an amount under one dollar, like 0.60"; sp spend-limit set -o "$ORG" "$S" "$2" || die "Fly did not accept the limit; '$0 usage' shows the one that counts" ;;
  off) BAD= # one failing half must not keep the other from being tried
    sp config update -o "$ORG" "$S" --url-auth sprite || BAD="the address is still public"
    sp stop -o "$ORG" "$S" || BAD+="${BAD:+, and }the Sprite was not stopped"
    [ -z "$BAD" ] || die "$BAD"
    echo "Off air. Nothing was deleted; '$0 on' brings it back." ;;
  on) sp config update -o "$ORG" "$S" --url-auth public; smoke ;;
  *) die "unknown step '$DO'" ;;
esac
