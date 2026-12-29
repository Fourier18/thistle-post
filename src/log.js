/* Play log (ported from Jarlight, rebuilt on the event bus). OWNER: agent D.
   Saves one record per finished attempt (win, satchel, tide, left) on this device in every version (Pages site,
   installed app, Claude page), so the player can send it with "Send play log" in Settings. On the Claude page it
   also goes to the artifact's own database collection "plays" via window.claude.use('db'), with a queue as fallback.
   Every record is also posted in the background to Joshua's Google Form (FORM below); records that can't be sent
   (offline) stay marked unsent and go on the next open or when the phone is back online. Never blocks the game.
   Record: {at, v, mode, level, band, result, taps, tapTimes (ms since the deal, every tap), secs, peak, cap,
            continues, undos, boosters {return, nose}, tide {kind, target, limit}, calm}
   An attempt starts at 'levelStart'. A fail is logged at once; a continue after it reopens the same attempt,
   which is logged again when it ends (so a saved attempt shows as 'satchel' then 'win', continues 1). */
(function (SS) {
  'use strict';
  const QKEY = 'ss.playlog.queue.v1';
  const LKEY = 'ss.playlog.local.v1';      // every record, kept on this device (overseer, Dec 29)
  const SKEY = 'ss.playlog.sent.v1';       // how many of them have been sent with "Send play log"
  const LOCAL_MAX = 1000;
  const FKEY = 'ss.playlog.form.v1';       // ids of records already posted to the form
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScaUR_ki4sBqw53oiicYDeNYYXtuatYTSIbqQOokoAD3YgjWg/formResponse';
  const F_GAME = 'entry.1989775646', F_VER = 'entry.1667316869', F_REC = 'entry.959500977';
  let sending = false;
  let db = null, cur = null;

  function now() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function readQ() { try { return JSON.parse(globalThis.localStorage.getItem(QKEY) || '[]') || []; } catch (e) { return []; } }
  function writeQ(q) { try { globalThis.localStorage.setItem(QKEY, JSON.stringify(q.slice(-500))); } catch (e) { /* full or blocked */ } }

  function readL() { try { return JSON.parse(globalThis.localStorage.getItem(LKEY) || '[]') || []; } catch (e) { return []; } }
  function writeL(list) {
    list = list.slice(-LOCAL_MAX);
    for (let tries = 0; tries < 6; tries++) {
      try { globalThis.localStorage.setItem(LKEY, JSON.stringify(list)); return list; }
      catch (e) {                                   // storage full: thin the oldest tap times, then drop the oldest records
        if (tries < 2) list = list.map((r, i) => i < list.length / 2 ? Object.assign({}, r, { tapTimes: (r.tapTimes || []).slice(0, 50) }) : r);
        else list = list.slice(Math.ceil(list.length / 4));
      }
    }
    return list;
  }
  function sentCount() { try { return Math.max(0, parseInt(globalThis.localStorage.getItem(SKEY) || '0', 10) || 0); } catch (e) { return 0; } }
  function keepLocal(id, rec) {
    const before = readL(); const list = writeL(before.concat([Object.assign({ id }, rec)]));
    const dropped = before.length + 1 - list.length;
    if (dropped > 0) { try { globalThis.localStorage.setItem(SKEY, String(Math.max(0, sentCount() - dropped))); } catch (e) { /* blocked */ } }
  }

  function readF() { try { return JSON.parse(globalThis.localStorage.getItem(FKEY) || '[]') || []; } catch (e) { return []; } }
  function writeF(ids) { try { globalThis.localStorage.setItem(FKEY, JSON.stringify(ids.slice(-LOCAL_MAX * 2))); } catch (e) { /* blocked */ } }
  function formUnsent() { const done = new Set(readF()); return readL().filter(r => r && r.id && !done.has(r.id)); }
  // Posts unsent records to the form one at a time, in the background. A no-cors post can't read the reply,
  // so a record counts as sent once the request goes out without a network error.
  async function flushForm() {
    if (sending || typeof fetch !== 'function') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    sending = true;
    try {
      for (const r of formUnsent()) {
        const body = new URLSearchParams();
        body.set(F_GAME, SS.TITLE || 'Thistle Post'); body.set(F_VER, String(r.v || SS.VERSION || '')); body.set(F_REC, JSON.stringify(r));
        try { await fetch(FORM, { method: 'POST', mode: 'no-cors', body }); }
        catch (e) { break; }                          // offline or blocked: try again later
        const ids = readF(); ids.push(r.id); writeF(ids);
      }
    } finally { sending = false; }
  }
  function soonFlush(ms) { try { setTimeout(() => { flushForm().catch(() => {}); }, ms || 0); } catch (e) { /* no timers */ } }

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
    keepLocal(id, rec);
    soonFlush(300);
    const onClaude = typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function';
    if (db) save(id, rec); else if (onClaude) { const q = readQ(); q.push({ id, rec }); writeQ(q); }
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
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pagehide', leaveIfOpen);
        window.addEventListener('online', () => soonFlush(500));
      }
      soonFlush(4000);                                // records already on the phone go once, a few seconds after opening
      const c = (typeof window !== 'undefined') && window.claude;
      if (c && typeof c.use === 'function') {
        try { Promise.resolve(c.use('db')).then(d => { if (d) { db = d; flush(); } }).catch(() => {}); } catch (e) { /* no db */ }
      }
    },
    all: readL,
    count: () => readL().length,
    unsent: () => Math.max(0, readL().length - Math.min(sentCount(), readL().length)),
    // The whole log as a JSON file body: {game, v, sentAt, device, plays:[...]}
    exportText() {
      const plays = readL();
      return JSON.stringify({ game: SS.TITLE, v: SS.VERSION, sentAt: new Date().toISOString(),
        from: (typeof location !== 'undefined' && location.host) || 'file', count: plays.length, plays });
    },
    formUnsent: () => formUnsent().length,
    _flushForm: flushForm,
    markSent(n) { try { globalThis.localStorage.setItem(SKEY, String(n == null ? readL().length : n)); } catch (e) { /* blocked */ } },
    // Opens the share sheet with the log as a file (or text); falls back to copying, then to a download.
    async send() {
      const text = this.exportText(), n = readL().length;
      const name = (SS.TITLE || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-plays-' + new Date().toISOString().slice(0, 10) + '.json';
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      try {
        if (nav && nav.share && typeof File !== 'undefined') {
          const file = new File([text], name, { type: 'application/json' });
          if (!nav.canShare || nav.canShare({ files: [file] })) {
            await nav.share({ files: [file], title: (SS.TITLE || '') + ' play log' });
            this.markSent(n); return 'shared';
          }
        }
        if (nav && nav.share) { await nav.share({ title: (SS.TITLE || '') + ' play log', text }); this.markSent(n); return 'shared'; }
      } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
      try { if (nav && nav.clipboard && nav.clipboard.writeText) { await nav.clipboard.writeText(text); this.markSent(n); return 'copied'; } } catch (e) { /* fall through */ }
      try {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
        document.body.appendChild(a); a.click(); a.remove(); this.markSent(n); return 'downloaded';
      } catch (e) { return 'failed'; }
    },
    _queue: readQ,
    _current: () => cur
  };
})(globalThis.SS = globalThis.SS || {});
