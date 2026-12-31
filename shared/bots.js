// Computer players. They only use what a person at the table could see, and they act
// through the same requests a person does. Each also puppeteers its own hands and eyes.
import { TABLE, SEAT_RADIUS, PUPPET, BUTTON_Y, buttonXs, seatPos, restHand } from './layout.js';
import { LINES } from './lines.js';

const NERVE = { mina: 1.45, otto: 1.1, gus: 1.2, fern: 1, pip: 0.65, edna: 0.7 };

export class Bot {
  constructor(pid, match, say, rng = Math.random) {
    this.pid = pid; this.m = match; this.say = say; this.rng = rng;
    const p = match.player(pid);
    this.nerve = (NERVE[p.char] ?? 1) * (0.85 + rng() * 0.3);
    this.honest = Math.min(0.95, match.c.bots.keepsWord * (0.7 + rng() * 0.6));
    this.hand = restHand(p.seat, match.players.length);
    this.gaze = [0, BUTTON_Y, 0];
    this.pose = 'rest';
    this.todo = []; // [{ at, fn }]
    this.key = '';
    this.nextLook = 0;
    this.seed = rng() * 100;
  }
  r(a, b) { return a + this.rng() * (b - a); }
  one(list) { return list[Math.floor(this.rng() * list.length)]; }
  later(s, fn) { this.todo.push({ at: this.m.now + s * 1000, fn }); }
  talk(kind, about, extra = {}, chance = this.m.c.bots.chatterChance) {
    if (this.rng() > chance) return;
    const m = this.m;
    // Mostly remember to shut up around the goose. Mostly.
    if (m.goose && this.rng() < 0.85) return;
    const n = (m.player(about) && m.nameOf(m.player(about))) ?? 'you';
    this.say(this.pid, this.one(LINES[kind]).replaceAll('{n}', n).replaceAll('{c}', extra.c ?? 2));
  }

  tick() {
    const m = this.m, me = m.player(this.pid);
    const key = `${m.phase}|${m.phaseAt}`;
    if (key !== this.key) { this.key = key; this.todo = []; this.plan(m, me); }
    const due = this.todo.filter((t) => m.now >= t.at);
    this.todo = this.todo.filter((t) => m.now < t.at);
    for (const t of due) t.fn();
    for (const o of m.offers) {
      if (o.from !== this.pid || o.status !== 'due' || o.seen) continue;
      o.seen = true;
      const pay = this.rng() < this.honest && me.dare.id !== 'liar';
      // Kept outside `todo` because the phase usually changes before it is paid.
      o.payAt = m.now + this.r(1, 3) * 1000; o.pay = pay;
    }
    for (const o of [...m.offers]) if (o.from === this.pid && o.status === 'due' && m.now >= o.payAt) {
      const to = o.to, pay = o.pay;
      m.act(this.pid, { t: 'settle', id: o.id, pay });
      this.talk(pay ? 'promised' : 'welched', to, {}, 0.9);
    }
    this.juggle(m, me);
    return this.move(m, me);
  }

  plan(m, me) {
    this.aim = null; this.pose = 'rest';
    if (m.phase === 'turn') {
      if (m.t.pigeonAt) this.planPigeon(m, me); else if (m.active === me) this.planTurn(m, me); else this.planWatch(m, me);
    } else if (m.phase === 'event') this.planEvent(m, me);
    else if (m.phase === 'pressed') {
      this.pose = m.active === me ? 'press' : this.one(['cover', 'up', 'up', 'rest']);
      if (m.active === me) { this.aim = 'button'; this.later(1, () => this.talk('pressed', me.id)); }
    } else if (m.phase === 'gap' && m.active === me) this.talk('passed', me.id, {}, 0.3);
    else if (m.phase === 'dying') this.pose = m.active === me ? 'up' : 'cover';
  }

  /** Would I press this? */
  pressChance(m, me) {
    const b = m.c.bots;
    const heat = m.lap.lights || me.pied ? 2 : m.heat; // cannot see lamps in the dark, or through custard
    let c = b.pressChance[Math.min(heat, b.pressChance.length - 1)] * this.nerve;
    if (m.presses + 1 >= m.c.death.from) c *= b.fearFactor * (me.coins > 12 ? 0.7 : 1.1);
    if (me.coins <= 2) c *= 1.25;
    if (me.umbrella) c *= 1.3;
    for (const o of m.offers) if (o.to === me.id && o.status === 'open') c += (o.ask === 'press' ? 1 : -1) * Math.min(0.45, o.n * 0.13);
    const d = me.dare.s.done || me.dare.s.failed ? null : me.dare.id;
    if (d === 'twiceInARow') c *= me.dare.s.n ? 2.2 : 1.3;
    if (d === 'fullHeat' && !m.mustPress) c *= 0.4;
    if (d === 'coldHands') c = heat <= 1 ? c + 0.35 : c * 0.5;
    if (d === 'passFour') c *= 0.35;
    if (d === 'thirteen' && m.presses === 12) c = 0.95;
    if (d === 'chicken' && m.presses + 1 >= m.c.death.from) c *= 0.4;
    return c < 0 ? 0 : Math.min(0.97, Math.max(0.03, c)); // negative means never, for the tutorial
  }

