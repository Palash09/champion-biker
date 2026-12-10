import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LINES, CLIPS } from './lines.js';
import { buildTrack, tuffBlocks, SURFACES, SX1, MX1, TRACKS, WIDTH } from './track.js';
import { openMenu } from './menu.js';
import { MenuMusic } from './music.js';
import { ROUNDS, POINTS, loadChamp, award, advance, table, roundUrl } from './champ.js';
import { Bike, BIKE_SPECS, CLASSES, GROUPS } from './bike.js';
import { makeDirtTextures } from './textures.js';
import { Roost } from './fx.js';
import { Rider } from './rider.js';
import { GameAudio, Announcer } from './audio.js';
import { Racer, ROSTER, LAPS, GATE_I, SPEEDS, gateSlot, standings, OFF_LIMIT } from './race.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildVenue, setupNightLighting } from './venue.js';
import { buildOutdoor, setupDayLighting, skyLight } from './outdoor.js';
import { makeMinimap } from './minimap.js';
import { makeSpeedo } from './speedo.js';
import { makeTouch } from './touch.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { track as trackEvent } from './analytics.js';
import { makePauseMenu } from './pause.js';
import { medals, medalFor, bestKey } from './trial.js';
import { loadScans, trackGroundMaterial, scanMaterial, meanOf } from './ground.js';

await RAPIER.init();
// track from ?track= (sx1/sx2/sx3 stadium, mx1 outdoor; the old ?venue=mx still works), picked in the menu
const Q = new URLSearchParams(location.search);
const DEF = TRACKS[Q.get('track')] || (Q.get('venue') === 'mx' ? MX1 : SX1);
const AUTO = Q.has('demo');   // demo/video capture: the player's bike rides itself
const AUTO_RESET = 5;   // seconds the player can be stuck (down, or throttling without moving) before the bike is reset for them
const TT = Q.has('tt');   // time trial: the player alone, one lap before the clock runs out (src/trial.js)
const CHAMP = (c => c && !c.done && Q.has('go') && ROUNDS[c.round] === DEF.key ? c : null)(Q.has('champ') && loadChamp());   // a championship round

// ---------- renderer / scene ----------
if (!document.createElement('canvas').getContext('webgl2')) {   // no 3D: say so instead of a blank page
  document.body.className = ''; document.body.innerHTML = '<p style="font: 500 18px Barlow, sans-serif; color: #ececf0; background: #0e0e10; position: fixed; inset: 0; margin: 0; display: grid; place-items: center; text-align: center; padding: 32px">Champion Biker needs WebGL 2, which this browser has turned off or does not support.<br>Try a current Chrome, Edge, Firefox or Safari, with hardware acceleration on.</p>';
  throw new Error('WebGL 2 unavailable');
}
// no MSAA on the canvas: the scene is drawn into the composer's buffers, so canvas MSAA only cost a full-screen resolve
const renderer = new THREE.WebGLRenderer({ antialias: false });
// GPU fill rate is the bottleneck: draw at most ~2.2M pixels (a 1080p screen), scaled further by auto quality
const quality = { level: 0, ms: 0, n: 0, scale: 1 };
const pixelRatio = () => Math.min(devicePixelRatio, 1.5, Math.max(1, Math.sqrt(2.2e6 / (innerWidth * innerHeight)))) * quality.scale;
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 900);
const DAY = DEF.outdoor || DEF.stadium === 'speedway';
const sun = DAY ? setupDayLighting(scene, renderer) : setupNightLighting(scene, renderer, DEF.stadium);   // sun, or the key light from the roof rigs
const composer = new EffectComposer(renderer);
const msaa = n => { for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = n; t.dispose(); } };
msaa(2);   // MSAA where the scene is actually drawn; 4x cost almost half the frame on night tracks (bloom blends into it)
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.9);
const bloomSize = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);   // glow is blurry anyway: half the pixels
bloom.enabled = !DAY;   // daylight bloom was barely visible and cost about a quarter of the frame
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- track ----------
const track = buildTrack(DEF);
const dirt = makeDirtTextures();
// scanned ground: dirt always, sand where the layout has a sand section, grass outdoors (3.3 MB of WebP at most)
const scans = await loadScans(['dirt', ...(track.samples.some(s => s.surface === 'sand') ? ['sand'] : []), ...(DEF.outdoor ? ['grass'] : [])], renderer)
  .catch(e => (console.warn('scanned ground not loaded, using the generated dirt', e), null));
const trackMesh = new THREE.Mesh(track.geometry, scans ? trackGroundMaterial(dirt, scans)
  : new THREE.MeshStandardMaterial({ vertexColors: true, ...dirt, normalScale: new THREE.Vector2(1.4, 1.4) }));
trackMesh.receiveShadow = true;
const blocks = DEF.outdoor ? null : tuffBlocks(track);   // outdoors: stakes and tape instead
scene.add(trackMesh); if (blocks) scene.add(blocks.mesh);
if (!DEF.outdoor) {
const floorDirt = Object.fromEntries(Object.entries(dirt).map(([k, t]) => { const c = t.clone(); c.repeat.set(200 / 9, 100 / 9); c.needsUpdate = true; return [k, c]; }));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 100), scans   // same average colour as before, scanned detail in 3 m tiles
  ? scanMaterial(scans.dirt, { repeat: [200 / 3, 100 / 3], tint: SURFACES.floor.color.clone().multiply(meanOf(dirt.map)) })
  : new THREE.MeshStandardMaterial({ color: SURFACES.floor.color, ...floorDirt }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(floor);
}
{ // start + finish lines
  const line = (i) => {
    const s = track.samples[i];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, 0.6), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.95 }));   // lit chalk, not glowing white
    m.rotation.set(-Math.PI / 2, Math.atan2(s.tx, s.tz), 0, 'YXZ');
    m.position.set(s.x, track.heightAt(i, 0) + 0.02, s.z);
    scene.add(m);
  };
  line(0); line(track.finishIndex);
}

// ---------- physics world ----------
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 120;
world.createCollider(RAPIER.ColliderDesc.trimesh(track.vertices, track.indices).setFriction(0.8).setCollisionGroups(GROUPS.ground));
if (!DEF.outdoor) world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 50).setTranslation(0, -0.5, 0).setFriction(0.8).setCollisionGroups(GROUPS.ground));
for (const b of blocks?.list || []) {   // solid tuff blocks
  const [w, h, l] = blocks.size;
  world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, l / 2).setTranslation(b.x, h / 2, b.z)
    .setRotation({ x: 0, y: Math.sin(b.rot / 2), z: 0, w: Math.cos(b.rot / 2) }).setFriction(0.5).setCollisionGroups(GROUPS.blocks));
}

const venue = DEF.outdoor ? await buildOutdoor(scene, world, RAPIER, track, scans) : await buildVenue(scene, world, RAPIER, track, blocks);
if (!DAY) {   // night stadiums: bikes and helmets reflect this stadium (floodlights, crowd, roof), not a grey studio
  const pm = new THREE.PMREMGenerator(renderer);
  scene.position.y = -8; scene.updateMatrixWorld(true);   // fromScene shoots from the origin: put it 8 m above the floor
  const env = pm.fromScene(scene, 0.02, 0.5, 700).texture;
  scene.position.y = 0; scene.updateMatrixWorld(true); pm.dispose();
  scene.environment = env; scene.environmentIntensity = 0.45;   // the real stadium is darker than the studio it replaces
}
const audio = new GameAudio();
const mic = new Announcer(audio, Object.keys(CLIPS));
// race class from ?bike= (B at the gate cycles it); every bike in the race shares the spec (the model sets the wheels)
const CLASS = BIKE_SPECS[new URLSearchParams(location.search).get('bike')] ? new URLSearchParams(location.search).get('bike') : 'mx450';
const spec = { ...BIKE_SPECS[CLASS] };

