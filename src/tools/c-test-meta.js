// Agent C: unit tests for meta.js under Node 22.  Run: node tools/c-test-meta.js
const path = require('path');
const src = path.resolve(__dirname, '..');
const store = {};
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
globalThis.SS = {};
require(path.join(src, 'core.js'));
require(path.join(src, 'stationery.js'));
require(path.join(src, 'meta.js'));
const M = SS.meta;
let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); } }
const lvl = (id, band, tide) => ({ id, band: band || 'normal', tide: tide || { kind: 'none' } });

M.today = '2026-12-26';
M.reset();
let s = M.get();
ok(s.coins === 200 && s.stamps === 0 && s.level === 1 && s.firstRun === true, 'defaults');

// corrupt saves are tolerated
store[M.KEY] = '{not json'; M.load(); ok(M.get().coins === 200, 'corrupt save -> defaults');
store[M.KEY] = JSON.stringify({ version: 1, level: 'x', coins: -5, places: [3, 9, 'a'], postcards: 'no', album: { a: 1, b: true } });
M.load(); s = M.get();
ok(s.level === 1 && s.coins === 200 && s.places[0] === 3 && s.places[1] === 3 && s.places[2] === 0 && s.postcards.length === 6 && s.album.b === true && !s.album.a, 'field-by-field clean', s);
M.reset();

// places, costs, replies
ok(M.PLACES.length === 5 && M.PLACES.every(p => p.costs.length === 3 && p.steps.length === 3 && p.replies.length === 3), 'five places with 3 steps each');
ok(JSON.stringify(M.PLACES.map(p => p.costs)) === JSON.stringify([[1, 2, 2], [2, 2, 3], [2, 3, 3], [3, 3, 3], [3, 3, 4]]), 'costs per plan');
ok(M.PLACES.reduce((a, p) => a + p.costs.reduce((x, y) => x + y, 0), 0) === 39, '39 stamps for the island');
const allText = JSON.stringify(M.PLACES) + JSON.stringify(M.EVENTS) + JSON.stringify(M.ALBUM);
ok(!/puffin/i.test(allText), 'no puffins');
ok(!/Sealed/.test(allText), 'no hard-coded title');

// wins
let r = M.winLevel(lvl(1, 'tutorial'), { firstTry: true });
ok(r.stamps === 1 && r.coins === 30 && M.get().level === 2, 'win level 1: 1 stamp, 20+10 coins', r);
r = M.winLevel(lvl(1, 'tutorial'), { firstTry: true });
ok(r.stamps === 0 && r.coins === 0, 'replaying an old level pays nothing');
M.loseLevel(lvl(2, 'easy'), 'satchel');
ok(M.attemptsFor(lvl(2)) === 1, 'loss counted');
r = M.winLevel(lvl(2, 'hard'), { firstTry: false, bonus: true });
ok(r.stamps === 2 && r.coins === 50 && r.bonus, 'hard + bonus: 2 stamps, 45+5 coins', r);
ok(M.attemptsFor(lvl(2)) === 0, 'attempts cleared on win');
for (let i = 3; i <= 45; i++) M.winLevel(lvl(i, 'hard'), { firstTry: true, bonus: true });
ok(M.get().coins <= 200 + 30 + 50 + 43 * 60, 'coins never above 60 a win');

// boosters and continues
ok(M.boosterPrice('undo', 0, 10) === 0 && M.boosterPrice('undo', 1, 20) === 0 && M.boosterPrice('undo', 0, 20) === 60, 'undo prices');
ok(M.boosterPrice('return') === 150 && M.boosterPrice('nose') === 250, 'return 150, nose 250');
ok(M.continuePrice(0) === 300 && M.continuePrice(1) === 600 && M.continuePrice(2) === 900 && M.continuePrice(5) === 900, 'continues 300/600/900');
ok(M.freeUndos(lvl(15)) === Infinity && M.freeUndos(lvl(16)) === 1, 'free undo rules');
const c0 = M.get().coins; ok(M.spend(100) && M.get().coins === c0 - 100 && !M.spend(1e9), 'spend');

// calm seas
const t30 = lvl(30, 'normal', { kind: 'limit', target: 50, limit: 75 });
M.loseLevel(t30, 'tide'); ok(!M.calmSeasOffer(t30), 'no calm seas after 1 tide loss');
M.loseLevel(t30, 'tide'); ok(M.calmSeasOffer(t30), 'calm seas after 2 tide losses');
ok(!M.calmSeasOffer(lvl(20, 'normal', { kind: 'bonus', target: 40 })), 'no calm seas before 25 / on bonus levels');

