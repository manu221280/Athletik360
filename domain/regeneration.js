(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'regeneration', function (need) {
  const workouts = need({ name: 'workouts', path: './workouts.js' });
  const progress = need({ name: 'progress', path: './progress.js' });
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
  const num = (v) => {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  // Die letzten 7 Tage einschließlich heute, älteste zuerst. Ungültiges Datum = leer.
  function lastDays(todayIso) {
    const t = at(todayIso);
    if (!Number.isFinite(t)) return [];
    const out = [];
    for (let i = 6; i >= 0; i--) out.push(isoOf(t - i * DAY));
    return out;
  }

  function evDay(o) {
    const o2 = o || {};
    const ffm = num(o2.ffmKg), target = num(o2.targetKcal), ex = num(o2.exerciseKcal);
    if (ffm === null || ffm <= 0 || target === null || ex === null) return null;
    return Math.round((target - ex) / ffm);
  }

  // Aktiver Trainingsverbrauch (Freigabe 1): gesamt minus Grundumsatz, nie unter 0.
  function activeKcal(s, bmrKcalPerDay) {
    const g = s && s.garmin;
    const total = g ? num(g.calories) : null;
    if (total === null) return null;
    const bmr = num(g.bmrCalories);
    if (bmr !== null) return Math.max(0, total - bmr);
    const perDay = num(bmrKcalPerDay), min = workouts.minutes(s);
    if (perDay === null || !Number.isFinite(min) || min <= 0) return null;
    return Math.max(0, total - perDay / 1440 * min);
  }

  // Je Tag: { iso, ev } mit ev = null, wenn nicht berechenbar.
  function dayEvs(o) {
    const sessions = Array.isArray(o.sessions) ? o.sessions : [];
    return lastDays(o.todayIso).map((iso) => {
      let kcal = 0, missing = false;
      for (const s of sessions) {
        if (!workouts.countsAsSession(s) || workouts.localDateOf(s.date) !== iso) continue;
        const a = activeKcal(s, o.bmrKcalPerDay);
        if (a === null) missing = true; else kcal += a;
      }
      const t = typeof o.targetFor === 'function' ? o.targetFor(iso) : o.targetKcal;
      const ev = missing ? null : evDay({ targetKcal: t, exerciseKcal: kcal, ffmKg: o.ffmKg });
      return { iso, ev, missing };
    });
  }

  function evWeek(o) {
    const days = dayEvs(o || {});
    // Streng: fehlt an einem Trainingstag die Uhr-kcal, gibt es keinen Wert.
    if (days.some((d) => d.missing)) return null;
    const ok = days.filter((d) => d.ev !== null);
    if (ok.length < 4) return null;
    const sum = ok.reduce((a, d) => a + d.ev, 0);
    return { value: Math.round(sum / ok.length), days: ok.length, missing: days.length - ok.length };
  }

  function evBand(value, sex) {
    if (sex !== 'f' || typeof value !== 'number' || !Number.isFinite(value)) return null;
    if (value >= 45) return 'ok';
    if (value >= 30) return 'reduced';
    return 'low';
  }

  function evLowDays(o) {
    const days = dayEvs(o || {});
    if (days.some((d) => d.missing)) return 0;
    return days.filter((d) => d.ev !== null && d.ev < 30).length;
  }

  function evLowHint(o) {
    return !!o && o.sex === 'f' && evLowDays(o) >= 4;
  }

  function inWindow(entries, todayIso) {
    const set = new Set(lastDays(todayIso));
    return (Array.isArray(entries) ? entries : []).filter((e) => e && set.has(workouts.localDateOf(e.date)));
  }

  function shortSleepDays(entries, todayIso) {
    const days = new Set();
    for (const e of inWindow(entries, todayIso)) {
      const h = num(e.sleepHours);
      if (h !== null && h < 7) days.add(workouts.localDateOf(e.date));
    }
    return days.size;
  }

  function sleepHint(entries, todayIso) {
    return shortSleepDays(entries, todayIso) >= 3;
  }

  function readinessLow(e) {
    if (!e) return false;
    const energy = num(e.energy), sleep = num(e.sleep), stress = num(e.stress);
    return (energy !== null && energy <= 2) || (sleep !== null && sleep <= 2) || (stress !== null && stress >= 4);
  }

  function lowDays(entries, todayIso) {
    const days = new Set();
    for (const e of inWindow(entries, todayIso)) if (readinessLow(e)) days.add(workouts.localDateOf(e.date));
    return days.size;
  }

  // Re-Test-Auslöser: letzter Wert einer Übung im Vergleich zum vorigen "schwächer" (progress.retestCompare,
  // dieselbe Funktion wie im Rückblick), oder die letzten zwei Vergleiche je sichtbar gesunken (gerundet unter 0 %).
  // Ein Eintrag mit suppressed (Pause, Krankheit, Verletzung, Taper, Planwechsel seit dem vorigen Re-Test) wird nicht gewertet.
  // Nur wenn der letzte Re-Test höchstens 42 Tage zurückliegt (Praxisregel).
  function retestTrigger(retests, todayIso) {
    const by = {};
    (Array.isArray(retests) ? retests : []).forEach((r, i) => {
      const v = r ? num(r.e1rm) : null;
      if (v === null || !r.exercise) return;
      (by[r.exercise] = by[r.exercise] || []).push({ d: String(r.date), v, i, sup: r.suppressed === true });
    });
    return Object.keys(by).some((k) => {
      const sorted = by[k].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : x.i - y.i));
      const n = sorted.length;
      if (n < 2) return false;
      // Zeitfenster: der letzte Re-Test dieser Übung liegt höchstens 42 Tage zurück.
      const gap = (at(todayIso) - at(sorted[n - 1].d)) / DAY;
      if (!Number.isFinite(gap) || gap > 42) return false;
      const last = sorted[n - 1], prev = sorted[n - 2];
      if (last.sup) return false;
      const c1 = progress.retestCompare(last.v, prev.v);
      if (c1 && c1.change === 'down') return true;
      if (n < 3 || prev.sup) return false;
      const c2 = progress.retestCompare(prev.v, sorted[n - 3].v);
      return !!c1 && !!c2 && c1.pct < 0 && c2.pct < 0;
    });
  }

  // R3-Auslöser einzeln (für den Begründungstext): Tagesform an mindestens 3 von 7 Tagen auffällig, Re-Test schwächer.
  function r3Causes(o) {
    const x = o || {};
    const deficit = num(x.deficitKcal);
    if (deficit === null || deficit <= 150) return null;
    const form = lowDays(x.entries, x.todayIso) >= 3, retest = retestTrigger(x.retests, x.todayIso);
    return form || retest ? { form, retest } : null;
  }

  function r3Check(o) {
    return r3Causes(o) !== null;
  }

  return { evDay, activeKcal, evWeek, evBand, evLowDays, evLowHint, shortSleepDays, sleepHint, readinessLow, r3Check, r3Causes, retestTrigger };
});
