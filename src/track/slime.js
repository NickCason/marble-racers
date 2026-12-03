// The slime tank: a tall glass tank under the end of a chute, two-thirds
// full of slime. Marbles splash in and sink slowly (heavy ones a little
// faster, light ones never float); bubbles rise from the bowl at the bottom
// and shove whatever they meet aside and up, so a marble can be held back
// or pushed past another. The bubbles come up on the tank's own seeded
// clock and never look at where the marbles are: it's luck, not catch-up.
// At the bottom the bowl funnels into a hole and a pipe, as under a drop.

import { Revolution } from './pieces.js';

export class SlimeTank extends Revolution {
  // shape: { R, depth, rimH, hole, pipe, fill } (fill = slime surface above
  // the hole's lip); opts.seed seeds the bubbles
  constructor(cx, cy, cz, shape, opts = {}) {
    super(cx, cy, cz, { ...shape, kind: 'catcher' }, { crrMul: 3, glassRim: true, ...opts });
    this.slime = true;
    this.slow = true; // marbles take their time in here (not stuck)
    this.fill = shape.fill;
    this.yTop = cy + shape.fill;
    this.K = this.depth / (1 / this.hole - 1 / this.R);
    // progress: the sink from the rim top to the bowl, then the bowl, then the pipe
    this.vLen = this.top - this.depth;
    this.len = this.vLen + this.spiral + this.pipe;
    this.bubbles = [];
    this.pops = []; // recent pops {x,y,z,r,t} (picture and sound)
    this.splashes = []; // recent splashes {x,z,s,t}
    this.inside = new Set(); // ball ids under the surface
    // a glass sleeve round the top of the tank, open where the chute comes
    // in, so marbles that arrive together can't knock each other out
    this.sleeveH = shape.sleeveH ?? 3.4;
    this.openAng = shape.openAng ?? 0;
    this.openHalf = shape.openHalf ?? 0.6;
    this.aabb[4] = Math.max(this.aabb[4], cy + this.top + this.sleeveH + 0.5);
    this.rs = (opts.seed >>> 0) || 1;
    this.nextBubble = 0.1;
    this.t = 0;
  }

  _rand() {
    let x = this.rs;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    this.rs = x;
    return x / 4294967296;
  }

  // the bowl's surface height above cy at radius rho
  bowlY(rho) {
    return rho <= this.hole ? 0 : this.K * (1 / this.hole - 1 / Math.min(rho, this.R));
  }

  animate(t, dt) {
    this.t = t;
    // new bubbles from the bowl, on the tank's own clock
    this.nextBubble -= dt;
    while (this.nextBubble <= 0) {
      this.nextBubble += 0.12 + this._rand() * 0.3;
      if (this.bubbles.length >= 18) continue;
      const a = this._rand() * Math.PI * 2;
      const rho = this.hole + 0.15 + this._rand() * (this.R - 0.5 - this.hole - 0.15);
      const r = 0.18 + this._rand() ** 2 * 0.42;
      this.bubbles.push({ x: this.cx + Math.cos(a) * rho, y: this.cy + this.bowlY(rho) + r, z: this.cz + Math.sin(a) * rho, r, vy: 0.9 + r * 2.6, ph: this._rand() * 6.283, born: t });
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const q = this.bubbles[i];
      q.y += q.vy * dt;
      // a lazy wobble on the way up
      q.x += Math.sin(t * 2.3 + q.ph) * 0.4 * dt;
      q.z += Math.cos(t * 1.9 + q.ph * 1.3) * 0.4 * dt;
      const dx = q.x - this.cx, dz = q.z - this.cz;
      const rr = Math.hypot(dx, dz);
      const lim = this.R - 0.12 - q.r;
      if (rr > lim) {
        q.x = this.cx + (dx / rr) * lim;
        q.z = this.cz + (dz / rr) * lim;
      }
      if (q.y > this.yTop - q.r * 0.4) {
        this.pops.push({ x: q.x, y: this.yTop, z: q.z, r: q.r, t });
        if (this.pops.length > 16) this.pops.shift();
        this.bubbles.splice(i, 1);
      }
    }
  }

