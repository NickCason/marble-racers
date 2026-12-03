// Track pieces that aren't swept channels: funnels and bowls (surfaces of
// revolution), the plinko board, the start gate, bumper posts and paddle
// wheels. Each has the same interface as Channel:
//   aabb [minx,miny,minz,maxx,maxy,maxz]
//   collide(ball, world)    add contacts
//   progress(ball) -> s     local progress along the piece, -1 if not in it
//   len                     progress length
//   animate(t, dt)          (optional) kinematic motion

import { profileContacts, SEG } from '../physics/profile.js';

const _buf = new Float64Array(30);

function seg(ax, ay, bx, by) {
  return { type: SEG, ax, ay, bx, by, cx: 0, cy: 0, r: 0, a0: 0, a1: 0 };
}

// ---------------------------------------------------------------------------
// Surface of revolution about a vertical axis through (cx, cy, cz).
// The 2D profile lives in (rho, y) with y relative to cy.
//   funnel: gravity-well bowl from the rim (R) down to a hole (hole) + pipe
//   bowl:   shallow dish with a rim, closed (the finish collector)
//   catcher: small steep funnel under a drop
export class Revolution {
  constructor(cx, cy, cz, shape, opts = {}) {
    this.type = 'revolution';
    this.kind = shape.kind;
    this.cx = cx; this.cy = cy; this.cz = cz;
    this.shape = shape;
    this.material = opts.material || 'plastic';
    this.color = opts.color ?? 2;
    this.feature = opts.feature || null;
    this.glassRim = !!opts.glassRim;
    this.crrMul = opts.crrMul ?? (shape.kind === 'funnel' ? 7 : shape.kind === 'bowl' ? 12 : 3);
    // how much bounce its wall and its floor give back (the finish cup's
    // are padded: what hits them stays in)
    this.rimE = opts.rimE ?? 1;
    this.floorE = opts.floorE ?? 1;
    this.index = -1;
    this.s0 = 0;
    const t = 0.16;
    const R = shape.R;
    const rimH = shape.rimH ?? 1.0;
    const prims = [];
    const pts = [];
    if (shape.kind === 'bowl') {
      // flat-ish dish: y = depth * (rho/R)^2, from the centre out to R
      const D = shape.depth ?? 0.8;
      const N = 24;
      for (let i = 0; i <= N; i++) {
        const rho = (R * i) / N;
        pts.push([rho, D * (rho / R) ** 2]);
      }
      this.top = D + rimH;
      this.bottom = 0;
    } else {
      // gravity well y(rho) = K (1/hole - 1/rho): 0 at the hole's lip, D at
      // the rim; a short pipe drops straight down from the lip
      const hole = shape.hole ?? 0.9;
      const D = shape.depth ?? 3.2;
      const K = D / (1 / hole - 1 / R);
      const N = shape.kind === 'catcher' ? 26 : 56;
      const pipe = shape.pipe ?? 1.2;
      pts.push([hole, -pipe]);
      // denser samples near the hole (quadratic spacing)
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const rho = hole + (R - hole) * u * u;
        pts.push([rho, K * (1 / hole - 1 / rho)]);
      }
      this.hole = hole;
      this.pipe = pipe;
      this.depth = D;
      this.top = D + rimH;
      this.bottom = -pipe;
    }
    for (let i = 0; i < pts.length - 1; i++) prims.push(seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    // rim wall up from the outer edge, optionally curled inward at the top
    // (a lip that turns bouncing marbles back down)
    const last = pts[pts.length - 1];
    prims.push(seg(last[0], last[1], last[0], last[1] + rimH));
    if (shape.lip) prims.push(seg(last[0], last[1] + rimH, last[0] - shape.lip, last[1] + rimH - 0.12));
    // lift so the rolling surface (not the mid-surface) follows the curve
    for (const q of prims) { q.ay -= t / 2; q.by -= t / 2; }
    this.prof = { kind: 'rev', t, w: R * 2, h: this.top, prims, closed: false };
    this.rimPrims = shape.lip ? 2 : 1; // the last prims are the rim (and lip)
    this.R = R;
    this.rimH = rimH;
    // progress: rim -> hole (+ pipe), as a nominal spiral length
    this.spiral = shape.kind === 'bowl' ? R : Math.PI * (R + (this.hole || 0)) * (shape.turns ?? 1.2);
    this.len = this.spiral + (this.pipe || 0);
    const e = R + 0.5;
    this.aabb = [cx - e, cy + this.bottom - 0.5, cz - e, cx + e, cy + this.top + 0.5, cz + e];
  }

