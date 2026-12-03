// Odd marbles: each built from its own geometry instead of the marble
// shader, each with its own way of moving, its own physics personality
// (marbles/physics.js MATERIALS) and its own knock (audio/sfx.js).
//
//   disco    a mirror ball: square mirror tiles on a dark ball. Each tile
//            catches the sun and throws a spot of it onto the track round
//            it; the spots dance as it rolls (render/caustics.js)
//   jelly    a see-through gummy: squashes flat when it lands and wobbles
//            after; its shadow glows its colour
//   spiky    a ball of spikes, or a fluffy pom-pom
//   hamster  a clear ball with a critter inside (a hamster, a bunny or a
//            chick) that stays upright and runs as it rolls
//   bands    a ball of rubber bands, every one its own colour
//   dice     a twenty- (or twelve-) sided die, numbers and all
//
// buildOdd(def) returns { root, spin, update(view, ball), tick(view, t),
// dispose() }: root goes on the marble's object (scaled to its radius),
// spin is the part that turns with the ball (MarbleView.mesh).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ODD_DEFAULTS } from '../marbles/catalog.js';

const _cache = new Map();
function cached(key, make) {
  let g = _cache.get(key);
  if (!g) {
    g = make();
    _cache.set(key, g);
    if (_cache.size > 48) _cache.delete(_cache.keys().next().value);
  }
  return g;
}

function seeded(seed) {
  let s = Math.floor((seed || 1) * 9301 + 49297) % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

// a vertex colour for every vertex (by position, or one colour)
function paint(g, c) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position;
  const a = new Float32Array(p.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const col = typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i), tmp) : c;
    a[i * 3] = col.r;
    a[i * 3 + 1] = col.g;
    a[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  // (merging needs the same attributes everywhere)
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

const col = (h) => new THREE.Color(h || '#ffffff');
const glowOf = (def, base) => {
  const f = def.finish || {};
  return { emissive: col(f.glowColor || '#ffffff').lerp(col(base), 0.5), emissiveIntensity: (f.glow || 0) * 0.6 };
};

// ---------------------------------------------------------------- disco
// Tiles in rows of latitude; row i holds max(4, round(2 rows cos(lat)))
// tiles centred at longitude k/n turns. The caustic shader finds a tile
// the same way, so its light spots match the ball's tiles.
export function discoTileHue(row, k) {
  return (((row * 0.618034 + k * 0.381966) % 1) + 1) % 1;
}
function discoGeometry(o, base, seed) {
  const rows = Math.max(8, Math.min(22, Math.round(o.tiles || 14)));
  return cached(`disco:${rows}:${o.style}:${base}:${seed}`, () => {
    const rnd = seeded(seed);
    const pos = [], nor = [], cols = [];
    const c0 = col(o.style === 'gold' ? '#ffcf5a' : o.style === 'color' ? base : '#e8eef6');
    const c = new THREE.Color();
    const P = (la, lo) => [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)];
    for (let i = 0; i < rows; i++) {
      const lac = -Math.PI / 2 + (Math.PI * (i + 0.5)) / rows;
      const n = Math.max(4, Math.round(2 * rows * Math.cos(lac)));
      const hl = (Math.PI / rows / 2) * 0.86;
      for (let k = 0; k < n; k++) {
        const loc = (k / n) * Math.PI * 2, hw = (Math.PI / n) * 0.86;
        const nc = P(lac, loc);
        // the tile is flat: its corners pushed out onto its own plane
        const flat = (p) => {
          const t = 1 / (p[0] * nc[0] + p[1] * nc[1] + p[2] * nc[2]);
          return [p[0] * t, p[1] * t, p[2] * t];
        };
        const a = flat(P(lac - hl, loc - hw)), b = flat(P(lac - hl, loc + hw)), cc = flat(P(lac + hl, loc + hw)), d = flat(P(lac + hl, loc - hw));
        // outward winding
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const out = cr[0] * nc[0] + cr[1] * nc[1] + cr[2] * nc[2] > 0;
        const tris = out ? [a, b, cc, a, cc, d] : [a, cc, b, a, d, cc];
        if (o.style === 'rainbow') c.setHSL(discoTileHue(i, k), 0.85, 0.62);
        else c.copy(c0).multiplyScalar(0.82 + rnd() * 0.3);
        for (const p of tris) {
          pos.push(p[0] * 0.965, p[1] * 0.965, p[2] * 0.965);
          nor.push(nc[0], nc[1], nc[2]);
          cols.push(c.r, c.g, c.b);
        }
      }
    }
    const tiles = new THREE.BufferGeometry();
    tiles.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tiles.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    tiles.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    // the dark ball between the tiles
    const grout = paint(new THREE.IcosahedronGeometry(0.955, 3), col('#18181f'));
    grout.deleteAttribute('normal');
    grout.computeVertexNormals();
    return mergeGeometries([tiles, grout]);
  });
}
function buildDisco(def) {
  const o = { ...ODD_DEFAULTS.disco, ...def.odd };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: Math.min(0.3, (def.finish?.rough ?? 0.06) * 0.6), envMapIntensity: 1.35, ...glowOf(def, def.colors[0]) });
  const mesh = new THREE.Mesh(discoGeometry(o, def.colors[0], def.seed), mat);
  return { root: mesh, spin: mesh, mats: [mat] };
}

