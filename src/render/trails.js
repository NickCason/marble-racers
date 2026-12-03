// Race trails (def.trail): what a marble leaves behind it as it rolls -
//   sparkles  twinkling stars in its own colours
//   rainbow   a rainbow ribbon streaming out behind it
//   fire      flames and sparks, curling up into smoke
//   bubbles   soap bubbles that float up and wobble
//   hearts    little hearts that drift up
// Every particle of every marble is one point cloud drawn in one go (a
// shape per kind in its shader; sparkles and fire add light, bubbles and
// hearts sit on top); a rainbow is a ribbon through where the marble has
// been, turned to face the camera.
//
// update(dt, items, camera): items { trail, x, y, z, vx, vy, vz, r, colors,
// on, demo } - demo: shown as if moving (the workshop), the trail
// streaming away from it.

import * as THREE from 'three';

const KIND = { sparkles: 0, fire: 1, bubbles: 2, hearts: 3 };
const N = 2400;
const MEM = 40; // rainbow: points of the ribbon

const VERT = /* glsl */ `
attribute vec4 aCol;   // rgb, kind
attribute vec3 aLife;  // life left 0..1, size, seed
varying vec4 vCol;
varying vec3 vLife;
uniform float uScale;
void main() {
  vCol = aCol;
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float k = aCol.w;
  float s = aLife.y;
  // fire grows then shrinks; bubbles grow; sparkles twinkle
  if (k < 0.5) s *= 0.55 + 0.45 * sin(aLife.z * 40.0 + aLife.x * 30.0);
  else if (k < 1.5) s *= 0.4 + 0.9 * aLife.x;
  else if (k < 2.5) s *= 1.1 - 0.4 * aLife.x;
  // (smaller right in front of the camera: never a blot over the marble)
  s *= smoothstep(0.6, 2.4, -mv.z);
  gl_PointSize = aLife.x > 0.0 ? clamp(s * uScale / -mv.z, 0.0, 64.0) : 0.0;
}
`;
const FRAG = /* glsl */ `
varying vec4 vCol;
varying vec3 vLife;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p.y = -p.y;
  float r = length(p);
  float k = vCol.w;
  float life = vLife.x;
  vec3 c = vCol.rgb;
  float a = 0.0;      // how much it covers (sits on top)
  float glow = 0.0;   // how much light it adds
  if (k < 0.5) {
    // a four-pointed star with a soft heart
    float arms = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.2);
    glow = (arms + exp(-r * r * 18.0)) * 0.8 * min(1.0, life * 2.5);
    c = mix(c, vec3(1.0), 0.45);
  } else if (k < 1.5) {
    // a flame: yellow-white heart, orange, red, then a puff of smoke
    float f = exp(-r * r * 3.2);
    vec3 hot = mix(vec3(0.9, 0.18, 0.04), vec3(1.0, 0.85, 0.35), smoothstep(0.45, 0.95, life));
    if (life < 0.3) {
      a = f * 0.3 * (life / 0.3);
      c = vec3(0.2);
    } else {
      // flame sits on top, with only a little light of its own (piled up,
      // it stays orange instead of burning out to white)
      float k2 = smoothstep(0.3, 0.5, life);
      a = f * 0.62 * k2;
      glow = f * 0.38 * k2;
      c = hot;
    }
  } else if (k < 2.5) {
    // a soap bubble: a thin rainbow rim, a little window of light
    float rim = smoothstep(0.62, 0.86, r) * smoothstep(1.0, 0.88, r);
    float ang = atan(p.y, p.x);
    vec3 film = 0.6 + 0.4 * cos(6.2832 * (vec3(0.0, 0.33, 0.67) + ang * 0.25 + r * 1.5));
    float hi = smoothstep(0.16, 0.0, length(p - vec2(-0.35, 0.35)));
    a = (rim * 0.75 + hi * 0.9 + 0.06 * step(r, 1.0)) * min(1.0, life * 3.0);
    c = mix(film, vec3(1.0), hi);
  } else {
    // a heart
    vec2 q = vec2(abs(p.x) * 1.15, p.y * 1.1 + 0.25);
    float h = (q.x * q.x + q.y * q.y - 0.42);
    float d = h * h * h - q.x * q.x * q.y * q.y * q.y;
    a = smoothstep(0.012, -0.012, d) * min(1.0, life * 3.0);
    c = mix(c, vec3(1.0), smoothstep(0.25, 0.0, length(p - vec2(-0.3, 0.3))) * 0.6);
  }
  if (a + glow < 0.004) discard;
  // premultiplied: glow adds, cover sits on top (blend: one, one - alpha)
  gl_FragColor = vec4(c * (a + glow), a);
  #include <colorspace_fragment>
}
`;

