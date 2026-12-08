// Built-in report text, used when the free AI allowance is used up or the AI is unavailable.
// It follows the same rules as the AI: one paragraph per test covering what it measures and why
// it matters for this client's sport; comparisons only for rated/reference tests; no labels.

import { pronounSet, TESTS } from './catalog.js';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];

// Sport families decide the "why it matters" sentence.
export function family(sport, age) {
  if (['soccer', 'lacrosse', 'football', 'hockey', 'basketball', 'volleyball'].includes(sport)) return 'field';
  if (['baseball', 'tennis', 'golf'].includes(sport)) return 'rotational';
  if (sport === 'wrestling') return 'combat';
  if (sport === 'running') return 'endurance';
  return age >= 50 ? 'senior' : 'general';
}

const SPORT_WORD = { soccer: 'soccer', lacrosse: 'lacrosse', football: 'football', hockey: 'hockey', basketball: 'basketball',
  volleyball: 'volleyball', baseball: 'baseball', tennis: 'tennis', golf: 'golf', wrestling: 'wrestling', running: 'running' };

// What each test measures (one sentence) and why it matters by family.
const TEXT = {
  grip: ['Measures total grip force from both hands, one of the best single markers of overall strength.',
    { field: 'It shows up in every contested ball, tackle and battle for position, and it tracks how strong the whole body is getting.',
      rotational: 'A firm grip controls the bat, racket or club through contact without strangling the swing.',
      combat: 'In wrestling, grip is often the difference between controlling a tie-up and losing it.',
      endurance: 'For a runner it is a simple check on overall strength, which protects against injury as mileage builds.',
      general: 'It tracks how strong the whole body is getting, and it is closely linked to long-term health.',
      senior: 'Grip strength is closely tied to independence and long-term health, which makes it one of the most useful numbers we track.' }],
  broad_jump: ['Tests explosive leg power: how much force the legs can produce in one quick effort.',
    { field: 'That same burst drives the first step, the jump for a header or rebound, and every change of pace.',
      rotational: 'Leg drive is where a powerful swing or serve starts.', combat: 'Explosive legs power every shot and level change.',
      endurance: 'Leg power keeps stride quality up and adds a finishing kick.', general: 'Leg power is the foundation for jumping, sprinting and moving well in any sport or activity.', senior: 'Leg power keeps everyday movements quick and safe.' }],
  situps: ['Measures how many quality sit-ups can be done in 30 seconds, a test of core strength and endurance.',
    { field: 'A strong, enduring core holds posture through contact and keeps sprints and cuts efficient late in a game.',
      rotational: 'The core links the legs to the arms, so it decides how much power reaches the bat or racket.', combat: 'Core endurance keeps position strong through scrambles.',
      endurance: 'A core that doesn’t fatigue keeps running form tall in the closing stretch.', general: 'Core endurance supports posture and protects the lower back during everyday activity and play.', senior: 'Core endurance supports posture and the lower back.' }],
  flexed_arm_hang: ['Tests upper-body pulling strength and endurance by holding the chin above a bar for as long as possible.',
    { field: 'Pulling strength and shoulder stability help hold off opponents and protect the shoulders in falls and contact.',
      rotational: 'Strong, stable shoulders and upper back protect the throwing or hitting arm from repetitive load.', combat: 'Pulling endurance is central to controlling an opponent.',
      endurance: 'Upper-back strength keeps the arm swing and posture strong late in a run.', general: 'It is a clear measure of upper-body strength relative to body weight, which grows quickly with consistent training.', senior: 'Upper-body strength makes lifting and carrying easier.' }],
  pushups_90: ['Measures upper-body pushing endurance, doing push-ups to a steady beat with a set depth.',
    { field: 'That pushing strength is used to fend off, hold position and get up quickly from the ground.',
      rotational: 'Chest and shoulder endurance support a durable throwing or hitting arm through long sessions.', combat: 'Pushing endurance helps create space and hold position.',
      endurance: 'A strong upper body keeps arm drive steady.', general: 'It shows how well the chest, shoulders and trunk work together, and it is one of the clearest numbers to watch improve.', senior: 'Pushing strength helps with getting up from the floor.' }],
  shuttle_10x5: ['Tests speed and agility over ten quick lengths with repeated stops and turns.',
    { field: 'Every game is a series of short bursts, stops and turns, and this test captures exactly that.',
      rotational: 'Quick feet get the body set before the swing or shot.', combat: 'Fast changes of direction carry over to scrambles and re-attacks.',
      endurance: 'It checks the speed and coordination that steady running can neglect.', general: 'It combines speed, balance and coordination in one simple test.', senior: 'Quick, controlled changes of direction help prevent falls.' }],
  shuttle_5105: ['Measures change-of-direction speed: sprinting, stopping and reversing in both directions.',
    { field: 'Cutting both ways quickly is what beats a defender or recovers on defense.',
      rotational: 'Court and field coverage depend on getting into position quickly in either direction.', combat: 'Lateral quickness carries over to shots and sprawls.',
      endurance: 'It checks lateral strength that straight-line running does not build.', general: 'Running both directions also shows whether one side is quicker than the other.', senior: 'It checks quick, balanced movement in both directions.' }],
  sls_closed: ['Tests balance on one leg with the eyes closed, which relies on the body’s own sense of position.',
    { field: 'Single-leg control protects the knees and ankles on landings and cuts.', rotational: 'A stable base lets the body rotate around it with control.',
      combat: 'Balance under load keeps a wrestler on their feet.', endurance: 'Every running stride is a single-leg landing, so this is about efficiency and injury resistance.',
      general: 'Good single-leg balance protects the joints and makes every exercise more effective.', senior: 'Balance is one of the strongest protections against falls.' }],
  sls_open: ['Tests standing balance on one leg with the eyes open.',
    { general: 'Balance underpins confident, steady movement in everything from stairs to sport.', senior: 'Single-leg balance is closely linked to fall risk, so it is one of the most important numbers we track.' }],
  back_ext_hold: ['Measures how long the lower back, glutes and hamstrings can hold the body level, a test of posterior-chain endurance.',
    { field: 'A strong posterior chain powers sprinting and protects the lower back and hamstrings.', rotational: 'It protects the lower back through the repeated bending and rotation of the sport.',
      combat: 'It protects the back through lifts and scrambles.', endurance: 'It keeps posture upright and the hips driving late in a run.',
      general: 'Weak endurance here is linked to later back pain, so it is a valuable number to build.', senior: 'It supports posture and protects the lower back.' }],
  pushups: ['Tests upper-body pushing endurance with push-ups to failure in good form.',
    { general: 'It shows how the chest, shoulders and trunk hold up under repeated effort.', field: 'Pushing strength helps hold position and fend off contact.', rotational: 'It supports a durable throwing or hitting arm.', combat: 'It helps create space and hold position.', endurance: 'It keeps arm drive strong.', senior: 'Pushing strength helps with getting up from the floor.' }],
  plank: ['Measures how long the trunk can hold a straight line without sagging.',
    { general: 'A stable core transfers force between the upper and lower body and protects the lower back.', field: 'It keeps posture solid through contact and quick changes of direction.', rotational: 'Core stability lets power travel from the legs into the swing instead of leaking away.', combat: 'It holds position under pressure.', endurance: 'It keeps running form tall when tired.', senior: 'It supports posture and the lower back.' }],
  rower_1000: ['Tests aerobic fitness and pacing over a 1,000-meter row.',
    { general: 'It is a joint-friendly measure of how well the heart and lungs support sustained work.', field: 'Aerobic fitness speeds recovery between sprints, so quality stays high late in a game.', rotational: 'A strong aerobic base keeps focus and technique sharp through long sessions.', combat: 'It speeds recovery between periods.', endurance: 'It is a direct read on aerobic capacity.', senior: 'It shows how well the heart and lungs support sustained effort.' }],
  treadmill_mile: ['Measures aerobic fitness and pacing over one mile.', { general: 'For a runner it is the most sport-specific fitness test we have.' }],
  sprint_10_20: ['Measures acceleration over the first 10 yards and speed through 20 yards.', { general: 'Most plays are won in the first few steps, so this captures the speed that matters most.' }],
  sprint_10: ['Measures first-step acceleration over 10 yards.', { general: 'The first few steps decide most races to the ball and first-step reactions.' }],
  copenhagen: ['Tests inner-thigh and groin strength with a side plank supported at the knee, each side.',
    { general: 'Groin strains are common in kicking, cutting and skating sports, and this strength helps protect against them.', combat: 'Hip and groin strength protects against strains in scrambles and shots.' }],
  rot_throw: ['Measures rotational power by throwing a medicine ball across the body, each side.',
    { general: 'The same hip-to-shoulder sequence drives a swing, throw or shot, and comparing sides shows any imbalance.' }],
  chest_pass: ['Measures upper-body pushing power with a seated two-handed chest pass.', { general: 'Fast, powerful pushing is what wins blocks and fends off tackles.' }],
  sl_broad_jump: ['Tests single-leg power and landing control, jumping and sticking the landing on each leg.', { general: 'Take-offs and landings often happen on one leg, and comparing sides shows any imbalance.' }],
  pullups: ['Measures pulling strength with strict pull-ups.', { general: 'Pulling strength is central to controlling an opponent and protecting the shoulders.' }],
  fan_bike_30: ['Tests all-out anaerobic power over 30 seconds on the fan bike.', { general: 'It reflects the short, intense efforts the sport demands, without impact on the joints.' }],
  nordic: ['Measures eccentric hamstring strength: how slowly the body can be lowered forward from kneeling.',
    { general: 'Programs built on this exercise cut hamstring injuries by about half, so it is a key number for sprinting athletes.' }],
  chair_stand: ['Counts full stands from a chair in 30 seconds, a measure of lower-body strength.', { general: 'Leg strength is what makes getting up, climbing stairs and walking confidently feel easy.' }],
  arm_curl: ['Counts arm curls in 30 seconds, a measure of upper-body strength.', { general: 'It reflects the strength used to carry groceries, lift and reach.' }],
  back_scratch: ['Measures shoulder mobility by reaching one hand over the shoulder and the other up the back.',
    { general: 'Shoulder mobility affects reaching overhead, getting dressed and moving freely.', rotational: 'Shoulder mobility lets the swing reach a full, smooth range.' }],
  up_and_go: ['Times standing from a chair, walking around a cone 8 feet away and sitting back down.', { general: 'It combines speed, agility and balance, and it is closely linked to staying steady on your feet.' }],
  step_2min: ['Counts knee lifts in two minutes of marching in place, a measure of aerobic endurance.', { general: 'It shows how well the heart and lungs support everyday activity like walking and climbing stairs.' }],
  movement_full: ['Looks at how well the movements daily life depends on are done: balance, hinging, squatting, lunging, pushing, pulling and cardio.', { general: 'It shows exactly which patterns to build so everyday movement stays strong and safe.' }],
  movement_check: ['Looks at movement quality in the hinge, squat, lunge, push and pull.', { general: 'Clean patterns make every exercise more effective and keep joints healthy as training loads increase.' }],
};

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// "What it shows" for the report: one fixed sentence per test.
export function whatItShows(testId) {
  return (TEXT[testId] || ['Measures an important part of overall fitness.'])[0];
}

