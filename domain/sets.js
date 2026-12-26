// S2 Punkt 2b: Arbeitssätze, eine Funktion für Letztes Mal, Progression, Wochensätze und Statistik (Regel 8).
// Abgeschlossen, kein Aufwärm- und kein Testsatz. Alte Einheiten ohne Aufwärm-Markierung (warmupMarked fehlt):
// führende Sätze unter 90 % des Tagesmaximums gelten als Aufwärmsätze (Praxisregel warmupLegacy90),
// ebenso führende Sätze mit RIR 5 oder höher (Praxisregel warmupLegacyRir, S2D).
(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'sets', function (need) {
  // S2D Punkt 2: derselbe Zahlenleser wie überall (training.parseNum).
  const num = need({ path: './training.js', name: 'training' }).parseNum;
  // Nachbesserung A: führende Sätze (vor dem ersten Satz mit dem Tagesmaximum) unter 90 % des Maximums.
  // Spätere leichtere Sätze (Back-off, Drop Sets) zählen nie als Aufwärmsätze. Liefert die Indizes in list.
  function leadingLight(list) {
    const kgs = (list || []).map((s) => num(s && s.kg));
    const pos = kgs.filter((x) => x !== null && x > 0);
    if (!pos.length) return new Set();
    const max = Math.max(...pos);
    const top = kgs.findIndex((x) => x === max);
    const out = new Set();
    for (let j = 0; j < top; j++) {
      if (kgs[j] !== null && kgs[j] < 0.9 * max - 1e-9) { out.add(j); continue; }
      // S2D Punkt 4 (Praxisregel warmupLegacyRir): ein führender Satz mit RIR 5 oder höher, solange davor nur Aufwärmsätze liegen.
      const rir = num(list[j] && list[j].rir);
      // S2E: nur Sätze leichter als das Tagesmaximum (vor top ist das immer so, die Bedingung steht hier ausdrücklich).
      if (kgs[j] !== null && kgs[j] > 0 && kgs[j] < max && rir !== null && rir >= 5 && out.size === j) out.add(j);
    }
    return out;
  }
  function workSets(e) {
    const list = (e && Array.isArray(e.sets) ? e.sets : []).filter((s) => s && s.done === true && !s.warmup && !s.testSet);
    if (e && e.warmupMarked) return list;
    const light = leadingLight(list);
    return list.filter((s, j) => !light.has(j));
  }
  return { workSets, leadingLight, num };
});
