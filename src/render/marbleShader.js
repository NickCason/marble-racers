// The marble shader. Glass marbles: the view ray refracts into the sphere,
// marches through a 3D pattern that lives in the marble's own (rotating)
// space, and refracts out to the environment behind - so the inside looks
// deep and turns as the marble rolls. Opaque marbles: a pattern painted on
// the surface, lit by sun + sky with gloss or metal.
//
// One program per pattern (#define PAT_x); colours and knobs are uniforms.

export const GLSL_COMMON = /* glsl */ `
// smoothstep that also works with edges reversed (GLSL leaves that undefined
// and some drivers return 0)
float sst(float a, float b, float x) { return a < b ? smoothstep(a, b, x) : 1.0 - smoothstep(b, a, x); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// gradient noise, -1..1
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
// cellular: (F1, F2)
vec2 worley(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int x = -1; x <= 1; x++)
  for (int y = -1; y <= 1; y++)
  for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = hash33(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

export const marbleVert = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const marbleFrag = /* glsl */ `
uniform samplerCube uEnv;
uniform float uEnvLod;
uniform float uEnvI;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uTint;
uniform vec4 uP; // pattern knobs
uniform float uSeed;
uniform float uTime;
uniform float uLight; // 0 in shadow .. 1 sunlit
uniform float uSteps;
uniform float uGlow;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocal;

${GLSL_COMMON}

vec3 env(vec3 d, float lod) { return textureLod(uEnv, d, lod).rgb * uEnvI; }

// ---------------------------------------------------------------- glass
#ifdef MR_GLASS
// Pattern inside the glass at local point p (|p|<=1): rgb + density (per unit length)
vec4 inside(vec3 p) {
  vec3 q = p + uSeed * 0.0;
#if defined(PAT_CATSEYE)
  // leaf-shaped vanes through the core, twisting along y
  float n = uP.x; // vane count
  float tw = uP.y; // twist
  float ang = atan(q.z, q.x) - tw * q.y;
  float sector = 3.14159 / n;
  float a = mod(ang + sector * 0.5, sector) - sector * 0.5;
  float r = length(q.xz);
  float dist = abs(sin(a)) * r;
  // thin leaf-shaped petals through the core (a leaf seen face-on is the
  // "eye"; edge-on it's a line), gently twisted
  float yy = q.y / 0.66;
  float leaf = 0.55 * sqrt(max(0.0, 1.0 - yy * yy));
  float u = cos(a) * r; // along the petal, out from the axis
  float w = 0.028;
  float d = sst(w, w * 0.4, dist) * sst(leaf, leaf - 0.06, u) * step(abs(yy), 1.0);
  float k = floor((ang + sector * 0.5) / sector);
  vec3 c = mod(k, 2.0) < 1.0 ? uColA : uColB;
  return vec4(c * 1.25, d * 160.0);
#elif defined(PAT_SWIRL)
  // ribbons twisting round the axis, near the skin, plus a thin core
  float ang = atan(q.z, q.x) - uP.y * q.y;
  float r = length(q.xz);
  float bands = uP.x;
  float s = sin(ang * bands + gnoise(q * 2.5 + uSeed) * 0.9);
  float rib = sst(0.55, 0.92, s) * sst(0.3, 0.55, r) * sst(0.95, 0.8, length(q));
  float which = sin(ang * bands * 0.5 + 1.3);
  vec3 c = which > 0.3 ? uColA : which > -0.3 ? uColB : uColC;
  float core = sst(0.12, 0.04, r) * sst(0.85, 0.6, abs(q.y)) * uP.z;
  return vec4(mix(c, vec3(1.0), core), (rib * 16.0 + core * 30.0));
#elif defined(PAT_INK)
  // rainbow ink billowing in clear water-glass; it slowly churns. Big,
  // smooth tendrils (strong domain warp), each holding one colour that
  // flows into the next.
  float t = uTime * 0.12;
  vec3 w1 = vec3(fbm2(q * 0.9 + vec3(t, 0.0, -t) + uSeed), fbm2(q * 0.9 + vec3(7.1, t, 2.3) + uSeed), fbm2(q * 0.9 + vec3(-3.4, 5.2, t) + uSeed));
  vec3 qq = q * uP.x * 0.8 + w1 * 1.3;
  float f = fbm2(qq * 1.25);
  float ink = sst(0.12, 0.2, f) * sst(0.97, 0.75, length(q));
  float edge = sst(0.05, 0.12, f) * (1.0 - sst(0.12, 0.2, f));
  float hue = fract(gnoise(qq * 0.32 + 11.0) * 0.8 + q.y * 0.25 + uSeed * 0.13 + t * 0.1);
  vec3 c = hsv2rgb(vec3(hue, 1.0, 1.0));
  return vec4(c * 1.2, (ink * 55.0 + edge * 14.0) * uP.y);
#elif defined(PAT_GALAXY)
  float r = length(q.xz);
  float ang = atan(q.z, q.x);
  float arm = cos(2.0 * (ang - log(r + 0.05) * 2.6 - uSeed));
  float disk = exp(-q.y * q.y * 30.0) * sst(0.95, 0.2, r);
  float neb = sst(-0.1, 0.6, fbm3(q * 2.2 + uSeed)) * 0.7;
  float arms = sst(0.2, 0.95, arm) * disk;
  vec3 c = mix(uColA, uColB, sst(0.0, 0.9, arm * 0.5 + 0.5 + q.y));
  c = mix(c, vec3(1.0, 0.95, 0.85), sst(0.25, 0.0, length(q)) * 0.9); // bright core
  // stars: tiny bright points
  vec3 sp = q * 22.0;
  vec3 h = hash33(floor(sp));
  float star = step(0.94, h.x) * sst(0.38, 0.05, length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.4));
  float dens = arms * 6.0 + neb * 2.4 + sst(0.3, 0.0, length(q)) * 8.0;
  return vec4(c * (1.0 + star * 12.0) + star * 6.0, dens + star * 60.0);
