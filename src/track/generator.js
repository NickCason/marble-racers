// Procedural marble runs.
//
// A turtle grows the track downhill one FEATURE at a time (runs, turns,
// helixes, dives, rollers, loops, jumps, funnels, plinko, drops, bumpers,
// paddle wheels, boost strips, tumblers). Every candidate is checked against
// an occupancy grid of everything already placed (with clearance above for
// bouncing marbles) and against the play area; failures retry with new
// parameters, then fall back to simpler features, then back off a step.
// A speed estimate for a standard marble decides where loops and jumps can
// go and when to bleed speed. The result is validated by racing test
// marbles on it (see validate.js).

import { Turtle, turtleFrame, smoother } from '../physics/path.js';
import { makeProfile } from '../physics/profile.js';
import { Channel } from './channel.js';
import { Revolution, Gate, Posts, PaddleWheel, Plinko, Pendulum } from './pieces.js';
import { Track, Gap } from './track.js';
import * as B from './builders.js';
import { RNG } from '../rng.js';
import { trackName } from './names.js';
import { LapLift } from './lift.js';
import { SlimeTank } from './slime.js';
import { Board, TunnelTube } from './board.js';
import { StartPlate, StartFunnel } from './startgate.js';
import { Tumbler } from './tumbler.js';
import { Kickback, Whirlpool, Seesaw, CannonPiston, Trampolines } from './obstacles.js';
import { setProfileStyle } from '../physics/profile.js';
import { meldFrom, meldLength } from './ports.js';
import { defaultScene } from '../scenes.js';

const DEG = Math.PI / 180;
const G_EFF = 20; // 2 g / (1 + k) for a solid marble: v^2 gained per unit drop

export const PROFILES = {
  std: () => makeProfile('u', { w: 2.8, h: 1.05, rf: 0.5 }),
  half: () => makeProfile('half', { w: 2.8, h: 1.15 }),
  // (as wide as the open channels: no pinch or bell at every tube)
  tube: () => makeProfile('tube', { w: 2.8 }),
  rails: () => makeProfile('rails', { w: 2.6, h: 1.1, t: 0.1, rr: 0.04, g: 0.36 }),
};

export const LENGTHS = {
  short: { H0: 40, Rmax: 30, minFeatures: 3 },
  medium: { H0: 60, Rmax: 38, minFeatures: 5 },
  long: { H0: 84, Rmax: 46, minFeatures: 7 },
};

// ---------------------------------------------------------------------------
// Occupancy grid: cells claimed by placed pieces. Each claim records the
// route distance `g` at which it was made; a new claim conflicts with an old
// one unless they are close along the route (pieces naturally touch their
// neighbours).
class Occ {
  constructor(cell = 1) {
    this.cell = cell;
    this.map = new Map();
  }
  key(x, y, z) {
    return ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096);
  }
  // Test a candidate's spheres (flat [x,y,z,r,g, ...]) against everything
  // placed AND against itself (a helix's lower turn must clear its upper
  // turn). Cells closer than `joint` along the route to the claim are fine.
  // Returns the candidate's cells (Map key -> g) or null on a conflict.
  place(spheres, joint = 6, selfJoint = 8) {
    const c = this.cell;
    const temp = new Map();
    for (let i = 0; i < spheres.length; i += 5) {
      const x = spheres[i], y = spheres[i + 1], z = spheres[i + 2], r = spheres[i + 3], g = spheres[i + 4];
      const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
      const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
      const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
      const rr = (r + c * 0.5) ** 2;
      for (let a = x0; a <= x1; a++)
        for (let b = y0; b <= y1; b++)
          for (let d = z0; d <= z1; d++) {
            const cx = (a + 0.5) * c - x, cy = (b + 0.5) * c - y, cz = (d + 0.5) * c - z;
            if (cx * cx + cy * cy + cz * cz > rr) continue;
            const k = this.key(a, b, d);
            const o = this.map.get(k);
            if (o !== undefined && Math.abs(o - g) > joint) {
              if (this.onConflict) this.onConflict(x, y, z, g, o);
              return null;
            }
            const t = temp.get(k);
            if (t === undefined) temp.set(k, g);
            else if (Math.abs(t - g) > selfJoint) return null;
          }
    }
    return temp;
  }
  mark(temp, keys) {
    for (const [k, g] of temp) {
      if (!this.map.has(k)) {
        this.map.set(k, g);
        keys.push(k);
      }
    }
  }
  unmark(keys) {
    for (const k of keys) this.map.delete(k);
  }
}

// ---------------------------------------------------------------------------
export function generateTrack(world, seed, opts = {}) {
  // honey mode: every channel a hexagon (physics/profile.js)
  setProfileStyle(opts.honey ? 'honey' : null);
  try {
    // a seed that doesn't work out (a saved track, once the generator has
    // changed under it) makes the nearest one that does - the same one
    // every time - so a track always races, never hangs the loading
    // screen. (Nothing reaches the world until a build succeeds.)
    let err = null;
    for (let k = 0; k < 8; k++) {
      try {
        // (named for the scene the seed itself gives: RaceStage's)
        const o = k && !opts.scene ? { ...opts, scene: defaultScene(String(seed)) } : opts;
        const track = new Generator(world, k ? `${seed}~${k}` : seed, o).build();
        track.seed = String(seed);
        track.honey = !!opts.honey;
        return track;
      } catch (e) {
        err = e;
      }
    }
    throw err;
  } finally {
    setProfileStyle(null);
  }
}

class Generator {
  constructor(world, seed, opts) {
    this.world = world;
    this.seed = String(seed);
    this.rng = new RNG(this.seed);
    this.opts = opts;
    this.size = LENGTHS[opts.length || 'medium'];
    // (the start plate, the red light's pen and the finish are sized for 12
    // at least: a track made and tested for 12 races the same for fewer)
    this.racers = Math.max(12, opts.racers ?? 12);
    this.feat = { loop: true, jump: true, funnel: true, plinko: true, drop: true, bumpers: true, paddles: true, tumbler: true, boost: true, rails: true, tube: true, regroup: true, hammers: true, slime: true, board: true, kickback: true, cannon: true, whirlpool: true, seesaw: true, trampoline: true, ...(opts.features || {}) };
    // honey mode: rails aren't hexagons, and bumpers, hammers and windmills
    // need a wide flat floor a hexagon doesn't have (marbles got pinned; a
    // windmill's square paddles poked through the sloping walls); the
    // cannon's plunger and barrel are round
    if (opts.honey) Object.assign(this.feat, { rails: false, bumpers: false, hammers: false, paddles: false, cannon: false });
    this.occ = new Occ(1);
    if (opts.debugOcc) this.occ.onConflict = opts.debugOcc;
    this.steps = [];
    this.g = 0; // route length so far
    this.v = 0; // speed estimate (standard marble)
    this.counts = {};
    this.colorIdx = this.rng.int(0, 7);
    this.log = [];
  }

  nextColor() {
    this.colorIdx = (this.colorIdx + 1 + this.rng.int(0, 2)) % 8;
    return this.colorIdx;
  }

  // ---- sampling pieces into occupancy spheres
  channelSpheres(ch, g0, out, opts = {}) {
    const P = ch.path;
    const prof = ch.maxExtent ? { ...ch.maxExtent(), t: ch.profile.t } : ch.profile;
    const rad = opts.r ?? Math.max(prof.w / 2 + prof.t, prof.h * 0.6) + (opts.clear ?? 0.45);
    const air = opts.air ?? true;
    let lastS = -1;
    for (let i = 0; i < P.n; i++) {
      if (P.s[i] - lastS < 0.7 && i !== P.n - 1) continue;
      lastS = P.s[i];
      const hh = prof.h * 0.5;
      out.push(P.cx[i] + P.bx[i] * hh, P.cy[i] + P.by[i] * hh, P.cz[i] + P.bz[i] * hh, rad, g0 + P.s[i]);
      if (air) {
        const ha = prof.h + 1.1;
        out.push(P.cx[i] + P.bx[i] * ha, P.cy[i] + P.by[i] * ha, P.cz[i] + P.bz[i] * ha, 1.25, g0 + P.s[i]);
      }
    }
    return out;
  }

