(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'load', function (need) {
  const workouts = need({ name: 'workouts', path: './workouts.js' });
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');

  // Zählregel Z1 und Dauer: eine einzige Quelle in domain/workouts.js.
  const countsAsSession = workouts.countsAsSession;
  const minutes = workouts.minutes;

  // Gültige sRPE: endliche Zahl 0 bis 10, sonst null.
  function srpeOf(s) {
    const v = s && s.srpe;
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
  }

  // Z5: geringe Anstrengung. Gültige sRPE <= 4, oder importierte Garmin-Einheit vom Typ Gehen oder Wandern ohne gültige sRPE.
  // Solche Einheiten zählen für Statistik und Belastung, aber nicht für lang und sehr lang und lösen keine Tipps N3 und F2 aus.
  function isLowEffort(s) {
    if (!s) return false;
    const r = srpeOf(s);
    if (r !== null) return r <= 4;
    return isGarminWalk(s);
  }

  // Garmin-Import vom Typ Gehen oder Wandern (ohne Blick auf sRPE).
  function isGarminWalk(s) {
    if (!s || !s.garmin) return false;
    const t = String(s.garmin.activityType || '').toLowerCase();
    return t.includes('walk') || t.includes('hik');
  }

  // Bewegungszuschlag: nur Gehen/Wandern ohne gültige Anstrengungsangabe.
  function isWalkWithoutEffort(s) {
    return !!s && srpeOf(s) === null && isGarminWalk(s);
  }

  // P6: Sportblock (block 'sport', Karte 3). Ohne Anstrengung keine Belastung und nie lang oder sehr lang (R11).
  const isSportBlock = (s) => workouts.isAthleticBlock(s);
  function isSportWithoutEffort(s) { return isSportBlock(s) && srpeOf(s) === null; }

  // T1: Session-Last = sRPE × Minuten.
  function sessionLoad(s) {
    if (!countsAsSession(s)) return null;
    const r = srpeOf(s), m = minutes(s);
    if (r === null || m <= 0) return null;
    return r * m;
  }

  // G2-Woche: Montag bis heute.
  function weekLoad(sessions, todayIso) {
    const out = { sum: 0, count: 0, missing: 0 };
    const t = at(todayIso);
    if (!Number.isFinite(t)) return out;
    const back = (new Date(t).getUTCDay() + 6) % 7;
    for (const s of sessions || []) {
      if (!s || !s.date || !countsAsSession(s)) continue;
      const ago = Math.round((t - at(s.date)) / DAY);
      if (!Number.isFinite(ago) || ago < 0 || ago > back) continue;
      out.count++;
      const l = sessionLoad(s);
      if (l === null) out.missing++; else out.sum += l;
    }
    return out;
  }

  // Ab LONG_MIN Minuten gilt ein Tag als lang (auch Schwelle für den Satz „Bei viel Ausdauer über die Woche“, Regel 8).
  const LONG_MIN = 120;
  const typeOf = (min) => (min >= 180 ? 'veryLong' : min >= LONG_MIN ? 'long' : min >= 10 ? 'normal' : 'rest');

  // M5, M5a, M5b. plannedMinutes: übliche Dauer des geplanten Plans oder null.
  // planned: null oder { minutes, strengthOnly }; eine bloße Zahl gilt als { minutes: n, strengthOnly: false }.
  function dayType(sessions, todayIso, planned) {
    const pl = typeof planned === 'number' ? { minutes: planned, strengthOnly: false } : planned;
    const today = (sessions || []).filter((s) => s && s.date === todayIso && countsAsSession(s));
    if (!today.length) {
      const p = pl && typeof pl.minutes === 'number' && Number.isFinite(pl.minutes) ? pl.minutes : null;
      if (p !== null && p >= 10) {
        const so = !!pl.strengthOnly;
        let t = typeOf(p);
        if (so && (t === 'long' || t === 'veryLong')) t = 'normal';
        return { type: t, minutes: p, strengthOnly: so, planned: true, load: null };
      }
      return { type: 'rest', minutes: 0, strengthOnly: false, planned: false, load: null };
    }
    let total = 0, effective = 0, load = 0, hasLoad = false, lowMinutes = 0, sportNoEffortMinutes = 0, noBlock = 0;
    for (const s of today) {
      const m = minutes(s);
      total += m;
      // Z5: Einheiten mit geringer Anstrengung zählen nicht für lang und sehr lang. R11: Sportblock ohne Anstrengung auch nicht.
      if (isSportWithoutEffort(s)) sportNoEffortMinutes += m;
      else if (isLowEffort(s)) lowMinutes += m;
      else { effective += m; if (!isSportBlock(s)) noBlock += m; }
      const l = sessionLoad(s);
      if (l !== null) { load += l; hasLoad = true; }
    }
    const strengthOnly = today.every((s) => s.type === 'kraft');
    let type = effective >= 180 ? 'veryLong' : effective >= LONG_MIN ? 'long' : 'normal';
    if (strengthOnly && (type === 'long' || type === 'veryLong')) type = 'normal';
    // R12: Tagestyp ohne Sportblöcke, damit ein Sportblock keine Kohlenhydrat- und Trinktipps auslöst.
    // S1m: isSportBlock = workouts.isAthleticBlock; eine Ausdauer-Einheit im Sportblock zählt wie ohne Block (Regel 8).
    let typeNoBlock = noBlock >= 180 ? 'veryLong' : noBlock >= LONG_MIN ? 'long' : 'normal';
    if (strengthOnly && (typeNoBlock === 'long' || typeNoBlock === 'veryLong')) typeNoBlock = 'normal';
    return { type, typeNoBlock, minutes: total, effectiveMinutes: effective, lowMinutes, sportNoEffortMinutes, strengthOnly, planned: false, load: hasLoad ? load : null };
  }

  // M5b: Median der Dauer der letzten bis zu 5 zählenden Einheiten des Plans (gerade Anzahl: Mittel der beiden mittleren Werte).
  // S2D Punkt 1: dieselbe Zuordnung wie „zuletzt“ (workouts.matchesPlan). Ein Plan als Objekt oder nur die planId.
  function usualMinutes(sessions, planOrId, plans) {
    const plan = planOrId && typeof planOrId === 'object' ? planOrId : { id: planOrId, name: null };
    if (plan.id === null || plan.id === undefined || plan.id === '') return null;
    const list = (sessions || []).filter((s) => s && workouts.matchesPlan(s, plan, plans) && countsAsSession(s));
    if (!list.length) return null;
    list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.created || '').localeCompare(String(a.created || '')));
    const m = list.slice(0, 5).map(minutes).sort((a, b) => a - b);
    const h = m.length >> 1;
    return Math.round(m.length % 2 ? m[h] : (m[h - 1] + m[h]) / 2);
  }

  // Heutige zählende Einheiten als { type, minutes, srpe } (srpe ungültig = null), für die Ernährungskarte.
  function todaySessions(sessions, todayIso) {
    return (sessions || []).filter((s) => s && s.date === todayIso && countsAsSession(s))
      .map((s) => ({ type: s.type, minutes: minutes(s), srpe: srpeOf(s), low: isLowEffort(s), ...(isSportBlock(s) ? { block: 'sport' } : {}) }));
  }

  return { LONG_MIN, isLowEffort, isWalkWithoutEffort, isSportBlock, isSportWithoutEffort, sessionLoad, weekLoad, dayType, usualMinutes, todaySessions };
});
