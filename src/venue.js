// Supercross night venue: stadium, lighting, crowd, Tripo props (tuff blocks, barrier walls, hay bales),
// procedural start gate, and their physics colliders.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildStadium, drawScreen, promoBoardTexture } from './stadium.js';
import { WIDTH } from './track.js';
import { GROUPS } from './bike.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const loadMesh = (url) => new Promise(res => loader.load(url, g => {
  let m = null; g.scene.traverse(o => { if (o.isMesh && !m) m = o; });
  m.updateWorldMatrix(true, false);
  res({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material });
}, undefined, () => res(null)));

// Spectator crowd: one Tripo model (full detail for the front rows, spectator_lo.glb at 600 triangles behind them); the instance colour paints only the shirt (the grey part of the texture) and each
// instance gets its own skin tone, so the copies don't read as clones with tinted skin
const SHIRTS = [0xf2f2f2, 0x1c1c1c, 0xc0392b, 0x1f4fa0, 0xe0b020, 0x2e7d32, 0xff7a00, 0x7a7a7a, 0x22305a, 0x8e24aa, 0x6d4c41, 0x00838f].map(c => new THREE.Color(c));
export const shirtColor = (rand) => SHIRTS[Math.floor(rand() * SHIRTS.length)];
export async function loadFan(url = 'assets/props/spectator.glb') {
  const fan = await loadMesh(url);
  if (!fan) return null;
  fan.material = fan.material.clone();
  fan.material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSkin;')
      .replace('#include <color_fragment>', `
      #ifdef USE_COLOR
      {
        vec3 t = diffuseColor.rgb, e = pow(t, vec3(1.0 / 2.2));   // masks measured on the texture's sRGB values
        float mx = max(e.r, max(e.g, e.b)), mn = min(e.r, min(e.g, e.b)), sat = (mx - mn) / max(mx, 1e-3);
        float lum = dot(t, vec3(0.299, 0.587, 0.114));
        float shirt = (1.0 - smoothstep(0.2, 0.28, sat)) * smoothstep(0.3, 0.42, mx);   // grey-olive tee
        float skin = smoothstep(0.26, 0.32, sat) * (1.0 - smoothstep(0.62, 0.72, sat)) * step(e.b, e.r) * step(e.g, e.r);
        float k = mix(0.6, 1.7, vSkin);
        vec3 s = mix(t * k, vec3(lum * k), clamp((k - 1.0) * 0.3, 0.0, 0.3));
        t = mix(t, s, skin);
        t = mix(t, vColor * lum * 2.3, shirt);
        diffuseColor.rgb = t;
      }
      #endif`);
  };
  return fan;
}

export function instance(scene, mesh, list, matrixOf, color, shadows = true) {
  const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
  const m = new THREE.Matrix4();
  list.forEach((it, i) => { im.setMatrixAt(i, matrixOf(it, m)); if (color) im.setColorAt(i, color(it, i)); });
  im.castShadow = shadows; im.receiveShadow = true;
  scene.add(im);
  return im;
}
export const yawMatrix = (x, y, z, yaw, m, s = 1) => m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s));

export function setupNightLighting(scene, renderer) {
  scene.background = new THREE.Color(0x05070d);
  scene.fog = new THREE.Fog(0x0a0d14, 160, 480);
  scene.environmentIntensity = 0.25;
  scene.add(new THREE.HemisphereLight(0xb8c8ff, 0x2a2018, 0.35));
  // the roof rigs light the floor evenly; one shadow-casting key light stands in for them
  const key = new THREE.DirectionalLight(0xfff3e0, 2.8);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 260 });
  scene.add(key, key.target);
  for (const [x, z] of [[-60, 0], [60, 0], [0, 35], [0, -35]]) {   // soft fill from the rigs
    const f = new THREE.DirectionalLight(0xdfe8ff, 0.35); f.position.set(x, 60, z); scene.add(f);
  }
  renderer.toneMappingExposure = 1.05;
  return key;
}