  planTurn(m, me) {
    const T = m.c.turn.seconds, d = me.dare.s.done ? null : me.dare.id;
    let press = m.mustPress || this.rng() < this.pressChance(m, me);
    let think = Math.min(T - 1.2, this.r(...m.c.bots.thinkSeconds) + m.heat * 0.3);
    if (m.mustPress) think = Math.min(T - 1.2, this.r(2.5, 6));
    if (d === 'lastSecond' && press) think = T - this.r(0.6, 1.6);
    if (d === 'drama' && !press) think = Math.max(think, Math.min(T - 0.8, 7));
    if (d === 'asleep' && !m.mustPress && this.rng() < 0.6) { press = false; think = T + 5; }
    const b = this.rng() < 0.5 ? 0 : 1;
    this.btn = b;
    this.talk('myTurn', me.id, {}, 0.25);
    this.later(this.r(0.3, 0.9), () => { this.aim = 'button'; this.pose = 'hover'; });
    // The flinch. Most of the comedy lives here.
    if (d !== 'drama') for (let t = this.r(1.4, 2.4); t < think - 0.9; t += this.r(1.2, 2.6)) {
      this.later(t, () => { this.aim = this.rng() < 0.6 ? 'near' : null; });
      this.later(t + this.r(0.35, 0.8), () => { this.aim = 'button'; if (m.buttons > 1 && this.rng() < 0.5) this.btn = 1 - this.btn; });
    }
    if (me.tiny && !m.t.lifted) this.later(0.8, () => this.talk('tinyMe', me.id, {}, 1));
    this.later(think - 0.35, () => { this.aim = press ? 'down' : null; this.pose = press ? 'press' : 'rest'; });
    const go = () => {
      if (press && me.tiny && !m.t.lifted) { // nobody is helping
        if (!m.mustPress) m.act(me.id, { t: 'pass' }); else this.later(0.4, go);
        return;
      }
      m.act(me.id, press ? { t: 'press', button: this.btn } : { t: 'pass' });
    };
    this.later(think, go);
  }

  /** Nobody can do anything about the pigeon except have opinions. */
  planPigeon(m, me) {
    this.pose = this.one(['cover', 'up', 'rest', 'point']);
    this.later(this.r(0.8, 3), () => this.talk('pigeon', me.id, {}, m.active === me ? 0.8 : 0.3));
  }

  planWatch(m, me) {
    const who = m.active, b = m.c.bots;
    const scared = m.heat >= 3 || m.presses + 1 >= m.c.death.from;
    if (scared) this.later(this.r(0.5, 2.5), () => { this.pose = this.one(['cover', 'cover', 'up', 'rest']); });
    const wantPress = me.dare.s.who === who.id && ['fourLamps', 'bribe'].includes(me.dare.id) ? this.rng() < 0.85 : this.rng() < 0.4;
    this.later(this.r(1, 4.5), () => {
      if (this.rng() < 0.4) this.pose = 'point';
      this.talk(m.presses + 1 >= m.c.death.from && this.rng() < 0.4 ? 'danger' : wantPress ? 'doPress' : 'dontPress', who.id, {}, b.chatterChance * 0.7);
    });
    if (who.tiny && !me.missing && this.rng() < 0.75) this.later(this.r(1.2, 3.6), () => { if (m.act(me.id, { t: 'lift' })) this.talk('lift', who.id, {}, 0.8); });
    if (!me.missing && me.coins >= 3 && !m.mustPress && this.rng() < b.dealChance) {
      const n = 1 + Math.floor(this.rng() * Math.min(3, me.coins - 1)), ask = wantPress ? 'press' : 'pass';
      this.later(this.r(0.6, 1.8), () => { if (m.act(me.id, { t: 'offer', to: who.id, n, ask })) this.talk(ask === 'press' ? 'offerPress' : 'offerPass', who.id, { c: n }, 1); });
    }
    const d = me.dare;
    if (!d.s.done && me.coins > 1) {
      if (d.id === 'charity' && this.rng() < 0.15) this.later(2, () => m.act(me.id, { t: 'give', to: who.id, n: 1 }));
      if (d.id === 'bribe' && d.s.who === who.id && !d.s.paid && this.rng() < 0.5) this.later(0.7, () => m.act(me.id, { t: 'give', to: who.id, n: 1 }));
    }
  }