// ---------------------------------------------------------------- jelly
// a see-through gummy round a denser heart, a few bubbles caught in it.
// It squashes along the track's normal when it lands and wobbles back (a
// damped spring), staying on the track as it squashes.
function buildJelly(def) {
  const o = { ...ODD_DEFAULTS.jelly, ...def.odd };
  const c = col(def.colors[0]);
  const clear = Math.max(0.1, Math.min(0.95, o.clear ?? 0.5));
  const skin = new THREE.MeshPhysicalMaterial({ color: c, roughness: Math.max(0.05, (def.finish?.rough ?? 0.15) * 0.8), metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, transparent: true, opacity: 1 - clear * 0.6, depthWrite: false, emissive: c.clone(), emissiveIntensity: 0.3 + (def.finish?.glow || 0) * 0.6 });
  // like real jelly: you see into the middle, the edges look thick
  skin.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{ float jf = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        diffuseColor.a = mix(diffuseColor.a * 0.55, 1.0, jf * jf); }
      #include <opaque_fragment>`,
    );
  };
  skin.customProgramCacheKey = () => 'jelly';
  const heart = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.8), roughness: 0.35, emissive: c.clone(), emissiveIntensity: 0.35 });
  const fizz = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.55 });
  const spin = new THREE.Group();
  const outer = new THREE.Mesh(sphere(48, 32), skin);
  outer.renderOrder = 2;
  outer.userData.shadow = true;
  const inner = new THREE.Mesh(sphere(28, 20), heart);
  inner.scale.setScalar(0.78 - clear * 0.3);
  spin.add(inner, outer);
  if (o.bubbles !== false) {
    const rnd = seeded(def.seed + 7);
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(sphere(10, 8), fizz);
      const r = 0.55 + rnd() * 0.3, th = rnd() * Math.PI * 2, y = rnd() * 1.6 - 0.8;
      const h = Math.sqrt(Math.max(0, 1 - y * y));
      b.position.set(Math.cos(th) * h * r, y * r, Math.sin(th) * h * r);
      b.scale.setScalar(0.05 + rnd() * 0.06);
      b.userData.shadow = false;
      spin.add(b);
    }
  }
  const root = new THREE.Group();
  root.add(spin);
  const wob = Math.max(0.2, Math.min(2, o.wobble ?? 1));
  const st = { a: 0, v: 0, ax: new THREE.Vector3(0, 1, 0), pv: null, t: 0 };
  const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
  const spring = (dt) => {
    // a damped spring: about three wobbles a second
    const w = Math.PI * 2 * (3.4 - wob * 0.6), z = 0.2 / wob;
    for (let k = 0, n = Math.ceil(dt / (1 / 240)); k < n; k++) {
      const h = dt / n;
      st.v += (-w * w * st.a - 2 * z * w * st.v) * h;
      st.a += st.v * h;
    }
    st.a = Math.max(-0.3, Math.min(0.38, st.a));
  };
  const shape = (view) => {
    const a = st.a, r = view.r;
    _q.setFromUnitVectors(_Y, st.ax);
    root.quaternion.copy(_q);
    root.scale.set(r * (1 + a * 0.5), r * (1 - a), r * (1 + a * 0.5));
    // the bottom stays on the track
    root.position.copy(st.ax).multiplyScalar(-r * a);
    _qi.copy(_q).invert();
    spin.quaternion.premultiply(_qi);
  };
  return {
    root,
    spin,
    mats: [skin, heart, fizz],
    // after the view has turned spin to the ball's turn
    update(view, b) {
      const now = performance.now() / 1000;
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      if (st.pv && dt > 0) {
        // a landing: speed into the track lost all at once
        _n.set(b.gnx, b.gny, b.gnz);
        if (_n.lengthSq() > 0.5) {
          _n.normalize();
          const into = -(st.pv[0] * _n.x + st.pv[1] * _n.y + st.pv[2] * _n.z) + (b.vx * _n.x + b.vy * _n.y + b.vz * _n.z);
          if (into > 1.6) {
            st.ax.lerp(_n, 0.7).normalize();
            st.v += Math.min(4.5, into * 0.32) * wob;
          }
          // and a little jiggle from rolling
          const sp = Math.hypot(b.vx, b.vy, b.vz);
          if (b.inContact) st.v += (Math.random() - 0.5) * sp * 0.035 * wob;
        }
      }
      st.pv = [b.vx, b.vy, b.vz];
      if (dt > 0) spring(dt);
      shape(view);
    },
    tick(view) {
      const now = performance.now() / 1000;
      if (view._ballSeen && now - view._ballSeen < 0.3) return;
      // on a pedestal: a slow breathing wobble, and a squish now and then
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      st.ax.set(0, 1, 0);
      if (Math.random() < dt * 0.35) st.v += 1.6 * wob;
      spring(dt);
      const q = spin.quaternion.clone();
      shape(view);
      spin.quaternion.copy(q);
    },
  };
}

