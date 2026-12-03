// The knockout and the order-shakers (track/generator.js f_kickback,
// f_cannon, f_whirlpool, f_seesaw, f_trampoline).
//
// Every one of them runs on its own clock and never looks at where the
// marbles are, so it shuffles the field by luck alone: who is under the
// glove when it punches, who is in the breech when the cannon fires, who
// reaches the gap as the whirlpool comes round, who is on the plank when it
// tips, how each pad happens to be moving when a marble lands on it.

import { profileContacts } from '../physics/profile.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const sst = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const phaseOf = (t, period, phase) => ((((t + phase) % period) + period) % period);
const bboxOf = (pts, pad) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  return [mn[0] - pad, mn[1] - pad, mn[2] - pad, mx[0] + pad, mx[1] + pad, mx[2] + pad];
};
const _buf = new Float64Array(24);

// ---------------------------------------------------------------------------
// The Knockout: a spring-loaded boxing glove hanging under the roof of a
// glass tunnel. Every couple of seconds it punches back up the tunnel and
// along its floor - whoever is in the way goes flying back the way they came.
export class Kickback {
  // f: the tunnel's frame where the glove hangs; prof: the tunnel's outline
  constructor(f, prof, opts = {}) {
    this.type = 'kickback';
    this.feature = opts.feature || 'THE KNOCKOUT';
    this.period = opts.period ?? 2.3;
    this.phase = opts.phase ?? 0;
    this.out = 0.3; // seconds to punch out
    this.hold = 0.12;
    this.back = 0.55;
    this.rg = 0.5; // the glove's radius
    const p = [f.px, f.py, f.pz], T = [f.tx, f.ty, f.tz], B = [f.bx, f.by, f.bz];
    this.T = T;
    this.B = B;
    this.N = [f.nx, f.ny, f.nz];
    // up under the roof at rest; out along the floor, back up the tunnel
    this.P0 = add(add(p, mul(B, prof.h - this.rg - 0.18)), mul(T, 0.35));
    this.P1 = add(add(p, mul(B, this.rg + 0.04)), mul(T, -1.65));
    const d = sub(this.P1, this.P0);
    this.reach = len(d);
    this.A = norm(d);
    this.root = add(this.P0, mul(this.A, -0.95)); // where the rod comes out of its box
    this.pos = this.P0.slice();
    this.vel = [0, 0, 0];
    this.x = 0;
    this.firing = false;
    this.hitAt = -9; // race time it last landed a punch (the POW)
    this.index = -1;
    this.s0 = 0;
    this.aabb = bboxOf([this.P0, this.P1, this.root], 1.0);
  }

  _ext(t) {
    const u = phaseOf(t, this.period, this.phase);
    if (u < this.out) return [u / this.out, 1 / this.out];
    if (u < this.out + this.hold) return [1, 0];
    if (u < this.out + this.hold + this.back) {
      const k = (u - this.out - this.hold) / this.back;
      return [1 - sst(k), -6 * k * (1 - k) / this.back];
    }
    return [0, 0];
  }

  animate(t) {
    const [x, rate] = this._ext(t);
    this.x = x;
    this.pos = add(this.P0, mul(this.A, this.reach * x));
    this.vel = mul(this.A, this.reach * rate);
    this.firing = rate > 0;
    this.t = t;
  }

  collide(b, world) {
    const r = b.r;
    // the glove
    const d = sub([b.px, b.py, b.pz], this.pos);
    const dl = len(d);
    const reach = r + this.rg;
    if (dl < reach && dl > 1e-6) {
      const n = mul(d, 1 / dl);
      // a soft glove: it hands on its own speed, barely any bounce of its own
      world.contact(b, n[0], n[1], n[2], reach - dl, this.vel[0], this.vel[1], this.vel[2], 13, 0.15, 0.6);
      if (this.firing) this.hitAt = this.t ?? 0;
    }
    // the rod back into its box
    const ab = sub(this.pos, this.root);
    const L2 = dot(ab, ab) || 1;
    const u = Math.max(0, Math.min(1, dot(sub([b.px, b.py, b.pz], this.root), ab) / L2));
    const q = add(this.root, mul(ab, u));
    const e = sub([b.px, b.py, b.pz], q);
    const el = len(e);
    if (el < r + 0.12 && el > 1e-6) {
      const n = mul(e, 1 / el);
      world.contact(b, n[0], n[1], n[2], r + 0.12 - el, this.vel[0] * u, this.vel[1] * u, this.vel[2] * u, 3);
    }
  }

