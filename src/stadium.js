// Supercross stadium: rounded-rectangle bowl of two seating tiers, roof ring with light rigs,
// LED ribbon boards, video screens, a tunnel, and crowd seat slots for the instanced crowd.
import * as THREE from 'three';


// perimeter: rounded rectangle, half-extents A x B, corner radius R; returns point + outward normal at distance t
function perimeter(A, B, R) {
  const sx = 2 * (A - R), sz = 2 * (B - R), arc = Math.PI * R / 2;
  const segs = [
    { len: sx, f: t => [-(A - R) + t, B, 0, 1] },                                        // +z side, going +x
    { len: arc, f: t => { const a = t / R; return [A - R + Math.sin(a) * R, B - R + Math.cos(a) * R, Math.sin(a), Math.cos(a)]; } },
    { len: sz, f: t => [A, B - R - t, 1, 0] },
    { len: arc, f: t => { const a = t / R; return [A - R + Math.cos(a) * R, -(B - R) - Math.sin(a) * R, Math.cos(a), -Math.sin(a)]; } },
    { len: sx, f: t => [A - R - t, -B, 0, -1] },
    { len: arc, f: t => { const a = t / R; return [-(A - R) - Math.sin(a) * R, -(B - R) - Math.cos(a) * R, -Math.sin(a), -Math.cos(a)]; } },
    { len: sz, f: t => [-A, -(B - R) + t, -1, 0] },
    { len: arc, f: t => { const a = t / R; return [-(A - R) - Math.cos(a) * R, B - R + Math.sin(a) * R, -Math.cos(a), Math.sin(a)]; } },
  ];
  const total = segs.reduce((s, g) => s + g.len, 0);
  return { total, at(t) { t = ((t % total) + total) % total; for (const g of segs) { if (t <= g.len) { const [x, z, nx, nz] = g.f(t); return { x, z, nx, nz }; } t -= g.len; } } };
}

// cross-section of the stands: [outward distance from the floor edge, height, kind]
function standsProfile() {
  const P = [[0, 0, 'wall'], [0, 3.2, 'wall'], [3, 3.2, 'concourse']];
  let d = 3, y = 3.2;
  const tier1 = [];
  for (let r = 0; r < 22; r++) { P.push([d, y + 0.42, 'riser']); y += 0.42; tier1.push([d + 0.3, y]); P.push([d + 0.85, y, 'seat']); d += 0.85; }
  P.push([d + 2.5, y, 'concourse']); d += 2.5;
  P.push([d, y + 3.5, 'fascia']); y += 3.5;                       // LED ribbon board lives on this face
  const tier2 = [];
  for (let r = 0; r < 26; r++) { P.push([d, y + 0.55, 'riser']); y += 0.55; tier2.push([d + 0.3, y]); P.push([d + 0.8, y, 'seat']); d += 0.8; }
  P.push([d, y + 6, 'back']); P.push([d + 4, y + 6, 'back']); P.push([d + 4, 0, 'back']);
  return { P, tier1, tier2, top: y + 6, depth: d + 4, fascia: P.findIndex(p => p[2] === 'fascia') };
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// distant crowd painted onto the upper tier (cheap and reads as people from the floor)
export function crowdTexture() {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#20232a'; g.fillRect(0, 0, w, h);
    const shirts = ['#d8d8d8', '#1d1d1d', '#b3261e', '#1f4fa0', '#e0b020', '#2e7d32', '#ff7a00', '#6b6b6b', '#8e24aa', '#f5f5f5'];
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      if (Math.random() < 0.18) continue;                          // empty seats
      g.fillStyle = shirts[Math.floor(Math.random() * shirts.length)];
      g.fillRect(x, y + 2, 4, 4);
      g.fillStyle = ['#c9a283', '#9a6c48', '#5e3c24', '#dcb898'][Math.floor(Math.random() * 4)];
      g.fillRect(x + 1, y, 2, 2);
    }
  });
}

// Promo board: palasharma.com. The canvas is as wide as its text, so the board is never stretched.
export const PROMO = [
  { t: 'PALASHARMA.COM', c: '#ff7a00' },
  { t: 'PRODUCT BUILDER', c: '#ffffff' },
  { t: 'SCALABLE AI TOOLS', c: '#4fd1ff' },
  { t: 'PALASHARMA.COM', c: '#ff7a00' },
  { t: 'BUILDING AI PRODUCTS THAT SCALE', c: '#ffffff' },
];
export function promoBoardTexture(h = 256) {
  const font = `900 ${Math.round(h * 0.56)}px "Arial Black", Arial, sans-serif`;
  const m = document.createElement('canvas').getContext('2d'); m.font = font;
  const pad = h * 0.9, sep = h * 0.5;
  const widths = PROMO.map(p => m.measureText(p.t).width + pad);
  const w = Math.ceil(widths.reduce((a, b) => a + b, 0) + sep * PROMO.length);
  console.assert(w <= 8192, 'promo board wider than a canvas allows; lower h');
  const tex = canvasTex(w, h, (g) => {
    g.fillStyle = '#06080c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0d1118'; g.fillRect(0, h * 0.08, w, h * 0.84);
    g.font = font; g.textBaseline = 'middle'; g.textAlign = 'left';
    let x = sep / 2;
    PROMO.forEach((p, i) => {
      g.fillStyle = p.c; g.fillText(p.t, x + pad / 2, h * 0.53);
      x += widths[i];
      g.fillStyle = '#ff7a00'; g.beginPath(); g.arc(x + sep / 2, h / 2, h * 0.07, 0, Math.PI * 2); g.fill();
      x += sep;
    });
  });
  tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 16;
  return { tex, aspect: w / h };
}

