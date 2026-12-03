// The start: a hinged plate on a shelf beside a funnel, with a pocket for
// every marble, each cup made to fit the marble sitting in it. At GO the
// back of the plate swings up on its hinge; the marbles roll out of their
// pockets, over the front edge, and drop into the funnel, which swirls them
// down to its hole - so no seat is better than another.
//
// Plate coordinates: u along the hinge, v from the hinge back across the
// plate, n up out of it. At rest the plate is flat; tilted by theta about
// the hinge, its back edge rises.

import { Revolution } from './pieces.js';

const DEG = Math.PI / 180;

export class StartPlate {
  // O: hinge midpoint on the plate's top; V: horizontal unit vector from the
  // hinge toward the plate's back; W, D: width and depth; pockets [{u, v}]
  constructor(O, V, W, D, pockets, opts = {}) {
    this.type = 'startplate';
    this.kind = 'startplate';
    this.O = O;
    this.V = V;
    this.N = [0, 1, 0];
    // U = V x N, so tilting V toward N turns about U
    this.U = [V[1] * 0 - V[2] * 1, V[2] * 0 - V[0] * 0, V[0] * 1 - V[1] * 0];
    this.W = W;
    this.D = D;
    this.tiltMax = opts.tilt ?? 45 * DEG;
    this.wallH = opts.wallH ?? 3.4;
    this.color = opts.color ?? 0;
    this.feature = opts.feature || null;
    this.pockets = pockets.map((p) => ({ u: p.u, v: p.v, r: 0.5, Rc: 0.55, dp: 0.12, a: 0.35, cube: false }));
    for (let i = 0; i < this.pockets.length; i++) this.seat(i, 0.5, false);
    this.theta = 0;
    this.omega = 0;
    this.opening = false; // set at GO (race.js); the plate runs its swing once
    this.ot = 0;
    this.done = false;
    this.index = -1;
    this.s0 = 0;
    this.len = D;
    this.width = W;
    // a frame at the hinge for the banner, sounds and cameras: t toward
    // the funnel, n along the hinge, b up
    this.f = { px: O[0], py: O[1], pz: O[2], tx: -V[0], ty: 0, tz: -V[2], nx: this.U[0], ny: 0, nz: this.U[2], bx: 0, by: 1, bz: 0, s: 0 };
    const pts = [];
    for (const u of [-W / 2 - 0.5, W / 2 + 0.5]) for (const v of [-1.5, D + 0.8]) for (const n of [-1.5, this.wallH + D * 0.8]) pts.push([O[0] + this.U[0] * u + V[0] * v, O[1] + n, O[2] + this.U[2] * u + V[2] * v]);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    this.aabb = [mn[0], mn[1], mn[2], mx[0], mx[1], mx[2]];
  }

  // fit pocket i to the marble that will sit in it: a cup a little bigger
  // than the marble, a quarter of its radius deep (cubes get a square seat
  // to look at; the physics is the same cup)
  seat(i, r, cube = false) {
    const p = this.pockets[i];
    if (!p) return;
    p.r = r;
    p.Rc = r + 0.05;
    p.dp = 0.24 * r;
    p.a = Math.sqrt(p.Rc * p.Rc - (p.Rc - p.dp) * (p.Rc - p.dp));
    p.cube = cube;
  }

  // where a marble of radius r sits in pocket i (its centre, world)
  seatPos(i, r) {
    const p = this.pockets[i % this.pockets.length];
    const n = -p.dp + r + 0.01;
    const O = this.O, U = this.U, V = this.V;
    return [O[0] + U[0] * p.u + V[0] * p.v, O[1] + n, O[2] + U[2] * p.u + V[2] * p.v];
  }

  // the swing: eased up (no flinging the marbles), a little settle at the
  // top, held while they pour out, then let down
  static angleAt(t, max) {
    const T1 = 1.1, H = 1.4, T2 = 0.9;
    if (t <= 0) return 0;
    if (t < T1) {
      const x = t / T1;
      return max * x * x * x * (x * (x * 6 - 15) + 10);
    }
    if (t < T1 + H) {
      const x = t - T1;
      return max * (1 + 0.03 * Math.exp(-x * 5) * Math.sin(x * 22)); // a small settle
    }
    if (t < T1 + H + T2) {
      const x = (t - T1 - H) / T2;
      return max * (1 - x * x * (3 - 2 * x));
    }
    return 0;
  }

