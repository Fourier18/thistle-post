// Agent E: replay levels 46-60 through the real UI path (canvas clicks); a gulled letter gets one extra click (the shoo).
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
const PAGE = process.env.PAGE;
const [W, H] = (process.env.SIZE || '360x640').split('x').map(Number);
const FROM = +(process.env.FROM || 46), TO = +(process.env.TO || 60);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true, protocolTimeout: 120000 });
const pg = await b.newPage();
const errs = [];
pg.on('pageerror', e => errs.push('pageerror: ' + e.message));
pg.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: false });
await pg.goto(PAGE, { waitUntil: 'load' });
await pg.evaluate(() => localStorage.clear());
await pg.goto(PAGE, { waitUntil: 'networkidle0', timeout: 60000 }).catch(() => {});
await sleep(1000);
await pg.evaluate(() => { window.__wins = []; SS.bus.on('win', d => window.__wins.push(d.levelId)); window.__fails = []; SS.bus.on('fail', d => window.__fails.push(d.kind)); });
let pass = 0, fail = 0, viaHook = 0, shoos = 0;
for (let n = FROM; n <= TO; n++) {
  await pg.evaluate((n) => { SS.ui.closeDialog && SS.ui.closeDialog(); SS.ui.startLevel(n); }, n);
  await sleep(1300);
  const sol = await pg.evaluate(() => SS.ui._game().def.solution);
  for (const id of sol) {
    const gulled = await pg.evaluate((id) => SS.rules.isGulled(SS.ui._game().state, id), id);
    for (let k = 0; k < (gulled ? 2 : 1); k++) {   // a gulled letter: the first click shoos, the second takes it
      if (k === 0 && gulled) shoos++;
      const r = await pg.evaluate((id) => SS.render.letterRect(id), id);
      if (r && r.w > 0) await pg.mouse.click(r.x + r.w / 2, r.y + r.h / 2); else { viaHook++; await pg.evaluate((id) => SS.ui._tap(id), id); }
      await sleep(70);
    }
  }
  await sleep(1800);
  const won = await pg.evaluate((n) => window.__wins.includes(n) || window.__wins.includes(String(n)), n);
  if (won) pass++; else { fail++; const st = await pg.evaluate(() => { const g = SS.ui._game(); return g ? { left: g.state.letters.filter(l => !l.gone).length, sat: g.state.satchel.length, gull: g.state.gull, fails: window.__fails.slice(-2) } : null; }); console.log('FAIL level', n, JSON.stringify(st)); }
}
console.log('levels won', pass, 'failed', fail, 'shoo clicks', shoos, 'taps via hook', viaHook, 'errors', errs.length);
errs.slice(0, 10).forEach(e => console.log(e));
await b.close();
