(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'body', function () {
  const STEPS = { kg: 2.5, kgDumbbell: 1, reps: 1, rir: 1, weight: 0.1, waist: 0.5, arm: 0.5, thigh: 0.5, bodyFat: 0.1, muscle: 0.1, rhr: 1, hrv: 1, vo2: 1 };
  const LIMITS = {
    weight: [30, 350], rhr: [25, 180], hrv: [1, 300], vo2: [10, 100],
    waist: [40, 200], bodyFat: [3, 60], muscle: [10, 70], arm: [15, 70], thigh: [30, 100]
  };

  function kgStep(exerciseName) {
    return /kurzhantel|dumbbell|\bkh\b/i.test(String(exerciseName || '')) ? STEPS.kgDumbbell : STEPS.kg;
  }

  function parse(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const t = value.trim().replace(',', '.');
    if (t === '') return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  function step(value, delta, stepSize, { min = 0, max = Infinity } = {}) {
    const v = parse(value) ?? 0;
    const q = v / stepSize, near = Math.round(q);
    // Auf Raster: genau ein Schritt. Neben dem Raster: + zum nächsten Rasterpunkt darüber, − darunter.
    const k = Math.abs(q - near) < 1e-6 ? near + delta
      : delta > 0 ? Math.ceil(q) + delta - 1 : Math.floor(q) + delta + 1;
    const n = k * stepSize;
    const r = Math.round(n * 1e6) / 1e6;
    return Math.min(max, Math.max(min, r));
  }

  function fmt(n, decimals) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    return String(Number(n.toFixed(decimals))).replace('.', ',');
  }

  function whtr(waistCm, heightCm) {
    const w = parse(waistCm), h = parse(heightCm);
    if (w === null || h === null || w <= 0 || h <= 0) return null;
    return Math.round(w / h * 100) / 100;
  }

  return { STEPS, LIMITS, kgStep, parse, step, fmt, whtr };
});
