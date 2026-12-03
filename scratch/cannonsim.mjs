// Cannon micro-sim: the hopper, barrel and piston alone. Marbles dropped in
// (one at a time and in a queue); the speed each leaves the muzzle at.
//   node scratch/cannonsim.mjs [stroke] [fireT] [elevDeg] [barrelLen]
import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';
import * as B from '../src/track/builders.js';
import { CannonPiston } from '../src/track/obstacles.js';
import { ballProps } from '../src/marbles/physics.js';
const stroke = +(process.argv[2] || 0.9), fireT = +(process.argv[3] || 0.06), elevD = +(process.argv[4] || 34), bl = +(process.argv[5] || 2.4);
const DEG = Math.PI / 180, elev = elevD * DEG, Rb = 0.86;
const D = [0, Math.sin(elev), Math.cos(elev)], Bn = [0, Math.cos(elev), -Math.sin(elev)];
const B0 = [0, 20, 0];
const defs = [
  { size: 'std', material: 'glass' }, { size: 'std', material: 'steel' }, { size: 'big', material: 'rubber' }, { size: 'small', material: 'wood' },
  { size: 'mini', material: 'glass' }, { size: 'big', material: 'steel' }, { size: 'std', material: 'rubber' }, { size: 'std', material: 'wood' },
];
const run = (queue) => {
  const world = new World();
  const ht = new Turtle(B0[0], B0[1], B0[2], 0, elev);
  const hopper = new Channel(B.straight(ht, 2.2, elev), makeProfile('u', { w: Rb * 2, h: 1.5, rf: 0.5 }), { material: 'metal' });
  const barrel = new Channel(B.straight(ht, bl, elev), makeProfile('tube', { w: Rb * 2 }), { material: 'metal' });
  const piston = new CannonPiston(B0, D, Bn, Rb, { period: 2.5, phase: -1.5, stroke, fireT });
  for (const p of [hopper, barrel, piston]) world.addPiece(p);
  world.buildGrid();
  const L = 2.2 + bl;
  const out = [];
  queue.forEach((def, i) => {
    const b = world.addBall(new Ball(i + 1, ballProps({ id: 'x' + i, colors: ['#fff'], ...def })));
    // in the hopper, a little apart, up the slope
    const a = 0.6 + i * 1.05;
    b.setPos(B0[0] + D[0] * a + Bn[0] * (b.r + 0.05), B0[1] + D[1] * a + Bn[1] * (b.r + 0.05), B0[2] + D[2] * a + Bn[2] * (b.r + 0.05));
    b.def = def;
  });
  const done = new Set();
  for (let k = 0; k < 240 * 4; k++) {
    world.step();
    for (const b of world.balls) {
      if (done.has(b)) continue;
      const a = (b.px - B0[0]) * D[0] + (b.py - B0[1]) * D[1] + (b.pz - B0[2]) * D[2];
      if (a > L) { done.add(b); out.push(`${b.def.size}/${b.def.material} ${Math.hypot(b.vx, b.vy, b.vz).toFixed(1)}@${world.t.toFixed(2)}`); }
    }
  }
  return out;
};
console.log('stroke', stroke, 'fireT', fireT, 'piston', (stroke / fireT).toFixed(1), 'elev', elevD, 'barrel', bl);
for (const d of defs) console.log(' alone:', run([d]).join(' ') || 'never left');
console.log(' queue of 3:', run(defs.slice(0, 3)).join('  '));
console.log(' queue of 4:', run(defs.slice(4, 8)).join('  '));
