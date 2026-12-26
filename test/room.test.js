import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, POSES } from '../shared/room.js';
import { EVENTS } from '../shared/events.js';
import { DARES } from '../shared/dares.js';
import { seeded } from './helpers.js';

function table({ mode = 'standard', seed = 3, config } = {}) {
  const room = new Room({ code: 'TEST', mode, now: 1, rng: seeded(seed), config });
  const people = {};
  return {
    room,
    join(id, hello = {}) {
      const c = { id, got: [], do: (m) => room.handle(id, m), all: (k) => c.got.filter((m) => m.k === k), last: (k) => c.all(k).at(-1), fx: () => c.all('fx').flatMap((m) => m.f) };
      people[id] = c;
      room.join(id, (m) => c.got.push(structuredClone(m)), hello);
      return c;
    },
    run(ms, step = 50) { const end = room.now + ms; while (room.now < end) room.tick(room.now + step); },
    until(fn, max = 3e6) { const end = room.now + max; while (!fn()) { room.tick(room.now + 50); if (room.now > end) throw new Error('waited too long'); } },
  };
}

test('empty seats are filled by computers, between 3 and 6 with unique puppets', () => {
  for (let people = 1; people <= 6; people++) for (let size = 3; size <= 6; size++) {
    const t = table({ seed: people * 10 + size });
    const cs = Array.from({ length: people }, (_, i) => t.join(`c${i}`));
    cs[0].do({ k: 'setup', size }); cs[0].do({ k: 'start' });
    const { seats } = t.room;
    assert.equal(seats.length, Math.max(size, people));
    assert.equal(seats.filter((s) => s.bot).length, Math.max(size, people) - people);
    assert.equal(new Set(seats.map((s) => s.char)).size, seats.length);
  }
});

test('a seventh person is turned away but may watch', () => {
  const t = table(); for (let i = 0; i < 6; i++) t.join(`c${i}`);
  const c = t.join('late'); assert.ok(c.last('refused').watch);
  assert.equal(t.join('w', { role: 'viewer' }).last('welcome').role, 'viewer');
});

test('a person asking for a taken puppet gets another, and outranks a computer after a match', () => {
  const t = table({ config: { death: { from: 1, to: 1 } } });
  const a = t.join('a', { char: 'mina' }); t.join('b', { char: 'mina' });
  assert.deepEqual(new Set(t.room.seats.map((s) => s.char)).size, 2);
  a.do({ k: 'setup', size: 6 }); a.do({ k: 'start' });
  t.until(() => t.room.match.phase === 'over');
  t.join('c'); t.join('d', { char: 'fern' });
  assert.equal(new Set(t.room.seats.map((s) => s.char)).size, t.room.seats.length);
  a.do({ k: 'start' });
  assert.equal(t.room.seats.length, 6);
  assert.equal(t.room.seats.filter((s) => !s.bot).length, 4);
});

test('only the host can start, set up or kick; the job is handed on', () => {
  const t = table(); const a = t.join('a'), b = t.join('b');
  b.do({ k: 'start' }); b.do({ k: 'setup', size: 3 }); b.do({ k: 'kick', who: a.last('welcome').you });
  assert.equal(t.room.match, null); assert.equal(t.room.size, 5); assert.equal(t.room.seats.length, 2);
  t.room.leave('a');
  assert.ok(b.last('room').r.host);
  b.do({ k: 'start' }); assert.ok(t.room.match);
});

test('kick removes a person and tells them', () => {
  const t = table(); const a = t.join('a'), b = t.join('b');
  a.do({ k: 'kick', who: a.last('welcome').you }); assert.equal(t.room.seats.length, 2, 'not yourself');
  a.do({ k: 'kick', who: b.last('welcome').you });
  assert.ok(b.last('bye')); assert.equal(t.room.seats.length, 1);
  b.do({ k: 'say', text: 'hello?' }); assert.equal(a.fx().length, 0);
});

test('a sofa screen is the host and holds no seat', () => {
  const t = table({ mode: 'sofa' }); const s = t.join('tv', { role: 'screen' }), p = t.join('p');
  assert.ok(s.last('room').r.host); assert.equal(p.last('room').r.host, false);
  assert.equal(t.room.seats.length, 1);
});

