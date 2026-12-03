// Marble pictures for the UI (chips in lists, the standings tower, cards):
// each marble rendered by the real shader into a small image, once.

import * as THREE from 'three';
import { Environment } from '../render/env.js';
import { MarbleView } from '../render/marbleView.js';
import { upgradeDef, swatchOf } from './catalog.js';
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
    this.waiting = new Map();
    this.pumping = false;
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
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 0, type: THREE.HalfFloatType });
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
    return JSON.stringify([def.type, def.skin, def.colors, def.tint, def.grad, def.pat, def.inner, def.finish, def.bricks, def.type === 'odd' ? def.odd : null, def.face || 'none', def.seed, def.style, def.knobs]);
  }

  peek(def) {
    return this.cache.get(this.key(upgradeDef(def))) || null;
  }

  // dataURL of the marble (synchronous; cached). Compiles the design's
  // program on the spot if it is new - use request() for screens full of
  // marbles.
  get(def) {
    def = upgradeDef(def);
    const k = this.key(def);
    const hit = this.cache.get(k);
    if (hit) return hit;
    this._setup();
    const v = this._view(def);
    const url = this._draw(v);
    v.dispose();
    this.cache.set(k, url);
    return url;
  }

  // a picture soon: the callback fires once it's drawn. The programs of
  // everything waiting compile together off the main thread (each new
  // design is its own program), then a few pictures are drawn per frame -
  // so a bag or workshop full of new designs opens at once and fills in.
  request(def, cb) {
    def = upgradeDef(def);
    const k = this.key(def);
    const hit = this.cache.get(k);
    if (hit) {
      cb(hit);
      return;
    }
    let w = this.waiting.get(k);
    if (!w) this.waiting.set(k, (w = { def, cbs: [] }));
    w.cbs.push(cb);
    if (!this.pumping) {
      this.pumping = true;
      requestAnimationFrame(() => this._pump().catch((e) => console.warn('thumbs', e)).finally(() => (this.pumping = false)));
    }
  }

  async _pump() {
    this._setup();
    const r = this.renderer;
    const frame = () => new Promise((res) => requestAnimationFrame(res));
    let drawn = 0;
    while (this.waiting.size) {
      const [k, w] = this.waiting.entries().next().value;
      const v = this._view(w.def);
      // one new program at a time: compiling a batch together held whole
      // frames for over a second on a laptop GPU (compiles block the GPU
      // process even with the parallel-compile extension)
      this.scene.add(v.object);
      const prevRT = r.getRenderTarget();
      r.setRenderTarget(this.rt); // compile for the target it's drawn into
      let ready = null;
      try {
        ready = r.compileAsync(this.scene, this.camera);
      } catch (e) {
        console.warn('thumbs: compile', e);
      }
      r.setRenderTarget(prevRT);
      this.scene.remove(v.object);
      const tw = performance.now();
      if (ready) await Promise.race([ready, new Promise((res) => setTimeout(res, 8000))]);
      const compiled = performance.now() - tw > 4;
      const url = this._draw(v);
      v.dispose();
      this.cache.set(k, url);
      this.waiting.delete(k);
      for (const cb of w.cbs) cb(url);
      // let a frame through after each new program, or every few pictures
      if (compiled || ++drawn % 4 === 0) await frame();
    }
  }

  _view(def) {
    const v = new MarbleView(def, this.env, { shadow: false });
    v.setRadius(0.5);
    // faces look at you; everything else at a jaunty angle
    if (def.type === 'opaque' && FACES.has(def.pat?.id)) v.mesh.rotation.set(-0.23, -0.15, 0);
    else v.mesh.rotation.set(0.45, 0.6 + (def.seed || 0) * 0.37, 0.2);
    v.tick(3.0, 2);
    return v;
  }

  _draw(v) {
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
    // flip rows into the canvas
    const img = this.ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) {
      const src = (SIZE - 1 - y) * SIZE * 4;
      img.data.set(this.px.subarray(src, src + SIZE * 4), y * SIZE * 4);
    }
    this.ctx.clearRect(0, 0, SIZE, SIZE);
    this.ctx.putImageData(img, 0, 0);
    return this.canvas.toDataURL('image/png');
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
  const hit = app.thumbs.peek(def);
  if (hit) {
    img.src = hit;
    el.appendChild(img);
    return el;
  }
  // a shaded ball in the marble's colours until its picture is ready
  const sw = swatchOf(upgradeDef(def));
  el.classList.add('loading');
  el.style.background = sw.includes('gradient') ? sw : `radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.85) 0 8%, ${sw} 42%, color-mix(in srgb, ${sw} 55%, #000) 100%)`;
  app.thumbs.request(def, (url) => {
    img.src = url;
    el.appendChild(img);
    el.classList.remove('loading');
    el.style.background = '';
  });
  return el;
}
