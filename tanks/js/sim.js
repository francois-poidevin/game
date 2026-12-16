import { getLayout } from './levels.js';

export const G = 9.8;
export const ROUNDS_TO_WIN = 5;
export const START_DELAY = 3;
export const END_DELAY = 3;
export const EXPLOSION_RADIUS = 5;
export const EXPLOSION_PUSH = 16;
export const MUZZLE_Y = 1.7;
export const PITCH = 0.15;
export const NUKE_RADIUS = 14;
export const NUKE_DMG = 250;
export const NUKE_PUSH = 34;
export const SMOKE_R = 6.5;
export const SMOKE_TIME = 14;
export const HEAL_AMOUNT = 50;
export const PICKUP_KINDS = ['heal', 'nuke', 'smoke', 'speed', 'freezemine', 'bombmine'];
export const BOOST_TIME = 6;
export const BOOST_MULT = 1.6;
export const FREEZE_TIME = 2;
export const MINE_R = 0.9;
export const MINE_ARM = 1;
export const MINE_FUSE = 5;
export const MINE_DMG = 100;
const MAX_PICKUPS = 4;
export const RESPAWN_TIME = 2;
export const RESPAWN_SHIELD = 2;

export const TYPES = [
  { id: 'standard', name: 'Standard', desc: 'Balanced all-rounder.', speed: 12, turn: 3.1, hp: 100, dmg: 100, minF: 15, maxF: 30, charge: 0.75, reload: 0.8, r: 1.8 },
  { id: 'scout', name: 'Scout', desc: 'Fast and nimble, but fragile.', speed: 16, turn: 3.8, hp: 70, dmg: 70, minF: 15, maxF: 32, charge: 0.6, reload: 0.6, r: 1.5 },
  { id: 'heavy', name: 'Heavy', desc: 'Slow armoured bruiser.', speed: 6, turn: 1.5, hp: 170, dmg: 130, minF: 14, maxF: 28, charge: 0.95, reload: 1.3, r: 2.1 },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function launchSpeed(type, charge) { return type.minF + (type.maxF - type.minF) * charge; }
export function muzzleOffset(type) { return type.r + 1.1; }

export function shellRange(force) {
  const v = force, vy = force * PITCH;
  const t = (vy + Math.sqrt(vy * vy + 2 * G * MUZZLE_Y)) / G;
  return v * t;
}
function chargeForDistance(type, dist) {
  const d = dist - muzzleOffset(type);
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    if (shellRange(launchSpeed(type, m)) < d) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

function pushOutCircle(t, ox, oz, or) {
  const dx = t.x - ox, dz = t.z - oz, d = Math.hypot(dx, dz), min = t.r + or;
  if (d >= min) return false;
  const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
  t.x += nx * (min - d); t.z += nz * (min - d);
  return true;
}
function pushOutBox(t, o) {
  const hx = o.w / 2, hz = o.d / 2;
  const cx = clamp(t.x, o.x - hx, o.x + hx), cz = clamp(t.z, o.z - hz, o.z + hz);
  let dx = t.x - cx, dz = t.z - cz, d = Math.hypot(dx, dz);
  if (d >= t.r) return false;
  if (d < 1e-6) {
    const l = t.x - (o.x - hx), r = o.x + hx - t.x, f = t.z - (o.z - hz), b = o.z + hz - t.z;
    const m = Math.min(l, r, f, b);
    if (m === l) t.x = o.x - hx - t.r; else if (m === r) t.x = o.x + hx + t.r;
    else if (m === f) t.z = o.z - hz - t.r; else t.z = o.z + hz + t.r;
    return true;
  }
  t.x += dx / d * (t.r - d); t.z += dz / d * (t.r - d);
  return true;
}
function clearance(o, x, z) {
  if (o.k === 'box') return Math.hypot(Math.max(Math.abs(x - o.x) - o.w / 2, 0), Math.max(Math.abs(z - o.z) - o.d / 2, 0));
  return Math.hypot(x - o.x, z - o.z) - o.r;
}
function insideObstacle(o, x, y, z) {
  if (y > o.h) return false;
  if (o.k === 'box') return Math.abs(x - o.x) < o.w / 2 && Math.abs(z - o.z) < o.d / 2;
  return Math.hypot(x - o.x, z - o.z) < o.r;
}

export class Game {
  constructor(slots, opts = {}) {
    const L = getLayout(opts.theme | 0, opts.size == null ? 1 : opts.size | 0);
    this.half = L.half; this.obs = L.obstacles; this.spawns = L.spawns;
    this.limit = opts.timer | 0;
    this.matchOver = false;
    this.tanks = [];
    slots.forEach((s, i) => {
      if (s.kind === 'off' || s.kind === 'open') return;
      const type = TYPES[s.type] || TYPES[0];
      this.tanks.push({
        i, type, ai: s.kind === 'ai', x: 0, z: 0, a: 0, kx: 0, kz: 0, hp: type.hp, alive: true, r: type.r,
        input: { v: 0, h: 0, f: 0, s: 0 }, ch: 0, cd: 0, nuke: 0, smoke: 0, mine: 0, boost: 0, frozen: 0, kills: 0, deaths: 0, respawn: 0, invuln: 0, fired: false, wasF: false, wasS: false, wasM: false, wins: 0, moving: 0,
        brain: { t: Math.random(), cool: 1 + Math.random(), stuck: 0, escape: 0, esc: 0, lx: 0, lz: 0, detour: 0, detourT: 0, err: (Math.random() - 0.5) * 0.08, ferr: (Math.random() - 0.5) * 0.08, want: 0, aiming: false },
      });
    });
    this.shells = [];
    this.pickups = [];
    this.smokes = [];
    this.mines = [];
    this.pickupTimer = 5;
    this.roundTime = 0;
    this.nukeSpawned = false;
    this.events = [];
    this.nextId = 1;
    this.round = 0;
    this.phase = 'starting';
    this.timer = 0;
    this.roundWinner = -1;
    this.gameWinner = -1;
    this.finished = false;
    this.startRound();
  }

  tankBySlot(i) { return this.tanks.find(t => t.i === i); }

  startRound() {
    this.round++;
    this.shells = [];
    this.pickups = [];
    this.smokes = [];
    this.mines = [];
    this.nukeSpawned = false; this.nukeReset = 60;
    this.pickupTimer = 5 + Math.random() * 3;
    this.roundWinner = -1;
    this.tanks.forEach(t => {
      const sp = this.spawns[t.i];
      t.x = sp.x; t.z = sp.z; t.a = sp.a; t.kx = t.kz = 0; t.hp = t.type.hp; t.alive = true;
      t.ch = 0; t.cd = 0; t.nuke = 0; t.smoke = 0; t.mine = 0; t.boost = 0; t.frozen = 0; t.respawn = 0; t.invuln = 0; t.fired = false; t.wasF = false; t.wasS = false; t.wasM = false; t.moving = 0; t.input = { v: 0, h: 0, f: 0, s: 0 };
      t.brain.cool = 1.5 + Math.random();
    });
    this.phase = 'starting';
    this.timer = START_DELAY;
    this.events.push(['r']);
  }

  update(dt) {
    if (this.finished) return;
    if (this.phase !== 'starting') {
      for (const t of this.tanks) {
        if (t.alive) this.updateTank(t, dt);
        else if (this.limit && this.phase === 'playing') this.updateRespawn(t, dt);
      }
      this.updateShells(dt);
      this.updateMines(dt);
      for (let i = this.smokes.length - 1; i >= 0; i--) { this.smokes[i].life -= dt; if (this.smokes[i].life <= 0) this.smokes.splice(i, 1); }
      if (this.phase === 'playing') {
        this.roundTime += dt;
        this.pickupTimer -= dt;
        if (this.limit && this.roundTime >= this.nukeReset) { this.nukeSpawned = false; this.nukeReset += 60; }
        if (this.pickupTimer <= 0) { this.pickupTimer = 7 + Math.random() * 5; this.spawnPickup(); }
        for (let i = this.pickups.length - 1; i >= 0; i--) { this.pickups[i].life -= dt; if (this.pickups[i].life <= 0) this.pickups.splice(i, 1); }
      }
    }
    this.timer -= dt;
    if (this.phase === 'starting' && this.timer <= 0) this.phase = 'playing';
    else if (this.phase === 'playing' && this.limit) {
      if (this.roundTime >= this.limit) {
        this.phase = 'ending'; this.matchOver = true;
        for (const t of this.tanks) { t.input = { v: 0, h: 0, f: 0, s: 0, m: 0 }; t.ch = 0; }
      }
    } else if (this.phase === 'playing') {
      const alive = this.tanks.filter(t => t.alive);
      if (alive.length <= 1) {
        const w = alive[0];
        this.roundWinner = w ? w.i : -1;
        if (w) { w.wins++; if (w.wins >= ROUNDS_TO_WIN) this.gameWinner = w.i; }
        this.phase = 'ending';
        this.timer = this.gameWinner >= 0 ? END_DELAY + 3 : END_DELAY;
        for (const t of this.tanks) { t.input = { v: 0, h: 0, f: 0, s: 0 }; t.ch = 0; }
      }
    } else if (this.phase === 'ending' && this.timer <= 0 && !this.limit) {
      if (this.gameWinner >= 0) this.finished = true; else this.startRound();
    }
  }

  updateTank(t, dt) {
    if (t.ai && this.phase === 'playing') this.think(t, dt);
    t.invuln = Math.max(0, t.invuln - dt);
    t.boost = Math.max(0, t.boost - dt); t.frozen = Math.max(0, t.frozen - dt);
    if (t.frozen > 0) t.ch = 0;
    const inp = this.phase === 'playing' && t.frozen <= 0 ? t.input : { v: 0, h: 0, f: 0, s: 0, m: 0 };
    const v = clamp(inp.v, -1, 1), h = clamp(inp.h, -1, 1), spd = t.type.speed * (t.boost > 0 ? BOOST_MULT : 1);
    t.a = wrap(t.a - h * t.type.turn * dt);
    t.x += (Math.sin(t.a) * v * spd + t.kx) * dt;
    t.z += (Math.cos(t.a) * v * spd + t.kz) * dt;
    const decay = Math.exp(-dt * 4);
    t.kx *= decay; t.kz *= decay;
    t.moving = Math.abs(v) > 0.05 || Math.abs(h) > 0.05 ? 1 : 0;

    t.x = clamp(t.x, -this.half + t.r, this.half - t.r);
    t.z = clamp(t.z, -this.half + t.r, this.half - t.r);
    for (const o of this.obs) { if (o.k === 'box') pushOutBox(t, o); else pushOutCircle(t, o.x, o.z, o.r); }
    for (const q of this.tanks) {
      if (q === t || !q.alive) continue;
      const dx = t.x - q.x, dz = t.z - q.z, d = Math.hypot(dx, dz), min = t.r + q.r;
      if (d < min) {
        const m = (min - d) / 2, nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        t.x += nx * m; t.z += nz * m; q.x -= nx * m; q.z -= nz * m;
      }
    }

    const ty = t.type;
    if (this.phase === 'playing') {
      this.collect(t);
      if (inp.s && !t.wasS && t.smoke) this.dropSmoke(t);
      t.wasS = !!inp.s;
      if (inp.m && !t.wasM && t.mine) this.dropMine(t);
      t.wasM = !!inp.m;
      t.cd = Math.max(0, t.cd - dt);
      if (inp.f && !t.wasF) { t.fired = false; t.ch = 0; }
      if (inp.f && !t.fired && t.cd <= 0) {
        t.ch = Math.min(1, t.ch + dt / ty.charge);
        if (t.ch >= 1) { this.fire(t); t.fired = true; }
      } else if (!inp.f && t.wasF && !t.fired && t.ch > 0) this.fire(t);
      if (!inp.f) t.ch = 0;
      t.wasF = !!inp.f;
    }
  }

  updateRespawn(t, dt) {
    t.respawn -= dt;
    if (t.respawn > 0) return;
    let best = this.spawns[t.i], bd = -1;
    for (const sp of this.spawns) {
      let d = 1e9;
      for (const q of this.tanks) if (q !== t && q.alive) d = Math.min(d, Math.hypot(q.x - sp.x, q.z - sp.z));
      if (d > bd) { bd = d; best = sp; }
    }
    t.x = best.x; t.z = best.z; t.a = best.a; t.kx = t.kz = 0; t.hp = t.type.hp; t.alive = true;
    t.ch = 0; t.cd = 0; t.nuke = t.smoke = t.mine = t.boost = t.frozen = 0; t.fired = false; t.wasF = t.wasS = t.wasM = false;
    t.input = { v: 0, h: 0, f: 0, s: 0, m: 0 }; t.invuln = RESPAWN_SHIELD;
    this.events.push(['s', t.x, 1, t.z, t.i]);
  }

  spawnPickup() {
    if (this.pickups.length >= MAX_PICKUPS) return;
    const onMap = k => this.pickups.some(p => p.k === k);
    const w = PICKUP_KINDS.map((_, k) => (k === 1 && this.nukeSpawned ? 0 : onMap(k) ? 1 : 3));
    let r = Math.random() * w.reduce((a, b) => a + b, 0), kind = 0;
    while (kind < w.length - 1 && r >= w[kind]) r -= w[kind++];
    for (let n = 0; n < 40; n++) {
      const x = (Math.random() * 2 - 1) * (this.half - 5), z = (Math.random() * 2 - 1) * (this.half - 5);
      if (this.obs.some(o => clearance(o, x, z) < 2.8)) continue;
      if (this.pickups.some(p => Math.hypot(p.x - x, p.z - z) < 10)) continue;
      if (this.tanks.some(q => q.alive && Math.hypot(q.x - x, q.z - z) < 7)) continue;
      this.pickups.push({ id: this.nextId++, k: kind, x, z, life: 35 });
      if (kind === 1) this.nukeSpawned = true;
      return;
    }
  }

  collect(t) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (Math.hypot(p.x - t.x, p.z - t.z) > t.r + 1.4) continue;
      if (p.k === 0) { if (t.hp >= t.type.hp) continue; t.hp = Math.min(t.type.hp, t.hp + HEAL_AMOUNT); }
      else if (p.k === 1) { if (t.nuke) continue; t.nuke = 1; }
      else if (p.k === 2) { if (t.smoke) continue; t.smoke = 1; }
      else if (p.k === 3) t.boost = BOOST_TIME;
      else { if (t.mine) continue; t.mine = p.k - 3; }
      this.pickups.splice(i, 1);
      this.events.push(['p', p.x, p.z, p.k, t.i]);
    }
  }

  dropSmoke(t) {
    t.smoke = 0;
    this.smokes.push({ id: this.nextId++, x: t.x, z: t.z, life: SMOKE_TIME });
    this.events.push(['g', t.x, t.z, t.i]);
  }

  dropMine(t) {
    const k = t.mine, d = t.r + 1;
    let x = clamp(t.x - Math.sin(t.a) * d, -this.half + 1, this.half - 1), z = clamp(t.z - Math.cos(t.a) * d, -this.half + 1, this.half - 1);
    if (this.obs.some(o => clearance(o, x, z) < MINE_R)) { x = t.x; z = t.z; }
    t.mine = 0;
    this.mines.push({ id: this.nextId++, k, x, z, owner: t.i, age: 0 });
    this.events.push(['w', x, 0.3, z, k]);
  }

  updateMines(dt) {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.age += dt;
      let victim = null, blow = m.k === 2 && m.age >= MINE_FUSE;
      if (m.age >= MINE_ARM) {
        for (const t of this.tanks) {
          if (!t.alive || (m.k === 1 && t.i === m.owner)) continue;
          if (Math.hypot(t.x - m.x, t.z - m.z) < t.r + MINE_R) { victim = t; break; }
        }
      }
      if (!victim && !blow) continue;
      this.mines.splice(i, 1);
      if (m.k === 1) {
        victim.frozen = FREEZE_TIME; victim.ch = 0;
        this.events.push(['z', victim.x, 1, victim.z, victim.i]);
      } else {
        this.events.push(['x', m.x, 0.3, m.z]);
        this.explode({ x: m.x, y: 0.3, z: m.z, nuke: 0, dmg: MINE_DMG, owner: m.owner });
      }
    }
  }

  inSmoke(x, z) { return this.smokes.some(s => Math.hypot(s.x - x, s.z - z) < SMOKE_R - 1); }

  fire(t) {
    const f = launchSpeed(t.type, t.ch), m = muzzleOffset(t.type);
    const dx = Math.sin(t.a), dz = Math.cos(t.a), nuke = t.nuke;
    t.nuke = 0;
    const s = {
      id: this.nextId++, owner: t.i, dmg: nuke ? NUKE_DMG : t.type.dmg, nuke,
      x: t.x + dx * m, y: MUZZLE_Y, z: t.z + dz * m,
      vx: dx * f, vy: f * PITCH, vz: dz * f, life: 2.5,
    };
    this.shells.push(s);
    this.events.push(['f', s.x, s.y, s.z, t.i, nuke ? 1 : 0]);
    t.ch = 0; t.cd = t.type.reload * (nuke ? 2 : 1);
  }

  updateShells(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      const steps = 2, h = dt / steps;
      let hit = false;
      for (let k = 0; k < steps && !hit; k++) {
        s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; s.vy -= G * h;
        s.life -= h;
        if (s.y <= 0) { s.y = 0; hit = true; }
        else if (Math.abs(s.x) > this.half && s.y < 2.2) { s.x = clamp(s.x, -this.half, this.half); hit = true; }
        else if (Math.abs(s.z) > this.half && s.y < 2.2) { s.z = clamp(s.z, -this.half, this.half); hit = true; }
        else if (s.life <= 0) hit = true;
        else {
          for (const o of this.obs) if (insideObstacle(o, s.x, s.y, s.z)) { hit = true; break; }
          if (!hit) for (const t of this.tanks) {
            if (t.alive && s.y < 2.4 && Math.hypot(t.x - s.x, t.z - s.z) < t.r) { hit = true; break; }
          }
        }
      }
      if (hit) { this.shells.splice(i, 1); this.explode(s); }
    }
  }

  explode(s) {
    const R = s.nuke ? NUKE_RADIUS : EXPLOSION_RADIUS, push = s.nuke ? NUKE_PUSH : EXPLOSION_PUSH;
    this.events.push([s.nuke ? 'n' : 'e', s.x, s.y, s.z]);
    for (const t of this.tanks) {
      if (!t.alive || t.invuln > 0) continue;
      const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz);
      if (d > R) continue;
      const rel = (R - d) / R;
      const nx = d > 1e-6 ? dx / d : 0, nz = d > 1e-6 ? dz / d : 0;
      t.kx += nx * rel * push; t.kz += nz * rel * push;
      t.hp -= rel * s.dmg;
      if (t.hp <= 0) {
        t.hp = 0; t.alive = false; t.ch = 0; t.deaths++; t.respawn = RESPAWN_TIME;
        const killer = s.owner == null || s.owner === t.i ? null : this.tankBySlot(s.owner);
        if (killer) killer.kills++;
        this.events.push(['d', t.x, 1, t.z, t.i]);
      }
    }
  }

  think(t, dt) {
    const b = t.brain, inp = t.input;
    let target = null, best = 1e9;
    inp.s = 0; inp.m = 0;
    for (const q of this.tanks) {
      if (q === t || !q.alive) continue;
      const d = Math.hypot(q.x - t.x, q.z - t.z);
      if (d > 10 && this.inSmoke(q.x, q.z)) continue;
      if (d < best) { best = d; target = q; }
    }
    if (!target) { inp.v = inp.f = 0; inp.h = 0; if (t.hp < t.type.hp * 0.5 && t.smoke) inp.s = 1; return; }
    if (t.smoke && t.hp < t.type.hp * 0.45 && best < 24) inp.s = 1;
    if (t.mine && best < 14 && b.esc <= 0) inp.m = 1;

    b.t -= dt; b.cool -= dt;
    if (b.t <= 0) { b.t = 0.7 + Math.random() * 0.6; b.err = (Math.random() - 0.5) * 0.08; }

    if (b.esc > 0) {
      b.esc -= dt; inp.v = -1; inp.h = b.escDir; inp.f = 0; t.ch = 0;
      return;
    }
    const slow = Math.hypot(t.x - b.lx, t.z - b.lz) < 4 * dt && Math.abs(inp.v) > 0.2;
    b.stuck = slow ? b.stuck + dt : 0;
    b.lx = t.x; b.lz = t.z;
    if (b.stuck > 1) { b.stuck = 0; b.esc = 0.7; b.escDir = Math.random() < 0.5 ? -1 : 1; }

    let grab = null, gd = 1e9;
    for (const p of this.pickups) {
      const d = Math.hypot(p.x - t.x, p.z - t.z);
      const useful = p.k === 0 ? t.hp < t.type.hp * 0.75 : p.k === 1 ? !t.nuke : p.k === 2 ? !t.smoke : p.k === 3 ? t.boost <= 0 : !t.mine;
      if (useful && d < (p.k === 0 ? 45 : 22) && d < gd) { gd = d; grab = p; }
    }
    if (grab && !b.aiming) {
      const diffG = wrap(Math.atan2(grab.x - t.x, grab.z - t.z) - t.a);
      inp.h = -clamp(diffG * 2.5, -1, 1); inp.v = Math.abs(diffG) > 0.7 ? 0 : 1; inp.f = 0;
      return;
    }

    b.detourT -= dt; if (b.detourT <= 0) b.detour = 0;
    const toTarget = Math.atan2(target.x - t.x, target.z - t.z) + b.err;
    const aimDiff = wrap(toTarget - t.a);
    const diff = wrap(toTarget + b.detour - t.a);
    inp.h = -clamp(diff * 2.5, -1, 1);
    const desperate = this.roundTime > 40;
    b.nw = t.nuke && best < 17 ? (b.nw || 0) + dt : 0;
    const keepAway = t.nuke && best < 17 && b.nw < 5;
    const far = best > (desperate ? 13 : 20), near = best < 9;
    if (keepAway) inp.v = Math.abs(diff) > 0.9 ? 0 : -0.9;
    else if (b.detour) inp.v = Math.abs(diff) > 0.7 ? 0 : 1;
    else inp.v = Math.abs(diff) > 0.7 ? 0 : (far ? 1 : near ? -0.6 : 0.3);

    if (!b.aiming) {
      if (b.cool <= 0 && !b.detour && Math.abs(aimDiff) < 0.12 && best < 38 && best > 6 && (!t.nuke || best > 17 || b.nw >= 5)) {
        const w = clamp(chargeForDistance(t.type, best) + b.ferr, 0, 1);
        const hit = this.predictImpact(t, w);
        if (desperate || Math.hypot(hit.x - target.x, hit.z - target.z) < 6) { b.aiming = true; b.want = w; }
        else { b.detour = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6); b.detourT = 1.5 + Math.random(); b.cool = 0.3; }
      }
      inp.f = 0;
    } else {
      inp.f = 1;
      if (t.ch >= b.want || Math.abs(aimDiff) > 0.4) {
        inp.f = 0; b.aiming = false; b.cool = 1.2 + Math.random() * 1.5;
        b.ferr = (Math.random() - 0.5) * 0.08;
      }
    }
  }

  predictImpact(t, charge) {
    const f = launchSpeed(t.type, charge), m = muzzleOffset(t.type), dx = Math.sin(t.a), dz = Math.cos(t.a);
    let x = t.x + dx * m, y = MUZZLE_Y, z = t.z + dz * m, vy = f * PITCH;
    const h = 0.03;
    for (let i = 0; i < 300; i++) {
      x += dx * f * h; z += dz * f * h; y += vy * h; vy -= G * h;
      if (y <= 0 || Math.abs(x) > this.half || Math.abs(z) > this.half) break;
      if (this.obs.some(o => insideObstacle(o, x, y, z))) break;
    }
    return { x, z };
  }

  viewState() {
    return {
      ph: this.phase, tm: this.timer, tl: this.limit ? Math.max(0, this.limit - this.roundTime) : -1, mo: this.matchOver ? 1 : 0, r: this.round, rw: this.roundWinner, gw: this.gameWinner,
      t: this.tanks.map(t => [t.i, t.x, t.z, t.a, t.hp, t.alive ? 1 : 0, t.ch, t.moving, t.wins, t.type.hp, t.cd / t.type.reload, t.nuke, t.smoke, t.mine, t.boost, t.frozen, t.kills, t.deaths, t.invuln]),
      s: this.shells.map(s => [s.id, s.x, s.y, s.z, s.vx, s.vy, s.vz, s.nuke ? 1 : 0]),
      u: this.pickups.map(p => [p.id, p.k, p.x, p.z]),
      k: this.smokes.map(m => [m.id, m.x, m.z, m.life]),
      m: this.mines.map(m => [m.id, m.k, m.x, m.z, m.k === 2 ? Math.max(0, MINE_FUSE - m.age) : -1, m.age >= MINE_ARM ? 1 : 0]),
    };
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}
