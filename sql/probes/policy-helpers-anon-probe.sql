-- ============================================================================
-- Silvis Call Schedule - helpers PROOF for revision aj (sql/migrations/2026-12-06-policy-helpers-anon.sql, APPLIED 2026-12-06
-- 08:44:31Z). SEC's proof: the Silvis block of the server repo's sql/2026-12-06-policy-helpers-anon-proof.sql (server PR #18), byte
-- for byte except the final message's dash, ASCII here (the run copy used an em dash).
--
-- It WRITES NOTHING: the block applies the REVOKE inside itself and always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so
-- everything rolls back (run before the apply it shows the after-state; after the apply the REVOKE is a no-op).
-- It reads: how many SECURITY DEFINER functions anon may execute, before and after the REVOKE; that authenticated and service_role
-- keep the four helpers; that anon can still read every table it may select; that anon calling silvis_role() is refused; that a
-- linked non-scheduler member can still read every table whose policies call a helper, and call the helpers (his person id read
-- back matches).
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool.
--
-- SEC ran it before the apply (note 0217) and after it (note 0247); SEC 0310 gave the raw lines - the block's RAISE message after its
-- "PROOF (rolled back) - " prefix. AFTER the apply:
--   before: anon may execute 0 definer functions | after: 0 | helpers kept by authenticated + service_role: 4 of 4 |
--   anon read fails: 0 of 19 | anon calls silvis_role: 42501 permission denied for function silvis_role |
--   member read fails: 0 of 20 | member calls: ok, silvis_person_id matches: t
-- BEFORE the apply it read the same, except "before: anon may execute 4 definer functions" (the REVOKE inside took them to 0).
-- ============================================================================
DO $proof$
DECLARE r text := ''; n int; fails int; first text; rel regclass; mem uuid; mpid text;
  anon_rels regclass[]; pol_rels regclass[];
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE');
  r := r || format('before: anon may execute %s definer functions | ', n);

  REVOKE EXECUTE ON FUNCTION public.silvis_is_coord(), public.silvis_is_sched(), public.silvis_person_id(), public.silvis_role() FROM PUBLIC, anon;

  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE');
  r := r || format('after: %s | ', n);
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.proname IN ('silvis_is_coord', 'silvis_is_sched', 'silvis_person_id', 'silvis_role')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND has_function_privilege('service_role', p.oid, 'EXECUTE');
  r := r || format('helpers kept by authenticated + service_role: %s of 4 | ', n);

  SELECT array_agg(c.oid::regclass ORDER BY c.relname) INTO anon_rels FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') AND has_table_privilege('anon', c.oid, 'SELECT');
  SELECT array_agg(DISTINCT pol.polrelid::regclass) INTO pol_rels FROM pg_policy pol JOIN pg_depend d ON d.classid = 'pg_policy'::regclass AND d.objid = pol.oid
   WHERE d.refobjid IN ('public.silvis_is_coord()'::regprocedure, 'public.silvis_is_sched()'::regprocedure, 'public.silvis_person_id()'::regprocedure, 'public.silvis_role()'::regprocedure);
  SELECT id, person_id INTO mem, mpid FROM public.user_profiles WHERE role NOT IN ('scheduler', 'admin') AND person_id IS NOT NULL ORDER BY created_at LIMIT 1;

  PERFORM set_config('request.jwt.claims', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  fails := 0; first := NULL;
  FOREACH rel IN ARRAY anon_rels LOOP
    BEGIN EXECUTE format('SELECT count(*) FROM %s', rel) INTO n;
    EXCEPTION WHEN OTHERS THEN fails := fails + 1; first := coalesce(first, rel::text || ' ' || SQLSTATE || ' ' || left(SQLERRM, 40)); END;
  END LOOP;
  r := r || format('anon read fails: %s of %s%s | ', fails, cardinality(anon_rels), coalesce(' (' || first || ')', ''));
  BEGIN PERFORM public.silvis_role(); r := r || 'anon calls silvis_role: ALLOWED | ';
  EXCEPTION WHEN OTHERS THEN r := r || format('anon calls silvis_role: %s %s | ', SQLSTATE, left(SQLERRM, 44)); END;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  fails := 0; first := NULL;
  FOREACH rel IN ARRAY pol_rels LOOP
    BEGIN EXECUTE format('SELECT count(*) FROM %s', rel) INTO n;
    EXCEPTION WHEN OTHERS THEN fails := fails + 1; first := coalesce(first, rel::text || ' ' || SQLSTATE || ' ' || left(SQLERRM, 40)); END;
  END LOOP;
  r := r || format('member read fails: %s of %s%s | ', fails, cardinality(pol_rels), coalesce(' (' || first || ')', ''));
  BEGIN
    PERFORM public.silvis_is_coord(), public.silvis_is_sched(), public.silvis_role();
    r := r || format('member calls: ok, silvis_person_id matches: %s', public.silvis_person_id() IS NOT DISTINCT FROM mpid);
  EXCEPTION WHEN OTHERS THEN r := r || format('member calls: %s %s', SQLSTATE, left(SQLERRM, 44)); END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
