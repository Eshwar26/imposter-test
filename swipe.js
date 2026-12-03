/* Cinefied — swipe between the bottom tabs (Home · Daily · Friends · Profile), like Instagram.
   Drag your finger left  → the next tab (Home → Daily → Friends → Profile).
   Drag your finger right → the tab before.
   Used on index.html and daily.html. It only presses the tab buttons that are already there,
   so every tab still opens exactly the way it does when you tap it. */
(() => {
  'use strict';
  if (!('ontouchstart' in window)) return;          // phones and tablets only

  const EDGE = 24;        // the phone's own back gesture lives at the screen edges: leave those alone
  const LOCK = 10;        // how far the finger moves before we decide: sideways swipe or normal scroll
  const GO = 0.22;        // drag this much of the screen width to change tab...
  const FLICK = 0.45;     // ...or flick at least this fast (px per ms)

  // places where a sideways drag already means something else
  const SKIP = 'input,textarea,select,.row,.marquee,.sheet,.sugs,.pair,.ladder,.colors,.icons,[data-noswipe]';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const tabs = () => [...document.querySelectorAll('.nav .tab')];
  const navShown = () => { const n = document.querySelector('.nav'); return n && getComputedStyle(n).display !== 'none'; };
  // something is open on top (a sheet, the username screen, the splash, a new-title popup): no swiping
  const busy = () => {
    const b = document.body;
    return b.classList.contains('open') || b.classList.contains('splashing') ||
      document.querySelector('.sheet.show,.sheet.open,.pk.on,.unlock.on,.expander') !== null;
  };
  // the part of the page that moves with your finger
  const page = () => document.querySelector('.view.on') || document.querySelector('.gs.on .col');

  let x0, y0, t0, mode = null, el = null, from = -1, list = [], lx = 0, lt = 0, vel = 0;

  function reset(animate) {
    if (!el) return;
    const e = el;
    e.style.transition = animate ? 'transform .25s cubic-bezier(.2,.7,.2,1), opacity .25s' : '';
    e.style.transform = ''; e.style.opacity = '';
    if (animate) setTimeout(() => { e.style.transition = ''; }, 260);
  }

  document.addEventListener('touchstart', e => {
    mode = null; el = null;
    if (e.touches.length !== 1 || !navShown() || busy()) return;
    const t = e.touches[0];
    if (t.clientX < EDGE || t.clientX > innerWidth - EDGE) return;
    if (e.target.closest(SKIP)) return;
    list = tabs(); from = list.findIndex(b => b.classList.contains('on'));
    if (from < 0) return;
    x0 = lx = t.clientX; y0 = t.clientY; t0 = lt = performance.now(); vel = 0; mode = 'wait';
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!mode) return;
    const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (mode === 'wait') {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) return;
      // mostly sideways → a tab swipe; otherwise let the page scroll normally
      if (Math.abs(dx) > Math.abs(dy) * 1.4) { mode = 'swipe'; el = page(); if (el) el.style.transition = ''; }
      else { mode = null; return; }
    }
    e.preventDefault();                               // no up-and-down scrolling while swiping sideways
    const now = performance.now();                    // speed of the finger right now, for flicks
    if (now > lt) { vel = vel * 0.4 + ((t.clientX - lx) / (now - lt)) * 0.6; lx = t.clientX; lt = now; }
    if (!el || reduce) return;
    const next = from + (dx < 0 ? 1 : -1), edge = next < 0 || next >= list.length;
    const move = edge ? dx * 0.25 : dx;               // nothing that way: it only stretches a little
    el.style.transform = `translateX(${move}px)`;
    el.style.opacity = String(1 - Math.min(Math.abs(move) / innerWidth, 1) * 0.5);
  }, { passive: false });

  function end(e) {
    if (mode !== 'swipe') { mode = null; return; }
    mode = null;
    const t = e.changedTouches[0], dx = t.clientX - x0, v = Math.sign(vel) === Math.sign(dx) && performance.now() - lt < 100 ? Math.abs(vel) : 0;
    const next = from + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= list.length || (Math.abs(dx) < innerWidth * GO && (v < FLICK || Math.abs(dx) < 30))) return reset(true);
    const target = list[next], e2 = el;
    if (!e2 || reduce) { target.click(); return; }
    // slide the old page the rest of the way out, then open the tab (its own animation brings the new one in)
    e2.style.transition = 'transform .16s ease-in, opacity .16s ease-in';
    e2.style.transform = `translateX(${dx < 0 ? -innerWidth * 0.35 : innerWidth * 0.35}px)`;
    e2.style.opacity = '0';
    setTimeout(() => { target.click(); e2.style.transition = ''; e2.style.transform = ''; e2.style.opacity = ''; }, 150);
  }
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', () => { if (mode === 'swipe') reset(true); mode = null; }, { passive: true });

  // coming back to a page with the Back button: make sure nothing is left half-swiped
  window.addEventListener('pageshow', () => document.querySelectorAll('.view,.gs .col').forEach(v => { v.style.transform = ''; v.style.opacity = ''; v.style.transition = ''; }));
})();
