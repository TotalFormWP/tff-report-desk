// Turning what a trainer says ("Session with Wendy. Cable rows, 3 sets at 20 lb...") into workout rows.
// The AI rewrites the words as simple lines (see LINE_FORMAT); everything after that is plain code here,
// so the matching to clients and exercises is predictable and testable. If the AI is unavailable,
// roughParse() reads the words directly, less cleverly but well enough for the trainer to fix on the check screen.

export const LINE_FORMAT = `CLIENT: <the client's name as said, or ?>
DATE: <today | yesterday | a weekday | YYYY-MM-DD>
<exercise as said> | <sets or ?> | <reps per set, e.g. 10 or 10,8,8, or ?> | <weight in lb per set, e.g. 20 or 95,100,105, or bodyweight, or ?> | <time per set in seconds, or -> | <distance per set in yards, or ->`;

const WORD_NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };

export function norm(s) {
  return String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').map(w => (w.length > 3 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -1) : w))
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ');
}
const words = s => norm(s).split(' ').filter(w => w && !['the', 'a', 'an', 'of', 'with', 'on', 'for', 'and', 'did'].includes(w));

// Best exercise for what was said: exact name or alias, then the closest by shared words. null if nothing is close.
export function matchExercise(said, exercises) {
  const n = norm(said);
  if (!n) return null;
  const live = exercises.filter(e => e.active !== false);
  const exact = live.find(e => norm(e.name) === n || (e.aliases || []).some(a => norm(a) === n));
  if (exact) return exact;
  // Otherwise every word said (minus filler like "barbell" or "heavy") must be part of the lift's name or one of
  // its other names. "Zercher squats" is a new lift, never quietly logged as Back squat.
  const FILLER = new Set(['barbell', 'bb', 'heavy', 'light', 'weighted', 'some', 'my', 'his', 'her', 'their', 'set', 'rep', 'round', 'x', 'more', 'few']);
  const sw = words(said).filter(w => !FILLER.has(w));
  if (!sw.length) return null;
  let best = null, bestScore = 0;
  for (const e of live) {
    for (const label of [e.name, ...(e.aliases || [])]) {
      const lw = words(label);
      if (!lw.length || !sw.every(w => lw.includes(w))) continue;
      const score = sw.length / lw.length;
      if (score > bestScore || (score === bestScore && best && label.length < best.label.length)) { bestScore = score; best = { e, label }; }
    }
  }
  return bestScore >= 0.5 ? best.e : null;
}

// Spelling distance, for names misheard by the phone or typed in a hurry ("Mateo" → Matteo).
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const close = (a, b) => a.length >= 4 && b.length >= 4 && editDistance(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : 1);

// Clients whose name fits what was said: full name, else first name, else a name that starts with it.
export function matchClients(said, clients) {
  const n = norm(said);
  if (!n || n === '?') return [];
  const full = clients.filter(c => norm(c.name) === n);
  if (full.length) return full;
  const first = clients.filter(c => norm(c.name).split(' ')[0] === n.split(' ')[0] && (n.split(' ').length === 1 || norm(c.name).includes(n.split(' ').slice(-1)[0])));
  if (first.length) return first;
  const starts = clients.filter(c => norm(c.name).startsWith(n));
  if (starts.length) return starts;
  // A single name that is someone's last name ("Hale"), or every word said appears in the name.
  const parts = n.split(' ');
  const exactWords = clients.filter(c => { const cw = norm(c.name).split(' '); return parts.every(w => cw.includes(w)); });
  if (exactWords.length) return exactWords;
  return clients.filter(c => { const cw = norm(c.name).split(' '); return parts.every(w => cw.some(x => close(w, x))); });
}