#elif defined(PAT_LAVA)
  float t = uTime * 0.6;
  vec2 wv = worley(q * 3.2 + vec3(0.0, t * 0.05, 0.0) + uSeed);
  float crack = sst(0.045, 0.0, wv.y - wv.x) * sst(0.95, 0.6, length(q));
  float core = sst(0.32, 0.0, length(q));
  float pulse = 0.7 + 0.3 * sin(t * 2.0 + q.y * 4.0);
  vec3 hot = mix(uColA, uColB, core * 0.8);
  float smoke = sst(0.0, 0.5, fbm2(q * 2.0 + uSeed)) * 1.2;
  float dens = (crack * 20.0 + core * 10.0) * pulse;
  return vec4(hot * (1.2 + core * 1.5) * step(0.01, crack + core) + vec3(0.02, 0.01, 0.01) * smoke, dens + smoke);
#elif defined(PAT_OPAL)
  float n = fbm3(q * 2.6 + uSeed);
  float hue = fract(n * 1.6 + q.y * 0.4 + uSeed * 0.2);
  vec3 c = mix(vec3(1.0), hsv2rgb(vec3(hue, 0.7, 1.0)), sst(0.0, 0.5, abs(n)));
  return vec4(c, 2.6 + sst(0.1, 0.4, n) * 4.0);
#elif defined(PAT_CLEAR)
  // a few bubbles
  vec3 sp = q * 4.5;
  vec3 h = hash33(floor(sp) + uSeed);
  float b = step(0.82, h.x) * sst(0.2, 0.12, length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.4)) * sst(0.12, 0.17, length(fract(sp) - 0.5 - (h.yzx - 0.5) * 0.4));
  return vec4(vec3(1.4), b * 18.0);
#else
  return vec4(0.0);
#endif
}

#ifdef PAT_FIGURE
// a little figure set in clear glass (sulphide): heart or star
float sdFigure(vec3 p) {
  p *= 1.0 / uP.z;
  if (uP.x < 0.5) {
    // heart
    p.y -= 0.05;
    vec3 q = p * vec3(1.0, 1.1, 1.6);
    float x = abs(q.x);
    float y = q.y + 0.05;
    float z = q.z;
    float a = x * x + (y - sqrt(x) * 0.55) * (y - sqrt(x) * 0.55) + z * z;
    return (sqrt(a) - 0.42) * 0.55 * uP.z;
  }
  // five point star, extruded
  float an = atan(p.x, p.y);
  float r = length(p.xy);
  float k = 3.14159 / 5.0;
  float m = mod(an + k, 2.0 * k) - k;
  vec2 q = r * vec2(cos(m), abs(sin(m)));
  vec2 a = vec2(0.45, 0.0), b = vec2(0.18 * cos(k), 0.18 * sin(k));
  vec2 ba = b - a, pa = q - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float d2 = length(pa - ba * h) * sign(pa.x * ba.y - pa.y * ba.x);
  float d = max(-d2, abs(p.z) - 0.09) ;
  return (d - 0.02) * uP.z;
}
#endif