test('dropping out: a computer takes over, and the same person can come back', () => {
  const t = table(); const a = t.join('a', { name: 'Zed' }); t.join('b'); a.do({ k: 'start' });
  const { token, you } = a.last('welcome');
  t.room.leave('a'); t.run(4000); assert.equal(t.room.bots.has(you), false, 'wifi gets a moment');
  t.run(2000); assert.ok(t.room.bots.has(you));
  assert.ok(t.join('stranger', { token: 'guess' }).last('refused'));
  const again = t.join('a2', { token });
  assert.equal(again.last('welcome').you, you); assert.equal(again.last('state').s.me.id, you);
  t.run(1000); assert.equal(t.room.bots.has(you), false);
  const third = t.join('a3', { token }); assert.ok(again.last('bye')); assert.equal(third.last('welcome').you, you);
  t.room.leave('a2'); assert.equal(t.room.seats.find((s) => s.pid === you).cid, 'a3', 'the stale tab closing changes nothing');
});

test('leaving the lobby frees the stool after a while', () => {
  const t = table(); t.join('a'); t.join('b'); t.room.leave('b'); t.run(16000);
  assert.equal(t.room.seats.length, 1);
});

test('live hands and eyes reach everyone, about 15 times a second, and nonsense does not', () => {
  const t = table(); const a = t.join('a'), b = t.join('b'); const { you } = a.last('welcome');
  a.do({ k: 'pose', h: [1, 2, 0.5], g: [0, 1.9, 0], p: 'cover', v: 0.5 }); t.run(1000);
  assert.deepEqual(b.last('poses').p[you], [1, 2, 0.5, 0, 1.9, 0, POSES.indexOf('cover'), 0.5]);
  assert.ok(b.all('poses').length >= 8 && b.all('poses').length <= 20);
  for (const h of ['x', [1, 2], [NaN, 0, 0], [1, 2, '3'], null]) a.do({ k: 'pose', h, g: h, p: '__proto__', v: 'loud' });
  t.run(200); assert.deepEqual(b.last('poses').p[you], [1, 2, 0.5, 0, 1.9, 0, 0, 0]);
  a.do({ k: 'pose', h: [1e9, -1e9, 0], g: [0, 0, 0], p: 'rest', v: 9 }); t.run(100);
  assert.deepEqual(b.last('poses').p[you].slice(0, 2), [8, -8]);
});

test('chat is cleaned, rate limited and heard by the goose', () => {
  const t = table({ config: { events: { goose: { introSeconds: 0.1 } } } }); const a = t.join('a'), b = t.join('b');
  a.do({ k: 'say', text: `  hi\u0000${'x'.repeat(500)}` });
  const said = b.fx()[0]; assert.equal(said.text.length, 90); assert.equal(said.p, a.last('welcome').you);
  for (let i = 0; i < 50; i++) a.do({ k: 'say', text: 'spam' });
  assert.ok(b.fx().length <= 6);
  a.do({ k: 'start' }); t.run(6000);
  const m = t.room.match; m.startEvents(m.active, ['goose']); t.run(200);
  a.do({ k: 'say', text: 'hello goose' });
  assert.ok(m.goose.target); assert.ok(b.fx().some((f) => ['bite', 'gooseBroke'].includes(f.k)));
});

test('sofa goose: two people must agree who spoke', () => {
  const t = table({ mode: 'sofa' }); t.join('tv', { role: 'screen' });
  const [a, b, c] = ['a', 'b', 'c'].map((x) => t.join(x));
  t.room.handle('tv', { k: 'start' }); t.run(6000);
  const m = t.room.match; m.startEvents(m.active, ['goose']); m.goose.openAt = m.now; m.goose.nextBite = 0;
  const who = c.last('welcome').you;
  a.do({ k: 'accuse', who }); a.do({ k: 'accuse', who }); assert.equal(m.goose.target, null);
  b.do({ k: 'accuse', who }); assert.equal(m.goose.target, who);
});

test('voice setup messages reach only the person addressed', () => {
  const t = table(); const [a, b, c] = ['a', 'b', 'c'].map((x) => t.join(x));
  a.do({ k: 'rtc', to: b.last('welcome').you, d: { sdp: 1 } });
  assert.deepEqual(b.last('rtc'), { k: 'rtc', from: a.last('welcome').you, d: { sdp: 1 } });
  assert.equal(c.all('rtc').length, 0);
});