  collide(b, world) {
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    const y = b.py - this.cy;
    if (rho > this.R + b.r + 0.4) return;
    let ux = 1, uz = 0;
    if (rho > 1e-6) { ux = dx / rho; uz = dz / rho; }
    const n = profileContacts(this.prof, rho, y, b.r, _buf);
    for (let k = 0; k < n; k++) {
      const nr = _buf[k * 3], ny = _buf[k * 3 + 1], d = _buf[k * 3 + 2];
      world.contact(b, nr * ux, ny, nr * uz, d, 0, 0, 0, 1, ny > 0.6 ? this.floorE : this.rimE, 1, this.crrMul);
    }
  }

  // where it meets its neighbours (track/ports.js): marbles come in over
  // its rim (nothing to line up); they leave down the pipe under its hole
  // (a bowl: back over the rim)
  ports() {
    const rim = { kind: 'rim', w: 2 * this.R, p: [this.cx, this.cy + this.top, this.cz], t: [0, -1, 0] };
    if (!this.hole) return { in: rim, out: rim };
    return { in: rim, out: { kind: 'pipe', w: 2 * this.hole, p: [this.cx, this.cy - this.pipe, this.cz], t: [0, -1, 0] } };
  }

  progress(b) {
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    const y = b.py - this.cy;
    if (rho > this.R + 0.3 || y > this.top + 2.5 || y < this.bottom - 0.6) return -1;
    if (this.kind === 'bowl') return Math.max(0, this.R - rho);
    if (y < 0 && rho < this.hole + 0.2) return this.spiral + Math.min(this.pipe, -y);
    const f = (this.R - rho) / (this.R - this.hole);
    return Math.max(0, Math.min(1, f)) * this.spiral;
  }
}

// ---------------------------------------------------------------------------
// Oriented box contact: centre C, unit axes U,V,W with half extents a,b,c.
// vs(qx,qy,qz) optional surface velocity at the contact point.
function boxContact(ball, world, C, U, V, W, a, bb, c, kind, eMul, vsFn, noDown = null, fwd = null) {
  const dx = ball.px - C[0], dy = ball.py - C[1], dz = ball.pz - C[2];
  const lu = dx * U[0] + dy * U[1] + dz * U[2];
  const lv = dx * V[0] + dy * V[1] + dz * V[2];
  const lw = dx * W[0] + dy * W[1] + dz * W[2];
  const r = ball.r;
  if (Math.abs(lu) > a + r || Math.abs(lv) > bb + r || Math.abs(lw) > c + r) return;
  const cu = Math.max(-a, Math.min(a, lu));
  const cv = Math.max(-bb, Math.min(bb, lv));
  const cw = Math.max(-c, Math.min(c, lw));
  let ex = lu - cu, ey = lv - cv, ez = lw - cw;
  let d = Math.hypot(ex, ey, ez);
  let nu, nv, nw, depth;
  if (d > 1e-9) {
    if (d >= r) return;
    nu = ex / d; nv = ey / d; nw = ez / d;
    depth = r - d;
  } else {
    // centre inside the box: push out along W (the thin axis)
    nu = 0; nv = 0; nw = lw >= 0 ? 1 : -1;
    depth = r + c - Math.abs(lw);
  }
  const nx = nu * U[0] + nv * V[0] + nw * W[0];
  const ny = nu * U[1] + nv * V[1] + nw * W[1];
  const nz = nu * U[2] + nv * V[2] + nw * W[2];
  // a paddle coming down on top of a marble: no pinning it to the floor.
  // With fwd, it shoves the marble along the floor (the way the paddle is
  // sweeping) out from under it; without, it lets it be (passes through)
  let nX = nx, nY = ny, nZ = nz;
  if (noDown) {
    const dn = nx * noDown[0] + ny * noDown[1] + nz * noDown[2];
    if (dn < -0.45) {
      if (!fwd) return;
      nX = nx - noDown[0] * dn; nY = ny - noDown[1] * dn; nZ = nz - noDown[2] * dn;
      const l = Math.hypot(nX, nY, nZ);
      if (l < 0.35) { nX = fwd[0]; nY = fwd[1]; nZ = fwd[2]; }
      else { nX /= l; nY /= l; nZ /= l; }
    }
  }
  let vx = 0, vy = 0, vz = 0;
  if (vsFn) {
    const qx = C[0] + cu * U[0] + cv * V[0] + cw * W[0];
    const qy = C[1] + cu * U[1] + cv * V[1] + cw * W[1];
    const qz = C[2] + cu * U[2] + cv * V[2] + cw * W[2];
    const v = vsFn(qx, qy, qz);
    vx = v[0]; vy = v[1]; vz = v[2];
  }
  world.contact(ball, nX, nY, nZ, depth, vx, vy, vz, kind, eMul);
}

