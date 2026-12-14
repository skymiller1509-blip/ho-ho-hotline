// Real messages through the Linq Partner API v3.
// Docs: https://docs.linqapp.com/channel/imessage/  (base URL https://api.linqapp.com/api/partner/v3)
//
// Endpoints we use:
//   POST   /v3/messages                 send 1:1 text; Linq picks the best line (no "from" needed)
//   POST   /v3/messages  (several "to") starts a group chat
//   PUT    /v3/chats/{chatId}           name the group chat
//   POST   /v3/chats/{chatId}/messages  send into a known chat (confetti effect goes here)
//   POST   /v3/chats/{chatId}/typing    typing indicator

import { config } from './config';
import type { Effect, Messenger } from './messenger';

type Part = { type: 'text'; value: string };

export class LinqError extends Error {
  constructor(public status: number, public code: number | undefined, message: string) {
    super(message);
  }
}

export class LinqMessenger implements Messenger {
  constructor(private apiKey = config.linqApiKey, private baseUrl = config.linqBaseUrl) {}

  private async call(method: string, path: string, body?: unknown, attempt = 1): Promise<any> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

    // 429 = rate limited (30 messages / 60s per sender-recipient pair). Wait and retry a few times.
    if (res.status === 429 && attempt <= 3) {
      const wait = Number(res.headers.get('retry-after') || 2 ** attempt);
      await new Promise((r) => setTimeout(r, wait * 1000));
      return this.call(method, path, body, attempt + 1);
    }
    if (res.status === 204) return null;

    const json: any = await res.json().catch(() => null);
    if (!res.ok) {
      const code = json?.error?.code;
      // 2024 = recipient opted out. Never retry that.
      throw new LinqError(res.status, code, json?.error?.message || `Linq ${method} ${path} failed (${res.status})`);
    }
    return json;
  }

  private message(text: string, effect?: Effect) {
    const parts: Part[] = [{ type: 'text', value: text }];
    return effect ? { parts, effect } : { parts };
  }

  async sendText(to: string, text: string, opts: { effect?: Effect; overrideOptOut?: boolean } = {}) {
    const body: any = { to: [to], message: this.message(text, opts.effect) };
    if (opts.overrideOptOut) body.override_optout = true; // only for the single "you're unsubscribed" note
    const res = await this.call('POST', '/messages', body);
    return (res?.chat_id as string) ?? null;
  }

  async createGroupChat(to: string[], firstText: string, displayName?: string) {
    // First message of a new chat: plain text only (no links, no effects).
    const res = await this.call('POST', '/messages', { to, message: this.message(firstText) });
    const chatId: string | null = res?.chat_id ?? null;
    if (chatId && displayName) {
      await this.call('PUT', `/chats/${chatId}`, { display_name: displayName }).catch(() => undefined);
    }
    return chatId;
  }

  async sendToChat(chatId: string, text: string, opts: { effect?: Effect } = {}) {
    await this.call('POST', `/chats/${chatId}/messages`, { message: this.message(text, opts.effect) });
  }

  async startTyping(chatId: string) {
    await this.call('POST', `/chats/${chatId}/typing`).catch(() => undefined);
  }
}
