// Test helper: a camera fixed in the bike's frame, rendered over the game view. freecam([x,y,z]) / freecam(null) to stop.
import * as THREE from 'three';
const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 500);
let off = null;
let target = null;   // optional Object3D to look at instead of the bike (world offset then)
window.freecam = (o = [4, 1, 0.3], t = null) => { const start = !off; off = o; target = t; if (start && off) requestAnimationFrame(loop); };
function loop() {
  if (!off) return;
  const g = window.game;
  if (target) { const p = target.getWorldPosition(new THREE.Vector3()); cam.position.set(p.x + off[0], p.y + off[1], p.z + off[2]); cam.lookAt(p); g.renderer.render(g.scene, cam); return requestAnimationFrame(loop); }
  const p = g.bike.body.translation(), q = g.bike.body.rotation();
  cam.position.copy(new THREE.Vector3(...off).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w))).add(p);
  cam.lookAt(p.x, p.y + 0.6, p.z);
  g.renderer.render(g.scene, cam); requestAnimationFrame(loop);
}
