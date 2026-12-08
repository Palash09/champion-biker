// Fills in the announcer clips that haven't been recorded yet with VoiceStudio (https://voicestudio.sh, free, local),
// cloning the voice from one of the ElevenLabs clips so every line sounds like the same announcer.
// 1. Install and open VoiceStudio (its local API listens on http://localhost:3900).
// 2. node tools/voicestudio_fill.mjs              (add --dry to only list what's missing)
// Existing clips are never overwritten. Needs ffmpeg (to save mp3).
import { readFile, writeFile, access, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { CLIPS } from '../src/lines.js';

const API = process.env.VOICESTUDIO_URL || 'http://localhost:3900';
const dir = new URL('../assets/voice/', import.meta.url);
// reference: a clean ElevenLabs clip and exactly what it says
const REF = { id: 'gate_intro', text: CLIPS.gate_intro };
const STYLE = 'Excited stadium motocross announcer, deep baritone, shouting over a crowd, high energy.';

const exists = f => access(new URL(f, dir)).then(() => true, () => false);
const missing = [];
for (const id of Object.keys(CLIPS)) if (!await exists(`${id}.mp3`)) missing.push(id);
console.log(`${Object.keys(CLIPS).length - missing.length} recorded, ${missing.length} missing`);
if (process.argv.includes('--dry')) { console.log(missing.join('\n')); process.exit(0); }

const health = await fetch(`${API}/health`).then(r => r.json()).catch(() => null);
if (health?.status !== 'ok') { console.error(`VoiceStudio isn't answering at ${API}. Open the app first.`); process.exit(1); }
const ref = new Blob([await readFile(new URL(`${REF.id}.mp3`, dir))], { type: 'audio/mpeg' });

for (const id of missing) {
  const form = new FormData();
  form.append('text', CLIPS[id]);
  form.append('ref_audio', ref, `${REF.id}.mp3`);
  form.append('ref_text', REF.text);
  form.append('instruct', STYLE);
  form.append('language', 'en');
  // MOSS-TTS-Nano: Apache-2.0 and small enough for a 16 GB Mac (VoxCPM2 swapped; OmniVoice is non-commercial)
  form.append('engine', process.env.VOICESTUDIO_ENGINE || 'moss-tts-nano');
  const res = await fetch(`${API}/generate`, { method: 'POST', body: form });
  if (!res.ok) { console.error(`✗ ${id}: ${res.status} ${(await res.text()).slice(0, 200)}`); continue; }
  let audio;
  if ((res.headers.get('content-type') || '').startsWith('audio/')) audio = Buffer.from(await res.arrayBuffer());
  else {   // some versions answer with JSON pointing at the audio
    const j = await res.json(), url = j.url || j.audio_url || j.path;
    if (j.audio) audio = Buffer.from(j.audio, 'base64');
    else if (url) audio = Buffer.from(await (await fetch(new URL(url, API))).arrayBuffer());
    else { console.error(`✗ ${id}: unexpected answer ${JSON.stringify(j).slice(0, 200)}`); continue; }
  }
  // whatever format came back → trimmed mp3 like the other clips
  const tmp = new URL(`${id}.tmp`, dir), out = new URL(`${id}.mp3`, dir);
  await writeFile(tmp, audio);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', tmp.pathname, '-af',
    'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse',
    '-codec:a', 'libmp3lame', '-q:a', '3', out.pathname]);
  await unlink(tmp);
  console.log('✓', id);
}
console.log('Done. Reload the game.');
