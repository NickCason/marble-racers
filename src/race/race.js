// A race on a built track: the grid, the gate, progress along the route,
// places, the finish (timed between physics steps), marbles that leave the
// track (a drone carries them back), stuck marbles, and broadcast events.
// Pure logic - no rendering - so the validator runs it headless.
//
// Laps: a marble's `s` is where it is on the route this lap; `progress`
// (what places come from) is lap * lapLength + s. Crossing the line before
// the last lap sends it into the cup, down the drain and up the lap lift
// (track.lift) into the start tray, in the order it finished the lap.

import { Ball } from '../physics/world.js';
import { ballProps } from '../marbles/physics.js';

export class Racer {
  constructor(id, def, ball) {
    this.id = id;
    this.def = def;
    this.name = def.name || 'Marble ' + id;
    this.ball = ball;
    this.slot = -1;
    this.piece = 0;
    this.s = 0; // where on the route, this lap
    this.lap = 0; // laps completed
    this.lapTimes = [];
    this.lapping = null; // in the cup after a lap: {t0, crossT}
    this.ride = null; // on the lap lift: {d, v}
    this.progress = 0;
    this.best = 0;
    this.prevProgress = 0;
    this.bestAt = 0; // race time when best last grew
    this.lostFor = 0; // seconds without a piece claiming it
    this.finished = false;
    this.finishTime = 0;
    this.place = 0;
    this.prevPlace = 0;
    this.rescues = 0;
    this.nudges = 0;
    this.rescue = null; // {t, dur, from:[..], to:{..}}
    this.topSpeed = 0;
    this.speed = 0;
    this.air = 0;
    this.bestAir = 0;
    this.hits = 0;
    this.feature = null;
    this.gap = 0; // seconds behind the leader (estimate)
    this.avgSpeed = 0; // smoothed speed (stuck detection)
    this.lastRescueAt = -100; // progress where it was last rescued
    this.trail = null; // render
  }
}

// move a held ball to (x, y, z), turning it as if it rolled there
function rollTo(b, x, y, z) {
  const dx = x - b.px, dz = z - b.pz;
  const d = Math.hypot(dx, dz);
  if (d > 1e-5) {
    // about the axis across its way, by the distance over its radius
    const ax = dz / d, az = -dx / d, ang = d / b.r;
    const s = Math.sin(ang / 2), c = Math.cos(ang / 2);
    const rx = ax * s, rz = az * s;
    const qx = b.qx, qy = b.qy, qz = b.qz, qw = b.qw;
    b.oqx = qx; b.oqy = qy; b.oqz = qz; b.oqw = qw;
    b.qx = c * qx + rx * qw + 0 * qz - rz * qy;
    b.qy = c * qy - rx * qz + 0 * qw + rz * qx;
    b.qz = c * qz + rx * qy - 0 * qx + rz * qw;
    b.qw = c * qw - rx * qx - 0 * qy - rz * qz;
    const l = Math.hypot(b.qx, b.qy, b.qz, b.qw) || 1;
    b.qx /= l; b.qy /= l; b.qz /= l; b.qw /= l;
  }
  b.px = b.sx = x; b.py = b.sy = y; b.pz = b.sz = z;
}

// share of a rescue spent with the drone coming down to the marble
export const RESCUE_GRAB = 0.18;

