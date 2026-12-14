// MOCK mode: no Linq key, no real texts. Every "sent" message is stored in a list
// and (optionally) printed, so you can demo the whole flow in a terminal.

import type { Effect, Messenger } from './messenger';

export interface SentMessage {
  to: string; // phone number, or "group:<chatId>"
  text: string;
  effect?: Effect;
}

export class MockMessenger implements Messenger {
  sent: SentMessage[] = [];
  private nextChat = 1;
  groups = new Map<string, string[]>();

  constructor(private print: (m: SentMessage) => void = () => {}) {}

  async sendText(to: string, text: string, opts: { effect?: Effect } = {}) {
    const m = { to, text, effect: opts.effect };
    this.sent.push(m);
    this.print(m);
    return `mock-chat-${to}`;
  }

  async createGroupChat(to: string[], firstText: string, displayName?: string) {
    const chatId = `mock-group-${this.nextChat++}`;
    this.groups.set(chatId, to);
    const m = { to: `group:${chatId}${displayName ? ` "${displayName}"` : ''}`, text: firstText };
    this.sent.push(m);
    this.print(m);
    return chatId;
  }

  async sendToChat(chatId: string, text: string, opts: { effect?: Effect } = {}) {
    const m = { to: `group:${chatId}`, text, effect: opts.effect };
    this.sent.push(m);
    this.print(m);
  }

  async startTyping() {}

  /** Messages sent to one phone, newest last. Handy in tests. */
  to(phone: string) {
    return this.sent.filter((m) => m.to === phone);
  }
  clear() {
    this.sent = [];
  }
}
