// Every sound in the game, made from oscillators and noise. There are no audio files.
//
//   const audio = createAudio();
//   audio.unlock()                      call from a click or key press
//   audio.music('table'); audio.setHeat(3);
//   audio.sfx('coin', { pan: -0.4 });
//   audio.fx(item, { pan, char });  one happening from the match, see `emit(` in shared/match.js
//   audio.clock(state);                 every frame, for the ticking and the heartbeat
//   audio.babble('pip', 'Do not!');     gibberish, returns { seconds } so the mouth can keep up
//
// `voiceBus` is where voice chat should connect, so that one limiter sees everything.
import { CHAR } from '../shared/characters.js';

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- instruments. Everything takes an absolute start time and an output node.
function instruments(ctx) {
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  function env(t, a, d, g, out) {
    const n = ctx.createGain();
    n.gain.setValueAtTime(0.0001, t);
    n.gain.linearRampToValueAtTime(g, t + a);
    n.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    n.connect(out);
    return n;
  }
  /** One oscillator. f2 glides, vib wobbles, lp filters. */
  function tone(out, t, { f, f2, d = 0.2, a = 0.005, g = 0.2, type = 'sine', vib = 0, vibRate = 6, lp, detune = 0 }) {
    const o = ctx.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + a + d * 0.9);
    let to = env(t, a, d, g, out);
    if (lp) {
      const b = ctx.createBiquadFilter();
      b.type = 'lowpass'; b.frequency.value = lp;
      b.connect(to); to = b;
    }
    o.connect(to);
    const end = t + a + d + 0.02;
    if (vib) {
      const l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = vibRate; lg.gain.value = f * vib;
      l.connect(lg).connect(o.frequency);
      l.start(t); l.stop(end);
    }
    o.start(t); o.stop(end);
  }
  function noise(out, t, { d = 0.2, a = 0.003, g = 0.2, type = 'bandpass', f = 1000, f2, q = 1 }) {
    // A narrow band holds very little of the noise, so make up for what the filter removes.
    if (type === 'bandpass') g *= clamp(0.35 * Math.sqrt((22050 * q) / f), 1, 3.5);
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const b = ctx.createBiquadFilter();
    b.type = type; b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    s.connect(b).connect(env(t, a, d, g, out));
    s.start(t, Math.random()); s.stop(t + a + d + 0.02);
  }
  return {
    tone, noise,
    bass(out, t, m, d = 0.4, g = 0.34) {
      const f = hz(m);
      tone(out, t, { f: f * 1.01, f2: f, d, g, type: 'triangle', lp: 700 });
      tone(out, t, { f, d: d * 0.8, g: g * 0.6 });
      noise(out, t, { d: 0.03, g: g * 0.25, f: 900, q: 1.5 }); // finger on string
    },
    vibes(out, t, m, d = 1.1, g = 0.12) {
      const f = hz(m);
      tone(out, t, { f, d, g, vib: 0.004, vibRate: 5.5 });
      tone(out, t, { f: f * 4, d: d * 0.25, g: g * 0.3 });
      tone(out, t, { f: f * 10, d: 0.04, g: g * 0.15 });
    },
    brush(out, t, g = 0.05, long = false) { noise(out, t, { d: long ? 0.22 : 0.07, a: long ? 0.05 : 0.004, g, f: 5200, q: 0.6 }); },
    ride(out, t, g = 0.03) { noise(out, t, { d: 0.16, g, type: 'highpass', f: 8200 }); },
    snap(out, t, g = 0.14) { noise(out, t, { d: 0.05, g, f: 2300, q: 3 }); tone(out, t, { f: 1500, f2: 900, d: 0.03, g: g * 0.4 }); },
    kick(out, t, g = 0.4) { tone(out, t, { f: 115, f2: 42, d: 0.2, g }); },
    brass(out, t, m, d = 0.3, g = 0.09) {
      for (const det of [-7, 7]) tone(out, t, { f: hz(m) * 0.97, f2: hz(m), d, a: 0.03, g: g * 0.7, type: 'sawtooth', lp: 1700, detune: det });
    },
  };
}

// ---- sound effects. Each is (i, out, t) => void.
const chord = (i, out, t, notes, gap, opt) => notes.forEach((m, n) => i.vibes(out, t + n * gap, m, opt?.d ?? 0.7, opt?.g ?? 0.12));
const honk = (i, out, t, f = 330, d = 0.22, g = 0.2) => {
  i.tone(out, t, { f: f * 0.85, f2: f, d, a: 0.02, g, type: 'sawtooth', lp: 1500, vib: 0.03, vibRate: 28 });
  i.tone(out, t, { f: f * 1.5, f2: f * 1.36, d, a: 0.02, g: g * 0.6, type: 'square', lp: 2200 });
  i.noise(out, t, { d: d * 0.6, g: g * 0.3, f: 1300, q: 4 });
};
const quack = (i, out, t, f = 700, g = 0.12) => {
  i.tone(out, t, { f, f2: f * 0.7, d: 0.09, g, type: 'sawtooth', lp: 2600 });
  i.noise(out, t, { d: 0.05, g: g * 0.5, f: f * 2.4, q: 5 });
};
const squeak = (i, out, t, f = 900, g = 0.14) => {
  i.tone(out, t, { f, f2: f * 1.9, d: 0.08, g, type: 'triangle' });
  i.tone(out, t + 0.1, { f: f * 1.7, f2: f * 0.9, d: 0.1, g: g * 0.8, type: 'triangle' });
};
const coin = (i, out, t, g = 0.1, up = 1) => {
  i.tone(out, t, { f: 1980 * up, d: 0.07, g, type: 'triangle' });
  i.tone(out, t + 0.06, { f: 2640 * up, d: 0.28, g, type: 'triangle' });
  i.tone(out, t, { f: 5270 * up, d: 0.12, g: g * 0.3 });
};
const boing = (i, out, t, f = 140, g = 0.2) => i.tone(out, t, { f, f2: f * 2.6, d: 0.5, g, type: 'triangle', vib: 0.22, vibRate: 17 });
const gasp = (i, out, t, g = 0.12) => {
  for (let n = 0; n < 4; n++) i.noise(out, t + n * 0.025, { d: 0.3, a: 0.12, g: g * 0.6, f: rand(700, 1000), f2: rand(1900, 2700), q: 3 });
};
const splash = (i, out, t, g = 0.25) => {
  i.noise(out, t, { d: 0.6, a: 0.01, g, type: 'lowpass', f: 3500, f2: 300 });
  for (let n = 0; n < 7; n++) i.tone(out, t + 0.1 + n * 0.07, { f: rand(300, 700), f2: rand(900, 1500), d: 0.06, g: g * 0.35 });
};
const trombone = (i, out, t, notes = [58, 57, 56, 55], g = 0.15) => notes.forEach((m, n) => {
  const last = n === notes.length - 1;
  i.tone(out, t + n * 0.32, { f: hz(m), f2: last ? hz(m - 1.5) : hz(m), d: last ? 0.95 : 0.27, a: 0.03, g, type: 'sawtooth', lp: 900, vib: last ? 0.03 : 0 });
});
const claps = (i, out, t, n = 16, s = 1.1, g = 0.1) => { for (let k = 0; k < n; k++) i.noise(out, t + Math.random() * s, { d: 0.035, g: g * rand(0.5, 1), f: rand(1000, 2100), q: 1.3 }); };
const thunder = (i, out, t, g = 0.4) => { i.noise(out, t, { d: 1.5, a: 0.02, g, type: 'lowpass', f: 600, f2: 60 }); i.tone(out, t, { f: 60, f2: 32, d: 1.2, g }); };

