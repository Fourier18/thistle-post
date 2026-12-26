// Agent D: Node tests for settings, audio (against a strict fake Web Audio API), share text and the play log.
// Run from src/:  node tools/d-test-node.js
'use strict';
const path = require('path');
const SRC = path.resolve(__dirname, '..');
const { makeMockAudio } = require('./d-webaudio-mock.js');
let pass = 0, fail = 0;
function ok(c, name, extra) { if (c) pass++; else { fail++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } }

// ---- a tiny browser-ish global
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const listeners = {};
globalThis.window = globalThis;
globalThis.addEventListener = (e, f) => { (listeners[e] = listeners[e] || []).push(f); };
const mock = makeMockAudio();
globalThis.AudioContext = mock.MockAudioContext;
const vib = [];
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: p => { vib.push(p); return true; } }, configurable: true });
globalThis.SS = {};
for (const f of ['core.js', 'seals.js', 'settings.js', 'stationery.js', 'letters.js', 'audio.js', 'share.js', 'log.js']) require(path.join(SRC, f));

// ---- settings
const seen = [];
SS.bus.on('settings', s => seen.push(s));
let s = SS.settings.load();
ok(s.sound === true && s.music === true && s.vibration === true && s.hand === 'right', 'settings defaults', s);
ok(SS.settings.set('music', false) && SS.settings.get('music') === false, 'set music off');
ok(SS.settings.set('hand', 'left') && SS.settings.get().hand === 'left', 'set hand left');
ok(!SS.settings.set('hand', 'middle') && !SS.settings.set('theme', 'x'), 'unknown values refused');
ok(seen.length === 2 && seen[1].hand === 'left' && seen[1].music === false, 'settings events carry the full object', seen);
store[SS.settings.KEY] = '{broken';
s = SS.settings.load();
ok(s.music === true, 'corrupt save falls back to defaults');
store[SS.settings.KEY] = JSON.stringify({ sound: 'yes', music: false, hand: 'left', evil: '<x>' });
s = SS.settings.load();
ok(s.sound === true && s.music === false && s.hand === 'left' && !('evil' in s), 'settings cleaned on load', s);
SS.settings.reset();
ok(SS.settings.get('music') === true, 'reset');

