// The sofa phone: one red button, one secret, and a pocket full of coins.
// Everything here works over plain http on a home network, so nothing may
// depend on a secure page. Wake lock and vibration are used only if present.
import { TABLE, BUTTON_Y, PUPPET, buttonXs, seatAngle, seatPos, restHand } from '/shared/layout.js';
import { CHARACTERS, CHAR } from '/shared/characters.js';
import { face } from './faces.js';

const HOLD_MS = 900; // how long a thumb must stay down before the puppet presses
const POSE_MS = 66;
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app'), sheet = $('#sheet'), toastEl = $('#toast');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: a reload just means a new stool */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* same */ } },
};
const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* not allowed yet */ } };
const plural = (n, w = 'coin') => `${n} ${w}${n === 1 ? '' : 's'}`;

let code = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let ws = null, me = null, room = null, state = null, stateAt = 0, error = '';
let wanted = false, tries = 0, retry = 0;
let screen = ''; // which layout is in the page
let mainKey = ''; // which toy is in the middle of the play screen
let accused = null, hand = null, gesture = 'rest', gestureUntil = 0, sentRest = false;
const held = { pad: -1, id: null, x: 0, y: 0, sx: 0, sy: 0, since: 0, trail: [], key: false };
let caught = new Map(); // coin index -> when we grabbed at it

// ---- pictures
const duck = (pink) => {
  const a = pink ? '#f0397a' : '#ffc928', b = pink ? '#d4245f' : '#eda911';
  return `<svg viewBox="-3 -1 106 96" aria-hidden="true"><g stroke="${pink ? '#8f1540' : '#a86a00'}" stroke-width="3" stroke-linejoin="round"><path d="M8 48q-6-14 8-10 8 8 26 6h34q20 4 12 26-8 18-40 18Q12 88 8 48z" fill="${a}"/><circle cx="66" cy="28" r="25" fill="${a}"/></g><path d="M50 49q18 9 34 1" stroke="${a}" stroke-width="7" fill="none"/><path d="M26 60q18 14 34-2-4 20-20 18-12-2-14-16z" fill="${b}"/><path d="M84 28q16-3 14 5-3 7-18 4z" fill="#ff7a3a"/><circle cx="74" cy="22" r="4.5" fill="#1c1710"/></svg>`;
};

// ---- talking to the room
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const act = (a) => send({ k: 'act', a });
const key = () => `dptb:${code}`;

function connect() {
  clearTimeout(retry);
  wanted = true;
  const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  s.onopen = () => s.send(JSON.stringify({ k: 'hello', role: 'player', code, name: store.get('dptb:name') || undefined, char: store.get('dptb:char') || undefined, token: store.get(key()) || undefined }));
  s.onmessage = (e) => { if (s === ws) receive(JSON.parse(e.data)); };
  s.onclose = () => {
    if (s !== ws) return;
    ws = null;
    letGo();
    if (!wanted) return;
    toast('Lost the room. Looking for it…', 60000);
    retry = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++) * (0.8 + Math.random() * 0.4));
  };
}
function quit(why) {
  wanted = false;
  const s = ws; ws = null; s?.close();
  me = room = state = null;
  error = why;
  closeSheet(); hideToast(); draw();
}
function receive(m) {
  switch (m.k) {
    case 'welcome':
      me = m.you; code = m.code; tries = 0; error = ''; state = null;
      if (m.token) store.set(key(), m.token);
      history.replaceState(null, '', `?room=${code}`);
      hideToast(); keepAwake();
      break;
    case 'refused': store.del(key()); quit(m.why); break;
    case 'bye': quit(m.why); break;
    case 'room': {
      room = m.r;
      const mine = room.seats.find((s) => s.id === me);
      if (mine) store.set('dptb:char', mine.char);
      // The host went back to the lobby, which throws the old match away.
      if (state?.phase === 'over' && !room.playing && (room.match === false || (state.players.some((p) => p.bot) && !room.seats.some((s) => s.bot)))) state = null;
      draw();
      break;
    }
    case 'state': {
      const old = state;
      state = m.s; stateAt = performance.now();
      if (state.phase === 'turn' && (old?.phase !== 'turn' || old.turn !== state.turn || old.phaseAt !== state.phaseAt)) {
        letGo(true);
        if (state.turn === me) buzz([60, 50, 60]);
      }
      if (!state.goose) accused = null;
      if (state.phase === 'over' && old?.phase !== 'over') { closeSheet(); if (state.result?.winners.includes(me)) buzz([80, 60, 80, 60, 300]); }
      draw();
      break;
    }
    case 'fx': for (const f of m.f) happening(f); break;
  }
}
const nameOf = (id) => (id === me ? 'You' : state?.players.find((p) => p.id === id)?.name ?? 'Someone');

