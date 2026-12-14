// The Secret Santa draw. Pure logic: no database, no network, easy to test.
//
// Rules:
//   1. Everyone gives exactly one gift and gets exactly one gift.
//   2. Nobody draws themselves.
//   3. Excluded pairs (like couples) never draw each other, in either direction.
//   4. If possible, avoid "mutual" pairs (A gives to B and B gives to A) so it
//      feels less like a swap. If that is impossible we allow it.
//
// We shuffle, then fill in matches one by one, backing up when we get stuck
// (this is called "backtracking"). For groups of a few dozen people this is instant.

export type Pair = [string, string];

export interface DrawOptions {
  exclusions?: Pair[];
  avoidMutual?: boolean; // default true
  random?: () => number; // pass a seeded random for repeatable results (tests)
}

/** Returns a map giver -> receiver, or null if no valid draw exists. */
export function drawNames(people: string[], opts: DrawOptions = {}): Map<string, string> | null {
  const unique = [...new Set(people)];
  if (unique.length < 3) return null; // a Secret Santa needs at least 3 people

  const rand = opts.random ?? Math.random;
  const blocked = new Set<string>();
  for (const [a, b] of opts.exclusions ?? []) {
    blocked.add(`${a}|${b}`);
    blocked.add(`${b}|${a}`);
  }

  const tryDraw = (avoidMutual: boolean) => {
    const givers = shuffle(unique, rand);
    const result = new Map<string, string>();
    const taken = new Set<string>();

    const allowed = (giver: string, receiver: string) =>
      giver !== receiver &&
      !taken.has(receiver) &&
      !blocked.has(`${giver}|${receiver}`) &&
      !(avoidMutual && result.get(receiver) === giver);

    const step = (i: number): boolean => {
      if (i === givers.length) return true;
      const giver = givers[i];
      for (const receiver of shuffle(unique, rand)) {
        if (!allowed(giver, receiver)) continue;
        result.set(giver, receiver);
        taken.add(receiver);
        if (step(i + 1)) return true;
        result.delete(giver);
        taken.delete(receiver);
      }
      return false;
    };

    return step(0) ? result : null;
  };

  const avoid = opts.avoidMutual ?? true;
  return (avoid ? tryDraw(true) : null) ?? tryDraw(false);
}

/** Checks a draw against all the rules. Used by tests and as a safety net before sending. */
export function isValidDraw(people: string[], draw: Map<string, string>, exclusions: Pair[] = []): boolean {
  if (draw.size !== people.length) return false;
  const receivers = new Set(draw.values());
  if (receivers.size !== people.length) return false;
  for (const p of people) {
    const r = draw.get(p);
    if (!r || r === p || !people.includes(r)) return false;
  }
  for (const [a, b] of exclusions) {
    if (draw.get(a) === b || draw.get(b) === a) return false;
  }
  return true;
}

/** Small seeded random number generator (mulberry32) so tests are repeatable. */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
