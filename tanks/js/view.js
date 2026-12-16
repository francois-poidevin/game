import * as THREE from '../vendor/three.module.min.js';
import { getLayout } from './levels.js';
import { TYPES, EXPLOSION_RADIUS, NUKE_RADIUS, SMOKE_R, SMOKE_TIME, muzzleOffset } from './sim.js';

export const COLORS = ['#3b6fe0', '#d9453d', '#3fb34f', '#e8b923'];
export const THEMES = [
  { id: 'jungle', name: 'Jungle', sky: '#a9d9c4', ground: '#4f8a3a', ground2: '#41772f', rock: '#7b7d72', wall: '#6e5a3f', accent: '#b8a07a', roof: '#8a3b2e', dust: '#8a7a55', light: 0xfff3d6 },
  { id: 'desert', name: 'Desert', sky: '#f2dba8', ground: '#d9b56c', ground2: '#cba35a', rock: '#a9744a', wall: '#8d6a45', accent: '#c4a574', roof: '#5b4a3a', dust: '#d9c08a', light: 0xffe6b8 },
  { id: 'moon', name: 'Moon', sky: '#070914', ground: '#8e8e96', ground2: '#7d7d86', rock: '#5f5f68', wall: '#4a4a55', accent: '#c9ccd6', roof: '#7fa3d6', dust: '#aaaaB4', light: 0xdfe8ff },
];

const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = canvasTex(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

const mineIcon = [null, canvasTex(128, (g, s) => {
  g.translate(s / 2, s / 2); g.scale(s / 100, s / 100);
  g.fillStyle = '#fff6a8'; g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineJoin = 'round';
  g.beginPath();
  [[8, -44], [-22, 6], [-2, 6], [-12, 44], [24, -8], [4, -8], [8, -44]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath(); g.fill(); g.stroke();
}), canvasTex(128, (g, s) => {
  g.translate(s / 2, s / 2); g.scale(s / 100, s / 100);
  const star = (n, ro, ri, col) => {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, r = i % 2 ? ri : ro; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill();
  };
  star(9, 46, 24, '#ffd21f'); star(9, 34, 17, '#ff8a1c'); star(9, 20, 10, '#fff6c8');
})];

function buildMine(kind, scale = 1) {
  const g = new THREE.Group(), col = kind === 1 ? 0x2f7bff : 0xe0392f;
  const base = mat(0x23262b, { roughness: 0.6, metalness: 0.4 });
  const body = mat(col, { roughness: 0.4, metalness: 0.3, emissive: col, emissiveIntensity: 0.25 });
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.22, 20), base, 0, 0.11, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.82, 0.92, 0.2, 20), body, 0, 0.3, 0));
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: mineIcon[kind], transparent: true, depthWrite: false }));
  icon.rotation.x = -Math.PI / 2; icon.position.y = 0.43; icon.renderOrder = 3; g.add(icon);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: kind === 1 ? 0x5fa0ff : 0xff5a3a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(3.4, 3.4, 1); glow.position.y = 0.6; g.add(glow);
  g.userData.glow = glow;
  g.scale.setScalar(scale);
  return g;
}

function buildZap(r) {
  const g = new THREE.Group(), lines = [];
  for (let i = 0; i < 6; i++) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: i % 2 ? 0xffffff : 0x7fc4ff, transparent: true, depthTest: false }));
    l.renderOrder = 8; l.frustumCulled = false; g.add(l); lines.push(l);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x6fb4ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(r * 4.5, r * 4.5, 1); glow.position.y = r * 0.7; g.add(glow);
  g.userData = { lines, glow, r, t: 0 };
  g.visible = false;
  return g;
}

function groundTexture(c1, c2) {
  const t = canvasTex(256, (g, s) => {
    g.fillStyle = c1; g.fillRect(0, 0, s, s);
    const r = rng(7);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? c2 : 'rgba(255,255,255,.05)';
      g.globalAlpha = 0.5;
      g.fillRect(r() * s, r() * s, 2 + r() * 8, 2 + r() * 8);
    }
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30);
  t.anisotropy = 4;
  return t;
}

const debrisStone = new THREE.DodecahedronGeometry(1, 0), debrisBox = new THREE.BoxGeometry(1, 1, 1);
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, flatShading: true, ...extra });
function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m;
}

function buildTank(type, color) {
  const s = type.r / 1.8, g = new THREE.Group();
  const col = new THREE.Color(color);
  const body = mat(col, { roughness: 0.5, metalness: 0.2 });
  const light = mat(col.clone().lerp(new THREE.Color('#ffffff'), 0.25), { roughness: 0.5, metalness: 0.2 });
  const dark = mat(0x2a2d32, { roughness: 0.9 });
  const steel = mat(0x4b4f57, { roughness: 0.5, metalness: 0.5 });

  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.85 * s, 0.9 * s, 3.9 * s), dark, sx * 1.35 * s, 0.5 * s, 0));
    for (let i = 0; i < 5; i++) {
      const w = mesh(new THREE.CylinderGeometry(0.42 * s, 0.42 * s, 0.95 * s, 10), steel, sx * 1.35 * s, 0.45 * s, (i - 2) * 0.85 * s);
      w.rotation.z = Math.PI / 2; g.add(w);
    }
    if (type.id === 'heavy') g.add(mesh(new THREE.BoxGeometry(0.2 * s, 0.7 * s, 3.2 * s), body, sx * 1.85 * s, 0.9 * s, 0));
  }
  g.add(mesh(new THREE.BoxGeometry(2.0 * s, 0.8 * s, 3.5 * s), body, 0, 0.95 * s, 0));
  g.add(mesh(new THREE.BoxGeometry(1.7 * s, 0.35 * s, 2.0 * s), light, 0, 1.5 * s, -0.5 * s));
  const front = mesh(new THREE.BoxGeometry(2.0 * s, 0.5 * s, 0.9 * s), body, 0, 1.15 * s, 1.5 * s); front.rotation.x = 0.5; g.add(front);

  const turret = new THREE.Group(); turret.position.set(0, 1.9 * s, -0.1 * s); g.add(turret);
  turret.add(mesh(new THREE.CylinderGeometry(1.05 * s, 1.2 * s, 0.7 * s, 8), light));
  turret.add(mesh(new THREE.CylinderGeometry(0.35 * s, 0.35 * s, 0.25 * s, 8), dark, 0.0, 0.45 * s, -0.4 * s));
  const tip = muzzleOffset(type), zs = 0.3 * s, len = tip - zs, br = type.id === 'heavy' ? 0.3 : type.id === 'scout' ? 0.15 : 0.2;
  const barrel = mesh(new THREE.CylinderGeometry(br, br, len, 10), steel, 0, -0.2 * s, (zs + tip) / 2 + 0.1 * s); barrel.rotation.x = Math.PI / 2; turret.add(barrel);
  const brake = mesh(new THREE.CylinderGeometry(br * 1.5, br * 1.5, 0.35, 10), dark, 0, -0.2 * s, tip - 0.15 + 0.1 * s); brake.rotation.x = Math.PI / 2; turret.add(brake);
  if (type.id === 'scout') {
    const a = mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5), dark, -0.8 * s, 0.9 * s, -0.8 * s); turret.add(a);
  }
  if (type.id === 'heavy') turret.add(mesh(new THREE.BoxGeometry(0.5, 0.45, 0.7), dark, 0.75 * s, 0.5 * s, -0.3 * s));
  g.userData.turret = turret;
  return g;
}

