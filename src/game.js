// The game: who's racing, new racers (name -> first marble -> its name -> a
// track of their own -> first race), home, the bag of marbles, the marble
// workshop, race setup, races, results and the winner's pick.

import { h, icon, ordinal, fmtTime } from './ui/dom.js';
import { store, recordRace } from './store.js';
import { Studio } from './stage/studio.js';
import { RaceStage } from './stage/raceStage.js';
import { Sound, Announcer } from './audio/audio.js';
import { chipFor } from './marbles/thumbs.js';
import { SCENES, SCENE_ORDER } from './render/env.js';
import { newTrackScene } from './scenes.js';
import { TRACK_THEMES, THEME_ORDER } from './render/themes.js';
import { SKINS, fromSkin, randomMarble } from './marbles/catalog.js';
import { marbleName } from './names/marbleNames.js';
import { marbleStats, SIZES } from './marbles/physics.js';
import { openWorkshop } from './ui/workshop.js';
import { RNG, randomSeed } from './rng.js';
import { trackName } from './track/names.js';
import { showLoader } from './ui/loader.js';

const BLURBS = {
  ink: 'Rainbow ink swirling in clear glass',
  bricks: 'Tiny rainbow bricks (it rattles!)',
  galaxy: 'A whole galaxy inside',
  lava: 'Molten cracks and a glowing heart',
  chrome: 'Heavy, shiny, hard to push around',
  earth: 'The whole world, rolling',
  catseye: 'Classic petals in clear glass',
  eyeball: "It's watching you",
  disco: 'Mirror tiles, party time',
  swirl: 'Ribbons of colour round a white core',
  smiley: 'Always happy to race',
  football: 'Bouncy and ready to score',
  dragon: 'Shimmering dragon scales',
  neon: 'Glows like a sign at night',
  heart: 'A heart set in glass',
  sunball: 'Hot, bright and blazing',
};

const PLAYER_COLORS = ['#ffc928', '#2ec4f1', '#ff4f9a', '#21b573', '#9b6bff', '#ff7a2e'];
const SWATCHES = ['#ff4d5e', '#ff7a2e', '#ffd23f', '#9be000', '#21b573', '#2ec4f1', '#2f6bff', '#9b6bff', '#ff4f9a', '#ffffff', '#c9b28f', '#1c1f2e'];
const TINTS = ['#f4fbff', '#7fd8ff', '#9cff57', '#ffb3c8', '#ffe07a', '#c9a3ff', '#3a3f7a', '#2a1a1a'];
const STAT_LABELS = [['speed', 'Speed'], ['grip', 'Grip'], ['bounce', 'Bounce'], ['weight', 'Weight'], ['size', 'Size']];

export class Game {
  constructor(app) {
    this.app = app;
    this.store = store;
    this.sound = new Sound();
    this.announcer = new Announcer();
    this.sound.on = store.settings.sound;
    this.announcer.on = store.settings.voice;
    this.studio = new Studio(app);
    this.screen = null;
    this.jobs = new Map();
    this.jobId = 0;
    this.builders = []; // track-building workers (buildTrack)
    this.readyTracks = new Map(); // tracks made ahead (prepTrack)
    // first tap anywhere unlocks audio
    addEventListener('pointerdown', () => this.sound.unlock(), { once: true });
  }

  setSound(on) {
    this.sound.setOn(on);
    this.announcer.setOn(on);
    store.setSetting('sound', on);
    store.setSetting('voice', on);
  }

  showScreen(el) {
    const ui = this.app.uiRoot;
    ui.innerHTML = '';
    if (el) ui.appendChild(el);
    this.screen = el;
    if (this.app.stage === this.studio) requestAnimationFrame(() => this.measureCover());
    // and again whenever its panels change size (a workshop tab with more
    // in it, a phone turned round), so the marble never ends up under them
    if (this._coverObs) this._coverObs.disconnect();
    if (el && typeof ResizeObserver !== 'undefined') {
      let pend = false;
      this._coverObs = new ResizeObserver(() => {
        if (pend) return;
        pend = true;
        requestAnimationFrame(() => {
          pend = false;
          if (this.app.stage === this.studio && this.screen === el) this.measureCover();
        });
      });
      this._coverObs.observe(el);
      for (const c of el.querySelectorAll('.sheet, .home-main, .bottom, .setup, .results-panel, .top')) this._coverObs.observe(c);
    }
  }

  // how much of the screen's bottom the current UI covers (the studio frames
  // the marble above it)
  measureCover() {
    const el = this.screen;
    if (!el) return;
    const H = innerHeight, W = innerWidth;
    let top = H, left = W;
    for (const c of el.querySelectorAll('.sheet, .home-main, .bottom, .setup, .results-panel')) {
      const r = c.getBoundingClientRect();
      if (r.height <= 0) continue;
      // a tall panel down the right side (a side panel on a wide screen)
      // covers from the right, not from the bottom
      if (r.left > W * 0.25 && r.height > H * 0.5) left = Math.min(left, r.left);
      else top = Math.min(top, r.top);
    }
    // and the header along the top (back button, title)
    let head = 0;
    for (const c of el.querySelectorAll(':scope > .top')) {
      const r = c.getBoundingClientRect();
      if (r.height > 0 && r.bottom < H * 0.4) head = Math.max(head, r.bottom);
    }
    this.studio.setCover(top < H ? (H - top) / H + 0.02 : 0.06, left < W ? (W - left) / W + 0.02 : 0, head / H);
  }

