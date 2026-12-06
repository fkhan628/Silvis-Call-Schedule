-- ============================================================================
-- Silvis Call Schedule - EXECUTE PROOF for revision ag (sql/migrations/2026-12-06-trigger-functions-execute.sql, APPLIED 2026-12-06
-- 06:30:57Z). SEC's proof, run before and after the apply on 2026-12-06 and posted verbatim in SEC 0033. Here it is reformatted,
-- with two changes from the run copy: the indentation is this repo's, and the final message's dash is ASCII (the run copy used an em
-- dash).
--
-- It WRITES NOTHING: the block always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so everything it did rolls back. That
-- includes its probe table, its stand-in body for time_off_vacation_guard() and the vacation row it tries. Do not run its
-- statements one by one: only as this one DO block.
-- It reads four things:
-- - who may execute the three functions (anon / authenticated / service_role);
-- - what the RPC route answers: anon calls the guard directly;
-- - whether the event trigger still turns RLS on for a new public table;
-- - whether the vacation guard still fires as a trigger for a signed-in member. Here the guard's body is swapped, inside the block,
--   for one that only raises VG999 'GUARD FIRED', so the answer shows the trigger ran, whatever the member's day.
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool. It acts as anon and as the oldest linked surgeon
-- profile through SET LOCAL ROLE and request.jwt.claims.
--
-- BEFORE the apply it answered:
--   execute (anon/authenticated/service_role): handle_new_auth_user t/t/t, time_off_vacation_guard t/t/t, rls_auto_enable t/t/t |
--   anon calls the guard directly: 0A000 | event trigger: a new public table has RLS t | member inserts a vacation: VG999 GUARD FIRED
-- AFTER it:
--   execute (anon/authenticated/service_role): handle_new_auth_user f/f/t, time_off_vacation_guard f/f/t, rls_auto_enable f/f/t |
--   anon calls the guard directly: 42501 | event trigger: a new public table has RLS t | member inserts a vacation: VG999 GUARD FIRED
-- So the route answers 42501 (permission denied) where it answered 0A000 (trigger functions can only be called as triggers). The
-- event trigger still turns RLS on, and the guard still runs as a trigger for a member who no longer has EXECUTE.
-- ============================================================================
DO $proof$
DECLARE mem uuid; mpid text; d date; r text := ''; rls boolean;
  today_c date := (now() at time zone 'America/Chicago')::date;
BEGIN
  SELECT format('execute (anon/authenticated/service_role): handle_new_auth_user %s/%s/%s, time_off_vacation_guard %s/%s/%s, rls_auto_enable %s/%s/%s | ',
      has_function_privilege('anon', 'public.handle_new_auth_user()', 'EXECUTE'), has_function_privilege('authenticated', 'public.handle_new_auth_user()', 'EXECUTE'), has_function_privilege('service_role', 'public.handle_new_auth_user()', 'EXECUTE'),
      has_function_privilege('anon', 'public.time_off_vacation_guard()', 'EXECUTE'), has_function_privilege('authenticated', 'public.time_off_vacation_guard()', 'EXECUTE'), has_function_privilege('service_role', 'public.time_off_vacation_guard()', 'EXECUTE'),
      has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE'), has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE'), has_function_privilege('service_role', 'public.rls_auto_enable()', 'EXECUTE'))
    INTO r;
  BEGIN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM public.time_off_vacation_guard();
    r := r || 'anon calls the guard directly: it ran | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('anon calls the guard directly: %s | ', SQLSTATE);
  END;
  EXECUTE 'RESET ROLE';
  EXECUTE 'CREATE TABLE public.__sec_rls_probe (id int)';
  SELECT c.relrowsecurity INTO rls FROM pg_class c WHERE c.oid = 'public.__sec_rls_probe'::regclass;
  r := r || format('event trigger: a new public table has RLS %s | ', rls);
  SELECT u.id, u.person_id INTO mem, mpid FROM public.user_profiles u WHERE u.role = 'surgeon' AND u.person_id IS NOT NULL ORDER BY u.created_at LIMIT 1;
  SELECT g::date INTO d FROM generate_series(today_c + 200, today_c + 400, interval '1 day') g
   WHERE NOT EXISTS (SELECT 1 FROM public.schedule_days s WHERE s.day BETWEEN g::date - 1 AND g::date + 1 AND (s.primary_id = mpid OR s.backup_id = mpid OR s.day_cover_id = mpid))
     AND NOT EXISTS (SELECT 1 FROM public.time_off t WHERE t.person_id = mpid AND g::date BETWEEN t.start_date - 1 AND t.end_date + 1)
   ORDER BY g LIMIT 1;
  CREATE OR REPLACE FUNCTION public.time_off_vacation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
    AS $f$ begin raise exception 'GUARD FIRED' using errcode = 'VG999'; end $f$;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  BEGIN
    EXECUTE 'SET LOCAL ROLE authenticated';
    INSERT INTO public.time_off (person_id, start_date, end_date, created_by) VALUES (mpid, d, d, 'proof');
    r := r || 'member inserts a vacation: the guard did not run';
  EXCEPTION WHEN OTHERS THEN r := r || format('member inserts a vacation: %s %s', SQLSTATE, left(SQLERRM, 40));
  END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
