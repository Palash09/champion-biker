// Time trial: one lap from the gate against the clock, which counts down to the bronze time.
// Gold is a typical AI lap from the gate at normal difficulty (measured 2026-12-10; the bike class changed it
// less than run-to-run noise, so one set of times per track). Silver is 8% slower, bronze 18%.
const GOLD = { sx1: 55000, sx2: 51000, sx3: 57500, mx1: 70000 };   // ms
export const medals = track => { const g = GOLD[track] || 60000; return [['Gold', g], ['Silver', Math.round(g * 1.08)], ['Bronze', Math.round(g * 1.18)]]; };
export const medalFor = (t, m) => (t && m.find(([, x]) => t <= x)?.[0]) || null;
export const bestKey = (track, cls) => `cbTT1_${track}_${cls}`;   // best one-lap time per track and bike
