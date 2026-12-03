// The game: who's racing, new racers (name -> first marble -> its name -> a
// track of their own -> first race), home, the bag of marbles, the marble
// workshop, race setup, races, results and the winner's pick.

import { h, icon, ordinal, fmtTime } from './ui/dom.js';
import { store, recordRace } from './store.js';
import { Studio } from './stage/studio.js';
import { RaceStage } from './stage/raceStage.js';
import { Sound, Announcer } from './audio/audio.js';
import { chipFor } from './marbles/thumbs.js';
import { STYLES, STYLE_ORDER, makeMarble, randomMarble, randomName } from './marbles/catalog.js';
import { marbleStats, MATERIALS, SIZES } from './marbles/physics.js';
import { RNG, randomSeed } from './rng.js';
import { trackName } from './track/names.js';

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
    this.worker = null;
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
  }

  // how much of the screen's bottom the current UI covers (the studio frames
  // the marble above it)
  measureCover() {
    const el = this.screen;
    if (!el) return;
    const H = innerHeight;
    let top = H;
    for (const c of el.querySelectorAll('.sheet, .home-main, .bottom, .setup, .results-panel')) {
      const r = c.getBoundingClientRect();
      if (r.height > 0) top = Math.min(top, r.top);
    }
    this.studio.setCover(top < H ? (H - top) / H + 0.03 : 0.08);
  }

  useStudio() {
    if (this.app.stage !== this.studio) this.app.setStage(this.studio);
    this.studio.onTap = null;
  }

  // ------------------------------------------------------------ tracks
  buildTrack(seed, opts) {
    return new Promise((resolve) => {
      const id = ++this.jobId;
      try {
        if (!this.worker) {
          this.worker = new Worker(new URL('./track/trackWorker.js', import.meta.url), { type: 'module' });
          this.worker.onmessage = (e) => {
            const job = this.jobs.get(e.data.id);
            if (job) {
              this.jobs.delete(e.data.id);
              job(e.data);
            }
          };
        }
        this.jobs.set(id, resolve);
        this.worker.postMessage({ id, seed, opts });
      } catch (err) {
        // no workers: build here (blocks for a moment)
        import('./race/validate.js').then(({ validTrack }) => {
          const r = validTrack(seed, opts, 12);
          resolve({ ok: !!r.seed, seed: r.seed, name: r.result?.name });
        });
      }
    });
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
    this.title();
  }

  // Who's racing?
  title() {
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
    const scr = h(
      'div',
      { class: 'screen scr-title' },
      h('div', { class: 'hero' }, h('div', { class: 'logo' }, h('span', { class: 'l1' }, 'Marble'), h('span', { class: 'l2' }, 'Racers'))),
      h('div', { class: 'bottom center', style: { gap: '14px' } }, store.state.profiles.length ? h('h2', { class: 'shadowtext' }, "Who's racing?") : h('h2', { class: 'shadowtext' }, 'Make your racer to start'), h('div', { class: 'racers' }, cards)),
    );
    this.showScreen(scr);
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
      const seed = randomSeed();
      p._pendingTrack = this.buildTrack(seed, { racers: 12, length: 'medium' });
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
      h('div', { style: { margin: 'auto 0' } }, card),
    );
    this.showScreen(scr);
    setTimeout(() => input.focus(), 80);
  }

  // a row of very different marbles; the kid picks their first
  pickFirst(p) {
    this.useStudio();
    const rng = new RNG('first:' + p.id);
    const pool = rng.shuffle(['galaxy', 'lava', 'steel', 'planet', 'catseye', 'eye', 'disco', 'swirl']);
    const styles = ['ink', pool[0], 'voxel', pool[1], pool[2]];
    const defs = styles.map((s, i) => {
      const d = makeMarble(s, {}, rng.int(0, 1e6) + i);
      if (s === 'planet') d.knobs.p0 = rng.int(0, 3);
      return d;
    });
    let sel = 0;
    this.studio.lineup(defs, sel);
    const nm = h('div', { class: 'nm' });
    const blurb = h('div', { class: 'blurb' });
    const stats = h('div', { class: 'stats' });
    const show = () => {
      const d = defs[sel];
      const st = STYLES[d.style];
      nm.textContent = st.label;
      blurb.textContent = st.blurb;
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
    const input = h('input', { type: 'text', maxlength: 16, value: def.name || randomName(rng), autocomplete: 'off', enterkeyhint: 'done' });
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
          h('div', { class: 'row' }, input, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Another name', onclick: () => { input.value = randomName(new RNG(Math.random())); this.sound.pop(); } }, icon('dice'))),
          h('button', { class: 'btn big plastic night tap', onclick: finish }, 'Done', icon('check')),
        ),
      ),
    );
    this.showScreen(scr);
  }

  // their very own track, then straight into the first race
  async firstTrack(p, def) {
    const pending = p._pendingTrack || this.buildTrack(randomSeed(), { racers: 12, length: 'medium' });
    const fill = h('div', { class: 'fill' });
    const lab = h('div', { class: 'trackname' }, '…');
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'building plastic green panel' }, h('h2', null, `Building ${p.name}'s track`), h('div', { class: 'lane' }, fill, h('div', { class: 'roll' })), lab),
    );
    this.showScreen(scr);
    this.studio.single(def, { color: 0x21b573 });
    let f = 0;
    const tick = setInterval(() => {
      f = Math.min(92, f + 7 + Math.random() * 6);
      fill.style.width = f + '%';
    }, 260);
    const built = await pending;
    clearInterval(tick);
    fill.style.width = '100%';
    delete p._pendingTrack;
    if (!built.ok) {
      lab.textContent = 'Trying another design…';
      p._pendingTrack = this.buildTrack(randomSeed(), { racers: 12, length: 'medium' });
      return this.firstTrack(p, def);
    }
    const rec = store.addTrack(p, this.newTrackRecord(p, built, 'medium'));
    lab.textContent = rec.name;
    this.announcer.say(`${p.name}'s track is ready! It's called ${rec.name}.`, 2);
    setTimeout(() => this.startRace({ profile: p, track: rec, picked: [def], count: store.settings.racers || 12, first: true }), 1700);
  }

  // ------------------------------------------------------------ home
  home() {
    const p = store.profile();
    if (!p) return this.title();
    this.useStudio();
    const fav = p.marbles.find((m) => m.id === p.favorite) || p.marbles[0];
    if (!fav) return this.pickFirst(p);
    this.studio.single(fav, { color: hexNum(p.color) });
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
        const st = STYLES[sel.style];
        info.append(
          h(
            'div',
            { class: 'row', style: { flexWrap: 'wrap' } },
            h('div', { class: 'grow' }, h('h2', null, sel.name), h('p', { style: { fontWeight: 700, opacity: 0.8 } }, `${st.label} · ${SIZES[sel.size].label} · ${rec.races} race${rec.races === 1 ? '' : 's'}, ${rec.wins} win${rec.wins === 1 ? '' : 's'}`)),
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
    this.useStudio();
    const isNew = !orig;
    let def = orig ? JSON.parse(JSON.stringify(orig)) : randomMarble('ws' + Date.now());
    if (isNew) def.name = randomName(new RNG(Math.random()));
    this.studio.single(def, { color: hexNum(p.color) });
    let tab = 'style';
    const body = h('div', { class: 'scroll', style: { minHeight: '9rem' } });
    const tabs = h('div', { class: 'tabs' });
    const statsRow = h('div', { class: 'stats', style: { display: 'grid', gridTemplateColumns: 'repeat(5,1fr)', gap: '8px' } });
    const update = (rebuild = true) => {
      if (rebuild) this.studio.swap(def);
      statsRow.innerHTML = '';
      const ms = marbleStats(def);
      for (const [k, lab] of STAT_LABELS) statsRow.appendChild(h('div', { class: 'stat' }, h('div', { class: 'lab' }, lab), h('div', { class: 'bar', style: { background: 'rgba(255,255,255,0.15)' } }, h('i', { vars: { '--v': ms[k] }, style: { background: 'var(--gate)' } }))));
    };
    const TABS = [['style', 'Style'], ['colors', 'Colours'], ['inside', 'Details'], ['size', 'Size & stuff'], ['name', 'Name']];
    const drawTabs = () => {
      tabs.innerHTML = '';
      for (const [k, lab] of TABS) {
        if (k === 'inside' && !STYLES[def.style].knobs.length) continue;
        tabs.appendChild(h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; drawTabs(); drawBody(); } }, lab));
      }
    };
    const drawBody = () => {
      body.innerHTML = '';
      const st = STYLES[def.style];
      if (tab === 'style') {
        const g = h('div', { class: 'styles-grid' });
        for (const s of STYLE_ORDER) {
          const sample = makeMarble(s, { colors: STYLES[s].family === 'glass' && (s === 'ink' || s === 'opal') ? undefined : def.colors }, 3);
          g.appendChild(
            h('div', { class: 'style-tile tap' + (s === def.style ? ' on' : ''), onclick: () => {
              const fresh = makeMarble(s, { colors: sample.colors, size: s === 'voxel' ? 'mini' : def.size === 'mini' && def.style === 'voxel' ? 'std' : def.size, name: def.name, id: def.id }, def.seed);
              fresh.record = def.record;
              fresh.material = STYLES[s].material;
              def = fresh;
              this.sound.pop();
              update();
              drawTabs();
              drawBody();
            } }, chipFor(this.app, sample), h('span', null, STYLES[s].label)),
          );
        }
        body.appendChild(g);
      } else if (tab === 'colors') {
        const names = st.family === 'glass' ? ['Colour one', 'Colour two', 'Colour three'] : ['Main', 'Second', 'Third'];
        const used = colorSlots(def.style);
        used.forEach((slot) => {
          const row = h('div', { class: 'colorrow' }, h('div', { class: 'lab' }, names[slot]));
          for (const c of SWATCHES) {
            row.appendChild(h('button', { class: 'swatch' + (def.colors[slot] === c ? ' on' : ''), vars: { '--c': c }, 'aria-label': c, onclick: () => { def.colors[slot] = c; update(); drawBody(); } }));
          }
          body.appendChild(row);
        });
        if (st.family === 'glass') {
          const row = h('div', { class: 'colorrow' }, h('div', { class: 'lab' }, 'Glass'));
          for (const c of TINTS) row.appendChild(h('button', { class: 'swatch' + (def.tint === c ? ' on' : ''), vars: { '--c': c }, 'aria-label': 'glass ' + c, onclick: () => { def.tint = c; update(); drawBody(); } }));
          body.appendChild(row);
        }
        if (!used.length && st.family !== 'glass') body.appendChild(h('p', null, 'This style picks its own colours. Try the Details tab.'));
      } else if (tab === 'inside') {
        for (const [k, lab, lo, hi] of st.knobs) {
          const inp = h('input', { type: 'range', min: lo, max: hi, step: (hi - lo) / 100, value: def.knobs[k] ?? lo });
          inp.oninput = () => {
            def.knobs[k] = +inp.value;
            this.studio.views[0] && this._liveKnob(def);
          };
          inp.onchange = () => update();
          body.appendChild(h('div', { class: 'slider' }, h('div', { class: 'lab' }, lab), inp));
        }
        body.appendChild(h('button', { class: 'btn small plastic white tap', style: { alignSelf: 'flex-start', marginTop: '6px' }, onclick: () => { def.seed = Math.floor(Math.random() * 1000); update(); } }, icon('dice'), 'Mix it up'));
      } else if (tab === 'size') {
        const sizes = h('div', { class: 'seg' });
        for (const k of Object.keys(SIZES)) sizes.appendChild(h('button', { class: def.size === k ? 'on' : '', onclick: () => { def.size = k; update(false); drawBody(); } }, SIZES[k].label));
        const mats = h('div', { class: 'seg' });
        for (const k of Object.keys(MATERIALS)) mats.appendChild(h('button', { class: def.material === k ? 'on' : '', onclick: () => { def.material = k; update(false); drawBody(); } }, MATERIALS[k].label, h('small', null, matNote(k))));
        body.append(h('h3', null, 'How big'), sizes, h('h3', { style: { marginTop: '8px' } }, 'Made of'), mats);
      } else if (tab === 'name') {
        const inp = h('input', { type: 'text', maxlength: 16, value: def.name, style: { fontFamily: 'var(--display)', fontSize: '2rem', padding: '0.2em 0.4em', borderRadius: '14px', border: '0', width: '100%' } });
        inp.oninput = () => (def.name = inp.value.slice(0, 16));
        body.append(h('div', { class: 'row' }, inp, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Another name', onclick: () => { def.name = randomName(new RNG(Math.random())); inp.value = def.name; } }, icon('dice'))));
      }
    };
    const save = () => {
      def.name = (def.name || '').trim() || randomName(new RNG(Math.random()));
      store.updateMarble(p, def);
      this.sound.pop();
      this.announcer.say(isNew ? `${def.name} joins the bag!` : `${def.name} looks great!`);
      this.bag(def.id);
    };
    const surprise = () => {
      const r = randomMarble('s' + Math.random());
      r.id = def.id;
      r.name = def.name;
      r.record = def.record;
      def = r;
      this.sound.pop();
      update();
      drawTabs();
      drawBody();
    };
    update(false);
    drawTabs();
    drawBody();
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: () => (isNew ? this.home() : this.bag(orig.id)) }, icon('back')), h('h2', { class: 'shadowtext' }, isNew ? 'New marble' : 'Change it'), h('div', { class: 'grow' }), h('button', { class: 'btn small plastic white tap', onclick: surprise }, icon('dice'), 'Surprise me')),
      h('div', { class: 'sheet night' }, tabs, body, statsRow, h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', { class: 'btn plastic yellow tap', onclick: save }, icon('check'), isNew ? 'Put it in the bag' : 'Save'))),
    );
    this.showScreen(scr);
  }

  _liveKnob(def) {
    const v = this.studio.views[0];
    if (!v || !v.mat.uniforms) return;
    const k = def.knobs;
    v.mat.uniforms.uP.value.set(k.p0 ?? 0, k.p1 ?? 0, k.p2 ?? 1, k.p3 ?? 0);
    if (k.glow !== undefined) v.mat.uniforms.uGlow.value = k.glow;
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
    const lineup = () => {
      const defs = all.filter((x) => chosen.has(x.def.id)).map((x) => x.def);
      if (defs.length) this.studio.lineup(defs.slice(0, 6), 0);
    };
    const n = h('div', { class: 'n' });
    const picked = h('div', { class: 'picked' });
    const tracks = h('div', { class: 'track-pick scroll', style: { maxHeight: '30vh' } });
    const drawCount = () => {
      n.textContent = String(count);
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
      const row = (id, name, sub) =>
        h('div', { class: 'track-row tap' + (trackSel === id ? ' on' : ''), onclick: () => { trackSel = id; this.sound.pop(); drawTracks(); } }, icon(id === 'new' ? 'dice' : 'track'), h('div', null, h('div', { class: 'tn' }, name), h('div', { class: 'ts' }, sub)));
      tracks.appendChild(row('new', 'A brand-new track', 'Made up just now, never raced'));
      for (const t of p.tracks) tracks.appendChild(row(t.id, t.name, t.best ? `Record ${fmtTime(t.best.time)} by ${t.best.name}` : 'No record yet'));
    };
    const lenSeg = h('div', { class: 'seg' });
    const drawLen = () => {
      lenSeg.innerHTML = '';
      for (const [k, lab, sub] of [['short', 'Short', 'about 40 s'], ['medium', 'Medium', 'about a minute'], ['long', 'Long', 'over a minute']]) {
        lenSeg.appendChild(h('button', { class: length === k ? 'on' : '', onclick: () => { length = k; store.setSetting('length', k); drawLen(); } }, lab, h('small', null, sub)));
      }
    };
    drawCount();
    drawPicked();
    drawTracks();
    drawLen();
    lineup();
    const go = () => {
      store.setSetting('racers', count);
      const defs = all.filter((x) => chosen.has(x.def.id)).map((x) => x.def);
      const track = trackSel === 'new' ? null : p.tracks.find((t) => t.id === trackSel);
      this.startRace({ profile: p, track, picked: defs, count, length });
    };
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Home', onclick: () => this.home() }, icon('back')), h('h2', { class: 'shadowtext' }, 'Race day')),
      h(
        'div',
        { class: 'setup' },
        h('div', { class: 'panel plastic white' }, h('h3', null, 'Where'), tracks, h('div', { class: trackSel === 'new' ? '' : '' }, lenSeg)),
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
    );
    this.showScreen(scr);
  }

  // ------------------------------------------------------------ race
  async startRace(o) {
    const p = o.profile;
    let track = o.track;
    if (!track) {
      // make one first
      const fill = h('div', { class: 'fill' });
      this.showScreen(h('div', { class: 'screen' }, h('div', { class: 'building plastic green panel' }, h('h2', null, 'Building a new track'), h('div', { class: 'lane' }, fill, h('div', { class: 'roll' })))));
      let f = 0;
      const tick = setInterval(() => {
        f = Math.min(92, f + 8 + Math.random() * 7);
        fill.style.width = f + '%';
      }, 240);
      let built = await this.buildTrack(randomSeed(), { racers: Math.max(12, o.count), length: o.length || 'medium' });
      if (!built.ok) built = await this.buildTrack(randomSeed(), { racers: Math.max(12, o.count), length: o.length || 'medium' });
      clearInterval(tick);
      if (!built.ok) return this.home();
      track = store.addTrack(p, this.newTrackRecord(p, built, o.length || 'medium'));
    }
    // the field: picked marbles + random fill
    const defs = o.picked.map((d) => d);
    const names = new Set(defs.map((d) => d.name));
    const rng = new RNG('field' + Date.now());
    let k = 0;
    while (defs.length < o.count) {
      const d = randomMarble('f' + rng.int(0, 1e9) + ':' + k++);
      if (names.has(d.name)) d.name = d.name + ' ' + String.fromCharCode(66 + (k % 20));
      names.add(d.name);
      defs.push(d);
    }
    const mine = new Set(o.picked.map((d) => d.id));
    const owners = new Map();
    for (const x of store.allMarbles()) owners.set(x.def.id, x.owner.name);
    const cfg = {
      seed: track.seed,
      length: track.length,
      defs,
      mine,
      owners,
      ownerName: o.first ? p.name : null,
      onDone: (results) => this.results(results, o, track),
      onQuit: () => this.home(),
    };
    this.app.setStage(null);
    const stage = new RaceStage(this, cfg);
    this.app.setStage(stage);
    this.raceStage = stage;
  }

  // ------------------------------------------------------------ results
  results(results, o, track) {
    const p = o.profile;
    recordRace(results, track);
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
    const keepBtn = won ? h('button', { class: 'btn plastic pink tap', onclick: () => this.keepsies(results, o, track) }, icon('star'), "Winner's pick") : null;
    const headK = won ? 'You won!' : myBest ? `${myBest.def.name} came ${ordinal(myBest.place).join('')}` : 'Race over';
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'results-head' }, h('div', { class: 'k shadowtext' }, headK), h('h1', null, `${win.def.name} wins!`)),
      h(
        'div',
        { class: 'results-panel plastic night panel' },
        awards,
        list,
        h(
          'div',
          { class: 'row', style: { flexWrap: 'wrap', justifyContent: 'flex-end' } },
          keepBtn,
          h('div', { class: 'grow' }),
          h('button', { class: 'btn plastic white tap', onclick: () => this.home() }, icon('home'), 'Home'),
          h('button', { class: 'btn plastic tap', onclick: () => this.setup(o.picked) }, icon('track'), 'New race'),
          h('button', { class: 'btn plastic yellow tap', onclick: () => this.startRace({ ...o, track, first: false }) }, icon('restart'), 'Race again'),
        ),
      ),
    );
    this.showScreen(scr);
    if (won) this.announcer.say(`${win.def.name} wins! You get the winner's pick!`, 2);
  }

  // the winner keeps one marble from the race
  keepsies(results, o, track) {
    const p = o.profile;
    const others = results.filter((r) => !r.mine).map((r) => r.def);
    if (!others.length) return;
    const grid = h('div', { class: 'bag-grid' });
    let sel = others[0];
    this.studio.single(sel, { color: 0xff4f9a });
    const draw = () => {
      grid.innerHTML = '';
      for (const d of others) {
        grid.appendChild(h('div', { class: 'bag-item tap' + (d === sel ? ' on' : ''), onclick: () => { sel = d; this.sound.pop(); this.studio.single(d, { color: 0xff4f9a }); draw(); } }, chipFor(this.app, d), h('div', { class: 'nm' }, d.name)));
      }
    };
    draw();
    const take = () => {
      const copy = JSON.parse(JSON.stringify(sel));
      copy.id = 'm' + Date.now().toString(36);
      copy.record = { races: 0, wins: 0, podiums: 0, best: null };
      store.addMarble(p, copy);
      this.announcer.say(`${copy.name} is yours!`, 2);
      this.bag(copy.id);
    };
    const scr = h(
      'div',
      { class: 'screen' },
      h('div', { class: 'top' }, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: () => this.results(results, o, track) }, icon('back')), h('h2', { class: 'shadowtext' }, "Winner's pick: keep one!")),
      h('div', { class: 'sheet night' }, h('div', { class: 'scroll' }, grid), h('div', { class: 'row' }, h('div', { class: 'grow' }), h('button', { class: 'btn plastic yellow tap', onclick: take }, icon('check'), 'Keep it'))),
    );
    this.showScreen(scr);
  }
}

// which colour slots a style actually uses
function colorSlots(style) {
  return {
    catseye: [0, 1], swirl: [0, 1, 2], galaxy: [0, 1], lava: [0, 1], figure: [0], solid: [0, 1], pearl: [0], steel: [0], agate: [0, 1, 2], eye: [0], wood: [0], candy: [0, 1], disco: [0], confetti: [0], voxel: [0, 1, 2],
  }[style] || [];
}

function matNote(k) {
  return { glass: 'all-rounder', crystal: 'smooth', steel: 'heavy', rubber: 'bouncy', wood: 'light', stone: 'solid', shell: 'hollow', brick: 'rattly' }[k] || '';
}

function shade(hex) {
  const n = hexNum(hex);
  const r = ((n >> 16) & 255) * 0.62, g = ((n >> 8) & 255) * 0.62, b = (n & 255) * 0.62;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function hexNum(hex) {
  return parseInt(String(hex).replace('#', ''), 16);
}