const coo = (i, out, t, g = 0.16) => [0, 0.2, 0.62].forEach((d, n) => i.tone(out, t + d, { f: n === 1 ? 420 : 330, f2: n === 1 ? 470 : 310, d: n === 1 ? 0.36 : 0.16, a: 0.04, g, vib: 0.07, vibRate: 26 }));
const moo = (i, out, t, d = 1.2, g = 0.2) => { i.tone(out, t, { f: 130, f2: 175, d: d * 0.4, a: 0.1, g, type: 'sawtooth', lp: 700 }); i.tone(out, t + d * 0.35, { f: 178, f2: 118, d: d * 0.7, a: 0.08, g, type: 'sawtooth', lp: 900, vib: 0.02 }); };
const neigh = (i, out, t, g = 0.15) => { i.tone(out, t, { f: 1150, f2: 420, d: 1, a: 0.05, g, type: 'sawtooth', lp: 2400, vib: 0.13, vibRate: 13 }); i.noise(out, t + 1.1, { d: 0.35, a: 0.05, g: g * 1.2, f: 260, q: 1.5 }); };
const cluck = (i, out, t, g = 0.14) => { for (let n = 0; n < 3; n++) i.tone(out, t + n * 0.16, { f: 520, f2: 380, d: 0.06, g, type: 'square', lp: 1800 }); i.tone(out, t + 0.5, { f: 560, f2: 1150, d: 0.32, g, type: 'square', lp: 2300, vib: 0.05, vibRate: 20 }); };

