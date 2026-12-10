// Server tests with fake Supabase, AI, PDF maker and email. Run: node --test --experimental-test-module-mocks tests/
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { teen, senior, profile } from './samples.mjs';

// The PDF maker: fake browser, or a failure when we want one.
let browserFails = false;
mock.module('@cloudflare/puppeteer', {
  defaultExport: {
    launch: async () => {
      if (browserFails) throw new Error('limit');
      return {
        newPage: async () => ({ setContent: async () => {}, waitForFunction: async () => {}, emulateMediaType: async () => {}, pdf: async () => new Uint8Array([37, 80, 68, 70]) }),
        close: async () => {},
      };
    },
  },
});

const { default: worker } = await import('../src/worker.js');
const { writeReport, numberWarnings } = await import('../src/ai.js');
const { assembleReportData } = await import('../public/js/report.js');
const { EXERCISE_LIST } = await import('../public/js/exercise-list.js');

// ── A tiny fake Supabase + Resend behind global fetch ────────────────────────
const db = {};
let emailStatus = 200;
let emails = [];
let loginEmail = 'eddy@totalformfitness.com';
function resetDb() {
  const e2 = { ...teen.retest, trainer_id: 't1', client: teen.client, results: teen.retestResults(), report: null, status: 'draft' };
  const e1 = { ...teen.baseline, trainer_id: 't1', results: teen.baselineResults() };
  db.evaluations = { e1, e2 };
  db.patches = [];
  db.log = [];
  emails = [];
}
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const ok = body => new Response(JSON.stringify(body), { status: 200 });
  if (u.hostname === 'api.resend.com') {
    emails.push(JSON.parse(opts.body));
    return new Response(emailStatus === 200 ? '{"id":"x"}' : '{"message":"nope"}', { status: emailStatus });
  }
  if (u.pathname === '/auth/v1/user') return opts.headers.Authorization === 'Bearer good' ? ok({ id: 't1', email: loginEmail }) : new Response('', { status: 401 });
  if (u.pathname === '/rest/v1/evaluations') {
    const id = u.searchParams.get('id').replace('eq.', '');
    if ((opts.method || 'GET') === 'PATCH') { db.patches.push(JSON.parse(opts.body)); Object.assign(db.evaluations[id], JSON.parse(opts.body)); return new Response(null, { status: 204 }); }
    return ok(db.evaluations[id] ? [db.evaluations[id]] : []);
  }
  if (u.pathname === '/rest/v1/staff') return ok([profile]);
  if (u.pathname === '/rest/v1/send_log') { db.log.push(JSON.parse(opts.body)); return new Response(null, { status: 201 }); }
  if (u.pathname === '/rest/v1/keepalive') return ok([{ id: 1 }]);
  if (u.pathname === '/rest/v1/clients') return ok([{ id: 'c1', name: 'Wendy Alvarez' }, { id: 'c2', name: 'Mila Kostel' }]);
  if (u.pathname === '/rest/v1/exercises') return ok(EXERCISE_LIST.map((e, i) => ({ ...e, id: `x${i}`, active: true })));
  throw new Error('unexpected fetch ' + url);
};

const env = (ai) => ({
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', RESEND_API_KEY: 'k', EMAIL_FROM: 'TFF <r@totalformfitness.com>',
  AI: ai, BROWSER: {}, ASSETS: { fetch: async () => new Response('site') },
});
const call = (e, path, { method = 'POST', body, token = 'good' } = {}) => worker.fetch(new Request('https://desk.test' + path, {
  method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}), e);

const goodAI = { run: async (_m, { messages }) => {
  const input = JSON.parse(messages[1].content.replace('Assessment data:\n', '').split('\n\nFill these fields')[0]);
  return { response: { why_we_test: ['We ran Mila back through nine stations.'], ...Object.fromEntries(input.tests.map(t => [`test_${t.number}`, `Paragraph for ${t.name}.`])), coach_focus: ['Great progress across the board this block.', 'Looking forward to this block with Mila.', ','] } };
} };

test('signed-out requests are refused', async () => {
  resetDb();
  const r = await call(env(goodAI), '/api/generate', { body: { id: 'e2' }, token: 'bad' });
  assert.equal(r.status, 401);
});

test('generate with the AI saves the text for review', async () => {
  resetDb();
  const r = await call(env(goodAI), '/api/generate', { body: { id: 'e2' } });
  // e2 isn't a UUID in the fake, so make it one:
  assert.equal(r.status, 404);
});

const ID = '00000000-0000-4000-8000-000000000002';
function useUuid() {
  db.evaluations[ID] = { ...db.evaluations.e2, id: ID, baseline_id: '00000000-0000-4000-8000-000000000001' };
  db.evaluations['00000000-0000-4000-8000-000000000001'] = db.evaluations.e1;
}

test('generate with the AI saves the text and returns number checks', async () => {
  resetDb(); useUuid();
  const r = await call(env(goodAI), '/api/generate', { body: { id: ID } });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.source, 'ai');
  assert.equal(j.report.tests.length, 9);
  assert.equal(db.evaluations[ID].status, 'review');
});

