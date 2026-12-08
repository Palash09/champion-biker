// Speedometer: an analogue dial (0–120 km/h over a 270° sweep) with a sprung needle and a digital readout.
// The face is drawn once to an offscreen canvas; each frame only the needle and the number are redrawn.
const MAX = 120, A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;   // 0 km/h at lower left, 120 at lower right

export function makeSpeedo(canvas, size = 200) {
  const dpr = Math.min(devicePixelRatio, 2), c = size / 2, R = size / 2 - 4;
  canvas.width = canvas.height = size * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  const ang = v => A0 + SWEEP * Math.min(1, Math.max(0, v / MAX));

  const face = document.createElement('canvas'); face.width = face.height = size * dpr;
  { const f = face.getContext('2d'); f.scale(dpr, dpr);
    // bezel and dial
    f.beginPath(); f.arc(c, c, R, 0, Math.PI * 2); f.fillStyle = 'rgba(12,12,14,0.82)'; f.fill();
    f.lineWidth = 3; f.strokeStyle = '#3a3a40'; f.stroke();
    f.beginPath(); f.arc(c, c, R - 5, 0, Math.PI * 2); f.lineWidth = 1; f.strokeStyle = 'rgba(236,236,240,0.08)'; f.stroke();
    // red zone 100–120
    f.beginPath(); f.arc(c, c, R - 12, ang(100), ang(MAX)); f.lineWidth = 6; f.strokeStyle = '#d8402f'; f.stroke();
    // ticks: major every 20 with numbers, minor every 5
    f.textAlign = 'center'; f.textBaseline = 'middle'; f.font = `600 ${Math.round(size * 0.085)}px "Barlow Condensed", system-ui, sans-serif`;
    for (let v = 0; v <= MAX; v += 5) {
      const a = ang(v), major = v % 20 === 0, mid = v % 10 === 0, r0 = R - (major ? 22 : mid ? 18 : 15), r1 = R - 9;
      f.beginPath(); f.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); f.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      f.lineWidth = major ? 2.5 : 1.2; f.strokeStyle = v >= 100 ? '#ff8a7a' : major ? '#ececf0' : '#8d8f94'; f.stroke();
      if (major) { const rt = R - 36; f.fillStyle = '#ececf0'; f.fillText(String(v), c + Math.cos(a) * rt, c + Math.sin(a) * rt); }
    }
    f.fillStyle = '#8d8f94'; f.font = `500 ${Math.round(size * 0.06)}px Barlow, system-ui, sans-serif`; f.fillText('km/h', c, c + R * 0.62);
  }

  let shown = 0, vel = 0;
  return {
    draw(kmh, dt) {
      // sprung needle: quick to follow, a touch of overshoot like a real gauge
      const k = 120, damp = 18; vel += ((kmh - shown) * k - vel * damp) * dt; shown += vel * dt;
      g.clearRect(0, 0, size, size); g.drawImage(face, 0, 0, size, size);
      const a = ang(shown);
      g.save(); g.translate(c, c); g.rotate(a);
      g.beginPath(); g.moveTo(-14, -3); g.lineTo(R - 14, -1); g.lineTo(R - 14, 1); g.lineTo(-14, 3); g.closePath();
      g.fillStyle = '#ff7a1a'; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 4; g.fill(); g.restore();
      g.beginPath(); g.arc(c, c, 9, 0, Math.PI * 2); g.fillStyle = '#1f1f23'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ff7a1a'; g.stroke();
      g.fillStyle = '#ececf0'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `600 ${Math.round(size * 0.17)}px "Barlow Condensed", system-ui, sans-serif`;
      g.fillText(String(Math.round(kmh)), c, c + R * 0.4);
    },
  };
}