const SFX = {
  // interface
  click: (i, o, t) => { i.tone(o, t, { f: 620, f2: 820, d: 0.05, g: 0.12, type: 'triangle' }); },
  hover: (i, o, t) => { i.tone(o, t, { f: 900, d: 0.04, g: 0.09 }); },
  pop: (i, o, t) => { i.tone(o, t, { f: 260, f2: 900, d: 0.07, g: 0.2 }); },
  join: (i, o, t) => { squeak(i, o, t, 600, 0.1); i.vibes(o, t + 0.12, 79, 0.5, 0.1); },
  error: (i, o, t) => { i.tone(o, t, { f: 196, d: 0.12, g: 0.15, type: 'square', lp: 900 }); i.tone(o, t + 0.14, { f: 165, d: 0.22, g: 0.15, type: 'square', lp: 900 }); },
  tick: (i, o, t) => { i.noise(o, t, { d: 0.03, g: 0.4, f: 2600, q: 7 }); i.tone(o, t, { f: 1150, d: 0.05, g: 0.16, type: 'triangle' }); },
  tickLast: (i, o, t) => { i.noise(o, t, { d: 0.03, g: 0.45, f: 3400, q: 7 }); i.tone(o, t, { f: 1560, d: 0.14, g: 0.2, type: 'triangle' }); },
  heartbeat: (i, o, t) => { i.kick(o, t, 0.55); i.kick(o, t + 0.19, 0.38); },
  // the table
  turn: (i, o, t) => chord(i, o, t, [76, 83], 0.09, { g: 0.09, d: 0.5 }),
  yourTurn: (i, o, t) => chord(i, o, t, [72, 76, 79, 84], 0.075, { g: 0.12 }),
  mustPress: (i, o, t) => { i.brass(o, t, 48, 0.25, 0.12); i.brass(o, t + 0.28, 49, 0.6, 0.14); },
  flinch: (i, o, t) => { i.noise(o, t, { d: 0.12, a: 0.03, g: 0.08, f: 700, f2: 1800, q: 2 }); },
  press: (i, o, t) => {
    i.kick(o, t, 0.6);
    i.noise(o, t, { d: 0.07, g: 0.35, f: 1500, q: 1 });
    i.tone(o, t + 0.02, { f: 210, f2: 90, d: 0.16, g: 0.25, type: 'square', lp: 1000 });
    for (let n = 0, at = 0.3; at < 1.8; n++, at += 0.055) i.noise(o, t + at, { d: 0.05, g: 0.03 + 0.09 * (at / 1.8), f: 340, q: 1.2 }); // drum roll
  },
  release: (i, o, t) => { i.noise(o, t, { d: 0.04, g: 0.2, f: 2200, q: 2 }); i.tone(o, t, { f: 160, f2: 240, d: 0.06, g: 0.15 }); },
  pass: (i, o, t) => { i.noise(o, t, { d: 0.16, a: 0.05, g: 0.1, f: 1900, f2: 600, q: 1.5 }); i.vibes(o, t + 0.1, 67, 0.4, 0.08); },
  lamp: (i, o, t) => { i.tone(o, t, { f: 120, d: 0.35, a: 0.02, g: 0.07, type: 'sawtooth', lp: 1200 }); i.tone(o, t, { f: 1320, d: 0.2, g: 0.05 }); },
  timeout: (i, o, t) => { for (let n = 0; n < 5; n++) i.tone(o, t + n * 0.07, { f: n % 2 ? 700 : 880, d: 0.05, g: 0.12, type: 'square', lp: 2500 }); },
  coin: (i, o, t) => coin(i, o, t),
  coins: (i, o, t) => { for (let n = 0; n < 5; n++) coin(i, o, t + n * 0.075, 0.08, 1 + n * 0.05); },
  coinLost: (i, o, t) => { coin(i, o, t, 0.08, 0.8); i.tone(o, t + 0.1, { f: 520, f2: 200, d: 0.3, g: 0.1, type: 'triangle' }); },
  slide: (i, o, t) => { i.noise(o, t, { d: 0.3, a: 0.08, g: 0.1, f: 3200, f2: 5000, q: 3 }); coin(i, o, t + 0.32, 0.09); },
  dareDone: (i, o, t) => { chord(i, o, t, [71, 74, 78, 83], 0.05, { g: 0.07, d: 0.9 }); i.noise(o, t, { d: 0.5, a: 0.2, g: 0.03, type: 'highpass', f: 7000 }); },
  offer: (i, o, t) => { i.tone(o, t, { f: 480, f2: 560, d: 0.08, g: 0.1, type: 'triangle' }); coin(i, o, t + 0.1, 0.06); },
  due: (i, o, t) => { i.vibes(o, t, 81, 0.6, 0.12); i.vibes(o, t + 0.12, 81, 0.6, 0.12); },
  kept: (i, o, t) => chord(i, o, t, [67, 71, 74], 0.07, { g: 0.1 }),
  welch: (i, o, t) => { gasp(i, o, t, 0.12); trombone(i, o, t + 0.25, [55, 51], 0.12); },
  fake: (i, o, t) => { i.kick(o, t, 0.3); i.noise(o, t + 0.12, { d: 0.14, g: 0.35, type: 'highpass', f: 1000 }); boing(i, o, t + 0.2, 180, 0.16); trombone(i, o, t + 0.8, [56, 52], 0.11); },
  umbrella: (i, o, t) => { i.noise(o, t, { d: 0.12, g: 0.25, f: 500, f2: 2400, q: 1 }); boing(i, o, t + 0.1, 240, 0.12); chord(i, o, t + 0.25, [74, 78, 81], 0.06, { g: 0.09 }); },
  lift: (i, o, t) => { i.tone(o, t, { f: 260, f2: 900, d: 0.5, g: 0.13, type: 'triangle', vib: 0.04 }); },
  regrow: (i, o, t) => { for (let n = 0; n < 4; n++) i.tone(o, t + n * 0.11, { f: 240 / (1 + n * 0.18), f2: 420 / (1 + n * 0.18), d: 0.12, g: 0.16, type: 'triangle' }); },
  climb: (i, o, t) => { for (let n = 0; n < 4; n++) i.noise(o, t + n * 0.14, { d: 0.05, g: 0.2, f: 380 + n * 90, q: 5 }); squeak(i, o, t + 0.62, 500, 0.1); },
  drip: (i, o, t) => { i.tone(o, t, { f: 600, f2: 1500, d: 0.06, g: 0.12 }); },
  drain: (i, o, t) => { i.noise(o, t, { d: 1.4, a: 0.1, g: 0.18, f: 900, f2: 160, q: 3 }); for (let n = 0; n < 9; n++) i.tone(o, t + 0.5 + n * 0.1, { f: rand(130, 260), f2: rand(300, 480), d: 0.07, g: 0.12 }); },
  lightsOn: (i, o, t) => { i.noise(o, t, { d: 0.03, g: 0.3, f: 1800, q: 2 }); i.tone(o, t + 0.05, { f: 120, d: 0.5, g: 0.06, type: 'sawtooth', lp: 900 }); },
  vote: (i, o, t) => { i.vibes(o, t, 76, 0.3, 0.09); claps(i, o, t, 8, 0.4, 0.06); },
  honk: (i, o, t) => honk(i, o, t),
  bite: (i, o, t) => { honk(i, o, t, 380, 0.16, 0.22); coin(i, o, t + 0.16, 0.1, 0.9); },
  gooseBroke: (i, o, t) => { honk(i, o, t, 300, 0.12, 0.15); honk(i, o, t + 0.17, 260, 0.35, 0.15); },
  gooseLeaves: (i, o, t) => { for (let n = 0; n < 5; n++) { i.noise(o, t + n * 0.13, { d: 0.08, a: 0.03, g: 0.18, f: 420, q: 1 }); } honk(i, o, t + 0.7, 350, 0.25, 0.12); },
  quack: (i, o, t) => quack(i, o, t),
  squeak: (i, o, t) => squeak(i, o, t),
  cakeGrab: (i, o, t) => { i.noise(o, t, { d: 0.18, g: 0.35, type: 'lowpass', f: 1400, f2: 300 }); chord(i, o, t + 0.1, [72, 76, 79], 0.05); },
  duckGrab: (i, o, t) => { squeak(i, o, t, 1100, 0.18); chord(i, o, t + 0.2, [72, 76, 79, 84, 88], 0.06); },
  gravityEnd: (i, o, t) => { i.tone(o, t, { f: 700, f2: 90, d: 0.5, g: 0.18, type: 'triangle' }); for (let n = 0; n < 8; n++) coin(i, o, t + 0.45 + Math.random() * 0.4, 0.05, rand(0.7, 1)); i.kick(o, t + 0.5, 0.45); },
  // ending
  death: (i, o, t) => {
    i.kick(o, t, 0.7); i.noise(o, t, { d: 0.5, g: 0.35, type: 'lowpass', f: 3000, f2: 200 });
    i.tone(o, t + 0.2, { f: 520, f2: 45, d: 2.2, g: 0.2, type: 'sawtooth', lp: 1400, vib: 0.06, vibRate: 9 });
    for (let n = 0; n < 6; n++) i.noise(o, t + 0.5 + n * 0.17 + Math.random() * 0.08, { d: 0.05, g: 0.2, type: 'highpass', f: 3000 }); // sparks
    trombone(i, o, t + 2.4, [55, 54, 53, 52], 0.17);
  },
  over: (i, o, t) => { [60, 64, 67].forEach((m) => i.brass(o, t, m, 0.16, 0.08)); [60, 64, 67].forEach((m) => i.brass(o, t + 0.22, m, 0.16, 0.08)); [65, 69, 72].forEach((m) => i.brass(o, t + 0.44, m, 1, 0.09)); claps(i, o, t + 0.6, 40, 2, 0.09); },
  drumroll: (i, o, t) => { for (let at = 0; at < 1.2; at += 0.05) i.noise(o, t + at, { d: 0.05, g: 0.05 + at * 0.09, f: 340, q: 1.2 }); i.noise(o, t + 1.25, { d: 0.6, g: 0.16, type: 'highpass', f: 5000 }); },
  // the audience
  clap: (i, o, t) => claps(i, o, t),
  gasp: (i, o, t) => gasp(i, o, t),
  boo: (i, o, t) => { for (let n = 0; n < 4; n++) i.tone(o, t + n * 0.03, { f: rand(170, 230), f2: rand(130, 160), d: 0.9, a: 0.15, g: 0.06, type: 'sawtooth', lp: 480 }); },
  laugh: (i, o, t) => { for (let v = 0; v < 3; v++) for (let n = 0; n < 5; n++) { const f = rand(280, 420); i.tone(o, t + v * 0.06 + n * 0.13, { f, f2: f * 0.8, d: 0.07, a: 0.015, g: 0.06, type: 'sawtooth', lp: 1300 }); } },
  // night shift and general use
  phone: (i, o, t) => { for (let r = 0; r < 2; r++) for (let n = 0; n < 12; n++) i.tone(o, t + r * 0.7 + n * 0.035, { f: n % 2 ? 1050 : 1320, d: 0.03, g: 0.1, type: 'triangle' }); },
  buzz: (i, o, t) => { i.tone(o, t, { f: 185, d: 0.6, a: 0.05, g: 0.07, type: 'sawtooth', lp: 1500, vib: 0.05, vibRate: 11 }); },
  swat: (i, o, t) => { i.noise(o, t, { d: 0.06, g: 0.5, f: 900, q: 0.8 }); },
  creak: (i, o, t) => { for (let n = 0; n < 9; n++) i.tone(o, t + n * 0.07 + Math.random() * 0.02, { f: 210 + n * 12, d: 0.04, g: 0.08, type: 'sawtooth', lp: 900 }); },
  clockChime: (i, o, t) => { [64, 60, 62, 55].forEach((m, n) => { i.vibes(o, t + n * 0.4, m, 1.6, 0.11); }); },
  glitch: (i, o, t) => { for (let n = 0; n < 8; n++) i.tone(o, t + n * 0.045, { f: rand(90, 1800), d: 0.035, g: 0.1, type: 'square', lp: 3000 }); },
  // things that happen part way through an event
  toastPop: (i, o, t) => { i.noise(o, t, { d: 0.05, g: 0.4, f: 1700, q: 2 }); i.vibes(o, t + 0.02, 91, 0.9, 0.15); boing(i, o, t, 220, 0.18); for (let n = 0; n < 5; n++) coin(i, o, t + 0.5 + n * 0.09, 0.06); },
  danceWin: (i, o, t) => { [67, 71, 74, 79].forEach((m, n) => i.brass(o, t + n * 0.1, m, n === 3 ? 0.6 : 0.09, 0.1)); claps(i, o, t + 0.3, 20, 1.2, 0.08); },
  achoo: (i, o, t) => { i.noise(o, t, { d: 0.75, a: 0.01, g: 0.6, type: 'lowpass', f: 5200, f2: 500 }); i.tone(o, t, { f: 620, f2: 180, d: 0.3, g: 0.22, type: 'sawtooth', lp: 1700 }); for (let n = 0; n < 5; n++) coin(i, o, t + 0.25 + n * 0.08, 0.06, rand(0.8, 1.1)); },
  toss: (i, o, t) => { i.noise(o, t, { d: 0.2, a: 0.04, g: 0.2, f: 700, f2: 2200, q: 2 }); squeak(i, o, t + 0.02, 700, 0.1); },
  boom: (i, o, t) => { thunder(i, o, t, 0.6); i.kick(o, t, 0.8); i.noise(o, t, { d: 0.3, g: 0.5, type: 'lowpass', f: 4000, f2: 300 }); splash(i, o, t + 0.3, 0.12); SFX.coinLost(i, o, t + 0.5); },
  cowLand: (i, o, t) => { i.kick(o, t, 0.9); i.noise(o, t, { d: 0.35, g: 0.5, type: 'lowpass', f: 900, f2: 90 }); moo(i, o, t + 0.7, 1.3); SFX.coinLost(i, o, t + 0.25); },
  soupServed: (i, o, t) => { i.vibes(o, t, 84, 1.2, 0.18); i.tone(o, t + 0.25, { f: 260, f2: 900, d: 0.7, a: 0.05, g: 0.14, vib: 0.18, vibRate: 22 }); for (let n = 0; n < 6; n++) coin(i, o, t + 0.4 + n * 0.09, 0.06); },
  burp: (i, o, t) => { i.tone(o, t, { f: 95, f2: 58, d: 1.1, a: 0.03, g: 0.4, type: 'sawtooth', lp: 620, vib: 0.22, vibRate: 24 }); i.noise(o, t, { d: 0.9, a: 0.05, g: 0.12, f: 380, q: 2 }); for (let n = 0; n < 8; n++) coin(i, o, t + 0.5 + n * 0.07, 0.06); },
  peck: (i, o, t) => { for (let n = 0; n < 3; n++) i.noise(o, t + n * 0.09, { d: 0.03, g: 0.35, f: 1500, q: 5 }); coo(i, o, t + 0.35); },
  cured: (i, o, t) => { SFX.pop(i, o, t); },
  // one signature per event
  'event:payday': (i, o, t) => { i.noise(o, t, { d: 0.05, g: 0.3, f: 2500, q: 2 }); i.vibes(o, t + 0.07, 88, 1, 0.16); for (let n = 0; n < 9; n++) coin(i, o, t + 0.3 + n * 0.08, 0.06, 1 + n * 0.03); },
  'event:cake': (i, o, t) => { i.tone(o, t, { f: 1500, f2: 260, d: 1.4, g: 0.11 }); i.noise(o, t + 1.55, { d: 0.25, g: 0.45, type: 'lowpass', f: 1100, f2: 180 }); chord(i, o, t + 1.75, [72, 76, 79, 84], 0.09); },
  'event:umbrella': (i, o, t) => SFX.umbrella(i, o, t),
  'event:refund': (i, o, t) => { for (let n = 0; n < 12; n++) i.noise(o, t + n * 0.055, { d: 0.03, g: 0.16, f: n % 3 ? 3000 : 1900, q: 6 }); i.vibes(o, t + 0.8, 88, 0.8, 0.14); coin(i, o, t + 1.1); },
  'event:ducks': (i, o, t) => { i.noise(o, t, { d: 2, a: 0.4, g: 0.1, type: 'lowpass', f: 900, f2: 300 }); for (let n = 0; n < 26; n++) (n % 3 ? squeak : quack)(i, o, t + 0.2 + Math.random() * 2, rand(600, 1400), 0.055); },
  'event:chairs': (i, o, t) => { [67, 71, 74, 71, 76, 74, 71, 67].forEach((m, n) => { i.vibes(o, t + n * 0.13, m, 0.25, 0.12); if (n % 2 === 0) i.bass(o, t + n * 0.13, m - 31, 0.12, 0.25); }); i.noise(o, t + 1.1, { d: 0.3, g: 0.22, f: 3500, f2: 400, q: 4 }); },
  'event:gravity': (i, o, t) => { i.tone(o, t, { f: 110, f2: 880, d: 2.2, a: 0.1, g: 0.13, vib: 0.05, vibRate: 5 }); i.tone(o, t, { f: 165, f2: 1318, d: 2.2, a: 0.1, g: 0.08, vib: 0.05, vibRate: 5.7 }); },
  'event:lights': (i, o, t) => { i.noise(o, t, { d: 0.05, g: 0.45, f: 1100, q: 1 }); i.tone(o, t + 0.05, { f: 380, f2: 28, d: 1.2, g: 0.2, type: 'sawtooth', lp: 900 }); [83, 82].forEach((m, n) => i.vibes(o, t + 1.3 + n * 0.3, m, 0.9, 0.08)); },
  'event:twobuttons': (i, o, t) => { SFX.pop(i, o, t); SFX.pop(i, o, t + 0.18); i.tone(o, t + 0.4, { f: 300, f2: 450, d: 0.3, g: 0.1, type: 'triangle' }); i.tone(o, t + 0.75, { f: 450, f2: 300, d: 0.3, g: 0.1, type: 'triangle' }); },
  'event:bill': (i, o, t) => { i.vibes(o, t, 84, 0.5, 0.15); i.vibes(o, t + 0.15, 84, 0.5, 0.15); i.noise(o, t + 0.4, { d: 0.7, g: 0.1, f: 4000, f2: 1700, q: 2 }); trombone(i, o, t + 1, [55, 50], 0.12); },
  'event:trapdoor': (i, o, t) => { SFX.creak(i, o, t); i.noise(o, t + 0.65, { d: 0.09, g: 0.5, f: 420, q: 1 }); i.tone(o, t + 0.75, { f: 1300, f2: 90, d: 1.4, g: 0.17 }); i.kick(o, t + 2.3, 0.6); i.noise(o, t + 2.3, { d: 0.3, g: 0.2, type: 'lowpass', f: 700, f2: 100 }); },
  'event:snitch': (i, o, t) => { i.tone(o, t, { f: 1900, f2: 2500, d: 0.5, a: 0.1, g: 0.08, type: 'sawtooth', lp: 4000 }); i.noise(o, t + 0.6, { d: 0.1, g: 0.2, f: 1500, q: 2 }); [60, 60, 67].forEach((m, n) => i.brass(o, t + 0.8 + n * 0.16, m, n === 2 ? 0.7 : 0.1, 0.1)); },
  'event:tiny': (i, o, t) => { for (let n = 0; n < 6; n++) i.tone(o, t + n * 0.1, { f: 300 * 1.28 ** n, f2: 240 * 1.28 ** n, d: 0.1, g: 0.15, type: 'triangle' }); squeak(i, o, t + 0.75, 1900, 0.1); },
  'event:goose': (i, o, t) => { [0, 0.35, 0.7].forEach((d) => { i.noise(o, t + d, { d: 0.06, g: 0.25, f: 500, q: 2 }); }); honk(i, o, t + 1.2, 330, 0.25, 0.26); honk(i, o, t + 1.6, 370, 0.5, 0.28); },
  'event:disco': (i, o, t) => { for (let n = 0; n < 20; n++) { const at = t + n * 0.24; if (n % 2 === 0) i.kick(o, at, 0.5); else i.noise(o, at, { d: 0.05, g: 0.14, type: 'highpass', f: 7000 }); i.bass(o, at + 0.12, n % 2 ? 48 : 36, 0.1, 0.3); if (n % 4 === 3) claps(i, o, at, 6, 0.04, 0.12); } [72, 75, 79, 75, 77, 74, 72].forEach((m, n) => i.brass(o, t + 0.96 + n * 0.24, m, 0.1, 0.07)); },
  'event:toast': (i, o, t) => { i.noise(o, t + 0.5, { d: 0.06, g: 0.4, f: 700, q: 1 }); for (let n = 0; n < 7; n++) i.noise(o, t + 0.75 + n * 0.15, { d: 0.02, g: 0.2, f: 2600, q: 7 }); },
  'event:horse': (i, o, t) => { for (let n = 0; n < 6; n++) i.tone(o, t + n * 0.17, { f: n % 2 ? 760 : 940, f2: 500, d: 0.05, g: 0.2, type: 'triangle' }); neigh(i, o, t + 1.2); },
  'event:kevin': (i, o, t) => { chord(i, o, t, [72, 76, 79], 0.02); for (let n = 0; n < 5; n++) i.noise(o, t + 0.6 + n * 0.14, { d: 0.05, g: 0.4, f: 900, q: 1 }); i.tone(o, t + 1.5, { f: 280, f2: 200, d: 0.5, g: 0.14, type: 'sawtooth', lp: 900 }); },
  'event:upside': (i, o, t) => { i.tone(o, t, { f: 220, f2: 880, d: 0.6, g: 0.15, vib: 0.1 }); i.tone(o, t + 0.6, { f: 880, f2: 160, d: 0.8, g: 0.15, vib: 0.1 }); SFX.creak(i, o, t + 0.3); },
  'event:bighead': (i, o, t) => { for (let n = 0; n < 5; n++) i.tone(o, t + n * 0.14, { f: 160 * 1.2 ** n, f2: 230 * 1.2 ** n, d: 0.13, g: 0.17, type: 'triangle' }); boing(i, o, t + 0.75, 110, 0.24); },
  'event:pigeon': (i, o, t) => { for (let n = 0; n < 7; n++) i.noise(o, t + n * 0.11, { d: 0.07, a: 0.03, g: 0.2, f: 520, q: 1 }); coo(i, o, t + 1.1); coo(i, o, t + 2.3, 0.12); },
  'event:pie': (i, o, t) => { i.tone(o, t, { f: 1300, f2: 400, d: 1, g: 0.12 }); i.noise(o, t + 1.05, { d: 0.35, g: 0.6, type: 'lowpass', f: 1500, f2: 150 }); trombone(i, o, t + 1.5, [55, 50], 0.12); },
  'event:sneeze': (i, o, t) => { [0.2, 0.9, 1.6].forEach((d, n) => i.tone(o, t + d, { f: 300 + n * 90, f2: 420 + n * 130, d: 0.42, a: 0.12, g: 0.13, type: 'sawtooth', lp: 1300, vib: 0.05, vibRate: 12 })); },
  'event:chicken': (i, o, t) => { SFX.pop(i, o, t + 0.5); cluck(i, o, t + 0.8); cluck(i, o, t + 2); },
  'event:potato': (i, o, t) => { i.tone(o, t, { f: 1200, f2: 300, d: 0.9, g: 0.1 }); i.kick(o, t + 1, 0.4); for (let n = 0; n < 8; n++) SFX.tick(i, o, t + 1.3 + n * 0.3); i.noise(o, t + 1.2, { d: 2.5, a: 0.1, g: 0.05, type: 'highpass', f: 5000 }); },
  'event:cow': (i, o, t) => { i.tone(o, t, { f: 1500, f2: 230, d: 2.9, g: 0.12 }); moo(i, o, t + 1.2, 1.5, 0.12); },
  'event:soup': (i, o, t) => { i.kick(o, t + 0.6, 0.6); i.tone(o, t + 0.6, { f: 190, d: 1.6, g: 0.2, type: 'triangle' }); i.tone(o, t + 0.6, { f: 523, d: 1.1, g: 0.09 }); for (let n = 0; n < 15; n++) i.tone(o, t + 1.1 + n * 0.15, { f: rand(160, 320), f2: rand(400, 700), d: 0.08, g: 0.11 }); },
  'event:blackhole': (i, o, t) => { i.tone(o, t, { f: 240, f2: 30, d: 3.6, a: 0.3, g: 0.3, type: 'sawtooth', lp: 500, vib: 0.05, vibRate: 4 }); i.noise(o, t, { d: 3.4, a: 0.8, g: 0.2, f: 2500, f2: 200, q: 2 }); },
  'event:tax': (i, o, t) => { [48, 47, 44].forEach((m, n) => i.brass(o, t + n * 0.3, m, n === 2 ? 1 : 0.2, 0.15)); i.kick(o, t + 1.7, 0.6); i.noise(o, t + 1.7, { d: 0.08, g: 0.4, f: 700, q: 1 }); SFX.coinLost(i, o, t + 1.95); },
  'event:water': (i, o, t) => { splash(i, o, t, 0.2); i.noise(o, t + 0.2, { d: 2.4, a: 0.6, g: 0.16, type: 'lowpass', f: 350, f2: 1300 }); for (let n = 0; n < 14; n++) i.tone(o, t + 0.5 + n * 0.13, { f: rand(200, 420), f2: rand(500, 900), d: 0.07, g: 0.08 }); },
  'event:robin': (i, o, t) => { [62, 67, 67, 71, 74].forEach((m, n) => i.brass(o, t + [0, 0.17, 0.34, 0.45, 0.6][n], m, n === 4 ? 0.6 : 0.12, 0.09)); i.noise(o, t + 1.3, { d: 0.25, a: 0.02, g: 0.2, f: 1200, f2: 4000, q: 3 }); i.tone(o, t + 1.56, { f: 190, d: 0.4, g: 0.2, type: 'triangle', vib: 0.1, vibRate: 30 }); },
  'event:hotseat': (i, o, t) => { i.noise(o, t, { d: 1.5, a: 0.1, g: 0.14, type: 'highpass', f: 3500 }); for (let n = 0; n < 5; n++) i.tone(o, t + n * 0.18, { f: 392 * 1.12 ** n, d: 0.13, g: 0.14, type: 'square', lp: 1800 }); i.brass(o, t + 0.95, 60, 0.7, 0.14); i.brass(o, t + 0.95, 66, 0.7, 0.14); },
  'event:twice': (i, o, t) => { [0, 0.42].forEach((d) => { [60, 66, 71].forEach((m) => i.vibes(o, t + d, m, 0.7, 0.1)); i.kick(o, t + d, 0.4); }); i.tone(o, t + 0.9, { f: 200, f2: 1200, d: 0.7, g: 0.1, type: 'triangle', vib: 0.08 }); },
};

