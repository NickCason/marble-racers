// Meshes for a whole generated track: channels, funnels and bowls, plinko
// boards, gates, bumpers, paddle wheels, spinning tumblers, support poles,
// and the start/finish dressing.

import * as THREE from 'three';
import { channelGeometry, chains, thickOutline } from './trackMesh.js';
import { surfacePair } from './surfaces.js';
import { trackGlassMaterial, GLASS_LAYER } from './glassPass.js';
import { TRACK_THEMES } from './themes.js';
import { injectCaustics } from './caustics.js';
import { CUT, HOLO_PARS } from './holo.js';
import { Path } from '../physics/path.js';
import { makeProfile } from '../physics/profile.js';
import { linksOf } from '../track/ports.js';
import { drawObstacle } from './obstacleView.js';

// Cutaway: track surfaces between the camera and the marbles being watched
// turn into a see-through hologram (render/holo.js), so the pack is never
// hidden behind a wall.
export { CUT };

export function withCutaway(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, CUT);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;\n' + HOLO_PARS)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float holoKv = holoK(vCutWorld);
        if (holoDiscard(vCutWorld, holoKv)) discard;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // moulded plastic isn't perfectly even: its gloss drifts a little
        float plq = fract(sin(dot(floor(vCutWorld * 2.3), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        roughnessFactor = clamp(roughnessFactor * (0.86 + 0.28 * plq) + 0.02 * sin(vCutWorld.x * 7.1 + vCutWorld.z * 5.3), 0.02, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // and a fine orange-peel texture catches the light
        {
          vec3 pq = vCutWorld * 38.0;
          vec3 pn = vec3(sin(pq.x + sin(pq.y * 1.3)), sin(pq.y * 1.1 + sin(pq.z * 0.9)), sin(pq.z * 1.2 + sin(pq.x * 1.1)));
          normal = normalize(normal + (viewMatrix * vec4(pn * 0.012, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        if (holoKv > 0.02) gl_FragColor.rgb = holoColor(gl_FragColor.rgb, vCutWorld, inverseTransformDirection(normal, viewMatrix), normalize(cameraPosition - vCutWorld), holoKv);`,
      );
    // glass marbles throw their caustics on the track
    injectCaustics(sh);
  };
  mat.customProgramCacheKey = () => 'holo+caustics';
  return mat;
}

export const PALETTE = [0xff4d5e, 0xffa23a, 0xffd23f, 0x3ccf6e, 0x2fb8ff, 0x5b6cff, 0xb05cff, 0xff5fb8];

function plasticMat(color, f = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: f.rough ?? 0.32, metalness: 0, clearcoat: f.clearcoat ?? 0.7, clearcoatRoughness: 0.18 });
  if (f.glow) {
    m.emissive = new THREE.Color(color);
    m.emissiveIntensity = f.glow;
  }
  return withCutaway(m);
}
let _env = null;
let _theme = TRACK_THEMES.toybox;
// glass takes the theme's tint (the moon's clear green), stronger than the
// near-colourless default so it reads as coloured glass
const glassMat = () =>
  _env
    ? trackGlassMaterial(_env, _theme.glass ? _theme.glass.tint : 0xeaf7ff, CUT, { tintAmt: _theme.glass ? _theme.glass.amt ?? 0.3 : 0.06 })
    : withCutaway(new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, roughness: 0.04, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
const metalMat = (color = 0xdfe4ea) => withCutaway(new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 1 }));

// Lathe a 2D (rho, y) profile around a vertical axis. rScale stretches it
// outward (a hexagon round a round funnel: its flats touch the circle).
function latheGeometry(prof, steps = 72, rScale = 1) {
  const loops = chains(prof).flatMap((c) => thickOutline(c, prof.t));
  const pos = [];
  const nrm = [];
  const index = [];
  let base = 0;
  for (const ol of loops) {
    const m = ol.length;
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      for (const o of ol) {
        pos.push(o.x * c * rScale, o.y, o.x * s * rScale);
        nrm.push(o.nx * c, o.ny, o.nx * s);
      }
    }
    for (let k = 0; k < steps; k++) {
      for (let j = 0; j < m - 1; j++) {
        const a = base + k * m + j, b = a + 1, cc = a + m, d = cc + 1;
        index.push(a, cc, b, b, cc, d);
      }
    }
    base += (steps + 1) * m;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(index);
  return g;
}

function checkerTexture(n = 8) {
  const c = document.createElement('canvas');
  c.width = 64 * n;
  c.height = 128;
  const x = c.getContext('2d');
  for (let i = 0; i < n * 2; i++)
    for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? '#111' : '#fff';
      x.fillRect(i * 32, j * 32, 32, 32);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function bannerTexture(text, bg = '#ff2d55', fg = '#fff') {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, c.width, c.height);
  // checker trim
  for (let i = 0; i < 64; i++) {
    x.fillStyle = i % 2 ? '#111' : '#fff';
    x.fillRect(i * 16, 0, 16, 14);
    x.fillStyle = i % 2 ? '#fff' : '#111';
    x.fillRect(i * 16, c.height - 14, 16, 14);
  }
  x.fillStyle = fg;
  x.font = 'italic 900 92px system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A banner across a track at frame f: spanning its side (n), standing up
// its up (b), facing along it. The facing is n x b, so the basis is a true
// rotation whichever way round a frame's side points (the start plate's
// side runs the other way from a channel's: n, b, -t there was a mirror,
// and the START banner came out twisted on some tracks).
// pieces no support pole may stand on: they turn, tip or bounce
const MOVING = new Set(['whirlpool', 'seesaw', 'trampoline', 'tumbler', 'cannon', 'kickback']);

function bannerQuat(f) {
  const n = new THREE.Vector3(f.nx, f.ny, f.nz).normalize();
  const b = new THREE.Vector3(f.bx, f.by, f.bz).normalize();
  const z = new THREE.Vector3().crossVectors(n, b).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n, b, z));
}

export class TrackView {
  constructor(scene, track, world, env = null, opts = {}) {
    _env = env;
    _theme = opts.theme || TRACK_THEMES.toybox;
    this.theme = _theme;
    this.scene = scene;
    this.track = track;
    this.world = world;
    this.laps = opts.laps || 1;
    this.group = new THREE.Group();
    this.group.name = 'track';
    scene.add(this.group);
    this.animated = []; // {update(t)}
    this.mats = {};
    this.build();
  }

  // a piece's look under the theme: some of the plain plastic pieces become
  // clear tinted glass or polished metal (picked by the piece's place on the
  // route, so it's the same every time the track is raced)
  styleOf(p) {
    if (p.material !== 'plastic') return p.material;
    const th = this.theme;
    const i = p.routeIndex ?? p.index ?? 0;
    const h = (Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
    const u = h < 0 ? h + 1 : h;
    if (th.glass && u < th.glass.share) return 'glass';
    if (th.metal && u < th.metal.share) return 'metal';
    return 'plastic';
  }

  mat(kind, color) {
    const key = kind + ':' + color;
    if (!this.mats[key]) {
      const th = this.theme;
      // a theme of real surfaces: wood rails, steel posts, brass trim
      const surf =
        th.surfaces && kind !== 'glass'
          ? kind === 'metal' ? 'steel'
          : kind === 'support' ? th.supportSurface || 'steel'
          : kind === 'accent' ? th.accentSurface || 'brass'
          : th.surfaces[color % th.surfaces.length]
          : null;
      if (surf) return (this.mats[key] = surfacePair(surf));
      this.mats[key] =
        kind === 'glass' ? glassMat()
        : kind === 'metal' ? metalMat(th.metal ? th.metal.color : undefined)
        : kind === 'support' ? withCutaway(new THREE.MeshStandardMaterial({ color: th.support, roughness: 0.6, metalness: 0.1 }))
        : kind === 'accent' ? plasticMat(th.accent, th.accentGlow ? { ...th.finish, glow: th.accentGlow } : th.finish)
        : plasticMat(th.colors[color % th.colors.length], th.finish);
    }
    return this.mats[key];
  }

  add(mesh, shadow = true) {
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (mesh.material && mesh.material.isShaderMaterial && mesh.material.transparent) mesh.layers.set(GLASS_LAYER);
    this.group.add(mesh);
    return mesh;
  }

  build() {
    // what each piece is drawn with (the build animation shows them one by
    // one); then the extras (posts, finish, lift)
    this.pieceObjs = new Map();
    for (const p of this.track.all) {
      const n0 = this.group.children.length;
      this._piece(p);
      this.pieceObjs.set(p, this.group.children.slice(n0));
    }
    const n1 = this.group.children.length;
    this.supports();
    this.finish();
    if (this.laps > 1 && this.track.lift) this.lift(this.track.lift);
    this.joints();
    this.lips();
    this.extraObjs = this.group.children.slice(n1);
    // textured surfaces follow a channel's path; everything else (bowls,
    // boards, posts) takes the projected version. And every plain material
    // learns the hologram (cutaways, the build), like the rest
    this.group.traverse((o) => {
      const m = o.material;
      if (!m || Array.isArray(m)) return;
      if (m.userData && m.userData.tri && !(o.geometry && o.geometry.userData.pathUv)) o.material = m.userData.tri;
      else if ((m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) && !Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) withCutaway(m);
    });
  }

  // Joints: where one piece meets the next (track/ports.js links), a
  // collar round the channel in the theme's style - puzzle tabs on grass,
  // melted rock dripping in the volcano, ice shards, a colour fade on
  // candy, blinking tech on the moon, brass and rivets in the workshop,
  // rope at the beach. Only where the pieces differ (a plain run of one
  // colour stays seamless).
  joints() {
    const style = this.theme.joint || 'puzzle';
    const th = this.theme;
    let k = 0;
    for (const L of linksOf(this.track)) {
      const a = L.a, b = L.b;
      if (a.type !== 'channel' || b.type !== 'channel' || !b.path || a.hidden || b.hidden) continue;
      const prof = b.profileAt ? b.profileAt(0) : b.profile;
      if (prof.kind === 'rails' || (a.profile && a.profile.kind === 'rails')) continue;
      const same = a.color === b.color && a.profile.kind === b.profile.kind && this.styleOf(a) === this.styleOf(b);
      if (same) continue;
      this._joint(style, b, prof, a.color, b.color, k++, th, a);
    }
  }

  // A collar where two pieces meet: astride the seam (half on each), sized
  // to the bigger of the two over its length - so neither end pokes through
  // it as one changes shape into the other - hugging the outside.
  // A rolled lip on every channel end that meets the air (a drop, a jump)
  // or something that isn't a channel (a funnel's rim, a board, the finish
  // bowl): a finished edge instead of the wall's raw cut.
  lips() {
    const r = this.track.route;
    for (let i = 0; i < r.length; i++) {
      const p = r[i];
      if (p.type !== 'channel' || p.hidden || p.spin || !p.path || p.len < 0.6) continue;
      if (p.profile.kind === 'rails') continue;
      const look = this.mat(this.styleOf(p), p.color);
      const prev = r[i - 1], next = r[i + 1];
      if (!prev || prev.type !== 'channel') this._lip(p, 0, look);
      if (!next || next.type !== 'channel') this._lip(p, 1, look);
    }
  }

  _lip(p, end, mat) {
    const L = 0.13;
    const s0 = end ? p.len - L : 0;
    const fr = (s) => {
      const f = p.frameAtS(s);
      return { p: [f.px, f.py, f.pz], t: [f.tx, f.ty, f.tz], n: [f.nx, f.ny, f.nz], b: [f.bx, f.by, f.bz] };
    };
    const P = Path.fromFrames([fr(s0), fr(s0 + L / 2), fr(s0 + L)]);
    const prof = p.profileAt ? p.profileAt(end) : p.profile;
    const params = { ...prof.params, t: prof.t + 0.09, w: prof.w + 0.08 };
    if (!prof.closed) params.h = prof.h + 0.035;
    const g = channelGeometry({ path: P, profile: makeProfile(prof.kind, params), len: P.len });
    const m = this.add(new THREE.Mesh(g, mat));
    if (p.material === 'glass' || this.styleOf(p) === 'glass') {
      m.renderOrder = 2;
      m.layers.set(GLASS_LAYER);
    }
  }

  _joint(style, b, prof, colA, colB, k, th, a = null) {
    const half = Math.min(0.24, b.len * 0.2, a ? a.len * 0.2 : 0.24);
    const frOf = (piece, s) => {
      const f = piece.frameAtS(s);
      return { p: [f.px, f.py, f.pz], t: [f.tx, f.ty, f.tz], n: [f.nx, f.ny, f.nz], b: [f.bx, f.by, f.bz] };
    };
    const frames = a && a.frameAtS ? [frOf(a, Math.max(0, a.len - half)), frOf(b, 0), frOf(b, half)] : [frOf(b, 0), frOf(b, half), frOf(b, half * 2)];
    const P = Path.fromFrames(frames);
    const len = half * 2;
    // the envelope: the biggest of the shapes it goes round
    let W0 = prof.w, H0 = prof.h;
    const sizes = [b.profileAt ? b.profileAt(Math.min(1, half / b.len)) : b.profile];
    if (a && a.profileAt) sizes.push(a.profileAt(1));
    for (const q of sizes) {
      if (q.kind === prof.kind || !q.closed) {
        W0 = Math.max(W0, q.w);
        if (!q.closed) H0 = Math.max(H0, q.h);
      }
    }
    const grow = 0.07;
    const params = { ...prof.params, t: prof.t + 0.12 };
    if (prof.kind !== 'tube' && prof.kind !== 'hextube' && prof.kind !== 'box') params.h = H0 + 0.05;
    params.w = W0 + grow * 2;
    const cp = makeProfile(prof.kind, params);
    const g = channelGeometry({ path: P, profile: cp, len: P.len });
    const look = (n) => this.mat('plastic', n);
    let mat = look(colB);
    if (style === 'melt') mat = withCutaway(new THREE.MeshStandardMaterial({ color: 0x2a2224, roughness: 0.6, emissive: new THREE.Color(0xff5a10), emissiveIntensity: 0.18 }));
    if (style === 'shards') mat = this.mat('glass', 0);
    if (style === 'tech') mat = withCutaway(new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.35, metalness: 0.7 }));
    if (style === 'collar' || style === 'rivet') mat = this.mat('accent', 0);
    if (style === 'rope') mat = withCutaway(new THREE.MeshStandardMaterial({ color: 0xc9a56a, roughness: 0.95 }));
    if (style === 'gradient') {
      // one colour fading into the next along the collar
      const ca = new THREE.Color(th.colors[colA % th.colors.length]), cb = new THREE.Color(th.colors[colB % th.colors.length]);
      const pos = g.attributes.position, uv = g.attributes.uv;
      const col = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        c.copy(ca).lerp(cb, Math.min(1, uv.getX(i) / Math.max(1e-6, P.len)));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      mat = withCutaway(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 0.9 }));
    }
    const collar = this.add(new THREE.Mesh(g, mat), style !== 'shards');
    if (style === 'shards') {
      collar.renderOrder = 2;
      collar.layers.set(GLASS_LAYER);
    }
    // the decorations, round the collar's outside
    const f = b.frameAtS(a ? 0 : half);
    const at = (x, y) => new THREE.Vector3(f.px + f.nx * x + f.bx * y, f.py + f.ny * x + f.by * y, f.pz + f.nz * x + f.bz * y);
    const W = cp.w / 2 + 0.05, H = cp.h;
    const sideH = Math.min(H * 0.55, prof.kind === 'tube' || prof.kind === 'hextube' ? cp.w / 2 : H * 0.55);
    const add = (mesh) => {
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    if (style === 'puzzle') {
      // a clip button in the last piece's colour on each side, flush with the
      // collar (round balls here read as stray marbles)
      const tab = look(colA);
      const geo = new THREE.CylinderGeometry(0.17, 0.17, 0.07, 20);
      const rim = new THREE.TorusGeometry(0.17, 0.025, 6, 20);
      for (const sx of [-1, 1]) {
        const dir = new THREE.Vector3(f.nx * sx, f.ny * sx, f.nz * sx);
        const m = add(new THREE.Mesh(geo, tab));
        m.position.copy(at(sx * (W + 0.02), sideH));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const r2 = add(new THREE.Mesh(rim, look(colB)));
        r2.position.copy(at(sx * (W + 0.055), sideH));
        r2.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      }
    } else if (style === 'melt') {
      // glowing drips hanging off it
      const drip = withCutaway(new THREE.MeshStandardMaterial({ color: 0x3a1a0a, emissive: new THREE.Color(0xff6a14), emissiveIntensity: 1.6, roughness: 0.4 }));
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * W * 0.6 + Math.sin(k * 3.1 + i) * 0.15;
        const ln = 0.25 + ((k * 7 + i * 3) % 5) * 0.07;
        const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), drip));
        m.scale.set(1, ln / 0.07, 1);
        m.position.copy(at(x, -0.1 - ln * 0.8));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(f.bx, f.by, f.bz));
      }
    } else if (style === 'shards') {
      // ice crystals bristling out of the join
      const ice = this.mat('glass', 0);
      for (let i = 0; i < 7; i++) {
        const an = (i / 7) * Math.PI * 1.2 - Math.PI * 0.1 + Math.sin(k + i) * 0.2;
        const dir = new THREE.Vector3(f.nx * Math.cos(an) + f.bx * Math.sin(an), f.ny * Math.cos(an) + f.by * Math.sin(an), f.nz * Math.cos(an) + f.bz * Math.sin(an));
        const ln = 0.35 + ((i * 5 + k) % 4) * 0.12;
        const m = add(new THREE.Mesh(new THREE.ConeGeometry(0.08, ln, 5), ice));
        m.position.copy(at(Math.cos(an) * (W + ln * 0.3), H * 0.45 + Math.sin(an) * (W * 0.5 + ln * 0.3)));
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        m.renderOrder = 2;
        m.layers.set(GLASS_LAYER);
      }
    } else if (style === 'tech') {
      // little lights round the rim, blinking in turn
      const lights = [];
      for (let i = 0; i < 4; i++) {
        const lm = new THREE.MeshBasicMaterial({ color: th.accent ?? 0x4dff88 });
        const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lm));
        m.position.copy(at((i < 2 ? -1 : 1) * (W + 0.03), sideH * (i % 2 ? 0.45 : 0.95)));
        lights.push(lm);
      }
      const base = new THREE.Color(th.accent ?? 0x4dff88);
      this.animated.push({ update: (t) => lights.forEach((lm, i) => lm.color.copy(base).multiplyScalar(0.3 + 2.2 * Math.max(0, Math.sin(t * 4 - i * 1.3 - k)))) });
    } else if (style === 'collar' || style === 'rivet') {
      // rivets round the band
      const rv = style === 'rivet' ? withCutaway(new THREE.MeshStandardMaterial({ color: 0x5a4a3a, metalness: 0.8, roughness: 0.4 })) : this.mat('accent', 0);
      for (const [x, y] of [[-W - 0.02, sideH * 0.5], [-W - 0.02, sideH * 1.1], [W + 0.02, sideH * 0.5], [W + 0.02, sideH * 1.1], [0, -0.1]]) {
        const m = add(new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), rv));
        m.position.copy(at(x, y));
      }
    } else if (style === 'rope') {
      // rope wraps: two more rings beside the band
      for (const ds of [-0.12, 0.42]) {
        const fs = b.frameAtS(Math.max(0, Math.min(b.len, len / 2 + ds)));
        const P2 = Path.fromFrames([frOf(b, Math.max(0, len / 2 + ds - 0.05)), frOf(b, Math.max(0, len / 2 + ds + 0.05))]);
        const g2 = channelGeometry({ path: P2, profile: cp, len: P2.len });
        this.add(new THREE.Mesh(g2, mat));
        void fs;
      }
    } else if (style === 'hex') {
      // a black band, like a bee's stripe
      const P3 = Path.fromFrames([frOf(b, len * 0.35), frOf(b, len * 0.65)]);
      const g3 = channelGeometry({ path: P3, profile: makeProfile(prof.kind, { ...params, w: params.w + 0.04, t: params.t + 0.04 }), len: P3.len });
      this.add(new THREE.Mesh(g3, withCutaway(new THREE.MeshStandardMaterial({ color: 0x1a1208, roughness: 0.5 }))));
    }
  }

  _piece(p) {
    {
      if (p.type === 'channel') this.channel(p);
      else if (p.type === 'revolution') this.revolution(p);
      else if (p.type === 'plinko') this.plinko(p);
      else if (p.type === 'board') this.board(p);
      else if (p.type === 'startplate') this.startPlate(p);
      else if (p.type === 'gate') this.gate(p);
      else if (p.type === 'posts') this.posts(p);
      else if (p.type === 'paddles') this.paddles(p);
      else if (p.type === 'pendulum') this.pendulum(p);
      else if (p.type === 'tumbler') this.tumbler(p);
      else drawObstacle(this, p, { glassMat, plasticMat, withCutaway, channelGeometry, Path });
    }
  }

  // The tumbler (track/tumbler.js): a glass drum with brass hoops turning
  // about its axis, coloured vanes inside, fixed glass end walls with a
  // mouth at the bottom, standing on four legs.
  tumbler(p) {
    const U = new THREE.Vector3(...p.U), V = new THREE.Vector3(...p.V), T = new THREE.Vector3(...p.T);
    const frame = new THREE.Group();
    frame.position.set(...p.A);
    frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(U, V, T));
    this.group.add(frame);
    const spin = new THREE.Group();
    frame.add(spin);
    const R = p.R, L = p.len;
    // the glass drum
    const hexR = this.track.honey ? 1 / Math.cos(Math.PI / 6) : 1;
    const shellGeo = new THREE.CylinderGeometry((R + 0.06) * hexR, (R + 0.06) * hexR, L, this.track.honey ? 6 : 64, 1, true);
    shellGeo.rotateX(Math.PI / 2);
    shellGeo.translate(0, 0, L / 2);
    const shell = new THREE.Mesh(shellGeo, this.mat('glass', 0));
    shell.renderOrder = 2;
    shell.layers.set(GLASS_LAYER);
    spin.add(shell);
    // hoops round it (they show the turning), and the vanes inside
    const hoopM = this.mat('accent', 0);
    for (const a of [0.12, L / 2, L - 0.12]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry((R + 0.12) * hexR, 0.11, 10, this.track.honey ? 6 : 64), hoopM);
      hoop.position.z = a;
      hoop.castShadow = true;
      spin.add(hoop);
      // studs on the hoops, so the turning reads at a glance
      for (let k = 0; k < 8; k++) {
        const an = (k / 8) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), hoopM);
        st.position.set(Math.cos(an) * (R + 0.22), Math.sin(an) * (R + 0.22), a);
        spin.add(st);
      }
    }
    const vaneM = this.mat('plastic', p.color);
    for (let k = 0; k < p.vanes; k++) {
      const ph = (k / p.vanes) * Math.PI * 2;
      // a plate, then twisted along the drum (helical flights)
      const VL = L - p.endGap;
      const g = new THREE.BoxGeometry(p.vh, p.vt, VL - 0.05, 1, 1, 40);
      g.translate(R - p.vh / 2, 0, VL / 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const an = ph + p.tau * z;
        const c = Math.cos(an), s2 = Math.sin(an);
        pos.setXYZ(i, x * c - y * s2, x * s2 + y * c, z);
      }
      g.computeVertexNormals();
      const vane = new THREE.Mesh(g, vaneM);
      vane.castShadow = true;
      vane.receiveShadow = true;
      spin.add(vane);
    }
    // the fixed end walls: glass discs with a chute-sized mouth at the bottom
    const Rw = R + 0.1;
    const mh = -R + p.mouth;
    const endGeoFor = (mw) => {
      const yc = -Math.sqrt(Math.max(0, Rw * Rw - mw * mw));
      const sh = new THREE.Shape();
      sh.moveTo(mw, yc);
      sh.absarc(0, 0, Rw, Math.atan2(yc, mw), Math.PI * 2 + Math.atan2(yc, -mw), false);
      sh.lineTo(-mw, mh);
      sh.lineTo(mw, mh);
      sh.lineTo(mw, yc);
      return new THREE.ShapeGeometry(sh, 48);
    };
    const cut = mh;
    const rimM = this.mat('support', 0);
    for (const a of [0, L]) {
      const half = a === 0 ? p.mouthIn : p.mouthOut;
      const endGeo = endGeoFor(half);
      const wall = new THREE.Mesh(endGeo, this.mat('glass', 0));
      wall.position.z = a;
      wall.renderOrder = 2;
      wall.layers.set(GLASS_LAYER);
      frame.add(wall);
      // a bar along the mouth's top edge
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, half * 2, 10), rimM);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, cut, a);
      frame.add(bar);
    }
    // legs down to the ground, two at each end
    const legM = this.mat('support', 0);
    for (const a of [0.5, L - 0.5]) {
      for (const sx of [-1, 1]) {
        const top = p._world(a, sx * R * 0.72, -R * 0.72);
        const foot = [top[0] + U.x * sx * 1.4, 0, top[2] + U.z * sx * 1.4];
        const d = new THREE.Vector3(foot[0] - top[0], foot[1] - top[1], foot[2] - top[2]);
        const len = d.length();
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, len, 10), legM);
        leg.position.set((top[0] + foot[0]) / 2, (top[1] + foot[1]) / 2, (top[2] + foot[2]) / 2);
        leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        leg.castShadow = true;
        this.group.add(leg);
      }
    }
    this.animated.push({ update: () => (spin.rotation.z = p.theta) });
  }

  // The lap lift: a glass tube along its path, a lattice tower round the
  // climb, and a drain in the middle of the cup.
  lift(L) {
    const pts = [];
    for (let i = 0; i < L.xs.length; i += 3) pts.push(new THREE.Vector3(L.xs[i], L.ys[i], L.zs[i]));
    pts.push(new THREE.Vector3(L.xs[L.xs.length - 1], L.ys[L.ys.length - 1], L.zs[L.zs.length - 1]));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.ceil(L.length * 1.5), 0.8, 18, false), glassMat());
    tube.renderOrder = 2;
    tube.layers.set(GLASS_LAYER);
    this.group.add(tube);
    // a stripe along the floor of the level runs, so they read even where
    // the glass is faint (not up the climb: it'd be a pole through the riders)
    let run = [];
    const flush = () => {
      if (run.length > 3) {
        const c = new THREE.CatmullRomCurve3(run, false, 'centripetal');
        const stripe = new THREE.Mesh(new THREE.TubeGeometry(c, run.length * 2, 0.1, 6, false), this.mat('plastic', 3));
        stripe.position.y = -0.74;
        this.group.add(stripe);
      }
      run = [];
    };
    for (let i = 1; i < L.xs.length; i += 2) {
      const dy = Math.abs(L.ys[i] - L.ys[i - 1]) / Math.max(1e-6, L.ds[i] - L.ds[i - 1]);
      if (dy < 0.2) run.push(new THREE.Vector3(L.xs[i], L.ys[i], L.zs[i]));
      else flush();
    }
    flush();
    // the tower: four legs round the climb, a ring every few units
    const T = L.tower;
    const legM = this.mat('plastic', 6);
    const h = T.y1 - T.y0;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, h, 8), legM);
      leg.position.set(T.x + Math.cos(a) * 1.15, T.y0 + h / 2, T.z + Math.sin(a) * 1.15);
      leg.castShadow = true;
      this.group.add(leg);
    }
    const rings = Math.floor(h / 3.5);
    const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(1.15, 0.07, 6, 24), legM, rings);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    for (let i = 0; i < rings; i++) {
      m.compose(new THREE.Vector3(T.x, T.y0 + 1.5 + i * 3.5, T.z), q, new THREE.Vector3(1, 1, 1));
      ring.setMatrixAt(i, m);
    }
    ring.castShadow = true;
    this.group.add(ring);
    // the drain: a dark hole with a chrome ring
    const d = L.drain;
    const hole = new THREE.Mesh(new THREE.CircleGeometry(d.r, 32), new THREE.MeshBasicMaterial({ color: 0x0b0e18 }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(d.x, d.y + 0.015, d.z);
    this.group.add(hole);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.08, 8, 32), metalMat());
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(d.x, d.y + 0.03, d.z);
    this.group.add(rim);
  }

  channel(p) {
    if (p.hidden) return; // drawn by something round it (the cannon's barrel)
    const g = channelGeometry(p);
    g.userData.pathUv = true;
    const look = p.spin ? p.material : this.styleOf(p);
    const m = this.mat(look, p.color);
    if (p.spin) {
      // spinning tumbler: rotate about the tube's own (straight) axis
      const P = p.path;
      const R = p.profile.w / 2 + p.profile.t / 2;
      const ax = new THREE.Vector3(P.cx[0] + P.bx[0] * R, P.cy[0] + P.by[0] * R, P.cz[0] + P.bz[0] * R);
      const dir = new THREE.Vector3(P.tx[0], P.ty[0], P.tz[0]).normalize();
      g.translate(-ax.x, -ax.y, -ax.z);
      const pivot = new THREE.Object3D();
      pivot.position.copy(ax);
      this.group.add(pivot);
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = false;
      if (p.material === 'glass') mesh.layers.set(GLASS_LAYER);
      pivot.add(mesh);
      // stripes so the spin reads
      const stripes = new THREE.Mesh(
        new THREE.CylinderGeometry(R + 0.03, R + 0.03, p.len * 0.96, 24, 1, true),
        new THREE.MeshStandardMaterial({ color: this.theme.accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide, alphaTest: 0.5, map: stripeTexture() }),
      );
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      stripes.quaternion.copy(q);
      stripes.position.copy(dir.clone().multiplyScalar(p.len / 2));
      pivot.add(stripes);
      this.animated.push({ update: (t) => pivot.setRotationFromAxisAngle(dir, p.spin * t) });
      return;
    }
    const mesh = this.add(new THREE.Mesh(g, m), look !== 'glass');
    if (look === 'glass') {
      mesh.renderOrder = 2;
      mesh.layers.set(GLASS_LAYER);
    }
    if (p.boost) this.boostStrip(p);
  }

  boostStrip(p) {
    // glowing chevrons on the floor
    const n = Math.floor(p.len * (p.boostRange[1] - p.boostRange[0]) / 1.4);
    const geo = new THREE.BufferGeometry();
    const pos = [];
    for (let i = 0; i < n; i++) {
      const s = p.len * p.boostRange[0] + i * 1.4 + 0.3;
      const f = p.frameAtS(s);
      const up = 0.02;
      const pt = (lat, fwd) => [f.px + f.nx * lat + f.tx * fwd + f.bx * up, f.py + f.ny * lat + f.ty * fwd + f.by * up, f.pz + f.nz * lat + f.tz * fwd + f.bz * up];
      const a = pt(-0.9, 0), b = pt(0, 0.6), c = pt(0.9, 0), d = pt(0, 0.25);
      pos.push(...a, ...b, ...d, ...b, ...c, ...d);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.MeshBasicMaterial({ color: 0x7dffef, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(geo, m);
    this.group.add(mesh);
    this.animated.push({ update: (t) => (m.color.setHSL(0.47 + 0.05 * Math.sin(t * 6), 1, 0.6 + 0.15 * Math.sin(t * 9))) });
  }

  // honey tracks: round things drawn as hexagons, flats on the circle the
  // physics rolls on, crisp faces
  _lathe(prof, steps) {
    if (!this.track.honey) return latheGeometry(prof, steps);
    const g = latheGeometry(prof, 6, 1 / Math.cos(Math.PI / 6)).toNonIndexed();
    g.computeVertexNormals();
    return g;
  }

  revolution(p) {
    const steps = p.kind === 'bowl' ? 64 : 80;
    const hx = this.track.honey;
    if (p.glassRim) {
      // bowl in colour, the tall rim in glass so you can watch inside
      const n = p.prof.prims.length - p.rimPrims;
      const bowl = { ...p.prof, prims: p.prof.prims.slice(0, n) };
      const rim = { ...p.prof, prims: p.prof.prims.slice(n) };
      const m1 = this.add(new THREE.Mesh(this._lathe(bowl, steps), this.mat(this.styleOf(p) === 'metal' ? 'metal' : 'plastic', p.color)));
      m1.position.set(p.cx, p.cy, p.cz);
      const m2 = this.add(new THREE.Mesh(this._lathe(rim, steps), this.mat('glass', 0)), false);
      m2.position.set(p.cx, p.cy, p.cz);
      m2.renderOrder = 2;
      // a coloured band round the top so the rim reads
      const top = p.prof.prims[p.prof.prims.length - 1];
      const ring = this.add(new THREE.Mesh(new THREE.TorusGeometry(hx ? p.R / Math.cos(Math.PI / 6) : p.R, 0.09, 8, hx ? 6 : 64), this.mat('plastic', p.color)));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(p.cx, p.cy + Math.max(top.ay, top.by), p.cz);
      if (p.slime) this.slimeTank(p);
      if (p.start) this.startIris(p);
      return;
    }
    const look = this.styleOf(p);
    const mesh = this.add(new THREE.Mesh(this._lathe(p.prof, steps), this.mat(look, p.color)), look !== 'glass');
    mesh.position.set(p.cx, p.cy, p.cz);
    if (look === 'glass') {
      mesh.renderOrder = 2;
      mesh.layers.set(GLASS_LAYER);
    }
  }

  // The slime tank (track/slime.js): the goo in the theme's slime colour,
  // its rippling top, the bubbles rising through it, and the glass sleeve
  // round the top.
  slimeTank(p) {
    const col = new THREE.Color(this.theme.slime ?? 0x7ddc3a);
    const R = p.R - 0.07;
    const y0 = p.cy - 0.05;
    const H = p.yTop - y0;
    const T = { uT: { value: 0 } };
    // the goo: see-through, a slow swirl of lighter and darker
    const goo = new THREE.MeshStandardMaterial({ color: col, emissive: col.clone().multiplyScalar(0.34), roughness: 0.6, envMapIntensity: 0.3, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    goo.onBeforeCompile = (sh) => {
      sh.uniforms.uT = T.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGoo;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGoo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGoo;\nuniform float uT;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float sw = sin(vGoo.x * 2.1 + sin(vGoo.y * 1.3 + uT * 0.7) * 1.8) * sin(vGoo.z * 1.9 + vGoo.y * 0.8 - uT * 0.5);
          float sw2 = sin(vGoo.y * 3.2 - uT * 0.9 + sin(vGoo.x * 1.7 + vGoo.z * 1.3) * 2.0);
          // darker deep goo, lighter streaks curling through it
          diffuseColor.rgb *= 0.7 + 0.3 * sw;
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.7 + 0.12, vec3(1.0)), smoothstep(0.55, 0.95, sw2) * 0.55);`,
        );
    };
    goo.customProgramCacheKey = () => 'slime-goo';
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 48, 1, true), goo);
    body.position.set(p.cx, y0 + H / 2, p.cz);
    body.renderOrder = 1;
    this.group.add(body);
    // the top: glossy, rippling where marbles splash in and bubbles pop
    const RIP = 10;
    const rip = Array.from({ length: RIP }, () => new THREE.Vector4(0, 0, -99, 0));
    const topM = new THREE.MeshStandardMaterial({ color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.08), emissive: col.clone().multiplyScalar(0.26), roughness: 0.14, envMapIntensity: 0.6, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide });
    topM.onBeforeCompile = (sh) => {
      sh.uniforms.uT = T.uT;
      sh.uniforms.uRip = { value: rip };
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uT;
          uniform vec4 uRip[${RIP}];
          float gooH(vec2 q) {
            float h = 0.025 * sin(q.x * 2.3 + uT * 1.4) * sin(q.y * 2.1 - uT * 1.1);
            for (int i = 0; i < ${RIP}; i++) {
              float age = uT - uRip[i].z;
              if (age < 0.0 || age > 2.5) continue;
              float r = length(q - uRip[i].xy);
              h += uRip[i].w * exp(-age * 1.6) * sin(9.0 * r - 11.0 * age) * exp(-r * 1.1) * smoothstep(0.5 + age * 1.3, age * 1.3, r);
            }
            return h;
          }`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 gq = (modelMatrix * vec4(position, 1.0)).xz;
          float gh = gooH(gq);
          float ghx = gooH(gq + vec2(0.04, 0.0)) - gh;
          float ghz = gooH(gq + vec2(0.0, 0.04)) - gh;
          vec3 objectNormal = normalize(vec3(-ghx / 0.04, 1.0, -ghz / 0.04));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += gh;');
    };
    topM.customProgramCacheKey = () => 'slime-top';
    const topG = new THREE.CircleGeometry(R, 56);
    topG.rotateX(-Math.PI / 2);
    const surf = new THREE.Mesh(topG, topM);
    surf.position.set(p.cx, p.yTop, p.cz);
    surf.renderOrder = 1;
    this.group.add(surf);
    // bubbles
    const MAXB = 18;
    // bubbles: clear in the middle, a bright rim and a glint
    const bubM = new THREE.MeshStandardMaterial({ color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.75), emissive: col.clone().multiplyScalar(0.2), roughness: 0.04, metalness: 0.0, transparent: true, depthWrite: false });
    bubM.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        outgoingLight += vec3(0.9) * pow(rim, 2.5);
        diffuseColor.a = mix(0.1, 0.95, pow(rim, 1.6));
        #include <opaque_fragment>`,
      );
    };
    bubM.customProgramCacheKey = () => 'slime-bubble';
    const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), bubM, MAXB);
    bubbles.frustumCulled = false;
    bubbles.renderOrder = 1;
    this.group.add(bubbles);
    // the glass sleeve round the top, open toward the chute
    if (p.sleeveH) {
      const th0 = Math.PI / 2 - p.openAng; // three's cylinder angle of the opening
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(p.R, p.R, p.sleeveH, 48, 1, true, th0 + p.openHalf, Math.PI * 2 - 2 * p.openHalf), this.mat('glass', 0));
      sl.position.set(p.cx, p.cy + p.top + p.sleeveH / 2, p.cz);
      sl.renderOrder = 2;
      this.add(sl, false);
      // a coloured band along its top edge
      const band = this.add(new THREE.Mesh(new THREE.CylinderGeometry(p.R + 0.02, p.R + 0.02, 0.14, 48, 1, true, th0 + p.openHalf, Math.PI * 2 - 2 * p.openHalf), this.mat('plastic', p.color)));
      band.position.set(p.cx, p.cy + p.top + p.sleeveH - 0.07, p.cz);
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    let seenPop = 0, seenSplash = 0, ri = 0;
    this.animated.push({
      update: (t) => {
        T.uT.value = t;
        const bs = p.bubbles;
        for (let i = 0; i < MAXB; i++) {
          const b = bs[i];
          if (b) {
            // a little wobble as they go
            const w = 1 + 0.08 * Math.sin(t * 9 + b.ph * 3);
            v.set(b.x, b.y, b.z);
            sc.set(b.r * w, (b.r / w) * 1.02, b.r * w);
          } else {
            v.set(p.cx, p.cy, p.cz);
            sc.set(0, 0, 0);
          }
          m4.compose(v, q, sc);
          bubbles.setMatrixAt(i, m4);
        }
        bubbles.instanceMatrix.needsUpdate = true;
        // new ripples: pops and splashes since last frame
        for (const e of p.pops) {
          if (e.t <= seenPop) continue;
          seenPop = e.t;
          rip[ri++ % RIP].set(e.x, e.z, e.t, 0.05 + e.r * 0.12);
        }
        for (const e of p.splashes) {
          if (e.t <= seenSplash) continue;
          seenSplash = e.t;
          rip[ri++ % RIP].set(e.x, e.z, e.t, Math.min(0.22, 0.06 + e.s * 0.015));
        }
      },
    });
  }

  plinko(p) {
    const grp = new THREE.Group();
    // local frame: x = L (lateral), y = Nn (normal), z = D (down-slope)
    // right-handed basis: x = -L (so lateral positions use x = -l), y = Nn, z = D
    const m4 = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.L).negate(), new THREE.Vector3(...p.Nn), new THREE.Vector3(...p.D));
    grp.quaternion.setFromRotationMatrix(m4);
    grp.position.set(...p.O);
    this.group.add(grp);
    const board = new THREE.Mesh(new THREE.BoxGeometry(p.W + 0.3, 0.2, p.len), this.mat('plastic', p.color));
    board.position.set(0, -0.1, p.len / 2);
    board.receiveShadow = true;
    board.castShadow = true;
    grp.add(board);
    const wallM = this.mat('plastic', p.color + 2);
    for (const sgn of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.cover + 0.1, p.len), wallM);
      w.position.set((sgn * (p.W + 0.16)) / 2, p.cover / 2, p.len / 2);
      w.castShadow = true;
      grp.add(w);
    }
    // collector walls and the back wall
    for (const [ad, al, bd, bl] of [...p.walls, ...p.topWalls]) {
      const dx = -(bl - al), dz = bd - ad;
      const L = Math.hypot(dx, dz);
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.cover * 0.8, L), wallM);
      w.position.set(-(al + bl) / 2, p.cover * 0.4, (ad + bd) / 2);
      w.rotation.y = Math.atan2(dx, dz);
      grp.add(w);
    }
    // pegs (instanced) with flash
    const pegGeo = new THREE.CylinderGeometry(p.pegR, p.pegR, p.cover, this.track.honey ? 6 : 12);
    const pegMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.6 });
    const pegs = new THREE.InstancedMesh(pegGeo, pegMat, p.pegs.length);
    const mm = new THREE.Matrix4();
    p.pegs.forEach(([d, l], i) => {
      mm.makeTranslation(-l, p.cover / 2, d);
      pegs.setMatrixAt(i, mm);
      pegs.setColorAt(i, new THREE.Color(0xffffff));
    });
    pegs.castShadow = true;
    grp.add(pegs);
    const col = new THREE.Color();
    this.animated.push({
      update: () => {
        for (let i = 0; i < p.pegs.length; i++) {
          const f = p.flash[i];
          col.setRGB(1, 1, 1).lerp(new THREE.Color(0xffe14d), f);
          pegs.setColorAt(i, col);
        }
        pegs.instanceColor.needsUpdate = true;
      },
    });
    // glass cover
    const cover = new THREE.Mesh(new THREE.BoxGeometry(p.W, 0.04, p.len - p.coverFrom), glassMat());
    cover.position.set(0, p.cover, (p.len + p.coverFrom) / 2);
    cover.renderOrder = 2;
    cover.layers.set(GLASS_LAYER);
    grp.add(cover);
  }

  // The start (track/startgate.js): the plate with a pocket carved for each
  // marble (a dish for a marble, a square seat for a brick cube) ringed in
  // polished metal, its hinge, its lip, the rams that swing it up, the glass
  // walls round it and legs under it. The plate turns with p.theta.
  startPlate(p) {
    const th = this.theme;
    const O = p.O, U = p.U, V = p.V;
    // fixed frame: x = U along the hinge, y = up, z = -V (the plate runs to -z)
    const base = new THREE.Group();
    base.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(U[0], 0, U[2]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-V[0], 0, -V[2])));
    base.position.set(O[0], O[1], O[2]);
    this.group.add(base);
    const pivot = new THREE.Group();
    base.add(pivot);
    const W = p.W, D = p.D, T = 0.24;
    const plateM = this.mat('plastic', p.color);
    const metalM = new THREE.MeshStandardMaterial({ color: 0xe8ebf0, roughness: 0.16, metalness: 1 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.45, metalness: 0.6 });
    // the top: a fine grid with the pockets pressed into it; then a skirt
    // down the sides and a bottom
    const res = 0.05;
    const nx = Math.ceil(W / res), nz = Math.ceil(D / res);
    const pos = [], idx = [];
    const depthAt = (x, zz) => {
      // x across, v = -zz back from the hinge
      const v = -zz;
      for (const q of p.pockets) {
        const du = x - q.u, dv = v - q.v;
        if (q.cube) {
          const hs = q.r * 0.92;
          const m = Math.max(Math.abs(du), Math.abs(dv));
          if (m < hs) {
            const edge = Math.min(1, (hs - m) / 0.06);
            return -q.dp * 1.25 * edge;
          }
        } else {
          const d2 = du * du + dv * dv;
          if (d2 < q.a * q.a) return q.Rc - q.dp - Math.sqrt(q.Rc * q.Rc - d2) <= 0 ? q.Rc - q.dp - Math.sqrt(q.Rc * q.Rc - d2) : 0;
        }
      }
      return 0;
    };
    for (let i = 0; i <= nz; i++) {
      const zz = -(D * i) / nz;
      for (let j = 0; j <= nx; j++) {
        const x = -W / 2 + (W * j) / nx;
        pos.push(x, depthAt(x, zz), zz);
      }
    }
    const row = nx + 1;
    for (let i = 0; i < nz; i++)
      for (let j = 0; j < nx; j++) {
        const a = i * row + j;
        idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    // skirt + bottom
    const ring = [];
    for (let j = 0; j <= nx; j++) ring.push(j);
    for (let i = 1; i <= nz; i++) ring.push(i * row + nx);
    for (let j = nx - 1; j >= 0; j--) ring.push(nz * row + j);
    for (let i = nz - 1; i >= 1; i--) ring.push(i * row);
    const b0 = pos.length / 3;
    for (const k of ring) pos.push(pos[k * 3], -T, pos[k * 3 + 2]);
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length], c = b0 + k, d = b0 + ((k + 1) % ring.length);
      idx.push(a, c, b, b, c, d);
    }
    const bc = pos.length / 3;
    pos.push(-W / 2, -T, 0, W / 2, -T, 0, W / 2, -T, -D, -W / 2, -T, -D);
    idx.push(bc, bc + 2, bc + 1, bc, bc + 3, bc + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const slab = new THREE.Mesh(g, plateM);
    slab.castShadow = true;
    slab.receiveShadow = true;
    pivot.add(slab);
    // a polished ring round every pocket; a square frame round a cube's seat
    p.pockets.forEach((q) => {
      let m;
      if (q.cube) {
        const s2 = q.r * 0.92 * 2 + 0.1;
        m = new THREE.Mesh(new THREE.TorusGeometry(s2 / Math.SQRT2, 0.035, 6, 4), metalM);
        m.rotation.set(Math.PI / 2, 0, Math.PI / 4);
      } else {
        m = new THREE.Mesh(new THREE.TorusGeometry(q.a + 0.02, 0.035, 8, 36), metalM);
        m.rotation.x = Math.PI / 2;
      }
      m.position.set(q.u, 0.01, -q.v);
      pivot.add(m);
    });
    // the lip along the back, and the hinge: knuckles that alternate, the
    // plate's turning with it, the frame's standing still
    const lip = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, W - 0.26, 6, 12), plateM);
    lip.rotation.z = Math.PI / 2;
    lip.position.set(0, 0.2, -D + 0.12);
    lip.castShadow = true;
    pivot.add(lip);
    const kn = Math.max(5, Math.round(W / 0.9));
    for (let k = 0; k < kn; k++) {
      const len = W / kn - 0.03;
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, len, 16), k % 2 ? metalM : darkM);
      knuckle.rotation.z = Math.PI / 2;
      knuckle.position.set(-W / 2 + (k + 0.5) * (W / kn), -T / 2, 0.02);
      (k % 2 ? pivot : base).add(knuckle);
    }
    // the frame under the plate, its legs, and two rams that push it up
    const frameM = new THREE.MeshStandardMaterial({ color: th.support, roughness: 0.5, metalness: 0.3 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.16, D + 0.6), frameM);
    frame.position.set(0, -1.15, -D / 2 - 0.15);
    frame.castShadow = true;
    base.add(frame);
    const legH = O[1] - 1.2;
    for (const [lx, lz] of [[-W / 2, -D], [W / 2, -D], [-W / 2, -0.3], [W / 2, -0.3]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, legH, 10), frameM);
      leg.position.set(lx, -1.2 - legH / 2, lz);
      base.add(leg);
    }
    const rams = [];
    for (const rx of [-W * 0.28, W * 0.28]) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 16), darkM);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 12), metalM);
      base.add(body, rod);
      rams.push({ rx, body, rod });
    }
    // glass walls: both sides and the back, in metal frames
    const gl = glassMat();
    const wallH = p.wallH;
    for (const sgn of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.05, wallH, D + 0.5), gl);
      wall.position.set(sgn * (W / 2 + 0.03), wallH / 2 - T, -D / 2 - 0.1);
      wall.renderOrder = 2;
      wall.layers.set(GLASS_LAYER);
      base.add(wall);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, D + 0.5), metalM);
      top.position.set(sgn * (W / 2 + 0.03), wallH - T, -D / 2 - 0.1);
      base.add(top);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, wallH, 0.05), gl);
    back.position.set(0, wallH / 2 - T, -D - 0.27);
    back.renderOrder = 2;
    back.layers.set(GLASS_LAYER);
    base.add(back);
    const backTop = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.12, 0.12), metalM);
    backTop.position.set(0, wallH - T, -D - 0.27);
    base.add(backTop);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    this.animated.push({
      update: () => {
        const t = p.theta;
        pivot.rotation.x = t;
        // rams: from the frame to a point under the plate, 70% of the way back
        const zAt = -D * 0.7;
        for (const r of rams) {
          A.set(r.rx, -1.05, zAt + 0.4);
          B.set(r.rx, -T + Math.sin(t) * -zAt * 1 - 0.02, zAt * Math.cos(t));
          dir.subVectors(B, A);
          const len = dir.length();
          dir.normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
          const bodyLen = Math.min(len, 0.9);
          r.body.quaternion.copy(q);
          r.body.scale.set(1, bodyLen, 1);
          r.body.position.copy(A).addScaledVector(dir, bodyLen / 2);
          r.rod.quaternion.copy(q);
          r.rod.scale.set(1, Math.max(0.01, len - bodyLen * 0.8), 1);
          r.rod.position.copy(A).addScaledVector(dir, bodyLen * 0.8 + (len - bodyLen * 0.8) / 2);
        }
      },
    });
  }

  // The start funnel's iris: eight shutter blades over the hole, turning
  // slowly while they wait, then swinging open.
  startIris(p) {
    const grp = new THREE.Group();
    grp.position.set(p.cx, p.cy + 0.015, p.cz);
    this.group.add(grp);
    const bladeM = new THREE.MeshStandardMaterial({ color: 0xd9dde4, roughness: 0.22, metalness: 1, side: THREE.DoubleSide });
    const ringM = this.mat('accent', 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(p.hole + 0.04, 0.06, 8, 48), ringM);
    ring.rotation.x = Math.PI / 2;
    grp.add(ring);
    const blades = [];
    const n = 8;
    for (let k = 0; k < n; k++) {
      // a curved blade: a sector a little wider than its share, so they overlap
      const sh = new THREE.Shape();
      const R = p.hole;
      sh.moveTo(0, 0);
      sh.absarc(0, 0, R, 0, ((Math.PI * 2) / n) * 1.35, false);
      sh.lineTo(0, 0);
      const geo = new THREE.ShapeGeometry(sh, 12);
      geo.rotateX(-Math.PI / 2);
      const pivot = new THREE.Group();
      const a0 = (k / n) * Math.PI * 2;
      pivot.rotation.y = -a0;
      const blade = new THREE.Mesh(geo, bladeM);
      blade.position.y = k * 0.002;
      pivot.add(blade);
      grp.add(pivot);
      blades.push({ pivot, blade, a0 });
    }
    let spin = 0;
    this.animated.push({
      update: (t) => {
        const o = p.irisR() / p.hole; // 0 shut .. 1 open
        // (turning exactly as the physics turns it: v = w x r about +y)
        if (p.iris <= 0) spin = -t * p.spin;
        grp.rotation.y = spin;
        for (const b of blades) {
          // each blade swings out round the rim and tucks under it
          b.blade.position.x = o * p.hole * 0.95;
          b.blade.rotation.y = -o * 1.1;
          b.blade.visible = o < 0.995;
        }
      },
    });
  }

  // The playfield (track/board.js): the floor with its waves and ramps and
  // holes, walls, the V at the bottom, the glass cover, the pins, posts
  // and wedges, rings round the tunnel holes and trapdoors on the way out.
  board(p) {
    const grp = new THREE.Group();
    const m4 = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.L).negate(), new THREE.Vector3(...p.Nn), new THREE.Vector3(...p.D));
    grp.quaternion.setFromRotationMatrix(m4);
    grp.position.set(...p.O);
    this.group.add(grp);
    const th = this.theme;
    const base = new THREE.Color(th.colors[p.color % th.colors.length]);
    const rampC = new THREE.Color(th.accent);
    // the floor: a grid in (d, l), local x = -l, y = height, z = d
    const nd = Math.ceil(p.len / 0.16), nl = Math.ceil(p.W / 0.16);
    const pos = [], col = [], idx = [];
    const H = [0, 0, 0];
    for (let i = 0; i <= nd; i++) {
      const d = (p.len * i) / nd;
      for (let j = 0; j <= nl; j++) {
        const l = -p.W / 2 + (p.W * j) / nl;
        p.heightAt(d, l, H);
        pos.push(-l, H[0], d);
        // ramps stand out in the theme's accent colour
        let k = 0;
        for (const r of p.ramps) if (d > r.d0 && d < r.d0 + r.len && Math.abs(l - r.l) < r.w / 2 + 0.3) k = Math.max(k, Math.min(1, H[0] / (r.h * 0.6)));
        const c = base.clone().lerp(rampC, k * 0.85);
        col.push(c.r, c.g, c.b);
      }
    }
    const row = nl + 1;
    for (let i = 0; i < nd; i++) {
      for (let j = 0; j < nl; j++) {
        const dm = (p.len * (i + 0.5)) / nd, lm = -p.W / 2 + (p.W * (j + 0.5)) / nl;
        if (p.holeAt(dm, lm)) continue; // cut the holes out
        const a = i * row + j, b2 = a + 1, c = a + row, e = c + 1;
        idx.push(a, c, b2, b2, c, e);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    fg.setIndex(idx);
    fg.computeVertexNormals();
    const floorM = withCutaway(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: th.finish?.rough ?? 0.32, clearcoat: th.finish?.clearcoat ?? 0.7, clearcoatRoughness: 0.18, side: THREE.DoubleSide }));
    const floor = new THREE.Mesh(fg, floorM);
    floor.receiveShadow = true;
    floor.castShadow = true;
    grp.add(floor);
    // walls, the V, the cover
    const wallM = this.mat('plastic', p.color + 2);
    for (const sgn of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.cover + 0.4, p.len), wallM);
      w.position.set((sgn * (p.W + 0.16)) / 2, p.cover / 2 - 0.2, p.len / 2);
      w.castShadow = true;
      w.receiveShadow = true;
      grp.add(w);
    }
    for (const [ad, al, bd, bl] of [...p.walls, ...p.topWalls]) {
      const dx = -(bl - al), dz = bd - ad;
      const L = Math.hypot(dx, dz);
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.cover * 0.8, L), wallM);
      w.position.set(-(al + bl) / 2, p.cover * 0.4, (ad + bd) / 2);
      w.rotation.y = Math.atan2(dx, dz);
      grp.add(w);
    }
    // the lid: barely-there glass (the board is what you came to see)
    const cover = new THREE.Mesh(new THREE.BoxGeometry(p.W, 0.03, p.len - p.coverFrom), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false }));
    cover.position.set(0, p.cover, (p.len + p.coverFrom) / 2);
    cover.renderOrder = 2;
    grp.add(cover);
    for (const sgn of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, p.len - p.coverFrom), wallM);
      rail.position.set((sgn * (p.W + 0.1)) / 2, p.cover + 0.02, (p.len + p.coverFrom) / 2);
      grp.add(rail);
    }
    // rings round the holes; a dark throat down each way in; trapdoors on the ways out
    const ringM = this.mat('accent', 0);
    const throatM = new THREE.MeshStandardMaterial({ color: new THREE.Color(th.support).multiplyScalar(0.35), roughness: 0.8, side: THREE.BackSide });
    const doors = [];
    for (const h of p.holes) {
      p.heightAt(h.d, h.l, H);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(h.R, 0.07, 8, 40), ringM);
      ring.rotation.x = Math.PI / 2;
      ring.scale.set(1, (h.Rd || h.R) / h.R, 1);
      ring.position.set(-h.l, H[0] + 0.02, h.d);
      grp.add(ring);
      if (!h.exit) {
        const throat = new THREE.Mesh(new THREE.CylinderGeometry(h.R, h.R, 0.7, 32, 1, true), throatM);
        throat.scale.set(1, 1, (h.Rd || h.R) / h.R);
        throat.position.set(-h.l, H[0] - 0.35, h.d);
        grp.add(throat);
      }
      if (h.exit) {
        // hinged on its uphill edge, it flips up as a marble pops out
        const hinge = new THREE.Group();
        hinge.position.set(-h.l, H[0] + 0.01, h.d - (h.Rd || h.R));
        const door = new THREE.Mesh(new THREE.CircleGeometry(h.R * 0.98, 32), this.mat('plastic', p.color + 4));
        door.rotation.x = -Math.PI / 2;
        door.scale.set(1, ((h.Rd || h.R) / h.R) * 0.98, 1);
        door.position.set(0, 0, h.Rd || h.R);
        hinge.add(door);
        grp.add(hinge);
        doors.push({ h, hinge, open: 0 });
      }
    }
    // pins, posts, wedges
    const pinM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.6 });
    const postM = this.mat('accent', 0);
    const meshes = [];
    for (const it of p.items) {
      p.heightAt(it.d, it.l, H);
      let m;
      if (it.kind === 'pin') {
        m = new THREE.Mesh(new THREE.CylinderGeometry(it.r, it.r, p.cover, 10), pinM.clone());
        m.position.set(-it.l, p.cover / 2 + H[0] * 0.5, it.d);
      } else if (it.kind === 'post') {
        // a fat round post with a shiny cap
        m = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(it.r, it.r * 1.06, p.cover, 24), postM);
        body.position.y = p.cover / 2;
        body.castShadow = true;
        const cap = new THREE.Mesh(new THREE.TorusGeometry(it.r * 0.9, it.r * 0.18, 8, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.3, emissive: new THREE.Color(0x000000) }));
        cap.rotation.x = Math.PI / 2;
        cap.position.y = 0.32;
        m.add(body, cap);
        m.userData.cap = cap;
        m.position.set(-it.l, H[0], it.d);
      } else {
        // a wedge: the triangle stood up to the cover
        // shape y = -d so that standing it up (x -90) puts d along +z
        const sh = new THREE.Shape(it.pts.map(([d, l]) => new THREE.Vector2(-(l - it.l), -(d - it.d))));
        const g = new THREE.ExtrudeGeometry(sh, { depth: p.cover, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
        g.rotateX(-Math.PI / 2);
        m = new THREE.Mesh(g, this.mat('plastic', p.color + 5));
        m.position.set(-it.l, H[0], it.d);
      }
      m.castShadow = true;
      grp.add(m);
      meshes.push(m);
    }
    const glowC = new THREE.Color(0xffe14d);
    let seen = 0;
    this.animated.push({
      update: (t) => {
        for (let i = 0; i < meshes.length; i++) {
          const f = p.flash[i];
          const it = p.items[i];
          if (it.kind === 'pin') meshes[i].material.color.setRGB(1, 1, 1).lerp(glowC, f);
          else if (it.kind === 'post') meshes[i].userData.cap.material.emissive.copy(glowC).multiplyScalar(f * 0.9);
        }
        // trapdoors: flip open as a marble comes out, then fall shut
        for (const e of p.events) {
          if (e.t <= seen || e.type !== 'out') continue;
          seen = e.t;
          for (const dr of doors) if (Math.hypot(dr.h.d - e.d, dr.h.l - e.l) < 0.05) dr.open = 1;
        }
        for (const dr of doors) {
          dr.open = Math.max(0, dr.open - 0.03);
          dr.hinge.rotation.x = -Math.min(1, dr.open * 1.8) * 1.25;
        }
      },
    });
  }

  gate(p) {
    if (p.kind === 'backboard') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.width, p.height, 0.06), glassMat());
      m.renderOrder = 2;
      m.layers.set(GLASS_LAYER);
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.U), new THREE.Vector3(...p.V), new THREE.Vector3(...p.W).negate());
      m.quaternion.setFromRotationMatrix(basis);
      m.position.set(...p.C);
      this.group.add(m);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(p.width + 0.1, 0.12, 0.12), this.mat('plastic', 1));
      frame.quaternion.copy(m.quaternion);
      frame.position.set(p.C[0] + p.V[0] * p.height / 2, p.C[1] + p.V[1] * p.height / 2, p.C[2] + p.V[2] * p.height / 2);
      this.group.add(frame);
      return;
    }
    const color = p.kind === 'backstop' ? 0x444c5c : 0xffd23f;
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.width, p.height, 0.12), new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3 }));
    m.castShadow = true;
    this.group.add(m);
    // (U, V, -W) is right-handed; (U, V, W) would be a mirror and turn the slab
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.U), new THREE.Vector3(...p.V), new THREE.Vector3(...p.W).negate());
    m.quaternion.setFromRotationMatrix(basis);
    const upd = () => m.position.set(...p.C);
    upd();
    this.animated.push({ update: upd });
    if (p.kind === 'gate' || p.kind === 'hold') {
      // stripes
      m.material = new THREE.MeshStandardMaterial({ map: gateTexture(), roughness: 0.4 });
    }
  }

  // A regroup pen's gantry: a RED LIGHT banner and a lamp over each door
  // that goes red while the leaders wait, amber, then green as its door
  // drops.
  holdGantry(H, archM) {
    const doors = H.gates;
    const n = doors.length;
    const c = [0, 0, 0];
    for (const d of doors) for (let k = 0; k < 3; k++) c[k] += [d.f.px, d.f.py, d.f.pz][k] / n;
    const f = doors[0].f;
    const width = doors.reduce((a, d) => a + d.width, 0) + 0.1 * n;
    const N = new THREE.Vector3(f.nx, f.ny, f.nz), Bv = new THREE.Vector3(f.bx, f.by, f.bz), T = new THREE.Vector3(f.tx, f.ty, f.tz);
    const at = (lat, up, fwd = 0) => new THREE.Vector3(c[0], c[1], c[2]).addScaledVector(N, lat).addScaledVector(Bv, up).addScaledVector(T, fwd);
    const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, Bv, T.clone().negate()));
    // posts and a crossbar
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.9, 10), archM);
      post.position.copy(at(sgn * (width / 2 + 0.3), 1.95));
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv);
      post.castShadow = true;
      this.group.add(post);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.7, 0.08), [archM, archM, archM, archM, new THREE.MeshBasicMaterial({ map: bannerTexture('RED LIGHT', '#e11d48') }), new THREE.MeshBasicMaterial({ map: bannerTexture('RED LIGHT', '#e11d48') })]);
    banner.quaternion.copy(rot);
    banner.position.copy(at(0, 3.75));
    banner.castShadow = true;
    this.group.add(banner);
    // one lamp per door, hanging under the banner, facing the marbles
    // not tone-mapped: lamps are pure red / amber / green, not pastel
    const COL = { off: new THREE.Color(0x15181f), red: new THREE.Color(1, 0.02, 0.02), amber: new THREE.Color(1, 0.55, 0.0), green: new THREE.Color(0.05, 1, 0.12) };
    const housingGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 20);
    const lampGeo = new THREE.SphereGeometry(0.22, 18, 12);
    for (const d of doors) {
      const lat = (d.f.px - c[0]) * f.nx + (d.f.py - c[1]) * f.ny + (d.f.pz - c[2]) * f.nz;
      const pos = at(lat, 2.95, -0.05);
      const housing = new THREE.Mesh(housingGeo, archM);
      housing.position.copy(pos);
      housing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), T);
      this.group.add(housing);
      const mat = new THREE.MeshBasicMaterial({ color: COL.off.clone(), toneMapped: false });
      const lamp = new THREE.Mesh(lampGeo, mat);
      lamp.position.copy(pos).addScaledVector(T, -0.08);
      lamp.scale.set(1, 1, 0.55);
      lamp.quaternion.copy(rot);
      this.group.add(lamp);
      let shown = '';
      this.animated.push({
        update: (t) => {
          let want = d.light || 'off';
          // amber blinks
          if (want === 'amber' && Math.floor(t * 4) % 2) want = 'off';
          if (want !== shown) {
            shown = want;
            mat.color.copy(COL[want]);
          }
        },
      });
    }
  }

  // a wrecking ball on a gantry: posts, a crossbar with a hinge, a chain and
  // a heavy iron ball with a red band
  pendulum(p) {
    const f = p.f;
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.45, metalness: 0.5 });
    const hub = new THREE.Vector3(...p.hub);
    const Bv = new THREE.Vector3(f.bx, f.by, f.bz), Nv = new THREE.Vector3(f.nx, f.ny, f.nz);
    const top = p.L + p.R + p.clear;
    for (const sgn of [-1, 1]) {
      const lat = sgn * (p.width / 2 + 0.3);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, top + 0.25, 8), dark);
      post.position.set(f.px + f.nx * lat, f.py + f.ny * lat, f.pz + f.nz * lat).addScaledVector(Bv, (top + 0.25) / 2);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv);
      post.castShadow = true;
      this.group.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, p.width + 0.85, 10), dark);
    bar.position.copy(hub).addScaledVector(Bv, 0.12);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Nv);
    this.group.add(bar);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshStandardMaterial({ color: 0xb9c0cc, roughness: 0.3, metalness: 0.9 }));
    chain.castShadow = true;
    this.group.add(chain);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(p.R, 32, 20), new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.28, metalness: 0.75 }));
    ball.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(p.R * 1.0, p.R * 0.12, 8, 32), new THREE.MeshStandardMaterial({ color: 0xff3d4f, roughness: 0.35 }));
    band.rotation.x = Math.PI / 2;
    ball.add(band);
    this.group.add(ball);
    const C = new THREE.Vector3(), D = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    this.animated.push({
      update: () => {
        C.set(p.ball[0], p.ball[1], p.ball[2]);
        ball.position.copy(C);
        D.copy(hub).sub(C);
        const len = D.length() - p.R;
        D.normalize();
        // the band goes round the ball across the swing, the chain to the hinge
        ball.quaternion.setFromUnitVectors(up, D);
        chain.scale.set(1, Math.max(0.01, len), 1);
        chain.position.copy(C).addScaledVector(D, p.R + len / 2);
        chain.quaternion.setFromUnitVectors(up, D);
      },
    });
  }

  posts(p) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 20);
    p.posts.forEach((q, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xff3d7f, emissive: 0xff3d7f, emissiveIntensity: 0.15, roughness: 0.25, metalness: 0.2 });
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(q.r, q.h, q.r);
      m.position.set(q.x + q.ax * q.h * 0.5, q.y + q.ay * q.h * 0.5, q.z + q.az * q.h * 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(q.ax, q.ay, q.az));
      m.castShadow = true;
      this.group.add(m);
      // cap ring
      const cap = new THREE.Mesh(new THREE.TorusGeometry(q.r * 1.05, 0.07, 8, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe14d, emissiveIntensity: 0.2 }));
      cap.position.set(q.x + q.ax * q.h, q.y + q.ay * q.h, q.z + q.az * q.h);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(q.ax, q.ay, q.az));
      this.group.add(cap);
      this.animated.push({
        update: () => {
          const f = p.flash[i];
          mat.emissiveIntensity = 0.15 + f * 2.5;
          cap.material.emissiveIntensity = 0.2 + f * 3;
          const s = 1 + f * 0.25;
          m.scale.set(q.r * s, q.h, q.r * s);
        },
      });
    });
  }

  paddles(p) {
    const pivot = new THREE.Object3D();
    pivot.position.set(...p.hub);
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...p.T), new THREE.Vector3(...p.B), new THREE.Vector3(...p.N));
    pivot.quaternion.setFromRotationMatrix(basis);
    this.group.add(pivot);
    const wheel = new THREE.Object3D();
    pivot.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, p.width + 0.6, 16), metalMat());
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    const pm = this.mat('plastic', p.index + 5);
    for (let k = 0; k < p.n; k++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, p.R, p.width - 0.1), pm);
      const a = (k * Math.PI * 2) / p.n;
      // local: x = T, y = B; paddle points along -B rotated toward +T by angle
      blade.position.set(Math.sin(a) * p.R * 0.5, -Math.cos(a) * p.R * 0.5, 0);
      blade.rotation.z = a;
      blade.castShadow = true;
      wheel.add(blade);
    }
    // in pivot space, the paddle angle th rotates -B toward +T: about +z (N)
    this.animated.push({ update: () => (wheel.rotation.z = p.angle) });
    // posts holding the axle
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, p.R + p.gap + 0.4, 8), metalMat());
      post.position.set(0, -(p.R + p.gap) / 2 + 0.2, (sgn * (p.width + 0.5)) / 2);
      pivot.add(post);
    }
  }

  // support poles down to the ground (or onto a piece below)
  supports() {
    const poles = [];
    const ball = { px: 0, py: 0, pz: 0, r: 0.25, id: -9 };
    const hit = { n: 0 };
    const fakeWorld = { contact: () => hit.n++ };
    const blocked = (x, y, z, self) => {
      ball.px = x; ball.py = y; ball.pz = z;
      for (const q of this.world.piecesNear(x, y, z)) {
        if (q === self || q.type === 'gap') continue;
        hit.n = 0;
        q.collide(ball, fakeWorld);
        if (hit.n) return q;
      }
      return null;
    };
    for (const p of this.track.route) {
      if (p.type !== 'channel' || p.spin) continue;
      const P = p.path;
      const every = 8.5;
      for (let s = 2; s < p.len - 1; s += every) {
        const f = p.frameAtS(s);
        if (f.by < 0.55) continue; // steep/inverted bits (loops) hang from their neighbours
        const x = f.px - f.bx * 0.15, z = f.pz - f.bz * 0.15;
        let y0 = f.py - f.by * 0.15;
        let y1 = 0;
        let onChannel = false;
        for (let y = y0 - 1.2; y > 0.3; y -= 0.5) {
          const q = blocked(x, y, z, p);
          if (q) {
            y1 = y + 0.2;
            // (or on something that moves - a dish, a plank, a drum)
            onChannel = q.type === 'channel' || MOVING.has(q.type);
            break;
          }
        }
        // a pole standing in another channel would stand where marbles roll
        // (they'd pass through it): leave that stretch to its other poles
        if (onChannel) continue;
        if (y0 - y1 > 0.6) poles.push([x, y0, z, y1]);
      }
      void P;
    }
    for (const sp of this.track.supports) poles.push([sp.x, sp.y1, sp.z, 0, sp.r]);
    if (this.track.bowl) {
      const b = this.track.bowl;
      poles.push([b.cx, b.cy - 0.2, b.cz, 0, 0.6]);
    }
    for (const p of this.track.route) {
      if (p.type === 'revolution' && p.kind !== 'bowl') {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + 0.4;
          const x = p.cx + Math.cos(a) * p.R * 0.85, z = p.cz + Math.sin(a) * p.R * 0.85;
          poles.push([x, p.cy + p.depth * 0.6, z, 0, 0.14]);
        }
      }
    }
    const geo = new THREE.CylinderGeometry(1, 1, 1, 10);
    const mat = this.mat('support', 0);
    const inst = new THREE.InstancedMesh(geo, mat, poles.length);
    const m = new THREE.Matrix4();
    poles.forEach(([x, y0, z, y1, r = 0.13], i) => {
      const h = Math.max(0.01, y0 - y1);
      m.makeScale(r, h, r).setPosition(x, (y0 + y1) / 2, z);
      inst.setMatrixAt(i, m);
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.group.add(inst);
    // feet
    const feet = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.2, 0.12, 16), mat, poles.length);
    poles.forEach(([x, , z, y1, r = 0.13], i) => {
      m.makeScale(r * 3, 1, r * 3).setPosition(x, y1 + 0.06, z);
      feet.setMatrixAt(i, m);
    });
    feet.receiveShadow = true;
    this.group.add(feet);
  }

  finish() {
    const tr = this.track;
    const f = tr.finishFrame;
    if (!f) return;
    // checkered strip across the floor
    const w = 2.6;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), new THREE.MeshBasicMaterial({ map: checkerTexture(4) }));
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(f.nx, f.ny, f.nz), new THREE.Vector3(f.tx, f.ty, f.tz), new THREE.Vector3(f.bx, f.by, f.bz));
    strip.quaternion.setFromRotationMatrix(basis);
    strip.position.set(f.px + f.bx * 0.012, f.py + f.by * 0.012, f.pz + f.bz * 0.012);
    this.group.add(strip);
    // arch
    const archM = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.4, metalness: 0.5 });
    const H = 3.4;
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, H, 10), archM);
      post.position.set(f.px + f.nx * sgn * 1.9 + f.bx * (H / 2 - 0.6), f.py + f.ny * sgn * 1.9 + f.by * (H / 2 - 0.6), f.pz + f.nz * sgn * 1.9 + f.bz * (H / 2 - 0.6));
      post.castShadow = true;
      this.group.add(post);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.75, 0.08), [archM, archM, archM, archM, new THREE.MeshBasicMaterial({ map: bannerTexture('FINISH') }), new THREE.MeshBasicMaterial({ map: bannerTexture('FINISH') })]);
    banner.quaternion.copy(bannerQuat(f));
    banner.position.set(f.px + f.bx * (H - 0.75), f.py + f.by * (H - 0.75), f.pz + f.bz * (H - 0.75));
    banner.castShadow = true;
    this.group.add(banner);
    for (const H of tr.holds || []) this.holdGantry(H, archM);
    // start banner over the gate
    if (tr.gate) {
      const g = tr.gate;
      const gf = g.f;
      const sb = new THREE.Mesh(new THREE.BoxGeometry(g.width + 0.6, 0.75, 0.08), [archM, archM, archM, archM, new THREE.MeshBasicMaterial({ map: bannerTexture('START', '#16c172') }), new THREE.MeshBasicMaterial({ map: bannerTexture('START', '#16c172') })]);
      sb.quaternion.copy(bannerQuat(gf));
      sb.position.set(gf.px + gf.bx * 2.8, gf.py + gf.by * 2.8, gf.pz + gf.bz * 2.8);
      this.group.add(sb);
      for (const sgn of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.0, 10), archM);
        const lat = sgn * (g.width / 2 + 0.3);
        post.position.set(gf.px + gf.nx * lat + gf.bx * 1.4, gf.py + gf.ny * lat + gf.by * 1.4, gf.pz + gf.nz * lat + gf.bz * 1.4);
        this.group.add(post);
      }
    }
  }

  update(t) {
    for (const a of this.animated) a.update(t);
  }
}

let _stripe = null;
function stripeTexture() {
  if (_stripe) return _stripe;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    x.moveTo(i * 16, 0);
    x.lineTo(i * 16 + 8, 0);
    x.lineTo(i * 16 + 8 + 32, 64);
    x.lineTo(i * 16 + 32, 64);
    x.fill();
  }
  _stripe = new THREE.CanvasTexture(c);
  _stripe.wrapS = _stripe.wrapT = THREE.RepeatWrapping;
  _stripe.repeat.set(3, 4);
  return _stripe;
}

let _gate = null;
function gateTexture() {
  if (_gate) return _gate;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    x.fillStyle = i % 2 ? '#111' : '#ffd23f';
    x.beginPath();
    x.moveTo(i * 24 - 32, 64);
    x.lineTo(i * 24 - 8, 64);
    x.lineTo(i * 24 + 24, 0);
    x.lineTo(i * 24, 0);
    x.fill();
  }
  _gate = new THREE.CanvasTexture(c);
  _gate.colorSpace = THREE.SRGBColorSpace;
  return _gate;
}
