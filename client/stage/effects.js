// Everything the button does to the room. Effects read the match state each frame and
// work out how far along they are from its clock, so somebody who joins halfway through
// a duck flood sees half a duck flood. One-shot happenings arrive through fx().
import * as THREE from 'three';
import { TABLE, PUPPET, SEAT_RADIUS, buttonXs, seatAngle } from '/shared/layout.js';
import {
  FAT, TXT, ball, block, chrome, coin, coinGeometry, disposeProps, disposeTree, duckGeometry, duckMaterial, felt, gold, group, makeAnvil, makeArrow,
  makeBoat, makeBottle, makeCake, makeCauldron, makeChickenBits, makeCow, makeCrown, makeCustard, makeDiscoBall, makeHorse, makePie, makePigeon, makePotato, makeSlice, makeToaster, makeGiantHand, makeGoose, makeMegaphone, makeRobinHat, makeShoe, makeStamp, makeTill, makeUmbrella,
  mat, mesh, rod, sign, signTexture, sprite, wrap,
} from './props.js';

const { PI, sin, cos, min, max, abs, hypot, floor, sqrt } = Math;
const TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, from, to) => clamp((t - from) / (to - from));
const smooth = (k) => k * k * (3 - 2 * k);
const outBack = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const outBounce = (k) => (k < 0.36 ? 7.56 * k * k : k < 0.73 ? 7.56 * (k - 0.545) ** 2 + 0.75 : k < 0.91 ? 7.56 * (k - 0.818) ** 2 + 0.9375 : 7.56 * (k - 0.955) ** 2 + 0.984);
/** Same seed, same numbers, on every screen. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), dummy = new THREE.Object3D(), eul = new THREE.Euler();
const BASEMENT = 6.5; // how far down the trapdoor goes
const CELLAR = -4.75; // its floor, placed to suit the first-person camera, which falls a little less far
// Friendly names here, faces from puppet.js there.
const HAT = { gus: 0.72, otto: 0.68, pip: 0.55, fern: 0.6 }; // how high a crown has to sit to clear the hat
const FACE = { shock: 'horror', happy: 'joy', hush: 'worried', worried: 'worried', shout: 'shout' };

/**
 * Where a floating coin is, `t` seconds after gravity went off. Pure, so all players
 * reach for the same coin in the same place. [sx, sz] is the pile it rose from.
 */
export function gravityCoin(seed, i, [sx, sz], t, out = new THREE.Vector3()) {
  const r = seeded(seed + i * 7919);
  const a = r() * TAU + t * (r() - 0.5) * 0.35, R = 0.5 + r() * 1.25 + sin(t * 0.5 + r() * 6) * 0.12;
  const y = 1.85 + r() * 1.35 + sin(t * (0.5 + r() * 0.5) + r() * 6) * 0.14;
  const k = smooth(prog(t, r() * 0.5, 1.5 + r() * 0.5));
  return out.set(lerp(sx, cos(a) * R, k), lerp(TABLE.y + 0.05 + (i % 10) * 0.035, y, k), lerp(sz, sin(a) * R, k));
}

