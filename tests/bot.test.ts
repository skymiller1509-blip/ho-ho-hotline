// End-to-end tests of the conversation logic, using the mock messenger (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db';
import { Bot, parseDate, parsePerson, daysBetween } from '../src/bot';
import { MockMessenger } from '../src/mock';
import { seededRandom } from '../src/draw';
import { verifyWebhook, signWebhook, parseInboundText } from '../src/webhook';
import { splitList } from '../src/llm';

delete process.env.OPENAI_API_KEY; // keep tests offline

const P = { org: '+15550200001', a: '+15550200002', b: '+15550200003', c: '+15550200004' };

function setup() {
  let now = new Date('2026-12-14T12:00:00');
  const store = openDb(':memory:');
  const mock = new MockMessenger();
  const bot = new Bot(store, mock, { now: () => now, random: seededRandom(5) });
  return { store, mock, bot, setNow: (d: Date) => (now = d) };
}

async function createGroup(bot: Bot, exclusions = 'NONE') {
  for (const t of ['START', 'Test Group', 'Olu', '$20', '2026-12-20', 'NO', `Ann ${P.a}\nBea ${P.b}\nCal ${P.c}`, 'DONE', exclusions]) {
    await bot.handleText(P.org, t);
  }
  if (exclusions !== 'NONE') await bot.handleText(P.org, 'DONE');
}

async function everyoneJoins(bot: Bot) {
  await bot.handleText(P.org, 'books');
  await bot.handleText(P.org, 'NONE');
  for (const p of [P.a, P.b, P.c]) {
    await bot.handleText(p, 'YES');
    await bot.handleText(p, 'socks, tea');
    await bot.handleText(p, 'NONE');
  }
}

test('full flow: setup → invites → auto draw → everyone gets a valid match', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  assert.ok(mock.to(P.a).some((m) => m.text.includes('Olu invited you')));
  await everyoneJoins(bot);

  const members = store.members(1);
  assert.equal(store.group(1)!.status, 'drawn');
  assert.equal(new Set(members.map((m) => m.giftee_id)).size, 4);
  for (const m of members) {
    assert.notEqual(m.giftee_id, m.id);
    const matchMsg = mock.to(m.phone).find((x) => x.text.includes("You're the Secret Santa for"));
    assert.ok(matchMsg, `${m.name} got no match text`);
    assert.equal(matchMsg!.effect?.name, 'invisible');
  }
});

test('organizer STATUS never reveals who has whom', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  await everyoneJoins(bot);
  mock.clear();
  await bot.handleText(P.org, 'STATUS');
  const status = mock.to(P.org).at(-1)!.text;
  // The organizer's own match name may appear, but no "X → Y" pairs and no giftee wording.
  assert.ok(!status.includes('→'));
  assert.ok(!/secret santa for/i.test(status));
  for (const m of store.members(1)) assert.ok(status.includes(m.name));
});

test('exclusions are honoured in the real flow', async () => {
  const { bot, store } = setup();
  await createGroup(bot, 'Ann & Bea');
  await everyoneJoins(bot);
  const ann = store.memberByPhone(1, P.a)!;
  const bea = store.memberByPhone(1, P.b)!;
  assert.notEqual(ann.giftee_id, bea.id);
  assert.notEqual(bea.giftee_id, ann.id);
});

test('HINT / ASK / ANSWER are relayed anonymously', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  await everyoneJoins(bot);
  const org = store.memberByPhone(1, P.org)!;
  const giftee = store.member(org.giftee_id)!;
  mock.clear();

  await bot.handleText(P.org, 'HINT it is soft');
  const hint = mock.to(giftee.phone).at(-1)!.text;
  assert.match(hint, /hint from your Secret Santa: "it is soft"/);
  assert.ok(!hint.includes('Olu'), 'hint must not reveal the sender');

  await bot.handleText(P.org, 'ASK favourite colour?');
  assert.match(mock.to(giftee.phone).at(-1)!.text, /favourite colour\?/);

  await bot.handleText(giftee.phone, 'ANSWER green');
  assert.match(mock.to(P.org).at(-2)!.text + mock.to(P.org).at(-1)!.text, /answered: "green"/);
});

test('DRAW early leaves out people who never replied', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  await bot.handleText(P.org, 'books');
  await bot.handleText(P.org, 'NONE');
  await bot.handleText(P.a, 'YES');
  await bot.handleText(P.b, 'YES');
  // Cal never answers.
  await bot.handleText(P.a, 'DRAW');
  assert.match(mock.to(P.a).at(-1)!.text, /Only the organizer/);
  await bot.handleText(P.org, 'DRAW');
  assert.equal(store.group(1)!.status, 'drawn');
  assert.equal(store.memberByPhone(1, P.c)!.status, 'declined');
  assert.equal(store.memberByPhone(1, P.c)!.giftee_id, null);
});

test('STOP opts out, sends exactly one courtesy text, and blocks later texts', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  mock.clear();
  await bot.handleText(P.c, 'STOP');
  assert.equal(store.phone(P.c).opted_out, 1);
  assert.equal(store.memberByPhone(1, P.c)!.status, 'opted_out');
  assert.equal(mock.to(P.c).length, 1);
  assert.match(mock.to(P.c)[0].text, /unsubscribed/);
  assert.ok(mock.to(P.org).some((m) => m.text.includes('Cal opted out')));

  // The rest of the group can still finish and draw without Cal.
  await bot.handleText(P.org, 'books');
  await bot.handleText(P.org, 'NONE');
  for (const p of [P.a, P.b]) {
    await bot.handleText(p, 'YES');
    await bot.handleText(p, 'socks');
    await bot.handleText(p, 'NONE');
  }
  assert.equal(store.group(1)!.status, 'drawn');
  assert.equal(mock.to(P.c).length, 1, 'no texts to an opted-out person');
});

