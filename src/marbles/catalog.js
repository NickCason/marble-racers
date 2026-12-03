// Marble designs. A design is plain data (saved, shared, re-made): a type
// (glass / opaque / bricks / odd), a palette of up to six colours, an optional
// gradient (with its own stops, kind and centre), a pattern or a glass
// interior, a finish, and what it's made of physically. "Skins" are starting
// points: every skin can be recoloured, re-patterned and re-finished.

import { RNG } from '../rng.js';
import { marbleName, setSkinFamilies } from '../names/marbleNames.js';

// ---- pattern + interior ids (must match marbleShader.js) ----------------
export const PATTERNS = {
  none: 0, stripes: 1, rings: 2, dots: 3, checker: 4, veins: 5, camo: 6, confetti: 7, stars: 8, hearts: 9,
  zigzag: 10, flames: 11, waves: 12, spiral: 13, tiger: 14, leopard: 15, cracks: 16, nebula: 17, beach: 18,
  football: 19, basketball: 20, tennis: 21, baseball: 22, eightball: 23, eyeball: 24, earth: 25, giant: 26,
  rocky: 27, moon: 28, ice: 29, sun: 30, face: 31, ladybug: 32, bee: 33, melon: 34, pumpkin: 35, disco: 36,
  wood: 37, agate: 38, rainbow: 39, scales: 40, panda: 41, speckles: 42, pixels: 43, lightning: 44,
  golf: 45, volleyball: 46, bowling: 47,
};
export const INTERIORS = {
  none: 0, bubbles: 1, petals: 2, ribbons: 3, ink: 4, galaxy: 5, lava: 6, opal: 7, core: 8, figure: 9,
  glitter: 10, aurora: 11, snow: 12, helix: 13, smoke: 14, shells: 15,
};

// Patterns a kid can paint on, with friendly names.
export const PATTERN_MENU = [
  ['none', 'Plain'], ['stripes', 'Stripes'], ['rings', 'Rings'], ['dots', 'Spots'], ['checker', 'Checks'], ['veins', 'Swirly'],
  ['camo', 'Camo'], ['confetti', 'Confetti'], ['stars', 'Stars'], ['hearts', 'Hearts'], ['zigzag', 'Zigzag'], ['flames', 'Flames'],
  ['waves', 'Waves'], ['spiral', 'Spiral'], ['tiger', 'Tiger'], ['leopard', 'Leopard'], ['scales', 'Scales'], ['pixels', 'Pixels'],
  ['lightning', 'Lightning'], ['speckles', 'Speckles'], ['cracks', 'Cracks'], ['rainbow', 'Rainbow'], ['nebula', 'Nebula'],
];
export const INTERIOR_MENU = [
  ['none', 'Clear'], ['bubbles', 'Bubbles'], ['petals', "Cat's eye"], ['ribbons', 'Ribbons'], ['ink', 'Ink'], ['galaxy', 'Galaxy'],
  ['lava', 'Lava'], ['opal', 'Opal'], ['core', 'Core'], ['figure', 'Treasure'], ['glitter', 'Glitter'], ['aurora', 'Aurora'],
  ['snow', 'Snow globe'], ['helix', 'Helix'], ['smoke', 'Smoke'], ['shells', 'Rainbow shells'],
];

export const GRADIENT_KINDS = [['off', 'None'], ['linear', 'Fade'], ['radial', 'Glow spot'], ['spiral', 'Spiral'], ['rainbow', 'Rainbow']];
export const GRAD_ID = { off: 0, linear: 1, radial: 2, spiral: 3, rainbow: 4 };

// Odd marbles (render/oddMarbles.js): their own shapes, each racing its own
// way. def.odd = { kind, ...its knobs }
export const ODD_KINDS = [['disco', 'Disco ball'], ['jelly', 'Jelly'], ['spiky', 'Spiky'], ['hamster', 'Hamster ball'], ['bands', 'Band ball'], ['dice', 'Dice']];
export const ODD_DEFAULTS = {
  disco: { style: 'silver', tiles: 14 },
  jelly: { wobble: 1, clear: 0.62, bubbles: true },
  spiky: { style: 'spikes', n: 42, len: 0.3 },
  hamster: { critter: 'hamster' },
  bands: { n: 18 },
  dice: { sides: 20 },
};
// Extras for any marble: a face (render/faces.js) and a trail it leaves as
// it races (render/trails.js)
export const FACE_MENU = [['none', 'No face'], ['googly', 'Googly'], ['happy', 'Happy'], ['cool', 'Cool'], ['fierce', 'Fierce'], ['silly', 'Silly']];
export const TRAIL_MENU = [['none', 'No trail'], ['sparkles', 'Sparkles'], ['rainbow', 'Rainbow'], ['fire', 'Fire'], ['bubbles', 'Bubbles'], ['hearts', 'Hearts']];
export const CRITTER_MENU = [['hamster', 'Hamster'], ['bunny', 'Bunny'], ['chick', 'Chick']];

export const BRICK_MODES = [['layers', 'Rainbow layers'], ['random', 'Rainbow mix'], ['stripes', 'Stripes'], ['checker', 'Checks'], ['halves', 'Two halves'], ['fade', 'Fade'], ['solid', 'One colour'], ['heart', 'Heart'], ['smiley', 'Smiley'], ['star', 'Star']];

