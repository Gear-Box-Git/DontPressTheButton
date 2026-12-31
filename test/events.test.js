import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, EVENT_IDS } from '../shared/events.js';
import { bok } from '../shared/lines.js';
import { act, coinsOf, force, game, kinds, next, until } from './helpers.js';

const grab = (m, p, what, i) => m.act(p.id, { t: 'grab', what, i });
const bySeat = (m, p, d) => m.bySeat()[(p.seat + d + m.players.length) % m.players.length];
const ev = (m, id) => m.current.find((e) => e.id === id);

test('Payday: everyone gets two', () => {
  const m = game(), p = force(m, 'payday');
  for (const q of m.players) assert.equal(q.coins, q === p ? 13 : 12);
});

for (const [id, prize] of [['cake', 3], ['ducks', 5]]) test(`${EVENTS[id].name}: first to grab gets ${prize}`, () => {
  const m = game(), p = force(m, id);
  const [a, b] = m.players.filter((q) => q !== p);
  assert.equal(grab(m, a, id), false, 'not before it lands');
  m.tick(ev(m, id).data.openAt + 1);
  assert.equal(grab(m, a, id === 'cake' ? 'ducks' : 'cake'), false);
  assert.ok(grab(m, a, id));
  assert.equal(grab(m, b, id), false);
  assert.deepEqual([a.coins, b.coins], [10 + prize, 10]);
  assert.ok(m.phaseEnds <= m.now + 2500);
  next(m); assert.equal(m.phase, 'turn');
  const m2 = game(); force(m2, id); next(m2);
  assert.equal(m2.phase, 'turn', 'nobody has to grab it');
});

test('Umbrella: blocks the next cruel event that hits you, once', () => {
  for (const id of ['bill', 'trapdoor', 'snitch', 'tiny', 'pie', 'sneeze', 'chicken']) {
    const m = game(); m.active.umbrella = true;
    const p = force(m, id);
    assert.ok(ev(m, id).blocked && !p.umbrella);
    assert.deepEqual([p.coins, p.missing, p.snitched, p.tiny, p.pied, p.chicken], [11, 0, false, 0, 0, 0]);
    assert.equal(m.view(m.players.find((q) => q !== p).id).players.find((q) => q.id === p.id).dare, null);
  }
  const m = game(); m.active.umbrella = true;
  const p = force(m, 'tax');
  assert.ok(p.umbrella, 'disasters are not cruel events');
  assert.equal(p.coins, 6);
});

test('Refund: one coin back', () => {
  const m = game(); m.active.lost = 3;
  assert.equal(force(m, 'refund').coins, 12);
});

test('Musical chairs: people move one seat left, coins stay, play carries on from the presser', () => {
  for (let n = 3; n <= 6; n++) {
    const m = game({ n });
    m.players.forEach((p, i) => { p.coins = i * 10; });
    m.active.coins--; // the pot puts it back
    const who = m.bySeat(), piles = who.map((p) => p.seat * 10), p = m.active;
    force(m, 'chairs');
    who.forEach((q, s) => assert.equal(q.seat, (s + 1) % n));
    assert.deepEqual(m.bySeat().map((q) => q.coins), piles);
    const after = who[(who.indexOf(p) + 1) % n];
    next(m);
    assert.equal(m.active, after);
  }
});

test('Gravity off: coins float for 15 seconds, you keep what you catch, the rest is gone', () => {
  const m = game({ n: 3, coins: 4 }), p = force(m, 'gravity'), e = ev(m, 'gravity');
  assert.deepEqual(coinsOf(m), [0, 0, 0]);
  assert.equal(e.data.coins.length, 13);
  assert.equal((e.until - e.data.openAt) / 1000, 15);
  assert.equal(grab(m, p, 'gravity', 0), false);
  m.tick(e.data.openAt + 1);
  const q = m.players.find((x) => x !== p);
  assert.ok(grab(m, q, 'gravity', 0));
  assert.equal(grab(m, p, 'gravity', 0), false);
  for (const i of [-1, 99, 1.5, '1', null, 'length', '__proto__', 'push']) assert.equal(grab(m, p, 'gravity', i), false);
  assert.equal([].by, undefined);
  let got = 0; for (let i = 1; i < 13; i++) got += grab(m, p, 'gravity', i);
  assert.equal(got, m.c.events.gravity.maxCatchesPerSecond, 'no vacuum cleaners');
  next(m);
  assert.deepEqual([p.coins, q.coins], [6, 1]);
});

