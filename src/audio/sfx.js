// The sound palette, synthesised once when sound starts: every marble
// material, every track surface and every obstacle has its own voice, made
// from decaying resonant modes (what a struck object rings at) plus a
// short noise transient (the contact itself). A few variants of each, so
// repeated hits never sound machine-made.
//
//   marble voices  glass clink, crystal ring, steel clank, rubber thup,
//                  wood tok, stone clack, shell pock, brick clatter; the
//                  oddballs' chime, squish, prickle, puff, twang, rattle
//                  and the hamster's eep
//   surfaces       plastic thunk, glass tink, metal clang
//   obstacles      bumper boing, peg ticks tuned to a pentatonic scale,
//                  windmill whap, wrecking-ball bong, door clunk, drain
//                  gulp, lift click, boost zoop, slime blorp, drone buzz

const TAU = Math.PI * 2;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// sum of decaying sines: [{f, d, g}] (frequency Hz, decay s, gain)
function modes(sr, dur, list, r, opts = {}) {
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  const jitter = opts.jitter ?? 0.03;
  for (const m of list) {
    const f = m.f * (1 + (r() - 0.5) * 2 * jitter);
    const ph = r() * TAU;
    const g = m.g * (0.85 + r() * 0.3);
    const k = 1 / (m.d * sr);
    const w = (TAU * f) / sr;
    for (let i = 0; i < n; i++) out[i] += g * Math.sin(w * i + ph) * Math.exp(-i * k);
  }
  // 1 ms attack (no click from the sine start)
  const a = Math.floor(sr * 0.001);
  for (let i = 0; i < a && i < n; i++) out[i] *= i / a;
  return out;
}

// filtered noise burst: one-pole low-pass and high-pass, exponential decay
function burst(sr, dur, decay, lp, hp, r, gain = 1) {
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  const al = Math.exp((-TAU * lp) / sr);
  const ah = Math.exp((-TAU * hp) / sr);
  let l = 0, hpPrev = 0, hpOut = 0;
  for (let i = 0; i < n; i++) {
    const x = r() * 2 - 1;
    l = (1 - al) * x + al * l;
    hpOut = ah * (hpOut + l - hpPrev);
    hpPrev = l;
    out[i] = hpOut * gain * Math.exp(-i / (decay * sr));
  }
  return out;
}

// a sine sweeping f0 -> f1 (exponentially) with a decay; harm adds a
// little brightness (2nd and 3rd harmonics)
function chirp(sr, dur, f0, f1, decay, r, harm = 0, wob = 0, wobF = 18) {
  const n = Math.floor(sr * dur);
  const out = new Float32Array(n);
  let ph = r() * TAU;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = t / dur;
    const f = f0 * Math.pow(f1 / f0, u) * (1 + wob * Math.sin(TAU * wobF * t));
    ph += (TAU * f) / sr;
    const s = Math.sin(ph) + harm * 0.5 * Math.sin(2 * ph) + harm * 0.25 * Math.sin(3 * ph);
    out[i] = s * Math.exp(-t / decay) * Math.min(1, i / (sr * 0.002));
  }
  return out;
}

function mix(...parts) {
  const n = Math.max(...parts.map((p) => (p ? p[0].length + (p[2] || 0) : 0)));
  const out = new Float32Array(n);
  for (const p of parts) {
    if (!p) continue;
    const [a, g = 1, off = 0] = p;
    for (let i = 0; i < a.length; i++) out[i + off] += a[i] * g;
  }
  return out;
}

function norm(a, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}

