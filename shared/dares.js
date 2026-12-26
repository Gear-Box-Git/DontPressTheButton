// Secret dares. One each per match, paid out at the end so nobody can tell from
// your coin pile. `state` is per-player scratch space. Hooks set state.done or
// state.failed; anything with `end` is judged when the button dies.
//
// Hook info for `turn`: { p, kind: 'press'|'pass'|'timeout'|'fake', heat, left, hover, press }
const pick = (m, me) => {
  const o = m.players.filter((q) => q !== me);
  return o[Math.floor(m.rng() * o.length)];
};
const name = (m, id) => m.player(id)?.name ?? 'someone';

export const DARES = {
  twiceInARow: { text: () => 'Press on two of your turns in a row.', turn(s, m, me, i) {
    if (i.p !== me) return;
    s.n = i.kind === 'press' ? (s.n || 0) + 1 : 0;
    if (s.n >= 2) s.done = true;
  } },
  fourLamps: { make: (m, me) => ({ who: pick(m, me).id }), text: (s, m) => `Get ${name(m, s.who)} to press at four lamps or more.`, turn(s, m, me, i) {
    if (i.p.id === s.who && i.kind === 'press' && i.heat >= Math.min(4, m.lamps)) s.done = true;
  } },
  noPinkDuck: { text: () => 'Never touch the pink duck.', grab(s, m, me, what, by) { if (what === 'ducks' && by === me) s.failed = true; }, end: () => true },
  passFour: { text: () => 'Pass four turns in a row.', turn(s, m, me, i) {
    if (i.p !== me) return;
    s.n = i.kind === 'pass' ? (s.n || 0) + 1 : 0;
    if (s.n >= 4) s.done = true;
  } },
  fullHeat: { text: () => 'Press the button with every lamp lit.', turn(s, m, me, i) {
    if (i.p === me && i.kind === 'press' && i.heat >= m.lamps) s.done = true;
  } },
  coldHands: { text: () => 'Press three times with one lamp or none lit.', turn(s, m, me, i) {
    if (i.p === me && i.kind === 'press' && i.heat <= 1) s.n = (s.n || 0) + 1;
    if (s.n >= 3) s.done = true;
  } },
  charity: { text: () => 'Hand out six coins of your own.', give(s, m, me, from, to, n) {
    if (from === me) s.n = (s.n || 0) + n;
    if (s.n >= 6) s.done = true;
  } },
  charmer: { text: () => 'Get two different players to hand you coins.', give(s, m, me, from, to) {
    if (to !== me) return;
    s.from = [...new Set([...(s.from || []), from.id])];
    if (s.from.length >= 2) s.done = true;
  } },
  drama: { text: () => 'Hover over the button for five seconds, then pass.', turn(s, m, me, i) {
    if (i.p === me && i.kind === 'pass' && i.hover >= 5) s.done = true;
  } },
  lastSecond: { text: () => 'Press with two seconds or less on the clock.', turn(s, m, me, i) {
    if (i.p === me && i.kind === 'press' && !i.forced && i.left <= 2) s.done = true;
  } },
  asleep: { text: () => 'Run out the clock twice. Act surprised both times.', turn(s, m, me, i) {
    if (i.p === me && i.kind === 'timeout') s.n = (s.n || 0) + 1;
    if (s.n >= 2) s.done = true;
  } },
  thirteen: { text: () => 'Make press number thirteen.', turn(s, m, me, i) {
    if (i.kind !== 'press' || i.press !== 13) return;
    if (i.p === me) s.done = true; else s.failed = true;
  } },
  notThem: { make: (m, me) => ({ who: pick(m, me).id }), text: (s, m) => `Make sure ${name(m, s.who)} does not win.`, end(s, m) {
    const top = Math.max(...m.players.map((q) => q.coins));
    return m.player(s.who).coins < top;
  } },
  bribe: { make: (m, me) => ({ who: pick(m, me).id }), text: (s, m) => `Give ${name(m, s.who)} a coin, then have them press on their next turn.`, give(s, m, me, from, to) {
    if (from === me && to.id === s.who) s.paid = true;
  }, turn(s, m, me, i) {
    if (i.p.id !== s.who || !s.paid) return;
    if (i.kind === 'press') s.done = true;
    s.paid = false;
  } },
  liar: { text: () => 'Break two promises to pay somebody.', welch(s, m, me, from) { 
    if (from === me) s.n = (s.n || 0) + 1;
    if (s.n >= 2) s.done = true;
  } },
  chicken: { text: () => 'Do not make the press that kills the button.', end: (s, m, me) => m.killer !== me.id },
};
export const DARE_IDS = Object.keys(DARES);