  progress() {
    return -1;
  }

  // POW: the glove landing one is a punch; anything else a plain knock
  impactSound(snd, e, c) {
    if (e.kind !== 13) return false;
    snd.play('punch', Math.min(1, c.L * 2.2), c.jit, c.pan);
    snd.play(c.mA.voice, c.L * 0.4 * Math.min(1, c.mA.hard), c.sizeRate, c.pan);
    return true;
  }
}

// ---------------------------------------------------------------------------
// The Whirlpool: a wide dish turning steadily, highest in the middle, with
// a fixed rim wall round it and a single gap. Marbles drop in near the
// middle, roll out to the rim and ride round it; at the gap they shoot out
// along the tangent into the next chute. Miss it - be on the inside as it
// comes by - and round you go again.
export class Whirlpool {
  // (cx, cy, cz): the centre, cy the floor's height at the rim
  constructor(cx, cy, cz, opts = {}) {
    this.type = 'whirlpool';
    this.feature = opts.feature || 'THE WHIRLPOOL';
    this.cx = cx; this.cy = cy; this.cz = cz;
    this.R = opts.R ?? 4.6;
    this.k = opts.k ?? 0.17; // how much higher the middle is, per unit in
    this.w = opts.w ?? 1.2; // turning, rad/s (+ one way, - the other)
    this.wallH = opts.wallH ?? 1.8;
    this.gapA = opts.gapA ?? 0; // where the gap is (angle round the centre)
    this.gapHalf = Math.asin(Math.min(0.9, (opts.gapW ?? 3.1) / 2 / this.R));
    // a tall glass splash guard on the far side from the chute, for the
    // ones that come in too fast to stay on the dish
    this.guardA = opts.guardA ?? null;
    this.guardHalf = opts.guardHalf ?? 0.8;
    this.guardH = opts.guardH ?? 3.4;
    this.dir = Math.sign(this.w) || 1;
    this.wallMu = opts.wallMu ?? 0.05;
    // low ribs on the dish, like a paddle wheel lying down: they sweep
    // riders round with it (a ball just rolling on a turntable only creeps
    // round at 2/7 of its speed - the turntable paradox)
    this.ribs = opts.ribs ?? 6;
    this.ribH = opts.ribH ?? 0.75;
    this.ribT = 0.14;
    this.rib0 = 0.3; // from right by the middle (no inner end to get pinned against)
    this.rib1 = this.R - 0.16; // and stop just short of the wall
    this.t = 0;
    this.color = opts.color ?? 2;
    this.material = 'plastic';
    this.slow = true; // riding round is moving, not stuck
    // progress round the dish, counted short (a lap is ~9, not ~29), so
    // the chute out under its edge is still a near neighbour of the dish
    this.pscale = 0.3;
    this.len = this.R * Math.PI * 2 * this.pscale;
    this.index = -1;
    this.s0 = 0;
    const R = this.R + 0.6;
    this.aabb = [cx - R, cy - 0.6, cz - R, cx + R, cy + Math.max(this.k * this.R + 1.2, this.guardH) + 1.2, cz + R];
  }

  floorY(rho) {
    return this.cy + this.k * Math.max(0, this.R - rho);
  }

  animate(t) {
    this.t = t;
  }

  // the angle of rib i now (atan2(z, x) round the centre)
  ribAngle(i) {
    return (i / this.ribs) * Math.PI * 2 + this.w * this.t;
  }

