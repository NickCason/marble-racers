// Track names built from what's on the track and where it is.
//
// Every feature (obstacle or segment) registers its words and at least three
// naming strategies that lean on them. A track picks a headline feature -
// weighted by how much it stands out (a loop more than a turn) and how many
// it has - sometimes a second one, then a strategy from the headliners', the
// scene's and the general ones, weighted toward the headliners, and fills it
// in: "Loopy Lagoon Speedway", "The Gooey Gauntlet", "Frosty Corkscrew",
// "Smash & Splash", "Cosmic Plunge Rally", "Spiral of Moonbase".
//
// Adding an obstacle: add an entry to FEATURES with words and 3+ strategies;
// the generator's step type is the key. (A test checks every entry has 3.)
//
// Template slots: {adj} {noun} {verb} of the headline feature, {adj2}
// {noun2} of the second one, {s.adj} {s.noun} of the scene, {track} (a
// track noun fitting the length), {busy} (when the track is packed).

import { RNG } from '../rng.js';
import { weightedPick } from './words.js';

export const FEATURES = {
  helix: {
    prominence: 2,
    adj: ['Spinning', 'Swirly', 'Dizzy', 'Twirly', 'Whirling'],
    noun: ['Spiral', 'Corkscrew', 'Twister', 'Whirl', 'Cyclone', 'Vortex'],
    verb: ['Spin', 'Twirl', 'Whirl'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} of {s.of}' },
      { w: 1, t: '{verb}-and-Go {track}' },
    ],
  },
  dive: {
    prominence: 1.2,
    adj: ['Steep', 'Breakneck', 'Daring', 'Nosediving'],
    noun: ['Plunge', 'Dive', 'Swoop', 'Nosedive'],
    verb: ['Plunge', 'Swoop', 'Dive'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{adj} {noun} {track}' },
      { w: 2, t: '{noun} {track}' },
    ],
  },
  rollers: {
    prominence: 1.5,
    adj: ['Bumpy', 'Rumbly', 'Wobbly', 'Jiggly'],
    noun: ['Bumps', 'Rollers', 'Rumble', 'Ripples', 'Washboard'],
    verb: ['Rumble', 'Bump', 'Jiggle'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.noun} {noun}' },
      { w: 2, t: 'The {adj} {noun}' },
    ],
  },
  loop: {
    prominence: 5,
    adj: ['Loopy', 'Upside-Down', 'Topsy-Turvy', 'Flip-Flop', 'Head-Over-Heels'],
    noun: ['Loop', 'Loop-de-Loop', 'Hoop', 'Corkscrew'],
    verb: ['Flip', 'Loop', 'Somersault'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {adj} {s.noun}' },
      { w: 2, t: '{s.noun} Loop-de-Loop' },
      { w: 1, t: '{verb}-Flop {track}' },
    ],
  },
  jump: {
    prominence: 4,
    adj: ['Flying', 'Leaping', 'Soaring', 'Sky-High', 'Airborne'],
    noun: ['Leap', 'Launch', 'Sky-Hop', 'Big Air', 'Jump'],
    verb: ['Leap', 'Fly', 'Launch', 'Hop'],
    strategies: [
      { w: 3, t: '{adj} {s.noun}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} of {s.of}' },
      { w: 1, t: '{verb} {s.noun} {track}' },
    ],
  },
  funnel: {
    prominence: 3,
    adj: ['Whirling', 'Swirling', 'Spinning', 'Swirly'],
    noun: ['Whirlpool', 'Funnel', 'Vortex', 'Drain', 'Swirl'],
    verb: ['Swirl', 'Whirl', 'Spin'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {adj} {noun}' },
      { w: 2, t: '{noun} {track}' },
      { w: 1, t: '{s.noun} {noun}' },
    ],
  },
  plinko: {
    prominence: 4,
    adj: ['Pinball', 'Bonkers', 'Clattering', 'Pinging', 'Ricochet'],
    noun: ['Pinball', 'Pegboard', 'Pinfall', 'Pachinko', 'Pinball Palace'],
    verb: ['Ping', 'Clatter', 'Bounce'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.adj} {noun}' },
      { w: 2, t: 'Ping-Pong {s.noun}' },
      { w: 1, t: 'The {noun} of {s.of}' },
    ],
  },
  drop: {
    prominence: 3,
    adj: ['Sheer', 'Dizzy', 'Daredevil', 'Plummeting'],
    noun: ['Drop', 'Cliff', 'Waterfall', 'Freefall', 'Plummet'],
    verb: ['Drop', 'Plummet', 'Tumble'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{adj} {noun} {track}' },
      { w: 2, t: '{s.noun} {noun}' },
    ],
  },
  bumpers: {
    prominence: 3,
    adj: ['Bouncy', 'Boinging', 'Rebounding', 'Springy'],
    noun: ['Bumpers', 'Boing', 'Ricochet', 'Rebound', 'Pinball Alley'],
    verb: ['Boing', 'Bounce', 'Bonk'],
    strategies: [
      { w: 3, t: '{adj} {s.noun}' },
      { w: 2, t: '{noun} {track}' },
      { w: 2, t: '{verb}-{verb} {track}' },
      { w: 1, t: 'The {adj} {noun}' },
    ],
  },
  paddles: {
    prominence: 3,
    adj: ['Spinning', 'Windy', 'Whirling', 'Flapping'],
    noun: ['Windmills', 'Whirligig', 'Spinners', 'Mill', 'Paddlewheel'],
    verb: ['Whirl', 'Spin', 'Flap'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} {track}' },
      { w: 2, t: 'The {adj} {s.noun}' },
    ],
  },
  boost: {
    prominence: 2,
    adj: ['Turbo', 'Rocket', 'Zooming', 'Supercharged'],
    noun: ['Boost', 'Turbo', 'Afterburner', 'Zoom'],
    verb: ['Zoom', 'Whoosh', 'Blast'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.adj} {noun}' },
      { w: 2, t: '{verb} {s.noun}' },
    ],
  },
  tumbler: {
    prominence: 3,
    adj: ['Tumbling', 'Spinning', 'Rolling', 'Dizzy'],
    noun: ['Tumbler', 'Barrel', 'Spin Cycle', 'Drum'],
    verb: ['Tumble', 'Roll', 'Spin'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {noun} of {s.of}' },
    ],
  },
  rails: {
    prominence: 2,
    adj: ['Tightrope', 'Balancing', 'Railroad', 'Wiry'],
    noun: ['Rails', 'Tightrope', 'Railway', 'Wire'],
    verb: ['Balance', 'Glide', 'Slide'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{adj} {track}' },
      { w: 2, t: '{noun} to {s.of}' },
    ],
  },
  regroup: {
    prominence: 4,
    adj: ['Stop-and-Go', 'Red-Light', 'Green-Light', 'Traffic'],
    noun: ['Red Light', 'Traffic Jam', 'Stoplight', 'Gridlock'],
    verb: ['Stop', 'Wait', 'Go'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.adj} {noun}' },
      { w: 2, t: '{s.adj} Stoplight {track}' },
      { w: 1, t: '{verb}-{verb2} {s.noun}' },
    ],
  },
  hammers: {
    prominence: 4,
    adj: ['Smashing', 'Wrecking', 'Swinging', 'Walloping', 'Crashing'],
    noun: ['Wrecking Ball', 'Smash', 'Demolition', 'Wallop', 'Crunch'],
    verb: ['Smash', 'Wallop', 'Whack', 'Bonk'],
    strategies: [
      { w: 3, t: '{adj} {s.noun}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} {track}' },
      { w: 1, t: '{verb} & {verb2}' },
    ],
  },
  // obstacles coming next register here too
  slime: {
    prominence: 5,
    adj: ['Slimy', 'Gooey', 'Gloopy', 'Oozy', 'Sticky'],
    noun: ['Slime', 'Goo', 'Gloop', 'Ooze', 'Swamp', 'Sludge'],
    verb: ['Gloop', 'Ooze', 'Squelch', 'Blorp'],
    strategies: [
      { w: 3, t: 'The {adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} {s.noun}' },
      { w: 1, t: '{verb}-a-{noun}' },
    ],
  },
  kickback: {
    prominence: 5,
    adj: ['Knockout', 'Punchy', 'Boxing', 'Walloping', 'Sock-It'],
    noun: ['Knockout', 'Punch', 'Uppercut', 'Haymaker', 'Boxing Glove'],
    verb: ['Punch', 'Pow', 'Biff', 'Bop'],
    strategies: [
      { w: 3, t: 'The {adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} {s.noun}' },
      { w: 1, t: '{verb}! {verb2}! {track}' },
    ],
  },
  cannon: {
    prominence: 5,
    adj: ['Cannonball', 'Booming', 'Blasting', 'Sky-High', 'Kaboom'],
    noun: ['Cannon', 'Cannonball', 'Blast-Off', 'Kaboom', 'Big Bang'],
    verb: ['Boom', 'Blast', 'Launch', 'Kaboom'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {noun} of {s.of}' },
      { w: 1, t: '{verb}-{verb2} {s.noun}' },
    ],
  },
  whirlpool: {
    prominence: 4,
    adj: ['Swirling', 'Whirlpool', 'Round-and-Round', 'Spinning', 'Eddying'],
    noun: ['Whirlpool', 'Maelstrom', 'Swirl', 'Eddy', 'Merry-Go-Round'],
    verb: ['Swirl', 'Whirl', 'Spin'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {adj} {track}' },
      { w: 2, t: '{noun} of {s.of}' },
    ],
  },
  seesaw: {
    prominence: 4,
    adj: ['Seesaw', 'Teetering', 'Tippy', 'Wobbly', 'Up-and-Down'],
    noun: ['Seesaw', 'Teeter-Totter', 'Tipping Point', 'Balance Beam'],
    verb: ['Tip', 'Teeter', 'Totter', 'Wobble'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {adj} {track}' },
      { w: 2, t: '{verb}-{verb2} {track}' },
    ],
  },
  trampoline: {
    prominence: 4,
    adj: ['Bouncy', 'Springy', 'Boing-Boing', 'Hoppity', 'Trampoline'],
    noun: ['Trampoline', 'Bounce House', 'Springboard', 'Boing', 'Hop'],
    verb: ['Boing', 'Bounce', 'Spring', 'Hop'],
    strategies: [
      { w: 3, t: 'The {adj} {track}' },
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: '{verb}-a-{verb2} {s.noun}' },
    ],
  },
  board: {
    prominence: 4,
    adj: ['Tricky', 'Twisty', 'Mazy', 'Wiggly', 'Hoppy'],
    noun: ['Playfield', 'Obstacle Course', 'Maze', 'Pinfield', 'Funhouse'],
    verb: ['Zigzag', 'Weave', 'Hop', 'Dodge'],
    strategies: [
      { w: 3, t: '{s.adj} {noun}' },
      { w: 2, t: 'The {adj} {s.noun}' },
      { w: 2, t: '{noun} {track}' },
      { w: 1, t: '{verb}-and-{verb2} {track}' },
    ],
  },
  sbend: {
    prominence: 0.5,
    adj: ['Wiggly', 'Snaky', 'Zigzag', 'Slithery'],
    noun: ['Snake', 'Wiggle', 'Slalom', 'Squiggle'],
    verb: ['Wiggle', 'Weave', 'Slither'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.adj} {noun}' },
      { w: 2, t: '{noun} {s.noun}' },
    ],
  },
  turn: {
    prominence: 0.3,
    adj: ['Curvy', 'Swervy', 'Bendy'],
    noun: ['Bend', 'Swerve', 'Curve'],
    verb: ['Swerve', 'Curve', 'Lean'],
    strategies: [
      { w: 3, t: '{adj} {track}' },
      { w: 2, t: '{s.noun} {noun}' },
      { w: 2, t: '{s.adj} {noun}' },
    ],
  },
  run: {
    prominence: 0.2,
    adj: ['Straight', 'Speedy', 'Rapid'],
    noun: ['Run', 'Sprint', 'Straight'],
    verb: ['Zoom', 'Race', 'Rush'],
    strategies: [
      { w: 3, t: '{s.adj} {track}' },
      { w: 2, t: '{adj} {s.noun}' },
      { w: 2, t: '{s.noun} {noun}' },
    ],
  },
};

