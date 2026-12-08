// Records the announcer with ElevenLabs into assets/voice/<id>.mp3 (optional: you can also record docs/announcer-script.md by hand).
//   ELEVENLABS_API_KEY=... node tools/make_voice.mjs            picks the deepest male voice your account can use
//   ELEVENLABS_API_KEY=... VOICE_ID=... node tools/make_voice.mjs   use a voice you chose in the Voice Library
// Clips already recorded are skipped; delete assets/voice/*.mp3 to re-record with a different voice.
import { mkdir, writeFile, access } from 'node:fs/promises';
import { CLIPS } from '../src/lines.js';

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('Set ELEVENLABS_API_KEY first.'); process.exit(1); }
const API = 'https://api.elevenlabs.io', H = { 'xi-api-key': KEY };
const dir = new URL('../assets/voice/', import.meta.url);

async function pickVoice() {
  if (process.env.VOICE_ID) return { voice_id: process.env.VOICE_ID, name: process.env.VOICE_ID };
  const res = await fetch(`${API}/v2/voices?page_size=100`, { headers: H });
  if (!res.ok) throw new Error(`voices: ${res.status} ${await res.text()}`);
  const { voices } = await res.json();
  const score = v => {
    const t = `${v.name} ${v.description || ''} ${Object.values(v.labels || {}).join(' ')}`.toLowerCase();
    if (/female|woman/.test(t)) return -1;
    return /baritone/.test(t) * 5 + /announc|sport|commentat/.test(t) * 4 + /deep|resonant|gravel|bass/.test(t) * 3
      + /energetic|excit|confident|intense/.test(t) * 2 + /male/.test(t) + /american/.test(t);
  };
  const ranked = voices.map(v => [score(v), v]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]);
  console.log('Top voices:', ranked.slice(0, 5).map(([s, v]) => `${v.name} (${v.voice_id}) score ${s}`).join(' | '));
  if (!ranked.length) throw new Error('no usable voices on this account');
  return ranked[0][1];
}

const voice = await pickVoice();
console.log(`Voice: ${voice.name}`);
await mkdir(dir, { recursive: true });
for (const [id, text] of Object.entries(CLIPS)) {
  const file = new URL(`${id}.mp3`, dir);
  if (await access(file).then(() => true, () => false)) continue;
  const res = await fetch(`${API}/v1/text-to-speech/${voice.voice_id}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
    // low stability + high style: a lively, shouted PA delivery
    body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.3, similarity_boost: 0.8, style: 0.65, use_speaker_boost: true, speed: 1.05 } }),
  });
  if (!res.ok) { console.error(`failed ${id}: ${res.status} ${await res.text()}`); continue; }
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  console.log('✓', id);
}
console.log('Done.');
