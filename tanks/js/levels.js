export const SIZES = [
  { id: 'small', name: 'Small', half: 28 },
  { id: 'medium', name: 'Medium', half: 40 },
  { id: 'large', name: 'Large', half: 56 },
];

const B = (v, x, z, w, d, h) => ({ k: 'box', v, x, z, w, d, h });
const C = (v, x, z, r, h) => ({ k: 'cyl', v, x, z, r, h });

// Each level = items at the centre + items of one quadrant, repeated by 90 degree rotations (fair for 4 corner spawns).
const LEVELS = [
  // ---- jungle: huts, groves and rocks ----
  [
    { c: [C('rock', 0, 0, 2.8, 5.5)], q: [B('building', 11, 4, 6, 5, 4.5), C('tree', 4, 13, 1.2, 4), C('rock', 14, 15, 2.2, 4.5), C('watertank', 21, 3, 2.2, 6.5)] },
    {
      c: [C('rock', 0, 0, 3.6, 6)],
      q: [B('building', 15, 5, 7, 6, 4.5), B('building', 7, 24, 6, 7, 4.5), C('watertank', 26, 8, 2.4, 7), C('watertank', 10, 14, 2.4, 7),
        C('tree', 20, 15, 1.2, 4), C('tree', 24, 19, 1.2, 4), C('tree', 5, 32, 1.2, 4), C('tree', 14, 31, 1.2, 4),
        C('rock', 30, 24, 2.8, 5), C('rock', 19, 26, 2.4, 4.5), B('crates', 34, 8, 3.2, 3.2, 3.6)],
    },
    {
      c: [C('rock', 0, 0, 4.4, 7)],
      q: [B('building', 20, 6, 8, 7, 5), B('building', 8, 30, 7, 8, 5), B('building', 40, 22, 7, 6, 4.5),
        C('watertank', 34, 8, 2.4, 7), C('watertank', 12, 16, 2.4, 7), C('watertank', 28, 40, 2.4, 7),
        C('tree', 11, 9, 1.2, 4), C('tree', 28, 18, 1.2, 4), C('tree', 32, 26, 1.2, 4), C('tree', 20, 24, 1.2, 4), C('tree', 6, 44, 1.2, 4), C('tree', 46, 8, 1.2, 4),
        C('rock', 20, 32, 3, 5.5), C('rock', 44, 36, 2.8, 5), C('rock', 4, 10, 2.4, 4.5),
        B('crates', 42, 2, 3.2, 3.2, 3.6), B('crates', 4, 50, 3.2, 3.2, 3.6)],
    },
  ],
  // ---- desert: fortress, pinwheel of containers, cacti ----
  [
    { c: [B('building', 0, 0, 8, 8, 5.5)], q: [B('container', 12, 2, 7, 2.6, 3.8), C('tree', 18, 14, 1.2, 4), C('tree', 6, 20, 1.2, 4), B('crates', 21, 6, 3.2, 3.2, 3.6)] },
    {
      c: [B('building', 0, 0, 12, 10, 6)],
      q: [B('container', 15, 10, 9, 3, 3.8), C('tree', 25, 20, 1.2, 4), C('tree', 6, 30, 1.2, 4), C('tree', 30, 5, 1.2, 4),
        C('rock', 31, 14, 2.8, 5), C('rock', 12, 26, 2.4, 4.2), B('crates', 22, 2, 3.2, 3.2, 3.6), C('watertank', 20, 32, 2.4, 7)],
    },
    {
      c: [B('building', 0, 0, 14, 12, 6.5)],
      q: [B('container', 22, 10, 10, 3, 3.8), B('container', 36, 30, 3, 9, 3.8), B('building', 24, 28, 8, 7, 4.5), B('building', 10, 40, 7, 6, 4.5),
        C('tree', 14, 24, 1.2, 4), C('tree', 32, 6, 1.2, 4), C('tree', 44, 18, 1.2, 4), C('tree', 20, 48, 1.2, 4), C('tree', 6, 30, 1.2, 4),
        C('rock', 40, 44, 3, 5.5), C('rock', 46, 4, 2.8, 5), C('rock', 30, 18, 2.2, 4.2),
        B('crates', 4, 50, 3.2, 3.2, 3.6), C('watertank', 38, 14, 2.4, 7), C('watertank', 30, 50, 2.4, 7)],
    },
  ],
  // ---- moon: domed bases, dishes and craters ----
  [
    { c: [C('tree', 0, 0, 1.4, 4.5)], q: [B('building', 10, 10, 6, 6, 4.5), C('rock', 20, 5, 2.4, 4.5), B('crates', 5, 19, 3.2, 3.2, 3.6), C('tree', 19, 13, 1.2, 4)] },
    {
      c: [C('tree', 0, 0, 1.4, 4.5)],
      q: [B('building', 16, 12, 8, 8, 4.5), C('tree', 25, 24, 1.2, 4), C('rock', 7, 4, 2.4, 4.5), C('rock', 30, 10, 3, 5.5),
        B('crates', 6, 22, 3.2, 3.2, 3.6), B('crates', 22, 2, 3.2, 3.2, 3.6), C('watertank', 5, 33, 2.4, 7), C('tree', 14, 34, 1.2, 4)],
    },
    {
      c: [C('tree', 0, 0, 1.6, 5)],
      q: [B('building', 22, 16, 9, 9, 4.5), B('building', 8, 38, 8, 8, 4.5), B('building', 42, 6, 7, 7, 4.5),
        C('tree', 34, 34, 1.2, 4), C('tree', 14, 26, 1.2, 4), C('tree', 48, 24, 1.2, 4), C('tree', 28, 4, 1.2, 4), C('tree', 22, 46, 1.2, 4),
        C('rock', 36, 18, 3, 5.5), C('rock', 12, 8, 2.4, 4.5), C('rock', 4, 26, 2.6, 5), C('rock', 36, 44, 2.8, 5),
        B('crates', 30, 26, 3.2, 3.2, 3.6), B('crates', 16, 50, 3.2, 3.2, 3.6), B('crates', 46, 40, 3.2, 3.2, 3.6), C('watertank', 6, 18, 2.4, 7)],
    },
  ],
];

function turn(o, n) {
  let x = o.x, z = o.z;
  for (let i = 0; i < n; i++) [x, z] = [-z, x];
  const r = { ...o, x, z };
  if (o.k === 'box' && n % 2) { r.w = o.d; r.d = o.w; }
  return r;
}

const cache = new Map();
export function getLayout(theme, size) {
  const key = theme + ':' + size;
  if (cache.has(key)) return cache.get(key);
  const half = SIZES[size].half, def = LEVELS[theme][size], obstacles = [...def.c];
  for (let n = 0; n < 4; n++) for (const o of def.q) obstacles.push(turn(o, n));
  const s = half - 6;
  const spawns = [[-s, -s], [s, s], [-s, s], [s, -s]].map(([x, z]) => ({ x, z, a: Math.atan2(-x, -z) }));
  const layout = { half, obstacles, spawns };
  cache.set(key, layout);
  return layout;
}
