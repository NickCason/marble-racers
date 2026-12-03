// The track, built in front of you, before the race. Two ways:
//
//   search  a brand-new design, being made and tested: piece by piece down
//           the course, holograms of other pieces flicker in its place -
//           faster and faster as the build runs on - until the real piece
//           locks in. Once the whole course has passed its test run, it
//           turns solid from the top down. (If the design fails its test,
//           the hologram glitches away and the next design starts.)
//   print   a track you know: it prints itself solid from the top down, a
//           bright line where it is forming
//
// (Behind a loading splash, either waits - everything hidden, the camera
// in place - until release(): a brand-new track is tested before it's
// shown now, so the search goes straight from its last piece to solid.)
//
// It drives the build uniforms every track material shares (CUT in
// render/holo.js), which of the track view's objects are showing, and where
// the camera wants to be.

import * as THREE from 'three';
import { CUT } from './holo.js';

const ease = (x) => x * x * (3 - 2 * x);

export class TrackBuild {
  // opts: mode 'search' | 'print', fast (a second try: quicker), validated
  // (search: has the test run passed yet?), sound {blip(f), lock(f),
  // sweep(dur), glitch()}, onStatus(text)
  constructor(trackView, track, opts = {}) {
    this.tv = trackView;
    this.track = track;
    this.mode = opts.mode || 'print';
    this.fast = !!opts.fast;
    this.validated = opts.validated ?? true;
    this.sound = opts.sound || {};
    this.onStatus = opts.onStatus || (() => {});
    // (print: held, everything hidden and the camera in place, until
    // release() - a loading splash in front fading away)
    this.held = !!opts.hold;
    const b = track.bounds;
    this.top = b[4] + 0.6;
    this.bottom = b[1] - 0.6;
    this.center = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
    this.R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
    // the pieces down the course, then any others
    const route = track.route.slice();
    this.order = route.concat(track.all.filter((p) => !route.includes(p)));
    this.entry = new Map();
    for (const p of this.order) this.entry.set(p, this._entryOf(p));
    // every object's top, for printing
    this.objs = [];
    const box = new THREE.Box3();
    trackView.group.updateMatrixWorld(true);
    for (const [p, list] of trackView.pieceObjs) for (const o of list) this.objs.push({ o, p, top: box.setFromObject(o).max.y });
    for (const o of trackView.extraObjs) this.objs.push({ o, p: null, top: box.setFromObject(o).max.y });
    for (const it of this.objs) it.o.visible = false;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camInit = false;
    // the lights are down while it builds (the stage dims the picture by
    // this) and come up as it turns solid
    this.dim = this.mode === 'search' ? 0.3 : 0.55;
    this.plane = this._scanPlane(trackView.group);
    this.alts = [];
    this.t = 0;
    this.i = 0; // piece being built (search)
    this.k = 0; // which flickering candidate
    this.kt = 0;
    this.done = false;
    CUT.uBuildOn.value = 1;
    if (this.mode === 'search') {
      CUT.uBuildMode.value = 0;
      CUT.uBuildY.value = this.top + 1e3; // all hologram
      if (this.held) this.state = 'held';
      else {
        this.state = 'cycle';
        this.onStatus('Building a new track…');
        this._startPiece();
      }
    } else {
      this.state = this.held ? 'held' : 'sweep';
      this.sweepT = 0;
      this.sweepDur = THREE.MathUtils.clamp(this.R * 0.07, 2.2, 3.4);
      CUT.uBuildMode.value = 1;
      CUT.uBuildY.value = this.top;
      for (const it of this.objs) it.o.visible = true;
      if (this.held) this.plane.visible = false;
      else this.sound.sweep?.(this.sweepDur);
      this.onStatus('');
    }
  }

  _entryOf(p) {
    if (p.s0 !== undefined && this.track.route.includes(p)) {
      const q = this.track.pointAt(p.s0 + 0.5);
      if (q) return new THREE.Vector3(q.x, q.y, q.z);
    }
    const a = p.aabb;
    return a ? new THREE.Vector3((a[0] + a[3]) / 2, a[4], (a[2] + a[5]) / 2) : this.center.clone();
  }

