// What stands around a course: palm trees and the sea, snowy pines and
// snowmen, moon rocks and planets, lollipops and gumdrops, cacti and mesas.
// All of it in a ring outside the course (and outside the lap lift's tower),
// so nothing can get in a marble's way; instanced, so a scene costs a
// handful of draw calls.

import * as THREE from 'three';
import { RNG } from '../rng.js';

export class Scenery {
  // kind: a SCENES key; r0: inner radius (past the course and the lift)
  constructor(scene, kind, seed, r0) {
    this.scene = scene;
    this.kind = kind;
    this.group = new THREE.Group();
    this.group.name = 'scenery';
    scene.add(this.group);
    this.rng = new RNG('scenery:' + seed);
    this.r0 = r0;
    this.r1 = r0 + 110;
    this.snow = null;
    const build = { meadow: this.meadow, beach: this.beach, snow: this.snowy, space: this.space, candy: this.candy, desert: this.desert }[kind];
    if (build) build.call(this);
  }

  // positions on the ring: [x, z, scale, yaw]
  spots(n, rMin = this.r0, rMax = this.r1, minScale = 0.8, maxScale = 1.4) {
    const rng = this.rng;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = rng.float(0, Math.PI * 2);
      // more of them near the course, thinning out toward the horizon
      const u = rng.float(0, 1);
      const r = rMin + (rMax - rMin) * u * u;
      out.push([Math.cos(a) * r, Math.sin(a) * r, rng.float(minScale, maxScale), rng.float(0, Math.PI * 2)]);
    }
    return out;
  }

  // one instanced mesh per part; parts share the spots
  place(spots, parts) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const local = new THREE.Matrix4();
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geo, part.mat, spots.length);
      spots.forEach(([x, z, s, yaw], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        p.set(x, 0, z);
        sc.set(s, s, s);
        m.compose(p, q, sc);
        if (part.local) m.multiply(part.local);
        mesh.setMatrixAt(i, m);
        if (part.colors) mesh.setColorAt(i, new THREE.Color(part.colors[i % part.colors.length]));
      });
      if (part.colors) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    void local;
  }

  mat(color, o = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, flatShading: !!o.flat, ...(o.extra || {}) });
  }

  // ---------------------------------------------------------------- meadow
  meadow() {
    const trees = this.spots(46, this.r0, this.r1, 1.7, 2.8);
    this.place(trees, [
      { geo: new THREE.CylinderGeometry(0.35, 0.5, 3.2, 7).translate(0, 1.6, 0), mat: this.mat(0x7a5232) },
      { geo: new THREE.IcosahedronGeometry(2.2, 1).translate(0, 4.4, 0), mat: this.mat(0xffffff, { flat: true }), colors: [0x4caf50, 0x5fbf4a, 0x3f9d4a, 0x6cc25a] },
    ]);
    const bushes = this.spots(40, this.r0 - 2, this.r1 * 0.7, 1.1, 2.0);
    this.place(bushes, [{ geo: new THREE.IcosahedronGeometry(1, 1).scale(1.3, 0.8, 1.3).translate(0, 0.5, 0), mat: this.mat(0xffffff, { flat: true }), colors: [0x5cbf4f, 0x7acb5a, 0x48a447] }]);
  }

  // ---------------------------------------------------------------- beach
  beach() {
    // the sea, from just past the sand out to the horizon
    const sea = new THREE.Mesh(new THREE.RingGeometry(this.r0 + 42, 820, 96, 1), new THREE.MeshStandardMaterial({ color: 0x1f9fd0, roughness: 0.08, metalness: 0.1 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = 0.06;
    this.group.add(sea);
    const foam = new THREE.Mesh(new THREE.RingGeometry(this.r0 + 40, this.r0 + 43.5, 96, 1), new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.6 }));
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.07;
    this.group.add(foam);
    // palms: a leaning trunk and a crown of long leaves
    const palms = this.spots(30, this.r0, this.r0 + 36, 1.6, 2.4);
    const trunk = new THREE.CylinderGeometry(0.22, 0.38, 6, 7).translate(0, 3, 0);
    trunk.rotateZ(0.18);
    const leaf = new THREE.SphereGeometry(1, 8, 4).scale(2.6, 0.18, 0.6).translate(2.2, 0, 0);
    const leaves = [];
    for (let k = 0; k < 6; k++) leaves.push(leaf.clone().rotateZ(-0.35).rotateY((k / 6) * Math.PI * 2).translate(-1.05, 5.9, 0));
    this.place(palms, [
      { geo: trunk, mat: this.mat(0x9a6b3c) },
      { geo: mergeAll(leaves), mat: this.mat(0x2fa84f, { flat: true }) },
    ]);
    // beach umbrellas
    const umb = this.spots(14, this.r0, this.r0 + 30, 1.5, 1.9);
    this.place(umb, [
      { geo: new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6).translate(0, 1.3, 0), mat: this.mat(0xffffff) },
      { geo: new THREE.ConeGeometry(1.7, 0.7, 12, 1, true).translate(0, 2.7, 0), mat: this.mat(0xffffff, { extra: { side: THREE.DoubleSide } }), colors: [0xff4d5e, 0xffd23f, 0x2fb8ff, 0x3ccf6e, 0xff7ac8] },
    ]);
    // sandcastles
    const castles = this.spots(8, this.r0, this.r0 + 25, 1.5, 2.2);
    const tower = new THREE.CylinderGeometry(0.5, 0.6, 1.4, 8).translate(0, 0.7, 0);
    this.place(castles, [{ geo: mergeAll([tower, tower.clone().translate(1.2, 0, 0), tower.clone().translate(0.6, 0, 1), new THREE.BoxGeometry(1.8, 0.8, 1.4).translate(0.6, 0.4, 0.4)]), mat: this.mat(0xe2c27e, { flat: true }) }]);
  }

  // ---------------------------------------------------------------- snow
  snowy() {
    const pines = this.spots(60, this.r0, this.r1, 1.6, 2.9);
    const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 8).translate(0, y, 0);
    this.place(pines, [
      { geo: new THREE.CylinderGeometry(0.25, 0.3, 1.2, 6).translate(0, 0.6, 0), mat: this.mat(0x6b4a2e) },
      { geo: mergeAll([cone(2.0, 2.6, 2.1), cone(1.6, 2.2, 3.4), cone(1.1, 1.9, 4.6)]), mat: this.mat(0x2f6b4a, { flat: true }) },
      { geo: mergeAll([cone(1.1, 0.9, 3.9), cone(0.7, 0.8, 5.25)]), mat: this.mat(0xf6fbff, { flat: true }) },
    ]);
    // snowmen
    const men = this.spots(7, this.r0, this.r0 + 30, 1.7, 2.1);
    this.place(men, [
      { geo: mergeAll([new THREE.SphereGeometry(1, 16, 12).translate(0, 1, 0), new THREE.SphereGeometry(0.72, 16, 12).translate(0, 2.4, 0), new THREE.SphereGeometry(0.5, 16, 12).translate(0, 3.45, 0)]), mat: this.mat(0xffffff, { rough: 0.9 }) },
      { geo: new THREE.ConeGeometry(0.1, 0.6, 8).rotateX(Math.PI / 2).translate(0, 3.45, 0.75), mat: this.mat(0xff7a1a) },
      { geo: mergeAll([new THREE.SphereGeometry(0.07, 8, 6).translate(-0.17, 3.6, 0.44), new THREE.SphereGeometry(0.07, 8, 6).translate(0.17, 3.6, 0.44)]), mat: this.mat(0x15181f) },
    ]);
    // falling snow round the camera
    const N = 1400;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = this.rng.float(-35, 35);
      pos[i * 3 + 1] = this.rng.float(0, 40);
      pos[i * 3 + 2] = this.rng.float(-35, 35);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }));
    pts.frustumCulled = false;
    this.group.add(pts);
    this.snow = { pts, pos, base: pos.slice() };
  }

  // ---------------------------------------------------------------- space
  space() {
    // craters: a raised rim round a darker hollow
    const craters = this.spots(36, this.r0 - 4, this.r1, 1.6, 4.2);
    this.place(craters, [
      { geo: new THREE.TorusGeometry(2.2, 0.45, 6, 24).rotateX(Math.PI / 2).scale(1, 0.5, 1), mat: this.mat(0x9a9eaa, { flat: true }) },
      { geo: new THREE.CircleGeometry(2.1, 24).rotateX(-Math.PI / 2).translate(0, 0.04, 0), mat: this.mat(0x6c707c) },
    ]);
    const rocks = this.spots(40, this.r0, this.r1, 0.9, 2.4);
    this.place(rocks, [{ geo: new THREE.DodecahedronGeometry(1, 0).scale(1.2, 0.7, 1).translate(0, 0.4, 0), mat: this.mat(0x7d818c, { flat: true }) }]);
    // planets in the sky (not fogged: they're far away and meant to be seen)
    const planets = [
      { r: 70, d: 520, a: 0.6, e: 0.32, c: 0x6fa8ff, ring: true },
      { r: 34, d: 480, a: 2.4, e: 0.2, c: 0xff9a5a },
      { r: 18, d: 430, a: 4.1, e: 0.45, c: 0xb58cff },
    ];
    for (const pl of planets) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(pl.r, 48, 32), new THREE.MeshStandardMaterial({ color: pl.c, roughness: 0.8, fog: false, emissive: pl.c, emissiveIntensity: 0.12 }));
      m.position.set(Math.cos(pl.a) * Math.cos(pl.e) * pl.d, Math.sin(pl.e) * pl.d, Math.sin(pl.a) * Math.cos(pl.e) * pl.d);
      this.group.add(m);
      if (pl.ring) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(pl.r * 1.35, pl.r * 2.1, 64), new THREE.MeshStandardMaterial({ color: 0xe8d9b5, roughness: 0.9, side: THREE.DoubleSide, fog: false, transparent: true, opacity: 0.85 }));
        ring.position.copy(m.position);
        ring.rotation.set(-1.2, 0.3, 0.2);
        this.group.add(ring);
      }
    }
  }

  // ---------------------------------------------------------------- candy
  candy() {
    const lolly = this.spots(26, this.r0, this.r1 * 0.8, 2.2, 3.6);
    this.place(lolly, [
      { geo: new THREE.CylinderGeometry(0.12, 0.12, 4.5, 8).translate(0, 2.25, 0), mat: this.mat(0xffffff, { rough: 0.4 }) },
      { geo: new THREE.CylinderGeometry(1.5, 1.5, 0.35, 32).rotateX(Math.PI / 2).translate(0, 5.6, 0), mat: new THREE.MeshStandardMaterial({ map: swirlTexture(), roughness: 0.25 }) },
    ]);
    const drops = this.spots(60, this.r0 - 3, this.r1, 1.3, 2.8);
    this.place(drops, [{ geo: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1), mat: this.mat(0xffffff, { rough: 0.25 }), colors: [0xff4d5e, 0xffd23f, 0x3ccf6e, 0x2fb8ff, 0xb05cff, 0xff7ac8, 0xff9a3a] }]);
    // candy canes
    const canes = this.spots(12, this.r0, this.r1 * 0.7, 2.2, 3.0);
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 3, 0), new THREE.Vector3(0, 5, 0), new THREE.Vector3(0.6, 5.8, 0), new THREE.Vector3(1.3, 5.6, 0), new THREE.Vector3(1.6, 4.9, 0)]);
    this.place(canes, [{ geo: new THREE.TubeGeometry(path, 48, 0.3, 10, false), mat: new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.3 }) }]);
  }

  // ---------------------------------------------------------------- desert
  desert() {
    const cacti = this.spots(36, this.r0, this.r1 * 0.85, 1.6, 2.6);
    const arm = (side, y) => mergeAll([new THREE.CylinderGeometry(0.32, 0.32, 1.2, 8).rotateZ(Math.PI / 2).translate(side * 0.75, y, 0), new THREE.CylinderGeometry(0.3, 0.32, 1.6, 8).translate(side * 1.3, y + 0.7, 0), new THREE.SphereGeometry(0.3, 8, 6).translate(side * 1.3, y + 1.5, 0)]);
    this.place(cacti, [{ geo: mergeAll([new THREE.CylinderGeometry(0.5, 0.55, 4.2, 10).translate(0, 2.1, 0), new THREE.SphereGeometry(0.5, 10, 6).translate(0, 4.2, 0), arm(1, 1.8), arm(-1, 2.5)]), mat: this.mat(0x3f9d4a, { rough: 0.8 }) }]);
    // mesas on the horizon
    const mesas = this.spots(9, this.r1 + 40, this.r1 + 170, 1.1, 1.7);
    this.place(mesas, [{ geo: new THREE.CylinderGeometry(9, 12, 14, 9).translate(0, 7, 0), mat: this.mat(0xc46a3e, { flat: true }) }]);
    const rocks = this.spots(30, this.r0, this.r1, 1.0, 2.2);
    this.place(rocks, [{ geo: new THREE.DodecahedronGeometry(1, 0).scale(1.3, 0.75, 1).translate(0, 0.4, 0), mat: this.mat(0xb9764a, { flat: true }) }]);
  }

  // per frame: snowfall follows the camera
  update(dt, camera) {
    const s = this.snow;
    if (!s) return;
    const p = s.pos, b = s.base;
    const t = (this.t = (this.t || 0) + dt);
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < p.length; i += 3) {
      const fall = (b[i + 1] - t * 2.2) % 40;
      p[i] = cx + ((b[i] + Math.sin(t * 0.6 + i) * 0.6 + 35) % 70) - 35;
      p[i + 1] = cy - 15 + (fall < 0 ? fall + 40 : fall);
      p[i + 2] = cz + ((b[i + 2] + 35) % 70) - 35;
    }
    s.pts.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.scene.remove(this.group);
  }
}

