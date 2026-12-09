// Supercross track kit: a closed spline + jump pieces placed along it.
// Builds the render mesh, the physics trimesh data and fast queries (nearest sample, surface).
import * as THREE from 'three';

export const SURFACES = {
  // colours tint the dirt texture (multiplied)
  loam: { grip: 1.0, roll: 0.02, color: new THREE.Color(0xd8cbc0) },
  sand: { grip: 0.7, roll: 0.14, color: new THREE.Color(0xfff0c8) },
  floor: { grip: 0.95, roll: 0.03, color: new THREE.Color(0x8a7666) },
  grass: { grip: 0.75, roll: 0.07, color: new THREE.Color(0x8a7666) },   // off the track outdoors
};
export const WIDTH = 8;
const STEP = 0.5;                      // metres between cross-sections
const LATERAL = [-4, -3, -2, -1, 0, 1, 2, 3, 4]; // stations across the racing surface

// Stadium layouts on the 170 x 70 m floor (centre lines within |x| < 77, |z| < 28). Like real Supercross, each start
// straight is free of jumps and leads into the first turn, where the holeshot is decided.

// Classic: the original floor plan, reworked: long start straight, rhythm lane into a triple, sand corner,
// a whoop lane, step-up, double and finish-line table in front of the main stand, a sweeping return lane.
export const SX1 = {
  name: 'Classic', key: 'sx1', blurb: 'Four long lanes, whoops, sand corner, finish-line table',
  points: [
    [-62, -26], [-30, -26], [0, -26], [30, -26], [55, -26],
    [64, -24], [67, -18], [64, -12], [55, -10],
    [30, -10], [0, -10], [-30, -10], [-50, -10],
    [-59, -8], [-62, -2], [-59, 4], [-50, 6],
    [-20, 6], [10, 6], [40, 6], [55, 6],
    [64, 8], [67, 14], [64, 20], [55, 22],
    [30, 22], [0, 22], [-30, 22], [-60, 22],
    [-69, 20], [-75, 12], [-76, 0], [-75, -12], [-70, -21],
  ],
  // `at` is the world point where the piece starts; it runs in the direction of travel.
  pieces: [
    // features sit at least ~13 m apart, so every landing has room before the next face
    { type: 'rhythm', at: [48, -10], n: 3, h: 1.2 },
    { type: 'gap', at: [18, -10], h: 2.4, face: 6, gap: 14, land: 11 },       // triple, long run-out into the sand corner
    { type: 'sand', at: [-46, -10], len: 26 },
    { type: 'whoops', at: [-34, 6], n: 8, h: 0.5, spacing: 4 },   // straight out of the hairpin first
    { type: 'stepup', at: [14, 6], h: 2.0, face: 5, top: 8, down: 6 },
    { type: 'gap', at: [40, 22], h: 2.0, face: 5, gap: 9, land: 9 },          // double, with a forgiving landing
    { type: 'tabletop', at: [-3, 22], h: 2.0, up: 6, top: 10, down: 7, finish: true },
  ],
};

// Anaheim-style: tight and technical. After the start straight the track snakes through five short lanes joined by
// hairpins, packed with rhythm, whoops and sand; the finish table sits on the return lane.
export const SX2 = { stadium: 'ballpark',
  name: 'Anaheim', key: 'sx2', blurb: 'Open-air ballpark at dusk: a tight snake of short lanes and hairpins',
  points: [
    [-58, -27], [-30, -27], [0, -27], [35, -27], [52, -27],
    [64, -24], [70, -14], [70, -2], [70, 10],
    [67, 19], [60, 25], [50, 26], [42, 23], [38, 16],
    [38, 4], [38, -4], [35, -10], [30, -12], [25, -10], [22, -4],
    [22, 4], [22, 14], [19, 20], [14, 22], [9, 20], [6, 14],
    [6, 4], [6, -4], [3, -10], [-2, -12], [-7, -10], [-10, -4],
    [-10, 4], [-10, 14], [-13, 20], [-18, 22], [-23, 20], [-26, 14],
    [-26, 2], [-29, -9], [-38, -12], [-50, -12], [-62, -12],
    [-70, -13], [-76, -19], [-72, -25.5],
  ],
  pieces: [
    { type: 'rhythm', at: [70, -8], n: 2, h: 1.2 },
    { type: 'whoops', at: [38, 11], n: 4, h: 0.5, spacing: 3.5 },
    { type: 'tabletop', at: [22, -3], h: 1.4, up: 5, top: 5, down: 5 },
    { type: 'sand', at: [6, 16], len: 30 },
    { type: 'rhythm', at: [-10, -2], n: 2, h: 1.1 },
    { type: 'stepup', at: [-26, 13], h: 1.6, face: 4, top: 6, down: 5 },
    { type: 'tabletop', at: [-41, -12], h: 1.6, up: 6, top: 6, down: 6, finish: true },
  ],
};

