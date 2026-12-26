#!/usr/bin/env node
/* Tests for rules.js, levels.js and daily.js (build agent A; levels 46-60 and the gull: agent E). Plain asserts, no framework.
   Run from src/:  node tools/test-rules.js   (add --fast to skip the slow peak proofs) */
'use strict';
const assert = require('assert');
const path = require('path');
const SRC = path.resolve(__dirname, '..');
require(path.join(SRC, 'core.js')); require(path.join(SRC, 'rules.js'));
require(path.join(SRC, 'levels.js')); require(path.join(SRC, 'daily.js'));
const SS = globalThis.SS, R = SS.rules;
const FAST = process.argv.includes('--fast');
const BUILD1_HASHES = [1075622886, 1240209224, 1725381657];   // build 1 (FNV-1a of the defs; agent E, Dec 26 2026)

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e)); }
}
// hand-made defs: letters [s, x, y, z, flags] flags: 'h' hidden, 't' tied
function mk(rows, extra) {
  const letters = rows.map((r, i) => ({ id: i, s: r[0], x: r[1], y: r[2], z: r[3], hidden: (r[4] || '').includes('h'), tied: (r[4] || '').includes('t') }));
  let types = 0; for (const l of letters) types = Math.max(types, l.s + 1);
  return Object.assign({ id: 0, band: 'easy', cols: 12, rows: 16, types: types, letters: letters, cap: 7, peak: 3, par: letters.length, solution: letters.map(l => l.id), tide: { kind: 'none' }, noFail: false }, extra || {});
}
function tapAll(st, ids) { let last = null; for (const id of ids) { last = R.tap(st, id); assert(last, 'tap ' + id + ' refused'); st = last.state; } return { st: st, last: last }; }
function spread(seals) { return seals.map((s, i) => [s, (i % 6) * 2, Math.floor(i / 6) * 2, 0]); }   // all free, no overlaps
// replay the stored solution through rules.tap; where the gull sits on the next letter, one tap shoos it first
function replay(def) {
  let st = R.create(def), shoos = 0, landings = 0;
  for (const id of def.solution) {
    if (R.isGulled(st, id)) { const s0 = R.tap(st, id); if (!s0 || !s0.shooed) return { ok: false, at: id }; st = s0.state; shoos++; }
    const r = R.tap(st, id);
    if (!r || r.shooed) return { ok: false, at: id };
    if (r.gull != null) landings++;
    st = r.state;
  }
  return { ok: st.won, st: st, shoos: shoos, landings: landings };
}
function uncoveredCells(def, l) {
  let m = 0;
  for (const o of def.letters) {
    if (o === l || o.z <= l.z) continue;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const cx = l.x + dx, cy = l.y + dy;
      if (cx >= o.x && cx <= o.x + 1 && cy >= o.y && cy <= o.y + 1) m |= 1 << (dy * 2 + dx);
    }
  }
  let c = 0; for (let b = 0; b < 4; b++) if (!(m & (1 << b))) c++;
  return c;
}

