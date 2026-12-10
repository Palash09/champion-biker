import { SETTINGS, DIFFICULTY } from './settings.js';
// Race: racers (player + AI), gate start, laps, positions, holeshot, results.
import * as THREE from 'three';
import { WIDTH, SURFACES } from './track.js';
import { BIKE_SPECS } from './bike.js';
import { TRAINED as BY_TRACK } from './ai_trained.js';
// jump speeds trained per bike class (?bike=, as main.js); untrained classes use the 450F's
const CLS = new URLSearchParams(location.search).get('bike');
// trained tables per track (track.def.key) then class; a class not trained on a track uses that track's 450F table
const trainedFor = track => { const t = BY_TRACK[track.def.key || 'sx1'] || {}; return t[CLS] || t.mx450 || {}; };

// AI target speeds (km/h) per section type
export const SPEEDS = { gap: 50, tabletop: 45, rhythm: 38, whoops: 50, sand: 40, stepup: 42, stepdown: 40 };
export const LAPS = new URLSearchParams(location.search).has('tt') ? 1 : +new URLSearchParams(location.search).get('laps') || 3;   // time trial: one lap against the clock
const SECTORS = 10;
export { ROSTER } from './roster.js';
import { ROSTER } from './roster.js';

// gate slots: one row, lined up with the gate's panels (WIDTH / slots apart)
export const GATE_I = 14;
export function gateSlot(k) {
  return { i: GATE_I, l: (k - (ROSTER.length - 1) / 2) * WIDTH / ROSTER.length };
}

const OFF_TRACK = WIDTH / 2 + 1.5;   // metres from the centre line: past this a rider is off the track
const CUT_SLACK = 6;                  // metres of track gained beyond the ground covered before it counts as a cut
export const OFF_LIMIT = 4;           // seconds an AI rider may stay off the track before it is put back

export class Racer {
  constructor(idx, bike, track) {
    Object.assign(this, ROSTER[idx]);
    this.idx = idx; this.bike = bike; this.track = track;
    this.hint = 0; this.sector = 0; this.laps = 0; this.lapStart = 0; this.lastLap = 0; this.bestLap = 0; this.valid = false;
    this.finished = false; this.finishTime = 0; this.progress = 0; this.stuck = 0;
    this.ai = idx > 0 ? { skill: DIFF.skill[0] + Math.random() * (DIFF.skill[1] - DIFF.skill[0]), line: (Math.random() - 0.5) * 3, look: 12 + Math.random() * 6 } : null;
  }
  place(i, lateral = 0) {
    const t = this.track, s = t.samples[i];
    // lateral + = left of travel, which is (tz, -tx)
    this.bike.place({ x: s.x + s.tz * lateral, y: t.heightAt(i, lateral) + 0.3, z: s.z - s.tx * lateral }, Math.atan2(s.tx, s.tz));
    this.hint = i;
  }
  pos() { const p = this.bike.body.translation(); return [p.x, p.z]; }