  useStudio() {
    if (this.app.stage !== this.studio) {
      this.app.setStage(this.studio);
      this.app.renderer.toneMappingExposure = 1;
    }
    this.studio.onTap = null;
    // back at the desk: the lamp comes back on
    if ((this.studio.lampV ?? 1) < 1 && !this.splashing) this.studio.lamp(1, 0.8);
  }

  // ------------------------------------------------------------ tracks
  // a new track, made and test-raced off the main thread. The promise
  // carries the first design's seed (.seed), and .onTry(fn) hears each
  // design as it goes in for its test run
  buildTrack(seed, opts) {
    const tries = [];
    let listener = null;
    const promise = new Promise((resolve) => {
      const id = ++this.jobId;
      try {
        const worker = this._builder();
        worker.busy++;
        this.jobs.set(id, {
          resolve,
          progress: (m) => {
            tries.push(m);
            if (listener) listener(m);
          },
        });
        worker.w.postMessage({ id, seed, opts });
      } catch (err) {
        // no workers: build here (blocks for a moment)
        import('./race/validate.js').then(({ validTrack }) => {
          const r = validTrack(seed, opts, 12);
          resolve({ ok: !!r.seed, seed: r.seed, name: r.result?.name });
        });
      }
    });
    promise.seed = String(seed);
    promise.opts = opts;
    promise.onTry = (fn) => {
      listener = fn;
      for (const m of tries) fn(m);
    };
    return promise;
  }

  // the workers that build tracks: two at most, so a track asked for now
  // needn't wait behind one being made ahead
  _builder() {
    let b = this.builders.find((x) => x.busy === 0);
    if (!b && this.builders.length < 2) {
      b = { busy: 0, w: new Worker(new URL('./track/trackWorker.js', import.meta.url), { type: 'module' }) };
      b.w.onmessage = (e) => {
        const job = this.jobs.get(e.data.id);
        if (!job) return;
        if (e.data.progress) {
          job.progress(e.data);
          return;
        }
        this.jobs.delete(e.data.id);
        b.busy--;
        job.resolve(e.data);
      };
      this.builders.push(b);
    }
    return b || this.builders.reduce((a, c) => (a.busy <= c.busy ? a : c));
  }

  // a brand-new track: its own scene is picked now (the generator names it
  // for that place)
  newTrackJob(racers, length, honey = false) {
    const seed = randomSeed();
    return this.buildTrack(seed, { racers, length, scene: newTrackScene(seed), ...(honey ? { honey: true } : {}) });
  }

  // Tracks made ahead, off the main thread, while you're in the menus: a
  // brand-new track is usually built and test-raced already by the time it's
  // asked for. One of each kind (length, honeycomb or not, how many racers:
  // any number up to 12 races the same track).
  _readyKey(length, honey, racers) {
    return `${length}:${honey ? 1 : 0}:${Math.max(12, racers || 12)}`;
  }

  prepTrack(length = 'medium', honey = false, racers = 12) {
    // (not while a race is on: its frames come first)
    if (this.raceStage && this.app.stage === this.raceStage) return;
    const key = this._readyKey(length, honey, racers);
    if (this.readyTracks.has(key)) return;
    const job = this.newTrackJob(Math.max(12, racers || 12), length, honey);
    this.readyTracks.set(key, job);
    // (one that found nothing to race is no use)
    job.then((b) => {
      if (!b.ok && this.readyTracks.get(key) === job) this.readyTracks.delete(key);
    });
  }

  // the one made ahead for this kind, if there is one (done or still going)
  takeTrack(length, honey, racers) {
    const key = this._readyKey(length, honey, racers);
    const job = this.readyTracks.get(key) || null;
    if (job) this.readyTracks.delete(key);
    return job;
  }

  newTrackRecord(profile, built, length) {
    return {
      id: 't' + Date.now().toString(36),
      seed: built.seed,
      name: built.name || trackName(built.seed),
      owner: profile.name,
      length,
      created: Date.now(),
      best: null,
    };
  }

  // ------------------------------------------------------------ start
  start() {
    this.title({ splash: true });
  }