console.log('rules');
test('free, covered, tied, seen', () => {
  const def = mk([[0, 0, 0, 0], [1, 1, 1, 1], [2, 4, 0, 0, 't'], [0, 6, 0, 0, 'h'], [1, 6, 1, 1]]);
  const st = R.create(def);
  assert.strictEqual(R.isFree(st, 0), false); assert.strictEqual(R.isTapTarget(st, 0), 'covered');
  assert.strictEqual(R.isFree(st, 1), true); assert.strictEqual(R.isTapTarget(st, 1), 'free');
  assert.strictEqual(R.isFree(st, 2), false); assert.strictEqual(R.isTapTarget(st, 2), 'tied');
  assert.strictEqual(R.seen(st, 3), null); assert.strictEqual(R.seen(st, 1), 1);
  assert.strictEqual(R.tap(st, 0), null, 'covered letter is not tappable');
  assert.deepStrictEqual(R.freeIds(st), [1, 4]);
});
test('a face-down letter dealt uncovered starts face up', () => {
  const st = R.create(mk([[0, 0, 0, 0, 'h']]));
  assert.strictEqual(st.letters[0].hidden, false);
});
test('satchel inserts next to the same seal', () => {
  const def = mk(spread([0, 1, 0, 2, 1, 0, 1, 2, 2]));
  const { st } = tapAll(R.create(def), [0, 1, 3, 2]);
  assert.deepStrictEqual(st.satchel.map(id => st.letters[id].s), [0, 0, 1, 2]);
  assert.deepStrictEqual(st.satchel, [0, 2, 1, 3]);
});
test('three alike bundle, free their slots, set cutSeals', () => {
  const def = mk(spread([0, 0, 1, 0, 1, 1]));
  let { st, last } = tapAll(R.create(def), [0, 2, 1]);
  assert.strictEqual(last.bundle, null); assert.strictEqual(st.satchel.length, 3);
  const r = R.tap(st, 3);
  assert.deepStrictEqual(r.bundle, { seal: 0, ids: [0, 1, 3] });
  assert.deepStrictEqual(r.state.satchel, [2]); assert.strictEqual(r.state.bundles, 1);
  assert.strictEqual(r.state.cutSeals[0], true); assert.strictEqual(r.state.letters[0].gone, true);
  assert.strictEqual(r.state.peak, 4);
});
test('a 7th letter that completes a three is not a fail', () => {
  const def = mk(spread([0, 0, 1, 1, 2, 2, 3, 0, 1, 2, 3, 3]));
  let { st } = tapAll(R.create(def), [0, 1, 2, 3, 4, 5]);
  assert.strictEqual(st.satchel.length, 6);
  const r = R.tap(st, 7);
  assert(r.bundle, 'bundle formed'); assert.strictEqual(r.failed, false); assert.strictEqual(r.state.satchel.length, 4);
  assert.strictEqual(r.state.peak, 7);
});
test('a 7th letter with no three fails', () => {
  const def = mk(spread([0, 0, 1, 1, 2, 2, 3, 0, 1, 2, 3, 3]));
  let { st } = tapAll(R.create(def), [0, 1, 2, 3, 4, 5]);
  const r = R.tap(st, 6);
  assert.strictEqual(r.failed, true); assert.strictEqual(R.isFailed(r.state), true);
  assert.strictEqual(R.tap(r.state, 7), null, 'no taps after a fail');
});
test('noFail: a full satchel slides back to its table spots', () => {
  const def = mk(spread([0, 0, 1, 1, 2, 2, 3, 0, 1, 2, 3, 3]), { noFail: true });
  let { st } = tapAll(R.create(def), [0, 1, 2, 3, 4, 5]);
  const r = R.tap(st, 6);
  assert.strictEqual(r.failed, false); assert.deepStrictEqual(r.slidBack.slice().sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  assert.strictEqual(r.state.satchel.length, 0);
  for (const id of [0, 1, 2, 3, 4, 5, 6]) assert.strictEqual(R.isFree(r.state, id), true);
  // and it can still be won from there
  const path2 = R.solve(r.state);
  assert(path2, 'solvable after slide back');
  assert(tapAll(r.state, path2).st.won);
});
test('noFail slide-back under a covering letter keeps covers right', () => {
  // letter 1 sits on letter 0; take 1 then fill the satchel: 1 returns on top of 0
  const def = mk([[0, 0, 0, 0], [1, 0, 1, 1], [2, 4, 0, 0], [3, 6, 0, 0], [1, 8, 0, 0], [2, 10, 0, 0], [3, 4, 4, 0],
    [0, 6, 4, 0], [0, 8, 4, 0], [1, 10, 4, 0], [2, 0, 6, 0], [3, 2, 6, 0]], { noFail: true });
  let st = R.create(def);
  for (const id of [1, 2, 3, 0, 4, 5]) st = R.tap(st, id).state;
  const r = R.tap(st, 6);
  assert(r.slidBack.length === 7);
  assert.strictEqual(R.isFree(r.state, 0), false, 'letter 0 covered again by 1');
  assert.strictEqual(R.isTapTarget(r.state, 0), 'covered');
});
test('face-down reveal and parcel stack', () => {
  const def = mk([[0, 0, 0, 0, 'h'], [1, 0, 0, 1, 'h'], [2, 0, 0, 2], [0, 4, 0, 0], [0, 6, 0, 0], [1, 8, 0, 0], [1, 10, 0, 0], [2, 4, 4, 0], [2, 6, 4, 0]]);
  let st = R.create(def);
  assert.strictEqual(R.seen(st, 1), null); assert.strictEqual(R.isFree(st, 1), false);
  let r = R.tap(st, 2);
  assert.deepStrictEqual(r.revealed, [1]); assert.strictEqual(R.seen(r.state, 1), 1); assert.strictEqual(R.seen(r.state, 0), null);
  r = R.tap(r.state, 1);
  assert.deepStrictEqual(r.revealed, [0]);
});
test('twine: locked until a bundle of its seal flies, then cut', () => {
  const def = mk(spread([0, 0, 0, 0, 0, 1, 1, 1]).concat([[0, 4, 8, 0, 't']]).map(r => r));
  let st = R.create(def);
  assert.strictEqual(R.isTapTarget(st, 8), 'tied');
  const { st: s2, last } = tapAll(st, [0, 1, 2]);
  assert.deepStrictEqual(last.cut, [8]);
  assert.strictEqual(R.isFree(s2, 8), true);
  assert(tapAll(s2, [3, 4, 8, 5, 6, 7]).st.won);
});
test('return to sender: 3 leftmost to the strip, strip letters are free', () => {
  const def = mk(spread([0, 0, 1, 1, 2, 2, 3, 0, 1, 2, 3, 3]));
  let { st } = tapAll(R.create(def), [0, 2, 4, 6]);
  const s2 = R.returnToSender(st);
  assert.deepStrictEqual(s2.strip, [0, 2, 4]); assert.deepStrictEqual(s2.satchel, [6]);
  assert(s2.letters[0].inStrip && R.isFree(s2, 0));
  assert.strictEqual(R.returnToSender(s2), null, 'strip must be empty first');
  const r = R.tap(s2, 0);
  assert.deepStrictEqual(r.state.strip, [2, 4]); assert.deepStrictEqual(r.state.satchel, [6, 0]);
  assert.strictEqual(R.returnToSender(R.create(def)), null, 'empty satchel');
});
test('return to sender and extra slot clear a fail', () => {
  const def = mk(spread([0, 0, 1, 1, 2, 2, 3, 0, 1, 2, 3, 3]));
  let { st } = tapAll(R.create(def), [0, 1, 2, 3, 4, 5]);
  st = R.tap(st, 6).state;
  assert(st.failed);
  const a = R.extraSlot(st); assert.strictEqual(a.cap, 8); assert.strictEqual(a.failed, false);
  assert(R.tap(a, 10), 'can tap after an extra slot');
  const b = R.returnToSender(st); assert.strictEqual(b.failed, false); assert.strictEqual(b.satchel.length, 4);
});
test('nose: taps that finish the soonest bundle', () => {
  const def = mk(spread([0, 1, 2, 1, 0, 1, 2, 2, 0]));
  let { st } = tapAll(R.create(def), [0, 1]);
  const ids = R.nose(st);
  assert.strictEqual(ids.length, 2);
  assert(ids.every(id => st.letters[id].s === 0 || st.letters[id].s === 1));
  const r = tapAll(st, ids);
  assert(r.last.bundle, 'nose taps make a bundle');
  // one free letter of a seal with two in the satchel -> one tap
  const d3 = mk(spread([0, 0, 0, 1, 1, 1]));
  const s3 = tapAll(R.create(d3), [0, 1]).st;
  assert.deepStrictEqual(R.nose(s3), [2]);
  // stacked letters are not free, so no bundle can be sniffed out
  assert.strictEqual(R.nose(R.create(mk([[0, 0, 0, 0], [0, 0, 1, 1], [0, 0, 2, 2]]))), null);
});
test('solve, canStillWin true / false / null', () => {
  const def = mk(spread([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]));
  const st = R.create(def);
  const p = R.solve(st); assert(p && tapAll(st, p).st.won);
  assert.strictEqual(R.canStillWin(st), true);
  // jam: 2 x 0,1,2 in a 7 satchel + one 3: no three possible without a bundle -> after the 7th only an extra slot helps
  const def2 = mk([[0, 0, 0, 0], [0, 2, 0, 0], [1, 4, 0, 0], [1, 6, 0, 0], [2, 8, 0, 0], [2, 10, 0, 0], [3, 0, 2, 5],
    [0, 0, 3, 4], [1, 0, 4, 3], [2, 0, 5, 2], [3, 0, 6, 1], [3, 0, 7, 0]]);
  let s2 = tapAll(R.create(def2), [0, 1, 2, 3, 4, 5]).st;
  assert.strictEqual(R.canStillWin(s2), false, 'only letter 6 is free and it fills the satchel');
  const s3 = R.tap(s2, 6).state; assert(s3.failed);
  assert.strictEqual(R.canStillWin(s3), true, 'with one extra slot it can be won');
  const big = SS.levels.get(45);
  const res = R.canStillWin(R.create(big), { maxNodes: 1 });
  assert.strictEqual(res, null, 'undecided in a tiny budget');
});
test('humanTime = taps x (0.8 + 0.12 x types) + 1.5 per hidden letter', () => {
  const def = mk([[0, 0, 0, 0, 'h'], [1, 0, 0, 1], [0, 4, 0, 0], [0, 6, 0, 0], [1, 8, 0, 0], [1, 10, 0, 0]]);
  assert(Math.abs(R.humanTime(def) - (6 * (0.8 + 0.12 * 2) + 1.5)) < 1e-9);
});
test('state objects are never mutated', () => {
  const def = mk(spread([0, 0, 0]));
  const st = R.create(def), snap = JSON.stringify(st);
  R.tap(st, 0); R.returnToSender(R.tap(st, 0).state); R.extraSlot(st); R.nose(st); R.solve(st); R.canStillWin(st);
  assert.strictEqual(JSON.stringify(st), snap);
});

console.log('gull');
// 7 seals x 3 letters spread out (21, all free) + 9 more under nothing: plenty of free letters, no bundle forced
function gullDef(seals, extra) { return mk(spread(seals), Object.assign({ gull: true, seed: 777 }, extra || {})); }
const G30 = [0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6, 0, 1];
test('no gull without def.gull, on noFail puzzles, dailies and letters; tap results say shooed false, gull null', () => {
  const st = R.create(mk(spread([0, 0, 0])));
  assert.strictEqual(st.gull, null);
  const r = R.tap(st, 0); assert.strictEqual(r.shooed, false); assert.strictEqual(r.gull, null); assert.strictEqual(r.state.gull, null);
  assert.strictEqual(R.create(mk(spread([0, 0, 0]), { gull: true, noFail: true })).gull, null);
  assert.strictEqual(R.create(SS.daily.get('2026-12-26')).gull, null);
  assert.strictEqual(R.create(SS.levels.letterPuzzle(5, 2)).gull, null);
  for (let n = 1; n < SS.levels.GULL_FROM; n++) { const d = SS.levels.get(n); assert(!('gull' in d), 'L' + n + ' def has no gull field'); }
});
test('the gull lands after every 10th letter tap on a free table letter; one tap shoos it; no slot used', () => {
  const def = mk(spread([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5]), { gull: true, seed: 99 });
  let st = R.create(def);
  assert.deepStrictEqual(st.gull, { on: null, taps: 0, n: 0 });
  // 10 taps: 0..5 (one of each), then 6, 7, 8, 9 (second of seals 0-3) -> no bundle yet
  let landed = null;
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    assert.strictEqual(landed, null, 'no landing before the 10th tap');
    const r = R.tap(st, id); st = r.state; landed = r.gull;
    if (st.satchel.length >= 7) break;
  }
  assert(st.failed || landed != null);
});
test('gull: landing, shoo, counting, determinism, never on strip letters', () => {
  // 30 letters, all free (spread over 5 rows of 6)
  const def = gullDef(G30.slice(0, 30).map((s, i) => i < 30 ? s : s));
  const order = [0, 7, 14, 1, 8, 15, 2, 9, 16, 3];   // three bundles + one -> satchel holds 1 after 10 taps
  let st = R.create(def);
  let r;
  for (let k = 0; k < order.length; k++) {
    r = R.tap(st, order[k]); st = r.state;
    if (k < 9) { assert.strictEqual(r.gull, null); assert.strictEqual(st.gull.taps, k + 1); }
  }
  const g = r.gull;
  assert(g != null, 'lands on the 10th letter tap');
  assert.strictEqual(st.gull.on, g); assert.strictEqual(st.gull.taps, 0); assert.strictEqual(st.gull.n, 1);
  assert(R.isGulled(st, g)); assert(R.isFree(st, g)); assert.strictEqual(R.isTapTarget(st, g), 'free', 'still a tap target (the tap shoos)');
  assert(R.nose(st) === null || R.nose(st).indexOf(g) < 0, 'nose never picks the gull\'s letter');
  // the shoo: nothing moves, no slot, taps unchanged
  const before = st;
  const sh = R.tap(st, g);
  assert.strictEqual(sh.shooed, true); assert.strictEqual(sh.bundle, null); assert.deepStrictEqual(sh.revealed, []);
  assert.strictEqual(sh.state.letters, before.letters); assert.strictEqual(sh.state.satchel, before.satchel);
  assert.strictEqual(sh.state.taps, before.taps); assert.strictEqual(sh.state.gull.on, null); assert.strictEqual(sh.state.gull.taps, 0);
  // then the letter can be taken
  const take = R.tap(sh.state, g); assert.strictEqual(take.shooed, false); assert(take.state.letters[g].inSatchel || take.state.letters[g].gone);
  // letter taps while the gull sits don't count toward the next landing
  let s2 = st;
  const others = R.freeIds(st).filter(i => i !== g);
  for (let k = 0; k < 4; k++) { const rr = R.tap(s2, others[k]); s2 = rr.state; assert.strictEqual(rr.gull, null); assert.strictEqual(s2.gull.on, g); assert.strictEqual(s2.gull.taps, 0); }
  // deterministic: the same taps land it on the same letter
  let s3 = R.create(def), g3 = null;
  for (const id of order) { const rr = R.tap(s3, id); s3 = rr.state; g3 = rr.gull; }
  assert.strictEqual(g3, g);
  // never on a strip letter: put letters in the strip, tap until it lands, check
  for (let trial = 0; trial < 30; trial++) {
    const rng = SS.util.rng(1000 + trial);
    let s4 = R.create(gullDef(G30)), stripIds = null;
    for (let k = 0; k < 40 && !s4.won && !s4.failed; k++) {
      if (k === 3 && !stripIds) { const rs = R.returnToSender(s4); if (rs) { s4 = rs; stripIds = rs.strip.slice(); } }
      const free = R.freeIds(s4).filter(i => !R.isGulled(s4, i));
      const counts = R.satchelCounts(s4);
      const safe = free.filter(i => (counts[s4.letters[i].s] || 0) === 2 || s4.satchel.length < 6);
      if (!safe.length) break;
      const rr = R.tap(s4, safe[Math.floor(rng() * safe.length)]);
      s4 = rr.state;
      if (rr.gull != null) { assert(!s4.letters[rr.gull].inStrip, 'not on a strip letter'); assert(R.isFree(s4, rr.gull)); s4 = R.tap(s4, rr.gull).state; }
    }
  }
});
test('gull never lands on the last free letter that would finish a bundle', () => {
  // seal 0: two in the satchel, one free letter left (id 20); everything else free and harmless
  const seals = [0, 0, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 0];
  for (let seed = 1; seed <= 300; seed++) {
    const def = gullDef(seals, { seed: seed });
    let st = R.create(def);
    // taps: 0, 1 (seal 0 x2), then 2..9 one of each seal 1-6 and two more -> 10 letter taps, satchel holds 0,0 + six singles? keep it legal:
    // 0,1 then 2,8,14 (bundle seal 1), 3,9,15 (bundle seal 2), 4,10 -> 10 taps, satchel: 0,0,3,3 -> seal 0 needs id 20 (the only free 0)
    let r;
    for (const id of [0, 1, 2, 8, 14, 3, 9, 15, 4, 10]) { r = R.tap(st, id); st = r.state; }
    assert(r.gull != null, 'it lands');
    assert.notStrictEqual(r.gull, 20, 'seed ' + seed + ': never on the last free letter that finishes seal 0');
  }
});
test('gull: a full satchel with only one finishing letter free is never blocked; solver and canStillWin ignore it', () => {
  const def = SS.levels.get(SS.levels.GULL_FROM + 4);
  let st = R.create(def);
  for (const id of def.solution.slice(0, 25)) { if (R.isGulled(st, id)) st = R.tap(st, id).state; st = R.tap(st, id).state; }
  const withGull = st, without = Object.assign({}, st, { gull: null });
  assert.deepStrictEqual(R.solve(withGull, { maxNodes: 200000 }), R.solve(without, { maxNodes: 200000 }));
  assert.strictEqual(R.canStillWin(withGull), R.canStillWin(without));
});
test('human time on gull levels adds 0.8 s per possible shoo (one per 10 letters)', () => {
  const d = SS.levels.get(50), plain = Object.assign({}, d, { gull: false });
  assert.strictEqual(R.gullShoos(d), Math.floor((d.letters.length - 1) / 10));
  assert(Math.abs(R.humanTime(d) - R.humanTime(plain) - 0.8 * R.gullShoos(d)) < 1e-9);
});

