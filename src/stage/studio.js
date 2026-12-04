// The menu studio: the marblecrafter's desk (render/workshop.js) - a walnut
// workbench under a warm lamp, the workshop melted out of focus behind -
// lit for showing marbles off. Modes:
//   ring     marbles rolling round a turned walnut platter, a flick sending
//            one across it now and then (title screen)
//   lineup   marbles on turned stands in a row; tap one to pick it
//   single   one marble on a stand, big, drag to spin it
//   podium   1st / 2nd / 3rd stands (gold, silver, copper), marbles dropped
//            on, confetti

import * as THREE from 'three';
import { Environment } from '../render/env.js';
import { MarbleView } from '../render/marbleView.js';
import { World, Ball } from '../physics/world.js';
import { Revolution } from '../track/pieces.js';
import { ballProps } from '../marbles/physics.js';
import { PALETTE } from '../render/trackView.js';
import { GlassPass } from '../render/glassPass.js';
import { updateCaustics } from '../render/caustics.js';
import { Trails } from '../render/trails.js';
import { Post } from '../render/post.js';
import { Workshop, BOWL } from '../render/workshop.js';
import { toneOf } from '../materials/matrix.js';

export class Studio {
  constructor(app) {
    this.app = app;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
    this.env = new Environment(app.renderer, this.scene, 'workshop');
    this.shop = new Workshop(this.scene, this.env);
    this.base = this.shop.matTop; // stands stand on the leather mat
    this.glass = new GlassPass(app.renderer, 0.5);
    GlassPass.prepCamera(this.camera);
    GlassPass.prepSun(this.env.sun);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.views = [];
    this.pedestals = [];
    this.mode = null;
    this.t = 0;
    this.camPos = new THREE.Vector3(0, 6, 9);
    this.camLook = new THREE.Vector3(0, 0.6, 0);
    this.camWantPos = this.camPos.clone();
    this.camWantLook = this.camLook.clone();
    this.selected = -1;
    this.spin = 0;
    this.drag = null;
    this.confetti = null;
    this.raycaster = new THREE.Raycaster();
    this._bindPointer();
    this.env.follow(new THREE.Vector3(0, 0, 0), 14);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.aspect = w / h;
    if (this._frame) this._frame();
  }

  clear() {
    for (const v of this.views) {
      this.group.remove(v.object);
      v.dispose();
    }
    for (const p of this.pedestals) this.group.remove(p);
    if (this.confetti) {
      this.group.remove(this.confetti.mesh);
      this.confetti = null;
    }
    this.views = [];
    this.pedestals = [];
    this.shop.showBowl(false);
    this.world = null;
    this.balls = null;
    this.selected = -1;
    this._frame = null;
  }

  // a turned walnut stand on the mat; band: its painted ring's colour (or
  // none), ring: the metal lining its cup
  _pedestal(x, z, h, band, scale = 1, ring = 'brass') {
    const m = this.shop.stand(h, scale, ring, band);
    m.position.set(x, this.base, z);
    this.group.add(m);
    this.pedestals.push(m);
    return m;
  }

  // -------------------------------------------------------------- ring
  ring(defs) {
    this.clear();
    this.mode = 'ring';
    const w = new World();
    this.shop.showBowl(true);
    const bowl = new Revolution(0, BOWL.y, 0, { kind: 'bowl', R: BOWL.R, depth: BOWL.D, rimH: 0.5 }, { crrMul: 1.2 });
    w.addPiece(bowl);
    w.buildGrid();
    this.world = w;
    this.balls = [];
    defs.forEach((def, i) => {
      const b = w.addBall(new Ball(i + 1, ballProps(def)));
      const a = (i / defs.length) * Math.PI * 2;
      const rr = 1.5 + (i % 3) * 1.2;
      b.setPos(Math.cos(a) * rr, BOWL.y + 1 + i * 0.15, Math.sin(a) * rr);
      b.vx = -Math.sin(a) * 2.5;
      b.vz = Math.cos(a) * 2.5;
      this.balls.push(b);
      const v = new MarbleView(def, this.env);
      v.setRadius(b.r);
      v.floorY = BOWL.y + 0.2;
      this.group.add(v.object);
      this.views.push(v);
    });
    this.nextShot = 1.5;
    this._frame = () => {
      const far = this.aspect < 0.8 ? 1.5 : 1;
      this.camWantPos.set(0, 9.5 * far, 11.5 * far);
      this.camWantLook.set(0, 0, 0.6);
    };
    this._frame();
    this.camPos.copy(this.camWantPos);
    this.camLook.copy(this.camWantLook);
  }