vec3 shadeGlass(vec3 rdW, vec3 nW, vec3 nL, vec3 rdL) {
  float ior = 1.5;
  float cosi = clamp(dot(-rdW, nW), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
  vec3 refl = env(reflect(rdW, nW), 0.4);
  vec3 rd = refract(rdL, nL, 1.0 / ior);
  vec3 p0 = vLocal;
  float tExit = -2.0 * dot(p0, rd);
  int N = int(uSteps);
  float dt = tExit / uSteps;
  vec3 acc = vec3(0.0);
  float T = 1.0;
  float jitter = hash13(vec3(gl_FragCoord.xy, uTime * 60.0)) * 0.8;
  vec3 lit = uSunCol * (0.3 + 0.7 * uLight) * 0.42 + env(nW, uEnvLod) * 0.42;
  vec3 tintAbs = (1.0 - uTint) * 1.1;
  vec3 Tc = vec3(1.0);
#ifdef PAT_FIGURE
  // ray-march the figure (opaque)
  float t = 0.0;
  bool hit = false;
  vec3 hp;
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
    float dif = 0.45 + 0.55 * clamp(dot(n, normalize(vec3(0.3, 0.8, 0.5))), 0.0, 1.0);
    vec3 fc = uColA * dif * (0.6 + 0.4 * uLight) * 1.15 + pow(clamp(dot(reflect(rd, n), normalize(vec3(0.3, 0.8, 0.5))), 0.0, 1.0), 30.0) * 0.6;
    acc = fc * exp(-tintAbs * t);
    T = 0.0;
  }
  Tc = exp(-tintAbs * tExit);
#else
  for (int i = 0; i < 64; i++) {
    if (i >= N) break;
    vec3 p = p0 + rd * (dt * (float(i) + jitter));
    vec4 s = inside(p);
    float a = 1.0 - exp(-s.a * dt);
    vec3 col = s.rgb;
#if defined(PAT_GALAXY) || defined(PAT_LAVA)
    col *= 1.0 + uGlow;
#else
    col *= lit;
#endif
    acc += T * Tc * col * a;
    T *= 1.0 - a;
    Tc *= exp(-tintAbs * dt);
    if (T < 0.02) break;
  }
#endif
  // out the back: refract to the world and look up what's behind
  vec3 pe = p0 + rd * tExit;
  vec3 ne = -pe;
  vec3 ro = refract(rd, ne, ior);
  if (dot(ro, ro) < 0.001) ro = reflect(rd, ne);
  // back to world space
  mat3 M = mat3(modelMatrix);
  mat3 R = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
  vec3 behind = env(normalize(R * ro), 0.8) * Tc * uTint;
  vec3 col = acc + T * behind;
  // sun glint
  vec3 h = reflect(rdW, nW);
  float spec = pow(clamp(dot(h, uSunDir), 0.0, 1.0), 900.0) * 14.0 + pow(clamp(dot(h, uSunDir), 0.0, 1.0), 60.0) * 0.25;
  return mix(col, refl, F) + uSunCol * spec * uLight;
}
#endif

