// A room: who is here, who is sitting where, and the match they are playing.
// Knows nothing about sockets. `send(message)` is supplied per client, so the browser
// can host a private room for solo play using exactly the code the server runs.
import { Match } from './match.js';
import { Bot } from './bots.js';
import { CHARACTERS, CHAR } from './characters.js';
import { cleanRules, withOverrides } from './config.js';
import { overButton, restHand } from './layout.js';
import { EVENT_IDS } from './events.js';
import { bok } from './lines.js';

export const MODES = ['standard', 'sofa', 'audience'];
export const POSES = ['rest', 'hover', 'press', 'cover', 'up', 'point', 'wave'];
const REACTIONS = ['clap', 'gasp', 'boo', 'laugh'];

const str = (s) => (typeof s === 'string' ? s : '');
const cleanName = (s, d) => (str(s).replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || d);
const vec = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map((x) => Math.max(-8, Math.min(8, +x.toFixed(3)))) : d);

export class Room {
  constructor({ code, mode = 'standard', now = 0, rng = Math.random, config = {}, poseMs = 66 }) {
    this.code = code; this.rng = rng; this.now = now; this.poseMs = poseMs;
    this.mode = MODES.includes(mode) ? mode : 'standard';
    this.baseConfig = config; // forced overrides, used by tests and fast modes
    this.rules = {};
    this.size = 5;
    this.clients = new Map(); // cid -> { id, send, role, pid }
    this.seats = []; // { pid, name, char, bot, token, cid, goneAt }
    this.poses = {};
    this.match = null;
    this.bots = new Map();
    this.nextId = 1;
    this.nextPose = 0;
    this.accused = {};
    this.host = null;
    this.emptySince = now;
  }

  // ---- people coming and going
  join(cid, send, hello = {}) {
    const role = ['player', 'screen', 'viewer'].includes(hello.role) ? hello.role : 'player';
    const c = { id: cid, send, role, pid: null, burst: 0 };
    if (role === 'player') {
      const token = str(hello.token).slice(0, 80);
      let s = token && this.seats.find((x) => x.token === token && !x.bot);
      if (s) {
        if (s.cid && s.cid !== cid) { this.clients.get(s.cid)?.send({ k: 'bye', why: 'You joined from somewhere else.' }); this.clients.delete(s.cid); }
      } else {
        if (this.match && this.match.phase !== 'over') return this.refuse(send, 'That match has already started. Ask them for a rematch, or watch instead.', true);
        const humans = this.seats.filter((x) => !x.bot).length;
        if (humans >= 6) return this.refuse(send, 'The table is full. You can still watch.', true);
        s = this.seat({ name: hello.name, char: hello.char, token: token || `t${this.rng().toString(36).slice(2)}${this.rng().toString(36).slice(2)}` });
      }
      s.cid = cid; s.goneAt = null;
      this.bots.delete(s.pid);
      c.pid = s.pid; c.token = s.token;
    }
    this.clients.set(cid, c);
    if (!this.host || !this.clients.has(this.host)) this.pickHost();
    send({ k: 'welcome', code: this.code, you: c.pid, token: c.token ?? null, role, now: this.now });
    if (this.match) send({ k: 'state', s: this.viewFor(c) });
    this.sendRoom();
    return c;
  }
  refuse(send, why, watch = false) { send({ k: 'refused', why, watch }); return null; }
  pickHost() {
    const all = [...this.clients.values()];
    this.host = (all.find((c) => c.role === 'screen') ?? all.find((c) => c.role === 'player'))?.id ?? null;
  }
  leave(cid) {
    const c = this.clients.get(cid);
    if (!c) return;
    this.clients.delete(cid);
    const s = this.seats.find((x) => x.cid === cid);
    if (s) { s.cid = null; s.goneAt = this.now; }
    if (this.host === cid) this.pickHost();
    if (!this.clients.size) this.emptySince = this.now;
    this.sendRoom();
  }
  seat({ name, char, token = null, bot = false }) {
    const used = this.seats.map((s) => s.char);
    let ch = CHAR[char] ? char : null;
    if (!ch || used.includes(ch)) {
      // A person outranks a computer player for a puppet.
      const free = CHARACTERS.filter((x) => !used.includes(x.id));
      const b = this.seats.find((s) => s.bot && s.char === ch) ?? (free.length ? null : this.seats.find((s) => s.bot));
      if (b && !bot) { this.seats.splice(this.seats.indexOf(b), 1); ch = b.char; }
      else ch = free[Math.floor(this.rng() * free.length)]?.id ?? 'fern';
    }
    const s = { pid: `p${this.nextId++}`, name: cleanName(name, CHAR[ch].name), char: ch, bot, token, cid: null, goneAt: null };
    this.seats.push(s);
    return s;
  }
  fill() {
    const people = this.seats.filter((s) => !s.bot).length;
    const size = Math.max(3, Math.min(6, Math.max(this.size, people)));
    while (this.seats.length > size) this.seats.splice(this.seats.findLastIndex((s) => s.bot), 1);
    while (this.seats.length < size) this.seat({ bot: true });
  }

