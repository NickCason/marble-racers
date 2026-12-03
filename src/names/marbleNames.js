// Marble names that fit the marble. Everything about it - its colour (read
// from the actual hue), what it's made of, its size, pattern or the thing
// inside it, its finish, its family and skin - feeds weighted word pools,
// and one of a dozen naming strategies builds a name from them: "Glassy
// Comet", "Captain Magma", "Bouncy Bubblegum", "Glitterbolt", "Ruby the
// Brave", "Roly Poly", "Lil Ember", "The Wobbler", "Magma 3000"...
//
// marbleName(def, rng, taken) - taken: a Set of names already in use (the
// field, the bag) so a race never has two of the same.

import { RNG } from '../rng.js';
import { pool, add, pickFrom, weightedPick, joinOK } from './words.js';

// ---------------------------------------------------------------- colour
// words by hue family: adjectives, nouns, and short prefixes for compounds
const COLOUR = {
  red: { adj: ['Rosy', 'Cherry', 'Fiery', 'Scarlet', 'Ruby'], noun: ['Ruby', 'Cherry', 'Strawberry', 'Ember', 'Poppy'], pre: ['Ruby', 'Cherry', 'Berry', 'Fire'] },
  orange: { adj: ['Tangy', 'Toasty', 'Sunset', 'Zesty'], noun: ['Tangerine', 'Pumpkin', 'Marmalade', 'Apricot', 'Clementine'], pre: ['Tango', 'Mango', 'Peach', 'Sunset'] },
  yellow: { adj: ['Sunny', 'Golden', 'Lemony', 'Buttery'], noun: ['Lemon', 'Sunshine', 'Buttercup', 'Banana', 'Dandelion'], pre: ['Sun', 'Lemon', 'Honey', 'Butter'] },
  lime: { adj: ['Zesty', 'Limey', 'Zingy'], noun: ['Lime', 'Kiwi', 'Pickle', 'Sprout', 'Gecko'], pre: ['Lime', 'Zest', 'Kiwi'] },
  green: { adj: ['Minty', 'Leafy', 'Emerald', 'Froggy', 'Jungle'], noun: ['Clover', 'Emerald', 'Pickle', 'Shamrock', 'Moss', 'Froggy'], pre: ['Mint', 'Leaf', 'Moss', 'Frog'] },
  teal: { adj: ['Lagoon', 'Aqua', 'Seaside'], noun: ['Lagoon', 'Mermaid', 'Reef', 'Aqua'], pre: ['Aqua', 'Reef', 'Wave'] },
  sky: { adj: ['Breezy', 'Sky-High', 'Icy', 'Cloudy'], noun: ['Skye', 'Breeze', 'Bluebird', 'Cloud'], pre: ['Sky', 'Cloud', 'Breeze'] },
  blue: { adj: ['Blue', 'Cobalt', 'Ocean', 'Sapphire'], noun: ['Sapphire', 'Blueberry', 'Ocean', 'Bluey', 'Splash'], pre: ['Blue', 'Berry', 'Ocean', 'Splash'] },
  purple: { adj: ['Grape', 'Royal', 'Violet', 'Plum'], noun: ['Violet', 'Plum', 'Grape', 'Lilac', 'Jelly'], pre: ['Grape', 'Plum', 'Jelly'] },
  pink: { adj: ['Bubblegum', 'Rosy', 'Flamingo', 'Candy'], noun: ['Bubblegum', 'Flamingo', 'Peony', 'Rosie', 'Candyfloss'], pre: ['Bubble', 'Rose', 'Candy'] },
  white: { adj: ['Snowy', 'Frosty', 'Pearly', 'Cloudy'], noun: ['Snowball', 'Pearl', 'Marshmallow', 'Snowflake', 'Cloud'], pre: ['Snow', 'Frost', 'Pearl'] },
  black: { adj: ['Shadow', 'Midnight', 'Inky', 'Stealthy'], noun: ['Shadow', 'Midnight', 'Onyx', 'Panther', 'Licorice'], pre: ['Night', 'Shadow', 'Ink'] },
  grey: { adj: ['Misty', 'Silver', 'Stormy', 'Smoky'], noun: ['Pebble', 'Smokey', 'Storm', 'Silver', 'Mist'], pre: ['Storm', 'Mist', 'Silver'] },
  brown: { adj: ['Toasty', 'Cocoa', 'Nutty'], noun: ['Cocoa', 'Toffee', 'Biscuit', 'Hazel', 'Acorn'], pre: ['Cocoa', 'Toffee', 'Nut'] },
};

