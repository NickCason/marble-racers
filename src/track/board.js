// The playfield: a wide, gently tilted board the whole field fits across,
// scattered with things to bounce through - pins (they ring like a
// xylophone), round posts (bouncy), wedges, little kicker ramps, a wavy
// floor - and holes that drop a marble into a glass tunnel under the board,
// which carries it on and pops it back up further down, no slower. A glass
// cover keeps everything on the board; a V at the bottom gathers the
// marbles into the exit. Layout comes from the generator (f_board).
//
// Board coordinates: d down the slope, l across (L), n up out of the board.

import { Channel } from './channel.js';
import { newFrame } from '../physics/path.js';

// A tunnel under the board: a glass tube with an air jet that keeps a
// marble moving through it at speed, so it always pops back up.
export class TunnelTube extends Channel {
  constructor(frames, profile, opts = {}) {
    super(frames, profile, { ...opts, noProgress: true });
    this.kind = 'tunnel';
    this.rad = profile.w / 2;
    this.jet = opts.jet ?? 7.5; // speed it carries marbles at
    this.jetA = opts.jetA ?? 32; // how hard it pushes (more than gravity, so up the exit too)
  }
  collide(b, world) {
    super.collide(b, world);
    if (!world.dt || b.vx === undefined) return;
    const s = this.progress(b);
    if (s < this.len * 0.05) return;
    const f = this.frameAtS(s, _tf);
    const off = this.rad + 0.07;
    const ex = b.px - (f.px + f.bx * off), ey = b.py - (f.py + f.by * off), ez = b.pz - (f.pz + f.bz * off);
    const al = ex * f.tx + ey * f.ty + ez * f.tz;
    const qx = ex - f.tx * al, qy = ey - f.ty * al, qz = ez - f.tz * al;
    if (qx * qx + qy * qy + qz * qz > this.rad * this.rad) return; // not inside
    const v = b.vx * f.tx + b.vy * f.ty + b.vz * f.tz;
    if (v >= this.jet) return;
    const dv = Math.min(this.jet - v, this.jetA * world.dt);
    b.vx += f.tx * dv; b.vy += f.ty * dv; b.vz += f.tz * dv;
  }
}
const _tf = newFrame();