  // after the physics step: track position, sectors, laps
  update(now) {
    const t = this.track, n = t.samples.length;
    const [x, z] = this.pos();
    let near = t.nearest(x, z, this.hint);
    if (this.off && near.dist > OFF_TRACK) near = t.nearest(x, z);   // off across the infield: the windowed search can lock onto the wrong stretch
    if (this.lateral !== undefined && now > this.tLat) this.latVel = 0.8 * (this.latVel || 0) + 0.2 * (near.lateral - this.lateral) / ((now - this.tLat) / 1000);
    const dt = this.tLat ? (now - this.tLat) / 1000 : 0;
    this.hint = near.i; this.lateral = near.lateral; this.tLat = now;
    // off-track rule: position freezes where the rider left the track; rejoining further on than the ground they covered is a cut
    const onTrack = Math.abs(near.lateral) <= OFF_TRACK && near.dist <= OFF_TRACK;
    if (!this.racing) this.off = null;
    else if (!onTrack) {
      if (!this.off) this.off = { from: (this.progress % n + n) % n, t: 0, path: 0, x, z };
      this.off.t += dt; this.off.path += Math.hypot(x - this.off.x, z - this.off.z); this.off.x = x; this.off.z = z;
      return near;
    } else if (this.off) {
      let gained = near.i - this.off.from; if (gained < -n / 2) gained += n; else if (gained > n / 2) gained -= n;
      if (gained * t.step > this.off.path + CUT_SLACK) this.sendBack = this.off.from;
      this.off = null;
      if (this.sendBack !== undefined) return near;
    }
    const sec = Math.floor(near.i / n * SECTORS);
    if (sec === (this.sector + 1) % SECTORS) {
      if (sec === 0 && this.racing) {
        if (this.valid) { this.lastLap = now - this.lapStart; if (!this.bestLap || this.lastLap < this.bestLap) this.bestLap = this.lastLap; }
        this.lapStart = now; this.valid = true; this.laps++;
      }
      this.sector = sec;
    } else if (sec !== this.sector && Math.abs(sec - this.sector) > 1 && Math.abs(sec - this.sector) < SECTORS - 1) this.valid = false;   // cut
    // continuous progress for positions: laps done + distance into this lap
    this.progress = this.laps * n + near.i;
    return near;
  }

  // steer toward a point `look` samples ahead, `line` metres left of centre
  steerTo(look, line) {
    const b = this.bike, S = this.track.samples, n = S.length;
    const a = S[(this.hint + Math.round(look)) % n];
    const tx = a.x + a.tz * line, tz = a.z - a.tx * line;
    const p = b.body.translation(), r = b.body.rotation();
    const fx = 2 * (r.x * r.z + r.w * r.y), fz = 1 - 2 * (r.x * r.x + r.y * r.y);
    let err = Math.atan2(tx - p.x, tz - p.z) - Math.atan2(fx, fz); err = Math.atan2(Math.sin(err), Math.cos(err));
    return THREE.MathUtils.clamp(err * 2.5, -1, 1);
  }
  // hold a speed (m/s): smooth throttle, brake only when well over
  hold(v) {
    const e = v - (this.bike.speed || 0);
    return { thr: THREE.MathUtils.clamp(e * 0.6 + 0.15, 0, 1), brk: e < -1.5 ? THREE.MathUtils.clamp(-e * 0.25, 0, 1) : 0 };
  }

  // rider weight (-1 back .. +1 forward): keep the bike's pitch with the ground; in the air, lean back if the nose drops. Leaning back on a drop is what stops a nose plant.
  balance() {
    const b = this.bike, q = b.body.rotation(), v = b.body.linvel();
    const pitch = Math.asin(THREE.MathUtils.clamp(2 * (q.y * q.z - q.w * q.x), -1, 1));
    if (b.grounded) return THREE.MathUtils.clamp((pitch - (b.groundPitch ?? 0)) * 4, -1, 1);
    // in the air only save a nose dive (the jump speeds were trained riding neutral)
    return Math.min(0, THREE.MathUtils.clamp((pitch - Math.atan2(v.y, Math.hypot(v.x, v.z)) + 0.12) * 4, -1, 1));
  }