// each voice: (sr, r) -> Float32Array
const VOICES = {
  // ---- marbles, by material
  // (marbles click and clack - a knock dies in a few hundredths of a
  // second; rung longer, a pack of them sounded like wind chimes)
  glass: (sr, r) => mix([modes(sr, 0.14, [{ f: 3150, d: 0.028, g: 1 }, { f: 5300, d: 0.018, g: 0.6 }, { f: 8100, d: 0.011, g: 0.35 }], r, { jitter: 0.06 })], [burst(sr, 0.012, 0.0035, 9000, 1800, r), 1.0]),
  crystal: (sr, r) => mix([modes(sr, 0.16, [{ f: 4200, d: 0.04, g: 1 }, { f: 6900, d: 0.026, g: 0.5 }, { f: 10100, d: 0.015, g: 0.3 }], r, { jitter: 0.05 })], [burst(sr, 0.012, 0.003, 11000, 2600, r), 0.85]),
  steel: (sr, r) => mix([modes(sr, 0.3, [{ f: 1720, d: 0.085, g: 1 }, { f: 4050, d: 0.055, g: 0.55 }, { f: 6980, d: 0.032, g: 0.35 }, { f: 9800, d: 0.018, g: 0.2 }], r, { jitter: 0.03 })], [burst(sr, 0.014, 0.0035, 10000, 1500, r), 1.0]),
  rubber: (sr, r) => mix([modes(sr, 0.12, [{ f: 180, d: 0.05, g: 1 }, { f: 340, d: 0.03, g: 0.4 }], r, { jitter: 0.08 })], [burst(sr, 0.04, 0.012, 800, 60, r), 0.9]),
  wood: (sr, r) => mix([modes(sr, 0.2, [{ f: 620, d: 0.07, g: 1 }, { f: 1530, d: 0.04, g: 0.45 }, { f: 2650, d: 0.025, g: 0.2 }], r, { jitter: 0.06 })], [burst(sr, 0.015, 0.004, 4000, 800, r), 0.6]),
  stone: (sr, r) => mix([modes(sr, 0.2, [{ f: 1250, d: 0.06, g: 1 }, { f: 2900, d: 0.04, g: 0.5 }, { f: 4800, d: 0.02, g: 0.3 }], r, { jitter: 0.05 })], [burst(sr, 0.02, 0.006, 7000, 1500, r), 0.9]),
  shell: (sr, r) => mix([modes(sr, 0.15, [{ f: 1350, d: 0.05, g: 1 }, { f: 2600, d: 0.03, g: 0.4 }], r, { jitter: 0.06 })], [burst(sr, 0.02, 0.006, 3000, 600, r), 0.7]),
  brick: (sr, r) => {
    // plastic bricks rattle: a few little clicks, not one
    const one = () => mix([modes(sr, 0.05, [{ f: 2600, d: 0.02, g: 1 }, { f: 4100, d: 0.015, g: 0.6 }], r, { jitter: 0.1 })], [burst(sr, 0.008, 0.002, 9000, 2500, r), 0.7]);
    return mix([one(), 1, 0], [one(), 0.7, Math.floor(sr * (0.007 + r() * 0.004))], [one(), 0.45, Math.floor(sr * (0.015 + r() * 0.006))]);
  },
  // ---- track surfaces
  plastic: (sr, r) => mix([modes(sr, 0.16, [{ f: 210, d: 0.06, g: 1 }, { f: 520, d: 0.04, g: 0.5 }, { f: 1300, d: 0.02, g: 0.25 }], r, { jitter: 0.08 })], [burst(sr, 0.025, 0.007, 2000, 120, r), 0.8]),
  glassTrack: (sr, r) => mix([modes(sr, 0.16, [{ f: 1900, d: 0.045, g: 0.7 }, { f: 3700, d: 0.03, g: 0.45 }, { f: 6100, d: 0.016, g: 0.2 }], r, { jitter: 0.05 })], [burst(sr, 0.012, 0.003, 9000, 2200, r), 0.8]),
  metal: (sr, r) => mix([modes(sr, 0.36, [{ f: 880, d: 0.14, g: 0.8 }, { f: 2380, d: 0.08, g: 0.5 }, { f: 5200, d: 0.04, g: 0.3 }], r, { jitter: 0.03 })], [burst(sr, 0.014, 0.0035, 9000, 1500, r), 0.85]),
  // ---- obstacles
  boing: (sr, r) => mix([chirp(sr, 0.35, 560, 250, 0.16, r, 0.3, 0.05, 22)], [modes(sr, 0.3, [{ f: 610, d: 0.12, g: 0.4 }, { f: 905, d: 0.08, g: 0.25 }], r)], [burst(sr, 0.02, 0.005, 3000, 300, r), 0.6]),
  whap: (sr, r) => mix([modes(sr, 0.15, [{ f: 110, d: 0.07, g: 1 }, { f: 260, d: 0.04, g: 0.4 }], r, { jitter: 0.1 })], [burst(sr, 0.09, 0.035, 1400, 300, r), 0.9]),
  bong: (sr, r) => mix([modes(sr, 1.6, [{ f: 92, d: 1.1, g: 1 }, { f: 241, d: 0.75, g: 0.6 }, { f: 433, d: 0.5, g: 0.4 }, { f: 690, d: 0.3, g: 0.25 }, { f: 1180, d: 0.15, g: 0.15 }], r, { jitter: 0.02 })], [burst(sr, 0.03, 0.008, 3000, 200, r), 0.8]),
  clunk: (sr, r) => mix([modes(sr, 0.25, [{ f: 140, d: 0.12, g: 1 }, { f: 420, d: 0.06, g: 0.5 }, { f: 980, d: 0.03, g: 0.2 }], r, { jitter: 0.05 })], [burst(sr, 0.05, 0.015, 1500, 100, r), 1]),
  gulp: (sr, r) => mix([chirp(sr, 0.16, 900, 300, 0.07, r)], [chirp(sr, 0.09, 420, 1250, 0.04, r), 0.7, Math.floor(sr * 0.07)]),
  click: (sr, r) => mix([burst(sr, 0.008, 0.002, 12000, 3000, r)], [modes(sr, 0.04, [{ f: 3500, d: 0.015, g: 0.5 }], r)]),
  zoop: (sr, r) => chirp(sr, 0.32, 300, 1800, 0.22, r, 0.8),
  blorp: (sr, r) => mix([chirp(sr, 0.22, 120, 420, 0.12, r, 0.2, 0.08, 9)], [burst(sr, 0.1, 0.05, 600, 60, r), 0.4]),
  // ---- balls, each its own knock
  thump: (sr, r) => mix([modes(sr, 0.22, [{ f: 150, d: 0.07, g: 1 }, { f: 310, d: 0.05, g: 0.5 }, { f: 620, d: 0.025, g: 0.2 }], r, { jitter: 0.06 })], [burst(sr, 0.04, 0.012, 1600, 80, r), 0.8]),
  pong: (sr, r) => mix([modes(sr, 0.5, [{ f: 228, d: 0.2, g: 1 }, { f: 455, d: 0.14, g: 0.55 }, { f: 690, d: 0.09, g: 0.3 }, { f: 1180, d: 0.05, g: 0.15 }], r, { jitter: 0.02 })], [burst(sr, 0.02, 0.006, 2500, 120, r), 0.7]),
  pock: (sr, r) => mix([modes(sr, 0.12, [{ f: 820, d: 0.03, g: 1 }, { f: 1650, d: 0.015, g: 0.35 }], r, { jitter: 0.05 })], [burst(sr, 0.05, 0.012, 3000, 300, r), 0.9]),
  thock: (sr, r) => mix([modes(sr, 0.15, [{ f: 760, d: 0.04, g: 1 }, { f: 1490, d: 0.025, g: 0.5 }, { f: 2600, d: 0.012, g: 0.25 }], r, { jitter: 0.04 })], [burst(sr, 0.02, 0.006, 6000, 600, r), 0.8]),
  clack: (sr, r) => mix([modes(sr, 0.14, [{ f: 3300, d: 0.04, g: 1 }, { f: 5200, d: 0.025, g: 0.6 }, { f: 7900, d: 0.012, g: 0.3 }], r, { jitter: 0.02 })], [burst(sr, 0.008, 0.0018, 12000, 3000, r), 0.9]),
  tick: (sr, r) => mix([modes(sr, 0.1, [{ f: 2600, d: 0.03, g: 1 }, { f: 4300, d: 0.018, g: 0.45 }], r, { jitter: 0.03 })], [burst(sr, 0.01, 0.0025, 10000, 2500, r), 0.7]),
  thup: (sr, r) => mix([modes(sr, 0.18, [{ f: 190, d: 0.06, g: 1 }, { f: 420, d: 0.04, g: 0.45 }, { f: 880, d: 0.02, g: 0.2 }], r, { jitter: 0.06 })], [burst(sr, 0.035, 0.01, 2400, 150, r), 0.8]),
  bonk: (sr, r) => mix([modes(sr, 0.5, [{ f: 96, d: 0.18, g: 1 }, { f: 205, d: 0.1, g: 0.5 }, { f: 380, d: 0.06, g: 0.3 }, { f: 1100, d: 0.02, g: 0.15 }], r, { jitter: 0.03 })], [burst(sr, 0.04, 0.01, 2500, 60, r), 1]),
  bop: (sr, r) => mix([chirp(sr, 0.18, 130, 95, 0.08, r, 0.4)], [burst(sr, 0.08, 0.03, 900, 80, r), 0.6]),
  // ---- the oddballs
  // mirror tiles: a bright little shimmer of glassy metal
  chime: (sr, r) => mix([modes(sr, 0.2, [{ f: 2930, d: 0.06, g: 1 }, { f: 4410, d: 0.045, g: 0.6 }, { f: 6870, d: 0.03, g: 0.4 }, { f: 9920, d: 0.018, g: 0.25 }], r, { jitter: 0.05 })], [burst(sr, 0.01, 0.003, 11000, 3000, r), 0.7]),
  // jelly: a wet squish that drops in pitch
  squish: (sr, r) => mix([chirp(sr, 0.24, 300, 120, 0.1, r, 0.35, 0.1, 13)], [burst(sr, 0.09, 0.035, 1100, 90, r), 0.55]),
  // spikes: a dry patter of little ticks
  prickle: (sr, r) => {
    const one = () => mix([modes(sr, 0.03, [{ f: 3700, d: 0.008, g: 1 }, { f: 6100, d: 0.006, g: 0.5 }], r, { jitter: 0.15 })], [burst(sr, 0.006, 0.0015, 12000, 4000, r), 0.8]);
    return mix([one(), 1, 0], [one(), 0.75, Math.floor(sr * (0.006 + r() * 0.004))], [one(), 0.6, Math.floor(sr * (0.013 + r() * 0.005))], [one(), 0.4, Math.floor(sr * (0.021 + r() * 0.006))]);
  },
  // fluff: a soft puff
  puff: (sr, r) => mix([burst(sr, 0.09, 0.03, 1300, 120, r)], [modes(sr, 0.1, [{ f: 240, d: 0.03, g: 0.5 }], r, { jitter: 0.1 }), 0.5]),
  // rubber bands: a low twang
  twang: (sr, r) => mix([chirp(sr, 0.3, 190, 120, 0.13, r, 0.6, 0.06, 26)], [burst(sr, 0.03, 0.01, 1200, 80, r), 0.7]),
  // resin dice: a quick clatter
  rattle: (sr, r) => {
    const one = () => mix([modes(sr, 0.05, [{ f: 1850, d: 0.018, g: 1 }, { f: 3300, d: 0.01, g: 0.5 }], r, { jitter: 0.08 })], [burst(sr, 0.008, 0.002, 9000, 1800, r), 0.6]);
    return mix([one(), 1, 0], [one(), 0.6, Math.floor(sr * (0.012 + r() * 0.008))]);
  },
  // the hamster ball: a plastic tock and a tiny squeak from inside
  eep: (sr, r) => mix([modes(sr, 0.12, [{ f: 1150, d: 0.035, g: 1 }, { f: 2300, d: 0.02, g: 0.4 }], r, { jitter: 0.06 })], [burst(sr, 0.015, 0.004, 4000, 500, r), 0.6], [chirp(sr, 0.09, 1700, 2500, 0.05, r, 0.2), 0.35, Math.floor(sr * 0.03)]),
  // the rescue drone's rotors: a buzzy hum that swells and fades
  buzz: (sr, r) => {
    const a = chirp(sr, 0.75, 150, 185, 0.5, r, 1.0, 0.18, 46);
    const b = chirp(sr, 0.75, 302, 360, 0.4, r, 0.6, 0.12, 51);
    const out = mix([a], [b, 0.5], [burst(sr, 0.75, 0.5, 2500, 400, r), 0.25]);
    const n = out.length;
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / (sr * 0.12));
    return out;
  },
  // the knockout glove landing one: a deep thud and a leather slap
  punch: (sr, r) => mix([modes(sr, 0.28, [{ f: 72, d: 0.11, g: 1 }, { f: 150, d: 0.06, g: 0.6 }, { f: 330, d: 0.03, g: 0.3 }], r, { jitter: 0.06 })], [burst(sr, 0.09, 0.028, 2400, 220, r), 1.3]),
  // the cannon: a low rolling boom with a sharp crack on top
  boom: (sr, r) => mix([burst(sr, 1.1, 0.32, 260, 18, r), 1.4], [chirp(sr, 0.55, 105, 34, 0.26, r, 0.3), 1.1], [burst(sr, 0.05, 0.012, 6000, 700, r), 0.7]),
};

