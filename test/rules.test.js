import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, cleanRules, withOverrides } from '../shared/config.js';
import { EVENTS, EVENT_IDS } from '../shared/events.js';
import { Match } from '../shared/match.js';
import { act, coinsOf, force, game, kinds, next, seeded, until } from './helpers.js';

test('defaults match the concept, minus Voice swap', () => {
  assert.equal(CONFIG.turn.seconds, 10);
  assert.deepEqual(CONFIG.odds, [[50, 35, 15, 0], [40, 35, 20, 5], [30, 35, 25, 10], [20, 35, 30, 15], [15, 25, 35, 25], [10, 20, 35, 35]]);
  assert.deepEqual([CONFIG.death.from, CONFIG.death.to, CONFIG.coins.potStart, CONFIG.coins.dare], [18, 24, 1, 5]);
  assert.equal(EVENT_IDS.length, 33);
  assert.deepEqual([0, 1, 2, 3].map((t) => EVENT_IDS.filter((id) => EVENTS[id].tier === t).length), [7, 9, 9, 8]);
});

test('passing adds a coin and a lamp, pressing takes the pot and resets both', () => {
  const m = game();
  assert.deepEqual([m.pot, m.heat], [1, 0]);
  const first = m.active;
  for (let i = 1; i <= 3; i++) {
    const p = m.active, before = p.coins;
    assert.ok(act(m, 'pass'));
    assert.equal(p.coins, before, 'a pass is free');
    assert.deepEqual([m.pot, m.heat], [1 + i, i]);
    next(m);
    assert.equal(m.active.seat, (p.seat + 1) % 4, 'play moves one seat along');
  }
  assert.notEqual(m.active, first);
  const p = m.active;
  act(m, 'press');
  assert.equal(p.coins, 14);
  assert.deepEqual([m.pot, m.heat, m.presses], [1, 0, 1]);
  assert.equal(m.phase, 'pressed');
  next(m);
  assert.equal(m.phase, 'event');
  assert.equal(m.current.length, 1);
});

test('only the active player may press or pass, and only on their turn', () => {
  const m = game();
  const other = m.players.find((p) => p !== m.active);
  assert.equal(act(m, 'press', {}, other), false);
  assert.equal(act(m, 'pass', {}, other), false);
  act(m, 'pass');
  assert.equal(act(m, 'press'), false, 'not during the gap');
  assert.equal(m.act('nobody', { t: 'press' }), false);
});

test('five lamps lit means no more passing, and dithering presses for you', () => {
  const m = game();
  for (let i = 0; i < 5; i++) { act(m, 'pass'); next(m); }
  assert.deepEqual([m.heat, m.pot, m.mustPress], [5, 6, true]);
  assert.equal(act(m, 'pass'), false);
  const p = m.active;
  next(m);
  assert.equal(m.phase, 'pressed');
  assert.equal(p.coins, 16);
  assert.equal(m.pressHeat, 5);
});

test('running out the clock is a pass that you pay for', () => {
  const m = game(), p = m.active;
  assert.equal(m.phaseEnds - m.now, 10000);
  m.tick(m.phaseEnds - 1);
  assert.equal(m.phase, 'turn');
  next(m);
  assert.deepEqual([p.coins, m.pot, m.heat], [9, 2, 1]);
  next(m);
  m.active.coins = 0;
  next(m);
  assert.equal(m.active.coins, 0, 'broke players do not go negative');
  assert.equal(m.pot, 3);
});

test('the death press is spread over 18 to 24 only', () => {
  const seen = {};
  const rng = seeded(5);
  for (let i = 0; i < 7000; i++) {
    const m = new Match({ players: [1, 2, 3].map((x) => ({ id: `p${x}`, name: 'x', char: 'fern' })), config: withOverrides(), rng });
    seen[m.deathPress] = (seen[m.deathPress] || 0) + 1;
  }
  assert.deepEqual(Object.keys(seen), ['18', '19', '20', '21', '22', '23', '24']);
  for (const v of Object.values(seen)) assert.ok(v > 800 && v < 1200, `uneven: ${JSON.stringify(seen)}`);
});

