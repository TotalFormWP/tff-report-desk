// TFF Report Desk — the trainer website. One shared TFF login; each evaluation records who tested.
import {
  TESTS, SPORTS, GROUPS, HEALTH_FLAGS, SKIP_REASONS, STATIONS, STATION_SCORES, SETTINGS,
  groupFor, ageOn, addonOptions, coreFor, battery, minutesFor, rate, parseField, displayResult,
  flaggedOut, flagReason, pronounsFor, validateRow, versionSpec, displayExtra, rowChange, standardsFor, printsComparison, percentileText,
} from './catalog.js';
import { assembleReportData, buildReportHTML, esc, longDate, reportFileName } from './report.js';
import { numberWarnings } from './checks.js';
import { liveStore, demoStore } from './store.js';
import { workoutProblems, entrySummary, norm } from './workouts.js';
import { EXERCISE_LIST } from './exercise-list.js';

const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const STATUS = { draft: 'Draft', review: 'Ready to download', sent: 'Downloaded', failed: 'Ready to download' };
const SPORT_OPTS = Object.entries(SPORTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
const DEMO = new URLSearchParams(location.search).has('demo');
const EXERCISES = EXERCISE_LIST.map(e => e.name);

let store = null, sb = null, session = null, staffList = null;
const LAST_STAFF = 'tff-last-staff';
const staffById = id => (staffList || []).find(s => s.id === id) || {};

// ── Shell ────────────────────────────────────────────────────────────────────
function shell(active, inner) {
  const nav = [['#/', 'Dashboard'], ['#/clients', 'Clients'], ['#/evals', 'Evaluations'], ['#/exercises', 'Exercises'], ['#/standards', 'Standards'], ['#/staff', 'Staff']]
    .map(([href, text]) => `<a href="${href}"${active === href ? ' aria-current="page"' : ''}>${text}</a>`).join('');
  app.innerHTML = `
    ${store.demo ? '<div class="demo-bar">Demo mode · nothing is saved or emailed · <a href="./" style="color:#fff">leave demo</a></div>' : ''}
    <header class="top"><div class="top-in">
      <a class="brand" href="#/"><img src="logo.jpg" alt=""><span>TFF <b>Report</b> Desk</span></a>
      <nav class="nav" aria-label="Main">${nav}${store.demo ? '' : '<button type="button" id="signout">Sign out</button>'}</nav>
    </div></header>
    <main id="main" tabindex="-1">${inner}</main>`;
  const so = $('#signout'); if (so) so.onclick = async () => { await sb.auth.signOut(); location.hash = '#/'; };
}
const errBox = e => `<div class="msg err" role="alert">${esc(e && e.message || e)}</div>`;

// ── Boot and routing ─────────────────────────────────────────────────────────
async function boot() {
  if (DEMO) { store = demoStore(); await seedDemo(); window.addEventListener('hashchange', route); return route(); }
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    const cfg = await fetch('/api/config').then(r => r.json());
    if (!cfg.supabaseUrl || /FILL-IN/.test(cfg.supabaseUrl)) throw new Error('not set up');
    sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  } catch {
    app.innerHTML = `<main><h1>Report Desk</h1><p class="sub">The site isn’t connected to its database yet (see SETUP.md).</p><a class="btn primary" href="?demo#/">Try the demo</a></main>`;
    return;
  }
  store = liveStore(sb, () => session);
  session = (await sb.auth.getSession()).data.session;
  sb.auth.onAuthStateChange((_e, s) => { const changed = !!s !== !!session; session = s; if (changed) { staffList = null; route(); } });
  window.addEventListener('hashchange', route);
  route();
}

async function route() {
  if (!store.demo && !session) return viewSignIn();
  if (!staffList) { try { staffList = await store.staff(); } catch (e) { app.innerHTML = `<main>${errBox(e)}</main>`; return; } }
  const h = location.hash || '#/';
  const m = h.match(/^#\/(\w+)(?:\/([\w-]+))?(?:\/([\w-]+))?/) || [];
  try {
    if (!staffList.some(s => s.active) && m[1] !== 'staff') return viewStaff(true);
    if (h === '#/' || h === '#') return await viewDashboard();
    if (m[1] === 'evals') return await viewList();
    if (m[1] === 'log') return await viewWorkout({ fromDraft: true });
    if (m[1] === 'workout' && m[2] === 'new') return await viewWorkout({ clientId: m[3] });
    if (m[1] === 'workout') return await viewWorkout({ id: m[2] });
    if (m[1] === 'exercises') return await viewExercises();
    if (m[1] === 'clients') return await viewClients();
    if (m[1] === 'client') return await viewClient(m[2] === 'new' ? null : m[2]);
    if (m[1] === 'eval' && m[2] === 'new') return await viewEval({ clientId: m[3] });
    if (m[1] === 'eval') return await viewEval({ id: m[2] });
    if (m[1] === 'review') return await viewReview(m[2]);
    if (m[1] === 'standards') return viewStandards();
    if (m[1] === 'staff') return viewStaff(false);
    location.hash = '#/';
  } catch (e) { shell('', errBox(e)); }
}

// ── Sign in (one shared TFF login) ───────────────────────────────────────────
function viewSignIn() {
  app.innerHTML = `<main id="main" style="max-width:520px">
    <img src="logo.jpg" alt="" width="64" height="64" style="border-radius:10px">
    <h1 style="margin-top:16px">Report Desk</h1>
    <p class="sub">Sign in with the TFF staff login.</p>
    <form id="f" class="card stack">
      <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="username" required></div>
      <div class="field"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
      <button class="btn primary" type="submit">Sign in</button>
      <div id="out" aria-live="polite"></div>
    </form></main>`;
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const btn = $('#f button'); btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    btn.disabled = false;
    if (error) $('#out').innerHTML = `<div class="msg err">${/invalid/i.test(error.message) ? 'That email and password don’t match. Check with the owner if the password changed.' : esc(error.message)}</div>`;
  };
}

// ── Staff (who signs the reports) ────────────────────────────────────────────
function viewStaff(first) {
  const rows = staffList.map(s => `<li>
    <div><div class="who">${esc(s.full_name)}${s.credential ? `, ${esc(s.credential)}` : ''}</div><div class="meta">${esc(s.email)}</div></div>
    <div>${s.active ? '' : '<span class="chip draft">Inactive</span>'}</div><div></div>
    <div class="actions"><button class="btn small" data-edit="${s.id}">Edit</button></div></li>`).join('');
  shell('#/staff', `<h1>Staff</h1>
    <p class="sub">${first ? 'Add your trainers first. ' : ''}Each evaluation asks who’s testing. That person signs the report. Download the PDF from the report screen and send it to the client yourself.</p>
    ${rows ? `<ul class="list">${rows}</ul>` : ''}
    <form id="f" class="card stack" style="max-width:640px;margin-top:20px"><h2 id="fh">Add a trainer</h2>
      <input type="hidden" id="sid">
      <div class="grid2"><div class="field"><label for="fn">Full name</label><input id="fn" required placeholder="Eddy Paez"></div>
        <div class="field"><label for="cr">Credential</label><input id="cr" placeholder="NASM-CPT"></div></div>
      <div class="field"><label for="se">Email for their reports</label><input id="se" type="email" required></div>
      <label class="check"><input type="checkbox" id="ac" checked> Active (shown in “Who’s testing?”)</label>
      <p class="hint">Sign-off preview: <b id="pv"></b> — Total Form Fitness, White Plains</p>
      <div class="actions"><button class="btn primary" type="submit">Save</button></div><div id="out"></div>
    </form>`);
  const pv = () => { $('#pv').textContent = [$('#fn').value, $('#cr').value].filter(Boolean).join(', '); };
  $('#fn').oninput = pv; $('#cr').oninput = pv;
  $$('[data-edit]').forEach(b => b.onclick = () => {
    const s = staffById(b.dataset.edit);
    $('#sid').value = s.id; $('#fn').value = s.full_name; $('#cr').value = s.credential || ''; $('#se').value = s.email; $('#ac').checked = s.active !== false;
    $('#fh').textContent = 'Edit trainer'; pv(); $('#fn').focus();
  });
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const row = { id: $('#sid').value || undefined, full_name: $('#fn').value.trim(), credential: $('#cr').value.trim(), email: $('#se').value.trim(), active: $('#ac').checked };
    if (!row.full_name || !/.+@.+\..+/.test(row.email)) { $('#out').innerHTML = errBox('Add a name and a valid email.'); return; }
    try { await store.saveStaff(row); staffList = await store.staff(); viewStaff(false); }
    catch (e) { $('#out').innerHTML = errBox(e); }
  };
}

// ── Standards lookup (what's typical, before testing) ────────────────────────
function viewStandards() {
  const ids = Object.keys(TESTS);
  shell('#/standards', `<h1>Standards</h1>
    <p class="sub">What’s typical for any age and sex, from the published studies. Use it when a client asks “how many should I do?” Tests without a published standard for our setup are compared only with the client’s own results.</p>
    <div class="grid3" style="max-width:640px"><div class="field"><label for="sa">Age</label><input id="sa" type="number" min="10" max="99" value="14"></div>
      <div class="field"><label for="ss">Sex</label><select id="ss"><option value="female">Female</option><option value="male">Male</option></select></div></div>
    <div id="tbl" style="margin-top:20px"></div>`);
  const draw = () => {
    const age = Math.max(10, Math.min(99, parseInt($('#sa').value, 10) || 14)), sex = $('#ss').value;
    const rated = [], other = [];
    ids.forEach(id => { const s = standardsFor(id, age, sex); (s.status === 'tracked' ? other : rated).push([id, s]); });
    $('#tbl').innerHTML = `<div class="card"><table class="std"><thead><tr><th>Test</th><th>Typical (average)</th><th>Excellent</th><th>Compared with</th></tr></thead><tbody>
      ${rated.map(([id, s]) => `<tr><td><b>${esc(TESTS[id].name)}</b>${s.note ? `<div class="hint">${esc(s.note)}</div>` : ''}</td><td>${esc(s.typical)}</td><td>${esc(s.excellent || '—')}</td><td class="hint">${esc(s.peers)}</td></tr>`).join('')}
      </tbody></table></div>
      <details class="proto"><summary>Tests with no published standard (${other.length})</summary><p>${other.map(([id]) => esc(TESTS[id].name)).join(' · ')}</p></details>`;
  };
  $('#sa').oninput = draw; $('#ss').onchange = draw; draw();
}

// ── Evaluations list ─────────────────────────────────────────────────────────
async function viewList() {
  const evs = await store.evaluations();
  shell('#/evals', `<div class="actions" style="justify-content:space-between"><h1>Evaluations</h1><a class="btn primary" href="#/clients">New evaluation</a></div>
    <p class="sub">Pick a client to start a baseline or re-test. Reports stay here with their status.</p>
    ${evs.length ? `<ul class="list">${evs.map(e => `<li>
      <div><div class="who">${esc(e.client?.name || '—')}</div><div class="meta">${esc(e.eval_type)} · ${esc(longDate(e.eval_date))}${staffById(e.staff_id).full_name ? ` · ${esc(staffById(e.staff_id).full_name)}` : ''}</div></div>
      <div><span class="chip ${e.status}">${STATUS[e.status]}</span></div>
      <div class="meta">${e.sent_at ? 'Downloaded ' + new Date(e.sent_at).toLocaleDateString() : ''}</div>
      <div class="actions">${e.status === 'draft' ? `<a class="btn small" href="#/eval/${e.id}">Continue</a>` : `<a class="btn small" href="#/review/${e.id}">Open</a>`}</div>
    </li>`).join('')}</ul>` : '<div class="empty card">No evaluations yet. Add a client to get started.</div>'}`);
}

