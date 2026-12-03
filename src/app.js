// The app shell: one renderer, one canvas, and a current 3D "stage" (the
// menu studio or a race). Screens (DOM) sit on top in #ui.

import * as THREE from 'three';
import { Thumbs } from './marbles/thumbs.js';

export class App {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    const qs = new URLSearchParams(location.search);
    this.qs = qs;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: qs.has('shot'), powerPreference: 'high-performance' });
    this.dpr = Math.min(devicePixelRatio || 1, qs.has('dpr') ? +qs.get('dpr') : 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.stage = null;
    this.thumbs = new Thumbs(this.renderer);
    this.time = 0;
    this.last = performance.now();
    this.frameMs = 16;
    this.paused = false;
    this._resize = () => this.resize();
    addEventListener('resize', this._resize);
    this.resize();
    // lost GPU context (phones): reload when it comes back
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    requestAnimationFrame((t) => this.frame(t));
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    if (this.stage && this.stage.resize) this.stage.resize(w, h);
  }

  setStage(stage) {
    if (this.stage && this.stage.dispose) this.stage.dispose();
    this.stage = stage;
    if (stage && stage.resize) stage.resize(this.width, this.height);
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    if (this.lost) return;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt <= 0) return;
    this.time += dt;
    this.frameMs += (dt * 1000 - this.frameMs) * 0.05;
    const s = this.stage;
    if (!s) return;
    s.update(dt);
    s.render(this.renderer);
  }
}
