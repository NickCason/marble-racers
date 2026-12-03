// A marble on screen: the shader sphere (or the brick ball, or an odd
// marble built from its own shapes: render/oddMarbles.js), placed and
// turned from its physics ball every frame. Every shader marble shares ONE
// program; a design is just uniform values, so editing is instant.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { marbleVert, marbleFrag } from './marbleShader.js';
import { shaderParams, upgradeDef } from '../marbles/catalog.js';
import { SIZES } from '../marbles/physics.js';
import { GLASS_U, GLASS_LAYER } from './glassPass.js';
import { opticsOf } from './caustics.js';
import { buildOdd } from './oddMarbles.js';
import { buildFace } from './faces.js';

let _sphere = null;
function sphereGeo() {
  if (!_sphere) _sphere = new THREE.SphereGeometry(1, 56, 36);
  return _sphere;
}

const RAINBOW = ['#e3000b', '#ff8a00', '#ffd500', '#00a650', '#0090ff', '#7b3fbf'];
const MIX = ['#e3000b', '#ff8a00', '#ffd500', '#00a650', '#0090ff', '#7b3fbf', '#ff4fa3', '#9be000'];

// 2D shapes for brick pixel art (front face, x/y in -1..1)
function heartAt(x, y) {
  const yy = y * 1.2 + 0.18;
  const xx = Math.abs(x) * 1.2;
  return (xx * xx + yy * yy - 0.42) ** 3 - xx * xx * yy * yy * yy < 0;
}
function starAt(x, y) {
  const a = Math.atan2(x, y);
  const r = Math.hypot(x, y);
  const k = Math.PI / 5;
  const m = Math.abs((((a + k) % (2 * k)) + 2 * k) % (2 * k) - k);
  // spikes: radius falls from 0.85 at a point to 0.38 between points
  return r < 0.38 + 0.47 * Math.max(0, 1 - m / k) ** 1.6;
}
function smileyAt(x, y) {
  const eye = Math.hypot(x + 0.33, y - 0.3) < 0.17 || Math.hypot(x - 0.33, y - 0.3) < 0.17;
  const r = Math.hypot(x, y + 0.02);
  const mouth = r > 0.4 && r < 0.62 && y < -0.1;
  return eye || mouth;
}

// Brick ball geometry: the surface voxels of a sphere, each a rounded brick
// with a stud on its outward face, coloured per brick by the design.
const _voxCache = new Map();
export function voxelGeometry(def) {
  const bk = def.bricks || { mode: 'layers', n: 5, studs: true };
  const N = Math.max(3, Math.min(8, Math.round(bk.n || 5)));
  const key = JSON.stringify([N, bk.mode, bk.studs, def.colors.slice(0, 3), def.seed]);
  if (_voxCache.has(key)) return _voxCache.get(key);
  const s = 1 / N;
  const inside = (i, j, k) => Math.hypot((i + 0.5) * s, (j + 0.5) * s, (k + 0.5) * s) <= 1 - s * 0.15;
  const parts = [];
  const box = new RoundedBoxGeometry(s * 0.985, s * 0.985, s * 0.985, 1, s * 0.1);
  const stud = new THREE.CylinderGeometry(s * 0.26, s * 0.26, s * 0.2, 12);
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  let rnd = (def.seed || 1) * 9301 + 49297;
  const rand = () => (rnd = (rnd * 9301 + 49297) % 233280) / 233280;
  const C = def.colors;
  for (let i = -N; i < N; i++)
    for (let j = -N; j < N; j++)
      for (let k = -N; k < N; k++) {
        if (!inside(i, j, k)) continue;
        const surf = !inside(i + 1, j, k) || !inside(i - 1, j, k) || !inside(i, j + 1, k) || !inside(i, j - 1, k) || !inside(i, j, k + 1) || !inside(i, j, k - 1);
        if (!surf) continue;
        const cx = (i + 0.5) * s, cy = (j + 0.5) * s, cz = (k + 0.5) * s;
        const m = bk.mode;
        if (m === 'layers') col.set(RAINBOW[(j + N) % 6]);
        else if (m === 'random') col.set(MIX[Math.floor(rand() * MIX.length)]);
        else if (m === 'stripes') col.set(C[(((i + k) % 3) + 3) % 3]);
        else if (m === 'checker') col.set(C[(((i + j + k) % 2) + 2) % 2]);
        else if (m === 'halves') col.set(cy > 0 ? C[0] : C[1]);
        else if (m === 'fade') col.set(C[0]).lerp(tmp.set(C[1]), (cy + 1) / 2);
        else if (m === 'solid') col.set(C[0]);
        else {
          // pixel art on the front (+z) face
          const fx = cx / 0.92, fy = cy / 0.92;
          const on = cz > 0.15 && (m === 'heart' ? heartAt(fx, fy) : m === 'star' ? starAt(fx, fy) : smileyAt(fx, fy));
          col.set(on ? C[1] : C[0]);
        }
        const b = box.clone();
        b.translate(cx, cy, cz);
        parts.push(paint(b, col));
        if (bk.studs !== false) {
          const ax = Math.abs(cx), ay = Math.abs(cy), az = Math.abs(cz);
          const st = stud.clone();
          if (ay >= ax && ay >= az) st.translate(cx, cy + Math.sign(cy) * s * 0.55, cz);
          else if (ax >= az) {
            st.rotateZ(Math.PI / 2);
            st.translate(cx + Math.sign(cx) * s * 0.55, cy, cz);
          } else {
            st.rotateX(Math.PI / 2);
            st.translate(cx, cy, cz + Math.sign(cz) * s * 0.55);
          }
          parts.push(paint(st, col));
        }
      }
  // a solid core so it never looks hollow through the joins
  const coreR = Math.max(0.2, 1 - s * 1.6);
  const core = new THREE.IcosahedronGeometry(coreR, 3);
  const dominant = bk.mode === 'layers' || bk.mode === 'random' ? new THREE.Color('#3a2a5a') : new THREE.Color(C[0]).multiplyScalar(0.55);
  parts.push(paint(core, dominant));
  const g = mergeGeometries(parts);
  g.scale(0.93, 0.93, 0.93);
  _voxCache.set(key, g);
  if (_voxCache.size > 60) _voxCache.delete(_voxCache.keys().next().value);
  return g;
}

