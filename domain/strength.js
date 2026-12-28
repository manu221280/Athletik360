// S2: Ziel-Parser, Trainingsarten, Arbeitssätze, Doppelte Progression und Aufwärmsätze.
// Eine Funktion je Versprechen (Regel 8): Training, Verlauf, Statistik und Progression nutzen workSets.
(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'strength', function (need) {
  const muscles = need({ path: './muscles.js', name: 'muscles' });
  const setsMod = need({ path: './sets.js', name: 'sets' });

  // Zielangaben: "8 bis 10", "8 bis 12" (auch mit Bindestrich), "5", "8/Bein", "10/Seite", "30 bis 40 m".
  function parseTarget(raw) {
    const s = String(raw ?? '').trim();
    let m = s.match(/^(\d+)\s*(?:bis|\u2013|-)\s*(\d+)\s*(m)?$/i);
    if (m) { const lo = +m[1], hi = +m[2]; return lo > 0 && hi >= lo ? { lo, hi, unit: m[3] ? 'm' : 'reps', per: null } : null; }
    m = s.match(/^(\d+)\s*(m)?(?:\s*\/\s*(Bein|Seite))?$/i);
    if (m && +m[1] > 0) return { lo: +m[1], hi: +m[1], unit: m[2] ? 'm' : 'reps', per: m[3] ? (m[3][0].toUpperCase() + m[3].slice(1).toLowerCase()) : null };
    return null;
  }

  const KINDS = Object.freeze(['kraft', 'schnellkraft', 'schnelligkeit', 'koordination', 'ausdauer', 'beweglichkeit']);
  const KIND_DE = Object.freeze({ kraft: 'Kraft', schnellkraft: 'Schnellkraft', schnelligkeit: 'Schnelligkeit', koordination: 'Koordination', ausdauer: 'Ausdauer', beweglichkeit: 'Beweglichkeit' });
  const QUALITY = Object.freeze(['gut', 'nachlassend']);
  const F = (key, label, input) => Object.freeze({ key, label, input });
  // Felder je Art in einer Zeile. input: num (Zahl mit Plus und Minus), text, quality (gut oder nachlassend).
  const FIELDS = Object.freeze({
    kraft: [F('kg', 'kg', 'num'), F('reps', 'Wdh.', 'num'), F('rir', 'RIR', 'num')],
    schnellkraft: [F('kg', 'kg', 'num'), F('reps', 'Wdh.', 'num'), F('quality', 'Qualität', 'quality')],
    schnelligkeit: [F('dist', 'm', 'num'), F('count', 'Anzahl', 'num'), F('time', 's', 'text'), F('quality', 'Qualität', 'quality')],
    koordination: [F('dur', 'Min.', 'num'), F('quality', 'Qualität', 'quality'), F('note', 'Notiz', 'text')],
    ausdauer: [F('dur', 'Min.', 'num'), F('dist', 'km', 'text')],
    beweglichkeit: [F('hold', 's', 'num')],
  });
  const kindOf = (e) => (e && KINDS.includes(e.kind) ? e.kind : 'kraft');
  const RAMP_KINDS = Object.freeze(['schnellkraft', 'schnelligkeit', 'koordination']);

  // Bewegungsmuster (die 15 Muster aus domain/swap.js) nach Name. Mehrgelenkig: die sieben Grundmuster.
  const MULTI = new Set(['Kniebeuge', 'Hüftbeuge', 'Einbeinig', 'Drücken waagerecht', 'Drücken senkrecht', 'Ziehen senkrecht', 'Ziehen waagerecht']);
  const RULES = [
    [/beinbeuger|leg curl|beincurl|nordic|gleitender/i, 'Beinbeuger'],
    [/wadenheben|calf/i, 'Wade'],
    [/dead bug|bird dog|plank|unterarmstütz|seitstütz|pallof|crunch|hollow/i, 'Rumpf'],
    [/trizeps|tricep|skull|french press|enge liegestütz/i, 'Trizeps'],
    [/bizeps|bicep|curl|hammer/i, 'Bizeps'],
    [/seitheben|lateral raise|face pull|reverse[- ]?(fly|butterfly)|rear delt/i, 'Schulter seitlich'],
    [/back extension|rückenstreck|hyperextension/i, 'Rücken'],
    [/butterfly|fly|pec deck/i, 'Brust Isolation'],
    [/lunge|ausfallschritt|split squat|bulgarisch|step-up|einbeinig/i, 'Einbeinig'],
    [/kniebeuge|squat|beinpresse|leg press|hackenschmidt/i, 'Kniebeuge'],
    [/kreuzheben|deadlift|rdl|hip thrust|hüftbeuge|glute bridge|good morning/i, 'Hüftbeuge'],
    [/schulterdrücken|shoulder press|overhead|military|arnold|pike/i, 'Drücken senkrecht'],
    [/bankdrücken|bench|brustpresse|chest press|bodendrücken|brustdrücken|liegestütz|push-up|dips/i, 'Drücken waagerecht'],
    [/rudern|row|t-bar/i, 'Ziehen waagerecht'],
    [/latzug|pulldown|klimmz|pull-up|chin-up/i, 'Ziehen senkrecht'],
  ];
  const BODYWEIGHT = /liegestütz|push-up|klimmz|pull-up|chin-up|körpergewicht|ohne gerät|pike|dips|dead bug|bird dog/i;

  function movement(nameIn, e) {
    const n = String(nameIn || '');
    let pattern = null;
    for (const [re, p] of RULES) if (re.test(n)) { pattern = p; break; }
    const c = muscles.classify(n);
    let multi = pattern ? MULTI.has(pattern) : false;
    let muscle = c && c.primary ? c.primary : null, secondary = c && c.secondary ? c.secondary.slice() : [];
    if (!pattern) { muscle = null; secondary = []; }
    if (e && typeof e.multiJoint === 'boolean') multi = e.multiJoint;
    if (e && typeof e.muscle === 'string' && e.muscle) { muscle = e.muscle; if (!pattern) secondary = []; }
    const loaded = e && typeof e.bodyweight === 'boolean' ? !e.bodyweight : !BODYWEIGHT.test(n);
    return { pattern, multi, muscle, secondary, loaded };
  }

  const num = setsMod.num; // S2D Punkt 2: ein Zahlenleser
  const fmt = (x) => String(Math.round(x * 100) / 100).replace('.', ',');

  // Schritt für die Progression: Kurzhantel 2 kg, sonst 2,5 kg, je Übung änderbar (e.step).
  function progStep(nameIn, e) {
    const own = num(e && e.step);
    if (own !== null && own > 0) return own;
    return /kurzhantel|dumbbell|\bkh\b/i.test(String(nameIn || '')) ? 2 : 2.5;
  }

  // Arbeitssätze einer Übung. Markierte Einheiten (warmupMarked): ohne Aufwärmsätze. Alte Einheiten ohne Markierung:
  // führende Sätze unter 90 % des höchsten Gewichts dieser Übung am selben Tag sind Aufwärmsätze (Praxisregel warmupLegacy90).
  // Eine Funktion für Arbeitssätze (Regel 8), siehe domain/sets.js.
  const workSets = setsMod.workSets;

  // Doppelte Progression (Praxisregel doubleProgression). Nur Kraft, nie automatisch weniger.
  function doubleProgression(e, opts) {
    if (opts && opts.protected) return null;
    if (!e || kindOf(e) !== 'kraft') return null;
    const t = parseTarget(e.target);
    if (!t) return null;
    const sets = workSets(e);
    if (!sets.length) return null;
    const kg = Math.max(...sets.map((s) => num(s.kg) ?? 0));
    if (!(kg > 0)) return null;
    const top = sets.every((s) => { const r = num(s.reps); if (r === null || r < t.hi) return false; if (t.unit === 'm') return true; const rir = num(s.rir); return rir !== null && rir >= 2; });
    if (!top) return { up: false, kg, reps: null, unit: t.unit, text: 'Nächstes Mal: ' + fmt(kg) + ' kg' };
    // D4e: Nach einer Pause (ab 14 Tagen, Funktion returnPause in index.html) keine Steigerung, das bisherige Gewicht bestätigen.
    if (opts && opts.hold) return { up: false, held: true, kg, reps: null, unit: t.unit, text: 'Nächstes Mal: ' + fmt(kg) + ' kg, nach der Pause noch nicht steigern' };
    const next = Math.round((kg + progStep(e.name, e)) * 100) / 100;
    return { up: true, kg: next, reps: t.lo, unit: t.unit, text: 'Nächstes Mal: ' + fmt(next) + ' kg, ' + t.lo + (t.unit === 'm' ? ' m' : ' Wdh.') };
  }

  // Aufwärmsätze (Praxisregeln warmupSets und warmupSkipLoaded). Alle Werte über settings änderbar.
  const WARMUP_DEFAULTS = Object.freeze({ upTo8: [[0.5, 8], [0.8, 3]], upTo12: [[0.5, 8]], from13: [], warmupAfterLoaded: 1 });
  function warmupScheme(e, before, settings) {
    const cfg = { ...WARMUP_DEFAULTS, ...(settings || {}) };
    if (!e || kindOf(e) !== 'kraft') return [];
    const t = parseTarget(e.target);
    if (!t || t.unit !== 'reps') return [];
    const mv = movement(e.name, e);
    if (!mv.multi || !mv.loaded) return [];
    let scheme = t.hi <= 8 ? cfg.upTo8 : t.hi <= 12 ? cfg.upTo12 : cfg.from13;
    scheme = Array.isArray(scheme) ? scheme : [];
    if (mv.muscle) {
      const hit = (before || []).some((b) => { const k = kindOf(b); if (k !== 'kraft' && k !== 'schnellkraft') return false; const m = movement(b.name, b); return m.multi && m.loaded && (m.muscle === mv.muscle || m.secondary.includes(mv.muscle)); });
      const cap = Number.isInteger(cfg.warmupAfterLoaded) && cfg.warmupAfterLoaded >= 0 ? cfg.warmupAfterLoaded : 1;
      if (hit) scheme = scheme.slice(0, cap);
    }
    return scheme;
  }
  const warmupCount = (e, before, settings) => warmupScheme(e, before, settings).length;
  function warmupSets(e, before, workKg, settings) {
    const step = progStep(e && e.name, e), w = num(workKg);
    return warmupScheme(e, before, settings).map(([p, reps]) => {
      let kg = '';
      if (w !== null && w > 0) { const r = Math.max(step, Math.round((w * p) / step) * step); kg = String(Math.round(Math.min(w, r) * 100) / 100); }
      return { kg, reps: String(reps), rir: '', warmup: true, done: false };
    });
  }

  return { parseTarget, KINDS, KIND_DE, QUALITY, FIELDS, kindOf, RAMP_KINDS, MULTI, movement, progStep, workSets, doubleProgression, WARMUP_DEFAULTS, warmupScheme, warmupCount, warmupSets };
});
