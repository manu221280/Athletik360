(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'macros', function (need) {
  // In Schwangerschaft und Stillzeit zeigt die App keinen Bereich in Gramm (hidden); intern rechnet sie mit dem
  // allgemeinen Bereich weiter, damit die Kohlenhydrat-Grenze bestimmt bleibt. Keine geprüfte Quelle für diese Gruppen.
  const PROTEIN_PER_KG = { morton2018: [1.6, 2.2] };
  const FAT_SHARE = 0.2;
  const KCAL_PER_G_FAT = 9;

  function protein(kg, { pregnant, lactating, checkupLife } = {}) {
    const source = 'morton2018';
    const perKg = PROTEIN_PER_KG[source].slice();
    return { min: kg * perKg[0], max: kg * perKg[1], perKg, source, hidden: pregnant === true || lactating === true || checkupLife === true, hiddenFor: pregnant === true ? 'pregnant' : (lactating === true ? 'lactating' : (checkupLife === true ? 'checkup' : null)) };
  }

  function fatMin(targetKcal) {
    return targetKcal * FAT_SHARE / KCAL_PER_G_FAT;
  }

  // M2 (kerksick2018; Ruhetag-Stufe = Praxisregel), g/kg und Tag.
  const CARB_PER_KG = { rest: [3, 5], normal: [3, 5], long: [5, 8], veryLong: [8, 10] };
  const KCAL_PER_G_CARB = 4;

  function carbRange(type) {
    return (CARB_PER_KG[type] || CARB_PER_KG.normal).slice();
  }

  // M4: Gramm durch das Energieziel begrenzt (restKcal = Ziel - Eiweiß-Untergrenze*4 - Mindestfett*9).
  // Zielwert = Mitte der Spanne, auf Rest/4 gekappt, auf 5 g abgerundet.
  function carbs(kg, type, restKcal) {
    const t = CARB_PER_KG[type] ? type : 'normal';
    const perKg = carbRange(t);
    const cap = Math.max(0, Number.isFinite(restKcal) ? restKcal / KCAL_PER_G_CARB : 0);
    const lower = kg * perKg[0], upper = kg * perKg[1];
    const target = Math.floor(Math.min((lower + upper) / 2, cap) / 5) * 5;
    return { min: Math.min(lower, cap), max: Math.min(upper, cap), target, perKg, type: t, capped: cap < lower };
  }

  return { protein, fatMin, carbRange, carbs };
});
