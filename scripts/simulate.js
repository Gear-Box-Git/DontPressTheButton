// Plays many full matches with computer players only, on fast-forward, and prints
// the numbers that matter for balance. Usage: npm run simulate -- [matches] [players]
import { Room } from '../shared/room.js';

const N = +(process.argv[2] || 200), size = +(process.argv[3] || 5);
const total = { minutes: 0, presses: 0, passes: 0, timeouts: 0, winner: 0, spread: 0, kept: 0, welched: 0, dares: 0, goose: 0 };
const events = {}, dareWins = {}, dareSeen = {};
for (let i = 0; i < N; i++) {
  const room = new Room({ code: 'SIM', now: 1 });
  room.size = size;
  const fx = [];
  room.join('scr', (m) => m.k === 'fx' && fx.push(...m.f), { role: 'screen' });
  room.start();
  let t = 1;
  while (room.match.phase !== 'over') { t += 100; room.tick(t); if (t > 3.6e6 * 2) throw new Error('match never ended'); }
  const m = room.match;
  total.minutes += t / 60000; total.presses += m.presses;
  for (const h of m.history) { if (h.kind === 'pass') total.passes++; if (h.kind === 'timeout') total.timeouts++; }
  const c = Object.values(m.result.coins);
  total.winner += Math.max(...c); total.spread += Math.max(...c) - Math.min(...c);
  for (const f of fx) {
    if (f.k === 'event') events[f.id] = (events[f.id] || 0) + 1;
    if (f.k === 'kept') total.kept++;
    if (f.k === 'welch') total.welched++;
    if (f.k === 'bite') total.goose++;
  }
  for (const p of m.players) { dareSeen[p.dare.id] = (dareSeen[p.dare.id] || 0) + 1; if (p.dare.won) { total.dares++; dareWins[p.dare.id] = (dareWins[p.dare.id] || 0) + 1; } }
}
const per = (v) => +(v / N).toFixed(2);
console.log(`${N} matches, ${size} players`);
console.log({ minutes: per(total.minutes), presses: per(total.presses), passesPerPress: +(total.passes / total.presses).toFixed(2), timeouts: per(total.timeouts), winnerCoins: per(total.winner), spread: per(total.spread), promisesKept: per(total.kept), promisesBroken: per(total.welched), daresWon: per(total.dares), gooseBites: per(total.goose) });
console.log('events per match', Object.fromEntries(Object.entries(events).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, per(v)])));
console.log('dare success %', Object.fromEntries(Object.entries(dareSeen).map(([k, v]) => [k, Math.round(100 * (dareWins[k] || 0) / v)])));
