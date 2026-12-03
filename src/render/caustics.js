// Marble caustics: the light a glass marble gathers onto the track.
//
// A clear marble is a ball lens. Sunlight through it gathers into a bright
// spot inside its own shadow: a tight spot with a rim before the focus, a
// wider glow past it. Blue bends more than red, so the edge has a rainbow
// fringe. The spot's shape comes from rays traced through a sphere
// (causticLUT.js), so it is right for every sun height, on every slope of
// track, and as a marble lifts off the track and the spot spreads out.
//
// Every marble throws something different:
//   clear glass        a sharp spot in the glass's tint, rainbow-edged
//   bubbles            the same, with dark specks (bubbles knock light aside)
//   coloured insides   cat's eye, swirl, core, treasure, helix, smoke: the spot
//                      carries their colours and turns as the marble rolls
//   ink                a rainbow (or palette) swirl
//   rainbow shells     rainbow rings
//   opal               a pastel shimmer
//   glitter            sparkles that glint as the marble turns
//   snow globe         soft and speckled, with a green blob for the tree
//   dark glass         galaxy, lava, aurora, night-blue: little light gets
//                      through, so only a faint coloured glow
//   frosted            no focus at all: a soft, wide glow through the shadow
//   glowing finishes   a pool of the marble's own light round it, sun or no sun
//   painted, pearl, metal, bricks: no caustic (just their shadow)
// No caustic for a marble in shade (no sun reaches it). Weaker at night
// (moonlight), strong under the harsh space sun, bigger for big marbles.
// The beam stops at the surface the marble is on, so it never shines
// through onto track further below.
//
// The track (and the studio's felt and pedestals) adds the light in its own
// shader: withCaustics(material).

import * as THREE from 'three';
import { LUT, LUT_DATA } from './causticLUT.js';
import { INTERIORS } from '../marbles/catalog.js';

export const LENS_MAX = 10;
export const GLOW_MAX = 6;

const vecs = (n) => Array.from({ length: n }, () => new THREE.Vector4());
export const LENS = {
  uLensN: { value: 0 },
  uLensP: { value: vecs(LENS_MAX) }, // centre, radius
  uLensQ: { value: vecs(LENS_MAX) }, // orientation (the insides turn with the marble)
  uLensT: { value: vecs(LENS_MAX) }, // light let through (rgb, sun + shade folded in), beam length / R
  uLensA: { value: vecs(LENS_MAX) }, // inside colour 1, kind
  uLensB: { value: vecs(LENS_MAX) }, // inside colour 2, frost
  uLensC: { value: vecs(LENS_MAX) }, // inside colour 3, inside scale
  uLensD: { value: vecs(LENS_MAX) }, // inside colour 4, inside twist
  uGlowN: { value: 0 },
  uGlowP: { value: vecs(GLOW_MAX) }, // centre, radius
  uGlowC: { value: vecs(GLOW_MAX) }, // light colour * strength
  uLensSun: { value: new THREE.Vector3(0, 1, 0) }, // toward the sun
  uLensSunCol: { value: new THREE.Color(1, 1, 1) }, // sun colour * intensity
  uLensLUT: { value: null },
};

