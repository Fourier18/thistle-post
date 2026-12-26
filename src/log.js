/* Play log (ported from Jarlight, rebuilt on the event bus). OWNER: agent D.
   Saves one record per finished attempt (win, satchel, tide, left) to the artifact's own database collection
   "plays" via window.claude.use('db'), with a localStorage queue as fallback. Nothing else is sent anywhere.
   Record: {at, v, mode, level, band, result, taps, tapTimes (ms since the deal, every tap), secs, peak, cap,
            continues, undos, boosters {return, nose}, tide {kind, target, limit}, calm}
   An attempt starts at 'levelStart'. A fail is logged at once; a continue after it reopens the same attempt,
   which is logged again when it ends (so a saved attempt shows as 'satchel' then 'win', continues 1). */
(function (SS) {
  'use strict';
  const QKEY = 'ss.playlog.queue.v1';
  let db = null, cur = null;

  function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function readQ() { try { return JSON.parse(globalThis.localStorage.getItem(QKEY) || '[]') || []; } catch (e) { return []; } }
  function writeQ(q) { try { globalThis.localStorage.setItem(QKEY, JSON.stringify(q.slice(-500))); } catch (e) { /* full or blocked */ } }

  function begin(d) {
    if (cur && !cur.logged && cur.taps > 0) record('left');
    const def = (d && d.def) || {};
    const tide = def.tide || {};
    cur = {
      t0: now(), mode: (d && d.mode) || 'level', level: d && d.levelId != null ? d.levelId : def.id, band: def.band || null,
      taps: 0, tapTimes: [], peak: 0, cap: def.cap || 7, continues: 0, undos: 0, boosters: { return: 0, nose: 0 },
      tide: { kind: tide.kind || 'none', target: tide.target == null ? null : tide.target, limit: tide.limit == null ? null : tide.limit },
      calm: !!((d && d.calm) || def.calm), logged: false, failed: false
    };
  }

  function record(result) {
    const g = cur;
    if (!g || g.logged) return null;
    g.logged = true;
    const rec = {
      at: new Date().toISOString(), v: SS.VERSION, mode: g.mode, level: g.level, band: g.band, result,
      taps: g.taps, tapTimes: g.tapTimes.slice(0, 2000), secs: Math.round((now() - g.t0) / 100) / 10,
      peak: g.peak, cap: g.cap, continues: g.continues, undos: g.undos, boosters: Object.assign({}, g.boosters),
      tide: Object.assign({}, g.tide), calm: g.calm
    };
    const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    if (db) save(id, rec); else { const q = readQ(); q.push({ id, rec }); writeQ(q); }
    return rec;
  }

  function save(id, rec) {
    try { Promise.resolve(db.doc('plays/' + id).set(rec)).catch(() => { const q = readQ(); q.push({ id, rec }); writeQ(q); }); }
    catch (e) { const q = readQ(); q.push({ id, rec }); writeQ(q); }
  }
  function flush() {
    const q = readQ(); if (!q.length || !db) return;
    writeQ([]);
    q.forEach(it => save(it.id, it.rec));
  }

  function leaveIfOpen() { if (cur && !cur.logged && cur.taps > 0) record('left'); }

  SS.playlog = {
    init() {
      const bus = SS.bus; if (!bus || this._inited) return;
      this._inited = true;
      bus.on('levelStart', begin);
      bus.on('tap', () => { if (!cur) return; cur.taps++; cur.tapTimes.push(Math.round(now() - cur.t0)); });
      bus.on('satchel', d => { if (!cur || !d) return; cur.peak = Math.max(cur.peak, d.count | 0); if (d.cap) cur.cap = d.cap; });
      bus.on('booster', d => {
        if (!cur || !d) return;
        const t = d.type;
        if (t === 'undo') cur.undos++;
        else if (t === 'return') cur.boosters.return++;
        else if (t === 'nose') cur.boosters.nose++;
        if (t === 'slot' || t === 'time' || (cur.failed && t === 'return')) { cur.continues++; cur.logged = false; cur.failed = false; }
      });
      bus.on('win', () => record('win'));
      bus.on('fail', d => { if (cur) { record(d && d.kind === 'tide' ? 'tide' : 'satchel'); cur.failed = true; } });
      bus.on('scene', d => { const n = d && d.name; if (n && n !== 'level' && n !== 'daily' && n !== 'letter') { leaveIfOpen(); } });
      if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', leaveIfOpen);
      const c = (typeof window !== 'undefined') && window.claude;
      if (c && typeof c.use === 'function') {
        try { Promise.resolve(c.use('db')).then(d => { if (d) { db = d; flush(); } }).catch(() => {}); } catch (e) { /* no db */ }
      }
    },
    _queue: readQ,
    _current: () => cur
  };
})(globalThis.SS = globalThis.SS || {});
