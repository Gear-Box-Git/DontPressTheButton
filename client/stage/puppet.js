// One felt puppet: body, face, hat and two noodle arms that follow the player's hand.
import * as THREE from 'three';
import { CHAR } from '/shared/characters.js';
import { BUTTON_Y, TABLE } from '/shared/layout.js';
import { ball, paint, merge, ease } from './util.js';

const HEAD_Y = 2.44, HR = [0.43, 0.395, 0.41]; // head middle and radii
const EYE_R = 0.142, EYE = [0.152, 0.115, 0.335];
const SEG = 16, RAD = 10;

// brow: tilt of the inner end (+ is angry). mouth: -1 frown to 1 smile. open: 0..1.
export const FACES = {
  calm: { brow: 0, lift: 0, mouth: 0.15, open: 0 },
  happy: { brow: -0.12, lift: 0.04, mouth: 1, open: 0 },
  smug: { brow: 0.42, lift: -0.01, mouth: 0.95, open: 0 },
  grim: { brow: 0.36, lift: -0.02, mouth: 0, open: 0 },
  worried: { brow: -0.38, lift: 0.05, mouth: -0.75, open: 0 },
  cross: { brow: 0.5, lift: 0, mouth: -0.9, open: 0 },
  gasp: { brow: -0.36, lift: 0.08, mouth: 0, open: 0.55, narrow: true },
  shout: { brow: -0.28, lift: 0.08, mouth: 0, open: 1 },
  horror: { brow: -0.45, lift: 0.1, mouth: 0, open: 1.15 },
  joy: { brow: -0.2, lift: 0.08, mouth: 1, open: 0.9 },
};
const REST = { mina: 'smug', otto: 'grim', gus: 'happy', fern: 'calm', pip: 'worried', edna: 'calm' };

let shared;
/** Geometry and materials used by every puppet. */
export function sharedParts(felt, quality) {
  if (shared?.quality === quality) return shared;
  const nap = quality === 'low' ? {} : { bumpMap: felt, bumpScale: 0.7 };
  const feltMat = quality === 'low'
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
    : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 0.55, sheenRoughness: 0.45, sheenColor: new THREE.Color('#fff0dc'), ...nap });
  const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 });
  const eyeLit = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: quality === 'low' ? 0 : 0.6, clearcoatRoughness: 0.1 });
  const eyeDark = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // Eyeball looking along +z: white, pupil and a glint, all one mesh.
  const cap = (r, a, c, off = 0, x = 0, y = 0) => paint(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, a).rotateX(Math.PI / 2).translate(0, 0, off).rotateX(-y).rotateY(x), c);
  const eye = merge([paint(new THREE.SphereGeometry(EYE_R, 24, 18), '#fffaf0'), cap(EYE_R * 1.012, 0.43, '#0d0806'), cap(EYE_R * 1.02, 0.13, '#ffffff', 0.001, 0.2, 0.22), cap(EYE_R * 1.018, 0.07, '#cdbfb0', 0.001, -0.18, -0.16)]);
  const lid = new THREE.SphereGeometry(EYE_R * 1.045, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const brow = new THREE.CapsuleGeometry(0.0195, 0.125, 4, 10).rotateZ(Math.PI / 2);
  const mouthIn = paint(new THREE.SphereGeometry(1, 24, 14).scale(1, 1, 0.42), '#3b0d10');
  const tongue = ball(0.52, 0.26, 0.2, 0, -0.56, 0.3, '#ff6f73', 16, 10);
  shared = { quality, feltMat, gloss, eyeLit, eyeDark, eye, lid, brow, mouth: merge([mouthIn, tongue]), black: new THREE.MeshStandardMaterial({ color: '#17110d', roughness: 0.35 }) };
  return shared;
}