// Daytona-style: fast and sandy. A sweeping sand turn round the whole east end, a big triple and the finish jump on
// the long back straight, sand whoops in the infield and a sand sweeper back onto the start straight.
export const SX3 = { stadium: 'speedway',
  name: 'Daytona', key: 'sx3', blurb: 'Speedway infield in daylight: sweeping turns, big triple, sand',
  points: [
    [-64, -27], [-30, -27], [0, -27], [30, -27], [50, -26],
    [66, -20], [75, -7], [75, 8], [66, 21], [50, 27],
    [20, 27], [-10, 27], [-40, 27],
    [-52, 24], [-57, 17], [-53, 10], [-44, 7],
    [-20, 7], [10, 7], [38, 7],
    [48, 5], [53, -1], [48, -7], [38, -9],
    [10, -9], [-20, -9], [-50, -9], [-62, -10],
    [-71, -13], [-75, -20], [-71, -26],
  ],
  pieces: [
    { type: 'sand', at: [52, -26], len: 46 },
    { type: 'gap', at: [32, 27], h: 2.2, face: 6, gap: 13, land: 11 },        // triple, with a straight run-up out of the sweeper
    { type: 'tabletop', at: [-16, 27], h: 1.6, up: 5, top: 6, down: 5, finish: true },   // room after the triple's landing
    { type: 'whoops', at: [-36, 7], n: 8, h: 0.5, spacing: 4 },
    { type: 'gap', at: [6, 7], h: 2.0, face: 5, gap: 10, land: 7 },           // double
    { type: 'rhythm', at: [34, -9], n: 4, h: 1.2 },
    { type: 'tabletop', at: [-12, -9], h: 1.6, up: 6, top: 8, down: 6 },
    { type: 'sand', at: [-52, -9], len: 30 },
  ],
};

// Outdoor motocross: a longer, faster loop over rolling ground (`ground` gives the natural terrain height).
export const MX1 = {
  name: 'Outdoor MX', key: 'mx1', outdoor: true, blurb: 'Rolling hills, forest, long fast straights',
  ground: (x, z) => 6 * Math.sin(x / 62 + 0.5) * Math.cos(z / 47) + 2.5 * Math.sin((x - z) / 36) + 1.5 * Math.cos(z / 23 + x / 90),
  points: [
    [-110, -60], [-60, -62], [-10, -60], [30, -55], [60, -45], [75, -25], [72, 0], [55, 15], [30, 12], [10, 0],
    [-10, -15], [-35, -20], [-60, -12], [-72, 8], [-62, 28], [-35, 40], [0, 45], [35, 40], [70, 48], [95, 62],
    [102, 85], [85, 102], [55, 96], [25, 80], [-5, 85], [-40, 95], [-80, 90], [-110, 70], [-126, 40], [-131, 0], [-126, -35],
  ],
  pieces: [
    { type: 'tabletop', at: [-5, 45], h: 2.0, up: 8, top: 10, down: 8, finish: true },
    { type: 'gap', at: [-6, -60], h: 2.0, face: 6, gap: 11, land: 13 },        // double (pieces sit on the straight, level stretches)
    { type: 'rhythm', at: [50, 45], n: 3, h: 1.2 },
    { type: 'sand', at: [-95, 82], len: 30 },
    { type: 'stepup', at: [-130, 15], h: 2.0, face: 5, top: 10, down: 6 },
    { type: 'stepdown', at: [75, 102], h: 2.0, up: 8, top: 5, land: 8 },
    { type: 'tabletop', at: [-40, -61], h: 1.4, up: 6, top: 8, down: 6 },
    { type: 'whoops', at: [-44, 38], n: 5, h: 0.5, spacing: 4 },
  ],
};