const RIBBON_VERT = /* glsl */ `
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const RIBBON_FRAG = /* glsl */ `
varying vec2 vUv;
void main() {
  // six stripes across, fading toward the tail
  float s = floor(clamp(vUv.y, 0.0, 0.999) * 6.0);
  vec3 c = s < 1.0 ? vec3(1.0, 0.25, 0.3) : s < 2.0 ? vec3(1.0, 0.6, 0.15) : s < 3.0 ? vec3(1.0, 0.88, 0.2) : s < 4.0 ? vec3(0.25, 0.85, 0.4) : s < 5.0 ? vec3(0.2, 0.65, 1.0) : vec3(0.6, 0.35, 1.0);
  // (clamped: a hair past the tail, pow of a negative is NaN on some GPUs)
  float a = pow(clamp(1.0 - vUv.x, 0.0, 1.0), 1.3) * 0.9 * smoothstep(0.0, 0.08, vUv.x + 0.02);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`;

// the kinds that are particles (the rest: the rainbow ribbon)
export const TRAIL_PARTICLES = Object.keys(KIND);

export class Trails {
  constructor(scene) {
    this.scene = scene;
    this.pos = new Float32Array(N * 3);
    this.col = new Float32Array(N * 4);
    this.life = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.max = new Float32Array(N); // life length (s)
    this.age = new Float32Array(N);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.ribbonMat = new THREE.ShaderMaterial({ vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.ribbons = new Map(); // item -> { mesh, pts }
    this.live = 0;
    this._c = new THREE.Color();
  }

  _emit(it, kind, n) {
    const r = it.r;
    const sp = Math.hypot(it.vx, it.vy, it.vz) || 1;
    const bx = -it.vx / sp, by = -it.vy / sp, bz = -it.vz / sp;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % N;
      const rnd = () => Math.random() * 2 - 1;
      const j = i * 3;
      // from just behind it, spread over its size
      this.pos[j] = it.x + bx * r * 0.6 + rnd() * r * 0.55;
      this.pos[j + 1] = it.y + by * r * 0.6 + rnd() * r * 0.45;
      this.pos[j + 2] = it.z + bz * r * 0.6 + rnd() * r * 0.55;
      let vx = rnd() * 0.5, vy = rnd() * 0.5, vz = rnd() * 0.5, life = 0.7, size = r * 0.55;
      const col = this._c.set(it.colors[Math.floor(Math.random() * Math.min(3, it.colors.length))] || '#ffffff');
      if (kind === KIND.sparkles) { vy -= 0.4; life = 0.55 + Math.random() * 0.4; size = r * (0.45 + Math.random() * 0.4); }
      else if (kind === KIND.fire) { vy += 1.4 + Math.random(); life = 0.45 + Math.random() * 0.3; size = r * (0.8 + Math.random() * 0.5); col.set('#ff8a1f'); }
      else if (kind === KIND.bubbles) { vy += 0.5 + Math.random() * 0.5; life = 1.1 + Math.random() * 0.6; size = r * (0.35 + Math.random() * 0.45); col.set('#ffffff'); }
      else if (kind === KIND.hearts) { vy += 0.7 + Math.random() * 0.4; life = 0.9 + Math.random() * 0.4; size = r * (0.45 + Math.random() * 0.3); if (Math.random() < 0.5) col.set(Math.random() < 0.5 ? '#ff4f9a' : '#ff2d55'); }
      // the workshop: it stays put, so the trail streams away instead
      if (it.demo) { vx += it.demo[0]; vy += it.demo[1]; vz += it.demo[2]; }
      this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
      const c = i * 4;
      this.col[c] = col.r; this.col[c + 1] = col.g; this.col[c + 2] = col.b; this.col[c + 3] = kind;
      this.life[j] = 1; this.life[j + 1] = size; this.life[j + 2] = Math.random();
      this.max[i] = life;
      this.age[i] = 0;
    }
  }

  update(dt, items, camera, pixelH = 800) {
    this.mat.uniforms.uScale.value = pixelH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    let live = 0;
    // the particles
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      if (this.life[j] <= 0) continue;
      this.age[i] += dt;
      const L = 1 - this.age[i] / this.max[i];
      if (L <= 0) {
        this.life[j] = 0;
        continue;
      }
      live++;
      const kind = this.col[i * 4 + 3];
      // bubbles wobble, fire curls up and slows, sparkles drift down
      if (kind === KIND.bubbles) this.vel[j] += Math.sin(this.age[i] * 9 + i) * dt * 1.2;
      const damp = kind === KIND.fire ? 1.5 : 0.8;
      this.vel[j] -= this.vel[j] * damp * dt;
      this.vel[j + 2] -= this.vel[j + 2] * damp * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      this.life[j] = L;
    }
    // new ones, as far as each marble has come
    const seen = new Set();
    for (const it of items) {
      const kind = KIND[it.trail];
      if (it.trail === 'rainbow') {
        seen.add(it);
        this._ribbon(it, camera);
        continue;
      }
      if (kind === undefined || !it.on) continue;
      const sp = it.demo ? Math.hypot(...it.demo) : Math.hypot(it.vx, it.vy, it.vz);
      if (sp < 0.8) continue;
      it._acc = (it._acc || 0) + sp * dt * (kind === KIND.fire ? 11 : kind === KIND.sparkles ? 6 : 3.2);
      const n = Math.min(12, Math.floor(it._acc));
      it._acc -= n;
      if (n > 0) this._emit(it, kind, n);
    }
    // ribbons of marbles gone, or no longer rainbow
    for (const [it, rb] of this.ribbons) {
      if (seen.has(it)) continue;
      this.scene.remove(rb.mesh);
      rb.mesh.geometry.dispose();
      this.ribbons.delete(it);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aCol.needsUpdate = true;
    g.attributes.aLife.needsUpdate = true;
    this.live = live;
  }

  _ribbon(it, camera) {
    let rb = this.ribbons.get(it);
    if (!rb) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MEM * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('aUv', new THREE.BufferAttribute(new Float32Array(MEM * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let i = 0; i < MEM - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      const mesh = new THREE.Mesh(g, this.ribbonMat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      this.scene.add(mesh);
      rb = { mesh, pts: [] };
      this.ribbons.set(it, rb);
    }
    const P = rb.pts;
    if (it.demo) {
      // the workshop: a ribbon streaming out behind, with a lazy wave
      P.length = 0;
      const t = performance.now() / 1000;
      const sp = Math.hypot(...it.demo) || 1;
      for (let i = 0; i < MEM; i++) {
        const d = i * 0.09;
        P.push([it.x + (it.demo[0] / sp) * d, it.y - it.r * 0.15 + Math.sin(t * 3 - d * 2.2) * it.r * 0.25 * Math.min(1, d), it.z + (it.demo[2] / sp) * d]);
      }
    } else {
      // where it's been: a point each time it's moved on a little
      const last = P[0];
      const jump = last && Math.hypot(it.x - last[0], it.y - last[1], it.z - last[2]);
      if (!it.on || jump > 4) P.length = 0;
      if (it.on && (!last || jump > 0.12)) {
        P.unshift([it.x, it.y - it.r * 0.15, it.z]);
        if (P.length > MEM) P.length = MEM;
      } else if (last && it.on) {
        last[0] = it.x; last[1] = it.y - it.r * 0.15; last[2] = it.z;
      }
    }
    const pos = rb.mesh.geometry.attributes.position.array, uv = rb.mesh.geometry.attributes.aUv.array;
    const cam = camera.position;
    const w = it.r * 0.85;
    const n = P.length;
    for (let i = 0; i < MEM; i++) {
      const p = P[Math.min(i, n - 1)] || [it.x, it.y, it.z];
      const a = P[Math.max(0, Math.min(i - 1, n - 1))] || p, b = P[Math.min(i + 1, n - 1)] || p;
      // across the ribbon: square to its way and to the camera
      const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const cx = cam.x - p[0], cy = cam.y - p[1], cz = cam.z - p[2];
      let sx = ty * cz - tz * cy, sy = tz * cx - tx * cz, sz = tx * cy - ty * cx;
      const sl = Math.hypot(sx, sy, sz) || 1;
      // (narrowing to a point at the tail)
      const k = (w * (1 - (i / (MEM - 1)) * 0.5)) / sl;
      sx *= k; sy *= k; sz *= k;
      pos[i * 6] = p[0] + sx; pos[i * 6 + 1] = p[1] + sy; pos[i * 6 + 2] = p[2] + sz;
      pos[i * 6 + 3] = p[0] - sx; pos[i * 6 + 4] = p[1] - sy; pos[i * 6 + 5] = p[2] - sz;
      const u = n > 1 ? Math.min(1, i / (n - 1)) : 1;
      uv[i * 4] = u; uv[i * 4 + 1] = 0;
      uv[i * 4 + 2] = u; uv[i * 4 + 3] = 1;
    }
    rb.mesh.geometry.attributes.position.needsUpdate = true;
    rb.mesh.geometry.attributes.aUv.needsUpdate = true;
    rb.mesh.visible = n > 1;
  }

  clear() {
    this.life.fill(0);
    for (const [, rb] of this.ribbons) rb.pts.length = 0;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
    for (const [, rb] of this.ribbons) {
      this.scene.remove(rb.mesh);
      rb.mesh.geometry.dispose();
    }
    this.ribbonMat.dispose();
  }
}
