// P6: Tausch einer Übung nach Bewegungsmuster (Praxisregel, Musterliste Karte 4, entschieden am 15.12.2026).
// Ein Tausch gilt nur für die laufende Einheit. Gewichte werden nie übertragen (R2).
(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'swap', function () {
  // Ausrüstung je Übung: null = nur im Studio; sonst Liste von Möglichkeiten, jede eine Liste nötiger Geräte.
  // exp: nur mit Erfahrung; pullup: nötige Klimmzug-Stufe zu Hause (wie HOME_SLOTS in index.html).
  // risk: 'pin' (Klemmrisiko) oder 'fall' (Sturzrisiko), dann keine Sätze bis zum Versagen (R5).
  const X = (needs, o) => Object.assign({ needs }, o || {});
  const STUDIO = null;
  const EX = {
    'Beinpresse 45°': X(STUDIO), 'Hackenschmidt-Kniebeuge': X(STUDIO, { risk: 'pin' }),
    'Goblet Squat': X([['dumbbells'], ['kettlebell']]), 'Kniebeuge mit Band': X([['band']]), 'Kniebeuge mit Körpergewicht': X([[]]),
    'Kurzhantel-RDL': X([['dumbbells']]), 'Kreuzheben mit Band (RDL)': X([['band']]), 'Hüftbeuge mit Körpergewicht': X([[]]),
    'Hip Thrust Maschine': X(STUDIO), 'Glute Bridge': X([[]]),
    'Bulgarische Kniebeuge': X([['bench']], { exp: true, risk: 'fall' }), 'Split Squat mit Unterstützung': X([[]]), 'Reverse Lunges': X([[]]),
    'Einbeiniges Kreuzheben (RDL)': X([[]]), 'Einbeinige Glute Bridge': X([[]]),
    'Beinbeuger sitzend': X(STUDIO), 'Beinbeuger liegend': X(STUDIO), 'Gleitender Beinbeuger': X([['slideFloor']]),
    'Brustpresse Maschine': X(STUDIO), 'Flachbankdrücken Kurzhantel': X([['dumbbells', 'bench']], { risk: 'pin' }),
    'Schrägbankdrücken Kurzhantel': X(STUDIO, { risk: 'pin' }), 'Kurzhantel-Bodendrücken': X([['dumbbells']]),
    'Band-Brustdrücken': X([['band', 'doorAnchor']]), 'Liegestütze': X([[]]),
    'Schulterdrücken Maschine': X(STUDIO), 'Schulterdrücken Kurzhanteln': X([['dumbbells']]), 'Band-Schulterdrücken': X([['band']]),
    'Liegestütz mit hochgestellter Hüfte (Pike Push-up)': X([[]], { exp: true }),
    'Latzug neutral': X(STUDIO), 'Latzug Untergriff': X(STUDIO), 'Band-Latzug': X([['band', 'doorAnchor']]),
    'Klimmzug': X([['pullupBar']], { risk: 'fall', pullup: 'yes' }), 'Negativ-Klimmzug': X([['pullupBar']], { exp: true, risk: 'fall', pullup: 'negative' }),
    'Rudern sitzend Maschine': X(STUDIO), 'Rudern brustgestützt': X(STUDIO), 'Kurzhantel-Rudern einarmig': X([['dumbbells']]), 'Band-Rudern': X([['band', 'doorAnchor']]),
    'Back Extension Maschine': X(STUDIO), 'Rückenstrecker 45°': X(STUDIO), 'Rückenstrecken in Bauchlage': X([[]]),
    'Wadenheben stehend': X(STUDIO), 'Wadenheben sitzend': X(STUDIO), 'Wadenheben ohne Gerät': X([[]]),
    'Dead Bug': X([[]]), 'Bird Dog': X([[]]),
    'Bizepscurl Kurzhantel': X([['dumbbells']]), 'Band-Curl': X([['band']]),
    'Trizepsdrücken Seil': X(STUDIO), 'Trizepsstrecken Kabel über Kopf': X(STUDIO), 'Trizepsstrecken einarmig über Kopf': X([['dumbbells']]),
    'Band-Trizepsdrücken': X([['band', 'doorAnchor']]), 'Enge Liegestütze': X([[]], { exp: true }),
    'Seitheben Kabelzug': X(STUDIO), 'Seitheben Kurzhantel': X([['dumbbells']]), 'Band-Seitheben': X([['band']]),
    'Kabel-Flys': X(STUDIO),
  };
  // Karte 4: 15 Bewegungsmuster. „Brust Isolation“ tauscht nur in „Drücken waagerecht“ (swapTo).
  const PATTERNS = Object.freeze({
    'Kniebeuge': ['Beinpresse 45°', 'Hackenschmidt-Kniebeuge', 'Goblet Squat', 'Kniebeuge mit Band', 'Kniebeuge mit Körpergewicht'],
    'Hüftbeuge': ['Kurzhantel-RDL', 'Kreuzheben mit Band (RDL)', 'Hüftbeuge mit Körpergewicht', 'Hip Thrust Maschine', 'Glute Bridge'],
    'Einbeinig': ['Bulgarische Kniebeuge', 'Split Squat mit Unterstützung', 'Reverse Lunges', 'Einbeiniges Kreuzheben (RDL)', 'Einbeinige Glute Bridge'],
    'Beinbeuger': ['Beinbeuger sitzend', 'Beinbeuger liegend', 'Gleitender Beinbeuger'],
    'Drücken waagerecht': ['Brustpresse Maschine', 'Flachbankdrücken Kurzhantel', 'Schrägbankdrücken Kurzhantel', 'Kurzhantel-Bodendrücken', 'Band-Brustdrücken', 'Liegestütze'],
    'Drücken senkrecht': ['Schulterdrücken Maschine', 'Schulterdrücken Kurzhanteln', 'Band-Schulterdrücken', 'Liegestütz mit hochgestellter Hüfte (Pike Push-up)'],
    'Ziehen senkrecht': ['Latzug neutral', 'Latzug Untergriff', 'Band-Latzug', 'Klimmzug', 'Negativ-Klimmzug'],
    'Ziehen waagerecht': ['Rudern sitzend Maschine', 'Rudern brustgestützt', 'Kurzhantel-Rudern einarmig', 'Band-Rudern'],
    'Rücken': ['Back Extension Maschine', 'Rückenstrecker 45°', 'Rückenstrecken in Bauchlage'],
    'Wade': ['Wadenheben stehend', 'Wadenheben sitzend', 'Wadenheben ohne Gerät'],
    'Rumpf': ['Dead Bug', 'Bird Dog'],
    'Bizeps': ['Bizepscurl Kurzhantel', 'Band-Curl'],
    'Trizeps': ['Trizepsdrücken Seil', 'Trizepsstrecken Kabel über Kopf', 'Trizepsstrecken einarmig über Kopf', 'Band-Trizepsdrücken', 'Enge Liegestütze'],
    'Schulter seitlich': ['Seitheben Kabelzug', 'Seitheben Kurzhantel', 'Band-Seitheben'],
    'Brust Isolation': ['Kabel-Flys'],
  });
  const SWAP_TO = Object.freeze({ 'Brust Isolation': 'Drücken waagerecht' });
  const REASONS = Object.freeze(['zuhause', 'besetzt', 'schmerz', 'andere']);
  const REASON_DE = Object.freeze({ zuhause: 'Ich trainiere heute zu Hause', besetzt: 'Gerät besetzt', schmerz: 'Schmerz bei der Übung', andere: 'Anderer Grund' });
  // Texte (R3, R4, R5, R8). Studien stehen nur auf der Seite „Quellen“.
  const TEXT = Object.freeze({
    r4a: 'In Studien mit gesunden Erwachsenen wuchs der Muskel mit leichten Gewichten ähnlich wie mit schweren, wenn die Sätze bis zum Muskelversagen gingen. Für die Maximalkraft waren schwere Gewichte besser.',
    r4b: 'Die App empfiehlt bei leichteren Gewichten Sätze nah am Versagen, also 1 bis 2 Wiederholungen in Reserve. Das ist eine Praxisregel der App, kein Ergebnis dieser Studien.',
    r5: 'Bei dieser Übung keine Sätze bis zum Versagen.',
    pain1: 'Tut es weh, beende die Übung.',
    pain2: 'Die App stellt keine Diagnose. Sind die Schmerzen stark oder halten sie an, lass das ärztlich oder physiotherapeutisch abklären.',
    painLoad: 'Der Ersatz kann dieselbe Stelle belasten.',
    painSwap: 'Der Ersatz kann dieselbe Stelle belasten. Tut es weh, beende die Übung.',
    none: 'Für diese Übung gibt es heute keinen passenden Ersatz.',
  });
  const TARGET = '8 bis 15';

  const clean = (n) => String(n || '').trim();
  const PATTERN_OF = new Map();
  for (const [p, list] of Object.entries(PATTERNS)) for (const n of list) PATTERN_OF.set(n.toLowerCase(), p);

  function patternOf(name) { return PATTERN_OF.get(clean(name).toLowerCase()) || null; }
  function canonical(name) { const k = clean(name).toLowerCase(); return Object.keys(EX).find((n) => n.toLowerCase() === k) || null; }
  function riskOf(name) { const c = canonical(name); return c ? EX[c].risk || null : null; }

  function doableAtHome(def, o) {
    if (!def.needs) return false;
    const have = new Set(o.homeEquipment || []);
    if (def.exp && o.experience !== 'experienced') return false;
    if (def.pullup && o.pullupLevel !== def.pullup) return false;
    return def.needs.some((alt) => alt.every((n) => have.has(n)));
  }

  // o: { location: 'home'|'studio', reason, homeEquipment, experience, pullupLevel, regionsOf(name) → [Region mit load],
  //      recentNames: [Namen der letzten 8 Wochen] oder null }
  function swapOptions(name, o = {}) {
    const p = patternOf(name);
    if (!p) return [];
    const self = canonical(name);
    const home = o.reason === 'zuhause' || o.location === 'home';
    const pain = o.reason === 'schmerz';
    const blocked = pain && typeof o.regionsOf === 'function' ? new Set(o.regionsOf(self) || []) : null;
    const recent = Array.isArray(o.recentNames) ? new Set(o.recentNames.map((n) => clean(n).toLowerCase())) : null;
    const list = PATTERNS[SWAP_TO[p] || p];
    const out = [];
    for (const n of list) {
      if (n === self) continue;
      const def = EX[n];
      // Im Studio: Klimmzüge wie Übungen mit Erfahrung nur für Erfahrene (Praxisregel, Sturzrisiko).
      if (home ? !doableAtHome(def, o) : ((def.exp || def.pullup) && o.experience !== 'experienced')) continue;
      if (blocked) {
        const r = o.regionsOf(n);
        if (!Array.isArray(r) || r.some((x) => blocked.has(x))) continue; // unbekannte Regionen: vorsichtig weglassen
      }
      if (recent && !recent.has(n.toLowerCase())) continue;
      out.push({ name: n, risk: def.risk || null });
    }
    return out;
  }

  const copy = (x) => JSON.parse(JSON.stringify(x));
  const emptySet = () => ({ kg: '', reps: '', rir: '', done: false });

  // kept: Original nur mit abgehakten Sätzen (null ohne abgehakten Satz). swapped: Ersatzübung ohne Gewichte.
  // S1m: Eingewöhnung (Praxisregel acclimReps) an einer Stelle; index.html nutzt A360.swap.ACCLIM (Regel 8).
  const ACCLIM = Object.freeze({ reps: '15 bis 20', lo: 15, hi: 20, rir: 'mindestens 3' });
  const STRICT = Object.freeze({ pregnancy: Object.freeze({ target: '15 bis 20', rir: 'mindestens 3' }), acclim: Object.freeze({ target: ACCLIM.reps, rir: ACCLIM.rir }), careful: Object.freeze({ target: '8 bis 15', rir: '2 bis 3' }) });
  // S1n: Ein Kriterium für Plan (Eingewöhnung) und Tausch (Regel 8). Rumpf = Dead Bug, Bird Dog oder Ziel „je Seite“.
  const FIXED_CORE = Object.freeze(['Dead Bug', 'Bird Dog']);
  const RANGE = /^(\d+) bis (\d+)(,? je Bein)?$/;
  // Kurzformen „8/Bein“ und „10/Seite“ aus alten Programmen zählen wie „je Bein“ und „je Seite“ (Prüfer S1n).
  const norm = (s) => String(s == null ? '' : s).replace(/(\d)\s*\u2013\s*(\d)/g, '$1 bis $2').replace(/\s*\/\s*Bein\b/g, ' je Bein').replace(/\s*\/\s*Seite\b/g, ' je Seite').trim();
  function isCore(name, reps) { return FIXED_CORE.includes(clean(name)) || /je Seite/.test(norm(reps)); }
  function legSuffix(reps) { const m = norm(reps).match(/,? je Bein$/); return m ? m[0] : ''; }
  function acclimTarget(name, reps) { if (isCore(name, reps)) return null; const m = norm(reps).match(RANGE); return m ? ACCLIM.reps + (m[3] || '') : null; }
  function swapTarget(ex, targetName, strict) {
    const reps = ex.target || ex.reps || '';
    if (isCore(ex.name, reps) || isCore(targetName, '')) return clean(reps) || TARGET;
    return (strict ? strict.target : TARGET) + legSuffix(reps);
  }
  function applySwap(ex, targetName, reason, opts = {}) {
    const sets = Array.isArray(ex.sets) ? ex.sets : [];
    const done = sets.filter((s) => s && s.done === true);
    const open = sets.filter((s) => !(s && s.done === true));
    const first = ex.swappedFrom || null;
    const base = first ? first.base : copy(Object.assign({}, ex, { sets: undefined, swappedFrom: undefined, done: false }));
    const kept = done.length ? Object.assign(copy(ex), { sets: copy(done), done: true }) : null;
    // Schwangerschaft (Check-up Frage 6) und Eingewöhnung behalten ihre strengeren Werte (Befund P6).
    const strict = STRICT[opts.mode] || null;
    const swapped = {
      name: clean(targetName), target: swapTarget(base, targetName, strict), done: false,
      // Nachbesserung B: offene Aufwärmsätze werden nie zu Arbeitssätzen der neuen Übung. Die neue Übung startet
      // ohne Gewicht, darum entfallen ihre Aufwärmsätze; Rückgängig stellt sie aus openSets wieder her.
      sets: Array.from({ length: Math.max(1, open.filter((s) => !(s && s.warmup)).length) }, emptySet),
      warmupMarked: true,
      swappedFrom: { name: first ? first.name : clean(ex.name), reason: REASONS.includes(reason) ? reason : 'andere', openSets: copy(open), base, rir: strict ? strict.rir : opts.nearMatch ? '2 bis 3' : '1 bis 2' },
    };
    return { kept, swapped };
  }

  function canUndo(swapped) {
    return !!(swapped && swapped.swappedFrom) && !(swapped.sets || []).some((s) => s && s.done === true);
  }
  function hasInput(swapped) {
    return (swapped.sets || []).some((s) => s && ['kg', 'reps', 'rir'].some((k) => String(s[k] ?? '').trim() !== ''));
  }

  // Original wiederherstellen: abgehakte Sätze aus kept (in ihrem jetzigen Stand) plus die offenen Sätze von damals.
  function undoSwap(kept, swapped) {
    const f = swapped.swappedFrom;
    const head = kept ? copy(kept) : copy(f.base || { name: f.name });
    delete head.swappedFrom;
    if (kept && kept.swappedFrom) head.swappedFrom = copy(kept.swappedFrom);
    head.name = kept ? kept.name : f.name;
    head.sets = (kept ? copy(kept.sets) : []).concat(copy(f.openSets || []));
    if (!head.sets.length) head.sets = [emptySet()];
    head.done = false;
    return head;
  }

  return { ACCLIM, STRICT, FIXED_CORE, RANGE, isCore, acclimTarget, swapTarget, PATTERNS, SWAP_TO, REASONS, REASON_DE, TEXT, TARGET, EQUIPMENT: EX, patternOf, riskOf, swapOptions, applySwap, canUndo, hasInput, undoSwap };
});
