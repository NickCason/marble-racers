// A built track: the ordered route of pieces (which define race progress),
// the extra obstacles, and helpers for spawning, rescue and cameras.

import { newFrame } from '../physics/path.js';

// Virtual piece for the air between a jump/drop and its catcher: no
// collisions, but it gives airborne marbles a progress value so the
// standings don't freeze mid-flight.
export class Gap {
  constructor(a, b, opts = {}) {
    this.type = 'gap';
    this.kind = opts.kind || 'gap';
    this.a = a; // [x,y,z] launch
    this.b = b; // [x,y,z] landing zone start
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    this.len = Math.hypot(d[0], d[2]) || 0.01; // horizontal
    this.dir = [d[0] / this.len, 0, d[2] / this.len];
    this.index = -1;
    this.s0 = 0;
    this.feature = opts.feature || null;
    this.aabb = [0, 0, 0, 0, 0, 0]; // never collides
    this.radius = opts.radius ?? 5;
    this.below = opts.below ?? 12;
    // how far above the line a marble can be and still count as in the gap
    // (a drop into a silo or tank: barely; other track may pass overhead)
    this.above = opts.above ?? 8;
  }
  // through the air: no edges to meet
  ports() {
    return { in: { kind: 'air', w: 0, p: this.a, t: null }, out: { kind: 'air', w: 0, p: this.b, t: null } };
  }

  collide() {}
  progress(b) {
    const dx = b.px - this.a[0], dz = b.pz - this.a[2];
    const s = dx * this.dir[0] + dz * this.dir[2];
    if (s < -0.5 || s > this.len + 0.5) return -1;
    const lat = Math.abs(dx * this.dir[2] - dz * this.dir[0]);
    if (lat > this.radius) return -1;
    const y = this.a[1] + (this.b[1] - this.a[1]) * Math.max(0, Math.min(1, s / this.len));
    if (b.py > y + this.above || b.py < y - this.below) return -1;
    return Math.max(0, Math.min(this.len, s));
  }
  spawnAt(s) {
    // not a place to put a marble: use the landing side
    return null;
  }
}

export class Track {
  constructor(world) {
    this.world = world;
    this.route = []; // progress pieces in order
    this.extras = []; // obstacles (gate, posts, paddles)
    this.all = []; // everything for rendering
    this.length = 0;
    this.finishS = 0;
    this.startS = 0;
    this.gate = null;
    this.grid = []; // starting slots [{x,y,z}]
    this.features = []; // [{label, s0, s1, piece}]
    this.name = '';
    this.seed = '';
    this.bounds = [0, 0, 0, 0, 0, 0];
    this.finishFrame = null;
    this.bowl = null;
    this.cams = []; // camera rigs for the TV director
    this.supports = []; // visual support posts
    this.holds = []; // regroup pens: {gate, s0, sGate, maxWait, ...} (race.js runs them)
  }

  addRoute(p) {
    p.s0 = this.length;
    this.length += p.len;
    this.route.push(p);
    this.all.push(p);
    if (p.type !== 'gap') this.world.addPiece(p);
    p.routeIndex = this.route.length - 1;
    return p;
  }

  addExtra(p) {
    this.extras.push(p);
    this.all.push(p);
    this.world.addPiece(p);
    return p;
  }

