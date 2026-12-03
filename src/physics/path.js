// A track centreline, sampled densely, with a frame at every sample:
//   T  tangent (direction of travel)
//   N  right   (the profile's +x)
//   B  up      (the profile's +y, the floor normal at the centreline)
// plus the arc length s.
//
// localCoords(p) maps a world point to (segment, u, s, x, y): the point lies
// in the plane through C(u) normal to T(u), where C and T are interpolated
// linearly within the segment. Because T is interpolated (not taken per
// segment), the plane turns smoothly and so do the contact normals - no seams
// at the samples.

export class Path {
  constructor(n) {
    this.n = n;
    this.cx = new Float64Array(n);
    this.cy = new Float64Array(n);
    this.cz = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.ty = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.nx = new Float64Array(n);
    this.ny = new Float64Array(n);
    this.nz = new Float64Array(n);
    this.bx = new Float64Array(n);
    this.by = new Float64Array(n);
    this.bz = new Float64Array(n);
    this.s = new Float64Array(n);
    this.len = 0;
    // bounds
    this.min = [Infinity, Infinity, Infinity];
    this.max = [-Infinity, -Infinity, -Infinity];
  }

  // Build from arrays of {p:[x,y,z], t:[...], n:[...], b:[...]} frames.
  static fromFrames(frames) {
    const P = new Path(frames.length);
    let s = 0;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (i > 0) {
        const g = frames[i - 1];
        s += Math.hypot(f.p[0] - g.p[0], f.p[1] - g.p[1], f.p[2] - g.p[2]);
      }
      P.cx[i] = f.p[0]; P.cy[i] = f.p[1]; P.cz[i] = f.p[2];
      P.tx[i] = f.t[0]; P.ty[i] = f.t[1]; P.tz[i] = f.t[2];
      P.nx[i] = f.n[0]; P.ny[i] = f.n[1]; P.nz[i] = f.n[2];
      P.bx[i] = f.b[0]; P.by[i] = f.b[1]; P.bz[i] = f.b[2];
      P.s[i] = s;
      for (let k = 0; k < 3; k++) {
        if (f.p[k] < P.min[k]) P.min[k] = f.p[k];
        if (f.p[k] > P.max[k]) P.max[k] = f.p[k];
      }
    }
    P.len = s;
    return P;
  }

  // Solve for u in segment i: (p - C(u)) . T(u) = 0. Returns u (may be
  // outside [0,1] when the point is past the segment).
  _solveU(i, px, py, pz) {
    const j = i + 1;
    const ax = px - this.cx[i];
    const ay = py - this.cy[i];
    const az = pz - this.cz[i];
    const dcx = this.cx[j] - this.cx[i];
    const dcy = this.cy[j] - this.cy[i];
    const dcz = this.cz[j] - this.cz[i];
    const t0x = this.tx[i];
    const t0y = this.ty[i];
    const t0z = this.tz[i];
    const dtx = this.tx[j] - t0x;
    const dty = this.ty[j] - t0y;
    const dtz = this.tz[j] - t0z;
    // f(u) = a + b u + c u^2
    const a = ax * t0x + ay * t0y + az * t0z;
    const b = ax * dtx + ay * dty + az * dtz - (dcx * t0x + dcy * t0y + dcz * t0z);
    const c = -(dcx * dtx + dcy * dty + dcz * dtz);
    let u = b !== 0 ? -a / b : 0;
    // two Newton steps on the (nearly linear) quadratic
    for (let k = 0; k < 2; k++) {
      const f = a + u * (b + c * u);
      const df = b + 2 * c * u;
      if (df === 0) break;
      u -= f / df;
    }
    return u;
  }

  // Find the segment containing p's projection, starting the search at
  // `hint`. Returns the segment index, writes u into out[0]; -1 if p projects
  // before the start or past the end.
  locate(px, py, pz, hint, out) {
    const last = this.n - 2;
    let i = hint < 0 ? this._nearestSample(px, py, pz) : hint;
    if (i > last) i = last;
    if (i < 0) i = 0;
    for (let iter = 0; iter < this.n + 2; iter++) {
      const u = this._solveU(i, px, py, pz);
      if (u < 0) {
        if (i === 0) { out[0] = u; return u > -1e-9 ? 0 : -1; }
        i--;
        // guard against ping-pong at a kink: accept if the other side says >1
        const u2 = this._solveU(i, px, py, pz);
        if (u2 > 1) { out[0] = 0; return i + 1; }
        continue;
      }
      if (u > 1) {
        if (i === last) { out[0] = u; return u < 1 + 1e-9 ? last : -1; }
        i++;
        continue;
      }
      out[0] = u;
      return i;
    }
    return -1;
  }

  // Spatial index of samples (so a ball can find "its" part of a long or
  // self-overlapping path, e.g. a loop's entry vs exit, without a full scan).
  buildIndex(cell = 3) {
    this.icell = cell;
    this.index = new Map();
    for (let i = 0; i < this.n; i++) {
      const k = ikey(Math.floor(this.cx[i] / cell), Math.floor(this.cy[i] / cell), Math.floor(this.cz[i] / cell));
      let l = this.index.get(k);
      if (!l) this.index.set(k, (l = []));
      l.push(i);
    }
  }

  // Nearest sample within the 27 cells around p, or -1 if none.
  nearestNear(px, py, pz) {
    const c = this.icell;
    const x = Math.floor(px / c), y = Math.floor(py / c), z = Math.floor(pz / c);
    let best = -1;
    let bd = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const l = this.index.get(ikey(x + dx, y + dy, z + dz));
          if (!l) continue;
          for (let k = 0; k < l.length; k++) {
            const i = l[k];
            const d = (px - this.cx[i]) ** 2 + (py - this.cy[i]) ** 2 + (pz - this.cz[i]) ** 2;
            if (d < bd) { bd = d; best = i; }
          }
        }
    return best < 0 ? -1 : Math.min(best, this.n - 2);
  }

  _nearestSample(px, py, pz) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      const d = (px - this.cx[i]) ** 2 + (py - this.cy[i]) ** 2 + (pz - this.cz[i]) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return Math.min(best, this.n - 2);
  }

  // Interpolated frame at (segment i, u) into `f` (an object with fields
  // px..bz, s). N and B are re-orthonormalised against T.
  frameAt(i, u, f) {
    const j = i + 1;
    const v = 1 - u;
    f.px = this.cx[i] * v + this.cx[j] * u;
    f.py = this.cy[i] * v + this.cy[j] * u;
    f.pz = this.cz[i] * v + this.cz[j] * u;
    let tx = this.tx[i] * v + this.tx[j] * u;
    let ty = this.ty[i] * v + this.ty[j] * u;
    let tz = this.tz[i] * v + this.tz[j] * u;
    let l = Math.hypot(tx, ty, tz) || 1;
    tx /= l; ty /= l; tz /= l;
    let nx = this.nx[i] * v + this.nx[j] * u;
    let ny = this.ny[i] * v + this.ny[j] * u;
    let nz = this.nz[i] * v + this.nz[j] * u;
    const d = nx * tx + ny * ty + nz * tz;
    nx -= d * tx; ny -= d * ty; nz -= d * tz;
    l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    // B = N x T
    f.bx = ny * tz - nz * ty;
    f.by = nz * tx - nx * tz;
    f.bz = nx * ty - ny * tx;
    f.tx = tx; f.ty = ty; f.tz = tz;
    f.nx = nx; f.ny = ny; f.nz = nz;
    f.s = this.s[i] * v + this.s[j] * u;
    return f;
  }
}

