#!/usr/bin/env node
/* Level, Daily Postmark and sealed-letter puzzle generator (build agent A).
   Usage (from src/):
     node tools/gen-levels.js                 levels 1-45 + 40 letter puzzles -> levels.js, tools/a-level-stats.json, tools/level-report.md
     node tools/gen-levels.js --daily         400 Daily Postmarks -> daily.js, tools/a-daily-stats.json
     node tools/gen-levels.js --daily --from 0 --to 100 --out tools/a-daily-0.json   (one chunk; --merge joins chunks)
     node tools/gen-levels.js --quick         levels only, 60 bot plays, writes nothing
     node tools/gen-levels.js --late          levels 46-60 only (build 2, agent E): keeps the 45 records and the letter
                                              puzzles exactly, appends 15 records, updates a-level-stats.json and the report
       (--late --only 50 --quick: try one level, write nothing)
     Levels 46-60 as shipped came from a candidate pool instead (the dial walk rarely meets peak 5 and the band at once):
     node tools/gen-levels.js --pool-sample --seed 1 --count 3000 --out tools/e-pool-1.jl   (run 4 seeds in parallel)
     node tools/gen-levels.js --pool-pick     reads tools/e-pool-*.jl, rates the best candidates per level in full
                                              (200 plays, no-slip check), writes tools/e-late-<lv>.json; then
     node tools/gen-levels.js --late --merge  writes the 60 records, a-level-stats.json and the report

   Each candidate table comes from levels.js's deterministic builder (reverse construction from one winning
   order). It is accepted only if: the solver proves its perfect-play peak (the smallest satchel that wins,
   tried 3, 4, ... 7, each search capped at 2M nodes; undecided -> re-deal) is in the band; the honest bot
   (tools/bot.js: hidden letters unknown, slips, free Undo from level 16) wins inside the level's target over
   200 plays; and, from level 16 (not on demo levels), a bot with no slips wins no more than 98%.
   The dials are walked toward the target after every rated deal. Everything is seeded and reproducible. */
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = path.resolve(__dirname, '..');
require(path.join(SRC, 'core.js'));
require(path.join(SRC, 'rules.js'));
require(path.join(SRC, 'levels.js'));
const SS = globalThis.SS, R = SS.rules, LV = SS.levels;
const bot = require('./bot.js');

const argv = process.argv;
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const QUICK = argv.includes('--quick');
const PLAYS = QUICK ? 60 : 200;
const SHAPE = name => LV.SHAPES.indexOf(name);

// ------------------------------------------------------------------ helpers
// from (default 3): the first satchel size tried. With from > 3 a win at `from` means the peak is below the band
// ({peak: null, below: true}) and a proof at `from` that it can't be won also proves every smaller satchel can't.
function minPeak(def, maxNodes, from) {
  from = from || 3;
  const cmp = R._compile(def);
  const log = [];
  for (let cap = from; cap <= 7; cap++) {
    const eng = new R._Engine(cmp, null, cap);
    const t0 = Date.now();
    const r = R._search(cmp, eng, { maxNodes: maxNodes });
    log.push({ cap: cap, found: !!r.path, exhausted: r.exhausted, nodes: r.nodes, ms: Date.now() - t0 });
    if (r.path) return cap === from && from > 3 ? { peak: null, below: true, log: log } : { peak: cap, log: log };
    if (!r.exhausted) return { peak: null, log: log };
  }
  return { peak: null, log: log };
}
function replayWins(def) {
  let st = R.create(def);
  for (const id of def.solution) { const r = R.tap(st, id); if (!r) return false; st = r.state; }
  return st.won;
}
let rndFn = SS.util.rng(20261226);
const rnd = () => rndFn();
const pickInt = (lo, hi, r) => lo + Math.floor((r || rnd)() * (hi - lo + 1));
const mult3 = x => Math.round(x / 3) * 3;

