// Shared bits for the namers: weighted pools, picking, kid-safety.

// A pool is a Map word -> weight. add() merges words in with a weight.
export function pool() {
  return new Map();
}
export function add(p, words, w = 1) {
  if (!words) return p;
  for (const x of words) p.set(x, (p.get(x) || 0) + w);
  return p;
}
export function pickFrom(p, rng, avoid = null) {
  let tot = 0;
  for (const [k, w] of p) if (!avoid || !avoid.has(k)) tot += w;
  if (tot <= 0) return null;
  let x = rng.float(0, tot);
  for (const [k, w] of p) {
    if (avoid && avoid.has(k)) continue;
    x -= w;
    if (x <= 0) return k;
  }
  for (const [k] of p) if (!avoid || !avoid.has(k)) return k;
  return null;
}
export function weightedPick(items, rng, wOf = (x) => x.w) {
  let tot = 0;
  for (const it of items) tot += Math.max(0, wOf(it));
  if (tot <= 0) return items[0];
  let x = rng.float(0, tot);
  for (const it of items) {
    x -= Math.max(0, wOf(it));
    if (x <= 0) return it;
  }
  return items[items.length - 1];
}

// Words made by gluing two parts together are checked at the join, so a
// rude word can't appear across it (whole curated words are fine:
// "Button", "Titan").
const BAD = ['ass', 'poo', 'pee', 'shit', 'fuk', 'fuck', 'dick', 'cock', 'tit', 'cum', 'sex', 'nazi', 'kill', 'die', 'damn', 'hell', 'piss', 'crap', 'fart', 'butt', 'boob', 'nob', 'wee', 'gay', 'fag', 'rape', 'slut', 'hoe', 'pimp', 'drug', 'gun'];
export function joinOK(a, b) {
  const s = (a + b).toLowerCase();
  const j = a.length;
  for (const w of BAD) {
    let i = s.indexOf(w);
    while (i >= 0) {
      // it spans the join: not wholly inside either part
      if (i < j && i + w.length > j) return false;
      i = s.indexOf(w, i + 1);
    }
  }
  return true;
}

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