test('audience: viewers vote, the winner happens, players never see the options', () => {
  let picked = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const t = table({ mode: 'audience', seed }); const a = t.join('a'), v = t.join('v', { role: 'viewer' }), v2 = t.join('v2', { role: 'viewer' });
    a.do({ k: 'start' }); const m = t.room.match; m.deathPress = 99;
    t.until(() => m.phase === 'turn');
    const want = seed % 2, opt = v.last('state').s.vote.options;
    assert.equal(opt.length, 2); assert.notEqual(opt[0].id, opt[1].id);
    a.do({ k: 'vote', i: 1 - want }); v.do({ k: 'vote', i: want }); v2.do({ k: 'vote', i: want });
    assert.deepEqual(v.last('state').s.vote.tally[want], 2);
    if (!m.act(m.active.id, { t: 'press' })) continue;
    v.do({ k: 'vote', i: 1 - want });
    t.until(() => m.phase === 'event');
    assert.deepEqual(m.current.map((e) => e.id), [opt[want].id]); picked++;
    assert.equal(v.fx().filter((f) => f.k === 'voted').length, 1);
    assert.ok(!a.fx().some((f) => f.k === 'voted')); assert.ok(a.all('state').every((x) => !x.s.vote));
  }
  assert.ok(picked > 6);
});

test('audience plus Everything Twice: both options happen', () => {
  const t = table({ mode: 'audience' }); const a = t.join('a'); a.do({ k: 'start' }); const m = t.room.match;
  t.until(() => m.phase === 'turn'); m.twice = true; const o = [...m.vote.options]; m.act(m.active.id, { t: 'press' });
  t.until(() => m.phase === 'event'); assert.deepEqual(m.current.map((e) => e.id), o);
});

test('nobody is ever told a secret', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const t = table({ seed, mode: seed % 3 ? 'standard' : 'audience' });
    const cs = [t.join('a'), t.join('b'), t.join('tv', { role: 'screen' }), t.join('v', { role: 'viewer' })];
    cs[0].do({ k: 'setup', size: 6 }); cs[0].do({ k: 'start' });
    const m = t.room.match, tokens = Object.fromEntries(cs.map((c) => [c.id, c.last('welcome').token]));
    const seen = new Map(cs.map((c) => [c, 0]));
    for (const c of cs) c.got.length = 0;
    while (m.phase !== 'over') {
      t.room.tick(t.room.now + 100);
      if (m.phase === 'over') break;
      const secret = m.players.filter((p) => !p.snitched);
      for (const c of cs) {
        const you = t.room.clients.get(c.id).pid;
        for (const msg of c.got.splice(0)) {
          if (msg.k === 'poses') continue;
          const s = JSON.stringify(msg);
          for (const p of secret) if (p.id !== you) assert.ok(!s.includes(p.dare.text) || m.players.some((q) => (q.id === you || q.snitched) && q.dare.text === p.dare.text), `dare leaked in ${s}`);
          for (const [who, tok] of Object.entries(tokens)) if (tok && who !== c.id) assert.ok(!s.includes(tok), 'token leaked');
          assert.doesNotMatch(s, /deathPress|"real"|"token"|"piles"|"votes"/);
          if (msg.k === 'fx') for (const f of msg.f) { if (f.only) assert.equal(f.only, you); if (f.k === 'voted') assert.equal(c.id, 'v'); }
          if (c.id !== 'v') assert.doesNotMatch(s, /"vote"/);
          seen.set(c, seen.get(c) + 1);
        }
      }
    }
    for (const n of seen.values()) assert.ok(n > 50);
  }
});