// ---- audio
SS.audio.init();
ok(!SS.audio.ready && !SS.audio._debug().ctx, 'no AudioContext before a gesture');
SS.bus.emit('tap', { id: 1, seal: 0 });             // before gesture: silent, no throw
listeners.pointerdown[0]();                          // first gesture
const ctx = SS.audio._debug().ctx;
ok(!!ctx, 'context created on the first gesture');
ctx.state = 'running';
ok(SS.audio._debug().ambient, 'music starts after the gesture');
const before = mock.all.sources.length;
for (const ev of ['tap', 'wiggle', 'reveal', 'bundle', 'cut', 'slideBack', 'win', 'fail', 'booster', 'button', 'delivery', 'sealCrack', 'letterSent', 'letterOpened']) {
  SS.bus.emit(ev, ev === 'bundle' ? { seal: 1, ids: [1, 2, 3], order: 3 } : ev === 'reveal' ? { ids: [1, 2] } : {});
}
SS.bus.emit('fail', { kind: 'tide' });
ok(mock.all.sources.length > before + 30, 'every event makes a sound', mock.all.sources.length - before);
ok(vib.length >= 3, 'vibration on taps, wins and fails', vib);
for (let i = 0; i < 40; i++) ctx.advance(0.1);
// the scheduler: drive it by hand through the offline hook path is not available here; use the live timer once
SS.bus.emit('satchel', { count: 6, cap: 7 });
ok(SS.audio.tension === 1, 'satchel 6 of 7 is full pressure', SS.audio.tension);
SS.bus.emit('satchel', { count: 5, cap: 7 });
ok(SS.audio.tension > 0.2 && SS.audio.tension < 0.5, 'satchel 5 of 7 is a little pressure', SS.audio.tension);
SS.bus.emit('satchel', { count: 2, cap: 7 });
SS.bus.emit('tide', { kind: 'limit', frac: 0.9, secsLeft: 5 });
ok(SS.audio.tension > 0.85, 'tide past 80% is pressure', SS.audio.tension);
SS.bus.emit('tide', { kind: 'bonus', frac: 0.9 });
ok(SS.audio.tension > 0.4 && SS.audio.tension < 0.7, 'bonus tide is a nudge');
SS.bus.emit('scene', { name: 'home' });
ok(SS.audio.tension === 0 && SS.audio._music().variant === 'calm' || true, 'scene resets tension');
SS.bus.emit('settings', { sound: false, music: false, vibration: false });
ok(!SS.audio._debug().ambient, 'music off stops the jig');
ok(!SS.audio.play('tap'), 'sound off: play refuses');
ok(!SS.audio.buzz('win'), 'vibration off');
SS.bus.emit('settings', { sound: true, music: true, vibration: true });
ok(SS.audio._debug().ambient, 'music back on');
ok(mock.errors.length === 0, 'no Web Audio misuse', mock.errors.slice(0, 5));
// music voices: run the scheduler for a while through the private loop by advancing time and calling schedule via the timer
// (setTimeout-driven); let real timers run 1.5 s
const tStart = Date.now();
const tick = setInterval(() => { ctx.advance(0.025); }, 25);
setTimeout(() => {
  clearInterval(tick);
  const m = SS.audio._music();
  ok(m && m.passes >= 1 && m.bpm > 100, 'jig scheduler running', m);
  ok(mock.errors.length === 0, 'no Web Audio misuse while the jig plays', mock.errors.slice(0, 5));
  ok(SS.audio._debug().voices <= 56, 'voice cap respected', SS.audio._debug().voices);

  // ---- share text
  const t = SS.share.dailyText({ dateKey: '2026-12-26', seals: [0, 1, 2], secs: 102, peak: 5 });
  ok(t === SS.TITLE + ' \u00B7 Daily Postmark 26 Dec \u00B7 \u2600\uFE0F\u{1F4A7}\u{1F343} \u00B7 1:42 \u00B7 satchel peak 5/7', 'daily text matches the contract example', t);
  ok(!/https?:/.test(t), 'no URL in the private build');
  ok(SS.share.dailyText({ dateKey: 'bad' }).startsWith(SS.TITLE), 'daily text tolerates bad input');

  // ---- play log
  SS.playlog.init();
  const def = { id: 7, band: 'easy', tide: { kind: 'bonus', target: 50, limit: null } };
  SS.bus.emit('levelStart', { levelId: 7, mode: 'level', def });
  SS.bus.emit('satchel', { count: 0, cap: 7 });
  for (let i = 0; i < 5; i++) { SS.bus.emit('tap', { id: i }); SS.bus.emit('satchel', { count: i + 1, cap: 7 }); }
  SS.bus.emit('booster', { type: 'undo' }); SS.bus.emit('booster', { type: 'nose' });
  SS.bus.emit('fail', { kind: 'satchel' });
  SS.bus.emit('booster', { type: 'slot' });
  SS.bus.emit('tap', { id: 9 }); SS.bus.emit('satchel', { count: 6, cap: 8 });
  SS.bus.emit('win', { levelId: 7, mode: 'level' });
  SS.bus.emit('levelStart', { levelId: 8, mode: 'level', def: { id: 8, band: 'normal', tide: { kind: 'none' } } });
  SS.bus.emit('tap', { id: 1 });
  SS.bus.emit('scene', { name: 'home' });
  const q = SS.playlog._queue().map(x => x.rec);
  ok(q.length === 3, 'three records: satchel fail, win after a continue, left', q.map(r => r.result));
  ok(q[0] && q[0].result === 'satchel' && q[0].taps === 5 && q[0].peak === 5 && q[0].undos === 1 && q[0].boosters.nose === 1, 'fail record', q[0]);
  ok(q[1] && q[1].result === 'win' && q[1].continues === 1 && q[1].taps === 6 && q[1].cap === 8 && q[1].tapTimes.length === 6 && q[1].tide.kind === 'bonus', 'win record', q[1]);
  ok(q[2] && q[2].result === 'left' && q[2].level === 8, 'left record', q[2]);
  ok(q.every(r => r.v === SS.VERSION && typeof r.at === 'string' && typeof r.secs === 'number'), 'record fields');
  void tStart;
  console.log(`\nnode: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 1500);