function happening(f) {
  if (!state) return;
  const mine = f.p === me;
  if (f.k === 'move' && f.to === me && f.why === 'gift') { toast(`${nameOf(f.from)} slipped you ${plural(f.n)}`); buzz(40); }
  if (f.k === 'offer' && f.to === me) { toast(`${nameOf(f.from)}: ${plural(f.n)} if you ${f.ask}`); buzz(30); }
  if (f.k === 'welch' && f.to === me) { toast(`${nameOf(f.from)} walked away without paying`); buzz([30, 30, 30]); }
  if (f.k === 'coins' && mine && f.d < 0) buzz(120);
  if (f.k === 'press' && mine) buzz(200);
  if (f.k === 'fake' && mine) { toast('Fake! That one was a prop.'); buzz([40, 40, 200]); }
  if (f.k === 'bite') { toast(mine ? 'The goose took your coin' : `The goose robbed ${nameOf(f.p)}`); accused = null; draw(); }
  if (f.k === 'gooseBroke' && mine) toast('You had nothing for the goose. It is disappointed.');
  if (f.k === 'umbrella' && mine) toast('Your umbrella took that one');
  if (f.k === 'lift' && mine) { toast(`${nameOf(f.by)} is holding you up`); buzz(60); }
  if (f.k === 'dareDone') { toast('Your secret dare is done. Say nothing.'); buzz([30, 40, 30]); }
  if (f.k === 'pass' && mine && f.timedOut) toast('Too slow. You passed and paid for it.');
}

let toastTimer = 0;
function toast(text, ms = 2600) { toastEl.textContent = text; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, ms); }
function hideToast() { toastEl.classList.remove('show'); }
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* the phone may doze off, like Gus */ } }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return letGo();
  if (!me) return;
  keepAwake();
  if (wanted && !ws) { tries = 0; connect(); }
});

// ---- pages
function draw() {
  const next = !me || !room ? 'join' : !state ? 'lobby' : state.phase === 'over' ? 'over' : 'play';
  const fresh = next !== screen;
  screen = next;
  if (fresh) { mainKey = ''; if (next !== 'play') letGo(); }
  app.classList.toggle('scroll', next !== 'play');
  if (next !== 'play') document.body.className = '';
  ({ join: drawJoin, lobby: drawLobby, over: drawOver, play: drawPlay })[next](fresh);
}

function drawJoin(fresh) {
  if (fresh || !$('form')) {
    app.innerHTML = `<form class="page"><h1>Don't Press the Button</h1><p>This phone is about to become your hand.</p>
      <p class="err" role="alert" hidden></p>
      <label>Room code<input class="code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(code)}" placeholder="ABCD"></label>
      <label>Your name<input name="name" maxlength="14" autocomplete="off" value="${esc(store.get('dptb:name') || '')}" placeholder="Or be named by your puppet"></label>
      <button class="go red">Sit down</button></form>`;
    $('form').onsubmit = (e) => {
      e.preventDefault();
      code = e.target.code.value.toUpperCase().replace(/[^A-Z]/g, '');
      if (code.length !== 4) { error = 'The code is the four letters on the big screen.'; return draw(); }
      store.set('dptb:name', e.target.name.value.trim());
      error = ''; $('.go').disabled = true; $('.go').textContent = 'Finding a stool…';
      connect();
    };
  }
  const err = $('.err');
  err.hidden = !error; err.textContent = error;
  if (error) { $('.go').disabled = false; $('.go').textContent = 'Sit down'; }
}

function drawLobby() {
  const mine = room.seats.find((s) => s.id === me);
  app.innerHTML = `<div class="page"><h1>Hello, ${esc(mine?.name)}</h1><p class="lobbyText">Pick your puppet. Look for yourself on the big screen.</p>
    <div class="cast">${CHARACTERS.map((c) => {
    const s = room.seats.find((x) => x.char === c.id && !x.bot), own = s?.id === me;
    return `<button data-char="${c.id}" class="${own ? 'on' : ''}" aria-pressed="${own}" ${s && !own ? 'disabled' : ''}>${face(c.id)}${c.name}<small>${own ? 'You' : s ? esc(s.name) : 'Free'}</small></button>`;
  }).join('')}</div>
    ${room.host ? '<button class="go red" id="start">Start the match</button>' : '<p>The match starts from the big screen. Shout at whoever is nearest to it.</p>'}
    <button class="light" id="wave">Wave</button></div>`;
  app.querySelectorAll('[data-char]').forEach((b) => { b.onclick = () => send({ k: 'me', char: b.dataset.char }); });
  if ($('#start')) $('#start').onclick = () => send({ k: 'start' });
  $('#wave').onclick = () => { gesture = 'wave'; gestureUntil = performance.now() + 1800; buzz(20); };
}

