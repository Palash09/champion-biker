// Outdoor motocross venue (M7): daylight, rolling terrain carved around the track, forest, rocks, course stakes and
// tape, a paddock (pit tents, transporters), banners and covered grandstands with a seated crowd. Procedural, so it costs no credits;
// Tripo props can replace the trees, rocks and paddock pieces later the same way the stadium props were added.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WIDTH } from './track.js';
import { GROUPS } from './bike.js';
import { loadMesh, loadFan, shirtColor, instance, yawMatrix, startGate } from './venue.js';
import { promoBoardTexture } from './stadium.js';
import { scanMaterial } from './ground.js';

const SUN = new THREE.Vector3(40, 80, 30).normalize();   // main.js keeps the shadow light at this offset from the player

export function setupDayLighting(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(850);
  const u = sky.material.uniforms;
  u.turbidity.value = 5; u.rayleigh.value = 1.1; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(SUN);
  scene.add(sky);
  scene.fog = new THREE.Fog(0xc4d3e2, 260, 880);
  scene.environmentIntensity = 0.35;
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x3d4a22, 0.6); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffeccc, 3.6);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, far: 260 });
  scene.add(key, key.target);
  renderer.toneMappingExposure = 0.6;
  // a photographed sky (CC0, Poly Haven "Kloofendal 48d Partly Cloudy") replaces the drawn one when it arrives: it lights
  // the scene and is what bikes and helmets reflect. Its sun sits 3 degrees from SUN, so shadows already match it.
  new RGBELoader().loadAsync('assets/sky/outdoor_2k.hdr').then(hdr => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; pm.dispose();
    scene.background = hdr; scene.remove(sky);
    scene.fog.color.setRGB(0.42, 0.453, 0.547, THREE.LinearSRGBColorSpace);   // the photo's horizon, so distant hills fade into it
    Object.assign(SKY_LIGHT, { env: scene, hemi, key });
    tuneSky();
  }).catch(e => console.warn('sky photo not loaded, keeping the drawn sky', e));
  return key;
}

// light balance once the photo sky is in: it brings its own ambient light and sun glint, so the fill lights step back
const SKY_LIGHT = { envI: 0.6, hemiI: 0.15, keyI: 3.2 };
function tuneSky() { const L = SKY_LIGHT; if (!L.env) return; L.env.environmentIntensity = L.envI; L.hemi.intensity = L.hemiI; L.key.intensity = L.keyI; }
export const skyLight = Object.assign(v => { Object.assign(SKY_LIGHT, v); tuneSky(); }, { values: SKY_LIGHT });   // tuning hook

// small deterministic noise helpers
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ss = THREE.MathUtils.smoothstep;