function hexHSL(hex) {
  const n = parseInt(String(hex || '#888888').slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h * 360, s, l];
}
export function colourFamily(hex) {
  const [h, s, l] = hexHSL(hex);
  if (l > 0.88 || (s < 0.15 && l > 0.7)) return 'white';
  if (l < 0.14) return 'black';
  if (s < 0.18) return 'grey';
  if (h >= 15 && h < 45 && l < 0.35) return 'brown';
  if (h < 12 || h >= 345) return l > 0.75 ? 'pink' : 'red';
  if (h < 40) return 'orange';
  if (h < 66) return 'yellow';
  if (h < 95) return 'lime';
  if (h < 155) return 'green';
  if (h < 185) return 'teal';
  if (h < 205) return 'sky';
  if (h < 250) return 'blue';
  if (h < 295) return 'purple';
  return 'pink';
}

// ---------------------------------------------------------------- made of
const MATERIAL = {
  glass: { adj: ['Glassy', 'Crystal', 'Clear', 'Gleaming'], noun: ['Crystal', 'Prism', 'Gem', 'Jewel', 'Droplet'], pre: ['Glass', 'Gem', 'Crystal'] },
  crystal: { adj: ['Crystal', 'Sparkly', 'Gleaming'], noun: ['Prism', 'Diamond', 'Crystal', 'Gem'], pre: ['Prism', 'Gem'] },
  steel: { adj: ['Steely', 'Iron', 'Mighty', 'Chrome'], noun: ['Bolt', 'Anvil', 'Cannonball', 'Robot', 'Titan'], pre: ['Steel', 'Iron', 'Bolt'] },
  rubber: { adj: ['Bouncy', 'Squishy', 'Boingy', 'Springy'], noun: ['Boing', 'Bouncer', 'Pogo', 'Springer', 'Jelly'], pre: ['Boing', 'Bounce', 'Pogo'] },
  wood: { adj: ['Woody', 'Oaky', 'Nutty'], noun: ['Acorn', 'Twig', 'Timber', 'Conker'], pre: ['Oak', 'Acorn', 'Twig'] },
  stone: { adj: ['Rocky', 'Stony', 'Solid'], noun: ['Boulder', 'Pebble', 'Rocky', 'Granite', 'Cobble'], pre: ['Rock', 'Stone', 'Pebble'] },
  shell: { adj: ['Floaty', 'Bubbly', 'Feathery'], noun: ['Bubble', 'Puff', 'Feather', 'Balloon'], pre: ['Bubble', 'Puff', 'Float'] },
  brick: { adj: ['Blocky', 'Bricky', 'Stacky', 'Pixel'], noun: ['Blocks', 'Bricks', 'Builder', 'Pixel', 'Stacks'], pre: ['Block', 'Brick', 'Pixel'] },
  soccer: { adj: ['Kicky', 'Sporty', 'Speedy'], noun: ['Striker', 'Goal', 'Kickoff', 'Header'], pre: ['Kick', 'Goal'] },
  basketball: { adj: ['Bouncy', 'Sporty', 'Springy'], noun: ['Dunk', 'Swish', 'Hoops', 'Slam'], pre: ['Dunk', 'Hoop'] },
  tennis: { adj: ['Fuzzy', 'Zippy', 'Sporty'], noun: ['Ace', 'Volley', 'Deuce', 'Smash'], pre: ['Ace', 'Fuzz'] },
  baseball: { adj: ['Slugging', 'Sporty', 'Fast'], noun: ['Slugger', 'Homer', 'Curveball', 'Fastball'], pre: ['Slug', 'Pitch'] },
  billiard: { adj: ['Slick', 'Lucky', 'Sharp'], noun: ['Cue', 'Pocket', 'Break', 'Corner'], pre: ['Cue', 'Pool'] },
  golf: { adj: ['Dimply', 'Swingy', 'Lucky'], noun: ['Birdie', 'Eagle', 'Putt', 'Tee'], pre: ['Tee', 'Putt'] },
  volleyball: { adj: ['Spiky', 'Sandy', 'Sporty'], noun: ['Spike', 'Serve', 'Volley', 'Bump'], pre: ['Spike', 'Serve'] },
  bowling: { adj: ['Heavy', 'Rolling', 'Mighty'], noun: ['Strike', 'Spare', 'Pins', 'Alley'], pre: ['Strike', 'Pin'] },
  beach: { adj: ['Floaty', 'Beachy', 'Bobbly'], noun: ['Bobber', 'Splash', 'Breeze', 'Puff'], pre: ['Bob', 'Splash'] },
};

// ---------------------------------------------------------------- size
const SIZE = {
  mini: { title: ['Lil', 'Teeny', 'Baby', 'Tiny', 'Itty'], adj: ['Teeny', 'Tiny', 'Pocket'], noun: ['Peanut', 'Pip', 'Button', 'Peewee', 'Bean'] },
  small: { title: ['Lil', 'Little'], adj: ['Little', 'Pocket'], noun: ['Bean', 'Button', 'Sprout'] },
  big: { title: ['Big', 'Chunky'], adj: ['Big', 'Chunky', 'Hefty'], noun: ['Dumpling', 'Boulder', 'Tank'] },
  mega: { title: ['Mega', 'Mighty', 'King', 'Queen', 'Giant'], adj: ['Mega', 'Mighty', 'Giant', 'Colossal'], noun: ['Boulder', 'Giant', 'Titan', 'Mountain', 'Colossus'] },
};