// ---- music. Steps are swung eighths, eight to a bar. '.' rests.
const TUNES = {
  menu: { bpm: 116, bars: [[41, 'maj'], [38, 'min'], [43, 'min'], [36, 'dom'], [41, 'maj'], [45, 'min'], [43, 'min'], [36, 'dom']],
    lead: ['77 . 76 77 . 81 . 79', '. . 77 . 74 . 72 .', '70 . 74 . 77 . 79 76', '. . 72 . . . 71 72', '77 . 76 77 . 84 . 81', '. . 79 . 76 . . 72', '74 . 77 74 . 70 . 67', '72 . 71 72 . . . .'], snaps: true },
  table: { bpm: 98, bars: [[38, 'min'], [38, 'min'], [43, 'min'], [38, 'min'], [46, 'dom'], [45, 'dom'], [38, 'min'], [45, 'dom']],
    lead: ['. . 69 68 69 . . 74', '. 72 . . . . . .', '. . 70 69 70 . . 75', '. 74 . 69 . . . .', '74 . . 73 74 . 77 .', '. 76 . . 73 . 69 .', '. 65 . 64 65 . 62 .', '. . . . 61 . . .'], snaps: true },
  danger: { bpm: 82, pedal: true, bars: [[40, 'dim'], [40, 'dim'], [41, 'dim'], [39, 'dim']],
    lead: ['76 . . . . . 82 .', '. . . . . . . .', '77 . . . . 83 . .', '. . . 75 . . . .'], heart: true },
  night: { bpm: 60, sparse: true, bars: [[45, 'min'], [41, 'maj'], [38, 'min'], [40, 'dom']],
    lead: ['76 . . . . 72 . .', '. . . 69 . . . .', '74 . . . . . 77 .', '. . . . 68 . . .'] },
  winner: { bpm: 138, brass: true, bars: [[43, 'maj'], [40, 'min'], [36, 'maj'], [38, 'dom']],
    lead: ['79 . 78 79 . 83 . 86', '. 83 . 79 . 76 . .', '76 . 79 . 84 . 83 81', '. 78 . 81 . 74 . .'], snaps: true },
};
const CHORDS = { maj: [0, 4, 7, 9], min: [0, 3, 7, 10], dom: [0, 4, 7, 10], dim: [0, 3, 6, 9] };