function ikey(x, y, z) {
  return ((x + 32768) * 65536 + (y + 32768)) * 65536 + (z + 32768);
}

export function newFrame() {
  return { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 1, nx: -1, ny: 0, nz: 0, bx: 0, by: 1, bz: 0, s: 0 };
}

// ---------------------------------------------------------------------------
// Turtle: builds frames by integrating heading (yaw), pitch and bank along the
// arc length. Every segment type is a set of rate functions over u in [0,1],
// so joins are smooth (yaw/pitch continuous; rates eased to zero at the ends).

const UP = [0, 1, 0];

export function frameFromTangent(t, upPref, bank) {
  // N = normalize(T x Up), B = N x T, then roll by bank about T
  let nx = t[1] * upPref[2] - t[2] * upPref[1];
  let ny = t[2] * upPref[0] - t[0] * upPref[2];
  let nz = t[0] * upPref[1] - t[1] * upPref[0];
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  let bx = ny * t[2] - nz * t[1];
  let by = nz * t[0] - nx * t[2];
  let bz = nx * t[1] - ny * t[0];
  if (bank) {
    const c = Math.cos(bank);
    const s = Math.sin(bank);
    const n2 = [nx * c + bx * s, ny * c + by * s, nz * c + bz * s];
    const b2 = [bx * c - nx * s, by * c - ny * s, bz * c - nz * s];
    return { n: n2, b: b2 };
  }
  return { n: [nx, ny, nz], b: [bx, by, bz] };
}