  // -------------------------------------------------------------- lineup
  lineup(defs, selected = 0) {
    this.clear();
    this.mode = 'lineup';
    const n = defs.length;
    const gap = 1.7;
    defs.forEach((def, i) => {
      const x = (i - (n - 1) / 2) * gap;
      this._pedestal(x, 0, 0.62, PALETTE[(i * 3 + 1) % PALETTE.length], 0.95);
      const v = new MarbleView(def, this.env);
      v.setRadius(0.5);
      v.object.position.set(x, this.base + 0.62 + 0.48, 0);
      v.baseY = v.object.position.y;
      v.floorY = this.base + 0.62 * 0.97;
      v.floorR = 0.5 * 0.95;
      this.group.add(v.object);
      this.views.push(v);
    });
    this.selected = selected;
    this.lineGap = gap;
    this.lineN = n;
    // framed in the part of the screen the interface leaves free (setCover)
    this._frame = () => {
      const tanH = Math.tan((this.camera.fov * Math.PI) / 360);
      const aspect = this.aspect || 1.6;
      const bot = this.cover || 0, top = this.coverTop || 0, side = this.coverSide || 0;
      const fh = Math.max(0.2, 1 - bot - top), fw = Math.max(0.2, 1 - side);
      const tanW = tanH * aspect * fw; // half the free width, per unit of distance
      let d, x = 0, carousel = aspect * fw < 1.05;
      if (carousel) {
        // narrow: a carousel - the picked marble big in the middle, its
        // neighbours peeking in from the sides
        d = Math.max(4.2, (gap * 2.3) / 2 / tanW);
        x = (this.selected - (n - 1) / 2) * gap;
      } else d = Math.max(5.2, (n * gap + 0.6) / 2 / tanW + 1.2);
      // and the marbles' height must fit the free height
      d = Math.max(d, 0.9 / (tanH * fh));
      const hh = d * tanH;
      const lx = x + side * hh * aspect;
      const ly = (carousel ? 0.55 + d * 0.06 : 0.75 + d * 0.02) - (bot - top) * hh * 0.95;
      this.camWantPos.set(lx, (carousel ? 1.4 + d * 0.28 : 1.5 + d * 0.17) - (bot - top) * hh * 0.95, d);
      this.camWantLook.set(lx, ly, 0);
    };
    this._frame();
  }

  select(i) {
    this.selected = i;
    if (this.mode === 'lineup' && this._frame) this._frame();
  }

  // -------------------------------------------------------------- single
  single(def, opts = {}) {
    this.clear();
    this.mode = 'single';
    this._pedestal(0, 0, 0.7, opts.color ?? PALETTE[4], 1.1);
    const v = new MarbleView(def, this.env);
    v.setRadius(0.75);
    v.object.position.set(0, this.base + 0.7 + 0.72, 0);
    v.baseY = v.object.position.y;
    v.floorY = this.base + 0.7 * 0.97;
    v.floorR = 0.5 * 1.1;
    this.group.add(v.object);
    this.views.push(v);
    this.selected = 0;
    this.cover = opts.cover ?? this.cover ?? 0.3;
    this._frame = () => this._frameSingle();
    this._frame();
  }

  // Frame the single marble in the part of the screen the interface leaves
  // free. f: share of the screen's height covered from the bottom; side:
  // share of its width covered from the right (a side panel); top: share
  // of its height covered from the top (the header).
  setCover(f, side = 0, top = 0) {
    this.cover = Math.max(0, Math.min(0.75, f));
    this.coverSide = Math.max(0, Math.min(0.7, side));
    this.coverTop = Math.max(0, Math.min(0.3, top));
    if ((this.mode === 'single' || this.mode === 'lineup') && this._frame) this._frame();
  }

  _frameSingle() {
    const v = this.views[0];
    const my = v ? v.baseY : 1.42;
    const tanH = Math.tan(((this.camera.fov * Math.PI) / 180) / 2);
    const aspect = this.aspect || 1.5;
    const bot = this.cover, top = this.coverTop || 0, side = this.coverSide || 0;
    // the free part of the screen, as shares of its height and width
    const fh = Math.max(0.15, 1 - bot - top), fw = Math.max(0.15, 1 - side);
    // the marble (1.5 across) fills 62% of the free part's smaller side
    // (in units of the screen's height)
    const hh = 1.5 / (2 * 0.62 * Math.min(fh, fw * aspect));
    const d = hh / tanH;
    // aimed so the marble sits in the middle of the free part
    const lookY = my - (bot - top) * hh * 0.98;
    const lookX = side * hh * aspect;
    this.camWantPos.set(lookX, lookY + d * 0.16, d);
    this.camWantLook.set(lookX, lookY, 0);
  }

