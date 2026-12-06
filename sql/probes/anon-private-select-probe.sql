-- ============================================================================
-- Silvis Call Schedule - PROOF for revision ak (sql/migrations/2026-12-06-anon-private-select.sql, APPLIED 2026-12-06 09:45:29Z).
-- SEC's proof: the Silvis block of the server repo's sql/2026-12-06-anon-private-select-proof.sql (server PR #19), byte for byte
-- (that block is ASCII; only this header is SIL's).
--
-- It WRITES NOTHING: the block applies the REVOKE inside itself and always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so
-- everything rolls back (run before the apply it shows the after-state; after the apply the REVOKE is a no-op). Codes and counts
-- only - no row content leaves the block.
-- It reads: how many of the eleven private tables anon may select, before and after the REVOKE; that authenticated keeps SELECT on
-- all eleven; that anon still reads every table it may select with 0 failures (an anon policy that read a revoked table would fail
-- here); that anon is refused (42501) on every private table; that a linked non-scheduler member reads all eleven with 0 failures and
-- sees his own profile.
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool.
--
-- SEC ran it before the apply (note 0313, 03:13 CT) and after it (note 0348, 03:46 CT). SEC 0348 gave the BEFORE line raw - the
-- block's RAISE message after its "PROOF (rolled back) - " prefix:
--   before: anon may select 11 of 11 private tables | after: 0 | authenticated keeps SELECT on 11 of 11 |
--   anon reads the 8 tables it may still select: 0 fails | anon refused (42501) on 11 of 11 private tables |
--   member reads the 11 private tables: 0 fails | member sees his own profile: t
-- AFTER the apply it read the same, except that it begins "before: anon may select 0 of 11 private tables" (SEC 0348).
-- ============================================================================
DO $proof$
DECLARE r text := ''; n int; fails int; refused int; first text; rel regclass; mem uuid;
  priv regclass[] := ARRAY['public.audit_log', 'public.call_offers', 'public.call_periods', 'public.call_schedule_snapshots', 'public.east_vacation_reviews', 'public.notification_preferences', 'public.notifications', 'public.office_contacts', 'public.office_notification_state', 'public.shift_trade_requests', 'public.user_profiles']::regclass[];
  pub_rels regclass[];
BEGIN
  SELECT count(*) INTO n FROM unnest(priv) AS u(t) WHERE has_table_privilege('anon', t, 'SELECT');
  r := r || format('before: anon may select %s of %s private tables | ', n, cardinality(priv));
  REVOKE SELECT ON TABLE public.audit_log, public.call_offers, public.call_periods, public.call_schedule_snapshots, public.east_vacation_reviews, public.notification_preferences, public.notifications, public.office_contacts, public.office_notification_state, public.shift_trade_requests, public.user_profiles FROM anon;
  SELECT count(*) INTO n FROM unnest(priv) AS u(t) WHERE has_table_privilege('anon', t, 'SELECT');
  r := r || format('after: %s | ', n);
  SELECT count(*) INTO n FROM unnest(priv) AS u(t) WHERE has_table_privilege('authenticated', t, 'SELECT');
  r := r || format('authenticated keeps SELECT on %s of %s | ', n, cardinality(priv));
  SELECT array_agg(c.oid::regclass ORDER BY c.relname) INTO pub_rels FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') AND has_table_privilege('anon', c.oid, 'SELECT');
  SELECT id INTO mem FROM public.user_profiles WHERE role NOT IN ('scheduler', 'admin') AND person_id IS NOT NULL ORDER BY created_at LIMIT 1;

  PERFORM set_config('request.jwt.claims', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  fails := 0; first := NULL;
  FOREACH rel IN ARRAY pub_rels LOOP
    BEGIN EXECUTE format('SELECT count(*) FROM %s', rel) INTO n;
    EXCEPTION WHEN OTHERS THEN fails := fails + 1; first := coalesce(first, rel::text || ' ' || SQLSTATE); END;
  END LOOP;
  r := r || format('anon reads the %s tables it may still select: %s fails%s | ', cardinality(pub_rels), fails, coalesce(' (' || first || ')', ''));
  refused := 0; first := NULL;
  FOREACH rel IN ARRAY priv LOOP
    BEGIN EXECUTE format('SELECT count(*) FROM %s', rel) INTO n; first := coalesce(first, rel::text || ' READ');
    EXCEPTION WHEN insufficient_privilege THEN refused := refused + 1;
              WHEN OTHERS THEN first := coalesce(first, rel::text || ' ' || SQLSTATE); END;
  END LOOP;
  r := r || format('anon refused (42501) on %s of %s private tables%s | ', refused, cardinality(priv), coalesce(' (' || first || ')', ''));
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  fails := 0; first := NULL;
  FOREACH rel IN ARRAY priv LOOP
    BEGIN EXECUTE format('SELECT count(*) FROM %s', rel) INTO n;
    EXCEPTION WHEN OTHERS THEN fails := fails + 1; first := coalesce(first, rel::text || ' ' || SQLSTATE); END;
  END LOOP;
  r := r || format('member reads the %s private tables: %s fails%s | ', cardinality(priv), fails, coalesce(' (' || first || ')', ''));
  SELECT count(*) INTO n FROM public.user_profiles WHERE id = mem;
  r := r || format('member sees his own profile: %s', n = 1);
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
