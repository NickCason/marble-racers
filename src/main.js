// First slice: a hand-built track and one marble.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { World, Ball } from './physics/world.js';
import { Turtle } from './physics/path.js';
import { makeProfile } from './physics/profile.js';
import { Channel } from './track/channel.js';
import * as B from './track/builders.js';
import { channelGeometry } from './render/trackMesh.js';
import { Environment } from './render/env.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: location.search.includes('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 2000);
const env = new Environment(renderer, scene, 'day');

// --- track (see track/testTrack.js)
const world = new World();
const t = new Turtle(0, 30, 0, 0, -6 * B.DEG);
const half = makeProfile('half', { w: 2.6, h: 1.1 });
const pieces = [];
function add(frames, prof = half, opts = {}) {
  const ch = world.addPiece(new Channel(frames, prof, opts));
  pieces.push(ch);
  return ch;
}
add(B.straight(t, 10));
add(B.turn(t, 7, Math.PI * 0.75, -6 * B.DEG));
add(B.dive(t, 14, -24 * B.DEG, -5 * B.DEG));
add(B.helix(t, 6, 1.5, -9 * B.DEG, -1), makeProfile('u', { w: 2.8, h: 1.1 }), { color: 1 });
add(B.straight(t, 8, 0), makeProfile('tube', { w: 2.0 }), { material: 'glass' });
add(B.loop(t, 3.0, 2.2), makeProfile('tube', { w: 2.0 }), { material: 'glass' });
add(B.straight(t, 8, -5 * B.DEG), makeProfile('rails', { w: 2.4, h: 1.0, t: 0.1, rr: 0.04 }), { material: 'metal' });
add(B.rollers(t, 20, 9 * B.DEG, 3));
add(B.turn(t, 5, -Math.PI, -5 * B.DEG));
add(B.straight(t, 12, -3 * B.DEG), makeProfile('flat', { w: 4, h: 0.6 }));
world.buildGrid();

const COLORS = [0xff4d4d, 0x3d8bff, 0xffc93d, 0x39d17c, 0xb46bff];
for (const p of pieces) {
  let mat;
  if (p.material === 'glass') mat = new THREE.MeshPhysicalMaterial({ color: 0xdff4ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  else if (p.material === 'metal') mat = new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.22, metalness: 1 });
  else mat = new THREE.MeshPhysicalMaterial({ color: COLORS[p.color % COLORS.length], roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const m = new THREE.Mesh(channelGeometry(p), mat);
  m.castShadow = p.material !== 'glass';
  m.receiveShadow = true;
  scene.add(m);
}

// --- marble
const ball = world.addBall(new Ball(1, {}));
const f0 = pieces[0].frameAtS(1);
ball.setPos(f0.px + f0.bx * 0.6, f0.py + f0.by * 0.6, f0.pz + f0.bz * 0.6);
const marble = new THREE.Mesh(
  new THREE.SphereGeometry(0.5, 48, 24),
  new THREE.MeshPhysicalMaterial({ color: 0x66ccff, roughness: 0.02, transmission: 0.85, thickness: 0.8, ior: 1.5 }),
);
marble.castShadow = true;
scene.add(marble);
// a stripe so you can see it roll
const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 32), new THREE.MeshStandardMaterial({ color: 0xff3366 }));
marble.add(stripe);

const controls = new OrbitControls(camera, canvas);
camera.position.set(25, 40, 30);
controls.target.set(0, 20, 10);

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
const follow = !location.search.includes('free');
const tmp = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= world.dt) {
    world.step();
    acc -= world.dt;
  }
  if (ball.py < -5) {
    ball.setPos(f0.px + f0.bx * 0.6, f0.py + f0.by * 0.6, f0.pz + f0.bz * 0.6);
    ball.vx = ball.vy = ball.vz = 0;
  }
  marble.position.set(ball.px, ball.py, ball.pz);
  marble.quaternion.set(ball.qx, ball.qy, ball.qz, ball.qw);
  if (follow) {
    tmp.set(ball.px, ball.py, ball.pz);
    controls.target.lerp(tmp, 0.1);
  }
  env.follow(controls.target, 30);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.mr = { world, ball, pieces, camera, controls, renderer, scene };
