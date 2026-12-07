-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision am): a crash's first line reaches the scheduler's Client versions card,
-- and a signed-in member reads only the main row and his own version row. The improvement round's 2b: SEC's proposal (report-
-- first, note 1548), with SIL's no objection for Silvis (1550: every reader of the table checked, two checks for the proof) and
-- DAV's (1609), on Faraz's 14:52 CT go ("2 yes to both"). Davenport got its half (the two columns and the trigger; its RLS
-- unchanged) at 16:30 CT the same day.
-- APPLIED 2026-12-07 03:56:39Z (21:56 CT on 12/6) by SEC through the Supabase connector's apply, on Faraz's go at 21:43 CT ("You
-- can run the supabase portion") and his own approval of the connector's confirmation for the DROP POLICY; the proof ran first,
-- rolled back, PASS. The platform records it as migration 20261207035639 client_error_line_20261206 (md5 of its one statement
-- 631c4cfc12ce2cbbddd830c8888daede, 2736 bytes, with its one trailing newline).
-- The body below this header is that statement, byte for byte: its trailing newline is this file's last byte. test/schema.test.js
-- pins its sha256 and md5. It is the Silvis block of the server repo's sql/2026-12-06-client-error-line.sql (server PR #34, head
-- 55d2396), uncommented. The record is SIL's. See docs/SCHEMA-REVIEW.md "2026-12-06 - the crash line (revision am)".
--
-- What changes, on public.client_versions (the heartbeat table: row 'main' carries the minimum version, every other row is one
-- signed-in user's, keyed by the auth uid):
--   last_error     text, at most 200 characters (CHECK client_versions_last_error_len): the crash's first line as the client strips
--                  it (name: message, the first line, scrubbed, capped). Crashes only, never a toast.
--   last_error_at  timestamptz, stamped by the SERVER: the BEFORE trigger client_versions_stamp_error_at (stamp_client_error_at(),
--                  search_path '', EXECUTE revoked from PUBLIC, anon and authenticated) sets now() whenever the line changes or the
--                  client touches it (sends last_error_at null over a stored stamp), and null when the line is null. A client can
--                  neither set nor backdate it.
--   The read: client_versions_read_all (id = 'main' or auth.uid() is not null - every signed-in member read every member's row:
--   build, browser, last seen, and now the line) is replaced by client_versions_read_main (anon and authenticated, id = 'main' -
--   the minimum-version gate) and client_versions_read_own_or_sched (authenticated: his own row, or every row for
--   silvis_is_sched() - the scheduler's Client versions card). anon keeps SELECT: the GRANT restates it (revision al's rule). The
--   heartbeat's insert and update (own row) and the scheduler's write policy are unchanged.
-- Blast radius: nothing wrote the two columns when it landed, so every page and function behaved as before; a member's Realtime
-- feed on the table follows the read policy ('main' and his own row's changes). The client half (SIL) writes
-- { last_error: <line>, last_error_at: null } to ?id=eq.<auth uid>.
-- Proof: sql/probes/client-error-line-probe.sql, SEC's; it always raises, so everything it did rolls back. Postcondition: the
-- body's DO block - the two columns, the old policy gone, the two read policies and anon's SELECT, the trigger, and no API role
-- may execute the trigger function.
-- Rolling back (one transaction): the server repo's sql/2026-12-06-client-error-line-ROLLBACK.sql, its Silvis block - drops the
--   two read policies, re-creates client_versions_read_all exactly as it was, drops the trigger, the function, the CHECK and the
--   two columns (their values with them).
-- ============================================================================
ALTER TABLE public.client_versions ADD COLUMN IF NOT EXISTS last_error text, ADD COLUMN IF NOT EXISTS last_error_at timestamptz;
ALTER TABLE public.client_versions ADD CONSTRAINT client_versions_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 200);
CREATE FUNCTION public.stamp_client_error_at() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $fn$
begin
  if tg_op = 'INSERT' then
    new.last_error_at := case when new.last_error is null then null else now() end;
  elsif new.last_error is distinct from old.last_error or new.last_error_at is distinct from old.last_error_at then
    new.last_error_at := case when new.last_error is null then null else now() end;
  end if;
  return new;
end;
$fn$;
REVOKE EXECUTE ON FUNCTION public.stamp_client_error_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER client_versions_stamp_error_at BEFORE INSERT OR UPDATE ON public.client_versions
  FOR EACH ROW EXECUTE FUNCTION public.stamp_client_error_at();
DROP POLICY client_versions_read_all ON public.client_versions;
GRANT SELECT ON TABLE public.client_versions TO anon;
CREATE POLICY client_versions_read_main ON public.client_versions FOR SELECT TO anon, authenticated USING (id = 'main');
CREATE POLICY client_versions_read_own_or_sched ON public.client_versions FOR SELECT TO authenticated
  USING (id = (auth.uid())::text OR public.silvis_is_sched());
DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'client_versions'
        AND column_name IN ('last_error', 'last_error_at')) <> 2 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: the two columns'; END IF;
  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.client_versions'::regclass AND polname = 'client_versions_read_all') THEN
    RAISE EXCEPTION 'POSTCONDITION FAILED: the old read-all policy is still there'; END IF;
  IF (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.client_versions'::regclass
        AND polname IN ('client_versions_read_main', 'client_versions_read_own_or_sched')) <> 2
     OR NOT has_table_privilege('anon', 'public.client_versions', 'SELECT') THEN
    RAISE EXCEPTION 'POSTCONDITION FAILED: the two read policies and anon''s SELECT'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.client_versions'::regclass AND tgname = 'client_versions_stamp_error_at') THEN
    RAISE EXCEPTION 'POSTCONDITION FAILED: the trigger'; END IF;
  IF has_function_privilege('anon', 'public.stamp_client_error_at()', 'EXECUTE') OR has_function_privilege('authenticated', 'public.stamp_client_error_at()', 'EXECUTE') THEN
    RAISE EXCEPTION 'POSTCONDITION FAILED: the API roles may execute the trigger function'; END IF;
END $$;
