// Upstash Redis over its REST API (no npm package). Vercel's Upstash integration sets one of these env pairs.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

// cmds: [["HINCRBY", key, field, 1], ...] → array of results, in order
async function pipeline(cmds, fetchImpl = fetch) {
  if (!URL_ || !TOKEN) throw new Error('Redis env vars missing');
  const r = await fetchImpl(`${URL_}/pipeline`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error(`Redis ${r.status}`);
  return (await r.json()).map(x => x.result);
}
const day = (d = new Date()) => d.toISOString().slice(0, 10);   // UTC date

module.exports = { pipeline, day };