  // ---- search: candidates flicker in, then the real piece locks ----------
  _per() {
    // seconds per candidate: slow at first, quicker and quicker
    return Math.max(0.035, 0.26 * Math.pow(0.84, this.i)) * (this.fast ? 0.55 : 1);
  }

  _count() {
    return this.i < 2 ? 5 : this.i < 6 ? 4 : 3;
  }

  _startPiece() {
    this.k = 0;
    this.kt = 0;
    this._showCandidate();
  }

  _clearAlts() {
    for (const a of this.alts) this.tv.group.remove(a);
    this.alts.length = 0;
  }

  // a copy of another piece, moved so it starts where this one starts
  _showCandidate() {
    this._clearAlts();
    const p = this.order[this.i];
    const n = this.order.length;
    if (n < 2) return;
    let j = Math.floor(Math.random() * n);
    if (this.order[j] === p) j = (j + 1) % n;
    const q = this.order[j];
    const off = this.entry.get(p).clone().sub(this.entry.get(q));
    const g = new THREE.Group();
    for (const o of this.tv.pieceObjs.get(q) || []) {
      const c = o.clone();
      c.visible = true;
      g.add(c);
    }
    g.position.copy(off);
    this.tv.group.add(g);
    this.alts.push(g);
    this.sound.blip?.(Math.min(1, this.i / Math.max(1, n - 1)));
  }

  _lockPiece() {
    this._clearAlts();
    const p = this.order[this.i];
    for (const it of this.objs) if (it.p === p) it.o.visible = true;
    this.sound.lock?.(Math.min(1, this.i / Math.max(1, this.order.length - 1)));
  }

  // the design failed its test: the hologram breaks up
  fail(onGone) {
    this.state = 'glitch';
    this.glitchT = 0;
    this.onGone = onGone;
    this._clearAlts();
    this.sound.glitch?.();
    this.onStatus('That one didn’t pass its test - trying another…');
  }

  pass() {
    this.validated = true;
  }

  // ---- each frame -----------------------------------------------------
  // the splash in front is going: start building (search) or printing
  release() {
    if (this.state !== 'held') return;
    if (this.mode === 'search') {
      this.state = 'cycle';
      this.onStatus('Building a new track…');
      this._startPiece();
      return;
    }
    this.state = 'sweep';
    this.sweepT = 0;
    this.sound.sweep?.(this.sweepDur);
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    if (this.state === 'cycle') {
      this.kt += dt;
      while (this.state === 'cycle' && this.kt >= this._per()) {
        this.kt -= this._per();
        this.k++;
        if (this.k < this._count()) this._showCandidate();
        else {
          this._lockPiece();
          this.i++;
          if (this.i >= this.order.length) {
            for (const it of this.objs) if (!it.p) it.o.visible = true;
            this.state = 'wait';
            this.waitT = 0;
            if (!this.validated) this.onStatus('Testing it with a practice run…');
          } else this._startPiece();
        }
      }
    } else if (this.state === 'wait') {
      this.waitT += dt;
      if (this.validated && this.waitT > 0.5) {
        this.state = 'sweep';
        this.sweepT = 0;
        this.sweepDur = THREE.MathUtils.clamp(this.R * 0.06, 1.8, 2.8);
        this.sound.sweep?.(this.sweepDur);
        this.onStatus('');
      }
    } else if (this.state === 'sweep') {
      this.sweepT += dt;
      const f = Math.min(1, this.sweepT / this.sweepDur);
      const y = this.top + (this.bottom - this.top) * ease(f);
      CUT.uBuildY.value = y;
      this.dim = (this.mode === 'search' ? 0.3 : 0.55) + (1 - (this.mode === 'search' ? 0.3 : 0.55)) * ease(Math.min(1, f * 1.15));
      this.plane.visible = f < 1;
      this.plane.position.y = y;
      this.plane.material.uniforms.uFade.value = Math.min(1, f * 6, (1 - f) * 6);
      if (this.mode === 'print') for (const it of this.objs) it.o.visible = it.top > y - 0.6 || f >= 1;
      if (f >= 1) this._finish();
    } else if (this.state === 'glitch') {
      this.glitchT += dt;
      // flicker, then nothing
      const on = this.glitchT < 0.55 && Math.random() < 0.5;
      for (const it of this.objs) if (it.o.visible || on) it.o.visible = on && Math.random() < 0.7;
      if (this.glitchT > 0.6) {
        for (const it of this.objs) it.o.visible = false;
        this.state = 'gone';
        this.onGone && this.onGone();
      }
    }
    this._camera(dt);
  }