const _sphs = new Map();
function sphere(w, h) {
  const k = w + ':' + h;
  if (!_sphs.has(k)) _sphs.set(k, new THREE.SphereGeometry(1, w, h));
  return _sphs.get(k);
}

// ---------------------------------------------------------------- spiky
// spikes evenly spread (a Fibonacci sphere) on a ball, coloured from the
// body out to their tips; or, fluffy, soft tufts packed all over
function spikyGeometry(o, c0, c1, seed) {
  const fluffy = o.style === 'fluff';
  const n = Math.max(12, Math.min(fluffy ? 220 : 90, Math.round(o.n || (fluffy ? 150 : 42))));
  const len = Math.max(0.12, Math.min(0.48, o.len ?? 0.3));
  return cached(`spiky:${fluffy}:${n}:${len.toFixed(2)}:${c0}:${c1}:${seed}`, () => {
    const body = col(c0), tip = col(c1 || c0);
    const rnd = seeded(seed);
    const core = fluffy ? 0.66 : 1 - len;
    const parts = [paint(new THREE.IcosahedronGeometry(core, 3), body)];
    const golden = Math.PI * (3 - Math.sqrt(5));
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, rr = Math.sqrt(1 - y * y), th = golden * i;
      dir.set(Math.cos(th) * rr, y, Math.sin(th) * rr);
      let g;
      if (fluffy) {
        // a soft tuft standing out from the ball, two-tone at random
        const s = 0.1 + rnd() * 0.05;
        g = new THREE.IcosahedronGeometry(1, 1);
        g.scale(s, s * 1.9, s);
        g.translate(0, 1 - s * 1.9, 0);
        g = paint(g, rnd() < 0.3 ? tip : body);
      } else {
        const base = Math.max(0.05, Math.min(0.16, 0.95 / Math.sqrt(n)));
        const h = len + 0.06;
        g = new THREE.ConeGeometry(base, h, 8, 1);
        g.translate(0, core - 0.06 + h / 2, 0);
        g = paint(g, (x, yy, z, tmp) => tmp.copy(body).lerp(tip, Math.max(0, Math.min(1, (yy - core) / len)) ** 1.5));
      }
      q.setFromUnitVectors(up, dir);
      g.applyQuaternion(q);
      parts.push(g);
    }
    for (const p of parts) if (p.attributes.uv) p.deleteAttribute('uv');
    return mergeGeometries(parts);
  });
}
function buildSpiky(def) {
  const o = { ...ODD_DEFAULTS.spiky, ...def.odd };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.style === 'fluff' ? 0.95 : Math.max(0.2, def.finish?.rough ?? 0.45), metalness: 0, ...glowOf(def, def.colors[0]) });
  const mesh = new THREE.Mesh(spikyGeometry(o, def.colors[0], def.colors[1], def.seed), mat);
  return { root: mesh, spin: mesh, mats: [mat] };
}