  // the angle round the centre (x = cos, z = sin) and how far round from
  // just past the gap, the way the dish turns
  _ang(dx, dz) {
    const a = Math.atan2(dz, dx);
    let u = (a - (this.gapA + this.gapHalf * this.dir)) * this.dir;
    u = ((u % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return u;
  }

  inGuard(dx, dz) {
    if (this.guardA === null) return false;
    let d = Math.atan2(dz, dx) - this.guardA;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) < this.guardHalf;
  }

  inGap(dx, dz) {
    let d = Math.atan2(dz, dx) - this.gapA;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(d) < this.gapHalf;
  }

  collide(b, world) {
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    const r = b.r;
    if (rho > this.R + r + 0.3) return;
    const yf = this.floorY(rho);
    const y = b.py - yf;
    if (y > Math.max(this.wallH, this.guardH) + r + 0.6 || y < -0.8) return;
    const w = this.w;
    // the turning floor: a shallow cone
    if (rho <= this.R + 0.05) {
      const k = this.k;
      const ux = rho > 1e-6 ? dx / rho : 0, uz = rho > 1e-6 ? dz / rho : 0;
      const inv = 1 / Math.sqrt(1 + k * k);
      const nx = rho > 0.25 ? k * ux * inv : 0, ny = rho > 0.25 ? inv : 1, nz = rho > 0.25 ? k * uz * inv : 0;
      const dist = y * (rho > 0.25 ? inv : 1);
      if (dist < r && dist > -0.5) world.contact(b, nx, ny, nz, r - dist, -dz * w, 0, dx * w, 1, 0.9, 1.1);
    }
    // the ribs, turning with it
    if (this.ribs && rho > this.rib0 - r - 0.2 && rho < this.rib1 + r + 0.2) {
      const yR = b.py - this.floorY(rho);
      if (yR < this.ribH + r) {
        const ht = this.ribT / 2;
        for (let i = 0; i < this.ribs; i++) {
          const ph = this.ribAngle(i), c = Math.cos(ph), sn = Math.sin(ph);
          const u = dx * c + dz * sn, v = -dx * sn + dz * c;
          if (Math.abs(v) > r + ht + 0.05 || u < this.rib0 - r || u > this.rib1 + r) continue;
          // nearest point on the rib (a thin upright plate along its radius)
          const uc = Math.max(this.rib0, Math.min(this.rib1, u));
          const vc = Math.max(-ht, Math.min(ht, v));
          const yc = Math.max(0, Math.min(this.ribH, yR));
          const ex = (u - uc) * c - (v - vc) * sn, ez = (u - uc) * sn + (v - vc) * c, ey = yR - yc;
          const el = Math.hypot(ex, ey, ez);
          if (el >= r || el < 1e-6) continue;
          const qx = this.cx + uc * c - vc * sn, qz = this.cz + uc * sn + vc * c;
          world.contact(b, ex / el, ey / el, ez / el, r - el, -(qz - this.cz) * w, 0, (qx - this.cx) * w, 1, 0.6, 0.3);
        }
      }
    }
    // the fixed rim wall, open at the gap, tall at the guard
    if (rho > this.R - r && rho < this.R + 0.4 && y < (this.inGuard(dx, dz) ? this.guardH : this.wallH) && !this.inGap(dx, dz)) {
      const inv = 1 / (rho || 1);
      // (slippery: the turning floor carries riders round, the wall only
      // keeps them on)
      world.contact(b, -dx * inv, 0, -dz * inv, rho + r - this.R, 0, 0, 0, 4, 1, this.wallMu);
    }
  }

  progress(b) {
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    if (rho > this.R + 0.6) return -1;
    const y = b.py - this.floorY(rho);
    if (y > this.wallH + 3 || y < -1) return -1;
    return this._ang(dx, dz) * this.R * this.pscale;
  }

  _at(u, rad) {
    const a = this.gapA + this.gapHalf * this.dir + (u / (this.R * this.pscale)) * this.dir;
    return [this.cx + Math.cos(a) * rad, this.cz + Math.sin(a) * rad, a];
  }

  pointAt(local, out) {
    const [x, z, a] = this._at(local, this.R - 1);
    out.x = x; out.y = this.floorY(this.R - 1) + 0.6; out.z = z;
    out.dx = -Math.sin(a) * this.dir; out.dy = 0; out.dz = Math.cos(a) * this.dir;
    return out;
  }

  spawnOn(local, r) {
    const [x, z] = this._at(Math.max(0, Math.min(this.len - 1, local)), this.R * 0.55);
    return { x, y: this.floorY(this.R * 0.55) + r + 0.3, z, dx: 0, dy: -1, dz: 0, s: this.s0 + local };
  }

  // in: from above (nothing to line up); out: the gap, a chute wide
  ports() {
    const [x, z] = [this.cx + Math.cos(this.gapA) * this.R, this.cz + Math.sin(this.gapA) * this.R];
    return { in: { kind: 'air', w: 0 }, out: { kind: 'mouth', w: 2 * this.R * Math.sin(this.gapHalf), p: [x, this.cy, z], t: [-Math.sin(this.gapA) * this.dir, 0, Math.cos(this.gapA) * this.dir] } };
  }
}

// ---------------------------------------------------------------------------
// The Seesaw: a long plank on a pivot, tipping on its own clock. Marbles
// drop onto its near end; while the far end is up they roll back against
// the near end's lip and wait, and when it tips down they all roll across
// and off the far end together.
export class Seesaw {
  // P: the pivot (on the plank's floor), heading (hx, hz): along the plank
  constructor(P, hx, hz, prof, opts = {}) {
    this.type = 'seesaw';
    this.feature = opts.feature || 'THE SEESAW';
    this.P = P;
    this.T0 = [hx, 0, hz];
    this.B0 = [0, 1, 0];
    this.N0 = norm(cross(this.T0, this.B0)); // the axle (T0 x B0: + tips the far end up)
    this.half = opts.half ?? 5.5;
    this.prof = prof;
    this.lipH = opts.lipH ?? 1.6;
    this.tilt = opts.tilt ?? (11 * Math.PI) / 180;
    this.downT = opts.downT ?? 1.7; // far end down: everybody goes
    this.upT = opts.upT ?? 2.4; // far end up: everybody waits
    this.swing = opts.swing ?? 0.55;
    this.phase = opts.phase ?? 0;
    this.period = this.downT + this.upT + this.swing * 2;
    this.color = opts.color ?? 2;
    this.material = 'plastic';
    this.slow = true; // waiting on the plank is waiting, not stuck
    this.padE = opts.padE ?? 0.35;
    this.len = this.half * 2;
    this.theta = this.tilt;
    this.dtheta = 0;
    this.index = -1;
    this.s0 = 0;
    const ends = [];
    for (const a of [-this.half - 0.5, this.half + 0.5]) for (const yy of [-2.2, 2.6]) for (const xx of [-2, 2]) ends.push(add(add(P, mul(this.T0, a)), add(mul(this.B0, yy), mul(this.N0, xx))));
    this.aabb = bboxOf(ends, 0.3);
    this.animate(0);
  }