  animate(t, dt) {
    if (this.opening) this.ot += dt; // time since GO (the funnel's iris goes by it too)
    if (!this.opening || this.done) {
      this.omega = 0;
      return;
    }
    const a = StartPlate.angleAt(this.ot, this.tiltMax);
    this.omega = (a - this.theta) / dt;
    this.theta = a;
    if (this.ot > 3.5) {
      this.done = true;
      this.theta = 0;
      this.omega = 0;
    }
  }

  // the grid's own start; marbles leave over its front edge into the funnel
  ports() {
    return { in: { kind: 'start', w: 0 }, out: { kind: 'edge', w: this.width, p: this.O.slice(), t: [-this.V[0], 0, -this.V[2]] } };
  }

  collide(b, world) {
    const O = this.O, U = this.U, V = this.V;
    const rx = b.px - O[0], ry = b.py - O[1], rz = b.pz - O[2];
    const r = b.r;
    const u = rx * U[0] + rz * U[2];
    const v0 = rx * V[0] + rz * V[2];
    const n0 = ry;
    const hw = this.W / 2;
    if (Math.abs(u) > hw + 1 || v0 < -1.5 || v0 > this.D + 1 || n0 < -2 || n0 > this.wallH + this.D) return;
    // fixed glass walls: along both sides, and behind the plate
    if (v0 > -0.3 && v0 < this.D + 0.5 && n0 < this.wallH) {
      if (u > hw - r) world.contact(b, -U[0], 0, -U[2], u + r - hw, 0, 0, 0, 4);
      if (u < -hw + r) world.contact(b, U[0], 0, U[2], -hw + r - u, 0, 0, 0, 4);
    }
    if (n0 < this.wallH && Math.abs(u) < hw && v0 > this.D + 0.25 - r && v0 < this.D + 0.6) world.contact(b, -V[0], 0, -V[2], v0 + r - (this.D + 0.25), 0, 0, 0, 4);
    // the plate, turned by theta about the hinge
    const c = Math.cos(this.theta), s = Math.sin(this.theta);
    const Vp0 = V[0] * c, Vp1 = s, Vp2 = V[2] * c; // V' = V cos + N sin
    const Np0 = -V[0] * s, Np1 = c, Np2 = -V[2] * s; // N' = N cos - V sin
    const v = rx * Vp0 + ry * Vp1 + rz * Vp2;
    const n = rx * Np0 + ry * Np1 + rz * Np2;
    if (Math.abs(u) > hw || v < -r - 0.1 || v > this.D + 0.4 || n < -1.0 || n > 1.4) return;
    const w = this.omega;
    // the surface's own velocity where it touches (it may be swinging)
    const vel = (qx, qy, qz) => {
      // omega about U through O: w * U x (q - O)
      const px = qx - O[0], py = qy - O[1], pz = qz - O[2];
      return [w * (U[1] * pz - U[2] * py), w * (U[2] * px - U[0] * pz), w * (U[0] * py - U[1] * px)];
    };
    const touch = (lu, lv, ln, depth, kind) => {
      // local (u, v', n') direction -> world, contact at the ball's surface
      const nx = U[0] * lu + Vp0 * lv + Np0 * ln, ny = U[1] * lu + Vp1 * lv + Np1 * ln, nz = U[2] * lu + Vp2 * lv + Np2 * ln;
      const vs = w ? vel(b.px - nx * r, b.py - ny * r, b.pz - nz * r) : _zero;
      world.contact(b, nx, ny, nz, depth, vs[0], vs[1], vs[2], kind);
    };
    // in a pocket? its cup
    let cup = null;
    for (const p of this.pockets) {
      const du = u - p.u, dv = v - p.v;
      if (du * du + dv * dv < p.a * p.a) { cup = p; break; }
    }
    if (cup) {
      // a shallow dish: the marble touches the dish below its rim, or
      // pivots on the rim's edge once it rolls that far up
      const cu = u - cup.u, cv = v - cup.v, cn = n - (cup.Rc - cup.dp);
      const d = Math.hypot(cu, cv, cn) || 1e-6;
      const pn = cup.Rc - cup.dp + (cn / d) * cup.Rc; // height of the dish point under it
      if (pn <= 0) {
        if (d + r > cup.Rc) touch(-cu / d, -cv / d, -cn / d, d + r - cup.Rc, 1);
      } else {
        const h = Math.hypot(cu, cv) || 1e-6;
        const eu = cu - (cu / h) * cup.a, ev = cv - (cv / h) * cup.a, en = n;
        const e = Math.hypot(eu, ev, en);
        if (e < r && e > 1e-6) touch(eu / e, ev / e, en / e, r - e, 1);
      }
    } else if (v >= 0 && v <= this.D) {
      // the flat top
      if (n < r && n > -0.45) touch(0, 0, 1, r - n, 1);
    } else if (v < 0) {
      // rolling off the front edge
      const d = Math.hypot(v, n);
      if (d < r && d > 1e-6 && n > -r) touch(0, v / d, n / d, r - d, 1);
    }
    // the plate's back lip: a low bar along its back edge
    if (v > this.D - r - 0.12 && n < 0.42 + r && n > -0.3) {
      const depth = v + r + 0.12 - this.D;
      if (depth > 0) touch(0, -1, 0, depth, 1);
    }
  }

