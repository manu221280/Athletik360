(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'workouts', function () {
  const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const COLORS = [
    { key: 'gruen', label: 'Grün', hex: '#7fd18b' },
    { key: 'blau', label: 'Blau', hex: '#6fa8ff' },
    { key: 'orange', label: 'Orange', hex: '#f2a65a' },
    { key: 'lila', label: 'Lila', hex: '#b892ff' },
    { key: 'rot', label: 'Rot', hex: '#ff7a7a' },
    { key: 'grau', label: 'Grau', hex: '#a7b0ad' },
  ];
  const DAY = 86400000;
  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');
  const daysBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);
  // Mo = 0 ... So = 6; 1970-01-01 war ein Donnerstag
  function weekday(iso) {
    const t = at(iso);
    if (!Number.isFinite(t)) return null;
    return (Math.floor(t / DAY) + 3) % 7;
  }

  // Regel Z3: Datum in Ortszeit des Geräts. Mit Z oder Versatz ein fester Zeitpunkt,
  // ohne Zone (auch „2026-01-15 22:30:00“) gilt der Text als Ortszeit. Ungültig = null.
  function localDateOf(iso) {
    if (iso === null || iso === undefined) return null;
    const str = String(iso).trim();
    if (!str) return null;
    const m = str.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?\s*(Z|[+-]\d\d(?::?\d\d)?)?)?$/i);
    if (!m) return null;
    let d;
    if (m[4] === undefined) return m[1] + '-' + m[2] + '-' + m[3];
    if (m[7]) {
      let z = m[7].toUpperCase();
      if (z !== 'Z') { z = z.length === 3 ? z + ':00' : (z.indexOf(':') < 0 ? z.slice(0, 3) + ':' + z.slice(3) : z); }
      d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00') + z);
    } else {
      d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    }
    if (!Number.isFinite(d.getTime())) return null;
    const p2 = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  function normalize(plan) {
    const p = Object.assign({}, plan);
    const days = Array.isArray(p.days) ? p.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
    p.days = Array.from(new Set(days)).sort((a, b) => a - b);
    p.color = COLORS.some((c) => c.key === p.color) ? p.color : 'gruen';
    p.archived = p.archived === true;
    p.program = typeof p.program === 'string' ? p.program.trim().slice(0, 40) : '';
    return p;
  }

  function programs(plans) {
    const out = [];
    for (const p of plans || []) {
      const n = p && typeof p.program === 'string' ? p.program.trim() : '';
      if (n && out.indexOf(n) < 0) out.push(n);
    }
    return out;
  }

  function activePlans(plans, activeProgram) {
    const open = (plans || []).filter((p) => p && p.archived !== true);
    if (activeProgram) {
      const inProg = open.filter((p) => p.program === activeProgram);
      if (inProg.length) return inProg;
    }
    return open;
  }

  // S2 Prüferbefund W1: Aufwärmsätze machen aus einer Einheit keine Krafteinheit. D4 G1: dasselbe Kriterium für die Satzzahl.
  const isDoneWorkSet = (x) => !!x && x.done === true && !x.warmup;
  function hasDoneSet(s) {
    return ((s && s.exercises) || []).some((e) => ((e && e.sets) || []).some(isDoneWorkSet));
  }
  function doneSetCount(s) {
    return ((s && s.exercises) || []).reduce((a, e) => a + ((e && e.sets) || []).filter(isDoneWorkSet).length, 0);
  }

  // Dauer in Minuten; Zahl oder Text („45“, „45,5“), ungültig = 0.
  function minutes(s) {
    const v = s && s.duration;
    if (v === null || v === undefined || String(v).trim() === '') return 0;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  // Regel Z2: Kraft-Logik (Pausenfrage, Planreihenfolge, Planwechsel, Vorschlagsgewichte, phaseInfo).
  function countsAsStrength(s) {
    return !!s && s.type === 'kraft' && hasDoneSet(s);
  }

  // Regel Z1: zählt als Einheit für Belastung, Ernährung, Statistik, Wochenstreifen.
  // Praxisregel: importierte Kraft (Garmin, GymRun) ohne Sätze ab 10 Minuten; Cardio und Sonstiges ab 10 Minuten.
  function countsAsSession(s) {
    if (!s) return false;
    if (s.type === 'kraft') {
      if (hasDoneSet(s)) return true;
      return !!(s.garmin || s.source === 'gymrun') && minutes(s) >= 10;
    }
    return minutes(s) >= 10;
  }

  // S2D Punkt 1: eine Zuordnung Einheit zu Plan für „zuletzt“, „Als Nächstes“, „Heute geplant“, Wochenleiste und übliche Dauer.
  // Mit planId zählt nur die planId. Ohne planId (alte Einheiten, GymRun) zählt der Titel, wenn er dem Plannamen
  // getrimmt und ohne Groß und Kleinschreibung gleicht. Teilwörter („Kraft C Ganzkörper“) zählen nicht; ist der Name
  // unter den nicht archivierten Plänen mehrdeutig, wird nichts zugeordnet.
  const titleKey = (x) => String(x === null || x === undefined ? '' : x).trim().toLowerCase();
  function matchesPlan(s, plan, plans) {
    if (!s || !plan) return false;
    if (s.planId) return s.planId === plan.id;
    const k = titleKey(s.title);
    if (!k || k !== titleKey(plan.name)) return false;
    if (Array.isArray(plans) && new Set(plans.filter((p) => p && p.archived !== true && titleKey(p.name) === k).map((p) => p.id)).size > 1) return false;
    return true;
  }
  // Ein Plan als Objekt oder, wie bisher, nur die planId.
  const asPlan = (p) => (p && typeof p === 'object' ? p : { id: p, name: null });

  // pool: die Planliste für die Frage, ob ein Titel mehrdeutig ist (Prüferbefund B2, überall dieselbe). Ohne pool die Pläne selbst.
  function todayPick(plans, sessions, todayIso, pool) {
    const wd = weekday(todayIso);
    if (wd === null) return null;
    for (const p of plans || []) {
      if (!p || !Array.isArray(p.days) || p.days.indexOf(wd) < 0) continue;
      const doneToday = (sessions || []).some((s) => countsAsStrength(s) && s.date === todayIso && matchesPlan(s, p, pool || plans));
      if (!doneToday) return p.id;
    }
    return null;
  }

  function lastDoneDays(planOrId, sessions, todayIso, plans) {
    const plan = asPlan(planOrId);
    let best = null;
    for (const s of sessions || []) {
      if (countsAsStrength(s) && matchesPlan(s, plan, plans) && s.date && (best === null || s.date > best)) best = s.date;
    }
    if (best === null) return null;
    const d = daysBetween(best, todayIso);
    return Number.isFinite(d) ? Math.max(0, d) : null;
  }

  function lastDoneText(days) {
    if (typeof days !== 'number' || !Number.isFinite(days)) return 'noch nie';
    if (days <= 0) return 'heute';
    if (days === 1) return 'gestern';
    return 'vor ' + days + ' Tagen';
  }

  // S1m: Sportblock mit Übungen (Sprünge, Nordic Curl). Eine Ausdauereinheit im Sportblock (type cardio) zählt
  // überall wie dieselbe Einheit ohne Block (Regel 1 und 8). Ein Kriterium für Belastung, Ernährung und Statistik.
  function isAthleticBlock(s) { return !!s && s.block === 'sport' && s.type !== 'cardio'; }

  return { isAthleticBlock, COLORS, DAYS, normalize, programs, activePlans, todayPick, hasDoneSet, doneSetCount, minutes, localDateOf, countsAsStrength, countsAsSession, lastDoneDays, lastDoneText, matchesPlan };
});