  // + far end up (wait), - far end down (go)
  _theta(t) {
    const u = phaseOf(t, this.period, this.phase);
    const A = this.tilt, s = this.swing;
    if (u < this.upT) return [A, 0];
    if (u < this.upT + s) {
      const k = (u - this.upT) / s;
      return [A - 2 * A * sst(k), (-2 * A * 6 * k * (1 - k)) / s];
    }
    if (u < this.upT + s + this.downT) return [-A, 0];
    const k = (u - this.upT - s - this.downT) / s;
    return [-A + 2 * A * sst(k), (2 * A * 6 * k * (1 - k)) / s];
  }

  animate(t) {
    const [th, dth] = this._theta(t);
    this.theta = th;
    this.dtheta = dth;
    const c = Math.cos(th), s = Math.sin(th);
    // rotate about N0 by th: T0 -> T0 c + (N0 x T0) s = T0 c + B0 s
    this.T = add(mul(this.T0, c), mul(this.B0, s));
    this.B = add(mul(this.B0, c), mul(this.T0, -s));
  }

  collide(b, world) {
    const d = sub([b.px, b.py, b.pz], this.P);
    const a = dot(d, this.T), x = dot(d, this.N0), y = dot(d, this.B);
    const r = b.r;
    if (Math.abs(a) > this.half + r + 0.2 || Math.abs(x) > this.prof.w / 2 + 1 || y < -0.8 || y > Math.max(this.prof.h, this.lipH) + r + 0.4) return;
    const w = this.dtheta;
    const vel = (q) => mul(cross(this.N0, sub(q, this.P)), w);
    // the plank: the outline across it, all along it
    if (Math.abs(a) <= this.half) {
      const n = profileContacts(this.prof, x, y, r, _buf);
      for (let k = 0; k < n; k++) {
        const nx2 = _buf[k * 3], ny2 = _buf[k * 3 + 1], depth = _buf[k * 3 + 2];
        const N = add(mul(this.N0, nx2), mul(this.B, ny2));
        const q = [b.px - N[0] * r, b.py - N[1] * r, b.pz - N[2] * r];
        const v = vel(q);
        // (a padded plank: a drop onto it doesn't bounce anyone off)
        world.contact(b, N[0], N[1], N[2], depth, v[0], v[1], v[2], 1, this.padE);
      }
    }
    // the lip across the near end
    if (a < -this.half + r && a > -this.half - 0.6 && y < this.lipH && Math.abs(x) < this.prof.w / 2) {
      const q = [b.px - this.T[0] * r, b.py - this.T[1] * r, b.pz - this.T[2] * r];
      const v = vel(q);
      world.contact(b, this.T[0], this.T[1], this.T[2], -this.half + r - a, v[0], v[1], v[2], 1, this.padE);
    }
  }