// ---------------------------------------------------------------------------
// Start gate: a slab across the start tray that drops into the floor at GO.
export class Gate {
  // frame: {px..bz} at the gate position on the tray; width: inner width
  constructor(frame, width, height = 1.3) {
    this.type = 'gate';
    this.kind = 'gate';
    this.f = { ...frame };
    this.width = width;
    this.height = height;
    this.open = 0; // 0 closed .. 1 fully down
    this.opening = false;
    this.closing = false; // rising back up (a regroup pen's doors, on red)
    this.index = -1;
    this.s0 = 0;
    this.len = 0;
    this.noProgress = true;
    const f = frame;
    this.C = [0, 0, 0];
    this.U = [f.nx, f.ny, f.nz];
    this.V = [f.bx, f.by, f.bz];
    this.W = [f.tx, f.ty, f.tz];
    this._place();
    const e = width / 2 + 1;
    this.aabb = [f.px - e, f.py - e, f.pz - e, f.px + e, f.py + e + height, f.pz + e];
  }
  _place() {
    const f = this.f;
    const drop = this.open * (this.height + 0.3);
    const up = this.height / 2 - drop;
    this.C[0] = f.px + f.bx * up;
    this.C[1] = f.py + f.by * up;
    this.C[2] = f.pz + f.bz * up;
  }
  animate(t, dt) {
    if (this.opening && this.open < 1) {
      this.open = Math.min(1, this.open + dt / 0.22);
      this._place();
    } else if (this.closing && this.open > 0) {
      this.open = Math.max(0, this.open - dt / 0.45);
      this._place();
      if (this.open <= 0) this.closing = false;
    }
  }
  collide(b, world) {
    if (this.open >= 1 && !this.closing) return;
    const vmove = this.opening && this.open < 1 ? -(this.height + 0.3) / 0.22 : this.closing ? (this.height + 0.3) / 0.45 : 0;
    const V = this.V;
    boxContact(b, world, this.C, this.U, this.V, this.W, this.width / 2, this.height / 2, 0.06, 6, 0.5,
      vmove ? () => [V[0] * vmove, V[1] * vmove, V[2] * vmove] : null);
  }
  progress() {
    return -1;
  }
}

