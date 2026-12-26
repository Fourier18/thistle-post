/* Letters: the letter code (binary v1 -> base64url), the safety filter, and letter links. OWNER: agent D.
   The codec and the filter are pure (they run under Node); makeLink/readLetterParam touch window only when called.

   Binary v1 layout (all integers big-endian):
     [0]      version = 1
     [1]      flags   bit0 = message made only of ready-made phrases; other bits reserved (ignored when read)
     [2..13]  decoration ids, 1 byte each: paper, envelope, liner, wax, emblem, stamp, then 6 reserved slots (0)
     [14..17] puzzle seed (uint32)
     [18..19] day: days since 2026-01-01 (uint16)
     [20]     signature length in bytes (0..24), then the UTF-8 signature
     [..]     message length in bytes (0..240), then the UTF-8 message
   Nothing may follow the message. Every cap is checked again when a code is read: an incoming letter is
   treated as written by a stranger. Longest code: 22 + 24 + 240 = 286 bytes = 382 characters. */
(function (SS) {
  'use strict';

  const VERSION = 1;
  const SIG_MAX = 24, MSG_MAX = 240, MAX_LINES = 8;
  const HEADER = 20;                       // bytes before the signature length
  const MAX_BYTES = HEADER + 1 + SIG_MAX + 1 + MSG_MAX;
  const MAX_CODE = Math.ceil(MAX_BYTES * 4 / 3);
  const KINDS = ['paper', 'envelope', 'liner', 'wax', 'emblem', 'stamp'];
  const MASK = '[link hidden]';

  // ---------- UTF-8 ----------
  const enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const decFatal = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: true }) : null;
  function utf8(str) {
    if (enc) return enc.encode(str);
    const s = unescape(encodeURIComponent(str)), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function fromUtf8(bytes) { // throws on invalid UTF-8
    if (decFatal) return decFatal.decode(bytes);
    let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }
  function byteLen(str) { return utf8(String(str == null ? '' : str)).length; }
  // Cut a string to at most max UTF-8 bytes without splitting a character (or a surrogate pair).
  function cutBytes(str, max) {
    str = String(str == null ? '' : str);
    if (byteLen(str) <= max) return str;
    let out = '', n = 0;
    for (const ch of str) {
      const b = byteLen(ch);
      if (n + b > max) break;
      out += ch; n += b;
    }
    return out;
  }

  // ---------- base64url ----------
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const B64I = {}; for (let i = 0; i < 64; i++) B64I[B64[i]] = i;
  function toB64url(bytes) {
    let out = '', i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64[n >> 18 & 63] + B64[n >> 12 & 63] + B64[n >> 6 & 63] + B64[n & 63];
    }
    const r = bytes.length - i;
    if (r === 1) { const n = bytes[i] << 16; out += B64[n >> 18 & 63] + B64[n >> 12 & 63]; }
    else if (r === 2) { const n = (bytes[i] << 16) | (bytes[i + 1] << 8); out += B64[n >> 18 & 63] + B64[n >> 12 & 63] + B64[n >> 6 & 63]; }
    return out;
  }
  function fromB64url(str) { // null if not strict base64url
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) return null;
    const full = Math.floor(str.length / 4), rem = str.length % 4;
    const out = new Uint8Array(full * 3 + (rem ? rem - 1 : 0));
    let o = 0, i = 0;
    for (let k = 0; k < full; k++, i += 4) {
      const n = (B64I[str[i]] << 18) | (B64I[str[i + 1]] << 12) | (B64I[str[i + 2]] << 6) | B64I[str[i + 3]];
      out[o++] = n >> 16 & 255; out[o++] = n >> 8 & 255; out[o++] = n & 255;
    }
    if (rem === 2) {
      const n = (B64I[str[i]] << 18) | (B64I[str[i + 1]] << 12);
      if (n & 0xFFFF) return null; // non-canonical tail bits
      out[o++] = n >> 16 & 255;
    } else if (rem === 3) {
      const n = (B64I[str[i]] << 18) | (B64I[str[i + 1]] << 12) | (B64I[str[i + 2]] << 6);
      if (n & 0xFF) return null;
      out[o++] = n >> 16 & 255; out[o++] = n >> 8 & 255;
    }
    return out;
  }

  // ---------- safety filter ----------
  // Removed outright: C0/C1 controls (except newline), bidi embeddings/overrides/isolates and marks,
  // zero-width and invisible fillers, soft hyphen, Unicode tag characters (hidden "ASCII smuggling"),
  // interlinear annotation marks and object replacement characters.
  const STRIP_RE = new RegExp('[' +
    '\\u0000-\\u0009\\u000B-\\u001F\\u007F-\\u009F' +            // controls (keeps \n)
    '\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180E' +
    '\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\u3164\\uFE00-\\uFE0E\\uFEFF\\uFFA0\\uFFF0-\\uFFFC' +
    ']|\\uDB40[\\uDC00-\\uDC7F]|\\uDB40[\\uDD00-\\uDDEF]', 'g');  // tags U+E0000-E007F, VS17-256
  const COMBINING_FLOOD = /(\p{M}{3})\p{M}+/gu;                    // "zalgo": keep at most 3 marks in a row
  const TLDS = 'com|net|org|info|biz|io|co|uk|us|ca|au|de|fr|es|it|nl|ru|cn|jp|in|br|me|ly|gg|tv|app|dev|xyz|site|online|' +
    'shop|store|top|club|link|click|live|life|fun|vip|win|bet|money|cash|pro|tk|ml|ga|cf|gq|cc|ws|to|sh|ai|so|gl|fm|am|' +
    'page|web|blog|news|email|chat|social|zone|world|today|website|space|tech|cloud|host|art|xxx|porn|sex|edu|gov|mil|int';
  const LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,62}[\\p{L}\\p{N}])?';
  const DOT = '(?:\\.|[ \\t]+\\.[ \\t]*)';
  const URL_RES = [
    /\b(?:[a-z][a-z0-9+.-]{1,15}):\/\/\S+/giu,                         // any scheme://
    /\b(?:javascript|data|mailto|tel|sms|whatsapp|tg|intent|market|file|blob|vbscript):\S+/giu,
    /\bwww\d{0,3}\s*\.\s*\S+/giu,                                     // www.anything
    // host.tld (a space is allowed before a dot, "site . com", but never only after one, so "home. In" is safe)
    new RegExp('\\b' + LABEL + '(?:' + DOT + LABEL + ')*' + DOT + '(?:' + TLDS + ')\\b(?:[/:?#]\\S*)?', 'giu'),
    new RegExp('\\b[\\p{L}\\p{N}-]+\\s*[\\[(]?\\s*dot\\s*[\\])]?\\s*(?:' + TLDS + ')\\b', 'giu'), // "site dot com"
    /\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/\S*)?/gu,                // IPv4
    /\b[\p{L}\p{N}-]+\.[\p{L}\p{N}-]+\/\S+/gu                         // dotted word with a path: bit.ly/x
  ];
  const EMAIL_RES = [
    /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu,
    new RegExp('[\\p{L}\\p{N}._%+-]+\\s*@\\s*[\\p{L}\\p{N}-]+(?:\\s*\\.\\s*[\\p{L}\\p{N}-]+)*\\s*\\.\\s*(?:' + TLDS + ')\\b', 'giu'),
    /[\p{L}\p{N}._%+-]+\s*[\[(]\s*at\s*[\])]\s*[\p{L}\p{N}-]+(?:\s*(?:\.|[\[(]\s*dot\s*[\])])\s*[\p{L}\p{N}-]+)+/giu
  ];
  // Seven or more digits with only separators between them (phone numbers, account numbers).
  const PHONE_RE = /(?:\+|\b00)?\(?\d(?:[ \t\u00A0().\-\/\u2010-\u2015]{0,3}\d){6,}\)?/gu;
  const DATE_RE = /^(?:\d{1,2}[./-]\d{1,2}[./-](?:\d{2}|\d{4})|\d{4}[./-]\d{1,2}[./-]\d{1,2})$/;   // 26/12/2026 stays

  function mask(text) {
    for (const re of EMAIL_RES) text = text.replace(re, MASK);
    for (const re of URL_RES) text = text.replace(re, m => (m === MASK ? m : MASK));
    text = text.replace(PHONE_RE, m => (DATE_RE.test(m.trim()) ? m : MASK));
    // merge runs like "[link hidden] [link hidden]" and masks glued to leftovers
    text = text.replace(/\[link hidden\](?:[\s.,/\-]*\[link hidden\])+/g, MASK);
    return text;
  }

  // kind 'sig' (one line, 24 bytes) or 'msg' (8 lines, 240 bytes). Safe for display through textContent.
  function sanitize(text, kind) {
    const isSig = kind === 'sig';
    let t = String(text == null ? '' : text);
    try { t = t.normalize('NFKC'); } catch (e) { /* old engine */ }   // folds full-width "ｗｗｗ．" and the like
    t = t.replace(/\r\n?|[\u2028\u2029\u0085\u000B\u000C]/g, '\n').replace(/\t/g, ' ');
    t = t.replace(STRIP_RE, '');
    t = t.replace(COMBINING_FLOOD, '$1');
    t = mask(t);
    if (isSig) {
      t = t.replace(/\s+/g, ' ').trim();
      return cutBytes(t, SIG_MAX).trim();
    }
    let lines = t.split('\n').map(l => l.replace(/[ \u00A0\u2000-\u200A\u3000]+/g, ' ').replace(/\s+$/, ''));
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const kept = [];
    for (const l of lines) { if (!l.trim() && kept.length && !kept[kept.length - 1].trim()) continue; kept.push(l); } // one blank line at most
    if (kept.length > MAX_LINES) kept.splice(MAX_LINES - 1, kept.length, kept.slice(MAX_LINES - 1).map(s => s.trim()).filter(Boolean).join(' '));
    return cutBytes(kept.join('\n'), MSG_MAX).replace(/\s+$/, '');
  }

  // Signatures that pose as the game or its people are refused. Case-insensitive, ignoring spaces,
  // punctuation and look-alike digits (Th1stle, $upport, 4dmin).
  const FOLD = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '$': 's', '@': 'a', '!': 'i', '|': 'l', '+': 't' };
  function fold(s) {
    let t = String(s == null ? '' : s);
    try { t = t.normalize('NFKD').replace(/\p{M}/gu, ''); } catch (e) { /* ignore */ }
    t = t.toLowerCase().replace(/[01345789$@!|+]/g, c => FOLD[c] || c);
    return t;
  }
  const WORDS = ['thistle', 'ivy', 'team', 'support', 'official', 'admin', 'administrator', 'postmaster', 'moderator', 'staff', 'mod'];
  const CONTAINS = ['thistle', 'official', 'support', 'admin', 'postmaster', 'moderator', 'helpdesk', 'customerservice'];
  function isReservedSig(sig) {
    const f = fold(sig);
    const squash = f.replace(/[^\p{L}\p{N}]/gu, '');
    if (!squash) return false;
    const words = f.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const extra = [SS.TITLE, SS.TITLE && String(SS.TITLE).replace(/&/g, ' and '), SS.COURIER].filter(Boolean).map(x => fold(x).replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
    for (const x of extra) if (squash.indexOf(x) >= 0) return true;
    for (const w of words) if (WORDS.indexOf(w) >= 0) return true;
    for (const c of CONTAINS) if (squash.indexOf(c) >= 0) return true;
    return false;
  }

  // ---------- codec ----------
  function clampInt(v, lo, hi, dflt) { v = Math.floor(Number(v)); if (!isFinite(v)) v = dflt; return v < lo ? lo : v > hi ? hi : v; }

  // letter = {flags, deco:{paper,...}, seed, day, sig, msg} -> code string. Text is sanitised and cut to its caps.
  // Throws Error('reserved-signature') when the signature poses as the game.
  function encode(letter) {
    letter = letter || {};
    const sig = sanitize(letter.sig, 'sig'), msg = sanitize(letter.msg, 'msg');
    if (isReservedSig(sig)) { const e = new Error('reserved-signature'); e.code = 'reserved-signature'; throw e; }
    const sb = utf8(sig), mb = utf8(msg);
    const bytes = new Uint8Array(HEADER + 2 + sb.length + mb.length);
    bytes[0] = VERSION;
    bytes[1] = clampInt(letter.flags, 0, 255, 0);
    const deco = letter.deco || {};
    const ST = SS.stationery;
    KINDS.forEach((k, i) => {
      let id = clampInt(deco[k], 0, 255, 0);
      if (ST) { const e = ST.get(id); if (!e || e.kind !== k) id = 0; }
      bytes[2 + i] = id;
    });
    const seed = clampInt(letter.seed, 0, 0xFFFFFFFF, 0) >>> 0;
    bytes[14] = seed >>> 24 & 255; bytes[15] = seed >>> 16 & 255; bytes[16] = seed >>> 8 & 255; bytes[17] = seed & 255;
    const day = clampInt(letter.day, 0, 0xFFFF, 0);
    bytes[18] = day >> 8; bytes[19] = day & 255;
    bytes[20] = sb.length; bytes.set(sb, 21);
    bytes[21 + sb.length] = mb.length; bytes.set(mb, 22 + sb.length);
    return toB64url(bytes);
  }

  // code -> letter or null (unknown version, broken, oversized, invalid text, reserved signature).
  function decode(code) {
    if (typeof code !== 'string') return null;
    code = code.trim();
    if (code.length < 30 || code.length > MAX_CODE) return null;
    const b = fromB64url(code);
    if (!b || b.length < HEADER + 2 || b.length > MAX_BYTES) return null;
    if (b[0] !== VERSION) return null;
    const sl = b[20];
    if (sl > SIG_MAX || 21 + sl >= b.length) return null;
    const ml = b[21 + sl];
    if (ml > MSG_MAX || 22 + sl + ml !== b.length) return null;
    let sigRaw, msgRaw;
    try { sigRaw = fromUtf8(b.subarray(21, 21 + sl)); msgRaw = fromUtf8(b.subarray(22 + sl, 22 + sl + ml)); }
    catch (e) { return null; }
    const sig = sanitize(sigRaw, 'sig'), msg = sanitize(msgRaw, 'msg');
    if (isReservedSig(sigRaw) || isReservedSig(sig)) return null;
    const ids = {};
    KINDS.forEach((k, i) => { ids[k] = b[2 + i]; });
    const deco = SS.stationery ? SS.stationery.cleanIds(ids) : ids; // unknown ids fall back to plain ones
    return {
      v: b[0], flags: b[1], deco,
      seed: ((b[14] << 24) | (b[15] << 16) | (b[16] << 8) | b[17]) >>> 0,
      day: (b[18] << 8) | b[19],
      sig, msg, code
    };
  }

  // Pull a code out of pasted text: a whole link, "#letter=...", or the code alone.
  function extractCode(text) {
    const t = String(text == null ? '' : text);
    const m = /[#?&]letter=([A-Za-z0-9_-]{30,})/.exec(t);
    if (m) return m[1];
    let best = '';
    const re = /[A-Za-z0-9_-]{30,}/g; let r;
    while ((r = re.exec(t))) if (r[0].length > best.length) best = r[0];
    return best || null;
  }

  // ---------- links ----------
  // A link to a letter: the portal's own link tool on a portal, else the game's own page + '#letter=',
  // else null (private build: the player shares the code itself). Always resolves, never throws.
  async function makeLink(code) {
    const g = globalThis;
    try {
      if (g.PokiSDK && typeof g.PokiSDK.shareableURL === 'function') {
        const u = await g.PokiSDK.shareableURL({ letter: code });
        if (typeof u === 'string' && u) return u;
      }
    } catch (e) { /* fall through */ }
    try {
      const cg = g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.game;
      if (cg && typeof cg.inviteLink === 'function') {
        const u = await cg.inviteLink({ letter: code });
        if (typeof u === 'string' && u) return u;
      }
    } catch (e) { /* fall through */ }
    if (SS.PUBLIC_URL) return String(SS.PUBLIC_URL).replace(/#.*$/, '') + '#letter=' + code;
    return null;
  }

  // The letter code this page was opened with, or null: portal parameter first, then '#letter=' in the address.
  function readLetterParam() {
    const g = globalThis;
    const ok = c => (typeof c === 'string' && /^[A-Za-z0-9_-]{30,400}$/.test(c) ? c : null);
    try { if (g.PokiSDK && typeof g.PokiSDK.getURLParam === 'function') { const c = ok(g.PokiSDK.getURLParam('letter')); if (c) return c; } } catch (e) { /* ignore */ }
    try {
      const cg = g.CrazyGames && g.CrazyGames.SDK && g.CrazyGames.SDK.game;
      if (cg && typeof cg.getInviteParam === 'function') { const c = ok(cg.getInviteParam('letter')); if (c) return c; }
    } catch (e) { /* ignore */ }
    try {
      const h = g.location && g.location.hash;
      if (h) { const m = /(?:^#|&)letter=([A-Za-z0-9_-]+)/.exec(h); if (m) return ok(m[1]); }
    } catch (e) { /* ignore */ }
    return null;
  }

  // Once a letter from the address has been opened, take '#letter=' out of the address (history.replaceState, no reload)
  // so a reload or a bookmark doesn't open it again. Returns true when it removed one. Never throws.
  function clearLetterParam() {
    const g = globalThis;
    try {
      const loc = g.location, h = loc && loc.hash;
      if (!h || !/(?:^#|&)letter=/.test(h)) return false;
      const rest = h.replace(/^#/, '').split('&').filter(p => p && !/^letter=/.test(p)).join('&');
      const url = (loc.pathname || '') + (loc.search || '') + (rest ? '#' + rest : '');
      if (g.history && typeof g.history.replaceState === 'function') { g.history.replaceState(g.history.state, '', url || '.'); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }

  // A fresh puzzle seed for a new letter.
  function newSeed() {
    try { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0]; }
    catch (e) { return Math.floor(Math.random() * 0xFFFFFFFF) >>> 0; }
  }

  // 'day' number -> Date (local), and a short label like '26 Dec 2026'.
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayLabel(day) {
    const d = new Date(Date.UTC(2026, 0, 1) + clampInt(day, 0, 0xFFFF, 0) * 86400000);
    return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  SS.letters = {
    VERSION, SIG_MAX, MSG_MAX, MAX_LINES, MAX_BYTES, MAX_CODE, MASK,
    encode, decode, sanitize, isReservedSig, byteLen, cutBytes, extractCode,
    makeLink, readLetterParam, clearLetterParam, newSeed, dayLabel,
    SAFETY_LINE: 'Written by whoever sent you this link. Anyone with the link can read it.',
    _b64: { toB64url, fromB64url }
  };
})(globalThis.SS = globalThis.SS || {});