  progress(b) {
    const d = sub([b.px, b.py, b.pz], this.P);
    const a = dot(d, this.T), x = dot(d, this.N0), y = dot(d, this.B);
    if (Math.abs(a) > this.half + 0.4 || Math.abs(x) > this.prof.w / 2 + 0.5 || y < -1.2 || y > 4) return -1;
    return Math.max(0, Math.min(this.len, a + this.half));
  }

  pointAt(local, out) {
    const q = add(this.P, mul(this.T0, local - this.half));
    out.x = q[0]; out.y = q[1] + 0.6; out.z = q[2];
    out.dx = this.T0[0]; out.dy = 0; out.dz = this.T0[2];
    return out;
  }

  spawnOn(local, r) {
    const a = Math.max(-this.half + 0.8, Math.min(this.half - 1, local - this.half));
    const q = add(this.P, mul(this.T0, a));
    return { x: q[0], y: q[1] + r + 1.2, z: q[2], dx: this.T0[0], dy: 0, dz: this.T0[2], s: this.s0 + a + this.half };
  }

  // marbles drop on and drop off: nothing to line up at either end
  ports() {
    return { in: { kind: 'air', w: 0 }, out: { kind: 'air', w: 0 } };
  }
}

// ---------------------------------------------------------------------------
// The Cannon's piston: a disc across the barrel at its breech that fires up
// the barrel on its own clock, launching whoever is waiting there.
export class CannonPiston {
  // B0: the breech (floor centre of the barrel's bottom end), D: up the
  // barrel, Bn: the barrel's "up" (its floor normal), R: barrel radius
  constructor(B0, D, Bn, R, opts = {}) {
    this.type = 'cannon';
    this.feature = opts.feature || 'THE CANNON';
    this.B0 = B0;
    this.D = D;
    this.Bn = Bn;
    this.R = R;
    this.axis = add(B0, mul(Bn, R)); // the barrel's centreline at the breech
    this.stroke = opts.stroke ?? 0.9;
    this.fireT = opts.fireT ?? 0.065;
    this.period = opts.period ?? 2.5;
    this.phase = opts.phase ?? 0;
    this.s = 0;
    this.v = 0;
    this.firedAt = -9;
    this.shotAt = -9;
    this.index = -1;
    this.s0 = 0;
    this.breechH = opts.breechH ?? 3.2; // the breech wall's height over the floor
    this.barrelEnd = opts.barrelEnd ?? 0; // how far up the barrel its muzzle is
    this.vMax = opts.vMax ?? 12.5;
    this.aabb = bboxOf([this.axis, add(this.axis, mul(D, Math.max(this.stroke + 0.5, this.barrelEnd + 0.5))), add(this.axis, mul(Bn, this.breechH)), add(this.axis, mul(D, -1))], R + 0.6);
  }

