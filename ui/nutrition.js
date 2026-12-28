(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'nutritionUI', function (need) {
  const explain = need({ name: 'explain', path: '../engine/explain.js' });
  const goal = need({ name: 'goal', path: '../domain/goal.js' });
  const energyRules = need({ name: 'energyRules', path: '../engine/rules/energy.js' });
  const energy = need({ name: 'energy', path: '../domain/energy.js' });
  const load = need({ name: 'load', path: '../domain/load.js' });
  // S1h: Satz in „Warum?“ nach Ausblenden des Formelvorschlags, ohne Zahl und ohne Aufforderung (Punkt 6).
  const OUT_OF_BAND = 'Die App rechnet weiter mit der bisherigen Formel. Sie wurde für ein anderes Alter entwickelt.';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (x) => Number(x).toLocaleString('de-DE');
  const num1 = (x) => Number(Number(x).toFixed(1)).toLocaleString('de-DE');
  const DAY_MS = 86400000;
  const dayNumber = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS) : NaN;
  };

  const dateDe = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso)); return m ? `${m[3]}.${m[2]}.${m[1].slice(2)}` : ''; };

  // Grenzen aus domain/goal.js (0,25 und 1 % pro Woche).
  const PACE_TEXT = {
    slow: 'sehr langsam, im Bereich der Tagesschwankungen.',
    ok: 'Dein Tempo liegt im üblichen Bereich von 0,25 bis 1 % pro Woche.',
    tooFast: 'Dein Tempo liegt über dem üblichen Bereich. Das kann den Muskelerhalt erschweren.',
  };

  const UNSURE_RATE = 'Mit weniger als 4 Wiegungen pro Woche ist diese Rate unsicher.';
  function goalHTML(ctx, nutrition, dateIso) {
    const wl = nutrition && nutrition.weightLoss;
    if (!wl || !Number.isFinite(wl.targetKg) || !wl.targetDate) return '';
    const kg = ctx && ctx.person && ctx.person.weightKg;
    if (!Number.isFinite(kg)) return '';
    // Sperrt die Sicherheit ein Defizit (z. B. Schwangerschaft, Warnzeichen), keine Ziel- und Tempo-Aussage.
    if (ctx.safety && ctx.safety.noDeficit) return '';
    const p = goal.pace(kg, wl.targetKg, dateIso, wl.targetDate);
    const g = `${num1(wl.targetKg)} kg`;
    const line = (t) => `<p class="nutri-line">${esc(t)}</p>`;
    let out = '';
    if (p.status === 'invalid') out = line('Das gespeicherte Zieldatum ist ungültig. Trag unter „Angaben ändern“ ein neues Datum ein.');
    else if (p.status === 'reached') out = line(`Ziel ${g} erreicht. Glückwunsch!`);
    else if (p.status === 'past') out = line('Das Zieldatum ist vorbei. Trag ein neues Datum ein, wenn du weitermachen willst.');
    else if (p.status === 'slow' || p.status === 'ok' || p.status === 'tooFast') {
      const head = `Ziel: ${g} bis ${dateDe(wl.targetDate)}.`;
      const x = num1(p.neededPct);
      // Tempo-Stufen sind eine Praxisregel (siehe Quellen); Texte vom Entwickler am 15.12.2026 vorgegeben (Paket G).
      if (p.status === 'slow') out = line(`${head} Dafür brauchst du etwa ${x} % pro Woche: ${PACE_TEXT.slow}`);
      else if (p.status === 'ok') out = line(`${head} Dafür brauchst du etwa ${x} % pro Woche. ${PACE_TEXT.ok}`);
      else out = line(`${head} Dafür bräuchtest du etwa ${x} % pro Woche. ${PACE_TEXT.tooFast} Mit 1 % pro Woche erreichst du das Ziel etwa am ${dateDe(p.dateAt1Pct)}.`);
      if (dayNumber(wl.targetDate) - dayNumber(dateIso) < 28) out += `<p class="hint nutri-hint">${esc('Bis zum Zieldatum sind es weniger als 4 Wochen. So kurz schwankt das Gewicht stark, das Tempo ist nur grob.')}</p>`;
      const r = ctx.trend && ctx.trend.pctPerWeek;
      if (Number.isFinite(r)) out += line(`Aktuell: etwa ${(r < 0 ? '−' : r > 0 ? '+' : '')}${num1(Math.abs(r))} % pro Woche.`);
      // S1e: Rate über 1 % pro Woche, aber zu wenige Werte für den Hinweis S5. Nur außerhalb der Schutzgruppen und bei
      // bekanntem Alter; dort kein Aufruf zu häufigerem Wiegen.
      if (Number.isFinite(r) && -Math.round(r * 10) / 10 >= 1.0 && ctx.trend.perWeekMin < energyRules.FAST_MIN_PER_WEEK && !energyRules.protectedView(ctx)) out += line(UNSURE_RATE);
    }
    if (!out) return '';
    return out + '<p class="hint nutri-hint">Das Ziel ändert dein Energieziel nicht. Die App bleibt im üblichen Bereich.</p>';
  }

  const PAL = [
    [1.4, 'Fast nur sitzend (z. B. Büro)'],
    [1.6, 'Meist sitzend, zeitweise gehen (z. B. Studium)'],
    [1.8, 'Überwiegend gehen und stehen (z. B. Verkauf)'],
    [2.1, 'Körperlich schwere Arbeit (z. B. Bau)'],
  ];
  const FOOT = 'Die App ersetzt keine ärztliche oder ernährungstherapeutische Beratung.';

  function recReason(rec, shownHints) {
    let reason = explain.why(rec).reason || '';
    // Der Abgleich per Teilstring klappt nur, weil Hinweis und SAFE-Grund aus denselben TEXT-Konstanten stammen.
    for (const t of shownHints || []) if (t) reason = reason.split(t).join(' ');
    return reason.replace(/\s+/g, ' ').trim();
  }

  // ownWhy false: die Begründung steht im einen „Warum?“ der Karte (S1g, Zustandssatz).
  function recHTML(rec, shownHints, ownWhy = true) {
    const reason = ownWhy ? recReason(rec, shownHints) : '';
    const rid = esc(rec.id);
    const why = reason ? `<details class="nutri-why" data-fold="why-${rid}"><summary>Warum?</summary><p class="hint">${esc(reason)}</p></details>` : '';
    const btns = rec.action ? `<div class="nutri-btns"><button type="button" class="primary" onclick="nutritionAccept('${rid}')">Übernehmen</button><button type="button" onclick="nutritionDismiss('${rid}')">Ausblenden</button></div>` : '';
    return `<div class="nutri-rec"><p>${esc(rec.text)}</p>${btns}${why}</div>`;
  }

  const KIND_DE = { kraft: 'Krafttraining', cardio: 'Ausdauer', sonstiges: 'Sonstiges' };
  const ENDURANCE_LONG_MIN = load.LONG_MIN;
  const ENDURANCE_CARB = 'Bei viel Ausdauer über die Woche nennt die Quelle mehr Kohlenhydrate, als dein Energieziel hergibt.';
  const DAY_DE = { rest: 'Ruhetag', normal: 'normal (10 bis 119 Minuten)', long: 'lang (120 bis 179 Minuten)', veryLong: 'sehr lang (ab 180 Minuten)' };
  const N2_TXT = 'Iss in den Stunden vor der Einheit eine Mahlzeit mit Kohlenhydraten.';
  const N3_TXT = 'Bei langen Ausdauereinheiten helfen 30 bis 60 g Kohlenhydrate pro Stunde.';
  const N3B_TXT = 'Ab 2,5 Stunden können bis zu 90 g pro Stunde sinnvoll sein.';
  const F2_SHORT = 'Trink vor dem Training rechtzeitig, am besten schon einige Stunden vorher.';
  const F2_TXT = 'Trink vor dem Training rechtzeitig, am besten schon einige Stunden vorher. Wiege dich vor und nach der Einheit: Mehr als 2 % Gewichtsverlust solltest du vermeiden. Gleiche den Verlust danach aus.';
  // Z5: Einheiten mit geringer Anstrengung (x.low) lösen keine Tipps aus.
  const hard = (x) => !x.low;

  function todayLine(day) {
    const list = Array.isArray(day.sessions) ? day.sessions : [];
    if (list.length) {
      const kinds = [];
      for (const x of list) { const k = KIND_DE[x.type] || 'Sonstiges'; if (!kinds.includes(k)) kinds.push(k); }
      let t = `Heute: ${kinds.join(' und ')}`;
      if (day.minutes > 0) t += `, ${num(Math.round(day.minutes))} Min.`;
      if (Number.isFinite(day.load)) t += `, Belastung ${num(Math.round(day.load))}`;
      return t + '.';
    }
    if (day.planName) {
      if (day.planned === true && day.minutes > 0) return `Heute geplant: Plan „${day.planName}“, etwa ${num(Math.round(day.minutes))} Min. Die Kohlenhydrate richten sich danach.`;
      return `Heute geplant: Plan „${day.planName}“.`;
    }
    return 'Heute: Ruhetag. Nach dem Training passt die App die Kohlenhydrate an.';
  }

  function tipsHTML(ctx, more) {
    const day = ctx.day;
    const extra = (more || []).filter(Boolean);
    if (!day) return extra.length ? `<details class="nutri-why" data-fold="tips"><summary>Tipps für heute</summary><ul class="nutri-src">${extra.map((t) => `<li>${t}</li>`).join('')}</ul></details>` : '';
    const kg = ctx.person && ctx.person.weightKg;
    const tips = [];
    const proteinHidden = !!(ctx.macros && ctx.macros.protein && ctx.macros.protein.hidden);
    const gram = Number.isFinite(kg) ? ` je etwa ${num(Math.round(kg * 0.25))} bis ${num(Math.round(kg * 0.4))} g` : '';
    if (!proteinHidden) tips.push(`Verteile dein Eiweiß auf mindestens 4 Mahlzeiten, etwa alle 3 bis 4 Stunden,${gram || ' je etwa 0,25 bis 0,4 g pro kg Körpergewicht'}.`);
    const list = Array.isArray(day.sessions) ? day.sessions : [];
    // N2: ab lang, bei geplantem Plan mit bekannter Dauer und bei geplantem Plan ohne bekannte Dauer (Karte zeigt „Heute geplant: Plan“).
    // R12: Ein Sportblock allein löst N2 nicht aus (typeNoBlock).
    const longDay = (t) => t === 'long' || t === 'veryLong';
    if ((longDay(day.type) && (day.typeNoBlock === undefined || longDay(day.typeNoBlock))) || day.planned === true || (!list.length && day.planName)) tips.push(N2_TXT);
    const endu = list.filter((x) => x.type === 'cardio' && x.block !== 'sport' && hard(x));
    if (endu.some((x) => x.minutes >= 90)) tips.push(N3_TXT);
    if (endu.some((x) => x.minutes >= 150)) tips.push(N3B_TXT);
    // F2b: in Schutzgruppen und bei unbekanntem Alter kein Wiegen und keine Gewichtsgrenze (dieselbe Funktion wie Verlauf, Regel 8).
    const short = energyRules.protectedView(ctx);
    if (endu.some((x) => x.minutes >= 60)) tips.push(short ? F2_SHORT : F2_TXT);
    // S1g: Die Tageszeile steht als erste Zeile hier, nicht mehr oben und nicht mehr als „Tagestyp“ unter „Warum?“.
    const items = [esc(todayLine(day))].concat(tips.map(esc), extra);
    return `<details class="nutri-why" data-fold="tips"><summary>Tipps für heute</summary><ul class="nutri-src">${items.map((t) => `<li>${t}</li>`).join('')}</ul></details>`;
  }

  function dayWhy(ctx) {
    const day = ctx.day, c = ctx.macros && ctx.macros.carbs;
    if (!day || !c) return '';
    let t = '';
    const list = Array.isArray(day.sessions) ? day.sessions : [];
    const eff = day.planned === true ? day.minutes : list.filter(hard).reduce((a, x) => a + x.minutes, 0);
    if (day.strengthOnly && day.type === 'normal' && eff >= 120) t += '<li>Bei reinem Krafttraining höchstens normal.</li>';
    const em = day.effectiveMinutes;
    const lowered = day.planned !== true && Number.isFinite(em) && ((day.minutes >= 120 && em < 120) || (day.minutes >= 180 && em < 180));
    // R11: Die Karte nennt nur Gründe, die heute wirklich vorkommen.
    if (lowered && !(day.lowMinutes === 0 && day.sportNoEffortMinutes > 0)) t += '<li>Einheiten mit Anstrengung 4 oder weniger zählen für lange Tage nicht mit.</li>';
    if (lowered && day.sportNoEffortMinutes > 0) t += '<li>Ein Sportblock ohne Anstrengung zählt für lange Tage nicht mit.</li>';
    return t;
  }

  // R3 als Vorschlag mit Übernehmen und Ausblenden (Regel 3). Der Text nennt den Auslöser, der Grund alle möglichen.
  const R3_CAUSE = { form: 'deine Tagesform war an mehreren Tagen auffällig', retest: 'dein letzter Re-Test war schwächer' };
  const R3_WARN = 'Achte auf Warnzeichen: ständige Müdigkeit, häufige Infekte oder Verletzungen, bei Frauen ausbleibende Periode. Das ist keine Diagnose. Halten Beschwerden an, lass das ärztlich abklären.';
  function r3Rec(causes) {
    const c = causes && typeof causes === 'object' ? causes : { form: true, retest: false };
    const parts = [c.form ? R3_CAUSE.form : null, c.retest ? R3_CAUSE.retest : null].filter(Boolean);
    return {
      id: 'R3', category: 'health', priority: 60,
      text: `Dein Defizit ist aktiv und ${parts.join(' und ')}. Vorschlag: Defizit um 150 kcal verkleinern. ${R3_WARN}`,
      reason: 'Die App schlägt das vor, wenn dein Defizit über 150 kcal liegt und deine Tagesform an mindestens 3 von 7 Tagen auffällig war oder dein Re-Test schwächer war. Ein kleineres Defizit kann die Erholung erleichtern.',
      sources: [], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: true,
      action: { type: 'adjustKcal', delta: 150 },
    };
  }

  // D1 bis D3: Protokoll der Anpassungen (neueste zuerst, höchstens 50) und Rückgängig (nur der neueste angenommene Eintrag, bis 7 Tage).
  const MAX_DECISIONS = 50, UNDO_DAYS = 7;
  // P6c: Einträge mit target 'maintain' (Vorschlag bei schneller Abnahme ohne Defizit) wirken auf nutrition.maintain.
  const targetKey = (ruleId, target) => (target === 'maintain' ? 'maintain' : ruleId === 'E6g' ? 'gain' : 'weightLoss');
  let decisionSeq = 0;
  function newDecisionId(date) { decisionSeq += 1; return `${date}-${Date.now().toString(36)}-${decisionSeq}`; }

  function recordDecision(nutrition, e) {
    const entry = { id: e.id || newDecisionId(e.date), date: e.date, ruleId: e.ruleId, text: e.text, delta: Number.isFinite(e.delta) ? e.delta : null, status: e.status };
    if (e.prevAdjustedAt) entry.prevAdjustedAt = e.prevAdjustedAt;
    if (Number.isFinite(e.prevAdjustKcal)) entry.prevAdjustKcal = e.prevAdjustKcal;
    if (e.since) entry.since = e.since;
    if (e.undoes) entry.undoes = e.undoes;
    if (e.target === 'maintain') entry.target = 'maintain';
    if (e.method) { entry.method = e.method; if (e.prevMethod) entry.prevMethod = e.prevMethod; }
    // Paket B: Stand des Wochenplan-Modus vor dem Übernehmen (für Rückgängig), null = kein Modus gespeichert.
    if (e.ruleId === 'DP1' && e.status === 'accepted') entry.prevDayPlan = e.prevDayPlan && typeof e.prevDayPlan === 'object' ? { ...e.prevDayPlan } : null;
    // S1i: Übergang beim Formelwechsel (für Rückgängig)
    if (e.ruleId === 'F1' || e.ruleId === 'F2') {
      if (Number.isFinite(e.offset)) entry.offset = e.offset;
      if (Number.isFinite(e.prevOffset)) entry.prevOffset = e.prevOffset;
      if (e.prevOffsetSince) entry.prevOffsetSince = e.prevOffsetSince;
    }
    const list = [entry, ...(Array.isArray(nutrition.decisions) ? nutrition.decisions : [])].slice(0, MAX_DECISIONS);
    return { ...nutrition, decisions: list };
  }

  // Neuer gespeicherter Wert beim Übernehmen. Beim Aufbau mit gekappter Anpassung (gainKcal) rechnet die Änderung vom
  // wirksamen Wert, damit „150 kcal weniger“ das Ziel wirklich um 150 senkt (Prüfer-Befund B1). Sonst: gespeichert plus Änderung.
  function acceptAdjust(obj, key, delta, tdee) {
    const stored = obj && Number.isFinite(obj.adjustKcal) ? obj.adjustKcal : 0;
    if (key === 'gain') {
      const g = energyRules.gainKcal(obj, tdee);
      if (g.capped) return Math.round(g.kcal + delta);
    }
    return stored + delta;
  }

  // Paket B: Übernehmen von DP1 schaltet den Modus „Ziel folgt dem Wochenplan“ ein, mit Protokoll (Regel 3).
  function acceptDayPlan(nutrition, rec, dateIso) {
    if (!nutrition || !rec || !rec.action || rec.action.type !== 'dayPlan') return null;
    return recordDecision({ ...nutrition, dayPlan: { on: true, since: dateIso } }, { date: dateIso, ruleId: 'DP1', text: rec.text, status: 'accepted', prevDayPlan: nutrition.dayPlan || null });
  }

  // Paket B: genau ein Zustand oben. LE1 vor DP2 vor S5 vor den übrigen (S4 steht als Sicherheitshinweis, dort gibt es kein DP2).
  function stateRecOf(recs, hints) {
    const by = (id) => recs.find((r) => r.id === id);
    return by('LE1') || by('DP2') || by('S5') || (!hints.length ? recs.find((r) => !r.action) : null) || null;
  }

  function undoableDecision(nutrition, dateIso) {
    const list = nutrition && Array.isArray(nutrition.decisions) ? nutrition.decisions : [];
    const e = list.find((x) => x && x.status === 'accepted');
    // S1h: Formelwechsel (F1) bis 7 Tage zurück, solange die übernommene Formel noch gilt.
    if (e && e.ruleId === 'F1' && e.method && e.prevMethod) {
      if (list.some((x) => x && x.status === 'undone' && x.undoes === e.id)) return null;
      const d = dayNumber(dateIso) - dayNumber(e.date);
      return d >= 0 && d <= UNDO_DAYS && nutrition.bmrMethod === e.method && offsetOf(nutrition) === (Number.isFinite(e.offset) ? e.offset : 0) ? e : null;
    }
    // Paket B: Ziel nach Wochenplan (DP1), bis 7 Tage zurück, solange der übernommene Modus noch gilt.
    if (e && e.ruleId === 'DP1') {
      if (list.some((x) => x && x.status === 'undone' && x.undoes === e.id)) return null;
      const d = dayNumber(dateIso) - dayNumber(e.date);
      const dp = nutrition.dayPlan;
      return d >= 0 && d <= UNDO_DAYS && dp && dp.on === true && dp.since === e.date ? e : null;
    }
    // S1i: Schritt des Übergangs (F2), bis 7 Tage zurück, solange nichts anderes den Übergang geändert hat.
    if (e && e.ruleId === 'F2' && Number.isFinite(e.offset)) {
      if (list.some((x) => x && x.status === 'undone' && x.undoes === e.id)) return null;
      const d = dayNumber(dateIso) - dayNumber(e.date);
      return d >= 0 && d <= UNDO_DAYS && offsetOf(nutrition) === e.offset ? e : null;
    }
    if (!e || !Number.isFinite(e.delta) || e.delta === 0) return null;
    if (list.some((x) => x && x.status === 'undone' && x.undoes === e.id)) return null;
    const age = dayNumber(dateIso) - dayNumber(e.date);
    if (!(age >= 0 && age <= UNDO_DAYS)) return null;
    const obj = nutrition[targetKey(e.ruleId, e.target)];
    // Nur das Objekt, das diese Übernahme geändert hat (nicht ein später neu angelegtes).
    if (!obj || typeof obj !== 'object' || obj.adjustedAt !== e.date) return null;
    // Ruhendes gain (außerhalb des Überschusses): adjustKcal wirkt gerade nicht, also kein Rückgängig.
    if (obj.inactiveSince) return null;
    if (e.since && obj.since !== e.since) return null;
    return e;
  }

  function undoDecision(nutrition, dateIso) {
    const e = undoableDecision(nutrition, dateIso);
    if (!e) return null;
    if (e.ruleId === 'DP1') {
      const n = { ...nutrition, dismissed: { ...(nutrition.dismissed || {}), DP1: dateIso } };
      if (e.prevDayPlan && typeof e.prevDayPlan === 'object') n.dayPlan = { ...e.prevDayPlan }; else delete n.dayPlan;
      return recordDecision(n, { date: dateIso, ruleId: 'DP1', text: e.text, status: 'undone', undoes: e.id });
    }
    if (e.ruleId === 'F1' || e.ruleId === 'F2') {
      const dis = { ...(nutrition.dismissed || {}), [e.ruleId]: dateIso };
      const n = withOffset({ ...nutrition, dismissed: dis }, Number.isFinite(e.prevOffset) ? e.prevOffset : 0, e.prevOffsetSince);
      if (e.ruleId === 'F1') n.bmrMethod = e.prevMethod;
      return recordDecision(n, { date: dateIso, ruleId: e.ruleId, text: e.text, status: 'undone', undoes: e.id, method: e.method, prevMethod: e.prevMethod, offset: e.offset, prevOffset: e.prevOffset });
    }
    const key = targetKey(e.ruleId, e.target);
    // Mit gemerktem Vorwert genau zurück (auch nach gekapptem Übernehmen), sonst wie bisher minus Änderung.
    const obj = { ...nutrition[key], adjustKcal: Number.isFinite(e.prevAdjustKcal) ? e.prevAdjustKcal : (Number.isFinite(nutrition[key].adjustKcal) ? nutrition[key].adjustKcal : 0) - e.delta };
    if (e.prevAdjustedAt) obj.adjustedAt = e.prevAdjustedAt; else delete obj.adjustedAt;
    // Derselbe Vorschlag soll nicht sofort wieder auf der Karte stehen.
    const dismissed = { ...(nutrition.dismissed || {}), [e.ruleId]: dateIso };
    return recordDecision({ ...nutrition, [key]: obj, dismissed }, { date: dateIso, ruleId: e.ruleId, text: e.text, delta: e.delta, status: 'undone', undoes: e.id, target: e.target });
  }

  const STATUS_DE = { accepted: 'übernommen', dismissed: 'ausgeblendet', undone: 'rückgängig gemacht' };
  function decisionLine(e) {
    if (e.ruleId === 'DP1') return `${dateDe(e.date)} · Ziel nach Wochenplan · ${STATUS_DE[e.status] || ''}`;
    if (e.ruleId === 'F2') return `${dateDe(e.date)} · Übergang · ${STATUS_DE[e.status] || ''}`;
    if (e.ruleId === 'F1' && e.method) return `${dateDe(e.date)} · Formel ${energyRules.FORMULA_DE[e.method] || e.method} · ${STATUS_DE[e.status] || ''}`;
    const what = Number.isFinite(e.delta) && e.delta !== 0 ? `${num(Math.abs(e.delta))} kcal ${e.delta < 0 ? 'weniger' : 'mehr'} pro Tag` : 'Vorschlag';
    return `${dateDe(e.date)} · ${what} · ${STATUS_DE[e.status] || ''}`;
  }

  function decisionsHTML(nutrition, dateIso) {
    const list = nutrition && Array.isArray(nutrition.decisions) ? nutrition.decisions.filter((e) => e && STATUS_DE[e.status]) : [];
    if (!list.length) return '';
    const u = undoableDecision(nutrition, dateIso);
    const rows = list.map((e) => `<li>${esc(decisionLine(e))}${u && u.id === e.id ? ' <button type="button" onclick="nutritionUndo()">Rückgängig</button>' : ''}</li>`).join('');
    return `<details class="nutri-why nutri-log" data-fold="log"><summary>Bisherige Anpassungen</summary><ul class="nutri-src">${rows}</ul></details>`;
  }

  function gainTxt(nutrition, e) {
    const stored = nutrition && nutrition.gain && !nutrition.gain.inactiveSince && Number(nutrition.gain.adjustKcal);
    // Anzeige folgt dem wirksamen Wert (Regel 9, Prüfer-Befund B3)
    const adj = e && Number.isFinite(e.gainKcal) ? e.gainKcal : stored;
    if (e && e.gainCapped && Number.isFinite(adj)) return `Muskelaufbau: 20 % über dem Bedarf. Das ist die obere Grenze, deine übernommene Anpassung von plus ${num(stored)} kcal wird dafür auf plus ${num(Math.round(e.gainKcal))} kcal gekürzt.`;
    if (!Number.isFinite(adj) || adj === 0) return 'Muskelaufbau: 10 % über dem Bedarf (Bereich 10 bis 20 %).';
    return `Muskelaufbau: 10 % über dem Bedarf ${adj > 0 ? 'plus' : 'minus'} ${num(Math.abs(adj))} kcal angepasst.`;
  }

  // S1h Variante a: Daten ohne bmrMethod bekommen einmal die Formel, mit der die App bisher rechnete (keine Änderung am Ziel).
  function syncBmrMethod(nutrition, todayIso) {
    if (!nutrition || typeof nutrition !== 'object') return null;
    const by = nutrition.body && nutrition.body.birthYear;
    if (!(typeof by === 'number' && Number.isFinite(by))) return null;
    if (energy.METHODS.includes(nutrition.bmrMethod)) return null;
    return { ...nutrition, bmrMethod: energy.legacyMethod(by, todayIso) };
  }

  // S1i: gespeicherter Übergang (bmrOffset in kcal Grundumsatz, seit bmrOffsetSince). 0 heißt: kein Feld.
  function offsetOf(n) { return n && Number.isFinite(n.bmrOffset) ? Math.round(n.bmrOffset) : 0; }
  function withOffset(n, off, since) {
    const out = { ...n };
    if (Number.isFinite(off) && off !== 0) { out.bmrOffset = off; out.bmrOffsetSince = since; } else { delete out.bmrOffset; delete out.bmrOffsetSince; }
    return out;
  }

  // S1h: Formelvorschlag F1 übernehmen, mit Protokoll (Rückgängig bis 7 Tage).
  // S1i: F1 mit Übergang (action.offset) und F2 (nächster Schritt, action.type bmrOffset).
  function acceptMethod(nutrition, rec, dateIso) {
    if (!nutrition || !rec || !rec.action) return null;
    const prevOffset = offsetOf(nutrition), prevOffsetSince = nutrition.bmrOffsetSince;
    if (rec.action.type === 'bmrOffset' && Number.isFinite(rec.action.offset)) {
      const n = withOffset(nutrition, rec.action.offset, dateIso);
      return recordDecision(n, { date: dateIso, ruleId: 'F2', text: rec.text, status: 'accepted', offset: offsetOf(n), prevOffset, prevOffsetSince });
    }
    if (rec.action.type !== 'bmrMethod' || !energy.METHODS.includes(rec.action.method)) return null;
    const by = nutrition.body && nutrition.body.birthYear;
    const prevMethod = energy.METHODS.includes(nutrition.bmrMethod) ? nutrition.bmrMethod : energy.legacyMethod(by, dateIso);
    const n = withOffset({ ...nutrition, bmrMethod: rec.action.method }, Number.isFinite(rec.action.offset) ? rec.action.offset : 0, dateIso);
    return recordDecision(n, { date: dateIso, ruleId: 'F1', text: rec.text, status: 'accepted', method: rec.action.method, prevMethod, offset: offsetOf(n), prevOffset, prevOffsetSince });
  }

  // Lebenszyklus von gain: folgt dem Energiemodus. Gibt das neue Objekt zurück oder null, wenn sich nichts ändert.
  // gain wird nie gelöscht (Regel 3): Außerhalb des Überschusses oder in einer Schutzgruppe markiert inactiveSince es,
  // adjustKcal wirkt dann nicht. Beim Wiedereintritt fällt inactiveSince weg, die übernommene Anpassung gilt wieder.
  // resumedAt startet die Wartezeit für E6g neu, weil der Trend sonst Wochen außerhalb des Überschusses enthält.
  function syncGain(nutrition, mode, todayIso, protectedGroup) {
    if (!nutrition || typeof nutrition !== 'object' || !mode) return null;
    const g = nutrition.gain;
    if (mode === 'surplus' && !protectedGroup) {
      if (!g) return { ...nutrition, gain: { since: todayIso, adjustKcal: 0 } };
      if (!g.inactiveSince) return null;
      const gain = { ...g, resumedAt: todayIso };
      delete gain.inactiveSince;
      return { ...nutrition, gain };
    }
    if (!g || g.inactiveSince) return null;
    return { ...nutrition, gain: { ...g, inactiveSince: todayIso } };
  }

  // Lebenszyklus von weightLoss wie bei gain: Außerhalb des Defizits (Schutzgruppe, Taper, Saison) merkt pausedSince
  // den Beginn der Ruhe. Beim Wiedereintritt ins Defizit fällt pausedSince weg und resumedAt startet die 14 Tage für E6 neu.
  // Gibt das neue Objekt zurück oder null, wenn sich nichts ändert. Nichts wird gelöscht außer pausedSince.
  function syncWeightLoss(nutrition, mode, todayIso) {
    if (!nutrition || typeof nutrition !== 'object' || !mode) return null;
    const wl = nutrition.weightLoss;
    if (!wl || typeof wl !== 'object') return null;
    if (mode === 'deficit') {
      if (!wl.pausedSince) return null;
      const next = { ...wl, resumedAt: todayIso };
      delete next.pausedSince;
      return { ...nutrition, weightLoss: next };
    }
    if (wl.pausedSince) return null;
    return { ...nutrition, weightLoss: { ...wl, pausedSince: todayIso } };
  }

  function cardHTML(ctx, nutrition, dateIso, extra) {
    const head = '<h2>Ernährung</h2>';
    const foot = `<p class="hint nutri-foot">${esc(FOOT)}</p>`;
    if (!ctx || !nutrition || !nutrition.body || (ctx.missing || []).includes('body')) {
      return `<details class="card"><summary>Ernährung · optional</summary>${head}<p class="hint">Trage Größe, Geburtsjahr, Geschlecht und deinen Alltag ein. Dann zeigt die App einen Startwert für Energie und Eiweiß.</p><button type="button" class="primary" onclick="nutritionOpen()">Körperdaten eintragen</button>${foot}</details>`;
    }
    const edit = '<button type="button" onclick="nutritionOpen()">Angaben ändern</button>';
    const sf = ctx.safety || { reasons: [], notes: [] };
    const hints = [];
    for (const r of sf.reasons || []) if (r.id === 'S1' || r.id === 'S2' || r.id === 'S4' || nutrition.weightLoss) hints.push(r);
    for (const n of sf.notes || []) hints.push(n);
    const dis = (nutrition.dismissed) || {};
    const limit = dayNumber(dateIso) - 7;
    let recs = (ctx.recommendations || []).filter((r) => {
      const d = dis[r.id];
      return !(d && dayNumber(d) > limit);
    });
    // S1g: In Schutzgruppen und bei unbekanntem Alter kein Satz zum Abnehmen (Regel 2). Sonst sagen Saison-Satz,
    // „Abnehmen ist pausiert“ und der Hinweis S5 zusammen einen Zustand: es bleibt der genaueste.
    const prot = energyRules.protectedView(ctx);
    const loss = (t) => /abnehm/i.test(String(t || ''));
    if (prot) {
      for (let k = hints.length - 1; k >= 0; k--) if (loss(hints[k].text)) hints.splice(k, 1);
      recs = recs.filter((r) => !loss(r.text));
    }
    let s5 = recs.find((r) => r.id === 'S5');
    // Paket A LE1: Bei Warnzeichen (S4) sagt der Sicherheitstext schon „Lass das ärztlich abklären.“, in Schutzgruppen auch S5.
    // Sonst ist LE1 der Zustand oben; S5 bleibt nur mit seinem Vorschlag (Übernehmen) als eigene Zeile.
    let le1 = recs.find((r) => r.id === 'LE1');
    if (le1 && (hints.some((h) => h.id === 'S4') || (prot && s5))) { recs = recs.filter((r) => r !== le1); le1 = null; }
    if (le1 && s5 && !s5.action) { recs = recs.filter((r) => r !== s5); s5 = null; }
    if (s5 && /in der Saison/.test(s5.text)) for (let k = hints.length - 1; k >= 0; k--) if (hints[k].id === 'S7' && /^In der Saison/.test(hints[k].text)) hints.splice(k, 1);
    if (s5 || hints.some((h) => (sf.reasons || []).includes(h))) recs = recs.filter((r) => r.id !== 'SAFE');
    // Prüfer Paket B: Im Modus enthält das Ziel keinen 28-Tage-Zuschlag, also auch kein Satz und keine Zeile dazu (Regel 8 und 9).
    const dpOnUi = !!(ctx.energy && ctx.energy.dayPlan && ctx.energy.dayPlan.on === true);
    const bc = !dpOnUi && ctx.energy && ctx.energy.bonusChange;
    const bonusLine = bc && bc.deltaTargetKcal ? `<p class="hint nutri-hint nutri-bonus">${esc('Dein Energieziel ist seit gestern um ' + Math.abs(bc.deltaTargetKcal) + ' kcal ' + (bc.deltaTargetKcal > 0 ? 'gestiegen, weil du in den letzten 28 Tagen mehr trainiert hast.' : 'gesunken, weil du in den letzten 28 Tagen weniger trainiert hast.'))}</p>` : '';
    const hintOne = (h) => `<p class="hint nutri-hint">${esc(h.text)}</p>` + (h.id === 'S4' ? '<button type="button" onclick="nutritionOpen()">Gesundheitsfragen</button>' : '');
    const hintHTML = bonusLine + hints.map(hintOne).join('');
    if (!ctx.energy) {
      return `${head}<p class="hint">Für die Berechnung fehlt ein aktuelles Körpergewicht. Trage es unter Analyse › Körpergewicht ein.</p>${le1 ? `<div class="nutri-state">${recHTML(le1, [], false)}</div>` : ''}${hintHTML}${edit}${foot}`;
    }
    const e = ctx.energy, m = ctx.macros;
    const target = Math.round(e.target / 10) * 10;
    const c = m.carbs;
    const cMin = Math.round(c.min), cMax = Math.round(c.max);
    const carbLine = cMin === cMax ? `ca. ${num(cMax)} g pro Tag` : `${num(cMin)} bis ${num(cMax)} g pro Tag`;
    // S1o: Tage mit mindestens 120 Minuten Ausdauer (Typ Ausdauer mit Anstrengung) und gekappte Kohlenhydrate: ein sichtbarer Satz
    // ohne Zahl, nur für Erwachsene außerhalb der Schutzgruppen (Praxisregel enduranceCarbNote). Er ersetzt dann den Satz unter „Warum?“.
    const adultOpen = !energyRules.protectedView(ctx) && !!(ctx.person && Number.isFinite(ctx.person.age) && ctx.person.age >= 18);
    // Prüfer S1o: nur Ausdauerminuten zählen (Typ Ausdauer, mit Anstrengung), nicht Kraft, Sonstiges oder ein Sportblock ohne Ausdauer.
    const enduMin = ((ctx.day && Array.isArray(ctx.day.sessions)) ? ctx.day.sessions : []).filter((x) => x.type === 'cardio' && !x.low).reduce((a, x) => a + (Number(x.minutes) || 0), 0);
    const endNote = c.capped && enduMin >= ENDURANCE_LONG_MIN && adultOpen;
    const beforeHTML = ctx.day && ctx.day.carbDayBefore === true ? `<p class="hint nutri-hint">${esc(CARB_DAY_BEFORE)}</p>` : '';
    const endHTML = endNote ? `<p class="hint nutri-hint nutri-endurance">${esc(ENDURANCE_CARB)}</p>` : '';
    const carbCap = c.capped && !endNote ? '<p class="hint nutri-hint">Dein Energieziel lässt gerade weniger Kohlenhydrate zu als empfohlen.</p>' : '';
    const lines = [
      `<p class="nutri-line"><b>Energie:</b> ca. ${num(target)} kcal pro Tag · ${esc(e.kind)}</p>`,
      m.protein.hidden
        ? `<p class="nutri-line"><b>Eiweiß:</b> In ${m.protein.hiddenFor === 'lactating' ? 'der Stillzeit' : m.protein.hiddenFor === 'checkup' ? 'Schwangerschaft und Stillzeit' : 'der Schwangerschaft'} bitte ärztlich oder mit Ernährungsberatung abstimmen.</p>`
        : `<p class="nutri-line"><b>Eiweiß:</b> ${num(Math.round(m.protein.min))} bis ${num(Math.round(m.protein.max))} g pro Tag</p>`,
      `<p class="nutri-line"><b>Fett:</b> mindestens ${num(Math.round(m.fatMinG))} g pro Tag</p>`,
      `<p class="nutri-line"><b>Kohlenhydrate:</b> ${carbLine}</p>`,
    ].join('');
    const cunn = e.method === 'cunningham';
    const formulaLi = cunn
      ? `Formel: Cunningham-Formel mit deinem Körperfett (${num1(e.bodyFatPct)} %), fettfreie Masse ca. ${num1(e.ffmKg)} kg, Grundumsatz ca. ${num(Math.round(e.bmr))} kcal`
      : `Formel: ${e.method === 'faoWho' ? 'FAO/WHO' : e.method === 'tenHaaf' ? 'Ten-Haaf-Formel (Alter 18 bis 35)' : 'Harris-Benedict-Formel'}, Grundumsatz ca. ${num(Math.round(e.bmr))} kcal${e.bmrOffset ? `, davon ${e.bmrOffset > 0 ? 'plus' : 'minus'} ${num(Math.abs(e.bmrOffset))} kcal Übergang von der bisherigen Formel` : ''}`;
    const carbLi = `Kohlenhydrate: ${num((c.perKg || [3, 5])[0])} bis ${num((c.perKg || [3, 5])[1])} g pro kg Körpergewicht`;
    // S1g: „Körperfett fehlt“ und „Trägst du unter Analyse …“ werden ein Knopf. Nicht bei unter 18 und in der Schwangerschaft.
    const bfAsk = !(cunn || sf.pregnant || (ctx.person && ctx.person.age < 18));
    const bfLi = bfAsk ? '<li><button type="button" onclick="nutritionMoreExact()">Genauer rechnen</button></li>' : '';
    const modeTxt = e.mode === 'deficit' ? `Abnehmen: ${num(Math.round(e.deficit))} kcal unter dem Bedarf.` : e.mode === 'surplus' ? gainTxt(nutrition, e) : e.maintainKcal > 0 ? `Gewicht halten, plus ${num(e.maintainKcal)} kcal übernommen.` : 'Gewicht halten.';
    const palLegacyLi = (Number(e.palBonusLegacyKcal) > Number(e.palBonusKcal || 0)) ? `<li>${esc('Der Bewegungszuschlag zählt jetzt nur Einheiten mit abgehaktem Satz und Dauer ab 30 Minuten, deshalb ist dein Energieziel niedriger.')}</li>` : '';
    // Bedingungen des Zuschlags (Referenzwert, Quelle nur auf der Quellen-Seite).
    const life = nutrition.lifeStage || {};
    let extraLi = '';
    // Die Bedingungen stehen seit Paket H im angezeigten Satz (S1), nicht mehr zusätzlich unter „Warum?“.
    const ev = ctx.ev;
    let evLi = '', evOpen = '';
    if (ev) {
      if (ev.missingReason || !Number.isFinite(ev.value)) evLi = bfAsk ? '' : `<li>${esc('Für die Energieverfügbarkeit fehlen Körperfett oder Kalorienangaben der Uhr.')}</li>`;
      else {
        evLi = `<li>${esc(`Energieverfügbarkeit (geplant, Mittel 7 Tage): ${ev.value < 0 ? 'minus ' + num(Math.abs(ev.value)) : num(ev.value)} kcal pro kg fettfreie Masse. Berechnet aus deinem Energieziel minus Trainingsverbrauch (Schätzung der Uhr).`)}</li>`;
        if (ev.sex === 'm') evLi += `<li>${esc('Für Männer gibt es keinen gesicherten Grenzwert. Studien zeigen, dass Männer erst bei stärkerem Defizit reagieren. Es gibt aber deutlich weniger Daten als zu Frauen, und auch Männer können betroffen sein.')}</li>`;
        else if (ev.lowHint) evOpen = `<div class="nutri-ev-open"><p class="hint nutri-hint">${esc('Deine geplante Energieverfügbarkeit lag an mehreren Tagen unter 30. Das kann das Risiko für Zyklusstörungen erhöhen. Prüf die Gesundheitsfragen zu Warnzeichen. Das ist keine Diagnose.')}</p><button type="button" onclick="nutritionOpen()">Gesundheitsfragen</button></div>`;
        else if (ev.band === 'reduced' || ev.band === 'low') evLi += `<li>${esc('Unter dem Bereich von etwa 45.')}</li>`;
      }
    }
    const r3On = extra && extra.r3 && ctx.r3Allowed !== false && Number(e.deficit) > 150 && !(dis.R3 && dayNumber(dis.R3) > limit);
    const r3HTML = r3On ? `<div class="nutri-r3">${recHTML(r3Rec(extra.r3), [])}</div>` : '';
    // S1g: Oben stehen die vier Zahlen und höchstens ein Zustand. Weitere Hinweise, Ziel und Bonus stehen unter „Warum?“.
    const stateRec = stateRecOf(recs, hints);
    const stateHint = stateRec ? null : hints[0] || null;
    const restHints = hints.filter((h) => h !== stateHint);
    const stateReason = stateRec ? recReason(stateRec, hints.map((h) => h.text)) : '';
    const stateHTML = stateRec ? `<div class="nutri-state${stateRec.id === 'DP2' ? ' warn' : ''}">${recHTML(stateRec, hints.map((h) => h.text), false)}</div>` : stateHint ? `<div class="nutri-state">${hintOne(stateHint)}</div>` : '';
    const actionRecs = recs.filter((r) => r !== stateRec && r.action);
    const noteRecs = recs.filter((r) => r !== stateRec && !r.action);
    // S1h Punkt 6: Formelvorschlag ausgeblendet und bisherige Formel außerhalb ihres Altersbands: ein Satz ohne Zahl.
    const outBand = e.formulaOutOfBand === true && !energyRules.protectedView(ctx) && dis.F1 && dayNumber(dis.F1) > limit;
    const whyTop = (stateReason ? `<p class="hint">${esc(stateReason)}</p>` : '') + (outBand ? `<p class="hint">${esc(OUT_OF_BAND)}</p>` : '') + goalHTML(ctx, nutrition, dateIso) + bonusLine + carbCap + restHints.map(hintOne).join('');
    // Paket B: im Modus die Rechnung für heute. Alltag als Rest, damit die gezeigten Zahlen genau den Bedarf ergeben (Regel 9).
    const dpw = e.dayPlan && e.dayPlan.on === true ? e.dayPlan : null;
    const dpItems = dpw ? dpw.items || [] : [];
    const dayPlanLi = dpw ? `<li>${esc(`Heute: Alltag ${num(dpw.need - dpItems.reduce((a, x) => a + x.kcal, 0))} kcal${dpItems.map((x) => `, ${energyRules.KIND_DE[x.kind] || 'Ausdauer'} ${x.minutes} Minuten ${num(x.kcal)} kcal`).join('')}.`)}</li>` : '';
    const why = `<details class="nutri-why" data-fold="why"><summary>Warum?</summary>${whyTop}<ul class="nutri-src"><li>${esc(formulaLi)}</li>${dayPlanLi}<li>Alltag: Faktor ${esc(num(e.pal))}${e.palBonusKcal && !dpw ? `, dazu ${esc(num(e.palBonusKcal))} kcal Zuschlag für regelmäßiges Training` : ''}</li><li>${dpw ? 'Bedarf im Wochenmittel' : 'Bedarf'}: ca. ${num(Math.round(e.tdee / 10) * 10)} kcal. ${esc(modeTxt)}${e.extraKcal ? ` Zuschlag: ${num(e.extraKcal)} kcal.` : ''}</li>${extraLi}<li>${esc(carbLi)}</li>${palLegacyLi}${evLi}${dayWhy(ctx)}${bfLi}</ul></details>${evOpen}`;
    const shown = hints.map((h) => h.text);
    return `${head}${lines}${beforeHTML}${endHTML}${stateHTML}${actionRecs.map((r) => recHTML(r, shown)).join('')}${r3HTML}${why}${tipsHTML(ctx, noteRecs.map((r) => recHTML(r, shown)))}${decisionsHTML(nutrition, dateIso)}${edit}${foot}`;
  }

  const CARB_DAY_BEFORE = 'Morgen ist ein langer Trainingstag, deshalb heute etwas mehr Kohlenhydrate.';
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  // Paket A: gemeinsame Teile für das Ernährungsformular und den Körper-Schritt der Erstanalyse (Regel 8).
  function bodyFieldsHTML(b, chk, val, pal) {
    return `<label>Größe (cm)<input type="number" name="height" inputmode="numeric" value="${val(b.heightCm)}"></label>
<label>Geburtsjahr<input type="number" name="birthYear" inputmode="numeric" value="${val(b.birthYear)}"></label>
<label>Geburtsmonat<select name="birthMonth"><option value=""${b.birthMonth ? '' : ' selected'}>nicht angeben</option>${MONTHS.map((t, i) => `<option value="${i + 1}"${b.birthMonth === i + 1 ? ' selected' : ''}>${t}</option>`).join('')}</select></label><p class="hint">Optional, macht Schutzregeln und Formeln genauer.</p>
<fieldset class="nutri-fs"><legend>Geschlecht</legend><label class="nutri-opt"><input type="radio" name="sex" value="f"${chk(b.sex === 'f')}> <span>Frau</span></label><label class="nutri-opt"><input type="radio" name="sex" value="m"${chk(b.sex === 'm')}> <span>Mann</span></label><p class="hint">Die Formeln unterscheiden nur diese zwei Angaben.</p></fieldset>
<fieldset class="nutri-fs"><legend>Alltag</legend>${pal}</fieldset>
`;
  }
  function femaleHTML(life, chk, val, f, tri) {
    return `<div id="nutriFemale" class="nutri-fs"${f ? '' : ' hidden'}>
<label class="nutri-opt"><input type="checkbox" name="pregnant"${chk(life.pregnant)}> <span>Ich bin schwanger</span></label>
<label>Trimester<select name="trimester"><option value="">bitte wählen</option>${tri}</select></label>
<label class="nutri-opt"><input type="checkbox" name="lactating"${chk(life.lactating)}> <span>Ich stille</span></label>
<label>Entbunden am<input type="date" name="birthDate" value="${val(life.birthDate)}"></label>
<label class="nutri-opt"><input type="checkbox" name="cesarean"${chk(life.cesarean)}> <span>Kaiserschnitt</span></label></div>`;
  }
  function redsHTML(rf, chk, f) {
    return `<fieldset id="nutriReds" class="nutri-fs"><legend>Warnzeichen für zu wenig Energie</legend><p class="hint">Kreuze an, was auf dich zutrifft. Das ist keine Diagnose.</p>
<label class="nutri-opt" id="nutriPeriod"${f ? '' : ' hidden'}><input type="checkbox" name="periodMissing"${chk(rf.periodMissing)}> <span>Meine Periode bleibt aus oder ist unregelmäßig geworden</span></label>
<label class="nutri-opt"><input type="checkbox" name="oftenInjuredOrIll"${chk(rf.oftenInjuredOrIll)}> <span>Ich bin auffällig oft verletzt oder krank</span></label>
<label class="nutri-opt"><input type="checkbox" name="alwaysExhausted"${chk(rf.alwaysExhausted)}> <span>Ich fühle mich dauerhaft erschöpft</span></label></fieldset>`;
  }
  // Körper-Schritt: Größe bis Alltag, Lebensphase, Warnzeichen, dazu Gewicht und Taille (Messwerte von heute).
  function embeddedHTML(n, b, life, rf, chk, val, f, pal, tri, opts) {
    const m = (opts && opts.marker) || {};
    const num = (v) => (v == null ? '' : esc(String(v).replace('.', ',')));
    const opt = opts && opts.weightOptional;
    return `<form id="setupBodyForm" onsubmit="return false" onchange="setupBodyInput()" oninput="setupBodyInput()">
${bodyFieldsHTML(b, chk, val, pal)}
<label>Gewicht heute (kg)<input type="text" name="weight" inputmode="decimal" value="${num(m.weight)}"></label><p class="hint" id="setupWeightHint">${opt ? 'Freiwillig.' : 'Für Grundumsatz und Verlauf.'}</p>
<label>Taillenumfang (cm)<input type="text" name="waist" inputmode="decimal" value="${num(m.waist)}"></label><p class="hint">Freiwillig.</p>
${femaleHTML(life, chk, val, f, tri)}
${redsHTML(rf, chk, f)}
<p class="nutri-err" id="setupBodyErr" role="alert"></p></form>`;
  }

  function formHTML(nutrition, opts) {
    const n = nutrition || {};
    const b = n.body || {};
    const wl = n.weightLoss;
    const life = n.lifeStage || {};
    const rf = n.redsFlags || {};
    const chk = (v) => (v ? ' checked' : '');
    const val = (v) => (v == null ? '' : esc(v));
    const f = b.sex === 'f';
    const pal = PAL.map(([v, t]) => `<label class="nutri-opt"><input type="radio" name="pal" value="${v}"${chk(b.pal === v)}> <span>${esc(t)}</span></label>`).join('');
    const tri = [1, 2, 3].map((t) => `<option value="${t}"${life.trimester === t ? ' selected' : ''}>${t}. Trimester</option>`).join('');
    const gainGoal = !!(opts && opts.goal === 'hypertrophy');
    const LY = [['lt1', 'Unter 1 Jahr'], ['1to3', '1 bis 3 Jahre'], ['gt3', 'Mehr als 3 Jahre']];
    const ly = LY.map(([v, t]) => `<label class="nutri-opt"><input type="radio" name="liftingYears" value="${v}"${chk(n.liftingYears === v)}> <span>${esc(t)}</span></label>`).join('');
    const emb = !!(opts && opts.embedded);
    if (emb) return embeddedHTML(n, b, life, rf, chk, val, f, pal, tri, opts);
    return `<h2>Körperdaten für Ernährung</h2><form id="nutritionForm" onsubmit="return false" onchange="nutritionFormToggle()">
${bodyFieldsHTML(b, chk, val, pal)}${n.dayPlan && n.dayPlan.on === true ? '<label class="nutri-opt"><input type="checkbox" name="dayPlan" checked> <span>Ziel folgt dem Wochenplan</span></label>' : ''}<label class="nutri-opt"><input type="checkbox" name="loss"${chk(!!wl)}> <span>Ich möchte abnehmen</span></label>
<fieldset id="nutriGain" class="nutri-fs" data-goal="${gainGoal ? '1' : ''}"${gainGoal && !wl ? '' : ' hidden'}><legend>Wie lange trainierst du schon regelmäßig mit Gewichten?</legend>${ly}<p class="hint">Die App prüft damit, ob deine Zunahme zum Muskelaufbau passt.</p></fieldset>
${femaleHTML(life, chk, val, f, tri)}
<div id="nutriLoss" class="nutri-fs"${wl ? '' : ' hidden'}>
<label>Zielgewicht (kg)<input type="text" name="targetKg" inputmode="decimal" value="${wl && wl.targetKg != null ? esc(String(wl.targetKg).replace('.', ',')) : ''}"></label>
<label>Bis wann?<input type="date" name="targetDate" value="${val(wl && wl.targetDate)}"></label>
<p class="hint">Beides ist freiwillig. Die App zeigt dir, welches Tempo dafür nötig wäre.</p>
</div>
${redsHTML(rf, chk, f)}
<p class="nutri-err" id="nutriErr" role="alert"></p>
<div class="main-two"><button type="button" onclick="nutritionClose()">Abbrechen</button><button type="button" class="primary" onclick="nutritionSave()">Speichern</button></div></form>`;
  }

  function readForm(formEl, prev, dateIso, opts) {
    const q = (n) => formEl.querySelector(`[name="${n}"]`);
    const checked = (n) => { const e = q(n); return !!(e && e.checked); };
    const radio = (n) => { const e = formEl.querySelector(`[name="${n}"]:checked`); return e ? e.value : null; };
    const height = Number(q('height').value);
    if (!q('height').value.trim() || !Number.isFinite(height) || height < 120 || height > 230) return { ok: false, error: 'Bitte Größe zwischen 120 und 230 cm eintragen.' };
    const by = Number(q('birthYear').value);
    // S1h: jüngstmögliches Alter (Jahr minus Geburtsjahr minus 1), damit die Grenze 14 nicht zu früh gilt.
    const bmRaw = q('birthMonth') ? q('birthMonth').value : '';
    const bm = bmRaw === '' ? null : Number(bmRaw);
    if (bm !== null && !energy.validMonth(bm)) return { ok: false, error: 'Bitte einen Geburtsmonat auswählen oder leer lassen.' };
    const age = energy.ageMin(by, dateIso, bm);
    if (!q('birthYear').value.trim() || !Number.isInteger(by) || age < 14 || age > 100) return { ok: false, error: 'Bitte ein Geburtsjahr für ein Alter zwischen 14 und 100 eintragen.' };
    const sex = radio('sex');
    if (sex !== 'f' && sex !== 'm') return { ok: false, error: 'Bitte Frau oder Mann auswählen.' };
    const pal = Number(radio('pal'));
    if (![1.4, 1.6, 1.8, 2.1].includes(pal)) return { ok: false, error: 'Bitte deinen Alltag auswählen.' };

    const old = (prev && prev.weightLoss) || null;
    let weightLoss = null;
    if (checked('loss')) weightLoss = { since: (old && old.since) || dateIso, adjustKcal: old && Number.isFinite(old.adjustKcal) ? old.adjustKcal : 0 };
    if (weightLoss && old && old.adjustedAt) weightLoss.adjustedAt = old.adjustedAt;
    // N8-1: Ruhe und Wiedereintritt bleiben erhalten, sonst begänne die Wartezeit für E6 falsch.
    if (weightLoss && old && old.pausedSince) weightLoss.pausedSince = old.pausedSince;
    if (weightLoss && old && old.resumedAt) weightLoss.resumedAt = old.resumedAt;
    if (weightLoss) {
      const tk = q('targetKg') ? q('targetKg').value.trim() : '';
      const td = q('targetDate') ? q('targetDate').value.trim() : '';
      if (tk || td) {
        if (!tk || !td) return { ok: false, error: 'Bitte Zielgewicht und Datum beide ausfüllen oder beide leer lassen.' };
        const kg = Number(tk.replace(',', '.'));
        if (!/^\d+([.,]\d+)?$/.test(tk) || !Number.isFinite(kg) || kg < 30 || kg > 300) return { ok: false, error: 'Bitte ein Zielgewicht zwischen 30 und 300 kg eintragen.' };
        if (!goal.validDate(td)) return { ok: false, error: 'Bitte ein gültiges Datum eintragen.' };
        if (dayNumber(td) <= dayNumber(dateIso)) return { ok: false, error: 'Bitte ein Zieldatum nach heute eintragen.' };
        weightLoss.targetKg = kg;
        weightLoss.targetDate = td;
      }
    }

    let lifeStage = null;
    if (sex === 'f') {
      const pregnant = checked('pregnant'), lactating = checked('lactating');
      const birthDate = q('birthDate').value || '';
      if (pregnant || lactating || birthDate) {
        lifeStage = { pregnant, lactating };
        if (pregnant && q('trimester').value) lifeStage.trimester = Number(q('trimester').value);
        if (birthDate) { lifeStage.birthDate = birthDate; lifeStage.cesarean = checked('cesarean'); }
      }
    }
    let redsFlags = null;
    {
      const rf2 = { periodMissing: sex === 'f' && checked('periodMissing'), oftenInjuredOrIll: checked('oftenInjuredOrIll'), alwaysExhausted: checked('alwaysExhausted') };
      // Warnzeichen gelten unabhängig vom Abnehmen (Stufe 1). Ohne Haken und ohne Abnehmen bleibt das Feld wie bisher leer.
      if (weightLoss || rf2.periodMissing || rf2.oftenInjuredOrIll || rf2.alwaysExhausted) redsFlags = rf2;
    }
    // Basis ist der bisherige Stand: unbekannte Felder (z. B. aus neueren Sicherungen) und gain bleiben erhalten (R10-3, R3-2).
    const value = {
      ...(prev && typeof prev === 'object' ? prev : {}),
      body: bm !== null ? { heightCm: height, birthYear: by, birthMonth: bm, sex, pal } : { heightCm: height, birthYear: by, sex, pal },
      // S1h Variante a: Beim Speichern gilt die Formel des Altersbands.
      bmrMethod: energy.bandMethod(age),
      weightLoss, lifeStage, redsFlags,
      dismissed: (prev && prev.dismissed) || {},
    };
    // Paket B: Haken abgewählt schaltet den Modus aus; ohne Haken im Formular (Körper-Schritt) bleibt dayPlan (Regel 10).
    const dpEl = formEl.querySelector('[name="dayPlan"]');
    if (dpEl && !dpEl.checked && prev && prev.dayPlan && prev.dayPlan.on === true) value.dayPlan = { ...prev.dayPlan, on: false, offAt: dateIso };
    // Muskelaufbau ohne Abnehmwunsch: gain anlegen oder behalten, Erfahrung aus dem Formular.
    const oldGain = (prev && prev.gain) || null;
    if (opts && opts.goal === 'hypertrophy' && !weightLoss) {
      value.gain = oldGain ? { ...oldGain } : { since: dateIso, adjustKcal: 0 };
      const ly = radio('liftingYears');
      if (ly === 'lt1' || ly === '1to3' || ly === 'gt3') value.liftingYears = ly;
    }
    return { ok: true, value };
  }

  // Paket A: Körper-Schritt lesen. Dieselbe Prüfung wie das Ernährungsformular (readForm); Abnehmen, Aufbau und
  // Erfahrung kommen dort nicht vor und bleiben wie gespeichert (Regel 10). isProtected(value) ist die Schutzfunktion der App.
  function readBody(formEl, prev, dateIso, opts) {
    const r = readForm(formEl, prev, dateIso, { goal: null });
    if (!r.ok) return r;
    const value = r.value;
    const p = prev && typeof prev === 'object' ? prev : {};
    value.weightLoss = p.weightLoss || null;
    if (p.gain) value.gain = p.gain; else delete value.gain;
    if (p.liftingYears) value.liftingYears = p.liftingYears;
    if (!value.redsFlags && p.redsFlags && value.weightLoss) value.redsFlags = p.redsFlags;
    const L = (opts && opts.limits) || {};
    const q = (n) => formEl.querySelector(`[name="${n}"]`);
    const marker = {};
    for (const [k, label] of [['weight', 'Körpergewicht'], ['waist', 'Taillenumfang']]) {
      const raw = q(k) ? q(k).value.trim() : '';
      if (raw === '') continue;
      const x = Number(raw.replace(',', '.'));
      const lim = L[k] || [0, Infinity];
      if (!/^\d+([.,]\d+)?$/.test(raw) || !Number.isFinite(x) || x < lim[0] || x > lim[1]) return { ok: false, error: `Bitte ${label} mit plausibler Zahl eintragen (${lim[0]} bis ${lim[1]}).` };
      marker[k] = x;
    }
    const prot = !!(opts && typeof opts.isProtected === 'function' && opts.isProtected(value));
    if (marker.weight === undefined && !prot) return { ok: false, error: 'Bitte dein Gewicht eintragen.', protected: prot };
    return { ok: true, value, marker: Object.keys(marker).length ? marker : null, protected: prot };
  }

  return { FOOT, acceptDayPlan, stateRecOf, readBody, acceptAdjust, acceptMethod, syncBmrMethod, cardHTML, formHTML, readForm, syncGain, syncWeightLoss, r3Rec, recordDecision, undoableDecision, undoDecision, decisionLine, decisionsHTML, PAL, PACE_TEXT, TEXTS: { OUT_OF_BAND, N2_TXT, N3_TXT, N3B_TXT, F2_SHORT, F2_TXT, FOOT } };
});
