(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'progress', function (need) {
  const training = need({ name: 'training', path: './training.js' });
  const workouts = need({ name: 'workouts', path: './workouts.js' });
  const setsMod = need({ name: 'sets', path: './sets.js' });
  const DAY_MS = 86400000;

  const TEXTS = {
    deficitStrong: 'Deine Kraft ist möglicherweise gesunken. Prüfe Schlaf und Eiweiß. Hält es an, kann die App vorschlagen, das Defizit zu verkleinern.',
    strongDown: 'Deine Kraft ist möglicherweise gesunken. Prüfe Schlaf, Stress und Erholung.',
    weightDownStrengthKept: 'Gewicht sinkt, Kraft bleibt. Ob du Fett oder Muskeln verlierst, kann die App nicht messen.',
    recomp: 'Gewicht gleich, Taille kleiner, Kraft steigt: Möglicherweise weniger Fett und mehr Muskeln. Messen kann die App das nicht.',
    waistGrows: 'Die Taille wächst deutlich mit. Ein etwas kleinerer Überschuss kann reichen.'
  };

  function dayNumber(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return NaN;
    return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
  }

  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    const t = v.trim().replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  const round = (x, step) => {
    const r = Math.sign(x) * Math.round(Math.abs(x) / step) * step;
    return Object.is(r, -0) || r === 0 ? 0 : Math.round(r * 1000) / 1000;
  };

  // Fenster als Tagesabstand zum Ende (<= 0): { end, startRel }
  function windowOf(dateIso, opts, defaultDays) {
    const end = dayNumber((opts && opts.to) || dateIso);
    const from = opts && opts.from ? dayNumber(opts.from) : end - (defaultDays - 1);
    return { end, startRel: from - end };
  }

  // V0: Wochen zählen rückwärts ab Ende; Woche 0 = Ende und die 6 Tage davor. Wochen ohne Wert fallen weg.
  function weeklyMeans(markers, dateIso, weeks) {
    const end = dayNumber(dateIso);
    const buckets = new Map();
    for (const m of markers || []) {
      const kg = m ? num(m.weight) : null;
      if (kg === null) continue;
      const rel = dayNumber(m.date) - end;
      if (!Number.isFinite(rel) || rel > 0) continue;
      const w = Math.floor(-rel / 7);
      if (w >= weeks) continue;
      const b = buckets.get(w) || { sum: 0, n: 0 };
      b.sum += kg; b.n += 1;
      buckets.set(w, b);
    }
    return [...buckets.keys()].sort((a, b) => a - b)
      .map((w) => ({ week: w, midDay: -(7 * w + 3), kg: buckets.get(w).sum / buckets.get(w).n, n: buckets.get(w).n }));
  }

  // V1: Gewichtstrend aus Wochenmitteln, eine Funktion für alle Stellen (Regel 6, 8).
  // days 28: Verlauf, Rückblick, E6g (mindestens 4 Werte, 14 Tage Spanne).
  // days 14: E6, S5, Ziel "Aktuell" (Wochenmittel der letzten 7 Tage gegen die 7 Tage davor, je Woche mindestens 2 Messungen;
  // S5 verlangt zusätzlich perWeekMin >= 4, P6e).
  // pctPerWeek ist auf 0,1 gerundet; Entscheidungen nutzen genau diesen Wert (Regel 9).
  function weightTrend(markers, dateIso, days, opts) {
    const len = Number.isInteger(days) && days >= 14 ? days : 28;
    const short = len <= 14;
    const minSpan = (opts && opts.minSpanDays) || (short ? 0 : 14);
    const minWeeks = (opts && opts.minWeeks) || 2;
    const minPerWeek = (opts && opts.minPerWeek) || (short ? 2 : 0);
    const win = windowOf(dateIso, opts, len);
    const endIso = (opts && opts.to) || dateIso;
    const weeks = Math.ceil((-win.startRel + 1) / 7);
    const inWin = [];
    for (const m of markers || []) {
      const kg = m ? num(m.weight) : null;
      if (kg === null) continue;
      const rel = dayNumber(m.date) - win.end;
      if (Number.isFinite(rel) && rel <= 0 && rel >= win.startRel) inWin.push(rel);
    }
    if (inWin.length < 4) return null;
    if (Math.max(...inWin) - Math.min(...inWin) < minSpan) return null;
    const wm = weeklyMeans((markers || []).filter((m) => {
      const rel = dayNumber(m && m.date) - win.end;
      return rel >= win.startRel;
    }), endIso, weeks);
    if (wm.length < Math.max(2, minWeeks)) return null;
    if (minPerWeek && (wm.length < weeks || wm.some((w) => w.n < minPerWeek))) return null;
    const n = wm.length;
    const mx = wm.reduce((s, p) => s + p.midDay, 0) / n;
    const my = wm.reduce((s, p) => s + p.kg, 0) / n;
    let sxx = 0, sxy = 0;
    for (const p of wm) { sxx += (p.midDay - mx) ** 2; sxy += (p.midDay - mx) * (p.kg - my); }
    if (sxx === 0 || my <= 0) return null;
    const slope = sxy / sxx;
    const newest = wm[0], oldest = wm[n - 1];
    return {
      pctPerWeek: round(slope * 7 / my * 100, 0.1),
      kgChange: round(slope * (newest.midDay - oldest.midDay), 0.1),
      latestKg: round(newest.kg, 0.1),
      n: inWin.length,
      weeks: n,
      // P6e: kleinste Zahl an Werten in einer Woche des Fensters (für die Mindestzahl des Hinweises S5)
      perWeekMin: Math.min(...wm.map((w) => w.n))
    };
  }

  // V2
  function waistTrend28(markers, dateIso, opts) {
    const win = windowOf(dateIso, opts, 28);
    const list = [];
    for (const m of markers || []) {
      const cm = m ? num(m.waist) : null;
      if (cm === null) continue;
      const rel = dayNumber(m.date) - win.end;
      if (Number.isFinite(rel) && rel <= 0 && rel >= win.startRel) list.push({ rel, cm });
    }
    if (list.length < 2) return null;
    list.sort((a, b) => a.rel - b.rel);
    const first = list[0], last = list[list.length - 1];
    if (last.rel - first.rel < 14) return null;
    const cmChange = round(last.cm - first.cm, 0.5);
    return {
      cmChange,
      latestCm: last.cm,
      direction: Math.abs(cmChange) <= 2 ? 'same' : (cmChange < 0 ? 'down' : 'up')
    };
  }

  const normName = (x) => String(x || '').trim().toLowerCase();

  // V3: gültige Arbeitssätze einer Übung mit e1RM; Test-, Re-Test-, Reha-Übungen und Aufwärmsätze zählen nicht.
  function validE1rms(ex) {
    // P6 R6: getauschte Übungen zählen nicht im Kraftvergleich.
    // Paket A: leichter trainierte Übungen (Vorschlag übernommen) zählen ebenfalls nicht.
    if (!ex || ex.intro || ex.retest || ex.rehab || ex.swappedFrom || ex.light) return [];
    const out = [];
    for (const st of ex.sets || []) {
      if (!st || st.done !== true || st.warmup || st.testSet) continue;
      const kg = num(st.kg), reps = num(st.reps);
      if (kg === null || kg <= 0 || reps === null || !Number.isInteger(reps) || reps < 1 || reps > 10) continue;
      const v = training.e1rm(kg, reps, st.rir);
      if (v !== null) out.push(v);
    }
    return out;
  }

  function isoOfDay(n) {
    return new Date(n * DAY_MS).toISOString().slice(0, 10);
  }

  // Ein Kraftvergleich für Verlauf (strengthTrend), Rückblick, R3 und Defizit-Hinweis: Schwelle 3 % (Praxisregel, Quellen-Seite).
  // Die Stufe folgt dem angezeigten, auf ganze Prozent gerundeten Wert (−3 % ist schwächer, −2 % gleich).
  // opts.reps: Re-Test ohne Zusatzgewicht (Wiederholungen plus RIR). Dann zählt eine Änderung zusätzlich erst ab
  // 2 Wiederholungen, weil eine Wiederholung und eine geschätzte Reserve im Messfehler liegen (Praxisregel).
  const MIN_REPS_DIFF = 2;
  function retestCompare(cur, prev, opts) {
    const a = num(cur), b = num(prev);
    if (a === null || b === null || a <= 0 || b <= 0) return null;
    const raw = (a / b - 1) * 100;
    let pct = Math.sign(raw) * Math.round(Math.abs(raw) + 1e-9);
    if (Object.is(pct, -0)) pct = 0;
    let change = pct >= 3 ? 'up' : (pct <= -3 ? 'down' : 'same');
    if (opts && opts.reps && Math.abs(a - b) < MIN_REPS_DIFF - 1e-9) change = 'same';
    return { change, pct };
  }

  // Eine Unterdrückung für alle Aussagen über Kraftabfall im Zeitraum [from, to].
  // Gründe: Taper, Pausengrund (nicht frei), Verletzung oder Infekt aus dem Check-up, Pause über 14 Tage
  // (mit der letzten Einheit vor dem Zeitraum), Planwechsel (Pläne am Anfang und am Ende verschieden).
  function strengthSuppression(sessions, opts) {
    const o = opts || {};
    const from = dayNumber(o.from), to = dayNumber(o.to);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
    if (o.inTaper) return 'taper';
    const days = [];
    for (const s of sessions || []) {
      if (!workouts.countsAsStrength(s)) continue;
      const d = dayNumber(s.date);
      if (Number.isFinite(d) && d <= to) days.push({ d, planId: typeof s.planId === 'string' && s.planId ? s.planId : null });
    }
    days.sort((a, b) => a.d - b.d);
    const overlaps = (start, stop) => (start === null || start <= to) && (stop === null || stop >= from);
    for (const r of o.pauseReasons || []) {
      if (!r || !r.reason || r.reason === 'frei') continue;
      const since = dayNumber(r.since);
      if (!Number.isFinite(since)) continue;
      const next = days.find((x) => x.d > since);
      if (overlaps(since, next ? next.d : null)) return 'pauseReason';
    }
    const period = (list, id) => {
      for (const p of list || []) {
        if (!p) continue;
        const a = p.since ? dayNumber(p.since) : null, b = p.endedAt ? dayNumber(p.endedAt) : null;
        if (overlaps(Number.isFinite(a) ? a : null, Number.isFinite(b) ? b : null)) return id;
      }
      return null;
    };
    const hp = period(o.injuries, 'injury') || period(o.illnesses, 'illness');
    if (hp) return hp;
    const before = days.filter((x) => x.d < from).pop();
    const inWin = [...new Set(days.filter((x) => x.d >= from).map((x) => x.d))];
    const chain = (before ? [before.d] : []).concat(inWin);
    for (let i = 1; i < chain.length; i++) if (chain[i] - chain[i - 1] > 14) return 'pause';
    const first = new Set(days.filter((x) => x.planId && x.d >= from && x.d <= from + 13).map((x) => x.planId));
    const last = new Set(days.filter((x) => x.planId && x.d >= to - 13 && x.d >= from).map((x) => x.planId));
    if (first.size && last.size && (first.size !== last.size || [...first].some((x) => !last.has(x)))) return 'planSwitch';
    return null;
  }

  // S2 Punkt 3: Arbeitsgewicht einer Einheit, das höchste Gewicht der abgeschlossenen Sätze ohne Aufwärm- und Testsätze.
  // Prüferbefund G3: dieselben Arbeitssätze (domain/sets.js), nur Sätze mit 1 bis 10 Wiederholungen (Regel 6).
  function workKg(e) {
    let best = null;
    for (const st of setsMod.workSets(e)) {
      const r = Number(String(st.reps ?? '').trim().replace(',', '.'));
      if (!(Number.isFinite(r) && r >= 1 && r <= 10)) continue;
      const n = Number(String(st.kg ?? '').trim().replace(',', '.'));
      if (Number.isFinite(n) && n > 0 && (best === null || n > best)) best = n;
    }
    return best;
  }

  function strengthTrend(sessions, dateIso, opts) {
    const end = dayNumber((opts && opts.to) || dateIso);
    const start = opts && opts.from ? dayNumber(opts.from) : end - 55;
    const aEnd = start + 13, bStart = end - 13;
    const list = [];
    for (const s of sessions || []) {
      if (!workouts.countsAsStrength(s)) continue;
      const d = dayNumber(s.date);
      if (Number.isFinite(d) && d <= end) list.push({ d, s });
    }
    list.sort((a, b) => a.d - b.d);

    const ex = new Map();
    for (const { d, s } of list) {
      for (const e of s.exercises || []) {
        if (!e || e.intro || e.retest || e.rehab) continue;
        const key = normName(e.name);
        if (!key) continue;
        const rec = ex.get(key) || { name: String(e.name).trim(), before: false, a: [], b: [], sets: 0 };
        if (d < start) { rec.before = true; ex.set(key, rec); continue; }
        const vals = validE1rms(e);
        if (vals.length) {
          const best = Math.max(...vals);
          const kg = workKg(e);
          if (d <= aEnd) { rec.a.push(best); if (rec.kgA === undefined && kg !== null) rec.kgA = kg; }
          if (d >= bStart) { rec.b.push(best); if (kg !== null) rec.kgB = kg; }
          rec.sets += vals.length;
        }
        ex.set(key, rec);
      }
    }

    let exercises = [];
    for (const rec of ex.values()) {
      if (rec.a.length < 2 || rec.b.length < 2) continue;
      // Dieselbe Schwelle und Rundung wie beim Re-Test (Regel 8): ganze Prozent, ab ±3 % stärker oder schwächer.
      const c = retestCompare(Math.max(...rec.b), Math.max(...rec.a));
      exercises.push({ name: rec.name, pct: c.pct, direction: c.change, isNew: !rec.before, sets: rec.sets, kgA: rec.kgA ?? null, kgB: rec.kgB ?? null });
    }
    if (!exercises.length) return null;

    // Gesamtrichtung: mehr als die Hälfte der zählenden Übungen; neue Übungen zählen nicht für "schwächer"
    const total = exercises.length;
    const up = exercises.filter((x) => x.direction === 'up').length;
    const down = exercises.filter((x) => x.direction === 'down' && !x.isNew).length;
    let direction = up * 2 > total ? 'up' : (down * 2 > total ? 'down' : 'same');

    // Unterdrückung von "schwächer" (eine Funktion für Verlauf, Rückblick und R3)
    const suppressed = strengthSuppression(sessions, Object.assign({}, opts || {}, { from: isoOfDay(start), to: isoOfDay(end) }));
    if (suppressed && direction === 'down') direction = 'same';

    exercises.sort((x, y) => y.sets - x.sets);
    exercises = exercises.slice(0, 5).map((x) => ({ name: x.name, pct: x.pct, direction: x.direction, isNew: x.isNew, kgA: x.kgA, kgB: x.kgB }));
    return { direction, suppressed, exercises };
  }

  // V4 (Praxisregel), V5: Schutzgruppen bekommen nie eine Einschätzung.
  function reading(trends, mode, protectedGroup) {
    if (protectedGroup) return null;
    const { weight, waist, strength } = trends || {};
    const usable = strength && !strength.suppressed ? strength : null;
    if (usable && usable.direction === 'down') {
      return mode === 'deficit' ? { id: 'strengthDownDeficit', text: TEXTS.deficitStrong } : { id: 'strengthDown', text: TEXTS.strongDown };
    }
    if (weight && weight.pctPerWeek <= -0.25 && usable) return { id: 'weightDownStrengthKept', text: TEXTS.weightDownStrengthKept };
    if (weight && Math.abs(weight.pctPerWeek) < 0.25 && waist && waist.direction === 'down' && usable && usable.direction === 'up') {
      return { id: 'recomp', text: TEXTS.recomp };
    }
    if (mode === 'surplus' && waist && waist.cmChange >= 3) return { id: 'waistGrows', text: TEXTS.waistGrows };
    return null;
  }

  return { validE1rms, weeklyMeans, weightTrend, waistTrend28, strengthTrend, strengthSuppression, retestCompare, reading, TEXTS };
});