// ---------------------------------------------------------------- bands
// rubber bands round a ball: flat ribbons on great circles, each tipped at
// random, each a hair further out than the last so crossings lie on top
function bandsGeometry(o, cols, seed) {
  const n = Math.max(6, Math.min(36, Math.round(o.n || 18)));
  return cached(`bands:${n}:${cols.slice(0, 5).join()}:${seed}`, () => {
    const rnd = seeded(seed + 3);
    const parts = [paint(new THREE.IcosahedronGeometry(0.93, 3), col(cols[0]).multiplyScalar(0.7))];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const R = 0.948 + (i / n) * 0.012;
      const g = new THREE.TorusGeometry(R, 0.03, 5, 48);
      g.scale(1, 1, 2.6);
      e.set(rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2);
      q.setFromEuler(e);
      g.applyQuaternion(q);
      parts.push(paint(g, col(cols[Math.floor(rnd() * 5) % 5])));
    }
    return mergeGeometries(parts);
  });
}
function buildBands(def) {
  const o = { ...ODD_DEFAULTS.bands, ...def.odd };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: Math.max(0.3, def.finish?.rough ?? 0.55), metalness: 0, ...glowOf(def, def.colors[0]) });
  const mesh = new THREE.Mesh(bandsGeometry(o, def.colors, def.seed), mat);
  return { root: mesh, spin: mesh, mats: [mat] };
}

