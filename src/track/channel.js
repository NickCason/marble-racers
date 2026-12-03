// Channel: a profile swept along a path. Covers straights, curves, helixes,
// dives, rollers, loops, jump lips, tubes, rails, boost strips and spinning
// tumbler tubes - they differ only in path, profile and surface motion.

import { Path, newFrame } from '../physics/path.js';
import { profileContacts, lerpProfile } from '../physics/profile.js';

const _f = newFrame();
const _u = [0];
const _buf = new Float64Array(24);

export class Channel {
  // frames: [{p,t,n,b}], profile: from makeProfile, opts:
  //   profileB  - second profile to blend toward (flared ends)
  //   blend(s01) - 0..1 blend amount at fraction s01 (default linear)
  //   boost     - conveyor speed along T (units/s), 0 = none
  //   boostRange [s0, s1] fraction of length where boost applies
  //   spin      - tube spin rate about T (rad/s) for tumblers
  //   material  - audio/visual tag: 'plastic' | 'metal' | 'glass' | 'wood'
  //   kind      - descriptive (for the generator/renderer)
  constructor(frames, profile, opts = {}) {
    this.type = 'channel';
    this.kind = opts.kind || 'run';
    this.path = Path.fromFrames(frames);
    this.profile = profile;
    this.profileB = opts.profileB || null;
    this.blend = opts.blend || ((x) => x);
    this.boost = opts.boost || 0;
    this.boostRange = opts.boostRange || [0, 1];
    this.spin = opts.spin || 0;
    this.material = opts.material || 'plastic';
    this.color = opts.color ?? 0;
    this.len = this.path.len;
    this.index = -1;
    this.s0 = 0; // global progress at this piece's start (set by the track)
    this.hints = [];
    this.endCapped = !!opts.endCapped;
    this.noProgress = !!opts.noProgress;
    this.feature = opts.feature || null; // label for the broadcast ("THE LOOP")
    this.tag = this.material === 'metal' ? 3 : this.material === 'glass' ? 4 : this.material === 'wood' ? 5 : 1;
    // cache of blended profiles (quantised along s)
    this._profCache = this.profileB ? new Array(33).fill(null) : null;
    this.aabb = this._bounds();
  }

  _bounds() {
    const P = this.path;
    const prof = this.profile;
    const ext = Math.max(prof.w / 2, prof.h, this.profileB ? Math.max(this.profileB.w / 2, this.profileB.h) : 0) + prof.t + 0.2;
    return [P.min[0] - ext, P.min[1] - ext, P.min[2] - ext, P.max[0] + ext, P.max[1] + ext, P.max[2] + ext];
  }

  profileAt(s01) {
    if (!this.profileB) return this.profile;
    const q = Math.max(0, Math.min(32, Math.round(s01 * 32)));
    let p = this._profCache[q];
    if (!p) p = this._profCache[q] = lerpProfile(this.profile, this.profileB, this.blend(q / 32));
    return p;
  }

  // Where is this ball along the piece? Fills `_f`, returns true if inside.
  _locate(b) {
    const P = this.path;
    const hint = this.hints[b.id] ?? -1;
    const i = P.locate(b.px, b.py, b.pz, hint, _u);
    if (i < 0) return false;
    this.hints[b.id] = i;
    P.frameAt(i, Math.max(0, Math.min(1, _u[0])), _f);
    return true;
  }

  collide(b, world) {
    if (!this._locate(b)) return;
    const f = _f;
    const dx = b.px - f.px, dy = b.py - f.py, dz = b.pz - f.pz;
    const x = dx * f.nx + dy * f.ny + dz * f.nz;
    const y = dx * f.bx + dy * f.by + dz * f.bz;
    // quick reject: far outside the profile's box
    const prof = this.profileAt(f.s / this.len);
    if (Math.abs(x) > prof.w / 2 + prof.t + b.r + 0.5 || y > prof.h + prof.t + b.r + 0.5 || y < -b.r - prof.t - 0.5) return;
    const s01 = f.s / this.len;
    const n = profileContacts(prof, x, y, b.r, _buf);
    for (let k = 0; k < n; k++) {
      const nx2 = _buf[k * 3], ny2 = _buf[k * 3 + 1], depth = _buf[k * 3 + 2];
      const nx = nx2 * f.nx + ny2 * f.bx;
      const ny = nx2 * f.ny + ny2 * f.by;
      const nz = nx2 * f.nz + ny2 * f.bz;
      let vsx = 0, vsy = 0, vsz = 0;
      if (this.boost && s01 >= this.boostRange[0] && s01 <= this.boostRange[1]) {
        vsx = f.tx * this.boost; vsy = f.ty * this.boost; vsz = f.tz * this.boost;
      }
      if (this.spin) {
        // surface velocity of a tube spinning about T through the profile
        // centre: w x r, r = contact point - axis
        const R = prof.w / 2;
        const cx = x - nx2 * b.r; // contact point in profile coords
        const cy = y - ny2 * b.r - (R + prof.t / 2);
        const vx2 = -cy * this.spin, vy2 = cx * this.spin;
        vsx += vx2 * f.nx + vy2 * f.bx;
        vsy += vx2 * f.ny + vy2 * f.by;
        vsz += vx2 * f.nz + vy2 * f.bz;
      }
      world.contact(b, nx, ny, nz, depth, vsx, vsy, vsz, this.tag, 1, this.boost ? 1.6 : 1);
    }
  }

  // Global-progress helper: local s of the ball, or -1 if not over the piece.
  progress(b) {
    if (!this._locate(b)) return -1;
    // only count it if the ball is reasonably inside the profile
    const f = _f;
    const dx = b.px - f.px, dy = b.py - f.py, dz = b.pz - f.pz;
    const x = dx * f.nx + dy * f.ny + dz * f.nz;
    const y = dx * f.bx + dy * f.by + dz * f.bz;
    const prof = this.profileAt(f.s / this.len);
    if (Math.abs(x) > prof.w / 2 + 1.5 || y > prof.h + 4 || y < -2.5) return -1;
    return f.s;
  }

  // Frame at local arc length s (for spawning, cameras, rescue).
  frameAtS(s, out = newFrame()) {
    const P = this.path;
    s = Math.max(0, Math.min(this.len, s));
    // binary search the segment
    let lo = 0, hi = P.n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (P.s[m] <= s) lo = m; else hi = m;
    }
    const ds = P.s[hi] - P.s[lo];
    const u = ds > 0 ? (s - P.s[lo]) / ds : 0;
    return P.frameAt(lo, u, out);
  }
}
