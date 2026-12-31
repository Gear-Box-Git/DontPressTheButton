// Menus, HUD, input, and the glue between the room, the 3D stage and the speakers.
import { createStage } from './stage/stage.js';
import { createAudio } from './audio.js';
import { createVoice } from './voice.js';
import { startNight, loadBest } from './night/night.js';
import { openLocal, openRemote } from './net.js';
import { face } from './faces.js';
import { STEPS, TUTORIAL_CONFIG } from './tutorial.js';
import { CHARACTERS, CHAR } from '../shared/characters.js';
import { CONFIG, cleanRules } from '../shared/config.js';
import { EVENTS, TIERS } from '../shared/events.js';
import { QUICK } from '../shared/lines.js';
import { POSES } from '../shared/room.js';
import { overButton } from '../shared/layout.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, w = 'coin') => `${n} ${w}${n === 1 ? '' : 's'}`;
const SINGLE = !!globalThis.DPTB_SINGLE; // the one-file build has no server to talk to
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

// ---------------------------------------------------------------- saved choices
const saved = (() => { try { return JSON.parse(localStorage.getItem('dptb')) || {}; } catch { return {}; } })();
const prefs = { name: '', char: 'fern', music: 0.6, sfx: 0.9, voice: 1, quality: touch ? 'low' : 'medium', mic: true, reader: true, taught: false, ...saved };
if (!CHAR[prefs.char]) prefs.char = 'fern';
const save = () => { try { localStorage.setItem('dptb', JSON.stringify(prefs)); } catch { /* private window */ } };

// ---------------------------------------------------------------- the big parts
const canvas = $('#stage'), hud = $('#hud'), screen = $('#screen'), sheet = $('#sheet'), tags = $('#tags'), toastEl = $('#toast'), cursor = $('#cursor'), nightRoot = $('#nightroot');
let stage, audio, voice = null, night = null;
let link = null, room = null, state = null, me = null, role = 'player', wantMode = null;
let view = 'title'; // title | lobby | play | night
let info = { lan: null, ice: [] };
let coach = null, paused = false, dealWith = null, dealN = 1;
let resultsStep = -1, resultsTimer = 0, myVote = null, voteKey = '';
let gesture = 'rest', chatOpen = false, dareShut = false, hoverTime = 0;
const bubbles = new Map(); // pid -> { text, until }
const levels = {}; // pid -> voice level

function toast(text, ms = 2600) {
  toastEl.textContent = text; toastEl.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { toastEl.hidden = true; }, ms);
}
const send = (m) => link?.send(m);
const act = (a) => send({ k: 'act', a });
const who = (id) => state?.players.find((p) => p.id === id) ?? room?.seats.find((p) => p.id === id);
const nameOf = (id) => (id === me ? 'You' : who(id)?.name ?? 'Someone');
const myTurn = () => state?.phase === 'turn' && state.turn === me && !state.pigeon;
/** An event that wants your hands: one of these is on and you can still take part. */
const busy = (id) => { const e = state?.phase === 'event' && state.events.find((x) => x.id === id && !x.blocked); return e && !self()?.missing ? e : null; };
const dancing = () => { const e = busy('disco'); return e && state.now >= e.data.openAt && state.now < e.data.closeAt ? e : null; };
const holding = () => { const e = busy('potato'); return e && !e.data.boom && e.data.by === me ? e : null; };
const dance = () => { if (dancing()) act({ t: 'grab', what: 'disco' }); };
const toss = (to) => { if (holding()) act({ t: 'toss', to }); };
const self = () => state?.players.find((p) => p.id === me);

// ---------------------------------------------------------------- title
function showTitle(error = '') {
  view = 'title';
  document.body.className = touch ? 'touch' : '';
  hud.hidden = true; hud.innerHTML = ''; tags.innerHTML = ''; tagEls.clear(); cursor.hidden = true;
  const best = loadBest();
  screen.innerHTML = `<main class="menu title">
    <h1>Don't Press the Button</h1>
    ${error ? `<p class="note bad" role="alert">${esc(error)}</p>` : ''}
    <div class="you"><button data-do="cast" aria-label="Choose your puppet">${face(prefs.char)}</button>
      <label>Your name<input id="name" maxlength="14" autocomplete="off" placeholder="${esc(CHAR[prefs.char].name)}" value="${esc(prefs.name)}"></label></div>
    <nav class="ways" ${SINGLE ? 'data-off' : ''}>
      <button class="red" data-do="solo"><b>Play now</b><small>Against the computer</small></button>
      <button data-net data-do="online"><b>Online</b><small>3 to 6 friends, voice chat</small></button>
      <button data-net data-do="sofa"><b>Sofa</b><small>One screen, phones in hand</small></button>
      <button data-net data-do="audience"><b>Audience</b><small>Viewers vote on your fate</small></button>
      <button data-do="night"><b>Night shift</b><small>${best.wins ? 'You have survived it' : 'Ten minutes alone with it'}</small></button>
    </nav>
    ${SINGLE ? '' : '<form class="join"><input id="code" maxlength="4" placeholder="Code" aria-label="Room code" autocomplete="off"><button class="teal">Join a room</button></form>'}
    <div class="foot"><button class="plain" data-do="tutorial">${prefs.taught ? 'Tutorial' : 'Learn it in two minutes'}</button><button class="plain" data-do="how">Rules</button><button class="plain" data-do="settings">Settings</button></div>
  </main>`;
  stage.setState(null);
  stage.setPlayers(CHARACTERS.filter((c) => c.id !== prefs.char).slice(0, 5).map((c, i) => ({ id: `m${i}`, name: c.name, char: c.id, seat: i })), 5);
  stage.setView({ kind: 'menu' });
  inset();
  audio?.music('menu');
}
function rememberName() { const n = $('#name'); if (n) { prefs.name = n.value.trim(); save(); } }

const goes = {
  solo: () => enter({ local: true }),
  online: () => enter({ create: 'standard' }),
  sofa: () => enter({ create: 'sofa', role: 'screen' }),
  audience: () => enter({ create: 'audience' }),
  tutorial: () => enter({ local: true, tutorial: true }),
  night: startNightShift, how: showHow, settings: showSettings, cast: showCast,
};

// ---------------------------------------------------------------- joining and leaving
function enter({ local = false, create = null, code = null, role: r = 'player', tutorial = false }) {
  leaveRoom();
  audio?.unlock();
  role = r;
  wantMode = create;
  const hello = { role: r, name: prefs.name || undefined, char: prefs.char, code: code ?? undefined, create: create ? { mode: create } : undefined };
  coach = tutorial ? { i: 0, at: performance.now(), seen: new Set() } : null;
  view = 'joining';
  screen.innerHTML = '';
  link = local
    ? openLocal({ hello, on: receive, config: tutorial ? TUTORIAL_CONFIG : quickConfig() })
    : openRemote({ hello, on: receive, onDown: () => toast('Lost the room. Looking for it…', 6000) });
  if (local) globalThis.dptbRoom = link.room; // handy in the console, and for tests
}
/** ?fast makes a solo match short, for trying things out. */
function quickConfig() {
  return params.has('fast') ? { turn: { seconds: 5, gapSeconds: 0.2, suspenseSeconds: 0.8 }, death: { from: 3, to: 5 }, bots: { thinkSeconds: [0.5, 1.5] } } : {};
}
function leaveRoom() {
  link?.close(); link = null; room = state = me = null; coach = null; paused = false; dealWith = null; resultsStep = -1; myVote = null; chatOpen = false;
  voice?.stop(); voice = null;
  bubbles.clear(); closeSheet(); hoverTime = 0;
  for (const k of Object.keys(levels)) delete levels[k];
  globalThis.speechSynthesis?.cancel();
}
function goHome(error) {
  leaveRoom();
  if (location.search && !params.has('fast')) history.replaceState(null, '', '/');
  showTitle(error);
}