test('reminders 3 days and 1 day before, then reveal with group chat + confetti', async () => {
  const { bot, mock, store, setNow } = setup();
  for (const t of ['START', 'G', 'Olu', '$20', '2026-12-20', 'YES', `Ann ${P.a}\nBea ${P.b}\nCal ${P.c}`, 'DONE', 'NONE']) {
    await bot.handleText(P.org, t);
  }
  await everyoneJoins(bot);
  await bot.handleText(P.a, 'BOUGHT');
  mock.clear();

  setNow(new Date('2026-12-17T10:00:00'));
  await bot.tick();
  await bot.tick(); // running twice must not double-send
  assert.equal(mock.sent.filter((m) => m.text.includes('3 days until')).length, 3);
  assert.equal(mock.to(P.a).length, 0, 'Ann already bought, no nudge');

  setNow(new Date('2026-12-19T10:00:00'));
  await bot.tick();
  assert.equal(mock.sent.filter((m) => m.text.includes('tomorrow')).length, 3);

  setNow(new Date('2026-12-20T07:00:00')); // too early for the reveal
  await bot.tick();
  assert.equal(mock.groups.size, 0);

  setNow(new Date('2026-12-20T10:00:00'));
  await bot.tick();
  await bot.tick();
  assert.equal(mock.groups.size, 1, 'exactly one reveal group chat');
  assert.ok(mock.sent.some((m) => m.effect?.name === 'confetti' && m.text.includes('BIG REVEAL')));
  assert.ok(mock.sent.some((m) => m.text.includes('text START to')));
  assert.equal(store.group(1)!.status, 'revealed');
});

test('reveal without a group chat texts each person who their Santa was', async () => {
  const { bot, mock, setNow } = setup();
  await createGroup(bot); // answered NO to the group chat
  await everyoneJoins(bot);
  mock.clear();
  setNow(new Date('2026-12-20T10:00:00'));
  await bot.tick();
  assert.equal(mock.groups.size, 0);
  assert.equal(mock.sent.filter((m) => m.text.includes('Your Secret Santa was')).length, 4);
});

test('NO to an invite tells the organizer', async () => {
  const { bot, mock, store } = setup();
  await createGroup(bot);
  await bot.handleText(P.b, 'NO');
  assert.equal(store.memberByPhone(1, P.b)!.status, 'declined');
  assert.ok(mock.to(P.org).some((m) => m.text.includes('Bea decided to skip')));
});

test('helpers: dates, phone numbers, list splitting', () => {
  const now = new Date('2026-12-14T12:00:00');
  assert.equal(parseDate('Dec 24', now), '2026-12-24');
  assert.equal(parseDate('24th December', now), '2026-12-24');
  assert.equal(parseDate('2026-12-31', now), '2026-12-31');
  assert.equal(parseDate('Jan 3', now), '2027-01-03');
  assert.equal(parseDate('2026-12-01', now), null); // in the past
  assert.equal(parseDate('whenever', now), null);
  assert.equal(parseDate('Feb 30', now), null);

  assert.deepEqual(parsePerson('Ana +1 (415) 555-0123'), { name: 'Ana', phone: '+14155550123' });
  assert.deepEqual(parsePerson('ben +44 7700 900123'), { name: 'Ben', phone: '+447700900123' });
  assert.deepEqual(parsePerson('Cara 415 555 0199'), { name: 'Cara', phone: '+14155550199' });
  assert.equal(parsePerson('just a name'), null);

  assert.equal(daysBetween('2026-12-17', '2026-12-20'), 3);
  assert.deepEqual(splitList('socks, a book and tea\n- candles'), ['socks', 'a book', 'tea', 'candles']);
});

test('webhook signature: valid passes, tampered / old / wrong secret fail', () => {
  const secret = 'whsec_' + Buffer.from('super-secret-key-for-tests-12345').toString('base64');
  const body = JSON.stringify({ event_type: 'message.received', event_id: 'e1' });
  const ts = 1_800_000_000;
  const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': String(ts), 'webhook-signature': signWebhook(secret, 'msg_1', ts, body) };

  assert.equal(verifyWebhook(secret, body, headers, ts + 10), true);
  assert.equal(verifyWebhook(secret, body + ' ', headers, ts + 10), false); // body changed
  assert.equal(verifyWebhook(secret, body, headers, ts + 6 * 60), false); // older than 5 minutes
  assert.equal(verifyWebhook('whsec_' + Buffer.from('other').toString('base64'), body, headers, ts), false);
  assert.equal(verifyWebhook(secret, body, { ...headers, 'webhook-signature': 'v1,abc v1,' + headers['webhook-signature'].slice(3) }, ts), true); // multiple sigs
});

test('parses a message.received event (2026-02-03 format)', () => {
  const event = {
    api_version: 'v3',
    webhook_version: '2026-02-03',
    event_type: 'message.received',
    event_id: 'evt-1',
    data: {
      chat: { id: 'chat-1', is_group: false },
      direction: 'inbound',
      sender_handle: { handle: '+12025559876', is_me: false },
      parts: [{ type: 'text', value: 'START' }],
    },
  };
  assert.deepEqual(parseInboundText(event), { eventId: 'evt-1', chatId: 'chat-1', isGroup: false, from: '+12025559876', text: 'START' });
  assert.equal(parseInboundText({ ...event, event_type: 'message.sent' }), null);
  assert.equal(parseInboundText({ ...event, data: { ...event.data, direction: 'outbound' } }), null);
});
