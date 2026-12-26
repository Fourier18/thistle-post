#!/usr/bin/env node
/* Coin faucet check (build agent A). Simulates players through levels 1-45 with the plan's numbers and
   reports how many continues each kind of player has banked (coins / 300, the first continue price)
   by levels 15, 30 and 45. Target from the plan: about 1 to 2 banked at level 30.

   Plan numbers: start 200 coins; a win pays 20-60 (here: 20 easy band, 30 normal, 40 hard; +10 first try;
   +10 low tide bonus); Undo free on 1-15 and once a level from 16, then 60; Return to sender 150;
   Thistle's nose 250; continues 300 / 600 / 900 within one attempt, offered only when the level can still
   be won. Win chance per attempt = the honest bot's rate from tools/a-level-stats.json.

   Usage: node tools/faucet-sim.js [--players 4000] [--win-easy 20 --win-normal 30 --win-hard 40 --first 10 --tide 10] */
'use strict';
const fs = require('fs');
const path = require('path');
require(path.join(__dirname, '..', 'core.js'));
const SS = globalThis.SS;
const argv = process.argv;
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? +argv[i + 1] : d; };

const PLAN = {
  start: 200, win: { tutorial: 20, easy: arg('--win-easy', 20), normal: arg('--win-normal', 30), hard: arg('--win-hard', 40) },
  first: arg('--first', 10), tide: arg('--tide', 10), undo: 60, ret: 150, nose: 250, cont: [300, 600, 900]
};
const PLAYERS = arg('--players', 4000);

let stats = null;
try { stats = JSON.parse(fs.readFileSync(path.join(__dirname, 'a-level-stats.json'), 'utf8')).levels; } catch (e) { stats = null; }
const BANDWIN = { tutorial: 1, easy: 0.9, normal: 0.8, hard: 0.72 };
function levelInfo(n) {
  const s = stats && stats[n - 1];
  const band = n <= 3 ? 'tutorial' : n <= 15 ? 'easy' : n <= 30 ? 'normal' : 'hard';
  const tide = n <= 10 || [16, 17, 18, 26, 27, 28, 36, 37, 38].includes(n) ? 'none' : n <= 24 ? 'bonus' : 'limit';
  return { band: band, win: s ? s.bot : BANDWIN[band], tide: tide };
}

// Player kinds: how readily they spend at a fail card or on boosters.
const KINDS = {
  saver: { contP: 0.0, undoP: 0.0, retP: 0.0, noseP: 0.0, skill: 1.0 },
  typical: { contP: 0.5, undoP: 0.15, retP: 0.03, noseP: 0.02, skill: 1.0 },
  spender: { contP: 0.9, undoP: 0.35, retP: 0.08, noseP: 0.06, skill: 0.95 }
};

function simulate(kind, rng) {
  const K = KINDS[kind];
  let coins = PLAN.start;
  const banked = {}, spentOn = { cont: 0, undo: 0, ret: 0, nose: 0 };
  let attemptsTotal = 0;
  for (let n = 1; n <= 45; n++) {
    const L = levelInfo(n);
    let first = true, won = false, attempts = 0;
    while (!won && attempts < 30) {
      attempts++; attemptsTotal++;
      // boosters bought during the attempt (they nudge the win chance a little)
      let p = Math.min(1, L.win * K.skill);
      if (n >= 16 && rng() < K.undoP && coins >= PLAN.undo) { coins -= PLAN.undo; spentOn.undo += PLAN.undo; p = Math.min(1, p + 0.05); }
      if (n >= 16 && rng() < K.retP && coins >= PLAN.ret) { coins -= PLAN.ret; spentOn.ret += PLAN.ret; p = Math.min(1, p + 0.08); }
      if (n >= 16 && rng() < K.noseP && coins >= PLAN.nose) { coins -= PLAN.nose; spentOn.nose += PLAN.nose; p = Math.min(1, p + 0.08); }
      if (rng() < p) won = true;
      else {
        // fail card: a paid continue only when the level can still be won (about 70% of jams), up to 3 times
        let k = 0;
        while (!won && k < 3 && rng() < 0.7 && coins >= PLAN.cont[k] && rng() < K.contP) {
          coins -= PLAN.cont[k]; spentOn.cont += PLAN.cont[k]; k++;
          if (rng() < 0.7) won = true;
        }
        if (!won) first = false;
      }
    }
    let pay = PLAN.win[L.band] + (first ? PLAN.first : 0);
    if (L.tide !== 'none' && rng() < 0.5) pay += PLAN.tide;
    coins += pay;
    if (n === 15 || n === 30 || n === 45) banked[n] = coins;
  }
  return { banked: banked, spentOn: spentOn, attempts: attemptsTotal };
}

function pctl(a, q) { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; }
const rng = SS.util.rng(31337);
const out = {};
console.log('Faucet sim, ' + PLAYERS + ' players per kind; win chances from ' + (stats ? 'tools/a-level-stats.json' : 'band defaults'));
console.log('Coins per win: easy ' + PLAN.win.easy + ', normal ' + PLAN.win.normal + ', hard ' + PLAN.win.hard + ', +' + PLAN.first + ' first try, +' + PLAN.tide + ' low tide bonus (half of tide wins)');
for (const kind of Object.keys(KINDS)) {
  const runs = [];
  for (let i = 0; i < PLAYERS; i++) runs.push(simulate(kind, rng));
  out[kind] = {};
  const parts = [];
  for (const lv of [15, 30, 45]) {
    const coins = runs.map(r => r.banked[lv]);
    const med = pctl(coins, 0.5);
    out[kind][lv] = { coinsMedian: med, coinsP10: pctl(coins, 0.1), coinsP90: pctl(coins, 0.9), continuesBanked: +(med / 300).toFixed(2) };
    parts.push('L' + lv + ': ' + med + ' coins (p10 ' + pctl(coins, 0.1) + ', p90 ' + pctl(coins, 0.9) + ') = ' + (med / 300).toFixed(1) + ' continues');
  }
  const spent = runs.reduce((a, r) => a + r.spentOn.cont, 0) / runs.length;
  out[kind].avgContinueSpend = Math.round(spent);
  console.log(kind.padEnd(8) + ' ' + parts.join(' | ') + ' | avg spent on continues ' + Math.round(spent));
}
const t30 = out.typical[30].continuesBanked;
console.log('Target ~1-2 banked at L30 for a typical player: ' + t30 + (t30 >= 1 && t30 <= 2 ? ' (on target)' : ' (off target)'));
if (argv.includes('--json')) console.log(JSON.stringify(out));
module.exports = { simulate: simulate, PLAN: PLAN };
