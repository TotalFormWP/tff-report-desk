// Sample clients used by the tests and the PDF preview. Results are made up for testing only.
import { TESTS, displayResult, rate } from '../public/js/catalog.js';

export const profile = { full_name: 'Eddy Paez', credential: 'NASM-CPT', email: 'eddy@totalformfitness.com' };

function res(evalId, list) {
  return list.map(([test_id, vals, extra = {}], i) => ({
    id: `${evalId}-${i}`, evaluation_id: evalId, sort: i, test_id, vals, failed: false, extra: null, modified: false,
    display: extra.failed ? 'Not yet' : displayResult(test_id, vals), ...extra,
  }));
}

export const teen = {
  client: { id: 'c1', name: 'Mila Kostel', dob: '2012-06-15', sex: 'female', pronouns: 'she/her', sport: 'soccer', position: 'Midfielder' },
  baseline: { id: 'e1', eval_date: '2026-10-30', eval_type: 'Baseline', age_years: 14, sport: 'soccer', position: 'Midfielder', coach_notes: 'Main goal this season is a quicker first step. Old left ankle sprain from last spring, fully cleared.', next_checkin: 'a re-test after Session 10' },
  baselineResults: () => res('e1', [
    ['grip', { r: 58, l: 54 }], ['broad_jump', { v: 62 }], ['situps', { v: 21 }], ['flexed_arm_hang', { v: 9.4 }],
    ['pushups_90', {}, { failed: true, extra: { version: 'easier', values: { v: 9 } } }], ['shuttle_10x5', { v: 21.3 }], ['shuttle_5105', { r: 5.6, l: 5.8 }],
    ['sprint_10_20', { s10: 2.05, s20: 3.62 }], ['copenhagen', { r: 28, l: 22 }],
  ]),
  retest: { id: 'e2', eval_date: '2027-01-29', eval_type: 'Re-Test', baseline_id: 'e1', age_years: 14, sport: 'soccer', position: 'Midfielder', coach_notes: 'Ankle is holding up well. Next block: more single-leg power and deceleration work.', next_checkin: 'the spring re-test' },
  retestResults: () => res('e2', [
    ['grip', { r: 63, l: 60 }], ['broad_jump', { v: 66 }], ['situps', { v: 24 }, { extra: { version: 'harder', values: { v: 17 } } }], ['flexed_arm_hang', { v: 12.8 }],
    ['pushups_90', { v: 6 }], ['shuttle_10x5', { v: 20.6 }], ['shuttle_5105', { r: 5.4, l: 5.5 }],
    ['sprint_10_20', { s10: 1.98, s20: 3.51 }], ['copenhagen', { r: 34, l: 31 }],
  ]),
};

export const senior = {
  client: { id: 'c2', name: 'Robert Hale', dob: '1954-03-02', sex: 'male', pronouns: 'he/him', sport: 'general', position: '' },
  baseline: { id: 'e3', eval_date: '2026-12-01', eval_type: 'Baseline', age_years: 72, sport: 'general', coach_notes: 'Wants to keep up with his grandkids and feel steadier on stairs. Right knee replacement in 2021.', next_checkin: 'a re-test in about 12 weeks' },
  baselineResults: () => res('e3', [
    ['grip', { r: 78, l: 74 }], ['sls_open', { v: 21 }], ['chair_stand', { v: 13 }], ['arm_curl', { v: 15 }],
    ['back_scratch', { v: -6 }], ['up_and_go', { v: 5.9 }],
    ['movement_full', { st1: 2, c1: 'Big sway', st2: 3, st3: 2, c3: 'Needed hands', st4: 1, c4: 'Losing balance', st5: 3, st6: 3, st7: 2, c7: 'Very breathless', effort: 6 }],
    ['step_2min', { v: 84 }],
  ]),
};

export { rate, TESTS };