// Other clients named in the words besides the one picked: a partner or small-group session.
export function otherClientsMentioned(text, clients, chosenId) {
  const said = norm(text).split(' ');
  return clients.filter(c => c.id !== chosenId && (() => {
    const cw = norm(c.name).split(' ');
    const firstHit = said.some(w => w === cw[0] || close(w, cw[0]));
    const unique = clients.filter(o => norm(o.name).split(' ')[0] === cw[0]).length === 1;
    return firstHit && (unique || cw.slice(1).some(l => said.includes(l)));
  })()).map(c => c.id);
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function resolveDate(said, todayIso) {
  const today = new Date(`${todayIso}T12:00:00`);
  const s = String(said || '').trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s <= todayIso ? s : todayIso;
  if (s.includes('yesterday')) { const d = new Date(today); d.setDate(d.getDate() - 1); return iso(d); }
  const wd = WEEKDAYS.findIndex(w => s.includes(w));
  if (wd >= 0) { const d = new Date(today); const back = (today.getDay() - wd + 7) % 7; d.setDate(d.getDate() - back); return iso(d); }
  return todayIso;
}

const num = v => {
  const s = String(v ?? '').trim().toLowerCase();
  if (WORD_NUMS[s] != null) return WORD_NUMS[s];
  const m = s.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};
const list = v => String(v ?? '').split(/[,/]/).map(x => x.trim()).filter(Boolean);
function seconds(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s === '-' || s === '?') return null;
  const mm = s.match(/^(\d+):(\d{2})$/);
  if (mm) return Number(mm[1]) * 60 + Number(mm[2]);
  const n = num(s);
  if (n == null) return null;
  return /min/.test(s) ? Math.round(n * 60) : Math.round(n);
}
function yards(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || s === '-' || s === '?') return null;
  const n = num(s);
  if (n == null) return null;
  if (/mile/.test(s)) return Math.round(n * 1760);
  if (/\bm\b|meter|metre/.test(s)) return Math.round(n * 1.0936);
  return n;
}

// Reads the AI's lines into { clientSaid, dateSaid, entries: [{ said, sets: [{reps, weight_lb, seconds, distance_yd}] }] }.
export function parseLines(text) {
  const out = { clientSaid: '', dateSaid: '', entries: [] };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/^[\s*\-•\d.)]+(?=[A-Za-z])/, '').trim();
    if (!line) continue;
    const c = line.match(/^client\s*:\s*(.*)$/i); if (c) { out.clientSaid = c[1].trim(); continue; }
    const d = line.match(/^date\s*:\s*(.*)$/i); if (d) { out.dateSaid = d[1].trim(); continue; }
    const parts = line.split('|').map(p => p.trim());
    if (parts.length < 3 || !parts[0] || /^exercise/i.test(parts[0])) continue;
    const [said, setsS, repsS, weightS = '?', timeS = '-', distS = '-'] = parts;
    const reps = list(repsS).map(r => (r === '?' ? null : num(r)));
    const bw = /body|bw|none|no weight/i.test(weightS);
    const weights = bw ? [] : list(weightS).map(w => (w === '?' ? undefined : num(w)));
    const times = list(timeS).map(seconds), dists = list(distS).map(yards);
    let n = num(setsS);
    if (!n || n < 1) n = Math.max(reps.length, weights.length, times.length, dists.length, 1);
    n = Math.min(n, 20);
    const pick = (arr, i) => (arr.length ? arr[Math.min(i, arr.length - 1)] : null);
    const sets = Array.from({ length: n }, (_, i) => ({
      reps: pick(reps, i) ?? null,
      weight_lb: bw ? null : (pick(weights, i) === undefined ? undefined : pick(weights, i)),
      seconds: pick(times, i) ?? null,
      distance_yd: pick(dists, i) ?? null,
    }));
    out.entries.push({ said, sets });
  }
  return out;
}

