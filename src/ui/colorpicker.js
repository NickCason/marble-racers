// A dense colour picker for small fingers: a grid of 12 hues x 5 shades, a
// row of greys, and two sliders (hue, lightness) to land on anything.

import { h } from './dom.js';
import { hslHex } from '../marbles/catalog.js';

const HUES = [0, 0.03, 0.07, 0.11, 0.15, 0.22, 0.33, 0.45, 0.53, 0.6, 0.72, 0.83, 0.92];
const SHADES = [[0.95, 0.82], [0.92, 0.66], [0.9, 0.52], [0.85, 0.4], [0.8, 0.27]];
const GREYS = ['#ffffff', '#e6e9ef', '#c4c9d4', '#9aa0ad', '#6b7080', '#3c404c', '#1c1f2a', '#000000'];

export function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let hh = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh /= 6;
  }
  return [hh, s, l];
}

// picker(value, onChange) -> element
export function colorPicker(value, onChange) {
  let cur = value;
  const grid = h('div', { class: 'cp-grid' });
  const all = [];
  for (const [s, l] of SHADES) for (const hu of HUES) all.push(hslHex(hu, s, l));
  for (const g of GREYS) all.push(g);
  const mark = () => {
    for (const b of grid.children) b.classList.toggle('on', b.dataset.c === cur);
  };
  for (const c of all) {
    const b = h('button', { class: 'cp-sw', vars: { '--c': c }, 'aria-label': c, onclick: () => set(c) });
    b.dataset.c = c;
    grid.appendChild(b);
  }
  const [h0, , l0] = hexToHsl(cur);
  const hue = h('input', { type: 'range', min: 0, max: 1, step: 0.002, value: h0, class: 'cp-hue', 'aria-label': 'Colour' });
  const light = h('input', { type: 'range', min: 0.08, max: 0.95, step: 0.005, value: l0, class: 'cp-light', 'aria-label': 'Light or dark' });
  const fromSliders = () => set(hslHex(+hue.value, 0.88, +light.value), true);
  hue.oninput = fromSliders;
  light.oninput = fromSliders;
  const paintLight = () => {
    light.style.background = `linear-gradient(90deg, ${hslHex(+hue.value, 0.88, 0.08)}, ${hslHex(+hue.value, 0.88, 0.5)}, ${hslHex(+hue.value, 0.88, 0.95)})`;
  };
  function set(c, fromSlide = false) {
    cur = c;
    mark();
    if (!fromSlide) {
      const [hh, , ll] = hexToHsl(c);
      hue.value = hh;
      light.value = ll;
    }
    paintLight();
    onChange(c);
  }
  mark();
  paintLight();
  return h('div', { class: 'cp' }, grid, h('div', { class: 'cp-sliders' }, hue, light));
}
