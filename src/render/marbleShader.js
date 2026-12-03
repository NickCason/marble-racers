// The marble shader. One source for every look; each marble's program is
// compiled with only its own kind, pattern and interior switched on
// (MR_GLASS / MR_PAT / MR_INNER), because a program holding all 44 patterns
// and 15 interiors took 7 seconds to compile on an ordinary laptop GPU - long
// enough for the browser to reset the GPU mid-race. Specialised, each one
// compiles in about a tenth of a second, and colours, scales and finishes are
// still plain uniforms that change without recompiling.
//
// It is a raw GLSL3 shader that does its own tone mapping (uOut), so the same
// program draws to the screen, the glass background pass and thumbnails, in
// any scene's lighting - three.js would otherwise compile a copy for each.
//
//   glass  (MR_GLASS 1): the view ray refracts in, marches through an interior
//          (bubbles, petals, ribbons, ink, galaxy, lava, opal, core, figures,
//          glitter, aurora, snow, helix, smoke, rainbow shells) that lives in
//          the marble's own turning space, and refracts out to the world.
//   opaque (MR_GLASS 0): a base colour or a gradient (linear / radial from any
//          point / spiral / rainbow) with a pattern painted over it (stripes,
//          dots, stars, flames, sports balls, planets, faces, animals...) and
//          a finish (gloss..matte, metal, pearl, glitter, glow).
//
// Sampling is grain-free: interior steps use interleaved-gradient jitter and
// follow the chord length, and reflections/refractions blur with the
// surface's screen-space curvature so edges don't sparkle.

export const GLSL_COMMON = /* glsl */ `
float sst(float a, float b, float x) { return a < b ? smoothstep(a, b, x) : 1.0 - smoothstep(b, a, x); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float gnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(hash33(i) * 2.0 - 1.0, f);
  float n100 = dot(hash33(i + vec3(1, 0, 0)) * 2.0 - 1.0, f - vec3(1, 0, 0));
  float n010 = dot(hash33(i + vec3(0, 1, 0)) * 2.0 - 1.0, f - vec3(0, 1, 0));
  float n110 = dot(hash33(i + vec3(1, 1, 0)) * 2.0 - 1.0, f - vec3(1, 1, 0));
  float n001 = dot(hash33(i + vec3(0, 0, 1)) * 2.0 - 1.0, f - vec3(0, 0, 1));
  float n101 = dot(hash33(i + vec3(1, 0, 1)) * 2.0 - 1.0, f - vec3(1, 0, 1));
  float n011 = dot(hash33(i + vec3(0, 1, 1)) * 2.0 - 1.0, f - vec3(0, 1, 1));
  float n111 = dot(hash33(i + vec3(1, 1, 1)) * 2.0 - 1.0, f - vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z) * 1.6;
}
float fbm3(vec3 p) { return gnoise(p) * 0.55 + gnoise(p * 2.03 + 1.7) * 0.28 + gnoise(p * 4.1 + 3.1) * 0.14; }
float fbm2(vec3 p) { return gnoise(p) * 0.65 + gnoise(p * 2.07 + 4.3) * 0.33; }
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
vec2 worley(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + hash33(i + g) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}
// spherical (lon, lat) of a unit vector
vec2 sph(vec3 p) { return vec2(atan(p.z, p.x), asin(clamp(p.y, -1.0, 1.0))); }
`;

