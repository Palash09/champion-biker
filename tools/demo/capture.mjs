#!/usr/bin/env node
// Champion Biker demo video: real races filmed with scripted cameras, frame by frame in headless Chromium with a
// virtual clock (smooth whatever the machine speed), cut on the bars of the game's own menu music.
//   node tools/demo/capture.mjs [--base http://localhost:8765] [--out video] [--preview]
// Needs the dev server running, ffmpeg, and Chromium in the Playwright cache (uses the demo skill's playwright-core).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(path.join(os.homedir(), '.claude/skills/diorama-demo-video/scripts/package.json'));
const { chromium } = require('playwright-core');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
const BASE = arg('base', 'http://localhost:8765'), OUT = path.resolve(arg('out', 'video')), preview = !!arg('preview', false);
const FPS = 30, W = 1920, H = 1080, BAR = 60 / 132 * 4, MUSIC_FROM = 38;   // music starts 38 16ths in, so the full band lands on the first cut
const CUT0 = (64 - MUSIC_FROM) * BAR / 16;                                    // = 2.95 s
fs.mkdirSync(OUT, { recursive: true });

// shot plan. dur in bars (after the poster). ready: pre-roll (not filmed) until the subject is in place.
const REELS = [
  { url: '/?track=sx1', poster: true, shots: [{ sec: CUT0 }] },
  { url: '/?track=sx1&go=1&demo=1', shots: [
    { bars: 2, shot: ['gate', { ahead: 24, lat: 3, h: 1 }], at: [[0.35, 'drop']] },
    { bars: 2, shot: ['chase', { who: 0 }] },
    { bars: 2, shot: ['side', { who: 0, lat: 6.5, h: 1.4, lead: 2.5 }], ready: ['meBefore', { type: 'gap', nth: 0, from: 20, to: 50 }] },
  ] },
  { url: '/?track=sx3&go=1&demo=1', pre: 'drop', shots: [
    { bars: 2, shot: ['side', { who: 0, lat: 7, h: 2.6 }], ready: ['meBefore', { type: 'whoops', from: 6, to: 40 }] },
  ] },
  { url: '/?track=mx1&go=1&demo=1', pre: 'drop', shots: [
    { bars: 2, shot: ['crane', { h: 14, dist: 24 }], ready: ['racing', { sec: 4 }] },
    { bars: 2, shot: ['chase', { who: 0, back: 4.5, up: 1.6 }], ready: ['meBefore', { type: 'tabletop', from: 25, to: 60 }] },
  ] },
  { url: '/?track=sx1', menu: true, shots: [{ bars: 1, at: [[0.55, 'key:ArrowLeft']] }] },
  { url: '/?track=sx3', poster: true, shots: [{ sec: 'rest' }] },
];
const TOTAL = 30;

function findChrome() {
  const r = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const d = fs.readdirSync(r).filter(x => /^chromium-\d+$/.test(x)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1])[0];
  return path.join(r, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
}
const VIRTUAL_TIME = `(() => {
  let now = 0; const q = [];
  performance.now = () => now; const D0 = Date.now(); Date.now = () => D0 + now;
  window.requestAnimationFrame = cb => (q.push(cb), q.length); window.cancelAnimationFrame = () => {};
  window.__step = dt => { now += dt; q.splice(0).forEach(f => f(now)); };
})();`;
const HIDE_HUD = '#hud,#board,#minimap,#help,#speed,#event,#results,#pause{display:none!important}';

const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const file = path.join(OUT, `champion-biker${preview ? '-preview' : ''}-video.mp4`);
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'slow', '-crf', preview ? '26' : '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', String(FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] });
const write = async buf => { if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r)); };

