/* Thistle Post core: event bus, palette, helpers, constants. Written by the overseer; agents read, don't edit. */
(function (SS) {
  'use strict';
  SS.TITLE = 'Thistle Post';           // working title; change here only (name check still pending)
  SS.VERSION = '0.1.0';
  SS.PUBLIC_URL = null;                   // the game's own public page once hosted (e.g. https://.../); null = private build
  SS.COURIER = 'Thistle';

  // ---- Event bus ----
  const handlers = {};
  SS.bus = {
    on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    off(evt, fn) { const h = handlers[evt]; if (h) { const i = h.indexOf(fn); if (i >= 0) h.splice(i, 1); } },
    emit(evt, data) {
      const h = handlers[evt]; if (!h) return;
      for (const fn of h.slice()) { try { fn(data); } catch (e) { if (typeof console !== 'undefined') console.error('[bus:' + evt + ']', e); } }
    }
  };

  // ---- One colour scheme of the game's own (no theme picker). See design plan, Art, colour, sound and UX. ----
  SS.PALETTE = {
    ink: '#0B1D4D',        // postal navy: outlines, dark text, top bar
    sea: '#00B8D4', seaDeep: '#0067A8', sky: '#2EC4FF',
    paper: '#FFFAF0',      // bright cream white
    red: '#E8102E', redHi: '#FF4D5E',   // postbox red: primary buttons, warnings
    gold: '#FFC21A', goldHi: '#FFE066', // gilt trims, wins (never brown/bronze)
    berry: '#7B2CBF', pink: '#FF3D9A',  // rare accent, rare spark
    green: '#19C26B',      // island grass, success
    coat: '#E8642A',       // Thistle's rust-orange coat (never brown)
    white: '#FFFFFF', dim: '#C9D6F2'
  };
  SS.CSS_VARS = {
    '--ink': SS.PALETTE.ink, '--sea': SS.PALETTE.sea, '--sea-deep': SS.PALETTE.seaDeep, '--sky': SS.PALETTE.sky,
    '--paper': SS.PALETTE.paper, '--red': SS.PALETTE.red, '--red-hi': SS.PALETTE.redHi, '--gold': SS.PALETTE.gold,
    '--gold-hi': SS.PALETTE.goldHi, '--berry': SS.PALETTE.berry, '--pink': SS.PALETTE.pink, '--green': SS.PALETTE.green,
    '--coat': SS.PALETTE.coat, '--text': '#FFFFFF', '--text-dark': SS.PALETTE.ink, '--text-dim': SS.PALETTE.dim
  };
  SS.FONT = '"Fredoka", "Nunito", system-ui, sans-serif';
  SS.HAND_FONT = '"Caveat", "Segoe Print", cursive';   // handwriting in letters

  // ---- Helpers ----
  SS.util = {
    rng(seed) { // mulberry32 -> [0,1)
      let a = seed >>> 0;
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    dateKey(d) { d = d || new Date(); const m = d.getMonth() + 1, day = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day; },
    dayNumber(d) { d = d || new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 1)) / 86400000); }, // days since 2026-01-01 (local date)
    now() { return Date.now(); }
  };

  // ---- Text fit: shrink an element's font until its text fits on its line(s). Used by every DOM module. ----
  // Call after layout. Returns the final px size. minPx default 11.
  SS.fitText = function (el, minPx) {
    if (!el || !el.isConnected) return 0;
    minPx = minPx || 11;
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize) || 16;
    let guard = 30;
    while (guard-- > 0 && size > minPx && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
      size -= 1; el.style.fontSize = size + 'px';
    }
    return size;
  };
  SS.fitAll = function (root) {
    if (!root || !root.querySelectorAll) return;
    for (const e of root.querySelectorAll('[data-fit]')) SS.fitText(e, +e.getAttribute('data-fit') || 11);
  };
})(globalThis.SS = globalThis.SS || {});
