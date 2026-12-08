// Mini-map: the track route seen from above with every rider as a dot in their team colour (you: larger, outlined).
// Works for any track: the route is fitted to the canvas, longest side across.
export function makeMinimap(canvas, track) {
  const S = track.samples, n = S.length, SIZE = 240, PAD = 14;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = canvas.height = SIZE * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const s of S) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
  const turn = z1 - z0 > x1 - x0;   // a tall route is turned a quarter so it fills the square
  const span = Math.max(x1 - x0, z1 - z0), k = (SIZE - 2 * PAD) / span;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const at = (x, z) => turn ? [SIZE / 2 + (z - cz) * k, SIZE / 2 - (x - cx) * k] : [SIZE / 2 + (x - cx) * k, SIZE / 2 + (z - cz) * k];

  const route = new Path2D(), jumps = new Path2D();
  S.forEach((s, i) => { const [u, v] = at(s.x, s.z); i ? route.lineTo(u, v) : route.moveTo(u, v); });
  route.closePath();
  for (let i = 0; i < n; i++) if (S[i].piece) {   // jump sections as short strokes over the route
    const [u, v] = at(S[i].x, S[i].z), [u2, v2] = at(S[(i + 1) % n].x, S[(i + 1) % n].z);
    jumps.moveTo(u, v); jumps.lineTo(u2, v2);
  }
  const hex = c => '#' + (c ?? 0xff6a00).toString(16).padStart(6, '0');

  return {
    draw(racers, me) {
      g.clearRect(0, 0, SIZE, SIZE);
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = 'rgba(8,8,10,0.8)'; g.lineWidth = 11; g.stroke(route);   // dark edge keeps it readable over dirt, crowd or sky
      g.strokeStyle = '#ececf0'; g.lineWidth = 5.5; g.stroke(route);
      g.strokeStyle = '#ff7a1a'; g.lineWidth = 5.5; g.stroke(jumps);
      // start / finish line across the route
      for (const [i, col] of [[0, '#22c55e'], [track.finishIndex, '#0e0e10']]) {
        const s = S[i], [u, v] = at(s.x + s.tz * 5, s.z - s.tx * 5), [u2, v2] = at(s.x - s.tz * 5, s.z + s.tx * 5);
        g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(u, v); g.lineTo(u2, v2); g.stroke();
      }
      for (const r of [...racers.filter(r => r !== me), me]) {   // you last, on top
        const p = r.bike.body.translation(), [u, v] = at(p.x, p.z), big = r === me;
        if (big) { g.beginPath(); g.arc(u, v, 11, 0, Math.PI * 2); g.fillStyle = 'rgba(8,8,10,0.55)'; g.fill(); }   // halo so you find yourself at a glance
        g.beginPath(); g.arc(u, v, big ? 7.5 : 5.5, 0, Math.PI * 2);
        g.fillStyle = hex(r.team); g.globalAlpha = r.bike.crash > 0 ? 0.45 : 1; g.fill(); g.globalAlpha = 1;
        g.lineWidth = big ? 3 : 1.5; g.strokeStyle = big ? '#fff' : 'rgba(8,8,10,0.9)'; g.stroke();
      }
    },
  };
}
