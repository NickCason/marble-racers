// Whirlpool micro-sim: the dish alone; marbles dropped in near the middle
// (each kind, one at a time); how long until each is out of the gap.
//   node scratch/whsim.mjs [k] [w] [gapW] [R]
import { World, Ball } from '../src/physics/world.js';
import { Whirlpool } from '../src/track/obstacles.js';
import { ballProps } from '../src/marbles/physics.js';
import { TEST_FIELD } from '../src/race/validate.js';
const k = +(process.argv[2] || 0.17), w = +(process.argv[3] || 1.2), gapW = +(process.argv[4] || 3.1), R = +(process.argv[5] || 4.8);
const out = [];
for (const def of TEST_FIELD) {
  const times = [];
  for (let trial = 0; trial < 6; trial++) {
    const world = new World();
    const wp = new Whirlpool(0, 10, 0, { R, k, w, gapA: trial * 1.05, gapW, guardA: trial * 1.05 + Math.PI, guardHalf: 0.8 });
    world.addPiece(wp);
    world.buildGrid();
    const b = world.addBall(new Ball(1, ballProps({ id: 'x', colors: ['#fff'], ...def })));
    b.setPos(-1.2, 10 + k * R + 1.6 + b.r, 0);
    b.vx = 4.5;
    let t = 0;
    for (; t < 60; t += world.dt) {
      world.step();
      if (Math.hypot(b.px, b.pz) > R + 0.5) break;
    }
    times.push(t);
  }
  out.push(`${def.name.padEnd(8)} ${times.map((x) => x.toFixed(1).padStart(5)).join(' ')}`);
}
console.log(`k ${k} w ${w} gapW ${gapW} R ${R}`);
console.log(out.join('\n'));
