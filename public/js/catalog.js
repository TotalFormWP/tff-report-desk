// The TFF assessment system as data: every test, how it's run, which client gets which battery,
// sport add-ons, and how each result is rated. This mirrors the approved team briefing
// (December 1, 2026). Change the briefing first, then this file.

import { gripCuts, youthCuts, pushupCuts, sftRange, slsAverage, SOURCES } from './norms.js';

// ── Site settings ────────────────────────────────────────────────────────────
export const SETTINGS = {
  // Team decision on youth push-ups: true = rated against the 1985 President's Challenge
  // standards with the wording safeguard; false = tracked only, like adults.
  youthPushupsRated: true,
  // The GRIPX dynamometer reads up to 198 lb per hand.
  dynamometerMax: 198,
  sessionMinutes: 45,
};

// ── Health flags from the safety screen (TFF intake paperwork) ───────────────
export const HEALTH_FLAGS = [
  { id: 'clearance', label: 'Needs medical clearance', note: 'All-out tests are removed until cleared. Grip and the movement assessment can still be done.' },
  { id: 'concussion', label: 'Recent concussion, not yet cleared', note: 'Grip and the movement assessment only.' },
  { id: 'neck', label: 'Neck', note: 'Removes sit-ups and hangs.' },
  { id: 'shoulder', label: 'Shoulder', note: 'Removes hangs, pull-ups, push-ups, planks, throws, back scratch and arm curl.' },
  { id: 'elbow_wrist', label: 'Elbow, wrist or hand', note: 'Removes grip, hangs, pull-ups, push-ups, planks, throws and arm curl.' },
  { id: 'low_back', label: 'Lower back', note: 'Removes sit-ups, throws, plank, rowing, back-extension hold and Nordic lower.' },
  { id: 'hip_groin', label: 'Hip or groin', note: 'Removes jumps, sprints, shuttles, Copenhagen plank, chair stands and stepping.' },
  { id: 'hamstring', label: 'Hamstring (strain in the last 3 months)', note: 'Removes sprints, shuttles, back-extension hold and Nordic lower.' },
  { id: 'knee', label: 'Knee', note: 'Removes jumps, sprints, shuttles, rowing, biking, chair stands and stepping.' },
  { id: 'ankle_foot', label: 'Ankle or foot', note: 'Removes jumps, sprints, shuttles, running and balance tests.' },
  { id: 'balance', label: 'Balance concerns', note: 'Nothing removed. Stand within arm’s reach for single-leg and up-and-go tests.' },
];

// Which body areas each test loads. Flagging an area removes every test that loads it.
// All-out tests are also removed for "needs medical clearance" and "concussion".
const LOADS = {
  grip: { areas: ['elbow_wrist'] },
  broad_jump: { areas: ['knee', 'ankle_foot', 'hip_groin'], allOut: true },
  situps: { areas: ['low_back', 'neck', 'hip_groin'], allOut: true },
  flexed_arm_hang: { areas: ['shoulder', 'elbow_wrist', 'neck'], allOut: true },
  pushups_90: { areas: ['shoulder', 'elbow_wrist'], allOut: true },
  shuttle_10x5: { areas: ['knee', 'ankle_foot', 'hip_groin', 'hamstring'], allOut: true },
  shuttle_5105: { areas: ['knee', 'ankle_foot', 'hip_groin', 'hamstring'], allOut: true },
  sls_closed: { areas: ['ankle_foot', 'knee'] },
  sls_open: { areas: ['ankle_foot', 'knee'] },
  back_ext_hold: { areas: ['low_back', 'hamstring'], allOut: true },
  pushups: { areas: ['shoulder', 'elbow_wrist'], allOut: true },
  plank: { areas: ['shoulder', 'elbow_wrist', 'low_back'], allOut: true },
  rower_1000: { areas: ['low_back', 'knee'], allOut: true },
  treadmill_mile: { areas: ['knee', 'ankle_foot', 'hip_groin', 'hamstring'], allOut: true },
  sprint_10_20: { areas: ['hamstring', 'knee', 'ankle_foot', 'hip_groin'], allOut: true },
  sprint_10: { areas: ['hamstring', 'knee', 'ankle_foot', 'hip_groin'], allOut: true },
  copenhagen: { areas: ['hip_groin', 'shoulder', 'knee'], allOut: true },
  rot_throw: { areas: ['low_back', 'shoulder', 'elbow_wrist'], allOut: true },
  chest_pass: { areas: ['shoulder', 'elbow_wrist'], allOut: true },
  sl_broad_jump: { areas: ['knee', 'ankle_foot', 'hip_groin'], allOut: true },
  pullups: { areas: ['shoulder', 'elbow_wrist'], allOut: true },
  fan_bike_30: { areas: ['knee', 'shoulder'], allOut: true },
  nordic: { areas: ['hamstring', 'knee', 'low_back'], allOut: true },
  chair_stand: { areas: ['knee', 'hip_groin'], allOut: true },
  arm_curl: { areas: ['elbow_wrist', 'shoulder'], allOut: true },
  back_scratch: { areas: ['shoulder'] },
  up_and_go: { areas: ['knee', 'ankle_foot'], concussion: true },
  step_2min: { areas: ['knee', 'hip_groin', 'ankle_foot'], concussion: true },
  movement_full: { areas: [] },
  movement_check: { areas: [] },
};

// True when a flagged body area or health flag means this test should be removed.
export function flaggedOut(testId, flags = []) {
  const L = LOADS[testId] || { areas: [] };
  if (flags.includes('clearance') && L.allOut) return true;
  if (flags.includes('concussion') && (L.allOut || L.concussion)) return true;
  return L.areas.some(a => flags.includes(a));
}
export const AREA_LABEL = Object.fromEntries(HEALTH_FLAGS.map(f => [f.id, f.label]));
export function flagReason(testId, flags = []) {
  const L = LOADS[testId] || { areas: [] };
  const hit = L.areas.filter(a => flags.includes(a)).map(a => AREA_LABEL[a].toLowerCase().replace(/ \(.*\)/, ''));
  if (hit.length) return `Flagged: ${hit.join(', ')}`;
  if (flags.includes('clearance') && L.allOut) return 'Needs medical clearance';
  if (flags.includes('concussion')) return 'Recent concussion';
  return '';
}

export const SKIP_REASONS = ['Health or injury flag', 'Pain during the test', 'Stopped (stop rule)', 'Ran out of time', 'Equipment unavailable', 'Other'];


