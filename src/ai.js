// Writes the report's paragraphs with Cloudflare Workers AI (free daily allowance: 10,000 neurons,
// roughly 25–50 reports). If the allowance is used up or the AI is unavailable, the built-in text
// is used instead, so a trainer is never stuck. The rules come from the post-evaluation-report skill.

import { firstName } from '../public/js/report.js';
import { fallbackReport } from '../public/js/fallback.js';
import { LINE_FORMAT } from '../public/js/workouts.js';
export { numberWarnings } from '../public/js/checks.js';

const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];

const SYSTEM = `You write the text for Total Form Fitness "Post Evaluation Reports". A parent or client reads
the report after a fitness assessment. You write in the voice of the trainer who ran the assessment.

Write three things:

1. "why_we_test": 1-2 short paragraphs. Say "We ran [first name] through [station count in words] stations
covering [the categories tested, summarized naturally]". Explain the goal is an honest read on where they are
starting (or, for a re-test, how far they've come), not a passing grade. For a baseline, mention the same
battery will be run again at a future re-test.

2. One field per test named "test_" plus the test's number ("test_01", "test_02", …). Each is 1-2 sentences about THIS
client's own result. The report already prints what each test shows and why it matters, so don't repeat those;
say what the result means for this client, their sport and position (or daily life for general and older clients).

How to compare a result with other people:
- If a test has "comparison", weave that exact meaning into the sentence in natural words (keep any number in it
  exactly). Never make it stronger or weaker.
- If a test has no "comparison", NEVER say or imply it is above, below or near average, typical, normal, strong
  or weak for their age. Describe it as their starting point (baseline) or by its change (re-test).
- If a test has "not_yet": true, the client couldn't do the standard version, and "easier_version" is what they
  did instead. Say so honestly and encouragingly ("not yet"), and frame reaching the standard version as a goal.
  Never use the word "fail".
- If a test has "harder_version", the standard test was comfortable, so they also did the harder version.
- For movement tests you get plain descriptions of each pattern. Say what they did well and what to build.
  Never give a score or count of stations.
For a re-test, mention the change from the baseline when "change" is given, using the numbers given.

3. "coach_focus": 2-4 short paragraphs in the trainer's own voice (first person, "I" and "we").
Reference the client's actual standout results, the 1-2 clearest growth areas, and how they tie into the
trainer's notes (goals, injuries, focus for the next block). Base the plan on the trainer's notes; do not
invent goals, injuries, or history that aren't in them. End with a short warm closing paragraph, e.g.
"Looking forward to this block with [name]. Reach out anytime with questions."

Strict rules:
- Use ONLY the numbers and results given. Never invent a number, time, percentile, ranking or score.
- Never mention percentiles, ranks, or rating labels (no "Excellent", "Poor", "Strong", "Solid", "Building" tags).
  Judgment goes in plain prose only.
- Never mention tests that are not in the list, and never mention skipped or missing tests.
- Use the client's pronouns exactly as given.
- Plain text only: no markdown, no bullet points, no headings, no asterisks.
- Warm, specific, confident, encouraging. Never shaming.

Return JSON only, matching the requested schema.`;

const STYLE_EXAMPLE = `Style example (from a real report, tennis, age 12, she/her) — match this tone and length:
Test paragraph: "Measures cardiovascular endurance and pacing under sustained effort. For a tennis player this
aerobic base is what keeps her footwork quality and shot execution intact deep into a third set, long after the
first flashes of explosive play have faded for a less-conditioned opponent."
Coach's Focus paragraph: "Where I want to focus this block is power production. Her 4-meter kneeling medicine
ball throw and her Pallof press result both point to the same thing: the muscle mass behind that rotational power
just isn't there yet, which is completely normal at 12."`;

// One flat string field per test (test_01, test_02, …): the free model leaves arrays of
// per-test paragraphs empty, but fills named fields reliably.
const testKey = num => `test_${num}`;
function schemaFor(data) {
  const props = {
    why_we_test: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 },
    coach_focus: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 },
  };
  data.tests.forEach(t => { props[testKey(t.number)] = { type: 'string', description: `1-2 sentences about ${t.name}` }; });
  return { type: 'object', properties: props, required: ['why_we_test', ...data.tests.map(t => testKey(t.number)), 'coach_focus'] };
}

export class FriendlyError extends Error {
  constructor(message, status = 400) { super(message); this.publicMessage = message; this.status = status; }
}

