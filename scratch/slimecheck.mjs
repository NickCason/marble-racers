// Tracks with a slime tank: does the race get through, how long does each
// test marble spend in the tank, rescues there?
//   node scratch/slimecheck.mjs N [length]
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const n = +(process.argv[2] || 30);
const len = process.argv[3] || 'medium';
let withSlime = 0, clean = 0;
const tankTimes = {};
for (let i = 0; i < n; i++) {
  const seed = 's' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: len, racers: 12 }); } catch (e) { continue; }
  const ti = track.route.findIndex((p) => p.slime);
  if (ti < 0) continue;
  withSlime++;
  const tank = track.route[ti];
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const enter = new Map(), out = new Map();
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) {
      race.update(dt * 4);
      for (const r of race.racers) {
        if (r.piece === ti && !enter.has(r.name)) enter.set(r.name, race.t);
        if (r.piece > ti && enter.has(r.name) && !out.has(r.name)) out.set(r.name, race.t);
      }
    }
  }
  const resc = race.events.filter((e) => e.type === 'rescue');
  const inTank = resc.filter((e) => track.pieceIndexAt(e.at) === ti || track.pieceIndexAt(e.at) === ti - 1);
  const fin = race.racers.filter((r) => r.finished).length;
  if (fin === race.racers.length && resc.length <= 1) clean++;
  const times = race.racers.map((r) => (out.has(r.name) && enter.has(r.name) ? out.get(r.name) - enter.get(r.name) : null));
  race.racers.forEach((r, k) => { if (times[k] != null) (tankTimes[r.name] = tankTimes[r.name] || []).push(times[k]); });
  console.log(`${seed.padEnd(4)} fin=${fin}/${race.racers.length} resc=${resc.length} (tank ${inTank.length}) R=${tank.R.toFixed(2)} fill=${tank.fill.toFixed(1)} rim=${tank.rimH.toFixed(1)} tank s: ${times.map((x) => (x == null ? '-' : x.toFixed(1))).join(' ')} | ${track.name}`);
}
console.log(`${withSlime} of ${n} tracks have a tank; ${clean} clean`);
for (const [k, v] of Object.entries(tankTimes)) console.log(k.padEnd(8), 'mean tank time', (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), 's over', v.length);