// ------------------------------------------------------------------ level specs
// n letters, t types, L max letters on a cell, peak range, F range (free letters), P range (solution peak),
// win target [lo, hi], pieces fd / st (stacks) / ss (stack size) / tw (twine)
function spec(lv) {
  const sc = LV.schedule(lv);
  const base = { lv: lv, role: sc.role, band: sc.band, fd: [0, 0], st: [0, 0], ss: 2, tw: [0, 0] };
  const S = o => Object.assign(base, o);
  const f = (a, b) => [a, b];
  if (lv <= 3) {
    const nn = [9, 12, 12][lv - 1];
    return S({ n: [nn, nn], t: [2, 3, 3][lv - 1], L: [2, 2], peak: f(3, 3), F: f(3, 5), P: f(3, 3), win: f(1, 1), R: 10 });
  }
  const pieces = (o) => {
    if (lv >= 16) o.fd = lv === 16 ? f(4, 6) : lv <= 18 ? f(4, 7) : lv <= 30 ? f(3, 8) : f(4, 10);
    if (lv === 26 || lv === 36) o.fd = f(0, 0);
    if (lv >= 26) { o.st = lv === 26 ? f(3, 3) : lv <= 28 ? f(2, 3) : f(1, 3); o.ss = lv === 26 ? 3 : (lv % 2 ? 2 : 3); }
    if (lv === 36) o.st = f(0, 0);
    if (lv >= 36) o.tw = lv === 36 ? f(3, 3) : lv <= 38 ? f(3, 4) : f(2, 5);
    return o;
  };
  const role = sc.role;
  if (sc.band === 'easy') {
    const k = lv - 4;  // 0..11
    const n = mult3(24 + k * 1.9);
    const t = lv <= 10 ? 4 : 5;   // 3 seals can never fill a 7-slot satchel, so a losable level needs 4+
    const win = role === 'spike' ? f(0.85, 0.89) : role === 'breather' ? f(0.91, 0.95) : f(0.86, 0.95);
    return S(pieces({ n: [n, Math.min(45, n + 6)], t: t, L: f(2, 3), peak: f(3, 4), F: f(6, 14), P: f(3, 4), win: win }));
  }
  if (sc.band === 'normal') {
    const k = lv - 16; // 0..14
    const n = mult3(42 + k * 1.4);
    let t = lv <= 22 ? 5 : 6, win, nn = [n, Math.min(63, n + 6)];
    if (role === 'demo') { win = f(0.92, 1); nn = [42, 42]; t = 5; }
    else if (role === 'practice') win = f(0.84, 0.92);
    else if (role === 'spike') win = f(0.70, 0.76);
    else if (role === 'breather') { win = f(0.84, 0.90); nn = [42, 48]; }
    else win = f(0.74, 0.88);
    return S(pieces({ n: nn, t: t, L: f(3, 4), peak: f(4, 5), peakPref: role === 'spike' || lv === 29 ? f(5, 5) : null, F: f(4, 14), P: f(4, 5), win: win }));
  }
  if (lv >= 46) return S(lateSpec(lv, role, f));
  const k = lv - 31;   // 0..14
  const n = mult3(57 + k * 1.45);
  let t = lv <= 38 ? 6 : 7, win, nn = [n, Math.min(78, n + 6)];
  if (role === 'demo') { win = f(0.88, 0.98); nn = [57, 57]; t = 6; }
  else if (role === 'practice') win = f(0.76, 0.86);
  else if (role === 'spike') win = f(0.60, 0.66);
  else if (role === 'breather') { win = f(0.78, 0.85); t = 6; nn = [57, 63]; }
  else win = f(0.64, 0.82);
  const pref = role === 'spike' ? f(5, 6) : (lv === 33 || lv === 39 || lv === 43) ? f(5, 5) : null;
  return S(pieces({ n: nn, t: t, L: f(4, 5), peak: f(4, 6), peakPref: pref, F: f(4, 16), P: f(4, 6), win: win }));
}
// Levels 46-60 (build 2, agent E): 66-90 letters, 7 seals, 4-6 layers, perfect-play peak 5-6 (6 tried first on the
// spikes, else 5), bot 55-80%, every piece in play plus the gull. 46 = the gull's demo (easier, fewer pieces, hand),
// 47-48 practice; spikes 50, 55, 60 at the bottom of the band, breathers 51, 56 near the top; no level under 50%.
function lateSpec(lv, role, f) {
  // letters per level (a spike every 5, then a breather); tools/e-explore2.js showed peak-5 tables with a bot in
  // range come from few free letters (4-7), high interleave (q 8-9) and tall cells (L 5-6); past ~84 letters the
  // bot's win rate falls below the band, so the generator steps n down by 3 when a level finds no table.
  // (the pool held almost nothing above 81 letters with a bot in the band, so the ramp tops out at 81)
  const N = { 46: 66, 47: 66, 48: 69, 49: 69, 50: 72, 51: 66, 52: 72, 53: 75, 54: 75, 55: 78, 56: 72, 57: 75, 58: 78, 59: 78, 60: 81 };
  const n = N[lv];
  const o = { n: [n, n], t: 7, L: f(5, 6), peak: f(5, 6), P: f(5, 6), F: f(4, 8), q: f(7, 9),
    fd: f(3, 8), st: f(1, 3), ss: lv % 2 ? 2 : 3, tw: f(2, 5), peakPref: null, peakFrom: true, layersMin: 4,
    shapes: SHAPE_ORDER.filter((x, i) => i % 3 === lv % 3) };   // neighbours never share a shape (dial walk; the pool pick only avoids the last two)
  if (role === 'demo') { o.win = f(0.80, 0.92); o.fd = f(0, 5); o.st = f(0, 2); o.tw = f(0, 3); o.peak = f(5, 5); o.F = f(5, 8); }
  else if (role === 'practice') { o.win = f(0.72, 0.80); o.tw = f(2, 3); }
  else if (role === 'spike') { o.win = f(0.55, 0.61); o.peakPref = f(6, 6); }
  else if (role === 'breather') { o.win = f(0.74, 0.80); }
  else o.win = f(0.60, 0.78);
  return o;
}
function dailySpec(i) {
  const r = SS.util.rng(777000 + i);
  const t = 4 + Math.floor(r() * 3);                   // 4-6
  const n = mult3(42 + r() * 18);                     // 42-60
  return {
    lv: 'daily ' + i, role: 'daily', band: 'daily', n: [n, n], t: t, L: [3, 4], peak: [4, 5], F: [4, 12], P: [4, 5],
    win: [0.70, 0.90], fd: r() < 0.6 ? [2, 6] : [0, 0], st: r() < 0.35 ? [1, 2] : [0, 0], ss: r() < 0.5 ? 2 : 3, tw: [0, 0],
    noslipMax: 0.98
  };
}
function letterSpec() {
  return { lv: 'letter', role: 'letter', band: 'letter', n: [12, 18], t: 3, L: [2, 2], peak: [3, 3], F: [3, 6], P: [3, 3], win: [1, 1], fd: [0, 0], st: [0, 0], ss: 2, tw: [0, 0], R: 10 };
}
function rowsFor(n) { return n <= 18 ? 10 : n <= 30 ? 12 : n <= 45 ? 14 : 16; }

