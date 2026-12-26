/* Share: the Daily Postmark line and card, the island postcard image, and the share sheet / copy fallback chain
   (ported from Jarlight). OWNER: agent D.
   share({text, blob, title}) tries: the share sheet with the picture (where files can be shared), the share sheet
   with text, the clipboard, a hidden textarea + execCommand('copy'), and last a dialog with the text in a
   selectable box. Resolves 'shared' | 'copied' | 'failed' (the selectable box was shown, or the player closed
   the share sheet). Never throws. */
(function (SS) {
  'use strict';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOT = ' \u00B7 ';
  // one emoji per seal emblem (spoiler-free: the order of bundles, never the table)
  const EMOJI = { sun: '\u2600\uFE0F', drop: '\u{1F4A7}', leaf: '\u{1F343}', star: '\u2B50', anchor: '\u2693', heart: '\u2764\uFE0F', crescent: '\u{1F319}' };
  const FALLBACK = ['\u{1F7E0}', '\u{1F535}', '\u{1F7E2}', '\u{1F7E3}', '\u{1F534}', '\u{1FA77}', '\u26AB'];

  function dateLabel(dateKey) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
    if (!m) return String(dateKey || '');
    const mon = +m[2], day = +m[3];
    if (mon < 1 || mon > 12 || day < 1 || day > 31) return String(dateKey);
    return day + ' ' + MONTHS[mon - 1];
  }
  function clock(secs) {
    secs = Math.max(0, Math.round(Number(secs) || 0));
    const m = Math.floor(secs / 60), s = secs % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function sealEmoji(s) {
    const seal = SS.SEALS && SS.SEALS[s];
    return (seal && EMOJI[seal.emblem]) || FALLBACK[((s | 0) % 7 + 7) % 7];
  }

  // e.g. 'Title · Daily Postmark 26 Dec · ☀️💧🍃 · 1:42 · satchel peak 5/7'
  function dailyText(o) {
    o = o || {};
    const seals = Array.isArray(o.seals) ? o.seals.slice(0, 40) : [];
    const parts = [SS.TITLE, 'Daily Postmark ' + dateLabel(o.dateKey)];
    if (seals.length) parts.push(seals.map(sealEmoji).join(''));
    if (o.secs != null) parts.push(clock(o.secs));
    if (o.peak != null) parts.push('satchel peak ' + Math.round(o.peak) + '/' + (o.cap || 7));
    let text = parts.join(DOT);
    const link = o.link || null;   // no URL in the private build
    if (link) text += '\n' + link;
    return text;
  }

  // ---------- canvas cards ----------
  function canvas(w, h) {
    const doc = globalThis.document;
    if (typeof OffscreenCanvas !== 'undefined' && !doc) return new OffscreenCanvas(w, h);
    if (!doc) return null;
    const c = doc.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function toBlob(c) {
    return new Promise(res => {
      try {
        if (c.convertToBlob) { c.convertToBlob({ type: 'image/png' }).then(res, () => res(null)); return; }
        c.toBlob(b => res(b), 'image/png');
      } catch (e) { res(null); }
    });
  }
  function font(px, weight) { return (weight || 600) + ' ' + px + 'px ' + (SS.FONT || 'sans-serif'); }

  // Perforated stamp edge around a rectangle (holes cut in the paper colour).
  function perforate(ctx, x, y, w, h, r, bg) {
    ctx.save(); ctx.fillStyle = bg;
    const step = r * 3;
    for (let px = x + step / 2; px < x + w; px += step) { dot(ctx, px, y, r); dot(ctx, px, y + h, r); }
    for (let py = y + step / 2; py < y + h; py += step) { dot(ctx, x, py, r); dot(ctx, x + w, py, r); }
    ctx.restore();
  }
  function dot(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  // Engraved guilloche ring: overlapping sine loops.
  function guilloche(ctx, cx, cy, r1, r2, color, lw) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw || 1.5;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 720; i++) {
        const a = i / 720 * Math.PI * 2, rr = (r1 + r2) / 2 + (r2 - r1) / 2 * Math.sin(a * 24 + k * 2.1);
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function fitFont(ctx, text, maxW, px, weight) {
    let p = px;
    ctx.font = font(p, weight);
    while (p > 10 && ctx.measureText(text).width > maxW) { p -= 2; ctx.font = font(p, weight); }
    return p;
  }

  // The Daily Postmark card: 1080 x 1080 PNG.
  function postmarkCard(info) {
    info = info || {};
    const W = 1080, H = 1080, c = canvas(W, H);
    if (!c) return Promise.resolve(null);
    const ctx = c.getContext('2d'), P = SS.PALETTE || {};
    try {
      // sea-blue ground with a sunburst
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, P.sky || '#2EC4FF'); g.addColorStop(1, P.seaDeep || '#0067A8');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < 24; i += 2) { ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.arc(W / 2, H / 2, W, i / 24 * Math.PI * 2, (i + 1) / 24 * Math.PI * 2); ctx.fill(); }
      ctx.restore();
      // the stamp card
      const x = 90, y = 90, w = W - 180, h = H - 180;
      ctx.fillStyle = P.paper || '#FFFAF0'; ctx.fillRect(x, y, w, h);
      perforate(ctx, x, y, w, h, 14, P.seaDeep || '#0067A8');
      ctx.strokeStyle = P.gold || '#FFC21A'; ctx.lineWidth = 10; ctx.strokeRect(x + 34, y + 34, w - 68, h - 68);
      ctx.strokeStyle = P.ink || '#0B1D4D'; ctx.lineWidth = 3; ctx.strokeRect(x + 48, y + 48, w - 96, h - 96);
      // the postmark ring
      const cx = W / 2, cy = 400, R = 210;
      guilloche(ctx, cx, cy, R - 26, R - 6, P.red || '#E8102E', 2);
      ctx.strokeStyle = P.red || '#E8102E'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - 34, 0, Math.PI * 2); ctx.stroke();
      // wavy cancellation lines to the right and left
      ctx.lineWidth = 6;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        for (let px = x + 70; px <= x + w - 70; px += 6) {
          if (Math.abs(px - cx) < R + 10) { ctx.moveTo(px + 6, cy + k * 34); continue; }
          ctx.lineTo(px, cy + k * 34 + Math.sin(px / 26) * 9);
        }
        ctx.stroke();
      }
      ctx.fillStyle = P.ink || '#0B1D4D'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      fitFont(ctx, String(SS.TITLE || ''), R * 1.45, 50, 700); ctx.fillText(String(SS.TITLE || ''), cx, cy - 62);
      ctx.fillStyle = P.red || '#E8102E';
      fitFont(ctx, 'DAILY POSTMARK', R * 1.5, 40, 700); ctx.fillText('DAILY POSTMARK', cx, cy + 2);
      ctx.fillStyle = P.ink || '#0B1D4D';
      ctx.font = font(56, 700); ctx.fillText(dateLabel(info.dateKey).toUpperCase(), cx, cy + 70);
      // the bundles in order, as seals
      const seals = Array.isArray(info.seals) ? info.seals.slice(0, 24) : [];
      const per = Math.min(seals.length, 8) || 1, rows = Math.ceil(seals.length / 8);
      const r = rows > 2 ? 30 : 38, gap = r * 2.5;
      seals.forEach((s, i) => {
        const row = Math.floor(i / 8), col = i % 8, n = row === rows - 1 ? seals.length - row * 8 : per;
        const sx = cx + (col - (n - 1) / 2) * gap, sy = 700 + row * gap - (rows - 1) * gap / 2;
        if (SS.render && typeof SS.render.drawSeal === 'function') { try { SS.render.drawSeal(ctx, sx, sy, r, s, null); return; } catch (e) { /* draw a plain disc */ } }
        const seal = SS.SEALS && SS.SEALS[s];
        ctx.fillStyle = seal ? seal.hex : '#E8102E'; ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = P.ink || '#0B1D4D'; ctx.lineWidth = 3; ctx.stroke();
      });
      // time and satchel peak
      const line = [info.secs != null ? clock(info.secs) : null, info.peak != null ? 'satchel peak ' + Math.round(info.peak) + '/' + (info.cap || 7) : null].filter(Boolean).join('   \u00B7   ');
      ctx.fillStyle = P.ink || '#0B1D4D';
      fitFont(ctx, line, w - 160, 54, 600); ctx.fillText(line, cx, 880);
    } catch (e) { if (typeof console !== 'undefined') console.error('[share:postmark]', e); }
    return toBlob(c);
  }

  // The island postcard: 1080 x 1350 PNG drawn by render.drawIslandPostcard.
  function islandCard(places) {
    const W = 1080, H = 1350, c = canvas(W, H);
    if (!c) return Promise.resolve(null);
    const ctx = c.getContext('2d');
    try {
      if (SS.render && typeof SS.render.drawIslandPostcard === 'function') SS.render.drawIslandPostcard(ctx, W, H, places || [0, 0, 0, 0, 0]);
      else { ctx.fillStyle = (SS.PALETTE && SS.PALETTE.sky) || '#2EC4FF'; ctx.fillRect(0, 0, W, H); }
    } catch (e) { if (typeof console !== 'undefined') console.error('[share:island]', e); }
    return toBlob(c);
  }

  // ---------- share / copy chain ----------
  function copyFallback(text) {
    const doc = globalThis.document;
    if (!doc || !doc.body || typeof doc.execCommand !== 'function') return false;
    const prevFocus = doc.activeElement;
    const ta = doc.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.setAttribute('aria-hidden', 'true');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;font-size:16px;';
    doc.body.appendChild(ta);
    let ok = false;
    try {
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) { /* iOS */ }
      ok = !!doc.execCommand('copy');
    } catch (e) { ok = false; }
    doc.body.removeChild(ta);
    try { if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus(); } catch (e) { /* ignore */ }
    return ok;
  }

  async function copy(text) {
    text = String(text == null ? '' : text);
    const nav = globalThis.navigator;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      try { await nav.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
    }
    try { return copyFallback(text); } catch (e) { return false; }
  }

  // Last resort: show the text in a selectable box so the player can copy it by hand.
  function selectableBox(text, title) {
    const doc = globalThis.document;
    if (!doc) return;
    const ta = doc.createElement('textarea');
    ta.className = 'ssl-codebox'; ta.readOnly = true; ta.value = text; ta.rows = 5;
    ta.setAttribute('aria-label', 'Text to copy');
    ta.addEventListener('focus', () => { try { ta.select(); } catch (e) { /* ignore */ } });
    const wrap = doc.createElement('div');
    const p = doc.createElement('p'); p.className = 'ssl-note'; p.textContent = 'Press and hold the box to copy it.';
    wrap.appendChild(p); wrap.appendChild(ta);
    if (SS.ui && typeof SS.ui.dialog === 'function') {
      try { SS.ui.dialog({ title: title || 'Copy this', body: wrap, buttons: [{ id: 'ok', label: 'Done', primary: true }] }); setTimeout(() => { try { ta.focus(); ta.select(); } catch (e) { /* ignore */ } }, 60); return; }
      catch (e) { /* fall through */ }
    }
  }

  async function share(o) {
    if (typeof o === 'string') o = { text: o };
    o = o || {};
    const text = String(o.text == null ? '' : o.text);
    const nav = globalThis.navigator;
    if (nav && typeof nav.share === 'function') {
      const tries = [];
      if (o.blob && typeof File === 'function') {
        try { tries.push({ text, files: [new File([o.blob], o.filename || 'postcard.png', { type: o.blob.type || 'image/png' })] }); } catch (e) { /* no File */ }
      }
      tries.push(o.title ? { title: o.title, text } : { text });
      for (const data of tries) {
        let allowed = true;
        try { if (typeof nav.canShare === 'function') allowed = nav.canShare(data); } catch (e) { allowed = !data.files; }
        if (!allowed) continue;
        try { await nav.share(data); return 'shared'; }
        catch (e) {
          if (e && e.name === 'AbortError') return 'failed'; // the player closed the share sheet
          // not allowed / no gesture: try the next way
        }
      }
    }
    if (await copy(text)) return 'copied';
    if (o.fallback !== false) selectableBox(text, o.title);
    return 'failed';
  }

  SS.share = { dailyText, dateLabel, clock, sealEmoji, postmarkCard, islandCard, share, copy, selectableBox, _copyFallback: copyFallback };
})(globalThis.SS = globalThis.SS || {});
