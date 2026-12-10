-- TFF Report Desk database. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it only adds what's missing.
--
-- How access works (enforced by the database itself, not just the website):
--   • TFF uses one shared login. Only someone signed in to it can read or change anything.
--     Signed-out visitors see nothing. Sign-ups are turned off in Supabase, so nobody can make
--     their own account.
--   • Each evaluation records which staff member ran it; that person signs the report and gets the email.
--   • A result can never be saved with a blank value, including one side of a right/left test.

-- ── Staff (who signs each report) ───────────────────────────────────────────
create table if not exists public.staff (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (length(trim(full_name)) > 0),
  credential  text not null default '',          -- e.g. NASM-CPT
  email       text not null check (position('@' in email) > 1),  -- where their reports are emailed
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ── Clients ─────────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (length(trim(name)) > 0),
  dob                  date not null,
  sex                  text not null check (sex in ('female', 'male', 'unspecified')),  -- used only to pick norms
  pronouns             text not null default 'they/them' check (pronouns in ('she/her', 'he/him', 'they/them')),  -- set from sex by the site
  sport                text not null default 'general',
  position             text not null default '',
  guardian_name        text not null default '',
  guardian_consent_at  date,          -- no longer used (TFF handles consent on its own paperwork)
  archived             boolean not null default false,
  created_at           timestamptz not null default now()
);
create index if not exists clients_name_idx on public.clients (name);

-- ── Evaluations (one per test day) ──────────────────────────────────────────
create table if not exists public.evaluations (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients(id) on delete cascade,
  staff_id       uuid not null references public.staff(id),
  eval_date      date not null,
  eval_type      text not null check (eval_type in ('Baseline', 'Re-Test')),
  baseline_id    uuid references public.evaluations(id) on delete set null,
  age_years      int not null check (age_years between 3 and 110),
  sport          text not null default 'general',
  position       text not null default '',
  addons         text[] not null default '{}',
  skipped        jsonb not null default '[]',   -- tests planned but removed: [{test_id, reason}] (never in the report)
  session_log    jsonb not null default '[]',   -- exercises done in the session: [{exercise, sets, reps, weight}]
  health_flags   text[] not null default '{}',
  warmup         text not null default '',    -- what was done, repeated at the re-test
  modifications  text not null default '',
  height_in      numeric,
  weight_lb      numeric,
  resting_hr     int,
  coach_notes    text not null default '',
  next_checkin   text not null default '',
  report         jsonb,
  status         text not null default 'draft' check (status in ('draft', 'review', 'sent', 'failed')),
  error          text,
  sent_at        timestamptz,
  sent_to        text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint retest_has_baseline check (eval_type = 'Baseline' or baseline_id is not null)
);
create index if not exists evaluations_client_idx on public.evaluations (client_id, eval_date desc);

-- ── Results ─────────────────────────────────────────────────────────────────
-- vals:   the standard test's result, e.g. {"r":74,"l":68}. Empty when the client couldn't do it.
-- failed: true when the client couldn't do the standard version (FAIL for the trainer, "Not yet" in the report).
-- extra:  {"version":"easier"|"harder","values":{...}} — the easier version (required when failed)
--         or the harder version (optional, when the standard test was too easy).
create table if not exists public.results (
  id             uuid primary key default gen_random_uuid(),
  evaluation_id  uuid not null references public.evaluations(id) on delete cascade,
  sort           int not null default 0,
  test_id        text not null,
  failed         boolean not null default false,
  extra          jsonb,
  modified       boolean not null default false,
  setting        text not null default '',     -- equipment setting to repeat (ball weight, damper…)
  vals           jsonb not null default '{}',
  display        text not null check (length(trim(display)) > 0),
  status         text not null default 'tracked',
  band           text,
  constraint one_result_per_test unique (evaluation_id, test_id),
  -- No blank inputs anywhere (this blocks half-filled right/left tests).
  constraint vals_complete check (
    jsonb_typeof(vals) = 'object'
    and not jsonb_path_exists(vals, '$.* ? (@ == null || @ == "")')
    and (failed or vals <> '{}'::jsonb)
  ),
  constraint extra_complete check (
    extra is null or (
      extra->>'version' in ('easier', 'harder')
      and jsonb_typeof(extra->'values') = 'object' and extra->'values' <> '{}'::jsonb
      and not jsonb_path_exists(extra->'values', '$.* ? (@ == null || @ == "")')
    )
  ),
  constraint failed_needs_easier check (not failed or coalesce(extra->>'version', '') = 'easier')
);
create index if not exists results_eval_idx on public.results (evaluation_id, sort);

