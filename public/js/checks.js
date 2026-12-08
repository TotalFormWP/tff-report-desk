// Shared by the server and the review screen.
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
// Flags any number in the written text that isn't in the client's data, so the trainer checks it
// before sending ("never fabricate a number"). Numbers written as words are checked too.
const NUMWORD = Object.fromEntries(WORDS.map((w, i) => [w, String(i)]));
export function numberWarnings(data, report) {
  const known = new Set();
  const add = s => (String(s ?? '').match(/\d+(?:[.:]\d+)?/g) || []).forEach(x => { known.add(x); known.add(x.replace(/\.0+$/, '')); });
  data.tests.forEach(t => {
    add(t.result); add(t.baseline); add(t.name); add(t.category); add(t.extraLine); add(t.baselineExtra);
    if (t.rating) { add(t.rating.wording); add(t.rating.reference); }
    if (t.change) { add(t.change.text); add(Math.abs(t.change.diff)); add(Math.round(Math.abs(t.change.diff) * 100) / 100); add(Math.abs(t.change.pct)); }
  });
  add(data.age); add(data.coachNotes); add(data.nextCheckin); add(data.tests.length); add(data.date); add(data.baselineDate);
  const warnings = [];
  const check = (where, text) => {
    const s = String(text || '');
    (s.match(/\d+(?:[.:]\d+)?/g) || []).forEach(x => {
      if (!known.has(x) && !known.has(x.replace(/\.0+$/, ''))) warnings.push({ where, number: x });
    });
    (s.toLowerCase().match(/\b(eleven|twelve|thirteen|fourteen|fifteen|sixteen)\b/g) || []).forEach(w => {
      if (!known.has(NUMWORD[w]) && String(data.tests.length) !== NUMWORD[w]) warnings.push({ where, number: w });
    });
  };
  (report.why_we_test || []).forEach(p => check('Why We Test', p));
  (report.tests || []).forEach((p, i) => check(`${data.tests[i]?.number} · ${data.tests[i]?.name}`, p));
  (report.coach_focus || []).forEach(p => check("Coach's Focus", p));
  return warnings;
}
