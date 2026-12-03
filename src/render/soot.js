// Soot: in the volcano, ash lies along the floor of every channel. A marble
// rolling through puffs it aside - the grains it touches fly up and away
// from it, a small dark cloud blooms where it pushed through - and after a
// while the ash settles back for the next marble.
//
// Grains rest on a grid of 1-unit cells, so each marble only looks at the
// grains near it; only grains in the air (or settling back) are moved.
//
// Nothing goes through solid track: a flying grain bounces off its channel's
// walls (and a tube's roof) - each grain knows the outline it lies in - and
// a cloud stays narrower than its channel until it has risen out of it, and
// never rises into anything above it (a tube's roof, track overhead).

import * as THREE from 'three';
import { profileContacts } from '../physics/profile.js';

const CELL = 1.0;
const cellKey = (ix, iy, iz) => (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
const MAX_GRAINS = 40000;
const CLOUDS = 64;
const _buf = new Float64Array(24);

const VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  uniform float uScale;
  varying float vA;
  void main() {
    vA = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uSoft;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(uSoft, 0.5, r)) * vA;
    if (a < 0.02) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

function pointsMaterial(color, soft) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 }, uColor: { value: new THREE.Color(color) }, uSoft: { value: soft } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
}

export class Soot {
  constructor(scene, track) {
    this.scene = scene;
    this.world = track.world || null;
    const rest = [];
    // each grain's channel where it lies: the floor's centre, the channel's
    // side and up there (9 floats), and its outline (an index into profs)
    const frame = [];
    const profOf = [];
    this.profs = [];
    const profIndex = new Map();
    for (const p of track.route) {
      if (p.type !== 'channel' || !p.path) continue;
      const prof = p.profile;
      if (prof.kind === 'rails' || p.spin) continue;
      const round = prof.kind === 'tube' || prof.kind === 'half';
      const hex = prof.kind === 'hex' || prof.kind === 'hextube';
      const R = round ? prof.w / 2 : 0;
      const half = round ? Math.min(0.5, R * 0.45) : hex ? prof.w / 4 - 0.05 : Math.max(0.3, Math.min(0.9, prof.w / 2 - (prof.rf ?? 0.5) - 0.05));
      for (let s = 0.25; s < p.len - 0.25; s += 0.09) {
        const f = p.frameAtS(s);
        const pr = p.profileAt ? p.profileAt(s / p.len) : prof;
        let pi = profIndex.get(pr);
        if (pi === undefined) {
          pi = this.profs.length;
          this.profs.push(pr);
          profIndex.set(pr, pi);
        }
        for (let k = 0; k < 9; k++) {
          frame.push(f.px, f.py, f.pz, f.nx, f.ny, f.nz, f.bx, f.by, f.bz);
          profOf.push(pi);
          const lat = (Math.random() * 2 - 1) * half;
          const lift = (R ? R - Math.sqrt(Math.max(0, R * R - lat * lat)) : 0) + 0.03 + Math.random() * 0.025;
          const fwd = (Math.random() - 0.5) * 0.15;
          rest.push(f.px + f.nx * lat + f.bx * lift + f.tx * fwd, f.py + f.ny * lat + f.by * lift + f.ty * fwd, f.pz + f.nz * lat + f.bz * lift + f.tz * fwd);
        }
        if (rest.length >= MAX_GRAINS * 3) break;
      }
      if (rest.length >= MAX_GRAINS * 3) break;
    }
    const n = (this.n = rest.length / 3);
    this.rest = new Float32Array(rest);
    this.frame = new Float32Array(frame);
    this.profOf = new Uint16Array(profOf);
    this.pos = new Float32Array(rest);
    this.vel = new Float32Array(n * 3);
    this.alpha = new Float32Array(n).fill(1);
    this.size = new Float32Array(n);
    for (let i = 0; i < n; i++) this.size[i] = 0.035 + Math.random() * 0.04;
    this.life = new Float32Array(n).fill(-1); // -1 resting; >=0 flying; -2 gone (waiting to settle back)
    this.wait = new Float32Array(n);
    this.active = []; // flying, gone or settling back
    this.cells = new Map();
    for (let i = 0; i < n; i++) {
      const k = cellKey(Math.floor(this.rest[i * 3] / CELL), Math.floor(this.rest[i * 3 + 1] / CELL), Math.floor(this.rest[i * 3 + 2] / CELL));
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.grains = new THREE.Points(g, pointsMaterial(0x141111, 0.2));
    this.grains.frustumCulled = false;
    scene.add(this.grains);
    // the little clouds
    this.cpos = new Float32Array(CLOUDS * 3);
    this.cvel = new Float32Array(CLOUDS * 3);
    this.calpha = new Float32Array(CLOUDS);
    this.csize = new Float32Array(CLOUDS);
    this.clife = new Float32Array(CLOUDS).fill(9);
    this.cgrain = new Int32Array(CLOUDS).fill(-1); // a grain it kicked up: its channel
    this.cceil = new Float32Array(CLOUDS).fill(1e9); // how high it may reach
    this.cnext = 0;
    // a probe for what's above a cloud (track view supports() does the same)
    this._probe = { px: 0, py: 0, pz: 0, r: 0.25, id: -9, vx: 0, vy: 0, vz: 0 };
    this._hits = 0;
    this._fake = { contact: () => this._hits++, impacts: null };
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(this.cpos, 3).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aAlpha', new THREE.BufferAttribute(this.calpha, 1).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aSize', new THREE.BufferAttribute(this.csize, 1).setUsage(THREE.DynamicDrawUsage));
    this.clouds = new THREE.Points(cg, pointsMaterial(0x5e5552, 0.04));
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 3;
    scene.add(this.clouds);
    this.lastPuff = new Map();
    this._kickedNow = [];
    this.contain = true; // (checks: off is the old way, through everything)
    this.t = 0;
  }

