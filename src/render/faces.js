// A face for any marble (def.face): a little face on the front of the
// marble that stays upright and looks the way it's going (on a pedestal,
// at you) - googly eyes whose pupils swing about as it bumps along, a
// happy face, cool sunglasses, a fierce one, a silly one with its tongue
// out. In the marble's own units (radius 1), forward +z.
//
// buildFace(def) returns { group, update(view, ball), tick(view), dispose() }
// or null; MarbleView puts the group on the marble (not on the part that
// rolls) and scales it with the marble.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _cache = new Map();
const _Z = new THREE.Vector3(0, 0, 1);

// a point on the front of the ball (x right, y up), lifted off it
function onBall(x, y, lift = 0) {
  const z = Math.sqrt(Math.max(0.05, 1 - x * x - y * y));
  const n = new THREE.Vector3(x, y, z).normalize();
  return { p: n.clone().multiplyScalar(1 + lift), q: new THREE.Quaternion().setFromUnitVectors(_Z, n), n };
}

// a flattened blob lying on the ball at (x, y)
function blob(x, y, sx, sy, sz, lift, col) {
  const g = new THREE.SphereGeometry(1, 14, 10);
  g.scale(sx, sy, sz);
  const at = onBall(x, y, lift);
  g.applyQuaternion(at.q);
  g.translate(at.p.x, at.p.y, at.p.z);
  return paint(g, col);
}

// a line drawn on the ball through 2D points (a smile, a brow)
function stroke(pts, tube, lift, col) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => onBall(x, y, lift).p));
  return paint(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), tube, 6, false), col);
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
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

// features dark on a light marble, light on a dark one
function inkFor(def) {
  const base = new THREE.Color(def.type === 'glass' && (!def.inner || def.inner.id === 'none' || def.inner.id === 'bubbles') ? def.tint || '#ffffff' : def.colors?.[0] || '#ffffff');
  const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
  return lum < 0.12 ? new THREE.Color('#f6f6f6') : new THREE.Color('#15151b');
}

const WHITE = new THREE.Color('#fbfbfb'), PINK = new THREE.Color('#ff8fb1'), BLACK = new THREE.Color('#111116'), TONGUE = new THREE.Color('#ff5c8a');

// the still parts of a face, merged (eyes that move are made apart)
function faceGeometry(kind, ink) {
  const key = kind + ':' + ink.getHexString();
  if (_cache.has(key)) return _cache.get(key);
  const P = [];
  if (kind === 'googly' || kind === 'silly') {
    const big = kind === 'silly' ? [0.3, 0.22] : [0.26, 0.26];
    [-0.3, 0.3].forEach((x, i) => {
      P.push(blob(x, 0.2, big[i], big[i], 0.07, 0.02, WHITE));
      P.push(stroke(Array.from({ length: 17 }, (_, k) => [x + Math.cos((k / 16) * Math.PI * 2) * big[i], 0.2 + Math.sin((k / 16) * Math.PI * 2) * big[i]]), 0.018, 0.03, BLACK));
    });
    if (kind === 'silly') {
      P.push(stroke([[-0.24, -0.16], [-0.1, -0.27], [0.1, -0.27], [0.24, -0.16]], 0.03, 0.02, ink));
      P.push(blob(0.06, -0.31, 0.11, 0.1, 0.05, 0.03, TONGUE));
    }
  } else if (kind === 'happy') {
    for (const x of [-0.24, 0.24]) P.push(blob(x, 0.22, 0.065, 0.1, 0.04, 0.02, ink));
    for (const x of [-0.43, 0.43]) P.push(blob(x, 0.0, 0.09, 0.06, 0.02, 0.012, PINK));
    P.push(stroke(Array.from({ length: 9 }, (_, k) => {
      const a = Math.PI * (1.15 + (k / 8) * 0.7);
      return [Math.cos(a) * 0.28, 0.1 + Math.sin(a) * 0.28];
    }), 0.032, 0.02, ink));
  } else if (kind === 'cool') {
    for (const x of [-0.25, 0.25]) P.push(blob(x, 0.22, 0.22, 0.15, 0.05, 0.03, BLACK));
    P.push(stroke([[-0.07, 0.27], [0, 0.29], [0.07, 0.27]], 0.022, 0.04, BLACK));
    P.push(stroke([[-0.46, 0.25], [-0.62, 0.27], [-0.76, 0.27]], 0.02, 0.02, BLACK));
    P.push(stroke([[0.46, 0.25], [0.62, 0.27], [0.76, 0.27]], 0.02, 0.02, BLACK));
    // a shine on the lenses
    for (const x of [-0.31, 0.19]) P.push(blob(x, 0.27, 0.05, 0.025, 0.01, 0.06, WHITE));
    P.push(stroke([[-0.16, -0.12], [0, -0.16], [0.2, -0.07]], 0.03, 0.02, ink));
  } else if (kind === 'fierce') {
    for (const x of [-0.25, 0.25]) P.push(blob(x, 0.17, 0.13, 0.1, 0.05, 0.02, WHITE));
    for (const x of [-0.23, 0.23]) P.push(blob(x, 0.15, 0.06, 0.06, 0.03, 0.04, BLACK));
    P.push(stroke([[-0.44, 0.38], [-0.28, 0.33], [-0.1, 0.27]], 0.04, 0.03, ink));
    P.push(stroke([[0.1, 0.27], [0.28, 0.33], [0.44, 0.38]], 0.04, 0.03, ink));
    P.push(stroke([[-0.22, -0.15], [-0.11, -0.1], [0, -0.15], [0.11, -0.1], [0.22, -0.15]], 0.026, 0.02, ink));
  }
  const g = P.length ? mergeGeometries(P) : null;
  _cache.set(key, g);
  return g;
}

