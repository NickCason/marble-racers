import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';
const w = new World();
const pitch = -0.08;
const t = new Turtle(0, 40, 0, 0, pitch);
const R = 6;
const bank = +(process.argv[2] ?? 0.35);
const frames = t.run(2 * Math.PI * R * 2, { yawRate: () => Math.cos(pitch) / R, bankAt: () => bank });
const ch = w.addPiece(new Channel(frames, makeProfile('half', { w: 2.4, h: 1.0 })));
w.buildGrid();
const b = w.addBall(new Ball(1));
const f = ch.frameAtS(1);
b.setPos(f.px + f.bx * b.r, f.py + f.by * b.r, f.pz + f.bz * b.r);
b.vx = f.tx * 9; b.vy = f.ty * 9; b.vz = f.tz * 9;
for (let i = 0; i <= 240 * 8; i++) {
  if (i % 120 === 0) {
    const s = ch.progress(b);
    const g = ch.frameAtS(Math.max(0, s));
    const lat = (b.px - g.px) * g.nx + (b.py - g.py) * g.ny + (b.pz - g.pz) * g.nz;
    const up = (b.px - g.px) * g.bx + (b.py - g.py) * g.by + (b.pz - g.pz) * g.bz;
    const spin = Math.hypot(b.wx, b.wy, b.wz) * b.r;
    console.log((i / 240).toFixed(1), 's=' + s.toFixed(1), 'v=' + b.speed().toFixed(2), 'spin*r=' + spin.toFixed(2), 'lat=' + lat.toFixed(2), 'up=' + up.toFixed(2), 'air=' + b.airTime.toFixed(2));
  }
  w.step();
}
