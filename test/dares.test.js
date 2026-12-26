import test from 'node:test';
import assert from 'node:assert/strict';
import { DARES, DARE_IDS } from '../shared/dares.js';
import { act, force, game, next, until } from './helpers.js';

/** A match where the starting player ("me") holds the given dare; `o` is the next to play. */
function dared(id, s = {}, opts) {
  const m = game({ n: 3, ...opts });
  const me = m.active, seats = m.bySeat();
  const o = seats[(me.seat + 1) % 3], z = seats[(me.seat + 2) % 3];
  for (const p of [o, z]) p.dare = { id: 'thirteen', s: { failed: true }, text: '' };
  me.dare = { id, s: { ...s }, text: '' };
  if (['fourLamps', 'notThem', 'bribe'].includes(id)) me.dare.s.who = o.id;
  return { m, me, o, z, s: me.dare.s };
}
const pass = (m) => { act(m, 'pass'); until(m, 'turn'); };
const press = (m) => { force(m, 'umbrella'); until(m, 'turn'); };
/** Ends the game with `who` making the last press, and says whether the dare paid. */
function end({ m, me }, who = me) {
  while (m.active !== who) { m.heat = 0; pass(m); }
  m.deathPress = m.presses + 1;
  const b = me.coins; act(m, 'press'); next(m); const at = me.coins; next(m);
  assert.equal(me.coins - at, me.dare.won ? 5 : 0, `paid wrongly from ${b}`);
  return me.dare.won;
}

test('everyone gets one, all different, with readable text', () => {
  for (let i = 0; i < 60; i++) {
    const m = game({ n: 6, seed: i });
    assert.equal(new Set(m.players.map((p) => p.dare.id)).size, 6);
    for (const p of m.players) {
      assert.match(p.dare.text, /^[A-Z].*\.$/); assert.doesNotMatch(p.dare.text, /undefined|someone/);
      if (p.dare.s.who) assert.notEqual(p.dare.s.who, p.id);
    }
  }
});

const CASES = {
  twiceInARow: { win: ({ m }) => { press(m); pass(m); pass(m); press(m); }, lose: ({ m }) => { press(m); pass(m); pass(m); pass(m); pass(m); pass(m); press(m); } },
  fourLamps: { win: ({ m }) => { m.heat = 3; pass(m); press(m); }, lose: ({ m }) => { m.heat = 2; pass(m); press(m); } },
  noPinkDuck: { win: () => {}, lose: ({ m, me }) => duck(m, me) },
  passFour: { win: ({ m }) => { for (let i = 0; i < 10; i++) { m.heat = 0; pass(m); } }, lose: ({ m }) => { for (let i = 0; i < 7; i++) { m.heat = 0; pass(m); } } },
  fullHeat: { win: ({ m }) => { m.heat = 5; press(m); }, lose: ({ m }) => { m.heat = 4; press(m); } },
  coldHands: { win: ({ m }) => { for (let i = 0; i < 9; i++) { m.heat = 1; press(m); } }, lose: ({ m }) => { for (let i = 0; i < 6; i++) { m.heat = 2; press(m); } } },
  charity: { win: ({ m, me, o }) => { act(m, 'give', { to: o.id, n: 6 }, me); }, lose: ({ m, me, o }) => { act(m, 'give', { to: o.id, n: 5 }, me); act(m, 'give', { to: me.id, n: 5 }, o); } },
  charmer: { win: ({ m, me, o, z }) => { act(m, 'give', { to: me.id, n: 1 }, o); act(m, 'give', { to: me.id, n: 1 }, z); }, lose: ({ m, me, o }) => { act(m, 'give', { to: me.id, n: 1 }, o); act(m, 'give', { to: me.id, n: 1 }, o); } },
  drama: { win: ({ m }) => { m.t.over = true; m.tick(m.now + 5100); pass(m); }, lose: ({ m }) => { m.t.over = true; m.tick(m.now + 4000); pass(m); } },
  lastSecond: { win: ({ m }) => { m.tick(m.phaseEnds - 1900); press(m); }, lose: ({ m }) => { m.tick(m.phaseEnds - 2500); press(m); } },
  asleep: { win: ({ m }) => { for (let i = 0; i < 4; i++) { m.heat = 0; next(m); until(m, 'turn'); } }, lose: ({ m }) => { next(m); until(m, 'turn'); } },
  thirteen: { win: ({ m }) => { m.presses = 12; press(m); }, lose: ({ m }) => { pass(m); m.presses = 12; press(m); } },
  notThem: { win: ({ o }) => { o.coins = 3; }, lose: ({ o }) => { o.coins = 50; } },
  bribe: { win: ({ m, me, o }) => { act(m, 'give', { to: o.id, n: 1 }, me); pass(m); press(m); }, lose: ({ m, me, o }) => { act(m, 'give', { to: o.id, n: 1 }, me); pass(m); pass(m); pass(m); pass(m); press(m); } },
  liar: { win: (g) => { broken(g); broken(g); }, lose: (g) => { broken(g); } },
};
function duck(m, p) { force(m, 'ducks'); m.tick(m.current[0].data.openAt + 1); assert.ok(act(m, 'grab', { what: 'ducks' }, p)); until(m, 'turn'); }
function broken({ m, me, o }) {
  while (m.active !== o) { m.heat = 0; pass(m); }
  m.heat = 0;
  act(m, 'offer', { to: o.id, n: 1, ask: 'pass' }, me); act(m, 'pass');
  assert.ok(act(m, 'settle', { id: m.offers[0].id, pay: false }, me)); until(m, 'turn');
}

for (const [id, c] of Object.entries(CASES)) test(`dare ${id}`, () => {
  const w = dared(id); c.win(w);
  assert.equal(end(w, w.z), true, 'should have paid');
  const l = dared(id); c.lose(l);
  assert.equal(end(l, l.z), false, 'should not have paid');
});

test('dare chicken', () => {
  const a = dared('chicken'); assert.equal(end(a, a.o), true);
  const b = dared('chicken'); assert.equal(end(b, b.me), false);
  assert.deepEqual([...Object.keys(CASES), 'chicken'].sort(), [...DARE_IDS].sort(), 'every dare is tested');
  assert.equal(Object.keys(DARES).length, DARE_IDS.length);
});

test('someone else grabbing the pink duck does not cost you the dare', () => {
  const g = dared('noPinkDuck'); duck(g.m, g.o);
  assert.equal(end(g, g.z), true);
});
test('a forced press is not a last-second press', () => {
  const g = dared('lastSecond'); g.m.heat = 5; next(g.m); until(g.m, 'turn');
  assert.ok(!g.s.done);
});
test('finishing a dare is told to its owner only and pays nothing until the end', () => {
  const g = dared('charity'); g.m.drain();
  act(g.m, 'give', { to: g.o.id, n: 6 }, g.me);
  assert.deepEqual(g.m.drain().filter((f) => f.k === 'dareDone'), [{ k: 'dareDone', only: g.me.id }]);
  assert.equal(g.me.coins, 4);
  assert.equal(g.m.view(g.me.id).me.dareState, 'done');
});
