// Play-test the game in a real browser: intro → menu → race (throttle + steering) → pause → resume → reset.
// Usage: node tools/playtest/play.mjs <browser: chrome|brave|chromium> [url] [outDir]
import { createRequire } from 'node:module'; import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(path.join(os.homedir(), '.claude/skills/diorama-demo-video/scripts/package.json'));
const { chromium } = require('playwright-core');
const [, , which = 'chrome', URL = 'https://championbiker.palasharma.com/', OUT = '/tmp'] = process.argv;
const pw = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const exe = {
  chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  brave: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  chromium: path.join(pw, fs.readdirSync(pw).filter(x => /^chromium-\d+$/.test(x)).sort().pop(), 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
}[which];
const b = await chromium.launch({ executablePath: exe, headless: false, args: ['--window-size=1440,900'] });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
const errs = [], log = (...a) => console.log(`[${which}]`, ...a);
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && errs.push('console: ' + m.text()));
p.on('requestfailed', r => errs.push('failed: ' + r.url()));
p.on('response', r => r.status() >= 400 && !r.url().endsWith('/voice/') && errs.push(`${r.status()}: ${r.url()}`));
const shot = n => p.screenshot({ path: `${OUT}/${which}-${n}.jpg`, type: 'jpeg', quality: 70 });
const g = f => p.evaluate(f);
const fps = () => g(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => (++n, performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r(+(n / 2).toFixed(1))); requestAnimationFrame(f); }));
const camPos = () => g(() => window.game.camera.position.toArray());

const t0 = Date.now();
await p.goto(URL);
await p.waitForFunction(() => getComputedStyle(document.querySelector('.i-go')).display !== 'none' && document.querySelector('.i-load') && getComputedStyle(document.querySelector('.i-load')).display === 'none', null, { timeout: 60000 }).catch(() => log('intro ready-state not detected'));
log('loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's; body:', await g(() => document.body.className));
await shot('1-intro');
await p.keyboard.press('Space'); await p.waitForTimeout(1200);
log('after key:', await g(() => document.body.className), 'audio:', await g(() => window.game.audio?.ctx?.state));
await shot('2-menu');
for (const step of ['mode', 'track', 'bike']) { await p.keyboard.press('Enter'); await p.waitForTimeout(1500); }
await p.waitForFunction(() => !document.body.classList.contains('menu'), null, { timeout: 30000 });
log('race screen, phase:', await g(() => window.game.race.phase));
await p.waitForFunction(() => window.game?.race?.phase === 'race', null, { timeout: 30000 }).catch(() => log('gate never dropped'));
const a = await camPos();
await p.keyboard.down('KeyW');
for (let i = 0; i < 8; i++) { await p.keyboard.down(i % 2 ? 'KeyA' : 'KeyD'); await p.waitForTimeout(250); await p.keyboard.up(i % 2 ? 'KeyA' : 'KeyD'); await p.waitForTimeout(750); }
const f = await fps();
await shot('3-race');
await p.keyboard.up('KeyW');
const c = await camPos(), moved = Math.hypot(c[0] - a[0], c[2] - a[2]);
log('rode 8 s: camera moved', moved.toFixed(0), 'm; fps', f, '; hud:', (await p.textContent('#hud')).replace(/\s+/g, ' ').slice(0, 60));
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
log('pause:', await g(() => document.body.classList.contains('paused')));
await shot('4-pause');
await p.keyboard.press('Escape'); await p.waitForTimeout(600);
log('resumed:', !(await g(() => document.body.classList.contains('paused'))));
await p.keyboard.press('KeyR'); await p.waitForTimeout(800); await p.keyboard.press('KeyC'); await p.waitForTimeout(800);
await shot('5-reset-cam');
log('errors:', errs.length ? errs : 'none');
await b.close();
