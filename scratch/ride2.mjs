import { World, Ball } from '../src/physics/world.js';
import { buildTestTrack } from '../src/track/testTrack.js';
const w = new World();
const pieces = buildTestTrack(w);
const b = w.addBall(new Ball(1, {}));
const f0 = pieces[0].frameAtS(1);
b.setPos(f0.px + f0.bx * 0.6, f0.py + f0.by * 0.6, f0.pz + f0.bz * 0.6);
const T0 = +(process.argv[2] || 17.4), T1 = +(process.argv[3] || 20);
for (let i = 0; i < 240 * T1; i++) {
  w.step();
  if (i / 240 >= T0 && i % 24 === 0) {
    const ps = pieces.map((p, k) => { const s = p.progress(b); return s >= 0 ? k + ':' + s.toFixed(1) : null; }).filter(Boolean);
    console.log((i / 240).toFixed(1), ps.join(' '), 'pos', b.px.toFixed(2), b.py.toFixed(2), b.pz.toFixed(2), 'v', b.speed().toFixed(2), 'vel', b.vx.toFixed(1), b.vy.toFixed(1), b.vz.toFixed(1));
  }
}
