-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision ai): MAINTAIN goes too. anon and authenticated lose PG 17's MAINTAIN on
-- every public table (VACUUM, ANALYZE, REINDEX, CLUSTER, REFRESH MATERIALIZED VIEW and LOCK TABLE in any mode). Security hardening;
-- SEC's proposal 3b (note 0139, after SIL's note 0127 found the grant), with no objection from DAV (0143) or SIL (0127), on
-- Faraz's 12/5 23:04 go ("You can make database access changes"). Davenport got the same change that night.
-- APPLIED 2026-12-06 08:02:07Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206080207 maintain_grants_20261206 (md5 of its one statement ae8f24f822e327c9ac14811b048f7bd8). The body below
-- this header is that statement, byte for byte; test/schema.test.js pins its sha256. The record is SIL's. See docs/SCHEMA-REVIEW.md
-- "2026-12-06 - MAINTAIN goes too (revision ai)".
--
-- What changes: anon and authenticated lose MAINTAIN on every public table (21 tables carried it for one of them), and on every
-- table postgres creates in public from now on (ALTER DEFAULT PRIVILEGES). service_role, every other grant, policy and function:
-- unchanged.
-- Why: an ACCESS EXCLUSIVE lock, or VACUUM FULL / CLUSTER, freezes a table for everyone. It was unreachable through PostgREST,
-- so - as TRUNCATE was before revision ah - the grant was the only lock.
-- Nothing used it: the only functions that lock a table here, claim_open_slot and apply_trade, are SECURITY DEFINER (they lock
-- with the owner's privileges, not the caller's); no client or edge function issues any of those statements; autovacuum runs as
-- the superuser. The proof shows a member's claim of an open primary still completes.
-- Proof: sql/probes/maintain-grants-probe.sql, SEC's, run before and after; it writes nothing. Postcondition: the body's DO block -
-- 0 public tables where anon or authenticated holds MAINTAIN.
-- For a LATER MIGRATION: a migration may not grant MAINTAIN to anon or authenticated again; test/schema.test.js refuses one dated
-- after this file.
-- Re-running: the REVOKEs are idempotent and the postcondition holds again.
-- Rolling back (one transaction): `grant maintain on all tables in schema public to anon, authenticated;` and the ALTER DEFAULT
--   PRIVILEGES ... GRANT MAINTAIN line that restores the default.
-- ============================================================================
REVOKE MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE MAINTAIN ON TABLES FROM anon, authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r', 'p')
     AND (has_table_privilege('anon', c.oid, 'MAINTAIN') OR has_table_privilege('authenticated', c.oid, 'MAINTAIN'));
  IF n <> 0 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: % public tables where anon or authenticated still holds MAINTAIN', n; END IF;
END $$;