function paint(g, c) {
  if (g.index) g = g.toNonIndexed();
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const col = (h) => new THREE.Color(h || '#ffffff');

export function marbleMaterial(def, env) {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: marbleVert,
    fragmentShader: marbleFrag,
    defines: { MR_GLASS: 0, MR_PAT: 0, MR_INNER: 0 },
    uniforms: {
      uOut: { value: 1 },
      uExposure: { value: 1 },
      uEnv: { value: env.envMap },
      uEnvLod: { value: env.maxLod ?? 6 },
      uEnvI: { value: 1.0 },
      uSunDir: { value: env.sunDir.clone() },
      uSunCol: { value: new THREE.Color(env.cfg.sun).multiplyScalar(env.cfg.sunI * 0.55) },
      uType: { value: 0 },
      uC: { value: [col(), col(), col(), col(), col(), col()] },
      uTint: { value: col() },
      uGrad: { value: new THREE.Vector4() },
      uGradDir: { value: new THREE.Vector3(0, 1, 0) },
      uGradC: { value: [col(), col(), col(), col(), col()] },
      uGradP: { value: [0, 0.25, 0.5, 0.75, 1] },
      uPat: { value: new THREE.Vector4() },
      uPatCols: { value: new THREE.Vector4(1, 2, 3, 4) },
      uInner: { value: new THREE.Vector4() },
      uFin: { value: new THREE.Vector4() },
      uFin2: { value: new THREE.Vector4() },
      uGlitterCol: { value: col() },
      uGlowCol: { value: col() },
      uSeed: { value: 0 },
      uTime: { value: 0 },
      uLight: { value: 1 },
      uGround: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGroundN: { value: new THREE.Vector3(0, 1, 0) },
      uSteps: { value: 32 },
      uBg: GLASS_U.uBg,
      uBgOn: GLASS_U.uBgOn,
      uBgLod: GLASS_U.uBgLod,
    },
  });
  // the shader tone-maps for itself: linear into render targets (the glass
  // background, thumbnails), finished colour onto the screen
  mat.onBeforeRender = function (renderer) {
    this.userData.live = true;
    const u = this.uniforms;
    u.uOut.value = renderer.getRenderTarget() ? 0 : renderer.toneMapping === THREE.NoToneMapping ? 2 : 1;
    u.uExposure.value = renderer.toneMappingExposure;
  };
  applyDef(mat, def);
  return mat;
}