// ---------------------------------------------------------------------------
// Bumper posts: upright capsules that kick marbles away (pinball bumpers).
export class Posts {
  // posts: [{x,y,z, ax,ay,az (unit axis), h, r}], kick: outward surface speed
  constructor(posts, kick = 5, opts = {}) {
    this.type = 'posts';
    this.kind = 'bumpers';
    this.posts = posts;
    this.kick = kick;
    this.index = -1;
    this.s0 = 0;
    this.len = 0;
    this.noProgress = true;
    this.flash = new Float32Array(posts.length); // render: hit glow
    this.hits = 0;
    this.feature = opts.feature || null;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of posts) {
      for (const q of [[p.x, p.y, p.z], [p.x + p.ax * p.h, p.y + p.ay * p.h, p.z + p.az * p.h]]) {
        for (let k = 0; k < 3; k++) {
          mn[k] = Math.min(mn[k], q[k] - p.r - 0.2);
          mx[k] = Math.max(mx[k], q[k] + p.r + 0.2);
        }
      }
    }
    this.aabb = [mn[0], mn[1], mn[2], mx[0], mx[1], mx[2]];
  }
  animate(t, dt) {
    for (let i = 0; i < this.flash.length; i++) this.flash[i] = Math.max(0, this.flash[i] - dt * 3);
  }
  collide(b, world) {
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i];
      const dx = b.px - p.x, dy = b.py - p.y, dz = b.pz - p.z;
      let h = dx * p.ax + dy * p.ay + dz * p.az;
      if (h < -b.r || h > p.h + b.r) continue;
      h = Math.max(0, Math.min(p.h, h));
      const ex = dx - p.ax * h, ey = dy - p.ay * h, ez = dz - p.az * h;
      const d = Math.hypot(ex, ey, ez);
      const reach = b.r + p.r;
      if (d >= reach || d < 1e-9) continue;
      const nx = ex / d, ny = ey / d, nz = ez / d;
      // a kick proportional to how hard it came in (pinball feel without
      // batting slow marbles back uphill forever)
      const vn = b.vx * nx + b.vy * ny + b.vz * nz;
      const k = vn < -1.2 ? Math.min(this.kick, -vn * 0.45) : 0;
      if (k && this.flash[i] < 0.5) { this.flash[i] = 1; this.hits++; }
      world.contact(b, nx, ny, nz, reach - d, nx * k, ny * k, nz * k, 7, 1.2);
    }
  }
  progress() {
    return -1;
  }
}

// ---------------------------------------------------------------------------
// Paddle wheel over a channel: paddles rotate about the channel's lateral
// axis and swat marbles forward (or hold them back).
export class PaddleWheel {
  // frame at the wheel's position on the channel; width = channel width
  constructor(frame, width, opts = {}) {
    this.type = 'paddles';
    this.kind = 'paddles';
    this.f = { ...frame };
    this.width = width;
    // paddle length: long enough that between two paddles there's a pocket
    // even the biggest marble fits (1.25 pinched the Boulder: scratch/
    // windmill.mjs)
    this.R = opts.R ?? 1.6;
    this.gap = opts.gap ?? 0.18; // clearance between paddle tips and floor
    this.n = opts.n ?? 4;
    this.omega = opts.omega ?? 2.2; // rad/s; positive pushes marbles forward
    this.phase = opts.phase ?? 0;
    this.angle = this.phase;
    this.index = -1;
    this.s0 = 0;
    this.len = 0;
    this.noProgress = true;
    this.feature = opts.feature || null;
    const f = frame;
    // hub above the floor
    const hh = this.R + this.gap;
    this.hub = [f.px + f.bx * hh, f.py + f.by * hh, f.pz + f.bz * hh];
    this.N = [f.nx, f.ny, f.nz];
    this.T = [f.tx, f.ty, f.tz];
    this.B = [f.bx, f.by, f.bz];
    this._back = [-f.tx, -f.ty, -f.tz];
    // a paddle coming down on a marble shoves it along the floor (else it
    // passed straight through it)
    this.shove = opts.shove ?? true;
    const e = Math.max(width / 2, this.R) + 0.8;
    this.aabb = [this.hub[0] - e, this.hub[1] - e, this.hub[2] - e, this.hub[0] + e, this.hub[1] + e, this.hub[2] + e];
    this._C = [0, 0, 0];
    this._V = [0, 0, 0];
    this._W = [0, 0, 0];
  }
  animate(t) {
    this.angle = this.phase + this.omega * t;
  }
  collide(b, world) {
    const hub = this.hub;
    const dx = b.px - hub[0], dy = b.py - hub[1], dz = b.pz - hub[2];
    if (dx * dx + dy * dy + dz * dz > (this.R + b.r + 0.3) ** 2) return;
    const T = this.T, B = this.B, N = this.N;
    const om = this.omega;
    // Paddle direction d(th) = -B cos th + T sin th (th=0 points straight
    // down); th grows with a positive omega, so the bottom paddle sweeps
    // forward (+T). Angular velocity w = +om N: (om N) x (-R B) = om R T.
    const vs = (qx, qy, qz) => {
      const rx = qx - hub[0], ry = qy - hub[1], rz = qz - hub[2];
      const wx = om * N[0], wy = om * N[1], wz = om * N[2];
      return [wy * rz - wz * ry, wz * rx - wx * rz, wx * ry - wy * rx];
    };
    for (let k = 0; k < this.n; k++) {
      const th = this.angle + (k * Math.PI * 2) / this.n;
      const c = Math.cos(th), s = Math.sin(th);
      const V = this._V, W = this._W, C = this._C;
      // paddle direction (from hub outward)
      V[0] = -B[0] * c + T[0] * s; V[1] = -B[1] * c + T[1] * s; V[2] = -B[2] * c + T[2] * s;
      // thickness axis = V x N
      W[0] = V[1] * N[2] - V[2] * N[1]; W[1] = V[2] * N[0] - V[0] * N[2]; W[2] = V[0] * N[1] - V[1] * N[0];
      const h = this.R / 2 + 0.05;
      C[0] = hub[0] + V[0] * h; C[1] = hub[1] + V[1] * h; C[2] = hub[2] + V[2] * h;
      boxContact(b, world, C, N, V, W, this.width / 2 - 0.05, this.R / 2, 0.07, 8, 0.6, vs, B, this.shove ? (this.omega >= 0 ? T : this._back) : null);
    }
  }
  progress() {
    return -1;
  }
}

