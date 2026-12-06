-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision ag): the three SECURITY DEFINER trigger functions are no longer executable by
-- the API roles. Security hardening for the Supabase advisor's anon_security_definer_function_executable and
-- authenticated_security_definer_function_executable (6 findings). SEC proposed it in note 0015; DAV (0019) and SIL (0026) had no
-- objection. Faraz's go was 12/5 23:04 CT ("You can make database access changes ... Silvis can be adjusted as well"). Davenport got
-- the same change that night (prevent_self_vacation_approval).
-- APPLIED 2026-12-06 06:30:57Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206063057 trigger_functions_execute_20261206 (md5 of its one statement 706bae238219d9eecbbad969adf3ddd8). The body
-- below this header is that statement, byte for byte; test/schema.test.js pins its sha256. The record is SIL's. See
-- docs/SCHEMA-REVIEW.md "2026-12-06 - trigger functions off the RPC route (revision ag)".
--
-- What changes: REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated on three functions. The owner (postgres) and service_role keep
-- EXECUTE.
--   handle_new_auth_user()     trigger on auth.users: the profile row (it fires on Faraz's invites, as GoTrue's role)
--   time_off_vacation_guard()  trigger on time_off: VG001
--   rls_auto_enable()          the event trigger ensure_rls: RLS on every new public table. The platform created both with the
--                              project; this repo did not (sql/schema.sql notes it).
--
-- Why: in the exposed schema, each was a /rest/v1/rpc/<name> route for anon and every signed-in user. PostgreSQL refuses to run a
-- trigger function outside a trigger (0A000), so the route did nothing, but it need not exist. Now it answers 42501.
-- Why nothing else changes: EXECUTE on a trigger or event-trigger function is checked when the trigger is CREATED, not when it fires.
-- SEC proved it on this project before and after the apply (sql/probes/trigger-functions-execute-probe.sql): a signed-in member
-- without EXECUTE still fires the vacation guard, and a new public table still gets RLS.
-- Pre- and post-condition: the two DO blocks of the body. Before, the three must be as audited: definer trigger functions that anon
-- and authenticated may execute. After, they must be off the API roles, with service_role kept. Either failing raises, and the
-- transaction rolls back.
--
-- For a LATER MIGRATION: CREATE OR REPLACE keeps a function's ACL. DROP + CREATE brings back the default EXECUTE grants (PUBLIC, plus
-- the platform's default privileges for anon and authenticated), so a migration that drops and re-creates one of the three must
-- revoke again. test/schema.test.js pins the revoke lines in sql/schema.sql and refuses a later migration that grants EXECUTE on them.
-- Re-running is refused, not repeated: the precondition fails closed once anon and authenticated lack EXECUTE.
-- Rolling back (one transaction), back to the default ACL they had: `grant execute on function public.handle_new_auth_user(),
--   public.time_off_vacation_guard(), public.rls_auto_enable() to public, anon, authenticated;`
-- ============================================================================
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.prosecdef AND p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype)
     AND p.proname IN ('handle_new_auth_user', 'time_off_vacation_guard', 'rls_auto_enable')
     AND has_function_privilege('anon', p.oid, 'EXECUTE') AND has_function_privilege('authenticated', p.oid, 'EXECUTE');
  IF n <> 3 THEN RAISE EXCEPTION 'PRECONDITION FAILED: % of the 3 SECURITY DEFINER trigger functions are as audited', n; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.time_off_vacation_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.proname IN ('handle_new_auth_user', 'time_off_vacation_guard', 'rls_auto_enable')
     AND NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
     AND has_function_privilege('service_role', p.oid, 'EXECUTE');
  IF n <> 3 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: % of 3 are off the API roles with service_role kept', n; END IF;
END $$;
