(function (root, name, factory) {
  const deps = typeof module === 'object' && module.exports
    ? { dayneed: require('./dayneed.js') }
    : { dayneed: root.A360.dayneed };
  const mod = factory(deps);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'weekplan', function ({ dayneed }) {
  // D4: Der Wochenplan hat kein eigenes Feld für Kraft und Ausdauer. Er zeigt und schreibt die vorhandenen Felder
  // (eine Quelle, Regel 8): Kraftplan = Wochentage des Plans, Ausdauer = „Ausdauer pro Woche“, Pause = trainingSettings.pauseDays.
  // So rechnen Heute, Training und der Tagesbedarf mit denselben Daten. Eine Pause ist nur eine Planung, kein Hinweis auf Erholung.
  const okDay = (d) => Number.isInteger(d) && d >= 0 && d <= 6;
  const active = (p) => !!p && typeof p === 'object' && typeof p.id === 'string' && p.archived !== true;

  function sanitizePauseDays(x) {
    return Array.isArray(x) ? Array.from(new Set(x.filter(okDay))).sort((a, b) => a - b) : [];
  }

  // Reihenfolge wie bisher auf Heute (todayPick): der erste aktive Plan mit diesem Tag.
  function dayState(wd, plans, enduranceWeek, pauseDays) {
    if (!okDay(wd)) return { kind: 'none' };
    const p = (Array.isArray(plans) ? plans : []).find((x) => active(x) && Array.isArray(x.days) && x.days.indexOf(wd) >= 0);
    if (p) return { kind: 'plan', planId: p.id };
    const entries = (Array.isArray(enduranceWeek) ? enduranceWeek : []).filter((e) => dayneed.validEntry(e) && e.day === wd);
    if (entries.length) return { kind: 'endurance', entries };
    if (sanitizePauseDays(pauseDays).indexOf(wd) >= 0) return { kind: 'pause' };
    return { kind: 'none' };
  }

  // Gibt den neuen Stand zurück oder null, wenn die Wahl nicht gültig ist. Ändert die Eingabe nicht.
  // Pläne ändern sich nur im Feld days, archivierte Pläne gar nicht. opts.visibleIds: nur diese Pläne zeigt der
  // Wochenplan (aktives Programm); nur sie ändern sich (Prüfer W1). Bei der Wahl eines Kraftplans bleibt
  // „Ausdauer pro Woche“ für diesen Tag stehen, wie bisher zählen beide für den Tagesbedarf (Prüfer W2).
  function setDay(wd, choice, st, opts) {
    const vis = opts && Array.isArray(opts.visibleIds) ? new Set(opts.visibleIds) : null;
    const shown = (p) => active(p) && (!vis || vis.has(p.id));
    if (!okDay(wd) || !choice || typeof choice !== 'object') return null;
    const plans = Array.isArray(st && st.plans) ? st.plans : [];
    const ew = Array.isArray(st && st.enduranceWeek) ? st.enduranceWeek : [];
    const pause = sanitizePauseDays(st && st.pauseDays);
    const sameDay = ew.filter((e) => e && e.day === wd && dayneed.validEntry(e));
    let keepEw = null;
    if (choice.kind === 'plan') {
      if (!plans.some((p) => shown(p) && p.id === choice.planId)) return null;
    } else if (choice.kind === 'endurance') {
      if (choice.entry) {
        const e = { day: wd, kind: choice.entry.kind, minutes: Number(choice.entry.minutes), srpe: Number(choice.entry.srpe) };
        if (!dayneed.validEntry(e) || !(Number.isInteger(e.srpe) && e.srpe >= 1 && e.srpe <= 10)) return null;
        // D4b Regel 10: Bearbeiten ersetzt nur den ersten Eintrag des Tages; weitere Einheiten desselben Tages bleiben.
        keepEw = [e].concat(sameDay.slice(1));
        if (ew.filter((x) => x && x.day !== wd && dayneed.validEntry(x)).length + keepEw.length > EW_MAX) return null;
      } else {
        if (!sameDay.length) return null;
        keepEw = sameDay;
      }
    } else if (choice.kind !== 'pause' && choice.kind !== 'none') return null;
    const nextPlans = plans.map((p) => {
      if (!shown(p)) return p;
      const days = (Array.isArray(p.days) ? p.days : []).filter((d) => d !== wd);
      if (choice.kind === 'plan' && p.id === choice.planId) days.push(wd);
      days.sort((a, b) => a - b);
      return Object.assign({}, p, { days });
    });
    const nextEw = choice.kind === 'plan' ? ew.slice() : ew.filter((e) => !(e && e.day === wd)).concat(keepEw || []);
    const nextPause = pause.filter((d) => d !== wd).concat(choice.kind === 'pause' ? [wd] : []).sort((a, b) => a - b);
    return { plans: nextPlans, enduranceWeek: nextEw, pauseDays: nextPause };
  }

  // D4b: Kürzel für die Wochenzeile. Körper-Pläne als OK, UK, GK; sonst die ersten zwei Buchstaben des Namens.
  const KIND_LONG = { rad: 'Rad', lauf: 'Lauf', schwimmen: 'Schwimmen', ausdauer: 'Andere Ausdauer' };
  const KIND_SHORT = { rad: 'Rad', lauf: 'Lauf', schwimmen: 'Schw', ausdauer: 'Aus' };
  const EW_MAX = 14;
  function shortLabel(name) {
    const n = String(name == null ? '' : name).trim();
    if (!n) return '?';
    // Prüfer D4b W3: auch „Ganzkörper A“, „Oberkörper B“ der Beispielpläne, mit kurzem Zusatz.
    const m = /^(ober|unter|ganz)k(ö|oe)rper(?:\s+([A-Za-z0-9]))?$/i.exec(n);
    if (m) return m[1][0].toUpperCase() + 'K' + (m[3] ? ' ' + m[3].toUpperCase() : '');
    // D4c: Endet der Name auf einen einzelnen Buchstaben oder eine Ziffer („Athletik A“), bleibt der Zusatz stehen.
    const suf = /^(.+?)\s+([A-Za-z0-9])$/.exec(n);
    if (suf) { const b = Array.from(suf[1]).slice(0, 2).join(''); return b[0].toUpperCase() + b.slice(1) + ' ' + suf[2].toUpperCase(); }
    const two = Array.from(n).slice(0, 2).join('');
    return two[0].toUpperCase() + two.slice(1);
  }
  // Kurzform für die Zeile und Langform für Vorleser, aus derselben Zuordnung wie dayState.
  function dayLabel(wd, plans, enduranceWeek, pauseDays) {
    const st = dayState(wd, plans, enduranceWeek, pauseDays);
    const ew = (Array.isArray(enduranceWeek) ? enduranceWeek : []).filter((e) => dayneed.validEntry(e) && e.day === wd);
    const kinds = ew.map((e) => KIND_LONG[e.kind] || e.kind);
    if (st.kind === 'plan') {
      const p = (plans || []).find((x) => x && x.id === st.planId);
      const name = String((p && p.name) || '').trim() || 'Plan';
      return { short: shortLabel(name), long: [name].concat(kinds).join(' und ') };
    }
    if (st.kind === 'endurance') return { short: KIND_SHORT[ew[0].kind] || shortLabel(kinds[0]), long: kinds.join(' und ') };
    if (st.kind === 'pause') return { short: 'Pause', long: 'Pause' };
    return { short: '·', long: 'nichts geplant' };
  }

  return { dayState, setDay, sanitizePauseDays, shortLabel, dayLabel, EW_MAX };
});
