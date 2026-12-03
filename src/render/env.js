// Sky, sun, ground, and the environment map marbles reflect.

import * as THREE from 'three';

export const SKIES = {
  day: {
    zenith: 0x2f7fe0,
    horizon: 0xbfe3ff,
    ground: 0x6fae4a,
    groundFar: 0x9cc77a,
    sun: 0xfff3dc,
    // ~40 degrees up: long enough shadows that a glass marble's caustic
    // lands beside it, not hidden underneath
    sunDir: [0.45, 0.48, 0.35],
    sunI: 2.85,
    hemiSky: 0xcfe8ff,
    hemiGround: 0x5a7a3a,
    hemiI: 1.1,
    fog: 0xcfe6ff,
    clouds: 1,
  },
  sunset: {
    zenith: 0x29306e,
    horizon: 0xffa66b,
    ground: 0x5e9a45,
    groundFar: 0xd39a6a,
    sun: 0xffc38a,
    sunDir: [-0.6, 0.32, 0.45],
    sunI: 2.2,
    hemiSky: 0xffc9a8,
    hemiGround: 0x4a6a3a,
    hemiI: 1.0,
    fog: 0xf3b590,
    clouds: 0.8,
  },
  night: {
    zenith: 0x050818,
    horizon: 0x1b2a5a,
    ground: 0x141c30,
    groundFar: 0x1d2a48,
    sun: 0xaecbff,
    sunDir: [0.3, 0.5, -0.4],
    sunI: 1.0,
    hemiSky: 0x4a5a9a,
    hemiGround: 0x101420,
    hemiI: 0.7,
    fog: 0x0b1030,
    clouds: 0.25,
  },
  // the scenes' own skies (see SCENES). hills = the colour of the far ring
  // marbles see in reflections (the sea, snowy hills, mesas...)
  beach: {
    zenith: 0x1d8ff0, horizon: 0xc9f1ff, ground: 0xf1d79e, groundFar: 0x4fc3e3,
    sun: 0xfff6e0, sunDir: [0.5, 0.525, 0.3], sunI: 3.0,
    hemiSky: 0xd6f2ff, hemiGround: 0xe8d2a0, hemiI: 1.15, fog: 0xd8f4ff, clouds: 0.6, hills: 0x2aa7d8,
  },
  snow: {
    zenith: 0x5f93d6, horizon: 0xe3eefa, ground: 0xe6eefa, groundFar: 0xd5e2f2,
    sun: 0xfff8ee, sunDir: [0.4, 0.6, 0.45], sunI: 2.2,
    hemiSky: 0xe4f0ff, hemiGround: 0xc9d6e6, hemiI: 1.2, fog: 0xe6eef8, clouds: 1.2, hills: 0xd2dfee,
  },
  space: {
    zenith: 0x02030b, horizon: 0x111b47, ground: 0x8d919c, groundFar: 0x252a40,
    sun: 0xffffff, sunDir: [0.55, 0.55, 0.3], sunI: 2.8,
    hemiSky: 0x5a6aa8, hemiGround: 0x2a2d38, hemiI: 0.65, fog: 0x0a0f28, clouds: 0, stars: 1, hills: 0x3a3f50,
  },
  candy: {
    zenith: 0xa98bff, horizon: 0xffd6ee, ground: 0xffb8d9, groundFar: 0xffd0e6,
    sun: 0xfff0f6, sunDir: [0.45, 0.5, 0.35], sunI: 2.7,
    hemiSky: 0xffe0f2, hemiGround: 0xd986b0, hemiI: 1.2, fog: 0xffdcef, clouds: 1, hills: 0xff8fc4,
  },
  // under an ash cloud, lit orange from below by the lava
  volcano: {
    zenith: 0x2a1c22, horizon: 0xb8583a, ground: 0x4a4140, groundFar: 0x4b3732,
    sun: 0xffc49a, sunDir: [0.42, 0.45, -0.48], sunI: 2.5,
    hemiSky: 0xffb08a, hemiGround: 0x4a2416, hemiI: 1.05, fog: 0x6a3a2e, clouds: 0.7, hills: 0x2e2220,
  },
  // the menus' workshop (render/workshop.js): its "sun" is the warm desk
  // lamp, up front to the left
  workshop: {
    zenith: 0x14110e, horizon: 0x2a221b, ground: 0x3a2416, groundFar: 0x2a1c12,
    sun: 0xffd5a6, sunDir: [-0.44, 0.8, 0.4], sunI: 3.3,
    hemiSky: 0x5a4a3a, hemiGround: 0x1a120c, hemiI: 0.4, fog: 0x0f0c0a, clouds: 0, hills: 0x1d1611,
  },
  desert: {
    zenith: 0x3d86d8, horizon: 0xffe3b5, ground: 0xe6b77a, groundFar: 0xf0c995,
    sun: 0xfff0d2, sunDir: [-0.5, 0.62, 0.4], sunI: 2.9,
    hemiSky: 0xffe9c9, hemiGround: 0xb98a55, hemiI: 1.1, fog: 0xf6dcb4, clouds: 0.35, hills: 0xc9724a,
  },
};

