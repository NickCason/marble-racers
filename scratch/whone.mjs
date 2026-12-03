import { World, Ball } from '../src/physics/world.js';
import { Whirlpool } from '../src/track/obstacles.js';
import { ballProps } from '../src/marbles/physics.js';
const R = 4.8, k = 0.17, w = 1.2;
const world = new World();
const wp = new Whirlpool(0, 10, 0, { R, k, w, gapA: +(process.env.GA || 0), gapW: 3.1, guardA: +(process.env.GA || 0) + Math.PI, guardHalf: 0.8 });
world.addPiece(wp);
world.buildGrid();
const b = world.addBall(new Ball(1, ballProps({ id: 'x', colors: ['#fff'], material: process.env.MAT || 'glass', size: process.env.SIZE || 'std' })));
b.setPos(-1.2, 10 + k * R + 1.6 + b.r, 0);
b.vx = 4.5;
let n = 0;
for (let t = 0; t < 8; t += world.dt) {
  world.step();
  if (++n % 40) continue;
  const rho = Math.hypot(b.px, b.pz), a = Math.atan2(b.pz, b.px);
  let near = 9, which = -1;
  for (let i = 0; i < wp.ribs; i++) { let d = a - wp.ribAngle(i); d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < Math.abs(near)) { near = d; which = i; } }
  console.log('t', world.t.toFixed(2), 'rho', rho.toFixed(2), 'ang', (a * 57.3).toFixed(0), 'y', (b.py - wp.floorY(Math.min(rho, R))).toFixed(2), 'v', Math.hypot(b.vx, b.vy, b.vz).toFixed(2), 'nearest rib', which, (near * 57.3).toFixed(0) + 'deg', 'inGap', wp.inGap(b.px, b.pz));
}
