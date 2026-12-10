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
const BASE = arg('base', 'http://localhost:8765'), OUT = path.resolve(arg('out', 'video')), preview = !!arg('preview', false), PLAN = arg('plan', 'launch');
const FPS = 30, W = 1920, H = 1080, BAR = 60 / 132 * 4, MUSIC_FROM = 38;   // music starts 38 16ths in, so the full band lands on the first cut
const CUT0 = (64 - MUSIC_FROM) * BAR / 16;                                    // = 2.95 s
fs.mkdirSync(OUT, { recursive: true });

// shot plan. dur in bars (after the poster). ready: pre-roll (not filmed) until the subject is in place.
const LAUNCH = [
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
// update video (Dec 2026): what changed, one caption per change. cap: [title, sub, 'right'?]
const UPDATE = [
  { url: '/?track=mx1&go=1&demo=1', pre: 'drop', shots: [
    { sec: CUT0, shot: ['crane', { h: 10, dist: 24, spin: 0.08 }], ready: ['racing', { sec: 3 }], cap: ['Champion Biker update', 'A new look and smoother racing'] },
    { bars: 2, shot: ['chase', { who: 0, back: 6, up: 1.3 }], cap: ['Real photographed sky', 'Day tracks lit by a real sky'] },
  ] },
  { url: '/?track=sx3&go=1&demo=1', pre: 'drop', shots: [
    { bars: 2, shot: ['side', { who: 0, lat: 4.5, h: 0.8 }], ready: ['meBefore', { type: 'whoops', from: 6, to: 40 }], cap: ['Photo-scanned dirt', 'Real dirt, sand and grass textures'] },
  ] },
  { url: '/?track=sx1&go=1&demo=1', shots: [
    { bars: 2, shot: ['orbit', { who: 'me', r: 2.5, h: 1.2, az0: -1.35, spin: -0.3 }], cap: ['Glossy bikes, cloth kit', 'Metal frames, matte tyres, shiny helmets'] },
    { bars: 2, shot: ['chase', { who: 0, back: 4.5, up: 1.5 }], at: [[0, 'drop']], cap: ['Stadium light reflections', 'Night tracks reflect their own lights'] },
  ] },
  { url: '/?track=sx1&go=1&demo=1', pre: 'drop', showPause: true, shots: [
    { bars: 1, shot: ['chase', { who: 0 }], ready: ['racing', { sec: 4 }] },
    { bars: 2, at: [[0, 'key:Escape']], cap: ['New pause menu', 'Resume, restart, sound and every control', 'right'] },
  ] },
  { url: '/?track=mx1&go=1&demo=1', pre: 'drop', shots: [
    { bars: 2, shot: ['chase', { who: 0, back: 4.5, up: 1.6 }], ready: ['meBefore', { type: 'tabletop', from: 25, to: 60 }], cap: ['Smoother on more laptops', 'Up to twice the frame rate'] },
  ] },
  { url: '/?track=sx3', poster: true, shots: [{ sec: 'rest', cap: ['Play free in your browser', 'championbiker.palasharma.com', 'right'] }] },
];
const REELS = PLAN === 'update' ? UPDATE : LAUNCH;
const TOTAL = 30;
// captions: game's menu type and inks, lower left (or right), faded in and out with each shot
const CAP_CSS = `#dcap{position:fixed;left:64px;bottom:64px;z-index:99;font-family:Barlow,system-ui,sans-serif;color:#ececf0;opacity:0;pointer-events:none;
  padding:20px 28px;border-radius:14px;background:rgba(14,14,16,.72)}#dcap.right{left:auto;right:64px}
  #dcap b{display:block;font:600 52px/1.05 "Barlow Condensed",sans-serif}#dcap b::first-letter{color:#ff7a1a}#dcap span{display:block;margin-top:6px;font-size:24px;color:#a3a3ab}`;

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
const file = path.join(OUT, `champion-biker${PLAN === 'update' ? '-update' : ''}${preview ? '-preview' : ''}-video.mp4`);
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
    await page.addStyleTag({ content: reel.showPause ? HIDE_HUD.replace(',#pause', '') : HIDE_HUD });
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
  if (PLAN === 'update') await page.evaluate(css => { const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    const d = document.createElement('div'); d.id = 'dcap'; d.innerHTML = '<b></b><span></span>'; document.body.append(d); }, CAP_CSS);
  for (const s of reel.shots) {
    const dur = s.sec === 'rest' ? TOTAL - tCut : s.sec ?? s.bars * BAR;
    if (s.ready) {
      await page.evaluate(([n, p]) => D.ready(n, p), s.ready);
      let k = 0; while (!(await page.evaluate(() => window.__ready())) && k++ < 2400) await step();
      if (k >= 2400) console.warn('\nready timed out:', JSON.stringify(s.ready));
    }
    if (s.shot) await page.evaluate(([n, p]) => D.shot(n, p), s.shot);
    const end = tCut + dur, at = [...(s.at ?? [])];
    if (PLAN === 'update') await page.evaluate(c => { const d = document.getElementById('dcap'); d.style.opacity = 0; d.className = c?.[2] ?? '';
      if (c) { d.querySelector('b').textContent = c[0]; d.querySelector('span').textContent = c[1]; } }, s.cap ?? null);
    while (frame < Math.round(end * FPS)) {
      const t = frame / FPS - tCut;
      while (at.length && at[0][0] <= t) {
        const [, a] = at.shift();
        if (a === 'drop') await page.evaluate(() => D.drop());
        else if (a.startsWith('key:')) await page.keyboard.press(a.slice(4));
      }
      await step(1000 * stride / FPS);
      if (s.cap) await page.evaluate(o => document.getElementById('dcap').style.opacity = o, Math.max(0, Math.min(1, (t - 0.25) / 0.4, (dur - t - 0.1) / 0.4)));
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
fs.writeFileSync(path.join(OUT, PLAN === 'update' ? 'music-update.wav' : 'music.wav'), Buffer.from(wav, 'base64'));
await browser.close();
console.log(`\nvideo -> ${file}\nmusic -> ${path.join(OUT, PLAN === 'update' ? 'music-update.wav' : 'music.wav')}`);
