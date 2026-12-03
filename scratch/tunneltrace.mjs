// Follow one marble down a playfield tunnel.  node scratch/tunneltrace.mjs seed Name
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const [seed = 'b29', who = 'Bricky'] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
const bi = track.route.findIndex((p) => p.type === 'board');
const bd = track.route[bi];
console.log('holes', JSON.stringify(bd.holes.map((h) => [h.d.toFixed(2), h.l.toFixed(2), h.R, h.exit])));
const rr = new RNG('race:' + seed);
const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const dt = world.dt;
let frames = 0;
const r = race.racers.find((x) => x.name === who);
let printed = 0;
while (race.state === 'running' && race.t < 140) {
  world.step();
  race.afterStep(dt);
  if (++frames % 4 === 0) race.update(dt * 4);
  if (frames % 12 === 0 && r.piece === bi) {
    const [d, l, n] = bd._local(r.ball);
    const b = r.ball;
    if (n < 0.2 && printed++ < 60) console.log(`t=${race.t.toFixed(2)} d=${d.toFixed(2)} l=${l.toFixed(2)} n=${n.toFixed(2)} v=${Math.hypot(b.vx, b.vy, b.vz).toFixed(2)} vy=${b.vy.toFixed(2)} contact=${b.inContact} rescue=${!!r.rescue}`);
  }
}