  // ---- messages in
  handle(cid, msg) {
    const c = this.clients.get(cid);
    if (!c || !msg || typeof msg !== 'object') return;
    const s = c.pid && this.seats.find((x) => x.pid === c.pid);
    const host = cid === this.host;
    const lobby = !this.match || this.match.phase === 'over';
    switch (msg.k) {
      case 'act':
        if (s && this.match) this.match.act(c.pid, msg.a);
        break;
      case 'pose': {
        if (!s) break;
        const old = this.poses[c.pid];
        const p = { h: vec(msg.h, old?.h), g: vec(msg.g, old?.g), p: POSES.includes(msg.p) ? msg.p : 'rest', v: Math.max(0, Math.min(1, Number.isFinite(msg.v) ? msg.v : 0)) };
        if (p.h && p.g) this.poses[c.pid] = p;
        break;
      }
      case 'say': {
        const text = str(msg.text).replace(/[\p{C}]/gu, ' ').trim().slice(0, 90);
        if (s && text && this.allow(c)) this.say(c.pid, text);
        break;
      }
      case 'accuse': {
        // Sofa players talk out loud in one room, so the table reports who spoke.
        const m = this.match;
        if (!s || this.mode !== 'sofa' || !m?.gooseHere() || !m.player(msg.who)) break;
        for (const k of Object.keys(this.accused)) if (this.now - this.accused[k].at > 6000) delete this.accused[k];
        this.accused[c.pid] = { who: msg.who, at: this.now };
        const people = this.seats.filter((x) => !x.bot && x.cid).length;
        const votes = Object.values(this.accused).filter((a) => a.who === msg.who).length;
        if (votes >= (people > 2 ? 2 : 1) && m.spoke(m.player(msg.who))) this.accused = {};
        break;
      }
      case 'vote':
        if (c.role === 'viewer' && this.match) { this.match.castVote(cid, msg.i === 1 ? 1 : 0); this.votesDirty = true; }
        break;
      case 'react':
        if (REACTIONS.includes(msg.e) && this.allow(c)) this.broadcast({ k: 'fx', f: [{ k: 'react', e: msg.e, p: c.pid }] });
        break;
      case 'rtc': {
        const to = [...this.clients.values()].find((x) => x.pid && x.pid === msg.to);
        if (s && to) to.send({ k: 'rtc', from: c.pid, d: msg.d });
        break;
      }
      case 'me':
        if (!s || !lobby) break;
        if (msg.name !== undefined) s.name = cleanName(msg.name, CHAR[s.char].name);
        if (CHAR[msg.char] && msg.char !== s.char) {
          const o = this.seats.find((x) => x.char === msg.char);
          if (o && !o.bot) break;
          if (o) { o.char = s.char; o.name = CHAR[s.char].name; }
          if (s.name === CHAR[s.char].name) s.name = CHAR[msg.char].name;
          s.char = msg.char;
        }
        this.sendRoom();
        break;
      case 'setup':
        if (!host || !lobby) break;
        if (Number.isInteger(msg.size)) this.size = Math.max(3, Math.min(6, msg.size));
        if (MODES.includes(msg.mode)) this.mode = msg.mode;
        if (msg.rules) {
          this.rules = cleanRules(msg.rules);
          const off = this.rules.events.disabled.filter((e) => EVENT_IDS.includes(e));
          this.rules.events.disabled = off.length < EVENT_IDS.length ? off : [];
        }
        this.sendRoom();
        break;
      case 'start': if (host && lobby) this.start(); break;
      case 'lobby': if (host && this.match) { this.match = null; this.bots.clear(); this.seats = this.seats.filter((x) => !x.bot && x.cid); this.poses = {}; this.sendRoom(); } break;
      case 'kick': {
        const t = host && lobby && this.seats.find((x) => x.pid === msg.who);
        if (!t || t.cid === cid) break;
        this.seats.splice(this.seats.indexOf(t), 1);
        const k = t.cid && this.clients.get(t.cid);
        if (k) { k.send({ k: 'bye', why: 'The host gave your stool to someone else.' }); this.clients.delete(t.cid); }
        this.sendRoom();
        break;
      }
      case 'ping': c.send({ k: 'pong', t: msg.t, now: this.now }); break;
    }
    this.flush();
  }
  /** A small allowance for chat and reactions, refilled over time. */
  allow(c) {
    c.tokens = Math.min(6, (c.tokens ?? 6) + (this.now - (c.tokenAt ?? this.now)) / 700);
    c.tokenAt = this.now;
    if (c.tokens < 1) return false;
    c.tokens--;
    return true;
  }
  say(pid, text) {
    const s = this.seats.find((x) => x.pid === pid);
    this.pending ??= [];
    const chicken = this.match?.player(pid)?.chicken > 0;
    this.pending.push({ k: 'say', p: pid, text: chicken ? bok(text) : text, bot: !!s?.bot || !s?.cid });
    const p = this.match?.player(pid);
    if (p) this.match.spoke(p);
  }

