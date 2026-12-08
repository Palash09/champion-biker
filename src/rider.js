// Rider on the bike: a rigged Tripo model posed every frame with two-bone IK
// (hands on the grips, feet on the pegs, hips over the seat), driven by the bike physics.
// On a crash the rider leaves the bike, plays the fall clip and tumbles ballistically.
import * as THREE from 'three';

// Contact points in the bike model's frame (measured from assets/bike.glb; +z is forward, y up, ground at 0).
export const BIKE_POINTS = {
  grip: [0.52, 1.36, 0.21],   // grip centre (x mirrored for the right hand); bars end at 0.6
  stem: 0.24,                 // z of the steering axis the bars turn around
  peg: [0.2, 0.43, -0.12],   // ball of the foot; the foot bone (ankle) sits ~0.1 above and behind
  seat: [0, 1.12, -0.12],
};

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

// Rotate `bone` (in world space) so the direction to `child` points at `target`.
// Rotate `bone` by `angle` around a world-space axis.
function turn(bone, axis, angle) {
  if (!bone) return;
  bone.getWorldQuaternion(q2).premultiply(q1.setFromAxisAngle(axis, angle));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q2));
  bone.updateMatrixWorld(true);
}

function aim(bone, childWorld, target) {
  const pos = bone.getWorldPosition(v1);
  const from = v2.subVectors(childWorld, pos).normalize(), to = v3.subVectors(target, pos).normalize();
  q1.setFromUnitVectors(from, to);
  bone.getWorldQuaternion(q2);
  q2.premultiply(q1);                                         // new world rotation
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(parentQ.multiply(q2));
  bone.updateMatrixWorld(true);
}

