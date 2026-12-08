// GET /api/stats?days=30 — totals for the dashboard. No key: this project (stats.palasharma.com) sits behind Vercel
// Authentication on all deployments, so only signed-in members of the Vercel account reach it. Same origin only.
const { pipeline, day } = require('./_redis.js');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end();
  const n = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365);
  const days = [...Array(n)].map((_, i) => day(new Date(Date.now() - (n - 1 - i) * 86400e3)));
  const cmds = days.flatMap(d => [['HGETALL', `stats:${d}`], ['PFCOUNT', `visitors:${d}`], ['PFCOUNT', `players:${d}`]]);
  cmds.push(['PFCOUNT', 'visitors:all'], ['PFCOUNT', 'players:all']);
  try {
    const r = await pipeline(cmds);
    const toObj = a => { const o = {}; for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = +a[i + 1]; return o; };   // HGETALL comes back flat
    res.status(200).json({
      days: days.map((d, i) => ({ date: d, counts: toObj(r[i * 3]), visitors: r[i * 3 + 1], players: r[i * 3 + 2] })),
      visitorsAll: r[r.length - 2], playersAll: r[r.length - 1],
    });
  } catch (e) { console.error(e.message); res.status(500).json({ error: 'store unavailable' }); }
};