export async function buildOutdoor(scene, world, RAPIER, track, scans) {
  const S = track.samples, n = S.length, G = track.def.ground;

  // ---- nearest track sample, via a 10 m bucket grid ----
  const B = 10, buckets = new Map(), key = (a, b) => a * 10007 + b;
  S.forEach((s, i) => { const k = key(Math.floor(s.x / B), Math.floor(s.z / B)); (buckets.get(k) || buckets.set(k, []).get(k)).push(i); });
  function near(x, z, R = 40) {
    let best = R * R, bi = -1; const r = Math.ceil(R / B), bx = Math.floor(x / B), bz = Math.floor(z / B);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (const i of buckets.get(key(bx + a, bz + b)) || []) {
      const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2; if (d < best) { best = d; bi = i; }
    }
    return { i: bi, d: bi < 0 ? Infinity : Math.sqrt(best) };
  }
  // how far the track's own mesh (surface + shoulders) reaches from the centre line at sample i
  const reach = i => WIDTH / 2 + 1.5 + (S[i].h + Math.abs(S[i].berm) + 0.04) * 1.2;

  // ---- paddock: a flat pad beside the start straight, on the side away from the infield ----
  const s0 = S[60], left = new THREE.Vector2(s0.tz, -s0.tx);   // start straight runs along +x; left of travel is -z here
  const pad = { x: s0.x + left.x * 40 + s0.tx * 20, z: s0.z + left.y * 40 + s0.tz * 20, w: 96, d: 34 };
  pad.yaw = Math.atan2(s0.tx, s0.tz);
  pad.h = G(pad.x, pad.z);
  const inPad = (x, z, grow = 0) => {
    const dx = x - pad.x, dz = z - pad.z, a = dx * s0.tx + dz * s0.tz, b = dx * left.x + dz * left.y;
    return Math.max(Math.abs(a) - pad.w / 2, Math.abs(b) - pad.d / 2) - grow;
  };

  // ---- grandstands: along straights, facing the track (sample range, side: +1 = left of travel) ----
  const stands = [[100, 240, -1, 15], [1296, 1396, 1, 12], [1420, 1480, 1, 9]].map(([a, b, sd, rows]) => {
    const A = S[a], Bs = S[b], u = new THREE.Vector3(Bs.x - A.x, 0, Bs.z - A.z), L = u.length(); u.normalize();
    const v = new THREE.Vector3(u.z, 0, -u.x).multiplyScalar(sd);   // away from the track
    let off = 0, h = 0;
    for (let k = a; k <= b; k++) { off = Math.max(off, (S[k].x - A.x) * v.x + (S[k].z - A.z) * v.z + reach(k) + 4); h += S[k].base; }
    const D = 1.2 + rows * 0.85 + 0.25;
    return { A, u, v, L, off, rows, D, h: h / (b - a + 1) };
  });
  const inStand = (x, z, grow = 0) => Math.min(...stands.map(st => {   // < 0 inside a stand's footprint
    const dx = x - st.A.x, dz = z - st.A.z, a = dx * st.u.x + dz * st.u.z, b = dx * st.v.x + dz * st.v.z - st.off;
    return Math.max(Math.abs(a - st.L / 2) - st.L / 2, Math.abs(b - st.D / 2) - st.D / 2) - grow;
  }));

  const standLevel = (x, z) => {   // ground under and around a stand is levelled to its base
    let best = null;
    for (const st of stands) {
      const dx = x - st.A.x, dz = z - st.A.z, a = dx * st.u.x + dz * st.u.z, b = dx * st.v.x + dz * st.v.z - st.off;
      const d = Math.max(0, Math.max(Math.abs(a - st.L / 2) - st.L / 2, Math.abs(b - st.D / 2) - st.D / 2));
      if (d < 10 && (!best || d < best.d)) best = { d, h: st.h };
    }
    return best;
  };

  // terrain height: natural ground, carved down to sit just under the track and its shoulders, flattened at the paddock
  function terrainH(x, z) {
    let h = G(x, z);
    const p = inPad(x, z); if (p < 12) h = THREE.MathUtils.lerp(pad.h, h, ss(p, 0, 12));
    const q = standLevel(x, z); if (q) h = THREE.MathUtils.lerp(q.h, h, ss(q.d, 0, 10));
    const { i, d } = near(x, z);
    if (i >= 0) { const r = reach(i); h = THREE.MathUtils.lerp(S[i].base - 0.12, h, ss(d, r, r + 14)); }
    return h;
  }

  // ---- terrain mesh + collider ----
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const s of S) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
  const PAD = 230, CELL = 2.5;
  x0 -= PAD; x1 += PAD; z0 -= PAD; z1 += PAD;
  const nx = Math.ceil((x1 - x0) / CELL) + 1, nz = Math.ceil((z1 - z0) / CELL) + 1;
  const H = new Float32Array(nx * nz), pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const grass = new THREE.Color(0.17, 0.30, 0.08), dry = new THREE.Color(0.38, 0.37, 0.15), dirt = new THREE.Color(0.34, 0.28, 0.19), c = new THREE.Color();
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const k = iz * nx + ix, x = x0 + ix * CELL, z = z0 + iz * CELL, h = terrainH(x, z);
    H[k] = h; pos.set([x, h, z], k * 3); uv.set([x / 2.5, z / 2.5], k * 2);
    const patch = ss(Math.sin(x / 17 + Math.cos(z / 13)) * Math.cos(z / 21 - x / 31), 0.2, 0.9);
    const lush = ss(Math.sin(x / 9 + z / 14) * Math.cos(z / 11 - x / 7), -0.3, 0.8);   // small clumps, darker
    c.copy(grass).lerp(dry, patch * 0.75).multiplyScalar(1.1 - lush * 0.25).offsetHSL(0, 0, (hash(x, z) - 0.5) * 0.08);
    const { i, d } = near(x, z, 30);
    if (i >= 0) c.lerp(dirt, 0.85 * (1 - ss(d + (hash(z, x) - 0.5) * 1.5, reach(i) + 0.3, reach(i) + 3.5)));   // a narrow, ragged worn edge
    if (inPad(x, z) < 2) c.lerp(dirt, 0.75);
    col.set([c.r, c.g, c.b], k * 3);
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let iz = 0, q = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) {
    const a = iz * nx + ix, b = a + nx;
    idx.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, scans?.grass   // scanned grass brightness and bumps; the vertex colours keep the green, dry and worn-dirt hues
    ? scanMaterial(scans.grass, { vertexColors: true, luma: true, tint: new THREE.Color(0.63, 0.63, 0.63) })
    : new THREE.MeshStandardMaterial({ vertexColors: true, map: grassTexture(), roughness: 0.95 }));
  terrain.receiveShadow = true;
  scene.add(terrain);
  world.createCollider(RAPIER.ColliderDesc.trimesh(pos, idx).setFriction(0.8).setCollisionGroups(GROUPS.ground));

  function groundAt(x, z) {   // bilinear on the terrain grid
    const fx = THREE.MathUtils.clamp((x - x0) / CELL, 0, nx - 1.001), fz = THREE.MathUtils.clamp((z - z0) / CELL, 0, nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, k = iz * nx + ix;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + nx] * (1 - u) + H[k + nx + 1] * u) * v;
  }

  // ---- forest: denser toward the edge so the trees close off the view ----
  const rand = rng(7), trees = [[], []];
  for (let t = 0; t < 26000 && trees[0].length + trees[1].length < 2200; t++) {
    const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
    const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
    const grove = ss(Math.sin(x / 31 + 1.7) * Math.cos(z / 27 - 0.4), 0.35, 0.8);   // groves in the infield
    if (rand() > 0.03 + 0.4 * grove + 0.94 * (1 - ss(edge, 30, 110))) continue;
    const { i, d } = near(x, z, 40); if (i >= 0 && d < reach(i) + 14) continue;
    if (inPad(x, z, -10) < 0 || inStand(x, z, 8) < 0) continue;
    trees[rand() < 0.55 ? 0 : 1].push({ x, z, y: groundAt(x, z) - 0.1, yaw: rand() * 6.28, s: 0.8 + rand() * 0.7, far: i < 0 });   // i < 0: more than 40 m from the track
  }
  // Tripo trees (assets/props), the procedural ones if a model is missing; instance tints vary the greens a little
  const [pine, oak, rockM, tentM] = await Promise.all(['pine', 'oak', 'rock', 'pittent'].map(n => loadMesh(`assets/props/${n}.glb`)));
  const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const tint = () => new THREE.Color().setHSL(0.24 + rand() * 0.06, 0.35 + rand() * 0.2, 0.8 + rand() * 0.25);
  const leafTint = () => new THREE.Color().setHSL(0.15 + rand() * 0.1, 0.15 + rand() * 0.15, 0.85 + rand() * 0.2);
  // Tripo trees near the track; the far forest (seen through the fog) uses the cheap procedural ones: 2,500-triangle trees by the thousand cost ~10 ms a frame
  [[pine, conifer, 0.62], [oak, broadleaf, 0.75]].forEach(([model, make, k], j) => {
    const cheap = { geometry: make(), material: foliage };
    instance(scene, model || cheap, trees[j].filter(t => !model || !t.far), (t, m) => yawMatrix(t.x, t.y, t.z, t.yaw, m, t.s * (model ? k : 1)), model ? leafTint : tint);
    if (model) instance(scene, cheap, trees[j].filter(t => t.far), (t, m) => yawMatrix(t.x, t.y, t.z, t.yaw, m, t.s), tint);
  });

  // ---- rocks: scattered off the track, a few near the edges ----
  const rocks = [];
  for (let t = 0; t < 4000 && rocks.length < 280; t++) {
    const x = x0 + PAD * 0.5 + rand() * (x1 - x0 - PAD), z = z0 + PAD * 0.5 + rand() * (z1 - z0 - PAD);
    const { i, d } = near(x, z, 40); if (i >= 0 && d < reach(i) + 3) continue;
    if (inPad(x, z, -4) < 0 || inStand(x, z, 3) < 0) continue;
    rocks.push({ x, z, y: groundAt(x, z) - 0.15, yaw: rand() * 6.28, s: 0.25 + rand() ** 2 * 1.4 });
  }
  if (rockM) rockM.geometry.scale(1.3, 0.55, 1.3);   // the Tripo boulder came out upright: lay it low and wide
  instance(scene, rockM || { geometry: rockGeometry(), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }) }, rocks,
    (r, m) => yawMatrix(r.x, r.y, r.z, r.yaw, m, r.s), () => new THREE.Color().setHSL(0.08, 0.06, 0.75 + rand() * 0.3));

  // ---- grass tufts along the track edges, where the camera sees the ground up close ----
  const tufts = [];
  for (let t = 0; t < 260000 && tufts.length < 26000; t++) {
    const i = Math.floor(rand() * n), s = S[i], sd = rand() < 0.5 ? 1 : -1, l = sd * (reach(i) + 0.6 + rand() ** 1.6 * 26);
    const x = s.x + s.tz * l + (rand() - 0.5) * 2, z = s.z - s.tx * l + (rand() - 0.5) * 2;
    if (rand() > ss(Math.sin(x / 3.1 + Math.cos(z / 2.3)) * Math.cos(z / 2.9 - x / 4.3), -0.1, 0.6)) continue;   // grass grows in clumps
    if (near(x, z, 20).d < reach(i) + 0.4 || inPad(x, z, -1) < 0 || inStand(x, z, 1) < 0) continue;
    tufts.push({ x, z, y: groundAt(x, z) - 0.03, yaw: rand() * 6.28, s: 0.5 + rand() * 0.7 });
  }
  instance(scene, { geometry: tuftGeometry(), material: new THREE.MeshStandardMaterial({ map: tuftTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }) },
    tufts, (t, m) => yawMatrix(t.x, t.y, t.z, t.yaw, m, t.s), () => new THREE.Color(0.30, 0.44, 0.14).multiplyScalar(1.25 + rand() * 0.5), false);   // upright cards catch less sun than the flat ground, so brighter than its green

  // ---- course stakes and tape along both edges of the track mesh ----
  const stakes = [];
  const tapeSides = [[], []];
  for (let i = 0; i < n; i += 6) {
    const s = S[i];
    [1, -1].forEach((sd, k) => {
      const edge = track.heightAt(i, sd * WIDTH / 2), l = sd * (WIDTH / 2 + 1.5 + (edge - s.base) * 1.2 + 0.4);
      const x = s.x + s.tz * l, z = s.z - s.tx * l, y = groundAt(x, z);
      stakes.push({ x, y, z });
      tapeSides[k].push(new THREE.Vector3(x, y + 0.8, z));
    });
  }
  instance(scene, { geometry: new THREE.CylinderGeometry(0.025, 0.03, 1, 5).translate(0, 0.5, 0), material: new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.8 }) },
    stakes, (p, m) => m.makeTranslation(p.x, p.y, p.z), null, false);
  const tapeMat = new THREE.MeshStandardMaterial({ map: tapeTexture(), side: THREE.DoubleSide, roughness: 0.7 });
  for (const pts of tapeSides) scene.add(ribbon([...pts, pts[0]], 0.06, tapeMat, 1.5));

  // ---- promo banner along the start straight, between the track and the paddock ----
  {
    const { tex, aspect } = promoBoardTexture(160), pts = [];
    for (let i = 4; i < 300; i += 4) {
      const s = S[i], l = WIDTH / 2 + 7, x = s.x + s.tz * l, z = s.z - s.tx * l;
      pts.push(new THREE.Vector3(x, groundAt(x, z) + 0.2, z));
    }
    scene.add(ribbon(pts, 1.0, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }), 1.0 * aspect));
  }

  // ---- paddock: pit tents in team colours and transporters ----
  const teams = [0xff6a00, 0x1f6fe0, 0x23a455, 0xd23030, 0x7d3fc8, 0xf0c020];
  const P = (a, b) => new THREE.Vector3(pad.x + s0.tx * a + left.x * b, pad.h, pad.z + s0.tz * a + left.y * b);
  if (tentM) {   // Tripo 3 x 3 m pop-up tents, white fabric tinted to each team's colour, two per team
    const list = Array.from({ length: 14 }, (_, k) => ({ p: P(-42 + k * 6.2, -6), c: new THREE.Color(teams[Math.floor(k / 2) % teams.length]).lerp(new THREE.Color(1, 1, 1), 0.25) }));
    instance(scene, tentM, list, (t, m) => yawMatrix(t.p.x, t.p.y, t.p.z, pad.yaw + Math.PI, m, 1), t => t.c);
  } else for (let k = 0; k < 10; k++) scene.add(tent(P(-40 + k * 9, -6), pad.yaw, teams[k % teams.length]));
  for (let k = 0; k < 5; k++) scene.add(truck(P(-38 + k * 18, 9), pad.yaw + Math.PI / 2, teams[(k + 2) % teams.length]));

  // ---- grandstands: stepped aluminium bleachers on a concrete frame, cantilever roof, promo boards, seated crowd ----
  const [fan, fanLo] = await Promise.all([loadFan(), loadFan('assets/props/spectator_lo.glb')]);
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8c8b86, roughness: 0.9 });
  const alu = new THREE.MeshStandardMaterial({ color: 0x9da2a6, roughness: 0.55, metalness: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x5b6166, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide });
  const fans = [];
  for (const st of stands) {
    // local frame: x = back from the front wall, y = up from the stand's base, z = along the stand
    const w = new THREE.Vector3().crossVectors(st.v, new THREE.Vector3(0, 1, 0));
    const start = w.dot(st.u) > 0 ? st.A : { x: st.A.x + st.u.x * st.L, z: st.A.z + st.u.z * st.L };
    const M = new THREE.Matrix4().makeBasis(st.v, new THREE.Vector3(0, 1, 0), w)
      .setPosition(start.x + st.v.x * st.off, st.h, start.z + st.v.z * st.off);
    const g = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(M); scene.add(g);
    const shape = new THREE.Shape(); shape.moveTo(0, -3); shape.lineTo(0, 1.1); shape.lineTo(1.2, 1.1);
    let d = 1.2, y = 1.1;
    for (let r = 0; r < st.rows; r++) { shape.lineTo(d, y += 0.42); shape.lineTo(d += 0.85, y); }
    const top = y;
    shape.lineTo(d, top + 1.1); shape.lineTo(d + 0.25, top + 1.1); shape.lineTo(d + 0.25, -3); shape.lineTo(0, -3);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: st.L, bevelEnabled: false }), [concrete, alu]);
    body.castShadow = body.receiveShadow = true; g.add(body);
    // roof on columns along the back, reaching out over the front rows
    const roofBack = top + 4.6, roofFront = top + 3.4, rd = st.D + 0.5;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(rd, 0.12, st.L + 1), steel);
    roof.position.set(st.D / 2 - 0.1, (roofBack + roofFront) / 2, st.L / 2); roof.rotation.z = Math.atan2(roofBack - roofFront, rd);
    roof.castShadow = true; g.add(roof);
    for (let z = 0; z <= st.L + 0.01; z += st.L / Math.max(1, Math.round(st.L / 8))) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, roofBack + 3, 8), steel);
      col.position.set(st.D, (roofBack - 3) / 2, z); col.castShadow = true; g.add(col);
    }
    // promo boards on the front wall, facing the track
    const { tex, aspect } = promoBoardTexture(160);
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = st.L / (0.9 * aspect);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(st.L, 0.9).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    board.position.set(-0.08, 0.6, st.L / 2);   // clear of the wall: closer z-fights at a distance g.add(board);
    // solid for the physics, so nobody rides through it
    const q = new THREE.Quaternion().setFromRotationMatrix(M), c = new THREE.Vector3(st.D / 2, top / 2, st.L / 2).applyMatrix4(M);
    world.createCollider(RAPIER.ColliderDesc.cuboid(st.D / 2, top / 2 + 1, st.L / 2).setTranslation(c.x, c.y, c.z).setRotation(q).setCollisionGroups(GROUPS.blocks));
    // seated crowd: about three in four seats taken, all facing the track
    const yaw = Math.atan2(-st.v.x, -st.v.z), p = new THREE.Vector3();
    for (let r = 0; r < st.rows; r++) for (let z = 0.5; z < st.L - 0.4; z += 0.62) {
      if (rand() > 0.75) continue;
      p.set(1.2 + r * 0.85 + 0.45, 1.1 + (r + 1) * 0.42 - 0.35, z + (rand() - 0.5) * 0.12).applyMatrix4(M);
      fans.push({ x: p.x, y: p.y, z: p.z, yaw: yaw + (rand() - 0.5) * 0.5, s: 0.94 + rand() * 0.12, near: r < 2 });
    }
  }
  if (fan) [[fan, fans.filter(f => f.near)], [fanLo || fan, fans.filter(f => !f.near)]].forEach(([mesh, list]) =>   // full model for the two front rows
    instance(scene, mesh, list, (f, m) => yawMatrix(f.x, f.y, f.z, f.yaw, m, f.s), () => shirtColor(rand), false));

  const gate = startGate(scene, track);
  // self-check: the terrain never pokes up through the racing surface
  console.assert(S.every((s, i) => i % 9 || groundAt(s.x, s.z) < track.heightAt(i, 0)), 'terrain above the track');
  return {
    gate, groundAt, terrain, centre: new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), radius: Math.max(x1 - x0, z1 - z0) / 2 - PAD,
    updateScreens() {}, update() {},
  };
}

