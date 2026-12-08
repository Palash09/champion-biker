// Menu music, synthesized: a driving rock loop at 132 bpm in E minor (Em–C–D–B). Drums, a palm-muted distorted
// power-chord guitar, picked bass, and a lead line on the second pass. Scheduled a little ahead of the audio clock.
import { SETTINGS } from './settings.js';

const BPM = 132, S16 = 60 / BPM / 4;
const midi = n => 440 * 2 ** ((n - 69) / 12);
const PROG = [40, 36, 38, 35];   // E2 C2 D2 B1, one bar each
// lead (midi, in 16ths: [step, note, length]) over the 4-bar progression; played on bars 9–16 of each 16-bar loop
const LEAD = [[0, 71, 6], [6, 74, 2], [8, 76, 8], [16, 72, 6], [22, 71, 2], [24, 69, 8], [32, 74, 6], [38, 76, 2], [40, 78, 8], [48, 75, 12], [60, 71, 4]];

export class MenuMusic {
  constructor(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
    this.out.connect(comp).connect(ctx.destination);
    // guitar bus: distortion then a cab-like low-pass
    this.gtr = ctx.createGain(); const ws = ctx.createWaveShaper(), curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 6); }
    ws.curve = curve; ws.oversample = '2x';
    const cab = ctx.createBiquadFilter(); cab.type = 'lowpass'; cab.frequency.value = 3200; cab.Q.value = 0.8;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
    const gv = ctx.createGain(); gv.gain.value = 0.16;
    this.gtr.connect(ws).connect(hp).connect(cab).connect(gv).connect(this.out);
    // noise buffer for snare and hats
    const b = this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.step = 0; this.next = 0; this.timer = 0;
  }

  start() {
    if (this.timer) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t); this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(this.level(), t + 1.5);
    this.step = 0; this.next = t + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  }
  stop(fade = 1.5) {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t); this.out.gain.setValueAtTime(this.out.gain.value, t); this.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => { clearInterval(this.timer); this.timer = 0; }, fade * 1000 + 100);
  }
  level() { return SETTINGS.music * 0.9; }
  setVolume(v) { SETTINGS.music = v; if (this.timer) this.out.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.05); }

  schedule() {
    while (this.next < this.ctx.currentTime + 0.12) { this.play(this.step, this.next); this.step++; this.next += S16; }
  }
  // one 16th step. 16-bar loop: bars 1–4 intro (kick, hats, bass), then full band; lead on bars 9–16. Loops back to bar 5.
  play(step, t) {
    const loop = 16 * 16, s = step < loop ? step : 64 + (step - 64) % (loop - 64);
    const bar = Math.floor(s / 16), i = s % 16, root = PROG[bar % 4], intro = bar < 4;
    // drums: kick on 1, the "and" of 2 and 3; snare on 2 and 4; 8th hats, open hat before each new bar
    if (i === 0 || i === 6 || i === 8 || (!intro && i === 11)) this.kick(t);
    if (!intro && (i === 4 || i === 12)) this.snare(t);
    if (!intro && bar % 4 === 3 && i >= 13) this.snare(t, 0.5);   // fill into the next phrase
    if (i % 2 === 0) this.hat(t, i === 14 ? 0.25 : 0.06, i === 14 ? 0.18 : 0.04);
    if (s % 64 === 0 && !intro) this.crash(t);
    // bass: 8ths on the root, octave pop on the last 8th
    if (i % 2 === 0) this.bass(t, root + (i === 14 ? 12 : 0));
    // guitar: palm-muted 8th chugs, an open power chord on the downbeat of each bar
    if (!intro) { if (i === 0) this.chord(t, root + 12, S16 * 3.5, false); else if (i % 2 === 0 && i !== 2) this.chord(t, root + 12, S16 * 0.9, true); }
    if (bar >= 8) for (const [st, n, len] of LEAD) if (st === s % 64) this.lead(t, n, len * S16);
  }

  env(g, t, a, peak, dur) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.001, t + dur); }
  kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    this.env(g, t, 0.002, 0.9, 0.3); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.32);
  }
  snare(t, v = 1) {
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7;
    this.env(g, t, 0.001, 0.45 * v, 0.18); n.connect(f).connect(g).connect(this.out); n.start(t); n.stop(t + 0.2);
    const o = c.createOscillator(), go = c.createGain(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    this.env(go, t, 0.001, 0.3 * v, 0.1); o.connect(go).connect(this.out); o.start(t); o.stop(t + 0.12);
  }
  hat(t, v, dur) {
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 7500;
    this.env(g, t, 0.001, v, dur); n.connect(f).connect(g).connect(this.out); n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.02);
  }
  crash(t) {
    const c = this.ctx, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 4500;
    this.env(g, t, 0.002, 0.14, 1.6); n.connect(f).connect(g).connect(this.out); n.start(t); n.stop(t + 1.7);
  }
  bass(t, note) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = midi(note); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + 0.15);
    this.env(g, t, 0.004, 0.32, S16 * 1.8); o.connect(f).connect(g).connect(this.out); o.start(t); o.stop(t + S16 * 2);
  }
  chord(t, root, dur, muted) {
    const c = this.ctx, g = c.createGain();
    this.env(g, t, 0.003, muted ? 0.5 : 0.8, dur); g.connect(this.gtr);
    for (const [n, det] of [[root, -6], [root, 6], [root + 7, 0], [root + 12, 3]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = det;
      if (muted) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; o.connect(f).connect(g); } else o.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  lead(t, note, dur) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), vib = c.createOscillator(), vg = c.createGain();
    o.type = 'square'; o2.type = 'sawtooth'; o.frequency.value = o2.frequency.value = midi(note); o2.detune.value = 8;
    vib.frequency.value = 5.5; vg.gain.value = 4; vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune);
    f.type = 'lowpass'; f.frequency.value = 2400;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.02); g.gain.setValueAtTime(0.06, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); o2.connect(f); f.connect(g).connect(this.gtr);   // through the amp: a distorted lead
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + dur + 0.02); }
  }
}