function receive(m) {
  switch (m.k) {
    case 'welcome':
      me = m.you; toastEl.hidden = true;
      if (!link.local && !SINGLE) history.replaceState(null, '', `${m.role === 'viewer' ? '/watch' : '/'}?room=${m.code}`);
      if (coach) { send({ k: 'setup', size: 3 }); send({ k: 'start' }); const r = link.room, mm = r.match; mm.turn = mm.players.findIndex((p) => p.id === me); }
      break;
    case 'refused':
      if (m.watch && view !== 'watching') return offerWatch(m.why);
      return goHome(m.why);
    case 'bye': return goHome(m.why);
    case 'room': gotRoom(m.r); break;
    case 'state': gotState(m.s); break;
    case 'fx': gotFx(m.f); break;
    case 'poses':
      for (const [pid, a] of Object.entries(m.p)) {
        if (pid === me) continue;
        stage.setPose(pid, { h: a.slice(0, 3), g: a.slice(3, 6), p: POSES[a[6]] ?? 'rest', v: Math.max(a[7], levels[pid] ?? 0) });
      }
      break;
    case 'rtc': voice?.signal(m.from, m.d); break;
  }
}
function offerWatch(why) {
  const code = (params.get('room') || $('#code')?.value || '').toUpperCase();
  goHome();
  openSheet(`<h2>No free stool</h2><p>${esc(why)}</p><div class="btns"><button class="teal" data-watch>Watch instead</button><button class="light" data-close>Never mind</button></div>`);
  $('[data-watch]', sheet).onclick = () => { closeSheet(); enter({ code, role: 'viewer' }); };
}

function gotRoom(r) {
  const before = room;
  room = r;
  // Everyone went back to the lobby.
  if (!r.match && state) { state = null; stage.setState(null); resultsStep = -1; }
  if (!state) { showLobby(); seatLobby(); }
  if (view === 'play' && state?.phase === 'over') drawResults();
  if (before && role !== 'viewer' && !link.local) {
    const fresh = r.seats.find((s) => !s.bot && !before.seats.some((q) => q.id === s.id));
    if (fresh && fresh.id !== me) { toast(`${fresh.name} sat down.`); audio?.sfx('click'); }
  }
  syncVoice();
}
function seatLobby() {
  const n = Math.max(3, room.size, room.seats.length);
  stage.setPlayers(room.seats.map((s, i) => ({ ...s, seat: i })), n);
  stage.setView({ kind: 'menu' });
}

