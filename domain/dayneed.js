(function (root, name, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { workouts: require('./workouts.js'), load: require('./load.js') }
    : { workouts: root.A360.workouts, load: root.A360.load };
  const mod = factory(deps);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'dayneed', function ({ workouts, load }) {
  // Paket B: Tagesbedarf = Grundumsatz × Alltagsfaktor + Aufwand der Einheiten des Tages.
  // MET-Werte: 2024 Adult Compendium of Physical Activities (Herrmann 2024, PMID 38242596, Erwachsene 19 bis 59 Jahre).
  // Codes: Rad 01015, 01016, 01017; Lauf 12028, 12020, 12060; Schwimmen 18240, 18290, 18230;
  // Kraft 02054, 02052, 02050; Ausdauer allgemein 02030, 02048, 02049. Die Wahl der Codes je Stufe ist eine Praxisregel.
  const MET = {
    rad: { leicht: 4.3, mittel: 7.0, hart: 9.0 },
    lauf: { leicht: 6.5, mittel: 7.5, hart: 10.5 },
    schwimmen: { leicht: 5.8, mittel: 8.0, hart: 9.8 },
    kraft: { leicht: 3.5, mittel: 5.0, hart: 6.0 },
    ausdauer: { leicht: 3.5, mittel: 5.0, hart: 9.0 },
  };
  const KINDS = ['rad', 'lauf', 'schwimmen', 'ausdauer'];
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const r50 = (x) => Math.round(x / 50) * 50;
  function shiftDay(iso, n) { return new Date(at(iso) + n * DAY).toISOString().slice(0, 10); }
  function weekday(iso) { const t = at(iso); return Number.isFinite(t) ? (Math.floor(t / DAY) + 3) % 7 : null; }

  // Praxisregel (dieselbe Grenze wie isLowEffort): bis 4 leicht, 5 bis 6 mittel, ab 7 hart, ohne Angabe mittel.
  function effortStage(srpe) {
    const n = Number(srpe);
    if (srpe === null || srpe === undefined || srpe === '' || !Number.isFinite(n)) return 'mittel';
    return n <= 4 ? 'leicht' : n <= 6 ? 'mittel' : 'hart';
  }
  function sessionKcal(kind, minutes, srpe, kg) {
    const m = MET[kind] || MET.ausdauer;
    if (!(minutes > 0) || !(kg > 0)) return 0;
    return (m[effortStage(srpe)] - 1) * kg * minutes / 60;
  }
  function kindOf(s) {
    if (!s) return 'ausdauer';
    if (s.type === 'kraft') return 'kraft';
    const g = String((s.garmin && s.garmin.activityType) || '').toLowerCase();
    const t = String(s.title || '').toLowerCase();
    const has = (re) => re.test(g) || re.test(t);
    if (has(/cycl|bik|rad|bike|ride/)) return 'rad';
    if (has(/swim|schwimm/)) return 'schwimmen';
    if (has(/run|lauf|jogg/)) return 'lauf';
    return 'ausdauer';
  }
  // Gezählt wie der Bewegungszuschlag (Regel 8): Z1, nicht Gehen ohne Anstrengung, kein Sportblock ohne Anstrengung.
  function counted(s) {
    return workouts.countsAsSession(s) && !load.isWalkWithoutEffort(s) && !load.isSportWithoutEffort(s);
  }
  function logged(dateIso, sessions) {
    return (sessions || []).filter((s) => s && s.date === dateIso && counted(s))
      .map((s) => ({ kind: kindOf(s), minutes: workouts.minutes(s), srpe: s.srpe, source: 'log' }));
  }
  function validEntry(e) {
    return !!e && Number.isInteger(e.day) && e.day >= 0 && e.day <= 6 && KINDS.includes(e.kind) && Number.isFinite(e.minutes) && e.minutes >= 10 && e.minutes <= 600;
  }
  // Geplante Einheiten eines Tages ab heute. Heute fällt eine Art weg, sobald sie eingetragen ist.
  function plannedFor(dateIso, o) {
    const { enduranceWeek, plans, sessions, todayIso } = o || {};
    if (!todayIso || dateIso < todayIso) return [];
    const wd = weekday(dateIso);
    const done = dateIso === todayIso ? new Set(logged(dateIso, sessions).map((x) => x.kind)) : new Set();
    // Prüfer Paket B: Eingetragene Ausdauer unbekannter Art kann jede geplante Ausdauer von heute sein, sie zählt nicht doppelt.
    if (done.has('ausdauer')) for (const k of KINDS) if (k !== 'kraft') done.add(k);
    const out = [];
    for (const p of plans || []) {
      if (!p || !Array.isArray(p.days) || p.days.indexOf(wd) < 0 || p.archived === true) continue;
      const m = Number.isFinite(p.usualMinutes) ? p.usualMinutes : load.usualMinutes(sessions, p, (o && o.planPool) || plans); // S2D Prüferbefund B1
      if (!(m >= 10) || done.has('kraft')) continue;
      out.push({ kind: 'kraft', minutes: m, srpe: null, source: 'plan' });
    }
    for (const e of enduranceWeek || []) {
      if (!validEntry(e) || e.day !== wd || done.has(e.kind)) continue;
      out.push({ kind: e.kind, minutes: e.minutes, srpe: e.srpe, source: 'plan' });
    }
    return out;
  }
  function dayNeed(o) {
    const { bmrKcal, pal, kg, dateIso, todayIso, sessions } = o;
    const alltag = r50(bmrKcal * pal);
    const raw = logged(dateIso, sessions).concat(plannedFor(dateIso, o));
    const items = raw.map((x) => Object.assign({}, x, { kcal: sessionKcal(x.kind, x.minutes, x.srpe, kg) }));
    const sum = items.reduce((a, x) => a + x.kcal, 0);
    return { kcal: r50(bmrKcal * pal + sum), alltag, items: items.map((x) => Object.assign({}, x, { kcal: r50(x.kcal) })) };
  }
  function weekNeed(o) {
    const wd = weekday(o.dateIso);
    const mon = shiftDay(o.dateIso, -wd);
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += dayNeed(Object.assign({}, o, { dateIso: shiftDay(mon, i) })).kcal;
    return r50(sum / 7);
  }
  return { MET, KINDS, effortStage, sessionKcal, kindOf, plannedFor, dayNeed, weekNeed, shiftDay, weekday, validEntry };
});
