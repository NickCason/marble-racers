import * as THREE from 'three';
import { turtleFrame } from '../src/physics/path.js';
const f = turtleFrame(0, 0, 0, 0.7, -0.1, 0);
const N = new THREE.Vector3(...f.n), B = new THREE.Vector3(...f.b), T = new THREE.Vector3(...f.t);
const det = (a, b, c) => new THREE.Matrix4().makeBasis(a, b, c).determinant();
console.log('gate (N,B,T) det', det(N, B, T).toFixed(3));
console.log('fixed (N,B,-T) det', det(N, B, T.clone().negate()).toFixed(3));
console.log('banner (-N,B,-T) det', det(N.clone().negate(), B, T.clone().negate()).toFixed(3));
console.log('paddles (T,B,N) det', det(T, B, N).toFixed(3));
// what the gate quaternion does to the box's x axis
const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, B, T));
console.log('box x axis ->', new THREE.Vector3(1, 0, 0).applyQuaternion(q).toArray().map((v) => v.toFixed(2)), 'should be N', N.toArray().map((v) => v.toFixed(2)));
