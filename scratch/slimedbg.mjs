import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 's21';
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12 });
const ti = track.route.findIndex((p) => p.slime);
const tank = track.route[ti];
console.log('tank index', ti, 's0', tank.s0.toFixed(1), 'len', tank.len.toFixed(1), 'vLen', tank.vLen.toFixed(1), 'c', [tank.cx, tank.cy, tank.cz].map((x) => x.toFixed(1)).join(','), 'top', (tank.cy + tank.top).toFixed(1), 'yTop', tank.yTop.toFixed(1));
for (let k = ti - 2; k <= ti + 2; k++) { const p = track.route[k]; console.log(' route', k, p.type, p.kind, 's0', p.s0.toFixed(1), 'len', p.len.toFixed(1)); }
const rr = new RNG('race:' + seed);
const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const dt = world.dt;
let frames = 0;
const watchName = process.argv[3];
let watch = race.racers[0];
let last = -1;
if (watchName) watch = race.racers.find((r) => r.name === watchName);
while (race.state === 'running' && race.t < 120) {
  world.step();
  race.afterStep(dt);
  if (++frames % 4 === 0) {
    race.update(dt * 4);
    const r = watch, b = r.ball;
    if (r.piece >= ti - 1 && r.piece <= ti + 1 && frames % 24 === 0) console.log(`t=${race.t.toFixed(2)} piece=${r.piece} s=${r.s.toFixed(1)} best=${r.best.toFixed(1)} pos=${b.px.toFixed(1)},${b.py.toFixed(1)},${b.pz.toFixed(1)} v=${b.vx.toFixed(1)},${b.vy.toFixed(1)},${b.vz.toFixed(1)} rescue=${!!r.rescue} lost=${r.lostFor.toFixed(2)}`);
  }
}
for (const e of race.events.filter((e) => e.type === 'rescue')) console.log('rescue', e.racer.name, e.why, 'at', e.at.toFixed(1), 'piece', track.pieceIndexAt(e.at), 't', e.t.toFixed(1));
