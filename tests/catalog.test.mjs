// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GRIP, YOUTH, PUSHUPS_90, SFT, SLS } from '../public/js/norms.js';
import {
  TESTS, GROUPS, SPORTS, groupFor, ageOn, battery, coreFor, addonOptions, minutesFor, rate, validate,
  scoreOf, displayResult, changeOf, parseTime, movementSummary,
} from '../public/js/catalog.js';

const here = path.dirname(new URL(import.meta.url).pathname);
const briefing = fs.readFileSync(path.join(here, 'fixtures', 'norm-tables.txt'), 'utf8');

// ── Every norm value matches the briefing's Norm tables tab ──────────────────
function section(head) {
  const i = briefing.indexOf('## ' + head);
  assert.ok(i >= 0, 'missing section ' + head);
  const j = briefing.indexOf('\n## ', i + 3);
  return briefing.slice(i, j < 0 ? undefined : j).split('\n')
    .map(l => l.split('|').map(s => s.trim())).filter(p => p.length >= 4 && /^\d/.test(p[0]));
}
const sexOf = s => (/^(Male|Boys|Men)$/.test(s) ? 'male' : 'female');
const num = s => Number(s.replace('−', '-').replace('+', ''));

test('grip norms match the briefing exactly', () => {
  const rows = section('Grip strength (all ages)');
  assert.equal(rows.length, 18);
  for (const [age, sex, ...cuts] of rows) {
    const lo = Number(age.split(/[–+]/)[0]);
    const row = GRIP[sexOf(sex)].find(r => r[0] === lo);
    assert.deepEqual(row.slice(2), cuts.map(Number), `${age} ${sex}`);
  }
});

for (const [key, head] of [['broad_jump', 'Standing broad jump (ages 10–17)'], ['situps', '30-second sit-ups (ages 10–17)'],
  ['flexed_arm_hang', 'Flexed-arm hang (ages 10–17)'], ['shuttle_10x5', '10×5 m shuttle (ages 10–17)']]) {
  test(`${key} norms match the briefing exactly`, () => {
    const rows = section(head);
    assert.equal(rows.length, 16);
    for (const [age, sex, ...cuts] of rows) assert.deepEqual(YOUTH[key][sexOf(sex)][age], cuts.map(Number), `${age} ${sex}`);
  });
}

test('push-up standards match the briefing exactly', () => {
  const rows = section('90° push-ups (ages 10–17)');
  assert.equal(rows.length, 16);
  for (const [age, sex, p50, p85] of rows) assert.deepEqual(PUSHUPS_90[sexOf(sex)][age], [Number(p50), Number(p85)]);
});

test('Senior Fitness Test ranges match the briefing exactly', () => {
  const rows = section('Senior Fitness Test normal ranges (ages 60–94)');
  assert.equal(rows.length, 14);
  const keys = ['chair_stand', 'arm_curl', 'step_2min', 'up_and_go', 'back_scratch'];
  for (const [age, sex, ...cells] of rows) {
    const lo = Number(age.split('–')[0]);
    cells.forEach((c, i) => {
      const m = c.replace(/−/g, '-').match(/(-?[\d.]+)\s*(?:–|to)\s*\+?(-?[\d.]+)/);
      assert.deepEqual(SFT[sexOf(sex)][lo][keys[i]], [Number(m[1]), Number(m[2])], `${age} ${sex} ${keys[i]}`);
    });
  }
});

test('single-leg stance averages match the briefing exactly', () => {
  const rows = section('Single-leg stance (reference averages, ages 18+)');
  assert.equal(rows.length, 6);
  rows.forEach(([age, ...vals], i) => assert.deepEqual(SLS[i].slice(2), vals.map(Number), age));
});

// ── Groups and batteries ─────────────────────────────────────────────────────
test('every age from 5 to 105 maps to exactly one group, with no gaps', () => {
  const expect = a => a < 10 ? 'under10' : a <= 17 ? 'youth' : a <= 24 ? 'young_adult' : a <= 49 ? 'adult' : a <= 59 ? 'midlife' : 'senior';
  for (let a = 5; a <= 105; a++) assert.equal(groupFor(a), expect(a), String(a));
});