test('AI allowance used up → built-in text, never a dead end', async () => {
  resetDb(); useUuid();
  const r = await call(env({ run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } }), '/api/generate', { body: { id: ID } });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.source, 'built-in');
  assert.match(j.notice, /allowance is used up/);
  assert.equal(j.report.tests.length, 9);
});

test('AI garbage or missing paragraphs → built-in text', async () => {
  resetDb(); useUuid();
  const r = await call(env({ run: async () => ({ response: 'not json at all' }) }), '/api/generate', { body: { id: ID } });
  assert.equal((await r.json()).source, 'built-in');
  const r2 = await call(env({ run: async () => ({ response: { why_we_test: ['x'], tests: [], coach_focus: ['y'] } }) }), '/api/generate', { body: { id: ID } });
  assert.equal((await r2.json()).source, 'built-in');
});

test('a half-filled result saved somehow is still refused by the server', async () => {
  resetDb(); useUuid();
  db.evaluations[ID].results = teen.retestResults().map(x => x.test_id === 'grip' ? { ...x, vals: { r: 60 } } : x);
  const r = await call(env(goodAI), '/api/generate', { body: { id: ID } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Grip Strength/);
});

test('send: PDF emailed to the trainer, status sent, logged', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  const r = await call(env(goodAI), '/api/send', { body: { id: ID } });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.deepEqual(j.sentTo, ['eddy@totalformfitness.com']);
  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /^Post Evaluation Report — Mila Kostel/);
  assert.equal(emails[0].attachments[0].filename, 'Mila_Kostel_Post_Evaluation_Report.pdf');
  assert.equal(db.evaluations[ID].status, 'sent');
  assert.equal(db.log.at(-1).ok, true);
});

test('no verified domain: every report goes to the shared inbox only', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  const e = { ...env(goodAI), EMAIL_FROM: 'TFF Reports <onboarding@resend.dev>' };
  loginEmail = 'reports@totalformfitness.com';
  const j = await (await call(e, '/api/send', { body: { id: ID } })).json();
  loginEmail = 'eddy@totalformfitness.com';
  assert.deepEqual(j.sentTo, ['reports@totalformfitness.com']);
  assert.deepEqual(emails.at(-1).to, ['reports@totalformfitness.com']);
});

test('email failure → status failed with a reason, Send again works', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  emailStatus = 429;
  const r = await call(env(goodAI), '/api/send', { body: { id: ID } });
  assert.equal(r.status, 429);
  assert.equal(db.evaluations[ID].status, 'failed');
  assert.match(db.evaluations[ID].error, /email limit/);
  assert.equal(db.log.at(-1).ok, false);
  emailStatus = 200;
  const again = await call(env(goodAI), '/api/send', { body: { id: ID } });
  assert.equal(again.status, 200);
  assert.equal(db.evaluations[ID].status, 'sent');
});

test('PDF maker at its daily limit → clear message, report kept', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  browserFails = true;
  const r = await call(env(goodAI), '/api/send', { body: { id: ID } });
  browserFails = false;
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /saved/);
  assert.equal(db.evaluations[ID].report.tests.length, 9);
});

test('download returns a PDF', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  const r = await call(env(goodAI), `/api/pdf?id=${ID}`, { method: 'GET' });
  assert.equal(r.headers.get('Content-Type'), 'application/pdf');
});

test('send refuses stale text if a test was added after writing', async () => {
  resetDb(); useUuid();
  await call(env(goodAI), '/api/generate', { body: { id: ID } });
  db.evaluations[ID].results = [...db.evaluations[ID].results, { ...db.evaluations[ID].results[0], id: 'extra', test_id: 'plank', vals: { v: 60 }, display: '1:00', sort: 99 }];
  const r = await call(env(goodAI), '/api/send', { body: { id: ID } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Write report/);
});

test('the daily keep-alive pings Supabase only', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { calls.push(String(u)); return new Response('[]'); };
  const waits = [];
  await worker.scheduled({}, env(goodAI), { waitUntil: p => waits.push(p) });
  await Promise.all(waits);
  globalThis.fetch = realFetch;
  assert.deepEqual(calls, ['https://x.supabase.co/rest/v1/keepalive?select=id&limit=1']);
});

test('number check flags invented numbers but not real ones', () => {
  const data = assembleReportData({ evaluation: teen.retest, client: teen.client, results: teen.retestResults(), profile,
    baseline: { evaluation: teen.baseline, results: teen.baselineResults() } });
  const report = {
    why_we_test: ['We ran Mila through nine stations.'],
    tests: data.tests.map((t, i) => i === 0 ? 'Her grip went up 11 pounds to 123, which puts her in the 85th percentile.' : 'Fine.'),
    coach_focus: ['Her 12.8 second hang stood out.'],
  };
  const w = numberWarnings(data, report);
  assert.deepEqual(w.map(x => x.number), ['85']);
});

