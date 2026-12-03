// How the knockout and the order-shakers look (track/obstacles.js): drawn
// into a TrackView (render/trackView.js), each with its moving parts on
// view.animated so they follow the physics every frame.
//
//   kickback    a red boxing glove on a coil spring, out of a hazard-striped
//               box on the glass tunnel's roof; POW! when it lands one
//   whirlpool   a turning dish painted with a swirl, a glass rim with posts
//               either side of its gap, a tall glass guard on the far side
//   seesaw      a plank on a fulcrum, tipping, a lip across its near end
//   cannon      an iron cannon on a wheeled carriage: recoil, a flash, smoke
//               and BOOM! when it fires someone
//   trampoline  a tall glass box, three bouncy pads on springs bobbing inside
import * as THREE from 'three';
import { GLASS_LAYER } from './glassPass.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);

// a comic burst: a jagged star with a word on it (cached per word)
const _bursts = new Map();
function burstTexture(word, fill = '#ffe14a', edge = '#ff2d2d') {
  const key = word + fill;
  if (_bursts.has(key)) return _bursts.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const n = 14;
  x.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 72 + ((i * 37) % 11) : 122 - ((i * 53) % 13);
    x.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
  }
  x.closePath();
  x.fillStyle = fill;
  x.fill();
  x.lineWidth = 9;
  x.strokeStyle = edge;
  x.stroke();
  x.font = `italic 900 ${word.length > 4 ? 60 : 72}px system-ui, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineWidth = 12;
  x.strokeStyle = '#1a1a1a';
  x.strokeText(word, 128, 132);
  x.fillStyle = edge;
  x.fillText(word, 128, 132);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _bursts.set(key, t);
  return t;
}

// diagonal hazard stripes
let _hazard = null;
function hazardTexture() {
  if (_hazard) return _hazard;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffd23f';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#1c1c1c';
  for (let i = -4; i < 8; i++) {
    x.beginPath();
    x.moveTo(i * 32, 0);
    x.lineTo(i * 32 + 16, 0);
    x.lineTo(i * 32 + 16 + 128, 128);
    x.lineTo(i * 32 + 128, 128);
    x.closePath();
    x.fill();
  }
  _hazard = new THREE.CanvasTexture(c);
  _hazard.colorSpace = THREE.SRGBColorSpace;
  _hazard.wrapS = _hazard.wrapT = THREE.RepeatWrapping;
  return _hazard;
}

// a swirl to paint the whirlpool's dish with (polar: u round, v out)
let _swirl = null;
function swirlTexture() {
  if (_swirl) return _swirl;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  const img = x.createImageData(512, 512);
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const dx = (i - 256) / 256,
        dy = (j - 256) / 256;
      const r = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx);
      // four arms, winding in: bright on a darker ground, so it shows
      // whatever colour the dish is
      const s = Math.sin(a * 4 + r * 9);
      const k = (j * 512 + i) * 4;
      const band = s > 0.1 ? 1 : 0;
      const v = band ? 255 : 150;
      img.data[k] = v;
      img.data[k + 1] = v;
      img.data[k + 2] = band ? 255 : 165;
      img.data[k + 3] = 255;
      if (r < 0.1) img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
    }
  x.putImageData(img, 0, 0);
  _swirl = new THREE.CanvasTexture(c);
  _swirl.colorSpace = THREE.SRGBColorSpace;
  return _swirl;
}

function sprite(map, size) {
  const m = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  s.renderOrder = 10;
  s.visible = false;
  return s;
}

// a post from a point down to the ground
function leg(view, top, r = 0.14, mat = null) {
  const h = top[1];
  if (h < 0.3) return null;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.2, h, 10), mat || view.mat('support', 0));
  m.position.set(top[0], h / 2, top[2]);
  m.castShadow = true;
  view.group.add(m);
  return m;
}

function glassy(m) {
  m.renderOrder = 2;
  m.layers.set(GLASS_LAYER);
  return m;
}

export function drawObstacle(view, p, H) {
  if (p.type === 'kickback') return kickback(view, p, H);
  if (p.type === 'whirlpool') return whirlpool(view, p, H);
  if (p.type === 'seesaw') return seesaw(view, p, H);
  if (p.type === 'cannon') return cannon(view, p, H);
  if (p.type === 'trampoline') return trampolines(view, p, H);
  return false;
}

// ---------------------------------------------------------------------------
function kickback(view, p, H) {
  const A = V3(p.A);
  const qA = new THREE.Quaternion().setFromUnitVectors(UP, A);
  // the housing the spring comes out of, through the tunnel's roof
  const housing = new THREE.Group();
  housing.position.copy(V3(p.root)).addScaledVector(A, -0.35);
  housing.quaternion.copy(qA);
  view.group.add(housing);
  const boxM = H.withCutaway(
    new THREE.MeshStandardMaterial({
      map: hazardTexture(),
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 1.0), boxM);
  box.castShadow = true;
  housing.add(box);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 1.12), H.withCutaway(new THREE.MeshStandardMaterial({ color: 0xe8202a, roughness: 0.35 })));
  lid.position.y = -0.58;
  housing.add(lid);
  // a red light on top that flashes as it punches
  const lampM = new THREE.MeshBasicMaterial({ color: 0x661010 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), lampM);
  lamp.position.y = 0.62;
  housing.add(lamp);
  // the spring and rod (unit length along y, scaled to reach the glove)
  const coil = [];
  const turns = 9;
  for (let i = 0; i <= turns * 24; i++) {
    const u = i / (turns * 24),
      a = u * turns * Math.PI * 2;
    coil.push(new THREE.Vector3(Math.cos(a) * 0.22, u, Math.sin(a) * 0.22));
  }
  const springGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), turns * 24, 0.045, 6, false);
  const spring = new THREE.Mesh(
    springGeo,
    H.withCutaway(
      new THREE.MeshStandardMaterial({
        color: 0xdfe4ea,
        roughness: 0.2,
        metalness: 1,
      }),
    ),
  );
  spring.castShadow = true;
  view.group.add(spring);
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 1, 8),
    H.withCutaway(
      new THREE.MeshStandardMaterial({
        color: 0x9aa3ad,
        roughness: 0.25,
        metalness: 1,
      }),
    ),
  );
  view.group.add(rod);
  // the glove: a fist, a thumb, a white cuff, laces
  const glove = new THREE.Group();
  view.group.add(glove);
  // (a little glow, so it reads red through a frosted glass tunnel too)
  const red = H.withCutaway(
    new THREE.MeshPhysicalMaterial({
      color: 0xff1a2a,
      emissive: 0xff1020,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      clearcoat: 0.9,
      clearcoatRoughness: 0.15,
    }),
  );
  const rg = p.rg;
  const fist = new THREE.Mesh(new THREE.SphereGeometry(rg, 28, 20), red);
  fist.scale.set(1.05, 1.18, 0.95);
  fist.position.y = 0.05;
  fist.castShadow = true;
  glove.add(fist);
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(rg * 0.26, rg * 0.55, 6, 12), red);
  thumb.position.set(rg * 0.82, -0.05, 0.1);
  thumb.rotation.z = 0.35;
  glove.add(thumb);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(rg * 0.62, rg * 0.7, rg * 0.75, 20), H.withCutaway(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })));
  cuff.position.y = -rg * 0.95;
  glove.add(cuff);
  const lace = new THREE.Mesh(new THREE.TorusGeometry(rg * 0.66, 0.035, 6, 20), H.withCutaway(new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 })));
  lace.rotation.x = Math.PI / 2;
  lace.position.y = -rg * 0.75;
  glove.add(lace);
  // POW!
  const words = ['POW!', 'BAM!', 'BOP!', 'WHAM!', 'BONK!'];
  const pows = words.map((w) => {
    const s = sprite(burstTexture(w), 2.2);
    view.group.add(s);
    return s;
  });
  let lastHit = -9,
    which = 0;
  const P = new THREE.Vector3(),
    root = V3(p.root),
    d = new THREE.Vector3();
  view.animated.push({
    update: (t) => {
      P.copy(V3(p.pos));
      glove.position.copy(P);
      glove.quaternion.copy(qA);
      d.copy(P).sub(root);
      const L = Math.max(0.05, d.length() - p.rg * 0.6);
      spring.position.copy(root);
      spring.quaternion.copy(qA);
      spring.scale.set(1, L, 1);
      rod.position.copy(root).addScaledVector(A, L / 2);
      rod.quaternion.copy(qA);
      rod.scale.set(1, L, 1);
      lampM.color.setHex(p.x > 0.02 ? 0xff2a2a : 0x661010);
      // a new hit: the next word, popping out where it landed
      if (p.hitAt > lastHit + 0.25) {
        lastHit = p.hitAt;
        which = (which + 1) % pows.length;
      }
      const age = t - lastHit;
      pows.forEach((s, i) => {
        const on = i === which && age >= 0 && age < 0.7;
        s.visible = on;
        if (!on) return;
        const k = age < 0.12 ? age / 0.12 : 1;
        const sc = 2.4 * (0.4 + 0.75 * k) * (1 - Math.max(0, age - 0.45) * 1.2);
        s.scale.set(sc, sc, 1);
        s.position
          .copy(P)
          .addScaledVector(A, 0.5)
          .add(new THREE.Vector3(0, 1.7 + age * 0.8, 0));
        s.material.opacity = age < 0.45 ? 1 : Math.max(0, 1 - (age - 0.45) / 0.25);
        s.material.rotation = 0.25 * Math.sin(i * 2.1);
      });
    },
  });
  return true;
}

// ---------------------------------------------------------------------------
function whirlpool(view, p, H) {
  const R = p.R,
    k = p.k;
  // the dish: a shallow cone, painted with a swirl, turning
  const spin = new THREE.Group();
  spin.position.set(p.cx, p.cy, p.cz);
  view.group.add(spin);
  const segA = view.track.honey ? 6 : 96,
    segR = 16;
  const pos = [],
    uv = [],
    idx = [];
  for (let j = 0; j <= segR; j++) {
    const rho = (j / segR) * R;
    for (let i = 0; i <= segA; i++) {
      const a = (i / segA) * Math.PI * 2;
      pos.push(Math.cos(a) * rho, k * (R - rho), Math.sin(a) * rho);
      uv.push(0.5 + (Math.cos(a) * rho) / (2 * R), 0.5 + (Math.sin(a) * rho) / (2 * R));
    }
  }
  for (let j = 0; j < segR; j++)
    for (let i = 0; i < segA; i++) {
      const a = j * (segA + 1) + i,
        b = a + segA + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const col = view.theme.colors[p.color % view.theme.colors.length];
  const dishM = H.withCutaway(
    new THREE.MeshPhysicalMaterial({
      color: col,
      map: swirlTexture(),
      roughness: 0.3,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    }),
  );
  const dish = new THREE.Mesh(g, dishM);
  dish.receiveShadow = true;
  spin.add(dish);
  // its thin edge and underside
  const under = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.92, 0.22, segA, 1, false), view.mat('plastic', p.color));
  under.position.y = -0.11;
  spin.add(under);
  // a hub in the middle
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), view.mat('accent', 0));
  hub.position.y = k * R;
  spin.add(hub);
  // the ribs that sweep riders round, following the cone
  const ribL = p.rib1 - p.rib0,
    ribM = view.mat('plastic', p.color + 3);
  for (let i = 0; i < p.ribs; i++) {
    const a0 = (i / p.ribs) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.y = -a0;
    spin.add(arm);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(ribL, p.ribH, p.ribT), ribM);
    const rc = (p.rib0 + p.rib1) / 2;
    rib.position.set(rc, k * (R - rc) + p.ribH / 2 - 0.02, 0);
    rib.rotation.z = -Math.atan(k);
    rib.castShadow = true;
    arm.add(rib);
    // a rounded cap along its top
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(p.ribT * 0.6, p.ribT * 0.6, ribL, 8), view.mat('accent', 0));
    cap.rotation.z = Math.PI / 2 - Math.atan(k);
    cap.position.set(rc, k * (R - rc) + p.ribH - 0.02, 0);
    arm.add(cap);
  }
  view.animated.push({ update: (t) => (spin.rotation.y = -p.w * t) });
  // the stand: a column down to the ground
  leg(view, [p.cx, p.cy - 0.2, p.cz], 0.45);
  // the fixed rim wall, open at the gap; the guard, taller, on the far side
  const theta = (a0, a1) => [Math.PI / 2 - a1, a1 - a0];
  const arcWall = (a0, a1, h, r = R + 0.06) => {
    const [ts, tl] = theta(a0, a1);
    const m = glassy(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, Math.max(6, Math.ceil(tl * 20)), 1, true, ts, tl), H.glassMat()));
    m.position.set(p.cx, p.cy + h / 2, p.cz);
    view.group.add(m);
    // a coloured rail along its top
    const rail = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, Math.max(6, Math.ceil(tl * 20)), tl), view.mat('accent', 0));
    rail.rotation.x = -Math.PI / 2;
    rail.rotation.z = a0;
    rail.position.set(p.cx, p.cy + h, p.cz);
    view.group.add(rail);
  };
  const g0 = p.gapA + p.gapHalf,
    g1 = p.gapA - p.gapHalf + Math.PI * 2;
  if (p.guardA === null) arcWall(g0, g1, p.wallH);
  else {
    // round from the gap to the guard, the guard, round to the gap
    const norm = (a) => g0 + ((((a - g0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    const q0 = norm(p.guardA - p.guardHalf),
      q1 = q0 + p.guardHalf * 2;
    if (q0 > g0 + 0.01) arcWall(g0, q0, p.wallH);
    arcWall(q0, Math.min(q1, g1), p.guardH);
    if (q1 < g1 - 0.01) arcWall(q1, g1, p.wallH);
  }
  // posts either side of the gap, so it reads from anywhere
  for (const a of [p.gapA - p.gapHalf, p.gapA + p.gapHalf]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, p.wallH + 0.5, 12), view.mat('accent', 0));
    post.position.set(p.cx + Math.cos(a) * (R + 0.06), p.cy + (p.wallH + 0.5) / 2, p.cz + Math.sin(a) * (R + 0.06));
    post.castShadow = true;
    view.group.add(post);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffe14d,
        emissiveIntensity: 0.6,
      }),
    );
    cap.position.set(post.position.x, p.cy + p.wallH + 0.55, post.position.z);
    view.group.add(cap);
  }
  return true;
}

// ---------------------------------------------------------------------------
function seesaw(view, p, H) {
  const T0 = V3(p.T0),
    B0 = V3(p.B0),
    N0 = V3(p.N0);
  const frame = new THREE.Group();
  frame.position.copy(V3(p.P));
  frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(T0, B0, N0));
  view.group.add(frame);
  const tip = new THREE.Group();
  frame.add(tip);
  // the plank: the profile along local x, from -half to +half
  const fr = (a) => ({
    p: [a, 0, 0],
    t: [1, 0, 0],
    n: [0, 0, 1],
    b: [0, 1, 0],
  });
  const path = H.Path.fromFrames([fr(-p.half), fr(-p.half / 3), fr(p.half / 3), fr(p.half)]);
  const g = H.channelGeometry({ path, profile: p.prof, len: path.len });
  const plank = new THREE.Mesh(g, view.mat('plastic', p.color));
  plank.castShadow = true;
  plank.receiveShadow = true;
  tip.add(plank);
  // the lip across the near end, hazard-striped
  const lipM = H.withCutaway(new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.45 }));
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.16, p.lipH, p.prof.w + 0.1), lipM);
  lip.position.set(-p.half - 0.08, p.lipH / 2, 0);
  lip.castShadow = true;
  tip.add(lip);
  // arrows painted along the floor, so which way it tips reads at a glance
  for (const a of [-p.half * 0.5, 0, p.half * 0.5]) {
    const ar = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 3), view.mat('accent', 0));
    ar.rotation.z = -Math.PI / 2;
    ar.scale.set(1, 1, 0.12);
    ar.position.set(a, 0.08, 0);
    ar.rotation.x = Math.PI / 2;
    tip.add(ar);
  }
  // the axle, and the fulcrum under it: a big triangle on a post
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, p.prof.w + 0.9, 14), view.mat('accent', 0));
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0, -0.3, 0);
  frame.add(axle);
  const tri = new THREE.Shape();
  tri.moveTo(0, -0.3);
  tri.lineTo(-1.2, -2.4);
  tri.lineTo(1.2, -2.4);
  tri.closePath();
  const fulG = new THREE.ExtrudeGeometry(tri, {
    depth: 0.5,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 2,
  });
  fulG.translate(0, 0, -0.25);
  for (const z of [-(p.prof.w / 2 + 0.3), p.prof.w / 2 + 0.3]) {
    const ful = new THREE.Mesh(fulG, view.mat('support', 0));
    ful.position.z = z;
    ful.castShadow = true;
    frame.add(ful);
  }
  const base = [p.P[0], p.P[1] - 2.45, p.P[2]];
  leg(view, base, 0.3);
  view.animated.push({ update: () => (tip.rotation.z = p.theta) });
  return true;
}

// ---------------------------------------------------------------------------
function cannon(view, p, H) {
  const D = V3(p.D),
    Bn = V3(p.Bn);
  // local x across, y up the barrel, z its "up": (N, D, Bn) is right-handed
  const N = new THREE.Vector3().crossVectors(D, Bn).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, D, Bn));
  const axis = V3(p.axis);
  const L0 = p.hopperLen ?? 2.2,
    Lb = p.barrelLen ?? 2.4;
  // the barrel: iron, banded in brass, round the hidden tube; it recoils
  const gun = new THREE.Group();
  view.group.add(gun);
  const iron = H.withCutaway(
    new THREE.MeshStandardMaterial({
      color: 0x2b3038,
      roughness: 0.38,
      metalness: 0.75,
    }),
  );
  const brass = H.withCutaway(
    new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.3,
      metalness: 1,
    }),
  );
  const Ro = p.R + 0.34;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(Ro * 0.86, Ro, Lb + 0.4, 28, 1, true), iron);
  body.position.y = L0 + Lb / 2 - 0.2;
  body.castShadow = true;
  gun.add(body);
  // the muzzle: a flared lip
  const lipG = new THREE.LatheGeometry(
    [new THREE.Vector2(p.R + 0.02, 0), new THREE.Vector2(Ro * 0.98, 0), new THREE.Vector2(Ro * 1.12, 0.22), new THREE.Vector2(Ro * 1.05, 0.42), new THREE.Vector2(p.R + 0.02, 0.42)],
    28,
  );
  const lip = new THREE.Mesh(lipG, iron);
  lip.position.y = L0 + Lb - 0.12;
  gun.add(lip);
  for (const y of [L0 + 0.15, L0 + Lb * 0.45, L0 + Lb - 0.28]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(Ro * (1 - (0.14 * (y - L0)) / Lb) + 0.02, 0.09, 8, 28), brass);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    gun.add(band);
  }
  // trunnions: the pegs it pivots on, either side
  const trun = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, Ro * 2 + 0.7, 12), brass);
  trun.rotation.z = Math.PI / 2;
  trun.position.y = L0 + 0.35;
  gun.add(trun);
  // the breech: a tall iron plate behind the loading tray (nothing gets out
  // the back), with a brass knob
  const z0 = -p.R - 0.25,
    z1 = (p.breechH ?? 3.2) - p.R;
  const block = new THREE.Mesh(new THREE.BoxGeometry(p.R * 2 + 0.7, 0.3, z1 - z0), iron);
  block.position.set(0, -0.2, (z0 + z1) / 2);
  block.castShadow = true;
  gun.add(block);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), brass);
  knob.position.set(0, -0.5, 0);
  gun.add(knob);
  // the plunger: a disc across the tray at the breech
  const plunger = new THREE.Mesh(new THREE.CylinderGeometry(p.R * 0.92, p.R * 0.92, 0.16, 24), brass);
  view.group.add(plunger);
  const prod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8), brass);
  view.group.add(prod);
  // the carriage: a wooden cradle with two big spoked wheels
  const wood = H.withCutaway(new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.7 }));
  const pivot = axis.clone().addScaledVector(D, L0 + 0.35);
  const groundUnder = new THREE.Vector3(pivot.x, pivot.y - Ro - 1.0, pivot.z);
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 2.6), wood);
    cheek.position
      .copy(pivot)
      .addScaledVector(N, s * (Ro + 0.25))
      .add(new THREE.Vector3(0, -0.65, 0));
    const hd = new THREE.Vector3(D.x, 0, D.z).normalize();
    cheek.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hd);
    cheek.castShadow = true;
    view.group.add(cheek);
    const wheel = new THREE.Group();
    wheel.position
      .copy(groundUnder)
      .addScaledVector(N, s * (Ro + 0.55))
      .add(new THREE.Vector3(0, 0.3, 0))
      .addScaledVector(hd, -0.2);
    wheel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), N);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.11, 8, 24), wood);
    wheel.add(rim);
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 6, 24), iron);
    wheel.add(tyre);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), wood);
      sp.rotation.z = (i / 6) * Math.PI;
      wheel.add(sp);
    }
    const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 10), brass);
    hubM.rotation.x = Math.PI / 2;
    wheel.add(hubM);
    view.group.add(wheel);
  }
  const plat = new THREE.Mesh(new THREE.BoxGeometry(Ro * 2 + 1.6, 0.25, 3.2), wood);
  const hd = new THREE.Vector3(D.x, 0, D.z).normalize();
  plat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hd);
  plat.position.copy(groundUnder).add(new THREE.Vector3(0, -0.55, 0));
  plat.castShadow = true;
  view.group.add(plat);
  leg(view, [plat.position.x, plat.position.y - 0.1, plat.position.z], 0.35);
  // flash, smoke, BOOM!
  const flashM = new THREE.MeshBasicMaterial({
    color: 0xffc23a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10), flashM);
  flash.visible = false;
  view.group.add(flash);
  const puffs = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 12, 8),
      new THREE.MeshStandardMaterial({
        color: 0xd8d8d8,
        roughness: 1,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    m.visible = false;
    view.group.add(m);
    puffs.push({
      m,
      dir: new THREE.Vector3(Math.sin(i * 2.4) * 0.6, 0.5 + (i % 3) * 0.25, Math.cos(i * 1.7) * 0.6),
    });
  }
  const boom = sprite(burstTexture('BOOM!', '#ffe14a', '#ff6a1a'), 3.2);
  view.group.add(boom);
  const muzzle = axis.clone().addScaledVector(D, L0 + Lb + 0.3);
  const tmp = new THREE.Vector3();
  view.animated.push({
    update: (t) => {
      const age = t - (p.shotAt ?? -9);
      // recoil: kicks back, eases home
      const rec = age >= 0 && age < 0.6 ? 0.35 * Math.exp(-age * 7) * Math.min(1, age * 40) : 0;
      gun.position.copy(axis).addScaledVector(D, -rec);
      gun.quaternion.copy(q);
      plunger.position.copy(axis).addScaledVector(D, p.s + 0.08);
      plunger.quaternion.copy(q);
      prod.position.copy(axis).addScaledVector(D, (p.s - 0.9) / 2);
      prod.quaternion.copy(q);
      prod.scale.set(1, Math.max(0.05, p.s + 0.9), 1);
      const on = age >= 0 && age < 1.6;
      flash.visible = on && age < 0.14;
      if (flash.visible) {
        flash.position.copy(muzzle).addScaledVector(D, 0.4 + age * 6);
        flash.scale.setScalar(0.6 + age * 9);
        flashM.opacity = 0.9 * (1 - age / 0.14);
      }
      puffs.forEach((pf, i) => {
        const a = age - i * 0.03;
        pf.m.visible = on && a > 0;
        if (!pf.m.visible) return;
        tmp
          .copy(muzzle)
          .addScaledVector(D, 0.6 + Math.min(1.2, a * 3))
          .addScaledVector(pf.dir, a * 1.3);
        pf.m.position.copy(tmp);
        pf.m.scale.setScalar(0.5 + a * 1.6);
        pf.m.material.opacity = Math.max(0, 0.55 * (1 - a / 1.5));
      });
      boom.visible = on && age < 0.8;
      if (boom.visible) {
        const sc = 3.4 * Math.min(1, age / 0.1) * (1 - Math.max(0, age - 0.55) * 1.5);
        boom.scale.set(sc, sc, 1);
        boom.position
          .copy(muzzle)
          .addScaledVector(D, 1.6)
          .add(new THREE.Vector3(0, 1.4 + age, 0));
        boom.material.opacity = age < 0.55 ? 1 : Math.max(0, 1 - (age - 0.55) / 0.25);
      }
    },
  });
  return true;
}

// ---------------------------------------------------------------------------
function trampolines(view, p, H) {
  const T = V3(p.T),
    N = V3(p.N);
  const box = new THREE.Group();
  box.position.copy(V3(p.O));
  // local: x along T (0..L), y up, z across (N = T x up, so right-handed)
  box.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(T, UP, N));
  view.group.add(box);
  const L = p.L,
    W = p.W,
    Ht = p.H;
  const fy = (a) => p.floorY(a);
  const gm = H.glassMat();
  // the glass: sides, a roof, the back wall round its window, the front
  // wall round the way out
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, fy(0));
    sh.lineTo(L, fy(L));
    sh.lineTo(L, Ht);
    sh.lineTo(0, Ht);
    sh.closePath();
    const m = glassy(new THREE.Mesh(new THREE.ShapeGeometry(sh), gm));
    m.position.z = s * (W / 2);
    box.add(m);
  }
  const roof = glassy(new THREE.Mesh(new THREE.PlaneGeometry(L, W), gm));
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(L / 2, Ht, 0);
  box.add(roof);
  const wall = (a, y0, holeY0, holeY1, holeHalf) => {
    const sh = new THREE.Shape();
    sh.moveTo(-W / 2, y0);
    sh.lineTo(W / 2, y0);
    sh.lineTo(W / 2, Ht);
    sh.lineTo(-W / 2, Ht);
    sh.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-holeHalf, holeY0);
    hole.lineTo(-holeHalf, holeY1);
    hole.lineTo(holeHalf, holeY1);
    hole.lineTo(holeHalf, holeY0);
    hole.closePath();
    sh.holes.push(hole);
    const m = glassy(new THREE.Mesh(new THREE.ShapeGeometry(sh), gm));
    m.rotation.y = Math.PI / 2;
    m.position.x = a;
    box.add(m);
    // a coloured frame round the opening
    const fm = view.mat('accent', 0);
    for (const [w, h, x, y] of [
      [holeHalf * 2 + 0.2, 0.1, 0, holeY1],
      [0.1, holeY1 - holeY0, -holeHalf, (holeY0 + holeY1) / 2],
      [0.1, holeY1 - holeY0, holeHalf, (holeY0 + holeY1) / 2],
    ]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, w), fm);
      bar.position.set(a, y, x);
      box.add(bar);
    }
  };
  wall(0, fy(0), p.win[0], p.win[1], p.win[2]);
  wall(L, fy(L), fy(L) - 0.01, fy(L) + p.exitH, p.exitW / 2);
  // the baffle hanging from the roof (if any), a coloured bar along its
  // bottom edge
  if (p.baf) {
    const [ba, by] = p.baf;
    const baffle = glassy(new THREE.Mesh(new THREE.PlaneGeometry(W, Ht - by), gm));
    baffle.rotation.y = Math.PI / 2;
    baffle.position.set(ba, (Ht + by) / 2, 0);
    box.add(baffle);
    const bbar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, W, 8), view.mat('accent', 0));
    bbar.rotation.x = Math.PI / 2;
    bbar.position.set(ba, by, 0);
    box.add(bbar);
  }
  // the sloping floor
  const flG = new THREE.BoxGeometry(Math.hypot(L, fy(L)), 0.2, W);
  const fl = new THREE.Mesh(flG, view.mat('plastic', p.color));
  fl.rotation.z = Math.atan2(fy(L), L);
  fl.position.set(L / 2, fy(L) / 2 - 0.1, 0);
  fl.receiveShadow = true;
  box.add(fl);
  // edges: coloured bars along the box's frame
  const em = view.mat('plastic', p.color + 3);
  const edge = (a0, y0, a1, y1, z) => {
    const len = Math.hypot(a1 - a0, y1 - y0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 8), em);
    m.position.set((a0 + a1) / 2, (y0 + y1) / 2, z);
    m.rotation.z = -Math.atan2(a1 - a0, y1 - y0);
    box.add(m);
  };
  for (const z of [-W / 2, W / 2]) {
    edge(0, fy(0), 0, Ht, z);
    edge(L, fy(L), L, Ht, z);
    edge(0, Ht, L, Ht, z);
    edge(0, fy(0), L, fy(L), z);
  }
  // legs to the ground at the corners
  for (const a of [0.2, L - 0.2])
    for (const s of [-1, 1]) {
      const w = p._world(a, s * (W / 2 - 0.2), fy(a) - 0.2);
      leg(view, w, 0.13);
    }
  // the pads: a coloured rim round a dark springy mat, on four springs
  const pads = p.pads.map((pd, i) => {
    const g = new THREE.Group();
    view.group.add(g);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(T, V3(pd.n), new THREE.Vector3().crossVectors(T, V3(pd.n)).normalize()));
    g.quaternion.copy(q);
    const rimM = view.mat('plastic', p.color + 1 + i);
    const th = p.padT;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(pd.half[0] * 2, th, pd.half[1] * 2), rimM);
    rim.position.y = -th / 2;
    rim.castShadow = true;
    g.add(rim);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(pd.half[0] * 2 - 0.36, 0.04, pd.half[1] * 2 - 0.36), H.withCutaway(new THREE.MeshStandardMaterial({ color: 0x1e2230, roughness: 0.6 })));
    mat.position.y = 0.005;
    g.add(mat);
    // a bullseye on the mat
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 24), view.mat('accent', 0));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);
    // springs: a coil from under each corner down 1.2
    const coil = [];
    for (let k = 0; k <= 6 * 20; k++) {
      const u = k / 120,
        a = u * 6 * Math.PI * 2;
      coil.push(new THREE.Vector3(Math.cos(a) * 0.13, -u, Math.sin(a) * 0.13));
    }
    const sg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 120, 0.03, 5, false);
    const springs = [];
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const s = new THREE.Mesh(
        sg,
        H.withCutaway(
          new THREE.MeshStandardMaterial({
            color: 0xdfe4ea,
            roughness: 0.2,
            metalness: 1,
          }),
        ),
      );
      s.position.set(sx * (pd.half[0] - 0.3), -th, sz * (pd.half[1] - 0.3));
      // (where along the box it stands: its foot is on the sloping floor there)
      s.userData.a = pd.a + sx * (pd.half[0] - 0.3);
      g.add(s);
      springs.push(s);
    }
    return { g, pd, springs };
  });
  view.animated.push({
    update: () => {
      for (const { g, pd, springs } of pads) {
        g.position.set(pd.c[0], pd.c[1], pd.c[2]);
        // springs reach down to the sloping floor, stretching as it bobs
        // (they hang along the pad's tilt, 14 degrees off upright)
        for (const s of springs) s.scale.y = Math.max(0.3, (pd.c[1] - p.padT - (p.O[1] + p.floorY(s.userData.a))) / 0.97);
      }
    },
  });
  return true;
}