export async function buildVenue(scene, world, RAPIER, track, blocks) {
  const st = buildStadium(scene);

  // floor-edge barrier wall with sponsor banners
  const wallMesh = await loadMesh('assets/props/barrierwall.glb');
  const walls = [];
  for (let t = 0; t < st.per.total; t += 3) {
    const p = st.per.at(t + 1.5);
    walls.push({ x: p.x - p.nx * 0.4, z: p.z - p.nz * 0.4, yaw: Math.atan2(p.nx, p.nz) + Math.PI / 2 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.7, 1.5).setTranslation(p.x - p.nx * 0.4, 0.7, p.z - p.nz * 0.4)
      .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p.nx, p.nz) + Math.PI / 2)).setCollisionGroups(GROUPS.blocks));
  }
  if (wallMesh) instance(scene, wallMesh, walls, (w, m) => yawMatrix(w.x, 0, w.z, w.yaw, m), null, false);
  { // banner strip on the wall face
    const { tex, aspect } = promoBoardTexture(160);
    const tile = 0.95 * aspect;   // banner is 0.95 m tall: keep the text's true proportions
    const pos = [], uv = [], idx = [], n = Math.ceil(st.per.total / 2);
    for (let i = 0; i <= n; i++) {
      const p = st.per.at(i * 2), d = -0.72;
      pos.push(p.x + p.nx * d, 0.25, p.z + p.nz * d, p.x + p.nx * d, 1.2, p.z + p.nz * d);
      uv.push(-i * 2 / tile, 0, -i * 2 / tile, 1);
      if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide })));
  }

  // tuff blocks: Tripo model replaces the placeholder boxes
  const tuff = await loadMesh('assets/props/tuffblock.glb');
  if (tuff) {
    scene.remove(blocks.mesh);
    const white = new THREE.Color(1, 1, 1), soft = new THREE.Color(0.75, 0.8, 0.95);
    instance(scene, tuff, blocks.list, (b, m) => yawMatrix(b.x, 0, b.z, b.rot, m), (b) => b.k ? white : soft);
  }

  // crowd: 3D spectators in the front rows, painted crowd behind
  const [fan, fanLo] = await Promise.all([loadFan(), loadFan('assets/props/spectator_lo.glb')]);
  if (fan) {
    const rng = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const seats = st.seats.filter(s => s.y < 3.2 + 12 * 0.42 && rng() < 0.6);
    const front = s => s.y < 3.2 + 2.5 * 0.42;   // the two rows nearest the floor get the full model
    [[fan, seats.filter(front)], [fanLo || fan, seats.filter(s => !front(s))]].forEach(([mesh, list]) =>
      instance(scene, mesh, list, (s, m) => yawMatrix(s.x, s.y - 0.35, s.z, s.face + (rng() - 0.5) * 0.5, m, 0.95 + rng() * 0.12), () => shirtColor(rng), false));
  }

  // hay bales stacked along the start straight wall and by the tunnel
  const bale = await loadMesh('assets/props/haybale.glb');
  if (bale) {
    bale.geometry.scale(0.58, 0.38, 1);   // Tripo made it nearly cubic: squash to a real small square bale
    const list = [];
    const s0 = track.samples[0];
    for (let k = -4; k < 12; k++) for (let lvl = 0; lvl < 2; lvl++) {
      const along = k * 1.05, side = -(WIDTH / 2 + 4.2);
      list.push({ x: s0.x + s0.tx * along + s0.tz * side, y: lvl * 0.37, z: s0.z + s0.tz * along - s0.tx * side, yaw: Math.atan2(s0.tx, s0.tz) + (lvl ? 0.04 : 0) });
    }
    instance(scene, bale, list, (b, m) => yawMatrix(b.x, b.y, b.z, b.yaw, m));
  }

  const gate = startGate(scene, track);
  return {
    stadium: st, gate,
    updateScreens(lines) { for (const t of st.screens) drawScreen(t, lines); },
    update(dt) { st.ribbonTex.offset.x += dt * 0.04; },   // LED ribbon scrolls
  };
}

// Procedural starting gate across the start straight, one slot per rider. Panels hinge forward to drop.
export function startGate(scene, track, slots = 6, i = 17) {
  const s = track.samples[i], yaw = Math.atan2(s.tx, s.tz);
  const g = new THREE.Group();
  g.position.set(s.x, track.heightAt(i, 0), s.z); g.rotation.y = yaw;
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.8, roughness: 0.35 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xb4b4b4, roughness: 0.8, metalness: 0.1 });   // off-white: pure white blooms under the roof lights
  const stripe = new THREE.MeshStandardMaterial({ color: 0xff7a00, roughness: 0.5 });
  const w = WIDTH / slots;
  const base = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 0.4, 0.12, 0.5), steel); base.position.y = 0.06; g.add(base);
  const panels = [];
  for (let k = 0; k < slots; k++) {
    const x = -WIDTH / 2 + w * (k + 0.5);
    const hinge = new THREE.Group(); hinge.position.set(x, 0.12, 0.2); g.add(hinge);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.52, 0.04), paint); panel.position.y = 0.26; hinge.add(panel);
    const band = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.08, 0.045), stripe); band.position.y = 0.4; hinge.add(band);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), steel); post.position.set(x - w / 2, 0.37, 0); g.add(post);
    hinge.rotation.x = Math.PI / 2 - 0.05;   // dropped (lying forward on the dirt) until M4's race start
    panels.push(hinge);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  return { group: g, panels, setUp(up) { panels.forEach(p => p.rotation.x = up ? 0 : Math.PI / 2 - 0.05); } };
}
