// Tiny DOM helpers and the icon set.

export function h(tag, props = null, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const sk in v) {
          if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]);
          else el.style[sk] = v[sk];
        }
      }
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'vars') for (const n in v) el.style.setProperty(n, v[n]);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const c of kids) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) add(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function icon(name, cls = '') {
  const s = document.createElement('span');
  s.innerHTML = ICONS[name] || '';
  const el = s.firstElementChild || s;
  el.setAttribute('class', ('ic ' + cls).trim());
  return el;
}

const svg = (body, vb = '0 0 24 24') =>
  `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// One family: 24px grid, 2.3 stroke, round joins, solid fills for the "thing"
// and strokes for motion and outlines.
export const ICONS = {
  // TV: a broadcast camera on its side, reels on top
  tv: svg('<rect x="2.5" y="9" width="13" height="10" rx="2.5" fill="currentColor" stroke="none"/><path d="M15.5 12.5l5.5-3v9l-5.5-3z" fill="currentColor" stroke="none"/><circle cx="6.5" cy="5.5" r="2.6"/><circle cx="12.5" cy="5.5" r="2.6"/>'),
  // follow: a marble with speed lines behind it
  follow: svg('<circle cx="15.5" cy="12" r="5.5" fill="currentColor" stroke="none"/><path d="M2.5 8.5h5M1.8 12h4.5M2.5 15.5h5"/>'),
  // ride along: goggles
  pov: svg('<path d="M3 9.5c0-1.4 1.1-2.5 2.5-2.5h13c1.4 0 2.5 1.1 2.5 2.5v3.5c0 2-1.6 3.5-3.5 3.5h-1.7c-1.2 0-2.2-.7-2.7-1.8l-.3-.7c-.3-.6-.9-.6-1.2 0l-.3.7c-.5 1.1-1.5 1.8-2.7 1.8H6.5C4.6 16.5 3 15 3 13z" fill="currentColor" stroke="none"/><circle cx="8" cy="11.8" r="1.8" fill="var(--ink, #141a3c)" stroke="none"/><circle cx="16" cy="11.8" r="1.8" fill="var(--ink, #141a3c)" stroke="none"/>'),
  // look around: an orbit round a marble
  free: svg('<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/><path d="M19.5 9.2A8.5 4.2 0 1 1 7 5.6"/><path d="M6.6 2.6l.6 3.2-3.2.6"/>'),
  eye: svg('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor" stroke="none"/>'),
  sound: svg('<path d="M3.5 9.5v5h3.8l4.7 4V5.5l-4.7 4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18.2 6.5a7.5 7.5 0 010 11"/>'),
  mute: svg('<path d="M3.5 9.5v5h3.8l4.7 4V5.5l-4.7 4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  back: svg('<path d="M14.5 5l-7 7 7 7" stroke-width="3"/>'),
  next: svg('<path d="M9.5 5l7 7-7 7" stroke-width="3"/>'),
  dice: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="8.6" cy="8.6" r="1.5" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.5" fill="currentColor" stroke="none"/><circle cx="15.4" cy="8.6" r="1.5" fill="currentColor" stroke="none"/><circle cx="8.6" cy="15.4" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>'),
  check: svg('<path d="M4.5 12.5l5 5 10-11" stroke-width="3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14" stroke-width="3"/>'),
  minus: svg('<path d="M5 12h14" stroke-width="3"/>'),
  trash: svg('<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>'),
  pencil: svg('<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z" fill="currentColor" stroke="none"/><path d="M14 7l3 3" stroke="var(--ink, #141a3c)" stroke-width="1.6"/>'),
  play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  home: svg('<path d="M3.5 11.5L12 4l8.5 7.5" stroke-width="2.6"/><path d="M6 10v10h4.5v-5.5h3V20H18V10" fill="currentColor" stroke="none"/>'),
  // a chequered flag
  flag: svg('<path d="M5 21.5V3.5" stroke-width="2.6"/><path d="M5 4h14v10H5z" fill="currentColor" stroke="none"/><path d="M5 4h3.5v3.3H5zM12 4h3.5v3.3H12zM8.5 7.3H12v3.4H8.5zM15.5 7.3H19v3.4h-3.5zM5 10.7h3.5V14H5zM12 10.7h3.5V14H12z" fill="var(--paper, #fff)" stroke="none"/>'),
  star: svg('<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z" fill="currentColor" stroke="none"/>'),
  // a marble bag with a drawstring
  bag: svg('<path d="M8 7.5c-3 2-4.5 5-4.5 8.2C3.5 19 6.5 21 12 21s8.5-2 8.5-5.3c0-3.2-1.5-6.2-4.5-8.2z" fill="currentColor" stroke="none"/><path d="M8 7.5l1-3.5h6l1 3.5M7 7.5h10"/><circle cx="10" cy="14.5" r="1.7" fill="var(--paper, #fff)" stroke="none"/><circle cx="14.2" cy="16" r="1.7" fill="var(--paper, #fff)" stroke="none"/><circle cx="12.6" cy="12.4" r="1.3" fill="var(--paper, #fff)" stroke="none"/>'),
  track: svg('<path d="M3 17.5c3.5 0 3.5-6 7-6s3.5 6 7 6c2 0 3-2 4-5" stroke-width="2.6"/><circle cx="5.5" cy="9" r="2.4" fill="currentColor" stroke="none"/>'),
  user: svg('<circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="currentColor"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18" stroke-width="3"/>'),
  trophy: svg('<path d="M7.5 3.5h9v5.5a4.5 4.5 0 01-9 0z" fill="currentColor" stroke="none"/><path d="M7.5 5.5H4a3.5 3.5 0 003.8 4M16.5 5.5H20a3.5 3.5 0 01-3.8 4M12 13.5v3.5M8 21h8M9.5 17h5"/>'),
  restart: svg('<path d="M4.5 12a7.5 7.5 0 107.5-7.5H8" stroke-width="2.6"/><path d="M9.5 1.8L7 4.5l2.5 2.7" stroke-width="2.6"/>'),
  palette: svg('<path d="M12 3a9 9 0 100 18c1.6 0 2.1-1.1 2.1-2 0-1-1-1.5-1-2.5s.9-1.6 2-1.6h2.2A4.2 4.2 0 0021 10.7C21 6.4 17 3 12 3z" fill="currentColor" stroke="none"/><circle cx="7.5" cy="11" r="1.5" fill="var(--paper, #fff)" stroke="none"/><circle cx="10" cy="7" r="1.5" fill="var(--paper, #fff)" stroke="none"/><circle cx="15" cy="7.4" r="1.5" fill="var(--paper, #fff)" stroke="none"/>'),
  laps: svg('<path d="M20 12a8 8 0 11-2.3-5.6" stroke-width="2.6"/><path d="M20.5 3.5v4h-4" stroke-width="2.6"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/>'),
  scene: svg('<path d="M2.5 19.5l6-9 4 6 3-4 6 7z" fill="currentColor" stroke="none"/><circle cx="16.5" cy="6.5" r="2.5" fill="currentColor" stroke="none"/>'),
  sparkle: svg('<path d="M12 2.5l1.8 6.2 6.2 1.8-6.2 1.8L12 18.5l-1.8-6.2L4 10.5l6.2-1.8z" fill="currentColor" stroke="none"/><path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="currentColor" stroke="none"/>'),
};

// "1st", "2nd", ...
export function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return [n, s];
}

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '–';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m > 0 ? `${m}:${s.toFixed(2).padStart(5, '0')}` : s.toFixed(2);
}