// Movement assessment stations (TFF's own 0–3 rubric; always tracked).
export const STATIONS = [
  { n: 1, id: 'balance', areas: ['ankle_foot', 'knee'], name: 'Balance in a stretch', how: 'Standing quad stretch, then standing hip-flexor stretch, 20 s per side, no support',
    comps: ['Hand or foot touched down', 'Big sway', 'Gripping the floor with the toes'] },
  { n: 2, id: 'hinge', areas: ['low_back', 'hamstring'], name: 'Hinge', how: 'Hip hinge with a dowel along the back, 5 reps',
    comps: ['Dowel lost contact', 'Knees doing the work instead of the hips'] },
  { n: 3, id: 'squat', areas: ['knee', 'hip_groin'], name: 'Squat', how: 'Sit to a chair and stand, slow, 5 reps, arms crossed',
    comps: ['Knees caving in', 'Heels lifting', 'Dropping into the chair', 'Needed hands'] },
  { n: 4, id: 'lunge', areas: ['knee', 'hip_groin', 'ankle_foot'], name: 'Lunge', how: 'Split squat, 5 per side, hand on support allowed',
    comps: ['Knee caving in', 'Losing balance', 'Can’t lower past a quarter of the way'] },
  { n: 5, id: 'push', areas: ['shoulder', 'elbow_wrist'], name: 'Push', how: 'Incline push-up on a wall or bench, up to 10 reps',
    comps: ['Hips sagging', 'Shoulders shrugging', 'Elbows flaring wide'] },
  { n: 6, id: 'pull', areas: ['shoulder', 'elbow_wrist'], name: 'Pull', how: 'One-arm dumbbell row, hand on a chair, 5–10 lb, 8 per side',
    comps: ['Twisting the trunk', 'Shrugging', 'Jerking the weight'] },
  { n: 7, id: 'cardio', areas: ['clearance'], name: 'Cardio', how: '50–59: 3 easy minutes on the rower. 60+: the 2-minute step. Effort rating 0–10 at the end',
    comps: ['Very breathless', 'Couldn’t talk', 'Slow to recover after 1 minute'] },
];

export const STATION_SCORES = [
  { v: 3, label: '3 · Control, no help, no compensation' },
  { v: 2, label: '2 · Completes it with a compensation' },
  { v: 1, label: '1 · Needs help, support or less range' },
  { v: 0, label: '0 · Pain: stop, note where' },
];

// ── Tests ────────────────────────────────────────────────────────────────────
// unit: 'lb' | 'reps' | 's' | 'in' | 'deg' | 'cal' | 'steps' | 'time' (m:ss) | 'stations'
// fields: inputs the trainer fills (all required). score: the one number used for change.
const T = {};
const def = (id, o) => { T[id] = { id, better: 'higher', fields: [{ k: 'v', label: o.fieldLabel || 'Result' }], ...o }; };

