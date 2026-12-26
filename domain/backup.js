(function (root, name, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'backup', function () {
  // Praxisregel: Export-Erinnerung etwa alle 2 Wochen, "Später" schiebt sie um 3 Tage.
  const EVERY_DAYS = 14, SNOOZE_DAYS = 3;
  const DAY = 86400000;
  const iso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00Z'));
  const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY);

  // S1e: Kennung der Sicherung. Schema 4 seit 21.12.2026 (Paket B: enduranceWeek), Schema 3 seit 17.12.2026; ältere Sicherungen haben keine Kennung (gelten als älter).
  // Schema 5 seit 26.12.2026 (S2: Trainingsart kind je Übung, Vorlage rampTemplate, trainingSettings).
  const SCHEMA_VERSION = 5;
  function importCheck(j) {
    const v = j && Number.isInteger(j.schemaVersion) ? j.schemaVersion : null;
    if (v !== null && v > SCHEMA_VERSION) {
      const app = j && typeof j.appVersion === 'string' && j.appVersion ? `, App ${j.appVersion}` : '';
      return { ok: false, message: `Diese Sicherung stammt aus einer neueren Version der App (Schema ${v}${app}). Diese Version kann sie nicht sicher lesen. Es wurde nichts geändert. Öffne die neueste Version der App und importiere dort.` };
    }
    return { ok: true };
  }

  function exportDue(info, todayIso, hasData) {
    if (!hasData) return false;
    const i = info || {};
    if (iso(i.snoozeUntil) && todayIso < i.snoozeUntil) return false;
    if (!iso(i.lastExport)) return true;
    return days(i.lastExport, todayIso) >= EVERY_DAYS;
  }

  // Fragt den Browser nach dauerhafter Speicherung. Wirft nie.
  async function requestPersist(storage) {
    if (!storage || typeof storage.persist !== 'function') return 'unsupported';
    try {
      if (typeof storage.persisted === 'function' && await storage.persisted()) return 'granted';
      return (await storage.persist()) ? 'granted' : 'denied';
    } catch (e) { return 'denied'; }
  }

  return { EVERY_DAYS, SNOOZE_DAYS, SCHEMA_VERSION, importCheck, exportDue, requestPersist };
});
