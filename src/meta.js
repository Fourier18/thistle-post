/* Meta: save, economy, Little Skerry deliveries and reply postcards, the post calendar, the stamp album,
   stationery ownership, daily results. Agent C. No randomness anywhere. Runs in Node too (no DOM at load). */
(function (SS) {
  'use strict';

  const KEY = 'sealedsorted.save.v1';
  const VERSION = 1;

  // ------------------------------------------------------------------
  // Little Skerry: five places on Thistle's round (plan: Meta and progression)
  // ------------------------------------------------------------------
  const PLACES = [
    { id: 'postoffice', name: 'Post office', resident: 'Ivy', costs: [1, 2, 2],
      steps: ['Repaint the sign', 'Bring back the postbox', 'Light the lamp'],
      replies: [
        'The sign is fresh again. Folk can finally tell us from the fish shed.',
        'Our postbox is back, and already full. Mostly fan mail for Thistle.',
        'The lamp is lit. Late letters now get read instead of sniffed.'
      ] },
    { id: 'bakery', name: 'Bakery', resident: 'Hamish the baker', costs: [2, 2, 3],
      steps: ['Light the ovens', 'Plant the window boxes', 'Bread on the sill'],
      replies: [
        'The ovens are warm again! The first bun is Thistle\u2019s. Possibly the second.',
        'Window boxes planted. Now the gulls steal pansies as well as pies.',
        'Bread is cooling on the sill. Please tell Thistle: cooling, not free.'
      ] },
    { id: 'lighthouse', name: 'Lighthouse', resident: 'Morven the keeper', costs: [2, 3, 3],
      steps: ['Mend the door', 'Paint the stripes', 'Turn on the light'],
      replies: [
        'The door shuts at last. The wind will have to find a new hobby.',
        'Fresh stripes! The ships can see us now, and so can my mother.',
        'The light turns again, and every boat toots hello as it passes.'
      ] },
    { id: 'croft', name: 'Croft', resident: 'Granny Elspeth', costs: [3, 3, 3],
      steps: ['Thatch the roof', 'Plant the garden', 'Hang the washing'],
      replies: [
        'A dry roof! My knitting and I thank you from the bottom of the basket.',
        'The garden is in flower. Thistle ate two of them, but very politely.',
        'The letter I waited for since 1975 came at last. The answer is yes. Kettle\u2019s on.'
      ] },
    { id: 'harbour', name: 'Harbour', resident: 'Rab and Rona, the twins', costs: [3, 3, 4],
      steps: ['Float the boat', 'Hang the bunting', 'Bring back the ferry'],
      replies: [
        'The boat floats! Mostly. We are calling that a win. \u2014 Rab, this side',
        'Bunting on both piers, so we can wave at each other properly. \u2014 Rona, that side',
        'The ferry is back. Tea together on the same isle at last! \u2014 Rab and Rona'
      ] }
  ];

  // ------------------------------------------------------------------
  // Economy (plan: Economy, offers and compliance; contract C)
  // ------------------------------------------------------------------
  const ECON = {
    startCoins: 200,
    winCoins: { tutorial: 20, easy: 25, normal: 30, hard: 45 },
    firstTryCoins: 10,
    bonusCoins: 5,
    maxWinCoins: 60,
    dailyCoins: 30,
    undo: 60, return: 150, nose: 250,
    freeUndoFrom: 16,          // unlimited free Undo on levels 1-15; from 16, 1 free per attempt
    continues: [300, 600, 900],
    timeContinue: 30,          // seconds
    calmSeasFrom: 25, calmSeasAfter: 2
  };

  // ------------------------------------------------------------------
  // The post calendar (plan: Live ops). Dates for 2026-27. Only Boxing Day post is playable in this build.
  // ------------------------------------------------------------------
  const EVENTS = [
    { id: 'boxing-day', name: 'Boxing Day post', short: 'Boxing Day', start: '2026-12-26', end: '2027-01-01', live: true,
      blurb: 'The holiday card rush hits Little Skerry. Help Thistle clear the sacks and earn the holly set.',
      goals: [
        { id: 'win5', text: 'Win 5 levels', need: 5 },
        { id: 'daily', text: 'Play a Daily Postmark', need: 1 },
        { id: 'deliver', text: 'Make a delivery', need: 1 },
        { id: 'letter', text: 'Send a letter', need: 1 }
      ],
      reward: { stationery: [], stamps: ['bx-causeway', 'bx-postbox', 'bx-holly'] } },
    { id: 'new-year', name: 'New Year cards', short: 'New Year', start: '2027-01-01', end: '2027-01-07',
      blurb: 'Fresh starts and fireworks over the harbour.',
      goals: [{ id: 'win5', text: 'Win 5 levels', need: 5 }, { id: 'letter', text: 'Send a New Year letter', need: 1 }],
      reward: { stationery: [], stamps: [], promise: 'Midnight-blue paper and a firework emblem' } },
    { id: 'handwriting', name: 'Handwriting week', short: 'Pen week', start: '2027-01-19', end: '2027-01-25',
      blurb: 'For National Handwriting Day, 23 January.',
      goals: [{ id: 'letter', text: 'Send 2 letters', need: 2 }, { id: 'daily', text: 'Play 3 Daily Postmarks', need: 3 }],
      reward: { stationery: [], stamps: [], promise: 'A fountain-pen ink set and copperplate paper' } },
    { id: 'valentine', name: 'Valentine post', short: 'Valentine', start: '2027-02-07', end: '2027-02-14',
      blurb: 'Heart-shaped tables and letters for someone dear.',
      goals: [{ id: 'win5', text: 'Win 5 heart levels', need: 5 }, { id: 'letter', text: 'Send a Valentine', need: 1 }],
      reward: { stationery: [], stamps: [], promise: 'Rose wax and a heart emblem' } },
    { id: 'letter-month', name: 'Letter month', short: 'Letters', start: '2027-04-01', end: '2027-04-30',
      blurb: 'National Card and Letter Writing Month: a daily letter prompt all April.',
      goals: [{ id: 'letter', text: 'Send 5 letters', need: 5 }],
      reward: { stationery: [], stamps: [], promise: 'A month of letter prompts and a writer\u2019s stamp page' } },
    { id: 'penny-black', name: 'Penny Black week', short: 'Penny Black', start: '2027-05-01', end: '2027-05-06',
      blurb: 'The first postage stamp was valid from 6 May 1840.',
      goals: [{ id: 'win5', text: 'Win 5 levels', need: 5 }],
      reward: { stationery: [], stamps: [], promise: 'A black-and-red stamp page' } },
    { id: 'mothers-day', name: 'Mother\u2019s Day cards', short: 'Mum\u2019s Day', start: '2027-05-03', end: '2027-05-09',
      blurb: 'Cards for Mother\u2019s Day, 9 May (US).',
      goals: [{ id: 'letter', text: 'Send a card', need: 1 }],
      reward: { stationery: [], stamps: [], promise: 'Card paper and a flower emblem' } },
    { id: 'fathers-day', name: 'Father\u2019s Day cards', short: 'Dad\u2019s Day', start: '2027-06-14', end: '2027-06-20',
      blurb: 'Cards for Father\u2019s Day, 20 June (US).',
      goals: [{ id: 'letter', text: 'Send a card', need: 1 }],
      reward: { stationery: [], stamps: [], promise: 'Card paper and an anchor crest' } },
    { id: 'world-post-day', name: 'World Post Day', short: 'Post Day', start: '2027-10-03', end: '2027-10-09',
      blurb: 'For 9 October, the founding of the Universal Postal Union.',
      goals: [{ id: 'win5', text: 'Win 5 levels', need: 5 }, { id: 'daily', text: 'Play 3 Daily Postmarks', need: 3 }],
      reward: { stationery: [], stamps: [], promise: 'Stamps from post offices round the world' } },
    { id: 'spooky', name: 'Spooky post', short: 'Spooky', start: '2027-10-25', end: '2027-10-31',
      blurb: 'Bats in the belfry and glow-in-the-dark wax.',
      goals: [{ id: 'win5', text: 'Win 5 levels', need: 5 }],
      reward: { stationery: [], stamps: [], promise: 'A bat emblem and glow wax' } },
    { id: 'holiday-cards', name: 'Holiday cards', short: 'Holidays', start: '2027-12-01', end: '2027-12-24',
      blurb: 'Christmas, Hanukkah and winter cards for everyone on the list.',
      goals: [{ id: 'letter', text: 'Send 3 cards', need: 3 }],
      reward: { stationery: [], stamps: [], promise: 'A winter holiday set' } }
  ];

  // ------------------------------------------------------------------
  // The stamp album: every stamp shows how to earn it. No random packs.
  // look = the stamp's drawing for SS.render.drawStamp ({design, base, accent}).
  // ------------------------------------------------------------------
  const ALBUM = [
    { id: 'skerry', name: 'Little Skerry', blurb: 'One stamp for each place you restore.', stamps: [
      { id: 'sk-postoffice', name: 'The Post Office', how: 'Finish all 3 Post office deliveries', look: { design: 'skerry', base: '#E8102E', accent: '#FFC21A' } },
      { id: 'sk-bakery', name: 'The Bakery', how: 'Finish all 3 Bakery deliveries', look: { design: 'skerry', base: '#FF3D9A', accent: '#FFE066' } },
      { id: 'sk-lighthouse', name: 'Gannet Point Light', how: 'Finish all 3 Lighthouse deliveries', look: { design: 'lighthouse', base: '#0067A8', accent: '#FFC21A' } },
      { id: 'sk-croft', name: 'Heather Croft', how: 'Finish all 3 Croft deliveries', look: { design: 'thistle', base: '#7B2CBF', accent: '#19C26B' } },
      { id: 'sk-harbour', name: 'Skerry Harbour', how: 'Finish all 3 Harbour deliveries', look: { design: 'skerry', base: '#00B8D4', accent: '#FFFAF0' } }
    ] },
    { id: 'postmarks', name: 'Postmarks', blurb: 'Daily Postmarks played this month. A new page each month.', monthly: true, stamps: [
      { id: 'pm-1', n: 1, name: 'First postmark', how: 'Play 1 Daily Postmark this month', look: { design: 'penny', base: '#0B1D4D', accent: '#FFC21A' } },
      { id: 'pm-5', n: 5, name: 'Regular post', how: 'Play 5 Daily Postmarks this month', look: { design: 'penny', base: '#0067A8', accent: '#FFE066' } },
      { id: 'pm-10', n: 10, name: 'Round the isle', how: 'Play 10 Daily Postmarks this month', look: { design: 'thistle', base: '#E8102E', accent: '#FFC21A' } },
      { id: 'pm-30', n: 30, name: 'Every tide', how: 'Play 30 Daily Postmarks this month', look: { design: 'lighthouse', base: '#7B2CBF', accent: '#FFE066' } }
    ] },
    { id: 'boxing-day', name: 'Boxing Day post', short: 'Boxing Day', blurb: 'Earned during Boxing Day post, 26 Dec to 1 Jan.', event: 'boxing-day', stamps: [
      { id: 'bx-causeway', name: 'Snowy causeway', how: 'Win 5 levels during Boxing Day post', look: { design: 'skerry', base: '#00B8D4', accent: '#FFFFFF' } },
      { id: 'bx-postbox', name: 'Full postbox', how: 'Play a Daily Postmark and make a delivery during the event', look: { design: 'penny', base: '#E8102E', accent: '#FFFFFF' } },
      { id: 'bx-holly', name: 'Holly and twine', how: 'Send a letter during Boxing Day post', look: { design: 'holly', base: '#19C26B', accent: '#E8102E' } }
    ] }
  ];
  // Which Boxing Day goals earn which stamp.
  const BOXING_STAMPS = { 'bx-causeway': ['win5'], 'bx-postbox': ['daily', 'deliver'], 'bx-holly': ['letter'] };

  // ------------------------------------------------------------------
  // Save
  // ------------------------------------------------------------------
  function defaults() {
    return {
      version: VERSION,
      level: 1, stamps: 0, coins: ECON.startCoins,
      places: [0, 0, 0, 0, 0],
      postcards: [],
      album: {},
      attempts: {}, tideLosses: {},
      daily: { lastDate: null, months: {}, streak: 0, best: 0, results: {} },
      owned: {},
      letters: { sent: [], received: [] },
      firstRun: true,
      seenPieces: {},
      event: {},
      stats: { wins: 0, losses: 0, deliveries: 0 }
    };
  }
  function storage() { try { return globalThis.localStorage || null; } catch (e) { return null; } }
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const nn = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0) ? Math.floor(v) : d;
  const isDate = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);

  function clean(raw) {
    const s = defaults();
    if (!isObj(raw)) return s;
    s.level = Math.max(1, nn(raw.level, 1));
    s.stamps = nn(raw.stamps, 0);
    s.coins = nn(raw.coins, ECON.startCoins);
    if (Array.isArray(raw.places)) {
      for (let i = 0; i < 5; i++) s.places[i] = Math.min(3, nn(raw.places[i], 0));
      for (let i = 1; i < 5; i++) if (s.places[i - 1] < 3) s.places[i] = 0; // places open in order
    }
    if (Array.isArray(raw.postcards)) {
      for (const p of raw.postcards) if (isObj(p) && nn(p.place, -1) >= 0 && nn(p.place, 9) < 5 && nn(p.step, 9) < 3 && nn(p.step, 9) < s.places[p.place]) {
        if (!s.postcards.some(q => q.place === p.place && q.step === p.step)) s.postcards.push({ place: p.place, step: p.step, at: nn(p.at, 0) });
      }
    }
    // any delivery done without a stored postcard still gets one
    for (let i = 0; i < 5; i++) for (let j = 0; j < s.places[i]; j++) if (!s.postcards.some(q => q.place === i && q.step === j)) s.postcards.push({ place: i, step: j, at: 0 });
    if (isObj(raw.album)) for (const k in raw.album) if (raw.album[k] === true && typeof k === 'string' && k.length < 40) s.album[k] = true;
    if (isObj(raw.attempts)) for (const k in raw.attempts) { const n = nn(raw.attempts[k], 0); if (n) s.attempts[k] = n; }
    if (isObj(raw.tideLosses)) for (const k in raw.tideLosses) { const n = nn(raw.tideLosses[k], 0); if (n) s.tideLosses[k] = n; }
    if (isObj(raw.daily)) {
      const d = raw.daily;
      s.daily.lastDate = isDate(d.lastDate) ? d.lastDate : null;
      s.daily.streak = nn(d.streak, 0);
      s.daily.best = Math.max(s.daily.streak, nn(d.best, 0));
      if (isObj(d.months)) for (const k in d.months) if (/^\d{4}-\d{2}$/.test(k)) s.daily.months[k] = nn(d.months[k], 0);
      if (isObj(d.results)) for (const k in d.results) if (isDate(k) && isObj(d.results[k])) {
        const r = d.results[k];
        s.daily.results[k] = { secs: nn(r.secs, 0), taps: nn(r.taps, 0), peak: nn(r.peak, 0), seals: Array.isArray(r.seals) ? r.seals.filter(x => nn(x, 9) < 7).slice(0, 40) : [] };
      }
    }
    if (isObj(raw.owned)) for (const k in raw.owned) if (raw.owned[k] === true && /^\d{1,3}$/.test(k)) s.owned[k] = true;
    if (isObj(raw.letters)) {
      const L = raw.letters;
      const recs = a => Array.isArray(a) ? a.filter(r => isObj(r) && typeof r.code === 'string' && r.code.length < 2000).slice(-200).map(r => {
        const o = { code: r.code, at: nn(r.at, 0) };
        if (typeof r.to === 'string') o.to = r.to.slice(0, 60);
        return o;
      }) : [];
      s.letters.sent = recs(L.sent);
      s.letters.received = recs(L.received);
    }
    s.firstRun = raw.firstRun !== false;
    if (isObj(raw.seenPieces)) for (const k in raw.seenPieces) if (raw.seenPieces[k]) s.seenPieces[k] = true;
    if (isObj(raw.event)) for (const id in raw.event) {
      const e = raw.event[id];
      if (!isObj(e)) continue;
      const o = {};
      for (const g in e) if (typeof g === 'string' && g.length < 20) o[g] = nn(e[g], 0);
      s.event[id] = o;
    }
    if (isObj(raw.stats)) {
      s.stats.wins = nn(raw.stats.wins, 0); s.stats.losses = nn(raw.stats.losses, 0); s.stats.deliveries = nn(raw.stats.deliveries, 0);
    }
    return s;
  }

  let s = defaults();
  let loaded = false;
  function ensure() { if (!loaded) load(); }
  function load() {
    let raw = null;
    const st = storage();
    if (st) { try { const t = st.getItem(KEY); if (t) raw = JSON.parse(t); } catch (e) { raw = null; } }
    s = clean(raw);
    loaded = true;
    for (const ev of EVENTS) if (ev.live) ev.reward.stationery = eventStationery(ev.id);
    return s;
  }
  function save() {
    ensure();
    const st = storage();
    if (!st) return false;
    try { st.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
  }
  function get() { ensure(); return s; }
  function reset() { s = defaults(); loaded = true; save(); return s; }

  // ------------------------------------------------------------------
  // Dates (tests may set SS.meta.today = 'YYYY-MM-DD')
  // ------------------------------------------------------------------
  function todayKey() { return (M.today && isDate(M.today)) ? M.today : SS.util.dateKey(new Date()); }
  function keyToUTC(k) { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function addDays(k, n) {
    const t = new Date(keyToUTC(k) + n * 86400000);
    const m = t.getUTCMonth() + 1, d = t.getUTCDate();
    return t.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  function daysBetween(a, b) { return Math.round((keyToUTC(b) - keyToUTC(a)) / 86400000); }
  const monthOf = k => k.slice(0, 7);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDate(k) { const [, m, d] = k.split('-').map(Number); return d + ' ' + MONTHS[m - 1]; }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  function numId(def) { return def && typeof def.id === 'number' ? def.id : (def ? parseInt(def.id, 10) : NaN); }
  function bandOf(def) { return def && def.band ? def.band : 'normal'; }

  // ------------------------------------------------------------------
  // Stationery ownership (SS.STATIONERY and its unlock rules come from D's stationery.js)
  // ------------------------------------------------------------------
  function stationeryList() { return Array.isArray(SS.STATIONERY) ? SS.STATIONERY : []; }
  function entry(id) {
    if (SS.stationery && typeof SS.stationery.get === 'function') { try { const e = SS.stationery.get(id); if (e) return e; } catch (e) { /* fall through */ } }
    return stationeryList().find(e => e && e.id === id) || null;
  }
  function isPaid(id) { const e = entry(id); return !!(e && e.unlock && e.unlock.type === 'paid'); }
  function owns(id) {
    ensure();
    const e = entry(id);
    if (!e) return false;
    if (isPaid(id)) return true; // test build: free to try (UI still shows the planned price and ribbon)
    if (e.unlock && e.unlock.type === 'start') return true;
    return !!s.owned[String(id)];
  }
  function grant(id) {
    ensure();
    const e = entry(id);
    if (!e || isPaid(id)) return false;
    if (s.owned[String(id)]) return false;
    s.owned[String(id)] = true;
    save();
    return true;
  }
  function placeIndex(p) {
    if (typeof p === 'number') return p;
    const i = PLACES.findIndex(x => x.id === p || x.name.toLowerCase() === String(p).toLowerCase());
    return i;
  }
  function eventMatches(ev, id) {
    if (!ev || id == null) return false;
    const norm = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
    const a = norm(ev.id), b = norm(id);
    return a === b || (a === 'boxingday' && (b === 'boxing' || b === 'boxingdaypost'));
  }
  function unlockMet(u) {
    if (!u) return false;
    switch (u.type) {
      case 'start': return true;
      case 'level': return s.level > nn(u.n, 9999);
      case 'place': { const i = placeIndex(u.place); return i >= 0 && i < 5 && s.places[i] >= 3; }
      case 'event': { const ev = EVENTS.find(e => eventMatches(e, u.id)); return !!ev && eventDone(ev.id); }
      default: return false;
    }
  }
  function checkUnlocks() {
    ensure();
    const out = [];
    for (const e of stationeryList()) {
      if (!e || !e.unlock || e.unlock.type === 'paid' || e.unlock.type === 'start') continue;
      if (!s.owned[String(e.id)] && unlockMet(e.unlock)) { s.owned[String(e.id)] = true; out.push(e.id); }
    }
    if (out.length) save();
    return out;
  }
  function eventStationery(evId) {
    const ev = EVENTS.find(e => e.id === evId);
    if (!ev) return [];
    return stationeryList().filter(e => e && e.unlock && e.unlock.type === 'event' && eventMatches(ev, e.unlock.id)).map(e => e.id);
  }
  // How a piece of stationery is earned, in words (for albums and the desk).
  function unlockText(id) {
    const e = entry(id);
    if (!e || !e.unlock) return '';
    const u = e.unlock;
    if (u.type === 'start') return 'In your starter set';
    if (u.type === 'level') return 'Win level ' + u.n;
    if (u.type === 'place') { const i = placeIndex(u.place); return 'Restore the ' + (PLACES[i] ? PLACES[i].name.toLowerCase() : 'island'); }
    if (u.type === 'event') { const ev = EVENTS.find(x => eventMatches(x, u.id)); return 'Finish ' + (ev ? ev.name : 'the event'); }
    if (u.type === 'paid') return 'Planned price ' + (e.price || '');
    return '';
  }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  function eventLive(ev, k) { return k >= ev.start && k <= ev.end; }
  function current(date) {
    const k = typeof date === 'string' ? date : (date ? SS.util.dateKey(date) : todayKey());
    const live = EVENTS.filter(e => eventLive(e, k));
    live.sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0));
    return live[0] || null;
  }
  function upcoming(date, n) {
    const k = typeof date === 'string' ? date : (date ? SS.util.dateKey(date) : todayKey());
    const cur = current(k);
    return EVENTS.filter(e => e.start > k && e !== cur).sort((a, b) => a.start < b.start ? -1 : 1).slice(0, n == null ? 2 : n);
  }
  function eventState(id) { ensure(); return s.event[id] || {}; }
  function goalProgress(evId, goalId) { return nn(eventState(evId)[goalId], 0); }
  function eventDone(id) {
    const ev = EVENTS.find(e => e.id === id);
    if (!ev || !ev.live) return false;
    return ev.goals.every(g => goalProgress(id, g.id) >= g.need);
  }
  // Adds n (default 1) to a goal of an event that is on today. Returns {done, newly, allDone, stamps, unlocked} or null.
  function eventProgress(id, goalId, n) {
    ensure();
    const ev = EVENTS.find(e => e.id === id);
    if (!ev || !ev.live || !eventLive(ev, todayKey())) return null;
    const g = ev.goals.find(x => x.id === goalId);
    if (!g) return null;
    const st = s.event[id] = s.event[id] || {};
    const before = nn(st[goalId], 0);
    if (before >= g.need) return { done: true, newly: false, allDone: eventDone(id), stamps: [], unlocked: [] };
    st[goalId] = Math.min(g.need, before + (n == null ? 1 : Math.max(0, n)));
    const newly = st[goalId] >= g.need;
    const stampsNew = [];
    if (newly) {
      s.stamps += 1; // each finished event goal pays one delivery stamp
      if (id === 'boxing-day') {
        for (const sid in BOXING_STAMPS) if (!s.album[sid] && BOXING_STAMPS[sid].every(gid => goalProgress(id, gid) >= (ev.goals.find(x => x.id === gid) || { need: 1 }).need)) {
          s.album[sid] = true; stampsNew.push(sid);
        }
      }
    }
    const allDone = eventDone(id);
    const unlocked = newly && allDone ? checkUnlocks() : [];
    save();
    return { done: st[goalId] >= g.need, newly, allDone, stamps: stampsNew, unlocked, bonusStamps: newly ? 1 : 0 };
  }
  function bumpLiveEvents(goalId, n) {
    const out = [];
    const cur = current(todayKey());
    if (cur && cur.live) { const r = eventProgress(cur.id, goalId, n); if (r) out.push(r); }
    return out;
  }
  function mergeEventResults(res, into) {
    for (const r of res) {
      if (r.stamps) into.albumStamps.push(...r.stamps);
      if (r.unlocked) into.unlocked.push(...r.unlocked);
      if (r.newly) into.goalsDone++;
      into.stamps += r.bonusStamps || 0;
    }
  }

  // ------------------------------------------------------------------
  // Levels
  // ------------------------------------------------------------------
  function attemptsFor(def) { ensure(); return nn(s.attempts[String(def && def.id)], 0); }
  function winCoins(def, o) {
    let c = ECON.winCoins[bandOf(def)] || ECON.winCoins.normal;
    if (o.firstTry) c += ECON.firstTryCoins;
    if (o.bonus) c += ECON.bonusCoins;
    return Math.min(ECON.maxWinCoins, c);
  }
  // opts {firstTry, secs, bonus}. Only the next level pays (replays of old levels pay nothing).
  function winLevel(def, opts) {
    ensure();
    opts = opts || {};
    const out = { stamps: 0, coins: 0, bonus: false, unlocked: [], albumStamps: [], goalsDone: 0 };
    if (!def) return out;
    const n = numId(def);
    if (def.band === 'daily' || def.band === 'letter') return out;
    s.stats.wins++;
    if (!(n >= s.level)) { save(); return out; }
    out.stamps = 1 + (opts.bonus ? 1 : 0);
    out.bonus = !!opts.bonus;
    out.coins = winCoins(def, opts);
    s.stamps += out.stamps;
    s.coins += out.coins;
    s.level = n + 1;
    delete s.attempts[String(def.id)];
    delete s.tideLosses[String(def.id)];
    mergeEventResults(bumpLiveEvents('win5', 1), out);
    out.unlocked.push(...checkUnlocks());
    out.unlocked = Array.from(new Set(out.unlocked));
    save();
    return out;
  }
  // kind: 'satchel' | 'tide' | 'left' | 'restart'
  function loseLevel(def, kind) {
    ensure();
    if (!def || def.band === 'letter' || def.band === 'daily') return;
    const k = String(def.id);
    s.attempts[k] = nn(s.attempts[k], 0) + 1;
    if (kind === 'tide') s.tideLosses[k] = nn(s.tideLosses[k], 0) + 1;
    if (kind === 'satchel' || kind === 'tide') s.stats.losses++;
    save();
  }
  function tideLossesFor(def) { ensure(); return nn(s.tideLosses[String(def && def.id)], 0); }
  function calmSeasOffer(def) {
    if (!def || !def.tide || def.tide.kind !== 'limit') return false;
    const n = numId(def);
    return n >= ECON.calmSeasFrom && tideLossesFor(def) >= ECON.calmSeasAfter;
  }
  function markSeen(piece) { ensure(); if (!s.seenPieces[piece]) { s.seenPieces[piece] = true; save(); } }
  function setFirstRunDone() { ensure(); if (s.firstRun) { s.firstRun = false; save(); } }

  // ------------------------------------------------------------------
  // Coins, boosters, continues
  // ------------------------------------------------------------------
  function spend(n) {
    ensure();
    n = nn(n, 0);
    if (s.coins < n) return false;
    s.coins -= n;
    save();
    return true;
  }
  function addCoins(n) { ensure(); s.coins += nn(n, 0); save(); }
  function continuePrice(nThisAttempt) {
    const i = Math.max(0, nn(nThisAttempt, 0));
    return ECON.continues[Math.min(i, ECON.continues.length - 1)];
  }
  // freeLeft: free uses left this attempt (Undo); levelN optional for the 1-15 rule.
  function boosterPrice(type, freeLeft, levelN) {
    if (type === 'undo') {
      if (levelN != null && levelN < ECON.freeUndoFrom) return 0;
      return freeLeft > 0 ? 0 : ECON.undo;
    }
    if (type === 'return') return ECON.return;
    if (type === 'nose') return ECON.nose;
    if (type === 'slot') return ECON.continues[0];
    if (type === 'time') return ECON.continues[0];
    return 0;
  }
  function freeUndos(def) {
    const n = numId(def);
    if (def && (def.band === 'letter')) return Infinity;
    if (n < ECON.freeUndoFrom) return Infinity;
    return 1;
  }

  // ------------------------------------------------------------------
  // Deliveries
  // ------------------------------------------------------------------
  function nextDelivery() {
    ensure();
    for (let i = 0; i < PLACES.length; i++) if (s.places[i] < 3) {
      const step = s.places[i];
      return { place: i, step, cost: PLACES[i].costs[step], name: PLACES[i].name, stepName: PLACES[i].steps[step] };
    }
    return null;
  }
  function buyDelivery() {
    ensure();
    const d = nextDelivery();
    if (!d || s.stamps < d.cost) return null;
    s.stamps -= d.cost;
    s.places[d.place] = d.step + 1;
    s.postcards.push({ place: d.place, step: d.step, at: SS.util.now() });
    s.stats.deliveries++;
    const out = Object.assign({}, d, {
      placeDone: s.places[d.place] >= 3,
      reply: PLACES[d.place].replies[d.step],
      resident: PLACES[d.place].resident,
      unlocked: [], albumStamps: [], goalsDone: 0, stamps: 0,
      islandDone: s.places.every(p => p >= 3)
    });
    if (out.placeDone) {
      const sid = ALBUM[0].stamps[d.place].id;
      if (!s.album[sid]) { s.album[sid] = true; out.albumStamps.push(sid); }
    }
    mergeEventResults(bumpLiveEvents('deliver', 1), out);
    out.unlocked.push(...checkUnlocks());
    out.unlocked = Array.from(new Set(out.unlocked));
    save();
    return out;
  }

  // ------------------------------------------------------------------
  // Daily Postmark. The streak pauses instead of resetting: a missed day never takes anything away.
  // ------------------------------------------------------------------
  function dailyPlayed(dateKey) { ensure(); return s.daily.results[dateKey || todayKey()] || null; }
  function monthCount(dateKey) { ensure(); return nn(s.daily.months[monthOf(dateKey || todayKey())], 0); }
  function streakInfo(dateKey) {
    ensure();
    const k = dateKey || todayKey();
    const d = s.daily;
    const gap = d.lastDate ? daysBetween(d.lastDate, k) : null;
    return { streak: d.streak, best: d.best, playedToday: gap === 0, paused: gap != null && gap > 1, monthCount: monthCount(k) };
  }
  // opts {secs, taps, peak, seals}. Returns {monthCount, streak, stamps, coins, first, albumStamps, unlocked}.
  function dailyResult(dateKey, opts) {
    ensure();
    opts = opts || {};
    const k = dateKey || todayKey();
    const d = s.daily;
    const out = { monthCount: 0, streak: d.streak, stamps: 0, coins: 0, first: false, albumStamps: [], unlocked: [], goalsDone: 0 };
    if (d.results[k]) { out.monthCount = monthCount(k); return out; }
    d.results[k] = { secs: nn(opts.secs, 0), taps: nn(opts.taps, 0), peak: nn(opts.peak, 0), seals: Array.isArray(opts.seals) ? opts.seals.slice(0, 40) : [] };
    // keep 120 days of results
    const keys = Object.keys(d.results).sort();
    while (keys.length > 120) delete d.results[keys.shift()];
    if (!d.lastDate || d.lastDate < k) {
      d.streak += 1; // a gap pauses the streak; the next play carries it on
      d.lastDate = k;
    }
    d.best = Math.max(d.best, d.streak);
    const m = monthOf(k);
    d.months[m] = nn(d.months[m], 0) + 1;
    out.first = true;
    out.stamps = 1;
    out.coins = ECON.dailyCoins;
    s.stamps += 1;
    s.coins += ECON.dailyCoins;
    for (const st of ALBUM[1].stamps) {
      const sid = st.id + '-' + m;
      if (d.months[m] >= st.n && !s.album[sid]) { s.album[sid] = true; out.albumStamps.push(sid); }
    }
    mergeEventResults(bumpLiveEvents('daily', 1), out);
    out.unlocked.push(...checkUnlocks());
    out.monthCount = d.months[m];
    out.streak = d.streak;
    save();
    return out;
  }

  // ------------------------------------------------------------------
  // Letters (D calls this from the desk and the incoming flow)
  // kind 'sent' | 'received'; rec {code, at, to}
  // ------------------------------------------------------------------
  function addLetter(kind, rec) {
    ensure();
    if (!rec || typeof rec.code !== 'string') return null;
    const list = kind === 'received' ? s.letters.received : kind === 'sent' ? s.letters.sent : null;
    if (!list) return null;
    if (kind === 'received' && list.some(r => r.code === rec.code)) return { duplicate: true };
    const o = { code: rec.code.slice(0, 2000), at: nn(rec.at, SS.util.now()) };
    if (typeof rec.to === 'string') o.to = rec.to.slice(0, 60);
    list.push(o);
    while (list.length > 200) list.shift();
    const out = { stamps: 0, albumStamps: [], unlocked: [], goalsDone: 0 };
    if (kind === 'sent') mergeEventResults(bumpLiveEvents('letter', 1), out);
    save();
    return out;
  }

  // ------------------------------------------------------------------
  // Album helpers for the UI
  // ------------------------------------------------------------------
  function albumPages(dateKey) {
    ensure();
    const k = dateKey || todayKey();
    const m = monthOf(k);
    return ALBUM.map(p => ({
      id: p.id, name: p.name, blurb: p.blurb, monthly: !!p.monthly,
      stamps: p.stamps.map(st => {
        const sid = p.monthly ? st.id + '-' + m : st.id;
        let progress = null;
        if (p.monthly) progress = Math.min(st.n, monthCount(k)) + ' of ' + st.n;
        return { id: sid, name: st.name, how: st.how, look: st.look, earned: !!s.album[sid], progress };
      })
    }));
  }

  const M = SS.meta = {
    KEY, PLACES, ECON, EVENTS, ALBUM,
    today: null,
    load, save, get, reset,
    winLevel, loseLevel, attemptsFor, tideLossesFor, calmSeasOffer, markSeen, setFirstRunDone,
    nextDelivery, buyDelivery,
    spend, addCoins, continuePrice, boosterPrice, freeUndos,
    dailyResult, dailyPlayed, streakInfo, monthCount,
    addLetter,
    owns, grant, checkUnlocks, isPaid, unlockText, eventStationery,
    current, upcoming, eventProgress, eventDone, goalProgress,
    albumPages, todayKey, shortDate, addDays
  };
})(globalThis.SS = globalThis.SS || {});
