// Marble styles: what each looks like by default, which knobs it has, and
// what it's made of (physics). A marble definition is plain data, so it can
// be saved, shared and re-made.

import { RNG } from '../rng.js';

// knobs: [key, label, min, max, default]
export const STYLES = {
  ink: { label: 'Rainbow Ink', family: 'glass', pat: 'INK', material: 'glass', colors: ['#ffffff', '#ffffff', '#ffffff'], tint: '#f4fbff', knobs: [['p0', 'Swirliness', 0.6, 2.2, 1.2], ['p1', 'Ink', 0.4, 1.6, 1.0]], blurb: 'Rainbow ink swirling in clear glass' },
  catseye: { label: "Cat's Eye", family: 'glass', pat: 'CATSEYE', material: 'glass', colors: ['#2fb8ff', '#ffd23f', '#ffffff'], tint: '#e9fbff', knobs: [['p0', 'Petals', 2, 5, 3], ['p1', 'Twist', 0, 1.5, 0.45]], blurb: 'Classic petals in clear glass' },
  swirl: { label: 'Swirl', family: 'glass', pat: 'SWIRL', material: 'glass', colors: ['#ff4d5e', '#ffd23f', '#3ccf6e'], tint: '#f0fbff', knobs: [['p0', 'Ribbons', 2, 9, 4], ['p1', 'Twist', 0, 9, 4], ['p2', 'Core', 0, 1, 1]], blurb: 'Ribbons of colour round a white core' },
  galaxy: { label: 'Galaxy', family: 'glass', pat: 'GALAXY', material: 'crystal', colors: ['#7b5cff', '#ff5fb8', '#ffffff'], tint: '#3a3f7a', knobs: [['glow', 'Glow', 0, 2, 0.8]], blurb: 'A whole galaxy inside' },
  lava: { label: 'Lava Core', family: 'glass', pat: 'LAVA', material: 'stone', colors: ['#ff3a12', '#ffc42e', '#000000'], tint: '#2a1a1a', knobs: [['glow', 'Heat', 0, 2, 1]], blurb: 'Molten cracks and a glowing heart' },
  opal: { label: 'Opal', family: 'glass', pat: 'OPAL', material: 'crystal', colors: ['#ffffff', '#ffffff', '#ffffff'], tint: '#f8f4ff', knobs: [], blurb: 'Milky glass full of colour flashes' },
  clear: { label: 'Clearie', family: 'glass', pat: 'CLEAR', material: 'glass', colors: ['#ffffff', '#ffffff', '#ffffff'], tint: '#7fd8ff', knobs: [], blurb: 'Tinted glass with tiny bubbles' },
  figure: { label: 'Treasure', family: 'glass', pat: 'FIGURE', material: 'glass', colors: ['#ff3d7f', '#ffffff', '#ffffff'], tint: '#eefaff', knobs: [['p0', 'Heart/Star', 0, 1, 0], ['p2', 'Size', 0.6, 1.4, 1]], blurb: 'A little treasure set in glass' },
  solid: { label: 'Bright', family: 'opaque', pat: 'SOLID', material: 'rubber', colors: ['#ff4d5e', '#ffffff', '#ffffff'], knobs: [['p0', 'Stripe', 0, 1, 0]], blurb: 'Bouncy rubber super-ball' },
  confetti: { label: 'Confetti', family: 'opaque', pat: 'CONFETTI', material: 'rubber', colors: ['#ffffff', '#ffffff', '#ffffff'], knobs: [], blurb: 'Party sprinkles' },
  pearl: { label: 'Pearl', family: 'opaque', pat: 'PEARL', material: 'stone', colors: ['#f3ece6', '#ffffff', '#ffffff'], knobs: [], blurb: 'Shimmers when it turns' },
  steel: { label: 'Steelie', family: 'opaque', pat: 'STEEL', material: 'steel', colors: ['#e6e9ee', '#ffffff', '#ffffff'], knobs: [['p0', 'Brushed', 0, 1, 0]], blurb: 'Heavy chrome ball bearing' },
  agate: { label: 'Agate', family: 'opaque', pat: 'AGATE', material: 'stone', colors: ['#b5542f', '#f2d3a8', '#5a2a1a'], knobs: [['p0', 'Bands', 8, 40, 20]], blurb: 'Banded stone, polished' },
  planet: { label: 'Planet', family: 'opaque', pat: 'PLANET', material: 'stone', colors: ['#ffffff', '#ffffff', '#ffffff'], knobs: [['p0', 'Earth/Jupiter/Mars/Moon', 0, 3, 0]], blurb: 'A tiny world' },
  eye: { label: 'Eyeball', family: 'opaque', pat: 'EYE', material: 'rubber', colors: ['#2fb8ff', '#ffffff', '#ffffff'], knobs: [], blurb: "It's watching you" },
  wood: { label: 'Wooden', family: 'opaque', pat: 'WOOD', material: 'wood', colors: ['#c98b4e', '#ffffff', '#ffffff'], knobs: [], blurb: 'Light and grainy' },
  candy: { label: 'Peppermint', family: 'opaque', pat: 'CANDY', material: 'glass', colors: ['#ff2d4a', '#ffffff', '#ffffff'], knobs: [['p0', 'Stripes', 2, 10, 4], ['p1', 'Twist', 0, 8, 3]], blurb: 'Sweet stripes' },
  disco: { label: 'Disco Ball', family: 'opaque', pat: 'DISCO', material: 'steel', colors: ['#dfe6ee', '#ffffff', '#ffffff'], knobs: [], blurb: 'Mirror tiles, party time' },
  voxel: { label: 'Brick Ball', family: 'voxel', pat: null, material: 'brick', colors: ['#ff3b3b', '#ffb21f', '#2fb8ff'], knobs: [['p0', 'Rainbow/Random/Stripes', 0, 2, 1], ['p1', 'Bricks', 3, 6, 5]], blurb: 'Tiny rainbow bricks (rattles!)', size: 'mini' },
};