function playStep(i, out, tune, step, t, eighth, heat) {
  const bar = Math.floor(step / 8) % tune.bars.length, s = step % 8, beat = s / 2;
  const [root, kind] = tune.bars[bar];
  const up = heat >= 5 && !tune.sparse ? 1 : 0; // the last lamp nudges the whole band sharp
  const notes = CHORDS[kind];
  if (tune.sparse) {
    if (s === 0) i.bass(out, t, root, 1.6, 0.2);
  } else if (tune.pedal) {
    if (s % 2 === 0) i.bass(out, t, root + (beat === 3 ? 1 : 0) + up, eighth * 1.6, 0.26);
  } else if (Number.isInteger(beat)) {
    const next = tune.bars[(bar + 1) % tune.bars.length][0];
    const walk = [0, notes[1], notes[2], next - root + (next > root ? -1 : 1)][beat];
    i.bass(out, t, root + (walk > 9 ? walk - 12 : walk) + up, eighth * 1.7, 0.3);
  }
  if (!tune.sparse) {
    if (s % 2 === 0) i.brush(out, t, 0.035, true);
    if (s === 2 || s === 6) { i.brush(out, t, 0.08); if (tune.snaps) i.snap(out, t, 0.09); }
    if (s === 3 || s === 7) i.brush(out, t, 0.035);
    if (heat >= 2 && s % 2 === 0) i.ride(out, t, 0.02 + heat * 0.005);
    if (heat >= 2 && (s === 3 || s === 7)) i.ride(out, t, 0.02);
  }
  if (tune.heart && s === 0) { i.kick(out, t, 0.4); i.kick(out, t + 0.2, 0.28); }
  const n = tune.lead[bar].split(' ')[s];
  // Let the tune drop out now and then so it does not wear out its welcome.
  const rest = !tune.brass && !tune.sparse && Math.floor(step / (8 * tune.bars.length)) % 3 === 2;
  if (n !== '.' && !rest) {
    if (tune.brass) i.brass(out, t, +n - 12, eighth * 0.9, 0.075);
    i.vibes(out, t, +n + up, tune.sparse ? 2.4 : 0.8, tune.sparse ? 0.08 : 0.085);
  }
  if ((s === 3 || s === 6) && !tune.pedal && !tune.sparse) notes.slice(1).forEach((c) => i.vibes(out, t, root + 24 + c + up, 0.22, 0.026));
  if (heat >= 3 && s % 2 === 0) i.tone(out, t, { f: hz(root + 36 + (s % 4 ? 1 : 0) + up), d: eighth * 1.6, a: 0.06, g: 0.012 * heat, type: 'sawtooth', lp: 1200, vib: 0.012, vibRate: 13 });
  if (heat >= 4) i.noise(out, t, { d: 0.05, g: 0.05, f: 380, q: 1.2 });
  if (heat >= 5) i.tone(out, t + eighth / 2, { f: hz(root + 48 + (s % 2)), d: 0.07, g: 0.035, type: 'triangle' });
}
const stepLength = (tune, heat) => 30 / (tune.bpm + heat * (tune.sparse ? 0 : 7));
const swing = (step, len) => (step % 2 ? len * 0.3 : 0);