def('grip', {
  name: 'Grip Strength', category: 'Grip & Total-Body Strength', unit: 'lb', minutes: 6,
  fields: [{ k: 'r', label: 'Best right (lb)' }, { k: 'l', label: 'Best left (lb)' }], score: v => v.r + v.l,
  setup: 'Digital dynamometer, handle set so the second finger joint bends 90°. Stand, feet hip-width, arm straight down beside the thigh, held away from the body. One easy practice squeeze.',
  tries: '3 per hand, alternating, 60 s between squeezes. Enter the best of each hand.',
  setting: { label: 'Handle setting', type: 'text' },
  easier: 'Seated, elbow at 90°', harder: null,
});
def('broad_jump', {
  name: 'Standing Broad Jump', category: 'Lower-Body Power', unit: 'in', minutes: 4, fieldLabel: 'Best jump (inches)',
  setup: 'Toes behind a line, two-foot take-off with an arm swing, land on both feet.',
  tries: 'Best of 2 (after 1 practice), line to the back of the nearest heel. Retake if they fall backward.',
  easier: '5 chair squats, scored 0–3', harder: 'Single-leg broad jump, each side',
  easierSpec: { unit: 'score', fields: [{ k: 'v', label: 'Chair-squat score (0–3)' }], max: 3 },
  harderSpec: { unit: 'in', fields: [{ k: 'r', label: 'Right (inches)' }, { k: 'l', label: 'Left (inches)' }] },
});
def('situps', {
  name: '30-Second Sit-Ups', category: 'Core Endurance', unit: 'reps', minutes: 2, fieldLabel: 'Good reps in 30 s',
  setup: 'On a mat, knees bent 90°, feet flat and held by the trainer, fingers laced behind the head.',
  tries: 'Elbows touch the knees, shoulder blades return to the mat. 1 try.',
  easier: 'Crunch, hands sliding up the thighs', harder: 'Holding a 5 lb med ball at the chest',
});
def('flexed_arm_hang', {
  name: 'Flexed-Arm Hang', category: 'Upper-Body Strength Endurance', unit: 's', minutes: 3, fieldLabel: 'Seconds held',
  setup: 'Overhand grip, hands shoulder-width. Lift the client by the thighs until the chin is above the bar, not resting on it. Start the watch when you let go.',
  tries: '1 try. Stop when the eyes drop below the bar.',
  easier: 'Dead hang, then a hang with feet supported', harder: 'Max chin-ups',
  harderSpec: { unit: 'reps', fields: [{ k: 'v', label: 'Chin-ups' }] },
});
def('pushups_90', {
  name: '90° Push-Ups', category: 'Upper-Body Pushing Endurance', unit: 'reps', minutes: 3, fieldLabel: 'Good push-ups',
  setup: 'Hands under the shoulders, body straight. Your fist on the floor under the chest marks the bottom (90° elbow bend). Metronome: one push-up every 3 seconds.',
  tries: '1 set. Stop when they can’t keep the pace or form breaks.',
  easier: 'Knee push-ups, then incline on a bench', harder: 'Feet on a bench',
});
def('shuttle_10x5', {
  name: '10×5 m Shuttle', category: 'Speed & Agility', unit: 's', better: 'lower', minutes: 4, fieldLabel: 'Time (seconds)',
  setup: 'Two lines 5 m (16 ft 5 in) apart, each 4 ft long with a cone at each end, non-slip floor. Start one foot behind a line.',
  tries: '1 walk-through, then 1 timed run: 10 lengths, both feet cross each line. Stop when one foot crosses on the 10th length. To 0.1 s.',
  easier: 'Same course at a fast walk', harder: 'Two runs back to back, 20 s apart',
});
def('shuttle_5105', {
  name: '5-10-5 Shuttle', category: 'Change of Direction', unit: 's', better: 'lower', minutes: 4,
  fields: [{ k: 'r', label: 'Run 1 · starting right (s)' }, { k: 'l', label: 'Run 2 · starting left (s)' }], score: v => Math.min(v.r, v.l),
  setup: 'Start straddling the middle line; touch each line with a hand.',
  tries: '2 runs, one starting each way; record both.',
  easier: 'Same course at a fast walk', harder: 'Two runs back to back, 20 s apart',
});
def('sls_closed', {
  name: 'Single-Leg Stance, Eyes Closed', category: 'Balance', unit: 's', minutes: 5, fieldLabel: 'Best of 3 (s, max 45)', max: 45,
  setup: 'Barefoot, arms crossed, eyes closed. Same standing leg every time.',
  tries: 'Best of 3, capped at 45 s. Stop if the arms uncross, the raised foot touches, the standing foot moves or the eyes open.',
  setting: { label: 'Standing leg', type: 'choice', options: ['Right', 'Left'] },
  easier: 'Fingertip on the wall', harder: 'Eyes closed on a cushion',
});
def('sls_open', {
  name: 'Single-Leg Stance, Eyes Open', category: 'Balance', unit: 's', minutes: 4, fieldLabel: 'Best of 3 (s, max 45)', max: 45,
  setup: 'Barefoot, arms crossed, eyes on a spot at eye level. Same standing leg every time. Stand within arm’s reach.',
  tries: 'Best of 3, capped at 45 s. Stop if the arms uncross, the raised foot touches or the standing foot moves.',
  setting: { label: 'Standing leg', type: 'choice', options: ['Right', 'Left'] },
  easier: 'Fingertip on the wall', harder: 'Eyes closed',
});
def('back_ext_hold', {
  name: 'Back-Extension Hold', category: 'Posterior-Chain Endurance', unit: 's', minutes: 5, fieldLabel: 'Seconds held (max 240)', max: 240,
  setup: 'GHD set flat, feet against the foot plate. Top of the hip bones at the pad’s front edge, trunk hanging free, arms crossed. A dowel or string at shoulder height marks horizontal. Hold position 5 s to check setup, rest, then test.',
  tries: '1 hold. Stop when the body drops below horizontal after 1 warning. Cap 240 s.',
  setting: { label: 'GHD pad setting', type: 'text' },
  easier: 'Prone chest raise on the floor (also for anyone too small for the pads)', harder: 'Holding a 5 lb med ball at the chest',
});
def('pushups', {
  name: 'Push-Ups to Failure', category: 'Upper-Body Pushing Endurance', unit: 'reps', minutes: 3, fieldLabel: 'Good reps',
  setup: 'Standard push-up for everyone who can; knees-down otherwise.',
  tries: '1 set to failure with good form, no rest.',
  setting: { label: 'Push-up style', type: 'choice', options: ['Standard', 'Knees down'] },
  easier: 'Knee push-ups, then incline on a bench', harder: 'Feet on a bench',
});
def('plank', {
  name: 'Plank', category: 'Core Endurance', unit: 's', minutes: 3, fieldLabel: 'Seconds held',
  setup: 'Forearms and toes, straight line from head to heels.',
  tries: '1 hold. Stop when the hips sag or lift after 1 warning.',
  easier: 'From the knees', harder: 'Side plank, each side',
  harderSpec: { unit: 's', fields: [{ k: 'r', label: 'Right side (s)' }, { k: 'l', label: 'Left side (s)' }] },
});
def('rower_1000', {
  name: '1,000 m Row', category: 'Aerobic Fitness', unit: 'time', better: 'lower', minutes: 10, fieldLabel: 'Time (m:ss)',
  setup: 'Concept2, same damper setting each time. Easy setup row first.',
  tries: '1 time trial.',
  setting: { label: 'Damper setting', type: 'text' },
  easier: 'Rower 500 m', harder: null,
  easierSpec: { unit: 'time', fields: [{ k: 'v', label: '500 m time (m:ss)' }] },
});
def('treadmill_mile', {
  name: 'Treadmill 1-Mile Time Trial', category: 'Aerobic Fitness', unit: 'time', better: 'lower', minutes: 12, fieldLabel: 'Time (m:ss)',
  setup: 'Same treadmill and incline each time (record it).',
  tries: '1 time trial.',
  setting: { label: 'Incline', type: 'text' },
  easier: 'Treadmill half-mile', harder: null,
  easierSpec: { unit: 'time', fields: [{ k: 'v', label: 'Half-mile time (m:ss)' }] },
});
def('sprint_10_20', {
  name: '10- and 20-Yard Sprint', category: 'Acceleration', unit: 's', better: 'lower', minutes: 6,
  fields: [{ k: 's10', label: '10-yard split (s)' }, { k: 's20', label: '20-yard time (s)' }], score: v => v.s20,
  setup: 'Stopwatch starts on the first movement from a 2-point stance.',
  tries: 'Best of 2; both splits from the same run.',
  easier: null, harder: null,
});
def('sprint_10', {
  name: '10-Yard Sprint', category: 'Acceleration', unit: 's', better: 'lower', minutes: 4, fieldLabel: 'Best time (s)',
  setup: 'Stopwatch starts on the first movement from a 2-point stance.',
  tries: 'Best of 2.',
  easier: null, harder: null,
});
def('copenhagen', {
  name: 'Copenhagen Plank', category: 'Groin & Hip Strength', unit: 's', minutes: 4,
  fields: [{ k: 'r', label: 'Right side (s)' }, { k: 'l', label: 'Left side (s)' }], score: v => (v.r + v.l) / 2,
  setup: 'Side plank with the top knee on the armless chair seat.',
  tries: 'Hold to failure, each side.',
  easier: 'Side plank from the knees', harder: 'Long lever: ankle on the chair',
});
def('rot_throw', {
  name: 'Rotational Med-Ball Throw', category: 'Rotational Power', unit: 'in', minutes: 5,
  fields: [{ k: 'r', label: 'Best right (inches)' }, { k: 'l', label: 'Best left (inches)' }], score: v => (v.r + v.l) / 2,
  setup: 'Side-on to the lane, throw across the body for distance.',
  tries: 'Best of 2 each side, to the nearest inch.',
  setting: { label: 'Ball weight', type: 'choice', options: ['5 lb', '6 lb', '8 lb', '10 lb', '20 lb'] },
  easier: 'Lighter ball (5 lb)', harder: 'Heavier ball (10 lb)',
});
def('chest_pass', {
  name: 'Seated Chest-Pass Throw', category: 'Upper-Body Power', unit: 'in', minutes: 4, fieldLabel: 'Best throw (inches)',
  setup: 'Sitting on the floor, back against a wall, legs straight. Two-handed chest pass along the lane.',
  tries: 'Best of 2, to where the ball first lands, nearest inch.',
  setting: { label: 'Ball weight', type: 'choice', options: ['5 lb', '6 lb', '8 lb', '10 lb', '20 lb'] },
  easier: 'Lighter ball (5 lb)', harder: 'Heavier ball (10 lb)',
});
def('sl_broad_jump', {
  name: 'Single-Leg Broad Jump', category: 'Single-Leg Power', unit: 'in', minutes: 4,
  fields: [{ k: 'r', label: 'Best right (inches)' }, { k: 'l', label: 'Best left (inches)' }], score: v => (v.r + v.l) / 2,
  setup: 'Toes behind the line on one leg. Jump forward, land on the same leg and hold 2 s.',
  tries: 'Best of 2 each side, line to the back of the heel. Re-try any jump that doesn’t stick.',
  easier: 'Standing broad jump (two feet)', harder: null,
});
def('pullups', {
  name: 'Max Pull-Ups', category: 'Pulling Strength', unit: 'reps', minutes: 3, fieldLabel: 'Good reps',
  setup: 'Overhand, from a dead hang, chin over the bar, no kipping.',
  tries: '1 set to failure.',
  easier: 'Flexed-arm hang, then dead hang', harder: null,
  easierSpec: { unit: 's', fields: [{ k: 'v', label: 'Seconds held' }] },
});
def('fan_bike_30', {
  name: 'Fan-Bike 30-Second Sprint', category: 'Anaerobic Power', unit: 'cal', minutes: 4, fieldLabel: 'Calories in 30 s',
  setup: 'Same seat setting each time. 2-minute easy spin first.',
  tries: '1 all-out 30 s.',
  setting: { label: 'Seat setting', type: 'text' },
  easier: '15 seconds instead of 30', harder: null,
  easierSpec: { unit: 'cal', fields: [{ k: 'v', label: 'Calories in 15 s' }] },
});
def('nordic', {
  name: 'Nordic Hamstring Lower', category: 'Hamstring Strength', unit: 'deg', minutes: 3, fieldLabel: 'Break angle (° forward from upright)',
  setup: 'Kneeling on the GHD pad, ankles locked, hips straight, arms ready to catch. Film side-on at knee height.',
  tries: 'Lower as slowly as possible. Best of 2, 2 minutes apart. Measure the angle where control is lost with a free angle app.',
  easier: 'Band around the chest for support', harder: null,
});
def('chair_stand', {
  name: '30-Second Chair Stand', category: 'Lower-Body Strength', unit: 'reps', minutes: 2, fieldLabel: 'Full stands in 30 s',
  setup: 'Armless chair, 17 in seat, against a wall. Arms crossed on the chest.',
  tries: '1 try after 1–2 practice stands. Count it if past halfway up at the whistle. Arms used to stand = 0.',
  easier: 'Hands on thighs, or a higher seat', harder: 'Holding a dumbbell at the chest',
});
def('arm_curl', {
  name: '30-Second Arm Curl', category: 'Upper-Body Strength', unit: 'reps', minutes: 3, fieldLabel: 'Full curls in 30 s',
  setup: 'Seated, dominant arm, upper arm still. 5 lb dumbbell for women, 8 lb for men.',
  tries: '1 try.',
  easier: 'Lighter dumbbell', harder: null,
});
def('back_scratch', {
  name: 'Back Scratch', category: 'Shoulder Mobility', unit: 'in', minutes: 4, fieldLabel: 'Best (in): gap = minus, overlap = plus',
  allowNegative: true,
  setup: 'One hand over the shoulder, the other up the back.',
  tries: '2 practice + 2 tries, best. Inches between the middle fingers. Stop if painful.',
  easier: null, harder: null,
});
def('up_and_go', {
  name: '8-Foot Up-and-Go', category: 'Agility & Dynamic Balance', unit: 's', better: 'lower', minutes: 4, fieldLabel: 'Best time (s)',
  setup: 'Chair against a wall, cone 8 ft from the front of the seat. Stand within arm’s reach.',
  tries: '1 practice + 2 tries, best, to 0.1 s. Walking only.',
  easier: 'With their usual walking aid', harder: null,
});
def('step_2min', {
  name: '2-Minute Step', category: 'Aerobic Endurance', unit: 'steps', minutes: 4, fieldLabel: 'Right-knee lifts',
  setup: 'Tape on the wall halfway between kneecap and hip bone.',
  tries: 'March in place 2 minutes. Count right-knee lifts reaching the tape. Holding the wall and resting are allowed.',
  easier: 'Lower knee target', harder: null,
});
def('movement_full', {
  name: 'Movement Assessment', category: 'Movement Quality', unit: 'stations', minutes: 15, stations: [1, 2, 3, 4, 5, 6, 7],
  setup: 'Workout-style circuit: balance, hinge, squat, lunge, push, pull, cardio. Score each 0–3 and tick the main compensation.',
  tries: 'One pass through every station.', easier: null, harder: null,
});
def('movement_check', {
  name: 'Movement Check', category: 'Movement Quality', unit: 'stations', minutes: 5, stations: [2, 3, 4, 5, 6],
  setup: 'Five stations: hinge, squat, lunge, push, pull. Score each 0–3 and tick the main compensation.',
  tries: 'One pass through every station.', easier: null, harder: null,
});