// ---------------------------------------------------------------------------
// Wrecking ball: a heavy ball on a chain, hung from a gantry over a wide
// stretch of channel and swinging across it. It whacks marbles sideways -
// into the walls, into each other - but never blocks the way, so nobody
// can be trapped behind it.
export class Pendulum {
  // frame on the channel under the pivot; width = channel width
  constructor(frame, width, opts = {}) {
    this.type = 'pendulum';
    this.kind = 'pendulum';
    this.f = { ...frame };
    this.width = width;
    this.R = opts.R ?? 0.72; // the ball
    this.L = opts.L ?? 3.0; // pivot to the ball's centre
    this.clear = opts.clear ?? 0.08; // ball bottom over the floor, at the bottom of the swing
    // swing far enough to reach near each wall
    this.A = opts.A ?? Math.asin(Math.min(0.95, (width / 2 - this.R - 0.05) / this.L));
    this.omega = opts.omega ?? 2.6;
    this.phase = opts.phase ?? 0;
    this.angle = 0;
    this.rate = 0;
    this.index = -1;
    this.s0 = 0;
    this.len = 0;
    this.noProgress = true;
    this.feature = opts.feature || null;
    const f = frame;
    const hh = this.L + this.R + this.clear;
    this.hub = [f.px + f.bx * hh, f.py + f.by * hh, f.pz + f.bz * hh];
    this.N = [f.nx, f.ny, f.nz];
    this.T = [f.tx, f.ty, f.tz];
    this.B = [f.bx, f.by, f.bz];
    // the swing's sideways direction (rotating -B about T by +angle)
    const T = this.T, B = this.B;
    this.S = [-(T[1] * B[2] - T[2] * B[1]), -(T[2] * B[0] - T[0] * B[2]), -(T[0] * B[1] - T[1] * B[0])];
    const e = Math.max(width / 2, this.L) + 1.2;
    this.aabb = [this.hub[0] - e, this.hub[1] - e, this.hub[2] - e, this.hub[0] + e, this.hub[1] + e, this.hub[2] + e];
    this.ball = [0, 0, 0];
    this.animate(0);
  }
  animate(t) {
    const x = this.omega * t + this.phase;
    this.angle = this.A * Math.sin(x);
    this.rate = this.A * this.omega * Math.cos(x);
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const hub = this.hub, B = this.B, S = this.S, L = this.L;
    for (let k = 0; k < 3; k++) this.ball[k] = hub[k] + (-B[k] * c + S[k] * s) * L;
  }
  collide(b, world) {
    const C = this.ball;
    const dx = b.px - C[0], dy = b.py - C[1], dz = b.pz - C[2];
    const rr = this.R + b.r;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d, ny = dy / d, nz = dz / d;
    // the ball's surface velocity where it touches: (rate T) x (q - hub)
    const hub = this.hub, T = this.T, w = this.rate;
    const qx = C[0] + nx * this.R - hub[0], qy = C[1] + ny * this.R - hub[1], qz = C[2] + nz * this.R - hub[2];
    const vx = w * (T[1] * qz - T[2] * qy), vy = w * (T[2] * qx - T[0] * qz), vz = w * (T[0] * qy - T[1] * qx);
    // a thud more than a bounce: a marble that runs into it from behind
    // shouldn't fly back up the slope
    world.contact(b, nx, ny, nz, rr - d, vx, vy, vz, 8, 0.35);
  }
  progress() {
    return -1;
  }
}