// ---------------------------------------------------------------- lobby
function shareHost() {
  const h = location.hostname;
  return /^(localhost|127\.|\[::1\])/.test(h) && info.lan ? `http://${info.lan}:${location.port || 80}` : location.origin;
}
function qr(text) {
  try { const q = globalThis.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { return ''; }
}
function showLobby() {
  if (coach) return;
  view = 'lobby';
  document.body.classList.remove('playing');
  document.body.classList.toggle('tv', role === 'screen');
  hud.hidden = true; tags.innerHTML = ''; tagEls.clear();
  audio?.music('menu');
  const r = room, people = r.seats.filter((s) => !s.bot).length, host = r.host;
  const sofa = r.mode === 'sofa', base = shareHost();
  const joinUrl = `${base}${sofa ? '/phone' : '/'}?room=${r.code}`, watchUrl = `${base}/watch?room=${r.code}`;
  const mine = r.seats.find((s) => s.id === me);
  const spare = Math.max(0, Math.max(r.size, people) - r.seats.length);
  const share = link?.local ? '' : `<div class="share">${sofa || r.mode === 'audience' ? `<div class="qr" role="img" aria-label="QR code to join">${qr(sofa ? joinUrl : watchUrl)}</div>` : ''}
    <div><span class="code">${r.code}</span>
    ${sofa ? `<span>Point a phone at the square, or open <a href="${joinUrl}">${esc(base.replace(/^https?:\/\//, ''))}/phone</a></span>`
    : r.mode === 'audience' ? '<span>Viewers scan the square. Players join with the code.</span>' : '<span>Friends join with this code, or the link.</span>'}
    <span class="line"><button class="teal" data-copy="${esc(joinUrl)}">Copy player link</button>${r.mode === 'audience' ? `<button data-copy="${esc(watchUrl)}">Copy viewer link</button>` : ''}</span></div></div>`;
  screen.innerHTML = `<main class="menu lobby">
    <h2>${link?.local ? 'You against the felt' : sofa ? 'Get your phones out' : r.mode === 'audience' ? 'Live, with an audience' : 'Waiting for friends'}</h2>
    ${share}
    <ul class="seats">${r.seats.map((s) => `<li>${face(s.char)}<b>${esc(s.name)}</b>${s.id === me ? '<button class="light" data-do="cast">Change</button>' : `<small>${s.bot ? 'Computer' : s.here ? (s.id === r.hostPid ? 'Host' : '') : 'Gone for a moment'}</small>${host && !s.bot ? `<button class="light" data-kick="${s.id}">Remove</button>` : ''}`}</li>`).join('')}
      ${spare ? `<li class="empty">${plural(spare, 'empty stool')}. The computer will sit in.</li>` : ''}</ul>
    ${r.mode === 'audience' && !link?.local ? `<p>${r.viewers ? `${plural(r.viewers, 'viewer')} watching.` : 'Nobody watching yet. Until they arrive, a canned crowd votes.'}</p>` : ''}
    ${role === 'viewer' ? '<p class="note">You are in the audience. The show starts when the host is ready.</p>' : host ? `
    <div class="line"><span>Stools</span><span class="seg">${[3, 4, 5, 6].map((n) => `<button data-size="${n}" aria-pressed="${n === Math.max(r.size, people)}" ${n < people ? 'disabled' : ''}>${n}</button>`).join('')}</span>
      <button class="light" data-do="rules">House rules</button></div>
    <button class="red go" data-do="start">Start</button>` : `<p class="note">${mine ? 'You are in. ' : ''}The host starts the match.</p>`}
    <div class="foot">${!link?.local && role === 'player' && !sofa ? '<button class="plain" data-do="mic"></button>' : ''}<button class="plain" data-do="settings">Settings</button><button class="plain" data-do="leave">Leave</button></div>
  </main>`;
  drawMic();
  inset();
}

// ---------------------------------------------------------------- voice
function syncVoice() {
  if (link?.local || !room || room.mode === 'sofa' || role !== 'player' || !audio) return;
  const others = room.seats.filter((s) => !s.bot && s.here && s.id !== me);
  if (!voice) {
    voice = createVoice({
      audioContext: audio.ctx, destination: audio.voiceBus, iceServers: info.ice,
      send: (to, d) => send({ k: 'rtc', to, d }),
      onLevel: (pid, v) => { levels[pid === 'me' ? me : pid] = v; },
      onSpeaking: () => {},
      onError: (t) => toast(t, 4000),
    });
    voice.setMuted(!prefs.mic);
    Promise.resolve(voice.start()).then(drawMic, () => {});
  }
  voice.setPeers(others.map((s) => ({ pid: s.id })), me);
  routeVoices();
}
function panOf(pid) {
  const h = pid && stage.headOnScreen(pid);
  return h?.visible ? Math.max(-0.8, Math.min(0.8, (h.x / innerWidth) * 1.8 - 0.9)) : 0;
}
function routeVoices() {
  if (!voice) return;
  const map = {};
  for (const s of room.seats) map[s.id] = { pan: panOf(s.id) };
  voice.setRouting(map);
}
function drawMic() {
  const st = voice?.state();
  for (const b of document.querySelectorAll('[data-do=mic]')) {
    b.hidden = !voice;
    b.textContent = !st?.mic ? 'No mic' : prefs.mic ? 'Mic on' : 'Muted';
    b.classList.toggle('off', !st?.mic || !prefs.mic);
  }
}
function toggleMic() {
  if (!voice) return;
  if (!voice.state().mic) { toast(isSecureContext ? 'No microphone. You can still listen and type.' : 'Browsers only allow microphones on https pages. You can still type.', 4500); return; }
  prefs.mic = !prefs.mic; save(); voice.setMuted(!prefs.mic); drawMic();
}

// ---------------------------------------------------------------- match state
function gotState(s) {
  const old = state;
  state = s;
  if (view !== 'play') startPlay();
  if (!old || old.players.length !== s.players.length || s.players.some((p) => !old.players.some((q) => q.id === p.id))) seatPlay();
  stage.setState(s);
  if (!old || s.players.some((p, i) => p.seat !== old.players[i]?.seat)) routeVoices();
  if (old && old.turn !== s.turn) { hoverTime = 0; }
  if (s.phase === 'over') { if (resultsStep < 0) beginResults(); } else if (resultsStep >= 0) { resultsStep = -1; clearTimeout(resultsTimer); screen.innerHTML = ''; inset(); document.body.classList.toggle('playing', role === 'player'); }
  audio?.music(s.phase === 'over' ? 'winner' : s.phase === 'dying' ? null : s.danger ? 'danger' : 'table');
  audio?.setHeat(s.heat ?? 2);
  drawHud();
}
function startPlay() {
  view = 'play';
  screen.innerHTML = '';
  inset(); clockText = null;
  document.body.classList.toggle('playing', role === 'player');
  document.body.classList.toggle('coaching', !!coach);
  document.body.classList.toggle('watching', role === 'viewer');
  hud.hidden = false;
  tags.innerHTML = ''; tagEls.clear(); bubbles.clear();
  buildHud();
}
function seatPlay() {
  stage.setPlayers(state.players, state.players.length);
  stage.setView(role === 'player' && me ? { kind: 'seat', pid: me } : { kind: 'room' });
}

function gotFx(list) {
  stage.fx(list);
  for (const f of list) {
    const p = who(f.p);
    if (f.k === 'say') {
      bubbles.set(f.p, { text: f.text, until: performance.now() + 1700 + f.text.length * 45 });
      audio?.babble(p?.char ?? 'fern', f.text, { pan: panOf(f.p) });
      continue;
    }
    audio?.fx(f, { pan: panOf(f.p), char: p?.char, mine: f.p === me });
    switch (f.k) {
      case 'dareDone': toast('Dare done. Say nothing. Act natural.', 3200); break;
      case 'welch': toast(f.from === me ? 'You broke a promise. How does it feel?' : `${nameOf(f.from)} broke a promise to ${f.to === me ? 'you' : nameOf(f.to)}.`); break;
      case 'kept': if (f.to === me) toast(`${nameOf(f.from)} paid up. Suspicious.`); break;
      case 'move': if (f.why === 'gift' && f.to === me) toast(`${nameOf(f.from)} slipped you ${plural(f.n)}.`); if (f.why === 'gift' && f.from === me) coach?.seen.add('gift'); break;
      case 'offer': if (f.from === me) coach?.seen.add('offer'); break;
      case 'fake': toast(f.pigeon ? 'The pigeon pressed the fake one.' : f.p === me ? 'That was the fake one.' : `${nameOf(f.p)} pressed the fake one.`); break;
      case 'press': if (f.forced && !f.pigeon) toast(f.p === me ? 'You waited too long. The button chose you.' : `${nameOf(f.p)} froze. The button chose them.`); break;
      case 'pass': if (f.timedOut) toast(f.p === me ? 'Out of time. You paid for that pass.' : `${nameOf(f.p)} ran out of time.`); break;
      case 'bite': toast(f.p === me ? 'The goose heard you.' : `The goose heard ${nameOf(f.p)}.`); break;
      case 'gooseBroke': toast(`${f.p === me ? 'You have' : `${nameOf(f.p)} has`} nothing worth stealing. The goose is disgusted.`); break;
      case 'climb': toast(f.p === me ? 'You climb back up. Nobody asks.' : `${nameOf(f.p)} is back from the basement.`); break;
      case 'umbrella': toast(f.p === me ? 'Your umbrella took that one.' : `${nameOf(f.p)} had an umbrella.`); break;
      case 'peck': toast(f.press ? `The pigeon pressed it for ${f.p === me ? 'you' : nameOf(f.p)}.` : 'The pigeon passes. Nobody knows why.'); break;
      case 'danceWin': toast(!f.won.length ? 'Nobody danced. The ball is hurt.' : f.won.includes(me) ? 'You danced the most. It showed.' : `${f.won.map(nameOf).join(' and ')} danced the most.`, 3200); break;
      case 'toastPop': { const n = state?.events.find((e) => e.id === 'toast')?.data.slices?.[me]; if (n !== undefined) toast(n ? `Your toast had ${plural(n)} on it.` : 'Your toast is just toast.'); break; }
      case 'boom': toast(f.p === me ? 'The potato has gone off. So have your coins.' : `The potato went off on ${nameOf(f.p)}.`); break;
      case 'cowLand': toast(f.p === me ? 'You have been hit by a cow.' : `${nameOf(f.p)} has been hit by a cow.`); break;
      case 'soupServed': toast(`Soup is served: ${plural(f.each)} each.`); break;
      case 'burp': toast(f.p === me ? `The black hole burped ${plural(f.n)} at you.` : `The black hole burped ${plural(f.n)} at ${nameOf(f.p)}.`); break;
      case 'cured': if (f.p === me) toast(f.what === 'pied' ? 'You have found your eyes again.' : 'You are no longer a chicken.'); break;
      case 'event': if (f.id === 'snitch') setTimeout(readDare, 1600); break;
      case 'react': if (role !== 'viewer') cheer(f.e); break;
    }
    if (coach && f.p === me) coach.seen.add(f.k);
  }
}
function readDare() {
  const e = state?.events.find((x) => x.id === 'snitch' && !x.blocked);
  if (!e || !prefs.reader || !globalThis.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(`Attention. ${who(e.p)?.name}'s secret dare is: ${e.data.dare}`);
  u.rate = 0.95; u.pitch = 0.7; u.volume = prefs.voice;
  speechSynthesis.speak(u);
}
function cheer(e) {
  const t = document.createElement('div');
  t.className = 'chip small'; t.style.cssText = `position:fixed;bottom:16%;left:${15 + Math.random() * 70}%;z-index:9;transition:transform 1.6s,opacity 1.6s`;
  t.textContent = { clap: 'Clap clap', gasp: 'Gasp!', boo: 'Boo!', laugh: 'Ha ha ha' }[e];
  document.body.append(t);
  requestAnimationFrame(() => requestAnimationFrame(() => { t.style.transform = 'translateY(-90px)'; t.style.opacity = 0; }));
  setTimeout(() => t.remove(), 1700);
}

// ---------------------------------------------------------------- HUD
function buildHud() {
  hud.innerHTML = `<div class="tl"><div class="chip clock"></div><div class="tl2" style="display:contents"></div></div>
    <div class="banner" aria-live="polite"></div>
    <div class="tr"><div class="btns"><button data-do="mic" hidden></button><button data-do="menu">Menu</button></div>${role === 'viewer' ? `<div class="cheers">${[['clap', 'Clap'], ['gasp', 'Gasp'], ['boo', 'Boo'], ['laugh', 'Laugh']].map(([e, t]) => `<button data-react="${e}">${t}</button>`).join('')}</div>` : ''}</div>
    <div class="bl" ${role === 'player' ? '' : 'hidden'}><div class="quickbox" hidden></div><div class="btns g">${[['cover', 'Hide'], ['up', 'Panic'], ['point', 'Point'], ['wave', 'Wave']].map(([k, t], i) => `<button data-pose="${k}" title="Hold ${i + 1}">${t}</button>`).join('')}</div><div class="btns"><button data-do="chat">Say something</button></div></div>
    <div class="bc"></div><div class="br"><div class="br2" style="display:contents"></div><button class="dare" data-do="dare" hidden></button></div>`;
  $('.quickbox', hud).innerHTML = `<div class="quick">${QUICK.map((q) => `<button data-say="${esc(q)}">${esc(q)}</button>`).join('')}<form style="width:100%"><input maxlength="90" placeholder="Or type it" aria-label="Say something" autocomplete="off"></form></div>`;
  drawMic();
}
const put = (el, html) => { if (el && el._h !== html) { el._h = html; el.innerHTML = html; } };

function drawHud() {
  if (view !== 'play' || !state) return;
  const s = state, my = self(), turn = who(s.turn), dark = s.pot === null;
  // Status chips
  const chips = [];
  if (s.phase === 'over' || s.phase === 'dying') { /* the drama speaks for itself */ } else {
    if (s.danger) chips.push('This press could be the last');
    if (s.water) chips.push(`No passing: ${plural(s.water, 'press').replace('presss', 'presses')} to go`);
    if (s.twice) chips.push('Next press sets off two events');
    if (s.lap.lights) chips.push('Lights out');
    if (s.lap.twobuttons) chips.push('One button is fake');
    if (s.goose && s.phase !== 'event') chips.push(`Goose about: do not speak (${s.goose.has} of ${s.goose.max})`);
    if (s.lap.kevin) chips.push('Everybody is Kevin');
    if (s.lap.horse) chips.push('There is a horse');
    if (s.pigeonNext) chips.push('The pigeon has the next turn');
    if (my?.pied) chips.push('Custard in your eyes');
    if (my?.chicken) chips.push('You are a chicken. Bok');
    if (my?.umbrella) chips.push('You have an umbrella');
    if (my?.missing) chips.push('You are in the basement');
    if (s.audience && s.phase === 'turn' && role !== 'viewer') chips.push('The audience is choosing what it does');
  }
  put($('.tl2', hud), chips.map((c) => `<div class="chip small">${esc(c)}</div>`).join(''));
  // Dare
  const d = $('.dare', hud);
  d.hidden = !s.me || s.phase === 'over';
  if (s.me) {
    d.className = `dare ${s.me.dareState} ${dareShut ? 'shut' : ''}`;
    put(d, `<b>${{ open: 'Your secret dare', done: 'Dare done', failed: 'Dare failed' }[s.me.dareState]}${dareShut ? ' (hidden)' : ''}</b><span>${esc(s.me.dare)}</span>`);
  }
  // Banner
  const b = $('.banner', hud);
  let html = '', poll = '';
  if (s.phase === 'intro') html = `<div class="ev t1"><b>${s.players.length} puppets, one button</b><i>Read your secret dare. Tell nobody.</i></div>`;
  else if (s.phase === 'event') html = s.events.map((e) => `<div class="ev t${e.tier}"><b>${esc(e.name)}</b><i>${e.blocked ? `${esc(nameOf(e.p))} had an umbrella. Nothing happens.` : esc(e.text)}</i></div>`).join('');
  else if (s.phase === 'dying') html = `<div class="ev t3"><b>The button is dead</b><i>${s.turn === me ? 'You pressed it. Half your coins are gone.' : `${esc(turn.name)} pressed it, and loses half their coins.`}</i></div>`;
  if (role === 'viewer' && s.vote && s.phase === 'turn') {
    if (voteKey !== `${s.presses}|${s.phaseAt}`) { voteKey = `${s.presses}|${s.phaseAt}`; myVote = null; }
    poll = `<div class="poll"><div class="chip">What should happen if ${esc(turn.name)} presses?</div><div class="votes">${s.vote.options.map((o, i) => `<button class="t${o.tier}" data-vote="${i}" aria-pressed="${myVote === i}"><span class="d">${esc(o.name)}</span><small>${plural(s.vote.tally[i], 'vote')}</small></button>`).join('')}</div></div>`;
  }
  if (coach) html = s.phase === 'event' ? html : '';
  put(b, html);
  // The choice
  put($('.bc', hud), poll || choiceHtml(s, my, turn, dark));
  // Promises
  const cards = s.offers.filter((o) => o.from === me || o.to === me).map((o) => {
    if (o.status === 'due' && o.from === me) return `<div class="card"><span>${esc(nameOf(o.to))} did as you asked. Pay ${plural(o.n)}?</span><div class="btns"><button class="teal" data-settle="${o.id}" data-pay="1">Pay up</button><button class="light" data-settle="${o.id}">Walk away</button></div></div>`;
    if (o.status === 'due') return `<div class="card">${esc(nameOf(o.from))} owes you ${plural(o.n)}. We will see.</div>`;
    return `<div class="card">${o.from === me ? `You promised ${esc(nameOf(o.to))} ${plural(o.n)} to ${o.ask}.` : `${esc(nameOf(o.from))} promises ${plural(o.n)} if you ${o.ask}.`}</div>`;
  }).slice(-3);
  if (role === 'player' && !cards.length && s.phase === 'turn' && s.presses < 2 && !coach && !touch) cards.push('<div class="chip small">Choose a puppet to make a deal</div>');
  put($('.br2', hud), s.phase === 'over' ? '' : cards.join(''));
  $('.bl', hud).hidden = role !== 'player' || s.phase === 'over';
}
function choiceHtml(s, my, turn, dark) {
  if (s.pigeon) return '<div class="chip">The pigeon is thinking about it</div>';
  if (role !== 'player' || !my) return s.phase === 'turn' && role !== 'viewer' ? `<div class="chip">${esc(turn.name)} is deciding${s.pot ? `. ${plural(s.pot)} in the pot` : ''}</div>` : '';
  if (s.phase === 'event' || s.phase === 'pressed') {
    // These buttons work on the way down, because the state changes many times a second.
    const disco = busy('disco'), hot = busy('potato');
    if (disco && !disco.data.won) return `<button class="red" data-fast="dance">Dance!<small>${touch ? 'Tap' : 'Click'} as fast as you can</small></button>`;
    if (hot && !hot.data.boom) return holding() ? `<button class="red" data-fast="toss">Throw it!<small>Or choose who gets it</small></button>` : `<div class="chip">${esc(nameOf(hot.data.by))} ${hot.data.by === me ? 'have' : 'has'} the potato</div>`;
    const e = s.events.find((x) => ['cake', 'ducks', 'gravity'].includes(x.id) && !x.blocked);
    if (!e || e.data.by || my.missing) return '';
    return `<div class="chip">${{ cake: 'Grab the cake!', ducks: 'Find the pink duck and grab it!', gravity: touch ? 'Swipe through the coins to catch them!' : 'Sweep your hand through the coins!' }[e.id]}</div>`;
  }
  if (s.phase !== 'turn') return '';
  if (s.turn !== me) {
    if (turn.tiny && !my.missing && !my.tiny) return s.lifted ? `<div class="chip">${esc(nameOf(s.lifted))} ${s.lifted === me ? 'are' : 'is'} holding ${esc(turn.name)} up</div>` : `<button class="teal" data-do="lift">Lift ${esc(turn.name)}<small>They cannot reach the button</small></button>`;
    return `<div class="chip">${esc(turn.name)} is deciding${s.pot ? `. ${plural(s.pot)} in the pot` : ''}</div>`;
  }
  const stuck = my.tiny && !s.lifted;
  const take = dark ? 'Take who knows how much' : `Take ${plural(s.pot)}`;
  const press = s.buttons > 1
    ? `<button class="red" data-press="0" ${stuck ? 'disabled' : ''}>Left one<small>${take}</small></button><button class="red" data-press="1" ${stuck ? 'disabled' : ''}>Right one<small>Or possibly this</small></button>`
    : `<button class="red" data-press="0" ${stuck ? 'disabled' : ''}>Press<small>${stuck ? 'Too small. Ask for a lift' : take}</small></button>`;
  const pass = s.mustPress ? `<div class="chip">${s.hot ? 'Hot seat.' : s.water ? 'Rising water.' : 'All lamps lit.'} You have to press.</div>` : `<button data-do="pass">Pass<small>Add ${plural(s.perPass)}, add heat</small></button>`;
  return press + pass;
}

/** Custard on the inside of your own eyes. It arrives with the pie, not with the news. */
const custard = document.createElement('div');
custard.id = 'custard'; custard.hidden = true; custard.setAttribute('aria-hidden', 'true');
custard.innerHTML = `<svg viewBox="0 0 160 100" preserveAspectRatio="none">${['#e9b94f', '#ffe39a', '#fff4cf'].map((c, l) => `<g fill="${c}">${Array.from({ length: 26 }, (_, i) => {
  const a = i * 2.4 + l * 0.3, r = Math.sqrt((i + 0.6) / 26), x = 80 + Math.cos(a) * r * 82, y = 46 + Math.sin(a) * r * 52, w = [15, 12.5, 5][l] * (0.75 + ((i * 7) % 5) * 0.12);
  return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${w.toFixed(1)}" ry="${(w * 0.8).toFixed(1)}"/>${i % 4 || l === 2 ? '' : `<rect x="${(x - 3).toFixed(1)}" y="${y.toFixed(1)}" width="6" height="${20 + (i % 3) * 7}" rx="3"/>`}`;
}).join('')}</g>`).join('')}</svg>`;
document.body.append(custard);
function drawCustard() {
  const e = state?.events.find((x) => x.id === 'pie' && x.p === me);
  const on = view === 'play' && role === 'player' && !!self()?.pied && !(e && state.now - e.at < 1150);
  if (custard.hidden === on) custard.hidden = !on;
  // Wiped back to the edges while you wait. It slides down again when it is your go.
  if (on) custard.classList.toggle('thin', !e && !(state.phase === 'turn' && state.turn === me));
}

/** Things that change every frame: the clock, name tags and bubbles. */
let clockText = null;
function drawClock() {
  const s = state, left = Math.max(0, Math.ceil((s.phaseEnds - s.now) / 1000));
  let t = '', mine = false;
  if (s.pigeon) t = 'Pigeon\'s turn';
  else if (s.phase === 'turn') { mine = myTurn(); t = coach ? (mine ? 'Your turn' : `${who(s.turn).name}'s turn`) : mine ? `Your turn: ${plural(left, 'second')}` : `${who(s.turn).name}: ${plural(left, 'second')}`; } else if (s.phase === 'pressed') t = 'Uh oh';
  else if (s.phase === 'event' && s.events.some((e) => ['cake', 'ducks', 'gravity'].includes(e.id))) t = plural(left, 'second');
  else if (dancing()) { const e = dancing(); t = `${plural(Math.ceil((e.data.closeAt - s.now) / 1000), 'second')}, ${plural(e.data.moves[me] ?? 0, 'move')}`; }
  if (t !== clockText) { clockText = t; const c = $('.clock', hud); if (c) { c.textContent = t; c.hidden = !t; c.classList.toggle('mine', mine); } }
}
const tagEls = new Map();
function drawTags() {
  const list = view === 'play' && state ? state.players : view === 'lobby' && room ? room.seats : [];
  const moves = view === 'play' && state?.events.find((e) => e.id === 'disco')?.data.moves;
  const now = performance.now(), dark = !!state?.lap.lights, showing = resultsStep < 0;
  const ban = view === 'play' && $('.ev,.coach', hud)?.getBoundingClientRect();
  for (const [id, el] of tagEls) if (!list.some((p) => p.id === id)) { el.remove(); tagEls.delete(id); }
  for (const p of list) {
    let el = tagEls.get(p.id);
    if (!el) { el = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<div style="position:relative"><div class="b" hidden></div><div class="n"></div></div>'; tags.append(el); tagEls.set(p.id, el); }
    const h = stage.headOnScreen(p.id), b = bubbles.get(p.id), talk = b && b.until > now;
    const isMe = p.id === me && role === 'player';
    el.hidden = !h.visible || (view === 'lobby' && h.x < ($('.menu', screen)?.offsetWidth ?? 0)) || (isMe && !talk);
    if (el.hidden) continue;
    const edge = talk ? 122 : 56, x = Math.max(edge, Math.min(innerWidth - edge, h.x));
    let y = Math.max(talk ? 120 : 84, h.y);
    if (ban && talk && x > ban.left - edge && x < ban.right + edge) y = Math.max(y, ban.bottom + 74); // never behind the headline
    el.style.transform = `translate(${x.toFixed(1)}px,${(isMe ? innerHeight * 0.72 : y).toFixed(1)}px)`;
    const n = $('.n', el), txt = `${esc(p.name)}${moves ? ` ${plural(moves[p.id] ?? 0, 'move')}` : p.coins !== undefined && !dark ? ` <span class="coin"></span> ${p.coins}` : ''}<i class="v"></i>`;
    n.hidden = isMe || !showing || (view === 'play' && dark); put(n, txt);
    el.classList.toggle('turn', state?.phase === 'turn' && state.turn === p.id);
    el.classList.toggle('live', (levels[p.id] ?? 0) > 0.15);
    const be = $('.b', el);
    be.hidden = !talk; if (talk && be.textContent !== b.text) be.textContent = b.text;
  }
}

// ---------------------------------------------------------------- deals
function openDeal(pid, x, y) {
  const p = who(pid), my = self();
  if (!p || !my || role !== 'player' || ['over', 'dying'].includes(state.phase)) return;
  dealWith = pid;
  $('.deal', hud)?.remove();
  const el = document.createElement('div');
  el.className = 'deal'; el.style.pointerEvents = 'auto'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `Deal with ${p.name}`);
  hud.append(el);
  const draw = () => {
    dealN = Math.max(1, Math.min(9, dealN));
    const have = self()?.coins ?? 0;
    el.innerHTML = `<h3>A deal with ${esc(p.name)}</h3><div class="n"><button data-n="-1" aria-label="Fewer coins">−</button><span>${plural(dealN)}</span><button data-n="1" aria-label="More coins">+</button></div>
      <button class="teal" data-deal="give" ${have < dealN ? 'disabled' : ''}>Hand over ${dealN} now</button>
      <div>Or promise ${dealN} if they:</div><div class="btns"><button data-deal="pass">Pass</button><button class="red" data-deal="press">Press</button></div>
      <button class="light" data-deal="no">Close</button>`;
  };
  draw();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, x - w / 2))}px`; el.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, y - 40))}px`;
  el.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    audio?.sfx('click');
    if (b.dataset.n) { dealN += +b.dataset.n; return draw(); }
    const d = b.dataset.deal;
    if (d === 'give') act({ t: 'give', to: pid, n: dealN });
    if (d === 'pass' || d === 'press') { act({ t: 'offer', to: pid, n: dealN, ask: d }); toast(`You promised ${p.name} ${plural(dealN)} to ${d}. No witnesses.`); }
    closeDeal();
  };
}
function closeDeal() { dealWith = null; $('.deal', hud)?.remove(); }

