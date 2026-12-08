// Trains the AI's jump speeds: for every jump section, rides one bike in at a range of speeds and keeps the ones
// that land clean (no crash, no hard landing). Run in the game's console, then paste the result into src/ai_trained.js under its class (?bike=...):
//   copy(await (await import('/tools/train_ai.js')).train(game))
import { jumpPieces } from '/src/race.js';
import { SURFACES } from '/src/track.js';

export async function train(game, speeds = Array.from({ length: 21 }, (_, k) => 24 + k * 2), lines = [-1.5, 1.5], only = null) {   // only: a piece type, to retrain just that jump
  const { racers, track, world } = game, r = racers[1], b = r.bike, S = track.samples, n = S.length, dt = world.timestep;
  game.race.phase = 'train';   // the render loop leaves the bikes alone
  const out = {}, log = [];
  for (const j of jumpPieces(track)) {
    if (only && j.piece !== only) continue;
    const ok = [];
    for (const kmh of speeds) {
     let good = true;
     for (const line of lines) {
      const v = kmh / 3.6, i0 = (j.a - 22 + n) % n;
      r.place(i0, line); const s0 = S[i0];
      b.body.setLinvel({ x: s0.tx * v, y: 0, z: s0.tz * v }, true);
      let crashed = false, hard = 0, t = 0, vMin = v;
      const grade = b.grade.bind(b); b.grade = (...a) => { grade(...a); hard = Math.max(hard, b.lastGrade?.vn || 0); };
      while (t < 12) {
        const into = (r.hint - j.a + n) % n;
        if (into > j.b - j.a + 25 && into < n / 2) break;   // past the section
        const inp = { steer: r.steerTo(14, line), ...r.hold(v), lean: 0 };
        if (!b.grounded) { inp.thr = 0; inp.brk = 0; }
        b.step(dt, inp, SURFACES); world.step(); r.update(0);
        if (b.crash > 0) { crashed = true; break; }
        if (t > 0.5) vMin = Math.min(vMin, b.speed || 0);
        t += dt;
      }
      b.grade = grade;
      const stall = vMin < 0.45 * v;   // landed short against the next face and stopped: not clean either
      const clean = !crashed && hard < 7.5 && t < 12 && !stall;
      log.push(`${j.piece}@${j.a} ${kmh} line ${line}: ${clean ? 'ok' : crashed ? 'crash' : t >= 12 ? 'stuck' : stall ? 'stall' : 'hard ' + hard.toFixed(1)}`);
      good &&= clean;
      await new Promise(res => setTimeout(res));   // keep the page responsive
     }
     if (good) ok.push(kmh);
    }
    // keep only speeds with clean neighbours: an AI a little off its target still lands it
    out[j.a] = ok.filter(k => ok.includes(k - 2) && ok.includes(k + 2));
  }
  game.resetRace();
  console.log(log.join('\n'));
  return JSON.stringify(out);
}