export class Board {
  // origin: top-centre of the board surface; D down-slope, L lateral, Nn normal
  constructor(origin, D, L, Nn, opts = {}) {
    this.type = 'board';
    this.kind = 'board';
    this.O = origin;
    this.D = D;
    this.L = L;
    this.Nn = Nn;
    this.W = opts.W ?? 8;
    this.len = opts.len ?? 15;
    this.exitW = opts.exitW ?? 2.8;
    this.cover = opts.cover ?? 1.8;
    this.coverFrom = opts.coverFrom ?? 0.3;
    this.material = 'plastic';
    this.color = opts.color ?? 3;
    this.feature = opts.feature || 'THE PLAYFIELD';
    this.style = opts.style || 'mixed';
    this.index = -1;
    this.s0 = 0;
    // the floor: a gentle wave (amplitude a, wavelength, phases)
    this.wave = opts.wave || null; // {a, k, ph, ph2}
    this.ramps = opts.ramps || []; // {d0, l, w, len, h}
    this.holes = opts.holes || []; // {d, l, R, exit}
    this.items = opts.items || []; // {kind: 'pin'|'post'|'wedge', d, l, r, (wedge) pts:[[d,l]x3]}
    this.funnelStart = this.len - 3.4;
    this.walls = [
      [this.funnelStart, -this.W / 2, this.len, -this.exitW / 2],
      [this.funnelStart, this.W / 2, this.len, this.exitW / 2],
    ];
    // a back wall across the top, open where the chute comes in (marbles
    // knocked back uphill mustn't roll off the top)
    const gap = opts.inW ?? 1.45;
    this.topWalls = [[0, -this.W / 2, 0, -gap], [0, gap, 0, this.W / 2]];
    this.flash = new Float32Array(this.items.length);
    this.under = new Set(); // ball ids down a hole
    this.events = []; // {type: 'in'|'out', d, l, t}
    this.t = 0;
    const pts = [];
    for (const d of [0, this.len]) for (const l of [-this.W / 2, this.W / 2]) for (const n of [-3.2, this.cover + 0.3]) pts.push(this._world(d, l, n));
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

  // floor height above the plane at (d, l), and its slope; out = [z, dz/dd, dz/dl]
  heightAt(d, l, out = [0, 0, 0]) {
    let z = 0, gd = 0, gl = 0;
    const w = this.wave;
    if (w && d > 1.2 && d < this.funnelStart) {
      // fade the wave in and out so the ends stay flat
      const fade = Math.min(1, (d - 1.2) / 1.5, (this.funnelStart - d) / 1.5);
      const s = Math.sin(w.k * d + w.ph), c = Math.cos(w.k * d + w.ph);
      const m = 0.75 + 0.25 * Math.sin(0.8 * l + w.ph2), mc = 0.2 * Math.cos(0.8 * l + w.ph2);
      z += w.a * fade * s * m;
      gd += w.a * fade * w.k * c * m;
      gl += w.a * fade * s * mc;
    }
    for (const r of this.ramps) {
      const u = (d - r.d0) / r.len;
      if (u <= 0 || u >= 1) continue;
      const e = Math.abs(l - r.l);
      const half = r.w / 2;
      if (e > half + 0.35) continue;
      // lateral: full height in the middle, sloping off at the sides
      const lat = e <= half - 0.1 ? 1 : 1 - (e - (half - 0.1)) / 0.45;
      const latG = e <= half - 0.1 ? 0 : -Math.sign(l - r.l) / 0.45;
      // along: a curved kicker, steepest at its lip
      z += r.h * u * u * lat;
      gd += ((r.h * 2 * u) / r.len) * lat;
      gl += r.h * u * u * latG;
    }
    out[0] = z; out[1] = gd; out[2] = gl;
    return out;
  }

  // holes are ovals: R across, Rd (default R) down the slope
  holeAt(d, l) {
    for (const h of this.holes) {
      const ed = (d - h.d) / (h.Rd || h.R), el = (l - h.l) / h.R;
      if (ed * ed + el * el < 1) return h;
    }
    return null;
  }

  animate(t, dt) {
    this.t = t;
    for (let i = 0; i < this.flash.length; i++) this.flash[i] = Math.max(0, this.flash[i] - dt * 2.5);
  }

  collide(b, world) {
    const [d, l, n] = this._local(b);
    const r = b.r;
    if (d < -1 || d > this.len + 0.2 || Math.abs(l) > this.W / 2 + 1 || n < -3.4 || n > this.cover + 2.5) return;
    const D = this.D, L = this.L, N = this.Nn;
    const H = this.heightAt(d, l, _h);
    const z = H[0];
    let hole = this.holeAt(d, l);
    // an exit is a trapdoor: it opens for a marble coming up the tunnel,
    // and is floor for anything rolling over it from above
    if (hole && hole.exit && !this.under.has(b.id)) hole = null;
    // down a hole (or coming back up one)? (sound + pictures)
    if (world.dt && b.vx !== undefined) {
      const down = hole && n < z - r * 0.4;
      if (down && !this.under.has(b.id)) {
        this.under.add(b.id);
        if (!hole.exit) this._event('in', hole);
      } else if (!down && this.under.has(b.id) && n > z) {
        this.under.delete(b.id);
        if (hole && hole.exit) this._event('out', hole);
      }
    }
    if (n < -0.45) return; // below the board: the tunnels take over
    if (!hole) {
      // the floor (with its waves and ramps), pushing out along its normal
      const gap = n - z;
      if (gap < r && gap > -0.45) {
        const inv = 1 / Math.hypot(H[1], H[2], 1);
        const nd = -H[1] * inv, nl = -H[2] * inv, nn = inv;
        world.contact(b, D[0] * nd + L[0] * nl + N[0] * nn, D[1] * nd + L[1] * nl + N[1] * nn, D[2] * nd + L[2] * nl + N[2] * nn, (r - gap) * nn, 0, 0, 0, 1);
      }
    } else {
      // the hole's rim: the marble rolls over its edge and drops in
      const ed = d - hole.d, el = l - hole.l;
      const Rd = hole.Rd || hole.R;
      const q = Math.hypot(ed / Rd, el / hole.R) || 1e-6;
      const rd = hole.d + ed / q, rl = hole.l + el / q;
      const xd = d - rd, xl = l - rl, xn = n - z;
      const dist = Math.hypot(xd, xl, xn);
      if (dist < r && dist > 1e-6) {
        const ud = xd / dist, ul = xl / dist, un = xn / dist;
        world.contact(b, D[0] * ud + L[0] * ul + N[0] * un, D[1] * ud + L[1] * ul + N[1] * un, D[2] * ud + L[2] * ul + N[2] * un, r - dist, 0, 0, 0, 1);
      }
    }
    // glass cover
    if (d > this.coverFrom && n > this.cover - r && n < this.cover) world.contact(b, -N[0], -N[1], -N[2], n + r - this.cover, 0, 0, 0, 4);
    // side walls
    const hw = this.W / 2;
    if (l > hw - r) world.contact(b, -L[0], -L[1], -L[2], l + r - hw, 0, 0, 0, 1);
    if (l < -hw + r) world.contact(b, L[0], L[1], L[2], -hw + r - l, 0, 0, 0, 1);
    // things on the board (all stand up to the cover)
    if (n < this.cover + 0.1) {
      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const ed = d - it.d, el = l - it.l;
        const reach = r + it.r;
        if (Math.abs(ed) > reach + 0.6 || Math.abs(el) > reach + 0.6) continue;
        if (it.kind === 'wedge') {
          const c = closestOnTri(d, l, it.pts, _c);
          const xd = d - c[0], xl = l - c[1];
          let q = Math.hypot(xd, xl);
          let ud, ul, depth;
          if (c[2]) {
            // centre inside the wedge: out through the nearest edge
            ud = c[3]; ul = c[4]; depth = r + c[5];
          } else {
            if (q >= r || q < 1e-9) continue;
            ud = xd / q; ul = xl / q; depth = r - q;
          }
          world.contact(b, D[0] * ud + L[0] * ul, D[1] * ud + L[1] * ul, D[2] * ud + L[2] * ul, depth, 0, 0, 0, 6, 0.9);
          if (this.flash[i] < 0.6) this.flash[i] = 1;
          continue;
        }
        const q = Math.hypot(ed, el);
        if (q >= reach || q < 1e-9) continue;
        const ud = ed / q, ul = el / q;
        // pins ring (kind 9); posts are bouncy (kind 7)
        if (it.kind === 'pin') world.contact(b, D[0] * ud + L[0] * ul, D[1] * ud + L[1] * ul, D[2] * ud + L[2] * ul, reach - q, 0, 0, 0, 9, 1.1);
        else world.contact(b, D[0] * ud + L[0] * ul, D[1] * ud + L[1] * ul, D[2] * ud + L[2] * ul, reach - q, 0, 0, 0, 7, 1.3);
        if (this.flash[i] < 0.6) this.flash[i] = 1;
      }
    }
    // the back wall and the collector walls
    const segs = d < 1.2 ? this.topWalls : d > this.funnelStart - 0.6 ? this.walls : null;
    if (segs) {
      for (const [ad, al, bd, bl] of segs) {
        const ed = bd - ad, el = bl - al;
        const ll = ed * ed + el * el;
        let u = ((d - ad) * ed + (l - al) * el) / ll;
        u = Math.max(0, Math.min(1, u));
        const xd = d - (ad + ed * u), xl = l - (al + el * u);
        const q = Math.hypot(xd, xl);
        const reach = r + 0.08;
        if (q >= reach || q < 1e-9) continue;
        const ud = xd / q, ul = xl / q;
        world.contact(b, D[0] * ud + L[0] * ul, D[1] * ud + L[1] * ul, D[2] * ud + L[2] * ul, reach - q, 0, 0, 0, 1);
      }
    }
  }

