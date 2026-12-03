// What's behind the glass. Each frame, before the real render, everything
// except glass is drawn into a small HDR texture (with mipmaps for blur).
// Glass marbles refract into it, so you see the actual track, felt and other
// marbles through them - flipped and magnified like a real marble lens -
// instead of a blurry sky.
//
// Glass marbles and glass track pieces live on layer GLASS_LAYER so this
// pass can leave them out; the main camera and the sun's shadow camera see
// every layer.

import * as THREE from 'three';

export const GLASS_LAYER = 1;

// shared by every material that refracts
export const GLASS_U = {
  uBg: { value: null },
  uBgOn: { value: 0 },
  uBgLod: { value: 6 },
};

// bound while the background itself is being drawn, so nothing samples the
// texture it is rendering into (a feedback loop the GPU refuses to draw)
const BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
BLANK.needsUpdate = true;

export class GlassPass {
  constructor(renderer, scale = 0.5) {
    this.renderer = renderer;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      samples: 0,
    });
    this.w = 0;
    this.h = 0;
  }

  // size in CSS pixels of the canvas
  setSize(w, h) {
    const W = Math.max(64, Math.round(w * this.scale));
    const H = Math.max(64, Math.round(h * this.scale));
    if (W === this.w && H === this.h) return;
    this.w = W;
    this.h = H;
    this.rt.setSize(W, H);
    GLASS_U.uBgLod.value = Math.floor(Math.log2(Math.max(W, H)));
  }

  render(scene, camera) {
    const r = this.renderer;
    const mask = camera.layers.mask;
    camera.layers.set(0);
    GLASS_U.uBg.value = BLANK;
    GLASS_U.uBgOn.value = 0;
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(prev);
    camera.layers.mask = mask;
    GLASS_U.uBg.value = this.rt.texture;
    GLASS_U.uBgOn.value = 1;
  }

  // the main render: every layer
  static prepCamera(camera) {
    camera.layers.enable(GLASS_LAYER);
  }

  static prepSun(light) {
    light.shadow.camera.layers.enable(GLASS_LAYER);
  }

  dispose() {
    this.rt.dispose();
    GLASS_U.uBgOn.value = 0;
  }
}

// Glass for track pieces (tubes, silo walls, covers): clear when you look
// straight through it, a strong reflection toward the edges (Fresnel), crisp
// highlights - and never a solid wall, so marbles inside stay visible.
export function trackGlassMaterial(env, tint = 0xeaf7ff, extraUniforms = {}, opts = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uEnv: { value: env.envMap },
      uEnvLod: { value: env.maxLod ?? 6 },
      uSunDir: { value: env.sunDir.clone() },
      uSunCol: { value: new THREE.Color(env.cfg.sun).multiplyScalar(env.cfg.sunI * 0.6) },
      uTint: { value: new THREE.Color(tint) },
      uTintAmt: { value: opts.tintAmt ?? 0.06 },
      ...extraUniforms,
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      varying vec3 vN;
      varying vec3 vCutWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vCutWorld = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube uEnv;
      uniform float uEnvLod;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uTint;
      uniform float uTintAmt;
      uniform vec3 uCutCam;
      uniform vec4 uCutTarget;
      uniform float uCutOn;
      varying vec3 vW;
      varying vec3 vN;
      varying vec3 vCutWorld;
      void main() {
        if (uCutOn > 0.01) {
          vec3 seg = uCutTarget.xyz - uCutCam;
          float L = length(seg);
          vec3 dir = seg / max(L, 0.001);
          vec3 rel = vCutWorld - uCutCam;
          float along = dot(rel, dir);
          if (along > 0.2 && along < L - uCutTarget.w * 0.5) {
            float dist = length(rel - dir * along);
            float rad = mix(0.35, uCutTarget.w * 0.55 + 0.45, clamp(along / L, 0.0, 1.0));
            if (dist < rad * uCutOn) discard;
          }
        }
        vec3 v = normalize(cameraPosition - vW);
        vec3 n = normalize(vN);
        if (dot(n, v) < 0.0) n = -n;
        float c = clamp(dot(n, v), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - c, 5.0);
        vec3 r = reflect(-v, n);
        vec3 refl = textureLod(uEnv, r, 0.3).rgb;
        float hl = pow(max(dot(r, uSunDir), 0.0), 600.0) * 10.0 + pow(max(dot(r, uSunDir), 0.0), 40.0) * 0.35;
        // a faint tint looking through, the world reflected at the rim
        // tinted glass (a theme's clear green, ice blue...) shows its colour
        // looking through, not just at the rim
        vec3 col = refl * F + uSunCol * hl + uTint * uTintAmt;
        float a = clamp(F * 0.95 + 0.07 + uTintAmt * 0.6 + hl * 0.4, 0.0, 0.92);
        gl_FragColor = vec4(col / max(a, 0.001), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return mat;
}
