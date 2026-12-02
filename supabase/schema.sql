-- TFF Report Desk database. Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run again: it only adds what's missing.
--
-- How access works (enforced by the database itself, not just the website):
--   • TFF uses one shared login. Only someone signed in to it can read or change anything.
--     Signed-out visitors see nothing. Sign-ups are turned off in Supabase, so nobody can make
--     their own account.
--   • Each evaluation records which staff member ran it; that person signs the report and gets the email.
--   • A client under 18 can't be evaluated until a parent or guardian's consent is recorded.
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
  pronouns             text not null default 'they/them' check (pronouns in ('she/her', 'he/him', 'they/them')),
  sport                text not null default 'general',
  position             text not null default '',
  guardian_name        text not null default '',
  guardian_consent_at  date,          -- date the parent/guardian consent form was signed (required under 18)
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
  skipped        jsonb not null default '[]',  -- tests planned but removed: [{test_id, reason}] (never in the report)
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
