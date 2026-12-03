// A marble on screen: the shader sphere (or the brick ball), placed and
// turned from its physics ball every frame.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { marbleVert, marbleFrag } from './marbleShader.js';
import { STYLES } from '../marbles/catalog.js';
import { SIZES } from '../marbles/physics.js';

let _sphere = null;
function sphereGeo() {
  if (!_sphere) _sphere = new THREE.SphereGeometry(1, 56, 36);
  return _sphere;
}

const LEGO = ['#e3000b', '#ff8a00', '#ffd500', '#00a650', '#0090ff', '#7b3fbf', '#ff4fa3', '#9be000'];

// Brick ball geometry: the surface voxels of a sphere, each a rounded brick
// with a stud on its outward face, coloured per brick.
const _voxCache = new Map();
export function voxelGeometry(def) {
  const N = Math.round(def.knobs?.p1 ?? 4);
  const mode = Math.round(def.knobs?.p0 ?? 0);
  const key = N + ':' + mode + ':' + def.colors.join(',') + ':' + def.seed;
  if (_voxCache.has(key)) return _voxCache.get(key);
  const s = 1 / N;
  const inside = (i, j, k) => {
    const x = (i + 0.5) * s, y = (j + 0.5) * s, z = (k + 0.5) * s;
    return Math.hypot(x, y, z) <= 1 - s * 0.15;
  };
  const parts = [];
  const box = new RoundedBoxGeometry(s * 0.94, s * 0.94, s * 0.94, 1, s * 0.14);
  const stud = new THREE.CylinderGeometry(s * 0.26, s * 0.26, s * 0.2, 12);
  const col = new THREE.Color();
  let rnd = (def.seed || 1) * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  for (let i = -N; i < N; i++)
    for (let j = -N; j < N; j++)
      for (let k = -N; k < N; k++) {
        if (!inside(i, j, k)) continue;
        const surf = !inside(i + 1, j, k) || !inside(i - 1, j, k) || !inside(i, j + 1, k) || !inside(i, j - 1, k) || !inside(i, j, k + 1) || !inside(i, j, k - 1);
        if (!surf) continue;
        const cx = (i + 0.5) * s, cy = (j + 0.5) * s, cz = (k + 0.5) * s;
        // colour
        if (mode === 0) col.set(LEGO[(j + N) % 6]);
        else if (mode === 1) col.set(LEGO[Math.floor(rand() * LEGO.length)]);
        else col.set(def.colors[((i + j + k) % 3 + 3) % 3]);
        const b = box.clone();
        b.translate(cx, cy, cz);
        parts.push(paint(b, col));
        // stud on the most outward face
        const ax = Math.abs(cx), ay = Math.abs(cy), az = Math.abs(cz);
        const st = stud.clone();
        if (ay >= ax && ay >= az) {
          st.translate(cx, cy + Math.sign(cy) * s * 0.55, cz);
        } else if (ax >= az) {
          st.rotateZ(Math.PI / 2);
          st.translate(cx + Math.sign(cx) * s * 0.55, cy, cz);
        } else {
          st.rotateX(Math.PI / 2);
          st.translate(cx, cy, cz + Math.sign(cz) * s * 0.55);
        }
        parts.push(paint(st, col));
      }
  const g = mergeGeometries(parts);
  // shrink so the ball's outline matches the physics sphere
  g.scale(0.93, 0.93, 0.93);
  _voxCache.set(key, g);
  return g;
}

function paint(g, c) {
  if (g.index) g = g.toNonIndexed();
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const _matCache = new Map();

export function marbleMaterial(def, env) {
  const st = STYLES[def.style] || STYLES.clear;
  const defines = { ['PAT_' + st.pat]: 1, [st.family === 'glass' ? 'MR_GLASS' : 'MR_OPAQUE']: 1 };
  const k = def.knobs || {};
  const c = (h) => new THREE.Color(h);
  const mat = new THREE.ShaderMaterial({
    vertexShader: marbleVert,
    fragmentShader: 'uniform mat4 modelMatrix;\n' + marbleFrag,
    defines,
    uniforms: {
      uEnv: { value: env.envMap },
      uEnvLod: { value: env.maxLod ?? 6 },
      uEnvI: { value: 1.0 },
      uSunDir: { value: env.sunDir.clone() },
      uSunCol: { value: new THREE.Color(env.cfg.sun).multiplyScalar(env.cfg.sunI * 0.55) },
      uColA: { value: c(def.colors[0]) },
      uColB: { value: c(def.colors[1]) },
      uColC: { value: c(def.colors[2]) },
      uTint: { value: c(def.tint || '#ffffff') },
      uP: { value: new THREE.Vector4(k.p0 ?? 0, k.p1 ?? 0, k.p2 ?? 1, k.p3 ?? 0) },
      uSeed: { value: (def.seed || 0) * 0.137 },
      uTime: { value: 0 },
      uLight: { value: 1 },
      uSteps: { value: 32 },
      uGlow: { value: k.glow ?? 0.8 },
    },
  });
  return mat;
}

export class MarbleView {
  constructor(def, env, opts = {}) {
    this.def = def;
    this.r = SIZES[def.size]?.r ?? 0.5;
    this.object = new THREE.Group();
    this.light = 1;
    const st = STYLES[def.style];
    if (st && st.family === 'voxel') {
      this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.0 });
      this.mesh = new THREE.Mesh(voxelGeometry(def), this.mat);
      this.voxel = true;
    } else {
      this.mat = marbleMaterial(def, env);
      this.mesh = new THREE.Mesh(sphereGeo(), this.mat);
      this.voxel = false;
    }
    this.mesh.scale.setScalar(this.r);
    this.mesh.castShadow = opts.shadow ?? true;
    this.object.add(this.mesh);
  }

  setRadius(r) {
    this.r = r;
    this.mesh.scale.setScalar(r);
  }

  // place from a physics ball, interpolating between the last two steps
  fromBall(b, alpha = 1) {
    const a = alpha, ia = 1 - alpha;
    this.object.position.set(b.sx * ia + b.px * a, b.sy * ia + b.py * a, b.sz * ia + b.pz * a);
    _qa.set(b.oqx, b.oqy, b.oqz, b.oqw);
    _qb.set(b.qx, b.qy, b.qz, b.qw);
    if (_qa.dot(_qb) < 0) _qb.set(-b.qx, -b.qy, -b.qz, -b.qw);
    this.mesh.quaternion.slerpQuaternions(_qa, _qb, a);
  }

  tick(t, camDist = 10) {
    if (this.voxel) return;
    const u = this.mat.uniforms;
    u.uTime.value = t;
    u.uLight.value = this.light;
    // fewer march steps when small on screen
    u.uSteps.value = camDist > 25 ? 14 : camDist > 10 ? 22 : 34;
  }

  dispose() {
    this.mat.dispose();
  }
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