function drawOver() {
  const r = state.result, won = r.winners.includes(me);
  const rank = [...state.players].sort((a, b) => b.coins - a.coins);
  const dare = r.dares.find((d) => d.p === me);
  app.innerHTML = `<div class="page"><h1>${won ? (r.winners.length > 1 ? 'You share the win' : 'You win') : `${r.winners.map((id) => esc(nameOf(id))).join(' and ')} won`}</h1>
    <p>${esc(nameOf(r.killer))} killed the button on press ${r.press} and lost half ${r.killer === me ? 'your' : 'their'} coins.</p>
    ${dare ? `<p class="card ${dare.won ? 'tier0' : 'tier2'}">Your dare: ${esc(dare.text)} ${dare.won ? 'Done!' : 'Not done.'}</p>` : ''}
    <div class="list">${rank.map((p) => { const d = r.dares.find((x) => x.p === p.id); return `<div>${face(p.char)}<span>${esc(p.name)}<small>${d?.won ? '✓' : '✗'} ${esc(d?.text)}</small></span><span class="coins"><span class="coin"></span>${p.coins}</span></div>`; }).join('')}</div>
    ${room.host ? '<button class="go red" id="again">Play again</button>' : '<p>The next match starts from the big screen.</p>'}</div>`;
  if ($('#again')) $('#again').onclick = () => send({ k: 'start' });
}

// ---- the play screen
function drawPlay(fresh) {
  if (fresh) {
    app.innerHTML = `<div class="play"><div class="top"><div class="who"></div><div class="potline" role="img"></div><div class="coins"></div></div>
      <div class="note" aria-live="polite"></div><div class="main"></div>
      <div class="foot"><div class="row" id="gest">${[['cover', 'Gasp'], ['up', 'Panic'], ['point', 'Point'], ['wave', 'Wave']].map(([p, t]) => `<button class="light" data-p="${p}">${t}</button>`).join('')}</div>
      <div class="row"><button class="teal peek">Hold to peek at dare</button><button id="slip">Slip coins</button></div></div></div>`;
    app.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { gesture = b.dataset.p; gestureUntil = performance.now() + 2200; buzz(15); }; });
    const peek = $('.peek');
    const show = (e) => { e.preventDefault(); openDare(); };
    peek.onpointerdown = show;
    peek.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) show(e); };
    peek.onkeyup = peek.onblur = hideDare;
    peek.oncontextmenu = (e) => e.preventDefault();
    $('#slip').onclick = () => openSlip();
  }
  const s = state, my = s.players.find((p) => p.id === me);
  if (!my) return;
  const active = s.players.find((p) => p.id === s.turn), mine = s.phase === 'turn' && s.turn === me;
  document.body.className = [mine && 'mine', s.danger && 'danger', s.lap.lights > 0 && 'dark'].filter(Boolean).join(' ');
  $('.who').innerHTML = `${face(my.char)}<span>${esc(my.name)}${my.umbrella ? ' ☂' : ''}</span>`;
  $('.top .coins').innerHTML = `<span class="coin"></span><span aria-label="${my.coins} coins">${my.coins}</span>`;
  $('.potline').innerHTML = s.heat === null ? 'Pot ? Lamps ?' : `Pot ${s.pot} ${Array.from({ length: s.lamps }, (_, i) => `<span class="lamp ${i < s.heat ? 'on' : ''}"></span>`).join('')}`;
  $('.potline').setAttribute('aria-label', s.heat === null ? 'You cannot see the pot' : `Pot ${s.pot}, ${s.heat} of ${s.lamps} lamps lit`);
  drawNote(s, my, active, mine);
  drawMain(s, my, active, mine);
  drawSettle(s);
}

