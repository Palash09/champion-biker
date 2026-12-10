// Demo-video camera director, injected into the game page by tools/demo/capture.mjs (needs ?demo=1&go=1).
// window.D.shot(name, params) sets the camera every frame through main.js's window.__director hook;
// window.D.ready(name, params) says when a shot's subject is in place (the capture pre-rolls until then).
import * as THREE from 'three';

const G = window.game, S = G.track.samples, n = S.length, cam = G.camera;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pos = r => r.vis.group.position;
const fwd = r => v3(0, 0, 1).applyQuaternion(r.vis.group.quaternion).setY(0).normalize();
const lead = () => G.racers.reduce((a, b) => (b.progress ?? 0) > (a.progress ?? 0) ? b : a);
const me = () => G.racers[0];
const tangent = i => { const a = S[(i - 2 + n) % n], b = S[(i + 2) % n]; return v3(b.x - a.x, 0, b.z - a.z).normalize(); };
// point beside the track: sample i, `lat` metres to the left of the direction of travel, `h` above the ground
const beside = (i, lat, h) => { const s = S[(i + n) % n], t = tangent(i), p = v3(s.x - t.z * lat, 0, s.z + t.x * lat); p.y = G.groundAt(p.x, p.z) + h; return p; };
// start and end sample of the nth run of a piece type
function run(type, nth = 0) {
  let k = 0;
  for (let i = 1; i < n; i++) if (S[i].piece === type && S[i - 1].piece !== type) { if (k++ === nth) { let j = i; while (S[(j + 1) % n].piece === type) j++; return [i, j]; } }
  return [0, 20];
}
const ahead = (h, i) => ((i - h) % n + n) % n;   // samples from h forward to i

let look = null, cpos = null;
const ease = (cur, want, k, dt) => cur ? cur.lerp(want, 1 - Math.exp(-k * dt)) : want.clone();

const SHOTS = {
  // fixed low camera out in front of the gate, panning with the leader as the pack comes past
  gate: ({ ahead: a = 34, lat = 3.2, h = 0.8 }) => { const c = beside(14 + a, lat, h); return dt => { cam.position.copy(c); look = ease(look, pos(lead()).clone().add(v3(0, 0.9, 0)), 6, dt); cam.lookAt(look); }; },
  // behind a rider, low and close, smoothed so jumps read as flight
  chase: ({ who = 0, back = 5, up = 1.9 }) => dt => {
    const r = G.racers[who], f = fwd(r), p = pos(r);
    cpos = ease(cpos, p.clone().addScaledVector(f, -back).add(v3(0, up, 0)), 14, dt);
    cpos.y = Math.max(cpos.y, G.groundAt(cpos.x, cpos.z) + 0.8);
    cam.position.copy(cpos); look = ease(look, p.clone().addScaledVector(f, 5).add(v3(0, 0.8, 0)), 8, dt); cam.lookAt(look);
  },
  // trackside at a jump's landing, low, looking back up the face at whoever is in the air
  jump: ({ type = 'gap', nth = 0, lat = 6, h = 0.7, at = 0.85 }) => {
    const [a, b] = run(type, nth), c = beside(Math.round(a + (b - a) * at), lat, h), aim = beside(a, 0, 1.5);
    return dt => {
      // nearest rider still coming, or the one just past
      let best = null, bd = 1e9;
      for (const r of G.racers) { const d = pos(r).distanceTo(c); if (d < bd && d < 45) { bd = d; best = r; } }
      cam.position.copy(c); look = ease(look, best ? pos(best).clone().add(v3(0, 0.8, 0)) : aim, 5, dt); cam.lookAt(look);
    };
  },
  // beside a rider, matching its speed: whoops and sand read best from the side
  side: ({ who = 0, lat = 6, h = 1.2, lead: ld = 2 }) => dt => {
    const r = G.racers[who], f = fwd(r), p = pos(r), left = v3(-f.z, 0, f.x);
    const want = p.clone().addScaledVector(left, lat).addScaledVector(f, ld); want.y = Math.max(p.y, G.groundAt(want.x, want.z)) + h;
    cpos = ease(cpos, want, 6, dt); cam.position.copy(cpos); look = ease(look, p.clone().add(v3(0, 0.7, 0)), 10, dt); cam.lookAt(look);
  },
  // slow orbit round one bike at a standstill (the gate): close enough to see the paint, metal and kit
  orbit: ({ who = 'me', r = 3.2, h = 1.4, az0 = 1.0, spin = 0.3 }) => { let t = 0; return dt => {   // az0 from the bike's heading: +1.57 = its left side, -1.57 = its right
    t += dt; const rr = who === 'me' ? G.racers.find(x => x.bike === G.bike) : G.racers[who], p = pos(rr), f = fwd(rr), a = Math.atan2(f.x, f.z) + az0 + t * spin;
    cam.position.set(p.x + Math.sin(a) * r, p.y + h, p.z + Math.cos(a) * r); cam.lookAt(p.x, p.y + 0.75, p.z);
  }; },
  // high and wide over the pack, drifting round it
  crane: ({ h = 16, dist = 26, az0 = 2.6, spin = 0.12 }) => { let t = 0; return dt => {
    t += dt; const c = v3(); G.racers.forEach(r => c.add(pos(r))); c.multiplyScalar(1 / G.racers.length);
    const a = az0 + t * spin, want = c.clone().add(v3(Math.sin(a) * dist, h, Math.cos(a) * dist));
    cpos = ease(cpos, want, 3, dt); cam.position.copy(cpos); look = ease(look, c, 4, dt); cam.lookAt(look);
  }; },
};
const READY = {
  // the leader is `from`–`to` samples before the piece
  before: ({ type, nth = 0, from = 40, to = 90 }) => { const [a] = run(type, nth); return () => { const d = ahead(lead().hint ?? 0, a); return d > from && d < to; }; },
  meBefore: ({ type, nth = 0, from = 30, to = 70 }) => { const [a] = run(type, nth); return () => { const d = ahead(me().hint ?? 0, a); return d > from && d < to; }; },
  racing: ({ sec = 5 }) => () => G.race.phase === 'race' && G.race.clock * 1000 - G.race.start > sec * 1000,
};

window.D = {
  shot(name, p = {}) { look = cpos = null; const f = SHOTS[name](p); window.__director = dt => { f(dt); G.followSun(pos(lead())); }; },
  ready(name, p = {}) { const f = READY[name](p); window.__ready = f; },
  drop() { G.dropGate(); },
  off() { window.__director = null; },
};