function variantOf(p) {
  const glass = p.type > 0.5 ? 1 : 0;
  return { MR_GLASS: glass, MR_PAT: glass ? 0 : p.pat[0], MR_INNER: glass ? p.inner[0] : 0 };
}
const variantKey = (d) => `${d.MR_GLASS}:${d.MR_PAT}:${d.MR_INNER}`;

// three.js deletes a program when the last material using it goes away, so
// a design seen in a thumbnail would compile again in the bag, again in the
// race... One drawn material per variant is kept (never disposed) to hold
// its program. Bounded by the number of variants (~60).
const KEEP = new Map();
function release(mat) {
  if (!mat) return;
  const k = mat.defines && variantKey(mat.defines);
  if (k && mat.userData.live && !KEEP.has(k)) {
    KEEP.set(k, mat);
    return;
  }
  mat.dispose();
}

// write a design into a material's uniforms (no recompiling)
export function applyDef(mat, def) {
  const p = shaderParams(def);
  const u = mat.uniforms;
  // the kind, pattern and interior are compiled in (see marbleShader.js)
  const v = variantOf(p);
  const d = mat.defines;
  if (d.MR_GLASS !== v.MR_GLASS || d.MR_PAT !== v.MR_PAT || d.MR_INNER !== v.MR_INNER) {
    mat.defines = v;
    mat.needsUpdate = true;
  }
  u.uType.value = p.type;
  for (let i = 0; i < 6; i++) u.uC.value[i].set(p.colors[i] || p.colors[p.colors.length - 1] || '#ffffff');
  u.uTint.value.set(p.tint);
  u.uGrad.value.set(...p.grad);
  u.uGradDir.value.set(...p.gradDir).normalize();
  for (let i = 0; i < 5; i++) {
    const j = Math.min(i, p.gradC.length - 1);
    u.uGradC.value[i].set(p.gradC[j] || '#ffffff');
    u.uGradP.value[i] = i < p.gradP.length ? p.gradP[i] : 1;
  }
  u.uPat.value.set(...p.pat);
  u.uPatCols.value.set(...p.patCols);
  u.uInner.value.set(...p.inner);
  u.uFin.value.set(...p.fin);
  u.uFin2.value.set(...p.fin2);
  u.uGlitterCol.value.set(p.glitterColor);
  u.uGlowCol.value.set(p.glowColor);
  u.uSeed.value = p.seed;
}

export class MarbleView {
  constructor(def, env, opts = {}) {
    def = upgradeDef(def);
    this.def = def;
    this.env = env;
    this.r = SIZES[def.size]?.r ?? 0.5;
    this.object = new THREE.Group();
    this.light = 1;
    this.lightWant = 1;
    this.baseY = 0;
    this.fall = 0;
    this.racer = null;
    this.mat = null;
    this.mesh = null;
    this.voxel = false;
    this.odd = null;
    this.face = null;
    this.shadow = opts.shadow ?? true;
    this._build();
    this._buildFace();
  }

  // a face (render/faces.js), on the marble but not on the part that rolls
  _buildFace() {
    const def = this.def;
    const key = (def.face || 'none') + ':' + def.type + ':' + (def.type === 'glass' ? def.tint + def.inner?.id : def.colors?.[0]) + ':' + (def.odd?.kind || '');
    if (this.face && this.faceKey === key) return;
    if (this.face) {
      this.object.remove(this.face.group);
      this.face.dispose();
      this.face = null;
    }
    this.faceKey = key;
    const f = buildFace(def);
    if (!f) return;
    this.face = f;
    f.group.scale.setScalar(this.r);
    // (on a glass marble, kept out of what the glass sees behind it)
    if (def.type === 'glass') f.group.traverse((m) => m.layers.set(GLASS_LAYER));
    this.object.add(f.group);
  }