function buildArrow() {
  const sh = new THREE.Shape();
  sh.moveTo(-0.28, 0); sh.lineTo(0.28, 0); sh.lineTo(0.28, 0.7); sh.lineTo(0.6, 0.7); sh.lineTo(0, 1.3); sh.lineTo(-0.6, 0.7); sh.lineTo(-0.28, 0.7); sh.closePath();
  const geo = new THREE.ShapeGeometry(sh); geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  m.renderOrder = 3; m.visible = false; return m;
}

function buildBomb(scale = 1) {
  const g = new THREE.Group();
  const body = mat(0x5d6a4f, { roughness: 0.4, metalness: 0.5 }), dark = mat(0x23262b), warn = mat(0xffd21f, { emissive: 0x554400 });
  const b = mesh(new THREE.SphereGeometry(0.75, 16, 12), body); b.scale.set(1, 1, 1.7); g.add(b);
  const band = mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.22, 16), warn, 0, 0, 0.35, false); band.rotation.x = Math.PI / 2; band.scale.set(1, 1, 1); g.add(band);
  const band2 = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16), dark, 0, 0, -0.35, false); band2.rotation.x = Math.PI / 2; g.add(band2);
  const tail = mesh(new THREE.CylinderGeometry(0.5, 0.3, 0.9, 12), dark, 0, 0, -1.45); tail.rotation.x = Math.PI / 2; g.add(tail);
  for (let i = 0; i < 4; i++) {
    const fin = mesh(new THREE.BoxGeometry(0.08, 0.9, 0.75), body, 0, 0, -1.55); fin.position.y = 0; fin.rotation.z = i * Math.PI / 2;
    const holder = new THREE.Group(); holder.rotation.z = i * Math.PI / 2; fin.rotation.z = 0; fin.position.set(0, 0.55, -1.55); holder.add(fin); g.add(holder);
  }
  g.scale.setScalar(scale);
  return g;
}

function buildPickup(kind) {
  const g = new THREE.Group();
  const col = [0x44dd66, 0xffd21f, 0xb8bcc4, 0xff9a1f, 0x2f7bff, 0xe0392f][kind];
  const base = mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.25, 20), mat(0x23262b), 0, 0.12, 0); g.add(base);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.9, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; ring.renderOrder = 2; g.add(ring);
  const item = new THREE.Group(); item.position.y = 1.6; g.add(item);
  if (kind === 0) {
    item.add(mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), mat(0xf4f4f4, { roughness: 0.5 }), 0, 0, 0));
    const cross = mat(0x1fbf4a, { emissive: 0x0b5a20 });
    for (const [w, h] of [[1.0, 0.36], [0.36, 1.0]]) { item.add(mesh(new THREE.BoxGeometry(w, h, 1.56), cross, 0, 0, 0, false)); item.add(mesh(new THREE.BoxGeometry(1.56, h, w), cross, 0, 0, 0, false)); }
  } else if (kind === 1) {
    const bomb = buildBomb(0.8); bomb.rotation.x = -0.5; item.add(bomb);
  } else if (kind === 3) {
    const tire = mat(0x1d1f23, { roughness: 0.9 }), orange = mat(0xff9a1f, { emissive: 0x663300 });
    const w = mesh(new THREE.TorusGeometry(0.6, 0.28, 10, 20), tire, 0, 0, 0); w.rotation.y = Math.PI / 2; item.add(w);
    for (const z of [-0.2, 0.3]) { const c = mesh(new THREE.ConeGeometry(0.5, 0.6, 4), orange, 0, 0, z + 0.9, false); c.rotation.x = Math.PI / 2; c.rotation.z = Math.PI / 4; item.add(c); }
  } else if (kind >= 4) {
    item.add(buildMine(kind - 3, 1.1));
  } else {
    const can = mat(0x8c919b, { roughness: 0.4, metalness: 0.6 });
    item.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 14), can, 0, 0, 0));
    item.add(mesh(new THREE.CylinderGeometry(0.4, 0.55, 0.3, 14), mat(0xdddddd), 0, 0.95, 0));
    item.add(mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.3, 14), mat(0x2b6fd6), 0, 0.2, 0, false));
    item.add(mesh(new THREE.BoxGeometry(0.1, 0.3, 0.5), mat(0xdddddd), 0.3, 1.25, 0, false));
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(5, 5, 1); glow.position.y = 1.6; g.add(glow);
  g.userData.item = item;
  return g;
}

