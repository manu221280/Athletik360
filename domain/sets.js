// S2 Punkt 2b: Arbeitssätze, eine Funktion für Letztes Mal, Progression, Wochensätze und Statistik (Regel 8).
// Abgeschlossen, kein Aufwärm- und kein Testsatz. Alte Einheiten ohne Aufwärm-Markierung (warmupMarked fehlt):
// führende Sätze unter 90 % des Tagesmaximums gelten als Aufwärmsätze (Praxisregel warmupLegacy90).
(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'sets', function () {
  const num = (v) => {
    const t = String(v === null || v === undefined ? '' : v).trim().replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  // Nachbesserung A: führende Sätze (vor dem ersten Satz mit dem Tagesmaximum) unter 90 % des Maximums.
  // Spätere leichtere Sätze (Back-off, Drop Sets) zählen nie als Aufwärmsätze. Liefert die Indizes in list.
  function leadingLight(list) {
    const kgs = (list || []).map((s) => num(s && s.kg));
    const pos = kgs.filter((x) => x !== null && x > 0);
    if (!pos.length) return new Set();
    const max = Math.max(...pos);
    const top = kgs.findIndex((x) => x === max);
    const out = new Set();
    for (let j = 0; j < top; j++) if (kgs[j] !== null && kgs[j] < 0.9 * max - 1e-9) out.add(j);
    return out;
  }
  function workSets(e) {
    const list = (e && Array.isArray(e.sets) ? e.sets : []).filter((s) => s && s.done === true && !s.warmup && !s.testSet);
    if (e && e.warmupMarked) return list;
    const light = leadingLight(list);
    return list.filter((s, j) => !light.has(j));
  }
  return { workSets, leadingLight };
});
