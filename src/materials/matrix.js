// The material matrix: every marble against every surface it can roll on.
//
// Each side declares what a pairing needs, and a pairing - how it grips and
// bounces, what it sounds like, how it looks - comes from combining the
// two. So a new marble material or a new surface fills its whole row or
// column at once, and test/matrix.test.mjs fails the build (CI runs it
// before every deploy) if either side is missing anything a pairing needs.
//
//   marble side   physics (marbles/physics.js MATERIALS), its knock
//                 (audio/sfx.js MATERIAL_VOICE), and MARBLE_SIDE below:
//                 how bright its rolling sounds, the workshop's note
//   surface side  SURFACES below: physics (grip, bounce, drag), sound (its
//                 knock, its rolling bed, how loud sliding on it is), look
//                 (its tone - what a marble on it reflects and is lit by -
//                 how glossy, how clear, whether it shows caustics)
//
// Physics only ever sees the physical surfaces (a piece's own material:
// plastic, glass, metal, wood, and the slime); a track theme's look
// (maple rails, brushed steel posts) changes sound and light, never how a
// race plays - tracks are test-raced without knowing their theme.

import { MATERIALS } from '../marbles/physics.js';
import { MATERIAL_VOICE } from '../audio/sfx.js';

// ---- the marble side ---------------------------------------------------
export const MARBLE_FIELDS = { note: 'string', bright: 'number' };
export const MARBLE_SIDE = {
  glass: { note: 'all-rounder', bright: 1.05 },
  crystal: { note: 'smooth', bright: 1.15 },
  steel: { note: 'heavy', bright: 1.3 },
  rubber: { note: 'bouncy', bright: 0.5 },
  wood: { note: 'light', bright: 0.7 },
  stone: { note: 'solid', bright: 0.9 },
  shell: { note: 'hollow', bright: 0.85 },
  brick: { note: 'rattly', bright: 0.95 },
  soccer: { note: 'hollow, lively', bright: 0.55 },
  basketball: { note: 'big bounce', bright: 0.6 },
  tennis: { note: 'fuzzy grip', bright: 0.35 },
  baseball: { note: 'hard', bright: 0.8 },
  billiard: { note: 'slick', bright: 1.25 },
  golf: { note: 'zippy', bright: 1.05 },
  volleyball: { note: 'floaty', bright: 0.55 },
  bowling: { note: 'very heavy', bright: 1.15 },
  beach: { note: 'super light', bright: 0.4 },
  mirror: { note: 'slides, chatters', bright: 1.2 },
  jelly: { note: 'bouncy, slow', bright: 0.3 },
  spiky: { note: 'grippy, bumpy', bright: 0.6 },
  fluff: { note: 'floaty', bright: 0.3 },
  bands: { note: 'super bouncy', bright: 0.45 },
  dice: { note: 'tumbles', bright: 0.95 },
  hamster: { note: 'runs on', bright: 0.7 },
};

