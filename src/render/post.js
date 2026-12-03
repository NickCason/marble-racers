// After the scene is drawn: the finish that takes it from toy to film.
//   ambient occlusion  things sit in their world - contact shade where
//                      track meets support, marble meets track (desktop)
//   bloom              a soft glow off bright highlights, glows and lamps
//   grade              filmic contrast, a touch cooler in the shadows and
//                      warmer in the light, colours kept rich, a gentle
//                      vignette
// then ACES and sRGB (OutputPass). The scene renders into a half-float
// target with multisampling, so edges stay smooth.
//
// Quality tiers: high (desktop: all), mid (tablets: no AO), low (phones:
// grade only). ?fx=high|mid|low forces one. If frames run slow the post
// drops a tier by itself.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uSat: { value: 1.08 },
    uContrast: { value: 1.09 },
    uVig: { value: 0.32 },
    uSplit: { value: 1 },
    uDim: { value: 1 }, // the lights going down (the track build)
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uSat, uContrast, uVig, uSplit, uDim;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // a bad pixel (NaN or infinite, from any shader) stays one black dot
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      c = clamp(c, 0.0, 64.0) * uDim;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // richer colour, but greys stay grey
      c = max(mix(vec3(l), c, uSat), 0.0);
      // shadows a touch cool, light a touch warm
      float t = l / (l + 0.35);
      c *= mix(vec3(0.97, 1.0, 1.045), vec3(1.035, 1.0, 0.965), t * uSplit + (1.0 - uSplit) * 0.5);
      // filmic contrast round mid grey (in stops, so highlights keep detail)
      c = exp2((log2(max(c, vec3(1e-5))) - log2(0.18)) * uContrast + log2(0.18));
      // a gentle vignette
      vec2 q = vUv - 0.5;
      q.x *= uRes.x / uRes.y;
      c *= 1.0 - uVig * smoothstep(0.15, 0.9, dot(q, q) * 1.6);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function fxTier() {
  const q = new URLSearchParams(location.search).get('fx');
  if (q === 'high' || q === 'mid' || q === 'low' || q === 'off') return q;
  const coarse = matchMedia && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 600;
  return !coarse ? 'high' : small ? 'low' : 'mid';
}

export class Post {
  constructor(renderer, scene, camera, opts = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.tier = opts.tier || fxTier();
    this.slow = 0;
    this.w = 1;
    this.h = 1;
    this._build();
  }

  _build() {
    const r = this.renderer;
    const tier = this.tier;
    if (tier === 'off') return;
    if (this.composer) this.composer.dispose();
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier === 'low' ? 0 : 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = null;
    this.bloom = null;
    if (tier === 'high') {
      this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.blendIntensity = 0.85;
      this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.composer.addPass(this.ao);
    }
    if (tier !== 'low') {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.45, 1.15);
      // a NaN pixel blurred by the bloom spreads over the whole picture and
      // turns it black: what goes into the bloom is cleaned first
      const hp = this.bloom.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace(
        'vec4 texel = texture2D( tDiffuse, vUv );',
        'vec4 texel = texture2D( tDiffuse, vUv ); if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 ); texel = clamp( texel, 0.0, 64.0 );',
      );
      hp.needsUpdate = true;
      this.composer.addPass(this.bloom);
    }
    this.grade = new ShaderPass(GradeShader);
    this.grade.uniforms.uDim.value = this.dim ?? 1;
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.setSize(this.w, this.h);
  }

  setSize(w, h) {
    this.w = w;
    this.h = h;
    if (!this.composer) return;
    const dpr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.grade.uniforms.uRes.value.set(w, h);
    // bloom at half resolution is plenty
    if (this.bloom) this.bloom.resolution.set((w * dpr) / 2, (h * dpr) / 2);
  }

  setDim(v) {
    this.dim = v;
    if (this.grade) this.grade.uniforms.uDim.value = v;
  }

  // frameMs: the app's smoothed frame time; drop a tier if it stays slow
  render(frameMs = 16) {
    if (this.tier === 'off') {
      // straight to the screen, as before the post existed (for comparing)
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (frameMs > 26 && this.tier !== 'low') {
      this.slow += 1;
      if (this.slow > 150) {
        this.tier = this.tier === 'high' ? 'mid' : 'low';
        this.slow = 0;
        this._build();
      }
    } else this.slow = Math.max(0, this.slow - 1);
    this.composer.render();
  }

  dispose() {
    if (!this.composer) return;
    this.composer.dispose();
    if (this.ao) this.ao.dispose();
    if (this.bloom) this.bloom.dispose();
  }
}
