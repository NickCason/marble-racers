// Marble physics: rigid spheres rolling on analytic track pieces.
//
// Fixed step (default 1/240 s). Each step:
//   1. forces: gravity, air drag
//   2. contacts: every ball against nearby pieces (pieces report contact
//      normal, depth and the surface's own velocity), and ball against ball
//   3. velocity solve: sequential impulses with accumulated, clamped normal
//      and friction impulses (Coulomb), restitution from the pre-solve
//      approach speed, spin from the friction impulse
//   4. rolling resistance and spin friction (torques)
//   5. integrate position and orientation; push out of any remaining overlap
//
// Everything a ball "is" (radius, mass, how hollow, bounce, grip, rolling
// drag, bumpiness) lives on the Ball, so marble types are just numbers.

import { TAG_PHYSICS } from '../materials/matrix.js';

export const GRAVITY = 14;

export class Ball {
  constructor(id, props = {}) {
    this.id = id;
    this.r = props.r ?? 0.5;
    this.density = props.density ?? 1;
    // mass ~ density * volume (relative to a standard glass marble = 1)
    this.m = this.density * (this.r / 0.5) ** 3;
    this.k = props.k ?? 0.4; // inertia factor: I = k m r^2 (solid 0.4, shell 0.667)
    this.invM = 1 / this.m;
    this.invI = 1 / (this.k * this.m * this.r * this.r);
    this.e = props.e ?? 0.5; // bounce off the track
    this.eBall = props.eBall ?? 0.85; // bounce off other marbles
    this.mu = props.mu ?? 0.3; // grip
    this.crr = props.crr ?? 0.008; // rolling resistance
    this.air = props.air ?? 1; // drag multiplier
    this.bumpy = props.bumpy ?? 0; // rattle when rolling (voxel marbles)
    this.drive = props.drive ?? 0; // pushes itself on when slow (the hamster ball)
    // state
    this.px = 0; this.py = 0; this.pz = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.wx = 0; this.wy = 0; this.wz = 0;
    this.qx = 0; this.qy = 0; this.qz = 0; this.qw = 1;
    // bookkeeping
    this.active = true; // simulated at all
    this.frozen = false; // held still (start grid, finished)
    this.ghost = false; // ignores other balls (rescue flight)
    this.piece = -1; // piece it was last inside (race progress)
    this.seg = -1; // segment hint within that piece
    this.inContact = false;
    this.contactN = 0; // summed normal impulse this step (for audio, resistance)
    this.lastHit = 0; // biggest impact speed this step (audio)
    this.lastHitKind = 0; // 0 none, 1 track, 2 ball
    this.airTime = 0; // seconds since last contact
    this.bumpPhase = 0;
    this.rng = (id * 2654435761) >>> 0 || 1;
    this.sx = 0; this.sy = 0; this.sz = 0; // position before the last step
    this.oqx = 0; this.oqy = 0; this.oqz = 0; this.oqw = 1; // orientation before the last step
    this.trackN = 0; // normal impulse from the track this step
    this.gnx = 0; this.gny = 1; this.gnz = 0; // the track under it (most upward contact normal, this step)
    this.goo = -1; // world time of the last step it spent in slime (knocks there are dead)
  }

  setPos(x, y, z) {
    this.px = x; this.py = y; this.pz = z;
    this.sx = x; this.sy = y; this.sz = z;
  }

  speed() {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  _rand() {
    // xorshift32, per-ball, so bumpiness is deterministic
    let x = this.rng;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    this.rng = x;
    return x / 4294967296;
  }
}

// One contact between a ball and the world (or another ball).
class Contact {
  constructor() {
    this.a = null; // ball
    this.b = null; // other ball or null (static/kinematic surface)
    this.piece = null; // the piece that made it (sound)
    this.nx = 0; this.ny = 0; this.nz = 0; // from b/surface toward a
    this.depth = 0;
    this.vsx = 0; this.vsy = 0; this.vsz = 0; // surface velocity at contact
    this.e = 0; // restitution
    this.mu = 0; // friction
    this.jn = 0; // accumulated normal impulse
    this.jtx = 0; this.jty = 0; this.jtz = 0; // accumulated friction impulse
    this.target = 0; // target normal velocity (bounce)
    this.massN = 0;
    this.kind = 0; // piece-provided tag (audio/material)
    this.boost = 0; // conveyor: extra tangential surface speed
    this.crrMul = 1; // surface rolling-resistance multiplier
  }
}

export class World {
  constructor() {
    this.dt = 1 / 240;
    this.iterations = 4;
    this.gravity = GRAVITY;
    this.balls = [];
    this.pieces = [];
    this.t = 0;
    this.contacts = [];
    for (let i = 0; i < 256; i++) this.contacts.push(new Contact());
    this.nContacts = 0;
    // broad phase for pieces: uniform grid of piece lists
    this.cell = 4;
    this.grid = new Map();
    this.maxR = 0.7;
    // scratch
    this._cand = [];
    this._seen = new Int32Array(0);
    this._stamp = 1;
    this.onImpact = null; // (ball, speed, kind, other) for audio
    // every hit this step, for sound: {a, b (ball or null), piece, speed,
    // kind}; the race reads (and clears) it each frame
    this.impacts = [];
    this._piece = null;
    this.hashCell = 1.6;
    this._bhash = new Map();
  }