export const SCENE_WORDS = {
  meadow: { adj: ['Meadow', 'Clover', 'Buttercup', 'Breezy', 'Daisy', 'Bumblebee', 'Sunny'], noun: ['Meadow', 'Hills', 'Valley', 'Garden', 'Clover Hill', 'Daisy Dell'] },
  beach: { adj: ['Sunny', 'Sandy', 'Salty', 'Tropical', 'Coral', 'Seaside'], noun: ['Beach', 'Lagoon', 'Island', 'Bay', 'Shore', 'Reef'] },
  snow: { adj: ['Frosty', 'Snowy', 'Icy', 'Polar', 'Glacier', 'Chilly'], noun: ['Glacier', 'Igloo', 'Snowdrift', 'Tundra', 'Ice Palace', 'Peak'] },
  space: { adj: ['Cosmic', 'Lunar', 'Orbital', 'Starry', 'Galactic', 'Rocket'], noun: ['Moonbase', 'Crater', 'Galaxy', 'Orbit', 'Nebula', 'Asteroid'] },
  candy: { adj: ['Sugar', 'Candy', 'Gumdrop', 'Lollipop', 'Sweet', 'Sprinkle'], noun: ['Sweet Shop', 'Lollipop Lane', 'Gumdrop Hill', 'Fudge Falls', 'Candy Town', 'Jellybean'] },
  desert: { adj: ['Dusty', 'Cactus', 'Canyon', 'Sunbaked', 'Tumbleweed', 'Mirage'], noun: ['Canyon', 'Mesa', 'Dunes', 'Gulch', 'Oasis', 'Badlands'] },
  volcano: { adj: ['Lava', 'Molten', 'Smoky', 'Ember', 'Fiery', 'Sooty', 'Rumbling'], noun: ['Volcano', 'Crater', 'Lava Flow', 'Magma Pit', 'Ash Fields', 'Fire Mountain'] },
};

