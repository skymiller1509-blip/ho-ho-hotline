// Every message the Hotline sends, in one place. These are the "fallback templates":
// they are what people get when the AI layer is off, so they should already sound human.

import { config } from './config';

const list = (items: string[]) => items.map((i) => `• ${i}`).join('\n');

export const T = {
  // ---- organizer setup ----
  welcome: () =>
    `Ho ho hello! 🎅 I'm the Ho Ho Hotline. I'll run your whole Secret Santa by text: invites, wish lists, the draw and the reveal.\n\nFirst up: what should we call your group? (e.g. "Office Elves" or "The Cousins")`,
  askOrganizerName: (group: string) => `"${group}" — love it. And what's your first name, so your friends know who invited them?`,
  askBudget: (name: string) => `Nice to meet you, ${name}! What's the budget per gift? (e.g. $25, €30, £20)`,
  askDate: () => `Got it. When are you swapping gifts? (e.g. Dec 24, or 2026-12-24)`,
  badDate: () => `Hmm, I couldn't read that date. Try something like "Dec 24" or "2026-12-24" (it needs to be in the future).`,
  askGroupChat: (date: string) =>
    `Swap day: ${date}. 🎁 On that morning I can open a group chat for the big reveal (with confetti). Want that? Reply YES or NO.`,
  askPeople: () =>
    `Now, who's playing? Send each person's name and number, one per line, like:\n\nAna +14155550123\nBen +447700900123\n\nYou can send them over a few messages. Reply DONE when everyone's on the list. (You're already in!)`,
  badPerson: (line: string) => `I couldn't read "${line}". Send it as a name then a number with country code, like "Ana +14155550123".`,
  addedPeople: (names: string[], total: number) =>
    `Added ${names.join(', ')}. That's ${total} people including you. Send more, or reply DONE.`,
  needMorePeople: (total: number) => `A Secret Santa needs at least 3 people — you have ${total} so far. Add a couple more, then reply DONE.`,
  askExclusions: () =>
    `Anyone who shouldn't draw each other? (Couples usually like to skip each other.) Send pairs like "Ana & Ben", one per line, or reply NONE.`,
  badExclusion: (line: string, names: string[]) =>
    `I couldn't match "${line}" to two people. The names I have: ${names.join(', ')}. Try again, or reply NONE.`,
  exclusionsSaved: (pairs: string[]) => `Noted: ${pairs.join(', ')} won't draw each other. Any more? Send another pair, or reply DONE.`,
  invitesSent: (count: number) =>
    `Invites are out to ${count} people! 📨 I'll draw names as soon as everyone's in (or reply DRAW to draw early, STATUS to check who's joined).\n\nWhile we wait: what's on YOUR wish list? Send a few ideas.`,

  // ---- invites ----
  invite: (name: string, organizer: string, group: string, budget: string, date: string) =>
    `Hi ${name}! 🎅 ${organizer} invited you to the "${group}" Secret Santa, run by text on the Ho Ho Hotline.\n\nBudget: ${budget} · Swap day: ${date}\n\nReply YES to join or NO to skip. (Reply STOP any time to opt out.)`,
  joined: (name: string) => `Yay, you're in, ${name}! 🎄 What would you love to get? Send a few ideas (as messy as you like).`,
  declined: () => `No problem at all — I've let them know. Happy holidays! ✨`,
  organizerDeclined: (name: string) => `${name} decided to skip this year. No worries, the draw goes ahead without them.`,
  organizerJoined: (name: string, joined: number, total: number) => `${name} just joined! ${joined}/${total} are in.`,

  // ---- wish lists ----
  wishSaved: (items: string[]) =>
    `Got it! Your wish list:\n${list(items)}\n\nAnything you'd rather NOT get? (allergies, "no candles", "already have a Kindle"…) Reply NONE if you're easy.`,
  emptyWish: () => `Tell me at least one thing you'd like, even something small like "good socks" 🧦`,
  allSet: () => `You're all set ✅ I'll text you the name you drew as soon as names are picked. Shh, it's a secret!`,
  wishUpdated: (items: string[]) => `Updated your wish list:\n${list(items)}`,

  // ---- the draw ----
  match: (giftee: string, wishes: string[], nogo: string | null, budget: string, date: string) =>
    `🎁 Names are drawn! You're the Secret Santa for… ${giftee}!\n\n${giftee}'s wish list:\n${list(wishes.length ? wishes : ['(nothing listed, surprise them!)'])}` +
    (nogo ? `\n\nPlease avoid: ${nogo}` : '') +
    `\n\nBudget ${budget} · Swap day ${date}\n\nText HINT <message> to send ${giftee} an anonymous hint, ASK <question> to ask them something anonymously, and BOUGHT once you've got the gift.`,
  organizerDrawn: (count: number) => `🎉 Names are drawn for all ${count} people and everyone has their match. Even I don't spill who has whom. Reply STATUS any time to see who's bought.`,
  drawImpossible: () =>
    `I couldn't find a fair draw with those "don't pair" rules — there are too many for this group size. Add another person or text me to start over with START.`,
  drawTooFew: (n: number) => `Only ${n} people are ready, and a Secret Santa needs at least 3. Give your friends a nudge to reply YES!`,
  droppedFromDraw: (names: string[]) => `Heads up: ${names.join(', ')} didn't reply in time, so they're not in the draw.`,

  // ---- during the exchange ----
  bought: (giftee: string) => `Nice one! 🎀 Marked as bought. ${giftee} is going to love it.`,
  allBought: (group: string) => `Everyone in "${group}" has bought their gift! 🎄 You're officially the best organizer.`,
  hintSent: (giftee: string) => `Sent your hint to ${giftee}, anonymously. 🤫`,
  hintReceived: (msg: string) => `🤫 A hint from your Secret Santa: "${msg}"`,
  askSent: (giftee: string) => `Asked ${giftee} for you, anonymously. I'll pass their answer straight back.`,
  askReceived: (q: string) => `💌 Your Secret Santa wants to know: "${q}"\n\nReply ANSWER <your answer> and I'll pass it back to them. Their identity stays a secret till swap day!`,
  answerSent: () => `Passed it on! Your Secret Santa thanks you. 🎅`,
  answerReceived: (giftee: string, a: string) => `📬 ${giftee} answered: "${a}"`,
  nudge: (days: number, giftee: string, group: string) =>
    days >= 2
      ? `⏰ ${days} days until the "${group}" swap! Got something for ${giftee} yet? Reply BOUGHT once you have.`
      : `⏰ The "${group}" swap is tomorrow! Still need a gift for ${giftee}? Reply BOUGHT once it's sorted.`,

  // ---- reveal ----
  revealOpener: (group: string) => `🎄 It's Secret Santa day for "${group}"! Ready for the big reveal?`,
  revealList: (pairs: string[]) => `🎉 THE BIG REVEAL 🎉\n\n${pairs.join('\n')}\n\nMerry everything, everyone!`,
  revealPersonal: (santa: string, group: string) => `🎉 It's swap day for "${group}"! Your Secret Santa was… ${santa}! 🎅`,
  referral: () => `Loved this? Run your own Secret Santa: text START to ${config.hotlineNumber} 🎁`,

  // ---- commands ----
  help: () =>
    `Here's what I understand:\nSTART · set up a new Secret Santa\nSTATUS · see how things are going\nBOUGHT · you've got your gift\nHINT <message> · anonymous hint to your person\nASK <question> · anonymous question to your person\nANSWER <reply> · answer your Secret Santa\nWISH <ideas> · update your wish list\nMATCH · see who you drew again\nDRAW · (organizer) draw names now\nSTOP · stop all messages`,
  statusOrganizer: (group: string, lines: string[], joined: number, bought: number, total: number, drawn: boolean) =>
    `"${group}" — ${joined}/${total} joined${drawn ? `, ${bought}/${total} bought` : ''}\n\n${lines.join('\n')}\n\n(I never share who has whom, not even with you 😉)`,
  statusMember: (group: string, state: string) => `"${group}": ${state}`,
  notOrganizer: () => `Only the organizer can do that one. Reply HELP to see what you can do.`,
  noGroup: () => `You're not in a Secret Santa yet. Text START to run one! 🎅`,
  notDrawnYet: () => `Names haven't been drawn yet. I'll text you the moment they are!`,
  alreadyDrawn: () => `Names are already drawn for this group. 🎁`,
  unknown: () => `I didn't quite catch that. Reply HELP to see what I can do. 🎄`,
  unsubscribed: () => `You're unsubscribed and won't get more texts from the Ho Ho Hotline. Reply any time if you'd like back in.`,
  welcomeBack: () => `Welcome back! 🎄 You'll get Hotline texts again.`,
  organizerOptOut: (name: string, drawn: boolean) =>
    drawn
      ? `Heads up: ${name} opted out of texts. Their match still stands, so you may want to check in with them in person.`
      : `Heads up: ${name} opted out, so they're out of the draw.`,
};
