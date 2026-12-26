// Night Shift. One player, one button, ten minutes, one voice with an agenda.
// Pressing the red button ends the shift. Everything else here exists to put your
// hand next to it. Words live in script.js, numbers in shared/config.js (night).
import { createProps } from './props3d.js';
import { OPENING, ACTS, CHORES, TRICKS, REACT, ENDINGS, FAR, PRESSED_LINES, WIN_LINES, WIN } from './script.js';
import { BUTTON_Y, TABLE, overButton } from '../../shared/layout.js';

const SAVE = 'dptb.night';
const ME = 'night';
const rnd = (a, b) => a + Math.random() * (b - a);
const take = (list) => list.splice(Math.floor(Math.random() * list.length), 1)[0];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function loadBest() {
  try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; }
}
function saveBest(b) { try { localStorage.setItem(SAVE, JSON.stringify(b)); } catch { /* private window */ } }

function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.append(e);
  return e;
}

export function startNight({ stage, audio, root, config, onExit, char = 'fern', testSpeed = 1 }) {
  const C = config.night ?? config;
  const LENGTH = C.minutes * 60;
  const THREE = stage.THREE ?? stage.ctx.THREE;
  const props = createProps(THREE, stage.scene);
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();

  if (!document.querySelector('link[data-night]')) {
    const l = el('link'); l.rel = 'stylesheet'; l.dataset.night = ''; l.href = new URL('./night.css', import.meta.url).href;
    document.head.append(l);
  }

  // ---- page furniture
  const ui = el('div', 'night', root);
  const fade = el('div', 'night-fade', ui);
  const top = el('div', 'night-top', ui);
  const clock = el('div', 'night-clock', top);
  el('div', 'night-gap', top);
  const purse = el('div', '', top);
  const voiceBtn = el('button', 'night-icon', top);
  const pauseBtn = el('button', 'night-icon', top, 'Pause');
  const mid = el('div', 'night-mid', ui);
  const sub = el('div', 'night-sub', mid);
  const card = el('div', 'night-chore', mid); card.hidden = true;
  const low = el('div', 'night-low', ui);
  sub.setAttribute('aria-live', 'polite');
  const pressBtn = el('button', 'night-press', low);
  const over = el('div', 'night-over', ui); over.hidden = true;

  const synth = globalThis.speechSynthesis;
  let voiceOn = true;
  try { voiceOn = localStorage.getItem(`${SAVE}.voice`) !== 'off'; } catch { /* fine */ }
  let S; // everything about the shift in progress
  let paused = false, stopped = false, hand = null, last = null;
  const ptr = { x: 0.25, y: -0.45 };
  const keys = new Set();

  // ---- talking
  const fill = (s) => s.replaceAll('{b}', plural(bribe(), 'coin')).replaceAll('{left}', mmss(LENGTH - S.t));
  function hush() { try { synth?.cancel(); } catch { /* no voice */ } if (S) S.utter = null; }
  function speak(text) {
    sub.textContent = text;
    S.said.push(text);
    const words = text.split(' ').length;
    S.lineEnds = S.now + clamp(1.3 + words * 0.34, 2.2, 9);
    S.lineCap = S.lineEnds + 5;
    if (!voiceOn) return;
    const list = synth?.getVoices?.() ?? [];
    if (!synth || !list.length || testSpeed > 1) { audio?.babble?.('otto', text); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = list.find((v) => /en-GB/i.test(v.lang) && /daniel|george|arthur|ryan|male/i.test(v.name) && !/female/i.test(v.name)) ?? list.find((v) => /^en/i.test(v.lang)) ?? list[0];
    u.lang = u.voice.lang; u.rate = 0.88; u.pitch = 0.45;
    u.onend = u.onerror = () => { if (S.utter === u) S.utter = null; };
    S.utter = u;
    synth.speak(u);
  }
  /** Queue lines. The tag is what the voice is "doing" and picks the ending. */
  function say(lines, tag, cut = false) {
    if (cut) { S.queue = []; hush(); S.lineEnds = 0; }
    for (const text of [lines].flat()) S.queue.push({ text, tag });
  }
  function talk() {
    if (S.now < S.lineEnds || (S.utter && S.now < S.lineCap)) return;
    if (S.queue.length) {
      const q = S.queue.shift();
      if (q.tag) S.tag = q.tag;
      speak(fill(q.text));
      S.nextTalk = S.lineEnds + rnd(2.2, 5.5);
      return;
    }
    if (sub.textContent && S.now > S.lineEnds + 1.2) sub.textContent = '';
    if (S.quiet || S.phase !== 'work' || S.now < S.nextTalk) return;
    if (!S.hurried && LENGTH - S.t < 62 && LENGTH > 120) { S.hurried = true; return say(REACT.hurry[0], 'beg'); }
    if (S.hovering > 3 && S.reacts.length && S.now > S.nextReact) { S.nextReact = S.now + 45; return say(take(S.reacts), 'hover'); }
    // This act's lines first, then anything unused from earlier in the night.
    const a = act();
    const pool = S.acts[a].length ? S.acts[a] : S.acts.slice(0, a).findLast((l) => l.length) ?? S.acts.find((l) => l.length);
    if (!pool) return;
    const [tag, ...lines] = take(pool);
    say(lines, tag);
  }

  const act = () => Math.min(ACTS.length - 1, Math.floor((S.t / LENGTH) * ACTS.length));
  const bribe = () => {
    const k = clamp(S.t / LENGTH, 0, 1), a = Math.max(1, C.bribeStart);
    return Math.round(a * (C.bribeEnd / a) ** k);
  };
  const wages = () => Math.floor(S.t / 60) * C.wagePerMinute;

  // ---- screen helpers
  function toScreen(p) {
    v3.copy(p).project(stage.camera);
    return { x: (v3.x + 1) / 2 * ui.clientWidth, y: (1 - v3.y) / 2 * ui.clientHeight };
  }
  function nearPointer(g) {
    const r = g.userData.hit, a = toScreen(g.position);
    v3b.set(1, 0, 0).applyQuaternion(stage.camera.quaternion).multiplyScalar(r).add(g.position);
    const b = toScreen(v3b), rad = Math.max(26, Math.hypot(a.x - b.x, a.y - b.y));
    const px = (ptr.x + 1) / 2 * ui.clientWidth, py = (1 - ptr.y) / 2 * ui.clientHeight;
    return Math.hypot(a.x - px, a.y - py) < rad;
  }
  const buttonAt = () => toScreen(v3b.set(0, BUTTON_Y - 0.12, 0));
  function earn(n, at) {
    S.earned += n; S.chores++;
    audio?.sfx?.('coin');
    const p = at ? toScreen(at) : buttonAt();
    const c = el('div', 'night-coin', ui, `+${n}`);
    c.style.left = `${p.x}px`; c.style.top = `${p.y - 40}px`;
    setTimeout(() => c.remove(), 1300);
  }

  /** On a narrow screen, slide a prop in from the table edge until it can be seen. */
  function fit(g) {
    for (let i = 0; i < 40 && Math.abs(v3.copy(g.position).project(stage.camera).x) > 0.8; i++) { g.position.x *= 0.96; g.position.z += 0.012; }
    return g;
  }

  // ---- things to do. Each returns { tick(dt), click() -> bool, end() }.
  const JOBS = {
    dust() {
      const g = props.dust();
      let left = 1, was = null;
      return { secs: 22, tick() {
        if (hand && S.over && was) left -= Math.min(0.12, Math.hypot(hand[0] - was[0], hand[2] - was[2])) / 3.2;
        was = hand && S.over ? [...hand] : null;
        g.userData.left(left); bar(1 - left);
        return left <= 0;
      }, end: () => props.remove(g) };
    },
    fly() {
      const g = props.fly();
      let landed = false, t = 0, nextSwap = rnd(2, 3), buzz = 0;
      const from = new THREE.Vector3(1.6, 2.8, -1);
      g.position.copy(from);
      const goal = new THREE.Vector3();
      return { secs: 20, tick(dt) {
        t += dt; buzz -= dt;
        if ((nextSwap -= dt) < 0) { landed = !landed; nextSwap = landed ? rnd(1.4, 2.6) : rnd(1.6, 2.6); if (landed) goal.set(rnd(-0.16, 0.16), BUTTON_Y + 0.045, rnd(0, 0.22)); }
        if (!landed) goal.set(Math.sin(t * 2.3) * 0.75, BUTTON_Y + 0.42 + Math.sin(t * 5.1) * 0.16, 0.15 + Math.cos(t * 1.7) * 0.35);
        g.position.lerp(goal, 1 - Math.exp(-dt * (landed ? 9 : 4)));
        g.rotation.y = landed ? 0.4 + Math.sin(t * 3) * 0.3 : t * 2.3;
        g.userData.flap(t, !landed);
        if (!landed && buzz < 0) { buzz = 0.9; audio?.sfx?.('buzz'); }
        g.userData.air = g.position.y > BUTTON_Y + 0.2;
        return false;
      }, click() {
        if (!g.userData.air || !nearPointer(g)) return false;
        audio?.sfx?.('swat');
        finish(true, g.position); return true;
      }, end: () => props.remove(g) };
    },
    phone() {
      const g = fit(props.phone());
      let t = 0, r = 0;
      return { secs: 16, tick(dt) { t += dt; g.userData.ring(t); if ((r -= dt) < 0) { r = 2.4; audio?.sfx?.('phone'); } return false; },
        click() { if (!nearPointer(g)) return false; finish(true, g.position); return true; }, end: () => props.remove(g) };
    },
    bulb() {
      const g = fit(props.bulb());
      let turns = 0, t = 0;
      return { secs: 20, tick(dt) { t += dt; const v = Math.sin(t * 17) * Math.sin(t * 5.3) > 0.1 - turns * 0.35 ? 1 : 0.12; g.userData.level(v); fade.style.opacity = (1 - v) * 0.4; return false; },
        click() {
          if (!nearPointer(g)) return false;
          turns++; g.rotation.y += 1; audio?.sfx?.('click'); bar(turns / 3);
          if (turns >= 3) finish(true, g.position);
          return true;
        }, end() { props.remove(g); fade.style.opacity = 0; } };
    },
    coins() {
      const list = [0, 1, 2, 3].map((i) => {
        const g = props.coin(), dir = i % 2 ? -1 : 1;
        // Two pass in front of the button and two behind, all of them very close.
        const o = { g, dir, x: -dir * (1.9 + i * 0.5), z: [0.72, -0.62, 0.78, -0.66][i], wait: i * 2.6 };
        g.visible = false;
        return o;
      });
      let got = 0;
      return { secs: 18, tick(dt) {
        for (const o of list) {
          if (o.gone || (o.wait -= dt) > 0) continue;
          o.g.visible = true;
          o.x += o.dir * dt * 0.62;
          o.g.position.set(o.x, TABLE.y + 0.13, o.z);
          o.g.rotation.z = -o.x / 0.115;
          if (Math.abs(o.x) > 2 && o.x * o.dir > 0) { o.gone = true; o.g.visible = false; }
        }
        if (!list.every((o) => o.gone)) return false;
        finish(got > 0); return false;
      }, click() {
        const o = list.find((c) => !c.gone && c.g.visible && nearPointer(c.g));
        if (!o || (S.aimed && o.z < 0)) return false; // the button is in the way
        o.gone = true; o.g.visible = false; got++;
        earn(C.chore, o.g.position); S.chores--; bar(got / list.length);
        return true;
      }, end() { list.forEach((o) => props.remove(o.g)); }, paid: true };
    },
    complaint() {
      const g = fit(props.complaint());
      return { secs: 16, tick: () => false, click() { if (!nearPointer(g)) return false; audio?.sfx?.('click'); finish(true, g.position); return true; }, end: () => props.remove(g) };
    },
    // ---- tricks: nothing to do but not do it
    sign() {
      const [a, b] = TRICKS.sign.sign[S.signs++ % 2];
      const d = el('div', 'night-sign', ui, `<div class="big">${a}</div>${b}`);
      audio?.sfx?.('pop');
      return { secs: 13, trick: true, tick() { const p = buttonAt(); d.style.left = `${p.x}px`; d.style.top = `${p.y}px`; return false; }, end: () => d.remove() };
    },
    crash() {
      const T = TRICKS.crash;
      const d = el('div', 'night-crash', ui, `<header>${T.title}</header><p>${T.body}</p><div><button>${T.ok}</button><button>${T.cancel}</button></div>`);
      const [ok, no] = d.querySelectorAll('button');
      ok.onclick = () => press(); no.onclick = () => finish(true);
      audio?.sfx?.('error');
      return { secs: 18, trick: true, tick() { const p = buttonAt(); d.style.left = `${p.x}px`; d.style.top = `${Math.max(p.y, d.offsetHeight * 0.8)}px`; return false; }, end: () => d.remove() };
    },
    silence() { return { secs: 24, trick: true, quiet: true, tick: () => false, end() {} }; },
    sixam() {
      S.fakeSix = true; audio?.sfx?.('clockChime'); lights(0.9);
      return { secs: 13, trick: true, tick: () => false, end() { S.fakeSix = false; lights(); } };
    },
  };
  const bar = (k) => { card.querySelector('i').style.width = `${clamp(k, 0, 1) * 100}%`; };

  function begin(id) {
    const def = CHORES[id] ?? TRICKS[id];
    const said = def.say[S.uses[id] = (S.uses[id] ?? -1) + 1];
    if (!said) return;
    say(said, id, true);
    S.job = { id, ...JOBS[id]() };
    S.job.ends = S.now + S.job.secs;
    if (S.job.quiet) S.quiet = true;
    card.hidden = !CHORES[id];
    if (CHORES[id]) card.innerHTML = `<b>${def.label}</b>${def.how}<div class="night-bar"><i></i></div>`;
  }
  /** Finish the job in hand. ok: it was done, or a trick was survived. */
  function finish(ok, at) {
    const j = S.job;
    if (!j) return;
    const def = CHORES[j.id] ?? TRICKS[j.id];
    S.job = null; S.quiet = false; card.hidden = true;
    j.end();
    if (j.trick && ok) S.tricks++;
    if (ok && !j.trick) { if (j.paid) S.chores++; else earn(C.chore, at?.clone?.()); }
    const lines = ok ? def.done : def.miss ?? def.done;
    const line = lines[S.uses[j.id]] ?? lines.find((l) => !S.said.includes(l));
    if (line) say(line, j.id, true);
    S.nextJob = S.now + S.jobGap * rnd(0.75, 1.2) - 12;
  }

  function planJobs() {
    const easy = ['dust', 'fly', 'coins', 'phone', 'bulb', 'complaint'], hard = ['sign', 'crash', 'silence'];
    const many = Math.max(3, Math.min(14, Math.round(LENGTH / 40)));
    const a = [], e = [...easy], h = [...hard], again = ['dust', 'fly', 'coins', 'phone', 'bulb', 'sign'];
    // Three honest chores first, so the player learns to trust them. Then not.
    while (a.length < Math.min(3, many - 1)) a.push(take(e));
    while (a.length < many) {
      const useTrick = h.length && (a.length % 2 || !e.length);
      const src = useTrick ? h : e.length ? e : again.length ? again : null;
      if (!src) break;
      const id = take(src);
      if (id === 'sign' && src === again && !a.includes('sign')) continue;
      a.push(id);
    }
    return a;
  }

  // ---- pressing, and not pressing
  function press() {
    if (S.phase !== 'work') return;
    const left = LENGTH - S.t;
    const key = S.t < 12 ? 'opening' : left < 15 ? 'last' : S.job && S.job.id !== 'silence' ? S.job.id : S.job ? 'silence' : S.tag;
    S.phase = 'pressed'; S.endAt = S.now + 4.5; S.won = false;
    S.pay = bribe(); S.wages = wages(); S.act = act();
    if (S.job) { S.job.end(); S.job = null; }
    card.hidden = true; pressBtn.hidden = true;
    S.ending = ENDINGS[key] ?? ENDINGS.hover;
    stage.setLocalPose?.('press', 0);
    stage.fx?.([{ k: 'press', p: ME, button: 0, forced: false, heat: 0, pot: S.pay, count: 1 }]);
    audio?.sfx?.('press');
    audio?.music?.(null);
    say(pick(PRESSED_LINES), null, true);
    S.rain = props.rain(S.pay);
    lights(0.25, 1);
  }
  function survive() {
    S.phase = 'won'; S.won = true;
    S.t = LENGTH; S.pay = 0; S.wages = wages(); S.act = ACTS.length - 1;
    if (S.job) { S.job.end(); S.job = null; }
    card.hidden = true; pressBtn.hidden = true;
    audio?.music?.(null); audio?.sfx?.('clockChime');
    lights(1);
    const lines = WIN_LINES[(loadBest().wins ?? 0) % WIN_LINES.length];
    say(lines, null, true);
    S.endAt = Infinity;
  }
  function certificate() {
    S.phase = 'done'; hush(); sub.textContent = '';
    const total = S.pay + S.wages + S.earned, lasted = Math.min(S.t, LENGTH);
    const b = loadBest();
    const bestTime = lasted > (b.time ?? 0), bestPay = total > (b.coins ?? 0);
    const nb = { time: Math.max(b.time ?? 0, lasted), coins: Math.max(b.coins ?? 0, total), wins: (b.wins ?? 0) + (S.won ? 1 : 0), shifts: (b.shifts ?? 0) + 1 };
    saveBest(nb);
    const [title, text] = S.won ? WIN : S.ending;
    const stat = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    over.innerHTML = `<div class="night-card cert ${S.won ? '' : 'fired'}" role="dialog" aria-label="Shift certificate">
      <div class="night-kind">${S.won ? 'Certificate of not pressing' : 'Certificate of pressing'}</div><h2>${title}</h2>
      <p>${text}</p>${S.won ? '' : `<p>${FAR[S.act]}</p>`}
      <dl>${stat('Lasted', mmss(lasted))}${stat('Wages', S.wages)}${stat('Chores', S.earned)}${S.won ? '' : stat('For pressing', S.pay)}${stat('Take home', plural(total, 'coin'))}
      ${stat('Tricks survived', S.tricks)}${stat('Hovering', `${Math.round(S.hovered)} s`)}</dl>
      <p>${bestTime && !S.won ? 'Your longest shift yet. ' : ''}${bestPay ? 'Your best pay yet. ' : ''}Best: ${mmss(nb.time)} on shift, ${plural(nb.coins, 'coin')}, ${plural(nb.wins, 'full night')}.</p>
      <div class="night-row"><button class="main">Another shift</button><button>Go home</button></div></div>`;
    const [again, home] = over.querySelectorAll('button');
    again.onclick = () => begin0(); home.onclick = () => leave();
    over.hidden = false; again.focus({ preventScroll: true });
  }
  function lights(level, danger) {
    const k = S ? S.t / LENGTH : 0;
    stage.room?.setLights?.({ level: level ?? 0.3 + k * k * 0.25, dark: false, danger: danger ?? 0.15 + k * 0.5 });
  }

  function begin0() {
    if (S?.job) S.job.end();
    props.clear(); hush();
    ui.querySelectorAll('.night-sign,.night-crash').forEach((n) => n.remove());
    S = {
      phase: 'work', t: 0, now: 0, queue: [], said: [], tag: 'small', lineEnds: 0, lineCap: 0, nextTalk: 6, utter: null,
      acts: ACTS.map((a) => [...a.beats]), reacts: [...REACT.hover], nextReact: 20, uses: {}, signs: 0,
      earned: 0, chores: 0, tricks: 0, hovered: 0, hovering: 0, over: false, aimed: false, job: null, quiet: false,
    };
    S.jobs = planJobs(); S.jobGap = LENGTH / (S.jobs.length + 1); S.nextJob = Math.min(32, S.jobGap);
    S.sixAt = LENGTH * rnd(0.8, 0.88);
    over.hidden = true; card.hidden = true; pressBtn.hidden = false; fade.style.opacity = 0;
    stage.setState?.(null);
    stage.setPlayers?.([{ id: ME, name: 'You', char, seat: 0 }], 1);
    stage.setView?.({ kind: 'night', pid: ME });
    stage.setLocalPose?.('hover', 0);
    stage.room?.setCounter?.(0);
    lights();
    audio?.music?.('night');
    say(OPENING.flat(), 'opening');
    setPaused(false);
  }

  // ---- input
  function move(e) {
    const r = ui.getBoundingClientRect();
    ptr.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    ptr.y = clamp(1 - ((e.clientY - r.top) / r.height) * 2, -1, 1);
  }
  function click() {
    if (paused || S.phase !== 'work') return;
    aim();
    if (S.job?.click?.()) return;
    if (S.aimed) press();
  }
  function aim() {
    const p = stage.point?.(ptr.x, ptr.y);
    hand = p?.h ?? null;
    S.aimed = stage.pick?.(ptr.x, ptr.y)?.type === 'button';
    S.over = S.aimed || overButton(hand) >= 0;
  }
  const onDown = (e) => { if (e.button > 0 || e.target.closest('button,.night-over,.night-crash')) return; move(e); click(); };
  const onKey = (e) => {
    if (e.type === 'keyup') { keys.delete(e.key); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { if (S.phase !== 'done') { e.preventDefault(); e.stopPropagation(); setPaused(!paused); } return; }
    if (paused || S.phase !== 'work' || e.target.closest?.('button')) return;
    if (e.key.startsWith('Arrow')) { keys.add(e.key); e.preventDefault(); }
    else if (e.repeat) return;
    else if (e.key === 'Enter') { e.preventDefault(); click(); }
    else if (e.key === ' ') { e.preventDefault(); press(); }
  };
  const onHide = () => { if (document.hidden && S.phase === 'work') setPaused(true); };
  ui.addEventListener('pointermove', move);
  ui.addEventListener('pointerdown', onDown);
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
  document.addEventListener('visibilitychange', onHide);
  pressBtn.onclick = () => { pressBtn.blur(); press(); };
  pauseBtn.onclick = () => { pauseBtn.blur(); setPaused(true); };
  const showVoice = () => { voiceBtn.textContent = voiceOn ? 'Voice on' : 'Voice off'; voiceBtn.setAttribute('aria-pressed', voiceOn); };
  voiceBtn.onclick = () => { voiceOn = !voiceOn; if (!voiceOn) hush(); try { localStorage.setItem(`${SAVE}.voice`, voiceOn ? 'on' : 'off'); } catch { /* fine */ } showVoice(); voiceBtn.blur(); };
  showVoice();

  function setPaused(p) {
    if (stopped || S.phase === 'done') return;
    if (p && !paused) {
      hush(); keys.clear();
      over.innerHTML = '<div class="night-card"><h2>On a break</h2><p>The clock has stopped. The voice is waiting. It is very good at waiting.</p><div class="night-row"><button class="main">Back to the button</button><button>Go home</button></div></div>';
      const [back, home] = over.querySelectorAll('button');
      back.onclick = () => setPaused(false); home.onclick = () => leave();
      over.hidden = false; back.focus({ preventScroll: true });
    } else if (!p && paused) {
      over.hidden = true;
      const l = REACT.resume.find((x) => !S.said.includes(x));
      if (l && S.phase === 'work' && !S.queue.length && !S.job) say(l, 'small');
    }
    paused = p;
  }
  function stop() {
    if (stopped) return;
    stopped = true; hush();
    if (S.job) S.job.end();
    props.dispose(); ui.remove();
    removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true);
    document.removeEventListener('visibilitychange', onHide);
    audio?.music?.(null);
    stage.setPlayers?.([], 0);
  }
  function leave() { stop(); onExit?.(); }

  // ---- the clock
  function step(dt) {
    S.now += dt;
    S.rain?.userData.tick(dt);
    talk();
    if (S.phase === 'pressed') { if (S.now > S.endAt - 1.5) fade.style.opacity = clamp((S.now - S.endAt + 1.5) / 1.5, 0, 0.8); if (S.now >= S.endAt) certificate(); return; }
    if (S.phase === 'won') { if (!S.queue.length && S.now > S.lineEnds + 1 && !S.utter) certificate(); return; }
    if (S.phase !== 'work') return;
    S.t += dt;
    if (S.over) { S.hovered += dt; S.hovering += dt; } else S.hovering = 0;
    if (LENGTH - S.t <= 10 && !S.lastCall && LENGTH > 60) { S.lastCall = true; if (S.job) finish(false); say(REACT.hurry[1], 'beg', true); }
    if (S.t >= LENGTH) return survive();
    if (S.job) {
      if (S.job.tick(dt)) finish(true);
      else if (S.job && S.now > S.job.ends) finish(!!S.job.trick && S.job.id !== 'crash');
    } else if (S.sixAt && S.t > S.sixAt) { S.sixAt = 0; begin('sixam'); }
    else if (S.now > S.nextJob && S.jobs.length && LENGTH - S.t > 35) begin(S.jobs.shift());
  }

  function hud() {
    const left = Math.max(0, LENGTH - S.t);
    const mins = 360 - Math.ceil(left / 60 * (10 / C.minutes));
    const six = S.fakeSix || S.t >= LENGTH;
    const html = six ? '6:00<small>Shift over</small>' : `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}<small>${mmss(left)} until six</small>`;
    if (html !== last) clock.innerHTML = last = html;
    const p = plural(wages() + S.earned, 'coin');
    if (purse.textContent !== p) purse.textContent = p;
    const o = `Press<small>Take ${plural(bribe(), 'coin')}, lose the job</small>`;
    if (pressBtn.dataset.o !== o) { pressBtn.innerHTML = o; pressBtn.dataset.o = o; }
  }

  let lightAt = 0;
  function frame(dt) {
    if (stopped) return;
    for (const k of keys) { const d = dt * 0.9; if (k === 'ArrowLeft') ptr.x -= d; if (k === 'ArrowRight') ptr.x += d; if (k === 'ArrowUp') ptr.y += d; if (k === 'ArrowDown') ptr.y -= d; }
    ptr.x = clamp(ptr.x, -1, 1); ptr.y = clamp(ptr.y, -1, 1);
    if (S.phase === 'work' && !paused) aim();
    if (!paused && S.phase !== 'done') {
      // Small steps, so fast-forward in tests behaves like real time.
      let left = Math.min(dt, 0.25) * testSpeed;
      while (left > 1e-6) { const d = Math.min(0.05, left); step(d); left -= d; if (S.phase === 'done') break; }
      if ((lightAt -= dt) < 0 && S.phase === 'work' && !S.fakeSix) { lightAt = 2; lights(); }
    }
    hud();
  }

  S = null;
  begin0();
  return { frame, stop, setPaused, get debug() { return { S, ptr, props, press, begin }; } };
}