// ---------------------------------------------------------------- the end
function beginResults() {
  closeDeal(); closeSheet();
  document.body.classList.remove('playing');
  resultsStep = 0;
  drawResults();
  const step = () => {
    if (!state?.result) return;
    resultsStep++;
    const r = state.result, n = r.dares.length;
    if (resultsStep <= n) audio?.sfx(r.dares[resultsStep - 1].won ? 'coin' : 'coinLost');
    else { stage.fx([{ k: 'crown' }]); audio?.sfx('winner'); }
    drawResults();
    if (resultsStep <= n) resultsTimer = setTimeout(step, resultsStep === n ? 1500 : 1500);
  };
  clearTimeout(resultsTimer);
  resultsTimer = setTimeout(step, 1600);
}
function drawResults() {
  const r = state?.result;
  if (!r) return;
  const n = r.dares.length, done = resultsStep > n;
  const rows = r.dares.map((d, i) => {
    const p = who(d.p), shown = i < resultsStep;
    return { d, p, shown, coins: shown ? r.coins[d.p] : r.before[d.p], win: done && r.winners.includes(d.p) };
  });
  if (done) rows.sort((a, b) => b.coins - a.coins);
  const w = r.winners.map((id) => nameOf(id));
  const title = !done ? 'Now, the secret dares' : r.winners.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1).replace('You', 'you')} share the crown` : r.winners[0] === me ? 'You win' : `${w[0]} wins`;
  screen.innerHTML = `<main class="menu results"><h2>${esc(title)}</h2>
    ${done ? `<p>${esc(nameOf(r.killer))} killed the button on press ${r.press}.</p>` : ''}
    <ol>${rows.map(({ d, p, shown, coins, win }) => `<li class="${win ? 'win' : ''}">${face(p.char)}<b>${esc(nameOf(p.id))}</b><span class="c"><span class="coin"></span> ${coins}</span>
      <p class="${shown ? '' : 'hide'}">${esc(d.text)} <b>${d.won ? `Done, +${r.coins[d.p] - r.before[d.p]}` : 'Failed'}</b></p></li>`).join('')}</ol>
    ${!done ? '' : role === 'viewer' ? '<p class="note">Waiting for the next match.</p>' : room?.host ? `<div class="line"><button class="red go" data-do="start">Again</button><button data-do="lobby">Change the table</button></div>` : '<p class="note">The host can start another.</p>'}
    <div class="foot"><button class="plain" data-do="leave">Leave</button></div></main>`;
  inset();
}

// ---------------------------------------------------------------- sheets
let sheetBack = null;
function openSheet(html, wide = false) {
  sheetBack = document.activeElement;
  sheet.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  sheet.hidden = false;
  const h = $('h2', sheet); if (h) { h.id = 'sheet-title'; $('.sheet', sheet).setAttribute('aria-labelledby', h.id); }
  $('button,input', sheet)?.focus({ preventScroll: true });
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.hidden = true; sheet.innerHTML = '';
  if (paused) { paused = false; link?.setPaused(false); }
  sheetBack?.isConnected && sheetBack.focus?.({ preventScroll: true });
}
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) closeSheet(); });

function showCast() {
  rememberName();
  const taken = room ? room.seats.filter((s) => !s.bot && s.id !== me).map((s) => s.char) : [];
  openSheet(`<h2>Who are you?</h2><div class="cast">${CHARACTERS.map((c) => `<button data-char="${c.id}" aria-pressed="${c.id === prefs.char}" ${taken.includes(c.id) ? 'disabled' : ''}>${face(c.id)}<b>${c.name}</b><small>${taken.includes(c.id) ? 'Taken' : c.blurb}</small></button>`).join('')}</div>
    ${room ? `<label>Your name <input id="name2" maxlength="14" value="${esc(room.seats.find((s) => s.id === me)?.name)}"></label>` : ''}<button class="teal" data-close>Done</button>`);
  const n2 = $('#name2', sheet);
  if (n2) n2.onchange = () => { prefs.name = n2.value.trim(); save(); send({ k: 'me', name: prefs.name }); };
  for (const b of sheet.querySelectorAll('[data-char]')) b.onclick = () => {
    prefs.char = b.dataset.char; save(); audio?.babble(prefs.char, 'hello there');
    for (const x of sheet.querySelectorAll('[data-char]')) x.setAttribute('aria-pressed', x === b);
    if (room) send({ k: 'me', char: prefs.char }); else showTitle();
  };
}
function showSettings() {
  const micLine = voice ? `<div class="row"><span>Microphone</span><button class="light" data-do="mic"></button></div>
    ${room.seats.filter((s) => !s.bot && s.id !== me).map((s) => `<div class="row"><span>${esc(s.name)}</span><label class="pair"><input type="checkbox" data-mute="${s.id}" ${voice.state().peers.find((p) => p.pid === s.id)?.muted ? 'checked' : ''}> Mute</label></div>`).join('')}` : '';
  openSheet(`<h2>${view === 'play' ? (link?.local ? 'Paused' : 'Menu') : 'Settings'}</h2>
    ${[['music', 'Music'], ['sfx', 'Sounds'], ['voice', 'Voices']].map(([k, t]) => `<label class="row"><span>${t}</span><input type="range" min="0" max="1" step="0.05" data-vol="${k}" value="${prefs[k]}"></label>`).join('')}
    <div class="row"><span>Picture quality</span><span class="seg">${['low', 'medium', 'high'].map((q) => `<button data-q="${q}" aria-pressed="${prefs.quality === q}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</span></div>
    <label class="row"><span>Read snitched dares out loud</span><input type="checkbox" data-reader ${prefs.reader ? 'checked' : ''}></label>
    ${micLine}
    <div class="btns"><button class="teal" data-close>${view === 'play' ? 'Keep playing' : 'Done'}</button>${view === 'play' ? '<button class="light" data-do="how">Rules</button><button class="light" data-do="leave">Leave the table</button>' : ''}</div>`);
  if (view === 'play' && link?.local) { paused = true; link.setPaused(true); }
  for (const i of sheet.querySelectorAll('[data-vol]')) i.oninput = () => { prefs[i.dataset.vol] = +i.value; audio?.setVolumes(prefs); save(); };
  for (const b of sheet.querySelectorAll('[data-q]')) b.onclick = () => {
    prefs.quality = b.dataset.q; save(); stage.setQuality(prefs.quality); fit();
    for (const x of sheet.querySelectorAll('[data-q]')) x.setAttribute('aria-pressed', x === b);
  };
  $('[data-reader]', sheet).onchange = (e) => { prefs.reader = e.target.checked; save(); };
  for (const c of sheet.querySelectorAll('[data-mute]')) c.onchange = () => voice?.mutePeer(c.dataset.mute, c.checked);
  drawMic();
}
function showHow() {
  const c = CONFIG, wasPaused = paused;
  openSheet(`<h2>The rules</h2><ol class="how">
    <li><b>Press or pass.</b> You have ${c.turn.seconds} seconds. The pot starts at ${plural(c.coins.potStart)}.</li>
    <li><b>Pass</b> and a coin goes in the pot and a lamp lights up. More lamps, worse events.</li>
    <li><b>Press</b> and the pot is yours. Then something happens to you, a neighbour, or everybody.</li>
    <li><b>Five lamps lit</b> means no more passing. The next player has to press.</li>
    <li><b>Run out the clock</b> and you pass, but the coin is yours to pay.</li>
    <li><b>Deals:</b> choose a puppet to hand over coins or promise some. Promises are not binding.</li>
    <li><b>Dares:</b> everyone has a secret one worth ${plural(c.coins.dare)}, paid at the end.</li>
    <li><b>The last press</b> comes somewhere from ${c.death.from} to ${c.death.to}. Whoever makes it loses half their coins. Most coins wins.</li></ol>
    ${touch ? '' : '<h3>Keys</h3><p>Mouse, arrow keys or a gamepad stick moves your hand. Space presses, P passes. Hold 1 to 4 to hide, panic, point or wave. Enter to talk, M to mute.</p>'}
    <button class="teal" data-close>Got it</button>`);
  if (wasPaused || (view === 'play' && link?.local)) { paused = true; link?.setPaused(true); }
}
function showRules() {
  const r = cleanRules(room.rules), odds = r.odds ?? CONFIG.odds, off = r.events.disabled;
  const num = (label, path, v, min, max) => `<label class="row"><span>${label}</span><input type="number" min="${min}" max="${max}" data-rule="${path}" value="${v}"></label>`;
  openSheet(`<h2>House rules</h2><p>Nothing here has been tested on real friends. Change what you like.</p>
    ${num('Seconds per turn', 'turn.seconds', r.turn.seconds, 3, 60)}${num('Coins to start with', 'coins.start', r.coins.start, 0, 20)}
    ${num('Coins in a fresh pot', 'coins.potStart', r.coins.potStart, 0, 10)}${num('Coins added by a pass', 'coins.perPass', r.coins.perPass, 0, 10)}
    ${num('What a dare is worth', 'coins.dare', r.coins.dare, 0, 30)}${num('Earliest last press', 'death.from', r.death.from, 1, 60)}${num('Latest last press', 'death.to', r.death.to, 1, 60)}
    <h3>Chance of each kind, in percent</h3><table class="odds"><tr><th></th>${TIERS.map((t, i) => `<th class="t${i}">${t[0].toUpperCase() + t.slice(1)}</th>`).join('')}<th></th></tr>
    ${odds.map((row, h) => `<tr data-row><th>${plural(h, 'lamp')}</th>${row.map((v) => `<td><input type="number" min="0" max="100" value="${v}" aria-label="${plural(h, 'lamp')}"></td>`).join('')}<td class="sum"></td></tr>`).join('')}</table>
    <h3>Events in the deck</h3><div class="evs">${Object.values(EVENTS).map((e) => `<label class="t${e.tier}"><input type="checkbox" data-ev="${e.id}" ${off.includes(e.id) ? '' : 'checked'}>${e.name}</label>`).join('')}</div>
    <p class="note bad" role="alert" hidden></p>
    <div class="btns"><button class="teal" data-ok>Use these</button><button class="light" data-reset>Back to normal</button><button class="light" data-close>Cancel</button></div>`, true);
  const sums = () => { let ok = true; for (const tr of sheet.querySelectorAll('[data-row]')) { const n = [...tr.querySelectorAll('input')].reduce((a, i) => a + (+i.value || 0), 0); ok &&= n === 100; $('.sum', tr).textContent = n === 100 ? '' : `= ${n}`; } return ok; };
  sheet.oninput = sums;
  $('[data-reset]', sheet).onclick = () => { send({ k: 'setup', rules: cleanRules({}) }); closeSheet(); };
  $('[data-ok]', sheet).onclick = () => {
    const err = $('.note.bad', sheet), evs = [...sheet.querySelectorAll('[data-ev]')];
    err.hidden = sums() && evs.some((e) => e.checked);
    if (!err.hidden) { err.textContent = evs.some((e) => e.checked) ? 'Each row of chances has to add up to 100.' : 'Leave at least one event in the deck.'; return; }
    const out = { turn: {}, coins: {}, death: {}, events: { disabled: evs.filter((e) => !e.checked).map((e) => e.dataset.ev) } };
    for (const i of sheet.querySelectorAll('[data-rule]')) { const [a, b] = i.dataset.rule.split('.'); out[a][b] = +i.value; }
    out.odds = [...sheet.querySelectorAll('[data-row]')].map((tr) => [...tr.querySelectorAll('input')].map((i) => +i.value));
    send({ k: 'setup', rules: cleanRules(out) }); closeSheet(); toast('House rules changed.');
  };
}