// "Why it matters": the benefit of being good at it, for this client's sport (or daily life).
export function whyItMatters(testId, sportKey, age) {
  const whyMap = (TEXT[testId] || [null, {}])[1];
  const fam = family(sportKey, age);
  let line = whyMap[fam] || whyMap.general || '';
  if (SPORT_WORD[sportKey]) line = line.replace(/the sport/g, SPORT_WORD[sportKey]);
  return line;
}

function resultSentence(t, data, name, p, retest) {
  let out = '';
  if (t.movementLines) {
    const clean = t.movementLines.filter(l => /clean and controlled/.test(l)).map(l => l.split(':')[0].toLowerCase());
    const work = t.movementLines.filter(l => !/clean and controlled/.test(l)).map(l => l.split(':')[0].toLowerCase());
    if (clean.length) out += `${cap(listText(clean))} ${clean.length > 1 ? 'were' : 'was'} clean and controlled. `;
    if (work.length) out += `${cap(listText(work))} ${work.length > 1 ? 'are' : 'is'} where we'll focus first.`;
    if (!out) out = 'We will build on these patterns from here.';
  } else if (t.failed) {
    out = `Not there yet on the standard version, so we recorded the easier one to give ${p.obj} a number to beat. Getting to the full version is a clear goal for this block.`;
  } else if (t.printComparison && t.rating && t.rating.wording) {
    out = `That's ${t.rating.wording}.`;
  } else if (!retest) {
    out = `This is ${p.pos} starting number, and it's the one we'll measure progress against.`;
  }
  if (!t.failed && t.extraLine) out += ` The standard test was comfortable, so we also recorded the harder version.`;
  if (retest && t.change) out += ' ' + (t.change.firstPass ? `${name} passed the standard version for the first time, a real milestone.` : changeSentence(t));
  return out.replace(/\s+/g, ' ').trim() || 'This result gives us a clear starting point.';
}
const first = n => String(n || '').trim().split(/\s+/)[0] || 'They';