test('Gravity off ends early once every coin is caught, and copes with no coins at all', () => {
  const m = game({ n: 3, coins: 0 }), p = force(m, 'gravity');
  m.tick(ev(m, 'gravity').data.openAt + 1);
  assert.ok(grab(m, p, 'gravity', 0));
  assert.ok(m.phaseEnds - m.now < 2000);
});

for (const [id, key] of [['lights', 'lights'], ['twobuttons', 'twobuttons']]) test(`${EVENTS[id].name}: lasts exactly one lap`, () => {
  for (let n = 3; n <= 6; n++) {
    const m = game({ n }); force(m, id);
    until(m, 'turn');
    const seen = [];
    while (m.lap[key]) { seen.push(m.active.id); act(m, 'pass'); until(m, 'turn'); m.heat = 0; }
    assert.equal(seen.length, n);
    assert.equal(new Set(seen).size, n);
  }
});

test('Lights out hides the pot and lamps', () => {
  const m = game(); force(m, 'lights');
  const v = m.view(m.active.id);
  assert.deepEqual([v.pot, v.heat, v.potIfPass], [null, null, null]);
});

test('Two buttons: one is fake, pays nothing and sets nothing off; the real one works', () => {
  const m = game(); force(m, 'twobuttons'); until(m, 'turn');
  assert.equal(m.buttons, 2);
  const p = m.active, n = m.presses, pot = m.pot;
  act(m, 'press', { button: 1 - m.t.real });
  assert.deepEqual([p.coins, m.presses, m.pot, m.phase], [9, n, pot + 1, 'gap']);
  next(m);
  const q = m.active; act(m, 'press', { button: m.t.real });
  assert.equal(q.coins, 12);
  assert.equal(m.presses, n + 1);
});

test('The bill: two to each neighbour, never into debt', () => {
  for (let n = 3; n <= 6; n++) {
    const m = game({ n }), p = force(m, 'bill');
    assert.equal(p.coins, 7);
    assert.deepEqual([bySeat(m, p, 1).coins, bySeat(m, p, -1).coins], [12, 12]);
    assert.equal(coinsOf(m).reduce((a, b) => a + b), n * 10 + 1);
  }
  const m = game({ coins: 0 }), p = force(m, 'bill');
  assert.equal(p.coins, 0);
  assert.equal(coinsOf(m).reduce((a, b) => a + b), 1);
});

test('Trapdoor: you miss one turn, then you are back', () => {
  for (let n = 3; n <= 6; n++) {
    const m = game({ n }), p = force(m, 'trapdoor');
    const turns = [];
    for (let i = 0; i < 2 * n; i++) { until(m, 'turn'); turns.push(m.active.id); m.heat = 0; act(m, 'pass'); }
    assert.equal(turns.slice(0, n - 1).includes(p.id), false);
    assert.equal(turns[n - 1] === p.id, false, 'missed');
    assert.equal(turns.filter((x) => x === p.id).length, 1);
  }
});

test('everybody falling through the floor does not stop play', () => {
  const m = game({ n: 3 });
  for (let i = 0; i < 12; i++) { until(m, 'turn'); force(m, 'trapdoor'); }
  until(m, 'turn');
});

test('Snitch: the dare becomes public', () => {
  const m = game(), p = force(m, 'snitch');
  const o = m.players.find((q) => q !== p);
  assert.equal(m.view(o.id).players.find((q) => q.id === p.id).dare, p.dare.text);
  assert.equal(m.view(o.id).events[0].data.dare, p.dare.text);
});

test('Tiny: cannot press until somebody else lifts you', () => {
  const m = game({ n: 3 }), p = force(m, 'tiny');
  while (m.phase !== 'turn' || m.active !== p) { if (m.phase === 'turn') act(m, 'pass'); next(m); }
  assert.ok(p.tiny);
  assert.equal(act(m, 'press'), false);
  assert.equal(act(m, 'lift'), false, 'not by your own bootstraps');
  const o = m.players.find((q) => q !== p);
  assert.ok(act(m, 'lift', {}, o));
  assert.ok(act(m, 'press'));
  assert.equal(p.tiny, 0, 'back to full size');
});

test('Tiny at five lamps with no help still ends', () => {
  const m = game({ n: 3 }), p = m.active; p.tiny = 2; m.heat = 5;
  next(m);
  assert.equal(m.phase, 'pressed');
  assert.equal(m.presses, 1); assert.equal(p.tiny, 0);
});

