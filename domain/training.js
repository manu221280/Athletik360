(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'training', function () {
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');

  function daysBetween(fromIso, toIso) {
    return Math.round((at(toIso) - at(fromIso)) / DAY);
  }

  const PAUSE_REASONS = ['frei', 'krank', 'verletzt', 'unbekannt'];

  function comebackFactor(days, cautious) {
    if (typeof days !== 'number' || !Number.isFinite(days)) return null;
    if (days < (cautious ? 14 : 28)) return 1;
    if (days < 90) return 0.8;
    return null;
  }

  function comebackKg(kg, days, stepSize, cautious) {
    const f = comebackFactor(days, cautious);
    if (f === null || typeof kg !== 'number' || !Number.isFinite(kg) || kg <= 0) return null;
    if (f === 1) return kg;
    const s = typeof stepSize === 'number' && stepSize > 0 ? stepSize : 2.5;
    const n = Math.floor(kg * f / s + 1e-9) * s;
    return Math.max(0, Math.round(n * 100) / 100);
  }

  function pauseReasonFor(list, since) {
    if (!Array.isArray(list) || !since) return null;
    const e = list.find((x) => x && x.since === since);
    return e && PAUSE_REASONS.indexOf(e.reason) >= 0 ? e.reason : null;
  }

  function withPauseReason(list, since, reason) {
    const base = Array.isArray(list) ? list.filter((x) => x && typeof x === 'object' && typeof x.since === 'string') : [];
    if (PAUSE_REASONS.indexOf(reason) < 0 || !since) return base;
    const out = base.filter((x) => !(x && x.since === since));
    out.push({ since, reason });
    out.sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
    return out.slice(-20);
  }

  function pauseCautious(reason) {
    return reason !== 'frei';
  }

  // S2D Punkt 2: ein Zahlenleser für kg, Wiederholungen und RIR (Komma, führende Null, Leerzeichen).
  function parseNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (v === null || v === undefined) return null;
    const t = String(v).trim().replace(',', '.');
    // Prüferbefund B3: nur Dezimalzahlen (kein 0x10, 1e3, Infinity).
    if (!/^[+-]?\d*\.?\d+$/.test(t)) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  // S2D Punkt 3: Übungsnamen vergleichen, getrimmt und ohne Groß und Kleinschreibung. Gespeichert bleibt der Name, wie er ist.
  function nameKey(x) { return String(x === null || x === undefined ? '' : x).trim().toLowerCase(); }
  function e1rm(kg, reps, rir) {
    if (typeof kg !== 'number' || !Number.isFinite(kg) || kg <= 0) return null;
    // Schätzung nur aus Sätzen mit 1 bis 10 Wiederholungen (Prüfregel 6)
    if (!Number.isInteger(reps) || reps < 1 || reps > 10) return null;
    let r = 0;
    if (rir !== '' && rir !== null && rir !== undefined) {
      r = parseNum(rir);
      if (r === null || r < 0) r = 0;
    }
    return kg * (1 + (reps + r) / 30);
  }

  function plateau(entries, todayIso) {
    const no = { plateau: false, best: null };
    const list = (entries || [])
      .filter((e) => e && typeof e.value === 'number' && Number.isFinite(e.value) && e.date)
      .map((e) => ({ age: daysBetween(e.date, todayIso), date: e.date, value: e.value }))
      .filter((e) => e.age >= 0 && e.age <= 84)
      .sort((a, b) => b.age - a.age);
    const old = list.filter((e) => e.age >= 57);
    const neu = list.filter((e) => e.age <= 56);
    if (!old.length || neu.length < 6) return no;
    const bestNew = Math.max(...neu.map((e) => e.value));
    const bestOld = Math.max(...old.map((e) => e.value));
    // Keine Lücke >= 14 Tage vom letzten alten Eintrag bis zum neuesten Eintrag und bis heute
    const chain = [old[old.length - 1]].concat(neu);
    for (let i = 1; i < chain.length; i++) if (chain[i - 1].age - chain[i].age >= 14) return { plateau: false, best: bestNew };
    if (chain[chain.length - 1].age >= 14) return { plateau: false, best: bestNew };
    return { plateau: bestNew < bestOld * 1.01, best: bestNew };
  }

  return { daysBetween, comebackFactor, comebackKg, e1rm, plateau, PAUSE_REASONS, pauseReasonFor, withPauseReason, pauseCautious , parseNum, nameKey };
});