export const STYLE_ORDER = ['ink', 'voxel', 'galaxy', 'catseye', 'swirl', 'lava', 'steel', 'planet', 'opal', 'figure', 'clear', 'eye', 'disco', 'candy', 'agate', 'pearl', 'wood', 'solid', 'confetti'];

const NAME_A = ['Blue', 'Red', 'Zippy', 'Captain', 'Lil', 'Big', 'Super', 'Sir', 'Lady', 'Rocket', 'Turbo', 'Mega', 'Sparkle', 'Thunder', 'Cosmic', 'Lucky', 'Rolling', 'Speedy', 'Wobbly', 'Shiny', 'Mister', 'Princess', 'Professor', 'Baby', 'Disco', 'Ninja', 'Space', 'Jelly'];
const NAME_B = ['Comet', 'Bolt', 'Pebble', 'Bubbles', 'Blaze', 'Marbles', 'Rollo', 'Zoom', 'Dash', 'Nova', 'Pickle', 'Noodle', 'Biscuit', 'Glimmer', 'Twister', 'Spud', 'Waffles', 'Boulder', 'Gizmo', 'Sprout', 'Nugget', 'Orbit', 'Meteor', 'Jet', 'Taco', 'Muffin', 'Rascal', 'Swirly'];

export function randomName(rng) {
  if (rng.chance(0.35)) return rng.pick(NAME_B);
  return rng.pick(NAME_A) + ' ' + rng.pick(NAME_B);
}

const PALETTE_HEX = ['#ff4d5e', '#ffa23a', '#ffd23f', '#3ccf6e', '#2fb8ff', '#5b6cff', '#b05cff', '#ff5fb8', '#ffffff', '#1c1f2e', '#7fffd4', '#ff7f50', '#9cff57', '#00e0ff'];

export function makeMarble(style, opts = {}, seed = Math.random()) {
  const st = STYLES[style];
  const rng = new RNG('m:' + seed + style);
  const knobs = {};
  for (const [k, , , , d] of st.knobs) knobs[k] = d;
  return {
    id: opts.id || 'm' + Math.floor(rng.next() * 1e9).toString(36),
    name: opts.name || randomName(rng),
    style,
    colors: (opts.colors || st.colors).slice(),
    tint: opts.tint || st.tint || '#ffffff',
    knobs: { ...knobs, ...(opts.knobs || {}) },
    material: opts.material || st.material,
    size: opts.size || st.size || 'std',
    trail: opts.trail || 'none',
    seed: opts.seed ?? Math.floor(rng.next() * 1000),
    record: { races: 0, wins: 0, podiums: 0, best: null },
  };
}

// A surprising random marble (for filling the field, and "Surprise me").
export function randomMarble(seed) {
  const rng = new RNG('rand:' + seed);
  const style = rng.weighted({ ink: 6, catseye: 9, swirl: 9, galaxy: 6, lava: 5, opal: 4, clear: 6, figure: 4, solid: 5, confetti: 3, pearl: 3, steel: 4, agate: 4, planet: 5, eye: 3, wood: 2, candy: 3, disco: 2, voxel: 4 });
  const st = STYLES[style];
  const pick = () => rng.pick(PALETTE_HEX.slice(0, 8));
  const colors = [pick(), pick(), pick()];
  const knobs = {};
  for (const [k, , lo, hi] of st.knobs) knobs[k] = lo + (hi - lo) * rng.next();
  if (style === 'planet') knobs.p0 = rng.int(0, 3);
  if (style === 'figure') knobs.p0 = rng.int(0, 1);
  if (style === 'voxel') { knobs.p0 = rng.int(0, 2); knobs.p1 = rng.int(3, 5); }
  let tint = st.tint || '#ffffff';
  if (style === 'clear') tint = rng.pick(['#7fd8ff', '#9cff57', '#ffb3c8', '#ffe07a', '#c9a3ff']);
  if (style === 'catseye' || style === 'swirl') tint = rng.chance(0.3) ? rng.pick(['#bfefff', '#dfffe0', '#fff4c9']) : '#f0fbff';
  const sizes = style === 'voxel' ? ['mini', 'mini', 'small'] : ['std', 'std', 'std', 'small', 'big', 'big', 'mini', 'mega'];
  return makeMarble(style, { colors: st.family === 'glass' && (style === 'ink' || style === 'opal') ? st.colors : colors, tint, knobs, size: rng.pick(sizes) }, seed);
}
