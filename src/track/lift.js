// The lap lift. In a race of more than one lap, a marble that finishes a lap
// drops through a drain in the cup at the bottom onto a sectioned conveyor:
// out under the course at ground level, up a tower that stands outside it,
// over the top and down into the start tray. One marble per section, so the
// order the lap ended in is the order the next lap starts in.
//
// Riding is kinematic (race.js moves the marbles along the path), so the
// lift never interacts with the course: it only has to stay clear of it,
// which running at ground level, outside the course's radius and above its
// highest point does.

export class LapLift {
  constructor(track, Rmax) {
    const bowl = track.bowl;
    const tray = track.startTray;
    // set down where the track says (into the start funnel), or behind the
    // grid, a marble's height above the tray floor
    const rel = tray.frameAtS(0.9);
    const lr = track.liftRelease;
    this.release = lr ? { ...lr } : { x: rel.px + rel.bx * 0.7, y: rel.py + rel.by * 0.7, z: rel.pz + rel.bz * 0.7, dx: rel.tx, dy: rel.ty, dz: rel.tz, s: 0.9 };
    // the tower: outside the course, on the start's side of it
    let ang = Math.atan2(rel.pz, rel.px);
    if (!Number.isFinite(ang)) ang = 0;
    const Rt = Rmax + 5;
    const tx = Math.cos(ang) * Rt, tz = Math.sin(ang) * Rt;
    const yg = 0.9; // the ground run (marble centres)
    const yTop = Math.max(this.release.y, track.bounds ? track.bounds[4] : this.release.y) + 3.5; // over everything
    this.drain = { x: bowl.cx, y: bowl.cy, z: bowl.cz, r: 0.95 };
    const R = this.release;
    const pts = [
      [bowl.cx, bowl.cy - 0.1, bowl.cz],
      [bowl.cx, yg, bowl.cz],
      [tx, yg, tz],
      [tx, yTop, tz],
    ];
    if (R.spout) {
      // a tilted spout: the last stretch runs down along the release
      // direction, so the marbles come out already going round the funnel
      const back = 3.2;
      const pre = [R.x - R.dx * back, R.y - R.dy * back, R.z - R.dz * back];
      pts.push([pre[0], yTop, pre[2]], pre, [R.x, R.y, R.z]);
    } else pts.push([R.x, yTop, R.z], [R.x, R.y, R.z]);
    this.corners = pts;
    this.tower = { x: tx, z: tz, y0: 0, y1: yTop };
    this._sample(pts, 1.6, 0.2);
    // sections every 1.5 units: a marble boards when one comes past
    this.spacing = 1.5;
  }

  // polyline with rounded corners, sampled every `step`
  _sample(pts, radius, step) {
    const out = [];
    const push = (p) => out.push(p);
    push(pts[0]);
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], c = pts[i], b = pts[i + 1];
      const din = norm(sub(c, a)), dout = norm(sub(b, c));
      const lin = len(sub(c, a)), lout = len(sub(b, c));
      const cut = Math.min(radius, lin * 0.45, lout * 0.45);
      const p0 = add(c, scale(din, -cut)), p1 = add(c, scale(dout, cut));
      push(p0);
      for (let k = 1; k < 8; k++) {
        const u = k / 8;
        // quadratic Bezier p0 -> c -> p1
        const q = [0, 1, 2].map((j) => (1 - u) * (1 - u) * p0[j] + 2 * (1 - u) * u * c[j] + u * u * p1[j]);
        push(q);
      }
      push(p1);
    }
    push(pts[pts.length - 1]);
    // resample by arc length
    const xs = [], ys = [], zs = [], ds = [];
    let d = 0;
    for (let i = 0; i < out.length; i++) {
      if (i > 0) {
        const segLen = len(sub(out[i], out[i - 1]));
        const n = Math.max(1, Math.ceil(segLen / step));
        for (let k = 1; k <= n; k++) {
          const u = k / n;
          xs.push(out[i - 1][0] + (out[i][0] - out[i - 1][0]) * u);
          ys.push(out[i - 1][1] + (out[i][1] - out[i - 1][1]) * u);
          zs.push(out[i - 1][2] + (out[i][2] - out[i - 1][2]) * u);
          d += segLen / n;
          ds.push(d);
        }
      } else {
        xs.push(out[0][0]); ys.push(out[0][1]); zs.push(out[0][2]); ds.push(0);
      }
    }
    this.xs = xs; this.ys = ys; this.zs = zs; this.ds = ds;
    this.length = d;
  }

  // position and direction at distance d along the lift
  at(d, out = {}) {
    const ds = this.ds;
    d = Math.max(0, Math.min(this.length, d));
    let lo = 0, hi = ds.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (ds[m] <= d) lo = m;
      else hi = m;
    }
    const span = ds[hi] - ds[lo] || 1;
    const u = (d - ds[lo]) / span;
    out.x = this.xs[lo] + (this.xs[hi] - this.xs[lo]) * u;
    out.y = this.ys[lo] + (this.ys[hi] - this.ys[lo]) * u;
    out.z = this.zs[lo] + (this.zs[hi] - this.zs[lo]) * u;
    const dl = Math.hypot(this.xs[hi] - this.xs[lo], this.ys[hi] - this.ys[lo], this.zs[hi] - this.zs[lo]) || 1;
    out.dx = (this.xs[hi] - this.xs[lo]) / dl;
    out.dy = (this.ys[hi] - this.ys[lo]) / dl;
    out.dz = (this.zs[hi] - this.zs[lo]) / dl;
    return out;
  }

  // ride speed: quick along (the runs are long), quicker straight up (an
  // express elevator)
  speedAt(dy) {
    return 16 + 6 * Math.abs(dy);
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
