/* Seal types (piece colours + emblems). OWNER: agent B.
   Hexes from the colour-blind search in tools/b-cvd.js (Machado 2009 simulation + CIEDE2000): under normal vision,
   deuteranopia, protanopia and tritanopia every pair is at least as far apart as the closest pair of the Okabe-Ito
   set, and every seal stands apart from the cream envelope (and the six bright ones from the ink outline). Lemon and
   pearl from Jarlight's set are gone; Violet and Royal (the dark one, drawn with a light emblem) replace them.
   The emblem is always drawn too, so shape tells types apart as well as colour. */
(function (SS) {
  'use strict';
  SS.SEALS = [
    { id: 0, name: 'Amber', hex: '#FC8B00', emblem: 'sun' },
    { id: 1, name: 'Sky', hex: '#00BCFF', emblem: 'drop' },
    { id: 2, name: 'Meadow', hex: '#009867', emblem: 'leaf' },
    { id: 3, name: 'Violet', hex: '#A249FF', emblem: 'star' },
    { id: 4, name: 'Scarlet', hex: '#F50200', emblem: 'anchor' },
    { id: 5, name: 'Orchid', hex: '#ED0091', emblem: 'heart' },
    { id: 6, name: 'Royal', hex: '#000089', emblem: 'crescent' }
  ];
})(globalThis.SS = globalThis.SS || {});