  swap(def) {
    if (this.mode !== 'single' || !this.views[0]) return;
    this.views[0].setDef(def);
    this.bump = 1;
  }

  // -------------------------------------------------------------- podium
  podium(defs) {
    this.clear();
    this.mode = 'podium';
    const spots = [
      { x: 0, h: 1.5, ring: 'gold' },
      { x: -1.75, h: 1.0, ring: 'nickel' },
      { x: 1.75, h: 0.7, ring: 'copper' },
    ];
    defs.slice(0, 3).forEach((def, i) => {
      const s = spots[i];
      this._pedestal(s.x, 0, s.h, null, 1.25, s.ring);
      const v = new MarbleView(def, this.env);
      v.setRadius(0.62);
      v.object.position.set(s.x, this.base + s.h + 0.6 + 3 + i * 1.2, 0);
      v.baseY = this.base + s.h + 0.6;
      v.floorY = this.base + s.h * 0.97;
      v.floorR = 0.5 * 1.25;
      v.fall = 0;
      this.group.add(v.object);
      this.views.push(v);
    });
    this._makeConfetti();
    this._frame = () => {
      const portrait = this.aspect < 0.9;
      const d = portrait ? 10.5 : 7.4;
      this.camWantPos.set(0, 2.6 + (portrait ? 1.2 : 0), d);
      this.camWantLook.set(0, portrait ? 2.2 : 1.45, 0);
    };
    this._frame();
  }

  _makeConfetti() {
    const n = 360;
    const geo = new THREE.PlaneGeometry(0.09, 0.16);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const c = new THREE.Color();
    const parts = [];
    for (let i = 0; i < n; i++) {
      c.set(PALETTE[i % PALETTE.length]);
      mesh.setColorAt(i, c);
      parts.push({
        x: (Math.random() - 0.5) * 9, y: 3.5 + Math.random() * 5, z: (Math.random() - 0.5) * 4 - 0.5,
        vy: -0.5 - Math.random() * 0.9, rx: Math.random() * 6, ry: Math.random() * 6, sp: 2 + Math.random() * 5, ph: Math.random() * 6,
      });
    }
    mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    this.confetti = { mesh, parts, t: 0 };
  }

  // -------------------------------------------------------------- input
  _bindPointer() {
    const el = this.app.canvas;
    this._down = (e) => {
      if (!this.mode) return;
      this.drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    };
    this._move = (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      this.drag.moved += Math.abs(dx) + Math.abs(e.clientY - this.drag.y);
      if (this.mode === 'single' && this.views[0]) {
        this.spin += dx * 0.012;
        this.views[0].mesh.rotateOnWorldAxis(_Y, dx * 0.012);
        this.views[0].mesh.rotateOnWorldAxis(_X, (e.clientY - this.drag.y) * 0.012);
      }
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    };
    this._up = (e) => {
      if (!this.drag) return;
      const tap = this.drag.moved < 12;
      this.drag = null;
      if (tap && this.onTap) {
        const i = this.pick(e.clientX, e.clientY);
        this.onTap(i);
      }
    };
    el.addEventListener('pointerdown', this._down);
    addEventListener('pointermove', this._move);
    addEventListener('pointerup', this._up);
  }