export class Race {
  constructor(world, track, defs, opts = {}) {
    this.world = world;
    this.track = track;
    this.racers = [];
    this.state = 'grid'; // grid -> countdown -> running -> done
    this.t = 0; // race clock (from GO)
    this.clock = 0; // wall time since creation
    this.events = [];
    this.order = [];
    this.leader = null;
    this.finishers = 0;
    this.maxTime = (opts.maxTime ?? 300) * Math.max(1, opts.laps || 1);
    this.afterWinner = opts.afterWinner ?? 45;
    this.winnerTime = 0;
    this.onEvent = opts.onEvent || null;
    this.laps = Math.max(1, opts.laps || 1);
    this.lapLen = track.finishS;
    this.liftNext = 0; // when the lift's next free section reaches the drain
    if (this.laps > 1 && !track.lift) this.laps = 1;
    this.countdown = 0;
    this._lastFeatureLabel = null;
    this.rand = opts.rand || Math.random;
    // place marbles on the grid (shuffled order = the draw)
    const slots = track.slots;
    const order = opts.gridOrder || defs.map((_, i) => i);
    defs.forEach((def, i) => {
      const ball = world.addBall(new Ball(i + 1, ballProps(def)));
      const r = new Racer(i + 1, def, ball);
      const slot = slots[order.indexOf(i) % slots.length];
      r.slot = order.indexOf(i);
      const gate = track.gate;
      if (gate && gate.seat) {
        // the start plate: a pocket made to fit this marble
        gate.seat(r.slot % slots.length, ball.r, def.type === 'bricks');
        const q = gate.seatPos(r.slot % slots.length, ball.r);
        ball.setPos(q[0], q[1], q[2]);
      } else {
        // centre one radius above the tray floor
        ball.setPos(slot.x + slot.bx * (ball.r + 0.02), slot.y + slot.by * (ball.r + 0.02), slot.z + slot.bz * (ball.r + 0.02));
      }
      this.racers.push(r);
    });
    this.order = this.racers.slice();
    this._rank();
  }

  emit(type, data = {}) {
    const e = { type, t: this.t, ...data };
    this.events.push(e);
    if (this.events.length > 200) this.events.shift();
    if (this.onEvent) this.onEvent(e);
  }

  startCountdown(sec = 3) {
    this.state = 'countdown';
    this.countdown = sec;
    this.emit('countdown', { n: sec });
  }

  go() {
    this.state = 'running';
    this.t = 0;
    if (this.track.gate) this.track.gate.opening = true;
    this.emit('go');
  }

  // Call after every physics step: precise finish times.
  afterStep(dt) {
    if (this.state !== 'running') return;
    this.t += dt;
    const fs = this.track.finishS;
    const fp = this.track.finishPiece;
    for (const r of this.racers) {
      if (r.finished || r.rescue || r.lapping || r.ride) continue;
      if (r.s < fs - 10) continue;
      const local = fp.progress(r.ball);
      if (local < 0) continue;
      const s = fp.s0 + local;
      if (s >= fs) {
        const p0 = r.prevStepS ?? r.s;
        const f = s > p0 ? (fs - p0) / (s - p0) : 1;
        const t = this.t - dt * (1 - Math.max(0, Math.min(1, f)));
        if (r.lap + 1 >= this.laps) this._finish(r, t);
        else this._lapDone(r, t);
      }
      r.prevStepS = s;
    }
  }

  // over the line with laps to go: into the cup, then the lift
  _lapDone(r, time) {
    r.lapTimes.push(time);
    r.lap++;
    r.lapping = { t0: this.t, crossT: time };
    r.s = 0;
    r.best = 0;
    r.prevStepS = null;
    r.progress = r.lap * this.lapLen + 0.05 - time * 1e-5;
    this._rank();
    this.emit('lap', { racer: r, lap: r.lap, of: this.laps, time, place: r.place });
  }

  _finish(r, time) {
    r.finished = true;
    r.finishTime = time;
    this.finishers++;
    if (this.finishers === 1) this.winnerTime = time;
    r.progress = Math.max(r.progress, r.lap * this.lapLen + this.track.finishS);
    this._rank();
    this.emit('finish', { racer: r, place: this.finishers, time });
    if (this.finishers === this.racers.length) this._end();
  }

  _end() {
    if (this.state === 'done') return;
    this.state = 'done';
    // anyone left: rank by progress
    this._rank();
    this.emit('done');
  }

