// The marble workshop: pick a look, then change everything about it.
//   Look      categories of skins (glass, painted, metal, pearl & glow, stone
//             & wood, space, sports, critters, yummy, bricks)
//   Colours   every colour the design uses, each with a dense picker
//   Fade      gradient: none / fade / glow spot / spiral / rainbow, up to
//             five stops you can slide, and a centre you drag on the marble
//   Pattern   paint a pattern (opaque) or choose what's inside (glass),
//             with size / twist / strength
//   Bricks    brick ball patterns, brick size, studs
//   Oddballs  each its own: the disco ball's tiles, the jelly's wobble, the
//             spikes (or fluff), who's in the hamster ball, how many bands,
//             the dice's sides
//   Finish    shine, metal, pearl, glitter, glow, frost
//   Extras    a face (googly eyes and friends) and a trail it leaves
//   Size      size and what it's made of (how it races)
//   Name

import { h, icon } from './dom.js';
import { colorPicker } from './colorpicker.js';
import { chipFor } from '../marbles/thumbs.js';
import { CATEGORIES, SKINS, SKIN_ORDER, PATTERN_MENU, INTERIOR_MENU, GRADIENT_KINDS, BRICK_MODES, CRITTER_MENU, FACE_MENU, TRAIL_MENU, fromSkin, randomMarble, upgradeDef } from '../marbles/catalog.js';
import { marbleName } from '../names/marbleNames.js';
import { marbleStats, MATERIALS, SIZES } from '../marbles/physics.js';
import { RNG } from '../rng.js';
import { MARBLE_SIDE } from '../materials/matrix.js';

const STAT_LABELS = [['speed', 'Speed'], ['grip', 'Grip'], ['bounce', 'Bounce'], ['weight', 'Weight'], ['size', 'Size']];

const clone = (o) => JSON.parse(JSON.stringify(o));

