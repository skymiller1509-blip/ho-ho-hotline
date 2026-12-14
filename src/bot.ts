// The brain of the Hotline. One function does almost everything:
//
//   handleText(phone, text)  ← called for every text someone sends us
//   tick(now)                ← called on a timer: sends reminders and runs the reveal
//
// Each phone number has a "step" saying where they are in the conversation,
// e.g. "org_budget" means we just asked the organizer for a budget.
// All decisions here are plain code (deterministic). The AI only polishes wording.

import type { Store, Group, Member } from './db';
import type { Messenger } from './messenger';
import { drawNames, isValidDraw, type Pair } from './draw';
import { T } from './templates';
import { warm, parseWishlist, splitList } from './llm';
import { LinqError } from './linq';

// Linq's opt-out keywords. They only count when they are the WHOLE message.
const OPT_OUT_EXACT = ['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'CANCEL', 'END', 'QUIT'];
const isOptOut = (text: string) => OPT_OUT_EXACT.includes(text.trim().toUpperCase()) || /^opt[\s-]?out$/i.test(text.trim());

export interface BotOptions {
  now?: () => Date; // the simulator moves time forward with this
  defaultCountryCode?: string; // used when someone types a number without "+"
  revealHour?: number; // reveal runs on swap day at/after this local hour
  random?: () => number; // for repeatable draws in tests
}

export class Bot {
  private now: () => Date;
  private cc: string;
  private revealHour: number;

  constructor(private store: Store, private messenger: Messenger, private opts: BotOptions = {}) {
    this.now = opts.now ?? (() => new Date());
    this.cc = opts.defaultCountryCode ?? process.env.DEFAULT_COUNTRY_CODE ?? '1';
    this.revealHour = opts.revealHour ?? Number(process.env.REVEAL_HOUR ?? 9);
  }

  // ------------------------------------------------------------------
  // Sending
  // ------------------------------------------------------------------

  /** Send a text. `polish` = let the AI warm up the wording (never used for secret info). */
  private async say(phone: string, text: string, polish: { keep?: string[] } | false = false) {
    const p = this.store.phone(phone);
    if (p.opted_out) return; // never text someone who opted out
    let body = text;
    if (polish) {
      if (p.chat_id) await this.messenger.startTyping(p.chat_id);
      body = await warm(text, polish.keep ?? []);
    }
    try {
      const chatId = await this.messenger.sendText(phone, body);
      if (chatId) this.store.setChatId(phone, chatId);
    } catch (err) {
      if (err instanceof LinqError && err.code === 2024) this.store.setOptedOut(phone, true);
      console.error(`[send] to ${phone} failed:`, (err as Error).message);
    }
  }

  // ------------------------------------------------------------------
  // Inbound texts
  // ------------------------------------------------------------------

  async handleText(phone: string, rawText: string, chatId?: string) {
    const text = rawText.trim();
    if (!text) return;
    if (chatId) this.store.setChatId(phone, chatId);

    // 1. Opt-out comes before everything else.
    if (isOptOut(text)) return this.optOut(phone);

    // Any other message from someone who opted out means they're back.
    if (this.store.phone(phone).opted_out) await this.optBackIn(phone);

    const [first, ...rest] = text.split(/\s+/);
    const cmd = first.toUpperCase().replace(/[^A-Z]/g, '');
    const arg = rest.join(' ').trim();
    const me = this.store.phone(phone);

    // 2. Commands that work at any time.
    switch (cmd) {
      case 'HELP':
        return this.say(phone, T.help());
      case 'START':
        return this.startSetup(phone);
      case 'STATUS':
        return this.status(phone);
      case 'DRAW':
        return this.organizerDraw(phone);
      case 'BOUGHT':
        return this.bought(phone);
      case 'HINT':
        if (arg) return this.hint(phone, arg);
        break;
      case 'ASK':
        if (arg) return this.ask(phone, arg);
        break;
      case 'ANSWER':
        if (arg) return this.answer(phone, arg);
        break;
      case 'WISH':
        if (arg) return this.updateWish(phone, arg);
        break;
      case 'MATCH':
        return this.resendMatch(phone);
    }

    // 3. YES / NO to an invite (works even if they're busy with something else).
    if ((cmd === 'YES' || cmd === 'NO') && me.step !== 'org_group_chat') {
      const invite = this.store.membershipsForPhone(phone).find((m) => m.status === 'invited');
      if (invite) return cmd === 'YES' ? this.acceptInvite(invite) : this.declineInvite(invite);
    }

    // 4. Otherwise it's an answer to whatever we last asked.
    return this.handleStep(phone, me.step, text);
  }

  private async handleStep(phone: string, step: string, text: string) {
    const me = this.store.phone(phone);
    const group = this.store.group(me.group_id);

    switch (step) {
      case 'org_name': {
        this.store.updateGroup(group!.id, { name: text.slice(0, 60) });
        this.store.setStep(phone, 'org_your_name');
        return this.say(phone, T.askOrganizerName(text.slice(0, 60)), { keep: [text.slice(0, 60)] });
      }
      case 'org_your_name': {
        const name = cleanName(text);
        this.store.addMember(group!.id, phone, name, 'joined');
        this.store.setStep(phone, 'org_budget');
        return this.say(phone, T.askBudget(name), { keep: [name] });
      }
      case 'org_budget': {
        this.store.updateGroup(group!.id, { budget: text.slice(0, 30) });
        this.store.setStep(phone, 'org_date');
        return this.say(phone, T.askDate(), {});
      }
      case 'org_date': {
        const date = parseDate(text, this.now());
        if (!date) return this.say(phone, T.badDate());
        this.store.updateGroup(group!.id, { exchange_date: date });
        this.store.setStep(phone, 'org_group_chat');
        return this.say(phone, T.askGroupChat(prettyDate(date)), { keep: [prettyDate(date)] });
      }
      case 'org_group_chat': {
        const yes = /^y(es|ep|eah)?\b/i.test(text);
        this.store.updateGroup(group!.id, { want_group_chat: yes ? 1 : 0 });
        this.store.setStep(phone, 'org_people');
        return this.say(phone, T.askPeople());
      }
      case 'org_people':
        return this.collectPeople(phone, group!, text);
      case 'org_exclusions':
        return this.collectExclusions(phone, group!, text);
      case 'wish':
        return this.saveWish(phone, group!, text);
      case 'nogo':
        return this.saveNogo(phone, group!, text);
      case 'invited':
        return this.say(phone, `Just reply YES to join the Secret Santa, or NO to skip. 🎅`);
      case 'idle':
        if (!group) return this.say(phone, T.noGroup());
        return this.say(phone, T.unknown());
      default:
        return this.say(phone, T.unknown());
    }
  }

  // ------------------------------------------------------------------
  // Organizer setup
  // ------------------------------------------------------------------

  private async startSetup(phone: string) {
    const group = this.store.createGroup(phone);
    this.store.setStep(phone, 'org_name', group.id);
    return this.say(phone, T.welcome());
  }

  private async collectPeople(phone: string, group: Group, text: string) {
    if (/^done\b/i.test(text)) {
      const total = this.store.members(group.id).length;
      if (total < 3) return this.say(phone, T.needMorePeople(total));
      this.store.setStep(phone, 'org_exclusions');
      return this.say(phone, T.askExclusions());
    }

    const added: string[] = [];
    for (const line of text.split(/\n|;/).map((l) => l.trim()).filter(Boolean)) {
      const person = parsePerson(line, this.cc);
      if (!person) return this.say(phone, T.badPerson(line));
      if (person.phone === phone) continue; // the organizer is already in
      this.store.addMember(group.id, person.phone, person.name);
      added.push(person.name);
    }
    return this.say(phone, T.addedPeople(added, this.store.members(group.id).length));
  }

  private async collectExclusions(phone: string, group: Group, text: string) {
    if (/^(none|no|nope|done)\b/i.test(text)) return this.sendInvites(phone, group);

    const members = this.store.members(group.id);
    const saved: string[] = [];
    for (const line of text.split(/\n/).map((l) => l.trim()).filter(Boolean)) {
      const names = line.split(/\s*(?:&|\+|,|\band\b|\/)\s*/i).map((s) => s.trim().toLowerCase());
      const a = members.find((m) => m.name.toLowerCase() === names[0]);
      const b = members.find((m) => m.name.toLowerCase() === names[1]);
      if (!a || !b || a.id === b.id) return this.say(phone, T.badExclusion(line, members.map((m) => m.name)));
      this.store.addExclusion(group.id, a.id, b.id);
      saved.push(`${a.name} & ${b.name}`);
    }
    return this.say(phone, T.exclusionsSaved(saved));
  }

  private async sendInvites(organizerPhone: string, group: Group) {
    this.store.updateGroup(group.id, { status: 'inviting' });
    const g = this.store.group(group.id)!;
    const organizer = this.store.memberByPhone(g.id, organizerPhone)!;
    const friends = this.store.members(g.id).filter((m) => m.phone !== organizerPhone);

    for (const f of friends) {
      const p = this.store.phone(f.phone);
      // Don't hijack someone who is in the middle of setting up their own group.
      if (p.step === 'idle' || p.step === 'ready') this.store.setStep(f.phone, 'invited', g.id);
      await this.say(f.phone, T.invite(f.name, organizer.name, g.name!, g.budget!, prettyDate(g.exchange_date!)));
    }

    this.store.setStep(organizerPhone, 'wish', g.id);
    return this.say(organizerPhone, T.invitesSent(friends.length), {});
  }

  // ------------------------------------------------------------------
  // Joining + wish lists
  // ------------------------------------------------------------------

  private async acceptInvite(m: Member) {
    this.store.updateMember(m.id, { status: 'joined' });
    this.store.setStep(m.phone, 'wish', m.group_id);
    await this.say(m.phone, T.joined(m.name), { keep: [m.name] });

    const g = this.store.group(m.group_id)!;
    const active = this.store.activeMembers(g.id);
    const joined = active.filter((x) => x.status === 'joined' || x.status === 'ready').length;
    await this.say(g.organizer_phone, T.organizerJoined(m.name, joined, active.length));
  }

  private async declineInvite(m: Member) {
    this.store.updateMember(m.id, { status: 'declined' });
    this.store.setStep(m.phone, 'idle', null);
    await this.say(m.phone, T.declined());
    const g = this.store.group(m.group_id)!;
    await this.say(g.organizer_phone, T.organizerDeclined(m.name));
    return this.maybeAutoDraw(g.id);
  }

  private async saveWish(phone: string, group: Group, text: string) {
    const items = await parseWishlist(text);
    if (!items.length) return this.say(phone, T.emptyWish());
    const m = this.store.memberByPhone(group.id, phone)!;
    this.store.updateMember(m.id, { wishlist: JSON.stringify(items) });
    this.store.setStep(phone, 'nogo');
    return this.say(phone, T.wishSaved(items));
  }

  private async saveNogo(phone: string, group: Group, text: string) {
    const m = this.store.memberByPhone(group.id, phone)!;
    const nogo = /^(none|no|nope|nothing|n\/a)\b/i.test(text) ? null : text.slice(0, 200);
    this.store.updateMember(m.id, { nogo, status: 'ready' });
    this.store.setStep(phone, 'ready');
    await this.say(phone, T.allSet(), {});
    return this.maybeAutoDraw(group.id);
  }

  private async updateWish(phone: string, raw: string) {
    const m = this.currentMember(phone);
    if (!m) return this.say(phone, T.noGroup());
    const items = await parseWishlist(raw);
    if (!items.length) return this.say(phone, T.emptyWish());
    this.store.updateMember(m.id, { wishlist: JSON.stringify(items) });
    await this.say(phone, T.wishUpdated(items));
    // If names are already drawn, quietly pass the new list to their Secret Santa.
    const santa = this.store.santaOf(m.id);
    if (santa) await this.say(santa.phone, `📝 ${m.name} updated their wish list:\n${items.map((i) => `• ${i}`).join('\n')}`);
  }

  // ------------------------------------------------------------------
  // The draw
  // ------------------------------------------------------------------

  /** Draw automatically once every active person has finished their wish list. */
  private async maybeAutoDraw(groupId: number) {
    const g = this.store.group(groupId)!;
    if (g.status !== 'inviting') return;
    const active = this.store.activeMembers(groupId);
    if (active.length >= 3 && active.every((m) => m.status === 'ready')) await this.runDraw(g);
  }

  private async organizerDraw(phone: string) {
    const g = this.store.group(this.store.phone(phone).group_id);
    if (!g) return this.say(phone, T.noGroup());
    if (g.organizer_phone !== phone) return this.say(phone, T.notOrganizer());
    if (g.status === 'drawn' || g.status === 'revealed') return this.say(phone, T.alreadyDrawn());
    if (g.status === 'setup') return this.say(phone, `Let's finish setting up first, then I'll send invites. 🎄`);

    // Drawing early: people who never said YES are left out.
    const notIn = this.store.activeMembers(g.id).filter((m) => m.status === 'invited');
    const inDraw = this.store.activeMembers(g.id).filter((m) => m.status !== 'invited');
    if (inDraw.length < 3) return this.say(phone, T.drawTooFew(inDraw.length));
    for (const m of notIn) this.store.updateMember(m.id, { status: 'declined' });
    if (notIn.length) await this.say(phone, T.droppedFromDraw(notIn.map((m) => m.name)));
    return this.runDraw(g);
  }

  private async runDraw(g: Group) {
    const people = this.store.activeMembers(g.id);
    const ids = people.map((m) => String(m.id));
    const exclusions: Pair[] = this.store.exclusions(g.id).map(([a, b]) => [String(a), String(b)]);

    const result = drawNames(ids, { exclusions, random: this.opts.random });
    if (!result || !isValidDraw(ids, result, exclusions)) {
      return this.say(g.organizer_phone, T.drawImpossible());
    }

    // Save everything in one transaction so a crash can't leave a half-finished draw.
    this.store.db.transaction(() => {
      for (const [giver, receiver] of result) this.store.updateMember(Number(giver), { giftee_id: Number(receiver) });
      this.store.updateGroup(g.id, { status: 'drawn' });
    })();

    for (const m of this.store.activeMembers(g.id)) await this.sendMatch(m, g);
    await this.say(g.organizer_phone, T.organizerDrawn(people.length));
  }

  private async sendMatch(m: Member, g: Group) {
    const giftee = this.store.member(m.giftee_id)!;
    const wishes: string[] = giftee.wishlist ? JSON.parse(giftee.wishlist) : [];
    // Secret info: never polished by the AI. On iMessage we send it with the "invisible ink"
    // bubble effect so nobody peeking over a shoulder sees the name.
    const text = T.match(giftee.name, wishes, giftee.nogo, g.budget!, prettyDate(g.exchange_date!));
    if (this.store.phone(m.phone).opted_out) return;
    try {
      await this.messenger.sendText(m.phone, text, { effect: { type: 'bubble', name: 'invisible' } });
    } catch (err) {
      console.error(`[match] to ${m.phone} failed:`, (err as Error).message);
    }
  }

  private async resendMatch(phone: string) {
    const m = this.currentMember(phone);
    if (!m) return this.say(phone, T.noGroup());
    if (!m.giftee_id) return this.say(phone, T.notDrawnYet());
    return this.sendMatch(m, this.store.group(m.group_id)!);
  }

  // ------------------------------------------------------------------
  // During the exchange: BOUGHT, HINT, ASK, ANSWER, STATUS
  // ------------------------------------------------------------------

  private currentMember(phone: string): Member | undefined {
    const gid = this.store.phone(phone).group_id;
    return (gid != null ? this.store.memberByPhone(gid, phone) : undefined) ?? this.store.membershipsForPhone(phone)[0];
  }

  /** The member + their giftee, or a message explaining why not. */
  private matchFor(phone: string): { me: Member; giftee: Member } | string {
    const me = this.currentMember(phone);
    if (!me) return T.noGroup();
    const giftee = this.store.member(me.giftee_id);
    if (!giftee) return T.notDrawnYet();
    return { me, giftee };
  }

  private async bought(phone: string) {
    const r = this.matchFor(phone);
    if (typeof r === 'string') return this.say(phone, r);
    this.store.updateMember(r.me.id, { bought: 1 });
    await this.say(phone, T.bought(r.giftee.name), { keep: [r.giftee.name] });

    const g = this.store.group(r.me.group_id)!;
    if (this.store.activeMembers(g.id).every((m) => m.bought)) await this.say(g.organizer_phone, T.allBought(g.name!));
  }

  private async hint(phone: string, msg: string) {
    const r = this.matchFor(phone);
    if (typeof r === 'string') return this.say(phone, r);
    await this.say(r.giftee.phone, T.hintReceived(msg.slice(0, 300)));
    return this.say(phone, T.hintSent(r.giftee.name));
  }

  private async ask(phone: string, q: string) {
    const r = this.matchFor(phone);
    if (typeof r === 'string') return this.say(phone, r);
    await this.say(r.giftee.phone, T.askReceived(q.slice(0, 300)));
    return this.say(phone, T.askSent(r.giftee.name));
  }

  private async answer(phone: string, a: string) {
    const me = this.currentMember(phone);
    if (!me) return this.say(phone, T.noGroup());
    const santa = this.store.santaOf(me.id);
    if (!santa) return this.say(phone, T.notDrawnYet());
    await this.say(santa.phone, T.answerReceived(me.name, a.slice(0, 300)));
    return this.say(phone, T.answerSent());
  }

  private async status(phone: string) {
    const gid = this.store.phone(phone).group_id;
    const g = this.store.group(gid);
    if (!g) return this.say(phone, T.noGroup());
    const members = this.store.members(g.id);
    const drawn = g.status === 'drawn' || g.status === 'revealed';

    if (g.organizer_phone === phone) {
      const label = (m: Member) => {
        if (m.status === 'declined') return 'skipped';
        if (m.status === 'opted_out') return 'opted out';
        if (m.status === 'invited') return 'invited, no reply yet';
        if (drawn) return m.bought ? 'bought ✅' : 'still shopping';
        return m.status === 'ready' ? 'joined, wish list in ✅' : 'joined, wish list pending';
      };
      const active = members.filter((m) => m.status !== 'declined' && m.status !== 'opted_out');
      const joined = active.filter((m) => m.status !== 'invited').length;
      const bought = active.filter((m) => m.bought).length;
      // Note: this never includes giftee_id. Not even the organizer learns who has whom.
      return this.say(
        phone,
        T.statusOrganizer(g.name ?? 'Your group', members.map((m) => `${m.name}: ${label(m)}`), joined, bought, active.length, drawn),
      );
    }

    const me = this.store.memberByPhone(g.id, phone);
    if (!me) return this.say(phone, T.noGroup());
    const state = !drawn
      ? me.status === 'ready'
        ? `you're all set, waiting for the draw`
        : `you've joined, send me your wish list`
      : me.bought
        ? `gift bought ✅, swap day ${prettyDate(g.exchange_date!)}`
        : `names drawn, reply MATCH to see yours, BOUGHT when you've got it`;
    return this.say(phone, T.statusMember(g.name ?? 'Your group', state));
  }

  // ------------------------------------------------------------------
  // Opt-out
  // ------------------------------------------------------------------

  private async optOut(phone: string) {
    this.store.setOptedOut(phone, true);
    this.store.setStep(phone, 'idle');
    for (const m of this.store.membershipsForPhone(phone)) {
      const g = this.store.group(m.group_id)!;
      if (g.status === 'revealed') continue;
      this.store.updateMember(m.id, { status: 'opted_out' });
      if (g.organizer_phone !== phone) await this.say(g.organizer_phone, T.organizerOptOut(m.name, g.status === 'drawn'));
      if (g.status === 'inviting') await this.maybeAutoDraw(g.id);
    }
    // The one allowed courtesy message after an opt-out (override_optout on this single request).
    try {
      await this.messenger.sendText(phone, T.unsubscribed(), { overrideOptOut: true });
    } catch (err) {
      console.error('[optout] courtesy message failed:', (err as Error).message);
    }
  }

  private async optBackIn(phone: string) {
    this.store.setOptedOut(phone, false);
    for (const m of this.store.membershipsForPhone(phone)) {
      const g = this.store.group(m.group_id)!;
      if (m.status === 'opted_out' && g.status !== 'revealed') {
        this.store.updateMember(m.id, { status: m.wishlist ? 'ready' : 'joined' });
      }
    }
    await this.say(phone, T.welcomeBack());
  }

  // ------------------------------------------------------------------
  // The clock: reminders 3 days + 1 day before, reveal on the day
  // ------------------------------------------------------------------

  async tick() {
    const now = this.now();
    const today = localDate(now);
    for (const g of this.store.activeGroups()) {
      const days = daysBetween(today, g.exchange_date!);
      const members = this.store.activeMembers(g.id);

      for (const m of members) {
        if (m.bought || !m.giftee_id) continue;
        const giftee = this.store.member(m.giftee_id)!;
        if (days <= 3 && days > 1 && !m.nudged_3) {
          this.store.updateMember(m.id, { nudged_3: 1 });
          await this.say(m.phone, T.nudge(days, giftee.name, g.name!), { keep: [giftee.name, g.name!] });
        } else if (days === 1 && !m.nudged_1) {
          this.store.updateMember(m.id, { nudged_1: 1, nudged_3: 1 });
          await this.say(m.phone, T.nudge(1, giftee.name, g.name!), { keep: [giftee.name, g.name!] });
        }
      }

      if (days <= 0 && now.getHours() >= this.revealHour) await this.reveal(g);
    }
  }

  private async reveal(g: Group) {
    this.store.updateGroup(g.id, { status: 'revealed' }); // mark first so a crash can't reveal twice
    const members = this.store.members(g.id).filter((m) => m.giftee_id);
    const reachable = members.filter((m) => m.status !== 'opted_out' && !this.store.phone(m.phone).opted_out);
    const pairs = members.map((m) => `🎅 ${m.name} → 🎁 ${this.store.member(m.giftee_id)!.name}`);

    if (g.want_group_chat && reachable.length >= 3) {
      try {
        // A new chat's first message must be plain (no effect), so: opener first, then confetti.
        const chatId = await this.messenger.createGroupChat(reachable.map((m) => m.phone), T.revealOpener(g.name!), `🎄 ${g.name}`);
        if (chatId) {
          this.store.updateGroup(g.id, { reveal_chat_id: chatId });
          await this.messenger.sendToChat(chatId, T.revealList(pairs), { effect: { type: 'screen', name: 'confetti' } });
          await this.messenger.sendToChat(chatId, T.referral());
          return;
        }
      } catch (err) {
        console.error('[reveal] group chat failed, falling back to 1:1 texts:', (err as Error).message);
      }
    }

    // No group chat (or it failed): tell each person who their Santa was, one by one.
    for (const m of reachable) {
      const santa = this.store.santaOf(m.id);
      if (!santa) continue;
      try {
        await this.messenger.sendText(m.phone, `${T.revealPersonal(santa.name, g.name!)}\n\n${T.referral()}`, {
          effect: { type: 'screen', name: 'confetti' },
        });
      } catch (err) {
        console.error(`[reveal] to ${m.phone} failed:`, (err as Error).message);
      }
    }
  }
}

// ------------------------------------------------------------------
// Small parsing helpers (exported for tests)
// ------------------------------------------------------------------

export function cleanName(text: string): string {
  const n = text.replace(/^(i'?m|it'?s|my name is|call me)\s+/i, '').replace(/[^\p{L}\p{M}' -]/gu, '').trim();
  const word = n.split(/\s+/).slice(0, 2).join(' ') || 'Friend';
  return word.charAt(0).toUpperCase() + word.slice(1, 30);
}

/** "Ana +1 415 555 0123" → { name: "Ana", phone: "+14155550123" } */
export function parsePerson(line: string, defaultCc = '1'): { name: string; phone: string } | null {
  const m = line.match(/^(.*?)[\s:,-]*(\+?[\d][\d\s().-]{6,})$/);
  if (!m) return null;
  const name = cleanName(m[1]);
  if (!m[1].trim()) return null;
  const hasPlus = m[2].trim().startsWith('+');
  let digits = m[2].replace(/\D/g, '');
  if (!hasPlus) digits = defaultCc + digits.replace(/^0/, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return { name, phone: `+${digits}` };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Accepts "2026-12-24", "Dec 24", "24 December", "December 24th". Returns YYYY-MM-DD in the future, or null. */
export function parseDate(text: string, now: Date): string | null {
  const t = text.trim().toLowerCase();
  let y: number | undefined, mo: number | undefined, d: number | undefined;

  const iso = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else {
    const mi = MONTHS.findIndex((m) => new RegExp(`\\b${m}`).test(t));
    const day = t.match(/\b(\d{1,2})(st|nd|rd|th)?\b/);
    const year = t.match(/\b(20\d{2})\b/);
    if (mi < 0 || !day) return null;
    mo = mi + 1;
    d = Number(day[1]);
    y = year ? Number(year[1]) : now.getFullYear();
  }
  if (!y || !mo || !d || mo > 12 || d > 31) return null;

  const pad = (n: number) => String(n).padStart(2, '0');
  let candidate = `${y}-${pad(mo)}-${pad(d)}`;
  const today = localDate(now);
  if (candidate <= today && !iso && !/\b20\d{2}\b/.test(t)) candidate = `${y + 1}-${pad(mo)}-${pad(d)}`;
  const check = new Date(`${candidate}T12:00:00`);
  if (isNaN(check.getTime()) || check.getDate() !== d) return null;
  return candidate > today ? candidate : null;
}

export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysBetween(fromYmd: string, toYmd: string): number {
  const a = Date.UTC(+fromYmd.slice(0, 4), +fromYmd.slice(5, 7) - 1, +fromYmd.slice(8, 10));
  const b = Date.UTC(+toYmd.slice(0, 4), +toYmd.slice(5, 7) - 1, +toYmd.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function prettyDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00`);
  return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}

// Keep the plain splitter reachable for anyone reading the code.
export { splitList };
