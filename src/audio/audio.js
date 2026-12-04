// Sound, all synthesised (no files), in four layers:
//
//   rolling   the four marbles loudest at the camera each roll in their
//             own voice: a patter of tiny contacts ringing the track under
//             them (audio/sfx.js ROLL_MODES - a hollow plastic channel
//             drums, glass rings brighter, metal longest, wood dull),
//             quicker and brighter the faster they go; the rest of the pack
//             a softer rumble; a dry scrape when one slides (layers())
//   air       only a marble flying fast through the air whooshes, softly
//   contact   every knock heard for what it is: marble on marble (both
//             ring, in their own materials), marble on track (impacts())
//   special   anything can claim a knock and sound it its own way: pieces
//             with impactSound(), and rules registered with
//             registerImpact() (bumpers boing, pegs play notes, the slime
//             blorps, wrecking balls bong...)
//
// Knock voices are built once (audio/sfx.js), panned and faded by where
// they are from the camera. Plus the countdown, the crowd, the fanfare and
// the announcer (the browser's own speech voice).

// special impacts: [{ name, test(hit, info), play(sound, hit, c, info) }],
// tried in order before the plain knock. c: {L (loudness), pan, mA (the
// marble's voice), sizeRate, jit}
export const IMPACT_RULES = [];
export function registerImpact(rule) {
  IMPACT_RULES.push(rule);
}

import { buildVoices, MATERIAL_VOICE, rollPatter, ROLL_MODES } from './sfx.js';

