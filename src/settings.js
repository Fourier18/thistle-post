/* Settings: sound, music, vibration, reduced motion and booster-bar hand, kept in localStorage. OWNER: agent D.
   Ported from Jarlight's settings.js (no theme: the game has one colour scheme of its own).
   API: SS.settings.load() save() get() get(key) set(key, value) all() reset(); emits 'settings' with the full object. */
(function (SS) {
  'use strict';

  const KEY = 'ss.settings.v1';                    // neutral key (the working title is changing)
  const BOOL_KEYS = ['sound', 'music', 'vibration', 'reducedMotion'];
  const HANDS = ['right', 'left'];

  function prefersReducedMotion() {
    try {
      return !!(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }

  function defaults() {
    return { sound: true, music: true, vibration: true, reducedMotion: prefersReducedMotion(), hand: 'right' };
  }

  function storage() {
    try { const s = globalThis.localStorage; return s || null; }
    catch (e) { return null; } // access can throw (privacy mode, sandboxed frame)
  }

  // Keep only known keys with the right types; anything else falls back to the default.
  function clean(raw) {
    const out = defaults();
    if (!raw || typeof raw !== 'object') return out;
    for (const k of BOOL_KEYS) if (typeof raw[k] === 'boolean') out[k] = raw[k];
    if (HANDS.indexOf(raw.hand) >= 0) out.hand = raw.hand;
    return out;
  }

  let current = defaults();
  let loaded = false;

  function persist() {
    const s = storage();
    if (!s) return false;
    try { s.setItem(KEY, JSON.stringify(current)); return true; } catch (e) { return false; }
  }

  function emit() { if (SS.bus) SS.bus.emit('settings', Object.assign({}, current)); }

  SS.settings = {
    KEY,
    defaults,

    // Read saved settings (tolerates missing, corrupt or unavailable storage). Returns a copy.
    load() {
      let raw = null;
      const s = storage();
      if (s) { try { const txt = s.getItem(KEY); if (txt) raw = JSON.parse(txt); } catch (e) { raw = null; } }
      current = clean(raw);
      loaded = true;
      return Object.assign({}, current);
    },

    save() { if (!loaded) this.load(); return persist(); },

    // get() -> full copy; get(key) -> one value.
    get(key) {
      if (!loaded) this.load();
      if (key === undefined) return Object.assign({}, current);
      return current[key];
    },

    all() { return this.get(); },

    // Set one value, save it and emit 'settings' with the full object. Returns false for an unknown key or value.
    set(key, value) {
      if (!loaded) this.load();
      if (BOOL_KEYS.indexOf(key) >= 0) current[key] = !!value;
      else if (key === 'hand') { if (HANDS.indexOf(value) < 0) return false; current.hand = value; }
      else return false;
      persist();
      emit();
      return true;
    },

    // Back to defaults (does not touch the game save).
    reset() {
      current = defaults();
      loaded = true;
      const s = storage();
      if (s) { try { s.removeItem(KEY); } catch (e) { /* ignore */ } }
      emit();
      return Object.assign({}, current);
    }
  };
})(globalThis.SS = globalThis.SS || {});
