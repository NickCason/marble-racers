// positions of all racers at time T: node scratch/who.mjs seed T
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { TEST_FIELD } from '../src/race/validate.js';
const [seed, T] = process.argv.slice(2);
const world = new World();
const track = generateTrack(world, seed, { racers: 12 });
const race = new Race(world, track, TEST_FIELD, {});
for (let i = 0; i < 120; i++) world.step();
race.go();
let frames = 0;
while (race.state === 'running' && race.t < +T) {
  world.step(); race.afterStep(world.dt);
  if (++frames % 4 === 0) race.update(world.dt * 4);
}
for (const r of race.racers) {
  const b = r.ball, p = track.route[r.piece];
  console.log(r.name.padEnd(8), 'r=' + b.r, `#${r.piece} ${p.type}/${p.kind}`, 'prog', r.progress.toFixed(1), 'pos', b.px.toFixed(2), b.py.toFixed(2), b.pz.toFixed(2), 'v', b.speed().toFixed(2), b.inContact ? 'contact' : 'air', 'rescues', r.rescues, r.finished ? 'FIN ' + r.finishTime.toFixed(1) : '');
}
