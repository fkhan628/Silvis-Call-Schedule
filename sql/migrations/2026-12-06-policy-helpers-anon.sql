-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision aj): the four RLS policy helpers are no longer callable by anon (or
-- PUBLIC). Security hardening for the advisor's anon_security_definer_function_executable; SEC's proposal 4 (note 0217), with no
-- objection from DAV (0218) or SIL (0233), on Faraz's 12/5 23:04 go ("You can make database access changes"). Davenport got the
-- same change on its three helpers that night.
-- APPLIED 2026-12-06 08:44:31Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206084431 policy_helpers_anon_20261206 (md5 of its one statement 53e08de2679dfcf6f19c9b9c1f293a88). The body below
-- this header is that statement, byte for byte; test/schema.test.js pins its sha256. The record is SIL's. See docs/SCHEMA-REVIEW.md
-- "2026-12-06 - the policy helpers off anon (revision aj)".
--
-- What changes: REVOKE EXECUTE ... FROM PUBLIC, anon on silvis_role(), silvis_person_id(), silvis_is_sched() and silvis_is_coord()
-- (SECURITY DEFINER, language sql). authenticated and service_role keep EXECUTE: every policy that calls one is TO authenticated.
-- The other silvis_* helpers (silvis_is_app, silvis_pay_enabled, silvis_derived_vacations ...) were already off anon.
-- Why: anyone with the public anon key could call them as RPCs. For anon they answer nothing useful (no auth.uid(): 'anon', null,
-- false), but a definer function the whole internet can call is one edit away from a leak.
-- Nothing anon does needs them: 0 policies for anon or PUBLIC call a helper (pg_depend against pg_policies), no view uses them,
-- their callers are SECURITY DEFINER functions or invoker triggers on tables anon can no longer write (revision ah), and no client
-- file, edge function or script calls them through /rpc/ (they appear in comments only).
-- Proof: sql/probes/policy-helpers-anon-probe.sql, SEC's; it writes nothing. Postcondition: the body's DO block - anon may execute
-- 0 SECURITY DEFINER functions in public, and authenticated plus service_role keep all four helpers.
-- For a LATER MIGRATION: create or replace keeps the ACL; a drop and re-create brings back the default EXECUTE for PUBLIC and anon,
-- so such a migration must revoke again; test/schema.test.js refuses a later migration that grants EXECUTE on one of the four to
-- anon or PUBLIC, or drops one without the revoke.
-- Re-running: the REVOKE is idempotent and the postcondition holds again.
-- Rolling back (one transaction): `grant execute on function public.silvis_is_coord(), public.silvis_is_sched(),
--   public.silvis_person_id(), public.silvis_role() to public, anon;`
-- ============================================================================
REVOKE EXECUTE ON FUNCTION public.silvis_is_coord(), public.silvis_is_sched(), public.silvis_person_id(), public.silvis_role() FROM PUBLIC, anon;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF n <> 0 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: % SECURITY DEFINER functions in public that anon may still execute', n; END IF;
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.proname IN ('silvis_is_coord', 'silvis_is_sched', 'silvis_person_id', 'silvis_role')
     AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND has_function_privilege('service_role', p.oid, 'EXECUTE');
  IF n <> 4 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: authenticated / service_role lost EXECUTE on a policy helper (% of 4 kept)', n; END IF;
END $$;