// ── Clients ──────────────────────────────────────────────────────────────────
async function viewClients() {
  const [cs, gone] = await Promise.all([store.clients(), store.archivedClients()]);
  shell('#/clients', `<div class="actions" style="justify-content:space-between"><h1>Clients</h1><a class="btn primary" href="#/client/new">Add client</a></div>
    <p class="sub">Open a client to start their baseline or re-test. Their history follows them to any device.</p>
    <div class="field" style="max-width:420px;margin-bottom:12px"><label for="q">Search</label><input id="q" type="search" placeholder="Name"></div>
    <ul class="list" id="cl">${cs.map(c => `<li data-n="${esc(c.name.toLowerCase())}">
      <div><div class="who">${esc(c.name)}</div><div class="meta">${esc(SPORTS[c.sport]?.label || 'General fitness')} · Age ${ageOn(c.dob, todayISO())}${c.trainer_id ? ` · ${esc(staffById(c.trainer_id).full_name || '')}` : ' · No main trainer'}</div></div>
      <div></div><div></div>
      <div class="actions"><a class="btn small" href="#/client/${c.id}">Open</a><a class="btn small" href="#/workout/new/${c.id}">Log workout</a><a class="btn small primary" href="#/eval/new/${c.id}">Evaluate</a></div></li>`).join('')}</ul>
    ${cs.length ? '' : '<div class="empty card">No clients yet.</div>'}
    ${gone.length ? `<details class="proto" style="margin-top:28px"><summary>Archived clients (${gone.length})</summary>
      <p class="hint">Hidden from lists, dashboards and the workout reader. Their history is kept.</p>
      <ul class="list">${gone.map(c => `<li><div><div class="who">${esc(c.name)}</div></div><div></div><div></div>
        <div class="actions"><a class="btn small" href="#/client/${c.id}">Open</a><button class="btn small" type="button" data-restore="${c.id}">Restore</button></div></li>`).join('')}</ul></details>` : ''}`);
  $$('[data-restore]').forEach(b => b.onclick = async () => { await store.setArchived(b.dataset.restore, false); viewClients(); });
  $('#q').oninput = () => { const q = $('#q').value.toLowerCase(); $$('#cl li').forEach(li => { li.hidden = !li.dataset.n.includes(q); }); };
}

