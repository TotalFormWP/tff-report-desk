// TFF Report Desk server (Cloudflare Worker). It also serves the website from /public.
// Everything here runs only when a trainer presses a button — there is no background polling.
//
//   GET  /api/config     → public Supabase settings for the website
//   POST /api/generate   → writes the report text (AI, or built-in text as a fallback) for review
//   POST /api/send       → builds the PDF and emails it to the trainer
//   GET  /api/pdf?id=…   → downloads the PDF without emailing
//   POST /api/read-workout → turns a trainer's spoken/typed session summary into a workout draft to check
//
// Once a day a scheduled ping keeps the free Supabase project from pausing.

import { assembleReportData, buildReportHTML, reportFileName } from '../public/js/report.js';
import { validateRow, TESTS } from '../public/js/catalog.js';
import { writeReport, numberWarnings, FriendlyError, readWorkout } from './ai.js';
import { parseLines, roughParse, buildDraft, dropInvented, matchClients } from '../public/js/workouts.js';
import { renderPdf } from './pdf.js';
import { sendReportEmail } from './email.js';
import { getUser, sb, loadEvaluation } from './supabase.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

async function readBody(req) {
  try { return await req.json(); } catch { return {}; }
}

// Re-checks every saved result on the server, so nothing incomplete can reach a report.
function checkResults(results) {
  if (!results.length) throw new FriendlyError('Add at least one completed test before writing the report.');
  for (const r of results) {
    if (!TESTS[r.test_id]) throw new FriendlyError(`Unknown test "${r.test_id}". Remove it and try again.`);
    const problems = validateRow({ testId: r.test_id, values: r.vals, failed: r.failed, extra: r.extra });
    if (problems.length) throw new FriendlyError(`${TESTS[r.test_id].name}: ${problems[0]}. Fix it before writing the report.`);
  }
}

async function generate(env, token, id) {
  const loaded = await loadEvaluation(env, token, id);
  if (!loaded) throw new FriendlyError('That evaluation could not be found.', 404);
  checkResults(loaded.results);
  const data = assembleReportData(loaded);
  const { report, source, notice, aiDetail } = await writeReport(env, data);
  await sb(env, token, `evaluations?id=eq.${id}`, { method: 'PATCH', body: { report, status: 'review', error: null } });
  return json({ report, source, notice, aiDetail, warnings: numberWarnings(data, report) });
}

async function buildPdf(env, token, id) {
  const loaded = await loadEvaluation(env, token, id);
  if (!loaded) throw new FriendlyError('That evaluation could not be found.', 404);
  checkResults(loaded.results);
  const r = loaded.evaluation.report;
  if (!r || !r.tests || r.tests.length !== loaded.results.length || r.tests.some(p => !String(p).trim())) {
    throw new FriendlyError('The report text is missing or out of date. Press Write report first.');
  }
  const data = assembleReportData({ ...loaded, report: r });
  const pdf = await renderPdf(env, buildReportHTML(data));
  return { loaded, data, pdf };
}

async function logSend(env, token, evaluationId, ok, detail) {
  await sb(env, token, 'send_log', { method: 'POST', body: { evaluation_id: evaluationId, ok, detail: String(detail || '').slice(0, 500) } }).catch(() => {});
}

async function send(env, token, user, id) {
  let built;
  try {
    built = await buildPdf(env, token, id);
    const { loaded, data, pdf } = built;
    // To the staff member who ran it, with a copy to the shared TFF inbox (the login's email).
    // Without a verified domain (sending from resend.dev), Resend only delivers to the address the
    // Resend account was opened with, so everything goes to the shared TFF inbox.
    const noDomain = /@resend\.dev>?\s*$/i.test(env.EMAIL_FROM || '');
    const to = noDomain ? [user.email] : [...new Set([loaded.profile.email, user.email].filter(Boolean))];
    await sendReportEmail(env, {
      to, trainerName: loaded.profile.full_name, clientName: data.clientName, typeLabel: data.typeLabel,
      date: data.date, pdf, fileName: reportFileName(data.clientName),
    });
    await sb(env, token, `evaluations?id=eq.${id}`, {
      method: 'PATCH', body: { status: 'sent', sent_at: new Date().toISOString(), sent_to: to.join(', '), error: null },
    });
    await logSend(env, token, id, true, `Sent to ${to.join(', ')}`);
    return json({ ok: true, sentTo: to });
  } catch (e) {
    if (built) {
      const msg = e.publicMessage || 'Sending failed.';
      await sb(env, token, `evaluations?id=eq.${id}`, { method: 'PATCH', body: { status: 'failed', error: msg } }).catch(() => {});
      await logSend(env, token, id, false, msg);
    }
    throw e;
  }
}

// A session summary → a draft workout. The AI rewrites the words as simple lines; if that fails or
// finds nothing, the words are read directly. Nothing is saved here: the trainer checks it first.
async function readWorkoutDraft(env, token, body) {
  const text = String(body.text || '').trim();
  if (!text) throw new FriendlyError('Say or type what the client did first.');
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today || '') ? body.today : new Date().toISOString().slice(0, 10);
  const [clients, exercises] = await Promise.all([
    sb(env, token, 'clients?select=id,name&archived=eq.false'),
    sb(env, token, 'exercises?select=id,name,kind,aliases,active&active=eq.true'),
  ]);
  const lines = await readWorkout(env, text);
  let parsed = lines ? dropInvented(parseLines(lines), text) : null;
  let source = 'ai';
  if (!parsed || !parsed.entries.length) { parsed = roughParse(text, exercises, clients); source = 'built-in'; }
  else if (!matchClients(parsed.clientSaid, clients).length) parsed.clientSaid = roughParse(text, exercises, clients).clientSaid || parsed.clientSaid;
  const draft = buildDraft(parsed, { clients, exercises, today, staffId: body.staff_id || '', text });
  return json({ draft: { ...draft, said: text }, source, lines: body.debug ? lines : undefined });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    try {
      if (url.pathname === '/api/config') {
        return json({ supabaseUrl: env.SUPABASE_URL, supabaseAnonKey: env.SUPABASE_ANON_KEY });
      }
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const user = await getUser(env, token);
      if (!user) return json({ error: 'Please sign in again.' }, 401);

      if (req.method === 'POST' && url.pathname === '/api/generate') return await generate(env, token, (await readBody(req)).id);
      if (req.method === 'POST' && url.pathname === '/api/send') return await send(env, token, user, (await readBody(req)).id);
      if (req.method === 'POST' && url.pathname === '/api/read-workout') return await readWorkoutDraft(env, token, await readBody(req));
      if (req.method === 'GET' && url.pathname === '/api/pdf') {
        const { data, pdf } = await buildPdf(env, token, url.searchParams.get('id'));
        return new Response(pdf, {
          headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${reportFileName(data.clientName)}"` },
        });
      }
      return json({ error: 'Not found' }, 404);
    } catch (e) {
      console.error(e && e.stack || e);
      return json({ error: e.publicMessage || 'Something went wrong. Try again in a moment.' }, e.status || 500);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(fetch(`${env.SUPABASE_URL}/rest/v1/keepalive?select=id&limit=1`, {
      headers: { apikey: env.SUPABASE_ANON_KEY },
    }));
  },
};