// named places don't take "the"
const PROPER = new Set(['Clover Hill', 'Daisy Dell', 'Moonbase', 'Lollipop Lane', 'Gumdrop Hill', 'Fudge Falls', 'Candy Town', 'Jellybean', 'Ice Palace', 'Fire Mountain']);

const TRACK_NOUNS = {
  short: ['Dash', 'Sprint', 'Zip', 'Scramble', 'Scurry', 'Hop'],
  medium: ['Speedway', 'Raceway', 'Run', 'Rally', 'Grand Prix', 'Circuit', 'Derby', 'Express', 'Cup', 'Classic', 'Showdown', 'Challenge'],
  long: ['Marathon', 'Odyssey', 'Mega-Run', 'Epic', 'Grand Tour', 'Expedition', 'Gauntlet'],
};
const BUSY = ['Mayhem', 'Madness', 'Gauntlet', 'Frenzy', 'Free-for-All'];

// with two headliners
const PAIR_STRATEGIES = [
  { w: 3, t: '{adj} {noun2}' },
  { w: 2, t: '{noun} & {noun2}' },
  { w: 2, t: '{verb}-{verb2} {track}' },
  { w: 1, t: '{adj} {adj2} {track}' },
];
// the scene on its own, and anything goes
const SCENE_STRATEGIES = [
  { w: 2, t: '{s.adj} {track}' },
  { w: 2, t: '{s.noun} {track}' },
  { w: 1, t: '{s.adj} {s.noun} {track}' },
];
const GENERAL_STRATEGIES = [
  { w: 1, t: '{s.noun} {busy}' },
  { w: 1, t: 'The Great {s.noun} {track}' },
  { w: 1, t: '{adj} {s.noun} {busy}' },
];