// Analytic two-bone IK: root→mid→end reaches `target`, bending toward `pole`.
function twoBone(root, mid, end, target, pole) {
  const R = root.getWorldPosition(new THREE.Vector3()), M = mid.getWorldPosition(new THREE.Vector3()), E = end.getWorldPosition(new THREE.Vector3());
  const a = R.distanceTo(M), b = M.distanceTo(E);
  const toT = new THREE.Vector3().subVectors(target, R);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const dir = toT.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const bend = new THREE.Vector3().subVectors(pole, R); bend.addScaledVector(dir, -bend.dot(dir)).normalize();
  const midT = R.clone().addScaledVector(dir, a * cosA).addScaledVector(bend, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
  aim(root, M, midT);
  aim(mid, end.getWorldPosition(new THREE.Vector3()), R.clone().addScaledVector(dir, d));
}

const FIND = {
  hips: /hips|pelvis/i, spine: /spine$|spine0?1?$|^spine/i, chest: /spine2$|chest/i, neck: /neck/i, head: /head$/i,
  lUpLeg: /left.?up.?leg|l.?thigh|thigh.?l|leftupleg|l_upperleg|leftthigh/i, lLeg: /left.?leg$|l.?calf|calf.?l|l_lowerleg|leftleg|leftshin/i, lFoot: /left.?foot|l.?foot|foot.?l/i,
  rUpLeg: /right.?up.?leg|r.?thigh|thigh.?r|rightupleg|r_upperleg|rightthigh/i, rLeg: /right.?leg$|r.?calf|calf.?r|r_lowerleg|rightleg|rightshin/i, rFoot: /right.?foot|r.?foot|foot.?r/i,
  lArm: /left.?arm$|l.?upperarm|upperarm.?l|leftarm|l_upperarm/i, lFore: /left.?fore.?arm|l.?forearm|lowerarm.?l|l_lowerarm/i, lHand: /left.?hand$|l.?hand$|hand.?l$/i, lKnuckle: /left.?hand.?middle1/i, rKnuckle: /right.?hand.?middle1/i,
  rArm: /right.?arm$|r.?upperarm|upperarm.?r|rightarm|r_upperarm/i, rFore: /right.?fore.?arm|r.?forearm|lowerarm.?r|r_lowerarm/i, rHand: /right.?hand$|r.?hand$|hand.?r$/i,
};

export class Rider {
  constructor(gltf, bikeRoot) {
    // Tripo rig: 1 m tall, facing +X. Wrap it so the rider is 1.78 m and faces the bike's +Z.
    gltf.scene.scale.setScalar(1.78); gltf.scene.rotation.y = -Math.PI / 2;
    this.root = new THREE.Group(); this.root.add(gltf.scene);
    this.bikeRoot = bikeRoot;
    this.bones = {};
    const all = []; this.root.traverse(o => { if (o.isBone) all.push(o); if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const strip = n => n.replace(/^mixamorig:?|^.*:/i, '');
    for (const [k, re] of Object.entries(FIND)) this.bones[k] = all.find(b => re.test(strip(b.name)));
    const missing = Object.keys(FIND).filter(k => !this.bones[k]);
    if (missing.length) console.warn('rider: bones not found', missing, all.map(b => b.name));
    this.rest = new Map(all.map(b => [b, b.quaternion.clone()]));
    this.fingers = all.filter(b => /hand(index|middle|ring|pinky)[123]$/i.test(b.name));   // curled round the grips
    this.hipsRest = this.bones.hips.position.clone();
    this.mixer = new THREE.AnimationMixer(this.root);
    this.clips = Object.fromEntries(gltf.animations.map(c => [c.name, c]));
    this.stand = 0; this.lean = 0; this.crashed = false;
    bikeRoot.add(this.root);
  }

  // per frame: bike = Bike, inp = input, dt seconds
  update(dt, bike, inp) {
    if (this.crashed) return this.updateCrash(dt);
    const b = this.bones, P = BIKE_POINTS;
    for (const [bone, q] of this.rest) bone.quaternion.copy(q);
    // stand on the pegs in the air, on rough ground and on the straights at speed; sit in slow corners
    const rough = Math.max(...bike.wheels.map(w => w.comp)) > 0.17;
    const wantStand = !bike.grounded || rough || (Math.abs(bike.speed) > 9 && Math.abs(bike.steer) < 0.04) ? 1 : 0;
    this.stand += (wantStand - this.stand) * Math.min(1, dt * 4);
    this.lean += ((inp.lean || 0) - this.lean) * Math.min(1, dt * 6);
    const comp = (bike.wheels[0].comp + bike.wheels[1].comp) / 2;

    // hips: seat when sitting, above the pegs when standing; rider weight moves fore/aft
    const hipY = THREE.MathUtils.lerp(P.seat[1] + 0.08, P.seat[1] + 0.12, this.stand) - comp * 0.5;
    const hipZ = THREE.MathUtils.lerp(P.seat[2] - 0.03, P.seat[2] - 0.15, this.stand) + this.lean * 0.15;
    const hipLocal = new THREE.Vector3(0, hipY, hipZ);
    this.placeHips(hipLocal);

    // torso pitches forward over the bars (more when standing / leaning forward)
    // (positive turn about the bike's +x pitches the torso forward)
    const pitch = 0.65 + this.stand * 0.35 + this.lean * 0.35;
    const side = new THREE.Vector3(1, 0, 0).transformDirection(this.bikeRoot.matrixWorld);
    turn(b.spine, side, pitch * 0.5); turn(b.chest, side, pitch * 0.5);
    turn(b.neck, side, -pitch * 0.5); turn(b.head, side, -pitch * 0.4);

    const W = p => this.bikeRoot.localToWorld(new THREE.Vector3(...p));
    const [gx, gy, gz] = P.grip, [px, py, pz] = P.peg;
    const steer = bike.steer || 0;
    // grips turn with the bars around the steering head
    // a point on the bars, turned with the steering around the stem
    const bar = (x, y, z) => { const c = Math.cos(steer), n = Math.sin(steer), dz = z - P.stem; return W([x * c + dz * n, y, P.stem - x * n + dz * c]); };
    const ay = py + 0.1, az = pz - 0.07;   // ankle above/behind the peg
    twoBone(b.lUpLeg, b.lLeg, b.lFoot, W([px, ay, az]), W([px + 0.15, ay + 0.5, az + 0.8]));
    twoBone(b.rUpLeg, b.rLeg, b.rFoot, W([-px, ay, az]), W([-px - 0.15, ay + 0.5, az + 0.8]));
    // wrist sits just behind, above and inboard of the grip; the hand then wraps forward over it
    for (const [sd, arm, fore, hand, knuckle] of [[1, b.lArm, b.lFore, b.lHand, b.lKnuckle], [-1, b.rArm, b.rFore, b.rHand, b.rKnuckle]]) {
      twoBone(arm, fore, hand, bar(sd * (gx - 0.06), gy + 0.05, gz - 0.08), W([sd * (gx + 0.3), gy - 0.25, gz - 0.5]));
      if (knuckle) aim(hand, knuckle.getWorldPosition(new THREE.Vector3()), bar(sd * (gx + 0.01), gy - 0.01, gz + 0.04));
    }
    for (const f of this.fingers) turn(f, side, 0.55);   // three joints each: ~95° wrap
  }

  // put the hips bone at a point given in the bike frame
  placeHips(local) {
    const h = this.bones.hips, world = this.bikeRoot.localToWorld(local.clone());
    h.parent.updateMatrixWorld(true);
    h.position.copy(h.parent.worldToLocal(world));
    h.updateMatrixWorld(true);
  }

  crash(bike) {
    if (this.crashed) return;
    this.crashed = true;
    const scene = this.bikeRoot.parent?.parent || this.bikeRoot.parent;
    scene.attach(this.root);                                   // keep world position, leave the bike
    // upright, facing the bike's heading: the crash clip itself throws the body down and rolls it
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.quaternion);
    this.root.rotation.set(0, Math.atan2(f.x, f.z), 0);
    const lv = bike.body.linvel();
    this.vel = new THREE.Vector3(lv.x, Math.max(lv.y, 0) + 1.5, lv.z);
    this.mixer.stopAllAction();
    for (const [bone, q] of this.rest) bone.quaternion.copy(q);
    this.bones.hips.position.copy(this.hipsRest);
    const clip = this.clips.crash || Object.values(this.clips)[0];
    if (clip) { const a = this.mixer.clipAction(clip); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; a.reset().play(); }
  }

  updateCrash(dt) {
    this.mixer.update(dt);
    const r = this.root, groundY = this.groundAt ? this.groundAt(r.position.x, r.position.z) : 0;
    this.vel.y -= 9.81 * dt;
    r.position.addScaledVector(this.vel, dt);
    if (r.position.y < groundY) {                              // slide along the dirt
      r.position.y = groundY;
      this.vel.y = Math.abs(this.vel.y) * 0.25;
      this.vel.x *= 1 - dt * 2.5; this.vel.z *= 1 - dt * 2.5;
    }
  }

  // back on the bike (after R)
  remount() {
    if (!this.crashed) return;
    this.crashed = false;
    this.mixer.stopAllAction();
    this.bikeRoot.add(this.root);
    this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0);
  }
}