// ---------------------------------------------------------------- patterns
const PATTERN = {
  stripes: { adj: ['Stripey', 'Stripy'], noun: ['Stripes', 'Zebra', 'Candy Cane'], pre: ['Stripe'] },
  rings: { adj: ['Ringy', 'Hoopy'], noun: ['Saturn', 'Hoops', 'Rings'], pre: ['Ring', 'Hoop'] },
  dots: { adj: ['Spotty', 'Dotty', 'Polka'], noun: ['Polka', 'Spots', 'Dots'], pre: ['Dot', 'Spot'] },
  checker: { adj: ['Checkered', 'Checky'], noun: ['Checkers', 'Chequer', 'Flag'], pre: ['Check'] },
  veins: { adj: ['Marbly', 'Swirly'], noun: ['Marble', 'Ripple'], pre: ['Vein', 'Ripple'] },
  camo: { adj: ['Sneaky', 'Hidden', 'Camo'], noun: ['Commando', 'Camo', 'Ranger'], pre: ['Camo', 'Sneak'] },
  confetti: { adj: ['Party', 'Confetti', 'Festive'], noun: ['Confetti', 'Party', 'Fiesta'], pre: ['Party', 'Fizz'] },
  stars: { adj: ['Starry', 'Twinkly', 'Stellar'], noun: ['Star', 'Twinkle', 'Comet', 'Starlight'], pre: ['Star', 'Twinkle'] },
  hearts: { adj: ['Lovely', 'Sweetheart', 'Lovey'], noun: ['Sweetheart', 'Valentine', 'Cupid'], pre: ['Love', 'Heart'] },
  zigzag: { adj: ['Zigzag', 'Zappy', 'Jagged'], noun: ['Zigzag', 'Zap', 'Zig'], pre: ['Zig', 'Zag'] },
  flames: { adj: ['Blazing', 'Fiery', 'Scorching', 'Flaming'], noun: ['Blaze', 'Fireball', 'Scorch', 'Inferno'], pre: ['Blaze', 'Flame', 'Fire'] },
  waves: { adj: ['Wavy', 'Splashy', 'Surfing'], noun: ['Wave', 'Surf', 'Tide', 'Ripple'], pre: ['Wave', 'Surf', 'Tide'] },
  spiral: { adj: ['Swirly', 'Twirly', 'Dizzy'], noun: ['Swirl', 'Twirl', 'Spiral', 'Whirl'], pre: ['Swirl', 'Twirl', 'Whirl'] },
  tiger: { adj: ['Stripey', 'Roaring', 'Wild'], noun: ['Tiger', 'Roary', 'Stripes'], pre: ['Roar', 'Tiger'] },
  leopard: { adj: ['Spotty', 'Wild', 'Prowling'], noun: ['Leopard', 'Spots', 'Prowler'], pre: ['Leo', 'Spot'] },
  cracks: { adj: ['Cracked', 'Crackly', 'Molten'], noun: ['Lava', 'Magma', 'Crackle'], pre: ['Crack', 'Magma'] },
  nebula: { adj: ['Cosmic', 'Galactic', 'Starry'], noun: ['Nebula', 'Cosmo', 'Stardust'], pre: ['Cosmo', 'Star'] },
  beach: { adj: ['Beachy', 'Sunny', 'Splashy'], noun: ['Beachball', 'Splash', 'Sunny'], pre: ['Beach', 'Splash'] },
  football: { adj: ['Kicky', 'Sporty'], noun: ['Kickoff', 'Goal', 'Striker', 'Champ'], pre: ['Kick', 'Goal'] },
  basketball: { adj: ['Bouncy', 'Sporty'], noun: ['Dunk', 'Hoops', 'Swish', 'Slam'], pre: ['Dunk', 'Hoop'] },
  tennis: { adj: ['Fuzzy', 'Sporty'], noun: ['Ace', 'Deuce', 'Volley', 'Smash'], pre: ['Ace', 'Volley'] },
  baseball: { adj: ['Fastball', 'Sporty'], noun: ['Slugger', 'Fastball', 'Curveball', 'Pitcher'], pre: ['Slug', 'Pitch'] },
  eightball: { adj: ['Lucky', 'Pool'], noun: ['Eight', 'Lucky Eight', 'Cue'], pre: ['Eight', 'Cue'] },
  eyeball: { adj: ['Googly', 'Watchful', 'Peeking'], noun: ['Peeper', 'Eyeball', 'Lookout', 'Winker'], pre: ['Eye', 'Peep'] },
  earth: { adj: ['Earthy', 'Planet', 'Worldly'], noun: ['Terra', 'Planet', 'Globe', 'World'], pre: ['Terra', 'Globe'] },
  giant: { adj: ['Gassy', 'Stormy', 'Giant'], noun: ['Jupiter', 'Storm', 'Gas Giant'], pre: ['Storm', 'Gas'] },
  rocky: { adj: ['Rusty', 'Rocky', 'Dusty'], noun: ['Mars', 'Rusty', 'Red Planet'], pre: ['Rust', 'Dust'] },
  moon: { adj: ['Lunar', 'Moony', 'Cratered'], noun: ['Luna', 'Moonbeam', 'Crater'], pre: ['Moon', 'Luna'] },
  ice: { adj: ['Icy', 'Frozen', 'Frosty'], noun: ['Iceberg', 'Frost', 'Glacier'], pre: ['Ice', 'Frost'] },
  sun: { adj: ['Sunny', 'Blazing', 'Solar'], noun: ['Sunny', 'Solar', 'Sunbeam'], pre: ['Sun', 'Solar'] },
  face: { adj: ['Smiley', 'Happy', 'Cheeky', 'Giggly'], noun: ['Smiley', 'Giggles', 'Grinner', 'Chuckles'], pre: ['Grin', 'Giggle'] },
  ladybug: { adj: ['Dotty', 'Lucky', 'Buggy'], noun: ['Ladybird', 'Dotty', 'Beetle', 'Spots'], pre: ['Bug', 'Dot'] },
  bee: { adj: ['Buzzy', 'Busy', 'Honey'], noun: ['Bumble', 'Buzzy', 'Honey', 'Beeline'], pre: ['Buzz', 'Bumble', 'Honey'] },
  melon: { adj: ['Juicy', 'Fruity', 'Melon'], noun: ['Melon', 'Seedy', 'Juicy'], pre: ['Melon', 'Juice'] },
  pumpkin: { adj: ['Spooky', 'Pumpkin', 'Autumn'], noun: ['Pumpkin', 'Jack', 'Gourd'], pre: ['Pumpkin', 'Spook'] },
  disco: { adj: ['Disco', 'Groovy', 'Funky', 'Glitzy'], noun: ['Disco', 'Boogie', 'Groove', 'Glitz'], pre: ['Disco', 'Groove', 'Funk'] },
  wood: { adj: ['Woody', 'Knotty', 'Oaky'], noun: ['Timber', 'Knot', 'Plank'], pre: ['Oak', 'Knot'] },
  agate: { adj: ['Banded', 'Gemmy', 'Agate'], noun: ['Agate', 'Geode', 'Gem'], pre: ['Gem', 'Agate'] },
  rainbow: { adj: ['Rainbow', 'Colourful', 'Prismatic'], noun: ['Rainbow', 'Prism', 'Spectrum'], pre: ['Rainbow', 'Prism'] },
  scales: { adj: ['Scaly', 'Dragon', 'Fierce'], noun: ['Dragon', 'Scales', 'Wyvern', 'Lizard'], pre: ['Dragon', 'Scale'] },
  panda: { adj: ['Cuddly', 'Snuggly', 'Fluffy'], noun: ['Panda', 'Bamboo', 'Pandy'], pre: ['Panda', 'Bamboo'] },
  speckles: { adj: ['Speckled', 'Freckled', 'Sprinkly'], noun: ['Freckles', 'Speckle', 'Sprinkles'], pre: ['Speck', 'Freckle'] },
  pixels: { adj: ['Pixel', 'Retro', 'Blocky'], noun: ['Pixel', 'Glitch', 'Arcade'], pre: ['Pixel', 'Bit'] },
  lightning: { adj: ['Zappy', 'Electric', 'Sparky', 'Shocking'], noun: ['Zap', 'Sparky', 'Thunder', 'Volt'], pre: ['Zap', 'Volt', 'Thunder'] },
  golf: { adj: ['Dimply', 'Swingy'], noun: ['Birdie', 'Eagle', 'Hole-in-One', 'Putt'], pre: ['Tee', 'Putt'] },
  volleyball: { adj: ['Spiky', 'Sporty'], noun: ['Spike', 'Serve', 'Bump', 'Set'], pre: ['Spike', 'Serve'] },
  bowling: { adj: ['Rolling', 'Heavy'], noun: ['Strike', 'Spare', 'Turkey', 'Alley'], pre: ['Strike', 'Pin'] },
};

