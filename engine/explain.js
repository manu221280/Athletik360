(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'explain', function (need) {
  const sources = need({ name: 'sources', path: '../sources.js' });

  function why(rec) {
    return {
      reason: rec.reason,
      sources: (rec.sources || []).map((id) => sources.get(id)).filter(Boolean)
        .map((s) => ({ label: s.label, doi: s.doi ?? null })),
      evidence: rec.evidence,
      kind: rec.kind,
    };
  }

  return { why };
});
