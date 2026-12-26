/* Letters UI: the Writing Desk, sending, opening a letter (sealed puzzle, wax crack, unfolding letter),
   the Letterbox and the sent shelf. OWNER: agent D.
   Screens live in one full-screen layer (#ssl) inside #ui, above the game's bars and below its dialogs.
   Letter text from anyone is shown only through textContent, after SS.letters.sanitize; nothing a letter
   carries is ever parsed as markup or opened as a link. Every control is a labelled button whose text is
   fitted (data-fit). Calls into the other modules are guarded so a missing piece never breaks the flow. */
(function (SS) {
  'use strict';

  const STEPS = [
    { id: 'paper', label: 'Paper', kinds: ['paper'] },
    { id: 'envelope', label: 'Envelope', kinds: ['envelope', 'liner'] },
    { id: 'wax', label: 'Wax', kinds: ['wax'] },
    { id: 'emblem', label: 'Emblem', kinds: ['emblem'] },
    { id: 'stamp', label: 'Stamp', kinds: ['stamp'] },
    { id: 'message', label: 'Message', kinds: [] }
  ];
  const KIND_NAMES = { paper: 'Writing paper', envelope: 'Envelope', liner: 'Liner (shows when it opens)', wax: 'Sealing wax', emblem: 'Seal emblem', stamp: 'Postage stamp' };
  const GREETINGS = ['Dear friend,', 'Hello!', 'Hi there,', 'Ahoy!', 'Dearest,'];
  const PHRASES = ['Thinking of you.', 'Miss you lots!', 'Happy Boxing Day!', 'Wish you were here.', 'Thank you so much!',
    'Let\u2019s catch up soon.', 'Sending a big hug.', 'Can you break my seal?', 'Write back soon!', 'Love from the island.'];
  const DRAFT_KEY = 'ss.desk.draft.v1';
  const JUST_OPEN_MS = 20000;

  let doc = null, layer = null, head = null, body = null, foot = null, visible = false;
  let draft = null, stepIdx = 0, previewCanvas = null, previewRaf = 0;
  let incoming = null;          // {code, letter} while a letter is being opened
  let animRaf = 0;

  // ---------------------------------------------------------------- helpers
  const L = () => SS.letters;
  const ST = () => SS.stationery;
  function emit(evt, data) { if (SS.bus) SS.bus.emit(evt, data); }
  function el(tag, cls, text) {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function add(p, ...kids) { for (const k of kids) { if (k == null || k === false) continue; if (Array.isArray(k)) add(p, ...k); else p.appendChild(typeof k === 'string' ? doc.createTextNode(k) : k); } return p; }
  function clear(e) { while (e && e.firstChild) e.removeChild(e.firstChild); return e; }
  // A labelled button; emits 'button' {id}. o: {cls, sub, disabled, primary, aria}
  function btn(id, label, onClick, o) {
    o = o || {};
    const b = el('button', 'btn ssl-btn ' + (o.primary ? 'btn-primary' : 'btn-second') + (o.cls ? ' ' + o.cls : ''));
    b.type = 'button'; b.dataset.id = id;
    const txt = el('span', 'btn-text');
    const lab = el('span', 'btn-label', label); lab.setAttribute('data-fit', '14');
    add(txt, lab);
    if (o.sub) { const s = el('span', 'btn-sub', o.sub); s.setAttribute('data-fit', '13'); add(txt, s); }
    add(b, txt);
    if (o.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    if (o.aria) b.setAttribute('aria-label', o.aria);
    b.addEventListener('click', (ev) => {
      if (b.disabled) return;
      emit('button', { id });
      try { onClick && onClick(ev); } catch (e) { console.error('[lettersUI] ' + id, e); }
    });
    return b;
  }
  function reduced() { try { return !!(SS.settings && SS.settings.get('reducedMotion')); } catch (e) { return false; } }
  function toast(t) { try { if (SS.ui && SS.ui.toast) SS.ui.toast(t); } catch (e) { /* ignore */ } }
  function owns(id) {
    try { if (SS.meta && typeof SS.meta.owns === 'function') return !!SS.meta.owns(id); } catch (e) { /* fall through */ }
    const e = ST().get(id); return !!(e && (e.unlock.type === 'start' || e.unlock.type === 'paid'));
  }
  function isPaid(id) { return !!(ST() && ST().isPaid(id)); }
  function howText(e) {
    try { if (SS.meta && typeof SS.meta.unlockText === 'function') { const t = SS.meta.unlockText(e.id); if (t) return t; } } catch (er) { /* fall back */ }
    return e.how || '';
  }
  function metaLetters() {
    try { const s = SS.meta && SS.meta.get && SS.meta.get(); if (s && s.letters) return s.letters; } catch (e) { /* ignore */ }
    return { sent: [], received: [] };
  }
  function addLetter(kind, rec) { try { if (SS.meta && SS.meta.addLetter) return SS.meta.addLetter(kind, rec); } catch (e) { console.error('[lettersUI] addLetter', e); } return null; }
  function fmtDate(ms) {
    const d = new Date(Number(ms) || Date.now());
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear();
  }
  function storage() { try { return globalThis.localStorage || null; } catch (e) { return null; } }

  // A canvas sized in CSS px with DPR capped at 2; draw(ctx, w, h).
  function makeCanvas(w, h, cls) {
    const c = el('canvas', cls || 'ssl-pic');
    sizeCanvas(c, w, h);
    c.setAttribute('aria-hidden', 'true');
    return c;
  }
  function sizeCanvas(c, w, h) {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr));
    c.style.width = w + 'px'; c.style.height = h + 'px';
    c._w = w; c._h = h; c._dpr = dpr;
  }
  function paint(c, draw) {
    const ctx = c.getContext && c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    ctx.clearRect(0, 0, c._w, c._h);
    try { draw(ctx, c._w, c._h); } catch (e) { console.error('[lettersUI] draw', e); }
  }

  // ---------------------------------------------------------------- drawing (render.js helpers, with plain fallbacks)
  const P = () => SS.PALETTE || {};
  function R(name) { return SS.render && typeof SS.render[name] === 'function' ? SS.render[name] : null; }
  function decoFor(ids, sig) {
    const d = ST().resolve(ids);
    const init = initialOf(sig);
    d.initial = init;
    if (d.emblem && d.emblem.look.glyph === 'initial') d.emblem = Object.assign({}, d.emblem, { letter: init });
    return d;
  }
  function initialOf(sig) { const m = /\p{L}|\p{N}/u.exec(String(sig || '')); return m ? m[0].toUpperCase() : 'A'; }
  function drawEnvelope(ctx, x, y, w, h, deco, o) {
    const f = R('drawEnvelope');
    if (f) { try { f(ctx, x, y, w, h, deco, o || {}); return; } catch (e) { console.error('[lettersUI] drawEnvelope', e); } }
    // fallback, same sides as render.js: back = the address side (stamp, postmark); otherwise the flap and its seal
    o = o || {};
    const env = deco.envelope.look, pal = P();
    ctx.save();
    ctx.fillStyle = env.base; ctx.strokeStyle = pal.ink || '#0B1D4D'; ctx.lineWidth = 2;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    if (o.back) {
      drawStamp(ctx, x + w - w * 0.24, y + h * 0.08, w * 0.18, h * 0.3, deco.stamp);
      drawPostmark(ctx, x + w * 0.62, y + h * 0.25, Math.min(w, h) * 0.15, o.dayLabel || '');
    } else if (o.open > 0) {
      ctx.fillStyle = deco.liner.look.base; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y - h * 0.5 * o.open); ctx.lineTo(x + w, y); ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y + h * 0.55); ctx.lineTo(x + w, y); ctx.stroke();
      if (!o.noSeal) drawSeal(ctx, x + w / 2, y + h * 0.55, Math.min(w, h) * 0.17 * (1 - 0.3 * (o.crack || 0)), deco.wax, deco.emblem);
    }
    ctx.restore();
  }
  function drawPaper(ctx, x, y, w, h, paper) {
    const f = R('drawPaper');
    if (f) { try { f(ctx, x, y, w, h, paper); return; } catch (e) { console.error('[lettersUI] drawPaper', e); } }
    const lk = paper.look;
    ctx.save(); ctx.fillStyle = lk.base; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = lk.accent; ctx.lineWidth = 2; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    ctx.restore();
  }
  function drawSeal(ctx, cx, cy, r, wax, emblem) {
    const f = R('drawSeal');
    if (f) { try { f(ctx, cx, cy, r, wax, emblem); return; } catch (e) { console.error('[lettersUI] drawSeal', e); } }
    ctx.save(); ctx.fillStyle = wax && wax.look ? wax.look.base : '#E8102E';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = (P().ink || '#0B1D4D'); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(11,29,77,0.7)'; ctx.font = '700 ' + Math.round(r) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const g = emblem && emblem.look ? emblem.look.glyph : 'heart';
    ctx.fillText(g === 'initial' ? (emblem.letter || 'A') : g.charAt(0).toUpperCase(), cx, cy + 1);
    ctx.restore();
  }
  function drawStamp(ctx, x, y, w, h, stamp) {
    const f = R('drawStamp');
    if (f) { try { f(ctx, x, y, w, h, stamp); return; } catch (e) { console.error('[lettersUI] drawStamp', e); } }
    const lk = stamp.look;
    ctx.save(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = lk.base; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    ctx.strokeStyle = lk.accent; ctx.lineWidth = 1.5; ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);
    ctx.restore();
  }
  // A round postmark with the date, cancelling the stamp (drawn here, not by render).
  function drawPostmark(ctx, cx, cy, r, label) {
    const pal = P();
    ctx.save();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = pal.ink || '#0B1D4D'; ctx.lineWidth = Math.max(1.2, r * 0.07);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.74, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = pal.ink || '#0B1D4D'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const parts = String(label || '').split(' ');
    ctx.font = '700 ' + Math.max(7, Math.round(r * 0.34)) + 'px ' + (SS.FONT || 'sans-serif');
    ctx.fillText((parts[0] || '') + ' ' + (parts[1] || '').toUpperCase(), cx, cy - r * 0.12);
    ctx.font = '600 ' + Math.max(6, Math.round(r * 0.26)) + 'px ' + (SS.FONT || 'sans-serif');
    ctx.fillText(parts[2] || '', cx, cy + r * 0.3);
    // wavy cancellation lines
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const px = cx - r * 1.1 - i * r * 0.1, py = cy + k * r * 0.4 + Math.sin(i * 0.9) * r * 0.08; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
    }
    ctx.restore();
  }
  // Wrapped handwriting on a canvas (the sender's own preview only; received letters use the DOM).
  function wrapLines(ctx, text, maxW) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
      if (!para) { out.push(''); continue; }
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const tryL = line + word;
        if (ctx.measureText(tryL).width <= maxW || !line) {
          if (ctx.measureText(tryL).width > maxW && !line) { // one very long word: break it
            let part = '';
            for (const ch of word) { if (ctx.measureText(part + ch).width > maxW && part) { out.push(part); part = ''; } part += ch; }
            line = part;
          } else line = tryL;
        } else { out.push(line.trimEnd()); line = word.trimStart(); }
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  function drawLetterSheet(ctx, x, y, w, h, deco, msg, sig, dayLabel) {
    drawPaper(ctx, x, y, w, h, deco.paper);
    const pad = Math.max(12, w * 0.09), ink = P().ink || '#0B1D4D';
    let size = Math.max(10, Math.round(w * 0.075));
    const text = msg || '';
    let lines;
    for (; size >= 8; size--) {
      ctx.font = '600 ' + size + 'px ' + (SS.HAND_FONT || 'cursive');
      lines = wrapLines(ctx, text, w - pad * 2);
      if ((lines.length + 3.1) * size * 1.15 <= h - pad * 1.6) break;
    }
    ctx.save();
    ctx.fillStyle = ink; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    let ty = y + pad * 0.9 + (dayLabel ? Math.max(8, size * 0.7) * 1.1 : 0);
    for (const ln of lines) { ctx.fillText(ln, x + pad, ty); ty += size * 1.15; }
    ctx.textAlign = 'right';
    ctx.fillText(sig ? '\u2014 ' + sig : '', x + w - pad, Math.min(y + h - pad - size * 1.1, ty + size * 0.3));
    if (dayLabel) { ctx.font = '500 ' + Math.max(8, Math.round(size * 0.7)) + 'px ' + (SS.FONT || 'sans-serif'); ctx.fillStyle = P().seaDeep || '#0067A8'; ctx.textAlign = 'right'; ctx.fillText(dayLabel, x + w - pad, y + pad * 0.55); }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the layer
  function ensureLayer() {
    if (layer && layer.isConnected) return;
    doc = globalThis.document;
    const host = doc.getElementById('ui') || doc.body;
    layer = el('div', 'ssl'); layer.id = 'ssl';
    layer.setAttribute('role', 'region');
    head = el('header', 'ssl-head');
    body = el('main', 'ssl-body');
    foot = el('nav', 'ssl-foot');
    add(layer, head, body, foot);
    const dl = host.querySelector && host.querySelector('.dialog-layer');
    if (dl) host.insertBefore(layer, dl); else host.appendChild(layer);
  }
  function show(sceneName, label) {
    ensureLayer();
    cancelAnimationFrame(animRaf);
    layer.classList.add('open'); visible = true;
    layer.setAttribute('aria-label', label || 'Letters');
    layer.dataset.screen = sceneName;
    try { if (SS.ui && SS.ui.showScreen) SS.ui.showScreen('none'); } catch (e) { /* ignore */ }
    try { if (SS.render && SS.render.setScene) SS.render.setScene('none'); } catch (e) { /* ignore */ }
    emit('scene', { name: sceneName });
  }
  function hide() { if (layer) layer.classList.remove('open'); visible = false; cancelAnimationFrame(animRaf); }
  function goHome() {
    hide(); incoming = null;
    try { if (SS.ui && SS.ui.goHome) SS.ui.goHome(); } catch (e) { console.error('[lettersUI] goHome', e); }
  }
  // Head: [Home] title [right]; foot: rows of buttons.
  function frame(title, sub, footRows, opts) {
    opts = opts || {};
    clear(head); clear(body); clear(foot);
    body.scrollTop = 0;
    const left = opts.left || btn(opts.leftId || 'letters-home', opts.leftLabel || 'Home', opts.onLeft || goHome, { cls: 'ssl-top-btn' });
    const t = el('div', 'ssl-title');
    const h = el('h1', 'ssl-h1', title); h.setAttribute('data-fit', '15');
    add(t, h);
    if (sub) { const s = el('div', 'ssl-sub', sub); s.setAttribute('data-fit', '13'); add(t, s); }
    add(head, left, t, opts.right || el('span', 'ssl-top-space'));
    const rows = (footRows || []).filter(r => r && r.length);
    for (const r of rows) add(foot, add(el('div', 'ssl-row'), r));
    foot.classList.toggle('empty', !rows.length);
    refit();
  }
  function refit() {
    const go = () => {
      if (!layer) return;
      for (const e of layer.querySelectorAll('[data-fit]')) e.style.fontSize = '';
      if (SS.fitAll) SS.fitAll(layer);
    };
    go();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
  }

  // ---------------------------------------------------------------- the Writing Desk
  function freshDraft() {
    return { deco: ST().defaultIds(), msg: '', sig: '', to: '', flags: 0, seed: L().newSeed() };
  }
  function loadDraft() {
    if (draft) return draft;
    draft = freshDraft();
    const s = storage();
    try {
      const raw = s && JSON.parse(s.getItem(DRAFT_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        draft.deco = ST().cleanIds(raw.deco);
        draft.msg = L().sanitize(raw.msg, 'msg'); draft.sig = L().sanitize(raw.sig, 'sig');
        draft.to = typeof raw.to === 'string' ? raw.to.slice(0, 40) : '';
      }
    } catch (e) { /* ignore */ }
    for (const k of ST().KINDS) if (!owns(draft.deco[k])) draft.deco[k] = ST().defaultIds()[k];
    return draft;
  }
  function saveDraft() { const s = storage(); if (!s || !draft) return; try { s.setItem(DRAFT_KEY, JSON.stringify({ deco: draft.deco, msg: draft.msg, sig: draft.sig, to: draft.to })); } catch (e) { /* ignore */ } }

  function openDesk(opts) {
    opts = opts || {};
    loadDraft();
    if (opts.replyTo) {
      draft.to = String(opts.replyTo).slice(0, 40);
      if (!draft.msg.trim()) draft.msg = L().sanitize('Dear ' + opts.replyTo + ',', 'msg');
    }
    stepIdx = opts.step != null ? Math.max(0, Math.min(5, opts.step | 0)) : 0;
    show('desk', 'Writing Desk');
    renderDesk();
  }

  function renderDesk() {
    const step = STEPS[stepIdx];
    const isLast = stepIdx === STEPS.length - 1;
    const back = btn('desk-back', stepIdx === 0 ? 'Letterbox' : 'Back: ' + STEPS[stepIdx - 1].label, () => { if (stepIdx === 0) openLetterbox(); else { stepIdx--; renderDesk(); } }, { cls: 'grow1' });
    const next = isLast
      ? btn('desk-send', 'Seal and send', sealAndSend, { primary: true, cls: 'grow2' })
      : btn('desk-next', 'Next: ' + STEPS[stepIdx + 1].label, () => { stepIdx++; renderDesk(); }, { primary: true, cls: 'grow2' });
    frame('Writing Desk', 'Step ' + (stepIdx + 1) + ' of 6: ' + step.label, [[back, next]]);

    // step tabs: two rows of three labelled stamps
    const tabs = el('div', 'ssl-steps'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Letter steps');
    STEPS.forEach((s, i) => {
      const b = btn('desk-step-' + s.id, (i + 1) + ' ' + s.label, () => { stepIdx = i; renderDesk(); }, { cls: 'chip ssl-step' + (i === stepIdx ? ' current' : '') });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === stepIdx ? 'true' : 'false');
      add(tabs, b);
    });
    // live preview
    const pv = el('div', 'ssl-preview');
    previewCanvas = makeCanvas(10, 10, 'ssl-preview-canvas');
    add(pv, previewCanvas);
    const top = el('div', 'ssl-desk-top' + (step.id === 'message' ? ' msg' : ''));
    add(top, tabs, pv);
    add(body, top);

    const content = el('div', 'ssl-content');
    if (step.id === 'message') renderMessageStep(content);
    else for (const kind of step.kinds) renderChoices(content, kind);
    add(body, content);
    layoutPreview();
    refit();
  }

  function layoutPreview() {
    if (!previewCanvas || !previewCanvas.parentNode) return;
    const box = previewCanvas.parentNode;
    const w = Math.max(200, Math.round(box.clientWidth || 340)), h = Math.max(120, Math.round(box.clientHeight || 170));
    sizeCanvas(previewCanvas, w, h);
    drawPreview();
  }
  function schedulePreview() {
    if (previewRaf) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16);
    previewRaf = raf(() => { previewRaf = 0; drawPreview(); });
  }
  function drawPreview() {
    if (!previewCanvas) return;
    const step = STEPS[stepIdx].id;
    const deco = decoFor(draft.deco, draft.sig);
    paint(previewCanvas, (ctx, w, h) => {
      // the desk top: a turquoise blotter with a gilt rule
      const pal = P();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, pal.sea || '#00B8D4'); g.addColorStop(1, pal.seaDeep || '#0067A8');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = pal.gold || '#FFC21A'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, w - 8, h - 8);
      const msg = L().sanitize(draft.msg, 'msg'), sig = L().sanitize(draft.sig, 'sig') || 'A friend';
      const big = step === 'paper' || step === 'message';
      const sealStep = step === 'wax' || step === 'emblem';
      const today = L().dayLabel(SS.util.dayNumber(new Date()));
      // envelope size and place
      const eh = big ? h * 0.42 : h * 0.72, ew = Math.min(eh * 1.55, w * (big ? 0.42 : 0.62));
      const eh2 = ew / 1.55;
      const ex = big ? w - ew - 12 : sealStep ? w - ew - 14 : (w - ew) / 2 + w * 0.08;
      const ey = big ? h - eh2 - 12 : (h - eh2) / 2 + (step === 'envelope' ? h * 0.12 : 0);
      if (!sealStep) { // the letter sheet (on the seal steps the seal close-up takes its place)
        const ph = big ? h - 20 : h * 0.62, pw = Math.min(ph * 0.78, w * 0.6);
        const px = big ? 14 : 12, py = big ? 10 : (h - ph) / 2;
        ctx.save();
        if (!big) { ctx.globalAlpha = 0.95; ctx.translate(px + pw / 2, py + ph / 2); ctx.rotate(-0.07); ctx.translate(-(px + pw / 2), -(py + ph / 2)); }
        drawLetterSheet(ctx, px, py, pw, ph, deco, msg || (step === 'message' ? '' : 'Dear friend,\nThinking of you.'), sig, today);
        ctx.restore();
      }
      const addressSide = step === 'stamp';            // render.js: back = the address side with the stamp
      const open = step === 'envelope' ? 0.85 : 0;
      drawEnvelope(ctx, ex, ey, ew, eh2, deco, { open, crack: 0, back: addressSide, noSeal: open > 0, dayLabel: today });
      if (sealStep) { // a big close-up of the seal beside the envelope
        const r = Math.min(h * 0.36, (ex - 20) / 2);
        if (r > 12) drawSeal(ctx, 10 + (ex - 10) / 2, h / 2, r, deco.wax, deco.emblem);
      }
    });
  }

  function renderChoices(parent, kind) {
    const sec = el('section', 'ssl-sec');
    const h = el('h2', 'ssl-h2', KIND_NAMES[kind]); h.setAttribute('data-fit', '14');
    add(sec, h);
    const list = el('div', 'ssl-choices');
    list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', KIND_NAMES[kind]);
    for (const e of ST().byKind(kind)) {
      const mine = owns(e.id), paid = isPaid(e.id), chosen = draft.deco[kind] === e.id;
      const b = el('button', 'ssl-choice' + (chosen ? ' chosen' : '') + (mine ? '' : ' locked') + (paid ? ' paid' : ''));
      b.type = 'button'; b.dataset.id = 'deco-' + e.id;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', chosen ? 'true' : 'false');
      if (!mine) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      const sw = makeCanvas(76, 52, 'ssl-swatch');
      const txt = el('span', 'ssl-choice-text');
      const nm = el('span', 'ssl-choice-name', e.name); nm.setAttribute('data-fit', '14');
      add(txt, nm);
      let sub;
      if (!mine) sub = el('span', 'ssl-choice-sub', 'Locked: ' + howText(e));
      else if (paid) sub = el('span', 'ssl-choice-sub', e.price + (e.set ? ' \u00B7 part of a set' : ''));
      else sub = el('span', 'ssl-choice-sub', e.unlock.type === 'start' ? 'Starter set' : 'Earned');
      sub.setAttribute('data-fit', '13');
      add(txt, sub);
      const state = el('span', 'ssl-choice-state', chosen ? 'Chosen' : mine ? 'Choose' : 'Locked');
      state.setAttribute('data-fit', '13');
      add(b, sw, txt, state);
      if (paid) { const rb = el('span', 'ssl-ribbon', 'Test build: free to try'); rb.setAttribute('data-fit', '13'); add(b, rb); }
      b.addEventListener('click', () => {
        if (b.disabled) return;
        emit('button', { id: 'deco-' + e.id });
        draft.deco[kind] = e.id; saveDraft();
        for (const o of list.querySelectorAll('.ssl-choice')) {
          const on = o === b;
          o.classList.toggle('chosen', on); o.setAttribute('aria-checked', on ? 'true' : 'false');
          const st = o.querySelector('.ssl-choice-state');
          if (st && !o.classList.contains('locked')) st.textContent = on ? 'Chosen' : 'Choose';
        }
        drawSwatches(parent); drawPreview(); refit();
      });
      add(list, b);
      b._entry = e; b._kind = kind; b._sw = sw;
    }
    add(sec, list);
    add(parent, sec);
    drawSwatches(parent);
  }
  function drawSwatches(parent) {
    const deco = decoFor(draft.deco, draft.sig);
    for (const b of parent.querySelectorAll('.ssl-choice')) {
      const e = b._entry, kind = b._kind;
      if (!e) continue;
      paint(b._sw, (ctx, w, h) => {
        const d = Object.assign({}, deco); d[kind] = e.look.glyph === 'initial' ? Object.assign({}, e, { letter: deco.initial }) : e;
        if (kind === 'paper') drawPaper(ctx, 8, 2, w - 16, h - 4, e);
        else if (kind === 'envelope') drawEnvelope(ctx, 4, 8, w - 8, h - 14, d, { open: 0, back: false });
        else if (kind === 'liner') drawEnvelope(ctx, 6, 22, w - 12, h - 26, d, { open: 1, back: false, noSeal: true });
        else if (kind === 'wax') drawSeal(ctx, w / 2, h / 2, h * 0.42, e, deco.emblem);
        else if (kind === 'emblem') drawSeal(ctx, w / 2, h / 2, h * 0.42, deco.wax, d.emblem);
        else if (kind === 'stamp') drawStamp(ctx, w / 2 - h * 0.4, 3, h * 0.8, h - 6, e);
      });
    }
  }

  function renderMessageStep(parent) {
    const enc = (t) => L().byteLen(t);
    // greeting chips
    const s1 = el('section', 'ssl-sec');
    add(s1, el('h2', 'ssl-h2', 'Start with a greeting'));
    const g = el('div', 'ssl-chips');
    for (const t of GREETINGS) add(g, btn('greet-' + GREETINGS.indexOf(t), t, () => { setMsg(replaceFirstLine(draft.msg, t)); }, { cls: 'chip ssl-chip' }));
    add(s1, g);
    // phrases
    const s2 = el('section', 'ssl-sec');
    add(s2, el('h2', 'ssl-h2', 'Add a ready-made line'));
    const pr = el('div', 'ssl-chips');
    for (const t of PHRASES) add(pr, btn('phrase-' + PHRASES.indexOf(t), t, () => { setMsg(appendLine(draft.msg, t)); }, { cls: 'chip ssl-chip' }));
    add(s2, pr);
    // own words
    const s3 = el('section', 'ssl-sec');
    const lab = el('label', 'ssl-label', 'Your own words (up to 8 lines)'); lab.htmlFor = 'ssl-msg';
    const ta = el('textarea', 'ssl-input ssl-msg'); ta.id = 'ssl-msg'; ta.rows = 5; ta.maxLength = 240;
    ta.value = draft.msg; ta.setAttribute('autocomplete', 'off'); ta.spellcheck = true;
    const cnt = el('div', 'ssl-count');
    const note = el('div', 'ssl-warn');
    add(s3, lab, ta, cnt, note);
    // signature
    const s4 = el('section', 'ssl-sec');
    const sl = el('label', 'ssl-label', 'Sign your letter'); sl.htmlFor = 'ssl-sig';
    const si = el('input', 'ssl-input'); si.id = 'ssl-sig'; si.type = 'text'; si.maxLength = 24; si.value = draft.sig; si.placeholder = 'Your name'; si.setAttribute('autocomplete', 'off');
    const sc = el('div', 'ssl-count'); const sw = el('div', 'ssl-warn');
    add(s4, sl, si, sc, sw);
    // to (local only)
    const s5 = el('section', 'ssl-sec');
    const tl = el('label', 'ssl-label', 'Who is it for? (only you see this, on your sent shelf)'); tl.htmlFor = 'ssl-to';
    const ti = el('input', 'ssl-input'); ti.id = 'ssl-to'; ti.type = 'text'; ti.maxLength = 40; ti.value = draft.to; ti.placeholder = 'A friend'; ti.setAttribute('autocomplete', 'off');
    add(s5, tl, ti);
    const clr = btn('desk-clear', 'Clear the message', () => { setMsg(''); ta.focus(); }, { cls: 'ssl-btn-wide' });
    add(parent, s1, s2, s3, s4, s5, clr);

    function update() {
      const b = enc(ta.value), lines = ta.value.split('\n').length;
      cnt.textContent = b + ' of 240 letters used' + (lines > 1 ? ' \u00B7 ' + Math.min(lines, 8) + ' of 8 lines' : '');
      const clean = L().sanitize(ta.value, 'msg');
      note.textContent = clean.indexOf(L().MASK) >= 0 ? 'Web addresses, emails and phone numbers show as [link hidden], to keep letters safe.' : lines > 8 ? 'Only 8 lines fit on the paper.' : '';
      const sb = enc(si.value);
      sc.textContent = sb + ' of 24 letters used';
      sw.textContent = L().isReservedSig(si.value) ? 'That name belongs to someone on the island. Please sign with your own name.' : '';
      cnt.classList.toggle('full', b >= 240); sc.classList.toggle('full', sb >= 24);
    }
    function setMsg(v) { v = L().cutBytes(v, 240); ta.value = v; draft.msg = v; saveDraft(); update(); schedulePreview(); }
    ta.addEventListener('input', () => {
      let v = ta.value;
      if (enc(v) > 240) { v = L().cutBytes(v, 240); ta.value = v; }
      const parts = v.split('\n'); if (parts.length > 8) { v = parts.slice(0, 8).join('\n'); ta.value = v; }
      draft.msg = v; saveDraft(); update(); schedulePreview();
    });
    si.addEventListener('input', () => {
      let v = si.value.replace(/[\r\n]/g, ' ');
      if (enc(v) > 24) v = L().cutBytes(v, 24);
      if (v !== si.value) si.value = v;
      draft.sig = v; saveDraft(); update(); schedulePreview();
    });
    ti.addEventListener('input', () => { draft.to = ti.value.slice(0, 40); saveDraft(); });
    update();
  }
  function replaceFirstLine(msg, line) {
    const parts = String(msg || '').split('\n');
    if (parts.length && GREETINGS.indexOf(parts[0].trim()) >= 0 || /^dear\b/i.test(parts[0] || '')) parts[0] = line;
    else parts.unshift(line);
    return parts.filter((p, i) => p || i < parts.length - 1).join('\n');
  }
  function appendLine(msg, line) {
    const m = String(msg || '').replace(/\s+$/, '');
    const lines = m ? m.split('\n') : [];
    if (lines.length >= 8) { toast('Only 8 lines fit on the paper'); return m; }
    return m ? m + '\n' + line : line;
  }

  function sealAndSend() {
    const sig = L().sanitize(draft.sig, 'sig');
    if (L().isReservedSig(sig)) {
      stepIdx = 5; renderDesk();
      toast('That name belongs to someone on the island. Please sign with your own name.');
      return;
    }
    const msg = L().sanitize(draft.msg, 'msg');
    if (!msg.trim()) { stepIdx = 5; renderDesk(); toast('Write a few words or pick a ready-made line first'); return; }
    const phrasesOnly = msg.split('\n').every(l => !l.trim() || GREETINGS.indexOf(l.trim()) >= 0 || PHRASES.indexOf(l.trim()) >= 0);
    const letter = { flags: phrasesOnly ? 1 : 0, deco: Object.assign({}, draft.deco), seed: draft.seed, day: SS.util.dayNumber(new Date()), sig: sig || 'A friend', msg };
    let code;
    try { code = L().encode(letter); } catch (e) { toast('That signature can\u2019t be used. Please sign with your own name.'); return; }
    addLetter('sent', { code, at: Date.now(), to: (draft.to || '').trim() || undefined });
    emit('letterSent', { code });
    const to = draft.to;
    draft = freshDraft(); draft.deco = Object.assign({}, letter.deco); draft.sig = letter.sig === 'A friend' && !sig ? '' : sig; saveDraft();
    showSent(code, to);
  }

  // ---------------------------------------------------------------- sending
  function shareText(code, link, sig) {
    const from = sig ? ' from ' + sig : '';
    if (link) return 'You\u2019ve got mail' + from + '! Break the seal to read it:\n' + link;
    return 'You\u2019ve got mail' + from + '! Open ' + SS.TITLE + ', tap Letterbox, then \u201COpen a letter code\u201D, and paste this code:\n' + code;
  }
  async function showSent(code, to, again) {
    const letter = L().decode(code);
    show('desk', 'Letter sealed');
    frame(again ? 'Send it again' : 'Letter sealed', to ? 'For ' + to : 'Ready to send', [[
      btn('sent-another', 'Write another', () => openDesk(), { cls: 'grow1' }),
      btn('sent-letterbox', 'Letterbox', () => openLetterbox(), { cls: 'grow1' })
    ]]);
    const wrap = el('div', 'ssl-card');
    const c = makeCanvas(Math.min(320, (body.clientWidth || 340) - 40), 150, 'ssl-envpic');
    add(wrap, c);
    if (letter) paint(c, (ctx, w, h) => {
      const deco = decoFor(letter.deco, letter.sig);
      const ew = Math.min(w * 0.48, h * 1.4), eh = ew / 1.55;
      drawEnvelope(ctx, 4, (h - eh) / 2, ew, eh, deco, { back: false, open: 0, crack: 0 });
      drawEnvelope(ctx, w - ew - 4, (h - eh) / 2, ew, eh, deco, { back: true, open: 0, dayLabel: L().dayLabel(letter.day) });
    });
    const link = await L().makeLink(code);
    add(wrap, el('p', 'ssl-text', link
      ? 'Your letter is sealed. Send this link to a friend. Opening it starts a short sealed puzzle, then the letter unfolds.'
      : 'Your letter is sealed. This test build has no web link yet, so send the code: your friend opens the game, taps Letterbox, then \u201COpen a letter code\u201D.'));
    const perLine = Math.max(20, Math.floor(((body.clientWidth || 340) - 60) / 9.2));
    const codeBox = (id, value, aria) => {
      const bx = el('textarea', 'ssl-codebox'); bx.id = id; bx.readOnly = true; bx.value = value;
      bx.rows = Math.max(2, Math.min(8, Math.ceil(value.length / perLine)));
      bx.setAttribute('aria-label', aria);
      bx.addEventListener('focus', () => { try { bx.select(); } catch (e) { /* ignore */ } });
      bx.addEventListener('click', () => { try { bx.select(); bx.setSelectionRange(0, bx.value.length); } catch (e) { /* ignore */ } });
      return bx;
    };
    const lab = el('label', 'ssl-label', link ? 'Your letter link' : 'Your letter code'); lab.htmlFor = 'ssl-code';
    const box = codeBox('ssl-code', link || code, link ? 'Letter link' : 'Letter code');
    add(wrap, lab, box, el('p', 'ssl-small', link ? 'Your friend taps the link to open the letter. Anyone with it can read the letter.' : (code.length + ' characters. Anyone with it can read the letter.')));
    const row1 = el('div', 'ssl-row');
    add(row1,
      btn('sent-copy', link ? 'Copy link' : 'Copy code', async () => { const ok = await SS.share.copy(link || code); toast(ok ? (link ? 'Link copied' : 'Code copied') : 'Press and hold the box to copy it'); if (!ok) { box.focus(); box.select(); } }, { primary: true, cls: 'grow1' }),
      btn('sent-share', 'Share', async () => { const r = await SS.share.share({ text: shareText(code, link, letter && letter.sig), title: 'You\u2019ve got mail' }); if (r === 'copied') toast('Copied, ready to paste'); }, { primary: true, cls: 'grow1' }));
    const row2 = el('div', 'ssl-row');
    add(row2, btn('sent-myself', 'Send to myself', () => openIncoming(code), { sub: 'Opens it right away', cls: 'grow1' }));
    add(wrap, row1);
    if (link) { // the bare code too: it opens in any copy of the game (Letterbox, "Open a letter code"), even where links don't
      const lab2 = el('label', 'ssl-label', 'Or send the letter code'); lab2.htmlFor = 'ssl-code-only';
      const box2 = codeBox('ssl-code-only', code, 'Letter code');
      const row3 = el('div', 'ssl-row');
      add(row3, btn('sent-copy-code', 'Copy code', async () => { const ok = await SS.share.copy(code); toast(ok ? 'Code copied' : 'Press and hold the box to copy it'); if (!ok) { box2.focus(); box2.select(); } }, { cls: 'grow1' }));
      add(wrap, lab2, box2, el('p', 'ssl-small', 'Your friend opens ' + SS.TITLE + ', taps Letterbox, then \u201COpen a letter code\u201D.'), row3);
    }
    add(wrap, row2);
    add(body, wrap);
    refit();
  }

  // ---------------------------------------------------------------- opening a letter
  // o.direct: called by the welcome page after its first tap. A letter that arrives while the welcome page is still
  // waiting for that tap (a link or portal parameter at launch) waits there instead, so it never opens mid-load.
  function openIncoming(code, o) {
    o = o || {};
    if (!o.direct) {
      try { if (SS.ui && SS.ui.welcomeWaiting && SS.ui.welcomeWaiting() && SS.ui.holdLetter) { SS.ui.holdLetter(code); return; } } catch (e) { /* open it now */ }
    }
    try { if (L().clearLetterParam) L().clearLetterParam(); } catch (e) { /* ignore */ }
    code = L().extractCode(code) || String(code || '');
    const letter = L().decode(code);
    if (!letter) { showSoaked(); return; }
    let first = o.firstVisit;
    if (first === undefined) { try { first = !!(SS.meta && SS.meta.get && SS.meta.get().firstRun); } catch (e) { first = false; } }
    incoming = { code, letter, firstVisit: !!first };
    showMail();
  }
  // A first-time visitor who came by a letter starts their first level (with the hand) after reading it.
  function startFirstLevel() {
    hide(); incoming = null;
    try { if (SS.ui && SS.ui.startLevel) SS.ui.startLevel(1); else goHome(); } catch (e) { console.error('[lettersUI] startLevel 1', e); goHome(); }
  }
  function showSoaked() {
    show('letterbox', 'Soaked letter');
    frame('Soaked in the post', null, [[
      btn('soaked-paste', 'Open a letter code', () => openLetterbox({ focusPaste: true }), { cls: 'grow1' }),
      btn('soaked-home', 'Home', goHome, { primary: true, cls: 'grow1' })
    ]]);
    const card = el('div', 'ssl-card ssl-center');
    const c = makeCanvas(220, 150, 'ssl-envpic');
    paint(c, (ctx, w, h) => {
      const deco = ST().defaults();
      drawEnvelope(ctx, 30, 30, 160, 103, deco, { back: true, open: 0, dayLabel: '' });
      ctx.save(); ctx.fillStyle = 'rgba(0,103,168,0.45)';
      for (let i = 0; i < 6; i++) { const x = 40 + i * 26, y = 100 + (i % 2) * 14; ctx.beginPath(); ctx.ellipse(x, y, 12, 6, 0.3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = P().sea || '#00B8D4';
      for (let i = 0; i < 4; i++) { const x = 55 + i * 36; ctx.beginPath(); ctx.moveTo(x, 135); ctx.quadraticCurveTo(x - 5, 147, x, 149); ctx.quadraticCurveTo(x + 5, 147, x, 135); ctx.fill(); }
      ctx.restore();
    });
    add(card, c, el('h2', 'ssl-ribbon-title', 'This letter got soaked in the post'),
      el('p', 'ssl-text', 'The code may have been cut short or changed on the way. Ask your friend to send it again, and copy the whole code.'));
    add(body, card);
    refit();
  }
  function showMail() {
    const { letter } = incoming;
    show('letterbox', 'You\u2019ve got mail');
    frame('You\u2019ve got mail', null, [[
      btn('letter-justopen', 'Just open it', () => openAnimation(true), { cls: 'grow1' }),
      btn('letter-break', 'Break the seal', startSealedPuzzle, { primary: true, cls: 'grow2', sub: 'A short puzzle you can\u2019t lose' })
    ]]);
    const card = el('div', 'ssl-card ssl-center');
    const W = Math.min(330, (body.clientWidth || 340) - 30), c = makeCanvas(W, Math.round(W * 0.68), 'ssl-envpic');
    paint(c, (ctx, w, h) => {
      const deco = decoFor(letter.deco, letter.sig);
      const ew = w * 0.86, eh = ew / 1.55;
      drawEnvelope(ctx, (w - ew) / 2, (h - eh) / 2, ew, eh, deco, { back: true, open: 0, dayLabel: L().dayLabel(letter.day) });
    });
    const from = el('p', 'ssl-from');
    add(from, el('span', 'ssl-from-label', 'From '), el('span', 'ssl-from-name', letter.sig || 'A friend'));
    add(card, c, from, el('p', 'ssl-text', 'Sort the sealed letters to break the ' + waxName(letter) + ' seal, or just open it.'));
    add(body, card);
    refit();
  }
  function waxName(letter) { const w = ST().get(letter.deco.wax); return w ? w.name.toLowerCase() : 'wax'; }
  function startSealedPuzzle() {
    const { letter } = incoming;
    const wax = ST().get(letter.deco.wax);
    const waxSeal = wax && wax.look.seal != null ? wax.look.seal : 4;
    let def = null;
    try { def = SS.levels && SS.levels.letterPuzzle ? SS.levels.letterPuzzle(letter.seed, waxSeal) : null; } catch (e) { console.error('[lettersUI] letterPuzzle', e); }
    if (!def || !SS.ui || typeof SS.ui.startLevel !== 'function') { openAnimation(true); return; }
    hide();
    const inc = incoming;
    try {
      SS.ui.startLevel(def, {
        mode: 'letter', skipAfter: JUST_OPEN_MS,
        onWin: () => { if (incoming === inc) openAnimation(false); },
        onSkip: () => { if (incoming === inc) openAnimation(true); },
        onExit: () => { if (incoming === inc) showMail(); else goHome(); }
      });
    } catch (e) { console.error('[lettersUI] startLevel', e); openAnimation(true); }
  }

  // The wax cracks, the envelope opens on its liner, the letter rises and unfolds.
  function openAnimation(skipped) {
    if (!incoming) { goHome(); return; }
    const { letter, code } = incoming;
    show('letterbox', 'Opening the letter');
    frame('Opening\u2026', null, [[btn('opening-skip', 'Show the letter now', () => finish(), { cls: 'grow1' })]]);
    const card = el('div', 'ssl-card ssl-center ssl-opening');
    const W = Math.min(340, (body.clientWidth || 340) - 24), H = Math.round(W * 1.05);
    const c = makeCanvas(W, H, 'ssl-envpic');
    add(card, c);
    add(body, card);
    const deco = decoFor(letter.deco, letter.sig);
    const rm = reduced();
    const T = rm ? { crack: 0.15, open: 0.15, rise: 0.15 } : { crack: 0.7, open: 0.8, rise: 0.8 };
    const total = T.crack + T.open + T.rise;
    const t0 = (globalThis.performance && performance.now()) || Date.now();
    let cracked = false, done = false;
    emit('sealCrack', {});
    cracked = true;
    function frameAt(ms) {
      const t = (ms - t0) / 1000;
      const crack = Math.min(1, t / T.crack);
      const open = Math.max(0, Math.min(1, (t - T.crack) / T.open));
      const rise = Math.max(0, Math.min(1, (t - T.crack - T.open) / T.rise));
      paint(c, (ctx, w, h) => {
        const ew = w * 0.9, eh = ew / 1.55, ex = (w - ew) / 2, ey = h - eh - 16;
        if (rise > 0) { // the letter slides up out of the open envelope
          const pw = ew * 0.8, ph = pw * 1.15, px = (w - pw) / 2;
          const py = ey + eh * 0.2 - rise * (ph * 0.7);
          drawEnvelope(ctx, ex, ey, ew, eh, deco, { back: false, open: 1, crack: 1 });
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, ey + eh * 0.5); ctx.clip();
          drawPaper(ctx, px, py, pw, ph, deco.paper);
          ctx.restore();
        } else drawEnvelope(ctx, ex, ey, ew, eh, deco, { back: false, open, crack });
      });
      if (t < total && !done) animRaf = requestAnimationFrame(frameAt);
      else if (!done) finish();
    }
    function finish() {
      if (done) return; done = true;
      cancelAnimationFrame(animRaf);
      const res = addLetter('received', { code, at: Date.now() });
      emit('letterOpened', { code });
      showLetter(letter, { mode: 'received', fresh: true, duplicate: !!(res && res.duplicate), skipped });
    }
    void cracked;
    if (typeof requestAnimationFrame === 'function') animRaf = requestAnimationFrame(frameAt); else setTimeout(finish, total * 1000);
  }

  // The unfolded letter. o.mode 'received' | 'sent'
  function showLetter(letter, o) {
    o = o || {};
    const received = o.mode !== 'sent';
    const firstVisit = received && o.fresh && incoming && incoming.firstVisit;
    show('letterbox', 'Letter');
    const replyTo = letter.sig && letter.sig !== 'A friend' ? letter.sig : '';
    const rows = firstVisit
      ? [[btn('read-play', 'Start playing', startFirstLevel, { primary: true, cls: 'grow1', sub: 'Level 1: ' + (SS.COURIER || 'Thistle') + ' shows you how' })],
         [btn('read-keep', 'Keep in letterbox', () => openLetterbox(), { cls: 'grow1' }),
          btn('read-reply', 'Write back', () => openDesk({ replyTo }), { cls: 'grow1' })]]
      : received
      ? [[btn('read-keep', 'Keep in letterbox', () => openLetterbox(), { cls: 'grow1' }),
          btn('read-reply', 'Write back', () => openDesk({ replyTo }), { primary: true, cls: 'grow1' })]]
      : [[btn('read-back', 'Letterbox', () => openLetterbox(), { cls: 'grow1' }),
          btn('read-again', 'Send it again', () => showSent(letter.code, o.to, true), { primary: true, cls: 'grow1' })]];
    frame(received ? 'A letter from ' + (letter.sig || 'a friend') : 'Your letter', L().dayLabel(letter.day), rows,
      { leftLabel: 'Home' });
    const wrap = el('div', 'ssl-letter-wrap');
    const deco = decoFor(letter.deco, letter.sig);
    const paper = el('article', 'ssl-paper' + (o.fresh && !reduced() ? ' unfold' : ''));
    paper.setAttribute('aria-label', 'Letter');
    const bg = makeCanvas(10, 10, 'ssl-paper-bg');
    const textBox = el('div', 'ssl-paper-text');
    textBox.style.fontFamily = SS.HAND_FONT || 'cursive';
    const msgEl = el('div', 'ssl-paper-msg'); msgEl.textContent = L().sanitize(letter.msg, 'msg');   // plain text only
    const sigEl = el('div', 'ssl-paper-sig'); sigEl.textContent = '\u2014 ' + (L().sanitize(letter.sig, 'sig') || 'A friend');
    const dateEl = el('div', 'ssl-paper-date'); dateEl.textContent = L().dayLabel(letter.day);
    add(textBox, dateEl, msgEl, sigEl);
    add(paper, bg, textBox);
    add(wrap, paper);
    add(wrap, el('p', 'ssl-safety', L().SAFETY_LINE));
    // decorations used: paid ones are view-only here
    const paidUsed = ST().KINDS.map(k => ST().get(letter.deco[k])).filter(e => e && e.unlock.type === 'paid');
    if (received && paidUsed.length) {
      const ul = el('ul', 'ssl-viewonly');
      for (const e of paidUsed) {
        const li = el('li', 'ssl-viewonly-item');
        add(li, el('span', 'ssl-viewonly-name', e.name + ' ' + e.kind), el('span', 'ssl-viewonly-note', 'Find this at the stationer\u2019s'));
        add(ul, li);
      }
      add(wrap, el('p', 'ssl-small', 'Your friend decorated this letter with:'), ul);
    }
    if (o.duplicate) add(wrap, el('p', 'ssl-small', 'This letter is already in your letterbox.'));
    add(body, wrap);
    const draw = () => {
      const w = Math.round(paper.clientWidth || 320), h = Math.round(paper.clientHeight || 400);
      sizeCanvas(bg, w, h);
      paint(bg, (ctx, cw, ch) => drawPaper(ctx, 0, 0, cw, ch, deco.paper));
      fitLetterText(textBox, msgEl);
    };
    draw();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(draw);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => { if (paper.isConnected) draw(); }, () => {});
    refit();
  }
  function fitLetterText(box, msgEl) {
    let size = 24;
    box.style.fontSize = size + 'px';
    while (size > 14 && box.scrollHeight > box.clientHeight + 1) { size -= 1; box.style.fontSize = size + 'px'; }
    void msgEl;
  }

  // ---------------------------------------------------------------- the Letterbox
  function openLetterbox(opts) {
    opts = opts || {};
    show('letterbox', 'Letterbox');
    frame('Letterbox', null, [[
      btn('box-write', 'Write a letter', () => openDesk(), { primary: true, cls: 'grow1' })
    ]]);
    const lets = metaLetters();
    // open a code
    const s0 = el('section', 'ssl-sec ssl-card');
    add(s0, el('h2', 'ssl-h2', 'Open a letter code'));
    const lab = el('label', 'ssl-label', 'Paste a letter code or link a friend sent you'); lab.htmlFor = 'ssl-paste';
    const ta = el('textarea', 'ssl-input ssl-paste'); ta.id = 'ssl-paste'; ta.rows = 3; ta.maxLength = 2000; ta.setAttribute('autocomplete', 'off'); ta.spellcheck = false;
    ta.placeholder = 'Paste the code here';
    add(s0, lab, ta, btn('box-open-code', 'Open letter', () => {
      const code = L().extractCode(ta.value);
      if (!code) { toast('Paste a letter code first'); ta.focus(); return; }
      openIncoming(code);
    }, { primary: true, cls: 'ssl-btn-wide' }));
    add(body, s0);
    // received
    const s1 = el('section', 'ssl-sec');
    add(s1, el('h2', 'ssl-h2', 'Received (' + lets.received.length + ')'));
    if (!lets.received.length) add(s1, el('p', 'ssl-empty', 'No letters yet. Letters friends send you land here.'));
    else add(s1, listOf(lets.received.slice().reverse(), 'received'));
    // sent
    const s2 = el('section', 'ssl-sec');
    add(s2, el('h2', 'ssl-h2', 'Sent shelf (' + lets.sent.length + ')'));
    if (!lets.sent.length) add(s2, el('p', 'ssl-empty', 'Letters you send are kept here, with their date.'));
    else add(s2, listOf(lets.sent.slice().reverse(), 'sent'));
    add(body, s1, s2);
    if (opts.focusPaste) setTimeout(() => { try { ta.focus(); } catch (e) { /* ignore */ } }, 50);
    refit();
  }
  function listOf(recs, kind) {
    const ul = el('ul', 'ssl-list');
    recs.forEach((r, i) => {
      const letter = L().decode(r.code);
      const li = el('li', 'ssl-item');
      const c = makeCanvas(62, 44, 'ssl-item-pic');
      if (letter) paint(c, (ctx, w, h) => drawEnvelope(ctx, 2, 2, w - 4, h - 4, decoFor(letter.deco, letter.sig), { back: kind === 'sent', open: 0, dayLabel: L().dayLabel(letter.day) }));
      const txt = el('div', 'ssl-item-text');
      const who = kind === 'received' ? 'From ' + (letter ? letter.sig || 'a friend' : 'unknown') : 'To ' + (r.to ? L().sanitize(r.to, 'sig') : 'a friend');
      const n1 = el('span', 'ssl-item-name', letter ? who : 'Soaked letter'); n1.setAttribute('data-fit', '14');
      const n2 = el('span', 'ssl-item-date', (kind === 'sent' ? 'Sent ' : 'Opened ') + fmtDate(r.at)); n2.setAttribute('data-fit', '13');
      add(txt, n1, n2);
      const b = btn('box-' + kind + '-' + i, kind === 'received' ? 'Read' : 'Open', () => {
        if (!letter) { showSoaked(); return; }
        if (kind === 'received') showLetter(letter, { mode: 'received' });
        else showLetter(letter, { mode: 'sent', to: r.to });
      }, { cls: 'ssl-item-btn', primary: false, disabled: !letter });
      add(li, c, txt, b);
      add(ul, li);
    });
    return ul;
  }

  // ---------------------------------------------------------------- init
  function init() {
    doc = globalThis.document;
    if (!doc) return;
    ensureLayer();
    if (SS.bus) SS.bus.on('scene', (d) => {
      const n = d && d.name;
      if (visible && (n === 'home' || n === 'welcome' || n === 'level' || n === 'daily' || n === 'albums' || n === 'settings')) hide();
    });
    if (globalThis.addEventListener) globalThis.addEventListener('resize', () => {
      if (!visible) return;
      if (layer.dataset.screen === 'desk' && previewCanvas && previewCanvas.isConnected) layoutPreview();
      refit();
    });
    try { if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => { if (visible) { refit(); if (previewCanvas && previewCanvas.isConnected) drawPreview(); } }, () => {}); } catch (e) { /* ignore */ }
  }

  SS.lettersUI = {
    init, openDesk, openIncoming, openLetterbox,
    close: goHome, hideLayer: hide,
    get visible() { return visible; },
    // test hooks
    _draft: () => draft, _step: () => stepIdx, _incoming: () => incoming, _shareText: shareText
  };
})(globalThis.SS = globalThis.SS || {});