const SHAPE_ORDER = ['heap', 'fan', 'trays', 'heart', 'diamond', 'pyramid', 'arch', 'ring', 'cross', 'wave',
  'hourglass', 'butterfly', 'columns', 'shelves', 'crown'];

// ------------------------------------------------------------------ search one table
function generate(sp, opts) {
  opts = opts || {};
  const recent = opts.recent || [];
  const maxTries = opts.maxTries || 400;
  let D = opts.D0 == null ? 0.5 : opts.D0, step = 0.18;
  const tried = { built: 0, rated: 0, peakMiss: 0, noslip: 0, undecided: 0 };
  let shapes = SHAPE_ORDER.filter(s => recent.indexOf(s) < 0);
  if (sp.shapes) shapes = sp.shapes;
  let best = null;
  for (let a = 0; a < maxTries; a++) {
    const Fr = sp.F, Pr = sp.P;
    const Dj = Math.min(1, Math.max(0, D + (rnd() - 0.5) * 0.12));
    const F = Math.round(Fr[1] - Dj * (Fr[1] - Fr[0]));
    const pp = (sp.peakPref && a < maxTries * 0.35) ? sp.peakPref : Pr;
    const P = Math.max(pp[0], Math.min(pp[1] + 1, Pr[0] + Math.round(Dj * (Pr[1] - Pr[0])) + (sp.peakPref && a < maxTries * 0.35 ? 1 : 0)));
    const q = sp.q ? sp.q[0] + Math.round(Dj * (sp.q[1] - sp.q[0])) : Math.min(9, 3 + Math.round(Dj * 6));
    const n = sp.n[0] + 3 * pickInt(0, (sp.n[1] - sp.n[0]) / 3);
    const L = pickInt(sp.L[0], sp.L[1]);
    const p = {
      seed: pickInt(1, 2e9), shape: SHAPE(shapes[pickInt(0, shapes.length - 1)]), R: sp.R || rowsFor(n), n: n, t: sp.t,
      L: L, P: P, q: q, F: F, fd: pickInt(sp.fd[0], sp.fd[1]), st: pickInt(sp.st[0], sp.st[1]), ss: sp.ss, tw: pickInt(sp.tw[0], sp.tw[1])
    };
    const def = LV.build(p);
    if (!def) continue;
    tried.built++;
    if (sp.role === 'tutorial' || sp.role === 'letter') { if (def.layers !== 2) continue; }
    else if (def.layers < (sp.layersMin || sp.L[0])) continue;
    def.cap = 7;
    if (typeof sp.lv === 'number' && sp.lv >= LV.GULL_FROM) { def.gull = true; def.seed = p.seed; }   // as finishLevel ships it
    const undo = typeof sp.lv === 'number' ? sp.lv >= 16 : true;
    // quick rating first
    const quick = bot.rate(def, { plays: 50, seed: p.seed, undo: undo });
    const lo = sp.win[0], hi = sp.win[1];
    if (quick.win > hi + 0.12) { D = Math.min(1, D + step * 0.5); continue; }
    if (quick.win < lo - 0.12) { D = Math.max(0, D - step * 0.5); continue; }
    const full = bot.rate(def, { plays: PLAYS, seed: p.seed ^ 0x5bd1e995, undo: undo });
    tried.rated++;
    if (full.win > hi + 1e-9) { D = Math.min(1, D + step * 0.3); continue; }
    if (full.win < lo - 1e-9) { D = Math.max(0, D - step * 0.3); continue; }
    const noslipMax = sp.noslipMax || 0.98;
    let noslip = null;
    if ((typeof sp.lv === 'number' && sp.lv >= 16 && sp.role !== 'demo') || sp.role === 'daily') {
      noslip = bot.rate(def, { plays: 100, seed: p.seed ^ 0x1234567, slip: 0 });
      if (noslip.win > noslipMax) { tried.noslip++; D = Math.min(1, D + step * 0.2); continue; }
    }
    const pr = (sp.peakPref && a < maxTries * 0.35) ? sp.peakPref : sp.peak;
    const mp = minPeak(def, 2000000, sp.peakFrom && pr[0] >= 5 ? pr[0] - 1 : 3);   // 46-60: skip the costly small-satchel proofs
    if (mp.below) { tried.peakMiss++; D = Math.min(1, D + step * 0.2); continue; }
    if (mp.peak == null) { tried.undecided++; continue; }
    if (mp.peak < pr[0] || mp.peak > pr[1]) { tried.peakMiss++; if (mp.peak < pr[0]) D = Math.min(1, D + step * 0.2); else D = Math.max(0, D - step * 0.2); continue; }
    p.peak = mp.peak;
    p.chk = LV.checksum(def);
    const rec = LV.encodeRec(p);
    const back = LV.fromRec(rec);
    if (!back || !back.chkOk || !replayWins(back)) throw new Error('record does not rebuild: ' + rec);
    best = { rec: rec, p: p, def: def, bot: full, noslip: noslip, peakLog: mp.log, tries: a + 1, tried: tried };
    break;
  }
  if (!best && opts.verbose !== false) console.log('  no table for', sp.lv, JSON.stringify(tried), 'D', D.toFixed(2));
  return best;
}