export const TESTS = T;

// ── Who gets which battery ───────────────────────────────────────────────────
export const SPORTS = {
  general: { label: 'General fitness', addons: [] },
  soccer: { label: 'Soccer', addons: ['sprint_10_20', 'copenhagen', 'shuttle_5105'], nordic: true },
  lacrosse: { label: 'Lacrosse', addons: ['sprint_10_20', 'shuttle_5105', 'rot_throw'], nordic: true },
  basketball: { label: 'Basketball', addons: ['shuttle_5105', 'sprint_10', 'sls_closed'], nordic: true },
  baseball: { label: 'Baseball', addons: ['rot_throw', 'sprint_10', 'sls_closed'], nordic: true },
  tennis: { label: 'Tennis', addons: ['shuttle_5105', 'rot_throw', 'sprint_10'], holdForYouth: true },
  golf: { label: 'Golf', addons: ['rot_throw', 'sls_closed', 'back_scratch'], holdForYouth: true },
  wrestling: { label: 'Wrestling', addons: ['pullups', 'fan_bike_30', 'copenhagen'], holdForYouth: true },
  running: { label: 'Running', addons: ['sls_closed', 'plank', 'treadmill_mile'], nordic: true },
  football: { label: 'Football', addons: ['sprint_10_20', 'shuttle_5105', 'chest_pass'], nordic: true },
  hockey: { label: 'Hockey', addons: ['copenhagen', 'shuttle_5105', 'fan_bike_30'], nordic: true },
  volleyball: { label: 'Volleyball', addons: ['sl_broad_jump', 'shuttle_5105', 'sls_closed'], nordic: true },
};

export const GROUPS = {
  under10: { label: 'Under 10 · everything tracked', core: ['grip', 'broad_jump', 'situps', 'flexed_arm_hang', 'pushups_90', 'shuttle_10x5'], addonsAt: null, maxAddons: 3 },
  youth: { label: 'Youth, 10–17', core: ['grip', 'broad_jump', 'situps', 'flexed_arm_hang', 'pushups_90', 'shuttle_10x5'], addonsAt: null, maxAddons: 3 },
  young_adult: { label: 'Young adult, 18–24', core: ['grip', 'sls_closed', 'broad_jump', 'back_ext_hold', 'pushups', 'plank', 'rower_1000'], addonsAt: 'rower_1000', maxAddons: 2 },
  adult: { label: 'Adult, 25–49', core: ['grip', 'sls_closed', 'movement_check', 'back_ext_hold', 'pushups', 'plank', 'rower_1000'], addonsAt: 'rower_1000', maxAddons: 2 },
  midlife: { label: 'Adult, 50–59', core: ['grip', 'sls_open', 'sls_closed', 'chair_stand', 'back_ext_hold', 'pushups', 'movement_full', 'step_2min'], addonsAt: null, maxAddons: 0 },
  senior: { label: 'Older adult, 60+', core: ['grip', 'sls_open', 'chair_stand', 'arm_curl', 'back_scratch', 'up_and_go', 'movement_full', 'step_2min'], addonsAt: null, maxAddons: 0 },
};

