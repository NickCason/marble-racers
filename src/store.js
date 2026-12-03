// Everything saved on this device: racers (kid profiles), each with their own
// bag of marbles and their tracks, plus settings. localStorage, versioned.

import { upgradeDef } from './marbles/catalog.js';

const KEY = 'marble-racers-v1';

const DEFAULT = () => ({
  v: 1,
  profiles: [],
  current: null,
  settings: { sound: true, voice: true, racers: 12, camera: 'tv', length: 'medium', laps: 1 },
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.v === 1) {
        // older marble designs become the new kind
        for (const p of s.profiles || []) p.marbles = (p.marbles || []).map(upgradeDef);
        return { ...DEFAULT(), ...s, settings: { ...DEFAULT().settings, ...(s.settings || {}) } };
      }
    }
  } catch (e) {
    console.warn('store: could not read saved data', e);
  }
  return DEFAULT();
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('store: could not save', e);
  }
  for (const f of listeners) f(state);
}

export function onChange(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}

export const store = {
  get state() {
    return state;
  },
  get settings() {
    return state.settings;
  },
  profile(id = state.current) {
    return state.profiles.find((p) => p.id === id) || null;
  },
  addProfile(name, color) {
    const p = { id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name, color, created: Date.now(), marbles: [], tracks: [], favorite: null, stats: { races: 0, wins: 0 } };
    state.profiles.push(p);
    state.current = p.id;
    save();
    return p;
  },
  setCurrent(id) {
    state.current = id;
    save();
  },
  removeProfile(id) {
    state.profiles = state.profiles.filter((p) => p.id !== id);
    if (state.current === id) state.current = state.profiles[0]?.id ?? null;
    save();
  },
  addMarble(profile, def) {
    profile.marbles.push(def);
    if (!profile.favorite) profile.favorite = def.id;
    save();
    return def;
  },
  updateMarble(profile, def) {
    const i = profile.marbles.findIndex((m) => m.id === def.id);
    if (i >= 0) profile.marbles[i] = def;
    else profile.marbles.push(def);
    save();
  },
  removeMarble(profile, id) {
    profile.marbles = profile.marbles.filter((m) => m.id !== id);
    if (profile.favorite === id) profile.favorite = profile.marbles[0]?.id ?? null;
    save();
  },
  addTrack(profile, track) {
    profile.tracks.unshift(track);
    if (profile.tracks.length > 40) profile.tracks.length = 40;
    save();
    return track;
  },
  removeTrack(profile, id) {
    profile.tracks = profile.tracks.filter((t) => t.id !== id);
    save();
  },
  // all marbles from every racer on this device (siblings can race together)
  allMarbles() {
    const out = [];
    for (const p of state.profiles) for (const m of p.marbles) out.push({ owner: p, def: m });
    return out;
  },
  setSetting(k, v) {
    state.settings[k] = v;
    save();
  },
};

// record a finished race on the marbles that ran it
export function recordRace(results, trackRec) {
  for (const r of results) {
    for (const p of state.profiles) {
      const m = p.marbles.find((x) => x.id === r.def.id);
      if (!m) continue;
      m.record = m.record || { races: 0, wins: 0, podiums: 0, best: null };
      m.record.races++;
      if (r.place === 1) m.record.wins++;
      if (r.place <= 3) m.record.podiums++;
      p.stats.races++;
      if (r.place === 1) p.stats.wins++;
    }
  }
  if (trackRec && results[0]?.finished) {
    const t = results[0].time;
    if (!trackRec.best || t < trackRec.best.time) trackRec.best = { time: t, name: results[0].def.name };
  }
  save();
}