  // progress: from the back of the plate (0) to the hinge (D)
  progress(b) {
    const O = this.O, U = this.U, V = this.V;
    const rx = b.px - O[0], ry = b.py - O[1], rz = b.pz - O[2];
    const u = rx * U[0] + rz * U[2];
    const v0 = rx * V[0] + rz * V[2];
    if (Math.abs(u) > this.W / 2 + 0.6 || v0 < -0.6 || v0 > this.D + 0.8 || ry < -1.5 || ry > this.wallH + 2) return -1;
    return Math.max(0, Math.min(this.D, this.D - v0));
  }
}

const _zero = [0, 0, 0];

// The start funnel: a gravity-well funnel whose hole has an iris over it.
// The marbles tipped in from the plate swirl down and gather on the closed
// iris; a few seconds after GO it opens like a camera shutter and they
// pour out - in an order no seat decides. It stays open after that (lap
// riders drop through it).

export class StartFunnel extends Revolution {
  constructor(cx, cy, cz, shape, opts = {}) {
    super(cx, cy, cz, { ...shape, kind: 'funnel' }, opts);
    this.start = true;
    this.iris = 0; // 0 shut .. 1 open
    this.openAt = opts.openAt ?? 4.0; // seconds after GO
    this.spin = opts.spin ?? 1.6; // the shut iris turns (rad/s, + one way round, - the other), stirring what waits on it
    this.plate = null;
  }

  animate(t, dt) {
    const p = this.plate;
    if (this.iris < 1 && p && p.opening && p.ot > this.openAt) this.iris = Math.min(1, this.iris + dt / 0.6);
  }

  // radius of the opening in the middle of the iris
  irisR() {
    const x = this.iris;
    return this.hole * (1 - (1 - x) * (1 - x));
  }

  collide(b, world) {
    super.collide(b, world);
    if (this.iris >= 1) return;
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    const y = b.py - this.cy;
    if (rho > this.hole + b.r || y > b.r + 0.3 || y < -0.6) return;
    const ro = this.irisR();
    if (rho >= ro) {
      // over the blades: a floor across the hole, turning slowly while it
      // waits (a turntable: it stirs the marbles gathered on it)
      const w = this.iris > 0 ? 0 : this.spin;
      if (y < b.r) world.contact(b, 0, 1, 0, b.r - y, -dz * w, 0, dx * w, 3);
    } else {
      // over the opening: the blades' inner edge
      const k = rho > 1e-6 ? 1 / rho : 0;
      const ex = dx - dx * k * ro, ez = dz - dz * k * ro, ey = y;
      const d = Math.hypot(ex, ey, ez);
      if (d < b.r && d > 1e-6) world.contact(b, ex / d, ey / d, ez / d, b.r - d, 0, 0, 0, 3);
    }
  }
}