// ---------------------------------------------------------------- inside a glass marble
const INSIDE = {
  bubbles: { adj: ['Bubbly', 'Fizzy', 'Sparkling'], noun: ['Bubbles', 'Fizz', 'Soda'], pre: ['Fizz', 'Bubble'] },
  petals: { adj: ['Catseye', 'Petal', 'Blooming'], noun: ["Cat's Eye", 'Petal', 'Blossom'], pre: ['Petal', 'Bloom'] },
  ribbons: { adj: ['Swirly', 'Ribbony', 'Twirly'], noun: ['Ribbon', 'Swirl', 'Twister'], pre: ['Ribbon', 'Swirl'] },
  ink: { adj: ['Inky', 'Splashy', 'Swirly', 'Rainbow'], noun: ['Splash', 'Swirl', 'Inkblot', 'Rainbow'], pre: ['Ink', 'Splash', 'Swirl'] },
  galaxy: { adj: ['Cosmic', 'Galactic', 'Starry', 'Astro'], noun: ['Nebula', 'Cosmo', 'Stardust', 'Orion', 'Galaxy'], pre: ['Cosmo', 'Astro', 'Star'] },
  lava: { adj: ['Molten', 'Volcanic', 'Fiery', 'Lava'], noun: ['Magma', 'Ember', 'Volcano', 'Lava'], pre: ['Magma', 'Lava', 'Ember'] },
  opal: { adj: ['Opal', 'Shimmery', 'Dreamy'], noun: ['Opal', 'Moonstone', 'Shimmer'], pre: ['Opal', 'Dream'] },
  core: { adj: ['Glowing', 'Core', 'Hearty'], noun: ['Core', 'Nugget', 'Yolk'], pre: ['Core', 'Glow'] },
  figure: { adj: ['Secret', 'Treasure', 'Hidden'], noun: ['Treasure', 'Keepsake', 'Charm'], pre: ['Charm', 'Treasure'] },
  glitter: { adj: ['Glittery', 'Sparkly', 'Twinkly'], noun: ['Glitter', 'Sparkle', 'Twinkle'], pre: ['Glitter', 'Sparkle'] },
  aurora: { adj: ['Northern', 'Shimmering', 'Polar'], noun: ['Aurora', 'Borealis', 'Northern Light'], pre: ['Aurora', 'Polar'] },
  snow: { adj: ['Snowy', 'Wintry', 'Frosty'], noun: ['Snowglobe', 'Flurry', 'Blizzard', 'Snowflake'], pre: ['Snow', 'Flurry'] },
  helix: { adj: ['Twisty', 'Twirly', 'Spiralling'], noun: ['Helix', 'Twister', 'Corkscrew'], pre: ['Twist', 'Helix'] },
  smoke: { adj: ['Smoky', 'Misty', 'Ghostly'], noun: ['Mist', 'Phantom', 'Smokey', 'Wisp'], pre: ['Mist', 'Wisp'] },
  shells: { adj: ['Rainbow', 'Layered', 'Shimmery'], noun: ['Onion', 'Rainbow', 'Shells'], pre: ['Rainbow', 'Shell'] },
};