test('age on the test date counts birthdays correctly', () => {
  assert.equal(ageOn('2012-12-02', '2026-12-01'), 13);
  assert.equal(ageOn('2012-12-01', '2026-12-01'), 14);
  assert.equal(ageOn('2008-02-29', '2026-02-28'), 17);
});

test('batteries match the approved run sheets', () => {
  assert.deepEqual(battery('general', 13), ['grip', 'broad_jump', 'situps', 'flexed_arm_hang', 'pushups_90', 'shuttle_10x5']);
  assert.deepEqual(battery('soccer', 13, ['sprint_10_20', 'copenhagen']),
    ['grip', 'broad_jump', 'situps', 'flexed_arm_hang', 'pushups_90', 'shuttle_10x5', 'shuttle_5105', 'sprint_10_20', 'copenhagen']);
  assert.deepEqual(battery('general', 20), ['grip', 'sls_closed', 'broad_jump', 'back_ext_hold', 'pushups', 'plank', 'rower_1000']);
  assert.deepEqual(battery('golf', 45, ['rot_throw']),
    ['grip', 'sls_closed', 'movement_check', 'back_ext_hold', 'pushups', 'plank', 'rot_throw', 'rower_1000']);
  assert.deepEqual(battery('general', 55), ['grip', 'sls_open', 'sls_closed', 'chair_stand', 'back_ext_hold', 'pushups', 'movement_full', 'step_2min']);
  assert.deepEqual(battery('general', 72), ['grip', 'sls_open', 'chair_stand', 'arm_curl', 'back_scratch', 'up_and_go', 'movement_full', 'step_2min']);
  assert.ok(battery('running', 30).includes('treadmill_mile') && !battery('running', 30).includes('rower_1000'));
});

test('add-ons never repeat a core test, and swaps follow the briefing', () => {
  assert.deepEqual(addonOptions('soccer', 13).listed, ['sprint_10_20', 'copenhagen']); // 5-10-5 already core for youth athletes
  assert.deepEqual(addonOptions('golf', 45).listed, ['rot_throw', 'back_scratch']); // eyes-closed stance is already core
  assert.ok(addonOptions('golf', 15).swaps.includes('back_ext_hold'));
  assert.ok(!addonOptions('golf', 30).swaps.includes('back_ext_hold'));
  assert.ok(addonOptions('soccer', 30).swaps.includes('nordic'));
  assert.equal(addonOptions('soccer', 65).max, 0);
  for (const s of Object.keys(SPORTS)) for (const a of [12, 20, 35]) {
    const core = new Set(coreFor(s, a));
    addonOptions(s, a).listed.forEach(id => assert.ok(!core.has(id), `${s} ${a} ${id}`));
  }
});

test('core batteries fit the 45-minute session', () => {
  for (const a of [12, 20, 35, 55, 70]) assert.ok(minutesFor(battery('general', a)) <= 45, String(a));
  assert.ok(minutesFor(battery('soccer', 13, addonOptions('soccer', 13).listed)) <= 45);
});

// ── Ratings ──────────────────────────────────────────────────────────────────
const boy = a => ({ age: a, sex: 'male', pronouns: 'he/him' });
const girl = a => ({ age: a, sex: 'female', pronouns: 'she/her' });
const r = (client, testId, values, extra = {}) => rate(client, { testId, values, version: 'standard', ...extra });

test('5-level band edges: at a cut point goes to the higher band', () => {
  // 13-year-old boy sit-ups: 18 | 21 | 23 | 26
  assert.equal(r(boy(13), 'situps', { v: 17 }).band, 'poor');
  assert.equal(r(boy(13), 'situps', { v: 18 }).band, 'below');
  assert.equal(r(boy(13), 'situps', { v: 21 }).band, 'average');
  assert.equal(r(boy(13), 'situps', { v: 23 }).band, 'above');
  assert.equal(r(boy(13), 'situps', { v: 26 }).band, 'excellent');
});