export function fallbackReport(data) {
  const p = pronounSet(data.pronouns);
  const be = p.sub === 'they' ? 'are' : 'is';
  const name = first(data.clientName);
  const fam = family(data.sportKey, data.age);
  const n = data.tests.length;
  const cats = [...new Set(data.tests.map(t => t.category.toLowerCase()))];
  const catText = cats.length > 1 ? cats.slice(0, -1).join(', ') + ' and ' + cats[cats.length - 1] : cats[0] || 'fitness';
  const retest = data.type === 'Re-Test';

  const why = [retest
    ? `We ran ${name} back through the same ${WORDS[n] || n} stations covering ${catText}. The point of a re-test is to see honestly how far ${p.sub} ${p.sub === 'they' ? 'have' : 'has'} come since the baseline, so the next block of training builds on what is working and targets what still needs attention.`
    : `We ran ${name} through ${WORDS[n] || n} stations covering ${catText}. The goal isn't a passing grade on any one test — it's an honest read on where ${p.sub} ${be} starting today, so ${p.pos} training plan matches what ${p.sub} actually ${p.sub === 'they' ? 'need' : 'needs'}. We'll run this same battery again at a future re-test, which is when these numbers start to mean something.`];

  // The report prints "What it shows" and "Why it matters" from fixed text; this is only the
  // personal part: the client's own result.
  const tests = data.tests.map(t => resultSentence(t, data, name, p, retest));

  const lc = t => t.name.replace(/\b([A-Z])([a-z])/g, (m, a, b) => a.toLowerCase() + b);
  const strong = data.tests.filter(t => t.rating && ['excellent', 'above', 'above_range', 'above_avg', 'average_plus'].includes(t.rating.band)).map(lc);
  const build = data.tests.filter(t => t.rating && ['poor', 'below', 'below_range', 'below_avg'].includes(t.rating.band) && t.testId !== 'pushups_90').map(lc);
  const improved = retest ? data.tests.filter(t => t.change && t.change.improved).map(lc) : [];

  const focus = [];
  if (retest && improved.length) focus.push(`The headline from this re-test is progress: ${listText(improved.slice(0, 4))} ${improved.length > 1 ? 'all ' : ''}moved in the right direction since the baseline. That is the result of consistent work, and it's the base we'll keep building on.`);
  else if (strong.length) focus.push(`${name}'s standout ${strong.length > 1 ? 'results today were' : 'result today was'} ${listText(strong.slice(0, 3))}. ${strong.length > 1 ? 'Those are real strengths' : 'That is a real strength'}, and we'll keep them sharp while we work on the rest.`);
  else focus.push(`This assessment gives us a clear, honest starting point for ${name}, and every number in it is one we can build on.`);
  if (build.length) focus.push(`Where I want to focus this block is ${listText(build.slice(0, 2))}. ${build.length > 1 ? 'Those are the clearest opportunities' : 'That is the clearest opportunity'} right now, and ${build.length > 1 ? 'they respond' : 'it responds'} well to consistent training.`);
  if (data.coachNotes && data.coachNotes.trim()) focus.push(data.coachNotes.trim());
  focus.push(`Looking forward to this block with ${name}. Reach out anytime with questions.`);

  return { why_we_test: why, tests, coach_focus: focus.slice(0, 4), source: 'built-in' };
}

const UNIT_WORD = { lb: ['pound', 'pounds'], reps: ['rep', 'reps'], s: ['second', 'seconds'], time: ['second', 'seconds'], in: ['inch', 'inches'],
  cal: ['calorie', 'calories'], steps: ['step', 'steps'], deg: ['degree', 'degrees'] };

function changeSentence(t) {
  const c = t.change;
  if (!c || c.diff === 0) return 'That matches the baseline result.';
  if (c.pct == null && c.text) return `${c.text}.`;
  const unit = (TESTS[t.testId] || {}).unit;
  const lower = (TESTS[t.testId] || {}).better === 'lower';
  const amt = Math.round(Math.abs(c.diff) * 100) / 100;
  const w = (UNIT_WORD[unit] || ['', ''])[amt === 1 ? 0 : 1];
  if (lower) return `That's ${amt} ${w} ${c.improved ? 'faster' : 'slower'} than at the baseline.`;
  return `That's ${amt} ${w} ${c.improved ? 'more' : 'less'} than at the baseline.`;
}

function listText(a) {
  const b = a.map(x => x.replace(/^(\d)/, '$1'));
  return b.length > 1 ? b.slice(0, -1).join(', ') + ' and ' + b[b.length - 1] : b[0] || '';
}