// ------------------------------------------------------------------ write helpers
function replaceBlock(file, tag, arrName, items, perLine) {
  const f = path.join(SRC, file);
  let s = fs.readFileSync(f, 'utf8');
  const a = s.indexOf('/*' + tag + '*/'), b = s.indexOf('/*END ' + tag + '*/');
  if (a < 0 || b < 0) throw new Error('markers missing in ' + file);
  const lines = [];
  for (let i = 0; i < items.length; i += perLine) lines.push('    ' + items.slice(i, i + perLine).map(x => JSON.stringify(x)).join(','));
  const body = '/*' + tag + '*/\n  const ' + arrName + ' = [\n' + lines.join(',\n') + '\n  ];\n  ';
  s = s.slice(0, a) + body + s.slice(b);
  fs.writeFileSync(f, s);
}

function levelsMain() {
  const t0 = Date.now();
  const out = [], stats = [];
  const recent = [];
  for (let lv = 1; lv <= 45; lv++) {
    const sp = spec(lv);
    let g = generate(sp, { recent: recent.slice(-3), maxTries: 1200 });
    if (!g && sp.peakPref) { sp.peakPref = null; g = generate(sp, { recent: recent.slice(-3), maxTries: 1200 }); }
    if (!g) throw new Error('level ' + lv + ': no table found');
    recent.push(g.def.shape);
    out.push(g.rec);
    stats.push(levelStats(lv, sp, g));
  }
  // 46-60: the shipped picks (tools/e-late-<lv>.json from --pool-pick) when present, else the dial walk
  if (fs.existsSync(path.join(__dirname, 'e-late-' + LATE_FROM + '.json'))) {
    for (let lv = LATE_FROM; lv <= LATE_TO; lv++) { const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'e-late-' + lv + '.json'), 'utf8')); out[lv - 1] = j.rec; stats[lv - 1] = j.stats; }
  } else lateLevels(out, stats);
  // letter puzzles
  const letters = [], lstats = [];
  const lsp = letterSpec();
  for (let i = 0; i < 40; i++) {
    const g = generate(lsp, { maxTries: 300, D0: 0.3 });
    if (!g) throw new Error('letter puzzle ' + i);
    letters.push(g.rec);
    lstats.push({ i: i, letters: g.def.letters.length, layers: g.def.layers, peak: g.p.peak, bot: g.bot.win, shape: g.def.shape });
  }
  console.log('letter puzzles: 40, letters', Math.min(...lstats.map(x => x.letters)) + '-' + Math.max(...lstats.map(x => x.letters)),
    'bot min', Math.min(...lstats.map(x => x.bot)));
  if (QUICK) { console.log('quick run: nothing written', ((Date.now() - t0) / 1000).toFixed(1) + 's'); return; }
  replaceBlock('levels.js', 'LEVELS', 'LEVELS', out, 3);
  replaceBlock('levels.js', 'LETTERS', 'LETTERS', letters, 5);
  fs.writeFileSync(path.join(__dirname, 'a-level-stats.json'), JSON.stringify({ levels: stats, letters: lstats }, null, 1));
  writeReport(stats, lstats);
  console.log('done in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

function levelStats(lv, sp, g) {
    const def = LV.finishLevel(lv, LV.fromRec(g.rec));
    const st = {
      level: lv, band: sp.band, role: sp.role, intro: def.intro, shape: def.shape, letters: def.letters.length, types: def.types,
      layers: def.layers, maxZ: Math.max(...def.letters.map(l => l.z)), freeAtStart: new R._Engine(R._compile(def), null, 7).freeList().length,
      peak: g.p.peak, F: g.p.F, P: g.p.P, q: g.p.q,
      faceDown: def.letters.filter(l => l.hidden).length - (g.p.st * (g.p.ss - 1)), stacks: g.p.st, stackSize: g.p.ss, twine: g.p.tw,
      hidden: def.letters.filter(l => l.hidden).length,
      bot: g.bot.win, botMedianTaps: g.bot.medianTaps, noslip: g.noslip ? g.noslip.win : null,
      target: sp.win, tide: def.tide, humanTime: +R.humanTime(def).toFixed(1), peakLog: g.peakLog, tries: g.tries, rec: g.rec,
      gull: !!def.gull, botMedianShoos: g.bot.medianShoos == null ? null : g.bot.medianShoos, hand: def.hand ? def.hand.length : 0, ms: g.ms || null
    };
    console.log('L' + lv, sp.role.padEnd(9), def.shape.padEnd(9), 'n' + st.letters, 't' + st.types, 'layers' + st.layers,
      'free' + st.freeAtStart, 'peak' + st.peak, 'bot ' + st.bot.toFixed(3), 'noslip ' + (st.noslip == null ? '-' : st.noslip.toFixed(2)),
      'tide ' + def.tide.kind + (def.tide.target ? ' ' + def.tide.target + '/' + def.tide.limit : ''), 'tries ' + g.tries,
      g.ms ? (g.ms / 1000).toFixed(1) + 's' : '');
    return st;
}

// Levels 46-60: each level from its own seeded stream (independent and reproducible), appended after 1-45.
const LATE_FROM = 46, LATE_TO = 60;
function lateOne(lv) {
  const sp = spec(lv);
  const t1 = Date.now();
  const save = rndFn; rndFn = SS.util.rng(460000 + lv * 7919);
  try {
    let g = null;
    const tries = +arg('--tries', 1500);
    for (let drop = 0; drop <= 2 && !g; drop++) {
      if (drop) { sp.n = [sp.n[0] - 3, sp.n[1] - 3]; console.log('  L' + lv + ': no table, trying ' + sp.n[0] + ' letters'); }
      g = generate(sp, { maxTries: tries, D0: 0.6 });
      if (!g && sp.peakPref) { sp.peakPref = null; g = generate(sp, { maxTries: tries, D0: 0.6 }); }
    }
    if (!g) throw new Error('level ' + lv + ': no table found');
    g.ms = Date.now() - t1;
    return { sp: sp, g: g };
  } finally { rndFn = save; }
}
function lateLevels(out, stats) {
  const only = +arg('--only', 0);
  for (let lv = LATE_FROM; lv <= LATE_TO; lv++) {
    if (only && lv !== only) continue;
    const r = lateOne(lv);
    out[lv - 1] = r.g.rec;
    stats[lv - 1] = levelStats(lv, r.sp, r.g);
    if (only && arg('--out', null)) fs.writeFileSync(path.join(SRC, arg('--out')), JSON.stringify({ lv: lv, rec: r.g.rec, stats: stats[lv - 1] }));
  }
}
function lateMain() {
  const t0 = Date.now();
  const out = LV._records.levels.slice(0, 45);
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, 'a-level-stats.json'), 'utf8'));
  const stats = old.levels.slice(0, 45);
  if (argv.includes('--merge')) {   // join the e-late-<lv>.json files written by parallel --only runs
    for (let lv = LATE_FROM; lv <= LATE_TO; lv++) {
      const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'e-late-' + lv + '.json'), 'utf8'));
      out[lv - 1] = j.rec; stats[lv - 1] = j.stats;
    }
  } else lateLevels(out, stats);
  if (QUICK || arg('--only', 0)) { console.log('trial run: nothing written', ((Date.now() - t0) / 1000).toFixed(1) + 's'); return; }
  if (out.length !== 60 || out.some(x => !x)) throw new Error('late levels incomplete');
  replaceBlock('levels.js', 'LEVELS', 'LEVELS', out, 3);
  fs.writeFileSync(path.join(__dirname, 'a-level-stats.json'), JSON.stringify({ levels: stats, letters: old.letters }, null, 1));
  writeReport(stats, old.letters);
  console.log('done in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
}

