// A race, start to finish: fly-over intro, the grid, countdown, the race
// with the broadcast overlay and cameras, the finish.

import * as THREE from 'three';
import { Environment, SCENES } from '../render/env.js';
import { defaultScene } from '../scenes.js';
import { Scenery } from '../render/scenery.js';
import { themeFor } from '../render/themes.js';
import { LENGTHS } from '../track/generator.js';
import { World } from '../physics/world.js';
import { generateTrack } from '../track/generator.js';
import { TrackView, CUT } from '../render/trackView.js';
import { TrackBuild } from '../render/trackBuild.js';
import { updateCaustics, clearCaustics, withCaustics } from '../render/caustics.js';
import { Trails } from '../render/trails.js';
import { RescueDrones } from '../render/drone.js';
import { Soot } from '../render/soot.js';
import { MARBLE_SIDE, SURFACES, surfaceOf, toneOf } from '../materials/matrix.js';
import { MATERIAL_VOICE } from '../audio/sfx.js';
import { Post } from '../render/post.js';
import { GlassPass } from '../render/glassPass.js';
import { MarbleView } from '../render/marbleView.js';
import { Race } from '../race/race.js';
import { Director } from '../race/director.js';
import { Hud, prettyFeature } from '../ui/hud.js';
import { RNG } from '../rng.js';
import { ordinal, h } from '../ui/dom.js';

const SAY_FEATURE = {
  'THE SPIRAL': 'Down the spiral!',
  'THE FUNNEL': 'Into the funnel!',
  'LOOP-THE-LOOP': 'Loop the loop!',
  'BIG AIR': 'Big jump coming up!',
  PLINKO: 'Plinko time!',
  'THE DROP': 'Watch out for the drop!',
  'PINBALL ALLEY': 'Pinball alley!',
  WINDMILLS: 'Through the windmills!',
  'BOOST STRIP': 'Boost!',
  'THE TUMBLER': 'Into the tumbler!',
  'THE RAILS': 'Onto the rails!',
  'RED LIGHT': 'Red light ahead!',
  'WRECKING BALLS': 'Look out, wrecking balls!',
  'THE KNOCKOUT': 'Watch out for the boxing glove!',
  'THE CANNON': 'Into the cannon! Ready, aim, boom!',
  'THE WHIRLPOOL': 'Round and round the whirlpool!',
  'THE SEESAW': 'Wait for the seesaw!',
  'THE TRAMPOLINES': 'Boing! Trampolines!',
};

export class RaceStage {
  constructor(game, cfg) {
    this.game = game;
    this.app = game.app;
    this.cfg = cfg;
    const app = this.app;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, app.width / app.height, 0.05, 2500);
    const rng = new RNG('look:' + cfg.seed);
    // (how long each part of building a race takes: game.raceStage.timings)
    const T0 = performance.now();
    this.timings = {};
    const tm = (k) => (this.timings[k] = Math.round(performance.now() - T0));
    // where: the chosen scene, or the track's own
    this.sceneKind = cfg.scene && SCENES[cfg.scene] ? cfg.scene : defaultScene(cfg.seed);
    const sc = SCENES[this.sceneKind];
    const sky = cfg.sky || sc.sky || rng.weighted(sc.skies);
    this.env = new Environment(app.renderer, this.scene, sky);
    this.world = new World();
    tm('env');
    this.track = generateTrack(this.world, cfg.seed, { racers: cfg.defs.length, length: cfg.length || 'medium', scene: cfg.trackScene || undefined, honey: !!cfg.honey });
    tm('track');
    this.laps = cfg.laps || 1;
    // what the course is made of: the chosen theme, or the scene's own
    this.theme = themeFor(cfg.theme, this.sceneKind);
    // the draw: shuffle grid positions. The race comes first: it fits the
    // start plate's pockets to the marbles, which the track view then shows
    const order = cfg.defs.map((_, i) => i);
    const drawRng = new RNG('draw:' + cfg.seed + ':' + Date.now());
    drawRng.shuffle(order);
    this.race = new Race(this.world, this.track, cfg.defs, { gridOrder: order, onEvent: (e) => this.onEvent(e), laps: this.laps });
    tm('race');
    this.trackView = new TrackView(this.scene, this.track, this.world, this.env, { laps: this.laps, theme: this.theme });
    tm('trackView');
    // props stand past the course and the lap lift's tower (Rmax + 5)
    this.scenery = new Scenery(this.scene, this.sceneKind, cfg.seed, (LENGTHS[cfg.length || 'medium'] || LENGTHS.medium).Rmax + 11);
    this.glass = new GlassPass(app.renderer, 0.5);
    GlassPass.prepCamera(this.camera);
    GlassPass.prepSun(this.env.sun);

