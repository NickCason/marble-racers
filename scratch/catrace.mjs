// cannon trace: each marble's muzzle speed and where it lands vs the catcher;
// where it was when it went off course
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const seed = process.argv[2] || 'ca2';
const ALL = ['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'boost', 'hammers', 'slime', 'board', 'tumbler', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline'];
const OFF = Object.fromEntries(ALL.map((k) => [k, k === 'cannon']));
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12, features: OFF, weights: { cannon: 6 } });
const P = track.all.find((p) => p.type === 'cannon');
const cat = track.route.find((p) => p.type === 'revolution' && p.kind === 'catcher' && p.s0 > 0);
const D = P.D, ax = P.axis;
const L = P.hopperLen + P.barrelLen;
for (const p of track.route) if (p.kind === 'cannon' || (p.type === 'revolution' && p === cat) || p.type === 'cannon') console.log('  ', p.type, p.kind, p.profile ? p.profile.kind + ' w' + p.profile.w.toFixed(2) : '', 's', p.s0.toFixed(1), '..', (p.s0 + p.len).toFixed(1));
console.log('cannon period', P.period.toFixed(2), 'catcher R', cat.R, 'centre dist from muzzle', Math.hypot(cat.cx - (ax[0] + D[0] * L), cat.cz - (ax[2] + D[2] * L)).toFixed(2));
const field = [...TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d })), { id: 'm8', name: 'Glassy2', material: 'glass', size: 'std', colors: ['#fff'] }, { id: 'm9', name: 'Steelie2', material: 'steel', size: 'big', colors: ['#fff'] }];
const rr = new RNG('race:' + seed);
const race = new Race(world, track, field, { maxTime: 150, afterWinner: 30, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const st = new Map();
let frames = 0;
const hd = Math.hypot(D[0], D[2]);
while (race.state === 'running' && frames < 240 * 150) {
  world.step();
  race.afterStep(world.dt);
  if (++frames % 4 === 0) race.update(world.dt * 4);
  for (const rc of race.racers) {
    const b = rc.ball;
    if (process.env.WHO2 === rc.name && world.t > +process.env.T0 && world.t < +process.env.T1 && frames % 8 === 0) {
      const dx = b.px - cat.cx, dz = b.pz - cat.cz;
      console.log('  ', rc.name, 't', world.t.toFixed(2), 'rel catcher along', ((dx * D[0] + dz * D[2]) / hd).toFixed(2), 'side', ((dx * -D[2] + dz * D[0]) / hd).toFixed(2), 'y', (b.py - cat.cy).toFixed(2), 'v', b.vx.toFixed(1), b.vy.toFixed(1), b.vz.toFixed(1), 'hit', b.lastHitKind);
    }
    if (process.env.WHO === rc.name && world.t > +process.env.T0 && world.t < +process.env.T1 && frames % 12 === 0) {
      const a = (b.px - P.B0[0]) * D[0] + (b.py - P.B0[1]) * D[1] + (b.pz - P.B0[2]) * D[2];
      const up = (b.px - P.B0[0]) * P.Bn[0] + (b.py - P.B0[1]) * P.Bn[1] + (b.pz - P.B0[2]) * P.Bn[2];
      const N = [D[1] * P.Bn[2] - D[2] * P.Bn[1], D[2] * P.Bn[0] - D[0] * P.Bn[2], D[0] * P.Bn[1] - D[1] * P.Bn[0]];
      const side = (b.px - P.B0[0]) * N[0] + (b.py - P.B0[1]) * N[1] + (b.pz - P.B0[2]) * N[2];
      console.log('  ', rc.name, 't', world.t.toFixed(2), 'a', a.toFixed(2), 'up', up.toFixed(2), 'side', side.toFixed(2), 'v', Math.hypot(b.vx, b.vy, b.vz).toFixed(1), 'prog', rc.progress.toFixed(1), 'piston s', P.s.toFixed(2));
    }
    const s = st.get(rc) || { shot: false, landed: false };
    st.set(rc, s);
    const a = (b.px - ax[0]) * D[0] + (b.py - ax[1]) * D[1] + (b.pz - ax[2]) * D[2];
    const off = Math.hypot(b.px - ax[0] - D[0] * a, b.py - ax[1] - D[1] * a, b.pz - ax[2] - D[2] * a);
    if (!s.shot && a > L && off < 1.5) { s.shot = true; s.v = Math.hypot(b.vx, b.vy, b.vz); s.t = world.t; }
    if (s.shot && !s.landed && b.py < cat.cy + cat.depth + 0.6) {
      s.landed = true;
      const dx = b.px - cat.cx, dz = b.pz - cat.cz;
      const along = (dx * D[0] + dz * D[2]) / hd, side = (dx * -D[2] + dz * D[0]) / hd;
      if (Math.hypot(dx, dz) > cat.R) console.log('   MISS details: y', (b.py - cat.cy).toFixed(2), 'v', b.vx.toFixed(1), b.vy.toFixed(1), b.vz.toFixed(1));
      console.log(rc.name.padEnd(4), b.r.toFixed(2), 'muzzle', s.v.toFixed(1), 'at', s.t.toFixed(1), 'lands along', along.toFixed(2), 'side', side.toFixed(2), Math.hypot(dx, dz) > cat.R ? 'MISS' : '');
    }
  }
}
for (const e of race.events.filter((e) => e.type === 'rescue')) {
  const b = e.racer.ball;
  console.log('rescue', e.racer.name, e.why, 'at progress', e.at.toFixed(0), 't', e.t.toFixed(1));
}