export const marbleVert = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocal;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const marbleFrag = /* glsl */ `
precision highp float;
precision highp int;
#ifndef MR_GLASS
#define MR_GLASS 0
#endif
#ifndef MR_PAT
#define MR_PAT 0
#endif
#ifndef MR_INNER
#define MR_INNER 0
#endif
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uOut;      // 0 linear (render targets), 1 ACES + sRGB (screen), 2 sRGB only
uniform float uExposure;
uniform sampler2D uBg;
uniform float uBgOn;
uniform float uBgLod;
uniform samplerCube uEnv;
uniform float uEnvLod;
uniform float uEnvI;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uType;
uniform vec3 uC[6];
uniform vec3 uTint;
uniform vec4 uGrad;      // kind, stops, spread, -
uniform vec3 uGradDir;
uniform vec3 uGradC[5];
uniform float uGradP[5];
uniform vec4 uPat;       // id, scale, twist, mix
uniform vec4 uPatCols;   // palette slots used by the pattern
uniform vec4 uInner;     // id, scale, density, twist
uniform vec4 uFin;       // rough, metal, pearl, frost
uniform vec4 uFin2;      // glitter, glow, -, -
uniform vec3 uGlitterCol;
uniform vec3 uGlowCol;
uniform float uSeed;
uniform float uTime;
uniform float uLight;
uniform float uSteps;
in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vLocal;
out highp vec4 fragColor;

${GLSL_COMMON}

// three.js's ACES filmic curve and sRGB encoding, so this matches the rest
// of the scene exactly
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 acesFilmic(vec3 color) {
  const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= uExposure / 0.6;
  color = ACESInputMat * color;
  color = RRTAndODTFit(color);
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}

// the surface the marble is on (materials/matrix.js): what it sees below
// itself - in its reflection and in the light bouncing up at it - is the
// track it rolls on, not the far-off ground. rgb: that surface, lit;
// a: how much (0 in the air); uGroundN: its normal
uniform vec4 uGround;
uniform vec3 uGroundN;
vec3 env(vec3 d, float lod) {
  vec3 e = textureLod(uEnv, d, lod).rgb * uEnvI;
  if (uGround.a > 0.001) {
    float below = smoothstep(0.2, -0.6, dot(d, uGroundN)) * uGround.a;
    e = mix(e, uGround.rgb, below);
  }
  return e;
}
vec3 pal(float i) { return uC[int(clamp(i, 0.0, 5.0) + 0.5)]; }

// ------------------------------------------------------------ gradient
float gradT(vec3 p) {
  int kind = int(uGrad.x + 0.5);
  vec3 d = normalize(uGradDir);
  float t;
  if (kind == 2) {
    // radial: 0 at the chosen centre point on the marble, 1 at the far side
    t = acos(clamp(dot(p, d), -1.0, 1.0)) / 3.14159 / max(0.15, uGrad.z);
  } else if (kind == 3) {
    // spiral round the axis
    vec3 a = abs(d.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 u = normalize(cross(d, a));
    vec3 v = cross(d, u);
    float ang = atan(dot(p, v), dot(p, u));
    t = fract(ang / 6.28318 + dot(p, d) * uGrad.z * 0.6 + 1.0);
  } else {
    t = (dot(p, d) / max(0.15, uGrad.z)) * 0.5 + 0.5;
  }
  return clamp(t, 0.0, 1.0);
}
vec3 gradient(vec3 p) {
  int kind = int(uGrad.x + 0.5);
  float t = gradT(p);
  if (kind == 4) return hsv2rgb(vec3(t * 0.85 + uSeed * 0.05, 0.85, 1.0));
  int n = int(uGrad.y + 0.5);
  vec3 col = uGradC[0];
  for (int i = 1; i < 5; i++) {
    if (i >= n) break;
    col = mix(col, uGradC[i], smoothstep(uGradP[i - 1], uGradP[i], t));
  }
  return col;
}

// ------------------------------------------------------------ patterns
float heart2(vec2 q) {
  q.y -= 0.1;
  q.x = abs(q.x);
  if (q.y + q.x > 1.0) return length(q - vec2(0.25, 0.75)) - 0.3536;
  vec2 a = q - vec2(0.0, 1.0);
  vec2 b = q - 0.5 * max(q.x + q.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(q.x - q.y);
}
// five-point star (iq's sdStar5), r = outer radius
float star2(vec2 p, float r) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = 0.45 * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float hh = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * hh) * sign(p.y * ba.x - p.x * ba.y);
}
// nearest of jittered points in 3D (a scatter of shapes on the sphere)
vec4 cellPt(vec3 p, float sc) {
  vec3 sp = p * sc;
  vec3 i = floor(sp);
  float bd = 9.0;
  vec3 bc = vec3(0.0);
  vec3 bh = vec3(0.0);
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = i + vec3(float(x), float(y), float(z));
    vec3 h = hash33(g + uSeed);
    vec3 c = g + 0.2 + h * 0.6;
    float d = length(sp - c);
    if (d < bd) { bd = d; bc = c; bh = h; }
  }
  return vec4(bc / sc, bh.x + bh.y * 7.0);
}
// tangent-plane coords of p around a centre direction c, turned by ang
vec2 tan2(vec3 p, vec3 c, float ang) {
  vec3 a = abs(c.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 u = normalize(cross(a, c));
  vec3 v = cross(c, u);
  vec2 q = vec2(dot(p - c, u), dot(p - c, v));
  float s = sin(ang), co = cos(ang);
  return mat2(co, -s, s, co) * q;
}

// felt and fuzz: a soft glow at the rim (set by a pattern, used in shading)
float gSheen = 0.0;

// colour and coverage of the pattern at p (local unit sphere)
vec4 pattern(vec3 p, inout float rough, inout float metal, inout vec3 nL, inout float glow) {
  const int id = MR_PAT;
  float sc = uPat.y;
  float tw = uPat.z;
  vec3 A = pal(uPatCols.x), B = pal(uPatCols.y), C = pal(uPatCols.z), D = pal(uPatCols.w);
  vec2 ll = sph(p);
  if (id == 1) { // stripes round the axis (candy / barber pole)
    float s = sin((ll.x + p.y * tw) * sc);
    return vec4(A, sst(-0.08, 0.08, s));
  } else if (id == 2) { // rings (latitude bands)
    float s = sin(p.y * sc * 3.14159 + tw * sin(ll.x * 2.0));
    return vec4(A, sst(-0.1, 0.1, s));
  } else if (id == 3) { // polka dots
    vec4 c = cellPt(p, sc);
    return vec4(A, 1.0 - sst(0.18 + tw * 0.06, 0.22 + tw * 0.06, length(p - normalize(c.xyz)) * sc * 0.55));
  } else if (id == 4) { // checker
    float k = floor(ll.x / 6.28318 * sc * 2.0) + floor((ll.y / 3.14159 + 0.5) * sc);
    return vec4(A, mod(k, 2.0));
  } else if (id == 5) { // marble veins
    float w = fbm3(p * (sc * 0.4) + uSeed) * 2.2;
    float b = sin((p.y + w) * sc * 1.4 + tw);
    return vec4(mix(A, B, sst(-0.3, 0.3, b)), 1.0);
  } else if (id == 6) { // camo
    float n1 = fbm2(p * sc * 0.5 + uSeed), n2 = fbm2(p * sc * 0.5 + 9.0 + uSeed), n3 = fbm2(p * sc * 0.5 + 21.0);
    vec3 c = n1 > 0.1 ? A : B;
    c = n2 > 0.25 ? C : c;
    c = n3 > 0.35 ? D : c;
    return vec4(c, 1.0);
  } else if (id == 7) { // confetti (rainbow, or the palette when twist > 0.5)
    vec4 c = cellPt(p, sc * 1.6);
    float d = length(p - normalize(c.xyz)) * sc * 1.6;
    vec3 col = hsv2rgb(vec3(fract(c.w * 0.37), 0.75, 1.0));
    if (tw > 0.5) col = pal(floor(fract(c.w * 0.37) * 4.0));
    return vec4(col, (1.0 - sst(0.17, 0.21, d)) * step(0.35, fract(c.w)));
  } else if (id == 8 || id == 9) { // stars / hearts scattered
    vec4 c = cellPt(p, sc);
    vec3 cn = normalize(c.xyz);
    vec2 q = tan2(p, cn, fract(c.w) * 6.28 * tw) * sc * 1.25;
    float d = id == 8 ? star2(q, 0.42) : heart2(q * 1.25 + vec2(0.0, 0.45));
    vec3 col = fract(c.w * 3.1) > 0.5 ? A : B;
    return vec4(col, 1.0 - sst(-0.02, 0.03, d));
  } else if (id == 10) { // zigzag band
    float z = abs(fract(ll.x / 6.28318 * sc + 0.5) - 0.5) * 2.0;
    float b = abs(p.y - (z - 0.5) * 0.45 - tw * 0.2);
    return vec4(A, 1.0 - sst(0.11, 0.14, b));
  } else if (id == 11) { // flames up from the bottom
    float n = fbm3(vec3(ll.x * 1.6, p.y * 2.0 - uTime * 0.8, uSeed) * (sc * 0.35)) * 0.5;
    float h = (p.y + 1.0) * 0.5;
    float f = sst(0.55 + tw * 0.15, 0.25, h + n);
    glow = max(glow, f * 0.35);
    return vec4(mix(B, A, sst(0.1, 0.55, f)), f);
  } else if (id == 12) { // waves
    float s = sin(p.y * sc * 3.0 + sin(ll.x * 4.0 + tw) * 1.2);
    return vec4(mix(A, B, sst(0.6, 0.9, s)), sst(-0.2, 0.2, s));
  } else if (id == 13) { // spiral from the top
    float r = acos(clamp(p.y, -1.0, 1.0));
    float s = sin(ll.x * 2.0 + r * sc * 2.0 + tw);
    return vec4(A, sst(-0.1, 0.1, s));
  } else if (id == 14) { // tiger stripes
    float n = fbm2(p * 2.0 + uSeed) * 1.4;
    float s = sin((ll.x + n) * sc);
    return vec4(A, sst(0.55 + tw * 0.2, 0.75, s + gnoise(p * 6.0) * 0.3));
  } else if (id == 15) { // leopard spots
    vec2 wv = worley(p * sc + uSeed);
    float ring = sst(0.35, 0.42, wv.x) * (1.0 - sst(0.5, 0.58, wv.x));
    float inner = 1.0 - sst(0.33, 0.4, wv.x);
    return vec4(mix(B, A, ring), max(ring, inner * 0.85));
  } else if (id == 16) { // glowing cracks
    vec2 wv = worley(p * sc + uSeed);
    float crack = 1.0 - sst(0.0, 0.06, wv.y - wv.x);
    glow = max(glow, crack * 1.2);
    return vec4(A, crack);
  } else if (id == 17) { // nebula with stars
    float n = fbm3(p * sc * 0.5 + uSeed);
    vec3 col = mix(B, A, sst(-0.2, 0.5, n));
    vec3 sp = p * 40.0;
    vec3 hh = hash33(floor(sp) + uSeed);
    float st = step(0.93, hh.x) * (1.0 - sst(0.05, 0.25, length(fract(sp) - 0.5)));
    return vec4(col + st * 1.5, 1.0);
  } else if (id == 18) { // beach ball: vinyl gores, welded seams, white caps, a little wrinkled
    float g = (ll.x / 6.28318 + 0.5) * 6.0;
    float seg = floor(g);
    vec3 col = mod(seg, 3.0) < 1.0 ? A : mod(seg, 3.0) < 2.0 ? B : C;
    float cap = sst(0.88, 0.9, abs(p.y));
    float e = min(fract(g), 1.0 - fract(g)) * cos(ll.y);
    float weld = (1.0 - sst(0.0, 0.03, e)) * (1.0 - cap);
    float wr = sin(ll.x * 38.0 + gnoise(p * 3.0) * 4.0) * sst(0.55, 0.95, abs(p.y)) * (1.0 - cap);
    nL = normalize(nL + vec3(-sin(ll.x), 0.0, cos(ll.x)) * (weld * 0.18 * sign(fract(g) - 0.5) + wr * 0.035));
    rough = 0.12;
    return vec4(mix(mix(col, D, cap), col * 0.85 + 0.1, weld), 1.0);
  } else if (id == 19) { // football: 12 black pentagons, 20 white hexagons, stitched seams, puffy panels
    float t = 1.6180339, it = 0.6180339;
    // pentagons sit on the icosahedron's corners, hexagons on its faces
    // (face centres: cyclic (1/phi, 0, phi), the dual of cyclic (0, 1, phi))
    vec3 iv[6] = vec3[6](normalize(vec3(0.0, 1.0, t)), normalize(vec3(0.0, -1.0, t)), normalize(vec3(1.0, t, 0.0)), normalize(vec3(-1.0, t, 0.0)), normalize(vec3(t, 0.0, 1.0)), normalize(vec3(-t, 0.0, 1.0)));
    vec3 hv[10] = vec3[10](normalize(vec3(1.0, 1.0, 1.0)), normalize(vec3(1.0, 1.0, -1.0)), normalize(vec3(1.0, -1.0, 1.0)), normalize(vec3(-1.0, 1.0, 1.0)), normalize(vec3(it, 0.0, t)), normalize(vec3(-it, 0.0, t)), normalize(vec3(0.0, t, it)), normalize(vec3(0.0, -t, it)), normalize(vec3(t, it, 0.0)), normalize(vec3(-t, it, 0.0)));
    float dp = -1.0; vec3 cp = vec3(0.0, 1.0, 0.0);
    for (int k = 0; k < 6; k++) { float d = dot(p, iv[k]); if (abs(d) > dp) { dp = abs(d); cp = iv[k] * sign(d); } }
    float h1 = -1.0, h2 = -1.0; vec3 ch = vec3(0.0, 1.0, 0.0);
    for (int k = 0; k < 10; k++) {
      float d = abs(dot(p, hv[k]));
      if (d > h1) { h2 = h1; h1 = d; ch = hv[k] * sign(dot(p, hv[k])); } else if (d > h2) h2 = d;
    }
    // weighted so the panels come out the true sizes (pentagon 16.6 deg, hexagon 20.8 deg to an edge)
    float tP = acos(clamp(dp, -1.0, 1.0)) / 0.289, tH1 = acos(clamp(h1, -1.0, 1.0)) / 0.3634, tH2 = acos(clamp(h2, -1.0, 1.0)) / 0.3634;
    bool pent = tP < tH1;
    float e = pent ? tH1 - tP : min(tP - tH1, tH2 - tH1);
    float seam = 1.0 - sst(0.0, 0.07, e);
    vec3 c = pent ? cp : ch;
    // each panel puffs up; the seams sink between them
    vec3 grain = (hash33(floor(p * 160.0)) - 0.5) * 0.022;
    nL = normalize(nL + (nL - c * dot(nL, c)) * 0.55 + grain);
    rough = mix(0.3, 0.75, seam);
    vec3 col = pent ? B : A;
    return vec4(col * (1.0 - 0.6 * seam), 1.0);
  } else if (id == 20) { // basketball: pebbled orange leather, deep black rubber channels
    float seam = min(min(abs(p.y), abs(p.x)), abs(abs(p.z) - 0.62 - p.y * p.y * 0.25));
    float ch = 1.0 - sst(0.026, 0.045, seam);
    vec3 sp = p * 40.0;
    vec3 cell = floor(sp);
    vec3 h = hash33(cell);
    vec3 off = fract(sp) - 0.5 - (h - 0.5) * 0.45;
    float peb = sst(0.5, 0.08, length(off));
    nL = normalize(nL + normalize(off + 1e-4) * peb * 0.16 * (1.0 - ch));
    rough = mix(0.62, 0.5, ch);
    vec3 col = A * (0.84 + 0.2 * peb + 0.06 * (h.x - 0.5));
    return vec4(mix(col, B, ch), 1.0);
  } else if (id == 21) { // tennis ball: fuzzy felt, a smooth white rubber seam
    float s = abs(p.z - 0.55 * sin(ll.x * 2.0) * cos(p.y * 1.5));
    float seam = 1.0 - sst(0.03, 0.048, s);
    float fib = gnoise(p * 55.0) * 0.5 + gnoise(p * 150.0 + 3.0) * 0.5;
    nL = normalize(nL + (hash33(floor(p * 110.0)) - 0.5) * 0.45 * (1.0 - seam));
    rough = mix(0.98, 0.4, seam);
    gSheen = (1.0 - seam) * 1.1;
    return vec4(mix(A * (0.8 + 0.3 * fib), B, seam), 1.0);
  } else if (id == 22) { // baseball: white leather, a pressed seam, raised red stitches
    float s = abs(p.z - 0.55 * sin(ll.x * 2.0) * cos(p.y * 1.5));
    float groove = 1.0 - sst(0.004, 0.012, s);
    float along = fract((ll.x + p.y * 0.6) * 10.0);
    float v = abs(along - 0.5);
    float stitch = (1.0 - sst(0.008, 0.02, abs(s - 0.04 - v * 0.055))) * step(0.1, along) * step(along, 0.9) * step(s, 0.085);
    float grain = gnoise(p * 34.0);
    nL = normalize(nL + vec3(grain - 0.5) * 0.03 + p * stitch * 0.08);
    rough = mix(0.55, 0.42, stitch);
    vec3 col = mix(A * (0.93 + 0.07 * grain), A * 0.55, groove);
    return vec4(mix(col, B, stitch), 1.0);
  } else if (id == 23) { // eight ball: deep glossy resin, a white disc with an 8
    float d = acos(clamp(dot(p, vec3(0.0, 0.0, 1.0)), -1.0, 1.0));
    float disc = 1.0 - sst(0.36, 0.38, d);
    vec2 q = p.xy / 0.36;
    float eight = min(abs(length(q - vec2(0.0, 0.33)) - 0.25), abs(length(q + vec2(0.0, 0.27)) - 0.31));
    float stroke = 1.0 - sst(0.05, 0.08, eight);
    rough = 0.03;
    return vec4(mix(A, B, stroke), disc);
  } else if (id == 24) { // eyeball (iris faces +z)
    float d = acos(clamp(dot(p, vec3(0.0, 0.0, 1.0)), -1.0, 1.0));
    float iris = 1.0 - sst(0.4, 0.42, d);
    float pupil = 1.0 - sst(0.17, 0.19 + tw * 0.05, d);
    float ang = atan(p.y, p.x);
    vec3 irisC = A * (0.7 + 0.5 * gnoise(vec3(ang * 6.0, d * 20.0, uSeed)));
    irisC = mix(irisC, A * 0.4, sst(0.3, 0.42, d));
    float vein = (1.0 - sst(0.0, 0.03, abs(gnoise(p * 6.0 + uSeed)))) * sst(0.5, 1.6, d);
    vec3 col = mix(B, vec3(0.8, 0.1, 0.1), vein * 0.7);
    col = mix(col, irisC, iris);
    col = mix(col, vec3(0.02), pupil);
    rough = 0.06;
    return vec4(col, 1.0);
  } else if (id == 25) { // earth
    float land = fbm3(p * 2.2 + uSeed) + 0.1;
    vec3 ocean = mix(B * 0.4, B, sst(-0.3, 0.1, land));
    vec3 ground = mix(A, C, sst(0.15, 0.45, land + gnoise(p * 9.0) * 0.1));
    vec3 c = land > 0.12 ? ground : ocean;
    c = mix(c, vec3(0.95), sst(0.78, 0.88, abs(p.y) + gnoise(p * 6.0) * 0.05));
    float cl = sst(0.1, 0.5, fbm3(p * 3.0 + vec3(uTime * 0.02, 0.0, 0.0) + 7.0));
    c = mix(c, vec3(1.0), cl * 0.85);
    rough = land > 0.12 ? 0.8 : 0.25;
    return vec4(c, 1.0);
  } else if (id == 26) { // gas giant bands + storm
    float y = p.y + fbm3(p * vec3(1.5, 4.0, 1.5) + uSeed) * 0.12;
    float b = sin(y * 22.0 * sc / 6.0) * 0.5 + 0.5;
    vec3 c = mix(A, B, b);
    c = mix(c, C, sst(0.6, 1.0, sin(y * 9.0 + 1.0)) * 0.6);
    float spot = 1.0 - sst(0.12, 0.22, length((p - normalize(vec3(0.6, -0.35, 0.7))) * vec3(1.0, 1.8, 1.0)));
    rough = 0.6;
    return vec4(mix(c, D, spot), 1.0);
  } else if (id == 27) { // rocky planet
    float n = fbm3(p * 2.5 + uSeed);
    vec3 c = mix(A, B, sst(-0.2, 0.4, n));
    c = mix(c, vec3(0.95, 0.92, 0.9), sst(0.86, 0.93, abs(p.y)));
    rough = 0.85;
    return vec4(c, 1.0);
  } else if (id == 28) { // moon craters
    vec2 wv = worley(p * 3.5 + uSeed);
    float crater = sst(0.35, 0.25, wv.x) - sst(0.25, 0.15, wv.x) * 0.6;
    rough = 0.95;
    return vec4(A * (1.0 + fbm3(p * 4.0) * 0.15 - crater * 0.3), 1.0);
  } else if (id == 29) { // ice world
    vec2 wv = worley(p * 2.6 + uSeed);
    float crack = 1.0 - sst(0.0, 0.05, wv.y - wv.x);
    rough = 0.2;
    return vec4(mix(A, B, crack), 1.0);
  } else if (id == 30) { // the sun
    float n = fbm3(p * 3.0 + vec3(0.0, uTime * 0.15, 0.0) + uSeed);
    glow = max(glow, 0.55);
    return vec4(mix(A, B, sst(-0.3, 0.4, n)), 1.0);
  } else if (id == 31) { // smiley face (+z); twist picks the face
    vec2 q = p.xy;
    float front = sst(0.1, 0.3, p.z);
    float e1 = length((q - vec2(-0.26, 0.2)) * vec2(1.0, 0.75));
    float e2 = length((q - vec2(0.26, 0.2)) * vec2(1.0, 0.75));
    int face = int(tw + 0.5);
    float eyes = min(e1, e2);
    if (face == 1) eyes = min(e1, abs(q.y - 0.2) + max(0.0, abs(q.x - 0.26) - 0.1) * 2.0);
    if (face == 2) eyes = min(star2(q - vec2(-0.26, 0.2), 0.12), star2(q - vec2(0.26, 0.2), 0.12)) + 0.075;
    float eye = 1.0 - sst(0.075, 0.09, eyes);
    float mouth = abs(length(q - vec2(0.0, 0.05)) - 0.38) + max(0.0, q.y + 0.05) * 3.0;
    if (face == 3) mouth = abs(length(q + vec2(0.0, 0.25)) - 0.12);
    float m = 1.0 - sst(0.03, 0.05, mouth);
    float cheeks = 1.0 - sst(0.06, 0.12, min(length(q - vec2(-0.42, -0.08)), length(q - vec2(0.42, -0.08))));
    vec3 col = mix(A, C, cheeks * 0.6 * front);
    return vec4(mix(col, B, max(eye, m) * front), 1.0);
  } else if (id == 32) { // ladybug
    float head = sst(0.55, 0.62, p.z);
    float seam = 1.0 - sst(0.015, 0.03, abs(p.x));
    vec4 c = cellPt(p, 2.4);
    float spot = 1.0 - sst(0.17, 0.2, length(p - normalize(c.xyz)) * 1.6);
    vec3 col = mix(A, B, max(max(head, seam * step(p.z, 0.6)), spot));
    float eye = 1.0 - sst(0.05, 0.07, min(length(p.xy - vec2(-0.2, 0.18)), length(p.xy - vec2(0.2, 0.18))));
    return vec4(mix(col, vec3(1.0), eye * head), 1.0);
  } else if (id == 33) { // bumblebee bands
    float s = sin(p.z * sc * 1.6 + tw);
    return vec4(mix(A, B, sst(-0.05, 0.05, s)), 1.0);
  } else if (id == 34) { // watermelon rind stripes
    float s = sin(ll.x * sc + fbm2(p * 3.0 + uSeed) * 2.5);
    return vec4(B, sst(0.2, 0.5, s));
  } else if (id == 35) { // pumpkin ribs + stem
    float s = cos(ll.x * sc);
    nL = normalize(nL + vec3(-sin(ll.x), 0.0, cos(ll.x)) * sin(ll.x * sc) * 0.15);
    vec3 col = mix(A * 0.75, A, sst(-0.8, 0.6, s));
    float stem = (1.0 - sst(0.08, 0.12, length(p.xz))) * step(0.95, p.y);
    return vec4(mix(col, B, stem), 1.0);
  } else if (id == 36) { // disco mirror tiles
    float rows = sc * 2.0;
    float li = floor(ll.y / 3.14159 * rows + 0.5);
    float latc = li * 3.14159 / rows;
    float cols = max(4.0, floor(rows * 2.0 * cos(latc)));
    float lo = floor(ll.x / 6.28318 * cols + 0.5) / cols * 6.28318;
    vec3 tn = vec3(cos(latc) * cos(lo), sin(latc), cos(latc) * sin(lo));
    float gu = abs(fract(ll.y / 3.14159 * rows + 0.5) - 0.5);
    float gv = abs(fract(ll.x / 6.28318 * cols + 0.5) - 0.5);
    float grout = sst(0.42, 0.48, max(gu, gv));
    nL = normalize(mix(tn, p, 0.15));
    metal = max(metal, 1.0 - grout);
    rough = mix(0.02, 0.8, grout);
    return vec4(mix(A, vec3(0.05), grout), 1.0);
  } else if (id == 37) { // wood grain
    float r = length(p.xz + vec2(0.35, 0.0)) * sc * 1.2 + fbm3(p * vec3(2.0, 0.5, 2.0) + uSeed) * 2.5;
    float ring = sst(0.0, 0.8, abs(sin(r * 3.14159)));
    vec3 c = mix(A * 0.65, A, ring) * (0.9 + 0.1 * gnoise(p * vec3(40.0, 3.0, 40.0)));
    rough = max(rough, 0.5);
    return vec4(c, 1.0);
  } else if (id == 38) { // agate bands
    float w = fbm3(p * 1.7 + uSeed) * 1.4;
    float b = sin((p.y + w) * sc * 2.0);
    float b2 = sin((p.y * 1.7 + w * 0.6) * sc + 1.0);
    vec3 c = mix(A, B, sst(-0.4, 0.4, b));
    return vec4(mix(c, C, sst(0.6, 0.95, b2) * 0.8), 1.0);
  } else if (id == 39) { // rainbow bands
    float t = p.y * 0.5 + 0.5 + sin(ll.x * 3.0 + tw) * 0.05;
    return vec4(hsv2rgb(vec3(fract(t * sc / 6.0), 0.85, 1.0)), 1.0);
  } else if (id == 40) { // dragon scales
    vec2 g = vec2(ll.x / 6.28318 * sc * 2.0, (ll.y / 3.14159 + 0.5) * sc);
    g.x += floor(g.y) * 0.5;
    vec2 f = fract(g) - vec2(0.5, 0.0);
    float d = length(f * vec2(1.0, 1.2));
    vec3 col = mix(A, B, sst(0.0, 0.55, d));
    return vec4(mix(col, C, sst(0.42, 0.5, d)), 1.0);
  } else if (id == 41) { // panda face
    float ear = 1.0 - sst(0.18, 0.21, min(length(p - normalize(vec3(-0.55, 0.75, 0.3))), length(p - normalize(vec3(0.55, 0.75, 0.3)))));
    float patch1 = length((p.xy - vec2(-0.25, 0.12)) * vec2(1.0, 0.75));
    float patch2 = length((p.xy - vec2(0.25, 0.12)) * vec2(1.0, 0.75));
    float patches = (1.0 - sst(0.13, 0.16, min(patch1, patch2))) * sst(0.2, 0.4, p.z);
    float nose = (1.0 - sst(0.06, 0.08, length(p.xy - vec2(0.0, -0.08)))) * sst(0.6, 0.8, p.z);
    float eye = (1.0 - sst(0.035, 0.045, min(length(p.xy - vec2(-0.25, 0.14)), length(p.xy - vec2(0.25, 0.14))))) * sst(0.2, 0.4, p.z);
    vec3 col = mix(A, B, max(max(ear, patches), nose));
    return vec4(mix(col, vec3(1.0), eye), 1.0);
  } else if (id == 42) { // speckled egg
    vec3 sp = p * sc * 3.0;
    vec3 h = hash33(floor(sp) + uSeed);
    float s = (1.0 - sst(0.08, 0.16 + h.y * 0.12, length(fract(sp) - 0.5 - (h - 0.5) * 0.4))) * step(0.35, h.z);
    return vec4(B, s);
  } else if (id == 43) { // pixels
    vec2 g = floor(vec2(ll.x / 6.28318 * sc * 2.0, (ll.y / 3.14159 + 0.5) * sc));
    float h = hash13(vec3(g, uSeed));
    vec3 col = h < 0.25 ? A : h < 0.5 ? B : h < 0.75 ? C : D;
    return vec4(col, 1.0);
  } else if (id == 44) { // lightning round the middle
    float x = ll.x / 6.28318 * sc;
    float z = abs(fract(x * 2.0) - 0.5);
    float bolt = abs(p.y - (z - 0.25) * 0.5 - (fract(x) > 0.5 ? 0.1 : -0.1));
    float b = 1.0 - sst(0.04, 0.06, bolt);
    glow = max(glow, b * 0.6);
    return vec4(A, b);
  } else if (id == 45) { // golf ball: rows of round dimples
    float rh = 3.14159 / 15.0;
    float i = floor(ll.y / rh + 0.5);
    float latc = i * rh;
    float n = max(1.0, floor(cos(latc) * 30.0));
    float step2 = 6.28318 / n;
    float sh = mod(i, 2.0) * 0.5;
    float lonc = (floor(ll.x / step2 + 0.5 - sh) + sh) * step2;
    vec3 c = vec3(cos(latc) * cos(lonc), sin(latc), cos(latc) * sin(lonc));
    float d = acos(clamp(dot(p, c), -1.0, 1.0));
    float dim = 1.0 - sst(0.075, 0.095, d);
    // a dimple is a little bowl: the normal leans toward its middle
    nL = normalize(nL - (nL - c * dot(nL, c)) * dim * 3.2);
    rough = 0.35;
    return vec4(A * (1.0 - 0.18 * dim * (1.0 - d / 0.095)), 1.0);
  } else if (id == 46) { // volleyball: three strips on each face, interlocking
    vec3 a = abs(p);
    float f = a.x > a.y && a.x > a.z ? 0.0 : a.y > a.z ? 1.0 : 2.0;
    vec2 uv = f < 0.5 ? p.yz / a.x : f < 1.5 ? p.zx / a.y : p.xy / a.z;
    float tt = f < 0.5 ? uv.x : f < 1.5 ? uv.y : uv.x;
    float k = clamp(floor((tt + 1.0) * 1.5), 0.0, 2.0);
    vec3 col = k < 0.5 ? A : k < 1.5 ? B : C;
    float e = min(abs(fract((tt + 1.0) * 1.5) - 0.5) * 2.0, 1.0);
    float edge = max(1.0 - sst(0.9, 0.97, e), 0.0);
    float seam = max(1.0 - sst(0.0, 0.05, 1.0 - e), 1.0 - sst(0.94, 0.975, max(abs(uv.x), abs(uv.y))));
    nL = normalize(nL + (nL - normalize(p * vec3(f < 0.5 ? 1.0 : 0.0, f > 0.5 && f < 1.5 ? 1.0 : 0.0, f > 1.5 ? 1.0 : 0.0))) * 0.25);
    rough = mix(0.38, 0.7, seam);
    return vec4(col * (1.0 - 0.45 * seam) * (0.97 + 0.03 * edge), 1.0);
  } else if (id == 47) { // bowling ball: swirled glossy resin, three finger holes
    float sw = fbm3(p * 2.2 + vec3(0.0, p.x * 1.5, 0.0) + uSeed);
    vec3 col = mix(A, B, sst(0.1, 0.65, sw));
    col = mix(col, C, sst(0.55, 0.85, gnoise(p * 4.0 + 7.0)) * 0.6);
    vec3 h1 = normalize(vec3(0.0, 0.22, 0.97)), h2 = normalize(vec3(-0.17, -0.08, 0.98)), h3 = normalize(vec3(0.17, -0.08, 0.98));
    float d1 = acos(clamp(dot(p, h1), -1.0, 1.0)), d2 = acos(clamp(dot(p, h2), -1.0, 1.0)), d3 = acos(clamp(dot(p, h3), -1.0, 1.0));
    float hole = 1.0 - sst(0.07, 0.085, min(d1, min(d2, d3)) / (d1 < min(d2, d3) ? 1.25 : 1.0));
    rough = mix(0.06, 0.9, hole);
    return vec4(mix(col, vec3(0.01), hole), 1.0);
  }
  return vec4(0.0);
}

// ------------------------------------------------------------ glass interiors
float sdHeart(vec3 p) {
  vec3 q = p * vec3(1.0, 1.1, 1.6);
  float x = abs(q.x);
  float y = q.y + 0.05;
  float a = x * x + (y - sqrt(x) * 0.55) * (y - sqrt(x) * 0.55) + q.z * q.z;
  return (sqrt(a) - 0.42) * 0.55;
}
float sdStar(vec3 p) { return max(star2(p.xy, 0.45), abs(p.z) - 0.09) - 0.02; }
float sdFlower(vec3 p) {
  float a = atan(p.y, p.x);
  float petal = length(p.xy) - (0.25 + 0.17 * abs(cos(a * 2.5)));
  return max(petal, abs(p.z) - 0.07) - 0.02;
}
float sdMoon(vec3 p) { return max(length(p) - 0.42, -(length(p - vec3(0.18, 0.12, 0.0)) - 0.36)); }
float sdFigure(vec3 p) {
  int k = int(uInner.w + 0.5);
  float s = max(0.3, uInner.y);
  p /= s;
  float d = k == 1 ? sdStar(p) : k == 2 ? sdFlower(p) : k == 3 ? sdMoon(p) : sdHeart(p - vec3(0.0, 0.05, 0.0));
  return d * s;
}

// interior colour + density at q (|q| <= 1)
vec4 inside(vec3 q) {
  const int id = MR_INNER;
  float sc = uInner.y;
  float dens = uInner.z;
  float tw = uInner.w;
  float t = uTime;
  if (id == 1) { // bubbles
    vec3 sp = q * (3.5 + sc * 2.0);
    vec3 h = hash33(floor(sp) + uSeed);
    float d = length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.4);
    float rr = 0.1 + h.z * 0.1;
    float b = step(0.72, h.x) * sst(rr + 0.05, rr, d) * sst(rr - 0.06, rr - 0.02, d);
    return vec4(vec3(1.5), b * 22.0 * dens);
  } else if (id == 2) { // cat's eye petals
    float n = max(2.0, floor(sc + 0.5));
    float ang = atan(q.z, q.x) - tw * q.y;
    float sector = 3.14159 / n;
    float a = mod(ang + sector * 0.5, sector) - sector * 0.5;
    float r = length(q.xz);
    float dist = abs(sin(a)) * r;
    float yy = q.y / 0.66;
    float leaf = 0.55 * sqrt(max(0.0, 1.0 - yy * yy));
    float u = cos(a) * r;
    float d = sst(0.03, 0.012, dist) * sst(leaf, leaf - 0.06, u) * step(abs(yy), 1.0);
    float k = floor((ang + sector * 0.5) / sector);
    vec3 c = mod(k, 2.0) < 1.0 ? uC[0] : uC[1];
    return vec4(c * 1.25, d * 160.0 * dens);
  } else if (id == 3) { // ribbons round a core
    float ang = atan(q.z, q.x) - tw * q.y;
    float r = length(q.xz);
    float bands = max(2.0, floor(sc + 0.5));
    float s = sin(ang * bands + gnoise(q * 2.5 + uSeed) * 0.9);
    float rib = sst(0.55, 0.92, s) * sst(0.3, 0.55, r) * sst(0.95, 0.8, length(q));
    float which = sin(ang * bands * 0.5 + 1.3);
    vec3 c = which > 0.3 ? uC[0] : which > -0.3 ? uC[1] : uC[2];
    float core = sst(0.12, 0.04, r) * sst(0.85, 0.6, abs(q.y));
    return vec4(mix(c, uC[3], core), (rib * 16.0 + core * 30.0) * dens);
  } else if (id == 4) { // ink (rainbow, or the palette when twist > 0.5)
    float tt = t * 0.12;
    vec3 w1 = vec3(fbm2(q * 0.9 + vec3(tt, 0.0, -tt) + uSeed), fbm2(q * 0.9 + vec3(7.1, tt, 2.3) + uSeed), fbm2(q * 0.9 + vec3(-3.4, 5.2, tt) + uSeed));
    vec3 qq = q * sc * 0.8 + w1 * 1.3;
    float f = fbm2(qq * 1.25);
    float ink = sst(0.12, 0.2, f) * sst(0.97, 0.75, length(q));
    float edge = sst(0.05, 0.12, f) * (1.0 - sst(0.12, 0.2, f));
    float hue = fract(gnoise(qq * 0.32 + 11.0) * 0.8 + q.y * 0.25 + uSeed * 0.13 + tt * 0.1);
    vec3 c = hsv2rgb(vec3(hue, 1.0, 1.0));
    if (tw > 0.5) {
      float h4 = hue * 4.0;
      c = h4 < 1.0 ? mix(uC[0], uC[1], h4) : h4 < 2.0 ? mix(uC[1], uC[2], h4 - 1.0) : h4 < 3.0 ? mix(uC[2], uC[3], h4 - 2.0) : mix(uC[3], uC[0], h4 - 3.0);
    }
    return vec4(c * 1.2, (ink * 55.0 + edge * 14.0) * dens);
  } else if (id == 5) { // galaxy
    float r = length(q.xz);
    float ang = atan(q.z, q.x);
    float arm = cos(2.0 * (ang - log(r + 0.05) * 2.6 - uSeed));
    float disk = exp(-q.y * q.y * 30.0) * sst(0.95, 0.2, r);
    float neb = sst(-0.1, 0.6, fbm3(q * 2.2 + uSeed)) * 0.7;
    float arms = sst(0.2, 0.95, arm) * disk;
    vec3 c = mix(uC[0], uC[1], sst(0.0, 0.9, arm * 0.5 + 0.5 + q.y));
    c = mix(c, vec3(1.0, 0.95, 0.85), sst(0.25, 0.0, length(q)) * 0.9);
    vec3 sp = q * 16.0;
    vec3 h = hash33(floor(sp));
    float star = step(0.972, h.x) * sst(0.3, 0.04, length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.4));
    return vec4(c * (1.0 + star * 10.0) + star * 5.0, (arms * 7.0 + neb * 2.0 + sst(0.3, 0.0, length(q)) * 8.0 + star * 50.0) * dens);
  } else if (id == 6) { // lava cracks + molten core
    float tt = t * 0.6;
    vec2 wv = worley(q * (2.4 + sc * 0.6) + vec3(0.0, tt * 0.05, 0.0) + uSeed);
    float crack = sst(0.045, 0.0, wv.y - wv.x) * sst(0.95, 0.6, length(q));
    float core = sst(0.32, 0.0, length(q));
    float pulse = 0.7 + 0.3 * sin(tt * 2.0 + q.y * 4.0);
    vec3 hot = mix(uC[0], uC[1], core * 0.8);
    return vec4(hot * (1.1 + core * 1.2), (crack * 20.0 + core * 10.0) * pulse * dens);
  } else if (id == 7) { // opal cloud
    float n = fbm3(q * 2.6 + uSeed);
    float hue = fract(n * 1.6 + q.y * 0.4 + uSeed * 0.2);
    vec3 c = mix(uC[0], hsv2rgb(vec3(hue, 0.7, 1.0)), sst(0.0, 0.5, abs(n)));
    return vec4(c, (2.6 + sst(0.1, 0.4, n) * 4.0) * dens);
  } else if (id == 8) { // solid core
    float c = 1.0 - sst(0.5 * sc - 0.02, 0.5 * sc, length(q));
    vec3 col = mix(uC[0], uC[1], sst(-0.5, 0.5, q.y));
    return vec4(col, c * 80.0 * dens);
  } else if (id == 10) { // floating glitter
    vec3 sp = q * (6.0 + sc * 3.0);
    vec3 h = hash33(floor(sp) + uSeed);
    float d = length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.5);
    float g = step(0.55, h.x) * sst(0.09, 0.03, d);
    float tw2 = 0.5 + 0.5 * sin(t * 4.0 + h.z * 40.0);
    return vec4(mix(uC[0], uC[1], h.y) * (1.0 + tw2 * 2.5), g * 70.0 * dens);
  } else if (id == 11) { // aurora sheets
    float s = sin(q.x * 3.0 + fbm2(q * 1.5 + vec3(0.0, t * 0.1, 0.0) + uSeed) * 3.0);
    float sheet = sst(0.6, 0.98, s) * sst(0.95, 0.25, abs(q.y)) * sst(0.98, 0.7, length(q));
    return vec4(mix(uC[0], uC[1], q.y * 0.5 + 0.5) * 1.6, sheet * 40.0 * dens);
  } else if (id == 12) { // snow globe: a little pine tree in falling snow
    vec3 sp = (q + vec3(0.0, t * 0.08, 0.0)) * 9.0;
    vec3 h = hash33(floor(sp) + uSeed);
    float d = length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.5);
    float flake = step(0.7, h.x) * sst(0.08, 0.03, d);
    float ground = sst(-0.45, -0.55, q.y + gnoise(q * 3.0) * 0.06);
    // the tree: three stacked cones on a trunk, a gold star on top
    float rq = length(q.xz);
    float ty = q.y + 0.47;
    float tiers = max(max(0.3 * (1.0 - (ty - 0.08) / 0.32), 0.24 * (1.0 - (ty - 0.26) / 0.28)), 0.17 * (1.0 - (ty - 0.42) / 0.26));
    float tree = step(rq, tiers) * step(0.08, ty) * step(ty, 0.68);
    float trunk = step(rq, 0.05) * step(0.0, ty) * step(ty, 0.1);
    float star = sst(0.07, 0.04, length(q - vec3(0.0, 0.25, 0.0)));
    vec3 c = mix(vec3(1.6), uC[0], ground);
    c = mix(c, vec3(0.08, 0.5, 0.2) * (0.7 + 0.5 * fract(ty * 9.0)), tree);
    c = mix(c, vec3(0.45, 0.25, 0.1), trunk);
    c = mix(c, vec3(2.2, 1.7, 0.4), star);
    return vec4(c, flake * 60.0 * dens + ground * 40.0 + (tree + trunk) * 90.0 + star * 120.0);
  } else if (id == 13) { // double helix
    float a = q.y * (4.0 + sc) + t * 0.5;
    vec2 c1 = vec2(cos(a), sin(a)) * 0.35;
    float d1 = length(q.xz - c1), d2 = length(q.xz + c1);
    float strand = sst(0.07, 0.04, min(d1, d2)) * sst(0.9, 0.7, abs(q.y));
    float rung = sst(0.03, 0.015, abs(dot(q.xz, vec2(-c1.y, c1.x)) / 0.35)) * step(length(q.xz), 0.35) * step(0.5, fract(q.y * 6.0));
    vec3 col = d1 < d2 ? uC[0] : uC[1];
    return vec4(mix(col, uC[2], rung), (strand * 60.0 + rung * 30.0) * dens);
  } else if (id == 14) { // smoke wisps
    float n = fbm3(q * (1.5 + sc * 0.5) + vec3(0.0, -t * 0.15, 0.0) + uSeed);
    float s = sst(0.05, 0.4, n) * sst(0.95, 0.6, length(q));
    return vec4(mix(uC[0], uC[1], sst(0.1, 0.5, n)), s * 5.0 * dens);
  } else if (id == 15) { // rainbow shells
    float r = length(q);
    // thin nested shells, each its own colour; the outer ones thinner so
    // the inner ones show through
    float shell = 1.0 - sst(0.05, 0.13, abs(fract(r * (2.0 + sc)) - 0.5));
    return vec4(hsv2rgb(vec3(fract(r * 1.5 + uSeed * 0.1), 1.0, 1.0)) * 1.3, shell * 34.0 * dens * sst(0.97, 0.6, r));
  }
  return vec4(0.0);
}

vec3 shadeGlass(vec3 rdW, vec3 nW, vec3 nL, vec3 rdL, float edgeLod) {
  float ior = 1.5;
  float frost = uFin.w;
  float cosi = clamp(dot(-rdW, nW), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
  vec3 refl = env(reflect(rdW, nW), 0.4 + edgeLod + frost * 4.0);
  vec3 rd = refract(rdL, nL, 1.0 / ior);
  vec3 p0 = vLocal;
  float tExit = -2.0 * dot(p0, rd);
  // steps follow the chord: fewer at the rim, more through the middle
  float N = max(6.0, floor(uSteps * clamp(tExit / 1.6, 0.25, 1.0)));
  float dt = tExit / N;
  vec3 acc = vec3(0.0);
  float T = 1.0;
  // interleaved gradient noise: low-discrepancy jitter, no grain clumps
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 lit = uSunCol * (0.3 + 0.7 * uLight) * 0.42 + env(nW, uEnvLod) * 0.42;
  // a gradient on a glass marble colours the glass itself
  vec3 tint = uGrad.x > 0.5 ? mix(gradient(p0), gradient(normalize(p0 + rd * 1.2)), 0.5) : uTint;
  vec3 tintAbs = (1.0 - tint) * 1.1 + frost * 0.4;
  vec3 Tc = vec3(1.0);
  const int id = MR_INNER;
  if (id == 9) {
    // a figure set in the glass (heart / star / flower / moon)
    float t = 0.0;
    bool hit = false;
    vec3 hp = p0;
    for (int i = 0; i < 48; i++) {
      hp = p0 + rd * t;
      float d = sdFigure(hp);
      if (d < 0.002) { hit = true; break; }
      t += d;
      if (t > tExit) break;
    }
    if (hit) {
      vec2 e = vec2(0.002, 0.0);
      vec3 n = normalize(vec3(sdFigure(hp + e.xyy) - sdFigure(hp - e.xyy), sdFigure(hp + e.yxy) - sdFigure(hp - e.yxy), sdFigure(hp + e.yyx) - sdFigure(hp - e.yyx)));
      vec3 L = normalize(vec3(0.3, 0.8, 0.5));
      float dif = 0.45 + 0.55 * clamp(dot(n, L), 0.0, 1.0);
      vec3 fc = uC[0] * dif * (0.6 + 0.4 * uLight) * 1.15 + pow(clamp(dot(reflect(rd, n), L), 0.0, 1.0), 30.0) * 0.6;
      acc = fc * exp(-tintAbs * t);
      T = 0.0;
    }
    Tc = exp(-tintAbs * tExit);
  } else if (id > 0) {
    bool emissive = id == 5 || id == 6 || id == 10 || id == 11 || id == 15;
    for (int i = 0; i < 64; i++) {
      if (float(i) >= N) break;
      vec3 p = p0 + rd * (dt * (float(i) + jitter));
      vec4 s = inside(p);
      float a = 1.0 - exp(-s.a * dt);
      vec3 col = emissive ? s.rgb * (1.0 + uFin2.y) : s.rgb * lit;
      acc += T * Tc * col * a;
      T *= 1.0 - a;
      Tc *= exp(-tintAbs * dt);
      if (T < 0.02) break;
    }
  } else {
    Tc = exp(-tintAbs * tExit);
  }
  // out the back: refract to the world and look up what's behind - the
  // real scene (flipped and magnified, like a lens), with a little rainbow
  // at the edges (each colour bends a bit differently)
  vec3 pe = p0 + rd * tExit;
  vec3 ne = -pe;
  vec3 ro = refract(rd, ne, ior);
  bool tir = dot(ro, ro) < 0.001;
  if (tir) ro = reflect(rd, ne);
  mat3 M = mat3(modelMatrix);
  float radius = length(M[0]);
  mat3 R = mat3(M[0] / radius, M[1] / radius, M[2] / radius);
  vec3 roW = normalize(R * ro);
  vec3 behind = env(roW, 0.8 + edgeLod * 1.5 + frost * 4.5);
  if (uBgOn > 0.5 && !tir) {
    vec3 peW = (modelMatrix * vec4(pe, 1.0)).xyz;
    float reach = radius * 3.2;
    vec3 roR = refract(rd, ne, ior * 0.982);
    vec3 roB = refract(rd, ne, ior * 1.018);
    if (dot(roR, roR) < 0.001) roR = ro;
    if (dot(roB, roB) < 0.001) roB = ro;
    float lod = clamp(frost * 5.0 + edgeLod * 0.7, 0.0, uBgLod);
    vec4 cG = projectionMatrix * viewMatrix * vec4(peW + roW * reach, 1.0);
    vec4 cR = projectionMatrix * viewMatrix * vec4(peW + normalize(R * roR) * reach, 1.0);
    vec4 cB = projectionMatrix * viewMatrix * vec4(peW + normalize(R * roB) * reach, 1.0);
    if (cG.w > 0.05 && cR.w > 0.05 && cB.w > 0.05) {
      vec2 uG = cG.xy / cG.w * 0.5 + 0.5, uR = cR.xy / cR.w * 0.5 + 0.5, uB = cB.xy / cB.w * 0.5 + 0.5;
      vec3 bg = vec3(textureLod(uBg, uR, lod).r, textureLod(uBg, uG, lod).g, textureLod(uBg, uB, lod).b);
      // fade to the environment where the lookup leaves the screen
      vec2 e2 = min(uG, 1.0 - uG);
      float inside = smoothstep(0.0, 0.04, min(e2.x, e2.y));
      behind = mix(behind, bg, inside);
    }
  }
  behind *= Tc * tint;
  vec3 col = acc + T * behind;
  // frosted glass scatters the light inside it: soft, brighter on the side
  // the sun is on, so it still looks round
  float wrap = 0.5 + 0.5 * dot(nW, uSunDir);
  vec3 frostCol = tint * (env(nW, uEnvLod) * 0.55 + uSunCol * (0.2 + 0.8 * wrap) * 0.7 * (0.3 + 0.7 * uLight));
  col = mix(col, frostCol + acc * 0.6, frost * 0.6);
  // glow: light from deep inside, strongest where the view passes the
  // middle, in the marble's own colour (a flat wash over everything made
  // dark galaxy and lava glass look milky)
  float dMid = length(p0 - rd * dot(p0, rd));
  float core = 1.0 - smoothstep(0.0, 0.95, dMid);
  col += mix(uC[0], uGlowCol, 0.5) * uFin2.y * (0.06 + 0.55 * core * core);
  vec3 h = reflect(rdW, nW);
  float spec = pow(clamp(dot(h, uSunDir), 0.0, 1.0), mix(900.0, 60.0, frost)) * mix(14.0, 1.5, frost) + pow(clamp(dot(h, uSunDir), 0.0, 1.0), 60.0) * 0.25;
  // glass shows its light sources clearly: lift the reflection a little
  // above the bare Fresnel so the softboxes and sky read as crisp windows
  float Fg = clamp(F * 1.35 + 0.035, 0.0, 1.0) * (1.0 - frost * 0.6);
  return mix(col, refl * 1.15, Fg) + uSunCol * spec * uLight;
}

vec3 shadeOpaque(vec3 rdW, vec3 nW, vec3 nL, float edgeLod) {
  float rough = uFin.x;
  float metal = uFin.y;
  float glow = uFin2.y;
  vec3 n2 = nL;
  vec3 base = uGrad.x > 0.5 ? gradient(nL) : uC[0];
#if MR_PAT > 0
  vec4 pc = pattern(nL, rough, metal, n2, glow);
  base = mix(base, pc.rgb, clamp(pc.a * uPat.w, 0.0, 1.0));
#endif
  mat3 M = mat3(modelMatrix);
  mat3 R = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
  // brushed metal: fine streaks round the marble stretch the reflection
  float brush = sst(0.24, 0.42, rough) * metal;
  if (brush > 0.0) {
    vec2 ll = sph(nL);
    n2 = normalize(n2 + vec3(0.0, gnoise(vec3(ll.x * 2.0, ll.y * 140.0, uSeed)) * 0.09, 0.0) * brush);
    rough = mix(rough, 0.12, brush * 0.6);
  }
  vec3 n = normalize(R * n2);
  // glitter: tiny flakes with their own tilt catch the light
  float sparkle = 0.0;
  if (uFin2.x > 0.0) {
    vec3 sp = nL * 70.0;
    vec3 h = hash33(floor(sp) + uSeed);
    float cell = step(1.0 - uFin2.x * 0.6, h.x);
    vec3 fn = normalize(n + (h - 0.5) * 0.9);
    sparkle = cell * pow(clamp(dot(reflect(rdW, fn), uSunDir), 0.0, 1.0), 40.0) * 6.0;
    sparkle += cell * 0.25 * pow(clamp(dot(reflect(rdW, fn), -rdW), 0.0, 1.0), 6.0);
  }
  float cosv = clamp(dot(-rdW, n), 0.0, 1.0);
  float dif = clamp(dot(n, uSunDir), 0.0, 1.0) * uLight;
  vec3 amb = env(n, uEnvLod) * 0.9;
  vec3 r = reflect(rdW, n);
  // polished = mirror sharp; the blur grows with roughness squared
  float lod = uEnvLod * rough * rough * 1.15 + edgeLod * 0.6;
  vec3 spec = env(r, lod);
  // metals want contrast: deepen the darks, lift the lights
  spec = mix(spec, pow(spec, vec3(1.25)) * 1.25, metal);
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - cosv, 5.0);
  if (uFin.z > 0.0) {
    // pearl: thin-film colours that shift as it turns
    vec3 film = hsv2rgb(vec3(fract(cosv * 1.6 + uSeed * 0.1), 0.45, 1.0));
    base = mix(base, base * film * 1.2, 0.55 * uFin.z);
    F = mix(F, film * 0.35, 0.5 * uFin.z);
  }
  vec3 dc = base * (1.0 - metal) * (uSunCol * dif * 0.9 + amb);
  vec3 sc = spec * F * mix(1.0 - rough * 0.6, 1.0, metal);
  float hl = pow(clamp(dot(r, uSunDir), 0.0, 1.0), mix(1200.0, 20.0, rough)) * (1.0 - rough) * 8.0;
  vec3 col = dc + sc + uSunCol * hl * uLight * mix(vec3(1.0), base, metal);
  col += uGlitterCol * sparkle * (0.4 + 0.6 * uLight);
  col += mix(base, uGlowCol, 0.5) * glow * (0.8 + 0.2 * sin(uTime * 3.0));
  // felt: fibres at the rim catch the light (a soft fuzzy edge)
  if (gSheen > 0.0) col += base * gSheen * pow(1.0 - cosv, 1.7) * (amb * 0.7 + uSunCol * 0.35 * uLight);
  return col;
}

void main() {
  vec3 rdW = normalize(vWorldPos - cameraPosition);
  vec3 nW = normalize(vWorldNormal);
  mat3 M = mat3(modelMatrix);
  mat3 R = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
  vec3 rdL = transpose(R) * rdW;
  vec3 nL = normalize(vLocal);
  // how fast the normal turns per pixel: blur reflections there, no sparkle
  float edgeLod = clamp(log2(length(fwidth(nW)) * 60.0 + 1.0), 0.0, 4.0);
#if MR_GLASS
  vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);
#else
  vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);
#endif
  if (uOut > 1.5) col = toSRGB(clamp(col, 0.0, 1.0));
  else if (uOut > 0.5) col = toSRGB(acesFilmic(col));
  fragColor = vec4(col, 1.0);
}
`;