    tm('scenery');
    clearCaustics();
    this.drones = new RescueDrones(this.scene);
    // the volcano's soot along the channels, for marbles to puff aside
    this.soot = this.sceneKind === 'volcano' ? new Soot(this.scene, this.track) : null;
    if (this.soot) {
      this.soot.onPuff = (b, n) => {
        const ear = this._ear();
        const dx = b.px - ear.pos.x, dy = b.py - ear.pos.y, dz = b.pz - ear.pos.z;
        const d = Math.hypot(dx, dy, dz);
        const near = 1 / (1 + (d / 9) * (d / 9));
        const pan = d > 0.01 ? ((dx * ear.right.x + dy * ear.right.y + dz * ear.right.z) / d) * 0.8 : 0;
        this.game.sound.puff(near * Math.min(1, n / 8), pan);
      };
    }
    this.views = this.race.racers.map((r) => {
      const v = new MarbleView(r.def, this.env);
      v.setRadius(r.ball.r);
      v.racer = r;
      this.scene.add(v.object);
      return v;
    });
    tm('marbles');
    this.mine = cfg.mine || new Set();
    // what the sound needs to know: each marble's material, and what each
    // piece is made of as you see it (the theme's glass and metal pieces)
    const matById = new Map(this.race.racers.map((r) => [r.ball.id, r.def.material || (r.def.type === 'bricks' ? 'brick' : 'glass')]));
    this.soundInfo = {
      mat: (ball) => matById.get(ball.id) || 'glass',
      // in slime this step or the last (knocks there are smothered)
      goo: (ball) => this.world.t - ball.goo < 0.02,
      surface: (piece, kind) => {
        if (kind === 4) return 'glass';
        if (kind === 3) return 'metal';
        if (piece.profile && piece.profile.kind === 'rails') return 'metal';
        // the surface as the ear meets it (materials/matrix.js): its bed
        const look = piece.type === 'channel' || piece.type === 'revolution' ? this.trackView.styleOf(piece) : 'plastic';
        return SURFACES[surfaceOf(look, this.theme, piece.color ?? 0)].bed;
      },
    };
    this.director = new Director(this.camera, app.canvas, this.track, this.world);
    this.paused = false;
    this.cutCheck = 0;
    this.cutAmt = 0;
    this.blocked = false;
    this.hud = new Hud(game, this.race, {
      mine: this.mine,
      camera: game.store.settings.camera || 'tv',
      ownerOf: (def) => cfg.owners?.get(def.id),
      onFocus: (r) => this.focusOn(r, true),
      onCamera: (m) => this.setCamera(m),
      onSpeed: () => this.cycleSpeed(),
      onSound: () => this.toggleSound(),
      onPause: (p) => this.setPaused(p),
      onQuit: () => cfg.onQuit && cfg.onQuit(),
    });
    this.speed = 1;
    this.acc = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.lastLead = -10;
    this.lastFeatureSay = -10;
    this.saidFeatures = new Set();
    this.shadowI = 0;
    this.doneT = 0;
    this.userFocused = false;
    this.focusOn(this.defaultFocus(), false);
    this.setCamera(game.store.settings.camera || 'tv', false);
    // the track builds itself first (render/trackBuild.js), then the fly-over
    this.building = !!cfg.build;
    if (this.building) this.phase = 'build';
    else this.director.startIntro(cfg.introDur ?? 6.5);
    game.sound.unlock();
    this._raycast = new THREE.Raycaster();
    // every marble's program compiles in the background before the first
    // frame: compiling a dozen at once on the main thread freezes the page,
    // and a long enough freeze makes the browser reset the GPU
    this.ready = false;
    this.disposed = false;
    if (!cfg.quiet) game.showScreen(h('div', { class: 'screen' }, h('div', { class: 'building plastic green panel' }, h('h2', null, this.building ? 'Getting the workshop ready' : 'Marbles to the start line'), h('div', { class: 'lane' }, h('div', { class: 'fill', style: { width: '100%' } }), h('div', { class: 'roll' })))));
    tm('built');
    this.prepare().then(() => {
      tm('compiled');
      this.begin();
    });
  }

  async prepare() {
    const r = this.app.renderer;
    try {
      const done = r.compileAsync(this.scene, this.camera);
      await Promise.race([done, new Promise((res) => setTimeout(res, 15000))]);
    } catch (e) {
      console.warn('race: precompile failed', e);
    }
  }

  async begin() {
    if (this.disposed) return;
    const { cfg } = this;
    this.ready = true;
    // (swapped in behind a loading splash: it's drawn there first - see
    // warmUp - and the show starts once that's done)
    if (cfg.onReady) await cfg.onReady(this);
    if (this.disposed) return;
    if (this.building) return this._startBuild();
    this._welcome();
  }

  // Everything showing and nothing culled, for a few frames behind the
  // splash: every piece's and marble's buffers, textures and shadow
  // programs go up to the GPU then. (The build hides it all and shows it
  // piece by piece; each one's first frame hitched otherwise, the marbles
  // all at once as the track turned solid.) Returns the undo.
  warmUp() {
    const culled = [];
    this.scene.traverse((o) => {
      if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    const hidden = this.views.filter((v) => !v.object.visible);
    for (const v of hidden) v.object.visible = true;
    return () => {
      for (const o of culled) o.frustumCulled = true;
      for (const v of hidden) v.object.visible = false;
    };
  }

  // the track builds in front of you: a status line while it does
  _startBuild() {
    const { game, cfg } = this;
    const status = h('div', { class: 'build-status' });
    // (a brand-new track tested before it's shown already has its name)
    const title = h('div', { class: 'build-title' }, cfg.ownerName ? `${cfg.ownerName}'s new track` : cfg.build.mode === 'search' && !(cfg.build.validated ?? true) ? 'A brand-new track' : this.track.name);
    game.showScreen(h('div', { class: 'screen build-screen' }, h('div', { class: 'build-card' }, title, status)));
    const snd = game.sound;
    for (const v of this.views) v.object.visible = false;
    this.build = new TrackBuild(this.trackView, this.track, {
      mode: cfg.build.mode,
      fast: cfg.build.fast,
      validated: cfg.build.validated ?? true,
      // (behind a loading splash: it waits, everything hidden, until that
      // starts to fade)
      hold: !!cfg.revealed,
      onStatus: (t) => {
        status.textContent = t;
        status.classList.toggle('on', !!t);
      },
      sound: {
        blip: (f) => snd.holoBlip && snd.holoBlip(f),
        lock: (f) => snd.holoLock && snd.holoLock(f),
        sweep: (d) => snd.materialize && snd.materialize(d),
        glitch: () => snd.holoGlitch && snd.holoGlitch(),
      },
    });
    this.camera.position.copy(this.build.camPos);
    if (cfg.revealed) cfg.revealed.then(() => this.build && this.build.release());
  }

  // the test run passed / failed (a brand-new track)
  buildPass() {
    if (this.build) this.build.pass();
    else if (this.cfg.build) this.cfg.build.validated = true;
  }

  buildFail(onGone) {
    if (this.build && !this.build.done) this.build.fail(onGone);
    else onGone();
  }

  _welcome() {
    const { game, cfg } = this;
    game.showScreen(this.hud.root);
    this.hud.showIntro(this.track.name, cfg.ownerName);
    const where = { beach: ' at the beach', snow: ' in the snow', space: ' in outer space', candy: ' in Candy Land', desert: ' in the desert', volcano: ' at the volcano' }[this.sceneKind] || '';
    game.announcer.say(cfg.ownerName ? `Welcome to ${this.track.name}${where}! ${cfg.ownerName}'s very own track!` : `Welcome to ${this.track.name}${where}!`, 2);
  }

  defaultFocus() {
    const mine = this.race.racers.filter((r) => this.mine.has(r.def.id));
    if (!mine.length) return this.race.leader || this.race.racers[0];
    mine.sort((a, b) => a.place - b.place);
    return mine[0];
  }

  focusOn(r, byUser) {
    if (!r) return;
    if (byUser) this.userFocused = true;
    this.focus = r;
    this.director.setTarget(r);
    this.hud.setFocus(r);
  }

  setCamera(m, save = true) {
    this.director.setMode(m);
    this.hud.setCamera(m);
    if (save) this.game.store.setSetting('camera', m);
  }

  setPaused(p) {
    this.paused = p;
    this.hud.setPaused(p);
    if (p) this.game.sound.silenceRoll();
  }

  cycleSpeed() {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 0.5 : 1;
    this.hud.setSpeed(this.speed);
  }

  toggleSound() {
    const on = !this.game.sound.on;
    this.game.setSound(on);
    this.hud.setSound(on);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.post) this.post.setSize(w, h);
    this._hudT = 0;
  }

  // The camera aims at the middle of the part of the screen the broadcast
  // graphics leave clear - below the bug and the camera buttons, above the
  // lower third and the strip, right of the standings when they're tall -
  // rather than at the middle of the whole screen, where they'd cover what
  // it's showing. Measured a couple of times a second; eased.
  _hudFrame(dt) {
    const W = innerWidth, H = innerHeight;
    this._hudT = (this._hudT ?? 0) - dt;
    if (this._hudT <= 0 && this.hud && this.hud.root && this.hud.root.isConnected) {
      this._hudT = 0.5;
      const R = (el) => (el && el.isConnected && el.offsetParent !== null ? el.getBoundingClientRect() : null);
      let y0 = 0, y1 = H, x0 = 0;
      for (const el of [this.hud.bug, this.hud.cams, this.hud.pauseBtn]) {
        const r = R(el);
        if (r && r.height > 0 && r.bottom < H * 0.3) y0 = Math.max(y0, r.bottom);
      }
      for (const el of [this.hud.lower, this.hud.strip]) {
        const r = R(el);
        if (r && r.height > 0 && r.top > H * 0.5) y1 = Math.min(y1, r.top);
      }
      const tw = R(this.hud.tower);
      if (tw && tw.height > 0.35 * (y1 - y0)) x0 = tw.right;
      // (never more than a fifth of the screen off centre)
      this._hudWant = [Math.max(-W * 0.2, Math.min(W * 0.2, (x0 + W) / 2 - W / 2)), Math.max(-H * 0.2, Math.min(H * 0.2, (y0 + y1) / 2 - H / 2))];
    }
    const want = this.phase === 'race' || this.phase === 'done' ? this._hudWant || [0, 0] : [0, 0];
    const cur = this._hudCur || (this._hudCur = [0, 0]);
    const k = 1 - Math.exp(-dt * 2);
    cur[0] += (want[0] - cur[0]) * k;
    cur[1] += (want[1] - cur[1]) * k;
    const cam = this.camera;
    if (Math.abs(cur[0]) < 0.5 && Math.abs(cur[1]) < 0.5) {
      if (cam.view && cam.view.enabled) cam.clearViewOffset();
    } else if (!cam.view || !cam.view.enabled || Math.abs(cam.view.offsetX + cur[0]) > 0.25 || Math.abs(cam.view.offsetY + cur[1]) > 0.25 || cam.view.fullWidth !== W || cam.view.fullHeight !== H) {
      cam.setViewOffset(W, H, -cur[0], -cur[1], W, H);
    }
  }

  _cart(r) {
    const col = new THREE.Color(r.def.colors?.[0] || '#ffd23f');
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r.ball.r * 1.05, r.ball.r * 0.85, 0.16, 20), withCaustics(new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 })));
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  // ------------------------------------------------------------ events
  onEvent(e) {
    const g = this.game;
    const name = (r) => escapeHtml(r.name);
    if (e.type === 'countdown') {
      this.hud.countdown(e.n);
      g.sound.beep(false);
    } else if (e.type === 'go') {
      this.hud.countdown(0);
      g.sound.beep(true);
      if (this.track.gate) { const f = this.track.gate.f; this._soundAt('clunk', f.px, f.py, f.pz, 1); }
      g.sound.cheer(0.8, 2.5);
      g.announcer.say("And they're off!", 2);
    } else if (e.type === 'lead') {
      if (this.race.t - this.lastLead > 4 && this.race.t > 3) {
        this.lastLead = this.race.t;
        this.hud.callout(`New leader: <b>${name(e.racer)}</b>`);
        g.announcer.say(`${e.racer.name} takes the lead!`);
      }
    } else if (e.type === 'finish') {
      const mine = this.mine.has(e.racer.def.id);
      if (e.place === 1) {
        this.hud.callout(`<b>${name(e.racer)}</b> wins!`);
        g.sound.fanfare();
        g.sound.cheer(1.2, 3.5);
        g.announcer.say(`${e.racer.name} wins it!`, 2);
      } else if (mine) {
        const [n, s] = ordinal(e.place);
        this.hud.callout(`<b>${name(e.racer)}</b> finishes ${n}${s}!`);
        g.sound.cheer(0.7, 1.8);
        g.announcer.say(`${e.racer.name} finishes ${n}${s}!`, e.place <= 3 ? 2 : 1);
      }
      // follow my next marble still racing
      if (this.focus === e.racer && !this.userFocused) {
        const next = this.race.racers.filter((r) => !r.finished && this.mine.has(r.def.id)).sort((a, b) => a.place - b.place)[0];
        if (next) setTimeout(() => this.focusOn(next, false), 1800);
      }
    } else if (e.type === 'air') {
      if (e.racer === this.focus) {
        this.hud.callout(`Big air! <b>${e.time.toFixed(1)}s</b>`);
        g.sound.cheer(0.5, 1.2);
      }
    } else if (e.type === 'rescue') {
      if (this.mine.has(e.racer.def.id) || e.racer === this.focus) {
        this.hud.callout(`Rescue drone for <b>${name(e.racer)}</b>`);
        g.sound.whoosh();
      }
    } else if (e.type === 'door') {
      const f = e.gate.f;
      this._soundAt('clunk', f.px, f.py, f.pz, e.up ? 0.5 : 0.8, e.up ? 1.25 : 1);
    } else if (e.type === 'lift') {
      const dr = this.track.lift.drain;
      this._soundAt('gulp', dr.x, dr.y, dr.z, 0.8);
    } else if (e.type === 'lap') {
      // over the line with laps to go
      const mine = this.mine.has(e.racer.def.id);
      const words = ['', 'one', 'two', 'three'];
      if (e.place === 1) {
        this.hud.callout(`Lap ${e.lap} done! <b>${name(e.racer)}</b> leads`);
        g.sound.cheer(0.6, 1.5);
        g.announcer.say(`Lap ${words[e.lap] || e.lap} done, and ${e.racer.name} leads! Up the lift they go!`, 2);
      } else if (mine) {
        const [n, suf] = ordinal(e.place);
        this.hud.callout(`<b>${name(e.racer)}</b> is ${n}${suf} after lap ${e.lap}`);
      }
    } else if (e.type === 'relaunch') {
      // the first marble back on the course starts the next lap
      if (!this.relaunched) this.relaunched = new Set();
      if (!this.relaunched.has(e.lap)) {
        this.relaunched.add(e.lap);
        const final = e.lap === this.laps - 1;
        this.hud.callout(final ? '<b>Final lap!</b>' : `Lap ${e.lap + 1}!`);
        g.sound.beep(true);
        g.announcer.say(final ? 'Final lap! Here we go!' : `Lap ${e.lap + 1}!`, 2);
      }
    } else if (e.type === 'hold') {
      // the red light: the broadcast follows it when the watched marble is
      // the one caught
      if (e.phase === 'red') {
        if (this.focus && this.focus.held) {
          this.hud.callout('Red light!', true);
          g.sound.beep(false);
          g.announcer.say(`Red light! ${this.focus.name} has to wait.`, 1);
          this.director.pen = e.hold;
          this.penUntil = Infinity;
          this.penFocus = true;
        }
      } else if (e.phase === 'amber') {
        if (this.penFocus) {
          this.hud.callout('Get ready…', true);
          g.sound.beep(false);
        }
      } else if (e.phase === 'green') {
        if (this.penFocus) {
          this.hud.callout('<b>GREEN!</b>', true);
          g.sound.beep(true);
          g.sound.cheer(0.6, 1.6);
          g.announcer.say('Green light! Which door is first?', 1);
          this.penUntil = this.race.t + 2.8;
          this.penFocus = false;
        }
      }
    } else if (e.type === 'done') {
      this.phase = 'done';
      this.doneT = 0;
    }
  }

  // ------------------------------------------------------------ frame
  update(dt) {
    const race = this.race;
    if (!this.ready) return;
    if (this.paused) {
      this.director.update(dt * 0.0001, null);
      return;
    }
    this.phaseT += dt;
    if (this.director.pen && this.race.t > (this.penUntil ?? 0)) this.director.pen = null;
    // physics (fixed steps; speed changes how much race time a frame gets)
    if (this.phase !== 'intro' && this.phase !== 'build') {
      this.acc += dt * this.speed;
      const w = this.world;
      let n = 0;
      while (this.acc >= w.dt && n < 40) {
        w.step();
        race.afterStep(w.dt);
        this.acc -= w.dt;
        n++;
      }
      if (n >= 40) this.acc = 0;
      race.update(dt * this.speed);
      // every knock this frame, heard for what it is
      if (w.impacts.length) {
        this.game.sound.impacts(w.impacts, this._ear(), this.soundInfo);
        w.impacts.length = 0;
      }
      this._eventSounds(dt);
    }
    if (this.phase === 'build') {
      const w = this.world;
      for (let i = 0; i < Math.round(dt / w.dt); i++) w.step();
      const b = this.build;
      if (b) {
        b.update(dt);
        this.camera.position.copy(b.camPos);
        this.camera.lookAt(b.camLook);
        // the lights down while it builds, holograms shining through
        if (this.post) this.post.setDim(b.dim);
        CUT.uHoloBoost.value = 1.1 / Math.sqrt(Math.max(0.2, b.dim));
        // the marbles appear as the solid front passes them
        const y = CUT.uBuildY.value;
        for (const v of this.views) if (!v.object.visible && (b.done || (CUT.uBuildOn.value > 0 && b.state === 'sweep' && v.racer.ball.py > y))) v.object.visible = true;
        if (b.done) {
          if (this.post) this.post.setDim(1);
          CUT.uHoloBoost.value = 1;
          for (const v of this.views) v.object.visible = true;
          this.phase = 'intro';
          this.phaseT = 0;
          this.director.startIntro(this.cfg.introDur ?? 4.2, { pos: this.camera.position, look: b.camLook });
          this._welcome();
        }
      }
    } else if (this.phase === 'intro') {
      // marbles settle on the grid while the camera flies
      const w = this.world;
      for (let i = 0; i < Math.round(dt / w.dt); i++) w.step();
      if (!this.director.intro) {
        this.phase = 'grid';
        this.phaseT = 0;
        // (held from this very frame: one frame unheld let the TV director
        // cut to a shot - sometimes a post across the track - and swing back)
        this.director.hold = true;
        this.director.goT = -1;
        this.hud.hideIntro();
        this.hud.broadcast(true);
      }
    } else if (this.phase === 'grid') {
      this.director.hold = true;
      this.director.goT = -1;
      if (this.phaseT > 0.6 && race.state === 'grid') race.startCountdown(3);
      if (race.state === 'running') {
        this.phase = 'race';
        this.phaseT = 0;
      }
    } else if (this.phase === 'race') {
      // watch the gate drop and the pack pour out, then hand over (TV pans
      // onto the watched marble meanwhile: director._startShot)
      this.director.goT = this.phaseT;
      this.director.hold = this.phaseT < 2.2;
      // follow my best-placed marble unless the kid picked one
      if (!this.userFocused && this.mine.size) {
        const f = this.defaultFocus();
        if (f !== this.focus && !this.focus.finished && Math.abs(f.place - this.focus.place) > 0 && this.phaseT > 6) {
          // only switch while both are racing
          if (!f.finished && this.focus.finished) this.focusOn(f, false);
        }
      }
      this._featureLines();
    } else if (this.phase === 'done') {
      this.doneT += dt;
      if (this.doneT > 3.2 && !this.reported) {
        this.reported = true;
        this.cfg.onDone && this.cfg.onDone(this.results());
      }
    }
    // marbles on screen
    const alpha = this.world.dt > 0 ? Math.min(1, this.acc / this.world.dt) : 1;
    const cam = this.camera.position;
    const gk = 1 - Math.exp(-dt * 12);
    for (const v of this.views) {
      const r = v.racer;
      if (r.rescue) {
        v.object.position.set(r.ball.px, r.ball.py, r.ball.pz);
      } else v.fromBall(r.ball, alpha);
      v.tick(this.world.t, cam.distanceTo(v.object.position));
      this._ground(v, r, gk);
      // on the lap lift: each marble rides its own little section
      if (r.ride || v.cart) {
        if (!v.cart) v.cart = this._cart(r);
        v.cart.visible = !!r.ride;
        if (r.ride) v.cart.position.set(r.ball.px, r.ball.py - r.ball.r - 0.07, r.ball.pz);
      }
    }
    // what the marbles leave behind them (render/trails.js)
    this._trails(dt);
    if (this.soot) {
      if (!this._balls) this._balls = this.race.racers.map((r) => r.ball);
      this.soot.visible = this.phase !== 'build';
      this.soot.update(this.phase === 'build' ? 0 : dt * this.speed, this._balls, this.camera, this.app.height * this.app.renderer.getPixelRatio());
    }
    // rescue drones fly above the marbles they carry
    this.drones.update(dt, this.race.racers, (type, b) => {
      if (type === 'grab') this._soundAt('buzz', b.px, b.py, b.pz, 0.8);
      else this._soundAt('zoop', b.px, b.py, b.pz, 0.6, 1.5);
    });
    this._shadows();
    this._caustics();
    this.trackView.update(this.world.t);
    this.scenery.update(dt, this.camera);
    // camera + sun shadow box
    this.director.liftRider = this.focus && this.focus.ride ? this.focus : null;
    const pack = this._pack();
    if (this.phase !== 'build') this.director.update(dt, pack);
    // a see-through window in track that blocks the watched marble - only
    // while it really is blocked (checked a few times a second)
    const canCut = this.phase !== 'intro' && this.phase !== 'build' && this.focus && !this.director.hold && this.director.mode !== 'pov';
    this.cutCheck -= dt;
    if (canCut && this.cutCheck <= 0) {
      this.cutCheck = 0.15;
      _w.set(this.focus.ball.px, this.focus.ball.py + 0.2, this.focus.ball.pz);
      this.blocked = !this.director._clear(this.camera.position, _w);
    }
    const want = canCut && this.blocked ? 1 : 0;
    this.cutAmt += (want - this.cutAmt) * Math.min(1, dt * 5);
    CUT.uCutOn.value = this.cutAmt > 0.02 ? this.cutAmt : 0;
    CUT.uCutT.value += dt;
    if (CUT.uCutOn.value) {
      CUT.uCutCam.value.copy(this.camera.position);
      const c = _v.set(this.focus.ball.px, this.focus.ball.py, this.focus.ball.pz);
      CUT.uCutTarget.value.set(c.x, c.y, c.z, Math.min(2.5, (pack ? pack.r * 0.6 : 0.8) + 0.5));
    }
    const tgt = this.focus ? _v.set(this.focus.ball.px, this.focus.ball.py, this.focus.ball.pz) : this.director.look;
    if (this.phase === 'build') this.env.follow(this.build ? this.build.center : tgt, this.build ? this.build.R + 6 : 46);
    else this.env.follow(this.phase === 'intro' ? this.director.look : tgt, this.director.mode === 'free' || this.phase === 'intro' ? 46 : 24);
    this.hud.update(dt);
    this._hudFrame(dt);
    this._rollSound();
  }

  // sparkles, rainbows, fire, bubbles, hearts: each marble's own trail,
  // while it races
  _trails(dt) {
    const want = this.views.some((v) => v.def.trail && v.def.trail !== 'none');
    if (!want) return;
    if (!this.trails) this.trails = new Trails(this.scene);
    const items = this._trailItems || (this._trailItems = []);
    items.length = 0;
    const racing = this.phase === 'race' || this.phase === 'done';
    for (const v of this.views) {
      const t = v.def.trail;
      if (!t || t === 'none') continue;
      const r = v.racer, b = r.ball;
      const it = v.trailItem || (v.trailItem = { trail: t, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: v.r, colors: v.def.colors, on: false, demo: null });
      const p = v.object.position;
      it.x = p.x; it.y = p.y; it.z = p.z;
      it.vx = b.vx; it.vy = b.vy; it.vz = b.vz;
      it.on = racing && v.object.visible && !r.rescue && !r.ride;
      items.push(it);
    }
    this.trails.update(dt * this.speed, items, this.camera, this.app.height);
  }

  // the marbles near the focus (for crane shots)
  _pack() {
    const f = this.focus;
    if (!f) return null;
    const c = _c.set(0, 0, 0);
    const near = this.race.order.filter((r) => Math.abs(r.place - f.place) <= 2 && Math.abs(r.progress - f.progress) < 12 && !r.rescue);
    if (!near.length) return null;
    for (const r of near) {
      c.x += r.ball.px; c.y += r.ball.py; c.z += r.ball.pz;
    }
    c.divideScalar(near.length);
    let rmax = 0;
    for (const r of near) rmax = Math.max(rmax, Math.hypot(r.ball.px - c.x, r.ball.py - c.y, r.ball.pz - c.z));
    return { c, n: near.length, r: rmax + 1 };
  }

  // is each marble in the shade of the track above it? (a few probes toward
  // the sun, a couple of marbles per frame)
  _shadows() {
    const views = this.views;
    if (!views.length) return;
    const sd = this.env.sunDir;
    for (let k = 0; k < 3; k++) {
      const v = views[this.shadowI++ % views.length];
      const b = v.racer.ball;
      let lit = 1;
      for (const d of [1.0, 2.0, 3.4, 5.5, 8.5]) {
        _probe.px = b.px + sd.x * d;
        _probe.py = b.py + sd.y * d;
        _probe.pz = b.pz + sd.z * d;
        _hit.n = 0;
        for (const q of this.world.piecesNear(_probe.px, _probe.py, _probe.pz)) {
          if (q.type === 'gap' || q.material === 'glass') continue;
          q.collide(_probe, _hitWorld);
          if (_hit.n) break;
        }
        if (_hit.n) {
          lit = 0.15;
          break;
        }
      }
      v.lightWant = lit;
    }
    for (const v of views) {
      const w = v.lightWant ?? 1;
      v.light += (w - v.light) * 0.2;
    }
  }

  // glass marbles gather sunlight onto the track, glowing ones light it up
  // (caustics.js). The light runs to the surface under the marble: the one
  // it rests on, the lift cart, or (in the air) whatever a probe down the
  // light's path meets first. Never through onto track further below.
  _caustics() {
    const L = this.env.sunDir;
    const t = this.world.t;
    const items = this._lens || (this._lens = []);
    items.length = 0;
    let probes = 2;
    for (const v of this.views) {
      const o = v.optics;
      if (!o || (!o.lens && !o.glow && !o.disco)) continue;
      const r = v.racer;
      const b = r.ball;
      const it = v.lensItem || (v.lensItem = { x: 0, y: 0, z: 0, r: 0, quat: null, optics: null, light: 1, beam: 0 });
      const p = v.object.position;
      it.x = p.x; it.y = p.y; it.z = p.z;
      it.r = v.r;
      it.quat = v.mesh.quaternion;
      it.optics = o;
      // in the shade of track above: no sun reaches the marble
      it.light = Math.min(1, Math.max(0, (v.light - 0.2) / 0.75));
      let beam = 0;
      if (o.lens && !r.rescue) {
        if (b.gny > -1.5) {
          v.gnx = b.gnx; v.gny = b.gny; v.gnz = b.gnz;
          v.gnT = t;
        }
        if (r.ride) beam = (b.r + 0.07) / Math.max(0.25, L.y) / b.r + 0.45;
        else if (v.gnT !== undefined && t - v.gnT < 0.12) {
          // resting on (or just off) the track: the light meets that surface
          const dn = L.x * v.gnx + L.y * v.gny + L.z * v.gnz;
          beam = dn > 0.15 ? 1 / dn + 0.45 : 0;
        } else {
          // in the air: a couple of probes a frame, each marble every few frames
          v.beamT = (v.beamT || 0) - 1;
          if (probes > 0 && v.beamT <= 0) {
            probes--;
            v.beamT = 3;
            v.beamProbe = this._beamProbe(b, L);
          }
          beam = v.beamProbe || 0;
        }
      }
      it.beam = beam;
      items.push(it);
    }
    updateCaustics(items, this.env, this.camera);
  }

  // how far (in marble radii) the light through a marble runs before it
  // meets a surface; 0 if nothing within reach
  _beamProbe(b, L) {
    const R = b.r;
    _bprobe.r = Math.max(0.07, R * 0.22);
    for (let d = R * 1.05; d < R * 8; d += _bprobe.r * 1.5) {
      _bprobe.px = b.px - L.x * d;
      _bprobe.py = b.py - L.y * d;
      _bprobe.pz = b.pz - L.z * d;
      _hit.n = 0;
      for (const q of this.world.piecesNear(_bprobe.px, _bprobe.py, _bprobe.pz)) {
        if (q.type === 'gap') continue;
        q.collide(_bprobe, _hitWorld);
        if (_hit.n) break;
      }
      if (_hit.n) return (d + _bprobe.r * 2) / R + 0.3;
    }
    return 0;
  }

  // the rolling beds: each marble near the camera rolls on plastic, glass or
  // metal, brighter for hard marbles, duller for soft ones
  // the ground term (marbleShader.js): a marble on the track sees the
  // surface it's on below it, lit by the sun and the sky; in the air, the
  // world again
  _ground(v, r, k) {
    const b = r.ball;
    const piece = b.inContact && !r.rescue ? this.track.route[r.piece] : null;
    if (!piece) {
      v.setGround(0, 0, 0, 0, 0, 1, 0, k * 0.5);
      return;
    }
    const look = piece.type === 'channel' || piece.type === 'revolution' ? this.trackView.styleOf(piece) : 'plastic';
    const ci = piece.color ?? 0;
    const surf = surfaceOf(look, this.theme, ci);
    const S = SURFACES[surf];
    const t = toneOf(surf, this.theme, ci, _tone);
    const cfg = this.env.cfg, sd = this.env.sunDir;
    const ndl = Math.max(0.15, b.gnx * sd.x + b.gny * sd.y + b.gnz * sd.z);
    const lit = (cfg.sunI * 0.3 * ndl * (v.light ?? 1) + cfg.hemiI * 0.32) * 0.9;
    v.setGround(t[0] * lit, t[1] * lit, t[2] * lit, 0.9 * (1 - S.clear * 0.85), b.gnx, b.gny, b.gnz, k);
  }

  // the wind and friction layers (audio.js): every marble near the camera,
  // touching or flying, how fast, and how much it slides rather than rolls
  _rollSound() {
    const cam = this.camera.position;
    const samples = this._rollSamples || (this._rollSamples = []);
    samples.length = 0;
    for (const r of this.race.racers) {
      const b = r.ball;
      if (b.frozen) continue;
      const d = Math.hypot(b.px - cam.x, b.py - cam.y, b.pz - cam.z);
      const near = 1 / (1 + (d / 10) * (d / 10));
      if (near < 0.04) continue;
      const contact = b.inContact;
      let slip = 0;
      if (contact) {
        // the contact point's own speed: v + w x (-r n), less its part along n
        const nx = b.gnx, ny = b.gny, nz = b.gnz, rr = -b.r;
        const cx = b.vx + b.wy * rr * nz - b.wz * rr * ny;
        const cy = b.vy + b.wz * rr * nx - b.wx * rr * nz;
        const cz = b.vz + b.wx * rr * ny - b.wy * rr * nx;
        const dn = cx * nx + cy * ny + cz * nz;
        slip = Math.hypot(cx - dn * nx, cy - dn * ny, cz - dn * nz);
      }
      const piece = this.track.route[r.piece];
      const surf = piece ? this.soundInfo.surface(piece, piece.tag || 1) : 'plastic';
      const fam = SURFACES[surf]?.family;
      const mat = this.soundInfo.mat(b);
      const right = this._ear().right;
      const dx = b.px - cam.x, dy = b.py - cam.y, dz = b.pz - cam.z;
      samples.push({
        id: b.id,
        near,
        speed: r.speed,
        contact,
        slip,
        // the rolling voice goes by the surface's family (a maple rail rolls like wood)
        surface: fam === 'goo' || !fam ? 'plastic' : fam,
        bright: MARBLE_SIDE[mat]?.bright ?? 1,
        weight: MATERIAL_VOICE[mat]?.weight ?? 1,
        r: b.r,
        pan: d > 0.01 ? ((dx * right.x + dy * right.y + dz * right.z) / d) * 0.8 : 0,
      });
    }
    this.game.sound.layers(samples);
  }

  // where the listener is: the camera and its right-hand side
  _ear() {
    const e = this._earObj || (this._earObj = { pos: this.camera.position, right: new THREE.Vector3() });
    e.right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    return e;
  }

  // a one-off sound at a place: faded and panned from the camera
  _soundAt(name, x, y, z, gain = 1, rate = 1) {
    const cam = this.camera.position;
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const d = Math.hypot(dx, dy, dz);
    const near = 1 / (1 + (d / 12) * (d / 12));
    if (near < 0.03) return;
    const right = this._ear().right;
    this.game.sound.play(name, gain * near, rate * (0.96 + Math.random() * 0.08), d > 0.01 ? ((dx * right.x + dy * right.y + dz * right.z) / d) * 0.8 : 0);
  }

  // sounds that come from what things do, not from knocks: the lift's
  // clicking chain, boost strips
  _eventSounds(dt) {
    const cam = this.camera.position;
    // the lift: a click for each section going past, near the camera
    if (this.laps > 1) {
      this.liftClick = (this.liftClick || 0) - dt;
      if (this.liftClick <= 0) {
        this.liftClick = 0.11;
        let best = null, bd = 30;
        for (const r of this.race.racers) {
          if (!r.ride) continue;
          const b = r.ball;
          const d = Math.hypot(b.px - cam.x, b.py - cam.y, b.pz - cam.z);
          if (d < bd) { bd = d; best = b; }
        }
        if (best) this._soundAt('click', best.px, best.py, best.pz, 0.5);
      }
    }
    // boost strips: a zoop as a marble arrives on one
    const lp = this.lastPiece || (this.lastPiece = new Map());
    for (const r of this.race.racers) {
      if (lp.get(r) === r.piece) continue;
      lp.set(r, r.piece);
      const p = this.track.route[r.piece];
      if (p && p.boost) this._soundAt('zoop', r.ball.px, r.ball.py, r.ball.pz, 0.5);
    }
    // playfields: a gulp down a tunnel, a zoop as it pops back up
    const boards = this._boards || (this._boards = this.track.route.filter((p) => p.type === 'board'));
    for (const bd of boards) {
      for (const e of bd.events) {
        if (e.t <= (bd.heard || 0)) continue;
        bd.heard = e.t;
        const q = bd._world(e.d, e.l, 0);
        if (e.type === 'in') this._soundAt('gulp', q[0], q[1], q[2], 0.7, 0.85);
        else this._soundAt('zoop', q[0], q[1], q[2], 0.6, 1.3);
      }
    }
    // slime tanks: bubbles popping at the top, small ones higher
    const tanks = this._tanks || (this._tanks = this.track.route.filter((p) => p.slime));
    for (const tk of tanks) {
      let n = 0;
      for (const e of tk.pops) {
        if (e.t <= (tk.heardPop || 0)) continue;
        tk.heardPop = e.t;
        if (n++ < 2) this._soundAt('blorp', e.x, e.y, e.z, 0.12 + e.r * 0.35, 1.25 + (0.6 - e.r) * 1.6);
      }
    }
  }

  _featureLines() {
    const L = this.race.leader;
    if (!L || L.finished) return;
    const f = L.feature;
    if (!f || this.saidFeatures.has(f) || this.race.t - this.lastFeatureSay < 6) return;
    if (SAY_FEATURE[f]) {
      this.saidFeatures.add(f);
      this.lastFeatureSay = this.race.t;
      this.game.announcer.say(SAY_FEATURE[f]);
    }
  }

  results() {
    return this.race.order.map((r, i) => ({
      def: r.def,
      place: i + 1,
      finished: r.finished,
      time: r.finished ? r.finishTime : null,
      topSpeed: r.topSpeed,
      bestAir: r.bestAir,
      hits: r.hits,
      rescues: r.rescues,
      mine: this.mine.has(r.def.id),
    }));
  }

  render(r) {
    if (!this.ready) {
      r.setRenderTarget(null);
      r.clear();
      return;
    }
    this.glass.setSize(this.app.width, this.app.height);
    this.glass.render(this.scene, this.camera);
    if (!this.post) {
      this.post = new Post(r, this.scene, this.camera);
      this.post.setSize(this.app.width, this.app.height);
      if (this.build && !this.build.done) this.post.setDim(this.build.dim);
    }
    this.post.render(this.app.frameMs);
  }

  dispose() {
    this.disposed = true;
    if (this.build) this.build.dispose();
    if (this.soot) this.soot.dispose();
    if (this.trails) this.trails.dispose();
    if (this.post) this.post.dispose();
    CUT.uCutOn.value = 0;
    clearCaustics();
    this.drones.dispose();
    this.glass.dispose();
    this.scenery.dispose();
    this.director.dispose();
    for (const v of this.views) v.dispose();
    this.game.sound.silenceRoll();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.env.envRT) this.env.envRT.dispose();
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const _v = new THREE.Vector3();
// how bright each material rolls
const _w = new THREE.Vector3();
const _tone = [0, 0, 0];
const _c = new THREE.Vector3();
const _probe = { px: 0, py: 0, pz: 0, r: 0.18, id: -55 };
const _bprobe = { px: 0, py: 0, pz: 0, r: 0.1, id: -56 };
const _hit = { n: 0 };
const _hitWorld = { contact() { _hit.n++; } };

export { prettyFeature };