  set visible(v) {
    this.grains.visible = v;
    this.clouds.visible = v;
  }

  _cloud(x, y, z, vx, vy, vz, big, gi = -1) {
    const j = this.cnext;
    this.cnext = (j + 1) % CLOUDS;
    this.cpos[j * 3] = x; this.cpos[j * 3 + 1] = y; this.cpos[j * 3 + 2] = z;
    this.cvel[j * 3] = vx; this.cvel[j * 3 + 1] = vy; this.cvel[j * 3 + 2] = vz;
    this.clife[j] = 0;
    this.csize[j] = big;
    this.calpha[j] = 0;
    this.cgrain[j] = gi;
    this.cceil[j] = this._ceiling(x, y, z);
  }

  // the lowest solid thing above a point (a tube's roof, track overhead),
  // within the height a cloud rises; 1e9 if nothing
  _ceiling(x, y, z) {
    const w = this.world;
    if (!w) return 1e9;
    const b = this._probe;
    for (let h = 0.35; h <= 2.6; h += 0.25) {
      b.px = x; b.py = y + h; b.pz = z;
      for (const q of w.piecesNear(x, y + h, z)) {
        // (not the things that move and react to being touched)
        if (q.type === 'gap' || q.type === 'kickback' || q.type === 'cannon') continue;
        this._hits = 0;
        q.collide(b, this._fake);
        if (this._hits) return y + h - b.r;
      }
    }
    return 1e9;
  }

  // keep a flying grain inside its channel: off the walls and a tube's
  // roof (its floor is where it lands). Returns its sideways place.
  _contain(i) {
    if (!this.contain) return 1;
    const F = this.frame, q = i * 9, k = i * 3;
    const P = this.pos, V = this.vel;
    const dx = P[k] - F[q], dy = P[k + 1] - F[q + 1], dz = P[k + 2] - F[q + 2];
    const lat = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
    const up = dx * F[q + 6] + dy * F[q + 7] + dz * F[q + 8];
    const prof = this.profs[this.profOf[i]];
    // (stopped at the middle of the wall's thickness: grains lying on the
    // floor are clear of that, and land by their own rule below)
    const nc = profileContacts(prof, lat, up, 0.015 - prof.t / 2, _buf);
    for (let c = 0; c < nc; c++) {
      const ux = _buf[c * 3], uy = _buf[c * 3 + 1], depth = _buf[c * 3 + 2];
      const wx = F[q + 3] * ux + F[q + 6] * uy, wy = F[q + 4] * ux + F[q + 7] * uy, wz = F[q + 5] * ux + F[q + 8] * uy;
      P[k] += wx * depth; P[k + 1] += wy * depth; P[k + 2] += wz * depth;
      const vn = V[k] * wx + V[k + 1] * wy + V[k + 2] * wz;
      if (vn < 0) {
        const f = 1.35 * vn; // a dull bounce
        V[k] -= f * wx; V[k + 1] -= f * wy; V[k + 2] -= f * wz;
      }
    }
    return Math.abs(lat) < prof.w / 2 ? 1 : 0;
  }

