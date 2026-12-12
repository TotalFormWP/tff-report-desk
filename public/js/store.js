// Data access for the trainer site. Two versions with the same functions:
//   • liveStore — Supabase (logins, saved history, privacy rules) plus the server for AI/PDF/email.
//   • demoStore — everything in this browser tab, for trying the site. Nothing is saved or emailed.

import { assembleReportData, buildReportHTML } from './report.js';
import { fallbackReport } from './fallback.js';
import { numberWarnings } from './checks.js';
import { roughParse, buildDraft } from './workouts.js';

const must = ({ data, error }) => { if (error) throw new Error(friendlyDbError(error.message)); return data; };

function friendlyDbError(msg) {
  if (/vals_complete/.test(msg)) return 'A result has a blank value. Fill in every box (both sides for right/left tests) or skip the test.';
  if (/one_result_per_test/.test(msg)) return 'That test is already recorded on this evaluation.';
  if (/exercises_name_unique/.test(msg)) return 'That exercise is already on the list.';
  if (/set_has_a_number/.test(msg)) return 'Every set needs reps, a time or a distance.';
  if (/JWT|expired/i.test(msg)) return 'Your sign-in expired. Please sign in again.';
  return msg || 'Database error';
}

export function liveStore(sb, getSession) {
  const api = async (path, { method = 'GET', body } = {}) => {
    const r = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${getSession().access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (path.startsWith('/api/pdf') && r.ok) return r.blob();
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
    return data;
  };

  return {
    demo: false,
    async staff() { return must(await sb.from('staff').select('*').order('full_name')); },
    async saveStaff(p) {
      const row = { full_name: p.full_name, credential: p.credential, email: p.email, active: p.active !== false };
      if (p.id) return must(await sb.from('staff').update(row).eq('id', p.id).select().single());
      return must(await sb.from('staff').insert(row).select().single());
    },
    async clients() { return must(await sb.from('clients').select('*').eq('archived', false).order('name')); },
    async archivedClients() { return must(await sb.from('clients').select('*').eq('archived', true).order('name')); },
    async setArchived(id, archived) { return must(await sb.from('clients').update({ archived }).eq('id', id).select().single()); },
    async client(id) { return must(await sb.from('clients').select('*').eq('id', id).single()); },
    async saveClient(c) {
      const row = { ...c }; delete row.created_at;
      if (row.id) return must(await sb.from('clients').update(row).eq('id', row.id).select().single());
      delete row.id; return must(await sb.from('clients').insert(row).select().single());
    },
    async evaluations() {
      return must(await sb.from('evaluations').select('id,eval_date,eval_type,status,error,sent_at,staff_id,client:clients(id,name)').order('eval_date', { ascending: false }).limit(300));
    },
    async clientEvaluations(clientId) {
      return must(await sb.from('evaluations').select('*,results(*)').eq('client_id', clientId).order('eval_date', { ascending: true }));
    },
    async evaluation(id) { return must(await sb.from('evaluations').select('*,client:clients(*),results(*)').eq('id', id).single()); },
    async saveEvaluation(ev, results) {
      const row = { ...ev }; delete row.client; delete row.results; delete row.created_at; delete row.updated_at;
      let saved;
      if (row.id) saved = must(await sb.from('evaluations').update(row).eq('id', row.id).select().single());
      else { delete row.id; saved = must(await sb.from('evaluations').insert(row).select().single()); }
      // Replace the results with the current set (deleted tests disappear; renumbered by sort).
      must(await sb.from('results').delete().eq('evaluation_id', saved.id));
      if (results.length) must(await sb.from('results').insert(results.map(r => ({ ...r, evaluation_id: saved.id }))));
      return saved;
    },
    async saveReport(id, report) { must(await sb.from('evaluations').update({ report, status: 'review' }).eq('id', id)); },
    async markDownloaded(id) { must(await sb.from('evaluations').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', id)); },
    async deleteEvaluation(id) { must(await sb.from('evaluations').delete().eq('id', id)); },
    // Training hub
    async exercises() { return must(await sb.from('exercises').select('*').order('name')); },
    async saveExercise(e) {
      const row = { name: e.name, kind: e.kind, aliases: e.aliases || [], active: e.active !== false };
      if (e.id) return must(await sb.from('exercises').update(row).eq('id', e.id).select().single());
      return must(await sb.from('exercises').insert(row).select().single());
    },
    async workoutIndex() { return must(await sb.from('workouts').select('id,client_id,staff_id,workout_date').order('workout_date', { ascending: false }).limit(5000)); },
    async clientWorkouts(clientId) {
      return must(await sb.from('workouts').select('*,sets:workout_sets(*)').eq('client_id', clientId).order('workout_date', { ascending: false }));
    },
    async workout(id) { return must(await sb.from('workouts').select('*,sets:workout_sets(*)').eq('id', id).single()); },
    async saveWorkout(w, sets) {
      const row = { client_id: w.client_id, staff_id: w.staff_id, workout_date: w.workout_date, notes: w.notes || '', said: w.said || '' };
      const saved = w.id ? must(await sb.from('workouts').update(row).eq('id', w.id).select().single())
        : must(await sb.from('workouts').insert(row).select().single());
      must(await sb.from('workout_sets').delete().eq('workout_id', saved.id));
      if (sets.length) must(await sb.from('workout_sets').insert(sets.map(x => ({ ...x, workout_id: saved.id }))));
      return saved;
    },
    async deleteWorkout(id) { must(await sb.from('workouts').delete().eq('id', id)); },
    readWorkout: (text, staff_id, today) => api('/api/read-workout', { method: 'POST', body: { text, staff_id, today } }),
    generate: id => api('/api/generate', { method: 'POST', body: { id } }),
    send: id => api('/api/send', { method: 'POST', body: { id } }),
    pdf: id => api(`/api/pdf?id=${id}`),
  };
}

// ── Demo: same behaviour, held in memory ─────────────────────────────────────
export function demoStore() {
  const S = { staff: [], clients: [], evaluations: [], results: [], exercises: [], workouts: [], sets: [] };
  let setSeq = 1;
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
  const today = new Date().toISOString().slice(0, 10);
  const withResults = e => ({ ...e, results: S.results.filter(r => r.evaluation_id === e.id) });
  const load = evId => {
    const e = S.evaluations.find(x => x.id === evId);
    const client = S.clients.find(c => c.id === e.client_id);
    const base = e.baseline_id ? withResults(S.evaluations.find(x => x.id === e.baseline_id)) : null;
    const staff = S.staff.find(x => x.id === e.staff_id) || {};
    return { evaluation: e, client, results: S.results.filter(r => r.evaluation_id === evId), baseline: base ? { evaluation: base, results: base.results } : null, profile: staff };
  };

  return {
    demo: true,
    async staff() { return [...S.staff].sort((a, b) => a.full_name.localeCompare(b.full_name)); },
    async saveStaff(p) {
      if (p.id) { Object.assign(S.staff.find(x => x.id === p.id), p); return S.staff.find(x => x.id === p.id); }
      const row = { active: true, ...p, id: id() }; S.staff.push(row); return row;
    },
    async clients() { return S.clients.filter(c => !c.archived).sort((a, b) => a.name.localeCompare(b.name)); },
    async archivedClients() { return S.clients.filter(c => c.archived).sort((a, b) => a.name.localeCompare(b.name)); },
    async setArchived(cid, archived) { const c = S.clients.find(x => x.id === cid); c.archived = archived; return c; },
    async client(cid) { return S.clients.find(c => c.id === cid); },
    async saveClient(c) {
      if (c.id) { Object.assign(S.clients.find(x => x.id === c.id), c); return S.clients.find(x => x.id === c.id); }
      const row = { ...c, id: id(), archived: false }; S.clients.push(row); return row;
    },
    async evaluations() {
      return S.evaluations.map(e => ({ ...e, client: S.clients.find(c => c.id === e.client_id) }))
        .sort((a, b) => b.eval_date.localeCompare(a.eval_date));
    },
    async clientEvaluations(cid) { return S.evaluations.filter(e => e.client_id === cid).map(withResults).sort((a, b) => a.eval_date.localeCompare(b.eval_date)); },
    async evaluation(eid) { const e = S.evaluations.find(x => x.id === eid); return { ...withResults(e), client: S.clients.find(c => c.id === e.client_id) }; },
    async saveEvaluation(ev, results) {
      let e = ev.id && S.evaluations.find(x => x.id === ev.id);
      if (e) Object.assign(e, ev); else { if (!ev.staff_id) throw new Error('Pick who’s testing.');
      e = { status: 'draft', report: null, ...ev, id: id() }; S.evaluations.push(e); }
      S.results = S.results.filter(r => r.evaluation_id !== e.id).concat(results.map(r => ({ ...r, id: id(), evaluation_id: e.id })));
      return e;
    },
    async saveReport(eid, report) { Object.assign(S.evaluations.find(x => x.id === eid), { report, status: 'review' }); },
    async markDownloaded(eid) { Object.assign(S.evaluations.find(x => x.id === eid), { status: 'sent', sent_at: new Date().toISOString(), error: null }); },
    async deleteEvaluation(eid) { S.evaluations = S.evaluations.filter(x => x.id !== eid); S.results = S.results.filter(r => r.evaluation_id !== eid); },
    async exercises() { return [...S.exercises].sort((a, b) => a.name.localeCompare(b.name)); },
    async saveExercise(e) {
      if (S.exercises.some(x => x.id !== e.id && x.name.toLowerCase() === e.name.toLowerCase())) throw new Error('That exercise is already on the list.');
      if (e.id) { Object.assign(S.exercises.find(x => x.id === e.id), e); return S.exercises.find(x => x.id === e.id); }
      const row = { active: true, aliases: [], ...e, id: id() }; S.exercises.push(row); return row;
    },
    async workoutIndex() { return S.workouts.map(w => ({ id: w.id, client_id: w.client_id, staff_id: w.staff_id, workout_date: w.workout_date })).sort((a, b) => b.workout_date.localeCompare(a.workout_date)); },
    async clientWorkouts(cid) { return S.workouts.filter(w => w.client_id === cid).map(w => ({ ...w, sets: S.sets.filter(x => x.workout_id === w.id) })).sort((a, b) => b.workout_date.localeCompare(a.workout_date)); },
    async workout(wid) { const w = S.workouts.find(x => x.id === wid); return { ...w, sets: S.sets.filter(x => x.workout_id === wid) }; },
    async saveWorkout(w, sets) {
      let row = w.id && S.workouts.find(x => x.id === w.id);
      const data = { client_id: w.client_id, staff_id: w.staff_id, workout_date: w.workout_date, notes: w.notes || '', said: w.said || '' };
      if (row) Object.assign(row, data); else { row = { ...data, id: id() }; S.workouts.push(row); }
      S.sets = S.sets.filter(x => x.workout_id !== row.id).concat(sets.map(x => ({ ...x, id: setSeq++, workout_id: row.id })));
      return row;
    },
    async deleteWorkout(wid) { S.workouts = S.workouts.filter(x => x.id !== wid); S.sets = S.sets.filter(x => x.workout_id !== wid); },
    async readWorkout(text, staff_id, today) {
      const clients = S.clients.filter(c => !c.archived);
      const draft = buildDraft(roughParse(text, S.exercises, clients), { clients, exercises: S.exercises, today, staffId: staff_id, text });
      return { draft: { ...draft, said: text }, source: 'built-in', notice: 'Demo mode reads the words with the built-in reader. On the live site the free AI reads them.' };
    },
    async generate(eid) {
      const data = assembleReportData(load(eid));
      const report = fallbackReport(data);
      Object.assign(S.evaluations.find(x => x.id === eid), { report, status: 'review' });
      return { report, source: 'built-in', notice: 'Demo mode uses the built-in text. On the live site the free AI writes fresh paragraphs.', warnings: numberWarnings(data, report) };
    },
    async send(eid) {
      Object.assign(S.evaluations.find(x => x.id === eid), { status: 'sent', sent_at: new Date().toISOString(), error: null });
      const e = S.evaluations.find(x => x.id === eid);
      return { ok: true, sentTo: [(S.staff.find(x => x.id === e.staff_id) || {}).email], demo: true };
    },
    async pdf(eid) {
      const loaded = load(eid);
      const html = buildReportHTML(assembleReportData({ ...loaded, report: loaded.evaluation.report || {} }));
      return new Blob([html], { type: 'text/html' });
    },
    today,
  };
}
