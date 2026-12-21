(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'resolver', function (need) {
  const sourcesMod = need({ name: 'sources', path: '../sources.js' });
  const RANK = { safety: 0, health: 1, competition: 2, performance: 3, body: 4 };
  const rank = (r) => (RANK[r.category] === undefined ? 99 : RANK[r.category]);

  function worst(ids) {
    const order = { A: 0, B: 1, C: 2 };
    let w = 'A';
    for (const id of ids) {
      const s = sourcesMod.get(id);
      if (s && order[s.evidence] > order[w]) w = s.evidence;
    }
    return w;
  }

  function resolve(recs, safety) {
    let out = (recs || []).slice();
    if (safety && safety.noDeficit) {
      const kept = out.filter((r) => !r.needsDeficit);
      if (kept.length < out.length) {
        const reasons = safety.reasons || [];
        const noteList = (safety.notes || []).filter((x) => x.id === 'S1b');
        const all = reasons.concat(noteList);
        const sources = [];
        for (const r of all) for (const s of r.sources || []) if (!sources.includes(s)) sources.push(s);
        kept.push({
          id: 'SAFE', category: 'safety', priority: 100, text: 'Abnehmen ist pausiert.',
          reason: all.map((r) => r.text).join(' ') || 'Aus Sicherheitsgründen gibt es gerade kein Defizit.', sources,
          evidence: worst(sources), kind: 'Empfehlung', action: null, needsDeficit: false,
        });
      }
      out = kept;
    }
    return out.sort((a, b) => rank(a) - rank(b) || b.priority - a.priority);
  }

  return { resolve };
});
