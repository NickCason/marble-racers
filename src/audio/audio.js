// Sound, all synthesised (no files): the rolling rumble of the pack, glass
// clacks, thuds, the countdown beeps and start horn, the crowd, a finish
// fanfare. Plus the announcer (the browser's own speech voice).

export class Sound {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.master = null;
    this.rollGain = null;
    this.rollFilter = null;
    this.noiseBuf = null;
    this.lastClack = 0;
    this.clacks = 0;
  }

  // must be called from a tap/click (browsers start audio muted)
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.on ? 0.8 : 0;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      // noise buffer for rumble / crowd
      const n = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < n; i++) {
        // pinkish noise
        b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
        d[i] = b * 4 + (Math.random() * 2 - 1) * 0.15;
      }
      // the rolling bed, always running, gain follows the pack
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      this.rollFilter = this.ctx.createBiquadFilter();
      this.rollFilter.type = 'bandpass';
      this.rollFilter.frequency.value = 220;
      this.rollFilter.Q.value = 0.9;
      this.rollGain = this.ctx.createGain();
      this.rollGain.gain.value = 0;
      src.connect(this.rollFilter);
      this.rollFilter.connect(this.rollGain);
      this.rollGain.connect(this.master);
      src.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setOn(on) {
    this.on = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  // level 0..1 (how much rolling is near the camera), speed for pitch
  roll(level, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(Math.min(0.5, level * 0.5), t, 0.08);
    this.rollFilter.frequency.setTargetAtTime(160 + Math.min(1, speed / 18) * 420, t, 0.1);
  }

  silenceRoll() {
    if (this.rollGain) this.rollGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  _env(node, peak, a, d, t0) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  // glass on glass
  clack(strength = 1, pan = 0) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClack < 0.02) return;
    this.lastClack = now;
    const g = this.ctx.createGain();
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const f = 2600 + Math.random() * 1800;
    for (const [mul, amp] of [[1, 1], [2.76, 0.4], [5.4, 0.15]]) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mul;
      const og = this.ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(g);
      o.start(now);
      o.stop(now + 0.25);
    }
    this._env(g, 0.18 * Math.min(1, strength), 0.002, 0.12 + Math.random() * 0.06, now);
    if (p) {
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
  }

  thud(strength = 1) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, now);
    o.frequency.exponentialRampToValueAtTime(55, now + 0.12);
    const g = this.ctx.createGain();
    this._env(g, 0.35 * Math.min(1, strength), 0.004, 0.16, now);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.25);
  }

  beep(go = false) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = go ? 988 : 660;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2400;
    const g = this.ctx.createGain();
    this._env(g, 0.22, 0.005, go ? 0.6 : 0.22, now);
    o.connect(f);
    f.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.8);
  }

  // crowd: a swell of filtered noise with a little warble
  cheer(strength = 1, dur = 2.2) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1.6;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1300;
    f.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.32 * strength, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lg = this.ctx.createGain();
    lg.gain.value = 300;
    lfo.connect(lg);
    lg.connect(f.frequency);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now, Math.random());
    lfo.start(now);
    src.stop(now + dur + 0.1);
    lfo.stop(now + dur + 0.1);
  }

  // ta-da-da-DAAA
  fanfare() {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((fq, i) => {
      const t = now + i * 0.13;
      const last = i === notes.length - 1;
      for (const det of [-4, 4]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fq;
        o.detune.value = det;
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 2600;
        const g = this.ctx.createGain();
        this._env(g, 0.11, 0.01, last ? 0.9 : 0.16, t);
        o.connect(f);
        f.connect(g);
        g.connect(this.master);
        o.start(t);
        o.stop(t + (last ? 1.1 : 0.3));
      }
    });
  }

  whoosh() {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(400, now);
    f.frequency.exponentialRampToValueAtTime(2400, now + 0.5);
    const g = this.ctx.createGain();
    this._env(g, 0.25, 0.15, 0.4, now);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now, Math.random());
    src.stop(now + 0.7);
  }

  pop() {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(520, now);
    o.frequency.exponentialRampToValueAtTime(1100, now + 0.08);
    const g = this.ctx.createGain();
    this._env(g, 0.2, 0.004, 0.12, now);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.2);
  }
}

// The announcer: short lines on big moments, never a pile-up.
export class Announcer {
  constructor() {
    this.on = true;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voice = null;
    this.busyUntil = 0;
    if (this.synth) {
      const pick = () => {
        const vs = this.synth.getVoices();
        this.voice = vs.find((v) => /en-(US|GB|AU)/i.test(v.lang) && /Samantha|Google US|Daniel|Karen|Alex|Aaron|Female|Male/i.test(v.name)) || vs.find((v) => /^en/i.test(v.lang)) || null;
      };
      pick();
      if (this.synth.onvoiceschanged !== undefined) this.synth.onvoiceschanged = pick;
    }
  }

  setOn(on) {
    this.on = on;
    if (!on && this.synth) this.synth.cancel();
  }

  // priority: 2 interrupts anything, 1 waits its turn (dropped if busy)
  say(text, priority = 1) {
    if (!this.on || !this.synth) return;
    const now = performance.now();
    if (priority < 2 && now < this.busyUntil) return;
    if (priority >= 2) this.synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (this.voice) u.voice = this.voice;
    u.rate = 1.08;
    u.pitch = 1.12;
    u.volume = 1;
    this.busyUntil = now + 600 + text.length * 70;
    this.synth.speak(u);
  }
}