export function openWorkshop(game, orig, { onSave, onBack, profileColor }) {
  const app = game.app;
  const studio = game.studio;
  const isNew = !orig;
  let def = orig ? clone(upgradeDef(orig)) : randomMarble('ws' + Date.now());
  if (isNew) def.name = marbleName(def, new RNG(String(Math.random())));
  game.useStudio();
  studio.single(def, { color: profileColor });
  const view = () => studio.views[0];
  let tab = 'look';
  let cat = SKINS[def.skin]?.cat || 'glass';
  let openSlot = null; // which colour row has its picker open
  let gradSel = 0; // selected gradient stop

  // ------------------------------------------------------------------
  const body = h('div', { class: 'scroll ws-body' });
  const tabs = h('div', { class: 'tabs' });
  const stats = h('div', { class: 'ws-stats' });
  const live = () => {
    view() && view().setDef(def);
  };
  const updateStats = () => {
    stats.innerHTML = '';
    const ms = marbleStats(def);
    for (const [k, lab] of STAT_LABELS) stats.appendChild(h('div', { class: 'stat' }, h('div', { class: 'lab' }, lab), h('div', { class: 'bar' }, h('i', { vars: { '--v': ms[k] } }))));
  };
  const changed = (rebuildTabs = false) => {
    live();
    updateStats();
    if (rebuildTabs) drawTabs();
  };

  const TABS = () => {
    const t = [['look', 'Look'], ['colors', 'Colours']];
    if (def.type === 'odd') t.push(['odd', { disco: 'Tiles', jelly: 'Wobble', spiky: def.odd.style === 'fluff' ? 'Fluff' : 'Spikes', hamster: "Who's inside", bands: 'Bands', dice: 'Dice' }[def.odd.kind] || 'Shape']);
    else if (def.type !== 'bricks') t.push(['fade', 'Fade'], ['pattern', def.type === 'glass' ? 'Inside' : 'Pattern']);
    else t.push(['bricks', 'Bricks']);
    t.push(['finish', 'Finish'], ['extras', 'Extras'], ['size', 'Size & stuff'], ['name', 'Name']);
    return t;
  };
  const drawTabs = () => {
    tabs.innerHTML = '';
    for (const [k, lab] of TABS()) {
      tabs.appendChild(h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; openSlot = null; drawTabs(); drawBody(); studio.holdSpin = k === 'fade'; } }, lab));
    }
  };

  // ------------------------------------------------------------------ tabs
  const slider = (label, min, max, step, value, onInput, fmt = null) => {
    const out = h('span', { class: 'val' }, fmt ? fmt(value) : '');
    const inp = h('input', { type: 'range', min, max, step, value });
    // the filled part of the track follows the thumb
    const fill = () => inp.style.setProperty('--p', ((+inp.value - min) / (max - min)) * 100 + '%');
    fill();
    inp.oninput = () => {
      onInput(+inp.value);
      fill();
      if (fmt) out.textContent = fmt(+inp.value);
    };
    inp.onchange = () => updateStats();
    return h('div', { class: 'slider' }, h('div', { class: 'lab' }, label, out), inp);
  };
  const chips = (items, current, onPick, cls = 'seg') => {
    const row = h('div', { class: cls });
    for (const [k, lab] of items) row.appendChild(h('button', { class: k === current ? 'on' : '', onclick: () => onPick(k) }, lab));
    return row;
  };

  function look() {
    const catRow = chips(CATEGORIES, cat, (k) => { cat = k; drawBody(); }, 'tabs cats');
    const grid = h('div', { class: 'styles-grid' });
    for (const k of SKIN_ORDER.filter((s) => SKINS[s].cat === cat)) {
      const sample = fromSkin(k, {}, 3);
      grid.appendChild(
        h('div', { class: 'style-tile tap' + (k === def.skin ? ' on' : ''), onclick: () => {
          const keep = { id: def.id, name: def.name, record: def.record };
          const size = SKINS[k].size || (def.type === 'bricks' ? 'std' : def.size);
          def = fromSkin(k, { id: keep.id, name: keep.name, size, face: def.face, trail: def.trail }, def.seed);
          def.record = keep.record;
          game.sound.pop();
          changed(true);
          drawBody();
        } }, chipFor(app, sample), h('span', null, SKINS[k].label)),
      );
    }
    return [catRow, grid];
  }

  // which colours matter for this design, with friendly names
  function colourSlots() {
    const out = [];
    if (def.type === 'glass') {
      out.push(['tint', 'Glass']);
      const id = def.inner.id;
      const n = { none: 0, bubbles: 0, petals: 2, ribbons: 4, ink: def.inner.twist > 0.5 ? 4 : 0, galaxy: 2, lava: 2, opal: 1, core: 2, figure: 1, glitter: 2, aurora: 2, snow: 1, helix: 3, smoke: 2, shells: 0 }[id] ?? 2;
      for (let i = 0; i < n; i++) out.push([i, ['Inside colour', 'Second colour', 'Third colour', 'Fourth colour'][i]]);
    } else if (def.type === 'odd') {
      const k = def.odd.kind;
      const names = { disco: def.odd.style === 'color' ? ['Tiles'] : [], jelly: ['Jelly'], spiky: def.odd.style === 'fluff' ? ['Fluff', 'Second fluff'] : ['Ball', 'Spike tips'], hamster: ['Fur', 'Ball trim'], bands: ['Band one', 'Band two', 'Band three', 'Band four', 'Band five'], dice: ['Dice', 'Numbers'] }[k] || [];
      names.forEach((n, i) => out.push([i, n]));
    } else if (def.type === 'bricks') {
      const m = def.bricks.mode;
      const n = m === 'layers' || m === 'random' ? 0 : m === 'solid' ? 1 : m === 'stripes' ? 3 : 2;
      const names = m === 'heart' || m === 'smiley' || m === 'star' ? ['Ball', 'Picture'] : ['Colour one', 'Colour two', 'Colour three'];
      for (let i = 0; i < n; i++) out.push([i, names[i]]);
    } else {
      if (def.grad.kind === 'off') out.push([0, 'Base']);
      if (def.pat.id !== 'none') {
        const used = new Set(def.pat.cols.slice(0, patSlotsUsed(def.pat.id)));
        let k = 0;
        for (const s of used) if (s !== 0 || def.grad.kind !== 'off') out.push([s, ['Pattern colour', 'Second pattern colour', 'Third pattern colour', 'Fourth pattern colour'][k++] || 'Pattern colour']);
      }
    }
    return out;
  }

  function colours() {
    const rows = [];
    const slots = colourSlots();
    if (!slots.length) rows.push(h('p', { class: 'hint' }, 'This look makes its own colours. Try the other tabs.'));
    for (const [slot, label] of slots) {
      const val = slot === 'tint' ? def.tint : def.colors[slot];
      const sw = h('button', { class: 'swatch big', vars: { '--c': val }, 'aria-label': label });
      const row = h('div', { class: 'colorslot' + (openSlot === slot ? ' open' : '') }, h('div', { class: 'row', style: { gap: '12px' } }, sw, h('div', { class: 'lab' }, label)));
      row.firstChild.onclick = () => {
        openSlot = openSlot === slot ? null : slot;
        drawBody();
      };
      if (openSlot === slot) {
        row.appendChild(colorPicker(val, (c) => {
          if (slot === 'tint') def.tint = c;
          else def.colors[slot] = c;
          sw.style.setProperty('--c', c);
          live();
        }));
      }
      rows.push(row);
    }
    return rows;
  }

  function fade() {
    const g = def.grad;
    const out = [];
    out.push(chips(GRADIENT_KINDS, g.kind, (k) => {
      g.kind = k;
      if (k !== 'off' && g.stops.length < 2) g.stops = [{ c: def.colors[0], p: 0 }, { c: def.colors[1], p: 1 }];
      changed(true);
      drawBody();
    }));
    if (g.kind === 'off') {
      out.push(h('p', { class: 'hint' }, 'Pick Fade, Glow spot or Spiral to blend colours across the marble.'));
      return out;
    }
    if (g.kind !== 'rainbow') {
      // the stops bar: drag stops along it, tap one to colour it
      const bar = h('div', { class: 'gbar' });
      const paintBar = () => {
        const st = g.stops.slice().sort((a, b) => a.p - b.p);
        bar.style.background = `linear-gradient(90deg, ${st.map((s) => `${s.c} ${(s.p * 100).toFixed(1)}%`).join(', ')})`;
      };
      g.stops.forEach((s, i) => {
        const knob = h('div', { class: 'gstop' + (i === gradSel ? ' on' : ''), vars: { '--c': s.c }, style: { left: s.p * 100 + '%' } });
        knob.addEventListener('pointerdown', (e) => {
          gradSel = i;
          for (const k of bar.querySelectorAll('.gstop')) k.classList.toggle('on', k === knob);
          knob.setPointerCapture(e.pointerId);
          const move = (ev) => {
            const r = bar.getBoundingClientRect();
            s.p = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
            knob.style.left = s.p * 100 + '%';
            g.stops.sort((a, b) => a.p - b.p);
            gradSel = g.stops.indexOf(s);
            paintBar();
            live();
          };
          const up = () => {
            knob.removeEventListener('pointermove', move);
            knob.removeEventListener('pointerup', up);
            drawBody();
          };
          knob.addEventListener('pointermove', move);
          knob.addEventListener('pointerup', up);
        });
        bar.appendChild(knob);
      });
      paintBar();
      const add = h('button', { class: 'iconbtn plastic white tap small', 'aria-label': 'Add a colour', onclick: () => {
        if (g.stops.length >= 5) return;
        const a = g.stops[g.stops.length - 2] || g.stops[0], b = g.stops[g.stops.length - 1];
        g.stops.push({ c: def.colors[g.stops.length % 6], p: (a.p + b.p) / 2 });
        g.stops.sort((x, y) => x.p - y.p);
        gradSel = g.stops.length - 1;
        live();
        drawBody();
      } }, icon('plus'));
      const del = h('button', { class: 'iconbtn plastic white tap small', 'aria-label': 'Remove this colour', onclick: () => {
        if (g.stops.length <= 2) return;
        g.stops.splice(gradSel, 1);
        gradSel = 0;
        live();
        drawBody();
      } }, icon('minus'));
      out.push(h('div', { class: 'row' }, h('div', { class: 'grow gwrap' }, bar), add, del));
      const s = g.stops[Math.min(gradSel, g.stops.length - 1)];
      out.push(colorPicker(s.c, (c) => {
        s.c = c;
        paintBar();
        const k = bar.querySelectorAll('.gstop')[gradSel];
        if (k) k.style.setProperty('--c', c);
        live();
      }));
    }
    // centre / direction: drag the dot on the marble's face
    const pad = h('div', { class: 'gpad' });
    const dot = h('div', { class: 'gdot' });
    pad.appendChild(dot);
    const place = () => {
      const [x, y] = g.dir;
      dot.style.left = (50 + x * 45).toFixed(1) + '%';
      dot.style.top = (50 - y * 45).toFixed(1) + '%';
    };
    pad.addEventListener('pointerdown', (e) => {
      pad.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const r = pad.getBoundingClientRect();
        let x = ((ev.clientX - r.left) / r.width - 0.5) / 0.45;
        let y = -((ev.clientY - r.top) / r.height - 0.5) / 0.45;
        const l = Math.hypot(x, y);
        if (l > 1) { x /= l; y /= l; }
        g.dir = [x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))];
        place();
        live();
      };
      move(e);
      const up = () => {
        pad.removeEventListener('pointermove', move);
        pad.removeEventListener('pointerup', up);
      };
      pad.addEventListener('pointermove', move);
      pad.addEventListener('pointerup', up);
    });
    place();
    out.push(
      h('div', { class: 'row', style: { alignItems: 'center', gap: '16px' } },
        pad,
        h('div', { class: 'grow' },
          h('p', { class: 'hint' }, g.kind === 'radial' ? 'Drag the dot to move the glow spot.' : 'Drag the dot to point the fade.'),
          slider(g.kind === 'spiral' ? 'Twist' : 'Spread', 0.3, 2.2, 0.01, g.spread, (v) => { g.spread = v; live(); }),
        ),
      ),
    );
    return out;
  }

  function pattern() {
    const out = [];
    if (def.type === 'glass') {
      const inn = def.inner;
      out.push(chips(INTERIOR_MENU, inn.id, (k) => {
        inn.id = k;
        if (k === 'petals') { inn.scale = 3; inn.twist = 0.45; }
        if (k === 'ribbons') { inn.scale = 4; inn.twist = 4; }
        if (k === 'figure') { inn.scale = 1; inn.twist = 0; }
        if (k === 'ink') { inn.scale = 1.2; }
        changed(true);
        drawBody();
      }));
      if (inn.id === 'figure') out.push(chips([[0, 'Heart'], [1, 'Star'], [2, 'Flower'], [3, 'Moon']], Math.round(inn.twist), (k) => { inn.twist = k; live(); drawBody(); }));
      if (inn.id === 'ink') out.push(chips([[0, 'Rainbow ink'], [1, 'My colours']], inn.twist > 0.5 ? 1 : 0, (k) => { inn.twist = k; live(); drawBody(); }));
      if (inn.id !== 'none') {
        out.push(slider(inn.id === 'petals' || inn.id === 'ribbons' ? 'How many' : 'Size', inn.id === 'petals' ? 2 : 0.4, inn.id === 'petals' ? 6 : inn.id === 'ribbons' ? 9 : 2.4, 0.01, inn.scale, (v) => { inn.scale = v; live(); }));
        out.push(slider('Amount', 0.2, 2, 0.01, inn.density, (v) => { inn.density = v; live(); }));
        if (inn.id === 'petals' || inn.id === 'ribbons') out.push(slider('Twist', 0, inn.id === 'petals' ? 2 : 9, 0.01, inn.twist, (v) => { inn.twist = v; live(); }));
      }
      out.push(h('button', { class: 'btn small plastic white tap', style: { alignSelf: 'flex-start' }, onclick: () => { def.seed = Math.floor(Math.random() * 1000); live(); } }, icon('dice'), 'Mix it up'));
      return out;
    }
    const pat = def.pat;
    const menu = PATTERN_MENU.some(([k]) => k === pat.id) ? PATTERN_MENU : [[pat.id, SKINS[def.skin]?.label || 'Its own'], ...PATTERN_MENU];
    out.push(chips(menu, pat.id, (k) => {
      pat.id = k;
      if (k !== 'none' && pat.cols[0] === 0 && def.grad.kind === 'off') pat.cols = [1, 2, 3, 4];
      changed(true);
      drawBody();
    }));
    if (pat.id !== 'none') {
      out.push(slider('Size', 1, 14, 0.05, pat.scale, (v) => { pat.scale = v; live(); }));
      out.push(slider('Twist', 0, 6, 0.01, pat.twist, (v) => { pat.twist = v; live(); }));
      out.push(slider('Strength', 0.1, 1, 0.01, pat.mix, (v) => { pat.mix = v; live(); }));
      out.push(h('button', { class: 'btn small plastic white tap', style: { alignSelf: 'flex-start' }, onclick: () => { def.seed = Math.floor(Math.random() * 1000); live(); } }, icon('dice'), 'Mix it up'));
    }
    return out;
  }

  function bricks() {
    const b = def.bricks;
    return [
      chips(BRICK_MODES, b.mode, (k) => { b.mode = k; changed(true); drawBody(); }),
      slider('Brick size', 3, 7, 1, b.n, (v) => { b.n = Math.round(v); live(); }, (v) => (v <= 3 ? 'chunky' : v >= 7 ? 'tiny' : '')),
      chips([[1, 'Studs on'], [0, 'Smooth']], b.studs === false ? 0 : 1, (k) => { b.studs = !!k; live(); drawBody(); }),
      h('button', { class: 'btn small plastic white tap', style: { alignSelf: 'flex-start' }, onclick: () => { def.seed = Math.floor(Math.random() * 1000); live(); } }, icon('dice'), 'Shuffle bricks'),
    ];
  }

  // an odd marble's own knobs
  function odd() {
    const o = def.odd;
    const set = (k, v, rebuild = false) => {
      o[k] = v;
      if (rebuild) changed(true);
      else live();
    };
    const mix = (label) => h('button', { class: 'btn small plastic white tap', style: { alignSelf: 'flex-start' }, onclick: () => { def.seed = Math.floor(Math.random() * 1000); live(); } }, icon('dice'), label);
    const out = [];
    if (o.kind === 'disco') {
      out.push(chips([['silver', 'Silver'], ['gold', 'Gold'], ['rainbow', 'Rainbow'], ['color', 'My colour']], o.style, (k) => { set('style', k, true); drawBody(); }));
      out.push(slider('Tiles', 8, 20, 1, o.tiles, (v) => set('tiles', Math.round(v)), (v) => (v <= 9 ? 'big' : v >= 19 ? 'tiny' : '')));
      out.push(h('p', { class: 'hint' }, 'In the sun, every tile throws a spot of light on the track.'));
    } else if (o.kind === 'jelly') {
      out.push(slider('Wobble', 0.3, 2, 0.01, o.wobble, (v) => set('wobble', v)));
      out.push(slider('See-through', 0.1, 0.9, 0.01, o.clear, (v) => set('clear', v)));
      out.push(chips([[1, 'Bubbles'], [0, 'No bubbles']], o.bubbles === false ? 0 : 1, (k) => { set('bubbles', !!k); drawBody(); }));
    } else if (o.kind === 'spiky') {
      out.push(chips([['spikes', 'Spikes'], ['fluff', 'Fluffy']], o.style, (k) => {
        o.style = k;
        o.n = k === 'fluff' ? 150 : 42;
        // fluff is light and floaty, spikes grip
        if (def.material === 'spiky' || def.material === 'fluff') def.material = k === 'fluff' ? 'fluff' : 'spiky';
        changed(true);
        drawBody();
      }));
      out.push(slider(o.style === 'fluff' ? 'Tufts' : 'How many', o.style === 'fluff' ? 80 : 16, o.style === 'fluff' ? 220 : 90, 1, o.n, (v) => set('n', Math.round(v))));
      if (o.style !== 'fluff') out.push(slider('Spike length', 0.15, 0.45, 0.01, o.len, (v) => set('len', v)));
      out.push(mix('Mix it up'));
    } else if (o.kind === 'hamster') {
      out.push(chips(CRITTER_MENU, o.critter, (k) => {
        o.critter = k;
        const fur = { hamster: '#e9a35b', bunny: '#eeeae4', chick: '#ffd23f' }[k];
        if (fur) def.colors[0] = fur;
        changed(true);
        drawBody();
      }));
      out.push(h('p', { class: 'hint' }, 'It runs inside its ball, and keeps going when the ball slows down.'));
    } else if (o.kind === 'bands') {
      out.push(slider('How many bands', 6, 36, 1, o.n, (v) => set('n', Math.round(v))));
      out.push(mix('Wrap them again'));
    } else if (o.kind === 'dice') {
      out.push(chips([[20, 'Twenty sides'], [12, 'Twelve sides']], o.sides === 12 ? 12 : 20, (k) => { set('sides', k); drawBody(); }));
    }
    return out;
  }

  // a face and a trail, for any marble
  function extras() {
    const out = [h('h3', null, 'Face')];
    if (def.type === 'odd' && def.odd.kind === 'hamster') out.push(h('p', { class: 'hint' }, 'The critter inside has its own face.'));
    else out.push(chips(FACE_MENU, def.face || 'none', (k) => { def.face = k; game.sound.pop(); live(); drawBody(); }));
    out.push(h('h3', { style: { marginTop: '8px' } }, 'Trail'), chips(TRAIL_MENU, def.trail || 'none', (k) => { def.trail = k; game.sound.pop(); live(); drawBody(); }));
    out.push(h('p', { class: 'hint' }, 'It leaves its trail behind it as it races.'));
    return out;
  }

  function finish() {
    const f = def.finish;
    const out = [];
    out.push(slider('Shine', 0, 1, 0.01, 1 - f.rough, (v) => { f.rough = 1 - v; live(); }));
    if (def.type === 'odd') {
      // (their shapes make their own looks: just shine and glow)
    } else if (def.type !== 'glass') {
      out.push(slider('Metal', 0, 1, 0.01, f.metal, (v) => { f.metal = v; live(); }));
      if (def.type !== 'bricks') out.push(slider('Pearl', 0, 1, 0.01, f.pearl, (v) => { f.pearl = v; live(); }));
      if (def.type !== 'bricks') {
        out.push(slider('Glitter', 0, 1, 0.01, f.glitter, (v) => { f.glitter = v; live(); }));
      }
    } else {
      out.push(slider('Frosted', 0, 1, 0.01, f.frost, (v) => { f.frost = v; live(); }));
    }
    out.push(slider('Glow', 0, 1.5, 0.01, f.glow, (v) => { f.glow = v; live(); }));
    // glitter + glow colours
    const quick = ['#ffffff', '#ffd23f', '#ff4f9a', '#2ec4f1', '#39ff88', '#9b6bff', '#ff7a2e'];
    const pick = (label, key) => {
      const row = h('div', { class: 'colorrow' }, h('div', { class: 'lab' }, label));
      for (const c of quick) row.appendChild(h('button', { class: 'swatch' + (f[key] === c ? ' on' : ''), vars: { '--c': c }, 'aria-label': label + ' ' + c, onclick: () => { f[key] = c; live(); drawBody(); } }));
      return row;
    };
    if (def.type === 'opaque') out.push(pick('Glitter colour', 'glitterColor'));
    out.push(pick('Glow colour', 'glowColor'));
    return out;
  }

  function size() {
    const sizes = chips(Object.keys(SIZES).map((k) => [k, SIZES[k].label]), def.size, (k) => { def.size = k; studio.views[0] && studio.views[0].setRadius(0.75 * (SIZES[k].r / 0.5) ** 0.5); updateStats(); drawBody(); });
    const mats = h('div', { class: 'seg' });
    // (a material that belongs to one kind of odd marble shows for it alone)
    for (const k of Object.keys(MATERIALS).filter((m) => !MATERIALS[m].only || (def.type === 'odd' && def.odd.kind === MATERIALS[m].only))) mats.appendChild(h('button', { class: def.material === k ? 'on' : '', onclick: () => { def.material = k; updateStats(); drawBody(); } }, MATERIALS[k].label, h('small', null, matNote(k))));
    return [h('h3', null, 'How big'), sizes, h('h3', { style: { marginTop: '8px' } }, 'Made of (how it races)'), mats];
  }

  function name() {
    const inp = h('input', { type: 'text', maxlength: 16, value: def.name, class: 'nameinput' });
    inp.oninput = () => (def.name = inp.value.slice(0, 16));
    return [h('div', { class: 'row' }, inp, h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Another name', onclick: () => { def.name = marbleName(def, new RNG(String(Math.random()))); inp.value = def.name; } }, icon('dice')))];
  }

  function drawBody() {
    body.innerHTML = '';
    const parts = { look, colors: colours, fade, pattern, bricks, odd, finish, extras, size, name }[tab]();
    for (const p of [].concat(parts)) body.appendChild(p);
  }

  const save = () => {
    def.name = (def.name || '').trim() || marbleName(def, new RNG(String(Math.random())));
    studio.holdSpin = false;
    onSave(def, isNew);
  };
  const surprise = () => {
    const r = randomMarble('s' + Math.random());
    r.id = def.id;
    r.name = def.name;
    r.record = def.record;
    def = r;
    cat = SKINS[def.skin]?.cat || cat;
    game.sound.pop();
    changed(true);
    drawBody();
  };

  updateStats();
  drawTabs();
  drawBody();
  const scr = h(
    'div',
    { class: 'screen' },
    h('div', { class: 'top' },
      h('button', { class: 'iconbtn plastic white tap', 'aria-label': 'Back', onclick: () => { studio.holdSpin = false; onBack(); } }, icon('back')),
      h('h2', { class: 'shadowtext' }, isNew ? 'New marble' : 'Change it'),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn small plastic white tap', onclick: surprise }, icon('dice'), 'Surprise me'),
    ),
    h('div', { class: 'sheet night ws' }, tabs, body, h('div', { class: 'row ws-foot' }, stats, h('button', { class: 'btn plastic yellow tap', onclick: save }, icon('check'), isNew ? 'Put it in the bag' : 'Save'))),
  );
  game.showScreen(scr);
}

// how many palette slots a pattern actually reads
function patSlotsUsed(id) {
  return { stripes: 1, rings: 1, dots: 1, checker: 1, veins: 2, camo: 4, confetti: 0, stars: 2, hearts: 2, zigzag: 1, flames: 2, waves: 2, spiral: 1, tiger: 1, leopard: 2, cracks: 1, nebula: 2, beach: 4, football: 2, basketball: 2, tennis: 2, baseball: 2, eightball: 2, eyeball: 2, earth: 3, giant: 4, rocky: 2, moon: 1, ice: 2, sun: 2, face: 3, ladybug: 2, bee: 2, melon: 2, pumpkin: 2, disco: 1, wood: 1, agate: 3, rainbow: 0, scales: 3, panda: 2, speckles: 2, pixels: 4, lightning: 1 }[id] ?? 2;
}

function matNote(k) {
  return MARBLE_SIDE[k]?.note || '';
}
