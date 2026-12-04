// The broadcast overlay: LIVE bug + race clock, the standings tower, the
// lower third for the marble the camera is on, the progress strip, camera
// buttons, callouts and the countdown.

import { h, icon, ordinal, fmtTime } from './dom.js';
import { chipFor } from '../marbles/thumbs.js';
import { marbleStats } from '../marbles/physics.js';
import { swatchOf, upgradeDef } from '../marbles/catalog.js';

const ROW = 2.05 * 16 + 3; // px per tower row (approx; recomputed from layout)

export class Hud {
  constructor(game, race, opts) {
    this.game = game;
    this.app = game.app;
    this.race = race;
    this.opts = opts;
    this.focus = null;
    this.t = 0;
    this.towerT = 0;
    const tr = race.track;
    // tower rows
    this.rows = new Map();
    const tower = h('div', { class: 'tower' });
    for (const r of race.racers) {
      const mine = opts.mine.has(r.def.id);
      const row = h(
        'div',
        { class: 'tr' + (mine ? ' mine' : ''), onclick: () => opts.onFocus(r) },
        h('div', { class: 'pos' }, '–'),
        chipFor(this.app, r.def),
        h('div', { class: 'nm' }, r.name),
        h('div', { class: 'gap' }, ''),
      );
      row.style.position = 'absolute';
      row.style.left = '0';
      row.style.right = '0';
      tower.appendChild(row);
      this.rows.set(r, { el: row, pos: row.children[0], gap: row.children[3], y: -1, mine });
    }
    // the tower shows the top three and your marbles (and the one being
    // watched); a handle under it opens it out to everyone
    this.towerAll = false;
    this.towerMore = h('button', { class: 'tower-more tap', onclick: () => { this.towerAll = !this.towerAll; this.towerT = 0; } }, '');
    tower.appendChild(this.towerMore);
    this.tower = tower;
    // lower third
    this.lowerPlace = h('div', { class: 'place slant' }, h('span', null, '1', h('sup', null, 'st')));
    this.lowerChip = h('div', { class: 'chip' });
    this.lowerName = h('div', { class: 'nm' }, '');
    this.lowerSub = h('div', { class: 'sub' }, '');
    this.lowerSpeed = h('b', null, '0');
    this.lower = h(
      'div',
      { class: 'lower' },
      this.lowerPlace,
      h('div', { class: 'card slant' }, h('div', { class: 'row', style: { gap: '12px' } }, this.lowerChip, h('div', null, this.lowerName, this.lowerSub))),
      h('div', { class: 'speed slant' }, h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end' } }, this.lowerSpeed, h('span', null, 'km/h'))),
    );
    // progress strip
    this.strip = h('div', { class: 'strip' }, h('div', { class: 'line' }), h('div', { class: 'flag' }));
    this.dots = new Map();
    // feature names along the strip, never touching each other
    let lastX = -99;
    for (const f of tr.features) {
      if (f.label === 'FINISH') continue;
      const x = ((f.s0 + f.s1) / 2 / tr.finishS) * 100;
      if (x > 95 || x - lastX < 13) continue;
      lastX = x;
      this.strip.appendChild(h('div', { class: 'feat', style: { left: x + '%' } }, prettyFeature(f.label)));
    }
    for (const r of race.racers) {
      const mine = opts.mine.has(r.def.id);
      const d = h('div', { class: 'dot' + (mine ? ' mine' : '') });
      d.style.background = dotColor(r.def);
      this.strip.appendChild(d);
      this.dots.set(r, d);
    }
    // camera buttons (labelled); phones get one button that cycles
    this.modes = [['tv', 'tv', 'TV'], ['follow', 'follow', 'Follow'], ['pov', 'pov', 'Ride along'], ['free', 'free', 'Look around']];
    const cam = (mode, ic, label) =>
      h('button', { class: 'cam-' + mode, 'aria-label': label, title: label, onclick: () => opts.onCamera(mode) }, icon(ic), h('span', null, label));
    this.camCycle = h('button', { class: 'cam-cycle', onclick: () => {
      const i = this.modes.findIndex((m) => m[0] === this.camMode);
      opts.onCamera(this.modes[(i + 1) % this.modes.length][0]);
    } });
    this.cams = h('div', { class: 'cams' }, this.modes.map(([m, ic, lab]) => cam(m, ic, lab)), this.camCycle);
    // pause menu: speed, sound, leave
    this.pauseBtn = h('button', { class: 'pausebtn', 'aria-label': 'Pause', onclick: () => opts.onPause(true) }, icon('pause'));
    this.speedBtn = h('button', { class: 'btn plastic tap', onclick: () => opts.onSpeed() }, 'Speed 1×');
    this.soundBtn = h('button', { class: 'btn plastic tap', onclick: () => opts.onSound() }, icon('sound'), 'Sound on');
    this.menu = h(
      'div',
      { class: 'pausemenu hide' },
      h(
        'div',
        { class: 'panel plastic night' },
        h('h2', null, 'Paused'),
        h('button', { class: 'btn big plastic yellow tap', onclick: () => opts.onPause(false) }, icon('play'), 'Keep watching'),
        h('div', { class: 'row', style: { justifyContent: 'center', flexWrap: 'wrap' } }, this.speedBtn, this.soundBtn),
        h('button', { class: 'btn plastic white tap', onclick: () => opts.onQuit() }, icon('home'), 'Leave race'),
      ),
    );
    // bug
    this.clock = h('div', { class: 'clock slant' }, h('span', null, '0.00'));
    // laps: the leader's lap, "Final lap" when it comes
    this.lapEl = race.laps > 1 ? h('div', { class: 'lap slant' }, h('span', null, `Lap 1/${race.laps}`)) : null;
    this.bug = h('div', { class: 'bug' }, h('div', { class: 'live slant' }, h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('i'), 'Live')), h('div', { class: 'name slant' }, h('span', null, tr.name)), this.lapEl, this.clock);
    this.calloutEl = h('div', { class: 'callout' }, h('div', { class: 'in' }));
    this.countEl = h('div', { class: 'countdown' });
    this.introEl = h('div', { class: 'intro-title hide' });
    this.root = h('div', { class: 'hud' }, this.bug, this.tower, this.strip, this.lower, this.cams, this.pauseBtn, this.calloutEl, this.countEl, this.introEl, this.menu);
    this.setCamera(opts.camera || 'tv');
    this.broadcast(false);
  }