test('lower-is-better shuttle bands run the other way', () => {
  // 12-year-old boy: 23.39 | 21.96 | 20.86 | 19.72
  assert.equal(r(boy(12), 'shuttle_10x5', { v: 24 }).band, 'poor');
  assert.equal(r(boy(12), 'shuttle_10x5', { v: 23.39 }).band, 'below');
  assert.equal(r(boy(12), 'shuttle_10x5', { v: 21.0 }).band, 'average');
  assert.equal(r(boy(12), 'shuttle_10x5', { v: 19.72 }).band, 'excellent');
});

test('deck worked examples come out the same', () => {
  // Broad jump 60 in: excellent for a 10-year-old girl, poor for boys 14+.
  assert.equal(r(girl(10), 'broad_jump', { v: 60 }).band, 'excellent');
  for (const a of [14, 15, 16, 17]) assert.equal(r(boy(a), 'broad_jump', { v: 60 }).band, 'poor');
  assert.equal(r(girl(13), 'broad_jump', { v: 60 }).band, 'average');
  // 20 sit-ups: poor for boys 16+.
  assert.equal(r(boy(16), 'situps', { v: 20 }).band, 'poor');
  // 10 s hang: above average for any girl.
  for (let a = 10; a <= 17; a++) assert.equal(r(girl(a), 'flexed_arm_hang', { v: 10 }).band, 'above');
  // 150 lb grip: excellent for a woman 20–29, poor for a man 30–39.
  assert.equal(r(girl(25), 'grip', { r: 75, l: 75 }).band, 'excellent');
  assert.equal(r(boy(35), 'grip', { r: 75, l: 75 }).band, 'poor');
  // 10 push-ups: average or better only for 12- and 14-year-old girls.
  for (let a = 10; a <= 17; a++) {
    assert.equal(r(girl(a), 'pushups_90', { v: 10 }).band, [12, 14].includes(a) ? 'average_plus' : 'below', `girl ${a}`);
    assert.equal(r(boy(a), 'pushups_90', { v: 10 }).band, 'below');
  }
  // 12 chair stands: below normal for men 60–64, within for men 65+, above for women 90+.
  assert.equal(r(boy(62), 'chair_stand', { v: 12 }).band, 'below_range');
  assert.equal(r(boy(80), 'chair_stand', { v: 12 }).band, 'within_range');
  assert.equal(r(girl(91), 'chair_stand', { v: 12 }).band, 'above_range');
});

test('the push-up safeguard never says below average in the report wording', () => {
  const x = r(boy(15), 'pushups_90', { v: 5 });
  assert.equal(x.band, 'below');
  assert.ok(!/below/i.test(x.wording));
});

test('tracked tests never get a comparison', () => {
  for (const id of ['plank', 'rower_1000', 'back_ext_hold', 'copenhagen', 'nordic', 'pushups']) {
    const t = TESTS[id];
    const values = Object.fromEntries(t.fields.map(f => [f.k, 30]));
    const x = r(boy(30), id, values);
    assert.equal(x.status, 'tracked', id);
    assert.equal(x.wording, null, id);
  }
});

test('anything that breaks the study protocol becomes tracked', () => {
  assert.equal(r(boy(9), 'situps', { v: 30 }).status, 'tracked');                       // under 10
  assert.equal(r({ age: 13, sex: 'unspecified', pronouns: 'they/them' }, 'situps', { v: 30 }).status, 'tracked');
  assert.equal(r(boy(13), 'situps', { v: 30 }, { version: 'easier' }).status, 'tracked');
  assert.equal(r(boy(13), 'situps', { v: 30 }, { modified: true }).status, 'tracked');
  assert.equal(r(boy(18), 'broad_jump', { v: 80 }).status, 'tracked');                   // youth norms end at 17
  assert.equal(r(boy(55), 'chair_stand', { v: 14 }).status, 'tracked');                  // SFT starts at 60
  assert.equal(r(boy(95), 'chair_stand', { v: 14 }).status, 'tracked');                  // and ends at 94
  assert.equal(r(boy(30), 'sls_open', { v: 45 }).status, 'tracked');                    // eyes open only 50+
  assert.equal(r(boy(65), 'sls_closed', { v: 5 }).status, 'tracked');                   // eyes closed not 60+
});

test('single-leg stance reference uses the right column', () => {
  const x = r(girl(45), 'sls_closed', { v: 14 });
  assert.equal(x.status, 'reference');
  assert.equal(x.reference, 13.5);
  assert.equal(x.band, 'above_avg');
  assert.equal(r(boy(65), 'sls_open', { v: 30 }).reference, 33.8);
});