// ---- rolling. Not a hiss: a marble rolling on a track is a patter of tiny
// contacts (the surfaces' roughness, several hundred a second, uneven)
// ringing the track's own resonances - which stay put whatever the speed: a
// hollow plastic channel drums low, a glass one rings brighter, metal rings
// longest, wood is warm and dull. Faster, the patter gets quicker and
// brighter (audio.js filters it by speed before the resonances), so it
// sounds like rolling, not an engine revving. Here: the patter (one loop for
// every rolling voice) and each surface's resonances [Hz, Q, gain].
export const ROLL_MODES = {
  plastic: [[90, 4, 0.7], [150, 6, 1], [255, 7, 0.75], [410, 8, 0.5], [640, 9, 0.35]],
  wood: [[95, 4, 0.7], [180, 5, 1], [310, 6, 0.7], [530, 7, 0.45], [800, 7, 0.28]],
  glass: [[260, 7, 0.45], [820, 10, 0.8], [1550, 11, 0.7], [2650, 11, 0.5], [4100, 10, 0.3]],
  metal: [[230, 9, 0.4], [610, 20, 0.8], [1430, 22, 0.7], [2880, 20, 0.45], [4750, 16, 0.25]],
};
export const ROLL_SURFACES = Object.keys(ROLL_MODES);
export function rollPatter(sr, seconds = 3) {
  const n = Math.floor(sr * seconds);
  const r = rng(424242);
  const x = new Float32Array(n);
  let wob = 1, wv = 0;
  for (let t = 0; ; ) {
    t += Math.max(1, Math.floor((-Math.log(1 - r()) / 360) * sr));
    if (t >= n) break;
    // (a slow wobble in strength: the marble's uneven roll)
    wv += (r() - 0.5) * 0.2 - wv * 0.05;
    wob = Math.max(0.35, Math.min(1.7, wob + wv * 0.1));
    x[t] += (0.25 - Math.log(1 - r()) * 0.75) * wob * (r() < 0.5 ? 1 : -1);
  }
  // and a soft bed between the contacts
  for (let i = 0; i < n; i++) x[i] += (r() * 2 - 1) * 0.06;
  // a contact is mostly a soft low thump (the surfaces' roughness has most
  // of its height in long waves), with a little crackle on top
  const a = Math.exp((-TAU * 650) / sr), a2 = Math.exp((-TAU * 140) / sr);
  let l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) {
    l1 = (1 - a) * x[i] + a * l1;
    l2 = (1 - a2) * l1 + a2 * l2;
    x[i] = l1 * 6 + l2 * 10 + x[i] * 0.22;
  }
  // (a loop: the start and the end meet without a click)
  const f = Math.floor(sr * 0.01);
  for (let i = 0; i < f; i++) {
    const k = i / f;
    x[i] *= k;
    x[n - 1 - i] *= k;
  }
  return norm(x, 0.8);
}