function drawNote(s, my, active, mine) {
  const out = [];
  const ev = s.events.filter((e) => e.id !== 'goose' || s.phase === 'event');
  if (s.phase === 'intro') out.push('<div class="big">Peek at your dare</div><p>Nobody else can see it. Act normal.</p>');
  else if (s.pigeon) out.push('<div class="big">Pigeon\'s turn</div><p>It has no plan.</p>');
  else if (s.phase === 'turn' && mine) {
    out.push('<div class="big">Your turn: <span id="clock"></span></div>');
    const o = s.offers.filter((x) => x.to === me && x.status === 'open').slice(-2);
    if (o.length) out.push(`<p>${o.map((x) => `${esc(nameOf(x.from))}: ${plural(x.n)} if you ${x.ask}`).join('<br>')}</p>`);
    else if (s.hot) out.push('<p>Hot seat. You press again, right now.</p>');
    else if (s.water) out.push(`<p>No passing: ${s.water} more ${s.water === 1 ? 'press' : 'presses'} until the water drains.</p>`);
    else if (s.mustPress) out.push('<p>Every lamp is lit. No passing.</p>');
    else if (s.danger) out.push('<p>This press could be the last one.</p>');
  } else if (s.phase === 'turn') out.push(`<div class="big">${esc(active.name)}: <span id="clock"></span></div><p>${s.mustPress ? 'They have to press.' : 'Give them some terrible advice.'}</p>`);
  else if (s.phase === 'pressed') out.push(`<div class="big">${esc(nameOf(s.turn))} pressed it</div><p>Wait for it…</p>`);
  else if (s.phase === 'event') for (const e of ev) out.push(`<div class="card tier${e.tier}"><div class="big">${esc(e.name)}</div>${ev.length < 2 ? `<p>${e.blocked ? 'The umbrella stopped it.' : esc(e.text)}</p>` : ''}</div>`);
  else if (s.phase === 'dying') out.push('<div class="big">The button is dead</div>');
  else out.push('<div class="big">Next…</div>');
  if (s.goose && s.phase !== 'event') {
    // Only people need reporting. The computer players confess on their own.
    out.push(`<p>Goose! Who spoke?</p><div class="names">${s.players.filter((p) => !p.bot).map((p) => `<button data-spoke="${p.id}" class="${accused === p.id ? 'on' : ''}">${p.id === me ? 'Me' : esc(p.name)}</button>`).join('')}</div>`);
  }
  const html = out.join(''), el = $('.note');
  if (el.dataset.html === html) return;
  el.dataset.html = html; el.innerHTML = html;
  el.querySelectorAll('[data-spoke]').forEach((b) => { b.onclick = () => { accused = b.dataset.spoke; send({ k: 'accuse', who: accused }); buzz(20); draw(); }; });
}

function wireFast(fn) {
  const b = $('.grab');
  b.onpointerdown = (e) => { e.preventDefault(); fn(); };
  b.onclick = (e) => { if (e.detail === 0) fn(); };
}

function setMain(k, html) {
  if (mainKey === k) return false;
  mainKey = k;
  letGo(true);
  $('.main').innerHTML = html;
  return true;
}
const RING = '<svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48"/></svg>';

