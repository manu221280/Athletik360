(function (root, name, factory) {
  const need = (n) => (typeof module === 'object' && module.exports) ? require(n.path) : root.A360[n.name];
  const mod = factory(need);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.A360 = root.A360 || {}; root.A360[name] = mod; }
})(typeof self !== 'undefined' ? self : this, 'gymrun', function (need) {
  const NOT_GYMRUN = 'Das ist keine GymRun-CSV-Datei. Bitte in GymRun ‚Daten exportieren → CSV‘ wählen.';
  const REQUIRED = ['Date', 'Time', 'Exercise', 'Weight', 'Reps', 'Type'];
  const GAP_MIN = 60;

  function splitLine(line) {
    const out = [];
    let cur = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ';') { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  function num(v) {
    const s = String(v == null ? '' : v).trim().replace(',', '.');
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function isoDate(v) {
    const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(v).trim());
    if (!m) return null;
    const d = +m[1], mo = +m[2], y = +m[3];
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
    return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function isoTime(v) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v).trim());
    if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return null;
    return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
  }

  function parse(text) {
    const lines = String(text == null ? '' : text).replace(/^﻿/, '').split(/\r\n|\n|\r/);
    const header = splitLine(lines[0] || '').map(h => h.trim());
    const col = {};
    header.forEach((h, i) => { if (!(h in col)) col[h] = i; });
    if (REQUIRED.some(h => !(h in col))) throw new Error(NOT_GYMRUN);
    const get = (f, h) => (h in col && col[h] < f.length) ? f[col[h]] : '';
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const f = splitLine(lines[i]);
      const date = isoDate(get(f, 'Date'));
      const time = isoTime(get(f, 'Time'));
      const exercise = get(f, 'Exercise').trim();
      if (!date || !time || !exercise) continue;
      rows.push({
        date, time,
        routine: get(f, 'Routine').trim(),
        exercise,
        set: num(get(f, 'Set')),
        weight: num(get(f, 'Weight')),
        reps: num(get(f, 'Reps')),
        duration: num(get(f, 'Duration')),
        distance: num(get(f, 'Distance')),
        note: get(f, 'Note').trim(),
        warmup: get(f, 'Type').trim() === '2'
      });
    }
    return rows;
  }

  const ms = (r) => Date.parse(r.date + 'T' + r.time + 'Z');
  const str = (n) => (n == null || n <= 0) ? '' : String(n);

  function setOf(r) {
    let reps = str(r.reps);
    if (reps === '' && r.duration > 0) reps = r.duration + ' s';
    else if (reps === '' && r.distance > 0) reps = r.distance + ' (Distanz)';
    const s = { kg: str(r.weight), reps, rir: '', done: true };
    if (r.warmup) s.warmup = true;
    return s;
  }

  function toSession(group) {
    const first = group[0], last = group[group.length - 1];
    const hhmm = first.time.slice(0, 5);
    const counts = new Map();
    for (const r of group) if (r.routine) counts.set(r.routine, (counts.get(r.routine) || 0) + 1);
    let title = 'GymRun-Training', best = 0;
    for (const [k, n] of counts) if (n > best) { best = n; title = k; }
    const byName = new Map();
    for (const r of group) {
      if (!byName.has(r.exercise)) byName.set(r.exercise, { name: r.exercise, target: '', done: true, sets: [] });
      byName.get(r.exercise).sets.push(setOf(r));
    }
    return {
      id: 'gymrun-' + first.date + '-' + hhmm.replace(':', ''),
      created: first.date + 'T' + first.time,
      date: first.date,
      type: 'kraft',
      title,
      duration: group.length > 1 ? Math.max(1, Math.round((ms(last) - ms(first)) / 60000)) : null,
      durationEstimated: true,
      srpe: null,
      notes: 'Importiert aus GymRun',
      exercises: [...byName.values()],
      source: 'gymrun',
      gymrun: { start: hhmm, sets: group.length }
    };
  }

  function toSessions(rows) {
    const sorted = rows.map((r, i) => ({ r, i })).sort((a, b) => ms(a.r) - ms(b.r) || a.i - b.i).map(x => x.r);
    const sessions = [];
    let group = [];
    for (const r of sorted) {
      const prev = group[group.length - 1];
      if (prev && (r.date !== prev.date || (ms(r) - ms(prev)) / 60000 > GAP_MIN)) {
        sessions.push(toSession(group));
        group = [];
      }
      group.push(r);
    }
    if (group.length) sessions.push(toSession(group));
    return sessions;
  }

  return { parse, toSessions };
});
