// Models used by the events. Everything is built from code, no files to load.
// Geometry and materials made through `once` are shared and survive until disposeProps().
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map();
function once(key, make) {
  if (!cache.has(key)) {
    const v = make();
    v.userData.shared = true;
    cache.set(key, v);
  }
  return cache.get(key);
}
export function disposeProps() { for (const v of cache.values()) v.dispose(); cache.clear(); }

/** Free whatever an effect made for itself, leaving shared things alone. */
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    for (const m of [o.material].flat()) {
      if (!m || m.userData.shared) continue;
      if (m.map && !m.map.userData?.shared) m.map.dispose();
      m.dispose();
    }
  });
  root.removeFromParent();
}

// ---- materials
export const mat = (color, o = {}) => once(`m${color}${JSON.stringify(o)}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }));
export const felt = (color) => once(`felt${color}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.5) }));
export const gold = () => once('gold', () => new THREE.MeshStandardMaterial({ color: '#ffa62e', metalness: 0.75, roughness: 0.28, emissive: '#8a3b00', emissiveIntensity: 0.25 }));
export const chrome = () => once('chrome', () => new THREE.MeshStandardMaterial({ color: '#e8e2d4', metalness: 1, roughness: 0.18 }));
const vcol = (o = {}) => once(`v${JSON.stringify(o)}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, ...o }));

// ---- geometry helpers
const sphere = (w = 20, h = 14) => once(`s${w},${h}`, () => new THREE.SphereGeometry(1, w, h));
const cyl = (n = 20) => once(`c${n}`, () => new THREE.CylinderGeometry(1, 1, 1, n));
const cone = (n = 20) => once(`k${n}`, () => new THREE.ConeGeometry(1, 1, n));
const box = () => once('b', () => new THREE.BoxGeometry(1, 1, 1));

export function mesh(geo, material, { p = [0, 0, 0], s = 1, r = [0, 0, 0], cast = true } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...p);
  if (Array.isArray(s)) m.scale.set(...s); else m.scale.setScalar(s);
  m.rotation.set(...r);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}
export const ball = (material, s, p, r) => mesh(sphere(), material, { s, p, r });
export const rod = (material, radius, len, p, r) => mesh(cyl(), material, { s: [radius, len, radius], p, r });
export const spike = (material, radius, len, p, r) => mesh(cone(), material, { s: [radius, len, radius], p, r });
export const block = (material, s, p, r) => mesh(box(), material, { s, p, r });
export function group(...kids) { const g = new THREE.Group(); g.add(...kids); return g; }

/** A blob of one colour ready for merging into an instanced shape. */
function part(color, s, p, { r = [0, 0, 0], geo, w = 14, h = 10 } = {}) {
  const g = geo ?? new THREE.SphereGeometry(1, w, h);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// ---- duck: about 0.62 tall, sits on y = 0 and looks along +z
export function duckGeometry(pink = false, detail = 1) {
  return once(`duck${pink}${detail}`, () => {
    const c = pink ? '#ff3d8c' : '#ffc21f', w = Math.round(16 * detail), h = Math.round(12 * detail), o = { w, h };
    return mergeGeometries([
      part(c, [0.205, 0.18, 0.27], [0, 0.18, 0], o),
      part(c, [0.085, 0.09, 0.1], [0, 0.27, -0.25], { ...o, r: [0.6, 0, 0] }),
      part(c, [0.16, 0.155, 0.16], [0, 0.45, 0.12], o),
      part(c, [0.07, 0.1, 0.16], [0.18, 0.2, -0.02], { ...o, r: [0.25, 0, 0.15] }),
      part(c, [0.07, 0.1, 0.16], [-0.18, 0.2, -0.02], { ...o, r: [0.25, 0, -0.15] }),
      part('#ff7a2a', [0.075, 0.032, 0.075], [0, 0.42, 0.285], { w: 10, h: 6 }),
      part('#15100c', 0.022, [0.066, 0.495, 0.255], { w: 8, h: 6 }),
      part('#15100c', 0.022, [-0.066, 0.495, 0.255], { w: 8, h: 6 }),
    ]);
  });
}
export const duckMaterial = () => vcol();

// ---- coin: lies flat on y = 0, radius 1 so callers pick the size
export const coinGeometry = () => once('coin', () => {
  const pts = [[0, -0.09], [0.93, -0.09], [1, -0.05], [1, 0.05], [0.93, 0.09], [0.82, 0.09], [0.78, 0.055], [0.42, 0.055], [0.39, 0.085], [0.33, 0.085], [0.3, 0.055], [0, 0.055]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28).toNonIndexed();
});
export function coin(r = 0.13) {
  const g = coinGeometry();
  if (!g.userData.smooth) { g.computeVertexNormals(); g.userData.smooth = true; }
  return mesh(g, gold(), { s: r });
}

// ---- goose. Feet on y = 0, looks along +z. `poseNeck` bends the neck each frame.
const WHITE = '#fbf6ea', LEG = '#ff7b33';
export function makeGoose() {
  const w = felt(WHITE), leg = mat(LEG, { roughness: 0.55 }), ink = mat('#1a1512', { roughness: 0.35 });
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  g.add(body);
  body.add(
    ball(w, [0.34, 0.35, 0.52], [0, 0.78, 0], [0.12, 0, 0]),
    ball(w, [0.13, 0.12, 0.2], [0, 0.98, -0.5], [0.7, 0, 0]),
  );
  const wings = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.28, 0.92, 0.12);
    pivot.add(ball(w, [0.09, 0.22, 0.4], [s * 0.05, -0.1, -0.22], [0.25, 0, s * 0.1]));
    body.add(pivot);
    return pivot;
  });
  const legs = [1, -1].map((s) => {
    const l = new THREE.Group();
    l.position.set(s * 0.15, 0.5, 0.02);
    l.add(rod(leg, 0.042, 0.46, [0, -0.24, 0]), ball(leg, [0.12, 0.028, 0.17], [0, -0.475, 0.07]));
    g.add(l);
    return l;
  });
  // Neck: a tube that is rewritten every frame, following a bezier.
  const RINGS = 14, SIDES = 14;
  const neckGeo = new THREE.CylinderGeometry(1, 1, 1, SIDES, RINGS, true);
  const neck = new THREE.Mesh(neckGeo, w);
  neck.castShadow = true; neck.frustumCulled = false;
  body.add(neck);
  head.add(ball(w, [0.155, 0.16, 0.18], [0, 0, 0]));
  const beak = new THREE.Group();
  beak.position.set(0, -0.03, 0.15);
  const upper = ball(mat('#ff9a78'), [0.066, 0.04, 0.13], [0, 0.018, 0.07]);
  const lower = ball(mat('#f2785a'), [0.055, 0.028, 0.11], [0, -0.022, 0.06]);
  beak.add(upper, lower);
  head.add(beak);
  for (const s of [1, -1]) {
    head.add(ball(ink, 0.03, [s * 0.1, 0.055, 0.12]));
    head.add(ball(mat('#ffffff', { emissive: '#fff', emissiveIntensity: 0.6 }), 0.009, [s * 0.112, 0.07, 0.146]));
    head.add(block(ink, [0.115, 0.024, 0.026], [s * 0.085, 0.135, 0.135], [0, s * 0.35, s * 0.55]));
  }
  const coins = [0, 1, 2].map((i) => {
    const c = coin(0.17);
    c.position.set((i - 1) * 0.012, i * -0.03, 0.3 + i * 0.055);
    c.rotation.set(1.25 - i * 0.12, 0, 0.2 + i * 0.7);
    c.visible = false;
    beak.add(c);
    return c;
  });
  body.add(head);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  const curve = new THREE.CubicBezierCurve3(a, b, c, d), q = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), bi = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  /** Put the head at (x, y, z) in body space. */
  function poseNeck(x, y, z) {
    a.set(0, 0.9, 0.34); d.set(x, y - 0.09, z - 0.05);
    b.set(x * 0.1, 0.9 + (y - 0.9) * 0.45, 0.62); c.set(x * 0.9, y - 0.45 * Math.min(1, Math.abs(y - 0.9) + 0.25), z - 0.22);
    const pos = neckGeo.attributes.position;
    let v = 0;
    for (let r = 0; r <= RINGS; r++) {
      const f = 1 - r / RINGS; // cylinder rings run top to bottom
      curve.getPoint(f, q); curve.getTangent(f, t);
      bi.crossVectors(t, X).normalize(); n.crossVectors(bi, t);
      const R = 0.2 - 0.09 * Math.min(1, f * 1.7) + 0.012 * f;
      for (let s = 0; s <= SIDES; s++) {
        const k = (s / SIDES) * Math.PI * 2, cs = Math.cos(k) * R, sn = Math.sin(k) * R;
        pos.setXYZ(v++, q.x + n.x * cs + bi.x * sn, q.y + n.y * cs + bi.y * sn, q.z + n.z * cs + bi.z * sn);
      }
    }
    pos.needsUpdate = true;
    neckGeo.computeVertexNormals();
    head.position.set(x, y, z);
  }
  poseNeck(0, 1.72, 0.5);
  return { group: g, body, head, beak, lower, coins, legs, wings, poseNeck };
}

// ---- cake
export function makeCake() {
  const sponge = mat('#f6c98a', { roughness: 0.9 }), pink = mat('#ff8fc0', { roughness: 0.45 }), cream = mat('#fff3df', { roughness: 0.5 }), red = mat('#d81e18', { roughness: 0.25 });
  const g = group(
    rod(cream, 0.43, 0.03, [0, 0.015, 0]),
    rod(sponge, 0.34, 0.2, [0, 0.13, 0]), rod(cream, 0.35, 0.05, [0, 0.23, 0]), rod(sponge, 0.34, 0.14, [0, 0.32, 0]), rod(pink, 0.355, 0.08, [0, 0.42, 0]),
  );
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    g.add(ball(pink, [0.055, 0.06 + (i % 3) * 0.03, 0.04], [x * 0.335, 0.37 - (i % 3) * 0.02, z * 0.335]));
    if (i % 3 === 0) g.add(ball(cream, [0.07, 0.06, 0.07], [x * 0.24, 0.48, z * 0.24]), ball(red, 0.045, [x * 0.24, 0.56, z * 0.24]));
  }
  const flame = ball(mat('#ffd35a', { emissive: '#ff9a1f', emissiveIntensity: 2 }), [0.03, 0.065, 0.03], [0, 0.78, 0]);
  g.add(rod(mat('#7fd6c6'), 0.022, 0.26, [0, 0.58, 0]), flame);
  g.userData.flame = flame;
  return g;
}

// ---- umbrella: handle at the origin, canopy above. userData.open(0..1)
export function makeUmbrella(color = '#d81e18') {
  const g = new THREE.Group(), top = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.75, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.42);
  const pos = geo.attributes.position, col = [], A = new THREE.Color(color), B = new THREE.Color('#fff3d0');
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const panel = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8 + 0.001) % 8;
    (panel % 2 ? A : B).toArray(col, i * 3);
    const y = pos.getY(i);
    pos.setY(i, y * 0.75 - 0.42 + Math.abs(Math.cos(a * 4)) * -0.05 * (1 - y / 0.75));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const canopy = new THREE.Mesh(geo, once('brolly', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  canopy.castShadow = true;
  top.position.y = 1.15;
  top.add(canopy, ball(chrome(), 0.035, [0, 0.16, 0]));
  const hook = new THREE.Mesh(once('hook', () => new THREE.TorusGeometry(0.08, 0.026, 8, 16, Math.PI)), mat('#5b3216'));
  hook.position.set(0.08, 0, 0); hook.rotation.z = Math.PI;
  g.add(rod(chrome(), 0.018, 1.2, [0, 0.6, 0]), hook, top);
  g.userData.open = (k) => { canopy.scale.set(0.12 + 0.88 * k, 1.5 - 0.5 * k, 0.12 + 0.88 * k); };
  g.userData.open(1);
  return g;
}

// ---- lettering
export function signTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export const FAT = '"Dela Gothic One", Impact, sans-serif';
export const TXT = 'Figtree, system-ui, sans-serif';
export function wrap(g, text, x, y, width, line) {
  const words = String(text).split(' ');
  let row = '';
  for (const w of words) {
    if (row && g.measureText(`${row} ${w}`).width > width) { g.fillText(row, x, y); y += line; row = w; } else row = row ? `${row} ${w}` : w;
  }
  g.fillText(row, x, y);
  return y;
}
/** A flat sign lit evenly from both sides, so it can always be read. */
export function sign(w, h, texture, { transparent = false } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 12), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent, toneMapped: false, alphaTest: transparent ? 0.05 : 0 }));
  return m;
}
export function sprite(texture, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

// ---- megaphone: hangs from y = 0, mouth towards +z
export function makeMegaphone() {
  const red = mat('#d81e18', { roughness: 0.35 }), cream = mat('#fff3d0', { roughness: 0.45, side: THREE.DoubleSide });
  const horn = new THREE.Mesh(once('horn', () => new THREE.LatheGeometry([[0.13, 0], [0.16, 0.25], [0.24, 0.55], [0.42, 0.82], [0.62, 0.95], [0.64, 0.97]].map(([x, y]) => new THREE.Vector2(x, y)), 32)), cream);
  horn.castShadow = true;
  const g = new THREE.Group(), tip = new THREE.Group();
  tip.add(horn, rod(red, 0.2, 0.34, [0, -0.12, 0]), rod(mat('#1c1710'), 0.1, 0.1, [0, -0.33, 0]), rod(red, 0.05, 0.36, [0, 0.05, 0.3], [0.2, 0, 0]));
  tip.rotation.x = Math.PI / 2 + 0.25;
  g.add(tip, rod(mat('#1c1710'), 0.02, 4, [0, 2.1, -0.05]));
  g.userData.tip = tip;
  return g;
}

/** A big cartoon hand hanging down a sleeve. Fingers point to -y; userData.grip(0..1). */
export function makeGiantHand({ skin = '#fffaf0', sleeve = '#1f2733', cuff = '#ffffff' } = {}) {
  const s = felt(skin), g = new THREE.Group();
  g.add(rod(felt(sleeve), 0.34, 5, [0, 3.35, 0]), rod(mat(cuff), 0.37, 0.24, [0, 0.8, 0]), ball(gold(), 0.05, [0, 0.8, 0.37]), ball(s, [0.34, 0.36, 0.24], [0, 0.46, 0]));
  const fingers = [-0.21, 0, 0.21, 0.36].map((x, i) => {
    const f = new THREE.Group(), thumb = i === 3;
    f.position.set(thumb ? 0.26 : x, thumb ? 0.45 : 0.22, 0);
    f.add(mesh(once('cap', () => new THREE.CapsuleGeometry(0.095, 0.26, 6, 12)), s, { p: [0, -0.17, 0] }));
    f.rotation.z = thumb ? 0.9 : x * 0.9;
    f.userData.thumb = thumb;
    g.add(f);
    return f;
  });
  g.userData.grip = (k) => fingers.forEach((f, i) => { if (f.userData.thumb) f.rotation.z = 0.9 - k * 0.9; else f.rotation.set(-k * 1.5, 0, (i - 1) * 0.19 * (1 - k)); });
  return g;
}

// ---- small stuff
export function makeArrow() {
  const g = group(rod(mat('#9a5a25'), 0.022, 1.1), spike(chrome(), 0.06, 0.16, [0, 0.62, 0]));
  for (let i = 0; i < 3; i++) g.add(block(mat('#4caf50'), [0.17, 0.22, 0.012], [0, -0.46, 0], [0, (i * Math.PI) / 3, 0]));
  return g;
}
export function makeRobinHat() {
  const green = felt('#3f9b45');
  const cap = new THREE.Mesh(once('robin', () => {
    const g = new THREE.SphereGeometry(0.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); p.setXYZ(i, p.getX(i) * 0.95, y * (1.05 - z * 0.7), z * 1.05); }
    g.computeVertexNormals();
    return g;
  }), green);
  cap.castShadow = true;
  return group(cap, ball(green, [0.42, 0.055, 0.62], [0, 0.02, 0.1], [0.1, 0, 0]), ball(mat('#d81e18'), [0.035, 0.36, 0.09], [0.34, 0.34, -0.18], [-0.7, 0, -0.3]));
}
export function makeCrown() {
  const g = new THREE.Group();
  const band = new THREE.Mesh(once('crown', () => {
    const c = new THREE.CylinderGeometry(0.36, 0.3, 0.3, 40, 1, true), p = c.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.06 + Math.abs(((i / 40) * 5) % 1 - 0.5) * 0.5);
    c.computeVertexNormals();
    return c;
  }), once('crownm', () => new THREE.MeshStandardMaterial({ color: '#ffc02e', metalness: 0.75, roughness: 0.25, side: THREE.DoubleSide, emissive: '#8a4a00', emissiveIntensity: 0.35 })));
  band.castShadow = true;
  g.add(band);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(ball(mat(i % 2 ? '#7fd6c6' : '#d81e18', { roughness: 0.2 }), 0.05, [Math.sin(a) * 0.33, -0.05, Math.cos(a) * 0.33]), ball(gold(), 0.045, [Math.sin(a) * 0.36, 0.33, Math.cos(a) * 0.36])); }
  return g;
}
export function makeAnvil() {
  const m = mat('#3a3f47', { metalness: 0.5, roughness: 0.45 });
  return group(block(m, [0.6, 0.16, 0.3], [0, 0.42, 0]), spike(m, 0.14, 0.32, [0.44, 0.42, 0], [0, 0, -Math.PI / 2]), block(m, [0.26, 0.26, 0.2], [0, 0.24, 0]), block(m, [0.46, 0.12, 0.3], [0, 0.06, 0]));
}
export function makeStamp() {
  return group(block(mat('#d81e18'), [0.62, 0.07, 0.34], [0, 0.035, 0]), block(mat('#6b3a1a'), [0.66, 0.1, 0.38], [0, 0.12, 0]), rod(mat('#6b3a1a'), 0.07, 0.3, [0, 0.3, 0]), ball(mat('#6b3a1a'), 0.14, [0, 0.5, 0]));
}
export function makeTill() {
  const teal = mat('#0f7a70', { roughness: 0.4 });
  const g = group(block(teal, [0.5, 0.22, 0.36], [0, 0.11, 0]), block(mat('#1c1710'), [0.38, 0.03, 0.06], [0, 0.225, -0.05]), block(teal, [0.5, 0.12, 0.2], [0, 0.26, -0.18]));
  for (let i = 0; i < 6; i++) g.add(ball(mat(i % 2 ? '#fff3d0' : '#d81e18'), 0.025, [-0.12 + (i % 3) * 0.12, 0.225, 0.05 + (i > 2 ? 0.07 : 0)]));
  return g;
}
export function makeBoat() {
  return group(ball(mat('#d81e18', { roughness: 0.4 }), [0.16, 0.12, 0.32], [0, 0, 0]), rod(mat('#9a5a25'), 0.014, 0.6, [0, 0.32, 0]), mesh(once('sail', () => { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.42, 0, 0, 0, 0.3], 3)); s.computeVertexNormals(); return s; }), mat('#fff3d0', { side: THREE.DoubleSide }), { p: [0, 0.15, 0.03] }));
}
export function makeShoe() { return group(ball(mat('#1a1512', { roughness: 0.4 }), [0.12, 0.1, 0.24], [0, 0, 0]), ball(mat('#1a1512', { roughness: 0.4 }), [0.1, 0.13, 0.11], [0, 0.07, -0.11])); }
export function makeBottle() { return group(rod(mat('#3f9b6b', { transparent: true, opacity: 0.85, roughness: 0.15 }), 0.08, 0.3, [0, 0, 0], [0, 0, 1.4]), rod(mat('#3f9b6b'), 0.035, 0.14, [-0.21, 0.035, 0], [0, 0, 1.4]), rod(mat('#c79457'), 0.03, 0.06, [-0.3, 0.05, 0], [0, 0, 1.4])); }

// ---- livestock and lunch, for the sillier half of the deck
/** Googly eyes on both sides of a head, bulging out at (±x, y, z). */
function googly(g, x, y, z, r) {
  for (const s of [1, -1]) g.add(ball(mat('#ffffff', { roughness: 0.2 }), r, [s * x, y, z]), ball(mat('#15100c', { roughness: 0.2 }), r * 0.52, [s * (x + r * 0.5), y - r * 0.12, z + r * 0.66]));
}
/** Hooves on y = 0, looks along +z, about 2.6 tall. `head` nods, `legs` swing. */
export function makeHorse() {
  const coat = felt('#a5622f'), dark = felt('#3a2114'), nose = felt('#d9a679'), hoof = mat('#2a1a10');
  const g = new THREE.Group(), head = new THREE.Group();
  g.add(ball(coat, [0.42, 0.46, 0.85], [0, 1.35, 0]), ball(coat, [0.26, 0.62, 0.3], [0, 1.85, 0.75], [0.45, 0, 0]), ball(dark, [0.1, 0.5, 0.13], [0, 1.2, -0.95], [0.3, 0, 0]));
  for (let i = 0; i < 5; i++) g.add(ball(dark, [0.09, 0.17, 0.15], [0, 2.3 - i * 0.17, 0.72 - i * 0.1]));
  const legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const l = new THREE.Group();
    l.position.set(x * 0.24, 1.15, z * 0.52);
    l.add(rod(coat, 0.1, 1, [0, -0.5, 0]), rod(hoof, 0.125, 0.16, [0, -1.07, 0]));
    g.add(l);
    return l;
  });
  head.position.set(0, 2.35, 0.95);
  head.add(ball(coat, [0.2, 0.22, 0.27], [0, 0, 0]), ball(coat, [0.16, 0.16, 0.36], [0, -0.09, 0.25], [0.3, 0, 0]), ball(nose, [0.17, 0.15, 0.17], [0, -0.19, 0.5]), ball(dark, [0.09, 0.09, 0.17], [0, 0.21, 0.07]));
  for (const s of [1, -1]) head.add(spike(coat, 0.06, 0.2, [s * 0.12, 0.26, -0.06], [0, 0, -s * 0.2]), ball(hoof, 0.026, [s * 0.07, -0.15, 0.655]));
  const teeth = group(...[-1.5, -0.5, 0.5, 1.5].map((x) => block(mat('#fff8e4', { roughness: 0.3 }), [0.046, 0.08, 0.03], [x * 0.05, 0, 0])));
  teeth.position.set(0, -0.29, 0.61);
  head.add(teeth);
  googly(head, 0.15, 0.1, 0.14, 0.095);
  g.add(head);
  return { group: g, head, legs, teeth };
}
/** Hooves on y = 0, looks along +z, about 1.4 tall. */
export function makeCow() {
  const white = felt('#fbf6ea'), black = felt('#1c1a1a'), pink = felt('#ff9fb4'), g = new THREE.Group(), head = new THREE.Group();
  g.add(ball(white, [0.46, 0.44, 0.72], [0, 0.82, 0]), ball(black, [0.3, 0.27, 0.3], [0.23, 0.98, 0.2]), ball(black, [0.27, 0.3, 0.26], [-0.25, 0.93, -0.25]), ball(black, [0.2, 0.18, 0.2], [0.24, 0.8, -0.5]), ball(pink, [0.18, 0.12, 0.18], [0, 0.42, -0.25]), rod(white, 0.025, 0.6, [0, 0.8, -0.74], [0.25, 0, 0]), ball(black, 0.07, [0, 0.5, -0.82]));
  const legs = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const l = new THREE.Group();
    l.position.set(x * 0.26, 0.6, z * 0.42);
    l.add(rod(white, 0.1, 0.5, [0, -0.25, 0]), rod(mat('#2a1a10'), 0.115, 0.12, [0, -0.54, 0]));
    g.add(l);
    return l;
  });
  head.position.set(0, 1.18, 0.75);
  head.add(ball(white, [0.26, 0.27, 0.27]), ball(black, [0.15, 0.17, 0.12], [0.13, 0.1, 0.14]), ball(pink, [0.22, 0.15, 0.17], [0, -0.13, 0.22]));
  for (const s of [1, -1]) head.add(ball(mat('#5b2b35'), 0.03, [s * 0.08, -0.1, 0.375]), ball(pink, [0.16, 0.07, 0.05], [s * 0.33, 0.1, 0], [0, 0, s * -0.25]), spike(mat('#f1e2bd'), 0.05, 0.2, [s * 0.16, 0.32, 0], [0, 0, -s * 0.35]));
  googly(head, 0.11, 0.1, 0.22, 0.09);
  g.add(head, ball(gold(), 0.09, [0, 0.78, 0.76]));
  return { group: g, head, legs };
}
/** Feet on y = 0, looks along +z, about 0.75 tall, dressed for management. */
export function makePigeon() {
  const grey = felt('#8d97a8'), neck = mat('#3f8f7c', { metalness: 0.35, roughness: 0.4 }), leg = mat('#ff6f61'), g = new THREE.Group(), head = new THREE.Group();
  g.add(ball(grey, [0.19, 0.2, 0.31], [0, 0.34, 0], [-0.25, 0, 0]), ball(grey, [0.1, 0.05, 0.2], [0, 0.27, -0.34], [0.1, 0, 0]), ball(neck, [0.115, 0.17, 0.12], [0, 0.5, 0.18], [0.25, 0, 0]));
  const wings = [1, -1].map((s) => { const w = new THREE.Group(); w.position.set(s * 0.15, 0.42, 0.05); w.add(ball(felt('#69748a'), [0.05, 0.14, 0.27], [s * 0.03, -0.06, -0.1], [-0.2, 0, 0])); g.add(w); return w; });
  const legs = [1, -1].map((s) => { const l = new THREE.Group(); l.position.set(s * 0.075, 0.2, 0.02); l.add(rod(leg, 0.018, 0.19, [0, -0.095, 0]), ball(leg, [0.05, 0.014, 0.08], [0, -0.187, 0.03])); g.add(l); return l; });
  head.position.set(0, 0.68, 0.22);
  head.add(ball(grey, [0.115, 0.115, 0.125]), spike(mat('#3a3a40'), 0.03, 0.11, [0, -0.02, 0.17], [Math.PI / 2, 0, 0]), ball(mat('#fff'), 0.03, [0, 0.015, 0.125]));
  for (const s of [1, -1]) head.add(ball(mat('#ff8a1f', { roughness: 0.2 }), 0.042, [s * 0.082, 0.035, 0.065]), ball(mat('#15100c'), 0.022, [s * 0.112, 0.037, 0.083]));
  // A bowler hat, so everyone knows who is in charge.
  head.add(rod(mat('#1c1710', { roughness: 0.8 }), 0.15, 0.018, [0, 0.095, 0]), ball(mat('#1c1710', { roughness: 0.8 }), [0.098, 0.105, 0.098], [0, 0.12, 0]));
  g.add(head, block(mat('#d81e18'), [0.05, 0.19, 0.014], [0, 0.41, 0.312], [-0.42, 0, 0]), block(mat('#d81e18'), [0.075, 0.045, 0.03], [0, 0.52, 0.3]));
  return { group: g, head, wings, legs };
}
export function makePotato() {
  const skin = mat('#b07a3e', { roughness: 0.9 }).clone(), eye = mat('#6b4520'), g = new THREE.Group();
  g.add(ball(skin, [0.2, 0.17, 0.27]), ball(skin, [0.15, 0.15, 0.16], [0.05, 0.04, 0.12]));
  for (const [x, y, z] of [[0.12, 0.1, 0.1], [-0.15, 0.05, 0.12], [-0.08, 0.13, -0.12], [0.17, -0.02, -0.06]]) g.add(ball(eye, 0.022, [x, y, z]));
  const spark = ball(mat('#fff1a0', { emissive: '#ffb02e', emissiveIntensity: 3 }), 0.05, [0, 0.42, -0.06]);
  g.add(rod(mat('#efe3c4'), 0.018, 0.26, [0, 0.27, -0.03], [-0.2, 0, 0]), spark);
  g.userData = { skin, spark };
  return g;
}
export function makeSlice(coins = 0) {
  const crust = mat('#9a5a25', { roughness: 0.9 }), crumb = mat('#e8b566', { roughness: 0.95 });
  const g = group(block(crust, [0.5, 0.42, 0.1], [0, 0.21, 0]), rod(crust, 0.15, 0.1, [-0.12, 0.42, 0], [Math.PI / 2, 0, 0]), rod(crust, 0.15, 0.1, [0.12, 0.42, 0], [Math.PI / 2, 0, 0]), block(crumb, [0.42, 0.38, 0.115], [0, 0.22, 0]), rod(crumb, 0.12, 0.115, [-0.11, 0.41, 0], [Math.PI / 2, 0, 0]), rod(crumb, 0.12, 0.115, [0.11, 0.41, 0], [Math.PI / 2, 0, 0]));
  for (let i = 0; i < coins; i++) { const c = coin(0.085); c.position.set(((i % 2) - 0.5) * 0.2, 0.13 + (i >> 1) * 0.2, 0.07); c.rotation.x = Math.PI / 2; g.add(c); }
  return g;
}
export function makeToaster() {
  const m = mat('#2aa79b', { roughness: 0.28 }), trim = chrome(), g = group(
    block(m, [1.5, 0.7, 0.8], [0, 0.42, 0]), rod(m, 0.12, 1.5, [0, 0.72, 0.29], [0, 0, Math.PI / 2]), rod(m, 0.12, 1.5, [0, 0.72, -0.29], [0, 0, Math.PI / 2]), block(m, [1.5, 0.24, 0.58], [0, 0.72, 0]),
    block(trim, [1.56, 0.1, 0.86], [0, 0.08, 0]), block(mat('#fff3d0'), [1.52, 0.1, 0.82], [0, 0.34, 0]),
    ball(mat('#1c1710'), [0.09, 0.09, 0.04], [-0.5, 0.55, 0.41]), ball(mat('#1c1710'), [0.09, 0.09, 0.04], [-0.25, 0.55, 0.41]), ball(mat('#d81e18'), [0.06, 0.06, 0.04], [0.5, 0.55, 0.41]));
  for (const z of [-0.18, 0.18]) g.add(block(mat('#ff6a1f', { emissive: '#ff4a10', emissiveIntensity: 1.5 }), [1.2, 0.02, 0.17], [0, 0.845, z]));
  const bread = [-0.32, 0.32].map((x) => { const b = makeSlice(); b.position.set(x, 0.55, 0.18); g.add(b); return b; });
  g.userData.bread = bread;
  const lever = block(mat('#1c1710'), [0.16, 0.08, 0.26], [0.83, 0.6, 0]);
  g.add(lever);
  g.userData.lever = lever;
  return g;
}
export function makeDiscoBall() {
  const g = new THREE.Group(), tiles = [];
  for (let r = 0; r < 11; r++) {
    const v = (r + 0.5) / 11 * Math.PI, n = Math.max(4, Math.round(Math.sin(v) * 24));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; tiles.push(new THREE.BoxGeometry(0.105, 0.115, 0.02).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, 0.47).premultiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(v - Math.PI / 2, a, 0, 'YXZ'))))); }
  }
  g.add(mesh(mergeGeometries(tiles), chrome()), ball(mat('#4b5160'), 0.465), rod(mat('#1c1710'), 0.015, 4, [0, 2.4, 0]));
  return g;
}
export function makePie() { return group(rod(mat('#c9ccd2', { metalness: 0.7, roughness: 0.3 }), 0.36, 0.05, [0, 0, 0]), rod(mat('#c9813a', { roughness: 0.8 }), 0.33, 0.09, [0, 0.05, 0]), ball(mat('#ffe39a', { roughness: 0.4 }), [0.3, 0.15, 0.3], [0, 0.09, 0]), ball(mat('#fff4cf', { roughness: 0.5 }), [0.15, 0.12, 0.15], [0.04, 0.2, 0]), ball(mat('#d81e18', { roughness: 0.25 }), 0.06, [0.04, 0.33, 0])); }
/** Thick custard for the front of a puppet's head. Leaves the eyes looking out. */
export function makeCustard() {
  const a = mat('#ffe39a', { roughness: 0.35 }), b = mat('#fff4cf', { roughness: 0.4 });
  return group(...[[0, -0.1, 0.36, 0.2], [0.2, -0.05, 0.31, 0.15], [-0.2, -0.07, 0.31, 0.16], [0, 0.26, 0.3, 0.16], [0.2, 0.27, 0.22, 0.12], [-0.19, 0.29, 0.22, 0.13], [0.09, -0.27, 0.26, 0.13], [-0.11, -0.3, 0.26, 0.12], [-0.1, -0.46, 0.26, 0.055], [0.13, -0.43, 0.27, 0.05]].map(([x, y, z, r], i) => ball(i % 3 ? a : b, [r * 1.25, r * (i > 7 ? 2.4 : 1.05), 0.14], [x * 1.15, y, z + 0.02])));
}
/** Comb, wattle and beak, sized for a puppet's head. */
export function makeChickenBits() {
  const red = felt('#e0241c'), beak = mat('#ffae2b', { roughness: 0.4 });
  return group(...[[0, 0.55, 0.16, 0.1], [0, 0.62, 0.02, 0.13], [0, 0.57, -0.13, 0.11]].map(([x, y, z, r]) => ball(red, [0.085, r * 1.7, r * 1.15], [x, y, z])), spike(beak, 0.15, 0.38, [0, -0.04, 0.54], [Math.PI / 2, 0, 0]), ball(red, [0.07, 0.15, 0.05], [0.07, -0.29, 0.42]), ball(red, [0.07, 0.15, 0.05], [-0.07, -0.29, 0.42]));
}
export function makeCauldron() {
  const iron = mat('#33363d', { metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide });
  const pot = mesh(once('cauldron', () => new THREE.LatheGeometry([[0, 0], [0.5, 0.05], [0.82, 0.3], [0.88, 0.62], [0.76, 0.9], [0.86, 0.98], [0.8, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 36)), iron);
  const soup = rod(mat('#e8892b', { roughness: 0.15 }), 0.77, 0.03, [0, 0.84, 0]);
  const ladle = group(rod(chrome(), 0.03, 1.5, [0, 0.75, 0]), ball(chrome(), [0.16, 0.1, 0.16], [0, 0, 0]));
  const bits = [['#ff7a2a', 0.09], ['#59a84a', 0.07], ['#ffc21f', 0.1], ['#ff7a2a', 0.08], ['#f6ead0', 0.09]].map(([c, r], i) => { const b = i === 2 ? mesh(duckGeometry(), duckMaterial(), { s: 0.42 }) : ball(mat(c), r); b.userData.a = i * 1.26; return b; });
  const g = group(pot, soup, ladle, ...bits, rod(iron, 0.07, 0.3, [0.92, 0.7, 0], [0, 0, Math.PI / 2]), rod(iron, 0.07, 0.3, [-0.92, 0.7, 0], [0, 0, Math.PI / 2]));
  g.userData = { ladle, bits };
  return g;
}
