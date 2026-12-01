-- Privacy and data-integrity checks. Each block must behave as described; any failure stops the run.
\set ON_ERROR_STOP on
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111', 'ana@tff.test'),
  ('22222222-2222-2222-2222-222222222222', 'ben@tff.test'),
  ('33333333-3333-3333-3333-333333333333', 'owner@tff.test');
update public.profiles set is_owner = true where id = '33333333-3333-3333-3333-333333333333';
do $$ begin
  if (select count(*) from public.profiles) <> 3 then raise exception 'FAIL: profiles not auto-created'; end if;
  raise notice 'ok 0 - profiles created on invite';
end $$;

-- Trainer Ana adds an adult client and a minor with consent.
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.clients (id, name, dob, sex, pronouns, sport) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Adult Client', '1990-05-01', 'male', 'he/him', 'golf');
insert into public.clients (id, name, dob, sex, pronouns, sport, guardian_name, guardian_consent_at) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Teen Client', '2012-03-10', 'female', 'she/her', 'soccer', 'Parent', '2026-11-30');
insert into public.clients (id, name, dob, sex, pronouns) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Teen No Consent', '2013-01-01', 'male', 'he/him');
insert into public.evaluations (id, client_id, eval_date, eval_type, age_years) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-01', 'Baseline', 36),
  ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-01', 'Baseline', 14);

-- 1. A minor without recorded consent can't be evaluated.
do $$ begin
  insert into public.evaluations (client_id, eval_date, eval_type, age_years)
  values ('aaaaaaaa-0000-0000-0000-000000000003', '2026-12-01', 'Baseline', 13);
  raise exception 'FAIL: minor evaluated without consent';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 1 - minor without consent blocked (%)', sqlerrm;
end $$;

-- 2. A half-filled right/left result can't be saved.
do $$ begin
  insert into public.results (evaluation_id, test_id, vals, display)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'grip', '{"r": 80, "l": null}', '80 lb');
  raise exception 'FAIL: null side saved';
exception when check_violation then raise notice 'ok 2 - null side blocked';
end $$;
do $$ begin
  insert into public.results (evaluation_id, test_id, vals, display)
  values ('eeeeeeee-0000-0000-0000-000000000001', 'grip', '{"r": 80, "l": ""}', '80 lb');
  raise exception 'FAIL: empty side saved';
exception when check_violation then raise notice 'ok 3 - empty side blocked';
end $$;
insert into public.results (evaluation_id, test_id, vals, display, status, band)
values ('eeeeeeee-0000-0000-0000-000000000001', 'grip', '{"r": 80, "l": 76}', '156 lb combined', 'rated5', 'below');

-- 3. A re-test must point at a baseline.
do $$ begin
  insert into public.evaluations (client_id, eval_date, eval_type, age_years)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '2027-02-01', 'Re-Test', 36);
  raise exception 'FAIL: re-test without baseline';
exception when check_violation then raise notice 'ok 4 - re-test needs a baseline';
end $$;

-- 4. Trainer Ben sees none of Ana's data and can't write into it.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ declare n int; begin
  select (select count(*) from public.clients) + (select count(*) from public.evaluations) + (select count(*) from public.results) into n;
  if n <> 0 then raise exception 'FAIL: Ben sees % of Ana''s rows', n; end if;
  raise notice 'ok 5 - other trainer sees nothing';
end $$;
do $$ declare n int; begin
  update public.clients set name = 'Hacked' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: Ben updated Ana''s client'; end if;
  raise notice 'ok 6 - other trainer cannot edit';
end $$;
do $$ begin
  insert into public.evaluations (trainer_id, client_id, eval_date, eval_type, age_years)
  values ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-02', 'Baseline', 36);
  raise exception 'FAIL: Ben attached an evaluation to Ana''s client';
exception when insufficient_privilege then raise notice 'ok 7 - cannot attach to someone else''s client';
end $$;
do $$ begin
  insert into public.clients (trainer_id, name, dob, sex) values ('11111111-1111-1111-1111-111111111111', 'Planted', '2000-01-01', 'male');
  raise exception 'FAIL: Ben created a client as Ana';
exception when insufficient_privilege then raise notice 'ok 8 - cannot create rows as another trainer';
end $$;

-- 5. A trainer can't make themselves the owner.
do $$ begin
  update public.profiles set is_owner = true where id = auth.uid();
  raise exception 'FAIL: self-promoted to owner';
exception when insufficient_privilege then raise notice 'ok 9 - cannot become owner';
end $$;

-- 6. The owner sees everyone's data.
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ declare n int; begin
  select count(*) into n from public.clients;
  if n <> 3 then raise exception 'FAIL: owner sees % clients', n; end if;
  raise notice 'ok 10 - owner sees all clients';
end $$;

-- 7. Signed-out visitors see nothing but the keep-alive row.
set role anon;
reset request.jwt.claim.sub;
do $$ declare n int; begin
  select count(*) into n from public.keepalive;
  if n <> 1 then raise exception 'FAIL: keepalive unreadable'; end if;
  if (select count(*) from public.clients) + (select count(*) from public.evaluations) + (select count(*) from public.results)
     + (select count(*) from public.profiles) <> 0 then
    raise exception 'FAIL: signed-out visitor can read data';
  end if;
  raise notice 'ok 11 - signed-out: keep-alive only';
end $$;
reset role;
\echo 'ALL DATABASE CHECKS PASSED'