test('hostile messages never throw and never change coins', () => {
  const t = table(); const a = t.join('a'), v = t.join('v', { role: 'viewer' }); t.join('b'); a.do({ k: 'start' }); t.until(() => t.room.match.phase === 'turn');
  const junk = [null, undefined, 0, '', 'x', [], {}, { t: 'x' }, -1, NaN, 1e308, '__proto__', 'constructor', { toString: null }, [[[]]]];
  const total = () => t.room.match.players.reduce((s, p) => s + p.coins, 0), before = total();
  for (const c of [a, v]) for (const k of ['act', 'pose', 'say', 'accuse', 'vote', 'react', 'rtc', 'me', 'setup', 'kick', 'ping', 'hello', '__proto__', 'nope']) for (const j of junk) {
    c.do({ k, a: j, h: j, g: j, p: j, v: j, text: j, who: j, i: j, e: j, to: j, d: j, name: j, char: j, size: j, mode: j, rules: j, t: 0 });
    c.do(j);
  }
  for (const what of ['cake', 'gravity', 'ducks', '__proto__']) for (const t2 of ['grab', 'give', 'offer', 'settle', 'lift', 'speak', 'constructor']) for (const j of junk) a.do({ k: 'act', a: { t: t2, what, i: j, to: j, n: j, id: j, ask: j } });
  assert.equal(total(), before);
  assert.equal({}.by, undefined);
  t.until(() => t.room.match.phase === 'over');
});

test('rematch and back to the lobby', () => {
  const t = table({ config: { death: { from: 2, to: 2 } } }); const a = t.join('a');
  a.do({ k: 'start' }); const first = t.room.match;
  a.do({ k: 'start' }); assert.equal(t.room.match, first, 'not in the middle of one');
  t.until(() => first.phase === 'over'); a.do({ k: 'start' }); assert.notEqual(t.room.match, first);
  a.do({ k: 'lobby' }); assert.equal(t.room.match, null); assert.equal(t.room.seats.length, 1);
});

test('thousands of random matches all finish with sane numbers', () => {
  const ended = new Set(), saw = new Set(), dares = new Set();
  for (let i = 0; i < 2000; i++) {
    const rng = seeded(1000 + i), n = 3 + (i % 4);
    const t = table({ seed: i, mode: i % 5 ? 'standard' : 'audience' });
    const room = t.room, fx = [];
    room.join('tv', (m) => { if (m.k === 'fx') fx.push(...m.f); }, { role: 'screen' });
    room.join('h', () => {}); // a person who mashes at random
    room.size = n; room.start();
    const m = room.match, me = room.clients.get('h').pid;
    let phase = '', since = 0, ticks = 0;
    while (m.phase !== 'over') {
      room.tick(room.now + 200);
      if (rng() < 0.2) {
        const to = m.players[Math.floor(rng() * n)].id;
        const c = [{ t: 'press', button: rng() < 0.5 ? 1 : 0 }, { t: 'pass' }, { t: 'lift' }, { t: 'speak' }, { t: 'grab', what: 'ducks' }, { t: 'grab', what: 'cake' }, { t: 'grab', what: 'gravity', i: Math.floor(rng() * 60) }, { t: 'give', to, n: 1 }, { t: 'offer', to, n: 3, ask: 'pass' }, { t: 'settle', id: m.offerId, pay: rng() < 0.5 }];
        room.handle('h', { k: 'act', a: c[Math.floor(rng() * c.length)] });
      }
      const key = m.phase + m.phaseAt;
      if (key !== phase) { phase = key; since = room.now; }
      if (room.now - since > 45000) throw new Error(`stuck in ${m.phase}, match ${i}`);
      for (const p of m.players) if (!(Number.isInteger(p.coins) && p.coins >= 0)) throw new Error(`coins ${p.coins} in match ${i}`);
      if (m.heat > 5 || m.heat < 0 || m.pot < m.heat + 1) throw new Error(`pot ${m.pot} at heat ${m.heat} in match ${i}`);
      if (++ticks > 50000) throw new Error(`match ${i} never ended`);
    }
    assert.ok(m.presses === m.deathPress && m.presses >= 18 && m.presses <= 24);
    assert.equal(fx.filter((f) => f.k === 'press').length, m.presses);
    assert.equal(fx.filter((f) => f.k === 'death').length, 1);
    const top = Math.max(...Object.values(m.result.coins));
    assert.ok(m.result.winners.length && m.result.winners.every((w) => m.result.coins[w] === top));
    assert.ok(m.player(me));
    ended.add(m.presses); for (const f of fx) if (f.k === 'event') saw.add(f.id); for (const p of m.players) dares.add(p.dare.id);
  }
  assert.equal(ended.size, 7); assert.equal(saw.size, Object.keys(EVENTS).length); assert.equal(dares.size, Object.keys(DARES).length);
});
