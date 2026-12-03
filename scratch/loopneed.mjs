// minimum dive drop for each test marble to make a loop of radius R, starting slow
import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';
import * as B from '../src/track/builders.js';
import { ballProps } from '../src/marbles/physics.js';
import { TEST_FIELD } from '../src/race/validate.js';
const R = +(process.argv[2] || 2.8);
const DEG = Math.PI / 180;
function makes(def, deep, L) {
  const w = new World();
  const t = new Turtle(0, 60, 0, 0, -5 * DEG);
  const tube = makeProfile('tube', { w: 2.2 });
  const a = w.addPiece(new Channel(B.straight(t, 4, -5 * DEG), tube));
  const d = w.addPiece(new Channel(B.dive(t, L, deep, 0), tube));
  const y0 = 60, ydive = t.y;
  const lp = w.addPiece(new Channel(B.loop(t, R, 3.4), tube));
  const out = w.addPiece(new Channel(B.straight(t, 8, -5 * DEG), tube));
  w.buildGrid();
  const b = w.addBall(new Ball(1, ballProps(def)));
  const f = a.frameAtS(1);
  b.setPos(f.px + f.bx * (b.r + 0.02), f.py + f.by * (b.r + 0.02), f.pz + f.bz * (b.r + 0.02));
  // slow entry ~4 u/s, rolling
  b.vx = f.tx * 4; b.vy = f.ty * 4; b.vz = f.tz * 4;
  b.wx = (f.by * b.vz - f.bz * b.vy) / b.r; b.wy = (f.bz * b.vx - f.bx * b.vz) / b.r; b.wz = (f.bx * b.vy - f.by * b.vx) / b.r;
  let vEntry = 0;
  for (let i = 0; i < 240 * 12; i++) {
    w.step();
    if (vEntry === 0 && lp.progress(b) >= 0) vEntry = b.speed();
    if (out.progress(b) > 2) return { ok: true, drop: y0 - ydive, vEntry };
  }
  return { ok: false, drop: y0 - ydive, vEntry };
}
for (const def of TEST_FIELD) {
  let res = null;
  for (let deep = 20; deep <= 60; deep += 4) {
    const r = makes(def, -deep * DEG, 16);
    if (r.ok) { res = { deep, ...r }; break; }
  }
  console.log(def.name.padEnd(8), def.material.padEnd(7), def.size.padEnd(5), res ? `needs dive ${res.deep}deg drop=${res.drop.toFixed(1)} vEntry=${res.vEntry.toFixed(1)}` : 'never');
}
