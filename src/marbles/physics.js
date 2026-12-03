// What marbles are made of, physically. A marble's look is separate
// (marbles/catalog.js); these numbers are what the race feels.

export const MATERIALS = {
  glass: { label: 'Glass', density: 1.0, e: 0.55, eBall: 0.9, mu: 0.3, crr: 0.008, k: 0.4, air: 1 },
  crystal: { label: 'Crystal', density: 1.15, e: 0.6, eBall: 0.92, mu: 0.26, crr: 0.007, k: 0.4, air: 1 },
  steel: { label: 'Steel', density: 3.1, e: 0.42, eBall: 0.85, mu: 0.22, crr: 0.006, k: 0.4, air: 1 },
  rubber: { label: 'Rubber', density: 0.45, e: 0.82, eBall: 0.82, mu: 0.75, crr: 0.02, k: 0.4, air: 1.1 },
  wood: { label: 'Wood', density: 0.32, e: 0.36, eBall: 0.62, mu: 0.45, crr: 0.013, k: 0.4, air: 1 },
  stone: { label: 'Stone', density: 1.05, e: 0.4, eBall: 0.8, mu: 0.4, crr: 0.01, k: 0.4, air: 1 },
  shell: { label: 'Bubble', density: 0.35, e: 0.5, eBall: 0.75, mu: 0.3, crr: 0.009, k: 0.667, air: 1.2 },
  brick: { label: 'Bricks', density: 0.42, e: 0.5, eBall: 0.6, mu: 0.42, crr: 0.012, k: 0.42, air: 1.05, bumpy: 1 },
  // balls, behaving like the real thing (at marble size). Hollow ones turn
  // harder (k 2/3) and catch more air; felt grips and drags; resin slides.
  soccer: { label: 'Football', density: 0.36, e: 0.78, eBall: 0.8, mu: 0.55, crr: 0.011, k: 0.6, air: 1.12 },
  basketball: { label: 'Basketball', density: 0.42, e: 0.84, eBall: 0.84, mu: 0.72, crr: 0.012, k: 0.6, air: 1.1 },
  tennis: { label: 'Tennis ball', density: 0.4, e: 0.74, eBall: 0.7, mu: 0.82, crr: 0.018, k: 0.58, air: 1.18 },
  baseball: { label: 'Baseball', density: 0.86, e: 0.5, eBall: 0.58, mu: 0.5, crr: 0.012, k: 0.4, air: 1.05 },
  billiard: { label: 'Billiard ball', density: 1.7, e: 0.55, eBall: 0.95, mu: 0.17, crr: 0.005, k: 0.4, air: 1 },
  golf: { label: 'Golf ball', density: 1.12, e: 0.78, eBall: 0.8, mu: 0.35, crr: 0.008, k: 0.4, air: 0.9 },
  volleyball: { label: 'Volleyball', density: 0.34, e: 0.8, eBall: 0.8, mu: 0.55, crr: 0.011, k: 0.6, air: 1.15 },
  bowling: { label: 'Bowling ball', density: 2.3, e: 0.28, eBall: 0.7, mu: 0.3, crr: 0.006, k: 0.4, air: 1 },
  beach: { label: 'Beach ball', density: 0.18, e: 0.72, eBall: 0.62, mu: 0.5, crr: 0.016, k: 0.62, air: 1.55 },
  // the oddballs (render/oddMarbles.js), each its own way: mirror tiles
  // slide and chatter on their facets; jelly bounces high but rolls slowly
  // (it gives); spikes grip and clatter; fluff is light and catches the
  // air; bands are the bounciest of all; a die tumbles face to face; a
  // hamster ball is a light shell whose hamster runs on when it's slow
  // (only: the material belongs to that kind of odd marble alone)
  mirror: { label: 'Mirror tiles', density: 1.25, e: 0.45, eBall: 0.86, mu: 0.22, crr: 0.009, k: 0.42, air: 1, bumpy: 0.35 },
  jelly: { label: 'Jelly', density: 0.62, e: 0.86, eBall: 0.9, mu: 0.7, crr: 0.026, k: 0.4, air: 1.04 },
  spiky: { label: 'Spikes', density: 0.7, e: 0.3, eBall: 0.55, mu: 0.95, crr: 0.02, k: 0.45, air: 1.12, bumpy: 1.3 },
  fluff: { label: 'Fluff', density: 0.24, e: 0.35, eBall: 0.5, mu: 0.85, crr: 0.018, k: 0.5, air: 1.28 },
  bands: { label: 'Rubber bands', density: 0.6, e: 0.85, eBall: 0.86, mu: 0.88, crr: 0.016, k: 0.4, air: 1.05, bumpy: 0.15 },
  dice: { label: 'Dice', density: 1.15, e: 0.48, eBall: 0.8, mu: 0.4, crr: 0.012, k: 0.4, air: 1, bumpy: 1.6 },
  hamster: { label: 'Hamster power', density: 0.42, e: 0.6, eBall: 0.7, mu: 0.42, crr: 0.011, k: 0.6, air: 1.05, drive: 3.2, only: 'hamster' },
};

export const SIZES = {
  mini: { label: 'Mini', r: 0.36 },
  small: { label: 'Small', r: 0.43 },
  std: { label: 'Standard', r: 0.5 },
  big: { label: 'Big', r: 0.58 },
  mega: { label: 'Boulder', r: 0.65 },
};

// Ball constructor props for a marble definition {material, size}.
export function ballProps(def) {
  const m = MATERIALS[def.material] || MATERIALS.glass;
  const s = SIZES[def.size] || SIZES.std;
  return { r: s.r, density: m.density, e: m.e, eBall: m.eBall, mu: m.mu, crr: m.crr, k: m.k, air: m.air, bumpy: m.bumpy || 0, drive: m.drive || 0 };
}

// 0..10 stat bars, derived from the physics so they can't lie.
export function marbleStats(def) {
  const p = ballProps(def);
  const mass = p.density * (p.r / 0.5) ** 3;
  const roll = 1 / (1 + p.k); // share of energy in motion vs spin
  const speed = clamp10(((roll - 0.58) / (0.72 - 0.58)) * 6 + (0.02 - p.crr) * 160 + 1.5 - (p.air - 1) * 8 + (p.bumpy ? -1 : 0));
  return {
    speed,
    grip: clamp10(p.mu * 12),
    bounce: clamp10((p.e - 0.3) * 18),
    weight: clamp10(Math.log2(mass * 4 + 1) * 2.4),
    size: clamp10((p.r - 0.3) * 27),
  };
}

function clamp10(x) {
  return Math.max(1, Math.min(10, Math.round(x)));
}