export function groupFor(age) {
  if (age < 10) return 'under10';
  if (age <= 17) return 'youth';
  if (age <= 24) return 'young_adult';
  if (age <= 49) return 'adult';
  if (age <= 59) return 'midlife';
  return 'senior';
}

export function ageOn(dobISO, onISO) {
  const [y, m, d] = dobISO.split('-').map(Number);
  const [Y, M, D] = onISO.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

// The add-on options for a sport and age: the sport's list, minus anything already in the core,
// plus the GHD swaps the briefing allows. The first `maxAddons` are preselected.
export function addonOptions(sport, age) {
  const s = SPORTS[sport] || SPORTS.general;
  const g = GROUPS[groupFor(age)];
  const core = new Set(coreFor(sport, age));
  const list = s.addons.filter(id => !core.has(id) && !(id === 'treadmill_mile' && core.has('rower_1000')));
  const extra = [];
  if (s.nordic && age >= 10) extra.push('nordic');
  if (s.holdForYouth && age >= 14 && age <= 17) extra.push('back_ext_hold');
  return { listed: list, swaps: extra.filter(id => !core.has(id) && !list.includes(id)), max: g.maxAddons };
}

export function coreFor(sport, age) {
  const g = groupFor(age);
  let core = [...GROUPS[g].core];
  if ((g === 'youth' || g === 'under10') && sport && sport !== 'general') core.push('shuttle_5105');
  // Runners: the treadmill mile replaces the rower.
  if (sport === 'running' && core.includes('rower_1000')) core[core.indexOf('rower_1000')] = 'treadmill_mile';
  return core;
}

// Full ordered battery with the chosen add-ons slotted in (before the hardest cardio for adults).
export function battery(sport, age, addons = []) {
  const core = coreFor(sport, age);
  const g = GROUPS[groupFor(age)];
  const at = g.addonsAt ? core.findIndex(id => id === 'rower_1000' || id === 'treadmill_mile') : -1;
  const adds = addons.filter(id => !core.includes(id));
  return at >= 0 ? [...core.slice(0, at), ...adds, ...core.slice(at)] : [...core, ...adds];
}

export const minutesFor = ids => ids.reduce((n, id) => n + (T[id]?.minutes || 0), 0);

// ── Ratings ──────────────────────────────────────────────────────────────────
// Status: 'rated5' | 'rated3' | 'reference' | 'tracked'. Trainers see `label`; the report only
// ever receives `wording` (plain words that shape the paragraph) and never a label or percentile.

const FIVE = ['poor', 'below', 'average', 'above', 'excellent'];
const FIVE_LABEL = { poor: 'Poor', below: 'Below average', average: 'Average', above: 'Above average', excellent: 'Excellent' };

function fiveBand(x, cuts, lower) {
  const [c20, c40, c60, c80] = cuts;
  if (lower) {
    if (x <= c80) return 'excellent'; if (x <= c60) return 'above'; if (x <= c40) return 'average'; if (x <= c20) return 'below'; return 'poor';
  }
  if (x >= c80) return 'excellent'; if (x >= c60) return 'above'; if (x >= c40) return 'average'; if (x >= c20) return 'below'; return 'poor';
}

// Pronouns come from the sex picked on the client profile (no separate question).
export const pronounsFor = sex => sex === 'female' ? 'she/her' : sex === 'male' ? 'he/him' : 'they/them';

export function pronounSet(p) {
  if (p === 'he/him') return { sub: 'he', obj: 'him', pos: 'his' };
  if (p === 'she/her') return { sub: 'she', obj: 'her', pos: 'her' };
  return { sub: 'they', obj: 'them', pos: 'their' };
}

function who(age, sex) {
  if (age <= 17) return `${age}-year-old ${sex === 'female' ? 'girl' : 'boy'}`;
  return sex === 'female' ? 'women' : 'men';
}

const TRACKED = (why) => ({ status: 'tracked', band: null, label: 'Tracked: compared only with this client’s own results', why, wording: null });

// client: { age, sex: 'female'|'male'|'unspecified', pronouns }
// result: { testId, values, version: 'standard'|'easier'|'harder', modified: bool }
export function rate(client, result) {
  const t = T[result.testId];
  if (!t) return TRACKED('Unknown test');
  const { age, sex } = client;
  const pos = pronounSet(client.pronouns).pos;
  if (result.failed) return { status: 'fail', band: 'fail', label: 'FAIL · couldn’t do the standard version', why: 'Record the easier version so there’s a number to beat', wording: null };
  if (age < 10) return TRACKED('Under 10: every test is tracked');
  if (!['female', 'male'].includes(sex)) return TRACKED('Norms need the client’s sex; it isn’t recorded');
  if (result.version && result.version !== 'standard') return TRACKED('An easier or harder version doesn’t match the study');
  if (result.modified) return TRACKED('Modified for an injury, so it no longer matches the study');
  const score = scoreOf(result.testId, result.values);
  if (score == null) return TRACKED('No result');
  const youthWho = who(age, sex);

  const five = (cuts, source, lower = false, groupText, x = score) => {
    const band = fiveBand(x, cuts, lower);
    const peers = groupText || `a ${youthWho}`;
    return { status: 'rated5', band, label: `${FIVE_LABEL[band]} for ${peers}`, source, wording: wordingFor(band, pos) };
  };

  switch (t.id) {
    case 'grip': {
      const g = gripCuts(age, sex);
      if (!g) return TRACKED('No published norm for this age');
      const r = five(g.cuts, SOURCES.grip, false, age <= 17 ? `a ${youthWho}` : `${youthWho} ${g.group}`);
      const max = SETTINGS.dynamometerMax;
      if (result.values.r >= max || result.values.l >= max) r.note = `A hand read the dynamometer’s maximum (${max} lb); true grip may be higher.`;
      return r;
    }
    case 'broad_jump': case 'situps': case 'flexed_arm_hang': case 'shuttle_10x5': {
      if (age > 17) return TRACKED('Youth norms stop at age 17');
      const cuts = youthCuts(t.id, age, sex);
      if (!cuts) return TRACKED('No published norm for this age');
      const x = t.id === 'broad_jump' ? score * 2.54 : score; // jump norms are published in cm
      return five(cuts, SOURCES.eurofit, t.better === 'lower', undefined, x);
    }
    case 'pushups_90': {
      if (age > 17) return TRACKED('Push-up standards cover ages 10–17');
      if (!SETTINGS.youthPushupsRated) return TRACKED('Team decision: youth push-ups are tracked');
      const c = pushupCuts(age, sex);
      if (!c) return TRACKED('No published norm for this age');
      const band = score >= c[1] ? 'excellent' : score >= c[0] ? 'average_plus' : 'below';
      const label = { excellent: 'Excellent (85th percentile or better)', average_plus: 'At or above average', below: 'Below average' }[band];
      const wording = {
        excellent: `excellent for ${pos} age`,
        average_plus: `at or above average for ${pos} age`,
        // Safeguard: the standards are from 1985, so a low result is never called below average.
        below: 'a good base to build from',
      }[band];
      return { status: 'rated3', band, label: `${label} for a ${youthWho}`, source: SOURCES.pushups, wording,
        note: band === 'below' ? 'Wording safeguard: the report won’t say “below average” (1985 standards).' : undefined };
    }
    case 'chair_stand': case 'arm_curl': case 'step_2min': case 'up_and_go': case 'back_scratch': {
      const r = sftRange(t.id, age, sex);
      if (!r) return TRACKED(age < 60 ? 'Senior Fitness Test norms start at 60; tracked until then' : 'No published norm past 94');
      const [a, b] = r.range;
      const lower = t.id === 'up_and_go';
      const lo = Math.min(a, b), hi = Math.max(a, b);
      let band = score < lo ? 'below_range' : score > hi ? 'above_range' : 'within_range';
      if (lower) band = score > hi ? 'below_range' : score < lo ? 'above_range' : 'within_range';
      const peers = sex === 'female' ? 'women' : 'men';
      const label = { below_range: 'Below the normal range', within_range: 'Within the normal range', above_range: 'Above the normal range' }[band];
      const wording = {
        above_range: `better than most ${peers} ${pos} age`,
        within_range: `within the normal range for ${peers} ${pos} age`,
        below_range: `below the typical range for ${peers} ${pos} age, which is exactly what this block will work on`,
      }[band];
      return { status: 'rated3', band, label: `${label} for ${peers} ${r.group}`, source: SOURCES.sft, wording };
    }
    case 'sls_closed': case 'sls_open': {
      const eyes = t.id === 'sls_closed' ? 'closed' : 'open';
      if (age < 18) return TRACKED('Balance averages start at 18');
      if (eyes === 'closed' && age >= 60) return TRACKED('Ages 60+ are compared with eyes open');
      if (eyes === 'open' && age < 50) return TRACKED('Under 50, almost everyone reaches the 45 s cap with eyes open');
      const a = slsAverage(age, sex, eyes);
      if (!a) return TRACKED('No published average for this age');
      const peers = sex === 'female' ? 'women' : 'men';
      const band = score > a.average ? 'above_avg' : score < a.average ? 'below_avg' : 'at_avg';
      const label = { above_avg: 'Above', below_avg: 'Below', at_avg: 'At' }[band] + ` the typical ${a.average} s for ${peers} ${a.group}`;
      const wording = {
        above_avg: `longer than the typical ${a.average} seconds for ${peers} ${pos} age`,
        below_avg: `a little under the typical ${a.average} seconds for ${peers} ${pos} age`,
        at_avg: `right at the typical ${a.average} seconds for ${peers} ${pos} age`,
      }[band];
      return { status: 'reference', band, label, source: SOURCES.sls, wording, reference: a.average };
    }
    default:
      return TRACKED('No published norms fit our setup');
  }
}

function wordingFor(band, pos) {
  return {
    excellent: `well above average for ${pos} age`,
    above: `above average for ${pos} age`,
    average: `right in line with others ${pos} age`,
    below: `a little below average for ${pos} age, and a clear area to build`,
    poor: `below where most people ${pos} age are, which makes it a priority for this block`,
  }[band];
}

// ── Values, validation, display ──────────────────────────────────────────────
export function parseTime(s) {
  const str = String(s ?? '').trim();
  if (!str) return null;
  const m = str.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(str);
  return Number.isFinite(n) ? n : null;
}

export function parseField(test, raw) {
  const str = String(raw ?? '').trim();
  if (!str) return null;
  if (test.unit === 'time' || test.unit === 's') return parseTime(str);
  const n = Number(str.replace(/[^\d.\-+]/g, ''));
  return Number.isFinite(n) ? n : null;
}

// Returns a list of problems; empty means the result can be saved. Every field is required,
// so a right/left test with one side blank can never be saved.
export function validate(testId, values) {
  const t = T[testId];
  const problems = [];
  if (t.stations) {
    for (const n of t.stations) {
      const s = values && values[`st${n}`];
      if (s === 'skip') continue;
      if (s == null || s === '' || ![0, 1, 2, 3].includes(Number(s))) problems.push(`Score station ${n}`);
    }
    if (t.stations.includes(7) && values.st7 !== 'skip' && (values.effort == null || values.effort === '' || values.effort < 0 || values.effort > 10)) problems.push('Effort rating (0–10) for cardio');
    return problems;
  }
  for (const f of t.fields) {
    const v = values ? values[f.k] : null;
    if (v == null || v === '' || !Number.isFinite(Number(v))) { problems.push(`${f.label} is missing`); continue; }
    if (!t.allowNegative && Number(v) < 0) problems.push(`${f.label} can’t be negative`);
    if (t.max && Number(v) > t.max) problems.push(`${f.label} is above the ${t.max} s cap`);
  }
  if (t.id === 'sprint_10_20' && values && values.s10 >= values.s20) problems.push('The 10-yard split must be faster than the 20-yard time');
  return problems;
}

export function scoreOf(testId, values) {
  const t = T[testId];
  if (!t || !values) return null;
  if (t.stations) return null; // movement scores are never turned into a number for the report
  if (validate(testId, values).length) return null;
  const v = Object.fromEntries(t.fields.map(f => [f.k, Number(values[f.k])]));
  return t.score ? t.score(v) : v.v;
}

const round = (x, d = 1) => Number(Math.round(Number(x + 'e' + d)) + 'e-' + d);

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  const ss = Number.isInteger(s) ? String(s).padStart(2, '0') : s.toFixed(1).padStart(4, '0');
  return `${m}:${ss}`;
}

