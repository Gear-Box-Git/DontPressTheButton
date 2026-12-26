import { Match } from '../shared/match.js';
import { withOverrides } from '../shared/config.js';

/** Small seeded generator, so a failure can be repeated. */
export function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const NAMES = ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay'];

/** A match with its first turn already started and dares that nothing in the test will trip. */
export function game({ n = 4, over = {}, seed = 1, coins = 10, audience = false } = {}) {
  const m = new Match({ players: NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name, char: 'fern' })), config: withOverrides(over), now: 1000, rng: seeded(seed), audience });
  if (coins !== null) for (const p of m.players) p.coins = coins;
  m.deathPress = 99;
  next(m);
  m.drain();
  return m;
}
/** Jump to the moment the current phase ends. */
export function next(m) { m.tick(m.phaseEnds); }
export function until(m, phase) { for (let i = 0; i < 60; i++) { if (m.phase === phase) return m; next(m); } throw new Error(`never reached ${phase}, stuck in ${m.phase}`); }
export const act = (m, t, a = {}, p = m.active) => m.act(p.id, { t, ...a });
/** The active player presses and exactly these events happen. */
export function force(m, ...ids) {
  const p = m.active;
  m.runEvents = function () { this.twice = false; this.startEvents(this.active, ids); };
  if (p.tiny) m.t.lifted = 'x';
  if (!act(m, 'press', { button: m.t.real })) throw new Error('press refused');
  next(m);
  delete m.runEvents;
  return p;
}
export const coinsOf = (m) => m.players.map((p) => p.coins);
export const kinds = (m) => m.out.map((x) => x.k);
