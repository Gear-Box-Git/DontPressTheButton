// The referee. Pure rules, no clocks of its own, no network and no graphics, so the
// same file runs on the server, in the browser and thousands of times in tests.
// Feed it the time with tick(now) and requests with act(playerId, action).
// Everything visible that happens is pushed onto `out` as small messages.
import { EVENTS, EVENT_IDS, TIERS } from './events.js';
import { DARES, DARE_IDS } from './dares.js';

const sec = (s) => s * 1000;
const int = (v) => (Number.isInteger(v) ? v : NaN);

export class Match {
  /** players: [{ id, name, char, bot }] in seat order */
  constructor({ players, config, now = 0, rng = Math.random, audience = false }) {
    this.c = config;
    this.rng = rng;
    this.now = now;
    this.audience = audience;
    this.lamps = config.odds.length - 1;
    this.out = [];
    this.players = players.map((p, i) => ({
      id: p.id, name: p.name, char: p.char, bot: !!p.bot, seat: i,
      coins: config.coins.start, lost: 0, umbrella: false, missing: 0, tiny: 0, pied: 0, chicken: 0, snitched: false,
      dare: null, presses: 0, passes: 0,
    }));
    this.heat = 0;
    this.pot = config.coins.potStart;
    this.presses = 0;
    const { from, to } = config.death;
    this.deathPress = from + Math.floor(rng() * (to - from + 1));
    this.killer = null;
    this.lap = { lights: 0, twobuttons: 0, horse: 0, kevin: 0, upside: 0, bighead: 0 };
    this.pigeon = false; // waiting for the next turn
    this.water = 0;
    this.goose = null;
    this.twice = false;
    this.hot = false;
    this.current = []; // events resolving right now
    this.offers = [];
    this.offerId = 0;
    this.vote = null;
    this.piles = [[], [], [], []];
    this.history = [];
    this.dealDares();
    this.turn = Math.floor(rng() * this.players.length); // index into players
    this.t = null; // details of the turn in progress
    this.setPhase('intro', 5);
  }

  // ---- lookups
  player(id) { return this.players.find((p) => p.id === id); }
  bySeat() { return [...this.players].sort((a, b) => a.seat - b.seat); }
  /** What the table calls somebody at the moment. */
  nameOf(p) { return this.lap.kevin > 0 ? 'Kevin' : p.name; }
  pick(list) { return list[Math.floor(this.rng() * list.length)]; }
  get active() { return this.players[this.turn]; }
  get mustPress() { return this.heat >= this.lamps || this.water > 0; }
  get buttons() { return this.lap.twobuttons > 0 ? 2 : 1; }

  emit(k, data = {}) { this.out.push({ k, ...data }); }
  drain() { const o = this.out; this.out = []; return o; }
  setPhase(phase, seconds) {
    this.phase = phase;
    this.phaseAt = this.now;
    this.phaseEnds = this.now + sec(seconds);
    this.dirty = true;
  }

  // ---- coins
  gain(p, n, why) {
    if (n <= 0) return 0;
    p.coins += n;
    this.emit('coins', { p: p.id, d: n, why });
    this.dirty = true;
    return n;
  }
  lose(p, n, why) {
    n = Math.min(n, p.coins);
    if (n <= 0) return 0;
    p.coins -= n; p.lost += n;
    this.emit('coins', { p: p.id, d: -n, why });
    this.dirty = true;
    return n;
  }
  move(from, to, n, why) {
    n = Math.min(n, from.coins);
    if (n <= 0) return 0;
    from.coins -= n; from.lost += n; to.coins += n;
    this.emit('move', { from: from.id, to: to.id, n, why });
    this.dirty = true;
    return n;
  }