  // Call once per rendered frame (or every few steps headless).
  update(dt) {
    this.clock += dt;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after > 0) this.emit('countdown', { n: after });
      if (this.countdown <= 0) this.go();
      return;
    }
    if (this.state !== 'running') {
      if (this.state === 'done') {
        for (const r of this.racers) if (r.finished && !r.rescue) this._cupWatch(r, dt);
        this._rescues(dt);
      }
      return;
    }
    const tr = this.track;
    const route = tr.route;
    for (const r of this.racers) r.held = false;
    for (const H of tr.holds) this._hold(H);
    this._lift(dt);
    for (const r of this.racers) {
      const b = r.ball;
      r.speed = b.speed();
      if (r.rescue) continue;
      if (r.lapping || r.ride) {
        r.held = true;
        r.bestAt = this.t;
        continue;
      }
      r.avgSpeed += (r.speed - r.avgSpeed) * Math.min(1, dt * 0.8);
      if (!r.finished) {
        if (r.speed > r.topSpeed) r.topSpeed = r.speed;
        if (b.inContact) {
          if (r.air > 0.55 && r.air > r.bestAir) {
            r.bestAir = r.air;
            if (r.air > 0.8) this.emit('air', { racer: r, time: r.air });
          }
          r.air = 0;
        } else r.air += dt;
        if (b.lastHitKind === 2 && b.lastHit > 2.5) r.hits++;
      }
      // progress: latest route piece (near the current one) that claims it
      let found = -1;
      let s = 0;
      const lo = Math.max(0, r.piece - 1);
      const hi = Math.min(route.length - 1, r.piece + 3);
      for (let k = hi; k >= lo; k--) {
        const p = route[k];
        const ls = p.progress(b);
        if (ls >= 0) {
          found = k;
          s = p.s0 + ls;
          break;
        }
      }
      if (found >= 0) {
        r.piece = found;
        r.prevProgress = r.progress;
        if (!r.finished) {
          r.s = s;
          r.progress = r.lap * this.lapLen + s;
        }
        r.lostFor = 0;
        if (r.s > r.best + 0.8) {
          r.best = r.s;
          r.bestAt = this.t;
        }
        const f = route[found].feature;
        r.feature = f;
      } else {
        r.lostFor += dt;
      }
      if (r.finished) {
        this._cupWatch(r, dt);
        continue;
      }
      // fell off: no piece for a while, or far below the track
      if (r.lostFor > 0.7 || b.py < tr.minY - 4) {
        this._startRescue(r, 'off');
        continue;
      }
      // stuck: barely moving and no new best for a while (orbiting in a
      // funnel or bouncing on plinko pegs is moving, not stuck); or no new
      // best for very long whatever it's doing (rocking in a dip)
      // waiting at a red light is not being stuck
      if (r.held) {
        r.bestAt = this.t;
        continue;
      }
      const since = this.t - r.bestAt;
      // sinking through slime is slow on purpose (bubbles can hold a marble
      // up a while): only rescue if it's been very long
      if (route[r.piece] && route[r.piece].slow && since < 20) continue;
      if (since > 4 && r.avgSpeed < 1.0 && r.nudges < 2 + r.rescues * 2) {
        r.nudges++;
        r.bestAt = this.t - 2; // next nudge in 2 s if still stuck
        const pt = tr.pointAt(r.s);
        b.vx += pt.dx * 3.5; b.vy += pt.dy * 3.5 + 1.5; b.vz += pt.dz * 3.5;
        this.emit('nudge', { racer: r });
      } else if ((since > 8 && r.avgSpeed < 1.0) || since > 18) {
        this._startRescue(r, 'stuck');
      }
    }
    this._rescues(dt);
    this._rank();
    if (this.t > this.maxTime || (this.finishers > 0 && this.t - this.winnerTime > this.afterWinner)) this._end();
  }

  // The red light runs on its own clock - red, amber, green, round and round
  // from the moment the race starts - and never looks at where the marbles
  // are: whoever arrives on red waits, whoever arrives on green goes
  // straight through. (It used to hold the leaders until the field caught
  // up, which is rubber banding.) On green the pen's doors drop one at a
  // time in a random order; on red each goes back up once nobody's on it.
  _hold(H) {
    const T = H.red + H.amberT + H.green;
    const ph = (((this.t + H.offset) % T) + T) % T;
    const light = ph < H.red ? 'red' : ph < H.red + H.amberT ? 'amber' : 'green';
    const gates = H.gates;
    if (light !== H.light) {
      H.light = light;
      if (light === 'green') {
        const order = gates.slice();
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(this.rand() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
        H.release = order.map((gate, i) => ({ gate, at: this.t + i * 0.45 }));
        if (H.waiting > 0) this.emit('hold', { phase: 'green', hold: H, waiting: H.waiting });
        H.caught = false;
      } else {
        H.release = null;
        for (const g of gates) g.light = light;
        if (light === 'amber' && H.waiting > 0) this.emit('hold', { phase: 'amber', hold: H });
      }
    }
    if (H.release) {
      for (const d of H.release) {
        if (!d.gate.opening && this.t >= d.at) {
          d.gate.opening = true;
          d.gate.closing = false;
          d.gate.light = 'green';
          this.emit('door', { gate: d.gate, up: false });
        }
      }
    } else {
      // back up, each door as soon as no marble is over it
      for (const g of gates) {
        if (g.open > 0 && !g.closing && this._doorClear(g)) {
          g.opening = false;
          g.closing = true;
          this.emit('door', { gate: g, up: true });
        }
      }
    }
    // who's waiting
    let waiting = 0;
    for (const r of this.racers) {
      if (r.finished || r.lapping || r.ride) continue;
      if (light !== 'green' && r.s >= H.s0 && r.s <= H.sGate + 1) {
        r.held = true;
        waiting++;
      }
    }
    H.waiting = waiting;
    // the first marble caught at this red
    if (waiting > 0 && !H.caught && light !== 'green') {
      H.caught = true;
      this.emit('hold', { phase: 'red', hold: H });
    }
  }

  // is the space a door rises into free of marbles?
  _doorClear(g) {
    const f = g.f;
    for (const r of this.racers) {
      const b = r.ball;
      if (b.frozen) continue;
      const dx = b.px - f.px, dy = b.py - f.py, dz = b.pz - f.pz;
      const along = dx * f.tx + dy * f.ty + dz * f.tz;
      const lat = dx * f.nx + dy * f.ny + dz * f.nz;
      const up = dx * f.bx + dy * f.by + dz * f.bz;
      // over it now, or rolling onto it before it's up (it would launch them)
      const vAlong = b.vx * f.tx + b.vy * f.ty + b.vz * f.tz;
      const reach = b.r + 0.3 + Math.max(0, vAlong) * 0.6;
      if (along < b.r + 0.3 && along > -reach && Math.abs(lat) < g.width / 2 + b.r && up < g.height + b.r) return false;
    }
    return true;
  }

  // The cup and the lap lift. A marble that's finished a lap rolls about
  // the cup, drawn toward the drain in the middle; when its turn comes (the
  // order the lap ended in) and it's over the drain, it drops straight down
  // into it - falling faster as it goes - and the lift carries it on at the
  // speed it was falling, easing up to its own speed. It's set down in the
  // start tray to begin its next lap, slowing as it gets there.
  _lift(dt) {
    const L = this.track.lift;
    if (!L || this.laps < 2) return;
    const dr = L.drain;
    const B = this.track.bowl;
    const waiting = this.racers.filter((r) => r.lapping).sort((a, b) => a.lapping.crossT - b.lapping.crossT);
    // the last one on: the next boards once it's a section along
    const lastOn = this._liftLast && this._liftLast.ride ? this._liftLast.ride.d : Infinity;
    const D = B && B.shape ? B.shape.depth ?? 0.8 : 0.8;
    const floorY = (rho, r) => (B ? B.cy + D * Math.min(1, rho / B.R) ** 2 + r : dr.y + r);
    let first = true; // the first in line not yet on its way down
    let swirling = false; // one at a time swirls down to the drain
    for (const r of waiting) if (r.lapping.guide) swirling = true;
    for (const r of waiting) {
      const b = r.ball;
      const q = r.lapping;
      if (q.guide) {
        // swirling down to the drain along the floor of the cup, rolling
        const g = q.guide;
        g.t += dt;
        const u = Math.min(1, g.t / g.dur);
        const e = u * u * (3 - 2 * u);
        const rho = g.rho * (1 - e);
        const a = g.a + g.turn * e;
        const x = dr.x + Math.cos(a) * rho, z = dr.z + Math.sin(a) * rho;
        const y = u < 1 ? floorY(rho, b.r) : dr.y + b.r;
        rollTo(b, x, y, z);
        if (u >= 1) {
          q.guide = null;
          q.sink = { t: 0, x, y, z, v: 1.5 };
        }
        first = false;
        continue;
      }
      if (q.sink) {
        // dropping into the drain, faster and faster; at the bottom it's
        // on the lift (or waits there for a free section)
        const f = q.sink;
        f.t += dt;
        const y0 = dr.y - 0.1;
        if (f.y > y0) {
          f.v += 14 * dt;
          f.y = Math.max(y0, f.y - f.v * dt);
          const k = Math.min(1, f.t / 0.18);
          const x = f.x + (dr.x - f.x) * k, z = f.z + (dr.z - f.z) * k;
          rollTo(b, x, f.y, z);
        } else f.v = 0;
        b.vx = 0; b.vy = -f.v; b.vz = 0;
        if (f.y <= y0 && lastOn > L.spacing && this._liftLast !== r) {
          r.lapping = null;
          r.ride = { d: 0, v: f.v };
          this._liftLast = r;
          this.emit('lift', { racer: r });
          return; // (one on per frame: lastOn is stale now)
        }
        first = false;
        continue;
      }
      const dx = dr.x - b.px, dz = dr.z - b.pz;
      const rho = Math.hypot(dx, dz);
      const inCup = B && Math.hypot(b.px - B.cx, b.pz - B.cz) < B.R + 0.2 && b.py - B.cy < B.top + 1;
      if (first && !swirling && inCup && b.inContact && this.t >= this.liftNext) {
        // its turn: off it goes, round and down into the drain
        this.liftNext = this.t + 0.35;
        b.frozen = true;
        b.ghost = true;
        b.vx = b.vy = b.vz = 0;
        b.wx = b.wy = b.wz = 0;
        const a = Math.atan2(b.pz - dr.z, b.px - dr.x);
        q.guide = { t: 0, dur: 0.3 + Math.min(0.5, rho * 0.08), rho, a, turn: (rho > 0.8 ? 1.4 : 0.3) * (this.rand() < 0.5 ? 1 : -1) };
        swirling = true;
        first = false;
        continue;
      }
      // the rest wait round it, the hole kept clear (and the first in line,
      // still on its way in from the chute, comes on in)
      if (inCup && rho > 0.05) {
        let pull = 0;
        if (rho > 2.1) pull = 1.5;
        else if (rho < 1.7) pull = -3;
        b.vx += (dx / rho) * pull * dt;
        b.vz += (dz / rho) * pull * dt;
      }
      first = false;
    }
    // riding
    const p = {};
    for (const r of this.racers) {
      const q = r.ride;
      if (!q) continue;
      const b = r.ball;
      L.at(q.d, p);
      // its own speed, eased into from the drop, and eased down again to
      // the speed it's set down at as it nears the start tray
      const rel = L.release;
      const want = Math.min(L.speedAt(p.dy), (rel.speed ?? 2) + (L.length - q.d) * 3.5);
      if (q.v === undefined) q.v = want;
      q.v += (want - q.v) * Math.min(1, dt * 2.6);
      const v = q.v;
      q.d += v * dt;
      L.at(q.d, p);
      b.px = b.sx = p.x; b.py = b.sy = p.y; b.pz = b.sz = p.z;
      // (velocity for cameras and trails; the ball itself is held)
      b.vx = p.dx * v; b.vy = p.dy * v; b.vz = p.dz * v;
      r.progress = r.lap * this.lapLen + 0.1 + 0.3 * (q.d / L.length);
      if (q.d >= L.length) {
        // set down in the start tray
        const rel = L.release;
        r.ride = null;
        r.held = false;
        b.frozen = false;
        b.ghost = false;
        b.setPos(rel.x, rel.y + b.r - 0.5, rel.z);
        const sp = rel.speed ?? 2;
        b.vx = rel.dx * sp; b.vy = rel.dy * sp; b.vz = rel.dz * sp;
        r.s = rel.s;
        r.progress = r.lap * this.lapLen + rel.s;
        r.piece = rel.piece ?? 0;
        r.best = rel.s;
        r.bestAt = this.t;
        r.lostFor = 0;
        r.prevStepS = null;
        this.emit('relaunch', { racer: r, lap: r.lap });
      }
    }
  }

  _startRescue(r, why) {
    const b = r.ball;
    let target = why === 'stuck' ? r.best + 2.5 : Math.max(0, r.best - 2.5);
    // rescued here before? put it past the trouble this time
    if (Math.abs(r.best - r.lastRescueAt) < 6) {
      const i = this.track.pieceIndexAt(r.best);
      const next = this.track.route[Math.min(this.track.route.length - 1, i + 1)];
      target = Math.max(target, next.s0 + 1.5);
    }
    r.lastRescueAt = r.best;
    // never set it down where it needs a run-up (a loop's dive, a kicker)
    const route = this.track.route;
    for (let k = 0; k < 6; k++) {
      const i = this.track.pieceIndexAt(target);
      const p = route[i];
      const nxt = route[i + 1];
      if (p.needsSpeed || (nxt && nxt.needsSpeed && p.s0 + p.len - target < 12) || p.type === 'gap') {
        if (i + 1 >= route.length) break;
        target = route[i + 1].s0 + Math.min(1.5, route[i + 1].len * 0.5);
      } else break;
    }
    const sp = this.track.spawnAt(target, b.r);
    // quick: under a second for a short hop, a little more for a long one
    const dist = Math.hypot(sp.x - b.px, sp.y - b.py, sp.z - b.pz);
    r.rescue = { t: 0, dur: Math.min(1.1, 0.75 + dist * 0.012), from: [b.px, b.py, b.pz], to: sp, why };
    r.rescues++;
    r.lostFor = 0;
    b.frozen = true;
    b.ghost = true;
    b.vx = b.vy = b.vz = 0;
    b.wx = b.wy = b.wz = 0;
    this.emit('rescue', { racer: r, why, at: r.best, piece: this.track.pieceIndexAt(r.best) });
  }

  // A finisher belongs in the cup. One that bounces out of it (or off
  // the chute on its way there) is fetched back by a drone.
  _cupWatch(r, dt) {
    const B = this.track.bowl;
    if (!B || r.lapping || r.ride) return;
    const b = r.ball;
    const rho = Math.hypot(b.px - B.cx, b.pz - B.cz);
    const y = b.py - B.cy;
    const inCup = rho < B.R + 0.1 && y > B.bottom - 0.6 && y < B.top + 1.2;
    if (inCup) {
      r.cupIn = true;
      r.cupOut = 0;
      return;
    }
    // (still on its way down the chute: not out yet)
    if (!r.cupIn && (this.t - r.finishTime < 6 || r.lostFor < 0.7)) return;
    r.cupOut = (r.cupOut || 0) + dt;
    if (r.cupOut > 0.9 || b.py < this.track.minY - 2) this._returnToCup(r);
  }

  _returnToCup(r) {
    const B = this.track.bowl, b = r.ball;
    const a = this.rand() * Math.PI * 2, rr = B.R * 0.5 * Math.sqrt(this.rand());
    const to = { x: B.cx + Math.cos(a) * rr, y: B.cy + B.top * 0.6 + b.r, z: B.cz + Math.sin(a) * rr, dx: 0, dy: 0, dz: 0, s: r.s };
    const dist = Math.hypot(to.x - b.px, to.y - b.py, to.z - b.pz);
    r.rescue = { t: 0, dur: Math.min(1.2, 0.8 + dist * 0.012), from: [b.px, b.py, b.pz], to, why: 'cup', cup: true };
    r.cupOut = 0;
    r.cupIn = false;
    r.cupReturns = (r.cupReturns || 0) + 1;
    b.frozen = true;
    b.ghost = true;
    b.vx = b.vy = b.vz = 0;
    b.wx = b.wy = b.wz = 0;
  }

  _rescues(dt) {
    for (const r of this.racers) {
      const q = r.rescue;
      if (!q) continue;
      q.t += dt;
      const b = r.ball;
      const f = Math.min(1, q.t / q.dur);
      const to = q.to;
      // the drone swoops in (the marble waits), lifts it up, over and down
      const u = Math.max(0, Math.min(1, (f - RESCUE_GRAB) / (1 - RESCUE_GRAB)));
      const e = u * u * (3 - 2 * u);
      const x = q.from[0] + (to.x - q.from[0]) * e;
      const z = q.from[2] + (to.z - q.from[2]) * e;
      const yLin = q.from[1] + (to.y - q.from[1]) * e;
      const hop = Math.min(3, 1.2 + Math.hypot(to.x - q.from[0], to.z - q.from[2]) * 0.08);
      const y = yLin + hop * Math.sin(Math.PI * u);
      b.px = x; b.py = y; b.pz = z;
      b.sx = x; b.sy = y; b.sz = z;
      if (f >= 1) {
        r.rescue = null;
        b.frozen = false;
        b.ghost = false;
        b.setPos(to.x, to.y, to.z);
        b.vx = to.dx * 2.5; b.vy = to.dy * 2.5; b.vz = to.dz * 2.5;
        // (set back in the cup: it's finished, nothing else to update)
        if (q.cup) continue;
        r.s = to.s;
        r.progress = r.lap * this.lapLen + to.s;
        r.best = Math.max(r.best, to.s);
        r.bestAt = this.t;
        r.piece = this.track.pieceIndexAt(to.s);
        r.lostFor = 0;
      }
    }
  }

  _rank() {
    const prevLeader = this.leader;
    const list = this.racers.slice().sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishTime - b.finishTime;
      // a little stickiness: marbles side by side (a pile at a red light,
      // a pack) don't swap places every frame
      const d = b.progress - a.progress;
      if (Math.abs(d) < 0.3 && a.place && b.place) return a.place - b.place;
      return d;
    });
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      r.prevPlace = r.place;
      r.place = i + 1;
    }
    this.order = list;
    this.leader = list[0];
    if (this.state === 'running' && prevLeader && this.leader !== prevLeader && !this.leader.finished && !this.leader.held && !prevLeader.held) {
      this.emit('lead', { racer: this.leader, from: prevLeader });
    }
    // gaps: distance behind the leader / leader's speed
    const L = list[0];
    for (const r of list) {
      if (r.finished) r.gap = r.finishTime - (this.winnerTime || r.finishTime);
      // in the cup or on the lift: the gap they crossed the line with
      else if ((r.lapping || r.ride) && L.lap === r.lap && L.lapTimes[r.lap - 1] !== undefined) r.gap = r.lapTimes[r.lap - 1] - L.lapTimes[r.lap - 1];
      // the leader is over a line this one hasn't reached: time since it
      // crossed plus this one's own way to go
      else if (L.lap > r.lap && L.lapTimes[r.lap] !== undefined) r.gap = this.t - L.lapTimes[r.lap] + Math.max(0, this.lapLen - r.s) / Math.max(4, r.speed || 6);
      else r.gap = (L.progress - r.progress) / Math.max(4, L.speed || 6);
    }
  }
}
