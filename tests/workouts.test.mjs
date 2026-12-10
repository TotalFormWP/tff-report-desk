// Reading a trainer's session summary into workout rows. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseLines, roughParse, buildDraft, workoutProblems, matchExercise, matchClients, resolveDate, entrySummary, poundsLifted } from '../public/js/workouts.js';
import { EXERCISE_LIST } from '../public/js/exercise-list.js';

const exercises = EXERCISE_LIST.map((e, i) => ({ ...e, id: `x${i}`, active: true }));
const byName = n => exercises.find(e => e.name === n).id;
const clients = [{ id: 'c1', name: 'Wendy Alvarez' }, { id: 'c2', name: 'Mila Kostel' }, { id: 'c3', name: 'Wendy Brooks' }, { id: 'c4', name: 'Robert Hale' }];
const ctx = { clients, exercises, today: '2026-12-10', staffId: 's1' };

test('the website list and the database seed list match', () => {
  const sql = fs.readFileSync(new URL('../supabase/training.sql', import.meta.url), 'utf8');
  const rows = [...sql.matchAll(/\('([^']+)', '(\w+)', '\{([^}]*)\}'\)/g)].map(m => ({ name: m[1], kind: m[2], aliases: m[3] ? m[3].split(',') : [] }));
  assert.deepEqual(rows, EXERCISE_LIST);
  assert.equal(new Set(EXERCISE_LIST.map(e => e.name.toLowerCase())).size, EXERCISE_LIST.length);
});

test('the way trainers say lifts maps to one name', () => {
  const cases = { 'cable rows': 'Seated cable row', 'dumbbell rows': 'Dumbbell row', squats: 'Back squat', RDLs: 'Romanian deadlift', 'hex bar': 'Trap bar deadlift',
    'push ups': 'Push-up', bulgarians: 'Bulgarian split squat', 'DB bench': 'Dumbbell bench press', 'lat pull downs': 'Lat pulldown', 'KB swings': 'Kettlebell swing',
    'walking lunges': 'Walking lunge', 'goblet squats': 'Goblet squat', planks: 'Plank', 'farmers walk': 'Farmer carry', 'bicep curls': 'Biceps curl' };
  for (const [said, name] of Object.entries(cases)) assert.equal(matchExercise(said, exercises)?.name, name, said);
  assert.equal(matchExercise('juggling', exercises), null);
});

test('client names: full, first, and two with the same first name', () => {
  assert.deepEqual(matchClients('Mila', clients).map(c => c.id), ['c2']);
  assert.deepEqual(matchClients('Wendy', clients).map(c => c.id), ['c1', 'c3']);
  assert.deepEqual(matchClients('Wendy Brooks', clients).map(c => c.id), ['c3']);
  assert.deepEqual(matchClients('?', clients), []);
  assert.deepEqual(matchClients('Hale', clients).map(c => c.id), ['c4']);
});

test('dates: today, yesterday, a weekday, never the future', () => {
  assert.equal(resolveDate('today', '2026-12-10'), '2026-12-10');
  assert.equal(resolveDate('yesterday', '2026-12-10'), '2026-12-09');
  assert.equal(resolveDate('Monday', '2026-12-10'), '2026-12-07'); // Dec 10 2026 is a Thursday
  assert.equal(resolveDate('2027-01-01', '2026-12-10'), '2026-12-10');
});

test('AI lines → draft; missing numbers are flagged, never guessed', () => {
  const p = parseLines(`CLIENT: Mila
DATE: today
cable rows | 3 | ? | 20 | - | -
walking lunges | 3 | 20 | bodyweight | - | -
bench press | 3 | 8,8,6 | 95,100,105 | - | -
farmer carry | 2 | ? | 50 | - | 40 yards
plank | 3 | - | - | 45 | -`);
  const d = buildDraft(p, ctx);
  assert.equal(d.client_id, 'c2');
  assert.equal(d.entries[0].exercise_id, byName('Seated cable row'));
  assert.deepEqual(d.entries[0].sets.map(s => [s.reps, s.weight_lb]), [[null, 20], [null, 20], [null, 20]]);
  assert.deepEqual(d.entries[1].sets[0], { set_no: 1, reps: 20, weight_lb: null, seconds: null, distance_yd: null });
  assert.deepEqual(d.entries[2].sets.map(s => [s.reps, s.weight_lb]), [[8, 95], [8, 100], [6, 105]]);
  assert.deepEqual(d.entries[3].sets[1], { set_no: 2, reps: null, weight_lb: 50, seconds: null, distance_yd: 40 });
  assert.deepEqual(d.entries[4].sets.map(s => s.seconds), [45, 45, 45]);
  const problems = workoutProblems(d, exercises);
  assert.deepEqual(problems, ['Seated cable row, set 1: add the reps.', 'Seated cable row, set 2: add the reps.', 'Seated cable row, set 3: add the reps.']);
});

test('the user’s own example, read without the AI', () => {
  const r = roughParse('Today i had a session with Mila. She did cable rows for 3 sets at 20lbs, 3 sets 20 steps walking lunges with bodyweight', exercises, clients);
  const d = buildDraft(r, ctx);
  assert.equal(d.client_id, 'c2');
  assert.deepEqual(d.entries.map(e => e.exercise_id), [byName('Seated cable row'), byName('Walking lunge')]);
  assert.equal(d.entries[0].sets.length, 3);
  assert.equal(d.entries[0].sets[0].weight_lb, 20);
  assert.equal(d.entries[1].sets[2].reps, 20);
  assert.equal(d.entries[1].sets[2].weight_lb, null);
});

