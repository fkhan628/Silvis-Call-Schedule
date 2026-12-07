-- ============================================================================
-- Silvis Call Schedule - PROOF for revision am (sql/migrations/2026-12-06-client-error-line.sql, APPLIED 2026-12-07 03:56:39Z).
-- SEC's proof: the Silvis block of the server repo's sql/2026-12-06-client-error-line-proof.sql (server PR #34, head 55d2396),
-- uncommented, byte for byte (that block is ASCII; only this header is SIL's). The Davenport block stays there.
--
-- It WRITES NOTHING: the block applies the migration's statements inside itself, reads and writes as a member, the admin and
-- anon (SET LOCAL ROLE with request.jwt.claims), and always ends in RAISE EXCEPTION 'PROOF (rolled back) - ...', so everything
-- it did rolls back - the first-heartbeat case's DELETE of the member's row included. Counts, booleans and SQLSTATEs only: no
-- row content leaves the block. It picks its accounts from the live tables (a member with a version row, another member's row,
-- the scheduler) and raises 'PROOF could not pick its accounts' when one is missing.
-- It reads: what a member reads before (every row, the other members' included); the apply's postconditions; after: the
-- member's rows (main and his own), the admin's (all), anon's (main only - and the gate's read of it); the member's heartbeat as
-- the client sends it (the line and its stamp kept); the touch (a repeat, restamped now()); an upsert of a new line with a forged
-- stamp (stamped now()); a forged stamp alone (stamped now()); 200 characters taken, 201 refused 23514; clearing the line
-- clears its stamp; another member's row (a PATCH touches 0 rows, an insert of a new key and an upsert onto it are refused
-- 42501); calling the trigger function (refused 42501); and a first heartbeat on a deleted row (one row, no line).
-- Run as the owner (postgres): the Supabase SQL editor or the connector's SQL tool. After the apply its statements fail (the
-- columns and the policies exist): it is the BEFORE proof, as SEC ran it.
--
-- SEC ran it first on 2026-12-06 at 21:56 CT, then applied the migration (SEC 2200: PASS, rolled back). The server file records
-- the run as:
--   RUN 2026-12-06 21:56 CT (SEC; Faraz approved the connector's confirmation): PASS, rolled back - before: a member reads 12 of 12
--   rows, 10 of them the other members'; apply: postconditions hold; after: the member reads 2 rows, 0 of the other members'; the
--   admin reads 12 of 12; anon reads 1 row, 0 other, the gate's read answers 1; heartbeat 1 row, keeps the line and its stamp; touch
--   1 row, restamped; upsert of a new line with a forged stamp 1 row, stamped now(); a forged stamp alone 1 row, stamped now(); 200
--   characters 1 row; 201 refused 23514; clearing clears the stamp; another member's row: PATCH 0 rows, insert of a new key and
--   upsert onto it refused 42501; the trigger function refused 42501; a first heartbeat inserts 1 row, read back with no line.
-- ============================================================================
DO $proof$
DECLARE
  r text := ''; n int; m int; k int; t int; ok boolean;
  mem uuid; mem_person text; oth text; adm uuid;
  l200 text := 'Error: ' || repeat('x', 193);
  l201 text := 'Error: ' || repeat('x', 194);
BEGIN
  SELECT up.id, up.person_id INTO mem, mem_person FROM public.user_profiles up
   WHERE up.role NOT IN ('scheduler', 'admin') AND EXISTS (SELECT 1 FROM public.client_versions cv WHERE cv.id = up.id::text)
   ORDER BY up.created_at LIMIT 1;
  SELECT cv.id INTO oth FROM public.client_versions cv WHERE cv.id NOT IN ('main', mem::text) ORDER BY cv.id LIMIT 1;
  SELECT id INTO adm FROM public.user_profiles WHERE role IN ('scheduler', 'admin') ORDER BY created_at LIMIT 1;
  SELECT count(*) INTO t FROM public.client_versions;
  IF mem IS NULL OR oth IS NULL OR adm IS NULL THEN RAISE EXCEPTION 'PROOF could not pick its accounts'; END IF;

  -- before: what a member reads today
  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE 'SELECT count(*)::int, (count(*) FILTER (WHERE id NOT IN (''main'', $1)))::int FROM public.client_versions' INTO n, m USING mem::text;
  r := r || format('before: a member reads %s of %s rows, %s of them the other members'' | ', n, t, m);
  EXECUTE 'RESET ROLE';

  -- the apply (the migration's statements), the older line seeded before the trigger exists
  ALTER TABLE public.client_versions ADD COLUMN IF NOT EXISTS last_error text, ADD COLUMN IF NOT EXISTS last_error_at timestamptz;
  ALTER TABLE public.client_versions ADD CONSTRAINT client_versions_last_error_len CHECK (last_error IS NULL OR char_length(last_error) <= 200);
  UPDATE public.client_versions SET last_error = 'Error: an older crash', last_error_at = now() - interval '3 days' WHERE id = mem::text;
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
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'client_versions'
        AND column_name IN ('last_error', 'last_error_at')) <> 2
     OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.client_versions'::regclass AND polname = 'client_versions_read_all')
     OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.client_versions'::regclass
           AND polname IN ('client_versions_read_main', 'client_versions_read_own_or_sched')) <> 2
     OR NOT has_table_privilege('anon', 'public.client_versions', 'SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.client_versions'::regclass AND tgname = 'client_versions_stamp_error_at')
     OR has_function_privilege('anon', 'public.stamp_client_error_at()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.stamp_client_error_at()', 'EXECUTE') THEN
    RAISE EXCEPTION 'PROOF: a postcondition failed'; END IF;
  r := r || 'apply: postconditions hold | ';

  -- after: reads
  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE 'SELECT count(*)::int, (count(*) FILTER (WHERE id NOT IN (''main'', $1)))::int FROM public.client_versions' INTO n, m USING mem::text;
  r := r || format('after: the member reads %s rows, %s of them the other members'' | ', n, m);
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  EXECUTE 'SELECT count(*)::int FROM public.client_versions' INTO n;
  r := r || format('the admin reads %s of %s rows | ', n, t);
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    EXECUTE 'SELECT count(*)::int, (count(*) FILTER (WHERE id <> ''main''))::int FROM public.client_versions' INTO n, m;
    EXECUTE 'SELECT count(*)::int FROM (SELECT id, min_version, message FROM public.client_versions WHERE id = ''main'') g' INTO k;
    r := r || format('anon reads %s row(s), %s other; the gate''s read answers %s | ', n, m, k);
  EXCEPTION WHEN OTHERS THEN r := r || format('anon read %s | ', SQLSTATE); END;
  EXECUTE 'RESET ROLE';

  -- writes, as the member
  PERFORM set_config('request.jwt.claims', json_build_object('sub', mem, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN  -- the heartbeat as the client sends it (supabase-js upsert: id, app_version, user_agent, person_id, seen_at, updated_at)
    EXECUTE 'INSERT INTO public.client_versions (id, app_version, user_agent, person_id, seen_at, updated_at) VALUES ($1, ''proof'', ''proof'', $2, now(), now())
             ON CONFLICT (id) DO UPDATE SET app_version = EXCLUDED.app_version, user_agent = EXCLUDED.user_agent, person_id = EXCLUDED.person_id,
               seen_at = EXCLUDED.seen_at, updated_at = EXCLUDED.updated_at RETURNING 1' INTO k USING mem::text, mem_person;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE 'SELECT last_error = ''Error: an older crash'' AND last_error_at = now() - interval ''3 days'' FROM public.client_versions WHERE id = $1'
      INTO ok USING mem::text;
    r := r || format('heartbeat writes %s row, keeps the line and its stamp: %s | ', n, ok);
  EXCEPTION WHEN OTHERS THEN r := r || format('heartbeat %s | ', SQLSTATE); END;
  BEGIN  -- the touch: a repeat of the same crash
    EXECUTE 'UPDATE public.client_versions SET last_error = ''Error: an older crash'', last_error_at = NULL WHERE id = $1' USING mem::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE 'SELECT last_error_at = now() FROM public.client_versions WHERE id = $1' INTO ok USING mem::text;
    r := r || format('touch writes %s row, restamped now(): %s | ', n, ok);
  EXCEPTION WHEN OTHERS THEN r := r || format('touch %s | ', SQLSTATE); END;
  BEGIN  -- an upsert of a new line with a forged stamp
    EXECUTE 'INSERT INTO public.client_versions (id, app_version, last_error, last_error_at) VALUES ($1, ''proof'', ''TypeError: proof'', ''2001-01-01'')
             ON CONFLICT (id) DO UPDATE SET app_version = EXCLUDED.app_version, last_error = EXCLUDED.last_error, last_error_at = EXCLUDED.last_error_at'
      USING mem::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE 'SELECT last_error = ''TypeError: proof'' AND last_error_at = now() FROM public.client_versions WHERE id = $1' INTO ok USING mem::text;
    r := r || format('upsert, new line, forged stamp: %s row, stamped now(): %s | ', n, ok);
  EXCEPTION WHEN OTHERS THEN r := r || format('upsert, new line, forged stamp: %s | ', SQLSTATE); END;
  BEGIN  -- a forged stamp alone
    EXECUTE 'UPDATE public.client_versions SET last_error_at = ''2001-01-01'' WHERE id = $1' USING mem::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE 'SELECT last_error_at = now() FROM public.client_versions WHERE id = $1' INTO ok USING mem::text;
    r := r || format('forged stamp alone: %s row, stamped now(): %s | ', n, ok);
  EXCEPTION WHEN OTHERS THEN r := r || format('forged stamp alone: %s | ', SQLSTATE); END;
  BEGIN
    EXECUTE 'UPDATE public.client_versions SET last_error = $2, last_error_at = NULL WHERE id = $1' USING mem::text, l200;
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('200 characters: %s row; ', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('200 characters: %s; ', SQLSTATE); END;
  BEGIN
    EXECUTE 'UPDATE public.client_versions SET last_error = $2, last_error_at = NULL WHERE id = $1' USING mem::text, l201;
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('201 characters: %s row (NOT refused) | ', n);
  EXCEPTION WHEN check_violation THEN r := r || '201 characters: refused 23514 | ';
            WHEN OTHERS THEN r := r || format('201 characters: %s | ', SQLSTATE); END;
  BEGIN  -- clearing
    EXECUTE 'UPDATE public.client_versions SET last_error = NULL WHERE id = $1' USING mem::text;
    EXECUTE 'SELECT last_error IS NULL AND last_error_at IS NULL FROM public.client_versions WHERE id = $1' INTO ok USING mem::text;
    r := r || format('cleared line clears its stamp: %s | ', ok);
  EXCEPTION WHEN OTHERS THEN r := r || format('clearing %s | ', SQLSTATE); END;
  BEGIN  -- another member's row
    EXECUTE 'UPDATE public.client_versions SET last_error = ''Error: proof'', last_error_at = NULL WHERE id = $1' USING oth;
    GET DIAGNOSTICS n = ROW_COUNT; r := r || format('another member''s row: PATCH touches %s rows; ', n);
  EXCEPTION WHEN OTHERS THEN r := r || format('another member''s row: PATCH %s; ', SQLSTATE); END;
  BEGIN
    EXECUTE 'INSERT INTO public.client_versions (id, app_version, last_error) VALUES (''zz-proof'', ''proof'', ''Error: proof'')';
    r := r || 'insert of a new key NOT refused; ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'insert of a new key refused 42501; ';
            WHEN OTHERS THEN r := r || format('insert of a new key %s; ', SQLSTATE); END;
  BEGIN
    EXECUTE 'INSERT INTO public.client_versions (id, app_version, last_error) VALUES ($1, ''proof'', ''Error: proof'')
             ON CONFLICT (id) DO UPDATE SET last_error = EXCLUDED.last_error' USING oth;
    r := r || 'upsert onto it NOT refused | ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'upsert onto it refused 42501 | ';
            WHEN OTHERS THEN r := r || format('upsert onto it %s | ', SQLSTATE); END;
  BEGIN
    EXECUTE 'SELECT public.stamp_client_error_at()';
    r := r || 'calling the trigger function NOT refused | ';
  EXCEPTION WHEN insufficient_privilege THEN r := r || 'calling the trigger function refused 42501 | ';
            WHEN OTHERS THEN r := r || format('calling the trigger function %s | ', SQLSTATE); END;
  EXECUTE 'RESET ROLE';

  -- a member's first heartbeat (the insert side of the upsert, under the narrowed read)
  DELETE FROM public.client_versions WHERE id = mem::text;
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    EXECUTE 'INSERT INTO public.client_versions (id, app_version, user_agent, person_id, seen_at, updated_at) VALUES ($1, ''proof'', ''proof'', $2, now(), now())
             ON CONFLICT (id) DO UPDATE SET app_version = EXCLUDED.app_version, user_agent = EXCLUDED.user_agent, person_id = EXCLUDED.person_id,
               seen_at = EXCLUDED.seen_at, updated_at = EXCLUDED.updated_at RETURNING 1' INTO k USING mem::text, mem_person;
    GET DIAGNOSTICS n = ROW_COUNT;
    EXECUTE 'SELECT count(*)::int FROM public.client_versions WHERE id = $1 AND last_error IS NULL AND last_error_at IS NULL' INTO m USING mem::text;
    r := r || format('first heartbeat inserts %s row, read back with no line: %s', n, m);
  EXCEPTION WHEN OTHERS THEN r := r || format('first heartbeat %s', SQLSTATE); END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION 'PROOF (rolled back) - %', r;
END
$proof$;
