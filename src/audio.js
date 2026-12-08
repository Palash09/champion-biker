import { SETTINGS } from './settings.js';
// Synthesised sound (Web Audio, no samples): the player's single-cylinder 4-stroke engine with gears,
// landings, crashes (positional for other riders), a stadium crowd, gate drop, countdown beeps; plus the announcer
// (recorded clips).
// Browsers only start audio after a user gesture, so the context is created on the first key/click.
import * as THREE from 'three';

const GEARS = [1170, 860, 680, 540, 432];   // engine rpm per m/s of road speed, 1st..5th (5th ≈ 100 km/h at 12k)

export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.voices = new Map();
    const start = () => { if (!this.ctx) this.init(); else if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume(); };
    addEventListener('keydown', start); addEventListener('pointerdown', start);
  }

  init() {
    const ctx = this.ctx = new AudioContext();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : SETTINGS.sound;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.bus = { engine: this.gain(0.38), fx: this.gain(0.9), crowd: this.gain(0.6) };
    // 2 s of white noise, reused by every noise source
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    // engine timbre: a pulse-like spectrum (odd + even harmonics falling off), thumpy at low rpm
    const n = 24, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) im[k] = (k % 2 ? 1 : 0.7) / Math.pow(k, 1.5);   // steep fall-off: a thump, not a buzz
    this.engineWave = ctx.createPeriodicWave(re, im);
    // 2-stroke: every rev fires, a brighter, buzzier spectrum (the 'ring-ding')
    const im2 = new Float32Array(n);
    for (let k = 1; k < n; k++) im2[k] = (k % 2 ? 1 : 0.5) / Math.pow(k, 1.05);
    this.engineWave2 = ctx.createPeriodicWave(re, im2);
    this.shaper = new Float32Array(1024).map((_, i) => Math.tanh((i / 512 - 1) * 1.2));
    // crowd: the recorded stadium crowd, looped. Muffled and lower between moments, it opens up and swells on cheers
    this.crowdLP = ctx.createBiquadFilter(); this.crowdLP.type = 'lowpass'; this.crowdLP.frequency.value = 2200;
    this.crowdG = this.gain(0.5, this.bus.crowd); this.crowdLP.connect(this.crowdG);
    fetch('assets/crowd.mp3').then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => {
      const src = ctx.createBufferSource(); src.buffer = seamless(buf, ctx); src.loop = true;
      src.connect(this.crowdLP); src.start(0, Math.random() * buf.duration);
    }).catch(e => console.warn('crowd sound', e));
    this.rumble = this.loopNoise(this.bus.crowd, 'lowpass', 180, 0.7, 0.15);   // the bowl's low hum
    this.crowdBoost = 0;
  }

  // stadium PA for the announcer: thin out the lows, a touch of the bowl's echo
  pa() {
    if (!this._pa) {
      const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140;
      hp.connect(this.gain(1.1, this.master));
      hp.connect(stadiumReverb(this.ctx, 1.6)).connect(this.gain(0.18, this.master));
      this._pa = hp;
    }
    return this._pa;
  }
  gain(v, to = this.master) { const g = this.ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
  noise(loop = false) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; s.loopStart = Math.random(); return s; }
  loopNoise(out, type, freq, Q, level) {
    const src = this.noise(true), f = this.ctx.createBiquadFilter(), g = this.gain(level, out);
    f.type = type; f.frequency.value = freq; f.Q.value = Q;
    src.connect(f).connect(g); src.start();
    return { f, g };
  }
  panner(out) {
    const p = this.ctx.createPanner();
    Object.assign(p, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 5, rolloffFactor: 1.3, maxDistance: 400 });
    p.connect(out); return p;
  }
  setPos(p, v) { const t = this.ctx.currentTime; p.positionX.setTargetAtTime(v.x, t, 0.03); p.positionY.setTargetAtTime(v.y, t, 0.03); p.positionZ.setTargetAtTime(v.z, t, 0.03); }

  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : SETTINGS.sound, this.ctx.currentTime, 0.05); return this.muted; }
  setVolume(v) { SETTINGS.sound = v; if (this.master && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  // ---------- engines ----------
  voice(key, positional, s) {
    let v = this.voices.get(key);
    if (v) return v;
    const ctx = this.ctx;
    const panner = positional ? this.panner(this.bus.engine) : null;
    const out = this.gain(0, panner || this.bus.engine);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.9;
    const ws = ctx.createWaveShaper(); ws.curve = this.shaper;
    const pre = this.gain(0.5, ws); ws.connect(lp).connect(out);
    const o1 = ctx.createOscillator(); o1.setPeriodicWave(s.stroke === 2 ? this.engineWave2 : this.engineWave); o1.connect(pre);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.detune.value = 7; const g2 = this.gain(0.15, pre); o2.connect(g2);
    const sub = ctx.createOscillator(); sub.type = 'triangle'; const gs = this.gain(0.5, pre); sub.connect(gs);
    // intake / mechanical rasp
    const nz = this.noise(true), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3; const gn = this.gain(0, out);
    nz.connect(bp).connect(gn);
    [o1, o2, sub, nz].forEach(s => s.start());
    v = { out, lp, o1, o2, sub, bp, gn, panner, rpm: s.idle, gear: 0 };
    this.voices.set(key, v);
    return v;
  }

  engine(key, bike, thr, pos, positional) {
    const s = bike.spec, IDLE = s.idle, REDLINE = s.redline, two = s.stroke === 2;
    const v = this.voice(key, positional, s), t = this.ctx.currentTime, dt = 1 / 60;
    const speed = Math.abs(bike.speed || 0), rear = bike.wheels[1];
    let target;
    if (!bike.grounded || rear.slip || bike.crash > 0) target = bike.crash > 0 ? IDLE : IDLE + thr * (REDLINE - IDLE - 1000);   // free revving
    else {
      // shift by road speed; clutch slips below ~8 km/h
      // gearing scales with the rev range: a 2-stroke screams higher in each gear
      const g = REDLINE / 12500, up = REDLINE * 0.88, down = REDLINE * (two ? 0.55 : 0.44);
      while (v.gear < GEARS.length - 1 && speed * GEARS[v.gear] * g > up) v.gear++;
      while (v.gear > 0 && speed * GEARS[v.gear] * g < down) v.gear--;
      target = Math.max(speed * GEARS[v.gear] * g, IDLE + thr * (speed < 2.2 ? 5000 : 0));
    }
    target = Math.min(REDLINE, target);
    v.rpm += (target - v.rpm) * Math.min(1, dt * (target > v.rpm ? 10 : 6));
    const f = v.rpm / (two ? 60 : 120);                      // firing frequency: 2-stroke every rev, 4-stroke every other
    v.o1.frequency.setTargetAtTime(f, t, 0.02); v.o2.frequency.setTargetAtTime(f * 2, t, 0.02); v.sub.frequency.setTargetAtTime(f * 0.5, t, 0.02);
    v.lp.frequency.setTargetAtTime((two ? 500 : 200) + thr * (two ? 1800 : 1100) + v.rpm * 0.07, t, 0.04);
    v.bp.frequency.setTargetAtTime(f * 9, t, 0.03);
    v.gn.gain.setTargetAtTime((0.005 + thr * 0.025) * (two ? 1.8 : 1), t, 0.05);
    v.out.gain.setTargetAtTime((0.18 + thr * 0.42 + v.rpm / REDLINE * 0.25) * (bike.crash > 0 ? 0.4 : 1), t, 0.05);
    if (v.panner) this.setPos(v.panner, pos);
    return v;
  }

  // ---------- one-shots ----------
  hit({ freq = 400, type = 'lowpass', Q = 1, dur = 0.3, level = 1, at = null, tone = 0, toneEnd = 0 }) {
    const ctx = this.ctx, t = ctx.currentTime, pan = at ? this.panner(this.bus.fx) : null, out = this.gain(0, pan || this.bus.fx);
    if (pan) { pan.positionX.value = at.x; pan.positionY.value = at.y; pan.positionZ.value = at.z; }
    out.gain.setValueAtTime(level, t); out.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const s = this.noise(), f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q;
    s.connect(f).connect(out); s.start(t); s.stop(t + dur);
    if (tone) {   // pitched body: a falling thump or a ringing clank
      const o = ctx.createOscillator(), g = this.gain(level * 0.9, out); o.frequency.setValueAtTime(tone, t);
      if (toneEnd) o.frequency.exponentialRampToValueAtTime(toneEnd, t + dur);
      o.connect(g); o.start(t); o.stop(t + dur);
    }
  }
  beep(freq, dur = 0.18, level = 0.35) {
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = this.gain(0, this.bus.fx);
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.01); g.gain.setValueAtTime(level, t + dur - 0.03); g.gain.linearRampToValueAtTime(0, t + dur);
    const lp = ctx.createBiquadFilter(); lp.frequency.value = 3000; o.connect(lp).connect(g); o.start(t); o.stop(t + dur);
  }
  // at: world position for other riders (positional), omitted for the player
  landing(vn, at = null) { const k = Math.min(1, vn / 10); this.hit({ freq: 380, dur: 0.35, level: 0.25 + k * 0.7, tone: 90, toneEnd: 38, at }); this.hit({ freq: 1400, type: 'bandpass', Q: 2, dur: 0.12, level: 0.1 + k * 0.2, at }); }
  crash(at = null) { this.hit({ freq: 800, dur: 0.9, level: 0.9, tone: 70, toneEnd: 30, at }); this.hit({ freq: 3000, type: 'bandpass', Q: 1.5, dur: 0.5, level: 0.35, at }); }
  gateDrop() { for (let k = 0; k < 3; k++) setTimeout(() => this.ctx && this.hit({ freq: 1600 + k * 300, type: 'bandpass', Q: 9, dur: 0.45, level: 0.6, tone: 420 + k * 90 }), k * 35); this.cheer(0.8); }
  cheer(amount) { this.crowdBoost = Math.max(this.crowdBoost, amount); }

  // per frame: listener follows the camera; engines for every racer
  update(dt, camera, racers, me, inp) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const L = this.ctx.listener, t = this.ctx.currentTime, p = camera.position;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02);
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    for (const r of racers) {
      const b = r.bike, pos = b.body.translation();
      const thr = inp.thr;
      if (r === me) this.engine(r.idx, b, thr, pos, false);   // only your own engine: six at once was a buzz
      // landings and crashes: the player's are up close, other riders' come from where they are
      const at = r === me ? null : pos;
      if (r.wasAir && b.grounded && r.airFor > 0.3) this.landing(b.lastGrade?.vn ?? 3, at);
      if (b.crash > 0 && !r.wasCrash) this.crash(at);
      if (r === me && r.airFor > 1.2 && b.grounded && r.wasAir) this.cheer(0.5);   // big jump
      r.airFor = b.grounded ? 0 : (r.airFor || 0) + dt;
      r.wasAir = !b.grounded; r.wasCrash = b.crash > 0;
    }
    // crowd swells on events and settles back
    this.crowdBoost = Math.max(0, this.crowdBoost - dt * 0.2);
    const cb = this.crowdBoost;
    this.rumble.g.gain.setTargetAtTime(0.15 + cb * 0.3, t, 0.2);
    this.crowdG.gain.setTargetAtTime(0.5 + cb * 0.7, t, 0.25);
    this.crowdLP.frequency.setTargetAtTime(2200 + cb * 9000, t, 0.25);
  }
}

