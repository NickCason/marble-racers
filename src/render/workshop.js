// The marblecrafter's desk: the studio every menu sits in. A walnut
// workbench of real flat-sawn planks under a warm desk lamp, a leather mat to
// show marbles on, turned walnut stands with brass cups, a jar of marbles, a
// bundle of glass canes, a brass gauge. Behind it all the workshop itself -
// shelves of glowing jars, a cabinet of little drawers, a steel-framed window,
// warm bulbs - melted out of focus like a photograph.
//
// The wood, leather and steel are baked in Blender
// (tools/blender/bake_textures.py), and so is the room behind the desk
// (tools/blender/render_workshop.py: a Cycles render with a shallow depth of
// field, hung where the wall stands - workshopPlate.json says where).
//
// The lamp is the scene's sun (so marbles, their shadows and caustics all
// follow it); on the desk and props its light falls off outside a pool
// (lampCookie), and the desk's wood softens out of focus with distance from
// what the camera looks at, to match the photograph behind.

import * as THREE from 'three';
import { withCaustics } from './caustics.js';
import { trackGlassMaterial } from './glassPass.js';
import { PALETTE } from './trackView.js';
import { tex, texAt } from './textures.js';
import PLATE from './workshopPlate.json';

// ---- the lamp's pool, and focus ----------------------------------------------
export const SHOP = {
  uLampC: { value: new THREE.Vector3(0, 0, 0.5) },
  uLampR: { value: 19 },
  uLampFloor: { value: 0.14 },
  uFocus: { value: 15 },
  uDof: { value: 3.2 },
  uPlank: { value: new THREE.Vector4(8.6, 34.4, PLATE.z, 13.7) }, // width, length, first board's edge (the wall), stagger
};

const COOKIE = /* glsl */ `
uniform vec3 uLampC;
uniform float uLampR;
uniform float uLampFloor;
varying vec3 vShopW;
// the desk lamp's light: full in its pool, falling away outside it
float lampCookie(vec3 w) {
  float d = length(w.xz - uLampC.xz);
  return mix(uLampFloor, 1.0, 1.0 - smoothstep(uLampR * 0.4, uLampR, d));
}`;