  // balls: the marbles' physics balls; dt: race time this frame
  update(dt, balls, camera, heightPx) {
    this.t += dt;
    // grains near each marble fly off it
    let changed = false;
    for (const b of balls) {
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      if (sp < 0.25) continue;
      const ix = Math.floor(b.px / CELL), iy = Math.floor(b.py / CELL), iz = Math.floor(b.pz / CELL);
      const reach = b.r + 0.3;
      const r2 = reach * reach;
      let kicked = 0;
      let lastI = -1;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const c = this.cells.get(cellKey(ix + dx, iy + dy, iz + dz));
            if (!c) continue;
            for (const i of c) {
              if (this.life[i] !== -1) continue;
              const ex = this.rest[i * 3] - b.px, ey = this.rest[i * 3 + 1] - b.py, ez = this.rest[i * 3 + 2] - b.pz;
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 > r2) continue;
              // away from the marble across the floor, and up
              const h = Math.hypot(ex, ez) || 1;
              const out = 0.7 + sp * 0.32 + Math.random() * 0.8;
              const upv = 0.8 + sp * 0.2 + Math.random() * 0.7;
              this.vel[i * 3] = (ex / h) * out + b.vx * 0.25 + (Math.random() - 0.5) * 0.6;
              this.vel[i * 3 + 1] = upv;
              this.vel[i * 3 + 2] = (ez / h) * out + b.vz * 0.25 + (Math.random() - 0.5) * 0.6;
              this.life[i] = 0;
              this.active.push(i);
              this._kickedNow.push(i);
              kicked++;
              lastI = i;
            }
          }
      if (kicked >= 2) {
        const last = this.lastPuff.get(b) ?? -9;
        if (this.t - last > 0.05) {
          this.lastPuff.set(b, this.t);
          if (this.onPuff) this.onPuff(b, kicked);
          this._cloud(b.px - b.vx * 0.04, b.py - b.r * 0.5, b.pz - b.vz * 0.04, b.vx * 0.25 + (Math.random() - 0.5) * 0.5, 0.6 + sp * 0.06, b.vz * 0.25 + (Math.random() - 0.5) * 0.5, 0.7 + Math.min(0.9, sp * 0.08), lastI);
        }
      }
      if (kicked) changed = true;
    }
    // the ones in the air, gone, or settling back
    if (this.active.length) {
      changed = true;
      const keep = [];
      const g = 4.2, drag = Math.exp(-2.6 * dt);
      for (const i of this.active) {
        const L = this.life[i];
        if (L >= 0) {
          const nl = L + dt;
          this.life[i] = nl;
          const k = i * 3;
          this.vel[k + 1] -= g * dt;
          this.vel[k] *= drag; this.vel[k + 1] *= drag; this.vel[k + 2] *= drag;
          this.pos[k] += this.vel[k] * dt;
          this.pos[k + 1] += this.vel[k + 1] * dt;
          this.pos[k + 2] += this.vel[k + 2] * dt;
          const inChannel = this._contain(i);
          // lands back at floor height (wherever it got to in its channel;
          // one flung over the wall just falls away), and fades
          if (inChannel && this.pos[k + 1] < this.rest[k + 1] && this.vel[k + 1] < 0) {
            this.pos[k + 1] = this.rest[k + 1];
            this.vel[k] *= 0.3; this.vel[k + 1] = 0; this.vel[k + 2] *= 0.3;
          }
          this.alpha[i] = 1 - Math.min(1, Math.max(0, (nl - 0.9) / 1.1));
          if (nl > 2.0) {
            this.alpha[i] = 0;
            this.life[i] = -2;
            this.wait[i] = 4 + Math.random() * 6;
          }
          keep.push(i);
        } else if (L === -2) {
          this.wait[i] -= dt;
          if (this.wait[i] <= 0) {
            // back where it was, fading in
            const k = i * 3;
            this.pos[k] = this.rest[k]; this.pos[k + 1] = this.rest[k + 1]; this.pos[k + 2] = this.rest[k + 2];
            this.life[i] = -3;
          }
          keep.push(i);
        } else if (L === -3) {
          this.alpha[i] = Math.min(1, this.alpha[i] + dt * 0.8);
          if (this.alpha[i] >= 1) this.life[i] = -1;
          else keep.push(i);
        }
      }
      this.active = keep;
    }
    if (changed) {
      // just the stretch of the course where grains moved (they're laid
      // out in course order)
      let lo = Infinity, hi = -1;
      for (const i of this.active) {
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      for (const i of this._kickedNow) {
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      this._kickedNow.length = 0;
      if (hi >= lo) {
        const pa = this.grains.geometry.attributes.position, aa = this.grains.geometry.attributes.aAlpha;
        pa.clearUpdateRanges();
        aa.clearUpdateRanges();
        pa.addUpdateRange(lo * 3, (hi - lo + 1) * 3);
        aa.addUpdateRange(lo, hi - lo + 1);
        pa.needsUpdate = true;
        aa.needsUpdate = true;
      }
    }
    // clouds swell, drift up and thin out
    for (let j = 0; j < CLOUDS; j++) {
      const L = this.clife[j];
      if (L > 1.4) {
        this.calpha[j] = 0;
        continue;
      }
      const nl = L + dt;
      this.clife[j] = nl;
      const k = j * 3;
      this.cpos[k] += this.cvel[k] * dt;
      this.cpos[k + 1] += this.cvel[k + 1] * dt;
      this.cpos[k + 2] += this.cvel[k + 2] * dt;
      this.csize[j] += dt * 1.1;
      // no wider than its channel until it's up out of it; no higher than
      // whatever is above it
      let maxR = 1e9;
      const gi = this.contain ? this.cgrain[j] : -1;
      if (gi >= 0) {
        const F = this.frame, q = gi * 9;
        const dx = this.cpos[k] - F[q], dy = this.cpos[k + 1] - F[q + 1], dz = this.cpos[k + 2] - F[q + 2];
        const lat = dx * F[q + 3] + dy * F[q + 4] + dz * F[q + 5];
        const up = dx * F[q + 6] + dy * F[q + 7] + dz * F[q + 8];
        const prof = this.profs[this.profOf[gi]];
        if (prof.closed || up < prof.h) {
          const room = prof.w / 2 - prof.t / 2 - Math.abs(lat);
          maxR = Math.max(0.1, room);
        }
      }
      const top = this.contain ? this.cceil[j] : 1e9;
      if (top < 1e8) {
        if (this.cpos[k + 1] > top - 0.1) {
          this.cpos[k + 1] = top - 0.1;
          if (this.cvel[k + 1] > 0) this.cvel[k + 1] = 0;
        }
        maxR = Math.min(maxR, Math.max(0.1, top - this.cpos[k + 1]));
      }
      if (this.csize[j] > maxR * 2) this.csize[j] = maxR * 2;
      this.calpha[j] = Math.min(1, nl * 8) * (1 - nl / 1.4) * 0.62;
    }
    this.clouds.geometry.attributes.position.needsUpdate = true;
    this.clouds.geometry.attributes.aAlpha.needsUpdate = true;
    this.clouds.geometry.attributes.aSize.needsUpdate = true;
    // point sizes in pixels per world unit at unit distance
    const s = heightPx / (2 * Math.tan(((camera.fov || 50) * Math.PI) / 360));
    this.grains.material.uniforms.uScale.value = s;
    this.clouds.material.uniforms.uScale.value = s;
  }

  dispose() {
    for (const o of [this.grains, this.clouds]) {
      this.scene.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