// deliveries in order, postcards, album stamp, stationery unlock by place
M.reset();
M.get().stamps = 100; M.save();
const seen = [];
let d;
while ((d = M.nextDelivery())) { const b = M.buyDelivery(); seen.push([b.place, b.step, b.cost]); if (seen.length > 20) break; }
ok(seen.length === 15 && seen[0].join() === '0,0,1' && seen[14].join() === '4,2,4', '15 deliveries in order', seen);
s = M.get();
ok(s.stamps === 100 - 39 + 1 && s.postcards.length === 15, 'stamps spent (+1 for the event goal) and 15 postcards', s.stamps);
ok(['sk-postoffice', 'sk-bakery', 'sk-lighthouse', 'sk-croft', 'sk-harbour'].every(k => s.album[k]), 'a stamp per finished place');
ok(M.owns(10) && M.owns(11), 'place unlocks (airmail envelope, anchor emblem)');
ok(M.buyDelivery() === null, 'no delivery when the island is done');

// stationery rules
M.reset();
ok(M.owns(1) && M.owns(6), 'starter set owned');
ok(!M.owns(7), 'level item locked before its level');
M.get().level = 4; ok(M.checkUnlocks().includes(7) && M.owns(7), 'level 3 unlocks sea blue wax');
ok(M.isPaid(17) && M.owns(17), 'paid items: free to try, still marked paid');
ok(!M.grant(17), 'paid items are never granted');

// events: Boxing Day post
M.reset();
ok(M.current('2026-12-26').id === 'boxing-day' && M.current('2027-01-01').id === 'boxing-day', 'Boxing Day is current through 1 Jan');
ok(M.upcoming('2026-12-26', 2).map(e => e.id).join() === 'new-year,handwriting', 'next two events');
ok(M.current('2027-03-10') === null, 'no event in early March');
for (let i = 1; i <= 5; i++) M.winLevel(lvl(i, 'easy'), { firstTry: true });
ok(M.goalProgress('boxing-day', 'win5') === 5 && M.get().album['bx-causeway'], 'win 5 -> causeway stamp');
const st0 = M.get().stamps;
M.dailyResult('2026-12-26', { secs: 80, taps: 30, peak: 5, seals: [1, 2] });
M.get().stamps += 10; M.buyDelivery();
ok(M.get().album['bx-postbox'], 'daily + delivery -> postbox stamp');
ok(!M.eventDone('boxing-day') && !M.owns(13), 'holly set not yet');
const lr = M.addLetter('sent', { code: 'abc', at: 1 });
ok(M.eventDone('boxing-day') && M.owns(13) && M.owns(14) && M.owns(15) && M.owns(16) && M.get().album['bx-holly'], 'send a letter -> event done, holly set', lr);
ok(M.EVENTS[0].reward.stationery.length === 4 || M.eventStationery('boxing-day').length === 4, 'event reward lists the holly set');
M.today = '2027-01-05';
ok(M.eventProgress('boxing-day', 'win5', 1) === null, 'no progress after the event');
ok(M.addLetter('received', { code: 'x' }) && M.addLetter('received', { code: 'x' }).duplicate, 'received letters deduplicated');

// daily: streak pauses instead of resetting; month count; postmark stamps
M.reset();
M.today = '2027-01-10';
let dr = M.dailyResult('2027-01-10', { secs: 60 });
ok(dr.first && dr.stamps === 1 && dr.coins === 30 && dr.streak === 1 && dr.monthCount === 1, 'first daily', dr);
ok(M.dailyResult('2027-01-10', {}).first === false, 'one play a day counts');
M.today = '2027-01-11'; dr = M.dailyResult('2027-01-11', {}); ok(dr.streak === 2, 'next day streak 2');
M.today = '2027-01-15';
ok(M.streakInfo('2027-01-15').paused && M.streakInfo().streak === 2, 'gap -> paused, not reset');
dr = M.dailyResult('2027-01-15', {}); ok(dr.streak === 3 && dr.monthCount === 3, 'carries on after a gap', dr);
ok(M.get().album['pm-1-2027-01'] && !M.get().album['pm-5-2027-01'], 'postmark milestone 1 this month');
const pages = M.albumPages('2027-01-15');
ok(pages.length === 3 && pages[1].stamps[1].progress === '3 of 5', 'album pages with progress', pages[1].stamps[1]);
ok(pages.every(p => p.stamps.every(x => x.how && x.name)), 'every stamp says how to earn it');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