// ---------- procedural pieces ----------
function grassTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g = cv.getContext('2d'), r = rng(3);
  g.fillStyle = '#d2d2d2'; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 40000; k++) {   // fine blades: many short, low-contrast strokes in random directions
    const x = r() * 512, y = r() * 512, v = 175 + r() * 70, a = r() * 6.28, l = 1.5 + r() * 3;
    g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function tapeTexture() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8;
  const g = cv.getContext('2d');
  for (let x = 0; x < 64; x += 16) { g.fillStyle = '#c8302a'; g.fillRect(x, 0, 8, 8); g.fillStyle = '#d8d8d8'; g.fillRect(x + 8, 0, 8, 8); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// vertical strip through points: bottom at the point, `h` tall; the texture repeats every `tile` metres
function ribbon(pts, h, mat, tile) {
  const p = [], u = [], ix = []; let along = 0;
  pts.forEach((q, k) => {
    if (k) along += q.distanceTo(pts[k - 1]);
    p.push(q.x, q.y, q.z, q.x, q.y + h, q.z); u.push(along / tile, 0, along / tile, 1);
    if (k < pts.length - 1) ix.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.setIndex(ix); g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}
// non-indexed geometry with one vertex colour and a little positional wobble (same position → same wobble)
function part(g, color, wobble = 0) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, c = new THREE.Color(color), cols = [];
  for (let i = 0; i < p.count; i++) {
    if (wobble) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = (hash(x * 3.1, z * 2.7 + y) - 0.5) * wobble; p.setXYZ(i, x * (1 + w), y + w * 0.5, z * (1 + w)); }
    const v = 0.85 + hash(i * 0.37, 1.3) * 0.3; cols.push(c.r * v, c.g * v, c.b * v);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}
function conifer() {
  const parts = [part(new THREE.CylinderGeometry(0.12, 0.22, 2.4, 6).translate(0, 1.2, 0), 0x4a3524)];
  for (let k = 0; k < 4; k++) parts.push(part(new THREE.ConeGeometry(2.3 - k * 0.5, 2.8, 9).translate(0, 2.4 + k * 1.45, 0), 0x2c4a22, 0.18));
  return mergeGeometries(parts);
}
function broadleaf() {
  const parts = [part(new THREE.CylinderGeometry(0.16, 0.28, 3.2, 6).translate(0, 1.6, 0), 0x4f3a28)];
  for (const [x, y, z, r] of [[0, 4.4, 0, 1.9], [1.2, 3.8, 0.4, 1.4], [-1.1, 3.9, -0.3, 1.5], [0.2, 3.7, 1.2, 1.3], [-0.3, 5.3, -0.2, 1.3]])
    parts.push(part(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), 0x3d5e26, 0.25));
  return mergeGeometries(parts);
}
function tuftGeometry() {   // three crossed cards, 0.3 m tall
  const g = [0, 1, 2].map(k => new THREE.PlaneGeometry(0.55, 0.3).translate(0, 0.15, 0).rotateY(k * Math.PI / 3));
  return mergeGeometries(g);
}
function tuftTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
  const g = cv.getContext('2d'), r = rng(11);
  for (let k = 0; k < 70; k++) {   // blades from the bottom edge, slightly curved, lighter at the tips
    const x = 8 + r() * 112, h = 40 + r() * 54, bend = (r() - 0.5) * 26, v = 175 + r() * 80;
    const grad = g.createLinearGradient(0, 96, 0, 96 - h); grad.addColorStop(0, `rgb(${v * 0.75},${v * 0.8},${v * 0.55})`); grad.addColorStop(1, `rgb(${v},${v},${v * 0.75})`);
    g.strokeStyle = grad; g.lineWidth = 1.5 + r() * 1.5;
    g.beginPath(); g.moveTo(x, 96); g.quadraticCurveTo(x + bend * 0.3, 96 - h * 0.6, x + bend, 96 - h); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function rockGeometry() {
  return part(new THREE.IcosahedronGeometry(1, 1).scale(1, 0.6, 0.85), 0x8a8478, 0.35);
}
function tent(at, yaw, color) {
  const g = new THREE.Group(); g.position.copy(at); g.rotation.y = yaw;
  const canvas = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.2, 4, 1, true), canvas); roof.rotation.y = Math.PI / 4; roof.position.y = 3.0; g.add(roof);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.3, 5.9), canvas); skirt.position.y = 2.3; g.add(skirt);
  for (const [x, z] of [[-2.9, -2.9], [2.9, -2.9], [-2.9, 2.9], [2.9, 2.9]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), steel); l.position.set(x, 1.2, z); g.add(l); }
  const back = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.2), canvas); back.position.set(0, 1.2, -2.9); g.add(back);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
function truck(at, yaw, color) {
  const g = new THREE.Group(); g.position.copy(at); g.rotation.y = yaw;
  const white = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.5, metalness: 0.2 }), stripe = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.7 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.55, 3.4, 12.5), white); box.position.set(0, 2.25, 0); g.add(box);
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.57, 0.6, 12.52), stripe); band.position.set(0, 1.4, 0); g.add(band);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.9, 2.4), stripe); cab.position.set(0, 1.95, 7.6); g.add(cab);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 0.05), dark); glass.position.set(0, 2.6, 8.82); g.add(glass);
  for (const z of [-4.8, -3.6, 4.0, 7.6]) for (const x of [-1.15, 1.15]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); g.add(w);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