// standard / physical materials in the workshop: the lamp (directional light
// 0, the sun) only lights its pool
export function withShopLight(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, SHOP);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShopW;').replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      {
        vec4 sw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          sw = instanceMatrix * sw;
        #endif
        vShopW = (modelMatrix * sw).xyz;
      }`,
    );
    const lights = THREE.ShaderChunk.lights_fragment_begin.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= lampCookie( vShopW );',
    );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COOKIE).replace('#include <lights_fragment_begin>', lights);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => key + '+shop';
  return mat;
}

const shopMat = (m) => withShopLight(withCaustics(m));

// ---- the workbench: planks laid lengthwise, joints staggered row to row ------
const DESK = /* glsl */ `
uniform vec4 uPlank;
uniform float uFocus;
uniform float uDof;
varying vec3 vDeskW;
vec2 deskUv;
vec2 deskDx;
vec2 deskDy;
vec3 deskTint;
float deskGroove;
float deskHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void deskSetup() {
  float PW = uPlank.x, PL = uPlank.y;
  float zz = (vDeskW.z - uPlank.z) / PW;
  float row = floor(zz);
  float xx = (vDeskW.x + row * uPlank.w) / PL;
  float col = floor(xx);
  vec2 cont = vec2(xx, zz);
  // each board its own: turned end for end, flipped, a shade of its own
  float h1 = deskHash(vec2(row, col) + 7.3);
  float h2 = deskHash(vec2(col, row) * 1.7 + 2.1);
  vec2 fl = vec2(h1 > 0.5 ? -1.0 : 1.0, h2 > 0.5 ? -1.0 : 1.0);
  vec2 f = fract(cont);
  float edge = min(min(f.x, 1.0 - f.x) * PL, min(f.y, 1.0 - f.y) * PW);
  deskUv = vec2(fl.x > 0.0 ? f.x : 1.0 - f.x, fl.y > 0.0 ? f.y : 1.0 - f.y);
  // out of focus: a coarser mip, the further from the focus the softer
  float dist = length(vDeskW - cameraPosition);
  float bias = clamp(uDof * abs(dist - uFocus) / max(dist, 0.001), 0.0, 6.0);
  float g = exp2(bias);
  deskDx = dFdx(cont) * fl * g;
  deskDy = dFdy(cont) * fl * g;
  float b = 0.9 + 0.2 * deskHash(vec2(row * 3.1, col * 1.3));
  deskTint = vec3(b, b * (0.96 + 0.06 * h2), b * (0.92 + 0.09 * h1));
  // the seam between boards, softening out of focus too
  float w = 0.03 + 0.06 * bias;
  deskGroove = 1.0 - 0.72 * (1.0 - smoothstep(0.0, w, edge));
}`;

function deskMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    map: tex('plank_albedo.jpg', true),
    normalMap: tex('plank_normal.jpg'),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: tex('plank_rough.jpg'),
    roughness: 1.6, // x the map: an oiled satin, not a wet shine
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.45,
  });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SHOP);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDeskW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDeskW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DESK)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ndeskSetup();')
      .replace(
        '#include <map_fragment>',
        `vec4 sampledDiffuseColor = textureGrad( map, deskUv, deskDx, deskDy );
        diffuseColor *= sampledDiffuseColor;
        diffuseColor.rgb *= deskTint * deskGroove;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness * textureGrad( roughnessMap, deskUv, deskDx, deskDy ).g;
        roughnessFactor = mix( 0.9, roughnessFactor, deskGroove );`,
      )
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replaceAll('vNormalMapUv', 'deskUv'))
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv )', 'textureGrad( normalMap, deskUv, deskDx, deskDy )'));
  };
  m.customProgramCacheKey = () => 'desk';
  return shopMat(m);
}

// ---- the photograph of the room behind ---------------------------------------
function plateMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex('workshop_plate.jpg', true) }, uGain: { value: 1.0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uGain;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb * uGain;
        // the photo is clipped at white: give its lights back some punch so
        // the window and bulbs glow (bloom) instead of sitting flat
        float l = max(c.r, max(c.g, c.b));
        c *= 1.0 + 0.7 * pow(smoothstep(0.6, 1.0, l), 2.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    fog: false,
  });
}

// ---- turned things -------------------------------------------------------------
// a lathe with wood grain running along the profile (spindle turning) and
// wrapping once round
function turned(points, segs = 48, grainLen = 2.6) {
  const g = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segs);
  const uv = g.attributes.uv;
  const n = points.length;
  const arc = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  for (let s = 0; s <= segs; s++) {
    for (let j = 0; j < n; j++) {
      const k = s * n + j;
      uv.setXY(k, arc[j] / grainLen, s / segs);
    }
  }
  uv.needsUpdate = true;
  return g;
}

// a stand: foot, cove, a bead, a slender stem, flaring to a cup at height h
function standPoints(h, s) {
  const R = 0.58 * s;
  const stem = 0.16 * s;
  const cup = 0.34 * s;
  const P = [[0, 0], [R - 0.03, 0], [R, 0.03], [R, 0.075], [R - 0.035, 0.1]];
  const y0 = 0.1;
  const y1 = Math.min(0.3, h * 0.42); // where the cove meets the stem
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const e = 1 - Math.pow(1 - t, 2.2);
    P.push([R - 0.035 - (R - 0.035 - stem) * e, y0 + (y1 - y0) * t]);
  }
  // a bead just above the cove
  const yb = y1 + 0.07;
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI;
    P.push([stem + Math.sin(a) * 0.05 * s, yb - 0.06 * Math.cos(a)]);
  }
  // the stem, tapering a touch, then flaring out to the cup
  const yt = h - 0.16 * Math.min(1, h / 0.7);
  P.push([stem * 0.96, (yb + 0.08 + yt) / 2]);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    P.push([stem * 0.96 + (cup - stem * 0.96) * t * t, yt + (h - 0.02 - yt) * t]);
  }
  // the cup: a rounded rim, dipping to a hollow the marble sits in
  P.push([cup, h - 0.005], [cup - 0.04, h], [cup - 0.1, h - 0.02], [cup * 0.45, h - 0.05], [0, h - 0.055]);
  return P;
}

// the turned platter the title screen's marbles roll in: its inside is the
// physics bowl's surface (y = by + D (rho/R)^2), with a rolled lip
export const BOWL = { y: 0.5, R: 6.6, D: 0.7, foot: 0.09 }; // foot: on the leather mat
function bowlPoints() {
  const { y: by, R, D, foot: f } = BOWL;
  const P = [[0, f], [R * 0.56, f], [R * 0.6, f + 0.06]];
  // the outside: a gentle ogee up to the lip
  const top = by + D + 0.26;
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    P.push([R * 0.6 + (R + 0.34 - R * 0.6) * Math.sin((t * Math.PI) / 2), f + 0.06 + (top - 0.14 - f - 0.06) * t * t]);
  }
  // the rolled lip
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI;
    P.push([R + 0.17 + Math.cos(a) * 0.17, top - 0.14 + Math.sin(a) * 0.14]);
  }
  // down the inside wall to the bowl's surface, and in to the centre
  P.push([R, by + D + 0.02]);
  for (let i = 24; i >= 0; i--) {
    const rho = (R * i) / 24;
    P.push([rho, by + D * (rho / R) ** 2]);
  }
  return P;
}

// ---- the env map: what chrome and glass see in here ---------------------------
function buildShopEnv(env) {
  const s = new THREE.Scene();
  const basic = (r, g, b, side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side });
  // the room: deep teal walls, a dark ceiling
  const room = new THREE.Mesh(new THREE.BoxGeometry(220, 90, 150), basic(0.018, 0.034, 0.03, THREE.BackSide));
  room.position.set(0, 44, 6);
  s.add(room);
  // the desk: lit warm in the lamp's pool, dark beyond
  const desk = new THREE.Mesh(
    new THREE.CircleGeometry(110, 64),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vP; void main(){ float r = length(vP); gl_FragColor = vec4(mix(vec3(0.3, 0.16, 0.08), vec3(0.025, 0.015, 0.009), smoothstep(6.0, 22.0, r)), 1.0); }',
    }),
  );
  desk.rotation.x = -Math.PI / 2;
  s.add(desk);
  // the window: daylight in a black steel grid
  const z = PLATE.z + 0.2;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(22, 19), basic(1.3, 1.5, 1.8));
  win.position.set(23, 15.5, z);
  s.add(win);
  const bar = basic(0.01, 0.01, 0.012);
  for (const x of [12, 17.5, 23, 28.5, 34]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 19), bar);
    m.position.set(x, 15.5, z + 0.1);
    s.add(m);
  }
  for (const y of [6, 12.3, 18.7, 25]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 0.7), bar);
    m.position.set(23, y, z + 0.1);
    s.add(m);
  }
  // shelves of glowing jars, the bulbs
  for (const y of [4.6, 11, 17.4]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(42, 3.4), basic(0.7, 0.42, 0.22));
    m.position.set(-26, y, z + 0.1);
    s.add(m);
  }
  // the table lamp by the window
  const tl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.9, 2, 16, 1, true), basic(3, 1.8, 0.9, THREE.DoubleSide));
  tl.position.set(9.8, 4.6, PLATE.z + 3.2);
  s.add(tl);
  for (const [x, y, zz] of [[-16, 21, PLATE.z + 6], [-1, 17.5, PLATE.z + 8], [19, 26.5, PLATE.z + 5]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), basic(9, 5, 2.2));
    m.position.set(x, y, zz);
    s.add(m);
  }
  // the lamp itself, up front to the left
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), basic(14, 10, 6.5));
  lamp.position.copy(env.sunDir).multiplyScalar(30);
  lamp.lookAt(0, 0, 0);
  s.add(lamp);
  const pm = new THREE.PMREMGenerator(env.renderer);
  const rt = pm.fromScene(s, 0.0, 0.1, 500, { position: new THREE.Vector3(0, 1.4, 1) });
  pm.dispose();
  s.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  if (env.envRT) env.envRT.dispose();
  env.envRT = rt;
  env.envMap = rt.texture;
  env.scene.environment = rt.texture;
  env.maxLod = rt.texture.mipmaps ? rt.texture.mipmaps.length - 1 : 8;
}

// ---- the workshop ---------------------------------------------------------------
export class Workshop {
  constructor(scene, env) {
    this.scene = scene;
    this.env = env;
    env.sky.visible = false;
    env.ground.visible = false;
    scene.fog = null;
    buildShopEnv(env);
    this.group = new THREE.Group();
    scene.add(this.group);

    // the window's cool daylight from behind, right (directional light 1:
    // the lamp's pool doesn't touch it)
    this.fill = new THREE.DirectionalLight(0xa9c4ff, 0.5);
    this.fill.position.set(55, 50, -65);
    scene.add(this.fill);

    // the bench
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(240, 80), deskMaterial());
    desk.rotation.x = -Math.PI / 2;
    desk.position.set(0, 0, PLATE.z + 40);
    desk.receiveShadow = true;
    this.group.add(desk);

    // the room behind, where the wall stands
    const [pw, ph] = PLATE.size;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), plateMaterial());
    plate.position.set(PLATE.center[0], PLATE.center[1], PLATE.z);
    this.group.add(plate);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(600, 300), new THREE.MeshBasicMaterial({ color: new THREE.Color('#0d130e'), fog: false }));
    wall.position.set(0, 100, PLATE.z - 0.5);
    this.group.add(wall);

    this._mat();
    this._props();
    this.bowl = null;
    this.standCache = new Map();
    this.wood = shopMat(
      new THREE.MeshPhysicalMaterial({
        map: tex('maple_albedo.jpg', true),
        normalMap: tex('maple_normal.jpg'),
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: tex('maple_rough.jpg'),
        roughness: 1,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
      }),
    );
    this.metals = {
      brass: this._metal(0xd9a74e, 0.38),
      nickel: this._metal(0xd2d6dc, 0.32),
      copper: this._metal(0xcf7d4f, 0.4),
      gold: this._metal(0xf0bf3a, 0.3),
    };
  }

  _metal(color, rough) {
    return shopMat(
      new THREE.MeshStandardMaterial({
        color,
        metalness: 1,
        roughness: rough / 0.26, // the brushed map averages ~0.26: this is the mean roughness
        roughnessMap: texAt('steel_rough.jpg', false, 0.6),
        normalMap: texAt('steel_normal.jpg', false, 0.6),
        normalScale: new THREE.Vector2(0.25, 0.25),
      }),
    );
  }

  // a stitched leather mat to show marbles on
  _mat() {
    const w = 23, d = 13, r = 1.2;
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2 + r, -d / 2);
    sh.lineTo(w / 2 - r, -d / 2);
    sh.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    sh.lineTo(w / 2, d / 2 - r);
    sh.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
    sh.lineTo(-w / 2 + r, d / 2);
    sh.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
    sh.lineTo(-w / 2, -d / 2 + r);
    sh.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshPhysicalMaterial({
      map: texAt('leather_albedo.jpg', true, 1 / 7),
      normalMap: texAt('leather_normal.jpg', false, 1 / 7),
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: texAt('leather_rough.jpg', false, 1 / 7),
      color: new THREE.Color(0.42, 0.34, 0.3),
      roughness: 1,
      sheen: 0.4,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(0x6a4a36),
    });
    // saddle stitching round the edge, a creased line inside it, and a
    // darker burnished edge
    m.onBeforeCompile = (s) => {
      s.uniforms.uMatHalf = { value: new THREE.Vector3(w / 2, d / 2, r) };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMatP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatP = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uMatHalf;
          varying vec3 vMatP;
          float matBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            vec2 p = vMatP.xz;
            float dd = matBox(p, uMatHalf.xy, uMatHalf.z);
            // along the edge: x on the long sides, z on the short ones
            float s = abs(p.x) / uMatHalf.x > abs(p.y) / uMatHalf.y ? p.y : p.x;
            float dash = smoothstep(0.1, 0.16, fract(s / 0.34)) * (1.0 - smoothstep(0.6, 0.68, fract(s / 0.34)));
            float band = 1.0 - smoothstep(0.022, 0.04, abs(dd + 0.42));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.27, 0.18), band * dash);
            diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.06, abs(dd + 0.62)));
            diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(-0.18, 0.0, dd);
          }`,
        );
    };
    m.customProgramCacheKey = () => 'leathermat';
    const mesh = new THREE.Mesh(g, shopMat(m));
    mesh.position.set(0, 0, -0.8);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);
    this.mat = mesh;
    this.matTop = 0.09;
  }

  _props() {
    const g = this.group;
    // a jar of marbles, corked, to the left
    const jar = new THREE.Group();
    const jp = [[0, 0.02], [1.35, 0.02], [1.48, 0.12], [1.5, 0.3], [1.5, 3.3], [1.42, 3.62], [1.15, 3.86], [1.04, 3.95], [1.04, 4.35], [1.12, 4.42], [1.08, 4.5]];
    const glassGeo = new THREE.LatheGeometry(jp.map(([x, y]) => new THREE.Vector2(x, y)), 48);
    const glass = new THREE.Mesh(glassGeo, trackGlassMaterial(this.env, 0xf2fbff, {}, { tintAmt: 0.03 }));
    glass.renderOrder = 2;
    jar.add(glass);
    const cork = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 0.98, 0.75, 32),
      shopMat(new THREE.MeshStandardMaterial({ color: 0xa8774b, roughness: 0.92, bumpMap: texAt('leather_rough.jpg', false, 0.5), bumpScale: 2 })),
    );
    cork.position.y = 4.55;
    cork.castShadow = true;
    jar.add(cork);
    const n = 30;
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 22, 14), shopMat(new THREE.MeshPhysicalMaterial({ roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.04 })), n);
    const c = new THREE.Color();
    const mtx = new THREE.Matrix4();
    let k = 0;
    let rnd = 11;
    const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    for (let y = 0.46; k < n && y < 2.6; y += 0.7) {
      for (let i = 0; i < 6 && k < n; i++) {
        const a = (i / 6) * Math.PI * 2 + y * 1.7;
        const rr = i === 5 ? 0 : 0.6 + rand() * 0.3;
        mtx.makeTranslation(Math.cos(a) * rr, y + rand() * 0.1, Math.sin(a) * rr);
        balls.setMatrixAt(k, mtx);
        balls.setColorAt(k, c.set(PALETTE[k % PALETTE.length]));
        k++;
      }
    }
    balls.count = k;
    balls.castShadow = true;
    jar.add(balls);
    jar.position.set(-12.5, 0, -6.5);
    g.add(jar);

    // glass canes, lying to the right
    const canes = new THREE.Group();
    const caneGeo = new THREE.CylinderGeometry(0.13, 0.13, 9, 14);
    caneGeo.rotateZ(Math.PI / 2);
    const cols = [0xff4d5e, 0xffd23f, 0x2fb8ff, 0x3ccf6e, 0xb05cff, 0xffa23a, 0x5b6cff];
    cols.forEach((col, i) => {
      const m = new THREE.Mesh(caneGeo, shopMat(new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, emissive: col, emissiveIntensity: 0.05 })));
      const a = -0.18 + i * 0.06;
      m.position.set(0, 0.13 + (i % 2) * 0.12, i * 0.3);
      m.rotation.y = a;
      m.castShadow = true;
      m.receiveShadow = true;
      canes.add(m);
    });
    canes.position.set(15, 0, -7.5);
    canes.rotation.y = 0.5;
    g.add(canes);

    // a brass marble gauge: a bar with holes from small to big
    const gs = new THREE.Shape();
    const L = 7.6, H = 1.8, rr = 0.6;
    gs.moveTo(-L / 2 + rr, -H / 2);
    gs.lineTo(L / 2 - rr, -H / 2);
    gs.absarc(L / 2 - rr, -H / 2 + rr, rr, -Math.PI / 2, 0, false);
    gs.lineTo(L / 2, H / 2 - rr);
    gs.absarc(L / 2 - rr, H / 2 - rr, rr, 0, Math.PI / 2, false);
    gs.lineTo(-L / 2 + rr, H / 2);
    gs.absarc(-L / 2 + rr, H / 2 - rr, rr, Math.PI / 2, Math.PI, false);
    gs.lineTo(-L / 2, -H / 2 + rr);
    gs.absarc(-L / 2 + rr, -H / 2 + rr, rr, Math.PI, Math.PI * 1.5, false);
    let x = -L / 2 + 0.55;
    for (const hr of [0.18, 0.24, 0.3, 0.36, 0.43, 0.5]) {
      x += hr;
      const hole = new THREE.Path();
      hole.absarc(x, 0, hr, 0, Math.PI * 2, true);
      gs.holes.push(hole);
      x += hr + 0.22;
    }
    const gg = new THREE.ExtrudeGeometry(gs, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 28 });
    gg.rotateX(-Math.PI / 2);
    const gauge = new THREE.Mesh(gg, this._metal(0xd9a74e, 0.5));
    gauge.position.set(10.5, 0.03, 5.2);
    gauge.rotation.y = 0.42;
    gauge.castShadow = true;
    gauge.receiveShadow = true;
    g.add(gauge);
  }

  // a turned walnut stand, h tall; `ring`: which metal lines its cup
  stand(h, scale = 1, ring = 'brass', band = null) {
    const key = `${h.toFixed(3)}:${scale.toFixed(3)}`;
    let geo = this.standCache.get(key);
    if (!geo) {
      geo = turned(standPoints(h, scale));
      this.standCache.set(key, geo);
    }
    const grp = new THREE.Group();
    const body = new THREE.Mesh(geo, this.wood);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);
    const cup = 0.34 * scale;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(cup - 0.02, 0.035 * scale, 10, 48), this.metals[ring] || this.metals.brass);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = h - 0.005;
    rim.castShadow = true;
    grp.add(rim);
    if (band !== null) {
      // a painted ring on the stem, the stand's own colour
      const stem = 0.16 * scale;
      const b = new THREE.Mesh(
        new THREE.TorusGeometry(stem * 0.96 + 0.01, 0.026 * scale, 8, 40),
        shopMat(new THREE.MeshPhysicalMaterial({ color: band, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 })),
      );
      b.rotation.x = Math.PI / 2;
      // halfway up the stem, between the bead and the flare
      const yb = Math.min(0.3, h * 0.42) + 0.07;
      const yt = h - 0.16 * Math.min(1, h / 0.7);
      b.position.y = (yb + 0.08 + yt) / 2;
      grp.add(b);
    }
    return grp;
  }

  // the title screen's turned platter
  showBowl(on) {
    if (on && !this.bowl) {
      const g = turned(bowlPoints(), 96, 4);
      // grain straight across the platter: map it from above
      const p = g.attributes.position;
      const uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 60 + 0.42, p.getZ(i) / 15 + 0.5);
      uv.needsUpdate = true;
      g.computeVertexNormals();
      const m = shopMat(
        new THREE.MeshPhysicalMaterial({
          map: tex('plank_albedo.jpg', true),
          normalMap: tex('plank_normal.jpg'),
          normalScale: new THREE.Vector2(0.5, 0.5),
          roughnessMap: tex('plank_rough.jpg'),
          roughness: 1,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
        }),
      );
      this.bowl = new THREE.Mesh(g, m);
      this.bowl.castShadow = true;
      this.bowl.receiveShadow = true;
      this.group.add(this.bowl);
    }
    if (this.bowl) this.bowl.visible = on;
  }

  // what the camera is looking at: the desk's wood is sharp there
  focus(d) {
    SHOP.uFocus.value = d;
  }
}