  collide(b, world) {
    super.collide(b, world);
    this._sleeve(b, world);
    // the slime: only for real marbles in the real world (cameras and shade
    // probes pass straight through it)
    if (!world.dt || b.vx === undefined) return;
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const under = this.yTop - (b.py - b.r);
    if (dx * dx + dz * dz > this.R * this.R || under <= 0 || b.py < this.cy - b.r) {
      this.inside.delete(b.id);
      return;
    }
    const f = Math.min(1, under / (2 * b.r)); // how much of it is under
    const dt = world.dt;
    if (!this.inside.has(b.id) && f > 0.25) {
      this.inside.add(b.id);
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      this.splashes.push({ x: b.px, z: b.pz, s: sp, r: b.r, t: this.t });
      if (this.splashes.length > 12) this.splashes.shift();
      if (world.impacts && world.impacts.length < 256) world.impacts.push({ a: b, b: null, piece: this, speed: Math.max(1, sp), kind: 12 });
    }
    // it holds up half a marble's weight and drags it to a slow sink:
    // heavy marbles sink a little faster, nothing floats
    const g = world.gravity;
    const lift = 0.5 * g;
    const vt = 1.45 + 0.32 * Math.log2(1 + b.m);
    const k = (g - lift) / vt;
    b.vy += lift * f * dt;
    const damp = Math.exp(-k * f * dt);
    b.vx *= damp; b.vy *= damp; b.vz *= damp;
    // and fast ones slam to a stop in it (drag that grows with speed), so
    // nothing ploughs across the tank or bounces off the ones floating there
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    if (sp > 1.5) {
      const q = 1 / (1 + 0.9 * (sp - 1.5) * f * dt);
      b.vx *= q; b.vy *= q; b.vz *= q;
    }
    b.goo = world.t;
    const wd = Math.exp(-5 * f * dt);
    b.wx *= wd; b.wy *= wd; b.wz *= wd;
    // bubbles shove what they meet: aside and up (light marbles more)
    for (const q of this.bubbles) {
      const ex = b.px - q.x, ey = b.py - q.y, ez = b.pz - q.z;
      const rr = q.r + b.r;
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-4;
      const o = 1 - d / rr;
      const s = (22 * q.r * o) / (0.75 + 0.25 * b.m);
      b.vx += (ex / d) * s * dt;
      b.vy += ((ey / d) * s + (14 * q.r * o) / (0.75 + 0.25 * b.m)) * dt;
      b.vz += (ez / d) * s * dt;
      // and squeeze round it
      q.x -= (ex / d) * o * 1.6 * dt;
      q.z -= (ez / d) * o * 1.6 * dt;
    }
  }

  _sleeve(b, world) {
    const y = b.py - this.cy;
    if (y < this.top - 0.3 || y > this.top + this.sleeveH + b.r) return;
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    if (rho < this.R - b.r - 0.02 || rho > this.R + 0.35 || rho < 1e-6) return;
    let da = Math.atan2(dz, dx) - this.openAng;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) < this.openHalf) return;
    const depth = rho + b.r - this.R;
    if (depth > 0) world.contact(b, -dx / rho, 0, -dz / rho, depth, 0, 0, 0, 1, 1, 1, 1);
  }

  progress(b) {
    const dx = b.px - this.cx, dz = b.pz - this.cz;
    const rho = Math.hypot(dx, dz);
    const y = b.py - this.cy;
    // (still in the tank anywhere up its glass sleeve, and a little above)
    if (rho > this.R + 0.3 || y > this.top + this.sleeveH + 2 || y < this.bottom - 0.6) return -1;
    // sinking: progress is how far down it has got
    if (y > this.depth) return Math.max(0, Math.min(this.vLen, this.top - y));
    if (y < 0 && rho < this.hole + 0.2) return this.vLen + this.spiral + Math.min(this.pipe, -y);
    const f = (this.R - rho) / (this.R - this.hole);
    return this.vLen + Math.max(0, Math.min(1, f)) * this.spiral;
  }

  // a point on the way through (cameras, the minimap): down the middle
  pointAt(local, out) {
    let y;
    if (local < this.vLen) y = this.cy + this.top - local;
    else if (local < this.vLen + this.spiral) y = this.cy + this.depth * (1 - (local - this.vLen) / this.spiral);
    else y = this.cy - (local - this.vLen - this.spiral);
    out.x = this.cx; out.y = y; out.z = this.cz;
    out.dx = 0; out.dy = -1; out.dz = 0;
    return out;
  }
}
