// Race cameras.
//   tv      the director: trackside cameras that pan with the action, chase
//           shots, overheads of the pack, special angles at features; cuts
//           every few seconds or when the shot goes stale
//   follow  third person behind the chosen marble; drag to orbit, pinch or
//           wheel to zoom
//   pov     riding the marble (first person), looking where it's going
//   free    orbit the whole track
// Every mode eases the camera; the camera is never put inside the track's
// walls (pushed out with the physics' own contact test).

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _w = new THREE.Vector3();
const _sp = new THREE.Vector3(); // (the start shots)
const _sl = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _pt = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };

export class Director {
  constructor(camera, canvas, track, world) {
    this.camera = camera;
    this.track = track;
    this.world = world;
    this.mode = 'tv';
    this.target = null; // Racer
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.wantPos = new THREE.Vector3();
    this.wantLook = new THREE.Vector3();
    this.fov = 50;
    this.wantFov = 50;
    this.vel = new THREE.Vector3(0, 0, 1); // smoothed travel direction of the target
    // follow-mode orbit offsets
    this.yaw = 0;
    this.pitch = 0.32;
    this.dist = 4.6;
    // tv state
    this.shot = null;
    this.shotT = 0;
    this.cutCooldown = 0;
    this.rng = 1;
    this.controls = new OrbitControls(camera, canvas);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.canvas = canvas;
    this._bind();
    this.intro = null;
    this.hold = false; // the start-grid shot (before and just after GO)
    this.goT = -1; // seconds since GO, while the start is held
  }

  setMode(m) {
    this.mode = m;
    this.controls.enabled = m === 'free';
    if (m === 'free') {
      this.controls.target.copy(this.look);
      this.controls.update();
    }
    if (m === 'tv') this.shot = null;
    if (m === 'follow') {
      this.yaw = 0;
      this.pitch = 0.32;
    }
  }

  setTarget(r) {
    if (this.target !== r) {
      this.target = r;
      if (this.mode === 'tv') this.shot = null;
    }
  }

  // a fly-over of the whole track before the start
  // from: {pos, look} to carry on from (the build's camera) instead of cutting
  startIntro(dur = 6, from = null) {
    const b = this.track.bounds;
    const c = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
    const R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2;
    this.intro = { t: 0, dur, c, R, from: !!from };
    if (from) {
      this.pos.copy(from.pos);
      this.look.copy(from.look);
    }
  }

