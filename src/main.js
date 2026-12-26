/* Thistle Post boot. Written by the overseer. */
(function (SS) {
  'use strict';
  SS.main = function () {
    const safe = (f) => { try { f(); } catch (e) { console.error(e); } };
    if (typeof document !== 'undefined') for (const k in SS.CSS_VARS) document.documentElement.style.setProperty(k, SS.CSS_VARS[k]);
    safe(() => SS.settings.load());
    safe(() => SS.meta.load());
    SS.render.init(document.getElementById('scene'));
    safe(() => SS.audio.init());
    SS.ui.init();
    safe(() => SS.lettersUI && SS.lettersUI.init());
    safe(() => SS.playlog && SS.playlog.init());
    // A letter in the address, a portal parameter or (later) a pasted code opens the letter flow first.
    safe(() => { const code = SS.letters && SS.letters.readLetterParam(); if (code && SS.lettersUI) SS.lettersUI.openIncoming(code); });
  };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', SS.main);
    else SS.main();
  }
})(globalThis.SS = globalThis.SS || {});
