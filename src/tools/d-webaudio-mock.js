// Ported from Jarlight tools/d-webaudio-mock.js (agent D).
// A strict fake Web Audio API for Node tests (agent D). It records every node and automation event
// and throws/records errors for things real browsers reject: exponential ramps to or from 0,
// non-finite values, negative times, start twice, stop before start, frequencies above Nyquist.
'use strict';

function makeMockAudio(opts) {
  opts = opts || {};
  const errors = [];
  const all = { nodes: [], sources: [], contexts: [] };
  const err = (m) => { errors.push(m); };
  const fin = (v, what) => { if (typeof v !== 'number' || !isFinite(v)) err('non-finite ' + what + ': ' + v); };

  class Param {
    constructor(ctx, name, v, min, max) {
      this.ctx = ctx; this.name = name; this._v = v; this.min = min; this.max = max; this.events = []; this.last = v;
      this.inputs = 0;
    }
    get value() { return this._v; }
    set value(v) { fin(v, this.name + '.value'); this._v = v; this.last = v; }
    _t(t) { fin(t, this.name + ' time'); if (t < 0) err(this.name + ' negative time ' + t); }
    _range(v) {
      if (this.name === 'frequency' && this.owner === 'osc' && (v <= 0 || v > this.ctx.sampleRate / 2)) err('osc frequency out of range ' + v);
      if (this.name === 'frequency' && this.owner === 'filter' && (v <= 0 || v > this.ctx.sampleRate / 2)) err('filter frequency out of range ' + v);
    }
    setValueAtTime(v, t) { fin(v, this.name); this._t(t); this._range(v); this.events.push(['set', v, t]); this.last = v; this._v = v; return this; }
    linearRampToValueAtTime(v, t) { fin(v, this.name); this._t(t); this._range(v); this.events.push(['lin', v, t]); this.last = v; return this; }
    exponentialRampToValueAtTime(v, t) {
      fin(v, this.name); this._t(t); this._range(v);
      if (v <= 0) err(this.name + ' exponential ramp to non-positive ' + v);
      if (!(this.last > 0)) err(this.name + ' exponential ramp from non-positive previous value ' + this.last);
      this.events.push(['exp', v, t]); this.last = v; return this;
    }
    setTargetAtTime(v, t, tc) {
      fin(v, this.name); this._t(t); fin(tc, 'timeConstant'); if (!(tc > 0)) err('timeConstant must be > 0');
      this.events.push(['target', v, t, tc]); this.last = v === 0 ? 1e-9 : v; return this;
    }
    cancelScheduledValues(t) { this._t(t); this.events.push(['cancel', t]); return this; }
  }

  class Node {
    constructor(ctx, kind) { this.context = ctx; this.kind = kind; this.outs = []; this.disconnected = false; all.nodes.push(this); }
    connect(dest) {
      if (!dest) { err(this.kind + '.connect(undefined)'); return dest; }
      if (!(dest instanceof Node) && !(dest instanceof Param)) err(this.kind + ' connect to non-node');
      if (dest.context && dest.context !== this.context) err('cross-context connect');
      if (dest instanceof Param) dest.inputs++;
      this.outs.push(dest); this.disconnected = false; return dest;
    }
    disconnect() { this.outs = []; this.disconnected = true; }
  }
  class Gain extends Node { constructor(c) { super(c, 'gain'); this.gain = new Param(c, 'gain', 1); } }
  class Filter extends Node {
    constructor(c) { super(c, 'biquad'); this.type = 'lowpass'; this.frequency = new Param(c, 'frequency', 350); this.frequency.owner = 'filter'; this.Q = new Param(c, 'Q', 1); this.gain = new Param(c, 'gain', 0); this.detune = new Param(c, 'detune', 0); }
  }
  class Comp extends Node {
    constructor(c) { super(c, 'compressor'); for (const [k, v] of [['threshold', -24], ['knee', 30], ['ratio', 12], ['attack', 0.003], ['release', 0.25]]) this[k] = new Param(c, k, v); }
  }
  class Panner extends Node { constructor(c) { super(c, 'panner'); this.pan = new Param(c, 'pan', 0); } }
  class Convolver extends Node {
    constructor(c) { super(c, 'convolver'); this._buf = null; this.normalize = true; }
    get buffer() { return this._buf; }
    set buffer(b) {
      if (b && b.sampleRate !== this.context.sampleRate) err('convolver buffer sample rate mismatch');
      this._buf = b;
    }
  }
  class Source extends Node {
    constructor(c, kind) { super(c, kind); this.started = null; this.stopped = null; this.onended = null; this.ended = false; all.sources.push(this); }
    start(t, offset, dur) {
      t = t || 0; fin(t, kind(this) + ' start');
      if (this.started !== null) err(this.kind + ' started twice');
      if (offset != null) { fin(offset, 'offset'); if (offset < 0) err('negative offset'); }
      this.started = t;
      if (dur != null) this.stopped = t + dur;
    }
    stop(t) {
      t = t == null ? this.context.currentTime : t; fin(t, this.kind + ' stop');
      if (this.started === null) err(this.kind + ' stop before start');
      else if (t < this.started) err(this.kind + ' stop time before start time');
      this.stopped = this.stopped === null ? t : Math.min(this.stopped, t);
    }
  }
  function kind(n) { return n.kind; }
  class Osc extends Source {
    constructor(c) { super(c, 'osc'); this.type = 'sine'; this.frequency = new Param(c, 'frequency', 440); this.frequency.owner = 'osc'; this.detune = new Param(c, 'detune', 0); }
  }
  class BufSrc extends Source {
    constructor(c) { super(c, 'buffer'); this.buffer = null; this.loop = false; this.playbackRate = new Param(c, 'playbackRate', 1); }
    start(t, o, d) { if (!this.buffer) err('buffer source started without buffer'); super.start(t, o, d); }
  }
  class Buffer {
    constructor(ch, len, sr) {
      if (!(ch >= 1 && len >= 1 && sr >= 3000)) err('bad createBuffer args');
      this.numberOfChannels = ch; this.length = len; this.sampleRate = sr; this.duration = len / sr;
      this._d = []; for (let i = 0; i < ch; i++) this._d.push(new Float32Array(len));
    }
    getChannelData(i) { return this._d[i]; }
  }

  class MockAudioContext {
    constructor(o) {
      if (opts.throwOnCreate) throw new Error('blocked');
      this.sampleRate = opts.sampleRate || 48000; this.currentTime = 0;
      this.state = opts.startState || 'suspended';
      this.destination = new Node(this, 'destination');
      this.calls = { resume: 0, suspend: 0 };
      this.options = o;
      all.contexts.push(this);
    }
    createGain() { return new Gain(this); }
    createOscillator() { return new Osc(this); }
    createBufferSource() { return new BufSrc(this); }
    createBiquadFilter() { return new Filter(this); }
    createDynamicsCompressor() { return new Comp(this); }
    createConvolver() { return new Convolver(this); }
    createStereoPanner() { return new Panner(this); }
    createBuffer(ch, len, sr) { return new Buffer(ch, len, sr); }
    resume() { this.calls.resume++; this.state = 'running'; return Promise.resolve(); }
    suspend() { this.calls.suspend++; this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    // test helper: move the clock and fire onended for sources that have stopped
    advance(dt) {
      if (this.state === 'running') this.currentTime += dt;
      for (const s of all.sources) {
        if (s.context === this && !s.ended && s.started !== null && s.stopped !== null && s.stopped <= this.currentTime) {
          s.ended = true; if (typeof s.onended === 'function') s.onended();
        }
      }
    }
  }
  return { MockAudioContext, errors, all };
}

module.exports = { makeMockAudio };