  planEvent(m, me) {
    const [lo, hi] = m.c.bots.grabSeconds;
    this.pose = this.one(['up', 'cover', 'rest', 'up']);
    for (const e of m.current) {
      if (e.blocked) continue;
      const wait = (e.data.openAt ?? m.now) - m.now;
      if ((e.id === 'cake' || e.id === 'ducks') && !me.missing && !(e.id === 'ducks' && me.dare.id === 'noPinkDuck')) {
        const t = wait / 1000 + this.r(lo, hi) * (e.id === 'ducks' ? 1.7 : 1);
        this.later(t - 0.7, () => { this.pose = 'hover'; this.aim = [e.data.x, TABLE.y + 0.35, e.data.z]; });
        this.later(t, () => m.act(me.id, { t: 'grab', what: e.id }));
        if (e.id === 'ducks') this.talk('ducks', me.id);
      }
      if (e.id === 'gravity' && !me.missing) {
        this.pose = 'up';
        for (let t = wait / 1000 + this.r(0.5, 1.5); t < e.cfg.seconds + 1; t += this.r(0.5, 1.5) / m.c.bots.catchesPerSecond) {
          this.later(t, () => {
            const free = e.data.coins.map((c, i) => (c.by ? -1 : i)).filter((i) => i >= 0);
            if (free.length) m.act(me.id, { t: 'grab', what: 'gravity', i: this.one(free) });
          });
        }
      }
      if (e.id === 'disco' && !me.missing) {
        this.pose = 'up';
        const gap = 1 / this.r(...m.c.bots.movesPerSecond);
        for (let t = wait / 1000 + this.r(0.1, 0.6); t < wait / 1000 + e.cfg.danceSeconds; t += gap * this.r(0.7, 1.3)) this.later(t, () => m.act(me.id, { t: 'grab', what: 'disco' }));
      }
      if (e.id === 'goose') this.pose = 'cover';
      else this.later(this.r(1, 3), () => this.talk('event', e.p, {}, 0.3));
    }
  }

  move(m, me) {
    const n = m.players.length, now = m.now / 1000 + this.seed;
    const [sx, sz] = seatPos(me.seat, n);
    let t;
    const bx = buttonXs(m.buttons)[this.btn ?? 0] ?? 0;
    if (Array.isArray(this.aim)) t = [...this.aim];
    else if (this.aim === 'button' || this.aim === 'down') t = [bx + sx * 0.05, BUTTON_Y + (this.aim === 'down' ? 0.02 : 0.24 + Math.sin(now * 2.2) * 0.05), sz * 0.05];
    else if (this.aim === 'near') t = [bx + sx * 0.32, BUTTON_Y + 0.35, sz * 0.32];
    else { t = restHand(me.seat, n); t[0] += Math.sin(now * 0.7) * 0.05; t[2] += Math.cos(now * 0.9) * 0.05; }
    if (this.pose === 'point' && m.active !== me) {
      const [ax, az] = seatPos(m.active.seat, n, 1.6);
      t = [sx * 0.55 + (ax - sx) * 0.2, 1.95, sz * 0.55 + (az - sz) * 0.2];
    }
    const shake = this.aim === 'button' ? 0.004 + m.heat * 0.008 : 0;
    const k = this.aim === 'down' ? 0.45 : 0.22;
    for (let i = 0; i < 3; i++) this.hand[i] += (t[i] - this.hand[i]) * k + (this.rng() - 0.5) * shake;

    if (m.now >= this.nextLook) {
      this.nextLook = m.now + this.r(500, 2300);
      const c = this.rng(), goose = m.goose;
      const face = (q) => { const [x, z] = seatPos(q.seat, n, SEAT_RADIUS); return [x, PUPPET.eyeY, z]; };
      const others = m.players.filter((q) => q !== me && !q.missing);
      if (goose && c < 0.6) this.gaze = [0.75, 2.6, -0.2];
      else if (m.phase === 'event' && this.current(m, 'ducks')) this.gaze = [this.r(-1.6, 1.6), 1.5, this.r(-1.6, 1.6)];
      else if (m.active === me) this.gaze = c < 0.65 ? [bx, BUTTON_Y, 0] : face(this.one(others));
      else if (c < 0.45) this.gaze = [0, BUTTON_Y, 0];
      else if (c < 0.8) this.gaze = m.active.missing ? [0, BUTTON_Y, 0] : face(m.active);
      else this.gaze = face(this.one(others.length ? others : [m.active]));
    }
    const pose = this.aim && !['press'].includes(this.pose) ? 'hover' : this.pose;
    return { h: this.hand.map((v) => +v.toFixed(3)), g: this.gaze.map((v) => +v.toFixed(2)), p: pose, v: 0 };
  }
  /** Hold the potato for a moment in disbelief, then make it someone else's problem. */
  juggle(m, me) {
    const d = this.current(m, 'potato')?.data;
    if (!d || d.boom || d.by !== me.id || m.now < d.liveAt) { this.tossAt = 0; return; }
    if (!this.tossAt || this.tossKey !== d.tossedAt) { this.tossKey = d.tossedAt; this.tossAt = m.now + this.r(...m.c.bots.potatoSeconds) * 1000; this.pose = 'up'; this.talk('potato', me.id, {}, 0.35); }
    if (m.now < this.tossAt) return;
    this.tossAt = 0;
    // Mostly at whoever has the most to lose.
    const others = m.players.filter((q) => q !== me && !q.missing).sort((a, b) => b.coins - a.coins);
    m.act(me.id, { t: 'toss', to: (this.rng() < 0.4 ? others[0] : this.one(others.length ? others : [me])).id });
    this.pose = 'cover';
  }
  current(m, id) { return m.current.find((e) => e.id === id); }
}