// ---- the surface side --------------------------------------------------
export const SURFACE_FAMILIES = ['plastic', 'glass', 'metal', 'wood', 'goo'];
export const BEDS = ['plastic', 'glass', 'metal', 'wood'];
export const SURFACE_FIELDS = {
  label: 'string',
  family: SURFACE_FAMILIES,
  grip: 'number', // x the marble's friction
  bounce: 'number', // x its restitution
  drag: 'number', // x its rolling resistance
  knock: 'string', // the knock voice (audio/sfx.js)
  bed: BEDS, // the rolling bed (audio/audio.js)
  scrape: 'number', // how loud sliding on it is
  tone: 'tone', // its colour (null: the piece's own), what a marble on it reflects
  shine: 'number', // 0 matt .. 1 mirror
  clear: 'number', // 0 solid .. 1 see-through
  caustics: 'boolean', // does focused light show on it
};
export const SURFACES = {
  plastic: { label: 'Plastic', family: 'plastic', grip: 1, bounce: 1, drag: 1, knock: 'plastic', bed: 'plastic', scrape: 1, tone: null, shine: 0.55, clear: 0, caustics: true },
  glass: { label: 'Glass', family: 'glass', grip: 0.95, bounce: 1, drag: 0.95, knock: 'glassTrack', bed: 'glass', scrape: 0.7, tone: 0xdfeefa, shine: 1, clear: 0.85, caustics: false },
  metal: { label: 'Polished metal', family: 'metal', grip: 0.92, bounce: 1, drag: 0.92, knock: 'metal', bed: 'metal', scrape: 1.3, tone: 0xcdd3da, shine: 0.95, clear: 0, caustics: true },
  wood: { label: 'Wood', family: 'wood', grip: 1.05, bounce: 0.95, drag: 1.05, knock: 'wood', bed: 'wood', scrape: 0.8, tone: 0xb98c5a, shine: 0.5, clear: 0, caustics: true },
  slime: { label: 'Slime', family: 'goo', grip: 1, bounce: 1, drag: 1, knock: 'blorp', bed: 'plastic', scrape: 0, tone: null, shine: 0.3, clear: 0.5, caustics: false },
  // the Workshop theme's (render/surfaces.js): sound and light only
  maple: { label: 'Maple', family: 'wood', grip: 1.05, bounce: 0.95, drag: 1.05, knock: 'wood', bed: 'wood', scrape: 0.8, tone: 0xd9b98a, shine: 0.5, clear: 0, caustics: true },
  walnut: { label: 'Walnut', family: 'wood', grip: 1.05, bounce: 0.95, drag: 1.05, knock: 'wood', bed: 'wood', scrape: 0.8, tone: 0x6a4428, shine: 0.55, clear: 0, caustics: true },
  cherry: { label: 'Cherry', family: 'wood', grip: 1.05, bounce: 0.95, drag: 1.05, knock: 'wood', bed: 'wood', scrape: 0.8, tone: 0xb4623e, shine: 0.55, clear: 0, caustics: true },
  oak: { label: 'Oak', family: 'wood', grip: 1.05, bounce: 0.95, drag: 1.05, knock: 'wood', bed: 'wood', scrape: 0.85, tone: 0xd0a060, shine: 0.45, clear: 0, caustics: true },
  steel: { label: 'Brushed steel', family: 'metal', grip: 0.92, bounce: 1, drag: 0.92, knock: 'metal', bed: 'metal', scrape: 1.4, tone: 0xa9aeb6, shine: 0.6, clear: 0, caustics: true },
  brass: { label: 'Brass', family: 'metal', grip: 0.92, bounce: 1, drag: 0.92, knock: 'metal', bed: 'metal', scrape: 1.3, tone: 0xc9a050, shine: 0.7, clear: 0, caustics: true },
};

// the physical surface behind each contact tag (the pieces' own materials;
// track/channel.js tags 1 plastic, 3 metal, 4 glass, 5 wood; 12 the slime)
export const TAG_SURFACE = { 1: 'plastic', 3: 'metal', 4: 'glass', 5: 'wood', 12: 'slime' };

// physics multipliers by contact tag, ready for world.contact (others: 1)
export const TAG_PHYSICS = {};
for (const [tag, id] of Object.entries(TAG_SURFACE)) {
  const s = SURFACES[id];
  TAG_PHYSICS[tag] = { e: s.bounce, mu: s.grip, crr: s.drag };
}

// ---- a pairing ---------------------------------------------------------
export function pairing(material, surface) {
  const m = MATERIALS[material] || MATERIALS.glass;
  const v = MATERIAL_VOICE[material] || MATERIAL_VOICE.glass;
  const side = MARBLE_SIDE[material] || MARBLE_SIDE.glass;
  const s = SURFACES[surface] || SURFACES.plastic;
  return {
    e: Math.min(0.98, m.e * s.bounce),
    mu: m.mu * s.grip,
    crr: m.crr * s.drag,
    knock: s.knock,
    ring: v.voice,
    ringGain: 0.45 * Math.min(1, v.hard),
    bed: s.bed,
    bright: side.bright,
    scrape: s.scrape,
    tone: s.tone,
    shine: s.shine,
    clear: s.clear,
    caustics: s.caustics,
  };
}

// which surface a piece is, as the eye and ear meet it: its look under the
// track theme ('glass' | 'metal' | 'plastic') and its colour slot
export function surfaceOf(look, theme, colorIndex = 0) {
  if (look === 'glass') return 'glass';
  if (theme && theme.surfaces) {
    if (look === 'metal') return 'steel';
    if (look === 'support') return theme.supportSurface || 'steel';
    if (look === 'accent') return theme.accentSurface || 'brass';
    return theme.surfaces[colorIndex % theme.surfaces.length];
  }
  return look === 'metal' ? 'metal' : 'plastic';
}

// the colour a marble on this piece sees below it (linear 0..1 rgb)
export function toneOf(surface, theme, colorIndex, out = [0, 0, 0]) {
  const s = SURFACES[surface] || SURFACES.plastic;
  let hex = s.tone;
  if (hex == null) hex = theme && theme.colors ? theme.colors[colorIndex % theme.colors.length] : 0x888888;
  // sRGB hex to linear
  for (let k = 0; k < 3; k++) {
    const c = ((hex >> (16 - 8 * k)) & 255) / 255;
    out[k] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return out;
}