function writeReport(stats, lstats) {
  const pct = x => (x * 100).toFixed(1) + '%';
  const L = [];
  L.push('# Level report (generated by tools/gen-levels.js)');
  L.push('');
  L.push('Bot: tools/bot.js, 200 plays per level, slip chance ' + bot.SLIP + ' per tap, face-down and parcel-stack seals unknown until they come free, one free Undo used on its first slip from level 16. "No slips" = 100 plays of the same bot with no slips (re-dealt above 98% from level 16, demo levels exempt).');
  L.push('Peak = perfect-play satchel peak proved by the solver (smallest satchel that wins). Free = letters free at the start. Layers = most letters stacked on one cell. Tide in seconds from the human time model (target / limit).');
  L.push('');
  L.push('From level 46 the gull lands on one free letter after every 10th letter tap made while it is away (a tap on it shoos it; no slot used). The bot plays as if it weren\'t there and spends one tap shooing it when the letter it wants is under it, so Median taps from 46 include its shoo taps (Shoos = median shoo taps in won plays) and the gull never changes a bot or solver result. Tide limits from 46 add 0.8 s per possible shoo (one per 10 letters) to the human time model.');
  L.push('');
  L.push('| Lv | Role | Shape | Letters | Types | Layers | Free | Peak | Face-down | Stacks | Twine | Bot win | No slips | Target | Median taps | Tide | Shoos |');
  L.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const s of stats) {
    const tide = s.tide.kind === 'none' ? 'none' : s.tide.kind === 'bonus' ? 'bonus ' + s.tide.target : 'limit ' + s.tide.target + ' / ' + s.tide.limit;
    L.push('| ' + [s.level, s.role + (s.intro ? ' (' + s.intro + ')' : ''), s.shape, s.letters, s.types, s.layers, s.freeAtStart, s.peak,
      s.faceDown, s.stacks ? s.stacks + 'x' + s.stackSize : 0, s.twine, pct(s.bot), s.noslip == null ? '-' : pct(s.noslip),
      pct(s.target[0]) + '-' + pct(s.target[1]), s.botMedianTaps, tide, s.gull ? s.botMedianShoos : '-'].join(' | ') + ' |');
  }
  L.push('');
  L.push('## Bands achieved');
  L.push('');
  L.push('| Levels | Letters | Types | Layers | Peak | Bot win (all) | Bot win (without the new-piece demos) | Plan target |');
  L.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  const bands = [['1-3', 1, 3, '100%'], ['4-15', 4, 15, '85-95%'], ['16-30', 16, 30, '70-90%'], ['31-45', 31, 45, '60-85%'], ['46-60', 46, 60, '55-80%']];
  const rng2 = (a, k) => { const v = a.map(x => x[k]); return Math.min(...v) + '-' + Math.max(...v); };
  for (const [name, a, b, target] of bands) {
    const ss = stats.filter(s => s.level >= a && s.level <= b);
    if (!ss.length) continue;
    const w = ss.map(s => s.bot), w2 = ss.filter(s => s.role !== 'demo').map(s => s.bot);
    L.push('| ' + [name, rng2(ss, 'letters'), rng2(ss, 'types'), rng2(ss, 'layers'), rng2(ss, 'peak'), pct(Math.min(...w)) + '-' + pct(Math.max(...w)),
      pct(Math.min(...w2)) + '-' + pct(Math.max(...w2)), target].join(' | ') + ' |');
  }
  L.push('');
  L.push('Per role targets: spikes sit at the bottom of their band, breathers near the top; new-piece demos (16, 26, 36, 46) are deliberately easier than their band (92-100%, 92-100%, 88-98%, 80-92%); practice levels are in the upper half. Level 4-15 use 4-5 seals because 3 seals can never fill a 7-slot satchel (no fail possible). Levels 46-60: spikes 50, 55, 60 (55-61%), breathers 51, 56 (74-80%), core 60-78%, practice 47-48 72-80%; peak 6 was tried first on the spikes, else 5.');
  L.push('');
  if (stats.length > 45) {
    L.push('Levels 46-60 (build 2) came from a pool of about 680 candidate tables (tools/gen-levels.js --pool-sample, 4 seeds in parallel, then --pool-pick): the walk over the dials used for 1-45 almost never met a proved peak of 5 and the bot band at once. Peak-5 tables with the bot in range need few free letters (4-7), a high interleave and tall cells; above about 81 letters the bot fell under 50% on nearly every table, so the ramp tops out at 78 letters (60 asked for 81 and stepped down). Peak 6 was tried first on the spikes: 8 of the pool\'s tables proved peak 6, none with the bot above 50%, so every level from 46 is peak 5. The peak is proved from a satchel of 4 up (4 exhausted, 5 wins), which also rules out 3.');
    L.push('');
  }
  L.push('## Sealed-letter puzzles');
  L.push('');
  L.push('40 puzzles: ' + rng2(lstats, 'letters') + ' letters, 3 seals, ' + rng2(lstats, 'layers') + ' layers, peak ' + rng2(lstats, 'peak') +
    ', bot win ' + pct(Math.min(...lstats.map(x => x.bot))) + ' minimum (3 seals in a 7-slot satchel cannot fail). The last bundle is recoloured to the letter\'s wax at load.');
  L.push('');
  try {
    const ds = JSON.parse(fs.readFileSync(path.join(__dirname, 'a-daily-stats.json'), 'utf8'));
    const v = k => ds.map(x => x[k]);
    const peaks = {}; for (const x of ds) peaks[x.peak] = (peaks[x.peak] || 0) + 1;
    const bw = v('bot').slice().sort((a, b) => a - b);
    L.push('## Daily Postmarks');
    L.push('');
    L.push(ds.length + ' tables from 2026-12-26: ' + Math.min(...v('letters')) + '-' + Math.max(...v('letters')) + ' letters, ' + Math.min(...v('types')) + '-' + Math.max(...v('types')) +
      ' seals, ' + Math.min(...v('layers')) + '-' + Math.max(...v('layers')) + ' layers, peak ' + Object.keys(peaks).map(k => k + ' (' + peaks[k] + ' days)').join(', ') +
      ', bot win ' + pct(bw[0]) + '-' + pct(bw[bw.length - 1]) + ' (median ' + pct(bw[Math.floor(bw.length / 2)]) + '), no tide, no twine; face-down letters on about 60% of days and parcel stacks on about 35%.');
    L.push('');
  } catch (e) { /* dailies not generated yet */ }
  L.push('## Solver work per level (cap: found / proved impossible, nodes, ms)');
  L.push('');
  for (const s of stats) L.push('- L' + s.level + ': ' + s.peakLog.map(x => x.cap + (x.found ? ' found ' : ' none ') + x.nodes + ' nodes ' + x.ms + ' ms').join('; '));
  fs.writeFileSync(path.join(__dirname, 'level-report.md'), L.join('\n') + '\n');
}