// ---- gibberish
const VOWELS = { a: [800, 1250], e: [480, 1950], i: [310, 2300], o: [500, 900], u: [350, 750], y: [330, 2050] };
const TIMBRE = { fern: ['triangle', 6], otto: ['sawtooth', 4], gus: ['sawtooth', 5], mina: ['square', 5], pip: ['square', 7], edna: ['sawtooth', 9] };
function babbleAt(ctx, i, out, t0, charId, text) {
  const v = CHAR[charId]?.voice ?? 1, [type, q] = TIMBRE[charId] ?? ['sawtooth', 5];
  const syl = (text.toLowerCase().match(/[aeiouy]+|[.,!?]+/g) ?? ['a']).slice(0, 18);
  const loud = /!|[A-Z]{3}/.test(text) ? 1.35 : 1;
  const count = syl.length, len = 0.105 / (0.8 + v * 0.2);
  let t = t0;
  syl.forEach((s, n) => {
    if (/[.,!?]/.test(s)) { t += 0.09; return; }
    const [f1, f2] = VOWELS[s[0]], size = 0.85 + v * 0.17; // small puppet, small mouth
    const base = 165 * v * (1 + 0.16 * Math.sin(n * 2.4 + text.length)) * (/\?/.test(text) ? 1 + 0.35 * (n / count) : 1.08 - 0.16 * (n / count)) * (loud > 1 ? 1.15 : 1);
    const o = ctx.createOscillator(), g = ctx.createGain(), d = len * Math.min(1.7, 0.8 + s.length * 0.35);
    o.type = type;
    o.frequency.setValueAtTime(base * 1.05, t);
    o.frequency.linearRampToValueAtTime(base * 0.94, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.42 * loud * (type === 'triangle' ? 1.8 : 1), t + 0.018);
    g.gain.linearRampToValueAtTime(0.0001, t + d);
    for (const [f, w] of [[f1 * size, 1], [f2 * size, 0.55]]) {
      const b = ctx.createBiquadFilter(), bg = ctx.createGain();
      b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q * 0.7; bg.gain.value = w;
      o.connect(b).connect(bg).connect(g);
    }
    g.connect(out);
    o.start(t); o.stop(t + d + 0.02);
    if (n % 2 === 0) i.noise(out, t - 0.012 < t0 ? t0 : t - 0.012, { d: 0.025, g: 0.07, f: 1800 * size, q: 1.5 });
    t += d + 0.012;
  });
  return t - t0;
}