export { SCENES, SCENE_ORDER, sceneForSeed } from '../scenes.js';

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFrag = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform float uClouds;
uniform float uStars;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uGround, 1.0 - smoothstep(-0.08, 0.0, h));
  // sun
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.25);
  // clouds: a soft band of fbm puffs above the horizon
  if (h > 0.0 && uClouds > 0.0) {
    vec2 uv = d.xz / (h + 0.15);
    float n = noise(vec3(uv * 1.3, 1.0)) * 0.55 + noise(vec3(uv * 2.9, 2.0)) * 0.3 + noise(vec3(uv * 6.1, 3.0)) * 0.15;
    float c = smoothstep(0.5, 0.78, n) * smoothstep(0.0, 0.18, h) * (1.0 - smoothstep(0.55, 0.95, h));
    col = mix(col, mix(vec3(1.0), uSun, 0.25) * (0.85 + 0.25 * s), c * uClouds * 0.85);
  }
  if (uStars > 0.0 && h > 0.0) {
    vec3 q = floor(d * 300.0);
    float st = step(0.997, hash(q)) * smoothstep(0.0, 0.3, h);
    col += vec3(st) * uStars;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Environment {
  constructor(renderer, scene, kind = 'day') {
    this.renderer = renderer;
    this.scene = scene;
    this.kind = kind;
    const k = SKIES[kind];
    this.cfg = k;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      uniforms: {
        uZenith: { value: new THREE.Color(k.zenith) },
        uHorizon: { value: new THREE.Color(k.horizon) },
        uGround: { value: new THREE.Color(k.groundFar) },
        uSun: { value: new THREE.Color(k.sun) },
        uSunDir: { value: new THREE.Vector3(...k.sunDir).normalize() },
        uClouds: { value: k.clouds },
        uStars: { value: k.stars ?? (kind === 'night' ? 1 : 0) },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.sunDir = new THREE.Vector3(...k.sunDir).normalize();
    this.sun = new THREE.DirectionalLight(k.sun, k.sunI);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30;
    sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(k.hemiSky, k.hemiGround, k.hemiI);
    scene.add(this.hemi);

    scene.fog = new THREE.Fog(k.fog, 140, 620);

    // ground: a big soft meadow disc
    this.groundMat = new THREE.MeshStandardMaterial({ color: k.ground, roughness: 0.95, metalness: 0 });
    this.groundMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 gp = vGroundPos.xz;
          float n = fract(sin(dot(floor(gp * 2.0), vec2(12.9898, 78.233))) * 43758.5453);
          float m = sin(gp.x * 0.07) * sin(gp.y * 0.05);
          diffuseColor.rgb *= 0.9 + 0.08 * n + 0.07 * m;
        }`,
      );
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;');
    };
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(800, 96), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    scene.add(this.ground);

    this.envMap = null;
    this.buildEnvMap();
  }

  // Environment map: what marbles and glossy track reflect. A flat sky
  // gives chrome and glass nothing to mirror, so it gets structure: a
  // horizon ring of darker hills, bright cloud panels and the sun (race), or
  // a photo studio with softboxes (menus).
  buildEnvMap(extra = null, groundColor = null, studio = false) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const ground = new THREE.Color(groundColor ?? this.cfg.ground);
    if (studio) {
      // the same sky the menus show and the felt below it, so chrome and
      // gold mirror the world they sit in (a dark studio backdrop made them
      // look like dull green-and-black balls under a bright sky)
      envScene.add(new THREE.Mesh(this.sky.geometry, this.skyMat));
      // the floor darkens toward straight down and fades into a bright
      // hazy horizon: the dark-floor / bright-horizon line is what makes a
      // mirror ball read as chrome rather than as a green-bottomed ball
      const fIn = ground.clone().lerp(new THREE.Color(0x4a5560), 0.35).multiplyScalar(0.45);
      const fOut = ground.clone().multiplyScalar(0.8).lerp(new THREE.Color(this.cfg.horizon), 0.6);
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(400, 48),
        new THREE.ShaderMaterial({
          uniforms: { uIn: { value: fIn }, uOut: { value: fOut } },
          vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader: 'uniform vec3 uIn; uniform vec3 uOut; varying vec2 vP; void main(){ float r = length(vP) / 400.0; gl_FragColor = vec4(mix(uIn, uOut, smoothstep(0.02, 0.9, sqrt(r))), 1.0); }',
        }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -4;
      envScene.add(floor);
      // softboxes: key (front left, high), fill (right), top, two rims
      const box = (w, h, az, el, I, d = 60) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(I), side: THREE.DoubleSide }));
        const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
        m.position.set(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d);
        m.lookAt(0, 0, 0);
        envScene.add(m);
      };
      box(34, 24, -38, 32, 6);
      box(26, 18, 55, 18, 2.4);
      box(44, 44, 0, 84, 3.2);
      box(10, 40, 160, 12, 3.5);
      box(10, 40, -150, 12, 2.2);
    } else {
      envScene.add(new THREE.Mesh(this.sky.geometry, this.skyMat));
      const g = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: ground }));
      g.rotation.x = -Math.PI / 2;
      g.position.y = -6;
      envScene.add(g);
      // a ring of rolling hills on the horizon (darker than the ground)
      const hills = new THREE.Group();
      const hillMat = new THREE.MeshBasicMaterial({ color: this.cfg.hills !== undefined ? new THREE.Color(this.cfg.hills) : ground.clone().multiplyScalar(0.55) });
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + Math.sin(i * 7.1) * 0.08;
        const h = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), hillMat);
        const R = 300;
        h.position.set(Math.cos(a) * R, -6, Math.sin(a) * R);
        h.scale.set(40 + (i % 4) * 14, 14 + ((i * 5) % 7) * 5, 40);
        h.lookAt(0, -6, 0);
        hills.add(h);
      }
      envScene.add(hills);
      // bright cloud panels catch the eye in reflections
      const cloudMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.cfg.sun).lerp(new THREE.Color(1, 1, 1), 0.6).multiplyScalar(1.8 * (this.kind === 'night' ? 0.25 : 1)), side: THREE.DoubleSide });
      for (let i = 0; i < 5; i++) {
        const a = i * 1.37 + 0.4, e = 0.25 + (i % 3) * 0.17;
        const c = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), cloudMat);
        const d = 260;
        c.position.set(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d);
        c.scale.set(34 + i * 6, 9 + (i % 2) * 5, 22);
        c.lookAt(0, 0, 0);
        envScene.add(c);
      }
    }
    if (extra) envScene.add(extra);
    const rt = pm.fromScene(envScene, 0.0, 0.1, 1000);
    pm.dispose();
    if (this.envMap) this.envMap.dispose();
    this.envRT = rt;
    this.envMap = rt.texture;
    this.scene.environment = this.envMap;
    this.maxLod = rt.texture.mipmaps ? rt.texture.mipmaps.length - 1 : 8;
    return this.envMap;
  }

  // Keep the sun's shadow box centred on what the camera is looking at.
  follow(target, size = 30) {
    const d = this.sunDir;
    this.sun.position.set(target.x + d.x * 100, target.y + d.y * 100, target.z + d.z * 100);
    this.sun.target.position.copy(target);
    const sc = this.sun.shadow.camera;
    if (sc.right !== size) {
      sc.left = -size; sc.right = size; sc.top = size; sc.bottom = -size;
      sc.updateProjectionMatrix();
    }
  }
}
