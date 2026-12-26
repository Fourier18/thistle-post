// Agent F (build 2): the welcome page, letter links and the first-visit fix, in headless Chrome at 360x640 and 412x915.
// Run (from src/):  node tools/build.js && cp tools/f-e2e.mjs /home/user/testenv/ && node /home/user/testenv/f-e2e.mjs
// env: PAGE=file:///.../dist/index.html (default)  SIZES=360x640,412x915
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const SRC = '/mnt/project-files/sealed-sorted/src/';
const PAGE = process.env.PAGE || 'file://' + SRC + 'dist/index.html';
const OUT = SRC + 'tools/f-shots/';
const SIZES = (process.env.SIZES || '360x640,412x915').split(',').map(s => s.split('x').map(Number));
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true, protocolTimeout: 120000 });

// a real letter code (decorations 1..6, signed Gran)
global.SS = {};
const req = (await import('module')).createRequire(import.meta.url);
req(SRC + 'core.js'); req(SRC + 'stationery.js'); req(SRC + 'letters.js');
const CODE = SS.letters.encode({ flags: 0, deco: { paper: 1, envelope: 2, liner: 3, wax: 4, emblem: 5, stamp: 6 }, seed: 12345, day: 359, sig: 'Gran', msg: 'Happy Boxing Day, love!\nCome for tea soon.' });

let checks = 0, fails = 0;
const ok = (c, name, extra) => { checks++; if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !c ? ' ' + JSON.stringify(extra).slice(0, 500) : '')); };

