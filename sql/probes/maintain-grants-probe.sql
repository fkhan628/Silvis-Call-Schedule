-- ============================================================================
-- Silvis Call Schedule - grants PROOF for revision ai (sql/migrations/2026-12-06-maintain-grants.sql, APPLIED 2026-12-06
-- 08:02:07Z). SEC's proof, run before and after the apply on 2026-12-06: revision ah's proof (sql/probes/anon-write-grants-probe.sql)
-- with the two additions SEC posted in note 0204 - a MAINTAIN count after the TRUNCATE count, and, after the member's vacation, the
-- member's claim of the first open primary more than 14 days out through claim_open_slot (SECURITY DEFINER: it locks as the owner).
-- Reformatted here like ah's: this repo's indentation, and an ASCII dash in the final message (the run copy used an em dash).
--
-- It WRITES NOTHING: the block always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so the vacation and the claim roll back.
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool.
--
-- BEFORE the apply it answered as AFTER below, except: tables the API roles may maintain (lock / vacuum): 21.
-- AFTER it:
--   tables anon may write: 0 | tables the API roles may truncate: 0 | tables the API roles may maintain (lock / vacuum): 0 | tables
--   anon may select: 19 | anon reads schedule_days: t | anon reads time_off: t | anon inserts time_off: 42501 permission denied for
--   table time_off | member enters a vacation: one row | member claims an open primary: done
--   (the vacation's row count is spelled out here; the run prints the digit)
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
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace WHERE s.nspname = 'public' AND c.relkind IN ('r','p')
    AND (has_table_privilege('anon', c.oid, 'MAINTAIN') OR has_table_privilege('authenticated', c.oid, 'MAINTAIN'));
  r := r || format('tables the API roles may maintain (lock / vacuum): %s | ', n);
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
  BEGIN
    PERFORM public.claim_open_slot((SELECT day FROM public.schedule_days WHERE day > today_c + 14 AND primary_id IS NULL ORDER BY day LIMIT 1), 'primary');
    r := r || ' | member claims an open primary: done';
  EXCEPTION WHEN OTHERS THEN r := r || format(' | member claims an open primary: %s %s', SQLSTATE, split_part(SQLERRM, ':', 1));
  END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