// ---------- racers: the player (#0) and 9 AI riders ----------
const racers = (TT ? ROSTER.slice(0, 1) : ROSTER).map((r, i) => new Racer(i, new Bike(RAPIER, world, spec), track));
const me = racers[0], bike = me.bike;
let hint = 0;   // player's nearest track sample
function respawn(i = track.safeBefore(track.nearest(...xz(), hint).i), r = me) {
  // a free spot: across the track first, then further back, never on top of another rider
  const S = track.samples, n = S.length;
  if (r.off) { i = r.off.from; r.off = null; }   // reset while off the track (R, crash): back where they left it, never further on
  let at = i, lat = 0;
  search: for (let back = 0; back < 60; back += 6) for (const l of [0, -2.4, 2.4, -1.2, 1.2, -3.2, 3.2]) {
    const j = track.safeBefore((i - back + n) % n), s = S[j], x = s.x + s.tz * l, z = s.z - s.tx * l;
    if (racers.every(o => o === r || Math.hypot(o.bike.body.translation().x - x, o.bike.body.translation().z - z) > 3)) { at = j; lat = l; break search; }
  }
  r.place(at, lat); r.stuck = 0;
  r.bike.ghost(2);   // passes through other bikes for a moment in case someone arrives right then
  if (r === me) hint = at;
  r.vis?.rider?.remount();
}
// the shadow light follows a point, moved only in whole shadow-map texels: a smoothly sliding shadow map makes
// fine detail (bleachers, crowds, roof shadows) shimmer and flicker
const SUN_OFF = new THREE.Vector3(40, 80, 30), sunQ = new THREE.Quaternion();
function followSun(p) {
  const c = sun.shadow.camera, texel = (c.right - c.left) / sun.shadow.mapSize.x;
  sunQ.setFromRotationMatrix(new THREE.Matrix4().lookAt(SUN_OFF, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
  const q = new THREE.Vector3().copy(p).applyQuaternion(sunQ.clone().invert());   // into the light's frame
  q.x = Math.round(q.x / texel) * texel; q.y = Math.round(q.y / texel) * texel;
  q.applyQuaternion(sunQ);
  sun.position.copy(q).add(SUN_OFF); sun.target.position.copy(q); sun.target.updateMatrixWorld();
}
const xz = () => { const t = bike.body.translation(); return [t.x, t.z]; };

// ---------- bike + rider visuals (one clone per racer) ----------
// ground height under any point (track surface, else the stadium floor), for falling riders
function groundAt(x, z) {
  const n = track.nearest(x, z, hint);
  return Math.abs(n.lateral) <= WIDTH / 2 + 1 ? track.heightAt(n.i, n.lateral) : venue.groundAt?.(x, z) ?? 0;
}
function rig(root) {
  const v = { group: new THREE.Group(), root };
  v.wheelF = root.getObjectByName('wheel_F'); v.wheelR = root.getObjectByName('wheel_R');
  v.steerPivot = new THREE.Group();
  v.steerPivot.position.copy(v.wheelF.position);
  v.wheelF.parent.add(v.steerPivot);
  v.wheelF.position.set(0, 0, 0);
  v.steerPivot.add(v.wheelF);
  v.restF = v.steerPivot.position.clone(); v.restR = v.wheelR.position.clone();
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  v.group.add(root); scene.add(v.group);
  return v;
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const [bikeGltf, riderGltf] = await Promise.all([
  loader.loadAsync(spec.model).catch(() => loader.loadAsync('assets/bike.glb')),   // class model not made yet: the stock bike
  loader.loadAsync('assets/rider.glb')]);
{ // model wheel positions drive the physics wheels
  const wf = bikeGltf.scene.getObjectByName('wheel_F'), wr = bikeGltf.scene.getObjectByName('wheel_R');
  spec.wheelR = wf.position.y; spec.wheelZ = [wf.position.z, wr.position.z];
  for (const r of racers) r.bike.wheels.forEach((w, i) => w.z = spec.wheelZ[i]);
}
// Team colour: coloured parts of the texture (the stock orange plastics, jersey, pants) take the team hue at the same
// brightness; light neutral parts (helmet, white panels) get a softer wash of it. Greys and blacks stay as they are.
// Finish, per pixel from the same colour: bodywork plastics glossy with a clear coat, mid greys metal (frame, engine,
// fork), near-black matte (seat, grips, tyres); wheels metal except the tyre; the rider's helmet glossy (top of the model).
function teamColour(root, hex) {
  const c = new THREE.Color(hex ?? 0xff6a00), team = hex == null ? new THREE.Color(-1, -1, -1) : c.clone().multiplyScalar(1 / Math.max(c.r, c.g, c.b));   // no team: stock colours
  root.traverse(o => {
    if (!o.isMesh || o.userData.finish) return;
    const part = o.isSkinnedMesh ? 3 : /wheel/i.test(o.name) ? 2 : 1;
    const src = o.material;
    if (part === 1) {   // shortcut: copies only standard properties, fine for these untextured-extras Tripo materials
      o.material = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(o.material, src);
      o.material.clearcoat = 1; o.material.clearcoatRoughness = 0.12;
      o.material.defines = { STANDARD: '', PHYSICAL: '' };
    } else o.material = src.clone();
    o.material.defines.FINISH = part; o.userData.finish = true;
    o.material.onBeforeCompile = sh => {
      sh.uniforms.team = { value: team };
      sh.vertexShader = 'varying float vBindY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBindY = position.y;');
      sh.fragmentShader = 'uniform vec3 team;\nvarying float vBindY;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec3 c0 = diffuseColor.rgb; float mx = max(c0.r, max(c0.g, c0.b)), mn = min(c0.r, min(c0.g, c0.b));
        float sat = (mx - mn) / max(mx, 1e-4), w = smoothstep(0.3, 0.55, sat);
        if (team.r >= 0.0) { vec3 c = mix(c0, team * mx, w);
          c = mix(c, c * mix(vec3(1.0), team, 0.55), (1.0 - w) * smoothstep(0.25, 0.6, mx));
          diffuseColor.rgb = c; }
        float dark = smoothstep(0.12, 0.04, mx);   // linear: near-black rubber, seat, grips
        float plastic = FINISH == 1 ? max(w, smoothstep(0.35, 0.6, mx)) * (1.0 - dark) : 0.0;
        float metal = FINISH == 3 ? 0.0 : FINISH == 2 ? 1.0 - dark : (1.0 - plastic) * (1.0 - dark);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        #if FINISH != 3
          roughnessFactor = metal * 0.38 + plastic * 0.32 + dark * 0.85;
          metalnessFactor = metal * 0.85;
        #else
          float fabric = max(w, smoothstep(0.35, 0.6, mx));   // jersey, pants, gloves: cloth, not vinyl; boots and armour keep the model's map
          roughnessFactor = mix(max(roughnessFactor, mix(roughnessFactor, 0.82, fabric)), 0.24, smoothstep(0.85, 0.87, vBindY));   // helmet shell
        #endif`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= plastic;
        #endif`);
    };
    o.material.customProgramCacheKey = () => 'team-finish';
  });
}
function riderClone(team) {
  const s = SkeletonUtils.clone(riderGltf.scene);
  teamColour(s, team);
  return { scene: s, animations: riderGltf.animations };
}
// Number plates: the rider's number on the front plate and both side panels, stuck onto whatever bike model is loaded
// (rays find the bodywork). White plates, black digits, a team-colour border.
const plateRay = new THREE.Raycaster();
function plateTexture(num, team) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = '#' + new THREE.Color(team ?? 0xff6a00).getHexString(); g.fillRect(0, 0, 256, 200);
  g.fillStyle = '#e8e8e8'; g.fillRect(12, 12, 232, 176);
  g.fillStyle = '#111'; g.font = 'bold 150px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(num), 128, 108, 220);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function addPlates(root, num, team) {
  const body = root.getObjectByName('body'); if (!body) return;
  root.updateMatrixWorld(true);
  const mat = new THREE.MeshStandardMaterial({ map: plateTexture(num, team), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
  const box = new THREE.Box3().setFromObject(body), size = box.getSize(new THREE.Vector3());
  const cast = (origin, dir) => {
    plateRay.set(root.localToWorld(origin.clone()), dir.clone().transformDirection(root.matrixWorld));
    return plateRay.intersectObject(body, true)[0];
  };
  const stick = (origin, dir, w, h, hit = cast(origin, dir)) => {
    if (!hit) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const p = root.worldToLocal(hit.point.clone()).addScaledVector(dir, -0.012);
    m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().negate());   // face back along the ray (local frame; lookAt would take a world point)
    root.add(m);
  };
  // side panels: under the back of the seat, behind the rider's leg; front plate: above the front wheel
  const sides = []; body.traverse(o => { if (o.material) { sides.push([o.material, o.material.side]); o.material.side = THREE.DoubleSide; } });   // Tripo normals can be flipped: hit both faces
  // side panel = the outermost bodywork in a small grid under the seat (one fixed ray can slip through a gap to the frame)
  for (const sd of [1, -1]) {
    let best = null, bestX = 0;
    for (const fz of [0.5, 0.6, 0.7]) for (const fy of [0.5, 0.56, 0.62, 0.68]) {
      const o = new THREE.Vector3(sd * size.x, box.min.y + size.y * fy, spec.wheelZ[1] * fz), hit = cast(o, new THREE.Vector3(-sd, 0, 0));
      const x = hit ? Math.abs(root.worldToLocal(hit.point.clone()).x) : 0;
      if (x > bestX + 0.01) { best = [o, hit]; bestX = x; }
    }
    if (best) stick(best[0], new THREE.Vector3(-sd, 0, 0), 0.24, 0.19, best[1]);
  }
  stick(new THREE.Vector3(0, box.min.y + size.y * 0.72, box.max.z + 0.5), new THREE.Vector3(0, -0.25, -1).normalize(), 0.2, 0.16);
  for (const [m, sd] of sides) m.side = sd;
}
const bikeTemplate = bikeGltf.scene.clone(true);   // clean copy: plates go on each bike after cloning
for (const r of racers) {
  r.vis = rig(r === me ? bikeGltf.scene : bikeTemplate.clone(true));
  teamColour(r.vis.root, r.team);
  addPlates(r.vis.root, r.num, r.team);
  r.vis.rider = new Rider(riderClone(r.team), r.vis.root);
  r.vis.rider.groundAt = groundAt;
}
const rider = me.vis.rider, bikeGroup = me.vis.group;

function updateVisual(r, dt, inp) {
  const v = r.vis, b = r.bike, t = b.body.translation(), q = b.body.rotation();
  v.group.position.set(t.x, t.y, t.z); v.group.quaternion.set(q.x, q.y, q.z, q.w);
  const [wf, wr] = b.wheels;
  v.steerPivot.position.y = v.restF.y + wf.comp;
  v.wheelR.position.y = v.restR.y + wr.comp;
  v.steerPivot.rotation.y = b.steer;
  v.wheelF.rotation.x += wf.spin * dt; v.wheelR.rotation.x += wr.spin * dt;
  const rd = v.rider;
  if (b.crash > 0 && !rd.crashed) rd.crash(b);
  else if (rd.crashed && b.crash <= 0 && !b.needsRespawn) rd.remount();   // bike stayed upright: hop back on
  rd.update(dt, b, inp);
}

// ---------- dirt roost (player only) ----------
const roost = new Roost(scene);
let wasAir = false;
function updateRoost(dt, inp) {
  const [wf, wr] = bike.wheels, q = bikeGroup.quaternion;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0);
  const sp = Math.abs(bike.speed || 0), sand = bike.surface === 'sand';
  if (wr.contact && wr.point && inp.thr > 0.1) {
    const rate = (25 + sp * 4 + (wr.slip ? 80 : 0)) * inp.thr * (sand ? 1.8 : 1);
    for (let k = Math.floor(rate * dt + Math.random()); k > 0; k--)
      roost.emit(wr.point.clone().addScaledVector(up, 0.08), fwd.clone().multiplyScalar(-(2 + sp * 0.35)).addScaledVector(up, 1.5 + Math.random() * 2.5), 1.6);
  }
  if (wasAir && bike.grounded) for (const w of bike.wheels) if (w.point) for (let k = 0; k < 25; k++)
    roost.emit(w.point.clone().addScaledVector(up, 0.05), fwd.clone().multiplyScalar(sp * 0.15).addScaledVector(up, 1 + Math.random() * 2), 3);
  wasAir = !bike.grounded;
  roost.update(dt);
}

// ---------- input ----------
const keys = {};
let camMode = 0;
addEventListener('keydown', e => {
  if (paused && pauseMenu.key(e)) return;   // the pause menu owns the keys while it is open
  keys[e.code] = true;
  if (e.code === 'KeyR' && race.phase === 'race') respawn();
  if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
  if (e.code === 'KeyB' && race.phase === 'gate' && !CHAMP) {   // next bike class (reloads with it)
    const u = new URL(location.href); u.searchParams.set('bike', CLASSES[(CLASSES.indexOf(CLASS) + 1) % CLASSES.length]); location.href = u;
  }
  if (e.code === 'Escape' && !menuOpen && (race.phase === 'gate' || race.phase === 'race')) setPaused(true);
  else if (e.code === 'Enter' && CHAMP && (race.phase === 'done' || race.phase === 'podium')) {   // next round, or the menu after the last
    scoreRound(); leaving = true; advance(CHAMP); if (CHAMP.done) trackEvent('champ_done', { pos: table(CHAMP).findIndex(r => r.num === me.num) + 1, bike: CLASS }); location.href = CHAMP.done ? location.pathname : roundUrl(CHAMP);
  }
  else if (e.code === 'Enter') resetRace();
  if (e.code === 'KeyQ' && !menuOpen) location.reload();   // back to the menu (it opens on load)
  if (e.code === 'KeyM') bike.event = { text: audio.toggleMute() ? 'Sound off' : 'Sound on', t: 1 };
});
addEventListener('keyup', e => { keys[e.code] = false; });
const touch = makeTouch();
const gpWas = [];
function readInput() {
  const k = (...c) => c.some(x => keys[x]) ? 1 : 0;
  const inp = {
    thr: k('KeyW'), brk: k('KeyS', 'Space'),
    steer: k('KeyA') - k('KeyD'),
    lean: k('ArrowUp') - k('ArrowDown'),
  };
  if (!inp.steer) inp.steer = k('ArrowLeft') - k('ArrowRight');
  if (touch.active) { inp.steer = inp.steer || touch.steer; inp.lean = inp.lean || touch.lean; }
  const gp = navigator.getGamepads?.()[0];
  if (gp) {
    const dz = v => Math.abs(v) > 0.12 ? v : 0;
    inp.thr = Math.max(inp.thr, gp.buttons[7]?.value || 0);
    inp.brk = Math.max(inp.brk, gp.buttons[6]?.value || 0);
    inp.steer = inp.steer || -Math.sign(gp.axes[0]) * Math.abs(dz(gp.axes[0])) ** 1.6;   // softer near centre
    inp.lean = inp.lean || -dz(gp.axes[3] ?? 0);
    const pressed = gp.buttons.map((b, i) => { const was = gpWas[i]; gpWas[i] = b.pressed; return b.pressed && !was; });   // this frame only
    if (paused) pauseMenu.pad(pressed);
    else {
      if (pressed[3]) camMode = (camMode + 1) % 3;
      if (pressed[8] && race.phase === 'race') respawn();
      if (pressed[9] && !menuOpen && (race.phase === 'gate' || race.phase === 'race')) setPaused(true);
    }
  }
  return inp;
}

// ---------- personal best lap (kept across races) ----------
const MEDALS = TT && medals(DEF.key), CUTOFF = TT && MEDALS[2][1];   // time trial: medal times, the clock runs to bronze
const BEST = TT ? bestKey(DEF.key, CLASS) : 'dirtBest_' + DEF.key;   // best lap per track (fresh key: the Classic and outdoor layouts changed)
const lap = { best: +localStorage[BEST] || 0 };

// ---------- race: gate → race → results → podium ----------
const gate = venue.gate;
const race = { phase: 'gate', t: 0, dropAt: 0, start: 0, holeshot: null, order: racers };
function resetRace() {
  if (race.phase === 'race' && !AUTO) trackEvent('restart', ev({ lap: me.laps + 1 }));
  racers.forEach((r, k) => {
    const g = gateSlot(k); r.place(g.i, g.l);
    Object.assign(r, { sector: 0, laps: 0, valid: false, racing: false, finished: false, finishTime: 0, lastLap: 0, bestLap: 0, stuck: 0, off: null, sendBack: undefined });
    r.vis.rider.remount();
  });
  hint = me.hint;
  gate.setUp(true); race.gateFall = 0;
  Object.assign(race, { endE: null, timeUp: false, ttTarget: 0, phase: 'gate', clock: 0, t: 0, dropAt: COUNT_FROM + 3, holeshot: null, shown: '' });
  race.slots = racers.map(r => { const p = r.bike.body.translation(); return [p.x, p.z]; });
  results.style.display = 'none'; podium.hide();
  mic.stop(); mic.say(LINES.gate(), true);
  race.leader = null; race.lastLapCalled = false; race.lap2Called = false; race.myPos = undefined; race.crashNext = race.airNext = 0;
}
function dropGate(now) {
  race.phase = 'race'; race.start = now;
  if (!AUTO) trackEvent('start', ev());
  for (const r of racers) { r.racing = true; r.valid = true; r.lapStart = now; }
  bike.event = TT ? { text: `GO! · GOLD IS ${fmt(MEDALS[0][1])}`, t: 2 } : { text: 'GO!', t: 1 };
  if (audio.ctx) { audio.beep(1320, 0.4); audio.gateDrop(); }
  mic.say(LINES.drop(), true);
}
const HOLD = { thr: 0, brk: 1, steer: 0, lean: 0 };
// analytics: what every race event carries
const ev = (x = {}) => ({ track: DEF.key, bike: CLASS, mode: CHAMP ? 'champ' : TT ? 'tt' : 'single', round: CHAMP ? CHAMP.round + 1 : 0, ...x });
addEventListener('pagehide', () => { if (race.phase === 'race' && !AUTO) trackEvent('quit', ev({ lap: me.laps + 1, pos: standings(racers).indexOf(me) + 1 })); });   // closed the tab, reloaded or went to the menu mid-race
const COUNT_FROM = 2;   // "Riders ready" for 2 s, then 3-2-1 and the gate drops on GO

// ---------- camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), flatFwd = new THREE.Vector3();
let camSnap = true;
function updateCamera(dt) {
  if (race.phase === 'podium') return podium.camera(camera, dt);
  const p = bikeGroup.position;
  flatFwd.set(0, 0, 1).applyQuaternion(bikeGroup.quaternion); flatFwd.y = 0; flatFwd.normalize();
  const [back, up] = [[6, 2.4], [3.2, 1.5], [12, 6]][camMode];
  const target = p.clone().addScaledVector(flatFwd, -back); target.y = p.y + up;
  if (DEF.outdoor) {   // faster outdoors: cancel the follow lag above stadium speeds (12 m/s) so the rider stays as close as on the SX track
    const v = bike.body.linvel(), sp = Math.hypot(v.x, v.z);
    if (sp > 12) target.addScaledVector(new THREE.Vector3(v.x, 0, v.z), (1 - 12 / sp) / 6);
  }
  target.y = Math.max(target.y, groundAt(target.x, target.z) + 1.2);   // above the ground under the camera (hills outdoors), not a fixed height
  if (camPos.distanceTo(target) > 30) camSnap = true;   // first frame or a jump (respawn, restart): start in place instead of swooping in
  const k = camSnap ? 1 : 1 - Math.exp(-6 * dt);
  camPos.lerp(target, k);
  camLook.lerp(p.clone().add(new THREE.Vector3(0, 0.9, 0)), camSnap ? 1 : 1 - Math.exp(-12 * dt));
  camSnap = false;
  // a hillside between the camera and the rider (corners over crests): lift the camera until the line of sight clears it
  const ly = p.y + 0.9;
  camPos.y = Math.max(camPos.y, groundAt(camPos.x, camPos.z) + 1.2);
  for (let t = 0.1; t < 0.95; t += 0.1) {
    const g = groundAt(camPos.x + (p.x - camPos.x) * t, camPos.z + (p.z - camPos.z) * t) + 0.4;
    if (camPos.y + (ly - camPos.y) * t < g) camPos.y = Math.min(p.y + up + 8, (g - ly * t) / (1 - t));
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  followSun(p);
}

// ---------- pause: the race freezes, the camera cuts between riders and wide stadium shots ----------
let paused = false;
const pauseCam = { shot: -1, t: 0 };
const pauseMenu = makePauseMenu({ audio, onResume: () => setPaused(false), onRestart: () => { setPaused(false); resetRace(); }, onMenu: () => location.reload() });
function pauseStatus() {
  const where = (CHAMP ? `Championship · Round ${CHAMP.round + 1} of ${ROUNDS.length} · ` : '') + DEF.name;
  if (race.phase !== 'race') return where + ' · at the gate';
  if (TT) return `Time trial · ${DEF.name} · ${fmt(Math.max(0, CUTOFF - ttElapsed()))} left`;
  return `${where} · Lap ${Math.min(me.laps + 1, LAPS)} of ${LAPS} · P${standings(racers).indexOf(me) + 1}`;
}
function setPaused(on) {
  paused = on; document.body.classList.toggle('paused', on);
  if (on) { for (const k in keys) keys[k] = false; pauseMenu.open(pauseStatus()); } else pauseMenu.close();   // no key stays held across the pause
  pauseCam.shot = -1; pauseCam.t = 0;
  audio.paused = on; if (audio.ctx) on ? audio.ctx.suspend() : audio.ctx.resume();
  if (!on) acc = 0;
}
const SHOT_LEN = 4.5, _v = new THREE.Vector3();
function updatePauseCamera(dt) {
  pauseCam.t -= dt;
  if (pauseCam.t <= 0) { pauseCam.shot++; pauseCam.t = SHOT_LEN; }
  const k = pauseCam.shot, u = SHOT_LEN - pauseCam.t;
  if (k % 4 === 3) {   // wide: slow pan across the stadium
    const a = k * 1.3 + u * 0.05;
    if (venue.centre) { const c = venue.centre, R = venue.radius * 0.9; camera.position.set(c.x + Math.cos(a) * R, c.y + 45, c.z + Math.sin(a) * R); camera.lookAt(c); }
    else { camera.position.set(Math.cos(a) * 70, 26, Math.sin(a) * 45); camera.lookAt(0, 0, 0); }
    return;
  }
  const r = racers[(k * 5 + 1) % racers.length], p = _v.copy(r.bike.body.translation());   // close-up orbiting a rider
  const yaw = Math.atan2(r.track.samples[r.hint].tx, r.track.samples[r.hint].tz), a = yaw + (k % 2 ? 0.7 : -2.4) + u * 0.12;
  camera.position.set(p.x + Math.sin(a) * 4.5, p.y + 1.3 + (k % 3) * 0.5, p.z + Math.cos(a) * 4.5);
  camera.lookAt(p.x, p.y + 0.9, p.z);
}

// ---------- loop ----------
function tick(inp) {
  const dt = world.timestep;
  race.clock += dt; const now = race.clock * 1000;   // race time in ms, advanced by the physics (not the wall clock)
  if (race.phase === 'gate') {
    if (!menuOpen) race.t += dt;   // the countdown waits for the menu
    // hold every bike exactly on its slot (only vertical settling allowed) so nobody creeps or rolls back
    racers.forEach((r, k) => {
      const b = r.bike.body, p = b.translation(), v = b.linvel(), [x, z] = race.slots[k];
      b.setTranslation({ x, y: p.y, z }, true); b.setLinvel({ x: 0, y: Math.min(v.y, 0), z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
    const left = Math.ceil(race.dropAt - race.t), text = race.t < COUNT_FROM ? 'Riders ready…' : String(left);
    if (text !== race.shown) { race.shown = text; bike.event = { text, t: 1.1 }; if (audio.ctx && race.t >= COUNT_FROM) audio.beep(660); }
    if (race.t >= race.dropAt) dropGate(now);
  }
  for (const r of racers) {
    let i = HOLD;
    if (race.phase !== 'gate') i = r === me && !me.finished && !AUTO ? inp : r.drive(racers, SPEEDS);
    // the AI's throttle drives its engine sound; at the gate they blip the throttle through the countdown
    r.lastInput = race.phase === 'gate' && r.ai ? { thr: race.t > COUNT_FROM ? 0.45 + 0.4 * Math.sin(race.clock * 6 + r.idx * 1.7) : 0.05 } : i;
    r.bike.step(dt, i, SURFACES);
  }
  world.step();
  let near;
  for (const r of racers) {
    const n = r.update(now);
    r.bike.surface = Math.abs(n.lateral) <= WIDTH / 2 + 0.5 ? track.samples[n.i].surface : DEF.outdoor ? 'grass' : 'floor';
    if (r === me) near = n;
    if (race.phase === 'gate') continue;
    // course cut, or an AI rider out on the grass too long: back on the track where they left it
    if (r.sendBack !== undefined || (r.ai && !r.finished && r.off?.t > OFF_LIMIT)) {
      const cut = r.sendBack !== undefined, i = cut ? r.sendBack : r.off.from;
      r.sendBack = undefined; r.off = null; respawn(i, r);
      if (r === me && cut) bike.event = { text: 'COURSE CUT: back where you left the track', t: 2.5 };
    }
    if (r.racing && !r.finished && r.laps >= LAPS) {
      r.finished = true; r.finishTime = now - race.start;
      if (r === me) finishRace();
    }
    if (!TT && r.laps === 0 && !race.holeshot && r.hint > HOLESHOT_I && r.hint < HOLESHOT_I + 40) {
      race.holeshot = r; audio.ctx && audio.cheer(0.7); mic.say(LINES.holeshot(r), true); bike.event = { text: `HOLESHOT: ${r === me ? 'YOU!' : '#' + r.num + ' ' + r.name}`, t: 2 };
    }
    if (r.ai || r.finished) {   // AI (and the player after the flag) get back up by themselves
      r.stuck = Math.abs(r.bike.speed) < 0.8 && r.bike.crash <= 0 ? r.stuck + dt : 0;
      if (r.bike.needsRespawn || r.stuck > 2.5) { r.stuck = 0; respawn(track.safeBefore(r.hint), r); }
      // stay a ghost until clear of everyone, so two bikes never pop apart
      if (r.bike.ghostT > 0 && r.bike.ghostT < 0.1 && racers.some(o => o !== r && Math.hypot(o.bike.body.translation().x - r.bike.body.translation().x, o.bike.body.translation().z - r.bike.body.translation().z) < 2)) r.bike.ghostT = 0.5;
    } else if (race.phase === 'race') {   // the player: down or not moving for 5 s without pressing R, reset for them
      r.stuck = r.bike.needsRespawn || (Math.abs(r.bike.speed) < 0.8 && r.bike.crash <= 0 && (r.lastInput?.thr > 0.1 || r.off)) ? r.stuck + dt : 0;   // waiting on purpose doesn't count
      const left = Math.ceil(AUTO_RESET - r.stuck);
      if (r.stuck >= AUTO_RESET) { respawn(); bike.event = null; }
      else if (r.stuck > 2 || r.bike.needsRespawn) bike.event = { text: `Press R to reset · auto in ${left}`, t: 0.5 };   // replaces the bike's own "Press R" line
    }
  }
  hint = me.hint;
  if (TT && race.phase === 'race' && !me.finished && ttElapsed() > CUTOFF) {   // the clock ran out before the line
    race.phase = 'done'; race.doneAt = performance.now(); race.timeUp = true; race.endE = CUTOFF;
    bike.event = { text: "TIME'S UP", t: 3 };
  }
  if (me.valid && me.lastLap && !race.timeUp && (!lap.best || me.lastLap < lap.best)) { lap.best = me.lastLap; localStorage[BEST] = lap.best; }
  return near;
}
// the holeshot is called in the first turn: the first banked sample after the gate
const HOLESHOT_I = (() => { const S = track.samples; for (let i = GATE_I + 20; i < S.length; i++) if (Math.abs(S[i].berm) > 0.3) return i; return 60; })();

// ---------- HUD, results, podium ----------
const hud = document.getElementById('hud'), speedo = makeSpeedo(document.getElementById('speed')), evt = document.getElementById('event');
const board = document.getElementById('board'), results = document.getElementById('results');
const fmt = t => t ? (t / 1000).toFixed(2) + 's' : '--';
const label = r => r === me ? 'YOU' : `#${r.num} ${r.name}`;
const ttElapsed = () => race.endE ?? race.clock * 1000 - race.start;   // time trial: ms since the gate dropped, frozen at the end
function finishRace() {
  if (TT) {   // one lap done: the time against the medals (a lap with a cut has no time)
    if (race.timeUp) return;   // crossed the line after the clock ran out
    const t = me.lastLap, m = medalFor(t, MEDALS);
    race.phase = 'done'; race.doneAt = performance.now(); race.endE = me.finishTime;
    bike.event = { text: !t ? 'COURSE CUT: not timed' : `${m ? m.toUpperCase() + ' · ' : ''}${fmt(t)}${lap.best && t < lap.best ? ' · NEW BEST' : ''}`, t: 3 };
    if (m) audio.ctx && audio.cheer(m === 'Gold' ? 1 : 0.6);
    if (!AUTO) trackEvent('finish', ev());
    return;
  }
  bike.event = { text: `FINISHED P${standings(racers).indexOf(me) + 1}`, t: 3 };
  race.phase = 'done'; race.doneAt = performance.now();
  audio.ctx && audio.cheer(1);
  const order = standings(racers), p = order.indexOf(me) + 1;
  if (!AUTO) trackEvent('finish', ev({ pos: p }));
  if (p === 1) mic.say(LINES.youWin(), true); else { mic.say(LINES.wins(order[0]), true); mic.say(LINES.youFinish(p), false, true); }
}
// championship: score this round once (finishing order when the results first show), then the series table
let scored = false, leaving = false;   // once per page: the results refresh every 0.5 s, also after Enter moved the series on
const scoreRound = () => { if (CHAMP && !scored) { scored = true; award(CHAMP, standings(racers).map(r => r.num)); } };
function champTable() {
  const last = CHAMP.round === ROUNDS.length - 1, rows = table(CHAMP), got = CHAMP.results[CHAMP.round];
  const head = last ? (rows[0].num === me.num ? 'You are the champion' : `Champion: #${rows[0].num} ${rows[0].name}`) : `Championship after round ${CHAMP.round + 1} of ${ROUNDS.length}`;
  return `<div class="champ"><h3>${head}</h3><table>${rows.map((r, k) => `<tr class="${r.num === me.num ? 'me' : ''}"><td>${k + 1}</td><td>${r.num === me.num ? 'YOU' : '#' + r.num + ' ' + r.name}</td><td class="gain">+${POINTS[got.indexOf(r.num)] ?? 0}</td><td class="pts">${r.pts}</td></tr>`).join('')}</table></div>`;
}
function showResults() {
  if (leaving) return;
  if (TT) {
    const t = race.timeUp ? 0 : me.lastLap, m = medalFor(t, MEDALS), bm = medalFor(lap.best, MEDALS);
    results.querySelector('.card').innerHTML = `<h2>TIME TRIAL — ${DEF.name.toUpperCase()} · ${spec.name}</h2>
      <div class="champ" style="margin:0;padding:0;border:0"><h3>${race.timeUp ? "Time's up: the clock beat you" : t ? `${fmt(t)}${m ? ' · ' + m : ''}` : 'Course cut: not timed'}</h3></div>
      <table>${MEDALS.map(([n, x]) => `<tr class="${n === m ? 'me' : ''}"><td>${n}</td><td>${fmt(x)}</td><td>${lap.best && lap.best <= x ? 'won' : ''}</td></tr>`).join('')}</table>
      <div class="hint">Your best ${fmt(lap.best)}${bm ? ' · ' + bm : ''}<br>Enter: try again · Q: main menu</div>`;
    results.style.display = 'flex';
    return;
  }
  scoreRound();
  const order = standings(racers), leader = order[0];
  results.querySelector('.card').innerHTML = `<h2>RESULTS — ${CHAMP ? `ROUND ${CHAMP.round + 1} · ` : ''}${DEF.name.toUpperCase()}</h2><table>${order.map((r, k) =>
    `<tr class="${r === me ? 'me' : ''}"><td>${k + 1}</td><td>${label(r)}</td><td>${r.finished ? (k ? '+' + ((r.finishTime - leader.finishTime) / 1000).toFixed(2) + 's' : fmt(r.finishTime)) : (r.laps < LAPS ? `${LAPS - r.laps} lap${LAPS - r.laps > 1 ? 's' : ''} to go` : '')}</td><td>best ${fmt(r.bestLap)}</td></tr>`).join('')}</table>
    ${CHAMP ? champTable() : ''}
    <div class="hint">${race.holeshot ? 'Holeshot: ' + label(race.holeshot) + ' · ' : ''}${CHAMP ? (CHAMP.round < ROUNDS.length - 1 ? `Enter: round ${CHAMP.round + 2}, ${TRACKS[ROUNDS[CHAMP.round + 1]].name}` : 'Enter: back to the menu') : 'Enter: race again'}</div>`;
  results.style.display = 'flex';
  results.classList.toggle('side', race.phase === 'podium');   // out of the way of the podium
}

// announcer: lead changes, final lap, your crashes and big air, filler when it's quiet
function commentary() {
  const order = standings(racers), lead = order[0];
  if (race.clock * 1000 - race.start > 8000 && race.leader && lead !== race.leader) mic.say(LINES.lead(lead));
  race.leader = lead;
  if (!race.lastLapCalled && lead.laps === LAPS - 1 && LAPS > 1) { race.lastLapCalled = true; mic.say(LINES.whiteFlag(), true); }
  else if (!race.lap2Called && lead.laps === 1 && LAPS > 2) { race.lap2Called = true; mic.say(LINES.lap2()); }
  // your position changes: who you passed / who got you (not in the first seconds, when everyone shuffles)
  const p = order.indexOf(me);
  if (race.myPos !== undefined && race.clock * 1000 - race.start > 6000) {
    if (p < race.myPos) mic.say(LINES.youPass(order[p + 1]));
    else if (p > race.myPos) mic.say(LINES.passedBy(order[p - 1]));
  }
  race.myPos = p;
  for (const r of racers) {   // AI crashes
    if (r !== me && r.bike.crash > 0 && !r.downCalled) mic.say(LINES.down(r));
    r.downCalled = r.bike.crash > 0;
  }
  // your crashes and big air: called now and then, not every time (they were on repeat)
  const t = race.clock;
  if (bike.crash > 0 && !race.crashCalled) { race.crashCalled = true; if (t > (race.crashNext || 0)) { race.crashNext = t + 40; mic.say(LINES.crash(), true); } }
  if (bike.crash <= 0) race.crashCalled = false;
  if (!bike.grounded && bike.airTime > 1.5 && !race.airCalled) { race.airCalled = true; if (t > (race.airNext || 0) && Math.random() < 0.5) { race.airNext = t + 60; mic.say(LINES.air()); } }
  if (bike.grounded) race.airCalled = false;
  mic.idle(LINES.idle);
}
const podium = makePodium();
function makePodium() {
  // three steps on the infield floor next to the start straight, clear of the track
  const s = track.samples[GATE_I + 20];
  let spot = null;
  for (let d = 12; d < 40 && !spot; d += 2) for (const sd of [1, -1]) {
    const x = s.x + s.tz * d * sd, z = s.z - s.tx * d * sd;
    if (!spot && track.nearest(x, z, GATE_I).dist > 9 && (DEF.outdoor || Math.abs(x) < 80 && Math.abs(z) < 35)) spot = new THREE.Vector3(x, venue.groundAt?.(x, z) ?? 0, z);
  }
  const g = new THREE.Group(); g.position.copy(spot); g.visible = false; scene.add(g);
  const face = Math.atan2(-s.tz, s.tx);   // face roughly toward the start straight
  g.rotation.y = face;
  const mat = new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: 0.85 }), trim = new THREE.MeshStandardMaterial({ color: 0xff7a00 });
  const steps = [[0, 1.2], [-1.6, 0.85], [1.6, 0.6]];   // 1st centre, 2nd left, 3rd right
  steps.forEach(([x, h], k) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.4), mat); m.position.set(x, h / 2, 0); m.castShadow = m.receiveShadow = true; g.add(m);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 1.42), trim); band.position.set(x, h - 0.1, 0); g.add(band);
    const c = document.createElement('canvas'); c.width = c.height = 128; const x2 = c.getContext('2d');
    x2.fillStyle = '#111'; x2.font = '900 100px Arial'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(k + 1, 64, 70);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    num.position.set(x, h * 0.45, 0.71); g.add(num);
  });
  const light = new THREE.SpotLight(0xffffff, 90, 30, 0.5, 0.6); light.position.set(0, 12, 6); light.target = g; g.add(light);
  let figures = [], mixers = [], ang = 0;
  return {
    show(order) {
      this.hide(); g.visible = true;
      order.slice(0, 3).forEach((r, k) => {
        const f = riderClone(r.team).scene; f.scale.setScalar(1.78); f.rotation.y = -Math.PI / 2;
        const holder = new THREE.Group(); holder.add(f); holder.position.set(steps[k][0], steps[k][1], 0); g.add(holder);
        const mx = new THREE.AnimationMixer(f), clip = riderGltf.animations.find(a => a.name === 'celebrate');
        if (clip) mx.clipAction(clip).play();
        mx.update(k * 0.7);   // out of sync, not a dance troupe
        figures.push(holder); mixers.push(mx);
      });
    },
    hide() { g.visible = false; figures.forEach(f => g.remove(f)); figures = []; mixers = []; },
    update(dt) { mixers.forEach(m => m.update(dt)); },
    camera(cam, dt) {
      ang += dt * 0.15;
      const c = g.localToWorld(new THREE.Vector3(Math.sin(ang) * 2.5, 2.4, 6.5));
      cam.position.lerp(c, 1 - Math.exp(-2 * dt)); cam.lookAt(g.localToWorld(new THREE.Vector3(0, 1.9, 0)));
      followSun(g.position);
    },
  };
}