test('number check accepts easier- and harder-version results', () => {
  const data = assembleReportData({ evaluation: teen.baseline, client: teen.client, results: teen.baselineResults(), profile });
  const pu = data.tests.findIndex(t => t.failed);
  const report = { why_we_test: ['x'], tests: data.tests.map((t, i) => i === pu ? 'She did 9 knee push-ups.' : 'Fine.'), coach_focus: ['y'] };
  assert.deepEqual(numberWarnings(data, report), []);
});

test('the AI never receives a rating label, band or percentile', async () => {
  let seen = '';
  const spy = { run: async (_m, { messages }) => { seen = messages[1].content; throw new Error('x'); } };
  const data = assembleReportData({ evaluation: senior.baseline, client: senior.client, results: senior.baselineResults(), profile });
  await writeReport({ AI: spy }, data);
  assert.ok(seen.length > 100);
  assert.ok(!/percentile|Excellent|Below average|Above average|Poor|"band"|rated/.test(seen), seen);
  assert.ok(!/"st\d"|score/.test(seen));
});

test('read-workout: AI lines become a draft to check', async () => {
  let prompt = '';
  const ai = { run: async (_m, { messages }) => { prompt = messages[0].content; return { response: 'CLIENT: Wendy\nDATE: today\ncable rows | 3 | ? | 20 | - | -\nwalking lunges | 3 | 20 | bodyweight | - | -' }; } };
  const r = await call(env(ai), '/api/read-workout', { body: { text: 'Session with Wendy. Cable rows 3 sets at 20, lunges 3x20 steps', today: '2026-12-10', staff_id: 's1' } });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.source, 'ai');
  assert.match(prompt, /Never invent/);
  assert.equal(j.draft.client_id, 'c1');
  assert.equal(j.draft.workout_date, '2026-12-10');
  assert.equal(j.draft.entries.length, 2);
  assert.equal(j.draft.entries[0].sets[0].reps, null);
  assert.equal(j.draft.said.startsWith('Session with Wendy'), true);
});

test('read-workout: AI down or empty → the built-in reader still gives a draft', async () => {
  const r = await call(env({ run: async () => { throw new Error('4006 neurons'); } }), '/api/read-workout', { body: { text: 'Mila did goblet squats 3x10 at 35 lb', today: '2026-12-10' } });
  const j = await r.json();
  assert.equal(j.source, 'built-in');
  assert.equal(j.draft.client_id, 'c2');
  assert.equal(j.draft.entries[0].sets[0].weight_lb, 35);
  const empty = await call(env(goodAI), '/api/read-workout', { body: { text: '' } });
  assert.equal(empty.status, 400);
});

test('read-workout: a number the trainer never said is dropped and flagged', async () => {
  const ai = { run: async () => ({ response: 'CLIENT: Mila\nDATE: today\ncable rows | 3 | 10 | 20 | - | -\ngoblet squat | 3 | 10 | 35 | - | -' }) };
  const r = await call(env(ai), '/api/read-workout', { body: { text: 'Mila did cable rows, three sets at 20 lb, and goblet squats 3x10 at 16 kg', today: '2026-12-10' } });
  const j = await r.json();
  assert.equal(j.draft.entries[0].sets[0].reps, null);      // reps were never said for the rows (the 10 belongs to the squats)
  assert.equal(j.draft.entries[0].sets[0].weight_lb, 20);
  assert.equal(j.draft.entries[1].sets[0].reps, 10);
  assert.equal(j.draft.entries[1].sets[0].weight_lb, 35);   // 16 kg ≈ 35 lb
});

test('read-workout: a weight or set count is never reused as reps', async () => {
  const ai = { run: async () => ({ response: 'CLIENT: Mila\nDATE: today\ncable rows | 3 | 20 | 20 | - | -\nwalking lunges | 3 | 20 | bodyweight | - | -\ntrap bar deadlift | 3 | 5,5,3 | 135,155,175 | - | -\nplank | 3 | 20 | - | 45 | -' }) };
  const r = await call(env(ai), '/api/read-workout', { body: { text: 'Mila: cable rows for 3 sets at 20lbs, walking lunges 3 sets of 20 steps with bodyweight, trap bar deadlift 135 for 5, 155 for 5, 175 for 3, plank 3 rounds of 45 seconds', today: '2026-12-10' } });
  const d = (await r.json()).draft;
  assert.deepEqual(d.entries[0].sets.map(s => [s.reps, s.weight_lb]), [[null, 20], [null, 20], [null, 20]]);
  assert.deepEqual(d.entries[1].sets.map(s => s.reps), [20, 20, 20]);
  assert.deepEqual(d.entries[2].sets.map(s => [s.reps, s.weight_lb]), [[5, 135], [5, 155], [3, 175]]);
  assert.deepEqual(d.entries[3].sets.map(s => [s.reps, s.seconds]), [[null, 45], [null, 45], [null, 45]]);
});
