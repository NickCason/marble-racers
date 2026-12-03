// The tumbler: a big glass drum, like a lottery drum, turning about an axis
// that runs gently downhill. Its vanes twist a full turn along its length,
// like the flights of an Archimedes screw: marbles ride between them, get
// scooped up and dropped over and over, and are carried down the drum at
// the screw's steady pace - nobody zips straight through, nobody is stuck.
// Marbles roll in at the bottom of the top end and roll out at the bottom of
// the far end onto the next chute. The ends are fixed walls with a mouth at
// the bottom, so nothing is flung out of the sides of the drum.
//
// Pure luck: the drum turns at its own steady rate whoever is inside.
//
//   A  axis at the drum's top end (world), T axis direction (downhill),
//   V  "up" across the drum (perpendicular to T, in the vertical plane);
//   U = V x T across. Local coords: a along T, x along U, y along V.

const _o = [0, 0, 0];

export class Tumbler {
  constructor(A, T, V, opts = {}) {
    this.type = 'tumbler';
    this.A = A;
    this.T = T;
    this.V = V;
    this.U = [V[1] * T[2] - V[2] * T[1], V[2] * T[0] - V[0] * T[2], V[0] * T[1] - V[1] * T[0]];
    this.R = opts.R ?? 2.5;
    this.len = opts.L ?? 9;
    this.vanes = opts.vanes ?? 6;
    this.vh = opts.vh ?? 0.6; // vane height
    this.vt = 0.12; // vane thickness
    this.w = opts.w ?? 1.3; // rad/s
    // the vanes twist along the drum (helical flights), the way that carries
    // marbles toward the far end as it turns: tau radians per unit of length
    this.tau = -Math.sign(this.w || 1) * (opts.twist ?? Math.PI * 2) / this.len;
    // the openings in the fixed end walls: a chute-sized notch at the bottom
    // the flights stop short of the far end: a clear stretch where marbles
    // drop to the bottom and roll out (or they ride round pinned in the
    // corner of a flight and the end wall)
    this.endGap = opts.endGap ?? 1.4;
    this.mouth = opts.mouth ?? 1.75; // height
    // half widths: each as wide as the chute on that side, so the chute's
    // walls meet the notch's edges (track/ports.js)
    this.mouthIn = opts.mouthIn ?? 1.48;
    this.mouthOut = opts.mouthOut ?? 2.15;
    this.material = 'glass';
    this.color = opts.color ?? 2;
    this.feature = opts.feature || 'THE TUMBLER';
    this.index = -1;
    this.s0 = 0;
    this.theta = 0;
    // bounds: the drum and its end walls
    const pts = [];
    for (const a of [-0.3, this.len + 0.3]) for (const x of [-this.R - 0.5, this.R + 0.5]) for (const y of [-this.R - 0.5, this.R + 0.5]) pts.push(this._world(a, x, y));
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    this.aabb = [mn[0], mn[1], mn[2], mx[0], mx[1], mx[2]];
  }

  _world(a, x, y, out = [0, 0, 0]) {
    const A = this.A, T = this.T, U = this.U, V = this.V;
    out[0] = A[0] + T[0] * a + U[0] * x + V[0] * y;
    out[1] = A[1] + T[1] * a + U[1] * x + V[1] * y;
    out[2] = A[2] + T[2] * a + U[2] * x + V[2] * y;
    return out;
  }

  _local(b) {
    const A = this.A;
    const dx = b.px - A[0], dy = b.py - A[1], dz = b.pz - A[2];
    const T = this.T, U = this.U, V = this.V;
    _o[0] = dx * T[0] + dy * T[1] + dz * T[2];
    _o[1] = dx * U[0] + dy * U[1] + dz * U[2];
    _o[2] = dx * V[0] + dy * V[1] + dz * V[2];
    return _o;
  }

  // a direction in the drum's cross-section (x along U, y along V) to world
  _dir(x, y) {
    const U = this.U, V = this.V;
    return [U[0] * x + V[0] * y, U[1] * x + V[1] * y, U[2] * x + V[2] * y];
  }

  // the drum turns with the race clock
  animate(t) {
    this.theta = this.w * t;
  }