export function fmtInches(i) {
  const v = round(i, 1);
  if (Math.abs(v) < 24) return `${v} in`;
  const ft = Math.floor(v / 12), inch = round(v - ft * 12, 1);
  return inch ? `${ft} ft ${inch} in` : `${ft} ft`;
}

export function fmtValue(test, x) {
  switch (test.unit) {
    case 'lb': return `${round(x, 1)} lb`;
    case 'reps': return `${x} reps`;
    case 's': return x >= 60 ? fmtTime(x) : `${round(x, 2)} seconds`;
    case 'time': return fmtTime(x);
    case 'in': return fmtInches(x);
    case 'deg': return `${x}°`;
    case 'cal': return `${x} calories`;
    case 'steps': return `${x} steps`;
    default: return String(x);
  }
}

// How the result reads in the report (no rating words, ever).
export function displayResult(testId, values) {
  const t = T[testId];
  if (t.stations) return `${t.stations.length} movement patterns`;
  const v = Object.fromEntries(t.fields.map(f => [f.k, Number(values[f.k])]));
  switch (testId) {
    case 'grip': return `${round(v.r + v.l, 1)} lb combined (right ${round(v.r, 1)}, left ${round(v.l, 1)})`;
    case 'shuttle_5105': return `${round(Math.min(v.r, v.l), 2)} seconds best (${round(v.r, 2)} / ${round(v.l, 2)})`;
    case 'sprint_10_20': return `${round(v.s10, 2)} s (10 yd) · ${round(v.s20, 2)} s (20 yd)`;
    case 'copenhagen': return `Right ${fmtValue(t, v.r)} · Left ${fmtValue(t, v.l)}`;
    case 'rot_throw': case 'sl_broad_jump': return `Right ${fmtInches(v.r)} · Left ${fmtInches(v.l)}`;
    case 'back_scratch': return v.v < 0 ? `${round(-v.v, 1)} in gap` : v.v > 0 ? `${round(v.v, 1)} in overlap` : 'Fingertips touching';
    default: return fmtValue(t, v.v);
  }
}

