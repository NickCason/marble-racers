// Track names: seeded, kid-sized, a little epic.
import { RNG } from '../rng.js';

const ADJ = [
  'Thunder', 'Rainbow', 'Crystal', 'Comet', 'Dragon', 'Bubblegum', 'Lightning', 'Galaxy', 'Volcano', 'Jellybean',
  'Starlight', 'Tornado', 'Moonbeam', 'Rocket', 'Glitter', 'Jungle', 'Frosty', 'Turbo', 'Cosmic', 'Sunny',
  'Whirlwind', 'Pirate', 'Dino', 'Neon', 'Marshmallow', 'Lava', 'Ocean', 'Mega', 'Sparkle', 'Zigzag',
  'Wobbly', 'Rumble', 'Shooting Star', 'Candy', 'Meteor', 'Twister', 'Blizzard', 'Firefly', 'Kaboom', 'Swirly',
];
const NOUN = [
  'Canyon', 'Falls', 'Spiral', 'Speedway', 'Mountain', 'Raceway', 'Run', 'Drop', 'Loop', 'Gulch',
  'Tower', 'Peak', 'Rapids', 'Express', 'Coaster', 'Chute', 'Valley', 'Ridge', 'Cliffs', 'Twister',
  'Grand Prix', 'Derby', 'Rally', 'Circuit', 'Plunge', 'Slide', 'Cascade', 'Cyclone', 'Gauntlet', 'Mayhem',
];

export function trackName(seed) {
  const r = new RNG('name:' + seed);
  let a = r.pick(ADJ);
  let n = r.pick(NOUN);
  if (a.split(' ').length + n.split(' ').length > 3) n = r.pick(NOUN.filter((x) => !x.includes(' ')));
  return `${a} ${n}`;
}
