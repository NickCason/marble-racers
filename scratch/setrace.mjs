// seesaw trace: for marbles that go off, where they were (plank-local) just
// before; the plank's angle then
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 'se0';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === 'seesaw']));
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12, features: OFF, weights: { seesaw: 6 } });
const S = track.route.find((p) => p.type === 'seesaw');
for (const p of track.route) if (p.kind === 'seesaw' || p === S) console.log('  ', p.type, p.kind, p.profile ? p.profile.kind + ' w' + p.profile.w.toFixed(2) : '', 's', p.s0.toFixed(1), '..', (p.s0 + p.len).toFixed(1));
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), { id: 'm8', name: 'Glassy2', material: 'glass', size: 'std', colors: ['#fff'] }, { id: 'm9', name: 'Steelie2', material: 'steel', size: 'big', colors: ['#fff'] }];
const rr = new RNG('race:' + seed);
const race = new Race(world, track, field, { maxTime: 150, afterWinner: 30, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const hist = new Map();
let frames = 0;
const T0 = S.T0, N0 = S.N0;
while (race.state === 'running' && frames < 240 * 150) {
  world.step();
  race.afterStep(world.dt);
  if (++frames % 4 === 0) race.update(world.dt * 4);
  if (frames % 6) continue;
  for (const rc of race.racers) {
    const b = rc.ball;
    const d = [b.px - S.P[0], b.py - S.P[1], b.pz - S.P[2]];
    const a = d[0] * T0[0] + d[2] * T0[2], x = d[0] * N0[0] + d[2] * N0[2];
    const h = hist.get(rc) || [];
    h.push(`t${world.t.toFixed(2)} a${a.toFixed(1)} x${x.toFixed(1)} y${d[1].toFixed(1)} v(${b.vx.toFixed(1)},${b.vy.toFixed(1)},${b.vz.toFixed(1)}) th${(S.theta * 57.3).toFixed(0)} p${rc.progress.toFixed(0)}`);
    if (h.length > 90) h.shift();
    hist.set(rc, h);
  }
  for (const e of race.events) if (e.type === 'rescue' && !e.shown) {
    e.shown = true;
    console.log('rescue', e.racer.name, e.why, 'at', e.at.toFixed(0), 't', e.t.toFixed(1), 'r', e.racer.ball.r);
    for (const l of (hist.get(e.racer) || []).slice(-90).filter((l, i) => i % 3 === 0)) console.log('     ', l);
  }
}