export function buildFace(def) {
  const kind = def.face;
  if (!kind || kind === 'none') return null;
  // the hamster has its own face
  if (def.type === 'odd' && def.odd?.kind === 'hamster') return null;
  const geo = faceGeometry(kind, inkFor(def));
  if (!geo) return null;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  const group = new THREE.Group();
  const face = new THREE.Mesh(geo, mat);
  group.add(face);
  // googly pupils: loose in their eyes, swinging as the marble bumps along
  const pupils = [];
  const pupilMat = new THREE.MeshStandardMaterial({ color: BLACK, roughness: 0.3 });
  if (kind === 'googly' || kind === 'silly') {
    const big = kind === 'silly' ? [0.3, 0.22] : [0.26, 0.26];
    [-0.3, 0.3].forEach((x, i) => {
      const at = onBall(x, 0.2, 0.05);
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), pupilMat);
      m.scale.set(big[i] * 0.5, big[i] * 0.5, 0.04);
      m.quaternion.copy(at.q);
      // the eye's own plane: right and up across it
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(at.q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(at.q);
      pupils.push({ m, c: at.p, right, up, room: big[i] * 0.48, x: 0, y: -1, vx: 0, vy: 0 });
      group.add(m);
    });
  }
  const st = { yaw: 0, t: 0, pv: null };
  const swing = (dt, ax, ay) => {
    for (const p of pupils) {
      // pulled down (they settle at the bottom), shoved by the marble's
      // jolts, bouncing off the rim of the eye
      for (let k = 0, n = Math.max(1, Math.ceil(dt / (1 / 120))); k < n; k++) {
        const h = dt / n;
        p.vx += (-ax * 0.9 - p.vx * 2.2) * h;
        p.vy += (-9 - ay * 0.9 - p.vy * 2.2) * h;
        p.x += p.vx * h;
        p.y += p.vy * h;
        const r = Math.hypot(p.x, p.y);
        if (r > 1) {
          const nx = p.x / r, ny = p.y / r;
          p.x = nx;
          p.y = ny;
          const vn = p.vx * nx + p.vy * ny;
          if (vn > 0) {
            p.vx -= 1.5 * vn * nx;
            p.vy -= 1.5 * vn * ny;
          }
        }
      }
      p.m.position.copy(p.c).addScaledVector(p.right, p.x * p.room).addScaledVector(p.up, p.y * p.room);
    }
  };
  swing(0.01, 0, 0);
  const _a = new THREE.Vector3(), _r = new THREE.Vector3();
  return {
    group,
    update(view, b) {
      const now = performance.now() / 1000;
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      const vh = Math.hypot(b.vx, b.vz);
      if (vh > 0.5) {
        const want = Math.atan2(b.vx, b.vz);
        let d = want - st.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        st.yaw += d * Math.min(1, dt * 6);
      }
      group.rotation.set(0, st.yaw, 0);
      if (pupils.length && dt > 0) {
        // the marble's jolt, in the face's own frame (right, up)
        if (st.pv) _a.set((b.vx - st.pv[0]) / dt, (b.vy - st.pv[1]) / dt, (b.vz - st.pv[2]) / dt);
        else _a.set(0, 0, 0);
        _r.set(Math.cos(st.yaw), 0, -Math.sin(st.yaw));
        swing(dt, Math.max(-60, Math.min(60, _a.dot(_r))), Math.max(-60, Math.min(60, _a.y)));
      }
      st.pv = [b.vx, b.vy, b.vz];
    },
    tick(view) {
      const now = performance.now() / 1000;
      if (view._ballSeen && now - view._ballSeen < 0.3) return;
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      // on a pedestal: looking about, a jiggle now and then
      st.yaw = Math.sin(now * 0.5) * 0.3;
      group.rotation.set(0, st.yaw, 0);
      if (pupils.length) swing(dt, Math.random() < dt * 0.6 ? (Math.random() - 0.5) * 900 : 0, Math.random() < dt * 0.4 ? -600 : 0);
    },
    dispose() {
      mat.dispose();
      pupilMat.dispose();
      for (const p of pupils) p.m.geometry.dispose();
    },
  };
}