let tCut = 0, frame = 0;   // shot boundaries in seconds, kept on the bar grid; frames counted against them
const stride = preview ? 3 : 1;
for (const reel of REELS) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.addInitScript(VIRTUAL_TIME);
  await page.goto(BASE + reel.url, { waitUntil: 'networkidle' });
  const step = (ms = 1000 / FPS) => page.evaluate(d => window.__step(d), ms);
  // loading awaits animation frames too, so keep the virtual clock ticking until the game exists
  for (let k = 0; !(await page.evaluate(() => !!window.game)); k++) { if (k > 1500) throw new Error('game did not load: ' + reel.url); await step(16); await page.waitForTimeout(40); }
  for (let i = 0; i < 4; i++) await step(16);   // shaders compile
  if (!reel.poster && !reel.menu) {
    await page.addStyleTag({ content: HIDE_HUD });
    await page.addScriptTag({ type: 'module', url: '/tools/demo/director.js' });
    await page.waitForFunction(() => window.D);
    if (reel.pre === 'drop') await page.evaluate(() => D.drop());
  }
  if (reel.poster) for (let i = 0; i < 30; i++) await step();   // intro copy settles (its entrance fades in over 0.5 s)
  if (reel.menu) {
    for (const k of ['Space', 'Enter', 'Enter']) { await page.keyboard.press(k); await step(); await step(); }
    await page.waitForTimeout(3000);                             // the four bike models load (network, real time)
    for (let i = 0; i < 20; i++) await step();
  }
  for (const s of reel.shots) {
    const dur = s.sec === 'rest' ? TOTAL - tCut : s.sec ?? s.bars * BAR;
    if (s.ready) {
      await page.evaluate(([n, p]) => D.ready(n, p), s.ready);
      let k = 0; while (!(await page.evaluate(() => window.__ready())) && k++ < 2400) await step();
      if (k >= 2400) console.warn('\nready timed out:', JSON.stringify(s.ready));
    }
    if (s.shot) await page.evaluate(([n, p]) => D.shot(n, p), s.shot);
    const end = tCut + dur, at = [...(s.at ?? [])];
    while (frame < Math.round(end * FPS)) {
      const t = frame / FPS - tCut;
      while (at.length && at[0][0] <= t) {
        const [, a] = at.shift();
        if (a === 'drop') await page.evaluate(() => D.drop());
        else if (a.startsWith('key:')) await page.keyboard.press(a.slice(4));
      }
      await step(1000 * stride / FPS);
      const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
      for (let k = 0; k < stride && frame < Math.round(end * FPS); k++, frame++) await write(buf);
      if (frame % 60 < stride) process.stdout.write(`\r${(frame / FPS).toFixed(1)}s / ${TOTAL}s`);
    }
    tCut = end;
  }
  await page.close();
}
ff.stdin.end(); await new Promise(r => ff.on('close', r));

// soundtrack: the game's menu music rendered offline from the same code, started so the band lands on the first cut
const page = await browser.newPage();
await page.goto(BASE + '/index.html?track=sx1', { waitUntil: 'domcontentloaded' });
const wav = await page.evaluate(async ({ from, total }) => {
  const { MenuMusic } = await import('/src/music.js');
  const ctx = new OfflineAudioContext(2, 48000 * total, 48000), m = new MenuMusic(ctx), S16 = 60 / 132 / 4;
  m.out.gain.value = 0.85;
  for (let s = from, t = 0; t < total; s++, t += S16) m.play(s, t + 0.0001);
  const b = await ctx.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), N = L.length;
  const buf = new DataView(new ArrayBuffer(44 + N * 4)), w = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); buf.setUint32(4, 36 + N * 4, true); w(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true);
  buf.setUint32(24, 48000, true); buf.setUint32(28, 48000 * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true); w(36, 'data'); buf.setUint32(40, N * 4, true);
  for (let i = 0; i < N; i++) { buf.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); buf.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  let bin = ''; const u = new Uint8Array(buf.buffer); for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(bin);
}, { from: MUSIC_FROM, total: TOTAL });
fs.writeFileSync(path.join(OUT, 'music.wav'), Buffer.from(wav, 'base64'));
await browser.close();
console.log(`\nvideo -> ${file}\nmusic -> ${path.join(OUT, 'music.wav')}`);
