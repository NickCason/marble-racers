// Dev only (not in the game): the material matrix lab. Every kind of marble
// against every surface it can roll on, in one picture: a row of track per
// surface, the same marbles sitting on each - glass with something inside
// in three colours, metal in three, painted in seven patterns. Lit like a
// race, with the glass pass, caustics, the ground term and the post.
//   ?matrix   (&sky=day|sunset|night|..., &theme=toybox|lava|..., &fx=...)
import * as THREE from 'three';
import { Environment } from './render/env.js';
import { GlassPass, trackGlassMaterial } from './render/glassPass.js';
import { MarbleView } from './render/marbleView.js';
import { withCutaway, CUT } from './render/trackView.js';
import { surfaceMaterial } from './render/surfaces.js';
import { updateCaustics, opticsOf } from './render/caustics.js';
import { Post } from './render/post.js';
import { fromSkin } from './marbles/catalog.js';
import { TRACK_THEMES } from './render/themes.js';
import { SURFACES, toneOf } from './materials/matrix.js';

export const MATRIX_MARBLES = () => {
  const out = [];
  // glass with something inside, in three colours
  for (const cols of [['#ff4d5e', '#ffd23f'], ['#2fb8ff', '#ff8a3d'], ['#3ccf6e', '#ff5fb8']]) out.push(fromSkin('catseye', { colors: cols }, out.length + 1));
  // metal in three
  for (const k of ['chrome', 'gold', 'copper']) out.push(fromSkin(k, {}, out.length + 1));
  // painted in seven patterns
  const pats = [['stripes', ['#ff4d5e', '#ffffff']], ['dots', ['#2fb8ff', '#ffffff']], ['checker', ['#111111', '#ffd23f']], ['flames', ['#ff6a1a', '#ffd23f']], ['stars', ['#5b6cff', '#ffe14a']], ['tiger', ['#ff9a2a', '#1a1a1a']], ['rainbow', ['#ff4d5e', '#ffd23f']]];
  for (const [id, cols] of pats) {
    const d = fromSkin('chrome', { colors: cols, material: 'stone' }, out.length + 1);
    d.type = 'solid';
    d.finish = { ...d.finish, metal: 0, rough: 0.22 };
    d.pat = { id, scale: 6, twist: 0, mix: 1, cols: [1, 2, 3, 4] };
    out.push(d);
  }
  return out;
};

export const MATRIX_SURFACES = ['plastic', 'plastic2', 'glass', 'metal', 'maple', 'walnut', 'cherry', 'oak', 'steel', 'brass'];

export function matrixLab(qs) {
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 1500);
  const env = new Environment(renderer, scene, qs.get('sky') || 'day');
  const theme = TRACK_THEMES[qs.get('theme') || 'toybox'];
  const glass = new GlassPass(renderer, 0.5);
  GlassPass.prepCamera(camera);
  GlassPass.prepSun(env.sun);
  const defs = MATRIX_MARBLES();
  const views = [];
  const rows = MATRIX_SURFACES.length, cols = defs.length;
  const dx = 1.7, dz = 2.3;
  const W = cols * dx + 1.2;
  MATRIX_SURFACES.forEach((sid, ri) => {
    const z = (ri - (rows - 1) / 2) * dz;
    let mat;
    let surf = sid;
    if (sid === 'plastic' || sid === 'plastic2') {
      surf = 'plastic';
      mat = withCutaway(new THREE.MeshPhysicalMaterial({ color: theme.colors[sid === 'plastic' ? 0 : 4 % theme.colors.length], roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 }));
    } else if (sid === 'glass') mat = trackGlassMaterial(env, 0xeaf7ff, CUT, { tintAmt: 0.06 });
    else if (sid === 'metal') mat = withCutaway(new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.18, metalness: 1 }));
    else mat = surfaceMaterial(sid, true);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, 1.9), mat);
    strip.position.set(0, -0.15, z);
    strip.receiveShadow = true;
    strip.castShadow = true;
    if (sid === 'glass') strip.layers.set(1);
    scene.add(strip);
    const ci = sid === 'plastic2' ? 4 : 0;
    const tone = toneOf(surf, theme, ci, [0, 0, 0]);
    defs.forEach((def, ci2) => {
      const v = new MarbleView(def, env);
      v.setRadius(0.5);
      v.object.position.set((ci2 - (cols - 1) / 2) * dx, 0.5, z);
      v.mesh.rotation.set(0.4 + ci2, ri * 0.7, 0.2);
      v.surf = { tone, clear: SURFACES[surf].clear };
      scene.add(v.object);
      views.push(v);
    });
  });
  const post = qs.get('fx') === 'off' ? null : new Post(renderer, scene, camera);
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    glass.setSize(w, h);
    if (post) post.setSize(w, h);
  };
  addEventListener('resize', resize);
  resize();
  // frame the grid from the front, above
  const R = Math.max(W, rows * dz) * 0.62;
  camera.position.set(0, R * 1.05, R * 1.25);
  camera.lookAt(0, 0, 0.6);
  env.follow(new THREE.Vector3(0, 0, 0), R + 4);
  const items = views.map((v) => ({ x: 0, y: 0, z: 0, r: 0.5, quat: v.mesh.quaternion, optics: opticsOf(v.def), light: 1, beam: 2.1 }));
  let t = 0;
  const loop = () => {
    requestAnimationFrame(loop);
    t += 1 / 60;
    const cfg = env.cfg, sd = env.sunDir;
    views.forEach((v, i) => {
      v.tick(t, camera.position.distanceTo(v.object.position));
      const lit = (cfg.sunI * 0.3 * Math.max(0.15, sd.y) + cfg.hemiI * 0.32) * 0.9;
      v.setGround(v.surf.tone[0] * lit, v.surf.tone[1] * lit, v.surf.tone[2] * lit, 0.9 * (1 - v.surf.clear * 0.85), 0, 1, 0, 1);
      const p = v.object.position;
      Object.assign(items[i], { x: p.x, y: p.y, z: p.z });
    });
    updateCaustics(items.filter((it) => it.optics.lens || it.optics.glow), env, camera);
    glass.render(scene, camera);
    if (post) post.render(16);
    else renderer.render(scene, camera);
  };
  loop();
  window.__matrix = { views, defs, scene, camera };
}