// ---------------------------------------------------------------- finish
const FINISH = {
  glow: { adj: ['Glowy', 'Neon', 'Radiant', 'Lumo'], noun: ['Glowworm', 'Firefly', 'Beacon', 'Lantern'], pre: ['Glow', 'Neon'] },
  glitter: { adj: ['Glittery', 'Sparkly', 'Twinkly'], noun: ['Sparkle', 'Glitter', 'Twinkle', 'Dazzle'], pre: ['Sparkle', 'Glitter', 'Dazzle'] },
  metal: { adj: ['Shiny', 'Chrome', 'Silver', 'Gleaming'], noun: ['Chrome', 'Mirror', 'Shiny', 'Sterling'], pre: ['Chrome', 'Silver'] },
  pearl: { adj: ['Pearly', 'Shimmery', 'Opal'], noun: ['Pearl', 'Shimmer', 'Opal'], pre: ['Pearl', 'Shimmer'] },
  frost: { adj: ['Frosty', 'Misty', 'Foggy'], noun: ['Frost', 'Mist', 'Fog'], pre: ['Frost', 'Mist'] },
  mirror: { adj: ['Disco', 'Dazzling', 'Sparkly', 'Groovy'], noun: ['Disco', 'Dazzler', 'Glitterball', 'Sparkle'], pre: ['Disco', 'Dazzle', 'Groove'] },
  jelly: { adj: ['Wobbly', 'Jiggly', 'Squishy', 'Gummy'], noun: ['Jelly', 'Gummy', 'Wobbler', 'Jiggles', 'Jellybean'], pre: ['Jelly', 'Gummy', 'Wobble'] },
  spiky: { adj: ['Spiky', 'Prickly', 'Pointy'], noun: ['Urchin', 'Prickles', 'Cactus', 'Porcupine', 'Spike'], pre: ['Spike', 'Prickle'] },
  fluff: { adj: ['Fluffy', 'Fuzzy', 'Puffy', 'Cuddly'], noun: ['Pom-Pom', 'Fluff', 'Fuzzball', 'Puff', 'Dandelion'], pre: ['Fluff', 'Puff', 'Fuzz'] },
  bands: { adj: ['Stretchy', 'Twangy', 'Springy', 'Bouncy'], noun: ['Twang', 'Stretch', 'Boing', 'Rubberband'], pre: ['Twang', 'Stretch'] },
  dice: { adj: ['Lucky', 'Rolling', 'Tumbly'], noun: ['Dice', 'Lucky', 'Twenty', 'Roller'], pre: ['Dice', 'Lucky'] },
  hamster: { adj: ['Speedy', 'Busy', 'Whiskery', 'Squeaky'], noun: ['Nibbles', 'Whiskers', 'Peanut', 'Squeaker', 'Pipsqueak'], pre: ['Squeak', 'Nibble', 'Whisk'] },
};