function clean(s) {
  return String(s || '').replace(/\*\*?|__|^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
}

function parseJSON(raw) {
  if (raw && typeof raw === 'object') return raw;
  const s = String(raw || '');
  const start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('No JSON in AI response');
  return JSON.parse(s.slice(start, end + 1));
}

export function aiInput(data) {
  const n = data.tests.length;
  return {
    client_first_name: firstName(data.clientName),
    pronouns: data.pronouns,
    age: data.age,
    sport: data.sport,
    position: data.position || null,
    assessment_type: data.type,
    station_count: n,
    station_count_in_words: WORDS[n] || String(n),
    trainer_name: data.signoffName,
    trainer_notes: data.coachNotes || '(none given — keep the plan general and grounded in the results)',
    tests: data.tests.map(t => {
      const o = { number: t.number, name: t.name, category: t.category };
      if (t.movementLines) o.movement = t.movementLines;
      else if (t.failed) { o.not_yet = true; o.easier_version = t.extraLine; }
      else { o.result = t.result; if (t.extraLine) o.harder_version = t.extraLine; }
      if (t.printComparison && t.rating && t.rating.wording) o.comparison = t.rating.wording;
      if (data.type === 'Re-Test') {
        if (t.movementLines) o.movement_at_baseline = t.baselineMovement || 'not tested at baseline';
        else o.baseline_result = t.baseline || 'not tested at baseline';
        if (t.change) o.change = t.change.text + (t.change.improved ? ' (improved)' : t.change.diff === 0 ? '' : ' (went the other way)');
      }
      return o;
    }),
  };
}

// Returns { report, source: 'ai' | 'built-in', notice? }. Never throws for AI problems: it falls back.
export async function writeReport(env, data) {
  const fallback = (notice, aiDetail) => ({ report: fallbackReport(data), source: 'built-in', notice, aiDetail });
  if (!env.AI) return fallback('AI writing isn’t set up, so the built-in text was used. Read it and personalize anything you like.');

  let raw;
  try {
    raw = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, {
      messages: [
        { role: 'system', content: SYSTEM + '\n\n' + STYLE_EXAMPLE },
        { role: 'user', content: 'Assessment data:\n' + JSON.stringify(aiInput(data), null, 2) + `\n\nFill these fields: why_we_test, ${data.tests.map(t => testKey(t.number)).join(', ')}, coach_focus.` },
      ],
      response_format: { type: 'json_schema', json_schema: schemaFor(data) },
      max_tokens: 2600,
      temperature: 0.6,
    });
  } catch (e) {
    const msg = String(e && e.message || e);
    if (/4006|daily free allocation|neurons|quota|limit/i.test(msg)) {
      return fallback('Today’s free AI allowance is used up, so the built-in text was used. It resets at 7 p.m. Eastern (8 p.m. in summer) if you’d rather rewrite then.');
    }
    return fallback('The AI writer didn’t respond, so the built-in text was used. You can press Write again to retry the AI.', { problem: msg.slice(0, 500) });
  }

  const rawOut = raw && raw.response !== undefined ? raw.response : raw;
  try {
    const out = parseJSON(rawOut);
    const list = v => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\n\s*\n/) : []).filter(x => typeof x === 'string' && x.replace(/[^a-z]/gi, '').length >= 15);
    const para = t => typeof t === 'string' ? t : t && (t.paragraph || t.text || t.content) || '';
    const items = Array.isArray(out.tests) ? out.tests : out.tests && typeof out.tests === 'object' ? Object.entries(out.tests).map(([k, v]) => (typeof v === 'string' ? { number: k, paragraph: v } : { number: k, ...v })) : [];
    const byNumber = new Map(items.filter(t => t && typeof t === 'object' && t.number != null).map(t => [String(t.number).replace(/\D/g, '').padStart(2, '0'), clean(para(t))]));
    const tests = data.tests.map((t, i) => clean(para(out[testKey(t.number)])) || byNumber.get(t.number) || clean(para(items[i])));
    const report = {
      why_we_test: list(out.why_we_test).map(clean).filter(Boolean).slice(0, 2),
      tests,
      coach_focus: list(out.coach_focus).map(clean).filter(Boolean).slice(0, 4),
    };
    if (tests.some(p => !p) || !report.why_we_test.length || !report.coach_focus.length) throw new Error('incomplete');
    return { report: { ...report, source: 'ai' }, source: 'ai' };
  } catch (e) {
    console.log('AI output not usable:', e && e.message, JSON.stringify(rawOut).slice(0, 3000));
    return fallback('The AI returned something incomplete, so the built-in text was used. You can press Write again to retry the AI.',
      { problem: e && e.message, raw: JSON.stringify(rawOut).slice(0, 4000) });
  }
}


// ── Workout log: the trainer's words → simple lines that public/js/workouts.js reads ──────────
const WORKOUT_SYSTEM = `You turn a personal trainer's spoken or typed summary of a training session into simple lines.
Write ONLY these lines, nothing else:
LINE_FORMAT

Rules:
- One exercise line per exercise, in the order said. Copy the trainer's exact words for the exercise (for example "cable rows").
  Do not rename it, correct it or swap it for a similar exercise.
- Never invent or assume a number. If the trainer did not say the reps, write ? for reps. If they did not say a weight, write ?.
  Write - for time or distance that doesn't apply.
- "3 sets of 10" means sets 3, reps 10. "3x10" means the same. "20 steps" or "10 each side" are reps.
- Weight is in pounds: convert kilograms (1 kg = 2.2 lb). "With the 25s" means 25 lb dumbbells: weight 25.
- Partner or group sessions: write the first client named on the CLIENT line. "bodyweight", "no weight" or a body-weight exercise said without a weight means bodyweight.
- If weights or reps differ by set, list them in order separated by commas.
- Holds and timed work go in time (seconds). Carries, sled pushes and runs go in distance (yards; convert meters).`;

export async function readWorkout(env, text) {
  if (!env.AI) return null;
  try {
    const raw = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, {
      messages: [
        { role: 'system', content: WORKOUT_SYSTEM.replace('LINE_FORMAT', LINE_FORMAT) },
        { role: 'user', content: 'Session summary:\n' + String(text).slice(0, 3000) },
      ],
      max_tokens: 900,
      temperature: 0.1,
    });
    const out = raw && raw.response !== undefined ? raw.response : raw;
    return typeof out === 'string' ? out : JSON.stringify(out);
  } catch (e) {
    console.log('Workout reading failed:', e && e.message);
    return null;
  }
}
