// Agent B: colour-vision-deficiency check and search for the 7 wax seal colours, as seen on cream envelopes.
// Method copied from Jarlight tools/b4-cvd.js (Machado, Oliveira & Fernandes 2009 matrices, severity 1.0, applied in
// linear sRGB; CIEDE2000). Extra rules for this game: every seal must stand well apart from the cream envelope
// (#FFFAF0) and the six bright seals from the ink outline under every vision type (the dark seal gets a light
// outline and a light emblem instead), and its emblem cut-out must contrast with the wax.
// Usage: node tools/b-cvd.js            -> report for SS.SEALS (seals.js)
//        node tools/b-cvd.js --search   -> search (env START=7 hexes, ITERS, SEED)
'use strict';
const OKABE = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#D55E00', '#CC79A7', '#F2F2F2'];
const CREAM = '#FFFAF0', INK = '#0B1D4D';
const M = {
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
};
const KINDS = [['normal', null], ['deutan', M.deutan], ['protan', M.protan], ['tritan', M.tritan]];
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const toLin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
function sim(rgb, m) { const l = rgb.map(toLin); if (!m) return l; return m.map(r => Math.min(1, Math.max(0, r[0] * l[0] + r[1] * l[1] + r[2] * l[2]))); }
function lab(lin) {
  const X = 0.4124564 * lin[0] + 0.3575761 * lin[1] + 0.1804375 * lin[2];
  const Y = 0.2126729 * lin[0] + 0.7151522 * lin[1] + 0.0721750 * lin[2];
  const Z = 0.0193339 * lin[0] + 0.1191920 * lin[1] + 0.9503041 * lin[2];
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const fx = f(X / 0.95047), fy = f(Y), fz = f(Z / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function de2000(a, b) {
  const [L1, a1, b1] = a, [L2, a2, b2] = b, rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7))));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (x, y) => { if (x === 0 && y === 0) return 0; let v = Math.atan2(y, x) / rad; return v < 0 ? v + 360 : v; };
  const h1p = h(a1p, b1), h2p = h(a2p, b2);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0; if (C1p * C2p) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * rad / 2);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p; if (C1p * C2p) { if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360; hbp /= 2; }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.20 * Math.cos((4 * hbp - 63) * rad);
  const dTh = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Rc = 2 * Math.sqrt(Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)));
  const Sl = 1 + 0.015 * Math.pow(Lbp - 50, 2) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T, Rt = -Math.sin(2 * dTh * rad) * Rc;
  return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh));
}
const minOf = a => Math.min.apply(null, a);
function labsOf(set, m) { return set.map(h => lab(sim(hex2rgb(h), m))); }
function pairs(set) {
  const out = {};
  for (const [k, m] of KINDS) { const L = labsOf(set, m); out[k] = []; for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) out[k].push({ i, j, d: de2000(L[i], L[j]) }); }
  return out;
}
function vsRef(set, ref) {
  const out = {};
  for (const [k, m] of KINDS) { const L = labsOf(set, m), R = lab(sim(hex2rgb(ref), m)); out[k] = L.map(l => de2000(l, R)); }
  return out;
}
const OK_MIN = (() => { const p = pairs(OKABE), o = {}; for (const [k] of KINDS) o[k] = minOf(p[k].map(x => x.d)); return o; })();
const CREAM_MIN = 30, INK_MIN = 12;   // dE00 a seal must keep from the envelope cream / the ink outline, every vision type
function check(set, margin) {
  margin = margin || 0;
  const p = pairs(set), c = vsRef(set, CREAM), n = vsRef(set, INK);
  let worst = Infinity;
  for (const [k] of KINDS) {
    worst = Math.min(worst, minOf(p[k].map(x => x.d)) - OK_MIN[k] - margin, minOf(c[k]) - CREAM_MIN, minOf(n[k].slice(0, 6)) - INK_MIN);
  }
  return worst;  // >= 0 passes
}
function report(set, names) {
  names = names || set.map((_, i) => 'c' + i);
  const p = pairs(set), c = vsRef(set, CREAM), n = vsRef(set, INK);
  console.log('set: ' + set.map((h, i) => names[i] + ' ' + h).join(', '));
  let pass = true;
  for (const [k] of KINDS) {
    const close = p[k].slice().sort((a, b) => a.d - b.d)[0];
    const okp = close.d >= OK_MIN[k], okc = minOf(c[k]) >= CREAM_MIN, okn = minOf(n[k].slice(0, 6)) >= INK_MIN;
    pass = pass && okp && okc && okn;
    console.log('  ' + k.padEnd(7) + ' closest pair ' + names[close.i] + '/' + names[close.j] + ' dE00 ' + close.d.toFixed(2) +
      ' (Okabe-Ito closest ' + OK_MIN[k].toFixed(2) + ') ' + (okp ? 'ok' : 'FAIL') +
      ' | vs cream min ' + minOf(c[k]).toFixed(1) + (okc ? ' ok' : ' FAIL') + ' | vs ink min (bright 6) ' + minOf(n[k].slice(0, 6)).toFixed(1) + (okn ? ' ok' : ' FAIL'));
  }
  console.log(pass ? 'PASS: under normal vision, deuteranopia, protanopia and tritanopia every seal pair is at least as far apart as the closest Okabe-Ito pair, and every seal stands apart from the cream envelope and the ink outline'
    : 'FAIL');
  return pass;
}
function hsv2hex(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function hex2hsv(hx) {
  const [r, g, b] = hex2rgb(hx), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, mx ? d / mx : 0, mx];
}
module.exports = { report, check, pairs, OKABE, hex2hsv, hsv2hex };
if (require.main === module) {
  if (process.argv.includes('--search')) {
    // keep each colour in its family (hue window around the start), maximise vividness (s * v^2) for the 6 bright
    // seals and depth for the dark one, subject to check() >= 0 (with a small safety margin).
    const start = (process.env.START || '#FF9800,#00CEFF,#00B280,#7A3CFF,#EE4100,#FF00B8,#1B2A8A').split(',');
    const base = start.map(hex2hsv), HW = +(process.env.HW || 16), MARGIN = +(process.env.MARGIN || 1.0);
    let seed = +(process.env.SEED || 7); const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const darkI = 6;
    const vivid = set => set.reduce((a, h, i) => { const [, s, v] = hex2hsv(h); return a + (i === darkI ? s * 0.6 : s * v * v); }, 0);
    const score = set => vivid(set) + 0.15 * Math.min(4, check(set, MARGIN));
    let cur = start.slice(), curOk = check(cur, MARGIN) >= 0, best = curOk ? score(cur) : -1e9;
    const its = +(process.env.ITERS || 60000);
    for (let it = 0; it < its; it++) {
      const i = (rnd() * 7) | 0, [h, s, v] = hex2hsv(cur[i]);
      const nh = Math.max(base[i][0] - HW, Math.min(base[i][0] + HW, h + (rnd() - 0.5) * 10));
      const ns = Math.min(1, Math.max(0.35, s + (rnd() - 0.4) * 0.1));
      const vmax = i === darkI ? 0.62 : 1, vmin = i === darkI ? 0.25 : 0.55;
      const nv = Math.min(vmax, Math.max(vmin, v + (rnd() - 0.45) * 0.1));
      const cand = cur.slice(); cand[i] = hsv2hex(nh, ns, nv);
      const c = check(cand, MARGIN);
      // first get feasible (maximise check), then maximise score while feasible
      if (!curOk) { if (c > check(cur, MARGIN)) { cur = cand; curOk = c >= 0; best = curOk ? score(cur) : -1e9; } continue; }
      if (c >= 0) { const sc = score(cand); if (sc > best) { cur = cand; best = sc; } }
    }
    report(cur, ['Amber', 'Sky', 'Meadow', 'Violet', 'Ember', 'Orchid', 'Dark']);
    console.log('  check margin', check(cur, 0).toFixed(2), 'vivid', vivid(cur).toFixed(3));
    console.log('START=' + cur.join(','));
  } else {
    globalThis.SS = {}; require('../seals.js');
    console.log('Okabe-Ito closest pair per vision type:', JSON.stringify(Object.fromEntries(Object.entries(OK_MIN).map(([k, v]) => [k, +v.toFixed(2)]))));
    const ok = report(SS.SEALS.map(s => s.hex.toUpperCase()), SS.SEALS.map(s => s.name));
    process.exitCode = ok ? 0 : 1;
  }
}
