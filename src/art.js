/* Thistle Post art pack loader (overseer). Images live beside the page in art/ and are listed in art/manifest.json.
   The manifest is inlined at build time as SS.ART_MANIFEST so the page needs no fetch to know what exists. */
(function (SS) {
  'use strict';
  const imgs = {}; let loaded = false, loading = null;
  const base = () => (SS.ART_BASE != null ? SS.ART_BASE : 'art/');
  SS.art = {
    names() { return Object.keys(SS.ART_MANIFEST || {}); },
    img(name) { const i = imgs[name]; return i && i.complete && i.naturalWidth ? i : null; },
    ready() { return loaded; },
    load(onProgress) {
      if (loading) return loading;
      const names = SS.art.names(); let done = 0;
      if (typeof Image === 'undefined' || !names.length) { loaded = true; if (onProgress) onProgress(1); return (loading = Promise.resolve()); }
      loading = Promise.all(names.map(n => new Promise(res => {
        const im = new Image(); im.decoding = 'async';
        im.onload = im.onerror = () => { done++; if (onProgress) onProgress(done / names.length); res(); };
        im.src = base() + SS.ART_MANIFEST[n].file; imgs[n] = im;
      }))).then(() => { loaded = true; if (SS.bus) SS.bus.emit('artReady', {}); });
      return loading;
    }
  };
})(globalThis.SS = globalThis.SS || {});
