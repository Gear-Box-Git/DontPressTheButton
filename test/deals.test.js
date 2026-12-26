import test from 'node:test';
import assert from 'node:assert/strict';
import { act, game, kinds, next, until } from './helpers.js';

const setup = (o) => { const m = game(o); const to = m.active; const from = m.players.find((p) => p !== to); return { m, to, from }; };

test('coins can be handed over at any time, but only coins you have', () => {
  const { m, to, from } = setup();
  assert.ok(act(m, 'give', { to: to.id, n: 3 }, from));
  assert.deepEqual([from.coins, to.coins], [7, 13]);
  for (const n of [0, -2, 1.5, '3', 8, NaN, null, 1e9]) assert.equal(act(m, 'give', { to: to.id, n }, from), false, String(n));
  assert.equal(act(m, 'give', { to: from.id, n: 1 }, from), false);
  assert.equal(act(m, 'give', { to: 'ghost', n: 1 }, from), false);
  act(m, 'press'); assert.ok(act(m, 'give', { to: to.id, n: 1 }, from), 'during the suspense too');
});

for (const ask of ['pass', 'press']) test(`a promise to pay for a ${ask} can be kept`, () => {
  const { m, to, from } = setup();
  assert.ok(act(m, 'offer', { to: to.id, n: 2, ask }, from));
  assert.deepEqual([from.coins, to.coins], [10, 10], 'nothing moves yet');
  act(m, ask);
  const o = m.offers[0]; assert.equal(o.status, 'due');
  assert.equal(act(m, 'settle', { id: o.id, pay: true }, to), false, 'only the promiser pays');
  const had = to.coins;
  assert.ok(act(m, 'settle', { id: o.id, pay: true }, from));
  assert.deepEqual([from.coins, to.coins], [8, had + 2]);
  assert.ok(kinds(m).includes('kept'));
  assert.equal(act(m, 'settle', { id: o.id, pay: true }, from), false, 'only once');
});

test('nothing makes anyone keep their word', () => {
  const { m, to, from } = setup();
  act(m, 'offer', { to: to.id, n: 2, ask: 'pass' }, from); act(m, 'pass');
  act(m, 'settle', { id: m.offers[0].id, pay: false }, from);
  assert.deepEqual([from.coins, to.coins], [10, 10]);
  assert.ok(kinds(m).includes('welch'));
});

test('ignoring the bill counts as breaking the promise', () => {
  const { m, to, from } = setup();
  act(m, 'offer', { to: to.id, n: 2, ask: 'pass' }, from); act(m, 'pass');
  m.tick(m.now + 8001);
  assert.ok(kinds(m).includes('welch')); assert.equal(m.offers.length, 0);
});

test('doing the opposite, or finding the fake button, voids the promise', () => {
  const { m, to, from } = setup();
  act(m, 'offer', { to: to.id, n: 2, ask: 'press' }, from); act(m, 'pass'); next(m);
  assert.equal(m.offers.length, 0); assert.ok(!kinds(m).includes('due'));
  const g = setup(); g.m.lap.twobuttons = 4;
  act(g.m, 'offer', { to: g.to.id, n: 2, ask: 'press' }, g.from);
  act(g.m, 'press', { button: 1 - g.m.t.real }); next(g.m);
  assert.ok(!kinds(g.m).includes('due'));
});

test('a promise can exceed your pile, then pays what is there, and an empty pile is a broken promise', () => {
  for (const [coins, k] of [[1, 'kept'], [0, 'welch']]) {
    const { m, to, from } = setup(); from.coins = coins;
    assert.ok(act(m, 'offer', { to: to.id, n: 5, ask: 'pass' }, from)); act(m, 'pass');
    act(m, 'settle', { id: m.offers[0].id, pay: true }, from);
    assert.deepEqual([from.coins, to.coins], [0, 10 + coins]); assert.ok(kinds(m).includes(k));
  }
});

test('a new offer to the same player replaces the old one; bad offers are refused', () => {
  const { m, to, from } = setup();
  act(m, 'offer', { to: to.id, n: 2, ask: 'pass' }, from); act(m, 'offer', { to: to.id, n: 1, ask: 'press' }, from);
  assert.equal(m.offers.length, 1);
  for (const bad of [{ n: 0, ask: 'pass' }, { n: 10, ask: 'pass' }, { n: 1, ask: 'dance' }, { n: 1 }]) assert.equal(act(m, 'offer', { to: to.id, ...bad }, from), false);
  until(m, 'gap');
});
