// Dev view: a generated track with a field of marbles racing on it.
//   ?seed=abc   track seed      ?n=12  racers      ?cam=chase|overview|free
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { World } from './physics/world.js';
import { generateTrack } from './track/generator.js';
import { Race } from './race/race.js';
import { TrackView } from './render/trackView.js';
import { Environment } from './render/env.js';
import { GlassPass } from './render/glassPass.js';
import { RNG } from './rng.js';
import { MarbleView } from './render/marbleView.js';
import { randomMarble, makeMarble } from './marbles/catalog.js';

export function raceView(qs) {
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: qs.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000);
const env = new Environment(renderer, scene, qs.get('sky') || 'day');
const glassPass = new GlassPass(renderer, 0.5);
GlassPass.prepCamera(camera);
GlassPass.prepSun(env.sun);

const world = new World();
const seed = qs.get('seed') || 'g0';
const N = +(qs.get('n') || 12);
const track = generateTrack(world, seed, { racers: N, length: qs.get('len') || 'medium' });
const view = new TrackView(scene, track, world, env);

// the field: random marbles from the catalogue
const defs = [];
for (let i = 0; i < N; i++) defs.push(randomMarble(seed + ':' + i));
if (qs.get('first')) defs[0] = makeMarble(qs.get('first'), {}, 1);
const race = new Race(world, track, defs, {});
const views = race.racers.map((r) => {
  const v = new MarbleView(r.def, env);
  v.setRadius(r.ball.r);
  scene.add(v.object);
  return v;
});
const meshes = views.map((v) => v.object);

const controls = new OrbitControls(camera, canvas);
const b = track.bounds;
const centre = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
const size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
camera.position.set(centre.x + size * 0.75, centre.y + size * 0.55, centre.z + size * 0.75);
controls.target.copy(centre);
let camMode = qs.get('cam') || 'chase';

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let acc = 0;
let last = performance.now();
let settle = 0;
const look = new THREE.Vector3();
const want = new THREE.Vector3();
function simulate(dt) {
  acc += dt;
  while (acc >= world.dt) {
    world.step();
    race.afterStep(world.dt);
    acc -= world.dt;
  }
  if (race.state === 'grid') {
    settle += dt;
    if (settle > 1.0) race.startCountdown(3);
  }
  race.update(dt);
}
function place(alpha = 1) {
  race.racers.forEach((r, i) => {
    views[i].fromBall(r.ball, alpha);
    views[i].tick(world.t, camera.position.distanceTo(views[i].object.position));
  });
}
function cameraTick(dt) {
  if (camMode === 'chase') {
    const L = race.leader || race.racers[0];
    const bb = L.ball;
    const sp = Math.hypot(bb.vx, bb.vz);
    const hx = sp > 0.5 ? bb.vx / sp : 0, hz = sp > 0.5 ? bb.vz / sp : 1;
    want.set(bb.px - hx * 6, bb.py + 3.2, bb.pz - hz * 6);
    camera.position.lerp(want, 1 - Math.exp(-dt * 2.5));
    look.set(bb.px, bb.py + 0.3, bb.pz);
    controls.target.lerp(look, 1 - Math.exp(-dt * 6));
  }
  env.follow(controls.target, camMode === 'overview' ? size * 0.7 : 26);
  controls.update();
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  simulate(dt);
  place(acc / world.dt);
  view.update(world.t);
  cameraTick(dt);
  glassPass.setSize(innerWidth, innerHeight);
  glassPass.render(scene, camera);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hooks
window.mr = {
  world, track, race, camera, controls, renderer, scene, view, env,
  // run the race forward instantly by `sec` seconds (screenshots)
  fast(sec) {
    const steps = Math.round(sec / world.dt);
    for (let i = 0; i < steps; i++) {
      world.step();
      race.afterStep(world.dt);
      if (race.state === 'grid' && world.t > 1) race.go();
      if (i % 4 === 0) race.update(world.dt * 4);
    }
    place();
    return race.order.slice(0, 3).map((r) => r.name + ' ' + r.progress.toFixed(0)).join(', ');
  },
  cam(mode) { camMode = mode; },
  // frame the whole track from azimuth/elevation (degrees)
  frame(az = 40, el = 30, k = 1.0) {
    camMode = 'free';
    const bb = track.bounds;
    const c = new THREE.Vector3((bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2);
    const r = Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) / 2;
    const d = (r / Math.tan((camera.fov * Math.PI) / 360)) * 0.8 * k;
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    camera.position.set(c.x + Math.cos(e) * Math.sin(a) * d, c.y + Math.sin(e) * d, c.z + Math.cos(e) * Math.cos(a) * d);
    controls.target.copy(c);
    controls.update();
    env.follow(c, r * 1.1);
  },
  // look at a route feature (by label) from nearby
  feature(label, dist = 14, el = 35, az = 30) {
    const f = track.features.find((x) => x.label === label);
    if (!f) return 'none';
    const pt = track.pointAt((f.s0 + f.s1) / 2);
    camMode = 'free';
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    camera.position.set(pt.x + Math.cos(e) * Math.sin(a) * dist, pt.y + Math.sin(e) * dist, pt.z + Math.cos(e) * Math.cos(a) * dist);
    controls.target.set(pt.x, pt.y, pt.z);
    controls.update();
    env.follow(controls.target, dist * 1.4);
    return label;
  },
  shotAt(x, y, z, tx, ty, tz) { camMode = 'free'; camera.position.set(x, y, z); controls.target.set(tx, ty, tz); controls.update(); },
};
}