// ---------------------------------------------------------------- family (skin category)
const FAMILY = {
  space: { adj: ['Cosmic', 'Astro', 'Orbital', 'Rocket'], noun: ['Orbit', 'Astro', 'Comet', 'Rocket', 'Satellite'], pre: ['Astro', 'Orbit'] },
  sports: { adj: ['Sporty', 'Champion', 'Speedy'], noun: ['Champ', 'Rookie', 'Ace', 'MVP', 'Captain'], pre: ['Champ', 'Ace'] },
  critters: { adj: ['Cuddly', 'Wild', 'Furry', 'Fluffy'], noun: ['Critter', 'Buddy', 'Cub', 'Pup'], pre: ['Fluff', 'Cub'] },
  food: { adj: ['Yummy', 'Tasty', 'Scrumptious', 'Sweet'], noun: ['Snack', 'Treat', 'Gumdrop', 'Sprinkles', 'Cupcake'], pre: ['Yum', 'Sugar', 'Treat'] },
  metal: { adj: ['Shiny', 'Mighty', 'Polished'], noun: ['Bolt', 'Gear', 'Sprocket', 'Rivet'], pre: ['Gear', 'Bolt'] },
  stone: { adj: ['Rocky', 'Ancient', 'Solid'], noun: ['Pebble', 'Fossil', 'Cobble'], pre: ['Rock', 'Fossil'] },
  shine: { adj: ['Shiny', 'Glimmering', 'Radiant'], noun: ['Glimmer', 'Gleam', 'Shine'], pre: ['Shine', 'Gleam'] },
  bricks: { adj: ['Blocky', 'Brick', 'Pixel'], noun: ['Bricks', 'Blocks', 'Builder', 'Stacker'], pre: ['Brick', 'Block'] },
  odd: { adj: ['Odd', 'Wacky', 'Silly', 'Funny'], noun: ['Oddball', 'Wonder', 'Whatsit', 'Doodad'], pre: ['Odd', 'Wacky'] },
};

// ---------------------------------------------------------------- everyone
const GENERIC = {
  adj: ['Zippy', 'Speedy', 'Turbo', 'Wobbly', 'Super', 'Rolling', 'Lucky', 'Jolly', 'Daring', 'Cheeky', 'Bonkers', 'Dizzy', 'Swift', 'Nifty', 'Snappy', 'Plucky', 'Fizzy', 'Giggly', 'Mighty', 'Brave', 'Rumbly', 'Zoomy'],
  noun: ['Rocket', 'Flash', 'Dash', 'Comet', 'Zoom', 'Rascal', 'Noodle', 'Pickle', 'Biscuit', 'Nugget', 'Muffin', 'Waffles', 'Gizmo', 'Sprout', 'Spud', 'Taco', 'Jet', 'Nova', 'Orbit', 'Meteor', 'Twister', 'Scooter', 'Pudding', 'Dumpling', 'Sprocket', 'Widget', 'Doodle', 'Wiggles', 'Bean', 'Button', 'Rolo', 'Pebbles'],
  title: ['Captain', 'Sir', 'Lady', 'Professor', 'Doctor', 'Mister', 'Miss', 'Princess', 'Prince', 'Agent', 'Admiral', 'Ninja', 'Wizard', 'King', 'Queen', 'Duke', 'Duchess', 'Major', 'Coach', 'Chef'],
  epithet: ['Brave', 'Bold', 'Quick', 'Mighty', 'Magnificent', 'Unstoppable', 'Speedy', 'Great', 'Fearless', 'Dazzling', 'Clever', 'Daring'],
  agent: ['Wobbler', 'Zoomer', 'Spinner', 'Bouncer', 'Roller', 'Tumbler', 'Whizzer', 'Rumbler', 'Twirler', 'Dasher', 'Zipper', 'Clatterer'],
  suffix: ['bean', 'bolt', 'drop', 'spark', 'button', 'bug', 'berry', 'nugget', 'zoom', 'roll', 'tron', 'ster', 'puff', 'pop', 'doodle', 'boom', 'fizz', 'flash', 'wing', 'tail'],
  tail: ['3000', 'Jr', 'Turbo', 'X', 'Max', 'Deluxe', 'the Second', '9000', 'Supreme'],
  rhyme: ['Roly Poly', 'Zippy Dippy', 'Glimmer Shimmer', 'Dilly Dally', 'Itsy Bitsy', 'Super Duper', 'Okey Dokey', 'Helter Skelter', 'Hurly Burly', 'Jelly Belly', 'Fuzzy Wuzzy', 'Hocus Pocus', 'Razzle Dazzle', 'Willy Nilly', 'Teeny Weeny', 'Rumble Tumble', 'Snazzy Jazzy', 'Zoomy Boomy', 'Hustle Bustle', 'Pitter Patter', 'Flip Flop', 'Tick Tock', 'Wishy Washy', 'Topsy Turvy', 'Boogie Woogie', 'Easy Peasy', 'Ziggy Zaggy', 'Wiggly Jiggly', 'Silly Billy', 'Bumble Rumble'],
};