  // ---- dares
  dealDares() {
    const bag = this.shuffle([...DARE_IDS]);
    for (const p of this.players) {
      const id = bag.pop();
      const s = DARES[id].make ? DARES[id].make(this, p) : {};
      p.dare = { id, s, text: DARES[id].text(s, this) };
    }
  }
  dareHook(hook, ...args) {
    for (const p of this.players) {
      const d = p.dare, def = d && DARES[d.id];
      if (!def || d.s.done || d.s.failed) continue;
      def[hook]?.(d.s, this, p, ...args);
      if (d.s.done) { this.emit('dareDone', { only: p.id }); this.dirty = true; }
    }
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---- turns
  startTurn(p, { hot = false } = {}) {
    this.turn = this.players.indexOf(p);
    this.t = { hot, hover: 0, over: false, lifted: null, real: this.buttons > 1 ? Math.floor(this.rng() * 2) : 0 };
    this.current = [];
    this.vote = this.audience ? { options: this.drawTwo(), votes: {} } : null;
    this.setPhase('turn', this.c.turn.seconds);
    if (this.pigeon) {
      this.pigeon = false;
      const [lo, hi] = this.c.events.pigeon.decides;
      this.t.pigeonAt = this.now + sec(this.c.turn.seconds * (lo + this.rng() * (hi - lo)));
    }
    this.emit('turn', { p: p.id, must: this.mustPress, hot, pigeon: !!this.t.pigeonAt });
  }

  nextTurn() {
    if (this.hot) {
      this.hot = false;
      this.heat = this.lamps;
      this.pot = Math.max(this.pot, this.c.coins.potStart + this.lamps * this.c.coins.perPass);
      if (!this.active.missing) return this.startTurn(this.active, { hot: true });
      // The hot seat is empty because its owner is in the basement. Next!
    }
    const seats = this.bySeat();
    let seat = this.active.seat;
    for (let i = 0; i < seats.length * 3; i++) {
      seat = (seat + 1) % seats.length;
      const p = seats[seat];
      if (!p.missing) return this.startTurn(p);
      p.missing--;
      if (!p.missing) this.emit('climb', { p: p.id });
      this.emit('skipped', { p: p.id });
    }
    throw new Error('nobody left at the table');
  }

  endTurn(kind, extra = {}) {
    const p = this.active;
    const info = {
      p, kind, heat: this.heat, press: this.presses + (kind === 'press' ? 1 : 0),
      left: Math.max(0, (this.phaseEnds - this.now) / 1000), hover: this.t.hover, ...extra,
    };
    this.history.push({ p: p.id, kind, heat: this.heat });
    this.dareHook('turn', info);
    if (p.tiny && --p.tiny === 0) this.emit('regrow', { p: p.id });
    if (kind === 'press' && p.tiny) { p.tiny = 0; this.emit('regrow', { p: p.id }); }
    for (const k of ['pied', 'chicken']) if (p[k] && --p[k] === 0) this.emit('cured', { p: p.id, what: k });
    for (const k of Object.keys(this.lap)) {
      if (this.lap[k] > 0 && --this.lap[k] === 0) this.emit('lapEnd', { what: k });
    }
    for (const o of this.offers) {
      if (o.to !== p.id || o.status !== 'open') continue;
      const did = kind === 'press' ? 'press' : 'pass';
      if (kind !== 'fake' && did === o.ask) { o.status = 'due'; o.dueAt = this.now + sec(this.c.deals.settleSeconds); this.emit('due', { offer: o.id, from: o.from, to: o.to, n: o.n }); }
      else o.status = 'void';
    }
  }

  pass(p, timedOut) {
    const { perPass } = this.c.coins;
    if (timedOut) this.lose(p, perPass, 'clock');
    p.passes++;
    this.endTurn(timedOut ? 'timeout' : 'pass');
    this.pot += perPass;
    this.heat = Math.min(this.lamps, this.heat + 1);
    this.emit('pass', { p: p.id, timedOut, heat: this.heat, pot: this.pot });
    this.setPhase('gap', this.c.turn.gapSeconds);
  }

  /** The pigeon has walked about, and now it has made a decision. */
  peck() {
    const press = this.mustPress || this.rng() < this.c.events.pigeon.pressChance;
    this.t.pigeonAt = 0;
    this.emit('peck', { p: this.active.id, press });
    if (press) this.press(this.active, Math.floor(this.rng() * this.buttons), true, true);
    else this.pass(this.active, false);
  }

  press(p, button, forced = false, pigeon = false) {
    if (this.buttons > 1 && button !== this.t.real) {
      const n = this.lose(p, this.c.events.twobuttons.fakeCost, 'fake');
      this.endTurn('fake');
      this.pot += n;
      this.emit('fake', { p: p.id, button, pigeon });
      this.setPhase('gap', 2.6);
      return;
    }
    const pot = this.pot, heat = this.heat;
    this.endTurn('press', { forced });
    this.presses++;
    p.presses++;
    this.emit('press', { p: p.id, button, forced, pigeon, heat, pot, count: this.presses });
    this.gain(p, pot, 'pot');
    this.pressHeat = heat;
    this.pot = this.c.coins.potStart;
    this.heat = 0;
    if (this.water > 0 && --this.water === 0) this.emit('waterEnd');
    this.setPhase('pressed', this.c.turn.suspenseSeconds);
  }

  // ---- events
  enabled(id) { return EVENTS[id] && !this.c.events.disabled.includes(id); }

  /** Draw like index cards: roll for a pile, take its top card, reshuffle when empty. */
  draw(heat, not = []) {
    const tiers = TIERS.map((_, t) => EVENT_IDS.filter((id) => EVENTS[id].tier === t && this.enabled(id) && !not.includes(id)));
    const odds = this.c.odds[Math.min(heat, this.lamps)].map((w, t) => (tiers[t].length ? w : 0));
    let total = odds.reduce((a, b) => a + b, 0);
    if (!total) { tiers.forEach((l, t) => { odds[t] = l.length ? 1 : 0; }); total = odds.reduce((a, b) => a + b, 0); }
    if (!total) return null;
    let r = this.rng() * total, t = 0;
    while (t < odds.length - 1 && r >= odds[t]) r -= odds[t++];
    while (!odds[t]) t--; // only reachable through rounding
    let i = this.piles[t].findIndex((id) => tiers[t].includes(id));
    if (i < 0) { this.piles[t] = this.shuffle(EVENT_IDS.filter((id) => EVENTS[id].tier === t && this.enabled(id))); i = this.piles[t].findIndex((id) => tiers[t].includes(id)); }
    return this.piles[t].splice(i, 1)[0];
  }
  drawTwo() {
    const no = this.twice ? ['twice'] : [];
    const a = this.draw(this.heat, no), b = this.draw(this.heat, [...no, a]);
    return [a, b].filter(Boolean);
  }
  castVote(voter, i) {
    if (!this.vote || this.phase !== 'turn' || !this.vote.options[i]) return false;
    this.vote.votes[voter] = i;
    return true;
  }
  tally() {
    const n = this.vote.options.map(() => 0);
    for (const v of Object.values(this.vote.votes)) n[v]++;
    return n;
  }

  runEvents() {
    const p = this.active;
    let ids;
    if (this.vote) {
      const n = this.tally();
      const win = n[1] > n[0] || (n[1] === n[0] && n[0] > 0 && this.rng() < 0.5) ? 1 : 0;
      ids = this.twice ? this.vote.options : [this.vote.options[win]];
      this.emit('voted', { options: this.vote.options, tally: n, win });
    } else if (this.twice) {
      const a = this.draw(this.pressHeat, ['twice']);
      ids = [a, this.draw(this.pressHeat, ['twice', a])];
    } else ids = [this.draw(this.pressHeat)];
    this.twice = false;
    this.startEvents(p, ids.filter(Boolean));
  }

  startEvents(p, ids) {
    this.current = [];
    let ends = this.now + 500;
    for (const id of ids) {
      const def = EVENTS[id];
      const cfg = this.c.events[id];
      const e = { id, p: p.id, at: this.now, cfg, data: {} };
      this.emit('event', { id, p: p.id, tier: def.tier });
      if (def.self && p.umbrella) {
        p.umbrella = false;
        e.blocked = true;
        e.until = this.now + sec(4);
        this.emit('umbrella', { p: p.id, id });
      } else {
        const s = def.run(this, p, e) ?? cfg.seconds;
        e.until = this.now + sec(s) + (e.data.openAt ? e.data.openAt - this.now : 0);
        if (e.dueAt) e.until = Math.max(e.until, e.dueAt + 500); // however the config is set, the second half happens
      }
      ends = Math.max(ends, e.until);
      this.current.push(e);
    }
    this.phase = 'event';
    this.phaseAt = this.now;
    this.phaseEnds = ends;
    this.dirty = true;
  }

  /** Finish an event `seconds` from now, whatever was planned. */
  endEvent(e, seconds) {
    e.until = this.now + sec(seconds);
    this.phaseEnds = Math.max(this.now + 500, ...this.current.map((x) => x.until));
    this.dirty = true;
  }
  /** Throw the hot potato to somebody, or to anybody if `to` makes no sense. */
  toss(p, to) {
    const e = this.current.find((x) => x.id === 'potato' && !x.blocked), d = e?.data;
    if (!d || d.boom || d.by !== p.id || this.now < d.liveAt || (d.from && this.now < d.tossedAt + sec(e.cfg.holdSeconds))) return false;
    const others = this.players.filter((q) => q !== p && !q.missing);
    if (!others.length) return false;
    const q = others.find((x) => x.id === to) ?? this.pick(others);
    Object.assign(d, { from: p.id, by: q.id, tossedAt: this.now, tosses: d.tosses + 1 });
    this.emit('toss', { p: p.id, to: q.id });
    this.dirty = true;
    return true;
  }

  grab(p, what, i) {
    const e = this.current.find((x) => x.id === what && !x.blocked);
    if (!e || p.missing || this.now < e.data.openAt || this.now > e.until) return false;
    if (what === 'cake' || what === 'ducks') {
      if (e.data.by) return false;
      e.data.by = p.id;
      this.emit('grabbed', { p: p.id, what });
      this.gain(p, e.cfg.coins, what);
      this.dareHook('grab', what, p);
      e.until = this.now + sec(2.5);
      this.phaseEnds = Math.max(this.now + 500, ...this.current.map((x) => x.until));
      return true;
    }
    if (what === 'disco') {
      if (this.now >= e.data.closeAt) return false;
      const w = (e.taps[p.id] ||= []);
      while (w.length && w[0] < this.now - 1000) w.shift();
      if (w.length >= e.cfg.maxMovesPerSecond) return false;
      w.push(this.now);
      e.data.moves[p.id]++;
      this.dirty = true;
      return true;
    }
    if (what === 'gravity') {
      const coin = e.data.coins[int(i)];
      if (!coin || coin.by) return false;
      const w = (e.catches[p.id] ||= []);
      while (w.length && w[0] < this.now - 1000) w.shift();
      if (w.length >= e.cfg.maxCatchesPerSecond) return false;
      w.push(this.now);
      coin.by = p.id;
      p.coins++;
      this.emit('caught', { p: p.id, i });
      if (e.data.coins.every((c) => c.by)) { e.until = this.now + 1200; this.phaseEnds = Math.max(...this.current.map((x) => x.until)); }
      this.dirty = true;
      return true;
    }
    return false;
  }

  // ---- goose
  gooseHere() { return this.goose && this.now >= this.goose.openAt; }
  spoke(p) {
    const g = this.goose;
    if (!this.gooseHere() || p.missing || this.now < g.nextBite || g.has >= this.c.events.goose.coins) return false;
    g.nextBite = this.now + sec(this.c.events.goose.cooldownSeconds);
    g.target = p.id;
    this.dirty = true;
    if (p.umbrella) { p.umbrella = false; this.emit('umbrella', { p: p.id, id: 'goose' }); return true; }
    if (!p.coins) { this.emit('gooseBroke', { p: p.id }); return true; }
    this.lose(p, 1, 'goose');
    g.has++;
    this.emit('bite', { p: p.id, has: g.has });
    if (g.has >= this.c.events.goose.coins) g.until = this.now + 2200;
    return true;
  }

  // ---- requests from players. Returns true when something happened.
  act(id, a) {
    const p = this.player(id);
    if (!p || !a || this.phase === 'over' || this.phase === 'dying') return false;
    const mine = this.phase === 'turn' && this.active === p && !this.t.pigeonAt; // hands off, the pigeon has it
    switch (a.t) {
      case 'press':
        if (!mine || (p.tiny && !this.t.lifted)) return false;
        this.press(p, this.buttons > 1 ? (a.button === 1 ? 1 : 0) : 0);
        return true;
      case 'pass':
        if (!mine || this.mustPress) return false;
        this.pass(p, false);
        return true;
      case 'lift':
        if (this.phase !== 'turn' || this.active === p || this.t.pigeonAt || !this.active.tiny || this.t.lifted || p.missing || p.tiny) return false;
        this.t.lifted = p.id;
        this.emit('lift', { p: this.active.id, by: p.id });
        this.dirty = true;
        return true;
      case 'grab': return this.grab(p, a.what, a.i);
      case 'toss': return this.toss(p, a.to);
      case 'speak': return this.spoke(p);
      case 'give': {
        const to = this.player(a.to), n = int(a.n);
        if (!to || to === p || !(n >= 1 && n <= this.c.deals.maxCoins) || p.coins < n) return false;
        this.give(p, to, n);
        return true;
      }
      case 'offer': {
        const to = this.player(a.to), n = int(a.n);
        if (!to || to === p || !(n >= 1 && n <= this.c.deals.maxCoins) || !['press', 'pass'].includes(a.ask)) return false;
        this.offers = this.offers.filter((o) => !(o.from === p.id && o.to === to.id && o.status === 'open'));
        this.offers.push({ id: ++this.offerId, from: p.id, to: to.id, n, ask: a.ask, status: 'open' });
        this.emit('offer', { from: p.id, to: to.id, n, ask: a.ask });
        this.dirty = true;
        return true;
      }
      case 'settle': {
        const o = this.offers.find((x) => x.id === a.id && x.from === p.id && x.status === 'due');
        if (!o) return false;
        this.settle(o, !!a.pay);
        return true;
      }
      default: return false;
    }
  }
  give(p, to, n) {
    // A gift is not a loss, so Refund does not count it.
    p.coins -= n; to.coins += n;
    this.emit('move', { from: p.id, to: to.id, n, why: 'gift' });
    this.dareHook('give', p, to, n);
    this.dirty = true;
  }
  settle(o, pay) {
    const from = this.player(o.from), to = this.player(o.to);
    if (pay && from.coins > 0) {
      o.status = 'kept';
      this.give(from, to, Math.min(o.n, from.coins));
      this.emit('kept', { from: from.id, to: to.id });
    } else {
      o.status = 'broken';
      this.emit('welch', { from: from.id, to: to.id, n: o.n });
      this.dareHook('welch', from);
    }
    this.dirty = true;
  }

  // ---- the clock
  tick(now) {
    const dt = Math.max(0, now - this.now);
    this.now = now;
    if (this.phase === 'over') return;
    if (this.phase === 'turn' && this.t.over) this.t.hover += dt / 1000;
    for (const o of this.offers) if (o.status === 'due' && now >= o.dueAt) this.settle(o, false);
    this.offers = this.offers.filter((o) => o.status === 'open' || o.status === 'due');
    if (this.goose && now >= this.goose.until) { this.emit('gooseLeaves', { has: this.goose.has }); this.goose = null; this.dirty = true; }
    for (const e of this.current) {
      if (e.id === 'potato' && e.dueAt && this.player(e.data.by).missing) { // it does not go down the trapdoor with you
        const up = this.players.filter((q) => !q.missing);
        if (up.length) { Object.assign(e.data, { from: e.data.by, by: this.pick(up).id, tossedAt: now }); this.emit('toss', { p: e.data.from, to: e.data.by }); this.dirty = true; }
      }
      if (!e.dueAt || now < e.dueAt) continue;
      e.dueAt = 0;
      EVENTS[e.id].due(this, this.player(e.p), e);
      this.dirty = true;
    }
    if (this.phase === 'turn' && this.t.pigeonAt && now >= this.t.pigeonAt) return this.peck();
    if (now < this.phaseEnds) return;
    switch (this.phase) {
      case 'intro': return this.startTurn(this.active);
      case 'turn':
        // No passing allowed and no decision made: the button decides.
        if (this.mustPress) return this.press(this.active, this.t.real, true);
        return this.pass(this.active, true);
      case 'gap': return this.nextTurn();
      case 'pressed':
        if (this.presses >= this.deathPress) return this.die();
        return this.runEvents();
      case 'event': {
        const g = this.current.find((e) => e.id === 'gravity');
        if (g) this.emit('gravityEnd', { lost: g.data.coins.filter((c) => !c.by).length });
        this.current = [];
        return this.nextTurn();
      }
      case 'dying': return this.finish();
    }
  }

  die() {
    const p = this.active;
    this.killer = p.id;
    this.goose = null;
    this.water = 0;
    this.pigeon = false;
    for (const q of this.players) q.pied = q.chicken = 0;
    for (const k of Object.keys(this.lap)) this.lap[k] = 0;
    for (const o of this.offers) if (o.status === 'due') this.settle(o, false);
    this.offers = [];
    const n = this.lose(p, Math.floor(p.coins * this.c.death.loseFraction), 'death');
    this.emit('death', { p: p.id, lost: n, count: this.presses });
    this.setPhase('dying', this.c.death.seconds);
  }

  finish() {
    const before = Object.fromEntries(this.players.map((p) => [p.id, p.coins]));
    // Judge every dare against the coins as they stood when the button died, then pay.
    const done = this.players.map((p) => {
      const { id, s } = p.dare;
      return !s.failed && (!!s.done || !!DARES[id].end?.(s, this, p));
    });
    this.players.forEach((p, i) => { p.dare.won = done[i]; if (done[i]) p.coins += this.c.coins.dare; });
    const top = Math.max(...this.players.map((p) => p.coins));
    this.result = {
      killer: this.killer, press: this.presses, before,
      dares: this.players.map((p) => ({ p: p.id, text: p.dare.text, won: p.dare.won })),
      coins: Object.fromEntries(this.players.map((p) => [p.id, p.coins])),
      winners: this.players.filter((p) => p.coins === top).map((p) => p.id),
      stats: this.players.map((p) => ({ p: p.id, presses: p.presses, passes: p.passes })),
    };
    this.emit('over', { winners: this.result.winners });
    this.setPhase('over', 0);
  }

  /** What one person is allowed to know. id is null for screens and viewers. */
  view(id = null, { viewer = false } = {}) {
    const dark = this.lap.lights > 0;
    const v = {
      now: this.now, phase: this.phase, phaseAt: this.phaseAt, phaseEnds: this.phaseEnds,
      turn: this.active.id, heat: this.heat, pot: this.pot, lamps: this.lamps, presses: this.presses,
      mustPress: this.mustPress, buttons: this.buttons, lap: { ...this.lap }, water: this.water, twice: this.twice,
      danger: this.presses + 1 >= this.c.death.from,
      potIfPass: this.pot + this.c.coins.perPass, perPass: this.c.coins.perPass,
      hot: !!this.t?.hot, lifted: this.t?.lifted ?? null,
      pigeon: this.phase === 'turn' && !!this.t?.pigeonAt, pigeonNext: this.pigeon,
      goose: this.goose && { ...this.goose, max: this.c.events.goose.coins },
      events: this.current.map(({ id: k, p, at, until, data, blocked, cfg }) => ({
        id: k, p, at, until, data, blocked: !!blocked, name: EVENTS[k].name, tier: EVENTS[k].tier,
        text: EVENTS[k].text(this.nameOf(this.player(p)), cfg),
      })),
      offers: this.offers.map(({ id: o, from, to, n, ask, status, dueAt }) => ({ id: o, from, to, n, ask, status, dueAt })),
      players: this.players.map((p) => ({
        id: p.id, name: this.nameOf(p), char: p.char, bot: p.bot, seat: p.seat, coins: p.coins,
        umbrella: p.umbrella, missing: p.missing, tiny: p.tiny, pied: p.pied, chicken: p.chicken, presses: p.presses,
        dare: p.snitched ? p.dare.text : null,
      })),
      result: this.result ?? null,
      audience: this.audience,
    };
    if (dark) v.pot = v.heat = v.potIfPass = null; // you only see eyes
    const me = id && this.player(id);
    if (me?.pied && this.phase === 'turn' && this.active === me) v.pot = v.heat = v.potIfPass = null; // custard
    if (me) v.me = { id, dare: me.dare.text, dareState: me.dare.s.failed ? 'failed' : me.dare.s.done ? 'done' : 'open' };
    if (viewer && this.vote) {
      v.vote = { options: this.vote.options.map((k) => ({ id: k, name: EVENTS[k].name, tier: EVENTS[k].tier })), tally: this.tally(), open: this.phase === 'turn' };
    }
    return v;
  }
}
