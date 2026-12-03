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
//   ink                blobs of rainbow (or palette) ink with clear gaps,
//                      stacked like stained glass through the whole marble
//   rainbow shells     rainbow rings
//   opal               a pastel shimmer
//   glitter            sparkles that glint as the marble turns
//   snow globe         soft and speckled, with a green blob for the tree
//   dark glass         galaxy, lava, aurora, night-blue: little light gets
//                      through, so only a faint coloured glow
//   frosted            no focus at all: a soft, wide glow through the shadow
//   glowing finishes   a pool of the marble's own light round it, sun or no sun
//   mirror ball        spots of sun thrown all round it, one per tile that
//                      catches it, dancing as it rolls (render/oddMarbles.js)
//   jelly              a soft glow of its colour through its shadow
//   painted, pearl, metal, bricks: no caustic (just their shadow)
// The insides are cast through the whole marble, not one slice of it, and
// upside down (a ball lens turns the picture over); inks, smoke, aurora and
// opal stack along the light like layers of coloured glass. Where the
// insides bend light together they throw bright threads, a little apart for
// each colour, that slide and churn as the marble rolls.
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
export const DISCO_MAX = 3;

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
  uDiscoN: { value: 0 },
  uDiscoP: { value: vecs(DISCO_MAX) }, // centre, radius
  uDiscoQ: { value: vecs(DISCO_MAX) }, // orientation (the tiles turn with it)
  uDiscoC: { value: vecs(DISCO_MAX) }, // light (rgb), rows of tiles (< 0: rainbow tiles)
  uLensSun: { value: new THREE.Vector3(0, 1, 0) }, // toward the sun
  uLensSunCol: { value: new THREE.Color(1, 1, 1) }, // sun colour * intensity
  uLensLUT: { value: null },
  uLensNoise: { value: null }, // smooth 3D noise (noiseTexture)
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

// Smooth 3D noise from a small 2D texture (the usual trick: each texel
// holds its own random value and the next slice's, the slices offset by
// (37, 17)): two noises per read, far cheaper than noise worked out in the
// shader. What the insides' ink, smoke and light-threads are made of.
function noiseTexture() {
  if (LENS.uLensNoise.value) return LENS.uLensNoise.value;
  const N = 256;
  let seed = 20261203;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24);
  const A = new Uint8Array(N * N), B = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) { A[k] = rnd(); B[k] = rnd(); }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4, k = y * N + x, k2 = ((y + 17) % N) * N + ((x + 37) % N);
      data[o] = A[k];
      data[o + 1] = A[k2];
      data[o + 2] = B[k];
      data[o + 3] = B[k2];
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  LENS.uLensNoise.value = t;
  return t;
}

