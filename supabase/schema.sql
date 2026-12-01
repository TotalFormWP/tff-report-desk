-- TFF Report Desk database. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it only adds what's missing.
--
-- Privacy rules (enforced by the database itself, not just the website):
--   • A trainer can only see and change their own clients, evaluations and results.
--   • The owner (is_owner = true) can see and change everything.
--   • Nobody can make themselves an owner from the website.
--   • A client under 18 can't be evaluated until a parent or guardian's consent is recorded.
--   • A result can never be saved with a blank value, including one side of a right/left test.

-- ── Trainer profiles ────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null default '',
  full_name   text not null default '',
  credential  text not null default '',          -- e.g. NASM-CPT
  is_owner    boolean not null default false,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_owner from public.profiles where id = auth.uid()), false);
$$;

-- ── Clients ─────────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id                   uuid primary key default gen_random_uuid(),
  trainer_id           uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name                 text not null check (length(trim(name)) > 0),
  dob                  date not null,
  sex                  text not null check (sex in ('female', 'male', 'unspecified')),  -- used only to pick norms
  pronouns             text not null default 'they/them' check (pronouns in ('she/her', 'he/him', 'they/them')),
  sport                text not null default 'general',
  position             text not null default '',
  guardian_name        text not null default '',
  guardian_consent_at  date,          -- date the parent/guardian consent form was signed (required under 18)
  archived             boolean not null default false,
  created_at           timestamptz not null default now()
);
create index if not exists clients_trainer_idx on public.clients (trainer_id, name);

-- ── Evaluations (one per test day) ──────────────────────────────────────────
create table if not exists public.evaluations (
  id             uuid primary key default gen_random_uuid(),
  trainer_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  client_id      uuid not null references public.clients(id) on delete cascade,
  eval_date      date not null,
  eval_type      text not null check (eval_type in ('Baseline', 'Re-Test')),
  baseline_id    uuid references public.evaluations(id) on delete set null,
  age_years      int not null check (age_years between 3 and 110),
  sport          text not null default 'general',
  position       text not null default '',
  addons         text[] not null default '{}',
  skipped        jsonb not null default '[]',  -- tests planned but skipped: [{test_id, reason}] (never in the report)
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
create table if not exists public.results (
  id             uuid primary key default gen_random_uuid(),
  trainer_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  evaluation_id  uuid not null references public.evaluations(id) on delete cascade,
  sort           int not null default 0,
  test_id        text not null,
  version        text not null default 'standard' check (version in ('standard', 'easier', 'harder')),
  modified       boolean not null default false,
  setting        text not null default '',     -- equipment setting to repeat (ball weight, damper…)
  vals           jsonb not null,               -- every input the test needs, e.g. {"r":74,"l":68}
  display        text not null check (length(trim(display)) > 0),
  status         text not null default 'tracked',
  band           text,
  constraint one_result_per_test unique (evaluation_id, test_id),
  -- No blank inputs: every value present and not null (this blocks half-filled right/left tests).
  constraint vals_complete check (
    jsonb_typeof(vals) = 'object' and vals <> '{}'::jsonb
    and not jsonb_path_exists(vals, '$.* ? (@ == null || @ == "")')
  )
);
create index if not exists results_eval_idx on public.results (evaluation_id, sort);

-- ── Send log (every email attempt, so failures are visible) ─────────────────
create table if not exists public.send_log (
  id             bigint generated always as identity primary key,
  trainer_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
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

-- Minors: no evaluation without recorded parent/guardian consent.
create or replace function public.require_minor_consent() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select dob, guardian_consent_at into c from public.clients where id = new.client_id;
  if c.dob is not null and new.eval_date < (c.dob + interval '18 years')::date and c.guardian_consent_at is null then
    raise exception 'Parent or guardian consent must be recorded before evaluating a client under 18.';
  end if;
  return new;
end $$;
drop trigger if exists evaluations_minor_consent on public.evaluations;
create trigger evaluations_minor_consent before insert or update of client_id, eval_date on public.evaluations
  for each row execute function public.require_minor_consent();

-- ── Keep-alive (the daily ping reads this so the free project never pauses) ──
create table if not exists public.keepalive (id int primary key);
insert into public.keepalive (id) values (1) on conflict do nothing;

-- ── Row-level security ──────────────────────────────────────────────────────
alter table public.profiles    enable row level security;
alter table public.clients     enable row level security;
alter table public.evaluations enable row level security;
alter table public.results     enable row level security;
alter table public.send_log    enable row level security;
alter table public.keepalive   enable row level security;

drop policy if exists "read own profile or owner" on public.profiles;
create policy "read own profile or owner" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_owner());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Trainers may only edit their name and credential (never is_owner or email).
revoke update on public.profiles from authenticated;
grant update (full_name, credential) on public.profiles to authenticated;

do $$
declare t text;
begin
  foreach t in array array['clients', 'evaluations', 'results', 'send_log'] loop
    execute format('drop policy if exists "own rows or owner" on public.%I', t);
    execute format($p$create policy "own rows or owner" on public.%I for all to authenticated
      using (trainer_id = auth.uid() or public.is_owner())
      with check (trainer_id = auth.uid() or public.is_owner())$p$, t);
  end loop;
end $$;

-- Results and evaluations must belong to a client the same trainer can see.
drop policy if exists "eval client visible" on public.evaluations;
create policy "eval client visible" on public.evaluations as restrictive for all to authenticated
  using (exists (select 1 from public.clients c where c.id = client_id))
  with check (exists (select 1 from public.clients c where c.id = client_id));
drop policy if exists "result eval visible" on public.results;
create policy "result eval visible" on public.results as restrictive for all to authenticated
  using (exists (select 1 from public.evaluations e where e.id = evaluation_id))
  with check (exists (select 1 from public.evaluations e where e.id = evaluation_id));

drop policy if exists "anyone can ping" on public.keepalive;
create policy "anyone can ping" on public.keepalive for select to anon, authenticated using (true);
