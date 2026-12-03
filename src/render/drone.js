// Rescue drones: when a marble falls off or gets stuck, a little drone
// swoops down, holds it in a tractor beam, flies it back onto the track,
// sets it down with a sparkle, and zooms away. One per rescue (several can
// be out at once). The race decides where the marble is (race.js
// _rescues); the drone just flies above it.

import * as THREE from 'three';
import { RESCUE_GRAB } from '../race/race.js';

const BODY = 0xffc928;
const UP = 0.95; // drone height above the marble it carries

function droneMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshStandardMaterial({ color: BODY, roughness: 0.3, metalness: 0.1 }));
  body.scale.set(0.5, 0.2, 0.5);
  g.add(body);
  // a glass dome on top
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.7 }));
  dome.position.y = 0.12;
  g.add(dome);
  // arms and rotors
  const armM = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.5 });
  const rotM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
  const rotors = [];
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.08), armM);
    arm.position.set(x / 2, 0.04, z / 2);
    arm.rotation.y = -a;
    g.add(arm);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), armM);
    hub.position.set(x, 0.08, z);
    g.add(hub);
    const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.015, 20), rotM);
    rot.position.set(x, 0.14, z);
    g.add(rot);
    // two blades you can just see turning
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.012, 0.05), armM);
    blade.position.copy(rot.position);
    g.add(blade);
    rotors.push(blade);
  }
  // eyes: blinking lights on the front
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff4d5e : 0x3ccf6e }));
    eye.position.set(s * 0.17, 0.0, 0.46);
    g.add(eye);
    eyes.push(eye);
  }
  // the tractor beam down to the marble
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.62, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x7ff0ff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.visible = false;
  g.userData = { rotors, eyes, beam, body };
  return { g, beam };
}

function ring() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 40), new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = Math.PI / 2;
  m.visible = false;
  return m;
}

export class RescueDrones {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.active = new Map(); // racer -> drone
    this.rings = [];
    this.t = 0;
  }

  _drone() {
    let d = this.pool.find((x) => !x.busy);
    if (!d) {
      const { g, beam } = droneMesh();
      this.scene.add(g);
      this.scene.add(beam);
      d = { g, beam, busy: false, leave: 0, vx: 0, vz: 0 };
      this.pool.push(d);
    }
    d.busy = true;
    d.leave = 0;
    d.g.visible = true;
    d.g.scale.setScalar(1);
    return d;
  }

  _ring(x, y, z, r) {
    let m = this.rings.find((q) => !q.mesh.visible);
    if (!m) {
      m = { mesh: ring(), t: 0, r: 1 };
      this.scene.add(m.mesh);
      this.rings.push(m);
    }
    m.mesh.visible = true;
    m.mesh.position.set(x, y, z);
    m.t = 0;
    m.r = r;
  }

  // events for the stage (sounds): 'grab' as the beam takes hold, 'drop' as it lets go
  update(dt, racers, onEvent) {
    this.t += dt;
    const t = this.t;
    for (const r of racers) {
      const q = r.rescue;
      let d = this.active.get(r);
      if (q && !d) {
        d = this._drone();
        d.q = q;
        d.grabbed = false;
        this.active.set(r, d);
      }
      if (!d) continue;
      const b = r.ball;
      if (q && d.q === q) {
        const f = Math.min(1, q.t / q.dur);
        const g = d.g;
        if (f < RESCUE_GRAB) {
          // swooping down onto the marble
          const u = f / RESCUE_GRAB;
          const e = 1 - (1 - u) * (1 - u);
          g.position.set(b.px + (1 - e) * 2.5, b.py + UP + (1 - e) * 5, b.pz + (1 - e) * 1.5);
        } else {
          if (!d.grabbed) {
            d.grabbed = true;
            this._ring(b.px, b.py - b.r * 0.6, b.pz, b.r);
            onEvent && onEvent('grab', b);
          }
          g.position.set(b.px, b.py + UP + 0.05 * Math.sin(t * 9), b.pz);
        }
        // face the way it's going
        const tx = q.to.x - b.px, tz = q.to.z - b.pz;
        if (tx * tx + tz * tz > 0.01) g.rotation.y += (Math.atan2(tx, tz) - g.rotation.y) * Math.min(1, dt * 6);
        g.rotation.z = 0.12 * Math.sin(t * 3);
        d.lastX = b.px; d.lastY = b.py; d.lastZ = b.pz; d.r = b.r;
        // the beam, from the drone down to the marble
        const beamOn = f > RESCUE_GRAB * 0.6;
        d.beam.visible = beamOn;
        if (beamOn) {
          const top = g.position.y - 0.12, bot = b.py - b.r * 0.6;
          const h = Math.max(0.2, top - bot);
          d.beam.scale.set(1, h, 1);
          d.beam.position.set(b.px, (top + bot) / 2, b.pz);
          d.beam.material.opacity = 0.22 + 0.1 * Math.sin(t * 20);
        }
      } else {
        // job done: set it down with a sparkle, then zoom up and away
        if (!d.leave) {
          d.leave = 0.0001;
          d.beam.visible = false;
          this._ring(b.px, b.py - b.r * 0.7, b.pz, b.r * 1.2);
          onEvent && onEvent('drop', b);
          const a = d.g.rotation.y;
          d.vx = Math.sin(a) * 4; d.vz = Math.cos(a) * 4;
        }
        d.leave += dt;
        const g = d.g;
        g.position.x += d.vx * dt;
        g.position.z += d.vz * dt;
        g.position.y += (3 + d.leave * 14) * dt;
        g.scale.setScalar(Math.max(0.01, 1 - d.leave * 1.4));
        if (d.leave > 0.7) {
          g.visible = false;
          d.busy = false;
          this.active.delete(r);
        }
        // a new rescue for the same marble while this one leaves: let it go
        if (q && d.q !== q) {
          g.visible = false;
          d.busy = false;
          this.active.delete(r);
        }
      }
      // rotors spin, eyes blink
      const ud = d.g.userData;
      for (const ro of ud.rotors) ro.rotation.y += dt * 60;
      ud.eyes[0].visible = Math.sin(t * 8) > -0.3;
      ud.eyes[1].visible = Math.sin(t * 8 + 2) > -0.3;
    }
    // sparkle rings grow and fade
    for (const m of this.rings) {
      if (!m.mesh.visible) continue;
      m.t += dt;
      const k = m.t / 0.5;
      m.mesh.scale.setScalar(m.r * (0.6 + k * 2.4));
      m.mesh.material.opacity = Math.max(0, 0.9 * (1 - k));
      if (k >= 1) m.mesh.visible = false;
    }
  }

  dispose() {
    for (const d of this.pool) {
      this.scene.remove(d.g);
      this.scene.remove(d.beam);
    }
    for (const m of this.rings) this.scene.remove(m.mesh);
    this.pool = [];
    this.rings = [];
    this.active.clear();
  }
}