// ---- jump profiles: height (m) at distance d (m) from the piece start ----
const kicker = (t) => Math.pow(t, 1.4);                 // concave face, steepens at the lip
const landing = (t) => 1 - THREE.MathUtils.smootherstep(t, 0, 1);
function profile(p) {
  switch (p.type) {
    case 'tabletop': {
      const len = p.up + p.top + p.down;
      return [len, d => d < p.up ? p.h * kicker(d / p.up) : d < p.up + p.top ? p.h : p.h * landing((d - p.up - p.top) / p.down)];
    }
    case 'gap': {
      const len = p.face + p.gap + p.land;
      // takeoff mound, flat gap, landing mound: both mounds can be rolled at low speed
      const back = Math.min(2.5, p.gap / 3), up = Math.min(3, p.gap / 3);
      const ss = THREE.MathUtils.smoothstep;
      return [len, d => {
        if (d < p.face) return p.h * kicker(d / p.face);
        d -= p.face;
        if (d < back) return p.h * (1 - ss(d / back, 0, 1));
        if (d < p.gap - up) return 0;
        if (d < p.gap) return p.h * ss((d - p.gap + up) / up, 0, 1);
        return p.h * landing((d - p.gap) / p.land);
      }];
    }
    case 'rhythm': { // n humps back to back: kicker up, landing down
      const half = 4;
      return [2 * half * p.n, d => { const x = d % (2 * half); return x < half ? p.h * kicker(x / half) : p.h * landing((x - half) / half); }];
    }
    case 'whoops':
      return [p.n * p.spacing, d => p.h * Math.pow(Math.sin(Math.PI * d / p.spacing), 2)];
    case 'stepup': {
      const len = p.face + p.top + p.down;
      return [len, d => d < p.face ? p.h * kicker(d / p.face) : d < p.face + p.top ? p.h : p.h * landing((d - p.face - p.top) / p.down)];
    }
    case 'stepdown': { // gentle climb, short top, long steep landing
      const len = p.up + p.top + p.land;
      return [len, d => d < p.up ? p.h * THREE.MathUtils.smoothstep(d / p.up, 0, 1) : d < p.up + p.top ? p.h : p.h * landing((d - p.up - p.top) / p.land)];
    }
    case 'sand': return [p.len, () => 0];
  }
  throw new Error('unknown piece ' + p.type);
}