function lutTexture() {
  if (LENS.uLensLUT.value) return LENS.uLensLUT.value;
  const bin = atob(LUT_DATA);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const t = new THREE.DataTexture(data, LUT.w, LUT.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  LENS.uLensLUT.value = t;
  return t;
}

const f = (x) => x.toFixed(4);
const PARS = /* glsl */ `
#define LENS_MAX ${LENS_MAX}
#define GLOW_MAX ${GLOW_MAX}
uniform int uLensN;
uniform vec4 uLensP[LENS_MAX];
uniform vec4 uLensQ[LENS_MAX];
uniform vec4 uLensT[LENS_MAX];
uniform vec4 uLensA[LENS_MAX];
uniform vec4 uLensB[LENS_MAX];
uniform vec4 uLensC[LENS_MAX];
uniform vec4 uLensD[LENS_MAX];
uniform int uGlowN;
uniform vec4 uGlowP[GLOW_MAX];
uniform vec4 uGlowC[GLOW_MAX];
uniform vec3 uLensSun;
uniform vec3 uLensSunCol;
uniform sampler2D uLensLUT;
varying vec3 vLensWorld;

// rotate v by the inverse of the unit quaternion q (world -> marble)
vec3 lensRot(vec4 q, vec3 v) {
  vec3 u = -q.xyz;
  vec3 t = 2.0 * cross(u, v);
  return v + q.w * t + cross(u, t);
}
float lensHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
vec3 lensHue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

// what the inside of marble i does to the light passing through the
// marble-space point m (|m| <= 1, in the middle of the marble): a colour
// filter (above 1 only for glints)
vec3 lensInside(int i, vec3 m) {
  vec4 A = uLensA[i], B = uLensB[i], C = uLensC[i], D = uLensD[i];
  int kind = int(A.w + 0.5);
  float sc = C.w, tw = D.w;
  float r = length(m);
  float rxz = length(m.xz);
  float ang = atan(m.z, m.x);
  if (kind == ${INTERIORS.bubbles}) { // bubbles knock light aside: dark specks
    vec3 g = m * 5.5 + 3.0;
    float h = lensHash(floor(g));
    return vec3(1.0 - 0.8 * step(0.68, h) * smoothstep(0.34, 0.14, length(fract(g) - 0.5)));
  }
  if (kind == ${INTERIORS.petals}) { // cat's eye: a coloured blade for each vane
    float n = max(2.0, floor(sc + 0.5));
    float a = ang - tw * m.y;
    float sector = 3.14159 / n;
    float s = mod(a + sector * 0.5, sector) - sector * 0.5;
    float k = floor((a + sector * 0.5) / sector);
    float blade = smoothstep(0.55, 0.15, abs(s) / sector * 2.0) * smoothstep(1.0, 0.7, r);
    return mix(vec3(1.0), mod(k, 2.0) < 1.0 ? A.rgb : B.rgb, blade * 0.9);
  }
  if (kind == ${INTERIORS.ribbons}) { // swirl: twisted coloured bands
    float a = ang - tw * m.y;
    float bands = max(2.0, floor(sc + 0.5));
    float s = sin(a * bands);
    float which = sin(a * bands * 0.5 + 1.3);
    vec3 c = which > 0.3 ? A.rgb : which > -0.3 ? B.rgb : C.rgb;
    float rib = smoothstep(0.2, 0.8, s) * smoothstep(0.15, 0.4, rxz);
    float core = smoothstep(0.16, 0.06, rxz);
    return mix(mix(vec3(1.0), c, rib * 0.85), D.rgb, core * 0.8);
  }
  if (kind == ${INTERIORS.ink}) { // ink: a rainbow (or the palette) swirled through
    float hue = fract(ang / 6.2832 * 2.0 + r * 1.1 + m.y * 0.6);
    vec3 c = lensHue(hue);
    if (tw > 0.5) {
      float h4 = hue * 4.0;
      c = h4 < 1.0 ? mix(A.rgb, B.rgb, h4) : h4 < 2.0 ? mix(B.rgb, C.rgb, h4 - 1.0) : h4 < 3.0 ? mix(C.rgb, D.rgb, h4 - 2.0) : mix(D.rgb, A.rgb, h4 - 3.0);
    }
    return mix(vec3(1.0), c, 0.85);
  }
  if (kind == ${INTERIORS.galaxy}) { // galaxy: spiral arms, a pale heart
    float arm = cos(2.0 * (ang - log(rxz + 0.05) * 2.6));
    vec3 c = mix(A.rgb, B.rgb, arm * 0.5 + 0.5);
    return mix(c, vec3(1.0, 0.95, 0.85), smoothstep(0.3, 0.0, r));
  }
  if (kind == ${INTERIORS.lava}) { // lava: hot colours
    return mix(B.rgb, A.rgb, smoothstep(0.0, 0.6, r));
  }
  if (kind == ${INTERIORS.opal}) { // opal: a pastel shimmer
    float hue = fract(r * 1.8 + m.y * 0.5 + sin(ang * 3.0) * 0.08);
    return mix(A.rgb, mix(vec3(1.0), lensHue(hue), 0.55), 0.8);
  }
  if (kind == ${INTERIORS.core}) { // a coloured core in the middle
    float core = smoothstep(0.5 * sc, 0.5 * sc - 0.12, r);
    return mix(vec3(1.0), mix(A.rgb, B.rgb, smoothstep(-0.5, 0.5, m.y)), core * 0.9);
  }
  if (kind == ${INTERIORS.figure}) { // treasure: the figure's colour in the middle
    return mix(vec3(1.0), A.rgb, smoothstep(0.45, 0.3, r) * 0.85);
  }
  if (kind == ${INTERIORS.glitter}) { // glitter: glints that move as the marble turns
    vec3 g = m * 9.0 + 7.0;
    vec3 cell = floor(g);
    float h = lensHash(cell);
    float d = length(fract(g) - 0.5);
    float glint = step(0.6, h) * smoothstep(0.3, 0.05, d);
    return vec3(0.75) + glint * 3.0 * mix(A.rgb, B.rgb, lensHash(cell + 1.7));
  }
  if (kind == ${INTERIORS.aurora}) { // aurora: coloured sheets
    float s = sin(m.x * 3.0 + m.z * 1.7);
    return mix(A.rgb, B.rgb, m.y * 0.5 + 0.5) * (0.6 + 0.4 * smoothstep(0.3, 0.9, s));
  }
  if (kind == ${INTERIORS.snow}) { // snow globe: speckles, and the little tree
    vec3 g = m * 8.0 + 5.0;
    float flake = step(0.7, lensHash(floor(g))) * smoothstep(0.35, 0.15, length(fract(g) - 0.5));
    float ty = m.y + 0.47;
    float tree = step(rxz, 0.3 * (1.0 - ty)) * step(0.08, ty) * step(ty, 0.68);
    vec3 c = mix(vec3(1.0), vec3(0.2, 0.75, 0.35), tree * 0.8);
    return c * (1.0 - flake * 0.55);
  }
  if (kind == ${INTERIORS.helix}) { // double helix: two coloured strands
    float a = m.y * (4.0 + sc);
    vec2 c1 = vec2(cos(a), sin(a)) * 0.35;
    float d1 = length(m.xz - c1), d2 = length(m.xz + c1);
    float strand = smoothstep(0.2, 0.06, min(d1, d2));
    return mix(vec3(1.0), d1 < d2 ? A.rgb : B.rgb, strand * 0.85);
  }
  if (kind == ${INTERIORS.smoke}) { // smoke: soft mottled colour
    float n = sin(m.x * 4.1 + sin(m.y * 3.3)) * sin(m.z * 3.7 + m.y * 2.0);
    return mix(vec3(1.0), mix(A.rgb, B.rgb, n * 0.5 + 0.5), 0.55);
  }
  if (kind == ${INTERIORS.shells}) { // rainbow shells: rainbow rings
    return mix(vec3(1.0), lensHue(fract(r * 1.5 + 0.1)), 0.75);
  }
  return vec3(1.0);
}

// light the marbles throw on the surface at P (world) facing N
vec3 lensLight(vec3 P, vec3 N) {
  vec3 L = uLensSun;
  float nl = dot(N, L);
  vec3 sum = vec3(0.0);
  if (nl > 0.0) {
    for (int i = 0; i < LENS_MAX; i++) {
      if (i >= uLensN) break;
      vec4 cp = uLensP[i];
      vec4 tz = uLensT[i];
      vec3 d = cp.xyz - P;
      float s = dot(d, L); // how far behind the marble P is, along the light
      float R = cp.w;
      if (s <= 0.0 || s > tz.w * R) continue;
      vec3 o = L * s - d; // from the beam's axis out to P
      float rho = length(o) / R;
      if (rho > ${f(LUT.rho)}) continue;
      float z = s / R;
      vec2 uv = vec2(rho / ${f(LUT.rho)} * ${f(LUT.w - 1)} + 0.5, (clamp(z, ${f(LUT.z0)}, ${f(LUT.z1)}) - ${f(LUT.z0)}) / ${f(LUT.z1 - LUT.z0)} * ${f(LUT.h - 1)} + 0.5) / vec2(${f(LUT.w)}, ${f(LUT.h)});
      vec3 lut = texture(uLensLUT, uv).rgb;
      // focused light is many times the sun; squeeze the brightest part so
      // the spot keeps its colour instead of burning to white (the faint
      // halo stays as it is)
      vec3 I = lut * lut * ${f(LUT.cap)};
      I = 6.0 * I / (I + 6.0);
      // frosted glass has no focus: the light comes through as a soft glow
      float fr = uLensB[i].w;
      if (fr > 0.0) I = mix(I, vec3(0.55 * smoothstep(1.05, 0.1, rho) / (1.0 + 0.25 * max(z - 1.0, 0.0))), fr);
      // the insides colour the light; the image flips past the focus
      vec3 filt = vec3(1.0);
      if (uLensA[i].w > 0.5) {
        float w = max(abs(1.0 - z / 1.5), 0.2);
        vec3 mb = o / (R * w) * (z > 1.5 ? -1.0 : 1.0);
        float ml = length(mb);
        if (ml > 1.0) mb /= ml;
        filt = lensInside(i, lensRot(uLensQ[i], mb));
      }
      // the beam fades out where the surface under the marble should be
      float end = smoothstep(tz.w, tz.w - 0.35, z);
      sum += tz.rgb * filt * I * end;
    }
    sum *= uLensSunCol * nl;
  }
  // glowing marbles light up the track round them
  for (int i = 0; i < GLOW_MAX; i++) {
    if (i >= uGlowN) break;
    vec4 gp = uGlowP[i];
    vec3 d = gp.xyz - P;
    float dd = dot(d, d);
    float R = gp.w;
    if (dd > 36.0 * R * R) continue;
    float dist = sqrt(dd);
    float facing = clamp(dot(N, d / max(dist, 1e-4)) * 0.85 + 0.15, 0.0, 1.0);
    sum += uGlowC[i].rgb * (R * R / max(dd, R * R)) * facing * smoothstep(6.0 * R, 3.5 * R, dist);
  }
  return sum;
}
`;

const APPLY = /* glsl */ `
#include <lights_fragment_end>
if (uLensN + uGlowN > 0) {
  vec3 lensN = inverseTransformDirection(normal, viewMatrix);
  vec3 lensE = lensLight(vLensWorld, lensN);
  reflectedLight.directDiffuse += lensE * BRDF_Lambert(material.diffuseContribution) + lensE * material.specularColorBlended * 0.08;
}
`;

// Patch a compiled standard/physical material's shader to receive caustics.
// Call from onBeforeCompile (chains with other patches).
export function injectCaustics(sh) {
  if (!sh.fragmentShader.includes('#include <lights_physical_fragment>')) return;
  lutTexture();
  Object.assign(sh.uniforms, LENS);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLensWorld;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      {
        vec4 lw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        vLensWorld = (modelMatrix * lw).xyz;
      }`,
    );
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <lights_fragment_end>', APPLY);
}

export function withCaustics(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    injectCaustics(sh);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => key + '+caustics';
  return mat;
}

// ---- what each marble does to light ---------------------------------------
const _c = new THREE.Color();
const lin = (hex) => _c.set(hex || '#ffffff').clone(); // THREE.Color is linear inside

// Per design: does it focus light (and how), and does it glow? Kept on the
// view and rebuilt when the design changes.
export function opticsOf(def) {
  const fin = def.finish || {};
  const glow = fin.glow || 0;
  const cols = def.colors && def.colors.length ? def.colors : ['#ffffff'];
  const out = { lens: false, glow: 0, glowCol: null };
  if (glow > 0.01) {
    // the shader glows in a mix of the base colour and the glow colour
    const gc = lin(cols[0]).lerp(lin(fin.glowColor || '#ffffff'), 0.5);
    out.glowCol = gc;
    out.glow = def.type === 'glass' ? glow * 0.55 : def.type === 'bricks' ? glow * 0.35 : glow;
  }
  if (def.type !== 'glass') return out;
  out.lens = true;
  const kind = INTERIORS[def.inner?.id] || 0;
  out.kind = kind;
  // light through the glass takes its tint, deeper than the surface shows
  // (it crosses the whole marble); a dark tint lets little through
  const tint = lin(def.tint || '#ffffff');
  out.T = new THREE.Color(tint.r * tint.r, tint.g * tint.g, tint.b * tint.b).multiplyScalar(0.95);
  out.frost = Math.min(1, (fin.frost || 0) + (kind === INTERIORS.snow ? 0.35 : 0) + (kind === INTERIORS.smoke ? 0.2 : 0));
  out.cols = [0, 1, 2, 3].map((i) => lin(cols[i % cols.length]));
  out.scale = def.inner?.scale ?? 1.2;
  out.twist = def.inner?.twist ?? 0;
  return out;
}

const _q = new THREE.Quaternion();
const _cand = [];
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _sph = new THREE.Sphere();

// Fill the uniforms for this frame. items: { x, y, z, r, quat, optics,
// light (0..1, 0 = in shade), beam (how far the light runs behind the
// centre before it meets the surface below, in radii; 0 = none) }.
export function updateCaustics(items, env, camera) {
  lutTexture();
  LENS.uLensSun.value.copy(env.sunDir);
  LENS.uLensSunCol.value.copy(env.sun.color).multiplyScalar(env.sun.intensity);
  const cam = camera.position;
  // only marbles on screen (with room for the light they throw), nearest
  // first: far-off spots are too small to see
  camera.updateMatrixWorld();
  _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_pm);
  _cand.length = 0;
  for (const it of items) {
    if (!it.optics) continue;
    _sph.center.set(it.x, it.y, it.z);
    _sph.radius = it.r * (it.optics.glow ? 6 : 3.5);
    if (!_frustum.intersectsSphere(_sph)) continue;
    it._d = (it.x - cam.x) ** 2 + (it.y - cam.y) ** 2 + (it.z - cam.z) ** 2;
    _cand.push(it);
  }
  _cand.sort((a, b) => a._d - b._d);
  let n = 0, g = 0;
  const U = LENS;
  for (const it of _cand) {
    const o = it.optics;
    if (o.lens && n < LENS_MAX && it.beam > 0 && it.light > 0.02) {
      U.uLensP.value[n].set(it.x, it.y, it.z, it.r);
      const q = it.quat || _q.identity();
      U.uLensQ.value[n].set(q.x, q.y, q.z, q.w);
      const k = it.light;
      U.uLensT.value[n].set(o.T.r * k, o.T.g * k, o.T.b * k, it.beam);
      const c = o.cols;
      U.uLensA.value[n].set(c[0].r, c[0].g, c[0].b, o.kind);
      U.uLensB.value[n].set(c[1].r, c[1].g, c[1].b, o.frost);
      U.uLensC.value[n].set(c[2].r, c[2].g, c[2].b, o.scale);
      U.uLensD.value[n].set(c[3].r, c[3].g, c[3].b, o.twist);
      n++;
    }
    if (o.glow > 0 && g < GLOW_MAX) {
      U.uGlowP.value[g].set(it.x, it.y, it.z, it.r);
      const s = o.glow * 2.6;
      U.uGlowC.value[g].set(o.glowCol.r * s, o.glowCol.g * s, o.glowCol.b * s, 0);
      g++;
    }
  }
  U.uLensN.value = n;
  U.uGlowN.value = g;
}

export function clearCaustics() {
  LENS.uLensN.value = 0;
  LENS.uGlowN.value = 0;
}