  // AI input: ride the trained speed profile on its own line, pass slower riders
  drive(others) {
    const S = this.track.samples, n = S.length;
    const ai = this.ai ||= { skill: 0.97, line: 0, look: 14 };   // the player's bike rides itself after the flag
    const prof = speedProfile(this.track);
    // look a little ahead: the profile is the speed to have at that sample
    let v = prof[(this.hint + 4) % n];
    if (!S[this.hint].piece && !S[(this.hint + 25) % n].piece) v *= ai.skill;   // jumps are hit at the trained speed
    // can't make the planned speed by the lip (held up in traffic, slow out of a crash or the gate)? aim for the
    // fastest trained clean speed we can reach instead of arriving in between and casing it
    const jn = (this.track.jumps ||= jumpPieces(this.track)).find(j => { const d = (j.a - this.hint + n) % n; return d > 0 && d < 40; });
    const TRAINED = trainedFor(this.track);
    if (jn && TRAINED[jn.a]?.length) {
      const d = ((jn.a - this.hint + n) % n) * (S[1].s - S[0].s), reach = Math.sqrt((this.bike.speed || 0) ** 2 + 2 * ACCEL * d) * 3.6;
      if (reach < prof[jn.a] * 3.6 - 3) ai.fall = { j: jn, v: (TRAINED[jn.a].filter(k => k <= reach - 2).pop() ?? TRAINED[jn.a][0]) / 3.6 };
    }
    // ...and hold it up the face and through the section, as the trainer did
    if (ai.fall) { const d = (this.hint - ai.fall.j.a + n) % n; if (d > ai.fall.j.b - ai.fall.j.a && d < n - 40) ai.fall = null; else v = Math.min(v, ai.fall.v); }
    // traffic: a rider ahead on our line → take the side with room and don't ride into them; the player gets extra room
    let line = ai.line;
    const P = ai.params || AI_PARAMS;
    const jumpNear = [0, 10, 20, 30].some(k => S[(this.hint + k) % n].piece);
    const me = this.bike.speed || 0, cur = ai.cur ?? line;
    for (const o of others) {
      if (o === this || o.bike.crash > 0) continue;
      let d = o.progress - this.progress; if (d < -n / 2) d += n; else if (d > n / 2) d -= n;
      const human = o.idx === 0, gap = human ? P.gapHuman : P.gap, ahead = human ? P.lookHuman : P.look;
      if (d < -3 || d > ahead) continue;
      // where they'll be across the track when we get there (the player wanders: follow their sideways drift)
      const os = o.bike.speed || 0, t = Math.min(1.5, d * 0.45 / Math.max(0.5, me - os));
      const ol = o.lateral ?? 0, olAt = THREE.MathUtils.clamp(ol + (o.latVel || 0) * Math.max(0, t), -WIDTH / 2, WIDTH / 2);
      const lo = Math.min(ol, olAt), hi = Math.max(ol, olAt);
      if (cur < lo - gap || cur > hi + gap) continue;   // clear of the space they're using
      const room = l => Math.abs(l) < WIDTH / 2 - 0.8;
      const L = hi + gap + 0.4, R = lo - gap - 0.4;
      line = room(L) && (!room(R) || Math.abs(L - ai.line) < Math.abs(R - ai.line)) ? L : R;
      if (!room(line)) line = THREE.MathUtils.clamp(line, -WIDTH / 2 + 1, WIDTH / 2 - 1);
      // not past them and not yet on the clear side: hold back to their speed. Into a jump only for the player
      // (coming up short is bad, riding into the player is worse)
      const clear = Math.abs(cur - line) < 0.5 && (cur > hi + gap || cur < lo - gap);
      if (d > 0 && d < P.brakeGap && !clear && (!jumpNear || human)) v = Math.min(v, Math.max(0, os - (human && !jumpNear ? 1.5 : 0.3)));
    }
    if (S[this.hint].piece) line = ai.line;   // no swerving on a jump face
    line = THREE.MathUtils.clamp(line, -WIDTH / 2 + 1, WIDTH / 2 - 1);
    ai.cur = (ai.cur ?? line) + (line - (ai.cur ?? line)) * P.swerve;
    let steer = this.steerTo(ai.look + Math.max(0, this.bike.speed || 0) * 0.3, ai.cur);
    if (!this.bike.grounded || this.bike.sinceLanding < 0.35) steer *= 0.3;   // settle the landing before turning
    if (S[this.hint].piece || S[(this.hint + 8) % n].piece) steer = THREE.MathUtils.clamp(steer, -0.35, 0.35);   // straight over jumps
    return { steer, ...this.hold(v), lean: this.balance() };
  }
}