function dailyMain() {
  const t0 = Date.now();
  if (argv.includes('--merge')) {
    const files = fs.readdirSync(__dirname).filter(f => /^a-daily-\d+\.json$/.test(f));
    let all = [];
    for (const f of files) all = all.concat(JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')));
    all.sort((a, b) => a.i - b.i);
    if (all.length !== 400 || all.some((x, k) => x.i !== k)) throw new Error('daily chunks incomplete: ' + all.length);
    replaceBlock('daily.js', 'DAILY', 'D', all.map(x => x.rec), 4);
    fs.writeFileSync(path.join(__dirname, 'a-daily-stats.json'), JSON.stringify(all.map(x => Object.assign({}, x, { rec: undefined }))));
    const w = all.map(x => x.bot), pk = all.map(x => x.peak), n = all.map(x => x.letters);
    console.log('merged 400 dailies; bot', Math.min(...w), Math.max(...w), 'peak', Math.min(...pk), Math.max(...pk), 'letters', Math.min(...n), Math.max(...n));
    return;
  }
  const from = +arg('--from', 0), to = +arg('--to', 400);
  const outFile = arg('--out', null);
  const res = [];
  for (let i = from; i < to; i++) {
    const sp = dailySpec(i);
    // per-day seeded search so chunks are independent and reproducible
    const g = generateSeeded(sp, 990000 + i);
    if (!g) throw new Error('daily ' + i);
    res.push({ i: i, rec: g.rec, letters: g.def.letters.length, types: g.def.types, layers: g.def.layers, peak: g.p.peak, bot: g.bot.win, noslip: g.noslip && g.noslip.win, shape: g.def.shape });
    if ((i - from) % 20 === 0) console.log('daily', i, g.def.shape, 'n' + g.def.letters.length, 'peak' + g.p.peak, 'bot', g.bot.win, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  if (outFile) { fs.writeFileSync(path.join(SRC, outFile), JSON.stringify(res)); return; }
  replaceBlock('daily.js', 'DAILY', 'D', res.map(x => x.rec), 4);
  fs.writeFileSync(path.join(__dirname, 'a-daily-stats.json'), JSON.stringify(res));
}
function generateSeeded(sp, seed) {
  const save = rndFn; rndFn = SS.util.rng(seed);   // per-item stream: chunks are independent and reproducible
  try { return generate(sp, { maxTries: 600 }); } finally { rndFn = save; }
}
// ------------------------------------------------------------------ levels 46-60 from a candidate pool (agent E)
// Sampling the productive region found by tools/e-explore2.js (few free letters, high interleave, tall cells) and
// proving each table's peak from a satchel of 4 up; every kept line is a rebuildable record with its quick rating.
function poolSample() {
  const seed = +arg('--seed', 1), count = +arg('--count', 1000), outFile = path.join(SRC, arg('--out', 'tools/e-pool-' + seed + '.jl'));
  const r = SS.util.rng(seed * 2654435761 >>> 0);
  const pick = (a, b) => a + Math.floor(r() * (b - a + 1));
  const fd = fs.openSync(outFile, 'a');
  let kept = 0;
  for (let k = 0; k < count; k++) {
    const p = { seed: pick(1, 2e9), shape: pick(0, 14), R: 16, n: 3 * pick(+arg('--nlo', 66) / 3, +arg('--nhi', 87) / 3), t: 7, L: pick(5, 6), P: pick(5, 6), q: pick(7, 9),
      F: pick(4, 7), fd: pick(0, 8), st: pick(0, 3), ss: pick(2, 3), tw: pick(0, 5) };
    const def = LV.build(p);
    if (!def || def.layers < 4) continue;
    def.cap = 7; def.gull = true; def.seed = p.seed;
    const quick = bot.rate(def, { plays: 60, seed: p.seed, undo: true });
    if (quick.win < 0.45 || quick.win > 0.97) continue;
    const mp = minPeak(def, 2000000, 4);
    if (mp.peak == null) continue;
    p.peak = mp.peak; p.chk = LV.checksum(def);
    fs.writeSync(fd, JSON.stringify({ rec: LV.encodeRec(p), n: p.n, shape: def.shape, layers: def.layers, quick: quick.win, peak: mp.peak, log: mp.log }) + '\n');
    kept++;
  }
  console.log('pool seed', seed, 'kept', kept, 'of', count);
}
// the level's piece dials (face-down, parcel stacks, twine) as ranges: every piece is in play from 47, fewer on the demo
const piecesFit = (sp, p) => p.fd >= sp.fd[0] && p.fd <= sp.fd[1] && p.st >= sp.st[0] && p.st <= sp.st[1] && p.tw >= sp.tw[0] && p.tw <= sp.tw[1];
function poolPick() {
  const files = fs.readdirSync(__dirname).filter(f => /^e-pool-\d+\.jl$/.test(f)).sort();
  let pool = [];
  for (const f of files) for (const line of fs.readFileSync(path.join(__dirname, f), 'utf8').split('\n')) if (line) pool.push(JSON.parse(line));
  const seen = new Set(); pool = pool.filter(c => !seen.has(c.rec) && seen.add(c.rec));
  console.log('pool', pool.length, 'candidates; peaks', JSON.stringify(pool.reduce((m, c) => (m[c.peak] = (m[c.peak] || 0) + 1, m), {})));
  const used = new Set();
  const only = +arg('--only', 0);
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, 'a-level-stats.json'), 'utf8'));
  const recent = [old.levels[43].shape, old.levels[44].shape];
  for (let lv = LATE_FROM; lv <= LATE_TO; lv++) {
    if (only && lv !== only) continue;
    const sp = spec(lv);
    const mid = (sp.win[0] + sp.win[1]) / 2;
    let found = null;
    const peaks = sp.peakPref ? [sp.peakPref, sp.peak] : [sp.peak];
    for (const pr of peaks) {
      for (const drop of [0, -3, 3, 6]) {
        const want = sp.n[0] - drop;
        const cands = pool.filter(c => !used.has(c.rec) && c.n === want && recent.slice(-2).indexOf(c.shape) < 0 && c.peak >= pr[0] && c.peak <= pr[1] &&
          c.quick >= sp.win[0] - 0.12 && c.quick <= sp.win[1] + 0.12 && piecesFit(sp, LV.decodeRec(c.rec))).sort((a, b) => Math.abs(a.quick - mid) - Math.abs(b.quick - mid));
        for (const c of cands.slice(0, 60)) {
          const p = LV.decodeRec(c.rec);
          const def = LV.fromRec(c.rec);
          if (!def || !def.chkOk || !replayWins(def)) continue;
          def.cap = 7; def.gull = true;
          if (sp.fdMax != null && def.letters.filter(l => l.hidden).length > sp.fdMax) continue;
          const full = bot.rate(def, { plays: PLAYS, seed: p.seed ^ 0x5bd1e995, undo: true });
          if (full.win < sp.win[0] - 1e-9 || full.win > sp.win[1] + 1e-9) continue;
          let noslip = null;
          if (sp.role !== 'demo') { noslip = bot.rate(def, { plays: 100, seed: p.seed ^ 0x1234567, slip: 0 }); if (noslip.win > 0.98) continue; }
          found = { rec: c.rec, p: p, def: def, bot: full, noslip: noslip, peakLog: c.log, tries: cands.indexOf(c) + 1, drop: drop };
          break;
        }
        if (found) break;
      }
      if (found) break;
    }
    if (!found) { console.log('L' + lv + ': no pool candidate fits', JSON.stringify({ n: sp.n[0], win: sp.win, peak: sp.peak })); continue; }
    used.add(found.rec);
    recent.push(found.def.shape);
    sp.n = [found.p.n, found.p.n];
    const st = levelStats(lv, sp, found);
    fs.writeFileSync(path.join(__dirname, 'e-late-' + lv + '.json'), JSON.stringify({ lv: lv, rec: found.rec, stats: st }));
  }
}

module.exports = { spec: spec, dailySpec: dailySpec, letterSpec: letterSpec, generate: generate, minPeak: minPeak };

if (require.main === module) {
  if (argv.includes('--report')) {   // rewrite tools/level-report.md from tools/a-level-stats.json
    const st = JSON.parse(fs.readFileSync(path.join(__dirname, 'a-level-stats.json'), 'utf8'));
    writeReport(st.levels, st.letters);
  } else if (argv.includes('--pool-sample')) poolSample(); else if (argv.includes('--pool-pick')) poolPick();
  else if (argv.includes('--late')) lateMain(); else if (argv.includes('--daily')) dailyMain(); else levelsMain();
}