// Change since baseline, oriented so a positive `better` means improvement.
export function changeOf(testId, now, base) {
  const t = T[testId];
  const a = scoreOf(testId, base), b = scoreOf(testId, now);
  if (a == null || b == null) return null;
  const diff = b - a;
  const improved = t.better === 'lower' ? diff < 0 : diff > 0;
  const pct = a > 0 ? (diff / a) * 100 * (t.better === 'lower' ? -1 : 1) : null;
  let text;
  const abs = Math.abs(round(diff, 2));
  if (diff === 0) text = 'No change';
  else if (t.unit === 'time' || (t.unit === 's' && Math.abs(diff) >= 60)) text = `${improved ? '' : ''}${diff < 0 ? '−' : '+'}${fmtTime(Math.abs(diff))}`;
  else if (t.unit === 'in') text = `${diff < 0 ? '−' : '+'}${round(Math.abs(diff), 1)} in`;
  else text = `${diff < 0 ? '−' : '+'}${abs} ${({ lb: 'lb', reps: 'reps', s: 's', cal: 'cal', steps: 'steps', deg: '°' })[t.unit] || ''}`.trim();
  if (t.better === 'lower' && diff !== 0) text += improved ? ' (faster)' : ' (slower)';
  return { diff, pct: pct == null ? null : round(pct, 1), improved, text };
}

export function movementSummary(values, stations) {
  // Plain-language description per station for the report writer (no scores).
  return stations.map(n => {
    const st = STATIONS[n - 1];
    const s = Number(values[`st${n}`]);
    const comp = values[`c${n}`];
    if (values[`st${n}`] === 'skip') return null; // removed for an injury flag
    if (s === 0) return null; // pain: handled by the trainer directly, never described in the report
    const how = s === 3 ? 'clean and controlled, no help needed'
      : s === 2 ? `completed${comp ? `, with ${comp.toLowerCase()}` : ' with a compensation'}`
      : `needed help, support or a shorter range${comp ? ` (${comp.toLowerCase()})` : ''}`;
    return `${st.name}: ${how}`;
  }).filter(Boolean);
}

// ── Pass/fail and the extra (easier or harder) version ───────────────────────
// The standard test is always tried first and keeps its rating. If the client can't do it, that's a
// FAIL for the trainer ("Not yet" in the report) and the easier version is recorded so there's a
// number to beat. If it's too easy, the harder version is recorded as an extra, tracked result.
export function versionSpec(testId, which) {
  const t = T[testId];
  const spec = which === 'easier' ? t.easierSpec : t.harderSpec;
  return { label: which === 'easier' ? t.easier : t.harder, unit: spec?.unit || t.unit, fields: spec?.fields || t.fields, max: spec?.max ?? t.max, better: spec?.better || t.better };
}

export function validateExtra(testId, extra) {
  if (!extra) return [];
  const spec = versionSpec(testId, extra.version);
  const out = [];
  for (const f of spec.fields) {
    const v = extra.values ? extra.values[f.k] : null;
    if (v == null || v === '' || !Number.isFinite(Number(v))) out.push(`${spec.label}: ${f.label} is missing`);
    else if (spec.max != null && Number(v) > spec.max) out.push(`${spec.label}: ${f.label} is above ${spec.max}`);
  }
  return out;
}

// Full check for one test row: standard result (unless failed) and any extra version.
export function validateRow(row) {
  const t = T[row.testId];
  if (row.failed) {
    if (!t.easier) return ['This test has no easier version to record'];
    if (!row.extra || row.extra.version !== 'easier') return [`Record the easier version (${t.easier})`];
    return validateExtra(row.testId, row.extra);
  }
  return [...validate(row.testId, row.values), ...validateExtra(row.testId, row.extra)];
}

export function displayExtra(testId, extra) {
  if (!extra) return '';
  const spec = versionSpec(testId, extra.version);
  const v = Object.fromEntries(spec.fields.map(f => [f.k, Number(extra.values[f.k])]));
  const one = x => spec.unit === 'score' ? `${x} of 3` : fmtValue({ unit: spec.unit }, x);
  const body = spec.fields.length === 2 ? `Right ${one(v[spec.fields[0].k])} · Left ${one(v[spec.fields[1].k])}` : one(v[spec.fields[0].k]);
  return `${spec.label}: ${body}`;
}