function drawMain(s, my, active, mine) {
  const open = (id) => s.events.find((e) => e.id === id && !e.blocked && !e.data.by);
  if (my.missing) {
    return setMain('missing', `<div class="stamp">${face(my.char)}<div class="big">You are in the basement</div><p>You miss a turn. It smells of soup down here.</p></div>`);
  }
  if (s.phase === 'event') {
    let e = open('cake');
    if (e) {
      if (setMain('cake', '<button class="grab" disabled>Wait…<small>It is still falling</small></button>')) $('.grab').onpointerdown = $('.grab').onclick = () => { act({ t: 'grab', what: 'cake' }); buzz(40); };
      return;
    }
    if ((e = open('ducks'))) return drawDucks(e);
    if ((e = open('gravity'))) return drawCoins(e);
    if ((e = open('disco')) && !e.data.won) { // counts on the way down, so nobody has to lift off neatly
      if (setMain('disco', '<button class="grab">Dance!<small>Tap as fast as you can</small></button>')) wireFast(() => { act({ t: 'grab', what: 'disco' }); buzz(8); });
      return;
    }
    e = s.events.find((x) => x.id === 'potato' && !x.blocked);
    if (e && !e.data.boom) {
      if (e.data.by !== me) return setMain(`potato${e.data.by}`, `<div class="stamp">${face(s.players.find((p) => p.id === e.data.by)?.char)}<div class="big">${esc(nameOf(e.data.by))} has the potato</div></div>`);
      if (setMain('potato', '<button class="grab">Throw it!<small>Quickly. It is ticking</small></button>')) { buzz([60, 30, 60]); wireFast(() => act({ t: 'toss' })); }
      return;
    }
    const won = s.events.find((x) => x.data.by && x.id !== 'potato');
    if (won) return setMain(`won${won.id}`, `<div class="stamp">${won.id === 'ducks' ? duck(true) : ''}<div class="big">${won.data.by === me ? 'Got it!' : `${esc(nameOf(won.data.by))} got it`}</div></div>`);
    if (s.goose && s.events.some((x) => x.id === 'goose')) return setMain('shh', '<div class="stamp"><div class="big">Shhh.</div><p>Say one word and the goose takes a coin. When it starts prowling, report anyone who talks.</p></div>');
  }
  if (s.phase === 'dying') return setMain('dying', '<div class="stamp"><div class="big">Look at the big screen</div></div>');
  if (s.pigeon) return setMain('pigeon', '<div class="stamp"><div class="big">The pigeon has this one</div><p>Hands off. It is thinking.</p></div>');
  if (s.phase === 'turn' && !mine && active.tiny) {
    const k = `lift${s.lifted}${!!my.tiny}`;
    if (s.lifted || my.tiny) return setMain(k, `<div class="stamp">${face(active.char)}<div class="big">${s.lifted ? `${esc(nameOf(s.lifted))} ${s.lifted === me ? 'are' : 'is'} holding ${esc(active.name)}` : 'You are too tiny to lift anyone'}</div></div>`);
    if (setMain(k, `<button class="grab lift">Lift ${esc(active.name)}<small>They cannot reach the button</small></button>`)) $('.grab').onclick = () => { act({ t: 'lift' }); buzz(40); };
    return;
  }
  const canPress = mine && !(my.tiny && !s.lifted), two = s.buttons > 1;
  const k = `pad${mine}${canPress}${two}${s.mustPress}${mine ? s.pot : ''}`;
  if (!mine && mainKey.startsWith('padfalse') && k === mainKey) return;
  const pay = s.pot === null ? 'Take the pot' : `Take ${plural(s.pot)}`;
  const label = (i) => {
    if (!mine) return '<b>Your hand<small>Slide to wiggle it about</small></b>';
    if (!canPress) return '<b>Too tiny<small>Beg someone to lift you</small></b>';
    return `<b>${two ? ['Left', 'Right'][i] : 'Hold to press'}<small>${two ? 'One is fake' : pay}</small></b>`;
  };
  const pads = (mine && two ? [0, 1] : [0]).map((i) => `<button class="pad ${canPress ? '' : 'idle'}" data-i="${i}" aria-label="${canPress ? `Hold to press${two ? [' left', ' right'][i] : ''}` : 'Move your hand'}"><i></i>${RING}${label(i)}</button>`).join('');
  const cost = s.perPass ?? 1;
  const pass = !mine ? '' : `<button id="pass" class="light" ${s.mustPress ? 'disabled' : ''}>${s.mustPress ? 'No passing' : `Pass <small>or flick up. Adds ${plural(cost)}</small>`}</button>`;
  if (!setMain(k, `<div style="display:grid;gap:14px;justify-items:center;width:100%"><div class="pads ${mine && two ? 'two' : ''}">${pads}</div>${pass}</div>`)) return;
  app.querySelectorAll('.pad').forEach(wirePad);
  if ($('#pass')) $('#pass').onclick = pass_;
}
function pass_() { if (state?.mustPress) return nope(); act({ t: 'pass' }); buzz(30); letGo(); }
function nope() { const p = $('.pad'); p?.classList.remove('nope'); void p?.offsetWidth; p?.classList.add('nope'); toast('No passing now'); buzz([30, 30, 30]); }

// ---- the thumb
const isMine = () => state?.phase === 'turn' && state.turn === me && !state.pigeon;
const canPressNow = () => isMine() && !(state.players.find((p) => p.id === me)?.tiny && !state.lifted);

function wirePad(el) {
  const i = +el.dataset.i;
  const at = (e) => {
    const r = el.getBoundingClientRect();
    held.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    held.y = 1 - ((e.clientY - r.top) / r.height) * 2;
    held.trail.push([performance.now(), e.clientY]);
    if (held.trail.length > 12) held.trail.shift();
  };
  el.onpointerdown = (e) => {
    if (held.id !== null) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    Object.assign(held, { pad: i, id: e.pointerId, since: performance.now(), trail: [], key: false, sy: e.clientY });
    at(e); el.classList.add('held'); buzz(10);
  };
  el.onpointermove = (e) => { if (e.pointerId === held.id) at(e); };
  el.onpointerup = (e) => {
    if (e.pointerId !== held.id) return;
    at(e);
    const now = performance.now(), from = held.trail.find(([t]) => now - t < 140) ?? held.trail[0];
    const speed = (from[1] - e.clientY) / Math.max(16, now - from[0]); // px per ms, upwards
    const flicked = isMine() && held.sy - e.clientY > 55 && (speed > 0.35 || held.y > 1.1);
    letGo();
    if (flicked) pass_();
  };
  el.onpointercancel = (e) => { if (e.pointerId === held.id) letGo(); };
  el.oncontextmenu = (e) => e.preventDefault();
  // A keyboard can hold the button too, and a screen reader's click counts as a press.
  el.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); Object.assign(held, { pad: i, id: 'key', x: 0, y: 0, since: performance.now(), key: true, trail: [] }); el.classList.add('held'); } };
  el.onkeyup = (e) => { if (held.key) { e.preventDefault(); letGo(); } };
  el.onclick = (e) => { if (e.detail === 0 && !e.pointerType && canPressNow()) act({ t: 'press', button: i }); };
}
function letGo() {
  if (held.id === null) return;
  held.id = null; held.pad = -1; held.key = false;
  app.querySelectorAll('.pad.held').forEach((p) => p.classList.remove('held'));
  app.querySelectorAll('.ring circle').forEach((c) => { c.style.strokeDashoffset = 301.6; });
}