// merge plain geometries (positions + normals + uvs)
function mergeAll(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

let _swirl = null;
function swirlTexture() {
  if (_swirl) return _swirl;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const cols = ['#ff4d5e', '#ffffff', '#ffd23f', '#ffffff', '#2fb8ff', '#ffffff', '#3ccf6e', '#ffffff'];
  for (let k = 0; k < 64; k++) {
    x.beginPath();
    x.moveTo(64, 64);
    x.arc(64, 64, 64, (k / 64) * Math.PI * 2 + k * 0.05, ((k + 1) / 64) * Math.PI * 2 + (k + 1) * 0.05 + 0.02);
    x.fillStyle = cols[Math.floor(k / 2) % cols.length];
    x.fill();
  }
  _swirl = new THREE.CanvasTexture(c);
  _swirl.colorSpace = THREE.SRGBColorSpace;
  return _swirl;
}

let _stripes = null;
function stripeTexture() {
  if (_stripes) return _stripes;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#e8203a';
  for (let i = -64; i < 128; i += 16) {
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i + 8, 0);
    x.lineTo(i + 8 + 24, 64);
    x.lineTo(i + 24, 64);
    x.fill();
  }
  _stripes = new THREE.CanvasTexture(c);
  _stripes.colorSpace = THREE.SRGBColorSpace;
  _stripes.wrapS = _stripes.wrapT = THREE.RepeatWrapping;
  _stripes.repeat.set(8, 1);
  return _stripes;
}