// ---------------------------------------------------------------- opaque
#ifdef MR_OPAQUE
// surface colour at local point p; sets roughness and metalness
vec3 surface(vec3 p, inout float rough, inout float metal, inout vec3 nL) {
#if defined(PAT_SOLID)
  float b = sst(0.02, 0.0, abs(p.y) - uP.x * 0.3);
  return mix(uColA, uColB, b * step(0.01, uP.x));
#elif defined(PAT_PEARL)
  rough = 0.18;
  return uColA;
#elif defined(PAT_STEEL)
  rough = 0.06 + uP.x * 0.25;
  metal = 1.0;
  return uColA;
#elif defined(PAT_AGATE)
  float w = fbm3(p * 1.7 + uSeed) * 1.4;
  float b = sin((p.y + w) * uP.x);
  float b2 = sin((p.y * 1.7 + w * 0.6) * uP.x * 0.5 + 1.0);
  vec3 c = mix(uColA, uColB, sst(-0.4, 0.4, b));
  c = mix(c, uColC, sst(0.6, 0.95, b2) * 0.8);
  rough = 0.22;
  return c;
#elif defined(PAT_PLANET)
  float kind = uP.x;
  if (kind < 0.5) {
    // earth
    float land = fbm3(p * 2.2 + uSeed) + 0.1;
    vec3 ocean = mix(vec3(0.02, 0.12, 0.42), vec3(0.05, 0.35, 0.62), sst(-0.3, 0.1, land));
    vec3 ground = mix(vec3(0.16, 0.45, 0.12), vec3(0.55, 0.45, 0.25), sst(0.15, 0.45, land + gnoise(p * 9.0) * 0.1));
    vec3 c = land > 0.12 ? ground : ocean;
    c = mix(c, vec3(0.95), sst(0.78, 0.88, abs(p.y) + gnoise(p * 6.0) * 0.05));
    float cl = sst(0.1, 0.5, fbm3(p * 3.0 + vec3(uTime * 0.02, 0.0, 0.0) + 7.0));
    c = mix(c, vec3(1.0), cl * 0.85);
    rough = land > 0.12 ? 0.8 : 0.25;
    return c;
  } else if (kind < 1.5) {
    // jupiter
    float y = p.y + fbm3(p * vec3(1.5, 4.0, 1.5) + uSeed) * 0.12;
    float b = sin(y * 22.0) * 0.5 + 0.5;
    vec3 c = mix(vec3(0.85, 0.72, 0.55), vec3(0.62, 0.38, 0.22), b);
    c = mix(c, vec3(0.97, 0.93, 0.85), sst(0.6, 1.0, sin(y * 9.0 + 1.0)) * 0.6);
    float spot = sst(0.22, 0.12, length((p - normalize(vec3(0.6, -0.35, 0.7))) * vec3(1.0, 1.8, 1.0)));
    c = mix(c, vec3(0.75, 0.25, 0.15), spot);
    rough = 0.6;
    return c;
  } else if (kind < 2.5) {
    // mars
    float n = fbm3(p * 2.5 + uSeed);
    vec3 c = mix(vec3(0.75, 0.32, 0.14), vec3(0.45, 0.18, 0.1), sst(-0.2, 0.4, n));
    c = mix(c, vec3(0.95, 0.92, 0.9), sst(0.86, 0.93, abs(p.y)));
    rough = 0.85;
    return c;
  } else {
    // moon
    vec2 wv = worley(p * 3.5 + uSeed);
    float crater = sst(0.35, 0.25, wv.x) - sst(0.25, 0.15, wv.x) * 0.6;
    float n = fbm3(p * 4.0) * 0.15;
    vec3 c = vec3(0.62 + n - crater * 0.18);
    rough = 0.95;
    return c;
  }
#elif defined(PAT_EYE)
  vec3 dir = vec3(0.0, 0.0, 1.0);
  float d = acos(clamp(dot(normalize(p), dir), -1.0, 1.0));
  float iris = sst(0.42, 0.4, d);
  float pupil = sst(0.19, 0.17, d);
  float ang = atan(p.y, p.x);
  vec3 irisC = uColA * (0.7 + 0.5 * gnoise(vec3(ang * 6.0, d * 20.0, uSeed))) ;
  irisC = mix(irisC, uColA * 0.4, sst(0.3, 0.42, d));
  vec3 c = vec3(0.97, 0.95, 0.93);
  float vein = sst(0.03, 0.0, abs(gnoise(p * 6.0 + uSeed) )) * sst(0.5, 1.6, d);
  c = mix(c, vec3(0.8, 0.1, 0.1), vein * 0.7);
  c = mix(c, irisC, iris);
  c = mix(c, vec3(0.02), pupil);
  rough = 0.08;
  return c;
#elif defined(PAT_WOOD)
  float r = length(p.xz + vec2(0.35, 0.0)) * 9.0 + fbm3(p * vec3(2.0, 0.5, 2.0) + uSeed) * 2.5;
  float ring = sst(0.0, 0.8, abs(sin(r * 3.14159)));
  vec3 c = mix(uColA * 0.65, uColA, ring);
  c *= 0.9 + 0.1 * gnoise(p * vec3(40.0, 3.0, 40.0));
  rough = 0.55;
  return c;
#elif defined(PAT_CANDY)
  float ang = atan(p.z, p.x) + p.y * uP.y;
  float s = sin(ang * uP.x);
  vec3 c = mix(uColA, uColB, sst(-0.1, 0.1, s));
  rough = 0.12;
  return c;
#elif defined(PAT_DISCO)
  // mirror tiles: snap the normal to a lat-long grid
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(p.z, p.x);
  float rows = 12.0;
  float li = floor(lat / 3.14159 * rows + 0.5);
  float latc = li * 3.14159 / rows;
  float cols = max(4.0, floor(rows * 2.0 * cos(latc)));
  float lo = floor(lon / 6.28318 * cols + 0.5) / cols * 6.28318;
  vec3 tn = vec3(cos(latc) * cos(lo), sin(latc), cos(latc) * sin(lo));
  float gu = abs(fract(lat / 3.14159 * rows + 0.5) - 0.5);
  float gv = abs(fract(lon / 6.28318 * cols + 0.5) - 0.5);
  float grout = sst(0.42, 0.48, max(gu, gv));
  nL = normalize(mix(tn, p, 0.15));
  metal = 1.0 - grout;
  rough = 0.02 + grout * 0.8;
  return mix(uColA, vec3(0.05), grout);
#elif defined(PAT_CONFETTI)
  vec3 sp = p * 7.0;
  vec3 h = hash33(floor(sp) + uSeed);
  float dot1 = sst(0.32, 0.25, length(fract(sp) - 0.5 - (h - 0.5) * 0.3)) * step(0.45, h.y);
  vec3 cc = hsv2rgb(vec3(h.z, 0.8, 1.0));
  rough = 0.35;
  return mix(uColA, cc, dot1);
#else
  return uColA;
#endif
}

