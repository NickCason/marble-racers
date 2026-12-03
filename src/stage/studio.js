// The menu studio: a felt playground with a chalk ring (the old marbles
// game), lit for showing marbles off. Modes:
//   ring     marbles rolling round a shallow felt bowl, a shooter knocking
//            into them now and then (title screen)
//   lineup   marbles on toy pedestals in a row; tap one to pick it
//   single   one marble on a pedestal, big, drag to spin it
//   podium   1st / 2nd / 3rd pedestals, marbles dropped on, confetti

import * as THREE from 'three';
import { Environment } from '../render/env.js';
import { MarbleView } from '../render/marbleView.js';
import { World, Ball } from '../physics/world.js';
import { Revolution } from '../track/pieces.js';
import { ballProps } from '../marbles/physics.js';
import { PALETTE } from '../render/trackView.js';
import { GlassPass } from '../render/glassPass.js';
import { withCaustics, updateCaustics } from '../render/caustics.js';
import { Post } from '../render/post.js';

function feltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(512, 512, 60, 512, 512, 560);
  g.addColorStop(0, '#1d9e62');
  g.addColorStop(1, '#0f6e45');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 1024);
  // felt speckle
  const img = x.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  // chalk ring
  x.lineCap = 'round';
  for (let pass = 0; pass < 7; pass++) {
    x.strokeStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.12})`;
    x.lineWidth = 9 + Math.random() * 8;
    x.beginPath();
    const r = 330 + Math.random() * 6;
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
      const rr = r + Math.sin(a * 7 + pass) * 2 + (Math.random() - 0.5) * 3;
      const px = 512 + Math.cos(a) * rr, py = 512 + Math.sin(a) * rr;
      if (a === 0) x.moveTo(px, py);
      else x.lineTo(px, py);
    }
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const pedestalGeo = () => {
  // a toy pedestal: rounded drum
  const pts = [];
  pts.push(new THREE.Vector2(0, 0));
  pts.push(new THREE.Vector2(0.52, 0));
  pts.push(new THREE.Vector2(0.56, 0.04));
  pts.push(new THREE.Vector2(0.56, 0.92));
  pts.push(new THREE.Vector2(0.5, 1.0));
  pts.push(new THREE.Vector2(0.3, 1.0));
  pts.push(new THREE.Vector2(0.27, 0.97)); // a cup for the marble to sit in
  pts.push(new THREE.Vector2(0, 0.95));
  return new THREE.LatheGeometry(pts, 40);
};

export class Studio {
  constructor(app) {
    this.app = app;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
    this.env = new Environment(app.renderer, this.scene, 'day');
    this.env.buildEnvMap(null, 0x2f8f62, true);
    this.glass = new GlassPass(app.renderer, 0.5);
    GlassPass.prepCamera(this.camera);
    GlassPass.prepSun(this.env.sun);
    this.env.ground.visible = false;
    this.scene.fog = new THREE.Fog(0xcfe6ff, 60, 160);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 96), withCaustics(new THREE.MeshStandardMaterial({ map: feltTexture(), roughness: 0.95 })));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.scale.setScalar(1);
    this.floor = floor;
    this.scene.add(floor);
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
    this.pedGeo = pedestalGeo();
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
    this.world = null;
    this.balls = null;
    this.selected = -1;
    this._frame = null;
  }

  _pedestal(x, z, h, color, scale = 1) {
    const m = new THREE.Mesh(this.pedGeo, withCaustics(new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.7 })));
    m.scale.set(scale, h, scale);
    m.position.set(x, 0, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
    this.pedestals.push(m);
    return m;
  }

  // -------------------------------------------------------------- ring
  ring(defs) {
    this.clear();
    this.mode = 'ring';
    const w = new World();
    const bowl = new Revolution(0, -0.02, 0, { kind: 'bowl', R: 6.6, depth: 0.7, rimH: 0.5 }, { crrMul: 1.2 });
    w.addPiece(bowl);
    w.buildGrid();
    this.world = w;
    this.balls = [];
    defs.forEach((def, i) => {
      const b = w.addBall(new Ball(i + 1, ballProps(def)));
      const a = (i / defs.length) * Math.PI * 2;
      const rr = 1.5 + (i % 3) * 1.2;
      b.setPos(Math.cos(a) * rr, 1 + i * 0.15, Math.sin(a) * rr);
      b.vx = -Math.sin(a) * 2.5;
      b.vz = Math.cos(a) * 2.5;
      this.balls.push(b);
      const v = new MarbleView(def, this.env);
      v.setRadius(b.r);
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
      v.object.position.set(x, 0.62 + 0.48, 0);
      v.baseY = v.object.position.y;
      v.floorY = 0.62 * 0.97;
      v.floorR = 0.5 * 0.95;
      this.group.add(v.object);
      this.views.push(v);
    });
    this.selected = selected;
    this.lineGap = gap;
    this.lineN = n;
    this._frame = () => {
      const fov = (this.camera.fov * Math.PI) / 180;
      const aspect = this.aspect || 1.6;
      const hfov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
      if (aspect < 1.05) {
        // portrait: a carousel - the picked marble big in the middle, its
        // neighbours peeking in from the sides
        const width = gap * 2.3;
        const d = Math.max(4.2, width / 2 / Math.tan(hfov / 2));
        const x = (this.selected - (n - 1) / 2) * gap;
        this.camWantPos.set(x, 1.4 + d * 0.28, d);
        this.camWantLook.set(x, 0.55 + d * 0.06, 0);
        return;
      }
      const width = n * gap + 0.6;
      const d = Math.max(5.2, width / 2 / Math.tan(hfov / 2) + 1.2);
      this.camWantPos.set(0, 1.5 + d * 0.3, d);
      this.camWantLook.set(0, 0.55 + d * 0.02, 0);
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
    v.object.position.set(0, 0.7 + 0.72, 0);
    v.baseY = v.object.position.y;
    v.floorY = 0.7 * 0.97;
    v.floorR = 0.5 * 1.1;
    this.group.add(v.object);
    this.views.push(v);
    this.selected = 0;
    this.cover = opts.cover ?? this.cover ?? 0.3;
    this._frame = () => this._frameSingle();
    this._frame();
  }

  // frame the single marble in the part of the screen the UI leaves free:
  // `cover` = fraction of the screen height covered from the bottom
  // f: fraction of the screen's height the UI covers from the bottom;
  // side: fraction of its width covered from the right (a side panel on a
  // phone held sideways)
  setCover(f, side = 0) {
    this.cover = Math.max(0, Math.min(0.7, f));
    this.coverSide = Math.max(0, Math.min(0.7, side));
    if (this.mode === 'single') this._frame();
  }

  _frameSingle() {
    const v = this.views[0];
    const my = v ? v.baseY : 1.42;
    const tanH = Math.tan(((this.camera.fov * Math.PI) / 180) / 2);
    const free = 1 - this.cover;
    // the marble (r 0.75) fills ~62% of the free height, or of the width when narrow
    // visible height is 2*hh; the marble (1.5 across) fills 62% of the free part
    let hh = 1.5 / (2 * 0.62 * free);
    const aspect = this.aspect || 1.5;
    if (aspect < 1) hh = Math.max(hh, 1.5 / (2 * 0.7 * aspect));
    // a panel down the right: the marble sits in the space left of it
    const side = this.coverSide || 0;
    if (side) hh = Math.max(hh, 1.5 / (2 * 0.7 * aspect * (1 - side)));
    const d = hh / tanH;
    const lookY = my - this.cover * hh * 0.98;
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
      { x: 0, h: 1.5, c: 0xffc928 },
      { x: -1.75, h: 1.0, c: 0xd9e2f2 },
      { x: 1.75, h: 0.7, c: 0xe39a5b },
    ];
    defs.slice(0, 3).forEach((def, i) => {
      const s = spots[i];
      this._pedestal(s.x, 0, s.h, s.c, 1.25);
      const v = new MarbleView(def, this.env);
      v.setRadius(0.62);
      v.object.position.set(s.x, s.h + 0.6 + 3 + i * 1.2, 0);
      v.baseY = s.h + 0.6;
      v.floorY = s.h * 0.97;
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
          if (p.y < 0.02) p.y = 0.02;
          e.set(p.rx + t * p.sp, p.ry + t * p.sp * 0.7, 0);
          q.setFromEuler(e);
          m.compose(_v.set(p.x, p.y, p.z), q, _one);
          cf.mesh.setMatrixAt(i, m);
        });
        cf.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    for (const v of this.views) v.tick(t, 4);
    this._caustics();
    // camera ease
    const k = 1 - Math.exp(-dt * 4);
    this.camPos.lerp(this.camWantPos, k);
    this.camLook.lerp(this.camWantLook, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // glass marbles gather the light onto the felt and pedestals (caustics.js)
  _caustics() {
    const L = this.env.sunDir;
    const items = this._lens || (this._lens = []);
    items.length = 0;
    for (const v of this.views) {
      const o = v.optics;
      if (!o || (!o.lens && !o.glow)) continue;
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
      let fy = v.floorY ?? 0;
      const reach = ((p.y - fy) / ly) * Math.hypot(L.x, L.z);
      if (reach > (v.floorR ?? 0) - v.r * 0.15) fy = 0;
      it.beam = Math.max(1.05, (p.y - fy) / ly / v.r + 0.5);
      items.push(it);
    }
    updateCaustics(items, this.env, this.camera);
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
const _one = new THREE.Vector3(1, 1, 1);
const _Y = new THREE.Vector3(0, 1, 0);
const _qid = new THREE.Quaternion();
const _X = new THREE.Vector3(1, 0, 0);
