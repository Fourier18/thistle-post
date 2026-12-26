#!/usr/bin/env node
/* Human-like rating bot (build agent A). Plays a level the way a person might: finish a bundle when it can,
   build pairs, otherwise start the seal with the most free partners and uncover letters it wants. It only
   knows what a player sees: covered letters are visible (dimmed), but face-down letters and the letters
   inside a parcel stack are unknown until they come free. With probability `slip` a move is a random
   (non-fatal) free letter; from level 16 the bot spends its one free Undo on its first slip.

   API:  rate(def, {plays, seed, slip, undo}) -> {win, wins, plays, medianTaps, medianPeak}
         play(def, rng, {slip, undo, cmp}) -> {won, taps, peak}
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
  let taps = 0, peak = 0;
  const freeSeal = new Int16Array(8);
  while (eng.left > 0) {
    const free = eng.freeList();
    if (!free.length) return { won: false, taps: taps, peak: peak, stuck: true };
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
    const rec = eng.take(pick);
    taps++;
    if (eng.len + (rec.bundled ? 3 : 0) > peak) peak = eng.len + (rec.bundled ? 3 : 0);
    if (rec.fail) return { won: false, taps: taps, peak: peak };
    reveal();
  }
  return { won: true, taps: taps, peak: peak };
}

function median(a) { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; }

function rate(def, opts) {
  opts = opts || {};
  const plays = opts.plays || 200;
  const rng = SS.util.rng((opts.seed == null ? 12345 : opts.seed) >>> 0);
  const cmp = R._compile(def);
  let wins = 0;
  const taps = [], peaks = [];
  for (let k = 0; k < plays; k++) {
    const r = play(def, rng, { slip: opts.slip, undo: opts.undo, cmp: cmp });
    if (r.won) { wins++; peaks.push(r.peak); }
    taps.push(r.taps);
  }
  return { win: wins / plays, wins: wins, plays: plays, medianTaps: median(taps), medianPeak: median(peaks) };
}

module.exports = { play: play, rate: rate, SLIP: SLIP };

if (require.main === module) {
  require(path.join(__dirname, '..', 'levels.js'));
  const n = +process.argv[2] || 1, plays = +process.argv[3] || 200;
  const def = SS.levels.get(n);
  if (!def) { console.log('no level ' + n); process.exit(1); }
  console.log('level', n, 'greedy+slips', rate(def, { plays: plays, undo: n >= 16 }), 'no slips', rate(def, { plays: plays, slip: 0 }));
}
