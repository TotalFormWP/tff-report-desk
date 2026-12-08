// Data access for the trainer site. Two versions with the same functions:
//   • liveStore — Supabase (logins, saved history, privacy rules) plus the server for AI/PDF/email.
//   • demoStore — everything in this browser tab, for trying the site. Nothing is saved or emailed.

import { assembleReportData, buildReportHTML } from './report.js';
import { fallbackReport } from './fallback.js';
import { numberWarnings } from './checks.js';

const must = ({ data, error }) => { if (error) throw new Error(friendlyDbError(error.message)); return data; };

function friendlyDbError(msg) {
  if (/consent/i.test(msg)) return 'Record the parent or guardian consent on the client’s profile before evaluating a client under 18.';
  if (/vals_complete/.test(msg)) return 'A result has a blank value. Fill in every box (both sides for right/left tests) or skip the test.';
  if (/one_result_per_test/.test(msg)) return 'That test is already recorded on this evaluation.';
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
    async deleteEvaluation(id) { must(await sb.from('evaluations').delete().eq('id', id)); },
    generate: id => api('/api/generate', { method: 'POST', body: { id } }),
    send: id => api('/api/send', { method: 'POST', body: { id } }),
    pdf: id => api(`/api/pdf?id=${id}`),
  };
}

// ── Demo: same behaviour, held in memory ─────────────────────────────────────
export function demoStore() {
  const S = { staff: [], clients: [], evaluations: [], results: [] };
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
  const minorCheck = e => {
    const c = S.clients.find(x => x.id === e.client_id);
    const [y, m, d] = c.dob.split('-').map(Number);
    const adult = `${y + 18}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (e.eval_date < adult && !c.guardian_consent_at) throw new Error('Record the parent or guardian consent on the client’s profile before evaluating a client under 18.');
  };

  return {
    demo: true,
    async staff() { return [...S.staff].sort((a, b) => a.full_name.localeCompare(b.full_name)); },
    async saveStaff(p) {
      if (p.id) { Object.assign(S.staff.find(x => x.id === p.id), p); return S.staff.find(x => x.id === p.id); }
      const row = { active: true, ...p, id: id() }; S.staff.push(row); return row;
    },
    async clients() { return [...S.clients].sort((a, b) => a.name.localeCompare(b.name)); },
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
      minorCheck(ev);
      let e = ev.id && S.evaluations.find(x => x.id === ev.id);
      if (e) Object.assign(e, ev); else { if (!ev.staff_id) throw new Error('Pick who’s testing.');
      e = { status: 'draft', report: null, ...ev, id: id() }; S.evaluations.push(e); }
      S.results = S.results.filter(r => r.evaluation_id !== e.id).concat(results.map(r => ({ ...r, id: id(), evaluation_id: e.id })));
      return e;
    },
    async saveReport(eid, report) { Object.assign(S.evaluations.find(x => x.id === eid), { report, status: 'review' }); },
    async deleteEvaluation(eid) { S.evaluations = S.evaluations.filter(x => x.id !== eid); S.results = S.results.filter(r => r.evaluation_id !== eid); },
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