// info: { features: {type: count}, scene, length }
export function trackName(seed, info = {}) {
  const r = new RNG('name:' + seed);
  const scene = SCENE_WORDS[info.scene] || SCENE_WORDS.meadow;
  const len = TRACK_NOUNS[info.length] ? info.length : 'medium';
  const feats = Object.entries(info.features || {})
    .filter(([k, n]) => FEATURES[k] && n > 0)
    .map(([k, n]) => ({ k, f: FEATURES[k], w: FEATURES[k].prominence * Math.sqrt(n) }));
  const specials = feats.filter((x) => x.f.prominence >= 3).length;
  for (let tryN = 0; tryN < 30; tryN++) {
    const head = feats.length ? weightedPick(feats, r) : { k: 'run', f: FEATURES.run, w: 1 };
    const rest = feats.filter((x) => x.k !== head.k);
    const second = rest.length && r.chance(0.5) ? weightedPick(rest, r) : null;
    // strategies, leaning on the headliners
    const pool = [];
    for (const s of head.f.strategies) pool.push({ ...s, w: s.w * (1 + head.f.prominence * 0.5) });
    if (second) for (const s of PAIR_STRATEGIES) pool.push({ ...s, w: s.w * 1.2, pair: true });
    for (const s of SCENE_STRATEGIES) pool.push({ ...s, w: s.w * 0.8 });
    if (specials >= 4) for (const s of GENERAL_STRATEGIES) pool.push({ ...s, w: s.w });
    const st = weightedPick(pool, r);
    const f2 = second ? second.f : head.f;
    const words = {
      adj: r.pick(head.f.adj),
      noun: r.pick(head.f.noun),
      verb: r.pick(head.f.verb),
      adj2: r.pick(f2.adj),
      noun2: r.pick(f2.noun),
      verb2: r.pick(f2.verb),
      's.adj': r.pick(scene.adj),
      's.noun': r.pick(scene.noun),
      's.of': '',
      track: r.pick(TRACK_NOUNS[len]),
      busy: r.pick(BUSY),
    };
    words['s.of'] = PROPER.has(words['s.noun']) ? words['s.noun'] : 'the ' + words['s.noun'];
    // a pair needs two different features' words
    if (st.pair && (words.noun === words.noun2 || words.adj === words.adj2)) continue;
    if (/\{verb2\}/.test(st.t) && words.verb === words.verb2) {
      const other = f2.verb.filter((v) => v !== words.verb);
      if (!other.length) continue;
      words.verb2 = r.pick(other);
    }
    let name = st.t.replace(/\{([a-z.0-9]+)\}/g, (_, k) => words[k] ?? '');
    name = name.replace(/\s+/g, ' ').trim();
    // no word twice ("Spiral Spiral"), not too long for the screen
    const ws = name.toLowerCase().split(/[\s-]+/);
    if (new Set(ws).size < ws.length) continue;
    if (name.length > 26) continue;
    return name;
  }
  return `${r.pick(scene.adj)} ${r.pick(TRACK_NOUNS[len])}`;
}