// ---- what each happening sounds like
/** Sound names for one fx item. Exported so the preview page and checks can walk through them. */
export function soundsFor(x, info = {}) {
  switch (x.k) {
    case 'turn': return [x.must ? 'mustPress' : info.mine ? 'yourTurn' : 'turn'];
    case 'press': return ['press'];
    case 'pass': return x.timedOut ? ['timeout', 'lamp'] : ['pass', 'lamp'];
    case 'event': return [`event:${x.id}`];
    case 'coins':
      // These arrive together with a louder sound that already covers them.
      if (['payday', 'cake', 'ducks', 'refund', 'goose', 'tax', 'death', 'fake', 'disco', 'toast', 'potato', 'cow', 'soup', 'blackhole', 'burp'].includes(x.why)) return [];
      return [x.d < 0 ? 'coinLost' : x.d > 2 ? 'coins' : 'coin'];
    case 'move': return x.why === 'gift' ? ['slide'] : [];
    case 'caught': return ['coin'];
    case 'grabbed': return [x.what === 'cake' ? 'cakeGrab' : 'duckGrab'];
    case 'lapEnd': return [{ lights: 'lightsOn', twobuttons: 'pop' }[x.what] ?? 'pop'];
    case 'waterEnd': return ['drain'];
    case 'voted': return ['vote'];
    case 'react': return [x.e];
    case 'skipped': case 'say': return [];
    default: return SFX[x.k] ? [x.k] : []; // fake, umbrella, lift, regrow, climb, bite, gooseBroke, gooseLeaves, gravityEnd, offer, due, kept, welch, dareDone, death, over
  }
}
export const SFX_NAMES = Object.keys(SFX);
export const MUSIC_KINDS = Object.keys(TUNES);