  _build() {
    const def = this.def;
    // how it bends and gives off light (caustics.js)
    this.optics = opticsOf(def);
    if (this.odd) {
      this.object.remove(this.odd.root);
      this.odd.dispose();
      this.odd = null;
    } else if (this.mesh) {
      this.object.remove(this.mesh);
      if (this.voxel) this.mat?.dispose();
      else release(this.mat);
    }
    if (def.type === 'odd') {
      const o = (this.odd = buildOdd(def));
      this.mesh = o.spin;
      this.mat = null;
      this.voxel = false;
      o.root.scale.setScalar(this.r);
      o.root.traverse((m) => {
        if (m.isMesh) m.castShadow = this.shadow && m.userData.shadow !== false;
      });
      this.object.add(o.root);
      return;
    }
    if (def.type === 'bricks') {
      const f = def.finish || {};
      this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: f.rough ?? 0.32, metalness: f.metal ?? 0, emissive: new THREE.Color(f.glowColor || '#ffffff'), emissiveIntensity: (f.glow || 0) * 0.35 });
      this.mesh = new THREE.Mesh(voxelGeometry(def), this.mat);
      this.voxel = true;
    } else {
      this.mat = marbleMaterial(def, this.env);
      this.mesh = new THREE.Mesh(sphereGeo(), this.mat);
      this.voxel = false;
    }
    this.mesh.scale.setScalar(this.r);
    this.mesh.castShadow = this.shadow;
    // glass marbles stay out of the "what's behind" pass (they'd see themselves)
    if (def.type === 'glass') this.mesh.layers.set(GLASS_LAYER);
    this.object.add(this.mesh);
  }

  // change the design in place (workshop); keeps the turn of the marble
  setDef(def) {
    const q = this.mesh.quaternion.clone();
    const rebuild = def.type === 'bricks' || this.voxel || def.type === 'odd' || this.odd;
    this.def = def;
    if (rebuild) this._build();
    else {
      this.optics = opticsOf(def);
      // a new kind / pattern / interior is another program: switch to a
      // fresh material so the old one (and its program) can be kept
      const want = variantOf(shaderParams(def));
      if (variantKey(want) !== variantKey(this.mat.defines)) {
        const old = this.mat;
        this.mat = marbleMaterial(def, this.env);
        this.mesh.material = this.mat;
        release(old);
      } else applyDef(this.mat, def);
      this.mesh.layers.set(def.type === 'glass' ? GLASS_LAYER : 0);
    }
    this.mesh.quaternion.copy(q);
    this._buildFace();
  }

  setRadius(r) {
    this.r = r;
    (this.odd ? this.odd.root : this.mesh).scale.setScalar(r);
    if (this.face) this.face.group.scale.setScalar(r);
  }

  // place from a physics ball, interpolating between the last two steps
  fromBall(b, alpha = 1) {
    const a = alpha, ia = 1 - alpha;
    this.object.position.set(b.sx * ia + b.px * a, b.sy * ia + b.py * a, b.sz * ia + b.pz * a);
    _qa.set(b.oqx, b.oqy, b.oqz, b.oqw);
    _qb.set(b.qx, b.qy, b.qz, b.qw);
    if (_qa.dot(_qb) < 0) _qb.set(-b.qx, -b.qy, -b.qz, -b.qw);
    this.mesh.quaternion.slerpQuaternions(_qa, _qb, a);
    // odd marbles move in their own ways (the jelly squashes, the hamster
    // runs); a face looks where it's going
    if (this.odd || this.face) this._ballSeen = performance.now() / 1000;
    if (this.odd) this.odd.update?.(this, b);
    if (this.face) this.face.update(this, b);
  }

  // what's under it (the ground term in marbleShader.js), easing toward the
  // new surface by k, so crossing from one piece to the next doesn't pop
  setGround(r, g, b, a, nx = 0, ny = 1, nz = 0, k = 1) {
    if (this.voxel || this.odd) return;
    const u = this.mat.uniforms;
    if (!u.uGround) return;
    const G = u.uGround.value;
    G.x += (r - G.x) * k;
    G.y += (g - G.y) * k;
    G.z += (b - G.z) * k;
    G.w += (a - G.w) * k;
    u.uGroundN.value.set(nx, ny, nz);
  }

  tick(t, camDist = 10) {
    if (this.face) this.face.tick(this, t);
    if (this.odd) {
      this.odd.tick?.(this, t);
      return;
    }
    if (this.voxel) return;
    const u = this.mat.uniforms;
    u.uTime.value = t;
    u.uLight.value = this.light;
    u.uSteps.value = camDist > 25 ? 14 : camDist > 10 ? 22 : 36;
  }

  dispose() {
    if (this.face) this.face.dispose();
    if (this.odd) this.odd.dispose();
    else if (this.voxel) this.mat?.dispose();
    else release(this.mat);
  }
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
