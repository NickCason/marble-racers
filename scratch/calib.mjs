// compare the generator's speed estimate with the actual speed of the glass marble at each piece start
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { TEST_FIELD } from '../src/race/validate.js';
const rows = [];
for (const seed of (process.argv[2] || 'g0,g1,g3,g5,g9').split(',')) {
  const world = new World();
  const track = generateTrack(world, seed, { racers: 12 });
  const race = new Race(world, track, TEST_FIELD.slice(0, 1), {});
  for (let i = 0; i < 120; i++) world.step();
  race.go();
  const seen = new Set();
  let f = 0;
  while (race.state === 'running' && race.t < 120) {
    world.step(); race.afterStep(world.dt);
    if (++f % 4 === 0) race.update(world.dt * 4);
    const r = race.racers[0];
    const p = track.route[r.piece];
    if (!seen.has(r.piece) && p.vEst !== undefined) {
      seen.add(r.piece);
      rows.push({ seed, i: r.piece, kind: p.kind, est: p.vEst, act: r.ball.speed() });
    }
  }
}
for (const r of rows) console.log(r.seed, ('#' + r.i).padEnd(4), r.kind.padEnd(8), 'est', r.est.toFixed(1).padStart(5), 'act', r.act.toFixed(1).padStart(5), 'ratio', (r.act / Math.max(0.5, r.est)).toFixed(2));
const ratios = rows.filter((r) => r.est > 2).map((r) => r.act / r.est);
ratios.sort((a, b) => a - b);
console.log('median act/est', ratios[ratios.length >> 1].toFixed(2), 'p90', ratios[Math.floor(ratios.length * 0.9)].toFixed(2));
