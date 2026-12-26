// Small things that turn up on the table during the night. Each prop is a Group with
// `hit` (radius in world units used for clicking) and an optional `tick(t, dt)`.
import { TABLE, BUTTON_Y } from '../../shared/layout.js';

export function createProps(THREE, scene) {
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o });
  const M = {
    gold: mat('#f0a52a', { metalness: 0.85, roughness: 0.3, emissive: '#5a3000' }),
    black: mat('#1c1710'), teal: mat('#0f7a6c'), cream: mat('#fff3d0'), blue: mat('#2f8be0', { roughness: 0.3 }),
    chrome: mat('#d8d8d8', { metalness: 0.95, roughness: 0.2 }), dust: mat('#a99c86', { roughness: 1 }),
    wing: mat('#ffffff', { transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
    bulb: mat('#fff0b0', { emissive: '#ffcf60', emissiveIntensity: 1.6, roughness: 0.25 }),
  };
  const G = {
    ball: new THREE.SphereGeometry(1, 20, 14), coin: new THREE.CylinderGeometry(0.115, 0.115, 0.032, 24),
    tube: new THREE.CylinderGeometry(1, 1, 1, 20), box: new THREE.BoxGeometry(1, 1, 1), ring: new THREE.TorusGeometry(0.5, 0.16, 12, 28),
  };
  const live = new Set();
  const mesh = (g, m, s = [1, 1, 1], p = [0, 0, 0], r = [0, 0, 0]) => {
    const o = new THREE.Mesh(g, m);
    o.scale.set(...s); o.position.set(...p); o.rotation.set(...r); o.castShadow = true;
    return o;
  };
  const add = (g, hit) => { g.userData.hit = hit; scene.add(g); live.add(g); return g; };

  return {
    remove(g) { if (g) { scene.remove(g); live.delete(g); } },
    fly() {
      const g = new THREE.Group();
      g.add(mesh(G.ball, M.black, [0.055, 0.05, 0.085]), mesh(G.ball, M.black, [0.042, 0.042, 0.042], [0, 0.015, 0.095]));
      for (const s of [-1, 1]) g.add(mesh(G.ball, M.cream, [0.02, 0.02, 0.02], [s * 0.024, 0.045, 0.12]));
      const wings = [-1, 1].map((s) => { const w = mesh(G.ball, M.wing, [0.075, 0.006, 0.045], [s * 0.075, 0.05, -0.02]); w.userData.s = s; g.add(w); return w; });
      g.userData.flap = (t, on) => wings.forEach((w) => { w.rotation.z = w.userData.s * (on ? Math.sin(t * 60) * 0.7 : -0.25); });
      return add(g, 0.16);
    },
    phone() {
      const g = new THREE.Group();
      g.add(mesh(G.tube, M.teal, [0.24, 0.13, 0.2], [0, 0.065, 0]), mesh(G.tube, M.cream, [0.11, 0.02, 0.11], [0, 0.15, 0.04], [0.35, 0, 0]));
      const ear = new THREE.Group();
      ear.add(mesh(G.tube, M.teal, [0.04, 0.42, 0.04], [0, 0, 0], [0, 0, Math.PI / 2]), ...[-1, 1].map((s) => mesh(G.ball, M.teal, [0.085, 0.07, 0.085], [s * 0.21, -0.03, 0])));
      ear.position.y = 0.23; g.add(ear);
      g.position.set(0.95, TABLE.y, 0.45); g.rotation.y = -0.35;
      g.userData.ring = (t) => { const on = t % 2.4 < 1.3; ear.position.y = 0.23 + (on ? Math.abs(Math.sin(t * 28)) * 0.045 : 0); ear.rotation.z = on ? Math.sin(t * 34) * 0.12 : 0; };
      return add(g, 0.3);
    },
    bulb() {
      const g = new THREE.Group();
      const b = mesh(G.ball, M.bulb.clone(), [0.12, 0.14, 0.12]); b.castShadow = false;
      g.add(b, mesh(G.tube, M.chrome, [0.055, 0.1, 0.055], [0, 0.17, 0]), mesh(G.tube, M.black, [0.012, 2.4, 0.012], [0, 1.4, 0]));
      const light = new THREE.PointLight('#ffce70', 3, 5); g.add(light);
      g.position.set(0.72, 2.2, -0.3);
      g.userData.level = (v) => { b.material.emissiveIntensity = 0.05 + v * 1.8; light.intensity = v * 3; };
      return add(g, 0.2);
    },
    coin() {
      const g = new THREE.Group();
      g.add(mesh(G.coin, M.gold, [1, 1, 1], [0, 0, 0], [Math.PI / 2, 0, 0]));
      return add(g, 0.19);
    },
    complaint() {
      const g = new THREE.Group();
      g.add(mesh(G.box, M.teal, [0.34, 0.12, 0.3], [0, 0.06, 0]), mesh(G.tube, M.blue, [0.095, 0.08, 0.095], [0, 0.15, 0]));
      g.position.set(-0.9, TABLE.y, 0.55); g.rotation.y = 0.3;
      return add(g, 0.22);
    },
    dust(n = 16) {
      const g = new THREE.Group();
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, r = 0.36 * Math.sqrt((i + 0.5) / n), s = 0.03 + Math.random() * 0.035;
        g.add(mesh(G.ball, M.dust, [s * 1.6, s * 0.7, s * 1.2], [Math.cos(a) * r, BUTTON_Y - r * r * 0.55, Math.sin(a) * r], [0, a, 0]));
      }
      g.userData.left = (k) => g.children.forEach((c, i) => { c.visible = i < k * n; });
      return add(g, 0);
    },
    /** What the bribe looks like when it arrives. */
    rain(n) {
      const g = new THREE.Group();
      const parts = Array.from({ length: Math.min(70, n) }, () => {
        const c = mesh(G.coin, M.gold);
        const a = Math.random() * 6.3, r = 0.5 + Math.random() * 1.2;
        c.position.set(Math.cos(a) * r, 4 + Math.random() * 5, Math.sin(a) * r);
        c.rotation.set(Math.random() * 6, 0, Math.random() * 6);
        g.add(c);
        return { c, v: 0, rest: false };
      });
      g.userData.tick = (dt) => {
        for (const p of parts) {
          if (p.rest) continue;
          p.v -= 9 * dt; p.c.position.y += p.v * dt; p.c.rotation.x += dt * 7;
          if (p.c.position.y < TABLE.y + 0.03) {
            p.c.position.y = TABLE.y + 0.03; p.v *= -0.35;
            if (Math.abs(p.v) < 0.5) { p.rest = true; p.c.rotation.set(0, 0, 0); p.c.position.y = TABLE.y + 0.017; }
          }
        }
      };
      return add(g, 0);
    },
    clear() { for (const g of [...live]) this.remove(g); },
    dispose() { this.clear(); Object.values(M).forEach((m) => m.dispose()); Object.values(G).forEach((g) => g.dispose()); },
  };
}
