// The loading splash: up the instant a race is asked for, down when the race
// is built and drawn once behind it.
//
// Building a race takes the page a moment - the track (generator), its
// meshes, the marbles, the shaders - and some of that blocks the main
// thread. Everything that moves on this splash is a transform or an opacity,
// which the browser animates on its compositor, off the main thread: the
// marbles keep racing round the loop smoothly however hard the page works
// underneath. (It's only started once it's on screen and running, a couple
// of frames after it's shown.)
import { h } from './dom.js';

const MIN_ON = 1100; // ms: never just a flash

export function showLoader({ title = 'Building your track', status = '', lines = null } = {}) {
  const t0 = performance.now();
  const titleEl = h('div', { class: 'loader-title' }, title);
  const statusEl = h('div', { class: 'loader-status' }, status);
  // three marbles racing round the inside of a loop, each on its own arm:
  // slightly different lap times, so they bunch up and spread out
  const marble = (cls, i) => h('div', { class: 'arm', style: { '--i': i } }, h('div', { class: 'mb ' + cls }, h('i')));
  const root = h(
    'div',
    { class: 'loader', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'loader-card' }, h('div', { class: 'loop' }, marble('pink', 0), marble('cyan', 1), marble('green', 2), h('div', { class: 'loop-lip' })), titleEl, statusEl),
  );
  document.body.appendChild(root);
  // playful lines while it works, one after another
  let timer = 0;
  const cycle = (list) => {
    clearInterval(timer);
    if (!list || !list.length) return;
    let k = 0;
    statusEl.textContent = list[0];
    timer = setInterval(() => {
      k = (k + 1) % list.length;
      statusEl.textContent = list[k];
    }, 1400);
  };
  cycle(lines);
  const frames = (n) => new Promise((res) => {
    const f = () => (--n <= 0 ? res() : requestAnimationFrame(f));
    requestAnimationFrame(f);
  });
  let gone = false;
  const api = {
    // resolves once it's on screen and its motion is running on its own
    ready: frames(2).then(() => {
      root.classList.add('on');
      return frames(2);
    }),
    // a new title (the track's name, when it's known): it pops in
    title(text) {
      if (titleEl.textContent === text) return;
      titleEl.textContent = text;
      titleEl.classList.remove('pop');
      void titleEl.offsetWidth;
      titleEl.classList.add('pop');
    },
    status(text) {
      cycle(null);
      statusEl.textContent = text;
    },
    lines: cycle,
    // fade out (after its minimum time on screen) and go; resolves as the
    // fade starts (what's behind it can start its show then)
    async done() {
      if (gone) return;
      gone = true;
      const wait = MIN_ON - (performance.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      clearInterval(timer);
      root.classList.add('off');
      const end = () => root.remove();
      root.addEventListener('transitionend', end, { once: true });
      setTimeout(end, 650);
    },
    // gone at once (leaving for somewhere else)
    remove() {
      gone = true;
      clearInterval(timer);
      root.remove();
    },
  };
  return api;
}