// ---------------------------------------------------------------- dice
// an icosahedron (or dodecahedron) with its faces numbered like a real die
// (opposite faces add up to one more than the sides), numbers from a
// small texture of cells, one per face
const _diceTex = new Map();
function diceTexture(sides, bg, fg) {
  const k = `${sides}:${bg}:${fg}`;
  if (_diceTex.has(k)) return _diceTex.get(k);
  const C = 5, Rw = Math.ceil(sides / C), S = 128;
  const cv = document.createElement('canvas');
  cv.width = C * S;
  cv.height = Rw * S;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${Math.round(S * (sides === 20 ? 0.36 : 0.42))}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  for (let i = 0; i < sides; i++) {
    const x = (i % C) * S + S / 2, y = Math.floor(i / C) * S + S / 2;
    g.fillText(String(i + 1), x, y + S * 0.02);
    // 6 and 9 underlined, as on real dice
    if (i + 1 === 6 || i + 1 === 9) g.fillRect(x - S * 0.1, y + S * 0.19, S * 0.2, S * 0.035);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  _diceTex.set(k, t);
  if (_diceTex.size > 16) _diceTex.delete(_diceTex.keys().next().value);
  return t;
}
function diceGeometry(sides) {
  return cached('dice:' + sides, () => {
    const g0 = sides === 12 ? new THREE.DodecahedronGeometry(1.08, 0) : new THREE.IcosahedronGeometry(1.08, 0);
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position;
    const nTri = p.count / 3;
    const v = (i) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    // the faces: triangles grouped by which way they face
    const faces = [];
    for (let t = 0; t < nTri; t++) {
      const a = v(t * 3), b = v(t * 3 + 1), c = v(t * 3 + 2);
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      let f = faces.find((F) => F.n.dot(n) > 0.999);
      if (!f) faces.push((f = { n, tris: [], pts: [] }));
      f.tris.push(t);
      f.pts.push(a, b, c);
    }
    // numbers: opposite faces add up to sides + 1
    const left = faces.slice();
    let next = 1;
    while (left.length) {
      const f = left.shift();
      const oi = left.findIndex((F) => F.n.dot(f.n) < -0.999);
      f.num = next;
      if (oi >= 0) left.splice(oi, 1)[0].num = sides + 1 - next;
      next++;
    }
    const C = 5, Rw = Math.ceil(sides / C);
    const uv = new Float32Array(p.count * 2);
    for (const f of faces) {
      const ctr = f.pts.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / f.pts.length);
      // the number stands up toward the face's first corner
      const upv = f.pts[0].clone().sub(ctr).normalize();
      const rt = upv.clone().cross(f.n).normalize();
      const reach = Math.max(...f.pts.map((q) => q.distanceTo(ctr)));
      const i = f.num - 1, cu = ((i % C) + 0.5) / C, cvv = 1 - (Math.floor(i / C) + 0.5) / Rw;
      const k = 0.5 / reach;
      for (const t of f.tris)
        for (let j = 0; j < 3; j++) {
          const q = v(t * 3 + j).sub(ctr);
          uv[(t * 3 + j) * 2] = cu + (q.dot(rt) * k) / C;
          uv[(t * 3 + j) * 2 + 1] = cvv + (q.dot(upv) * k) / Rw;
        }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  });
}
function buildDice(def) {
  const o = { ...ODD_DEFAULTS.dice, ...def.odd };
  const sides = o.sides === 12 ? 12 : 20;
  const mat = new THREE.MeshStandardMaterial({ map: typeof document !== 'undefined' ? diceTexture(sides, def.colors[0], def.colors[1] || '#ffffff') : null, roughness: Math.max(0.08, def.finish?.rough ?? 0.25), metalness: 0, flatShading: true, ...glowOf(def, def.colors[0]) });
  const mesh = new THREE.Mesh(diceGeometry(sides), mat);
  return { root: mesh, spin: mesh, mats: [mat] };
}

// ---------------------------------------------------------------- hamster
// The critter: soft shapes in its fur colour (forward is +z, the ball's
// centre the origin, the floor of the ball at y = -1). Its feet are apart
// so they can run.
const CRITTERS = {
  hamster: {
    parts: (f) => [
      ['body', [0, -0.56, -0.02], [0.33, 0.29, 0.4], f],
      ['belly', [0, -0.62, 0.1], [0.24, 0.2, 0.28], 'white'],
      ['head', [0, -0.38, 0.3], [0.24, 0.22, 0.23], f],
      ['cheekL', [0.13, -0.46, 0.38], [0.1, 0.09, 0.09], 'cream'],
      ['cheekR', [-0.13, -0.46, 0.38], [0.1, 0.09, 0.09], 'cream'],
      ['earL', [0.14, -0.18, 0.24], [0.07, 0.08, 0.04], 'pink'],
      ['earR', [-0.14, -0.18, 0.24], [0.07, 0.08, 0.04], 'pink'],
      ['eyeL', [0.1, -0.32, 0.49], [0.04, 0.045, 0.03], 'black'],
      ['eyeR', [-0.1, -0.32, 0.49], [0.04, 0.045, 0.03], 'black'],
      ['nose', [0, -0.38, 0.535], [0.03, 0.025, 0.025], 'pink'],
      ['tail', [0, -0.5, -0.42], [0.05, 0.05, 0.05], f],
    ],
    feet: [0.16, -0.85, 0.2, 0.07, 'pink'],
  },
  bunny: {
    parts: (f) => [
      ['body', [0, -0.56, -0.04], [0.32, 0.3, 0.38], f],
      ['belly', [0, -0.6, 0.08], [0.22, 0.2, 0.26], 'white'],
      ['head', [0, -0.34, 0.26], [0.22, 0.21, 0.22], f],
      ['earL', [0.08, -0.02, 0.18], [0.055, 0.2, 0.035], f, -0.25],
      ['earR', [-0.08, -0.02, 0.18], [0.055, 0.2, 0.035], f, -0.25],
      ['earLin', [0.08, -0.02, 0.21], [0.032, 0.15, 0.02], 'pink', -0.25],
      ['earRin', [-0.08, -0.02, 0.21], [0.032, 0.15, 0.02], 'pink', -0.25],
      ['eyeL', [0.1, -0.3, 0.44], [0.04, 0.045, 0.03], 'black'],
      ['eyeR', [-0.1, -0.3, 0.44], [0.04, 0.045, 0.03], 'black'],
      ['nose', [0, -0.36, 0.48], [0.03, 0.022, 0.022], 'pink'],
      ['tail', [0, -0.5, -0.43], [0.1, 0.1, 0.1], 'white'],
    ],
    feet: [0.15, -0.86, 0.2, 0.075, 'white'],
  },
  chick: {
    parts: (f) => [
      ['body', [0, -0.55, -0.02], [0.36, 0.33, 0.38], f],
      ['head', [0, -0.27, 0.16], [0.24, 0.23, 0.23], f],
      ['tuft', [0, -0.03, 0.14], [0.05, 0.08, 0.05], f],
      ['beak', [0, -0.29, 0.41], [0.07, 0.05, 0.08], 'orange'],
      ['wingL', [0.33, -0.55, -0.02], [0.06, 0.18, 0.24], f],
      ['wingR', [-0.33, -0.55, -0.02], [0.06, 0.18, 0.24], f],
      ['eyeL', [0.1, -0.22, 0.36], [0.04, 0.045, 0.03], 'black'],
      ['eyeR', [-0.1, -0.22, 0.36], [0.04, 0.045, 0.03], 'black'],
    ],
    feet: [0.13, -0.87, 0.12, 0.075, 'orange'],
  },
};
const CRITTER_COLS = { white: '#fbf7f2', cream: '#ffe2c4', pink: '#ff9cb0', black: '#16161c', orange: '#ff8a1f' };

function critterGeometry(kind, fur) {
  return cached(`critter:${kind}:${fur}`, () => {
    const spec = CRITTERS[kind] || CRITTERS.hamster;
    const parts = [];
    for (const [, p, s, c, tilt] of spec.parts(fur)) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      g.scale(s[0], s[1], s[2]);
      if (tilt) g.rotateX(tilt);
      g.translate(p[0], p[1], p[2]);
      parts.push(paint(g, col(CRITTER_COLS[c] || c)));
    }
    return mergeGeometries(parts);
  });
}
function buildHamster(def) {
  const o = { ...ODD_DEFAULTS.hamster, ...def.odd };
  const kind = CRITTERS[o.critter] ? o.critter : 'hamster';
  const spec = CRITTERS[kind];
  const fur = def.colors[0];
  const trim = col(def.colors[1] || '#2ec4f1');
  const shellMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trim, roughness: Math.max(0.15, def.finish?.rough ?? 0.3), ...glowOf(def, def.colors[1] || '#2ec4f1') });
  const furMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const footMat = new THREE.MeshStandardMaterial({ color: col(CRITTER_COLS[spec.feet[4]]), roughness: 0.8 });
  // the ball: a clear shell, a band round it and a round hatch
  const spin = new THREE.Group();
  const shell = new THREE.Mesh(sphere(40, 28), shellMat);
  shell.renderOrder = 3;
  shell.userData.shadow = false;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.99, 0.035, 8, 72), trimMat);
  band.rotation.x = Math.PI / 2;
  const hatch = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.03, 8, 40), trimMat);
  hatch.position.set(0.94, 0, 0);
  hatch.rotation.y = Math.PI / 2;
  spin.add(shell, band, hatch);
  // the critter, upright, its feet apart: big in its ball (scaled up from
  // the floor of the ball)
  const upright = new THREE.Group();
  const crit = new THREE.Group();
  crit.scale.setScalar(1.4);
  crit.position.y = 0.4 * 0.93;
  upright.add(crit);
  const bodyMesh = new THREE.Mesh(critterGeometry(kind, fur), furMat);
  const hop = new THREE.Group();
  hop.add(bodyMesh);
  crit.add(hop);
  const [fx, fy, fz, fr] = spec.feet;
  const feet = [];
  const footGeo = sphere(10, 8);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const m = new THREE.Mesh(footGeo, footMat);
    m.scale.set(fr, fr * 0.7, fr * 1.2);
    m.userData.base = [sx * fx, fy, sz * fz];
    m.position.set(sx * fx, fy, sz * fz);
    feet.push(m);
    crit.add(m);
  }
  const root = new THREE.Group();
  root.add(spin, upright);
  const st = { yaw: 0, phase: 0, t: 0, lean: 0 };
  const pose = (speed, dt, air) => {
    // feet in pairs, front and back out of step; a little hop each stride
    const ph = st.phase;
    feet.forEach((m, i) => {
      const [bx, by, bz] = m.userData.base;
      const s = Math.sin(ph + (i < 2 ? 0 : Math.PI) + (i % 2 ? 0.4 : 0));
      const amt = Math.min(1, speed * 0.25) * (air ? 1.5 : 1);
      m.position.set(bx, by + Math.max(0, -Math.cos(ph + (i < 2 ? 0 : Math.PI))) * 0.05 * amt, bz + s * 0.1 * amt);
    });
    hop.position.y = Math.abs(Math.sin(ph)) * 0.03 * Math.min(1, speed * 0.3);
    st.lean += (Math.min(0.3, speed * 0.035) - st.lean) * Math.min(1, dt * 6);
    hop.rotation.x = st.lean;
  };
  return {
    root,
    spin,
    upright,
    mats: [shellMat, trimMat, furMat, footMat],
    update(view, b) {
      const now = performance.now() / 1000;
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      const vh = Math.hypot(b.vx, b.vz);
      // faces the way it's going
      if (vh > 0.3) {
        const want = Math.atan2(b.vx, b.vz);
        let d = want - st.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        st.yaw += d * Math.min(1, dt * 7);
      }
      upright.rotation.set(0, st.yaw, 0);
      // runs as fast as the ball rolls (legs a blur in the air)
      const air = !b.inContact;
      st.phase += (vh / Math.max(0.2, b.r)) * dt * 0.9 + (air ? dt * 18 : 0);
      pose(vh, dt, air);
    },
    tick(view) {
      const now = performance.now() / 1000;
      if (view._ballSeen && now - view._ballSeen < 0.3) return;
      // on a pedestal: looking about, a little shuffle now and then
      const t = now;
      const dt = st.t ? Math.min(0.05, now - st.t) : 0;
      st.t = now;
      st.yaw = Math.sin(t * 0.7) * 0.55;
      upright.rotation.set(0, st.yaw, 0);
      const shuffle = Math.max(0, Math.sin(t * 0.9)) ** 6;
      st.phase += dt * 9 * shuffle;
      pose(1.2 * shuffle, dt, false);
    },
  };
}

// ----------------------------------------------------------------
const BUILD = { disco: buildDisco, jelly: buildJelly, spiky: buildSpiky, bands: buildBands, dice: buildDice, hamster: buildHamster };

export function buildOdd(def) {
  const kind = BUILD[def.odd?.kind] ? def.odd.kind : 'disco';
  const o = BUILD[kind](def);
  o.kind = kind;
  o.dispose = () => {
    for (const m of o.mats) m.dispose();
  };
  return o;
}
