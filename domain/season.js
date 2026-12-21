(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'season', function (need) {
  const DAY = 86400000;
  const MAX_UPCOMING = 12;
  const PRIORITIES = ['A', 'B', 'C'];
  const KINDS = ['endurance', 'match', 'strength'];
  // Tage vor dem Termin, in denen der Taper-Hinweis (T6) gilt.
  const TAPER_DAYS = { endurance: 14, match: 7, strength: 7 };

  // Kalendertage in Ortszeit als 'YYYY-MM-DD'. Mittag UTC vermeidet Sommerzeit-Sprünge.
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const addDays = (iso, n) => new Date(at(iso) + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (fromIso, toIso) => Math.round((at(toIso) - at(fromIso)) / DAY);

  // Echtes Kalenderdatum (2027-02-31 ist ungültig).
  function isValidIso(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const t = at(s);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
  }

  // Kommende Termine: date >= heute, nach Datum sortiert (stabil). Ungültige Einträge fallen heraus.
  function upcomingEvents(events, todayIso) {
    if (!Array.isArray(events) || !isValidIso(todayIso)) return [];
    return events
      .filter((e) => e && isValidIso(e.date) && e.date >= todayIso)
      .map((e, i) => ({ e, i }))
      .sort((a, b) => (a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : a.i - b.i))
      .map((x) => x.e);
  }

  // R-Termine: Prüfung beim Anlegen. `existing` (optional) dient dem Limit von 12 kommenden Terminen.
  function validateEvent(ev, todayIso, existing) {
    if (!ev || typeof ev !== 'object') return { ok: false, error: 'Termin fehlt.' };
    if (!isValidIso(todayIso)) return { ok: false, error: 'Ungültiges Heute-Datum' };
    if (typeof ev.id !== 'string' || ev.id === '') return { ok: false, error: 'Termin braucht eine ID.' };
    const name = typeof ev.name === 'string' ? ev.name.trim() : '';
    if (name.length < 1 || name.length > 40) return { ok: false, error: 'Der Name braucht 1 bis 40 Zeichen.' };
    if (!isValidIso(ev.date)) return { ok: false, error: 'Bitte ein gültiges Datum eingeben.' };
    if (ev.date <= todayIso) return { ok: false, error: 'Das Datum muss mindestens morgen sein.' };
    if (!PRIORITIES.includes(ev.priority)) return { ok: false, error: 'Bitte die Priorität A, B oder C wählen.' };
    if (!KINDS.includes(ev.kind)) return { ok: false, error: 'Bitte die Art des Termins wählen.' };
    if (Array.isArray(existing) && upcomingEvents(existing, todayIso).filter((e) => e.id !== ev.id).length >= MAX_UPCOMING) {
      return { ok: false, error: 'Höchstens 12 kommende Termine.' };
    }
    return { ok: true };
  }

  // Frühester kommender Termin, optional nach Priorität und Art gefiltert.
  function nextEvent(events, todayIso, opts) {
    const o = opts || {};
    return upcomingEvents(events, todayIso).find((e) => (!o.priority || e.priority === o.priority) && (!o.kind || e.kind === o.kind)) || null;
  }

  // T6: Taper-Hinweis. Gilt für jeden kommenden A-Termin im Fenster; bei mehreren der nächste (kleinste daysUntil).
  function taperInfo(events, todayIso) {
    let ev = null, n = 0;
    for (const e of upcomingEvents(events, todayIso)) {
      if (e.priority !== 'A' || !KINDS.includes(e.kind)) continue;
      const d = daysBetween(todayIso, e.date);
      if (d <= TAPER_DAYS[e.kind] && (ev === null || d < n)) { ev = e; n = d; }
    }
    if (!ev) return null;
    const inN = n === 1 ? '1 Tag' : n + ' Tagen';
    let text;
    if (n === 0) text = 'Heute: ' + String(ev.name).trim() + '. Viel Erfolg!';
    else if (ev.kind === 'endurance') text = 'Wettkampf in ' + inN + ': Trainingsumfang (Laufen, Radfahren, Kraft) um etwa 40 bis 60 % senken. Intensität und Häufigkeit bleiben.';
    else if (ev.kind === 'match') text = 'Spiel in ' + inN + ': in der letzten Woche den Umfang etwas senken, Gewicht halten.';
    else text = 'Kraftwettkampf in ' + inN + ': Umfang um etwa 40 % senken. Schwere Kreuzheben zuletzt etwa 7 Tage, Kniebeugen 6 Tage, Bankdrücken 4 Tage vorher.';
    return { event: ev, daysUntil: n, kind: ev.kind, text };
  }

  // Taperfenster eines A-Termins inklusive Termintag (für S7).
  function inTaper(events, todayIso) {
    return taperInfo(events, todayIso) !== null;
  }

  const LABELS = {
    general: 'Vorbereitung (allgemein)',
    specific: 'Vorbereitung (speziell)',
    taper: 'Wettkampfperiode: Taper',
    transition: 'Übergang'
  };

  // T8: Perioden rückwärts vom nächsten A-Termin der Art Ausdauer. Längen sind eine Praxisregel der App.
  function phasesBackward(events, todayIso) {
    const ev = nextEvent(events, todayIso, { priority: 'A', kind: 'endurance' });
    if (!ev) return null;
    const days = daysBetween(todayIso, ev.date);
    const L = Math.floor(days / 7);
    const shortened = L < 14;
    const taperFrom = addDays(ev.date, -14);
    const clamp = (iso) => (iso < todayIso ? todayIso : iso);
    // Wochen der speziellen Vorbereitung: 6, ab L < 8 weniger, mindestens 4. Unter 6 Wochen Vorlauf gibt es nur den Taper.
    let specWeeks = 0;
    if (L >= 8) specWeeks = 6; else if (L >= 6) specWeeks = L - 2;
    const phases = [];
    if (specWeeks > 0) {
      const specFrom = addDays(taperFrom, -7 * specWeeks);
      const hasGeneral = L >= 8 && specFrom > todayIso;
      if (hasGeneral) phases.push({ id: 'general', label: LABELS.general, from: todayIso, to: addDays(specFrom, -1) });
      phases.push({ id: 'specific', label: LABELS.specific, from: hasGeneral ? specFrom : todayIso, to: addDays(taperFrom, -1) });
    }
    phases.push({ id: 'taper', label: LABELS.taper, from: clamp(taperFrom), to: ev.date });
    phases.push({ id: 'transition', label: LABELS.transition, from: addDays(ev.date, 1), to: addDays(ev.date, 14) });

    // Überlappung: Der Taper des nächsten Termins gilt vor dem Übergang nach einem vergangenen Termin.
    const inPhase = (id) => phases.some((p) => p.id === id && todayIso >= p.from && todayIso <= p.to);
    const afterPast = (Array.isArray(events) ? events : []).some((e) => e && e.priority === 'A' && e.kind === 'endurance' && isValidIso(e.date)
      && e.date < todayIso && daysBetween(e.date, todayIso) <= 14);
    let current = null;
    if (inPhase('taper')) current = 'taper';
    else if (afterPast) current = 'transition';
    else {
      const hit = phases.find((p) => p.id !== 'transition' && todayIso >= p.from && todayIso <= p.to);
      if (hit) current = hit.id;
    }
    return {
      event: ev,
      phases,
      current,
      weeksLead: L,
      shortened,
      hint: shortened && L >= 1 && current !== 'taper' ? 'Dein Aufbau ist verkürzt: ' + L + ' statt 14 Wochen. Steigere den Umfang behutsam.' : null
    };
  }

  // T8: Übergang 1 bis 14 Tage nach dem letzten A-Ausdauertermin, auch ohne weiteren Termin. Der Taper des nächsten A-Termins gilt vor dem Übergang.
  function transitionInfo(events, todayIso) {
    if (!Array.isArray(events) || !isValidIso(todayIso)) return null;
    const past = events.filter((e) => e && e.priority === 'A' && e.kind === 'endurance' && isValidIso(e.date)
      && e.date < todayIso && daysBetween(e.date, todayIso) <= 14).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!past) return null;
    const r = phasesBackward(events, todayIso);
    if (r && r.current === 'taper') return null;
    return { event: past, to: addDays(past.date, 14) };
  }

  return { transitionInfo, validateEvent, upcomingEvents, nextEvent, taperInfo, inTaper, phasesBackward };
});