test('the last press takes the pot, loses half, sets off nothing and ends the game', () => {
  const m = game();
  m.deathPress = 18; m.presses = 17; m.pot = 4;
  m.players.forEach((p) => { p.dare = { id: 'thirteen', s: { failed: true }, text: '' }; });
  const p = m.active; p.coins = 9;
  m.players.find((q) => q !== p).coins = 20;
  act(m, 'press');
  next(m);
  assert.equal(m.phase, 'dying');
  assert.equal(p.coins, 7, '13 loses 6, half rounded down');
  assert.ok(!kinds(m).includes('event'));
  assert.equal(act(m, 'give', { to: m.players.find((q) => q !== p).id, n: 1 }), false);
  next(m);
  assert.equal(m.phase, 'over');
  assert.equal(m.result.killer, p.id);
  assert.deepEqual(m.result.winners, [m.players.find((q) => q.coins === 20).id]);
  const t = m.now; m.tick(t + 1e6);
  assert.equal(m.phase, 'over');
});

test('most coins wins after dares pay, and ties share it', () => {
  const m = game({ n: 3 });
  m.deathPress = 1;
  const [a, b, c] = m.players;
  a.dare = { id: 'thirteen', s: { done: true }, text: '' };
  b.dare = c.dare = { id: 'thirteen', s: { failed: true }, text: '' };
  act(m, 'press'); next(m);
  a.coins = 5; b.coins = 10; c.coins = 3;
  next(m);
  assert.deepEqual(m.result.winners, [a.id, b.id]);
  assert.deepEqual(m.result.before, { p0: 5, p1: 10, p2: 3 });
});

test('kinds of event follow the odds table at every heat', () => {
  const m = game();
  for (let heat = 0; heat <= 5; heat++) {
    const n = [0, 0, 0, 0], N = 8000;
    for (let i = 0; i < N; i++) n[EVENTS[m.draw(heat)].tier]++;
    n.forEach((v, t) => assert.ok(Math.abs((v / N) * 100 - CONFIG.odds[heat][t]) < 2.2, `heat ${heat}: ${n}`));
  }
});

test('each pile is dealt right through before it is reshuffled', () => {
  const m = game({ over: { odds: Array.from({ length: 6 }, () => [100, 0, 0, 0]) } });
  const kind = EVENT_IDS.filter((id) => EVENTS[id].tier === 0);
  for (let r = 0; r < 5; r++) assert.equal(new Set(kind.map(() => m.draw(0))).size, kind.length);
});

test('disabled events never appear, even when a whole pile or the whole deck is off', () => {
  const kind = EVENT_IDS.filter((id) => EVENTS[id].tier === 0);
  let m = game({ over: { events: { disabled: kind } } });
  for (let i = 0; i < 300; i++) assert.ok(!kind.includes(m.draw(0)));
  m = game({ over: { events: { disabled: EVENT_IDS } } });
  assert.equal(m.draw(3), null);
  act(m, 'press'); next(m); next(m);
  assert.equal(m.phase, 'turn');
  m = game({ over: { events: { disabled: EVENT_IDS.filter((x) => x !== 'twice') } } });
  for (let i = 0; i < 5; i++) { act(m, 'press'); next(m); until(m, 'turn'); }
});

test('odds with fractions that do not quite add up in binary still draw a card', () => {
  const m = game({ over: { odds: Array.from({ length: 6 }, () => [33.1, 33.3, 33.6, 0]) } });
  m.rng = () => 1 - Number.EPSILON / 2;
  assert.equal(EVENTS[m.draw(0)].tier, 2);
});

test('house rules are clamped and rubbish is dropped', () => {
  for (const junk of [undefined, {}, 'x', [], { odds: 'no', death: null, coins: { start: NaN }, events: { disabled: [1, {}] } }]) {
    const r = cleanRules(junk);
    assert.equal(r.turn.seconds, 10);
    assert.deepEqual([r.death.from, r.death.to], [18, 24]);
    assert.equal(r.odds, undefined);
  }
  const r = cleanRules({ turn: { seconds: 1e9 }, death: { from: 30, to: 2 }, odds: CONFIG.odds.map(() => [100, 1, 0, 0]), evil: 1, coins: { start: -5 } });
  assert.deepEqual([r.turn.seconds, r.death.from, r.death.to, r.odds, r.evil, r.coins.start], [60, 30, 30, undefined, undefined, 0]);
  withOverrides(JSON.parse('{"__proto__":{"x":1}}'));
  assert.equal({}.x, undefined);
});

test('coins on the table equal coins in piles', () => {
  const m = game();
  force(m, 'umbrella');
  const p = m.active;
  assert.equal(coinsOf(m).reduce((a, b) => a + b), 41);
  assert.ok(p.umbrella);
});