// the end of the clip cross-faded into its start (2 s), so the loop has no seam
function seamless(buf, ctx, secs = 2) {
  const f = Math.floor(secs * buf.sampleRate), n = buf.length - f, out = ctx.createBuffer(buf.numberOfChannels, n, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c), o = out.getChannelData(c);
    o.set(d.subarray(0, n));
    for (let k = 0; k < f; k++) { const u = k / f; o[k] = d[n + k] * Math.cos(u * Math.PI / 2) + d[k] * Math.sin(u * Math.PI / 2); }
  }
  return out;
}

// a big room: decaying stereo noise as the reverb impulse (for the PA)
function stadiumReverb(ctx, secs = 2.2) {
  const n = Math.floor(ctx.sampleRate * secs), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  const conv = ctx.createConvolver(); conv.buffer = ir; return conv;
}

// Stadium announcer: recorded clips (assets/voice/<id>.mp3) played over the PA, one at a time, with a cooldown so it
// stays intermittent. Clips that haven't been recorded yet are skipped.
export class Announcer {
  constructor(audio, ids) {
    this.audio = audio; this.have = new Set(); this.bufs = new Map(); this.queue = []; this.playing = null; this.next = 0; this.idleAt = 0;
    // which clips exist: read the folder listing (dev server); where there's no listing, ask for each clip
    fetch('assets/voice/').then(r => r.ok ? r.text() : Promise.reject())
      .then(html => ids.forEach(id => html.includes(`${id}.mp3`) && this.have.add(id)))
      .catch(() => ids.forEach(id => this.have.add(id)));   // no listing (static host): assume every clip is there; a missing one just stays silent
  }
  get enabled() { return this.have.size > 0; }
  load(id) {
    if (!this.bufs.has(id)) this.bufs.set(id, fetch(`assets/voice/${id}.mp3`).then(r => r.arrayBuffer()).then(b => this.audio.ctx.decodeAudioData(b)).catch(() => null));
    return this.bufs.get(id);
  }
  // priority lines (finish, crashes, last lap) cut in; others wait for the cooldown. after: queue behind the current line
  say(text, priority = false, after = false) {
    const a = this.audio;
    if (Array.isArray(text)) {   // a random recorded one, never the same as last time
      const got = text.filter(id => this.have.has(id)), fresh = got.filter(id => id !== this.last);
      text = (fresh.length ? fresh : got)[Math.floor(Math.random() * (fresh.length || got.length))];
    }
    if (!this.have.has(text) || a.muted || !a.ctx) return;
    const now = performance.now();
    if (!priority && !after && (now < this.next || this.playing)) return;
    if (priority) this.stop();
    this.last = text;
    this.queue.push(text);
    if (!this.playing) this.playNext();
    this.next = now + 7000; this.idleAt = now + 22000 + Math.random() * 15000;
    a.cheer(priority ? 0.6 : 0.25);
  }
  async playNext() {
    const text = this.queue.shift();
    if (!text) { this.playing = null; return; }
    this.playing = true;
    const buf = await this.load(text), a = this.audio;
    if (!buf || this.playing !== true) { if (this.playing === true) this.playNext(); return; }
    const src = a.ctx.createBufferSource(); src.buffer = buf; src.connect(a.pa());
    src.onended = () => { if (this.playing === src) this.playNext(); };
    this.playing = src; src.start();
  }
  // filler chatter when nothing has happened for a while
  idle(line) { if (this.enabled && performance.now() > this.idleAt) this.say(line()); }
  stop() { this.queue = []; const p = this.playing; this.playing = null; if (p && p !== true) { p.onended = null; p.stop(); } }
}