vec3 shadeOpaque(vec3 rdW, vec3 nW, vec3 nL) {
  float rough = 0.25;
  float metal = 0.0;
  vec3 n2 = nL;
  vec3 base = surface(nL, rough, metal, n2);
  mat3 M = mat3(modelMatrix);
  mat3 R = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
  vec3 n = normalize(R * n2);
  float cosv = clamp(dot(-rdW, n), 0.0, 1.0);
  float dif = clamp(dot(n, uSunDir), 0.0, 1.0) * uLight;
  vec3 amb = env(n, uEnvLod) * 0.9;
  vec3 r = reflect(rdW, n);
  float lod = mix(0.0, uEnvLod, sqrt(rough));
  vec3 spec = env(r, lod);
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - cosv, 5.0);
#ifdef PAT_PEARL
  // thin-film sheen
  vec3 film = hsv2rgb(vec3(fract(cosv * 1.6 + uSeed * 0.1), 0.45, 1.0));
  base = mix(base, base * film * 1.2, 0.55);
  F = mix(F, film * 0.35, 0.5);
#endif
  vec3 dc = base * (1.0 - metal) * (uSunCol * dif * 0.9 + amb);
  vec3 sc = spec * F;
  float hl = pow(clamp(dot(r, uSunDir), 0.0, 1.0), mix(1200.0, 20.0, rough)) * (1.0 - rough) * 8.0;
  return dc + sc + uSunCol * hl * uLight * mix(vec3(1.0), base, metal);
}
#endif

void main() {
  vec3 rdW = normalize(vWorldPos - cameraPosition);
  vec3 nW = normalize(vWorldNormal);
  mat3 M = mat3(modelMatrix);
  mat3 R = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
  vec3 rdL = transpose(R) * rdW;
  vec3 nL = normalize(vLocal);
  vec3 col;
#ifdef MR_GLASS
  col = shadeGlass(rdW, nW, nL, rdL);
#else
  col = shadeOpaque(rdW, nW, nL);
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
