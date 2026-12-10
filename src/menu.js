// Start menu (M8), two steps: 1 the track, 2 the bike (a turntable carousel of the four bikes with the rider on them).
// Picks are local while browsing; Start reloads with ?track=&bike=&go=1 only when they differ from what is loaded,
// and main.js skips the menu on a go=1 load.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { TRACKS, buildTrack } from './track.js';
import { BIKE_SPECS, CLASSES } from './bike.js';
import { Rider } from './rider.js';
import { SETTINGS, LOADED_DIFF, DIFFICULTY, save } from './settings.js';
import { medals, medalFor, bestKey } from './trial.js';
import { ROUNDS, POINTS, loadChamp, newChamp, table, roundUrl } from './champ.js';

// top-down drawing of a layout: the track line, jumps in orange, sand in yellow, the gate as a red dot
function preview(def, w = 320, h = 168) {
  const S = buildTrack(def).samples, c = document.createElement('canvas'), dpr = Math.min(2, devicePixelRatio);
  c.width = w * dpr; c.height = h * dpr;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const s of S) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
  const pad = 16, k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0)), ox = (w - (x1 - x0) * k) / 2, oz = (h - (z1 - z0) * k) / 2;
  const g = c.getContext('2d'), P = s => [ox + (s.x - x0) * k, oz + (s.z - z0) * k];
  g.scale(dpr, dpr); g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = 7; g.strokeStyle = '#2a2b2e'; g.beginPath(); S.forEach((s, i) => g[i ? 'lineTo' : 'moveTo'](...P(s))); g.closePath(); g.stroke();
  g.lineWidth = 3;
  S.forEach((s, i) => {
    g.strokeStyle = s.surface === 'sand' ? '#d9bf68' : s.piece ? '#ff7a1a' : '#8d8f94';
    g.beginPath(); g.moveTo(...P(s)); g.lineTo(...P(S[(i + 1) % S.length])); g.stroke();
  });
  const [gx, gz] = P(S[14]); g.fillStyle = '#e8473a'; g.beginPath(); g.arc(gx, gz, 4, 0, Math.PI * 2); g.fill();
  return c;
}

const lengthOf = def => { const S = buildTrack(def).samples; let L = 0; for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length]; L += Math.hypot(b.x - a.x, b.z - a.z); } return Math.round(L); };

// ---------- showroom: the bikes on a turntable, rendered into the menu over the live stadium ----------
function showroom(canvas, startIndex) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xdfe6f0, 0x2a2622, 1.1));
  const key = new THREE.DirectionalLight(0xfff2e0, 3.2); key.position.set(3, 6, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6); rim.position.set(-4, 3, -5);
  scene.add(key, rim);
  // turntable: a dark disc with a thin worn edge
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.65, 0.06, 96), new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.85, metalness: 0.1 }));
  deck.position.y = -0.03; deck.receiveShadow = true;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.008, 8, 128), new THREE.MeshBasicMaterial({ color: 0x5a4a3a }));
  edge.rotation.x = Math.PI / 2;
  const table = new THREE.Group(); table.add(deck, edge); scene.add(table);
  key.target = table;

  const spin = new THREE.Group(); scene.add(spin);
  const slots = CLASSES.map(() => new THREE.Group());   // one bike + rider per class, only the current one shown
  slots.forEach(s => { s.visible = false; spin.add(s); });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const fake = { wheels: [{ comp: 0.04 }, { comp: 0.04 }], grounded: true, speed: 0, steer: 0.12 };   // parked, seated, bars turned a little
  const riderP = loader.loadAsync('assets/rider.glb');
  CLASSES.forEach((cls, i) => Promise.all([loader.loadAsync(BIKE_SPECS[cls].model).catch(() => loader.loadAsync('assets/bike.glb')), riderP]).then(([b, r]) => {
    const root = b.scene; root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    slots[i].add(root);
    const rider = new Rider({ scene: SkeletonUtils.clone(r.scene), animations: r.animations }, root);
    slots[i].updateMatrixWorld(true); rider.update(0, fake, { lean: 0 });
  }));

  let cur = startIndex, from = startIndex, slide = 1, angle = -0.55, raf = 0, last = performance.now();
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    cam.position.set(0, 1.45, w / h < 1.2 ? 7.4 : 6.2); cam.lookAt(0, 0.7, 0); cam.updateProjectionMatrix();
  };
  const ease = x => 1 - Math.pow(1 - x, 3);
  function frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    angle += dt * 0.22;
    slide = Math.min(1, slide + dt / 0.36);
    slots.forEach((s, i) => s.visible = i === cur || (slide < 1 && i === from));
    // the outgoing bike slides off one way, the new one comes in from the other side
    const dir = Math.sign(cur - from) || 1, e = ease(slide);
    slots[from].position.x = slide < 1 ? -dir * 4 * e : 0;
    slots[cur].position.x = slide < 1 ? dir * 4 * (1 - e) : 0;
    spin.rotation.y = angle;
    renderer.render(scene, cam);
  }
  const loop = () => { frame(); raf = requestAnimationFrame(loop); };
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize(); loop();
  return {
    show(i) { if (i === cur) return; from = cur; cur = i; slide = 0; },
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); },
  };
}