function extraScore(testId, extra) {
  if (!extra) return null;
  const spec = versionSpec(testId, extra.version);
  const vals = spec.fields.map(f => Number(extra.values[f.k]));
  if (vals.some(x => !Number.isFinite(x))) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

// Change since baseline for a whole row, including pass/fail moments.
export function rowChange(testId, now, base) {
  if (!base) return null;
  if (base.failed && !now.failed) return { firstPass: true, diff: 1, improved: true, pct: null, text: 'Passed the standard version for the first time' };
  if (!base.failed && now.failed) return { diff: -1, improved: false, pct: null, text: 'Couldn’t complete the standard version today' };
  if (base.failed && now.failed) {
    if (!now.extra || !base.extra) return null;
    const a = extraScore(testId, base.extra), b = extraScore(testId, now.extra);
    if (a == null || b == null) return null;
    const spec = versionSpec(testId, 'easier');
    const diff = b - a;
    const improved = spec.better === 'lower' ? diff < 0 : diff > 0;
    return { diff, improved, pct: null, text: `${diff === 0 ? 'No change' : `${diff > 0 ? '+' : '−'}${round(Math.abs(diff), 2)}`} on the easier version` };
  }
  return changeOf(testId, now.vals || now.values, base.vals || base.values);
}

// ── What's typical: shown to the trainer before testing ─────────────────────
const UNIT_SHORT = { lb: 'lb', reps: 'reps', s: 's', steps: 'steps', in: 'in', cal: 'cal', deg: '°' };
const ftIn = x => { const i = Math.round(x); return `${Math.floor(i / 12)} ft ${i % 12} in`; };
const unitNum = (t, x) => t.id === 'broad_jump' ? ftIn(x) : t.unit === 'time' ? fmtTime(x) : t.unit === 'lb' ? String(Math.round(x)) : String(round(x, 1));
const unitWord = (t, x) => t.id === 'broad_jump' || t.unit === 'time' ? unitNum(t, x) : `${unitNum(t, x)} ${UNIT_SHORT[t.unit] || ''}`.trim();
const unitRange = (t, a, b) => t.id === 'broad_jump' || t.unit === 'time' ? `${unitNum(t, a)} to ${unitNum(t, b)}` : `${unitNum(t, a)}–${unitNum(t, b)} ${UNIT_SHORT[t.unit] || ''}`.trim();

// Returns { status, typical, excellent, bands: [{label, range}], source, note } or a tracked note.
export function standardsFor(testId, age, sex) {
  const t = T[testId];
  const peers = age <= 17 ? `${sex === 'female' ? 'girls' : 'boys'} age ${age}` : `${sex === 'female' ? 'women' : 'men'}`;
  const none = why => ({ status: 'tracked', note: why });
  if (!t) return none('Unknown test');
  if (t.stations) return none('TFF’s own movement rubric: compared only with the client’s last result.');
  if (age < 10) return none('Under 10: no published standards, so this is tracked.');
  if (!['female', 'male'].includes(sex)) return none('Sex not recorded, so this is tracked.');
  const fiveBands = (cuts, lower, conv = x => x) => {
    const c = cuts.map(conv);
    const count = ['reps', 'steps', 'cal'].includes(t.unit);
    const f = x => unitWord(t, x);
    // Counts: a band runs from its cut point up to one below the next (e.g. 21–22 reps).
    const rng = (lo, hi) => count ? (hi - 1 <= lo ? f(lo) : `${lo}–${hi - 1} ${t.unit}`) : lower ? unitRange(t, hi, lo) : unitRange(t, lo, hi);
    if (lower) return [
      { label: 'Excellent', range: `${f(c[3])} or faster` }, { label: 'Above average', range: rng(c[2], c[3]) },
      { label: 'Average', range: rng(c[1], c[2]) }, { label: 'Below average', range: rng(c[0], c[1]) },
      { label: 'Poor', range: `slower than ${f(c[0])}` }];
    return [
      { label: 'Excellent', range: `${f(c[3])}+` }, { label: 'Above average', range: rng(c[2], c[3]) },
      { label: 'Average', range: rng(c[1], c[2]) }, { label: 'Below average', range: rng(c[0], c[1]) },
      { label: 'Poor', range: `under ${f(c[0])}` }];
  };
  switch (testId) {
    case 'grip': {
      const g = gripCuts(age, sex); if (!g) return none('No published standard for this age.');
      const bands = fiveBands(g.cuts, false);
      return { status: 'rated5', typical: bands[2].range, excellent: bands[0].range, bands, source: SOURCES.grip, peers: age <= 17 ? peers : `${peers} ${g.group}`, note: 'Both hands added together (about half per hand).' };
    }
    case 'broad_jump': case 'situps': case 'flexed_arm_hang': case 'shuttle_10x5': {
      if (age > 17) return none('Youth standards stop at 17, so adults are tracked.');
      const c = youthCuts(testId, age, sex); if (!c) return none('No published standard for this age.');
      const bands = fiveBands(c, t.better === 'lower', testId === 'broad_jump' ? x => x / 2.54 : x => x);
      return { status: 'rated5', typical: bands[2].range, excellent: bands[0].range, bands, source: SOURCES.eurofit, peers };
    }
    case 'pushups_90': {
      if (age > 17) return none('Push-up standards cover ages 10–17.');
      const c = pushupCuts(age, sex); if (!c) return none('No published standard for this age.');
      return { status: 'rated3', typical: `${c[0]} reps (average)`, excellent: `${c[1]}+ reps`, bands: [{ label: 'Excellent (top 15%)', range: `${c[1]}+` }, { label: 'At or above average', range: `${c[0]} to ${c[1] - 1}` }, { label: 'Below average', range: `under ${c[0]}` }],
        source: SOURCES.pushups, peers, note: '1985 data: a rough guide. Not printed on the report.' };
    }
    case 'chair_stand': case 'arm_curl': case 'step_2min': case 'up_and_go': case 'back_scratch': {
      const r = sftRange(testId, age, sex); if (!r) return none(age < 60 ? 'Senior standards start at 60; tracked until then.' : 'No published standard past 94.');
      const [a, b] = r.range;
      const f = x => testId === 'back_scratch' ? (x < 0 ? `${-x} in gap` : x > 0 ? `${x} in overlap` : 'touching') : unitWord(t, x);
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const typical = testId === 'up_and_go' ? `${lo.toFixed(1)}–${hi.toFixed(1)} s` : testId === 'back_scratch' ? `${f(lo)} to ${f(hi)}` : `${lo}–${hi} ${t.unit}`;
      return { status: 'rated3', typical, excellent: testId === 'up_and_go' ? `faster than ${lo.toFixed(1)} s` : testId === 'back_scratch' ? `better than ${f(hi)}` : `more than ${hi} ${t.unit}`, bands: [{ label: 'Normal range (middle 50%)', range: typical }],
        source: SOURCES.sft, peers: `${peers} ${r.group}`, note: testId === 'back_scratch' ? 'Minus = gap between the fingers, plus = overlap.' : undefined };
    }
    case 'sls_closed': case 'sls_open': {
      const eyes = testId === 'sls_closed' ? 'closed' : 'open';
      if (age < 18) return none('Balance averages start at 18.');
      if (eyes === 'closed' && age >= 60) return none('60+ are compared with eyes open.');
      if (eyes === 'open' && age < 50) return none('Under 50, almost everyone reaches the 45 s cap with eyes open.');
      const v = slsAverage(age, sex, eyes); if (!v) return none('No published average for this age.');
      return { status: 'reference', typical: `${v.average} s (average)`, excellent: null, bands: [], source: SOURCES.sls, peers: `${peers} ${v.group}` };
    }
    default: return none('No published standard fits our setup, so this is compared only with the client’s last result.');
  }
}

// Which ratings print on the client's report: only tests backed by solid published studies.
// Youth push-ups (1985 data) are shown to trainers but not printed.
export function printsComparison(testId, rating) {
  return !!rating && ['rated5', 'rated3', 'reference'].includes(rating.status) && testId !== 'pushups_90';
}

export function percentileText(rating) {
  if (!rating) return '';
  switch (rating.band) {
    case 'excellent': return '80th percentile or higher';
    case 'above': return '60th to 80th percentile';
    case 'average': return '40th to 60th percentile';
    case 'below': return '20th to 40th percentile';
    case 'poor': return 'Below the 20th percentile';
    case 'above_range': return 'Above the 75th percentile';
    case 'within_range': return '25th to 75th percentile';
    case 'below_range': return 'Below the 25th percentile';
    default: return '';
  }
}
