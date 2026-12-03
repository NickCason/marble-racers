// Plinko escapes: race many tracks headless and report every marble that
// leaves a plinko board other than through its exit, with where it left.
//   node scratch/plinkoesc.mjs N
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
const n = +(process.argv[2] || 30);
let boards = 0, escapes = 0;
for (let i = 0; i < n; i++) {
  const seed = 'g' + i;
  const world = new World();
  let track;
  try { track = generateTrack(world, seed, { length: 'medium', racers: 12 }); } catch { continue; }
  const pks = track.route.map((p, k) => [p, k]).filter(([p]) => p.type === 'plinko');
  if (!pks.length) continue;
  boards += pks.length;
  const rr = new RNG('race:' + seed);
  const race = new Race(world, track, TEST_FIELD, { maxTime: 240, afterWinner: 60, rand: () => rr.float(0, 1) });
  for (let k = 0; k < 120; k++) world.step();
  race.go();
  const dt = world.dt;
  let frames = 0;
  const last = new Map();
  while (race.state === 'running') {
    world.step();
    race.afterStep(dt);
    if (++frames % 4 === 0) race.update(dt * 4);
    if (frames % 2) continue;
    for (const r of race.racers) {
      if (r.rescue) continue;
      for (const [p, k] of pks) {
        const [d, l, nn] = p._local(r.ball);
        const inside = d > -1 && d < p.len + 0.3 && Math.abs(l) < p.W / 2 + 0.6 && nn > -0.8 && nn < p.cover + 0.8;
        const key = r.name + ':' + k;
        const was = last.get(key);
        if (was && !inside) {
          // left: fine if out of the bottom near the middle, into the exit
          const ok = was.d > p.len - 1.5 && Math.abs(was.l) < p.exitW / 2 + 0.6 && was.n < p.cover;
          if (!ok) {
            escapes++;
            console.log(`${seed} plinko#${k} ${r.name} left at d=${was.d.toFixed(2)}/${p.len.toFixed(1)} l=${was.l.toFixed(2)}/${(p.W / 2).toFixed(2)} n=${was.n.toFixed(2)} (cover ${p.cover}) v=${was.v} t=${race.t.toFixed(1)}`);
          }
        }
        last.set(key, inside ? { d, l, n: nn, v: Math.hypot(r.ball.vx, r.ball.vy, r.ball.vz).toFixed(1) } : null);
      }
    }
  }
}
console.log(`${boards} plinko boards, ${escapes} escapes`);
