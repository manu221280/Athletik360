(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'stats', function (need) {
  const workouts = need({ name: 'workouts', path: './workouts.js' });
  const load = need({ name: 'load', path: './load.js' });
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const daysBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);
  // Gleiche Regel wie isWorkSet in index.html (kein Aufwärm-, kein Testsatz); hier kopiert, damit das Modul rein bleibt.
  const isWorkSet = (st) => !(st && (st.warmup || st.testSet));
  const num = (v) => {
    const n = Number(String(v === null || v === undefined ? '' : v).trim().replace(',', '.'));
    return String(v === null || v === undefined ? '' : v).trim() !== '' && Number.isFinite(n) ? n : null;
  };

  // Zählregel Z1: eine einzige Quelle in domain/workouts.js.
  const countsAsSession = workouts.countsAsSession;
  const hasDone = (s) => (s.exercises || []).some((e) => ((e && e.sets) || []).some((x) => x && x.done === true));

  function summary(sessions, todayIso, days) {
    const r = { trainings: 0, strength: 0, sets: 0, volumeKg: 0, minutes: 0, load: 0, loadMissing: 0 };
    for (const s of sessions || []) {
      if (!s || !s.date) continue;
      const ago = daysBetween(s.date, todayIso);
      if (!Number.isFinite(ago) || ago < 0 || ago >= days) continue;
      if (!countsAsSession(s)) continue;
      const ld = load.sessionLoad(s);
      // P6 Karte 3: Der Sportblock zählt nur für die Belastung, nicht als Training und nicht für die Zeit.
      if (workouts.isAthleticBlock(s)) { if (ld !== null) r.load += ld; continue; }
      r.trainings++;
      if (ld === null) r.loadMissing++; else r.load += ld;
      const m = num(s.duration);
      if (m !== null && m > 0) r.minutes += m;
      if (s.type !== 'kraft') continue;
      // „Davon Kraft“ = Regel Z2: nur mit mindestens einem abgehakten Satz.
      if (hasDone(s)) r.strength++;
      for (const e of (s.exercises || [])) for (const st of ((e && e.sets) || [])) {
        if (!st || st.done !== true || !isWorkSet(st)) continue;
        r.sets++;
        const kg = num(st.kg), reps = num(st.reps);
        if (kg !== null && reps !== null && kg > 0 && reps > 0) r.volumeKg += kg * reps;
      }
    }
    r.volumeKg = Math.round(r.volumeKg * 100) / 100;
    r.minutes = Math.round(r.minutes);
    r.load = Math.round(r.load * 100) / 100;
    return r;
  }

  function compare(sessions, todayIso, days) {
    const before = Date.parse(todayIso + 'T12:00:00Z') - days * DAY;
    const beforeIso = Number.isFinite(before) ? new Date(before).toISOString().slice(0, 10) : todayIso;
    return { now: summary(sessions, todayIso, days), before: summary(sessions, beforeIso, days) };
  }

  // Kalenderwoche: Montag bis heute, verglichen mit den gleichen Wochentagen der Vorwoche.
  function compareWeek(sessions, todayIso) {
    const t = at(todayIso);
    if (!Number.isFinite(t)) return { days: 7, now: summary(sessions, todayIso, 7), before: summary(sessions, todayIso, 7) };
    const days = ((new Date(t).getUTCDay() + 6) % 7) + 1;
    const beforeIso = new Date(t - 7 * DAY).toISOString().slice(0, 10);
    return { days, now: summary(sessions, todayIso, days), before: summary(sessions, beforeIso, days) };
  }

  return { summary, compare, compareWeek };
});
