// Orbola
import { App } from './app.js';
import { Game } from './game.js';

const qs = new URLSearchParams(location.search);
if (qs.has('showroom')) {
  import('./showroom.js').then((m) => m.showroom(qs));
} else if (qs.has('dev')) {
  import('./devRace.js').then((m) => m.raceView(qs));
} else if (qs.has('matrix')) {
  import('./devMatrix.js').then((m) => m.matrixLab(qs));
} else {
  const app = new App(document.getElementById('view'), document.getElementById('ui'));
  const game = new Game(app);
  window.mr = { app, game };
  game.start();
}

// offline play + install as an app (only in the built site)
if ('serviceWorker' in navigator && !import.meta.env.DEV && location.protocol === 'https:') {
  // an app on the home screen can stay open for days: look for a new
  // version whenever it comes back to the front, and switch to it once
  // it's installed - between races, never in the middle of one
  const hadController = !!navigator.serviceWorker.controller;
  addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    const go = () => {
      const g = window.mr && window.mr.game;
      if (g && g.app.stage && g.app.stage === g.raceStage) return setTimeout(go, 3000);
      location.reload();
    };
    go();
  });
}
