// Tumbler check: tracks with (almost) only the tumbler as a special feature.
// How long marbles spend in the drum, and rescues there.
//   node scratch/tumblecheck.mjs N
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { testRace } from '../src/race/validate.js';
const n = +(process.argv[2] || 10);
const OFF = { loop: false, jump: false, funnel: false, plinko: false, drop: false, bumpers: false, paddles: false, boost: false, hammers: false, slime: false, board: false };
let ok = 0, with_ = 0;
const dwell = [];
let resc = 0;
for (let i = 0; i < n; i++) {
  const seed = 'tb' + i;
  const r = testRace(seed, { length: 'medium', features: OFF });
  const tb = r.track && r.track.route.find((p) => p.type === 'tumbler');
  if (r.ok) ok++;
  if (!tb) { console.log(seed, r.ok ? 'OK ' : 'BAD', r.why || '', 'no tumbler'); continue; }
  with_++;
  // a second run, timing each marble through the drum
  const world = new World();
  const track = generateTrack(world, seed, { length: 'medium', racers: 12, features: OFF });
  const T = track.route.find((p) => p.type === 'tumbler');
  const field = [];
  for (let k = 0; k < 8; k++) field.push({ id: 'm' + k, name: 'M' + k, size: ['std', 'small', 'big', 'mini'][k % 4], material: ['glass', 'steel', 'rubber', 'wood'][k % 4], colors: ['#fff'] });
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, field, { maxTime: 200, afterWinner: 40, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const tin = new Map(), tout = new Map();
  let frames = 0;
  while (race.state === 'running' && frames < 240 * 200) {
    world.step();
    race.afterStep(world.dt);
    if (++frames % 4 === 0) race.update(world.dt * 4);
    for (const rc of race.racers) {
      const pr = T.progress(rc.ball);
      if (pr >= 0 && !tin.has(rc)) tin.set(rc, world.t);
      if (pr < 0 && tin.has(rc) && !tout.has(rc) && rc.progress > T.s0 + T.len) tout.set(rc, world.t);
    }
  }
  const ds = [...tout.entries()].map(([rc, t]) => t - tin.get(rc));
  dwell.push(...ds);
  const rs = (r.rescueAt || []).filter((x) => /TUMBLER/.test(x));
  resc += rs.length;
  console.log(seed, r.ok ? 'OK ' : 'BAD', (r.why || '').padEnd(6), 'R', T.R.toFixed(2), 'L', T.len.toFixed(1), 'w', T.w.toFixed(2), 'through', ds.length + '/' + race.racers.length, 'dwell', ds.length ? (Math.min(...ds).toFixed(1) + '-' + Math.max(...ds).toFixed(1)) : '-', 'tumbler rescues', rs.length, rs.slice(0, 2).join(' '));
}
dwell.sort((a, b) => a - b);
console.log(`${ok}/${n} ok; ${with_} with a tumbler; dwell median ${dwell.length ? dwell[dwell.length >> 1].toFixed(1) : '-'}s; tumbler rescues ${resc}`);
