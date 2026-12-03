// Dev view: every marble style in a lineup, slowly turning (?showroom).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Environment } from './render/env.js';
import { GlassPass } from './render/glassPass.js';
import { MarbleView } from './render/marbleView.js';
import { SKIN_ORDER, SKINS, makeMarble, randomMarble, fromSkin } from './marbles/catalog.js';

export function showroom(qs) {
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: qs.has('icon'), preserveDrawingBuffer: qs.has('shot') });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 500);
  const env = new Environment(renderer, scene, qs.get('sky') || 'day');
  env.ground.visible = false;
  env.buildEnvMap(null, 0xc9d1de, true); // a photo studio in the reflections
  const glass = new GlassPass(renderer, 0.5);
  GlassPass.prepCamera(camera);
  GlassPass.prepSun(env.sun);
  // a soft studio floor
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  scene.fog = null;

  if (qs.has('icon')) {
    // one big marble on a clear background (for the app icon)
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    renderer.setClearColor(0x000000, 0);
    scene.background = null;
    env.sky.visible = false;
    floor.visible = false;
    const v = new MarbleView(makeMarble(qs.get('icon') || 'ink', {}, 11), env);
    v.setRadius(1);
    v.mesh.rotation.set(0.5, 2.1, 0.2);
    scene.add(v.object);
    camera.fov = 30;
    camera.position.set(0, 0.6, 4.6);
    camera.lookAt(0, 0, 0);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    const loop = () => {
      v.tick(2.5, 2);
      renderer.render(scene, camera);
      requestAnimationFrame(loop);
    };
    loop();
    return;
  }
  const which = qs.get('styles') ? qs.get('styles').split(',') : qs.get('cat') ? SKIN_ORDER.filter((k) => SKINS[k].cat === qs.get('cat')) : SKIN_ORDER;
  const random = qs.has('random');
  const cols = +(qs.get('cols') || 5);
  const gap = 1.35;
  const rowGap = gap * +(qs.get('rowgap') || 1.1);
  const views = [];
  which.forEach((style, i) => {
    const def = random ? randomMarble('show' + i) : fromSkin(style, { size: 'std' }, 7 + i);
    const v = new MarbleView(def, env);
    v.setRadius(0.5);
    const row = Math.floor(i / cols), col = i % cols;
    const n = Math.min(cols, which.length);
    v.object.position.set((col - (n - 1) / 2) * gap, 0.5, row * rowGap);
    scene.add(v.object);
    // name plate
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 48;
    const x = c.getContext('2d');
    x.fillStyle = '#1c2233';
    x.font = '700 26px system-ui, sans-serif';
    x.textAlign = 'center';
    x.fillText(random ? def.name : SKINS[style]?.label || style, 128, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.225), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(v.object.position.x, 0.01, v.object.position.z + 0.66);
    scene.add(plate);
    views.push(v);
  });
  const rows = Math.ceil(which.length / cols);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.4, ((rows - 1) * rowGap) / 2);
  camera.position.set(0, 4.2 + rows * 0.9, ((rows - 1) * rowGap) / 2 + 3.2 + rows * 1.35);
  controls.update();
  env.follow(controls.target, 8);

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  const t0 = performance.now();
  function frame() {
    const t = (performance.now() - t0) / 1000;
    views.forEach((v, i) => {
      v.mesh.rotation.set(0.35, t * 0.6 + i, 0.15);
      v.tick(t, 3);
    });
    controls.update();
    glass.setSize(innerWidth, innerHeight);
    glass.render(scene, camera);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.mr = { scene, camera, controls, renderer, views };
}

function labelOf(style) {
  return {
    ink: 'Rainbow Ink', catseye: "Cat's Eye", swirl: 'Swirl', galaxy: 'Galaxy', lava: 'Lava Core', opal: 'Opal', clear: 'Clearie', figure: 'Treasure',
    solid: 'Bright', confetti: 'Confetti', pearl: 'Pearl', steel: 'Steelie', agate: 'Agate', planet: 'Planet', eye: 'Eyeball', wood: 'Wooden', candy: 'Peppermint', disco: 'Disco Ball',
  }[style] || style;
}