  animate(t) {
    const u = phaseOf(t, this.period, this.phase);
    const out = this.fireT, hold = 0.12, back = 0.45;
    if (u < out) {
      this.s = this.stroke * (u / out);
      this.v = this.stroke / out;
      if (u < 0.02) this.firedAt = t;
    } else if (u < out + hold) {
      this.s = this.stroke;
      this.v = 0;
    } else if (u < out + hold + back) {
      const k = (u - out - hold) / back;
      this.s = this.stroke * (1 - sst(k));
      this.v = (-this.stroke * 6 * k * (1 - k)) / back;
    } else {
      this.s = 0;
      this.v = 0;
    }
    this.t = t;
  }

  collide(b, world) {
    const d = sub([b.px, b.py, b.pz], this.axis);
    const a = dot(d, this.D);
    // the breech wall: a tall fixed plate behind the plunger, so nothing
    // squeezed out of the queue as it fires can leave out the back
    if (a < b.r && a > -0.9) {
      const up = dot(d, this.Bn), N = cross(this.D, this.Bn), side = dot(d, N);
      if (up > -this.R - 0.2 && up < this.breechH - this.R && Math.abs(side) < this.R + 0.3) world.contact(b, this.D[0], this.D[1], this.D[2], b.r - a, 0, 0, 0, 3);
    }
    // up the barrel, no one goes faster than vMax (a light marble at the
    // front of a queue of heavy ones would otherwise fly off the course)
    if (this.barrelEnd && a > this.s + b.r && a < this.barrelEnd + 0.3) {
      const va = b.vx * this.D[0] + b.vy * this.D[1] + b.vz * this.D[2];
      if (va > this.vMax) {
        const k = this.vMax - va;
        b.vx += this.D[0] * k; b.vy += this.D[1] * k; b.vz += this.D[2] * k;
      }
    }
    if (a > this.s + b.r + 0.1 || a < this.s - 1.2) return;
    const off = sub(d, mul(this.D, a));
    if (len(off) > this.R + 0.1) return;
    const depth = this.s + b.r - a;
    if (depth <= 0) return;
    world.contact(b, this.D[0], this.D[1], this.D[2], depth, this.D[0] * this.v, this.D[1] * this.v, this.D[2] * this.v, 3, 0.3, 0.5);
    if (this.v > 0) this.shotAt = this.t ?? 0; // it fired someone: the bang
  }

  progress() {
    return -1;
  }

  // BOOM, once a shot (whoever it fired first is heard); anything else
  // against the plunger or the breech is a plain knock
  impactSound(snd, e, c) {
    if (this.shotAt === this._boomFor || (this.t ?? 0) - this.shotAt > 0.15) return false;
    this._boomFor = this.shotAt;
    snd.play('boom', Math.min(1, 0.35 + c.L * 2.5), 0.92 + Math.random() * 0.16, c.pan);
    return true;
  }
}

// ---------------------------------------------------------------------------
// The Trampolines: a tall glass box with three bouncy pads stepping down
// inside it, each bobbing up and down to its own beat. A marble bounces
// from pad to pad (or off the walls) - how high depends on how its pad was
// moving when it landed - and a sloping floor under them all carries
// everyone to the way out at the front.
export class Trampolines {
  // O: the box's floor at its back, middle; (hx, hz): toward the front
  constructor(O, hx, hz, opts = {}) {
    this.type = 'trampoline';
    this.feature = opts.feature || 'THE TRAMPOLINES';
    this.O = O;
    this.T = [hx, 0, hz];
    this.U = [0, 1, 0];
    this.N = norm(cross(this.T, this.U));
    this.L = opts.L ?? 10;
    this.W = opts.W ?? 3.6;
    this.H = opts.H ?? 6.5;
    this.slope = opts.slope ?? (10 * Math.PI) / 180; // the floor falls toward the front
    this.exitW = opts.exitW ?? 2.9;
    this.exitH = opts.exitH ?? 1.6;
    // the window high in the back wall the chute comes in through: [bottom,
    // top, half-width]. A flap: marbles come in through it, none go out.
    this.win = opts.win || [this.H - 2.3, this.H - 0.1, 1.6];
    this.padT = 0.24; // the pads' thickness
    // (no baffle by default: anywhere it hangs, marbles bouncing on the pads
    // under it keep hitting it and never get past. [where along, bottom edge])
    this.baf = opts.baffle || null;
    this.color = opts.color ?? 2;
    this.material = 'glass';
    this.len = this.L;
    this.index = -1;
    this.s0 = 0;
    const tilt = (14 * Math.PI) / 180;
    this.pads = (opts.pads || [[1.8, 2.6], [4.7, 1.9], [7.4, 1.2]]).map(([a, y], i) => ({
      a, y, half: [1.25, this.W / 2 - 0.25], amp: 0.32, period: 0.95 + i * 0.23, phase: (opts.phases || [0, 0.4, 0.8])[i] ?? 0,
      // normal: up, leaning forward (they kick marbles on toward the front)
      n: norm(add(mul(this.U, Math.cos(tilt)), mul(this.T, Math.sin(tilt)))),
      c: null, v: 0,
    }));
    const pts = [];
    for (const a of [-0.4, this.L + 0.4]) for (const y of [-this.L * Math.tan(this.slope) - 0.5, this.H + 0.5]) for (const x of [-this.W / 2 - 0.4, this.W / 2 + 0.4]) pts.push(this._world(a, x, y));
    this.aabb = bboxOf(pts, 0.2);
    this.animate(0);
  }

