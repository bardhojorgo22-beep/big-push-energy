# DEVLOG

Real output, copied from the terminal, with the bad parts left in.

## 29 December: can a small free model sell a diff?

This was the part most likely to fail, so it came first. No page, no server: a real commit goes in, a voiced pitch should come out.

**The voice.** Kokoro-82M on a laptop processor, one pitch of six lines:

```
20606ms 29.92
```

About 30 seconds of speech in 20. To check that the "TV studio" processing hadn't made it unintelligible, a speech recogniser listened to the file:

> But wait, there's more, the timeout goes from 5 seconds to 30, that's a whole nap. Yours for four easy payments of one code review.
> Side effects may include a removed login check in srcoff.js line 42. Ask your reviewer if this commit is right for you.

It said "srcoff.js" for `src/auth.js`. Everything else was right, even the small print at double speed.

**The writer, first try** (Qwen3.5-2B, Flask commit "fix example typo"):

```
reveal: Introducing the Typo-Proof-Proof! It catches every single typo before they break your app!
```

Funny, and false. The commit fixed one typo; it catches nothing. A salesman who lies about code is useless, so three things were added:

1. The model first fills in two plain fields, `before` and `after`, and only then writes jokes.
2. `pitch-check.js` rejects numbers, names and technologies that aren't in the diff, and big promises such as "every single typo".
3. The model rereads its own lines as a strict fact checker.

The third one, tested on lines we knew were true or false (5 false, 11 true):

```
invented-auth-change | should flag: demo,but_wait | flagged: hook (...every minute); demo (...a login check every minute.); but_wait (...photos load faster.) | 23.0s
real-dependency-bump | should flag: hook,but_wait | flagged: hook (...a version of the username package that no longer exists.); but_wait (...a brand new login screen.) | 18.1s
redis-prec | should flag: nothing | flagged: nothing | 20.0s
flask-typo | should flag: reveal | flagged: reveal (...automatically catches and fixes typos...) | 17.7s
```

All 5 caught, 1 false alarm. A small test, but a clear one.

**Choosing the model.** Same Redis commit, "Fix redis-benchmark crash with --precision 0":

| Model | What Buck said | |
|---|---|---|
| Qwen3.5-2B | "When you type '0', it counts '0' before '1'. Now it counts '0' before '3'." | fast, nonsense |
| Gemma 4 E2B | "When precision is zero, it now defaults to three figures! No more crashes, just smooth running!" | right, a bit flat, twice broke off its JSON |
| **Qwen3.5-4B** | "Before, zero precision meant total chaos and a hard crash! Now it just picks three and keeps running!" | right and funny |

The first comparison had to be thrown away: both models were running at once on the same port, so one may have answered for the other.

**The price of honesty is time.** Two tries with fact checks took 95 seconds on the laptop. So the page shows the facts as soon as the rules are done, and Buck arrives later.

**What the tests caught.** A visitor who pasted the address of a private commit could have been handed the pitch made for the owner's Slack.
Fixed before anything was online; there is a test for it now.

**When the model doesn't start,** a template takes over. It happened by accident during testing, and the danger was still read out:

```
yell: But wait, there's a catch! Deletes the database columns users.phone and users.backup_email!
```

## 29 December, later: the first five channels, and a commit nobody prepared

The laptop ran out of memory while making the samples (writer and voice together need about 4 GB), so now they take turns, on the Sprite too.
For the samples the same model file ran on the laptop's graphics card: five pitches in 64 seconds instead of about two minutes each.

A slogan slipped past the fact check, because slogans weren't being checked. The commit retries a failed card payment and makes sure nobody pays twice:

```
The Never-Empty Card Holder -- Don't pay once! Pay three times, folks!
```

They are checked now. The first version of that check was too strict with the opening line, which is allowed to be a silly scene.

Then the real test, through the real page, on the processor only: `redis/redis@a4bb354`, which the agent had not been given as a sample.

```
0s reading
2s writing facts
```

The facts were on screen after 2 seconds; the voiced show (27.7 seconds long) was finished within about two minutes:

> Before you could write past the end of the array and crash. Now it says NO and saves your RAM!
> But wait, there's more! It also upgrades the math from float to double so your calculations don't wobble!

The first part is right. "Saves your RAM" is Buck being Buck, and it got past both checks. Trust the fine print.

## 30 December: can a stranger install it?

