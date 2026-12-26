/* Audio: every sound synthesised with Web Audio (no samples), plus vibration. OWNER: agent D.
   Engine ported from Jarlight (lazy AudioContext on the first gesture, lookahead scheduler on the audio clock,
   voice limits, ducking, suspend when hidden; never throws). New music and sounds for this game.

   Graph:  sfx voices -> sfx bus -------------------------------------------\
           voices -> reverb send -> convolver -> return --------------------> compressor -> master -> speakers
           music (fiddle, accordion, whistle, bass, frame drum) -> instance bus -> music bus -> duck --/

   Music: a lively 6/8 ceilidh jig in D major. Two original tunes in AABB form (32 bars each) alternate, so the
   loop is about a minute long, with ornaments (cuts and rolls) and the lead passing between fiddle and accordion.
   Tempo is counted on the dotted quarter: 116, gliding up to 126 under pressure (satchel at 6 of 7, or the tide
   past 80 %), when a tin whistle doubles the tune an octave up and the frame drum plays every eighth with rolls.
   Home and the desk play a calmer arrangement of the same tunes (104, accordion lead, light drum).
   The accordion's left hand vamps "oom-cha oom-cha" on eighths 1, 3, 4 and 6 of each bar. */
(function (SS) {
  'use strict';

  // ---------- pitch helpers ----------
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  const DMAJ = [0, 2, 4, 5, 7, 9, 11];
  function dstep(step) { step = Math.floor(step); const o = Math.floor(step / 7); return 62 + 12 * o + DMAJ[((step % 7) + 7) % 7]; } // 0 = D4
  function df(step) { return mtof(dstep(step)); }
  function clampN(v, lo, hi, dflt) { v = Number(v); if (!isFinite(v)) v = dflt; return v < lo ? lo : v > hi ? hi : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  const MAX_VOICES = 56;
  const MUSIC_VOICES = 38;   // music never takes the last voices, so effects always sound
  const SILENT = 0.0001;
  const LOOKAHEAD = 0.12;
  const TICK_MS = 25;

  // ---------- state ----------
  let ctx = null, master = null, comp = null, sfx = null, musicBus = null, duckG = null, musicSend = null;
  let revIn = null, noiseBuf = null;
  let soundOn = true, musicOn = true, vibrateOn = true;
  let inited = false, gestured = false, resumePending = false, resumeAt = 0, hidden = false;
  let voices = 0;
  let amb = null;
  let scene = 'home';
  let suspendTimer = null;
  const tens = { manual: 0, satchel: 0, tide: 0 };
  let trace = null;

  function AC() { return globalThis.AudioContext || globalThis.webkitAudioContext || null; }
  function running() { return !!ctx && (ctx.state === 'running' || (resumePending && Date.now() - resumeAt < 400)); }
  function nyq() { return (ctx ? ctx.sampleRate : 44100) * 0.45; }
  function safeF(f) { return f < 20 ? 20 : f > nyq() ? nyq() : f; }
  function setP(param, v) { try { if (param) param.value = v; } catch (e) { /* ignore */ } }
  function disc(nodes) { for (const n of nodes) { if (n) { try { n.disconnect(); } catch (e) { /* ignore */ } } } }

  // ---------- graph ----------
  function makeImpulse(seconds) {
    const sr = ctx.sampleRate, len = Math.max(1, Math.floor(sr * seconds));
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < len; i++) {
        const p = i / len, a = 0.8 - 0.6 * p;
        y += a * ((Math.random() * 2 - 1) - y);
        const pre = i < sr * 0.01 ? i / (sr * 0.01) : 1;
        d[i] = y * Math.pow(1 - p, 3.6) * pre;
      }
    }
    return buf;
  }
  function makeNoise() {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.0);
    const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function buildGraph() {
    master = ctx.createGain(); master.gain.value = 0.85;
    comp = ctx.createDynamicsCompressor();
    setP(comp.threshold, -14); setP(comp.knee, 8); setP(comp.ratio, 5);
    setP(comp.attack, 0.003); setP(comp.release, 0.2);
    comp.connect(master); master.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(comp);
    duckG = ctx.createGain(); duckG.gain.value = 1; duckG.connect(comp);
    musicBus = ctx.createGain(); musicBus.gain.value = musicLevel(); musicBus.connect(duckG);
    try {
      const conv = ctx.createConvolver();
      conv.buffer = makeImpulse(1.2);            // a small hall: a ceilidh, not a cathedral
      revIn = ctx.createGain(); revIn.gain.value = 1;
      const ret = ctx.createGain(); ret.gain.value = 0.26;
      revIn.connect(conv); conv.connect(ret); ret.connect(comp);
      musicSend = ctx.createGain(); musicSend.gain.value = musicLevel(); musicSend.connect(revIn);
    } catch (e) { revIn = null; musicSend = null; }
    noiseBuf = makeNoise();
  }
  function createCtx() {
    if (ctx) return ctx;
    const C = AC();
    if (!C) return null;
    try { ctx = new C({ latencyHint: 'interactive' }); }
    catch (e) { try { ctx = new C(); } catch (e2) { ctx = null; return null; } }
    try { buildGraph(); }
    catch (e) { try { ctx.close(); } catch (e2) { /* ignore */ } ctx = null; return null; }
    try {
      const b = ctx.createBuffer(1, 1, ctx.sampleRate), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.onended = () => disc([s]); s.start(0); s.stop(ctx.currentTime + 0.05);
    } catch (e) { /* ignore */ }
    return ctx;
  }
  function resume() {
    if (!ctx || typeof ctx.resume !== 'function' || ctx.state === 'running' || ctx.state === 'closed') return;
    resumePending = true; resumeAt = Date.now();
    let p;
    try { p = ctx.resume(); } catch (e) { resumePending = false; return; }
    if (p && typeof p.then === 'function') {
      p.then(() => { resumePending = false; if (musicOn && !hidden) startAmbient(); }, () => { resumePending = false; });
    } else resumePending = false;
  }
  function suspend() {
    if (!ctx || typeof ctx.suspend !== 'function' || ctx.state !== 'running') return;
    try { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
  }

  // ---------- voice building blocks ----------
  function track(src, nodes, live) {
    voices++;
    if (live) live.add(src);
    src.onended = () => { voices = Math.max(0, voices - 1); disc(nodes); if (live) live.delete(src); };
  }
  function envelope(g, t, a, peak, d) {
    g.gain.setValueAtTime(SILENT, t);
    g.gain.linearRampToValueAtTime(Math.max(peak, SILENT * 2), t + a);
    g.gain.exponentialRampToValueAtTime(SILENT, t + a + d);
  }
  function sendTo(v, amount, list) {
    if (amount > 0 && revIn) { const s = ctx.createGain(); s.gain.value = amount; v.connect(s); s.connect(revIn); list.push(s); }
  }
  // o: {f, t, type, a, d, g, send, detune, f2, glide, dest}
  function tone(o) {
    if (voices >= MAX_VOICES) return;
    const t = o.t, a = o.a == null ? 0.004 : o.a, d = o.d == null ? 0.4 : o.d;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(safeF(o.f), t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(safeF(o.f2), t + (o.glide || d));
    if (o.detune) setP(osc.detune, o.detune);
    const v = ctx.createGain();
    envelope(v, t, a, o.g, d);
    osc.connect(v); v.connect(o.dest || sfx);
    const nodes = [osc, v];
    sendTo(v, o.send || 0, nodes);
    osc.start(t); osc.stop(t + a + d + 0.03);
    track(osc, nodes);
  }
  // o: {t, a, d, g, type, f, f2, glide, Q, send}
  function noise(o) {
    if (voices >= MAX_VOICES || !noiseBuf) return;
    const t = o.t, a = o.a == null ? 0.002 : o.a, d = o.d == null ? 0.05 : o.d;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(safeF(o.f || 1000), t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(safeF(o.f2), t + (o.glide || d));
    setP(f.Q, o.Q == null ? 1 : o.Q);
    const v = ctx.createGain();
    envelope(v, t, a, o.g, d);
    src.connect(f); f.connect(v); v.connect(sfx);
    const nodes = [src, f, v];
    sendTo(v, o.send || 0, nodes);
    src.start(t, Math.random() * 0.8); src.stop(t + a + d + 0.03);
    track(src, nodes);
  }
  // Swelling filtered noise (whoosh, wave). o: {t, len, g, f0, f1, f2, Q, peakAt}
  function swell(o) {
    if (voices >= MAX_VOICES || !noiseBuf) return;
    const t = o.t, len = o.len, pk = o.peakAt == null ? 0.4 : o.peakAt;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; setP(f.Q, o.Q == null ? 0.9 : o.Q);
    f.frequency.setValueAtTime(safeF(o.f0), t);
    f.frequency.exponentialRampToValueAtTime(safeF(o.f1), t + len * pk);
    f.frequency.exponentialRampToValueAtTime(safeF(o.f2 || o.f0), t + len);
    const v = ctx.createGain();
    v.gain.setValueAtTime(SILENT, t);
    v.gain.linearRampToValueAtTime(o.g, t + len * pk);
    v.gain.exponentialRampToValueAtTime(SILENT, t + len);
    src.connect(f); f.connect(v); v.connect(sfx);
    const nodes = [src, f, v];
    sendTo(v, o.send || 0, nodes);
    src.start(t, Math.random() * 0.5); src.stop(t + len + 0.05);
    track(src, nodes);
  }
  // Post-office bell: church-bell partial ratios.
  const BELL = [[0.5, 0.35, 1.6], [1, 1, 1.2], [1.19, 0.28, 0.8], [1.5, 0.22, 0.7], [2.0, 0.3, 0.6], [2.74, 0.12, 0.35], [4.07, 0.05, 0.15]];
  function bell(f, t, g, len) {
    len = len || 1;
    for (const p of BELL) tone({ f: f * p[0], t, a: 0.002, d: p[2] * len, g: g * p[1], send: 0.3 });
  }

  // ---------- sounds ----------
  // tap: a paper flick (a crisp high rustle and a tiny snap of card)
  function sTap(t) {
    noise({ t, a: 0.001, d: 0.045, g: 0.05, type: 'bandpass', f: 4200, f2: 2400, glide: 0.04, Q: 1.2 });
    noise({ t: t + 0.008, a: 0.001, d: 0.02, g: 0.03, type: 'highpass', f: 6000, Q: 0.7 });
    tone({ f: 1300, f2: 900, glide: 0.03, t, type: 'triangle', a: 0.001, d: 0.03, g: 0.035 });
  }
  // wiggle: a soft tick, no cost
  function sWiggle(t) {
    tone({ f: 1700, t, type: 'triangle', a: 0.001, d: 0.022, g: 0.05 });
    tone({ f: 1250, t: t + 0.06, type: 'triangle', a: 0.001, d: 0.02, g: 0.035 });
  }
  // reveal: a paper flip (two rustles, the second higher)
  function sReveal(t, o) {
    const n = Math.round(clampN(o && o.ids && o.ids.length, 1, 4, 1));
    for (let i = 0; i < n; i++) {
      const tt = t + i * 0.07;
      noise({ t: tt, a: 0.004, d: 0.06, g: 0.08, type: 'bandpass', f: 1800, f2: 4200, glide: 0.06, Q: 1.4 });
      noise({ t: tt + 0.05, a: 0.002, d: 0.04, g: 0.06, type: 'bandpass', f: 3600, f2: 2200, glide: 0.04, Q: 1.6 });
    }
  }
  // the heavy wax-press thunk with a soft crack (also used alone)
  function thunk(t, g) {
    g = g == null ? 1 : g;
    tone({ f: 150, f2: 48, glide: 0.16, t, a: 0.002, d: 0.22, g: 0.42 * g });
    tone({ f: 300, f2: 120, glide: 0.06, t, type: 'triangle', a: 0.001, d: 0.07, g: 0.14 * g });
    noise({ t, a: 0.001, d: 0.06, g: 0.18 * g, type: 'lowpass', f: 700, Q: 0.8 });
    noise({ t: t + 0.035, a: 0.001, d: 0.018, g: 0.05 * g, type: 'highpass', f: 3500, Q: 0.7 });  // soft crack
    noise({ t: t + 0.055, a: 0.001, d: 0.012, g: 0.03 * g, type: 'highpass', f: 5000, Q: 0.7 });
  }
  // twine zip: a quick run of tiny clicks getting faster, through a rising band
  function zip(t) {
    let tt = t;
    for (let i = 0; i < 9; i++) {
      noise({ t: tt, a: 0.001, d: 0.012, g: 0.05 + i * 0.004, type: 'bandpass', f: 1400 + i * 260, Q: 5 });
      tt += 0.016 - i * 0.0011;
    }
    noise({ t, a: 0.02, d: 0.1, g: 0.03, type: 'bandpass', f: 900, f2: 3000, glide: 0.12, Q: 2 });
  }
  // bundle: twine zip, then the thunk, then a post bell a step higher for each bundle in quick succession
  function sBundle(t, o) {
    const order = Math.round(clampN(o && o.order, 0, 9, 0));
    zip(t);
    thunk(t + 0.13);
    bell(df(11 + order), t + 0.2, 0.06, 0.9);   // A5, B5, C#6, D6 ...
  }
  // cut: a two-blade snip
  function sCut(t) {
    [0, 0.05].forEach((dt, i) => {
      noise({ t: t + dt, a: 0.001, d: 0.018, g: 0.11, type: 'highpass', f: 5500 - i * 900, Q: 0.8 });
      tone({ f: 3300 - i * 500, t: t + dt, a: 0.001, d: 0.025, g: 0.03 });
    });
  }
  // slideBack: a paper whoosh back to the table
  function sSlideBack(t) {
    swell({ t, len: 0.42, g: 0.12, f0: 2600, f1: 900, f2: 500, Q: 0.8, peakAt: 0.3 });
    noise({ t: t + 0.36, a: 0.002, d: 0.05, g: 0.06, type: 'bandpass', f: 1600, Q: 1.5 });
  }
  // Thistle's low contented "mmm": a hummed sawtooth through a closed-mouth formant, with a gentle wobble
  function mmm(t, g) {
    if (voices >= MAX_VOICES) return;
    g = g || 1;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.linearRampToValueAtTime(132, t + 0.25);
    osc.frequency.linearRampToValueAtTime(110, t + 0.75);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
    const lg = ctx.createGain(); lg.gain.value = 3;
    lfo.connect(lg); lg.connect(osc.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; setP(bp.Q, 1.6); setP(bp.frequency, 320);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; setP(lp.frequency, 900); setP(lp.Q, 0.4);
    const v = ctx.createGain();
    v.gain.setValueAtTime(SILENT, t);
    v.gain.linearRampToValueAtTime(0.14 * g, t + 0.1);
    v.gain.linearRampToValueAtTime(0.1 * g, t + 0.55);
    v.gain.exponentialRampToValueAtTime(SILENT, t + 0.85);
    osc.connect(bp); bp.connect(lp); lp.connect(v); v.connect(sfx);
    const nodes = [osc, lfo, lg, bp, lp, v];
    sendTo(v, 0.15, nodes);
    osc.start(t); osc.stop(t + 0.9); lfo.start(t); lfo.stop(t + 0.9);
    track(osc, nodes);
  }
  // win: a bell flourish up the D major chord, then Thistle's "mmm"
  function sWin(t) {
    t += 0.25;
    [7, 9, 11, 14].forEach((s, i) => bell(df(s), t + i * 0.11, 0.055, i === 3 ? 1.6 : 0.8));
    [14, 16, 18].forEach((s, i) => tone({ f: df(s), t: t + 0.5 + i * 0.05, a: 0.002, d: 0.5, g: 0.025, send: 0.4 }));
    mmm(t + 0.75);
  }
  // startled snort: a burst of breath through the nose with a short growl under it
  function snort(t) {
    noise({ t, a: 0.004, d: 0.16, g: 0.34, type: 'bandpass', f: 650, f2: 420, glide: 0.14, Q: 1.8 });
    noise({ t: t + 0.03, a: 0.002, d: 0.1, g: 0.15, type: 'bandpass', f: 1500, f2: 900, glide: 0.09, Q: 2.5 });
    tone({ f: 95, f2: 150, glide: 0.08, t, type: 'sawtooth', a: 0.005, d: 0.14, g: 0.1 });
  }
  // strap creak: irregular friction clicks through a woody band
  function creak(t) {
    let tt = t;
    for (let i = 0; i < 14; i++) {
      noise({ t: tt, a: 0.001, d: 0.01, g: 0.05 * (1 - Math.abs(i - 6) / 9), type: 'bandpass', f: 950 + Math.sin(i * 1.3) * 180, Q: 8 });
      tt += 0.018 + Math.random() * 0.012;
    }
  }
  // tide fail: a wave crashing on the slip, with the water running back
  function waveCrash(t) {
    swell({ t, len: 1.5, g: 0.22, f0: 300, f1: 2600, f2: 400, Q: 0.5, peakAt: 0.22, type: 'lowpass', send: 0.3 });
    swell({ t: t + 0.15, len: 1.1, g: 0.08, f0: 3000, f1: 6000, f2: 2000, Q: 0.6, peakAt: 0.15, send: 0.3 });
    tone({ f: 70, f2: 45, glide: 0.5, t, a: 0.05, d: 0.6, g: 0.12 });
    swell({ t: t + 1.0, len: 1.2, g: 0.05, f0: 5000, f1: 3000, f2: 1500, Q: 0.7, peakAt: 0.3 }); // the fizz running back
  }
  function sFail(t, o) {
    if (o && o.kind === 'tide') { waveCrash(t); return; }
    snort(t + 0.02);
    creak(t + 0.22);
    [4, 3].forEach((s, i) => tone({ f: df(s), t: t + 0.55 + i * 0.22, type: 'triangle', a: 0.005, d: 0.35, g: 0.07, send: 0.3 })); // a little "uh-oh"
  }
  // booster: a bright three-note lift with a sparkle
  function sBooster(t) {
    [7, 9, 11].forEach((s, i) => {
      tone({ f: df(s), t: t + i * 0.06, type: 'triangle', a: 0.003, d: 0.22, g: 0.06, send: 0.25 });
      tone({ f: df(s) * 2, t: t + i * 0.06, a: 0.002, d: 0.08, g: 0.015 });
    });
    noise({ t: t + 0.16, a: 0.002, d: 0.12, g: 0.03, type: 'highpass', f: 8000, Q: 0.7 });
  }
  // button: a small card click
  function sButton(t) {
    tone({ f: 1050, t, type: 'triangle', a: 0.001, d: 0.025, g: 0.06 });
    noise({ t, a: 0.001, d: 0.012, g: 0.04, type: 'bandpass', f: 3200, Q: 3 });
  }
  // delivery: the shop-door bell jingles and the door bumps shut
  function sDelivery(t) {
    for (let i = 0; i < 4; i++) bell(df(16 + (i % 2)), t + i * 0.07 + Math.random() * 0.01, 0.03, 0.5);
    tone({ f: 120, f2: 70, glide: 0.1, t: t + 0.42, a: 0.002, d: 0.15, g: 0.2 });
    noise({ t: t + 0.42, a: 0.001, d: 0.05, g: 0.1, type: 'lowpass', f: 900 });
    bell(df(14), t + 0.6, 0.05, 1.2);
  }
  // sealCrack: the wax breaks (a sharp crack, a crunch and a small tink)
  function sSealCrack(t) {
    noise({ t, a: 0.0005, d: 0.02, g: 0.3, type: 'highpass', f: 2500, Q: 0.7 });
    noise({ t: t + 0.012, a: 0.001, d: 0.06, g: 0.12, type: 'bandpass', f: 1200, Q: 1.2 });
    for (let i = 0; i < 5; i++) noise({ t: t + 0.03 + i * 0.022 + Math.random() * 0.01, a: 0.0005, d: 0.01, g: 0.06, type: 'highpass', f: 3500 + i * 300, Q: 1 });
    tone({ f: 2900, t: t + 0.05, a: 0.001, d: 0.12, g: 0.025, send: 0.3 });
  }
  // letterSent: a whoosh away with a rising chime
  function sLetterSent(t) {
    swell({ t, len: 0.6, g: 0.13, f0: 500, f1: 3500, f2: 6000, Q: 0.8, peakAt: 0.45 });
    [7, 9, 11, 14].forEach((s, i) => tone({ f: df(s), t: t + 0.2 + i * 0.07, a: 0.002, d: 0.35, g: 0.04, send: 0.35 }));
  }
  // letterOpened: paper unfolding (three soft rustles and a settle)
  function sLetterOpened(t) {
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.16;
      swell({ t: tt, len: 0.18, g: 0.07, f0: 1200, f1: 3800, f2: 2000, Q: 1, peakAt: 0.4 });
    }
    noise({ t: t + 0.52, a: 0.002, d: 0.06, g: 0.05, type: 'lowpass', f: 1400 });
    [11, 14].forEach((s, i) => tone({ f: df(s), t: t + 0.6 + i * 0.1, a: 0.004, d: 0.6, g: 0.035, send: 0.4 }));
  }

  // gull (overseer, build 2): a cheeky two-note squawk on landing, a quick wing flutter when shooed
  function sGull(t) {
    tone({ f: 1500, f2: 900, glide: 0.12, t, type: 'sawtooth', a: 0.004, d: 0.14, g: 0.04 });
    tone({ f: 1650, f2: 1000, glide: 0.14, t: t + 0.17, type: 'sawtooth', a: 0.004, d: 0.18, g: 0.045 });
  }
  function sShoo(t) {
    for (let i = 0; i < 5; i++) noise({ t: t + i * 0.045, a: 0.002, d: 0.035, g: 0.06, type: 'bandpass', f: 900 + i * 180, Q: 1.1 });
  }
  const SOUNDS = {
    gull: sGull, shoo: sShoo,
    tap: sTap, wiggle: sWiggle, reveal: sReveal, bundle: sBundle, cut: sCut, slideBack: sSlideBack, win: sWin,
    fail: sFail, booster: sBooster, button: sButton, delivery: sDelivery, sealCrack: sSealCrack,
    letterSent: sLetterSent, letterOpened: sLetterOpened,
    thunk: (t) => thunk(t), mmm: (t) => mmm(t), snort: (t) => snort(t), wave: (t) => waveCrash(t)
  };

  function play(name, opts) {
    if (!soundOn || !running() || !sfx) return false;
    const fn = SOUNDS[name];
    if (!fn) return false;
    if (voices >= MAX_VOICES) return false;
    try { fn(ctx.currentTime + 0.01, opts || {}); return true; }
    catch (e) { if (typeof console !== 'undefined') console.error('[audio:' + name + ']', e); return false; }
  }

  // ================= music: the jig =================
  function musicLevel() { return isCalm(scene) ? 0.66 : 0.78; }
  function isCalm(name) { return !(name === 'level' || name === 'daily' || name === 'letter'); }

  // Tune notation (ABC-like): letters C..B = octave 4 (C4..B4), lowercase c..b = octave 5, ' up and , down an
  // octave, a number = length in eighths (default 1), z = rest, | = bar. Key of D: every F and C is sharp.
  const BASE = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 };
  function parseTune(str) {
    return str.split('|').map(bar => {
      const notes = []; let pos = 0;
      const re = /(z|[A-Ga-g])([',]*)(\d*)/g; let r;
      while ((r = re.exec(bar))) {
        const len = r[3] ? +r[3] : 1;
        let m = null;
        if (r[1] !== 'z') {
          const up = r[1] === r[1].toLowerCase();
          m = BASE[r[1].toUpperCase()] + (up ? 12 : 0);
          if (r[1].toUpperCase() === 'F' || r[1].toUpperCase() === 'C') m += 1;
          for (const c of r[2]) m += c === "'" ? 12 : -12;
        }
        notes.push({ m, pos, len }); pos += len;
      }
      return notes;
    });
  }
  // Chord per bar; "G/A" = G for the first half, A for the second.
  const CH = {
    D: { root: 50, tones: [57, 62, 66] }, G: { root: 43, tones: [59, 62, 67] }, A: { root: 45, tones: [57, 61, 64] },
    Bm: { root: 47, tones: [59, 62, 66] }, Em: { root: 40, tones: [59, 64, 67] }
  };
  function parseChords(str) { return str.split(' ').map(c => c.split('/')); }
  // Two original jigs, each AABB. Bar 8 of each part ends on the tonic with a pickup.
  const PARTS = {
    A: { tune: parseTune("f2d Adf | g2b agf | e2c Ace | fdf a2f | gfg bag | fed A2d | efg fec | d3 d2A"),
      ch: parseChords('D G A D G D A D') },
    B: { tune: parseTune("a2f d'af | b2g d'bg | afa d'af | e2f gec | f2d Bdf | g2b agf | edc ABc | d3 d2A"),
      ch: parseChords('D G D A Bm G A D') },
    C: { tune: parseTune("dfa afd | cea aec | dfa d'2a | b2a gfe | dfa afd | cea agf | gfe fdc | d3 d2B"),
      ch: parseChords('D A D G/A D A A D') },
    D: { tune: parseTune("Bdf bfd | Ace aec | Bdf bfd | g2e fdc | Bdf bfd | Ace a2g | fdB gec | d3 d2A"),
      ch: parseChords('Bm A Bm G/A Bm A D/A D') }
  };
  // The running order: [part, lead] with lead 'fiddle' or 'box' (accordion). Calm scenes use their own order.
  const ORDER_LEVEL = [['A', 'fiddle'], ['A', 'box'], ['B', 'fiddle'], ['B', 'both'], ['C', 'fiddle'], ['C', 'box'], ['D', 'fiddle'], ['D', 'both']];
  const ORDER_CALM = [['A', 'box'], ['C', 'box'], ['A', 'fiddle'], ['C', 'box']];
  const VARIANTS = { level: { bpm: 116, top: 126, vel: 1 }, calm: { bpm: 104, top: 104, vel: 0.8 } };

  function variantFor(name) { return isCalm(name) ? 'calm' : 'level'; }

  function startAmbient(manual) {
    if (amb || !ctx || !musicOn || hidden || !musicBus) return;
    try {
      const t = ctx.currentTime + 0.05;
      const a = { oscs: [], nodes: [], manual: !!manual, live: new Set(), passes: 0 };
      a.bus = ctx.createGain();
      a.bus.gain.setValueAtTime(SILENT, t);
      a.bus.gain.setTargetAtTime(1, t, 0.3);
      a.bus.connect(musicBus); a.nodes.push(a.bus);
      if (musicSend) {
        a.wet = ctx.createGain(); a.wet.gain.setValueAtTime(SILENT, t); a.wet.gain.setTargetAtTime(1, t, 0.3);
        a.wet.connect(musicSend); a.nodes.push(a.wet);
      }
      const layer = (gain, send, filters) => {
        const L = { in: null, out: ctx.createGain(), send: null };
        L.out.gain.value = gain; L.out.connect(a.bus); a.nodes.push(L.out);
        if (a.wet && send > 0) { L.send = ctx.createGain(); L.send.gain.value = send; L.out.connect(L.send); L.send.connect(a.wet); a.nodes.push(L.send); }
        // optional shared body filters: in -> f1 -> f2 ... -> out
        let head = L.out;
        if (filters) for (let i = filters.length - 1; i >= 0; i--) {
          const fd = filters[i], f = ctx.createBiquadFilter();
          f.type = fd[0]; setP(f.frequency, fd[1]); setP(f.Q, fd[2] || 0.7); if (fd[3] != null) setP(f.gain, fd[3]);
          f.connect(head); head = f; a.nodes.push(f);
        }
        L.in = head;
        return L;
      };
      a.L = {
        fiddle: layer(1, 0.3, [['highpass', 180, 0.7], ['peaking', 520, 1.2, 4], ['peaking', 2900, 1.4, 5], ['lowpass', 6500, 0.6]]),
        box: layer(1, 0.2, [['lowpass', 3400, 0.8], ['peaking', 1100, 1, 3]]),
        vamp: layer(1, 0.12, [['lowpass', 2600, 0.7]]),
        whistle: layer(1, 0.3, [['highpass', 600, 0.7]]),
        bass: layer(1, 0.04, [['lowpass', 1600, 0.8]]),
        drum: layer(1, 0.08, null)
      };
      a.variant = variantFor(scene);
      a.bpm = VARIANTS[a.variant].bpm;
      a.ten = 0;
      a.nextTime = t + 0.1;
      a.orderIdx = 0; a.bar = 0; a.step = 0;
      newPass(a);
      amb = a;
      if (!manual) schedLoop(a);
    } catch (e) {
      if (typeof console !== 'undefined') console.error('[audio:music]', e);
      amb = null;
    }
  }

  function newPass(a) {
    const order = a.variant === 'calm' ? ORDER_CALM : ORDER_LEVEL;
    if (a.orderIdx >= order.length) a.orderIdx = 0;
    const o = order[a.orderIdx];
    a.part = PARTS[o[0]]; a.partName = o[0]; a.lead = o[1];
    a.bar = 0; a.step = 0; a.passes++;
  }

  function schedLoop(a) {
    if (amb !== a || !ctx) return;
    try { schedule(a, ctx.currentTime + LOOKAHEAD); }
    catch (e) { if (typeof console !== 'undefined') console.error('[audio:sched]', e); }
    a.timer = setTimeout(() => schedLoop(a), TICK_MS);
  }
  function schedule(a, horizon) {
    const now = ctx.currentTime;
    let guard = 0;
    if (a.nextTime < now + 0.01) while (a.nextTime < now + 0.02 && guard++ < 2048) advance(a);
    guard = 0;
    while (a.nextTime < horizon && guard++ < 4096) {
      if (a.nextTime >= now) playStep(a, a.nextTime);
      advance(a);
    }
  }

  function tensionNow() { return Math.max(tens.manual, tens.satchel, tens.tide); }
  function eighth(a) { return 60 / a.bpm / 3; }   // bpm counts dotted quarters

  function advance(a) {
    const V = VARIANTS[a.variant];
    a.ten += (tensionNow() - a.ten) * 0.12;
    const target = V.bpm + (V.top - V.bpm) * a.ten;
    a.bpm += (target - a.bpm) * 0.08;
    a.nextTime += eighth(a);
    a.step++;
    if (a.step >= 6) {
      a.step = 0; a.bar++;
      if (a.bar >= 8 || a.forceNew) {
        if (a.forceNew) { a.forceNew = false; a.orderIdx = 0; } else a.orderIdx++;
        newPass(a);
      }
    }
  }

  // ----- music instruments (counted against the music voice limit) -----
  function mVoice(L, osc, v, t, stopAt, extra) {
    osc.connect(v); v.connect(L.in);
    osc.start(t); osc.stop(stopAt);
    const nodes = [osc, v].concat(extra || []);
    osc._t0 = t; track(osc, nodes, amb && amb.live);
    return nodes;
  }
  // Fiddle: two slightly detuned saws, bowed attack, delayed vibrato on long notes, an optional cut (grace note).
  function fiddle(a, m, t, len, g, cut) {
    if (voices + 2 > MUSIC_VOICES) return;
    const f = mtof(m), end = t + len;
    for (let k = 0; k < 2; k++) {
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      if (cut) { osc.frequency.setValueAtTime(safeF(mtof(cut)), t); osc.frequency.setValueAtTime(safeF(f), t + 0.035); }
      else osc.frequency.setValueAtTime(safeF(f), t);
      setP(osc.detune, k ? 7 : -5);
      const v = ctx.createGain();
      const pk = 0.034 * g * (k ? 0.6 : 1);
      v.gain.setValueAtTime(SILENT, t);
      v.gain.linearRampToValueAtTime(pk, t + 0.022);
      const settle = t + Math.max(0.03, Math.min(len * 0.6, 0.12));
      v.gain.linearRampToValueAtTime(pk * 0.78, settle);
      v.gain.setValueAtTime(pk * 0.78, Math.max(settle + 0.001, end - 0.05));
      v.gain.exponentialRampToValueAtTime(SILENT, end + 0.05);
      const extra = [];
      if (len > 0.3 && k === 0) { // vibrato after the note settles
        const lfo = ctx.createOscillator(); lfo.frequency.value = 5.6;
        const lg = ctx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(9, t + Math.min(0.25, len * 0.6));
        lfo.connect(lg); lg.connect(osc.detune); lfo.start(t); lfo.stop(end + 0.08);
        extra.push(lfo, lg);
      }
      mVoice(a.L.fiddle, osc, v, t, end + 0.08, extra);
    }
  }
  // Accordion (musette): a square reed in tune and a saw reed a little sharp; the beating is the tremolo.
  function box(a, L, m, t, len, g) {
    if (voices + 2 > MUSIC_VOICES) return;
    const f = mtof(m), end = t + len;
    [['square', 0, 0.022], ['sawtooth', 14, 0.02]].forEach(r => {
      const osc = ctx.createOscillator(); osc.type = r[0];
      osc.frequency.setValueAtTime(safeF(f), t); setP(osc.detune, r[1]);
      const v = ctx.createGain(), pk = r[2] * g;
      v.gain.setValueAtTime(SILENT, t);
      v.gain.linearRampToValueAtTime(pk, t + 0.015);
      v.gain.setValueAtTime(pk, Math.max(t + 0.02, end - 0.03));
      v.gain.exponentialRampToValueAtTime(SILENT, end + 0.04);
      mVoice(L, osc, v, t, end + 0.06);
    });
  }
  // Tin whistle: a pure tone with a breath of noise at the start, an octave above the tune.
  function whistle(a, m, t, len, g) {
    if (voices + 1 > MUSIC_VOICES) return;
    const end = t + len, osc = ctx.createOscillator(); osc.type = 'triangle';
    osc.frequency.setValueAtTime(safeF(mtof(m)), t);
    const v = ctx.createGain(), pk = 0.05 * g;
    v.gain.setValueAtTime(SILENT, t);
    v.gain.linearRampToValueAtTime(pk, t + 0.012);
    v.gain.setValueAtTime(pk * 0.85, Math.max(t + 0.02, end - 0.03));
    v.gain.exponentialRampToValueAtTime(SILENT, end + 0.03);
    mVoice(a.L.whistle, osc, v, t, end + 0.05);
    if (noiseBuf && voices < MUSIC_VOICES) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; setP(f.frequency, safeF(mtof(m) * 2)); setP(f.Q, 3);
      const nv = ctx.createGain(); envelope(nv, t, 0.004, 0.012 * g, 0.05);
      src.connect(f); f.connect(nv); nv.connect(a.L.whistle.in);
      src.start(t, Math.random() * 0.8); src.stop(t + 0.08);
      src._t0 = t; track(src, [src, f, nv], a.live);
    }
  }
  // Bass button: a plucky low saw through a closing filter (phones hear its harmonics).
  function bass(a, m, t, len, g) {
    if (voices >= MUSIC_VOICES) return;
    const f = mtof(m), osc = ctx.createOscillator(); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(safeF(f), t);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; setP(lp.Q, 2);
    lp.frequency.setValueAtTime(safeF(f * 12), t);
    lp.frequency.exponentialRampToValueAtTime(safeF(f * 3), t + 0.15);
    const v = ctx.createGain(); envelope(v, t, 0.004, 0.085 * g, len);
    osc.connect(lp); lp.connect(v); v.connect(a.L.bass.in);
    osc.start(t); osc.stop(t + len + 0.03);
    osc._t0 = t; track(osc, [osc, lp, v], a.live);
  }
  // Frame drum (bodhran): 'low' open beat, 'mid' second beat, 'tip' light top hits.
  function drum(a, kind, t, g) {
    if (voices + 2 > MUSIC_VOICES) return;
    const P = kind === 'low' ? [110, 52, 0.2, 0.2] : kind === 'mid' ? [160, 92, 0.12, 0.13] : [230, 170, 0.05, 0.06];
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(P[0], t); osc.frequency.exponentialRampToValueAtTime(P[1], t + P[2]);
    const v = ctx.createGain(); envelope(v, t, 0.002, P[3] * g * 1.6, P[2] + 0.04);
    mVoice(a.L.drum, osc, v, t, t + P[2] + 0.08);
    if (noiseBuf) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; setP(f.frequency, kind === 'tip' ? 2200 : 900); setP(f.Q, 1.1);
      const nv = ctx.createGain(); envelope(nv, t, 0.001, (kind === 'tip' ? 0.05 : 0.07) * g, 0.035);
      src.connect(f); f.connect(nv); nv.connect(a.L.drum.in);
      src.start(t, Math.random() * 0.8); src.stop(t + 0.06);
      src._t0 = t; track(src, [src, f, nv], a.live);
    }
  }

  function chordAt(a, bar, step) {
    const c = a.part.ch[bar] || ['D'];
    return CH[c.length > 1 && step >= 3 ? c[1] : c[0]] || CH.D;
  }
  // the scale tone above a note (for cuts): next D major degree
  function upper(m) {
    for (let k = 1; k <= 2; k++) { const pc = ((m + k - 62) % 12 + 12) % 12; if (DMAJ.indexOf(pc) >= 0) return m + k; }
    return m + 2;
  }
  function lower(m) {
    for (let k = 1; k <= 2; k++) { const pc = ((m - k - 62) % 12 + 12) % 12; if (DMAJ.indexOf(pc) >= 0) return m - k; }
    return m - 2;
  }

  function playStep(a, t0) {
    const V = VARIANTS[a.variant], calm = a.variant === 'calm';
    const e = eighth(a), step = a.step, bar = a.bar;
    const ten = a.ten, hot = ten > 0.5;
    const vel = V.vel * (step === 0 ? 1 : step === 3 ? 0.9 : 0.75) * rand(0.92, 1.04);
    const t = t0 + (step === 1 || step === 4 ? 0.012 : 0) + Math.random() * 0.003; // the jig's lilt
    if (trace) { trace.push({ t: t0, bpm: a.bpm, step, bar, part: a.partName, lead: a.lead, ten }); if (trace.length > 6000) trace.shift(); }

    // ---- the tune ----
    const notes = a.part.tune[bar] || [];
    for (const n of notes) {
      if (n.pos !== step || n.m == null) continue;
      const len = n.len * e * (n.len >= 2 ? 0.97 : 0.9);
      const lastBar = bar === 7;
      // ornaments: a cut on some long notes, a roll (cut + triplet) on dotted quarters
      const cut = !calm && n.len >= 2 && Math.random() < 0.55 ? upper(n.m) : null;
      if (a.lead === 'fiddle' || a.lead === 'both') {
        if (!calm && n.len === 3 && !lastBar && Math.random() < 0.5) { // roll
          fiddle(a, n.m, t, e * 0.95, vel, upper(n.m));
          fiddle(a, lower(n.m), t + e, e * 0.45, vel * 0.75, null);
          fiddle(a, n.m, t + e * 1.5, e * 1.45, vel * 0.9, null);
        } else fiddle(a, n.m, t, len, vel * (calm ? 0.8 : 1), cut);
      }
      if (a.lead === 'box' || a.lead === 'both') box(a, a.L.box, a.lead === 'both' ? n.m - 12 : n.m, t, len, vel * (a.lead === 'both' ? 0.6 : 1));
      if (hot) whistle(a, n.m + 12, t, len, vel * Math.min(1, (ten - 0.5) * 2.5));
    }

    // ---- accordion left hand: oom-cha on 1, 3, 4, 6 ----
    const ch = chordAt(a, bar, step);
    if (step === 0 || step === 3) {
      const m = step === 0 ? ch.root : (ch.root + 7 > 52 ? ch.root - 5 : ch.root + 7);
      bass(a, m, t, e * (calm ? 1.6 : 1.3), step === 0 ? 1 : 0.8);
    } else if (step === 2 || step === 5 || (hot && (step === 1 || step === 4))) {
      const g = (step === 2 || step === 5 ? 0.55 : 0.32) * (calm ? 0.8 : 1);
      for (const m of ch.tones) box(a, a.L.vamp, m, t, e * 0.55, g);
    }

    // ---- frame drum ----
    const lastBeat = bar === 7 && step >= 3;
    if (calm) {
      if (step === 0) drum(a, 'low', t, 0.6);
      else if (step === 3) drum(a, 'mid', t, 0.45);
    } else {
      if (step === 0) drum(a, 'low', t, 1);
      else if (step === 3) drum(a, 'mid', t, 0.9);
      else if (step === 2 || step === 5) drum(a, 'tip', t, 0.7);
      else if (hot || a.lead === 'both') drum(a, 'tip', t, 0.45 + 0.4 * ten);
      // rolls: under pressure a triplet roll leads into every second bar; always at the end of a part
      if ((hot && bar % 2 === 1 && step === 5) || (lastBeat && step === 5)) {
        drum(a, 'tip', t + e / 3, 0.5); drum(a, 'tip', t + 2 * e / 3, 0.6);
      }
    }
  }

  function stopAmbient(fast) {
    const a = amb;
    if (!a) return;
    amb = null;
    clearTimeout(a.timer);
    if (!ctx) return;
    const t = ctx.currentTime, end = t + (fast ? 0.25 : 1.6);
    try {
      a.bus.gain.setTargetAtTime(0, t, fast ? 0.04 : 0.3);
      if (a.wet) a.wet.gain.setTargetAtTime(0, t, fast ? 0.04 : 0.3);
    } catch (e) { /* ignore */ }
    for (const s of a.live) { try { s.stop(Math.max(end, (s._t0 || 0) + 0.01)); } catch (e) { /* ignore */ } }
    const nodes = a.nodes.slice();
    setTimeout(() => disc(nodes), (end - t) * 1000 + 300);
  }

  // ---------- tension (from the satchel and the tide) ----------
  function setTension(v) { tens.manual = clampN(v, 0, 1, 0); }
  function resetTension() { tens.manual = 0; tens.satchel = 0; tens.tide = 0; }
  function onSatchel(d) {
    const cap = clampN(d && d.cap, 1, 12, 7), count = clampN(d && d.count, 0, 12, 0);
    tens.satchel = count >= cap - 1 ? 1 : count === cap - 2 ? 0.35 : 0;   // 6 of 7: full pressure
  }
  function onTide(d) {
    if (!d) { tens.tide = 0; return; }
    const f = clampN(d.frac, 0, 1, 0);
    if (d.kind === 'limit') tens.tide = f >= 0.8 ? lerp(0.8, 1, (f - 0.8) / 0.2) : f >= 0.6 ? lerp(0, 0.4, (f - 0.6) / 0.2) : 0;
    else tens.tide = f >= 0.8 ? 0.6 : 0;   // a bonus running out is a nudge, not a threat
  }

  function duck(depth, hold) {
    if (!ctx || !duckG) return;
    try {
      const t = ctx.currentTime;
      duckG.gain.setTargetAtTime(depth, t, 0.06);
      duckG.gain.setTargetAtTime(1, t + hold, 0.6);
    } catch (e) { /* ignore */ }
  }

  function setMusic(on) { musicOn = !!on; refresh(); }

  function setScene(name) {
    if (typeof name === 'string') scene = name;
    resetTension();
    if (amb) {
      const v = variantFor(scene);
      if (v !== amb.variant) { amb.variant = v; amb.forceNew = true; }
    }
    if (ctx && musicBus) {
      try {
        const t = ctx.currentTime;
        musicBus.gain.setTargetAtTime(musicLevel(), t, 0.6);
        if (musicSend) musicSend.gain.setTargetAtTime(musicLevel(), t, 0.6);
      } catch (e) { /* ignore */ }
    }
  }

  function refresh() {
    clearTimeout(suspendTimer); suspendTimer = null;
    const want = !hidden && (soundOn || musicOn);
    if (!ctx && want && gestured) createCtx();
    if (!ctx) return;
    if (want) {
      if (ctx.state !== 'running' && gestured) resume();
      if (musicOn) startAmbient(); else stopAmbient(false);
    } else {
      stopAmbient(hidden);
      if (hidden) suspend();
      else suspendTimer = setTimeout(() => { if (!(soundOn || musicOn) || hidden) suspend(); }, 4000);
    }
  }

  // ---------- vibration (a light buzz on each thunk) ----------
  const BUZZ = { tap: 6, bundle: 28, win: [20, 40, 20, 40, 60], fail: 60, seal: 30 };
  function buzz(kind) {
    if (!vibrateOn) return false;
    const nav = globalThis.navigator;
    if (!nav || typeof nav.vibrate !== 'function') return false;
    const p = BUZZ[kind] != null ? BUZZ[kind] : (typeof kind === 'number' || Array.isArray(kind) ? kind : null);
    if (p == null) return false;
    try { return !!nav.vibrate(p); } catch (e) { return false; }
  }

  // ---------- settings / gestures / visibility ----------
  function applySettings(s) {
    if (!s || typeof s !== 'object') return;
    if (typeof s.sound === 'boolean') soundOn = s.sound;
    if (typeof s.vibration === 'boolean') vibrateOn = s.vibration;
    if (typeof s.music === 'boolean') musicOn = s.music;
    refresh();
  }
  function onGesture() {
    gestured = true;
    if (hidden || !(soundOn || musicOn)) return;
    if (!ctx && !createCtx()) return;
    if (ctx.state !== 'running') resume();
    if (musicOn) startAmbient();
  }
  function onVisibility() {
    const doc = globalThis.document;
    hidden = !!(doc && (doc.hidden || doc.visibilityState === 'hidden'));
    refresh();
  }

  function init() {
    if (inited) return;
    inited = true;
    try { if (SS.settings) applySettings(SS.settings.get()); } catch (e) { /* ignore */ }
    if (SS.bus) {
      const on = (ev, fn) => SS.bus.on(ev, fn);
      on('tap', d => { play('tap', d); buzz('tap'); });
      on('wiggle', d => play('wiggle', d));
      on('gull', d => play('gull', d));
      on('shoo', d => play('shoo', d));
      on('reveal', d => play('reveal', d));
      on('bundle', d => { play('bundle', d); setTimeout(() => buzz('bundle'), 130); });
      on('cut', d => play('cut', d));
      on('slideBack', d => play('slideBack', d));
      on('satchel', onSatchel);
      on('tide', onTide);
      on('win', d => { resetTension(); duck(0.35, 1.8); play('win', d); buzz('win'); });
      on('fail', d => { resetTension(); duck(0.35, 2.2); play('fail', d); buzz('fail'); });
      on('booster', d => play('booster', d));
      on('button', d => play('button', d));
      on('delivery', d => { duck(0.5, 1.4); play('delivery', d); });
      on('sealCrack', d => { play('sealCrack', d); buzz('seal'); });
      on('letterSent', d => play('letterSent', d));
      on('letterOpened', d => { duck(0.5, 1.2); play('letterOpened', d); });
      on('levelStart', () => resetTension());
      on('settings', applySettings);
      on('scene', d => setScene(d && d.name));
    }
    const w = globalThis.window, doc = globalThis.document;
    try { const nav = globalThis.navigator; if (nav && nav.audioSession) nav.audioSession.type = 'ambient'; } catch (e) { /* ignore */ }
    if (w && typeof w.addEventListener === 'function') {
      for (const ev of ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown']) {
        try { w.addEventListener(ev, onGesture, { capture: true, passive: true }); } catch (e) { /* ignore */ }
      }
    }
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', onVisibility);
      hidden = !!doc.hidden;
    }
  }

  // Test hook: drive the music into an OfflineAudioContext. Only before the real context exists.
  function offline(offCtx, opts) {
    if (ctx) return null;
    opts = opts || {};
    ctx = offCtx; buildGraph();
    scene = opts.scene || 'level';
    musicBus.gain.value = musicLevel(); if (musicSend) musicSend.gain.value = musicLevel();
    if (opts.tension != null) setTension(opts.tension);
    musicOn = true; hidden = false; soundOn = true;
    startAmbient(true);
    const a = amb;
    if (a && opts.tension != null) { a.ten = opts.tension; a.bpm = VARIANTS[a.variant].bpm + (VARIANTS[a.variant].top - VARIANTS[a.variant].bpm) * opts.tension; }
    return (h) => { if (amb === a) schedule(a, h); };
  }
  // Test hook: play a sound at an offline time (after _offline).
  function offlineSfx(name, at, opts) { const fn = SOUNDS[name]; if (fn && ctx) fn(at, opts || {}); }

  SS.audio = {
    init, play, setMusic, buzz, unlock: onGesture, setTension,
    setSound(on) { soundOn = !!on; refresh(); },
    get ready() { return !!ctx && ctx.state === 'running'; },
    get supported() { return !!AC(); },
    get tension() { return tensionNow(); },
    _debug() { return { ctx, voices, ambient: !!amb, soundOn, musicOn, vibrateOn, hidden, scene, gestured }; },
    _music() { return amb ? { bpm: amb.bpm, ten: amb.ten, tension: tensionNow(), variant: amb.variant, part: amb.partName, lead: amb.lead, bar: amb.bar, step: amb.step, passes: amb.passes } : null; },
    _trace(on) { trace = on ? [] : null; return trace; },
    _offline: offline,
    _offlineSfx: offlineSfx,
    _stopAmbient: stopAmbient,
    _sounds: Object.keys(SOUNDS),
    _parts: PARTS,
    _pitch: { dstep, mtof }
  };
})(globalThis.SS = globalThis.SS || {});