// ---------------------------------------------------------------------------
// Plinko board: an inclined board with staggered pegs, side walls, a glass
// cover, and a V collector at the bottom leading to the exit.
export class Plinko {
  // origin: top-centre of the board surface; D: down-slope unit vector;
  // L: lateral unit vector; Nn: board normal (up out of the board)
  constructor(origin, D, L, Nn, opts = {}) {
    this.type = 'plinko';
    this.kind = 'plinko';
    this.O = origin;
    this.D = D;
    this.L = L;
    this.Nn = Nn;
    this.W = opts.W ?? 8; // width
    this.len = opts.len ?? 10; // down-slope length
    this.exitW = opts.exitW ?? 2.8;
    this.cover = opts.cover ?? 1.3; // glass height above the board
    this.coverFrom = opts.coverFrom ?? 2.2;
    this.pegR = opts.pegR ?? 0.16;
    this.material = 'plastic';
    this.color = opts.color ?? 3;
    this.feature = opts.feature || 'PLINKO';
    this.index = -1;
    this.s0 = 0;
    this.flash = null;
    // pegs (in board coords d, l)
    const pegs = [];
    const rowDy = opts.rowDy ?? 1.45;
    const colDx = opts.colDx ?? 2.05;
    const funnelStart = this.len - 3.2;
    let row = 0;
    for (let d = 2.4; d < funnelStart - 0.4; d += rowDy, row++) {
      const off = row % 2 ? colDx / 2 : 0;
      // centred rows; a peg must leave a marble-sized gap to the wall (or
      // sit hard against it), or marbles wedge between peg and wall
      const n = Math.floor(this.W / colDx) + 1;
      for (let k = -n; k <= n; k++) {
        const l = k * colDx + off;
        const wallGap = this.W / 2 - Math.abs(l) - this.pegR - 0.08;
        if (wallGap < 1.45) continue;
        pegs.push([d, l]);
      }
    }
    this.pegs = pegs;
    this.flash = new Float32Array(pegs.length);
    this.funnelStart = funnelStart;
    // collector walls: from (funnelStart, +-W/2) to (len, +-exitW/2)
    this.walls = [
      [funnelStart, -this.W / 2, this.len, -this.exitW / 2],
      [funnelStart, this.W / 2, this.len, this.exitW / 2],
    ];
    // a back wall across the top, open where the chute comes in: marbles
    // bounced back uphill off the pegs mustn't fly out over the top edge
    const gap = opts.inW ?? 1.45;
    this.topWalls = [[0, -this.W / 2, 0, -gap], [0, gap, 0, this.W / 2]];
    // bounds
    const pts = [];
    for (const d of [0, this.len]) for (const l of [-this.W / 2, this.W / 2]) for (const n of [-0.3, this.cover + 0.3]) pts.push(this._world(d, l, n));
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    this.aabb = [mn[0] - 0.5, mn[1] - 0.5, mn[2] - 0.5, mx[0] + 0.5, mx[1] + 2.5, mx[2] + 0.5];
  }

  _world(d, l, n) {
    const O = this.O, D = this.D, L = this.L, N = this.Nn;
    return [O[0] + D[0] * d + L[0] * l + N[0] * n, O[1] + D[1] * d + L[1] * l + N[1] * n, O[2] + D[2] * d + L[2] * l + N[2] * n];
  }