// a skin's own favourite words (the strongest hints)
const SKIN_WORDS = {
  ink: ['Rainbow', 'Inkblot', 'Splash'], galaxy: ['Nebula', 'Cosmo', 'Stardust'], lava: ['Magma', 'Volcano'], snowglobe: ['Snowglobe', 'Flurry'],
  catseye: ["Cat's Eye", 'Whiskers'], heart: ['Sweetheart', 'Cupid'], star: ['Starlight', 'Twinkle'], flower: ['Blossom', 'Daisy'], moon: ['Moonbeam', 'Luna'],
  chrome: ['Chrome', 'Mirror'], gold: ['Goldie', 'Nugget', 'Treasure'], rosegold: ['Rosie', 'Blush'], copper: ['Penny', 'Copper'], disco: ['Disco', 'Boogie'], titanium: ['Titan', 'Tank'],
  pearl: ['Pearl', 'Oyster'], neon: ['Neon', 'Glowstick'], bubblegum: ['Bubblegum', 'Chewy'],
  earth: ['Terra', 'Globe'], gasgiant: ['Jupiter', 'Storm'], mars: ['Mars', 'Rusty'], moonball: ['Luna', 'Crater'], iceworld: ['Iceberg', 'Frost'], sunball: ['Sunny', 'Solar'],
  football: ['Kickoff', 'Striker'], basketball: ['Dunk', 'Swish'], tennis: ['Ace', 'Fuzzy'], baseball: ['Slugger'], eightball: ['Eight Ball', 'Lucky Eight'], beachball: ['Splash', 'Beachy'], golf: ['Birdie', 'Hole-in-One'], volleyball: ['Spike', 'Serve'], bowling: ['Strike', 'Turkey'],
  smiley: ['Smiley', 'Sunshine'], wink: ['Winky', 'Cheeky'], stareyes: ['Starstruck', 'Dazzle'], surprised: ['Gasp', 'Whoa'], eyeball: ['Peeper', 'Googly'],
  ladybug: ['Ladybird', 'Dotty'], bee: ['Bumble', 'Buzzy'], tiger: ['Roary', 'Tigress'], leopard: ['Leopard', 'Prowler'], panda: ['Bamboo', 'Pandy'], dragon: ['Dragon', 'Scorch'], dinoegg: ['Dino', 'Hatchling', 'Rex'],
  watermelon: ['Melon', 'Juicy'], pumpkin: ['Pumpkin', 'Jack'], gumball: ['Gumball', 'Chewy'], sprinkles: ['Sprinkles', 'Cupcake'], orange: ['Tangerine', 'Zest'], mint: ['Minty', 'Peppermint'],
  bricks: ['Bricks', 'Blocky'], brickheart: ['Lovebrick'], bricksmile: ['Grinbrick'], brickstar: ['Starbrick'],
  mirrorball: ['Disco', 'Boogie', 'Groovy'], rainbowdisco: ['Rainbow Disco', 'Boogie'], jelly: ['Jelly', 'Wobbles'], limejelly: ['Lime Jelly', 'Jiggles'], urchin: ['Urchin', 'Prickles'], pompom: ['Pom-Pom', 'Fluffy'],
  hamster: ['Hammy', 'Nibbles', 'Peanut'], bunnyball: ['Bunny', 'Hoppy', 'Thumper'], chickball: ['Chickie', 'Peep', 'Nugget'], bandball: ['Twang', 'Boing'], d20: ['Lucky Twenty', 'Crit', 'Natural Twenty'],
};

const MAT_OF = (def) => def.material || (def.type === 'glass' ? 'glass' : def.type === 'bricks' ? 'brick' : def.type === 'odd' ? 'mirror' : 'stone');