export class View {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x556655, 0.9);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    this.sun.position.set(-30, 55, -20);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera; sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.hemi, this.sun);
    this.flashes = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa040, 0, 40, 1.5); this.scene.add(l); return l; });
    this.flashIdx = 0;
    this.levelGroup = null; this.theme = THEMES[0]; this.layout = getLayout(0, 1); this.themeIdx = 0; this.sizeIdx = 1;
    this.tankViews = new Map();
    this.shellViews = new Map();
    this.particles = [];
    this.decals = [];
    this.debris = [];
    this.debrisMats = new Map();
    this.rings = [];
    this.pickupViews = new Map();
    this.smokeViews = new Map();
    this.mineViews = new Map();
    this.mine = new Set();
    this.camTarget = new THREE.Vector3(); this.camSize = 24; this.yaw = 0.45; this.pitch = 0.9; this.shake = 0;
    this.mode = 'showcase';
    this.t = 0;
    this.showcaseTargets = [];
    this.resize();
    addEventListener('resize', () => this.resize());
    this.setTheme(0);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.applyFrustum();
  }
  applyFrustum() {
    const c = this.camera, s = this.camSize;
    c.left = -s * this.aspect; c.right = s * this.aspect; c.top = s; c.bottom = -s; c.updateProjectionMatrix();
  }

  setTheme(idx, size = this.sizeIdx) {
    const th = THEMES[idx] || THEMES[0];
    this.theme = th; this.themeIdx = idx; this.sizeIdx = size;
    const layout = this.layout = getLayout(idx, size), HALF = layout.half, OBSTACLES = layout.obstacles, SPAWNS = layout.spawns;
    const q = HALF * 0.75;
    this.showcaseTargets = [new THREE.Vector3(-q, 0, -q), new THREE.Vector3(q, 0, q), new THREE.Vector3(-q, 0, q), new THREE.Vector3(q, 0, -q)];
    const sc = this.sun.shadow.camera, sb = Math.round(HALF * 1.55);
    sc.left = -sb; sc.bottom = -sb; sc.right = sb; sc.top = sb; sc.updateProjectionMatrix();
    if (this.levelGroup) this.scene.remove(this.levelGroup);
    const g = this.levelGroup = new THREE.Group();
    this.scene.add(g);
    this.scene.background = new THREE.Color(th.sky);
    this.scene.fog = new THREE.Fog(th.sky, 135, 270);
    this.hemi.color.set(th.id === 'moon' ? 0x8899cc : 0xffffff);
    this.hemi.groundColor.set(th.id === 'moon' ? 0x222233 : 0x556655);
    this.hemi.intensity = th.id === 'moon' ? 0.55 : 0.9;
    this.sun.color.set(th.light);

    const gt = groundTexture(th.ground, th.ground2);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);

    const rk = mat(th.rock), wl = mat(th.wall), r = rng(42 + idx);
    const wallH = 2.4, T = 1.6, L = HALF * 2 + T * 2;
    for (const [x, z, w, d] of [[0, -HALF - T / 2, L, T], [0, HALF + T / 2, L, T], [-HALF - T / 2, 0, T, L], [HALF + T / 2, 0, T, L]]) {
      g.add(mesh(new THREE.BoxGeometry(w, wallH, d), wl, x, wallH / 2, z));
    }
    for (let p = -HALF; p <= HALF; p += 6.5) {
      for (const [x, z] of [[p, -HALF - T / 2], [p, HALF + T / 2], [-HALF - T / 2, p], [HALF + T / 2, p]]) {
        g.add(mesh(new THREE.BoxGeometry(1, wallH + 0.7, 1), rk, x, (wallH + 0.7) / 2, z));
      }
    }

    for (const o of OBSTACLES) g.add(o.k === 'box' ? this.buildBox(th, o) : this.buildCyl(th, o, r));

    for (let i = 0, n = Math.round(110 * HALF / 40); i < n; i++) {
      const a = r() * Math.PI * 2, d = HALF + 6 + r() * 60;
      const x = Math.cos(a) * d * 1.1, z = Math.sin(a) * d * 1.1;
      if (Math.abs(x) < HALF + 4 && Math.abs(z) < HALF + 4) continue;
      g.add(this.scenery(th, x, z, r));
    }
    for (let i = 0, n = Math.round(90 * (HALF / 40) ** 2); i < n; i++) {
      const x = (r() - 0.5) * HALF * 2, z = (r() - 0.5) * HALF * 2;
      if (OBSTACLES.some(o => (o.k === 'box' ? Math.abs(x - o.x) < o.w / 2 + 1 && Math.abs(z - o.z) < o.d / 2 + 1 : Math.hypot(x - o.x, z - o.z) < o.r + 1))) continue;
      const s = 0.2 + r() * 0.35;
      const m = mesh(new THREE.DodecahedronGeometry(s, 0), rk, x, s * 0.4, z, false); m.rotation.set(r() * 3, r() * 3, r() * 3); g.add(m);
    }
    if (th.id === 'moon') {
      for (let i = 0, n = Math.round(16 * (HALF / 40) ** 2); i < n; i++) {
        const x = (r() - 0.5) * HALF * 1.8, z = (r() - 0.5) * HALF * 1.8, rad = 1.5 + r() * 2.5;
        const c = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), new THREE.MeshBasicMaterial({ color: 0x555560, transparent: true, opacity: 0.45, depthWrite: false }));
        c.rotation.x = -Math.PI / 2; c.position.set(x, 0.03, z); g.add(c);
      }
    }
    SPAWNS.forEach((s, i) => {
      const p = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), new THREE.MeshBasicMaterial({ color: COLORS[i], transparent: true, opacity: 0.22, depthWrite: false }));
      p.rotation.x = -Math.PI / 2; p.position.set(s.x, 0.04, s.z); g.add(p);
    });
  }

  buildBox(th, o) {
    const g = new THREE.Group(); g.position.set(o.x, 0, o.z);
    const dark = mat(0x23262b);
    if (o.v === 'container') {
      const cols = ['#b5452f', '#2f6fa8', '#c79a2e', '#3f8a5a'];
      const c = mat(cols[Math.abs(Math.round(o.x * 7 + o.z * 3)) % cols.length]);
      const long = o.w > o.d, L = long ? o.w : o.d, W = long ? o.d : o.w;
      const body = new THREE.Group(); g.add(body);
      body.add(mesh(new THREE.BoxGeometry(L, o.h, W), c, 0, o.h / 2, 0));
      for (let i = -Math.floor(L / 1.2 / 2); i <= Math.floor(L / 1.2 / 2); i++) {
        for (const sz of [-1, 1]) body.add(mesh(new THREE.BoxGeometry(0.18, o.h * 0.94, 0.12), mat(0x151515, { transparent: true, opacity: 0.3 }), i * 1.2, o.h / 2, sz * (W / 2 + 0.03), false));
      }
      body.add(mesh(new THREE.BoxGeometry(L + 0.1, 0.2, W + 0.1), dark, 0, o.h + 0.02, 0));
      if (!long) body.rotation.y = Math.PI / 2;
      return g;
    }
    if (o.v === 'crates') {
      const wood = mat('#9a6b3b'), band = mat('#5a3a1c');
      const n = 2, h = o.h / n;
      for (let i = 0; i < n; i++) {
        const w = o.w - i * 0.5, y = h * i + h / 2;
        g.add(mesh(new THREE.BoxGeometry(w, h, w), wood, 0, y, 0));
        for (const [bx, bz, sx, sz] of [[0, 1, w + 0.08, 0.12], [0, -1, w + 0.08, 0.12], [1, 0, 0.12, w + 0.08], [-1, 0, 0.12, w + 0.08]]) {
          g.add(mesh(new THREE.BoxGeometry(sx, h * 0.9, sz), band, bx * w / 2, y, bz * w / 2, false));
        }
      }
      return g;
    }
    const wall = mat(th.accent), roof = mat(th.roof);
    if (th.id === 'moon') {
      g.add(mesh(new THREE.BoxGeometry(o.w, o.h * 0.6, o.d), wall, 0, o.h * 0.3, 0));
      const dome = mesh(new THREE.SphereGeometry(Math.min(o.w, o.d) * 0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(th.roof, { transparent: true, opacity: 0.85, flatShading: false }), 0, o.h * 0.6, 0); g.add(dome);
      g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 5), dark, o.w * 0.35, o.h * 0.6 + 1.5, o.d * 0.35));
      g.add(mesh(new THREE.BoxGeometry(o.w * 0.9, 0.35, 0.1), mat(0x9fd1ff, { emissive: 0x4f9fff, emissiveIntensity: 1 }), 0, o.h * 0.35, o.d / 2 + 0.02, false));
    } else if (th.id === 'desert') {
      g.add(mesh(new THREE.BoxGeometry(o.w, o.h * 0.7, o.d), wall, 0, o.h * 0.35, 0));
      g.add(mesh(new THREE.BoxGeometry(o.w * 1.05, 0.4, o.d * 1.05), roof, 0, o.h * 0.7 + 0.2, 0));
      const tower = mesh(new THREE.CylinderGeometry(0.4, 1.3, o.h * 1.3, 4), dark, o.w * 0.2, o.h * 0.7 + o.h * 0.65, 0); tower.rotation.y = Math.PI / 4; g.add(tower);
      g.add(mesh(new THREE.CylinderGeometry(Math.min(o.w, o.d) * 0.18, Math.min(o.w, o.d) * 0.18, o.h * 0.5, 12), mat(th.rock), -o.w * 0.25, o.h * 0.7 + o.h * 0.25, -o.d * 0.2));
    } else {
      g.add(mesh(new THREE.BoxGeometry(o.w, o.h * 0.75, o.d), wall, 0, o.h * 0.375, 0));
      const rf = mesh(new THREE.ConeGeometry(Math.max(o.w, o.d) * 0.78, o.h * 0.5, 4), roof, 0, o.h * 0.75 + o.h * 0.25, 0); rf.rotation.y = Math.PI / 4; g.add(rf);
      g.add(mesh(new THREE.BoxGeometry(1.3, 2, 0.12), dark, 0, 1, -o.d / 2 - 0.02, false));
    }
    return g;
  }

  buildCyl(th, o, r) {
    const g = new THREE.Group(); g.position.set(o.x, 0, o.z);
    if (o.v === 'watertank') {
      const steel = mat(th.id === 'moon' ? '#d8dde6' : '#7897ad', { roughness: 0.5, metalness: 0.35 });
      const dark = mat(0x2d3138);
      g.add(mesh(new THREE.CylinderGeometry(o.r * 0.95, o.r, o.h * 0.9, 14), steel, 0, o.h * 0.45, 0));
      g.add(mesh(new THREE.ConeGeometry(o.r, o.h * 0.18, 14), dark, 0, o.h * 0.9 + o.h * 0.09, 0));
      for (const y of [0.25, 0.55, 0.8]) g.add(mesh(new THREE.CylinderGeometry(o.r, o.r, 0.22, 14), dark, 0, o.h * y, 0, false));
      g.add(mesh(new THREE.BoxGeometry(0.35, o.h * 0.9, 0.12), dark, 0, o.h * 0.45, o.r - 0.02, false));
      g.add(mesh(new THREE.CylinderGeometry(o.r, o.r, 0.3, 14), mat(0x777777), 0, 0.15, 0, false));
      return g;
    }
    if (o.v === 'rock') {
      const rk = mat(th.rock);
      const big = mesh(new THREE.DodecahedronGeometry(o.r, 0), rk, 0, o.h * 0.42, 0);
      big.scale.y = o.h / (o.r * 1.9); big.rotation.y = r() * 3; g.add(big);
      const a = r() * 6.28;
      const sm = mesh(new THREE.DodecahedronGeometry(o.r * 0.5, 0), rk, Math.cos(a) * o.r * 0.5, o.r * 0.3, Math.sin(a) * o.r * 0.5); sm.rotation.set(r() * 3, r() * 3, 0); g.add(sm);
      return g;
    }
    if (th.id === 'jungle') {
      g.add(mesh(new THREE.CylinderGeometry(o.r * 0.75, o.r, o.h, 7), mat('#6b4a2b'), 0, o.h / 2, 0));
      const leaf = mat('#2f7d32');
      for (let i = 0; i < 7; i++) {
        const pivot = new THREE.Group(); pivot.position.y = o.h; pivot.rotation.y = i * Math.PI * 2 / 7;
        const l = mesh(new THREE.ConeGeometry(o.r * 0.5, o.r * 3.2, 4), leaf, 0, 0, o.r * 1.4); l.rotation.x = Math.PI / 2 + 0.4;
        pivot.add(l); g.add(pivot);
      }
    } else if (th.id === 'desert') {
      const cac = mat('#4f8a46');
      g.add(mesh(new THREE.CylinderGeometry(o.r * 0.7, o.r * 0.85, o.h, 8), cac, 0, o.h / 2, 0));
      for (const s of [-1, 1]) {
        g.add(mesh(new THREE.CylinderGeometry(o.r * 0.3, o.r * 0.3, o.h * 0.35, 6), cac, s * o.r * 0.68, o.h * 0.6, 0));
        g.add(mesh(new THREE.CylinderGeometry(o.r * 0.28, o.r * 0.28, o.h * 0.3, 6), cac, s * o.r * 0.68, o.h * 0.42, 0));
      }
    } else {
      const steel = mat(0x8a8f99, { roughness: 0.4, metalness: 0.5 });
      const top = o.h * 0.9, R = o.r * 1.5;
      g.add(mesh(new THREE.CylinderGeometry(o.r * 0.8, o.r, o.h * 0.4, 12), mat(0x6f747e), 0, o.h * 0.2, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.22, 0.3, top - o.h * 0.4, 8), steel, 0, o.h * 0.4 + (top - o.h * 0.4) / 2, 0));
      const pivot = new THREE.Group(); pivot.position.y = top; pivot.rotation.y = -0.45 + (r() - 0.5) * 0.7; pivot.rotation.x = -0.75;
      const capGeo = new THREE.SphereGeometry(R, 20, 8, 0, Math.PI * 2, Math.PI - 0.95, 0.95); capGeo.translate(0, R, 0);
      pivot.add(mesh(capGeo, mat(0xe4e8ef, { roughness: 0.35, metalness: 0.3, flatShading: false }), 0, 0, 0));
      pivot.add(mesh(capGeo, mat(0xa3aec6, { roughness: 0.5, metalness: 0.3, flatShading: false, side: THREE.BackSide }), 0, 0, 0, false));
      pivot.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, R * 0.62, 6), steel, 0, R * 0.31, 0, false));
      pivot.add(mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(0xd04a3a), 0, R * 0.62, 0, false));
      g.add(pivot);
    }
    return g;
  }

  scenery(th, x, z, r) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const h = 3 + r() * 6;
    if (th.id === 'jungle') {
      g.add(mesh(new THREE.CylinderGeometry(0.4, 0.6, h, 6), mat('#6b4a2b'), 0, h / 2, 0));
      g.add(mesh(new THREE.IcosahedronGeometry(2 + r() * 1.5, 0), mat('#2f7d32'), 0, h + 0.8, 0));
    } else {
      const s = 1.5 + r() * 4;
      const rk = mesh(new THREE.DodecahedronGeometry(s, 0), mat(th.rock), 0, s * 0.5, 0); rk.scale.y = 0.6 + r() * 0.8; rk.rotation.y = r() * 3; g.add(rk);
    }
    return g;
  }

  setTanks(list) {
    for (const v of this.tankViews.values()) { this.scene.remove(v.group, v.ring, v.ringBg, v.reload, v.zap); }
    this.tankViews.clear();
    for (const t of list) {
      const type = TYPES[t.type] || TYPES[0], color = COLORS[t.i];
      const group = buildTank(type, color);
      const arrow = buildArrow(); arrow.position.set(0, 0.12, type.r * 0.6); group.add(arrow);
      const ringBg = new THREE.Mesh(new THREE.RingGeometry(type.r + 0.55, type.r + 0.95, 48), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      ringBg.rotation.x = -Math.PI / 2; ringBg.renderOrder = 1;
      const ring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x44ff44, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2;
      const reload = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
      reload.rotation.x = -Math.PI / 2; reload.renderOrder = 2; reload.visible = false;
      const zap = buildZap(type.r);
      this.scene.add(group, ring, ringBg, reload, zap);
      const sp = this.layout.spawns[t.i];
      group.rotation.order = 'YXZ';
      group.position.set(sp.x, 0, sp.z); group.rotation.y = sp.a;
      this.tankViews.set(t.i, { group, arrow, ring, ringBg, reload, zap, zapT: 0, zt: 0, boostT: 0, type, x: sp.x, z: sp.z, a: sp.a, hpShown: -1, alive: true, dust: 0, stone: 0, smk: 0, init: false, px: sp.x, pz: sp.z, vfs: 0, pitch: 0, pitchV: 0 });
    }
  }

  setRing(v, frac) {
    const key = Math.round(frac * 60);
    if (v.hpShown === key) return;
    v.hpShown = key;
    v.ring.geometry.dispose();
    v.ring.visible = frac > 0.001;
    if (frac > 0.001) v.ring.geometry = new THREE.RingGeometry(v.type.r + 0.58, v.type.r + 0.92, 48, 1, Math.PI / 2, -Math.PI * 2 * frac);
    v.ring.material.color.setHSL(0.33 * clamp(frac * 1.2 - 0.1, 0, 1), 0.85, 0.5);
  }

  update(state, dt, smooth) {
    const k = smooth ? 1 - Math.exp(-dt * 18) : 1;
    for (const e of state.t) {
      const v = this.tankViews.get(e[0]); if (!v) continue;
      const [, x, z, a, hp, alive, ch, moving, , maxhp, cd] = e;
      const teleport = !v.init || Math.hypot(x - v.x, z - v.z) > 4;
      if (teleport) { v.x = x; v.z = z; v.a = a; v.init = true; v.px = x; v.pz = z; v.vfs = 0; v.pitch = v.pitchV = 0; }
      else { v.x += (x - v.x) * k; v.z += (z - v.z) * k; v.a += wrap(a - v.a) * k; }
      if (!teleport && dt > 0) {
        const vf = ((v.x - v.px) * Math.sin(v.a) + (v.z - v.pz) * Math.cos(v.a)) / dt;
        const prev = v.vfs; v.vfs += (vf - v.vfs) * Math.min(1, dt * 10);
        const af = clamp((v.vfs - prev) / dt, -250, 250);
        const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
        for (let i = 0; i < n; i++) { v.pitchV += (-60 * v.pitch - 4 * v.pitchV - 0.13 * af) * h; v.pitch += v.pitchV * h; }
        v.pitch = clamp(v.pitch, -0.2, 0.2);
      }
      v.px = v.x; v.pz = v.z;
      v.group.position.set(v.x, 0, v.z); v.group.rotation.y = v.a; v.group.rotation.x = v.pitch;
      const hidden = alive && !this.mine.has(e[0]) && this.inSmoke(v.x, v.z, state.k);
      const blink = e[18] > 0 && Math.floor(this.t * 12) % 2 === 0;
      v.group.visible = !!alive && !hidden && !blink; v.ring.visible = !!alive && !hidden; v.ringBg.visible = !!alive && !hidden;
      v.ring.position.set(v.x, 0.09, v.z); v.ringBg.position.set(v.x, 0.08, v.z);
      this.setRing(v, hp / maxhp);
      v.reload.visible = !!alive && !hidden && cd > 0.01;
      if (v.reload.visible) { const w = 3.2 * (1 - cd); v.reload.scale.set(Math.max(0.01, w), 1, 1); v.reload.position.set(v.x - 1.6 + w / 2, 0.1, v.z - v.type.r - 1.3); }
      v.arrow.visible = ch > 0.01 && !!alive && !hidden;
      if (v.arrow.visible) {
        v.arrow.scale.set(1, 1, 1.5 + ch * 5.5);
        v.arrow.material.color.setHSL(0.15 - 0.15 * ch, 1, 0.55);
      }
      v.alive = !!alive;
      this.updateZap(v, dt, !!alive && !hidden);
      if (alive && !hidden && e[14] > 0 && moving && state.ph !== 'starting') {
        v.boostT -= dt;
        if (v.boostT <= 0) {
          v.boostT = 0.03;
          const sc0 = v.type.r / 1.8, sa0 = Math.sin(v.a), ca0 = Math.cos(v.a), lx0 = (Math.random() - 0.5) * 1.6 * sc0;
          this.puff(v.x + lx0 * ca0 - 2 * sc0 * sa0, 0.9, v.z - lx0 * sa0 - 2 * sc0 * ca0, -sa0 * 4, 0.3, -ca0 * 4, 0.3, 0.8, 0.2, Math.random() < 0.5 ? '#ffb347' : '#fff1a8', true, 0.85);
        }
      }
      const sc = v.type.r / 1.8, sa = Math.sin(v.a), ca = Math.cos(v.a);
      if (alive && !hidden && moving && state.ph !== 'starting' && Math.abs(v.vfs) > 0.5) {
        v.stone -= dt;
        if (v.stone <= 0) {
          v.stone = 0.07;
          const dir = v.vfs > 0 ? -1 : 1;
          for (const side of [-1, 1]) {
            const lx = side * 1.35 * sc + (Math.random() - 0.5) * 0.5, lz = dir * 2.0 * sc;
            const sp = 1 + Math.random() * 2, h = 0.05 + Math.random() * 0.09;
            this.debrisPiece(v.x + lx * ca + lz * sa, 0.3, v.z - lx * sa + lz * ca, dir * sa * sp + (Math.random() - 0.5) * 1.5, 2 + Math.random() * 2.5, dir * ca * sp + (Math.random() - 0.5) * 1.5, h, this.theme.dust, 1, 0);
          }
        }
      }
      const frac = hp / maxhp;
      if (alive && !hidden && frac < 0.5) {
        v.smk -= dt;
        if (v.smk <= 0) {
          v.smk = 0.1;
          for (const lx of frac < 0.1 ? [-0.6 * sc, 0.6 * sc] : [0]) {
            const lz = -0.9 * sc;
            this.puff(v.x + lx * ca + lz * sa, 2 * sc, v.z - lx * sa + lz * ca, (Math.random() - 0.5) * 0.6, 3 + Math.random(), (Math.random() - 0.5) * 0.6, 1.3 + Math.random() * 0.5, 0.7 * sc + 0.3, 2.4 * sc + 0.6, '#141414', false, 0.75);
          }
        }
      }
      if (alive && !hidden && moving && state.ph !== 'starting') {
        v.dust -= dt;
        if (v.dust <= 0) {
          v.dust = 0.05;
          for (const side of [-1, 1]) {
            const lx = side * 1.35 * sc + (Math.random() - 0.5) * 0.4, lz = -1.95 * sc;
            this.puff(v.x + lx * ca + lz * sa, 0.35, v.z - lx * sa + lz * ca, -sa * 1.2 + (Math.random() - 0.5) * 0.8, 1 + Math.random() * 0.6, -ca * 1.2 + (Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.3, 0.7, 2.3 * sc + 0.4, '#d6d6d6', false, 0.6);
          }
        }
      }
    }
    this.syncPickups(state.u || [], dt);
    this.syncSmokes(state.k || []);
    this.syncMines(state.m || [], dt);
    const seen = new Set();
    for (const s of state.s) {
      const id = s[0]; seen.add(id);
      let m = this.shellViews.get(id);
      if (!m) {
        m = new THREE.Group();
        if (s[7]) m.add(buildBomb(1.1));
        else {
          m.add(mesh(new THREE.SphereGeometry(0.3, 10, 8), mat(0x24262a), 0, 0, 0), mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff9a2a }), 0, 0, 0.3, false));
          m.children[0].scale.set(1, 1, 2);
        }
        m.userData.nuke = !!s[7];
        this.scene.add(m); this.shellViews.set(id, m); m.userData.trail = 0;
      }
      m.position.set(s[1], s[2], s[3]);
      m.lookAt(s[1] + s[4], s[2] + s[5], s[3] + s[6]);
      m.userData.trail -= dt;
      if (m.userData.trail <= 0) { m.userData.trail = 0.04; this.puff(s[1], s[2], s[3], 0, 0.3, 0, m.userData.nuke ? 1.1 : 0.5, m.userData.nuke ? 1.2 : 0.5, m.userData.nuke ? 3 : 1.2, m.userData.nuke ? '#ffb347' : '#cfcfcf', !!m.userData.nuke, 0.4); }
    }
    for (const [id, m] of this.shellViews) if (!seen.has(id)) { this.scene.remove(m); this.shellViews.delete(id); }
    if (state.ph === 'starting' && state.r !== this.lastRound) { this.lastRound = state.r; this.clearDecals(); }
  }

  inSmoke(x, z, list) {
    if (!list) return false;
    for (const k of list) if (Math.hypot(k[1] - x, k[2] - z) < SMOKE_R - 1 && k[3] < SMOKE_TIME - 0.5) return true;
    return false;
  }

  syncPickups(list, dt) {
    const seen = new Set();
    for (const [id, kind, x, z] of list) {
      seen.add(id);
      let p = this.pickupViews.get(id);
      if (!p) {
        const g = buildPickup(kind); g.position.set(x, 0, z); g.scale.setScalar(0.01);
        this.scene.add(g); p = { g, age: 0 }; this.pickupViews.set(id, p);
        this.puff(x, 1, z, 0, 6, 0, 0.6, 1.5, 3, ['#44dd66', '#ffd21f', '#d8d8d8', '#ff9a1f', '#4f9bff', '#ff5a3a'][kind], true, 0.8);
      }
      p.age += dt;
      const sc = Math.min(1, p.age * 3); p.g.scale.setScalar(sc);
      const item = p.g.userData.item; item.rotation.y += dt * 1.8; item.position.y = 1.6 + Math.sin(this.t * 2.5 + id) * 0.25;
    }
    for (const [id, p] of this.pickupViews) if (!seen.has(id)) { this.scene.remove(p.g); this.pickupViews.delete(id); }
  }

  updateZap(v, dt, vis) {
    const z = v.zap, u = z.userData;
    v.zapT = Math.max(0, v.zapT - dt);
    z.visible = vis && v.zapT > 0;
    if (!z.visible) return;
    z.position.set(v.x, 0, v.z);
    u.glow.material.opacity = 0.35 + Math.random() * 0.5;
    u.t -= dt;
    if (u.t > 0) return;
    u.t = 0.05;
    const R = u.r + 0.5, pt = () => { const a = Math.random() * 6.28, h = Math.random() * 3 * (u.r / 1.8) + 0.1; return [Math.cos(a) * R, h, Math.sin(a) * R]; };
    for (const l of u.lines) {
      const a = pt(), b = pt(), pos = l.geometry.attributes.position;
      for (let i = 0; i < 8; i++) {
        const k = i / 7, j = i === 0 || i === 7 ? 0 : 0.5;
        pos.setXYZ(i, a[0] + (b[0] - a[0]) * k + (Math.random() - 0.5) * j, a[1] + (b[1] - a[1]) * k + (Math.random() - 0.5) * j, a[2] + (b[2] - a[2]) * k + (Math.random() - 0.5) * j);
      }
      pos.needsUpdate = true;
    }
  }

  syncMines(list, dt) {
    const seen = new Set();
    for (const [id, kind, x, z, fuse, armed] of list) {
      seen.add(id);
      let m = this.mineViews.get(id);
      if (!m) {
        const g = buildMine(kind); g.position.set(x, 0, z); g.scale.setScalar(0.01);
        this.scene.add(g); m = { g, age: 0 }; this.mineViews.set(id, m);
      }
      m.age += dt;
      m.g.scale.setScalar(Math.min(1, m.age * 5));
      const rate = kind === 1 ? 3 : fuse > 3 ? 4 : fuse > 1.5 ? 8 : 18;
      m.g.userData.glow.material.opacity = armed ? 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(this.t * rate)) : 0.15;
    }
    for (const [id, m] of this.mineViews) if (!seen.has(id)) { this.scene.remove(m.g); this.mineViews.delete(id); }
  }

  syncSmokes(list) {
    const seen = new Set();
    for (const [id, x, z, life] of list) {
      seen.add(id);
      let sm = this.smokeViews.get(id);
      if (!sm) {
        const sprites = [];
        for (let i = 0; i < 46; i++) {
          const a = Math.random() * Math.PI * 2, rr = SMOKE_R * Math.sqrt(Math.random()) * 0.95, h = 0.6 + Math.random() * 4.6, size = 4.5 + Math.random() * 3.5;
          const shade = 0.55 + Math.random() * 0.3;
          const mt = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(shade, shade, shade * 1.02), transparent: true, opacity: 0, depthWrite: false, fog: true });
          const sp = new THREE.Sprite(mt); sp.renderOrder = 6;
          this.scene.add(sp);
          sprites.push({ sp, a, rr, h, size, ph: Math.random() * 6 });
        }
        sm = { sprites, x, z, age: 0 }; this.smokeViews.set(id, sm);
      }
      sm.age = SMOKE_TIME - life;
      const grow = Math.min(1, sm.age / 1.2), fade = Math.min(1, life / 3);
      for (const q of sm.sprites) {
        const sway = Math.sin(this.t * 0.5 + q.ph) * 0.35;
        q.sp.position.set(x + Math.cos(q.a) * q.rr * grow + sway, q.h * (0.4 + 0.6 * grow) + 0.3, z + Math.sin(q.a) * q.rr * grow + sway);
        const s = q.size * (0.5 + 0.5 * grow); q.sp.scale.set(s, s, 1);
        q.sp.material.opacity = 0.92 * fade * Math.min(1, sm.age * 2);
      }
    }
    for (const [id, sm] of this.smokeViews) if (!seen.has(id)) { for (const q of sm.sprites) { this.scene.remove(q.sp); q.sp.material.dispose(); } this.smokeViews.delete(id); }
  }

  ring(x, z, maxR, life, color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.3, z); m.renderOrder = 4; this.scene.add(m);
    this.rings.push({ m, t: 0, life, maxR });
  }

  puff(x, y, z, vx, vy, vz, life, s0, s1, color, add, opacity, grav = 0) {
    const mt = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true });
    const sp = new THREE.Sprite(mt); sp.position.set(x, y, z); sp.scale.set(s0, s0, 1); sp.renderOrder = 5;
    this.scene.add(sp);
    this.particles.push({ sp, vx, vy, vz, life, max: life, s0, s1, op: opacity, grav });
  }

  debrisPiece(x, y, z, vx, vy, vz, size, color, rest, bounce, box = false) {
    let m = this.debrisMats.get(color);
    if (!m) { m = mat(color); this.debrisMats.set(color, m); }
    const o = new THREE.Mesh(box ? debrisBox : debrisStone, m);
    o.position.set(x, y, z); o.scale.set(size, size * (0.5 + Math.random() * 0.8), size * (0.6 + Math.random() * 0.8));
    o.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); o.castShadow = true;
    this.scene.add(o);
    this.debris.push({ o, vx, vy, vz, h: size * 0.5, bounce, rest: null, hold: rest, spin: [Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6] });
  }

  flash(x, y, z, intensity, color = 0xffa040) {
    const l = this.flashes[this.flashIdx++ % this.flashes.length];
    l.position.set(x, y + 1.5, z); l.color.set(color); l.intensity = intensity; l.userData = { max: intensity };
  }

  decal(x, z, r) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false }));
    d.rotation.x = -Math.PI / 2; d.position.set(x, 0.05 + Math.random() * 0.01, z); d.renderOrder = 0;
    this.scene.add(d); this.decals.push(d);
    if (this.decals.length > 30) this.scene.remove(this.decals.shift());
  }
  clearDecals() { for (const d of this.decals) this.scene.remove(d); this.decals = []; }

  fx(ev) {
    const [type, x, y, z, idx] = ev;
    const rnd = (a, b) => a + Math.random() * (b - a);
    if (type === 'f') {
      const v = this.tankViews.get(idx), a = v ? v.a : 0;
      for (let i = 0; i < 6; i++) this.puff(x, y, z, Math.sin(a) * rnd(2, 6) + rnd(-1, 1), rnd(0, 1.5), Math.cos(a) * rnd(2, 6) + rnd(-1, 1), 0.5, 0.8, 2.5, i < 2 ? '#ffd27a' : '#bbbbbb', i < 2, 0.8);
      this.flash(x, y, z, ev[5] ? 40 : 14);
      this.shake = Math.max(this.shake, ev[5] ? 0.4 : 0.08);
    } else if (type === 'n') {
      for (let i = 0; i < 90; i++) {
        const a = rnd(0, 6.28), sp = rnd(2, NUKE_RADIUS * 1.6);
        this.puff(x + Math.cos(a) * 1.5, y + 0.5, z + Math.sin(a) * 1.5, Math.cos(a) * sp, rnd(1, 9), Math.sin(a) * sp, rnd(0.7, 1.4), 3, rnd(7, 13), i % 3 ? '#ff7a12' : '#fff1a8', true, 0.95, 3);
      }
      for (let i = 0; i < 16; i++) this.puff(x + rnd(-1.2, 1.2), 1 + i * 0.9, z + rnd(-1.2, 1.2), 0, rnd(3, 5), 0, rnd(2.5, 3.6), 4, 7, '#6a5a4a', false, 0.85);
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * 6.28 + rnd(-0.2, 0.2), rr = rnd(2, 6);
        this.puff(x + Math.cos(a) * rr * 0.5, 13 + rnd(-1.5, 1.5), z + Math.sin(a) * rr * 0.5, Math.cos(a) * rr * 0.8, rnd(0, 1.2), Math.sin(a) * rr * 0.8, rnd(3, 4.5), 4, 10, i % 2 ? '#7a6a5a' : '#c9742e', false, 0.9);
      }
      for (let i = 0; i < 40; i++) {
        const a = rnd(0, 6.28), sp = rnd(5, 22);
        this.puff(x, 1, z, Math.cos(a) * sp, rnd(4, 16), Math.sin(a) * sp, rnd(0.8, 1.6), 0.5, 0.1, '#ffd84a', true, 1, 24);
      }
      this.ring(x, z, NUKE_RADIUS * 1.15, 0.9, 0xfff1a8);
      this.ring(x, z, NUKE_RADIUS * 0.8, 0.7, 0xff7a12);
      this.flash(x, 4, z, 400, 0xffd9a0);
      this.decal(x, z, NUKE_RADIUS * 0.7);
      this.shake = Math.max(this.shake, 2.2);
    } else if (type === 'p') {
      const col = ['#44ff77', '#ffd21f', '#e0e0e0', '#ff9a1f', '#4f9bff', '#ff5a3a'][ev[3]];
      for (let i = 0; i < 22; i++) { const a = rnd(0, 6.28), s = rnd(2, 7); this.puff(x, 1, y, Math.cos(a) * s, rnd(2, 8), Math.sin(a) * s, rnd(0.5, 0.9), 0.8, 0.2, col, true, 1, 12); }
      this.ring(x, y, 4, 0.5, new THREE.Color(col));
    } else if (type === 's') {
      for (let i = 0; i < 16; i++) { const a = rnd(0, 6.28), s = rnd(2, 7); this.puff(x, 0.5, z, Math.cos(a) * s, rnd(2, 7), Math.sin(a) * s, rnd(0.4, 0.8), 0.7, 0.2, i % 2 ? '#ffffff' : '#8fd0ff', true, 1, 10); }
      this.ring(x, z, 5, 0.7, 0x8fd0ff);
      this.flash(x, y, z, 20, 0x8fd0ff);
    } else if (type === 'w') {
      for (let i = 0; i < 6; i++) { const a = rnd(0, 6.28), s = rnd(1, 2.5); this.puff(x, 0.4, z, Math.cos(a) * s, rnd(0.5, 1.5), Math.sin(a) * s, rnd(0.4, 0.7), 0.6, 1.8, this.theme.dust, false, 0.6); }
    } else if (type === 'z') {
      const v = this.tankViews.get(idx);
      if (v) v.zapT = 1;
      for (let i = 0; i < 14; i++) { const a = rnd(0, 6.28), s = rnd(2, 8); this.puff(x, 1, z, Math.cos(a) * s, rnd(1, 6), Math.sin(a) * s, rnd(0.3, 0.6), 0.5, 0.1, i % 2 ? '#ffffff' : '#6fb4ff', true, 1, 12); }
      this.ring(x, z, 4, 0.5, 0x6fb4ff);
      this.flash(x, y, z, 30, 0x6fb4ff);
    } else if (type === 'x') {
      for (let i = 0; i < 18; i++) {
        const a = rnd(0, 6.28), sp = rnd(3, 10);
        this.debrisPiece(x, y, z, Math.cos(a) * sp, rnd(6, 13), Math.sin(a) * sp, rnd(0.12, 0.32), this.theme.dust, 1, 1);
      }
    } else if (type === 'g') {
      for (let i = 0; i < 12; i++) { const a = rnd(0, 6.28), s = rnd(1, 5); this.puff(x, 0.6, y, Math.cos(a) * s, rnd(0.5, 2), Math.sin(a) * s, rnd(0.6, 1.2), 1.5, 4, '#cfcfcf', false, 0.7); }
    } else if (type === 'e' || type === 'd') {
      const big = type === 'd', n = big ? 1.8 : 1;
      for (let i = 0; i < 16 * n; i++) {
        const a = rnd(0, 6.28), s = rnd(1, 9) * n;
        this.puff(x, y + 0.5, z, Math.cos(a) * s, rnd(1, 8), Math.sin(a) * s, rnd(0.35, 0.8), 1.2, rnd(3, 6) * n, i % 3 ? '#ff8a1c' : '#ffd84a', true, 0.9, 6);
      }
      for (let i = 0; i < 12 * n; i++) {
        const a = rnd(0, 6.28), s = rnd(0.5, 4);
        this.puff(x, y + 0.5, z, Math.cos(a) * s, rnd(1, 4), Math.sin(a) * s, rnd(1, 1.8), 1.5, rnd(4, 7) * n, '#3a3a3a', false, 0.6, -0.5);
      }
      for (let i = 0; i < 10 * n; i++) {
        const a = rnd(0, 6.28), s = rnd(4, 14);
        this.puff(x, y + 0.5, z, Math.cos(a) * s, rnd(3, 11), Math.sin(a) * s, rnd(0.5, 1), 0.35, 0.1, big && idx != null ? COLORS[idx] : '#ffcf5a', true, 1, 22);
      }
      this.flash(x, y, z, big ? 70 : 45);
      if (big) {
        const parts = ['#2a2d32', '#4b4f57', COLORS[idx] || '#888888', COLORS[idx] || '#888888'];
        for (let i = 0; i < 16; i++) {
          const a = rnd(0, 6.28), sp = rnd(3, 11);
          this.debrisPiece(x, y + 0.8, z, Math.cos(a) * sp, rnd(7, 15), Math.sin(a) * sp, rnd(0.3, 0.8), parts[i % parts.length], 1, 2, true);
        }
      }
      if (y < 2.5) this.decal(x, z, EXPLOSION_RADIUS * 0.45 * n);
      this.shake = Math.max(this.shake, big ? 0.9 : 0.5);
    }
  }

  frame(dt, state, localFocus) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.sp); p.sp.material.dispose(); this.particles.splice(i, 1); continue; }
      const k = 1 - p.life / p.max;
      p.vy -= p.grav * dt;
      p.sp.position.x += p.vx * dt; p.sp.position.y = Math.max(0.05, p.sp.position.y + p.vy * dt); p.sp.position.z += p.vz * dt;
      const s = p.s0 + (p.s1 - p.s0) * k; p.sp.scale.set(s, s, 1);
      p.sp.material.opacity = p.op * (1 - k * k);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i], o = d.o;
      if (d.rest === null) {
        d.vy -= 30 * dt;
        o.position.x += d.vx * dt; o.position.y += d.vy * dt; o.position.z += d.vz * dt;
        o.rotation.x += d.spin[0] * dt; o.rotation.y += d.spin[1] * dt; o.rotation.z += d.spin[2] * dt;
        if (o.position.y <= d.h) {
          o.position.y = d.h;
          if (d.bounce > 0 && d.vy < -3) { d.vy *= -0.35; d.vx *= 0.6; d.vz *= 0.6; d.bounce--; }
          else d.rest = d.hold;
        }
      } else {
        d.rest -= dt;
        if (d.rest <= 0) { this.scene.remove(o); this.debris.splice(i, 1); }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { this.scene.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); continue; }
      const sc = 1 + (r.maxR - 1) * (1 - (1 - k) * (1 - k)); r.m.scale.set(sc, sc, 1); r.m.material.opacity = 0.9 * (1 - k);
    }
    for (const l of this.flashes) if (l.intensity > 0.01) l.intensity *= Math.exp(-dt * 9); else l.intensity = 0;

    let targets;
    this.t += dt;
    if (this.mode === 'showcase') {
      this.yaw = 0.45 + Math.sin(this.t * 0.15) * 0.5;
      targets = this.showcaseTargets;
    } else {
      this.yaw = 0.45;
      targets = [];
      if (state) for (const e of state.t) if (e[5]) { const v = this.tankViews.get(e[0]); if (v) targets.push(new THREE.Vector3(v.x, 0, v.z)); }
      if (!targets.length && state) for (const e of state.t) { const v = this.tankViews.get(e[0]); if (v) targets.push(new THREE.Vector3(v.x, 0, v.z)); }
      if (!targets.length) targets = this.showcaseTargets;
    }
    const cp = Math.cos(this.pitch), f = new THREE.Vector3(-Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, f).normalize();
    this.camForward = f; this.camRight = right;

    const c = new THREE.Vector3(); targets.forEach(t => c.add(t)); c.multiplyScalar(1 / targets.length);
    let size = 0;
    for (const t of targets) {
      const d = t.clone().sub(c);
      size = Math.max(size, Math.abs(d.dot(up)) + 3.5, (Math.abs(d.dot(right)) + 4.5) / this.aspect);
    }
    size = clamp(size, 12, this.layout.half * 1.45);
    const kk = 1 - Math.exp(-dt / 0.2 * 1.2);
    if (!this.camInit) { this.camTarget.copy(c); this.camSize = size; this.camInit = true; }
    this.camTarget.lerp(c, kk); this.camSize += (size - this.camSize) * kk;
    this.shake *= Math.exp(-dt * 6);
    const sh = this.shake * (Math.random() - 0.5) * 0.9;
    const pos = this.camTarget.clone().addScaledVector(f, -90);
    this.camera.position.set(pos.x + sh, pos.y + sh, pos.z);
    this.camera.lookAt(this.camTarget.x + sh, this.camTarget.y + sh, this.camTarget.z);
    this.applyFrustum();
    this.sun.position.set(this.camTarget.x - 30, 60, this.camTarget.z - 20);
    this.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z); this.sun.target.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
  }

  clearFx() {
    for (const p of this.particles) this.scene.remove(p.sp);
    this.particles = []; this.clearDecals();
    for (const d of this.debris) this.scene.remove(d.o);
    this.debris = [];
    for (const m of this.shellViews.values()) this.scene.remove(m);
    this.shellViews.clear();
    for (const r of this.rings) this.scene.remove(r.m);
    this.rings = [];
    for (const p of this.pickupViews.values()) this.scene.remove(p.g);
    this.pickupViews.clear();
    for (const sm of this.smokeViews.values()) for (const q of sm.sprites) { this.scene.remove(q.sp); q.sp.material.dispose(); }
    this.smokeViews.clear();
    for (const m of this.mineViews.values()) this.scene.remove(m.g);
    this.mineViews.clear();
  }

  screenDirToWorld(jx, jy) {
    const f = this.camForward || new THREE.Vector3(0, 0, 1), r = this.camRight || new THREE.Vector3(1, 0, 0);
    const fh = new THREE.Vector3(f.x, 0, f.z).normalize();
    return { x: fh.x * jy + r.x * jx, z: fh.z * jy + r.z * jx };
  }
}