  _bind() {
    const el = this.canvas;
    let drag = null;
    let pinch = null;
    const pts = new Map();
    this._pd = (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) drag = { x: e.clientX, y: e.clientY };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.dist };
        drag = null;
      }
    };
    this._pm = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.mode !== 'follow') return;
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.dist = Math.max(1.6, Math.min(16, (pinch.dist * pinch.d) / Math.max(20, d)));
      } else if (drag) {
        this.yaw -= (e.clientX - drag.x) * 0.008;
        this.pitch = Math.max(-0.15, Math.min(1.35, this.pitch + (e.clientY - drag.y) * 0.006));
        drag.x = e.clientX;
        drag.y = e.clientY;
      }
    };
    this._pu = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) drag = null;
    };
    this._wh = (e) => {
      if (this.mode !== 'follow') return;
      this.dist = Math.max(1.6, Math.min(16, this.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    };
    el.addEventListener('pointerdown', this._pd);
    addEventListener('pointermove', this._pm);
    addEventListener('pointerup', this._pu);
    addEventListener('pointercancel', this._pu);
    el.addEventListener('wheel', this._wh, { passive: true });
  }

  dispose() {
    const el = this.canvas;
    el.removeEventListener('pointerdown', this._pd);
    removeEventListener('pointermove', this._pm);
    removeEventListener('pointerup', this._pu);
    removeEventListener('pointercancel', this._pu);
    el.removeEventListener('wheel', this._wh);
    this.controls.dispose();
  }

  _rand() {
    this.rng = (this.rng * 16807) % 2147483647;
    return this.rng / 2147483647;
  }

  // position of a racer's marble (interpolated view position if available)
  _tpos(r, out) {
    const b = r.ball;
    return out.set(b.px, b.py, b.pz);
  }

  update(dt, pack) {
    const r = this.target;
    // smoothed travel direction
    if (r) {
      const b = r.ball;
      _v.set(b.vx, b.vy * 0.3, b.vz);
      const sp = _v.length();
      if (sp > 0.6) {
        _v.divideScalar(sp);
        this.vel.lerp(_v, 1 - Math.exp(-dt * 3.5)).normalize();
      }
    }
    if (this.intro) {
      this._intro(dt);
    } else if (this.hold && this.mode !== 'free') {
      this._startShot(dt, r);
    } else if (this.pen && this.mode === 'tv') {
      this._penShot();
    } else if (this.liftRider && (this.mode === 'tv' || this.mode === 'follow')) {
      this._liftShot(this.liftRider);
    } else if (this.mode === 'free') {
      this.controls.update();
      this.pos.copy(this.camera.position);
      this.look.copy(this.controls.target);
      this.wantFov = 50;
      this._applyFov(dt);
      return;
    } else if (!r) {
      return;
    } else if (this.mode === 'follow') {
      this._follow(dt, r);
    } else if (this.mode === 'pov') {
      this._pov(dt, r);
    } else {
      this._tv(dt, r, pack);
    }
    // no looking up through solid track at the marble
    if (r && !this.intro && this.mode !== 'free' && this.mode !== 'pov' && !this._clearPiece(r)) {
      const b = r.ball;
      if (this.wantPos.y < b.py + 0.6) this.wantPos.y = b.py + 0.6;
    }
    // the wanted spot out of the track's walls first, so the camera eases to
    // somewhere it can be (pushing the eased camera out of a funnel's cone
    // as a marble dropped down its hole made it jump)
    if (this.mode !== 'pov' || this.intro) this._unclip(this.wantPos);
    // ease toward the wanted pose (pov is tighter)
    const kp = this.mode === 'pov' && !this.intro ? 1 - Math.exp(-dt * 18) : this.snap ? 1 : 1 - Math.exp(-dt * (this.shot?.ease ?? 4));
    const kl = this.mode === 'pov' && !this.intro ? 1 - Math.exp(-dt * 14) : this.snap ? 1 : 1 - Math.exp(-dt * 7);
    this.pos.lerp(this.wantPos, kp);
    this.look.lerp(this.wantLook, kl);
    this.snap = false;
    if (this.mode !== 'pov' || this.intro) this._unclip(this.pos, 0.3);
    // (and not pushed out underneath it either)
    if (r && !this.intro && this.mode !== 'free' && this.mode !== 'pov' && !this._clearPiece(r) && this.pos.y < r.ball.py + 0.4) this.pos.y = r.ball.py + 0.4;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this._applyFov(dt);
  }

  _applyFov(dt) {
    this.fov += (this.wantFov - this.fov) * (1 - Math.exp(-dt * 3));
    let f = this.fov;
    const a = this.camera.aspect;
    if (a < 1) f = Math.min(88, (2 * Math.atan(Math.tan((f * Math.PI) / 360) / Math.pow(a, 0.75)) * 180) / Math.PI);
    if (Math.abs(this.camera.fov - f) > 0.01) {
      this.camera.fov = f;
      this.camera.updateProjectionMatrix();
    }
  }

  // keep the camera out of track walls: probe it like a small marble
  // (max: the most it's moved at once, so a push out is a glide, not a jump)
  _unclip(p, max = Infinity) {
    const probe = _probe;
    probe.px = p.x; probe.py = p.y; probe.pz = p.z;
    _hits.n = 0;
    _hits.x = 0; _hits.y = 0; _hits.z = 0;
    const list = this.world.piecesNear(p.x, p.y, p.z);
    for (const q of list) {
      if (q.type === 'gap') continue;
      q.collide(probe, _fake);
    }
    if (_hits.n) {
      const l = Math.hypot(_hits.x, _hits.y, _hits.z);
      const k = l > max ? max / l : 1;
      p.set(p.x + _hits.x * k, p.y + _hits.y * k, p.z + _hits.z * k);
    }
  }

  _intro(dt) {
    const it = this.intro;
    it.t += dt;
    const f = Math.min(1, it.t / it.dur);
    const a = -0.6 + f * 1.9;
    const R = it.R * (1.25 - 0.25 * f);
    this.wantPos.set(it.c.x + Math.sin(a) * R, it.c.y + R * (0.55 - 0.2 * f), it.c.z + Math.cos(a) * R);
    this.wantLook.copy(it.c);
    // last third: swoop down to where the start is watched from
    if (f > 0.68) {
      const g = (f - 0.68) / 0.32;
      const e = g * g * (3 - 2 * g);
      this._startPose(_sp, _sl);
      this.wantPos.lerp(_sp, e);
      this.wantLook.lerp(_sl, e);
    }
    if (it.t === dt && !it.from) {
      this.pos.copy(this.wantPos);
      this.look.copy(this.wantLook);
    }
    this.wantFov = 48;
    if (f >= 1) this.intro = null;
  }

  // Where the start is watched from (the intro swoops down to it, the
  // countdown holds it). TV: from the front - out over the funnel, up, a
  // little toward its middle - looking back at the grid, the marbles facing
  // you under the START banner. Follow and ride-along: from behind, looking
  // down the grid (they go on from behind the marble).
  _startPose(pos, look) {
    const tray = this.track.startTray;
    const plate = tray.plate;
    if (this.mode === 'tv' && plate) {
      const f = plate.f; // at the hinge: t toward the funnel, n along the hinge
      const fun = this.track.route.find((q) => q.plate === plate);
      let side = 0;
      if (fun) side = Math.max(-2.2, Math.min(2.2, ((fun.cx - f.px) * f.nx + (fun.cz - f.pz) * f.nz) * 0.45));
      const back = plate.D * 0.45;
      pos.set(f.px + f.tx * 7.5 + f.nx * side, f.py + 4.2, f.pz + f.tz * 7.5 + f.nz * side);
      look.set(f.px - f.tx * back, f.py + 0.35, f.pz - f.tz * back);
      return 46;
    }
    // (rising with the plate's back edge as it tips up, to see over it)
    const s = tray.frameAtS(tray.len * 0.4);
    const up = plate ? 6 + plate.D * Math.sin(plate.theta || 0) * 1.3 : 4.5, bk = plate ? 6.5 : 6;
    pos.set(s.px - s.tx * bk + s.bx * up, s.py - s.ty * bk + s.by * up, s.pz - s.tz * bk + s.bz * up);
    look.set(s.px + s.tx * 2, s.py, s.pz + s.tz * 2);
    return 48;
  }

  // never under the start plate (as it tips, "behind" a marble just off
  // it is under it): over it instead
  _overPlate(p) {
    const plate = this.track.startTray && this.track.startTray.plate;
    if (!plate) return;
    const f = plate.f;
    const back = -((p.x - f.px) * f.tx + (p.z - f.pz) * f.tz), lat = (p.x - f.px) * f.nx + (p.z - f.pz) * f.nz;
    if (back > -1 && back < plate.D + 1 && Math.abs(lat) < plate.width / 2 + 1) p.y = Math.max(p.y, f.py + 1.6 + Math.max(0, back) * 0.8);
  }

  // The start: the countdown from the start pose. After GO, TV stays where
  // it is - out over the funnel, on the far side from the plate, so the
  // plate is always behind what it's watching - and pans and zooms onto the
  // watched marble as the plate tips and the pack pours off and swirls
  // round. Then the director carries on from the same spot as a trackside
  // shot (the same framing: nothing changes), until the marble's gone on
  // down the funnel.
  _startShot(dt, r) {
    const fov = this._startPose(_sp, _sl);
    this.wantPos.copy(_sp);
    this.wantLook.copy(_sl);
    this.wantFov = fov;
    if (this.mode !== 'tv' || !r || !(this.goT >= 0) || !this.track.startTray.plate) return;
    const u = Math.max(0, Math.min(1, (this.goT - 0.6) / 1.4));
    if (u <= 0) return;
    const e = u * u * (3 - 2 * u);
    const p = this._tpos(r, _sc);
    this.wantLook.lerp(p, e);
    // zoomed to keep the marble a good size, as trackside shots are
    const d = _sp.distanceTo(p);
    const zoom = Math.max(18, Math.min(55, (Math.atan2(2.2, d) * 360) / Math.PI));
    this.wantFov = fov + (zoom - fov) * e;
    if (e >= 1 && !(this.shot && this.shot.start)) {
      this.shot = { kind: 'trackside', start: true, label: r.feature, max: 14, pos: _sp.clone(), s: r.progress, ease: 4, side: 0, dist: 0, h: 0, ox: 0, oz: 0 };
      this.shotT = 0;
      this.cutCooldown = 2.2;
    }
  }

  // a regroup pen: from upstream and above, the pile, the doors and the
  // lamps all in view
  _penShot() {
    const doors = this.pen.gates;
    const f = doors[0].f;
    let cx = 0, cy = 0, cz = 0;
    for (const d of doors) {
      cx += d.f.px / doors.length;
      cy += d.f.py / doors.length;
      cz += d.f.pz / doors.length;
    }
    const side = this.pen.side ?? (this.pen.side = this._rand() < 0.5 ? -1 : 1);
    this.wantPos.set(cx - f.tx * 10 + f.bx * 5.6 + f.nx * side * 2.4, cy - f.ty * 10 + f.by * 5.6 + f.ny * side * 2.4, cz - f.tz * 10 + f.bz * 5.6 + f.nz * side * 2.4);
    this.wantLook.set(cx - f.tx * 2 + f.bx * 1.7, cy - f.ty * 2 + f.by * 1.7, cz - f.tz * 2 + f.bz * 1.7);
    this.wantFov = this.camera.aspect < 0.9 ? 62 : 50;
  }

  // riding the lap lift: a drone that keeps alongside, rising with it
  // The lap lift as a few shots rather than a chase (a camera chasing a
  // marble down the drain shaft at 20 u/s lurched): on the cup while it
  // drops down the drain; cut to travelling alongside it on the ground
  // run (at its steady speed: smooth); cut to the foot of the tower, the
  // camera still and tilting up as it climbs; cut to the start tray as it
  // comes down into it for the next lap.
  _liftShot(r) {
    const L = this.track.lift;
    const q = r.ride;
    const b = r.ball;
    const C = L.corners;
    if (!this._lf || this._lf.q !== q) {
      const seg = (i) => Math.hypot(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1], C[i + 1][2] - C[i][2]);
      const dShaft = seg(0), dRun = dShaft + seg(1), dClimb = dRun + seg(2);
      let ux = C[2][0] - C[1][0], uz = C[2][2] - C[1][2];
      const ul = Math.hypot(ux, uz) || 1;
      this._lf = { q, stage: 'drop', hold: this.pos.clone(), dShaft, dRun, dClimb, ux: ux / ul, uz: uz / ul, pos: null };
    }
    const lf = this._lf;
    const want = q.d < lf.dShaft * 0.85 ? 'drop' : q.d < lf.dRun - 4 ? 'run' : q.d < lf.dClimb + 4 ? 'climb' : 'tray';
    if (want !== lf.stage) {
      lf.stage = want;
      lf.pos = null;
      this.snap = true;
    }
    const { ux, uz } = lf;
    if (lf.stage === 'drop') {
      this.wantPos.copy(lf.hold);
      this.wantLook.set(L.drain.x, L.drain.y, L.drain.z);
      return;
    }
    if (lf.stage === 'run') {
      // alongside, a little ahead, looking back at it
      this.wantPos.set(b.px - uz * 6.5 + ux * 2.5, b.py + 2.2, b.pz + ux * 6.5 + uz * 2.5);
      this.wantLook.set(b.px + ux * 0.8, b.py + 0.2, b.pz + uz * 0.8);
      this.wantFov = 48;
      return;
    }
    if (!lf.pos) {
      if (lf.stage === 'climb') {
        // at the foot of the tower, off to the side: it goes up past us
        const T = L.tower;
        lf.pos = new THREE.Vector3(T.x - ux * 6 - uz * 7, 2.4, T.z - uz * 6 + ux * 7);
      } else {
        // out from the start tray, framing the bottom of the way down into
        // it: the marble comes in from the top and drops into the tray
        const R = L.release;
        let ox = R.x, oz = R.z;
        const ol = Math.hypot(ox, oz) || 1;
        ox /= ol;
        oz /= ol;
        lf.pos = new THREE.Vector3(R.x + ox * 10 - oz * 5, R.y + 4, R.z + oz * 10 + ox * 5);
        lf.look = new THREE.Vector3(R.x, R.y + 3, R.z);
      }
    }
    this.wantPos.copy(lf.pos);
    if (lf.stage === 'tray') this.wantLook.copy(lf.look).lerp(_w.set(b.px, b.py, b.pz), b.py < lf.look.y + 2 ? 0.5 : 0);
    else this.wantLook.set(b.px, b.py + 0.2, b.pz);
    this.wantFov = 50;
  }

  _follow(dt, r) {
    const p = this._tpos(r, _w);
    const v = this.vel;
    const baseYaw = Math.atan2(v.x, v.z);
    const yaw = baseYaw + Math.PI + this.yaw;
    const d = this.dist * (r.ball.r / 0.5) ** 0.4;
    const cp = Math.cos(this.pitch);
    this.wantPos.set(p.x + Math.sin(yaw) * cp * d, p.y + Math.sin(this.pitch) * d + 0.3, p.z + Math.cos(yaw) * cp * d);
    this.wantLook.set(p.x + v.x * 1.2, p.y + 0.25, p.z + v.z * 1.2);
    this.wantFov = 52;
  }

  _pov(dt, r) {
    const p = this._tpos(r, _w);
    const v = this.vel;
    const up = r.ball.r * 0.9 + 0.12;
    this.wantPos.set(p.x - v.x * 0.35, p.y + up, p.z - v.z * 0.35);
    this.wantLook.set(p.x + v.x * 6, p.y + up * 0.6 + v.y * 6, p.z + v.z * 6);
    this.wantFov = 78;
  }

  // ---------------------------------------------------------------- tv
  _tv(dt, r, pack) {
    this.shotT += dt;
    this.cutCooldown -= dt;
    const s = this.shot;
    const p = this._tpos(r, _w);
    let stale = !s;
    if (s) {
      if (this.shotT > s.max) stale = true;
      if (s.kind === 'trackside') {
        // gone past: the marble is behind the camera or far away
        _v.set(p.x - s.pos.x, p.y - s.pos.y, p.z - s.pos.z);
        const d = _v.length();
        if (d > 22 || (this.shotT > 1.5 && d > 9 && r.progress > s.s + 4)) stale = true;
      }
      if (s.kind === 'feature' && r.feature !== s.label) stale = this.shotT > 1.2;
    }
    if (stale && this.cutCooldown <= 0) this._cut(r, pack);
    const shot = this.shot;
    if (!shot) return;
    if (shot.kind === 'trackside' || shot.kind === 'feature') {
      this.wantPos.copy(shot.pos);
      this.wantLook.set(p.x, p.y, p.z);
      const d = shot.pos.distanceTo(p);
      // zoom to keep the marble a good size
      this.wantFov = Math.max(18, Math.min(55, (Math.atan2(2.2, d) * 360) / Math.PI));
    } else if (shot.kind === 'chase') {
      const v = this.vel;
      const yaw = Math.atan2(v.x, v.z) + Math.PI + shot.side;
      this.wantPos.set(p.x + Math.sin(yaw) * shot.dist, p.y + shot.h, p.z + Math.cos(yaw) * shot.dist);
      this._overPlate(this.wantPos);
      this.wantLook.set(p.x + v.x * 2, p.y, p.z + v.z * 2);
      this.wantFov = 50;
    } else if (shot.kind === 'pack') {
      // frame the watched marble and its neighbours from behind and above
      const c = pack && pack.n > 1 ? pack.c : p;
      const v = this.vel;
      const yaw = Math.atan2(v.x, v.z) + Math.PI + shot.side;
      const rad = Math.min(3.5, pack ? pack.r : 2);
      const d = Math.min(9, Math.max(4.5, rad * 1.7 + 2.6));
      this.wantPos.set(c.x + Math.sin(yaw) * d, c.y + shot.h + rad * 0.5, c.z + Math.cos(yaw) * d);
      this._overPlate(this.wantPos);
      this.wantLook.set(c.x * 0.6 + p.x * 0.4, c.y * 0.6 + p.y * 0.4, c.z * 0.6 + p.z * 0.4);
      this.wantFov = 52;
    } else if (shot.kind === 'crane') {
      // high, looking down at the target and the marbles near it
      const c = pack && pack.n > 1 ? pack.c : p;
      this.wantPos.set(c.x + shot.ox, c.y + shot.h, c.z + shot.oz);
      this.wantLook.set(c.x, c.y, c.z);
      this.wantFov = Math.max(30, Math.min(60, (pack ? pack.r : 3) * 9));
    }
  }

  // is the straight line from a to b clear of track? (probe it like a marble)
  _clear(a, b) {
    const d = _v.subVectors(b, a);
    const L = d.length();
    const n = Math.ceil(L / 0.8);
    for (let i = 1; i < n - 1; i++) {
      const f = i / n;
      _probe.px = a.x + d.x * f;
      _probe.py = a.y + d.y * f;
      _probe.pz = a.z + d.z * f;
      _hits.n = 0;
      for (const q of this.world.piecesNear(_probe.px, _probe.py, _probe.pz)) {
        if (q.type === 'gap' || q.material === 'glass') continue;
        q.collide(_probe, _fake);
        if (_hits.n) return false;
      }
    }
    return true;
  }

  // is the marble on something you can see through (a glass tube, the
  // tumbler, a glass-walled bowl)? only then may the camera look up at it
  // from underneath
  _clearPiece(r) {
    const p = this.track.route[r.piece];
    return !!p && (p.material === 'glass' || p.glassRim === true);
  }

  _cut(r, pack) {
    const tr = this.track;
    const feat = r.feature;
    const w = { chase: 4, pack: 4, crane: 1.5, trackside: 1.2, feature: feat && feat !== 'FINISH' && (!this.shot || this.shot.label !== feat) ? 3 : 0 };
    let tot = 0;
    for (const k in w) tot += w[k];
    let x = this._rand() * tot;
    let kind = 'chase';
    for (const k in w) {
      x -= w[k];
      if (x <= 0) { kind = k; break; }
    }
    const p = this._tpos(r, _w).clone();
    const shot = { kind, label: feat, max: 5 + this._rand() * 3, pos: new THREE.Vector3(), s: r.progress, ease: 5, side: 0, dist: 5, h: 2.5, ox: 0, oz: 0 };
    if (kind === 'trackside' || kind === 'feature') {
      // a camera post ahead of the marble, off to one side and up high
      // enough to see into the channel; only if nothing blocks the view
      let ok = false;
      for (let tryN = 0; tryN < 5 && !ok; tryN++) {
        const ahead = kind === 'feature' ? 3 + this._rand() * 3 : 6 + this._rand() * 7;
        const s = Math.min(tr.length - 1, r.progress + ahead);
        tr.pointAt(s, _pt);
        const side = this._rand() < 0.5 ? -1 : 1;
        const hx = _pt.dz, hz = -_pt.dx;
        const hl = Math.hypot(hx, hz) || 1;
        const off = kind === 'feature' ? 5 + this._rand() * 2 : 3.5 + this._rand() * 2.5;
        const up = kind === 'feature' ? 5 + this._rand() * 3 : 3 + this._rand() * 3;
        shot.pos.set(_pt.x + (hx / hl) * side * off, _pt.y + up, _pt.z + (hz / hl) * side * off);
        shot.s = s;
        // a post ahead on a steep drop can end up below the marble, looking
        // up through the track (one-sided channels don't block the probe
        // from below): only when it's riding something you can see through
        if (shot.pos.y < p.y + 0.8 && !this._clearPiece(r)) continue;
        ok = this._clear(shot.pos, p) && this._clear(shot.pos, _v2.set(_pt.x, _pt.y + 0.5, _pt.z));
      }
      if (!ok) shot.kind = kind = 'pack';
      else {
        shot.ease = 50; // posts don't drift: cut straight there
        this.snap = true;
      }
    }
    if (kind === 'chase') {
      shot.side = (this._rand() - 0.5) * 0.9;
      shot.dist = 4 + this._rand() * 2.5;
      shot.h = 1.8 + this._rand() * 1.6;
      shot.ease = 3;
    } else if (kind === 'pack') {
      // behind and above the marbles around the one we're watching
      shot.side = (this._rand() - 0.5) * 1.4;
      shot.h = 2.6 + this._rand() * 2;
      shot.ease = 2.6;
    } else if (kind === 'crane') {
      const a = this._rand() * Math.PI * 2;
      shot.ox = Math.sin(a) * 4;
      shot.oz = Math.cos(a) * 4;
      shot.h = 10 + this._rand() * 5;
      shot.ease = 2.5;
    }
    this.shot = shot;
    this.shotT = 0;
    this.cutCooldown = 2.2;
  }
}

const _probe = { px: 0, py: 0, pz: 0, r: 0.35, id: -77, vx: 0, vy: 0, vz: 0 };
const _hits = { n: 0, x: 0, y: 0, z: 0 };
const _fake = {
  contact(b, nx, ny, nz, depth) {
    _hits.n++;
    _hits.x += nx * depth;
    _hits.y += ny * depth;
    _hits.z += nz * depth;
  },
};
