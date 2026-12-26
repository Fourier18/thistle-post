// Agent B: Node checks. Seals shape + colour-blind pass, and every drawing helper runs on a bare mock 2D context
// (no DOM, no canvas) for every stationery entry and option, so other agents can call them on any context.
// Usage (from src/): node tools/b-test.js
'use strict';
globalThis.SS = {};
for (const f of ['core', 'seals', 'stationery', 'meta', 'render']) { try { require('../' + f + '.js'); } catch (e) { if (f === 'render' || f === 'seals') throw e; } }
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL ' + msg); } };
// ---- seals
ok(Array.isArray(SS.SEALS) && SS.SEALS.length === 7, '7 seals');
ok(new Set(SS.SEALS.map(s => s.emblem)).size === 7, '7 distinct emblems');
ok(SS.SEALS.every((s, i) => s.id === i && /^#[0-9A-F]{6}$/i.test(s.hex) && s.name.length <= 8), 'seal ids, hexes, short names');
const cvd = require('./b-cvd.js');
ok(cvd.check(SS.SEALS.map(s => s.hex.toUpperCase()), 0) >= 0, 'colour-blind check passes');
// ---- mock context: records calls, validates numbers
function mockCtx() {
  const grad = { addColorStop(o, c) { if (!(o >= 0 && o <= 1)) throw new Error('bad stop ' + o); } };
  let calls = 0;
  const state = { globalAlpha: 1 };
  const fn = (name) => (...a) => {
    calls++;
    for (const v of a) if (typeof v === 'number' && !isFinite(v)) throw new Error(name + ' got ' + v);
    if ((name === 'arc' || name === 'ellipse') && (a[2] < 0 || (name === 'ellipse' && a[3] < 0))) throw new Error(name + ' negative radius');
    if (name.startsWith('create')) return grad;
    if (name === 'measureText') return { width: 10 };
    if (name === 'getImageData') return { data: [] };
    return undefined;
  };
  return new Proxy(state, {
    get(t, k) { if (k in t) return t[k]; if (k === '__calls') return calls; return fn(String(k)); },
    set(t, k, v) { if (k === 'globalAlpha' && !(v >= 0 && v <= 1)) throw new Error('alpha ' + v); t[k] = v; return true; }
  });
}
const R = SS.render;
const run = (label, f) => { const c = mockCtx(); try { f(c); ok(c.__calls > 5, label + ' draws something'); } catch (e) { ok(false, label + ': ' + e.message); } };
for (let k = 0; k < 7; k++) run('seal ' + k, c => R.drawSeal(c, 50, 50, 20, k, null));
const ST = SS.STATIONERY || [];
ok(ST.length > 0, 'stationery loaded');
for (const e of ST) {
  if (e.kind === 'wax') { run('wax ' + e.name, c => R.drawSeal(c, 50, 50, 18, e, 'heart')); run('wax cracked ' + e.name, c => R.drawSeal(c, 50, 50, 18, e, 'star', { crack: 0.7 })); }
  if (e.kind === 'emblem') run('emblem ' + e.name, c => R.drawSeal(c, 50, 50, 18, 4, e, { initial: 'J' }));
  if (e.kind === 'stamp') { run('stamp ' + e.name, c => R.drawStamp(c, 0, 0, 40, 48, e)); run('stamp look ' + e.name, c => R.drawStamp(c, 0, 0, 12, 15, e.look)); }
  if (e.kind === 'paper') run('paper ' + e.name, c => R.drawPaper(c, 0, 0, 200, 260, e));
  if (e.kind === 'envelope' || e.kind === 'liner') {
    const d = SS.stationery.defaults(); d[e.kind] = e;
    for (const o of [{}, { back: true }, { open: 0.3 }, { open: 1, peek: 0.5 }, { crack: 0.5 }]) run(e.kind + ' ' + e.name + ' ' + JSON.stringify(o), c => R.drawEnvelope(c, 0, 0, 140, 100, d, o));
  }
}
run('envelope null deco', c => R.drawEnvelope(c, 0, 0, 56, 40, null, {}));
run('envelope tiny', c => R.drawEnvelope(c, 0, 0, 20, 14, null, { back: true }));
run('seal by name initial', c => R.drawSeal(c, 10, 10, 8, '#7B2CBF', 'initial:Q'));
for (const m of ['happy', 'calm', 'worried', 'panic', 'cheer']) { run('thistle head ' + m, c => R.drawThistle(c, 50, 50, 60, m, { headOnly: true })); run('thistle body ' + m, c => R.drawThistle(c, 50, 50, 80, m, { walk: 0.4 })); }
for (let p = 0; p < 5; p++) for (let s = 0; s <= 3; s++) run('postcard ' + p + '/' + s, c => R.drawPostcard(c, 300, 200, { place: p, step: s }));
run('island postcard', c => R.drawIslandPostcard(c, 1080, 1080, [3, 2, 1, 0, 3]));
run('island postcard wide', c => R.drawIslandPostcard(c, 1200, 630, null));
// API surface from the contract
for (const k of ['init', 'setInsets', 'setReducedMotion', 'setScene', 'setLevel', 'update', 'setGauge', 'setTide', 'showHand', 'wiggle', 'celebrateWin', 'failShow', 'onLetterTap', 'letterAt', 'letterRect', 'setIsland', 'celebrateDelivery',
  'drawEnvelope', 'drawPaper', 'drawSeal', 'drawStamp', 'drawPostcard', 'drawIslandPostcard', 'drawThistle']) ok(typeof R[k] === 'function', 'SS.render.' + k);
console.log((fails ? 'FAIL ' : 'PASS ') + (checks - fails) + '/' + checks + ' checks');
process.exitCode = fails ? 1 : 0;