/** Where the puppet's hand and eyes go for the current thumb. */
function pose(now) {
  const list = state?.players ?? room.seats.map((s, i) => ({ id: s.id, seat: i }));
  const my = list.find((p) => p.id === me), n = Math.max(3, list.length);
  if (!my) return null;
  const a = seatAngle(my.seat, n), fx = -Math.cos(a), fz = -Math.sin(a); // forward, towards the button
  const rx = -fz, rz = fx; // the puppet's right
  const mine = isMine(), down = held.id !== null;
  const x = Math.max(-1.2, Math.min(1.2, held.x)), y = Math.max(-1.2, Math.min(1.6, held.y));
  let h, g = [0, BUTTON_Y, 0], p = 'rest';
  if (down && mine) {
    const bx = buttonXs(state.buttons)[held.pad] ?? 0;
    const near = canPressNow() ? Math.min(1, (now - held.since) / HOLD_MS) : 0;
    // Screen-left is left on the big screen while there are two buttons, else puppet-left.
    h = [bx + (rx * x + fx * y) * 0.34, BUTTON_Y + 0.34 - near * 0.26, (rz * x + fz * y) * 0.34];
    g = [bx, BUTTON_Y, 0]; p = 'hover';
  } else if (down) {
    const r = 1.35 - y * 0.75;
    h = [-fx * r + rx * x * 0.9, TABLE.y + 0.45, -fz * r + rz * x * 0.9];
    g = [h[0], h[1], h[2]]; p = 'hover';
  } else {
    h = restHand(my.seat, n);
    const t = state?.players.find((q) => q.id === state.turn);
    if (t && t.id !== me && !t.missing) { const [tx, tz] = seatPos(t.seat, n); g = [tx, PUPPET.eyeY, tz]; }
  }
  if (now < gestureUntil) {
    p = gesture;
    if (gesture === 'point') {
      h = [-fx * 0.9 + rx * x * 0.4, 1.95, -fz * 0.9 + rz * x * 0.4];
    }
  }
  return { h, g, p, v: 0 };
}

