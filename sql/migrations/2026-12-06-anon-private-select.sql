-- ============================================================================
-- Silvis Call Schedule - migration 2026-12-06 (revision ak): anon loses SELECT on the eleven private tables, the public tables no
-- anon policy reads. Security hardening: SEC's proposal 5 (report-first, note 0313), with DAV's no objection for Davenport's version
-- (0318) and SIL's go for Silvis (0318), on Faraz's 12/5 23:04 go ("You can make database access changes"). Davenport got the same
-- change on its ten private tables that night (call_schedule_config stays anon-readable there until its client reads it signed in).
-- APPLIED 2026-12-06 09:45:29Z by SEC through the Supabase connector's apply, as one transaction. The platform records it as
-- migration 20261206094529 anon_private_select_20261206 (md5 of its one statement f417960b8c31fbc97ecfe289b9e92e23, 1472 bytes). The
-- body below this header is that statement, byte for byte (no trailing newline on the platform; one here, which the pin strips);
-- test/schema.test.js pins its sha256. The record is SIL's. See docs/SCHEMA-REVIEW.md "2026-12-06 - anon off the private tables
-- (revision ak)".
--
-- What changes: REVOKE SELECT ... FROM anon on audit_log, call_offers, call_periods, call_schedule_snapshots, east_vacation_reviews,
-- notification_preferences, notifications, office_contacts, office_notification_state, shift_trade_requests and user_profiles. Each
-- goes from {postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres} to
-- {postgres=arwdDxtm/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}. authenticated keeps SELECT and its writes
-- (RLS decides them), service_role and every policy are unchanged, and the eight anon-readable tables (schedule_days,
-- call_schedule_data, time_off, availability, east_feed, east_overrides, east_forecast, client_versions) keep anon's SELECT.
-- Why: no policy lets anon read these eleven, so RLS answered anon 0 rows - and RLS was their only lock. One mistaken TO public
-- policy would have handed their rows (e-mail addresses in user_profiles, office_contacts and notification_preferences, the audit
-- log, trades, the bell) to anyone with the public anon key. Revision ah gave writes a second lock; this gives reads the same, as
-- the pay tables have had since 9/27. A read of one of them without a session now fails loud (401 / 42501) instead of 200 [].
-- Nothing anon does reads them: the client reads them only signed in (readAuthOnlyTable, or dbAuthHeaders on signed-in paths), the
-- Realtime publication holds no table, the edge functions read with the service role, no anon policy reads one of them (the eight
-- read with 0 failures in the proof), and scripts/verify-rls.sh's checks 5c / 9a / 19e / 22e take the grant's refusal (PR #12).
-- Proof: sql/probes/anon-private-select-probe.sql, SEC's; it writes nothing. Postcondition: the body's DO block - anon may select
-- 0 of the eleven, and authenticated keeps SELECT on all eleven.
-- For a LATER MIGRATION: the default privileges still grant anon SELECT on every table postgres creates in public (ensure_rls turns
-- RLS on, so it reads nothing until a policy says so). A new table no anon policy reads revokes anon's SELECT in its own migration;
-- test/schema.test.js refuses a migration dated 2026-12-06 or later that creates a public table without that revoke or an anon read
-- policy, or that grants SELECT on one of the eleven back to anon or PUBLIC.
-- Re-running: the REVOKE is idempotent and the postcondition holds again.
-- Rolling back (one transaction): `grant select on table public.audit_log, public.call_offers, public.call_periods,
--   public.call_schedule_snapshots, public.east_vacation_reviews, public.notification_preferences, public.notifications,
--   public.office_contacts, public.office_notification_state, public.shift_trade_requests, public.user_profiles to anon;`
-- ============================================================================
REVOKE SELECT ON TABLE public.audit_log, public.call_offers, public.call_periods, public.call_schedule_snapshots, public.east_vacation_reviews, public.notification_preferences, public.notifications, public.office_contacts, public.office_notification_state, public.shift_trade_requests, public.user_profiles FROM anon;
DO $$
DECLARE n int; bad text;
BEGIN
  SELECT count(*), string_agg(t::text, ', ') INTO n, bad FROM unnest(ARRAY['public.audit_log', 'public.call_offers', 'public.call_periods', 'public.call_schedule_snapshots', 'public.east_vacation_reviews', 'public.notification_preferences', 'public.notifications', 'public.office_contacts', 'public.office_notification_state', 'public.shift_trade_requests', 'public.user_profiles']::regclass[]) AS u(t)
   WHERE has_table_privilege('anon', t, 'SELECT');
  IF n <> 0 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: anon may still select %', bad; END IF;
  SELECT count(*) INTO n FROM unnest(ARRAY['public.audit_log', 'public.call_offers', 'public.call_periods', 'public.call_schedule_snapshots', 'public.east_vacation_reviews', 'public.notification_preferences', 'public.notifications', 'public.office_contacts', 'public.office_notification_state', 'public.shift_trade_requests', 'public.user_profiles']::regclass[]) AS u(t)
   WHERE has_table_privilege('authenticated', t, 'SELECT');
  IF n <> 11 THEN RAISE EXCEPTION 'POSTCONDITION FAILED: authenticated lost SELECT on a private table (% of 11 kept)', n; END IF;
END $$;