// No AI: read the trainer's words directly, one exercise per sentence or comma-separated part.
export function roughParse(text, exercises, clients) {
  const out = { clientSaid: '', dateSaid: '', entries: [] };
  const t = String(text || '');
  const who = clients.find(c => new RegExp(`\\b${norm(c.name).split(' ')[0]}\\b`, 'i').test(norm(t)));
  if (who) out.clientSaid = who.name.split(' ')[0];
  const day = t.toLowerCase().match(/yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}/);
  out.dateSaid = day ? day[0] : 'today';
  const parts = t.split(/[.;\n]|,\s*(?=(?:and\s+)?(?:then\s+)?(?:\d+|one|two|three|four|five|six)?\s*(?:sets?\s+)?[a-z])|\bthen\b|\band then\b/i).map(s => s && s.trim()).filter(Boolean);
  for (const p of parts) {
    const ex = matchExercise(p.replace(/\b\d+(\.\d+)?\b|\b(sets?|reps?|steps?|lbs?|pounds?|seconds?|secs?|minutes?|yards?|at|of|x|with|for|she|he|they|did|bodyweight|body weight)\b/gi, ' '), exercises);
    let exByWords = ex, saidName = '', heard = '';
    if (!ex) {
      // Find a known lift's name inside the words; an unknown word right before it ("zercher squats") means a new lift.
      const np = ` ${norm(p)} `;
      let hit = null;
      for (const e of exercises) for (const a of [e.name, ...(e.aliases || [])]) {
        const na = norm(a); const i = na.length > 3 ? np.indexOf(` ${na} `) : -1;
        if (i >= 0 && (!hit || na.length > hit.na.length)) hit = { e, na, i };
      }
      if (!hit) continue;
      const before = np.slice(0, hit.i).trim().split(' ').pop() || '';
      const OK_BEFORE = /^(\d+|did|then|and|of|set|x|with|some|heavy|light|barbell|she|he|they|at|for|her|his|on|plus|also|the|a|did|session|finished|started|did|today|yesterday)?$/;
      if (OK_BEFORE.test(before) || clients.some(c => norm(c.name).split(' ').includes(before)) || exercises.some(e => [e.name, ...(e.aliases || [])].some(a => norm(a).split(' ').includes(before)))) { exByWords = hit.e; heard = hit.na; }
      else saidName = `${before} ${hit.na}`;
    }
    if (!exByWords && !saidName) continue;
    const s = p.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/g, w => String(WORD_NUMS[w]));
    const sets = num((s.match(/(\d+)\s*(?:sets?|rounds?)\b/) || s.match(/(\d+)\s*x\s*\d+/) || [])[1]);
    const reps = num((s.match(/(\d+)\s*(?:reps?|steps?|each|per side)\b/) || s.match(/\d+\s*x\s*(\d+)/) || s.match(/sets?\s+of\s+(\d+)(?!\d)(?!\s*(?:sec|min|yard|yd|meter|metre|m\b))/) || [])[1]);
    const lb = num((s.match(/(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?)\b/) || s.match(/\bat\s+(\d+(?:\.\d+)?)\b/) || s.match(/\b(?:the|with)\s+(\d+)s\b/) || [])[1]);
    const kg = num((s.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilos?)\b/) || [])[1]);
    const secs = (() => { const m = s.match(/(\d+)\s*(seconds?|secs?|minutes?|mins?)\b/); return m ? seconds(`${m[1]} ${m[2]}`) : null; })();
    const yd = (() => { const m = s.match(/(\d+)\s*(yards?|yds?|meters?|metres?|m)\b/); return m ? yards(`${m[1]} ${m[2]}`) : null; })();
    const bw = /body\s*weight|\bbw\b|no weight/.test(s);
    const weight = bw ? null : kg != null ? Math.round(kg * 2.2046) : lb != null ? lb : undefined;
    const n = Math.min(sets || 1, 20);
    out.entries.push({ said: saidName || heard || p.trim(), _exercise: exByWords || null, sets: Array.from({ length: n }, () => ({ reps: reps ?? null, weight_lb: weight, seconds: secs, distance_yd: yd })) });
  }
  return out;
}

