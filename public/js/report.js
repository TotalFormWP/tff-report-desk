// Builds the Post Evaluation Report. The same code makes the on-screen preview
// and the emailed PDF, so what a trainer approves is exactly what gets sent.
//
// Design rules from the post-evaluation-report skill (do not redesign without being asked):
// charcoal + burnt orange, serif body with sans-serif labels, one flowing list of rows with
// orange left bars, no rating pills, masthead on every page, "Page N of total" footer.

import { LOGO } from './logo.js';
import { TESTS, SPORTS, rate, displayResult, displayExtra, rowChange, movementSummary, standardsFor, printsComparison, percentileText, pronounSet } from './catalog.js';
import { whatItShows, whyItMatters } from './fallback.js';

export const ORG_LINE = 'Total Form Fitness · White Plains';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

export const esc = s => String(s ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const norm = s => String(s || '').trim().toLowerCase();

export function longDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

// Turns database rows into everything the report needs.
// The rating is re-worked out here from the catalog (never trusted from the browser), and only its
// plain-language wording goes to the writer. Labels, bands and percentiles never reach the report.
// The comparison line printed on the report (only for tests backed by solid published studies).
function reportLabel(r, pos) {
  const L = { excellent: 'Excellent', above: 'Above average', average: 'Average', below: 'Below average', poor: 'Well below average',
    above_range: 'Above the normal range', within_range: 'Within the normal range', below_range: 'Below the normal range',
    above_avg: 'Above the typical time', below_avg: 'Below the typical time', at_avg: 'Right at the typical time' }[r.band];
  return L ? `${L} for ${pos} age` : '';
}

export function assembleReportData({ evaluation, client, results, baseline = null, profile, report = {} }) {
  const rows = [...results].sort((a, b) => a.sort - b.sort);
  const baseBy = new Map((baseline?.results || []).map(r => [r.test_id, r]));
  const type = evaluation.eval_type;
  const sportKey = evaluation.sport || client.sport || 'general';
  const sportLabel = sportKey === 'general' ? 'General Fitness' : (SPORTS[sportKey]?.label || sportKey);
  const position = evaluation.position || client.position || '';
  const age = evaluation.age_years;
  const who = { age, sex: client.sex, pronouns: client.pronouns };

  const pos = pronounSet(client.pronouns).pos;
  const tests = rows.map((r, i) => {
    const t = TESTS[r.test_id] || { name: r.test_id, category: '' };
    const b = baseBy.get(r.test_id);
    const rating = t.stations ? null : rate(who, { testId: r.test_id, values: r.vals, failed: r.failed, modified: r.modified });
    const prints = !r.failed && printsComparison(r.test_id, rating);
    const std = prints ? standardsFor(r.test_id, age, client.sex) : null;
    const out = {
      number: String(i + 1).padStart(2, '0'),
      testId: r.test_id,
      name: t.name,
      category: t.category,
      failed: !!r.failed,
      result: r.failed ? 'Not yet' : (r.display || displayResult(r.test_id, r.vals)),
      extraLine: r.extra ? displayExtra(r.test_id, r.extra) : '',
      extraVersion: r.extra ? r.extra.version : null,
      baseline: b ? (b.failed ? 'Not yet' : b.display) : null,
      change: b && !t.stations ? rowChange(r.test_id, { vals: r.vals, failed: r.failed, extra: r.extra }, { vals: b.vals, failed: b.failed, extra: b.extra }) : null,
      rating,
      printComparison: prints,
      compare: prints ? {
        label: reportLabel(rating, pos),
        percentile: percentileText(rating),
        typical: std && std.typical ? `Typical for ${std.peers}: ${std.typical}` : '',
      } : null,
      whatItShows: whatItShows(r.test_id),
      whyItMatters: whyItMatters(r.test_id, sportKey, age),
      paragraph: (report.tests || [])[i] || '',
    };
    if (t.stations) {
      out.movementLines = movementSummary(r.vals, t.stations);
      out.baselineMovement = b ? movementSummary(b.vals, t.stations) : null;
    }
    return out;
  });

  const progress = type === 'Re-Test'
    ? tests.filter(t => t.change && t.change.pct != null)
      .map(t => ({ name: t.name, pct: t.change.pct, text: t.change.text, improved: t.change.improved, baseline: t.baseline, result: t.result }))
      .sort((a, b) => b.pct - a.pct)
    : [];

  return {
    clientName: client.name,
    pronouns: client.pronouns || 'they/them',
    subLine: [sportLabel, position && norm(position) !== norm(sportLabel) ? position : '', age ? `Age ${age}` : '']
      .filter(Boolean).join(' · '),
    sportKey, sport: sportLabel, position, age,
    date: longDate(evaluation.eval_date),
    baselineDate: baseline ? longDate(baseline.evaluation.eval_date) : null,
    typeLabel: type === 'Re-Test' ? 'Re-Test Assessment' : 'Baseline Assessment',
    type,
    whyWeTest: report.why_we_test || [],
    tests,
    progress,
    workingWeights: workingWeights(evaluation.session_log, baseline && baseline.evaluation.session_log),
    coachFocus: report.coach_focus || [],
    nextCheckin: evaluation.next_checkin || '',
    coachNotes: evaluation.coach_notes || '',
    signoffName: [profile?.full_name, profile?.credential].filter(Boolean).join(', '),
  };
}

// Session log rows → printable lines. Re-tests show the same exercise's baseline load beside it.
export function fmtLoad(r) {
  if (!r) return '';
  const w = String(r.weight ?? '').trim();
  const load = !w ? '' : /^bw$/i.test(w) ? 'bodyweight' : `${w} lb`;
  const sr = [r.sets ? `${r.sets} × ` : '', r.reps ? `${r.reps}` : ''].join('');
  return [sr, load].filter(Boolean).join(' @ ');
}
export function workingWeights(log, baseLog) {
  const key = x => String(x || '').trim().toLowerCase();
  const base = new Map((baseLog || []).filter(r => r && r.exercise).map(r => [key(r.exercise), r]));
  return (log || []).filter(r => r && String(r.exercise || '').trim()).map(r => ({
    exercise: String(r.exercise).trim(), today: fmtLoad(r), baseline: base.has(key(r.exercise)) ? fmtLoad(base.get(key(r.exercise))) : '',
  }));
}

const CSS = `
  @page { size: letter; margin: 0; }
  :root{ --ink:#22262b; --accent:#c25a1f; --muted:#6b7178; --rule:#dcdcdc; --bg-tint:#faf8f5; }
  *{ box-sizing:border-box; }
  body{ margin:0; padding:0; font-family: Georgia, Gelasio, "Times New Roman", serif; color:var(--ink);
    background:#fff; font-size:10.5pt; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .sans{ font-family:"Helvetica Neue", Arial, Arimo, sans-serif; }
  .page{ width:8.5in; height:11in; padding:0.6in 0.65in 0.5in 0.65in; page-break-after:always;
    position:relative; overflow:hidden; background:#fff; }
  .page:last-child{ page-break-after:avoid; }
  @media screen{
    body{ background:#e9e7e3; padding:16px 0; }
    .page{ margin:0 auto 16px; box-shadow:0 1px 4px rgba(0,0,0,.12); }
  }
  .masthead{ border-bottom:3px solid var(--ink); padding-bottom:10px; margin-bottom:16px;
    display:flex; justify-content:space-between; align-items:center; }
  .masthead .brand{ display:flex; align-items:center; gap:12px; }
  .masthead .logo{ width:42px; height:42px; border-radius:7px; object-fit:cover; flex-shrink:0; }
  .masthead .title{ font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:19pt; font-weight:700;
    letter-spacing:1px; text-transform:uppercase; color:var(--ink); }
  .masthead .org{ font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:9pt; color:var(--accent);
    font-weight:700; letter-spacing:0.5px; text-transform:uppercase; }
  .athlete-line{ display:flex; justify-content:space-between; font-family:"Helvetica Neue", Arial, Arimo, sans-serif;
    margin-bottom:18px; padding-bottom:12px; border-bottom:1px solid var(--rule); }
  .athlete-line .name{ font-size:15pt; font-weight:700; }
  .athlete-line .sub{ font-size:9.5pt; color:var(--muted); margin-top:2px; }
  .athlete-line .right{ text-align:right; font-size:9.5pt; color:var(--muted); }
  .athlete-line .right .date{ font-weight:700; color:var(--ink); font-size:10.5pt; }
  h2.section-label{ font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:10.5pt; font-weight:700;
    letter-spacing:1.5px; text-transform:uppercase; color:var(--accent); margin:0 0 8px 0; padding-bottom:4px;
    border-bottom:1px solid var(--rule); }
  p.lead{ line-height:1.55; margin:0 0 11px 0; max-width:6.2in; }
  .row{ display:grid; grid-template-columns:2.35in 1fr; column-gap:16px; margin-bottom:12px; page-break-inside:avoid;
    border-top:1px solid var(--rule); padding-top:9px; }
  .row .data{ border-left:4px solid var(--accent); padding-left:10px; font-family:"Helvetica Neue", Arial, Arimo, sans-serif; }
  .row .eyebrow{ font-size:7.5pt; letter-spacing:0.6px; color:var(--muted); font-weight:700; text-transform:uppercase; }
  .row h3{ margin:2px 0 3px; font-size:11.5pt; font-weight:700; line-height:1.2; }
  .row .result{ color:var(--accent); font-weight:700; font-size:12.5pt; line-height:1.2; }
  .row .result.notyet{ color:var(--ink); }
  .row .extra{ font-size:8.5pt; color:var(--ink); margin-top:3px; line-height:1.35; }
  .row .cmp{ margin-top:6px; font-size:8.5pt; line-height:1.4; }
  .row .cmp .lab{ font-weight:700; }
  .row .cmp .pct, .row .cmp .typ{ color:var(--muted); }
  .row .chg{ margin-top:5px; font-size:8.5pt; font-weight:700; }
  .row .chg.up{ color:#1f7a45; } .row .chg.first{ color:var(--accent); text-transform:uppercase; letter-spacing:.4px; }
  .row .explain p{ margin:0 0 5px 0; line-height:1.42; font-size:9.5pt; }
  .row .explain .k{ font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:7.5pt; font-weight:700; letter-spacing:.6px;
    text-transform:uppercase; color:var(--accent); margin-right:4px; }
  .howto{ margin:4px 0 14px; background:var(--bg-tint); border-left:3px solid var(--accent); padding:9px 14px;
    font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:8.5pt; line-height:1.5; max-width:6.6in; }
  .howto b{ color:var(--accent); text-transform:uppercase; letter-spacing:.5px; font-size:8pt; }
  .row p.empty{ color:#b0b3b8; font-style:italic; }
  .footer{ position:absolute; bottom:0.3in; left:0.65in; right:0.65in; font-family:"Helvetica Neue", Arial, Arimo, sans-serif;
    font-size:7.5pt; color:var(--muted); border-top:1px solid var(--rule); padding-top:6px;
    display:flex; justify-content:space-between; }
  .focus p{ line-height:1.6; margin:0 0 10px 0; max-width:6.4in; }
  .signoff{ margin-top:10px; line-height:1.5; font-family:"Helvetica Neue", Arial, Arimo, sans-serif; }
  .signoff .name{ font-weight:700; }
  .next-block{ margin-top:20px; background:var(--bg-tint); border-left:3px solid var(--accent); padding:12px 18px;
    font-family:"Helvetica Neue", Arial, Arimo, sans-serif; }
  .next-block .heading{ font-weight:700; font-size:9.5pt; letter-spacing:0.5px; text-transform:uppercase;
    color:var(--accent); margin-bottom:4px; }
  .next-block p{ margin:0; font-size:10pt; line-height:1.5; }
  table.track{ width:100%; border-collapse:collapse; margin-top:14px; font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:9pt; }
  table.track th{ text-align:left; padding:6px 8px; border-bottom:2px solid var(--ink); font-size:8pt;
    letter-spacing:0.5px; text-transform:uppercase; color:var(--muted); }
  table.track td{ padding:6px 8px; border-bottom:1px solid var(--rule); }
  table.track td.metric{ font-weight:700; }
  table.track td.dash{ color:var(--muted); }
  .progress-note{ font-size:9.5pt; color:var(--muted); line-height:1.5; margin:0 0 14px 0; max-width:6.4in; }
  .prog{ width:100%; border-collapse:collapse; font-family:"Helvetica Neue", Arial, Arimo, sans-serif; font-size:9pt; }
  .prog td{ padding:7px 6px; border-bottom:1px solid var(--rule); vertical-align:middle; }
  .prog td.metric{ font-weight:700; width:30%; }
  .prog td.vals{ color:var(--muted); width:24%; font-size:8.5pt; }
  .prog td.barcell{ width:34%; }
  .prog td.pct{ width:12%; text-align:right; font-weight:700; }
  .prog .track-bar{ position:relative; height:12px; background:var(--bg-tint); }
  .prog .track-bar .zero{ position:absolute; left:50%; top:-3px; bottom:-3px; width:1px; background:var(--muted); }
  .prog .fill{ position:absolute; top:0; bottom:0; border-radius:2px; }
  .prog .fill.up{ left:50%; background:var(--accent); }
  .prog .fill.down{ right:50%; background:#9aa0a6; }
  .prog .pct.up{ color:var(--accent); } .prog .pct.down{ color:var(--muted); }
  #src{ position:absolute; left:-10000px; top:0; width:7.2in; }
`;

// Splits the report onto Letter pages in the browser, measuring real text heights, so a row is
// never cut across a page break. Sets window.__layoutDone when finished (the PDF step waits for it).
const LAYOUT_SCRIPT = `
(async function(){
  try { if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise(r=>setTimeout(r,4000))]); } catch(e){}
  var src = document.getElementById('src'), out = document.getElementById('pages');
  var masthead = src.querySelector('[data-part=masthead]').innerHTML;
  var footer = src.querySelector('[data-part=footer]').innerHTML;
  function newPage(){
    var p = document.createElement('div'); p.className = 'page';
    p.innerHTML = masthead + '<div class="content"></div>' + footer;
    out.appendChild(p); return p.querySelector('.content');
  }
  // Content must end a little above the footer rule on the same page.
  function fits(c){
    var page = c.parentNode, f = page.querySelector('.footer');
    return c.getBoundingClientRect().bottom <= f.getBoundingClientRect().top - 10;
  }
  function label(text){ var h = document.createElement('h2'); h.className = 'section-label'; h.textContent = text; return h; }

  var c = newPage();
  Array.prototype.slice.call(src.querySelector('[data-part=intro]').children).forEach(function(n){ c.appendChild(n); });
  var breakdownLabel = label('The Full Breakdown'); c.appendChild(breakdownLabel);
  var rowsOnPage = 0;
  Array.prototype.slice.call(src.querySelectorAll('[data-part=rows] > .row')).forEach(function(row){
    c.appendChild(row);
    if (!fits(c)) {
      c.removeChild(row);
      var first = rowsOnPage === 0 && breakdownLabel.parentNode === c;
      if (first) c.removeChild(breakdownLabel);
      c = newPage();
      c.appendChild(first ? breakdownLabel : label('The Full Breakdown, Continued'));
      c.appendChild(row); rowsOnPage = 0;
    }
    rowsOnPage++;
  });

  c = newPage();
  Array.prototype.slice.call(src.querySelector('[data-part=closing]').children).forEach(function(n){ c.appendChild(n); });
  var table = src.querySelector('table.track');
  c.appendChild(table);
  if (!fits(c)) { c.removeChild(table); c = newPage(); c.appendChild(label('Tracking')); c.appendChild(table); }

  var ww = src.querySelector('[data-part=weights]');
  if (ww) { var wk = Array.prototype.slice.call(ww.children); wk.forEach(function(n){ c.appendChild(n); });
    if (!fits(c)) { wk.forEach(function(n){ c.removeChild(n); }); c = newPage(); wk.forEach(function(n){ c.appendChild(n); }); } }

  var prog = src.querySelector('[data-part=progress]');
  if (prog) { c = newPage(); Array.prototype.slice.call(prog.children).forEach(function(n){ c.appendChild(n); }); }

  var pages = out.querySelectorAll('.page');
  pages.forEach(function(p, i){ p.querySelector('.pn').textContent = 'Page ' + (i + 1) + ' of ' + pages.length; });
  src.parentNode.removeChild(src);
  window.__layoutDone = true;
})();`;

function paragraphs(list, cls) {
  return list.filter(p => String(p).trim()).map(p => `<p${cls ? ` class="${cls}"` : ''}>${esc(p)}</p>`).join('\n');
}

export function whatsNextLine(data) {
  const when = data.nextCheckin ? data.nextCheckin.replace(/\.\s*$/, '') : 'a future re-test of this same battery';
  const track = data.type === 'Re-Test'
    ? "We'll keep tracking every number below against the original baseline."
    : "We'll track every number below against today's baseline.";
  return `Next check-in: ${when}. ${track}`;
}

export function buildReportHTML(data, { placeholders = false } = {}) {
  const nm = firstName(data.clientName);
  const rows = data.tests.map(t => `
    <div class="row">
      <div class="data">
        <div class="eyebrow">${t.number}${t.category ? ` &middot; ${esc(t.category)}` : ''}</div>
        <h3>${esc(t.name)}</h3>
        <div class="result${t.failed ? ' notyet' : ''}">${esc(t.result)}</div>
        ${t.extraLine ? `<div class="extra">${t.failed ? 'Recorded instead &mdash; ' : 'Also did &mdash; '}${esc(t.extraLine)}</div>` : ''}
        ${t.compare ? `<div class="cmp"><div class="lab">${esc(t.compare.label)}</div>${t.compare.percentile ? `<div class="pct">${esc(t.compare.percentile)}</div>` : ''}${t.compare.typical ? `<div class="typ">${esc(t.compare.typical)}</div>` : ''}</div>` : ''}
        ${t.change ? `<div class="chg ${t.change.firstPass ? 'first' : t.change.improved ? 'up' : ''}">${esc(t.change.firstPass ? t.change.text : `${t.change.text} since baseline`)}</div>` : ''}
      </div>
      <div class="explain">
        <p><span class="k">What it shows</span>${esc(t.whatItShows)}</p>
        ${t.whyItMatters ? `<p><span class="k">Why it matters</span>${esc(t.whyItMatters)}</p>` : ''}
        ${t.paragraph ? `<p><span class="k">${esc(nm)}&rsquo;s result</span>${esc(t.paragraph)}</p>` : (placeholders ? `<p class="empty"><span class="k">${esc(nm)}&rsquo;s result</span>Not written yet.</p>` : '')}
      </div>
    </div>`).join('');

  const retest = data.type === 'Re-Test';
  const trackRows = data.tests.map(t => retest
    ? `<tr><td class="metric">${esc(t.name)}</td>${t.baseline ? `<td>${esc(t.baseline)}</td>` : '<td class="dash">&mdash;</td>'}<td>${esc(t.result)}</td></tr>`
    : `<tr><td class="metric">${esc(t.name)}</td><td>${esc(t.result)}</td><td class="dash">&mdash;</td></tr>`).join('');

  // Re-tests only: the approved Progress Since Baseline page (percent change per test, biggest improvement first).
  let progress = '';
  if (retest && data.progress.length) {
    const max = Math.max(10, ...data.progress.map(p => Math.abs(p.pct)));
    const bars = data.progress.map(p => {
      const w = Math.min(50, (Math.abs(p.pct) / max) * 50);
      const dir = p.pct >= 0 ? 'up' : 'down';
      return `<tr><td class="metric">${esc(p.name)}</td><td class="vals">${esc(p.baseline)} &rarr; ${esc(p.result)}</td>
        <td class="barcell"><div class="track-bar"><div class="zero"></div><div class="fill ${dir}" style="width:${w.toFixed(1)}%"></div></div></td>
        <td class="pct ${dir}">${p.pct > 0 ? '+' : ''}${p.pct}%</td></tr>`;
    }).join('');
    progress = `<div data-part="progress">
    <h2 class="section-label">Progress Since Baseline</h2>
    <p class="progress-note">Percent change on each test since the baseline${data.baselineDate ? ` on ${esc(data.baselineDate)}` : ''}, biggest improvement first. For timed tests, a faster time counts as an improvement.</p>
    <table class="prog">${bars}</table>
  </div>`;
  }

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Post Evaluation Report — ${esc(data.clientName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Gelasio:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>
<div id="pages"></div>
<div id="src">
  <div data-part="masthead"><div class="masthead">
    <div class="brand"><img class="logo" src="${LOGO}" alt="Total Form Fitness"><div class="title">Post Evaluation Report</div></div>
    <div class="org">Total Form Fitness</div>
  </div></div>
  <div data-part="footer"><div class="footer"><span>${esc(ORG_LINE)}</span><span class="pn"></span></div></div>
  <div data-part="intro">
    <div class="athlete-line">
      <div><div class="name">${esc(data.clientName)}</div><div class="sub">${esc(data.subLine)}</div></div>
      <div class="right"><div class="date">${esc(data.date)}</div><div>${esc(data.typeLabel)}</div></div>
    </div>
    <h2 class="section-label">Why We Test</h2>
    ${paragraphs(data.whyWeTest, 'lead') || (placeholders ? '<p class="lead" style="color:#b0b3b8;font-style:italic">Not written yet.</p>' : '')}
    ${data.tests.some(t => t.compare) ? `<div class="howto"><b>How to read the comparisons</b><br>
      Where a large published study exists, we compare ${esc(firstName(data.clientName))} with people the same age and sex. A percentile shows where a result falls out of 100 of them:
      the 60th to 80th percentile means better than 60 to 80 out of every 100. The middle 40th to 60th is average. Tests without a published study for our setup show no comparison;
      for those we compare ${esc(firstName(data.clientName))} only with ${esc(pronounSet(data.pronouns).pos)} own results over time.</div>` : ''}
  </div>
  <div data-part="rows">${rows}</div>
  <div data-part="closing">
    <h2 class="section-label">Coach's Focus</h2>
    <div class="focus">${paragraphs(data.coachFocus)}</div>
    <div class="signoff"><div class="name">${esc(data.signoffName)}</div><div>${esc(ORG_LINE)}</div></div>
    <div class="next-block"><div class="heading">What's Next</div><p>${esc(whatsNextLine(data))}</p></div>
  </div>
  <table class="track"><tr><th>Assessment</th><th>Baseline</th><th>Re-Test</th></tr>${trackRows}</table>
  ${data.workingWeights && data.workingWeights.length ? `<div data-part="weights">
    <h2 class="section-label" style="margin-top:22px">Today's Working Weights</h2>
    <table class="track"><tr><th>Exercise</th><th>Today</th>${retest ? '<th>Baseline</th>' : ''}</tr>
    ${data.workingWeights.map(w => `<tr><td class="metric">${esc(w.exercise)}</td><td>${esc(w.today)}</td>${retest ? `<td class="${w.baseline ? '' : 'dash'}">${esc(w.baseline || '—')}</td>` : ''}</tr>`).join('')}</table>
  </div>` : ''}
  ${progress}
</div>
<script>${LAYOUT_SCRIPT}</script>
</body></html>`;
}

export function reportFileName(clientName) {
  return `${String(clientName).trim().replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_Post_Evaluation_Report.pdf`;
}
