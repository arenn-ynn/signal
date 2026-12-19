// Procedural audio — everything is synthesised with the Web Audio API.
export class AudioEngine {
  constructor() {
    this.ctx = null; this.on = true; this.ready = false;
    this.nextClink = 5; this.nextStatic = 9; this.nextCreak = 14;
    this.mood = 1; this._lastType = 0;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain();
    this.master.gain.value = this.on ? 0.85 : 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(c.destination);

    this.verb = c.createConvolver();
    this.verb.buffer = this._ir(2.6, 2.4);
    this.verbOut = c.createGain(); this.verbOut.gain.value = 0.55;
    this.verb.connect(this.verbOut); this.verbOut.connect(this.master);
    this.bus = c.createGain(); this.bus.connect(this.master);
    this.send = c.createGain(); this.send.gain.value = 0.5; this.bus.connect(this.send); this.send.connect(this.verb);

    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._ambient();
    this.ready = true;
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }

  setEnabled(b) {
    this.on = b;
    if (this.master) this.master.gain.setTargetAtTime(b ? 0.85 : 0, this.ctx.currentTime, 0.08);
  }

  _ir(sec, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec);
    const buf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return buf;
  }

  _ambient() {
    const c = this.ctx, t = c.currentTime;
    this.amb = c.createGain(); this.amb.gain.value = 0; this.amb.connect(this.master);
    this.amb.gain.linearRampToValueAtTime(1, t + 6);

    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150; lp.Q.value = 3;
    this.droneFilter = lp;
    const dg = c.createGain(); dg.gain.value = 0.2; this.droneGain = dg;
    lp.connect(dg); dg.connect(this.amb);
    [[36.7, 'sawtooth', 1], [36.9, 'sawtooth', 1], [55.1, 'sine', 0.8], [73.5, 'triangle', 0.25]].forEach(([f, ty, v]) => {
      const o = c.createOscillator(); o.type = ty; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = v * 0.5; o.connect(g); g.connect(lp); o.start();
    });
    const lfo = c.createOscillator(); lfo.frequency.value = 0.06;
    const lg = c.createGain(); lg.gain.value = 45; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();

    // mechanical hum
    const hum = c.createGain(); hum.gain.value = 0.022; this.humGain = hum; hum.connect(this.amb);
    [100, 200.5, 300].forEach((f, i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = [1, .5, .2][i]; o.connect(g); g.connect(hum); o.start();
    });
    const trem = c.createOscillator(); trem.frequency.value = 7.3;
    const tg = c.createGain(); tg.gain.value = 0.008; trem.connect(tg); tg.connect(hum.gain); trem.start();

    // static bed
    const ns = c.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.6;
    this.staticGain = c.createGain(); this.staticGain.gain.value = 0.0035;
    ns.connect(bp); bp.connect(this.staticGain); this.staticGain.connect(this.amb); ns.start();
  }

  // 0 = silent, 1 = normal
  setMood(m, time = 3) {
    this.mood = m;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.amb.gain.setTargetAtTime(m, t, time / 3);
  }
  setDrone(freq) { if (this.ready) this.droneFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 1.5); }

  tick(dt) {
    if (!this.ready || !this.on) return;
    this.nextClink -= dt; this.nextStatic -= dt; this.nextCreak -= dt;
    if (this.nextClink <= 0) { this.clink(); this.nextClink = 7 + Math.random() * 16; }
    if (this.nextStatic <= 0) { this.staticBurst(); this.nextStatic = 10 + Math.random() * 22; }
    if (this.nextCreak <= 0) { this.creak(); this.nextCreak = 18 + Math.random() * 25; }
  }

  // ---------- helpers ----------
  _out(pan = 0, send = true) {
    const c = this.ctx; const g = c.createGain();
    let node = g;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
    node.connect(this.master); if (send) node.connect(this.verb);
    return g;
  }
  _osc(type, f0, f1, t, dur, vol, out) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  _noise(t, dur, vol, out, type = 'bandpass', f0 = 1000, f1 = 0, q = 1) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    s.loopStart = 0; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  _ok() { return this.ready && this.on; }

  // ---------- one-shots ----------
  clink() {
    if (!this._ok()) return;
    const c = this.ctx, t = c.currentTime, out = this._out(Math.random() * 1.6 - 0.8);
    const base = 260 + Math.random() * 520;
    [1, 2.76, 5.4, 8.9].forEach((r, i) => this._osc('sine', base * r, 0, t, 1.8 / (i + 1), 0.028 / (i + 1), out));
    this._noise(t, 0.05, 0.02, out, 'highpass', 3000);
  }
  staticBurst() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0, false);
    this._noise(t, 0.3 + Math.random() * 0.9, 0.025, out, 'bandpass', 1800 + Math.random() * 3000, 0, 0.8);
  }
  creak() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(Math.random() * 2 - 1);
    const f = 70 + Math.random() * 40;
    this._osc('sawtooth', f, f * 0.7, t, 2.4, 0.02, out);
  }
  step() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0, false);
    this._noise(t, 0.06, 0.05, out, 'lowpass', 420 + Math.random() * 200, 0, 0.7);
  }
  // the signature pulse: falling sine, glassy ping, filtered air
  pulse() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0);
    this._osc('sine', 560, 170, t, 0.9, 0.22, out);
    this._osc('triangle', 1120, 340, t, 0.55, 0.06, out);
    this._osc('sine', 1760, 0, t + 0.05, 0.4, 0.05, out);
    this._osc('sine', 2637, 0, t + 0.16, 0.5, 0.025, out);
    this._noise(t, 0.6, 0.05, out, 'bandpass', 3200, 260, 1.2);
  }
  // the answer: low, detuned, crimson
  echo(vol = 1, pan = 0) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(pan);
    this._osc('sine', 138, 69, t, 2.2, 0.2 * vol, out);
    this._osc('sine', 146.5, 73, t, 2.2, 0.15 * vol, out);
    this._osc('triangle', 415, 207, t + 0.02, 1.4, 0.05 * vol, out);
    this._noise(t, 1.4, 0.05 * vol, out, 'bandpass', 900, 120, 1.5);
  }
  tone(f, dur = 0.5, vol = 0.12, type = 'sine') {
    if (!this._ok()) return;
    const t = this.ctx.currentTime; this._osc(type, f, 0, t, dur, vol, this._out(0));
  }
  chord(freqs, dur = 1.2, vol = 0.07) { freqs.forEach(f => this.tone(f, dur, vol, 'sine')); }
  key() { if (!this._ok()) return; const t = this.ctx.currentTime; this._osc('square', 1500, 0, t, 0.04, 0.012, this._out(0, false)); }
  typeTick() {
    if (!this._ok()) return;
    const now = performance.now(); if (now - this._lastType < 45) return; this._lastType = now;
    const t = this.ctx.currentTime;
    this._osc('square', 700 + Math.random() * 500, 0, t, 0.025, 0.006, this._out(0, false));
  }
  buzz() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0, false);
    this._osc('sawtooth', 92, 70, t, 0.45, 0.09, out);
    this._osc('square', 46, 40, t, 0.45, 0.07, out);
  }
  door() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0);
    this._noise(t, 1.8, 0.11, out, 'lowpass', 260, 110, 0.8);
    this._osc('sine', 58, 34, t, 1.8, 0.16, out);
    this._osc('square', 120, 90, t + 0.1, 0.5, 0.02, out);
  }
  power() {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0);
    this._osc('sine', 55, 440, t, 1.4, 0.12, out);
    this._osc('triangle', 110, 880, t, 1.4, 0.04, out);
    [660, 990, 1320].forEach((f, i) => this._osc('sine', f, 0, t + 1.0 + i * 0.12, 0.7, 0.05, out));
  }
  plate(on) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0, false);
    this._osc('square', on ? 180 : 130, on ? 220 : 90, t, 0.12, 0.05, out);
    this._noise(t, 0.08, 0.03, out, 'lowpass', 500);
  }
  transmission(len = 2.4) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0);
    for (let i = 0, tt = 0; tt < len; i++) {
      const d = 0.04 + Math.random() * 0.09;
      this._osc('sine', Math.random() < 0.5 ? 1200 : 2200, 0, t + tt, d, 0.02, out);
      tt += d + (Math.random() < 0.2 ? 0.14 : 0.01);
    }
    this._noise(t, len, 0.02, out, 'bandpass', 2400, 0, 0.5);
  }
  swell(dur = 8) {
    if (!this._ok()) return;
    const t = this.ctx.currentTime, out = this._out(0);
    [110, 164.8, 220].forEach(f => {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.1);
    });
  }
}
