(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'trend', function (need) {
  const DAY_MS = 86400000;

  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return NaN;
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  }

  // Gewichtsmessungen mit Tagesabstand zum Datum (<= 0), nur im Fenster [-back, 0]
  function points(markers, dateIso, back) {
    const end = dayNumber(dateIso);
    const out = [];
    for (const m of markers || []) {
      if (!m || typeof m.weight !== 'number' || !Number.isFinite(m.weight)) continue;
      const rel = dayNumber(m.date) - end;
      if (Number.isFinite(rel) && rel <= 0 && rel >= -back) out.push({ rel, kg: m.weight });
    }
    return out;
  }

  function weightFor(markers, dateIso) {
    const pts = points(markers, dateIso, 27);
    const recent = pts.filter((p) => p.rel >= -6);
    if (recent.length) {
      return { kg: recent.reduce((s, p) => s + p.kg, 0) / recent.length, source: 'avg7d' };
    }
    if (!pts.length) return null;
    const last = pts.reduce((a, b) => (b.rel > a.rel ? b : a));
    return { kg: last.kg, source: 'latest28d' };
  }

  function bodyFatFor(markers, dateIso) {
    const end = dayNumber(dateIso);
    let best = null;
    for (const m of markers || []) {
      if (!m || typeof m.bodyFat !== 'number' || !Number.isFinite(m.bodyFat)) continue;
      if (m.bodyFat < 3 || m.bodyFat > 60) continue;
      const rel = dayNumber(m.date) - end;
      if (!Number.isFinite(rel) || rel > 0 || rel < -27) continue;
      if (!best || rel > best.rel) best = { pct: m.bodyFat, rel };
    }
    return best;
  }

  return { weightFor, bodyFatFor };
});
