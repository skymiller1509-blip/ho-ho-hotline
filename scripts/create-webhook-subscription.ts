// Run this ONCE, yourself, after your server is live on the internet:
//
//   LINQ_API_KEY=... PUBLIC_URL=https://ho-ho-hotline.onrender.com npm run subscribe
//
// It tells Linq to send incoming texts to your server, and prints the signing secret.
// Copy that secret into LINQ_WEBHOOK_SECRET on Render. Linq only shows it once!
// (This talks to the real Linq API.)

const apiKey = process.env.LINQ_API_KEY;
const publicUrl = process.env.PUBLIC_URL?.replace(/\/$/, '');
const base = process.env.LINQ_BASE_URL || 'https://api.linqapp.com/api/partner/v3';

async function main() {
  if (!apiKey || !publicUrl) {
    console.error('Set LINQ_API_KEY and PUBLIC_URL first.');
    process.exit(1);
  }
  const res = await fetch(`${base}/webhook-subscriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // Pin the payload format we parse (MessageEventV2)
      target_url: `${publicUrl}/webhook?version=2026-02-03`,
      subscribed_events: ['message.received', 'message.failed'],
    }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Linq said no:', res.status, JSON.stringify(json, null, 2));
    process.exit(1);
  }
  console.log('✅ Webhook subscription created:', json.id ?? '(see below)');
  console.log('\n🔑 Signing secret (put this in LINQ_WEBHOOK_SECRET):\n');
  console.log(json.signing_secret ?? JSON.stringify(json, null, 2));
}

main();
