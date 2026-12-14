import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawNames, isValidDraw, seededRandom, type Pair } from '../src/draw';

const six = ['maya', 'leo', 'priya', 'sam', 'jonas', 'aiko'];

test('everyone gives once and gets once, nobody draws themselves', () => {
  const draw = drawNames(six, { random: seededRandom(1) })!;
  assert.ok(draw);
  assert.equal(draw.size, 6);
  assert.equal(new Set(draw.values()).size, 6);
  for (const [giver, receiver] of draw) assert.notEqual(giver, receiver);
  assert.ok(isValidDraw(six, draw));
});

test('exclusions are respected in both directions (1,000 random draws)', () => {
  const exclusions: Pair[] = [
    ['leo', 'priya'],
    ['sam', 'jonas'],
  ];
  for (let seed = 0; seed < 1000; seed++) {
    const draw = drawNames(six, { exclusions, random: seededRandom(seed) })!;
    assert.ok(draw, `seed ${seed} gave no draw`);
    assert.ok(isValidDraw(six, draw, exclusions), `seed ${seed} broke a rule`);
    assert.notEqual(draw.get('leo'), 'priya');
    assert.notEqual(draw.get('priya'), 'leo');
    assert.notEqual(draw.get('sam'), 'jonas');
    assert.notEqual(draw.get('jonas'), 'sam');
  }
});

test('avoids mutual swaps (A→B and B→A) when it can', () => {
  for (let seed = 0; seed < 500; seed++) {
    const draw = drawNames(six, { random: seededRandom(seed) })!;
    for (const [giver, receiver] of draw) assert.notEqual(draw.get(receiver), giver, `seed ${seed}: mutual pair ${giver}/${receiver}`);
  }
});

test('falls back to allowing a mutual pair when that is the only way', () => {
  // "a" can't pair with c or d, so a must give to b AND get from b: a mutual pair is forced.
  const people = ['a', 'b', 'c', 'd'];
  const exclusions: Pair[] = [
    ['a', 'c'],
    ['a', 'd'],
  ];
  const draw = drawNames(people, { exclusions, random: seededRandom(7) });
  assert.ok(draw, 'should still find a draw');
  assert.ok(isValidDraw(people, draw!, exclusions));
  assert.equal(draw!.get('a'), 'b');
  assert.equal(draw!.get('b'), 'a');
});

test('returns null when the exclusions make a draw impossible', () => {
  // "a" is excluded from everyone, so nobody can give to a.
  const people = ['a', 'b', 'c', 'd'];
  const exclusions: Pair[] = [
    ['a', 'b'],
    ['a', 'c'],
    ['a', 'd'],
  ];
  assert.equal(drawNames(people, { exclusions }), null);
});

test('needs at least 3 people', () => {
  assert.equal(drawNames(['a', 'b']), null);
  assert.equal(drawNames(['a']), null);
  assert.equal(drawNames([]), null);
});

test('3 people always works (a simple circle)', () => {
  for (let seed = 0; seed < 50; seed++) {
    const draw = drawNames(['a', 'b', 'c'], { random: seededRandom(seed) })!;
    assert.ok(isValidDraw(['a', 'b', 'c'], draw));
  }
});

test('same seed gives the same draw (repeatable), different seeds vary', () => {
  const a = [...drawNames(six, { random: seededRandom(42) })!];
  const b = [...drawNames(six, { random: seededRandom(42) })!];
  assert.deepEqual(a, b);
  const seen = new Set<string>();
  for (let seed = 0; seed < 50; seed++) seen.add(JSON.stringify([...drawNames(six, { random: seededRandom(seed) })!].sort()));
  assert.ok(seen.size > 10, 'draws should vary between seeds');
});

test('duplicate names in the input are ignored', () => {
  const draw = drawNames(['a', 'b', 'c', 'a'], { random: seededRandom(3) })!;
  assert.equal(draw.size, 3);
});

test('handles a big office party (40 people, 10 couples) quickly', () => {
  const people = Array.from({ length: 40 }, (_, i) => `p${i}`);
  const exclusions: Pair[] = Array.from({ length: 10 }, (_, i) => [`p${i * 2}`, `p${i * 2 + 1}`] as Pair);
  const start = Date.now();
  const draw = drawNames(people, { exclusions, random: seededRandom(9) })!;
  assert.ok(isValidDraw(people, draw, exclusions));
  assert.ok(Date.now() - start < 1000);
});

test('isValidDraw catches broken draws', () => {
  const people = ['a', 'b', 'c'];
  assert.equal(isValidDraw(people, new Map([['a', 'a'], ['b', 'c'], ['c', 'b']])), false); // self
  assert.equal(isValidDraw(people, new Map([['a', 'b'], ['b', 'b'], ['c', 'a']])), false); // duplicate receiver
  assert.equal(isValidDraw(people, new Map([['a', 'b'], ['b', 'c']])), false); // someone missing
  assert.equal(isValidDraw(people, new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]), [['a', 'b']]), false); // exclusion
});
