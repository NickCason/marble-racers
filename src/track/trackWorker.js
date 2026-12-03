// Builds and test-races tracks off the main thread, so the screen keeps
// moving while a new track is made.
import { validTrack } from '../race/validate.js';

self.onmessage = (e) => {
  const { id, seed, opts } = e.data;
  try {
    // each design as it goes in for its test run (the build view shows it)
    const r = validTrack(seed, opts, 12, (s, i) => self.postMessage({ id, progress: true, seed: s, i }));
    const res = r.result || {};
    self.postMessage({ id, ok: !!r.seed, seed: r.seed, name: res.name, win: res.win, length: res.length, tries: r.tries, why: res.why || null });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message) });
  }
};
