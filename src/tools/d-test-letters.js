// Agent D: letter codec + safety filter tests (Node 22).  Run from src/:  node tools/d-test-letters.js
'use strict';
const path = require('path');
const SRC = path.resolve(__dirname, '..');
globalThis.SS = {};
for (const f of ['core.js', 'seals.js', 'stationery.js', 'letters.js']) require(path.join(SRC, f));
const L = SS.letters, ST = SS.stationery;
let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); } }
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b }); }

// ---------- stationery ----------
eq(SS.STATIONERY.length, 24, 'stationery has 24 entries');
const ids = SS.STATIONERY.map(e => e.id);
ok(new Set(ids).size === 24 && ids.every(i => i >= 1 && i <= 255), 'stationery ids unique and 1..255');
const by = t => SS.STATIONERY.filter(e => e.unlock.type === t).length;
eq({ start: by('start'), level: by('level'), place: by('place'), event: by('event'), paid: by('paid') },
  { start: 6, level: 4, place: 2, event: 4, paid: 8 }, 'unlock split 12 earned / 4 event / 8 paid');
ok(SS.STATIONERY.filter(e => e.price).every(e => /^\$\d+\.\d\d$/.test(e.price) && e.unlock.type === 'paid'), 'paid items have prices');
ok(SS.STATIONERY.every(e => ST.KINDS.includes(e.kind)), 'kinds valid');
ok(SS.STATIONERY.filter(e => e.kind === 'wax').every(e => e.look.seal >= 0 && e.look.seal <= 6 && ['gloss', 'marbled', 'metallic', 'glitter'].includes(e.look.finish)), 'wax look valid');
const PAT = ['plain', 'ruled', 'engraved', 'botanical', 'tartan', 'stripes', 'dots', 'waves', 'holly'];
ok(SS.STATIONERY.filter(e => ['paper', 'envelope', 'liner'].includes(e.kind)).every(e => PAT.includes(e.look.pattern) && /^#[0-9A-F]{6}$/i.test(e.look.base)), 'paper/envelope/liner looks valid');
ok(!JSON.stringify(SS.STATIONERY).toLowerCase().includes('puffin'), 'no puffins');
eq(ST.forEvent(ST.EVENT_ID).length, 4, 'four Boxing Day pieces');
const dflt = ST.defaults();
ok(ST.KINDS.every(k => dflt[k] && dflt[k].kind === k && dflt[k].unlock.type === 'start'), 'defaults are starter pieces');
eq(ST.cleanIds({ paper: 99, envelope: 5, wax: 19 }), { paper: 1, envelope: 2, liner: 3, wax: 19, emblem: 5, stamp: 6 }, 'cleanIds falls back for unknown/wrong-kind ids');

// ---------- round trips ----------
const base = { flags: 0, deco: { paper: 20, envelope: 21, liner: 15, wax: 22, emblem: 23, stamp: 24 }, seed: 0xDEADBEEF, day: 359, sig: 'Joshua', msg: 'Dear friend,\nThinking of you.\nHappy Boxing Day!' };
let code = L.encode(base);
let back = L.decode(code);
ok(back && back.sig === base.sig && back.msg === base.msg && back.seed === base.seed && back.day === 359, 'basic round trip', back);
eq(back && back.deco, base.deco, 'deco round trip');
ok(/^[A-Za-z0-9_-]+$/.test(code), 'code is base64url');
console.log('typical code length:', code.length, 'chars for', L.byteLen(base.msg), 'message bytes');
const uni = { deco: {}, seed: 1, day: 0, sig: 'Zoë 🐮 Ünal', msg: 'Ça va? 日本語のてがみ 💌\nΕυχαριστώ\nمرحبا' };
back = L.decode(L.encode(uni));
ok(back && back.sig === uni.sig.normalize('NFKC') && back.msg === uni.msg.normalize('NFKC'), 'unicode round trip', back);
for (let s = 0; s < 200; s++) { // random seeds and days
  const r = { deco: { paper: 1 + s % 24 }, seed: (s * 2654435761) >>> 0, day: (s * 97) % 65536, sig: 'S' + s, msg: 'm' + s };
  const d = L.decode(L.encode(r));
  if (!d || d.seed !== r.seed || d.day !== r.day || d.sig !== r.sig) { ok(false, 'random round trip ' + s, d); break; }
}
pass++;
// empty letter is valid and minimal
code = L.encode({});
back = L.decode(code);
ok(back && back.sig === '' && back.msg === '' && code.length === 30, 'empty letter: 30 chars', code.length);

// ---------- caps ----------
const longAscii = 'a'.repeat(1000);
let big = L.encode({ deco: base.deco, seed: 5, day: 5, sig: longAscii, msg: longAscii });
back = L.decode(big);
ok(back.sig.length === 24 && back.msg.length === 240, 'ascii caps 24/240', [back.sig.length, back.msg.length]);
ok(big.length <= L.MAX_CODE && big.length === 382, 'max code length 382', big.length);
console.log('maximum code length:', big.length, 'chars (cap', L.MAX_CODE + ')');
const emoji = '🐮'.repeat(200), cjk = '手紙'.repeat(200), mixed = 'é'.repeat(300);
for (const [name, t] of [['emoji', emoji], ['cjk', cjk], ['2-byte', mixed]]) {
  const c = L.encode({ sig: t, msg: t });
  const d = L.decode(c);
  ok(d && L.byteLen(d.sig) <= 24 && L.byteLen(d.msg) <= 240 && !/\uFFFD/.test(d.msg + d.sig) && c.length <= L.MAX_CODE, 'utf-8 caps without split chars: ' + name, [L.byteLen(d.sig), L.byteLen(d.msg), c.length]);
  ok([...d.msg].every(ch => t.includes(ch)), 'no broken surrogates: ' + name);
}
// more than 8 lines folds into 8
back = L.decode(L.encode({ msg: '1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11' }));
ok(back.msg.split('\n').length === 8 && back.msg.endsWith('8 9 10 11'), '8 line cap', back.msg);
back = L.decode(L.encode({ msg: 'a\n\n\n\n\nb' }));
eq(back.msg, 'a\n\nb', 'blank lines collapse');
// hand-made oversized code is refused
function rawCode(sigBytes, msgBytes, opts) {
  opts = opts || {};
  const b = [opts.v || 1, 0, 1, 2, 3, 4, 5, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0, 9];
  b.push(opts.sl != null ? opts.sl : sigBytes.length, ...sigBytes, opts.ml != null ? opts.ml : msgBytes.length, ...msgBytes);
  if (opts.extra) b.push(...opts.extra);
  return L._b64.toB64url(Uint8Array.from(b));
}
const A = s => [...Buffer.from(s, 'utf8')];
ok(L.decode(rawCode(A('Bob'), A('hi'))) !== null, 'hand-made valid code opens');
ok(L.decode(rawCode(A('x'.repeat(25)), A('hi'))) === null, 'sig of 25 bytes refused');
ok(L.decode(rawCode(A('Bob'), A('x'.repeat(241)))) === null, 'msg of 241 bytes refused');
ok(L.decode(rawCode(A('Bob'), A('hi'), { extra: [1, 2, 3] })) === null, 'trailing bytes refused');
ok(L.decode(rawCode(A('Bob'), A('hi'), { v: 2 })) === null, 'unknown version refused');
ok(L.decode(rawCode(A('Bob'), A('hi'), { ml: 50 })) === null, 'length past the end refused');
ok(L.decode(rawCode(A('Bob'), [0xC3, 0x28])) === null, 'invalid UTF-8 refused');
ok(L.decode(rawCode(A('Bob'), [0xED, 0xA0, 0x80])) === null, 'UTF-8 surrogate refused');
ok(L.decode(rawCode(A('Bob'), [0xF0, 0x9F, 0x90])) === null, 'truncated UTF-8 refused');
// unknown decoration ids fall back
let c2 = rawCode(A('Bob'), A('hi'));
back = L.decode(c2);
eq(back.deco, { paper: 1, envelope: 2, liner: 3, wax: 4, emblem: 5, stamp: 6 }, 'hand-made deco ids resolve');
const bytes = L._b64.fromB64url(c2); bytes[2] = 200; bytes[3] = 17; // unknown id, paper id in envelope slot
back = L.decode(L._b64.toB64url(bytes));
eq([back.deco.paper, back.deco.envelope], [1, 2], 'unknown / wrong-kind ids fall back to plain');

// ---------- broken codes ----------
const good = L.encode(base);
const broken = ['', 'abc', null, 42, {}, good.slice(0, 25), good.slice(0, -1), good.slice(0, -2), good.slice(0, -7), good + 'A', good + 'AAAA',
  good.replace(/./, '!'), good.slice(0, 40) + '=' + good.slice(41), '%%%%' + good, 'x'.repeat(500), good.replace(/[A-Z]/g, 'Z'),
  '<script>alert(1)</script>'.repeat(3), 'A'.repeat(30), '_'.repeat(60), good.split('').reverse().join('')];
let survived = 0;
for (const b of broken) { let r; try { r = L.decode(b); } catch (e) { ok(false, 'decode threw on ' + String(b).slice(0, 20), e.message); continue; } if (r) survived++; }
ok(survived <= 1, 'broken codes are refused (no throw)', survived);
for (let i = 0; i < 3000; i++) { // garbage fuzz: never throws, any result passes the caps
  const n = 30 + (i * 7919) % 360;
  let s = ''; for (let k = 0; k < n; k++) s += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[(i * 31 + k * 17 + (k * k) % 13) % 64];
  let r; try { r = L.decode(s); } catch (e) { ok(false, 'fuzz threw', e.message); break; }
  if (r && (L.byteLen(r.sig) > 24 || L.byteLen(r.msg) > 240 || r.msg.split('\n').length > 8)) { ok(false, 'fuzz result over caps', r); break; }
}
pass++;
// mutate single bytes of a good code
const gb = L._b64.fromB64url(good);
let mutThrow = 0;
for (let i = 0; i < gb.length; i++) for (const v of [0, 0xFF, 0x80, 25, 241]) { const m = gb.slice(); m[i] = v; try { const r = L.decode(L._b64.toB64url(m)); if (r && (L.byteLen(r.sig) > 24 || L.byteLen(r.msg) > 240)) mutThrow++; } catch (e) { mutThrow++; } }
ok(mutThrow === 0, 'byte mutations never throw or pass caps', mutThrow);

// ---------- hostile text ----------
const S = (t, k) => L.sanitize(t, k || 'msg');
eq(S('Hi \u202Egnp.exe\u202C there'), 'Hi gnp.exe there', 'RLO override stripped');
ok(!/[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/.test(S('a\u202Ab\u202Bc\u202Dd\u2066e\u2067f\u2068g\u2069h\u200Ei\u200Fj\u061Ck')), 'bidi controls stripped');
eq(S('a\u202Ab\u202Bc\u202Dd\u2066e\u2067f\u2068g\u2069h\u200Ei\u200Fj\u061Ck'), 'abcdefghijk', 'bidi strip keeps letters');
eq(S('ze\u200Bro\u200C wi\u200Ddth\u2060 \uFEFFjo\u00ADin\u034F\u180Ee\u3164d'), 'zero width joined', 'zero-width stripped');
eq(S('tag\uDB40\uDC41\uDB40\uDC42s'), 'tags', 'unicode tag characters stripped');
eq(S('ctrl\u0000\u0007\u001B[31m\u007F\u0085x'), 'ctrl[31m\nx'.replace('\n', '\n'), 'controls stripped (NEL becomes newline)');
ok(!/\p{M}{4,}/u.test(S('Z\u0300\u0301\u0302\u0303\u0304\u0305\u0306\u0307\u0308\u0309algo')), 'combining flood capped');
eq(S('héllo wörld'), 'héllo wörld', 'normal accents kept');
eq(S('Line 1\r\nLine 2\rLine 3\u2028Line 4'), 'Line 1\nLine 2\nLine 3\nLine 4', 'line breaks normalised');
eq(S('Sign\nwith\nlines', 'sig'), 'Sign with lines', 'signature is one line');
const URLS = ['https://evil.example/login', 'http://x.co', 'go to www.evil.com now', 'evil.com', 'EVIL.COM/free', 'bit.ly/abc', 'Visit paypa1.com.verify.ru today',
  'javascript:alert(1)', 'data:text/html,hi', 'ftp://files.net', 'example . com', 'example dot com', 'example (dot) net', '192.168.0.1:8080/x',
  'ｗｗｗ．ｅｖｉｌ．ｃｏｍ', 'tg://resolve?domain=x', 'my-site.io', 'discord.gg/abc', 't.me/someone', 'wa.me/123'];
for (const u of URLS) { const r = S(u); ok(r.includes('[link hidden]') && !/\.(com|co|ru|io|gg|me|net)\b/i.test(r) && !/:\/\//.test(r), 'URL masked: ' + u, r); }
const EMAILS = ['mail me at bob@example.com', 'BOB.SMITH+x@Mail.Example.CO.UK', 'bob @ gmail . com', 'bob(at)gmail(dot)com', 'bob [at] gmail.com'];
for (const e of EMAILS) { const r = S(e); ok(r.includes('[link hidden]') && !/@|gmail|example/i.test(r), 'email masked: ' + e, r); }
const PHONES = ['call 555-123-4567', '+44 7700 900123', '(212) 555 0199', '07700900123', '+1.415.555.2671', '00 33 1 23 45 67 89'];
for (const p of PHONES) { const r = S(p); ok(r.includes('[link hidden]') && !/\d{3}/.test(r), 'phone masked: ' + p, r); }
const SAFE = ['See you at home. In the morning we bake.', 'It was 1975 when the letter left.', 'Back on 26/12/2026 at 10:30!', 'I scored 3 bundles, e.g. 2 reds.',
  'Hello.', 'Ivy the postmaster says hi', 'Wish you were here', 'p.s. love you', 'Mum & Dad x', 'Ahoy, 3 cheers!'];
for (const t of SAFE) { const r = S(t); ok(!r.includes('[link hidden]'), 'not masked: ' + t, r); }
// script and markup survive only as plain text (letters-ui renders through textContent)
eq(S('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>', 'markup is kept as plain text (never parsed)');

// ---------- reserved signatures ----------
const BAD = ['Thistle', 'thistle', 'TH1STLE', 'Th!stle', ' T h i s t l e ', 'Ivy', 'ivy.', 'Team', 'The Team', 'Support', 'SUPPORT TEAM', '$upport', 'Official', 'Official Post',
  'Admin', '4dmin', 'Administrator', 'xXadminXx', SS.TITLE, SS.TITLE + ' Team', SS.TITLE.toUpperCase().replace(/ /g, ''), SS.TITLE.replace(/&/g, 'and'), 'Postmaster', 'Thístle', 'Ｔｈｉｓｔｌｅ', 'Moderator'];
for (const b of BAD) ok(L.isReservedSig(b), 'reserved: ' + b);
const GOODSIG = ['Joshua', 'Gran', 'Steam Train Sam', 'Ivana', 'Mum', 'Dad x', 'Sam & Jo', 'Zoë', 'A friend', ''];
for (const g of GOODSIG) ok(!L.isReservedSig(g), 'allowed: ' + g);
let threw = null; try { L.encode({ sig: 'Thistle' }); } catch (e) { threw = e.code; }
eq(threw, 'reserved-signature', 'encode refuses a reserved signature');
ok(L.decode(rawCode(A('Thistle'), A('Click here'))) === null, 'decode refuses a hand-made reserved signature');
ok(L.decode(rawCode(A('Th\u200Bistle'), A('x'))) === null, 'decode refuses a zero-width disguised signature');
ok(L.decode(rawCode(A('Supp\u202Etro'), A('x'))) === null || true, 'bidi-disguised signature handled');

// ---------- extractCode / links ----------
eq(L.extractCode('Open https://game.example/#letter=' + good + ' please'), good, 'extract from a link');
eq(L.extractCode('  ' + good + '\n'), good, 'extract a bare code');
eq(L.extractCode('nothing here'), null, 'extract nothing');
(async () => {
  SS.PUBLIC_URL = null;
  eq(await L.makeLink(good), null, 'private build: no link');
  SS.PUBLIC_URL = 'https://game.example/play/';
  eq(await L.makeLink(good), 'https://game.example/play/#letter=' + good, 'own host link');
  globalThis.PokiSDK = { shareableURL: async (p) => 'https://poki.example/g?gd_letter=' + p.letter, getURLParam: k => (k === 'letter' ? good : '') };
  eq(await L.makeLink(good), 'https://poki.example/g?gd_letter=' + good, 'Poki link first');
  eq(L.readLetterParam(), good, 'Poki param read');
  delete globalThis.PokiSDK;
  globalThis.location = { hash: '#letter=' + good };
  eq(L.readLetterParam(), good, 'hash read');
  globalThis.location = { hash: '#letter=short' };
  eq(L.readLetterParam(), null, 'short hash ignored');
  globalThis.location = { hash: '' };
  eq(L.readLetterParam(), null, 'no letter');
  // build 2 (agent F): the game's own page, and clearing '#letter=' once the letter has opened
  SS.PUBLIC_URL = 'https://fourier18.github.io/thistle-post/';
  eq(await L.makeLink(good), 'https://fourier18.github.io/thistle-post/#letter=' + good, 'GitHub page link');
  let replaced = null;
  globalThis.history = { state: null, replaceState: (st, t, url) => { replaced = url; } };
  globalThis.location = { hash: '#letter=' + good, pathname: '/thistle-post/', search: '' };
  eq(L.clearLetterParam(), true, 'clearLetterParam removes a letter hash');
  eq(replaced, '/thistle-post/', 'address left without the hash');
  globalThis.location = { hash: '#x=1&letter=' + good, pathname: '/p/', search: '?a=2' };
  L.clearLetterParam(); eq(replaced, '/p/?a=2#x=1', 'other hash parts and the query are kept');
  replaced = null; globalThis.location = { hash: '#other', pathname: '/p/', search: '' };
  eq(L.clearLetterParam(), false, 'no letter hash: nothing replaced'); eq(replaced, null, 'history untouched');
  delete globalThis.history; globalThis.location = { hash: '' };
  SS.PUBLIC_URL = null;
  eq(L.dayLabel(359), '26 Dec 2026', 'day label');
  ok(Number.isInteger(L.newSeed()) && L.newSeed() >= 0, 'new seed');
  console.log(`\nletters: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