// Every number the trainer actually said, tagged by what it was said as ("20 lbs" is a weight, "3 sets" a set count,
// "45 seconds" a time), with unit conversions. A number from the AI that the trainer never said in that role
// was made up, so it's dropped and the check screen asks for it instead.
const TAGS = [
  ['w', /^\s*(?:lbs?|pounds?|kg|kgs|kilos?)\b/], ['s', /^\s*(?:sets?|rounds?|times)\b|^\s*x\s*\d/], ['r', /^\s*(?:reps?|steps?|each|per side|a side)\b/],
  ['t', /^\s*(?:sec|secs|seconds?|min|mins|minutes?)\b/], ['d', /^\s*(?:yards?|yds?|meters?|metres?|m\b|miles?)/],
];
export function saidNumbers(text) {
  const t = String(text || '').toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty)\b/g, w => String(WORD_NUMS[w]));
  const by = { w: new Set(), s: new Set(), r: new Set(), t: new Set(), d: new Set(), n: new Set() };
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)(?::(\d{2}))?/g)) {
    const n = Number(m[1]), after = t.slice(m.index + m[0].length, m.index + m[0].length + 14), before = t.slice(Math.max(0, m.index - 4), m.index);
    if (m[2]) { by.t.add(n * 60 + Number(m[2])); continue; }
    let tag = (TAGS.find(([, re]) => re.test(after)) || ['n'])[0];
    if (tag === 'n' && /\bat\s$/.test(before)) tag = 'w';
    if (tag === 'n' && /^s\b/.test(after) && /(the|with|two)\s$/.test(t.slice(Math.max(0, m.index - 6), m.index))) tag = 'w';   // with the 25s
    if (tag === 'w') { [n, Math.round(n * 2.2046), Math.round(n * 2.2)].forEach(x => by.w.add(x)); }
    else if (tag === 't') { [n, n * 60].forEach(x => by.t.add(x)); }
    else if (tag === 'd') { [n, Math.round(n * 1.0936), Math.round(n * 1760)].forEach(x => by.d.add(x)); }
    else by[tag].add(n);
  }
  const has = (v, ...tags) => tags.some(k => by[k].has(Number(v)));
  const near = (v, ...tags) => tags.some(k => [...by[k]].some(x => Math.abs(x - Number(v)) <= 1.5));   // unit conversions round differently
  return {
    reps: v => has(v, 'r', 'n'),
    weight: v => has(v, 'w', 'n') || near(v, 'w'),
    seconds: v => has(v, 't', 'n'),
    distance: v => has(v, 'd', 'n') || near(v, 'd'),
  };
}
// The words around each exercise: from the end of the one before to the start of the one after.
export function segmentsFor(entries, text, part) {
  const low = String(text || '').toLowerCase();
  const at = entries.map(en => low.indexOf(String(en.said || '').toLowerCase()));
  const found = at.length && at.every(i => i >= 0) && at.every((v, i) => i === 0 || v > at[i - 1]);
  if (!found) return entries.map(() => (entries.length === 1 ? low : null));
  // After: from the name to the end of its clause. Before: what's left between the last clause and the name.
  const after = at.map((pos, i) => {
    const a = low.slice(pos, i === at.length - 1 ? low.length : at[i + 1]);
    const cut = a.search(/[.;]|,\s*(?:then|and|next|after that)\b/);
    return cut > 0 ? a.slice(0, cut) : a;
  });
  const before = at.map((pos, i) => low.slice(i === 0 ? 0 : at[i - 1] + after[i - 1].length, pos));
  if (part === 'after') return after;
  if (part === 'before') return before;
  return at.map((pos, i) => low.slice(i === 0 ? 0 : at[i - 1] + String(entries[i - 1].said).length, i === at.length - 1 ? low.length : at[i + 1]));
}

export function dropInvented(parsed, text) {
  const low = String(text || '').toLowerCase();
  const segs = segmentsFor(parsed.entries, low);
  parsed.entries.forEach((en, i) => {
    const ok = saidNumbers(segs[i] ?? low);
    en.sets.forEach(s => {
      if (s.reps != null && !ok.reps(s.reps)) s.reps = null;
      if (s.weight_lb != null && !ok.weight(s.weight_lb)) s.weight_lb = undefined;
      if (s.seconds != null && !ok.seconds(s.seconds)) s.seconds = null;
      if (s.distance_yd != null && !ok.distance(s.distance_yd)) s.distance_yd = null;
    });
  });
  return parsed;
}

