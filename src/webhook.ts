// Checking that a webhook really came from Linq, and pulling out the text message.
//
// Linq signs every webhook using the "Standard Webhooks" scheme:
//   signed content = "{webhook-id}.{webhook-timestamp}.{raw body}"
//   key            = base64-decode(secret without the "whsec_" prefix)
//   signature      = base64(HMAC-SHA256(key, signed content)), sent as "v1,<signature>"
// We also reject anything older than 5 minutes so an old request can't be replayed.

import crypto from 'node:crypto';

export function verifyWebhook(
  secret: string,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const id = header(headers, 'webhook-id');
  const timestamp = header(headers, 'webhook-timestamp');
  const signature = header(headers, 'webhook-signature');
  if (!secret || !id || !timestamp || !signature) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 5 * 60) return false;

  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();

  // The header can hold several space-separated signatures (during key rotation).
  return signature.split(' ').some((sig) => {
    if (!sig.startsWith('v1,')) return false;
    const given = Buffer.from(sig.slice(3), 'base64');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

/** Build a valid signature. Used by tests and by the local "fake webhook" helper. */
export function signWebhook(secret: string, id: string, timestamp: number, rawBody: string): string {
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  return 'v1,' + crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
}

function header(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const v = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

export interface InboundText {
  eventId: string;
  chatId: string;
  isGroup: boolean;
  from: string;
  text: string;
}

/**
 * Reads a "message.received" event in the 2026-02-03 payload format
 * (subscribe with ?version=2026-02-03 on your webhook URL).
 * Returns null for anything that is not an inbound text from a person.
 */
export function parseInboundText(event: any): InboundText | null {
  if (event?.event_type !== 'message.received') return null;
  const d = event.data;
  if (!d || d.direction !== 'inbound' || d.sender_handle?.is_me) return null;

  const text = (d.parts ?? [])
    .filter((p: any) => p?.type === 'text' && typeof p.value === 'string')
    .map((p: any) => p.value)
    .join('\n')
    .trim();
  if (!text) return null;

  return {
    eventId: event.event_id,
    chatId: d.chat?.id,
    isGroup: Boolean(d.chat?.is_group),
    from: d.sender_handle?.handle,
    text,
  };
}
