// The deck. `run(m, p)` applies the rules for event `e` when player p presses.
// It returns how many seconds the event lasts (or nothing, for the number in the config).
// For something that lands part way through, set e.dueAt and put it in `due(m, p, e)`.
export const TIERS = ['kind', 'odd', 'cruel', 'disaster'];

const sec = (s) => s * 1000;
/** Something that changes the room for a lap: a turn each, unless the config says otherwise. */
const lapOf = (key) => (m, p, e) => { m.lap[key] = Math.round(e.cfg.laps * m.players.length); };

export const EVENTS = {
  // ---- kind
  payday: { tier: 0, name: 'Payday', text: (n, c) => `Everyone gets ${c.coins} coins.`, run(m) {
    for (const q of m.players) m.gain(q, m.c.events.payday.coins, 'payday');
  } },
  cake: { tier: 0, name: 'Cake', text: (n, c) => `First to grab it gets ${c.coins} coins.`, run(m, p, e) {
    const a = m.rng() * Math.PI * 2;
    e.data = { x: Math.cos(a) * 1.05, z: Math.sin(a) * 0.95, openAt: m.now + sec(e.cfg.landSeconds) };
  } },
  umbrella: { tier: 0, name: 'Umbrella', text: (n) => `${n} ignores the next cruel event that hits them.`, run(m, p) { p.umbrella = true; } },
  refund: { tier: 0, name: 'Refund', text: (n) => `${n} gets back the last coin they lost.`, run(m, p, e) {
    e.data = { hadLoss: p.lost > 0 };
    m.gain(p, e.cfg.coins, 'refund');
  } },
  ducks: { tier: 0, name: 'Duck flood', text: (n, c) => `Find the pink duck for ${c.coins} coins.`, run(m, p, e) {
    const a = m.rng() * Math.PI * 2, r = 1.1 + m.rng() * 0.55;
    e.data = { seed: Math.floor(m.rng() * 1e9), x: Math.cos(a) * r, z: Math.sin(a) * r, openAt: m.now + sec(e.cfg.landSeconds) };
  } },
  disco: { tier: 0, name: 'Emergency disco', text: (n, c) => `Dance! The busiest dancer gets ${c.coins} coins.`, run(m, p, e) {
    e.data = { openAt: m.now + sec(e.cfg.landSeconds), moves: Object.fromEntries(m.players.map((q) => [q.id, 0])) };
    e.taps = {};
    e.dueAt = e.data.closeAt = e.data.openAt + sec(e.cfg.danceSeconds);
    return e.cfg.danceSeconds + e.cfg.seconds;
  }, due(m, p, e) {
    const best = Math.max(...Object.values(e.data.moves));
    e.data.won = best > 0 ? m.players.filter((q) => e.data.moves[q.id] === best).map((q) => q.id) : [];
    for (const id of e.data.won) m.gain(m.player(id), e.cfg.coins, 'disco');
    m.emit('danceWin', { won: e.data.won });
  } },
  toast: { tier: 0, name: 'Toast', text: (n, c) => `A slice for everyone, with 0 to ${c.maxCoins} coins on it.`, run(m, p, e) {
    e.data = { slices: Object.fromEntries(m.players.map((q) => [q.id, Math.floor(m.rng() * (e.cfg.maxCoins + 1))])) };
    e.dueAt = m.now + sec(e.cfg.popSeconds);
    e.data.popAt = e.dueAt;
  }, due(m, p, e) {
    m.emit('toastPop');
    for (const q of m.players) m.gain(q, e.data.slices[q.id], 'toast');
  } },

  // ---- odd
  chairs: { tier: 1, name: 'Musical chairs', text: () => 'Everyone moves one seat left. The coins stay where they are.', run(m, p, e) {
    const n = m.players.length;
    const coins = m.bySeat().map((q) => q.coins);
    e.data = { from: m.players.map((q) => q.seat) };
    for (const q of m.players) { q.seat = (q.seat + 1) % n; q.coins = coins[q.seat]; }
  } },
  gravity: { tier: 1, name: 'Gravity off', text: () => 'Coins float. Keep what you catch.', run(m, p, e) {
    const coins = [];
    for (const q of m.players) {
      if (q.missing) continue;
      for (let i = 0; i < q.coins; i++) coins.push({ s: q.seat, by: null });
      q.coins = 0;
    }
    e.data = { seed: Math.floor(m.rng() * 1e9), coins, openAt: m.now + sec(e.cfg.landSeconds) };
    e.catches = {};
  } },
  lights: { tier: 1, name: 'Lights out', text: () => 'One lap in the dark. You only see eyes.', run(m, p, e) {
    m.lap.lights = Math.round(e.cfg.laps * m.players.length);
  } },
  twobuttons: { tier: 1, name: 'Two buttons', text: () => 'A second button appears. One of them is fake.', run(m, p, e) {
    m.lap.twobuttons = Math.round(e.cfg.laps * m.players.length);
  } },
  horse: { tier: 1, name: 'Horse', text: () => 'There is a horse now.', run: lapOf('horse') },
  kevin: { tier: 1, name: 'Kevin', text: () => 'Everybody is called Kevin for one lap.', run: lapOf('kevin') },
  upside: { tier: 1, name: 'Wrong way up', text: () => 'The room is upside down for one lap.', run: lapOf('upside') },
  bighead: { tier: 1, name: 'Big heads', text: () => 'All heads are enormous for one lap. This helps nobody.', run: lapOf('bighead') },
  pigeon: { tier: 1, name: 'Pigeon in charge', text: () => 'A pigeon takes the next turn. It has no plan.', run(m) { m.pigeon = true; } },

  // ---- cruel
  bill: { tier: 2, name: 'The bill', self: true, text: (n, c) => `${n} pays ${c.coinsEach} coins to each neighbour.`, run(m, p, e) {
    const n = m.players.length, seats = m.bySeat();
    e.data = { to: [] };
    for (const d of [1, n - 1]) {
      const q = seats[(p.seat + d) % n];
      e.data.to.push([q.id, m.move(p, q, e.cfg.coinsEach, 'bill')]);
    }
  } },
  trapdoor: { tier: 2, name: 'Trapdoor', self: true, text: (n) => `${n} drops through the floor and misses a turn.`, run(m, p, e) {
    p.missing = e.cfg.turns;
  } },
  snitch: { tier: 2, name: 'Snitch', self: true, text: (n) => `${n}'s secret dare is read out loud.`, run(m, p, e) {
    p.snitched = true;
    e.data = { dare: p.dare?.text ?? 'No dare at all. How suspicious.' };
  } },
  tiny: { tier: 2, name: 'Tiny', self: true, text: (n) => `${n} shrinks. Someone has to lift them up to press.`, run(m, p, e) {
    p.tiny = e.cfg.turns;
  } },
  goose: { tier: 2, name: 'The goose', text: () => 'It robs whoever speaks.', run(m, p, e) {
    m.goose = { has: 0, openAt: m.now + sec(e.cfg.introSeconds), until: m.now + sec(e.cfg.introSeconds + e.cfg.staySeconds), nextBite: 0, target: null };
    return e.cfg.introSeconds;
  } },
  pie: { tier: 2, name: 'Custard pie', self: true, text: (n) => `${n} plays their next turn with a face full of custard.`, run(m, p, e) { p.pied = e.cfg.turns; } },
  sneeze: { tier: 2, name: 'The sneeze', self: true, text: (n, c) => `${n} is about to sneeze up to ${c.coins} coins over everyone.`, run(m, p, e) {
    e.dueAt = m.now + sec(e.cfg.sniffSeconds);
    e.data = { blowAt: e.dueAt };
  }, due(m, p, e) {
    const others = m.players.filter((q) => q !== p);
    m.emit('achoo', { p: p.id });
    for (let i = Math.min(p.coins, e.cfg.coins); i > 0; i--) m.move(p, m.pick(others), 1, 'sneeze');
  } },
  chicken: { tier: 2, name: 'Chicken', self: true, text: (n, c) => `${n} is a chicken for ${c.turns} turns. Chicken feed costs ${c.coins} coins.`, run(m, p, e) {
    p.chicken = e.cfg.turns;
    m.lose(p, e.cfg.coins, 'feed');
  } },
  potato: { tier: 2, name: 'Hot potato', text: (n, c) => `Throw it! Whoever has it when it blows loses ${c.coins} coins.`, run(m, p, e) {
    const [lo, hi] = e.cfg.fuseSeconds, intro = e.cfg.landSeconds;
    // Only the referee knows how long the fuse is. Players see the longest it could be.
    e.dueAt = m.now + sec(intro + lo + m.rng() * (hi - lo));
    e.data = { by: p.id, from: null, tossedAt: m.now, liveAt: m.now + sec(intro), tosses: 0, boom: false };
    return intro + hi + e.cfg.seconds;
  }, due(m, p, e) {
    const q = m.player(e.data.by);
    e.data.boom = true; e.data.boomAt = m.now;
    m.emit('boom', { p: q.id });
    if (q.umbrella) { q.umbrella = false; m.emit('umbrella', { p: q.id, id: 'potato' }); } else m.lose(q, e.cfg.coins, 'potato');
    m.endEvent(e, e.cfg.seconds);
  } },

  // ---- disaster
  tax: { tier: 3, name: 'Tax day', text: () => 'The richest player loses half their coins.', run(m, p, e) {
    const top = Math.max(...m.players.map((q) => q.coins));
    const hit = m.players.filter((q) => q.coins === top && top > 0);
    e.data = { hit: hit.map((q) => q.id) };
    for (const q of hit) m.lose(q, Math.floor(q.coins * e.cfg.loseFraction), 'tax');
  } },
  water: { tier: 3, name: 'Rising water', text: (n, c) => `No passing until the button is pressed ${c.presses} times.`, run(m, p, e) { m.water = e.cfg.presses; } },
  robin: { tier: 3, name: 'Robin Hood', text: () => 'First and last place swap coins.', run(m, p, e) {
    const s = [...m.players].sort((a, b) => b.coins - a.coins || a.seat - b.seat);
    const hi = s[0], lo = s.at(-1);
    e.data = { hi: hi.id, lo: lo.id };
    const d = hi.coins - lo.coins;
    if (d > 0) m.move(hi, lo, d, 'robin');
  } },
  hotseat: { tier: 3, name: 'Hot seat', text: (n) => `${n} presses again right now, at five lamps.`, run(m) { m.hot = true; } },
  twice: { tier: 3, name: 'Everything twice', text: () => 'The next two events both happen at once.', run(m) { m.twice = true; } },
  cow: { tier: 3, name: 'Falling cow', text: (n, c) => `A cow lands on somebody. They lose ${c.coins} coins.`, run(m, p, e) {
    const here = m.players.filter((q) => !q.missing);
    e.dueAt = m.now + sec(e.cfg.fallSeconds);
    e.data = { hit: m.pick(here.length ? here : m.players).id, landAt: e.dueAt };
  }, due(m, p, e) {
    m.emit('cowLand', { p: e.data.hit });
    m.lose(m.player(e.data.hit), e.cfg.coins, 'cow');
  } },
  soup: { tier: 3, name: 'Coin soup', text: () => 'All coins go in the soup. Everybody gets an equal bowl.', run(m, p, e) {
    e.dueAt = m.now + sec(e.cfg.stirSeconds);
    e.data = { serveAt: e.dueAt };
  }, due(m, p, e) {
    const all = m.players.reduce((a, q) => a + q.coins, 0), each = Math.floor(all / m.players.length);
    e.data.each = each;
    m.emit('soupServed', { each });
    for (const q of m.players) { const d = each - q.coins; if (d > 0) m.gain(q, d, 'soup'); else m.lose(q, -d, 'soup'); }
    m.pot += all - each * m.players.length; // the crumbs
  } },
  blackhole: { tier: 3, name: 'Black hole', text: (n, c) => `It eats ${c.coinsEach} coins from everyone, then burps them all at one person.`, run(m, p, e) {
    e.dueAt = m.now + sec(e.cfg.burpSeconds);
    e.data = { ate: 0, burpAt: e.dueAt };
    for (const q of m.players) e.data.ate += m.lose(q, e.cfg.coinsEach, 'blackhole');
  }, due(m, p, e) {
    const q = m.pick(m.players);
    e.data.to = q.id;
    m.emit('burp', { p: q.id, n: e.data.ate });
    m.gain(q, e.data.ate, 'burp');
  } },
};
for (const [id, e] of Object.entries(EVENTS)) e.id = id;
export const EVENT_IDS = Object.keys(EVENTS);
