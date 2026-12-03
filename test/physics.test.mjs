import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, Ball } from '../src/physics/world.js';
import { Turtle } from '../src/physics/path.js';
import { makeProfile } from '../src/physics/profile.js';
import { Channel } from '../src/track/channel.js';

function straightWorld(pitchDeg, kind = 'half', len = 60) {
  const w = new World();
  const t = new Turtle(0, 20, 0, 0, (pitchDeg * Math.PI) / 180);
  const frames = t.run(len, {});
  const prof = makeProfile(kind, { w: 2.4, h: 1.0 });
  const ch = w.addPiece(new Channel(frames, prof));
  w.buildGrid();
  return { w, ch };
}

function restOn(ch, b, s = 1) {
  const f = ch.frameAtS(s);
  // centre one radius above the floor along the floor normal
  b.setPos(f.px + f.bx * b.r, f.py + f.by * b.r, f.pz + f.bz * b.r);
}

test('a marble rolls down an incline at (5/7) g sin(theta)', () => {
  const { w, ch } = straightWorld(-6);
  const b = w.addBall(new Ball(1, { crr: 0, air: 0 }));
  restOn(ch, b, 2);
  // settle, then measure acceleration along the slope over 1 s
  for (let i = 0; i < 24; i++) w.step();
  const v0 = b.speed();
  for (let i = 0; i < 240; i++) w.step();
  const v1 = b.speed();
  const a = v1 - v0;
  const expect = (5 / 7) * w.gravity * Math.sin((6 * Math.PI) / 180);
  assert.ok(Math.abs(a - expect) / expect < 0.03, `a=${a.toFixed(4)} expected ${expect.toFixed(4)}`);
  // rolling without slipping: |w| r == |v|
  const spin = Math.hypot(b.wx, b.wy, b.wz) * b.r;
  assert.ok(Math.abs(spin - v1) / v1 < 0.02, `spin*r=${spin} v=${v1}`);
});

test('a hollow marble rolls slower (g sin / (1 + 2/3))', () => {
  const { w, ch } = straightWorld(-6);
  const b = w.addBall(new Ball(1, { crr: 0, air: 0, k: 2 / 3 }));
  restOn(ch, b, 2);
  for (let i = 0; i < 24; i++) w.step();
  const v0 = b.speed();
  for (let i = 0; i < 240; i++) w.step();
  const a = b.speed() - v0;
  const expect = (3 / 5) * w.gravity * Math.sin((6 * Math.PI) / 180);
  assert.ok(Math.abs(a - expect) / expect < 0.03, `a=${a} expected ${expect}`);
});

test('a marble stays in the channel and on the floor', () => {
  for (const kind of ['u', 'half', 'tube', 'v', 'rails']) {
    const { w, ch } = straightWorld(-4, kind);
    const b = w.addBall(new Ball(1));
    restOn(ch, b, 2);
    b.py += 0.4; // drop it in
    let maxLat = 0;
    for (let i = 0; i < 240 * 8; i++) {
      w.step();
      const s = ch.progress(b);
      if (s < 0) break;
      const f = ch.frameAtS(s);
      const lat = Math.abs((b.px - f.px) * f.nx + (b.py - f.py) * f.ny + (b.pz - f.pz) * f.nz);
      maxLat = Math.max(maxLat, lat);
    }
    const s = ch.progress(b);
    assert.ok(s > 10 || s < 0, `${kind}: progressed ${s}`);
    assert.ok(maxLat < 0.8, `${kind}: wandered ${maxLat}`);
    assert.ok(b.py > 0, `${kind}: fell through (y=${b.py})`);
  }
});

test('two marbles collide and conserve momentum', () => {
  const w = new World();
  w.gravity = 0;
  const a = w.addBall(new Ball(1, { eBall: 1, air: 0 }));
  const b = w.addBall(new Ball(2, { eBall: 1, air: 0 }));
  a.setPos(0, 0, 0);
  b.setPos(2, 0, 0);
  a.vx = 5;
  w.buildGrid();
  for (let i = 0; i < 240; i++) w.step();
  const p = a.m * a.vx + b.m * b.vx;
  assert.ok(Math.abs(p - 5) < 1e-6, `momentum ${p}`);
  assert.ok(a.vx < 0.2 && b.vx > 4.8, `a=${a.vx} b=${b.vx}`);
});

test('a heavy marble shoves a light one', () => {
  const w = new World();
  w.gravity = 0;
  const heavy = w.addBall(new Ball(1, { density: 3 }));
  const light = w.addBall(new Ball(2, { density: 0.5 }));
  heavy.setPos(0, 0, 0);
  light.setPos(2, 0, 0);
  heavy.vx = 4;
  w.buildGrid();
  for (let i = 0; i < 240; i++) w.step();
  assert.ok(heavy.vx > 1.5, `heavy kept going ${heavy.vx}`);
  assert.ok(light.vx > heavy.vx, `light flew ${light.vx}`);
});

test('no tunnelling through a wall at 40 units/s', () => {
  const { w, ch } = straightWorld(0, 'u');
  const b = w.addBall(new Ball(1));
  restOn(ch, b, 20);
  const f = ch.frameAtS(20);
  // fire it sideways into the wall
  b.vx = f.nx * 40; b.vy = f.ny * 40; b.vz = f.nz * 40;
  for (let i = 0; i < 60; i++) w.step();
  const g = ch.frameAtS(20);
  const lat = (b.px - g.px) * g.nx + (b.py - g.py) * g.ny + (b.pz - g.pz) * g.nz;
  assert.ok(Math.abs(lat) < 1.2 + 0.01, `escaped: lateral ${lat}`);
});

test('a banked helix keeps a fast marble in', () => {
  const w = new World();
  const t = new Turtle(0, 40, 0, 0, -0.08);
  const R = 6;
  const frames = t.run(2 * Math.PI * R * 2, {
    yawRate: () => Math.cos(0.08) / R,
    bankAt: () => 0.35,
  });
  const ch = w.addPiece(new Channel(frames, makeProfile('half', { w: 2.4, h: 1.0 })));
  w.buildGrid();
  const b = w.addBall(new Ball(1));
  restOn(ch, b, 1);
  const f = ch.frameAtS(1);
  b.vx = f.tx * 9; b.vy = f.ty * 9; b.vz = f.tz * 9;
  // rolling, not sliding: w = (n x v) / r
  b.wx = (f.by * b.vz - f.bz * b.vy) / b.r;
  b.wy = (f.bz * b.vx - f.bx * b.vz) / b.r;
  b.wz = (f.bx * b.vy - f.by * b.vx) / b.r;
  let last = 0;
  for (let i = 0; i < 240 * 9; i++) {
    w.step();
    const s = ch.progress(b);
    if (s < 0) break;
    last = s;
  }
  assert.ok(last > ch.len - 3 || ch.progress(b) < 0 && b.py > 20, `stopped at ${last} of ${ch.len}, y=${b.py}`);
});