// gather the marble's weighted word pools
function poolsFor(def) {
  const P = { adj: pool(), noun: pool(), title: pool(), pre: pool(), epithet: pool(), agent: pool() };
  const put = (src, w) => {
    if (!src) return;
    add(P.adj, src.adj, w);
    add(P.noun, src.noun, w);
    add(P.pre, src.pre, w);
    add(P.title, src.title, w);
  };
  put(GENERIC, 1);
  add(P.epithet, GENERIC.epithet, 1);
  add(P.agent, GENERIC.agent, 1);
  // colour: the glass tint for clear glass, else the base colour
  const base = def.type === 'glass' && (!def.inner || def.inner.id === 'none' || def.inner.id === 'bubbles') ? def.tint || def.colors?.[0] : def.colors?.[0];
  put(COLOUR[colourFamily(base)], 2.5);
  if (def.colors?.[1] && def.colors[1] !== '#ffffff') put(COLOUR[colourFamily(def.colors[1])], 0.8);
  put(MATERIAL[MAT_OF(def)], 2);
  put(SIZE[def.size], 2.4);
  if (def.type !== 'glass' && def.pat?.id && def.pat.id !== 'none') put(PATTERN[def.pat.id], 3);
  if (def.type === 'glass' && def.inner?.id && def.inner.id !== 'none') put(INSIDE[def.inner.id], 3);
  const f = def.finish || {};
  if (f.glow > 0.2) put(FINISH.glow, 2);
  if (f.glitter > 0.2) put(FINISH.glitter, 2);
  if (f.metal > 0.5) put(FINISH.metal, 2);
  if (f.pearl > 0.3) put(FINISH.pearl, 1.6);
  if (f.frost > 0.3) put(FINISH.frost, 1.6);
  const fam = def.skin ? familyOf(def.skin) : null;
  if (fam) put(FAMILY[fam], 1.6);
  if (def.skin && SKIN_WORDS[def.skin]) add(P.noun, SKIN_WORDS[def.skin], 4);
  return P;
}
let _families = null;
export function setSkinFamilies(map) {
  _families = map;
}
function familyOf(skin) {
  return _families ? _families[skin] : null;
}

// ---------------------------------------------------------------- strategies
// each returns a name or null; weights can depend on the marble
const STRATEGIES = [
  { id: 'adjNoun', w: () => 4, make: (P, r) => pair(P.adj, P.noun, r, ' ') },
  { id: 'titleNoun', w: () => 3, make: (P, r) => pair(P.title, P.noun, r, ' ') },
  {
    id: 'alliteration',
    w: () => 3,
    make: (P, r) => {
      for (let k = 0; k < 24; k++) {
        const a = pickFrom(P.adj, r);
        const n = pickFrom(P.noun, r, new Set([a]));
        if (a && n && a[0] === n[0] && a !== n && !sameRoot(a, n)) return `${a} ${n}`;
      }
      return null;
    },
  },
  {
    id: 'compound',
    w: () => 2,
    make: (P, r) => {
      for (let k = 0; k < 8; k++) {
        const a = pickFrom(P.pre, r);
        const b = r.pick(GENERIC.suffix);
        // no doubled letter at the join ("Shimmerroll"), nothing rude across it
        if (a && joinOK(a, b) && a.length + b.length <= 13 && !a.toLowerCase().endsWith(b) && a[a.length - 1].toLowerCase() !== b[0]) return a + b;
      }
      return null;
    },
  },
  { id: 'single', w: () => 1.2, make: (P, r) => pickFrom(P.noun, r) },
  { id: 'theAgent', w: () => 0.8, make: (P, r) => 'The ' + pickFrom(P.agent, r) },
  { id: 'epithet', w: () => 1, make: (P, r) => { const n = pickFrom(P.noun, r); return n && n.split(' ').length === 1 ? `${n} the ${pickFrom(P.epithet, r)}` : null; } },
  { id: 'rhyme', w: () => 0.8, make: (P, r) => r.pick(GENERIC.rhyme) },
  { id: 'sizeTitle', w: (def) => (def.size === 'mini' || def.size === 'mega' ? 3.5 : def.size === 'small' || def.size === 'big' ? 1 : 0), make: (P, r, def) => pair(add(pool(), SIZE[def.size]?.title || []), P.noun, r, ' ') },
  { id: 'tail', w: () => 0.7, make: (P, r) => { const n = pickFrom(P.noun, r); return n && n.split(' ').length === 1 ? `${n} ${r.pick(GENERIC.tail)}` : null; } },
];

// two words that aren't the same word twice ("Inky Inkblot")
function sameRoot(x, y) {
  const a = x.toLowerCase(), b = y.toLowerCase();
  return a.slice(0, 4) === b.slice(0, 4);
}
function pair(a, b, r, sep) {
  const x = pickFrom(a, r);
  const y = pickFrom(b, r, new Set([x]));
  return x && y && x !== y && !sameRoot(x, y) ? x + sep + y : null;
}

export function marbleName(def, rng = new RNG(String(Math.random())), taken = null) {
  const P = poolsFor(def || {});
  for (let k = 0; k < 30; k++) {
    const s = weightedPick(STRATEGIES, rng, (x) => x.w(def || {}));
    const name = s.make(P, rng, def || {});
    if (!name || name.length > 18) continue;
    if (taken && taken.has(name)) continue;
    return name;
  }
  // last resort: a generic name with a number on
  return rng.pick(GENERIC.noun) + ' ' + rng.int(2, 99);
}

export const MARBLE_STRATEGIES = STRATEGIES.map((s) => s.id);