  addBall(b) {
    this.balls.push(b);
    if (b.r > this.maxR) this.maxR = b.r;
    return b;
  }

  removeBall(b) {
    const i = this.balls.indexOf(b);
    if (i >= 0) this.balls.splice(i, 1);
  }

  addPiece(p) {
    p.index = this.pieces.length;
    this.pieces.push(p);
    return p;
  }

  // (Re)build the piece grid. Call after adding pieces.
  buildGrid() {
    this.grid.clear();
    const c = this.cell;
    const pad = this.maxR + 0.3;
    for (const p of this.pieces) {
      const a = p.aabb;
      const x0 = Math.floor((a[0] - pad) / c), x1 = Math.floor((a[3] + pad) / c);
      const y0 = Math.floor((a[1] - pad) / c), y1 = Math.floor((a[4] + pad) / c);
      const z0 = Math.floor((a[2] - pad) / c), z1 = Math.floor((a[5] + pad) / c);
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (let z = z0; z <= z1; z++) {
            const k = key(x, y, z);
            let l = this.grid.get(k);
            if (!l) this.grid.set(k, (l = []));
            l.push(p);
          }
    }
    this._seen = new Int32Array(this.pieces.length);
  }

  piecesNear(x, y, z) {
    const c = this.cell;
    return this.grid.get(key(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c))) || EMPTY;
  }

  // Add a contact (called by pieces). eMul/muMul scale the ball's own bounce
  // and grip (1 = an ordinary track surface).
  contact(a, nx, ny, nz, depth, vsx, vsy, vsz, kind = 1, eMul = 1, muMul = 1, crrMul = 1) {
    // the surface's own grip, bounce and drag (materials/matrix.js)
    const sp = TAG_PHYSICS[kind];
    if (sp) {
      eMul *= sp.e;
      muMul *= sp.mu;
      crrMul *= sp.crr;
    }
    if (this.nContacts >= this.contacts.length) {
      for (let i = 0; i < 128; i++) this.contacts.push(new Contact());
    }
    // merge with an existing contact of the same ball with a near-identical
    // normal (adjacent profile primitives sharing an edge)
    for (let i = this.nContacts - 1; i >= 0; i--) {
      const c = this.contacts[i];
      if (c.a !== a) break;
      if (c.b === null && c.nx * nx + c.ny * ny + c.nz * nz > 0.985) {
        if (depth > c.depth) {
          c.nx = nx; c.ny = ny; c.nz = nz; c.depth = depth;
        }
        return;
      }
    }
    const c = this.contacts[this.nContacts++];
    c.a = a; c.b = null;
    c.nx = nx; c.ny = ny; c.nz = nz;
    c.depth = depth;
    c.vsx = vsx; c.vsy = vsy; c.vsz = vsz;
    c.e = Math.min(0.98, a.e * eMul);
    c.mu = a.mu * muMul;
    c.crrMul = crrMul;
    c.kind = kind;
    c.piece = this._piece;
    c.jn = 0; c.jtx = 0; c.jty = 0; c.jtz = 0;
    c.boost = 0;
  }

  step() {
    const dt = this.dt;
    const g = this.gravity;
    const balls = this.balls;
    for (const p of this.pieces) if (p.animate) p.animate(this.t, dt);

    // 1. forces
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      b.sx = b.px; b.sy = b.py; b.sz = b.pz;
      b.oqx = b.qx; b.oqy = b.qy; b.oqz = b.qz; b.oqw = b.qw;
      b.contactN = 0;
      b.trackN = 0;
      b.lastHit = 0;
      b.lastHitKind = 0;
      if (!b.active || b.frozen) continue;
      b.gny = -2;
      b.vy -= g * dt;
      // quadratic air drag ~ area/mass: (r^2 / m) relative to standard
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      if (sp > 0) {
        const k = 0.0011 * b.air * (b.r * b.r * 4) / b.m;
        const f = Math.max(0, 1 - k * sp * dt);
        b.vx *= f; b.vy *= f; b.vz *= f;
      }
    }