  // during the intro fly-over only the title shows
  broadcast(on) {
    for (const el of [this.bug, this.tower, this.strip, this.lower]) el.classList.toggle('hide', !on);
  }

  showIntro(trackName, owner) {
    this.introEl.classList.remove('hide');
    this.introEl.innerHTML = '';
    this.introEl.append(h('div', { class: 'k shadowtext' }, owner ? `${owner}'s track` : 'Welcome to'), h('h1', { class: 'shadowtext' }, trackName));
  }

  hideIntro() {
    this.introEl.classList.add('hide');
  }

  setCamera(mode) {
    this.camMode = mode;
    for (const b of this.cams.children) b.classList.toggle('on', b.classList.contains('cam-' + mode));
    const m = this.modes.find((x) => x[0] === mode) || this.modes[0];
    this.camCycle.replaceChildren(icon(m[1]), h('span', null, m[2]));
  }

  setPaused(p) {
    this.menu.classList.toggle('hide', !p);
  }

  setSpeed(s) {
    this.speedBtn.textContent = 'Speed ' + (s === 1 ? '1×' : s < 1 ? '½×' : '2×');
  }

  setSound(on) {
    this.soundBtn.replaceChildren(icon(on ? 'sound' : 'mute'), on ? 'Sound on' : 'Sound off');
  }

  setFocus(r) {
    if (this.focus === r) return;
    this.focus = r;
    this.lowerChip.replaceWith((this.lowerChip = chipFor(this.app, r.def)));
    this.lowerName.textContent = r.name;
    const st = marbleStats(r.def);
    const mine = this.opts.mine.has(r.def.id);
    this.lowerSub.textContent = (mine ? (this.opts.ownerOf(r.def) || 'Your') + "'s marble · " : '') + 'speed ' + st.speed + ' · grip ' + st.grip + ' · bounce ' + st.bounce;
    for (const [rr, row] of this.rows) row.el.classList.toggle('focus', rr === r);
  }