  finalize() {
    this.world.buildGrid();
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of this.all) {
      if (p.type === 'gap') continue;
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], p.aabb[k]);
        mx[k] = Math.max(mx[k], p.aabb[k + 3]);
      }
    }
    this.bounds = [...mn, ...mx];
    this.minY = mn[1];
  }

  // Where should a rescued marble go back in? Global progress -> a position
  // on the route at or just before s, with the direction of travel.
  spawnAt(s, r = 0.5) {
    s = Math.max(0, Math.min(this.length - 0.1, s));
    const i0 = this.pieceIndexAt(s);
    // walk back to a piece that can hold a marble
    for (let i = i0; i >= 0; i--) {
      const p = this.route[i];
      const local = Math.max(0, Math.min(p.len, s - p.s0));
      const sp = this._spawnOn(p, local, r);
      if (sp) return sp;
      if (i > 0) s = this.route[i - 1].s0 + this.route[i - 1].len - 0.5;
    }
    // nothing behind (the start plate): the first piece ahead that can
    for (let i = i0 + 1; i < this.route.length; i++) {
      const sp = this._spawnOn(this.route[i], 0.5, r);
      if (sp) return sp;
    }
    return null;
  }

  _spawnOn(p, local, r) {
    if (p.spawnOn) return p.spawnOn(local, r);
    if (p.type === 'channel') {
      const f = p.frameAtS(Math.max(0.3, Math.min(p.len - 0.3, local)));
      const up = r + 0.25;
      return { x: f.px + f.bx * up, y: f.py + f.by * up, z: f.pz + f.bz * up, dx: f.tx, dy: f.ty, dz: f.tz, s: p.s0 + local };
    }
    if (p.type === 'plinko') {
      const d = Math.max(0.6, Math.min(p.len - 1, local));
      const q = p._world(d, 0, r + 0.2);
      return { x: q[0], y: q[1], z: q[2], dx: p.D[0], dy: p.D[1], dz: p.D[2], s: p.s0 + d };
    }
    if (p.type === 'revolution') {
      if (p.kind === 'bowl') return { x: p.cx, y: p.cy + 1.5, z: p.cz, dx: 0, dy: -1, dz: 0, s: p.s0 };
      // the slime tank: set it down in the bowl, past the slime
      if (p.slime) return { x: p.cx + p.hole + 0.6, y: p.cy + p.bowlY(p.hole + 0.6) + r + 0.3, z: p.cz, dx: 0, dy: -1, dz: 0, s: p.s0 + p.vLen + p.spiral * 0.8 };
      // drop it in near the hole so it spirals out quickly
      const rho = Math.min(p.R - 1, p.hole + 1.2);
      const y = p.cy + 0.9 + r;
      return { x: p.cx + rho, y: y + 0.5, z: p.cz, dx: 0, dy: -1, dz: 0, s: p.s0 + p.spiral * 0.8 };
    }
    return null;
  }

  pieceIndexAt(s) {
    let lo = 0, hi = this.route.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.route[m].s0 <= s) lo = m; else hi = m - 1;
    }
    return lo;
  }

  // A point and direction on the route at global s (cameras, minimap).
  pointAt(s, out = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 }) {
    const i = this.pieceIndexAt(Math.max(0, Math.min(this.length, s)));
    const p = this.route[i];
    const local = Math.max(0, Math.min(p.len, s - p.s0));
    if (p.type === 'channel') {
      const f = p.frameAtS(local, _f);
      out.x = f.px; out.y = f.py; out.z = f.pz; out.dx = f.tx; out.dy = f.ty; out.dz = f.tz;
    } else if (p.type === 'plinko') {
      const q = p._world(local, 0, 0.5);
      out.x = q[0]; out.y = q[1]; out.z = q[2]; out.dx = p.D[0]; out.dy = p.D[1]; out.dz = p.D[2];
    } else if (p.pointAt) {
      p.pointAt(local, out);
    } else if (p.type === 'revolution') {
      const f = local / p.len;
      const rho = p.kind === 'bowl' ? p.R * (1 - f) : p.R - (p.R - p.hole) * Math.min(1, f * 1.1);
      const ang = f * Math.PI * 2 * 1.2;
      out.x = p.cx + Math.cos(ang) * rho; out.z = p.cz + Math.sin(ang) * rho;
      out.y = p.cy + (p.kind === 'bowl' ? 0.6 : p.depth * (1 - f));
      out.dx = -Math.sin(ang); out.dy = 0; out.dz = Math.cos(ang);
    } else if (p.type === 'gap') {
      const f = local / p.len;
      out.x = p.a[0] + (p.b[0] - p.a[0]) * f;
      out.y = p.a[1] + (p.b[1] - p.a[1]) * f;
      out.z = p.a[2] + (p.b[2] - p.a[2]) * f;
      out.dx = p.dir[0]; out.dy = 0; out.dz = p.dir[2];
    }
    return out;
  }
}

const _f = newFrame();