  _finish() {
    for (const it of this.objs) it.o.visible = true;
    CUT.uBuildOn.value = 0;
    CUT.uBuildY.value = 1e4;
    this.dim = 1;
    this.plane.visible = false;
    this.done = true;
  }

  // a scanning plane where the track is forming: a glowing grid across the
  // course, fading out at its edges
  _scanPlane(parent) {
    const R = this.R * 1.15 + 4;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(R * 2, R * 2),
      new THREE.ShaderMaterial({
        uniforms: { uFade: { value: 0 }, uR: { value: R }, uBoost: CUT.uHoloBoost },
        vertexShader: /* glsl */ `
          varying vec3 vW;
          void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `
          uniform float uFade, uR, uBoost;
          varying vec3 vW;
          void main() {
            vec2 p = vW.xz;
            vec2 g = abs(fract(p / 2.0) - 0.5) / fwidth(p / 2.0);
            float line = 1.0 - min(min(g.x, g.y), 1.0);
            float r = length(p - uC2()) / uR;
            float fade = (1.0 - smoothstep(0.55, 1.0, r)) * uFade;
            vec3 col = vec3(0.3, 0.9, 1.0) * (0.02 + 0.4 * line) * uBoost;
            gl_FragColor = vec4(col * fade, 1.0);
          }`.replace('uC2()', 'vec2(' + this.center.x.toFixed(2) + ', ' + this.center.z.toFixed(2) + ')'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(this.center.x, this.top, this.center.z);
    m.visible = false;
    m.renderOrder = 5;
    parent.add(m);
    return m;
  }

  // where the camera wants to be: with the piece being built, then back to
  // take in the whole course as it turns solid
  _camera(dt) {
    const c = this.center;
    const want = _w.set(0, 0, 0);
    const look = _l.set(0, 0, 0);
    const spin = this.t * 0.12;
    if (this.state === 'cycle' || (this.state === 'glitch' && this.i < this.order.length)) {
      const p = this.order[Math.min(this.i, this.order.length - 1)];
      const e = this.entry.get(p);
      let dx = e.x - c.x, dz = e.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < 3) { dx = Math.sin(spin); dz = Math.cos(spin); } else { dx /= d; dz /= d; }
      // outside the course, a little round from the piece, looking at it:
      // close at first, drawing back to take in more as the build speeds up
      const ca = Math.cos(0.5), sa = Math.sin(0.5);
      const ox = dx * ca - dz * sa, oz = dx * sa + dz * ca;
      const prog = Math.min(1, this.i / Math.max(1, this.order.length - 1));
      const dist = 9 + (this.R * 1.05 - 9) * prog * prog;
      const up = 4 + this.R * 0.45 * prog * prog;
      want.set(e.x + ox * dist, e.y + up, e.z + oz * dist);
      look.copy(e).lerp(c, prog * prog * 0.8);
    } else {
      const a = 0.6 + spin;
      const R = this.R * 1.05;
      const y = this.state === 'sweep' ? CUT.uBuildY.value : c.y;
      want.set(c.x + Math.sin(a) * R, c.y + R * 0.5, c.z + Math.cos(a) * R);
      look.set(c.x, THREE.MathUtils.clamp(y, this.bottom, this.top) * 0.4 + c.y * 0.6, c.z);
    }
    if (!this.camInit) {
      this.camPos.copy(want);
      this.camLook.copy(look);
      this.camInit = true;
    }
    const k = 1 - Math.exp(-dt * (this.state === 'cycle' ? 2.2 : 1.4));
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, k);
  }

  dispose() {
    this._clearAlts();
    if (this.plane) {
      this.plane.parent?.remove(this.plane);
      this.plane.geometry.dispose();
      this.plane.material.dispose();
    }
    CUT.uBuildOn.value = 0;
    CUT.uBuildY.value = 1e4;
    CUT.uHoloBoost.value = 1;
  }
}

const _w = new THREE.Vector3();
const _l = new THREE.Vector3();
