# Ho Ho Hotline 🎅

**Track:** Linq challenge · Merry Shipmas (online)

## One-liner
A Secret Santa you run entirely by text: text START, and the Hotline handles invites, wish lists, the draw, reminders, anonymous hints and a confetti reveal. No app, no sign-up.

## The problem
Every December someone in the group becomes the unpaid Secret Santa admin. They chase people for wish lists in five different chats, draw names out of a hat (or a website nobody wants to sign up for), accidentally see who has whom, and then nag everyone to actually buy something. Half the group forgets their person's sizes, and there's no way to ask without giving the game away.

The tools that exist are websites and apps. That's the problem: getting ten relatives to download an app or create an account in December is harder than the gift shopping.

## How it works
Everything happens in the Messages app people already use.

1. **The organizer texts `START`** to the Hotline. A short chat sets up the group: name, budget, swap date, the friends' names and numbers, and any couples who shouldn't draw each other.
2. **Friends get an invite** and reply `YES`. The Hotline chats with each of them about what they'd love, and what they'd rather *not* get.
3. **Names are drawn automatically** once everyone's in (or when the organizer texts `DRAW`). Nobody gets themselves, couples never match, and it avoids simple swaps where it can.
4. **Each person gets their match in private**, with their person's wish list, delivered in iMessage "invisible ink".
5. **Anonymous back-and-forth:** `HINT <msg>` and `ASK <question>` are relayed to your giftee without your name. They reply `ANSWER` and it comes back to you.
6. **Nudges** 3 days and 1 day before swap day for anyone who hasn't texted `BOUGHT`.
7. **Reveal day:** a group chat opens with the full "who had who" list and a confetti effect, ending with *"Run your own Secret Santa: text START to …"*.

The organizer can text `STATUS` any time to see who joined and who bought, but even they never see who has whom.

## Why Linq
Secret Santa only works if *everyone* takes part, including the aunt who doesn't install apps. Linq lets one agent text people where they already are, over iMessage, RCS or SMS, without anyone downloading anything. The game *is* the conversation.

The project leans on Linq features that make it feel like a person, not a bot:
- **`POST /v3/messages` with no `from`**: Linq picks the healthiest line for every 1:1 text
- **Group chats** for the reveal, named after the group
- **Message effects**: invisible ink for the secret match, confetti for the reveal
- **Typing indicators** while the Hotline "thinks"
- **Webhooks (MessageEventV2, `?version=2026-02-03`)** with Standard Webhooks signature checks, replay protection and duplicate handling
- **Opt-out handling** exactly as Linq's docs describe, including the single `override_optout` courtesy message

## Built with
Node.js + TypeScript, Express, SQLite (better-sqlite3), Linq Partner API v3, optional OpenAI (gpt-4o-mini) for warmer wording and reading messy wish lists.

The game logic is deterministic plain code; the AI layer is optional, with plain fallback wording, and never sees who has whom. 23 automated tests cover the draw (including 1,000 randomised draws with couples excluded) and the full conversation, opt-outs, reminders and reveal.

## What's real vs mocked
| Part | Status |
|---|---|
| Conversation logic, draw, reminders, reveal, anonymous relay, STATUS, STOP | **Real**, tested end to end |
| Linq integration (sends, group chat, effects, typing, webhook verification) | **Real code** written against Linq's v3 docs; request shapes checked against a local fake Linq server. *Live status: ______ (update once tested on a real number)* |
| Demo video | ______ (MOCK simulator / real phones: say which) |
| OpenAI polish | Real but optional; demo runs without it |
| Hosting | Render free tier: ______ (URL) |

## Traction (first 7 days)
*Fill these in from real numbers only.*

- Groups started: ______
- People who joined a group (replied YES): ______
- Wish lists collected: ______
- Hints / questions relayed: ______
- Groups that reached the draw: ______
- New groups started from the reveal referral line: ______
- Best quote from a real user: "______"

Where the first users came from: ______

## What's next
- Let people join by texting a group code (no one has to type numbers in)
- Gift suggestions from the wish list within the budget
- Shipping reminders for long-distance groups
- Other occasions: office birthday collections, "white elephant" swaps

## Links
- Demo video: ______
- Repo: ______
- Text START to: ______