    // 2. contacts
    this.nContacts = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.frozen) continue;
      // candidate pieces: grid cell of the ball (cells are padded by maxR)
      const list = this.piecesNear(b.px, b.py, b.pz);
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        const a = p.aabb;
        const r = b.r + 0.3;
        if (b.px < a[0] - r || b.px > a[3] + r || b.py < a[1] - r || b.py > a[4] + r || b.pz < a[2] - r || b.pz > a[5] + r) continue;
        this._piece = p;
        p.collide(b, this);
      }
    }
    this._piece = null;
    this._ballPairs();

    // prepare: effective masses, bounce targets
    const nc = this.nContacts;
    for (let i = 0; i < nc; i++) {
      const c = this.contacts[i];
      const a = c.a;
      const b = c.b;
      let rvx = a.vx - c.vsx, rvy = a.vy - c.vsy, rvz = a.vz - c.vsz;
      let inv = a.invM;
      if (b) {
        rvx = a.vx - b.vx; rvy = a.vy - b.vy; rvz = a.vz - b.vz;
        inv += b.invM;
      }
      c.massN = 1 / inv;
      if (!b && c.ny > a.gny) { a.gnx = c.nx; a.gny = c.ny; a.gnz = c.nz; }
      const vn = rvx * c.nx + rvy * c.ny + rvz * c.nz;
      const bounceMin = 0.9; // below this approach speed: no bounce (resting)
      c.target = vn < -bounceMin ? -c.e * vn : 0;
      if (vn < 0) {
        const hit = -vn;
        if (hit > a.lastHit) { a.lastHit = hit; a.lastHitKind = b ? 2 : 1; }
        if (b && hit > b.lastHit) { b.lastHit = hit; b.lastHitKind = 2; }
        // a real knock, not resting contact: remember it for the sound
        if (hit > 0.45 && this.impacts.length < 256) this.impacts.push({ a, b, piece: b ? null : c.piece, speed: hit, kind: c.kind });
      }
    }

    // 3. velocity solve
    for (let it = 0; it < this.iterations; it++) {
      for (let i = 0; i < nc; i++) this._solve(this.contacts[i]);
    }

    // 4. rolling resistance / spin friction / bumpiness, per ball
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.frozen) continue;
      if (b.trackN > 0) {
        b.inContact = true;
        b.airTime = 0;
      } else {
        b.inContact = false;
        b.airTime += dt;
      }
    }
    for (let i = 0; i < nc; i++) {
      const c = this.contacts[i];
      if (c.b) continue;
      const a = c.a;
      if (c.jn <= 0) continue;
      // rolling resistance: torque opposing the rolling spin (spin component
      // perpendicular to the normal), magnitude crr * r * N
      const wn = a.wx * c.nx + a.wy * c.ny + a.wz * c.nz;
      let rx = a.wx - wn * c.nx, ry = a.wy - wn * c.ny, rz = a.wz - wn * c.nz;
      const rl = Math.hypot(rx, ry, rz);
      if (rl > 1e-6) {
        const dW = Math.min(rl, a.crr * c.crrMul * a.r * c.jn * a.invI);
        rx /= rl; ry /= rl; rz /= rl;
        a.wx -= rx * dW; a.wy -= ry * dW; a.wz -= rz * dW;
      }
      // spin about the normal decays (pivot friction)
      const dWn = Math.min(Math.abs(wn), 0.03 * a.mu * a.r * c.jn * a.invI);
      const sw = wn > 0 ? -dWn : dWn;
      a.wx += sw * c.nx; a.wy += sw * c.ny; a.wz += sw * c.nz;
      // voxel rattle: little kicks along the normal while rolling fast
      if (a.bumpy > 0) {
        const sp = Math.hypot(a.vx, a.vy, a.vz);
        a.bumpPhase += sp * this.dt / (a.r * 0.63);
        if (a.bumpPhase > 1) {
          a.bumpPhase -= 1;
          const kick = a.bumpy * Math.min(sp, 14) * 0.002 * (0.5 + a._rand());
          a.vx += c.nx * kick; a.vy += c.ny * kick; a.vz += c.nz * kick;
        }
      }
    }

    // 5. integrate + position correction
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.frozen) continue;
      // a marble that runs (the hamster in its ball): on the track and
      // slow, it pushes on the way it's going - less the faster it goes
      if (b.drive > 0 && b.inContact && !b.ghost) {
        const vh = Math.hypot(b.vx, b.vz);
        if (vh > 0.15 && vh < 2.2) {
          const a = (b.drive * this.dt * (1 - vh / 2.2)) / vh;
          b.vx += b.vx * a;
          b.vz += b.vz * a;
        }
      }
      // clamp silly speeds (should never trigger)
      const sp2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (sp2 > 60 * 60) {
        const f = 60 / Math.sqrt(sp2);
        b.vx *= f; b.vy *= f; b.vz *= f;
      }
      b.px += b.vx * dt;
      b.py += b.vy * dt;
      b.pz += b.vz * dt;
      // orientation: q += 0.5 * (w,0) * q * dt
      const wx = b.wx, wy = b.wy, wz = b.wz;
      const qx = b.qx, qy = b.qy, qz = b.qz, qw = b.qw;
      const h = 0.5 * dt;
      let nx = qx + h * (wx * qw + wy * qz - wz * qy);
      let ny = qy + h * (wy * qw + wz * qx - wx * qz);
      let nz = qz + h * (wz * qw + wx * qy - wy * qx);
      let nw = qw + h * (-wx * qx - wy * qy - wz * qz);
      const l = Math.hypot(nx, ny, nz, nw) || 1;
      b.qx = nx / l; b.qy = ny / l; b.qz = nz / l; b.qw = nw / l;
    }
    for (let i = 0; i < nc; i++) {
      const c = this.contacts[i];
      const slop = 0.002;
      const d = c.depth - slop;
      if (d <= 0) continue;
      const a = c.a;
      const b = c.b;
      const corr = Math.min(d * 0.8, 0.05);
      if (b) {
        if (b.frozen || !b.active) {
          a.px += c.nx * corr; a.py += c.ny * corr; a.pz += c.nz * corr;
          continue;
        }
        const wa = a.invM / (a.invM + b.invM);
        a.px += c.nx * corr * wa; a.py += c.ny * corr * wa; a.pz += c.nz * corr * wa;
        b.px -= c.nx * corr * (1 - wa); b.py -= c.ny * corr * (1 - wa); b.pz -= c.nz * corr * (1 - wa);
      } else {
        a.px += c.nx * corr; a.py += c.ny * corr; a.pz += c.nz * corr;
      }
    }
    this.t += dt;
  }

  _solve(c) {
    const a = c.a;
    const b = c.b;
    const nx = c.nx, ny = c.ny, nz = c.nz;
    // contact point offsets: from a's centre toward the contact, -r n
    const ra = a.r;
    // relative velocity at the contact point
    // v_a_c = v_a + w_a x (-ra n)
    let vax = a.vx + (a.wy * -nz * ra - a.wz * -ny * ra);
    let vay = a.vy + (a.wz * -nx * ra - a.wx * -nz * ra);
    let vaz = a.vz + (a.wx * -ny * ra - a.wy * -nx * ra);
    let vbx, vby, vbz;
    const frozenB = b && (b.frozen || !b.active);
    if (b) {
      const rb = b.r;
      // v_b_c = v_b + w_b x (+rb n)
      vbx = b.vx + (b.wy * nz * rb - b.wz * ny * rb);
      vby = b.vy + (b.wz * nx * rb - b.wx * nz * rb);
      vbz = b.vz + (b.wx * ny * rb - b.wy * nx * rb);
    } else {
      vbx = c.vsx; vby = c.vsy; vbz = c.vsz;
    }
    const rvx = vax - vbx, rvy = vay - vby, rvz = vaz - vbz;
    // normal (spin doesn't change the normal component for spheres)
    const vn = rvx * nx + rvy * ny + rvz * nz;
    let mN = c.massN;
    if (frozenB) mN = a.m;
    let dj = (c.target - vn) * mN;
    const jn0 = c.jn;
    c.jn = Math.max(0, jn0 + dj);
    dj = c.jn - jn0;
    if (dj !== 0) {
      a.vx += nx * dj * a.invM; a.vy += ny * dj * a.invM; a.vz += nz * dj * a.invM;
      a.contactN += dj;
      if (!b) a.trackN += dj;
      if (b && !frozenB) {
        b.vx -= nx * dj * b.invM; b.vy -= ny * dj * b.invM; b.vz -= nz * dj * b.invM;
        b.contactN += dj;
      }
    }
    // friction: tangential relative velocity at the contact (recomputed)
    vax = a.vx + (a.wy * -nz * ra - a.wz * -ny * ra);
    vay = a.vy + (a.wz * -nx * ra - a.wx * -nz * ra);
    vaz = a.vz + (a.wx * -ny * ra - a.wy * -nx * ra);
    if (b) {
      const rb = b.r;
      vbx = b.vx + (b.wy * nz * rb - b.wz * ny * rb);
      vby = b.vy + (b.wz * nx * rb - b.wx * nz * rb);
      vbz = b.vz + (b.wx * ny * rb - b.wy * nx * rb);
    }
    let tvx = vax - vbx, tvy = vay - vby, tvz = vaz - vbz;
    const tn = tvx * nx + tvy * ny + tvz * nz;
    tvx -= tn * nx; tvy -= tn * ny; tvz -= tn * nz;
    // effective mass for a tangential impulse at the rim: invM + r^2 invI
    let kt = a.invM + ra * ra * a.invI;
    if (b && !frozenB) kt += b.invM + b.r * b.r * b.invI;
    let jtx = -tvx / kt, jty = -tvy / kt, jtz = -tvz / kt;
    // accumulate and clamp to the friction cone
    let ax = c.jtx + jtx, ay = c.jty + jty, az = c.jtz + jtz;
    const lim = c.mu * c.jn;
    const al = Math.hypot(ax, ay, az);
    if (al > lim) {
      const f = lim / al;
      ax *= f; ay *= f; az *= f;
    }
    jtx = ax - c.jtx; jty = ay - c.jty; jtz = az - c.jtz;
    c.jtx = ax; c.jty = ay; c.jtz = az;
    if (jtx !== 0 || jty !== 0 || jtz !== 0) {
      a.vx += jtx * a.invM; a.vy += jty * a.invM; a.vz += jtz * a.invM;
      // torque = (-ra n) x J
      const tx = -ra * (ny * jtz - nz * jty);
      const ty = -ra * (nz * jtx - nx * jtz);
      const tz = -ra * (nx * jty - ny * jtx);
      a.wx += tx * a.invI; a.wy += ty * a.invI; a.wz += tz * a.invI;
      if (b && !frozenB) {
        b.vx -= jtx * b.invM; b.vy -= jty * b.invM; b.vz -= jtz * b.invM;
        // torque on b = (rb n) x (-J)
        const rb = b.r;
        const ux = -rb * (ny * jtz - nz * jty);
        const uy = -rb * (nz * jtx - nx * jtz);
        const uz = -rb * (nx * jty - ny * jtx);
        b.wx += ux * b.invI; b.wy += uy * b.invI; b.wz += uz * b.invI;
      }
    }
  }

  _ballPairs() {
    const balls = this.balls;
    const h = this._bhash;
    h.clear();
    const cs = this.hashCell;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.ghost) continue;
      const k = key(Math.floor(b.px / cs), Math.floor(b.py / cs), Math.floor(b.pz / cs));
      let l = h.get(k);
      if (!l) h.set(k, (l = []));
      l.push(b);
    }
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!a.active || a.ghost) continue;
      const cx = Math.floor(a.px / cs), cy = Math.floor(a.py / cs), cz = Math.floor(a.pz / cs);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const l = h.get(key(cx + dx, cy + dy, cz + dz));
            if (!l) continue;
            for (let j = 0; j < l.length; j++) {
              const b = l[j];
              if (b.id <= a.id) continue;
              if (a.frozen && b.frozen) continue;
              const ex = a.px - b.px, ey = a.py - b.py, ez = a.pz - b.pz;
              const rr = a.r + b.r;
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 >= rr * rr || d2 < 1e-12) continue;
              const d = Math.sqrt(d2);
              // a frozen ball acts like a wall for the other
              let A = a, B = b, nx = ex / d, ny = ey / d, nz = ez / d;
              if (a.frozen) { A = b; B = a; nx = -nx; ny = -ny; nz = -nz; }
              if (this.nContacts >= this.contacts.length) {
                for (let q = 0; q < 128; q++) this.contacts.push(new Contact());
              }
              const c = this.contacts[this.nContacts++];
              c.a = A; c.b = B;
              c.piece = null;
              c.nx = nx; c.ny = ny; c.nz = nz;
              c.depth = rr - d;
              c.vsx = 0; c.vsy = 0; c.vsz = 0;
              // in slime, marbles meet with a soft thud, not a clack
              c.e = A.goo === this.t || B.goo === this.t ? 0.08 : Math.sqrt(A.eBall * B.eBall);
              c.mu = 0.5 * Math.sqrt(A.mu * B.mu);
              c.kind = 2;
              c.crrMul = 1;
              c.jn = 0; c.jtx = 0; c.jty = 0; c.jtz = 0;
              c.boost = 0;
            }
          }
    }
  }
}

const EMPTY = [];
function key(x, y, z) {
  // pack three signed ints into one number key (range +-2^16)
  return ((x + 32768) * 65536 + (y + 32768)) * 65536 + (z + 32768);
}
