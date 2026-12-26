(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'context', function (need) {
  const energy = need({ name: 'energy', path: '../domain/energy.js' });
  const trend = need({ name: 'trend', path: '../domain/trend.js' });
  const progress = need({ name: 'progress', path: '../domain/progress.js' });
  const macros = need({ name: 'macros', path: '../domain/macros.js' });
  const workouts = need({ name: 'workouts', path: '../domain/workouts.js' });
  const load = need({ name: 'load', path: '../domain/load.js' });
  const regeneration = need({ name: 'regeneration', path: '../domain/regeneration.js' });
  const dayneed = need({ name: 'dayneed', path: '../domain/dayneed.js' });
  const safety = need({ name: 'safety', path: './safety.js' });
  const energyRules = need({ name: 'energyRules', path: './rules/energy.js' });
  const resolver = need({ name: 'resolver', path: './resolver.js' });

  const fin = (x) => typeof x === 'number' && Number.isFinite(x);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  
  function shiftDay(iso, days) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    if (!m) return iso;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + days)).toISOString().slice(0, 10);
  }
  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : NaN;
  }
  function validBody(b) {
    return !!b && fin(b.heightCm) && fin(b.birthYear) && fin(b.pal) && (b.sex === 'f' || b.sex === 'm');
  }

  // inner: Hilfsrechnung für einen Vorschlag (keine weiteren Vorschläge, keine Rekursion).
  function build(input, dateIso, inner) {
    const { nutrition, setupProfile, markers, sessions, planned } = input || {};
    const b = nutrition && nutrition.body;
    const missing = [];
    const bodyOk = validBody(b);
    if (!bodyOk) missing.push('body');
    const w = trend.weightFor(markers, dateIso);
    if (!w) missing.push('weight');

    const safe = safety.evaluate(input, dateIso);
    // Gewichtstrend über 2 Wochen aus Wochenmitteln (dieselbe Funktion wie Verlauf und Rückblick).
    const rate = progress.weightTrend(markers, dateIso, 14);
    // S1e: das 14-Tage-Fenster davor, für S5 (zwei Fenster)
    const ratePrev = progress.weightTrend(markers, shiftDay(dateIso, -energyRules.FAST_WINDOW_DAYS), energyRules.FAST_WINDOW_DAYS);
    const ctx = { person: null, energy: null, macros: null, trend: rate, trendPrev: ratePrev, safety: safe, recommendations: [], missing, ev: null, ageKnown: energyRules.ageKnown(input) };
    if (bodyOk) {
      // S1h: jüngstmögliches Alter für Schutz, Formel und Texte (Regel 8).
      ctx.person = { age: energy.ageMin(b.birthYear, dateIso, b.birthMonth), weightKg: w ? w.kg : null, weightSource: w ? w.source : null };
    }
    if (missing.length) return ctx;

    const age = ctx.person.age;
    const kg = w.kg;
    const bf = trend.bodyFatFor(markers, dateIso);
    const ffmKg = bf && !safe.pregnant ? kg * (1 - bf.pct / 100) : null;
    // S1h Variante a: gespeicherte Formel (bmrMethod) gilt, bis jemand den Vorschlag übernimmt oder die Angaben neu speichert.
    // Daten ohne bmrMethod rechnen mit der Formel vor S1h. Ein Geburtstag ändert die Formel nie still.
    const storedMethod = energy.METHODS.includes(nutrition.bmrMethod) ? nutrition.bmrMethod : energy.legacyMethod(b.birthYear, dateIso);
    const bandMethod = energy.bandMethod(age);
    const bm = energy.bmr({ kg, heightCm: b.heightCm, age, sex: b.sex, ffmKg, method: storedMethod, formulaAge: energy.ageOn(b.birthYear, dateIso, b.birthMonth) });
    // S1i: gespeicherter Übergang nach einem geglätteten Formelwechsel (bmrOffset, kcal Grundumsatz). Wirkt nur mit der
    // gespeicherten Formel, nicht mit Cunningham. Fehlt das Feld, rechnet alles wie bisher.
    const bmrOffset = bm.method === storedMethod && fin(nutrition.bmrOffset) ? Math.round(nutrition.bmrOffset) : 0;
    const bmrKcal = bm.kcal + bmrOffset;
    const palD = energy.palBonusDetail(sessions, dateIso, { countsAsSession: workouts.countsAsSession, minutes: workouts.minutes, isWalkWithoutEffort: load.isWalkWithoutEffort });
    const bonus = palD.bonus;
    // Stufe 1: Zuschlag in kcal auf 50 gerundet; Vergleich mit gestern nennt den Grund einer Änderung.
    const r50 = (x) => Math.round(x / 50) * 50;
    const bonusKcal = r50(bmrKcal * bonus);
    const prevBonus = energy.palBonus(sessions, shiftDay(dateIso, -1), { countsAsSession: workouts.countsAsSession, minutes: workouts.minutes, isWalkWithoutEffort: load.isWalkWithoutEffort });
    const prevKcal = r50(bmrKcal * prevBonus);
    const bonusDelta = bonusKcal - prevKcal;
    const tdee = bmrKcal * b.pal + bonusKcal;

    const goal = setupProfile && setupProfile.goal;
    const wl = nutrition.weightLoss;
    let mode = 'maintain';
    if (wl && !safe.noDeficit) mode = 'deficit';
    else if (goal === 'hypertrophy' && !wl && !safe.noSurplus) mode = 'surplus';

    let deficit = 0;
    if (mode === 'deficit') {
      const pct = (goal === 'hypertrophy' || goal === 'sport') ? 0.5 : 0.7;
      const adjust = fin(wl.adjustKcal) ? wl.adjustKcal : 0;
      deficit = clamp(clamp(kg * pct / 100 * 7700 / 7, 0, safety.MAX_DEFICIT) - adjust, 0, safety.MAX_DEFICIT);
    }
    // P6c: angenommener Vorschlag bei schneller Abnahme ohne Defizit. Wirkt nur ohne Defizit, mit demselben
    // Abnahmewunsch (since) und außerhalb der Schutzgruppen (dieselbe Funktion wie die Regeln, Regel 8).
    const maintainAdd = mode === 'maintain' ? energyRules.maintainKcal(input, safe) : 0;
    // Paket B: Ziel nach Wochenplan. Tagesbedarf statt 28-Tage-Zuschlag, Grenzen mit dem Wochenbedarf.
    // Nicht für Schutzgruppen und bei unbekanntem Alter (Regel 2): dort rechnet alles wie ohne Modus.
    const dpAllowed = !energyRules.protectedGroup(safe) && ctx.ageKnown;
    const dpIn = { bmrKcal, pal: b.pal, kg, dateIso, todayIso: dateIso, sessions, enduranceWeek: input.enduranceWeek || [], plans: input.plans || [], planPool: input.planPool || input.plans || [] };
    const dn = dpAllowed ? dayneed.dayNeed(dpIn) : null;
    const wNeed = dpAllowed ? dayneed.weekNeed(dpIn) : null;
    const dpOn = dpAllowed && !!(nutrition.dayPlan && nutrition.dayPlan.on === true);
    const targetFor = (need, cap) => {
      const g = mode === 'surplus' ? energyRules.gainKcal(nutrition.gain, cap) : { kcal: 0, capped: false, stored: 0 };
      const base = mode === 'maintain' ? need + maintainAdd : mode === 'deficit' ? need - deficit : mode === 'surplus' ? need * 1.10 + g.kcal : need;
      return { target: base + safe.extraKcal, gain: g };
    };
    const fixed = targetFor(tdee, tdee);
    const plan = dpAllowed ? targetFor(dn.kcal, wNeed) : null;
    const gainAdd = dpOn ? plan.gain : fixed.gain;
    const target = dpOn ? plan.target : fixed.target;

    ctx.energy = {
      bmr: bmrKcal, bmrFormula: bm.kcal, bmrOffset, method: bm.method, storedMethod, bandMethod, altTarget: null, altOffset: 0, bridgeDue: false, bridgeOffset: null, bridgeTarget: null, pal: b.pal, palBonus: bonus, palBonusKcal: bonusKcal, bonusChange: null, palBonusLegacy: palD.legacyBonus, palBonusLegacyKcal: r50(bmrKcal * palD.legacyBonus), tdee: dpOn ? wNeed : tdee, mode, deficit,
      surplusRange: mode === 'surplus' ? [1.1, 1.2] : null,
      dayPlan: dpAllowed ? { on: dpOn, need: dn.kcal, alltag: dn.alltag, items: dn.items, weekNeed: wNeed, fixedTarget: fixed.target, planTarget: plan.target, weekTarget: targetFor(wNeed, wNeed).target } : null,
      bodyFatPct: bm.method === 'cunningham' ? bf.pct : null,
      ffmKg: bm.method === 'cunningham' ? ffmKg : null,
      extraKcal: safe.extraKcal, maintainKcal: maintainAdd, gainKcal: gainAdd.kcal, gainCapped: gainAdd.capped, target, kind: 'Startwert (Schätzung)',
    };
    // Im Überschuss wirkt der Zuschlag mal 1,1 auf das Energieziel.
    if (bonusDelta) ctx.energy.bonusChange = { deltaKcal: bonusDelta, deltaTargetKcal: Math.round(bonusDelta * (mode === 'surplus' ? 1.1 : 1)) };
    // Energieverfügbarkeit: nur Hinweis, ändert das Energieziel nie. Nicht bei S1 oder S2.
    const s1s2 = (x) => x && typeof x.id === 'string' && (x.id.startsWith('S1') || x.id === 'S2');
    const noEv = (safe.reasons || []).some(s1s2) || (safe.notes || []).some(s1s2) || safe.pregnant || age < 18;
    ctx.r3Allowed = !noEv;
    // Bei Warnzeichen für zu wenig Energie (S4) keine Zahl, nur Sicherheitstext und Gesundheitsfragen.
    const s4 = (safe.reasons || []).some((r) => r && r.id === 'S4');
    if (!noEv && !s4) {
      const evIn = { targetKcal: target, ffmKg, sessions, todayIso: dateIso, bmrKcalPerDay: bmrKcal, sex: b.sex };
      // Paket B: im Modus gilt je Tag das Tagesziel des Plans.
      if (dpOn) evIn.targetFor = (iso) => targetFor(dayneed.dayNeed(Object.assign({}, dpIn, { dateIso: iso })).kcal, wNeed).target;
      const wk = fin(ffmKg) && ffmKg > 0 ? regeneration.evWeek(evIn) : null;
      ctx.ev = wk
        ? { value: wk.value, sex: b.sex, lowHint: regeneration.evLowHint(evIn), band: regeneration.evBand(wk.value, b.sex), missingReason: false }
        : { value: null, sex: b.sex, lowHint: false, band: null, missingReason: true };
    }
    const protein = macros.protein(kg, { pregnant: safe.pregnant === true, lactating: safe.lactating === true, checkupLife: safe.checkupLife === true });
    const fatMinG = macros.fatMin(target);
    const pl = planned && typeof planned === 'object' ? planned : null;
    // Paket B: geplante Ausdauer aus dem Wochenplan zählt für den Tagestyp, nur mit Anstrengung über 4 (load.isLowEffort).
    // Nicht in Schutzgruppen und bei unbekanntem Alter (dpAllowed, Regel 2): Keine gefundene Quelle nennt dort
    // Kohlenhydratmengen bei viel Ausdauer (Praxisregel protectedPlannedCarbs, Entscheidung 22.12.).
    const planIn = { enduranceWeek: input.enduranceWeek || [], plans: input.plans || [], planPool: input.planPool || input.plans || [], sessions, todayIso: dateIso };
    const enduMin = (items) => items.filter((x) => x.kind !== 'kraft' && x.srpe > 4).reduce((a, x) => a + x.minutes, 0);
    // Eine gemeinsame Planquelle für heute und morgen: in Schutzgruppen und bei unbekanntem Alter leer (Regel 8).
    const plannedDay = (iso) => (dpAllowed ? dayneed.plannedFor(iso, planIn) : []);
    const todayEndu = enduMin(plannedDay(dateIso));
    const plMin = (pl && Number.isFinite(pl.minutes) ? pl.minutes : 0) + todayEndu;
    const plIn = pl || todayEndu ? { minutes: plMin, strengthOnly: todayEndu > 0 ? false : pl.strengthOnly === true } : null;
    // Prüfer Paket B: Ist heute schon etwas eingetragen, zählen die noch offenen geplanten Einheiten wie im Tagesbedarf (Regel 8).
    const loggedToday = load.todaySessions(sessions, dateIso).length > 0;
    const rest = loggedToday ? plannedDay(dateIso).filter((x) => x.kind !== 'kraft' && x.srpe > 4).map((x, k) => ({ id: 'plan' + k, type: 'cardio', date: dateIso, duration: x.minutes, srpe: x.srpe })) : [];
    const dt = load.dayType(rest.length ? sessions.concat(rest) : sessions, dateIso, plIn);
    // Morgen: Tagestyp aus dem Plan (Kraftpläne mit festen Tagen und Wochenplan). Ohne Plan mit Tagen null.
    const tmr = dayneed.shiftDay(dateIso, 1);
    const tItems = plannedDay(tmr);
    const hasDays = dpAllowed && (planIn.enduranceWeek.length > 0 || planIn.plans.some((p) => p && Array.isArray(p.days) && p.days.length && p.archived !== true));
    const tMin = tItems.reduce((a, x) => a + (x.kind === 'kraft' || x.srpe > 4 ? x.minutes : 0), 0);
    const tomorrowType = !hasDays ? null : load.dayType([], tmr, tMin >= 10 ? { minutes: tMin, strengthOnly: enduMin(tItems) === 0 } : null).type;
    // Vortag eines langen Tages: Spanne des Typs „long“, nur außerhalb der Schutzgruppen und mit bekanntem Alter (Regel 2).
    const dayBefore = dpAllowed && (dt.type === 'rest' || dt.type === 'normal') && (tomorrowType === 'long' || tomorrowType === 'veryLong');
    ctx.day = Object.assign({}, dt, { planName: pl && typeof pl.name === 'string' && pl.name ? pl.name : null, sessions: load.todaySessions(sessions, dateIso), tomorrowType, carbDayBefore: dayBefore });
    const carbs = macros.carbs(kg, dayBefore ? 'long' : dt.type, target - protein.min * 4 - fatMinG * 9);
    ctx.macros = { protein, fatMinG, carbs };
    // Zielwert mit der Formel des Altersbands, nur für den Formelvorschlag F1 (Cunningham bleibt unberührt).
    // S1h: Vorschlag nur, wenn die gespeicherte Formel für jedes mögliche Alter (jüngst- und höchstmöglich) außerhalb
    // ihres Altersbands liegt. So gibt es um die Grenzen kein Hin und Her von Jahr zu Jahr.
    const ageMax = energy.ageOn(b.birthYear, dateIso, b.birthMonth);
    ctx.energy.formulaOutOfBand = bm.method !== 'cunningham' && storedMethod !== bandMethod && !energy.inBand(storedMethod, age) && !energy.inBand(storedMethod, ageMax);
    const withNut = (extra) => {
      const n = Object.assign({}, nutrition, extra);
      if (n.bmrOffset === 0) { delete n.bmrOffset; delete n.bmrOffsetSince; }
      return build(Object.assign({}, input, { nutrition: n }), dateIso, true);
    };
    if (!inner && ctx.energy.formulaOutOfBand) {
      // S1i: Sprung zur neuen Formel in Schritten von höchstens 100 kcal Grundumsatz (dieselbe Funktion wie beim Neuspeichern).
      const full = withNut({ bmrMethod: bandMethod, bmrOffset: 0 });
      // Mit Cunningham wirkt kein Übergang (Entscheidung 51), daher dort ein Schritt.
      const off = full.energy && full.energy.method !== 'cunningham' ? energy.bridgeStep(bmrKcal - full.energy.bmr) : 0;
      ctx.energy.altMethod = full.energy ? full.energy.method : null;
      const alt = off ? withNut({ bmrMethod: bandMethod, bmrOffset: off }) : full;
      ctx.energy.altOffset = off;
      ctx.energy.altTarget = alt.energy ? alt.energy.target : null;
    }
    // S1i: nächster Schritt des Übergangs, frühestens 14 Tage nach dem letzten Schritt.
    if (!inner && !ctx.energy.formulaOutOfBand && bmrOffset !== 0) {
      const since = nutrition.bmrOffsetSince;
      const due = typeof since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(since) && dayNumber(dateIso) - dayNumber(since) >= energy.BRIDGE_DAYS;
      if (due) {
        const next = energy.bridgeStep(bmrOffset);
        const nx = withNut({ bmrOffset: next });
        ctx.energy.bridgeDue = !!nx.energy;
        ctx.energy.bridgeOffset = next;
        ctx.energy.bridgeTarget = nx.energy ? nx.energy.target : null;
      }
    }
    ctx.recommendations = inner ? [] : resolver.resolve(energyRules.evaluate(ctx, input, dateIso), safe);
    return ctx;
  }

  let cache = null;
  function get(input, dateIso, version) {
    const key = dateIso + '|' + version;
    if (cache && cache.key === key) return cache.ctx;
    const ctx = build(input, dateIso);
    cache = { key, ctx };
    return ctx;
  }

  // S1i: Neuspeichern der Angaben mit Formelwechsel. Gleiche Glättung wie beim Vorschlag F1 (Regel 8): verglichen wird
  // nur die Formel, mit den neuen Angaben. In Schutzgruppen gibt es keine Schrittvorschläge, dort wechselt die Formel ganz.
  function bridgeForSave(input, prevNutrition, nextNutrition, dateIso) {
    const out = Object.assign({}, nextNutrition);
    const p = prevNutrition && typeof prevNutrition === 'object' ? prevNutrition : {};
    const pb = p.body && p.body.birthYear;
    const prevMethod = energy.METHODS.includes(p.bmrMethod) ? p.bmrMethod : (Number.isFinite(pb) ? energy.legacyMethod(pb, dateIso) : null);
    if (!prevMethod || prevMethod === out.bmrMethod) return out;
    delete out.bmrOffset; delete out.bmrOffsetSince;
    const at = (n) => build(Object.assign({}, input, { nutrition: n }), dateIso, true);
    const from = at(Object.assign({}, out, { bmrMethod: prevMethod, bmrOffset: p.bmrOffset }));
    const to = at(out);
    if (!from.energy || !to.energy || from.energy.method === 'cunningham' || energyRules.protectedView(to)) return out;
    const off = energy.bridgeStep(from.energy.bmr - to.energy.bmr);
    if (off) { out.bmrOffset = off; out.bmrOffsetSince = dateIso; }
    return out;
  }

  return { build, get, bridgeForSave };
});