  _event(type, hole) {
    this.events.push({ type, d: hole.d, l: hole.l, t: this.t });
    if (this.events.length > 16) this.events.shift();
  }

  // a chute-sized gap in its top wall; a chute-sized gap at the bottom
  ports() {
    return {
      in: { kind: 'mouth', w: 2 * this.topWalls[0][3] * -1, p: this._world(0, 0, 0), t: this.D.slice() },
      out: { kind: 'mouth', w: this.exitW, p: this._world(this.len, 0, 0), t: this.D.slice() },
    };
  }

  progress(b) {
    const [d, l, n] = this._local(b);
    if (d < -1.5 || d > this.len + 0.1 || Math.abs(l) > this.W / 2 + 0.5 || n < -3.4 || n > this.cover + 3) return -1;
    return Math.max(0, d);
  }
}

const _h = [0, 0, 0];
const _c = [0, 0, 0, 0, 0, 0];

// closest point on triangle pts (2D, [d,l]) to (x, y). out = [cd, cl,
// inside, outNd, outNl, depthToEdge]
function closestOnTri(x, y, pts, out) {
  let best = Infinity, bd = 0, bl = 0, en = [0, 0], edgeDepth = Infinity;
  let inside = true;
  for (let k = 0; k < 3; k++) {
    const a = pts[k], c = pts[(k + 1) % 3];
    const ed = c[0] - a[0], el = c[1] - a[1];
    const ll = ed * ed + el * el;
    let u = ((x - a[0]) * ed + (y - a[1]) * el) / ll;
    u = Math.max(0, Math.min(1, u));
    const qd = a[0] + ed * u, ql = a[1] + el * u;
    const dd = (x - qd) ** 2 + (y - ql) ** 2;
    if (dd < best) { best = dd; bd = qd; bl = ql; }
    // outward normal of this edge (pts are counter-clockwise in (d,l))
    const len = Math.sqrt(ll);
    const nd = el / len, nl = -ed / len;
    const side = (x - a[0]) * nd + (y - a[1]) * nl;
    if (side > 0) inside = false;
    else if (-side < edgeDepth) { edgeDepth = -side; en = [nd, nl]; }
  }
  out[0] = bd; out[1] = bl; out[2] = inside ? 1 : 0;
  out[3] = en[0]; out[4] = en[1]; out[5] = edgeDepth;
  return out;
}
