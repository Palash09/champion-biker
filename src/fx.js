// Dirt roost: clods thrown from the rear tyre and kicked up on landings.
import * as THREE from 'three';

export class Roost {
  constructor(scene, max = 600) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.045, 0),
      new THREE.MeshStandardMaterial({ color: 0x5a3b24, roughness: 1 }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.p = Array.from({ length: max }, () => ({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), s: 1, spin: 0 }));
    this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.sv = new THREE.Vector3(); this.axis = new THREE.Vector3(1, 0.3, 0.2).normalize();
  }
  emit(pos, vel, spread = 1.5) {
    const p = this.p[this.next]; this.next = (this.next + 1) % this.max;
    p.life = 0.8 + Math.random() * 0.7;
    p.pos.copy(pos);
    p.vel.copy(vel).add(new THREE.Vector3((Math.random() - 0.5) * spread, Math.random() * spread, (Math.random() - 0.5) * spread));
    p.s = 0.5 + Math.random() * 1.6;
    p.spin = Math.random() * 6;
  }
  update(dt) {
    let j = 0;
    for (const p of this.p) {
      if (p.life <= 0) { this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(j++, this.m); continue; }
      p.life -= dt;
      p.vel.y -= 9.81 * dt;
      p.vel.multiplyScalar(1 - 0.8 * dt);
      p.pos.addScaledVector(p.vel, dt);
      p.spin += dt * 8;
      const s = p.s * Math.min(1, p.life * 3);
      this.q.setFromAxisAngle(this.axis, p.spin);
      this.mesh.setMatrixAt(j++, this.m.compose(p.pos, this.q, this.sv.set(s, s, s)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