// ---- ducks and drifting coins
function random(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const myOwn = () => Number(String(me).replace(/\D/g, '')) || 1;

function drawDucks(e) {
  // Every phone gets its own pile, so peeking at your neighbour does not help.
  if (setMain(`ducks${e.at}`, '<div class="field locked"></div>')) {
    const f = $('.field'), rnd = random(e.data.seed + myOwn() * 7919);
    const px = 18 + rnd() * 64, py = 20 + rnd() * 60;
    const list = [[px, py, true]];
    for (let i = 0; i < 2; i++) list.push([px + (rnd() - 0.5) * 26, py + (rnd() - 0.5) * 16]);
    for (let i = 0; i < 25; i++) list.push([10 + (i % 5) * 20 + (rnd() - 0.5) * 12, 9 + Math.floor(i / 5) * 20 + (rnd() - 0.5) * 9]);
    f.innerHTML = list.map(([x, y, pink], i) => `<button class="duck" data-pink="${pink ? 1 : ''}" aria-label="${pink ? 'Pink duck' : 'Yellow duck'}" style="left:${Math.max(12, Math.min(88, x))}%;top:${Math.max(10, Math.min(90, y))}%;transform:rotate(${(rnd() * 50 - 25).toFixed(0)}deg);animation-delay:${(i * 0.03).toFixed(2)}s">${duck(pink)}</button>`).join('');
    const tap = (ev) => {
      const b = ev.target.closest('.duck');
      if (!b || f.classList.contains('locked')) return;
      ev.preventDefault();
      if (b.dataset.pink) { act({ t: 'grab', what: 'ducks' }); buzz(80); return; }
      b.style.transform = `translate(${(Math.random() < 0.5 ? -1 : 1) * 180}px,${Math.random() * 160 - 200}px) rotate(300deg)`;
      b.classList.add('gone'); buzz(12);
    };
    f.onpointerdown = tap;
    f.onclick = (ev) => { if (ev.detail === 0) tap(ev); };
  }
}

const SHOWN = 14; // more than this and a small phone is just wallpaper
function drawCoins(e) {
  if (setMain(`gravity${e.at}`, '<div class="field"></div>')) {
    caught = new Map();
    const f = $('.field');
    const take = (ev) => {
      const b = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.fly') ?? null;
      if (b) catchCoin(+b.dataset.n, b);
    };
    f.onpointerdown = (ev) => { ev.preventDefault(); f.releasePointerCapture?.(ev.pointerId); take(ev); };
    f.onpointermove = (ev) => { if (ev.buttons) take(ev); };
    f.onclick = (ev) => { const b = ev.target.closest('.fly'); if (b && ev.detail === 0) catchCoin(+b.dataset.n, b); };
  }
  const f = $('.field'), now = performance.now();
  // Forget grabs the room turned down, so those coins drift back.
  for (const [i, t] of caught) if (now - t > 500 || e.data.coins[i]?.by) caught.delete(i);
  const free = e.data.coins.map((c, i) => (c.by ? -1 : i)).filter((i) => i >= 0);
  const keep = new Set();
  for (const b of [...f.children]) { if (e.data.coins[b.dataset.n]?.by) b.remove(); else keep.add(+b.dataset.n); }
  const off = (myOwn() * 37) % Math.max(1, free.length);
  for (let j = 0; j < free.length && keep.size < SHOWN; j++) {
    const i = free[(j + off) % free.length];
    if (keep.has(i)) continue;
    keep.add(i);
    const b = document.createElement('button');
    b.className = 'fly'; b.dataset.n = i; b.setAttribute('aria-label', 'Floating coin'); b.innerHTML = '<i></i>';
    f.append(b);
  }
}
function catchCoin(i, b) {
  if (caught.has(i) || roomNow() < (state?.events.find((e) => e.id === 'gravity')?.data.openAt ?? Infinity)) return;
  caught.set(i, performance.now());
  b.style.visibility = 'hidden';
  act({ t: 'grab', what: 'gravity', i }); buzz(12);
}

// ---- sheets
let sheetKind = '';
function openSheet(kind, html) { sheetKind = kind; sheet.className = `sheet ${kind}`; sheet.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; sheet.hidden = false; }
function closeSheet() { sheetKind = ''; sheet.hidden = true; sheet.innerHTML = ''; }
sheet.onclick = (e) => { if (e.target === sheet && sheetKind === 'slip') closeSheet(); };

function openDare() {
  if (!state?.me || sheetKind === 'settle') return;
  const st = { done: 'Done. Keep a straight face.', failed: 'Ruined. Keep a straight face anyway.', open: 'Worth coins at the end, if you pull it off.' }[state.me.dareState];
  const out = state.players.find((p) => p.id === me)?.dare;
  openSheet('dare', `<div class="dare">${esc(state.me.dare)}</div><p style="text-align:center">${out ? 'Everyone has heard this one. Thank the snitch.' : st}</p>`);
}
function hideDare() { if (sheetKind === 'dare') closeSheet(); }
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, hideDare);
addEventListener('blur', hideDare);

const slip = { to: null, n: 1 };
function openSlip() {
  if (!state || sheetKind === 'settle') return;
  const others = state.players.filter((p) => p.id !== me), my = state.players.find((p) => p.id === me);
  if (!others.some((p) => p.id === slip.to)) slip.to = (others.find((p) => p.id === state.turn) ?? others[0]).id;
  slip.n = Math.max(1, Math.min(9, slip.n));
  openSheet('slip', `<h2>Slip coins to</h2><div class="names">${others.map((p) => `<button data-to="${p.id}" class="${p.id === slip.to ? 'on' : ''}" aria-pressed="${p.id === slip.to}">${esc(p.name)}</button>`).join('')}</div>
    <div class="step"><button data-d="-1" aria-label="Fewer">−</button><span>${plural(slip.n)}</span><button data-d="1" aria-label="More">+</button></div>
    <button class="red" data-do="give" ${my.coins < slip.n ? 'disabled' : ''}>${my.coins < slip.n ? `You only have ${my.coins}` : 'Hand them over now'}</button>
    <div class="row"><button class="teal" data-do="pass">Promise if they pass</button><button class="teal" data-do="press">Promise if they press</button></div>
    <button class="light" data-do="close">Keep my coins</button>`);
  sheet.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { slip.to = b.dataset.to; openSlip(); }; });
  sheet.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { slip.n += +b.dataset.d; openSlip(); }; });
  sheet.querySelectorAll('[data-do]').forEach((b) => {
    b.onclick = () => {
      const d = b.dataset.do;
      if (d === 'give') { act({ t: 'give', to: slip.to, n: slip.n }); toast(`${plural(slip.n)} to ${nameOf(slip.to)}`); }
      if (d === 'pass' || d === 'press') { act({ t: 'offer', to: slip.to, n: slip.n, ask: d }); toast('Promised. Nothing makes you keep it.'); }
      closeSheet();
    };
  });
}