export function buildTrack(def) {
  const curve = new THREE.CatmullRomCurve3(def.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const length = curve.getLength();
  const n = Math.floor(length / STEP);
  const S = [];
  for (let i = 0; i < n; i++) {
    const u = i / n, p = curve.getPointAt(u), t = curve.getTangentAt(u);
    S.push({ x: p.x, z: p.z, tx: t.x, tz: t.z, s: i * STEP, h: 0, curv: 0, berm: 0, surface: 'loam', base: def.ground ? def.ground(p.x, p.z) : 0 });
  }
  // the ground under the track, smoothed along it (two passes of ±12 m) so crests don't launch the bike
  for (let pass = 0; pass < 2; pass++) {
    const raw = S.map(s => s.base), W = 24;
    for (let i = 0; i < n; i++) { let a = 0; for (let k = -W; k <= W; k++) a += raw[(i + k + n) % n]; S[i].base = a / (2 * W + 1); }
  }
  // signed curvature (+ = turning left, toward +X-of-travel side)
  for (let i = 0; i < n; i++) {
    const a = S[(i - 4 + n) % n], b = S[(i + 4) % n];
    const da = Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz);
    S[i].curv = Math.atan2(Math.sin(da), Math.cos(da)) / (8 * STEP);
  }
  // berm height from smoothed curvature: outer edge raised up to 2 m
  for (let i = 0; i < n; i++) {
    let c = 0; for (let k = -10; k <= 10; k++) c += S[(i + k + n) % n].curv;
    c /= 21;
    S[i].berm = Math.sign(c) * Math.min(2.0, Math.max(0, Math.abs(c) - 0.03) * 16);
  }
  // pieces
  const nearestIndex = (x, z) => { let b = 0, bd = Infinity; S.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  let finishIndex = 0;
  for (const p of def.pieces) {
    const [len, fn] = profile(p);
    const i0 = nearestIndex(...p.at);
    for (let d = 0; d < len; d += STEP) {
      const s = S[(i0 + Math.round(d / STEP)) % n];
      s.h = Math.max(s.h, fn(d));
      if (p.type === 'sand') s.surface = 'sand';
      s.piece = p.type;
    }
    if (p.finish) finishIndex = (i0 + Math.round((p.up + p.top / 2) / STEP)) % n;
  }

  // height of the surface at sample i, lateral offset l (metres, + = left of travel)
  function heightAt(i, l) {
    const s = S[i], half = WIDTH / 2;
    const out = s.berm >= 0 ? -l : l;          // positive toward the outside of the turn
    const bermH = Math.abs(s.berm) * Math.pow(THREE.MathUtils.clamp((out + half) / WIDTH, 0, 1), 1.8);
    return 0.04 + s.base + s.h + bermH;
  }

  // ---- mesh: racing surface + shoulders sloping down into the floor ----
  const cols = LATERAL.length + 2;
  const pos = new Float32Array(n * cols * 3), col = new Float32Array(n * cols * 3), uv = new Float32Array(n * cols * 2), surf = new Float32Array(n * cols);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = S[i], nx = s.tz, nz = -s.tx;  // left of travel (body frame: forward +Z, left +X)
    const edgeL = heightAt(i, WIDTH / 2), edgeR = heightAt(i, -WIDTH / 2);
    const shL = 1.5 + (edgeL - s.base) * 1.2, shR = 1.5 + (edgeR - s.base) * 1.2;
    const shoulders = s.base - 0.03, stations = [[-(WIDTH / 2 + shR), shoulders], ...LATERAL.map(l => [l, null]), [WIDTH / 2 + shL, shoulders]];
    stations.forEach(([l, y], j) => {
      const k = (i * cols + j) * 3;
      pos[k] = s.x + nx * l; pos[k + 1] = y ?? heightAt(i, l); pos[k + 2] = s.z + nz * l;
      uv[(i * cols + j) * 2] = (l + 6) / 12; uv[(i * cols + j) * 2 + 1] = s.s / 6;   // texture: 12 m across, repeats every 6 m
      c.copy(SURFACES[s.surface].color);
      surf[i * cols + j] = s.surface === 'sand' && y === null ? 1 : 0;   // 1: the sand scan (ground.js)
      if (y !== null) c.lerp(SURFACES.floor.color, 0.6);
      c.offsetHSL(0, 0, (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453 % 1) * 0.03);
      col.set([c.r, c.g, c.b], k);
    });
  }
  const idx = [];
  for (let i = 0; i < n; i++) {
    const a = i * cols, b = ((i + 1) % n) * cols;
    for (let j = 0; j < cols - 1; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // ---- queries ----
  function nearest(x, z, hint) {
    let best = Infinity, bi = 0;
    const scan = (i) => { const p = S[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bi = i; } };
    if (hint === undefined) for (let i = 0; i < n; i++) scan(i);
    else for (let k = -80; k <= 80; k++) scan((hint + k + n) % n);
    const p = S[bi];
    const lateral = (x - p.x) * p.tz - (z - p.z) * p.tx;   // + = left of travel
    return { i: bi, dist: Math.sqrt(best), lateral };
  }

  // last flat, straight-ish sample at or before i: respawn there so the rider has run-up
  function safeBefore(i) {
    for (let k = 0; k < 120; k++) {
      const j = (i - k + n) % n, s = S[j];
      if (!s.piece && Math.abs(s.berm) < 0.3 && !S[(j + 10) % n].piece) return j;   // nearest flat spot behind, no extra run-up
    }
    return i;
  }

  // self-check
  console.assert(S.every(s => Number.isFinite(s.h) && Number.isFinite(s.berm)), 'track has NaN');
  console.assert(length > 400 && length < 1600, 'track length out of range: ' + length);

  return { def, samples: S, length, step: STEP, geometry: geo, heightAt, nearest, safeBefore, finishIndex,
    vertices: pos, indices: new Uint32Array(idx) };
}

// Tuff blocks along both edges (instanced, visual only for now).
export function tuffBlocks(track) {
  const S = track.samples, list = [];
  for (let i = 0; i < S.length; i += 3) {
    const s = S[i];
    for (const side of [1, -1]) {
      const edgeH = track.heightAt(i, side * WIDTH / 2);
      const l = side * (WIDTH / 2 + 1.5 + edgeH * 1.2 + 0.5);
      list.push({ x: s.x + s.tz * l, z: s.z - s.tx * l, rot: Math.atan2(s.tx, s.tz), k: (i / 3) % 2 });
    }
  }
  const geo = new THREE.BoxGeometry(0.5, 0.6, 1.1);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), list.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), white = new THREE.Color(0xf2f2f2), blue = new THREE.Color(0x1f4fd8);
  list.forEach((b, j) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot);
    m.compose(new THREE.Vector3(b.x, 0.3, b.z), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(j, m);
    mesh.setColorAt(j, b.k ? blue : white);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, list, size: [0.52, 0.6, 1.2] };
}

export const TRACKS = { sx1: SX1, sx2: SX2, sx3: SX3, mx1: MX1 };
