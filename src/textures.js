// Procedural, tileable track dirt: colour, normal and roughness maps from one height field.
// u runs across the track, v along it; tyre ruts run along v and repeat seamlessly.
import * as THREE from 'three';

function rng(seed) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

// tileable value noise with integer period
function makeNoise(seed) {
  const r = rng(seed), P = 256, tab = new Float32Array(P * P);
  for (let i = 0; i < tab.length; i++) tab[i] = r();
  return (x, y, period) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const at = (a, b) => tab[(((a % period) + period) % period) * P + (((b % period) + period) % period)];
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

export function makeDirtTextures(size = 1024, seed = 7) {
  const noise = makeNoise(seed), r = rng(seed + 1);
  const fbm = (u, v, base, oct) => { let s = 0, a = 0.5, f = base; for (let o = 0; o < oct; o++) { s += a * noise(u * f, v * f, f); a *= 0.5; f *= 2; } return s; };
  const H = new Float32Array(size * size), M = new Float32Array(size * size), STONE = new Uint8Array(size * size);

  // ruts: grooves along v at fixed u, wobbling periodically
  const ruts = [0.36, 0.44, 0.5, 0.57, 0.65].map(u0 => ({ u0, a: 0.01 + r() * 0.015, k: 1 + Math.floor(r() * 2), ph: r() * 6.28, w: 0.008 + r() * 0.006, d: 0.25 + r() * 0.2 }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    let h = fbm(u, v, 8, 6) * 0.6 + fbm(u, v, 48, 3) * 0.25;
    let rutWet = 0;
    for (const t of ruts) {
      const c = t.u0 + t.a * Math.sin(6.2832 * t.k * v + t.ph);
      const g = Math.exp(-(((u - c) / t.w) ** 2));
      h -= g * t.d; rutWet = Math.max(rutWet, g);
      h += Math.exp(-(((u - c - t.w * 1.8) / (t.w * 0.7)) ** 2)) * t.d * 0.25;   // pushed-up lip
    }
    H[i] = h;
    M[i] = Math.min(1, Math.max(0, (fbm(u, v, 3, 3) - 0.5) * 2.5) + rutWet * 0.45);
  }
  // clods and stones
  const blob = (cx, cy, rad, amp, stone) => {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const d2 = (dx * dx + dy * dy) / (rad * rad); if (d2 > 1) continue;
      const i = ((cy + dy + size) % size) * size + ((cx + dx + size) % size);
      H[i] += amp * (1 - d2); if (stone) STONE[i] = 1;
    }
  };
  for (let k = 0; k < 900; k++) blob(Math.floor(r() * size), Math.floor(r() * size), 3 + Math.floor(r() * 9), 0.06 + r() * 0.12, false);
  for (let k = 0; k < 500; k++) blob(Math.floor(r() * size), Math.floor(r() * size), 1 + Math.floor(r() * 3), 0.08, true);

  const col = new Uint8ClampedArray(size * size * 4), nrm = new Uint8ClampedArray(size * size * 4), rough = new Uint8ClampedArray(size * size * 4);
  const dry = [150, 112, 80], wet = [62, 42, 28], stoneC = [150, 145, 135];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, m = M[i], h = H[i];
    const shade = 0.82 + (h - 0.35) * 0.6 + (noise(x * 256 / size, y * 256 / size, 256) - 0.5) * 0.12;
    for (let c = 0; c < 3; c++) {
      let v = (dry[c] + (wet[c] - dry[c]) * m) * shade;
      if (STONE[i]) v = stoneC[c] * (0.8 + h * 0.3);
      col[i * 4 + c] = v;
    }
    col[i * 4 + 3] = 255;
    const hx = H[y * size + (x + 1) % size] - H[y * size + (x - 1 + size) % size];
    const hy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
    const s = 6, nx = -hx * s, ny = -hy * s, nl = Math.hypot(nx, ny, 1);
    nrm[i * 4] = (nx / nl * 0.5 + 0.5) * 255; nrm[i * 4 + 1] = (ny / nl * 0.5 + 0.5) * 255; nrm[i * 4 + 2] = (1 / nl * 0.5 + 0.5) * 255; nrm[i * 4 + 3] = 255;
    const rv = STONE[i] ? 0.65 : 0.97 - m * 0.4;   // wet mud has a sheen
    rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = rv * 255; rough[i * 4 + 3] = 255;
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;   // 8x read 3 big ground textures at grazing angles: a few % of the frame
    t.needsUpdate = true;
    return t;
  };
  return { map: tex(col, true), normalMap: tex(nrm, false), roughnessMap: tex(rough, false) };
}