export function createEffects(ctx) {
  const root = new THREE.Group();
  root.name = 'effects';
  ctx.scene.add(root);
  const low = ctx.quality === 'low';
  const live = new Map(); // event key -> effect
  const loose = new Set(); // short one-shot effects
  let state = null, time = 0;

  // One spare lamp, always in the scene. Adding lights later would make shaders recompile.
  const lamp = new THREE.PointLight('#ff9a3c', 0, 5, 1.6);
  root.add(lamp);
  let lampWant = null;

  // ---- lookups that never throw
  const now = () => state?.now ?? 0;
  const seats = () => ctx.seatCount?.() || state?.players?.length || 5;
  const player = (id) => state?.players?.find((p) => p.id === id);
  const pup = (id) => ctx.puppets.get(id);
  const seatOf = (id) => player(id)?.seat ?? 0;
  /** The stage spreads neighbours out a little in first person, so ask the puppet first. */
  function angle(seat) {
    for (const p of ctx.puppets.values()) if (p.seat === seat && Number.isFinite(p.seatAngle)) return p.targetAngle ?? p.seatAngle;
    return seatAngle(seat, seats());
  }
  const at = (seat, r = SEAT_RADIUS) => { const a = angle(seat); return [cos(a) * r, sin(a) * r]; };
  const coinSpot = (seat) => { const a = angle(seat) + 0.21, r = TABLE.radius - 0.5; return [cos(a) * r, TABLE.y, sin(a) * r]; };
  function head(id, out) {
    const p = pup(id);
    if (p?.headWorld) { p.headWorld(out); if (Number.isFinite(out.x)) return out; }
    const [x, z] = at(seatOf(id));
    return out.set(x, PUPPET.headY, z);
  }
  /** Where to put something on a puppet's head. Your own head is behind the camera, so yours goes on the table. */
  const mine = (id) => id === ctx.localPid?.();
  function wear(id, dy, out) {
    if (!mine(id)) { head(id, out); out.y += dy; return out; }
    const a = angle(seatOf(id)) - 0.32;
    return out.set(cos(a) * 1.45, TABLE.y + 0.02, sin(a) * 1.45);
  }
  /** A spot on the table beside a seat, on whichever side the button box does not hide it. */
  function beside(seat, r = 1.45) {
    const c = ctx.camera.position, a = angle(seat);
    const [p, q] = [a - 0.55, a + 0.68].map((k) => [cos(k) * r, sin(k) * r]);
    return hypot(p[0] - c.x, p[1] - c.z) < hypot(q[0] - c.x, q[1] - c.z) + 0.2 ? p : q;
  }
  /** A point `d` metres from the middle of the table towards whoever is watching. */
  function front(d, y, out) {
    const c = ctx.camera.position, l = hypot(c.x, c.z) || 1;
    return out.set((c.x / l) * d, y, (c.z / l) * d);
  }
  function pile(id, out) { const [x, y, z] = coinSpot(seatOf(id)); return out.set(x, y, z); }
  const box = (i) => ctx.room?.button?.(i);
  const stool = (seat) => ctx.room?.stools?.[seat];
  const shake = (n) => ctx.shake?.(n);
  /** Turn an object to face the table centre from where it stands. */
  const faceIn = (o) => { o.rotation.y = Math.atan2(-o.position.x, -o.position.z); };

  // ---- pushes on puppets and furniture, rebuilt from nothing every frame
  function nudge(id, { x = 0, y = 0, fwd = 0, rx = 0, ry = 0, rz = 0, scale = 1, visible = true, belly = false }) {
    const o = pup(id)?.offset;
    if (!o) return;
    if (belly) { // tumble about the middle rather than the feet
      v3.set(0, 1.7, 0).applyEuler(eul.set(rx, ry - angle(seatOf(id)) - PI / 2, rz, 'YXZ'));
      o.pos.x -= v3.x; o.pos.y += 1.7 - v3.y; o.pos.z -= v3.z;
    }
    const a = fwd ? angle(seatOf(id)) : 0; // fwd is towards the table
    o.pos.x += x - cos(a) * fwd; o.pos.y += y; o.pos.z -= sin(a) * fwd;
    o.rot.x += rx; o.rot.y += ry; o.rot.z += rz;
    o.scale *= scale; o.visible = o.visible && visible;
  }
  const bases = new Map();
  function nudgeObject(o, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (!o) return;
    if (!bases.has(o)) bases.set(o, { p: o.position.clone(), r: o.rotation.clone() });
    o.position.x += x; o.position.y += y; o.position.z += z;
    o.rotation.x += rx; o.rotation.y += ry; o.rotation.z += rz;
  }
  function resetNudges() {
    for (const p of ctx.puppets.values()) {
      if (!p.offset) continue;
      p.offset.pos.set(0, 0, 0); p.offset.rot.set(0, 0, 0); p.offset.scale = 1; p.offset.visible = true;
      p.headScale = 1;
      if (p.fxFace) { p.expression = null; p.fxFace = false; }
    }
    for (const [o, b] of bases) { o.position.copy(b.p); o.rotation.copy(b.r); }
    bases.clear();
  }
  const face = (id, e) => { const p = pup(id); if (p) { p.expression = FACE[e] ?? null; p.fxFace = true; } };

  // ---- bits: one pool of cartoon puffs, one of confetti, one of flying coins
  function pool(geo, material, size) {
    const m = new THREE.InstancedMesh(geo, material, size);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = false; m.count = 0;
    m.setColorAt(0, new THREE.Color('#fff'));
    root.add(m);
    const bits = [];
    return { bits, add(b) { if (bits.length < size) bits.push({ age: 0, life: 1, g: 0, drag: 0, spin: 4, size: 0.1, rx: Math.random() * 6, ry: Math.random() * 6, vx: 0, vy: 0, vz: 0, ...b, c: new THREE.Color(b.color ?? '#fff') }); }, step(dt) {
      let n = 0;
      for (let i = bits.length - 1; i >= 0; i--) if ((bits[i].age += dt) >= bits[i].life) bits.splice(i, 1);
      for (const b of bits) {
        if (b.age < 0) continue;
        const k = b.age / b.life, d = Math.exp(-b.drag * dt);
        b.vy -= b.g * dt; b.vx *= d; b.vy *= d; b.vz *= d;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.y < 0.02 && b.g > 0) { b.y = 0.02; b.vx = b.vz = b.vy = 0; b.spin = 0; }
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(b.rx + b.age * b.spin, b.ry + b.age * b.spin * 0.7, 0);
        dummy.scale.setScalar(b.size * (b.puff ? sin(PI * Math.pow(k, 0.45)) : min(1, (1 - k) * 6)));
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix); m.setColorAt(n++, b.c);
      }
      m.count = n; m.visible = n > 0;
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    } };
  }
  const puffGeo = new THREE.IcosahedronGeometry(1, 2), flakeGeo = new THREE.BoxGeometry(1, 0.06, 0.6);
  const puffs = pool(puffGeo, new THREE.MeshStandardMaterial({ roughness: 1, emissive: '#fff', emissiveIntensity: 0.04 }), low ? 120 : 260);
  const flakes = pool(flakeGeo, new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), low ? 200 : 420);
  const sparks = pool(puffGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), 120);
  coin(); // makes the shared coin geometry smooth
  const change = pool(coinGeometry(), gold(), 160);
  const PARTY = ['#ff6aa8', '#ffcd1c', '#7fd6c6', '#7a3fd0', '#ff8245', '#2f8be0', '#d81e18'];
  const any = (l) => l[floor(Math.random() * l.length)];
  const rr = (a, b) => a + Math.random() * (b - a);
  function burst(p, n, { color = '#fff3d0', speed = 1.5, size = 0.12, life = 0.9, g = 0, up = 0.6, into = puffs, drag = 2 } = {}) {
    for (let i = 0; i < (low ? n / 2 : n); i++) {
      const a = rr(0, TAU), s = rr(0.3, 1) * speed;
      into.add({ x: p.x, y: p.y, z: p.z, vx: cos(a) * s, vz: sin(a) * s, vy: rr(-0.2, 1) * speed * up, size: size * rr(0.6, 1.3), life: life * rr(0.6, 1.2), g, drag, puff: into === puffs, color: Array.isArray(color) ? any(color) : color });
    }
  }
  // ---- effect plumbing
  /** Short effect not tied to an event: step(t, dt) until `seconds` have passed. */
  function play(seconds, build) {
    const g = new THREE.Group();
    root.add(g);
    const step = build(g);
    const fx = { group: g, t: 0, seconds, step };
    loose.add(fx);
    return fx;
  }
  const DEFAULT_OUT = 0.6;

  // Each entry: (e, g) => ({ update(t, dt, out, e), out: seconds to clear up, pick(ray), end() })
  // t is seconds since the event began, out is 0 while it runs then climbs to 1.
  const BUILD = {
    payday(e, g) {
      const spots = (state?.players ?? []).map((p) => coinSpot(p.seat));
      const per = low ? 8 : 16, n = spots.length * per;
      const m = instanced(g, coinGeometry(), gold(), n), r = seeded(e.at);
      const c = spots.flatMap(([x, y, z]) => Array.from({ length: per }, () => ({ x: x + (r() - 0.5) * 0.7, z: z + (r() - 0.5) * 0.7, y, d: r() * 1.6, s: r() * 9 })));
      const cheque = sign(1.9, 0.85, signTexture(760, 340, (q, w, h) => {
        q.fillStyle = '#fff6dc'; q.fillRect(0, 0, w, h); q.strokeStyle = '#0f5654'; q.lineWidth = 16; q.strokeRect(18, 18, w - 36, h - 36);
        q.fillStyle = '#1c1710'; q.font = `64px ${FAT}`; q.fillText('PAYDAY', 60, 118);
        q.font = `600 34px ${TXT}`; q.fillText('Pay: literally everybody', 60, 186); q.fillText('Signed: the button', 60, 278);
        q.fillStyle = '#d81e18'; q.font = `86px ${FAT}`; q.textAlign = 'right'; q.fillText('+2', w - 56, 290);
      }));
      g.add(cheque);
      return { update(t, dt, out) {
        cheque.position.set(0, lerp(6, 3.35, outBack(prog(t, 0, 0.7))) + out * 4, 0);
        cheque.rotation.set(0, facing(cheque.position), sin(t * 2.4) * 0.07);
        for (let i = 0; i < n; i++) {
          const q = c[i], f = t - q.d, k = f / 0.75;
          dummy.position.set(q.x, k < 1 ? lerp(5.5, q.y, k * k) : q.y + abs(sin((k - 1) * 7)) * 0.25 * max(0, 1.6 - k), q.z);
          dummy.rotation.set(f * 8 + q.s, q.s, 0);
          dummy.scale.setScalar(f < 0 ? 0 : 0.12 * (1 - prog(k, 1.4, 1.8)));
          put(m, i);
        }
        m.instanceMatrix.needsUpdate = true;
      } };
    },

    cake(e, g) {
      const cake = makeCake(), { x, z } = e.data;
      g.add(cake);
      let splat = false, eaten = 0, by = null;
      const from = new THREE.Vector3();
      const land = (e.data.openAt - e.at) / 1000;
      return { update(t, dt, out, ev) {
        cake.userData.flame.scale.y = 0.065 * (1 + sin(time * 17) * 0.2);
        if (ev.data.by) {
          if (!by) { by = ev.data.by; from.copy(cake.position); }
          eaten += dt;
          head(by, v1); v1.y -= 0.12; const [ix, iz] = [-v1.x, -v1.z], l = hypot(ix, iz) || 1;
          v1.x += (ix / l) * 0.5; v1.z += (iz / l) * 0.5;
          const k = smooth(prog(eaten, 0, 0.45));
          cake.position.lerpVectors(from, v1, k); cake.position.y += sin(k * PI) * 0.5;
          cake.rotation.x = k * 1.2; cake.rotation.y += dt * 6;
          face(by, eaten > 0.5 ? 'happy' : 'shock');
          if (k >= 1 && cake.visible) { cake.visible = false; burst(cake.position, 34, { color: ['#fff3df', '#ff8fc0', '#f6c98a', '#d81e18'], speed: 2.4, size: 0.13, g: 5, life: 1.3, drag: 0.6 }); shake(0.15); }
          return;
        }
        const k = prog(t, land - 0.55, land);
        cake.position.set(x, lerp(7, TABLE.y, k * k), z);
        cake.visible = t > land - 0.55;
        const w = t - land;
        const sq = w > 0 ? Math.exp(-w * 5) * cos(w * 22) * 0.45 : -0.25;
        cake.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
        cake.rotation.set(0, w > 0 ? w * 0.5 : 0, 0);
        if (w > 0 && !splat) { splat = true; if (w < 0.4) { shake(0.25); burst(v1.set(x, TABLE.y + 0.05, z), 16, { color: ['#fff3df', '#ff8fc0'], size: 0.09, g: 6, speed: 2 }); } }
        if (out) cake.scale.multiplyScalar(1 - out); // nobody wanted cake
      }, pick: (ray) => (cake.visible && !by ? near(ray, v1.set(x, TABLE.y + 0.32, z), 0.5, { type: 'cake' }) : null) };
    },

    umbrella(e, g) {
      const u = makeUmbrella();
      g.add(u);
      return { update(t, dt, out) {
        wear(e.p, 0, v1); if (mine(e.p)) v1.y += 0.7;
        const k = outBack(prog(t, 0.9, 1.3)), sit = smooth(prog(t, 2.7, 3.6));
        u.userData.open(clamp(k, 0, 1.15));
        u.position.set(v1.x, lerp(6, v1.y - 0.55, outBounce(prog(t, 0, 0.8))), v1.z);
        u.position.y += sin(t * 3) * 0.04;
        u.rotation.set(0, t * 1.2, sin(t * 2.4) * 0.12);
        u.scale.setScalar(lerp(1.35, 0.01, max(sit, out)));
        if (t < 3.4) face(e.p, 'happy');
      } };
    },

    refund(e, g) {
      const till = makeTill(), [x, z] = beside(seatOf(e.p));
      const paper = sign(0.62, 1.5, signTexture(310, 750, (q, w, h) => {
        q.fillStyle = '#fffdf4'; q.fillRect(0, 0, w, h); q.fillStyle = '#1c1710'; q.textAlign = 'center';
        q.font = `50px ${FAT}`; q.fillText('REFUND', w / 2, 90);
        q.font = `600 26px ${TXT}`;
        ['1 x coin .......... 1', 'Interest ........... 0', 'Sympathy .......... 0', '', 'TOTAL: ONE COIN'].forEach((s, i) => q.fillText(s, w / 2, 170 + i * 48));
        wrap(q, e.data.hadLoss ? 'We are sorry for your loss.' : 'You never lost one. Have it anyway.', w / 2, 460, 260, 34);
        q.fillText('No refunds on refunds', w / 2, 600);
        for (let i = 0; i < 40; i++) q.fillRect(50 + i * 5.4, 650, (i * 7) % 4 + 1, 60);
      }));
      const c = coin(0.15);
      till.scale.setScalar(1.3); till.position.set(x, TABLE.y, z); till.rotation.y = facing(till.position);
      paper.geometry.translate(0, 0.75, 0);
      till.add(paper, c);
      g.add(till);
      paper.position.set(0, 0.24, -0.17);
      return { update(t, dt, out) {
        till.position.y = lerp(6, TABLE.y, outBounce(prog(t, 0, 0.7)));
        const k = floor(prog(t, 0.8, 2.2) * 9) / 9;
        paper.scale.set(1, max(0.001, k), 1); paper.position.x = t < 2.2 && t > 0.8 ? sin(t * 60) * 0.008 : 0;
        const f = t - 2.4;
        c.visible = f > 0;
        c.position.set(0, 0.26 + max(0, f * 2.4 - f * f * 4.5), 0.16 + min(f, 0.53) * 0.7);
        if (f > 0.53) { c.position.y = 0.06; } c.rotation.set(f < 0.53 ? f * 14 : 0, 0, 0);
        till.scale.setScalar(1.3 * (1 - out));
      } };
    },

    ducks(e, g) {
      const r = seeded(e.data.seed), n = low ? 150 : 360, onTable = 13, R = roomRadius();
      const list = [], S = seats();
      const px = e.data.x, pz = e.data.z;
      for (let tries = 0; list.length < onTable && tries < 400; tries++) {
        const a = r() * TAU, q = 0.85 + r() * 0.95, x = cos(a) * q, z = sin(a) * q;
        if ((abs(x) < 0.75 && abs(z) < 0.75) || hypot(x - px, z - pz) < 0.5 || list.some((d) => hypot(d.x - x, d.z - z) < 0.44)) continue;
        list.push({ x, z, y: TABLE.y, d: 0.2 + r() * 1.6, ry: r() * TAU, up: true, s: 0.95 + r() * 0.15 });
      }
      const heap = new Map();
      for (let tries = 0; list.length < n && tries < 6000; tries++) {
        const a = r() * TAU, q = lerp(TABLE.radius + 0.3, R - 0.3, sqrt(r())), x = cos(a) * q, z = sin(a) * q;
        let seatNear = false;
        for (let s = 0; s < S; s++) { const [sx, sz] = at(s); if (hypot(sx - x, sz - z) < 0.62) seatNear = true; }
        if (seatNear) continue;
        const k = `${floor(x / 0.42)},${floor(z / 0.42)}`, h = heap.get(k) ?? 0;
        if (h > 0.35 + (q / R) * 1.1) continue; // piles lean on the walls
        heap.set(k, h + 0.34);
        list.push({ x, z, y: h, d: 0.1 + r() * 1.7 + h, ry: r() * TAU, tilt: (r() - 0.5) * 1.5, up: r() < 0.6, s: 1 + r() * 0.35 });
      }
      const m = instanced(g, duckGeometry(false, low ? 0.6 : 0.85), duckMaterial(), list.length);
      m.castShadow = !low;
      const pink = mesh(duckGeometry(true), duckMaterial());
      g.add(pink);
      const pd = { x: px, z: pz, y: TABLE.y, d: 1.35, ry: r() * TAU, up: true, s: 1.22 };
      const H = 6.5, fall = 0.95;
      const poke = new Map();
      let settled = false, got = 0, by = null;
      const from = new THREE.Vector3();
      function place(d, t, out, i) {
        const f = (t - d.d) / fall;
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(d.up ? 0 : d.tilt, d.ry, d.up ? 0 : d.tilt * 0.7);
        let sx = d.s, sy = d.s;
        if (f < 0) sx = sy = 0;
        else if (f < 1) { dummy.position.y = lerp(H, d.y, f * f); dummy.rotation.x += (1 - f) * 7; dummy.rotation.z += (1 - f) * 4; }
        else { const w = (f - 1) * fall, q = Math.exp(-w * 4) * cos(w * 16) * 0.3; sy *= 1 - q; sx *= 1 + q * 0.5; dummy.position.y += abs(sin(w * 9)) * 0.22 * Math.exp(-w * 4); }
        if (d.up && d.y > 1) {
          dummy.rotation.z += sin(time * 2.4 + i) * 0.05;
          const p = poke.get(i);
          if (p) { const w = time - p; if (w > 0.8) poke.delete(i); else { sy *= 1 - sin(w * 20) * 0.35 * (1 - w / 0.8); dummy.position.y += abs(sin(w * 8)) * 0.15; } }
        }
        if (out) { // the plug has been pulled
          const k = clamp(out * 1.5 - (hypot(d.x, d.z) / R) * 0.5);
          dummy.rotation.y += k * 9; dummy.position.x *= 1 - k * 0.25; dummy.position.z *= 1 - k * 0.25; dummy.position.y -= k * k * (d.y + 1.6); sx *= 1 - k * 0.5; sy *= 1 - k * 0.5;
        }
        if (dummy.position.distanceToSquared(ctx.camera.position) < 2.2) sx = sy = 0; // not in my face, thanks
        dummy.scale.set(sx, sy, sx);
      }
      return { out: 1.8, update(t, dt, out, ev) {
        const lim = settled && !out ? onTable : list.length;
        for (let i = 0; i < lim; i++) { place(list[i], t, out, i); put(m, i); }
        m.instanceMatrix.needsUpdate = true;
        settled = t > 5;
        if (t < 2.4) shake(0.04);
        place(pd, t, out, 99);
        if (ev.data.by) {
          if (!by) { by = ev.data.by; from.copy(pink.position); }
          got += dt;
          wear(by, 0.42, v1);
          const k = smooth(prog(got, 0, 0.6));
          pink.position.lerpVectors(from, v1, k); pink.position.y += sin(k * PI) * 0.7;
          pink.rotation.set(0, got * 5, 0); pink.scale.setScalar(1.2 * (1 - out));
          face(by, 'happy');
          return;
        }
        pink.position.copy(dummy.position); pink.rotation.copy(dummy.rotation); pink.scale.copy(dummy.scale);
      }, pick(ray) {
        if (by) return null;
        let best = near(ray, v1.set(px, TABLE.y + 0.33, pz), 0.4, { type: 'pinkduck' });
        for (let i = 0; i < onTable && i < list.length; i++) {
          const h = near(ray, v1.set(list[i].x, TABLE.y + 0.28, list[i].z), 0.27, { type: 'duck', i });
          if (h && (!best || h.distance < best.distance)) best = h;
        }
        return best;
      }, squeak: (i) => poke.set(i, time) };
    },

    chairs(e, g) {
      const notes = ['♪', '♫', '♩', '♬'].map((c, i) => signTexture(128, 128, (q) => { q.fillStyle = PARTY[i]; q.strokeStyle = '#1c1710'; q.lineWidth = 8; q.font = `110px ${FAT}, serif`; q.textAlign = 'center'; q.strokeText(c, 64, 100); q.fillText(c, 64, 100); }));
      const list = Array.from({ length: 16 }, (_, i) => { const s = sprite(notes[i % 4], 0.45); g.add(s); return s; });
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      const spot = mesh(new THREE.CircleGeometry(0.95, 32), new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.25, depthWrite: false }), { r: [-PI / 2, 0, 0], cast: false });
      g.add(beam, spot);
      return { update(t, dt, out) {
        const grow = outBack(prog(t, 0, 0.4)) * (1 - out);
        list.forEach((s, i) => {
          const a = (i / 16) * TAU + t * 1.6, r = 1.5 + (i % 3) * 0.55;
          s.position.set(cos(a) * r, 3.1 + sin(t * 3 + i * 1.7) * 0.3 + (i % 2) * 0.35, sin(a) * r);
          s.material.rotation = sin(t * 5 + i) * 0.3; s.scale.setScalar(0.42 * max(0.001, grow));
        });
        const a = seatAngle(0, seats()) + t * 2.2;
        beam.position.set(cos(a) * SEAT_RADIUS, 2.6, sin(a) * SEAT_RADIUS); spot.position.set(beam.position.x, 0.03, beam.position.z);
        beam.material.opacity = 0.16 * (1 - out); spot.material.opacity = 0.25 * (1 - out);
        if (!out) for (const p of state.players) nudge(p.id, { y: abs(sin(t * 6 + p.seat)) * 0.12 * (1 - prog(t, 3.5, 4.5)), rz: sin(t * 6) * 0.08 * (1 - prog(t, 3.5, 4.5)) });
      }, end() { notes.forEach((n) => n.dispose()); } };
    },

    gravity(e, g) {
      const { seed } = e.data, n = e.data.coins.length;
      const starts = Array.from({ length: seats() }, (_, s) => { const [x, , z] = coinSpot(s); return [x, z]; });
      const m = instanced(g, coinGeometry(), gold(), max(1, n));
      m.count = n;
      const caught = new Map(), open = (e.data.openAt - e.at) / 1000;
      const p = new THREE.Vector3(), where = [];
      return { out: 1.3, update(t, dt, out, ev) {
        const coins = ev.data.coins;
        const up = smooth(prog(t, 0.2, 2)) * (1 - outBounce(out));
        for (const q of state.players) {
          if (q.missing) continue;
          const s = q.seat * 2.1 + seed % 7, spin = mine(q.id) ? 0.2 : 1; // you still have to aim
          nudge(q.id, { belly: !mine(q.id), x: sin(t * 0.5 + s) * 0.16 * up, y: (0.75 + sin(t * 0.8 + s) * 0.3 + (q.seat % 2) * 0.35) * up, fwd: -0.25 * up, rx: sin(t * 0.45 + s) * 0.55 * up, ry: sin(t * 0.3 + s) * 0.4 * up, rz: sin(t * 0.37 + s * 2) * (q.seat % 3 === 1 ? 1.5 : 0.8) * up * spin });
          face(q.id, ['shock', 'happy', 'shock', 'worried'][q.seat % 4]);
          nudgeObject(stool(q.seat), sin(s) * 0.45 * up, (1.1 + sin(t * 0.7 + s) * 0.4) * up, cos(s) * 0.45 * up, t * 0.35 * up, 0, (0.9 + t * 0.2) * up);
        }
        for (let i = 0; i < n; i++) {
          gravityCoin(seed, i, starts[coins[i].s] ?? starts[0], t, p);
          let size = 0.125;
          dummy.rotation.set(t * (0.6 + (i % 5) * 0.2) + i, t * 0.5 + i * 2, 0);
          if (coins[i].by) {
            if (!caught.has(i)) { caught.set(i, t); burst(p, 4, { color: '#ffe08a', size: 0.05, speed: 1.2, life: 0.4, into: sparks }); }
            const k = smooth(prog(t, caught.get(i), caught.get(i) + 0.4));
            head(coins[i].by, v1); v1.y -= 0.7; p.lerp(v1, k); size *= 1 - k;
            dummy.rotation.x += k * 9;
          } else if (out) p.y = max(0.02, p.y - out * out * 7); // missed: down it goes
          where[i] = coins[i].by ? null : (where[i] ?? new THREE.Vector3()).copy(p);
          if (out > 0.6) size *= 1 - prog(out, 0.6, 1);
          dummy.position.copy(p); dummy.scale.setScalar(size); put(m, i);
        }
        m.instanceMatrix.needsUpdate = true;
        this.open = t >= open && !out;
      }, pick(ray) {
        if (!this.open) return null;
        let best = null;
        where.forEach((w, i) => { if (!w) return; const h = near(ray, w, 0.21, { type: 'coin', i }); if (h && (!best || h.miss < best.miss)) best = h; });
        return best;
      } };
    },

    lights(e, g) {
      // The bulb above the table goes pop. Darkness itself is a persistent thing, below.
      let popped = false;
      return { update(t) {
        if (!popped) { popped = true; if (t < 1) { burst(v1.set(0, 3.6, 0), 26, { color: ['#fff6c0', '#ffd35a', '#ffffff'], into: sparks, size: 0.045, speed: 3, g: 7, life: 1, drag: 0.4 }); shake(0.12); } }
      } };
    },

    twobuttons(e, g) {
      let puffed = false;
      return { update(t) { if (!puffed) { puffed = true; if (t < 1) { for (const x of buttonXs(2)) burst(v1.set(x, TABLE.y + 0.3, 0), 20, { color: ['#fff3d0', '#ffe08a'], size: 0.2, speed: 2.2 }); shake(0.2); } } } };
    },

    bill(e, g) {
      const n = e.data.to?.reduce((a, [, c]) => a + c, 0) ?? 4;
      const paper = sign(1.15, 2.6, signTexture(460, 1040, (q, w, h) => {
        q.fillStyle = '#fffdf4'; q.fillRect(0, 0, w, h); q.fillStyle = '#1c1710'; q.textAlign = 'center';
        q.font = `76px ${FAT}`; q.fillText('THE BILL', w / 2, 130);
        q.textAlign = 'left'; q.font = `600 34px ${TXT}`;
        const rows = [['Sitting near you', '2'], ['Sitting near you', '2'], ['Emotional damage', 'incl.'], ['Use of table', 'incl.'], ['Looking at button', 'incl.'], ['Bread', 'none']];
        rows.forEach(([a, b], i) => { q.fillText(a, 44, 230 + i * 64); q.textAlign = 'right'; q.fillText(b, w - 44, 230 + i * 64); q.textAlign = 'left'; });
        q.fillRect(44, 620, w - 88, 6); q.fillStyle = '#d81e18'; q.font = `66px ${FAT}`; q.fillText('PAY', 44, 720); q.textAlign = 'right'; q.fillText(String(n), w - 44, 720);
        q.textAlign = 'center'; q.font = `600 32px ${TXT}`; q.fillText('Tips are mandatory', w / 2, 820); q.fillText('and also refused', w / 2, 864);
      }));
      const roll = rod(mat('#fffdf4'), 0.07, 1.2, [0, 0, 0], [0, 0, PI / 2]), bar = rod(mat('#6b3a1a'), 0.05, 1.4, [0, 0, 0], [0, 0, PI / 2]);
      const pos = paper.geometry.attributes.position;
      const rest = pos.array.slice();
      const s = group(paper, roll, bar);
      g.add(s);
      const [x, z] = at(seatOf(e.p), 1.5);
      s.position.set(x, 4.1, z); s.rotation.y = facing(s.position);
      return { update(t, dt, out) {
        const k = outBounce(prog(t, 0.3, 1.1)) * (1 - smooth(out));
        paper.scale.set(1, max(0.001, k), 1); paper.position.y = -1.3 * k; roll.position.y = -2.6 * k; roll.rotation.x = k * 14;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, sin(rest[i * 3 + 1] * 3 + t * 3) * 0.04);
        pos.needsUpdate = true;
        s.position.y = 4.15 + (1 - prog(t, 0, 0.3)) * 2 + out * 2;
        face(e.p, 'worried');
      } };
    },

    trapdoor(e, g) {
      const alert = sprite(signTexture(256, 256, (q) => { q.fillStyle = '#d81e18'; q.strokeStyle = '#fff3d0'; q.lineWidth = 22; q.font = `230px ${FAT}`; q.textAlign = 'center'; q.strokeText('!', 128, 215); q.fillText('!', 128, 215); }), 0.8);
      g.add(alert);
      let whoosh = false;
      return { update(t, dt, out) {
        const [x, z] = at(seatOf(e.p));
        alert.position.set(x, 3.7, z);
        alert.scale.setScalar(max(0.001, 0.8 * outBack(prog(t, 0.1, 0.4)) * (1 - prog(t, 0.95, 1.1)) * (1 - out)));
        if (t > 1.5 && !whoosh) { whoosh = true; if (t < 2.2) { burst(v1.set(x, 1.7, z), 26, { color: ['#d9c9a0', '#fff3d0'], size: 0.26, speed: 1.7, up: 0.8, life: 1.1 }); shake(0.3); } }
      } };
    },

    snitch(e, g) {
      const horn = makeMegaphone(), [x, z] = at(seatOf(e.p), mine(e.p) ? -0.6 : 1.35);
      const text = e.data.dare ?? '';
      const banner = sign(2.7, 0.95, signTexture(1080, 380, (q, w, h) => {
        q.fillStyle = '#ffcd1c'; q.fillRect(0, 0, w, h); q.fillStyle = '#d81e18'; q.fillRect(0, 0, w, 96);
        q.textAlign = 'center'; q.fillStyle = '#fff3d0'; q.font = `52px ${FAT}`; q.fillText('NOT A SECRET ANY MORE', w / 2, 68);
        q.fillStyle = '#1c1710'; q.font = `800 58px ${TXT}`; wrap(q, text, w / 2, 190, w - 110, 72);
      }));
      const rings = [0, 1, 2].map(() => { const r = mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 40), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true }), { cast: false }); horn.userData.tip.add(r); r.rotation.x = PI / 2; return r; });
      g.add(horn, banner);
      horn.position.set(x, 3.6, z); horn.scale.setScalar(0.8);
      return { update(t, dt, out) {
        const down = outBounce(prog(t, 0, 0.9)) * (1 - smooth(out));
        horn.position.y = lerp(6.5, 3.6, down); horn.rotation.y = facing(horn.position) + sin(t * 0.9) * 0.35;
        const loud = t > 1.2 && t < 6.2 ? 1 : 0;
        horn.rotation.z = sin(t * 38) * 0.03 * loud; horn.userData.tip.scale.setScalar(1 + abs(sin(t * 11)) * 0.09 * loud);
        rings.forEach((r, i) => { const k = (t * 1.3 + i / 3) % 1; r.position.y = 0.95 + k * 1.1; r.scale.setScalar(1 + k * 1.3); r.material.opacity = (1 - k) * loud; });
        front(1.25, lerp(5.8, 1.86, outBack(prog(t, 0.9, 1.4))) + out * 4, banner.position); banner.scale.setScalar(0.8);
        banner.rotation.set(0, facing(banner.position), sin(t * 1.7) * 0.03);
        face(e.p, 'shock');
      } };
    },

    tiny(e, g) {
      let done = false;
      return { update(t) {
        if (!done && t > 0.5) { done = true; if (t < 1.4) { head(e.p, v1); burst(v1, 26, { color: ['#d9b8ff', '#ffffff', '#ffcd1c'], size: 0.17, speed: 1.6 }); } }
      } };
    },

    goose: () => ({ update() {} }), // the goose outlives its event, see below

    tax(e, g) {
      const hits = (e.data.hit ?? []).map((id) => {
        const h = makeGiantHand(), [x, , z] = coinSpot(seatOf(id));
        const loot = group(...[0, 1, 2, 3, 4].map((i) => { const c = coin(0.12); c.position.set((i % 2) * 0.07 - 0.03, 0.02 + i * 0.03, 0); c.rotation.z = (i % 3) * 0.15; return c; }));
        const stamp = makeStamp(), [sx, sz] = beside(seatOf(id), 1.35);
        const mark = mesh(new THREE.PlaneGeometry(0.72, 0.36), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, map: signTexture(360, 180, (q, w, hh) => { q.strokeStyle = q.fillStyle = '#d81e18'; q.lineWidth = 14; q.strokeRect(12, 12, w - 24, hh - 24); q.font = `78px ${FAT}`; q.textAlign = 'center'; q.fillText('TAXED', w / 2, 118); }) }), { cast: false });
        h.add(loot); loot.position.y = 0.06;
        g.add(h, stamp, mark);
        return { id, h, x, z, loot, stamp, mark, sx, sz, hit: false };
      });
      return { update(t, dt, out) {
        for (const q of hits) {
          const down = smooth(prog(t, 0.4, 1.2)), up = smooth(prog(t, 2, 2.9)), grip = smooth(prog(t, 1.25, 1.6));
          q.h.position.set(q.x, lerp(6.5, TABLE.y + 0.1, down) + up * 5.5 + (t > 1.6 && t < 2 ? sin(t * 45) * 0.03 : 0), q.z);
          q.h.rotation.y = facing(q.h.position); q.h.userData.grip(grip); q.loot.visible = grip > 0.8;
          const s = prog(t, 3, 3.18);
          q.stamp.position.set(q.sx, lerp(4.8, TABLE.y, s * s) + smooth(prog(t, 3.6, 4.2)) * 5, q.sz);
          q.stamp.visible = t > 3; q.stamp.rotation.y = q.mark.rotation.z = facing(q.stamp.position);
          q.mark.rotation.order = 'YXZ'; q.mark.rotation.set(-PI / 2, q.stamp.rotation.y, 0); q.mark.position.set(q.sx, TABLE.y + 0.012, q.sz);
          q.mark.visible = s >= 1; q.mark.material.opacity = 1 - out;
          if (s >= 1 && !q.hit) { q.hit = true; if (t < 4) { shake(0.35); burst(q.mark.position, 14, { color: '#fff3d0', size: 0.14, speed: 2 }); } }
          face(q.id, t > 1.2 ? 'shock' : 'worried');
        }
      } };
    },

    water: (e, g) => {
      const [x, z] = [roomRadius() * 0.55, -roomRadius() * 0.55];
      const jets = Array.from({ length: 2 }, (_, i) => { const m = rod(waterMat(), 0.13, 4.5, [i ? x : -x, 2.3, z]); g.add(m); return m; });
      return { update(t, dt, out) {
        for (const j of jets) { j.scale.set(0.13 * (1 + sin(t * 20) * 0.1) * (1 - out), 4.5, 0.13 * (1 - out)); if (!out && Math.random() < 0.5) burst(v1.set(j.position.x, 0.4, j.position.z), 3, { color: '#bff3ea', size: 0.12, speed: 1.6, up: 1.3, g: 5 }); }
      } };
    },

    robin(e, g) {
      const hi = e.data.hi, lo = e.data.lo, arrow = makeArrow(), hat = makeRobinHat(), sack = ball(felt('#9a6a35'), [0.22, 0.25, 0.22]);
      g.add(arrow, hat, sack);
      let hit = false, sent = false;
      return { update(t, dt, out) {
        if (!player(hi) || !player(lo) || hi === lo) { arrow.visible = hat.visible = sack.visible = false; return; }
        pile(hi, v1); pile(lo, v2);
        // In from the ceiling, through the rich pile, and across to the poor one.
        const a = prog(t, 0.5, 0.75), b = smooth(prog(t, 1.5, 2.5));
        v3.set(v1.x * 2.2, 5.5, v1.z * 2.2).lerp(v1, a);
        if (b > 0) { v3.lerpVectors(v1, v2, b); v3.y += sin(b * PI) * 1.3; }
        arrow.position.copy(v3); arrow.position.y += 0.5;
        const wob = a >= 1 && b === 0 ? sin(t * 50) * 0.2 * Math.exp(-(t - 0.75) * 4) : 0;
        arrow.quaternion.setFromUnitVectors(UP, v3.set(-v1.x * 0.5, -1, -v1.z * 0.5).normalize());
        if (b > 0 && b < 1) arrow.quaternion.setFromUnitVectors(UP, v3.set(v2.x - v1.x, 2.4 * cos(b * PI), v2.z - v1.z).normalize());
        arrow.rotateZ(wob);
        sack.visible = b > 0; sack.position.copy(arrow.position); sack.position.y -= 0.32; sack.scale.setScalar(0.24 * (1 - out));
        if (a >= 1 && !hit) { hit = true; if (t < 1.4) { shake(0.2); burst(v1, 12, { color: '#ffe08a', into: sparks, size: 0.05, speed: 2.5, g: 7 }); } }
        if (b >= 1 && !sent) { sent = true; if (t < 3.2) burst(v2, 22, { color: PARTY, into: flakes, size: 0.09, speed: 2.4, up: 1.4, g: 4, life: 1.6 }); }
        wear(lo, 0, v1);
        hat.position.set(v1.x, lerp(6, v1.y + (mine(lo) ? 0 : 0.33), outBounce(prog(t, 2.2, 3))), v1.z); faceIn(hat);
        hat.visible = t > 2.2; hat.scale.setScalar(1 - out); arrow.scale.setScalar(1 - out);
        if (b > 0.9) face(lo, 'happy');
        if (a >= 1) face(hi, 'shock');
      } };
    },

    disco(e, g) {
      const ball_ = makeDiscoBall(), S = seats(), last = {};
      g.add(ball_); ball_.scale.setScalar(1.15);
      const lights = Array.from({ length: 12 }, (_, i) => {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), new THREE.MeshBasicMaterial({ color: PARTY[i % PARTY.length], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        m.rotation.x = -PI / 2; g.add(m); return m;
      });
      const beams = [0, 1, 2, 3].map((i) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4.4, 20, 1, true).translate(0, -2.2, 0), new THREE.MeshBasicMaterial({ color: PARTY[i * 2 % 7], transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); g.add(m); return m; });
      let party = false;
      return { update(t, dt, out, ev) {
        const on = smooth(prog(t, 0.6, 1.4)) * (1 - out);
        ball_.position.y = lerp(6.5, 3.35, outBounce(prog(t, 0, 1.2))) + out * 4; ball_.rotation.y = t * 1.3;
        lights.forEach((m, i) => { const a = i * 2.4 + t * (i % 2 ? 0.9 : -0.7), table = i % 3 === 0, r = table ? 1.1 + sin(t + i) * 0.5 : 2.6 + (i % 4) * 0.5; m.position.set(cos(a) * r, table ? TABLE.y + 0.012 : 0.03, sin(a) * r); m.material.opacity = 0.95 * on; m.scale.setScalar(0.8 + sin(t * 8 + i) * 0.25); });
        beams.forEach((m, i) => { m.position.set(0, ball_.position.y, 0); m.rotation.set(0.75 + sin(t * 1.4 + i) * 0.25, i * PI / 2 + t * 0.8, 0, 'YXZ'); m.material.opacity = 0.13 * on; });
        if (on) lampWant = [0, 3, 0, 14 * on, PARTY[floor(t * 4) % PARTY.length]];
        const done = ev.data.won;
        for (const p of state.players) {
          if (p.missing) continue;
          const n = ev.data.moves?.[p.id] ?? 0, l = (last[p.id] ??= { n, go: 0 });
          if (n > l.n) l.go = 1;
          l.n = n; l.go = max(0, l.go - dt * 1.5);
          const go = done ? (done.includes(p.id) ? 1 : 0) : l.go, b = t * 13 + p.seat;
          nudge(p.id, { y: abs(sin(b)) * 0.22 * go, rz: sin(b) * 0.2 * go * (mine(p.id) ? 0.3 : 1), ry: mine(p.id) ? 0 : sin(b * 0.5) * 0.5 * go });
          if (done) face(p.id, done.includes(p.id) ? 'happy' : 'worried'); else if (go) face(p.id, 'happy');
        }
        if (done && !party) { party = true; if (!out) for (const id of done) { head(id, v1); burst(v1, 26, { color: PARTY, into: flakes, size: 0.09, speed: 2.6, up: 1.5, g: 3, life: 2 }); } }
      } };
    },

    toast(e, g) {
      const toaster = makeToaster(), pop = (e.data.popAt - e.at) / 1000;
      g.add(toaster);
      const list = state.players.map((p) => { const s = makeSlice(e.data.slices?.[p.id] ?? 0); g.add(s); return { id: p.id, s }; });
      let popped = false;
      return { update(t, dt, out) {
        const f = t - pop, y = 1.92;
        toaster.position.y = lerp(7, y, outBounce(prog(t, 0, 0.7))) + max(0, sin(clamp(f * 3) * PI)) * 0.35 + (f < 0 && t > 0.8 ? abs(sin(t * 34)) * 0.025 : 0) + smooth(prog(f, 1.2, 2)) * 6;
        toaster.rotation.y = facing(toaster.position);
        toaster.userData.lever.position.y = f < 0 ? lerp(0.62, 0.24, prog(t, 0.7, 0.9)) : 0.62;
        for (const b of toaster.userData.bread) { b.position.y = f < 0 ? lerp(0.6, 0.36, prog(t, 0.7, 0.9)) : 0.3; b.visible = f < 0; }
        if (f >= 0 && !popped) { popped = true; if (f < 0.5) { shake(0.25); burst(v1.set(0, y + 0.9, 0), 22, { color: ['#6b4a2a', '#e8b566', '#fff3d0'], size: 0.12, speed: 2.2, up: 1.4 }); } }
        for (const { id, s } of list) {
          s.visible = f > 0;
          wear(id, HAT[player(id)?.char] ?? 0.42, v1);
          const k = prog(f, 0, 0.95);
          s.position.set(lerp(0, v1.x, k), lerp(y + 0.6, v1.y, k) + sin(k * PI) * 2.2, lerp(0, v1.z, k));
          s.rotation.set((1 - k) * 12, facing(s.position), k >= 1 ? sin(t * 3 + s.position.x) * 0.08 : 0);
          s.scale.setScalar((mine(id) ? 0.7 : 1) * (1 - out));
          if (k >= 1) face(id, e.data.slices?.[id] ? 'happy' : 'worried'); else if (f > 0) face(id, 'shock');
        }
      } };
    },

    horse: () => ({ update() {} }), // the horse outlives its event, see below
    pigeon: () => ({ update() {} }), // so does management
    kevin(e, g) {
      const big = sign(2.5, 1.35, signTexture(1000, 540, (q, w, h) => {
        q.fillStyle = '#2f8be0'; q.fillRect(0, 0, w, h); q.fillStyle = '#fff'; q.fillRect(28, 170, w - 56, h - 200); q.textAlign = 'center';
        q.font = `64px ${FAT}`; q.fillText('HELLO, MY NAME IS', w / 2, 112); q.fillStyle = '#1c1710'; q.font = `220px ${FAT}`; q.fillText('KEVIN', w / 2, 430);
      }));
      g.add(big);
      return { update(t, dt, out) {
        front(0.6, lerp(6, 2.9, outBack(prog(t, 0, 0.5))) + out * 4, big.position);
        big.rotation.set(0, facing(big.position), -0.06 + sin(t * 2) * 0.03); big.scale.setScalar(0.85);
        for (const p of state.players) face(p.id, t < 1.6 ? 'happy' : 'worried');
      } };
    },
    upside(e, g) {
      const board = sign(1.7, 1.2, signTexture(680, 480, (q, w, h) => {
        q.fillStyle = '#d8a565'; q.fillRect(0, 0, w, h); q.fillStyle = '#1c1710'; q.textAlign = 'center'; q.font = `80px ${FAT}`; q.fillText('THIS WAY UP', w / 2, 125);
        for (const x of [190, 490]) { q.beginPath(); q.moveTo(x, 170); q.lineTo(x + 85, 285); q.lineTo(x + 32, 285); q.lineTo(x + 32, 420); q.lineTo(x - 32, 420); q.lineTo(x - 32, 285); q.lineTo(x - 85, 285); q.fill(); }
      }));
      g.add(board);
      return { update(t, dt, out) {
        front(0.7, 2.75, board.position); board.rotation.set(0, facing(board.position), sin(t * 3) * 0.08);
        board.scale.setScalar(max(0.001, outBack(prog(t, 0, 0.4)) * (1 - out)));
        for (const p of state.players) { face(p.id, 'shock'); nudge(p.id, { y: abs(sin(t * 9 + p.seat)) * 0.08 * (1 - prog(t, 1.5, 3)) }); }
      } };
    },
    bighead: () => { let done = false; return { update(t) { if (!done && t > 0.4) { done = true; if (t < 1.4) for (const p of state.players) { head(p.id, v1); burst(v1, 9, { color: ['#fff', '#ffd9ec', '#ffcd1c'], size: 0.2, speed: 1.9 }); } } } }; },

    pie(e, g) {
      const pie = makePie(), from = new THREE.Vector3();
      g.add(pie);
      let hit = false;
      return { update(t) {
        if (mine(e.p)) { v1.copy(ctx.camera.position); v1.y -= 0.1; } else head(e.p, v1);
        from.set(-v1.x * 0.9, 3.1, -v1.z * 0.9); // from the far side of the room, like all good pies
        const k = prog(t, 0.55, 1.1), l = hypot(v1.x, v1.z) || 1;
        v1.x -= (v1.x / l) * 0.5; v1.z -= (v1.z / l) * 0.5;
        pie.position.lerpVectors(from, v1, k * k); pie.position.y += sin(k * PI) * 0.5;
        pie.rotation.set(0, Math.atan2(v1.x - from.x, v1.z - from.z), 0, 'YXZ'); pie.rotateX(PI / 2 * smooth(prog(t, 0.3, 0.6)));
        pie.scale.setScalar(lerp(0.01, 1.15, outBack(prog(t, 0, 0.35)))); pie.visible = k < 1;
        face(e.p, k < 1 ? 'shock' : 'worried');
        if (k >= 1 && !hit) { hit = true; if (t < 1.7) { shake(0.35); burst(v1, 40, { color: ['#ffe39a', '#fff4cf', '#e9b94f', '#c9813a'], size: 0.15, speed: 2.8, g: 6, life: 1.3, drag: 0.6 }); } }
        if (k >= 1) nudge(e.p, { fwd: -0.45 * Math.exp(-(t - 1.1) * 3), rx: mine(e.p) ? 0 : -0.35 * Math.exp(-(t - 1.1) * 3) });
      } };
    },

    sneeze(e) {
      const blow = (e.data.blowAt - e.at) / 1000;
      let blown = false;
      return { update(t, dt, out) {
        const f = t - blow, p = pup(e.p), me_ = mine(e.p);
        if (f < 0) { // ah... aah... AAAH...
          const n = floor(prog(t, 0.1, blow) * 3), up = prog((t - 0.1) % (blow / 3), 0, 0.45);
          const k = (n + up) / 3;
          nudge(e.p, { fwd: -0.35 * k, rx: me_ ? 0 : -0.5 * k, y: 0.1 * k + (k > 0.8 ? sin(t * 60) * 0.02 : 0) });
          if (p) p.headScale = 1 + 0.75 * k;
          face(e.p, up > 0.6 ? 'shock' : 'worried');
          for (const q of state.players) if (q.id !== e.p) face(q.id, k > 0.5 ? 'shock' : 'hush');
          return;
        }
        const d = Math.exp(-f * 3.5) * (1 - out);
        nudge(e.p, { fwd: 0.75 * d, rx: me_ ? 0 : 0.75 * d });
        face(e.p, f < 0.5 ? 'shout' : 'worried');
        head(e.p, v1); const l = hypot(v1.x, v1.z) || 1, dx = -v1.x / l, dz = -v1.z / l;
        if (f < 0.45) for (let i = 0; i < (low ? 3 : 7); i++) { const s = rr(4, 8), w = rr(-0.6, 0.6); puffs.add({ x: v1.x + dx * 0.5, y: v1.y - 0.25, z: v1.z + dz * 0.5, vx: (dx - dz * w) * s, vz: (dz + dx * w) * s, vy: rr(-0.8, 1), size: rr(0.06, 0.2), life: 1.2, drag: 1.4, g: 1, puff: true, color: any(['#c9f0a0', '#e9ffd6', '#a7dc7a']) }); }
        if (!blown) { blown = true; if (f < 0.5) shake(0.6); }
        for (const q of state.players) if (q.id !== e.p) { nudge(q.id, { fwd: -0.5 * d, rx: mine(q.id) ? 0 : -0.45 * d }); face(q.id, f < 1.5 ? 'shock' : 'worried'); }
      } };
    },

    chicken(e, g) {
      const egg = ball(mat('#fff6e2', { roughness: 0.35 }), [0.15, 0.2, 0.15]);
      g.add(egg);
      let puffed = false;
      return { update(t, dt, out) {
        if (!puffed && t > 0.5) { puffed = true; if (t < 1.3) { head(e.p, v1); burst(v1, 24, { color: ['#fff', '#fbf6ea', '#ffe9b0'], into: flakes, size: 0.13, speed: 2.4, g: 1.6, life: 2 }); burst(v1, 12, { size: 0.24 }); } }
        const [x, z] = beside(seatOf(e.p), 1.4), k = t - 2.2; // it also lays an egg, for tax purposes
        egg.visible = k > 0; egg.scale.set(0.15, 0.2, 0.15).multiplyScalar(outBack(prog(k, 0, 0.3)) * (1 - out) + 0.001);
        egg.position.set(x, TABLE.y + 0.17 + max(0, sin(prog(k, 0, 0.35) * PI)) * 0.3, z); egg.rotation.z = sin(t * 5) * 0.2;
        if (t > 0.5) nudge(e.p, { y: abs(sin(t * 8)) * 0.1, rx: mine(e.p) ? 0 : max(0, sin(t * 4)) * 0.3 });
        face(e.p, 'shock');
      } };
    },

    potato(e, g) {
      const s = makePotato(), a = new THREE.Vector3(), b = new THREE.Vector3(), cold = new THREE.Color('#b07a3e'), hot = new THREE.Color('#ff3a14');
      g.add(s);
      const hold = (id, o) => { const [x, z] = at(seatOf(id), mine(id) ? 1.6 : 1.85); return o.set(x, mine(id) ? 1.95 : 2.12, z); };
      let gone = false, beat = 0;
      return { update(t, dt, out, ev) {
        const d = ev.data, since = (now() - d.tossedAt) / 1000;
        hold(d.by, b);
        if (d.boom) {
          s.visible = false;
          if (!gone) { gone = true; if (now() - d.boomAt < 700) { shake(0.85); burst(b, 40, { color: ['#3a322c', '#6b5a48', '#1c1710'], size: 0.36, speed: 2.8, life: 1.8 }); burst(b, 34, { color: ['#f6e3b0', '#fff3d0', '#b07a3e'], size: 0.11, speed: 4.5, g: 8, life: 1.4, drag: 0.4 }); burst(b, 26, { color: ['#ffd23a', '#ff5a1f'], into: sparks, size: 0.07, speed: 5, g: 6 }); } }
          const w = (now() - d.boomAt) / 1000;
          nudge(d.by, { fwd: -0.5 * Math.exp(-w * 3), rz: sin(w * 22) * 0.2 * Math.exp(-w * 2) }); face(d.by, w < 1 ? 'shock' : 'worried');
          return;
        }
        if (d.from) hold(d.from, a); else a.set(b.x * 0.3, 7, b.z * 0.3);
        const k = prog(since, 0, d.from ? 0.42 : 1.1);
        s.position.lerpVectors(a, b, k); if (d.from) s.position.y += sin(k * PI) * 1.1;
        else s.position.y = lerp(7, b.y, outBounce(k));
        beat += dt * (5 + min(t, 14) * 0.9);
        const pulse = 0.5 + 0.5 * sin(beat);
        s.position.y += k >= 1 ? sin(t * 23) * 0.035 : 0;
        s.rotation.set(since * (k < 1 ? 16 : 0.6), t * 2, sin(t * 19) * 0.15); s.scale.setScalar((1.25 + pulse * 0.28) * (1 - out));
        s.userData.skin.color.copy(cold).lerp(hot, pulse * 0.8); s.userData.skin.emissive.copy(hot); s.userData.skin.emissiveIntensity = pulse * 0.4;
        s.userData.spark.scale.setScalar(0.05 * rr(0.6, 1.6));
        if (Math.random() < dt * 22) { s.userData.spark.getWorldPosition(v1); burst(v1, 1, { color: '#ffd23a', into: sparks, size: 0.035, speed: 1.4, g: 4, life: 0.5 }); }
        lampWant = [s.position.x, s.position.y + 0.5, s.position.z, 5 * pulse + 2, '#ff7a2a'];
        for (const p of state.players) face(p.id, p.id === d.by ? 'shout' : 'worried');
        if (k >= 1) nudge(d.by, { y: abs(sin(t * 15)) * 0.09, rz: sin(t * 30) * 0.05 });
      }, end() { s.userData.skin.dispose(); } };
    },

    cow(e, g) {
      const c = makeCow(), land = (e.data.landAt - e.at) / 1000, id = e.data.hit;
      const dark = mesh(new THREE.CircleGeometry(0.62, 32), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.45, depthWrite: false }), { r: [-PI / 2, 0, 0], cast: false });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1, 6, 28, 1, true).translate(0, 3, 0), new THREE.MeshBasicMaterial({ color: '#9dff8a', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(c.group, dark, beam);
      let hit = false;
      return { update(t, dt, out) {
        const f = t - land, me_ = mine(id), a0 = angle(seatOf(id)), a1 = a0 + (1 - smooth(prog(t, 0.3, land - 0.7))) * 9;
        const R = me_ ? 1.35 : SEAT_RADIUS, squash = f > 0 ? Math.exp(-f * 4) * cos(f * 17) * 0.4 : -0.12;
        // The shadow goes round the table choosing, then settles on somebody.
        dark.position.set(cos(a1) * R, me_ || R < 2 ? TABLE.y + 0.014 : 2.98, sin(a1) * R); dark.visible = f < 0;
        dark.material.opacity = 0.2 + 0.35 * prog(t, 0, land); dark.scale.setScalar(lerp(0.6, 1.1, prog(t, 0, land)));
        const top = me_ ? TABLE.y : 1.98, up = smooth(prog(f, 2, 3)) * 6;
        const fall = prog(f, -0.75, 0);
        c.group.visible = f > -0.75;
        c.group.position.set(cos(a0) * R, lerp(8, top, fall * fall) + up, sin(a0) * R);
        c.group.rotation.set(f < 0 ? (1 - fall) * 5 : 0, facing(c.group.position) + (me_ ? 0.6 : 0.9) + up * 1.4, f < 0 ? (1 - fall) * 2 : sin(f * 3) * 0.04);
        const s = me_ ? 0.72 : 0.95; c.group.scale.set(s * (1 + squash * 0.6), s * (1 - squash), s * (1 + squash * 0.6));
        c.legs.forEach((l, i) => { l.rotation.z = f < 0 || up ? sin(t * 14 + i * 2) * 0.5 : (i % 2 ? -1 : 1) * 0.25; });
        c.head.rotation.set(sin(f * 5) * 0.12, sin(f * 1.7) * 0.5, 0);
        beam.position.set(c.group.position.x, top, c.group.position.z); beam.material.opacity = 0.3 * prog(f, 1.6, 2) * (1 - prog(f, 2.9, 3.2)) * (1 - out);
        if (f >= 0 && !hit) { hit = true; if (f < 0.6) { shake(0.8); burst(v1.set(cos(a0) * R, top + 0.1, sin(a0) * R), 30, { color: ['#fff3d0', '#d9c9a0', '#fff'], size: 0.28, speed: 2.8, up: 0.5 }); } }
        if (f >= 0 && !me_) nudge(id, { scale: lerp(0.62, 1, smooth(prog(f, 2.1, 2.7))) * (1 - squash * 0.2), y: 0.36 * (1 - smooth(prog(f, 2.1, 2.7))) });
        for (const p of state.players) face(p.id, p.id === id ? (f < 0 ? 'worried' : 'shout') : f < 0 ? 'worried' : 'shock');
      } };
    },

    soup(e, g) {
      const pot = makeCauldron(), serve = (e.data.serveAt - e.at) / 1000;
      g.add(pot);
      let clang = false;
      return { update(t, dt, out) {
        const y = 1.72, f = t - serve;
        pot.position.y = lerp(7, y, outBounce(prog(t, 0, 0.9))) + smooth(prog(f, 1.8, 2.7)) * 6 + out * 3;
        if (t > 0.35 && !clang) { clang = true; if (t < 1) shake(0.35); }
        const a = t * 3.4, { ladle, bits } = pot.userData;
        ladle.position.set(cos(a) * 0.4, 0.75, sin(a) * 0.4); ladle.rotation.set(sin(a) * 0.3, 0, -cos(a) * 0.3);
        for (const b of bits) { const k = b.userData.a + t * 1.6; b.position.set(cos(k) * 0.55, 0.83 + sin(t * 5 + k * 3) * 0.045, sin(k) * 0.55); b.rotation.y = -k; }
        if (Math.random() < dt * 9 && !out) puffs.add({ x: rr(-0.5, 0.5), y: pot.position.y + 0.95, z: rr(-0.5, 0.5), vy: rr(0.5, 0.9), size: rr(0.1, 0.2), life: 1.5, puff: true, color: any(['#fff3d0', '#ffd9a0']) });
        for (const p of state.players) { if (f < 0) nudge(p.id, { fwd: 0.18 * smooth(prog(t, 1, 1.8)) * (mine(p.id) ? 0 : 1) }); face(p.id, f < 0 ? 'hush' : p.id === state.players[0].id || p.seat % 2 ? 'happy' : 'worried'); }
        if (f > 0 && f < 0.3 && Math.random() < dt * 60) burst(v1.set(0, pot.position.y + 0.9, 0), 4, { color: '#e8892b', size: 0.09, speed: 2.6, up: 1.5, g: 7 });
      } };
    },

    blackhole(e, g) {
      const burp = (e.data.burpAt - e.at) / 1000;
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 24), new THREE.MeshBasicMaterial({ color: '#030108' }));
      const rings = [['#ff9a3c', 0.72, 0.1], ['#ffd98a', 0.9, 0.05], ['#b06aff', 1.08, 0.035]].map(([color, r, w]) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 10, 60), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false })); m.scale.z = 0.3; g.add(m); return m; });
      const eyes = new THREE.Group(); // it has eyes. Nobody asked.
      for (const s of [1, -1]) eyes.add(ball(mat('#fffbe8', { emissive: '#fffbe8', emissiveIntensity: 0.5 }), 0.12, [s * 0.17, 0.1, 0.44]), ball(mat('#0a0806'), 0.06, [s * 0.17, 0.1, 0.54]));
      hole.add(eyes); g.add(hole);
      let burped = false;
      return { update(t, dt, out, ev) {
        const f = t - burp, full = prog(t, 0.6, burp), s = outBack(prog(t, 0, 0.6)) * (1 + full * 0.35 + (f > -0.7 && f < 0 ? sin(t * 45) * 0.06 : 0)) * (1 - smooth(prog(f, 1.6, 2.3))) * (1 - out) + 0.001;
        hole.position.set(0, 3.2, 0); hole.scale.setScalar(s * (f > 0 ? 1 + Math.exp(-f * 5) * 0.5 : 1)); hole.rotation.y = facing(hole.position); eyes.scale.y = t % 2.6 < 0.12 ? 0.1 : 1;
        rings.forEach((m, i) => { m.position.copy(hole.position); m.rotation.set(PI / 2 + 0.35 + sin(t + i) * 0.06, 0, 0); m.scale.set(s, s, s * 0.3); m.rotation.z = t * (3 - i); });
        const pull = smooth(prog(t, 0.5, 1.6)) * (1 - smooth(prog(f, -0.1, 0.25)));
        if (pull > 0.05) {
          for (const p of state.players) { nudge(p.id, { fwd: 0.4 * pull, y: (0.3 + sin(t * 9 + p.seat * 2) * 0.05) * pull, rx: mine(p.id) ? 0 : 0.35 * pull, scale: mine(p.id) ? 1 : 1 + 0.12 * pull }); face(p.id, 'shock'); }
          for (let i = 0; i < 2; i++) if (Math.random() < dt * 40) { const a = rr(0, TAU), r = rr(2, 3.4), y = rr(1.5, 4.2); sparks.add({ x: cos(a) * r, y, z: sin(a) * r, vx: -cos(a) * r * 1.7 - sin(a) * 1.5, vz: -sin(a) * r * 1.7 + cos(a) * 1.5, vy: (3.2 - y) * 1.7, size: 0.045, life: 0.6, color: any(['#ffd98a', '#b06aff', '#fff']) }); }
          shake(0.03);
        }
        const to = ev.data.to;
        if (to && !burped) { burped = true; if (f < 0.8) { shake(0.5); head(to, v1); for (let i = 0; i < 26; i++) puffs.add({ x: 0, y: 3.1, z: 0, vx: v1.x * rr(0.8, 2.2) + rr(-0.6, 0.6), vz: v1.z * rr(0.8, 2.2) + rr(-0.6, 0.6), vy: rr(-1, 0.6), size: rr(0.1, 0.25), life: 1, drag: 1.2, puff: true, color: any(['#b06aff', '#6a3fd0', '#ffd98a']) }); } }
        if (to) for (const p of state.players) face(p.id, p.id === to ? 'happy' : 'worried');
      } };
    },

    hotseat: () => ({ update() {} }), // flames follow state.hot, see below
    twice(e, g) {
      const s = [0, 1].map(() => { const q = sprite(timesTwo(), 1.7); g.add(q); return q; });
      return { update(t, dt, out) {
        s.forEach((q, i) => { q.position.set((i ? 1 : -1) * (0.5 + abs(sin(t * 1.8)) * 0.5), 3.2 + sin(t * 3 + i) * 0.1, 0.2); q.scale.setScalar(max(0.001, 1.3 * outBack(prog(t, i * 0.2, 0.5 + i * 0.2)) * (1 - out))); });
        for (const p of state.players) nudge(p.id, { x: sin(t * 26) * 0.045 * (1 - prog(t, 2.5, 3.5)) });
      } };
    },
  };

  // ---- shared little makers
  function instanced(g, geo, material, n) {
    const m = new THREE.InstancedMesh(geo, material, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = !low; m.receiveShadow = true;
    g.add(m);
    return m;
  }
  function put(m, i) { dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
  const roomRadius = () => ctx.room?.radius ?? 5.2;
  /** Rotation about y that turns a sign at `p` towards the camera. */
  function facing(p) { ctx.camera.getWorldPosition(v3); return Math.atan2(v3.x - p.x, v3.z - p.z); }
  function near(ray, p, r, hit) {
    const o = ray.ray ?? ray, d = v3.subVectors(p, o.origin).dot(o.direction);
    if (d < 0) return null;
    const miss = sqrt(o.distanceSqToPoint(p));
    return miss < r ? { ...hit, distance: d, miss, point: p.clone() } : null;
  }
  const colorOf = (id) => pup(id)?.color ?? CHAR_COLORS[player(id)?.char] ?? '#7fd6c6';
  const CHAR_COLORS = { fern: '#5fe0b4', otto: '#2f8be0', gus: '#7a3fd0', mina: '#ff6aa8', pip: '#ff8245', edna: '#f4e8cc' };
  const textures = new Map();
  function tex(key, make) { if (!textures.has(key)) { const t = make(); t.userData = { shared: true }; textures.set(key, t); } return textures.get(key); }
  const timesTwo = () => tex('x2', () => signTexture(256, 256, (q) => { q.fillStyle = '#ffcd1c'; q.strokeStyle = '#1c1710'; q.lineWidth = 20; q.font = `130px ${FAT}`; q.textAlign = 'center'; q.strokeText('×2', 128, 170); q.fillText('×2', 128, 170); }));
  let wm = null;
  const waterMat = () => (wm ??= Object.assign(new THREE.MeshPhysicalMaterial({ color: '#2fb5a8', roughness: 0.08, transparent: true, opacity: 0.68, side: THREE.DoubleSide, clearcoat: 1 }), { userData: { shared: true } }));

  // ================================================================ lasting things
  const lasting = [];

  // ---- the goose
  {
    let G = null, seen = null, leave = 0, arrive = 0, honk = 0, bite = -9, walk = 0, yaw = 0, target = null, hx = 0, hy = 1.72, hz = 0.5, has = 0, honks = 0;
    const drop = () => { if (G) disposeTree(G.group); G = null; seen = null; };
    lasting.push({ update(dt) {
      const g = state?.goose;
      if (!g && !G) return;
      if (g && !G) { G = makeGoose(); G.group.scale.setScalar(1.08); root.add(G.group); leave = 0; bite = -9; target = null; walk = 2.5; has = g.has; yaw = walk; }
      if (g) { seen = g; leave = 0; } else leave += dt;
      if (leave > 1.7) return drop();
      const sinceOpen = (now() - (seen.openAt ?? now())) / 1000;
      arrive = leave ? 1 : clamp((sinceOpen + 4.4) / 1.3);
      if (g && g.has > has) has = g.has;
      const since = time - bite, biting = since < 1.7 && target;
      let bodyY = 0, strut = 0;
      if (arrive < 1) bodyY = (1 - smooth(arrive)) * 4.5;
      else if (leave) bodyY = leave * leave * 2.6;
      else if (!biting) { strut = 1; walk += dt * 0.42; }
      const R = 1.22, px = cos(walk) * R, pz = sin(walk) * R;
      G.group.position.set(px, TABLE.y + bodyY + abs(sin(time * 7)) * 0.025 * strut, pz);
      let want = Math.atan2(-sin(walk), cos(walk));
      // Every so often it stops trusting somebody and stares at them.
      const starer = state?.players?.[floor(time / 2.3) % (state.players.length || 1)];
      const who = biting ? target : starer?.id;
      if (who) head(who, v1); else v1.set(0, 2.4, 5);
      if (biting) want = Math.atan2(v1.x - px, v1.z - pz);
      yaw += Math.atan2(sin(want - yaw), cos(want - yaw)) * min(1, dt * 7);
      G.group.rotation.set(0, yaw, sin(time * 7) * 0.05 * strut);
      // Where should the head be, in the goose's own space?
      let tx = sin(time * 1.3) * 0.08, ty = 1.72 + sin(time * 7) * 0.03, tz = 0.5 + sin(time * 14) * 0.03 * strut;
      if (biting) {
        const k = sin(PI * clamp(since / 1.0)) ** 0.7 || 0;
        pile(target, v2); v2.y += 0.18;
        G.group.updateMatrixWorld(); G.group.worldToLocal(v2);
        const reach = min(1, 1.25 / max(0.01, v2.length()));
        tx = lerp(tx, v2.x * reach, k); ty = lerp(ty, max(0.35, v2.y), k); tz = lerp(tz, v2.z * reach + 0.1, k);
      }
      const f = min(1, dt * (biting ? 16 : 8));
      hx = lerp(hx, tx, f); hy = lerp(hy, ty, f); hz = lerp(hz, tz, f);
      G.poseNeck(hx, hy, hz);
      const rel = Math.atan2(v1.x - px, v1.z - pz) - yaw;
      G.head.rotation.set(biting && since < 1 ? 0.5 : 0.08, clamp(Math.atan2(sin(rel), cos(rel)), -1.3, 1.3), 0);
      honk = max(0, honk - dt);
      if (!honk && !biting && arrive >= 1 && !leave && Math.random() < dt * 0.35) honk = 0.5;
      G.lower.rotation.x = honk || (biting && since < 0.5) ? 0.55 + sin(time * 40) * 0.2 : 0; G.lower.position.y = honk ? -0.05 : -0.022;
      G.coins.forEach((c, i) => { c.visible = i < has && !(biting && since < 0.45 && i === has - 1); });
      G.legs.forEach((l, i) => { l.rotation.x = bodyY > 0.05 ? 0.7 : sin(time * 7 + i * PI) * 0.5 * strut; });
      G.wings.forEach((w, i) => { const s = i ? -1 : 1, k = bodyY > 0.02 ? 1 : biting ? 0.35 : 0.04; w.rotation.z = s * (k * (0.7 + sin(time * 26) * 0.75)); });
      if (honks && honk) honks--;
      if (g) for (const p of state.players) if (!p.missing && p.id !== target) face(p.id, 'hush');
      if (biting) face(target, 'shout');
    }, fx(f) {
      if (f.k === 'bite' || f.k === 'gooseBroke') { target = f.p; bite = time; honk = 0.5; if (f.k === 'bite') { pile(f.p, v1); burst(v1, 9, { color: '#fbf6ea', into: flakes, size: 0.09, speed: 1.6, g: 2, life: 1.3 }); shake(0.15); } }
      if (f.k === 'gooseLeaves' && G) { G.group.getWorldPosition(v1); v1.y += 0.8; burst(v1, 16, { color: '#fbf6ea', into: flakes, size: 0.1, speed: 1.4, g: 1.4, life: 2 }); }
    }, drop });
  }

  // ---- the horse. It walks round the room. It has no further information.
  {
    let H = null, on = 0, a = 0, chew = 0;
    const drop = () => { if (H) disposeTree(H.group); H = null; on = 0; };
    lasting.push({ update(dt) {
      const here = (state?.lap?.horse ?? 0) > 0;
      if (!here && !H) return;
      if (!H) { H = makeHorse(); root.add(H.group); const c = ctx.camera.position; a = Math.atan2(-c.z, -c.x) - 0.42; const e = state.events?.find((x) => x.id === 'horse'); on = e ? 0 : 1; }
      on = clamp(on + (here ? dt / 1.6 : -dt / 1.2));
      if (!here && !on) return drop();
      a += dt * 0.09; chew += dt;
      const R = min(roomRadius() - 0.75, 3.95), x = cos(a) * R, z = sin(a) * R, k = smooth(on);
      H.group.position.set(x, (1 - k) * -4 + abs(sin(time * 3.4)) * 0.03, z); // it comes up through the floor, as horses do
      H.group.scale.setScalar(1.4);
      // Mostly walks along the wall, turning in to look over people's shoulders.
      const look = prog(sin(time * 0.45), 0.1, 0.5) * 0.9 + (state.events?.some((x) => x.id === 'horse') ? 0.6 : 0);
      H.group.rotation.y = -a + clamp(look) * -PI / 2;
      H.legs.forEach((l, i) => { l.rotation.x = sin(time * 3.4 + (i % 3 ? PI : 0)) * 0.3; });
      H.head.rotation.set(0.12 + sin(time * 1.1) * 0.1, sin(time * 0.6) * 0.35, sin(chew * 6) * 0.03);
      H.teeth.position.x = sin(chew * 7) * 0.025; H.teeth.position.y = -0.29 - abs(sin(chew * 7)) * 0.03;
      H.group.visible = hypot(ctx.camera.position.x - x, ctx.camera.position.z - z) > 1.9; // not in my face, thanks
    }, drop });
  }

  // ---- the pigeon: arrives, waits, makes a decision, leaves without explaining it
  {
    let P = null, phase = '', t = 0, a = 0, dive = -1, pressed = false;
    const spot = new THREE.Vector3(), start = new THREE.Vector3();
    const drop = () => { if (P) disposeTree(P.group); P = null; phase = ''; dive = -1; };
    lasting.push({ update(dt) {
      const here = state?.pigeonNext || state?.pigeon;
      if (!here && !P) return;
      if (!P) { P = makePigeon(); P.group.scale.setScalar(1.35); root.add(P.group); phase = 'in'; t = 0; const c = ctx.camera.position; a = Math.atan2(c.z, c.x) + 0.9; start.set(cos(a) * 4, 4.6, sin(a) * 4); }
      t += dt;
      let flap = 0, y = TABLE.y, walk = 0, yaw = -a;
      if (!here && phase !== 'out' && phase !== 'done') { phase = 'done'; t = 0; start.copy(P.group.position); }
      if (phase === 'in') {
        const k = smooth(prog(t, 0, 1.3)), R = 1.0;
        P.group.position.set(lerp(start.x, cos(a) * R, k), lerp(start.y, TABLE.y, k), lerp(start.z, sin(a) * R, k));
        flap = 1 - prog(t, 1.2, 1.4); yaw = Math.atan2(-cos(a), -sin(a)); if (t > 1.5) phase = 'walk';
      } else if (phase === 'walk') { // paces about, stopping to consider
        const go = state.pigeon || sin(time * 1.1) > -0.2 ? 1 : 0;
        a += dt * 0.55 * go; walk = go; const R = state.pigeon ? 0.92 : 1.05;
        P.group.position.set(cos(a) * R, y, sin(a) * R);
        yaw = go ? -a : Math.atan2(-cos(a), -sin(a));
      } else if (phase === 'done') {
        const s = P.group.position;
        if (dive >= 0) { ctx.buttonAt?.(dive, spot); const k = prog(t, 0, 0.22); s.set(lerp(start.x, spot.x, k), lerp(TABLE.y, 1.9, k) + sin(k * PI) * 0.5 - (k >= 1 ? 0.12 * Math.exp(-t * 4) : 0), lerp(start.z, spot.z, k)); flap = k < 1 ? 1 : 0; }
        yaw = facing(s);
        if (t > 1.9) { phase = 'out'; t = 0; start.copy(s); }
      } else { const k = t / 1.2; P.group.position.set(start.x * (1 + k * 2.4), start.y + k * k * 4.5, start.z * (1 + k * 2.4) + k * 0.4); flap = 1; if (k > 1) return drop(); yaw = Math.atan2(start.x || 0.1, start.z || 0.1); }
      const r = P.group.rotation; r.y += Math.atan2(sin(yaw - r.y), cos(yaw - r.y)) * min(1, dt * 9);
      const bob = walk ? abs(sin(time * 7)) : 0;
      P.head.position.z = 0.22 + bob * 0.09; P.head.rotation.set(0, phase === 'done' && dive < 0 ? sin(t * 14) * 0.6 : walk ? 0 : sin(time * 2.3) * 0.7, walk ? 0 : sin(time * 1.7) * 0.25);
      P.legs.forEach((l, i) => { l.rotation.x = walk ? sin(time * 14 + i * PI) * 0.6 : flap ? 0.9 : 0; });
      P.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * flap * (0.9 + sin(time * 34) * 0.9); });
      if (state?.pigeon) for (const p of state.players) if (!p.missing) face(p.id, p.id === state.turn ? 'worried' : p.seat % 2 ? 'hush' : 'shock');
    }, fx(f) {
      if (f.k === 'peck') { dive = f.press ? 0 : -1; pressed = f.press; }
      if ((f.k === 'press' || f.k === 'fake') && f.pigeon && pressed) dive = f.button ?? 0;
      if (f.k === 'event' && f.id === 'pigeon') dive = -1;
    }, drop });
  }

  // ---- things people are wearing: name badges, enormous heads, custard, chicken parts
  {
    const who = new Map();
    let grow = 0;
    const off = (w, k) => { if (w[k]) disposeTree(w[k]); w[k] = null; };
    const drop = () => { for (const w of who.values()) for (const k of ['badge', 'pie', 'hen']) off(w, k); who.clear(); grow = 0; };
    const badge = () => tex('kevin', () => signTexture(300, 190, (q, w, h) => { q.fillStyle = '#2f8be0'; q.fillRect(0, 0, w, h); q.fillStyle = '#fff'; q.fillRect(10, 62, w - 20, h - 74); q.textAlign = 'center'; q.font = `32px ${FAT}`; q.fillText('HELLO I AM', w / 2, 44); q.fillStyle = '#1c1710'; q.font = `76px ${FAT}`; q.fillText('KEVIN', w / 2, 148); }));
    lasting.push({ update(dt) {
      if (!state) { if (who.size) drop(); return; }
      const lap = state.lap ?? {}, over = state.phase === 'over';
      const since = (id, pid) => { const e = state.events?.find((x) => x.id === id && (!pid || x.p === pid)); return e ? (now() - e.at) / 1000 : 99; };
      grow = clamp(grow + (lap.bighead && !over && since('bighead') > 0.4 ? dt * 1.6 : -dt * 1.6));
      const big = grow <= 0 ? 0 : grow >= 1 ? 1 + sin(time * 2) * 0.02 : outBack(grow);
      for (const p of state.players) {
        const u = pup(p.id); if (!u) continue;
        let w = who.get(p.id);
        if (!w || w.u !== u) { if (w) for (const k of ['badge', 'pie', 'hen']) off(w, k); who.set(p.id, w = { u }); } // puppets are rebuilt when quality changes
        if (big) u.headScale = (u.headScale ?? 1) * (1 + big * 0.8);
        const want = {
          badge: lap.kevin > 0 && since('kevin') > 0.6 + p.seat * 0.14 && !mine(p.id),
          pie: p.pied > 0 && since('pie', p.id) > 1.1, hen: p.chicken > 0 && since('chicken', p.id) > 0.5,
        };
        for (const k of ['badge', 'pie', 'hen']) if (!want[k] && w[k]) { off(w, k); if (k !== 'badge') { head(p.id, v1); burst(v1, 12, { color: k === 'pie' ? '#ffe39a' : '#fff', size: 0.15, speed: 1.5, g: 3 }); } }
        if (want.badge && !w.badge) { w.badge = mesh(new THREE.PlaneGeometry(0.42, 0.27), new THREE.MeshBasicMaterial({ map: badge(), side: THREE.DoubleSide, toneMapped: false }), { p: [0.02, 1.83, 0.42], r: [-0.16, 0, 0.06], cast: false }); u.root.add(w.badge); }
        if (want.pie && !w.pie) { w.pie = makeCustard(); u.head.add(w.pie); }
        if (want.hen && !w.hen) { w.hen = makeChickenBits(); u.head.add(w.hen); }
        if (w.hen && state.phase === 'turn') nudge(p.id, { rx: mine(p.id) ? 0 : max(0, sin(time * 2.2 + p.seat)) ** 8 * 0.35 });
      }
    }, drop });
  }

  // ---- the water
  {
    let W = null, level = 0, full = 3, swirl = 0;
    const drop = () => { if (W) disposeTree(W.g); W = null; level = 0; };
    lasting.push({ update(dt) {
      const n = state?.water ?? 0;
      if (!n && !W) return;
      if (!W) {
        const g = new THREE.Group(), R = roomRadius();
        const geo = new THREE.RingGeometry(0.02, R + 0.6, 48, low ? 6 : 12);
        geo.rotateX(-PI / 2);
        const m = new THREE.Mesh(geo, waterMat());
        m.receiveShadow = true;
        const things = [mesh(duckGeometry(), duckMaterial()), makeBoat(), makeShoe(), makeBottle(), mesh(duckGeometry(), duckMaterial()), makeShoe()];
        g.add(m, ...things);
        root.add(g);
        W = { g, m, things, base: geo.attributes.position.array.slice() };
        level = 0; full = max(1, n);
        const e = state.events?.find((x) => x.id === 'water');
        if (!e) level = 1; // arrived late, already wet
      }
      full = max(full, n);
      const want = n ? 0.72 + 0.28 * (n / full) : 0;
      level += clamp(want - level, -dt * 0.55, dt * 0.34);
      if (!n && level <= 0.001) return drop();
      swirl = n ? 0 : swirl + dt;
      const y = level * 1.16; // just under the table top
      const p = W.m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = W.base[i * 3], z = W.base[i * 3 + 2]; p.setY(i, sin(x * 2.1 + time * 1.7) * 0.03 + sin(z * 2.7 - time * 1.3) * 0.03 - (swirl ? 0.25 * Math.exp(-hypot(x, z)) : 0)); }
      p.needsUpdate = true; W.m.geometry.computeVertexNormals();
      W.m.position.y = max(0.01, y);
      W.things.forEach((t, i) => {
        const a = i * 1.047 + 0.5 + time * 0.09 + swirl * swirl * 1.6, r = lerp(3.35, roomRadius() - 0.6, ((i * 37) % 10) / 10) * (1 - 0.3 * clamp(swirl / 2));
        t.position.set(cos(a) * r, max(0.02, y - 0.04 + sin(time * 1.7 + i) * 0.035), sin(a) * r);
        t.rotation.set(sin(time * 1.4 + i) * 0.12, a + i + time * 0.2, cos(time * 1.2 + i) * 0.12);
        t.visible = level > 0.05;
      });
    }, drop });
  }

  // ---- people under the floor, shrunken people, umbrellas
  {
    const who = new Map(); // pid -> { fall, small, lift, brolly, block }
    let cellar = null;
    const get = (id) => { if (!who.has(id)) who.set(id, { fall: 0, small: 0, lift: 0, block: -9, vy: 0 }); return who.get(id); };
    const clear = (w) => { for (const k of ['brolly', 'arms', 'note']) { if (w[k]) disposeTree(w[k]); w[k] = null; } };
    function makeCellar() {
      const dim = (c) => new THREE.MeshBasicMaterial({ color: c });
      const g = new THREE.Group(), walls = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.9, 4.2), new THREE.MeshBasicMaterial({ color: '#8f9480', side: THREE.BackSide, map: signTexture(512, 512, (q) => {
        q.fillStyle = '#b8b09c'; q.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const s = 150 + ((x * 53 + y * 97) % 60); q.fillStyle = `rgb(${s},${s - 12},${s - 34})`; q.fillRect(x * 128 + (y % 2) * 64 + 4, y * 64 + 4, 120, 56); }
      }) }));
      walls.position.y = 1.9;
      const poster = sign(1.5, 1, signTexture(600, 400, (q, w, h) => { q.fillStyle = '#ffcd1c'; q.fillRect(0, 0, w, h); q.fillStyle = '#1c1710'; q.textAlign = 'center'; q.font = `74px ${FAT}`; q.fillText('BASEMENT', w / 2, 130); q.font = `800 38px ${TXT}`; q.fillText('You miss a turn.', w / 2, 215); q.fillText('Please enjoy the damp.', w / 2, 268); q.fillText('Do not feed Kevin.', w / 2, 340); }));
      poster.position.set(0, 1.42, 2.05); poster.rotation.y = PI;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), dim('#fff2a8'));
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1), dim('#1c1710'));
      wire.position.y = 0.55;
      const swing = group(bulb, wire); swing.position.set(0.75, 2.1, 1.7);
      const eyes = new THREE.Group(); // Kevin
      for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), dim('#fffbe8')), i = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), dim('#120d08')); w.position.x = s * 0.11; i.position.set(s * 0.11, 0, -0.075); eyes.add(w, i); }
      eyes.position.set(-1.35, 1.15, 1.8);
      const dark = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.5, 0.4), dim('#15140f')); dark.position.set(-1.35, 0.9, 1.97);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.6), dim('#7a5630')); crate.position.set(1.3, 0.4, 1.6); crate.rotation.y = 0.3;
      const fuzz = mesh(duckGeometry(), duckMaterial()); fuzz.position.set(1.3, 0.8, 1.6); fuzz.rotation.y = PI + 0.4;
      g.add(walls, poster, swing, dark, eyes, crate, fuzz);
      Object.assign(g.userData, { swing, eyes });
      return g;
    }
    lasting.push({ update(dt) {
      if (!state) { for (const w of who.values()) clear(w); who.clear(); if (cellar) { disposeTree(cellar); cellar = null; } return; }
      const ids = new Set(state.players.map((p) => p.id));
      for (const [id, w] of who) if (!ids.has(id)) { clear(w); who.delete(id); }
      const ev = (id, pid) => state.events?.find((e) => e.id === id && e.p === pid && !e.blocked);
      let localDown = false;
      for (const p of state.players) {
        const w = get(p.id), first = !w.met; w.met = true;
        // --- trapdoor
        const td = ev('trapdoor', p.id), t = td ? (now() - td.at) / 1000 : 99;
        if (p.missing) {
          if (first && t > 3) w.fall = 1;
          if (t > 1.05) w.fall = min(1, w.fall + dt * (0.6 + w.fall * 3)); // hangs in the air first, as is traditional
          ctx.room?.floorHole?.(p.seat, prog(t, 0.45, 0.8) * (1 - prog(t, 2.6, 3.4)));
          if (t < 1.2) { nudge(p.id, { y: 0.06 + sin(t * 40) * 0.02 }); face(p.id, 'shock'); }
          w.climbing = 0;
        } else if (w.fall > 0) {
          w.climbing = (w.climbing ?? 0) + dt;
          const k = clamp(w.climbing / 1.4);
          ctx.room?.floorHole?.(p.seat, prog(k, 0, 0.2) * (1 - prog(k, 0.85, 1)));
          w.fall = 1 - smooth(k);
          if (k > 0.5) nudge(p.id, { rz: sin(k * 40) * 0.1 });
          if (k >= 1) { w.fall = 0; const [x, z] = at(p.seat); burst(v1.set(x, 1, z), 14, { color: '#cbbfa0', size: 0.15 }); }
        }
        if (w.fall > 0) {
          nudge(p.id, { y: -(p.missing ? w.fall * w.fall : sqrt(w.fall)) * BASEMENT });
          if (p.id === ctx.localPid?.() && w.fall > 0.3) localDown = p.seat;
        }
        const away = p.missing && w.fall > 0.9;
        if (away && !w.note && !mine(p.id)) {
          w.note = group(sign(0.95, 0.6, signTexture(380, 240, (q, W, H) => { q.fillStyle = '#ffcd1c'; q.fillRect(0, 0, W, H); q.fillStyle = '#1c1710'; q.textAlign = 'center'; q.font = `58px ${FAT}`; q.fillText('BACK', W / 2, 88); q.fillText('SOON', W / 2, 152); q.font = `800 30px ${TXT}`; q.fillText('(in the basement)', W / 2, 206); })), rod(mat('#6b3a1a'), 0.025, 2.2, [0, -1.1, -0.03]));
          w.noteAt = time; root.add(w.note);
        }
        if (!away && w.note) { disposeTree(w.note); w.note = null; }
        if (w.note) { const [x, z] = at(p.seat, 2.5); w.note.position.set(x, lerp(0.6, 2.35, outBack(prog(time - w.noteAt, 0, 0.4))), z); w.note.rotation.set(0, facing(w.note.position), sin(time * 1.6) * 0.06); }
        // --- tiny
        const tn = ev('tiny', p.id), tt = tn ? (now() - tn.at) / 1000 : 99;
        const small = p.tiny && tt > 0.5 ? 1 : 0;
        w.small = first ? small : w.small + clamp(small - w.small, -dt * 2.2, dt * 2.2);
        const lifted = p.tiny && state.turn === p.id && state.lifted ? 1 : 0;
        w.lift = w.lift + clamp(lifted - w.lift, -dt * 2, dt * 1.8);
        if (w.small > 0) {
          const k = w.small < 1 ? w.small + sin(w.small * PI * 4) * 0.12 : 1, s = lerp(1, 0.4, k), l = outBack(w.lift) * w.small;
          nudge(p.id, { scale: s, y: PUPPET.stoolY * (1 - s) + 0.12 * k + 0.65 * l + (w.lift ? sin(time * 5) * 0.03 : abs(sin(time * 6)) * 0.1), fwd: 0.55 * l });
          face(p.id, w.lift ? 'happy' : 'shout');
        }
        const by = lifted ? player(state.lifted) : null;
        if (by && !w.arms) { const f = felt(colorOf(by.id)); w.arms = group(rod(f, 0.085, 1), rod(f, 0.085, 1), ball(f, 0.15), ball(f, 0.15)); root.add(w.arms); w.by = by.id; }
        if (w.arms) {
          if (w.lift <= 0.02 && !lifted) { disposeTree(w.arms); w.arms = null; } else {
            head(w.by, v1); v1.y -= 0.6; head(p.id, v2); v2.y -= 0.42;
            const [r1, r2, h1, h2] = w.arms.children;
            v3.set(v2.z - v1.z, 0, v1.x - v2.x).normalize().multiplyScalar(0.19);
            for (const [r, h, s] of [[r1, h1, 1], [r2, h2, -1]]) { h.position.copy(v2).addScaledVector(v3, s); stretch(r, v1.clone().addScaledVector(v3, s * 1.6), h.position); }
          }
        }
        // --- umbrella, kept to hand until it is needed
        const opening = ev('umbrella', p.id), ot = opening ? (now() - opening.at) / 1000 : 99, bt = time - w.block;
        const show = bt < 2.6 || (p.umbrella && ot > 2.9);
        if (show && !w.brolly) { w.brolly = makeUmbrella(); root.add(w.brolly); }
        if (!show && w.brolly) { disposeTree(w.brolly); w.brolly = null; }
        if (w.brolly) {
          head(p.id, v1);
          const a = angle(p.seat), k = bt < 2.6 ? outBack(prog(bt, 0, 0.3)) * (1 - prog(bt, 2.2, 2.6)) : 0;
          const sx = -sin(a) * 0.62, sz = cos(a) * 0.62;
          w.brolly.position.set(v1.x + sx * (1 - k), v1.y - lerp(1.05, 0.5, k) - (bt > 0.5 && bt < 0.75 ? 0.12 : 0), v1.z + sz * (1 - k));
          w.brolly.rotation.set(0, time * (0.4 + k * 3), 0.35 * (1 - k) * (sx > 0 ? -1 : 1));
          w.brolly.scale.setScalar(lerp(0.62, 1.4, k) * (p.umbrella && ot < 3.5 ? prog(ot, 2.9, 3.5) : 1)); w.brolly.userData.open(0.55 + 0.45 * k);
          if (mine(p.id)) { wear(p.id, 0, v1); w.brolly.position.set(v1.x, v1.y + 0.12 + k * 0.5, v1.z); w.brolly.rotation.set(0.3, 0, 1.25 * (1 - k)); w.brolly.scale.multiplyScalar(0.6); }
          w.brolly.visible = w.fall < 0.3;
        }
      }
      // --- the basement, only built for the person in it
      if (localDown !== false && !cellar) { cellar = makeCellar(); const [x, z] = at(localDown); cellar.position.set(x, CELLAR, z); faceIn(cellar); root.add(cellar); }
      if (localDown === false && cellar) { disposeTree(cellar); cellar = null; }
      if (cellar) { cellar.userData.swing.rotation.set(sin(time * 1.4) * 0.12, 0, sin(time * 1.9) * 0.22); cellar.userData.eyes.scale.y = (time % 3.4) < 0.13 ? 0.08 : 1; cellar.userData.eyes.rotation.y = sin(time * 0.8) * 0.2; }
    }, fx(f) {
      if (f.k === 'umbrella') {
        get(f.p).block = time;
        play(2.4, (g) => { // something heavy arrives and is politely declined
          const a = makeAnvil(); g.add(a);
          let hit = false;
          return (t) => {
            wear(f.p, 0.95, v1); if (mine(f.p)) v1.y += 0.9;
            const k = prog(t, 0.15, 0.55), b = max(0, t - 0.55);
            a.position.set(v1.x + b * v1.x * 0.9, k < 1 ? lerp(6, v1.y, k * k) : v1.y + b * 3.2 - b * b * 6, v1.z + b * v1.z * 0.9);
            a.rotation.z = b * 5; a.scale.setScalar(1 - prog(t, 1.6, 2));
            if (k >= 1 && !hit) { hit = true; shake(0.25); burst(v1, 14, { color: ['#fff3d0', '#ffcd1c'], into: sparks, size: 0.05, speed: 2.4, g: 6 }); }
            face(f.p, 'happy');
          };
        });
      }
      if (f.k === 'regrow') { head(f.p, v1); burst(v1, 18, { color: ['#d9b8ff', '#fff'], size: 0.18, speed: 1.7 }); }
    }, drop() { for (const w of who.values()) clear(w); who.clear(); if (cellar) disposeTree(cellar); cellar = null; } });
  }
  function stretch(r, a, b) {
    r.position.lerpVectors(a, b, 0.5); r.scale.y = a.distanceTo(b);
    r.quaternion.setFromUnitVectors(UP, v3.clone().subVectors(b, a).normalize());
  }

  // ---- flames under a hot seat
  {
    const N = 14;
    let F = null, heat = 0;
    const drop = () => { if (F) disposeTree(F); F = null; heat = 0; };
    lasting.push({ update(dt) {
      const ev = state?.events?.find((e) => e.id === 'hotseat');
      const on = ev || (state?.hot && state.phase === 'turn');
      heat = clamp(heat + (on ? dt * 2.5 : -dt * 2));
      if (!heat) return drop();
      if (!F) {
        const geo = new THREE.ConeGeometry(0.13, 0.6, 9, 4), p = geo.attributes.position, c = [];
        const A = new THREE.Color('#ff3b12'), B = new THREE.Color('#ffd23a'), C = new THREE.Color();
        geo.translate(0, 0.3, 0);
        for (let i = 0; i < p.count; i++) { C.copy(B).lerp(A, p.getY(i) / 0.6).toArray(c, i * 3); }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        F = instanced(root, geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), N);
        F.castShadow = false; F.receiveShadow = false;
      }
      const pid = ev?.p ?? state?.turn, [x, z] = at(seatOf(pid));
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU, r = i % 2 ? 0.62 : 0.4, big = i % 2 ? 2.1 : 1.6;
        dummy.position.set(x + cos(a) * r, 0.95 - (i % 2) * 0.1, z + sin(a) * r);
        dummy.rotation.set(sin(a) * 0.25, 0, -cos(a) * 0.25);
        dummy.scale.set(heat * 1.3, heat * big * (0.9 + sin(time * 13 + i * 2.3) * 0.3), heat * 1.3); put(F, i);
      }
      F.instanceMatrix.needsUpdate = true;
      lampWant = [x * 0.85, 1.3, z * 0.85, 9 * heat * (0.8 + sin(time * 21) * 0.2), '#ff7a2a'];
      if (Math.random() < dt * 5) puffs.add({ x: x + rr(-0.3, 0.3), y: 1.3, z: z + rr(-0.3, 0.3), vy: 1.1, size: 0.13, life: 1.3, puff: true, color: '#6b5a48' });
      nudge(pid, { y: abs(sin(time * 9)) * 0.1 * heat, rz: sin(time * 18) * 0.04 * heat });
      face(pid, 'shout');
    }, drop });
  }

  // ---- lights out: uninvited eyes in the dark
  {
    let E = null;
    const drop = () => { if (E) disposeTree(E); E = null; };
    lasting.push({ update() {
      if (!((state?.lap?.lights ?? 0) > 0)) return drop();
      if (!E) {
        E = new THREE.Group(); root.add(E);
        const R = roomRadius() - 0.6, c = ctx.camera.position, back = Math.atan2(-c.z, -c.x);
        const spots = [[0.3, 3.6, 1.1], [-0.55, 1.5, 1], [-0.2, 4.3, 1.4], [0.72, 1.2, 0.8]]; // angles off dead ahead
        for (const [a, y, s] of spots) {
          const p = new THREE.Group();
          for (const k of [-1, 1]) p.add(ball(mat('#fffbe8', { emissive: '#fffbe8', emissiveIntensity: 0.9 }), 0.11, [k * 0.13, 0, 0]), ball(mat('#0a0806'), 0.05, [k * 0.13, 0, 0.075]));
          p.position.set(cos(back + a) * R, y, sin(back + a) * R); p.scale.setScalar(s); faceIn(p); p.userData.base = p.rotation.y;
          E.add(p);
        }
      }
      E.children.forEach((p, i) => { const b = (time + i * 1.7) % (3 + i); p.scale.y = p.scale.x * (b < 0.12 ? 0.06 : 1); p.visible = (time * 0.13 + i * 0.37) % 1 < 0.7; p.rotation.y = p.userData.base + sin(time * 0.6 + i) * 0.3; });
    }, drop });
  }

  // ---- two buttons: question marks, and a shuffle nobody can follow
  {
    let Q = null, key = '', since = 9;
    const drop = () => { if (Q) disposeTree(Q); Q = null; key = ''; };
    lasting.push({ update(dt) {
      if (state?.buttons !== 2) return drop();
      if (!Q) {
        Q = new THREE.Group(); root.add(Q);
        const t = tex('huh', () => signTexture(160, 160, (q) => { q.fillStyle = '#fff3d0'; q.strokeStyle = '#1c1710'; q.lineWidth = 16; q.font = `130px ${FAT}`; q.textAlign = 'center'; q.strokeText('?', 80, 126); q.fillText('?', 80, 126); }));
        Q.add(sprite(t, 0.42), sprite(t, 0.42));
      }
      const k = `${state.phase === 'turn' ? state.phaseAt : key}`;
      if (k !== key) { key = k; since = (now() - (state.phaseAt ?? now())) / 1000; }
      since += dt;
      const xs = buttonXs(2), spin = 1 - smooth(prog(since, 0, 0.7));
      Q.children.forEach((s, i) => {
        s.position.set(xs[i], 2.45 + sin(time * 3 + i * 2) * 0.06, 0);
        const b = box(i)?.group;
        // Two half circles each: they end where they began, which tells you nothing.
        if (b && spin > 0) { const a = spin * TAU * 1.5; box(i).x = xs[i] * cos(a); nudgeObject(b, 0, 0, sin(a) * xs[i] * 0.9); s.position.x += (cos(a) - 1) * xs[i]; s.position.z = sin(a) * xs[i] * 0.9; }
      });
    }, fx(f) {
      if (f.k === 'lapEnd' && f.what === 'twobuttons') for (const x of buttonXs(2)) burst(v1.set(x, TABLE.y + 0.3, 0), 16, { color: '#fff3d0', size: 0.19, speed: 2 });
      if (f.k !== 'fake') return;
      const x = buttonXs(2)[f.button === 1 ? 1 : 0];
      shake(0.2);
      burst(v1.set(x, 2, 0), 14, { color: '#fff3d0', size: 0.13 });
      play(2.5, (g) => {
        const flag = sign(0.95, 0.55, signTexture(380, 220, (q, w, h) => { q.fillStyle = '#fff6dc'; q.fillRect(0, 0, w, h); q.strokeStyle = '#d81e18'; q.lineWidth = 14; q.strokeRect(10, 10, w - 20, h - 20); q.fillStyle = '#d81e18'; q.font = `92px ${FAT}`; q.textAlign = 'center'; q.fillText('BANG', w / 2, 142); }));
        flag.position.set(0.5, 1, 0);
        const pole = group(rod(mat('#6b3a1a'), 0.022, 1.3, [0, 0.62, 0]), flag);
        pole.position.set(x, 1.85, 0); g.add(pole);
        return (t) => {
          pole.rotation.y = facing(pole.position); pole.rotation.z = sin(t * 9) * 0.12 * Math.exp(-t);
          pole.scale.setScalar(max(0.001, outBack(prog(t, 0, 0.25)) * (1 - prog(t, 2.1, 2.5))));
          if (t < 1.1) { head(f.p, v1); const T = 0.5; for (let i = 0; i < 2; i++) puffs.add({ x, y: 2, z: 0, vx: (v1.x - x) / T + rr(-0.2, 0.2), vz: v1.z / T + rr(-0.2, 0.2), vy: (v1.y - 2) / T + 2 + rr(-0.2, 0.2), g: 8, size: 0.075, life: T + 0.15, color: '#9fe8f5', puff: true }); }
          face(f.p, 'shock');
        };
      });
    }, drop });
  }

  // ---- "everything twice" waiting to happen: the button cannot decide where it is
  {
    let T = null;
    const drop = () => { if (T) disposeTree(T); T = null; };
    lasting.push({ update() {
      if (!state?.twice) return drop();
      if (!T) {
        T = new THREE.Group(); root.add(T);
        const m = new THREE.MeshBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.3, depthWrite: false });
        T.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 12, 0, TAU, 0, PI / 2), m), sprite(timesTwo(), 0.5));
        T.children[0].scale.y = 0.55; T.children[0].material = m;
      }
      T.children[0].position.set(sin(time * 3.1) * 0.24, 1.7, cos(time * 2.3) * 0.08);
      T.children[1].position.set(0, 2.5 + sin(time * 2.5) * 0.05, 0); T.children[1].visible = state.buttons !== 2 && !state.events?.length;
    }, drop });
  }

  // ---- the end of the button, then somebody gets a crown
  {
    let age = -1, crowns = [], given = false, dead = false, D = null, forced = false;
    const drop = () => {
      for (const c of crowns) disposeTree(c.g);
      crowns = []; given = false; forced = false; dead = false; age = -1;
      if (D) { disposeTree(D); D = null; const d = box(0)?.dome; if (d) d.scale.copy(scale0); }
    };
    const scale0 = new THREE.Vector3(1, 1, 1);
    lasting.push({ update(dt) {
      const ph = state?.phase;
      if (ph !== 'dying' && ph !== 'over') { if (age >= 0 || D) drop(); return; }
      if (!D) {
        D = new THREE.Group(); root.add(D);
        const crack = new THREE.MeshBasicMaterial({ color: '#170a06' });
        for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.3; for (let j = 0; j < 3; j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.035 - j * 0.008, 0.02, 0.06), crack); b.position.set(cos(a + j * 0.12) * (0.44 + j * 0.035), TABLE.y + 0.375, sin(a + j * 0.12) * (0.44 + j * 0.035)); b.rotation.y = -a + PI / 2 + (j % 2 ? 0.6 : -0.6); D.add(b); } }
        const d = box(0)?.dome; if (d) scale0.copy(d.scale);
        age = ph === 'over' ? 99 : (now() - state.phaseAt) / 1000;
      }
      age += dt;
      const t = age, b = box(0);
      D.visible = t > 1.6;
      if (t < 1.7) { const s = 0.02 + t * 0.035; if (b) b.x = rr(-s, s); nudgeObject(b?.group, 0, rr(0, s), rr(-s, s), 0, rr(-s, s), rr(-s, s)); shake(0.03 + t * 0.06); if (Math.random() < dt * 40) burst(v1.set(rr(-0.4, 0.4), 1.75, rr(-0.4, 0.4)), 3, { color: ['#fff6c0', '#ffb03a', '#fff'], into: sparks, size: 0.04, speed: 3.5, g: 8, life: 0.7, drag: 0.3 }); }
      if (t >= 1.7 && !dead) {
        dead = true;
        if (t < 3) {
          shake(0.9);
          burst(v1.set(0, 1.9, 0), 46, { color: ['#3a322c', '#5a5048', '#1c1710'], size: 0.42, speed: 2.8, life: 2.2, up: 1 });
          burst(v1, 40, { color: ['#fff6c0', '#ff8a2a', '#d81e18'], into: sparks, size: 0.07, speed: 5, g: 8, life: 1.1, drag: 0.3 });
          for (let i = 0; i < 12; i++) puffs.add({ x: 0, y: 1.9, z: 0, vx: rr(-3, 3), vz: rr(-3, 3), vy: rr(3, 6), g: 9, size: 0.09, life: 1.5, color: '#d81e18' });
          for (const p of state.players) { pile(p.id, v1); if (p.id === state.turn) for (let i = 0; i < 12; i++) change.add({ x: v1.x, y: v1.y + 0.1, z: v1.z, vx: rr(-2, 2), vy: rr(3, 5.5), vz: rr(-2, 2), g: 9, size: 0.12, life: 1.6, spin: 11 }); }
        }
      }
      const d = b?.dome;
      if (d) { // hiss
        const k = smooth(prog(t, 1.7, 4.6)), wob = t > 1.7 && t < 4.8 ? sin(t * 31) * 0.05 * (1 - k) : 0;
        d.scale.set(scale0.x * (1 + k * 0.09 + wob), scale0.y * lerp(1, 0.22, k), scale0.z * (1 + k * 0.09 - wob));
      }
      if (t > 1.7 && Math.random() < dt * (t < 5 ? 9 : 2.2)) puffs.add({ x: rr(-0.25, 0.25), y: 1.75, z: rr(-0.25, 0.25), vx: rr(-0.15, 0.15), vy: rr(0.5, 1), vz: rr(-0.15, 0.15), size: rr(0.12, 0.24), life: 2.2, puff: true, color: any(['#4a423c', '#6b625a', '#2a2420']) });
      if (ph === 'dying') { if (t > 1.7) face(state.turn, 'shout'); if (t < 1.7) for (const p of state.players) face(p.id, 'shock'); }
      // Crown, once the dares have been read out (or when the page asks for it).
      if (ph === 'over') {
        const wins = state.result?.winners ?? [];
        if (!given && wins.length && (forced || now() - state.phaseAt > (ctx.crownDelay ?? 7) * 1000)) {
          given = true;
          for (const id of wins) { const g = makeCrown(); if (mine(id)) g.scale.setScalar(0.55); root.add(g); crowns.push({ g, id, t: 0 }); }
          for (let i = 0; i < (low ? 120 : 300); i++) flakes.add({ x: rr(-3, 3), y: rr(4.2, 6), z: rr(-3, 3), vy: -0.4, vx: rr(-0.4, 0.4), vz: rr(-0.4, 0.4), g: 0.9, drag: 0.9, size: rr(0.07, 0.13), life: rr(5, 8), age: -rr(0, 2.5), color: any(PARTY), spin: rr(2, 6) });
        }
        for (const c of crowns) {
          c.t += dt;
          wear(c.id, 0, v1);
          const hat = mine(c.id) ? 0.35 : HAT[player(c.id)?.char] ?? 0.5;
          c.g.position.set(v1.x, lerp(6.5, v1.y + hat, outBounce(prog(c.t, 0, 1.1))), v1.z); c.g.rotation.set(0, c.t * 0.8, 0.12);
          nudge(c.id, { y: abs(sin(c.t * 5)) * 0.14, rz: sin(c.t * 5) * 0.09 });
          face(c.id, 'happy');
        }
      }
    }, fx(f) { if (f.k === 'crown') forced = true; }, drop });
  }

  // ================================================================ the interface
  const makeEvent = (e) => {
    const g = new THREE.Group();
    root.add(g);
    let h;
    try { h = BUILD[e.id]?.(e, g); } catch (err) { console.error('effect', e.id, err); }
    if (!h) { disposeTree(g); return null; }
    return { e, g, h, out: 0, over: false };
  };
  const kill = (fx) => { fx.h.end?.(); disposeTree(fx.g); };

  return {
    root,
    setState(s) {
      state = s;
      const keep = new Set();
      for (const e of s?.events ?? []) {
        const key = `${e.id}:${e.at}`;
        keep.add(key);
        if (e.blocked) continue;
        const have = live.get(key);
        if (have) have.e = e; else { const fx = makeEvent(e); if (fx) live.set(key, fx); }
      }
      for (const [k, fx] of live) if (!keep.has(k)) fx.over = true;
      if (!s) { for (const fx of live.values()) kill(fx); live.clear(); for (const l of lasting) l.drop(); for (const p of [puffs, flakes, sparks, change]) p.bits.length = 0; }
    },
    fx(f) {
      if (!f) return;
      for (const l of lasting) l.fx?.(f);
      if (f.k === 'squeak') for (const fx of live.values()) fx.h.squeak?.(f.i);
    },
    update(dt, t) {
      dt = min(dt, 0.1);
      time = t ?? time + dt;
      lampWant = null;
      resetNudges();
      for (const l of lasting) { try { l.update(dt); } catch (err) { console.error('effect', err); l.drop(); } }
      for (const [k, fx] of live) {
        if (fx.over) fx.out += dt / (fx.h.out ?? DEFAULT_OUT);
        if (fx.out >= 1) { kill(fx); live.delete(k); continue; }
        try { fx.h.update((now() - fx.e.at) / 1000, dt, fx.out, fx.e); } catch (err) { console.error('effect', fx.e.id, err); kill(fx); live.delete(k); }
      }
      for (const fx of loose) {
        fx.t += dt;
        if (fx.t >= fx.seconds) { disposeTree(fx.group); loose.delete(fx); continue; }
        fx.step(fx.t, dt);
      }
      for (const p of [puffs, flakes, sparks, change]) p.step(dt);
      if (lampWant) { lamp.position.set(lampWant[0], lampWant[1], lampWant[2]); lamp.intensity = lampWant[3]; lamp.color.set(lampWant[4]); } else lamp.intensity = 0;
    },
    /** Nearest thing worth grabbing along a THREE.Raycaster, or null. */
    pick(ray) {
      let best = null;
      for (const fx of live.values()) {
        if (fx.over) continue;
        const h = fx.h.pick?.(ray);
        if (h && (!best || h.distance < best.distance)) best = h;
      }
      return best;
    },
    dispose() {
      for (const fx of live.values()) kill(fx);
      live.clear();
      for (const fx of loose) disposeTree(fx.group);
      loose.clear();
      for (const l of lasting) l.drop();
      resetNudges();
      for (const t of textures.values()) t.dispose();
      textures.clear();
      wm?.dispose();
      disposeTree(root);
      disposeProps();
    },
  };
}
