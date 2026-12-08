// Paste-able test helper: steers along the centreline at a target speed. Used for physics tuning.
window.autopilot = (targetKmh = 60, look = 14) => (bike, track, hint) => {
  const S = track.samples, n = S.length, a = S[(hint + look) % n];
  const p = bike.body.translation(), r = bike.body.rotation();
  const fx = 2 * (r.x * r.z + r.w * r.y), fz = 1 - 2 * (r.x * r.x + r.y * r.y);
  const want = Math.atan2(a.x - p.x, a.z - p.z), have = Math.atan2(fx, fz);
  let err = want - have; err = Math.atan2(Math.sin(err), Math.cos(err));
  const kmh = bike.speed * 3.6;
  return { steer: Math.max(-1, Math.min(1, err * 3)), thr: kmh < targetKmh ? 1 : 0, brk: kmh > targetKmh + 8 ? 0.6 : 0 };
};
// Speed per section: slower for turns, jump-specific speeds.
window.SPEEDS = { gap: 50, tabletop: 45, rhythm: 38, whoops: 50, sand: 40, stepup: 42, stepdown: 40 };
window.autopilot2 = (scale = 1) => (bike, track, hint) => {
  const S = track.samples, n = S.length;
  let v = 70, piece = null;
  for (let k = 0; k < 30; k++) {
    const s = S[(hint + k) % n];
    if (Math.abs(s.curv) > 0.06) v = Math.min(v, 30);
    if (!piece && s.piece) piece = s.piece;
  }
  const cur = S[hint].piece || piece;
  if (cur && SPEEDS[cur]) v = Math.min(v, SPEEDS[cur]);
  return autopilot(v * scale)(bike, track, hint);
};
