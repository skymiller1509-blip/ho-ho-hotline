# 🎅 Ho Ho Hotline

**A Secret Santa you run entirely by text.** No app to download, no sign-up, no website, no spreadsheet. You text one number, and it handles the rest: invites, wish lists, the draw, reminders, anonymous hints, and a confetti reveal on the day.

It works over iMessage, RCS and plain SMS through the [Linq Partner API](https://docs.linqapp.com/channel/imessage/), so anyone with a phone can play.

---

## How it works (from your friends' side)

1. **The organizer texts `START`** to the Hotline number.
2. The Hotline asks a few quick questions: group name, your name, budget, swap date, whether you want a group chat for the reveal, then the friends' names and numbers, and any pairs who shouldn't draw each other (couples, usually).
3. **Every friend gets an invite** and replies `YES` to join (or `NO` to skip).
4. The Hotline **chats with each person about their wish list**, plus anything they'd rather *not* get (allergies, "no candles"…).
5. **When everyone's in**, it draws names automatically (or the organizer texts `DRAW` to go early). Nobody gets themselves, excluded pairs never match, and it avoids two people simply swapping with each other when it can.
6. **Each person gets their match privately**, with that person's wish list. On iMessage it arrives in "invisible ink", so nobody peeking over a shoulder sees the name.
7. **Anonymous messages:** text `HINT <message>` to send your person a hint, or `ASK <question>` to ask them something. They reply `ANSWER <reply>` and it comes back to you. Nobody learns who's who.
8. **Reminders** go out 3 days and 1 day before swap day to anyone who hasn't texted `BOUGHT`.
9. **Reveal day:** the Hotline opens a group chat, drops the full "who had who" list with a confetti effect, and ends with: *"Loved this? Run your own Secret Santa: text START to …"*. That last line is how new groups find it.

### Every command

| Text | What it does |
|---|---|
| `START` | Set up a new Secret Santa |
| `YES` / `NO` | Join or skip an invite |
| `STATUS` | Organizer: who's joined and who's bought (never who has whom). Everyone else: your own status |
| `DRAW` | Organizer only: draw names now |
| `BOUGHT` | You've got your gift |
| `HINT <message>` | Anonymous hint to your person |
| `ASK <question>` | Anonymous question to your person |
| `ANSWER <reply>` | Answer your Secret Santa |
| `WISH <ideas>` | Update your wish list (your Santa gets the new one) |
| `MATCH` | See who you drew again |
| `HELP` | List the commands |
| `STOP` | Stop all messages (any reply later brings you back) |

---

## What's inside (it's small, on purpose)

```
src/
  server.ts     the web server Linq sends texts to (checks the signature first)
  bot.ts        the brain: every conversation step, the commands, reminders, the reveal
  draw.ts       the name draw (pure logic, fully tested)
  templates.ts  every message the Hotline sends, in plain words
  llm.ts        optional AI polish + wish-list reading, with a plain fallback
  linq.ts       talks to the real Linq API
  mock.ts       pretend messenger for MOCK mode (prints instead of texting)
  webhook.ts    checks Linq's webhook signature, reads incoming texts
  db.ts         SQLite storage (one file)
  simulate.ts   the terminal demo / simulator
tests/          unit tests for the draw + the whole conversation
scripts/        one-time webhook setup, and a fake Linq for local testing
proof/          saved output from the last test run and demo run
```

**The rules never depend on AI.** The draw, the steps, the reminders and the commands are plain code. If you add an OpenAI key, it only does two things: makes everyday replies sound a little warmer, and turns messy wish lists ("um a cozy scarf and anything by Sally Rooney pls") into a tidy list. If the key is missing, slow, or gives a weird answer, the Hotline uses its normal wording. Messages that reveal a match are never sent to the AI.

---

## Try it in 5 minutes (no Linq account needed)

You can do all of this on your cloud computer in its terminal (the black window where you type commands).

**1. Check you have Node.js 20 or newer**

```bash
node -v
```

If it says `v20…` or higher, skip to step 2. If not, install it:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
```

**2. Unzip the project and install its parts**

```bash
unzip ho-ho-hotline.zip -d ho-ho-hotline
cd ho-ho-hotline
npm install
```

**3. Run the tests**

```bash
npm test
```

You should see `pass 23` and `fail 0`.

**4. Watch the full demo**

```bash
npm run demo
```

This plays a whole Secret Santa for 6 pretend friends (Maya, Leo, Priya, Sam, Jonas and Aiko) in about a second: setup, invites, wish lists, the draw, hints, reminders, and the confetti reveal. At the end it checks itself and prints a list of ✅.

**5. Play it yourself**

```bash
npm run sim
```

Now type texts as any of the six people, like this:

```
maya: START
maya: Book Club Elves
leo: YES
/advance 3        (jump 3 days ahead so reminders fire)
/quit
```

Use `\n` for a new line (handy when adding several friends in one text).

---

## Settings (environment variables)

Copy `.env.example` to `.env` and fill it in. On Render you type these into the dashboard instead.

| Name | Needed? | What it is |
|---|---|---|
| `LINQ_API_KEY` | For real texts | Your Linq API token. **Leave empty for MOCK mode.** |
| `LINQ_WEBHOOK_SECRET` | For real texts | The `whsec_…` signing secret you get when you create the webhook subscription |
| `HOTLINE_NUMBER` | Yes | The phone number people text. Shown in HELP and the referral line |
| `OPENAI_API_KEY` | Optional | Turns on the warmer wording + wish-list reading |
| `OPENAI_MODEL` | Optional | Defaults to `gpt-4o-mini` |
| `TZ` | Recommended | Time zone for reminders and reveal morning, e.g. `America/New_York` |
| `REVEAL_HOUR` | Optional | Reveal goes out on swap day at or after this hour (default 9) |
| `DEFAULT_COUNTRY_CODE` | Optional | Used when someone types a number without `+`. Default `1` (US/Canada) |
| `CRON_SECRET` | Recommended | Any random string. Protects the `/cron/tick` link (see below) |
| `DATABASE_PATH` | Optional | Where the SQLite file lives. Default `hohohotline.db` |
| `PORT` | Optional | Render sets this for you |

---

## Getting Linq access (through the hackathon)

1. Go to **[app.merryshipmas.com](https://app.merryshipmas.com)** and sign in with the email you registered with on Luma (it sends you a code).
2. **Pick the Linq challenge.** Partner perks and starter credits unlock once you pick a challenge, and the Linq one explains how to claim your access.
3. Once you have a Linq account, open **[dashboard.linqapp.com/api-tooling](https://dashboard.linqapp.com/api-tooling)** → **API → Overview** → **Generate new token**. That token is your `LINQ_API_KEY`. Keep it private.
4. Note the **phone number** Linq gives you. That's your `HOTLINE_NUMBER`.
5. Stuck? Ask in the event chat at [merryshipmas.com/chat](https://merryshipmas.com/chat) or email hey@nerdconf.com.

---

## Putting it online (Render free tier)

Linq needs a public web address to send incoming texts to. Render can host this for free.

**1. Put the code on GitHub.** Create a new (private is fine) repository at github.com/new, then upload the project files. On your cloud computer:

```bash
git init
git add .
git commit -m "Ho Ho Hotline"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/ho-ho-hotline.git
git push -u origin main
```

(The `.gitignore` already keeps your `.env` and database out of GitHub.)

**2. Create the service on Render.**
- Sign in at [render.com](https://render.com) with GitHub.
- Click **New → Blueprint**, pick your repository. Render reads `render.yaml` and sets everything up (free plan, build and start commands, health check).
- When it asks for values, fill in `LINQ_API_KEY` and `HOTLINE_NUMBER`. Leave `LINQ_WEBHOOK_SECRET` empty for now. `CRON_SECRET` is filled in for you.
- *(No Blueprint option? Use **New → Web Service** instead: Build command `npm ci && npm run build`, Start command `npm start`, Instance type Free, then add the same environment variables.)*

**3. Check it's alive.** Render gives you an address like `https://ho-ho-hotline.onrender.com`. Open `https://ho-ho-hotline.onrender.com/health` in a browser. You should see `{"ok":true,"mode":"linq"}`.

**4. Connect Linq to your server (the webhook).** On your cloud computer, inside the project folder:

```bash
LINQ_API_KEY=your-token PUBLIC_URL=https://ho-ho-hotline.onrender.com npm run subscribe
```

This tells Linq: "send every incoming text to `https://ho-ho-hotline.onrender.com/webhook?version=2026-02-03`". The `?version=2026-02-03` part pins the message format the code reads. It prints a **signing secret** starting with `whsec_`. **Linq only shows it once**, so copy it straight away.

**5. Add the secret on Render.** In your service → **Environment**, set `LINQ_WEBHOOK_SECRET` to that `whsec_…` value and save. Render restarts the server. From now on, the server ignores any request that isn't signed by Linq.

**6. Keep it awake (important on the free plan).** Free Render servers fall asleep after about 15 minutes of no visits, and a sleeping server can't send reminders. Fix: create a free account at [cron-job.org](https://cron-job.org) and add a job that opens this link every 10 minutes:

```
https://ho-ho-hotline.onrender.com/cron/tick?key=YOUR_CRON_SECRET
```

(Find `CRON_SECRET` in Render → Environment.) This keeps the server awake and runs the reminder/reveal check each time.

**Bonus: live numbers for your submission.** Open `https://ho-ho-hotline.onrender.com/stats?key=YOUR_CRON_SECRET` to see totals (groups, people joined, wish lists, draws). No names or numbers are shown.

**7. Test it for real.** Text `START` to your Hotline number from your own phone. 🎉

### Two honest warnings about the free plan
- **The database resets when Render redeploys.** Free Render has no permanent disk. Do all your setup and code changes *before* real groups start, then leave it alone. If you need it to survive redeploys, Render's paid Starter plan with a small disk fixes it (mount the disk and point `DATABASE_PATH` at it).
- **First text after a long sleep can be slow.** If the server was asleep, Linq's first delivery may time out, but Linq retries for up to an hour, so the text still arrives. The cron job in step 6 avoids this.

---

## Playing nicely with Linq (deliverability)

These come straight from Linq's best-practice docs, and the code already follows them:

- **Opt-outs are respected.** `STOP`, `UNSUBSCRIBE`, `OPTOUT`, `CANCEL`, `END`, `QUIT` or "opt out" as the whole message stops all texts to that person at once. They get exactly one "you're unsubscribed" note (sent with `override_optout: true`, which Linq allows once). Any later reply brings them back.
- **No fixed "from" number.** 1:1 texts go through `POST /v3/messages` without a `from`, so Linq picks the healthiest line.
- **Webhooks are verified** with the Standard Webhooks signature, old requests (over 5 minutes) are rejected, and duplicate deliveries are ignored using the event id.
- **Rate limits:** on a `429`, it waits for `Retry-After` and tries again a few times.
- **Keep new conversations small.** Linq warns against opening around 50+ brand-new chats on one line in 24 hours. Invites are the only texts that start a new conversation, so a few groups a day is fine. Encourage people to have friends text `START` themselves.
- Effects (confetti, invisible ink) and typing bubbles are iMessage features. On RCS/SMS the text still arrives, just without the animation.

---

## Known limits (good to say out loud to judges)

- A phone number works on one group at a time (the most recent one). Being invited to a second group still works; the YES goes to the right invite.
- No web dashboard, by design. Everything is text.
- The reveal group chat needs at least 3 people who haven't opted out; otherwise everyone gets a personal reveal text instead.