export class Sound {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.master = null;
    this.rollSlots = null;
    this.noiseBuf = null;
    this.voices = null;
    this.lastByBall = new Map();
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
      // every knock's voice, and the rolling voices
      this.voices = buildVoices(this.ctx);
      this._rollEngine();
      // sliding instead of rolling: a dry scrape
      this.scrape = this._bed(2600, 0.9, 'bandpass');
      // air rushing past a marble flying fast
      this.windBed = this._bed(520, 0.6, 'bandpass');
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // a looping noise through a resonant filter, silent until marbles roll on
  // that kind of surface near the camera
  _bed(freq, q, type) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start();
    return { f, g, base: freq };
  }

  // one voice: gain, pitch (playback rate), pan -1..1
  play(name, gain = 1, rate = 1, pan = 0, variant = -1) {
    if (!this.ctx || !this.on || !this.voices) return;
    const list = this.voices[name];
    if (!list || gain < 0.004) return;
    const buf = list[variant >= 0 ? variant % list.length : (Math.random() * list.length) | 0];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.2, gain);
    src.connect(g);
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      g.connect(p);
      p.connect(this.master);
    } else g.connect(this.master);
    src.start();
  }

  // This frame's knocks. hits: [{a, b, piece, speed, kind}] from the
  // physics; ear: {pos, right} the camera; info: {mat(ball) -> material,
  // surface(piece, kind) -> 'plastic'|'glass'|'metal'}. The loudest few play.
  impacts(hits, ear, info) {
    if (!this.ctx || !this.on || !this.voices || !hits.length) return;
    const now = this.ctx.currentTime;
    const cand = [];
    for (const e of hits) {
      const a = e.a;
      const dx = a.px - ear.pos.x, dy = a.py - ear.pos.y, dz = a.pz - ear.pos.z;
      const d = Math.hypot(dx, dy, dz);
      const near = 1 / (1 + (d / 9) * (d / 9));
      if (near < 0.03) continue;
      const mA = MATERIAL_VOICE[info.mat(a)] || MATERIAL_VOICE.glass;
      // (small touches - marbles nudging along in a pack - barely heard)
      if (e.speed < 0.9) continue;
      const loud = near * Math.min(1.2, Math.pow(e.speed / 7, 1.5)) * (0.6 + 0.4 * mA.weight);
      if (loud < 0.02) continue;
      const pan = d > 0.01 ? ((dx * ear.right.x + dy * ear.right.y + dz * ear.right.z) / d) * 0.8 : 0;
      cand.push({ e, loud, pan, mA });
    }
    cand.sort((x, y) => y.loud - x.loud);
    let played = 0;
    for (const c of cand) {
      if (played >= 6) break;
      const e = c.e;
      const a = e.a;
      // the same marble knocking again within 40 ms is the same knock
      const last = this.lastByBall.get(a.id) || 0;
      if (now - last < 0.04) continue;
      this.lastByBall.set(a.id, now);
      played++;
      const L = Math.min(1, c.loud) * 0.55;
      const jit = 0.94 + Math.random() * 0.12;
      // bigger marbles ring lower
      const sizeRate = Math.pow(0.5 / a.r, 0.35) * jit;
      c.L = L;
      c.jit = jit;
      c.sizeRate = sizeRate;
      // special: the piece's own sound, then the registered rules
      const p0 = e.piece;
      if (p0 && p0.impactSound && p0.impactSound(this, e, c, info) !== false) continue;
      let claimed = false;
      for (const rule of IMPACT_RULES) {
        if (rule.test(e, info)) {
          if (e.b) this.lastByBall.set(e.b.id, now);
          rule.play(this, e, c, info);
          claimed = true;
          break;
        }
      }
      if (claimed) continue;
      if (e.b) {
        // marble on marble: both ring, a soft one damps a hard one
        const mB = MATERIAL_VOICE[info.mat(e.b)] || MATERIAL_VOICE.glass;
        this.lastByBall.set(e.b.id, now);
        this.play(c.mA.voice, L * Math.min(1, mB.hard), sizeRate, c.pan);
        this.play(mB.voice, L * 0.8 * Math.min(1, c.mA.hard), Math.pow(0.5 / e.b.r, 0.35) * jit, c.pan);
        continue;
      }
      // a plain knock on the track, in the surface's voice, and the marble
      // ringing back
      const p = e.piece;
      const ringBack = L * 0.45 * Math.min(1, c.mA.hard);
      const surf = p ? info.surface(p, e.kind) : 'plastic';
      const voice = surf === 'glass' ? 'glassTrack' : surf === 'metal' ? 'metal' : surf === 'wood' && this.voices.wood ? 'wood' : 'plastic';
      this.play(voice, L * (0.55 + 0.45 * c.mA.weight), jit * (surf === 'plastic' || surf === 'wood' ? Math.pow(0.5 / a.r, 0.25) : 1), c.pan);
      this.play(c.mA.voice, ringBack, sizeRate, c.pan);
    }
  }

  // ash puffed aside (the volcano's soot): a soft breathy puff
  puff(gain = 1, pan = 0) {
    if (!this.ctx || !this.on || gain < 0.01) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastPuff || 0) < 0.06) return;
    this.lastPuff = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.7;
    f.frequency.setValueAtTime(900 + Math.random() * 500, now);
    f.frequency.exponentialRampToValueAtTime(380, now + 0.25);
    const g = this.ctx.createGain();
    this._env(g, 0.09 * Math.min(1, gain), 0.01, 0.22, now);
    src.connect(f);
    f.connect(g);
    if (this.ctx.createStereoPanner) {
      const pn = this.ctx.createStereoPanner();
      pn.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      g.connect(pn);
      pn.connect(this.master);
    } else g.connect(this.master);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.35);
  }

  // The rolling voices: one for each of the four marbles loudest at the
  // camera, and a softer, duller one for the rest of the pack. Each: the
  // contacts' patter (one shared loop), filtered by speed (quicker, the
  // brighter), ringing a bank of resonances tuned to the surface it's on.
  _rollEngine() {
    const ctx = this.ctx;
    const data = rollPatter(ctx.sampleRate);
    this.patterBuf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    this.patterBuf.copyToChannel(data, 0);
    this.rollSlots = [];
    for (let i = 0; i < 5; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.patterBuf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      lp.Q.value = 0.6;
      src.connect(lp);
      const sum = ctx.createGain();
      const modes = [];
      for (let k = 0; k < 5; k++) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        const mg = ctx.createGain();
        mg.gain.value = 0;
        lp.connect(bp);
        bp.connect(mg);
        mg.connect(sum);
        modes.push({ bp, mg });
      }
      // (a little of the contact itself, unrung)
      const direct = ctx.createGain();
      direct.gain.value = 0.12;
      lp.connect(direct);
      direct.connect(sum);
      const g = ctx.createGain();
      g.gain.value = 0;
      sum.connect(g);
      // a marble's never quite round: its rumble swells once a turn
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 3;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 0;
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      lfo.start();
      let out = g;
      if (i === 4) {
        const far = ctx.createBiquadFilter();
        far.type = 'lowpass';
        far.frequency.value = 700;
        g.connect(far);
        out = far;
      }
      let pan = null;
      if (ctx.createStereoPanner) {
        pan = ctx.createStereoPanner();
        out.connect(pan);
        pan.connect(this.master);
      } else out.connect(this.master);
      src.start(0, Math.random() * 2.5);
      this.rollSlots.push({ src, lp, modes, g, pan, lfo, lfoG, id: null, surface: null });
    }
  }

  _rollVoice(sl, surface, gain, speed, r, bright, pan, t) {
    sl.g.gain.setTargetAtTime(this.on ? gain : 0, t, 0.05);
    // the swell once a turn (the pack's bed is many marbles: no one beat)
    sl.lfo.frequency.setTargetAtTime(Math.max(0.5, speed / (6.2832 * (r || 0.5))), t, 0.1);
    sl.lfoG.gain.setTargetAtTime(this.on && sl !== this.rollSlots[4] ? gain * 0.3 : 0, t, 0.05);
    const sf = ROLL_MODES[surface] ? surface : 'plastic';
    if (sl.surface !== sf) {
      // the resonances of the surface it's on now
      sl.surface = sf;
      const M = ROLL_MODES[sf];
      sl.modes.forEach((m, k) => {
        const md = M[k];
        if (md) {
          m.bp.frequency.setTargetAtTime(md[0], t, 0.02);
          m.bp.Q.setTargetAtTime(md[1], t, 0.02);
        }
        // (a narrow band passes little of a broad patter: made up by its Q)
        m.mg.gain.setTargetAtTime(md ? md[2] * Math.sqrt(md[1]) * 1.6 : 0, t, 0.03);
      });
    }
    // faster: the patter quicker and brighter; a bigger marble's contact
    // is softer and duller
    const size = Math.pow(0.5 / (r || 0.5), 0.5);
    sl.lp.frequency.setTargetAtTime(Math.min(7000, (220 + speed * 230) * size * (0.85 + 0.15 * (bright ?? 1))), t, 0.06);
    sl.src.playbackRate.setTargetAtTime(Math.max(0.55, Math.min(1.5, 0.7 + speed * 0.035)), t, 0.08);
    if (sl.pan) sl.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, pan || 0)), t, 0.05);
  }

  // From the marbles near the camera: [{id, near (0..1 closeness), speed,
  // contact (touching?), surface (its family: plastic, glass, metal,
  // wood), slip (sliding speed at the contact), bright (its ring), weight,
  // r, pan}]
  layers(samples) {
    if (!this.ctx || !this.rollSlots) return;
    const t = this.ctx.currentTime;
    const cand = [];
    let wind = 0, windSp = 0, scrape = 0;
    for (const s of samples) {
      if (!s.contact) {
        // in the air: only a quick one whooshes
        if (s.speed > 7) {
          const a = s.near * Math.min(1, ((s.speed - 7) / 12) ** 2);
          wind += a;
          windSp += a * s.speed;
        }
        continue;
      }
      if (s.speed < 0.35) continue;
      cand.push({ s, loud: s.near * Math.min(1.25, (s.speed / 10) ** 0.85) * (0.75 + 0.25 * (s.weight ?? 1)) });
      scrape += s.near * Math.min(1, (s.slip || 0) / 5);
    }
    cand.sort((a, b) => b.loud - a.loud);
    const top = cand.slice(0, 4);
    // a marble keeps its voice while it's among the loudest
    const slots = this.rollSlots.slice(0, 4);
    const ids = new Set(top.map((c) => c.s.id));
    for (const sl of slots) if (sl.id !== null && !ids.has(sl.id)) sl.id = null;
    for (const c of top) {
      let sl = slots.find((x) => x.id === c.s.id);
      if (!sl) {
        sl = slots.find((x) => x.id === null);
        if (!sl) continue;
        sl.id = c.s.id;
      }
      c.slot = sl;
    }
    for (const sl of slots) {
      const c = top.find((x) => x.slot === sl);
      if (!c) {
        sl.g.gain.setTargetAtTime(0, t, 0.06);
        continue;
      }
      this._rollVoice(sl, c.s.surface, Math.min(2.2, c.loud * 1.8), c.s.speed, c.s.r, c.s.bright, c.s.pan, t);
    }
    // the rest of the pack, together
    let rl = 0, rs = 0;
    for (const c of cand.slice(4)) {
      rl += c.loud;
      rs += c.loud * c.s.speed;
    }
    this._rollVoice(this.rollSlots[4], 'plastic', Math.min(1.1, rl * 0.6), rl > 0 ? rs / rl : 0, 0.5, 1, 0, t);
    this.scrape.g.gain.setTargetAtTime(this.on ? Math.min(0.07, scrape * 0.05) : 0, t, 0.05);
    const wsp = wind > 0 ? windSp / wind : 0;
    this.windBed.g.gain.setTargetAtTime(this.on ? Math.min(0.06, wind * 0.05) : 0, t, 0.08);
    this.windBed.f.frequency.setTargetAtTime(420 + Math.min(1, wsp / 22) * 900, t, 0.12);
  }

  // (older name)
  rolling(samples) {
    this.layers(samples);
  }

  setOn(on) {
    this.on = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  silenceRoll() {
    if (!this.ctx) return;
    if (this.rollSlots) for (const sl of this.rollSlots) sl.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    if (this.scrape) this.scrape.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    if (this.windBed) this.windBed.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  _env(node, peak, a, d, t0) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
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

  // ---- the track build (render/trackBuild.js): a soft blip for each
  // candidate piece, higher as the build runs on; a glassy lock when the
  // real piece settles; a shimmer rising as it all turns solid; a crackle
  // when a design breaks up
  holoBlip(f = 0) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastBlip || 0) < 0.03) return;
    this.lastBlip = now;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    const base = 600 + f * 900 + Math.random() * 60;
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.05);
    const g = this.ctx.createGain();
    this._env(g, 0.05, 0.003, 0.06, now);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.1);
  }

  holoLock(f = 0) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const root = 392 * Math.pow(2, Math.round(f * 12) / 12);
    for (const [d, mul] of [[0, 1], [0.045, 1.5]]) {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = root * mul;
      const g = this.ctx.createGain();
      this._env(g, 0.08, 0.004, 0.2, now + d);
      o.connect(g);
      g.connect(this.master);
      o.start(now + d);
      o.stop(now + d + 0.3);
    }
  }

  materialize(dur = 2) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(300, now);
    f.frequency.exponentialRampToValueAtTime(4200, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.1, now + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.5);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.6);
    // a chord swelling under it, landing as the last piece turns solid
    for (const m of [1, 1.26, 1.5, 2]) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 220 * m;
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.0001, now);
      og.gain.exponentialRampToValueAtTime(0.028, now + dur);
      og.gain.exponentialRampToValueAtTime(0.0001, now + dur + 1.2);
      o.connect(og);
      og.connect(this.master);
      o.start(now);
      o.stop(now + dur + 1.3);
    }
  }

  holoGlitch() {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 7; i++) {
      const t = now + i * 0.06 + Math.random() * 0.03;
      const o = this.ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 120 + Math.random() * 900;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const g = this.ctx.createGain();
      this._env(g, 0.05, 0.002, 0.04, t);
      o.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.08);
    }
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

