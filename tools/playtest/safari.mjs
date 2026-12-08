// Same play-test as play.mjs, in Safari through safaridriver (WebDriver). Needs Safari → Settings → Developer →
// "Allow remote automation". Usage: safaridriver -p 4445 & node tools/playtest/safari.mjs [url] [outDir]
import fs from 'node:fs';
const [, , URL = 'https://championbiker.palasharma.com/', OUT = '/tmp'] = process.argv;
const W = 'http://localhost:4445';
const req = async (m, p, body) => (await (await fetch(W + p, { method: m, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json()).value;
const s = (await req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } })).sessionId;
if (!s) throw new Error('no Safari session: is "Allow remote automation" on and safaridriver running on 4445?');
const S = p => `/session/${s}${p}`, log = (...a) => console.log('[safari]', ...a);
const js = (script, args = []) => req('POST', S('/execute/sync'), { script, args });
const jsAsync = script => req('POST', S('/execute/async'), { script, args: [] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const KEY = { Space: ' ', Enter: '', Escape: '', KeyW: 'w', KeyA: 'a', KeyD: 'd', KeyR: 'r', KeyC: 'c' };
const keys = (...seq) => req('POST', S('/actions'), { actions: [{ type: 'key', id: 'kb', actions: seq.map(([t, k]) => t === 'pause' ? { type: 'pause', duration: k } : { type: t, value: KEY[k] }) }] });
const press = k => keys(['keyDown', k], ['keyUp', k]);
const shot = async n => fs.writeFileSync(`${OUT}/safari-${n}.png`, Buffer.from(await req('GET', S('/screenshot')), 'base64'));
try {
  await req('POST', S('/window/rect'), { width: 1440, height: 900 });
  const t0 = Date.now();
  await req('POST', S('/url'), { url: URL });
  for (let i = 0; i < 60 && !(await js("return getComputedStyle(document.querySelector('.i-load')).display === 'none'")); i++) await wait(1000);
  log('loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's; body:', await js('return document.body.className'));
  await js("window.__errs = []; addEventListener('error', e => __errs.push(e.message)); addEventListener('unhandledrejection', e => __errs.push(String(e.reason)));");
  await shot('1-intro');
  await press('Space'); await wait(1200);
  log('after key:', await js('return document.body.className'), 'audio:', await js('return window.game.audio?.ctx?.state'));
  await shot('2-menu');
  for (let i = 0; i < 3; i++) { await press('Enter'); await wait(1500); }
  for (let i = 0; i < 30 && (await js('return window.game.race.phase')) !== 'race'; i++) await wait(1000);
  log('phase:', await js('return window.game.race.phase'));
  const a = await js('return window.game.camera.position.toArray()');
  const seq = [['keyDown', 'KeyW']];
  for (let i = 0; i < 8; i++) { const k = i % 2 ? 'KeyA' : 'KeyD'; seq.push(['keyDown', k], ['pause', 250], ['keyUp', k], ['pause', 750]); }
  await keys(...seq);   // W stays down through the steering taps
  const fps = await jsAsync("const done = arguments[0]; let n = 0; const t0 = performance.now(); const f = () => (++n, performance.now() - t0 < 2000 ? requestAnimationFrame(f) : done(n / 2)); requestAnimationFrame(f);");
  await shot('3-race');
  await keys(['keyUp', 'KeyW']);
  const c = await js('return window.game.camera.position.toArray()');
  log('rode 8 s: camera moved', Math.hypot(c[0] - a[0], c[2] - a[2]).toFixed(0), 'm; fps', fps, '; hud:', (await js("return document.querySelector('#hud').textContent")).replace(/\s+/g, ' ').slice(0, 60));
  await press('Escape'); await wait(600);
  log('pause:', await js("return document.body.classList.contains('paused')")); await shot('4-pause');
  await press('Escape'); await wait(600);
  log('resumed:', !(await js("return document.body.classList.contains('paused')")));
  await press('KeyR'); await wait(800); await press('KeyC'); await wait(800); await shot('5-reset-cam');
  const errs = await js('return window.__errs');
  log('errors:', errs.length ? errs : 'none');
} finally { await req('DELETE', S('')); }