test('The goose: robs speakers one coin at a time until it has three', () => {
  const m = game(), p = force(m, 'goose');
  const [a, b, c] = m.players.filter((q) => q !== p);
  assert.equal(act(m, 'speak', {}, a), false, 'still arriving');
  m.tick(m.goose.openAt + 1);
  m.players.forEach((q) => { q.umbrella = q === c; });
  assert.ok(act(m, 'speak', {}, a));
  assert.equal(act(m, 'speak', {}, b), false, 'it needs a moment to chew');
  const wait = () => m.tick(m.now + 1801);
  b.coins = 0; wait(); act(m, 'speak', {}, b); assert.equal(m.goose.has, 1);
  wait(); act(m, 'speak', {}, c); assert.deepEqual([c.coins, c.umbrella, m.goose.has], [10, false, 1]);
  wait(); act(m, 'speak', {}, a); wait(); act(m, 'speak', {}, c);
  assert.deepEqual([a.coins, c.coins, m.goose.has], [8, 9, 3]);
  m.tick(m.now + 1900); assert.equal(act(m, 'speak', {}, a), false);
  m.tick(m.now + 400); assert.equal(m.goose, null);
});

test('The goose leaves by itself when everyone shuts up', () => {
  const m = game(); force(m, 'goose');
  m.tick(m.now + 24501);
  assert.equal(m.goose, null);
});

test('Tax day: only the richest pays half; ties all pay', () => {
  const m = game(); m.players.forEach((p, i) => { p.coins = i; });
  const rich = m.players.find((p) => p !== m.active); rich.coins = 21;
  force(m, 'tax');
  assert.equal(rich.coins, 11);
  const m2 = game({ coins: 0 }); m2.players.forEach((p) => { p.coins = p === m2.active ? 7 : 8; });
  force(m2, 'tax'); assert.deepEqual(coinsOf(m2), [4, 4, 4, 4]);
});

test('Rising water: no passing for exactly three more presses', () => {
  const m = game(); force(m, 'water');
  for (let i = 0; i < 3; i++) {
    until(m, 'turn');
    assert.ok(m.mustPress); assert.equal(act(m, 'pass'), false);
    force(m, 'umbrella');
  }
  until(m, 'turn'); assert.ok(act(m, 'pass'));
});

test('Robin Hood: first and last swap', () => {
  const m = game(); m.players.forEach((p, i) => { p.coins = 5 + i; });
  const [lo, hi] = m.players.filter((p) => p !== m.active); lo.coins = 0; hi.coins = 30;
  force(m, 'robin');
  assert.deepEqual([lo.coins, hi.coins], [30, 0]);
});

test('Hot seat: the same player must press again at five lamps', () => {
  const m = game(), p = force(m, 'hotseat'); next(m);
  assert.deepEqual([m.phase, m.active, m.heat, m.pot, m.mustPress], ['turn', p, 5, 6, true]);
  assert.equal(act(m, 'pass'), false);
  act(m, 'press'); assert.equal(m.pressHeat, 5);
  assert.equal(p.coins, 17);
});

test('Everything twice: the next press runs two different events together, then stops', () => {
  for (let i = 0; i < 40; i++) {
    const m = game({ seed: i }); force(m, 'twice'); until(m, 'turn');
    act(m, 'pass'); until(m, 'turn');
    assert.ok(m.twice, 'passing does not use it up');
    act(m, 'press'); next(m);
    const ids = m.current.map((e) => e.id);
    assert.equal(ids.length, 2); assert.notEqual(ids[0], ids[1]); assert.ok(!ids.includes('twice'));
    until(m, 'turn'); act(m, 'press', { button: m.t.real }); if (m.active.tiny) continue;
    if (m.phase === 'pressed') { next(m); assert.equal(m.current.length, 1); }
  }
});

test('Emergency disco: the busiest dancer wins, ties share, and nobody has to dance', () => {
  const m = game(), p = force(m, 'disco'), e = ev(m, 'disco');
  const [a, b, c] = m.players.filter((q) => q !== p);
  assert.equal(grab(m, a, 'disco'), false, 'the ball is still coming down');
  m.tick(e.data.openAt + 1);
  for (let i = 0; i < 3; i++) { grab(m, a, 'disco'); grab(m, b, 'disco'); } grab(m, c, 'disco');
  let n = 0; for (let i = 0; i < 50; i++) n += grab(m, c, 'disco');
  assert.equal(n, m.c.events.disco.maxMovesPerSecond - 1, 'no robots');
  m.tick(m.now + 1001); for (let i = 0; i < 6; i++) { grab(m, a, 'disco'); grab(m, b, 'disco'); }
  m.tick(e.data.closeAt + 1);
  assert.deepEqual([a.coins, b.coins, c.coins], [14, 14, 10]);
  assert.equal(grab(m, a, 'disco'), false, 'the music has stopped');
  const m2 = game(); force(m2, 'disco'); next(m2);
  assert.ok(coinsOf(m2).every((x) => x <= 11));
});