  _world(a, x, y) {
    return [this.O[0] + this.T[0] * a + this.N[0] * x, this.O[1] + y, this.O[2] + this.T[2] * a + this.N[2] * x];
  }

  floorY(a) {
    return -a * Math.tan(this.slope);
  }

  animate(t) {
    for (const p of this.pads) {
      const w = (Math.PI * 2) / p.period;
      const ph = (t + p.phase) * w;
      p.c = this._world(p.a, 0, p.y + p.amp * Math.sin(ph));
      p.v = p.amp * w * Math.cos(ph);
    }
  }

  _local(b) {
    const d = [b.px - this.O[0], b.py - this.O[1], b.pz - this.O[2]];
    return [dot(d, this.T), dot(d, this.N), d[1]];
  }

  collide(b, world) {
    const [a, x, y] = this._local(b);
    const r = b.r;
    if (a < -0.8 || a > this.L + 0.8 || Math.abs(x) > this.W / 2 + 0.8 || y > this.H + 0.8 || y < this.floorY(a) - 0.8) return;
    const T = this.T, N = this.N;
    // the pads: bouncy slabs, moving
    const th = this.padT;
    for (const p of this.pads) {
      const d = [b.px - p.c[0], b.py - p.c[1], b.pz - p.c[2]];
      const along = dot(d, T), across = dot(d, N), up = dot(d, p.n);
      if (Math.abs(across) > p.half[1] + r || Math.abs(along) > p.half[0] + r || up > r || up < -th - r) continue;
      if (Math.abs(along) <= p.half[0] && Math.abs(across) <= p.half[1]) {
        // over the top face (bouncy) or under the bottom one (not)
        if (up >= -th / 2) world.contact(b, p.n[0], p.n[1], p.n[2], r - up, 0, p.v, 0, 14, 1.65, 0.5);
        else world.contact(b, -p.n[0], -p.n[1], -p.n[2], r + th + up, 0, p.v, 0, 1);
      } else {
        // round its edges: the nearest point on the slab's rim
        const ca = Math.max(-p.half[0], Math.min(p.half[0], along));
        const cx = Math.max(-p.half[1], Math.min(p.half[1], across));
        const cu = Math.max(-th, Math.min(0, up));
        const q = add(add(add(p.c, mul(T, ca)), mul(N, cx)), mul(p.n, cu));
        const e = sub([b.px, b.py, b.pz], q);
        const el = len(e);
        if (el < r && el > 1e-6) world.contact(b, e[0] / el, e[1] / el, e[2] / el, r - el, 0, p.v, 0, 14, 1.4, 0.5);
      }
    }
    // the box: glass sides, back and front, the sloping floor, the roof
    const fy = this.floorY(a);
    if (a > 0 && a < this.L && y - fy < r && y - fy > -0.6) {
      const inv = 1 / Math.sqrt(1 + Math.tan(this.slope) ** 2);
      const n = add(mul(this.U, inv), mul(T, Math.tan(this.slope) * inv));
      world.contact(b, n[0], n[1], n[2], r - (y - fy) * inv, 0, 0, 0, 4, 0.8);
    }
    if (x > this.W / 2 - r) world.contact(b, -N[0], 0, -N[2], x + r - this.W / 2, 0, 0, 0, 4);
    if (x < -this.W / 2 + r) world.contact(b, N[0], 0, N[2], -this.W / 2 + r - x, 0, 0, 0, 4);
    // the back wall; at the window, a flap that only swings inward
    if (a < r && a > -0.6) {
      const [w0, w1, wh] = this.win;
      const inWin = y > w0 + r && y < w1 - r && Math.abs(x) < wh - r;
      const goingOut = b.vx * T[0] + b.vz * T[2] < 0;
      if (!inWin || (goingOut && a > 0)) world.contact(b, T[0], 0, T[2], r - a, 0, 0, 0, 4);
    }
    // the front wall, open at the bottom (the way out)
    const exitTop = this.floorY(this.L) + this.exitH;
    if (a > this.L - r && a < this.L + 0.6 && !(y < exitTop && Math.abs(x) < this.exitW / 2)) world.contact(b, -T[0], 0, -T[2], a + r - this.L, 0, 0, 0, 4);
    // the roof
    if (y > this.H - r && y < this.H + 0.5) world.contact(b, 0, -1, 0, y + r - this.H, 0, 0, 0, 4);
    // the baffle: a thin glass plate across the box, its bottom edge rounded
    const [ba, by] = this.baf || [-99, 0], bt = 0.06;
    const da = a - ba;
    if (this.baf && Math.abs(da) < r + bt && y > by - r && Math.abs(x) < this.W / 2) {
      if (y >= by) {
        const sg = da >= 0 ? 1 : -1;
        world.contact(b, T[0] * sg, 0, T[2] * sg, r + bt - Math.abs(da), 0, 0, 0, 4);
      } else {
        const ea = Math.abs(da) <= bt ? 0 : da - Math.sign(da) * bt, ey = y - by;
        const el = Math.hypot(ea, ey);
        if (el < r && el > 1e-6) world.contact(b, (T[0] * ea) / el, ey / el, (T[2] * ea) / el, r - el, 0, 0, 0, 4);
      }
    }
  }

