// P6: Sportblock für Sprung- und Spielsport (Spec 7.3). Eigene Einheit type:'sonstiges', block:'sport' (Karte 3).
// Spielnähe in Kalendertagen, kein Sportblock am Spieltag, Sprünge in der Saison aus: Praxisregeln.
(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'sportblock', function () {
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const valid = (iso) => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && new Date(at(iso)).toISOString().slice(0, 10) === iso;
  const daysBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);

  const JUMP = 'Strecksprung mit stabiler Landung';
  const ANKLE = 'Fußgelenksprünge';
  const ER = 'Außenrotation mit Band';
  const NORDIC = 'Nordic Curl';
  const EXERCISES = Object.freeze([JUMP, ANKLE, ER, NORDIC]);
  const PLAN = Object.freeze({
    jump: [{ name: JUMP, sets: 3, reps: '5' }, { name: ANKLE, sets: 2, reps: '10 bis 15' }, { name: ER, sets: 2, reps: '12 bis 15' }, { name: NORDIC, sets: 2, reps: '4' }],
    team: [{ name: JUMP, sets: 3, reps: '5' }, { name: ANKLE, sets: 2, reps: '10 bis 15' }, { name: NORDIC, sets: 2, reps: '4' }],
  });
  const TEXT = Object.freeze({
    matchDay: 'Heute ist Spiel: kein Sportblock als Training. Dein Aufwärmen vor dem Spiel bleibt davon unberührt.',
    match1: 'Morgen ist Spiel. Heute kurz und mit Reserve, ohne Nordic Curl.',
    match2: 'In 2 Tagen ist Spiel. Heute kurz und mit Reserve, ohne Nordic Curl.',
    season: 'Im Verein springst du in der Saison schon viel. Zusätzliche Sprünge erhöhen die Gesamtbelastung.',
    injury: 'Übungen, die deine verletzte Stelle belasten, lässt die App heute weg.',
    heel: 'Nordic Curl nur mit festem Halt für die Fersen, durch eine Person oder eine Vorrichtung.',
    start: 'Sprünge und Nordic Curl kommen nach der Eingewöhnung dazu.',
    empty: 'Heute passt keine Übung des Sportblocks.',
    off: 'Für deine Sportart gibt es keinen Sportblock.',
    clubCardio: 'Vereinstraining bitte unter Athletik / Sonstiges eintragen.',
    pregnant: 'Schwanger: keine Sprünge und kein Nordic Curl. Bitte mit Ärztin oder Hebamme abstimmen.',
    checkup: 'Im Check-up hast du Schwangerschaft oder Geburt angegeben: keine Sprünge und kein Nordic Curl. Bitte mit Ärztin oder Hebamme abstimmen.',
    lactating: 'Stillzeit: Bitte mit Ärztin oder Hebamme abstimmen.',
    postpartum: 'Sprünge und Nordic Curl erst nach Freigabe durch Ärztin oder Physiotherapie, in der Regel nicht vor 12 Wochen nach der Geburt.',
    release: 'Ärztin oder Physiotherapie hat Sprünge und Nordic Curl freigegeben',
    clear: 'Sprünge und Nordic Curl erst nach ärztlicher Freigabe.',
    effortAsk: 'Wie anstrengend war der Sportblock? 0 bis 10',
    // S1m: Ausdauer-Wettkampfsport (Triathlon, Laufen, Radfahren, Schwimmen). Praxisregel raceDay.
    raceDay: 'Heute ist Wettkampf: keine Ausdauereinheit als Training. Dein Aufwärmen vor dem Start bleibt davon unberührt.',
    race1: 'Morgen ist Wettkampf. Heute kurz und locker, ohne Sprünge und ohne Nordic Curl.',
    race2: 'In 2 Tagen ist Wettkampf. Heute kurz und locker, ohne Sprünge und ohne Nordic Curl.',
    enduranceIntro: 'Lauf, Rad oder Schwimmen als eigene Einheit eintragen. Sie zählt wie jede Ausdauereinheit, nicht als Krafteinheit.',
    effortAskEndurance: 'Wie anstrengend war die Ausdauereinheit? 0 bis 10',
  });

  const isBlockGroup = (g) => g === 'jump' || g === 'team' || g === 'endurance';

  // Tage bis zum nächsten Spiel: A-Termine kind 'match' und feste Spieltage (Montag = 0 wie SETUP_WEEKDAYS). 0 = heute.
  // S1m: In der Gruppe endurance zählen A-Termine kind 'endurance' (Wettkampftag statt Spieltag).
  function matchIn(sport, todayIso) {
    const kind = sport && sport.group === 'endurance' ? 'endurance' : 'match';
    if (!sport || !valid(todayIso)) return null;
    let best = null;
    const take = (d) => { if (Number.isInteger(d) && d >= 0 && (best === null || d < best)) best = d; };
    for (const e of Array.isArray(sport.events) ? sport.events : []) {
      if (e && e.priority === 'A' && e.kind === kind && valid(e.date)) take(daysBetween(todayIso, e.date));
    }
    const wd = (new Date(at(todayIso)).getUTCDay() + 6) % 7; // Sonntag 0 → 6, Montag 1 → 0
    for (const m of Array.isArray(sport.matchDays) ? sport.matchDays : []) {
      if (Number.isInteger(m) && m >= 0 && m <= 6) take((m - wd + 7) % 7);
    }
    return best;
  }

  // Schutzgruppen für Sportblock und Tausch (P6b, eine Funktion für beide, Regel 8). Praxisregel blockProtect.
  // o: { pregnant, checkupBirth, lactating, birthDaysAgo, postpartumRelease, minor, ageUnknown, reds, clear }
  function protection(o = {}) {
    const g = { noJumps: false, noNordic: false, swapMode: null, hideStudy: false, askRelease: false, notes: [] };
    const d = Number.isInteger(o.birthDaysAgo) && o.birthDaysAgo >= 0 && o.birthDaysAgo <= 182 ? o.birthDaysAgo : null;
    const stop = (mode) => { g.noJumps = true; g.noNordic = true; if (g.swapMode !== 'pregnancy') g.swapMode = mode; };
    if (o.pregnant) { stop('pregnancy'); g.hideStudy = true; g.notes.push(TEXT.pregnant); }
    else if (o.checkupBirth && d === null) { stop('pregnancy'); g.hideStudy = true; g.notes.push(TEXT.checkup); }
    if (d !== null && !o.pregnant) {
      g.askRelease = d >= 84;
      if (d < 84 || o.postpartumRelease !== true) { stop('careful'); g.notes.push(TEXT.postpartum); }
    }
    if (o.lactating && !o.pregnant) g.notes.push(TEXT.lactating);
    if (o.clear) { stop('careful'); g.notes.push(TEXT.clear); }
    if (o.minor || o.ageUnknown) g.hideStudy = true;
    return g;
  }

  // o: { group, experienced, acclimDone, injuryRegions: [Regionen], regionsOf(name) → {region: 'load'|'ask'},
  //      phase, jumpsInSeason, heelHold, daysToMatch }
  function blockFor(o = {}) {
    if (!isBlockGroup(o.group)) return { exercises: [], notes: [], off: TEXT.off };
    if (o.group === 'endurance') {
      // S1m: Ausdauer-Einheit als Sportblock, ohne Übungsliste. Schutzhinweise wie im Sportblock (Regel 8).
      if (o.daysToMatch === 0) return { exercises: [], notes: [], off: TEXT.raceDay, endurance: true };
      const n = ((o.guard || {}).notes || []).slice();
      if (o.daysToMatch === 1) n.push(TEXT.race1);
      if (o.daysToMatch === 2) n.push(TEXT.race2);
      return { exercises: [], notes: n, endurance: true };
    }
    if (o.daysToMatch === 0) return { exercises: [], notes: [], off: TEXT.matchDay };
    const guard = o.guard || {};
    const notes = (guard.notes || []).slice();
    const ready = !!(o.experienced || o.acclimDone);
    const inj = new Set(Array.isArray(o.injuryRegions) ? o.injuryRegions : []);
    const hurts = (name) => {
      if (!inj.size) return false;
      if (inj.has('other')) return true;
      const r = typeof o.regionsOf === 'function' ? o.regionsOf(name) : null;
      if (!r) return true;
      return Object.entries(r).some(([k, v]) => (v === 'load' || v === 'ask') && inj.has(k));
    };
    const near = o.daysToMatch === 1 || o.daysToMatch === 2;
    const seasonOff = o.phase === 'season' && o.jumpsInSeason !== true;
    let injuryDropped = false, startDropped = false, heelDropped = false;
    const out = [];
    for (const x of PLAN[o.group]) {
      if (hurts(x.name)) { injuryDropped = true; continue; }
      const jump = x.name === JUMP || x.name === ANKLE;
      if ((jump || x.name === NORDIC) && !ready) { startDropped = true; continue; }
      if (jump && seasonOff) continue;
      if ((jump && guard.noJumps) || (x.name === NORDIC && guard.noNordic)) continue;
      if (x.name === NORDIC) {
        if (near) continue;
        if (o.heelHold !== true) { heelDropped = true; continue; }
      }
      out.push({ name: x.name, sets: x.sets, reps: x.reps });
    }
    if (o.daysToMatch === 1) notes.push(TEXT.match1);
    if (o.daysToMatch === 2) notes.push(TEXT.match2);
    if (seasonOff) notes.push(TEXT.season);
    if (injuryDropped) notes.push(TEXT.injury);
    if (startDropped) notes.push(TEXT.start);
    if (heelDropped && !near && !guard.noNordic) notes.push(TEXT.heel);
    if (!out.length) return { exercises: [], notes, off: TEXT.empty };
    return { exercises: out, notes };
  }

  // S1n: Dauer zum Nachtragen (Sportblock und Ausdauereinheit), Praxisregel blockDuration.
  const DURATION = Object.freeze({ min: 5, max: 720 });
  return { EXERCISES, PLAN, TEXT, DURATION, isBlockGroup, matchIn, blockFor, protection };
});