test('grip at the dynamometer maximum is flagged for the trainer', () => {
  assert.ok(r(boy(25), 'grip', { r: 198, l: 150 }).note);
  assert.ok(!r(boy(25), 'grip', { r: 120, l: 115 }).note);
});

// ── Validation and display ───────────────────────────────────────────────────
test('a right/left test with one side missing cannot be saved', () => {
  assert.ok(validate('grip', { r: 80 }).length > 0);
  assert.ok(validate('grip', { r: 80, l: '' }).length > 0);
  assert.deepEqual(validate('grip', { r: 80, l: 76 }), []);
  assert.ok(validate('copenhagen', { l: 30 }).length > 0);
  assert.ok(validate('sprint_10_20', { s10: 2.1 }).length > 0);
  assert.ok(validate('sprint_10_20', { s10: 3.5, s20: 3.1 }).length > 0);
});

test('movement stations must all be scored', () => {
  assert.ok(validate('movement_check', { st2: 3, st3: 2 }).length > 0);
  assert.deepEqual(validate('movement_check', { st2: 3, st3: 2, st4: 3, st5: 1, st6: 3 }), []);
  assert.ok(validate('movement_full', { st1: 3, st2: 3, st3: 3, st4: 3, st5: 3, st6: 3, st7: 3 }).length > 0); // effort missing
});

test('a pain-scored station is never described for the report', () => {
  const s = movementSummary({ st2: 3, st3: 0, st4: 2, c4: 'Knee caving in', st5: 3, st6: 1 }, [2, 3, 4, 5, 6]);
  assert.equal(s.length, 4);
  assert.ok(!s.some(x => x.startsWith('Squat')));
});

test('times parse and display', () => {
  assert.equal(parseTime('3:31'), 211);
  assert.equal(parseTime('21.4'), 21.4);
  assert.equal(displayResult('rower_1000', { v: 211 }), '3:31');
  assert.equal(displayResult('grip', { r: 74, l: 68 }), '142 lb combined (right 74, left 68)');
  assert.equal(displayResult('broad_jump', { v: 62 }), '5 ft 2 in');
  assert.equal(displayResult('back_scratch', { v: -2.5 }), '2.5 in gap');
  assert.equal(displayResult('movement_check', {}), '5 movement patterns');
});

test('change since baseline points the right way', () => {
  const c = changeOf('shuttle_10x5', { v: 20.5 }, { v: 21.5 });
  assert.equal(c.improved, true);
  assert.ok(c.pct > 0);
  assert.match(c.text, /faster/);
  const d = changeOf('situps', { v: 18 }, { v: 20 });
  assert.equal(d.improved, false);
  assert.equal(d.pct, -10);
});

// ── Dec 2 changes: injury flags, pass/fail, progressions, what's typical ─────
import { flaggedOut, flagReason, validateRow, rowChange, standardsFor, printsComparison, displayExtra, HEALTH_FLAGS as FLAGS } from '../public/js/catalog.js';

test('flagging a body area removes every test that loads it', () => {
  const ids = Object.keys(TESTS);
  const out = f => ids.filter(t => flaggedOut(t, [f]));
  for (const t of ['flexed_arm_hang', 'pushups_90', 'pushups', 'plank', 'pullups', 'rot_throw', 'chest_pass', 'arm_curl', 'back_scratch']) assert.ok(out('shoulder').includes(t), t);
  for (const t of ['broad_jump', 'sl_broad_jump', 'shuttle_10x5', 'shuttle_5105', 'sprint_10_20', 'treadmill_mile', 'sls_open', 'sls_closed']) assert.ok(out('ankle_foot').includes(t), t);
  for (const t of ['situps', 'back_ext_hold', 'nordic', 'rower_1000', 'rot_throw']) assert.ok(out('low_back').includes(t), t);
  assert.ok(!out('shoulder').includes('grip'));
  assert.deepEqual(out('balance'), []);
  // Medical clearance keeps grip and the movement assessment; concussion also drops the step test.
  const clear = ids.filter(t => !flaggedOut(t, ['clearance']));
  assert.ok(clear.includes('grip') && clear.includes('movement_full'));
  assert.ok(flaggedOut('step_2min', ['concussion']) && !flaggedOut('step_2min', ['clearance']));
  assert.match(flagReason('plank', ['shoulder', 'low_back']), /shoulder, lower back/);
  assert.equal(FLAGS.length, 11);
});