test('Toast: everyone gets what is on their slice, once it pops', () => {
  const m = game(), p = force(m, 'toast'), s = ev(m, 'toast').data.slices;
  assert.equal(p.coins, 11);
  next(m);
  for (const q of m.players) { assert.ok(s[q.id] >= 0 && s[q.id] <= 4); assert.equal(q.coins, (q === p ? 11 : 10) + s[q.id]); }
});

for (const id of ['horse', 'kevin', 'upside', 'bighead']) test(`${EVENTS[id].name}: lasts exactly one lap and costs nothing`, () => {
  for (let n = 3; n <= 6; n++) {
    const m = game({ n }); force(m, id); until(m, 'turn');
    assert.equal(coinsOf(m).reduce((a, b) => a + b), n * 10 + 1);
    let turns = 0;
    while (m.lap[id]) { turns++; act(m, 'pass'); until(m, 'turn'); m.heat = 0; }
    assert.equal(turns, n);
  }
});

test('Kevin: everybody is Kevin on every screen, then nobody is', () => {
  const m = game({ n: 3 }); force(m, 'kevin');
  assert.ok(m.view().players.every((q) => q.name === 'Kevin'));
  m.lap.kevin = 0;
  assert.deepEqual(m.view().players.map((q) => q.name), ['Ann', 'Bob', 'Cat']);
});

test('Pigeon in charge: it takes exactly one turn, and the player cannot interfere', () => {
  const did = new Set();
  for (let seed = 0; seed < 30; seed++) {
    const m = game({ seed }), p = force(m, 'pigeon'); until(m, 'turn');
    const q = m.active; assert.notEqual(q, p); assert.ok(m.view().pigeon);
    assert.equal(act(m, 'press'), false); assert.equal(act(m, 'pass'), false);
    m.tick(m.t.pigeonAt);
    const [h] = m.history.slice(-1); assert.equal(h.p, q.id); did.add(h.kind);
    m.runEvents = function () { this.startEvents(this.active, ['payday']); }; // not another pigeon, please
    until(m, 'turn'); assert.equal(m.view().pigeon, false);
  }
  assert.deepEqual([...did].sort(), ['pass', 'press']);
  const m = game(); force(m, 'pigeon', 'hotseat'); until(m, 'turn'); m.tick(m.t.pigeonAt);
  assert.equal(m.phase, 'pressed', 'even a pigeon has to press at five lamps');
});

test('Custard pie: you cannot see the pot on your next turn, everybody else can', () => {
  const m = game({ n: 3 }), p = force(m, 'pie'), o = m.players.find((q) => q !== p);
  until(m, 'turn'); while (m.active !== p) { act(m, 'pass'); until(m, 'turn'); }
  assert.equal(m.view(p.id).pot, null); assert.equal(m.view(p.id).heat, null);
  assert.equal(m.view(o.id).pot, m.pot);
  assert.ok(act(m, 'pass')); assert.equal(p.pied, 0);
});

test('The sneeze: up to five of your coins land on other people', () => {
  for (const [have, left] of [[10, 6], [2, 0], [0, 0]]) {
    const m = game(); m.active.coins = have;
    const p = force(m, 'sneeze'); next(m);
    assert.equal(p.coins, have === 0 ? 0 : left);
    assert.equal(coinsOf(m).reduce((a, b) => a + b), 30 + have + 1);
  }
});

test('Chicken: pays for feed and only says bok for two turns', () => {
  const m = game({ n: 3 }), p = force(m, 'chicken');
  assert.equal(p.coins, 9);
  let turns = 0;
  while (p.chicken) { until(m, 'turn'); if (m.active === p) turns++; m.heat = 0; act(m, 'pass'); }
  assert.equal(turns, 2);
  assert.match(bok('Trust me, Bob. DO NOT!'), /^B(ok|uk|agawk) \w+, B\w+\. [A-Z]+ [A-Z]+!$/);
  assert.equal(bok('...'), 'Bok.');
});

