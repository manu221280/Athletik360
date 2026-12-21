(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'energy', function (need) {
  const PAL_LEVELS = [1.4, 1.6, 1.8, 2.1];
  const DAY_MS = 86400000;

  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return NaN;
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  }

  // Geburtsjahresalter: höchstmögliches Alter (alte Regel, nur noch für die Formel alter Daten ohne bmrMethod).
  // S1j: optionaler Geburtsmonat (1 bis 12). Mit Monat genaues Alter; im Geburtsmonat selbst noch das jüngere Alter,
  // weil der Tag fehlt. Ohne gültigen Monat wie bisher.
  function validMonth(m) { return Number.isInteger(m) && m >= 1 && m <= 12; }
  function exactAge(birthYear, dateIso, month) {
    const s = String(dateIso);
    return Number(s.slice(0, 4)) - birthYear - (Number(s.slice(5, 7)) <= month ? 1 : 0);
  }
  function ageOn(birthYear, dateIso, birthMonth) {
    if (validMonth(birthMonth)) return exactAge(birthYear, dateIso, birthMonth);
    return Number(String(dateIso).slice(0, 4)) - birthYear;
  }

  // S1h: jüngstmögliches Alter ohne Geburtsmonat (Jahr minus Geburtsjahr minus 1). Gilt für Schutz, Einwilligung,
  // Formelwahl und Texte, damit Schutzgruppe und Altersgrenzen nie zu früh enden.
  function ageMin(birthYear, dateIso, birthMonth) {
    if (validMonth(birthMonth)) return exactAge(birthYear, dateIso, birthMonth);
    return Number(String(dateIso).slice(0, 4)) - birthYear - 1;
  }

  // Altersband je Formel laut Quelle: FAO/WHO 10 bis 18, Ten Haaf 18 bis 35, Harris-Benedict 16 bis 63, Cunningham Erwachsene.
  const BANDS = Object.freeze({ faoWho: [10, 17], tenHaaf: [18, 35], harrisBenedict: [16, 63], cunningham: [18, 200] });
  const METHODS = Object.freeze(['faoWho', 'tenHaaf', 'harrisBenedict']);
  function inBand(method, age) {
    const b = BANDS[method];
    return !!b && age >= b[0] && age <= b[1];
  }
  // Formel der App für ein Alter: unter 18 FAO/WHO, 18 bis 35 Ten Haaf, sonst Harris-Benedict (ab 64 Praxisregel).
  function bandMethod(age) {
    return age < 18 ? 'faoWho' : age <= 35 ? 'tenHaaf' : 'harrisBenedict';
  }
  // Formel vor S1h (Geburtsjahresalter, unter 18 Harris-Benedict): gilt für Daten ohne bmrMethod.
  // S1i: Formelwechsel geglättet (Praxisregel formulaBridge). Der Sprung im Grundumsatz wird in gleich große Schritte
  // von höchstens 100 kcal geteilt. bridgeStep gibt den Übergang zurück, der nach dem nächsten Schritt noch bleibt.
  // Gerundet von null weg, damit kein Schritt größer als 100 kcal wird; jeder Schritt ist mindestens 50 kcal groß.
  const BRIDGE_STEP_KCAL = 100;
  const BRIDGE_DAYS = 14;
  function bridgeStep(diff) {
    if (!Number.isFinite(diff)) return 0;
    const a = Math.abs(diff);
    if (a <= BRIDGE_STEP_KCAL) return 0;
    const m = Math.ceil(a / BRIDGE_STEP_KCAL);
    return Math.sign(diff) * Math.ceil(a * (m - 1) / m);
  }

  function legacyMethod(birthYear, dateIso) {
    const a = ageOn(birthYear, dateIso);
    return a >= 18 && a <= 35 ? 'tenHaaf' : 'harrisBenedict';
  }

  // method: gespeicherte Formel (bmrMethod); ohne Angabe die Formel des Altersbands. Cunningham nur ab 18 (Erwachsene).
  // age: Alter für Schutz und Formelwahl (jüngstmöglich). formulaAge: Zahl in der Formel, wie vor S1h das Geburtsjahresalter,
  // damit sich das Energieziel durch die Aktualisierung nicht still ändert.
  function bmr({ kg, heightCm, age, sex, ffmKg, method, formulaAge }) {
    const male = sex === 'm';
    const fa = Number.isFinite(formulaAge) ? formulaAge : age;
    const m = METHODS.includes(method) ? method : bandMethod(age);
    // S1k (Prüferbefund W1): Cunningham nur ab Formelalter 18 und nicht, solange FAO/WHO gespeichert ist. So ändert
    // weder der 18. Geburtstag noch das Update die Formel still; der Wechsel kommt als Vorschlag F1.
    if (Number.isFinite(ffmKg) && fa >= 18 && m !== 'faoWho') {
      return { kcal: 500 + 22 * ffmKg, method: 'cunningham', source: 'cunningham1980' };
    }
    if (m === 'faoWho') {
      return { kcal: male ? 17.5 * kg + 651 : 12.2 * kg + 746, method: 'faoWho', source: 'faoWho1985' };
    }
    if (m === 'tenHaaf') {
      const kcal = 11.936 * kg + 587.728 * (heightCm / 100) - 8.129 * fa + 191.027 * (male ? 1 : 0) + 29.279;
      return { kcal, method: 'tenHaaf', source: 'tenHaaf2014' };
    }
    const kcal = male
      ? 66.47 + 13.75 * kg + 5 * heightCm - 6.76 * fa
      : 655.1 + 9.6 * kg + 1.85 * heightCm - 4.68 * fa;
    return { kcal, method: 'harrisBenedict', source: 'istG' };
  }

  // Zählregel kommt aus domain/workouts.js und domain/load.js; energy.js lädt früher, daher Auflösung zur Laufzeit.
  function defaultCounts() {
    const isNode = typeof module === 'object' && module.exports;
    const w = isNode ? require('./workouts.js') : root.A360 && root.A360.workouts;
    const l = isNode ? require('./load.js') : root.A360 && root.A360.load;
    return { countsAsSession: w.countsAsSession, minutes: w.minutes, isWalkWithoutEffort: l && l.isWalkWithoutEffort, isAthleticBlock: w.isAthleticBlock };
  }

  function windowCount(sessions, dateIso, keep) {
    const end = dayNumber(dateIso);
    let n = 0;
    for (const s of sessions || []) {
      if (!s) continue;
      const d = dayNumber(s.date);
      if (!(d >= end - 27 && d <= end)) continue;
      if (keep(s)) n++;
    }
    // Praxisregel (Stufe 1): gleitender Übergang statt Sprung. Bis 8 Einheiten 0, ab 16 Einheiten 0,3, dazwischen linear.
    return Math.round(0.3 * Math.min(1, Math.max(0, (n - 8) / 8)) * 100) / 100;
  }

  // Zählt: gezählte Einheit (Z1), mindestens 30 Minuten, nicht Gehen/Wandern ohne Anstrengungsangabe.
  function palBonus(sessions, dateIso, counts) {
    let c;
    try { c = counts || defaultCounts(); } catch (e) { return 0; }
    if (!c || typeof c.countsAsSession !== 'function' || typeof c.minutes !== 'function') return 0;
    const walk = c.isWalkWithoutEffort || (() => false);
    // P6 Karte 3: Der Sportblock zählt nicht für den Bewegungszuschlag. S1m: eine Ausdauereinheit im Block schon (isAthleticBlock).
    let athletic = c.isAthleticBlock;
    if (typeof athletic !== 'function') { try { athletic = defaultCounts().isAthleticBlock; } catch (e) { athletic = null; } }
    if (typeof athletic !== 'function') athletic = (s) => !!s && s.block === 'sport';
    return windowCount(sessions, dateIso, (s) => c.countsAsSession(s) && c.minutes(s) >= 30 && !walk(s) && !athletic(s));
  }

  // legacyBonus: alte Regel (jede Einheit mit numerischer Dauer ab 30 Minuten).
  function palBonusDetail(sessions, dateIso, counts) {
    return {
      bonus: palBonus(sessions, dateIso, counts),
      legacyBonus: windowCount(sessions, dateIso, (s) => Number.isFinite(s.duration) && s.duration >= 30)
    };
  }

  // Bedarf = Grundumsatz x Faktor + Zuschlag; der Zuschlag in kcal wird auf 50 gerundet (wie engine/context.js).
  function tdee(bmrKcal, pal, bonus) {
    return bmrKcal * pal + Math.round(bmrKcal * bonus / 50) * 50;
  }

  return { ageOn, ageMin, validMonth, bandMethod, bridgeStep, BRIDGE_STEP_KCAL, BRIDGE_DAYS, legacyMethod, inBand, BANDS, METHODS, bmr, palBonus, palBonusDetail, tdee, PAL_LEVELS };
});