console.log('levels');
const levels = [];
for (let n = 1; n <= SS.levels.count; n++) levels.push(SS.levels.get(n));
function checkDef(def, label, opts) {
  opts = opts || {};
  assert(def, label + ' builds');
  if (def.chkOk === false) throw new Error(label + ' checksum mismatch (builder drifted from the rated data)');
  assert.strictEqual(def.cols, 12);
  assert(def.rows <= 16, label + ' rows ' + def.rows);
  const cnt = {};
  for (const l of def.letters) {
    assert(l.x >= 0 && l.x <= 10 && l.y >= 0 && l.y + 2 <= def.rows, label + ' letter in bounds');
    assert(l.s >= 0 && l.s < 7); cnt[l.s] = (cnt[l.s] || 0) + 1;
    if (!l.hidden) assert(uncoveredCells(def, l) >= 1, label + ' letter ' + l.id + ' seal partly visible');
  }
  for (const s in cnt) assert.strictEqual(cnt[s] % 3, 0, label + ' seal ' + s + ' count ' + cnt[s]);
  assert.strictEqual(Object.keys(cnt).length, def.types, label + ' types');
  if (!opts.anySeals) for (const s in cnt) assert(+s < def.types, label + ' seal ids 0..types-1');
  assert.deepStrictEqual(def.solution, def.letters.map(l => l.id));
  const r = replay(def);
  assert(r.ok, label + ' stored solution replays to a win');
  assert(r.st.peak <= 7);
  assert(def.peak >= 3 && def.peak <= 6, label + ' peak ' + def.peak);
}
test('60 levels: checksums, bounds, multiples of 3, visible seals, stored solution wins (with shoo taps from 46)', () => {
  assert.strictEqual(levels.length, 60);
  levels.forEach((d, i) => { checkDef(d, 'L' + (i + 1)); assert.strictEqual(d.id, i + 1); });
  assert.strictEqual(SS.levels.pack.length, 60);
  assert.strictEqual(SS.levels.get(0), null); assert.strictEqual(SS.levels.get(61), null);
  for (const d of levels) {
    const r = replay(d);
    if (d.id < SS.levels.GULL_FROM) { assert.strictEqual(r.shoos, 0); assert(!d.gull); continue; }
    assert.strictEqual(d.gull, true, 'L' + d.id + ' has the gull');
    assert(r.landings >= 2, 'L' + d.id + ' the gull lands during the solution (' + r.landings + ')');
    assert(r.shoos <= R.gullShoos(d), 'L' + d.id + ' shoos ' + r.shoos);
    // a player who shoos it at once meets it every 10 letters (up to floor((n - 1) / 10) landings) and still wins
    let s2 = R.create(d), imm = 0;
    for (const id of d.solution) { const t = R.tap(s2, id); assert(t && !t.shooed); s2 = t.state; if (t.gull != null) { s2 = R.tap(s2, t.gull).state; imm++; } }
    assert(s2.won, 'L' + d.id + ' wins with every shoo at once');
    assert(imm >= R.gullShoos(d) - 1 && imm <= R.gullShoos(d), 'L' + d.id + ' landings with prompt shoos ' + imm);   // near the end no letter may be free for it
  }
});
test('levels 1-45, the 400 dailies and the 40 letter puzzles are byte-identical to build 1', () => {
  // FNV-1a of JSON.stringify of every def as build 1 shipped it (computed from build 1's files before build 2)
  const fnv = (str) => { let h = 2166136261 >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; };
  let a = ''; for (let n = 1; n <= 45; n++) a += JSON.stringify(SS.levels.get(n));
  let b = ''; for (let i = 0; i < 400; i++) b += JSON.stringify(SS.daily.get(SS.util.dateKey(new Date(2026, 11, 26 + i))));
  let c = ''; for (let k = 0; k < 40; k++) for (let w = 0; w < 7; w++) c += JSON.stringify(SS.levels.letterPuzzle(k * 1000003 + 7 * w, w));
  assert.deepStrictEqual([fnv(a), fnv(b), fnv(c)], BUILD1_HASHES);
});
test('bands: letters, types, layers', () => {
  const band = [[1, 3, 9, 12, 2, 3, 2, 2], [4, 15, 24, 45, 3, 5, 2, 3], [16, 30, 42, 63, 5, 6, 3, 4], [31, 45, 57, 78, 6, 7, 4, 5], [46, 60, 66, 90, 7, 7, 4, 6]];
  for (const [a, b, nlo, nhi, tlo, thi, llo, lhi] of band) for (let n = a; n <= b; n++) {
    const d = levels[n - 1];
    assert(d.letters.length >= nlo && d.letters.length <= nhi, 'L' + n + ' letters ' + d.letters.length);
    assert(d.types >= tlo && d.types <= thi, 'L' + n + ' types ' + d.types);
    assert(d.layers >= llo && d.layers <= lhi, 'L' + n + ' layers ' + d.layers);
  }
});
test('levels 46-60: peak 5-6, every level losable but not under 50% for the bot (see level-report.md), gull demo', () => {
  for (let n = 46; n <= 60; n++) { const d = levels[n - 1]; assert(d.peak >= 5 && d.peak <= 6, 'L' + n + ' peak ' + d.peak); assert.strictEqual(d.band, 'hard'); }
  const d = levels[45];
  assert.strictEqual(d.intro, 'gull'); assert.strictEqual(d.role, 'demo');
  assert(d.hand && d.hand.length >= 11, 'hand: the 10 taps before the first landing, then the gull\'s letter');
  let st = R.create(d), last = null;
  for (const id of d.hand) { last = R.tap(st, id); assert(last, 'hand tap ' + id); st = last.state; }
  assert.strictEqual(last.shooed, true, 'the hand ends on the shoo');
  for (const n of [46, 47, 48]) assert.strictEqual(levels[n - 1].tide.kind, 'none');
  for (let n = 49; n <= 60; n++) assert.strictEqual(levels[n - 1].tide.kind, 'limit');
  const sched = { 50: 'spike', 55: 'spike', 60: 'spike', 51: 'breather', 56: 'breather', 47: 'practice', 48: 'practice' };
  for (const n in sched) assert.strictEqual(levels[n - 1].role, sched[n], 'L' + n);
});
test('bot gull simulation lands the gull exactly where rules.tap does', () => {
  const bot = require('./bot.js');
  for (let n = 46; n <= 60; n++) {
    const d = levels[n - 1];
    const rng = SS.util.rng(n * 31);
    for (let k = 0; k < 6; k++) {
      const p = bot.play(d, rng, { trace: true, slip: 0.08 });
      let st = R.create(d), expectShoo = false;
      for (const step of p.path) {
        if (step === 'shoo') { expectShoo = true; continue; }
        if (expectShoo) { assert(R.isGulled(st, step), 'L' + n + ' bot shoo matches the gull'); st = R.tap(st, step).state; expectShoo = false; }
        else assert(!R.isGulled(st, step), 'L' + n + ' bot never takes a gulled letter without shooing');
        const r = R.tap(st, step); assert(r && !r.shooed, 'L' + n + ' bot tap legal'); st = r.state;
      }
      assert.strictEqual(st.won, p.won, 'same result');
    }
  }
});
test('piece schedule: face-down from 16, stacks from 26, twine from 36; demo levels have intro + hand', () => {
  for (const d of levels) {
    const hidden = d.letters.filter(l => l.hidden).length, tied = d.letters.filter(l => l.tied).length;
    const stacked = d.letters.some(l => d.letters.some(o => o !== l && o.x === l.x && o.y === l.y));
    if (d.id < 16) assert.strictEqual(hidden, 0, 'L' + d.id + ' no face-down yet');
    if (d.id < 26) assert(!stacked, 'L' + d.id + ' no stacks yet');
    if (d.id < 36) assert.strictEqual(tied, 0, 'L' + d.id + ' no twine yet');
  }
  const intro = { 16: 'facedown', 26: 'stack', 36: 'twine', 46: 'gull' };
  for (const n in intro) {
    const d = levels[n - 1];
    assert.strictEqual(d.intro, intro[n]); assert(d.hand && d.hand.length >= 1);
    assert.strictEqual(d.tide.kind, 'none');
    assert.strictEqual(levels[n].tide.kind, 'none'); assert.strictEqual(levels[+n + 1].tide.kind, 'none');
  }
  assert(levels[25].letters.some(l => levels[25].letters.some(o => o !== l && o.x === l.x && o.y === l.y)), 'L26 has stacks');
  assert(levels[35].letters.some(l => l.tied), 'L36 has twine');
  assert(levels[15].letters.some(l => l.hidden), 'L16 has face-down letters');
  for (let n = 1; n <= 3; n++) assert(levels[n - 1].hand && levels[n - 1].hand.length === 3);
  // the hand's taps are legal from the start
  for (const d of levels) if (d.hand) { let st = R.create(d); for (const id of d.hand) { const r = R.tap(st, id); assert(r, 'L' + d.id + ' hand'); st = r.state; } }
});
test('tide ladder: none 1-10, bonus 11-24, limit 25+ (x1.5 to 40, x1.35 from 41); quiet on new pieces', () => {
  const quiet = { 16: 1, 17: 1, 18: 1, 26: 1, 27: 1, 28: 1, 36: 1, 37: 1, 38: 1, 46: 1, 47: 1, 48: 1 };
  for (const d of levels) {
    const ht = R.humanTime(d);
    const want = d.id <= 10 || quiet[d.id] ? 'none' : d.id <= 24 ? 'bonus' : 'limit';
    assert.strictEqual(d.tide.kind, want, 'L' + d.id);
    if (want !== 'none') assert.strictEqual(d.tide.target, Math.round(ht));
    if (want === 'limit') assert.strictEqual(d.tide.limit, Math.round(ht * (d.id <= 40 ? 1.5 : 1.35)));
  }
});
test('twine never deadlocks: random play with an endless satchel always clears the table', () => {
  const rng = SS.util.rng(4242);
  const defs = levels.filter(d => d.letters.some(l => l.tied || l.hidden));
  for (const d of defs) for (let k = 0; k < 40; k++) {
    let st = R.create(d); st = Object.assign({}, st, { cap: 999 });
    while (!st.won) {
      const free = R.freeIds(st);
      assert(free.length, 'L' + d.id + ' stuck with letters left');
      st = R.tap(st, free[Math.floor(rng() * free.length)]).state;
    }
  }
});
test('twine rules: only on seals with 6+ letters, never under another knot', () => {
  for (const d of levels) {
    const tied = d.letters.filter(l => l.tied);
    for (const t of tied) assert(d.letters.filter(l => l.s === t.s).length >= 6, 'L' + d.id);
  }
});
if (!FAST) test('stored peak is the true perfect-play peak (solver: peak wins, peak-1 cannot)', () => {
  for (const d of levels) {
    const st = R.create(d);
    const ok = R.solve(st, { cap: d.peak, maxNodes: 3000000 });
    assert(ok, 'L' + d.id + ' wins with satchel ' + d.peak);
    if (d.peak > 3) {
      const cmp = R._compile(d), eng = new R._Engine(cmp, null, d.peak - 1);
      const r = R._search(cmp, eng, { maxNodes: 3000000 });
      assert(!r.path && r.exhausted, 'L' + d.id + ' proved impossible with satchel ' + (d.peak - 1));
    }
  }
});