function updateHud(now, dt) {
  const order = standings(racers), p = order.indexOf(me) + 1;
  const lapNo = Math.min(LAPS, me.laps + 1);
  if (TT) {   // time trial: the run time counting up next to the three times to beat; bronze is the limit
    const e = ttElapsed(), racing = race.phase === 'race', t = race.phase === 'done' && !race.timeUp ? me.lastLap : 0;
    const target = racing ? MEDALS.findIndex(([, x]) => e < x) : -1;
    const rows = MEDALS.map(([n, x], k) => {
      const cls = t ? (t <= x ? 'won' : 'miss') : racing && e >= x || race.timeUp ? 'miss' : k === target ? 'target' : '';
      const note = cls === 'target' ? `${((x - e) / 1000).toFixed(1)}s left` : cls === 'won' ? 'won' : k === 2 ? 'time limit' : '';
      return `<div class="${cls}"><b>${n}</b><span>${fmt(x)}</span><i>${note}</i></div>`;
    }).join('');
    hud.innerHTML = race.phase === 'gate' ? `<div id="pos">GATE</div>Time trial · ${spec.name} · 1 lap<div class="tt"><small>Times to beat</small>${rows}</div>Your best ${fmt(lap.best)}<br><small>B: change bike</small>`
      : `<div id="pos"${racing && CUTOFF - e < 10000 ? ' style="color:#ff5a3c"' : ''}>${(Math.max(0, Math.min(e, CUTOFF)) / 1000).toFixed(2)}s</div><div class="tt">${rows}</div>Your best ${fmt(lap.best)}`;
    if (racing && target !== race.ttTarget) {   // a medal time just went by: say what is left to chase
      if (race.ttTarget >= 0 && target > race.ttTarget) bike.event = { text: `${MEDALS[target - 1][0].toUpperCase()} GONE · ${MEDALS[target][0].toUpperCase()} AT ${fmt(MEDALS[target][1])}`, t: 2.5 };
      race.ttTarget = target;
    }
  }
  else hud.innerHTML = race.phase === 'gate' ? `<div id="pos">GATE</div>${CHAMP ? `Round ${CHAMP.round + 1} of ${ROUNDS.length} · ` : ''}${spec.name} · ${LAPS} lap${LAPS > 1 ? "s" : ""} · ${racers.length} riders${CHAMP ? '' : '<br><small>B: change bike</small>'}`
    : `<div id="pos">P${p}<span style="font-size:20px">/${racers.length}</span></div>Lap ${me.finished ? LAPS : lapNo}/${LAPS}<br>Time ${fmt(me.finished ? me.finishTime : race.clock * 1000 - race.start)}<br>Last ${fmt(me.lastLap)}<br>Best ${fmt(lap.best)}`;
  board.innerHTML = TT ? '' : order.map((r, k) => `<div class="${r === me ? 'me' : ''}">${k + 1}. ${label(r)}${r.finished ? ' 🏁' : ''}</div>`).join('');
  speedo.draw(race.phase === 'podium' ? 0 : Math.abs(bike.speed || 0) * 3.6, dt);
  if (race.phase === 'podium' && bike.event) bike.event.t = 0;   // the bike rides itself now: no crash/landing callouts
  if (bike.event) { evt.textContent = bike.event.text; evt.style.opacity = 1; bike.event.t -= dt; if (bike.event.t <= 0) { bike.event = null; evt.style.opacity = 0; } }
  return order;
}

