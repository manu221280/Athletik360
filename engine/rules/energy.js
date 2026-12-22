(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'energyRules', function (need) {
  const safety = need({ name: 'safety', path: '../safety.js' });
  const progress = need({ name: 'progress', path: '../../domain/progress.js' });
  const energyDomain = need({ name: 'energy', path: '../../domain/energy.js' });
  const DAY_MS = 86400000;
  const STEP = 150;

  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return NaN;
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  }

  const rec = (id, category, priority, o) => Object.assign({ id, category, priority, action: null }, o);

  // Schutzgruppen V5: Schwangerschaft, Stillzeit, kürzlich entbunden, unter 18, empfohlene Abklärung und Warnzeichen (S1, S1b, S2, S3, S4).
  function protectedGroup(sf) {
    if (!sf) return false;
    if (sf.pregnant) return true;
    const all = (sf.reasons || []).concat(sf.notes || []);
    return all.some((x) => x && typeof x.id === 'string' && (x.id.startsWith('S1') || x.id === 'S2' || x.id === 'S3' || x.id === 'S4'));
  }

  // Alter bekannt: Geburtsjahr oder Altersangabe aus der Einwilligung (wie index.html ageKnown früher).
  function ageKnown(input) {
    const by = input && input.nutrition && input.nutrition.body && input.nutrition.body.birthYear;
    const c = input && input.consent;
    return (typeof by === 'number' && Number.isFinite(by)) || !!(c && (c.ageGroup === 'adult' || c.ageGroup === 'minor'));
  }

  // Schutzgruppe einschließlich unbekanntem Alter. Eine Funktion für Verlauf, Rückblick, Taille/Größe und den Wiege-Tipp (Regel 8).
  function protectedView(ctx) {
    return protectedGroup(ctx && ctx.safety) || !(ctx && ctx.ageKnown === true);
  }

  // S1, S1b, S1t: Schwangerschaft, Stillzeit, kürzlich entbunden (auch Check-up-Angabe).
  function pregnancyGroup(sf) {
    if (!sf) return false;
    if (sf.pregnant) return true;
    return (sf.reasons || []).concat(sf.notes || []).some((x) => x && typeof x.id === 'string' && x.id.startsWith('S1'));
  }

  // E6g nie in den Schutzgruppen, im Taper (S7) oder bei gesperrtem Überschuss.
  // P6c/P6d: wirksame Erhaltungs-Erhöhung in kcal (0 bis 300). Eine Funktion für Energieziel und Regel S5 (Regel 8).
  // Gilt nur mit demselben Abnahmewunsch (since), außerhalb der Schutzgruppen und nur, wenn sie nach dem letzten
  // Wiedereintritt ins Defizit (weightLoss.resumedAt) übernommen wurde. Ob gerade ein Defizit läuft, prüft der Aufrufer.
  const MAINTAIN_MAX = 300;
  function maintainKcal(input, safe) {
    const n = input && input.nutrition;
    const wl = n && n.weightLoss, mt = n && n.maintain;
    if (!wl || !mt || typeof mt !== 'object' || mt.since !== wl.since) return 0;
    if (!Number.isFinite(mt.adjustKcal) || mt.adjustKcal <= 0 || protectedGroup(safe)) return 0;
    if (wl.resumedAt && !(dayNumber(mt.adjustedAt) >= dayNumber(wl.resumedAt))) return 0;
    return Math.min(mt.adjustKcal, MAINTAIN_MAX);
  }

  // P6e: Hinweis „schnell abgenommen“ (S5) nur mit mindestens 4 Werten pro Woche im 14-Tage-Fenster.
  // Rauschtest mit konstantem Gewicht: mit 2 oder 3 Werten pro Woche bei 0,6 kg Tagesrauschen über 5 % Fehlalarme.
  const FAST_MIN_PER_WEEK = 4;
  // S1e/S1g: Der Hinweis braucht FAST_WINDOWS aufeinanderfolgende Zeiträume von je FAST_WINDOW_DAYS Tagen.
  // Kontext (trendPrev) und Begründung nutzen dieselben Konstanten (Regel 8).
  const FAST_WINDOW_DAYS = 14;
  const FAST_WINDOWS = 2;
  function fastReason() {
    const weeks = FAST_WINDOW_DAYS / 7;
    return `Mehr als 1 % pro Woche in ${FAST_WINDOWS} aufeinanderfolgenden Zeiträumen von je ${weeks} Wochen, also über die letzten ${FAST_WINDOWS * weeks} Wochen, liegt über dem üblichen Bereich.`;
  }
  // Ein Fenster: Trend aus dem Kontext (derselbe gerundete Wert, der angezeigt wird, Regel 8 und 9).
  function fastWindow(tr) {
    return !!tr && Number.isFinite(tr.pctPerWeek) && tr.perWeekMin >= FAST_MIN_PER_WEEK && -Math.round(tr.pctPerWeek * 10) / 10 >= 1.0;
  }
  // S1e: Der Befund muss in zwei aufeinanderfolgenden 14-Tage-Fenstern bestehen. Muster-Simulation mit Wochenende
  // und 28-Tage-Schwankung (Annahmen des Entwicklers): ein Fenster etwa 27 % Fehlalarme, zwei Fenster unter 1 %.
  function fastLoss(tr, trPrev) {
    return fastWindow(tr) && fastWindow(trPrev);
  }

  // Stufe 1: wirksame Aufbau-Anpassung. adjustKcal ist fest in kcal; sinkt der Bedarf, wird sie auf 10 % des Bedarfs
  // gekürzt, damit der Überschuss höchstens 20 % bleibt. Gespeicherte Werte bleiben unverändert. Eine Funktion für Ziel,
  // Regel E6g und Anzeige (Regel 8 und 9).
  function gainKcal(gain, tdee) {
    if (!gain || typeof gain !== 'object' || gain.inactiveSince || !Number.isFinite(gain.adjustKcal) || !Number.isFinite(tdee)) return { kcal: 0, capped: false, stored: 0 };
    const max = tdee * 0.10;
    // Nur nach oben gekappt; ältere negative Werte (P5) wirken wie bisher.
    const kcal = Math.min(gain.adjustKcal, max);
    return { kcal, capped: gain.adjustKcal > max + 1e-9, stored: gain.adjustKcal };
  }

  function gainAllowed(ctx) {
    const sf = ctx.safety || {};
    if (sf.noSurplus || protectedGroup(sf)) return false;
    return !(sf.reasons || []).concat(sf.notes || []).some((x) => x && x.id === 'S7');
  }

  // Tage, seit denen das Defizit ununterbrochen aktiv ist. Beginn ist das Spätere von: Anlage oder letzte Anpassung,
  // Wiedereintritt (weightLoss.resumedAt, gesetzt von nutritionUI.syncWeightLoss), Tag der ärztlichen Abklärung
  // (Ende von S3) und dem Tag nach dem letzten gesperrten Tag aus datumsabhängigen Sperren (Taper, nach der Geburt,
  // unter 18) in den letzten 14 Tagen.
  function deficitDays(wl, input, dateIso) {
    const today = dayNumber(dateIso);
    const refs = [wl.adjustedAt || wl.since, wl.resumedAt].map(dayNumber).filter(Number.isFinite);
    const h = input && input.setupProfile && input.setupProfile.health;
    if (h && Array.isArray(h.answers) && (h.answers[3] === true || h.answers[4] === true) && h.clearedAt) {
      const c = dayNumber(h.clearedAt);
      if (Number.isFinite(c)) refs.push(c);
    }
    if (!refs.length || !Number.isFinite(today)) return 0;
    let start = Math.max(...refs);
    for (let d = Math.max(start, today - 14); d < today; d++) {
      const iso = new Date(d * DAY_MS).toISOString().slice(0, 10);
      if (safety.evaluate(input, iso).noDeficit) start = d + 1;
    }
    return today - start;
  }

  // Paket A LE1: Hinweis „zu wenig Energie“ ab zwei von vier Zeichen, ohne Aktion (Regel 3, Praxisregel lowEnergySigns).
  // Die Zeichen kommen aus denselben Regeln wie an anderer Stelle (Regel 8): fastLoss, Ampel aus dem Check, Re-Test, S4.
  const LOW_CHECK_DAYS = 3;
  const LOW_SIGN_TEXT = { fast: 'Gewicht sinkt schnell', check: 'mehrere Tage mit Gelb oder Rot im Check', strength: 'Testsätze schwächer', reds: 'Warnzeichen angegeben' };
  function lowEnergySigns(ctx, input) {
    const out = [], le = (input && input.lowEnergy) || {};
    if (ctx && fastLoss(ctx.trend, ctx.trendPrev)) out.push('fast');
    if (Number.isFinite(le.badDays) && le.badDays >= LOW_CHECK_DAYS) out.push('check');
    if (le.strengthDrop === true) out.push('strength');
    if (((ctx && ctx.safety && ctx.safety.reasons) || []).some((x) => x && x.id === 'S4')) out.push('reds');
    return out;
  }
  function lowEnergyRec(ctx, input) {
    if (!ctx) return null;
    const signs = lowEnergySigns(ctx, input);
    if (signs.length < 2) return null;
    if (protectedView(ctx)) {
      return rec('LE1', 'health', 85, { text: 'Lass das ärztlich abklären.', reason: 'Mehrere deiner Angaben passen zusammen. Das ist keine Diagnose.', sources: [], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false });
    }
    return rec('LE1', 'health', 85, {
      text: 'Mehrere Zeichen können auf zu wenig Energie hindeuten. Lass das ärztlich abklären. Zeichen: ' + signs.map((k) => LOW_SIGN_TEXT[k]).join(', ') + '.',
      reason: 'Die App achtet auf vier Zeichen: schnelle Gewichtsabnahme, mehrere Tage mit Gelb oder Rot im Check, schwächere Testsätze und angegebene Warnzeichen. Ab zwei Zeichen erscheint dieser Hinweis. Das ist keine Diagnose.',
      sources: ['mountjoy2023'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false,
    });
  }

  function evaluate(ctx, input, dateIso) {
    const le1 = lowEnergyRec(ctx, input);
    if (!ctx || !ctx.energy) return le1 ? [le1] : [];
    const recs = le1 ? [le1] : [];
    const wl = input && input.nutrition && input.nutrition.weightLoss;
    const goal = input && input.setupProfile && input.setupProfile.goal;
    // Trend über 2 Wochen (progress.weightTrend 14). Schwellen auf dem auf 0,1 gerundeten Wert, der auch angezeigt wird.
    const tr = ctx.trend;
    const trendOk = !!tr && Number.isFinite(tr.pctPerWeek);
    const rate = trendOk ? Math.round(tr.pctPerWeek * 10) / 10 : null;

    if (wl) {
      const slow = goal === 'hypertrophy' || goal === 'sport';
      recs.push(rec('E4', 'body', 10, {
        text: 'Startwert für ' + (slow ? '0,5' : '0,7') + ' % pro Woche. Nach zwei Wochen prüft die App den Verlauf.',
        reason: 'Ein langsames Tempo kann helfen, Muskeln zu erhalten, und die Rechnung ist nur eine Schätzung, die der Verlauf bestätigen muss.',
        sources: ['garthe2011', 'helms2014', 'murphyKoehler2022', 'hall2011'],
        evidence: 'A', kind: 'Startwert (Schätzung)', needsDeficit: true,
      }));
    }

    if (ctx.energy.mode === 'surplus') {
      recs.push(rec('E5', 'body', 10, {
        text: 'Startwert für Muskelaufbau: 10 % über Bedarf (Bereich 10 bis 20 %).',
        reason: 'Ein kleiner Überschuss kann für den Muskelaufbau reichen, ein größerer kann eher zu mehr Fett führen.',
        sources: ['iraki2019'], evidence: 'B', kind: 'Startwert (Schätzung)', needsDeficit: false,
      }));
    }

    if (ctx.energy.mode === 'deficit' && wl && trendOk) {
      // "Seit zwei Wochen" gilt nur, wenn das Defizit seit mindestens 14 Tagen ununterbrochen aktiv ist (Regel 8, wie E6g).
      if (deficitDays(wl, input, dateIso) >= 14 && -rate < 0.5) {
        const canCut = ctx.energy.deficit + STEP <= safety.MAX_DEFICIT;
        recs.push(rec('E6', 'body', 50, Object.assign(canCut ? {
          text: 'Seit zwei Wochen geht es langsamer als 0,5 % pro Woche. Vorschlag: 150 kcal weniger pro Tag.',
          reason: 'Der Gewichtstrend aus den Wochenmitteln der letzten 2 Wochen liegt unter dem Zielbereich, deshalb darf das Defizit etwas größer werden.',
          action: { type: 'adjustKcal', delta: -STEP },
        } : {
          text: 'Das Defizit ist schon am oberen Limit von 500 kcal. Mehr Geduld statt weniger Essen.',
          reason: 'Bei Krafttrainierenden kann ein Defizit von mehr als 500 kcal am Tag den Aufbau von Muskelmasse bremsen, deshalb gibt es hier keinen weiteren Vorschlag.',
          action: null,
        }, { sources: canCut ? ['hall2011', 'helms2014'] : ['hall2011', 'helms2014', 'murphyKoehler2022'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: true })));
      }
    }

    const gain = input && input.nutrition && input.nutrition.gain;
    if (ctx.energy.mode === 'surplus' && gain && !gain.inactiveSince && !wl && gainAllowed(ctx)) {
      // Wartezeit ab Anlage, letzter Anpassung oder Wiedereintritt in den Überschuss (resumedAt), je nachdem, was später ist.
      const refs = [gain.adjustedAt || gain.since, gain.resumedAt].map(dayNumber).filter(Number.isFinite);
      const ref = refs.length ? Math.max(...refs) : NaN;
      const t = progress.weightTrend(input.markers, dateIso, 28, { minSpanDays: 21, minWeeks: 3 });
      if (Number.isFinite(ref) && dayNumber(dateIso) - ref >= 28 && t && Number.isFinite(t.pctPerWeek)) {
        const ly = input.nutrition.liftingYears;
        const beginner = input.setupProfile && input.setupProfile.experience === 'beginner';
        const known = ly === 'lt1' || ly === '1to3' || ly === 'gt3';
        // Die ausdrückliche Antwort gewinnt; 'beginner' zählt nur, wenn liftingYears fehlt.
        const advanced = known ? ly === 'gt3' : !beginner;
        const adj = gainKcal(gain, ctx.energy.tdee).kcal;
        const surplusKcal = ctx.energy.tdee * 0.10 + adj;
        if (t.pctPerWeek < 0) {
          recs.push(rec('E6g', 'body', 50, {
            text: 'Dein Gewicht sinkt, obwohl ein Überschuss eingeplant ist. Prüfe, ob du das Energieziel erreichst.',
            reason: 'Beim Muskelaufbau soll das Gewicht langsam steigen. Sinkt es im Gewichtstrend der letzten 28 Tage, wird das Energieziel vermutlich nicht erreicht.',
            sources: ['iraki2019'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false, action: null,
          }));
        } else if (t.pctPerWeek > 0.5) {
          if (adj - STEP >= 0) {
            recs.push(rec('E6g', 'body', 50, {
              text: 'Du nimmst schneller zu als 0,5 % pro Woche. Vorschlag: 150 kcal weniger pro Tag.',
              reason: 'Im Gewichtstrend der letzten 28 Tage liegt die Zunahme über dem Zielbereich von 0,25 bis 0,5 % pro Woche. Ein kleinerer Überschuss kann weniger Fett bringen.',
              sources: ['iraki2019', 'hall2011'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false,
              action: { type: 'adjustKcal', delta: -STEP },
            }));
          }
        } else if (t.pctPerWeek < 0.25) {
          if (advanced) {
            if (!known) {
              recs.push(rec('E6g-exp', 'body', 40, {
                text: 'Trag unter „Angaben ändern“ ein, wie lange du schon trainierst. Dann kann die App auch bei zu langsamer Zunahme nachsteuern.',
                reason: 'Für Einsteiger und Mittelstufe liegt das Ziel bei 0,25 bis 0,5 % pro Woche. Ohne Angabe geht die App vorsichtig vor und schlägt bei langsamer Zunahme nichts vor.',
                sources: ['iraki2019'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false,
              }));
            }
          } else if (surplusKcal + STEP <= ctx.energy.tdee * 0.20 + 1e-9) {
            recs.push(rec('E6g', 'body', 50, {
              text: 'Du nimmst langsamer zu als 0,25 % pro Woche. Vorschlag: 150 kcal mehr pro Tag.',
              reason: 'Im Gewichtstrend der letzten 28 Tage liegt die Zunahme unter dem Zielbereich von 0,25 bis 0,5 % pro Woche. Der Überschuss bleibt danach höchstens 20 % über dem Bedarf.',
              sources: ['iraki2019', 'hall2011'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false,
              action: { type: 'adjustKcal', delta: STEP },
            }));
          } else {
            recs.push(rec('E6g', 'body', 50, {
              text: 'Der Überschuss ist schon bei 20 %. Mehr kann eher zu mehr Fett führen.',
              reason: 'Über 20 % Überschuss kann eher zu mehr Fett führen, deshalb gibt es hier keinen weiteren Vorschlag.',
              sources: ['iraki2019'], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false, action: null,
            }));
          }
        }
      }
    }

    // S5 nur bei Abnahme. In Schwangerschaft, Stillzeit und nach der Geburt kein Hinweis (Paket G).
    if (wl && fastLoss(ctx.trend, ctx.trendPrev) && !pregnancyGroup(ctx.safety)) {
      if (protectedGroup(ctx.safety)) {
        // Schutzgruppen (unter 18, Warnzeichen, Abklärung): keine Rate und keine Essensmenge, nur der Hinweis auf Abklärung.
        recs.push(rec('S5', 'health', 80, {
          text: 'Du nimmst schnell ab, obwohl kein Defizit geplant ist. Lass das ärztlich abklären.',
          reason: 'In deiner Situation nennt die App keine Rate und keine Essensmenge. Eine schnelle Abnahme kann ärztlich abgeklärt werden.',
          sources: [], evidence: 'C', kind: 'Erfahrungswert', needsDeficit: false,
        }));
      } else if (ctx.energy.mode !== 'deficit') {
        // P6b/P6c: kein Befehl zum Essen. Erhöhung nur als Vorschlag mit Übernehmen (Regel 3), höchstens 300 kcal,
        // frühestens 14 Tage nach der letzten Übernahme. Gespeichert in nutrition.maintain.
        const mtKcal = maintainKcal(input, ctx.safety);
        const mtAdj = mtKcal > 0 ? dayNumber(input.nutrition.maintain.adjustedAt) : NaN;
        const mtCool = Number.isFinite(mtAdj) && dayNumber(dateIso) - mtAdj < 14;
        const offer = mtKcal + STEP <= MAINTAIN_MAX && !mtCool;
        const base = ((ctx.safety && ctx.safety.reasons) || []).some((x) => x && x.id === 'S7' && /^In der Saison/.test(x.text))
          ? 'Du nimmst schnell ab, obwohl in der Saison kein Defizit geplant ist. Das kann auf zu wenig Energie hindeuten. Lass das ärztlich abklären.'
          : 'Du nimmst schnell ab, obwohl kein Defizit geplant ist. Das kann auf zu wenig Energie hindeuten. Lass das ärztlich abklären.';
        recs.push(rec('S5', 'health', 80, {
          text: offer ? base + ' Vorschlag: ' + STEP + ' kcal mehr pro Tag.' : base,
          action: offer ? { type: 'adjustKcal', delta: STEP, target: 'maintain' } : null,
          reason: fastReason() + ' Ohne eingeplantes Defizit kann eine ärztliche Abklärung sinnvoll sein.',
          sources: ['helms2014'], evidence: 'A', kind: 'Erfahrungswert', needsDeficit: false,
        }));
      } else {
        const adj = dayNumber(wl.adjustedAt);
        const cooling = Number.isFinite(adj) && dayNumber(dateIso) - adj < 14;
        if (!cooling) {
          recs.push(rec('S5', 'health', 80, {
            text: 'Du nimmst schneller ab als 1 % pro Woche. Vorschlag: 150 kcal mehr pro Tag.',
            reason: fastReason() + ' Dabei können eher Muskeln verloren gehen.',
            sources: ['helms2014'], evidence: 'A', kind: 'Erfahrungswert',
            action: { type: 'adjustKcal', delta: STEP }, needsDeficit: false,
          }));
        }
      }
    }
    // S1h F1: gespeicherte Formel passt nicht mehr zum Altersband (zum Beispiel ab 18 oder ab 36). Nur Vorschlag mit
    // Übernehmen und Ausblenden (Regel 3); in Schutzgruppen und bei unbekanntem Alter kein Vorschlag und keine Zahl (Regel 2).
    const e = ctx.energy;
    if (e.formulaOutOfBand && Number.isFinite(e.altTarget) && !protectedView(ctx)) {
      const r10 = (x) => (Math.round(x / 10) * 10).toLocaleString('de-DE');
      const steps = e.altOffset !== 0;
      recs.push(rec('F1', 'body', 5, {
        text: steps
          ? `Für dein Alter passt eine andere Formel (${FORMULA_DE[e.altMethod || e.bandMethod]}). Die App stellt in Schritten um. Vorschlag für den ersten Schritt: Energieziel ca. ${r10(e.altTarget)} statt ${r10(e.target)} kcal pro Tag.`
          : `Für dein Alter passt eine andere Formel (${FORMULA_DE[e.altMethod || e.bandMethod]}). Vorschlag: Energieziel ca. ${r10(e.altTarget)} statt ${r10(e.target)} kcal pro Tag.`,
        reason: `Die bisherige Formel (${FORMULA_DE[e.storedMethod]}) wurde für ein anderes Alter entwickelt. Die App wechselt die Formel nur, wenn du den Vorschlag übernimmst.` +
          (steps ? ` ${BRIDGE_REASON}` : ''),
        sources: [FORMULA_SRC[e.altMethod || e.bandMethod]], evidence: 'B', kind: 'Empfehlung', needsDeficit: false,
        action: { type: 'bmrMethod', method: e.bandMethod, offset: e.altOffset },
      }));
    }
    // Paket B DP1/DP2: Ziel nach Wochenplan. Nur außerhalb der Schutzgruppen und mit bekanntem Alter (dayPlan ist sonst null, Regel 2).
    // Schwellen auf den angezeigten, auf 10 gerundeten Werten (Regel 9). Nur Vorschlag mit Übernehmen (Regel 3).
    const dp = e.dayPlan;
    if (dp && !dp.on) {
      const r10 = (x) => Math.round(x / 10) * 10;
      const de = (x) => r10(x).toLocaleString('de-DE');
      const fixedR = r10(dp.fixedTarget), planR = r10(dp.planTarget), weekR = r10(dp.weekTarget);
      const dis = input && input.nutrition && input.nutrition.dismissed && input.nutrition.dismissed.DP1;
      const hidden = dis && dayNumber(dateIso) - dayNumber(dis) < DAYPLAN_DISMISS_DAYS;
      if (Math.abs(planR - fixedR) >= DAYPLAN_MIN_DIFF && !hidden) {
        const items = (dp.items || []).map((x) => `${KIND_DE[x.kind] || 'Ausdauer'} ${x.minutes} Minuten`);
        const week = Math.abs(weekR - fixedR) >= 50 ? ` Im Wochenmittel etwa ${de(dp.weekTarget)} statt ${de(dp.fixedTarget)} kcal.` : '';
        recs.push(rec('DP1', 'body', 6, {
          text: `Heute ${items.length ? items.join(' und ') : 'ohne Einheit'}: Dein Ziel kann heute bei etwa ${de(dp.planTarget)} statt ${de(dp.fixedTarget)} kcal liegen. Soll dein Ziel dem Wochenplan folgen?${week}`,
          reason: 'Der Bedarf schwankt mit dem Training von Tag zu Tag. Die App rechnet ihn aus Alltag und den Einheiten von heute. Das ist eine Schätzung.',
          sources: ['costello2024', 'herrmann2024'], evidence: 'B', kind: 'Empfehlung', needsDeficit: false,
          action: { type: 'dayPlan', on: true },
        }));
      }
      const deficitR = e.mode === 'deficit' ? r10(e.deficit) : 0;
      if (e.mode !== 'surplus' && r10(dp.need) - r10(e.target) > deficitR + DAYPLAN_MIN_DIFF) {
        recs.push(rec('DP2', 'health', 70, {
          text: DP2_TEXT,
          reason: 'Zu wenig Energie über längere Zeit kann Leistung und Erholung beeinträchtigen. Der Bedarf ist eine Schätzung aus Alltag und Training.',
          sources: ['mountjoy2023', 'costello2024'], evidence: 'B', kind: 'Hinweis', needsDeficit: false,
        }));
      }
    }
    // S1i F2: nächster Schritt des Übergangs. Gleiche Schutzregel wie F1.
    if (e.bridgeDue && Number.isFinite(e.bridgeTarget) && !protectedView(ctx)) {
      const r10 = (x) => (Math.round(x / 10) * 10).toLocaleString('de-DE');
      recs.push(rec('F2', 'body', 5, {
        text: `Nächster Schritt zur Formel für dein Alter (${FORMULA_DE[e.storedMethod]}). Vorschlag: Energieziel ca. ${r10(e.bridgeTarget)} statt ${r10(e.target)} kcal pro Tag.`,
        reason: BRIDGE_REASON,
        sources: [FORMULA_SRC[e.storedMethod]], evidence: 'B', kind: 'Empfehlung', needsDeficit: false,
        action: { type: 'bmrOffset', offset: e.bridgeOffset },
      }));
    }
    return recs;
  }

  const DAYPLAN_MIN_DIFF = 250, DAYPLAN_DISMISS_DAYS = 14;
  const DP2_TEXT = 'Dein Ziel liegt heute deutlich unter deinem geschätzten Bedarf. Das kann die Leistung und die Erholung bremsen.';
  const KIND_DE = Object.freeze({ rad: 'Rad', lauf: 'Laufen', schwimmen: 'Schwimmen', ausdauer: 'Ausdauer', kraft: 'Krafttraining' });
  const BRIDGE_REASON = `Der Unterschied zur neuen Formel ist groß. Deshalb stellt die App in Schritten von höchstens ${energyDomain.BRIDGE_STEP_KCAL} kcal Grundumsatz um, frühestens alle ${energyDomain.BRIDGE_DAYS} Tage, und nur, wenn du den Vorschlag übernimmst.`;
  const FORMULA_DE = Object.freeze({ faoWho: 'FAO/WHO', tenHaaf: 'Ten Haaf', harrisBenedict: 'Harris-Benedict', cunningham: 'Cunningham' });
  const FORMULA_SRC = Object.freeze({ faoWho: 'faoWho1985', tenHaaf: 'tenHaaf2014', harrisBenedict: 'istG', cunningham: 'cunningham1980' });

  return { DAYPLAN_MIN_DIFF, DAYPLAN_DISMISS_DAYS, DP2_TEXT, KIND_DE, FORMULA_DE, BRIDGE_REASON, evaluate, lowEnergySigns, lowEnergyRec, LOW_CHECK_DAYS, protectedGroup, protectedView, pregnancyGroup, ageKnown, maintainKcal, MAINTAIN_MAX, fastLoss, fastWindow, FAST_MIN_PER_WEEK, FAST_WINDOW_DAYS, FAST_WINDOWS, fastReason, gainKcal };
});
