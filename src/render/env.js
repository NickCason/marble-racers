// Sky, sun, ground, and the environment map marbles reflect.

import * as THREE from 'three';

export const SKIES = {
  day: {
    zenith: 0x2f7fe0,
    horizon: 0xbfe3ff,
    ground: 0x6fae4a,
    groundFar: 0x9cc77a,
    sun: 0xfff3dc,
    sunDir: [0.45, 0.78, 0.35],
    sunI: 2.6,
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
    sunDir: [0.3, 0.8, -0.4],
    sunI: 0.9,
    hemiSky: 0x4a5a9a,
    hemiGround: 0x101420,
    hemiI: 0.7,
    fog: 0x0b1030,
    clouds: 0.25,
  },
};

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
        uStars: { value: kind === 'night' ? 1 : 0 },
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

  // Environment map from the sky + ground (marbles and glossy track reflect it).
  buildEnvMap(extra = null, groundColor = null) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(this.sky.geometry, this.skyMat);
    envScene.add(sky);
    const g = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: groundColor ?? this.cfg.ground }));
    g.rotation.x = -Math.PI / 2;
    g.position.y = -6;
    envScene.add(g);
    if (extra) envScene.add(extra);
    const rt = pm.fromScene(envScene, 0.02, 0.1, 1000);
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