// ---------------------------------------------------------------- night shift
function startNightShift() {
  leaveRoom(); audio?.unlock();
  view = 'night';
  screen.innerHTML = ''; inset(); hud.hidden = true; tags.innerHTML = ''; tagEls.clear();
  nightRoot.hidden = false;
  document.body.classList.add('playing');
  stage.setState(null);
  stage.setPlayers([{ id: 'night', name: CHAR[prefs.char].name, char: prefs.char, seat: 0 }], 1);
  stage.setView({ kind: 'night', pid: 'night' });
  night = startNight({ stage, audio, root: nightRoot, config: CONFIG, char: prefs.char, testSpeed: +params.get('nightspeed') || 1, onExit: () => {
    night?.stop(); night = null; nightRoot.hidden = true; nightRoot.innerHTML = '';
    showTitle();
  } });
}

// ---------------------------------------------------------------- tutorial
let coachEl = null;
function runCoach(dt) {
  if (!coach || !state) { coachEl?.remove(); coachEl = null; return; }
  const step = STEPS[coach.i];
  if (!coachEl || coachEl._i !== coach.i || !coachEl.isConnected) {
    coachEl?.remove();
    coachEl = document.createElement('div'); coachEl.className = 'coach'; coachEl._i = coach.i;
    coachEl.innerHTML = `<h3>${step.title}</h3><p>${step.text}</p>${step.end ? '<div class="line"><button class="red" data-coach="play">Play a real match</button><button class="light" data-coach="home">Back to the menu</button></div>' : ''}`;
    hud.append(coachEl);
    coachEl.onclick = (e) => {
      const b = e.target.closest('[data-coach]'); if (!b) return;
      prefs.taught = true; save();
      if (b.dataset.coach === 'play') enter({ local: true }); else goHome();
    };
    coach.at = performance.now(); coach.seen = new Set();
  }
  const over = myTurn() && lastPose && overButton(lastPose.h, state.buttons) >= 0;
  coach.hovered = over ? (coach.hovered ?? 0) + dt : 0;
  if (step.done?.({ s: state, me, seen: coach.seen, hovered: coach.hovered, age: (performance.now() - coach.at) / 1000 })) { coach.i++; coach.seen = new Set(); audio?.sfx('coin'); }
}
const blocked = (what) => {
  const step = coach && STEPS[coach.i];
  if (!step) return false;
  const no = step.block === what || (coach.i === 0 && what !== 'deal');
  if (no) toast(coach.i === 0 ? 'Not yet. Just hover.' : what === 'press' ? 'Pass this time.' : 'No, really. Press it.');
  return no;
};