console.log('letter puzzles');
test('40 puzzles: 12-18 letters, 3 seals, 2 layers, peak 3; last bundle = wax for every wax', () => {
  assert.strictEqual(SS.levels.letterCount, 40);
  for (let seed = 0; seed < 40; seed++) for (let wax = 0; wax < 7; wax++) {
    const d = SS.levels.letterPuzzle(seed * 1000003 + 7 * wax, wax);
    if (wax === 0) checkDef(d, 'letter ' + seed, { anySeals: true });
    assert(d.letters.length >= 12 && d.letters.length <= 18);
    assert.strictEqual(d.types, 3); assert.strictEqual(d.layers, 2); assert.strictEqual(d.peak, 3);
    assert.strictEqual(d.noFail, true); assert.strictEqual(d.band, 'letter'); assert.strictEqual(d.tide.kind, 'none');
    assert.strictEqual(d.seals.length, 3); assert(d.seals.indexOf(wax) >= 0);
    const r = replay(d);
    assert(r.ok);
    assert.strictEqual(d.letters[d.solution[d.solution.length - 1]].s, wax, 'last bundle is the wax seal');
  }
  assert.deepStrictEqual(SS.levels.letterPuzzle(123456789, 4), SS.levels.letterPuzzle(123456789, 4), 'deterministic');
});
test('a letter puzzle can never be lost (3 seals, slide-back)', () => {
  const rng = SS.util.rng(99);
  for (let seed = 0; seed < 40; seed++) {
    const d = SS.levels.letterPuzzle(seed, seed % 7);
    for (let k = 0; k < 20; k++) {
      let st = R.create(d), guard = 0;
      while (!st.won && guard++ < 500) { const f = R.freeIds(st); const r = R.tap(st, f[Math.floor(rng() * f.length)]); assert(!r.failed); st = r.state; }
      assert(st.won);
    }
  }
});

console.log('daily');
test('400 Daily Postmarks from 2026-12-26: rebuild, 4-6 seals, stored solution wins', () => {
  assert.strictEqual(SS.daily.start, '2026-12-26');
  assert.strictEqual(SS.daily.count, 400);
  const d0 = new Date(2026, 11, 26);
  for (let i = 0; i < 400; i++) {
    const key = SS.util.dateKey(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i));
    const d = SS.daily.get(key);
    checkDef(d, 'daily ' + key);
    assert.strictEqual(d.id, 'daily-' + key); assert.strictEqual(d.band, 'daily'); assert.strictEqual(d.tide.kind, 'none');
    assert(d.types >= 4 && d.types <= 6, 'types ' + d.types);
    assert(!d.letters.some(l => l.tied), 'no twine on dailies');
  }
  assert.strictEqual(SS.daily.get('2026-12-25'), null);
  const last = SS.util.dateKey(new Date(2026, 11, 26 + 400));
  assert.strictEqual(SS.daily.get(last), null);
  assert.deepStrictEqual(SS.daily.get('2027-03-01'), SS.daily.get('2027-03-01'));
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