// No text may spill out of its control, nothing off screen, touch targets >= 44 px, text >= 15 px (the version line may be small).
function spillCheck() {
  const out = [];
  const root = document.getElementById('ui');
  const vis = e => { for (let a = e; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; } return true; };
  const name = e => (e.dataset && e.dataset.id ? '[' + e.dataset.id + ']' : '') + e.tagName.toLowerCase() + '.' + String(e.className.baseVal != null ? e.className.baseVal : e.className).split(' ').join('.');
  for (const e of root.querySelectorAll('.welcome .btn, .welcome .btn-label, .welcome .btn-sub, .wl-line, .wl-ribbon-text, .wl-bubble-text, .wl-tip, .wl-load-text, .wl-version')) {
    if (!vis(e) || !e.getBoundingClientRect().width) continue;
    if (e.scrollWidth > e.clientWidth + 1) out.push({ kind: 'scroll-x', el: name(e), text: e.textContent.trim().slice(0, 40), d: e.scrollWidth - e.clientWidth });
    if (e.scrollHeight > e.clientHeight + 1 && !e.matches('.wl-bubble-text')) out.push({ kind: 'scroll-y', el: name(e), text: e.textContent.trim().slice(0, 40) });
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push({ kind: 'off-screen', el: name(e) });
    const b = e.closest('.btn');
    if (b && b !== e) { const br = b.getBoundingClientRect(); if (r.left < br.left - 1 || r.right > br.right + 1 || r.top < br.top - 1 || r.bottom > br.bottom + 1) out.push({ kind: 'outside-button', el: name(e), text: e.textContent.trim().slice(0, 30) }); }
    if (e.matches('.btn') && (r.height < 43.5 || r.width < 43.5)) out.push({ kind: 'small-target', el: name(e), d: [Math.round(r.width), Math.round(r.height)] });
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < 14.5 && !e.matches('.wl-version')) out.push({ kind: 'tiny-text', el: name(e), d: fs });
  }
  // every word on one line (no word broken), every text run inside the welcome page's own boxes
  const bub = document.querySelector('.wl-bubble');
  if (bub && vis(bub)) { const t = bub.querySelector('.wl-bubble-text'), br = bub.getBoundingClientRect(), tr = t.getBoundingClientRect(); if (tr.right > br.right + 1 || tr.left < br.left - 1 || tr.bottom > br.bottom + 1) out.push({ kind: 'bubble-text-out' }); if (br.right > innerWidth + 1 || br.left < -1) out.push({ kind: 'bubble-off-screen' }); }
  const tw = document.createTreeWalker(root.querySelector('.welcome') || root, NodeFilter.SHOW_TEXT); let n;
  while ((n = tw.nextNode())) {
    if (!n.nodeValue.trim() || !vis(n.parentElement)) continue;
    const re = /\S+/g; let m;
    while ((m = re.exec(n.nodeValue))) {
      if (m[0].length < 2) continue;
      const wr = document.createRange(); wr.setStart(n, m.index); wr.setEnd(n, m.index + m[0].length);
      const tops = new Set([...wr.getClientRects()].filter(q => q.width > 0.5).map(q => Math.round(q.top)));
      if (tops.size > 1) out.push({ kind: 'word-broken', text: m[0] });
    }
  }
  return out;
}
const st = (pg) => pg.evaluate(() => ({
  screen: SS.ui._screen(), welcome: !!document.querySelector('.welcome'), game: SS.ui._game() && { id: SS.ui._game().def.id, mode: SS.ui._game().mode, hand: SS.ui._game().hand },
  firstRun: SS.meta.get().firstRun, ids: [...document.querySelectorAll('#ui [data-id]')].filter(b => b.offsetParent || getComputedStyle(b).position === 'fixed').map(b => b.dataset.id),
  ssl: !!document.querySelector('#ssl.open'), barsOff: document.getElementById('top-bar').classList.contains('off'), hash: location.hash
}));
async function clickId(pg, id) {
  const r = await pg.evaluate(i => { const e = document.querySelector('#ssl.open [data-id="' + i + '"], #ui [data-id="' + i + '"]'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, id);
  if (!r) return false;
  await pg.mouse.click(r.x, r.y);
  return true;
}
async function newPage(W, H, ctxt, opts) {
  const pg = await (ctxt || browser).newPage();
  pg.errs = [];
  pg.on('pageerror', e => pg.errs.push('pageerror: ' + e.message));
  pg.on('console', m => { if (m.type() === 'error') pg.errs.push('console: ' + m.text()); });
  await pg.setViewport({ width: W, height: H, deviceScaleFactor: 2, isMobile: true, hasTouch: false });
  if (opts && opts.fakeArt) await pg.evaluateOnNewDocument(fakeArt);
  return pg;
}
// A stand-in art pack: three pictures that "load" over ~1.2 s with real progress, then the title scene and Thistle exist.
function fakeArt() {
  const S = globalThis.SS = globalThis.SS || {};
  let real;
  Object.defineProperty(S, 'art', {
    configurable: true,
    get() { return real; },
    set(v) {
      const pics = {}; let done = false, started = null;
      const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
      real = Object.assign({}, v, {
        names: () => ['title-scene', 'thistle', 'gull'],
        ready: () => done,
        img: (n) => (done ? pics[n] || null : null),
        load(onProgress) {
          if (started) return started;
          window.__artProgress = [];
          started = new Promise(res => {
            let k = 0;
            const tick = () => {
              k++; window.__artProgress.push(k / 3); if (onProgress) onProgress(k / 3);
              if (k < 3) setTimeout(tick, 450);
              else {
                pics['title-scene'] = mk(600, 1000, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2EC4FF'); g.addColorStop(0.55, '#8FE6FF'); g.addColorStop(0.56, '#00B8D4'); g.addColorStop(1, '#0067A8'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#19C26B'; x.beginPath(); x.ellipse(w * 0.6, h * 0.62, w * 0.4, h * 0.08, 0, 0, 7); x.fill(); x.fillStyle = '#FFFFFF'; x.font = 'bold 40px sans-serif'; x.fillText('FAKE SCENE', 150, 200); });
                pics.thistle = mk(400, 300, (x) => { x.fillStyle = '#E8642A'; x.beginPath(); x.ellipse(200, 170, 160, 110, 0, 0, 7); x.fill(); x.fillStyle = '#0B1D4D'; x.font = 'bold 36px sans-serif'; x.fillText('FAKE THISTLE', 80, 180); });
                done = true; res(); if (S.bus) S.bus.emit('artReady', {});
              }
            };
            setTimeout(tick, 450);
          });
          return started;
        }
      });
    }
  });
}

for (const [W, H] of SIZES) {
  const tag = W + 'x' + H;
  console.log('== ' + tag);
  const ctxt = await browser.createBrowserContext();
  const pg = await newPage(W, H, ctxt);
  await pg.goto(PAGE, { waitUntil: 'networkidle0', timeout: 60000 });
  await pg.evaluate(() => document.fonts && document.fonts.ready);
  await sleep(900);
  const shot = async (n) => { await sleep(200); await pg.screenshot({ path: OUT + 'f-' + tag + '-' + n + '.png' }); };
  const spill = async (n) => { const s = await pg.evaluate(spillCheck); ok(!s.length, tag + ' no text spills: ' + n, s); };

  // 1. a first launch opens on the welcome page, never in a level
  let s = await st(pg);
  const title = await pg.evaluate(() => ({ aria: document.querySelector('.wl-title').getAttribute('aria-label'), lines: [...document.querySelectorAll('.wl-face')].map(e => e.textContent).join(' ') }));
  ok(s.screen === 'welcome' && s.welcome && !s.game && s.barsOff, tag + ' first launch shows the welcome page, no level', s);
  ok(title.aria === await pg.evaluate(() => SS.TITLE) && title.lines === title.aria, tag + ' the logo shows SS.TITLE', title);
  ok(['welcome-start', 'welcome-daily', 'welcome-desk', 'welcome-letterbox', 'welcome-settings'].every(i => s.ids.includes(i)), tag + ' Start + Daily Postmark, Writing Desk, Letterbox, Settings', s.ids);
  const lab = await pg.evaluate(() => [...document.querySelectorAll('.welcome .btn-label')].map(e => e.textContent));
  ok(lab[0] === 'Start' && lab.includes('Daily Postmark') && lab.includes('Writing Desk') && lab.includes('Letterbox') && lab.includes('Settings'), tag + ' every control labelled', lab);
  const ver = await pg.evaluate(() => document.querySelector('.wl-version').textContent);
  ok(/0\.2\.0/.test(ver), tag + ' version line', ver);
  const loadDone = await pg.evaluate(() => SS.ui._art());
  ok(loadDone.done, tag + ' art load finished (empty pack resolves at once)', loadDone);
  await shot('01-welcome-first');
  await spill('welcome first launch');

  // 2. Start -> level 1 with the hand
  ok(await clickId(pg, 'welcome-start'), tag + ' press Start');
  await sleep(500);
  s = await st(pg);
  ok(s.screen === 'level' && s.game && s.game.id === 1 && Array.isArray(s.game.hand) && s.game.hand.length > 0 && !s.welcome && !s.barsOff && s.firstRun === false, tag + ' Start goes to level 1 with the hand', s);
  await shot('02-level1-hand');

  // 3. the next launch: Continue: level N goes to Home
  await pg.reload({ waitUntil: 'networkidle0' }); await sleep(700);
  s = await st(pg);
  const cont = await pg.evaluate(() => { const b = document.querySelector('[data-id="welcome-continue"] .btn-label'); return b && b.textContent; });
  ok(s.screen === 'welcome' && cont === 'Continue: level 1', tag + ' later launch: welcome first, "Continue: level 1"', { s, cont });
  await shot('03-welcome-continue');
  await spill('welcome continue');
  await clickId(pg, 'welcome-continue'); await sleep(400);
  s = await st(pg);
  ok(s.screen === 'home' && !s.welcome && s.ids.includes('play') && s.ids.includes('nav-albums'), tag + ' Continue goes to Home', s);
  await shot('04-home');

  // 4. each shortcut works from the welcome page
  await pg.evaluate(() => SS.ui.showWelcome()); await sleep(300);
  await clickId(pg, 'welcome-daily'); await sleep(500);
  s = await st(pg);
  ok(s.game && s.game.mode === 'daily' && s.screen === 'daily', tag + ' Daily Postmark opens today\'s level', s);
  await shot('05-daily');
  await pg.evaluate(() => SS.ui.showWelcome()); await sleep(300);
  await clickId(pg, 'welcome-desk'); await sleep(600);
  s = await st(pg);
  const desk = await pg.evaluate(() => document.getElementById('ssl') && document.getElementById('ssl').dataset.screen);
  ok(s.ssl && desk === 'desk' && !s.welcome, tag + ' Writing Desk opens the desk', { s, desk });
  await shot('06-desk');
  await clickId(pg, 'letters-home'); await sleep(400);
  s = await st(pg);
  ok(s.screen === 'home' && !s.ssl, tag + ' desk Home comes back to Home', s);
  await pg.evaluate(() => SS.ui.showWelcome()); await sleep(300);
  await clickId(pg, 'welcome-letterbox'); await sleep(600);
  s = await st(pg);
  const lb = await pg.evaluate(() => document.getElementById('ssl') && document.getElementById('ssl').dataset.screen);
  ok(s.ssl && lb === 'letterbox' && !s.welcome, tag + ' Letterbox opens the letterbox', { s, lb });
  await shot('07-letterbox');
  await pg.evaluate(() => SS.ui.showWelcome()); await sleep(300);
  s = await st(pg);
  ok(s.welcome && !s.ssl, tag + ' welcome closes the letters layer', s);
  await clickId(pg, 'welcome-settings'); await sleep(400);
  s = await st(pg);
  ok(s.screen === 'settings' && s.ids.includes('switch-music'), tag + ' Settings opens settings', s);
  await shot('08-settings');
  ok(!pg.errs.length, tag + ' no console errors (main flow)', pg.errs);
  await ctxt.close();

  // 5. a first-time visitor arrives by a letter link
  {
    const c2 = await browser.createBrowserContext();
    const p2 = await newPage(W, H, c2);
    await p2.goto(PAGE + '#letter=' + CODE, { waitUntil: 'networkidle0', timeout: 60000 });
    await p2.evaluate(() => document.fonts && document.fonts.ready);
    await sleep(800);
    let a = await st(p2);
    const held = await p2.evaluate(() => SS.ui._held());
    ok(a.screen === 'welcome' && !a.ssl && a.ids.includes('welcome-letter') && held && held.sig === 'Gran', tag + ' letter link: welcome first, letter waits ("Open your letter", from Gran)', { a, held });
    await p2.screenshot({ path: OUT + 'f-' + tag + '-09-welcome-letter.png' });
    const sp = await p2.evaluate(spillCheck); ok(!sp.length, tag + ' no text spills: welcome with letter', sp);
    // the first tap anywhere on the page (here: the sky beside the logo) opens it
    const lr = await p2.evaluate(() => { const r = document.querySelector('.wl-ribbon').getBoundingClientRect(); return { x: 8, y: r.bottom + 12 }; });
    await p2.mouse.click(lr.x, lr.y);
    await sleep(600);
    a = await st(p2);
    const mail = await p2.evaluate(() => ({ h1: document.querySelector('#ssl .ssl-h1') && document.querySelector('#ssl .ssl-h1').textContent, from: document.querySelector('#ssl .ssl-from-name') && document.querySelector('#ssl .ssl-from-name').textContent }));
    ok(a.ssl && !a.welcome && /got mail/.test(mail.h1 || '') && mail.from === 'Gran', tag + ' the first tap opens "You\'ve got mail"', { a, mail });
    ok(a.hash === '', tag + ' #letter= cleared from the address after opening', a.hash);
    await p2.screenshot({ path: OUT + 'f-' + tag + '-10-mail.png' });
    // break the seal: the sealed puzzle, solved, then the letter
    await clickId(p2, 'letter-break'); await sleep(700);
    const sol = await p2.evaluate(() => { const g = SS.ui._game(); return g && g.mode === 'letter' ? (SS.rules.solve(g.state, { maxNodes: 300000 }) || g.def.solution) : null; });
    ok(Array.isArray(sol) && sol.length > 0, tag + ' sealed puzzle starts', sol && sol.length);
    for (const id of sol || []) { await p2.evaluate(i => SS.ui._tap(i), id); await sleep(240); }
    for (let i = 0; i < 40; i++) { await sleep(200); if (await p2.evaluate(() => !!document.querySelector('#ssl [data-id="read-play"]'))) break; }
    const rd = await p2.evaluate(() => ({ msg: (document.querySelector('#ssl .ssl-paper-msg') || {}).textContent, ids: [...document.querySelectorAll('#ssl [data-id]')].map(b => b.dataset.id), firstRun: SS.meta.get().firstRun, rec: SS.meta.get().letters.received.length }));
    ok(/Happy Boxing Day/.test(rd.msg || '') && rd.ids.includes('read-play') && rd.ids.includes('read-keep') && rd.ids.includes('read-reply') && rd.rec === 1, tag + ' letter read; first-time reader offered "Start playing"', rd);
    await p2.screenshot({ path: OUT + 'f-' + tag + '-11-letter-first-visit.png' });
    await clickId(p2, 'read-play'); await sleep(600);
    a = await st(p2);
    ok(a.screen === 'level' && a.game && a.game.id === 1 && Array.isArray(a.game.hand) && a.game.hand.length && !a.ssl, tag + ' first-time reader goes to level 1 with the hand', a);
    await p2.screenshot({ path: OUT + 'f-' + tag + '-12-level1-after-letter.png' });
    // a reload doesn't reopen the letter
    await p2.reload({ waitUntil: 'networkidle0' }); await sleep(600);
    a = await st(p2);
    ok(a.screen === 'welcome' && !a.ids.includes('welcome-letter') && a.ids.includes('welcome-continue'), tag + ' reload: no letter waiting again', a);
    ok(!p2.errs.length, tag + ' no console errors (letter link)', p2.errs);
    await c2.close();
  }

  // 6. the loading bar and the illustrated art path (a stand-in art pack)
  {
    const c3 = await browser.createBrowserContext();
    const p3 = await newPage(W, H, c3, { fakeArt: true });
    await p3.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(700);
    const l1 = await p3.evaluate(() => ({ load: !!document.querySelector('.wl-load') && getComputedStyle(document.querySelector('.wl-load')).display !== 'none', start: getComputedStyle(document.querySelector('.wl-actions')).display, text: document.querySelector('.wl-load-text').textContent, w: document.querySelector('.wl-fill').style.width }));
    ok(l1.load && l1.start === 'none' && /%/.test(l1.text), tag + ' loading bar shows while the art loads (Start waits)', l1);
    await p3.screenshot({ path: OUT + 'f-' + tag + '-13-loading.png' });
    await sleep(1800);
    const l2 = await p3.evaluate(() => ({ prog: window.__artProgress, ready: document.querySelector('.welcome').classList.contains('wl-ready'), art: document.querySelector('.welcome').classList.contains('wl-art'), bg: document.querySelector('.wl-bg').width, start: !!document.querySelector('[data-id="welcome-start"]') && getComputedStyle(document.querySelector('.wl-actions')).display }));
    ok(l2.ready && l2.art && l2.bg > 0 && l2.start === 'flex' && l2.prog && l2.prog.length === 3, tag + ' after loading: art background drawn, Start shown, real progress steps', l2);
    await p3.screenshot({ path: OUT + 'f-' + tag + '-14-with-art.png' });
    const sp = await p3.evaluate(spillCheck); ok(!sp.length, tag + ' no text spills: with art', sp);
    ok(!p3.errs.length, tag + ' no console errors (art)', p3.errs);
    await c3.close();
  }
}
await browser.close();
console.log(`\nf-e2e: ${checks - fails} of ${checks} checks passed` + (fails ? `, ${fails} FAILED` : ''));
process.exit(fails ? 1 : 0);