-- ── Send log (every email attempt, so failures are visible) ─────────────────
create table if not exists public.send_log (
  id             bigint generated always as identity primary key,
  evaluation_id  uuid not null references public.evaluations(id) on delete cascade,
  ok             boolean not null,
  detail         text not null default '',
  created_at     timestamptz not null default now()
);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists evaluations_touch on public.evaluations;
create trigger evaluations_touch before update on public.evaluations
  for each row execute function public.touch_updated_at();

-- Projects created before the session log existed get the column here.
alter table public.evaluations add column if not exists session_log jsonb not null default '[]';

-- Consent is handled on TFF's own paperwork, so the database doesn't check it.
drop trigger if exists evaluations_minor_consent on public.evaluations;
drop function if exists public.require_minor_consent();

-- ── Keep-alive (the daily ping reads this so the free project never pauses) ──
create table if not exists public.keepalive (id int primary key);
insert into public.keepalive (id) values (1) on conflict do nothing;

-- ── Row-level security: signed in = full access; signed out = nothing ───────
do $$
declare t text;
begin
  foreach t in array array['staff', 'clients', 'evaluations', 'results', 'send_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "signed in" on public.%I', t);
    execute format('create policy "signed in" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
-- The send log is append-only from the website.
revoke update, delete on public.send_log from authenticated;

alter table public.keepalive enable row level security;
drop policy if exists "anyone can ping" on public.keepalive;
create policy "anyone can ping" on public.keepalive for select to anon, authenticated using (true);


-- ── Training hub (also in training.sql, for projects set up before it existed) ──

alter table public.clients add column if not exists trainer_id uuid references public.staff(id) on delete set null;

create table if not exists public.exercises (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  kind        text not null default 'weight' check (kind in ('weight', 'bodyweight', 'time', 'distance')),
  aliases     text[] not null default '{}',   -- other ways trainers say it ("cable rows", "rows")
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create unique index if not exists exercises_name_unique on public.exercises (lower(name));

create table if not exists public.workouts (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid not null references public.clients(id) on delete cascade,
  staff_id      uuid not null references public.staff(id),
  workout_date  date not null,
  notes         text not null default '',
  said          text not null default '',      -- what the trainer said or typed, kept for reference
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists workouts_client_idx on public.workouts (client_id, workout_date desc);
create index if not exists workouts_date_idx on public.workouts (workout_date);

create table if not exists public.workout_sets (
  id           bigint generated always as identity primary key,
  workout_id   uuid not null references public.workouts(id) on delete cascade,
  exercise_id  uuid not null references public.exercises(id),
  sort         int not null default 0,          -- exercise order in the session
  set_no       int not null default 1 check (set_no between 1 and 50),
  reps         int check (reps between 0 and 1000),
  weight_lb    numeric check (weight_lb >= 0 and weight_lb <= 2000),   -- empty = bodyweight / no load (never counted in pounds lifted)
  seconds      int check (seconds between 0 and 36000),
  distance_yd  numeric check (distance_yd >= 0 and distance_yd <= 100000),
  constraint set_has_a_number check (reps is not null or seconds is not null or distance_yd is not null)
);
create index if not exists workout_sets_workout_idx on public.workout_sets (workout_id, sort, set_no);
create index if not exists workout_sets_exercise_idx on public.workout_sets (exercise_id);

drop trigger if exists workouts_touch on public.workouts;
create trigger workouts_touch before update on public.workouts
  for each row execute function public.touch_updated_at();

do $$ declare t text; begin
  foreach t in array array['exercises', 'workouts', 'workout_sets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "signed in" on public.%I', t);
    execute format('create policy "signed in" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Starting exercise list. Trainers add more on the Exercises page.
insert into public.exercises (name, kind, aliases) values
  ('Back squat', 'weight', '{squat,squats,barbell squat}'),
  ('Front squat', 'weight', '{}'),
  ('Goblet squat', 'weight', '{goblet squats,goblets}'),
  ('Box squat', 'weight', '{}'),
  ('Leg press', 'weight', '{}'),
  ('Trap bar deadlift', 'weight', '{hex bar deadlift,trap bar,hex bar}'),
  ('Deadlift', 'weight', '{conventional deadlift,deadlifts}'),
  ('Romanian deadlift', 'weight', '{rdl,rdls,romanian deadlifts}'),
  ('Single-leg RDL', 'weight', '{single leg rdl,single leg deadlift}'),
  ('Hip thrust', 'weight', '{hip thrusts,barbell hip thrust}'),
  ('Glute bridge', 'bodyweight', '{glute bridges,bridges}'),
  ('Bulgarian split squat', 'weight', '{bulgarians,split squat,rear foot elevated split squat,rfess}'),
  ('Walking lunge', 'weight', '{walking lunges,lunges,lunge}'),
  ('Reverse lunge', 'weight', '{reverse lunges}'),
  ('Step-up', 'weight', '{step ups,step-ups,box step up}'),
  ('Leg extension', 'weight', '{leg extensions}'),
  ('Hamstring curl', 'weight', '{leg curl,leg curls,hamstring curls}'),
  ('Nordic curl', 'bodyweight', '{nordics,nordic hamstring curl}'),
  ('Calf raise', 'weight', '{calf raises}'),
  ('Bench press', 'weight', '{bench,barbell bench}'),
  ('Dumbbell bench press', 'weight', '{db bench,dumbbell bench,dumbbell press}'),
  ('Incline dumbbell press', 'weight', '{incline press,incline db press,incline bench}'),
  ('Overhead press', 'weight', '{shoulder press,military press,ohp}'),
  ('Dumbbell shoulder press', 'weight', '{db shoulder press,seated shoulder press}'),
  ('Landmine press', 'weight', '{}'),
  ('Push-up', 'bodyweight', '{push ups,push-ups,pushups,pushup}'),
  ('Dip', 'bodyweight', '{dips}'),
  ('Pull-up', 'bodyweight', '{pull ups,pull-ups,pullups}'),
  ('Chin-up', 'bodyweight', '{chin ups,chin-ups,chinups}'),
  ('Lat pulldown', 'weight', '{lat pull down,pulldown,pulldowns,lat pulldowns}'),
  ('Seated cable row', 'weight', '{cable row,cable rows,seated row,seated rows,rows,row}'),
  ('Dumbbell row', 'weight', '{db row,one arm row,single arm row,dumbbell rows}'),
  ('Inverted row', 'bodyweight', '{inverted rows,trx row,trx rows}'),
  ('Face pull', 'weight', '{face pulls}'),
  ('Biceps curl', 'weight', '{curl,curls,bicep curls,dumbbell curl}'),
  ('Triceps pushdown', 'weight', '{tricep pushdown,pushdowns,rope pushdown}'),
  ('Lateral raise', 'weight', '{lateral raises,side raises}'),
  ('Farmer carry', 'distance', '{farmer carries,farmers carry,farmer walk,farmers walk}'),
  ('Suitcase carry', 'distance', '{suitcase carries}'),
  ('Sled push', 'distance', '{sled pushes,sled}'),
  ('Kettlebell swing', 'weight', '{kb swing,kb swings,swings,kettlebell swings}'),
  ('Med ball slam', 'weight', '{ball slams,slams,med ball slams}'),
  ('Med ball rotational throw', 'weight', '{rotational throw,med ball throw,med ball throws}'),
  ('Box jump', 'bodyweight', '{box jumps}'),
  ('Broad jump', 'bodyweight', '{broad jumps}'),
  ('Pallof press', 'weight', '{pallof}'),
  ('Plank', 'time', '{planks,front plank}'),
  ('Side plank', 'time', '{side planks}'),
  ('Dead bug', 'bodyweight', '{dead bugs}'),
  ('Bird dog', 'bodyweight', '{bird dogs}'),
  ('GHD back extension', 'bodyweight', '{back extension,back extensions,ghd,hyperextension,hyperextensions}'),
  ('Copenhagen plank', 'time', '{copenhagen,copenhagens}'),
  ('Bike', 'time', '{assault bike,air bike,fan bike,bike sprint}'),
  ('Rower', 'distance', '{row erg,rowing,erg}'),
  ('Treadmill run', 'distance', '{run,treadmill,running}')
on conflict ((lower(name))) do nothing;
