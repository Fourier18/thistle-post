/* Rules: sorting table, satchel, bundles, face-down letters, parcel stacks, twine, return strip,
   the depth-first solver and the bounded "can this still be won?" check. Build agent A.
   Pure and deterministic: no DOM, no storage at load time; runs under Node 22 and in the browser.

   Board: half-cell grid. An envelope at (x, y) covers cells x..x+1, y..y+1. A letter is covered when a
   letter still on the table with a higher z shares one of its cells. Public state is treated as immutable:
   every change returns new objects. The solver works on a small mutable engine (compile + engine below).

   The gull (levels 46+, def.gull true; build 2, agent E): after every 10th letter tap made while the gull is away,
   it lands on one free table letter, picked by a seeded rule from the def's seed and the landing number, so a
   replay of the same taps lands it on the same letters. That letter can't be taken until one tap on it shoos the
   gull (tap() then returns {shooed: true}; no slot used, no letter moves). It never lands on the last free letter
   of a seal that would finish a bundle in the satchel. The solver, canStillWin and Undo need nothing extra:
   a shoo is always possible, so the gull never changes whether a table can be won. */
(function (SS) {
  'use strict';

  const DEFAULT_CAP = 7;
  const GULL_EVERY = 10;   // letter taps (made while the gull is away) between landings
  const now = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

  // ------------------------------------------------------------------ geometry
  function overlaps(a, b) { return a.x - b.x < 2 && b.x - a.x < 2 && a.y - b.y < 2 && b.y - a.y < 2; }
  function onTable(L) { return !L.gone && !L.inStrip && !L.inSatchel; }
  function coveredIn(letters, L) {
    for (let i = 0; i < letters.length; i++) {
      const M = letters[i];
      if (M !== L && M.z > L.z && onTable(M) && overlaps(M, L)) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ public state
  function create(def) {
    const letters = def.letters.map(l => ({
      id: l.id, s: l.s, x: l.x, y: l.y, z: l.z, hidden: !!l.hidden, tied: !!l.tied,
      gone: false, inStrip: false, inSatchel: false
    }));
    // safety: a face-down letter that starts uncovered is dealt face up
    for (const L of letters) if (L.hidden && !coveredIn(letters, L)) L.hidden = false;
    return {
      def: def, cap: def.cap || DEFAULT_CAP, letters: letters, satchel: [], strip: [],
      bundles: 0, taps: 0, peak: 0, cutSeals: {}, won: false, failed: false,
      gull: gullLevel(def) ? { on: null, taps: 0, n: 0 } : null
    };
  }
  function gullLevel(def) { return !!(def && def.gull && !def.noFail); }

  // ------------------------------------------------------------------ the gull
  // gull state: null on levels without it; else {on: letter id | null, taps: letter taps since it left (0..10),
  // n: landings so far}. Shared by tap() and the bot (tools/bot.js), so both land it on the same letters.
  function isGulled(state, id) { return !!(state && state.gull && state.gull.on === id); }
  // cands: ids of free letters on the table (not in the strip), ascending. sealOf(id) -> seal;
  // inSatchel(seal) -> count; freeOfSeal(seal) -> free letters of that seal (table + strip). Returns id or null.
  function gullChoose(def, landing, cands, sealOf, inSatchel, freeOfSeal) {
    const ok = [];
    for (const id of cands) {
      const s = sealOf(id);
      if (inSatchel(s) === 2 && freeOfSeal(s) <= 1) continue;   // the last free letter that would finish a bundle
      ok.push(id);
    }
    if (!ok.length) return null;
    const seed = ((def && (def.gullSeed != null ? def.gullSeed : def.seed)) >>> 0) || 0x6A11;
    const r = SS.util.rng((seed ^ Math.imul(landing + 1, 0x9E3779B1)) >>> 0)();
    return ok[Math.floor(r * ok.length)];
  }
  function gullPick(state) {
    const cands = [], freeBy = {}, cnt = satchelCounts(state);
    for (const L of state.letters) {
      if (!isFree(state, L.id)) continue;
      freeBy[L.s] = (freeBy[L.s] || 0) + 1;
      if (!L.inStrip) cands.push(L.id);
    }
    return gullChoose(state.def, state.gull.n, cands, id => state.letters[id].s, s => cnt[s] || 0, s => freeBy[s] || 0);
  }
  // after a letter tap: count it while the gull is away; on the 10th, land (if any letter may take it)
  function gullAfterTap(next) {
    const g = next.gull;
    if (!g || g.on != null) return { gull: g, landed: null };
    const taps = Math.min(GULL_EVERY, g.taps + 1);
    if (taps < GULL_EVERY || next.won || next.failed) return { gull: { on: null, taps: taps, n: g.n }, landed: null };
    const pick = gullPick(Object.assign({}, next, { gull: { on: null, taps: taps, n: g.n } }));
    if (pick == null) return { gull: { on: null, taps: taps, n: g.n }, landed: null };   // tries again after the next tap
    return { gull: { on: pick, taps: 0, n: g.n + 1 }, landed: pick };
  }
  function shoo(state, id) {
    const next = Object.assign({}, state, { gull: { on: null, taps: 0, n: state.gull.n } });
    return { state: next, shooed: true, gull: null, bundle: null, revealed: [], cut: [], slidBack: [], won: false, failed: false };
  }

  function isFree(state, id) {
    const L = state.letters[id];
    if (!L || L.gone || L.inSatchel) return false;
    if (L.inStrip) return true;
    if (L.tied && !state.cutSeals[L.s]) return false;
    return !coveredIn(state.letters, L);
  }
  function isTapTarget(state, id) {
    const L = state.letters[id];
    if (!L || L.gone || L.inSatchel) return null;
    if (L.inStrip) return 'free';
    if (coveredIn(state.letters, L)) return 'covered';
    if (L.tied && !state.cutSeals[L.s]) return 'tied';
    return 'free';
  }
  function seen(state, id) { const L = state.letters[id]; return !L ? null : L.hidden ? null : L.s; }
  function freeIds(state) { const out = []; for (const L of state.letters) if (isFree(state, L.id)) out.push(L.id); return out; }
  function isWon(state) { return !!state.won; }
  function isFailed(state) { return !!state.failed; }
  function satchelCounts(state) {
    const c = {};
    for (const id of state.satchel) { const s = state.letters[id].s; c[s] = (c[s] || 0) + 1; }
    return c;
  }

  // Insert after the last satchel letter of the same seal, else at the end.
  function insertInto(satchel, letters, id) {
    const s = letters[id].s;
    let at = -1;
    for (let i = 0; i < satchel.length; i++) if (letters[satchel[i]].s === s) at = i;
    const out = satchel.slice();
    if (at < 0) out.push(id); else out.splice(at + 1, 0, id);
    return out;
  }

  function tap(state, id) {
    if (state.won || state.failed || !isFree(state, id)) return null;
    if (isGulled(state, id)) return shoo(state, id);
    const letters = state.letters.slice();
    const L = Object.assign({}, letters[id]);
    letters[id] = L;
    let strip = state.strip;
    if (L.inStrip) { L.inStrip = false; strip = strip.filter(k => k !== id); }
    L.inSatchel = true; L.hidden = false;
    let satchel = insertInto(state.satchel, letters, id);
    const taps = state.taps + 1;
    const peak = Math.max(state.peak, satchel.length);
    // bundle
    let bundle = null, cutSeals = state.cutSeals, bundles = state.bundles;
    const same = satchel.filter(k => letters[k].s === L.s);
    if (same.length >= 3) {
      const ids = same.slice(0, 3);
      satchel = satchel.filter(k => ids.indexOf(k) < 0);
      for (const k of ids) letters[k] = Object.assign({}, letters[k], { gone: true, inSatchel: false });
      bundle = { seal: L.s, ids: ids };
      bundles++;
      if (!cutSeals[L.s]) { cutSeals = Object.assign({}, cutSeals); cutSeals[L.s] = true; }
    }
    // cut twine of that seal
    const cut = [];
    if (bundle) {
      for (let k = 0; k < letters.length; k++) {
        const M = letters[k];
        if (M.tied && M.s === bundle.seal && !M.gone) { letters[k] = Object.assign({}, M, { tied: false }); cut.push(k); }
      }
    }
    // reveal newly uncovered hidden letters
    const revealed = [];
    for (let k = 0; k < letters.length; k++) {
      const M = letters[k];
      if (M.hidden && onTable(M) && !coveredIn(letters, M)) { letters[k] = Object.assign({}, M, { hidden: false }); revealed.push(k); }
    }
    let won = true;
    for (const M of letters) if (!M.gone) { won = false; break; }
    let failed = false, slidBack = [];
    if (!won && !bundle && satchel.length >= state.cap) {
      if (state.def && state.def.noFail) {
        slidBack = satchel.slice();
        for (const k of slidBack) letters[k] = Object.assign({}, letters[k], { inSatchel: false });
        satchel = [];
      } else failed = true;
    }
    const next = {
      def: state.def, cap: state.cap, letters: letters, satchel: satchel, strip: strip,
      bundles: bundles, taps: taps, peak: peak, cutSeals: cutSeals, won: won, failed: failed,
      gull: state.gull === undefined ? null : state.gull
    };
    const ga = gullAfterTap(next);
    next.gull = ga.gull;
    return { state: next, shooed: false, gull: ga.landed, bundle: bundle, revealed: revealed, cut: cut, slidBack: slidBack, won: won, failed: failed };
  }

  function withPatch(state, patch) { return Object.assign({}, state, patch); }

  function returnToSender(state) {
    if (state.won || !state.satchel.length || state.strip.length) return null;
    const ids = state.satchel.slice(0, 3);
    const letters = state.letters.slice();
    for (const k of ids) letters[k] = Object.assign({}, letters[k], { inSatchel: false, inStrip: true });
    return withPatch(state, { letters: letters, satchel: state.satchel.slice(ids.length), strip: ids, failed: false });
  }
  function extraSlot(state) { return withPatch(state, { cap: state.cap + 1, failed: false }); }

  // Thistle's nose: the taps that finish one bundle soonest from the satchel plus free letters (known seals only).
  function nose(state) {
    if (state.won || state.failed) return null;
    const counts = satchelCounts(state);
    const freeBy = {};
    const strip = new Set(state.strip);
    for (const L of state.letters) {
      if (L.hidden || !isFree(state, L.id) || isGulled(state, L.id)) continue;
      (freeBy[L.s] = freeBy[L.s] || []).push(L);
    }
    let best = null;
    for (const s in freeBy) {
      const need = 3 - (counts[s] || 0);
      const list = freeBy[s];
      if (list.length < need || state.satchel.length + need > state.cap) continue;
      const better = !best || need < best.need || (need === best.need && (+s) < best.s);
      if (better) best = { s: +s, need: need, list: list };
    }
    if (!best) return null;
    const list = best.list.slice().sort((a, b) => (strip.has(b.id) - strip.has(a.id)) || (b.z - a.z) || (a.id - b.id));
    return list.slice(0, best.need).map(L => L.id);
  }

  function humanTime(def) {
    const n = def.letters.length;
    let hidden = 0;
    for (const l of def.letters) if (l.hidden) hidden++;
    let t = n * (0.8 + 0.12 * def.types) + 1.5 * hidden;
    if (gullLevel(def)) t += 0.8 * gullShoos(def);   // a shoo is a plain tap: 0.8 s each, at most one per 10 letters
    return t;
  }
  function gullShoos(def) { return gullLevel(def) ? Math.floor((def.letters.length - 1) / GULL_EVERY) : 0; }

  // ------------------------------------------------------------------ fast engine (solver, canStillWin, bot)
  // compile(def): static cover graph. covers[i] = letters i covers; coverers[i] = letters covering i.
  function compile(def) {
    const ls = def.letters, n = ls.length;
    let types = 0;
    for (const l of ls) if (l.s + 1 > types) types = l.s + 1;
    const covers = [], coverers = [];
    for (let i = 0; i < n; i++) { covers.push([]); coverers.push([]); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i !== j && ls[i].z > ls[j].z && overlaps(ls[i], ls[j])) { covers[i].push(j); coverers[j].push(i); }
    }
    const s = new Int8Array(n), tied = new Uint8Array(n), hidden = new Uint8Array(n);
    for (let i = 0; i < n; i++) { s[i] = ls[i].s; tied[i] = ls[i].tied ? 1 : 0; hidden[i] = ls[i].hidden ? 1 : 0; }
    return { n: n, types: types, s: s, tied: tied, hidden: hidden, covers: covers, coverers: coverers };
  }

  // A mutable play position. from = runtime state (optional): table, strip, satchel, cuts, cap.
  function Engine(cmp, from, cap) {
    const n = cmp.n;
    this.c = cmp;
    this.on = new Uint8Array(n);       // on the table
    this.st = new Uint8Array(n);       // in the return strip
    this.cc = new Int16Array(n);       // coverers still on the table
    this.cnt = new Int8Array(8);       // satchel count per seal
    this.cut = new Uint8Array(8);
    this.tied = new Uint8Array(cmp.tied);
    this.len = 0;
    this.left = 0;                     // letters still on table or strip
    this.cap = cap || DEFAULT_CAP;
    this.w = new Int32Array(Math.max(1, Math.ceil(n / 26)));   // remaining-letter mask in 26-bit words
    if (from) {
      this.cap = cap || from.cap;
      for (const L of from.letters) {
        const i = L.id;
        if (L.inStrip) { this.st[i] = 1; this.left++; }
        else if (!L.gone && !L.inSatchel) { this.on[i] = 1; this.left++; }
        if (L.inSatchel) { this.cnt[L.s]++; this.len++; }
        this.tied[i] = L.tied ? 1 : 0;
      }
      for (const k in from.cutSeals) if (from.cutSeals[k]) this.cut[+k] = 1;
    } else {
      for (let i = 0; i < n; i++) { this.on[i] = 1; this.left++; }
    }
    for (let i = 0; i < n; i++) {
      if (this.on[i] || this.st[i]) this.w[(i / 26) | 0] |= 1 << (i % 26);
      if (this.on[i]) for (const j of cmp.covers[i]) this.cc[j]++;
    }
    for (let i = 0; i < n; i++) if (this.on[i]) { /* cc computed from on-table coverers only */ }
  }
  Engine.prototype.free = function (i) {
    if (this.st[i]) return true;
    return this.on[i] === 1 && this.cc[i] === 0 && (!this.tied[i] || this.cut[this.c.s[i]] === 1);
  };
  // Take letter i. Returns a record for undo; rec.fail = this insert filled the satchel with no bundle.
  Engine.prototype.take = function (i) {
    const c = this.c, s = c.s[i];
    const rec = { i: i, strip: this.st[i], bundled: false, prevCut: this.cut[s], fail: false };
    if (this.st[i]) this.st[i] = 0;
    else { this.on[i] = 0; const cv = c.covers[i]; for (let k = 0; k < cv.length; k++) this.cc[cv[k]]--; }
    this.w[(i / 26) | 0] &= ~(1 << (i % 26));
    this.left--;
    this.cnt[s]++; this.len++;
    if (this.cnt[s] === 3) { this.cnt[s] = 0; this.len -= 3; rec.bundled = true; this.cut[s] = 1; }
    else if (this.len >= this.cap) rec.fail = true;
    return rec;
  };
  Engine.prototype.untake = function (rec) {
    const c = this.c, i = rec.i, s = c.s[i];
    if (rec.bundled) { this.cnt[s] = 3; this.len += 3; this.cut[s] = rec.prevCut; }
    this.cnt[s]--; this.len--;
    this.left++;
    this.w[(i / 26) | 0] |= 1 << (i % 26);
    if (rec.strip) this.st[i] = 1;
    else { this.on[i] = 1; const cv = c.covers[i]; for (let k = 0; k < cv.length; k++) this.cc[cv[k]]++; }
  };
  Engine.prototype.freeList = function () {
    const out = [];
    for (let i = 0; i < this.c.n; i++) if (this.free(i)) out.push(i);
    return out;
  };
  // Letters that would become free (uncovered) if i were taken now.
  Engine.prototype.wouldFree = function (i) {
    const out = [], cv = this.c.covers[i];
    for (let k = 0; k < cv.length; k++) { const j = cv[k]; if (this.on[j] && this.cc[j] === 1) out.push(j); }
    return out;
  };

  // Memo of dead positions keyed by the remaining-letter mask (start and cap fixed within one search).
  function DeadSet() { this.m = new Map(); this.size = 0; }
  DeadSet.prototype.key = function (w) {
    // pack up to 2 words exactly into one number; further words go into a string suffix
    let k = w[0] + (w.length > 1 ? w[1] * 67108864 : 0);
    if (w.length <= 2) return k;
    let s = '' + k;
    for (let i = 2; i < w.length; i++) s += ',' + w[i];
    return s;
  };
  DeadSet.prototype.has = function (w) { return this.m.has(this.key(w)); };
  DeadSet.prototype.add = function (w) { this.m.set(this.key(w), 1); this.size++; };

  // Depth-first search. Returns {path, nodes, exhausted} ; path null when none found.
  function search(cmp, eng, opts) {
    const maxNodes = opts.maxNodes || 500000, maxMs = opts.maxMs || 0;
    const t0 = maxMs ? now() : 0;
    const dead = new DeadSet();
    const path = [];
    let nodes = 0, aborted = false;
    const s = cmp.s;
    const freeSeal = new Int8Array(8);

    function order(free) {
      // score: complete a bundle > match the satchel > start a seal with free partners; uncovering breaks ties
      for (let k = 0; k < 8; k++) freeSeal[k] = 0;
      for (const i of free) freeSeal[s[i]]++;
      const seenLeaf = {};
      const out = [];
      for (const i of free) {
        const si = s[i];
        const unc = eng.wouldFree(i).length;
        if (unc === 0) {           // interchangeable leaves of the same seal: try only one
          if (seenLeaf[si]) continue;
          seenLeaf[si] = 1;
        }
        const k = eng.cnt[si];
        let sc = k === 2 ? 3000 : k === 1 ? 2000 : 1000;
        if (k === 0 && freeSeal[si] >= 3) sc += 300;
        else if (k === 1 && freeSeal[si] >= 2) sc += 300;
        sc += unc * 20;
        out.push(sc * 128 + i);
      }
      out.sort((a, b) => b - a);
      for (let k = 0; k < out.length; k++) out[k] = out[k] & 127;
      return out;
    }

    function dfs() {
      if (eng.left === 0) return true;
      if (dead.has(eng.w)) return false;
      const free = eng.freeList();
      if (!free.length) { dead.add(eng.w); return false; }
      const cand = order(free);
      for (let k = 0; k < cand.length; k++) {
        if (++nodes > maxNodes || (maxMs && (nodes & 511) === 0 && now() - t0 > maxMs)) { aborted = true; return false; }
        const rec = eng.take(cand[k]);
        if (!rec.fail) {
          path.push(cand[k]);
          if (dfs()) return true;
          path.pop();
        }
        eng.untake(rec);
        if (aborted) return false;
      }
      dead.add(eng.w);
      return false;
    }
    const ok = dfs();
    return { path: ok ? path.slice() : null, nodes: nodes, exhausted: !ok && !aborted };
  }

  function solve(state, opts) {
    opts = opts || {};
    const cmp = compile(state.def);
    const eng = new Engine(cmp, state, opts.cap);
    if (eng.len >= eng.cap) return null;
    const r = search(cmp, eng, { maxNodes: opts.maxNodes || 500000, maxMs: opts.maxMs || 0 });
    return r.path;
  }

  // true / false / null (undecided within the budget). A failed state is judged after one extra slot.
  function canStillWin(state, opts) {
    opts = opts || {};
    if (state.won) return true;
    const st = state.failed ? extraSlot(state) : state;
    const cmp = compile(st.def);
    const eng = new Engine(cmp, st, opts.cap);
    if (eng.len >= eng.cap) return false;
    const r = search(cmp, eng, { maxNodes: opts.maxNodes || 50000, maxMs: opts.maxMs == null ? 150 : opts.maxMs });
    if (r.path) return true;
    return r.exhausted ? false : null;
  }

  SS.rules = {
    DEFAULT_CAP: DEFAULT_CAP, GULL_EVERY: GULL_EVERY,
    create: create, isFree: isFree, isTapTarget: isTapTarget, seen: seen, tap: tap, isGulled: isGulled, gullShoos: gullShoos,
    returnToSender: returnToSender, extraSlot: extraSlot, nose: nose,
    isWon: isWon, isFailed: isFailed, freeIds: freeIds, satchelCounts: satchelCounts,
    solve: solve, canStillWin: canStillWin, humanTime: humanTime,
    // for tools (bot, generator, tests); not part of the UI contract
    _compile: compile, _Engine: Engine, _search: search, _overlaps: overlaps, _gullChoose: gullChoose
  };
})(globalThis.SS = globalThis.SS || {});
