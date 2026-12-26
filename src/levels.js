/* Levels 1-60 and the 40 sealed-letter puzzles. Build agent A (1-45), agent E (46-60 and the gull, build 2).
   Every table is rebuilt in code from a short record (seed + dials) by the deterministic builder below,
   the same builder tools/gen-levels.js used when it picked, solved and bot-rated each record offline.
   Letter ids are in the order of one winning solution, so def.solution is [0, 1, ..., n-1].
   A checksum per record catches any drift between this builder and the rated data (tools/test-rules.js).
   Pure: no DOM or storage; runs under Node 22 and in the browser. Uses SS.util.rng for all randomness. */
(function (SS) {
  'use strict';

  const COLS = 12;
  const SHAPES = ['heap', 'fan', 'trays', 'heart', 'diamond', 'pyramid', 'arch', 'ring', 'cross', 'wave',
    'hourglass', 'butterfly', 'columns', 'shelves', 'crown'];

  // ------------------------------------------------------------------ shapes (cell masks, no trig: deterministic)
  function tri(t) { const f = ((t % 2) + 2) % 2; return 1 - 2 * Math.abs(f - 1); }  // -1..1 triangle wave
  function inShape(shape, cx, cy, R, tier, h) {
    let u = ((cx + 0.5) / COLS) * 2 - 1, v = ((cy + 0.5) / R) * 2 - 1;
    void tier;
    switch (shape) {
      case 'heap': return u * u + v * v <= 1.0 + 0.3 * (h(cx, cy) - 0.5);
      case 'fan': { const dv = (v - 1.2) * 0.52, r = u * u + dv * dv; return v <= 1 && r >= 0.08 && r <= 1.15; }
      case 'trays': return Math.abs(u) > 0.1 && Math.abs(v) <= 1;
      case 'heart': { const X = u * 1.12, Y = -v * 1.15 + 0.22, a = X * X + Y * Y - 1; return a * a * a - X * X * Y * Y * Y <= 0; }
      case 'diamond': return Math.abs(u) + Math.abs(v) <= 1.28;
      case 'pyramid': return Math.abs(u) <= (v + 1.12) / 1.9;
      case 'arch': { const dv = (v - 1.0) * 0.52, r = u * u + dv * dv; return r >= 0.22 && r <= 1.04; }
      case 'ring': { const r = u * u + v * v; return r >= 0.2 && r <= 1.06; }
      case 'cross': return Math.abs(u) <= 0.36 || Math.abs(v) <= 0.3;
      case 'wave': return Math.abs(v - 0.42 * tri(u * 1.6 + 0.5)) <= 0.58;
      case 'hourglass': return Math.abs(u) <= Math.abs(v) * 0.85 + 0.3;
      case 'butterfly': return Math.abs(v) <= Math.abs(u) * 0.9 + 0.28;
      case 'columns': return cx <= 3 || cx >= 8 || (cx >= 5 && cx <= 6);
      case 'shelves': return (cy % 5) !== 4;
      case 'crown': return v >= -0.3 || cx <= 1 || (cx >= 5 && cx <= 6) || cx >= 10;
      default: return true;
    }
  }

  // ------------------------------------------------------------------ builder
  // Reverse construction: letters are placed in the reverse of one winning tap order, each new letter on top
  // of what is already there. The letters lying free after each placement are exactly the free letters a
  // player has at that point of the solution, so the dial F (letters free at once) and the seal sequence's
  // interleave (dial P, the solution's satchel peak) set the difficulty.
  // p: {seed, shape, R rows, n letters, t seal types, L max letters on one cell, P solution peak,
  //     q interleave 0..9, F free letters wanted, fd face-down, st parcel stacks, ss stack size, tw twine-tied}
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function cellBits(a, b) { // bits (of a's 4 cells: 0 TL, 1 TR, 2 BL, 3 BR) that b covers
    let m = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const cx = a.x + dx, cy = a.y + dy;
      if (cx >= b.x && cx <= b.x + 1 && cy >= b.y && cy <= b.y + 1) m |= 1 << (dy * 2 + dx);
    }
    return m;
  }
  const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
  const ov = (a, b) => a.x - b.x < 2 && b.x - a.x < 2 && a.y - b.y < 2 && b.y - a.y < 2;

  function sealSequence(n, t, P, q, rng) {
    const T = n / 3;
    const left = new Array(t).fill(Math.floor(T / t));
    const extra = shuffle([...Array(t).keys()], rng).slice(0, T - Math.floor(T / t) * t);
    for (const e of extra) left[e]++;
    const open = [];   // {s, k}
    const seq = [];
    const safe = (o) => {
      const a = o.map(x => x.k).sort((x, y) => y - x);
      let occ = a.reduce((x, y) => x + y, 0);
      for (const k of a) { if (occ + 3 - k > P) return false; occ -= k; }
      return true;
    };
    while (seq.length < n) {
      const occ = open.reduce((x, y) => x + y.k, 0);
      const conts = [];
      for (let j = 0; j < open.length; j++) {
        const k = open[j].k;
        if (k === 2) { conts.push(j); continue; }
        if (occ + 1 >= P) continue;
        const o2 = open.map((x, i) => i === j ? { k: x.k + 1 } : x);
        if (safe(o2)) conts.push(j);
      }
      const avail = [];
      if (occ + 1 < P) for (let s = 0; s < t; s++) if (left[s] > 0 && !open.some(x => x.s === s)) avail.push(s);
      let canOpen = avail.length > 0 && safe(open.concat([{ k: 1 }]));
      let s;
      if (canOpen && (!conts.length || rng() < q / 10)) {
        let tot = 0; for (const a of avail) tot += left[a];
        let r = rng() * tot; s = avail[avail.length - 1];
        for (const a of avail) { r -= left[a]; if (r < 0) { s = a; break; } }
        left[s]--; open.push({ s: s, k: 1 });
      } else {
        const j = conts[Math.floor(rng() * conts.length)];
        s = open[j].s; open[j].k++;
        if (open[j].k === 3) open.splice(j, 1);
      }
      seq.push(s);
    }
    return seq;
  }

  function build(p) {
    const rng = SS.util.rng(p.seed);
    const n = p.n, R = p.R, shape = SHAPES[p.shape];
    if (n % 3 || n < 3 * p.t || !shape) return null;
    const hseed = (p.seed ^ 0x9E3779B9) >>> 0;
    const h = (cx, cy) => SS.util.rng((hseed + cx * 7919 + cy * 104729) >>> 0)();
    const inMask = [];
    for (let y = 0; y < R; y++) { const row = []; for (let x = 0; x < COLS; x++) row.push(inShape(shape, x, y, R, 0, h)); inMask.push(row); }
    const spots = [];
    for (let y = 0; y <= R - 2; y++) for (let x = 0; x <= COLS - 2; x++) {
      if (inMask[y][x] && inMask[y][x + 1] && inMask[y + 1][x] && inMask[y + 1][x + 1]) spots.push({ x: x, y: y });
    }
    if (!spots.length) return null;
    const depth = [];
    for (let y = 0; y < R; y++) depth.push(new Array(COLS).fill(0));
    const placed = [];      // in placing order = reverse tap order; later = higher
    const byPos = {};       // spot index -> letters placed there (for quick overlap tests)
    const exposed = new Set();
    // which placements become parcel stacks (on top of an exposed letter, same spot)
    const stackAt = new Set();
    {
      const slotsIdx = [];
      for (let k = 6; k < n - 6; k++) slotsIdx.push(k);
      shuffle(slotsIdx, rng);
      let used = 0;
      for (const k of slotsIdx) {
        if (used >= p.st) break;
        let clash = false;
        for (let j = 0; j < p.ss; j++) if (stackAt.has(k + j) || stackAt.has(k - 1 - j)) clash = true;
        if (clash) continue;
        for (let j = 1; j < p.ss; j++) stackAt.add(k + j);   // placements k+1.. go exactly on placement k
        used++;
      }
      if (used < p.st) return null;
    }
    for (let k = 0; k < n; k++) {
      let best = null, bestSc = -Infinity;
      if (stackAt.has(k)) {
        const b = placed[k - 1];
        if (!exposed.has(b)) return null;
        best = { x: b.x, y: b.y, hits: [], over: [b], stack: true };
      } else {
        const ex = exposed.size;
        const want = ex < p.F ? 0 : ex > p.F ? 2 : 1;
        for (const c of spots) {
          let ok = true, e = 0, overN = 0, fresh = 0;
          for (let dy = 0; dy < 2 && ok; dy++) for (let dx = 0; dx < 2 && ok; dx++) {
            const d = depth[c.y + dy][c.x + dx];
            if (d >= p.L) ok = false; else if (d === 0) fresh++;
          }
          if (!ok) continue;
          const hits = [];
          for (let py = c.y - 1; py <= c.y + 1 && ok; py++) for (let px = c.x - 1; px <= c.x + 1 && ok; px++) {
            if (px < 0 || py < 0 || px > COLS - 2) continue;
            const here = byPos[py * COLS + px];
            if (!here) continue;
            for (const b of here) {
            if (b.x === c.x && b.y === c.y) { ok = false; break; }
            const nm = b.cov | cellBits(b, c);
            if (!b.hidden && 4 - BITS[nm] < 1) { ok = false; break; }
            hits.push([b, nm]); overN++;
            if (exposed.has(b)) e++;
            }
          }
          if (!ok) continue;
          if (want > 0 && overN === 0 && placed.length > 0) continue;
          let sc = -Math.abs(e - want) * 10 + fresh * 2 + rng() * 3;
          for (const hm of hits) if (4 - BITS[hm[1]] >= 2) sc += 1;
          if (sc > bestSc) { bestSc = sc; best = { x: c.x, y: c.y, hits: hits }; }
        }
        if (!best) return null;
      }
      const L = { x: best.x, y: best.y, cov: 0, k: k, hidden: false, stack: !!best.stack };
      if (best.stack) { const b = best.over[0]; b.cov = 15; b.hidden = true; b.stackMember = true; L.stackTop = true; b.stackTop = false; exposed.delete(b); }
      for (const hm of best.hits) { hm[0].cov = hm[1]; exposed.delete(hm[0]); }
      if (!best.stack) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) depth[best.y + dy][best.x + dx]++;   // a parcel stack counts as one layer
      placed.push(L);
      (byPos[L.y * COLS + L.x] = byPos[L.y * COLS + L.x] || []).push(L);
      exposed.add(L);
    }
    // z (draw order): above everything it overlaps that was placed before it
    for (let i = 0; i < n; i++) {
      const a = placed[i];
      let z = 0;
      for (let py = a.y - 1; py <= a.y + 1; py++) for (let px = a.x - 1; px <= a.x + 1; px++) {
        const here = byPos[py * COLS + px];
        if (here) for (const b of here) if (b.k < a.k && b.z + 1 > z) z = b.z + 1;
      }
      a.z = z;
    }
    // forward tap order = reverse placing order
    const Lf = placed.slice().reverse();
    const N = n;
    const covers = [];
    for (let i = 0; i < N; i++) covers.push([]);
    const initCov = new Int16Array(N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j && Lf[i].z > Lf[j].z && ov(Lf[i], Lf[j])) { covers[i].push(j); initCov[j]++; }
    const seq = sealSequence(n, p.t, p.P, p.q, rng);
    for (let i = 0; i < N; i++) Lf[i].s = seq[i];
    const seenS = new Array(8).fill(0);
    for (const l of Lf) { l.trip = Math.floor(seenS[l.s] / 3); seenS[l.s]++; }
    // face-down letters: covered at the start, not in stacks
    const fdC = shuffle(Lf.filter((l, i) => !l.hidden && !l.stack && !l.stackMember && initCov[i] > 0), rng);
    if (fdC.length < p.fd) return null;
    for (let k = 0; k < p.fd; k++) fdC[k].hidden = true;
    // twine: second or later triple of a seal; >=3 untied letters of that seal never under twine
    if (p.tw) {
      const twC = shuffle(Lf.filter(l => !l.hidden && !l.stack && !l.stackMember && l.trip >= 1), rng);
      let made = 0;
      const okTwine = () => {
        const under = new Uint8Array(N), st = [];
        for (let i = 0; i < N; i++) if (Lf[i].tied) st.push(i);
        while (st.length) { const i = st.pop(); for (const j of covers[i]) if (!under[j]) { under[j] = 1; st.push(j); } }
        const sealsT = new Set(Lf.filter(l => l.tied).map(l => l.s));
        for (const s of sealsT) {
          let c = 0;
          for (let i = 0; i < N; i++) if (Lf[i].s === s && !Lf[i].tied && !under[i]) c++;
          if (c < 3) return false;
        }
        for (let i = 0; i < N; i++) if (Lf[i].tied && under[i]) return false;   // knots never under knots
        return true;
      };
      for (const l of twC) {
        if (made >= p.tw) break;
        l.tied = true;
        if (okTwine()) made++; else l.tied = false;
      }
      if (made < p.tw) return null;
    }
    // trim the empty top rows and centre the table across the 12 columns
    let minX = 99, maxX = 0, minY = 99;
    for (const l of Lf) { if (l.x < minX) minX = l.x; if (l.x > maxX) maxX = l.x; if (l.y < minY) minY = l.y; }
    const dxs = Math.floor((COLS - (maxX + 2 - minX)) / 2) - minX;
    const letters = Lf.map((l, i) => ({ id: i, s: l.s, x: l.x + dxs, y: l.y - minY, z: l.z, hidden: !!l.hidden, tied: !!l.tied }));
    let layers = 0;
    for (let y = 0; y < R; y++) for (let x = 0; x < COLS; x++) if (depth[y][x] > layers) layers = depth[y][x];
    let rows = 0;
    for (const l of letters) if (l.y + 2 > rows) rows = l.y + 2;
    return {
      cols: COLS, rows: rows, types: p.t, letters: letters, layers: layers, shape: shape,
      solution: letters.map(l => l.id), par: N
    };
  }

  function checksum(def) {
    let h = 2166136261 >>> 0;
    for (const l of def.letters) {
      const v = [l.s, l.x, l.y, l.z, l.hidden ? 1 : 0, l.tied ? 1 : 0];
      for (const x of v) { h ^= x + 1; h = Math.imul(h, 16777619) >>> 0; }
    }
    return h % 1679616;   // 4 base-36 chars
  }

  // ------------------------------------------------------------------ records
  const FIELDS = ['seed', 'shape', 'R', 'n', 't', 'L', 'P', 'q', 'F', 'fd', 'st', 'ss', 'tw', 'peak', 'chk'];
  function decodeRec(str) {
    const a = str.split('.'), o = {};
    FIELDS.forEach((f, i) => { o[f] = parseInt(a[i] || '0', 36); });
    return o;
  }
  function encodeRec(o) { return FIELDS.map(f => (o[f] || 0).toString(36)).join('.'); }
  function fromRec(str) {
    const r = decodeRec(str);
    const def = build(r);
    if (!def) return null;
    def.peak = r.peak; def.seed = r.seed; def.chk = r.chk; def.chkOk = checksum(def) === r.chk;
    return def;
  }

  // ------------------------------------------------------------------ schedule (bands, pieces, tide ladder)
  const SPIKES = { 9: 1, 14: 1, 19: 1, 24: 1, 30: 1, 35: 1, 40: 1, 45: 1, 50: 1, 55: 1, 60: 1 };
  const BREATHERS = { 10: 1, 15: 1, 20: 1, 25: 1, 31: 1, 41: 1, 51: 1, 56: 1 };
  const GULL_FROM = 46;   // levels 46+ have the gull (def.gull true); 46 is its demo
  function schedule(n) {
    const band = n <= 3 ? 'tutorial' : n <= 15 ? 'easy' : n <= 30 ? 'normal' : 'hard';
    let role = n <= 3 ? 'tutorial' : SPIKES[n] ? 'spike' : BREATHERS[n] ? 'breather' : 'core';
    let intro = null;
    if (n === 16) { role = 'demo'; intro = 'facedown'; }
    if (n === 26) { role = 'demo'; intro = 'stack'; }
    if (n === 36) { role = 'demo'; intro = 'twine'; }
    if (n === GULL_FROM) { role = 'demo'; intro = 'gull'; }
    if (n === 17 || n === 18 || n === 27 || n === 28 || n === 37 || n === 38 || n === 47 || n === 48) role = 'practice';
    const quiet = role === 'demo' || role === 'practice';
    const tideKind = n <= 10 || quiet ? 'none' : n <= 24 ? 'bonus' : 'limit';
    return { band: band, role: role, intro: intro, tideKind: tideKind };
  }
  function tideFor(n, def, kind) {
    if (kind === 'none') return { kind: 'none', target: null, limit: null };
    const t = SS.rules && SS.rules.humanTime ? SS.rules.humanTime(def) : def.letters.length * (0.8 + 0.12 * def.types);
    const target = Math.round(t);
    if (kind === 'bonus') return { kind: 'bonus', target: target, limit: null };
    return { kind: 'limit', target: target, limit: Math.round(t * (n <= 40 ? 1.5 : 1.35)) };
  }
  // Hand pointer: the solution's first bundle; on a new piece, the taps up to the first reveal / cut.
  // The gull's demo: the solution's taps up to the gull's first landing, then the letter it sits on (one tap shoos it;
  // the same letter is taken by its next tap in the solution, so the hand ends on the shoo).
  function handFor(def, intro) {
    if (!intro) return def.solution.slice(0, 3);
    if (!SS.rules) return def.solution.slice(0, 3);
    let st = SS.rules.create(def);
    const out = [];
    for (const id of def.solution) {
      const r = SS.rules.tap(st, id);
      if (!r) break;
      out.push(id); st = r.state;
      if (intro === 'gull') { if (r.gull != null) { out.push(r.gull); break; } continue; }
      if ((intro === 'twine' ? r.cut.length : r.revealed.length) > 0 || out.length >= 9) break;
    }
    return out;
  }
  function finishLevel(n, def) {
    const sc = schedule(n);
    def.id = n; def.band = sc.band; def.role = sc.role; def.intro = sc.intro;
    if (n >= GULL_FROM) def.gull = true;
    def.tide = tideFor(n, def, sc.tideKind);
    def.noFail = false; def.cap = 7;
    if (sc.role === 'tutorial' || sc.role === 'demo') def.hand = handFor(def, sc.intro);
    return def;
  }

  // GENERATED DATA (tools/gen-levels.js). One record per level: seed.shape.R.n.t.L.P.q.F.fd.st.ss.tw.peak.chk (base 36)
  /*LEVELS*/
  const LEVELS = [
    "9wowcr.a.a.9.2.2.3.6.4.0.0.2.0.3.h6ub","m49pph.7.a.c.3.2.3.6.4.0.0.2.0.3.ydrw","pg0qjl.2.a.c.3.2.3.6.4.0.0.2.0.3.sdcz",
    "1zakpf.4.c.r.4.3.4.7.9.0.0.2.0.3.k7xh","pxs3ly.d.e.x.4.2.4.9.6.0.0.2.0.3.p298","t5rfmf.e.c.r.4.2.4.9.6.0.0.2.0.4.6cf5",
    "wrpusq.5.c.u.4.3.4.9.6.0.0.2.0.3.4ce9","fkss4e.0.e.10.4.3.4.9.6.0.0.2.0.3.dngv","b8ddj1.6.e.10.4.3.4.9.6.0.0.2.0.3.6nc1",
    "8use6x.3.e.13.4.3.4.9.6.0.0.2.0.4.j4tp","ehlx8x.a.e.16.5.2.4.8.7.0.0.2.0.3.c3z4","13ihdg.4.e.13.5.3.4.6.a.0.0.2.0.3.915d",
    "4to6y1.0.e.19.5.3.4.8.8.0.0.2.0.3.9hv9","f490ip.2.e.19.5.3.4.8.8.0.0.2.0.3.ygnk","icnuzy.e.e.19.5.2.4.7.9.0.0.2.0.3.3jka",
    "jai9o1.5.e.16.5.4.5.6.9.5.0.2.0.4.xrvq","4xv62f.6.e.16.5.4.5.8.5.4.0.2.0.5.4z69","w7zn4h.b.g.1c.5.4.5.7.8.7.0.2.0.4.g2gh",
    "6jlwlq.0.g.1f.5.4.6.9.4.3.0.2.0.5.ialt","moey7n.c.e.16.5.3.5.6.9.6.0.2.0.4.nfdh","7dvy9u.2.g.1c.5.4.5.7.7.5.0.2.0.4.jfx4",
    "mlau6b.b.g.1i.5.3.5.7.8.3.0.2.0.4.s8ch","94oapd.1.g.1i.6.3.5.6.9.7.0.2.0.4.cpjw","j9z81k.4.g.1l.6.3.5.8.6.3.0.2.0.4.6dgv",
    "5old55.5.e.19.6.4.5.6.9.6.0.2.0.4.fw72","p3ait6.a.e.16.5.3.4.5.b.0.3.3.0.4.oy8c","tvj69j.c.g.1r.6.4.4.5.b.5.3.2.0.4.e2xl",
    "3jl7g6.1.g.1r.6.3.5.7.8.5.2.3.0.4.k6ku","c1ifef.0.g.1r.6.3.5.6.8.8.2.2.0.4.u8w9","3w47cc.2.g.1r.6.4.5.7.7.3.3.3.0.4.9zss",
    "4nbl72.a.g.1o.6.5.5.6.a.a.1.2.0.4.fn13","1czde.b.g.1l.6.4.5.5.b.7.2.3.0.4.dxf7","45pncg.e.g.1r.6.5.6.8.6.6.2.2.0.5.4orr",
    "cl0oq1.1.g.1o.6.4.5.6.a.a.1.3.0.4.fixu","psazge.4.g.1u.6.4.6.7.8.9.2.2.0.5.u69","n5isao.b.g.1l.6.4.5.5.b.0.0.3.3.4.1vhh",
    "tfygdb.3.g.1x.6.5.5.6.9.9.3.2.3.4.1503","1exrcn.e.g.20.6.4.5.5.c.4.3.3.3.4.fsfz","8s6yns.2.g.1x.7.4.5.5.d.4.3.2.4.4.ficx",
    "10ecba.0.g.20.7.5.5.6.b.a.3.3.2.4.27fz","o5d592.a.g.1l.6.5.5.6.a.8.3.2.5.4.zzd9","1iq10u.3.g.20.7.4.5.5.b.8.2.3.3.4.ljv2",
    "jxjwkd.4.g.23.7.5.5.5.c.7.3.2.4.4.v22c","1vwnp6.0.g.26.7.5.5.6.a.5.3.3.2.4.isod","6yark2.e.g.26.7.5.5.6.a.a.2.2.3.4.z5ch",
    "8cw9pe.1.g.1u.7.6.6.9.6.0.0.3.0.5.k030","1ciksk.3.g.1u.7.5.6.8.4.4.3.2.2.5.fatp","pkv2ov.a.g.1x.7.5.6.8.6.8.3.2.2.5.xmyn",
    "v7dsyy.1.g.1x.7.5.5.8.5.4.3.2.4.5.630z","jfxk15.e.g.20.7.5.6.8.4.8.2.3.3.5.km60","w0f2hx.a.g.1u.7.6.6.9.5.8.1.3.3.5.uo27",
    "wq9td.3.g.20.7.6.5.7.6.7.3.3.2.5.v0oe","b6d5i.2.g.23.7.6.6.9.5.4.2.3.4.5.h7im","5xiuxd.4.g.23.7.6.5.8.5.6.3.3.4.5.ri0u",
    "7xh77h.e.g.26.7.6.5.8.4.4.3.3.4.5.jyjs","abo90e.0.g.20.7.6.5.7.5.4.2.3.3.5.8adk","w0at2c.2.g.23.7.6.6.7.4.3.3.3.2.5.87mi",
    "l8anou.4.g.26.7.5.5.8.4.3.3.3.3.5.cx3r","lcqx6g.0.g.26.7.5.6.7.5.3.3.2.2.5.baqn","9kimr1.2.g.26.7.5.6.9.5.8.1.3.3.5.ptvu"
  ];
  /*END LEVELS*/
  /*LETTERS*/
  const LETTERS = [
    "hzv9a8.1.a.i.3.2.3.5.5.0.0.2.0.3.7x69","8gyhyu.7.a.f.3.2.3.5.5.0.0.2.0.3.rbho","5yfhr7.d.a.c.3.2.3.5.5.0.0.2.0.3.h597","rso9qc.3.a.c.3.2.3.5.5.0.0.2.0.3.x3ho","d1w6tj.8.a.f.3.2.3.4.5.0.0.2.0.3.8l5m",
    "7xw95p.4.a.i.3.2.3.5.5.0.0.2.0.3.4k2o","ek3uv4.c.a.f.3.2.3.5.5.0.0.2.0.3.fh0b","c732hv.e.a.i.3.2.3.5.5.0.0.2.0.3.jbry","f5vo0g.a.a.c.3.2.3.5.5.0.0.2.0.3.6qxz","dyuc5p.7.a.c.3.2.3.5.5.0.0.2.0.3.n3ms",
    "wbtkee.d.a.c.3.2.3.5.5.0.0.2.0.3.nfm","ccza9s.8.a.c.3.2.3.5.5.0.0.2.0.3.san7","6w9exk.a.a.c.3.2.3.5.5.0.0.2.0.3.jwzb","bh48az.2.a.f.3.2.3.4.5.0.0.2.0.3.62ez","pvax74.d.a.f.3.2.3.5.5.0.0.2.0.3.ba6s",
    "j5h3j9.5.a.f.3.2.3.5.5.0.0.2.0.3.jr4a","mii8o9.8.a.f.3.2.3.5.5.0.0.2.0.3.yyyy","8h5zu7.e.a.c.3.2.3.5.5.0.0.2.0.3.8cob","edn1yq.5.a.f.3.2.3.5.5.0.0.2.0.3.9sov","q9cfit.8.a.i.3.2.3.5.5.0.0.2.0.3.bdig",
    "qe15tl.a.a.f.3.2.3.5.5.0.0.2.0.3.k67s","wdp4f5.2.a.i.3.2.3.5.5.0.0.2.0.3.42ju","umfoj9.2.a.i.3.2.3.5.5.0.0.2.0.3.1r2g","gwybjo.e.a.f.3.2.3.5.5.0.0.2.0.3.spzo","g8lq0b.0.a.i.3.2.3.4.5.0.0.2.0.3.v0rj",
    "h6ppiz.e.a.f.3.2.3.5.5.0.0.2.0.3.oqrv","q3wzqg.1.a.c.3.2.3.5.5.0.0.2.0.3.ycxc","qhmy46.c.a.c.3.2.3.5.5.0.0.2.0.3.wzh0","r3bn7l.3.a.c.3.2.3.5.5.0.0.2.0.3.sova","bdedi3.0.a.i.3.2.3.5.5.0.0.2.0.3.j8v2",
    "besmbj.a.a.f.3.2.3.5.5.0.0.2.0.3.y60u","44zx20.a.a.f.3.2.3.5.5.0.0.2.0.3.yvnu","9endgx.9.a.c.3.2.3.5.5.0.0.2.0.3.vqto","hy93l2.a.a.i.3.2.3.5.5.0.0.2.0.3.5o63","2k2bdm.a.a.i.3.2.3.5.5.0.0.2.0.3.cqwp",
    "9gqout.8.a.c.3.2.3.5.5.0.0.2.0.3.5cje","q11iuk.6.a.c.3.2.3.5.5.0.0.2.0.3.j15f","j0640k.e.a.i.3.2.3.5.5.0.0.2.0.3.k9og","nk64lc.2.a.c.3.2.3.5.5.0.0.2.0.3.umtn","a1wlb5.a.a.i.3.2.3.5.5.0.0.2.0.3.25y6"
  ];
  /*END LETTERS*/

  const cache = [];
  function get(n) {
    if (!(n >= 1 && n <= LEVELS.length)) return null;
    if (!cache[n]) cache[n] = finishLevel(n, fromRec(LEVELS[n - 1]));
    return JSON.parse(JSON.stringify(cache[n]));
  }
  let packCache = null;

  const lcache = [];
  // A sealed letter's puzzle: pick by seed, recolour so the LAST bundle is the letter's wax seal.
  function letterPuzzle(seed, waxSeal) {
    const k = ((Math.floor(+seed || 0) % LETTERS.length) + LETTERS.length) % LETTERS.length;
    if (!lcache[k]) lcache[k] = fromRec(LETTERS[k]);
    const base = JSON.parse(JSON.stringify(lcache[k]));
    const wax = ((waxSeal | 0) % 7 + 7) % 7;
    const last = base.letters[base.solution[base.solution.length - 1]].s;
    const others = [0, 1, 2, 3, 4, 5, 6].filter(s => s !== wax);
    const rng = SS.util.rng(((seed >>> 0) ^ 0x51ED270B) >>> 0);
    shuffle(others, rng);
    const map = {}; let o = 0;
    for (let s = 0; s < base.types; s++) map[s] = (s === last) ? wax : others[o++];
    for (const l of base.letters) l.s = map[l.s];
    base.id = 'letter-' + k; base.band = 'letter'; base.role = 'letter'; base.intro = null;
    base.seals = Object.keys(map).map(k2 => map[k2]).sort((a, b) => a - b);
    base.noFail = true; base.cap = 7; base.peak = 3;
    base.tide = { kind: 'none', target: null, limit: null };
    return base;
  }

  SS.levels = {
    get count() { return LEVELS.length; },
    get pack() {
      if (!packCache) { packCache = []; for (let n = 1; n <= LEVELS.length; n++) packCache.push(get(n)); }
      return packCache;
    },
    get: get,
    GULL_FROM: GULL_FROM,
    letterPuzzle: letterPuzzle,
    letterCount: LETTERS.length,
    // for daily.js and tools
    SHAPES: SHAPES, build: build, checksum: checksum, fromRec: fromRec, encodeRec: encodeRec, decodeRec: decodeRec,
    schedule: schedule, tideFor: tideFor, handFor: handFor, finishLevel: finishLevel,
    _records: { levels: LEVELS, letters: LETTERS }
  };
})(globalThis.SS = globalThis.SS || {});