  collide(b, world) {
    const [a, x, y] = this._local(b);
    const r = b.r;
    const R = this.R;
    if (a < -1.2 || a > this.len + 1.2) return;
    const rho = Math.hypot(x, y);
    if (rho > R + 0.8) return;
    const w = this.w;
    // wall surface speed at a point (cx, cy) of the cross-section: w x r
    const push = (nx, ny, depth, cx, cy, kind, e = 1, mu = 1) => {
      const n = this._dir(nx, ny);
      const v = this._dir(-cy * w, cx * w);
      world.contact(b, n[0], n[1], n[2], depth, v[0], v[1], v[2], kind, e, mu);
    };
    const inside = a > -0.05 && a < this.len + 0.05;
    // the drum's glass wall, from inside
    if (inside && rho > R - r && rho < R + 0.4 && rho > 1e-6) {
      const ux = x / rho, uy = y / rho;
      push(-ux, -uy, rho + r - R, ux * R, uy * R, 4, 1, 1.1);
    }
    // the vanes: plates from R - vh out to the wall, the drum's whole
    // length, twisting along it and turning with it
    if (inside && a < this.len - this.endGap + r && rho > R - this.vh - r) {
      const ht = this.vt / 2;
      const tw = this.tau * a;
      for (let k = 0; k < this.vanes; k++) {
        const ph = this.theta + tw + (k / this.vanes) * Math.PI * 2;
        const dx = Math.cos(ph), dy = Math.sin(ph); // along the vane (outward)
        const nx = -dy, ny = dx; // across it
        const s = x * dx + y * dy;
        if (s < R - this.vh - r || s > R) continue;
        const q = x * nx + y * ny;
        if (Math.abs(q) > r + ht) continue;
        if (s >= R - this.vh) {
          // a face: a helicoid, so its normal leans along the axis (s tau),
          // and as the drum turns it shoves marbles toward the far end
          const sg = q >= 0 ? 1 : -1;
          const lean = -s * this.tau;
          const inv = 1 / Math.hypot(1, lean);
          const cx = x - nx * q + nx * ht * sg, cy = y - ny * q + ny * ht * sg;
          const n = this._dir(nx * sg * inv, ny * sg * inv);
          const T = this.T;
          const ax = lean * sg * inv;
          const v = this._dir(-cy * w, cx * w);
          world.contact(b, n[0] + T[0] * ax, n[1] + T[1] * ax, n[2] + T[2] * ax, (r + ht - Math.abs(q)) * inv, v[0], v[1], v[2], 1, 0.8, 0.7);
        } else {
          // the vane's inner edge (a line along the axis)
          const ex = dx * (R - this.vh), ey = dy * (R - this.vh);
          const px = x - ex, py = y - ey;
          const d = Math.hypot(px, py);
          if (d < r && d > 1e-6) push(px / d, py / d, r - d, ex, ey, 1, 0.8, 1.2);
        }
      }
    }
    // the fixed end walls, with a chute-sized mouth at the bottom
    if (rho < R + 0.3 && y > -R - 0.4) {
      const low = y < -R + this.mouth;
      if (a < r && a > -0.6 && !(low && Math.abs(x) < this.mouthIn)) world.contact(b, this.T[0], this.T[1], this.T[2], r - a, 0, 0, 0, 4);
      const L = this.len;
      if (a > L - r && a < L + 0.6 && !(low && Math.abs(x) < this.mouthOut)) world.contact(b, -this.T[0], -this.T[1], -this.T[2], a + r - L, 0, 0, 0, 4);
    }
  }

  progress(b) {
    const [a, x, y] = this._local(b);
    if (a < -1 || a > this.len + 0.6 || Math.hypot(x, y) > this.R + 0.6) return -1;
    return Math.max(0, Math.min(this.len, a));
  }

  // where it meets its neighbours (track/ports.js): a chute-sized notch in
  // each end wall, at the bottom
  ports() {
    const R = this.R;
    const at = (a) => ({ p: this._world(a, 0, -R), t: this.T.slice() });
    return {
      in: { kind: 'mouth', w: 2 * this.mouthIn, h: this.mouth, ...at(0) },
      out: { kind: 'mouth', w: 2 * this.mouthOut, h: this.mouth, ...at(this.len) },
    };
  }

  // cameras and the minimap: along the bottom of the drum
  pointAt(local, out) {
    const p = this._world(Math.max(0, Math.min(this.len, local)), 0, -this.R + 0.6);
    out.x = p[0]; out.y = p[1]; out.z = p[2];
    out.dx = this.T[0]; out.dy = this.T[1]; out.dz = this.T[2];
    return out;
  }

  // a rescued marble goes back in at the bottom
  spawnOn(local, r) {
    const a = Math.max(0.6, Math.min(this.len - 0.6, local));
    const p = this._world(a, 0, -this.R + r + 0.25);
    return { x: p[0], y: p[1], z: p[2], dx: this.T[0], dy: this.T[1], dz: this.T[2], s: this.s0 + a };
  }
}
