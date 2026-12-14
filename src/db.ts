// SQLite storage. One file, four tables. Kept deliberately simple.
//
//   groups      one Secret Santa exchange (name, budget, date, status)
//   members     a person in a group, with their wish list and who they give to
//   exclusions  pairs who must not draw each other (e.g. couples)
//   phones      one row per phone number: where they are in the chat + opt-out
//   seen_events webhook event ids we already handled (Linq may send duplicates)

import Database from 'better-sqlite3';

export type GroupStatus = 'setup' | 'inviting' | 'drawn' | 'revealed';
export type MemberStatus = 'invited' | 'joined' | 'ready' | 'declined' | 'opted_out';

export interface Group {
  id: number;
  name: string | null;
  budget: string | null;
  exchange_date: string | null; // YYYY-MM-DD
  organizer_phone: string;
  status: GroupStatus;
  want_group_chat: number; // 0/1
  reveal_chat_id: string | null;
  created_at: string;
}

export interface Member {
  id: number;
  group_id: number;
  phone: string;
  name: string;
  status: MemberStatus;
  wishlist: string | null; // JSON array of strings
  nogo: string | null;
  giftee_id: number | null;
  bought: number;
  nudged_3: number;
  nudged_1: number;
}

export interface PhoneRow {
  phone: string;
  step: string; // where this person is in the conversation (see bot.ts)
  group_id: number | null; // the group this person is currently talking about
  chat_id: string | null; // last Linq chat id we saw for them (used for typing indicators)
  opted_out: number;
}

export function openDb(path: string) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT, budget TEXT, exchange_date TEXT,
      organizer_phone TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'setup',
      want_group_chat INTEGER NOT NULL DEFAULT 0,
      reveal_chat_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES groups(id),
      phone TEXT NOT NULL, name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'invited',
      wishlist TEXT, nogo TEXT,
      giftee_id INTEGER REFERENCES members(id),
      bought INTEGER NOT NULL DEFAULT 0,
      nudged_3 INTEGER NOT NULL DEFAULT 0,
      nudged_1 INTEGER NOT NULL DEFAULT 0,
      UNIQUE(group_id, phone)
    );
    CREATE TABLE IF NOT EXISTS exclusions (
      group_id INTEGER NOT NULL REFERENCES groups(id),
      member_a INTEGER NOT NULL REFERENCES members(id),
      member_b INTEGER NOT NULL REFERENCES members(id)
    );
    CREATE TABLE IF NOT EXISTS phones (
      phone TEXT PRIMARY KEY,
      step TEXT NOT NULL DEFAULT 'idle',
      group_id INTEGER,
      chat_id TEXT,
      opted_out INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS seen_events (
      event_id TEXT PRIMARY KEY,
      seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return new Store(db);
}

/** Tiny helper layer so the bot code reads like plain English. */
export class Store {
  constructor(public db: Database.Database) {}

  // ---- phones ----
  phone(phone: string): PhoneRow {
    const row = this.db.prepare('SELECT * FROM phones WHERE phone = ?').get(phone) as PhoneRow | undefined;
    if (row) return row;
    this.db.prepare('INSERT INTO phones (phone) VALUES (?)').run(phone);
    return this.phone(phone);
  }
  setStep(phone: string, step: string, groupId?: number | null) {
    this.phone(phone);
    if (groupId === undefined) this.db.prepare('UPDATE phones SET step = ? WHERE phone = ?').run(step, phone);
    else this.db.prepare('UPDATE phones SET step = ?, group_id = ? WHERE phone = ?').run(step, groupId, phone);
  }
  setChatId(phone: string, chatId: string) {
    this.phone(phone);
    this.db.prepare('UPDATE phones SET chat_id = ? WHERE phone = ?').run(chatId, phone);
  }
  setOptedOut(phone: string, value: boolean) {
    this.phone(phone);
    this.db.prepare('UPDATE phones SET opted_out = ? WHERE phone = ?').run(value ? 1 : 0, phone);
  }

  // ---- groups ----
  createGroup(organizerPhone: string): Group {
    const info = this.db.prepare('INSERT INTO groups (organizer_phone) VALUES (?)').run(organizerPhone);
    return this.group(Number(info.lastInsertRowid))!;
  }
  group(id: number | null | undefined): Group | undefined {
    if (id == null) return undefined;
    return this.db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as Group | undefined;
  }
  updateGroup(id: number, fields: Partial<Group>) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const sql = `UPDATE groups SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`;
    this.db.prepare(sql).run({ ...fields, id });
  }
  activeGroups(): Group[] {
    return this.db.prepare("SELECT * FROM groups WHERE status IN ('drawn')").all() as Group[];
  }

  // ---- members ----
  addMember(groupId: number, phone: string, name: string, status: MemberStatus = 'invited'): Member {
    this.db
      .prepare('INSERT OR IGNORE INTO members (group_id, phone, name, status) VALUES (?, ?, ?, ?)')
      .run(groupId, phone, name, status);
    return this.memberByPhone(groupId, phone)!;
  }
  member(id: number | null | undefined): Member | undefined {
    if (id == null) return undefined;
    return this.db.prepare('SELECT * FROM members WHERE id = ?').get(id) as Member | undefined;
  }
  memberByPhone(groupId: number, phone: string): Member | undefined {
    return this.db.prepare('SELECT * FROM members WHERE group_id = ? AND phone = ?').get(groupId, phone) as Member | undefined;
  }
  members(groupId: number): Member[] {
    return this.db.prepare('SELECT * FROM members WHERE group_id = ? ORDER BY id').all(groupId) as Member[];
  }
  /** Members still taking part (not declined, not opted out). */
  activeMembers(groupId: number): Member[] {
    return this.members(groupId).filter((m) => m.status !== 'declined' && m.status !== 'opted_out');
  }
  membershipsForPhone(phone: string): Member[] {
    return this.db.prepare('SELECT * FROM members WHERE phone = ? ORDER BY id DESC').all(phone) as Member[];
  }
  updateMember(id: number, fields: Partial<Member>) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    const sql = `UPDATE members SET ${keys.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`;
    this.db.prepare(sql).run({ ...fields, id });
  }
  /** The member who gives a gift TO this member (their Secret Santa). */
  santaOf(memberId: number): Member | undefined {
    return this.db.prepare('SELECT * FROM members WHERE giftee_id = ?').get(memberId) as Member | undefined;
  }

  // ---- exclusions ----
  addExclusion(groupId: number, a: number, b: number) {
    this.db.prepare('INSERT INTO exclusions (group_id, member_a, member_b) VALUES (?, ?, ?)').run(groupId, a, b);
  }
  exclusions(groupId: number): [number, number][] {
    const rows = this.db.prepare('SELECT member_a, member_b FROM exclusions WHERE group_id = ?').all(groupId) as {
      member_a: number;
      member_b: number;
    }[];
    return rows.map((r) => [r.member_a, r.member_b]);
  }

  // ---- webhook de-duplication ----
  /** Returns true the first time we see an event id, false for repeats. */
  markEventSeen(eventId: string): boolean {
    const info = this.db.prepare('INSERT OR IGNORE INTO seen_events (event_id) VALUES (?)').run(eventId);
    return info.changes === 1;
  }
}