/** They kept their side. Will you? Sits at the top so it never covers the button. */
function drawSettle(s) {
  const o = s.offers.find((x) => x.from === me && x.status === 'due');
  if (!o) { if (sheetKind === 'settle') closeSheet(); return; }
  if (sheetKind === 'settle' && sheet.dataset.id === String(o.id)) return;
  sheet.dataset.id = o.id;
  const my = s.players.find((p) => p.id === me);
  openSheet('settle', `<h2>${esc(nameOf(o.to))} did it</h2><p>You promised ${plural(o.n)} if they would ${o.ask}. <span id="due"></span></p>
    <div class="row"><button class="teal" data-pay="1" ${my.coins ? '' : 'disabled'}>Pay ${Math.min(o.n, my.coins)}</button><button class="red" data-pay="">Walk away</button></div>`);
  sheet.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => { act({ t: 'settle', id: o.id, pay: !!b.dataset.pay }); closeSheet(); }; });
  buzz([40, 40, 40]);
}

// ---- every frame
const roomNow = () => (state ? state.now + performance.now() - stateAt : 0);
let nextPose = 0, lastClock = -1;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  if (!me || !room || !ws) return;
  if (now >= nextPose) {
    nextPose = now + POSE_MS;
    // Resting hands are sent once, then only every half second in case one got lost.
    const p = (!state || state.phase !== 'over') && pose(now), rest = p && p.p === 'rest';
    if (p && (!rest || !sentRest || now - hand > 500)) { send({ k: 'pose', ...p }); hand = now; sentRest = rest; }
  }
  if (screen !== 'play') return;
  const t = roomNow(), clock = $('#clock');
  if (clock) {
    const left = Math.max(0, Math.ceil((state.phaseEnds - t) / 1000));
    if (left !== lastClock) { if (isMine() && left <= 3 && left > 0) buzz(25); lastClock = left; }
    clock.textContent = plural(left, 'second');
  }
  if (sheetKind === 'settle') {
    const o = state.offers.find((x) => String(x.id) === sheet.dataset.id);
    if (o && $('#due')) $('#due').textContent = `${Math.max(0, Math.ceil((o.dueAt - t) / 1000))}s to decide.`;
  }
  // The ring only fills while the thumb is on the button, so a slow flick is safe.
  if (held.id !== null && canPressNow()) {
    if (Math.hypot(held.x, held.y) > 1.05) held.since = now;
    const f = Math.min(1, (now - held.since) / HOLD_MS);
    const c = app.querySelector(`.pad[data-i="${held.pad}"] .ring circle`);
    if (c) c.style.strokeDashoffset = 301.6 * (1 - f);
    if (f >= 1) { act({ t: 'press', button: held.pad }); letGo(); }
  } else if (held.id !== null) held.since = now;
  const cake = mainKey === 'cake' && state.events.find((e) => e.id === 'cake');
  if (cake && $('.grab')?.disabled && t >= cake.data.openAt) { $('.grab').disabled = false; $('.grab').innerHTML = `Grab!<small>First hand gets the cake</small>`; buzz(30); }
  if (mainKey.startsWith('ducks')) {
    const e = state.events.find((x) => x.id === 'ducks');
    if (e && t >= e.data.openAt) $('.field').classList.remove('locked');
  }
  if (mainKey.startsWith('gravity')) {
    const f = $('.field'), w = f.clientWidth, h = f.clientHeight, s = t / 1000;
    for (const b of f.children) {
      const i = +b.dataset.n, a = i * 2.4, sp = 0.35 + (i % 5) * 0.09;
      const x = 29 + (w - 58) * (0.5 + 0.5 * Math.sin(s * sp + a)), y = 29 + (h - 58) * (0.5 + 0.5 * Math.cos(s * sp * 0.83 + a * 1.7));
      b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      if (caught.has(i) && now - caught.get(i) > 500) { caught.delete(i); b.style.visibility = ''; }
    }
  }
}
document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch zoom mid-panic

draw();
frame();
if (code && store.get(key())) connect();
