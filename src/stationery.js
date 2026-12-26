/* Stationery: the 24 letter decorations of the first build. OWNER: agent D. Pure data module (runs in Node).
   Ids are 1..255 and stable forever: a letter code stores them, so never renumber or reuse an id. 0 = "default".
   Each entry: {id, kind, name, look, unlock, price, set?, how}
     kind   'paper'|'envelope'|'liner'|'wax'|'emblem'|'stamp'
     look   paper/envelope/liner {base, accent, pattern}; wax {base, accent, finish, seal}; emblem {glyph};
            stamp {design, base, accent}   (vocabulary in CONTRACT.md; render.js draws it)
     unlock {type:'start'} | {type:'level', n} | {type:'place', place} | {type:'event', id} | {type:'paid'}
     price  planned price string for paid items, else null (no real payments in this build)
     how    one short line saying how to get it (shown under locked items)
   Split: 12 start/earned, 4 Boxing Day event, 8 paid (two matched sets of paper + envelope + wax at $2.99,
   Initials A-Z at $1.99, a designer stamp at $1.99). */
(function (SS) {
  'use strict';

  const BOXING = 'boxing-day';   // matches SS.meta.EVENTS id
  const L = (n) => ({ type: 'level', n });
  const P = (place) => ({ type: 'place', place });
  const START = { type: 'start' };
  const EVENT = { type: 'event', id: BOXING };
  const PAID = { type: 'paid' };
  const PLACE_NAMES = ['the post office', 'the bakery', 'the lighthouse', 'the croft', 'the harbour'];

  const LIST = [
    // ---- starter set ----
    { id: 1, kind: 'paper', name: 'Cream ruled', look: { base: '#FFFAF0', accent: '#2E7DE0', pattern: 'ruled' }, unlock: START },
    { id: 2, kind: 'envelope', name: 'Cream', look: { base: '#FFF4DC', accent: '#0B1D4D', pattern: 'plain' }, unlock: START },
    { id: 3, kind: 'liner', name: 'Harbour waves', look: { base: '#00B8D4', accent: '#FFFAF0', pattern: 'waves' }, unlock: START },
    { id: 4, kind: 'wax', name: 'Postbox red', look: { base: '#E8102E', accent: '#FF4D5E', finish: 'gloss', seal: 4 }, unlock: START },
    { id: 5, kind: 'emblem', name: 'Heart', look: { glyph: 'heart' }, unlock: START },
    { id: 6, kind: 'stamp', name: 'Thistle penny', look: { design: 'thistle', base: '#7B2CBF', accent: '#FFC21A' }, unlock: START },
    // ---- earned through play ----
    { id: 7, kind: 'wax', name: 'Sea blue', look: { base: '#00A6E8', accent: '#7FE3FF', finish: 'gloss', seal: 1 }, unlock: L(3) },
    { id: 8, kind: 'emblem', name: 'Star', look: { glyph: 'star' }, unlock: L(6) },
    { id: 9, kind: 'paper', name: 'Engraved border', look: { base: '#FFFAF0', accent: '#0067A8', pattern: 'engraved' }, unlock: L(10) },
    { id: 10, kind: 'envelope', name: 'Airmail', look: { base: '#FFFAF0', accent: '#E8102E', pattern: 'stripes' }, unlock: P(0) },
    { id: 11, kind: 'emblem', name: 'Anchor', look: { glyph: 'anchor' }, unlock: P(4) },
    { id: 12, kind: 'emblem', name: 'Thistle', look: { glyph: 'thistle' }, unlock: L(15) },
    // ---- Boxing Day post (earned free during the event, sold all year after it in later builds) ----
    { id: 13, kind: 'wax', name: 'Holly berry', look: { base: '#D4002A', accent: '#FFE066', finish: 'glitter', seal: 4 }, unlock: EVENT },
    { id: 14, kind: 'emblem', name: 'Holly', look: { glyph: 'holly' }, unlock: EVENT },
    { id: 15, kind: 'liner', name: 'Holly sprigs', look: { base: '#0E9F55', accent: '#E8102E', pattern: 'holly' }, unlock: EVENT },
    { id: 16, kind: 'stamp', name: 'Snowy Skerry', look: { design: 'holly', base: '#2EC4FF', accent: '#E8102E' }, unlock: EVENT },
    // ---- paid (planned prices; free to try in the test build) ----
    { id: 17, kind: 'paper', name: 'Midnight Harbour', set: 'Midnight Harbour', look: { base: '#EAF6FF', accent: '#0B1D4D', pattern: 'botanical' }, unlock: PAID, price: '$2.99' },
    { id: 18, kind: 'envelope', name: 'Midnight Harbour', set: 'Midnight Harbour', look: { base: '#12308F', accent: '#FFC21A', pattern: 'dots' }, unlock: PAID, price: '$2.99' },
    { id: 19, kind: 'wax', name: 'Royal berry', set: 'Midnight Harbour', look: { base: '#7B2CBF', accent: '#FF3D9A', finish: 'marbled', seal: 3 }, unlock: PAID, price: '$2.99' },
    { id: 20, kind: 'paper', name: 'Highland tartan', set: 'Highland Tartan', look: { base: '#FFFAF0', accent: '#E8102E', pattern: 'tartan' }, unlock: PAID, price: '$2.99' },
    { id: 21, kind: 'envelope', name: 'Highland tartan', set: 'Highland Tartan', look: { base: '#E8102E', accent: '#0B1D4D', pattern: 'tartan' }, unlock: PAID, price: '$2.99' },
    { id: 22, kind: 'wax', name: 'Emerald gilt', set: 'Highland Tartan', look: { base: '#19C26B', accent: '#FFE066', finish: 'metallic', seal: 2 }, unlock: PAID, price: '$2.99' },
    { id: 23, kind: 'emblem', name: 'Initials A to Z', look: { glyph: 'initial' }, unlock: PAID, price: '$1.99' },
    { id: 24, kind: 'stamp', name: 'Penny red', look: { design: 'penny', base: '#E8102E', accent: '#FFC21A' }, unlock: PAID, price: '$1.99' }
  ];

  function howText(e) {
    const u = e.unlock;
    if (u.type === 'start') return 'In your starter set';
    if (u.type === 'level') return 'Win level ' + u.n;
    if (u.type === 'place') return 'Finish ' + (PLACE_NAMES[u.place] || 'a place');
    if (u.type === 'event') return 'Boxing Day post event';
    if (u.type === 'paid') return (e.set ? e.set + ' set ' : '') + e.price + ' at the stationer\u2019s';
    return '';
  }

  for (const e of LIST) {
    if (e.price === undefined) e.price = null;
    e.how = howText(e);
    Object.freeze(e.look); Object.freeze(e.unlock); Object.freeze(e);
  }
  const BY_ID = new Array(256).fill(null);
  for (const e of LIST) BY_ID[e.id] = e;

  const KINDS = ['paper', 'envelope', 'liner', 'wax', 'emblem', 'stamp'];
  const DEFAULT_IDS = { paper: 1, envelope: 2, liner: 3, wax: 4, emblem: 5, stamp: 6 };

  SS.STATIONERY = LIST;
  SS.stationery = {
    KINDS,
    EVENT_ID: BOXING,
    get(id) { id = Number(id); return (id >= 1 && id <= 255 && BY_ID[id | 0]) || null; },
    byKind(kind) { return LIST.filter(e => e.kind === kind); },
    isPaid(id) { const e = this.get(id); return !!(e && e.unlock.type === 'paid'); },
    // ids of the decorations an event grants (meta.js uses this for the event reward)
    forEvent(eventId) { return LIST.filter(e => e.unlock.type === 'event' && e.unlock.id === eventId).map(e => e.id); },
    defaultIds() { return Object.assign({}, DEFAULT_IDS); },
    // starter deco, resolved: {paper: entry, envelope: entry, ...}
    defaults() { return this.resolve(DEFAULT_IDS); },
    // ids object -> entries; an unknown id, 0 or an id of the wrong kind falls back to the starter piece.
    resolve(ids) {
      ids = ids || {};
      const out = {};
      for (const k of KINDS) {
        const e = this.get(ids[k]);
        out[k] = e && e.kind === k ? e : BY_ID[DEFAULT_IDS[k]];
      }
      return out;
    },
    // ids object with every slot valid (used by the codec and the desk)
    cleanIds(ids) {
      const r = this.resolve(ids), out = {};
      for (const k of KINDS) out[k] = r[k].id;
      return out;
    }
  };
})(globalThis.SS = globalThis.SS || {});