function handGeometry(color) {
  // Fingers point along +z, palm faces -y.
  const parts = [ball(0.112, 0.078, 0.118, 0, 0, 0, color, 18, 12)];
  const finger = (x, len, tilt, r = 0.04) => paint(new THREE.CapsuleGeometry(r, len, 5, 10).rotateX(Math.PI / 2).translate(0, 0, len / 2).rotateY(tilt).translate(x, -0.004, 0.07), color);
  parts.push(finger(-0.066, 0.075, -0.2), finger(0, 0.095, 0), finger(0.066, 0.075, 0.2));
  parts.push(paint(new THREE.CapsuleGeometry(0.037, 0.07, 5, 10).rotateZ(Math.PI / 2).rotateY(-0.5).translate(0.125, -0.005, 0.02), color));
  return merge(parts);
}

function hat(kind, color) {
  const felt = [], shiny = [], extra = {};
  if (kind === 'bear') {
    const dark = '#e01873';
    for (const s of [-1, 1]) felt.push(ball(0.165, 0.165, 0.1, s * 0.335, 0.33, -0.02, color), ball(0.115, 0.115, 0.05, s * 0.34, 0.335, 0.055, dark, 16, 10));
  } else if (kind === 'party') {
    felt.push(paint(new THREE.ConeGeometry(0.21, 0.48, 28, 1, true).translate(0, 0.56, -0.02), '#ffd21f'), ball(0.06, 0.06, 0.06, 0, 0.82, -0.02, '#fff6e4', 14, 10));
  } else if (kind === 'sailor') {
    felt.push(paint(new THREE.CylinderGeometry(0.3, 0.255, 0.2, 32).translate(0, 0.44, -0.02), '#fffcf2'), paint(new THREE.SphereGeometry(0.3, 28, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.16, 1).translate(0, 0.54, -0.02), '#fffcf2'),
      paint(new THREE.CylinderGeometry(0.33, 0.36, 0.055, 32).translate(0, 0.325, -0.02), '#ffd433'));
  } else if (kind === 'twigs') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.5, z = (i % 2) * 0.05 - 0.04;
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a * 0.03, 0.36, z), new THREE.Vector3(a * 0.05, 0.36 + 0.17, z), new THREE.Vector3(a * 0.19, 0.4 + 0.16 * Math.cos(a * 0.8), z + 0.02));
      felt.push(paint(new THREE.TubeGeometry(c, 8, 0.024, 7), '#8a2f12'), ball(0.024, 0.024, 0.024, ...c.v2.toArray(), '#8a2f12', 8, 6));
    }
  } else if (kind === 'glasses') {
    for (const s of [-1, 1]) shiny.push(paint(new THREE.TorusGeometry(0.158, 0.02, 10, 32).translate(s * 0.165, EYE[1], EYE[2] + 0.115), '#17110d'));
    shiny.push(paint(new THREE.CapsuleGeometry(0.016, 0.03, 4, 8).rotateZ(Math.PI / 2).translate(0, EYE[1] + 0.03, EYE[2] + 0.125), '#17110d'));
    for (const s of [-1, 1]) shiny.push(paint(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6).rotateX(Math.PI / 2).translate(s * 0.325, EYE[1] + 0.02, EYE[2] - 0.09), '#17110d'));
  } else if (kind === 'propeller') {
    const cols = ['#e3342f', '#ffc928', '#2f8be0', '#fff3da'];
    for (let i = 0; i < 4; i++) felt.push(paint(new THREE.SphereGeometry(0.335, 10, 8, (i * Math.PI) / 2, Math.PI / 2, 0, Math.PI / 2).scale(1, 0.8, 1).translate(0, 0.215, -0.03), cols[i]));
    felt.push(paint(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8).translate(0, 0.52, -0.03), '#17110d'));
    extra.spin = merge([-1, 1].map((s) => paint(new THREE.SphereGeometry(0.13, 12, 8).scale(1, 0.12, 0.38).rotateX(s * 0.35).translate(s * 0.13, 0, 0), '#e3342f')).concat(ball(0.03, 0.03, 0.03, 0, 0, 0, '#ffc928', 10, 8)));
  }
  // Hats are smooth cloth: no nap, which stretches badly over cones and cylinders.
  if (kind !== 'bear') for (const g of felt) g.attributes.uv.array.fill(0);
  return { felt, shiny, ...extra };
}

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Puppet {
  constructor({ id, char, name }, parts) {
    this.id = id; this.char = char; this.name = name; this.parts = parts;
    const color = CHAR[char]?.color ?? '#5fe0b4';
    this.color = color;
    this.root = new THREE.Group();
    this.offset = { pos: V(), rot: new THREE.Euler(), scale: 1, visible: true };
    this.expression = null; // set by effects
    this.auto = 'calm'; this.flash = null; // from the stage: mood and a short reaction
    this.pose = { h: null, g: null, p: 'rest', v: 0 };
    this.seatAngle = 0; this.targetAngle = 0; this.hop = 0;
    this.mouthOpen = 0; this.talk = 0; this.fear = 0;
    this.blinkAt = 1 + Math.random() * 4; this.blink = 0; this.seed = Math.random() * 50;
    this.face = { brow: 0, lift: 0, mouth: 0, open: 0 };
    this.slapT = 0; this.slapAt = V();
    this.first = false;

    const add = (geo, mat, parent = this.root, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast; m.receiveShadow = mat === parts.feltMat;
      parent.add(m);
      return m;
    };
    // Body: an egg on two dangling legs.
    const egg = new THREE.LatheGeometry(Array.from({ length: 21 }, (_, i) => {
      const t = i / 20, y = 0.93 + t * 1.2, a = Math.acos(1 - 2 * t), w = Math.sin(a) * (0.415 - t * 0.12);
      return new THREE.Vector2(Math.max(0, w), y);
    }), 28);
    const leg = (s) => {
      const c = new THREE.CubicBezierCurve3(new THREE.Vector3(s * 0.17, 1.05, 0.16), new THREE.Vector3(s * 0.21, 1.08, 0.52), new THREE.Vector3(s * 0.22, 0.98, 0.6), new THREE.Vector3(s * 0.22, 0.42, 0.56));
      return [paint(new THREE.TubeGeometry(c, 14, 0.095, 12), color), ball(0.0955, 0.0955, 0.0955, s * 0.17, 1.05, 0.16, color, 14, 10), ball(0.12, 0.085, 0.18, s * 0.22, 0.36, 0.63, '#1d120b', 16, 10)];
    };
    this.body = add(merge([paint(egg, color), ...leg(-1), ...leg(1)]), parts.feltMat);

    this.head = new THREE.Group();
    this.head.position.y = HEAD_Y;
    this.root.add(this.head);
    const h = hat(CHAR[char]?.hat, color);
    add(merge([ball(...HR, 0, 0, 0, color, 36, 24), ...h.felt]), parts.feltMat, this.head);
    if (h.shiny.length) this.glasses = add(merge(h.shiny), parts.gloss, this.head);
    if (h.spin) { this.prop = add(h.spin, parts.gloss, this.head); this.prop.position.set(0, 0.59, -0.03); }

    this.eyes = [-1, 1].map((s) => { const e = add(parts.eye, parts.eyeLit, this.head, false); e.position.set(s * EYE[0], EYE[1], EYE[2]); return e; });
    const lidMat = parts.feltMat.clone();
    lidMat.vertexColors = false; lidMat.color.set(color).multiplyScalar(0.92);
    this.lidMat = lidMat;
    this.lids = [-1, 1].map((s) => { const e = add(parts.lid, lidMat, this.head, false); e.position.set(s * EYE[0], EYE[1], EYE[2]); e.visible = false; return e; });
    this.brows = [-1, 1].map(() => add(parts.brow, parts.black, this.head, false));
    this.mouth = add(parts.mouth, parts.gloss, this.head, false);
    this.mouth.visible = false;
    this.lip = add(new THREE.BufferGeometry(), parts.black, this.head, false);
    this.lipShape = null;

    // Arms: one mesh whose vertices are rewritten each frame.
    this.armGeo = new THREE.BufferGeometry();
    const count = 2 * (SEG + 1) * (RAD + 1);
    this.armPos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.armNor = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(count * 2), idx = [];
    for (let a = 0; a < 2; a++) for (let i = 0; i <= SEG; i++) for (let j = 0; j <= RAD; j++) {
      const k = a * (SEG + 1) * (RAD + 1) + i * (RAD + 1) + j;
      uv[k * 2] = j / RAD * 0.5; uv[k * 2 + 1] = i / SEG * 1.2;
      if (i < SEG && j < RAD) idx.push(k, k + 1, k + RAD + 1, k + 1, k + RAD + 2, k + RAD + 1);
    }
    this.armGeo.setAttribute('position', this.armPos);
    this.armGeo.setAttribute('normal', this.armNor);
    this.armGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.armGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    paint(this.armGeo, color);
    this.armGeo.setIndex(idx);
    this.arms = add(this.armGeo, parts.feltMat);
    this.arms.frustumCulled = false;
    const hg = handGeometry(color);
    // [0] is the player's right hand, which is the live one. The other is mirrored.
    this.hands = [add(hg, parts.feltMat), add(hg.clone().scale(-1, 1, 1), parts.feltMat)];
    const ix = this.hands[1].geometry.index;
    for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); }
    this.handPos = [V(), V()]; // in root space, smoothed
    this.handReady = false;
    this.gaze = new THREE.Vector3(0, BUTTON_Y, 0);
    this.tmp = Array.from({ length: 12 }, V);
    this.mat = new THREE.Matrix4(); this.basis = new THREE.Matrix4(); this.q = new THREE.Quaternion();
  }

  handWorld(v) { return this.root.localToWorld(v.copy(this.handPos[0])); }
  headWorld(v) { return this.head.localToWorld(v.set(0, 0, 0)); }
  slap(at) { this.slapT = 0.6; this.slapAt.copy(at); }
  react(face, seconds) { this.flash = { face, t: seconds }; }
  setFirstPerson(on) {
    if (this.first === on) return;
    this.first = on; this.handReady = false;
    this.body.visible = this.head.visible = !on;
  }
  setDark(on) { for (const e of this.eyes) e.material = on ? this.parts.eyeDark : this.parts.eyeLit; }

  /** world: { angle, radius, lamps(0..1), time } */
  update(dt, w) {
    const t = w.time + this.seed, o = this.offset;
    // Seat, with a little hop when it changes.
    let d = this.targetAngle - this.seatAngle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) > 0.002) this.seatAngle += Math.sign(d) * Math.min(Math.abs(d), dt * (0.5 + Math.abs(d) * 2.4)); else this.seatAngle = this.targetAngle;
    const hop = Math.min(1, Math.abs(d) * 3) * Math.abs(Math.sin(t * 9)) * 0.28;
    const a = this.seatAngle, r = w.radius + Math.min(1, Math.abs(d) * 3) * 0.12;
    this.root.position.set(Math.cos(a) * r + o.pos.x, hop + o.pos.y, Math.sin(a) * r + o.pos.z);
    this.root.rotation.set(o.rot.x, -a - Math.PI / 2 + o.rot.y, o.rot.z, 'YXZ');
    this.root.scale.setScalar(Math.max(0.001, o.scale));
    this.root.visible = o.visible && !this.missing;
    if (!this.root.visible) return;
    this.root.updateMatrixWorld();
    this.mat.copy(this.root.matrixWorld).invert();

    if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
    const free = o.pos.lengthSq() > 0.25 || Math.abs(o.rot.x) + Math.abs(o.rot.z) > 0.3;
    this.updateHead(dt, t, w);
    this.updateArms(dt, t, w, free);
    if (this.prop) this.prop.rotation.y += dt * (1 + this.fear * 26 + (this.flash ? 14 : 0));
  }

  updateHead(dt, t, w) {
    const f = FACES[this.expression] ?? FACES[this.flash?.face] ?? FACES[this.auto] ?? FACES.calm, F = this.face, k = ease(12, dt);
    this.talk = Math.max(0, this.talk - dt);
    const voice = Math.max(this.pose.v || 0, this.talk > 0 ? 0.35 + 0.5 * Math.abs(Math.sin(t * 13) * Math.sin(t * 7.3)) : 0);
    const open = Math.max(f.open, voice > 0.06 ? 0.25 + voice * 0.75 : 0);
    F.brow += (f.brow - F.brow) * k; F.lift += (f.lift - F.lift) * k; F.mouth += (f.mouth - F.mouth) * k; F.open += (open - F.open) * ease(20, dt);
    const [T0, T1] = this.tmp;
    // Head turns part of the way to what is being looked at, the eyes do the rest.
    const want = this.pose.g ? T0.fromArray(this.pose.g) : T0.set(0, BUTTON_Y, 0);
    this.gaze.lerp(want, ease(14, dt));
    const loc = T1.copy(this.gaze).applyMatrix4(this.mat).sub(this.head.position);
    const yaw = Math.atan2(loc.x, Math.max(0.05, loc.z)), pitch = Math.atan2(loc.y, Math.hypot(loc.x, loc.z));
    const c = THREE.MathUtils.clamp, hk = ease(7, dt), H = this.head;
    H.rotation.order = 'YXZ';
    H.rotation.y += (c(yaw * 0.6, -0.9, 0.9) - H.rotation.y) * hk;
    H.rotation.x += (c(-pitch * 0.4, -0.4, 0.42) - H.rotation.x) * hk;
    H.rotation.z += (Math.sin(t * 0.6) * 0.04 - H.rotation.z) * hk;
    H.scale.setScalar(this.headScale ?? 1);
    H.position.y = HEAD_Y + ((this.headScale ?? 1) - 1) * 0.33 + Math.sin(t * 1.7) * 0.008 + (voice > 0.06 ? Math.abs(Math.sin(t * 9)) * 0.025 : 0);
    this.body.scale.set(1 + Math.sin(t * 1.7) * 0.006, 1, 1 + Math.sin(t * 1.7) * 0.006);
    if (this.first) return;
    const ey = c(yaw - H.rotation.y, -0.62, 0.62), ep = c(-pitch - H.rotation.x, -0.5, 0.55);
    for (const e of this.eyes) { e.rotation.set(ep, ey, 0, 'YXZ'); }
    // Blink
    this.blinkAt -= dt;
    if (this.blinkAt < 0) { this.blinkAt = 1.5 + Math.random() * 4; this.blink = 0.16; }
    this.blink = Math.max(0, this.blink - dt);
    const shut = this.blink > 0 && !w.dark;
    for (const l of this.lids) { l.visible = shut; if (shut) l.rotation.x = 0.5 + Math.sin((this.blink / 0.16) * Math.PI) * 1.1; }
    if (w.dark) for (const e of this.eyes) e.scale.y = this.blink > 0 ? 0.08 : 1; else for (const e of this.eyes) e.scale.y = 1;
    this.brows.forEach((b, i) => {
      const s = i ? 1 : -1;
      b.position.set(s * (EYE[0] + 0.015), EYE[1] + 0.185 + F.lift - Math.max(0, F.brow) * 0.045, EYE[2] + 0.075);
      b.rotation.set(0, s * 0.25, s * F.brow);
    });
    // Mouth: an open oval, or a bent line stuck to the face.
    const isOpen = F.open > 0.14;
    this.mouth.visible = isOpen; this.lip.visible = !isOpen;
    const my = -0.155;
    const zAt = (x, y) => HR[2] * Math.sqrt(Math.max(0.05, 1 - (x / HR[0]) ** 2 - (y / HR[1]) ** 2));
    if (isOpen) {
      const wide = f.narrow && voice < 0.1 ? 0.075 : 0.085 + F.open * 0.06, tall = 0.03 + F.open * 0.1;
      this.mouth.scale.set(wide, tall, 0.09);
      this.mouth.position.set(0, my - 0.01, zAt(0, my) - 0.012);
      this.mouth.rotation.x = 0.4;
    } else {
      const m = Math.round(F.mouth * 12) / 12;
      if (m !== this.lipShape) {
        this.lipShape = m;
        const half = 0.075 + Math.abs(m) * 0.035, pts = [];
        for (let i = 0; i <= 8; i++) { const x = (i / 4 - 1) * half, y = my + m * 0.055 * ((x / half) ** 2 - 0.5); pts.push(new THREE.Vector3(x, y, zAt(x, y) + 0.006)); }
        this.lip.geometry.dispose();
        const cap = (p) => new THREE.SphereGeometry(0.0145, 8, 6).translate(p.x, p.y, p.z);
        this.lip.geometry = merge([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0145, 7), cap(pts[0]), cap(pts[8])]);
      }
    }
  }

  updateArms(dt, t, w, free) {
    const [, , T, S, E, N, B, P, D, X] = this.tmp;
    const p = this.pose.p, first = this.first, first2 = first ? 1 : 0;
    if (this.slapT > 0) this.slapT -= dt;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1; // side in root space: the puppet's right is -x
      const live = i === 0;
      let flat = 0; // 1 = hand lies level, palm down
      if (free && this.slapT <= 0 && first && live && this.pose.h) T.fromArray(this.pose.h).applyMatrix4(this.mat); // floating, but still catching
      else if (free && this.slapT <= 0) {
        T.set(s * (0.75 + Math.sin(t * 2.1 + i * 2) * 0.12), 2.1 + Math.sin(t * 2.7 + i) * 0.35, 0.35 + Math.cos(t * 1.9 + i) * 0.2);
      } else if (p === 'cover' && !first) T.set(s * 0.13, 2.27 + Math.sin(t * 7) * 0.006, 0.5);
      else if (p === 'cover') T.set(s * 0.33, 1.98, 0.75);
      else if (p === 'up' && !first) T.set(s * (0.6 + Math.sin(t * 9 + i) * 0.03), 2.62 + Math.sin(t * 11 + i * 2) * 0.05, 0.22);
      else if (p === 'up') T.set(s * 0.62, 2.5 + Math.sin(t * 11 + i * 2) * 0.04, 0.95);
      else if (p === 'wave' && live) T.set(s * (0.62 + Math.sin(t * 10) * 0.16), first ? 2.45 : 2.68, first ? 0.95 : 0.25);
      else if (live && this.pose.h) {
        T.fromArray(this.pose.h);
        // Never sink into the table or the button.
        const r = Math.hypot(T.x, T.z);
        if (r < TABLE.radius + 0.1) T.y = Math.max(T.y, TABLE.y + 0.085);
        flat = 1;
        if (r < 0.62 && T.y > 1.6) {
          const shake = 0.0025 + this.fear * 0.013;
          T.x += Math.sin(t * 47) * shake; T.z += Math.cos(t * 41) * shake; T.y += Math.sin(t * 53) * shake * 0.6;
        }
        T.applyMatrix4(this.mat);
      } else { // resting on the table edge
        T.set(s * (first ? 0.78 : 0.4), TABLE.y + 0.085, first ? 1.12 : 0.86 + Math.sin(t * 0.8 + i) * 0.02);
        flat = 1;
      }
      if (live && this.slapT > 0) {
        const u = 1 - this.slapT / 0.6;
        P.copy(this.slapAt).applyMatrix4(this.mat);
        P.y += u < 0.18 ? 0.3 * (1 - u / 0.18) : u < 0.55 ? -0.07 : (u - 0.55) * 0.5;
        T.copy(P); flat = 1;
      }
      const hp = this.handPos[i];
      if (!this.handReady) hp.copy(T); else hp.lerp(T, live && first ? 1 - Math.exp(-dt * 28) : ease(this.slapT > 0 ? 40 : 15, dt));
      if (this.slapT > 0 && live) hp.y = T.y;

      // Shoulder. In first person the arm enters from the bottom corner of the picture.
      if (first) S.set(s * 0.72, free ? 1.3 : 1.62, free ? -0.75 : i ? 0.18 : 0); else S.set(s * 0.2, 1.87, 0.05);
      D.subVectors(hp, S);
      const len = D.length();
      const slack = Math.sqrt(Math.max(0.02, 1.25 * 1.25 - len * len)) * 0.42;
      N.set(s * 0.55, -0.85, p === 'cover' ? 0.25 : -0.1).normalize();
      if (p === 'up' || p === 'wave' || free) N.set(s * 0.9, -0.45, 0).normalize();
      const bend = first ? (live ? -0.2 : 0.05) : slack;
      E.copy(S).addScaledVector(D, 0.3).addScaledVector(first ? UP : N, first ? -bend : bend);
      B.copy(S).addScaledVector(D, 0.72).addScaledVector(first ? UP : N, first ? -bend * 1.5 : bend * 0.9);
      this.tube(i, S, E, B, hp, first ? 0.155 : 0.09, first ? 0.105 : 0.07);

      // Hand: fingers carry on where the forearm was going, flattened over surfaces.
      const m = this.hands[i];
      m.position.copy(hp);
      D.subVectors(hp, B).normalize();
      if (p === 'cover' && !free) D.set(-s * 0.75, 0.62, 0.1).normalize();
      else if ((p === 'up' || p === 'wave' || free) && this.slapT <= 0) D.set(s * 0.12, 1, 0.12).normalize();
      else if (flat) { D.y *= 0.15; if (!live) D.set(-s * 0.12, -0.05, 1); D.normalize(); }
      if (p === 'cover' && !free) N.set(0, 0.1, 1); else if (p === 'up' || p === 'wave' || free) N.set(0, 0, -1); else N.set(0, 1, 0);
      X.crossVectors(N, D).normalize(); N.crossVectors(D, X);
      this.basis.makeBasis(X, N, D);
      m.quaternion.setFromRotationMatrix(this.basis);
      m.scale.setScalar(first2 ? 1.18 : 1.12);
    }
    this.handReady = true;
    this.armPos.needsUpdate = this.armNor.needsUpdate = true;
  }

  tube(arm, a, b, c, d, r0, r1) {
    const P = this.armPos.array, Nn = this.armNor.array;
    let k = arm * (SEG + 1) * (RAD + 1) * 3;
    let ux = 0, uy = 0, uz = 0;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG, m = 1 - t;
      const w0 = m * m * m, w1 = 3 * m * m * t, w2 = 3 * m * t * t, w3 = t * t * t;
      const x = a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, y = a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3, z = a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3;
      const v0 = m * m, v1 = 2 * m * t, v2 = t * t;
      let tx = (b.x - a.x) * v0 + (c.x - b.x) * v1 + (d.x - c.x) * v2, ty = (b.y - a.y) * v0 + (c.y - b.y) * v1 + (d.y - c.y) * v2, tz = (b.z - a.z) * v0 + (c.z - b.z) * v1 + (d.z - c.z) * v2;
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      if (i === 0) { if (Math.abs(ty) < 0.9) { ux = -tz; uy = 0; uz = tx; } else { ux = 1; uy = 0; uz = 0; } }
      const dt = ux * tx + uy * ty + uz * tz; // carry the frame along so it never twists
      ux -= dt * tx; uy -= dt * ty; uz -= dt * tz;
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const r = (r0 + (r1 - r0) * t) * (i ? 1 : 0.02); // the first ring closes the shoulder
      for (let j = 0; j <= RAD; j++) {
        const q = (j / RAD) * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q);
        const nx = ux * cs + vx * sn, ny = uy * cs + vy * sn, nz = uz * cs + vz * sn;
        P[k] = x + nx * r; P[k + 1] = y + ny * r; P[k + 2] = z + nz * r;
        Nn[k] = nx; Nn[k + 1] = ny; Nn[k + 2] = nz;
        k += 3;
      }
    }
  }

  restFace() { return REST[this.char] ?? 'calm'; }
  dispose() {
    this.root.removeFromParent();
    const keep = new Set([this.parts.eye, this.parts.lid, this.parts.brow, this.parts.mouth]);
    this.root.traverse((m) => { if (m.geometry && !keep.has(m.geometry)) m.geometry.dispose(); });
    this.lidMat.dispose();
  }
}
