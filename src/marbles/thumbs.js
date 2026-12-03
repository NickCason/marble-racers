// Marble pictures for the UI (chips in lists, the standings tower, cards):
// each marble rendered by the real shader into a small image, once.

import * as THREE from 'three';
import { Environment } from '../render/env.js';
import { MarbleView } from '../render/marbleView.js';
import { upgradeDef } from './catalog.js';
import { GLASS_U, GlassPass } from '../render/glassPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js';

const SIZE = 128;

// patterns drawn on the marble's front (+z), turned to face the camera
const FACES = new Set(['eyeball', 'face', 'panda']);

export class Thumbs {
  constructor(renderer) {
    this.renderer = renderer;
    this.cache = new Map();
    this.scene = null;
  }

  _setup() {
    if (this.scene) return;
    this.scene = new THREE.Scene();
    this.env = new Environment(this.renderer, this.scene, 'day');
    this.env.buildEnvMap(null, 0x9fb8a8, true);
    this.env.sky.visible = false;
    this.env.ground.visible = false;
    this.env.sun.castShadow = false;
    this.scene.fog = null;
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
    this.camera.position.set(0, 0.55, 2.35);
    this.camera.lookAt(0, 0, 0);
    // render linear (no tone mapping happens off-screen), then tone-map and
    // sRGB-encode with three's output shader so chips match the screen
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4, type: THREE.HalfFloatType });
    this.rt8 = new THREE.WebGLRenderTarget(SIZE, SIZE);
    this.quad = new FullScreenQuad(
      new THREE.RawShaderMaterial({
        ...OutputShader,
        uniforms: THREE.UniformsUtils.clone(OutputShader.uniforms),
        defines: { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' },
      }),
    );
    this.px = new Uint8Array(SIZE * SIZE * 4);
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d');
  }

  key(def) {
    return JSON.stringify([def.type, def.skin, def.colors, def.tint, def.grad, def.pat, def.inner, def.finish, def.bricks, def.seed, def.style, def.knobs]);
  }

  // dataURL of the marble (synchronous; cached)
  get(def) {
    def = upgradeDef(def);
    const k = this.key(def);
    const hit = this.cache.get(k);
    if (hit) return hit;
    this._setup();
    const v = new MarbleView(def, this.env, { shadow: false });
    v.setRadius(0.5);
    // faces look at you; everything else at a jaunty angle
    if (def.type === 'opaque' && FACES.has(def.pat?.id)) v.mesh.rotation.set(-0.23, -0.15, 0);
    else v.mesh.rotation.set(0.45, 0.6 + (def.seed || 0) * 0.37, 0.2);
    v.tick(3.0, 2);
    this.scene.add(v.object);
    const r = this.renderer;
    const bgOn = GLASS_U.uBgOn.value;
    GLASS_U.uBgOn.value = 0;
    GlassPass.prepCamera(this.camera);
    const prevRT = r.getRenderTarget();
    const prevTM = r.toneMapping;
    const clear = new THREE.Color();
    r.getClearColor(clear);
    const alpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    this.quad.material.uniforms.tDiffuse.value = this.rt.texture;
    r.setRenderTarget(this.rt8);
    r.clear();
    this.quad.render(r);
    r.readRenderTargetPixels(this.rt8, 0, 0, SIZE, SIZE, this.px);
    r.setRenderTarget(prevRT);
    GLASS_U.uBgOn.value = bgOn;
    r.setClearColor(clear, alpha);
    r.toneMapping = prevTM;
    this.scene.remove(v.object);
    v.dispose();
    // flip rows into the canvas
    const img = this.ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) {
      const src = (SIZE - 1 - y) * SIZE * 4;
      img.data.set(this.px.subarray(src, src + SIZE * 4), y * SIZE * 4);
    }
    this.ctx.clearRect(0, 0, SIZE, SIZE);
    this.ctx.putImageData(img, 0, 0);
    const url = this.canvas.toDataURL('image/png');
    this.cache.set(k, url);
    return url;
  }
}

// a chip element for a marble
export function chipFor(app, def, size = null) {
  const el = document.createElement('div');
  el.className = 'chip';
  if (size) el.style.setProperty('--s', size);
  const img = document.createElement('img');
  img.alt = def.name || 'marble';
  img.draggable = false;
  img.src = app.thumbs.get(def);
  el.appendChild(img);
  return el;
}