// ---------------------------------------------------------------- input
const ptr = { x: 0, y: -0.2, px: innerWidth / 2, py: innerHeight * 0.6, down: false, used: false };
let lastPose = null, lastSent = 0, lastCatch = 0;
function moveTo(px, py) {
  ptr.px = Math.max(0, Math.min(innerWidth, px)); ptr.py = Math.max(0, Math.min(innerHeight, py));
  ptr.x = (ptr.px / innerWidth) * 2 - 1; ptr.y = 1 - (ptr.py / innerHeight) * 2;
}
function press(i = 0) { if (myTurn() && !blocked('press')) act({ t: 'press', button: i }); }
function pass() { if (myTurn() && !state.mustPress && !blocked('pass')) act({ t: 'pass' }); }
function clickStage(px, py) {
  moveTo(px, py);
  if (view !== 'play' || role !== 'player' || !state) return;
  if (dealWith) return closeDeal();
  if (dancing()) return dance();
  const h = stage.pick(ptr.x, ptr.y);
  if (holding()) return toss(h?.type === 'puppet' ? h.pid : undefined);
  if (!h) return;
  if (h.type === 'button') { if (myTurn()) { if (self()?.tiny && !state.lifted) toast('Too small to reach. Ask for a lift.'); else press(h.i); } else if (state.phase === 'turn') toast('Not your turn. Restrain yourself.', 1400); }
  if (h.type === 'cake') act({ t: 'grab', what: 'cake' });
  if (h.type === 'pinkduck') act({ t: 'grab', what: 'ducks' });
  if (h.type === 'duck') { stage.fx([{ k: 'squeak', i: h.i }]); audio?.sfx('squeak', { pan: ptr.x }); }
  if (h.type === 'coin') act({ t: 'grab', what: 'gravity', i: h.i });
  if (h.type === 'puppet' && !state.events.some((e) => ['cake', 'ducks', 'gravity', 'disco', 'potato'].includes(e.id))) openDeal(h.pid, px, py);
}
canvas.addEventListener('pointermove', (e) => { moveTo(e.clientX, e.clientY); ptr.used = false; sweep(); });
canvas.addEventListener('pointerdown', (e) => { if (e.button) return; audio?.unlock(); canvas.setPointerCapture?.(e.pointerId); moveTo(e.clientX, e.clientY); clickStage(e.clientX, e.clientY); });
addEventListener('pointermove', (e) => { if (e.target !== canvas && view === 'play') moveTo(e.clientX, e.clientY); });
/** Gravity Off: anything your hand passes through is yours. */
function sweep() {
  if (view !== 'play' || !state?.events.some((e) => e.id === 'gravity')) return;
  const n = performance.now();
  if (n - lastCatch < 60) return;
  const h = stage.pick(ptr.x, ptr.y);
  if (h?.type === 'coin') { lastCatch = n; act({ t: 'grab', what: 'gravity', i: h.i }); }
}