  _local(b) {
    const O = this.O;
    const dx = b.px - O[0], dy = b.py - O[1], dz = b.pz - O[2];
    const D = this.D, L = this.L, N = this.Nn;
    return [dx * D[0] + dy * D[1] + dz * D[2], dx * L[0] + dy * L[1] + dz * L[2], dx * N[0] + dy * N[1] + dz * N[2]];
  }

  animate(t, dt) {
    for (let i = 0; i < this.flash.length; i++) this.flash[i] = Math.max(0, this.flash[i] - dt * 2.5);
  }

  collide(b, world) {
    const [d, l, n] = this._local(b);
    const r = b.r;
    if (d < -1 || d > this.len + 0.2 || Math.abs(l) > this.W / 2 + 1 || n < -1 || n > this.cover + 2.5) return;
    const D = this.D, L = this.L, N = this.Nn;
    // board
    if (n < r && n > -0.4) world.contact(b, N[0], N[1], N[2], r - n, 0, 0, 0, 1, 1, 1, 1);
    // cover (glass), only below the open top
    if (d > this.coverFrom && n > this.cover - r && n < this.cover) world.contact(b, -N[0], -N[1], -N[2], n + r - this.cover, 0, 0, 0, 4);
    // side walls (above the board only)
    if (n > -0.2) {
      const hw = this.W / 2;
      if (l > hw - r) world.contact(b, -L[0], -L[1], -L[2], l + r - hw, 0, 0, 0, 1);
      if (l < -hw + r) world.contact(b, L[0], L[1], L[2], -hw + r - l, 0, 0, 0, 1);
    }
    // pegs (cylinders along N)
    const pr = this.pegR;
    if (n < this.cover + 0.1) {
      for (let i = 0; i < this.pegs.length; i++) {
        const [pd, pl] = this.pegs[i];
        const ed = d - pd, el = l - pl;
        if (Math.abs(ed) > r + pr || Math.abs(el) > r + pr) continue;
        const q = Math.hypot(ed, el);
        if (q >= r + pr || q < 1e-9) continue;
        const ud = ed / q, ul = el / q;
        const nx = D[0] * ud + L[0] * ul, ny = D[1] * ud + L[1] * ul, nz = D[2] * ud + L[2] * ul;
        world.contact(b, nx, ny, nz, r + pr - q, 0, 0, 0, 9, 1.15);
        if (this.flash[i] < 0.6) this.flash[i] = 1;
      }
    }
    // back wall and collector walls (2D segments in d,l; thick 0.12)
    const segs = d < 1.2 ? this.topWalls : d > this.funnelStart - 0.6 ? this.walls : null;
    if (segs) {
      for (const [ad, al, bd, bl] of segs) {
        const ed = bd - ad, el = bl - al;
        const ll = ed * ed + el * el;
        let u = ((d - ad) * ed + (l - al) * el) / ll;
        u = Math.max(0, Math.min(1, u));
        const qd = ad + ed * u, ql = al + el * u;
        const xd = d - qd, xl = l - ql;
        const q = Math.hypot(xd, xl);
        const reach = r + 0.08;
        if (q >= reach || q < 1e-9) continue;
        const ud = xd / q, ul = xl / q;
        world.contact(b, D[0] * ud + L[0] * ul, D[1] * ud + L[1] * ul, D[2] * ud + L[2] * ul, reach - q, 0, 0, 0, 1);
      }
    }
  }

  // a chute-sized gap in its top wall; a chute-sized gap where its
  // collector walls meet at the bottom
  ports() {
    return {
      in: { kind: 'mouth', w: 2 * this.topWalls[0][3] * -1, p: this._world(0, 0, 0), t: this.D.slice() },
      out: { kind: 'mouth', w: this.exitW, p: this._world(this.len, 0, 0), t: this.D.slice() },
    };
  }

  progress(b) {
    const [d, l, n] = this._local(b);
    if (d < -1.5 || d > this.len + 0.1 || Math.abs(l) > this.W / 2 + 0.5 || n < -0.8 || n > this.cover + 3) return -1;
    return Math.max(0, d);
  }
}