const minimap = makeMinimap(document.getElementById('minimap'), track);
resetRace();
// auto quality: while a race averages under ~50 fps over 2 s, step down: no MSAA, fewer pixels, no bloom, fewer pixels, no shadows, fewest pixels
const STEPS = [() => msaa(0), () => quality.scale = 0.85, () => bloom.enabled = false, () => quality.scale = 0.7, () => sun.castShadow = false, () => quality.scale = 0.55];
const applyPixelRatio = () => { renderer.setPixelRatio(pixelRatio()); composer.setPixelRatio(pixelRatio()); };
function autoQuality(ms) {
  if (quality.level >= STEPS.length || ms > 250 || document.hidden || (race.phase !== 'gate' && race.phase !== 'race')) return;   // skip tab-switch gaps and menus
  quality.ms += ms; quality.n++;
  if (quality.ms < 2000) return;
  const avg = quality.ms / quality.n; quality.ms = quality.n = 0;
  if (avg < 21) return;
  STEPS[quality.level++](); applyPixelRatio();
  console.info(`quality step ${quality.level} (avg ${avg.toFixed(1)} ms)`);
}
let acc = 0, last = performance.now(), screenT = 0, intro = null;
renderer.setAnimationLoop(now => {
  if (!paused) autoQuality(now - last);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;   // down to 10 fps the race keeps real time instead of going slow-motion
  const inp = readInput();
  if (paused || race.phase === 'train') { updatePauseCamera(dt); composer.render(); return; }
  acc += dt;
  while (acc >= world.timestep) { tick(inp); acc -= world.timestep; }

  // gate panels fall forward when it drops
  if (race.phase !== 'gate' && race.gateFall < 1) { race.gateFall = Math.min(1, race.gateFall + dt * 4); gate.panels.forEach(p => p.rotation.x = (Math.PI / 2 - 0.05) * race.gateFall ** 2); }
  for (const r of racers) updateVisual(r, dt, r === me ? inp : HOLD);
  updateRoost(dt, inp);
  venue.update(dt);
  if (race.phase === 'done' && now - race.doneAt > 2500) { showResults(); }
  if (!TT && race.phase === 'done' && now - race.doneAt > 6000) { race.phase = 'podium'; podium.show(standings(racers)); }
  if (race.phase === 'podium') { podium.update(dt); if ((race.resT = (race.resT || 0) + dt) > 0.5) { race.resT = 0; showResults(); } }
  updateCamera(dt);
  intro?.update(dt);
  window.__director?.(dt);   // demo capture: scripted camera
  if (race.phase === 'race') commentary();
  audio.update(dt, camera, racers, me, race.phase === 'gate' ? { thr: inp.thr } : inp);   // rev at the gate

  const order = updateHud(now, dt);
  minimap.draw(racers, me); document.body.classList.toggle('podium', race.phase === 'podium');
  if ((screenT -= dt) <= 0) {
    screenT = 0.5;
    venue.updateScreens(TT ? ['TIME TRIAL', `GOLD ${fmt(MEDALS[0][1])}`, `BEST ${fmt(lap.best)}`] : race.phase === 'gate' ? ['GATE DROP', `${LAPS} LAP MAIN`, `${racers.length} RIDERS`] : order.slice(0, 3).map((r, k) => `P${k + 1}  ${r === me ? 'YOU' : '#' + r.num + ' ' + r.name.toUpperCase()}`));
  }
  composer.render();
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); applyPixelRatio(); });
// debugging / test hook: run the physics for `sec` seconds with a fixed input (or a function of state)
function sim(sec, input, every = 0.5, autoReset = true) {
  let stuck = 0;   // play is R-only; tests reset themselves
  const out = []; let t = 0, next = 0;
  while (t < sec) {
    const inp = typeof input === 'function' ? input(bike, track, hint) : input;
    const near = tick({ thr: 0, brk: 0, steer: 0, lean: 0, ...inp });
    stuck = Math.abs(bike.speed) < 0.8 ? stuck + world.timestep : 0;
    if (autoReset && (bike.needsRespawn || stuck > 3)) { stuck = 0; respawn(); }
    t += world.timestep;
    if (t >= next) {
      const p = bike.body.translation();
      out.push({ t: +t.toFixed(2), kmh: Math.round(bike.speed * 3.6), y: +p.y.toFixed(2), i: near.i, lat: +near.lateral.toFixed(1),
        g: bike.grounded ? 'G' : 'A', comp: bike.wheels.map(w => +w.comp.toFixed(2)), pitch: +Math.asin(new THREE.Vector3(0, 0, 1).applyQuaternion(bike.body.rotation()).y).toFixed(2), vy: +bike.body.linvel().y.toFixed(1), ev: bike.event?.text, grade: bike.lastGrade, crash: bike.crash > 0 });
      next += every;
    }
  }
  return out;
}
// ---------- intro poster: the player's bike frozen mid-whip over the first gap jump, shot from low on the landing ----------
function posterShot() {
  const S = track.samples, n = S.length;
  let a = S.findIndex(q => q.piece === 'gap'); if (a < 0) a = S.findIndex(q => q.piece); if (a < 0) a = 80;
  let b = a; while (S[(b + 1) % n].piece === S[a].piece && b - a < 60) b++;
  const i = Math.round(a + (b - a) * 0.55), p = S[i % n], q = S[(i + 3) % n];
  const yaw = Math.atan2(q.x - p.x, q.z - p.z), base = groundAt(p.x, p.z);
  const g = new THREE.Group(), root = bikeTemplate.clone(true);
  addPlates(root, me.num, me.team); g.add(root);
  g.position.set(p.x, base + 3.4, p.z);
  g.rotation.set(-0.16, yaw + 0.35, 0.62, 'YXZ');   // nose up, bike laid over and kicked sideways: a whip
  scene.add(g); g.updateMatrixWorld(true);
  const r = new Rider(riderClone(me.team), root);
  const air = { wheels: [{ comp: 0 }, { comp: 0 }], grounded: false, speed: 16, steer: -0.18 };
  for (let k = 0; k < 4; k++) { g.updateMatrixWorld(true); r.update(1, air, { lean: -0.2 }); }
  const look = g.position.clone().add(new THREE.Vector3(0, 0.6, 0));
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(fwd.z, 0, -fwd.x);
  // photographer's light from the camera side, so the rider isn't a silhouette against the floodlights
  const flash = new THREE.SpotLight(0xfff1de, 60, 30, 0.5, 0.6, 1.2); flash.target = g; scene.add(flash);
  let t = 0;
  return {
    update(dt) {
      t += dt;
      const sw = Math.sin(t * 0.15) * 0.5;   // slow drift across the landing
      camera.position.copy(g.position).addScaledVector(fwd, 4.1).addScaledVector(side, 2.0 + sw);
      camera.position.y = Math.max(base + 1.1, groundAt(camera.position.x, camera.position.z) + 1.1);
      camera.lookAt(look);
      const w = innerWidth, h = innerHeight; camera.setViewOffset(w, h, -w * 0.2, -h * 0.06, w, h);   // rider in the right third, title on the left
      flash.position.copy(camera.position).addScaledVector(side, 1.5).add(new THREE.Vector3(0, 2, 0));
      followSun(g.position);
    },
    dispose() { scene.remove(g, flash); camera.clearViewOffset(); },
  };
}

