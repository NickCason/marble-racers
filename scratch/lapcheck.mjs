// Two-lap races: does every marble get from the cup down the drain, up the
// lift and back into the start tray - how long each waits in the cup, how
// fast it's going when it drops in and when the lift sets it down - and
// does everyone finish?
//   node scratch/lapcheck.mjs N
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
import { fromSkin } from '../src/marbles/catalog.js';
const n = +(process.argv[2] || 6);
const extra = ['jelly', 'bandball', 'd20', 'hamster'].map((s, i) => fromSkin(s, { name: s }, i + 1));
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), ...extra];
const waits = [], drops = [], lands = [];
let fin = 0, all = 0, stuck = 0, rescues = 0;
for (let i = 0; i < n; i++) {
  const seed = 'lap' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: 'medium', racers: 12 }); } catch { continue; }
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, field, { laps: 2, maxTime: 300, afterWinner: 90, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let f = 0;
  const seen = new Map();
  race.on?.('lift', (e) => drops.push(-e.racer.ball.vy));
  while (race.state === 'running' && f < 240 * 300) {
    world.step();
    race.afterStep(dt);
    if (++f % 4 === 0) race.update(dt * 4);
    for (const r of race.racers) {
      const s = seen.get(r) || {};
      if (r.lapping && s.lapT === undefined) s.lapT = race.t;
      if (r.ride && s.rideT === undefined) { s.rideT = race.t; waits.push(race.t - s.lapT); }
      if (!r.ride && s.rideT !== undefined && s.landed === undefined) { s.landed = Math.hypot(r.ball.vx, r.ball.vy, r.ball.vz); lands.push(s.landed); }
      seen.set(r, s);
    }
  }
  for (const r of race.racers) {
    all++;
    if (r.finished) fin++;
    rescues += r.rescues;
    const s = seen.get(r);
    if (s.lapT !== undefined && s.rideT === undefined) stuck++;
  }
}
const st = (a) => (a.length ? `min ${Math.min(...a).toFixed(1)} median ${a.slice().sort((x, y) => x - y)[a.length >> 1].toFixed(1)} max ${Math.max(...a).toFixed(1)}` : '-');
console.log(`${fin}/${all} finished; ${stuck} never got on the lift; rescues ${rescues}`);
console.log(`waiting in the cup (s): ${st(waits)}`);
console.log(`set down in the tray at (u/s): ${st(lands)}`);
