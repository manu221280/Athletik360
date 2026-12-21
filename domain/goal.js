(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'goal', function () {
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);

  // Echtes Kalenderdatum im Format JJJJ-MM-TT (kein 31.02.).
  function validDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  function pace(currentKg, targetKg, todayIso, targetDateIso) {
    const bad = { status: 'invalid', weeks: null, neededPct: null, dateAt1Pct: null };
    if (!ok(currentKg) || !ok(targetKg) || currentKg <= 0 || targetKg <= 0) return bad;
    if (!validDate(todayIso) || !validDate(targetDateIso)) return bad;
    const t0 = at(todayIso), t1 = at(targetDateIso);
    if (!Number.isFinite(t0) || !Number.isFinite(t1)) return bad;
    if (targetKg >= currentKg) return { status: 'reached', weeks: null, neededPct: null, dateAt1Pct: null };
    const days = Math.round((t1 - t0) / DAY);
    if (days <= 0) return { status: 'past', weeks: null, neededPct: null, dateAt1Pct: null };
    const weeks = days / 7;
    const neededPct = (currentKg - targetKg) / currentKg * 100 / weeks;
    const perWeekKg = currentKg * 0.01;
    const daysAt1 = Math.ceil((currentKg - targetKg) / perWeekKg * 7 - 1e-9);
    const dateAt1Pct = new Date(t0 + daysAt1 * DAY).toISOString().slice(0, 10);
    // Praxisregel: unter 0,25 % sehr langsam, 0,25 bis 1 % gesund, über 1 % zu schnell (Obergrenze gestützt durch Garthe 2011).
    // Stufe nach dem Wert, den die App anzeigt (eine Nachkommastelle), damit Zahl und Text zusammenpassen.
    const shown = Number(neededPct.toFixed(1));
    const status = shown > 1 ? 'tooFast' : shown < 0.25 ? 'slow' : 'ok';
    return { status, weeks, neededPct, dateAt1Pct };
  }

  return { pace, validDate };
});
