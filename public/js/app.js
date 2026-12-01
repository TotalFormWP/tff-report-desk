// TFF Report Desk — the trainer website.
import {
  TESTS, SPORTS, GROUPS, HEALTH_FLAGS, SKIP_REASONS, STATIONS, STATION_SCORES, SETTINGS,
  groupFor, ageOn, battery, addonOptions, coreFor, minutesFor, rate, validate, parseField,
  displayResult, changeOf, scoreOf, fmtValue,
} from './catalog.js';
import { assembleReportData, buildReportHTML, esc, longDate, reportFileName } from './report.js';
import { numberWarnings } from './checks.js';
import { liveStore, demoStore } from './store.js';

const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const STATUS = { draft: 'Draft', review: 'Ready to review', sent: 'Sent', failed: 'Send failed' };
const SPORT_OPTS = Object.entries(SPORTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
const DEMO = new URLSearchParams(location.search).has('demo');

let store = null, sb = null, session = null, profile = null;

// ── Shell ────────────────────────────────────────────────────────────────────
function shell(active, inner) {
  const nav = [['#/', 'Evaluations'], ['#/clients', 'Clients'], ['#/profile', 'Profile']]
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
  if (DEMO) { store = demoStore(); profile = await store.profile(); await seedDemo(); window.addEventListener('hashchange', route); return route(); }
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
  sb.auth.onAuthStateChange((_e, s) => { const changed = !!s !== !!session; session = s; if (changed) { profile = null; route(); } });
  window.addEventListener('hashchange', route);
  route();
}

async function route() {
  if (!store.demo && !session) return viewSignIn();
  if (!profile) { try { profile = await store.profile(); } catch (e) { app.innerHTML = `<main>${errBox(e)}</main>`; return; } }
  if (!profile.full_name) return viewProfile(true);
  const h = location.hash || '#/';
  const m = h.match(/^#\/(\w+)(?:\/([\w-]+))?(?:\/([\w-]+))?/) || [];
  try {
    if (h === '#/' || h === '#') return await viewList();
    if (m[1] === 'clients') return await viewClients();
    if (m[1] === 'client') return await viewClient(m[2] === 'new' ? null : m[2]);
    if (m[1] === 'eval' && m[2] === 'new') return await viewEval({ clientId: m[3] });
    if (m[1] === 'eval') return await viewEval({ id: m[2] });
    if (m[1] === 'review') return await viewReview(m[2]);
    if (m[1] === 'profile') return viewProfile(false);
    location.hash = '#/';
  } catch (e) { shell('', errBox(e)); }
}

// ── Sign in / profile ────────────────────────────────────────────────────────
function viewSignIn() {
  app.innerHTML = `<main id="main" style="max-width:520px">
    <img src="logo.jpg" alt="" width="64" height="64" style="border-radius:10px">
    <h1 style="margin-top:16px">Report Desk</h1>
    <p class="sub">Sign in with your TFF email. We’ll email you a link, so there’s no password to remember.</p>
    <form id="f" class="card stack">
      <div class="field"><label for="em">Email</label><input id="em" type="email" autocomplete="email" required></div>
      <button class="btn primary" type="submit">Email me a sign-in link</button>
      <div id="out" aria-live="polite"></div>
    </form></main>`;
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const btn = $('#f button'); btn.disabled = true;
    const { error } = await sb.auth.signInWithOtp({ email: $('#em').value.trim(), options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
    btn.disabled = false;
    $('#out').innerHTML = error
      ? `<div class="msg err">${/not allowed|signups|not found/i.test(error.message) ? 'That email isn’t set up yet. Ask the owner to invite you.' : esc(error.message)}</div>`
      : '<div class="msg ok">Check your email and tap the link. You can close this tab.</div>';
  };
}

function viewProfile(first) {
  shell('#/profile', `<h1>${first ? 'Welcome' : 'Profile'}</h1>
    <p class="sub">${first ? 'Add your name and credential. They sign off every report you send.' : 'How your name appears at the end of every report.'}</p>
    <form id="f" class="card stack" style="max-width:560px">
      <div class="field"><label for="fn">Full name</label><input id="fn" required value="${esc(profile.full_name || '')}" placeholder="Eddy Paez"></div>
      <div class="field"><label for="cr">Credential</label><input id="cr" value="${esc(profile.credential || '')}" placeholder="NASM-CPT"></div>
      <p class="hint">Sign-off preview: <b id="pv"></b> — Total Form Fitness, White Plains</p>
      <button class="btn primary" type="submit">Save</button><div id="out"></div>
    </form>`);
  const pv = () => { $('#pv').textContent = [$('#fn').value, $('#cr').value].filter(Boolean).join(', '); };
  pv(); $('#fn').oninput = pv; $('#cr').oninput = pv;
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    try { await store.saveProfile({ full_name: $('#fn').value.trim(), credential: $('#cr').value.trim() }); profile = await store.profile(); location.hash = '#/'; route(); }
    catch (e) { $('#out').innerHTML = errBox(e); }
  };
}

// ── Evaluations list ─────────────────────────────────────────────────────────
async function viewList() {
  const [evs, trainers] = await Promise.all([store.evaluations(), profile.is_owner ? store.trainers() : []]);
  const tName = Object.fromEntries(trainers.map(t => [t.id, t.full_name]));
  shell('#/', `<div class="actions" style="justify-content:space-between"><h1>Evaluations</h1><a class="btn primary" href="#/clients">New evaluation</a></div>
    <p class="sub">Pick a client to start a baseline or re-test. Reports you’ve sent stay here with their status.</p>
    ${evs.length ? `<ul class="list">${evs.map(e => `<li>
      <div><div class="who">${esc(e.client?.name || '—')}</div><div class="meta">${esc(e.eval_type)} · ${esc(longDate(e.eval_date))}${profile.is_owner && tName[e.trainer_id] ? ` · ${esc(tName[e.trainer_id])}` : ''}</div></div>
      <div><span class="chip ${e.status}">${STATUS[e.status]}</span></div>
      <div class="meta">${e.sent_at ? 'Sent ' + new Date(e.sent_at).toLocaleDateString() : ''}</div>
      <div class="actions">${e.status === 'draft' ? `<a class="btn small" href="#/eval/${e.id}">Continue</a>` : `<a class="btn small" href="#/review/${e.id}">${e.status === 'failed' ? 'Send again' : 'Open'}</a>`}</div>
      ${e.status === 'failed' && e.error ? `<div class="err-line">${esc(e.error)}</div>` : ''}
    </li>`).join('')}</ul>` : '<div class="empty card">No evaluations yet. Add a client to get started.</div>'}`);
}

// ── Clients ──────────────────────────────────────────────────────────────────
async function viewClients() {
  const cs = await store.clients();
  shell('#/clients', `<div class="actions" style="justify-content:space-between"><h1>Clients</h1><a class="btn primary" href="#/client/new">Add client</a></div>
    <p class="sub">Open a client to start their baseline or re-test. Their history follows them to any device.</p>
    <div class="field" style="max-width:420px;margin-bottom:12px"><label for="q">Search</label><input id="q" type="search" placeholder="Name"></div>
    <ul class="list" id="cl">${cs.map(c => `<li data-n="${esc(c.name.toLowerCase())}">
      <div><div class="who">${esc(c.name)}</div><div class="meta">${esc(SPORTS[c.sport]?.label || 'General fitness')} · Age ${ageOn(c.dob, todayISO())}</div></div>
      <div></div><div></div>
      <div class="actions"><a class="btn small" href="#/client/${c.id}">Open</a><a class="btn small primary" href="#/eval/new/${c.id}">Evaluate</a></div></li>`).join('')}</ul>
    ${cs.length ? '' : '<div class="empty card">No clients yet.</div>'}`);
  $('#q').oninput = () => { const q = $('#q').value.toLowerCase(); $$('#cl li').forEach(li => { li.hidden = !li.dataset.n.includes(q); }); };
}

async function viewClient(id) {
  const c = id ? await store.client(id) : { name: '', dob: '', sex: '', pronouns: '', sport: 'general', position: '', guardian_name: '', guardian_consent_at: null };
  const history = id ? await store.clientEvaluations(id) : [];
  shell('#/clients', `<h1>${id ? esc(c.name) : 'New client'}</h1>
    <form id="f" class="card stack" style="max-width:760px" novalidate>
      <div class="grid2">
        <div class="field"><label for="nm">Full name</label><input id="nm" required value="${esc(c.name)}"></div>
        <div class="field"><label for="dob">Date of birth</label><input id="dob" type="date" required value="${esc(c.dob || '')}"></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sex">Sex (picks the norm tables)</label><select id="sex" required>
          <option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option><option value="unspecified">Not recorded (every test tracked)</option></select></div>
        <div class="field"><label for="pr">Pronouns (used in the report)</label><select id="pr" required>
          <option value="">Choose…</option><option value="she/her">she/her</option><option value="he/him">he/him</option><option value="they/them">they/them</option></select></div>
      </div>
      <div class="grid2">
        <div class="field"><label for="sp">Sport</label><select id="sp">${SPORT_OPTS}</select></div>
        <div class="field"><label for="po">Position (optional)</label><input id="po" value="${esc(c.position || '')}"></div>
      </div>
      <fieldset id="minor" class="card" style="border-color:var(--red)" hidden>
        <legend>Under 18: parent or guardian consent</legend>
        <p class="hint">Required before the first evaluation. Record the date the TFF consent form was signed.</p>
        <div class="grid2">
          <div class="field"><label for="gn">Parent or guardian name</label><input id="gn" value="${esc(c.guardian_name || '')}"></div>
          <div class="field"><label for="gc">Consent form signed on</label><input id="gc" type="date" value="${esc(c.guardian_consent_at || '')}"></div>
        </div>
      </fieldset>
      <div class="actions"><button class="btn primary" type="submit">Save client</button>${id ? `<a class="btn" href="#/eval/new/${id}">Start evaluation</a>` : ''}</div>
      <div id="out" aria-live="polite"></div>
    </form>
    ${id ? `<h2 style="margin-top:32px">History</h2>${history.length ? `<ul class="list">${history.slice().reverse().map(e => `<li>
      <div><div class="who">${esc(e.eval_type)}</div><div class="meta">${esc(longDate(e.eval_date))} · ${e.results.length} tests</div></div>
      <div><span class="chip ${e.status}">${STATUS[e.status]}</span></div><div></div>
      <div class="actions"><a class="btn small" href="#/${e.status === 'draft' ? 'eval' : 'review'}/${e.id}">Open</a></div></li>`).join('')}</ul>` : '<p class="hint">No evaluations yet.</p>'}` : ''}`);
  $('#sex').value = c.sex || ''; $('#pr').value = c.pronouns || ''; $('#sp').value = c.sport || 'general';
  const minorToggle = () => { const d = $('#dob').value; $('#minor').hidden = !(d && ageOn(d, todayISO()) < 18); };
  $('#dob').oninput = minorToggle; minorToggle();
  $('#f').onsubmit = async ev => {
    ev.preventDefault();
    const row = { ...(id ? { id } : {}), name: $('#nm').value.trim(), dob: $('#dob').value, sex: $('#sex').value, pronouns: $('#pr').value,
      sport: $('#sp').value, position: $('#po').value.trim(), guardian_name: $('#gn').value.trim(), guardian_consent_at: $('#gc').value || null };
    const missing = [!row.name && 'name', !row.dob && 'date of birth', !row.sex && 'sex', !row.pronouns && 'pronouns'].filter(Boolean);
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
    ev = {
      client_id: client.id, eval_date: todayISO(), eval_type: base ? 'Re-Test' : 'Baseline', baseline_id: base ? base.id : null,
      sport: base ? base.sport : client.sport || 'general', position: base ? base.position : client.position || '',
      addons: base ? base.addons : null, health_flags: [], warmup: base ? base.warmup : '', modifications: base ? base.modifications : '',
      height_in: null, weight_lb: null, resting_hr: null, coach_notes: '', next_checkin: '', skipped: [],
    };
  }
  const baselineOf = () => ev.baseline_id ? history.find(h => h.id === ev.baseline_id) : null;
  const key = id || `new-${client.id}`;

  // Build the test list: battery for this age/sport, plus anything the baseline had (repeat exactly).
  const E = { key, ev, client, tests: [] };
  const draft = readDraft(key);
  const age = () => ageOn(client.dob, E.ev.eval_date);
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
      const flagged = (TESTS[tid].skipFor || []).some(f => (E.ev.health_flags || []).includes(f));
      return {
        testId: tid,
        values: s ? { ...s.vals } : {},
        version: s ? s.version : br ? br.version : 'standard',
        modified: s ? s.modified : false,
        setting: s ? s.setting : br ? br.setting : '',
        skipped: !s && (skippedSaved[tid] != null || flagged),
        skipReason: skippedSaved[tid] || (flagged ? 'Health or injury flag' : ''),
      };
    });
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
    const isMinor = a < 18;
    shell('#/clients', `
      <p class="hint" style="margin:0"><a href="#/client/${client.id}">${esc(client.name)}</a></p>
      <h1>${E.ev.eval_type === 'Re-Test' ? 'Re-test' : 'Baseline'} · ${esc(client.name)}</h1>
      <p class="sub">Age ${a} on the test date · ${esc(GROUPS[g].label)}${client.sex === 'unspecified' ? ' · sex not recorded, so every test is tracked' : ''}.</p>
      ${a < 10 ? '<div class="msg warn">Under 10: there are no published norms, so every test is tracked only.</div>' : ''}
      ${isMinor && !client.guardian_consent_at ? `<div class="msg err">Record parent or guardian consent on the <a href="#/client/${client.id}">client’s profile</a> before saving this evaluation.</div>` : ''}
      <div class="stack">
      <section class="card stack" aria-labelledby="h-setup"><h2 id="h-setup">Setup</h2>
        <div class="grid4">
          <div class="field"><label for="dt">Test date</label><input id="dt" type="date" value="${esc(E.ev.eval_date)}"></div>
          <div class="field"><label for="ty">Type</label><select id="ty"><option>Baseline</option>${history.some(h => h.eval_type === 'Baseline' && h.id !== E.ev.id) ? '<option>Re-Test</option>' : ''}</select></div>
          <div class="field"><label for="sp">Sport</label><select id="sp">${SPORT_OPTS}</select></div>
          <div class="field"><label for="po">Position</label><input id="po" value="${esc(E.ev.position || '')}"></div>
        </div>
        ${b ? `<p class="hint">Comparing with the baseline from ${esc(longDate(b.eval_date))}. Tests, versions and settings are repeated from it.</p>` : ''}
        <fieldset><legend>Safety screen (from the TFF intake paperwork)</legend>
          <div class="flags">${HEALTH_FLAGS.map(f => `<label class="check" title="${esc(f.note)}"><input type="checkbox" data-flag="${f.id}"${(E.ev.health_flags || []).includes(f.id) ? ' checked' : ''}> ${esc(f.label)}</label>`).join('')}</div>
          <p class="hint">Flagged tests are skipped automatically. Stop any test immediately for chest pain, unusual breathlessness, dizziness, nausea, sharp or joint pain, confusion or paleness, or if the client asks.</p>
        </fieldset>
        ${(opts.listed.length || opts.swaps.length) ? `<fieldset><legend>Sport add-ons${opts.max ? ` (up to ${opts.max})` : ' (no time in this battery; add only if you must)'}</legend>
          <div class="addons">${[...opts.listed, ...opts.swaps].map(tid => `<label class="check"><input type="checkbox" data-addon="${tid}"${E.ev.addons.includes(tid) ? ' checked' : ''}> ${esc(TESTS[tid].name)} <span class="hint">· ${TESTS[tid].minutes} min${opts.swaps.includes(tid) ? ' · GHD swap' : ''}</span></label>`).join('')}</div></fieldset>` : ''}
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
      <section id="tests">${E.tests.map((t, i) => testCard(t, i, b)).join('')}</section>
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

  function testCard(t, i, b) {
    const T = TESTS[t.testId];
    const br = b && b.results.find(r => r.test_id === t.testId);
    const n = String(i + 1).padStart(2, '0');
    const head = `<div class="trow-head"><span class="trow-num">${n}</span>
      <div><h3 class="trow-title">${esc(T.name)}</h3><div class="trow-sub">${esc(T.category)} · ${T.minutes} min${br ? ` · Baseline: ${esc(br.display)}` : ''}</div></div>
      <label class="check"><input type="checkbox" data-skip="${i}"${t.skipped ? ' checked' : ''}> Skip</label></div>`;
    if (t.skipped) {
      return `<div class="trow skipped" data-i="${i}">${head}<div class="opts"><div class="field"><label for="sr${i}">Reason (never shown in the report)</label>
        <select id="sr${i}" data-skipreason="${i}">${SKIP_REASONS.map(r => `<option${r === t.skipReason ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></div></div></div>`;
    }
    const proto = `<details class="proto"><summary>How to run it</summary><p><b>Setup:</b> ${esc(T.setup)}</p><p><b>Tries and score:</b> ${esc(T.tries)}</p>
      ${T.easier ? `<p><b>Easier:</b> ${esc(T.easier)}</p>` : ''}${T.harder ? `<p><b>Harder:</b> ${esc(T.harder)}</p>` : ''}</details>`;
    let inputs;
    if (T.stations) {
      inputs = `<div class="stations">${T.stations.map(sn => { const S = STATIONS[sn - 1]; const v = t.values; return `<div class="station">
        <div><div class="nm">${S.n}. ${esc(S.name)}</div><div class="how">${esc(S.how)}</div></div>
        <div class="field"><label for="st${i}-${sn}">Score</label><select id="st${i}-${sn}" data-i="${i}" data-k="st${sn}"><option value="">Choose…</option>${STATION_SCORES.map(o => `<option value="${o.v}"${String(v['st' + sn]) === String(o.v) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="c${i}-${sn}">Main compensation</label><select id="c${i}-${sn}" data-i="${i}" data-k="c${sn}" data-text="1"><option value="">None</option>${S.comps.map(c => `<option${v['c' + sn] === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        ${sn === 7 ? `<div class="field"><label for="ef${i}">Effort rating 0–10</label><input id="ef${i}" inputmode="numeric" data-i="${i}" data-k="effort" value="${esc(v.effort ?? '')}"></div>` : ''}
      </div>`; }).join('')}</div>`;
    } else {
      inputs = `<div class="fields">${T.fields.map(f => `<div class="field"><label for="f${i}-${f.k}">${esc(f.label)}</label>
        <input id="f${i}-${f.k}" inputmode="${T.unit === 'time' ? 'text' : 'decimal'}" data-i="${i}" data-k="${f.k}" value="${esc(rawOf(T, t.values[f.k]))}"${T.unit === 'time' ? ' placeholder="m:ss"' : ''}></div>`).join('')}</div>`;
    }
    const opts = `<div class="opts">
      ${(T.easier || T.harder) ? `<div class="field"><label for="v${i}">Version</label><select id="v${i}" data-ver="${i}"><option value="standard">Standard</option>${T.easier ? `<option value="easier"${t.version === 'easier' ? ' selected' : ''}>Easier: ${esc(T.easier)}</option>` : ''}${T.harder ? `<option value="harder"${t.version === 'harder' ? ' selected' : ''}>Harder: ${esc(T.harder)}</option>` : ''}</select></div>` : ''}
      ${T.setting ? `<div class="field"><label for="s${i}">${esc(T.setting.label)}</label>${T.setting.type === 'choice'
        ? `<select id="s${i}" data-set="${i}"><option value="">Choose…</option>${T.setting.options.map(o => `<option${t.setting === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : `<input id="s${i}" data-set="${i}" value="${esc(t.setting || '')}">`}</div>` : ''}
      ${T.stations ? '' : `<label class="check"><input type="checkbox" data-mod="${i}"${t.modified ? ' checked' : ''}> Modified for an injury</label>`}
    </div>`;
    return `<div class="trow" data-i="${i}">${head}${proto}${inputs}${opts}<div class="band-line" id="band${i}">${bandLine(t, br)}</div></div>`;
  }

  function rawOf(T, v) {
    if (v == null || v === '') return '';
    if (T.unit === 'time') { const m = Math.floor(v / 60), s = Math.round((v - m * 60) * 10) / 10; return `${m}:${String(s).padStart(2, '0')}`; }
    return String(v);
  }

  function bandLine(t, br) {
    const T = TESTS[t.testId];
    const problems = validate(t.testId, t.values);
    const filled = T.stations ? Object.keys(t.values).some(k => /^st/.test(k)) : T.fields.some(f => t.values[f.k] != null && t.values[f.k] !== '');
    if (problems.length) return filled ? `<span class="why" style="color:var(--err)">${esc(problems[0])}</span>` : '<span class="why">Enter the result to see how it compares.</span>';
    if (T.stations) {
      const pain = T.stations.filter(n => Number(t.values['st' + n]) === 0).map(n => STATIONS[n - 1].name);
      return `<span class="band tracked">Tracked</span><span class="why">Movement scores are never shown in the report.</span>${pain.length ? `<span class="note">Pain at: ${esc(pain.join(', '))}. Not described in the report; follow up directly.</span>` : ''}`;
    }
    const r = rate({ age: age(), sex: client.sex, pronouns: client.pronouns }, { testId: t.testId, values: t.values, version: t.version, modified: t.modified });
    let out = `<span class="band ${r.status}">${esc(r.status === 'tracked' ? 'Tracked' : r.label)}</span>`;
    if (r.status === 'tracked') out += `<span class="why">${esc(r.why)}</span>`;
    if (r.note) out += `<span class="note">${esc(r.note)}</span>`;
    if (br && br.version === t.version) {
      const c = changeOf(t.testId, t.values, br.vals);
      if (c) out += `<span class="change ${c.diff === 0 ? '' : c.improved ? 'up' : 'down'}">${esc(c.text)} since baseline${c.pct != null ? ` (${c.pct > 0 ? '+' : ''}${c.pct}%)` : ''}</span>`;
    } else if (br) out += '<span class="why">Different version from the baseline, so no change is shown.</span>';
    return out;
  }

  function collectSetup() {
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
    $('#dt').onchange = replan;
    $('#sp').onchange = () => { E.ev.sport = $('#sp').value; E.ev.addons = null; replan(); };
    $('#ty').onchange = () => {
      E.ev.eval_type = $('#ty').value;
      const base = [...history].reverse().find(h => h.eval_type === 'Baseline' && h.id !== E.ev.id);
      E.ev.baseline_id = E.ev.eval_type === 'Re-Test' && base ? base.id : null;
      replan();
    };
    $$('[data-flag]').forEach(cb => cb.onchange = () => {
      const f = new Set(E.ev.health_flags || []); cb.checked ? f.add(cb.dataset.flag) : f.delete(cb.dataset.flag); E.ev.health_flags = [...f];
      E.tests.forEach(t => { const hit = (TESTS[t.testId].skipFor || []).some(x => E.ev.health_flags.includes(x)); if (hit) { t.skipped = true; t.skipReason = 'Health or injury flag'; } });
      replan();
    });
    $$('[data-addon]').forEach(cb => cb.onchange = () => {
      const s = new Set(E.ev.addons); cb.checked ? s.add(cb.dataset.addon) : s.delete(cb.dataset.addon);
      E.ev.addons = [...s]; E.tests = E.tests.filter(t => coreFor(E.ev.sport, age()).includes(t.testId) || E.ev.addons.includes(t.testId) || (baselineOf() && baselineOf().results.some(r => r.test_id === t.testId)));
      replan();
    });
    $$('#main textarea, #main input:not([data-i]):not([data-set]):not([type=checkbox])').forEach(el => el.addEventListener('change', () => { collectSetup(); saveDraft(E); }));
    $$('[data-skip]').forEach(cb => cb.onchange = () => { const t = E.tests[+cb.dataset.skip]; t.skipped = cb.checked; t.skipReason = cb.checked ? (t.skipReason || SKIP_REASONS[5]) : ''; collectSetup(); saveDraft(E); render(); });
    $$('[data-skipreason]').forEach(s => s.onchange = () => { E.tests[+s.dataset.skipreason].skipReason = s.value; saveDraft(E); });
    $$('[data-ver]').forEach(s => s.onchange = () => { E.tests[+s.dataset.ver].version = s.value; refresh(+s.dataset.ver); });
    $$('[data-mod]').forEach(s => s.onchange = () => { E.tests[+s.dataset.mod].modified = s.checked; refresh(+s.dataset.mod); });
    $$('[data-set]').forEach(s => s.onchange = () => { E.tests[+s.dataset.set].setting = s.value; saveDraft(E); });
    $$('[data-i][data-k]').forEach(inp => {
      const handler = () => {
        const t = E.tests[+inp.dataset.i];
        const T = TESTS[t.testId];
        if (inp.dataset.text) t.values[inp.dataset.k] = inp.value;
        else if (T.stations) t.values[inp.dataset.k] = inp.value === '' ? '' : Number(inp.value);
        else { const v = parseField(T, inp.value); t.values[inp.dataset.k] = v == null ? '' : v; inp.setAttribute('aria-invalid', inp.value && v == null ? 'true' : 'false'); }
        refresh(+inp.dataset.i);
      };
      inp.addEventListener('input', handler); inp.addEventListener('change', handler);
    });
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
    E.tests.forEach((t, i) => { if (!t.skipped) { const p = validate(t.testId, t.values); if (p.length) problems.push(`${String(i + 1).padStart(2, '0')} ${TESTS[t.testId].name}: ${p[0]}`); } });
    if (E.ev.eval_date > todayISO()) problems.unshift('The test date is in the future.');
    if (problems.length) { out.innerHTML = `<div class="msg err" role="alert">Finish or skip these tests before saving:<ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`; return; }
    if (!E.tests.some(t => !t.skipped)) { out.innerHTML = errBox('Record at least one test.'); return; }
    const a = age();
    const results = E.tests.filter(t => !t.skipped).map((t, i) => {
      const r = TESTS[t.testId].stations ? { status: 'tracked', band: null } : rate({ age: a, sex: client.sex, pronouns: client.pronouns }, { testId: t.testId, values: t.values, version: t.version, modified: t.modified });
      return { sort: i, test_id: t.testId, version: t.version, modified: !!t.modified, setting: t.setting || '', vals: t.values, display: displayResult(t.testId, t.values), status: r.status, band: r.band };
    });
    const ev = { ...E.ev, age_years: a, skipped: E.tests.filter(t => t.skipped).map(t => ({ test_id: t.testId, reason: t.skipReason })) };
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
  const loaded = { evaluation: e, client, results: e.results, baseline: base ? { evaluation: base, results: base.results } : null, profile: { full_name: profile.full_name, credential: profile.credential } };
  let report = e.report || null;
  let notice = '';

  const draw = () => {
    const data = assembleReportData({ ...loaded, report: report || {} });
    shell('#/', `<p class="hint" style="margin:0"><a href="#/client/${client.id}">${esc(client.name)}</a> · <a href="#/eval/${id}">Edit results</a></p>
      <div class="actions" style="justify-content:space-between"><h1>Review report</h1><span class="chip ${e.status}">${STATUS[e.status]}</span></div>
      <p class="sub">Read and edit every paragraph. The preview on the right is exactly what gets emailed.</p>
      ${e.status === 'failed' && e.error ? `<div class="msg err">Last send failed: ${esc(e.error)}</div>` : ''}
      <div id="note" aria-live="polite">${notice ? `<div class="msg warn">${esc(notice)}</div>` : ''}</div>
      <div class="review">
        <div class="stack" id="editor">${report ? editorHTML(data) : `<div class="card"><p>No text yet.</p><button class="btn primary" id="write">Write report</button></div>`}</div>
        <div class="preview-wrap"><iframe id="pv" title="Report preview"></iframe></div>
      </div>
      <div class="sticky-actions"><div id="out" aria-live="polite"></div><div class="actions">
        ${report ? `<button class="btn primary" id="send">${e.status === 'sent' ? 'Send again' : e.status === 'failed' ? 'Send again' : 'Send to my email'}</button>
        <button class="btn" id="dl">Download PDF</button><button class="btn" id="rewrite">Rewrite with AI</button>` : ''}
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
        ${t.rating && t.rating.status !== 'tracked' ? ` <span class="band ${t.rating.status}" title="Shown to you only">${esc(t.rating.label)}</span>` : ''}</label>${ta('tests', i, report.tests[i] || '')}</div>`).join('')}</section>
      <section class="card stack"><h2>Coach’s focus</h2>${(report.coach_focus || []).map((p, i) => ta('coach_focus', i, p, 5)).join('')}
        <p class="hint">Signed: ${esc([profile.full_name, profile.credential].filter(Boolean).join(', '))} — Total Form Fitness, White Plains</p></section>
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
    } catch (err) { $('#out').innerHTML = errBox(err); }
    btn.disabled = false; btn.textContent = label;
  }

  draw();
  if (!report && /\?write/.test(location.hash)) write();
}

// ── Demo data ────────────────────────────────────────────────────────────────
async function seedDemo() {
  const mila = await store.saveClient({ name: 'Mila Kostel', dob: '2012-06-15', sex: 'female', pronouns: 'she/her', sport: 'soccer', position: 'Midfielder', guardian_name: 'Ana Kostel', guardian_consent_at: '2026-10-28' });
  await store.saveClient({ name: 'Robert Hale', dob: '1954-03-02', sex: 'male', pronouns: 'he/him', sport: 'general', position: '' });
  const vals = { grip: { r: 58, l: 54 }, broad_jump: { v: 62 }, situps: { v: 21 }, flexed_arm_hang: { v: 9.4 }, pushups_90: { v: 14 }, shuttle_10x5: { v: 21.3 }, shuttle_5105: { r: 5.6, l: 5.8 }, sprint_10_20: { s10: 2.05, s20: 3.62 }, copenhagen: { r: 28, l: 22 } };
  const a = ageOn(mila.dob, '2026-10-30');
  const results = Object.entries(vals).map(([tid, v], i) => { const r = rate({ age: a, sex: 'female', pronouns: 'she/her' }, { testId: tid, values: v, version: 'standard' });
    return { sort: i, test_id: tid, version: 'standard', modified: false, setting: '', vals: v, display: displayResult(tid, v), status: r.status, band: r.band }; });
  const ev = await store.saveEvaluation({ client_id: mila.id, eval_date: '2026-10-30', eval_type: 'Baseline', baseline_id: null, age_years: a, sport: 'soccer', position: 'Midfielder',
    addons: ['sprint_10_20', 'copenhagen'], health_flags: [], warmup: '5 min bike, dynamic hips, 2 build-up runs', modifications: '', coach_notes: 'Main goal this season is a quicker first step. Old left ankle sprain from last spring, fully cleared.', next_checkin: 'a re-test after Session 10', skipped: [] }, results);
  await store.generate(ev.id);
  await store.send(ev.id);
}

boot();
