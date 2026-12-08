// Self-play tuning for the AI's racecraft: races the AI against a stand-in for the player (a weaker, wobbly rider)
// with candidate traffic settings, scores each race (bumping the player and crashing cost far more than pace gains),
// and keeps the best. Run in the game's console, then paste the result into AI_PARAMS in src/race.js:
//   copy(JSON.stringify(await (await import('/tools/tune_ai.js')).tune(game, 16)))
import { AI_PARAMS, DIFF } from '/src/race.js';

// one race of `sec` seconds with these traffic settings (counting is done by instrument())
export function race(game, params, sec = 120, seed = 1) {
  const { racers } = game, me = racers[0];
  let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  game.resetRace(); game.dropGate();
  racers.forEach(r => { if (r !== me) r.ai = { skill: DIFF.skill[0] + rnd() * (DIFF.skill[1] - DIFF.skill[0]), line: (rnd() - 0.5) * 3, look: 12 + rnd() * 6, params }; });
  // the stand-in player: keyboard-style steering, a wandering line, a little slower, now and then a lift
  me.ai = { skill: 0.88, line: 0, look: 12 };
  game.sim(sec, () => {
    me.ai.line = Math.sin(game.race.clock * 0.4) * 2.2;
    const i = me.drive([me]);
    i.steer = Math.abs(i.steer) > 0.15 ? Math.sign(i.steer) : 0;
    if (Math.sin(game.race.clock * 1.3) > 0.97) i.thr = 0;
    return i;
  }, 999, true);
}

// contact and crash counting needs per-step hooks: wrap the bikes' step functions for the duration of a race
function instrument(game) {
  const { racers } = game, me = racers[0], stats = { hitMe: 0, hitAI: 0, crashes: 0 }, pairs = new Set();
  const undo = racers.map((r, k) => {
    const step = r.bike.step.bind(r.bike);
    r.bike.step = (...a) => {
      step(...a);
      if (k !== racers.length - 1) return;
      // after the last bike stepped: every pair closer than a bike's length and at the same height counts once per contact
      for (let x = 0; x < racers.length; x++) for (let y = x + 1; y < racers.length; y++) {
        const p = racers[x].bike.body.translation(), q = racers[y].bike.body.translation(), key = x * 10 + y;
        const close = Math.hypot(p.x - q.x, p.z - q.z) < 1.3 && Math.abs(p.y - q.y) < 1;
        if (game.race.clock * 1000 - game.race.start < 4000) continue;   // the gate row starts 1.3 m apart
        if (close && !pairs.has(key)) { pairs.add(key); if (x === 0) stats.hitMe++; else stats.hitAI++; }
        if (!close) pairs.delete(key);
      }
    };
    const crash = r.bike.doCrash.bind(r.bike);
    r.bike.doCrash = t => { if (r !== me) stats.crashes++; crash(t); };
    return () => { delete r.bike.step; delete r.bike.doCrash; };
  });
  return { stats, done: () => undo.forEach(f => f()) };
}

export function score(game, params, races = 2, sec = 120) {
  let total = { hitMe: 0, hitAI: 0, crashes: 0, progress: 0 };
  for (let k = 0; k < races; k++) {
    const ins = instrument(game);
    race(game, params, sec, 11 + k * 7);
    ins.done();
    const prog = game.racers.slice(1).reduce((a, r) => a + r.progress, 0) / (game.racers.length - 1);
    total.hitMe += ins.stats.hitMe; total.hitAI += ins.stats.hitAI; total.crashes += ins.stats.crashes; total.progress += prog;
  }
  // pace counts (progress in samples), but hitting the player is the worst thing an AI can do
  total.score = total.progress / races - 150 * total.hitMe - 40 * total.hitAI - 60 * total.crashes;
  return total;
}

export async function tune(game, rounds = 16) {
  const keys = { gap: [1.2, 2.4], gapHuman: [1.8, 3.2], look: [10, 30], lookHuman: [20, 50], brakeGap: [6, 20], swerve: [0.01, 0.06] };
  let best = { ...AI_PARAMS }, bestScore = score(game, best);
  const log = [`start ${JSON.stringify(bestScore)}`];
  for (let r = 0; r < rounds; r++) {
    // mutate the best so far (hill climbing with random steps)
    const cand = { ...best };
    for (const [k, [lo, hi]] of Object.entries(keys)) if (Math.random() < 0.5) cand[k] = +Math.min(hi, Math.max(lo, best[k] + (Math.random() - 0.5) * (hi - lo) * 0.4)).toFixed(3);
    const sc = score(game, cand);
    log.push(`${r}: ${sc.score.toFixed(0)} (me ${sc.hitMe}, ai ${sc.hitAI}, crash ${sc.crashes}) ${JSON.stringify(cand)}`);
    if (sc.score > bestScore.score) { best = cand; bestScore = sc; }
    await new Promise(res => setTimeout(res));
  }
  game.racers.forEach(r => { if (r.idx > 0) r.ai.params = best; });
  game.racers[0].ai = null;
  game.resetRace();
  console.log(log.join('\n'));
  return { best, bestScore, log };
}
