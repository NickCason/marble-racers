// Marble Racers
import { App } from './app.js';
import { Game } from './game.js';

const qs = new URLSearchParams(location.search);
if (qs.has('showroom')) {
  import('./showroom.js').then((m) => m.showroom(qs));
} else if (qs.has('dev')) {
  import('./devRace.js').then((m) => m.raceView(qs));
} else {
  const app = new App(document.getElementById('view'), document.getElementById('ui'));
  const game = new Game(app);
  window.mr = { app, game };
  game.start();
}

// offline play + install as an app (only in the built site)
if ('serviceWorker' in navigator && !import.meta.env.DEV && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