// ---- the built-in special impacts --------------------------------------
// splashing into slime: a deep blorp, bigger marbles lower
registerImpact({
  name: 'slime splash',
  test: (e) => e.kind === 12,
  play: (snd, e, c) => snd.play('blorp', c.L * 1.3, c.sizeRate * 0.8, c.pan),
});
// knocking together inside the slime: a soft, smothered thud
registerImpact({
  name: 'in the goo',
  test: (e, info) => !!(e.b && info.goo && (info.goo(e.a) || info.goo(e.b))),
  play: (snd, e, c) => snd.play('whap', c.L * 0.45, c.jit * 1.5, c.pan),
});
// a plinko peg: a xylophone note by where across the board
registerImpact({
  name: 'plinko peg',
  test: (e) => !e.b && e.kind === 9 && e.piece && e.piece.L,
  play: (snd, e, c) => {
    const p = e.piece, a = e.a;
    const l = (a.px - p.O[0]) * p.L[0] + (a.py - p.O[1]) * p.L[1] + (a.pz - p.O[2]) * p.L[2];
    const note = Math.max(0, Math.min(7, Math.floor((l / p.W + 0.5) * 8)));
    snd.play('peg', c.L * 0.9, 1, c.pan, note);
    snd.play(c.mA.voice, c.L * 0.27 * Math.min(1, c.mA.hard), c.sizeRate, c.pan);
  },
});
// bumpers boing
registerImpact({
  name: 'bumper',
  test: (e) => !e.b && e.kind === 7,
  play: (snd, e, c) => {
    snd.play('boing', c.L * 1.1, c.jit, c.pan);
    snd.play(c.mA.voice, c.L * 0.45 * Math.min(1, c.mA.hard), c.sizeRate, c.pan);
  },
});
// wrecking balls bong, hammers whap
registerImpact({
  name: 'swinging',
  test: (e) => !e.b && e.kind === 8,
  play: (snd, e, c) => {
    if (e.piece && e.piece.type === 'pendulum') snd.play('bong', c.L * 1.3, c.jit, c.pan);
    else snd.play('whap', c.L, c.jit, c.pan);
    snd.play(c.mA.voice, c.L * 0.45 * Math.min(1, c.mA.hard), c.sizeRate, c.pan);
  },
});
// gates and doors clunk
registerImpact({
  name: 'gate',
  test: (e) => !e.b && e.kind === 6,
  play: (snd, e, c) => {
    snd.play('clunk', c.L * 0.9, c.jit, c.pan);
    snd.play(c.mA.voice, c.L * 0.45 * Math.min(1, c.mA.hard), c.sizeRate, c.pan);
  },
});