const FAST = { dance, toss: () => toss() };
document.addEventListener('pointerdown', (e) => { const b = e.target.closest?.('[data-fast]'); if (b) { audio?.unlock(); FAST[b.dataset.fast](); } });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  audio?.unlock();
  const d = b.dataset;
  if (d.fast) { if (!e.detail) FAST[d.fast](); return; } // keyboards and screen readers
  if (d.do || d.size || d.say) audio?.sfx('click');
  if (d.copy) { copy(d.copy); return; }
  if (d.size) return send({ k: 'setup', size: +d.size });
  if (d.kick) return send({ k: 'kick', who: d.kick });
  if (d.press) return press(+d.press);
  if (d.vote) { myVote = +d.vote; send({ k: 'vote', i: myVote }); return drawHud(); }
  if (d.react) return send({ k: 'react', e: d.react });
  if (d.say) { send({ k: 'say', text: d.say }); return toggleChat(false); }
  if (d.settle) return act({ t: 'settle', id: +d.settle, pay: !!d.pay });
  switch (d.do) {
    case undefined: return;
    case 'start': screen.innerHTML = ''; return send({ k: 'start' });
    case 'lobby': return send({ k: 'lobby' });
    case 'leave': return goHome();
    case 'rules': return showRules();
    case 'pass': return pass();
    case 'lift': return act({ t: 'lift' });
    case 'mic': return toggleMic();
    case 'menu': return showSettings();
    case 'dare': dareShut = !dareShut; return drawHud();
    case 'chat': return toggleChat(!chatOpen);
    default: rememberName(); goes[d.do]?.();
  }
});
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied.'); } catch {
    openSheet(`<h2>Copy this link</h2><input readonly value="${esc(text)}" style="width:100%"><button class="teal" data-close>Done</button>`);
    $('input', sheet).select();
  }
}
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.matches('.join')) { rememberName(); const c = $('#code').value.trim(); if (c.length === 4) enter({ code: c.toUpperCase() }); else toast('Room codes have four letters.'); return; }
  const i = $('input', e.target), t = i?.value.trim();
  if (t) send({ k: 'say', text: t });
  if (i) i.value = '';
  toggleChat(false);
});
document.addEventListener('change', (e) => { if (e.target.id === 'name') rememberName(); });
function toggleChat(on) {
  chatOpen = on;
  const q = $('.quickbox', hud); if (!q) return;
  q.hidden = !on;
  const b = $('[data-do=chat]', hud); b.setAttribute('aria-pressed', on);
  if (on && !touch) $('input', q).focus(); else if (!on) document.activeElement?.blur?.();
}
const GEST = { 1: 'cover', 2: 'up', 3: 'point', 4: 'wave' };
const keys = new Set();
addEventListener('keydown', (e) => {
  if (view === 'night' || e.ctrlKey || e.metaKey || e.altKey) return;
  const typing = e.target.matches?.('input,select');
  if (e.key === 'Escape') {
    if (!sheet.hidden) closeSheet(); else if (dealWith) closeDeal(); else if (chatOpen) toggleChat(false); else if (view === 'play') showSettings();
    return;
  }
  if (typing || view !== 'play' || !sheet.hidden || role !== 'player') return;
  if (GEST[e.key]) { gesture = GEST[e.key]; return; }
  if (e.key.startsWith('Arrow')) { keys.add(e.key); e.preventDefault(); return; }
  if (e.repeat || e.target.closest?.('button')) return;
  if (e.key === ' ') { e.preventDefault(); const h = stage.pick(ptr.x, ptr.y); if (state?.buttons > 1 && h?.type !== 'button') toast('Two buttons. Aim at one.'); else if (state?.phase === 'event') clickStage(ptr.px, ptr.py); else press(h?.type === 'button' ? h.i : 0); }
  if (e.key === 'p' || e.key === 'P') pass();
  if (e.key === 'm' || e.key === 'M') toggleMic();
  if (e.key === 'Enter' && state?.phase !== 'over') { e.preventDefault(); toggleChat(true); }
});
addEventListener('keyup', (e) => { keys.delete(e.key); if (GEST[e.key] === gesture) gesture = 'rest'; });
addEventListener('blur', () => { keys.clear(); gesture = 'rest'; });
let gestureTimer = 0;
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('[data-pose]'); if (!b) return;
  gesture = b.dataset.pose; clearTimeout(gestureTimer); gestureTimer = setTimeout(() => { gesture = 'rest'; }, 1800);
});

