// The web server. Linq sends every incoming text here as a webhook.
//
//   POST /webhook        ← Linq calls this (signature checked)
//   GET  /health         ← for Render's health check
//   GET  /cron/tick      ← optional outside timer (keeps a free Render server awake + runs reminders)
//   GET  /stats          ← traction counts for your submission (needs ?key=CRON_SECRET)
//   POST /mock/inbound   ← MOCK mode only: pretend someone texted us ({ "from": "+1555...", "text": "START" })

import express from 'express';
import { config, isMockMode } from './config';
import { openDb } from './db';
import { Bot } from './bot';
import { LinqMessenger } from './linq';
import { MockMessenger } from './mock';
import { verifyWebhook, parseInboundText } from './webhook';

const store = openDb(config.databasePath);
const mock = isMockMode();
const messenger = mock
  ? new MockMessenger((m) => console.log(`📤 to ${m.to}${m.effect ? ` [${m.effect.name}]` : ''}:\n${m.text}\n`))
  : new LinqMessenger();
const bot = new Bot(store, messenger);

const app = express();

app.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ho Ho Hotline — Secret Santa, entirely by text</title>
<style>
  body{margin:0;font-family:Georgia,serif;background:#fdf6ec;color:#22301f;text-align:center;padding:48px 20px}
  h1{font-size:52px;margin:8px 0;color:#b3271e}
  .sub{font-size:20px;max-width:560px;margin:12px auto;line-height:1.5}
  .number{display:inline-block;background:#1e5c3a;color:#fff;font-size:30px;font-weight:bold;
    padding:16px 28px;border-radius:999px;margin:24px 0;text-decoration:none}
  .steps{max-width:520px;margin:24px auto;text-align:left;font-size:18px;line-height:1.7}
  a{color:#b3271e}
</style></head><body>
<div style="font-size:64px">🎅</div>
<h1>Ho Ho Hotline</h1>
<p class="sub">Secret Santa, entirely by text. No app, no sign-up, for anyone.</p>
<a class="number" href="sms:+14152943367?&body=START">Text START to +1 (415) 294-3367</a>
<div class="steps">
  <p>1. The organizer texts <b>START</b> and answers a few questions.</p>
  <p>2. Friends reply <b>YES</b> and chat about their wish list.</p>
  <p>3. Names are drawn automatically. Nobody gets themselves, couples never match.</p>
  <p>4. Anonymous <b>HINT</b> and <b>ASK</b>, reminders until <b>BOUGHT</b>, then a confetti reveal.</p>
</div>
<p><a href="https://youtu.be/8lWHOJ8JId8">Watch the 90-second demo</a> ·
<a href="https://github.com/skymiller1509-blip/ho-ho-hotline">Code on GitHub</a></p>
<p>Built on Linq for Merry Shipmas.</p>
</body></html>`);
});

app.post('/sign-test', express.json(), async (req, res) => {
  const { pub, sec, mode } = req.body ?? {};
  if (!pub || !sec) return res.status(400).json({ error: 'missing keys' });
  const { createHmac, randomUUID, randomBytes } = await import('node:crypto');
  const call = async (method: string, path: string, body?: unknown) => {
    const nonce = randomBytes(16).toString('hex');
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', sec).update(`${nonce}:${ts}`).digest('hex');
    const r = await fetch(`https://api.qfex.com${path}`, {
      method,
      headers: {
        'x-qfex-public-key': pub, 'x-qfex-nonce': nonce, 'x-qfex-timestamp': ts,
        'x-qfex-hmac-signature': signature, 'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, text: await r.text() };
  };
  try {
    if (mode === 'run-all') {
      const lines: string[] = [];
      let own = '';
      for (const path of ['/user/account-balances', '/user/balances', '/user/account-equities', '/user/equities', '/user/withdrawable-balance']) {
        const r = await call('GET', path);
        lines.push(`GET ${path} HTTP ${r.status} ${r.text.slice(0, 300)}`);
        const m = r.text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
        if (r.status === 200 && m) { own = m[0]; break; }
      }
      if (!own) return res.type('text').send(lines.join('\n') + '\nNO OWN ID FOUND');
      lines.push(`OWN ID found (redacted in report): ${own.slice(0, 4)}...${own.slice(-4)}`);
      const c = await call('POST', `/user/transfer?src_account_id=${own}&dst_account_id=${own}`, { amount: 0 });
      lines.push(`TRANSFER CONTROL own->own amount 0\nHTTP ${c.status}\n${c.text}`);
      const id = randomUUID();
      const t = await call('POST', `/user/transfer?src_account_id=${id}&dst_account_id=${own}`, { amount: 0 });
      lines.push(`TRANSFER TEST random src ${id} -> own amount 0\nHTTP ${t.status}\n${t.text}`);
      return res.type('text').send(lines.join('\n'));
    }
    if (mode === 'subaccounts') {
      const r = await call('GET', '/user/subaccounts');
      return res.type('text').send(`SUBACCOUNTS\nHTTP ${r.status}\n${r.text}`);
    }
    const own = String(req.body.own ?? '');
    if (!own) return res.type('text').send('missing own account id');
    if (mode === 'transfer-control') {
      const r = await call('POST', `/user/transfer?src_account_id=${own}&dst_account_id=${own}`, { amount: 0 });
      return res.type('text').send(`TRANSFER CONTROL own->own amount 0\nHTTP ${r.status}\n${r.text}`);
    }
    if (mode === 'transfer-test') {
      const id = randomUUID();
      const r = await call('POST', `/user/transfer?src_account_id=${id}&dst_account_id=${own}`, { amount: 0 });
      return res.type('text').send(`TRANSFER TEST random src ${id} -> own amount 0\nHTTP ${r.status}\n${r.text}`);
    }
    return res.type('text').send('unknown mode');
  } catch (e) {
    return res.type('text').send(`ERROR: ${(e as Error).message}`);
  }
});

app.get('/sign', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QFEX transfer test</title>
<style>body{font-family:monospace;max-width:720px;margin:40px auto;padding:0 16px}
input{width:100%;padding:8px;margin:4px 0 12px}button{padding:10px 18px;margin:0 8px 8px 0}
pre{background:#111;color:#0f0;padding:16px;white-space:pre-wrap;word-break:break-all}</style></head><body>
<h2>QFEX transfer test, amount 0 only</h2>
<label>Public key</label><input id="pub">
<label>Secret key</label><input id="sec" type="password">
<label>Own account ID</label><input id="own">
<button data-mode="run-all">Run all (find own ID, control, one test)</button>
<button data-mode="subaccounts">0. List subaccounts</button>
<button data-mode="transfer-control">1. Control own to own</button>
<button data-mode="transfer-test">2. Test random source</button>
<pre id="out">ready</pre>
<script>
document.querySelectorAll('button').forEach(b=>b.onclick=async()=>{
  const out=document.getElementById('out'); out.textContent='sending...';
  const r=await fetch('/sign-test',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({pub:document.getElementById('pub').value.trim(),
      sec:document.getElementById('sec').value.trim(),
      own:document.getElementById('own').value.trim(),mode:b.dataset.mode})});
  out.textContent=await r.text();
});
</script></body></html>`);
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, mode: mock ? 'mock' : 'linq' });
});

// We need the RAW body to check the signature, so don't let express parse JSON here.
app.post('/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';

  if (!mock || config.linqWebhookSecret) {
    if (!verifyWebhook(config.linqWebhookSecret, raw, req.headers as Record<string, string>)) {
      console.warn('[webhook] bad or missing signature, ignored');
      return res.status(401).send('invalid signature');
    }
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).send('bad json');
  }

  // Answer Linq straight away (it waits max 10 seconds), then do the work.
  res.status(200).send('ok');

  if (event.event_id && !store.markEventSeen(event.event_id)) return; // duplicate delivery
  if (event.event_type === 'message.failed') {
    console.warn('[webhook] message failed:', event.data?.code, event.data?.reason);
    return;
  }

  const msg = parseInboundText(event);
  if (!msg || msg.isGroup) return; // we only run the game in 1:1 chats
  bot.handleText(msg.from, msg.text, msg.chatId).catch((err) => console.error('[bot] error:', err));
});

// Free hosting goes to sleep when idle, and a sleeping server can't send reminders.
// Point a free cron service (e.g. cron-job.org) at /cron/tick?key=YOUR_CRON_SECRET every 10 minutes.
app.get('/cron/tick', async (req, res) => {
  if (!config.cronSecret || req.query.key !== config.cronSecret) return res.status(401).send('bad key');
  await bot.tick().catch((e) => console.error('[tick]', e));
  res.json({ ok: true, at: new Date().toISOString() });
});

// Traction numbers for the submission (counts only, no names or numbers).
app.get('/stats', (req, res) => {
  if (!config.cronSecret || req.query.key !== config.cronSecret) return res.status(401).send('bad key');
  const one = (sql: string) => (store.db.prepare(sql).get() as { n: number }).n;
  res.json({
    groups_started: one('SELECT count(*) AS n FROM groups'),
    groups_with_invites_sent: one("SELECT count(*) AS n FROM groups WHERE status != 'setup'"),
    people_joined: one("SELECT count(*) AS n FROM members WHERE status IN ('joined','ready') OR giftee_id IS NOT NULL"),
    wish_lists_in: one('SELECT count(*) AS n FROM members WHERE wishlist IS NOT NULL'),
    groups_drawn: one("SELECT count(*) AS n FROM groups WHERE status IN ('drawn','revealed')"),
    groups_revealed: one("SELECT count(*) AS n FROM groups WHERE status = 'revealed'"),
    gifts_bought: one('SELECT count(*) AS n FROM members WHERE bought = 1'),
    unique_phones: one('SELECT count(*) AS n FROM phones'),
  });
});

// Handy for testing a deployed MOCK server with curl.
app.post('/mock/inbound', express.json(), async (req, res) => {
  if (!mock) return res.status(404).send('only in mock mode');
  const { from, text } = req.body ?? {};
  if (!from || !text) return res.status(400).json({ error: 'need from and text' });
  const before = (messenger as MockMessenger).sent.length;
  await bot.handleText(String(from), String(text));
  res.json({ replies: (messenger as MockMessenger).sent.slice(before) });
});

// Reminders + reveal run on a timer.
setInterval(() => bot.tick().catch((e) => console.error('[tick]', e)), config.tickMinutes * 60_000);

app.listen(config.port, () => {
  console.log(`🎅 Ho Ho Hotline listening on port ${config.port} (${mock ? 'MOCK mode, no real texts' : 'LIVE Linq mode'})`);
  if (!mock && !config.linqWebhookSecret) console.warn('⚠️  LINQ_WEBHOOK_SECRET is not set: every webhook will be rejected.');
});
