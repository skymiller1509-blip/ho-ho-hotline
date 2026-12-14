// Terminal simulator. No Linq, no internet, no real phones.
//
//   npm run demo   → plays a full Secret Santa for 6 fake friends, start to reveal (about 10 seconds)
//   npm run sim    → you type the texts yourself, e.g.  maya: START
//
// In the interactive mode:
//   <name>: <text>     send a text as that person (maya, leo, priya, sam, jonas, aiko) or as any +number
//   /advance <days>    move the clock forward and run reminders/reveal
//   /tick              run reminders/reveal now
//   /time              show the simulated date
//   /people            show the fake phone book
//   /quit              exit

import readline from 'node:readline';
import { openDb } from './db';
import { Bot } from './bot';
import { MockMessenger, type SentMessage } from './mock';
import { seededRandom } from './draw';

const PEOPLE: Record<string, string> = {
  maya: '+15550100001',
  leo: '+15550100002',
  priya: '+15550100003',
  sam: '+15550100004',
  jonas: '+15550100005',
  aiko: '+15550100006',
};
const nameOf = (phone: string) => {
  const hit = Object.entries(PEOPLE).find(([, p]) => p === phone);
  return hit ? hit[0][0].toUpperCase() + hit[0].slice(1) : phone;
};

const color = { dim: '\x1b[2m', green: '\x1b[32m', cyan: '\x1b[36m', yellow: '\x1b[33m', red: '\x1b[31m', bold: '\x1b[1m', reset: '\x1b[0m' };

function printSent(m: SentMessage) {
  const who = m.to.startsWith('group:') ? `👥 ${m.to.slice(6)}` : nameOf(m.to);
  const fx = m.effect ? ` ${color.yellow}[${m.effect.type} effect: ${m.effect.name}]${color.reset}` : '';
  const body = m.text.split('\n').map((l) => `    ${l}`).join('\n');
  console.log(`${color.green}🎅 Hotline → ${who}${color.reset}${fx}\n${body}\n`);
}

// A fake clock we can move forward. Starts Monday 14 Dec 2026, noon.
let clock = new Date('2026-12-14T12:00:00');

const store = openDb(':memory:');
const messenger = new MockMessenger(printSent);
const bot = new Bot(store, messenger, { now: () => clock, random: seededRandom(42), defaultCountryCode: '1' });

async function text(who: string, body: string) {
  const phone = PEOPLE[who.toLowerCase()] ?? who;
  console.log(`${color.cyan}📱 ${nameOf(phone)} → Hotline:${color.reset} ${body.replace(/\n/g, ' ⏎ ')}`);
  await bot.handleText(phone, body);
}

async function advance(days: number, hour = 10) {
  clock = new Date(clock.getTime() + days * 86_400_000);
  clock.setHours(hour, 0, 0, 0);
  console.log(`${color.bold}\n⏩ ${clock.toDateString()} ${hour}:00 — running reminders/reveal${color.reset}\n`);
  await bot.tick();
}

const scene = (title: string) => console.log(`${color.bold}${color.yellow}\n━━━ ${title} ━━━${color.reset}\n`);