  // low: sit just above the lower third (when the shot's action is up top)
  callout(html, low = false) {
    const el = this.calloutEl;
    el.firstChild.innerHTML = html;
    el.classList.toggle('low', low);
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  countdown(n) {
    this.countEl.innerHTML = '';
    const go = n === 0;
    const el = h('div', { class: 'n pop' + (go ? ' go' : '') }, go ? 'Go!' : String(n));
    this.countEl.appendChild(el);
  }

  update(dt) {
    const race = this.race;
    this.t += dt;
    this.clock.firstChild.textContent = fmtTime(race.state === 'grid' || race.state === 'countdown' ? 0 : race.t);
    if (this.lapEl && race.leader) {
      const lap = Math.min(race.laps, (race.leader.finished ? race.laps - 1 : race.leader.lap) + 1);
      const txt = lap === race.laps ? 'Final lap' : `Lap ${lap}/${race.laps}`;
      if (this.lapEl.firstChild.textContent !== txt) {
        this.lapEl.firstChild.textContent = txt;
        this.lapEl.classList.toggle('final', lap === race.laps);
      }
    }
    const f = this.focus;
    if (f) {
      this.lowerSpeed.textContent = String(Math.round(f.speed * 3.6));
      const [n, suf] = ordinal(f.place);
      const ps = this.lowerPlace.firstChild;
      if (ps.firstChild.textContent !== String(n)) {
        ps.firstChild.textContent = String(n);
        ps.lastChild.textContent = suf;
      }
    }
    this.towerT -= dt;
    if (this.towerT > 0) return;
    this.towerT = 0.45; // a broadcast tower settles, it doesn't flicker
    // tower: order and gaps
    const rowH = this.tower.firstChild ? this.tower.firstChild.offsetHeight + 3 : ROW;
    let shown = 0;
    race.order.forEach((r, i) => {
      const row = this.rows.get(r);
      const visible = this.towerAll || i < 3 || r === this.focus || row.mine;
      row.el.classList.toggle('gone', !visible);
      const y = (visible ? shown++ : Math.max(0, shown - 1)) * rowH;
      if (row.y !== y) {
        row.el.style.transform = `translateY(${y}px) skewX(-12deg)`;
        row.y = y;
      }
      row.pos.textContent = String(i + 1);
      row.el.classList.toggle('p1', i === 0);
      row.el.classList.toggle('done', r.finished);
      let g = '';
      if (r.finished) g = i === 0 ? fmtTime(r.finishTime) : '+' + (r.finishTime - race.winnerTime).toFixed(2);
      else if (i === 0 || race.state !== 'running') g = '';
      else g = '+' + Math.max(0, r.gap).toFixed(1);
      if (row.gap.textContent !== g) row.gap.textContent = g;
    });
    const hidden = race.order.length - shown;
    this.towerMore.style.display = hidden > 0 || this.towerAll ? '' : 'none';
    this.towerMore.textContent = this.towerAll ? 'Fewer' : `All ${race.order.length}`;
    this.towerMore.style.transform = `translateY(${shown * rowH}px) skewX(-12deg)`;
    this.tower.style.height = shown * rowH + (this.towerMore.style.display === 'none' ? 0 : 30) + 'px';
    // strip
    const fin = race.track.finishS;
    for (const [r, d] of this.dots) {
      const x = Math.max(0, Math.min(1, (r.finished ? fin : r.s) / fin)) * 100;
      d.style.left = x + '%';
    }
  }
}

function prettyFeature(label) {
  const map = { 'THE SPIRAL': 'Spiral', 'THE FUNNEL': 'Funnel', 'LOOP-THE-LOOP': 'Loop', 'BIG AIR': 'Jump', PLINKO: 'Plinko', 'THE DROP': 'Drop', 'PINBALL ALLEY': 'Bumpers', WINDMILLS: 'Windmills', 'BOOST STRIP': 'Boost', 'THE TUMBLER': 'Tumbler', 'THE RAILS': 'Rails', 'THE ROLLERS': 'Bumps', 'WRECKING BALLS': 'Wrecking balls', 'RED LIGHT': 'Red light', 'SLIME TANK': 'Slime', 'THE PLAYFIELD': 'Playfield' };
  return map[label] || label;
}

export function dotColor(def) {
  return swatchOf(upgradeDef(def));
}

export { prettyFeature };
