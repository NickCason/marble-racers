// How long does the marble shader take to compile + link on this GPU?
import * as THREE from 'three';
import { marbleMaterial } from '/src/render/marbleView.js';
import { Environment } from '/src/render/env.js';
import { fromSkin } from '/src/marbles/catalog.js';
const out = document.getElementById('out');
const log = (s) => { out.textContent += s + '\n'; console.log(s); };
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const gl = renderer.getContext();
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 100);
cam.position.set(0, 0, 4);
const MAIN = /vec3 col = uType > 0\.5 \? shadeGlass\(rdW, nW, nL, rdL, edgeLod\) : shadeOpaque\(rdW, nW, nL, edgeLod\);/;
const VARIANTS = {
  full: (s) => s,
  glassOnly: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);'),
  opaqueOnly: (s) => s.replace(MAIN, 'vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);'),
  glassNoInside: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);').replace('vec4 s = inside(p);', 'vec4 s = vec4(p, 1.0);'),
  glassNoFigure: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);').replace(/float sdFigure\(vec3 p\) \{/, 'float sdFigure(vec3 p) { return length(p) - 0.3;'),
  specGlass4: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);').split('int id = int(uInner.x + 0.5);').join('const int id = 4;'),
  specGlass6: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);').split('int id = int(uInner.x + 0.5);').join('const int id = 6;'),
  specGlass9: (s) => s.replace(MAIN, 'vec3 col = shadeGlass(rdW, nW, nL, rdL, edgeLod);').split('int id = int(uInner.x + 0.5);').join('const int id = 9;'),
  specOpaque12: (s) => s.replace(MAIN, 'vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);').replace('int id = int(uPat.x + 0.5);', 'const int id = 12;'),
  specOpaque30: (s) => s.replace(MAIN, 'vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);').replace('int id = int(uPat.x + 0.5);', 'const int id = 30;'),
  specOpaque40: (s) => s.replace(MAIN, 'vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);').replace('int id = int(uPat.x + 0.5);', 'const int id = 40;'),
  opaqueNoPattern: (s) => s.replace(MAIN, 'vec3 col = shadeOpaque(rdW, nW, nL, edgeLod);').replace(/vec4 pattern\(vec3 p, inout float rough, inout float metal, inout vec3 nL, inout float glow\) \{/, 'vec4 pattern(vec3 p, inout float rough, inout float metal, inout vec3 nL, inout float glow) { return vec4(0.0);'),
};
window.run = async (names) => {
  const env = new Environment(renderer, scene);
  renderer.render(scene, cam);
  const def = fromSkin('ink');
  let k = 0;
  for (const name of names) {
    const mat = marbleMaterial(def, env);
    mat.fragmentShader = VARIANTS[name](mat.fragmentShader) + '\n// ' + name + (k++);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
    scene.add(mesh);
    const t1 = performance.now();
    renderer.render(scene, cam);
    gl.finish();
    log(name + ' ' + (performance.now() - t1).toFixed(0) + 'ms programs=' + renderer.info.programs.length);
    scene.remove(mesh);
  }
  return out.textContent;
};