  start() {
    this.seats = this.seats.filter((s) => s.bot || s.cid);
    this.fill();
    // Bots spread out between the people rather than sitting in a clump.
    for (let i = this.seats.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.seats[i], this.seats[j]] = [this.seats[j], this.seats[i]]; }
    const config = withOverrides(this.baseConfig, withOverrides(this.rules));
    this.match = new Match({
      players: this.seats.map((s) => ({ id: s.pid, name: s.name, char: s.char, bot: s.bot })),
      config, now: this.now, rng: this.rng, audience: this.mode === 'audience',
    });
    this.bots.clear();
    this.poses = {};
    this.sendRoom();
    this.flush();
  }

  // ---- the clock
  tick(now) {
    this.now = now;
    const m = this.match;
    for (const s of [...this.seats]) {
      if (s.bot || s.cid || !s.goneAt) continue;
      if ((!m || m.phase === 'over') && now - s.goneAt > 15000) { this.seats.splice(this.seats.indexOf(s), 1); this.sendRoom(); }
    }
    if (m) {
      if (m.t) m.t.over = overButton(this.poses[m.active.id]?.h, m.buttons) >= 0;
      m.tick(now);
      if (m.phase !== 'over') {
        for (const s of this.seats) {
          // Someone who has vanished for a few seconds is quietly possessed by a computer.
          if (!s.bot && (s.cid || now - s.goneAt < 5000)) continue;
          let b = this.bots.get(s.pid);
          if (!b) this.bots.set(s.pid, b = new Bot(s.pid, m, (p, t) => this.say(p, t), this.rng));
          this.poses[s.pid] = b.tick();
        }
        this.cannedCrowd(m);
      }
    }
    if (now >= this.nextPose) {
      this.nextPose = now + this.poseMs;
      const p = {};
      for (const [id, v] of Object.entries(this.poses)) p[id] = [...v.h, ...v.g, POSES.indexOf(v.p), +v.v.toFixed(2)];
      if (Object.keys(p).length) this.broadcast({ k: 'poses', p });
    }
    this.flush();
  }
  cannedCrowd(m) {
    if (!m.vote || m.phase !== 'turn' || [...this.clients.values()].some((c) => c.role === 'viewer')) return;
    const n = m.c.audience.cannedVoters;
    for (let i = 0; i < n; i++) if (m.vote.votes[`crowd${i}`] === undefined && this.rng() < 0.03) m.castVote(`crowd${i}`, this.rng() < 0.5 ? 0 : 1);
  }

  // ---- messages out
  flush() {
    const m = this.match;
    const fx = [...(this.pending ?? []), ...(m ? m.drain() : [])];
    this.pending = [];
    if (m && (m.dirty || this.votesDirty)) {
      const all = m.dirty;
      m.dirty = false; this.votesDirty = false;
      for (const c of this.clients.values()) if (all || c.role === 'viewer') c.send({ k: 'state', s: this.viewFor(c) });
    }
    if (fx.length) for (const c of this.clients.values()) {
      // Only viewers learn which two events the audience was choosing between.
      const f = fx.filter((x) => (!x.only || x.only === c.pid) && (x.k !== 'voted' || c.role === 'viewer'));
      if (f.length) c.send({ k: 'fx', f });
    }
  }
  viewFor(c) { return this.match.view(c.pid, { viewer: c.role === 'viewer' }); }
  broadcast(msg) { for (const c of this.clients.values()) c.send(msg); }
  sendRoom() {
    const viewers = [...this.clients.values()].filter((c) => c.role === 'viewer').length;
    for (const c of this.clients.values()) {
      c.send({ k: 'room', r: {
        code: this.code, mode: this.mode, size: this.size, rules: this.rules, viewers,
        host: c.id === this.host, hostPid: this.clients.get(this.host)?.pid ?? null,
        match: !!this.match, playing: !!this.match && this.match.phase !== 'over',
        seats: this.seats.map((s) => ({ id: s.pid, name: s.name, char: s.char, bot: s.bot, here: s.bot || !!s.cid })),
      } });
    }
  }
  /** Hand position for someone who has not moved yet. */
  static rest(seat, n) { return restHand(seat, n); }
}
