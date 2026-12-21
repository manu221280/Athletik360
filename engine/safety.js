(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'safety', function (need) {
  const energy = need({ name: 'energy', path: '../domain/energy.js' });
  const season = need({ name: 'season', path: '../domain/season.js' });
  const MAX_DEFICIT = 500;
  const DAY_MS = 86400000;
  // Zuschläge nach DGE-Referenzwerten (sources: dge2015energie).
  const TRIMESTER_KCAL = { 1: 0, 2: 250, 3: 500 };
  const LACTATION_KCAL = 500;

  const TEXT = {
    pregnant: 'Schwanger: kein Defizit. Zuschlag im 2. Trimester 250 kcal, im 3. Trimester 500 kcal pro Tag: Orientierungswert der DGE, gilt bei Normalgewicht vor der Schwangerschaft und normaler Aktivität. Bitte mit Ärztin oder Hebamme abstimmen.',
    lactating: 'Stillzeit: kein Defizit. Zuschlag etwa 500 kcal pro Tag bei ausschließlichem Stillen in den ersten 4 bis 6 Monaten: Orientierungswert der DGE. Dazu kommt der Bedarf fürs Training. Bitte mit Ärztin oder Hebamme abstimmen.',
    checkup: 'Im Check-up hast du Schwangerschaft oder Geburt angegeben: kein Defizit. Trage die Details unter Körperdaten ein, damit der Zuschlag stimmt.',
    trimester: 'Gib das Trimester an, damit der Zuschlag stimmt.',
    postpartum: 'Nach der Geburt: Wiedereinstieg Schritt für Schritt. Zuerst Beckenboden, dann Rumpf, dann Gewichte. Sprünge und Laufen erst nach Freigabe durch Ärztin oder Physiotherapie, in der Regel nicht vor 12 Wochen.',
    cesarean: ' Nach Kaiserschnitt Bauchtraining erst nach 6 Wochen.',
    minor: 'Unter 18: kein Defizit und kein Überschuss, der Körper wächst noch.',
    clear: 'Im Check-up wird eine ärztliche Abklärung empfohlen. Bis dahin schlägt die App kein Defizit vor.',
    reds: 'Warnzeichen für zu wenig Energie angegeben: Nimm bis zur Abklärung kein Defizit. Lass das ärztlich abklären.',
    season: 'In der Saison kein Defizit. Abnehmen besser in der Vorbereitung oder Pause.',
    taper: 'Taper vor deinem Wettkampf: Die App schlägt kein Defizit vor, damit du mit vollen Energiespeichern und erholt startest.',
    injury: 'Verletzung eingetragen: Eiweiß im oberen Bereich halten, kein großes Defizit. Lass die Verletzung abklären.',
    injuryLife: 'Verletzung eingetragen: kein großes Defizit. Lass die Verletzung abklären.',
  };

  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return NaN;
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  }

  function blocksMaxEfforts(setupProfile) {
    const h = setupProfile && setupProfile.health;
    return !!(h && Array.isArray(h.answers) && h.answers[3] === true && !h.clearedAt);
  }

  function evaluate(input, dateIso) {
    const { nutrition, setupProfile, injuryActive, consent } = input || {};
    const n = nutrition || {};
    const reasons = [];
    const notes = [];
    let noDeficit = false;
    let noSurplus = false;
    let extraKcal = 0;
    let pregnant = false;

    const life = n.lifeStage;
    if (life && life.pregnant) {
      pregnant = true;
      noDeficit = true;
      noSurplus = true;
      reasons.push({ id: 'S1', text: TEXT.pregnant, sources: ['dge2015energie'] });
      if (TRIMESTER_KCAL[life.trimester] === undefined) {
        notes.push({ id: 'S1t', text: TEXT.trimester, sources: [] });
      } else {
        extraKcal += TRIMESTER_KCAL[life.trimester];
      }
    }
    if (life && life.lactating) {
      noDeficit = true;
      noSurplus = true;
      extraKcal += LACTATION_KCAL;
      reasons.push({ id: 'S1', text: TEXT.lactating, sources: ['dge2015energie'] });
    }
    if (life && life.birthDate) {
      const diff = dayNumber(dateIso) - dayNumber(life.birthDate);
      if (diff >= 0 && diff <= 182) {
        noDeficit = true;
        notes.push({ id: 'S1b', text: TEXT.postpartum + (life.cesarean ? TEXT.cesarean : ''), sources: ['christopher2024', 'goom2019', 'femaleAthlete'] });
      }
    }

    const a5 = setupProfile && setupProfile.health && setupProfile.health.answers && setupProfile.health.answers[5] === true;
    if (a5) {
      noDeficit = true;
      noSurplus = true;
      if (!reasons.some((x) => x.id === 'S1')) reasons.push({ id: 'S1', text: TEXT.checkup, sources: ['dge2015energie'] });
    }

    // Empfohlene Abklärung (Check-up-Frage 4 oder 5 mit Ja, nicht abgeklärt) ist eine Schutzgruppe (S3).
    const h = setupProfile && setupProfile.health;
    if (h && Array.isArray(h.answers) && (h.answers[3] === true || h.answers[4] === true) && !h.clearedAt) {
      noDeficit = true;
      reasons.push({ id: 'S3', text: TEXT.clear, sources: [] });
    }

    const birthYear = n.body && n.body.birthYear;
    const hasBirthYear = typeof birthYear === 'number' && Number.isFinite(birthYear);
    // Ohne Geburtsjahr gilt die Altersangabe aus der Einwilligung.
    const minorByConsent = !hasBirthYear && !!consent && consent.ageGroup === 'minor';
    // S1h: jüngstmögliches Alter, damit der Schutz nicht bis zu 12 Monate zu früh endet.
    if ((hasBirthYear && energy.ageMin(birthYear, dateIso, n.body.birthMonth) < 18) || minorByConsent) {
      noDeficit = true;
      noSurplus = true;
      reasons.push({ id: 'S2', text: TEXT.minor, sources: ['istG'] });
    }

    const r = n.redsFlags;
    if (r && (r.periodMissing || r.oftenInjuredOrIll || r.alwaysExhausted)) {
      noDeficit = true;
      reasons.push({ id: 'S4', text: TEXT.reds, sources: ['mountjoy2023'] });
    }

    if (setupProfile && setupProfile.sport && setupProfile.sport.phase === 'season') {
      noDeficit = true;
      reasons.push({ id: 'S7', text: TEXT.season, sources: ['garthe2011'] });
    }
    const events = setupProfile && setupProfile.sport && setupProfile.sport.events;
    if (!reasons.some((x) => x.id === 'S7') && Array.isArray(events) && dateIso && season.inTaper(events, dateIso)) {
      noDeficit = true;
      reasons.push({ id: 'S7', text: TEXT.taper, sources: ['garthe2011'] });
    }

    const lifeProtein = pregnant || !!(life && life.lactating) || a5;
    if (injuryActive) notes.push({ id: 'S8', text: lifeProtein ? TEXT.injuryLife : TEXT.injury, sources: [] });

    return { noDeficit, noSurplus, extraKcal, pregnant, lactating: !!(life && life.lactating), checkupLife: !!a5 && !(life && (life.pregnant || life.lactating)), reasons, notes, blockMaxEfforts: blocksMaxEfforts(setupProfile) };
  }

  return { evaluate, blocksMaxEfforts, MAX_DEFICIT };
});
