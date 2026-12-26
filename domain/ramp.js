// S2 Ergänzung 2c: Vorlage „Mein Aufwärmen“ nach RAMP. Gliederung nach IST-Praxisseminar SWT 102, Übungen als
// Praxisvorschlag (Praxisregeln rampWarmup und rampDefaults). Gespeichert wird nur die Liste mit der Markierung
// knee („belastet das Knie“) an der Übung, keine Gesundheitsangabe.
(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'ramp', function () {
  const MAX_MINUTES = 20;
  const KNEE_LABEL = 'belastet das Knie';
  const I = (id, name, dose, min, extra = {}) => ({ id, name, dose, min, on: true, alt: false, knee: false, hidden: false, ...extra });
  function defaults() {
    return {
      version: 1,
      steps: [
        { id: 'raise', name: 'Raise', pick: null, items: [I('r1', 'Rad', '5 Minuten, locker', 5)] },
        { id: 'activate', name: 'Activate', pick: null, items: [
          I('a1', 'Handgelenke kreisen', '', 1), I('a2', 'Katzenbuckel', '5', 1), I('a3', 'Bird Dog', '5 je Seite', 1),
          I('a4', 'Glute Bridge', '12', 1), I('a5', 'Dead Bug', '5 je Seite', 1),
          I('a6', 'Seitstütz', '15 bis 20 s je Seite', 1, { alt: true, on: false }), I('a7', 'Clam', '10 je Seite', 1, { alt: true, on: false }),
        ] },
        { id: 'mobilize', name: 'Mobilize', pick: '2 aus 4', items: [
          I('m1', 'Open Book', '5 je Seite', 1.5), I('m2', 'Weltbeste Dehnung dynamisch', '3 je Seite', 1.5, { knee: true }),
          I('m3', 'Beinpendel', '10 je Seite', 1.5, { on: false }), I('m4', 'Zehen- und Fersengang', 'je 10 m', 1.5, { on: false }),
        ] },
        { id: 'potentiate', name: 'Potentiate', pick: '1 bis 2 aus 4, je 2 Sätze mit 2 bis 3 Wdh., erster Satz halbe Anstrengung, zweiter nahe volles Tempo', items: [
          I('p1', 'Goblet Squat leicht', '', 2, { knee: true, on: false }), I('p2', 'Explosive Glute Bridge', '', 2),
          I('p3', 'Medizinball Brustpass oder Slam', '', 2, { on: false }), I('p4', 'Kleine Counter-Movement-Sprünge oder Pogo Hops', '', 2, { knee: true, on: false }),
        ] },
      ],
    };
  }
  const clone = (t) => JSON.parse(JSON.stringify(t));
  const STEP_IDS = ['raise', 'activate', 'mobilize', 'potentiate'];
  // S2 Prüferbefund W5: ids nur aus Buchstaben und Ziffern (sie stehen in onclick-Attributen).
  const validItem = (i) => i && typeof i.id === 'string' && /^[a-z0-9]{1,12}$/i.test(i.id) && typeof i.name === 'string' && i.name.trim() !== '' && typeof i.dose === 'string' && Number.isFinite(i.min) && i.min > 0 && typeof i.on === 'boolean';
  function normalize(t) {
    // S2 Prüferbefund G6: ungültige Items fallen einzeln weg, die übrige eigene Vorlage bleibt.
    if (!t || !Array.isArray(t.steps) || t.steps.length !== 4 || !t.steps.every((s, k) => s && s.id === STEP_IDS[k] && Array.isArray(s.items))) return defaults();
    const d = defaults();
    return { version: 1, steps: t.steps.map((s, k) => ({ id: s.id, name: d.steps[k].name, pick: d.steps[k].pick, items: s.items.filter(validItem).filter((i, k, arr) => arr.findIndex((x) => x.id === i.id) === k).map((i) => ({ id: i.id, name: i.name, dose: i.dose, min: i.min, on: i.on, alt: !!i.alt, knee: !!i.knee, hidden: !!i.hidden })) })) };
  }
  const visible = (t, stepId) => ((t.steps.find((s) => s.id === stepId) || { items: [] }).items.filter((i) => !i.hidden));
  const minutes = (t) => t.steps.reduce((a, s) => a + s.items.filter((i) => i.on && !i.hidden).reduce((b, i) => b + i.min, 0), 0);
  const TOO_LONG = 'Mehr als 20 Minuten passen nicht in das Aufwärmen. Nimm dafür eine andere Übung heraus.';
  function edit(t, stepId, fn) { const n = clone(t); const s = n.steps.find((x) => x.id === stepId); if (s) fn(s, n); return n; }
  function addItem(t, stepId, nameIn, dose, min = 1) {
    if (!t.steps.some((s) => s.id === stepId)) return { error: 'Unbekannte Stufe.' };
    const nm = String(nameIn || '').trim();
    if (!nm) return { error: 'Bitte einen Namen eingeben.' };
    const m = Number.isFinite(min) && min > 0 ? min : 1;
    if (minutes(t) + m > MAX_MINUTES) return { error: TOO_LONG };
    const all = t.steps.flatMap((s) => s.items.map((i) => i.id));
    let k = all.length + 1; while (all.includes('u' + k)) k++;
    return { template: edit(t, stepId, (s) => s.items.push(I('u' + k, nm, String(dose || '').trim(), m))) };
  }
  const removeItem = (t, stepId, id) => edit(t, stepId, (s) => { s.items = s.items.filter((i) => i.id !== id); });
  const moveItem = (t, stepId, id, dir) => edit(t, stepId, (s) => { const i = s.items.findIndex((x) => x.id === id), j = i + dir; if (i < 0 || j < 0 || j >= s.items.length) return; [s.items[i], s.items[j]] = [s.items[j], s.items[i]]; });
  const toggle = (t, stepId, id) => edit(t, stepId, (s) => { const it = s.items.find((i) => i.id === id); if (!it) return; if (!it.on && minutes(t) + it.min > MAX_MINUTES) return; it.on = !it.on; });
  const setHidden = (t, stepId, id, hidden) => edit(t, stepId, (s) => { const it = s.items.find((i) => i.id === id); if (it) it.hidden = !!hidden; });
  return { MAX_MINUTES, KNEE_LABEL, TOO_LONG, defaults, normalize, visible, minutes, addItem, removeItem, moveItem, toggle, setHidden };
});
