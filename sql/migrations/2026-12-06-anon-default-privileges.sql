-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision al): a table or sequence that postgres creates in public gives anon
-- nothing by default. Security hardening: SEC's proposal 5b (report-first, note 0856), with SIL's no objection for Silvis (0919)
-- and DAV's for Davenport's version (0928), on Faraz's 12/5 23:04 go ("You can make database access changes") and his 12/6 08:28
-- word on new tables ("New table - your choice"). Davenport got the same change a moment earlier, plus a REVOKE on its three
-- existing sequences; Silvis has no sequence in public.
-- APPLIED 2026-12-06 15:29:28Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206152928 anon_default_privileges_20261206 (md5 of its one statement ddf2a9ab59897c170e5075e7f9123e73, 1185 bytes).
-- The body below this header is that statement, byte for byte (no trailing newline on the platform; one here, which the pin
-- strips); test/schema.test.js pins its sha256. It is the Silvis block of the server repo's sql/2026-12-06-anon-default-privileges.sql
-- (server PR #22), uncommented. The record is SIL's. See docs/SCHEMA-REVIEW.md "2026-12-06 - new tables give anon nothing
-- (revision al)".
--
-- What changes: postgres's default privileges in public, and nothing else. Tables go from
-- {postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres} to
-- {postgres=arwdDxtm/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}; sequences from
-- {postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres} to
-- {postgres=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}. Nothing that exists moves: every table keeps its
-- grants (anon selects the same eight before and after), public holds no sequence, and authenticated's and service_role's defaults
-- are unchanged. Not in it: functions (anon's EXECUTE on a new function stays a default; each migration revokes it itself) and
-- supabase_admin's own defaults (postgres cannot alter them; every public table here is postgres's).
-- Why: revision ak took anon's SELECT off the eleven private tables, but the defaults still gave it to every new table, so each new
-- private table needed its own REVOKE and RLS stayed its only lock until one was written. Now a new table is closed to anon until a
-- migration says otherwise: an anon-readable table needs its read policy AND a GRANT SELECT ON TABLE ... TO anon (a TO anon policy
-- alone is refused 42501 - the proof's recipe line). A forgotten grant fails loud; a forgotten revoke no longer leaks.
-- Proof: sql/probes/anon-default-privileges-probe.sql, SEC's; it writes nothing. Postcondition: the body's DO block - the default
-- privileges give anon 0 rights on new public tables or sequences (in public and across schemas), and authenticated keeps its 7.
-- For a LATER MIGRATION: a table anon reads gets its read policy and an explicit GRANT SELECT ON TABLE ... TO anon in the same file.
-- test/schema.test.js refuses a migration dated 2026-12-06 or later that writes an anon read policy without that grant, any
-- migration that grants anon or PUBLIC a right on a sequence, and any ALTER DEFAULT PRIVILEGES that grants anon or PUBLIC a right
-- on tables or sequences. Revision ak's pin (a new private table revokes anon's SELECT) stays, as insurance against a rollback.
-- Re-running: both ALTER DEFAULT PRIVILEGES are idempotent and the postcondition holds again.
-- Rolling back (one transaction): `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT ON TABLES TO anon;` and
--   `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, UPDATE, USAGE ON SEQUENCES TO anon;` (the server
--   repo's sql/2026-12-06-anon-default-privileges-ROLLBACK.sql; the proof's round trip restores both ACLs exactly). A table made
--   in between keeps no anon right; grant it per table if it must be anon-readable.
-- ============================================================================
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE SELECT ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE d.defaclrole = 'postgres'::regrole AND d.defaclnamespace IN (0::oid, 'public'::regnamespace::oid)
     AND d.defaclobjtype IN ('r', 'S') AND a.grantee = 'anon'::regrole;
  IF n <> 0 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: the default privileges still give anon % right(s) on new public tables or sequences', n; END IF;
  SELECT count(*) INTO n FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE d.defaclrole = 'postgres'::regrole AND d.defaclnamespace = 'public'::regnamespace AND a.grantee = 'authenticated'::regrole
     AND ((d.defaclobjtype = 'r' AND a.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
       OR (d.defaclobjtype = 'S' AND a.privilege_type IN ('SELECT', 'UPDATE', 'USAGE')));
  IF n <> 7 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: authenticated''s defaults changed (% of 7 rights kept)', n; END IF;
END $$;
