// Dirt bike physics on Rapier: one rigid body + two raycast wheels with suspension.
// Body frame: forward +Z, up +Y, left +X. Origin at ground level between the axles (at full extension).
import * as THREE from 'three';

// Bike classes (masses include the rider). A race is one class: every rider is on the same kind of bike.
// stroke 2: fires every rev, higher revs (the 'ring-ding'); 4: thumps every other rev.
const BASE = {
  comY: 0.85, cdA: 0.6, wheelR: 0.355, wheelZ: [0.74, -0.74], travel: 0.31, k: 13000, c: 1400, cRebound: 3600,
  mu: 1.25, cornering: 3.0, maxSteer: 0.5,
};
export const BIKE_SPECS = {
  mx85: { ...BASE, name: '85cc 2-stroke', model: 'assets/bike.glb', mass: 150, power: 13000, maxForce: 1150, stroke: 2, idle: 2200, redline: 14500 },
  mx125: { ...BASE, name: '125cc 2-stroke', model: 'assets/bike_125.glb', mass: 160, power: 17500, maxForce: 1350, stroke: 2, idle: 2000, redline: 13500 },
  mx250: { ...BASE, name: '250F', model: 'assets/bike_250.glb', mass: 172, power: 20000, maxForce: 1450, stroke: 4, idle: 1800, redline: 13500 },
  mx450: { ...BASE, name: '450F', model: 'assets/bike_450.glb', mass: 180, power: 22000, maxForce: 1500, stroke: 4, idle: 1600, redline: 12000 },
};
export const CLASSES = Object.keys(BIKE_SPECS);

const g = 9.81;
// Rapier collision groups: (membership << 16) | filter
export const GROUPS = {
  ground: (0x0001 << 16) | 0xffff,
  blocks: (0x0002 << 16) | 0xffff,
  chassis: (0x0004 << 16) | 0x0007,   // ground, blocks and other bikes
  guard: (0x0008 << 16) | 0x0002,
  groundRay: (0xffff << 16) | 0x0001,
};
const v3 = () => new THREE.Vector3();
const tmp = { q: new THREE.Quaternion(), p: v3(), lv: v3(), av: v3(), up: v3(), fwd: v3(), left: v3() };