// Turns parsed words into a workout draft for the check screen, with everything that needs a look flagged.
export function buildDraft(parsed, { clients, exercises, today, staffId, text }) {
  const candidates = matchClients(parsed.clientSaid, clients);
  const segs = text ? segmentsFor(parsed.entries, text) : [];
  const afters = text ? segmentsFor(parsed.entries, text, 'after') : [];
  const befores = text ? segmentsFor(parsed.entries, text, 'before') : [];
  const entries = parsed.entries.map((en, i) => {
    let ex = en._exercise || matchExercise(en.said, exercises);
    // What the trainer's own words around this exercise say, for anything the reader left out.
    const seg = segs[i] || '';
    const one = (str, re) => { const all = [...String(str || '').matchAll(re)]; return all.length === 1 ? all[0] : null; };
    const hint = re => (afters[i] != null ? one(afters[i], re) || ([...afters[i].matchAll(re)].length ? null : one(befores[i], re)) : one(seg, re));
    const dHint = hint(/(\d+(?:\.\d+)?)\s*(meters?|metres?|m\b|yards?|yds?)/g);
    const tHint = hint(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?)\b/g);
    const wHint = hint(/(?:\b(?:the|with)\s+(\d+)s\b)|(?:(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?)\b)/g);
    // Distance or time said ("500 meter row") but the lift found is a weighted one: prefer the machine or carry of that name.
    if (ex && ex.kind === 'weight' && (en.sets.some(s => s.distance_yd != null || s.seconds != null) || dHint || tHint)) {
      const sw = words(en.said);
      const alt = exercises.find(e => e.active !== false && (e.kind === 'distance' || e.kind === 'time') && [e.name, ...(e.aliases || [])].some(l => words(l).some(w => sw.some(x => w === x || w.startsWith(x)))));
      if (alt) ex = alt;
    }
    const kind = ex ? ex.kind : 'weight';
    if (dHint && (kind === 'distance' || !ex) && en.sets.every(s => s.distance_yd == null)) en.sets.forEach(s => { s.distance_yd = yards(`${dHint[1]} ${dHint[2]}`); });
    if (tHint && (kind === 'time' || kind === 'distance' || !ex) && en.sets.every(s => s.seconds == null) && !dHint) en.sets.forEach(s => { s.seconds = seconds(`${tHint[1]} ${tHint[2]}`); });
    if (wHint && kind !== 'bodyweight' && en.sets.every(s => s.weight_lb === undefined || s.weight_lb === null) && !/body\s*weight|\bbw\b/.test(seg)) en.sets.forEach(s => { s.weight_lb = Number(wHint[1] || wHint[2]); });
    const sets = en.sets.map((s, k) => ({
      set_no: k + 1,
      reps: s.reps ?? null,
      // Unknown weight on a weighted lift stays undefined so the check screen asks; bodyweight lifts carry none.
      weight_lb: kind === 'weight' ? (s.weight_lb === undefined ? undefined : s.weight_lb) : (s.weight_lb ?? null),
      seconds: s.seconds ?? null,
      distance_yd: s.distance_yd ?? null,
    }));
    return { sort: i, said: en.said, exercise_id: ex ? ex.id : null, sets };
  });
  return {
    client_id: candidates.length === 1 ? candidates[0].id : '',
    also_ids: text ? otherClientsMentioned(text, clients, candidates.length === 1 ? candidates[0].id : '').filter(id => !candidates.some(c => c.id === id)) : [],
    client_said: parsed.clientSaid || '',
    client_options: candidates.length > 1 ? candidates.map(c => c.id) : [],
    workout_date: resolveDate(parsed.dateSaid, today),
    staff_id: staffId || '',
    entries,
  };
}

// What still needs the trainer's eye before a workout can be saved. Empty list = ready.
export function workoutProblems(w, exercises) {
  const p = [];
  if (!w.client_id) p.push(w.client_options && w.client_options.length ? 'Pick which client this was.' : `Pick the client${w.client_said ? ` (heard “${w.client_said}”)` : ''}.`);
  if (!w.staff_id) p.push('Pick who trained them.');
  if (!w.workout_date) p.push('Add the date.');
  else if (w.today && w.workout_date > w.today) p.push('The date is in the future.');
  if (!w.entries.length) p.push('Add at least one exercise.');
  w.entries.forEach(en => {
    const ex = exercises.find(e => e.id === en.exercise_id);
    const label = ex ? ex.name : en.said ? `“${en.said}”` : 'An exercise';
    if (!ex) p.push(`${label}: pick it from the exercise list.`);
    if (!en.sets.length) p.push(`${label}: add at least one set.`);
    en.sets.forEach((s, i) => {
      const has = [s.reps, s.seconds, s.distance_yd].some(v => v != null && v !== '');
      if (!has) p.push(`${label}, set ${i + 1}: add the ${ex && ex.kind === 'time' ? 'time' : ex && ex.kind === 'distance' ? 'distance' : 'reps'}.`);
      if (ex && ex.kind === 'weight' && s.weight_lb === undefined) p.push(`${label}, set ${i + 1}: add the weight (or leave it as bodyweight).`);
    });
  });
  return p;
}

// One line per exercise for lists: "Seated cable row 3 × 12 @ 20 lb".
export function entrySummary(name, sets) {
  if (!sets.length) return name;
  const same = sets.every(s => s.reps === sets[0].reps && s.weight_lb === sets[0].weight_lb && s.seconds === sets[0].seconds && s.distance_yd === sets[0].distance_yd);
  const one = s => {
    const amount = s.reps != null ? `${s.reps}` : s.seconds != null ? `${s.seconds}s` : s.distance_yd != null ? `${s.distance_yd} yd` : '?';
    return s.weight_lb != null && s.weight_lb !== '' ? `${amount} @ ${s.weight_lb} lb` : amount;
  };
  return same ? `${name} ${sets.length} × ${one(sets[0])}` : `${name} ${sets.map(one).join(', ')}`;
}

// Pounds lifted: reps × weight, weighted sets only (bodyweight never counts).
export const poundsLifted = sets => sets.reduce((t, s) => t + (s.weight_lb != null && s.reps != null ? Number(s.weight_lb) * Number(s.reps) : 0), 0);
