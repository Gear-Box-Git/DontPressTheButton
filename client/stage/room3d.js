// The diner: walls, floor, table, button boxes, stools, coins and lights.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE, SEAT_RADIUS, seatAngle, buttonXs } from '/shared/layout.js';
import { paint, merge, ease, blobTexture, glowTexture } from './util.js';

const TEAL = '#0b6b5e', TEAL_DARK = '#07493f';
const WALL = 5.3; // distance from the middle to each of the eight walls
const TILE = 0.44, TILE_ROWS = 8, BASE_H = 0.42, TRIM_Y = BASE_H + TILE * TILE_ROWS;
const COIN_R = 0.135, COIN_H = 0.042, MAX_COINS = 420;

function tileTextures() {
  const size = 256, make = (grout, tile, vary) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), n = 2, s = size / n;
    g.fillStyle = grout; g.fillRect(0, 0, size, size);
    let k = 3;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      k = (k * 7 + 5) % 11;
      g.fillStyle = vary ? `hsl(${43 + (k % 3) * 0.7} 95% ${49 + (k % 4)}%)` : tile;
      g.beginPath(); g.roundRect(x * s + 2.6, y * s + 2.6, s - 5.2, s - 5.2, 5); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  };
  const map = make('#ffe9a0', '#f2a71b', true);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump: make('#000', '#fff', false) };
}

