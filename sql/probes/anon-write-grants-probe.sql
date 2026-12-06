-- ============================================================================
-- Silvis Call Schedule - grants PROOF for revision ah (sql/migrations/2026-12-06-anon-write-grants.sql, APPLIED 2026-12-06
-- 07:02:12Z). SEC's proof, run before and after the apply on 2026-12-06 and posted verbatim in SEC 0105. Here it is reformatted,
-- with two changes from the run copy: the indentation is this repo's, and the final message's dash is ASCII (the run copy used an
-- em dash).
--
-- It WRITES NOTHING: the block always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so the vacation row it tries rolls back.
-- It reads:
-- - how many public tables anon may write, the API roles may truncate, and anon may select;
-- - that anon still reads schedule_days and time_off (the public pages);
-- - that anon's insert into time_off is refused, and by what;
-- - that a signed-in member (the oldest linked surgeon profile) still enters his own vacation, on a free day 200-400 days out.
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool. It acts as anon and as that member through
-- SET LOCAL ROLE and request.jwt.claims.
--
-- BEFORE the apply it answered:
--   tables anon may write: 19 | tables the API roles may truncate: 19 | tables anon may select: 19 | anon reads schedule_days: t |
--   anon reads time_off: t | anon inserts time_off: 42501 new row violates row-level security policy for t | member enters a
--   vacation: 1 row
-- AFTER it:
--   tables anon may write: 0 | tables the API roles may truncate: 0 | tables anon may select: 19 | anon reads schedule_days: t |
--   anon reads time_off: t | anon inserts time_off: 42501 permission denied for table time_off | member enters a vacation: 1 row
-- So anon's insert is refused by the missing grant first (the same 42501), anon reads as before, and the member's write lands.
-- ============================================================================
DO $proof$
DECLARE r text := ''; n int; mem uuid; mpid text; d date;
  today_c date := (now() at time zone 'America/Chicago')::date;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind IN ('r','p')
    AND (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE') OR has_table_privilege('anon', c.oid, 'DELETE'));
  r := r || format('tables anon may write: %s | ', n);
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind IN ('r','p')
    AND (has_table_privilege('anon', c.oid, 'TRUNCATE') OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'));
  r := r || format('tables the API roles may truncate: %s | ', n);
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind IN ('r','p') AND has_table_privilege('anon', c.oid, 'SELECT');
  r := r || format('tables anon may select: %s | ', n);
  SELECT u.id, u.person_id INTO mem, mpid FROM public.user_profiles u WHERE u.role = 'surgeon' AND u.person_id IS NOT NULL ORDER BY u.created_at LIMIT 1;
  SELECT g::date INTO d FROM generate_series(today_c + 200, today_c + 400, interval '1 day') g
   WHERE NOT EXISTS (SELECT 1 FROM public.schedule_days s WHERE s.day BETWEEN g::date - 1 AND g::date + 1 AND (s.primary_id = mpid OR s.backup_id = mpid OR s.day_cover_id = mpid))
     AND NOT EXISTS (SELECT 1 FROM public.time_off t WHERE t.person_id = mpid AND g::date BETWEEN t.start_date - 1 AND t.end_date + 1)
   ORDER BY g LIMIT 1;
  PERFORM set_config('request.jwt.claims', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  SELECT count(*) INTO n FROM public.schedule_days;
  r := r || format('anon reads schedule_days: %s | ', n > 0);
  SELECT count(*) INTO n FROM public.time_off;
  r := r || format('anon reads time_off: %s | ', n > 0);
  BEGIN
    INSERT INTO public.time_off (person_id, start_date, end_date, created_by) VALUES (mpid, d, d, 'proof');
    r := r || 'anon inserts time_off: ACCEPTED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('anon inserts time_off: %s %s | ', SQLSTATE, left(SQLERRM, 48));
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    INSERT INTO public.time_off (person_id, start_date, end_date, created_by) VALUES (mpid, d, d, 'proof');
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('member enters a vacation: %s row', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('member enters a vacation: %s %s', SQLSTATE, left(SQLERRM, 48));
  END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
