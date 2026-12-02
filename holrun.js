/* ════════════════════════════════════════════════════════════════
   Cinefied · Higher or Lower run · v1.0.0
   The rules of one run, shared by the game page and the server:

     public/core/holrun.js   the game page loads it
     functions/holrun.js     a copy, made by tools/copy-data.js

   A run is built from a number (the seed) that the server hands out.
   The page plays it; at GAME OVER it sends back which movie was
   tapped each round, and the server plays the same run again to
   check the score before it goes on the weekly leaderboard.
   So both sides must build exactly the same rounds: keep this file
   the only place where pairs are picked.
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const filled = v => typeof v === 'string' && v.trim() !== '';

  // The loop. "ok" = how far apart the two values must be, so no round is a coin flip.
  const STATS = [
    { k: 'y', q: 'Which came out LATER?',  lab: 'Release year',    fmt: v => String(v),           ok: (a, b) => Math.abs(a - b) >= 2 },
    { k: 'r', q: 'Which is rated HIGHER?', lab: 'IMDb rating',     fmt: v => v.toFixed(1) + ' ★', ok: (a, b) => Math.abs(a - b) >= .6 },
    { k: 's', q: 'Which has MORE songs?',  lab: 'Number of songs', fmt: v => v + ' songs',        ok: (a, b) => Math.abs(a - b) >= 2 },
    { k: 't', q: 'Which is LONGER?',       lab: 'Runtime',         fmt: v => v + ' min',          ok: (a, b) => Math.abs(a - b) >= 12 },
  ];

  // every live movie (not 'hard') with a year and all three stats
  // y = release year · r = IMDb rating · s = number of songs · t = runtime in minutes
  function list(raw) {
    return (Array.isArray(raw) ? raw : [])
      .filter(m => m && filled(m.title) && m.level !== 'hard' && m.year > 0 && m.stats && m.stats.imdb > 0 && m.stats.songs > 0 && m.stats.runtime > 0)
      .map(m => ({ n: m.title, y: m.year, r: m.stats.imdb, s: m.stats.songs, t: m.stats.runtime }));
  }

  // a short fingerprint of the list, so the page and the server can tell they use the same movies
  function sig(movies) {
    let h = 5381;
    const s = movies.map(m => [m.n, m.y, m.r, m.s, m.t].join('|')).join('\n');
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return movies.length + '-' + h.toString(36);
  }

  // the same seed always gives the same numbers (mulberry32)
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // run(movies, seed) gives next(round) → { st, pr: [a, b] }, or null when no pair is left.
  // Call next once per round, in order. A movie shows up at most once per run while fresh ones are left.
  function run(movies, seed) {
    const R = rng(seed), seen = new Set();
    const rnd = () => movies[Math.floor(R() * movies.length)];
    return function next(round) {
      const st = STATS[round % STATS.length];
      let pr = null;
      for (let i = 0; i < 800 && !pr; i++) {
        const a = rnd(), b = rnd();
        if (a === b || !st.ok(a[st.k], b[st.k])) continue;
        if (seen.has(a.n) || seen.has(b.n)) continue;
        pr = [a, b];
      }
      for (let i = 0; i < 400 && !pr; i++) {   // fallback: allow repeats
        const a = rnd(), b = rnd();
        if (a !== b && st.ok(a[st.k], b[st.k])) pr = [a, b];
      }
      if (!pr) return null;
      pr.forEach(m => seen.add(m.n));
      return { st, pr };
    };
  }
  const winner = ({ st, pr }) => (pr[0][st.k] > pr[1][st.k] ? 0 : 1);

  // play the run again from the taps (0 = top movie, 1 = bottom). The score, or null if the taps can't be real.
  function score(movies, seed, taps) {
    const next = run(movies, seed);
    let s = 0;
    for (let i = 0; i < taps.length; i++) {
      const p = next(i);
      if (!p) return null;
      if (taps[i] === winner(p)) { s++; continue; }
      return i === taps.length - 1 ? s : null;   // only the last tap may be wrong
    }
    return s;
  }

  // the week starts Monday 00:00 India time; its key is that Monday's date, like "2026-11-30"
  const IST = 5.5 * 3600 * 1000, DAY = 24 * 3600 * 1000;
  function weekStart(t) {
    const d = new Date(t + IST), dow = (d.getUTCDay() + 6) % 7;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) - IST;
  }
  const weekKey = t => new Date(weekStart(t) + IST).toISOString().slice(0, 10);
  const weekEnds = t => weekStart(t) + 7 * DAY;

  const api = { STATS, list, sig, run, winner, score, weekKey, weekEnds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CinefiedHol = api;
})(typeof self !== 'undefined' ? self : this);