function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#02251f'; g.fillRect(0, 0, 256, 256);
  for (const [x, y, l] of [[0, 0, '#064a41'], [128, 0, '#05423a'], [0, 128, '#043a33'], [128, 128, '#074d44']]) { g.fillStyle = l; g.fillRect(x + 2, y + 2, 124, 124); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createRoom(scene, renderer, quality) {
  const group = new THREE.Group();
  scene.add(group);
  const chrome = new THREE.MeshStandardMaterial({ color: '#fff4e2', metalness: 1, roughness: 0.09, envMapIntensity: 1.7 });
  const plastic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 });
  const blob = blobTexture();
  const blobMat = new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.4, depthWrite: false, color: '#3a1d00' });
  const shadowBlob = (r, y, mat = blobMat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), mat);
    m.position.y = y; m.renderOrder = 1;
    return m;
  };

  // ---- shell. Walls only draw from the inside, so a camera may stand behind them.
  const shell = new THREE.Group();
  group.add(shell);
  const side = 2 * WALL * Math.tan(Math.PI / 8);
  const { map, bump } = tileTextures();
  const tiles = [], creams = [], trims = [];
  for (let i = 0; i < 8; i++) {
    const place = (g, y, inset = 0) => g.translate(0, y, -WALL + inset).rotateY((i * Math.PI) / 4);
    const t = new THREE.PlaneGeometry(side, TILE * TILE_ROWS);
    const cols = Math.round(side / TILE), uv = t.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * cols) / 2, (uv.getY(k) * TILE_ROWS) / 2);
    tiles.push(place(t, BASE_H + (TILE * TILE_ROWS) / 2));
    creams.push(paint(place(new THREE.PlaneGeometry(side, 3), TRIM_Y + 1.5), '#fff0c4'));
    trims.push(paint(place(new THREE.BoxGeometry(side + 0.05, 0.13, 0.1), TRIM_Y + 0.05, 0.04), TEAL));
    trims.push(paint(place(new THREE.BoxGeometry(side + 0.08, BASE_H, 0.12), BASE_H / 2, 0.04), TEAL_DARK));
  }
  const tileMat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.2, roughness: 0.36 });
  const creamMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  shell.add(new THREE.Mesh(merge(tiles), tileMat), new THREE.Mesh(merge(creams), creamMat), new THREE.Mesh(merge(trims), plastic));
  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(WALL * 1.09, 8, Math.PI / 8).rotateX(Math.PI / 2).translate(0, TRIM_Y + 3, 0), new THREE.MeshStandardMaterial({ color: '#8a7552', roughness: 1 }));
  shell.add(ceiling);

  const ftex = floorTexture();
  ftex.repeat.set(7, 7);
  const floorMat = new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.13, metalness: 0.35, envMapIntensity: 1.3 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(WALL * 1.09, 8, Math.PI / 8).rotateX(-Math.PI / 2), floorMat);
  floor.receiveShadow = true;
  shell.add(floor);
  const tableShade = shadowBlob(3, 0.006);
  group.add(tableShade);

  // ---- the counter on the wall
  const screen = document.createElement('canvas');
  screen.width = 512; screen.height = 270;
  const screenTex = new THREE.CanvasTexture(screen);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const counter = new THREE.Group();
  counter.add(new THREE.Mesh(paint(new RoundedBoxGeometry(2.0, 1.06, 0.14, 3, 0.05), '#1b1611'), plastic));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 0.98), screenMat);
  face.position.z = 0.075;
  counter.add(face);
  counter.position.set(0, 3.42, -WALL + 0.09);
  shell.add(counter);
  let shown;
  function setCounter(n) {
    const text = n === null || n === undefined ? '--' : typeof n === 'number' ? String(n).padStart(2, '0') : String(n);
    if (text === shown) return;
    shown = text;
    const g = screen.getContext('2d');
    g.fillStyle = '#231c15'; g.fillRect(0, 0, 512, 270);
    g.fillStyle = '#ff5a5f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${text.length > 4 ? 130 : text.length > 2 ? 160 : 215}px "Gill Sans", Figtree, "Trebuchet MS", sans-serif`;
    g.fillText(text, 256, 145);
    screenTex.needsUpdate = true;
  }
  setCounter(null);
  document.fonts?.ready.then(() => { const t = shown; shown = undefined; setCounter(t === '--' ? null : t); });

  // ---- table
  const table = new THREE.Group();
  group.add(table);
  const R = TABLE.radius, Y = TABLE.y;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.07, R - 0.07, 0.05, 72), new THREE.MeshStandardMaterial({ color: '#fff6e2', roughness: 0.26 }));
  top.position.y = Y - 0.025;
  const rim = new THREE.LatheGeometry([[R - 0.09, Y - 0.01], [R - 0.06, Y + 0.012], [R, Y + 0.008], [R + 0.045, Y - 0.03], [R + 0.055, Y - 0.08], [R + 0.03, Y - 0.13], [R - 0.05, Y - 0.15]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 96);
  const post = new THREE.LatheGeometry([[0, Y - 0.2], [0.42, Y - 0.2], [0.36, Y - 0.3], [0.36, 0.2], [0.42, 0.14], [0.95, 0.1], [1.0, 0.05], [1.0, 0]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 48);
  const metal = new THREE.Mesh(merge([rim, post]), chrome);
  const skirt = new THREE.Mesh(paint(new THREE.CylinderGeometry(R - 0.03, R - 0.12, 0.13, 72), TEAL_DARK), plastic);
  skirt.position.y = Y - 0.2;
  table.add(top, metal, skirt);
  top.receiveShadow = true; metal.castShadow = skirt.castShadow = true;

  // ---- button boxes
  const boxMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
  const domeMat = new THREE.MeshPhysicalMaterial({ color: '#e3120f', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12, emissive: '#ff1a10', emissiveIntensity: 0.06 });
  const lampOn = new THREE.MeshBasicMaterial({ color: '#ff5e5e', toneMapped: false });
  const lampOff = new THREE.MeshStandardMaterial({ color: '#4c3d0c', roughness: 0.4 });
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff3018', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const BOX_H = 0.37, BOX_W = 1.08;
  const boxGeo = merge([
    paint(new RoundedBoxGeometry(BOX_W, BOX_H, BOX_W, 4, 0.075).translate(0, BOX_H / 2, 0), '#ffc928'),
    paint(new THREE.CylinderGeometry(0.42, 0.43, 0.065, 48).translate(0, BOX_H + 0.03, 0), '#14100d'),
  ]);
  const screwGeo = merge([-1, 1].flatMap((x) => [-1, 1].map((z) => new THREE.CylinderGeometry(0.035, 0.038, 0.03, 14).translate(x * 0.44, BOX_H + 0.01, z * 0.44))));
  const domeGeo = new THREE.LatheGeometry([[0, 0.25], [0.1, 0.245], [0.2, 0.222], [0.27, 0.18], [0.305, 0.135], [0.318, 0.12], [0.325, 0.08], [0.325, -0.08]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 48);
  const lampGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.024, 20).rotateX(Math.PI / 2);
  // Both boxes hang off one group, turned so a pair always sits left and right of the viewer.
  const pair = new THREE.Group();
  group.add(pair);
  const makeButton = () => {
    const g = new THREE.Group();
    const box = new THREE.Mesh(boxGeo, boxMat), screws = new THREE.Mesh(screwGeo, chrome), dome = new THREE.Mesh(domeGeo, domeMat);
    box.castShadow = dome.castShadow = box.receiveShadow = true;
    dome.position.y = BOX_H + 0.06;
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(1.9); glow.position.y = 0.5;
    g.add(box, screws, dome, glow, shadowBlob(0.92, 0.004));
    g.position.y = Y;
    pair.add(g);
    return { group: g, dome, lamps: [], x: 0, down: 0 };
  };
  const buttons = [makeButton(), makeButton()];
  buttons[1].group.visible = false;
  let lampCount = 0;
  function setLamps(count, lit) {
    if (count !== lampCount) {
      lampCount = count;
      for (const b of buttons) {
        b.lamps.forEach((l) => b.group.remove(l));
        const gap = Math.min(0.168, 0.86 / count);
        b.lamps = Array.from({ length: count }, (_, i) => {
          const l = new THREE.Mesh(lampGeo, lampOff);
          l.position.set((i - (count - 1) / 2) * gap, 0.175, BOX_W / 2 + 0.004);
          b.group.add(l);
          return l;
        });
      }
    }
    for (const b of buttons) b.lamps.forEach((l, i) => { l.material = i < lit ? lampOn : lampOff; });
  }
  setLamps(5, 0);
  let buttonCount = 1, facing = 0;

  // ---- stools
  let seatShift = (a) => a; // views may squeeze seats round so everyone is in the picture
  const stools = [];
  const seatGeo = paint(new THREE.LatheGeometry([[0, 0.95], [0.36, 0.95], [0.41, 0.925], [0.42, 0.88], [0.39, 0.84], [0, 0.83]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 32), TEAL);
  const legGeo = new THREE.LatheGeometry([[0, 0.84], [0.075, 0.84], [0.075, 0.09], [0.34, 0.05], [0.36, 0.02], [0.36, 0]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 32);
  const holes = [];
  const holeMat = new THREE.MeshBasicMaterial({ color: '#050302' });
  const flapMat = new THREE.MeshStandardMaterial({ color: '#0a5a50', roughness: 0.4, side: THREE.DoubleSide });
  function setSeats(n) {
    while (stools.length > n) { group.remove(stools.pop()); const h = holes.pop(); group.remove(h.g); }
    while (stools.length < n) {
      const s = new THREE.Group(), a = new THREE.Mesh(seatGeo, plastic), b = new THREE.Mesh(legGeo, chrome);
      a.castShadow = b.castShadow = true; a.receiveShadow = true;
      s.add(a, b); group.add(s); stools.push(s);
      const g = new THREE.Group();
      const pit = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), holeMat);
      pit.position.y = 0.012;
      const flaps = [-1, 1].map((d) => {
        const p = new THREE.Group();
        p.position.set(d * 0.55, 0.016, 0);
        p.add(new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1).rotateX(-Math.PI / 2).translate(-d * 0.275, 0, 0), flapMat));
        g.add(p);
        return p;
      });
      g.add(pit); g.visible = false; group.add(g);
      holes.push({ g, flaps, pit, open: 0 });
    }
    stools.forEach((s, i) => {
      const a = seatShift(seatAngle(i, n)), x = Math.cos(a) * SEAT_RADIUS, z = Math.sin(a) * SEAT_RADIUS;
      s.position.set(x, 0, z); s.rotation.set(0, 0, 0);
      holes[i].g.position.set(x, 0, z);
      holes[i].g.rotation.y = -a + Math.PI / 2;
    });
  }
  function floorHole(seat, open) {
    const h = holes[seat];
    if (!h || h.open === open) return;
    h.open = open;
    h.g.visible = open > 0.001;
    // Flaps swing up and outwards, which reads better than down from above the floor.
    h.flaps[0].rotation.z = open * 1.95; h.flaps[1].rotation.z = -open * 1.95;
    h.pit.scale.set(Math.max(0.01, Math.min(1, open * 1.4)), 1, 1);
    stools[seat].position.y = -Math.max(0, open - 0.35) * 3.2;
    stools[seat].visible = open < 0.95;
  }

  // ---- coins
  const coinGeo = new THREE.LatheGeometry([[0, COIN_H * 0.38], [0.095, COIN_H * 0.38], [0.1, COIN_H * 0.5], [0.128, COIN_H * 0.5], [COIN_R, COIN_H * 0.3], [COIN_R, -COIN_H * 0.3], [0.128, -COIN_H * 0.5], [0, -COIN_H * 0.5]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 26);
  const coinMat = new THREE.MeshStandardMaterial({ color: '#ffb850', metalness: 0.95, roughness: 0.24, envMapIntensity: 1.8 });
  const coins = new THREE.InstancedMesh(coinGeo, coinMat, MAX_COINS);
  coins.castShadow = coins.receiveShadow = true;
  coins.frustumCulled = false; coins.count = 0;
  group.add(coins);
  const piles = []; // coins shown per seat
  const coinPiles = { visible: true };
  let potCoins = 0, flights = [], coinsDirty = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), eul = new THREE.Euler();
  const hash = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const COLS = [[0, 0], [0.3, 0.02], [0.13, 0.27], [-0.17, 0.27], [-0.3, 0.03], [-0.15, -0.26], [0.16, -0.26], [0.45, 0.26]];
  const PER = 10;
  function pileAt(seat, i, n, out) {
    const a = seatShift(seatAngle(seat, n)) + 0.21, r = TABLE.radius - 0.5;
    const col = COLS[Math.min(COLS.length - 1, Math.floor(i / PER))], lvl = i >= COLS.length * PER ? i - (COLS.length - 1) * PER : i % PER;
    const j = seat * 97 + i;
    const c = Math.cos(a), s = Math.sin(a);
    const along = col[1] + (hash(j) - 0.5) * 0.02, across = col[0] + (hash(j + 9) - 0.5) * 0.02;
    return out.set(c * (r - along) - s * across, Y + COIN_H * (lvl + 0.5), s * (r - along) + c * across);
  }
  function potAt(i, out) {
    const per = 7, row = Math.floor(i / per), k = i % per, inRow = Math.min(per, Math.max(1, potCoins - row * per));
    const a = facing + (k - (inRow - 1) / 2) * 0.33, r = 0.98 + row * 0.3;
    return out.set(Math.cos(a) * r, Y + COIN_H / 2, Math.sin(a) * r);
  }
  /** Throw coins from one place to another. `from`/`to`: seat number, 'pot', 'sky' or a Vector3. */
  function throwCoins(n, from, to, seats) {
    const spot = (w, i, out) => {
      if (typeof w === 'number') return pileAt(w, Math.max(0, (piles[w] ?? 0) + i), seats, out);
      if (w === 'pot') return potAt(i, out);
      if (w === 'sky') return out.set((hash(i + flights.length) - 0.5) * 2.4, 6.2, (hash(i * 3 + 1) - 0.5) * 2.4);
      return out.copy(w);
    };
    for (let i = 0; i < Math.min(n, 40); i++) {
      flights.push({ a: spot(from, typeof from === 'number' ? -i : i, new THREE.Vector3()), b: spot(to, i, new THREE.Vector3()), t: -i * Math.min(0.07, 1 / n), d: 0.62, to, spin: hash(i) * 6 });
    }
    coinsDirty = true;
  }
  function setCoins(list, pot) { // list: coins by seat
    list.forEach((c, i) => { piles[i] = c; });
    piles.length = list.length;
    potCoins = pot;
    coinsDirty = true;
  }
  function updateCoins(dt, n) {
    for (const f of flights) f.t += dt;
    const before = flights.length;
    flights = flights.filter((f) => f.t < f.d);
    if (!coinsDirty && !flights.length && before === 0) return;
    coinsDirty = false;
    let k = 0;
    const put = (p, rot) => { if (k < MAX_COINS) coins.setMatrixAt(k++, m4.compose(p, rot, one)); };
    if (coinPiles.visible) {
      for (let s = 0; s < piles.length; s++) {
        const c = piles[s] - flights.reduce((a, f) => a + (f.to === s), 0);
        for (let i = 0; i < c; i++) put(pileAt(s, i, n, v), q.setFromEuler(eul.set(0, hash(i + s * 31) * 6, 0)));
      }
      const c = potCoins - flights.reduce((a, f) => a + (f.to === 'pot'), 0);
      for (let i = 0; i < c; i++) put(potAt(i, v), q.setFromEuler(eul.set(0, i, 0)));
    }
    for (const f of flights) {
      if (f.t < 0 && typeof f.to === 'number') continue;
      const t = Math.max(0, f.t) / f.d, s = t * t * (3 - 2 * t);
      v.lerpVectors(f.a, f.b, s); v.y += Math.sin(t * Math.PI) * 0.75;
      put(v, q.setFromEuler(eul.set(f.spin * (1 - s), f.spin, s < 0.95 ? t * 12 : 0)));
    }
    coins.count = k;
    coins.instanceMatrix.needsUpdate = true;
  }
  Object.defineProperty(coinPiles, 'visible', { get: () => vis, set: (x) => { if (x !== vis) { vis = x; coinsDirty = true; } } });
  let vis = true;

  // ---- lights
  const hemi = new THREE.HemisphereLight('#fffaf0', '#b08c50', 1);
  const key = new THREE.SpotLight('#fff8ea', 1, 0, 0.95, 0.8, 0);
  key.position.set(-1.6, 7, 2.8); key.target.position.set(0, 1.2, 0);
  const fill = new THREE.DirectionalLight('#fff0d4', 1);
  fill.position.set(3.5, 4, 5);
  const red = new THREE.PointLight('#ff3a20', 0, 5, 1.6);
  red.position.set(0, 2.35, 0);
  group.add(hemi, key, key.target, fill, red);
  key.castShadow = quality !== 'low';
  key.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  key.shadow.camera.near = 2; key.shadow.camera.far = 12;
  key.shadow.radius = 7; key.shadow.blurSamples = 10; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03;
  key.shadow.intensity = 0.72;
  const want = { level: 1, dark: false, danger: 0 }, now = { level: 1, dark: 0, danger: 0 };
  let nightMode = false;
  function setLights(o) { Object.assign(want, o); }
  function applyLights(time) {
    const lit = now.level * (1 - now.dark), d = now.danger;
    hemi.intensity = 0.88 * lit * lit + 0.005;
    key.intensity = (nightMode ? 5 : 2.1) * lit;
    fill.intensity = nightMode ? 0.02 : 0.62 * lit * (1 - d * 0.7);
    key.angle = nightMode ? 0.42 : 0.95;
    scene.environmentIntensity = 0.62 * lit * lit + 0.0015;
    const pulse = 0.85 + Math.sin(time * 3.2) * 0.15;
    red.intensity = d * 2.6 * pulse * (1 - now.dark);
    domeMat.emissiveIntensity = (0.05 + d * 0.75 * pulse) * (1 - now.dark);
    glowMat.opacity = d * 0.42 * pulse * (1 - now.dark);
    const on = 1 - now.dark;
    screenMat.color.setScalar(on * (0.75 + 0.25 * now.level));
    lampOn.color.set('#ff5e5e').multiplyScalar(on);
    blobMat.opacity = 0.42 * on;
  }

  function update(dt, time, n) {
    const k = ease(3.5, dt);
    now.level += (want.level - now.level) * k;
    now.danger += (want.danger - now.danger) * k;
    now.dark += ((want.dark ? 1 : 0) - now.dark) * ease(want.dark ? 14 : 4, dt);
    applyLights(time);
    const xs = buttonXs(buttonCount);
    buttons.forEach((b, i) => {
      if (i === 1 && buttonCount > 1 && !b.group.visible) { b.group.visible = true; b.x = 0; }
      const to = xs[i] ?? 0;
      b.x += (to - b.x) * ease(4, dt);
      b.group.position.x = b.x;
      // While splitting, lift so the two boxes slide apart rather than through the table.
      if (i === 1 && buttonCount < 2 && Math.abs(b.x) < 0.02) b.group.visible = false;
      b.group.rotation.y = Math.PI / 2 - facing - pair.rotation.y;
      b.down = Math.max(0, b.down - dt / 0.55);
      const s = b.down > 0 ? Math.sin(Math.min(1, (1 - b.down) * 2.2) * Math.PI) : 0;
      b.dome.position.y = BOX_H + 0.06 - Math.max(0, s) * 0.11;
    });
    updateCoins(dt, n);
  }

  /** How far the pair is turned, never more than a quarter turn either way. */
  function pairAngle() { const d = facing - Math.PI / 2; return Math.atan(Math.tan(d)); }

  /** Turn the decoration so the counter wall is opposite angle `a` (where the viewer is). */
  function faceViewer(a) {
    facing = a; coinsDirty = true;
    pair.rotation.y = -pairAngle();
    shell.rotation.y = Math.PI / 2 - a;
    const p = Math.PI / 2 - a, c = Math.cos(p), s = Math.sin(p), at = (x, y, z, o) => o.position.set(x * c + z * s, y, -x * s + z * c);
    at(-1.6, 7, 2.8, key); at(3.5, 4, 5, fill);
  }

  /** Bake what the shiny things reflect. Done once, from just above the table. */
  function bakeEnvironment() {
    const pm = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    const wall = (mat, y, h) => new THREE.Mesh(new THREE.CylinderGeometry(WALL, WALL, h, 8, 1, true).translate(0, y, 0), mat);
    const flat = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    s.add(wall(flat('#e89a12', 0.9), 2.2, 3.6), wall(flat('#ffeebf', 0.85), 5.5, 3), wall(flat('#07493f', 0.8), 0.2, 0.42), wall(flat(TEAL), TRIM_Y, 0.16));
    const add = (w, h, x, y, z, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat('#fff4dc', k)); m.position.set(x, y, z); m.lookAt(0, 1.5, 0); s.add(m); };
    add(3.4, 1.7, -2.2, 6.3, 2, 11); add(2.2, 1.2, 3.2, 6, 2.4, 8); add(3, 1, 0, 6.4, -3, 6);
    const f = new THREE.Mesh(new THREE.CircleGeometry(6, 16).rotateX(-Math.PI / 2), flat('#06372f', 0.7));
    const c = new THREE.Mesh(new THREE.CircleGeometry(6, 16).rotateX(Math.PI / 2).translate(0, 7, 0), flat('#4a3a22'));
    s.add(f, c);
    const rt = pm.fromScene(s, 0.02, 0.1, 30, { position: new THREE.Vector3(0, 1.8, 0) });
    s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    pm.dispose();
    return rt.texture;
  }

  return {
    group, shell, stools, coinPiles, blobMat, materials: { chrome, plastic, coin: coinMat }, coinGeometry: coinGeo, keyLight: key,
    setLights, setCounter, floorHole, setSeats, setLamps, setCoins, throwCoins, update, faceViewer, bakeEnvironment,
    pair, pairAngle,
    button: (i) => buttons[i] ?? buttons[0],
    setButtons(n) { buttonCount = n; },
    pressDome(i) { (buttons[i] ?? buttons[0]).down = 1; },
    setNight(v2) { nightMode = v2; },
    setSeatShift(fn) { seatShift = fn; setSeats(stools.length); coinsDirty = true; },
    get darkness() { return now.dark; },
  };
}