async function demo() {
  scene('1. Maya sets up the group by text');
  await text('maya', 'START');
  await text('maya', 'Book Club Elves');
  await text('maya', 'Maya');
  await text('maya', '$30');
  await text('maya', 'Dec 20');
  await text('maya', 'YES');
  await text('maya', `Leo ${PEOPLE.leo}\nPriya ${PEOPLE.priya}\nSam ${PEOPLE.sam}\nJonas ${PEOPLE.jonas}\nAiko ${PEOPLE.aiko}`);
  await text('maya', 'DONE');
  await text('maya', 'Leo & Priya');
  await text('maya', 'DONE');

  scene('2. Friends say YES and share wish lists');
  await text('maya', 'fuzzy socks, a new mystery novel and fancy hot chocolate');
  await text('maya', 'no scented candles please');
  const wishes: [string, string, string][] = [
    ['leo', 'a bike bell, dark chocolate, and any board game', 'NONE'],
    ['priya', 'plant pot\nwatercolour paints\nearl grey tea', 'nothing with nuts (allergy)'],
    ['sam', 'vinyl record (jazz) & a cosy beanie', 'NONE'],
    ['jonas', 'honestly anything coffee related, maybe a nice mug', 'no mugs with jokes on them lol'],
    ['aiko', 'stickers, washi tape, a sketchbook', 'NONE'],
  ];
  for (const [who, wish, nogo] of wishes) {
    await text(who, 'YES');
    await text(who, wish);
    if (who === 'jonas') await text('maya', 'STATUS'); // organizer peeks mid-way
    await text(who, nogo); // the last one triggers the automatic draw
  }

  scene('3. Anonymous hints and questions');
  const leo = store.memberByPhone(1, PEOPLE.leo)!;
  const leoGiftee = store.member(leo.giftee_id)!;
  await text('leo', 'HINT Your gift will make your mornings better ☕');
  await text('leo', 'ASK Do you like your coffee strong or mild?');
  await text(leoGiftee.phone, 'ANSWER strong! the stronger the better');

  scene('4. Some people buy their gifts');
  await text('priya', 'BOUGHT');
  await text('sam', 'BOUGHT');
  await text('maya', 'STATUS');

  scene('5. Reminders (3 days and 1 day before swap day)');
  await advance(3); // Thu 17 Dec → 3 days to go
  await text('jonas', 'BOUGHT');
  await advance(2); // Sat 19 Dec → tomorrow
  await text('aiko', 'BOUGHT');

  scene('6. Swap day: the big reveal');
  await advance(1); // Sun 20 Dec, 10:00

  // ---- self-check so we know the demo really worked ----
  const members = store.members(1);
  const checks: [string, boolean][] = [
    ['6 people in the group', members.length === 6],
    ['everyone has a match', members.every((m) => m.giftee_id)],
    ['nobody drew themselves', members.every((m) => m.giftee_id !== m.id)],
    ['Leo and Priya did not draw each other', (() => {
      const l = members.find((m) => m.name === 'Leo')!;
      const p = members.find((m) => m.name === 'Priya')!;
      return l.giftee_id !== p.id && p.giftee_id !== l.id;
    })()],
    ['every gift has exactly one giver', new Set(members.map((m) => m.giftee_id)).size === 6],
    ['match texts used invisible ink', messenger.sent.filter((m) => m.effect?.name === 'invisible').length === 6],
    ['3-day reminders went out', messenger.sent.some((m) => m.text.includes('3 days until'))],
    ['1-day reminders went out', messenger.sent.some((m) => m.text.includes('swap is tomorrow'))],
    ['reveal group chat created', messenger.groups.size === 1],
    ['confetti in the reveal', messenger.sent.some((m) => m.effect?.name === 'confetti' && m.text.includes('BIG REVEAL'))],
    ['referral line sent', messenger.sent.some((m) => m.text.includes('text START to'))],
    ['STATUS never showed matches', messenger.to(PEOPLE.maya).filter((m) => m.text.includes('joined')).every((m) => !m.text.includes('→'))],
    ['group marked revealed', store.group(1)!.status === 'revealed'],
  ];
  scene('Demo self-check');
  for (const [label, ok] of checks) console.log(`${ok ? `${color.green}✅` : `${color.red}❌`} ${label}${color.reset}`);
  console.log(`\n${messenger.sent.length} texts sent in total.`);
  if (checks.some(([, ok]) => !ok)) process.exit(1);
}

async function interactive() {
  console.log(`${color.bold}🎅 Ho Ho Hotline simulator${color.reset} — type "maya: START" to begin. /people, /advance <days>, /tick, /time, /quit\n`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  rl.prompt();
  for await (const line of rl) {
    const l = line.trim();
    try {
      if (l === '/quit') break;
      else if (l === '/people') console.log(Object.entries(PEOPLE).map(([n, p]) => `  ${n}: ${p}`).join('\n'));
      else if (l === '/time') console.log(clock.toString());
      else if (l === '/tick') await bot.tick();
      else if (l.startsWith('/advance')) await advance(Number(l.split(/\s+/)[1] || 1));
      else if (l.includes(':')) {
        const i = l.indexOf(':');
        await text(l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/\\n/g, '\n'));
      } else if (l) console.log('Type it as  name: message   (use \\n for a new line)');
    } catch (e) {
      console.error(e);
    }
    rl.prompt();
  }
  rl.close();
}

(process.argv[2] === 'demo' ? demo() : interactive()).catch((e) => {
  console.error(e);
  process.exit(1);
});
