(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'readiness', function (need) {
  // Paket A: Ampel aus dem Check vor dem Training. Beschreibende Entscheidungshilfe, keine Vorhersage, keine Diagnose.
  // Grenzwerte sind Praxisregeln (sources.js: readinessAmpel). Das 7-Tage-Mittel der HRV nach Plews 2012 (Fallvergleich, 2 Elite-Triathleten).
  const regeneration = need({ name: 'regeneration', path: './regeneration.js' });
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso).slice(0, 10) + 'T12:00:00Z');
  const LIMITS = Object.freeze({ SLEEP_H_LOW: 6, HRV_MIN_N: 14, HRV: Object.freeze([10, 250]), RHR: Object.freeze([30, 120]) });
  const TEXT = Object.freeze({
    incomplete: ['unvollständig', 'Für eine Einordnung fehlen Angaben. Das bedeutet weder gute noch schlechte Erholung.'],
    both: ['Belastung überprüfen', 'Niedrige Energie oder Schlafqualität zusammen mit ausgeprägten Muskelbeschwerden. Intensität und Umfang heute überprüfen; Beschwerden und Technik priorisieren.'],
    repeated: ['Belastung überprüfen', 'Auffällige Selbstauskünfte an mehreren Tagen innerhalb einer Woche. Belastung, Alltag und Erholung gemeinsam prüfen.'],
    single: ['Tagesform beachten', 'Ein einzelner auffälliger Wert ist kein Überlastungsnachweis. Heute behutsam starten und Belastung an Verlauf, Beschwerden und Technik anpassen.'],
    good: ['Keine auffälligen Angaben', 'Die heutigen Antworten zeigen keine auffällige Kombination. Das ist keine Bestätigung vollständiger Erholung; halte dich an Technik, RIR und den Trainingsplan.'],
    warning: ['Belastung überprüfen', 'Du hast Warnzeichen angegeben. Lass das ärztlich abklären, bevor du hart trainierst.'],
  });

  function option(x) { const n = Number(x); return x === null || x === undefined || x === '' || !Number.isInteger(n) || n < 1 || n > 5 ? null : n; }
  function inRange(v, [lo, hi]) { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : null; }
  function complete(e) { return !!e && option(e.energy) !== null && option(e.sleep) !== null && option(e.soreness) !== null; }

  function hrvBaseline(history, dateIso) {
    const t = at(dateIso);
    const vals = (Array.isArray(history) ? history : [])
      // Fenster bis einschließlich dateIso: 60 Tage für die Basis, 7 Tage für das Mittel.
      .filter((x) => x && x.date && at(x.date) <= t && at(x.date) > t - 60 * DAY && inRange(x.hrv, LIMITS.HRV) !== null)
      .map((x) => ({ d: at(x.date), v: Number(x.hrv) }));
    const n = vals.length;
    if (n < LIMITS.HRV_MIN_N) return { mean7: null, base: null, sd: null, n };
    const last7 = vals.filter((x) => x.d > t - 7 * DAY).map((x) => x.v);
    const all = vals.map((x) => x.v);
    const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    const base = mean(all), sd = Math.sqrt(mean(all.map((x) => (x - base) ** 2)));
    return { mean7: last7.length ? mean(last7) : null, base, sd, n };
  }

  // Gründe als Gruppen: Energie, Schlafqualität und Stress bilden eine Gruppe (wie bisher readinessLow).
  function reasonsOf(e, history) {
    const r = [];
    if (regeneration.readinessLow(e)) r.push('Energie, Schlafqualität oder Stress auffällig');
    if (option(e.soreness) !== null && e.soreness >= 4) r.push('Ausgeprägte Muskelbeschwerden');
    const h = inRange(e.sleepHours, [0, 14]);
    if (h !== null && h < LIMITS.SLEEP_H_LOW) r.push('Weniger als 6 Stunden Schlaf');
    if (inRange(e.hrv, LIMITS.HRV) !== null) {
      const b = hrvBaseline([...(history || []).filter((x) => x && x.date !== e.date), e], e.date);
      if (b.mean7 !== null && b.sd !== null && b.mean7 < b.base - b.sd) r.push('HRV unter deinem Normalbereich');
    }
    return r;
  }

  function assess(entry, history, opts) {
    const o = opts || {};
    const hist = Array.isArray(history) ? history : [];
    const out = (ampel, proposal, t, reasons, caution) => ({ ampel, proposal, status: t[0], message: t[1], reasons, caution });
    if (o.warning) return out('rot', 'none', TEXT.warning, ['Warnzeichen angegeben'], true);
    if (!complete(entry)) return out('unvollstaendig', 'none', TEXT.incomplete, [], false);
    const reasons = reasonsOf(entry, hist);
    const low = regeneration.readinessLow(entry), high = entry.soreness >= 4;
    if (low && high) return out('rot', 'recovery', TEXT.both, reasons, true);
    if (reasons.length >= 2) return out('rot', 'recovery', TEXT.both, reasons, true);
    const from = at(entry.date) - 7 * DAY, t = at(entry.date);
    const repeated = hist.some((x) => x && x.date && at(x.date) < t && at(x.date) >= from && complete(x) && (regeneration.readinessLow(x) || x.soreness >= 4 || (inRange(x.sleepHours, [0, 14]) !== null && x.sleepHours < LIMITS.SLEEP_H_LOW)));
    if (reasons.length === 1 && repeated) return out('rot', 'recovery', TEXT.repeated, reasons, true);
    if (reasons.length === 1) return out('gelb', 'light', TEXT.single, reasons, true);
    return out('gruen', 'normal', TEXT.good, [], false);
  }

  // Vorschlag „leichter“ nur für die heutige Einheit: ein Arbeitssatz weniger (mindestens 1), bei Erholung höchstens 2.
  // Re-Tests werden verschoben (kein Testsatz an einem auffälligen Tag), Einführung und Reha bleiben unverändert.
  function applyLight(ex, mode) {
    if (!ex || (mode !== 'light' && mode !== 'recovery') || ex.intro || ex.rehab) return ex;
    const sets = Array.isArray(ex.sets) ? ex.sets : [];
    const warm = ex.retest ? [] : sets.filter((x) => x && x.warmup);
    const work = sets.filter((x) => x && !x.warmup && !x.testSet);
    const n = work.length;
    const keep = mode === 'recovery' ? Math.min(2, Math.max(1, n - 1)) : Math.max(1, n - 1);
    const out = { ...ex, sets: [...warm, ...work.slice(0, Math.max(1, Math.min(keep, n)))], light: true };
    delete out.retest;
    return out;
  }

  return { LIMITS, TEXT, assess, applyLight, hrvBaseline, option, inRange, complete };
});