  // Who's racing? On first start, a splash: the name drops in letter by
  // letter in the dark, then the desk lamp catches and the workshop appears
  title(opts = {}) {
    if (opts.splash) {
      this.splashing = true;
      this.studio.lampV = 0;
      this.studio.lampDur = 0;
    }
    this.useStudio();
    const rng = new RNG('title' + Math.floor(Date.now() / 60000));
    const defs = [];
    for (let i = 0; i < 12; i++) defs.push(randomMarble('t' + rng.int(0, 1e6)));
    // racers' favourites roll in the ring too
    for (const p of store.state.profiles) {
      const fav = p.marbles.find((m) => m.id === p.favorite);
      if (fav) defs.unshift(fav);
    }
    this.studio.ring(defs.slice(0, 14));
    const cards = store.state.profiles.map((p) => {
      const fav = p.marbles.find((m) => m.id === p.favorite) || p.marbles[0];
      return h(
        'button',
        { class: 'racer-card plastic tap', style: { '--c': p.color, '--lip': shade(p.color) }, onclick: () => this.pickRacer(p) },
        fav ? chipFor(this.app, fav) : h('div', { class: 'chip' }),
        h('div', { class: 'nm' }, p.name),
        h('div', { class: 'sub' }, `${p.marbles.length} marble${p.marbles.length === 1 ? '' : 's'}`),
      );
    });
    cards.push(
      h('button', { class: 'racer-card new plastic white tap', onclick: () => this.newRacer() }, h('div', { class: 'plus' }, '+'), h('div', { class: 'nm' }, 'New racer')),
    );
    const letters = (txt, cls, i0) => h('span', { class: cls }, ...[...txt].map((ch, i) => h('span', { class: 'ch', style: { '--i': i0 + i } }, ch)));
    const scr = h(
      'div',
      { class: 'screen scr-title' + (opts.splash ? ' splash' : '') },
      h('div', { class: 'hero' }, h('div', { class: 'logo one', role: 'img', 'aria-label': 'Orbola' }, letters('Orb', 'l1', 0), letters('ola', 'l2', 3))),
      h('div', { class: 'bottom center', style: { gap: '14px' } }, store.state.profiles.length ? h('h2', { class: 'shadowtext' }, "Who's racing?") : h('h2', { class: 'shadowtext' }, 'Make your racer to start'), h('div', { class: 'racers' }, cards)),
    );
    this.showScreen(scr);
    if (opts.splash) {
      const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => this.studio.lamp(1, quick ? 0.5 : 1.4, !quick), quick ? 100 : 1000);
      setTimeout(() => {
        scr.classList.remove('splash');
        this.splashing = false;
      }, quick ? 300 : 1900);
    }
  }

  pickRacer(p) {
    this.sound.unlock();
    this.sound.pop();
    store.setCurrent(p.id);
    if (!p.marbles.length) return this.pickFirst(p);
    this.home();
  }

  // ------------------------------------------------------------ new racer
  newRacer() {
    this.sound.unlock();
    this.useStudio();
    let color = PLAYER_COLORS[store.state.profiles.length % PLAYER_COLORS.length];
    const input = h('input', { type: 'text', maxlength: 14, placeholder: 'Your name', autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next' });
    const sw = h(
      'div',
      { class: 'swatches' },
      PLAYER_COLORS.map((c) => {
        const b = h('button', { class: 'swatch' + (c === color ? ' on' : ''), vars: { '--c': c }, 'aria-label': 'colour ' + c });
        b.onclick = () => {
          color = c;
          for (const x of sw.children) x.classList.toggle('on', x === b);
          card.style.setProperty('--c', c);
          card.style.setProperty('--lip', shade(c));
        };
        return b;
      }),
    );
    const go = () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) {
        input.focus();
        input.placeholder = 'Type your name';
        return;
      }
      const p = store.addProfile(name.slice(0, 14), color);
      // start making their very own track now, while they pick a marble
      p._pendingTrack = this.newTrackJob(12, 'medium');
      this.pickFirst(p);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    const card = h(
      'div',
      { class: 'name-entry plastic panel', style: { '--c': color, '--lip': shade(color) } },
      h('h2', { style: { textAlign: 'center' } }, "What's your name?"),
      input,
      sw,
      h('button', { class: 'btn big plastic night tap', onclick: go }, 'Next', icon('next')),
    );
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, store.state.profiles.length ? h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: () => this.title() }, icon('back')) : null),
      h('div', { class: 'scroll entry-wrap' }, card),
    );
    this.showScreen(scr);
    setTimeout(() => input.focus(), 80);
  }

  // a row of very different marbles; the kid picks their first
  pickFirst(p) {
    this.useStudio();
    const rng = new RNG('first:' + p.id);
    const pool = rng.shuffle(['galaxy', 'lava', 'chrome', 'earth', 'catseye', 'eyeball', 'disco', 'swirl', 'smiley', 'football', 'dragon', 'neon', 'heart', 'sunball']);
    const skins = ['ink', pool[0], 'bricks', pool[1], pool[2]];
    const defs = skins.map((k, i) => fromSkin(k, {}, rng.int(0, 1e6) + i));
    let sel = 0;
    this.studio.lineup(defs, sel);
    const nm = h('div', { class: 'nm' });
    const blurb = h('div', { class: 'blurb' });
    const stats = h('div', { class: 'stats' });
    const show = () => {
      const d = defs[sel];
      nm.textContent = SKINS[d.skin].label;
      blurb.textContent = BLURBS[d.skin] || '';
      stats.innerHTML = '';
      const ms = marbleStats(d);
      for (const [k, lab] of STAT_LABELS) stats.appendChild(h('div', { class: 'stat' }, h('div', { class: 'lab' }, lab), h('div', { class: 'bar' }, h('i', { vars: { '--v': ms[k] } }))));
      this.studio.select(sel);
    };
    const move = (d) => {
      sel = (sel + d + defs.length) % defs.length;
      this.sound.pop();
      show();
    };
    this.studio.onTap = (i) => {
      if (i >= 0) {
        sel = i;
        this.sound.pop();
        show();
      }
    };
    const choose = () => this.nameFirst(p, defs[sel]);
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'ask' }, h('h1', { class: 'shadowtext' }, 'Pick your first marble'), h('p', { class: 'shadowtext' }, 'Tap one to look closer')),
      h('div', { class: 'pick-arrows' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Previous', onclick: () => move(-1) }, icon('back')), h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Next', onclick: () => move(1) }, icon('next'))),
      h(
        'div',
        { class: 'bottom', style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { class: 'pick-card plastic white panel' }, nm, blurb, stats),
        h('div', { class: 'center' }, h('button', { class: 'btn big plastic yellow tap', onclick: choose }, 'This one!', icon('check'))),
      ),
    );
    this.showScreen(scr);
    show();
  }

  nameFirst(p, def) {
    this.sound.pop();
    this.nameMarble(def, (name) => {
      def.name = name;
      store.addMarble(p, def);
      p.favorite = def.id;
      store.updateMarble(p, def);
      this.firstTrack(p, def);
    }, () => this.pickFirst(p));
  }

  nameMarble(def, done, back) {
    this.useStudio();
    this.studio.single(def, { color: 0xffc928 });
    const rng = new RNG('nm' + Date.now());
    const input = h('input', { type: 'text', maxlength: 18, value: def.name || marbleName(def, rng), autocomplete: 'off', enterkeyhint: 'done' });
    const finish = () => {
      const n = input.value.trim().replace(/\s+/g, ' ').slice(0, 16);
      if (!n) return input.focus();
      this.sound.pop();
      done(n);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && finish());
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, back ? h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: back }, icon('back')) : null),
      h('div', { class: 'ask' }, h('h1', { class: 'shadowtext' }, 'Give it a name')),
      h(
        'div',
        { class: 'bottom' },
        h(
          'div',
          { class: 'name-entry plastic yellow panel' },
          h('div', { class: 'row' }, input, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Another name', onclick: () => { input.value = marbleName(def, new RNG(String(Math.random()))); this.sound.pop(); } }, icon('dice'))),
          h('button', { class: 'btn big plastic night tap', onclick: finish }, 'Done', icon('check')),
        ),
      ),
    );
    this.showScreen(scr);
  }

  // their very own track, then straight into the first race
  async firstTrack(p, def) {
    const job = p._pendingTrack || this.newTrackJob(12, 'medium');
    delete p._pendingTrack;
    this.announcer.say(`Let's build ${p.name}'s very own track!`, 2);
    this.startRace({ profile: p, job, picked: [def], count: store.settings.racers || 12, length: 'medium', first: true });
  }

  // ------------------------------------------------------------ home
  home() {
    const p = store.profile();
    if (!p) return this.title();
    this.useStudio();
    const fav = p.marbles.find((m) => m.id === p.favorite) || p.marbles[0];
    if (!fav) return this.pickFirst(p);
    this.studio.single(fav, { color: hexNum(p.color) });
    // the next brand-new track, made ahead (once the menu's settled)
    clearTimeout(this._prepT);
    this._prepT = setTimeout(() => this.prepTrack(store.settings.length || 'medium', false, store.settings.racers || 12), 1500);
    const tile = (cls, t, s, ic, fn) => h('button', { class: 'tile plastic tap ' + cls, onclick: () => { this.sound.pop(); fn(); } }, icon(ic, 'deco'), h('div', { class: 't' }, t), h('div', { class: 's' }, s));
    const scr = h(
      'div',
      { class: 'screen' },
      h(
        'div',
        { class: 'home-top' },
        h('button', { class: 'who plastic white tap', onclick: () => this.title(), 'aria-label': 'Switch racer' }, chipFor(this.app, fav), h('span', { class: 'nm' }, p.name)),
        h('div', { class: 'grow' }),
        h('button', { class: 'iconbtn plastic white tap', 'aria-label': this.sound.on ? 'Sound off' : 'Sound on', onclick: (e) => { this.setSound(!this.sound.on); e.currentTarget.replaceChildren(icon(this.sound.on ? 'sound' : 'mute')); } }, icon(this.sound.on ? 'sound' : 'mute')),
      ),
      h(
        'div',
        { class: 'home-main' },
        tile('race yellow', 'Race!', p.tracks.length ? `${p.tracks.length} track${p.tracks.length > 1 ? 's' : ''} to race on` : 'Pick racers and go', 'flag', () => this.setup()),
        tile('', 'My marbles', `${p.marbles.length} in the bag`, 'bag', () => this.bag()),
        tile('pink', 'Make one', 'Design a new marble', 'palette', () => this.workshop(null)),
      ),
    );
    this.showScreen(scr);
  }

  // ------------------------------------------------------------ bag
  bag(selId = null) {
    const p = store.profile();
    this.useStudio();
    let sel = p.marbles.find((m) => m.id === selId) || p.marbles.find((m) => m.id === p.favorite) || p.marbles[0];
    const info = h('div');
    const grid = h('div', { class: 'bag-grid' });
    const render = () => {
      grid.innerHTML = '';
      for (const m of p.marbles) {
        const it = h(
          'div',
          { class: 'bag-item tap' + (m === sel ? ' on' : ''), onclick: () => { sel = m; this.sound.pop(); this.studio.single(m, { color: hexNum(p.color) }); render(); } },
          chipFor(this.app, m),
          h('div', { class: 'nm' }, m.name),
          m.id === p.favorite ? h('div', { class: 'badge' }, 'Favourite') : m.record?.wins ? h('div', { class: 'badge' }, `${m.record.wins} win${m.record.wins > 1 ? 's' : ''}`) : null,
        );
        grid.appendChild(it);
      }
      grid.appendChild(h('div', { class: 'bag-item add tap', onclick: () => this.workshop(null) }, h('div', { class: 'plus' }, '+'), h('div', { class: 'nm' }, 'Make one')));
      info.innerHTML = '';
      if (sel) {
        const rec = sel.record || { races: 0, wins: 0 };
        const skinLabel = SKINS[sel.skin]?.label || 'Marble';
        info.append(
          h(
            'div',
            { class: 'row', style: { flexWrap: 'wrap' } },
            h('div', { class: 'grow' }, h('h2', null, sel.name), h('p', { style: { fontWeight: 700, opacity: 0.8 } }, `${skinLabel} · ${SIZES[sel.size].label} · ${rec.races} race${rec.races === 1 ? '' : 's'}, ${rec.wins} win${rec.wins === 1 ? '' : 's'}`)),
            h('button', { class: 'btn small plastic yellow tap', onclick: () => this.setup([sel]) }, icon('flag'), 'Race it'),
            h('button', { class: 'btn small plastic tap', onclick: () => this.workshop(sel) }, icon('pencil'), 'Change'),
            sel.id !== p.favorite ? h('button', { class: 'btn small plastic white tap', onclick: () => { p.favorite = sel.id; store.updateMarble(p, sel); render(); } }, icon('star'), 'Favourite') : null,
            p.marbles.length > 1 ? h('button', { class: 'iconbtn plastic pink tap', 'aria-label': 'Give away', onclick: () => this.confirmDelete(p, sel) }, icon('trash')) : null,
          ),
        );
      }
    };
    if (sel) this.studio.single(sel, { color: hexNum(p.color) });
    render();
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Home', onclick: () => this.home() }, icon('back')), h('h2', { class: 'shadowtext' }, `${p.name}'s marbles`)),
      h('div', { class: 'sheet night' }, info, h('div', { class: 'scroll' }, grid)),
    );
    this.showScreen(scr);
  }

  confirmDelete(p, m) {
    const ok = confirm(`Give away ${m.name}? It leaves the bag for good.`);
    if (!ok) return;
    store.removeMarble(p, m.id);
    this.bag();
  }

  // ------------------------------------------------------------ workshop
  workshop(orig) {
    const p = store.profile();
    openWorkshop(this, orig, {
      profileColor: hexNum(p.color),
      onBack: () => (orig ? this.bag(orig.id) : this.home()),
      onSave: (def, isNew) => {
        store.updateMarble(p, def);
        this.sound.pop();
        this.announcer.say(isNew ? `${def.name} joins the bag!` : `${def.name} looks great!`);
        this.bag(def.id);
      },
    });
  }

  // ------------------------------------------------------------ setup
  setup(preselect = null) {
    const p = store.profile();
    this.useStudio();
    const all = store.allMarbles();
    const chosen = new Set((preselect || [p.marbles.find((m) => m.id === p.favorite) || p.marbles[0]]).filter(Boolean).map((m) => m.id));
    let count = Math.max(chosen.size + 1, store.settings.racers || 12);
    let trackSel = p.tracks[0] ? p.tracks[0].id : 'new';
    let length = store.settings.length || 'medium';
    let laps = store.settings.laps || 1;
    let sceneSel = store.settings.scene || 'auto';
    let themeSel = store.settings.trackTheme || 'auto';
    const lineup = () => {
      const defs = all.filter((x) => chosen.has(x.def.id)).map((x) => x.def);
      if (defs.length) this.studio.lineup(defs.slice(0, 6), 0);
    };
    const n = h('div', { class: 'n' });
    const picked = h('div', { class: 'picked' });
    const tracks = h('div', { class: 'track-pick scroll' });
    // a brand-new track of the kind picked is made ahead while they choose
    let prepT = 0;
    const prep = () => {
      clearTimeout(prepT);
      prepT = setTimeout(() => {
        if (trackSel === 'new' || trackSel === 'honey') this.prepTrack(length, trackSel === 'honey', count);
      }, 700);
    };
    const drawCount = () => {
      n.textContent = String(count);
      prep();
    };
    const drawPicked = () => {
      picked.innerHTML = '';
      for (const x of all) {
        const c = chipFor(this.app, x.def);
        c.classList.add('tap', chosen.has(x.def.id) ? 'on' : 'off');
        c.title = `${x.def.name} (${x.owner.name})`;
        c.onclick = () => {
          if (chosen.has(x.def.id)) {
            if (chosen.size > 1) chosen.delete(x.def.id);
          } else chosen.add(x.def.id);
          if (count < chosen.size) count = chosen.size;
          this.sound.pop();
          drawPicked();
          drawCount();
          lineup();
        };
        picked.appendChild(c);
      }
    };
    const drawTracks = () => {
      tracks.innerHTML = '';
      const row = (id, name, sub) => {
        const del = id === 'new' || id === 'honey' ? null : h('button', { class: 'track-del', 'aria-label': `Delete ${name}`, onclick: (e) => {
          e.stopPropagation();
          if (!confirm(`Delete the track "${name}"? You can't get it back.`)) return;
          store.removeTrack(p, id);
          if (trackSel === id) trackSel = p.tracks[0] ? p.tracks[0].id : 'new';
          this.sound.pop();
          drawTracks();
        } }, icon('trash'));
        return h('div', { class: 'track-row tap' + (trackSel === id ? ' on' : ''), onclick: () => { trackSel = id; this.sound.pop(); drawTracks(); } }, icon(id === 'new' || id === 'honey' ? 'dice' : 'track'), h('div', { class: 'grow' }, h('div', { class: 'tn' }, name), h('div', { class: 'ts' }, sub)), del);
      };
      prep();
      tracks.appendChild(row('new', 'A brand-new track', 'Made up just now, never raced'));
      tracks.appendChild(row('honey', 'A honeycomb track', 'Brand-new, and every piece a hexagon'));
      for (const t of p.tracks) tracks.appendChild(row(t.id, t.name, t.best ? `Record ${fmtTime(t.best.time)} by ${t.best.name}` : 'No record yet'));
    };
    const lenSeg = h('div', { class: 'seg' });
    const drawLen = () => {
      prep();
      lenSeg.innerHTML = '';
      for (const [k, lab, sub] of [['short', 'Short', 'about 40 s'], ['medium', 'Medium', 'about a minute'], ['long', 'Long', 'over a minute']]) {
        lenSeg.appendChild(h('button', { class: length === k ? 'on' : '', onclick: () => { length = k; store.setSetting('length', k); drawLen(); } }, lab, h('small', null, sub)));
      }
    };
    // laps: at the bottom a lift carries the marbles back up to the start
    const lapSeg = h('div', { class: 'seg' });
    const drawLaps = () => {
      lapSeg.innerHTML = '';
      for (const [k, lab, sub] of [[1, '1 lap', 'start to finish'], [2, '2 laps', 'up the lift once'], [3, '3 laps', 'a long race']]) {
        lapSeg.appendChild(h('button', { class: laps === k ? 'on' : '', onclick: () => { laps = k; store.setSetting('laps', k); this.sound.pop(); drawLaps(); } }, lab, h('small', null, sub)));
      }
    };
    // where it happens: the track's own place, or pick one
    const sceneSeg = h('div', { class: 'seg' });
    const drawScene = () => {
      sceneSeg.innerHTML = '';
      for (const k of ['auto', ...SCENE_ORDER]) {
        sceneSeg.appendChild(h('button', { class: sceneSel === k ? 'on' : '', onclick: () => { sceneSel = k; store.setSetting('scene', k); this.sound.pop(); drawScene(); } }, k === 'auto' ? 'Track\u2019s own' : SCENES[k].label));
      }
    };
    // what the course is made of: the scene's own colours, or pick some
    const themeSeg = h('div', { class: 'seg' });
    const drawTheme = () => {
      themeSeg.innerHTML = '';
      for (const k of ['auto', ...THEME_ORDER]) {
        themeSeg.appendChild(h('button', { class: themeSel === k ? 'on' : '', onclick: () => { themeSel = k; store.setSetting('trackTheme', k); this.sound.pop(); drawTheme(); } }, k === 'auto' ? 'Match the scene' : TRACK_THEMES[k].label));
      }
    };
    drawCount();
    drawPicked();
    drawTracks();
    drawLen();
    drawLaps();
    drawScene();
    drawTheme();
    lineup();
    const go = () => {
      clearTimeout(prepT);
      store.setSetting('racers', count);
      const defs = all.filter((x) => chosen.has(x.def.id)).map((x) => x.def);
      const track = trackSel === 'new' || trackSel === 'honey' ? null : p.tracks.find((t) => t.id === trackSel);
      this.startRace({ profile: p, track, honey: trackSel === 'honey', picked: defs, count, length, laps, scene: sceneSel === 'auto' ? null : sceneSel, theme: themeSel === 'auto' ? null : themeSel });
    };
    const scr = h(
      'div',
      { class: 'screen' },
      h(
        'div',
        { class: 'top' },
        h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Home', onclick: () => this.home() }, icon('back')),
        h('h2', { class: 'shadowtext' }, 'Race day'),
        h('div', { class: 'grow' }),
        // short screens (a phone on its side): Race! up here, always in view
        h('button', { class: 'btn plastic yellow tap race-top', onclick: go }, 'Race!', icon('flag')),
      ),
      h(
        'div',
        { class: 'setup' },
        h('div', { class: 'panel plastic white' }, h('h3', null, 'Where'), tracks, h('div', { class: trackSel === 'new' ? '' : '' }, lenSeg), h('h3', null, 'Laps'), lapSeg, h('h3', null, 'Scene'), sceneSeg, h('h3', null, 'Track colours'), themeSeg),
        h(
          'div',
          { class: 'panel plastic white' },
          h('h3', null, 'Your racers'),
          picked,
          h('h3', null, 'How many marbles'),
          h('div', { class: 'counter' }, h('button', { class: 'iconbtn plastic tap', 'aria-label': 'Fewer', onclick: () => { count = Math.max(Math.max(2, chosen.size), count - 1); drawCount(); } }, h('span', { class: 'display', style: { fontSize: '2rem' } }, '–')), n, h('button', { class: 'iconbtn plastic tap', 'aria-label': 'More', onclick: () => { count = Math.min(24, count + 1); drawCount(); } }, icon('plus'))),
          h('p', { style: { fontWeight: 700, opacity: 0.75 } }, 'Random marbles fill the empty spots.'),
          h('button', { class: 'btn big plastic yellow tap', onclick: go }, 'Race!', icon('flag')),
        ),
      ),
      // on a phone the panels stack and scroll: Race! stays in reach
      h('button', { class: 'btn big plastic yellow tap race-dock', onclick: go }, 'Race!', icon('flag')),
    );
    this.showScreen(scr);
  }

  // ------------------------------------------------------------ race
  // A track you know prints itself before the race; a brand-new one is
  // built in front of you while it is test-raced (render/trackBuild.js).
  async startRace(o) {
    const p = o.profile;
    // The loading splash goes up first, and everything after happens behind
    // it (ui/loader.js: its motion runs off the main thread, smooth however
    // busy the page gets building the race)
    const saved = !!o.track;
    const loader = showLoader({
      title: saved ? o.track.name : o.first ? `${p.name}'s very own track` : o.honey ? 'A honeycomb track' : 'A brand-new track',
      lines: saved ? ['Rolling out the track', 'Lining up the marbles', 'Polishing the glass'] : ['Laying the track', 'Testing the jumps', 'Checking every bend', 'Lining up the marbles'],
    });
    clearTimeout(this._prepT);
    await loader.ready;
    // nothing drawn behind it meanwhile (the menus' scene let go)
    this.showScreen(null);
    this.app.setStage(null);
    // the field: picked marbles + random fill
    const defs = o.picked.map((d) => d);
    const names = new Set(defs.map((d) => d.name));
    const rng = new RNG('field' + Date.now());
    let k = 0;
    while (defs.length < o.count) {
      const d = randomMarble('f' + rng.int(0, 1e9) + ':' + k++, names);
      names.add(d.name);
      defs.push(d);
    }
    const mine = new Set(o.picked.map((d) => d.id));
    const owners = new Map();
    for (const x of store.allMarbles()) owners.set(x.def.id, x.owner.name);
    const base = {
      laps: o.laps || 1,
      scene: o.scene || null,
      theme: o.theme || null,
      defs,
      mine,
      owners,
      ownerName: o.first ? p.name : null,
      onQuit: () => this.home(),
    };
    if (o.track) {
      const track = o.track;
      // (a track saved with its own scene goes there unless one was picked)
      this._raceOn({ ...base, scene: base.scene || track.scene || null, theme: base.theme || (track.honey ? 'honey' : null), honey: !!track.honey, trackScene: track.scene || null, seed: track.seed, length: track.length, build: { mode: 'print' }, onDone: (results) => this.results(results, o, track) }, loader);
      return;
    }
    const length = o.length || 'medium';
    const racers = Math.max(12, o.count);
    const job = o.job || this.takeTrack(length, !!o.honey, racers) || this.newTrackJob(racers, length, !!o.honey);
    this._raceNewTrack(o, base, job, length, loader);
  }

  // A race built behind the loading splash. It goes on screen once it's
  // ready (its programs compiled) and is drawn a couple of times there
  // (textures up); then the splash fades, and as it does the track starts
  // printing itself
  _raceOn(cfg, loader) {
    let reveal;
    const revealed = new Promise((r) => (reveal = r));
    const frames = (n) => new Promise((res) => {
      const f = () => (--n <= 0 ? res() : requestAnimationFrame(f));
      requestAnimationFrame(f);
    });
    return new RaceStage(this, {
      ...cfg,
      quiet: true,
      revealed,
      onReady: async (st) => {
        if (st.disposed) return;
        this.app.setStage(st);
        this.raceStage = st;
        // drawn with everything showing (RaceStage.warmUp), then the build
        // takes over behind the splash, which then fades as it starts
        const undo = st.warmUp();
        await frames(3);
        undo();
        requestAnimationFrame(() => loader.done().then(reveal));
      },
    });
  }

  // A brand-new track: made and test-raced off the main thread (usually
  // made ahead already: prepTrack), then built once, behind the splash, with
  // its name on it
  async _raceNewTrack(o, base, job, length, loader, attempt = 0) {
    const p = o.profile;
    // the track's own place (saved with it); the race goes there unless
    // another was picked
    const own = (job.opts && job.opts.scene) || newTrackScene(job.seed);
    const scene = base.scene || own;
    const honey = !!(job.opts && job.opts.honey);
    const built = await job;
    if (!built.ok) {
      // nothing passed: one more go with a fresh design
      if (attempt < 1) return this._raceNewTrack(o, base, this.newTrackJob(job.opts.racers, length, honey), length, loader, attempt + 1);
      loader.remove();
      return this.home();
    }
    const rec = store.addTrack(p, { ...this.newTrackRecord(p, built, length), scene: own, ...(honey ? { honey: true } : {}) });
    loader.title(rec.name);
    loader.status('Here it comes!');
    // (it builds itself as a hologram, piece by piece, then turns solid: the
    // design's already passed its test run)
    this._raceOn({ ...base, scene, theme: base.theme || (honey ? 'honey' : null), honey, trackScene: own, seed: built.seed, length, build: { mode: 'search', validated: true }, onDone: (results) => this.results(results, o, rec) }, loader);
  }

  // ------------------------------------------------------------ results
  results(results, o, track) {
    const p = o.profile;
    recordRace(results, track);
    this.prepTrack(o.length || 'medium', !!o.honey, o.count);
    this.useStudio();
    const top = results.slice(0, 3).map((r) => r.def);
    this.studio.podium(top);
    const win = results[0];
    const myBest = results.find((r) => r.mine);
    const list = h('div', { class: 'results-list scroll' });
    for (const r of results) {
      list.appendChild(h('div', { class: 'res-row' + (r.mine ? ' mine' : '') }, h('div', { class: 'p' }, String(r.place)), chipFor(this.app, r.def), h('div', { class: 'nm' }, r.def.name), h('div', { class: 'tm' }, r.finished ? fmtTime(r.time) : '–')));
    }
    const fastest = results.slice().sort((a, b) => b.topSpeed - a.topSpeed)[0];
    const airiest = results.slice().sort((a, b) => b.bestAir - a.bestAir)[0];
    const bumpiest = results.slice().sort((a, b) => b.hits - a.hits)[0];
    const award = (r, text) => h('div', { class: 'award' }, chipFor(this.app, r.def), h('span', null, text));
    const awards = h(
      'div',
      { class: 'awards' },
      award(fastest, `Fastest: ${fastest.def.name} `),
      airiest.bestAir > 0.4 ? award(airiest, `Most air: ${airiest.def.name}`) : null,
      bumpiest.hits > 2 ? award(bumpiest, `Bumper car: ${bumpiest.def.name}`) : null,
    );
    // fill in the numbers after the names
    awards.children[0].lastChild.append(h('b', null, `${Math.round(fastest.topSpeed * 3.6)} km/h`));
    const won = win.mine;
    // the prize: a marble nobody on this device owns yet
    const owned = new Set(store.allMarbles().map((x) => x.def.id));
    const prizes = results.filter((r) => !r.mine && !owned.has(r.def.id));
    const canPick = won && prizes.length > 0;
    const headK = won ? 'You won!' : myBest ? `${myBest.def.name} came ${ordinal(myBest.place).join('')}` : 'Race over';
    const prize = canPick
      ? h(
          'button',
          { class: 'prize plastic pink tap', onclick: () => this.keepsies(results, o, track) },
          h('div', { class: 'prize-chips' }, prizes.slice(0, 5).map((r) => chipFor(this.app, r.def))),
          h('div', { class: 'prize-text' }, h('div', { class: 't' }, "Winner's pick!"), h('div', { class: 's' }, 'Choose a marble from this race to keep')),
          icon('next'),
        )
      : null;
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'results-head' }, h('div', { class: 'k shadowtext' }, headK), h('h1', null, `${win.def.name} wins!`)),
      prize,
      h(
        'div',
        { class: 'results-panel plastic night panel' },
        awards,
        list,
        h(
          'div',
          { class: 'row', style: { flexWrap: 'wrap', justifyContent: 'flex-end' } },
          h('div', { class: 'grow' }),
          h('button', { class: 'btn plastic white tap', onclick: () => this.home() }, icon('home'), 'Home'),
          h('button', { class: 'btn plastic tap', onclick: () => this.setup(o.picked) }, icon('track'), 'New race'),
          h('button', { class: 'btn plastic yellow tap', onclick: () => this.startRace({ ...o, track, first: false }) }, icon('restart'), 'Race again'),
        ),
      ),
    );
    this.showScreen(scr);
    if (canPick) this.announcer.say(`${win.def.name} wins! You get the winner's pick!`, 2);
    else if (won) this.announcer.say(`${win.def.name} wins!`, 2);
  }

  // the winner keeps one marble from the race
  keepsies(results, o, track) {
    const p = o.profile;
    const owned = new Set(store.allMarbles().map((x) => x.def.id));
    const others = results.filter((r) => !r.mine && !owned.has(r.def.id)).map((r) => r.def);
    if (!others.length) return this.results(results, o, track);
    // the prizes up on pedestals; tap one to look, then keep it
    let sel = 0;
    const shown = others.slice(0, 6);
    this.studio.lineup(shown, 0);
    const nm = h('div', { class: 'nm' });
    const sub = h('div', { class: 'blurb' });
    const show = () => {
      const d = shown[sel];
      nm.textContent = d.name;
      sub.textContent = (SKINS[d.skin]?.label || 'Marble') + ' · ' + (SIZES[d.size]?.label || '');
      this.studio.select(sel);
    };
    this.studio.onTap = (i) => {
      if (i >= 0) {
        sel = i;
        this.sound.pop();
        show();
      }
    };
    const take = () => {
      const copy = JSON.parse(JSON.stringify(shown[sel]));
      copy.id = 'm' + Date.now().toString(36);
      copy.record = { races: 0, wins: 0, podiums: 0, best: null };
      store.addMarble(p, copy);
      this.sound.fanfare();
      this.announcer.say(`${copy.name} is yours!`, 2);
      this.bag(copy.id);
    };
    const move = (d) => {
      sel = (sel + d + shown.length) % shown.length;
      this.sound.pop();
      show();
    };
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: () => this.results(results, o, track) }, icon('back'))),
      h('div', { class: 'ask' }, h('h1', { class: 'shadowtext' }, "Winner's pick!"), h('p', { class: 'shadowtext' }, 'Tap the marble you want to keep')),
      h('div', { class: 'pick-arrows' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Previous', onclick: () => move(-1) }, icon('back')), h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Next', onclick: () => move(1) }, icon('next'))),
      h(
        'div',
        { class: 'bottom', style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
        h('div', { class: 'pick-card plastic white panel' }, nm, sub),
        h('div', { class: 'center' }, h('button', { class: 'btn big plastic pink tap', onclick: take }, icon('star'), 'Keep this one!')),
      ),
    );
    this.showScreen(scr);
    show();
  }
}

function shade(hex) {
  const n = hexNum(hex);
  const r = ((n >> 16) & 255) * 0.62, g = ((n >> 8) & 255) * 0.62, b = (n & 255) * 0.62;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function hexNum(hex) {
  return parseInt(String(hex).replace('#', ''), 16);
}
