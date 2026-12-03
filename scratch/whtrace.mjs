// whirlpool exit trace: where riders leave the dish, and where they are
// relative to the catcher chute 0.25/0.5/0.8 s later
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 'wh0';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === 'whirlpool']));
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12, features: OFF, weights: { whirlpool: 6 } });
const i = track.route.findIndex((p) => p.type === 'whirlpool');
const W = track.route[i], gap = track.route[i + 1], C = track.route[i + 2];
console.log('R', W.R.toFixed(2), 'w', W.w.toFixed(2), 'gapA', W.gapA.toFixed(2), 'half', W.gapHalf.toFixed(2), 'cy', W.cy.toFixed(2), 'catcher', C.type, C.profile.kind, C.profile.w);
const f0 = C.frameAtS(0);
console.log('catcher start', f0.px.toFixed(2), f0.py.toFixed(2), f0.pz.toFixed(2), 't', f0.tx.toFixed(2), f0.ty.toFixed(2), f0.tz.toFixed(2), 'gap a', gap.a.map((v) => v.toFixed(2)).join(','));
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), { id: 'm8', name: 'Glassy2', material: 'glass', size: 'std', colors: ['#fff'] }, { id: 'm9', name: 'Steelie2', material: 'steel', size: 'big', colors: ['#fff'] }];
const rr = new RNG('race:' + seed);
const race = new Race(world, track, field, { maxTime: 120, afterWinner: 20, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const left = new Map();
let frames = 0;
const loc = (b) => { // relative to the catcher's start frame
  const d = [b.px - f0.px, b.py - f0.py, b.pz - f0.pz];
  return [d[0] * f0.tx + d[1] * f0.ty + d[2] * f0.tz, d[0] * f0.nx + d[1] * f0.ny + d[2] * f0.nz, d[0] * f0.bx + d[1] * f0.by + d[2] * f0.bz];
};
while (race.state === 'running' && frames < 240 * 120) {
  world.step();
  race.afterStep(world.dt);
  if (++frames % 4 === 0) race.update(world.dt * 4);
  for (const rc of race.racers) {
    const b = rc.ball;
    const dx = b.px - W.cx, dz = b.pz - W.cz, rho = Math.hypot(dx, dz);
    const y = b.py - W.floorY(Math.min(rho, W.R));
    if (!left.has(rc) && rho > W.R && y > -1 && y < 2) {
      const a = Math.atan2(dz, dx);
      left.set(rc, { t: world.t, a, v: [b.vx, b.vy, b.vz], marks: [] });
      const L = left.get(rc);
      const sp = Math.hypot(b.vx, b.vz);
      let da = a - W.gapA; da = Math.atan2(Math.sin(da), Math.cos(da));
      console.log(rc.name.padEnd(8), 't', world.t.toFixed(2), 'leaves at', (da / W.gapHalf).toFixed(2), 'gap-halves from centre; speed', sp.toFixed(2), 'vy', b.vy.toFixed(2), 'heading vs chute', (Math.atan2(b.vx * f0.nx + b.vz * f0.nz, b.vx * f0.tx + b.vz * f0.tz) * 57.3).toFixed(0) + 'deg', 'local', loc(b).map((v) => v.toFixed(2)).join(','));
      void L;
    }
    const L = left.get(rc);
    if (L) for (const dt of [0.25, 0.5, 0.8]) if (!L.marks.includes(dt) && world.t - L.t >= dt) { L.marks.push(dt); console.log('   ', rc.name.padEnd(8), '+' + dt, 'local', loc(b).map((v) => v.toFixed(2)).join(',')); }
  }
}