// ---- categories and skins ---------------------------------------------------
export const CATEGORIES = [
  ['glass', 'Glass'], ['painted', 'Painted'], ['metal', 'Metal'], ['shine', 'Pearl & glow'], ['stone', 'Stone & wood'],
  ['space', 'Space'], ['sports', 'Sports'], ['critters', 'Critters'], ['food', 'Yummy'], ['bricks', 'Bricks'], ['odd', 'Oddballs'],
];

const G = (inner, o = {}) => ({ type: 'glass', ...o, inner: { id: inner, scale: 1.2, density: 1, twist: 0, ...(o.inner || {}) } });
const O = (pat, o = {}) => ({ type: 'opaque', ...o, pat: { id: pat, scale: 6, twist: 0, mix: 1, cols: [1, 2, 3, 4], ...(o.pat || {}) } });
const D = (kind, o = {}) => ({ type: 'odd', odd: { kind, ...ODD_DEFAULTS[kind], ...o } });

// colours[0] is the base / first colour; patterns read the slots in pat.cols
export const SKINS = {
  // glass
  clearie: { label: 'Clearie', cat: 'glass', ...G('bubbles', { tint: '#7fd8ff', inner: { scale: 0.6, density: 0.7 } }), colors: ['#ffffff', '#ffffff'], material: 'glass' },
  catseye: { label: "Cat's eye", cat: 'glass', ...G('petals', { tint: '#e9fbff', inner: { scale: 3, twist: 0.45 } }), colors: ['#2fb8ff', '#ffd23f'], material: 'glass' },
  swirl: { label: 'Swirl', cat: 'glass', ...G('ribbons', { tint: '#f0fbff', inner: { scale: 4, twist: 4 } }), colors: ['#ff4d5e', '#ffd23f', '#3ccf6e', '#ffffff'], material: 'glass' },
  ink: { label: 'Rainbow ink', cat: 'glass', ...G('ink', { tint: '#f4fbff', inner: { scale: 1.2, density: 1 } }), colors: ['#ff4f9a', '#ffd23f', '#2ec4f1', '#9b6bff'], material: 'glass' },
  inkpal: { label: 'My ink', cat: 'glass', ...G('ink', { tint: '#f4fbff', inner: { scale: 1.3, twist: 1 } }), colors: ['#ff4f9a', '#9b6bff', '#2ec4f1', '#ffffff'], material: 'glass' },
  galaxy: { label: 'Galaxy', cat: 'glass', ...G('galaxy', { tint: '#262a5c', finish: { glow: 0.8, glowColor: '#8f6bff' } }), colors: ['#7b5cff', '#ff5fb8'], material: 'crystal' },
  lava: { label: 'Lava core', cat: 'glass', ...G('lava', { tint: '#2a1a1a', finish: { glow: 1, glowColor: '#ff5a10' } }), colors: ['#ff3a12', '#ffc42e'], material: 'stone' },
  opal: { label: 'Opal', cat: 'glass', ...G('opal', { tint: '#f8f4ff' }), colors: ['#ffffff'], material: 'crystal' },
  core: { label: 'Coloured core', cat: 'glass', ...G('core', { tint: '#e9fbff', inner: { scale: 1.1 } }), colors: ['#ff4f9a', '#ffd23f'], material: 'glass' },
  heart: { label: 'Heart inside', cat: 'glass', ...G('figure', { tint: '#eefaff', inner: { scale: 1, twist: 0 } }), colors: ['#ff3d7f'], material: 'glass' },
  star: { label: 'Star inside', cat: 'glass', ...G('figure', { tint: '#fff9e6', inner: { scale: 1, twist: 1 } }), colors: ['#ffc928'], material: 'glass' },
  flower: { label: 'Flower inside', cat: 'glass', ...G('figure', { tint: '#f0fff4', inner: { scale: 1, twist: 2 } }), colors: ['#ff7ac8'], material: 'glass' },
  moon: { label: 'Moon inside', cat: 'glass', ...G('figure', { tint: '#1c2350', inner: { scale: 1.1, twist: 3 } }), colors: ['#ffe38a'], material: 'glass' },
  glitterglobe: { label: 'Glitter', cat: 'glass', ...G('glitter', { tint: '#f3e8ff', inner: { scale: 1 } }), colors: ['#ffd23f', '#ff7ac8'], material: 'glass' },
  aurora: { label: 'Aurora', cat: 'glass', ...G('aurora', { tint: '#1b2a5a', finish: { glow: 0.6, glowColor: '#3cff9e' } }), colors: ['#3cff9e', '#9b6bff'], material: 'crystal' },
  snowglobe: { label: 'Snow globe', cat: 'glass', ...G('snow', { tint: '#dff2ff' }), colors: ['#ffffff'], material: 'glass' },
  helix: { label: 'Helix', cat: 'glass', ...G('helix', { tint: '#eaf6ff', inner: { scale: 1 } }), colors: ['#2ec4f1', '#ff4f9a', '#ffffff'], material: 'glass' },
  smoke: { label: 'Smoke', cat: 'glass', ...G('smoke', { tint: '#e8e8f0' }), colors: ['#9b6bff', '#2ec4f1'], material: 'glass' },
  shells: { label: 'Rainbow shells', cat: 'glass', ...G('shells', { tint: '#ffffff', finish: { glow: 0.3, glowColor: '#ffd1f2' } }), colors: ['#ffffff'], material: 'crystal' },
  frosted: { label: 'Frosted', cat: 'glass', ...G('none', { tint: '#bfe9ff', finish: { frost: 0.75 } }), colors: ['#ffffff'], material: 'glass' },
  // painted (opaque, glossy)
  bright: { label: 'Bright', cat: 'painted', ...O('none', { finish: { rough: 0.18 } }), colors: ['#ff4d5e'], material: 'rubber' },
  stripes: { label: 'Stripes', cat: 'painted', ...O('stripes', { pat: { scale: 4, twist: 0 } }), colors: ['#2ec4f1', '#ffffff'], material: 'glass' },
  candy: { label: 'Candy cane', cat: 'painted', ...O('stripes', { pat: { scale: 4, twist: 3 }, finish: { rough: 0.1 } }), colors: ['#ffffff', '#ff2d4a'], material: 'glass' },
  rings: { label: 'Rings', cat: 'painted', ...O('rings', { pat: { scale: 6 } }), colors: ['#ffd23f', '#9b6bff'], material: 'glass' },
  dots: { label: 'Spots', cat: 'painted', ...O('dots', { pat: { scale: 4 } }), colors: ['#ff4f9a', '#ffffff'], material: 'rubber' },
  checks: { label: 'Checks', cat: 'painted', ...O('checker', { pat: { scale: 4 } }), colors: ['#141a3c', '#ffc928'], material: 'glass' },
  swirly: { label: 'Swirly', cat: 'painted', ...O('veins', { pat: { scale: 4 } }), colors: ['#2ec4f1', '#9b6bff', '#ffffff'], material: 'glass' },
  camo: { label: 'Camo', cat: 'painted', ...O('camo', { pat: { scale: 5 }, finish: { rough: 0.6 } }), colors: ['#4a5a2a', '#6b7a3a', '#2e3a1a', '#8a7a4a', '#c2b280'], material: 'stone' },
  confetti: { label: 'Confetti', cat: 'painted', ...O('confetti', { pat: { scale: 5 } }), colors: ['#ffffff'], material: 'rubber' },
  starry: { label: 'Stars', cat: 'painted', ...O('stars', { pat: { scale: 3.5, twist: 1 } }), colors: ['#141a3c', '#ffd23f', '#ffffff'], material: 'glass' },
  hearts: { label: 'Hearts', cat: 'painted', ...O('hearts', { pat: { scale: 3.5, twist: 0.6 } }), colors: ['#ffd1e6', '#ff3d7f', '#ff7ac8'], material: 'rubber' },
  zigzag: { label: 'Zigzag', cat: 'painted', ...O('zigzag', { pat: { scale: 6 } }), colors: ['#21b573', '#ffffff'], material: 'glass' },
  flames: { label: 'Flames', cat: 'painted', ...O('flames', { pat: { scale: 5 }, finish: { rough: 0.15 } }), colors: ['#141a3c', '#ffd23f', '#ff3a12'], material: 'glass' },
  waves: { label: 'Waves', cat: 'painted', ...O('waves', { pat: { scale: 3 } }), colors: ['#2f6bff', '#2ec4f1', '#ffffff'], material: 'glass' },
  spiral: { label: 'Spiral', cat: 'painted', ...O('spiral', { pat: { scale: 3 } }), colors: ['#ffd23f', '#141a3c'], material: 'glass' },
  lightning: { label: 'Lightning', cat: 'painted', ...O('lightning', { pat: { scale: 4 } }), colors: ['#2f2a6b', '#ffe14d'], material: 'glass' },
  pixels: { label: 'Pixels', cat: 'painted', ...O('pixels', { pat: { scale: 8 }, finish: { rough: 0.3 } }), colors: ['#21b573', '#2ec4f1', '#ffd23f', '#ff4f9a', '#9b6bff'], material: 'glass' },
  rainbowbands: { label: 'Rainbow', cat: 'painted', ...O('rainbow', { pat: { scale: 6 } }), colors: ['#ffffff'], material: 'glass' },
  fade: { label: 'Colour fade', cat: 'painted', ...O('none', { grad: { kind: 'linear', stops: [['#ff4f9a', 0], ['#ffd23f', 1]], dir: [0, 1, 0], spread: 1 } }), colors: ['#ff4f9a', '#ffd23f'], material: 'glass' },
  // metal
  chrome: { label: 'Chrome', cat: 'metal', ...O('none', { finish: { metal: 1, rough: 0.05 } }), colors: ['#e6e9ee'], material: 'steel' },
  gold: { label: 'Gold', cat: 'metal', ...O('none', { finish: { metal: 1, rough: 0.12 } }), colors: ['#f3c74f'], material: 'steel' },
  rosegold: { label: 'Rose gold', cat: 'metal', ...O('none', { finish: { metal: 1, rough: 0.14 } }), colors: ['#f0b0a0'], material: 'steel' },
  copper: { label: 'Copper', cat: 'metal', ...O('none', { finish: { metal: 1, rough: 0.2 } }), colors: ['#d98a5a'], material: 'steel' },
  brushed: { label: 'Brushed steel', cat: 'metal', ...O('none', { finish: { metal: 1, rough: 0.38 } }), colors: ['#c8ccd2'], material: 'steel' },
  disco: { label: 'Disco paint', cat: 'metal', ...O('disco', { pat: { scale: 6, cols: [0, 1, 2, 3] }, finish: { metal: 1, rough: 0.05 } }), colors: ['#dfe6ee'], material: 'steel' },
  titanium: { label: 'Rainbow metal', cat: 'metal', ...O('none', { grad: { kind: 'rainbow', stops: [['#ffffff', 0], ['#ffffff', 1]], dir: [0.3, 1, 0.2], spread: 1 }, finish: { metal: 1, rough: 0.12 } }), colors: ['#ffffff'], material: 'steel' },
  // pearl & glow
  pearl: { label: 'Pearl', cat: 'shine', ...O('none', { finish: { pearl: 1, rough: 0.15 } }), colors: ['#f3ece6'], material: 'stone' },
  bubblegum: { label: 'Bubblegum', cat: 'shine', ...O('none', { finish: { pearl: 0.6, rough: 0.12 } }), colors: ['#ff9ccf'], material: 'rubber' },
  neon: { label: 'Neon', cat: 'shine', ...O('none', { finish: { glow: 0.55, rough: 0.2, glowColor: '#00ff6a' } }), colors: ['#00e85c'], material: 'crystal' },
  glitterball: { label: 'Glitter', cat: 'shine', ...O('none', { finish: { glitter: 1, rough: 0.25, glitterColor: '#ffffff' } }), colors: ['#9b6bff'], material: 'glass' },
  hotcracks: { label: 'Hot cracks', cat: 'shine', ...O('cracks', { pat: { scale: 3 }, finish: { rough: 0.5 } }), colors: ['#1c1214', '#ff7a1a'], material: 'stone' },
  // stone & wood
  agate: { label: 'Agate', cat: 'stone', ...O('agate', { pat: { scale: 10, cols: [0, 1, 2, 3] }, finish: { rough: 0.22 } }), colors: ['#b5542f', '#f2d3a8', '#5a2a1a'], material: 'stone' },
  marblestone: { label: 'Marble', cat: 'stone', ...O('veins', { pat: { scale: 3 }, finish: { rough: 0.12 } }), colors: ['#f4f4f0', '#9aa0a8', '#ffffff'], material: 'stone' },
  granite: { label: 'Granite', cat: 'stone', ...O('speckles', { pat: { scale: 6 }, finish: { rough: 0.35 } }), colors: ['#8f8f96', '#2b2b30'], material: 'stone' },
  jade: { label: 'Jade', cat: 'stone', ...O('veins', { pat: { scale: 3, mix: 0.6 }, finish: { rough: 0.18 } }), colors: ['#2f9e6e', '#9be8c0', '#1f6e4e'], material: 'stone' },
  wood: { label: 'Wood', cat: 'stone', ...O('wood', { pat: { scale: 7, cols: [0, 1, 2, 3] }, finish: { rough: 0.55 } }), colors: ['#c98b4e'], material: 'wood' },
  // space
  earth: { label: 'Earth', cat: 'space', ...O('earth', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.5 } }), colors: ['#3c8a2e', '#0a3a8a', '#b59a5a'], material: 'stone' },
  gasgiant: { label: 'Gas giant', cat: 'space', ...O('giant', { pat: { scale: 6, cols: [0, 1, 2, 3] }, finish: { rough: 0.6 } }), colors: ['#d9b88c', '#a0623a', '#f5ecd8', '#c0402a'], material: 'stone' },
  mars: { label: 'Red planet', cat: 'space', ...O('rocky', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.85 } }), colors: ['#c0522a', '#6e2a16'], material: 'stone' },
  moonball: { label: 'Moon', cat: 'space', ...O('moon', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.95 } }), colors: ['#a8a8ae'], material: 'stone' },
  iceworld: { label: 'Ice world', cat: 'space', ...O('ice', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#cfefff', '#5aa8d8'], material: 'crystal' },
  sunball: { label: 'The sun', cat: 'space', ...O('sun', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.6 } }), colors: ['#ffb51f', '#ff5a12'], material: 'crystal' },
  nebula: { label: 'Nebula', cat: 'space', ...O('nebula', { pat: { scale: 3, cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#ff4f9a', '#1c1f5e'], material: 'crystal' },
  // sports
  football: { label: 'Football', cat: 'sports', ...O('football', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.35 } }), colors: ['#f4f4f2', '#141418'], material: 'soccer' },
  basketball: { label: 'Basketball', cat: 'sports', ...O('basketball', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.55 } }), colors: ['#d8641e', '#1a1414'], material: 'basketball' },
  tennis: { label: 'Tennis ball', cat: 'sports', ...O('tennis', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.9 } }), colors: ['#cfe83a', '#f4f6ee'], material: 'tennis' },
  baseball: { label: 'Baseball', cat: 'sports', ...O('baseball', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.6 } }), colors: ['#f3eee2', '#c8202a'], material: 'baseball' },
  eightball: { label: 'Eight ball', cat: 'sports', ...O('eightball', { pat: { cols: [1, 0, 2, 3] }, finish: { rough: 0.03 } }), colors: ['#0c0c10', '#ffffff'], material: 'billiard' },
  golf: { label: 'Golf ball', cat: 'sports', ...O('golf', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.35 } }), colors: ['#f7f7f4'], material: 'golf' },
  volleyball: { label: 'Volleyball', cat: 'sports', ...O('volleyball', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.4 } }), colors: ['#f6f4ee', '#1f5bd8', '#ffcf1f'], material: 'volleyball' },
  bowling: { label: 'Bowling ball', cat: 'sports', ...O('bowling', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.06 } }), colors: ['#5b1fa8', '#1a1240', '#ff4fd0'], material: 'bowling' },
  beachball: { label: 'Beach ball', cat: 'sports', ...O('beach', { pat: { cols: [1, 2, 3, 0] }, finish: { rough: 0.15 } }), colors: ['#ffffff', '#ff4d5e', '#ffd23f', '#2ec4f1'], material: 'beach' },
  // critters & faces
  smiley: { label: 'Smiley', cat: 'critters', ...O('face', { pat: { twist: 0, cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#ffd23f', '#3a2a14', '#ff7a6a'], material: 'rubber' },
  wink: { label: 'Winky', cat: 'critters', ...O('face', { pat: { twist: 1, cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#7fd8ff', '#141a3c', '#ff9ccf'], material: 'rubber' },
  stareyes: { label: 'Star eyes', cat: 'critters', ...O('face', { pat: { twist: 2, cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#ff9ccf', '#5a1a3a', '#ff4f9a'], material: 'rubber' },
  surprised: { label: 'Wow face', cat: 'critters', ...O('face', { pat: { twist: 3, cols: [0, 1, 2, 3] }, finish: { rough: 0.2 } }), colors: ['#9be000', '#1a2a0a', '#ff9a6a'], material: 'rubber' },
  eyeball: { label: 'Eyeball', cat: 'critters', ...O('eyeball', { pat: { cols: [1, 0, 2, 3] } }), colors: ['#f7f3ee', '#2fb8ff'], material: 'rubber' },
  ladybug: { label: 'Ladybug', cat: 'critters', ...O('ladybug', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.12 } }), colors: ['#e8202a', '#141418'], material: 'rubber' },
  bee: { label: 'Bumblebee', cat: 'critters', ...O('bee', { pat: { scale: 3, cols: [0, 1, 2, 3] }, finish: { rough: 0.35 } }), colors: ['#ffc928', '#1a1414'], material: 'rubber' },
  tiger: { label: 'Tiger', cat: 'critters', ...O('tiger', { pat: { scale: 9 }, finish: { rough: 0.5 } }), colors: ['#f08a24', '#1a1414'], material: 'wood' },
  leopard: { label: 'Leopard', cat: 'critters', ...O('leopard', { pat: { scale: 4.5 }, finish: { rough: 0.5 } }), colors: ['#e6b45c', '#2a1a10', '#b07a3a'], material: 'wood' },
  panda: { label: 'Panda', cat: 'critters', ...O('panda', { pat: { cols: [0, 1, 2, 3] }, finish: { rough: 0.45 } }), colors: ['#f6f6f2', '#18181c'], material: 'rubber' },
  dragon: { label: 'Dragon scales', cat: 'critters', ...O('scales', { pat: { scale: 9, cols: [0, 1, 2, 3] }, finish: { rough: 0.2, pearl: 0.4 } }), colors: ['#21b573', '#0f5e3a', '#9be000'], material: 'stone' },
  dinoegg: { label: 'Dino egg', cat: 'critters', ...O('speckles', { pat: { scale: 3 }, finish: { rough: 0.4 } }), colors: ['#d9f0c8', '#3a6a2a'], material: 'stone' },
  // yummy
  watermelon: { label: 'Watermelon', cat: 'food', ...O('melon', { pat: { scale: 9 }, finish: { rough: 0.3 } }), colors: ['#7ed957', '#1f6e2e'], material: 'wood' },
  pumpkin: { label: 'Pumpkin', cat: 'food', ...O('pumpkin', { pat: { scale: 8 }, finish: { rough: 0.45 } }), colors: ['#f07a1a', '#3a6a1a'], material: 'wood' },
  gumball: { label: 'Gumball', cat: 'food', ...O('none', { finish: { rough: 0.04 } }), colors: ['#2ec4f1'], material: 'rubber' },
  sprinkles: { label: 'Sprinkle donut', cat: 'food', ...O('confetti', { pat: { scale: 7, twist: 0 }, finish: { rough: 0.4 } }), colors: ['#ff9ccf'], material: 'wood' },
  orange: { label: 'Orange', cat: 'food', ...O('speckles', { pat: { scale: 14, mix: 0.25 }, finish: { rough: 0.45 } }), colors: ['#ff9a1f', '#d86a0a'], material: 'rubber' },
  mint: { label: 'Mint swirl', cat: 'food', ...O('spiral', { pat: { scale: 4 }, finish: { rough: 0.1 } }), colors: ['#ffffff', '#3ccf9e'], material: 'glass' },
  // bricks
  bricks: { label: 'Rainbow bricks', cat: 'bricks', type: 'bricks', bricks: { mode: 'layers', n: 5, studs: true }, colors: ['#e3000b', '#ffd500', '#0090ff'], material: 'brick', size: 'mini' },
  brickmix: { label: 'Brick mix', cat: 'bricks', type: 'bricks', bricks: { mode: 'random', n: 5, studs: true }, colors: ['#e3000b', '#ffd500', '#0090ff'], material: 'brick', size: 'mini' },
  brickheart: { label: 'Brick heart', cat: 'bricks', type: 'bricks', bricks: { mode: 'heart', n: 6, studs: true }, colors: ['#ffd1e6', '#e3000b'], material: 'brick', size: 'small' },
  bricksmile: { label: 'Brick smile', cat: 'bricks', type: 'bricks', bricks: { mode: 'smiley', n: 6, studs: true }, colors: ['#ffd500', '#141418'], material: 'brick', size: 'small' },
  brickstar: { label: 'Brick star', cat: 'bricks', type: 'bricks', bricks: { mode: 'star', n: 6, studs: true }, colors: ['#0055bf', '#ffd500'], material: 'brick', size: 'small' },
  brickstripes: { label: 'Brick stripes', cat: 'bricks', type: 'bricks', bricks: { mode: 'stripes', n: 5, studs: true }, colors: ['#00a650', '#ffffff', '#0090ff'], material: 'brick', size: 'mini' },
  brickchecks: { label: 'Brick checks', cat: 'bricks', type: 'bricks', bricks: { mode: 'checker', n: 5, studs: false }, colors: ['#141418', '#ffffff'], material: 'brick', size: 'mini' },
  // oddballs: their own shapes, each racing its own way
  mirrorball: { label: 'Disco ball', cat: 'odd', ...D('disco'), colors: ['#dfe6ee'], material: 'mirror', finish: { rough: 0.06 } },
  rainbowdisco: { label: 'Rainbow disco', cat: 'odd', ...D('disco', { style: 'rainbow', tiles: 12 }), colors: ['#ff4f9a'], material: 'mirror', finish: { rough: 0.06 } },
  jelly: { label: 'Jelly', cat: 'odd', ...D('jelly'), colors: ['#ff2d55'], material: 'jelly' },
  limejelly: { label: 'Lime jelly', cat: 'odd', ...D('jelly', { clear: 0.7, wobble: 1.3 }), colors: ['#6fdc3c'], material: 'jelly' },
  urchin: { label: 'Spiky', cat: 'odd', ...D('spiky'), colors: ['#7b3fbf', '#ffd23f'], material: 'spiky' },
  pompom: { label: 'Pom-pom', cat: 'odd', ...D('spiky', { style: 'fluff', n: 150 }), colors: ['#ff9ccf', '#ffffff'], material: 'fluff' },
  hamster: { label: 'Hamster ball', cat: 'odd', ...D('hamster'), colors: ['#e9a35b', '#2ec4f1'], material: 'hamster' },
  bunnyball: { label: 'Bunny ball', cat: 'odd', ...D('hamster', { critter: 'bunny' }), colors: ['#eeeae4', '#ff7eb6'], material: 'hamster' },
  chickball: { label: 'Chick ball', cat: 'odd', ...D('hamster', { critter: 'chick' }), colors: ['#ffd23f', '#3ccf6e'], material: 'hamster' },
  bandball: { label: 'Band ball', cat: 'odd', ...D('bands'), colors: ['#ff4d5e', '#ffd23f', '#3ccf6e', '#2fb8ff', '#b05cff', '#ff8a3d'], material: 'bands' },
  d20: { label: 'Lucky dice', cat: 'odd', ...D('dice'), colors: ['#7b3fbf', '#ffffff'], material: 'dice' },
};

export const SKIN_ORDER = Object.keys(SKINS);

const DEFAULT_FINISH = { rough: 0.22, metal: 0, pearl: 0, frost: 0, glitter: 0, glow: 0, glitterColor: '#ffffff', glowColor: '#ffffff' };

// the namer reads a skin's family (space, sports, critters...)
setSkinFamilies(Object.fromEntries(Object.entries(SKINS).map(([k, v]) => [k, v.cat])));

// a fresh design from a skin
export function fromSkin(skinId, extra = {}, seed = Math.random()) {
  const sk = SKINS[skinId] || SKINS.clearie;
  const rng = new RNG('m:' + seed + skinId);
  const colors = (sk.colors || ['#ffffff']).slice();
  while (colors.length < 6) colors.push(colors.length === 1 ? '#ffffff' : colors[colors.length - 1]);
  const grad = sk.grad
    ? { kind: sk.grad.kind, stops: sk.grad.stops.map(([c, p]) => ({ c, p })), dir: sk.grad.dir.slice(), spread: sk.grad.spread ?? 1 }
    : { kind: 'off', stops: [{ c: colors[0], p: 0 }, { c: colors[1], p: 1 }], dir: [0, 1, 0], spread: 1 };
  const def = {
    v: 2,
    id: extra.id || 'm' + Math.floor(rng.next() * 1e9).toString(36),
    name: extra.name || '',
    skin: skinId,
    type: sk.type,
    colors,
    tint: sk.tint || '#ffffff',
    grad,
    pat: sk.pat ? { ...sk.pat, cols: sk.pat.cols.slice() } : { id: 'none', scale: 6, twist: 0, mix: 1, cols: [1, 2, 3, 4] },
    inner: sk.inner ? { ...sk.inner } : { id: 'none', scale: 1.2, density: 1, twist: 0 },
    finish: { ...DEFAULT_FINISH, ...(sk.type === 'glass' ? { rough: 0 } : {}), ...(sk.finish || {}) },
    bricks: sk.bricks ? { ...sk.bricks } : { mode: 'layers', n: 5, studs: true },
    odd: sk.odd ? { ...sk.odd } : { kind: 'disco', ...ODD_DEFAULTS.disco },
    material: extra.material || sk.material || 'glass',
    size: extra.size || sk.size || 'std',
    trail: extra.trail || 'none',
    face: extra.face || 'none',
    seed: extra.seed ?? Math.floor(rng.next() * 1000),
    record: { races: 0, wins: 0, podiums: 0, best: null },
  };
  if (extra.colors) extra.colors.forEach((c, i) => (def.colors[i] = c));
  // a name that fits it (after the colours are final)
  if (!def.name) def.name = marbleName(def, rng);
  return def;
}

// old name kept: makeMarble(styleOrSkin, opts, seed)
export function makeMarble(style, opts = {}, seed = Math.random()) {
  const skin = SKINS[style] ? style : V1_TO_SKIN[style] || 'clearie';
  const d = fromSkin(skin, opts, seed);
  if (opts.knobs) applyV1Knobs(d, style, opts.knobs);
  return d;
}

// names that fit the marble: names/marbleNames.js. randomName() (no marble
// to go on) stays for old callers.
export function randomName(rng) {
  return marbleName({}, rng);
}

export function hslHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return '#' + f(0) + f(8) + f(4);
}

// harmonious random colours: a hue family plus a pop
function randomColors(rng) {
  const h0 = rng.next();
  const mode = rng.weighted({ analog: 3, comp: 2, triad: 2, mono: 1, wild: 2 });
  const hues = mode === 'analog' ? [h0, h0 + 0.08, h0 - 0.08, h0 + 0.16] : mode === 'comp' ? [h0, h0 + 0.5, h0 + 0.06, h0 + 0.56] : mode === 'triad' ? [h0, h0 + 0.333, h0 + 0.667, h0 + 0.1] : mode === 'mono' ? [h0, h0, h0, h0] : [rng.next(), rng.next(), rng.next(), rng.next()];
  return hues.map((h, i) => hslHex(((h % 1) + 1) % 1, mode === 'mono' ? 0.75 : rng.float(0.65, 0.95), mode === 'mono' ? 0.3 + i * 0.15 : rng.float(0.45, 0.62))).concat(['#ffffff', '#141a3c']);
}

const KEEP_COLORS = new Set(['mirrorball', 'rainbowdisco', 'hamster', 'bunnyball', 'chickball', 'bandball', 'ink', 'opal', 'earth', 'gasgiant', 'mars', 'moonball', 'football', 'basketball', 'tennis', 'baseball', 'eightball', 'beachball', 'panda', 'watermelon', 'pumpkin', 'chrome', 'gold', 'rosegold', 'copper', 'brushed', 'titanium', 'snowglobe', 'rainbowbands', 'shells', 'frosted', 'wood', 'agate', 'bricks', 'brickmix', 'eyeball', 'ladybug', 'bee', 'tiger', 'orange', 'sunball', 'moon']);

// A surprising random marble (fills the field; "Surprise me").
// taken: names already in the field, so nobody shares one
export function randomMarble(seed, taken = null) {
  const rng = new RNG('rand:' + seed);
  const cat = rng.weighted({ glass: 9, painted: 7, metal: 3, shine: 3, stone: 2, space: 3, sports: 2, critters: 4, food: 2, bricks: 3, odd: 4 });
  const skin = rng.pick(SKIN_ORDER.filter((k) => SKINS[k].cat === cat));
  const d = fromSkin(skin, {}, seed);
  if (!KEEP_COLORS.has(skin) && rng.chance(0.75)) {
    const cs = randomColors(rng);
    for (let i = 0; i < 6; i++) d.colors[i] = cs[i];
    if (d.type === 'glass' && rng.chance(0.4)) d.tint = hslHex(rng.next(), 0.5, 0.88);
  }
  if (d.type === 'opaque' && skin === 'bright' && rng.chance(0.6)) {
    d.grad = { kind: rng.pick(['linear', 'radial', 'spiral']), stops: [{ c: d.colors[0], p: 0 }, { c: d.colors[1], p: 0.55 }, { c: d.colors[2], p: 1 }], dir: norm([rng.float(-1, 1), 1, rng.float(-1, 1)]), spread: rng.float(0.7, 1.3) };
  }
  if (d.type === 'opaque' && cat === 'painted' && rng.chance(0.2)) d.finish.pearl = rng.float(0.3, 1);
  if (d.type === 'opaque' && cat === 'painted' && rng.chance(0.15)) d.finish.glitter = rng.float(0.4, 1);
  d.size = d.type === 'bricks' ? rng.pick(['mini', 'mini', 'small']) : d.type === 'odd' ? rng.pick(['std', 'std', 'small', 'big']) : rng.pick(['std', 'std', 'std', 'small', 'big', 'big', 'mini', 'mega']);
  if (d.type === 'bricks') d.bricks.n = rng.int(4, 6);
  // now and then a face, or a trail
  if (rng.chance(0.22)) d.face = rng.pick(['googly', 'googly', 'happy', 'cool', 'fierce', 'silly']);
  if (rng.chance(0.2)) d.trail = rng.pick(['sparkles', 'rainbow', 'fire', 'bubbles', 'hearts']);
  // named for how it finally looks (its colours and size changed above)
  d.name = marbleName(d, rng, taken);
  return d;
}

function norm(v) {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
}

// ---- v1 designs (style-based) keep working ----------------------------------
const V1_TO_SKIN = { ink: 'ink', catseye: 'catseye', swirl: 'swirl', galaxy: 'galaxy', lava: 'lava', opal: 'opal', clear: 'clearie', figure: 'heart', solid: 'bright', confetti: 'confetti', pearl: 'pearl', steel: 'chrome', agate: 'agate', planet: 'earth', eye: 'eyeball', wood: 'wood', candy: 'candy', disco: 'disco', voxel: 'bricks' };

function applyV1Knobs(d, style, k) {
  if (style === 'planet') d.pat.id = ['earth', 'giant', 'rocky', 'moon'][Math.round(k.p0 || 0)] || 'earth';
  if (style === 'figure') d.inner.twist = Math.round(k.p0 || 0);
  if (style === 'voxel') {
    d.bricks.mode = ['layers', 'random', 'stripes'][Math.round(k.p0 || 0)] || 'layers';
    d.bricks.n = Math.round(k.p1 || 5);
  }
}

export function upgradeDef(d) {
  if (!d || d.v === 2) return d;
  const style = d.style || 'clear';
  const skin = V1_TO_SKIN[style] || 'clearie';
  const n = fromSkin(skin, { id: d.id, name: d.name, size: d.size, material: d.material, seed: d.seed }, d.seed);
  if (Array.isArray(d.colors)) {
    if (style === 'candy') {
      n.colors[0] = d.colors[1] || '#ffffff';
      n.colors[1] = d.colors[0];
    } else if (style !== 'ink' && style !== 'planet' && style !== 'opal') d.colors.forEach((c, i) => (n.colors[i] = c));
  }
  if (d.tint) n.tint = d.tint;
  applyV1Knobs(n, style, d.knobs || {});
  n.record = d.record || n.record;
  return n;
}

// what a design looks like from far away (strip dots)
export function swatchOf(d) {
  if (d.type === 'odd') {
    const k = d.odd?.kind;
    if (k === 'disco') return d.odd.style === 'rainbow' ? 'conic-gradient(#ff4d5e, #ffd23f, #3ccf6e, #2fb8ff, #b05cff, #ff4d5e)' : 'radial-gradient(circle at 40% 35%, #ffffff 0 12%, #c9d1dc 35%, #59606c 100%)';
    if (k === 'bands') return `conic-gradient(${d.colors.slice(0, 5).join(', ')}, ${d.colors[0]})`;
    if (k === 'hamster') return `radial-gradient(circle at 50% 60%, ${d.colors[0]} 0 38%, #e8f4ff 42%)`;
  }
  if (d.skin === 'ink' || d.inner?.id === 'shells' || d.pat?.id === 'rainbow' || d.grad?.kind === 'rainbow') return 'conic-gradient(#ff4d5e, #ffd23f, #3ccf6e, #2fb8ff, #b05cff, #ff4d5e)';
  if (d.type === 'bricks' && (d.bricks.mode === 'layers' || d.bricks.mode === 'random')) return 'conic-gradient(#e3000b 0 25%, #ffd500 0 50%, #00a650 0 75%, #0090ff 0)';
  if (d.type === 'glass' && d.inner?.id !== 'none') return `radial-gradient(circle at 40% 35%, #ffffff 0 12%, ${d.colors[0]} 40%, ${d.tint} 100%)`;
  return d.colors[0];
}

// Uniform values for the shader
export function shaderParams(d) {
  const f = { ...DEFAULT_FINISH, ...(d.finish || {}) };
  const stops = (d.grad?.stops || []).slice(0, 5);
  return {
    type: d.type === 'glass' ? 1 : 0,
    colors: d.colors,
    tint: d.tint || '#ffffff',
    grad: [GRAD_ID[d.grad?.kind] || 0, Math.max(2, stops.length), d.grad?.spread ?? 1, 0],
    gradDir: d.grad?.dir || [0, 1, 0],
    gradC: stops.map((s) => s.c),
    gradP: stops.map((s) => s.p),
    pat: [PATTERNS[d.pat?.id] || 0, d.pat?.scale ?? 6, d.pat?.twist ?? 0, d.pat?.mix ?? 1],
    patCols: d.pat?.cols || [1, 2, 3, 4],
    inner: [INTERIORS[d.inner?.id] || 0, d.inner?.scale ?? 1.2, d.inner?.density ?? 1, d.inner?.twist ?? 0],
    fin: [f.rough, f.metal, f.pearl, f.frost],
    fin2: [f.glitter, f.glow, 0, 0],
    glitterColor: f.glitterColor,
    glowColor: f.glowColor,
    seed: (d.seed || 0) * 0.137,
  };
}