First try: no. Files edited on Windows had Windows line endings, and `deploy.sh` broke on them:

```
scripts/deploy.sh: line 32: syntax error: unexpected end of file from `{' command on line 8
```

Fixed, and `.gitattributes` now keeps it that way. Then a fresh clone of the public repo, `scripts/setup.sh`, and one commit from the pretend shop,
on the laptop's processor with the 45-second writing budget the Sprite will get (the 2.7 GB model file was already on disk, so its download isn't in the time):

```
setup done
real	1m54.977s
0s reading
1s writing
60s voicing
80s done
```

Not tried yet: a real Sprite, real connectors, real Slack.

## 30 December: nobody waits in silence, and Buck stops inventing benefits

**The wait.** A pasted commit needs one to two minutes. Now Buck yells at once and names the author as soon as GitHub answers. Measured on the real page, from the click:

```
desktop  {"yo":359,"name":735,"text":"YOOOOOO! JOANI PUSHED!!!"}            (milliseconds)
phone    {"yo":343,"name":735,"text":"YOOOOOO! LAZIZBEK ERGASHEV PUSHED!!!"}
phone    pitch after 109 s: The Wall-Watcher Wobble
```

Until the pitch is ready he shouts prerecorded filler (`scripts/hype.mjs`) that says nothing about the commit, and between the jokes he holds up a card with a real fact from the rules.

**"It saves your RAM!"** It didn't. Claims about effects (memory, speed, crashes, money, safety...) now need proof in the diff or the commit message, and so do buttons, menus and emails. Three of our own samples failed the new rule and were made again. Picked from four takes:

```
rejected  The Triple-Strike Credit Card Saver: "so nobody pays twice ever!"
aired     The Receipt Re-Raiser: "If the bank line drops, it retries up to three times before giving up!"
```

**What a show costs.** Measured with 4 GB of memory, no swap, 8 threads and no graphics card, at the Sprites list prices:

```
8 writing threads  88.4 s  622 CPU-seconds  3.76 GiB on average  about $0.0087
4 writing threads  88.8 s  496 CPU-seconds  2.96 GiB on average  about $0.0070
```

Four threads are as fast and cheaper. A bad show may take longer, up to about $0.015. Forty-five of those are $0.68, which leaves too little for installing, watching and viewers, so the limit is now 30 in total and 8 a day. The server also counts its own dollars and stops selling at $0.60, and Fly's spending limit stops everything.

**Deploying.** `scripts/deploy.sh` now checks first, narrows the connectors before a Sprite exists, sets the limit before it installs, and stops at the first problem. Rehearsed against a pretend `fly` that fails on purpose: wrong organization, not signed in, a connector that ignores its lock, a refused limit, a broken download. None of this has met a real Sprite yet.

### Live, 30 December, 01:38

The first real push reached Slack 100 seconds after `git push`, through both connectors. But Buck read out the template: on the Sprite the model wasn't ready in time. Measured there (8 vCPUs at 2.9 GHz, 5 GB):

```
25.3 model is up
61.1 asked, 5979 letters in, 859 out, 35.8 s
87.8 asked, 3444 letters in, 557 out, 26.7 s
87.8 fact check: all fine
87.8 done, model | The Slot-Saver Sentinel | CPU seconds 348
```

The cut-off was 90 seconds, tuned on a laptop that already had the model in memory. It is 150 now. One show costs about $0.006 here, a little less than on the laptop.

### 30 December, 02:45: the Sprite that kept forgetting

A visitor's pitch took 173 seconds and ended in the ready-made joke. It wasn't the commit, and it wasn't the processor (six bursts of work, all the same speed, nothing stolen). While the model was answering, the Sprite read over 1 GB from disk every 5 seconds:

```
50s cpu 2 iowait 17.5 | read 1182 MB | available 0.9 GiB, cached 0.9, swap used 0.5
model: gave up after 95.1 s (answering): The operation was aborted due to timeout
```

A Sprite has dynamic memory: it hands out what programs hold themselves. llama.cpp maps the model file, and mapped pages count as disk cache, so the Sprite took them back and the model read itself from disk again and again. A test program that simply asked for memory got it at once:

```
before:           available 0.76 GiB, unaccounted 3.76
0.50 GiB taken:   available 3.92 GiB, unaccounted 0.09
```

So the model is now loaded, not mapped (`--load-mode dio`), and the spare caches are off:

```
model: awake after 12.9 s, read 1124 tokens at 124/s, wrote 186 at 9.2/s, 42.1 s in all
```

Shrinking the model's memory first (`--no-repack`, 4.8 to 3.1 GiB) didn't help, because it was still mapped. Also found on the way: an update never restarted the server, so the old code kept answering. `/healthz` now says which commit is running, and the deploy script checks it.

### 30 December, 03:00: eight screens at once

Opening the page in eight window sizes at the same time gave a dead blue TV: `429 Too Many Requests`, from our own limiter. One page is 17 files and a visitor waiting for a pitch asks once a second, so three people in one office would have locked each other out. Page files now have their own, much larger allowance, and a waiting page tries again instead of giving up. The same test showed channel buttons crushed together on short laptop screens and a TV taller than a phone held sideways. Both fixed.

### 30 December, 03:10: more shows for the same dollar

Measured on the Sprite, a show costs about $0.0065, not the $0.015 we feared. Up to now Fly has estimated $0.16 for everything, including the 3 GB install and all the tests. So visitors get 12 pitches a day and 45 in total. Even at the feared price our meter stops them at $0.60, and the total stays around $0.53.

### 30 December, 04:00: 54 commits from strangers

The rules read the newest commits of 14 busy projects. No false alarm among the "Worth a look" verdicts, but one miss: 388 new lines around charging credit cards "looked calm". Payment code now gets the same second look as login code:

```
calcom/cal.diy f54cedc [look] fix(bookings): restore charge card mutation for no-show fees
   ! medium: Payment code changes in PaymentService.ts
gitlabhq/gitlabhq d7b9a61 [look] Add latest changes from gitlab-org/gitlab@master
   ! medium: The migration delete_orphaned_project_group_links looks like it deletes stored data
```

Buck also got more stock lines for when the fact check refuses his own (65 hooks instead of 30), and no longer tells the same fact twice in one show.

### 30 December, 05:00: less noise in "What changed"

Reading the same 54 commits again, some lines said nothing: "Adds `const literal =`", "`</div>` becomes `</SplitButtonGroup>`". Half statements, lone names and bare tags are now skipped. Translation updates used to quote forty foreign words. Now:

```
nextcloud/server 744ddb1 84 files
   - Updates the translations for 4 languages: Swedish, Catalan, Dutch and Chinese (Taiwan)
```

### 30 December, 06:00: looking for misses

The last check looked for false alarms. This one took public commits whose titles announce something risky. Dropped columns and switched-off HTTPS checks were caught, but four commits that removed a login check "looked calm" or got only a small note: the rule knew names like `requireAdmin`, not a plain "if not logged in, stop". Now:

```
[look] Remove authentication check from app.py
   ! medium: Removes a check for being logged in
[look] Remove email verification checks in authentication
   ! medium: Removes a check for a verified email
[look] Remove mandatory 2FA and restore [...] password login
   ! medium: Removes a check for two-step login
```

One false alarm went too: a security scanner that searches for `csrf_exempt` was accused of using it.

### 30 December, 07:00: protections that get weaker quietly

More public commits with risky titles, then written examples for what GitHub's search refused to look up. Eleven examples, six of them missed before; now:

```
jwt expiry               [look] medium: Logins or tokens now last longer: 15m to 30d
s3 block off             [look] medium: Storage is no longer blocked from being made public
limiter use gone         [look] medium: Takes off the rate limit rateLimit
```

A `CORS_ALLOW_ALL=true` switch in a real commit is noticed too, and `it.skip` inside quoted text no longer counts as a skipped test. The 54 commits from busy projects give exactly the same warnings as before.

### 30 December, 08:00: Buck believed the tests

His show about our own commit 9cd561b was wrong, live:

```
Tokens last thirty days now instead of fifteen minutes!
```

That was a made-up example in a test. The brief picked lines full of quotes and numbers first, and tests are full of those. When real code changed, he now sees only that. The same seven commits, old brief and new brief: three claims taken from examples before, none after. He still slips sometimes ("adds three carrier codes"), which is why the fine print doesn't come from him.

### 30 December, 12:00: "way too robotic"

Joani listened to Buck and said his voice was way too robotic. Fair. Kokoro was run at 1.25 times its speed, pitched up and squashed flat. Buck now speaks through Pocket TTS, which also runs on the processor. Laptop, four threads, the same four lines:

```
bill_boerst audio 21.0 made in 5.4
javert audio 26.7 made in 6.9
marius audio 19.0 made in 5.0
```

A 31-second show takes about 15 seconds to record, and the voice needs 1.1 GB, but only after the writer has left. Nobody can hear a test, so a speech recogniser listened to every recording. It caught one: the opening "Yoooo!" was heard as "You". It is now a real "Yo!", stretched. Kokoro stays as the understudy.

Three samples said things that weren't true ("The old code checked three fields for a phone number"). The model wrote new takes, we read each line against its commit and threw most of them out: "It adds that missing O" (it was the R), "waiting five hundred times longer" (it waits 500 milliseconds longer).

On an iPhone he could have been silent on a visitor's own commit: Safari wants sound to start in a tap, and the pitch arrives a minute later. One audio element, woken by the tap, now says every pitch. If the browser still refuses, the TV says TAP FOR SOUND and the captions carry on. Tried in Safari's engine, not on a real iPhone.

We also found a neighbour: "But Wait", another entry, is a home-shopping channel for tasks you are avoiding. Buck sells commits, with the risks attached.

### 30 December, afternoon: "very monotonous, give him some soul"

Fair again. Measured afterwards, Bill was one of the flattest voices on the list. Changing the reader was not enough, so Buck now acts: he records each phrase twice and keeps the livelier take, then Praat widens the melody, holds the words in CAPITALS, climbs from phrase to phrase, whispers with air instead of voice and rushes the small print. How far his pitch moves, in semitones (standard deviation), same Login script:

```
before  login.wav  melody sd 2.8 st
after   login.wav  melody sd 7.0 st
```

These numbers say he moves more, not that he is funny. Only ears can say that.

A speech recogniser listened to every recording again. It heard the shouted "It's BUCK PUSHWELL!" as a swear word, and "BUCK PUSHWELL here!" too. The opening is now "This is BUCK PUSHWELL!", heard correctly by two recognisers, twice each, and he never shouts the word Buck.

The phone page was poor as well: a small TV, the verdict a long scroll away, the paste box at the very bottom. TV, captions, verdict and remote now fit on one screen, with the paste box right below.

The first deploy of this went out with the old voice. The installer's sound check left out the mood that the new voice needs, so it gave up, and the understudy took over as designed. The deploy only mentioned it in passing:

```
note: no natural voice, the old one speaks
KeyError: 'mood'
```

A test now checks that the installer sends what the voice expects.

The next live show was in the new voice, but told the ready-made joke. Log from the Sprite:

```
model: awake after 12.2 s, read 1373 tokens at 115/s, wrote 189 at 8.3/s, 46.6 s in all
pitch: try 1: -7 hook reveal offer product
pitch: template, 47 s, watch
```

His first try failed our checks, and a second one was only allowed to start within 45 seconds. The first takes 45 to 47 on a Sprite, so luck decided. It is 75 now. The hard stop at 150 seconds and the spending cap have not moved.

### 30 December, 14:30: "not good enough", twice

Bending a calm voice has a limit, so we looked for one that can act. Chatterbox (MIT) has a dial for emotion and runs on the processor. Joani listened to four auditions and picked number 4, a deep voice pushed into shouting, with two notes that changed more than the model did:

- Buck said "I'm ALREADY yelling" in a voice that wasn't. The line is gone. He now says "And have I got a PUSH for YOU!"
- "Don't make him obnoxious, just tacky." Nearly every line was marked as a yell. Now there is one real shout per show, at "But wait!".

It is slow. Four lines took 103 seconds, of which 12 for the words and the rest for the sound. Rendering all lines in one go brought that to 73. Still too slow and too expensive on a Sprite, so only the ready-made shows use it. Live shows keep Pocket TTS, now with the same deep voice.

This model sometimes mumbles, so each line gets two or three takes and a speech recogniser picks the clearest. It earned its place on the first line of the filler, written in capitals:

```
heard 0.80 yell: Roo! Just! Pushed!
```

The first live show in the new voice had two faults. "But wait!" was no louder than the rest, because the pitch started from wherever that take happened to be, so each mood now has its own. And he said this, about a commit that never mentions secrets:

```
Buck reads secrets from drama.py and one real shout happens per show!
```

"Secrets", "passwords" and "leaks" now need proof in the commit, like speed, memory and money already did.