export function openMenu({ track, cls, tt, onStart, music, audio }) {
  const el = document.getElementById('menu');
  document.body.classList.add('menu');
  const trackKeys = Object.keys(TRACKS);
  // steps by name: mode → track → bike for a single race, mode → bike for a championship
  let mode = tt ? 'tt' : 'single', step = 0, tSel = track, bSel = Math.max(0, CLASSES.indexOf(cls)), room = null;
  const steps = () => mode === 'champ' ? ['mode', 'bike'] : ['mode', 'track', 'bike'];
  const champ = loadChamp(), live = champ && !champ.done ? champ : null;
  const modes = ['single', 'champ', 'tt', ...(live ? ['continue'] : [])];

  el.innerHTML = `
    <header class="m-top">
      <div class="m-brand">Champion Biker</div>
      <ol class="m-steps" id="m-steps"></ol>
      <button class="m-gear" id="m-gear" aria-label="Settings" aria-expanded="false"><svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg></button>
      <div class="m-set" id="m-set" hidden>
        <label>Music<input type="range" id="m-vmusic" min="0" max="1" step="0.05"></label>
        <label>Sound<input type="range" id="m-vsound" min="0" max="1" step="0.05"></label>
        <div class="m-row"><span>AI riders</span><div class="m-seg" id="m-diff" role="radiogroup" aria-label="AI riders"></div></div>
      </div>
    </header>
    <div class="m-live" id="m-live" aria-live="polite"></div>
    <section class="m-step m-modes" data-s="mode">
      <div class="m-head"><h1>Choose a mode</h1><p>A single main event, a four-round series for the title, or a solo run against the clock</p></div>
      <div class="m-grid m-modegrid" id="m-modes" style="--n: ${modes.length}" role="radiogroup" aria-label="Mode"></div>
    </section>
    <section class="m-step m-tracks" data-s="track">
      <div class="m-head"><h1>Choose a track</h1><p>Three stadium layouts and one outdoor course</p></div>
      <div class="m-grid" id="m-tracks" role="radiogroup" aria-label="Track"></div>
    </section>
    <section class="m-step m-bikes" data-s="bike">
      <div class="m-info">
        <h1>Choose a bike</h1>
        <div class="m-plate"><b id="m-cc"></b></div>
        <div class="m-name" id="m-bname"></div>
        <div class="m-sub" id="m-bsub"></div>
        <dl class="m-stats" id="m-stats"></dl>
        <p class="m-note" id="m-note"></p>
      </div>
      <div class="m-stage">
        <canvas id="m-room"></canvas>
        <button class="m-arrow l" id="m-prev" aria-label="Previous bike"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
        <button class="m-arrow r" id="m-next" aria-label="Next bike"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>
        <div class="m-dots" id="m-dots" role="radiogroup" aria-label="Bike"></div>
      </div>
    </section>
    <footer class="m-bar">
      <button class="m-back" id="m-back">Back</button>
      <span class="m-keys" id="m-keys"></span>
      <button class="m-go" id="m-go"></button>
    </footer>`;
  const $ = s => el.querySelector(s);

  // settings: volumes apply live, difficulty on the next load (Start reloads when it changed)
  const gear = $('#m-gear'), set = $('#m-set');
  gear.onclick = () => { set.hidden = !set.hidden; gear.setAttribute('aria-expanded', !set.hidden); };
  $('#m-vmusic').value = SETTINGS.music; $('#m-vsound').value = SETTINGS.sound;
  $('#m-vmusic').oninput = e => { const v = +e.target.value; music?.get()?.setVolume(v) ?? (SETTINGS.music = v); save(); };
  $('#m-vsound').oninput = e => { const v = +e.target.value; audio?.setVolume ? audio.setVolume(v) : (SETTINGS.sound = v); save(); };
  for (const [k, d] of Object.entries(DIFFICULTY)) {
    const b = document.createElement('button'); b.textContent = d.label; b.dataset.k = k;
    const mark = () => $('#m-diff').querySelectorAll('button').forEach(x => { x.classList.toggle('on', x.dataset.k === SETTINGS.diff); x.setAttribute('aria-checked', x.dataset.k === SETTINGS.diff); });
    b.setAttribute('role', 'radio'); b.onclick = () => { SETTINGS.diff = k; save(); mark(); };
    $('#m-diff').appendChild(b); mark();
  }

  // mode cards
  const name = k => TRACKS[k].name;
  const MODE = {
    single: { t: 'Single race', fig: '1', unit: 'main event', p: 'Pick any track and bike, 3 laps against 5 riders' },
    tt: { t: 'Time trial', fig: '1', unit: 'lap', p: 'Ride alone, one lap against the clock. Beat the bronze time, go faster for silver and gold' },
    champ: { t: 'Championship', fig: String(ROUNDS.length), unit: 'rounds', p: `${ROUNDS.map(name).join(', ')}. Points ${POINTS.join('-')} per round, one bike class for the series` },
  };
  if (live) {
    const me = table(live).findIndex(r => r.num === 1) + 1;
    MODE.continue = { t: 'Continue championship', fig: `${live.round + 1}/${ROUNDS.length}`, unit: name(ROUNDS[live.round]),
      p: `${BIKE_SPECS[live.cls].name} · you are P${me} with ${live.points[1]} points` };
  }
  for (const k of modes) {
    const m = MODE[k], b = document.createElement('button');
    b.className = 'm-card m-mode'; b.dataset.m = k; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', m.t);
    b.innerHTML = `<div class="m-fig"><b>${m.fig}</b><span>${m.unit}</span></div><div class="m-cap"><b>${m.t}</b></div><p>${m.p}</p>`;
    b.onclick = () => { mode = k; render(); };
    b.ondblclick = next;
    $('#m-modes').appendChild(b);
  }
  if (live) mode = 'continue';

  // track cards
  for (const key of trackKeys) {
    const def = TRACKS[key], b = document.createElement('button');
    b.className = 'm-card'; b.dataset.k = key; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', def.name);
    b.innerHTML = `<div class="m-map"></div><div class="m-cap"><b>${def.name}</b><span>${def.outdoor ? 'Outdoor' : 'Stadium'} · ${lengthOf(def)} m</span></div><p>${def.blurb}</p>`;
    b.querySelector('.m-map').appendChild(preview(def));
    b.onclick = () => { tSel = key; render(); };
    b.ondblclick = next;
    $('#m-tracks').appendChild(b);
  }
  // step 2: bike tabs + stats (relative to the 450F)
  const ref = BIKE_SPECS.mx450, pw = s => s.power / s.mass;
  CLASSES.forEach((k, i) => { const d = document.createElement('button'); d.textContent = BIKE_SPECS[k].name; d.setAttribute('role', 'radio'); d.onclick = () => { bSel = i; render(); }; $('#m-dots').appendChild(d); });
  $('#m-prev').onclick = () => { bSel = (bSel + CLASSES.length - 1) % CLASSES.length; render(); };
  $('#m-next').onclick = () => { bSel = (bSel + 1) % CLASSES.length; render(); };

  let lastSaid = null;
  function render() {
    const st = steps(), cur = st[step], last = step === st.length - 1;
    el.dataset.step = cur;
    $('#m-steps').innerHTML = st.map((n, k) => `<li class="${k === step ? 'on' : ''}"><span>${k + 1}</span>${n[0].toUpperCase() + n.slice(1)}</li>`).join('');
    const pick = (sel, on) => el.querySelectorAll(sel).forEach((c, i) => { c.classList.toggle('on', on(c, i)); c.setAttribute('aria-checked', on(c, i)); });
    pick('.m-mode', c => c.dataset.m === mode);
    pick('#m-tracks .m-card', c => c.dataset.k === tSel);
    pick('#m-dots button', (d, i) => i === bSel);
    // screen readers: say the new choice (or the new step) when it changes, the highlight alone is silent
    const chosen = cur === 'mode' ? MODE[mode].t : cur === 'track' ? name(tSel) : BIKE_SPECS[CLASSES[bSel]].name;
    const said = `${cur}:${chosen}`;
    if (said !== lastSaid) {
      $('#m-live').textContent = lastSaid?.startsWith(cur + ':') ? `${chosen}, selected`
        : `Step ${step + 1} of ${st.length}: choose a ${cur}. ${chosen}, selected`;
      lastSaid = said;
    }
    const s = BIKE_SPECS[CLASSES[bSel]];
    $('#m-cc').textContent = s.name.match(/\d+/)[0];
    $('#m-bname').textContent = s.name;
    $('#m-bsub').textContent = `${s.stroke}-stroke · ${s.mass} kg`;
    const stat = (label, v) => `<dt>${label}</dt><dd><i style="width:${Math.round(Math.min(1, v) * 100)}%"></i></dd>`;
    $('#m-stats').innerHTML = stat('Power', s.power / ref.power) + stat('Pace', pw(s) / pw(ref)) + stat('Weight', s.mass / ref.mass);
    $('#m-back').style.visibility = step ? 'visible' : 'hidden';
    const goLabel = mode === 'continue' ? `Race round ${live.round + 1}` : last ? (mode === 'champ' ? 'Start round 1' : mode === 'tt' ? 'Start time trial' : 'Start race') : 'Next';
    $('#m-go').innerHTML = `${goLabel} <kbd>Enter</kbd>`;
    $('#m-keys').innerHTML = `<kbd>←</kbd><kbd>→</kbd> Change ${cur}`;
    const md = medals(tSel), best = +localStorage[bestKey(tSel, CLASSES[bSel])], s1 = x => (x / 1000).toFixed(2) + 's';
    $('#m-note').textContent = mode === 'tt' ? `${name(tSel)}: ${md.map(([n, x]) => `${n} ${s1(x)}`).join(' · ')}. ${best ? `Your best ${s1(best)}${medalFor(best, md) ? ', ' + medalFor(best, md).toLowerCase() : ''}` : 'No time set yet'}` : mode === 'champ' ? 'The 5 AI riders race the same class all series' : 'The 5 AI riders race the same class';
    if (cur === 'bike') { room ||= showroom($('#m-room'), bSel); room.show(bSel); }
  }
  function go(s) { step = s; render(); }
  function next() {
    if (mode === 'continue') return void (location.href = roundUrl(live));
    if (step < steps().length - 1) return go(step + 1);
    if (mode === 'champ') return void (location.href = roundUrl(newChamp(CLASSES[bSel])));
    start();
  }
  function start() {
    const k = CLASSES[bSel];
    if (tSel !== track || k !== cls || (mode === 'tt') !== !!tt || SETTINGS.diff !== LOADED_DIFF) {   // another track, bike or AI level: load it, and skip the menu on arrival
      const u = new URL(location.href); u.search = ''; u.searchParams.set('track', tSel); u.searchParams.set('bike', k); u.searchParams.set('go', '1'); if (mode === 'tt') u.searchParams.set('tt', '1');
      location.href = u; return;
    }
    removeEventListener('keydown', onKey, true);
    room?.dispose(); document.body.classList.remove('menu'); el.innerHTML = '';
    onStart();
  }
  $('#m-back').onclick = () => go(step - 1);
  $('#m-go').onclick = next;
  const onKey = e => {
    if (e.target.tagName === 'INPUT' && e.code !== 'Enter') return;   // arrows move a focused slider
    const nav = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
    const cur = steps()[step], wrap = (a, i) => a[(a.indexOf(i) + nav + a.length) % a.length];
    if (e.code === 'Enter') next();
    else if ((e.code === 'Escape' || e.code === 'Backspace') && step) go(step - 1);
    else if (nav && cur === 'bike') { bSel = (bSel + nav + CLASSES.length) % CLASSES.length; render(); }
    else if (nav && cur === 'track') { tSel = wrap(trackKeys, tSel); render(); }
    else if (nav) { mode = wrap(modes, mode); render(); }
    else return;
    e.preventDefault(); e.stopImmediatePropagation();   // capture: menu keys never reach the game
  };
  addEventListener('keydown', onKey, true);
  render();
}
