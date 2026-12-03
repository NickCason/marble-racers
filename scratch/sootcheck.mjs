// Soot containment: a headless race with the volcano's soot running; how
// many flying grains end up outside their channel's walls (or a tube's
// roof), and how many clouds spill past the walls or into what's above.
//   node scratch/sootcheck.mjs [seed] [old]   (old: the containment off)
import { World } from '../src/physics/world.js';
import { generateTrack } from '../src/track/generator.js';
import { Race } from '../src/race/race.js';
import { RNG } from '../src/rng.js';
import { TEST_FIELD } from '../src/race/validate.js';
import { Soot } from '../src/render/soot.js';
const seed = process.argv[2] || 'g8';
const old = process.argv[3] === 'old';
const world = new World();
const track = generateTrack(world, seed, { length: 'medium', racers: 12, scene: 'volcano' });
const scene = { add() {}, remove() {} };
const soot = new Soot(scene, track);
if (old) soot.contain = false;
const field = TEST_FIELD.map((d, k) => ({ id: 'm' + k, colors: ['#fff'], ...d }));
const rr = new RNG('race:' + seed);
const race = new Race(world, track, field, { maxTime: 90, afterWinner: 10, rand: () => rr.float(0, 1) });
for (let k = 0; k < 120; k++) world.step();
race.go();
const balls = race.racers.map((r) => r.ball);
let frames = 0, samples = 0, out = 0, outTube = 0, roofed = 0, cloudSpill = 0, cloudSamples = 0, cloudUp = 0;
const cam = { fov: 50 };
while (race.state === 'running' && frames < 240 * 90) {
  world.step();
  race.afterStep(world.dt);
  if (++frames % 4) continue;
  race.update(world.dt * 4);
  soot.update(world.dt * 4, balls, cam, 800);
  for (const i of soot.active) {
    if (soot.life[i] < 0) continue;
    const F = soot.frame, q = i * 9, k = i * 3;
    const dx = soot.pos[k] - F[q], dy = soot.pos[k + 1] - F[q + 1], dz = soot.pos[k + 2] - F[q + 2];
    const lat = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
    const up = dx * F[q + 6] + dy * F[q + 7] + dz * F[q + 8];
    const prof = soot.profs[soot.profOf[i]];
    samples++;
    // outside = past the wall's outer face (the outline's true geometry)
    const inner = prof.w / 2 + prof.t / 2 + 0.03;
    if (prof.closed) {
      const arc = prof.prims.length === 1 && prof.prims[0].r ? prof.prims[0] : null;
      const outside = arc ? Math.hypot(lat - arc.cx, up - arc.cy) > arc.r + prof.t / 2 + 0.03 : Math.abs(lat) > inner || up > prof.h + prof.t / 2 + 0.03;
      if (outside) { out++; outTube++; }
    } else if (up < prof.h - 0.05 && Math.abs(lat) > inner) out++;
    else if (up >= prof.h - 0.05) roofed++;
  }
  for (let j = 0; j < soot.clife.length; j++) {
    if (soot.clife[j] > 1.4) continue;
    const gi = soot.cgrain[j];
    cloudSamples++;
    if (gi < 0) continue;
    const F = soot.frame, q = gi * 9, k = j * 3;
    const dx = soot.cpos[k] - F[q], dy = soot.cpos[k + 1] - F[q + 1], dz = soot.cpos[k + 2] - F[q + 2];
    const lat = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
    const up = dx * F[q + 6] + dy * F[q + 7] + dz * F[q + 8];
    const prof = soot.profs[soot.profOf[gi]];
    const rad = soot.csize[j] / 2;
    if ((prof.closed || up < prof.h) && Math.abs(lat) + rad > prof.w / 2 + 0.1) cloudSpill++;
    if (soot.cceil[j] < 1e8 && soot.cpos[k + 1] + rad * 0.5 > soot.cceil[j] + 0.2) cloudUp++;
  }
}
const pc = (a, b) => (b ? ((100 * a) / b).toFixed(2) + '%' : '-');
console.log(`${seed}${old ? ' (old)' : ''}: grains ${soot.n}; flying-grain samples ${samples}: outside their channel ${pc(out, samples)} (tubes ${outTube}); over open walls ${pc(roofed, samples)}; cloud samples ${cloudSamples}: spilling past walls ${pc(cloudSpill, cloudSamples)}, into what's above ${pc(cloudUp, cloudSamples)}`);
