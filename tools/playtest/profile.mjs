// Frame-time profile per track: fps, main-thread JS per frame, GPU time per frame (timer query), draw calls.
// Usage: node tools/playtest/profile.mjs [url-base] [cpuThrottle]   e.g. node tools/playtest/profile.mjs http://localhost:8765/ 4
import { createRequire } from 'node:module'; import os from 'node:os'; import path from 'node:path';
const require = createRequire(path.join(os.homedir(), '.claude/skills/diorama-demo-video/scripts/package.json'));
const { chromium } = require('playwright-core');
const [, , BASE = 'http://localhost:8765/', THROTTLE = '1', EXP = ''] = process.argv;   // EXP: JS run in the page before measuring, e.g. "game.bloom.enabled=false"
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: false, args: ['--window-size=1920,1100', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });   // a Retina laptop on an external 1080p-sized window
p.on('pageerror', e => console.log('pageerror:', e.message));
if (+THROTTLE > 1) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: +THROTTLE });
for (const track of (process.env.TRACKS || 'sx1,sx2,sx3,mx1').split(',')) {
  await p.goto(`${BASE}?go&track=${track}`);
  await p.waitForFunction(() => window.game?.race, null, { timeout: 90000 });
  await p.evaluate(() => window.game.dropGate());
  if (EXP) await p.evaluate(EXP);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => new Promise(done => {
    const g = window.game, gl = g.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const js = [], gpu = [], pend = []; let open = null, on = true;
    // one timer query around everything drawn in a frame: opened at the first render call, closed in a later rAF callback
    const base = g.renderer.render;
    g.renderer.render = function (s, c) { if (ext && !open) { open = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); } return base.call(this, s, c); };
    const f = ts => {
      js.push(performance.now() - ts);   // this callback runs after the game's, so this is the game's JS time this frame
      if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(open); open = null; }
      for (let i = pend.length - 1; i >= 0; i--) if (gl.getQueryParameter(pend[i], gl.QUERY_RESULT_AVAILABLE)) { gpu.push(gl.getQueryParameter(pend[i], gl.QUERY_RESULT) / 1e6); gl.deleteQuery(pend.splice(i, 1)[0]); }
      if (on) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
    setTimeout(() => {
      on = false; g.renderer.render = base;
      const med = a => { const s = [...a].sort((x, y) => x - y); return +(s[s.length >> 1] || 0).toFixed(1); };
      const c = g.renderer.domElement;
      done({ fps: +(js.length / 5).toFixed(1), jsMs: med(js), gpuMs: med(gpu), canvas: `${c.width}x${c.height}`, phase: g.race.phase });
    }, 5000);
  }));
  await p.keyboard.up('KeyW');
  console.log(track.padEnd(4), JSON.stringify(r));
}
await b.close();
