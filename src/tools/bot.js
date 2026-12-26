#!/usr/bin/env node
/* Human-like rating bot (build agent A). Plays a level the way a person might: finish a bundle when it can,
   build pairs, otherwise start the seal with the most free partners and uncover letters it wants. It only
   knows what a player sees: covered letters are visible (dimmed), but face-down letters and the letters
   inside a parcel stack are unknown until they come free. With probability `slip` a move is a random
   (non-fatal) free letter; from level 16 the bot spends its one free Undo on its first slip.
   The gull (def.gull, levels 46+; agent E): landed by the same seeded rule as rules.tap (SS.rules._gullChoose),
   after every 10th letter tap made while it is away. The bot plays as if the gull weren't there, and when the
   letter it wants is under the gull it spends one tap shooing it first (counted in taps and shoos).

   API:  rate(def, {plays, seed, slip, undo}) -> {win, wins, plays, medianTaps, medianPeak, medianShoos}
         play(def, rng, {slip, undo, cmp, trace}) -> {won, taps, peak, shoos, path?}   (trace: path of letter ids, 'shoo' marks)
   CLI:  node tools/bot.js <level number> [plays]   (rates a level from levels.js) */
'use strict';
const path = require('path');
require(path.join(__dirname, '..', 'core.js'));
require(path.join(__dirname, '..', 'rules.js'));
const SS = globalThis.SS;
const R = SS.rules;

const SLIP = 0.08;

function play(def, rng, opts) {
  opts = opts || {};
  const cmp = opts.cmp || R._compile(def);
  const eng = new R._Engine(cmp, null, def.cap || 7);
  const n = cmp.n, s = cmp.s;
  const known = new Uint8Array(n);
  for (let i = 0; i < n; i++) known[i] = cmp.hidden[i] ? 0 : 1;
  const reveal = () => { for (let i = 0; i < n; i++) if (!known[i] && eng.on[i] && eng.cc[i] === 0) known[i] = 1; };
  reveal();
  const slip = opts.slip == null ? SLIP : opts.slip;
  let undoLeft = opts.undo ? 1 : 0;
  let taps = 0, peak = 0, shoos = 0;
  const gullOn = !!(def.gull && !def.noFail);
  let gull = -1, gullTaps = 0, gullN = 0;
  const trace = opts.trace ? [] : null;
  const freeSeal = new Int16Array(8);
  const done = (won, extra) => Object.assign({ won: won, taps: taps, peak: peak, shoos: shoos }, trace ? { path: trace } : {}, extra || {});
  while (eng.left > 0) {
    const free = eng.freeList();
    if (!free.length) return done(false, { stuck: true });
    for (let k = 0; k < 8; k++) freeSeal[k] = 0;
    for (const i of free) freeSeal[s[i]]++;
    let best = -1, bestSc = -Infinity;
    const safe = [];
    for (const i of free) {
      const si = s[i], k = eng.cnt[si];
      let sc;
      const fatal = k !== 2 && eng.len + 1 >= eng.cap;
      if (k === 2) sc = 1000;
      else if (fatal) sc = -100000;
      else if (k === 1) sc = 600 + (freeSeal[si] >= 2 ? 100 : 0);
      else sc = 200 - 25 * eng.len + (freeSeal[si] >= 3 ? 150 : freeSeal[si] === 2 ? 60 : 0);
      if (!fatal) safe.push(i);
      const wf = eng.wouldFree(i);
      for (const j of wf) {
        if (!known[j]) { sc += 20; continue; }
        const c = eng.cnt[s[j]];
        sc += c === 2 ? 90 : c === 1 ? 50 : 15;
      }
      sc += rng() * 10;
      if (sc > bestSc) { bestSc = sc; best = i; }
    }
    let pick = best;
    if (safe.length > 1 && rng() < slip) {
      const alt = safe[Math.floor(rng() * safe.length)];
      if (alt !== best) {
        if (undoLeft > 0) undoLeft--;      // the slip is made and undone at once: same as not making it
        else pick = alt;
      }
    }
    if (pick === gull) { taps++; shoos++; gull = -1; gullTaps = 0; if (trace) trace.push('shoo'); }
    const rec = eng.take(pick);
    taps++;
    if (trace) trace.push(pick);
    if (eng.len + (rec.bundled ? 3 : 0) > peak) peak = eng.len + (rec.bundled ? 3 : 0);
    if (rec.fail) return done(false);
    reveal();
    if (gullOn && gull < 0 && eng.left > 0) {
      gullTaps = Math.min(10, gullTaps + 1);
      if (gullTaps >= 10) {
        const fl = eng.freeList(), cands = [], freeBy = new Int16Array(8);
        for (const i of fl) { freeBy[s[i]]++; if (!eng.st[i]) cands.push(i); }
        const g = R._gullChoose(def, gullN, cands, i => s[i], si => eng.cnt[si], si => freeBy[si]);
        if (g != null) { gull = g; gullTaps = 0; gullN++; }
      }
    }
  }
  return done(true);
}

function median(a) { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; }

function rate(def, opts) {
  opts = opts || {};
  const plays = opts.plays || 200;
  const rng = SS.util.rng((opts.seed == null ? 12345 : opts.seed) >>> 0);
  const cmp = R._compile(def);
  let wins = 0;
  const taps = [], peaks = [], shoos = [];
  for (let k = 0; k < plays; k++) {
    const r = play(def, rng, { slip: opts.slip, undo: opts.undo, cmp: cmp });
    if (r.won) { wins++; peaks.push(r.peak); shoos.push(r.shoos); }
    taps.push(r.taps);
  }
  return { win: wins / plays, wins: wins, plays: plays, medianTaps: median(taps), medianPeak: median(peaks), medianShoos: median(shoos) };
}

module.exports = { play: play, rate: rate, SLIP: SLIP };

if (require.main === module) {
  require(path.join(__dirname, '..', 'levels.js'));
  const n = +process.argv[2] || 1, plays = +process.argv[3] || 200;
  const def = SS.levels.get(n);
  if (!def) { console.log('no level ' + n); process.exit(1); }
  console.log('level', n, 'greedy+slips', rate(def, { plays: plays, undo: n >= 16 }), 'no slips', rate(def, { plays: plays, slip: 0 }));
}