  progress(b) {
    const [a, x, y] = this._local(b);
    if (a < -0.5 || a > this.L + 0.3 || Math.abs(x) > this.W / 2 + 0.5 || y < this.floorY(a) - 1 || y > this.H + 3) return -1;
    return Math.max(0, Math.min(this.L, a));
  }

  pointAt(local, out) {
    const q = this._world(local, 0, this.floorY(local) + 1.2);
    out.x = q[0]; out.y = q[1]; out.z = q[2];
    out.dx = this.T[0]; out.dy = 0; out.dz = this.T[2];
    return out;
  }

  spawnOn(local, r) {
    const a = Math.max(0.8, Math.min(this.L - 0.8, local));
    const q = this._world(a, 0, this.floorY(a) + r + 0.4);
    return { x: q[0], y: q[1], z: q[2], dx: this.T[0], dy: 0, dz: this.T[2], s: this.s0 + a };
  }

  // the pads boing (a different pitch each time); the glass is glass
  impactSound(snd, e, c) {
    if (e.kind !== 14) return false;
    snd.play('boing', Math.min(1, c.L * 1.5), 0.7 + Math.random() * 0.6, c.pan);
    return true;
  }

  // in: through the air into the window in its back wall; out: an opening
  // at the bottom of its front wall, as wide as the chute it feeds
  ports() {
    return { in: { kind: 'air', w: 0 }, out: { kind: 'mouth', w: this.exitW, p: this._world(this.L, 0, this.floorY(this.L)), t: this.T.slice() } };
  }
}
