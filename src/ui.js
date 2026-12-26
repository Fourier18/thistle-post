/* UI: every DOM screen and dialog, plus the game controller (levels, the Daily Postmark, sealed letter puzzles).
   Agent C. Codes against CONTRACT.md; every call into another module is guarded so a missing piece never breaks play. */
(function (SS) {
  'use strict';

  // ------------------------------------------------------------------
  // Fail-soft access to the other modules
  // ------------------------------------------------------------------
  const warned = {};
  function fnOf(mod, fn) {
    const m = mod === 'lettersUI' ? SS.lettersUI : SS[mod];
    if (m && typeof m[fn] === 'function') return m[fn].bind(m);
    if (!warned[mod + '.' + fn]) { warned[mod + '.' + fn] = true; if (typeof console !== 'undefined') console.warn('[ui] missing SS.' + mod + '.' + fn); }
    return null;
  }
  function call(mod, fn, ...args) {
    const f = fnOf(mod, fn);
    if (!f) return undefined;
    try { return f(...args); } catch (e) { console.error('[ui] SS.' + mod + '.' + fn + ' failed', e); return undefined; }
  }
  const R = (fn, ...a) => call('rules', fn, ...a);
  const V = (fn, ...a) => call('render', fn, ...a);
  const M = (fn, ...a) => call('meta', fn, ...a);
  function has(mod, fn) { const m = SS[mod]; return !!(m && typeof m[fn] === 'function'); }
  function emit(evt, data) { if (SS.bus) SS.bus.emit(evt, data); }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  function waitFor(p, ms) {
    if (!p || typeof p.then !== 'function') return sleep(Math.min(ms, 30));
    return Promise.race([Promise.resolve(p).catch(() => {}), sleep(ms)]);
  }
  function meta() {
    const s = SS.meta && SS.meta.get ? SS.meta.get() : null;
    return s || { level: 1, stamps: 0, coins: 200, places: [0, 0, 0, 0, 0], postcards: [], album: {}, daily: { streak: 0 }, firstRun: false, seenPieces: {} };
  }
  function setting(k, d) {
    const S = SS.settings;
    if (!S || typeof S.get !== 'function') return d;
    let v;
    try { const all = S.get(); v = (all && typeof all === 'object') ? all[k] : S.get(k); } catch (e) { v = undefined; }
    return v === undefined || v === null ? d : v;
  }
  function nowMs() { const p = globalThis.performance; return (p && typeof p.now === 'function') ? p.now() : Date.now(); }
  function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); const m = Math.floor(sec / 60), r = sec % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function todayKey() { return SS.meta && SS.meta.todayKey ? SS.meta.todayKey() : SS.util.dateKey(new Date()); }
  function shortDate(k) { return SS.meta && SS.meta.shortDate ? SS.meta.shortDate(k) : k; }
  function levelCount() { return (SS.levels && (SS.levels.count || (SS.levels.pack && SS.levels.pack.length))) || 45; }
  function numId(def) { return def && typeof def.id === 'number' ? def.id : 0; }
  function places() { return (SS.meta && SS.meta.PLACES) || []; }
  function stationery(id) {
    if (SS.stationery && typeof SS.stationery.get === 'function') { try { const e = SS.stationery.get(id); if (e) return e; } catch (e) { /* */ } }
    return (SS.STATIONERY || []).find(e => e && e.id === id) || null;
  }

  // ------------------------------------------------------------------
  // Icons: small inline SVGs (no emoji, so they draw the same on every phone)
  // ------------------------------------------------------------------
  const ICONS = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h5v-6h3v6h5V10"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2.2" class="f"/><circle cx="15" cy="12" r="2.2" class="f"/><circle cx="7.5" cy="18" r="2.2" class="f"/>',
    stamp: '<path d="M5 3.5h14v17H5z" stroke-dasharray="2 1.6"/><path d="M8 7h8v8H8z" class="f"/>',
    coin: '<circle cx="12" cy="12" r="8.5" class="f"/><circle cx="12" cy="12" r="5" class="ring"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12H8"/>',
    'return': '<path d="M12 14V3M7.5 7.5 12 3l4.5 4.5"/><path d="M4 12v8h16v-8"/>',
    nose: '<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 6 6"/><path d="M8 9.5h.01M12 9.5h.01" stroke-width="3"/>',
    restart: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v5h-5"/>',
    calendar: '<path d="M4 6h16v14H4z"/><path d="M4 10h16M8 3.5v4M16 3.5v4"/>',
    pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="m14 7 3 3"/>',
    letterbox: '<path d="M3 7h18v13H3z"/><path d="m3 7 9 7 9-7"/>',
    album: '<path d="M4 5h7.2v15H4zM12.8 5H20v15h-7.2z"/>',
    postmark: '<circle cx="9" cy="12" r="6"/><path d="M15 9q3-2.5 6 0M15 12q3-2.5 6 0M15 15q3-2.5 6 0"/>',
    play: '<path d="M8 4.5 19 12 8 19.5z" class="f"/>',
    deliver: '<path d="M4 8 12 4l8 4v9l-8 4-8-4z"/><path d="m4 8 8 4 8-4M12 12v9"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>',
    back: '<path d="M15 5 8 12l7 7"/>',
    open: '<path d="M3 10l9-6 9 6v10H3z"/><path d="m3 10 9 6 9-6"/>',
    tide: '<path d="M3 10q3-3 6 0t6 0 6 0M3 16q3-3 6 0t6 0 6 0"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    star: '<path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z" class="f"/>'
  };
  function icon(name) {
    const s = el('span', 'ic');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + (ICONS[name] || '') + '</svg>';
    return s;
  }

  // ------------------------------------------------------------------
  // DOM helpers
  // ------------------------------------------------------------------
  let doc, root, topEl, midEl, bottomEl, dlgLayer, toastEl;
  function el(tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(parent, ...kids) {
    for (const k of kids) {
      if (k == null || k === false) continue;
      if (Array.isArray(k)) { add(parent, ...k); continue; }
      parent.appendChild(typeof k === 'string' ? doc.createTextNode(k) : k);
    }
    return parent;
  }
  function clear(e) { while (e && e.firstChild) e.removeChild(e.firstChild); return e; }
  // A labelled button; every press emits 'button' {id}. o: {cls, icon, sub, disabled, pressed, role, checked, aria}
  function btn(id, label, onClick, o) {
    o = o || {};
    const b = el('button', 'btn' + (o.cls ? ' ' + o.cls : ''));
    b.type = 'button';
    b.dataset.id = id;
    if (o.icon) add(b, icon(o.icon));
    const txt = el('span', 'btn-text');
    const lab = el('span', 'btn-label', label);
    lab.setAttribute('data-fit', '15');
    add(txt, lab);
    if (o.sub) { const sb = el('span', 'btn-sub', o.sub); sb.setAttribute('data-fit', '15'); add(txt, sb); }
    add(b, txt);
    if (o.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    if (o.pressed != null) b.setAttribute('aria-pressed', o.pressed ? 'true' : 'false');
    if (o.role) b.setAttribute('role', o.role);
    if (o.checked != null) b.setAttribute('aria-checked', o.checked ? 'true' : 'false');
    if (o.aria) b.setAttribute('aria-label', o.aria);
    b.addEventListener('click', (ev) => {
      if (b.disabled) return;
      const dlg = b.closest && b.closest('.dialog');
      if (dlg && dlg.dataset.armed !== '1') { ev.preventDefault(); return; } // a stray tap from the table can't hit a dialog button
      emit('button', { id });
      try { onClick && onClick(ev); } catch (e) { console.error('[ui] button ' + id, e); }
    });
    return b;
  }
  // A cream card with a perforated stamp edge: the outer box draws the edge, the inner one scrolls.
  function sheetBox(cls) {
    const o = el('section', 'sheet' + (cls ? ' ' + cls : ''));
    const i = el('div', 'sheet-in');
    o.appendChild(i);
    return [o, i];
  }
  function stat(value, label, iconName, cls) {
    const s = el('div', 'stat' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-label', value + ' ' + label);
    const top = el('span', 'stat-top');
    if (iconName) add(top, icon(iconName));
    add(top, el('span', 'stat-val', String(value)));
    add(s, top, el('span', 'stat-label', label));
    return s;
  }
  function countsStats(withCoins) {
    const s = meta();
    const out = [stat(s.stamps, 'Stamps', 'stamp', 'stat-stamps')];
    if (withCoins !== false) out.push(stat(s.coins, 'Coins', 'coin', 'stat-coins'));
    return out;
  }
  function canvasEl(w, h, draw, cls) {
    const c = el('canvas', 'pic' + (cls ? ' ' + cls : ''));
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    c.style.width = w + 'px'; c.style.height = h + 'px';
    c.setAttribute('aria-hidden', 'true');
    const ctx = c.getContext && c.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      try { draw(ctx, w, h); } catch (e) { console.error('[ui] drawing', e); }
    }
    return c;
  }

  // ------------------------------------------------------------------
  // Bars, insets and the fit pass (text never spills out of a control)
  // ------------------------------------------------------------------
  function setBars(top, mid, bottomRows, status) {
    clear(topEl); clear(midEl); clear(bottomEl);
    topEl.classList.remove('off');
    const main = el('div', 'top-main');
    add(main, top || []);
    add(topEl, main);
    if (status && status.length) { const st = el('div', 'top-status'); add(st, status); add(topEl, st); }
    add(midEl, mid || []);
    const rows = (bottomRows || []).filter(r => r && r.length);
    for (const r of rows) { const row = el('div', 'bar-row'); add(row, r); add(bottomEl, row); }
    bottomEl.classList.toggle('empty', !rows.length);
    midEl.className = 'mid mid-' + (screen || 'none');
    refit();
  }
  function spills(e) { return e.scrollWidth > e.clientWidth + 1; }
  function anySpill(container) {
    if (!container || !container.getBoundingClientRect) return false;
    if (spills(container)) return true;
    for (const e of container.querySelectorAll('.btn, .btn-label, .btn-sub, .stat, .stat-val, .stat-label, .top-title, .top-heading, .app-name, .cap, .chip')) {
      if (e.offsetParent !== null && spills(e)) return true;
    }
    return false;
  }
  const ROW_STEPS = ['', 'fit-2col', 'fit-1col'];
  const TOP_STEPS = ['', 'fit-wrap'];
  const NAV_STEPS = ['', 'fit-2col'];
  function stepFit(container, steps) {
    for (const c of steps) if (c) container.classList.remove(c);
    if (!container.isConnected || !container.getBoundingClientRect().width) return;
    for (let i = 1; i < steps.length && anySpill(container); i++) {
      if (steps[i - 1]) container.classList.remove(steps[i - 1]);
      container.classList.add(steps[i]);
    }
  }
  function fitLayout() {
    if (!topEl) return;
    try {
      for (const e of root.querySelectorAll('[data-fit]')) e.style.fontSize = '';
      stepFit(topEl, TOP_STEPS);
      for (const r of bottomEl.querySelectorAll('.bar-row')) {
        if (r.classList.contains('row-main')) continue;
        stepFit(r, r.classList.contains('row-nav') ? NAV_STEPS : ROW_STEPS); // home nav never stacks 4 high over the island
      }
      for (const r of root.querySelectorAll('.chip-row, .tab-row, .dialog-buttons.row')) stepFit(r, ROW_STEPS);
      if (SS.fitAll) SS.fitAll(root);
    } catch (e) { console.error('[ui] fit', e); }
  }
  let lastInsets = { top: -1, bottom: -1 };
  function measureInsets() {
    if (!topEl) return;
    let t = Math.round(topEl.getBoundingClientRect().height) || 0;
    let b = bottomEl.classList.contains('empty') ? 0 : Math.round(bottomEl.getBoundingClientRect().height) || 0;
    if (t !== lastInsets.top || b !== lastInsets.bottom) {
      lastInsets = { top: t, bottom: b };
      V('setInsets', { top: t, bottom: b });
      doc.documentElement.style.setProperty('--top-h', t + 'px');
      doc.documentElement.style.setProperty('--bottom-h', b + 'px');
    }
  }
  function refit() {
    fitLayout();
    measureInsets();
    const raf = globalThis.requestAnimationFrame;
    if (typeof raf === 'function') raf(() => { measureInsets(); }); else setTimeout(measureInsets, 0);
  }

  // ------------------------------------------------------------------
  // Toasts and dialogs
  // ------------------------------------------------------------------
  let toastTimer = null;
  function toast(text) {
    if (!toastEl || !text) return;
    if (game && numId(game.def) <= 3 && game.mode === 'level') return; // levels 1-3 are wordless
    toastEl.textContent = text;
    toastEl.classList.toggle('toast-top', isPlayScreen());
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), text.length > 60 ? 4200 : 2600);
  }

  let dialogOpen = false, dialogResolve = null;
  // spec: {title, lines:[string|Node], buttons:[{id,label,sub,icon,primary,cls,disabled,onClick,keep}], cls, row}
  function openDialog(spec) {
    timerAccrue();
    closeDialog(true);
    const box = el('div', 'dialog' + (spec.cls ? ' ' + spec.cls : ''));
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.dataset.armed = '0';
    const inner = el('div', 'dialog-inner');
    if (spec.title) {
      const h = el('h2', 'dialog-title', spec.title);
      h.id = 'dlg-title';
      box.setAttribute('aria-labelledby', 'dlg-title');
      add(inner, h);
    }
    const body = el('div', 'dialog-body');
    for (const ln of spec.lines || []) add(body, typeof ln === 'string' ? el('p', 'dialog-text', ln) : ln);
    add(inner, body);
    const row = el('div', 'dialog-buttons' + (spec.row ? ' row' : ''));
    for (const b of spec.buttons || []) {
      add(row, btn(b.id, b.label, () => {
        const res = dialogResolve; dialogResolve = null;
        if (!b.keep) closeDialog();
        if (res) res(b.id);
        if (b.onClick) b.onClick();
      }, { cls: 'btn-big' + (b.primary ? ' btn-primary' : ' btn-second') + (b.cls ? ' ' + b.cls : ''), sub: b.sub, icon: b.icon, disabled: b.disabled }));
    }
    add(inner, row);
    add(box, inner);
    add(dlgLayer, box);
    dlgLayer.classList.add('open');
    dialogOpen = true;
    const arm = () => { box.dataset.armed = '1'; box.classList.add('armed'); };
    if (UI.ARM_MS > 0) setTimeout(arm, UI.ARM_MS); else arm();
    refit();
    try { const first = row.querySelector('button:not([disabled])'); if (first) first.focus({ preventScroll: true }); } catch (e) { /* */ }
    return box;
  }
  function closeDialog(replacing) {
    if (!dlgLayer) return;
    if (dialogResolve) { const r = dialogResolve; dialogResolve = null; r(null); }
    clear(dlgLayer);
    if (!replacing) dlgLayer.classList.remove('open');
    dialogOpen = false;
    if (game && game.timer) game.timer.lastTs = nowMs();
  }
  function confirmDialog(title, text, yesLabel, noLabel, onYes, onNo) {
    openDialog({ title, lines: [text], buttons: [
      { id: 'confirm-yes', label: yesLabel, primary: true, onClick: onYes },
      { id: 'confirm-no', label: noLabel, onClick: onNo }
    ] });
  }
  // Public: dialog({title, body(el|string), buttons:[{id,label,primary}]}) -> Promise<id|null>
  function dialog(spec) {
    spec = spec || {};
    return new Promise(resolve => {
      const lines = [];
      if (spec.body != null) {
        if (typeof spec.body === 'string') lines.push(spec.body);
        else lines.push(spec.body);
      }
      const buttons = (spec.buttons && spec.buttons.length ? spec.buttons : [{ id: 'ok', label: 'OK', primary: true }])
        .map(b => ({ id: b.id, label: b.label, sub: b.sub, primary: !!b.primary, icon: b.icon }));
      openDialog({ title: spec.title, lines, buttons, cls: spec.cls });
      dialogResolve = resolve;
    });
  }

  // ------------------------------------------------------------------
  // Shared state
  // ------------------------------------------------------------------
  let screen = null;      // 'home' | 'level' | 'daily' | 'letter' | 'dailyResult' | 'albums' | 'settings' | 'away'
  let sceneName = null;
  let game = null;
  let dailyTimer = null;
  let albumTab = 'postcards';
  function isPlayScreen() { return screen === 'level' || screen === 'daily' || screen === 'letter'; }
  function setScene(renderScene, name) {
    V('setScene', renderScene);
    if (renderScene !== 'level') { V('setTide', null); V('showHand', null); }
    if (name !== sceneName) { sceneName = name; emit('scene', { name }); }
  }
  function islandFocus() { const p = meta().places; for (let i = 0; i < p.length; i++) if (p[i] < 3) return i; return 4; }
  function setIsland() { V('setIsland', { places: meta().places.slice(), focus: islandFocus() }); }
  function stopDailyTimer() { if (dailyTimer) { clearInterval(dailyTimer); dailyTimer = null; } }
  function untilMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const mins = Math.max(1, Math.ceil((next - now) / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return 'Next Daily Postmark in ' + (h ? h + ' h ' : '') + m + ' min';
  }
  function homeButton(onClick, label) { return btn('home', label || 'Home', onClick || goHome, { cls: 'top-btn', icon: label === 'Back' ? 'back' : 'home' }); }
  function titleBlock(text, sub) {
    const t = el('div', 'top-title');
    const n = el('span', 'app-name', text); n.setAttribute('data-fit', '15');
    add(t, n);
    if (sub) add(t, el('span', 'top-sub', sub));
    return t;
  }
  function leaveToScreen() { stopTicker(); emitTideNone(); game = null; closeDialog(); stopDailyTimer(); }

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------
  function goHome() {
    if (game && isPlayScreen() && game.mode !== 'letter' && !game.over && game.taps > 0) recordLeave(game);
    leaveToScreen();
    screen = 'home';
    setScene('home', 'home');
    V('setGauge', null);
    setIsland();
    const s = meta();
    const d = M('nextDelivery');
    const canDeliver = !!(d && s.stamps >= d.cost);
    const count = levelCount();
    const levelsLeft = s.level <= count;

    const settingsBtn = btn('nav-settings', 'Settings', showSettings, { cls: 'top-btn', icon: 'settings' });
    const stats = el('div', 'top-stats'); add(stats, countsStats());

    // the post calendar strip
    const mid = [];
    const cal = el('div', 'chip-row calendar');
    cal.setAttribute('aria-label', 'Post calendar');
    const cur = M('current', todayKey());
    const ups = M('upcoming', todayKey(), cur ? 2 : 3) || [];
    if (cur) {
      const done = cur.goals.filter(g => (M('goalProgress', cur.id, g.id) || 0) >= g.need).length;
      add(cal, btn('event-' + cur.id, cur.short || cur.name, () => showEvent(cur), { cls: 'chip chip-live', sub: 'Now: ' + done + '/' + cur.goals.length, aria: cur.name + ', on now, ' + done + ' of ' + cur.goals.length + ' goals done' }));
    }
    for (const e of ups) add(cal, btn('event-' + e.id, e.short || e.name, () => showEvent(e), { cls: 'chip', sub: shortDate(e.start), aria: e.name + ', from ' + shortDate(e.start) }));
    mid.push(cal);
    const si = M('streakInfo', todayKey()) || { streak: 0, monthCount: 0, playedToday: false, paused: false };
    const note = el('p', 'home-note');
    note.textContent = 'Postmarks this month: ' + si.monthCount + ' \u00b7 Daily streak: ' + si.streak + (si.paused ? ' (paused)' : '');
    mid.push(note);

    const mainRow = [];
    if (canDeliver) {
      mainRow.push(btn('deliver', 'Deliver: ' + d.stepName + ' (' + plural(d.cost, 'stamp') + ')', deliverNow, { cls: 'btn-main btn-primary pulse grow2', icon: 'deliver', sub: d.name }));
      if (levelsLeft) mainRow.push(btn('play', 'Play level ' + s.level, () => startLevel(s.level), { cls: 'btn-main btn-second grow1', icon: 'play' }));
    } else if (levelsLeft) {
      mainRow.push(btn('play', 'Play level ' + s.level, () => startLevel(s.level), {
        cls: 'btn-main btn-primary grow2', icon: 'play',
        sub: d ? 'Next delivery: ' + plural(d.cost, 'stamp') + ' (you have ' + s.stamps + ')' : 'Little Skerry is restored'
      }));
    } else {
      mainRow.push(btn('play', 'All ' + count + ' levels done', null, { cls: 'btn-main grow2', disabled: true, sub: 'More levels are coming' }));
    }
    const nav = [
      btn('nav-daily', 'Daily Postmark', openDaily, { cls: 'nav-btn' + (si.playedToday ? '' : ' has-new'), icon: 'postmark', aria: 'Daily Postmark' + (si.playedToday ? ', played today' : ', new today') }),
      btn('nav-desk', 'Writing Desk', () => openLetters('openDesk'), { cls: 'nav-btn', icon: 'pen' }),
      btn('nav-letterbox', 'Letterbox', () => openLetters('openLetterbox'), { cls: 'nav-btn', icon: 'letterbox' }),
      btn('nav-albums', 'Albums', () => showAlbums(), { cls: 'nav-btn', icon: 'album' })
    ];
    setBars([settingsBtn, titleBlock(SS.TITLE || ''), stats], mid, [mainRow, nav]);
    const rowsEl = bottomEl.querySelectorAll('.bar-row');
    rowsEl[0].classList.add('row-main');
    if (rowsEl[1]) rowsEl[1].classList.add('row-nav');
    refit();
  }
  function openLetters(fn) {
    if (!SS.lettersUI || typeof SS.lettersUI[fn] !== 'function') { toast('Letters are not ready in this build yet'); return; }
    leaveToScreen();
    screen = 'away';
    try { SS.lettersUI[fn](); } catch (e) { console.error('[ui] lettersUI.' + fn, e); goHome(); }
  }

  function showEvent(ev) {
    const k = todayKey();
    const live = !!ev.live && k >= ev.start && k <= ev.end;
    const lines = [el('p', 'dialog-text dates', shortDate(ev.start) + ' to ' + shortDate(ev.end)), ev.blurb];
    const list = el('ul', 'goal-list');
    for (const g of ev.goals) {
      const p = live || ev.live ? (M('goalProgress', ev.id, g.id) || 0) : 0;
      const done = p >= g.need;
      const li = el('li', 'goal' + (done ? ' done' : ''));
      add(li, icon(done ? 'check' : 'star'), el('span', 'goal-text', g.text + (ev.live ? ' (' + Math.min(p, g.need) + ' of ' + g.need + ')' : '')));
      add(list, li);
    }
    lines.push(list);
    if (ev.live) {
      const ids = (M('eventStationery', ev.id) || []);
      const names = ids.map(id => (stationery(id) || {}).name).filter(Boolean);
      lines.push('Each goal you finish pays 1 stamp. Finish them all for ' + (names.length ? names.join(', ') : 'the holly stationery') + ', and fill a page of 3 stamps in your album.');
      if (!live) lines.push(k < ev.start ? 'Starts ' + shortDate(ev.start) + '.' : 'This event has ended.');
      if (M('eventDone', ev.id)) lines.push(el('p', 'dialog-text good', 'All done! The holly set is on your Writing Desk.'));
    } else {
      lines.push('Starts ' + shortDate(ev.start) + '. Planned reward: ' + (ev.reward && ev.reward.promise ? ev.reward.promise : 'a stationery set') + '.');
      lines.push(el('p', 'dialog-text dim', 'Coming in a later build.'));
    }
    openDialog({ title: ev.name, cls: 'dialog-event', lines, buttons: [{ id: 'event-ok', label: 'OK', primary: true }] });
  }

  // ---- Deliveries ----
  async function deliverNow() {
    const r = M('buyDelivery');
    if (!r) { toast('Not enough stamps yet'); goHome(); return; }
    emit('delivery', { place: r.place, step: r.step });
    if (r.placeDone) emit('placeDone', { place: r.place });
    setIsland();
    goHome();
    const p = V('celebrateDelivery', r.place);
    await waitFor(p, 1600);
    if (screen !== 'home') return;
    showPostcard(r);
  }
  function postcardCanvas(place, step, w, h) {
    return canvasEl(w, h, (ctx) => {
      // render draws a place with `step` deliveries done, so the postcard for delivery index k shows k + 1 done
      if (has('render', 'drawPostcard')) SS.render.drawPostcard(ctx, w, h, { place, step: step + 1 });
      else fallbackPostcard(ctx, w, h, place, step);
    }, 'postcard-pic');
  }
  function fallbackPostcard(ctx, w, h, place, step) {
    const P = SS.PALETTE;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, P.sky); g.addColorStop(0.62, P.sky); g.addColorStop(0.62, P.sea); g.addColorStop(1, P.seaDeep);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = P.green; ctx.beginPath(); ctx.ellipse(w / 2, h * 0.66, w * 0.42, h * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = P.paper; ctx.fillRect(w * 0.4, h * 0.36, w * 0.2, h * 0.22);
    ctx.fillStyle = P.red; ctx.beginPath(); ctx.moveTo(w * 0.37, h * 0.37); ctx.lineTo(w * 0.5, h * 0.24); ctx.lineTo(w * 0.63, h * 0.37); ctx.fill();
    ctx.strokeStyle = P.gold; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = P.ink; ctx.font = '600 12px ' + SS.FONT; ctx.fillText((places()[place] || {}).name + ' ' + (step + 1) + '/3', 8, 16);
  }
  function showPostcard(r) {
    const pl = places()[r.place] || {};
    const lines = [];
    const wrap = el('div', 'postcard');
    add(wrap, postcardCanvas(r.place, r.step, 260, 156));
    const q = el('blockquote', 'reply');
    add(q, el('p', 'reply-text', r.reply || pl.replies[r.step]), el('p', 'reply-from', '\u2014 ' + (r.resident || pl.resident)));
    add(wrap, q);
    lines.push(wrap);
    if (r.albumStamps && r.albumStamps.length) lines.push(el('p', 'dialog-text good', 'A new stamp for your album: ' + (pl.name || '') + '.'));
    for (const id of r.unlocked || []) { const e = stationery(id); if (e) lines.push(el('p', 'dialog-text good', 'New at your Writing Desk: ' + e.name + '.')); }
    const buttons = [{ id: 'postcard-ok', label: 'Keep the postcard', primary: true, onClick: goHome }];
    if (r.islandDone) {
      lines.push(el('p', 'dialog-text good', 'Little Skerry is restored! Every place is back to life.'));
      buttons.unshift({ id: 'postcard-share', label: 'Share an island postcard', icon: 'share', keep: true, onClick: shareIsland });
    }
    openDialog({ title: (pl.name || 'Delivery') + ': ' + (pl.steps ? pl.steps[r.step] : ''), cls: 'dialog-postcard', lines, buttons });
  }
  async function shareIsland() {
    let blob = null;
    try { blob = await call('share', 'islandCard', meta().places.slice()); } catch (e) { blob = null; }
    const res = await Promise.resolve(call('share', 'share', { text: (SS.TITLE || '') + ': Little Skerry is restored!', blob })).catch(() => 'failed');
    toast(res === 'shared' ? 'Shared' : res === 'copied' ? 'Copied' : 'Could not share from here');
  }

  // ------------------------------------------------------------------
  // The tide clock
  // ------------------------------------------------------------------
  let ticker = null;
  function newTimer(g) {
    if (g.mode !== 'level' || g.calm) return null;
    const t = g.def.tide;
    if (!t || !t.kind || t.kind === 'none') return null;
    const target = +t.target || 60, limit = +t.limit || Math.round(target * 1.5);
    return { kind: t.kind, target, limit, extra: 0, ms: 0, started: false, lastTs: 0, lastSec: -1, bonusMissed: false, dealtAt: nowMs(), lastEmit: 0 };
  }
  function limitOf(t) { return t.limit + t.extra; }
  function clockRuns(g) { return !!(g && g.timer && g.timer.started && !g.over && game === g && !dialogOpen && isPlayScreen() && !(doc && doc.hidden)); }
  function timerAccrue() {
    const g = game; if (!g || !g.timer) return;
    const t = g.timer, n = nowMs();
    if (clockRuns(g)) t.ms += Math.min(1500, Math.max(0, n - t.lastTs));
    t.lastTs = n;
  }
  function startTicker() { if (!ticker) ticker = setInterval(tick, 250); }
  function stopTicker() { if (ticker) { clearInterval(ticker); ticker = null; } }
  function startClock(g) {
    const t = g.timer; if (!t || t.started) return;
    t.started = true; t.lastTs = nowMs(); t.lastSec = -1;
  }
  function emitTideNone() { emit('tide', { kind: 'none', frac: 0, secsLeft: 0 }); V('setTide', null); }
  function tick() {
    const g = game;
    if (!g || !g.timer) { stopTicker(); return; }
    const t = g.timer;
    // the clock starts 3 s after the deal, or on the first tap if sooner
    if (!t.started && !g.over && !dialogOpen && !(doc && doc.hidden) && nowMs() - t.dealtAt >= 3000) startClock(g);
    timerAccrue();
    if (!clockRuns(g)) return;
    const used = t.ms / 1000;
    if (t.kind === 'limit') {
      const lim = limitOf(t), left = Math.max(0, lim - used), frac = SS.util.clamp(used / lim, 0, 1);
      emit('tide', { kind: 'limit', frac, secsLeft: left });
      V('setTide', { kind: 'limit', frac });
      showClock(g);
      if (used >= lim) onTideIn(g);
    } else if (!t.bonusMissed) {
      const left = Math.max(0, t.target - used), frac = SS.util.clamp(used / t.target, 0, 1);
      if (used > t.target) { t.bonusMissed = true; emitTideNone(); showClock(g); return; }
      emit('tide', { kind: 'bonus', frac, secsLeft: left });
      V('setTide', { kind: 'bonus', frac });
      showClock(g);
    }
  }
  function showClock(g) {
    const t = g && g.timer, c = g && g.clockEl;
    if (!t || !c) return;
    const used = t.ms / 1000;
    let text, cls = 'cap clock';
    if (t.kind === 'limit') {
      const left = Math.max(0, limitOf(t) - used);
      text = 'Tide ' + fmtTime(left);
      cls += ' clock-tide' + (left <= 10 ? ' low' : left <= 25 ? ' warm' : '');
      c.setAttribute('aria-label', 'The tide comes in in ' + fmtTime(left));
    } else if (t.bonusMissed) {
      text = 'Low tide bonus missed'; cls += ' clock-missed';
    } else {
      text = 'Low tide bonus ' + fmtTime(t.target - used); cls += ' clock-bonus';
    }
    if (g.clockBumpUntil && nowMs() < g.clockBumpUntil) cls += ' bump';
    if (c.textContent !== text) c.textContent = text;
    if (c.className !== cls) c.className = cls;
  }
  function onTideIn(g) {
    if (g.over || game !== g) return;
    g.over = true;
    emitTideNone();
    V('setTide', { kind: 'limit', frac: 1 });
    V('failShow', 'tide');
    emit('fail', Object.assign({ kind: 'tide' }, attemptInfo(g)));
    g.failed = 'tide';
    showTideFail(g);
  }

  // ------------------------------------------------------------------
  // The game controller
  // ------------------------------------------------------------------
  function letterOf(st, id) {
    const L = st.letters;
    if (L[id] && L[id].id === id) return L[id];
    return L.find(l => l.id === id) || null;
  }
  // startLevel(n | def, opts). opts.mode: 'level' (default for numbers), 'daily', 'letter'; letter: {onWin, onExit, onSkip, skipAfter}
  function startLevel(defOrN, opts) {
    opts = opts || {};
    closeDialog();
    let def = defOrN;
    if (typeof defOrN === 'number') def = call('levels', 'get', defOrN);
    if (!def) { goHome(); toast('Level ' + defOrN + ' is not ready yet'); return; }
    const mode = opts.mode || (def.band === 'daily' ? 'daily' : def.band === 'letter' ? 'letter' : 'level');
    beginGame(mode, def, opts);
  }
  function beginGame(mode, def, opts) {
    closeDialog();
    if (toastEl) toastEl.classList.remove('show'); // overseer: no toast left over the play area
    stopDailyTimer();
    stopTicker();
    const state = R('create', def);
    if (!state || !Array.isArray(state.letters)) {
      game = null; goHome();
      openDialog({ title: 'Something went wrong', lines: ['This table could not be set up. Please reload the page.'], buttons: [{ id: 'err-home', label: 'Home', primary: true }] });
      return;
    }
    const g = game = {
      mode, def, state, opts: opts || {},
      history: [], hand: (def.hand && def.hand.length) ? def.hand.slice() : null,
      contIdx: 0, freeUndo: mode === 'letter' ? Infinity : (M('freeUndos', def) != null ? M('freeUndos', def) : 1),
      over: false, failed: null, seq: 0, busy: false, calm: !!(opts && opts.calm),
      t0: nowMs(), tapTimes: [], taps: 0, peak: 0, continues: 0, undos: 0, boosters: { return: 0, nose: 0 },
      bundleSeals: [], lastBundleAt: -1e9, bundleOrder: 0, dateKey: opts && opts.dateKey
    };
    g.timer = newTimer(g);
    screen = mode;
    setScene('level', mode);
    V('setLevel', state);
    V('setGauge', { count: 0, cap: state.cap });
    V('setTide', g.timer ? { kind: g.timer.kind, frac: 0 } : null);
    V('showHand', g.hand ? g.hand[0] : null);
    if (mode === 'level' && def.intro) M('markSeen', def.intro);
    renderChrome();
    emit('levelStart', { levelId: def.id, mode, def });
    emit('satchel', { count: 0, cap: state.cap });
    if (g.timer) { startTicker(); showClock(g); }
    if (mode === 'letter') {
      const after = opts.skipAfter != null ? opts.skipAfter : 20000;
      g.skipTimer = setTimeout(() => { if (game === g && !g.over) { g.showSkip = true; renderChrome(); } }, after);
    }
    if (mode === 'level' && meta().firstRun) M('setFirstRunDone');
  }

  function headingFor(g) {
    if (g.mode === 'daily') return 'Daily Postmark';
    if (g.mode === 'letter') return 'Sealed letter';
    return 'Level ' + g.def.id;
  }
  function undoPriceNow(g) {
    if (g.mode === 'letter' || g.freeUndo > 0) return 0;
    return M('boosterPrice', 'undo', 0, g.mode === 'level' ? numId(g.def) : 99) || 60;
  }
  function boosterPrice(g, type) {
    if (g.mode === 'letter') return 0;
    if (type === 'undo') return undoPriceNow(g);
    return M('boosterPrice', type, 0) || (type === 'return' ? 150 : 250);
  }
  function priceSub(n, g) { return n === 0 ? 'Free' : n + ' coins'; }
  function undoSub(g) {
    if (g.mode === 'letter' || g.freeUndo === Infinity) return 'Free';
    if (g.freeUndo > 0) return g.freeUndo + ' free';
    return undoPriceNow(g) + ' coins';
  }
  function lastWasBundle(g) { const h = g.history[g.history.length - 1]; return !!(h && h.bundle); }

  function renderChrome() {
    const g = game; if (!g) return;
    const st = g.state;
    const center = el('div', 'top-center');
    const hd = el('span', 'top-heading', headingFor(g)); hd.setAttribute('data-fit', '15');
    add(center, hd);
    if (g.mode === 'level' && g.def.band === 'hard') add(center, el('span', 'band band-hard', 'Hard'));
    if (g.mode === 'daily') add(center, el('span', 'band', shortDate(g.dateKey || todayKey())));
    if (g.calm) add(center, el('span', 'band band-calm', 'Calm seas'));
    const status = [];
    g.clockEl = null;
    if (g.timer) { g.clockEl = el('span', 'cap clock'); status.push(g.clockEl); }
    const left = g.mode === 'letter'
      ? homeButton(() => exitLetter(g), 'Back')
      : homeButton(leaveGame);
    const right = [];
    if (g.mode === 'letter') {
      if (g.showSkip) right.push(btn('just-open', 'Just open it', () => skipLetter(g), { cls: 'top-btn top-skip', icon: 'open' }));
    } else {
      const stats = el('div', 'top-stats'); add(stats, stat(meta().stamps, 'Stamps', 'stamp', 'stat-stamps')); right.push(stats);
    }
    const undoDisabled = !g.history.length || lastWasBundle(g) || g.busy;
    const items = [
      btn('undo', 'Undo', undo, { cls: 'bar-btn', icon: 'undo', sub: lastWasBundle(g) && g.history.length ? 'Bundle tied' : undoSub(g), disabled: undoDisabled }),
      btn('return', 'Return to sender', useReturn, { cls: 'bar-btn', icon: 'return', sub: priceSub(boosterPrice(g, 'return')), disabled: g.busy || !(st.satchel && st.satchel.length) || (st.strip && st.strip.length > 0) }),
      btn('nose', SS.COURIER ? SS.COURIER + '\u2019s nose' : 'Nose', useNose, { cls: 'bar-btn', icon: 'nose', sub: priceSub(boosterPrice(g, 'nose')), disabled: g.busy }),
      btn('restart', 'Restart', restart, { cls: 'bar-btn', icon: 'restart', sub: 'Free', disabled: g.busy })
    ];
    if (setting('hand', 'right') === 'right') items.reverse(); // Undo sits under the thumb
    setBars([left, center, right], [], [items], status);
    showClock(g);
  }
  // Light refresh of the bottom bar only (after taps), so the top bar doesn't flicker.
  function refreshChrome() { renderChrome(); }

  function onLetterTap(id, kind) {
    const g = game;
    if (!g || g.over || dialogOpen || !isPlayScreen() || g.busy) return;
    tapLetter(g, id, kind);
  }
  function wiggle(id) { emit('wiggle', { id }); V('wiggle', id); }
  async function tapLetter(g, id, kind) {
    if (kind && kind !== 'free') { wiggle(id); return null; }
    const t = R('isTapTarget', g.state, id);
    if (t && t !== 'free') { wiggle(id); return null; }
    return doTap(g, id);
  }
  async function doTap(g, id) {
    const prev = g.state;
    const res = R('tap', prev, id);
    if (!res || !res.state) { wiggle(id); return null; }
    g.history.push({ state: prev, bundle: !!res.bundle, id });
    if (g.history.length > 400) g.history.shift();
    timerAccrue();
    if (g.timer && !g.timer.started) startClock(g);
    g.state = res.state;
    g.taps++;
    g.tapTimes.push(Math.round(nowMs() - g.t0));
    g.peak = Math.max(g.peak, (prev.satchel ? prev.satchel.length : 0) + 1);
    const seq = ++g.seq;
    const L = letterOf(res.state, id) || letterOf(prev, id) || {};
    emit('tap', { id, seal: L.s });
    if (res.revealed && res.revealed.length) emit('reveal', { ids: res.revealed });
    if (res.bundle) {
      const n = nowMs();
      g.bundleOrder = n - g.lastBundleAt < 2000 ? g.bundleOrder + 1 : 0;
      g.lastBundleAt = n;
      g.bundleSeals.push(res.bundle.seal);
      emit('bundle', { seal: res.bundle.seal, ids: res.bundle.ids, order: g.bundleOrder });
    }
    if (res.cut && res.cut.length) emit('cut', { ids: res.cut });
    if (res.slidBack && res.slidBack.length) emit('slideBack', { ids: res.slidBack });
    const st = g.state;
    emit('satchel', { count: st.satchel.length, cap: st.cap });
    advanceHand(g, id);
    const won = !!(res.won || R('isWon', st));
    const anim = V('update', st, { tapped: id, bundle: res.bundle || null, revealed: res.revealed || [], cut: res.cut || [], slidBack: res.slidBack || [] });
    if (won) {
      g.over = true;
      timerAccrue();
      // the celebration starts the same frame the last bundle ties
      const cel = V('celebrateWin');
      onWin(g, cel);
      return res;
    }
    V('setGauge', { count: st.satchel.length, cap: st.cap });
    refreshChrome();
    if (res.failed || R('isFailed', st)) {
      g.over = true;
      g.failed = 'satchel';
      await waitFor(anim, 450);
      if (game !== g || g.seq !== seq) return res;
      V('failShow', 'satchel');
      emit('fail', Object.assign({ kind: 'satchel' }, attemptInfo(g)));
      showSatchelFail(g);
    }
    return res;
  }
  function advanceHand(g, id) {
    if (!g.hand) return;
    g.hand = g.hand.filter(h => h !== id);
    const next = g.hand.find(h => { const L = letterOf(g.state, h); return L && !L.gone && g.state.satchel.indexOf(h) < 0; });
    if (next == null) { g.hand = null; V('showHand', null); } else V('showHand', next);
  }

  function attemptInfo(g) {
    return {
      levelId: g.def.id, mode: g.mode, band: g.def.band, taps: g.taps, tapTimes: g.tapTimes.slice(),
      secs: Math.round((g.timer ? g.timer.ms : (nowMs() - g.t0)) / 100) / 10,
      peak: g.peak, cap: g.state.cap, continues: g.continues, undos: g.undos,
      boosters: Object.assign({}, g.boosters),
      tide: g.timer ? { kind: g.timer.kind, target: g.timer.target, limit: g.timer.limit } : { kind: 'none' },
      calm: !!g.calm
    };
  }

  // ---- Undo ----
  function undo() {
    const g = game;
    if (!g || g.busy) return;
    if (!g.history.length) { toast('Nothing to undo'); return; }
    if (lastWasBundle(g)) { toast('A tied bundle can\u2019t be undone'); return; }
    const price = undoPriceNow(g);
    if (price > 0) { payFor(g, 'Undo', 'Undo puts the last letter back where it came from.', price, () => applyUndo(g)); return; }
    applyUndo(g);
  }
  function applyUndo(g) {
    if (game !== g || !g.history.length || lastWasBundle(g)) return;
    const h = g.history.pop();
    if (g.mode !== 'letter' && g.freeUndo !== Infinity && g.freeUndo > 0) g.freeUndo--;
    g.undos++;
    g.state = h.state;
    g.over = false; g.failed = null; g.seq++;
    closeDialog();
    emit('booster', { type: 'undo' });
    V('update', g.state, { undone: h.id });
    V('setGauge', { count: g.state.satchel.length, cap: g.state.cap });
    emit('satchel', { count: g.state.satchel.length, cap: g.state.cap });
    if (g.hand) { g.hand = null; V('showHand', null); }
    renderChrome();
  }
  // Ask before spending coins: names the effect, the price and the balance.
  function payFor(g, name, what, price, apply) {
    const have = meta().coins;
    if (have < price) {
      openDialog({ title: 'Not enough coins', lines: [name + ' costs ' + price + ' coins. You have ' + have + '.', 'Every win pays 20 to 60 coins.'],
        buttons: [{ id: 'nobuy-ok', label: 'OK', primary: true }] });
      return;
    }
    openDialog({ title: 'Use ' + name + '?', lines: [what, price + ' coins. You have ' + have + '.'], buttons: [
      { id: 'pay-yes', label: 'Use for ' + price + ' coins', primary: true, onClick: () => { if (game === g && M('spend', price) !== false) { apply(); refreshChrome(); } } },
      { id: 'pay-no', label: 'Not now' }
    ] });
  }

  // ---- Return to sender ----
  function useReturn() {
    const g = game; if (!g || g.over || g.busy) return;
    const st = g.state;
    if (!st.satchel.length) { toast('The satchel is empty'); return; }
    if (st.strip && st.strip.length) { toast('Take the returned letters first'); return; }
    const price = boosterPrice(g, 'return');
    const go = () => applyReturn(g);
    if (price > 0) payFor(g, 'Return to sender', 'The three leftmost letters in the satchel go back onto the return strip, where you can tap them again.', price, go);
    else go();
  }
  function applyReturn(g) {
    if (game !== g) return false;
    const prev = g.state;
    const ns = R('returnToSender', prev);
    if (!ns) { toast('Nothing to return'); return false; }
    g.history.push({ state: prev, bundle: false, id: null });
    g.state = Object.assign({}, ns, { failed: false });
    g.boosters.return++;
    g.seq++;
    const returned = prev.satchel.filter(id => g.state.satchel.indexOf(id) < 0);
    emit('booster', { type: 'return' });
    V('update', g.state, { returned });
    V('setGauge', { count: g.state.satchel.length, cap: g.state.cap });
    emit('satchel', { count: g.state.satchel.length, cap: g.state.cap });
    renderChrome();
    return true;
  }

  // ---- Thistle's nose ----
  function useNose() {
    const g = game; if (!g || g.over || g.busy) return;
    const ids = R('nose', g.state);
    if (!ids || !ids.length) { toast((SS.COURIER || 'Thistle') + ' can\u2019t sniff out a bundle yet. Uncover a few more letters.'); return; }
    const price = boosterPrice(g, 'nose');
    const go = () => runNose(g);
    if (price > 0) payFor(g, (SS.COURIER || 'Thistle') + '\u2019s nose', (SS.COURIER || 'Thistle') + ' sniffs out one bundle and taps those letters for you.', price, go);
    else go();
  }
  async function runNose(g) {
    if (game !== g) return;
    const ids = R('nose', g.state);
    if (!ids || !ids.length) return;
    g.boosters.nose++;
    emit('booster', { type: 'nose' });
    g.busy = true;
    renderChrome();
    for (const id of ids) {
      if (game !== g || g.over) break;
      await doTap(g, id);
      await sleep(260);
    }
    g.busy = false;
    if (game === g && !g.over) renderChrome();
  }

  // ---- Restart and leaving ----
  function restart() {
    const g = game; if (!g || g.busy) return;
    const again = () => { if (g.mode === 'level' && g.taps > 0) M('loseLevel', g.def, 'restart'); emitLeft(g, 'restart'); beginGame(g.mode, g.def, Object.assign({}, g.opts, { calm: g.calm })); };
    if (!g.taps) { again(); return; }
    confirmDialog('Start this table again?', 'The letters go back to the start. Restarting is always free.', 'Start again', 'Keep playing', () => { if (game === g) again(); });
  }
  function emitLeft(g, why) { if (g.taps > 0 && !g.over) emit('levelLeft', Object.assign({ why }, attemptInfo(g))); }
  function recordLeave(g) {
    if (g.mode === 'level') M('loseLevel', g.def, 'left');
    emitLeft(g, 'home');
  }
  function leaveGame() {
    const g = game;
    if (!g) { goHome(); return; }
    if (g.over && g.failed) { M('loseLevel', g.def, g.failed); game = null; goHome(); return; }
    if (!g.taps || g.over) { goHome(); return; }
    confirmDialog('Leave this table?', 'Your letters go back to the start next time. Trying again is always free.', 'Leave', 'Keep playing', () => {
      if (game !== g) return;
      goHome();
    });
  }

  // ---- Fail cards ----
  function canWin(st) {
    const r = R('canStillWin', st, { maxNodes: 50000, maxMs: 150 });
    return r === true;
  }
  async function showSatchelFail(g) {
    await sleep(30);
    if (game !== g) return;
    const st = g.state;
    const have = meta().coins;
    const price = M('continuePrice', g.contIdx) || [300, 600, 900][Math.min(2, g.contIdx)];
    const lines = [];
    const buttons = [];
    // free (or coin) Undo first: the last letter goes back
    if (g.history.length && !lastWasBundle(g)) {
      const up = undoPriceNow(g);
      buttons.push({ id: 'fail-undo', label: 'Undo the last letter', sub: up ? up + ' coins' : 'Free', primary: true, keep: true,
        onClick: () => { if (up > 0) { if (meta().coins < up) { toast('Not enough coins'); return; } M('spend', up); } closeDialog(); applyUndo(g); } });
    }
    const slot = st.cap < 8 ? withNoFail(R('extraSlot', st)) : null;
    const ret = (!st.strip || !st.strip.length) ? withNoFail(R('returnToSender', st)) : null;
    const slotOk = !!(slot && canWin(slot));
    const retOk = !!(ret && canWin(ret));
    if (slotOk || retOk) {
      lines.push((SS.COURIER || 'Thistle') + ' checked the table: it can still be sorted from here.');
      const sub = (have < price ? 'Not enough: you have ' : 'You have ') + have + ' coins';
      if (slotOk) buttons.push({ id: 'continue-slot', label: 'Bigger satchel: ' + price + ' coins', sub, disabled: have < price, keep: true, onClick: () => continueWith(g, 'slot', price) });
      if (retOk) buttons.push({ id: 'continue-return', label: 'Return to sender: ' + price + ' coins', sub, disabled: have < price, keep: true, onClick: () => continueWith(g, 'return', price) });
    } else {
      lines.push('The satchel is full and no three letters match.');
    }
    buttons.push({ id: 'try-again', label: 'Try again', sub: 'Free', onClick: () => retry(g, 'satchel') });
    buttons.push({ id: 'fail-home', label: 'Home', cls: 'btn-quiet', onClick: () => { M('loseLevel', g.def, 'satchel'); game = null; goHome(); } });
    if (g.mode === 'daily') lines.push('Your Daily Postmark counts once you sort it.');
    openDialog({ title: 'The satchel is full', cls: 'dialog-fail', lines, buttons });
  }
  function withNoFail(st) { return st ? Object.assign({}, st, { failed: false }) : null; }
  function continueWith(g, kind, price) {
    if (game !== g) return;
    if (!M('spend', price)) { toast('Not enough coins'); return; }
    closeDialog();
    g.contIdx++; g.continues++;
    const prev = g.state;
    let ns = null;
    if (kind === 'slot') ns = withNoFail(R('extraSlot', prev));
    else if (kind === 'return') ns = withNoFail(R('returnToSender', prev));
    else if (kind === 'time') ns = prev;
    if (!ns) return;
    g.state = ns;
    g.over = false; g.failed = null; g.seq++;
    emit('booster', { type: kind === 'slot' ? 'slot' : kind === 'time' ? 'time' : 'return' });
    if (kind === 'slot') V('setLevel', ns);
    else if (kind === 'return') V('update', ns, { returned: prev.satchel.filter(id => ns.satchel.indexOf(id) < 0) });
    if (kind === 'time') {
      g.timer.extra += (SS.meta && SS.meta.ECON && SS.meta.ECON.timeContinue) || 30;
      g.timer.lastTs = nowMs();
      g.clockBumpUntil = nowMs() + 2500;
      startTicker();
    }
    V('setGauge', { count: ns.satchel.length, cap: ns.cap });
    emit('satchel', { count: ns.satchel.length, cap: ns.cap });
    renderChrome();
  }
  async function showTideFail(g) {
    await sleep(30);
    if (game !== g) return;
    const st = g.state;
    const have = meta().coins;
    const price = M('continuePrice', g.contIdx) || [300, 600, 900][Math.min(2, g.contIdx)];
    const lines = [];
    const buttons = [];
    if (canWin(st)) {
      lines.push((SS.COURIER || 'Thistle') + ' checked the table: it can still be sorted from here.');
      buttons.push({ id: 'continue-time', label: '+30 seconds: ' + price + ' coins', primary: true, sub: (have < price ? 'Not enough: you have ' : 'You have ') + have + ' coins',
        disabled: have < price, keep: true, onClick: () => continueWith(g, 'time', price) });
    } else lines.push('The tide reached the table before the letters were sorted.');
    const losses = (M('tideLossesFor', g.def) || 0) + 1;
    const calm = numId(g.def) >= 25 && losses >= 2 && !g.calm;
    buttons.push({ id: 'try-again', label: 'Try again', sub: 'Free', primary: !buttons.length, onClick: () => retry(g, 'tide') });
    if (calm) buttons.push({ id: 'calm-seas', label: 'Calm seas: try with no tide', sub: 'Free, no low tide bonus', onClick: () => retry(g, 'tide', true) });
    buttons.push({ id: 'fail-home', label: 'Home', cls: 'btn-quiet', onClick: () => { M('loseLevel', g.def, 'tide'); game = null; goHome(); } });
    openDialog({ title: 'The tide came in', cls: 'dialog-fail dialog-tide', lines, buttons });
  }
  function retry(g, kind, calm) {
    if (g.mode === 'level' || g.mode === 'daily') M('loseLevel', g.def, kind);
    beginGame(g.mode, g.def, Object.assign({}, g.opts, { calm: calm || g.calm }));
  }

  // ---- Win ----
  async function onWin(g, celebration) {
    V('showHand', null);
    stopTicker();
    emitTideNone();
    const info = attemptInfo(g);
    if (g.mode === 'letter') {
      emit('win', Object.assign({}, info, { levelId: g.def.id, mode: 'letter', secs: info.secs, firstTry: true }));
      clearTimeout(g.skipTimer);
      await waitFor(celebration, 1300);
      if (game !== g) return;
      const fn = g.opts.onWin;
      game = null; screen = 'away';
      if (typeof fn === 'function') { try { fn(info); } catch (e) { console.error('[ui] letter onWin', e); } } else goHome();
      return;
    }
    if (g.mode === 'daily') {
      const key = g.dateKey || todayKey();
      const res = M('dailyResult', key, { secs: Math.round(info.secs), taps: g.taps, peak: g.peak, seals: g.bundleSeals.slice() }) || { monthCount: 1, streak: 1, stamps: 1, coins: 30, first: true };
      emit('win', Object.assign({}, info, { levelId: g.def.id, mode: 'daily', secs: info.secs, firstTry: true }));
      await waitFor(celebration, 1300);
      if (game !== g) return;
      showDailyResult(key, res);
      return;
    }
    const firstTry = (M('attemptsFor', g.def) || 0) === 0;
    // low tide bonus: sorted within the target time (bonus levels 11-24, and the tide levels from 25; never on Calm seas)
    const bonus = !!(g.timer && !g.calm && !(g.timer.kind === 'bonus' && g.timer.bonusMissed) && g.timer.target > 0 && g.timer.ms / 1000 <= g.timer.target);
    const r = M('winLevel', g.def, { firstTry, secs: info.secs, bonus }) || { stamps: 1, coins: 20, unlocked: [] };
    emit('win', Object.assign({}, info, { levelId: g.def.id, mode: 'level', secs: info.secs, firstTry }));
    await sleep(1300); // the win card follows the instant celebration by 1.3 s
    if (game !== g) return;
    showWinCard(g, r, bonus);
  }
  function gainChip(text, iconName, cls) { const c = el('div', 'gain' + (cls ? ' ' + cls : '')); add(c, icon(iconName), el('span', 'gain-text', text)); return c; }
  function showWinCard(g, r, bonus) {
    renderChrome(); // the top bar shows the new stamp count behind the card
    const s = meta();
    const id = numId(g.def);
    const lines = [];
    const gains = el('div', 'gains');
    add(gains, gainChip('+' + plural(r.stamps || 0, 'stamp'), 'stamp', 'gain-stamps'), gainChip('+' + (r.coins || 0) + ' coins', 'coin', 'gain-coins'));
    lines.push(gains);
    if (bonus) lines.push(el('p', 'dialog-text good', 'Low tide bonus: +1 stamp for sorting before ' + fmtTime(g.timer.target) + '.'));
    else if (g.timer && g.timer.target > 0) lines.push(el('p', 'dialog-text dim', 'Sort it within ' + fmtTime(g.timer.target) + ' for the low tide bonus.'));
    if (g.timer && g.timer.started) lines.push(el('p', 'dialog-text dim', 'Your time ' + fmtTime(g.timer.ms / 1000)));
    const si = M('streakInfo', todayKey());
    if (si && (si.streak || si.monthCount)) lines.push(el('p', 'dialog-text', 'Daily streak ' + si.streak + ' \u00b7 ' + plural(si.monthCount, 'postmark') + ' this month'));
    else if (si && !si.playedToday) lines.push(el('p', 'dialog-text', 'Today\u2019s Daily Postmark pays a stamp too.'));
    for (const uid of r.unlocked || []) { const e = stationery(uid); if (e) lines.push(el('p', 'dialog-text good', 'New at your Writing Desk: ' + e.name + '.')); }
    if (r.goalsDone) lines.push(el('p', 'dialog-text good', 'Event goal done: +1 stamp.'));
    if (id === 10) lines.push('From level 11, sort fast for a low tide bonus stamp. Nothing is lost by being slow.');
    if (id === 24) lines.push('From level 25 the tide comes in: sort the table before it reaches you.');
    const d = M('nextDelivery');
    const canDeliver = !!(d && s.stamps >= d.cost);
    if (canDeliver) lines.push(el('p', 'dialog-text', 'You have ' + plural(s.stamps, 'stamp') + ': enough to deliver "' + d.stepName + '".'));
    const hasNext = id + 1 <= levelCount();
    const firstDeliveries = canDeliver && s.places.every(n => n === 0);
    openDialog({ title: 'Level ' + id + ' sorted!', cls: 'dialog-win', lines, buttons: [
      { id: 'win-next', label: hasNext ? 'Next level' : 'All levels done', icon: 'next', primary: !firstDeliveries, disabled: !hasNext, onClick: () => startLevel(id + 1) },
      { id: 'win-home', label: canDeliver ? 'Home: deliver' : 'Home', icon: canDeliver ? 'deliver' : 'home', primary: firstDeliveries, onClick: () => { game = null; goHome(); } }
    ] });
  }

  // ---- Sealed letter puzzles (for D) ----
  function exitLetter(g) {
    const fn = g.opts.onExit;
    clearTimeout(g.skipTimer);
    leaveToScreen(); screen = 'away';
    if (typeof fn === 'function') { try { fn(); } catch (e) { console.error('[ui] letter onExit', e); goHome(); } } else goHome();
  }
  function skipLetter(g) {
    const fn = g.opts.onSkip || g.opts.onWin;
    clearTimeout(g.skipTimer);
    const info = attemptInfo(g);
    leaveToScreen(); screen = 'away';
    if (typeof fn === 'function') { try { fn(Object.assign({ skipped: true }, info)); } catch (e) { console.error('[ui] letter skip', e); goHome(); } } else goHome();
  }

  // ------------------------------------------------------------------
  // Daily Postmark
  // ------------------------------------------------------------------
  function openDaily() {
    closeDialog();
    const key = todayKey();
    const played = M('dailyPlayed', key);
    if (played) { showDailyResult(key, null); return; }
    const def = call('daily', 'get', key);
    if (!def) {
      goHome();
      openDialog({ title: 'Daily Postmark', lines: ['Today\u2019s post hasn\u2019t arrived yet. ' + untilMidnight() + '.'], buttons: [{ id: 'daily-none-ok', label: 'OK', primary: true }] });
      return;
    }
    beginGame('daily', def, { dateKey: key });
  }
  function showDailyResult(key, res) {
    leaveToScreen();
    screen = 'dailyResult';
    setScene('home', 'daily');
    V('setGauge', null);
    setIsland();
    const played = M('dailyPlayed', key) || { secs: 0, taps: 0, peak: 0, seals: [] };
    const si = M('streakInfo', key) || { streak: 0, monthCount: 0, best: 0 };
    const info = { dateKey: key, seals: played.seals || [], secs: played.secs || 0, peak: played.peak || 0 };
    const text = call('share', 'dailyText', info) || ((SS.TITLE || '') + ' \u00b7 Daily Postmark ' + shortDate(key) + ' \u00b7 ' + fmtTime(info.secs) + ' \u00b7 satchel peak ' + info.peak + '/7');
    const [cardBox, card] = sheetBox('daily-card');
    add(card, el('h2', 'sheet-title', res ? 'Postmarked!' : 'Today\u2019s Daily Postmark'));
    const pm = el('div', 'postmark-wrap');
    add(card, pm);
    Promise.resolve(call('share', 'postmarkCard', info)).then(blob => {
      if (!blob || !globalThis.URL || !URL.createObjectURL) return;
      const img = el('img', 'postmark-img'); img.alt = 'Your postmark for ' + shortDate(key);
      img.src = URL.createObjectURL(blob);
      add(pm, img);
    }).catch(() => {});
    add(card, el('p', 'big-line', fmtTime(info.secs) + ' \u00b7 satchel peak ' + info.peak + ' / 7'));
    if (res && res.first) add(card, el('p', 'sheet-text good', '+1 stamp, +' + (res.coins || 30) + ' coins'));
    add(card, el('p', 'sheet-text', 'Postmarks this month: ' + si.monthCount + ' \u00b7 Daily streak: ' + si.streak + (si.best > si.streak ? ' (best ' + si.best + ')' : '')));
    const pre = el('pre', 'share-text', text);
    pre.setAttribute('aria-label', 'Share text');
    const fb = el('p', 'share-feedback', ''); fb.setAttribute('aria-live', 'polite');
    const shareBtn = btn('share', 'Share my postmark', async () => {
      fb.textContent = 'Sharing\u2026';
      let blob = null;
      try { blob = await call('share', 'postmarkCard', info); } catch (e) { blob = null; }
      const r = await Promise.resolve(call('share', 'share', { text, blob })).catch(() => 'failed');
      fb.textContent = r === 'shared' ? 'Shared' : r === 'copied' ? 'Copied' : 'Could not share. You can copy the text above.';
    }, { cls: 'btn-big btn-primary', icon: 'share' });
    const next = el('p', 'sheet-text next-daily', untilMidnight());
    add(card, shareBtn, fb, pre, el('p', 'sheet-text dim', 'A missed day only pauses your streak. It never resets.'), next);
    dailyTimer = setInterval(() => {
      if (screen !== 'dailyResult') { stopDailyTimer(); return; }
      if (todayKey() !== key) { stopDailyTimer(); next.textContent = 'A new Daily Postmark is up.'; return; }
      next.textContent = untilMidnight();
    }, 30000);
    const stats = el('div', 'top-stats'); add(stats, countsStats());
    setBars([homeButton(), titleBlock('Daily Postmark', shortDate(key)), stats], [cardBox], []);
  }

  // ------------------------------------------------------------------
  // Albums: postcards, stamp album, stationery
  // ------------------------------------------------------------------
  function showAlbums(tab) {
    leaveToScreen();
    screen = 'albums';
    if (tab) albumTab = tab;
    setScene('home', 'albums');
    V('setGauge', null);
    setIsland();
    const [sheetO, sheet] = sheetBox('albums');
    const TABS = [['postcards', 'Postcards', 'Reply postcards'], ['stamps', 'Stamps', 'Stamp album'], ['stationery', 'Stationery', 'Your stationery']];
    add(sheet, el('h2', 'sheet-title', (TABS.find(x => x[0] === albumTab) || TABS[0])[2]));
    const tabs = el('div', 'tab-row');
    tabs.setAttribute('role', 'tablist');
    TABS.forEach(([id, label]) => {
      const b = btn('tab-' + id, label, () => showAlbums(id), { cls: 'tab' + (albumTab === id ? ' current' : ''), pressed: albumTab === id });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', albumTab === id ? 'true' : 'false');
      add(tabs, b);
    });
    const body = el('div', 'album-body');
    if (albumTab === 'stamps') stampsPage(body);
    else if (albumTab === 'stationery') stationeryPage(body);
    else postcardsPage(body);
    add(sheet, body);
    const stats = el('div', 'top-stats'); add(stats, countsStats());
    setBars([homeButton(), titleBlock('Albums'), stats], [tabs, sheetO], []);
  }
  function postcardsPage(body) {
    const s = meta();
    const got = s.postcards.length;
    add(body, el('p', 'sheet-text', 'Every delivery brings back a postcard from the resident. ' + got + ' of 15 collected.'));
    places().forEach((pl, i) => {
      add(body, el('h3', 'sheet-sub', pl.name + ' \u00b7 ' + pl.resident));
      for (let j = 0; j < 3; j++) {
        const have = s.places[i] > j;
        const card = el('article', 'pc-card' + (have ? ' got' : ''));
        if (have) {
          add(card, postcardCanvas(i, j, 112, 72));
          const t = el('div', 'pc-text');
          add(t, el('p', 'pc-step', pl.steps[j]), el('p', 'pc-reply', pl.replies[j]));
          add(card, t);
        } else {
          const ph = el('div', 'pc-blank'); add(ph, icon('stamp'));
          const t = el('div', 'pc-text');
          add(t, el('p', 'pc-step', pl.steps[j]), el('p', 'pc-how', 'Deliver it for ' + plural(pl.costs[j], 'stamp') + ' to get this postcard'));
          add(card, ph, t);
        }
        add(body, card);
      }
    });
  }
  function drawAlbumStamp(ctx, w, h, look, earned) {
    ctx.save();
    if (!earned) { ctx.globalAlpha = 0.35; try { ctx.filter = 'grayscale(1)'; } catch (e) { /* */ } }
    if (has('render', 'drawStamp')) SS.render.drawStamp(ctx, 4, 4, w - 8, h - 8, look);
    else {
      const P = SS.PALETTE;
      ctx.fillStyle = P.paper; ctx.fillRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = look.base; ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = look.accent; ctx.lineWidth = 2; ctx.strokeRect(12, 12, w - 24, h - 24);
    }
    ctx.restore();
  }
  function stampsPage(body) {
    const pages = M('albumPages', todayKey()) || [];
    add(body, el('p', 'sheet-text', 'Stamps are earned by set goals, never by chance. Each one says how to earn it.'));
    for (const p of pages) {
      add(body, el('h3', 'sheet-sub', p.name));
      add(body, el('p', 'sheet-text dim', p.blurb));
      const grid = el('div', 'stamp-grid');
      for (const st of p.stamps) {
        const cell = el('div', 'stamp-cell' + (st.earned ? ' got' : ''));
        add(cell, canvasEl(64, 76, (ctx, w, h) => drawAlbumStamp(ctx, w, h, st.look, st.earned), 'stamp-pic'));
        add(cell, el('p', 'stamp-name', st.name), el('p', 'stamp-how', st.earned ? 'Earned' : st.how + (st.progress ? ' (' + st.progress + ')' : '')));
        add(grid, cell);
      }
      add(body, grid);
    }
  }
  const KINDS = [['paper', 'Writing paper'], ['envelope', 'Envelopes'], ['liner', 'Liners'], ['wax', 'Sealing wax'], ['emblem', 'Seal emblems'], ['stamp', 'Postage stamps']];
  function starterDeco() {
    let d = null;
    try { d = SS.stationery && SS.stationery.defaults ? SS.stationery.defaults() : null; } catch (e) { d = null; }
    const out = {};
    for (const [k] of KINDS) { const v = d && d[k]; out[k] = typeof v === 'number' ? stationery(v) : (v || null); }
    return out;
  }
  function drawStationery(ctx, w, h, e) {
    const Vr = SS.render || {};
    const deco = starterDeco();
    if (e.kind === 'paper' && Vr.drawPaper) Vr.drawPaper(ctx, 6, 4, w - 12, h - 8, e);
    else if ((e.kind === 'envelope' || e.kind === 'liner') && Vr.drawEnvelope) {
      const dd = Object.assign({}, deco); dd[e.kind] = e;
      Vr.drawEnvelope(ctx, 6, 12, w - 12, h - 20, dd, { open: e.kind === 'liner' ? 1 : 0 });
    } else if (e.kind === 'wax' && Vr.drawSeal) Vr.drawSeal(ctx, w / 2, h / 2, Math.min(w, h) * 0.34, e, deco.emblem);
    else if (e.kind === 'emblem' && Vr.drawSeal) Vr.drawSeal(ctx, w / 2, h / 2, Math.min(w, h) * 0.34, deco.wax || 4, e);
    else if (e.kind === 'stamp' && Vr.drawStamp) Vr.drawStamp(ctx, w * 0.2, 4, w * 0.6, h - 8, e);
    else {
      const lk = e.look || {};
      ctx.fillStyle = lk.base || SS.PALETTE.paper; ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.strokeStyle = lk.accent || SS.PALETTE.gold; ctx.lineWidth = 3; ctx.strokeRect(8, 8, w - 16, h - 16);
    }
  }
  function stationeryPage(body) {
    const all = (SS.STATIONERY || []).filter(Boolean);
    if (!all.length) { add(body, el('p', 'sheet-text', 'The stationer\u2019s counter is still being stocked.')); return; }
    const owned = all.filter(e => M('owns', e.id) && !M('isPaid', e.id)).length;
    add(body, el('p', 'sheet-text', 'Decorations for the letters you send. Friends see every one. You own ' + owned + ' of ' + all.filter(e => !(e.unlock && e.unlock.type === 'paid')).length + ' earned pieces.'));
    for (const [kind, label] of KINDS) {
      const items = all.filter(e => e.kind === kind);
      if (!items.length) continue;
      add(body, el('h3', 'sheet-sub', label));
      const grid = el('div', 'st-grid');
      for (const e of items) {
        const paid = !!M('isPaid', e.id);
        const own = !!M('owns', e.id);
        const cell = el('div', 'st-cell' + (own ? ' got' : '') + (paid ? ' paid' : ''));
        add(cell, canvasEl(84, 64, (ctx, w, h) => { ctx.save(); if (!own) ctx.globalAlpha = 0.4; drawStationery(ctx, w, h, e); ctx.restore(); }, 'st-pic'));
        add(cell, el('p', 'st-name', e.name));
        if (paid) { add(cell, el('p', 'st-price', 'Planned ' + (e.price || '')), el('p', 'ribbon', 'Test build: free to try')); }
        else add(cell, el('p', 'st-how', own ? 'Owned' : (M('unlockText', e.id) || 'Earn it in play')));
        add(grid, cell);
      }
      add(body, grid);
    }
  }

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  function setSetting(k, v) {
    if (SS.settings && typeof SS.settings.set === 'function') { try { SS.settings.set(k, v); } catch (e) { console.error(e); } }
    else toast('Settings are not ready in this build yet');
  }
  function showSettings() {
    leaveToScreen();
    screen = 'settings';
    setScene('home', 'settings');
    V('setGauge', null);
    setIsland();
    const [sheetO, sheet] = sheetBox('settings');
    add(sheet, el('h2', 'sheet-title', 'Settings'), el('h3', 'sheet-sub', 'Sound and motion'));
    const sw = el('div', 'switch-list');
    [['sound', 'Sound', 'Taps, wax thunks and bells', true], ['music', 'Music', 'The ceilidh jig', true], ['vibration', 'Vibration', 'A buzz on each thunk', true], ['reducedMotion', 'Reduced motion', 'Fewer moving effects', false]].forEach(([k, label, hint, d]) => {
      const on = !!setting(k, d);
      add(sw, btn('switch-' + k, label + ': ' + (on ? 'On' : 'Off'), () => setSetting(k, !on), { cls: 'switch' + (on ? ' on' : ''), role: 'switch', checked: on, sub: hint }));
    });
    add(sheet, sw);
    add(sheet, el('h3', 'sheet-sub', 'Booster bar side'));
    add(sheet, el('p', 'sheet-text dim', 'Which end of the bottom bar Undo sits at, under your thumb.'));
    const hand = setting('hand', 'right');
    const hr = el('div', 'chip-row side-row');
    add(hr, btn('hand-left', 'Left', () => setSetting('hand', 'left'), { cls: 'chip side' + (hand === 'left' ? ' current' : ''), pressed: hand === 'left' }),
      btn('hand-right', 'Right', () => setSetting('hand', 'right'), { cls: 'chip side' + (hand === 'right' ? ' current' : ''), pressed: hand === 'right' }));
    add(sheet, hr);
    add(sheet, el('h3', 'sheet-sub', 'Purchases'));
    add(sheet, el('p', 'sheet-text', 'Spend: $0.00 (no purchases in this build)'));
    add(sheet, el('h3', 'sheet-sub', 'Progress'));
    add(sheet, btn('reset', 'Reset progress', () => {
      confirmDialog('Reset all progress?', 'Levels, stamps, coins, the island, postcards, albums, letters and the daily streak go back to the start. Settings stay as they are.', 'Reset progress', 'Cancel', () => {
        M('reset');
        startLevel(1);
      });
    }, { cls: 'btn-big btn-danger' }));
    add(sheet, el('p', 'sheet-text dim', (SS.TITLE || '') + ' ' + (SS.VERSION || '') + '. Everything is saved on this device only.'));
    const stats = el('div', 'top-stats'); add(stats, countsStats());
    setBars([homeButton(), titleBlock('Settings'), stats], [sheetO], []);
  }

  // ------------------------------------------------------------------
  // Public screen switch
  // ------------------------------------------------------------------
  function showScreen(name, arg) {
    switch (name) {
      case 'home': goHome(); break;
      case 'albums': showAlbums(arg); break;
      case 'settings': showSettings(); break;
      case 'daily': openDaily(); break;
      case 'desk': openLetters('openDesk'); break;
      case 'letterbox': openLetters('openLetterbox'); break;
      case 'level': startLevel(typeof arg === 'number' ? arg : meta().level); break;
      case 'none': // another module (the letters layer) takes the whole screen: hide the bars
        leaveToScreen(); screen = 'away'; setBars([], [], []);
        topEl.classList.add('off'); bottomEl.classList.add('empty');
        V('setInsets', { top: 0, bottom: 0 }); lastInsets = { top: 0, bottom: 0 };
        break;
      default: goHome();
    }
  }

  // ------------------------------------------------------------------
  // Init
  // ------------------------------------------------------------------
  function applyReduced(on) {
    doc.documentElement.classList.toggle('reduced-motion', !!on);
    V('setReducedMotion', !!on);
  }
  function onSettings(st) {
    if (!st) return;
    applyReduced(st.reducedMotion);
    if (screen === 'settings') showSettings();
    else if (isPlayScreen() && game) renderChrome();
  }
  function init() {
    doc = globalThis.document;
    root = doc.getElementById('ui');
    if (!root) { root = doc.createElement('div'); root.id = 'ui'; doc.body.appendChild(root); }
    clear(root);
    topEl = el('header', 'bar top-bar'); topEl.id = 'top-bar';
    midEl = el('main', 'mid'); midEl.id = 'mid';
    bottomEl = el('nav', 'bar bottom-bar'); bottomEl.id = 'bottom-bar';
    bottomEl.setAttribute('aria-label', 'Controls');
    dlgLayer = el('div', 'dialog-layer'); dlgLayer.id = 'dialogs';
    toastEl = el('div', 'toast'); toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
    add(root, topEl, midEl, bottomEl, toastEl, dlgLayer);
    applyReduced(setting('reducedMotion', false));
    if (SS.bus) SS.bus.on('settings', onSettings);
    V('onLetterTap', onLetterTap);
    if (globalThis.addEventListener) globalThis.addEventListener('resize', refit);
    doc.addEventListener('visibilitychange', () => { timerAccrue(); if (game && game.timer) game.timer.lastTs = nowMs(); });
    try {
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(refit, () => {});
      if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', refit);
    } catch (e) { /* */ }
    // First launch goes straight to level 1, with the hand and no text.
    if (meta().firstRun) startLevel(1);
    else goHome();
  }

  const UI = SS.ui = {
    ARM_MS: 350,
    init, startLevel, goHome, showScreen, toast, dialog,
    closeDialog: () => closeDialog(),
    refit,
    attemptInfo: () => (game ? attemptInfo(game) : null),
    // test hooks
    _game: () => game, _screen: () => screen, _tap: (id) => game && tapLetter(game, id)
  };
})(globalThis.SS = globalThis.SS || {});