let menuOpen = !Q.has('go');   // go=1: picked in the menu, which reloaded to load it
const music = { m: null, get() { return this.m ||= audio.ctx && new MenuMusic(audio.ctx); } };
const openMainMenu = () => {
  music.get()?.start(); audio.bus && audio.bus.crowd.gain.setTargetAtTime(0.25, audio.ctx.currentTime, 0.5);   // crowd sits under the music
  openMenu({ track: DEF.key, cls: CLASS, tt: TT, music, audio, onStart: () => {
    menuOpen = false; music.m?.stop(); audio.bus && audio.bus.crowd.gain.setTargetAtTime(0.6, audio.ctx.currentTime, 1);
    resetRace();
  } });
};
if (menuOpen) {
  intro = posterShot();
  const el = document.getElementById('intro');
  el.classList.add('ready');
  const go = e => {
    if (e.type === 'keydown' && ['Tab', 'Shift', 'Meta', 'Alt', 'Control'].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    removeEventListener('keydown', go, true); removeEventListener('pointerdown', go, true);
    if (!audio.ctx) audio.init();   // this key/click is the gesture that allows sound
    if (document.body.classList.contains('touch')) { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }   // phones: full screen, sideways (where allowed)
    intro.dispose(); intro = null; document.body.classList.remove('intro');
    openMainMenu();
  };
  addEventListener('keydown', go, true); addEventListener('pointerdown', go, true);
} else {
  document.body.classList.remove('intro');
  const u = new URL(location.href); u.searchParams.delete('go'); history.replaceState(null, '', u);   // Q / reload opens the menu again
}
window.game = { camera, followSun, groundAt, audio, mic, rider, racers, race, bike, track, world, lap, sim, respawn, resetRace, dropGate: () => dropGate(race.clock * 1000), scene, trackMesh, sun, renderer, composer, bloom, skyLight };
