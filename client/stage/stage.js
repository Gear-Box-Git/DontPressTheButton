// The whole 3D scene behind one small interface. See docs/ARCHITECTURE.md.
import * as THREE from 'three';
import { TABLE, SEAT_RADIUS, BUTTON_Y, seatAngle } from '/shared/layout.js';
import { createRoom } from './room3d.js';
import { Puppet, sharedParts } from './puppet.js';
import { feltTexture, ease } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;

export async function createStage(canvas, { quality = 'medium' } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.07;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2a1c0c');
  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 40);
  const felt = feltTexture();
  let parts = sharedParts(felt, quality);
  const room = createRoom(scene, renderer, quality);
  scene.environment = room.bakeEnvironment();

  const puppets = new Map();
  let seatCount = 5, state = null, view = { kind: 'menu' }, time = 0;
  let size = { w: 1280, h: 800, dpr: 1 };
  let flip = 0; // 1 while the room is the wrong way up
  let shakeAmt = 0, panX = 0, panY = 0, lookX = 0, lookY = 0;
  let localPose = 'rest', localVoice = 0, lastPoint = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const A = V(), B = V(), C = V();

  const ctx = {
    THREE, scene, camera, quality, puppets, room, env: scene.environment, renderer,
    state: () => state, seatCount: () => seatCount,
    /** [x, z] where a seat is drawn in the current view. */
    seatAt: (seat, r = SEAT_RADIUS) => { const a = shift(seatAngle(seat, seatCount)); return [Math.cos(a) * r, Math.sin(a) * r]; },
    localPid: () => (view.kind === 'seat' || view.kind === 'night' ? view.pid ?? null : null),
    /** World position of a button box, wherever this view draws it. */
    buttonAt: (i, out = V()) => room.button(i).group.getWorldPosition(out),
    shake: (a) => { shakeAmt = Math.min(1, Math.max(shakeAmt, a)); },
  };
  let effects = null;
  try { effects = (await import('./effects.js')).createEffects(ctx); } catch (e) { console.warn('effects are off:', e); }

  const local = () => puppets.get(ctx.localPid());
  const seatOf = (pid) => puppets.get(pid)?.seat ?? 0;

  /**
   * Everyone sits evenly round the table, but pictures lie a little. In first person the
   * neighbours are nudged into sight, and the room view leaves the near side open, like the
   * concept pictures. This turns a true angle at the table into the one that is drawn.
   */
  function shift(a) {
    if (seatCount < 3) return a;
    const me = local(), n = seatCount;
    const from = me ? seatAngle(me.seat, n) : roomAngle();
    const d = Math.atan2(Math.sin(a - from), Math.cos(a - from));
    if (me) return a + Math.sin(d) * [0, 0, 0, 0, 0.05, 0.17, 0.27][n];
    const d0 = Math.PI / n, d1 = 1.3, m = Math.abs(d);
    const to = m < d0 ? (m / d0) * d1 : d1 + ((m - d0) * (Math.PI - d1)) / (Math.PI - d0);
    return from + Math.sign(d) * Math.max(m, to);
  }
  /** Move a hand or a glance sent in true table space to where it belongs in this picture. */
  function warp(v, seat, out) {
    const r = Math.hypot(v[0], v[2]);
    out[1] = v[1];
    if ((state?.buttons ?? 1) > 1 && r < 1.7) return turnPair(v, 1, out);
    if (r < 0.45) { out[0] = v[0]; out[2] = v[2]; return out; }
    const a = Math.atan2(v[2], v[0]);
    let d;
    if (seat === null) d = r > 1.9 ? shift(a) - a : 0;
    else { const t = seatAngle(seat, seatCount); d = (shift(t) - t) * clamp((r - 0.45) / 0.9, 0, 1); }
    out[0] = Math.cos(a + d) * r; out[2] = Math.sin(a + d) * r;
    return out;
  }
  /** Two buttons are drawn turned towards the viewer, so hands near them turn as well. */
  function turnPair(v, sign, out) {
    const r = Math.hypot(v[0], v[2]), a = Math.atan2(v[2], v[0]) + sign * room.pairAngle() * clamp((1.7 - r) / 0.5, 0, 1);
    out[0] = Math.cos(a) * r; out[1] = v[1]; out[2] = Math.sin(a) * r;
    return out;
  }
  const buttonAt = (i, out) => room.button(i).group.getWorldPosition(out);
  function aimPuppets(snap) {
    for (const p of puppets.values()) {
      p.targetAngle = shift(seatAngle(p.seat, seatCount));
      if (snap) p.seatAngle = p.targetAngle;
    }
    room.setSeatShift(shift);
    const me = local();
    room.faceViewer(me ? seatAngle(me.seat, seatCount) : roomAngle());
  }
  // The room camera looks in through a gap between two seats.
  const roomAngle = () => seatAngle(0, seatCount) + Math.PI / seatCount;

  function setPlayers(list, n) {
    const fresh = n !== seatCount;
    seatCount = Math.max(1, n);
    for (const [id, p] of puppets) {
      const q = list.find((x) => x.id === id);
      if (!q || q.char !== p.char) { p.dispose(); puppets.delete(id); }
    }
    for (const q of list) {
      let p = puppets.get(q.id);
      const isNew = !p;
      if (!p) { p = new Puppet(q, parts); scene.add(p.root); puppets.set(q.id, p); p.auto = p.restFace(); }
      p.name = q.name; p.seat = q.seat;
      p.targetAngle = shift(seatAngle(q.seat, seatCount));
      if (isNew || fresh) p.seatAngle = p.targetAngle;
    }
    room.setSeats(seatCount);
    refreshView();
    if (!state) room.setCoins(Array(seatCount).fill(0), 0);
  }

  function refreshView() {
    const me = local();
    for (const p of puppets.values()) p.setFirstPerson(p === me);
    aimPuppets(false);
  }
  function setView(v) {
    const was = view;
    view = { ...v };
    room.setNight(v.kind === 'night');
    if (v.kind === 'night' && !view.pid) view.pid = [...puppets.keys()][0];
    if (was.kind !== v.kind || was.pid !== view.pid) { panX = panY = lookX = lookY = 0; for (const p of puppets.values()) p.seatAngle = shift(seatAngle(p.seat ?? 0, seatCount)); }
    refreshView();
    for (const p of puppets.values()) p.seatAngle = p.targetAngle;
    lights();
  }

  function lights() {
    const danger = state && state.phase !== 'over' && (state.danger || state.phase === 'dying') ? 1 : 0;
    if (view.kind === 'night') room.setLights({ level: 0.34, dark: false, danger: 0.25 });
    else room.setLights({ level: danger ? 0.62 : 1, dark: !!state?.lap?.lights, danger });
  }

  let lastPot = 0;
  function setState(s) {
    const old = state;
    state = s;
    if (s) {
      const list = [...s.players];
      for (const q of list) {
        const p = puppets.get(q.id);
        if (!p) continue;
        p.missing = q.missing > 0 && !s.events.some((e) => e.id === 'trapdoor' && e.p === q.id && !e.blocked && e.until - s.now > 2200);
        if (p.seat !== q.seat) { p.seat = q.seat; p.targetAngle = shift(seatAngle(q.seat, seatCount)); if (p === local()) aimPuppets(true); }
      }
      const coins = Array(seatCount).fill(0);
      for (const q of list) coins[q.seat] = q.coins;
      lastPot = s.pot ?? lastPot;
      room.setCoins(coins, s.phase === 'pressed' || s.phase === 'dying' || s.phase === 'over' ? 0 : lastPot);
      room.setCounter(s.presses);
      room.setLamps(s.lamps, s.heat ?? 0);
      room.setButtons(s.buttons);
    } else {
      room.setCoins(Array(seatCount).fill(0), 0);
      room.setLamps(5, 0); room.setButtons(1);
      if (view.kind !== 'night') room.setCounter(null);
      for (const p of puppets.values()) { p.missing = false; }
    }
    if (!old || !s || old.phase !== s.phase || old.heat !== s.heat || old.turn !== s.turn) moods();
    lights();
    effects?.setState(s);
  }

  // ---- faces
  const rnd = (l) => l[Math.floor(Math.random() * l.length)];
  function moods() {
    for (const p of puppets.values()) p.auto = mood(p);
  }
  function mood(p) {
    const s = state;
    if (!s) return p.restFace();
    const active = s.turn === p.id, heat = s.heat ?? 2;
    if (s.phase === 'over') return s.result?.winners.includes(p.id) ? 'joy' : rnd(['cross', 'worried', 'grim']);
    if (s.phase === 'dying') return active ? 'horror' : rnd(['shout', 'gasp', 'joy']);
    if (s.phase === 'pressed') return active ? (p.char === 'mina' ? 'smug' : 'worried') : rnd(['gasp', 'shout', 'horror', 'gasp']);
    if (s.phase === 'event') {
      const e = s.events[0];
      if (!e) return p.restFace();
      if (e.blocked) return e.p === p.id ? 'smug' : 'cross';
      if (['payday', 'cake', 'refund', 'umbrella'].includes(e.id)) return rnd(['happy', 'joy', 'happy']);
      if (e.id === 'goose') return rnd(['worried', 'gasp', 'worried']);
      if (['ducks', 'gravity', 'chairs', 'disco', 'toast', 'bighead', 'upside', 'horse', 'pigeon', 'potato'].includes(e.id)) return rnd(['shout', 'gasp', 'happy', 'joy']);
      if (['bill', 'trapdoor', 'snitch', 'tiny', 'hotseat', 'pie', 'sneeze', 'chicken'].includes(e.id)) return e.p === p.id ? 'horror' : rnd(['happy', 'smug', 'gasp']);
      return rnd(['shout', 'worried', 'gasp']);
    }
    if (s.phase === 'turn') {
      const scared = s.danger || heat >= 3;
      if (active) return p.char === 'mina' && !s.danger ? 'smug' : s.mustPress ? (s.danger ? 'horror' : 'grim') : scared ? 'worried' : p.restFace();
      if (s.danger) return rnd(['gasp', 'shout', 'worried', 'grim']);
      return scared ? rnd(['worried', 'grim', 'gasp', 'cross']) : p.restFace();
    }
    return p.restFace();
  }

  // ---- one-shot happenings
  function fx(list) {
    for (const f of list) {
      const p = puppets.get(f.p);
      switch (f.k) {
        case 'press': case 'fake': {
          const i = f.button ?? 0;
          room.pressDome(i);
          if (!f.pigeon) p?.slap(buttonAt(i, V()).setY(BUTTON_Y + 0.05));
          ctx.shake(f.k === 'press' ? 0.12 : 0.06);
          if (f.k === 'fake') p?.react('cross', 2.5);
          break;
        }
        case 'coins': coinsFx(f); break;
        case 'move': room.throwCoins(f.n, seatOf(f.from), seatOf(f.to), seatCount); if (f.why === 'gift') puppets.get(f.to)?.react('happy', 1.8); break;
        case 'pass': p?.react(rnd(['smug', 'happy']), 1.2); if (!f.timedOut) room.throwCoins(1, 'sky', 'pot', seatCount); break;
        case 'say': if (p) p.talk = 0.6 + Math.min(2.4, f.text.length * 0.055); break;
        case 'bite': p?.react('horror', 2.4); ctx.shake(0.08); break;
        case 'gooseBroke': p?.react('worried', 2); break;
        case 'welch': puppets.get(f.to)?.react('cross', 3); puppets.get(f.from)?.react('smug', 3); break;
        case 'kept': puppets.get(f.to)?.react('happy', 2); break;
        case 'grabbed': p?.react('joy', 3); break;
        case 'death': ctx.shake(0.7); break;
        case 'event': setTimeout(moods, 0); break;
        case 'react': if (f.e === 'laugh') p?.react('joy', 1.8); else if (f.e === 'gasp') p?.react('gasp', 1.8); else if (f.e === 'boo') p?.react('cross', 1.8); break;
      }
      effects?.fx(f);
    }
  }
  function coinsFx(f) {
    const seat = seatOf(f.p), n = Math.abs(f.d);
    if (f.why === 'gravity') return;
    const middle = { soup: 2.5, blackhole: 3.2, burp: 3.2 }[f.why];
    if (middle) room.throwCoins(n, f.d > 0 ? V(0, middle, 0) : seat, f.d > 0 ? seat : V(0, middle, 0), seatCount);
    else if (f.d > 0) room.throwCoins(n, f.why === 'pot' ? 'pot' : 'sky', seat, seatCount);
    else if (f.why === 'clock' || f.why === 'fake') room.throwCoins(n, seat, 'pot', seatCount);
    else if (f.why === 'death') room.throwCoins(n, seat, V(0, BUTTON_Y, 0), seatCount);
    else if (f.why !== 'goose') room.throwCoins(n, seat, V((Math.random() - 0.5) * 2, 6.4, -0.5), seatCount);
  }

  // ---- pointer
  /** Where the hand floats for a point on the table: up over buttons, low elsewhere. */
  function hoverHeight(x, z) {
    let h = TABLE.y + 0.24;
    for (let i = 0; i < (state?.buttons ?? 1); i++) { buttonAt(i, C); h = Math.max(h, THREE.MathUtils.lerp(BUTTON_Y + 0.2, h, clamp((Math.hypot(x - C.x, z - C.z) - 0.5) / 0.35, 0, 1))); }
    return h;
  }
  function cast(x, y) { ndc.set(x, y); camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera); return ray.ray; }
  const hits = (r, c, rad, out) => { const h = r.intersectSphere(sphere.set(c, rad), out); return h ? h.distanceTo(r.origin) : Infinity; };
  const sphere = new THREE.Sphere();

  function pickPuppet(r) {
    let best = null, d = Infinity;
    for (const p of puppets.values()) {
      if (p === local() || !p.root.visible) continue;
      const s = p.offset.scale;
      const dd = Math.min(hits(r, p.headWorld(A), 0.5 * s, C), hits(r, B.copy(A).add(C.set(0, -0.95 * s, 0)), 0.42 * s, C));
      if (dd < d) { d = dd; best = p; }
    }
    return best && { p: best, d };
  }
  function point(x, y) {
    lastPoint = [x, y];
    const me = local();
    const r = cast(x, y);
    // March down the pointer ray to the invisible surface the hand rides on.
    let h = BUTTON_Y + 0.2, hit = false;
    if (r.direction.y < -0.02) for (let i = 0; i < 9; i++) {
      const t = (h - r.origin.y) / r.direction.y;
      A.copy(r.origin).addScaledVector(r.direction, Math.max(0.2, t)); hit = true;
      h += (hoverHeight(A.x, A.z) - h) * 0.6;
    }
    if (!hit) A.copy(r.origin).addScaledVector(r.direction, 6);
    const rad = Math.hypot(A.x, A.z), max = 1.75;
    if (rad > max) { A.x *= max / rad; A.z *= max / rad; }
    // Reaching above the horizon lifts the hand, so you can point at faces.
    A.y = hoverHeight(A.x, A.z) + (hit && rad <= max ? 0 : clamp(((flip > 0.5 ? -y : y) + 0.1) * 0.7, 0, 0.55));
    if (me && state?.events?.some((e) => e.id === 'gravity')) A.copy(r.origin).addScaledVector(r.direction, 1.7); // snatching at the air
    const hand = [A.x, A.y, A.z].map((v) => +v.toFixed(3));
    const who = pickPuppet(r);
    let g, own = null;
    if (who) { // tell everyone else where that seat really is
      who.p.headWorld(B); me?.pose.g && (own = [B.x, B.y + 0.1, B.z]);
      const t = seatAngle(who.p.seat, seatCount), rr = Math.hypot(B.x, B.z);
      g = [Math.cos(t) * rr, B.y + 0.1, Math.sin(t) * rr];
    } else {
      const t = r.direction.y < -0.05 ? (TABLE.y + 0.3 - r.origin.y) / r.direction.y : 4.5;
      B.copy(r.origin).addScaledVector(r.direction, clamp(t, 0.5, 5));
      g = [B.x, B.y, B.z];
    }
    g = g.map((v) => +v.toFixed(2));
    if (me) { me.pose.h = hand; me.pose.g = own ?? g; }
    lookX = flip > 0.5 ? -x : x; lookY = flip > 0.5 ? -y : y;
    return { h: (state?.buttons ?? 1) > 1 ? turnPair(hand, -1, []).map((v) => +v.toFixed(3)) : hand, g };
  }
  function pick(x, y) {
    const r = cast(x, y);
    const e = effects?.pick(ray);
    if (e) return e;
    let best = null, d = Infinity;
    for (let i = 0; i < (state?.buttons ?? 1); i++) {
      buttonAt(i, A); A.y = BUTTON_Y - 0.12;
      const q = hits(r, A, 0.45, C);
      if (q < d) { d = q; best = { type: 'button', i }; }
    }
    const p = pickPuppet(r);
    if (p && p.d < d) best = { type: 'puppet', pid: p.p.id };
    return best;
  }

  function headOnScreen(pid) {
    const p = puppets.get(pid);
    if (!p || !p.root.visible) return { x: 0, y: 0, visible: false };
    if (p === local()) return { x: size.w / 2, y: size.h * 0.86, visible: true };
    p.headWorld(A); A.y += (flip > 0.5 ? -0.55 : 0.62) * p.offset.scale * (p.headScale ?? 1); // whichever end is up
    A.project(camera);
    return { x: ((A.x + 1) / 2) * size.w, y: ((1 - A.y) / 2) * size.h, visible: A.z < 1 && Math.abs(A.x) < 1.6 && Math.abs(A.y) < 2 };
  }

  // ---- camera
  const camPos = V(0, 4, 8), camAt = V(0, 1.5, 0);
  function placeCamera(dt) {
    const aspect = camera.aspect, hfov = (deg, max) => clamp((2 * Math.atan(Math.tan((deg * Math.PI) / 360) / aspect) * 180) / Math.PI, 30, max);
    const me = local();
    const k = ease(5, dt);
    panX += (lookX - panX) * k; panY += (lookY - panY) * k;
    let fov;
    if (me) {
      const a = seatAngle(me.seat, seatCount), c = Math.cos(a), s = Math.sin(a);
      const o = me.offset, r = 3.02 + o.pos.length() * 0.1;
      camPos.set(c * r + o.pos.x, 3.0 * o.scale + o.pos.y, s * r + o.pos.z);
      // Look at the button, then lean the gaze towards the pointer.
      const yaw = -panX * 0.24, px = -c * 1, pz = -s * 1;
      const dist = 3;
      camAt.set(camPos.x + (px * Math.cos(yaw) + pz * Math.sin(yaw)) * dist, camPos.y - 0.98 * o.scale + panY * 0.32, camPos.z + (pz * Math.cos(yaw) - px * Math.sin(yaw)) * dist);
      fov = hfov(84, 78);
      if (view.kind === 'night') { fov = hfov(78, 70); }
    } else {
      const drift = Math.sin(time * 0.13) * (view.kind === 'menu' ? 0.16 : 0.07);
      const a = roomAngle() + drift, menu = view.kind === 'menu';
      const r = menu ? 6.0 : 5.9, y = (menu ? 2.9 : 3.0) + Math.sin(time * 0.17) * 0.08;
      camPos.set(Math.cos(a) * r, y, Math.sin(a) * r);
      camAt.set(0, menu ? 1.75 : 1.68, 0);
      fov = hfov(menu ? 62 : 64, 75);
    }
    camera.position.copy(camPos);
    if (shakeAmt > 0.001) {
      camera.position.x += Math.sin(time * 61) * shakeAmt * 0.12; camera.position.y += Math.cos(time * 53) * shakeAmt * 0.1;
      shakeAmt *= Math.exp(-dt * 4.5);
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(camAt);
    const over = state?.lap?.upside && state.phase !== 'over' ? 1 : 0;
    flip = flip + clamp(over - flip, -dt * 0.9, dt * 0.9);
    if (flip) camera.rotateZ(flip * flip * (3 - 2 * flip) * Math.PI);
    if (me && Math.abs(me.offset.rot.z) > 0.001) camera.rotateZ(clamp(me.offset.rot.z, -0.6, 0.6));
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function idle(p, t) {
    // Nobody is driving this puppet, so it fidgets and looks about.
    p.nextLook ??= 0;
    if (t < p.nextLook) return;
    p.nextLook = t + 0.8 + Math.random() * 2.6;
    const others = [...puppets.values()].filter((q) => q !== p);
    if (others.length && Math.random() < 0.6) { rnd(others).headWorld(A); p.pose.g = [A.x, A.y + 0.1, A.z]; } else p.pose.g = [0, BUTTON_Y, 0];
  }

  function frame(dt) {
    dt = Math.min(0.1, dt); time += dt;
    const me = local(), dark = room.darkness > 0.5;
    if (me) { me.pose.p = localPose; me.pose.v = localVoice; if (lastPoint) point(...lastPoint); }
    const fear = clamp(((state?.heat ?? 0) / (state?.lamps ?? 5)) * 0.75 + (state?.danger ? 0.4 : 0), 0, 1);
    room.update(dt, time, seatCount); // before effects, which may push the furniture about
    effects?.update(dt, time);
    const w = { radius: SEAT_RADIUS, time, dark };
    for (const p of puppets.values()) {
      p.fear = fear;
      p.setDark(dark);
      if (!p.driven && p !== me) idle(p, time);
      p.update(dt, w);
    }
    placeCamera(dt);
    renderer.render(scene, camera);
  }

  let inset = 0;
  const api = {
    scene, camera, renderer, ctx, room, puppets,
    setPlayers, setView, setState, fx, point, pick, headOnScreen, frame,
    resize(w, h, dpr = 1) {
      size = { w, h, dpr };
      const cap = { low: 1, medium: 1.5, high: 2 }[ctx.quality];
      renderer.setPixelRatio(Math.min(dpr, cap));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h); api.setInset(inset);
    },
    /** Keep the table centred in what a panel leaves free. Fraction of the width: + for a panel on the left, - on the right. */
    setInset(f) {
      inset = f;
      if (f) camera.setViewOffset(size.w, size.h, (-f * size.w) / 2, 0, size.w, size.h); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    },
    setPose(pid, { h, g, p = 'rest', v = 0 }) {
      const q = puppets.get(pid);
      if (!q || q === local()) return;
      q.driven = true;
      q.pose.h = warp(h, q.seat, q.pose.h ?? []); q.pose.g = warp(g, null, q.pose.g ?? []); q.pose.p = p; q.pose.v = v;
    },
    setLocalPose(p, v = 0) { localPose = p; localVoice = v; },
    setQuality(q) {
      ctx.quality = q;
      parts = sharedParts(felt, q);
      room.keyLight.castShadow = q !== 'low';
      room.keyLight.shadow.mapSize.setScalar(q === 'high' ? 2048 : 1024);
      room.keyLight.shadow.map?.dispose(); room.keyLight.shadow.map = null;
      const list = [...puppets.values()].map((p) => ({ id: p.id, char: p.char, name: p.name, seat: p.seat }));
      const poses = [...puppets.values()].map((p) => [p.id, p.pose, p.driven]);
      for (const p of puppets.values()) p.dispose();
      puppets.clear();
      setPlayers(list, seatCount);
      for (const [id, pose, d] of poses) { const p = puppets.get(id); p.pose = pose; p.driven = d; }
      moods();
      api.resize(size.w, size.h, size.dpr);
    },
    dispose() { effects?.dispose?.(); for (const p of puppets.values()) p.dispose(); renderer.dispose(); },
  };
  room.setSeats(seatCount);
  refreshView();
  return api;
}
