-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision af): a fixed search_path on six SECURITY INVOKER functions. Security
-- hardening for the Supabase advisor's function_search_path_mutable (Faraz 12/5 23:04, relayed by SEC: "You can make database
-- access changes ... Silvis can be adjusted as well").
-- APPLIED 2026-12-06 06:12:46Z by SEC (the security session) through the Supabase connector's apply, as one transaction. The
-- platform records it as migration 20261206061246 function_search_path_20261206 (md5 of its one statement
-- d248d56d3ba30afd5e6b547c4cfac381). The body below this header is that statement, byte for byte; test/schema.test.js pins its
-- sha256. The record is SIL's, since SEC's session cannot push to this repo. See docs/SCHEMA-REVIEW.md "2026-12-06 - a fixed
-- search_path (revision af)".
--
-- What changes: proconfig = {search_path=""} on these six, and nothing else (no body, owner, grant, trigger, policy or row):
--   call_offers_guard(), call_offers_delete_guard()   triggers on call_offers
--   time_off_no_call_conflict()                       trigger on time_off
--   trade_insert_guard(), trade_update_guard()        triggers on shift_trade_requests
--   offer_status(uuid, text)                          a STABLE sql helper (EXECUTE: authenticated and service_role)
--
-- Why their behaviour does not change: all six are SECURITY INVOKER, and their bodies name only schema-qualified objects
-- (public.*, auth.uid()) plus pg_catalog built-ins and types. An empty path still finds those: pg_catalog is searched first
-- whatever the path. SEC read the bodies before the apply; SIL read the live ones again after it (about 06:20Z).
-- With the path fixed, nothing a caller puts earlier on his own search_path can stand in for a name inside them.
--
-- Proof: sql/probes/function-search-path-probe.sql. It writes nothing: every case runs in a savepoint of one block that always
-- raises at its end. Its answer before and after the apply was the same line (see SCHEMA-REVIEW, the observed lines).
-- Pre- and post-condition: the two DO blocks of the body. Before, the six must be as audited (invoker, no proconfig); after, all
-- six must have search_path "". Either failing raises, and the whole transaction rolls back.
--
-- For a LATER MIGRATION: `create or replace function` assigns every property the command states or implies. A re-create of one
-- of the six without `set search_path = ''` would silently drop this fix. (Its grants survive a create-or-replace; a drop and a
-- create do not.) So every function that a migration dated 2026-12-06 or later creates must carry a `set search_path` clause;
-- test/schema.test.js enforces it.
-- Re-running is refused, not repeated: the precondition fails closed, because the six already have a proconfig.
-- Rolling back (one transaction): `alter function public.<name>(<args>) reset search_path;` for each of the six, then check that
-- all six read proconfig null again.
-- ============================================================================
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND NOT p.prosecdef AND p.proconfig IS NULL
     AND (p.proname, pg_get_function_identity_arguments(p.oid)) IN (('call_offers_guard', ''), ('call_offers_delete_guard', ''),
       ('time_off_no_call_conflict', ''), ('trade_insert_guard', ''), ('trade_update_guard', ''), ('offer_status', 'p_period uuid, p_person text'));
  IF n <> 6 THEN RAISE EXCEPTION 'PRECONDITION FAILED: % of the 6 functions are as audited (invoker, no proconfig)', n; END IF;
END $$;
ALTER FUNCTION public.call_offers_guard() SET search_path = '';
ALTER FUNCTION public.call_offers_delete_guard() SET search_path = '';
ALTER FUNCTION public.time_off_no_call_conflict() SET search_path = '';
ALTER FUNCTION public.trade_insert_guard() SET search_path = '';
ALTER FUNCTION public.trade_update_guard() SET search_path = '';
ALTER FUNCTION public.offer_status(uuid, text) SET search_path = '';
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE s.nspname = 'public' AND p.proconfig = ARRAY['search_path=""']
     AND p.proname IN ('call_offers_guard', 'call_offers_delete_guard', 'time_off_no_call_conflict', 'trade_insert_guard', 'trade_update_guard', 'offer_status');
  IF n <> 6 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: % of 6 have search_path ""', n; END IF;
END $$;