export function tangentOf(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
}

// Frame from heading/pitch/bank. Right (N) comes from the heading alone, so it
// stays well defined even when the track points straight down.
export function turtleFrame(x, y, z, yaw, pitch, bank) {
  const t = tangentOf(yaw, pitch);
  let nx = -Math.cos(yaw), ny = 0, nz = Math.sin(yaw);
  // B = N x T
  let bx = ny * t[2] - nz * t[1];
  let by = nz * t[0] - nx * t[2];
  let bz = nx * t[1] - ny * t[0];
  if (bank) {
    const c = Math.cos(bank);
    const s = Math.sin(bank);
    const n2x = nx * c + bx * s, n2y = ny * c + by * s, n2z = nz * c + bz * s;
    const b2x = bx * c - nx * s, b2y = by * c - ny * s, b2z = bz * c - nz * s;
    nx = n2x; ny = n2y; nz = n2z;
    bx = b2x; by = b2y; bz = b2z;
  }
  return { p: [x, y, z], t, n: [nx, ny, nz], b: [bx, by, bz] };
}

// The cursor a track is grown from.
export class Turtle {
  constructor(x, y, z, yaw, pitch) {
    this.x = x; this.y = y; this.z = z;
    this.yaw = yaw;
    this.pitch = pitch;
    this.bank = 0;
  }
  clone() {
    const t = new Turtle(this.x, this.y, this.z, this.yaw, this.pitch);
    t.bank = this.bank;
    return t;
  }
  frame() {
    return turtleFrame(this.x, this.y, this.z, this.yaw, this.pitch, this.bank);
  }
  // Integrate a run of length L with rate functions of u in [0,1]:
  //   yawRate(u)   radians per unit length (horizontal turn rate)
  //   pitchAt(u)   absolute pitch (radians) - or null to keep
  //   bankAt(u)    absolute bank (radians)
  // Appends frames (excluding the starting frame if `skipFirst`).
  run(L, { yawRate = null, pitchAt = null, bankAt = null, ds = 0.2 } = {}, frames = [], skipFirst = false) {
    const steps = Math.max(2, Math.ceil(L / ds));
    const h = L / steps;
    if (!skipFirst) frames.push(this.frame());
    const p0 = this.pitch;
    for (let k = 0; k < steps; k++) {
      // midpoint integration of heading so curves close accurately
      const um = (k + 0.5) / steps;
      const u1 = (k + 1) / steps;
      const yr = yawRate ? yawRate(um) : 0;
      const pm = pitchAt ? pitchAt(um, p0) : this.pitch;
      const yawMid = this.yaw + yr * h * 0.5;
      const tm = tangentOf(yawMid, pm);
      this.x += tm[0] * h;
      this.y += tm[1] * h;
      this.z += tm[2] * h;
      this.yaw += yr * h;
      if (pitchAt) this.pitch = pitchAt(u1, p0);
      if (bankAt) this.bank = bankAt(u1);
      frames.push(this.frame());
    }
    return frames;
  }
}

// Smooth window: 0 at the ends, 1 in the middle, eased over `edge` of the run.
export function ease(u, edge = 0.2) {
  if (u < edge) return smooth(u / edge);
  if (u > 1 - edge) return smooth((1 - u) / edge);
  return 1;
}
export function smooth(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}
export function smoother(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * x * (x * (x * 6 - 15) + 10);
}