// Styles: dome = indoor arena under a roof ring of light rigs; ballpark = open-air bowl at dusk with floodlight towers;
// speedway = one long grandstand on the infield of a speedway (daylight), the other sides open to the grass.
const STYLE = {
  dome: { seat: 0x1d2f5c, seat2: 0x7a1b1b, concrete: 0x5d5f63, roof: true },
  ballpark: { seat: 0x0f4d43, seat2: 0x0f4d43, concrete: 0x8a8378, towers: true },
  speedway: { seat: 0x9aa3ad, seat2: 0x2d4f8a, concrete: 0xa8a49c, side: true },
};
export function buildStadium(scene, { A = 92, B = 44, R = 30, style = 'dome' } = {}) {
  const ST = STYLE[style] || STYLE.dome;
  const per = perimeter(A, B, R);
  const prof = standsProfile();
  const STEP = 2;
  const n = Math.ceil(per.total / STEP);
  const cols = prof.P.length;
  const pos = [], col = [], uv = [], idx = [];
  const concrete = new THREE.Color(ST.concrete), seat = new THREE.Color(ST.seat), seat2 = new THREE.Color(ST.seat2), dark = new THREE.Color(0x2a2c30);
  // speedway: stands only along the -z side (the start straight faces them)
  const keep = t => !ST.side || per.at(t).nz < -0.3;
  const tunnelAt = per.total * 0.75 + (per.total / 8) * 0;          // centre of the -x end
  for (let i = 0; i <= n; i++) {
    const p = per.at(i * STEP);
    prof.P.forEach(([d, y, kind], j) => {
      pos.push(p.x + p.nx * d, y, p.z + p.nz * d);
      const c = kind === 'seat' ? (y > 15 ? seat2 : seat) : kind === 'riser' ? concrete : kind === 'fascia' ? dark : kind === 'back' ? dark : concrete;
      col.push(c.r, c.g, c.b);
      uv.push(i * STEP / 12, j / cols);
    });
  }
  for (let i = 0; i < n; i++) {
    const a = i * cols, b = (i + 1) * cols;
    if (keep((i + 0.5) * STEP)) for (let j = 0; j < cols - 1; j++) idx.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const bowl = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  bowl.receiveShadow = true;
  scene.add(bowl);

  // upper tier crowd skin: a strip laid over the tier-2 rows
  const t2a = prof.tier2[0], t2b = prof.tier2[prof.tier2.length - 1];
  const strip = (d0, y0, d1, y1, mat, lift = 0.25, tile = 120) => {
    const sp = [], su = [], si = [];
    for (let i = 0; i <= n; i++) {
      const p = per.at(i * STEP);
      sp.push(p.x + p.nx * d0, y0 + lift, p.z + p.nz * d0, p.x + p.nx * d1, y1 + lift, p.z + p.nz * d1);
      su.push(-i * STEP / tile, 0, -i * STEP / tile, 1);   // negative: the perimeter runs right-to-left seen from the floor
      if (i < n && keep((i + 0.5) * STEP)) { const a = i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
    g.setIndex(si); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); scene.add(m); return m;
  };
  const crowdTex = crowdTexture(); crowdTex.wrapS = THREE.RepeatWrapping;
  strip(t2a[0], t2a[1], t2b[0], t2b[1], new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 1, side: THREE.DoubleSide }));
  // tier-1 rows behind the 3D crowd (rows 12+) get the painted crowd too
  const t1a = prof.tier1[12], t1b = prof.tier1[prof.tier1.length - 1];
  strip(t1a[0], t1a[1], t1b[0], t1b[1], new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 1, side: THREE.DoubleSide }));

  // LED ribbon board on the fascia between tiers
  const [fd, fy] = prof.P[prof.fascia - 1];
  const promo = promoBoardTexture(180);   // 180 px tall keeps the whole message under the 8192 px canvas limit
  // slightly dimmed so bloom does not smear the letters
  const ribbon = strip(fd - 0.08, fy + 0.4, fd - 0.08, fy + 3.1, new THREE.MeshBasicMaterial({ map: promo.tex, color: 0xcccccc, side: THREE.DoubleSide, toneMapped: false }), 0, 2.7 * promo.aspect);

  // roof ring with light rigs on its inner edge
  const roofY = prof.top + 10;
  const roofIn = -8, roofOut = prof.depth + 2;
  if (ST.roof) strip(roofIn, roofY, roofOut, roofY + 4, new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 1, side: THREE.DoubleSide }), 0);
  const lampGeo = new THREE.BoxGeometry(1.4, 0.5, 0.9), lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false });
  const lampCount = Math.floor(per.total / 6);
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let k = 0; k < lampCount; k++) {
    const p = per.at(k * per.total / lampCount);
    q.setFromEuler(new THREE.Euler(0.6, Math.atan2(p.nx, p.nz), 0, 'YXZ'));
    m4.compose(new THREE.Vector3(p.x + p.nx * (roofIn + 0.8), roofY - 0.6, p.z + p.nz * (roofIn + 0.8)), q, new THREE.Vector3(1, 1, 1));
    lamps.setMatrixAt(k, m4);
  }
  if (ST.roof) scene.add(lamps);
  if (ST.towers) {   // six floodlight towers standing behind the bowl, lamp banks aimed at the floor
    const pole = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.7, metalness: 0.4 });
    for (let k = 0; k < 6; k++) {
      const p = per.at(per.total * (k + 0.5) / 6), d = prof.depth + 6, x = p.x + p.nx * d, z = p.z + p.nz * d, hgt = prof.top + 22;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.1, hgt, 10), pole); m.position.set(x, hgt / 2, z); scene.add(m);
      const head = new THREE.Group(); head.position.set(x, hgt, z); head.lookAt(0, 0, 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.6), pole); head.add(frame);
      const bank = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 1.2, 0.3), lampMat, 18);
      for (let r = 0; r < 3; r++) for (let q2 = 0; q2 < 6; q2++) { m4.makeTranslation(-4.6 + q2 * 1.85, -2 + r * 2, 0.45); bank.setMatrixAt(r * 6 + q2, m4); }
      head.add(bank); scene.add(head);
    }
  }

  // video screens hanging above each end
  const screens = [];
  for (const sx of [-1, 1]) {
    const tex = canvasTex(1024, 512, () => {});
    const s = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    s.position.set(sx * (A - 4), ST.roof ? roofY - 9 : 16, 0); s.rotation.y = -sx * Math.PI / 2;
    if (!ST.roof) for (const lz of [-9, 9]) {   // no roof to hang from: the screen stands on two legs
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10, 0.8), new THREE.MeshStandardMaterial({ color: 0x2a2c30 })); leg.position.set(sx * (A - 3.5), 5, lz); scene.add(leg);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(25, 13, 1), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    frame.position.copy(s.position).add(new THREE.Vector3(sx * 0.55, 0, 0)); frame.rotation.y = s.rotation.y;
    scene.add(frame, s); screens.push(tex);
  }

  // tunnel mouth in the podium wall at the -x end
  const tp = per.at(tunnelAt);
  const tunnel = keep(tunnelAt) && new THREE.Mesh(new THREE.PlaneGeometry(10, 3), new THREE.MeshBasicMaterial({ color: 0x050505 }));
  if (tunnel) { tunnel.position.set(tp.x - 0.05 * tp.nx, 1.5, tp.z - 0.05 * tp.nz); tunnel.rotation.y = Math.atan2(tp.nx, tp.nz) + Math.PI; scene.add(tunnel); }

  // seat slots on the lower tier for the instanced 3D crowd
  const seats = [];
  for (let i = 0; i < per.total; i += 0.62) {
    const p = per.at(i);
    if (Math.abs(i - tunnelAt) < 7 || !keep(i)) continue;
    prof.tier1.forEach(([d, y]) => seats.push({ x: p.x + p.nx * d, y, z: p.z + p.nz * d, face: Math.atan2(-p.nx, -p.nz) }));
  }

  return { per, prof, seats, screens, roofY, A, B, R, ribbonTex: promo.tex };
}

// draw the live timing on the video screens
export function drawScreen(tex, lines) {
  const c = tex.image, g = c.getContext('2d');
  g.fillStyle = '#05070c'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ff7a00'; g.fillRect(0, 0, c.width, 70);
  g.fillStyle = '#000'; g.font = 'bold 44px Arial'; g.textAlign = 'left'; g.fillText('PALASHARMA.COM  •  LIVE', 24, 50);
  g.fillStyle = '#fff'; g.font = 'bold 64px Arial';
  lines.forEach((l, i) => g.fillText(l, 40, 170 + i * 95));
  g.fillStyle = '#4fd1ff'; g.font = 'bold 34px Arial';
  g.fillText('Product builder  •  Scalable AI tools  •  palasharma.com', 40, c.height - 30);
  tex.needsUpdate = true;
}