// plinko pegs: a pentatonic xylophone (C6 upward), one voice per note
const PEG_NOTES = [1047, 1175, 1319, 1568, 1760, 2093, 2349, 2637];

// every voice there is (the material matrix test checks each knock is one)
export const VOICE_NAMES = Object.keys(VOICES);

export function buildVoices(ctx) {
  const sr = ctx.sampleRate;
  const make = (fn, k) => {
    const list = [];
    for (let v = 0; v < k; v++) {
      const data = norm(fn(sr, rng(1234 + v * 7919 + fn.length * 31)), 0.85);
      const buf = ctx.createBuffer(1, data.length, sr);
      buf.copyToChannel(data, 0);
      list.push(buf);
    }
    return list;
  };
  const out = {};
  for (const [k, fn] of Object.entries(VOICES)) out[k] = make(fn, k === 'bong' ? 2 : 3);
  out.peg = PEG_NOTES.map((f, i) => make((s, r) => mix([modes(s, 0.25, [{ f, d: 0.09, g: 1 }, { f: f * 2.76, d: 0.04, g: 0.3 }, { f: f * 5.4, d: 0.02, g: 0.12 }], r, { jitter: 0.004 })], [burst(s, 0.006, 0.0015, 12000, 3000, r), 0.3]), 1)[0]);
  return out;
}

