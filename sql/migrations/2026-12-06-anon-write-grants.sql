-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision ah): a second lock behind RLS. anon loses its write grants on every
-- public table and nobody may TRUNCATE one. Security hardening; SEC's proposal 3 (note 0047), with no objection from DAV (0051) or
-- SIL (0058), on Faraz's 12/5 23:04 go ("You can make database access changes"). Davenport got the same change that night.
-- APPLIED 2026-12-06 07:02:12Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206070212 anon_write_grants_20261206 (md5 of its one statement 94c2d32dc0ddd22aadb69e073a10ef4b). The body below
-- this header is that statement, byte for byte; test/schema.test.js pins its sha256. The record is SIL's. See docs/SCHEMA-REVIEW.md
-- "2026-12-06 - anon loses its table write grants (revision ah)".
--
-- What changes:
-- - anon loses INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER on every public table (19 tables had the platform's
--   default grants; the ones already revoked by hand - app_call_days, app_time_off, call_pay_*, push_subscriptions - lose nothing).
-- - authenticated loses TRUNCATE, REFERENCES and TRIGGER.
-- - The same for every table postgres creates in public from now on (ALTER DEFAULT PRIVILEGES).
-- - Untouched: anon's SELECT (the public pages and the feeds; RLS decides); authenticated's SELECT, INSERT, UPDATE and DELETE
--   (RLS decides); service_role; every policy and every function.
--
-- Why:
-- - TRUNCATE is not subject to RLS. It was unreachable (PostgREST has no TRUNCATE verb, no function here runs one), but the grant
--   was all that stood between a future dynamic-SQL function and an emptied table.
-- - anon's writes were held back only by the policies. No anon write policy was reachable, and no legitimate anon write path
--   exists (the client writes with the user's token; cron and the edge functions use the service role). Now a permissive policy
--   written by mistake later still cannot open a table to anonymous writes.
-- What a caller sees: an anon write is refused 42501 as before, now "permission denied for table <t>" (the grant, the first lock)
-- where it read "new row violates row-level security policy" - the app words 42501 the same either way. scripts/verify-rls.sh
-- section 8's I-insert takes either message.
-- Proof: sql/probes/anon-write-grants-probe.sql, SEC's, run before and after; it writes nothing (it always ends in its own
-- exception). Postcondition: the body's DO block - 0 public tables writable by anon or truncatable by the API roles.
-- For a LATER MIGRATION: a table created by postgres starts without anon writes (and ensure_rls turns its RLS on). A migration may
-- not grant anon a write or either API role TRUNCATE again; test/schema.test.js refuses one dated after this file.
-- Re-running: the REVOKEs are idempotent and the postcondition holds again.
-- Rolling back (one transaction): grant insert, update, delete, truncate, references, trigger on all tables in schema public to
--   anon; grant truncate, references, trigger on all tables in schema public to authenticated; and the two ALTER DEFAULT
--   PRIVILEGES ... GRANT lines that restore the defaults. Do not: the tables revoked by hand before would get anon writes back.
-- ============================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r', 'p')
     AND (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE') OR has_table_privilege('anon', c.oid, 'DELETE')
          OR has_table_privilege('anon', c.oid, 'TRUNCATE') OR has_table_privilege('authenticated', c.oid, 'TRUNCATE'));
  IF n <> 0 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: % public tables still writable by anon or truncatable by the API roles', n; END IF;
END $$;
