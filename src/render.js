/* Canvas scene and stationery drawing helpers. OWNER: agent B.
   Art direction: "an engraved postage stamp come to life": postal-navy ink outlines, perforated stamp edges, fine
   guilloche lines, gilt corners, glossy wax seals with dark cut-out emblems, a bright cerulean sky over a turquoise
   sea, cream paper, postbox red and gold. One colour scheme of the game's own (SS.PALETTE); never brown.
   Public API: see CONTRACT.md section B. Helpers draw on ANY 2D context (they never read the scene state). */
(function (SS) {
  'use strict';
  const TAU = Math.PI * 2;
  const DEFPAL = {
    ink: '#0B1D4D', sea: '#00B8D4', seaDeep: '#0067A8', sky: '#2EC4FF', paper: '#FFFAF0', red: '#E8102E', redHi: '#FF4D5E',
    gold: '#FFC21A', goldHi: '#FFE066', berry: '#7B2CBF', pink: '#FF3D9A', green: '#19C26B', coat: '#E8642A', white: '#FFFFFF', dim: '#C9D6F2'
  };
  const PAL = () => SS.PALETTE || DEFPAL;
  const FONT = () => SS.FONT || 'system-ui, sans-serif';

  // ================================================================ small helpers
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); }
  function easeIO(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeBack(t) { t = clamp(t, 0, 1); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function nowS() { return (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000; }
  function rng(seed) { let a = (seed >>> 0) || 1; return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }
  const hexCache = {};
  function hexRgb(h) {
    h = String(h || '#000000');
    let c = hexCache[h]; if (c) return c;
    let s = h.replace('#', ''); if (s.length === 3) s = s.split('').map(x => x + x).join('');
    const n = parseInt(s.slice(0, 6), 16) || 0;
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; hexCache[h] = c; return c;
  }
  function rgbHex(c) { return '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
  function mix(a, b, t) { const A = hexRgb(a), B = hexRgb(b); return rgbHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]); }
  function rgba(h, a) { const c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function lum(h) { const c = hexRgb(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  // shade that keeps colour: warm hues lean to red instead of turning brown
  function hsv(h) { const c = hexRgb(h).map(v => v / 255), mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]), d = mx - mn; let H = 0; if (d) { if (mx === c[0]) H = ((c[1] - c[2]) / d) % 6; else if (mx === c[1]) H = (c[2] - c[0]) / d + 2; else H = (c[0] - c[1]) / d + 4; H *= 60; if (H < 0) H += 360; } return [H, mx ? d / mx : 0, mx]; }
  function fromHsv(H, S, V) { H = ((H % 360) + 360) % 360; const f = n => { const k = (n + H / 60) % 6; return V - V * S * Math.max(0, Math.min(k, 4 - k, 1)); }; return rgbHex([f(5) * 255, f(3) * 255, f(1) * 255]); }
  function deep(h, t) {
    const [H, S, V] = hsv(h);
    if (H >= 12 && H <= 70 && S > 0.4) return fromHsv(H - 26 * t, Math.min(1, S + 0.1 * t), V * (1 - 0.22 * t));   // amber/orange -> red-orange
    return fromHsv(H, Math.min(1, S + 0.08 * t), V * (1 - 0.42 * t));
  }
  function bright(h, t) { const [H, S, V] = hsv(h); return fromHsv(H, S * (1 - 0.55 * t), Math.min(1, V + (1 - V) * 0.8 * t + 0.08 * t)); }
  function rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r); c.lineTo(x + r, y + h);
    c.arcTo(x, y + h, x, y + h - r, r); c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
  }
  function lookOf(e) { if (!e) return null; if (typeof e === 'object' && e.look) return e.look; return typeof e === 'object' ? e : null; }
  function font(weight, px) { return weight + ' ' + Math.max(6, Math.round(px)) + 'px ' + FONT(); }
  function seals() { return SS.SEALS || [{ hex: '#FC8B00', emblem: 'sun' }]; }
  function sealHex(s) { const a = seals(); return (a[s] || a[0]).hex; }
  function sealEmblem(s) { const a = seals(); return (a[s] || a[0]).emblem; }

  // guilloche: interlaced sine lines running round a rounded rectangle (engraved banknote border)
  function guilloche(c, x, y, w, h, col, amp, waves, lw, alpha) {
    const per = 2 * (w + h), n = Math.max(24, Math.round(per / 2.2));
    const pos = (u) => { // point on the rect perimeter and its inward normal
      let d = u * per;
      if (d < w) return [x + d, y, 0, 1]; d -= w;
      if (d < h) return [x + w, y + d, -1, 0]; d -= h;
      if (d < w) return [x + w - d, y + h, 0, -1]; d -= w;
      return [x, y + h - d, 1, 0];
    };
    c.save(); c.strokeStyle = col; c.lineWidth = lw || 0.6; c.globalAlpha *= (alpha === undefined ? 1 : alpha);
    const k = Math.max(4, Math.round(per / (waves || 9)));
    for (let ph = 0; ph < 2; ph++) {
      c.beginPath();
      for (let i = 0; i <= n; i++) {
        const u = i / n, p = pos(u % 1), o = amp * Math.sin(u * k * TAU + ph * Math.PI);
        if (i === 0) c.moveTo(p[0] + p[2] * o, p[1] + p[3] * o); else c.lineTo(p[0] + p[2] * o, p[1] + p[3] * o);
      }
      c.stroke();
    }
    c.restore();
  }
  // gilt corner brackets
  function giltCorners(c, x, y, w, h, s, col, lw) {
    c.save(); c.strokeStyle = col || PAL().gold; c.lineWidth = lw || Math.max(1, s * 0.22); c.lineCap = 'round';
    const pts = [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]];
    for (const [px, py, dx, dy] of pts) {
      c.beginPath(); c.moveTo(px + dx * s, py); c.lineTo(px, py); c.lineTo(px, py + dy * s); c.stroke();
      c.beginPath(); c.arc(px + dx * s * 0.45, py + dy * s * 0.45, s * 0.14, 0, TAU); c.fillStyle = col || PAL().gold; c.fill();
    }
    c.restore();
  }
  function goldGrad(c, x0, y0, x1, y1) {
    const P = PAL(), g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, P.goldHi); g.addColorStop(0.45, P.gold); g.addColorStop(0.55, '#FFB000'); g.addColorStop(1, P.goldHi);
    return g;
  }

  // ================================================================ emblem glyphs (unit radius, centred)
  function crescentPath(c) {
    const R = 0.86, ox = 0.4, oy = -0.26, r = 0.72, d = Math.hypot(ox, oy);
    const a = (R * R - r * r + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, R * R - a * a));
    const ux = ox / d, uy = oy / d, px = ux * a, py = uy * a;
    const p1 = [px + -uy * hh, py + ux * hh], p2 = [px - -uy * hh, py - ux * hh];
    const A1 = Math.atan2(p1[1], p1[0]), A2 = Math.atan2(p2[1], p2[0]);
    const B1 = Math.atan2(p1[1] - oy, p1[0] - ox), B2 = Math.atan2(p2[1] - oy, p2[0] - ox);
    c.beginPath(); c.arc(0, 0, R, A1, A2, false); c.arc(ox, oy, r, B2, B1, true); c.closePath();
  }
  function starPath(c, n, ro, ri, rot) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? ri : ro; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath();
  }
  function hollyLeaf(c, ang) {
    c.save(); c.rotate(ang); c.beginPath(); c.moveTo(0, 0);
    const pts = [[0.18, -0.16], [0.3, -0.06], [0.44, -0.2], [0.56, -0.08], [0.78, -0.12], [0.86, 0], [0.78, 0.12], [0.56, 0.08], [0.44, 0.2], [0.3, 0.06], [0.18, 0.16]];
    for (const p of pts) c.lineTo(p[0], p[1]);
    c.closePath(); c.fill(); c.restore();
  }
  // draws a glyph filled in col; vein = colour of interior details (veins, ring holes)
  function glyph(c, name, cx, cy, r, col, vein, ch) {
    c.save(); c.translate(cx, cy);
    if (name === 'initial') {
      c.fillStyle = col; c.font = '700 ' + Math.round(r * 1.55) + 'px Georgia, "Times New Roman", serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(ch || 'A').slice(0, 1).toUpperCase(), 0, r * 0.08);
      c.restore(); return;
    }
    c.scale(r, r); c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
    switch (name) {
      case 'sun': {
        c.beginPath(); c.arc(0, 0, 0.42, 0, TAU); c.fill();
        for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - Math.PI / 2; c.beginPath(); c.moveTo(Math.cos(a - 0.2) * 0.55, Math.sin(a - 0.2) * 0.55); c.lineTo(Math.cos(a) * 0.98, Math.sin(a) * 0.98); c.lineTo(Math.cos(a + 0.2) * 0.55, Math.sin(a + 0.2) * 0.55); c.closePath(); c.fill(); }
        break;
      }
      case 'drop': {
        c.beginPath(); c.moveTo(0, -0.95); c.bezierCurveTo(0.3, -0.5, 0.62, -0.12, 0.62, 0.26); c.arc(0, 0.26, 0.62, 0, Math.PI, false);
        c.bezierCurveTo(-0.62, -0.12, -0.3, -0.5, 0, -0.95); c.closePath(); c.fill();
        c.beginPath(); c.strokeStyle = vein; c.lineWidth = 0.12; c.arc(0, 0.26, 0.38, Math.PI * 0.62, Math.PI * 0.98); c.stroke();
        break;
      }
      case 'leaf': {
        c.rotate(-0.6); c.beginPath(); c.moveTo(0, -0.95); c.quadraticCurveTo(0.78, -0.1, 0, 0.82); c.quadraticCurveTo(-0.78, -0.1, 0, -0.95); c.fill();
        c.lineWidth = 0.13; c.beginPath(); c.moveTo(0, 0.78); c.lineTo(0, 1.0); c.stroke();
        c.strokeStyle = vein; c.lineWidth = 0.09; c.beginPath(); c.moveTo(0, -0.7); c.lineTo(0, 0.68); c.stroke();
        for (let k = -1; k <= 1; k += 2) for (let j = 0; j < 3; j++) { const yy = -0.4 + j * 0.34; c.beginPath(); c.moveTo(0, yy + 0.12); c.lineTo(k * 0.3, yy - 0.08); c.stroke(); }
        break;
      }
      case 'star': starPath(c, 5, 0.98, 0.42, -Math.PI / 2); c.fill(); break;
      case 'anchor': {
        c.lineWidth = 0.16;
        c.beginPath(); c.arc(0, -0.7, 0.17, 0, TAU); c.stroke();
        c.fillRect(-0.08, -0.53, 0.16, 1.28);
        c.fillRect(-0.42, -0.34, 0.84, 0.15);
        c.beginPath(); c.arc(0, 0.12, 0.66, Math.PI * 0.12, Math.PI * 0.88); c.stroke();
        for (const s of [-1, 1]) { const ax = Math.cos(s > 0 ? Math.PI * 0.12 : Math.PI * 0.88) * 0.66, ay = 0.12 + Math.sin(Math.PI * 0.12) * 0.66; c.beginPath(); c.moveTo(ax + s * 0.2, ay - 0.08); c.lineTo(ax - s * 0.06, ay - 0.3); c.lineTo(ax - s * 0.12, ay + 0.06); c.closePath(); c.fill(); }
        break;
      }
      case 'heart': {
        c.beginPath(); c.moveTo(0, 0.88); c.bezierCurveTo(-0.18, 0.62, -0.98, 0.18, -0.92, -0.3); c.bezierCurveTo(-0.86, -0.82, -0.18, -0.9, 0, -0.42);
        c.bezierCurveTo(0.18, -0.9, 0.86, -0.82, 0.92, -0.3); c.bezierCurveTo(0.98, 0.18, 0.18, 0.62, 0, 0.88); c.closePath(); c.fill();
        break;
      }
      case 'crescent': crescentPath(c); c.fill(); c.translate(0.34, -0.2); starPath(c, 4, 0.28, 0.08, 0); c.fill(); break;
      case 'thistle': {
        c.beginPath(); c.ellipse(0, 0.16, 0.36, 0.28, 0, 0, TAU); c.fill();
        for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.3; c.beginPath(); c.moveTo(Math.cos(a - 0.12) * 0.12, -0.02 + Math.sin(a - 0.12) * 0.12); c.lineTo(Math.cos(a) * 0.92, 0.02 + Math.sin(a) * 0.92); c.lineTo(Math.cos(a + 0.12) * 0.12, -0.02 + Math.sin(a + 0.12) * 0.12); c.closePath(); c.fill(); }
        c.fillRect(-0.06, 0.4, 0.12, 0.58);
        c.beginPath(); c.moveTo(0, 0.7); c.quadraticCurveTo(0.42, 0.46, 0.6, 0.62); c.quadraticCurveTo(0.36, 0.78, 0, 0.82); c.fill();
        c.beginPath(); c.moveTo(0, 0.62); c.quadraticCurveTo(-0.42, 0.4, -0.6, 0.54); c.quadraticCurveTo(-0.36, 0.72, 0, 0.74); c.fill();
        c.strokeStyle = vein; c.lineWidth = 0.07;
        for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 0.2 - 0.12, 0.02); c.lineTo(i * 0.2 + 0.12, 0.32); c.stroke(); c.beginPath(); c.moveTo(i * 0.2 + 0.12, 0.02); c.lineTo(i * 0.2 - 0.12, 0.32); c.stroke(); }
        break;
      }
      case 'crest': {
        c.beginPath(); c.moveTo(-0.72, -0.78); c.lineTo(0.72, -0.78); c.lineTo(0.72, -0.02); c.quadraticCurveTo(0.7, 0.62, 0, 0.95); c.quadraticCurveTo(-0.7, 0.62, -0.72, -0.02); c.closePath(); c.fill();
        c.strokeStyle = vein; c.lineWidth = 0.13; c.beginPath(); c.moveTo(0, -0.62); c.lineTo(0, 0.7); c.moveTo(-0.55, -0.15); c.lineTo(0.55, -0.15); c.stroke();
        break;
      }
      case 'holly': {
        hollyLeaf(c, -2.5); hollyLeaf(c, -0.64); hollyLeaf(c, 1.57);
        c.fillStyle = vein; for (const [bx, by] of [[-0.14, 0.02], [0.14, 0.06], [0, -0.18]]) { c.beginPath(); c.arc(bx, by, 0.2, 0, TAU); c.fillStyle = col; c.fill(); c.beginPath(); c.arc(bx - 0.06, by - 0.06, 0.06, 0, TAU); c.fillStyle = vein; c.fill(); }
        break;
      }
      default: c.beginPath(); c.arc(0, 0, 0.6, 0, TAU); c.fill();
    }
    c.restore();
  }

  // ================================================================ drawSeal
  // wax: seal id (0..6), a wax stationery entry, or a look {base, accent, finish}; emblem: entry, look {glyph} or name
  function resolveWax(w) {
    if (typeof w === 'number' || (typeof w === 'string' && /^\d+$/.test(w))) { const s = +w; return { base: sealHex(s), accent: null, finish: 'gloss', seal: s }; }
    if (typeof w === 'string' && w[0] === '#') return { base: w, finish: 'gloss' };
    const lk = lookOf(w); if (lk && lk.base) return lk;
    return { base: PAL().red, finish: 'gloss' };
  }
  function resolveGlyph(e, wax) {
    if (typeof e === 'string') { if (e.length === 1) return ['initial', e]; if (e.indexOf('initial:') === 0) return ['initial', e.slice(8)]; return [e, null]; }
    const lk = lookOf(e);
    if (lk && lk.glyph) return [lk.glyph, lk.char || lk.initial || (e && e.char) || null];
    if (wax && typeof wax.seal === 'number') return [sealEmblem(wax.seal), null];
    return ['heart', null];
  }
  function waxBlob(c, cx, cy, r, seed) {
    const n = 13, R = rng(seed), pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU + 0.3, q = r * (0.9 + 0.1 * R()); pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]); }
    c.beginPath();
    const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const s0 = m(pts[n - 1], pts[0]); c.moveTo(s0[0], s0[1]);
    for (let i = 0; i < n; i++) { const p = pts[i], q = m(p, pts[(i + 1) % n]); c.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
    c.closePath();
  }
  function drawSeal(c, cx, cy, r, waxIn, emblemIn, opts) {
    opts = opts || {};
    const P = PAL(), wax = resolveWax(waxIn), base = wax.base, fin = wax.finish || 'gloss';
    const [gname, gch] = resolveGlyph(emblemIn, wax);
    const ch = gch || opts.initial || null;
    const dark = lum(base) < 0.06;
    const acc = wax.accent || (dark ? P.gold : bright(base, 0.55));
    const rimCol = dark ? mix(base, '#6A7BFF', 0.35) : deep(base, 0.38);
    const crack = clamp(opts.crack || 0, 0, 1), A0 = c.globalAlpha;
    const seed = (opts.seed || 0) + Math.round(hsv(base)[0]) + 11;
    c.save();
    const drawWhole = () => {
      // outer drip of wax
      waxBlob(c, cx, cy, r, seed);
      c.fillStyle = rimCol; c.fill();
      c.lineWidth = Math.max(0.8, r * 0.07); c.strokeStyle = dark ? mix(base, '#8FA0FF', 0.5) : P.ink; c.stroke();
      // pressed disc
      const g = c.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r * 0.82);
      g.addColorStop(0, bright(base, 0.38)); g.addColorStop(0.55, base); g.addColorStop(1, deep(base, 0.22));
      c.beginPath(); c.arc(cx, cy, r * 0.76, 0, TAU); c.fillStyle = g; c.fill();
      // finish
      if (fin !== 'gloss') {
        c.save(); c.beginPath(); c.arc(cx, cy, r * 0.76, 0, TAU); c.clip();
        if (fin === 'marbled') {
          c.strokeStyle = rgba(acc, 0.75); c.lineWidth = r * 0.1;
          for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20, x = cx - r + t * 2 * r, y = cy + (k - 1) * r * 0.45 + Math.sin(t * 7 + k * 2) * r * 0.18; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
        } else if (fin === 'metallic') {
          const lg = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
          lg.addColorStop(0, rgba('#FFFFFF', 0.0)); lg.addColorStop(0.35, rgba(acc, 0.55)); lg.addColorStop(0.5, rgba('#FFFFFF', 0.5)); lg.addColorStop(0.65, rgba(acc, 0.55)); lg.addColorStop(1, rgba('#FFFFFF', 0));
          c.fillStyle = lg; c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
        } else if (fin === 'glitter') {
          const R2 = rng(seed + 5); c.fillStyle = acc;
          for (let i = 0; i < 26; i++) { const a = R2() * TAU, q = Math.sqrt(R2()) * r * 0.74, s = r * (0.03 + R2() * 0.05); c.globalAlpha = A0 * (0.6 + R2() * 0.4); c.fillRect(cx + Math.cos(a) * q - s / 2, cy + Math.sin(a) * q - s / 2, s, s); }
          c.globalAlpha = A0;
        }
        c.restore();
      }
      // groove ring
      c.beginPath(); c.arc(cx, cy, r * 0.76, 0, TAU); c.lineWidth = Math.max(0.6, r * 0.05); c.strokeStyle = rgba(dark ? '#000000' : deep(base, 0.6), 0.55); c.stroke();
      c.beginPath(); c.arc(cx, cy, r * 0.66, Math.PI * 0.15, Math.PI * 0.85); c.lineWidth = Math.max(0.5, r * 0.035); c.strokeStyle = rgba('#FFFFFF', 0.35); c.stroke();
      // emblem: dark cut-out with a light lip (pressed into the wax); the dark seal gets a gilt emblem
      const er = r * 0.5;
      const cut = dark ? P.gold : mix(P.ink, deep(base, 0.8), 0.22);
      const lip = dark ? rgba('#000000', 0.5) : rgba(bright(base, 0.7), 0.6);
      const vein = dark ? deep(base, 0.2) : base;
      glyph(c, gname, cx + er * 0.09, cy + er * 0.1, er, lip, lip, ch);
      glyph(c, gname, cx, cy, er, cut, vein, ch);
      // gloss
      c.save(); c.globalAlpha = A0 * (dark ? 0.35 : 0.5); c.fillStyle = '#FFFFFF';
      c.beginPath(); c.ellipse(cx - r * 0.34, cy - r * 0.42, r * 0.26, r * 0.12, -0.6, 0, TAU); c.fill();
      c.globalAlpha = A0 * (dark ? 0.5 : 0.75); c.beginPath(); c.arc(cx - r * 0.58, cy - r * 0.12, r * 0.06, 0, TAU); c.fill();
      c.restore();
    };
    if (crack <= 0) drawWhole();
    else {
      // cracked: a zig-zag split with a dark break edge; past 0.4 the halves pull apart and tilt
      const sep = Math.max(0, crack - 0.4) / 0.6 * r * 0.4, tilt = Math.max(0, crack - 0.4) * 0.12;
      const Z = [[-1.08, 0.06], [-0.55, -0.14], [-0.2, 0.12], [0.15, -0.1], [0.5, 0.14], [1.08, -0.04]];
      for (const side of [1, -1]) {
        c.save();
        c.translate(cx, cy - side * sep); c.rotate(-side * tilt); c.translate(-cx, -cy);
        c.beginPath(); c.moveTo(cx - r * 1.4, cy - side * r * 1.4); c.lineTo(cx - r * 1.4, cy + Z[0][1] * r);
        for (const [px, py] of Z) c.lineTo(cx + px * r, cy + py * r);
        c.lineTo(cx + r * 1.4, cy + Z[5][1] * r); c.lineTo(cx + r * 1.4, cy - side * r * 1.4); c.closePath();
        c.save(); c.clip(); drawWhole(); waxBlob(c, cx, cy, r * 1.01, seed); c.clip();
        c.beginPath(); Z.forEach(([px, py], i) => { if (i) c.lineTo(cx + px * r, cy + py * r); else c.moveTo(cx + px * r, cy + py * r); });
        c.strokeStyle = dark ? mix(base, '#8FA0FF', 0.5) : P.ink; c.lineWidth = Math.max(1, r * 0.12) * Math.min(1, crack * 3); c.stroke();
        c.restore(); c.restore();
      }
    }
    c.restore();
  }

  // ================================================================ stationery patterns
  function pattern(c, x, y, w, h, look, kind) {
    const P = PAL(), acc = look.accent || P.ink, pat = look.pattern || 'plain', u = Math.min(w, h), A0 = c.globalAlpha;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    switch (pat) {
      case 'ruled': {
        c.strokeStyle = rgba(acc, 0.38); c.lineWidth = Math.max(0.5, u * 0.006);
        const gap = Math.max(6, h / 14);
        for (let yy = y + gap * 2; yy < y + h - gap * 0.5; yy += gap) { c.beginPath(); c.moveTo(x + w * 0.06, yy); c.lineTo(x + w * 0.94, yy); c.stroke(); }
        c.strokeStyle = rgba(P.red, 0.45); c.beginPath(); c.moveTo(x + w * 0.13, y); c.lineTo(x + w * 0.13, y + h); c.stroke();
        break;
      }
      case 'engraved': {
        const m = Math.max(3, u * 0.05);
        guilloche(c, x + m, y + m, w - 2 * m, h - 2 * m, acc, Math.max(0.8, u * 0.012), Math.max(6, u * 0.09), Math.max(0.5, u * 0.005), 0.75);
        c.strokeStyle = rgba(acc, 0.7); c.lineWidth = Math.max(0.6, u * 0.006); c.strokeRect(x + m * 1.8, y + m * 1.8, w - m * 3.6, h - m * 3.6);
        if (u > 30) giltCorners(c, x + m * 1.8, y + m * 1.8, w - m * 3.6, h - m * 3.6, m * 1.4, P.gold, Math.max(0.8, u * 0.01));
        break;
      }
      case 'botanical': {
        c.strokeStyle = rgba(acc, 0.55); c.fillStyle = rgba(acc, 0.32); c.lineWidth = Math.max(0.6, u * 0.008);
        const sprig = (sx, sy, ang, len) => {
          c.save(); c.translate(sx, sy); c.rotate(ang);
          c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.15, len, 0); c.stroke();
          for (let i = 1; i <= 5; i++) { const t = i / 6, px = len * t, py = -len * 0.15 * Math.sin(t * Math.PI); for (const s of [-1, 1]) { c.save(); c.translate(px, py); c.rotate(s * 0.8); c.beginPath(); c.ellipse(len * 0.07, 0, len * 0.08, len * 0.03, 0, 0, TAU); c.fill(); c.restore(); } }
          c.restore();
        };
        const L = u * 0.45;
        sprig(x, y, 0.6, L); sprig(x + w, y, Math.PI - 0.6, L); sprig(x, y + h, -0.6, L); sprig(x + w, y + h, Math.PI + 0.6, L);
        break;
      }
      case 'tartan': {
        const s = Math.max(8, u / 6);
        c.globalAlpha = A0 * 0.28; c.fillStyle = acc;
        for (let xx = x - s; xx < x + w + s; xx += s * 2) c.fillRect(xx, y, s * 0.7, h);
        for (let yy = y - s; yy < y + h + s; yy += s * 2) c.fillRect(x, yy, w, s * 0.7);
        c.globalAlpha = A0 * 0.5; c.fillStyle = look.base && lum(look.base) < 0.2 ? P.gold : P.ink;
        for (let xx = x + s * 0.3; xx < x + w; xx += s * 2) c.fillRect(xx, y, Math.max(0.8, s * 0.07), h);
        for (let yy = y + s * 0.3; yy < y + h; yy += s * 2) c.fillRect(x, yy, w, Math.max(0.8, s * 0.07));
        c.globalAlpha = A0 * 0.22; c.fillStyle = P.green;
        for (let xx = x + s; xx < x + w; xx += s * 4) c.fillRect(xx, y, s * 0.25, h);
        break;
      }
      case 'stripes': {
        // airmail border: red and navy slanted bars
        const s = Math.max(4, u * 0.1), bw = Math.max(3, u * 0.075);
        c.save(); rr(c, x, y, w, h, 0); c.rect(x + bw, y + bw, w - 2 * bw, h - 2 * bw); c.clip('evenodd');
        let k = 0;
        for (let d = -h; d < w + h; d += s, k++) { c.fillStyle = k % 2 ? (look.base && lum(look.base) < 0.3 ? P.paper : P.ink) : acc; c.beginPath(); c.moveTo(x + d, y); c.lineTo(x + d + s * 0.5, y); c.lineTo(x + d + s * 0.5 - h, y + h); c.lineTo(x + d - h, y + h); c.closePath(); c.fill(); }
        c.restore();
        break;
      }
      case 'dots': {
        const s = Math.max(6, u / 7); c.fillStyle = rgba(acc, 0.7);
        let row = 0;
        for (let yy = y + s / 2; yy < y + h + s; yy += s * 0.86, row++) for (let xx = x + (row % 2 ? s / 2 : 0); xx < x + w + s; xx += s) { c.beginPath(); c.arc(xx, yy, s * 0.14, 0, TAU); c.fill(); }
        break;
      }
      case 'waves': {
        const s = Math.max(6, u / 6); c.strokeStyle = rgba(acc, 0.65); c.lineWidth = Math.max(0.7, s * 0.09);
        let row = 0;
        for (let yy = y + s * 0.6; yy < y + h + s; yy += s * 0.62, row++) { c.beginPath(); for (let xx = x - s + (row % 2) * s * 0.5; xx < x + w + s; xx += s) { c.moveTo(xx, yy); c.arc(xx + s * 0.5, yy, s * 0.5, Math.PI, TAU); } c.stroke(); }
        break;
      }
      case 'holly': {
        const s = Math.max(12, u / 3.2), R = rng(77);
        for (let yy = y + s * 0.4; yy < y + h + s; yy += s) for (let xx = x + s * 0.3; xx < x + w + s; xx += s * 1.1) {
          const jx = xx + (R() - 0.5) * s * 0.3, jy = yy + (R() - 0.5) * s * 0.3;
          c.save(); c.globalAlpha = A0 * 0.8; glyph(c, 'holly', jx, jy, s * 0.32, acc, look.base || P.paper); c.restore();
          c.fillStyle = P.red; for (const [bx, by] of [[-0.05, 0.01], [0.05, 0.02], [0, -0.06]]) { c.beginPath(); c.arc(jx + bx * s, jy + by * s, s * 0.06, 0, TAU); c.fill(); }
        }
        break;
      }
      default: break;
    }
    c.restore();
  }

  // ================================================================ drawStamp
  function perfPath(c, x, y, w, h, rb) {
    const nx = Math.max(2, Math.round(w / (rb * 3.1))), ny = Math.max(2, Math.round(h / (rb * 3.1)));
    c.beginPath(); c.moveTo(x, y);
    for (let i = 0; i < nx; i++) { const bx = x + (i + 0.5) * w / nx; c.lineTo(bx - rb, y); c.arc(bx, y, rb, Math.PI, 0, true); }
    c.lineTo(x + w, y);
    for (let i = 0; i < ny; i++) { const by = y + (i + 0.5) * h / ny; c.lineTo(x + w, by - rb); c.arc(x + w, by, rb, -Math.PI / 2, Math.PI / 2, true); }
    c.lineTo(x + w, y + h);
    for (let i = nx - 1; i >= 0; i--) { const bx = x + (i + 0.5) * w / nx; c.lineTo(bx + rb, y + h); c.arc(bx, y + h, rb, 0, Math.PI, true); }
    c.lineTo(x, y + h);
    for (let i = ny - 1; i >= 0; i--) { const by = y + (i + 0.5) * h / ny; c.lineTo(x, by + rb); c.arc(x, by, rb, Math.PI / 2, -Math.PI / 2, true); }
    c.closePath();
  }
  function stampMotif(c, design, x, y, w, h, base, acc) {
    if (!(w > 2 && h > 2)) return; // overseer: tiny or collapsed stamps threw a negative arc radius
    const P = PAL(), cx = x + w / 2, u = Math.min(w, h), ink = mix(base, P.ink, 0.45);
    if (!(u > 3)) return;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    // engraved sky lines
    c.strokeStyle = rgba(base, 0.28); c.lineWidth = Math.max(0.4, u * 0.012);
    for (let yy = y + u * 0.06; yy < y + h * 0.62; yy += Math.max(1.6, u * 0.06)) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke(); }
    c.lineWidth = Math.max(0.6, u * 0.03); c.lineJoin = 'round';
    if (design === 'thistle') {
      c.save(); c.translate(cx, y + h * 0.52); c.fillStyle = base; glyph(c, 'thistle', 0, 0, u * 0.42, base, acc); c.restore();
      c.fillStyle = acc; c.beginPath(); c.arc(x + w * 0.78, y + h * 0.2, u * 0.08, 0, TAU); c.fill();
    } else if (design === 'lighthouse') {
      c.fillStyle = rgba(base, 0.55); c.fillRect(x, y + h * 0.78, w, h * 0.22);
      const tw = u * 0.2, tb = y + h * 0.82, tt = y + h * 0.26;
      c.beginPath(); c.moveTo(cx - tw * 0.7, tb); c.lineTo(cx - tw * 0.45, tt); c.lineTo(cx + tw * 0.45, tt); c.lineTo(cx + tw * 0.7, tb); c.closePath(); c.fillStyle = P.paper; c.fill(); c.strokeStyle = ink; c.stroke();
      c.fillStyle = base; for (let k = 0; k < 2; k++) { const yy = tt + (tb - tt) * (0.22 + k * 0.4); c.fillRect(cx - tw * 0.62, yy, tw * 1.24, (tb - tt) * 0.16); }
      c.fillStyle = acc; c.fillRect(cx - tw * 0.4, tt - u * 0.12, tw * 0.8, u * 0.12); c.beginPath(); c.moveTo(cx - tw * 0.5, tt - u * 0.12); c.lineTo(cx, tt - u * 0.22); c.lineTo(cx + tw * 0.5, tt - u * 0.12); c.fillStyle = base; c.fill();
      c.strokeStyle = rgba(acc, 0.9); c.lineWidth = Math.max(0.6, u * 0.025);
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * tw * 0.5, tt - u * 0.06); c.lineTo(cx + s * w * 0.6, tt - u * 0.2); c.moveTo(cx + s * tw * 0.5, tt - u * 0.06); c.lineTo(cx + s * w * 0.6, tt + u * 0.04); c.stroke(); }
    } else if (design === 'skerry') {
      c.fillStyle = acc; c.beginPath(); c.arc(x + w * 0.75, y + h * 0.24, u * 0.1, 0, TAU); c.fill();
      c.fillStyle = base; c.beginPath(); c.moveTo(x - 2, y + h * 0.72); c.quadraticCurveTo(x + w * 0.3, y + h * 0.4, x + w * 0.6, y + h * 0.56); c.quadraticCurveTo(x + w * 0.85, y + h * 0.5, x + w + 2, y + h * 0.7); c.lineTo(x + w + 2, y + h); c.lineTo(x - 2, y + h); c.closePath(); c.fill();
      c.fillStyle = P.paper; c.fillRect(x + w * 0.34, y + h * 0.42, u * 0.2, u * 0.13); c.fillStyle = mix(base, P.ink, 0.4);
      c.beginPath(); c.moveTo(x + w * 0.32, y + h * 0.43); c.lineTo(x + w * 0.34 + u * 0.1, y + h * 0.33); c.lineTo(x + w * 0.36 + u * 0.2, y + h * 0.43); c.closePath(); c.fill();
      c.strokeStyle = rgba(P.paper, 0.8); c.lineWidth = Math.max(0.5, u * 0.02);
      for (let k = 0; k < 3; k++) { const yy = y + h * (0.78 + k * 0.08); c.beginPath(); for (let xx = x; xx <= x + w; xx += u * 0.12) { c.moveTo(xx, yy); c.quadraticCurveTo(xx + u * 0.03, yy - u * 0.03, xx + u * 0.06, yy); } c.stroke(); }
    } else if (design === 'holly') {
      glyph(c, 'holly', cx, y + h * 0.5, u * 0.38, base, acc);
      c.fillStyle = acc; for (const [bx, by] of [[-0.05, 0.0], [0.06, 0.02], [0, -0.07]]) { c.beginPath(); c.arc(cx + bx * u, y + h * 0.5 + by * u, u * 0.07, 0, TAU); c.fill(); }
      c.fillStyle = rgba(P.white, 0.9); const R = rng(3); for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + R() * w, y + R() * h * 0.9, u * 0.02 + R() * u * 0.02, 0, TAU); c.fill(); }
    } else if (design === 'penny') {
      c.fillStyle = base; c.beginPath(); c.ellipse(cx, y + h * 0.5, w * 0.36, h * 0.38, 0, 0, TAU); c.fill();
      c.strokeStyle = acc; c.lineWidth = Math.max(0.6, u * 0.03); c.stroke();
      c.save(); c.translate(cx, y + h * 0.53); drawThistleHeadSil(c, u * 0.5, P.paper); c.restore();
    } else {
      glyph(c, 'crest', cx, y + h * 0.5, u * 0.38, base, acc);
    }
    c.restore();
  }
  function drawThistleHeadSil(c, s, col) {
    // cameo silhouette of Thistle's head (horns, fringe) in one colour
    c.save(); c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, s * 0.3, 0, TAU); c.fill();
    c.lineWidth = s * 0.09; c.beginPath(); c.moveTo(-s * 0.18, -s * 0.2); c.quadraticCurveTo(-s * 0.48, -s * 0.22, -s * 0.5, -s * 0.46); c.moveTo(s * 0.18, -s * 0.2); c.quadraticCurveTo(s * 0.48, -s * 0.22, s * 0.5, -s * 0.46); c.stroke();
    c.beginPath(); c.ellipse(0, s * 0.22, s * 0.2, s * 0.14, 0, 0, TAU); c.fill();
    c.restore();
  }
  function drawStamp(c, x, y, w, h, entry) {
    const P = PAL(), lk = lookOf(entry) || {};
    const base = lk.base || P.berry, acc = lk.accent || P.gold, design = lk.design || 'thistle';
    const u = Math.min(w, h), rb = Math.max(0.9, u * 0.045);
    if (!(u > 4)) return;
    c.save();
    perfPath(c, x, y, w, h, rb); c.fillStyle = P.paper; c.fill();
    c.lineWidth = Math.max(0.5, u * 0.012); c.strokeStyle = rgba(P.ink, 0.55); c.stroke();
    const m = rb * 2.1, fx = x + m, fy = y + m, fw = w - 2 * m, fh = h - 2 * m;
    c.fillStyle = base; c.fillRect(fx, fy, fw, fh);
    const lm = Math.max(1.5, u * 0.07);
    guilloche(c, fx + lm * 0.5, fy + lm * 0.5, fw - lm, fh - lm, acc, Math.max(0.4, u * 0.012), Math.max(3, u * 0.07), Math.max(0.4, u * 0.01), 0.9);
    const px = fx + lm, py = fy + lm, pw = fw - 2 * lm, ph = fh - 2 * lm - (u > 34 ? u * 0.1 : 0);
    const pg = c.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, mix(base, '#FFFFFF', 0.86)); pg.addColorStop(1, mix(base, '#FFFFFF', 0.7));
    c.fillStyle = pg; c.fillRect(px, py, pw, ph);
    stampMotif(c, design, px, py, pw, ph, base, acc);
    c.strokeStyle = acc; c.lineWidth = Math.max(0.5, u * 0.015); c.strokeRect(px, py, pw, ph);
    if (u > 34) {
      c.fillStyle = acc; c.font = font('700', u * 0.1); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('LITTLE SKERRY', x + w / 2, py + ph + (fy + fh - py - ph) / 2, pw);
    }
    if (u > 24) { c.fillStyle = P.paper; c.font = font('700', u * 0.14); c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('1', fx + lm * 0.4, fy + lm * 0.2); }
    c.restore();
  }

  // ================================================================ drawPaper
  function drawPaper(c, x, y, w, h, entry) {
    const P = PAL(), lk = lookOf(entry) || { base: P.paper, accent: P.seaDeep, pattern: 'ruled' };
    const u = Math.min(w, h);
    c.save();
    rr(c, x, y, w, h, u * 0.02); c.fillStyle = lk.base || P.paper; c.fill();
    const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fill();
    pattern(c, x, y, w, h, lk, 'paper');
    rr(c, x, y, w, h, u * 0.02); c.lineWidth = Math.max(0.6, u * 0.004); c.strokeStyle = rgba(P.ink, 0.35); c.stroke();
    c.restore();
  }

  // ================================================================ drawEnvelope
  const GAME_ENV = { base: '#FFFAF0', accent: '#00B8D4', pattern: 'game' };
  function drawEnvelope(c, x, y, w, h, deco, o) {
    o = o || {};
    const P = PAL(), d = deco || {};
    const env = lookOf(d.envelope) || GAME_ENV, liner = lookOf(d.liner) || { base: P.sea, accent: P.paper, pattern: 'waves' };
    const baseC = env.base || P.paper, darkEnv = lum(baseC) < 0.25;
    const lineC = darkEnv ? mix(baseC, '#FFFFFF', 0.45) : P.ink;
    const r = Math.min(w, h) * 0.08, lw = Math.max(0.9, h * 0.032), open = clamp(o.open || 0, 0, 1);
    const tipY0 = y + h * 0.6, tipY = lerp(tipY0, y - h * 0.62, easeIO(open));
    const sealR = o.sealR || Math.min(h * 0.33, w * 0.24);
    const flap = (inner) => {
      c.beginPath(); c.moveTo(x + r * 0.9, y + lw * 0.6);
      c.lineTo(x + w * 0.5 - w * 0.07, tipY - (tipY - y) * 0.1); c.quadraticCurveTo(x + w * 0.5, tipY + (tipY > y ? h * 0.02 : -h * 0.02), x + w * 0.5 + w * 0.07, tipY - (tipY - y) * 0.1);
      c.lineTo(x + w - r * 0.9, y + lw * 0.6); c.closePath();
      if (inner) { c.fillStyle = liner.base || P.sea; c.fill(); c.save(); c.clip(); pattern(c, x, Math.min(tipY, y) - 2, w, Math.abs(y - tipY) + 4, liner, 'liner'); c.restore(); }
      else {
        const g = c.createLinearGradient(0, y, 0, tipY); g.addColorStop(0, mix(baseC, '#FFFFFF', 0.4)); g.addColorStop(1, baseC);
        c.fillStyle = g; c.fill();
        if (env.pattern && env.pattern !== 'plain' && env.pattern !== 'game') { c.save(); c.clip(); pattern(c, x, y, w, h, env, 'envelope'); c.restore(); }
      }
      c.lineWidth = lw * 0.9; c.strokeStyle = lineC; c.lineJoin = 'round'; c.stroke();
    };
    c.save();
    if (o.back) {
      // the address side: stamp, postmark and a handwritten address; no seal showing
      rr(c, x, y, w, h, r); c.fillStyle = baseC; c.fill();
      c.save(); c.clip();
      if (env.pattern === 'game') { const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#FFF1D6'); c.fillStyle = g; c.fillRect(x, y, w, h); }
      else pattern(c, x, y, w, h, env, 'envelope');
      c.restore();
      const sw = w * 0.24, sh = Math.min(h * 0.42, sw * 1.2);
      drawStamp(c, x + w - sw - w * 0.07, y + h * 0.1, sw, sh, d.stamp || { look: { design: 'thistle', base: P.red, accent: P.gold } });
      c.save(); c.strokeStyle = rgba(P.ink, 0.6); c.lineWidth = Math.max(0.6, h * 0.018);
      const pmx = x + w - sw - w * 0.1, pmy = y + h * 0.1 + sh * 0.5, pr = sh * 0.48;
      c.beginPath(); c.arc(pmx, pmy, pr, 0, TAU); c.stroke(); c.beginPath(); c.arc(pmx, pmy, pr * 0.72, 0, TAU); c.stroke();
      for (let k = -1; k <= 1; k++) { c.beginPath(); for (let i = 0; i <= 10; i++) { const xx = pmx + pr * 0.9 + i * sw * 0.12, yy = pmy + k * pr * 0.35 + Math.sin(i * 1.4) * pr * 0.12; if (i) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.stroke(); }
      c.restore();
      c.save(); c.strokeStyle = darkEnv ? rgba('#FFFFFF', 0.8) : rgba(P.seaDeep, 0.9); c.lineWidth = Math.max(0.8, h * 0.035); c.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const ly = y + h * (0.5 + k * 0.15), lx0 = x + w * (0.2 + k * 0.04), lx1 = x + w * (0.66 - k * 0.08);
        c.beginPath(); for (let i = 0; i <= 14; i++) { const t = i / 14, xx = lerp(lx0, lx1, t), yy = ly + Math.sin(t * 22 + k) * h * 0.03 - Math.abs(Math.sin(t * 9 + k * 3)) * h * 0.03; if (i) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.stroke();
      }
      c.restore();
      rr(c, x, y, w, h, r); c.lineWidth = lw; c.strokeStyle = lineC; c.stroke();
      if (env.pattern === 'game' && w > 34) guilloche(c, x + lw * 1.6, y + lw * 1.6, w - lw * 3.2, h - lw * 3.2, P.sea, Math.max(0.5, h * 0.012), Math.max(4, h * 0.11), Math.max(0.4, h * 0.012), 0.6);
      c.restore(); return;
    }
    if (open >= 0.5) flap(true);
    const bodyFill = () => {
      if (env.pattern === 'game') { const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#FFF0D2'); c.fillStyle = g; c.fillRect(x - 1, y - 1, w + 2, h + 2); }
      else { c.fillStyle = baseC; c.fillRect(x - 1, y - 1, w + 2, h + 2); pattern(c, x, y, w, h, env, 'envelope'); }
    };
    const pocketV = h * 0.56, pocketTop = h * 0.1;
    if (open > 0) {
      // inside: the back panel shows the liner, the letter may peek out, then the pocket front
      rr(c, x, y, w, h, r); c.fillStyle = liner.base || P.sea; c.fill();
      c.save(); c.clip(); pattern(c, x, y, w, h, liner, 'liner');
      const sg = c.createLinearGradient(0, y, 0, y + h * 0.5); sg.addColorStop(0, 'rgba(11,29,77,0.4)'); sg.addColorStop(1, 'rgba(11,29,77,0)'); c.fillStyle = sg; c.fillRect(x, y, w, h * 0.5); c.restore();
      if (o.peek) {
        const py = y + h * (0.16 - 0.55 * o.peek);
        c.save(); rr(c, x + w * 0.1, py, w * 0.8, h * 0.8, h * 0.02); c.fillStyle = P.paper; c.fill(); c.lineWidth = lw * 0.6; c.strokeStyle = rgba(P.ink, 0.45); c.stroke();
        c.strokeStyle = rgba(P.seaDeep, 0.35); c.lineWidth = Math.max(0.5, h * 0.012); for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(x + w * 0.18, py + h * 0.1 * k + h * 0.04); c.lineTo(x + w * 0.82, py + h * 0.1 * k + h * 0.04); c.stroke(); }
        c.restore();
      }
      c.save();
      c.beginPath(); c.moveTo(x, y + pocketTop); c.lineTo(x + w * 0.5, y + pocketV); c.lineTo(x + w, y + pocketTop); c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r); c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r); c.closePath();
      c.clip(); bodyFill();
      c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w * 0.5, y + h * 0.5); c.lineTo(x + w, y + h); c.strokeStyle = rgba(lineC, darkEnv ? 0.5 : 0.28); c.lineWidth = lw * 0.7; c.stroke();
      c.restore();
      c.beginPath(); c.moveTo(x, y + pocketTop); c.lineTo(x + w * 0.5, y + pocketV); c.lineTo(x + w, y + pocketTop); c.strokeStyle = lineC; c.lineWidth = lw * 0.85; c.lineJoin = 'round'; c.stroke();
    } else {
      rr(c, x, y, w, h, r); c.save(); c.clip(); bodyFill();
      c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w * 0.5, y + h * 0.5); c.lineTo(x + w, y + h);
      c.strokeStyle = rgba(lineC, darkEnv ? 0.5 : 0.28); c.lineWidth = lw * 0.7; c.stroke();
      // fine engraved border (the game's own envelopes)
      if (env.pattern === 'game' && w > 34) guilloche(c, x + lw * 1.6, y + lw * 1.6, w - lw * 3.2, h - lw * 3.2, P.sea, Math.max(0.5, h * 0.012), Math.max(4, h * 0.11), Math.max(0.4, h * 0.012), 0.75);
      c.restore();
    }
    rr(c, x, y, w, h, r); c.lineWidth = lw; c.strokeStyle = lineC; c.stroke();
    if (w > 34) giltCorners(c, x + lw * 2.2, y + lw * 2.2, w - lw * 4.4, h - lw * 4.4, Math.max(2.5, h * 0.1), P.gold, Math.max(0.8, h * 0.028));
    if (open < 0.5) {
      // shadow under the flap then the flap
      c.save(); c.translate(0, lw * 0.9); c.globalAlpha *= 0.18; c.beginPath(); c.moveTo(x + r, y + r * 0.4); c.lineTo(x + w * 0.5, tipY); c.lineTo(x + w - r, y + r * 0.4); c.lineWidth = lw * 1.4; c.strokeStyle = P.ink; c.stroke(); c.restore();
      flap(false);
    }
    // seal
    const wax = d.wax !== undefined && d.wax !== null ? d.wax : (o.seal !== undefined ? o.seal : 4);
    const emb = d.emblem !== undefined && d.emblem !== null ? d.emblem : null;
    const initial = d.initial || (d.sig ? String(d.sig).trim()[0] : null) || o.initial;
    if (o.noSeal) { /* nothing */ }
    else if (open <= 0) drawSeal(c, x + w / 2, y + h * 0.6, sealR, wax, emb, { crack: o.crack || 0, initial });
    else {
      // broken seal: one half rides up on the flap tip, the other stays on the pocket
      for (const side of [1, -1]) {
        if (side > 0 && open >= 0.5) continue;
        c.save();
        c.beginPath(); if (side > 0) c.rect(x - w, y - h * 2, w * 3, h * 2 + h * 0.6); else c.rect(x - w, y + h * 0.6, w * 3, h * 2);
        c.clip(); c.translate(0, side > 0 ? tipY - tipY0 : 0);
        drawSeal(c, x + w / 2, y + h * 0.6, sealR, wax, emb, { crack: 0.3, initial });
        c.restore();
      }
    }
    c.restore();
  }

  // ================================================================ Thistle
  function scallopEllipse(c, cx, cy, rx, ry, n, depth, rot) {
    c.beginPath(); rot = rot || 0;
    for (let i = 0; i <= n; i++) {
      const a0 = rot + (i - 1) / n * TAU, a1 = rot + i / n * TAU, am = (a0 + a1) / 2;
      const p1 = [cx + Math.cos(a1) * rx, cy + Math.sin(a1) * ry];
      if (i === 0) { c.moveTo(p1[0], p1[1]); continue; }
      c.quadraticCurveTo(cx + Math.cos(am) * rx * (1 + depth), cy + Math.sin(am) * ry * (1 + depth), p1[0], p1[1]);
    }
    c.closePath();
  }
  const COAT = { hi: '#FF9A55', lo: '#D9441A', fringe: '#FF8240', fringeLo: '#E0501E', muzzle: '#FFB8A4', nose: '#FF8FA3', horn: '#FFF6DE', hornLo: '#F2DDA6', ear: '#FF9BB5' };
  // head centred at (0,0) in units of s (head about 1.25 s wide with horns)
  function thistleHead(c, s, mood, part, eyes, o) {
    const P = PAL(), ink = P.ink, lw = Math.max(1, s * 0.035);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // satchel strap over the horns (behind the head)
    if (o.satchel !== false) {
      c.beginPath(); c.moveTo(s * 0.36, s * 0.24); c.quadraticCurveTo(s * 0.34, -s * 0.2, s * 0.5, -s * 0.46); c.quadraticCurveTo(s * 0.66, -s * 0.2, s * 0.6, s * 0.24);
      c.strokeStyle = ink; c.lineWidth = s * 0.075; c.stroke(); c.strokeStyle = P.red; c.lineWidth = s * 0.045; c.stroke();
    }
    // horns
    for (const k of [-1, 1]) {
      c.beginPath(); c.moveTo(k * s * 0.2, -s * 0.26); c.bezierCurveTo(k * s * 0.4, -s * 0.36, k * s * 0.58, -s * 0.36, k * s * 0.66, -s * 0.6);
      c.bezierCurveTo(k * s * 0.56, -s * 0.44, k * s * 0.42, -s * 0.44, k * s * 0.24, -s * 0.36); c.closePath();
      c.fillStyle = COAT.horn; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.moveTo(k * s * 0.3, -s * 0.38); c.quadraticCurveTo(k * s * 0.46, -s * 0.4, k * s * 0.56, -s * 0.5); c.strokeStyle = COAT.hornLo; c.lineWidth = lw * 0.9; c.stroke();
    }
    if (o.satchel !== false) { c.save(); c.translate(s * 0.5, -s * 0.43); c.rotate(0.9); rr(c, -s * 0.05, -s * 0.035, s * 0.1, s * 0.07, s * 0.02); c.fillStyle = P.red; c.fill(); c.lineWidth = lw * 0.8; c.strokeStyle = ink; c.stroke(); c.restore(); }
    // ears
    for (const k of [-1, 1]) {
      c.save(); c.translate(k * s * 0.38, -s * 0.06); c.rotate(k * 0.5);
      c.beginPath(); c.ellipse(k * s * 0.08, 0, s * 0.14, s * 0.07, 0, 0, TAU); c.fillStyle = P.coat; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.ellipse(k * s * 0.09, 0, s * 0.08, s * 0.035, 0, 0, TAU); c.fillStyle = COAT.ear; c.fill();
      c.restore();
    }
    // woolly head
    scallopEllipse(c, 0, 0, s * 0.37, s * 0.36, 14, 0.09, 0.2);
    const g = c.createRadialGradient(-s * 0.1, -s * 0.15, s * 0.05, 0, 0, s * 0.42); g.addColorStop(0, COAT.hi); g.addColorStop(0.6, P.coat); g.addColorStop(1, COAT.lo);
    c.fillStyle = g; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
    // eyes (under the fringe)
    const ey = -s * 0.04, ex = s * 0.13;
    if (mood === 'cheer') {
      c.strokeStyle = ink; c.lineWidth = lw * 1.3; for (const k of [-1, 1]) { c.beginPath(); c.arc(k * ex, ey + s * 0.02, s * 0.06, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    } else {
      const wide = eyes === 'wide', ery = wide ? s * 0.095 : s * 0.075, erx = wide ? s * 0.08 : s * 0.065;
      for (const k of [-1, 1]) {
        c.beginPath(); c.ellipse(k * ex, ey, erx, ery, 0, 0, TAU); c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = lw * 0.8; c.strokeStyle = ink; c.stroke();
        const pr = wide ? s * 0.032 : s * 0.042, py = ey + (eyes === 'peek' ? s * 0.02 : 0);
        c.beginPath(); c.arc(k * ex + k * s * 0.008, py, pr, 0, TAU); c.fillStyle = ink; c.fill();
        c.beginPath(); c.arc(k * ex - s * 0.012, py - s * 0.016, pr * 0.38, 0, TAU); c.fillStyle = '#FFFFFF'; c.fill();
        if (eyes === 'peek') { c.beginPath(); c.ellipse(k * ex, ey - ery * 0.45, erx * 1.15, ery * 0.65, 0, Math.PI, TAU); c.fillStyle = P.coat; c.fill(); c.lineWidth = lw * 0.8; c.strokeStyle = ink; c.stroke(); }
      }
    }
    // muzzle
    c.beginPath(); c.ellipse(0, s * 0.2, s * 0.25, s * 0.165, 0, 0, TAU); const mg = c.createLinearGradient(0, s * 0.05, 0, s * 0.36); mg.addColorStop(0, '#FFD0C2'); mg.addColorStop(1, COAT.muzzle);
    c.fillStyle = mg; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
    c.fillStyle = ink; for (const k of [-1, 1]) { c.beginPath(); c.ellipse(k * s * 0.085, s * 0.16, s * 0.035, s * 0.025, k * 0.4, 0, TAU); c.fill(); }
    c.strokeStyle = ink; c.lineWidth = lw;
    if (mood === 'panic') { c.beginPath(); c.ellipse(0, s * 0.27, s * 0.06, s * 0.045, 0, 0, TAU); c.fillStyle = ink; c.fill(); }
    else if (mood === 'worried') { c.beginPath(); c.moveTo(-s * 0.07, s * 0.28); c.quadraticCurveTo(-s * 0.035, s * 0.25, 0, s * 0.28); c.quadraticCurveTo(s * 0.035, s * 0.31, s * 0.07, s * 0.28); c.stroke(); }
    else if (mood === 'cheer') { c.beginPath(); c.moveTo(-s * 0.1, s * 0.245); c.quadraticCurveTo(0, s * 0.37, s * 0.1, s * 0.245); c.closePath(); c.fillStyle = ink; c.fill(); c.beginPath(); c.ellipse(0, s * 0.3, s * 0.045, s * 0.025, 0, 0, TAU); c.fillStyle = COAT.nose; c.fill(); }
    else { c.beginPath(); c.arc(0, s * 0.215, s * (mood === 'calm' ? 0.055 : 0.075), Math.PI * 0.2, Math.PI * 0.8); c.stroke(); }
    // fringe: locks hanging over the eyes, parting as the satchel fills
    const p = clamp(part, 0, 1);
    const locks = 9;
    for (let i = 0; i < locks; i++) {
      const t = i / (locks - 1) - 0.5, side = t < 0 ? -1 : 1, near = 1 - Math.abs(t) * 2;
      const ox = t * s * 0.62 + side * p * s * 0.17 * (0.4 + near), oy = -s * 0.34 - p * near * s * 0.06;
      const len = s * (0.3 + near * 0.08) * (1 - p * 0.42 * (0.3 + near));
      const lean = side * p * 0.5 * (0.5 + near) + t * 0.5;
      c.save(); c.translate(ox, oy); c.rotate(lean);
      c.beginPath(); c.moveTo(-s * 0.075, 0); c.quadraticCurveTo(-s * 0.08, len * 0.6, 0, len); c.quadraticCurveTo(s * 0.08, len * 0.6, s * 0.075, 0); c.closePath();
      c.fillStyle = i % 2 ? COAT.fringe : COAT.hi; c.fill(); c.lineWidth = lw * 0.85; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.moveTo(0, len * 0.15); c.quadraticCurveTo(s * 0.02, len * 0.5, 0, len * 0.82); c.strokeStyle = COAT.fringeLo; c.lineWidth = lw * 0.6; c.stroke();
      c.restore();
    }
    // top tuft
    scallopEllipse(c, 0, -s * 0.33, s * 0.26, s * 0.08, 8, 0.25, 0); c.fillStyle = COAT.hi; c.fill(); c.lineWidth = lw * 0.9; c.strokeStyle = ink; c.stroke();
    if (mood === 'panic' || mood === 'worried') {
      c.beginPath(); c.moveTo(s * 0.33, -s * 0.18); c.quadraticCurveTo(s * 0.4, -s * 0.06, s * 0.36, -s * 0.02); c.quadraticCurveTo(s * 0.29, -s * 0.04, s * 0.33, -s * 0.18); c.fillStyle = '#9FE8FF'; c.fill(); c.lineWidth = lw * 0.7; c.strokeStyle = ink; c.stroke();
    }
    // satchel hanging from the strap
    if (o.satchel !== false) {
      c.save(); c.translate(s * 0.47, s * 0.32); c.rotate(-0.12);
      const bw = s * 0.34, bh = s * 0.26;
      c.fillStyle = P.paper; c.save(); c.rotate(0.25); rr(c, -bw * 0.32, -bh * 0.78, bw * 0.5, bh * 0.5, s * 0.02); c.fill(); c.lineWidth = lw * 0.7; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.arc(-bw * 0.07, -bh * 0.55, s * 0.035, 0, TAU); c.fillStyle = P.red; c.fill(); c.restore();
      rr(c, -bw / 2, -bh / 2, bw, bh, s * 0.05); c.fillStyle = P.red; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.moveTo(-bw / 2, -bh / 2 + s * 0.02); c.lineTo(bw / 2, -bh / 2 + s * 0.02); c.lineTo(bw / 2, bh * 0.05); c.quadraticCurveTo(0, bh * 0.3, -bw / 2, bh * 0.05); c.closePath();
      c.fillStyle = '#C20A25'; c.fill(); c.stroke();
      rr(c, -s * 0.04, bh * 0.02, s * 0.08, s * 0.075, s * 0.015); c.fillStyle = P.gold; c.fill(); c.lineWidth = lw * 0.7; c.stroke();
      c.restore();
    }
  }
  // mood: 'happy'|'calm'|'worried'|'panic'|'cheer'; o: {headOnly, part 0..1, eyes 'hidden'|'peek'|'wide', walk 0..1, satchel}
  function drawThistle(c, cx, cy, size, mood, o) {
    o = o || {}; mood = mood || 'happy';
    const P = PAL(), ink = P.ink;
    let part = o.part, eyes = o.eyes;
    if (part === undefined) part = mood === 'cheer' ? 1 : mood === 'panic' ? 1 : mood === 'worried' ? 0.6 : 0;
    if (!eyes) eyes = mood === 'panic' ? 'wide' : mood === 'worried' ? 'peek' : 'peek';
    c.save(); c.translate(cx, cy);
    if (o.rotate) c.rotate(o.rotate);
    if (o.headOnly) { thistleHead(c, size, mood, part, eyes, o); c.restore(); return; }
    // full body, facing right; size = full height
    const s = size, lw = Math.max(1, s * 0.022), wk = o.walk || 0;
    // tail
    c.beginPath(); c.moveTo(-s * 0.44, -s * 0.02); c.quadraticCurveTo(-s * 0.6, s * 0.02 + Math.sin(wk * TAU) * s * 0.03, -s * 0.58, s * 0.2);
    c.strokeStyle = ink; c.lineWidth = s * 0.045; c.stroke(); c.strokeStyle = P.coat; c.lineWidth = s * 0.025; c.stroke();
    scallopEllipse(c, -s * 0.58, s * 0.24, s * 0.05, s * 0.07, 6, 0.3, 0); c.fillStyle = COAT.fringe; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
    // legs (two pairs, stepping)
    const legs = [[-s * 0.3, 0], [-s * 0.14, 0.5], [s * 0.12, 0.25], [s * 0.27, 0.75]];
    for (let i = 0; i < 4; i++) {
      const [lx, ph] = legs[i], sw = Math.sin((wk + ph) * TAU) * s * 0.035, back = i % 2 === 0;
      c.save(); c.translate(lx + sw, s * 0.2);
      rr(c, -s * 0.055, 0, s * 0.11, s * 0.22, s * 0.04); c.fillStyle = back ? COAT.lo : P.coat; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
      rr(c, -s * 0.06, s * 0.17, s * 0.12, s * 0.07, s * 0.025); c.fillStyle = ink; c.fill();
      c.restore();
    }
    // body
    scallopEllipse(c, -s * 0.08, s * 0.06, s * 0.4, s * 0.24, 18, 0.08, 0.1);
    const g = c.createRadialGradient(-s * 0.15, -s * 0.06, s * 0.05, -s * 0.08, s * 0.06, s * 0.45); g.addColorStop(0, COAT.hi); g.addColorStop(0.6, P.coat); g.addColorStop(1, COAT.lo);
    c.fillStyle = g; c.fill(); c.lineWidth = lw; c.strokeStyle = ink; c.stroke();
    c.strokeStyle = COAT.lo; c.lineWidth = lw * 0.9;
    for (let i = 0; i < 5; i++) { const xx = -s * 0.34 + i * s * 0.13; c.beginPath(); c.arc(xx, s * 0.05 + (i % 2) * s * 0.06, s * 0.05, Math.PI * 0.1, Math.PI * 0.9); c.stroke(); }
    // head (front-facing, at the front of the body)
    c.save(); c.translate(s * 0.3, -s * 0.12 + Math.sin(wk * TAU * 2) * s * 0.01); c.rotate(0.04);
    thistleHead(c, s * 0.62, mood, part, eyes, o);
    c.restore();
    c.restore();
  }

  // ================================================================ the island of Little Skerry (design box 400 x 300)
  const ISL = { w: 400, h: 300, horizon: 108 };
  const PLACE_POS = [
    { x: 188, y: 180, w: 86, label: 'Post office' },   // post office
    { x: 270, y: 174, w: 60, label: 'Bakery' },        // bakery
    { x: 352, y: 106, w: 36, label: 'Lighthouse' },    // lighthouse (base on the cliff)
    { x: 82, y: 152, w: 72, label: 'Croft' },          // croft
    { x: 336, y: 238, w: 80, label: 'Harbour' }        // harbour
  ];
  const FOCUS_PT = [[188, 108], [270, 118], [352, 8], [82, 96], [350, 206]];
  function placeName(i) { try { const p = SS.meta && SS.meta.PLACES && SS.meta.PLACES[i]; if (p && p.name) return p.name; } catch (e) { /* default */ } return PLACE_POS[i] ? PLACE_POS[i].label : ''; }
  function islandShape(c) {
    const pts = [[22, 226], [30, 196], [48, 160], [76, 132], [112, 124], [150, 140], [196, 144], [248, 140], [300, 136], [322, 116], [340, 100], [374, 100], [388, 132], [384, 192], [366, 220], [322, 228], [262, 232], [190, 234], [118, 232], [60, 232]];
    c.beginPath(); const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const n = pts.length; const s0 = m(pts[n - 1], pts[0]); c.moveTo(s0[0], s0[1]);
    for (let i = 0; i < n; i++) { const p = pts[i], q = m(p, pts[(i + 1) % n]); c.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
    c.closePath();
  }
  function house(c, x, y, w, h, wall, roofCol, roofH, o) {
    const P = PAL(), ink = P.ink; o = o || {};
    c.lineJoin = 'round';
    c.fillStyle = wall; c.fillRect(x, y - h, w, h); c.lineWidth = 1.3; c.strokeStyle = ink; c.strokeRect(x, y - h, w, h);
    if (roofCol) {
      c.beginPath(); c.moveTo(x - 4, y - h); c.lineTo(x + w * 0.5, y - h - roofH); c.lineTo(x + w + 4, y - h); c.closePath(); c.fillStyle = roofCol; c.fill(); c.stroke();
    }
  }
  function win(c, x, y, w, h, lit, shut) {
    const P = PAL();
    c.fillStyle = lit ? P.goldHi : shut ? '#7E93C8' : '#3D7FD6'; c.fillRect(x, y, w, h); c.lineWidth = 1; c.strokeStyle = P.ink; c.strokeRect(x, y, w, h);
    if (shut) { c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2, y + h); for (let k = 1; k < 4; k++) { c.moveTo(x, y + h * k / 4); c.lineTo(x + w, y + h * k / 4); } c.strokeStyle = rgba(P.ink, 0.6); c.stroke(); }
    else { c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2, y + h); c.moveTo(x, y + h / 2); c.lineTo(x + w, y + h / 2); c.strokeStyle = P.ink; c.lineWidth = 0.8; c.stroke(); if (!lit) { c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(x + 1, y + 1, w * 0.3, h * 0.3); } }
  }
  function flower(c, x, y, r, col) { const P = PAL(); c.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; c.beginPath(); c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, TAU); c.fill(); } c.fillStyle = P.goldHi; c.beginPath(); c.arc(x, y, r * 0.6, 0, TAU); c.fill(); }
  function drawPlaceStatic(c, i, step) {
    const P = PAL(), ink = P.ink, q = PLACE_POS[i];
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    if (i === 0) {          // post office: sign, postbox, lamp
      const x = q.x - q.w / 2, y = q.y, w = q.w, h = 40;
      house(c, x, y, w, h, '#FFFAF0', null, 0);
      c.beginPath(); c.moveTo(x - 5, y - h); c.lineTo(x + 10, y - h - 22); c.lineTo(x + w - 10, y - h - 22); c.lineTo(x + w + 5, y - h); c.closePath(); c.fillStyle = '#2B58C9'; c.fill(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke();
      c.strokeStyle = rgba('#FFFFFF', 0.35); c.lineWidth = 0.8; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(x - 5 + k * 3.6, y - h - k * 5.5); c.lineTo(x + w + 5 - k * 3.6, y - h - k * 5.5); c.stroke(); }
      c.fillStyle = '#FFFAF0'; c.fillRect(x + w - 20, y - h - 32, 9, 14); c.strokeStyle = ink; c.lineWidth = 1.2; c.strokeRect(x + w - 20, y - h - 32, 9, 14);
      // door
      rr(c, x + w / 2 - 8, y - 22, 16, 22, 7); c.fillStyle = P.red; c.fill(); c.lineWidth = 1.2; c.stroke(); c.fillStyle = P.gold; c.beginPath(); c.arc(x + w / 2 + 4, y - 10, 1.4, 0, TAU); c.fill();
      win(c, x + 7, y - 30, 16, 14, step >= 3, false); win(c, x + w - 23, y - 30, 16, 14, step >= 3, false);
      // sign board
      const sx = x + 10, sy = y - h - 1, sw = w - 20, sh = 11;
      rr(c, sx, sy, sw, sh, 2); c.fillStyle = step >= 1 ? P.ink : '#9DAACB'; c.fill(); c.lineWidth = 1.1; c.strokeStyle = step >= 1 ? P.gold : ink; c.stroke();
      c.save(); if (step < 1) { c.translate(sx + sw / 2, sy + sh / 2); c.rotate(0.06); c.translate(-(sx + sw / 2), -(sy + sh / 2)); }
      c.fillStyle = step >= 1 ? P.goldHi : '#6B7BA6'; c.font = font('700', 8); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(step >= 1 ? 'POST OFFICE' : 'P_ST OF_ICE', sx + sw / 2, sy + sh / 2 + 0.5, sw - 4); c.restore();
      // postbox (pillar box) right of the door
      if (step >= 2) {
        const bx = x + w + 6, by = y;
        rr(c, bx, by - 22, 11, 22, 5); c.fillStyle = P.red; c.fill(); c.lineWidth = 1.2; c.strokeStyle = ink; c.stroke();
        c.fillStyle = ink; c.fillRect(bx + 2.5, by - 15, 6, 1.6); c.fillStyle = P.gold; c.fillRect(bx, by - 18.5, 11, 1.4); c.fillRect(bx - 1, by - 2.5, 13, 2.5);
      } else { c.fillStyle = '#8CA0CF'; c.fillRect(x + w + 8, y - 4, 7, 4); c.strokeStyle = ink; c.lineWidth = 1; c.strokeRect(x + w + 8, y - 4, 7, 4); }
      // lamp post left
      const lx = x - 10; c.strokeStyle = ink; c.lineWidth = 2; c.beginPath(); c.moveTo(lx, y); c.lineTo(lx, y - 30); c.stroke();
      rr(c, lx - 4, y - 38, 8, 9, 2); c.fillStyle = step >= 3 ? P.goldHi : '#AFC0E6'; c.fill(); c.lineWidth = 1.1; c.stroke();
    } else if (i === 1) {   // bakery: ovens (smoke), window boxes, bread on the sill
      const x = q.x - q.w / 2, y = q.y, w = q.w, h = 34;
      c.fillStyle = '#FF5FA8'; c.fillRect(x + w - 16, y - h - 28, 9, 18); c.lineWidth = 1.2; c.strokeStyle = ink; c.strokeRect(x + w - 16, y - h - 28, 9, 18);
      house(c, x, y, w, h, '#FFD6E8', '#E8102E', 20);
      c.save(); c.beginPath(); c.moveTo(x - 4, y - h); c.lineTo(x + w * 0.5, y - h - 20); c.lineTo(x + w + 4, y - h); c.closePath(); c.clip();
      c.strokeStyle = rgba('#FFFFFF', 0.4); c.lineWidth = 0.9; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(x - 4, y - h - k * 5); c.lineTo(x + w + 4, y - h - k * 5); c.stroke(); } c.restore();
      // striped awning
      const ax = x + 2, ay = y - 24, aw = w - 4;
      for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#FFFFFF' : P.pink; c.beginPath(); c.moveTo(ax + k * aw / 6, ay); c.lineTo(ax + (k + 1) * aw / 6, ay); c.lineTo(ax + (k + 1) * aw / 6, ay + 6); c.arc(ax + (k + 0.5) * aw / 6, ay + 6, aw / 12, 0, Math.PI); c.closePath(); c.fill(); }
      c.strokeStyle = ink; c.lineWidth = 1; c.strokeRect(ax, ay, aw, 6);
      win(c, x + 6, y - 16, 18, 12, step >= 1, step < 1);
      rr(c, x + w - 20, y - 17, 13, 17, 5); c.fillStyle = P.seaDeep; c.fill(); c.lineWidth = 1.1; c.strokeStyle = ink; c.stroke();
      if (step >= 2) { c.fillStyle = '#19A85C'; c.fillRect(x + 4, y - 5, 22, 4); c.strokeStyle = ink; c.lineWidth = 0.9; c.strokeRect(x + 4, y - 5, 22, 4); for (let k = 0; k < 4; k++) flower(c, x + 7 + k * 5.4, y - 7, 1.6, [P.red, P.goldHi, P.pink, '#FFFFFF'][k]); }
      if (step >= 3) { for (let k = 0; k < 3; k++) { c.beginPath(); c.ellipse(x + 10 + k * 6, y - 17.5, 3.2, 2.2, 0, 0, TAU); c.fillStyle = '#FFB51F'; c.fill(); c.lineWidth = 0.8; c.strokeStyle = ink; c.stroke(); c.strokeStyle = '#FFE58A'; c.beginPath(); c.moveTo(x + 8.5 + k * 6, y - 18.5); c.lineTo(x + 11.5 + k * 6, y - 18.5); c.stroke(); } }
    } else if (i === 2) {   // lighthouse: door, stripes, light
      const x = q.x, y = q.y, bw = 30, tw = 20, h = 72;
      c.beginPath(); c.moveTo(x - bw / 2, y); c.lineTo(x - tw / 2, y - h); c.lineTo(x + tw / 2, y - h); c.lineTo(x + bw / 2, y); c.closePath();
      c.fillStyle = '#FFFFFF'; c.fill();
      c.save(); c.clip();
      if (step >= 2) { c.fillStyle = P.red; for (let k = 0; k < 3; k++) c.fillRect(x - 20, y - h + 10 + k * 22, 40, 10); }
      else { c.fillStyle = '#C3CDE8'; c.beginPath(); c.ellipse(x - 5, y - 46, 5, 8, 0.3, 0, TAU); c.fill(); c.beginPath(); c.ellipse(x + 6, y - 22, 4, 6, -0.2, 0, TAU); c.fill(); }
      const sg = c.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0); sg.addColorStop(0, 'rgba(255,255,255,0.35)'); sg.addColorStop(0.6, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(11,29,77,0.18)'); c.fillStyle = sg; c.fillRect(x - 20, y - h, 40, h);
      c.restore();
      c.beginPath(); c.moveTo(x - bw / 2, y); c.lineTo(x - tw / 2, y - h); c.lineTo(x + tw / 2, y - h); c.lineTo(x + bw / 2, y); c.closePath(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke();
      // gallery + lantern
      c.fillStyle = P.ink; c.fillRect(x - tw / 2 - 4, y - h - 3, tw + 8, 4);
      c.fillStyle = step >= 3 ? P.goldHi : '#9FC4F0'; c.fillRect(x - 7, y - h - 15, 14, 12); c.strokeStyle = ink; c.lineWidth = 1.2; c.strokeRect(x - 7, y - h - 15, 14, 12);
      c.beginPath(); c.moveTo(x - 7, y - h - 12); c.lineTo(x + 7, y - h - 12); c.moveTo(x, y - h - 15); c.lineTo(x, y - h - 3); c.stroke();
      c.beginPath(); c.moveTo(x - 9, y - h - 15); c.lineTo(x, y - h - 24); c.lineTo(x + 9, y - h - 15); c.closePath(); c.fillStyle = P.red; c.fill(); c.stroke();
      c.fillStyle = P.gold; c.beginPath(); c.arc(x, y - h - 25, 1.6, 0, TAU); c.fill();
      // door
      if (step >= 1) { rr(c, x - 5, y - 14, 10, 14, 4.5); c.fillStyle = P.seaDeep; c.fill(); c.lineWidth = 1.1; c.strokeStyle = ink; c.stroke(); c.fillStyle = P.gold; c.beginPath(); c.arc(x + 2.5, y - 7, 1, 0, TAU); c.fill(); }
      else { rr(c, x - 5, y - 14, 10, 14, 4.5); c.fillStyle = P.ink; c.fill(); c.save(); c.translate(x + 4, y - 6); c.rotate(0.5); c.fillStyle = '#8CA0CF'; c.fillRect(-1.5, -9, 4, 12); c.strokeStyle = ink; c.lineWidth = 0.8; c.strokeRect(-1.5, -9, 4, 12); c.restore(); }
      win(c, x - 3, y - 50, 6, 7, step >= 3, false);
    } else if (i === 3) {   // croft: thatch, garden, washing
      const x = q.x - q.w / 2, y = q.y, w = q.w, h = 24;
      c.fillStyle = '#FFFFFF'; c.fillRect(x + w - 14, y - h - 22, 8, 16); c.lineWidth = 1.2; c.strokeStyle = ink; c.strokeRect(x + w - 14, y - h - 22, 8, 16);
      house(c, x, y, w, h, '#FFFFFF', null, 0);
      const rx0 = x - 5, rx1 = x + w + 5, ry = y - h, rt = y - h - 20;
      if (step >= 1) {
        c.beginPath(); c.moveTo(rx0, ry + 2); c.quadraticCurveTo(rx0 + 4, rt + 2, x + 14, rt); c.lineTo(x + w - 14, rt); c.quadraticCurveTo(rx1 - 4, rt + 2, rx1, ry + 2); c.closePath();
        const tg = c.createLinearGradient(0, rt, 0, ry); tg.addColorStop(0, '#FFE066'); tg.addColorStop(1, '#FFB81F'); c.fillStyle = tg; c.fill(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke();
        c.save(); c.clip(); c.strokeStyle = 'rgba(232,116,0,0.55)'; c.lineWidth = 0.8; for (let k = 0; k < 22; k++) { const xx = rx0 + k * (rx1 - rx0) / 21; c.beginPath(); c.moveTo(xx, rt); c.lineTo(xx + 2, ry + 2); c.stroke(); } c.restore();
      } else {
        c.strokeStyle = ink; c.lineWidth = 1.3; c.beginPath(); c.moveTo(rx0, ry); c.lineTo(x + 14, rt); c.lineTo(x + w - 14, rt); c.lineTo(rx1, ry); c.stroke();
        c.lineWidth = 1; c.strokeStyle = rgba(ink, 0.8); for (let k = 0; k < 7; k++) { const xx = x + 4 + k * (w - 8) / 6; c.beginPath(); c.moveTo(xx, ry); c.lineTo(xx + (xx < x + w / 2 ? 4 : -4), rt + 2); c.stroke(); }
      }
      rr(c, x + w / 2 - 6, y - 15, 12, 15, 5); c.fillStyle = P.berry; c.fill(); c.lineWidth = 1.1; c.strokeStyle = ink; c.stroke();
      win(c, x + 8, y - 16, 12, 10, false, false); win(c, x + w - 20, y - 16, 12, 10, false, false);
      if (step >= 2) { const cols = [P.berry, P.pink, P.goldHi, '#FFFFFF', P.red]; for (let k = 0; k < 11; k++) flower(c, x - 6 + k * 8.2, y + 3 + (k % 2) * 2, 1.7, cols[k % 5]); }
    } else if (i === 4) {   // harbour: stone pier (boat, bunting, ferry are animated)
      c.beginPath(); c.moveTo(296, 228); c.lineTo(396, 252); c.lineTo(396, 262); c.lineTo(292, 236); c.closePath();
      c.fillStyle = '#B9C8EE'; c.fill(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke();
      c.beginPath(); c.moveTo(292, 236); c.lineTo(396, 262); c.lineTo(396, 270); c.lineTo(292, 242); c.closePath(); c.fillStyle = '#7F94D4'; c.fill(); c.stroke();
      c.strokeStyle = rgba(ink, 0.35); c.lineWidth = 0.8; for (let k = 1; k < 9; k++) { const xx = 292 + k * 12; c.beginPath(); c.moveTo(xx + 4, 229 + k * 2.9); c.lineTo(xx, 237 + k * 2.9); c.stroke(); }
      for (let k = 0; k < 4; k++) { const px = 306 + k * 26, py = 231 + k * 6.3; c.fillStyle = P.ink; c.fillRect(px, py - 6, 2.4, 7); }
      if (step < 1) {   // the boat beached on its side on the sand
        c.save(); c.translate(258, 236); c.rotate(-0.45); c.beginPath(); c.moveTo(-14, -4); c.lineTo(14, -4); c.quadraticCurveTo(12, 6, 0, 7); c.quadraticCurveTo(-12, 6, -14, -4); c.closePath();
        c.fillStyle = '#E9EEF9'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = ink; c.stroke(); c.fillStyle = '#9DAACB'; c.fillRect(-13, -4, 26, 2.5); c.restore();
      }
    }
    c.restore();
  }
  function drawIslandStatic(c, places) {
    const P = PAL(), ink = P.ink;
    // distant isles
    c.fillStyle = '#5CC8F0'; c.beginPath(); c.moveTo(-20, ISL.horizon); c.quadraticCurveTo(20, ISL.horizon - 16, 60, ISL.horizon - 6); c.quadraticCurveTo(90, ISL.horizon - 12, 120, ISL.horizon); c.fill();
    c.beginPath(); c.moveTo(250, ISL.horizon); c.quadraticCurveTo(275, ISL.horizon - 10, 300, ISL.horizon - 4); c.lineTo(310, ISL.horizon); c.fill();
    // sand rim and rocks
    c.save(); c.translate(0, 5); islandShape(c); c.fillStyle = '#FFE69A'; c.fill(); c.lineWidth = 1.4; c.strokeStyle = ink; c.stroke(); c.restore();
    c.beginPath(); c.moveTo(330, 104); c.lineTo(378, 102); c.lineTo(392, 140); c.lineTo(386, 196); c.lineTo(366, 216); c.lineTo(352, 150); c.closePath();
    c.fillStyle = '#6E86D6'; c.fill(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke();
    c.fillStyle = '#93A8EA'; c.beginPath(); c.moveTo(352, 108); c.lineTo(376, 106); c.lineTo(384, 140); c.lineTo(362, 150); c.closePath(); c.fill();
    // grass
    islandShape(c);
    const gg = c.createLinearGradient(0, 100, 0, 236); gg.addColorStop(0, '#3BE08A'); gg.addColorStop(0.6, '#1CC46C'); gg.addColorStop(1, '#0FA85A');
    c.fillStyle = gg; c.fill(); c.lineWidth = 1.5; c.strokeStyle = ink; c.stroke();
    c.save(); islandShape(c); c.clip();
    c.fillStyle = 'rgba(255,255,255,0.18)'; for (const [hx, hy, hr] of [[100, 140, 40], [220, 150, 50], [320, 132, 30]]) { c.beginPath(); c.ellipse(hx, hy, hr, hr * 0.3, 0, 0, TAU); c.fill(); }
    c.strokeStyle = '#0E9F55'; c.lineWidth = 1; const R = rng(9); for (let k = 0; k < 60; k++) { const gx = 30 + R() * 340, gy = 140 + R() * 90; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx - 1.5, gy - 3); c.moveTo(gx, gy); c.lineTo(gx + 1.5, gy - 3.4); c.stroke(); }
    // paths
    c.strokeStyle = '#FFF1C4'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(110, 232); c.quadraticCurveTo(150, 205, 188, 182); c.moveTo(188, 182); c.quadraticCurveTo(230, 182, 270, 176); c.moveTo(150, 205); c.quadraticCurveTo(110, 180, 82, 156); c.moveTo(270, 178); c.quadraticCurveTo(300, 200, 310, 228); c.stroke();
    c.strokeStyle = rgba(ink, 0.18); c.lineWidth = 0.8; c.stroke();
    c.restore();
    // causeway out to the bottom-left, wet cobbles
    c.save();
    c.beginPath(); c.moveTo(92, 230); c.lineTo(128, 232); c.lineTo(46, 312); c.lineTo(-10, 312); c.closePath();
    c.fillStyle = '#CFD9F5'; c.fill(); c.lineWidth = 1.3; c.strokeStyle = ink; c.stroke(); c.clip();
    c.fillStyle = '#A7B8EA'; const R2 = rng(4); for (let k = 0; k < 46; k++) { const t = R2(), u = R2(); const ax = lerp(92, -10, t), bx = lerp(128, 46, t), yy = lerp(230, 312, t); c.beginPath(); c.ellipse(lerp(ax, bx, u), yy, 4.5, 2.4, -0.4, 0, TAU); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,0.45)'; for (let k = 0; k < 10; k++) { const t = k / 10; c.beginPath(); c.ellipse(lerp(105, 15, t), lerp(236, 306, t), 8, 1.4, -0.75, 0, TAU); c.fill(); }
    c.restore();
    // places (back to front)
    for (const i of [2, 3, 0, 1, 4]) drawPlaceStatic(c, i, clamp(places[i] | 0, 0, 3));
  }
  function drawSun(c, x, y, r, T) {
    const P = PAL();
    c.save(); c.translate(x, y); c.rotate(T * 0.05);
    c.fillStyle = P.gold; c.strokeStyle = '#FFAE00'; c.lineWidth = 0.8; for (let k = 0; k < 12; k++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(r * 1.1, -r * 0.18); c.lineTo(r * 1.75, 0); c.lineTo(r * 1.1, r * 0.18); c.closePath(); c.fill(); c.stroke(); }
    c.restore();
    c.beginPath(); c.arc(x, y, r, 0, TAU); const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r); g.addColorStop(0, '#FFF6B0'); g.addColorStop(1, P.gold); c.fillStyle = g; c.fill();
    c.lineWidth = 1.3; c.strokeStyle = '#FFAE00'; c.stroke();
  }
  function cloud(c, x, y, s) {
    const P = PAL();
    c.beginPath(); c.arc(x, y, s * 0.5, Math.PI * 0.5, Math.PI * 1.5); c.arc(x + s * 0.55, y - s * 0.35, s * 0.55, Math.PI, Math.PI * 1.85); c.arc(x + s * 1.2, y - s * 0.1, s * 0.45, Math.PI * 1.25, Math.PI * 0.5); c.closePath();
    c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = rgba(P.ink, 0.25); c.stroke();
    c.fillStyle = 'rgba(46,196,255,0.18)'; c.fillRect(x - s * 0.5, y + s * 0.1, s * 2.2, s * 0.4);
  }
  function gull(c, x, y, s, flap) {
    c.save(); c.strokeStyle = PAL().ink; c.lineWidth = Math.max(1, s * 0.14); c.lineCap = 'round';
    const f = Math.sin(flap) * s * 0.35;
    c.beginPath(); c.moveTo(x - s, y - f); c.quadraticCurveTo(x - s * 0.45, y - s * 0.5 - f * 0.5, x, y); c.quadraticCurveTo(x + s * 0.45, y - s * 0.5 - f * 0.5, x + s, y - f); c.stroke();
    c.restore();
  }
  function drawIslandAnim(c, places, T, opts) {
    const P = PAL(), ink = P.ink, still = opts && opts.still, st = i => clamp(places[i] | 0, 0, 3);
    // sea sparkle lines
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.2; c.lineCap = 'round';
    for (let k = 0; k < 14; k++) { const yy = ISL.horizon + 12 + (k * 37) % 190, xx = ((k * 83 + T * (8 + k % 3 * 4)) % 460) - 30, l = 8 + (k % 4) * 5; if (yy > 120 && yy < 240 && xx > 20 && xx < 390) continue; c.globalAlpha = 0.35 + 0.35 * Math.sin(T * 1.6 + k); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + l, yy); c.stroke(); }
    c.restore();
    // shore foam
    c.save(); c.beginPath(); c.rect(-20, 214, 440, 120); c.rect(384, 150, 40, 70); c.clip();
    c.lineWidth = 2.2 + Math.sin(T * 1.8) * 0.8; c.strokeStyle = 'rgba(255,255,255,0.8)'; c.setLineDash([7, 5]); c.lineDashOffset = -T * 6; c.translate(0, 8 + Math.sin(T * 1.8)); islandShape(c); c.stroke(); c.restore();
    // clouds and gulls
    for (let k = 0; k < 3; k++) { const s = 16 + k * 5, xx = ((k * 150 + T * (4 + k * 1.5)) % 520) - 60, yy = 22 + k * 22; cloud(c, xx, yy, s); }
    for (let k = 0; k < 3; k++) { const xx = ((k * 140 + T * (14 + k * 3)) % 480) - 40, yy = 52 + k * 16 + Math.sin(T * 0.8 + k) * 6; gull(c, xx, yy, 5 + k, T * 7 + k * 2); }
    // chimney smoke (bakery when the ovens are lit; croft once thatched)
    const smoke = (sx, sy, k0) => { for (let k = 0; k < 4; k++) { const t = ((T * 0.35 + k * 0.25 + k0) % 1); c.beginPath(); c.arc(sx + Math.sin(t * 5 + k) * 3 + t * 10, sy - t * 30, 2.5 + t * 5, 0, TAU); c.fillStyle = rgba('#FFFFFF', 0.85 * (1 - t)); c.fill(); } };
    if (st(1) >= 1) smoke(PLACE_POS[1].x + PLACE_POS[1].w / 2 - 11.5, PLACE_POS[1].y - 34 - 30, 0);
    if (st(3) >= 1) smoke(PLACE_POS[3].x + PLACE_POS[3].w / 2 - 10, PLACE_POS[3].y - 24 - 24, 0.5);
    // post office lamp glow
    if (st(0) >= 3) { const lx = PLACE_POS[0].x - PLACE_POS[0].w / 2 - 10; c.beginPath(); c.arc(lx, PLACE_POS[0].y - 33, 9 + Math.sin(T * 3) * 0.8, 0, TAU); c.fillStyle = rgba(P.goldHi, 0.35); c.fill(); }
    // lighthouse beam
    if (st(2) >= 3) {
      const lx = PLACE_POS[2].x, ly = PLACE_POS[2].y - 72 - 9, a = still ? 2.6 : T * 1.4;
      c.save(); c.translate(lx, ly); c.scale(Math.cos(a), 1); const g = c.createLinearGradient(0, 0, 140, 0); g.addColorStop(0, 'rgba(255,240,150,0.85)'); g.addColorStop(1, 'rgba(255,240,150,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, -3); c.lineTo(140, -16); c.lineTo(140, 16); c.lineTo(0, 3); c.closePath(); c.fill(); c.restore();
      c.beginPath(); c.arc(lx, ly, 8, 0, TAU); c.fillStyle = rgba(P.goldHi, 0.5); c.fill();
    }
    // washing line
    if (st(3) >= 3) {
      const x0 = PLACE_POS[3].x - 52, y0 = PLACE_POS[3].y - 22; c.strokeStyle = ink; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x0, y0 + 22); c.lineTo(x0, y0); c.moveTo(x0 + 26, y0 + 22); c.lineTo(x0 + 26, y0); c.stroke();
      c.lineWidth = 0.8; c.beginPath(); c.moveTo(x0, y0 + 1); c.quadraticCurveTo(x0 + 13, y0 + 4, x0 + 26, y0 + 1); c.stroke();
      const cols = [P.red, P.sea, P.goldHi, P.pink]; for (let k = 0; k < 4; k++) { const sw = Math.sin(T * 3 + k) * 1.2; c.fillStyle = cols[k]; c.save(); c.translate(x0 + 2.5 + k * 6, y0 + 2.5); c.transform(1, 0, sw * 0.12, 1, 0, 0); c.fillRect(0, 0, 5, 7); c.strokeStyle = ink; c.lineWidth = 0.6; c.strokeRect(0, 0, 5, 7); c.restore(); }
    }
    // harbour: boat, bunting, ferry
    if (st(4) >= 1) {
      const bob = Math.sin(T * 1.6) * 1.5, bx = 330, by = 262 + bob;
      c.save(); c.translate(bx, by); c.rotate(Math.sin(T * 1.6 + 1) * 0.04);
      c.beginPath(); c.moveTo(-16, -5); c.lineTo(16, -5); c.quadraticCurveTo(14, 6, 0, 7); c.quadraticCurveTo(-14, 6, -16, -5); c.closePath(); c.fillStyle = P.red; c.fill(); c.lineWidth = 1.2; c.strokeStyle = ink; c.stroke();
      c.fillStyle = '#FFFFFF'; c.fillRect(-15, -5, 30, 2.5);
      c.strokeStyle = ink; c.beginPath(); c.moveTo(0, -5); c.lineTo(0, -26); c.stroke();
      c.beginPath(); c.moveTo(1, -24); c.lineTo(13, -8); c.lineTo(1, -8); c.closePath(); c.fillStyle = '#FFFFFF'; c.fill(); c.stroke();
      c.restore();
    }
    if (st(4) >= 2) {
      const cols = [P.red, P.goldHi, P.sea, P.pink, '#FFFFFF'];
      c.strokeStyle = ink; c.lineWidth = 0.7;
      for (let seg = 0; seg < 3; seg++) {
        const ax = 307 + seg * 26, ay = 225 + seg * 6.3, bx = ax + 26, by = ay + 6.3;
        c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 5, bx, by); c.stroke();
        for (let k = 1; k < 5; k++) { const t = k / 5, fx = lerp(ax, bx, t), fy = lerp(ay, by, t) + Math.sin(t * Math.PI) * 4.6, fl = Math.sin(T * 4 + k + seg) * 0.8; c.beginPath(); c.moveTo(fx - 2, fy); c.lineTo(fx + 2, fy); c.lineTo(fx + fl, fy + 4.5); c.closePath(); c.fillStyle = cols[(k + seg) % 5]; c.fill(); c.stroke(); }
      }
    }
    if (st(4) >= 3) {
      const fb = Math.sin(T * 1.2) * 1.2, fx = 376, fy = 286 + fb;
      c.save(); c.translate(fx, fy);
      c.beginPath(); c.moveTo(-30, -6); c.lineTo(28, -6); c.lineTo(22, 6); c.lineTo(-26, 6); c.closePath(); c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = ink; c.stroke();
      c.fillStyle = P.red; c.fillRect(-27, 1.5, 51, 3.5); c.fillStyle = P.ink; c.fillRect(-27, 5, 49, 1);
      rr(c, -18, -15, 30, 9, 2); c.fillStyle = '#FFFFFF'; c.fill(); c.stroke();
      for (let k = 0; k < 4; k++) { c.fillStyle = P.seaDeep; c.fillRect(-15 + k * 7, -13, 4, 4); }
      c.fillStyle = P.red; c.fillRect(-2, -24, 7, 9); c.strokeRect(-2, -24, 7, 9); c.fillStyle = P.ink; c.fillRect(-2, -24, 7, 2.5);
      c.restore();
      c.save(); c.globalAlpha = 0.6; for (let k = 0; k < 3; k++) { const t = ((T * 0.4 + k * 0.33) % 1); c.beginPath(); c.arc(fx + 1.5 - t * 8, fy - 26 - t * 14, 2 + t * 3, 0, TAU); c.fillStyle = rgba('#FFFFFF', 1 - t); c.fill(); } c.restore();
    }
  }

  // ================================================================ postcards
  function skyAndSea(c, x, y, w, h, horizon) {
    const P = PAL();
    const sg = c.createLinearGradient(0, y, 0, horizon); sg.addColorStop(0, '#0FA0F2'); sg.addColorStop(1, '#7FDCFF');
    c.fillStyle = sg; c.fillRect(x, y, w, horizon - y);
    const wg = c.createLinearGradient(0, horizon, 0, y + h); wg.addColorStop(0, P.sea); wg.addColorStop(0.55, '#0090C8'); wg.addColorStop(1, P.seaDeep);
    c.fillStyle = wg; c.fillRect(x, horizon, w, y + h - horizon);
    c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(x, horizon - 0.5, w, 1.2);
  }
  function drawPostcard(c, w, h, info) {
    info = info || {};
    const P = PAL(), place = clamp(info.place | 0, 0, 4), step = clamp(info.step === undefined ? 3 : info.step | 0, 0, 3);
    const places = Array.isArray(info.places) ? info.places.slice() : [step, step, step, step, step];
    places[place] = step;
    const u = Math.min(w, h), b = Math.max(4, u * 0.05);
    c.save();
    rr(c, 0, 0, w, h, u * 0.03); c.fillStyle = P.paper; c.fill(); c.lineWidth = Math.max(1, u * 0.008); c.strokeStyle = rgba(P.ink, 0.5); c.stroke();
    const px = b, py = b, pw = w - 2 * b, ph = h - 2 * b - Math.max(12, u * 0.14);
    c.save(); c.beginPath(); c.rect(px, py, pw, ph); c.clip();
    // crop of the island around the place
    const fp = FOCUS_PT[place], q = PLACE_POS[place];
    const vw = place === 2 ? 150 : place === 4 ? 170 : 160, vh = vw * ph / pw;
    let cx = place === 2 ? q.x - 30 : place === 4 ? q.x - 10 : q.x, cy = place === 2 ? q.y - 20 : place === 4 ? q.y + 10 : q.y - 26;
    cx = clamp(cx, vw / 2, ISL.w - vw / 2 + 20); cy = clamp(cy, vh / 2 - 40, ISL.h - vh / 2 + 30);
    const sc = pw / vw;
    c.translate(px + pw / 2 - cx * sc, py + ph / 2 - cy * sc); c.scale(sc, sc);
    skyAndSea(c, cx - vw, cy - vh, vw * 2, vh * 2, ISL.horizon);
    drawSun(c, cx - vw * 0.36, cy - vh * 0.34, 9, 0);
    drawIslandStatic(c, places); drawIslandAnim(c, places, 2.2, { still: true });
    if (fp) { /* focus point unused on cards */ }
    c.restore();
    c.lineWidth = Math.max(1, u * 0.01); c.strokeStyle = P.ink; c.strokeRect(px, py, pw, ph);
    guilloche(c, px + 3, py + 3, pw - 6, ph - 6, P.goldHi, Math.max(0.5, u * 0.006), Math.max(6, u * 0.05), Math.max(0.5, u * 0.004), 0.8);
    giltCorners(c, px + 3, py + 3, pw - 6, ph - 6, Math.max(4, u * 0.06), P.gold, Math.max(1, u * 0.012));
    // caption ribbon
    const capY = py + ph + (h - b - py - ph) / 2;
    c.fillStyle = P.ink; c.font = font('600', Math.max(9, u * 0.085)); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('Greetings from ' + placeName(place).toLowerCase().replace(/^./, m => m.toUpperCase()), w / 2, capY, w - 2 * b);
    // postmark stamp
    const sw = Math.max(16, u * 0.2), sh = sw * 1.2;
    drawStamp(c, w - b - sw - u * 0.02, b + u * 0.03, sw, sh, { look: { design: place === 2 ? 'lighthouse' : place === 3 ? 'thistle' : 'skerry', base: [P.red, P.pink, P.seaDeep, P.berry, '#00A3C4'][place], accent: P.gold } });
    c.save(); c.strokeStyle = rgba(P.ink, 0.5); c.lineWidth = Math.max(0.8, u * 0.008); c.beginPath(); c.arc(w - b - sw - u * 0.02, b + u * 0.03 + sh * 0.6, sh * 0.42, 0, TAU); c.stroke(); c.restore();
    c.restore();
  }
  function drawIslandPostcard(c, w, h, places) {
    const P = PAL(); places = (places && places.length) ? places : [0, 0, 0, 0, 0];
    const u = Math.min(w, h), b = Math.max(6, u * 0.035);
    c.save();
    c.fillStyle = P.paper; c.fillRect(0, 0, w, h);
    perfPath(c, b * 0.4, b * 0.4, w - b * 0.8, h - b * 0.8, Math.max(2, u * 0.012)); c.fillStyle = P.paper; c.fill(); c.lineWidth = Math.max(1, u * 0.003); c.strokeStyle = rgba(P.ink, 0.4); c.stroke();
    const titleH = Math.max(20, h * 0.13), px = b * 1.6, py = b * 1.6 + titleH, pw = w - 3.2 * b, ph = h - py - b * 1.6 - Math.max(14, h * 0.06);
    c.fillStyle = P.ink; c.font = font('700', Math.max(14, titleH * 0.5)); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('Greetings from Little Skerry', w / 2, b * 1.6 + titleH * 0.48, w - 4 * b);
    c.save(); c.beginPath(); c.rect(px, py, pw, ph); c.clip();
    const sc = Math.max(pw / ISL.w, ph / 290); const ox = px + pw / 2 - ISL.w / 2 * sc, oy = py + ph - 298 * sc;
    c.translate(ox, oy); c.scale(sc, sc);
    skyAndSea(c, -200, -200, ISL.w + 400, ISL.h + 400, ISL.horizon);
    drawSun(c, 48, 36, 14, 0);
    drawIslandStatic(c, places); drawIslandAnim(c, places, 3.1, { still: true });
    drawThistle(c, 60, 262, 44, 'cheer', { walk: 0.2 });
    c.restore();
    c.lineWidth = Math.max(1.5, u * 0.006); c.strokeStyle = P.ink; c.strokeRect(px, py, pw, ph);
    guilloche(c, px + 4, py + 4, pw - 8, ph - 8, P.goldHi, Math.max(0.8, u * 0.004), Math.max(8, u * 0.03), Math.max(0.6, u * 0.003), 0.9);
    giltCorners(c, px + 4, py + 4, pw - 8, ph - 8, Math.max(6, u * 0.04), P.gold, Math.max(1.4, u * 0.006));
    const done = places.reduce((a, v) => a + clamp(v | 0, 0, 3), 0);
    c.fillStyle = P.seaDeep; c.font = font('600', Math.max(11, h * 0.035)); c.textBaseline = 'middle';
    c.fillText((SS.TITLE ? SS.TITLE + '  \u00B7  ' : '') + done + ' of 15 deliveries made', w / 2, py + ph + (h - py - ph - b * 0.6) / 2, w - 4 * b);
    const sw = Math.max(26, u * 0.13);
    drawStamp(c, w - b * 1.6 - sw, b * 1.2, sw, sw * 1.2, { look: { design: 'thistle', base: P.red, accent: P.gold } });
    c.restore();
  }

  // ================================================================ scene state
  let canvas = null, ctx = null, W = 360, H = 640, DPR = 1, started = false;
  const insets = { top: 0, bottom: 0 };
  let scene = 'none', reduced = false, dirty = true, bgDirty = true, spritesDirty = true, layoutDirty = true;
  let st = null;                // displayed rules state
  let L = null;                 // level layout
  let SPR = null;               // sprites
  let bg = null;                // static background (scene + table)
  let gauge = null;             // {count, cap}
  let tide = null, tideAmt = 0, tideFail = false;
  let hand = null, handT0 = 0;
  let island = { places: [0, 0, 0, 0, 0], focus: 0 };
  let islandBg = null, islandOld = null, islandFadeT0 = -1;
  let tapFn = null, frameErr = 0, lastDraw = -1e9;
  let animEnd = 0, pendingResolve = [], timeline = [];
  let winT0 = -1, winPending = false, winResolve = null;
  let failT0 = -1, failKind = null;
  let delivT0 = -1, delivPlace = 0;
  let dealT0 = -1;
  const stats = { frames: 0, drawn: 0, ms: 0, worst: 0, last: 0 };
  const D = {};                 // per letter display: {x,y,w,h, fx,fy,fw,fh, t0,dur,arc, flip0, wig0, vis}
  let vsat = null;              // virtual satchel order during a bundle
  let bundleFx = null;          // {ids, seal, t0, tPress, tFly, tEnd}
  let cutFx = {};               // id -> t when the twine snaps (twine drawn until then)
  let rackFlash = {};           // seal -> t
  let stackCount = {}, warm = false;
  const PT = []; for (let i = 0; i < 260; i++) PT.push({ on: false });

  function dur(k) {
    const R = { fly: 0.22, slide: 0.16, tie: 0.16, press: 0.14, rack: 0.32, flip: 0.3, back: 0.34, deal: 0.55 };
    return reduced ? R[k] * 0.35 : R[k];
  }

  // ================================================================ sprites
  function mk(w, h) {
    if (!globalThis.document) return null;
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * DPR)); cv.height = Math.max(1, Math.ceil(h * DPR));
    const x = cv.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, 0, 0); return { c: cv, x, w, h };
  }
  function buildSprites() {
    spritesDirty = false; stats.spr = (stats.spr || 0) + 1;
    if (!L) return;
    const ew = L.ew, eh = L.eh, pad = 3;
    const S = { up: [], upDim: [], down: null, downDim: null, shadow: null, twine: null, pad };
    const one = (fn) => { const s = mk(ew + pad * 2, eh + pad * 2); if (s) fn(s.x); return s; };
    const dim = (src) => { const s = mk(ew + pad * 2, eh + pad * 2); if (!s) return null; s.x.setTransform(1, 0, 0, 1, 0, 0); s.x.drawImage(src.c, 0, 0); s.x.globalCompositeOperation = 'source-atop'; s.x.fillStyle = 'rgba(11,29,77,0.45)'; s.x.fillRect(0, 0, s.c.width, s.c.height); return s; };
    for (let k = 0; k < 7; k++) {
      const s = one(x => drawEnvelope(x, pad, pad, ew, eh, { wax: k }, {}));
      S.up.push(s); S.upDim.push(dim(s));
    }
    S.down = one(x => drawEnvelope(x, pad, pad, ew, eh, null, { back: true }));
    S.downDim = dim(S.down);
    S.shadow = mk(ew + 16, eh + 16);
    if (S.shadow) { const x = S.shadow.x; x.shadowColor = 'rgba(4,12,40,0.55)'; x.shadowBlur = 6; x.shadowOffsetY = 2; x.fillStyle = 'rgba(4,12,40,0.5)'; rr(x, 8, 8, ew, eh, eh * 0.08); x.fill(); }
    // twine: red and white baker's twine round the letter, knotted top-left
    S.twine = one(x => {
      const P = PAL(), tx = pad + ew * 0.24, ty = pad + eh * 0.26, lw = Math.max(2.2, eh * 0.07);
      const band = (x0, y0, x1, y1) => { x.lineCap = 'butt'; x.strokeStyle = P.ink; x.lineWidth = lw + 1.6; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); x.strokeStyle = '#FFFFFF'; x.lineWidth = lw; x.stroke(); x.setLineDash([lw * 0.9, lw * 0.9]); x.strokeStyle = P.red; x.stroke(); x.setLineDash([]); };
      band(pad, ty, pad + ew, ty); band(tx, pad, tx, pad + eh);
      x.save(); x.translate(tx, ty);
      for (const s of [-1, 1]) { x.beginPath(); x.ellipse(s * lw * 1.5, -lw * 0.4, lw * 1.5, lw * 0.85, s * 0.5, 0, TAU); x.fillStyle = '#FFFFFF'; x.fill(); x.lineWidth = 1.2; x.strokeStyle = P.ink; x.stroke(); x.beginPath(); x.ellipse(s * lw * 1.5, -lw * 0.4, lw * 0.6, lw * 0.3, s * 0.5, 0, TAU); x.fillStyle = P.red; x.fill(); }
      x.beginPath(); x.arc(0, 0, lw * 0.75, 0, TAU); x.fillStyle = P.red; x.fill(); x.lineWidth = 1.2; x.strokeStyle = P.ink; x.stroke();
      x.restore();
    });
    // glow and confetti sprites
    S.glow = mk(64, 64); if (S.glow) { const g = S.glow.x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,170,0.95)'); g.addColorStop(0.4, 'rgba(255,194,26,0.5)'); g.addColorStop(1, 'rgba(255,194,26,0)'); S.glow.x.fillStyle = g; S.glow.x.fillRect(0, 0, 64, 64); }
    S.redGlow = mk(64, 64); if (S.redGlow) { const g = S.redGlow.x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,77,94,0.95)'); g.addColorStop(0.5, 'rgba(232,16,46,0.5)'); g.addColorStop(1, 'rgba(232,16,46,0)'); S.redGlow.x.fillStyle = g; S.redGlow.x.fillRect(0, 0, 64, 64); }
    const P = PAL();
    S.conf = [P.gold, P.red, P.sea, P.pink, P.goldHi, P.green, P.berry].map((col, i) => { const s = mk(14, 17); if (s) drawStamp(s.x, 0.5, 0.5, 13, 16, { look: { design: ['thistle', 'skerry', 'holly', 'lighthouse'][i % 4], base: col, accent: i ? P.gold : P.red } }); return s; });
    S.rays = mk(200, 200);
    if (S.rays) { const x = S.rays.x; x.translate(100, 100); for (let k = 0; k < 16; k++) { x.rotate(TAU / 16); const g = x.createLinearGradient(0, 0, 100, 0); g.addColorStop(0, 'rgba(255,224,102,0.85)'); g.addColorStop(1, 'rgba(255,224,102,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(100, -12); x.lineTo(100, 12); x.closePath(); x.fill(); } }
    S.bigSeal = [];
    const br = Math.max(16, L.slotH * 0.62);
    for (let k = 0; k < 7; k++) { const R2 = br * 1.9, s = mk(R2 * 2 + 8, R2 * 2 + 8); if (s) { drawSeal(s.x, R2 + 4, R2 + 4, R2, k, null, {}); s.w /= 1.9; s.h /= 1.9; } S.bigSeal.push(s); }   // drawn large, shown at up to 1.9x
    S.br = br;
    const mini = L.rackSeal;
    S.mini = []; for (let k = 0; k < 7; k++) { const s = mk(mini * 2 + 4, mini * 2 + 4); if (s) drawSeal(s.x, mini + 2, mini + 2, mini, k, null, {}); S.mini.push(s); }
    SPR = S; warm = true;
  }

  // ================================================================ level layout
  function layout() {
    layoutDirty = false;
    const def = st && st.def ? st.def : { cols: 12, rows: 14, types: 5 };
    const cols = def.cols || 12, rows = def.rows || 14;
    const maxZ = st ? st.letters.reduce((a, l) => Math.max(a, l.z | 0), 0) : 3;
    const top = insets.top, bot = H - insets.bottom;
    const gaugeH = 64, stripH = 48, gap = 4;
    const cap = Math.max(7, st ? st.cap : 7);
    const sideM = 10;
    let slotW = Math.min(52, Math.floor((W - 2 * sideM - 16) / cap));
    const slotH = Math.round(slotW * 0.74 + 14);
    const satH = Math.round((slotW - 6) / 1.4) + 22;
    const tableTop = top + gaugeH + gap, tableBot = bot - satH - stripH - gap;
    const availW = W - 2 * 12, availH = Math.max(80, tableBot - tableTop - 8);
    const zl = clamp(9 / Math.max(1, maxZ), 1, 3);   // a hint of depth; a big lift would make letters look over cells they don't cover
    let ew = Math.min(availW / (cols / 2), 74);
    let eh = ew / 1.4;
    const need = (rows / 2) * eh + maxZ * zl + 4;
    if (need > availH) { const k = (availH - maxZ * zl - 4) / ((rows / 2) * eh); ew *= k; eh *= k; }
    ew = Math.floor(ew); eh = Math.floor(ew / 1.4);
    const cw = ew / 2, ch = eh / 2;
    const bw = cols * cw, bh = rows * ch + maxZ * zl;
    const panelH = Math.min(tableBot - tableTop, Math.round(bh + 26));
    const pTop = Math.round(tableTop + ((tableBot - tableTop) - panelH) / 2);
    const ox = Math.round((W - bw) / 2), oy = Math.round(pTop + (panelH - bh) / 2 + maxZ * zl);
    const satY = bot - satH, stripY = satY - stripH;
    const satW = slotW * cap + 16, satX = Math.round((W - satW) / 2);
    const types = Math.max(1, Math.min(7, def.types || 5));
    const rackSeal = 6.5;
    L = { top, bot, gaugeH, cols, rows, ew, eh, cw, ch, zl, ox, oy, bw, bh, tableTop: pTop, tableBot: pTop + panelH, stripY, stripH, satY, satH, satX, satW, slotW, slotH, cap, types, rackSeal,
      margin: Math.max(4, ox - 2) };
    spritesDirty = true; bgDirty = true;
  }
  function tableRect(l) { return { x: L.ox + l.x * L.cw, y: L.oy + l.y * L.ch - (l.z | 0) * L.zl, w: L.ew, h: L.eh }; }
  function slotRect(i) {
    const lw = L.slotW - 6, lh = Math.round(lw / 1.4);
    return { x: L.satX + 8 + i * L.slotW + 3, y: L.satY + (L.satH - lh) / 2 + 2, w: lw, h: lh };
  }
  function stripRect(i, n) { const w = Math.min(L.ew, 54), h = Math.round(w / 1.4), g = 10, tot = n * w + (n - 1) * g; return { x: Math.round(W / 2 - tot / 2 + i * (w + g)), y: L.stripY + (L.stripH - h) / 2, w, h }; }
  function rackRect(seal) {
    const n = L.types, cw = 20, x0 = W - 10 - n * cw, y0 = L.top + 10;
    return { x: x0 + Math.min(seal, n - 1) * cw, y: y0, w: cw - 2, h: L.gaugeH - 20 };
  }
  function inSat(l) { return l.inSatchel || (st && st.satchel.indexOf(l.id) >= 0); }
  function targetOf(id) {
    const l = st.letters[id];
    const sat = vsat || st.satchel;
    const si = sat.indexOf(id);
    if (si >= 0) return slotRect(si);
    const ti = st.strip.indexOf(id);
    if (ti >= 0) return stripRect(ti, st.strip.length);
    if (l.gone) return null;
    return tableRect(l);
  }
  function setTween(id, to, d, t0, arc) {
    const e = D[id] || (D[id] = { x: to.x, y: to.y, w: to.w, h: to.h, t0: -1, dur: 0 });
    const cur = curRect(id, t0);
    e.fx = cur.x; e.fy = cur.y; e.fw = cur.w; e.fh = cur.h; e.x = to.x; e.y = to.y; e.w = to.w; e.h = to.h; e.t0 = t0; e.dur = d; e.arc = arc || 0;
  }
  const RC = { x: 0, y: 0, w: 0, h: 0 };
  function curRect(id, T) {
    const e = D[id];
    if (!e) return targetOf(id) || { x: 0, y: 0, w: 0, h: 0 };
    if (e.t0 < 0 || T >= e.t0 + e.dur) return { x: e.x, y: e.y, w: e.w, h: e.h };
    const k = T < e.t0 ? 0 : ease((T - e.t0) / e.dur);
    const a = e.arc ? Math.sin(k * Math.PI) * e.arc : 0;
    return { x: lerp(e.fx, e.x, k), y: lerp(e.fy, e.y, k) - a, w: lerp(e.fw, e.w, k), h: lerp(e.fh, e.h, k) };
  }
  function snapAll() { for (const id in D) { const e = D[id]; e.t0 = -1; } }
  function relayoutTargets() {
    if (!st || !L) return;
    for (const l of st.letters) { const t = targetOf(l.id); if (t) { const e = D[l.id] || (D[l.id] = {}); e.x = t.x; e.y = t.y; e.w = t.w; e.h = t.h; e.t0 = -1; } }
  }
  function computeStacks() {
    stackCount = {};
    if (!st) return;
    const m = {};
    for (const l of st.letters) if (!l.gone && !inSat(l) && !l.inStrip) { const k = l.x + ',' + l.y; (m[k] = m[k] || []).push(l); }
    for (const k in m) {
      if (m[k].length < 2) continue;
      const arr = m[k].sort((a, b) => b.z - a.z);
      let n = 1; for (let i = 1; i < arr.length && arr[i].z === arr[i - 1].z - 1 && arr[i].hidden; i++) n++;
      if (n > 1) stackCount[arr[0].id] = n;
    }
  }

  // ================================================================ background
  function buildBg() {
    bgDirty = false; stats.bg = (stats.bg || 0) + 1;
    const P = PAL();
    bg = mk(W, H); if (!bg) return;
    const c = bg.x;
    if (scene === 'home') { buildIslandBg(); return; }
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0A2A78'); g.addColorStop(0.5, '#0B1D4D'); g.addColorStop(1, '#071338');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // the sorting room wall: rows of pigeonholes, some holding letters (low contrast, behind everything)
    c.save();
    const cw0 = 46, ch0 = 36, R0 = rng(31), cols0 = Math.ceil(W / cw0) + 1, rows0 = Math.ceil(H / ch0) + 1, x00 = (W - cols0 * cw0) / 2;
    for (let j = 0; j < rows0; j++) for (let i = 0; i < cols0; i++) {
      const x = x00 + i * cw0 + 3, y = j * ch0 + 3, w = cw0 - 6, h = ch0 - 6;
      rr(c, x, y, w, h, 4); c.fillStyle = '#0A1E57'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,184,212,0.16)'; c.stroke();
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(x + 1, y + 1, w - 2, 4);
      if (R0() < 0.5) {   // a few letters lying in the hole, edge on
        const n = 1 + (R0() * 4 | 0), sc = seals();
        for (let k = 0; k < n; k++) { const ey = y + h - 5 - k * 4.2, ex = x + 4 + (R0() * 4 | 0); c.fillStyle = k % 2 ? 'rgba(255,250,240,0.30)' : 'rgba(201,214,242,0.26)'; c.fillRect(ex, ey, w - 8 - (R0() * 5 | 0), 3.2); }
        if (R0() < 0.5) { c.beginPath(); c.arc(x + w / 2, y + h - 5 - n * 4.2 + 1, 2.2, 0, TAU); c.fillStyle = rgba(sc[(R0() * sc.length) | 0].hex, 0.55); c.fill(); }
      }
    }
    c.restore();
    if (scene !== 'level' || !L) return;
    // gauge band plaque
    const gx = 6, gy = L.top + 4, gw = W - 12, gh = L.gaugeH - 8;
    rr(c, gx, gy, gw, gh, 14); const pg = c.createLinearGradient(0, gy, 0, gy + gh); pg.addColorStop(0, '#22D3EE'); pg.addColorStop(1, '#0094C8');
    c.fillStyle = pg; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
    guilloche(c, gx + 4, gy + 4, gw - 8, gh - 8, 'rgba(255,255,255,0.55)', 1.1, 10, 0.8, 1);
    rr(c, gx + 2.5, gy + 2.5, gw - 5, gh - 5, 12); c.lineWidth = 1; c.strokeStyle = P.goldHi; c.stroke();
    // pigeonhole rack frame
    const n = L.types, r0 = rackRect(0), rw = n * 20 + 4;
    rr(c, r0.x - 4, r0.y - 4, rw, r0.h + 8, 6); c.fillStyle = P.ink; c.fill(); c.lineWidth = 1.5; c.strokeStyle = P.gold; c.stroke();
    for (let s = 0; s < n; s++) { const r = rackRect(s); rr(c, r.x, r.y, r.w, r.h, 3); c.fillStyle = '#123A8C'; c.fill(); }
    // table: royal blue board with gilt frame
    const tx = L.ox - 8, ty = L.tableTop, tw = L.bw + 16, th = L.tableBot - L.tableTop;
    rr(c, tx, ty, tw, th, 12); const tg = c.createLinearGradient(0, ty, 0, ty + th); tg.addColorStop(0, '#1360D6'); tg.addColorStop(1, '#0A3F9C');
    c.fillStyle = tg; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
    c.save(); rr(c, tx, ty, tw, th, 12); c.clip(); c.strokeStyle = 'rgba(255,255,255,0.06)'; c.lineWidth = 1; for (let k = -th; k < tw; k += 9) { c.beginPath(); c.moveTo(tx + k, ty); c.lineTo(tx + k + th, ty + th); c.stroke(); } c.restore();
    rr(c, tx + 3, ty + 3, tw - 6, th - 6, 10); c.lineWidth = 1.6; c.strokeStyle = P.gold; c.stroke();
    guilloche(c, tx + 7, ty + 7, tw - 14, th - 14, 'rgba(255,224,102,0.55)', 1, 12, 0.7, 1);
    giltCorners(c, tx + 7, ty + 7, tw - 14, th - 14, 10, P.gold, 2);
    // satchel: navy canvas with a red leather flap edge and gilt buckles
    const sx = L.satX, sy = L.satY, sw = L.satW, sh = L.satH - 2;
    rr(c, sx, sy, sw, sh, 12); const sg = c.createLinearGradient(0, sy, 0, sy + sh); sg.addColorStop(0, '#173E96'); sg.addColorStop(1, '#0C2563');
    c.fillStyle = sg; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
    c.save(); rr(c, sx, sy, sw, sh, 12); c.clip(); c.fillStyle = P.red; c.fillRect(sx, sy, sw, 7); c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(sx, sy, sw, 2); c.restore();
    c.setLineDash([3, 3]); c.strokeStyle = P.goldHi; c.lineWidth = 1; rr(c, sx + 4, sy + 10, sw - 8, sh - 14, 8); c.stroke(); c.setLineDash([]);
    for (let i = 0; i < L.cap; i++) { const r = slotRect(i); rr(c, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 5); c.fillStyle = '#081C4E'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,184,212,0.55)'; c.stroke(); }
    for (const bxx of [sx - 3, sx + sw - 9]) { rr(c, bxx, sy + sh / 2 - 8, 12, 16, 3); c.fillStyle = goldGrad(c, bxx, 0, bxx + 12, 0); c.fill(); c.lineWidth = 1.2; c.strokeStyle = P.ink; c.stroke(); c.fillStyle = P.ink; c.fillRect(bxx + 4, sy + sh / 2 - 4, 4, 8); }
  }
  function islandBox() {
    const top = insets.top, bot = H - insets.bottom, availH = Math.max(120, bot - top), availW = W;
    const sc = Math.min(availW / (ISL.w - 10), availH / (ISL.h - 6));
    const ox = W / 2 - ISL.w / 2 * sc, oy = top + (availH - ISL.h * sc) / 2;
    return { sc, ox, oy };
  }
  function buildIslandBg() {
    const c = bg.x, P = PAL(), B = islandBox(), hz = B.oy + ISL.horizon * B.sc;
    const sg = c.createLinearGradient(0, 0, 0, hz); sg.addColorStop(0, '#0898EC'); sg.addColorStop(0.7, P.sky); sg.addColorStop(1, '#8FE6FF');
    c.fillStyle = sg; c.fillRect(0, 0, W, hz);
    const wg = c.createLinearGradient(0, hz, 0, H); wg.addColorStop(0, P.sea); wg.addColorStop(0.45, '#0098CC'); wg.addColorStop(1, P.seaDeep);
    c.fillStyle = wg; c.fillRect(0, hz, W, H - hz);
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(0, hz - 0.5, W, 1.5);
    c.save(); c.translate(B.ox, B.oy); c.scale(B.sc, B.sc);
    drawIslandStatic(c, island.places);
    c.restore();
    islandBg = bg;
  }

  // ================================================================ particles
  function addP(o) { for (let i = 0; i < PT.length; i++) if (!PT[i].on) { Object.assign(PT[i], o); PT[i].on = true; return PT[i]; } return null; }
  function burstConfetti(x, y, n, T, spread, up) {
    if (reduced) n = Math.min(n, 10);
    const R = rng((T * 1000) | 0);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (R() - 0.5) * (spread || 2.6), v = (up || 380) * (0.45 + R() * 0.65);
      addP({ kind: 'conf', x0: x, y0: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: T + R() * 0.05, dur: 1.6 + R() * 0.9, s: (R() * 7) | 0, rot: R() * TAU, vr: (R() - 0.5) * 12, sc: 0.8 + R() * 0.6 });
    }
  }
  function burstSparks(x, y, n, T, col, r) {
    const R = rng(((T * 977) | 0) + n);
    for (let i = 0; i < n; i++) { const a = R() * TAU, v = (r || 60) * (0.5 + R()); addP({ kind: 'spark', x0: x, y0: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: T, dur: 0.45 + R() * 0.25, col: col || PAL().goldHi, size: 2 + R() * 2.5 }); }
  }
  function drawParticles(c, T) {
    let any = false;
    for (let i = 0; i < PT.length; i++) {
      const p = PT[i]; if (!p.on) continue;
      const t = T - p.t0; if (t < 0) { any = true; continue; }
      if (t > p.dur) { p.on = false; continue; }
      any = true;
      const k = t / p.dur;
      if (p.kind === 'conf') {
        const x = p.x0 + p.vx * t, y = p.y0 + p.vy * t + 520 * t * t * 0.5 - Math.min(t, 0.6) * 0;
        const s = SPR && SPR.conf[p.s]; if (!s) continue;
        c.save(); c.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1; c.translate(x + Math.sin(t * 6 + p.rot) * 8, y); c.rotate(p.rot + p.vr * t); c.scale(p.sc * Math.cos(t * 7 + p.rot), p.sc); c.drawImage(s.c, -7, -8.5, 14, 17); c.restore();
        p.vx *= 0.985;
      } else if (p.kind === 'spark') {
        const e = ease(k), x = p.x0 + p.vx * e, y = p.y0 + p.vy * e;
        c.save(); c.globalAlpha = 1 - k; c.fillStyle = p.col; c.translate(x, y); c.rotate(k * 3); starPath(c, 4, p.size * 1.6, p.size * 0.45, 0); c.fill(); c.restore();
      } else if (p.kind === 'twine') {
        const x = p.x0 + p.vx * t, y = p.y0 + p.vy * t + 400 * t * t;
        c.save(); c.globalAlpha = 1 - k; c.translate(x, y); c.rotate(p.rot + t * p.vr); c.fillStyle = '#FFFFFF'; c.fillRect(-p.size, -1.5, p.size * 2, 3); c.fillStyle = PAL().red; c.fillRect(-p.size * 0.5, -1.5, p.size * 0.5, 3); c.restore();
      } else if (p.kind === 'ring') {
        c.save(); c.globalAlpha = (1 - k) * 0.9; c.strokeStyle = p.col; c.lineWidth = 3 * (1 - k) + 0.5; c.beginPath(); c.arc(p.x0, p.y0, p.r0 + (p.r1 - p.r0) * ease(k), 0, TAU); c.stroke(); c.restore();
      } else if (p.kind === 'splash') {
        const x = p.x0 + p.vx * t, y = p.y0 + p.vy * t + 600 * t * t;
        c.save(); c.globalAlpha = 1 - k; c.fillStyle = '#E8FBFF'; c.beginPath(); c.arc(x, y, p.size * (1 - k * 0.5), 0, TAU); c.fill(); c.restore();
      }
    }
    return any;
  }

  // ================================================================ level drawing
  function letterSprite(l, T, free) {
    const flipping = D[l.id] && D[l.id].flip0 >= 0 && T < D[l.id].flip0 + dur('flip');
    let faceDown = l.hidden;
    if (flipping) faceDown = (T - D[l.id].flip0) < dur('flip') / 2;
    if (faceDown) return free ? SPR.down : SPR.downDim;
    return free ? SPR.up[l.s % 7] : SPR.upDim[l.s % 7];
  }
  let coverCache = null;
  function isCovered(l) {
    if (coverCache && coverCache.st === st) { const v = coverCache.m[l.id]; if (v !== undefined) return v; }
    else coverCache = { st, m: {} };
    const v = coveredRaw(l); coverCache.m[l.id] = v; return v;
  }
  function coveredRaw(l) {
    if (SS.rules && SS.rules.isTapTarget) { const t = SS.rules.isTapTarget(st, l.id); return t === 'covered'; }
    for (const m of st.letters) if (m !== l && !m.gone && !inSat(m) && !m.inStrip && m.z > l.z && Math.abs(m.x - l.x) < 2 && Math.abs(m.y - l.y) < 2) return true;
    return false;
  }
  function drawLetterAt(c, l, r, T, onTable) {
    const e = D[l.id];
    const covered = onTable && isCovered(l);
    const spr = letterSprite(l, T, !covered);
    if (!spr) return;
    const pad = SPR.pad, sx = r.w / L.ew, sy = r.h / L.eh;
    let x = r.x, y = r.y, w = r.w, h = r.h, ang = 0, scx = 1;
    if (e && e.wig0 >= 0 && T < e.wig0 + 0.32) { const k = (T - e.wig0) / 0.32; ang = Math.sin(k * Math.PI * 5) * 0.09 * (1 - k); }
    if (e && e.flip0 >= 0 && T < e.flip0 + dur('flip')) { const k = (T - e.flip0) / dur('flip'); scx = Math.abs(Math.cos(k * Math.PI)); scx = Math.max(0.04, scx); }
    if (e && e.dealT >= 0 && T < e.dealT + dur('deal')) { const k = ease((T - e.dealT) / dur('deal')); if (T < e.dealT) return; y = lerp(-r.h - 40, y, k); ang += (1 - k) * (((l.id * 37) % 9) - 4) * 0.08; }
    else if (e && e.dealT >= 0 && T < e.dealT) return;
    const shadow = onTable && !covered;
    c.save();
    c.translate(x + w / 2, y + h / 2); if (ang) c.rotate(ang); if (scx !== 1) c.scale(scx, 1);
    if (shadow && SPR.shadow) c.drawImage(SPR.shadow.c, -w / 2 - 8 * sx + 1, -h / 2 - 8 * sy + 2, (L.ew + 16) * sx, (L.eh + 16) * sy);
    c.drawImage(spr.c, -w / 2 - pad * sx, -h / 2 - pad * sy, (L.ew + 2 * pad) * sx, (L.eh + 2 * pad) * sy);
    // twine on tied letters, until it is cut
    const tied = l.tied || (cutFx[l.id] !== undefined && T < cutFx[l.id]);
    if (tied && SPR.twine && !inSat(l)) { c.globalAlpha = covered ? 0.6 : 1; c.drawImage(SPR.twine.c, -w / 2 - pad * sx, -h / 2 - pad * sy, (L.ew + 2 * pad) * sx, (L.eh + 2 * pad) * sy); c.globalAlpha = 1; }
    // parcel stack count
    const n = stackCount[l.id];
    if (n && onTable) {
      const tr = Math.max(7, h * 0.2), tx = w / 2 - tr * 0.6, ty = -h / 2 + tr * 0.6;
      c.beginPath(); c.arc(tx, ty, tr, 0, TAU); c.fillStyle = goldGrad(c, tx - tr, ty - tr, tx + tr, ty + tr); c.fill(); c.lineWidth = 1.4; c.strokeStyle = PAL().ink; c.stroke();
      c.fillStyle = PAL().ink; c.font = font('700', tr * 1.15); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), tx, ty + 0.5);
    }
    c.restore();
  }
  function drawTable(c, T) {
    const ls = st.letters;
    const order = [];
    for (const l of ls) {
      if (l.gone && !(bundleFx && bundleFx.ids.indexOf(l.id) >= 0)) continue;
      order.push(l);
    }
    // table letters by layer, then the moving ones on top
    const onT = [], moving = [];
    for (const l of order) {
      const e = D[l.id], mv = e && e.t0 >= 0 && T < e.t0 + e.dur;
      const where = inSatView(l.id) ? 'sat' : l.inStrip ? 'strip' : l.gone ? 'gone' : 'table';
      if (mv || (e && e.t0 > T)) moving.push(l); else if (where === 'table') onT.push(l);
    }
    onT.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
    for (const l of onT) drawLetterAt(c, l, curRect(l.id, T), T, true);
    return moving;
  }
  function inSatView(id) { const sat = vsat || st.satchel; return sat.indexOf(id) >= 0; }
  function drawSatchelLetters(c, T, moving) {
    const sat = vsat || st.satchel;
    for (const id of sat) { const l = st.letters[id]; if (moving.indexOf(l) >= 0) continue; if (bundleFx && bundleFx.ids.indexOf(id) >= 0 && T >= bundleFx.tFly) continue; drawLetterAt(c, l, curRect(id, T), T, false); }
    for (const id of st.strip) { const l = st.letters[id]; if (moving.indexOf(l) >= 0) continue; drawLetterAt(c, l, curRect(id, T), T, false); }
  }
  function drawStripBand(c, T) {
    if (!st.strip.length) return;
    const P = PAL(), n = st.strip.length, r0 = stripRect(0, n), r1 = stripRect(n - 1, n);
    const x = r0.x - 10, y = L.stripY + 3, w = r1.x + r1.w - r0.x + 20, h = L.stripH - 6;
    rr(c, x, y, w, h, 10); c.fillStyle = 'rgba(255,250,240,0.16)'; c.fill(); c.setLineDash([4, 3]); c.lineWidth = 1.2; c.strokeStyle = P.goldHi; c.stroke(); c.setLineDash([]);
  }
  function drawBundleFx(c, T) {
    const b = bundleFx; if (!b) return false;
    const P = PAL();
    if (T >= b.tEnd) { bundleFx = null; return false; }
    // after the press, the bundle flies to its cubby
    if (T >= b.tFly) {
      const k = ease((T - b.tFly) / dur('rack')), rk = rackRect(b.seal);
      const sx = b.cx, sy = b.cy, tx = rk.x + rk.w / 2, ty = rk.y + rk.h / 2;
      const x = lerp(sx, tx, k), y = lerp(sy, ty, k) - Math.sin(k * Math.PI) * 40, s = lerp(1, 0.28, k);
      c.save(); c.translate(x, y); c.scale(s, s);
      const r = slotRect(0);
      for (let j = 0; j < 3; j++) { const l = st.letters[b.ids[j]], spr = SPR.up[l.s % 7]; c.save(); c.translate((j - 1) * r.w * 0.18, (j - 1) * -2); c.rotate((j - 1) * 0.12); c.drawImage(spr.c, -r.w / 2, -r.h / 2, r.w * (L.ew + 6) / L.ew, r.h * (L.eh + 6) / L.eh); c.restore(); }
      twineCross(c, r.w * 1.3, r.h);
      const sp = SPR.bigSeal[b.seal % 7]; if (sp) c.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
      c.restore();
      return true;
    }
    // tie and press over the three letters in the satchel
    const sat = vsat || st.satchel, idx = b.ids.map(id => sat.indexOf(id)).filter(i => i >= 0);
    if (!idx.length) return true;
    const r0 = slotRect(Math.min.apply(null, idx)), r1 = slotRect(Math.max.apply(null, idx));
    const cx = (r0.x + r1.x + r1.w) / 2, cy = r0.y + r0.h / 2; b.cx = cx; b.cy = cy;
    if (T >= b.t0) {
      const kt = clamp((T - b.t0) / dur('tie'), 0, 1), ty = r0.y + r0.h * 0.86;
      c.save(); c.strokeStyle = '#FFFFFF'; c.lineWidth = 3; c.beginPath(); c.moveTo(r0.x - 2, ty); c.lineTo(lerp(r0.x - 2, r1.x + r1.w + 2, kt), ty); c.stroke();
      c.setLineDash([3, 3]); c.strokeStyle = P.red; c.stroke(); c.setLineDash([]);
      if (SPR.glow) { c.globalAlpha = 0.6 * kt; c.drawImage(SPR.glow.c, cx - (r1.x + r1.w - r0.x) * 0.6, cy - r0.h, (r1.x + r1.w - r0.x) * 1.2, r0.h * 2); }
      c.restore();
    }
    if (T >= b.tPress && SPR.bigSeal[b.seal % 7]) {
      const k = clamp((T - b.tPress) / dur('press'), 0, 1), s = k < 0.6 ? lerp(1.9, 0.9, k / 0.6) : lerp(0.9, 1, (k - 0.6) / 0.4);
      const sp = SPR.bigSeal[b.seal % 7];
      c.save(); c.globalAlpha = Math.min(1, k * 3); c.translate(cx, cy); c.scale(s, s); c.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h); c.restore();
    }
    return true;
  }
  function twineCross(c, w, h) {
    const P = PAL();
    c.save(); c.lineWidth = 3; c.strokeStyle = '#FFFFFF'; c.beginPath(); c.moveTo(-w / 2, 0); c.lineTo(w / 2, 0); c.moveTo(0, -h / 2); c.lineTo(0, h / 2); c.stroke();
    c.setLineDash([3, 3]); c.strokeStyle = P.red; c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fillStyle = P.red; c.fill(); c.lineWidth = 1.2; c.strokeStyle = P.ink; c.stroke(); c.restore();
  }
  function drawRack(c, T) {
    const P = PAL(), n = L.types, done = {}, total = {};
    for (const l of st.letters) { total[l.s] = (total[l.s] || 0) + 1; if (l.gone && !(bundleFx && bundleFx.ids.indexOf(l.id) >= 0 && T < bundleFx.tEnd)) done[l.s] = (done[l.s] || 0) + 1; }
    for (let s = 0; s < n; s++) {
      const r = rackRect(s), tot = total[s] || 0; if (!tot) continue;
      const k = (done[s] || 0) / tot;
      if (k > 0) { const fh = Math.max(3, (r.h - 4) * k); rr(c, r.x + 2, r.y + r.h - 2 - fh, r.w - 4, fh, 2); c.fillStyle = sealHex(s); c.fill(); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(r.x + 3, r.y + r.h - 2 - fh, (r.w - 6) * 0.35, fh); }
      const m = SPR.mini[s]; if (m) c.drawImage(m.c, r.x + r.w / 2 - m.w / 2, r.y + 1, m.w, m.h);
      const fl = rackFlash[s]; if (fl !== undefined && T < fl + 0.5) { const q = (T - fl) / 0.5; c.save(); c.globalAlpha = 1 - q; c.drawImage(SPR.glow.c, r.x + r.w / 2 - 22, r.y + r.h / 2 - 22, 44, 44); c.restore(); }
      if (k >= 1) { c.save(); c.strokeStyle = P.goldHi; c.lineWidth = 1.5; rr(c, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 3); c.stroke(); c.restore(); }
    }
  }
  function gaugeMood() {
    const n = gauge ? gauge.count : 0, cap = gauge ? gauge.cap : 7;
    if (winT0 >= 0) return { mood: 'cheer', part: 1, eyes: 'peek' };
    if (failT0 >= 0 && failKind === 'satchel') return { mood: 'panic', part: 1, eyes: 'wide' };
    if (failT0 >= 0 && failKind === 'tide') return { mood: 'panic', part: 1, eyes: 'wide' };
    if (n >= cap) return { mood: 'panic', part: 1, eyes: 'wide' };
    if (n >= cap - 1) return { mood: 'panic', part: 1, eyes: 'wide' };
    if (n >= cap - 2) return { mood: 'worried', part: 0.62, eyes: 'peek' };
    if (n >= cap - 3) return { mood: 'calm', part: 0.22, eyes: 'peek' };
    return { mood: 'happy', part: 0, eyes: 'peek' };
  }
  let gPart = 0;
  function drawGauge(c, T, dt) {
    if (!gauge && winT0 < 0) return false;
    const P = PAL(), gm = gaugeMood(), n = gauge ? gauge.count : 0, cap = gauge ? gauge.cap : 7;
    gPart += (gm.part - gPart) * Math.min(1, dt * 10);
    const moving = Math.abs(gm.part - gPart) > 0.01;
    const hx = 46, hy = L.top + L.gaugeH / 2 + 7;
    let rot = 0, bob = 0;
    if (failT0 >= 0) { const t = T - failT0; rot = Math.sin(t * 9) * 0.22 * Math.max(0.25, 1 - t / 1.5); }
    else if (n >= cap) rot = Math.sin(T * 9) * 0.15;
    if (winT0 >= 0) { const t = T - winT0; bob = -Math.abs(Math.sin(t * 9)) * 6 * Math.max(0, 1 - t / 2.2); }
    drawThistle(c, hx, hy + bob, 50, gm.mood, { headOnly: true, part: gPart, eyes: gm.eyes, rotate: rot });
    // the "5 / 7" badge
    const bx = 92, by = L.top + L.gaugeH / 2 - 15, bw = 64, bh = 30, danger = n >= cap - 1;
    rr(c, bx, by, bw, bh, 15); c.fillStyle = danger ? P.red : P.paper; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
    rr(c, bx + 2.5, by + 2.5, bw - 5, bh - 5, 12.5); c.lineWidth = 1; c.strokeStyle = danger ? P.goldHi : P.gold; c.stroke();
    c.fillStyle = danger ? '#FFFFFF' : P.ink; c.font = font('700', 18); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(n + ' / ' + cap, bx + bw / 2, by + bh / 2 + 1, bw - 10);
    return moving || failT0 >= 0 && T < failT0 + 1.6 || n >= cap || (winT0 >= 0 && T < winT0 + 2.3) || (n >= cap - 1);
  }
  function drawDanger(c, T) {
    const n = gauge ? gauge.count : 0, cap = st.cap;
    if (n !== cap - 1 && !(failT0 >= 0 && failKind === 'satchel')) return false;
    const r = slotRect(cap - 1), pulse = 0.6 + 0.4 * Math.sin(T * 7), P = PAL();
    c.save();
    c.globalAlpha = (failT0 >= 0 ? 1 : pulse) * 0.9; c.drawImage(SPR.redGlow.c, r.x + r.w / 2 - r.w, r.y + r.h / 2 - r.w, r.w * 2, r.w * 2);
    c.globalAlpha = failT0 >= 0 ? 1 : 0.55 + 0.45 * pulse;
    rr(c, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 5); const g = c.createLinearGradient(0, r.y, 0, r.y + r.h); g.addColorStop(0, P.redHi); g.addColorStop(1, P.red); c.fillStyle = g; c.fill();
    c.lineWidth = 2.5; c.strokeStyle = '#FFFFFF'; c.stroke();
    c.globalAlpha = 1; c.fillStyle = '#FFFFFF'; c.font = font('700', Math.min(22, r.h * 0.7)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', r.x + r.w / 2, r.y + r.h / 2 + 1);
    c.restore();
    return true;
  }
  function drawTide(c, T, dt) {
    const target = tideFail ? 1 : tide ? clamp(tide.frac, 0, 1) : 0;
    tideAmt += (target - tideAmt) * Math.min(1, dt * 4);
    if (!tide && tideAmt < 0.003 && !tideFail) return false;
    const P = PAL(), wM = Math.max(8, Math.min(22, L.ox - 1));
    const bottom = H, topLimit = L.tableTop + 4, hgt = (bottom - topLimit) * tideAmt;
    const red = tideAmt > 0.8 ? clamp((tideAmt - 0.8) / 0.2, 0, 1) : 0;
    for (const side of [0, 1]) {
      const x = side ? W - wM : 0, y = bottom - hgt;
      const g = c.createLinearGradient(0, y, 0, bottom); g.addColorStop(0, '#5CF2FF'); g.addColorStop(0.25, P.sea); g.addColorStop(1, P.seaDeep);
      c.fillStyle = g;
      c.beginPath(); c.moveTo(x, bottom); c.lineTo(x, y);
      for (let k = 0; k <= 6; k++) { const xx = x + wM * k / 6; c.lineTo(xx, y + Math.sin(T * 4 + k * 1.3 + side) * 2.2); }
      c.lineTo(x + wM, bottom); c.closePath(); c.fill();
      c.strokeStyle = P.ink; c.lineWidth = 1.2; c.beginPath(); c.moveTo(side ? x : x + wM, bottom); c.lineTo(side ? x : x + wM, y); c.stroke();
      if (red) {   // past 80%: a pulsing red warning edge on the water
        const pr = red * (0.65 + 0.35 * Math.sin(T * 8));
        c.save(); c.globalAlpha = pr; c.fillStyle = P.redHi; c.fillRect(side ? x : x + wM - 4, y, 4, hgt); c.fillStyle = rgba(P.red, 0.5); c.fillRect(x, y - 2, wM, 10); c.restore();
      }
      c.strokeStyle = red ? P.redHi : 'rgba(255,255,255,0.95)'; c.lineWidth = 2.2; c.beginPath(); for (let k = 0; k <= 6; k++) { const xx = x + wM * k / 6, yy = y + Math.sin(T * 4 + k * 1.3 + side) * 2.2; if (k) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.stroke();
      // tide marks
      c.fillStyle = 'rgba(255,255,255,0.5)'; for (let m = 1; m < 5; m++) { const yy = bottom - (bottom - topLimit) * m / 5; c.fillRect(side ? W - wM : 0, yy, Math.min(5, wM), 1.2); }
    }
    if (tideFail && T - failT0 < 1.2 && failKind === 'tide' && !reduced) { /* splash handled by particles */ }
    return true;
  }
  function drawHand(c, T) {
    if (hand === null || hand === undefined || !st || !st.letters[hand]) return false;
    const r = curRect(hand, T), P = PAL();
    const t = (T - handT0) % 1.3, press = t < 0.25 ? t / 0.25 : t < 0.45 ? 1 - (t - 0.25) / 0.2 : 0;
    const x = r.x + r.w * 0.6, y = r.y + r.h * 0.62 + 6 - press * 6;
    if (t > 0.2 && t < 0.8) { const k = (t - 0.2) / 0.6; c.save(); c.globalAlpha = 1 - k; c.strokeStyle = P.goldHi; c.lineWidth = 3; c.beginPath(); c.arc(r.x + r.w * 0.5, r.y + r.h * 0.5, 8 + k * 26, 0, TAU); c.stroke(); c.restore(); }
    c.save(); c.translate(x, y); c.rotate(-0.35); const s = 1.05;
    c.scale(s, s); c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-3.5, 0); c.lineTo(-3.5, 14); c.quadraticCurveTo(-11, 10, -12, 16); c.quadraticCurveTo(-8, 24, -4, 30); c.lineTo(14, 30); c.quadraticCurveTo(18, 24, 18, 18);
    c.lineTo(18, 13); c.quadraticCurveTo(18, 9, 14.5, 9.5); c.quadraticCurveTo(14, 6, 10, 7); c.quadraticCurveTo(9, 4, 5, 5); c.lineTo(3.5, 5.2); c.lineTo(3.5, 0); c.quadraticCurveTo(3.5, -4, 0, -4); c.quadraticCurveTo(-3.5, -4, -3.5, 0); c.closePath();
    c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 2; c.strokeStyle = P.ink; c.stroke();
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(3.5, 5.5); c.lineTo(3.5, 12); c.moveTo(10, 7.5); c.lineTo(10, 12.5); c.moveTo(14.5, 10); c.lineTo(14.5, 13.5); c.stroke();
    c.fillStyle = P.red; c.fillRect(-4.5, 28.5, 23.5, 5); c.strokeRect(-4.5, 28.5, 23.5, 5);
    c.restore();
    return true;
  }
  function drawWin(c, T) {
    if (winT0 < 0 || T < winT0) return winT0 >= 0;
    const t = T - winT0; if (t > 3) return false;
    const cx = W / 2, cy = (L.tableTop + L.tableBot) / 2;
    if (!reduced && SPR.rays) { c.save(); c.globalAlpha = clamp(t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 1.6, 0, 1) * 0.8; c.translate(cx, cy); c.rotate(t * 0.6); const s = Math.min(W, H) * (0.9 + t * 0.3); c.drawImage(SPR.rays.c, -s / 2, -s / 2, s, s); c.restore(); }
    if (SPR.glow) { const k = clamp(1 - t / 0.5, 0, 1); if (k > 0) { c.save(); c.globalAlpha = k; const s = 160 + (1 - k) * 160; c.drawImage(SPR.glow.c, cx - s / 2, cy - s / 2, s, s); c.restore(); } }
    return true;
  }
  function drawLevel(c, T, dt) {
    let busy = false;
    if (!st || !L) return false;
    drawStripBand(c, T);
    const moving = drawTable(c, T);
    busy = drawWin(c, T) || busy;
    drawSatchelLetters(c, T, moving);
    busy = drawDanger(c, T) || busy;
    busy = drawBundleFx(c, T) || busy;
    // moving letters on top
    for (const l of moving) { const onTable = !inSatView(l.id) && !l.inStrip && !l.gone; drawLetterAt(c, l, curRect(l.id, T), T, false && onTable); }
    if (moving.length) busy = true;
    drawRack(c, T);
    busy = drawGauge(c, T, dt) || busy;
    busy = drawTide(c, T, dt) || busy;
    busy = drawHand(c, T) || busy;
    busy = drawGull(c, T) || busy;
    for (const id in D) { const e = D[id]; if ((e.wig0 >= 0 && T < e.wig0 + 0.32) || (e.flip0 >= 0 && T < e.flip0 + dur('flip')) || (e.dealT >= 0 && T < e.dealT + dur('deal'))) { busy = true; break; } }
    for (const k in rackFlash) if (T < rackFlash[k] + 0.5) busy = true;
    return busy;
  }


  // ================================================================ the gull (overseer, build 2)
  // Perches on one free letter (state.gull.on) until a tap shoos it. Swoops in when it lands, flies off when shooed.
  let gullId = null, gullT0 = -1, gullOff = null; // gullOff = {x, y, w, t0}
  function gullPose(c, x, y, w, flap, look) {
    const art = SS.art && SS.art.img && SS.art.img('gull');
    if (art) { const h = w * art.naturalHeight / art.naturalWidth; c.drawImage(art, x - w / 2, y - h * 0.9, w, h); return; }
    const P = PAL(), u = w / 40;
    c.save(); c.translate(x, y); if (look < 0) c.scale(-1, 1);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // feet
    c.strokeStyle = '#FF8A1F'; c.lineWidth = 2.2 * u;
    c.beginPath(); c.moveTo(-3 * u, -2 * u); c.lineTo(-4 * u, 3 * u); c.moveTo(3 * u, -2 * u); c.lineTo(4 * u, 3 * u); c.stroke();
    // tail and body
    c.fillStyle = '#FFFFFF'; c.strokeStyle = P.ink; c.lineWidth = 1.6 * u;
    c.beginPath(); c.moveTo(-17 * u, -9 * u); c.lineTo(-9 * u, -6 * u); c.lineTo(-10 * u, -13 * u); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, -10 * u, 12 * u, 9 * u, -0.15, 0, Math.PI * 2); c.fill(); c.stroke();
    // wing (flaps)
    const a = flap * 1.1;
    c.save(); c.translate(-2 * u, -12 * u); c.rotate(-a);
    c.fillStyle = '#9FB4CF'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-8 * u, -3 * u - flap * 10 * u, -16 * u, 2 * u - flap * 6 * u); c.quadraticCurveTo(-8 * u, 4 * u, 0, 4 * u); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = P.ink; c.beginPath(); c.moveTo(-12 * u, 1 * u - flap * 5 * u); c.lineTo(-16 * u, 2 * u - flap * 6 * u); c.lineTo(-11 * u, 3.5 * u); c.closePath(); c.fill();
    c.restore();
    // head
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(9 * u, -20 * u, 6.5 * u, 0, Math.PI * 2); c.fill(); c.stroke();
    // cheeky eye with brow
    c.fillStyle = P.ink; c.beginPath(); c.arc(10.5 * u, -21 * u, 1.4 * u, 0, Math.PI * 2); c.fill();
    c.lineWidth = 1.3 * u; c.beginPath(); c.moveTo(8 * u, -24.5 * u); c.lineTo(13 * u, -23 * u); c.stroke();
    // beak with the red dot
    c.fillStyle = '#FFD21F'; c.beginPath(); c.moveTo(14.5 * u, -21 * u); c.lineTo(22 * u, -18.5 * u); c.lineTo(14.5 * u, -17.2 * u); c.closePath(); c.fill(); c.lineWidth = 1.2 * u; c.stroke();
    c.fillStyle = P.red; c.beginPath(); c.arc(19 * u, -18.3 * u, 1 * u, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  function drawGull(c, T) {
    if (!st || !L) return false;
    const on = st.gull && st.gull.on != null ? st.gull.on : null;
    if (on !== gullId) {
      if (gullId != null && on == null && D[gullId]) { const r = curRect(gullId, T); gullOff = { x: r.x + r.w / 2, y: r.y + r.h * 0.35, w: Math.max(30, r.w * 0.78), t0: T }; }
      gullId = on; gullT0 = on != null ? T : -1;
    }
    let busy = false;
    if (on != null && D[on]) {
      const r = curRect(on, T), w = Math.max(30, r.w * 0.78);
      const k = reduced ? 1 : clamp((T - gullT0) / 0.45, 0, 1), e = 1 - Math.pow(1 - k, 3);
      const tx = r.x + r.w / 2, ty = r.y + r.h * 0.35;
      const x = tx + (1 - e) * 90, y = ty - (1 - e) * 160;
      const bob = reduced || k < 1 ? 0 : Math.sin(T * 4) * 1.2;
      gullPose(c, x, y + bob, w, k < 1 ? Math.abs(Math.sin(T * 22)) : 0.08, 1);
      if (k < 1) busy = true; else if (!reduced) busy = true;
    }
    if (gullOff) {
      const k = clamp((T - gullOff.t0) / 0.5, 0, 1);
      if (k >= 1) gullOff = null;
      else { gullPose(c, gullOff.x - k * 140, gullOff.y - k * 200, gullOff.w, Math.abs(Math.sin(T * 24)), -1); busy = true; }
    }
    return busy;
  }

  // ================================================================ home drawing
  function drawHome(c, T) {
    const B = islandBox(), P = PAL();
    if (islandOld && islandFadeT0 >= 0) {
      const k = clamp((T - islandFadeT0) / 0.7, 0, 1);
      c.drawImage(islandOld.c, 0, 0, W, H); c.save(); c.globalAlpha = k; c.drawImage(bg.c, 0, 0, W, H); c.restore();
      if (k >= 1) { islandOld = null; islandFadeT0 = -1; }
    } else if (bg) c.drawImage(bg.c, 0, 0, W, H);
    const skyTop = (insets.top - B.oy) / B.sc;
    c.save(); c.translate(B.ox, B.oy); c.scale(B.sc, B.sc);
    drawSun(c, 44, Math.min(40, Math.max(skyTop + 92, -60)), 15, reduced ? 0 : T);
    if (skyTop < -40) { const Ta = reduced ? 0 : T; for (let k = 0; k < 2; k++) cloud(c, ((k * 230 + 120 + Ta * (3 + k)) % 520) - 60, skyTop + 40 + k * Math.min(60, -skyTop * 0.35), 18 + k * 4); }
    c.restore();
    c.save(); c.translate(B.ox, B.oy); c.scale(B.sc, B.sc);
    const Ta = reduced ? 0 : T;
    drawIslandAnim(c, island.places, Ta, { still: reduced });
    // Thistle on the causeway, plodding in place
    const walk = reduced ? 0 : (T * 0.9) % 1;
    drawThistle(c, 60, 260 + (reduced ? 0 : Math.abs(Math.sin(T * 0.9 * Math.PI * 2)) * -1.4), 58, delivT0 >= 0 && T < delivT0 + 1.6 ? 'cheer' : 'happy', { walk, part: 0.15 });
    // focus marker over the next place
    const f = island.focus;
    if (f !== null && f !== undefined && f >= 0 && f < 5 && (island.places[f] | 0) < 3) {
      const [fx, fy] = FOCUS_PT[f], b = reduced ? 0 : Math.sin(T * 3.2) * 3;
      c.save(); c.translate(fx, fy + b);
      c.beginPath(); c.moveTo(-7, -12); c.lineTo(7, -12); c.lineTo(7, -3); c.lineTo(12, -3); c.lineTo(0, 8); c.lineTo(-12, -3); c.lineTo(-7, -3); c.closePath();
      c.fillStyle = goldGrad(c, -12, -12, 12, 8); c.fill(); c.lineWidth = 1.6; c.strokeStyle = P.ink; c.stroke();
      c.restore();
    }
    c.restore();
    let busy = !reduced;
    if (delivT0 >= 0 && T < delivT0 + 2) busy = true;
    if (islandFadeT0 >= 0) busy = true;
    return busy;
  }

  // ================================================================ frame loop
  let lastT = 0;
  function isBusy(T) { return T < animEnd || winT0 >= 0 && T < winT0 + 3 || (failT0 >= 0 && T < failT0 + 1.6) || timeline.length > 0; }
  function frame(ts) { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame); tick(ts === undefined ? nowS() : ts / 1000, false); }
  let busyFlag = true;
  function tick(T, force) {
    stats.frames++;
    if (!canvas) return;
    try {
      checkSize();
      runTimeline(T);
      const busy = busyFlag || isBusy(T);
      if (!force && !busy && !dirty && !bgDirty && !spritesDirty && !layoutDirty) return;
      if (!force && !dirty && scene === 'home' && T - lastDraw < 0.03) return;      // ambient home at about 30 fps
      const t0 = nowS();
      draw(T);
      const ms = (nowS() - t0) * 1000;
      stats.drawn++; stats.ms += ms; stats.last = ms; if (stats.drawn > 3) stats.worst = Math.max(stats.worst, ms);
      lastDraw = T; dirty = false;
    } catch (e) { if (frameErr++ < 3 && typeof console !== 'undefined') console.error('[render]', e); }
  }
  function draw(T) {
    const dt = clamp(T - lastT, 0, 0.1); lastT = T;
    if (scene === 'level' && (layoutDirty || !L)) { layout(); relayoutTargets(); }
    if (spritesDirty && scene === 'level') buildSprites();
    if (!SPR && scene === 'home') { if (!L) layout(); buildSprites(); }
    if (bgDirty || !bg) buildBg();
    const c = ctx;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (scene !== 'home' && bg) c.drawImage(bg.c, 0, 0, W, H);
    let busy = false;
    if (scene === 'level') busy = drawLevel(c, T, dt);
    else if (scene === 'home') busy = drawHome(c, T);
    busy = drawParticles(c, T) || busy;
    if (warm && SPR) {   // first use of each effect sprite costs an upload: do it now, invisibly, not on the win frame
      warm = false; c.save(); c.globalAlpha = 0.004;
      for (const sp of [SPR.rays, SPR.glow, SPR.redGlow, SPR.twine].concat(SPR.conf, SPR.bigSeal, SPR.mini)) if (sp) c.drawImage(sp.c, W - 1, H - 1, 1, 1);
      c.restore();
    }
    busyFlag = busy;
  }
  function checkSize() {
    const w = Math.max(1, Math.round(globalThis.innerWidth || (canvas && canvas.clientWidth) || 360));
    const h = Math.max(1, Math.round(globalThis.innerHeight || (canvas && canvas.clientHeight) || 640));
    const dpr = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1));
    if (w !== W || h !== H || dpr !== DPR || !canvas || canvas.width !== Math.round(w * dpr)) {
      W = w; H = h; DPR = dpr;
      if (canvas) { canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); if (canvas.style) { canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; } }
      bgDirty = true; layoutDirty = true; spritesDirty = true; dirty = true; bg = null; islandOld = null;
    }
  }
  function kick() { dirty = true; busyFlag = true; }
  function at(t, fn) { timeline.push({ t, fn }); timeline.sort((a, b) => a.t - b.t); }
  function runTimeline(T) { while (timeline.length && timeline[0].t <= T) { const e = timeline.shift(); try { e.fn(e.t); } catch (err) { console.error('[render timeline]', err); } } }
  function finishAll() {
    while (timeline.length) { const e = timeline.shift(); try { e.fn(e.t); } catch (err) { console.error(err); } }
    vsat = null; bundleFx = null; snapAll(); relayoutTargets();
    const rs = pendingResolve.splice(0); rs.forEach(f => f());
    animEnd = 0;
  }

  // ================================================================ update (animate one move)
  function insertBySeal(sat, id) {
    const s = st.letters[id].s; let at = -1;
    for (let i = 0; i < sat.length; i++) if (st.letters[sat[i]].s === s) at = i;
    const out = sat.slice(); if (at < 0) out.push(id); else out.splice(at + 1, 0, id); return out;
  }
  function update(next, info) {
    info = info || {};
    const T = nowS();
    finishAll();
    const prev = st; st = next;
    if (!L || layoutDirty || (prev && prev.def !== next.def) || (prev && prev.cap !== next.cap)) { layoutDirty = true; layout(); }
    computeStacks();
    kick();
    const F = dur('fly'), S = dur('slide');
    let end = T + 0.05;
    const tapped = info.tapped !== undefined && info.tapped !== null ? info.tapped : null;
    const bundle = info.bundle || null;
    if (bundle && prev) {
      const v = insertBySeal(prev.satchel.filter(id => id !== tapped), tapped !== null ? tapped : bundle.ids[2]);
      vsat = bundle.ids.every(id => v.indexOf(id) >= 0) ? v : next.satchel.concat(bundle.ids);
    }
    // tween every letter whose place changed
    for (const l of next.letters) {
      const to = targetOf(l.id);
      if (!to) continue;
      const e = D[l.id];
      if (!e) { D[l.id] = { x: to.x, y: to.y, w: to.w, h: to.h, t0: -1, dur: 0, flip0: -1, wig0: -1, dealT: -1 }; continue; }
      if (Math.abs(e.x - to.x) > 0.5 || Math.abs(e.y - to.y) > 0.5 || Math.abs(e.w - to.w) > 0.5) {
        const isTap = l.id === tapped;
        const back = info.slidBack && info.slidBack.indexOf(l.id) >= 0;
        const d = isTap ? F : back ? dur('back') : (info.returned && info.returned.indexOf(l.id) >= 0) ? dur('back') : (info.undone === l.id ? F : S);
        const t0 = back ? T + F : T;
        setTween(l.id, to, d, t0, isTap ? Math.min(70, Math.abs(e.y - to.y) * 0.25 + 20) : back ? 30 : 0);
        end = Math.max(end, t0 + d);
      }
    }
    // reveals: flip once the covering letter has lifted
    for (const id of info.revealed || []) { const e = D[id]; if (e) { e.flip0 = T + 0.06; end = Math.max(end, e.flip0 + dur('flip')); } }
    if (bundle) {
      const tTie = T + (tapped !== null ? F : 0), tPress = tTie + dur('tie'), tFly = tPress + dur('press'), tEnd = tFly + dur('rack');
      bundleFx = { ids: bundle.ids.slice(), seal: bundle.seal, t0: tTie, tPress, tFly, tEnd, cx: 0, cy: 0 };
      for (const id of info.cut || []) cutFx[id] = tFly;
      at(tPress + 0.02, (t) => { const r = slotRect(0); if (bundleFx) burstSparks(bundleFx.cx || W / 2, bundleFx.cy || r.y + r.h / 2, reduced ? 4 : 12, t, PAL().goldHi, 46); if (bundleFx && !reduced) addP({ kind: 'ring', x0: bundleFx.cx, y0: bundleFx.cy, r0: 10, r1: 44, t0: t, dur: 0.35, col: '#FFFFFF' }); });
      if (next.won) at(tTie, (t) => startWin(t));
      at(tFly, (t) => {
        vsat = null;
        // remaining satchel letters slide into place
        for (const id of st.satchel) { const to = slotRect(st.satchel.indexOf(id)); setTween(id, to, S, t, 0); }
        for (const id of info.cut || []) { const l = st.letters[id], r = tableRect(l); if (!reduced) for (let k = 0; k < 6; k++) addP({ kind: 'twine', x0: r.x + r.w * 0.25, y0: r.y + r.h * 0.26, vx: (k - 2.5) * 40, vy: -80 - k * 12, t0: t, dur: 0.6, rot: k, vr: 8, size: 5 }); }
      });
      at(tEnd, (t) => { rackFlash[bundle.seal] = t; });
      end = Math.max(end, tEnd + 0.05);
    } else if (next.won && !prev) { /* nothing */ }
    if (info.slidBack && info.slidBack.length) end = Math.max(end, T + F + dur('back'));
    animEnd = end;
    if (hand !== null && hand !== undefined) handT0 = T;
    return new Promise(res => { pendingResolve.push(res); at(end, () => { const i = pendingResolve.indexOf(res); if (i >= 0) pendingResolve.splice(i, 1); res(); }); });
  }
  function startWin(t) {
    if (winT0 >= 0 && t - winT0 < 3) return;
    winT0 = t; winPending = false;
    const cx = W / 2, cy = L ? (L.tableTop + L.tableBot) / 2 : H / 2;
    burstConfetti(cx, cy, 70, t, 3.4, 520);
    if (L) { burstConfetti(L.ox + 10, L.tableBot, 18, t + 0.08, 1.2, 600); burstConfetti(L.ox + L.bw - 10, L.tableBot, 18, t + 0.08, 1.2, 600); }
    burstSparks(cx, cy, reduced ? 6 : 22, t, PAL().goldHi, 120);
    kick();
    const r = winResolve; winResolve = null;
    if (r) setTimeout(r, reduced ? 400 : 900);
  }

  // ================================================================ pointer
  function letterAt(x, y) {
    if (scene !== 'level' || !st || !L) return null;
    const T = nowS();
    for (const id of st.strip) { const r = curRect(id, T); if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return id; }
    let best = null, bz = -1;
    for (const l of st.letters) {
      if (l.gone || inSat(l) || l.inStrip) continue;
      const r = tableRect(l);
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h && l.z > bz) { best = l.id; bz = l.z; }
    }
    return best;
  }
  function kindOf(id) {
    if (SS.rules && SS.rules.isTapTarget) return SS.rules.isTapTarget(st, id);
    const l = st.letters[id]; if (!l) return null; if (l.inStrip) return 'free';
    if (isCovered(l)) return 'covered'; if (l.tied) return 'tied'; return 'free';
  }
  function onPointer(e) {
    if (e.button !== undefined && e.button > 0) return;
    const r = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
    tapAt(e.clientX - r.left, e.clientY - r.top);
  }
  function tapAt(x, y) {
    const id = letterAt(x, y);
    if (id === null || id === undefined) return null;
    const k = kindOf(id);
    if (k && tapFn) { try { tapFn(id, k); } catch (err) { console.error('[render tap]', err); } }
    return id;
  }

  // ================================================================ public API
  SS.render = {
    init(cv) {
      canvas = cv; ctx = cv.getContext('2d');
      if (cv.style) { const s = cv.style; if (!s.position) s.position = 'fixed'; s.left = s.left || '0'; s.top = s.top || '0'; s.display = 'block'; s.touchAction = 'none'; if (!s.zIndex) s.zIndex = '0'; }
      if (cv.addEventListener) {
        if (typeof globalThis.PointerEvent !== 'undefined') cv.addEventListener('pointerdown', onPointer);
        else { cv.addEventListener('mousedown', onPointer); cv.addEventListener('touchstart', e => { const t = e.changedTouches && e.changedTouches[0]; if (t) onPointer({ clientX: t.clientX, clientY: t.clientY }); }, { passive: true }); }
      }
      if (globalThis.addEventListener) { const onR = () => { kick(); checkSize(); tick(nowS(), true); }; globalThis.addEventListener('resize', onR); globalThis.addEventListener('orientationchange', onR); }
      checkSize();
      try { if (globalThis.document && document.fonts && document.fonts.load) document.fonts.load('700 18px Fredoka').then(() => { spritesDirty = true; bgDirty = true; kick(); }).catch(() => {}); } catch (e) { /* no font API */ }
      if (!started && typeof requestAnimationFrame === 'function') { started = true; requestAnimationFrame(frame); }
    },
    setInsets(o) { if (!o) return; if (typeof o.top === 'number') insets.top = Math.max(0, o.top); if (typeof o.bottom === 'number') insets.bottom = Math.max(0, o.bottom); layoutDirty = true; bgDirty = true; kick(); },
    setReducedMotion(b) { reduced = !!b; if (reduced) for (const p of PT) p.on = false; kick(); },
    setScene(name) {
      const s = name === 'home' ? 'home' : name === 'level' ? 'level' : 'none';
      if (s !== scene) { scene = s; bgDirty = true; islandOld = null; islandFadeT0 = -1; if (s !== 'level') { hand = null; failT0 = -1; failKind = null; } for (const p of PT) p.on = false; kick(); }
    },
    setLevel(state) {
      finishAll();
      const T = nowS();
      const fresh = !st || st.def !== state.def || (state.taps | 0) === 0;
      st = state; layoutDirty = true; layout();
      for (const k in D) delete D[k];
      cutFx = {}; rackFlash = {}; winT0 = -1; failT0 = -1; failKind = null; tideFail = false; tideAmt = tide ? tideAmt : 0;
      computeStacks();
      for (const l of st.letters) { const to = targetOf(l.id); if (to) D[l.id] = { x: to.x, y: to.y, w: to.w, h: to.h, t0: -1, dur: 0, flip0: -1, wig0: -1, dealT: -1 }; }
      if (fresh && !reduced && (state.taps | 0) === 0) {
        const ls = st.letters.slice().sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
        ls.forEach((l, i) => { if (D[l.id]) D[l.id].dealT = T + Math.min(0.5, i * 0.5 / Math.max(1, ls.length)); });
        animEnd = T + 1.1;
      }
      for (const p of PT) p.on = false;
      kick();
    },
    update,
    setGauge(g) { gauge = g ? { count: g.count | 0, cap: g.cap | 0 || 7 } : null; if (gauge && gauge.count < gauge.cap && failKind === 'satchel') { failT0 = -1; failKind = null; } kick(); },
    setTide(t) { if (!t || t.kind === 'none') { tide = null; tideFail = false; } else { tide = { kind: t.kind, frac: clamp(+t.frac || 0, 0, 1) }; if (tide.frac < 1 && failKind === 'tide') { tideFail = false; failT0 = -1; failKind = null; } } kick(); },
    showHand(id) { hand = (id === null || id === undefined) ? null : id; handT0 = nowS(); kick(); },
    wiggle(id) { const e = D[id]; if (e) { e.wig0 = nowS(); kick(); } },
    celebrateWin() {
      kick();
      return new Promise(res => {
        winResolve = res;
        // when a bundle animation is in flight the burst is already scheduled for the tie frame
        const pend = timeline.length > 0 && bundleFx;
        if (!pend) startWin(nowS());
        else if (winT0 >= 0) { const r = winResolve; winResolve = null; setTimeout(r, 900); }
      });
    },
    failShow(kind) {
      const T = nowS(); failT0 = T; failKind = kind === 'tide' ? 'tide' : 'satchel';
      if (failKind === 'tide') { tideFail = true; if (L && !reduced) for (let k = 0; k < 24; k++) addP({ kind: 'splash', x0: (k % 2 ? W - 6 : 6), y0: L.tableTop + 10, vx: (k % 2 ? -1 : 1) * (30 + k * 6), vy: -120 - (k % 5) * 30, t0: T + (k % 6) * 0.03, dur: 0.8, size: 3 + (k % 3) }); }
      kick();
    },
    onLetterTap(fn) { tapFn = fn; },
    letterAt, tapAt,
    letterRect(id) { if (!st || !L || !st.letters[id]) return null; const r = curRect(id, nowS()); return { x: r.x, y: r.y, w: r.w, h: r.h }; },
    setIsland(o) {
      if (!o) return;
      const places = [0, 0, 0, 0, 0];
      if (Array.isArray(o.places)) for (let i = 0; i < 5; i++) places[i] = clamp(o.places[i] | 0, 0, 3);
      const changed = places.some((v, i) => v !== island.places[i]);
      const grew = places.some((v, i) => v > island.places[i]);
      if (changed && grew && scene === 'home' && bg && !reduced) { islandOld = bg; islandFadeT0 = nowS(); }
      island = { places, focus: typeof o.focus === 'number' ? o.focus : places.findIndex(v => v < 3) };
      if (changed) bgDirty = true;
      kick();
    },
    celebrateDelivery(place) {
      const T = nowS(); delivT0 = T; delivPlace = clamp(place | 0, 0, 4);
      const B = islandBox(), [fx, fy] = FOCUS_PT[delivPlace];
      const x = B.ox + fx * B.sc, y = B.oy + (fy + 30) * B.sc;
      if (!SPR) { if (!L) layout(); buildSprites(); }
      burstConfetti(x, y, reduced ? 8 : 40, T, 2.4, 380); burstSparks(x, y, 16, T, PAL().goldHi, 70);
      if (!reduced) addP({ kind: 'ring', x0: x, y0: y, r0: 6, r1: 60, t0: T, dur: 0.6, col: PAL().goldHi });
      kick();
      return new Promise(res => setTimeout(res, reduced ? 500 : 1400));
    },
    // helpers for other modules
    drawEnvelope, drawPaper, drawSeal, drawStamp, drawPostcard, drawIslandPostcard, drawThistle,
    // test hooks
    _tick(t) { tick(t === undefined ? nowS() : t, true); },
    _stats() { return Object.assign({}, stats, { avg: stats.drawn ? stats.ms / stats.drawn : 0 }); },
    _resetStats() { stats.frames = 0; stats.drawn = 0; stats.ms = 0; stats.worst = 0; },
    _winT0() { return winT0; },
    _layout() { return L ? Object.assign({}, L) : null; },
    _scene() { return scene; },
    _internals: { drawIslandAnim, drawIslandStatic, drawSun, cloud, gull, islandBox: () => islandBox() }
  };
})(globalThis.SS = globalThis.SS || {});