// how a marble material sounds and behaves in a knock: voice, hardness
// (a soft partner damps a hard one's ring), weight (louder thumps)
export const MATERIAL_VOICE = {
  glass: { voice: 'glass', hard: 1, weight: 1 },
  crystal: { voice: 'crystal', hard: 1, weight: 1 },
  steel: { voice: 'steel', hard: 1.2, weight: 1.6 },
  rubber: { voice: 'rubber', hard: 0.25, weight: 0.8 },
  wood: { voice: 'wood', hard: 0.6, weight: 0.7 },
  stone: { voice: 'stone', hard: 0.9, weight: 1.3 },
  shell: { voice: 'shell', hard: 0.5, weight: 0.5 },
  brick: { voice: 'brick', hard: 0.7, weight: 0.7 },
  soccer: { voice: 'thump', hard: 0.35, weight: 0.8 },
  basketball: { voice: 'pong', hard: 0.4, weight: 0.9 },
  tennis: { voice: 'pock', hard: 0.3, weight: 0.6 },
  baseball: { voice: 'thock', hard: 0.75, weight: 1 },
  billiard: { voice: 'clack', hard: 1.25, weight: 1.4 },
  golf: { voice: 'tick', hard: 1.05, weight: 0.9 },
  volleyball: { voice: 'thup', hard: 0.35, weight: 0.7 },
  bowling: { voice: 'bonk', hard: 1.1, weight: 2 },
  beach: { voice: 'bop', hard: 0.15, weight: 0.4 },
  mirror: { voice: 'chime', hard: 1, weight: 1.2 },
  jelly: { voice: 'squish', hard: 0.15, weight: 0.7 },
  spiky: { voice: 'prickle', hard: 0.6, weight: 0.7 },
  fluff: { voice: 'puff', hard: 0.1, weight: 0.3 },
  bands: { voice: 'twang', hard: 0.25, weight: 0.7 },
  dice: { voice: 'rattle', hard: 0.9, weight: 1 },
  hamster: { voice: 'eep', hard: 0.5, weight: 0.5 },
};