test('Hot potato: only the holder can throw it, and whoever has it at the end pays', () => {
  const m = game(), p = force(m, 'potato'), e = ev(m, 'potato');
  const [a, b] = m.players.filter((q) => q !== p);
  assert.equal(act(m, 'toss', { to: a.id }, p), false, 'still landing');
  m.tick(e.data.liveAt + 1);
  assert.equal(act(m, 'toss', { to: a.id }, b), false);
  assert.ok(act(m, 'toss', { to: a.id }, p)); assert.equal(e.data.by, a.id);
  assert.equal(act(m, 'toss', { to: b.id }, a), false, 'you have to feel it first');
  m.tick(m.now + 501); assert.ok(act(m, 'toss', { to: a.id }, a), 'to yourself means to anyone'); assert.notEqual(e.data.by, a.id);
  assert.equal(JSON.stringify(m.view(a.id)).includes('dueAt":' + e.dueAt), false, 'the fuse is a secret');
  const last = m.player(e.data.by), had = last.coins; m.tick(e.dueAt);
  assert.equal(last.coins, had - 5); assert.ok(e.data.boom);
  assert.equal(act(m, 'toss', {}, last), false);
  next(m); assert.equal(m.phase, 'turn');
});

test('Hot potato: an umbrella saves the holder, and it stays out of the basement', () => {
  const m = game(), p = force(m, 'potato'); p.umbrella = true; m.tick(ev(m, 'potato').dueAt);
  assert.deepEqual([p.coins, p.umbrella], [11, false]);
  const m2 = game(), q = force(m2, 'potato', 'trapdoor'); m2.tick(m2.now + 100);
  assert.notEqual(ev(m2, 'potato').data.by, q.id);
});

test('Falling cow: one person loses four, when it lands', () => {
  const m = game(); force(m, 'cow'); const q = m.player(ev(m, 'cow').data.hit), had = q.coins;
  assert.equal(coinsOf(m).reduce((a, b) => a + b), 41);
  next(m); assert.equal(q.coins, had - 4); assert.equal(coinsOf(m).reduce((a, b) => a + b), 37);
});

test('Coin soup: equal bowls, and the crumbs go in the pot', () => {
  const m = game(); m.players.forEach((q, i) => { q.coins = i * 7; });
  const total = coinsOf(m).reduce((a, b) => a + b) + 1; force(m, 'soup'); m.tick(ev(m, 'soup').data.serveAt);
  assert.ok(coinsOf(m).every((c) => c === Math.floor(total / 4)));
  assert.equal(m.pot, 1 + total % 4);
});

test('Black hole: eats three from everyone and gives the lot to one person', () => {
  const m = game(); m.players.find((q) => q !== m.active).coins = 1;
  const p = force(m, 'blackhole'); assert.equal(p.coins, 8);
  const before = coinsOf(m), e = ev(m, 'blackhole'); assert.equal(e.data.ate, 10); assert.equal(e.data.to, undefined);
  next(m);
  const up = m.players.filter((q, i) => q.coins !== before[i]); assert.equal(up.length, 1); assert.equal(up[0].id, e.data.to);
  assert.equal(coinsOf(m).reduce((a, b) => a + b), 32);
});

test('every ordered pair of events works together at 3 to 6 players, rich or broke', () => {
  for (const a of EVENT_IDS) for (const b of EVENT_IDS) {
    if (a === b) continue;
    for (const n of [3, 4, 5, 6]) for (const coins of [0, 9]) {
      const m = game({ n, coins, seed: n + coins }), p = force(m, a, b), tag = `${a}+${b} n=${n} coins=${coins}`;
      m.tick(m.now + 2300);
      for (const q of m.players) { grab(m, q, 'cake'); grab(m, q, 'ducks'); grab(m, q, 'gravity', 0); grab(m, q, 'disco'); act(m, 'speak', {}, q); act(m, 'toss', {}, q); }
      next(m); until(m, 'turn');
      assert.ok(!m.active.missing, tag);
      assert.deepEqual(m.bySeat().map((q) => q.seat), [...Array(n).keys()], tag);
      assert.ok(coinsOf(m).every((c) => Number.isInteger(c) && c >= 0), tag);
      if ([a, b].includes('hotseat')) {
        assert.deepEqual([m.heat, m.pot], [5, 6], tag);
        assert.equal(m.active === p, ![a, b].includes('trapdoor'), tag);
      }
      if ([a, b].includes('water')) assert.ok(m.mustPress, tag);
      for (let i = 0; i < 3 * n; i++) { if (m.phase === 'over') break; next(m); }
      assert.ok(kinds(m).filter((k) => k === 'event').length >= 2);
    }
  }
});
