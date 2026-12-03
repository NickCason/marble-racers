import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';
import * as B from '../src/track/builders.js';
const v0 = +(process.argv[2] || 14);
const w = new World();
const t = new Turtle(0, 10, 0, 0, 0);
const tube = makeProfile('tube', { w: 2.0 });
const a = w.addPiece(new Channel(B.straight(t, 6, 0), tube));
const L = w.addPiece(new Channel(B.loop(t, 3.0, 2.2), tube));
const c = w.addPiece(new Channel(B.straight(t, 10, 0), tube));
w.buildGrid();
const b = w.addBall(new Ball(1, {}));
const f = a.frameAtS(1);
b.setPos(f.px + f.bx * 0.5, f.py + f.by * 0.5, f.pz + f.bz * 0.5);
b.vx = f.tx * v0; b.vy = f.ty * v0; b.vz = f.tz * v0;
b.wx = (f.by * b.vz - f.bz * b.vy) / b.r; b.wy = (f.bz * b.vx - f.bx * b.vz) / b.r; b.wz = (f.bx * b.vy - f.by * b.vx) / b.r;
for (let i = 0; i < 240 * 4; i++) {
  w.step();
  if (i % 24 === 0) {
    const ps = [a, L, c].map((p) => p.progress(b).toFixed(1));
    const h = L.hints[b.id];
    console.log((i / 240).toFixed(2), 'prog', ps.join(' '), 'hint', h, 'pos', b.px.toFixed(2), b.py.toFixed(2), b.pz.toFixed(2), 'v', b.speed().toFixed(2), 'air', b.airTime.toFixed(2));
  }
  if (b.py < 0) { console.log('FELL'); break; }
}
