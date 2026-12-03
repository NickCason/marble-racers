// The finish cup: does it catch every marble? Races on many tracks with a
// mixed field of 12 (the test field and some bouncy odd ones); after the
// last finisher, a few seconds more, then: who's not in the cup, and how
// they got out (over the far rim from the chute, or bounced out later).
//   node scratch/cupcheck.mjs N [laps]   (V=1: each escape)
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
import { fromSkin } from '../src/marbles/catalog.js';
const n = +(process.argv[2] || 12), laps = +(process.argv[3] || 1);
const extra = ['jelly', 'bandball', 'd20', 'hamster'].map((s, i) => fromSkin(s, { name: s }, i + 1));
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), ...extra];
let finishers = 0, escaped = 0, races = 0, returns = 0;
const how = {};
for (let i = 0; i < n; i++) {
  const seed = 'cup' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: 'medium', racers: 12 }); } catch { continue; }
  const B = track.bowl;
  if (!B) continue;
  races++;
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, field, { laps, maxTime: 200, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let f = 0;
  const inCup = (b) => Math.hypot(b.px - B.cx, b.pz - B.cz) < B.R + 0.1 && b.py > B.cy - 0.5 && b.py < B.cy + B.top + 0.6;
  const out = new Map();
  let after = 0;
  while ((race.state === 'running' || after < 8) && f < 240 * 260) {
    world.step();
    race.afterStep(dt);
    if (++f % 4 === 0) race.update(dt * 4);
    if (race.state !== 'running') after += dt;
    // how each finisher got out, the first time it's out of the cup
    for (const r of race.racers) {
      if (!r.finished || out.has(r)) continue;
      const b = r.ball;
      const t = race.t - r.finishTime;
      if ((r.cupIn || t > 3) && !inCup(b)) out.set(r, { t, x: Math.hypot(b.px - B.cx, b.pz - B.cz) / B.R, y: b.py - B.cy, v: Math.hypot(b.vx, b.vy, b.vz), was: r.cupIn ? 'in, then out' : 'never in' });
      if (inCup(b)) r.cupIn = true;
    }
  }
  for (const r of race.racers) {
    if (!r.finished) continue;
    finishers++;
    returns += r.cupReturns || 0;
    if (!inCup(r.ball) && !r.rescue?.cup) {
      escaped++;
      const o = out.get(r) || { was: 'end' };
      how[o.was] = (how[o.was] || 0) + 1;
      if (process.env.V) console.log(seed, r.name, JSON.stringify(o, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
    }
  }
}
console.log(`${races} races, ${finishers} finishers, ${returns} fetched back by a drone, ${escaped} not in the cup at the end (${((100 * escaped) / Math.max(1, finishers)).toFixed(1)}%)`, JSON.stringify(how));
