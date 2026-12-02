-- Access and data-integrity checks for the shared-login setup. Any failure stops the run.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'desk@totalformfitness.com');

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.staff (id, full_name, credential, email) values
  ('55555555-0000-0000-0000-000000000001', 'Eddy Paez', 'NASM-CPT', 'eddy@totalformfitness.com');
insert into public.clients (id, name, dob, sex, pronouns, sport) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Adult Client', '1990-05-01', 'male', 'he/him', 'golf');
insert into public.clients (id, name, dob, sex, pronouns, sport, guardian_name, guardian_consent_at) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Teen Client', '2012-03-10', 'female', 'she/her', 'soccer', 'Parent', '2026-11-30');
insert into public.clients (id, name, dob, sex, pronouns) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Teen No Consent', '2013-01-01', 'male', 'he/him');
insert into public.evaluations (id, client_id, staff_id, eval_date, eval_type, age_years) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', '2026-12-01', 'Baseline', 36),
  ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000001', '2026-12-01', 'Baseline', 14);
do $$ begin raise notice 'ok 0 - signed in: can add staff, clients and evaluations'; end $$;

do $$ begin
  insert into public.evaluations (client_id, staff_id, eval_date, eval_type, age_years)
  values ('aaaaaaaa-0000-0000-0000-000000000003', '55555555-0000-0000-0000-000000000001', '2026-12-01', 'Baseline', 13);
  raise exception 'FAIL: minor evaluated without consent';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok 1 - minor without consent blocked';
end $$;

do $$ begin
  insert into public.evaluations (client_id, eval_date, eval_type, age_years)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-02', 'Baseline', 36);
  raise exception 'FAIL: evaluation without a staff member';
exception when not_null_violation then raise notice 'ok 2 - every evaluation names who ran it';
end $$;

do $$ begin
  insert into public.results (evaluation_id, test_id, vals, display) values ('eeeeeeee-0000-0000-0000-000000000001', 'grip', '{"r": 80, "l": null}', 'x');
  raise exception 'FAIL: null side saved';
exception when check_violation then raise notice 'ok 3 - null side blocked';
end $$;
do $$ begin
  insert into public.results (evaluation_id, test_id, vals, display) values ('eeeeeeee-0000-0000-0000-000000000001', 'grip', '{}', 'x');
  raise exception 'FAIL: empty result saved';
exception when check_violation then raise notice 'ok 4 - empty result blocked';
end $$;
do $$ begin
  insert into public.results (evaluation_id, test_id, failed, vals, display) values ('eeeeeeee-0000-0000-0000-000000000001', 'pushups', true, '{}', 'Not yet');
  raise exception 'FAIL: fail saved without the easier version';
exception when check_violation then raise notice 'ok 5 - a fail needs the easier version recorded';
end $$;
do $$ begin
  insert into public.results (evaluation_id, test_id, vals, extra, display) values ('eeeeeeee-0000-0000-0000-000000000001', 'plank', '{"v": 60}', '{"version":"harder","values":{"r":30}}', 'x');
  insert into public.results (evaluation_id, test_id, vals, extra, display) values ('eeeeeeee-0000-0000-0000-000000000001', 'situps', '{"v": 20}', '{"version":"harder","values":{"r":null}}', 'x');
  raise exception 'FAIL: blank extra saved';
exception when check_violation then raise notice 'ok 6 - blank harder-version value blocked';
end $$;
insert into public.results (evaluation_id, test_id, failed, vals, extra, display)
values ('eeeeeeee-0000-0000-0000-000000000001', 'pushups', true, '{}', '{"version":"easier","values":{"v":8}}', 'Not yet');
insert into public.results (evaluation_id, test_id, vals, extra, display)
values ('eeeeeeee-0000-0000-0000-000000000001', 'plank', '{"v": 60}', '{"version":"harder","values":{"r":30,"l":28}}', '1:00');
do $$ begin raise notice 'ok 7 - valid fail + easier, and standard + harder, both save'; end $$;

do $$ begin
  insert into public.evaluations (client_id, staff_id, eval_date, eval_type, age_years)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', '2027-02-01', 'Re-Test', 36);
  raise exception 'FAIL: re-test without baseline';
exception when check_violation then raise notice 'ok 8 - re-test needs a baseline';
end $$;

do $$ begin

  insert into public.send_log (evaluation_id, ok, detail) values ('eeeeeeee-0000-0000-0000-000000000001', true, 'x');
  begin
    update public.send_log set ok = false;
    raise exception 'FAIL: send log edited';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok 9 - send log is append-only';
exception when insufficient_privilege then raise notice 'ok 9 - send log is append-only';
end $$;

set role anon;
reset request.jwt.claim.sub;
do $$ declare n int; begin
  if (select count(*) from public.keepalive) <> 1 then raise exception 'FAIL: keepalive unreadable'; end if;
  begin
    select count(*) into n from public.clients;
    raise exception 'FAIL: signed-out visitor read clients';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.clients (name, dob, sex) values ('x', '2000-01-01', 'male');
    raise exception 'FAIL: signed-out visitor wrote a client';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok 10 - signed out: keep-alive only, no reads or writes';
end $$;
reset role;
\echo 'ALL DATABASE CHECKS PASSED'
