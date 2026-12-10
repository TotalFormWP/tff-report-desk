-- Phase 1 of the Training Hub: the shared exercise list, workouts and their sets, and each client's main trainer.
-- Safe to run more than once. (schema.sql includes this file's contents for new projects.)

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
