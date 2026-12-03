// Where on the board do marbles get rescued, and why?  node scratch/boardresc.mjs seed...
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
for (const seed of process.argv.slice(2)) {
  const world = new World();
  const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
  const bi = track.route.findIndex((p) => p.type === 'board');
  const bd = track.route[bi];
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const seen = new Set();
  console.log(seed, 'holes', bd.holes.map((h) => `${h.exit ? 'out' : 'in'}@${h.d.toFixed(1)},${h.l.toFixed(1)}`).join(' '), 'items', bd.items.map((i) => `${i.kind}@${i.d.toFixed(1)},${i.l.toFixed(1)}`).join(' '));
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) {
      // last position before a rescue starts
      for (const r of race.racers) if (!r.rescue) r._last = bd._local(r.ball).map((x) => +x.toFixed(2));
      race.update(dt * 4);
      for (const r of race.racers) {
        if (r.rescue && !seen.has(r.rescue)) {
          seen.add(r.rescue);
          if (r.piece >= bi - 1 && r.piece <= bi + 1) console.log('  rescue', r.name, r.rescue.why, 't', race.t.toFixed(1), 'board d,l,n', JSON.stringify(r._last));
        }
      }
    }
  }
}