const f = (x) => x.toFixed(4);
const PARS = /* glsl */ `
#define LENS_MAX ${LENS_MAX}
#define GLOW_MAX ${GLOW_MAX}
#define DISCO_MAX ${DISCO_MAX}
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
uniform int uDiscoN;
uniform vec4 uDiscoP[DISCO_MAX];
uniform vec4 uDiscoQ[DISCO_MAX];
uniform vec4 uDiscoC[DISCO_MAX];
uniform vec3 uLensSun;
uniform vec3 uLensSunCol;
uniform sampler2D uLensLUT;
uniform sampler2D uLensNoise;
varying vec3 vLensWorld;
// two smooth noises (0..1) at x, features a unit apart (noiseTexture)
vec2 lensNoise(vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = p.xy + vec2(37.0, 17.0) * p.z + f.xy;
  vec4 t = textureLod(uLensNoise, (uv + 0.5) / 256.0, 0.0);
  return mix(t.xz, t.yw, f.z);
}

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
// Where a marble's insides bend the light together: a web of bright
// threads, like sunlight through rippling water (the ridges of a smooth
// noise, two sizes). Each colour's threads lie a hair to one side of the
// next (a neighbouring level of the same noise), so they're rainbow-edged,
// as when blue bends more than red. Taken in the marble's own space, so it
// churns and slides as the marble tumbles.
vec3 lensWeb(vec3 p) {
  float n1 = lensNoise(p).x;
  float n2 = lensNoise(p * 2.13 + 1.7).y;
  vec3 a = 1.0 - abs(2.0 * (n1 + vec3(-0.02, 0.0, 0.02)) - 1.0);
  vec3 b = 1.0 - abs(2.0 * (n2 + vec3(-0.02, 0.0, 0.02)) - 1.0);
  a *= a; a *= a; a *= a; a *= a;
  b *= b; b *= b; b *= b; b *= b;
  return a + 0.7 * b;
}

// figures (treasure marbles), flat in the marble's xy plane
float lensStar(vec2 p) {
  float a = atan(p.x, p.y);
  float k = 6.2832 / 5.0;
  float m = abs(mod(a + k * 0.5, k) - k * 0.5);
  return length(p) - (0.2 + 0.27 * pow(max(0.0, 1.0 - m / (k * 0.5)), 1.6));
}
float lensHeart(vec2 p) {
  vec2 q = vec2(abs(p.x) * 1.0, p.y * 1.1 + 0.05);
  float y = q.y - sqrt(q.x) * 0.55;
  return sqrt(q.x * q.x + y * y) - 0.42;
}
float lensFlower(vec2 p) {
  float a = atan(p.y, p.x);
  return length(p) - (0.25 + 0.17 * abs(cos(a * 2.5)));
}
float lensMoon(vec2 p) {
  return max(length(p) - 0.42, -(length(p - vec2(0.18, 0.12)) - 0.36));
}

// What the inside of marble i does to light crossing it at the
// marble-space point m (|m| <= 1), Lm the light's direction in marble
// space: a colour (above 1 for glints). Clear glass passes white; the
// insides colour it - so a marble's shadow carries its insides, like
// stained glass.
// c: half the length of the light's path through the marble here - inks
// and the like (a medium filling it) are taken in three layers along it.
vec3 lensInside(int i, vec3 m, vec3 Lm, float c) {
  vec4 A = uLensA[i], B = uLensB[i], C = uLensC[i], D = uLensD[i];
  int kind = int(A.w + 0.5);
  float sc = C.w, tw = D.w;
  float r = length(m);
  float rxz = length(m.xz);
  float ang = atan(m.z, m.x);
  vec3 W = vec3(1.0);
  if (kind == ${INTERIORS.bubbles}) { // bubbles: little lenses, dark with a bright rim
    vec3 g = m * 4.2 + 3.0;
    vec3 cell = floor(g);
    float h = lensHash(cell);
    float dd = length(fract(g) - 0.5);
    float rr = 0.17 + 0.13 * lensHash(cell + 2.3);
    float on = step(0.5, h);
    return W * (1.0 - 0.85 * on * smoothstep(rr, rr - 0.05, dd)) + vec3(1.5) * on * smoothstep(0.06, 0.0, abs(dd - rr));
  }
  if (kind == ${INTERIORS.petals}) { // cat's eye: a coloured blade for each vane
    float n = max(2.0, floor(sc + 0.5));
    float a = ang - tw * m.y;
    float sector = 3.14159 / n;
    float s = mod(a + sector * 0.5, sector) - sector * 0.5;
    float k = floor((a + sector * 0.5) / sector);
    float blade = smoothstep(0.62, 0.22, abs(s) / sector * 2.0) * smoothstep(1.0, 0.78, r) * smoothstep(0.0, 0.1, r);
    return mix(W, (mod(k, 2.0) < 1.0 ? A.rgb : B.rgb) * 1.3, blade);
  }
  if (kind == ${INTERIORS.ribbons}) { // swirl: twisted bands of colour round a core
    float a = ang - tw * m.y;
    float bands = max(2.0, floor(sc + 0.5));
    float s = sin(a * bands);
    float which = sin(a * bands * 0.5 + 1.3);
    vec3 c = which > 0.3 ? A.rgb : which > -0.3 ? B.rgb : C.rgb;
    float rib = smoothstep(0.05, 0.55, s) * smoothstep(0.1, 0.3, rxz);
    return mix(mix(W, c * 1.3, rib), D.rgb * 1.2, smoothstep(0.2, 0.08, rxz));
  }
  if (kind == ${INTERIORS.ink}) { // ink: blobs of colour in clear glass, in 3D
    // the light crosses three layers of it, each colouring it in turn
    // (like stacked coloured glass): the picture is all of the inside, and
    // changes shape - not just turns - as the marble rolls
    vec3 acc = W;
    for (int k = 0; k < 3; k++) {
      vec3 p = m + Lm * (c * 0.6 * float(k - 1));
      vec2 wv = lensNoise(p * 1.1 + vec3(3.1, 1.7, 5.9)) - 0.5;
      vec2 n = lensNoise(p * (1.2 + 0.25 * sc) + vec3(wv.x, wv.y, wv.x - wv.y) * 1.5 + 7.3);
      float ink = smoothstep(0.36, 0.52, n.x);
      float hue = fract(n.y * 2.6 + p.y * 0.25);
      vec3 col = lensHue(hue);
      if (tw > 0.5) {
        float h4 = hue * 4.0;
        col = h4 < 1.0 ? mix(A.rgb, B.rgb, h4) : h4 < 2.0 ? mix(B.rgb, C.rgb, h4 - 1.0) : h4 < 3.0 ? mix(C.rgb, D.rgb, h4 - 2.0) : mix(D.rgb, A.rgb, h4 - 3.0);
      }
      acc *= mix(W, col * 1.2, ink * 0.9);
    }
    return acc;
  }
  if (kind == ${INTERIORS.galaxy}) { // galaxy: spiral arms, a pale heart, stars
    float arm = cos(2.0 * (ang - log(rxz + 0.05) * 2.6));
    vec3 c = mix(A.rgb, B.rgb, arm * 0.5 + 0.5) * (0.4 + 0.8 * smoothstep(0.1, 0.9, arm));
    vec3 g = m * 11.0 + 5.0;
    float st = step(0.85, lensHash(floor(g))) * smoothstep(0.22, 0.05, length(fract(g) - 0.5));
    return c * 1.3 + vec3(3.0) * st + vec3(1.0, 0.92, 0.8) * smoothstep(0.25, 0.0, r) * 1.4;
  }
  if (kind == ${INTERIORS.lava}) { // lava: glowing orange with dark cracks
    vec2 q2 = m.xz * 3.2 + m.y;
    float cr = abs(sin(q2.x * 2.1 + sin(q2.y * 1.7) * 1.4) * sin(q2.y * 2.3 + sin(q2.x * 1.3)));
    return mix(B.rgb, A.rgb, smoothstep(0.0, 0.7, r)) * (0.5 + 1.6 * smoothstep(0.14, 0.0, cr));
  }
  if (kind == ${INTERIORS.opal}) { // opal: a pastel shimmer, in layers
    vec3 acc = W;
    for (int k = 0; k < 3; k++) {
      vec3 p = m + Lm * (c * 0.6 * float(k - 1));
      float hue = fract(length(p) * 2.2 + p.y * 0.6 + lensNoise(p * 1.2 + 0.8).x * 1.2);
      acc *= mix(W, lensHue(hue) * 1.05, 0.3);
    }
    return acc;
  }
  if (kind == ${INTERIORS.core}) { // a coloured ball in the middle
    float rr = 0.5 * sc;
    return mix(W, mix(A.rgb, B.rgb, smoothstep(-0.5, 0.5, m.y)) * 1.35, smoothstep(rr, rr - 0.1, r));
  }
  if (kind == ${INTERIORS.figure}) { // treasure: the figure's shape, cast along the light
    if (abs(Lm.z) < 0.18) return W; // edge-on to the sun: no shape to cast
    vec3 hit = m - Lm * (m.z / Lm.z);
    vec2 q = hit.xy / max(0.3, sc);
    int k = int(tw + 0.5);
    float dd = k == 1 ? lensStar(q) : k == 2 ? lensFlower(q) : k == 3 ? lensMoon(q) : lensHeart(q - vec2(0.0, 0.05));
    return mix(W, A.rgb * 1.4, smoothstep(0.03, -0.03, dd));
  }
  if (kind == ${INTERIORS.glitter}) { // glitter: glints everywhere, moving as it turns
    vec3 g = m * 8.0 + 7.0;
    vec3 cell = floor(g);
    float glint = step(0.55, lensHash(cell)) * smoothstep(0.26, 0.04, length(fract(g) - 0.5));
    return vec3(0.8) + glint * 4.0 * mix(A.rgb, B.rgb, lensHash(cell + 1.7));
  }
  if (kind == ${INTERIORS.aurora}) { // aurora: coloured curtains, in layers
    vec3 acc = W;
    for (int k = 0; k < 3; k++) {
      vec3 p = m + Lm * (c * 0.6 * float(k - 1));
      float s = sin(p.x * 3.0 + p.z * 1.7 + sin(p.y * 2.0) + (lensNoise(p * 1.0 + 2.3).y - 0.5) * 3.0);
      acc *= mix(vec3(0.72), mix(A.rgb, B.rgb, p.y * 0.5 + 0.5) * 1.25, smoothstep(0.3, 0.95, s));
    }
    return acc;
  }
  if (kind == ${INTERIORS.snow}) { // snow globe: falling flakes, the little tree
    vec3 g = m * 7.0 + 5.0;
    float flake = step(0.62, lensHash(floor(g))) * smoothstep(0.3, 0.1, length(fract(g) - 0.5));
    float ty = m.y + 0.47;
    float tree = step(rxz, 0.3 * (1.0 - ty)) * step(0.08, ty) * step(ty, 0.68);
    return mix(W, vec3(0.12, 0.7, 0.28), tree * 0.9) * (1.0 - flake * 0.75);
  }
  if (kind == ${INTERIORS.helix}) { // double helix: two coloured strands, rungs between
    float a = m.y * (4.0 + sc);
    vec2 c1 = vec2(cos(a), sin(a)) * 0.35;
    float d1 = length(m.xz - c1), d2 = length(m.xz + c1);
    float strand = smoothstep(0.2, 0.07, min(d1, d2));
    float rung = smoothstep(0.05, 0.0, abs(fract(m.y * 3.0) - 0.5) - 0.42) * step(rxz, 0.35);
    return mix(mix(W, C.rgb * 1.2, rung * 0.7), (d1 < d2 ? A.rgb : B.rgb) * 1.3, strand);
  }
  if (kind == ${INTERIORS.smoke}) { // smoke: soft wisps of colour, in layers
    vec3 acc = W;
    for (int k = 0; k < 3; k++) {
      vec2 n = lensNoise((m + Lm * (c * 0.6 * float(k - 1))) * 1.1 + 0.8);
      acc *= mix(W, mix(A.rgb, B.rgb, n.y) * 1.1, 0.6 * smoothstep(0.3, 0.72, n.x));
    }
    return acc;
  }
  if (kind == ${INTERIORS.shells}) { // rainbow shells: rings of colour
    float ring = 1.0 - smoothstep(0.05, 0.16, abs(fract(r * (2.0 + sc)) - 0.5));
    return mix(W, lensHue(fract(r * 1.5 + 0.1)) * 1.35, 0.35 + 0.6 * ring);
  }
  return W;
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
      // 1. the focus: focused light is many times the sun; squeeze the
      // brightest part so the spot keeps its colour
      vec3 I = lut * lut * ${f(LUT.cap)};
      I = 6.0 * I / (I + 6.0);
      // frosted glass has no focus: the light comes through as a soft glow
      float fr = uLensB[i].w;
      if (fr > 0.0) I = mix(I, vec3(0.55 * smoothstep(1.05, 0.1, rho) / (1.0 + 0.25 * max(z - 1.0, 0.0))), fr);
      // 2. the shadow carries the insides, like stained glass
      float wp = 0.9 + 0.16 * max(z - 1.0, 0.0);
      float pr = rho / wp;
      float disc = smoothstep(1.0, 0.7, pr);
      vec4 q = uLensQ[i];
      bool inner = uLensA[i].w > 0.5;
      vec3 filt = vec3(1.0);
      if (pr < 1.05) {
        vec3 mp = o / (R * wp);
        // a ball lens turns the picture over, and stretches it toward the
        // edge: what lands here came through the far side of the marble
        vec3 Lm = lensRot(q, -L);
        vec3 mm = lensRot(q, -mp * (1.0 + 0.3 * dot(mp, mp)));
        if (inner) {
          filt = lensInside(i, mm, Lm, sqrt(max(0.0, 1.0 - dot(mm, mm))));
          // and bright threads where the insides bend it together, in the
          // light's own colour
          vec3 web = lensWeb(mm * 1.45 + vec3(0.53, 2.71, 1.37));
          filt *= 1.0 + web * (1.7 * smoothstep(1.0, 0.5, pr));
        }
      }
      // clear glass: mostly the focus; insides: mostly their picture - as
      // light, brighter than the track round it
      vec3 light = filt * (I * (inner ? 0.5 : 1.0) + disc * (inner ? 1.45 : 0.2));
      // the beam fades out where the surface under the marble should be
      float end = smoothstep(tz.w, tz.w - 0.35, z);
      sum += tz.rgb * light * end;
    }
    sum *= uLensSunCol * nl;
  }
  // mirror balls throw spots of sun all round them. The tile that sends
  // the sun to P faces halfway between the sun and P (seen from the ball):
  // find the tile nearest that way - the same rows and tiles as the ball's
  // own - and P is lit if it's in that tile's beam. A flat mirror sends a
  // beam its own size, so a spot is a tile wide wherever it lands.
  for (int i = 0; i < DISCO_MAX; i++) {
    if (i >= uDiscoN) break;
    vec4 cp = uDiscoP[i];
    vec3 d = P - cp.xyz;
    float dist = length(d);
    float R = cp.w;
    if (dist < R * 1.05 || dist > R * 16.0) continue;
    vec3 dn = d / dist;
    float facing = dot(N, -dn);
    if (facing <= 0.0) continue;
    vec4 q = uDiscoQ[i];
    vec4 C = uDiscoC[i];
    float rows = abs(C.w);
    vec3 nw = vec3(0.0);
    float row = 0.0, k = 0.0, n = 4.0;
    // the tile: seen from the centre first, then again from that tile
    // (close to the ball the tile itself is a fair way from the centre)
    vec3 from = cp.xyz;
    for (int it = 0; it < 2; it++) {
      vec3 hv = normalize(P - from + 1e-5) + uLensSun;
      vec3 hm = lensRot(q, hv * inversesqrt(max(dot(hv, hv), 1e-8)));
      float lat = asin(clamp(hm.y, -1.0, 1.0));
      row = clamp(floor((lat / 3.14159265 + 0.5) * rows), 0.0, rows - 1.0);
      float latC = ((row + 0.5) / rows - 0.5) * 3.14159265;
      n = max(4.0, floor(2.0 * rows * cos(latC) + 0.5));
      k = floor(atan(hm.z, hm.x) / 6.2831853 * n + 0.5);
      float lonC = k / n * 6.2831853;
      vec3 nc = vec3(cos(latC) * cos(lonC), sin(latC), cos(latC) * sin(lonC));
      nw = lensRot(vec4(-q.xyz, q.w), nc);
      from = cp.xyz + nw * R;
    }
    // that tile's beam: the sun reflected off it, a tile wide
    vec3 rb = reflect(-uLensSun, nw);
    vec3 d2 = P - from;
    float along = dot(d2, rb);
    if (along <= 0.0) continue;
    float off = length(d2 - rb * along);
    float w = 3.14159265 / rows * R * 0.85;
    float spot = smoothstep(w * 0.5, w * 0.3, off) * step(0.05, dot(nw, uLensSun));
    if (spot <= 0.0) continue;
    vec3 tc = C.w < 0.0 ? 0.3 + 0.8 * lensHue(fract(row * 0.618034 + mod(k, n) * 0.381966)) : vec3(1.0);
    sum += C.rgb * tc * (spot * facing * smoothstep(R * 16.0, R * 9.0, dist)) * uLensSunCol;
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
if (uLensN + uGlowN + uDiscoN > 0) {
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
  noiseTexture();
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
  if (def.type === 'odd') {
    const k = def.odd?.kind;
    if (k === 'disco') {
      // spots of sun from every tile (the same rows as render/oddMarbles.js)
      const st = def.odd.style;
      out.disco = true;
      out.discoCol = lin(st === 'gold' ? '#ffcf5a' : st === 'color' ? cols[0] : '#ffffff');
      out.rows = Math.max(8, Math.min(22, Math.round(def.odd.tiles || 14))) * (st === 'rainbow' ? -1 : 1);
    } else if (k === 'jelly') {
      // light through jelly: no focus, a soft glow of its colour
      const c = lin(cols[0]);
      out.lens = true;
      out.kind = 0;
      out.T = new THREE.Color(0.05 + c.r * 0.85, 0.05 + c.g * 0.85, 0.05 + c.b * 0.85);
      out.frost = 1;
      out.cols = [0, 1, 2, 3].map(() => lin('#ffffff'));
      out.scale = 1.2;
      out.twist = 0;
    }
    return out;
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
  noiseTexture();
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
    _sph.radius = it.r * (it.optics.disco ? 16 : it.optics.glow ? 6 : 3.5);
    if (!_frustum.intersectsSphere(_sph)) continue;
    it._d = (it.x - cam.x) ** 2 + (it.y - cam.y) ** 2 + (it.z - cam.z) ** 2;
    _cand.push(it);
  }
  _cand.sort((a, b) => a._d - b._d);
  let n = 0, g = 0, dc = 0;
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
    if (o.disco && dc < DISCO_MAX && it.light > 0.02) {
      U.uDiscoP.value[dc].set(it.x, it.y, it.z, it.r);
      const q = it.quat || _q.identity();
      U.uDiscoQ.value[dc].set(q.x, q.y, q.z, q.w);
      const k = it.light * 0.85;
      U.uDiscoC.value[dc].set(o.discoCol.r * k, o.discoCol.g * k, o.discoCol.b * k, o.rows);
      dc++;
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
  U.uDiscoN.value = dc;
}

export function clearCaustics() {
  LENS.uLensN.value = 0;
  LENS.uGlowN.value = 0;
  LENS.uDiscoN.value = 0;
}
