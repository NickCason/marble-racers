// A marble's board-local path over time.  node scratch/boardpath.mjs seed Name t0 t1
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const [seed, who, t0 = '0', t1 = '999'] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
const bi = track.route.findIndex((p) => p.type === 'board');
const bd = track.route[bi];
console.log('board len', bd.len.toFixed(2), 'W', bd.W.toFixed(2), 'funnelStart', bd.funnelStart.toFixed(2), 'cover', bd.cover);
const rr = new RNG('race:' + seed);
const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const dt = world.dt;
let frames = 0;
const r = race.racers.find((x) => x.name === who);
while (race.state === 'running' && race.t < +t1) {
  world.step();
  race.afterStep(dt);
  if (++frames % 4 === 0) race.update(dt * 4);
  if (race.t >= +t0 && frames % 6 === 0) {
    const [d, l, n] = bd._local(r.ball);
    const b = r.ball;
    console.log(`t=${race.t.toFixed(3)} piece=${r.piece} d=${d.toFixed(2)} l=${l.toFixed(2)} n=${n.toFixed(2)} v=(${b.vx.toFixed(1)},${b.vy.toFixed(1)},${b.vz.toFixed(1)}) contact=${b.inContact}`);
  }
}
