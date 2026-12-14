// The bot never talks to Linq directly. It talks to a "Messenger".
// There are two: LinqMessenger (real texts) and MockMessenger (prints to the terminal).

export type Effect = { type: 'screen' | 'bubble'; name: string };

export interface Messenger {
  /** Send a 1:1 text to a phone number. Returns the Linq chat id if known. */
  sendText(to: string, text: string, opts?: { effect?: Effect; overrideOptOut?: boolean }): Promise<string | null>;
  /** Start a group chat with several numbers. Returns the new chat id. */
  createGroupChat(to: string[], firstText: string, displayName?: string): Promise<string | null>;
  /** Send into an existing chat (used for the confetti message in the reveal group). */
  sendToChat(chatId: string, text: string, opts?: { effect?: Effect }): Promise<void>;
  /** Show "..." typing bubbles while we think (iMessage only). Safe to ignore failures. */
  startTyping(chatId: string): Promise<void>;
}
