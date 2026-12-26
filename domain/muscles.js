(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need({ path: './sets.js', name: 'sets' }));
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'muscles', function (setsMod) {
  const GROUPS = [['chest', 'Brust'], ['back', 'Rücken'], ['shoulders', 'Schultern'], ['biceps', 'Bizeps'], ['triceps', 'Trizeps'], ['quads', 'Beine vorne'], ['posterior', 'Beine hinten & Gesäß']];
  const R = (re, primary, secondary) => ({ re: new RegExp(re, 'i'), primary, secondary: secondary || [] });
  const RULES = [
    R('wadenheben|calf|crunch|dead bug|bird dog|plank|unterarmstütz|pallof|bauchmuskel|bauchpresse|bauchkrampe|sit-up|knee raise|hollow|mountain climber|abduktor|adduktor', null),
    R('beinbeuger|leg curl|hamstring|nordic|beincurl|leg-curl', 'posterior'),
    R('hip thrust|glute|gesäß', 'posterior'),
    R('rdl|rumänisch|romanian|einbeiniges kreuzheben|hüftbeuge|rückenstreck|back extension|hyperextension', 'posterior'),
    R('kreuzheben|deadlift|trap-bar', 'posterior', ['quads']),
    R('beinstrecker|leg extension', 'quads'),
    R('beinpresse|leg press|kniebeuge|squat|hackenschmidt|lunge|ausfallschritt|step-up|split squat|bulgarisch', 'quads', ['posterior']),
    R('trizeps|tricep|skull|french press', 'triceps'),
    R('bizeps|bicep|curl|hammer', 'biceps'),
    R('reverse[- ]?(butterfly|fly)|butterfly reverse|rear delt|seitheben|lateral raise|face pull', 'shoulders'),
    R('schulterdrücken|shoulder press|overhead press|military|arnold|pike', 'shoulders', ['triceps']),
    R('butterfly|fly|pec deck', 'chest'),
    R('bankdrücken|bench press|brustpresse|chest press|liegestütz|push-up|bodendrücken|brustdrücken|dips', 'chest', ['triceps', 'shoulders']),
    R('straight-arm|pullover', 'back'),
    R('latzug|pulldown|klimmz|pull-up|chin-up|rudern|row|t-bar', 'back', ['biceps'])
  ];

  function classify(name) {
    const n = String(name || '');
    for (const r of RULES) {
      if (r.re.test(n)) return r.primary === null ? { other: true } : { primary: r.primary, secondary: r.secondary.slice() };
    }
    return null;
  }

  const at = (iso) => Date.parse(String(iso) + 'T12:00:00Z');

  function weeklySets(sessions, todayIso) {
    const counts = {};
    for (const g of GROUPS) counts[g[0]] = 0;
    let unassigned = 0, n = 0;
    const today = at(todayIso);
    for (const s of sessions || []) {
      if (!s || !s.date) continue;
      if (s.type && s.type !== 'kraft') continue;
      if (!s.type && !Array.isArray(s.exercises)) continue;
      const age = Math.round((today - at(s.date)) / 86400000);
      if (!(age >= 0 && age <= 6)) continue;
      const exs = (s.exercises || []);
      if (!exs.length) continue;
      n++;
      for (const e of exs) {
        if (!e) continue;
        const work = setsMod.workSets(e).length;
        if (!work) continue;
        const c = classify(e.name);
        if (c === null) unassigned += work;
        else if (c.primary) {
          counts[c.primary] += work;
          for (const sec of c.secondary) counts[sec] += work * 0.5;
        }
      }
    }
    return { counts, unassigned, sessions: n };
  }

  return { GROUPS, classify, weeklySets };
});
