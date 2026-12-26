// The deck. `run(m, p)` applies the rules for event `e` when player p presses.
// It returns { seconds, data } and may put longer-lived things on m.fx.
export const TIERS = ['kind', 'odd', 'cruel', 'disaster'];

const sec = (s) => s * 1000;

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
  voices: { tier: 1, name: 'Voice swap', text: () => 'Everyone sounds like their neighbour for a lap.', run(m, p, e) {
    m.lap.voices = Math.round(e.cfg.laps * m.players.length);
  } },
  twobuttons: { tier: 1, name: 'Two buttons', text: () => 'A second button appears. One of them is fake.', run(m, p, e) {
    m.lap.twobuttons = Math.round(e.cfg.laps * m.players.length);
  } },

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
};
for (const [id, e] of Object.entries(EVENTS)) e.id = id;
export const EVENT_IDS = Object.keys(EVENTS);