const pad = { a: false, b: false, start: false };
function gamepad(dt) {
  const g = navigator.getGamepads?.().find?.((x) => x?.connected);
  let dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), dy = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  if (g) {
    const dead = (v) => (Math.abs(v ?? 0) < 0.16 ? 0 : v);
    dx += dead(g.axes[0]); dy += dead(g.axes[1]);
    const a = g.buttons[0]?.pressed, b = g.buttons[1]?.pressed, st = g.buttons[9]?.pressed;
    if (view === 'play' && sheet.hidden) {
      if (a && !pad.a) { audio?.unlock(); clickStage(ptr.px, ptr.py); }
      if (b && !pad.b) pass();
      if (g.buttons[2]?.pressed) gesture = 'cover'; else if (g.buttons[3]?.pressed) gesture = 'up'; else if (pad.g) gesture = 'rest';
      pad.g = g.buttons[2]?.pressed || g.buttons[3]?.pressed;
    }
    if (st && !pad.start && view === 'play') { if (sheet.hidden) showSettings(); else closeSheet(); }
    pad.a = a; pad.b = b; pad.start = st;
  }
  if (dx || dy) { ptr.used = true; const sp = innerHeight * 0.95 * dt; moveTo(ptr.px + dx * sp, ptr.py + dy * sp); sweep(); }
}

// ---------------------------------------------------------------- the loop
function fit() { stage.resize(innerWidth, innerHeight, devicePixelRatio || 1); inset(); }
/** Slide the picture sideways so a menu panel never covers the table. */
function inset() {
  const m = $('.menu', screen), w = m && innerWidth > 720 ? m.offsetWidth / innerWidth : 0;
  stage.setInset(m?.classList.contains('results') ? -w : w);
}
let lastT = performance.now(), slow = 0, spokeAt = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const real = Math.max(0, t - lastT) / 1000, dt = Math.min(0.1, real);
  lastT = t;
  try { frame(dt, real); } catch (e) { if (!loop.told) { loop.told = true; console.error(e); } }
}
function frame(dt, real) {
  if (view === 'night') { night?.frame(dt); stage.frame(dt); return; }
  if (paused) dt = 0;
  if (state && !paused) state.now += real * 1000;
  gamepad(real);
  if (view === 'play' && role === 'player' && me) {
    const v = prefs.mic ? levels[me] ?? 0 : 0;
    const p = stage.point(ptr.x, ptr.y);
    const near = overButton(p.h, state?.buttons) >= 0;
    const pose = gesture !== 'rest' ? gesture : near ? 'hover' : 'rest';
    stage.setLocalPose(pose, v);
    lastPose = p;
    if (t0() - lastSent > 66) { lastSent = t0(); send({ k: 'pose', h: p.h, g: p.g, p: pose, v }); }
    // The goose has ears. Report talking while it is about.
    if (state?.goose && voice?.state().speaking && prefs.mic && t0() - spokeAt > 400) { spokeAt = t0(); act({ t: 'speak' }); }
    cursor.hidden = touch || state?.phase === 'over' || !!dealWith;
    cursor.style.transform = `translate(${ptr.px}px,${ptr.py}px)`;
    runCoach(dt);
  } else cursor.hidden = true;
  stage.frame(dt);
  if (view === 'play' && state) { drawClock(); if (!paused) audio?.clock(state); }
  drawTags(); drawCustard();
  // Drop to a lighter picture once if this machine is clearly struggling.
  if (view === 'play' && !document.hidden && !paused) {
    slow = real > 0.045 ? slow + real : Math.max(0, slow - real * 2);
    if (slow > 6 && prefs.quality !== 'low' && !frame.eased) { frame.eased = true; slow = 0; prefs.quality = prefs.quality === 'high' ? 'medium' : 'low'; stage.setQuality(prefs.quality); fit(); toast('Turned the picture quality down to keep things smooth.'); }
  }
}
const t0 = () => performance.now();

// ---------------------------------------------------------------- go
async function boot() {
  try {
    document.fonts?.load('400 40px "Dela Gothic One"'); await document.fonts?.load('600 20px Figtree');
  } catch { /* the fallback fonts will do */ }
  try { stage = await createStage(canvas, { quality: prefs.quality }); } catch (e) {
    console.error(e);
    screen.innerHTML = '<main class="menu"><h1>Don\'t Press the Button</h1><p class="note bad">This browser could not start 3D graphics. Try turning on hardware acceleration, or another browser.</p></main>';
    return;
  }
  try { audio = createAudio(); audio.setVolumes(prefs); } catch (e) { console.warn('No sound here', e); }
  fit(); addEventListener('resize', fit);
  if (!SINGLE) {
    await Promise.all([
      fetch('/api/info').then((r) => r.json()).then((i) => { info = i; }).catch(() => {}),
      new Promise((r) => { const s = document.createElement('script'); s.src = '/vendor/qrcode/qrcode.js'; s.onload = s.onerror = r; document.head.append(s); }),
    ]);
  }
  globalThis.dptb = { stage, get state() { return state; }, get room() { return room; }, get me() { return me; }, get voice() { return voice; }, audio, send, moveTo };
  showTitle();
  requestAnimationFrame(loop);
  const code = (params.get('room') || '').toUpperCase().slice(0, 4);
  if (code && !SINGLE) {
    if (location.pathname.startsWith('/watch')) enter({ code, role: 'viewer' });
    else if (sessionStorage.getItem(`dptb:${code}`)) enter({ code });
    else {
      openSheet(`<h2>You are invited</h2><p>Room ${esc(code)} has a stool with your name on it. What is your name?</p><input id="name3" maxlength="14" value="${esc(prefs.name)}" placeholder="${esc(CHAR[prefs.char].name)}" aria-label="Your name"><div class="btns"><button class="red" data-in>Sit down</button><button class="light" data-close>Not now</button></div>`);
      const go = () => { prefs.name = $('#name3').value.trim(); save(); closeSheet(); enter({ code }); };
      $('[data-in]', sheet).onclick = go; $('#name3').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    }
  }
}
boot();
