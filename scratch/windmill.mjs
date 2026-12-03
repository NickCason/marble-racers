// Windmill micro-sim: the generator's windmill channel with one paddle
// wheel, every test-field marble through it (alone, then as a pack). Per
// marble: how long to get past the wheel, and the worst overlap of a paddle
// into it (what shows as a paddle clipping through a ball).
//   node scratch/windmill.mjs [R] [n] [gap] [omega]
import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';
import * as B from '../src/track/builders.js';
import { PaddleWheel } from '../src/track/pieces.js';
import { ballProps } from '../src/marbles/physics.js';
import { TEST_FIELD } from '../src/race/validate.js';
const R = +(process.argv[2] || 1.25), n = +(process.argv[3] || 4), gap = +(process.argv[4] || 0.18), omega = +(process.argv[5] || 2.2);
const DEG = Math.PI / 180;
const W = +(process.env.WIDTH || 2.65);
const build = (phase) => {
  const world = new World();
  const t = new Turtle(0, 30, 0, 0, -6.5 * DEG);
  const ch = new Channel(B.straight(t, 13, -6.5 * DEG), makeProfile('u', { w: 2.8, h: 1.7, rf: 0.5 }), {});
  const f = ch.frameAtS(6.5);
  const wheel = new PaddleWheel(f, W, { R, n, gap, omega, phase, shove: process.env.SHOVE !== '0' });
  world.addPiece(ch);
  world.addPiece(wheel);
  world.buildGrid();
  return { world, ch, wheel };
};
// signed distance from a point to the wheel's paddle boxes (as in collide)
const paddleDist = (wheel, b) => {
  const { hub, T, B: Bv, N } = wheel;
  let best = 99;
  for (let k = 0; k < wheel.n; k++) {
    const th = wheel.angle + (k * Math.PI * 2) / wheel.n;
    const c = Math.cos(th), s = Math.sin(th);
    const V = [-Bv[0] * c + T[0] * s, -Bv[1] * c + T[1] * s, -Bv[2] * c + T[2] * s];
    const Wv = [V[1] * N[2] - V[2] * N[1], V[2] * N[0] - V[0] * N[2], V[0] * N[1] - V[1] * N[0]];
    const h = wheel.R / 2 + 0.05;
    const C = [hub[0] + V[0] * h, hub[1] + V[1] * h, hub[2] + V[2] * h];
    const d = [b.px - C[0], b.py - C[1], b.pz - C[2]];
    const dot = (a, u) => a[0] * u[0] + a[1] * u[1] + a[2] * u[2];
    const q = [Math.abs(dot(d, N)) - (wheel.width / 2 - 0.05), Math.abs(dot(d, V)) - wheel.R / 2, Math.abs(dot(d, Wv)) - 0.07];
    const out = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0));
    const inn = Math.min(Math.max(q[0], q[1], q[2]), 0);
    best = Math.min(best, out + inn);
  }
  return best;
};
const run = (defs, phase, label) => {
  const { world, ch, wheel } = build(phase);
  const balls = defs.map((def, i) => {
    const b = world.addBall(new Ball(i + 1, ballProps({ id: 'x' + i, colors: ['#fff'], ...def })));
    const f = ch.frameAtS(0.8 + i * 1.35);
    b.setPos(f.px + f.bx * (b.r + 0.02), f.py + f.by * (b.r + 0.02), f.pz + f.bz * (b.r + 0.02));
    b.vx = f.tx * 3; b.vy = f.ty * 3; b.vz = f.tz * 3;
    b.def = def;
    b.worst = 0;
    b.past = null;
    return b;
  });
  const sWheel = 6.5;
  for (let k = 0; k < 240 * 14; k++) {
    world.step();
    wheel.animate(world.t);
    for (const b of balls) {
      const pen = b.r - paddleDist(wheel, b);
      if (pen > b.worst) {
        b.worst = pen;
        const hx = b.px - wheel.hub[0], hy = b.py - wheel.hub[1], hz = b.pz - wheel.hub[2];
        b.at = `t${world.t.toFixed(2)} along${(hx * wheel.T[0] + hy * wheel.T[1] + hz * wheel.T[2]).toFixed(2)} up${(hx * wheel.B[0] + hy * wheel.B[1] + hz * wheel.B[2] + wheel.R + wheel.gap).toFixed(2)} side${(hx * wheel.N[0] + hy * wheel.N[1] + hz * wheel.N[2]).toFixed(2)} v(${b.vx.toFixed(1)},${b.vy.toFixed(1)},${b.vz.toFixed(1)}) ang${(((wheel.angle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2) * 57.3).toFixed(0)}`;
      }
      const s = (b.px - ch.frameAtS(0).px) * ch.frameAtS(0).tx + (b.py - ch.frameAtS(0).py) * ch.frameAtS(0).ty + (b.pz - ch.frameAtS(0).pz) * ch.frameAtS(0).tz;
      if (b.past === null && s > sWheel + 1.8) b.past = world.t;
    }
  }
  return balls.map((b) => ({ name: b.def.name, size: b.def.size, r: b.r, t: b.past, pen: b.worst, label, at: b.at, phase }));
};
console.log(`R ${R} n ${n} gap ${gap} omega ${omega} width ${W}`);
const rows = [];
for (const phase of [0, 0.8, 1.6]) {
  for (const d of TEST_FIELD) rows.push(...run([d], phase, 'alone'));
  rows.push(...run(TEST_FIELD, phase, 'pack'));
}
const by = {};
for (const r of rows) {
  const k = `${r.name} (${r.size} ${r.r})`;
  const e = (by[k] = by[k] || { stuck: 0, n: 0, pen: 0, tmax: 0 });
  e.n++;
  if (r.t === null) e.stuck++;
  else e.tmax = Math.max(e.tmax, r.t);
  if (r.pen > e.pen) { e.pen = r.pen; e.at = `${r.label} phase${r.phase} ${r.at}`; }
}
for (const [k, e] of Object.entries(by)) console.log(k.padEnd(28), `stuck ${e.stuck}/${e.n}`, `slowest ${e.tmax.toFixed(1)}s`, `worst overlap ${e.pen.toFixed(3)}`, process.env.WHERE ? e.at : '');