  cylinderSpheres(cx, cz, R, y0, y1, g, out) {
    for (let y = y0; y <= y1; y += 1.2) {
      for (let rr = 0; rr <= R; rr += 1.3) {
        const n = rr === 0 ? 1 : Math.ceil((2 * Math.PI * rr) / 1.3);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          out.push(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr, 1.0, g);
        }
      }
    }
    return out;
  }

  inBounds(spheres, minY = 1.2) {
    const R = this.size.Rmax;
    for (let i = 0; i < spheres.length; i += 5) {
      const x = spheres[i], y = spheres[i + 1], z = spheres[i + 2];
      if (x * x + z * z > R * R) return false;
      if (y - spheres[i + 3] * 0.5 < minY) return false;
    }
    return true;
  }

  // ---- speed estimate along a channel path
  speedAfter(ch, v0, lossPerUnit = 0.0022) {
    const P = ch.path;
    let v2 = v0 * v0;
    for (let i = 1; i < P.n; i++) {
      const ds = P.s[i] - P.s[i - 1];
      const dh = P.cy[i - 1] - P.cy[i];
      // turning costs a little (rubbing on banked walls)
      const turn = Math.abs(P.tx[i] * P.tz[i - 1] - P.tz[i] * P.tx[i - 1]);
      v2 = v2 * (1 - lossPerUnit * ds - 0.012 * turn) + G_EFF * dh;
      if (v2 < 0.25) v2 = 0.25;
    }
    return Math.sqrt(v2);
  }

  // ---- commit / undo
  commit(step, cells) {
    step.keys = [];
    this.occ.mark(cells, step.keys);
    step.g0 = this.g;
    step.v0 = this.v;
    step.turtle0 = step.turtleBefore;
    this.steps.push(step);
    this.g = step.g1;
    this.v = step.v1;
    this.t = step.turtle;
    this.counts[step.type] = (this.counts[step.type] || 0) + 1;
    this.log.push(`${step.type} g=${this.g.toFixed(0)} y=${this.t.y.toFixed(1)} v=${this.v.toFixed(1)}`);
  }

  undo() {
    const step = this.steps.pop();
    if (!step || step.type === 'start') {
      if (step) this.steps.push(step);
      return false;
    }
    this.occ.unmark(step.keys);
    this.g = step.g0;
    this.v = step.v0;
    this.t = step.turtleBefore;
    this.counts[step.type]--;
    if (step.type === 'regroup') this.regroupUndos = (this.regroupUndos || 0) + 1;
    this.log.push(`undo ${step.type}`);
    return true;
  }

  // Try building a step with `make(rng)` up to n times; commit the first that
  // fits. make() returns a step or null.
  attempt(make, n = 6) {
    for (let i = 0; i < n; i++) {
      const step = make();
      const dbg = this.opts.debug;
      if (!step) continue;
      if (!this.inBounds(step.spheres, step.minY ?? 1.2)) {
        if (dbg) {
          let low = false, far = false;
          const R = this.size.Rmax;
          for (let i = 0; i < step.spheres.length; i += 5) {
            if (step.spheres[i] ** 2 + step.spheres[i + 2] ** 2 > R * R) far = true;
            if (step.spheres[i + 1] - step.spheres[i + 3] * 0.5 < (step.minY ?? 1.2)) low = true;
          }
          dbg(step.type, 'bounds' + (far ? '-far' : '') + (low ? '-low' : ''));
        }
        continue;
      }
      // (a step that ends in a tight elbow - down out of a catcher's pipe and
      // level - says so: the next one may lie that close to it)
      const prev = this.steps[this.steps.length - 1];
      const j = Math.max(step.joint ?? 6, (prev && prev.exitJoint) || 0);
      const cells = this.occ.place(step.spheres, j, Math.max(step.joint ?? 8, j));
      if (!cells) {
        if (dbg) dbg(step.type, 'occupied');
        continue;
      }
      if (dbg) dbg(step.type, 'ok', this.t.y - step.turtle.y, step);
      this.commit(step, cells);
      return true;
    }
    return false;
  }

  // Helper: start a step from the current turtle.
  begin(type) {
    return { type, turtleBefore: this.t.clone(), turtle: this.t.clone(), route: [], extras: [], spheres: [], g1: this.g, v1: this.v, labels: [] };
  }

  // Add a channel to a step.
  addChannel(step, frames, prof, opts = {}) {
    const prev = step.route.length ? step.route[step.route.length - 1] : this.lastPiece();
    // meld: start as the piece before ends (track/ports.js) - out of a tube,
    // tall round walls to come down into; into a tube, a bell mouth
    if (prev && prev.type === 'channel' && !opts.meld) {
      const own = opts.profileB ? prof : prof;
      const m = meldFrom(prev.profileAt ? prev.profileAt(1) : prev.profile, own);
      if (m) {
        const len = Math.hypot(frames[frames.length - 1].p[0] - frames[0].p[0], frames[frames.length - 1].p[1] - frames[0].p[1], frames[frames.length - 1].p[2] - frames[0].p[2]) || 1;
        opts = { ...opts, meld: m, meldLen: meldLength(len) };
      }
    }
    const ch = new Channel(frames, prof, { color: opts.color ?? this.curColor, ...opts });
    ch.vEst = step.v1;
    step.route.push(ch);
    this.channelSpheres(ch, step.g1, step.spheres, opts.occ || {});
    step.g1 += ch.len;
    step.v1 = this.speedAfter(ch, step.v1, opts.loss);
    return ch;
  }

  lastPiece() {
    for (let i = this.steps.length - 1; i >= 0; i--) {
      const r = this.steps[i].route;
      if (r.length) return r[r.length - 1];
    }
    return null;
  }

  profileFor(kind) {
    return PROFILES[kind]();
  }

  pickProfile(allowRails = true) {
    const w = { std: 62, half: 16, tube: this.feat.tube ? 14 : 0 };
    void allowRails;
    return this.rng.weighted(w);
  }

  cruise() {
    // pick a cruise pitch from the speed: slow -> steeper. Never flatter
    // than -3.5 deg: rubber and bricks would crawl.
    const v = this.v;
    let lo = -6.5, hi = -4;
    if (v < 5) { lo = -8.5; hi = -6; }
    else if (v > 12) { lo = -4.5; hi = -3.5; }
    return this.rng.float(lo, hi) * DEG;
  }

  // direction (+1 left / -1 right) that turns the heading toward the centre
  inward() {
    const t = this.t;
    const dx = -t.x, dz = -t.z;
    const d = Math.hypot(dx, dz);
    if (d < 4) return this.rng.sign();
    // derivative of heading wrt yaw: (cos yaw, -sin yaw) in (x,z)
    const dot = Math.cos(t.yaw) * dx - Math.sin(t.yaw) * dz;
    return dot >= 0 ? 1 : -1;
  }

  // heading toward the middle (or already near it)?
  headingInward() {
    const t = this.t;
    const d = Math.hypot(t.x, t.z);
    if (d < this.size.Rmax * 0.3) return true;
    // heading in (x, z) is (sin yaw, cos yaw) (path.js turtle forward)
    return (Math.sin(t.yaw) * -t.x + Math.cos(t.yaw) * -t.z) / d > 0.2;
  }

  distFromCentre() {
    return Math.hypot(this.t.x, this.t.z);
  }

  // ======================================================================
  build() {
    const rng = this.rng;
    // (+7: the start funnel stands above the course; what it drops through
    // isn't taken from the course's own height)
    const H0 = this.size.H0 * rng.float(0.92, 1.08) + 7;
    const yaw0 = rng.float(0, Math.PI * 2);
    // start a little off-centre so the first feature has room
    const sx = -Math.sin(yaw0) * this.size.Rmax * 0.45;
    const sz = -Math.cos(yaw0) * this.size.Rmax * 0.45;
    this.t = new Turtle(sx, H0, sz, yaw0, -6 * DEG);
    this.curColor = this.nextColor();
    this.placeStart();

    const yFinish = 5.2; // leaves room under the finish for the deep cup
    let fails = 0;
    let guard = 0;
    let lastType = 'start';
    let specials = 0;
    const hTotal = this.t.y - yFinish;
    while (guard++ < 400) {
      const h = this.t.y - yFinish;
      if (h < 9) break;
      // one regroup per race, a bit past halfway down, while heading inward
      // (the pen is a long wide straight: pointed outward it corners the
      // rest of the track). Two goes at most if what follows can't fit.
      let type = null;
      if (this.feat.regroup && !this.counts.regroup && (this.regroupUndos || 0) < 2 && h < hTotal * 0.6 && h > 14 && !SPECIAL.has(lastType) && this.headingInward()) type = 'regroup';
      type = type || this.chooseFeature(h, lastType, specials);
      const ok = this.tryFeature(type);
      if (ok) {
        fails = 0;
        lastType = type;
        // the pack leaves the pen together: send it straight into a shuffler
        this.mixNext = type === 'regroup';
        if (SPECIAL.has(type)) specials++;
        if (rng.chance(0.35)) this.curColor = this.nextColor();
        continue;
      }
      fails++;
      if (fails % 4 === 0) {
        // fallbacks: a plain turn toward the middle, a drop, then back off
        if (this.tryFeature('turnIn')) continue;
        if (this.tryFeature('helixDown')) continue;
        if (fails > 10) {
          this.undo();
          fails = 0;
        }
      }
    }
    // spend extra height or get down to the finish
    this.descend(yFinish);
    this.placeFinish();
    return this.assemble();
  }

  chooseFeature(h, last, specials) {
    const rng = this.rng;
    const c = (k) => this.counts[k] || 0;
    const v = this.v;
    if (this.mixNext) {
      this.mixNext = false;
      const f = this.feat;
      const mix = {
        plinko: f.plinko && h > 15 && c('plinko') < 2 ? 10 : 0,
        bumpers: f.bumpers && c('bumpers') < 3 ? 8 : 0,
        paddles: f.paddles && c('paddles') < 3 ? 7 : 0,
        hammers: f.hammers && c('hammers') < 3 ? 7 : 0,
        funnel: f.funnel && h > 12 && c('funnel') < 3 ? 6 : 0,
      };
      if (Object.values(mix).some((x) => x > 0)) return rng.weighted(mix);
    }
    const far = this.distFromCentre() > this.size.Rmax * 0.62;
    const f = this.feat;
    const w = {
      run: 14,
      turn: far ? 30 : 16,
      sbend: 8,
      helix: h > 14 ? 10 - c('helix') * 3 : 0,
      dive: v < 11 && h > 12 ? 9 : 0,
      rollers: v > 6 ? 6 - c('rollers') * 3 : 0,
      loop: f.loop && h > 18 && c('loop') < 1 ? 9 : 0,
      jump: f.jump && h > 14 && c('jump') < 2 ? 8 - c('jump') * 3 : 0,
      funnel: f.funnel && h > 12 && c('funnel') < 2 ? 10 - c('funnel') * 4 : 0,
      plinko: f.plinko && h > 15 && c('plinko') < 1 ? 9 : 0,
      drop: f.drop && h > 13 && c('drop') < 2 ? 6 - c('drop') * 2 : 0,
      bumpers: f.bumpers && c('bumpers') < 2 ? 6 - c('bumpers') * 3 : 0,
      paddles: f.paddles && c('paddles') < 2 ? 5 - c('paddles') * 2 : 0,
      hammers: f.hammers && c('hammers') < 2 ? 6 - c('hammers') * 3 : 0,
      boost: f.boost && v < 9 && c('boost') < 2 ? 4 : 0,
      tumbler: f.tumbler && c('tumbler') < 1 ? 3 : 0,
      rails: f.rails && c('rails') < 2 ? 5 - c('rails') * 2 : 0,
      slime: f.slime && h > 15 && c('slime') < 1 ? 5 : 0,
      board: f.board && h > 14 && c('board') < 1 && this.headingInward() ? 9 : 0,
      kickback: f.kickback && h > 12 && c('kickback') < 1 ? 6 : 0,
      cannon: f.cannon && h > 27 && c('cannon') < 1 && this.distFromCentre() < this.size.Rmax * 0.7 ? 4 : 0,
      whirlpool: f.whirlpool && h > 23 && c('whirlpool') < 1 && this.distFromCentre() < this.size.Rmax * 0.72 ? 7 : 0,
      seesaw: f.seesaw && h > 15 && v < 8.5 && c('seesaw') < 1 ? 5 : 0,
      trampoline: f.trampoline && h > 17 && c('trampoline') < 1 ? 5 : 0,
    };
    if (v > 13) {
      w.dive = 0;
      w.boost = 0;
      w.funnel *= 1.8;
      w.plinko *= 1.8;
      w.turn += 6;
    }
    // no two specials back to back, and early specials are welcome
    if (SPECIAL.has(last)) for (const k of SPECIAL) w[k] = 0;
    if (last === 'run') w.run *= 0.4;
    if (last === 'turn') w.turn *= 0.5;
    if (specials < this.size.minFeatures) for (const k of SPECIAL) w[k] *= 1.6;
    // (checks and tools: make some features likelier)
    if (this.opts.weights) for (const [k, m] of Object.entries(this.opts.weights)) if (w[k]) w[k] *= m;
    return rng.weighted(w);
  }

  tryFeature(type) {
    const fn = this['f_' + type];
    if (!fn) throw new Error('no feature ' + type);
    return fn.call(this);
  }

  // ======================================================================
  // Start (track/startgate.js): a hinged plate with a pocket for every
  // marble, beside a funnel. At GO the plate tips them into the funnel,
  // which swirls them down to its hole: every seat as good as any other.
  placeStart() {
    const N = this.racers;
    // three rows keep the plate (and so the funnel) compact
    const cols = Math.min(6, Math.max(3, Math.ceil(N / 3)));
    const rows = Math.ceil(N / cols);
    const sx = 1.55, sy = 1.5; // room for the biggest marble, and a little
    const W = cols * sx + 0.8;
    const D = rows * sy + 1.0;
    const step = this.begin('start');
    const t = step.turtle;
    const rng = this.rng;
    const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
    // The funnel sits off to one side of the plate, the plate meeting it 66
    // degrees off its centre line: marbles leave the front edge running
    // round the funnel, not into its middle - a cyclone, stirred the same
    // way by the iris and by the lap lift's spout.
    const half = W / 2 + 0.5;
    const phi = 66 * DEG;
    const side = rng.chance(0.5) ? 1 : -1;
    const sphi = Math.sin(phi);
    // the hinge's distance from the centre: both ends of the front edge
    // inside the rim (the inner one well clear of the hole)
    // (the outer corner well inside: marbles that run along the front edge
    // drop off there, and must land in the funnel)
    const dmax = (Rr) => -half * sphi + Math.sqrt(Math.max(0, half * half * sphi * sphi - half * half + (Rr - 1.3) ** 2));
    let R = Math.max(6.2, half * 1.45);
    while (dmax(R) < 1.7) R += 0.25;
    const dd = Math.max(1.7, dmax(R) * 0.9);
    const depth = 3.0, rimH = 1.5, hole = 1.25;
    const yPlate = t.y;
    const rimTop = yPlate - 0.32; // the plate passes just over the funnel's wall
    const cy = rimTop - rimH - depth;
    const plateO = [t.x + hx * D, yPlate, t.z + hz * D];
    const V = [-hx, 0, -hz];
    // from the funnel's centre to the hinge: backward, turned by phi
    const ca = Math.cos(phi * side), sa = Math.sin(phi * side);
    const ux = -hx * ca + hz * sa, uz = -hx * sa - hz * ca;
    const cx = plateO[0] - dd * ux, cz = plateO[2] - dd * uz;
    this.swirl = side; // which way round everything goes
    // pockets in rows across the plate, the front row nearest the hinge;
    // alternate rows shifted half a seat (a snug, even grid)
    const pockets = [];
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(cols, N - r * cols);
      for (let k = 0; k < inRow; k++) pockets.push({ u: (k - (inRow - 1) / 2) * sx + (r % 2 ? sx * 0.25 : -sx * 0.25) * (inRow < cols ? 0 : 1), v: 0.85 + r * sy });
    }
    const plate = new StartPlate(plateO, V, W, D, pockets, { color: this.curColor });
    const fun = new StartFunnel(cx, cy, cz, { R, depth, rimH, hole, pipe: 1.0, turns: 1.6 }, { color: this.nextColor(), glassRim: true, spin: side * 1.6, crrMul: 5 });
    fun.plate = plate;
    step.route.push(plate);
    step.g1 += plate.len;
    step.route.push(fun);
    step.g1 += fun.len;
    this.gate = plate;
    // room: the funnel, the plate and the air it swings up through
    // (down to the bowl only: the exit tube claims the pipe below)
    this.cylinderSpheres(cx, cz, R + 0.7, cy + 0.4, rimTop + 0.6, step.g1 - fun.len * 0.5, step.spheres);
    const U = plate.U;
    for (let v = 0; v <= D + 0.4; v += 1.0)
      for (let u = -W / 2; u <= W / 2 + 0.01; u += 1.2)
        for (const n of [0.6, 2.0, 3.4]) step.spheres.push(plateO[0] + U[0] * u + V[0] * v, yPlate + n, plateO[2] + U[2] * u + V[2] * v, 0.9, 0);
    // out of the hole: straight down, curving out roughly toward the middle
    // of the course (room for what comes next)
    const yaw = Math.atan2(-cx, -cz) + rng.float(-0.9, 0.9);
    const tubeW = 2.6;
    const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
    const et = new Turtle(cx - ehx * (tubeW / 2 + 0.07), cy - 1.0, cz - ehz * (tubeW / 2 + 0.07), yaw, -89.5 * DEG);
    // (long enough to get clear of the funnel, however big it had to be)
    const elbow = new Channel(B.straight(et, Math.max(11, R + 4.6), -7 * DEG), makeProfile('tube', { w: tubeW }), { kind: 'start', material: 'glass', color: this.curColor });
    step.route.push(elbow);
    this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
    step.g1 += elbow.len;
    step.turtle = et;
    // where the marbles sit (race.js puts each one in its pocket)
    this.slots = pockets.map((p, i) => {
      const q = plate.seatPos(i, 0.5);
      return { x: q[0], y: q[1] - 0.51, z: q[2], bx: 0, by: 1, bz: 0, row: Math.floor(i / cols), col: i % cols };
    });
    // cameras look at the plate as they used to look at the tray; the lap
    // lift sets marbles down in the funnel
    this.startTray = {
      len: D,
      frameAtS: (s, out = {}) => {
        const v = Math.max(0, Math.min(D, D - s));
        out.px = plateO[0] + V[0] * v; out.py = yPlate; out.pz = plateO[2] + V[2] * v;
        out.tx = -V[0]; out.ty = 0; out.tz = -V[2];
        out.nx = U[0]; out.ny = 0; out.nz = U[2];
        out.bx = 0; out.by = 1; out.bz = 0;
        out.s = s;
        return out;
      },
    };
    // the lap lift's spout: across the funnel from the plate, tilted to send
    // the marbles round it the same way as the start (a cyclone again)
    const ra = Math.atan2(ux, uz) + Math.PI + rng.float(-0.5, 0.5);
    const relR = R * 0.66;
    const K = depth / (1 / hole - 1 / R);
    const tdx = -side * Math.cos(ra), tdz = side * Math.sin(ra);
    const tilt = 28 * DEG;
    this.liftRelease = {
      x: cx + Math.sin(ra) * relR, y: cy + K * (1 / hole - 1 / relR) + 1.0, z: cz + Math.cos(ra) * relR,
      dx: tdx * Math.cos(tilt), dy: -Math.sin(tilt), dz: tdz * Math.cos(tilt), speed: 3.2, spout: true,
      s: D + 0.5, piece: 1,
    };
    this.startTray.plate = plate;
    step.v1 = 5.5;
    step.minY = 0;
    this.commit(step, this.occ.place(step.spheres, 99, 99));
  }

  // ---- plain features --------------------------------------------------
  f_run() {
    return this.attempt(() => {
      const step = this.begin('run');
      const kind = this.pickProfile();
      const L = this.rng.float(6, 14);
      this.addChannel(step, B.straight(step.turtle, L, this.cruise()), this.profileFor(kind), { material: matOf(kind) });
      return step;
    });
  }

  // Banked for the speed it'll be taken at; radius big enough that the bank
  // stays sane. Turns get taller walls.
  f_turn(dir = null) {
    return this.attempt(() => {
      const step = this.begin('turn');
      const kind = this.fastKind(this.pickProfile());
      const v = Math.max(6, this.v * 1.15);
      const rMin = Math.max(kind === 'std' || kind === 'half' ? 5 : 6.5, (v * v) / (14 * 1.35));
      const R = this.rng.float(rMin, Math.max(rMin + 1, 11));
      const sign = dir ?? (this.distFromCentre() > this.size.Rmax * 0.5 ? this.inward() : this.rng.sign());
      const ang = sign * this.rng.float(60, 190) * DEG;
      this.addChannel(step, this.bankedTurn(step.turtle, R, ang, this.cruise(), v), this.turnProfile(kind), { material: matOf(kind), kind: 'turn' });
      return step;
    }, 8);
  }

  // Fast stretches get closed tubes: nothing flies out of a tube.
  fastKind(kind) {
    if (this.v > 8.5 && this.feat.tube && this.rng.chance(Math.min(0.9, (this.v - 8.5) / 3))) return 'tube';
    return kind;
  }

  turnProfile(kind) {
    if (kind === 'std') return makeProfile('u', { w: 2.8, h: 1.45, rf: 0.5 });
    if (kind === 'half') return makeProfile('half', { w: 2.8, h: 1.5 });
    return this.profileFor(kind);
  }

  // B.turn with the bank set from the expected speed: tan(bank) = v^2 k / g
  bankedTurn(t, R, ang, pitch, v) {
    const p0 = t.pitch;
    const pm = (p0 + pitch) / 2;
    const L = (Math.abs(ang) * R) / Math.cos(pm);
    const edge = 0.2;
    let area = 0;
    for (let i = 0; i < 200; i++) area += easeW((i + 0.5) / 200, edge);
    area /= 200;
    const k = ang / (L * area);
    const vb = v * 0.9;
    return t.run(L, {
      yawRate: (u) => k * easeW(u, edge),
      pitchAt: p0 === pitch ? null : (u) => p0 + (pitch - p0) * smoothstep(u),
      bankAt: (u) => {
        const kap = Math.abs(k * easeW(u, edge)) * Math.cos(pm);
        const b = Math.atan((vb * vb * kap) / 14);
        return Math.sign(ang) * Math.min(1.05, Math.max(0.08 * easeW(u, edge), b));
      },
    });
  }

  f_turnIn() {
    return this.f_turn(this.inward());
  }

  f_sbend() {
    return this.attempt(() => {
      const step = this.begin('sbend');
      const kind = this.fastKind(this.rng.weighted({ std: 6, half: 3, tube: this.feat.tube ? 2 : 0 }));
      const v = Math.max(6, this.v * 1.15);
      const R = this.rng.float(Math.max(5, (v * v) / 19), Math.max(6, (v * v) / 19) + 3);
      const a = this.rng.sign() * this.rng.float(50, 95) * DEG;
      const p = this.cruise();
      this.addChannel(step, this.bankedTurn(step.turtle, R, a, p, v), this.turnProfile(kind), { material: matOf(kind), kind: 'sbend' });
      this.addChannel(step, this.bankedTurn(step.turtle, R, -a, p, v), this.turnProfile(kind), { material: matOf(kind), kind: 'sbend' });
      return step;
    });
  }

  f_helix() {
    return this.attempt(() => {
      const step = this.begin('helix');
      const kind = this.fastKind(this.rng.weighted({ std: 5, half: 3, tube: this.feat.tube ? 3 : 0 }));
      const R = this.rng.float(4.6, 7);
      const minPitch = Math.atan(4.3 / (2 * Math.PI * R));
      const pitch = -(minPitch + this.rng.float(0.5, 3) * DEG);
      const turns = this.rng.float(1.2, 2.6);
      const dir = this.rng.sign();
      const ch = this.addChannel(step, B.helix(step.turtle, R, turns, pitch, dir), this.turnProfile(kind), { material: matOf(kind), kind: 'helix', feature: 'THE SPIRAL' });
      step.labels.push('helix');
      // centre pole (visual) - from the helix centre down to the ground
      step.pole = helixCentre(ch, R, dir);
      return step;
    }, 8);
  }

  f_helixDown() {
    return this.f_helix();
  }

  f_dive() {
    return this.attempt(() => {
      const step = this.begin('dive');
      const kind = this.rng.weighted({ std: 6, half: 2, tube: this.feat.tube ? 3 : 0 });
      const L = this.rng.float(10, 18);
      const deep = -this.rng.float(18, 32) * DEG;
      this.addChannel(step, B.dive(step.turtle, L, deep, this.cruise()), this.profileFor(kind), { material: matOf(kind), kind: 'dive' });
      return step;
    });
  }

  f_rollers() {
    return this.attempt(() => {
      const step = this.begin('rollers');
      const L = this.rng.float(14, 22);
      const waves = this.rng.int(2, 4);
      const amp = this.rng.float(5, 8) * DEG;
      step.turtle.pitch = this.t.pitch;
      this.addChannel(step, B.rollers(step.turtle, L, amp, waves), this.profileFor('std'), { kind: 'rollers', feature: 'THE ROLLERS' });
      return step;
    });
  }

  // Metal rails: a V groove centres every marble first (an off-centre marble
  // would meet the guard rails side-on), then a straight or gently curving
  // rail run, then back into a high-walled channel.
  f_rails() {
    return this.attempt(() => {
      const step = this.begin('rails');
      const t = step.turtle;
      const p = this.cruise();
      this.addChannel(step, B.straight(t, 4, p), makeProfile('v', { w: 2.8, h: 1.3, d: 0.75 }), { kind: 'rails' });
      const rails = this.profileFor('rails');
      if (this.rng.chance(0.5)) {
        this.addChannel(step, B.straight(t, this.rng.float(10, 16), p), rails, { kind: 'rails', material: 'metal', feature: 'THE RAILS' });
      } else {
        const v = Math.max(6, this.v * 1.15);
        const R = Math.max(7, (v * v) / 16);
        this.addChannel(step, this.bankedTurn(t, R, this.rng.sign() * this.rng.float(50, 110) * DEG, p, v), rails, { kind: 'rails', material: 'metal', feature: 'THE RAILS' });
      }
      this.addChannel(step, B.straight(t, 4, p), makeProfile('u', { w: 2.8, h: 1.5, rf: 0.5 }), { kind: 'rails', profileB: makeProfile('u', { w: 2.8, h: 1.05, rf: 0.5 }) });
      return step;
    });
  }

  f_boost() {
    return this.attempt(() => {
      const step = this.begin('boost');
      const L = this.rng.float(10, 15);
      const sp = this.rng.float(9, 12);
      this.addChannel(step, B.straight(step.turtle, L, this.cruise()), this.profileFor('std'), { kind: 'boost', boost: sp, boostRange: [0.15, 0.85], feature: 'BOOST STRIP' });
      step.v1 = Math.max(step.v1, sp * 0.9);
      return step;
    });
  }

  // ---- the tumbler: a big glass drum turning on a downhill axis, vanes
  // inside that scoop marbles up and drop them (track/tumbler.js)
  f_tumbler() {
    return this.attempt(() => {
      const step = this.begin('tumbler');
      const t = step.turtle;
      const rng = this.rng;
      const lead = this.addChannel(step, B.straight(t, 3, -4 * DEG), this.profileFor('std'), { kind: 'tumbler' });
      const e = t.frame();
      const R = rng.float(2.4, 2.8);
      const L = rng.float(8, 10.5);
      const tilt = rng.float(1.5, 3) * DEG;
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const T = [hx * Math.cos(tilt), -Math.sin(tilt), hz * Math.cos(tilt)];
      const V = [hx * Math.sin(tilt), Math.cos(tilt), hz * Math.sin(tilt)];
      // the axis sits R above the chute's floor, just past its end
      const A = [e.p[0] + V[0] * R + T[0] * 0.15, e.p[1] + V[1] * R + T[1] * 0.15, e.p[2] + V[2] * R + T[2] * 0.15];
      const tb = new Tumbler(A, T, V, { R, L, vanes: 4, vh: 0.82, w: rng.sign() * rng.float(1.25, 1.6), mouthIn: lead.profile.w / 2 + 0.08, mouthOut: 4.3 / 2, color: this.nextColor() });
      step.route.push(tb);
      step.g1 += tb.len;
      for (let a = 0; a <= L + 0.01; a += 1.2) {
        const q = tb._world(a, 0, 0);
        step.spheres.push(q[0], q[1], q[2], R + 0.7, step.g1 - tb.len + a);
      }
      // out of the far end's wide mouth, into a chute that narrows to the
      // usual width (a marble rocking at the bottom still finds the way out)
      const b0 = tb._world(L + 0.12, 0, -R);
      const et = new Turtle(b0[0], b0[1], b0[2], t.yaw, -tilt);
      const wide = makeProfile('u', { w: 4.3, h: 1.5, rf: 0.7 });
      const out = new Channel(B.straight(et, 5.5, -7 * DEG), wide, { kind: 'tumbler', color: this.curColor, profileB: makeProfile('u', { w: 2.8, h: 1.45, rf: 0.5 }), blend: (x) => smoothstep(Math.min(1, x * 1.4)) });
      step.route.push(out);
      this.channelSpheres(out, step.g1, step.spheres, {});
      step.g1 += out.len;
      step.turtle = et;
      step.v1 = 4;
      step.joint = 8;
      return step;
    }, 6);
  }

  // ---- the knockout: a boxing glove in a glass tunnel (track/obstacles.js)
  // punches back up it on its own clock; whoever is in the way flies back
  f_kickback() {
    return this.attempt(() => {
      const step = this.begin('kickback');
      const t = step.turtle;
      const rng = this.rng;
      // (a honeycomb tunnel is a hexagon, lower for its width: wider, so the
      // glove still hangs clear over the biggest marble)
      const box = makeProfile('box', { w: this.opts.honey ? 3.4 : 2.8, h: 2.7, rf: 0.5 });
      // a steep glass tunnel down (anyone punched flies back up it), a
      // flatter stretch where the glove hangs, and out
      this.addChannel(step, B.straight(t, 11, -13 * DEG), box, { kind: 'kickback', material: 'glass', feature: 'THE KNOCKOUT' });
      const zone = this.addChannel(step, B.straight(t, 4.6, -3 * DEG), box, { kind: 'kickback', material: 'glass', feature: 'THE KNOCKOUT' });
      step.extras.push(new Kickback(zone.frameAtS(zone.len - 1.6), zone.profile, { period: rng.float(1.8, 2.5), phase: rng.float(0, 3) }));
      this.addChannel(step, B.straight(t, 3.5, -7 * DEG), this.profileFor('std'), { kind: 'kickback' });
      step.v1 = Math.min(step.v1, 6);
      return step;
    });
  }

  // ---- the whirlpool: a turning dish with one gap in its rim (track/
  // obstacles.js): ride round until you're at the gap as it comes by, then
  // off its edge into a funnel below
  f_whirlpool() {
    return this.attempt(() => {
      const step = this.begin('whirlpool');
      const t = step.turtle;
      const rng = this.rng;
      this.addChannel(step, B.straight(t, 3, -4 * DEG), this.profileFor('std'), { kind: 'whirlpool' });
      const e = t.frame();
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const R = rng.float(4.4, 5.2), k = 0.17;
      const w = rng.sign() * rng.float(1.0, 1.35);
      const dir = Math.sign(w);
      // the chute drops marbles just short of the middle
      const cx = e.p[0] + hx * 1.2, cz = e.p[2] + hz * 1.2;
      const cy = e.p[1] - 1.6 - k * R;
      // the far side (straight on from the chute) gets the splash guard;
      // the gap is off to one side, well clear of it and of the chute
      const af = Math.atan2(hz, hx);
      const off = rng.float(1.45, 2.1);
      // (the funnel goes on the side nearer the middle of the course)
      const sideD = (sd) => Math.hypot(cx + Math.cos(af + sd * off) * 9, cz + Math.sin(af + sd * off) * 9);
      const gapA = af + (sideD(1) < sideD(-1) ? 1 : -1) * off;
      const wp = new Whirlpool(cx, cy, cz, { R, k, w, gapA, gapW: 4.0, guardA: af, guardHalf: 0.8, guardH: 3.4, color: this.nextColor() });
      const gIn = new Gap(e.p.slice(), [cx, cy + k * R, cz], { kind: 'whirlpool', feature: 'THE WHIRLPOOL', below: 3.5, radius: 2.2, above: 1.5 });
      step.route.push(gIn);
      step.g1 += gIn.len;
      step.route.push(wp);
      step.g1 += wp.len;
      this.cylinderSpheres(cx, cz, R + 0.7, cy - 0.6, cy + 3.6, step.g1 - wp.len / 2, step.spheres);
      // off the edge at the gap, down into a funnel that reaches in under
      // the dish (its rim just below the dish's floor)
      const Rc = 3.6, depthC = 1.6, rimC = 1.0;
      const ca = gapA + dir * 0.15, cd = R + 1.6;
      const fx = cx + Math.cos(ca) * cd, fz = cz + Math.sin(ca) * cd;
      const fy = cy - 0.3 - rimC - depthC;
      const fun = new Revolution(fx, fy, fz, { kind: 'catcher', R: Rc, depth: depthC, rimH: rimC, hole: 1.25, pipe: 1.0, turns: 0.6 }, { color: this.nextColor(), crrMul: 3, glassRim: true });
      const edge = [cx + Math.cos(gapA) * R, cy, cz + Math.sin(gapA) * R];
      const gOut = new Gap(edge, [fx, fy + depthC, fz], { kind: 'whirlpool', below: 4, radius: Rc + 1, above: 1.5 });
      step.route.push(gOut);
      step.g1 += gOut.len;
      step.route.push(fun);
      step.g1 += fun.len;
      this.cylinderSpheres(fx, fz, Rc + 0.6, fy - 1, fy + depthC + rimC + 0.3, step.g1 - fun.len, step.spheres);
      const yaw = Math.atan2(-fx, -fz) + rng.float(-0.9, 0.9);
      const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
      const et = new Turtle(fx - ehx * 1.37, fy - 1.0, fz - ehz * 1.37, yaw, -89.5 * DEG);
      const elbow = new Channel(B.straight(et, 12, -6 * DEG), makeProfile('tube', { w: 2.6 }), { kind: 'whirlpool', material: 'glass', color: this.curColor });
      step.route.push(elbow);
      this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
      step.g1 += elbow.len;
      step.exitJoint = 11; // the elbow curls back near itself
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = 14;
      return step;
    }, 8);
  }

  // ---- the seesaw: a plank tipping on its own clock (track/obstacles.js)
  f_seesaw() {
    return this.attempt(() => {
      const step = this.begin('seesaw');
      const t = step.turtle;
      const rng = this.rng;
      // a long straight in, so riders come off a turn's wall and line up
      this.addChannel(step, B.straight(t, 6, -3 * DEG), this.profileFor('std'), { kind: 'seesaw' });
      const e = t.frame();
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const half = 5.5, tilt = rng.float(9, 11) * DEG, lipH = 1.4;
      const prof = makeProfile('u', { w: 3.6, h: 1.8, rf: 0.5 });
      // the near end's lip, at its highest, just under and beyond the
      // chute's end: marbles fly in over it
      const yNear = e.p[1] - lipH - 0.3;
      const Py = yNear - half * Math.sin(tilt);
      const along = 0.4 + half * Math.cos(tilt);
      const P = [e.p[0] + hx * along, Py, e.p[2] + hz * along];
      const ss = new Seesaw(P, hx, hz, prof, { half, tilt, lipH, swing: 0.85, phase: rng.float(0, 6), color: this.nextColor() });
      const nearEnd = [e.p[0] + hx * 0.4, yNear, e.p[2] + hz * 0.4];
      const g1 = new Gap(e.p.slice(), nearEnd, { kind: 'seesaw', feature: 'THE SEESAW', below: 4.5, radius: 2, above: 1.2 });
      step.route.push(g1);
      step.g1 += g1.len;
      step.route.push(ss);
      step.g1 += ss.len;
      for (let a = -half - 0.4; a <= half + 0.4; a += 1.1)
        for (const yy of [-1.6, 0.4, 2.2]) step.spheres.push(P[0] + hx * a, Py + yy, P[2] + hz * a, 1.8, step.g1 - ss.len + a + half);
      // off the far end, at its lowest, into a wide catcher
      const tipA = half * Math.cos(tilt), tipY = Py - half * Math.sin(tilt);
      const ct = new Turtle(P[0] + hx * (tipA + 0.4), tipY - 1.1, P[2] + hz * (tipA + 0.4), t.yaw, -6 * DEG);
      const g2 = new Gap([P[0] + hx * tipA, tipY, P[2] + hz * tipA], [ct.x, ct.y, ct.z], { kind: 'seesaw', below: 3, radius: 2, above: 2.5 });
      step.route.push(g2);
      step.g1 += g2.len;
      const std = this.profileFor('std');
      const c1 = new Channel(B.straight(ct, 8, -6 * DEG), makeProfile('u', { w: 4.3, h: 1.9, rf: 0.5 }), { kind: 'seesaw', color: this.curColor, profileB: std, blend: (x) => smoothstep(Math.max(0, Math.min(1, x * 1.8 - 0.7))) });
      step.route.push(c1);
      this.channelSpheres(c1, step.g1, step.spheres, {});
      // a glass board over the catcher's far end, like a door's lintel: the
      // rolling ones go under it, anyone still flying hits it and drops in
      const fe = c1.frameAtS(c1.len * 0.62);
      const lint = new Gate({ ...fe, px: fe.px + fe.bx * 1.75, py: fe.py + fe.by * 1.75, pz: fe.pz + fe.bz * 1.75 }, 4.6, 2.8);
      lint.kind = 'backboard';
      step.extras.push(lint);
      // room above the catcher for anyone flung off the tipping end
      for (let a = 0; a <= 6; a += 1.5) step.spheres.push(ct.x - hx * 6 + hx * a, ct.y + 2.4, ct.z - hz * 6 + hz * a, 1.6, step.g1);
      step.g1 += c1.len;
      step.turtle = ct;
      step.v1 = 5;
      step.joint = 10;
      return step;
    }, 8);
  }

  // ---- the cannon: a hopper drops marbles into its breech; on its own
  // clock it fires whoever is there in an arc into a big catcher
  f_cannon() {
    return this.attempt(() => {
      const step = this.begin('cannon');
      const t = step.turtle;
      const rng = this.rng;
      // it throws a long way: aim it at the middle of the course first
      let turnBy = Math.atan2(-t.x, -t.z) - t.yaw + rng.float(-0.4, 0.4);
      turnBy = Math.max(-1.9, Math.min(1.9, Math.atan2(Math.sin(turnBy), Math.cos(turnBy))));
      if (Math.abs(turnBy) > 0.2) this.addChannel(step, B.turn(t, rng.float(5, 7), turnBy, -4 * DEG), this.profileFor('std'), { kind: 'cannon' });
      this.addChannel(step, B.straight(t, 2.5, -4 * DEG), this.profileFor('std'), { kind: 'cannon' });
      // a glass tube dives into the hopper, narrowing to the hopper's width
      const Rb = 0.86;
      const feed = this.addChannel(step, B.dive(t, 4.5, -58 * DEG, -58 * DEG, 0.55, 0.0), this.profileFor('tube'), { kind: 'cannon', material: 'glass', feature: 'THE CANNON', profileB: makeProfile('tube', { w: 1.6 }), blend: (x) => smoothstep(Math.max(0, Math.min(1, x * 2 - 0.8))) });
      feed.slow = true; // the queue for the cannon backs up into it
      const e = t.frame();
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const elev = 34 * DEG;
      const D = [hx * Math.cos(elev), Math.sin(elev), hz * Math.cos(elev)];
      const Bn = [-hx * Math.sin(elev), Math.cos(elev), -hz * Math.sin(elev)];
      // where the marbles land in the hopper, and the breech below it
      const land = [e.p[0] + e.t[0] * 1.6, e.p[1] + e.t[1] * 1.6, e.p[2] + e.t[2] * 1.6];
      const B0 = [land[0] - D[0] * 1.0, land[1] - D[1] * 1.0, land[2] - D[2] * 1.0];
      const gIn = new Gap(e.p.slice(), land, { kind: 'cannon', feature: 'THE CANNON', below: 2.5, radius: 1.6, above: 1.2 });
      step.route.push(gIn);
      step.g1 += gIn.len;
      const ht = new Turtle(B0[0], B0[1], B0[2], t.yaw, elev);
      const hopper = new Channel(B.straight(ht, 2.2, elev), makeProfile('u', { w: Rb * 2, h: 2.6, rf: 0.5 }), { kind: 'cannon', material: 'metal', color: this.curColor, feature: 'THE CANNON' });
      hopper.slow = true; // waiting for the bang
      step.route.push(hopper);
      this.channelSpheres(hopper, step.g1, step.spheres, { air: false });
      step.g1 += hopper.len;
      const barrel = new Channel(B.straight(ht, 2.4, elev), makeProfile('tube', { w: Rb * 2 }), { kind: 'cannon', material: 'metal', color: this.curColor, feature: 'THE CANNON' });
      barrel.hidden = true; // the cannon's body is drawn round it (track view)
      step.route.push(barrel);
      this.channelSpheres(barrel, step.g1, step.spheres, { air: false });
      step.g1 += barrel.len;
      const piston = new CannonPiston(B0, D, Bn, Rb, { period: rng.float(1.5, 2.0), phase: rng.float(0, 3), stroke: 0.72, fireT: 0.06, barrelEnd: hopper.len + barrel.len, vMax: 12.5 });
      piston.hopperLen = hopper.len;
      piston.barrelLen = barrel.len;
      piston.color = this.curColor;
      step.extras.push(piston);
      // the arc: muzzle speeds of about 3.5 to 12.5 (scratch/cannonsim.mjs,
      // catrace.mjs: a lone marble ~10, the last of a queue less), 5 below:
      // a big catcher from just short of the slowest landing, a tall glass
      // backboard over its far rim for the fastest
      const fm = barrel.frameAtS(barrel.len);
      const M = [fm.px + fm.bx * Rb, fm.py + fm.by * Rb, fm.pz + fm.bz * Rb];
      const drop = 5;
      const land2 = (v) => {
        const a = 7 / (v * v * Math.cos(elev) ** 2), b = Math.tan(elev);
        return (b + Math.sqrt(b * b + 4 * a * drop)) / (2 * a);
      };
      const R = 4.6;
      // its near rim just past the muzzle (a dribble still drops in), the
      // backboard over the far rim (the hardest shots hit it and fall in)
      const dc = R + 0.3;
      // a tall glass rim (landings knock others about), its top still well
      // under the muzzle
      const depth = 1.8, rimH = 3.4;
      const cx = M[0] + hx * dc, cz = M[2] + hz * dc;
      const cy = M[1] - drop - depth;
      const cat = new Revolution(cx, cy, cz, { kind: 'catcher', R, depth, rimH, hole: 1.25, pipe: 1.0, turns: 0.6 }, { color: this.nextColor(), crrMul: 3, glassRim: true });
      const rimTop = cy + depth + rimH;
      const bf = { px: cx + hx * (R - 0.05), py: rimTop - 0.6, pz: cz + hz * (R - 0.05), tx: -hx, ty: 0, tz: -hz, nx: -Math.cos(t.yaw), ny: 0, nz: Math.sin(t.yaw), bx: 0, by: 1, bz: 0, s: 0 };
      const board = new Gate(bf, R * 1.6, 7.5);
      board.kind = 'backboard';
      step.extras.push(board);
      // (the flight counts all the way over the catcher to the backboard)
      const gOut = new Gap(M, [cx + hx * R, rimTop, cz + hz * R], { kind: 'cannon', feature: 'THE CANNON', below: drop + 4, radius: R + 1, above: 6 });
      step.route.push(gOut);
      step.g1 += gOut.len;
      step.route.push(cat);
      step.g1 += cat.len;
      // the flight: room along the arcs from the muzzle to the catcher
      for (const v of [7, 12.5]) {
        const xl = Math.min(land2(v), dc + R);
        for (let x = 0.8; x <= xl; x += 1.4) {
          const yv = x * Math.tan(elev) - (7 * x * x) / (v * v * Math.cos(elev) ** 2);
          step.spheres.push(M[0] + hx * x, M[1] + yv, M[2] + hz * x, 1.3, step.g1 - cat.len);
        }
      }
      this.cylinderSpheres(cx, cz, R + 0.6, cy - 1, rimTop + 4.8, step.g1 - cat.len, step.spheres);
      // out of the catcher's pipe, back toward the middle
      const yaw = Math.atan2(-cx, -cz) + rng.float(-0.9, 0.9);
      const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
      const et = new Turtle(cx - ehx * 1.37, cy - 1.0, cz - ehz * 1.37, yaw, -89.5 * DEG);
      const elbow = new Channel(B.straight(et, 12, -6 * DEG), makeProfile('tube', { w: 2.6 }), { kind: 'cannon', material: 'glass', color: this.curColor });
      step.route.push(elbow);
      this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
      step.g1 += elbow.len;
      step.exitJoint = 11; // the elbow curls back near itself
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = 18;
      return step;
    }, 8);
  }

  // ---- the trampolines: a tall glass box of bobbing bouncy pads (track/
  // obstacles.js); a sloping floor under them takes everyone out the front
  f_trampoline() {
    return this.attempt(() => {
      const step = this.begin('trampoline');
      const t = step.turtle;
      const rng = this.rng;
      this.addChannel(step, B.straight(t, 3, -3 * DEG), this.profileFor('std'), { kind: 'trampoline' });
      const e = t.frame();
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const L = 10, W = 3.6, H = 6.5, inY = 3.5;
      // the chute comes in through a window in the back wall, low enough that
      // even the fast ones meet a pad (the window is a one-way flap)
      const O = [e.p[0] + hx * 0.2, e.p[1] - inY, e.p[2] + hz * 0.2];
      const tr = new Trampolines(O, hx, hz, { L, W, H, win: [inY - 0.35, inY + 1.9, 1.6], phases: [rng.float(0, 1), rng.float(0, 1), rng.float(0, 1)], color: this.nextColor() });
      const gIn = new Gap(e.p.slice(), tr._world(1.8, 0, 2.6), { kind: 'trampoline', feature: 'THE TRAMPOLINES', below: 5, radius: 2.5, above: 3 });
      step.route.push(gIn);
      step.g1 += gIn.len;
      step.route.push(tr);
      step.g1 += tr.len;
      for (let a = 0; a <= L + 0.01; a += 1.2)
        for (const y of [0.5, 2.2, 3.9, 5.6]) step.spheres.push(...tr._world(a, 0, tr.floorY(a) + y), 2.0, step.g1 - tr.len + a);
      // out of the front, at the bottom
      const q = tr._world(L, 0, tr.floorY(L));
      const et = new Turtle(q[0], q[1], q[2], t.yaw, -6 * DEG);
      const out = new Channel(B.straight(et, 5, -6 * DEG), this.profileFor('std'), { kind: 'trampoline', color: this.curColor });
      step.route.push(out);
      this.channelSpheres(out, step.g1, step.spheres, {});
      step.g1 += out.len;
      step.turtle = et;
      step.v1 = 5;
      step.joint = 10;
      return step;
    }, 8);
  }

  // ---- the red light: a wide pen with doors under a traffic light that
  // runs on its own clock. Whoever arrives on red waits; on green the doors
  // drop one at a time in a random order. The Race runs it (race.js _hold).
  f_regroup() {
    return this.attempt(() => {
      const step = this.begin('regroup');
      const t = step.turtle;
      const N = this.racers;
      const cols = Math.min(6, Math.max(3, Math.ceil(N / 3)));
      const rows = Math.ceil(N / cols);
      const Wt = cols * 1.38 + 0.6;
      const La = rows * 1.5 + 3.2;
      const pitch = -5 * DEG;
      const narrow = makeProfile('u', { w: 2.8, h: 2.0, rf: 0.5 });
      const wide = makeProfile('u', { w: Wt, h: 2.0, rf: 0.5 });
      const blend = (x) => x * x * (3 - 2 * x);
      this.addChannel(step, B.straight(t, 5, pitch), narrow, { kind: 'regroup', profileB: wide, blend });
      const pen = this.addChannel(step, B.straight(t, La, pitch), wide, { kind: 'regroup', feature: 'RED LIGHT' });
      // everyone leaves from a standstill
      step.v1 = 2.5;
      this.addChannel(step, B.straight(t, 5, pitch), wide, { kind: 'regroup', profileB: makeProfile('u', { w: 2.8, h: 1.6, rf: 0.5 }), blend });
      // the gate is split into doors that drop one at a time in a random
      // order: whoever waits behind the first door gets the jump
      const gateLocal = La - 0.7;
      const gf = pen.frameAtS(gateLocal);
      const nDoors = cols >= 4 ? 3 : 2;
      const dw = (Wt - 0.1) / nDoors;
      const gates = [];
      for (let k = 0; k < nDoors; k++) {
        const lat = -(Wt - 0.1) / 2 + dw * (k + 0.5);
        const f = { ...gf, px: gf.px + gf.nx * lat, py: gf.py + gf.ny * lat, pz: gf.pz + gf.nz * lat };
        const g = new Gate(f, dw - 0.03, 2.4); // taller than the walls: a fast arrival can bounce off the pile
        g.kind = 'hold';
        g.light = 'off';
        gates.push(g);
        step.extras.push(g);
      }
      // its light runs on its own clock (race.js _hold)
      step.hold = { gates, pen, gateLocal, red: this.rng.float(5, 7), green: this.rng.float(3.5, 5), offset: this.rng.float(0, 12) };
      return step;
    });
  }

  // wrecking balls swinging across a wide stretch: a whack from the side
  f_hammers() {
    return this.attempt(() => {
      const step = this.begin('hammers');
      const L = this.rng.float(13, 17);
      const w = 4.6;
      const narrow = makeProfile('u', { w: 2.8, h: 1.7, rf: 0.5 });
      const wide = makeProfile('u', { w, h: 1.9, rf: 0.5 });
      const blend = (x) => x * x * (3 - 2 * x);
      // steep: slow marbles keep going after a whack
      const pitch = -this.rng.float(6.5, 8) * DEG;
      this.addChannel(step, B.straight(step.turtle, 3, pitch), narrow, { kind: 'hammers', profileB: wide, blend });
      const ch = this.addChannel(step, B.straight(step.turtle, L, pitch), wide, { kind: 'hammers', feature: 'WRECKING BALLS' });
      this.addChannel(step, B.straight(step.turtle, 3, pitch), wide, { kind: 'hammers', profileB: narrow, blend });
      const n = 2;
      const om = this.rng.float(2.2, 3.0);
      const ph = this.rng.float(0, 6.28);
      for (let k = 0; k < n; k++) {
        const f = ch.frameAtS((L * (k + 0.5)) / n);
        step.extras.push(new Pendulum(f, w, { omega: om, phase: ph + k * 2.1 }));
      }
      // whacks go sideways: the field keeps its speed (a lower guess here
      // sized the next jump's catcher too short)
      return step;
    });
  }

  f_paddles() {
    return this.attempt(() => {
      const step = this.begin('paddles');
      const L = this.rng.float(11, 15);
      const ch = this.addChannel(step, B.straight(step.turtle, L, -this.rng.float(5.5, 7.5) * DEG), makeProfile('u', { w: 2.8, h: 1.7, rf: 0.5 }), { kind: 'paddles', feature: 'WINDMILLS' });
      const n = this.rng.chance(0.6) ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const s = (L * (k + 1)) / (n + 1);
        const f = ch.frameAtS(s);
        step.extras.push(new PaddleWheel(f, 2.65, { omega: this.rng.float(1.6, 2.8), phase: this.rng.float(0, 6.28), n: 4 }));
      }
      step.v1 *= 0.85;
      return step;
    });
  }

  f_bumpers() {
    return this.attempt(() => {
      const step = this.begin('bumpers');
      const p = -this.rng.float(6.5, 8.5) * DEG; // bumpers eat speed: keep it steep
      const Ww = 6.2;
      const wide = makeProfile('u', { w: Ww, h: 1.7, rf: 0.5 });
      const std = makeProfile('u', { w: 2.8, h: 1.05, rf: 0.5 });
      const sm = (x) => x * x * (3 - 2 * x);
      this.addChannel(step, B.straight(step.turtle, 4, p), std, { profileB: wide, blend: sm, kind: 'bumpers', occ: { r: Ww / 2 + 0.6 } });
      const L = this.rng.float(10, 14);
      const mid = this.addChannel(step, B.straight(step.turtle, L, p), wide, { kind: 'bumpers', feature: 'PINBALL ALLEY', occ: { r: Ww / 2 + 0.6 } });
      this.addChannel(step, B.straight(step.turtle, 4, p), wide, { profileB: std, blend: sm, kind: 'bumpers', occ: { r: Ww / 2 + 0.6 } });
      // staggered posts; every gap is either marble-sized or closed
      const posts = [];
      const rows = Math.floor(L / 3.2);
      for (let r = 0; r < rows; r++) {
        const s = 2 + r * 3.2;
        const f = mid.frameAtS(s);
        const lats = r % 2 ? [-1.3, 1.3] : [0];
        for (const lat of lats) {
          posts.push({ x: f.px + f.nx * lat, y: f.py + f.ny * lat, z: f.pz + f.nz * lat, ax: f.bx, ay: f.by, az: f.bz, h: 1.1, r: 0.32 });
        }
      }
      step.extras.push(new Posts(posts, 3.0, { feature: 'PINBALL ALLEY' }));
      step.v1 *= 0.8;
      return step;
    });
  }

  // ---- loop: dive for speed, level out, loop, run out ------------------
  f_loop() {
    return this.attempt(() => {
      const step = this.begin('loop');
      const R = this.rng.float(2.7, 3.3);
      const tube = this.profileFor('tube');
      // A dive that makes the loop even from a slow entry: the slowest test
      // marbles (hollow, bricks) need ~2.3 R of drop; build 3.1 R.
      const L = this.rng.float(24, 32);
      const t = step.turtle;
      let deep = -26 * DEG;
      let fr = null;
      for (let k = 0; k < 8; k++) {
        const probe = t.clone();
        fr = B.dive(probe, L, deep, 0);
        const drop = fr[0].p[1] - fr[fr.length - 1].p[1];
        if (drop >= 3.1 * R) break;
        deep -= 3 * DEG;
        fr = null;
      }
      if (!fr) return null;
      this.addChannel(step, B.dive(t, L, deep, 0), tube, { material: 'glass', kind: 'loop', needsSpeed: true });
      const side = 3.4 * this.rng.sign();
      this.addChannel(step, B.loop(t, R, side), tube, { material: 'glass', kind: 'loop', feature: 'LOOP-THE-LOOP', needsSpeed: true, occ: { r: 1.6, air: false } });
      step.joint = 22; // the loop's exit passes beside its own entry
      this.addChannel(step, B.straight(t, 5, this.cruise()), tube, { material: 'glass', kind: 'loop' });
      return step;
    }, 4);
  }

  // ---- jump: kicker, flight, flared catcher ----------------------------
  f_jump() {
    return this.attempt(() => {
      const step = this.begin('jump');
      const t = step.turtle;
      const std = this.profileFor('std');
      // build speed if needed
      if (this.v < 9) this.addChannel(step, B.dive(t, this.rng.float(10, 14), -this.rng.float(20, 28) * DEG, -6 * DEG), std, { kind: 'jump' });
      const lift = this.rng.float(10, 18) * DEG;
      const kick = this.addChannel(step, B.kicker(t, 3.2, lift), makeProfile('u', { w: 2.8, h: 1.05, rf: 0.5 }), { kind: 'jump', feature: 'BIG AIR', needsSpeed: true });
      const v = step.v1;
      // landing for the speed range of the field
      const a = t.frame();
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const drop = this.rng.float(2.2, 3.4);
      const g = 14;
      const land = (sp) => {
        const vx = sp * Math.cos(lift), vy = sp * Math.sin(lift);
        const tt = (vy + Math.sqrt(vy * vy + 2 * g * drop)) / g;
        return vx * tt;
      };
      const xNear = land(v * 0.72);
      const xFar = land(v * 1.2);
      // the catcher reaches back under the lip: slow marbles just drop in
      const start = 0.35;
      void xNear;
      const catchLen = xFar - start + 5;
      // catcher: wide, deep, gently down, flaring back to standard
      const ct = new Turtle(a.p[0] + hx * start, a.p[1] - drop, a.p[2] + hz * start, t.yaw, -7 * DEG);
      const wide = makeProfile('u', { w: 4.4, h: 1.6, rf: 0.6 });
      const sm = (x) => x * x * (3 - 2 * x);
      const gapStart = [a.p[0], a.p[1], a.p[2]];
      const gap = new Gap(gapStart, [ct.x, ct.y, ct.z], { kind: 'jump', feature: 'BIG AIR' });
      step.route.push(gap);
      step.g1 += gap.len;
      const c1 = new Channel(B.straight(ct, catchLen, -7 * DEG), wide, { kind: 'jump', color: this.curColor });
      step.route.push(c1);
      this.channelSpheres(c1, step.g1, step.spheres, { r: 2.8 });
      step.g1 += c1.len;
      const c2 = new Channel(B.straight(ct, 5, -6 * DEG), wide, { profileB: makeProfile('u', { w: 2.8, h: 1.05, rf: 0.5 }), blend: sm, kind: 'jump', color: this.curColor });
      step.route.push(c2);
      this.channelSpheres(c2, step.g1, step.spheres, {});
      step.g1 += c2.len;
      // flight space must be clear too
      for (let x = 0; x < start; x += 1) {
        const y = a.p[1] + Math.tan(lift) * x * 0.5;
        step.spheres.push(a.p[0] + hx * x, y, a.p[2] + hz * x, 1.6, step.g1 - c1.len - c2.len - 0.1);
      }
      step.turtle = ct;
      step.v1 = Math.max(5, Math.sqrt(v * v + 14 * drop) * 0.85);
      step.joint = 14;
      void kick;
      return step;
    }, 5);
  }

  // ---- funnel: chute over the rim, spiral, pipe, elbow out --------------
  // The chute crosses the (tall) rim, dips inside it, and points a little
  // inward of the tangent, so even fast marbles drop well below the rim
  // before they could reach the far side; a curled lip catches bouncers.
  f_funnel() {
    return this.attempt(() => {
      const step = this.begin('funnel');
      const t = step.turtle;
      const rng = this.rng;
      const R = rng.float(5.4, 7);
      const depth = rng.float(2.8, 3.6);
      const hole = 1.25;
      const K = depth / (1 / hole - 1 / R);
      const yAt = (rho) => K * (1 / hole - 1 / rho); // bowl height above the lip
      this.addChannel(step, B.straight(t, 3, -4 * DEG), this.profileFor('std'), { kind: 'funnel' });
      const chute = this.addChannel(step, B.dive(t, 4.5, -26 * DEG, -14 * DEG, 0.5, 0.3), this.profileFor('std'), { kind: 'funnel' });
      const e = t.frame();
      const side = rng.sign(); // centre to the left (+1) or right (-1)
      const alpha = rng.float(18, 28) * DEG; // how far inward of the tangent
      const nx = e.n[0], nz = e.n[2];
      const nl = Math.hypot(nx, nz) || 1;
      const px = (-side * nx) / nl, pz = (-side * nz) / nl; // toward the centre side
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const rhoE = R - 1.8;
      const cx = e.p[0] + rhoE * (hx * Math.sin(alpha) + px * Math.cos(alpha));
      const cz = e.p[2] + rhoE * (hz * Math.sin(alpha) + pz * Math.cos(alpha));
      // the chute ends 0.6 above the bowl
      const cy = e.p[1] - 0.6 - yAt(rhoE);
      // rim height: the chute floor where it crosses the rim, less clearance
      let yCross = null;
      for (const ch of step.route) {
        const P = ch.path;
        for (let i = 0; i < P.n; i++) {
          const rr = Math.hypot(P.cx[i] - cx, P.cz[i] - cz);
          if (rr <= R + 0.35) { yCross = P.cy[i]; break; }
        }
        if (yCross !== null) break;
      }
      if (yCross === null) return null;
      const rimH = yCross - 0.45 - (cy + depth);
      if (rimH < 2.0) return null;
      const fun = new Revolution(cx, cy, cz, { kind: 'funnel', R, depth, rimH: Math.min(rimH, 3.6), hole, pipe: 1.0, turns: 1.5, lip: 0.7 }, { color: this.nextColor(), feature: 'THE FUNNEL', glassRim: true });
      step.route.push(fun);
      step.g1 += fun.len;
      this.cylinderSpheres(cx, cz, R + 0.7, cy - 1.0, cy + depth + rimH + 0.6, step.g1 - fun.len * 0.5, step.spheres);
      // elbow out of the pipe: straight down, curving out to a free heading
      const yaw = rng.float(0, Math.PI * 2);
      const tubeW = 2.6;
      const startY = cy - 1.0;
      const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
      // at pitch -90 the floor normal points along the heading; put the
      // tube's centre on the pipe axis
      const et = new Turtle(cx - ehx * (tubeW / 2 + 0.07), startY, cz - ehz * (tubeW / 2 + 0.07), yaw, -89.5 * DEG);
      const elbow = new Channel(B.straight(et, 9, -6 * DEG), makeProfile('tube', { w: tubeW }), { kind: 'funnel', material: 'glass', color: this.curColor });
      step.route.push(elbow);
      this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
      step.g1 += elbow.len;
      step.exitJoint = 11; // the elbow curls back near itself
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = fun.len + 14;
      void chute;
      return step;
    }, 10);
  }

  // ---- drop: off the end of a chute into a tall glass silo below ----------
  // The silo's wall comes up to just under the chute, so a marble leaving
  // the chute is already inside it however fast it's going.
  f_drop() {
    return this.attempt(() => {
      const step = this.begin('drop');
      const t = step.turtle;
      const rng = this.rng;
      this.addChannel(step, B.straight(t, 3.5, -2 * DEG), this.profileFor('std'), { kind: 'drop', feature: 'THE DROP' });
      const e = t.frame();
      const R = 4.8;
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const cx = e.p[0] + hx * (R - 1.7), cz = e.p[2] + hz * (R - 1.7);
      const depth = 1.8;
      const H = rng.float(4.5, 7.5); // chute floor down to the silo bowl's rim base
      const cy = e.p[1] - H - depth;
      const rimH = H - 0.5;
      const cat = new Revolution(cx, cy, cz, { kind: 'catcher', R, depth, rimH, hole: 1.25, pipe: 1.0, turns: 0.6 }, { color: this.nextColor(), crrMul: 3, glassRim: true });
      // a tall glass backboard on the far side, above the rim
      const rimTop = cy + depth + rimH;
      const bf = { px: cx + hx * (R - 0.05), py: rimTop - 0.6, pz: cz + hz * (R - 0.05), tx: -hx, ty: 0, tz: -hz, nx: -Math.cos(t.yaw), ny: 0, nz: Math.sin(t.yaw), bx: 0, by: 1, bz: 0, s: 0 };
      const board = new Gate(bf, R * 1.5, 3.2);
      board.kind = 'backboard';
      step.extras.push(board);
      const gap = new Gap(e.p.slice(), [cx, cy + depth, cz], { kind: 'drop', feature: 'THE DROP', below: H + 6, radius: R + 1, above: 3 });
      step.route.push(gap);
      step.g1 += gap.len;
      step.route.push(cat);
      step.g1 += cat.len;
      this.cylinderSpheres(cx, cz, R + 0.6, cy - 1, cy + depth + rimH + 0.3, step.g1 - cat.len, step.spheres);
      const yaw = t.yaw + rng.float(-1.4, 1.4);
      const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
      const et = new Turtle(cx - ehx * 1.37, cy - 1.0, cz - ehz * 1.37, yaw, -89.5 * DEG);
      const elbow = new Channel(B.straight(et, 9, -6 * DEG), makeProfile('tube', { w: 2.6 }), { kind: 'drop', material: 'glass', color: this.curColor });
      step.route.push(elbow);
      this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
      step.g1 += elbow.len;
      step.exitJoint = 11; // the elbow curls back near itself
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = 18;
      return step;
    }, 8);
  }

  // ---- slime: off the end of a chute into a tall glass tank of slime -------
  // (track/slime.js). Like the drop, the tank's wall comes up to just under
  // the chute, with a glass backboard beyond it for the fast ones.
  f_slime() {
    return this.attempt(() => {
      const step = this.begin('slime');
      const t = step.turtle;
      const rng = this.rng;
      this.addChannel(step, B.straight(t, 3.5, -2 * DEG), this.profileFor('std'), { kind: 'slime', feature: 'SLIME TANK' });
      const e = t.frame();
      const R = rng.float(2.7, 3.1);
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const cx = e.p[0] + hx * (R - 1.3), cz = e.p[2] + hz * (R - 1.3);
      const depth = 1.3;
      const H = rng.float(5.8, 7.4); // chute floor down to the bowl's rim
      const cy = e.p[1] - H - depth;
      const rimH = H - 0.5;
      // slime most of the way up, leaving a drop to splash in from
      const fill = depth + rimH * rng.float(0.5, 0.62);
      // the sleeve's opening faces the chute
      const openAng = Math.atan2(e.p[2] - cz, e.p[0] - cx);
      const tank = new SlimeTank(cx, cy, cz, { R, depth, rimH, hole: 1.25, pipe: 1.0, turns: 0.6, fill, sleeveH: 3.4, openAng, openHalf: 0.62 }, { color: this.nextColor(), seed: rng.int(1, 2 ** 30), feature: 'SLIME TANK' });
      const rimTop = cy + depth + rimH;
      const gap = new Gap(e.p.slice(), [cx, rimTop, cz], { kind: 'slime', feature: 'SLIME TANK', below: H + 6, radius: R + 1, above: 3 });
      step.route.push(gap);
      step.g1 += gap.len;
      step.route.push(tank);
      step.g1 += tank.len;
      // the tank and the air above it (marbles fly in over the rim, to the backboard)
      this.cylinderSpheres(cx, cz, R + 0.6, cy - 1, rimTop + 3.8, step.g1 - tank.len, step.spheres);
      const yaw = t.yaw + rng.float(-1.4, 1.4);
      const ehx = Math.sin(yaw), ehz = Math.cos(yaw);
      const et = new Turtle(cx - ehx * 1.37, cy - 1.0, cz - ehz * 1.37, yaw, -89.5 * DEG);
      const elbow = new Channel(B.straight(et, 9, -6 * DEG), makeProfile('tube', { w: 2.6 }), { kind: 'slime', material: 'glass', color: this.curColor });
      step.route.push(elbow);
      this.channelSpheres(elbow, step.g1, step.spheres, { air: false });
      step.g1 += elbow.len;
      step.exitJoint = 11; // the elbow curls back near itself
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = 18;
      return step;
    }, 8);
  }

  // ---- board: the playfield (track/board.js). A wide, gently tilted board
  // with tunnels under it and things scattered on it; each one is laid out
  // fresh - its style picks what's on it.
  f_board() {
    return this.attempt(() => {
      const step = this.begin('board');
      const t = step.turtle;
      const rng = this.rng;
      const ang = rng.float(11, 15) * DEG;
      this.addChannel(step, B.straight(t, 2, -3 * DEG), this.profileFor('std'), { kind: 'board' });
      this.addChannel(step, B.dive(t, 3.5, -ang * 0.6, -ang, 0.7, 0.01), this.profileFor('std'), { kind: 'board' });
      const e = t.frame();
      const W = rng.float(7.2, 8.8);
      const len = rng.float(12.5, 15.5);
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const D = [hx * Math.cos(ang), -Math.sin(ang), hz * Math.cos(ang)];
      const L = [-Math.cos(t.yaw), 0, Math.sin(t.yaw)];
      const Nn = [L[1] * D[2] - L[2] * D[1], L[2] * D[0] - L[0] * D[2], L[0] * D[1] - L[1] * D[0]];
      const O = [e.p[0], e.p[1], e.p[2]];
      const style = rng.weighted({ pins: 3, posts: 2, wedges: 2, mixed: 4, waves: 2, ramps: 2 });
      const funnelStart = len - 3.4;
      const local = (P) => [(P[0] - O[0]) * D[0] + (P[1] - O[1]) * D[1] + (P[2] - O[2]) * D[2], (P[0] - O[0]) * L[0] + (P[1] - O[1]) * L[1] + (P[2] - O[2]) * L[2], (P[0] - O[0]) * Nn[0] + (P[1] - O[1]) * Nn[1] + (P[2] - O[2]) * Nn[2]];
      const world = (d, l, n) => [O[0] + D[0] * d + L[0] * l + Nn[0] * n, O[1] + D[1] * d + L[1] * l + Nn[1] * n, O[2] + D[2] * d + L[2] * l + Nn[2] * n];
      // tunnels: in through a hole, down, along under the board, and up
      // through another hole further down, launched forward
      const holes = [];
      const ducts = [];
      const tubeW = 1.6;
      // open boards get two tunnels; busy ones one (room for the obstacles)
      const nTun = style === 'waves' || style === 'ramps' ? 2 : rng.chance(0.25) ? 2 : 1;
      for (let k = 0; k < nTun * 8 && ducts.length < nTun; k++) {
        const d0 = rng.float(2.6, len * 0.38);
        const l0 = rng.float(-W * 0.3, W * 0.3); // where the marbles come down
        if (holes.some((h) => Math.hypot(h.d - d0, h.l - l0) < 2.6)) continue;
        // in at a slant (a marble slides in rather than crashing down)
        const P0 = world(d0, l0, 0);
        const inP = -70 * DEG;
        const fb = new Turtle(P0[0], P0[1], P0[2], t.yaw, inP).frame().b;
        const off = tubeW / 2 + 0.07;
        const tt = new Turtle(P0[0] - fb[0] * off, P0[1] - fb[1] * off, P0[2] - fb[2] * off, t.yaw, inP);
        const frames = [];
        tt.run(0.6, {}, frames);
        const pa = tt.pitch;
        tt.run(2.0, { pitchAt: (u) => pa + (-ang - pa) * smoother(u) }, frames, true);
        tt.run(rng.float(0.8, 2.2), {}, frames, true);
        const pb = tt.pitch;
        // and out at 45 degrees, thrown forward past its hole
        const up = 45 * DEG;
        tt.run(1.8, { pitchAt: (u) => pb + (up - pb) * smoother(u) }, frames, true);
        // carry on up until the tube's middle meets the board
        const f = tt.frame();
        const A = [f.p[0] + f.b[0] * (tubeW / 2 + 0.07), f.p[1] + f.b[1] * (tubeW / 2 + 0.07), f.p[2] + f.b[2] * (tubeW / 2 + 0.07)]; // b: the floor's normal
        const nA = local(A)[2];
        const tN = f.t[0] * Nn[0] + f.t[1] * Nn[1] + f.t[2] * Nn[2];
        const more = -nA / Math.max(0.2, tN);
        if (more < 0.2 || more > 3) continue;
        tt.run(more, {}, frames, true);
        const f2 = tt.frame();
        const A2 = [f2.p[0] + f2.b[0] * (tubeW / 2 + 0.07), f2.p[1] + f2.b[1] * (tubeW / 2 + 0.07), f2.p[2] + f2.b[2] * (tubeW / 2 + 0.07)];
        const [d1, l1] = local(A2);
        if (d1 > funnelStart - 0.9 || Math.abs(l1) > W / 2 - 1.1) continue;
        if (holes.some((h) => Math.hypot(h.d - d1, h.l - l1) < 2.6)) continue;
        // oval holes: the slanted tubes meet the board in ovals
        // the way in sits inside the tube's mouth (so anything that drops
        // in is in the tube); the way out is a trapdoor (board.js)
        holes.push({ d: d0, l: l0, R: 0.78, Rd: 0.82, exit: false }, { d: d1, l: l1, R: 0.95, Rd: 1.15, exit: true });
        ducts.push(new TunnelTube(frames, makeProfile('tube', { w: tubeW }), { material: 'glass', color: this.curColor }));
      }
      // the floor: wavy on a 'waves' board, sometimes gently on others
      const wave = style === 'waves' ? { a: rng.float(0.13, 0.2), k: (Math.PI * 2) / rng.float(2.6, 3.4), ph: rng.float(0, 6.28), ph2: rng.float(0, 6.28) } : rng.chance(0.3) ? { a: rng.float(0.05, 0.09), k: (Math.PI * 2) / rng.float(2.8, 3.6), ph: rng.float(0, 6.28), ph2: rng.float(0, 6.28) } : null;
      // little kicker ramps
      const ramps = [];
      const nRamp = style === 'ramps' ? rng.int(2, 3) : style === 'mixed' && rng.chance(0.5) ? 1 : 0;
      for (let k = 0; k < nRamp * 12 && ramps.length < nRamp; k++) {
        const r = { d0: rng.float(3.0, funnelStart - 3.5), l: rng.float(-W / 2 + 1.6, W / 2 - 1.6), w: rng.float(1.6, 2.6), len: 1.3, h: rng.float(0.28, 0.42) };
        if (ramps.some((q) => Math.abs(q.d0 - r.d0) < 2.6 && Math.abs(q.l - r.l) < (q.w + r.w) / 2 + 1.4)) continue;
        // not on top of a hole (landing in one off a ramp is fine)
        if (holes.some((h) => h.d > r.d0 - (h.Rd || h.R) - 0.3 && h.d < r.d0 + r.len + (h.Rd || h.R) + 0.3 && Math.abs(h.l - r.l) < r.w / 2 + h.R + 0.2)) continue;
        ramps.push(r);
      }
      // things on the board, kept clear of each other, the walls, the holes
      // and the ramps (no gap narrow enough to trap a marble)
      const items = [];
      const want = { pins: 16, posts: 6, wedges: 5, mixed: 9, waves: 4, ramps: 5 }[style];
      const kinds = { pins: { pin: 1 }, posts: { post: 1 }, wedges: { wedge: 3, pin: 1 }, mixed: { pin: 2, post: 1.2, wedge: 1 }, waves: { post: 1, pin: 1 }, ramps: { pin: 1, post: 1 } }[style];
      const clear = 1.42; // the biggest marble's width, and a little
      for (let k = 0; k < want * 12 && items.length < want; k++) {
        const kind = rng.weighted(kinds);
        const it = { kind, d: rng.float(2.4, funnelStart - 1.1), l: rng.float(-W / 2 + 0.3, W / 2 - 0.3), r: kind === 'pin' ? 0.13 : kind === 'post' ? rng.float(0.38, 0.55) : 0 };
        if (kind === 'wedge') {
          // a wedge pointing uphill (splits the flow), turned a little
          const bw = rng.float(1.0, 1.5), bd = rng.float(0.9, 1.25), rot = rng.float(-0.45, 0.45);
          const raw = [[-bd * 0.55, 0], [bd * 0.45, -bw / 2], [bd * 0.45, bw / 2]];
          const c = Math.cos(rot), sn = Math.sin(rot);
          let pts = raw.map(([a, b]) => [it.d + a * c - b * sn, it.l + a * sn + b * c]);
          // counter-clockwise in (d, l)
          const area = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) - (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1]);
          if (area < 0) pts = [pts[0], pts[2], pts[1]];
          it.pts = pts;
          it.r = Math.max(...pts.map(([a, b]) => Math.hypot(a - it.d, b - it.l)));
          it.rot = rot; it.bw = bw; it.bd = bd;
        }
        // to the walls: a marble's room, or none (a wedge too near a wall
        // moves right up against it: a deflector)
        let wallGap = W / 2 - Math.abs(it.l) - it.r;
        if (it.kind === 'wedge' && wallGap < clear) {
          const sh = Math.sign(it.l || 1) * (wallGap + 0.04);
          it.l += sh;
          it.pts = it.pts.map(([a, b]) => [a, b + sh]);
          wallGap = -0.04;
        }
        if (wallGap < clear && wallGap > 0.02) continue;
        if (wallGap <= 0.02 && it.kind === 'post') continue;
        if (items.some((q) => Math.hypot(q.d - it.d, q.l - it.l) - q.r - it.r < clear)) continue;
        // right by a hole is fine (a marble there just drops in); not over
        // a trapdoor, where marbles pop out
        if (holes.some((h) => Math.hypot(h.d - it.d, h.l - it.l) - (h.Rd || h.R) - it.r < (h.exit ? 0.35 : 0.25))) continue;
        if (ramps.some((r) => it.d > r.d0 - 1.8 && it.d < r.d0 + r.len + 2.0 && Math.abs(it.l - r.l) < r.w / 2 + it.r + 1.2)) continue;
        items.push(it);
      }
      const bd = new Board(O, D, L, Nn, { W, len, color: this.nextColor(), style, wave, ramps, holes, items });
      step.route.push(bd);
      step.g1 += bd.len;
      for (const dct of ducts) {
        step.extras.push(dct);
        this.channelSpheres(dct, step.g1 - bd.len * 0.5, step.spheres, { air: false });
      }
      for (let d = 1; d <= len; d += 1.0)
        for (let l = -W / 2; l <= W / 2; l += 1.2) {
          const q = bd._world(d, l, 0.8);
          step.spheres.push(q[0], q[1], q[2], 1.1, step.g1 - bd.len + d);
          const q2 = bd._world(d, l, 2.1);
          step.spheres.push(q2[0], q2[1], q2[2], 0.9, step.g1 - bd.len + d);
        }
      const ex = bd._world(len, 0, 0);
      const et = new Turtle(ex[0], ex[1], ex[2], t.yaw, -ang);
      const out = new Channel(B.straight(et, 5, -6 * DEG), makeProfile('u', { w: 2.8, h: 1.5, rf: 0.5 }), { kind: 'board', color: this.curColor });
      step.route.push(out);
      this.channelSpheres(out, step.g1, step.spheres, {});
      step.g1 += out.len;
      step.turtle = et;
      step.v1 = 5.5;
      step.joint = 8;
      return step;
    }, 8);
  }

  // ---- plinko: slide onto a pegged board under glass, collect at the bottom
  f_plinko() {
    return this.attempt(() => {
      const step = this.begin('plinko');
      const t = step.turtle;
      const rng = this.rng;
      const ang = rng.float(30, 38) * DEG;
      this.addChannel(step, B.straight(t, 2, -3 * DEG), this.profileFor('std'), { kind: 'plinko' });
      // dip toward the board's slope so the hand-over isn't a launch ramp
      this.addChannel(step, B.dive(t, 4.5, -ang * 0.6, -ang * 0.6, 0.7, 0.01), this.profileFor('std'), { kind: 'plinko' });
      const e = t.frame();
      const W = rng.float(7, 8.6);
      const len = rng.float(10, 13);
      const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
      const D = [hx * Math.cos(ang), -Math.sin(ang), hz * Math.cos(ang)];
      const L = [-Math.cos(t.yaw), 0, Math.sin(t.yaw)];
      // Nn = L x D (up and forward)
      const Nn = [L[1] * D[2] - L[2] * D[1], L[2] * D[0] - L[0] * D[2], L[0] * D[1] - L[1] * D[0]];
      const O = [e.p[0], e.p[1], e.p[2]];
      const pk = new Plinko(O, D, L, Nn, { W, len, color: this.nextColor(), coverFrom: 0.2 });
      step.route.push(pk);
      step.g1 += pk.len;
      // occupancy: sample the board volume
      for (let d = 1; d <= len; d += 1.0)
        for (let l = -W / 2; l <= W / 2; l += 1.2) {
          const q = pk._world(d, l, 0.7);
          step.spheres.push(q[0], q[1], q[2], 1.1, step.g1 - pk.len + d);
          const q2 = pk._world(d, l, 2.0);
          step.spheres.push(q2[0], q2[1], q2[2], 0.9, step.g1 - pk.len + d);
        }
      // exit channel from the bottom centre, at the board's slope, easing out
      const ex = pk._world(len, 0, 0);
      const et = new Turtle(ex[0], ex[1], ex[2], t.yaw, -ang);
      const out = new Channel(B.straight(et, 7, -6 * DEG), makeProfile('u', { w: 2.8, h: 1.5, rf: 0.5 }), { kind: 'plinko', color: this.curColor });
      step.route.push(out);
      this.channelSpheres(out, step.g1, step.spheres, {});
      step.g1 += out.len;
      step.turtle = et;
      step.v1 = 6;
      step.joint = 8;
      return step;
    }, 8);
  }

  // ======================================================================
  // Get down to the finish height with helixes / dives / runs.
  descend(yFinish) {
    let guard = 0;
    while (this.t.y > yFinish + 7 && guard++ < 40) {
      const h = this.t.y - yFinish;
      if (h > 12 && this.tryFeature('helix')) continue;
      if (this.tryFeature('dive')) continue;
      if (this.tryFeature('turnIn')) continue;
      if (this.tryFeature('run')) continue;
      if (!this.undo()) break;
    }
  }

  placeFinish() {
    for (let tries = 0; tries < 30; tries++) {
      const ok = this.attempt(() => {
        const step = this.begin('finish');
        const t = step.turtle;
        const L = 16;
        // (a runout after the line: they slow before the drop into the cup)
        const ch = this.addChannel(step, B.straight(t, L, -3 * DEG), this.profileFor('std'), { kind: 'finish', feature: 'FINISH', brakeFrom: 8.8 });
        step.finishLocal = 8;
        step.finishPiece = ch;
        const e = t.frame();
        const N = this.racers;
        const R = 4.4 + N * 0.07;
        const hx = Math.sin(t.yaw), hz = Math.cos(t.yaw);
        const cx = e.p[0] + hx * R * 0.72, cz = e.p[2] + hz * R * 0.72;
        // the cup: deep, with a tall glass wall and a lip curled inward, so
        // a marble that hits it hard is turned back down instead of out
        // (shallower when the course arrives low: its floor stays off the ground)
        const room = e.p[1] - 0.35 - 0.8;
        if (room < 1.7) return null;
        const k = Math.min(1, room / 2.7);
        const depth = 1.2 * k, rimH = 1.5 * k;
        const cy = e.p[1] - 0.35 - depth - rimH;
        // (padded: a marble that hits its wall or floor stays in)
        const bowl = new Revolution(cx, cy, cz, { kind: 'bowl', R, depth, rimH, lip: 0.55 }, { color: this.nextColor(), crrMul: 14, glassRim: true, rimE: 0.12, floorE: 0.4 });
        step.route.push(bowl);
        step.g1 += bowl.len;
        this.cylinderSpheres(cx, cz, R + 0.5, cy, cy + depth + rimH + 0.5, step.g1, step.spheres);
        step.bowl = bowl;
        step.minY = 0;
        step.joint = 30;
        return step;
      }, 3);
      if (ok) return;
      // no room: turn and try again, or back off
      if (!this.tryFeature('turnIn')) this.undo();
    }
    throw new Error('could not place the finish');
  }

  // ======================================================================
  assemble() {
    const track = new Track(this.world);
    track.seed = this.seed;
    // named after what's on it and where it is (names/trackNames.js)
    track.name = trackName(this.seed, { features: { ...this.counts }, scene: this.opts.scene || defaultScene(this.seed), length: this.opts.length || 'medium' });
    let gate = null;
    for (const step of this.steps) {
      for (const p of step.route) track.addRoute(p);
      for (const x of step.extras) {
        track.addExtra(x);
        if (x.type === 'gate' && x.kind === 'gate') gate = x;
      }
      if (step.finishPiece) {
        track.finishS = step.finishPiece.s0 + step.finishLocal;
        track.finishFrame = step.finishPiece.frameAtS(step.finishLocal);
        track.finishPiece = step.finishPiece;
      }
      if (step.bowl) track.bowl = step.bowl;
      if (step.hold) {
        const H = step.hold;
        track.holds.push({ gates: H.gates, s0: H.pen.s0 - 5, sGate: H.pen.s0 + H.gateLocal, red: H.red, green: H.green, amberT: 1.3, offset: H.offset, light: null, release: null, caught: false, waiting: 0 });
      }
      if (step.pole) track.supports.push({ type: 'pole', ...step.pole });
    }
    track.gate = gate || this.gate || null;
    track.slots = this.slots;
    track.startTray = this.startTray;
    track.liftRelease = this.liftRelease || null;
    track.log = this.log;
    // features for the broadcast
    for (const p of track.route) {
      if (p.feature) track.features.push({ label: p.feature, s0: p.s0, s1: p.s0 + p.len, piece: p });
    }
    track.finalize();
    // the lap lift (only shown and used in races of more than one lap)
    track.lift = new LapLift(track, this.size.Rmax);
    return track;
  }
}

function easeW(u, edge) {
  if (u < edge) return smoothstep(u / edge);
  if (u > 1 - edge) return smoothstep((1 - u) / edge);
  return 1;
}
function smoothstep(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}

const SPECIAL = new Set(['loop', 'jump', 'funnel', 'plinko', 'drop', 'bumpers', 'paddles', 'tumbler', 'boost', 'hammers', 'slime', 'board', 'kickback', 'cannon', 'whirlpool', 'seesaw', 'trampoline']);

function matOf(kind) {
  return kind === 'tube' ? 'glass' : kind === 'rails' ? 'metal' : 'plastic';
}

// centre and vertical extent of a helix (for its pole)
function helixCentre(ch, R, dir) {
  const P = ch.path;
  const i = Math.floor(P.n / 2);
  // centre is R to the inside (left for dir>0) of the mid sample, horizontally
  const nx = P.nx[i], nz = P.nz[i];
  const l = Math.hypot(nx, nz) || 1;
  const x = P.cx[i] - (dir * nx * R) / l;
  const z = P.cz[i] - (dir * nz * R) / l;
  return { x, z, y0: 0, y1: P.max[1] + 2, r: 0.35 };
}

export { turtleFrame };