// Speed to carry at each sample (m/s): corner grip limit, trained jump speeds, then braking and acceleration limits.
// ACCEL: what the 450F pulls out of a corner, scaled by power-to-weight so a smaller bike plans its run-up honestly
const PW = s => s.power / s.mass, CLS_SPEC = BIKE_SPECS[CLS] ?? BIKE_SPECS.mx450;
// DIFF: how hard the AI rides (share of tyre grip used in corners, braking m/s², straight-line skill range)
const D = DIFFICULTY[SETTINGS.diff] || DIFFICULTY.normal;
export const DIFF = { corner: D.corner, brake: 5.5, skill: D.skill };
const ACCEL = 4.5 * Math.min(1, PW(CLS_SPEC) / PW(BIKE_SPECS.mx450));
export function jumpPieces(track) {
  const S = track.samples, out = [];
  for (let i = 0; i < S.length; i++) if (S[i].piece && (i === 0 || S[i - 1].piece !== S[i].piece)) {
    let b = i; while (S[(b + 1) % S.length].piece === S[i].piece && b - i < 400) b++;
    out.push({ piece: S[i].piece, a: i, b });
  }
  return out;
}
export function speedProfile(track) {
  if (track.vProfile) return track.vProfile;
  const TRAINED = trainedFor(track), VMAX = track.def.outdoor ? 26 : 22;   // outdoor straights are longer and faster
  const S = track.samples, n = S.length, v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0, grip = 1;
    for (let k = -6; k <= 6; k++) { const q = S[(i + k + n) % n]; c = Math.max(c, Math.abs(q.curv)); grip = Math.min(grip, SURFACES[q.surface].grip); }
    v[i] = Math.min(VMAX, Math.sqrt(DIFF.corner * 9.81 * 1.25 * grip * grip / Math.max(c, 1e-3)));   // sand corners: grip squared, measured in self-play (drag and steering limits on top of grip)
  }
  const jumps = jumpPieces(track);
  // a corner right after a landing (outdoors: the step-down) takes less speed: the bike is still settling and can't brake in the air
  if (track.def.outdoor) for (const j of jumps) for (let i = j.b; i < j.b + 26; i++) { const k = i % n; if (v[k] < VMAX) v[k] *= 0.8; }
  const base = Float32Array.from(v), ds = S[1].s - S[0].s;
  const limit = {};   // km/h per jump: start at the fastest clean speed, step down until the run-up can actually deliver it
  for (const j of jumps) limit[j.a] = TRAINED[j.a]?.length ? TRAINED[j.a].length - 1 : -1;
  for (let round = 0; round < 12; round++) {
    v.set(base);
    for (const j of jumps) {
      const kmh = limit[j.a] >= 0 ? TRAINED[j.a][limit[j.a]] : SPEEDS[j.piece] ?? 40;
      for (let i = j.a - 14; i <= j.b; i++) v[(i + n) % n] = Math.min(v[(i + n) % n], kmh / 3.6);   // settled 7 m before the face: off a long straight the bike overshoots a later cap
    }
    for (let pass = 0; pass < 2; pass++) {   // wraps around the lap
      for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * DIFF.brake * ds));
      for (let i = 0; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[(i + n - 1) % n] ** 2 + 2 * ACCEL * ds));
    }
    // a jump the bike arrives at slower than a trained speed: drop to the next clean speed below
    let changed = false;
    for (const j of jumps) if (limit[j.a] > 0 && v[j.a] * 3.6 < TRAINED[j.a][limit[j.a]] - 1) { limit[j.a]--; changed = true; }
    if (!changed) break;
  }
  return (track.vProfile = v);
}

// traffic behaviour (samples are 0.45 m; lateral in m). Tuned by racing against itself: tools/tune_ai.js
export const AI_PARAMS = { gap: 1.37, gapHuman: 2.2, look: 22, lookHuman: 30, brakeGap: 12, swerve: 0.03 };

export function standings(racers) {
  return [...racers].sort((a, b) => (b.finished - a.finished) || (a.finished && b.finished ? a.finishTime - b.finishTime : b.progress - a.progress));
}