export class Bike {
  constructor(R, world, spec) {
    this.R = R; this.world = world; this.spec = spec;
    this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(0.3));
    // chassis box: crash contact only; wheels are raycasts
    // chassis box: crashes into ground and blocks; wheels are raycasts
    const cd = R.ColliderDesc.cuboid(0.2, 0.3, 0.85).setTranslation(0, 0.95, 0).setFriction(0.6).setRestitution(0.05)
      .setCollisionGroups(GROUPS.chassis)
      .setMassProperties(spec.mass, { x: 0, y: spec.comY - 0.95, z: 0 }, { x: 130, y: 90, z: 35 }, { x: 0, y: 0, z: 0, w: 1 });
    this.collider = world.createCollider(cd, this.body);
    // low guard from wheel to wheel: hits track-side blocks only (the ground is handled by the suspension)
    world.createCollider(R.ColliderDesc.capsule(0.75, 0.28).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
      .setTranslation(0, 0.4, 0).setMass(0.01).setFriction(0.3).setCollisionGroups(GROUPS.guard), this.body);
    this.wheels = spec.wheelZ.map((z, i) => ({ z, front: i === 0, contact: false, dist: 0, comp: 0, spin: 0, slip: false }));
    this.steer = 0;
    this.airTime = 0;
    this.sinceLanding = 9;
    this.upsideTime = 0;
    this.crash = 0;
    this.event = null;          // { text, t } for the HUD
    this.surface = 'loam';
  }

  place(pos, heading) {
    const b = this.body;
    b.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    b.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading), true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.crash = 0; this.airTime = 0; this.upsideTime = 0; this.steer = 0; this.steerIn = 0; this.needsRespawn = false;
  }

  // no bike-to-bike collisions for `sec` seconds (just respawned)
  ghost(sec) { this.ghostT = sec; this.collider.setCollisionGroups((0x0004 << 16) | 0x0003); }

  // input: { thr 0..1, brk 0..1, steer -1..1 (+left), lean -1..1 (+forward) }
  step(dt, input, surfaces) {
    const { R, world, spec: s, body: b } = this;
    const { q, p, lv, av, up, fwd, left } = tmp;
    q.copy(b.rotation()); p.copy(b.translation()); lv.copy(b.linvel()); av.copy(b.angvel());
    up.set(0, 1, 0).applyQuaternion(q); fwd.set(0, 0, 1).applyQuaternion(q); left.set(1, 0, 0).applyQuaternion(q);
    b.resetForces(true); b.resetTorques(true);
    if (this.ghostT > 0 && (this.ghostT -= dt) <= 0) this.collider.setCollisionGroups(GROUPS.chassis);
    if (this.crash > 0) {
      this.crash -= dt; input = { thr: 0, brk: 1, steer: 0, lean: 0 };
      // crash over: ride on if upright, otherwise wait for the player to press R
      if (this.crash <= 0 && up.y < 0.6) this.needsRespawn = true;
    }
    if (this.needsRespawn) {
      if (up.y > 0.6) this.needsRespawn = false;
      else this.event = { text: 'Press R to reset', t: 0.5 };
    }

    const speed = lv.dot(fwd);
    // steering input builds up quickly but not instantly (a rider tips in, then holds the lean)
    this.steerIn = (this.steerIn || 0) + (input.steer - (this.steerIn || 0)) * Math.min(1, dt * 5);
    const L = Math.abs(s.wheelZ[0] - s.wheelZ[1]);
    // Turning like a rider does: the input asks for a turn rate, the bike leans to match it (roll controller below).
    // The tightest turn: steering lock at walking pace, about 2 g at speed (berms and a sliding rear).
    const surf0 = surfaces[this.surface] || surfaces.loam, v = Math.abs(speed);
    // holding a hard turn at speed: the rider rolls off the gas and slides the rear, scrubbing speed so the turn tightens
    // (only on level ground: never on a jump face, where it would leave the bike short)
    const hard = Math.abs(fwd.y) > 0.12 || !(this.wheels[0].contact && this.wheels[1].contact) ? 0
      : Math.max(0, Math.abs(this.steerIn) - 0.4) / 0.6 * THREE.MathUtils.clamp((v - 7) / 5, 0, 1);
    const yawTarget = this.steerIn * Math.min(v * Math.tan(0.6) / L, 2.0 * g * surf0.grip / Math.max(v, 1), 1.8) * Math.sign(speed || 1);
    const surf = surfaces[this.surface] || surfaces.loam;
    const com = p.clone().addScaledVector(up, s.comY);
    const maxLen = s.wheelR + s.travel;
    let contacts = 0, landingN = null;

    for (const w of this.wheels) {
      const mount = p.clone().addScaledVector(up, maxLen).addScaledVector(fwd, w.z);
      const down = up.clone().negate();
      const hit = world.castRayAndGetNormal(new R.Ray(mount, down), maxLen, true, undefined, GROUPS.groundRay, undefined, b);
      if (!hit) { w.contact = false; w.dist = maxLen; w.comp = 0; continue; }
      const toi = hit.timeOfImpact ?? hit.toi;
      const n = new THREE.Vector3().copy(hit.normal);
      const point = mount.clone().addScaledVector(down, toi);
      const r = point.clone().sub(p);
      const pv = lv.clone().add(av.clone().cross(r));
      const comp = maxLen - toi;
      const compRate = -pv.dot(up);
      const soak = this.sinceLanding < 0.4 ? 2 : 1;                          // rider soaks up the landing
      let Fs = s.k * comp + (compRate > 0 ? s.c : s.cRebound * soak) * compRate;   // stiffer rebound stops pogoing
      if (comp > s.travel * 0.85) {                                           // bump stop: absorbs, gives little back
        const x = comp - s.travel * 0.85;
        Fs += compRate > 0 ? x * s.k * 25 + compRate * s.c * 3 : x * s.k * 4;
      }
      Fs = THREE.MathUtils.clamp(Fs, 0, s.mass * g * 5);   // cap: no catapult when a wheel drops into a hole
      if (!w.contact) landingN = landingN || n;
      w.contact = true; w.dist = toi; w.comp = comp; w.point = point; contacts++;
      b.addForceAtPoint(up.clone().multiplyScalar(Fs), point, true);

      // tyre: longitudinal + lateral within the friction circle
      const wf = fwd.clone();
      wf.addScaledVector(n, -wf.dot(n)).normalize();
      const wl = n.clone().cross(wf).normalize();
      const vLong = pv.dot(wf), vLat = pv.dot(wl) - yawTarget * w.z;   // slip measured against the arc being ridden
      const Fmax = s.mu * surf.grip * Fs;
      let Flat = -vLat * Fs * s.cornering;
      let Flong = 0;
      if (!w.front) {
        if (input.thr > 0) Flong += input.thr * (1 - 0.8 * hard) * Math.min(s.maxForce, s.power / Math.max(3, Math.abs(vLong)));
        else if (input.brk > 0 && vLong < 1) Flong -= 250 * input.brk;   // creep backwards
      }
      const sgn = THREE.MathUtils.clamp(vLong / 0.5, -1, 1);
      if (input.brk > 0 && vLong > 0) Flong -= input.brk * Fmax * (w.front ? 0.75 : 0.45) * sgn;
      Flong -= surf.roll * Fs * sgn;
      // cornering grip comes first: drive/brake only get what the turn leaves (stops throttle spinning the rear out)
      Flat = THREE.MathUtils.clamp(Flat, -Fmax * 1.2, Fmax * 1.2);   // rider weighting the outside peg: a bit more bite sideways
      const longMax = Math.sqrt(Math.max(0, Fmax * Fmax - Flat * Flat));
      w.slip = Math.abs(Flong) > longMax;
      if (w.slip) Flong = Math.sign(Flong) * longMax;
      w.spin = vLong / s.wheelR;
      // applied a little above the contact patch: less wheelie torque than real, easier to ride
      b.addForceAtPoint(wf.clone().multiplyScalar(Flong), point.clone().addScaledVector(up, 0.3), true);
      // lateral force at COM height: steers the bike without tipping it (lean is handled below)
      const latPoint = point.clone().addScaledVector(up, com.clone().sub(point).dot(up));
      b.addForceAtPoint(wl.clone().multiplyScalar(Flat), latPoint, true);
    }

    // aero drag
    b.addForce(lv.clone().multiplyScalar(-0.6 * s.cdA * lv.length()), true);

    const grounded = contacts > 0;
    const [wF, wR] = this.wheels;
    if (wF.contact && wR.contact) {   // slope under the bike, from the two contact heights
      const hF = wF.dist, hR = wR.dist;
      this.groundPitch = Math.atan2(hR - hF, Math.abs(wF.z - wR.z)) + Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1));
    }
    // lean: hold the roll angle that balances the turn
    const roll = Math.asin(THREE.MathUtils.clamp(left.y, -1, 1));             // + = leaning right
    const yawRate = av.dot(up);
    const targetRoll = grounded ? THREE.MathUtils.clamp(-Math.atan(speed * yawRate / g), -0.7, 0.7) : 0;
    const kRoll = grounded ? 1800 : 300, dRoll = grounded ? 380 : 60;
    b.addTorque(fwd.clone().multiplyScalar(kRoll * (targetRoll - roll) - dRoll * av.dot(fwd)), true);

    // rider weight: forward (+) pushes the nose down
    const pitch = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1));             // + = nose up
    const pitchRate = av.dot(left);                                            // + = nose going down
    let pitchTorque = input.lean * (grounded ? 220 : 700);
    pitchTorque -= pitchRate * (grounded ? 160 : 140 * (1 - 0.7 * Math.abs(input.lean)));   // rider soaks up pitching
    const wheelieMax = 0.08 + Math.max(0, -input.lean) * 0.45;                // lean back to wheelie
    const groundPitch = this.groundPitch ?? 0;
    if (grounded && pitch - groundPitch > wheelieMax) pitchTorque += (pitch - groundPitch - wheelieMax) * 4000;
    if (!grounded) {                                                           // air assist: nose follows the flight path
      const flight = Math.atan2(lv.y, Math.hypot(lv.x, lv.z));
      pitchTorque += (pitch - flight) * 600 * (1 - 0.8 * Math.abs(input.lean));
    }
    b.addTorque(left.clone().multiplyScalar(pitchTorque), true);
    if (!grounded) b.addTorque(up.clone().multiplyScalar(input.steer * 60 - yawRate * 15), true);
    else {
      b.addTorque(up.clone().multiplyScalar((yawTarget - yawRate) * 700), true);
      if (hard > 0) b.addForce(fwd.clone().multiplyScalar(-Math.sign(speed) * hard * 1.0 * g * s.mass), true);
      this.sliding = hard > 0.3;
      // tyres hold the line: sideways slide the tyres didn't catch dies out
      b.addForce(left.clone().multiplyScalar(-lv.dot(left) * s.mass * 2), true);
    }
    // bars for the rider/visual: the steering angle this turn would need
    const steerVis = THREE.MathUtils.clamp(Math.atan(yawRate * L / Math.max(Math.abs(speed), 2)), -s.maxSteer, s.maxSteer);
    this.steer += ((grounded ? steerVis : this.steerIn * 0.1) - this.steer) * Math.min(1, dt * 8);

    // landings
    if (grounded) {
      if (this.airTime > 0.3 && landingN) { this.grade(landingN, fwd, lv); this.sinceLanding = 0; }
      this.airTime = 0;
      this.sinceLanding += dt;
    } else this.airTime += dt;

    // crash if on its side or upside down
    this.upsideTime = up.y < 0.25 ? this.upsideTime + dt : 0;
    if (this.upsideTime > 0.35 && this.crash <= 0 && !this.needsRespawn) this.doCrash('Crashed!');
    this.grounded = grounded;
    this.speed = speed;
  }

  grade(n, fwd, lv) {
    if (this.crash > 0) return;
    const vn = -lv.dot(n);                    // impact speed into the ground
    const miss = Math.asin(THREE.MathUtils.clamp(fwd.dot(n), -1, 1));   // pitch vs slope; lean is fine
    this.lastGrade = { vn: +vn.toFixed(1), miss: +miss.toFixed(2) };
    if ((Math.abs(miss) > 0.75 && vn > 4) || Math.abs(miss) > 1.1 || vn > 15) return this.doCrash(vn > 15 ? 'Crashed — too far!' : miss > 0 ? 'Crashed — looped out' : 'Crashed — nose first');
    if (vn > 7) {
      const keep = Math.max(0.35, 1 - (vn - 7) * 0.09);
      const v = this.body.linvel();
      this.body.setLinvel({ x: v.x * keep, y: v.y, z: v.z * keep }, true);
      this.event = { text: vn > 10 ? 'Cased it!' : 'Hard landing', t: 1.5 };
    } else if (vn < 4) this.event = { text: 'Smooth landing', t: 1.2 };
  }

  doCrash(text) {
    this.crash = 1.6;
    this.event = { text, t: 1.6 };
  }
}
