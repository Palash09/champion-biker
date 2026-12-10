// POST /api/track — counts one anonymous game event. Only known events, tracks and bikes are stored, as daily
// counters (stats:YYYY-MM-DD hash) plus unique-visitor and unique-player HyperLogLogs. Keys expire after 400 days.
const { pipeline, day } = require('./_redis.js');

const EVENTS = ['visit', 'start', 'finish', 'quit', 'restart', 'champ_done'];
const TRACKS = ['sx1', 'sx2', 'sx3', 'mx1'], BIKES = ['mx85', 'mx125', 'mx250', 'mx450'], MODES = ['single', 'champ', 'tt'];
const TTL = 400 * 86400;

// pure part, tested below: event body → Redis commands (null = ignore)
function commands(b, today = day()) {
  if (!b || !EVENTS.includes(b.e) || typeof b.v !== 'string' || b.v.length > 64) return null;
  const k = `stats:${today}`, c = [['HINCRBY', k, b.e, 1]], inc = f => c.push(['HINCRBY', k, f, 1]);
  const t = TRACKS.includes(b.track) ? b.track : null, bike = BIKES.includes(b.bike) ? b.bike : null, mode = MODES.includes(b.mode) ? b.mode : null;
  if (b.e === 'visit') { c.push(['PFADD', `visitors:${today}`, b.v], ['PFADD', 'visitors:all', b.v]); if (b.new === true) inc('visit:new'); }
  if (t && ['start', 'finish', 'quit', 'restart'].includes(b.e)) inc(`${b.e}:${t}`);
  if (bike && b.e === 'start') inc(`start:bike:${bike}`);
  if (mode && ['start', 'finish', 'quit'].includes(b.e)) inc(`${b.e}:mode:${mode}`);
  if (b.e === 'start') c.push(['PFADD', `players:${today}`, b.v], ['PFADD', 'players:all', b.v]);
  if (b.e === 'finish' && Number.isInteger(b.pos) && b.pos >= 1 && b.pos <= 6) { inc(`finish:pos:${b.pos}`); if (t) inc(`finish:${t}:pos:${b.pos}`); }
  if (b.e === 'quit' && Number.isInteger(b.lap) && b.lap >= 1 && b.lap <= 3) inc(`quit:lap:${b.lap}`);
  if (b.e === 'champ_done' && Number.isInteger(b.pos) && b.pos >= 1 && b.pos <= 6) inc(`champ_done:pos:${b.pos}`);
  for (const key of [k, `visitors:${today}`, `players:${today}`]) c.push(['EXPIRE', key, TTL]);
  return c;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); else if (Buffer.isBuffer(b)) b = JSON.parse(b.toString()); } catch { return res.status(400).end(); }
  const c = commands(b);
  if (!c) return res.status(400).end();
  try { await pipeline(c); res.status(204).end(); } catch (e) { console.error(e.message); res.status(500).end(); }
};
module.exports.commands = commands;

// self-check (runs in tests via `node api/track.js`)
if (require.main === module) {
  const assert = require('node:assert');
  assert.strictEqual(commands({ e: 'nope', v: 'x' }), null);
  assert.strictEqual(commands({ e: 'start', v: 5 }), null);
  const c = commands({ e: 'finish', v: 'abc', track: 'sx2', bike: 'mx450', mode: 'champ', pos: 2 }, '2026-12-08');
  const f = c.filter(x => x[0] === 'HINCRBY').map(x => x[2]);
  assert.deepStrictEqual(f, ['finish', 'finish:sx2', 'finish:mode:champ', 'finish:pos:2', 'finish:sx2:pos:2']);
  assert.ok(!commands({ e: 'start', v: 'a', track: 'evil' }).some(x => String(x[2]).includes('evil')));
  console.log('track.js ok');
}