async function viewClient(id) {
  const c = id ? await store.client(id) : { name: '', dob: '', sex: '', sport: 'general', position: '', trainer_id: (me() || {}).id || null };
  const [history, workouts, exercises] = id ? await Promise.all([store.clientEvaluations(id), store.clientWorkouts(id), store.exercises()]) : [[], [], []];
  const exName = Object.fromEntries(exercises.map(e => [e.id, e.name]));
  const month = workouts.filter(w => String(w.workout_date).slice(0, 7) === todayISO().slice(0, 7)).length;
  const top = id ? `<p class="sub">${esc(SPORTS[c.sport]?.label || 'General fitness')} · Age ${ageOn(c.dob, todayISO())} · ${c.trainer_id ? `Main trainer: ${esc(staffById(c.trainer_id).full_name || '')}` : 'No main trainer yet'}
      · ${workouts.length} session${workouts.length === 1 ? '' : 's'} logged, ${month} this month</p>
    <div class="actions"><a class="btn primary" href="#/workout/new/${id}">Log workout</a><a class="btn" href="#/eval/new/${id}">Start evaluation</a></div>` : '';
  shell('#/clients', `<h1>${id ? esc(c.name) : 'New client'}</h1>
    ${id && c.archived ? `<div class="msg warn">This client is archived, so they’re hidden from lists and dashboards. <button type="button" class="btn link" id="restore">Restore</button></div>` : ''}
    ${top}
    ${id ? '' : `
    <form id="f" class="card stack" style="max-width:760px" novalidate>
      <div class="grid2">
        <div class="field"><label for="nm">Full name</label><input id="nm" required value="${esc(c.name)}"></div>
        <div class="field"><label for="dob">Date of birth</label><input id="dob" type="date" required value="${esc(c.dob || '')}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sex">Sex (picks the norm tables)</label><select id="sex" required>
          <option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option><option value="unspecified">Not recorded (every test tracked)</option></select></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sp">Sport</label><select id="sp">${SPORT_OPTS}</select></div>
        <div class="field"><label for="po">Position (optional)</label><input id="po" value="${esc(c.position || '')}"></div>
      </div>
      <div class="grid2"><div class="field"><label for="tr">Main trainer</label><select id="tr"><option value="">None yet</option>${staffList.filter(s => s.active || s.id === c.trainer_id).map(s => `<option value="${s.id}"${s.id === c.trainer_id ? ' selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
        <span class="hint">They’ll see this client on their dashboard.</span></div></div>
      <div class="actions"><button class="btn primary" type="submit">Save client</button></div>
      <div id="out" aria-live="polite"></div>
    </form>
`}
    ${id ? `<h2 style="margin-top:32px">Workouts (${workouts.length})</h2>${workouts.length ? `<ul class="list">${workouts.slice(0, 30).map(w => {
      const ents = entriesFromSets(w.sets);
      return `<li><div><div class="who">${esc(longDate(w.workout_date))}</div><div class="meta">${esc(staffById(w.staff_id).full_name || '')} · ${esc(ents.slice(0, 3).map(en => entrySummary(exName[en.exercise_id] || 'Exercise', en.sets)).join(' · '))}${ents.length > 3 ? ` · +${ents.length - 3} more` : ''}</div></div><div></div><div></div>
        <div class="actions"><a class="btn small" href="#/workout/${w.id}">Open</a></div></li>`; }).join('')}</ul>` : '<p class="hint">No workouts logged yet.</p>'}` : ''}
    ${id ? `<h2 style="margin-top:32px">Evaluations</h2>${history.length ? `<ul class="list">${history.slice().reverse().map(e => `<li>
      <div><div class="who">${esc(e.eval_type)}</div><div class="meta">${esc(longDate(e.eval_date))} · ${e.results.length} tests</div></div>
      <div><span class="chip ${e.status}">${STATUS[e.status]}</span></div><div></div>
      <div class="actions"><a class="btn small" href="#/${e.status === 'draft' ? 'eval' : 'review'}/${e.id}">Open</a></div></li>`).join('')}</ul>` : '<p class="hint">No evaluations yet.</p>'}` : ''}
    ${id ? `<details class="card profile" style="margin-top:32px"${c.trainer_id ? '' : ' open'}><summary><h2 style="display:inline">Profile</h2> <span class="hint">name, birthday, sport, main trainer</span></summary>
    <form id="f" class="card stack" style="max-width:760px" novalidate>
      <div class="grid2">
        <div class="field"><label for="nm">Full name</label><input id="nm" required value="${esc(c.name)}"></div>
        <div class="field"><label for="dob">Date of birth</label><input id="dob" type="date" required value="${esc(c.dob || '')}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sex">Sex (picks the norm tables)</label><select id="sex" required>
          <option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option><option value="unspecified">Not recorded (every test tracked)</option></select></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sp">Sport</label><select id="sp">${SPORT_OPTS}</select></div>
        <div class="field"><label for="po">Position (optional)</label><input id="po" value="${esc(c.position || '')}"></div>
      </div>
      <div class="grid2"><div class="field"><label for="tr">Main trainer</label><select id="tr"><option value="">None yet</option>${staffList.filter(s => s.active || s.id === c.trainer_id).map(s => `<option value="${s.id}"${s.id === c.trainer_id ? ' selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
        <span class="hint">They’ll see this client on their dashboard.</span></div></div>
      <div class="actions"><button class="btn primary" type="submit">Save client</button></div>
      <div id="out" aria-live="polite"></div>
    </form>
      ${c.archived ? '' : `<div class="actions" style="margin-top:16px;border-top:1px solid var(--hair);padding-top:16px"><button type="button" class="btn" id="archive">Archive client</button>
        <span class="hint">For clients who’ve left. Hides them everywhere but keeps their history; restore them any time from the Clients page.</span></div>`}
</details>` : ''}`);
  $('#sex').value = c.sex || ''; $('#sp').value = c.sport || 'general';
  const ar = $('#archive'); if (ar) ar.onclick = async () => { if (!confirm(`Archive ${c.name}? They’ll be hidden from lists and dashboards. Their history is kept and you can restore them.`)) return; await store.setArchived(id, true); location.hash = '#/clients'; };
  const rs = $('#restore'); if (rs) rs.onclick = async () => { await store.setArchived(id, false); viewClient(id); };
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const row = { ...(id ? { id } : {}), name: $('#nm').value.trim(), dob: $('#dob').value, sex: $('#sex').value, pronouns: pronounsFor($('#sex').value),
      sport: $('#sp').value, position: $('#po').value.trim(), trainer_id: $('#tr').value || null };
    const missing = [!row.name && 'name', !row.dob && 'date of birth', !row.sex && 'sex'].filter(Boolean);
    if (missing.length) { $('#out').innerHTML = errBox(`Add the client’s ${missing.join(', ')}.`); return; }
    if (row.dob > todayISO()) { $('#out').innerHTML = errBox('The date of birth is in the future.'); return; }
    try { const saved = await store.saveClient(row); location.hash = `#/client/${saved.id}`; if (id) { $('#out').innerHTML = '<div class="msg ok">Saved.</div>'; } }
    catch (e) { $('#out').innerHTML = errBox(e); }
  };
}

// ── Evaluation (setup + run sheet) ───────────────────────────────────────────
const draftKey = k => `tff-draft-${k}`;
function saveDraft(E) { try { localStorage.setItem(draftKey(E.key), JSON.stringify({ ev: E.ev, tests: E.tests })); } catch {} }
function readDraft(k) { try { return JSON.parse(localStorage.getItem(draftKey(k)) || 'null'); } catch { return null; } }
function clearDraft(k) { try { localStorage.removeItem(draftKey(k)); } catch {} }
const lastStaff = () => { try { return localStorage.getItem(LAST_STAFF) || ''; } catch { return ''; } };
const rememberStaff = id => { try { localStorage.setItem(LAST_STAFF, id); } catch {} };

// Movement stations that load a flagged area are marked 'skip' (never scored, never in the report).
function stationOut(n, flags) {
  const S = STATIONS[n - 1];
  return S.areas.some(a => flags.includes(a)) || (n === 7 && flags.includes('concussion'));
}

async function viewEval({ id, clientId }) {
  let ev, client, history;
  if (id) {
    const e = await store.evaluation(id);
    client = e.client; ev = { ...e }; delete ev.client; delete ev.results;
    history = await store.clientEvaluations(client.id);
    ev._results = e.results;
  } else {
    client = await store.client(clientId);
    history = await store.clientEvaluations(clientId);
    const base = [...history].reverse().find(h => h.eval_type === 'Baseline');
    const active = staffList.filter(s => s.active);
    ev = {
      client_id: client.id, eval_date: todayISO(), eval_type: base ? 'Re-Test' : 'Baseline', baseline_id: base ? base.id : null,
      staff_id: active.some(s => s.id === lastStaff()) ? lastStaff() : active.length === 1 ? active[0].id : '',
      sport: base ? base.sport : client.sport || 'general', position: base ? base.position : client.position || '',
      addons: base ? base.addons : null, health_flags: [], warmup: base ? base.warmup : '', modifications: base ? base.modifications : '',
      height_in: null, weight_lb: null, resting_hr: null, coach_notes: '', next_checkin: '', skipped: [],
      session_log: base && Array.isArray(base.session_log) ? base.session_log.filter(r => r && r.exercise).map(r => ({ exercise: r.exercise, sets: '', reps: '', weight: '' })) : [],
    };
  }
  const baselineOf = () => E.ev.baseline_id ? history.find(h => h.id === E.ev.baseline_id) : null;
  const key = id || `new-${client.id}`;

  const E = { key, ev, client, tests: [] };
  const draft = readDraft(key);
  const age = () => ageOn(client.dob, E.ev.eval_date);
  const flags = () => E.ev.health_flags || [];

  // Apply the injury flags: remove every test (and movement station) that loads a flagged area.
  // A trainer can put a test back (override) if the client is cleared for it.
  function applyFlags() {
    const f = flags();
    E.tests.forEach(t => {
      const T = TESTS[t.testId];
      if (T.stations) {
        T.stations.forEach(n => {
          const k = 'st' + n;
          if (stationOut(n, f)) { if (t.values[k] !== 'skip') { t.values[k] = 'skip'; delete t.values['c' + n]; if (n === 7) delete t.values.effort; } }
          else if (t.values[k] === 'skip') delete t.values[k];
        });
        const all = T.stations.every(n => t.values['st' + n] === 'skip');
        if (all && !t.override) { t.skipped = true; t.auto = true; t.skipReason = 'Health or injury flag'; }
        else if (!all && t.auto) { t.skipped = false; t.auto = false; t.skipReason = ''; }
        return;
      }
      const out = flaggedOut(t.testId, f);
      if (out && !t.override && !t.skipped) { t.skipped = true; t.auto = true; t.skipReason = 'Health or injury flag'; }
      else if (!out && t.auto) { t.skipped = false; t.auto = false; t.skipReason = ''; }
      if (!out) t.override = false;
    });
  }

  // Build the test list: battery for this age/sport, plus anything the baseline had (repeat exactly).
  function plan() {
    const a = age();
    const opts = addonOptions(E.ev.sport, a);
    if (!Array.isArray(E.ev.addons)) E.ev.addons = opts.listed.slice(0, Math.max(0, opts.max));
    let ids = battery(E.ev.sport, a, E.ev.addons);
    const b = baselineOf();
    if (b) b.results.map(r => r.test_id).concat((b.skipped || []).map(s => s.test_id)).forEach(t => { if (!ids.includes(t)) ids.push(t); });
    const prev = Object.fromEntries(E.tests.map(t => [t.testId, t]));
    const saved = Object.fromEntries((E.ev._results || []).map(r => [r.test_id, r]));
    const skippedSaved = Object.fromEntries((E.ev.skipped || []).map(s => [s.test_id, s.reason]));
    E.tests = ids.map(tid => {
      if (prev[tid]) return prev[tid];
      const s = saved[tid];
      const br = b && b.results.find(r => r.test_id === tid);
      return {
        testId: tid,
        values: s ? { ...s.vals } : {},
        failed: s ? !!s.failed : false,
        extra: s && s.extra ? JSON.parse(JSON.stringify(s.extra)) : null,
        modified: s ? s.modified : false,
        setting: s ? s.setting : br ? br.setting : '',
        skipped: !s && skippedSaved[tid] != null,
        skipReason: skippedSaved[tid] || '',
        auto: skippedSaved[tid] === 'Health or injury flag',
        override: false,
      };
    });
    applyFlags();
  }
  if (draft && draft.ev && draft.ev.client_id === client.id) { E.ev = { ...E.ev, ...draft.ev, _results: E.ev._results }; E.tests = draft.tests; }
  plan();

  const render = () => {
    const a = age();
    const g = groupFor(a);
    const opts = addonOptions(E.ev.sport, a);
    const b = baselineOf();
    const active = E.tests.filter(t => !t.skipped).map(t => t.testId);
    const mins = minutesFor(active);
    const staffActive = staffList.filter(s => s.active || s.id === E.ev.staff_id);
    const removed = E.tests.filter(t => t.skipped && t.auto).map(t => TESTS[t.testId].name);
    shell('#/clients', `
      <p class="hint" style="margin:0"><a href="#/client/${client.id}">${esc(client.name)}</a></p>
      <h1>${E.ev.eval_type === 'Re-Test' ? 'Re-test' : 'Baseline'} · ${esc(client.name)}</h1>
      <p class="sub">Age ${a} on the test date · ${esc(GROUPS[g].label)}${client.sex === 'unspecified' ? ' · sex not recorded, so every test is tracked' : ''}.</p>
      ${a < 10 ? '<div class="msg warn">Under 10: there are no published norms, so every test is tracked only.</div>' : ''}
      <div class="stack">
      <section class="card stack" aria-labelledby="h-setup"><h2 id="h-setup">Setup</h2>
        <div class="grid4">
          <div class="field"><label for="who">Who’s testing?</label><select id="who" required><option value="">Choose…</option>${staffActive.map(s => `<option value="${s.id}"${s.id === E.ev.staff_id ? ' selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select>
            <span class="hint">Signs the report and gets the PDF. <a href="#/staff">Add staff</a></span></div>
          <div class="field"><label for="dt">Test date</label><input id="dt" type="date" value="${esc(E.ev.eval_date)}"></div>
          <div class="field"><label for="ty">Type</label><select id="ty"><option>Baseline</option>${history.some(h => h.eval_type === 'Baseline' && h.id !== E.ev.id) ? '<option>Re-Test</option>' : ''}</select></div>
          <div class="field"><label for="sp">Sport</label><select id="sp">${SPORT_OPTS}</select></div>
        </div>
        <div class="grid4"><div class="field"><label for="po">Position</label><input id="po" value="${esc(E.ev.position || '')}"></div></div>
        ${b ? `<p class="hint">Comparing with the baseline from ${esc(longDate(b.eval_date))}. Tests and settings are repeated from it.</p>` : ''}
        <fieldset><legend>Safety screen and injuries (from the TFF intake paperwork)</legend>
          <div class="flags">${HEALTH_FLAGS.map(f => `<label class="check" title="${esc(f.note)}"><input type="checkbox" data-flag="${f.id}"${flags().includes(f.id) ? ' checked' : ''}> ${esc(f.label)}</label>`).join('')}</div>
          <p class="hint">Flagging an area automatically removes every test and movement station that could irritate it. You can put a test back if the client is cleared for it. Stop any test immediately for chest pain, unusual breathlessness, dizziness, nausea, sharp or joint pain, confusion or paleness, or if the client asks.</p>
          ${removed.length ? `<div class="msg warn" role="status">Removed for the flagged areas: ${esc(removed.join(', '))}.</div>` : ''}
        </fieldset>
        ${(opts.listed.length || opts.swaps.length) ? `<fieldset><legend>Sport add-ons${opts.max ? ` (up to ${opts.max})` : ' (no time in this battery; add only if you must)'}</legend>
          <div class="addons">${[...opts.listed, ...opts.swaps].map(tid => `<label class="check"><input type="checkbox" data-addon="${tid}"${E.ev.addons.includes(tid) ? ' checked' : ''}> ${esc(TESTS[tid].name)} <span class="hint">· ${TESTS[tid].minutes} min${opts.swaps.includes(tid) ? ' · GHD swap' : ''}${flaggedOut(tid, flags()) ? ' · flagged area' : ''}</span></label>`).join('')}</div></fieldset>` : ''}
        <div class="grid2">
          <div class="field"><label for="wu">Warm-up done (repeated at the re-test)</label><textarea id="wu" rows="3" placeholder="e.g. 5 min bike, hip openers, 2 build-up runs">${esc(E.ev.warmup || '')}</textarea></div>
          <div class="field"><label for="md">Test changes for this client</label><textarea id="md" rows="3" placeholder="e.g. no jumping off the left leg (old ankle sprain)">${esc(E.ev.modifications || '')}</textarea></div>
        </div>
        <div class="grid3">
          <div class="field"><label for="ht">Height (in)</label><input id="ht" inputmode="decimal" value="${esc(E.ev.height_in ?? '')}">${b && b.height_in ? `<span class="hint">Baseline ${b.height_in} in</span>` : ''}</div>
          <div class="field"><label for="wt">Weight (lb)</label><input id="wt" inputmode="decimal" value="${esc(E.ev.weight_lb ?? '')}"></div>
          <div class="field"><label for="hr">Resting heart rate</label><input id="hr" inputmode="numeric" value="${esc(E.ev.resting_hr ?? '')}"><span class="hint">Seated, after 5 min rest</span></div>
        </div>
      </section>
      <div class="timebar ${mins > SETTINGS.sessionMinutes ? 'over' : ''}"><span>Run sheet · ${active.length} tests</span><span>About ${mins} of ${SETTINGS.sessionMinutes} min${mins > SETTINGS.sessionMinutes ? ' · drop an add-on' : ''}</span></div>
      <section id="tests">${(() => { let n = 0; return E.tests.map((t, i) => t.skipped ? '' : testCard(t, i, b, ++n)).join(''); })()}</section>
      ${removedBox()}
      ${addTestBox()}
      ${sessionLogBox()}
      <section class="card stack"><h2>Notes for the report</h2>
        <div class="field"><label for="cn">Coach’s notes (goals, injuries, focus for the next block)</label><textarea id="cn" rows="4">${esc(E.ev.coach_notes || '')}</textarea>
          <span class="hint">The Coach’s Focus is written from these. Nothing here is invented.</span></div>
        <div class="field"><label for="nx">Next check-in</label><input id="nx" value="${esc(E.ev.next_checkin || '')}" placeholder="e.g. a re-test after Session 10"></div>
      </section>
      <div class="sticky-actions"><div id="out" aria-live="polite"></div><div class="actions">
        <button class="btn primary" id="go" type="button">Save &amp; write report</button>
        <button class="btn" id="save" type="button">Save</button>
        ${E.ev.id ? '<button class="btn link" id="del" type="button">Delete evaluation</button>' : ''}
      </div></div></div>`);
    wire();
  };

  // What's typical for this client's age and sex, shown before any result is entered.
  function typicalBox(testId) {
    const s = standardsFor(testId, age(), client.sex);
    if (s.status === 'tracked') return `<div class="typical tracked"><b>What’s typical:</b> ${esc(s.note)}</div>`;
    const bands = s.bands.length > 1 ? `<details><summary>All bands</summary><table class="std"><tbody>${s.bands.map(x => `<tr><td>${esc(x.label)}</td><td>${esc(x.range)}</td></tr>`).join('')}</tbody></table></details>` : '';
    return `<div class="typical"><b>What’s typical</b> for ${esc(s.peers)}: <span class="num">${esc(s.typical)}</span>${s.excellent ? ` · Excellent: <span class="num">${esc(s.excellent)}</span>` : ''}
      ${s.note ? `<div class="hint">${esc(s.note)}</div>` : ''}${bands}<div class="src">${esc(s.source || '')}</div></div>`;
  }

  function fieldInputs(i, fields, unit, values, attr) {
    const idp = attr === 'k' ? 'f' : 'x';
    return `<div class="fields">${fields.map(f => `<div class="field"><label for="${idp}${i}-${f.k}">${esc(f.label)}</label>
      <input id="${idp}${i}-${f.k}" inputmode="${unit === 'time' ? 'text' : 'decimal'}" data-i="${i}" data-${attr}="${f.k}" value="${esc(rawOf(unit, values[f.k]))}"${unit === 'time' ? ' placeholder="m:ss"' : ''}></div>`).join('')}</div>`;
  }

  // Tests taken off the run sheet: kept here so they can go back on (never shown in the report).
  function removedBox() {
    const gone = E.tests.map((t, i) => [t, i]).filter(([t]) => t.skipped);
    if (!gone.length) return '';
    return `<section class="card stack" aria-labelledby="h-rem"><h2 id="h-rem">Removed from this evaluation (${gone.length})</h2>
      <p class="hint">Not tested and never mentioned in the report.</p>
      ${gone.map(([t, i]) => { const why = t.auto ? flagReason(t.testId, flags()) : '';
        return `<div class="removed-row"><div><b>${esc(TESTS[t.testId].name)}</b>${why ? `<div class="hint">${esc(why)}</div>` : ''}</div>
        <div class="field"><label for="sr${i}">Reason</label><select id="sr${i}" data-skipreason="${i}">${SKIP_REASONS.map(r => `<option${r === t.skipReason ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
        <button class="btn small" type="button" data-addback="${i}">Add back</button></div>`; }).join('')}
    </section>`;
  }

  // Any test from the full list can be added to this evaluation.
  function addTestBox() {
    const have = new Set(E.tests.map(t => t.testId));
    const byCat = {};
    Object.entries(TESTS).filter(([id]) => !have.has(id)).forEach(([id, T]) => { (byCat[T.category] = byCat[T.category] || []).push([id, T]); });
    const cats = Object.keys(byCat).sort();
    if (!cats.length) return '';
    return `<section class="card stack" aria-labelledby="h-add"><h2 id="h-add">Add a test</h2>
      <div class="add-row"><div class="field"><label for="addt">Any test from the full list</label><select id="addt"><option value="">Choose a test…</option>
        ${cats.map(c => `<optgroup label="${esc(c)}">${byCat[c].map(([id, T]) => `<option value="${id}">${esc(T.name)} · ${T.minutes} min${flaggedOut(id, flags()) ? ' · flagged area' : ''}</option>`).join('')}</optgroup>`).join('')}
      </select></div><button class="btn" type="button" id="addgo">Add test</button></div></section>`;
  }

  // Working weights from the session: exercise, sets, reps, weight. Printed on the report.
  function sessionLogBox() {
    const rows = E.ev.session_log || [];
    const row = (r, i) => `<div class="log-row">
      <div class="field"><label for="le${i}">Exercise</label><input id="le${i}" list="exlist" data-log="${i}" data-lk="exercise" value="${esc(r.exercise || '')}" placeholder="e.g. Goblet squat"></div>
      <div class="field"><label for="ls${i}">Sets</label><input id="ls${i}" inputmode="numeric" data-log="${i}" data-lk="sets" value="${esc(r.sets ?? '')}"></div>
      <div class="field"><label for="lr${i}">Reps</label><input id="lr${i}" inputmode="numeric" data-log="${i}" data-lk="reps" value="${esc(r.reps ?? '')}"></div>
      <div class="field"><label for="lw${i}">Weight (lb)</label><input id="lw${i}" inputmode="decimal" data-log="${i}" data-lk="weight" value="${esc(r.weight ?? '')}" placeholder="BW for bodyweight"></div>
      <button class="btn link" type="button" data-logdel="${i}" aria-label="Remove ${esc(r.exercise || 'this row')}">Remove</button></div>`;
    return `<section class="card stack" aria-labelledby="h-log"><h2 id="h-log">Session log: weights and reps</h2>
      <p class="hint">Exercises the client did today with the load used. They print on the report as “Today’s working weights”, and a re-test shows the baseline numbers next to them.</p>
      <datalist id="exlist">${EXERCISES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <div id="log">${rows.map(row).join('')}</div>
      <div class="actions"><button class="btn small" type="button" id="logadd">+ Add exercise</button></div></section>`;
  }

  function testCard(t, i, b, shown) {
    const T = TESTS[t.testId];
    const br = b && b.results.find(r => r.test_id === t.testId);
    const n = String(shown || i + 1).padStart(2, '0');
    const baseTxt = br ? (br.failed ? `FAIL (${displayExtra(t.testId, br.extra)})` : br.display) : '';
    const head = `<div class="trow-head"><span class="trow-num">${n}</span>
      <div><h3 class="trow-title">${esc(T.name)}</h3><div class="trow-sub">${esc(T.category)} · ${T.minutes} min${br ? ` · Baseline: ${esc(baseTxt)}` : ''}</div></div>
      <button class="btn small" type="button" data-remove="${i}" aria-label="Remove ${esc(T.name)} from this evaluation">Remove</button></div>`;
    const proto = `<details class="proto"><summary>How to run it</summary><p><b>Setup:</b> ${esc(T.setup)}</p><p><b>Tries and score:</b> ${esc(T.tries)}</p>
      ${T.easier ? `<p><b>Regression (if they can’t do it):</b> ${esc(T.easier)}</p>` : ''}${T.harder ? `<p><b>Progression (if it’s too easy):</b> ${esc(T.harder)}</p>` : ''}</details>`;
    let inputs;
    if (T.stations) {
      inputs = `<div class="stations">${T.stations.map(sn => { const S = STATIONS[sn - 1]; const v = t.values;
        if (v['st' + sn] === 'skip') return `<div class="station skipped"><div><div class="nm">${S.n}. ${esc(S.name)}</div><div class="how">Removed for a flagged area. Not scored and not in the report.</div></div></div>`;
        return `<div class="station">
        <div><div class="nm">${S.n}. ${esc(S.name)}</div><div class="how">${esc(S.how)}</div></div>
        <div class="field"><label for="st${i}-${sn}">Score</label><select id="st${i}-${sn}" data-i="${i}" data-k="st${sn}"><option value="">Choose…</option>${STATION_SCORES.map(o => `<option value="${o.v}"${String(v['st' + sn]) === String(o.v) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="c${i}-${sn}">Main compensation</label><select id="c${i}-${sn}" data-i="${i}" data-k="c${sn}" data-text="1"><option value="">None</option>${S.comps.map(c => `<option${v['c' + sn] === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        ${sn === 7 ? `<div class="field"><label for="ef${i}">Effort rating 0–10</label><input id="ef${i}" inputmode="numeric" data-i="${i}" data-k="effort" value="${esc(v.effort ?? '')}"></div>` : ''}
      </div>`; }).join('')}</div>`;
    } else if (t.failed) {
      const sp = versionSpec(t.testId, 'easier');
      inputs = `<div class="failbox"><b>Standard version: FAIL.</b> The report says “Not yet” and shows the regression below as the number to beat.
        <div class="hint" style="margin-top:6px">Regression: ${esc(sp.label)}</div>${fieldInputs(i, sp.fields, sp.unit, (t.extra && t.extra.values) || {}, 'x')}</div>`;
    } else {
      inputs = fieldInputs(i, T.fields, T.unit, t.values, 'k');
      if (t.extra && t.extra.version === 'harder') {
        const sp = versionSpec(t.testId, 'harder');
        inputs += `<div class="harderbox"><b>Progression</b> (recorded as well, tracked against their own last result): ${esc(sp.label)}${fieldInputs(i, sp.fields, sp.unit, t.extra.values || {}, 'x')}</div>`;
      }
    }
    const opts = T.stations ? '' : `<div class="opts">
      ${T.easier ? `<label class="check"><input type="checkbox" data-fail="${i}"${t.failed ? ' checked' : ''}> Couldn’t do the standard version (FAIL)</label>` : ''}
      ${T.harder && !t.failed ? `<label class="check"><input type="checkbox" data-harder="${i}"${t.extra && t.extra.version === 'harder' ? ' checked' : ''}> Too easy: add the progression</label>` : ''}
      ${T.setting ? `<div class="field"><label for="s${i}">${esc(T.setting.label)}</label>${T.setting.type === 'choice'
        ? `<select id="s${i}" data-set="${i}"><option value="">Choose…</option>${T.setting.options.map(o => `<option${t.setting === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : `<input id="s${i}" data-set="${i}" value="${esc(t.setting || '')}">`}</div>` : ''}
      ${t.failed ? '' : `<label class="check"><input type="checkbox" data-mod="${i}"${t.modified ? ' checked' : ''}> Modified for an injury</label>`}
    </div>`;
    return `<div class="trow${t.failed ? ' bad' : ''}" data-i="${i}">${head}${typicalBox(t.testId)}${proto}${inputs}${opts}<div class="band-line" id="band${i}">${bandLine(t, br)}</div></div>`;
  }

  function rawOf(unit, v) {
    if (v == null || v === '') return '';
    if (unit === 'time') { const m = Math.floor(v / 60), s = Math.round((v - m * 60) * 10) / 10; return `${m}:${String(s).padStart(2, '0')}`; }
    return String(v);
  }

  function bandLine(t, br) {
    const T = TESTS[t.testId];
    const row = { testId: t.testId, values: t.values, failed: t.failed, extra: t.extra };
    const problems = validateRow(row);
    const anyIn = o => o && Object.values(o).some(v => v != null && v !== '' && v !== 'skip');
    const filled = anyIn(t.values) || anyIn(t.extra && t.extra.values);
    if (problems.length) return filled || t.failed ? `<span class="why" style="color:var(--err)">${esc(problems[0])}</span>` : '<span class="why">Enter the result to see how it compares.</span>';
    if (T.stations) {
      const pain = T.stations.filter(n => t.values['st' + n] !== 'skip' && Number(t.values['st' + n]) === 0).map(n => STATIONS[n - 1].name);
      return `<span class="band tracked">Tracked</span><span class="why">Movement scores are never shown in the report.</span>${pain.length ? `<span class="note">Pain at: ${esc(pain.join(', '))}. Not described in the report; follow up directly.</span>` : ''}`;
    }
    const r = rate({ age: age(), sex: client.sex, pronouns: client.pronouns }, { testId: t.testId, values: t.values, failed: t.failed, modified: t.modified });
    let out;
    if (t.failed) out = `<span class="band fail">FAIL</span><span class="why">Report: “Not yet” · ${esc(displayExtra(t.testId, t.extra))}</span>`;
    else {
      out = `<span class="band ${r.status}">${esc(r.status === 'tracked' ? 'Tracked' : `PASS · ${r.label}`)}</span>`;
      const pt = percentileText(r);
      if (r.status !== 'tracked') out += `<span class="why">${pt ? `${esc(pt)} · ` : ''}${printsComparison(t.testId, r) ? 'printed on the report' : 'shown to you only'}</span>`;
      if (r.status === 'tracked') out += `<span class="why">${esc(r.why)}</span>`;
      if (r.note) out += `<span class="note">${esc(r.note)}</span>`;
      if (t.extra) out += `<span class="why">+ ${esc(displayExtra(t.testId, t.extra))}</span>`;
    }
    if (br) {
      const c = rowChange(t.testId, { vals: t.values, failed: t.failed, extra: t.extra }, { vals: br.vals, failed: br.failed, extra: br.extra });
      if (c) out += `<span class="change ${c.diff === 0 ? '' : c.improved ? 'up' : 'down'}">${esc(c.firstPass ? c.text : `${c.text}${/since|first|today|version/.test(c.text) ? '' : ' since baseline'}`)}${c.pct != null ? ` (${c.pct > 0 ? '+' : ''}${c.pct}%)` : ''}</span>`;
    }
    return out;
  }

  function collectSetup() {
    E.ev.staff_id = $('#who').value;
    E.ev.eval_date = $('#dt').value || todayISO();
    E.ev.position = $('#po').value.trim();
    E.ev.warmup = $('#wu').value; E.ev.modifications = $('#md').value;
    E.ev.coach_notes = $('#cn').value; E.ev.next_checkin = $('#nx').value.trim();
    const num = s => { const n = parseFloat(String(s).trim()); return Number.isFinite(n) ? n : null; };
    E.ev.height_in = num($('#ht').value); E.ev.weight_lb = num($('#wt').value);
    const hr = num($('#hr').value); E.ev.resting_hr = hr == null ? null : Math.round(hr);
  }

  function wire() {
    $('#ty').value = E.ev.eval_type; $('#sp').value = E.ev.sport;
    const replan = () => { collectSetup(); plan(); saveDraft(E); render(); };
    const rerender = () => { collectSetup(); saveDraft(E); render(); };
    $('#who').onchange = () => { collectSetup(); if (E.ev.staff_id) rememberStaff(E.ev.staff_id); saveDraft(E); };
    $('#dt').onchange = replan;
    $('#sp').onchange = () => { E.ev.sport = $('#sp').value; E.ev.addons = null; replan(); };
    $('#ty').onchange = () => {
      E.ev.eval_type = $('#ty').value;
      const base = [...history].reverse().find(h => h.eval_type === 'Baseline' && h.id !== E.ev.id);
      E.ev.baseline_id = E.ev.eval_type === 'Re-Test' && base ? base.id : null;
      replan();
    };
    $$('[data-flag]').forEach(cb => cb.onchange = () => {
      const f = new Set(flags()); cb.checked ? f.add(cb.dataset.flag) : f.delete(cb.dataset.flag); E.ev.health_flags = [...f];
      applyFlags(); rerender();
    });
    $$('[data-addon]').forEach(cb => cb.onchange = () => {
      const s = new Set(E.ev.addons); cb.checked ? s.add(cb.dataset.addon) : s.delete(cb.dataset.addon);
      E.ev.addons = [...s]; E.tests = E.tests.filter(t => coreFor(E.ev.sport, age()).includes(t.testId) || E.ev.addons.includes(t.testId) || (baselineOf() && baselineOf().results.some(r => r.test_id === t.testId)));
      replan();
    });
    $$('#main textarea, #main input:not([data-i]):not([data-set]):not([type=checkbox])').forEach(el => el.addEventListener('change', () => { collectSetup(); saveDraft(E); }));
    const fixed = id => coreFor(E.ev.sport, age()).includes(id) || (baselineOf() && baselineOf().results.some(r => r.test_id === id));
    $$('[data-remove]').forEach(b => b.onclick = () => {
      const t = E.tests[+b.dataset.remove];
      if (!fixed(t.testId)) { E.ev.addons = (E.ev.addons || []).filter(x => x !== t.testId); E.tests = E.tests.filter(x => x !== t); }
      else { t.skipped = true; t.auto = false; t.skipReason = t.skipReason || SKIP_REASONS[5]; }
      rerender();
    });
    $$('[data-addback]').forEach(b => b.onclick = () => {
      const t = E.tests[+b.dataset.addback];
      if (t.auto) t.override = true;
      t.skipped = false; t.auto = false; t.skipReason = '';
      rerender();
    });
    const addgo = $('#addgo'); if (addgo) addgo.onclick = () => {
      const id = $('#addt').value; if (!id) return;
      E.ev.addons = [...new Set([...(E.ev.addons || []), id])];
      collectSetup(); plan();
      const t = E.tests.find(x => x.testId === id);
      if (t && t.auto) { t.override = true; t.skipped = false; t.auto = false; t.skipReason = ''; }
      saveDraft(E); render();
      const card = $(`[data-remove="${E.tests.indexOf(t)}"]`); if (card) card.closest('.trow').scrollIntoView({ block: 'center' });
    };
    $('#logadd').onclick = () => { collectSetup(); E.ev.session_log = [...(E.ev.session_log || []), { exercise: '', sets: '', reps: '', weight: '' }]; saveDraft(E); render(); const l = $$('[data-lk="exercise"]').at(-1); if (l) l.focus(); };
    $$('[data-logdel]').forEach(b => b.onclick = () => { collectSetup(); E.ev.session_log.splice(+b.dataset.logdel, 1); saveDraft(E); render(); });
    $$('[data-log]').forEach(inp => inp.addEventListener('input', () => { E.ev.session_log[+inp.dataset.log][inp.dataset.lk] = inp.value; saveDraft(E); }));
    $$('[data-skipreason]').forEach(s => s.onchange = () => { E.tests[+s.dataset.skipreason].skipReason = s.value; saveDraft(E); });
    $$('[data-fail]').forEach(cb => cb.onchange = () => {
      const t = E.tests[+cb.dataset.fail];
      t.failed = cb.checked;
      t.extra = cb.checked ? { version: 'easier', values: {} } : null;
      if (cb.checked) t.modified = false;
      rerender();
    });
    $$('[data-harder]').forEach(cb => cb.onchange = () => { const t = E.tests[+cb.dataset.harder]; t.extra = cb.checked ? { version: 'harder', values: {} } : null; rerender(); });
    $$('[data-mod]').forEach(s => s.onchange = () => { E.tests[+s.dataset.mod].modified = s.checked; refresh(+s.dataset.mod); });
    $$('[data-set]').forEach(s => s.onchange = () => { E.tests[+s.dataset.set].setting = s.value; saveDraft(E); });
    const onInput = (inp, apply) => { const h = () => { apply(); refresh(+inp.dataset.i); }; inp.addEventListener('input', h); inp.addEventListener('change', h); };
    $$('[data-i][data-k]').forEach(inp => onInput(inp, () => {
      const t = E.tests[+inp.dataset.i];
      const T = TESTS[t.testId];
      if (inp.dataset.text) t.values[inp.dataset.k] = inp.value;
      else if (T.stations) t.values[inp.dataset.k] = inp.value === '' ? '' : Number(inp.value);
      else { const v = parseField(T, inp.value); t.values[inp.dataset.k] = v == null ? '' : v; inp.setAttribute('aria-invalid', inp.value && v == null ? 'true' : 'false'); }
    }));
    $$('[data-i][data-x]').forEach(inp => onInput(inp, () => {
      const t = E.tests[+inp.dataset.i];
      const sp = versionSpec(t.testId, t.extra.version);
      const v = parseField({ unit: sp.unit }, inp.value);
      t.extra.values[inp.dataset.x] = v == null ? '' : v;
      inp.setAttribute('aria-invalid', inp.value && v == null ? 'true' : 'false');
    }));
    $('#save').onclick = () => persist(false);
    $('#go').onclick = () => persist(true);
    const del = $('#del'); if (del) del.onclick = async () => {
      if (!confirm('Delete this evaluation and its results? This can’t be undone.')) return;
      await store.deleteEvaluation(E.ev.id); clearDraft(E.key); location.hash = `#/client/${client.id}`;
    };
  }

  function refresh(i) { const o = $('#out'); if (o && o.querySelector('.err')) o.innerHTML = ''; $(`#band${i}`).innerHTML = bandLine(E.tests[i], baselineOf() && baselineOf().results.find(r => r.test_id === E.tests[i].testId)); saveDraft(E); }

  async function persist(andWrite) {
    collectSetup();
    const out = $('#out');
    const problems = [];
    if (!E.ev.staff_id) problems.push('Pick who’s testing (top of Setup).');
    E.tests.forEach((t, i) => { if (!t.skipped) { const p = validateRow({ testId: t.testId, values: t.values, failed: t.failed, extra: t.extra }); if (p.length) problems.push(`${String(i + 1).padStart(2, '0')} ${TESTS[t.testId].name}: ${p[0]}`); } });
    if (E.ev.eval_date > todayISO()) problems.unshift('The test date is in the future.');
    const log = (E.ev.session_log || []).map(r => ({ exercise: String(r.exercise || '').trim(), sets: String(r.sets ?? '').trim(), reps: String(r.reps ?? '').trim(), weight: String(r.weight ?? '').trim() }))
      .filter(r => r.exercise || r.sets || r.reps || r.weight);
    log.forEach(r => {
      const nm = r.exercise || 'A session log row';
      if (!r.exercise) problems.push('Session log: a row has numbers but no exercise name.');
      else if (!r.reps && !r.weight) problems.push(`Session log: add reps or weight for ${nm}.`);
      if (r.sets && !/^\d{1,2}$/.test(r.sets)) problems.push(`Session log: sets for ${nm} should be a whole number.`);
      if (r.reps && !/^\d{1,3}(\s*(s|sec|m|yd))?$/i.test(r.reps)) problems.push(`Session log: reps for ${nm} should be a number (or seconds like 30s).`);
      if (r.weight && !/^(bw|\d{1,4}(\.\d)?)$/i.test(r.weight)) problems.push(`Session log: weight for ${nm} should be pounds (a number) or BW.`);
    });
    if (problems.length) { out.innerHTML = `<div class="msg err" role="alert">Fix these before saving:<ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`; return; }
    if (!E.tests.some(t => !t.skipped)) { out.innerHTML = errBox('Record at least one test.'); return; }
    rememberStaff(E.ev.staff_id);
    const a = age();
    const results = E.tests.filter(t => !t.skipped).map((t, i) => {
      const T = TESTS[t.testId];
      const r = T.stations ? { status: 'tracked', band: null } : rate({ age: a, sex: client.sex, pronouns: client.pronouns }, { testId: t.testId, values: t.values, failed: t.failed, modified: t.modified });
      const vals = t.failed ? {} : Object.fromEntries(Object.entries(t.values).filter(([, v]) => v !== '' && v != null));
      return { sort: i, test_id: t.testId, failed: !!t.failed, extra: t.extra || null, modified: !!t.modified && !t.failed, setting: t.setting || '', vals,
        display: t.failed ? 'Not yet' : displayResult(t.testId, vals), status: r.status, band: r.band };
    });
    const ev = { ...E.ev, session_log: log.map(r => ({ ...r, sets: r.sets ? Number(r.sets) : null, weight: /^bw$/i.test(r.weight) ? 'BW' : r.weight ? Number(r.weight) : null })), age_years: a, skipped: E.tests.filter(t => t.skipped).map(t => ({ test_id: t.testId, reason: t.skipReason })) };
    delete ev._results;
    // Changing results after writing means the text is out of date.
    if (ev.report && (ev.report.tests || []).length !== results.length) { ev.report = null; ev.status = 'draft'; }
    const btns = $$('.sticky-actions button'); btns.forEach(b => b.disabled = true);
    try {
      const saved = await store.saveEvaluation(ev, results);
      clearDraft(E.key);
      if (andWrite) location.hash = `#/review/${saved.id}?write`;
      else { out.innerHTML = '<div class="msg ok">Saved.</div>'; if (!E.ev.id) location.hash = `#/eval/${saved.id}`; }
    } catch (e) { out.innerHTML = errBox(e); }
    btns.forEach(b => b.disabled = false);
  }

  render();
}

// ── Review, edit and send ────────────────────────────────────────────────────
async function viewReview(id) {
  const e = await store.evaluation(id);
  const client = e.client;
  const history = await store.clientEvaluations(client.id);
  const base = e.baseline_id ? history.find(h => h.id === e.baseline_id) : null;
  const loaded = { evaluation: e, client, results: e.results, baseline: base ? { evaluation: base, results: base.results } : null, profile: staffById(e.staff_id) };
  const signer = staffById(e.staff_id);
  let report = e.report || null;
  let notice = '';

  const draw = () => {
    const data = assembleReportData({ ...loaded, report: report || {} });
    shell('#/', `<p class="hint" style="margin:0"><a href="#/client/${client.id}">${esc(client.name)}</a> · <a href="#/eval/${id}">Edit results</a></p>
      <div class="actions" style="justify-content:space-between"><h1>Review report</h1><span class="chip ${e.status}">${STATUS[e.status]}</span></div>
      <p class="sub">Read and edit every paragraph. The preview is exactly what the PDF will look like. Download it and send it to the client yourself.</p>
      <div id="note" aria-live="polite">${notice ? `<div class="msg warn">${esc(notice)}</div>` : ''}</div>
      <div class="review">
        <div class="stack" id="editor">${report ? editorHTML(data) : `<div class="card"><p>No text yet.</p><button class="btn primary" id="write">Write report</button></div>`}</div>
        <div class="preview-wrap"><iframe id="pv" title="Report preview"></iframe></div>
      </div>
      <div class="sticky-actions"><div id="out" aria-live="polite"></div><div class="actions">
        ${report ? `<button class="btn primary" id="dl">Download PDF</button><button class="btn" id="rewrite">Rewrite with AI</button>` : ''}
      </div></div>`);
    preview(data); warnings(data);
    const w = $('#write'); if (w) w.onclick = write;
    const rw = $('#rewrite'); if (rw) rw.onclick = () => { if (confirm('Replace all the text with a fresh draft? Your edits will be lost.')) write(); };
    $$('#editor textarea').forEach(t => t.addEventListener('input', () => { readEditor(); const d = assembleReportData({ ...loaded, report }); schedulePreview(d); warnings(d); }));
    const sd = $('#send'); if (sd) sd.onclick = send;
    const dl = $('#dl'); if (dl) dl.onclick = download;
  };

  function editorHTML(data) {
    const ta = (k, i, v, rows = 4) => `<textarea data-k="${k}" data-i="${i}" rows="${rows}">${esc(v)}</textarea>`;
    return `<section class="card stack"><h2>Why we test</h2>${(report.why_we_test || []).map((p, i) => ta('why_we_test', i, p, 5)).join('')}</section>
      <section class="card stack"><h2>The full breakdown</h2>${data.tests.map((t, i) => `<div><label class="para-label">${t.number} · ${esc(t.name)} — <span class="res">${esc(t.result)}</span>
        ${t.failed ? ' <span class="band fail">FAIL</span>' : t.rating && t.rating.status !== 'tracked' ? ` <span class="band ${t.rating.status}" title="${t.printComparison ? 'Printed on the report' : 'Shown to you only'}">${esc(t.rating.label)}</span>` : ''}</label>${ta('tests', i, report.tests[i] || '')}</div>`).join('')}</section>
      <section class="card stack"><h2>Coach’s focus</h2>${(report.coach_focus || []).map((p, i) => ta('coach_focus', i, p, 5)).join('')}
        <p class="hint">Signed: ${esc([signer.full_name, signer.credential].filter(Boolean).join(', ')) || '<b>No tester picked</b>'} — Total Form Fitness, White Plains</p></section>
      <div id="warn"></div>`;
  }

  function readEditor() {
    const r = { why_we_test: [], tests: [], coach_focus: [], source: report.source };
    $$('#editor textarea').forEach(t => { r[t.dataset.k][+t.dataset.i] = t.value; });
    report = r;
  }

  let pvTimer = null;
  function schedulePreview(d) { clearTimeout(pvTimer); pvTimer = setTimeout(() => preview(d), 400); }
  function preview(d) {
    const f = $('#pv'); if (!f) return;
    f.srcdoc = buildReportHTML(d, { placeholders: true });
    const wrap = f.parentElement; const scale = Math.min(1, wrap.clientWidth / 860);
    f.style.transform = `scale(${scale})`; f.style.height = `${wrap.clientHeight / scale}px`;
  }
  function warnings(d) {
    const box = $('#warn'); if (!box || !report) return;
    const w = numberWarnings(d, report);
    const empty = (report.tests || []).filter(p => !String(p || '').trim()).length;
    box.innerHTML = (w.length ? `<div class="msg warn"><b>Check these numbers.</b> They aren’t in this client’s results, so make sure they’re right before sending:<ul class="warnings">${w.map(x => `<li>${esc(x.where)}: <b>${esc(x.number)}</b></li>`).join('')}</ul></div>` : '<div class="msg ok">Every number in the text matches the client’s results.</div>')
      + (empty ? `<div class="msg err">${empty} paragraph${empty > 1 ? 's are' : ' is'} empty.</div>` : '');
  }

  async function saveEdits() { if (report) { readEditor(); await store.saveReport(id, report); e.report = report; if (e.status === 'draft') e.status = 'review'; } }

  async function write() {
    $('#note').innerHTML = '<div class="msg"><span class="spinner"></span> Writing the report… about 15 seconds.</div>';
    $$('button').forEach(b => b.disabled = true);
    try {
      const r = await store.generate(id);
      report = r.report; notice = r.notice || ''; e.status = 'review';
      draw();
    } catch (err) { $('#note').innerHTML = errBox(err); $$('button').forEach(b => b.disabled = false); }
  }

  async function send() {
    const out = $('#out');
    readEditor();
    if ((report.tests || []).some(p => !String(p || '').trim())) { out.innerHTML = errBox('Fill in every paragraph before sending.'); return; }
    $$('.sticky-actions button').forEach(b => b.disabled = true);
    out.innerHTML = '<div class="msg"><span class="spinner"></span> Making the PDF and emailing it…</div>';
    try {
      await saveEdits();
      const r = await store.send(id);
      e.status = 'sent';
      app.querySelector('main').innerHTML = `<div class="big-ok"><div class="stamp">Sent</div><h1>On its way</h1>
        <p class="sub" style="margin:8px auto 24px">${r.demo ? 'Demo mode: nothing was emailed.' : `The PDF was emailed to ${esc(r.sentTo.join(', '))}. Check your inbox in about a minute.`}</p>
        <div class="actions" style="justify-content:center"><a class="btn primary" href="#/">Back to evaluations</a><a class="btn" href="#/review/${id}">View report</a></div></div>`;
    } catch (err) {
      e.status = 'failed'; e.error = err.message;
      out.innerHTML = `${errBox(err)}<p class="hint">Your report is saved. Press Send again, or Download the PDF.</p>`;
      $$('.sticky-actions button').forEach(b => b.disabled = false);
      const sd = $('#send'); if (sd) sd.textContent = 'Send again';
    }
  }

  async function download() {
    const btn = $('#dl'); const label = btn.textContent; btn.disabled = true; btn.textContent = 'Making PDF…';
    try {
      await saveEdits();
      const blob = await store.pdf(id);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = store.demo ? 'Demo_Post_Evaluation_Report.html' : reportFileName(client.name);
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (e.status !== 'sent') { await store.markDownloaded(id); e.status = 'sent'; e.sent_at = new Date().toISOString(); }
      const chip = $('h1 + .chip'); if (chip) { chip.className = 'chip sent'; chip.textContent = STATUS.sent; }
      $('#out').innerHTML = '<div class="msg ok">PDF downloaded. Send it to the client however you like.</div>';
    } catch (err) { $('#out').innerHTML = errBox(err); }
    btn.disabled = false; btn.textContent = label;
  }

  draw();
  if (!report && /\?write/.test(location.hash)) write();
}

// ── Training hub: dashboard, workout log, exercises ──────────────────────────
const KIND_LABEL = { weight: 'Weighted', bodyweight: 'Bodyweight', time: 'Timed', distance: 'Distance' };
const WDRAFT = 'tff-workout-draft';
const readWDraft = () => { try { return JSON.parse(localStorage.getItem(WDRAFT) || 'null'); } catch { return null; } };
const saveWDraft = w => { try { localStorage.setItem(WDRAFT, JSON.stringify(w)); } catch {} };
const clearWDraft = () => { try { localStorage.removeItem(WDRAFT); } catch {} };
let pendingDraft = null, pendingNotice = '';
const me = () => { const s = staffById(lastStaff()); return s.id && s.active !== false ? s : null; };
const firstOf = n => String(n || '').split(' ')[0];
const monthKey = d => String(d).slice(0, 7);
const shortDate = d => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function whoPicker(current) {
  const active = staffList.filter(s => s.active);
  return `<div class="field whoami"><label for="me">You are</label><select id="me"><option value="">Choose your name…</option>${active.map(s => `<option value="${s.id}"${current && s.id === current.id ? ' selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></div>`;
}
function wireWho(after) { const s = $('#me'); if (s) s.onchange = () => { rememberStaff(s.value); after(); }; }

async function viewDashboard() {
  const t = me();
  const [clients, idx, evs] = await Promise.all([store.clients(), store.workoutIndex(), store.evaluations()]);
  const mine = t ? clients.filter(c => c.trainer_id === t.id) : [];
  const unassigned = clients.filter(c => !c.trainer_id).length;
  const thisMonth = monthKey(todayISO());
  const byClient = {};
  idx.forEach(w => { (byClient[w.client_id] = byClient[w.client_id] || []).push(w); });
  const lastEval = {};
  evs.forEach(e => { const cid = e.client && e.client.id; if (cid && (!lastEval[cid] || e.eval_date > lastEval[cid].eval_date)) lastEval[cid] = e; });
  const mySessions = t ? idx.filter(w => w.staff_id === t.id) : [];
  const nameOf = id => (clients.find(c => c.id === id) || {}).name || 'Client';
  const row = c => {
    const ws = byClient[c.id] || [];
    const month = ws.filter(w => monthKey(w.workout_date) === thisMonth).length;
    const le = lastEval[c.id];
    const meta = [ws.length ? `Last session ${shortDate(ws[0].workout_date)}` : 'No sessions logged', `${month} this month`, le ? `${le.eval_type} ${shortDate(le.eval_date)}` : 'No evaluation yet'].join(' · ');
    return `<li data-n="${esc(c.name.toLowerCase())}"><div><div class="who">${esc(c.name)}</div><div class="meta">${esc(meta)}</div></div><div></div><div></div>
      <div class="actions"><a class="btn small primary" href="#/workout/new/${c.id}">Log workout</a><a class="btn small" href="#/client/${c.id}">Open</a></div></li>`;
  };
  shell('#/', `<div class="dash-head"><h1>${t ? `${esc(firstOf(t.full_name))}’s dashboard` : 'Dashboard'}</h1>${whoPicker(t)}</div>
    ${t ? '' : '<p class="sub">Pick your name once on this device. Your clients and the sessions you log show up here.</p>'}
    ${(() => { const d = readWDraft(); if (!d || !(d.entries || []).length) return ''; const who = (clients.find(c => c.id === d.client_id) || {}).name;
      return `<div class="msg warn" role="status">You have a session that isn’t saved yet${who ? ` for ${esc(who)}` : ''}. <a href="#/log">Continue checking it</a> · <button type="button" class="btn link" id="dropdraft">Discard it</button></div>`; })()}
    <section class="card stack" aria-labelledby="h-say"><h2 id="h-say">Log a session</h2>
      <div class="field"><label for="say">Say or type what you did</label>
        <textarea id="say" rows="4" placeholder="e.g. Session with Wendy today. Cable rows, 3 sets of 12 at 20 lb. Walking lunges, 3 sets of 20 steps, bodyweight."></textarea>
        <span class="hint">On a phone, tap the microphone on the keyboard and just talk. You check everything before it saves.</span></div>
      <div class="actions"><button class="btn primary" type="button" id="read">Read it</button><a class="btn" href="#/log">Enter by hand</a></div>
      <div id="out" aria-live="polite"></div>
    </section>
    ${t ? `<div class="actions" style="justify-content:space-between;margin-top:28px"><h2>My clients (${mine.length})</h2>${mine.length > 6 ? '<div class="field" style="min-width:220px"><label for="q">Search</label><input id="q" type="search"></div>' : ''}</div>
      ${mine.length ? `<ul class="list" id="cl">${mine.map(row).join('')}</ul>` : '<div class="empty card">No clients are assigned to you yet. Open a client and pick you as their main trainer.</div>'}
      ${unassigned ? `<p class="hint" style="margin-top:12px">${unassigned} client${unassigned === 1 ? ' has' : 's have'} no main trainer yet. <a href="#/clients">See clients</a></p>` : ''}
      <h2 style="margin-top:28px">Your recent sessions</h2>
      ${mySessions.length ? `<ul class="list">${mySessions.slice(0, 8).map(w => `<li><div><div class="who">${esc(nameOf(w.client_id))}</div><div class="meta">${esc(longDate(w.workout_date))}</div></div><div></div><div></div><div class="actions"><a class="btn small" href="#/workout/${w.id}">Open</a></div></li>`).join('')}</ul>` : '<p class="hint">Sessions you log will show here.</p>'}` : ''}`);
  wireWho(viewDashboard);
  const dd = $('#dropdraft'); if (dd) dd.onclick = () => { if (confirm('Discard the unsaved session?')) { clearWDraft(); viewDashboard(); } };
  const q = $('#q'); if (q) q.oninput = () => { const v = q.value.toLowerCase(); $$('#cl li').forEach(li => { li.hidden = !li.dataset.n.includes(v); }); };
  $('#read').onclick = async () => {
    const text = $('#say').value.trim();
    if (!text) { $('#out').innerHTML = errBox('Say or type what the client did first.'); return; }
    const b = $('#read'); b.disabled = true; b.textContent = 'Reading…';
    try {
      const r = await store.readWorkout(text, t ? t.id : '', todayISO());
      pendingDraft = r.draft; pendingNotice = r.notice || (r.source === 'built-in' ? 'The AI reader wasn’t available, so the built-in reader filled this in. Check it carefully.' : '');
      location.hash = '#/log';
    } catch (e) { $('#out').innerHTML = errBox(e); b.disabled = false; b.textContent = 'Read it'; }
  };
}

function entriesFromSets(sets) {
  const by = new Map();
  [...sets].sort((a, b) => a.sort - b.sort || a.set_no - b.set_no).forEach(s => {
    if (!by.has(s.sort)) by.set(s.sort, { said: '', exercise_id: s.exercise_id, sets: [] });
    by.get(s.sort).sets.push({ reps: s.reps, weight_lb: s.weight_lb == null ? null : Number(s.weight_lb), seconds: s.seconds, distance_yd: s.distance_yd == null ? null : Number(s.distance_yd) });
  });
  return [...by.values()];
}

async function viewWorkout({ id, clientId, fromDraft }) {
  const [clients, exercises] = await Promise.all([store.clients(), store.exercises()]);
  const t = me();
  let W, notice = '';
  if (id) {
    const w = await store.workout(id);
    W = { id: w.id, client_id: w.client_id, staff_id: w.staff_id, workout_date: w.workout_date, notes: w.notes || '', said: w.said || '', entries: entriesFromSets(w.sets) };
  } else if (fromDraft && (pendingDraft || readWDraft())) {
    W = pendingDraft || readWDraft(); notice = pendingNotice; pendingDraft = null; pendingNotice = '';
    W.notes = W.notes || '';
  } else {
    W = { client_id: clientId || '', staff_id: t ? t.id : '', workout_date: todayISO(), notes: '', said: '', entries: [] };
  }
  if (!W.staff_id && t) W.staff_id = t.id;
  if (W.client_id && !clients.some(c => c.id === W.client_id)) { try { const c = await store.client(W.client_id); if (c) clients.push(c); } catch {} }
  const exById = Object.fromEntries(exercises.map(e => [e.id, e]));
  // The client's earlier workouts, for "Last time" under each exercise.
  let past = { clientId: '', list: [] };
  const loadPast = async () => {
    if (!W.client_id) { past = { clientId: '', list: [] }; return; }
    if (past.clientId === W.client_id) return;
    try { past = { clientId: W.client_id, list: await store.clientWorkouts(W.client_id) }; } catch { past = { clientId: W.client_id, list: [] }; }
  };
  const lastTime = exId => {
    for (const w of past.list) {
      if (w.id === W.id || (W.workout_date && w.workout_date > W.workout_date)) continue;
      const sets = w.sets.filter(x => x.exercise_id === exId).sort((a, b) => a.set_no - b.set_no)
        .map(x => ({ reps: x.reps, weight_lb: x.weight_lb == null ? null : Number(x.weight_lb), seconds: x.seconds, distance_yd: x.distance_yd == null ? null : Number(x.distance_yd) }));
      if (sets.length) return { date: w.workout_date, sets };
    }
    return null;
  };
  const lastLine = en => {
    const lt = en.exercise_id && lastTime(en.exercise_id);
    if (!lt) return en.exercise_id && W.client_id ? '<p class="last hint">First time logging this for them.</p>' : '';
    const ex = exById[en.exercise_id];
    const top = arr => Math.max(...arr.map(x => (x.weight_lb == null ? -1 : Number(x.weight_lb))));
    const nowTop = top(en.sets), thenTop = top(lt.sets);
    let cmp = '';
    if (nowTop >= 0 && thenTop >= 0 && nowTop !== thenTop) cmp = ` · <b class="${nowTop > thenTop ? 'up' : 'down'}">Top weight ${thenTop} → ${nowTop} lb (${nowTop > thenTop ? '+' : ''}${Math.round((nowTop - thenTop) * 10) / 10})</b>`;
    else if (nowTop < 0 && thenTop < 0) {
      const best = arr => Math.max(...arr.map(x => Number(x.reps ?? x.seconds ?? x.distance_yd ?? -1)));
      const b1 = best(en.sets), b0 = best(lt.sets);
      if (b1 >= 0 && b0 >= 0 && b1 !== b0) cmp = ` · <b class="${b1 > b0 ? 'up' : 'down'}">Best set ${b0} → ${b1}</b>`;
    }
    return `<p class="last">Last time · ${esc(shortDate(lt.date))}: ${esc(entrySummary('', lt.sets).trim())}${cmp}</p>`;
  };
  const kindOf = en => (exById[en.exercise_id] || {}).kind || 'weight';
  const keep = () => { if (!W.id) saveWDraft(W); };

  const numIn = v => (v == null || v === '' ? '' : String(v));
  const wIn = (s, kind) => (s.weight_lb === undefined ? '' : s.weight_lb === null ? (kind === 'weight' ? 'BW' : '') : String(s.weight_lb));
  const secsIn = v => (v == null ? '' : v >= 60 && v % 1 === 0 ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : String(v));

  function entryCard(en, i) {
    const ex = exById[en.exercise_id];
    const kind = kindOf(en);
    const showReps = kind !== 'time' && kind !== 'distance' || en.sets.some(s => s.reps != null);
    const showTime = kind === 'time' || en.sets.some(s => s.seconds != null);
    const showDist = kind === 'distance' || en.sets.some(s => s.distance_yd != null);
    const opts = exercises.filter(e => e.active !== false || e.id === en.exercise_id).map(e => `<option value="${e.id}"${e.id === en.exercise_id ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
    const head = `<div class="trow-head"><span class="trow-num">${String(i + 1).padStart(2, '0')}</span>
      <div class="field" style="flex:1"><label for="ex${i}">Exercise${en.said ? ` <span class="hint">· heard “${esc(en.said)}”</span>` : ''}</label>
        <select id="ex${i}" data-ex="${i}"${ex ? '' : ' aria-invalid="true"'}><option value="">Choose…</option>${opts}<option value="__new">+ Add a new exercise…</option></select></div>
      <button class="btn small" type="button" data-delex="${i}" aria-label="Remove ${esc(ex ? ex.name : 'this exercise')}">Remove</button></div>`;
    const newForm = en._new ? `<div class="newex"><div class="field"><label for="nn${i}">New exercise name</label><input id="nn${i}" value="${esc(en._newName ?? (en.said ? en.said.charAt(0).toUpperCase() + en.said.slice(1) : ''))}"></div>
      <div class="field"><label for="nk${i}">Type</label><select id="nk${i}">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <button class="btn small primary" type="button" data-addex="${i}">Add to the list</button></div>` : '';
    const cols = [showReps && 'Reps', showTime && 'Time (s)', showDist && 'Distance (yd)', 'Weight (lb)'].filter(Boolean);
    const rows = en.sets.map((s, k) => `<tr><th scope="row">${k + 1}</th>
      ${showReps ? `<td><input aria-label="Set ${k + 1} reps" inputmode="numeric" data-s="${i}:${k}:reps" value="${esc(numIn(s.reps))}"${[s.reps, s.seconds, s.distance_yd].every(v => v == null) ? ' aria-invalid="true"' : ''}></td>` : ''}
      ${showTime ? `<td><input aria-label="Set ${k + 1} time" data-s="${i}:${k}:seconds" placeholder="45 or 1:30" value="${esc(secsIn(s.seconds))}"></td>` : ''}
      ${showDist ? `<td><input aria-label="Set ${k + 1} distance" inputmode="decimal" data-s="${i}:${k}:distance_yd" value="${esc(numIn(s.distance_yd))}"></td>` : ''}
      <td><input aria-label="Set ${k + 1} weight" data-s="${i}:${k}:weight_lb" placeholder="${kind === 'weight' ? 'lb or BW' : 'BW'}" value="${esc(wIn(s, kind))}"${kind === 'weight' && s.weight_lb === undefined ? ' aria-invalid="true"' : ''}></td>
      <td><button class="btn link" type="button" data-delset="${i}:${k}" aria-label="Remove set ${k + 1}">✕</button></td></tr>`).join('');
    return `<div class="trow">${head}${newForm}${lastLine(en)}
      <table class="sets"><thead><tr><th>Set</th>${cols.map(c => `<th>${c}</th>`).join('')}<th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="actions"><button class="btn small" type="button" data-addset="${i}">+ Add set</button></div></div>`;
  }

  const render = () => {
    const opts = W.client_options && W.client_options.length ? W.client_options : [];
    const sortedClients = [...clients].sort((a, b) => (opts.includes(b.id) - opts.includes(a.id)) || ((b.trainer_id === W.staff_id) - (a.trainer_id === W.staff_id)) || a.name.localeCompare(b.name));
    const problems = workoutProblems({ ...W, today: todayISO() }, exercises);
    shell('#/', `<h1>${W.id ? 'Workout' : W.said ? 'Check the session' : 'Log a workout'}</h1>
      ${notice ? `<div class="msg warn">${esc(notice)}</div>` : ''}
      ${W.said ? `<details class="proto"><summary>What you said</summary><p>${esc(W.said)}</p></details>` : ''}
      <section class="card stack"><div class="grid3">
        <div class="field"><label for="wc">Client</label><select id="wc"${W.client_id ? '' : ' aria-invalid="true"'}><option value="">Choose…</option>${sortedClients.map(c => `<option value="${c.id}"${c.id === W.client_id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          ${!W.client_id && W.client_said ? `<span class="hint">Heard “${esc(W.client_said)}”${opts.length > 1 ? ` · ${opts.length} clients match` : ' · no client by that name'}</span>` : ''}</div>
        <div class="field"><label for="wd">Date</label><input id="wd" type="date" value="${esc(W.workout_date || '')}" max="${todayISO()}"></div>
        <div class="field"><label for="ws">Trained by</label><select id="ws"><option value="">Choose…</option>${staffList.filter(s => s.active || s.id === W.staff_id).map(s => `<option value="${s.id}"${s.id === W.staff_id ? ' selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></div>
      </div>
      ${!W.id ? `<div class="field"><label for="also">Same workout for others too (partner or group session)</label>
        <div class="also">${(W.also_ids || []).map(cid => `<span class="chip-also">${esc((clients.find(c => c.id === cid) || {}).name || 'Client')} <button type="button" class="btn link" data-unalso="${cid}" aria-label="Don’t save for ${esc((clients.find(c => c.id === cid) || {}).name || 'this client')}">✕</button></span>`).join('')}
        <select id="also"><option value="">Add a client…</option>${sortedClients.filter(c => c.id !== W.client_id && !(W.also_ids || []).includes(c.id)).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        ${(W.also_ids || []).length && W.said ? '<span class="hint">Heard more than one client, so they’re added here. Remove anyone who wasn’t there.</span>' : ''}</div>` : ''}
      ${!W.id && W.client_id && !W.entries.length ? '<div class="actions"><button class="btn" type="button" id="repeat">Repeat last workout</button></div>' : ''}</section>
      <section id="entries">${W.entries.map(entryCard).join('')}</section>
      <div class="actions"><button class="btn" type="button" id="addex">+ Add exercise</button></div>
      <section class="card stack" style="margin-top:20px"><div class="field"><label for="wn">Notes (optional)</label><textarea id="wn" rows="2">${esc(W.notes || '')}</textarea></div></section>
      <div class="sticky-actions"><div id="out" aria-live="polite">${problems.length ? `<div class="msg warn">Before saving:<ul>${problems.slice(0, 6).map(p => `<li>${esc(p)}</li>`).join('')}</ul>${problems.length > 6 ? `<span class="hint">and ${problems.length - 6} more</span>` : ''}</div>` : '<div class="msg ok">Ready to save.</div>'}</div>
        <div class="actions"><button class="btn primary" type="button" id="wsave"${problems.length ? ' disabled' : ''}>Save workout</button>
        ${W.id ? '<button class="btn link" type="button" id="wdel">Delete workout</button>' : '<button class="btn link" type="button" id="wdiscard">Discard</button>'}</div></div>`);
    wire();
  };
  const rerender = () => { keep(); render(); };

  function parseCell(field, raw, kind) {
    const v = String(raw).trim();
    if (field === 'weight_lb') {
      if (!v) return kind === 'weight' ? undefined : null;
      if (/^bw$|^body/i.test(v)) return null;
      const n = Number(v.replace(/lbs?$/i, '').trim()); return Number.isFinite(n) && n >= 0 ? n : undefined;
    }
    if (!v) return null;
    if (field === 'seconds') { const m = v.match(/^(\d+):(\d{1,2})$/); if (m) return Number(m[1]) * 60 + Number(m[2]); }
    const n = Number(v); return Number.isFinite(n) && n >= 0 ? (field === 'distance_yd' ? n : Math.round(n)) : null;
  }

  function wire() {
    $('#wc').onchange = async () => { W.client_id = $('#wc').value; W.also_ids = (W.also_ids || []).filter(x => x !== W.client_id); await loadPast(); rerender(); };
    $('#wd').onchange = () => { W.workout_date = $('#wd').value; rerender(); };
    $('#ws').onchange = () => { W.staff_id = $('#ws').value; rerender(); };
    $('#wn').oninput = () => { W.notes = $('#wn').value; keep(); };
    const also = $('#also'); if (also) also.onchange = () => { if (also.value) { W.also_ids = [...(W.also_ids || []), also.value]; rerender(); } };
    $$('[data-unalso]').forEach(b => b.onclick = () => { W.also_ids = (W.also_ids || []).filter(x => x !== b.dataset.unalso); rerender(); });
    const rep = $('#repeat'); if (rep) rep.onclick = async () => {
      await loadPast();
      if (!past.list.length) { $('#out').innerHTML = '<div class="msg warn">No earlier workout for this client yet.</div>'; return; }
      W.entries = entriesFromSets(past.list[0].sets); rerender();
    };
    $('#addex').onclick = () => { W.entries.push({ said: '', exercise_id: '', sets: [{ reps: null, weight_lb: undefined, seconds: null, distance_yd: null }] }); rerender(); const s = $(`#ex${W.entries.length - 1}`); if (s) s.focus(); };
    $$('[data-ex]').forEach(s => s.onchange = () => {
      const en = W.entries[+s.dataset.ex];
      if (s.value === '__new') { en._new = true; en.exercise_id = ''; }
      else { en._new = false; en.exercise_id = s.value; const k = kindOf(en); en.sets.forEach(x => { if (k !== 'weight' && x.weight_lb === undefined) x.weight_lb = null; }); }
      rerender();
    });
    $$('[data-addex]').forEach(b => b.onclick = async () => {
      const i = +b.dataset.addex, en = W.entries[i];
      const name = $(`#nn${i}`).value.trim(); const kind = $(`#nk${i}`).value;
      if (!name) return;
      try {
        const ex = await store.saveExercise({ name, kind, aliases: en.said && norm(en.said) !== norm(name) ? [en.said.toLowerCase()] : [] });
        exercises.push(ex); exById[ex.id] = ex; en.exercise_id = ex.id; en._new = false; rerender();
      } catch (e) { $('#out').innerHTML = errBox(e); }
    });
    $$('[data-delex]').forEach(b => b.onclick = () => { W.entries.splice(+b.dataset.delex, 1); rerender(); });
    $$('[data-addset]').forEach(b => b.onclick = () => { const en = W.entries[+b.dataset.addset]; const last = en.sets[en.sets.length - 1]; en.sets.push(last ? { ...last } : { reps: null, weight_lb: kindOf(en) === 'weight' ? undefined : null, seconds: null, distance_yd: null }); rerender(); });
    $$('[data-delset]').forEach(b => b.onclick = () => { const [i, k] = b.dataset.delset.split(':').map(Number); W.entries[i].sets.splice(k, 1); rerender(); });
    $$('[data-s]').forEach(inp => inp.addEventListener('change', () => {
      const [i, k, field] = inp.dataset.s.split(':'); const en = W.entries[+i];
      const v = parseCell(field, inp.value, kindOf(en));
      en.sets[+k][field] = v;
      // Fill down: the same number goes into the empty boxes below it, the way trainers usually mean it.
      if (v !== undefined) en.sets.slice(+k + 1).forEach(x => { if (x[field] == null && !(field === 'weight_lb' && x[field] === null)) x[field] = v; });
      rerender();
    }));
    $('#wsave').onclick = async () => {
      if (workoutProblems({ ...W, today: todayISO() }, exercises).length) return;
      const sets = W.entries.flatMap((en, i) => en.sets.map((s, k) => ({ exercise_id: en.exercise_id, sort: i, set_no: k + 1,
        reps: s.reps ?? null, weight_lb: s.weight_lb ?? null, seconds: s.seconds ?? null, distance_yd: s.distance_yd ?? null })));
      const b = $('#wsave'); b.disabled = true;
      try {
        await store.saveWorkout(W, sets);
        for (const cid of (W.also_ids || []).filter(x => x && x !== W.client_id)) await store.saveWorkout({ ...W, id: undefined, client_id: cid }, sets);
        if (W.staff_id) rememberStaff(W.staff_id);
        clearWDraft(); location.hash = `#/client/${W.client_id}`;
      } catch (e) { $('#out').innerHTML = errBox(e); b.disabled = false; }
    };
    const del = $('#wdel'); if (del) del.onclick = async () => { if (!confirm('Delete this workout? This can’t be undone.')) return; await store.deleteWorkout(W.id); location.hash = `#/client/${W.client_id}`; };
    const dis = $('#wdiscard'); if (dis) dis.onclick = () => { clearWDraft(); location.hash = '#/'; };
  }
  if (!W.id && (W.said || W.entries.length)) keep();
  await loadPast();
  render();
}

async function viewExercises() {
  const list = await store.exercises();
  const groups = Object.keys(KIND_LABEL).map(k => [k, list.filter(e => e.kind === k)]).filter(([, l]) => l.length);
  shell('#/exercises', `<h1>Exercises</h1>
    <p class="sub">The shared list every workout uses, so stats add up across trainers. “Also called” teaches the reader other ways people say it.</p>
    <form id="f" class="card stack" style="max-width:760px"><h2 id="fh">Add an exercise</h2><input type="hidden" id="eid">
      <div class="grid2"><div class="field"><label for="en">Name</label><input id="en" required></div>
        <div class="field"><label for="ek">Type</label><select id="ek">${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div></div>
      <div class="field"><label for="ea">Also called (comma-separated)</label><input id="ea" placeholder="e.g. rows, cable rows"></div>
      <label class="check"><input type="checkbox" id="eact" checked> On the list (untick to retire it; past workouts keep it)</label>
      <div class="actions"><button class="btn primary" type="submit">Save</button></div><div id="out"></div></form>
    ${groups.map(([k, l]) => `<h2 style="margin-top:28px">${KIND_LABEL[k]} (${l.length})</h2><ul class="list">${l.map(e => `<li>
      <div><div class="who">${esc(e.name)}${e.active === false ? ' <span class="chip draft">Retired</span>' : ''}</div><div class="meta">${e.aliases && e.aliases.length ? `Also: ${esc(e.aliases.join(', '))}` : ''}</div></div><div></div><div></div>
      <div class="actions"><button class="btn small" type="button" data-edit="${e.id}">Edit</button></div></li>`).join('')}</ul>`).join('')}`);
  $$('[data-edit]').forEach(b => b.onclick = () => {
    const e = list.find(x => x.id === b.dataset.edit);
    $('#eid').value = e.id; $('#en').value = e.name; $('#ek').value = e.kind; $('#ea').value = (e.aliases || []).join(', '); $('#eact').checked = e.active !== false;
    $('#fh').textContent = 'Edit exercise'; $('#en').focus(); window.scrollTo(0, 0);
  });
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const row = { id: $('#eid').value || undefined, name: $('#en').value.trim(), kind: $('#ek').value, aliases: $('#ea').value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean), active: $('#eact').checked };
    if (!row.name) { $('#out').innerHTML = errBox('Add a name.'); return; }
    try { await store.saveExercise(row); viewExercises(); } catch (e) { $('#out').innerHTML = errBox(e); }
  };
}

// ── Demo data ────────────────────────────────────────────────────────────────
async function seedDemo() {
  const eddy = await store.saveStaff({ full_name: 'Eddy Paez', credential: 'NASM-CPT', email: 'eddy@totalformfitness.com', active: true });
  for (const e of EXERCISE_LIST) await store.saveExercise({ ...e });
  await store.saveStaff({ full_name: 'Jordan Reyes', credential: 'CSCS', email: 'jordan@totalformfitness.com', active: true });
  const mila = await store.saveClient({ name: 'Mila Kostel', dob: '2012-06-15', sex: 'female', pronouns: 'she/her', sport: 'soccer', position: 'Midfielder', trainer_id: eddy.id });
  await store.saveClient({ name: 'Robert Hale', dob: '1954-03-02', sex: 'male', pronouns: 'he/him', sport: 'general', position: '', trainer_id: eddy.id });
  await store.saveClient({ name: 'Wendy Alvarez', dob: '1981-09-14', sex: 'female', pronouns: 'she/her', sport: 'general', position: '', trainer_id: eddy.id });
  const vals = { grip: { r: 58, l: 54 }, broad_jump: { v: 62 }, situps: { v: 21 }, flexed_arm_hang: { v: 9.4 }, pushups_90: null, shuttle_10x5: { v: 21.3 }, shuttle_5105: { r: 5.6, l: 5.8 }, sprint_10_20: { s10: 2.05, s20: 3.62 }, copenhagen: { r: 28, l: 22 } };
  const a = ageOn(mila.dob, '2026-10-30');
  const results = Object.entries(vals).map(([tid, v], i) => {
    const failed = v == null;
    const extra = failed ? { version: 'easier', values: { v: 9 } } : null;
    const r = rate({ age: a, sex: 'female', pronouns: 'she/her' }, { testId: tid, values: v || {}, failed });
    return { sort: i, test_id: tid, failed, extra, modified: false, setting: '', vals: v || {}, display: failed ? 'Not yet' : displayResult(tid, v), status: r.status, band: r.band };
  });
  const ev = await store.saveEvaluation({ client_id: mila.id, staff_id: eddy.id, eval_date: '2026-10-30', eval_type: 'Baseline', baseline_id: null, age_years: a, sport: 'soccer', position: 'Midfielder',
    addons: ['sprint_10_20', 'copenhagen'], health_flags: [], warmup: '5 min bike, dynamic hips, 2 build-up runs', modifications: '', coach_notes: 'Main goal this season is a quicker first step. Old left ankle sprain from last spring, fully cleared.', next_checkin: 'a re-test after Session 10', skipped: [] }, results);
  await store.generate(ev.id);
  await store.send(ev.id);
  const ex = Object.fromEntries((await store.exercises()).map(e => [e.name, e.id]));
  const d = new Date(); d.setDate(d.getDate() - 3);
  const when = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sets = [['Goblet squat', 10, 30], ['Goblet squat', 10, 30], ['Goblet squat', 8, 35], ['Dumbbell row', 10, 20], ['Dumbbell row', 10, 20], ['Plank', null, null, 40]]
    .map(([n, reps, w, secs], k) => ({ exercise_id: ex[n], sort: n === 'Goblet squat' ? 0 : n === 'Dumbbell row' ? 1 : 2, set_no: 1, reps, weight_lb: w, seconds: secs ?? null, distance_yd: null }));
  ['Goblet squat', 'Dumbbell row', 'Plank'].forEach((n, i) => sets.filter(s => s.sort === i).forEach((s, k) => { s.set_no = k + 1; }));
  await store.saveWorkout({ client_id: mila.id, staff_id: eddy.id, workout_date: when, notes: '', said: '' }, sets);
  try { localStorage.setItem(LAST_STAFF, eddy.id); } catch {}
}

boot();