  pick(x, y) {
    const r = this.app.canvas.getBoundingClientRect();
    const nd = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(nd, this.camera);
    let best = -1;
    let bd = Infinity;
    this.views.forEach((v, i) => {
      // generous: hit a sphere 1.6x the marble
      const c = v.object.getWorldPosition(_v);
      const d = this.raycaster.ray.distanceSqToPoint(c);
      const rr = (v.r * 1.6) ** 2;
      if (d < rr && d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  // -------------------------------------------------------------- frame
  update(dt) {
    this.t += dt;
    this._lamp(dt);
    const t = this.t;
    if (this.mode === 'ring' && this.world) {
      const w = this.world;
      const steps = Math.min(12, Math.round(dt / w.dt));
      for (let i = 0; i < steps; i++) w.step();
      this.nextShot -= dt;
      if (this.nextShot <= 0 && this.balls.length) {
        // a shooter flicks one marble across the ring
        this.nextShot = 2.4 + Math.random() * 2.5;
        const b = this.balls[Math.floor(Math.random() * this.balls.length)];
        const tx = (Math.random() - 0.5) * 2, tz = (Math.random() - 0.5) * 2;
        const dx = tx - b.px, dz = tz - b.pz;
        const l = Math.hypot(dx, dz) || 1;
        b.vx += (dx / l) * 6;
        b.vz += (dz / l) * 6;
      }
      this.balls.forEach((b, i) => this.views[i].fromBall(b, 1));
    }
    if (this.mode === 'lineup') {
      this.views.forEach((v, i) => {
        const sel = i === this.selected;
        const want = v.baseY + (sel ? 0.42 + Math.sin(t * 3) * 0.06 : 0);
        v.object.position.y += (want - v.object.position.y) * Math.min(1, dt * 8);
        v.mesh.rotation.y += dt * (sel ? 2.4 : 0.5);
        v.mesh.rotation.x = 0.35;
        const s = sel ? 0.62 : 0.5;
        v.setRadius(v.r + (s - v.r) * Math.min(1, dt * 8));
      });
    }
    if (this.mode === 'single' && this.views[0]) {
      const v = this.views[0];
      if (this.holdSpin) v.mesh.quaternion.slerp(_qid, 1 - Math.exp(-dt * 6));
      else if (!this.drag) v.mesh.rotateOnWorldAxis(_Y, dt * 0.6);
      this.bump = Math.max(0, (this.bump || 0) - dt * 3);
      const s = 0.75 * (1 + Math.sin(this.bump * Math.PI) * 0.12);
      v.setRadius(s);
      v.object.position.y = v.baseY + Math.sin(t * 1.6) * 0.04;
    }
    if (this.mode === 'podium') {
      this.views.forEach((v, i) => {
        if (v.object.position.y > v.baseY) {
          v.fall = (v.fall || 0) + dt * 12;
          v.object.position.y = Math.max(v.baseY, v.object.position.y - v.fall * dt);
          if (v.object.position.y === v.baseY) v.fall = -2.2; // bounce
        } else if (v.fall < 0) {
          v.object.position.y = v.baseY;
        }
        v.mesh.rotation.y += dt * (i === 0 ? 1.6 : 0.8);
        v.mesh.rotation.x = 0.3;
      });
      const cf = this.confetti;
      if (cf) {
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        cf.parts.forEach((p, i) => {
          p.y += p.vy * dt;
          p.x += Math.sin(t * p.sp + p.ph) * dt * 0.6;
          if (p.y < this.base + 0.02) p.y = this.base + 0.02;
          e.set(p.rx + t * p.sp, p.ry + t * p.sp * 0.7, 0);
          q.setFromEuler(e);
          m.compose(_v.set(p.x, p.y, p.z), q, _one);
          cf.mesh.setMatrixAt(i, m);
        });
        cf.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    // what each marble sees below it: the walnut platter, or a maple stand
    toneOf(this.mode === 'ring' ? 'walnut' : 'maple', null, 0, _tone);
    const lit = (this.lampV ?? 1) * 0.55;
    for (const v of this.views) {
      v.tick(t, 4);
      v.setGround(_tone[0] * lit, _tone[1] * lit, _tone[2] * lit, this.mode === 'ring' ? 0.85 : 0.6, 0, 1, 0, 1);
    }
    this._caustics();
    this._trails(dt);
    // camera ease
    const k = 1 - Math.exp(-dt * 4);
    this.camPos.lerp(this.camWantPos, k);
    this.camLook.lerp(this.camWantLook, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.shop.focus(this.camPos.distanceTo(this.camLook));
  }

  // trails (render/trails.js): in the workshop, streaming off the marble
  // as if it were racing; in the ring, behind each marble as it's flicked
  _trails(dt) {
    const show = this.mode === 'single' || this.mode === 'ring';
    const vs = show ? this.views.filter((v) => v.def.trail && v.def.trail !== 'none') : [];
    if (!vs.length && !this.trails) return;
    if (!this.trails) this.trails = new Trails(this.scene);
    const items = this._trailItems || (this._trailItems = []);
    items.length = 0;
    this.camera.updateMatrixWorld();
    const e = this.camera.matrixWorld.elements;
    for (const v of vs) {
      const it = v.trailItem || (v.trailItem = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, on: true, demo: null });
      it.trail = v.def.trail;
      it.colors = v.def.colors;
      it.r = v.r;
      const p = v.object.position;
      it.x = p.x; it.y = p.y; it.z = p.z;
      const b = this.mode === 'ring' ? this.balls[this.views.indexOf(v)] : null;
      if (b) {
        it.vx = b.vx; it.vy = b.vy; it.vz = b.vz;
        it.demo = null;
      } else {
        // as if it were racing off to the right of the screen
        it.vx = e[0] * 3.5; it.vy = 0; it.vz = e[2] * 3.5;
        it.demo = [-e[0] * 3.5, 0.15, -e[2] * 3.5];
      }
      it.on = true;
      items.push(it);
    }
    this.trails.update(dt, items, this.camera, this.app.height);
  }

  // glass marbles gather the light onto the felt and pedestals (caustics.js)
  _caustics() {
    const L = this.env.sunDir;
    const items = this._lens || (this._lens = []);
    items.length = 0;
    for (const v of this.views) {
      const o = v.optics;
      if (!o || (!o.lens && !o.glow && !o.disco)) continue;
      const it = v.lensItem || (v.lensItem = { x: 0, y: 0, z: 0, r: 0, quat: null, optics: null, light: 1, beam: 0 });
      const p = v.object.position;
      it.x = p.x; it.y = p.y; it.z = p.z;
      it.r = v.r;
      it.quat = v.mesh.quaternion;
      it.optics = o;
      it.light = 1;
      // the light lands on the pedestal top if it is wide enough there,
      // otherwise it carries on down to the felt
      const ly = Math.max(0.2, L.y);
      let fy = v.floorY ?? this.base;
      const reach = ((p.y - fy) / ly) * Math.hypot(L.x, L.z);
      if (reach > (v.floorR ?? 0) - v.r * 0.15) fy = this.base;
      it.beam = Math.max(1.05, (p.y - fy) / ly / v.r + 0.5);
      items.push(it);
    }
    updateCaustics(items, this.env, this.camera);
  }

  // The desk lamp: 1 on, 0 off (the lights coming up on the title, going
  // down before a race). on: a warm bulb's little flicker as it catches
  lamp(to, dur = 1, flicker = false) {
    this.lampFrom = this.lampV ?? 1;
    this.lampTo = to;
    this.lampT = 0;
    this.lampDur = Math.max(0.01, dur);
    this.lampFlicker = flicker;
  }

  _lamp(dt) {
    if (!this.lampDur) return;
    this.lampT += dt;
    const f = Math.min(1, this.lampT / this.lampDur);
    let e = f * f * (3 - 2 * f);
    if (this.lampFlicker) {
      // catch, falter, catch again, settle
      const K = [[0, 0], [0.07, 0.55], [0.13, 0.12], [0.22, 0.8], [0.3, 0.62], [0.55, 1], [1, 1]];
      let i = 0;
      while (i < K.length - 2 && f > K[i + 1][0]) i++;
      const [a0, v0] = K[i], [a1, v1] = K[i + 1];
      e = v0 + (v1 - v0) * Math.min(1, (f - a0) / Math.max(1e-4, a1 - a0));
    }
    this.lampV = this.lampFrom + (this.lampTo - this.lampFrom) * e;
    if (f >= 1) this.lampDur = 0;
  }

  render(r) {
    this.glass.setSize(this.app.width, this.app.height);
    this.glass.render(this.scene, this.camera);
    if (!this.post) this.post = new Post(r, this.scene, this.camera);
    if (this.postW !== this.app.width || this.postH !== this.app.height) {
      this.postW = this.app.width;
      this.postH = this.app.height;
      this.post.setSize(this.postW, this.postH);
    }
    const lv = this.lampV ?? 1;
    this.post.setDim(lv);
    // (no post: the exposure does it)
    if (this.post.tier === 'off') r.toneMappingExposure = lv;
    this.post.render(this.app.frameMs);
  }

  // the studio is reused between menus: leaving it only empties it
  dispose() {
    this.clear();
    this.mode = null;
    this.onTap = null;
  }
}

const _v = new THREE.Vector3();
const _tone = [0, 0, 0];
const _one = new THREE.Vector3(1, 1, 1);
const _Y = new THREE.Vector3(0, 1, 0);
const _qid = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0);