export function createAudio({ context } = {}) {
  const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const ctx = context ?? new Ctx({ latencyHint: 'interactive' });

  // buses -> limiter -> safety curve -> speakers
  const out = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let n = 0; n < curve.length; n++) { const x = n / 1024 - 1, a = Math.abs(x); curve[n] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25)); }
  out.curve = curve;
  out.connect(ctx.destination);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 18; limiter.attack.value = 0.002; limiter.release.value = 0.16;
  const trim = ctx.createGain();
  trim.gain.value = 0.75; // the browser adds make-up gain after its compressor
  limiter.connect(trim).connect(out);
  const bus = () => { const g = ctx.createGain(); g.connect(limiter); return g; };
  const musicBus = bus(), sfxBus = bus(), voiceBus = bus();

  // A small tiled room.
  const verb = ctx.createConvolver();
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.9), ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let n = 0; n < d.length; n++) d[n] = (Math.random() * 2 - 1) * (1 - n / d.length) ** 3.5; }
  verb.buffer = ir;
  const verbGain = ctx.createGain();
  verbGain.gain.value = 0.16;
  verb.connect(verbGain).connect(limiter);
  musicBus.connect(verb); sfxBus.connect(verb);

  const inst = instruments(ctx);
  const vol = { music: 0.6, sfx: 0.9, voice: 1 };
  const apply = () => {
    const t = ctx.currentTime;
    musicBus.gain.setTargetAtTime(vol.music * vol.music * 1.3, t, 0.03);
    sfxBus.gain.setTargetAtTime(vol.sfx * vol.sfx * 1.9, t, 0.03);
    voiceBus.gain.setTargetAtTime(vol.voice * vol.voice * 1.3, t, 0.03);
  };
  musicBus.gain.value = vol.music ** 2 * 1.3; sfxBus.gain.value = vol.sfx ** 2 * 1.9; voiceBus.gain.value = 1.3;

  const panned = (pan, to, life) => {
    if (!pan || !ctx.createStereoPanner) return to;
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(to);
    if (!context) setTimeout(() => p.disconnect(), life * 1000);
    return p;
  };

  let heat = 0, track = null, kindNow = null, timer = null;
  function schedule() {
    if (!track || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + (globalThis.document?.hidden ? 1.4 : 0.25);
    if (track.next < ctx.currentTime - 0.3) track.next = ctx.currentTime + 0.05; // asleep for a while
    while (track.next < ahead) {
      const len = stepLength(track.tune, heat);
      playStep(inst, track.gain, track.tune, track.step, track.next + swing(track.step, len), len, heat);
      track.next += len; track.step++;
    }
  }

  const recent = new Map();
  let lastTick = '', nextBeat = 0;

  const api = {
    ctx, voiceBus,
    unlock() { return ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : Promise.resolve(); },
    setVolumes(v = {}) {
      for (const k of Object.keys(vol)) if (Number.isFinite(v[k])) vol[k] = clamp(v[k], 0, 1);
      apply();
    },
    music(kind) {
      kind = TUNES[kind] ? kind : null;
      if (kind === kindNow) return;
      kindNow = kind;
      if (track) {
        const old = track.gain;
        old.gain.setTargetAtTime(0, ctx.currentTime, 0.18);
        setTimeout(() => old.disconnect(), 2500);
      }
      track = null;
      if (!kind) { clearInterval(timer); timer = null; return; }
      const gain = ctx.createGain();
      gain.connect(musicBus);
      track = { tune: TUNES[kind], gain, step: 0, next: ctx.currentTime + 0.12 };
      timer ??= setInterval(schedule, 60);
      schedule();
    },
    setHeat(h) { heat = clamp(Math.round(h) || 0, 0, 5); },
    sfx(name, { pan = 0, at = 0 } = {}) {
      const s = SFX[name];
      if (!s || (!context && ctx.state !== 'running')) return;
      // Six people catching coins at once should not become a wall of noise.
      const t = ctx.currentTime;
      if (!context && t - (recent.get(name) ?? -1) < 0.045) return;
      recent.set(name, t);
      s(inst, panned(pan, sfxBus, 6), t + at + 0.005);
    },
    babble(charId, text, { pan = 0 } = {}) {
      if (!context && ctx.state !== 'running') return { seconds: Math.min(2.2, String(text).length * 0.05) };
      return { seconds: babbleAt(ctx, inst, panned(pan, voiceBus, 6), ctx.currentTime + 0.02, charId, String(text)) };
    },
    /** info: { pan, char, mine }. char is needed for `say`. Returns { seconds } when a puppet talks. */
    fx(x, info = {}) {
      if (x.k === 'say') return x.bot && info.char ? api.babble(info.char, x.text, info) : null;
      soundsFor(x, info).forEach((s, n) => api.sfx(s, { pan: info.pan, at: n * 0.12 }));
      return null;
    },
    /** Pass the latest match state each frame. Ticks out the last three seconds of a turn. */
    clock(s) {
      if (!s || s.phase !== 'turn') { nextBeat = 0; return; }
      const left = Math.ceil((s.phaseEnds - s.now) / 1000), key = `${s.phaseAt}|${left}`;
      if (left >= 1 && left <= 3 && key !== lastTick) { lastTick = key; api.sfx(left === 1 ? 'tickLast' : 'tick'); }
      const t = ctx.currentTime;
      if (s.danger && t >= nextBeat) { nextBeat = t + clamp(0.55 + left * 0.055, 0.55, 1.2); api.sfx('heartbeat'); }
    },
    /** For checks: write a whole tune into an offline context. */
    renderMusic(kind, seconds, h = 0) {
      const tune = TUNES[kind];
      for (let step = 0, t = 0.05; t < seconds; step++) { const len = stepLength(tune, h); playStep(inst, musicBus, tune, step, t + swing(step, len), len, h); t += len; }
    },
  };
  return api;
}
