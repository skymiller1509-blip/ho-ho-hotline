# Ho Ho Hotline: day-by-day checklist

**Final deadline: Saturday 19 Dec, 23:59 Pacific = Sunday 20 Dec, 08:59 your time (WAT).**
Aim to submit by **Saturday 19 Dec, 21:00 WAT**, so you have a full night spare.

All times below are in your time (WAT).

---

## Mon 14 Dec: run it and get access
- [ ] Unzip the project on your cloud computer, run `npm install`, `npm test` (expect 23 passing) and `npm run demo` (expect all ✅).
- [ ] Play with `npm run sim` for 10 minutes so you know every step by heart.
- [ ] Sign in at app.merryshipmas.com, **pick the Linq challenge**, and claim the Linq perk.
- [ ] Get your Linq API token (dashboard.linqapp.com/api-tooling → API → Overview → Generate new token) and note your Hotline phone number.
- [ ] Ask in the event chat if anything about Linq access is unclear. Don't wait on it silently.

## Tue 15 Dec: go live
- [ ] Push the code to a GitHub repo.
- [ ] Deploy on Render with the Blueprint (README → "Putting it online"). Check `/health` says `"mode":"linq"`.
- [ ] Run `npm run subscribe` once, copy the `whsec_…` secret into Render → `LINQ_WEBHOOK_SECRET`.
- [ ] Set up the cron-job.org ping to `/cron/tick?key=…` every 10 minutes.
- [ ] From your own phone, text `START` and run a test group with 2 friends. Try `HELP`, `STATUS`, `HINT`, `ASK`/`ANSWER`, `BOUGHT`, `STOP`.
- [ ] Optional: add `OPENAI_API_KEY` and check the replies still make sense.
- [ ] **After this, avoid redeploying.** Redeploys wipe the database on the free plan.
- [ ] Send **Text A** (GROWTH_PLAN.md) to 10 likely organizers.

## Wed 16 Dec: first real groups
- [ ] Help your first 2–3 organizers start their groups. Watch Render → Logs for errors.
- [ ] Post **Post B** in 3–5 communities you're part of.
- [ ] Write tonight's numbers in the GROWTH_PLAN table (use the `/stats` link).

## Thu 17 Dec: more groups + video footage
- [ ] Ask players for intros (**Text C**). Post the invisible-ink clip (**Post D**).
- [ ] Record demo footage with real phones (DEMO_SCRIPT.md). Get one full run: setup → match → ask → reveal. A test group with a swap date of tomorrow lets you film real reminders and the reveal.
- [ ] Log tonight's numbers.

## Fri 18 Dec: edit + write
- [ ] Edit the 90-second video. Add the "Text START to …" title card.
- [ ] Fill in SUBMISSION.md: real vs mocked table, links, and traction so far.
- [ ] Send **Text E** (last-minute angle) to new organizers and office teams.
- [ ] Log tonight's numbers.

## Sat 19 Dec: submit
- [ ] Morning: collect 1–2 quotes from real players. Update traction numbers from `/stats`.
- [ ] Upload the video (YouTube unlisted or Loom), make the repo public or share access as the rules ask.
- [ ] Submit in app.merryshipmas.com: title, one-liner, description (from SUBMISSION.md), video link, repo link, Hotline number.
- [ ] **Target: submitted by 21:00 WAT.**
- [ ] Check the submission page shows everything, and that the video link opens in a private/incognito window.

## Sun 20 Dec, before 08:59 WAT: hard deadline
- [ ] Last chance for small fixes to the write-up. Don't touch the server.
- [ ] Keep the Hotline running after the deadline: groups swapping on the 24th–25th still need their reminders and reveal, and results come out Christmas morning.

---

## If something goes wrong
- **No replies when you text START:** check Render → Logs. "bad or missing signature" means `LINQ_WEBHOOK_SECRET` is wrong or missing. Nothing at all means the webhook isn't set up (run `npm run subscribe` again) or the server is asleep.
- **Linq access not ready by Wed:** record the demo with `npm run sim`, say clearly in SUBMISSION.md that it's the simulator, and keep chasing access in the event chat.
- **Error 2024 in logs:** that person opted out. The code already stops texting them.