test('a FAIL needs the easier version, and a progression must be complete', () => {
  assert.deepEqual(validateRow({ testId: 'pushups_90', values: {}, failed: true, extra: { version: 'easier', values: { v: 9 } } }), []);
  assert.match(validateRow({ testId: 'pushups_90', values: {}, failed: true, extra: null })[0], /easier version/);
  assert.match(validateRow({ testId: 'pushups_90', values: {}, failed: true, extra: { version: 'easier', values: { v: '' } } })[0], /missing/);
  assert.deepEqual(validateRow({ testId: 'situps', values: { v: 24 }, failed: false, extra: { version: 'harder', values: { v: 17 } } }), []);
  assert.match(validateRow({ testId: 'plank', values: { v: 120 }, failed: false, extra: { version: 'harder', values: { r: 40 } } })[0], /missing/);
  const failRate = rate({ age: 14, sex: 'female', pronouns: 'she/her' }, { testId: 'pushups_90', values: {}, failed: true });
  assert.equal(failRate.status, 'fail');
  assert.ok(!printsComparison('pushups_90', failRate));
  // Still a FAIL for a child under 10 (the fail isn't a norm).
  assert.equal(rate({ age: 8, sex: 'male', pronouns: 'he/him' }, { testId: 'pushups_90', values: {}, failed: true }).status, 'fail');
  assert.equal(displayExtra('pushups_90', { version: 'easier', values: { v: 9 } }).endsWith('9 reps'), true);
});

test('pass/fail change since baseline', () => {
  const failed = { failed: true, extra: { version: 'easier', values: { v: 9 } } };
  assert.equal(rowChange('pushups_90', { vals: { v: 6 }, failed: false }, failed).text, 'Passed the standard version for the first time');
  assert.equal(rowChange('pushups_90', { failed: true, extra: { version: 'easier', values: { v: 12 } } }, failed).text, '+3 on the easier version');
  assert.match(rowChange('pushups_90', failed, { vals: { v: 6 }, failed: false }).text, /Couldn’t complete/);
  assert.equal(rowChange('situps', { vals: { v: 24 } }, { vals: { v: 21 } }).diff, 3);
});

test('what’s typical matches the norm tables and never invents a standard', () => {
  const g = standardsFor('grip', 14, 'female');
  assert.equal(g.status, 'rated5');
  assert.equal(g.bands.length, 5);
  const bj = standardsFor('broad_jump', 14, 'female');
  assert.match(bj.typical, /ft .* in to .* ft/);
  assert.equal(standardsFor('pushups_90', 14, 'female').typical, '10 reps (average)');
  assert.equal(standardsFor('plank', 30, 'male').status, 'tracked');
  assert.equal(standardsFor('back_ext_hold', 30, 'male').status, 'tracked');
  assert.equal(standardsFor('grip', 8, 'male').status, 'tracked');
  assert.equal(standardsFor('grip', 30, 'unspecified').status, 'tracked');
  assert.equal(standardsFor('chair_stand', 72, 'male').status, 'rated3');
  assert.equal(standardsFor('chair_stand', 55, 'male').status, 'tracked');
  // Every test returns something usable, with no gaps.
  for (const id of Object.keys(TESTS)) for (const age of [10, 14, 17, 30, 55, 72]) for (const sex of ['female', 'male']) {
    const s = standardsFor(id, age, sex);
    assert.ok(s.status === 'tracked' ? s.note : s.typical && s.source, `${id} ${age} ${sex}`);
  }
});

test('only accurate published studies print on the report', () => {
  const r = { status: 'rated5', band: 'average' };
  assert.ok(printsComparison('grip', r));
  assert.ok(!printsComparison('pushups_90', { status: 'rated3', band: 'within_range' }));
  assert.ok(!printsComparison('plank', { status: 'tracked' }));
});