test('two Wendys → the trainer is asked which one', () => {
  const d = buildDraft(parseLines('CLIENT: Wendy\nDATE: today\npush ups | 3 | 10 | bodyweight | - | -'), ctx);
  assert.equal(d.client_id, '');
  assert.deepEqual(d.client_options, ['c1', 'c3']);
  assert.match(workoutProblems(d, exercises)[0], /which client/);
});

test('a weighted lift with no weight said is flagged; BW counts as a choice', () => {
  const d = buildDraft(parseLines('CLIENT: Mila\ngoblet squat | 3 | 10 | ? | - | -'), ctx);
  assert.equal(d.entries[0].sets[0].weight_lb, undefined);
  assert.match(workoutProblems(d, exercises)[0], /add the weight/);
  d.entries[0].sets.forEach(s => { s.weight_lb = null; });
  assert.deepEqual(workoutProblems(d, exercises), []);
});

test('summaries and pounds lifted (bodyweight never counts)', () => {
  assert.equal(entrySummary('Goblet squat', [{ reps: 10, weight_lb: 35 }, { reps: 10, weight_lb: 35 }]), 'Goblet squat 2 × 10 @ 35 lb');
  assert.equal(entrySummary('Bench press', [{ reps: 8, weight_lb: 95 }, { reps: 6, weight_lb: 105 }]), 'Bench press 8 @ 95 lb, 6 @ 105 lb');
  assert.equal(poundsLifted([{ reps: 10, weight_lb: 35 }, { reps: 20, weight_lb: null }, { reps: 8, weight_lb: '100' }]), 1150);
});

test('a lift that isn’t on the list stays unmatched instead of becoming a similar one', () => {
  assert.equal(matchExercise('zercher squats', exercises), null);
  assert.equal(matchExercise('barbell bench press', exercises)?.name, 'Bench press');
  assert.equal(matchExercise('heavy goblet squats', exercises)?.name, 'Goblet squat');
});

test('misheard names still find the client; partners are spotted', async () => {
  const { otherClientsMentioned } = await import('../public/js/workouts.js');
  assert.deepEqual(matchClients('Mateo', [{ id: 'm', name: 'Matteo Margalitadze' }]).map(c => c.id), ['m']);
  assert.deepEqual(matchClients('Jonathon', [{ id: 'j', name: 'Jonathan Cohen' }]).map(c => c.id), ['j']);
  assert.deepEqual(matchClients('Mia', [{ id: 'm', name: 'Mila Kostel' }]).map(c => c.id), []);   // too short to guess
  const two = [{ id: 'm', name: 'Matteo Margalitadze' }, { id: 'j', name: 'Jonathan Cohen' }];
  assert.deepEqual(otherClientsMentioned('Matteo and Jonathan partner session', two, 'm'), ['j']);
  assert.deepEqual(otherClientsMentioned('Matteo did squats', two, 'm'), []);
});

test('"500 meter row" is the rowing machine; "with the 25s" is a weight; meters survive the number check', async () => {
  const { dropInvented } = await import('../public/js/workouts.js');
  const d = buildDraft(parseLines('CLIENT: Mila\nrow | 2 | ? | - | - | 500 meters'), ctx);
  assert.equal(exercises.find(e => e.id === d.entries[0].exercise_id).name, 'Rower');
  const text = 'Mila incline dumbbell press 3 sets of 10 with the 25s, sled push 4 rounds of 20 meters at 90 pounds';
  const p = dropInvented(parseLines('CLIENT: Mila\nincline dumbbell press | 3 | 10 | 25 | - | -\nsled push | 4 | ? | 90 | - | 22'), text);
  assert.equal(p.entries[0].sets[0].weight_lb, 25);
  assert.equal(p.entries[0].sets[0].reps, 10);
  assert.equal(p.entries[1].sets[0].distance_yd, 22);
  assert.equal(p.entries[1].sets[0].weight_lb, 90);
});

test('the trainer’s own words fill what the reader left out', () => {
  const text = 'Matteo incline dumbbell press 3 sets of 10 with the 25s, sled push 4 rounds of 20 meters at 90 pounds, then 2 rounds of 500 meter row';
  const p = parseLines('CLIENT: Mila\nincline dumbbell press | 3 | 10 | ? | - | -\nsled push | 4 | ? | 90 | - | -\nrow | 2 | ? | ? | - | -');
  const d = buildDraft(p, { ...ctx, text });
  assert.deepEqual(d.entries[0].sets.map(s => s.weight_lb), [25, 25, 25]);
  assert.deepEqual(d.entries[1].sets.map(s => s.distance_yd), [22, 22, 22, 22]);
  assert.equal(exercises.find(e => e.id === d.entries[2].exercise_id).name, 'Rower');
  assert.deepEqual(d.entries[2].sets.map(s => s.distance_yd), [547, 547]);
  assert.deepEqual(workoutProblems(d, exercises), []);
});
