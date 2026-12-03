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
  return { r: s.r, density: m.density, e: m.e, eBall: m.eBall, mu: m.mu, crr: m.crr, k: m.k, air: m.air, bumpy: m.bumpy || 0 };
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
