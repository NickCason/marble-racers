// when does the pack reach a feature? node scratch/when.mjs seed LABEL
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
const [seed, label] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { racers: 12, length: 'medium' });
const f = track.features.find((x) => x.label === label);
if (!f) { console.log('no', label, track.features.map((x) => x.label)); process.exit(); }
// same field as main.js
const rng = new RNG('field:' + seed);
const MATS = ['glass', 'glass', 'glass', 'steel', 'rubber', 'wood', 'crystal', 'stone', 'shell', 'brick'];
const defs = [];
for (let i = 0; i < 12; i++) defs.push({ name: 'm' + i, material: MATS[rng.int(0, MATS.length - 1)], size: rng.pick(['std', 'std', 'small', 'big', 'mini']), hue: i / 12 });
const race = new Race(world, track, defs, {});
let n = 0;
while (race.state !== 'done' && world.t < 200) {
  world.step(); race.afterStep(world.dt);
  if (race.state === 'grid' && world.t > 1) race.go();
  if (++n % 4 === 0) race.update(world.dt * 4);
  const inside = race.racers.filter((r) => r.progress > f.s0 + 1 && r.progress < f.s1).length;
  if (inside >= 3) { console.log(label, 'world.t', world.t.toFixed(1), 'inside', inside); break; }
}
