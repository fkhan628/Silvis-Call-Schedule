-- ============================================================================
-- Silvis Surgical Care Call Schedule — Supabase schema + RLS
-- Project: https://bzhsroegtagqhutbnsrp.supabase.co
-- Paste into the SQL editor once. Re-runnable (IF NOT EXISTS / OR REPLACE) - but re-runnable only when every applied
-- migration has been mirrored below (test/schema.test.js fails closed when a landed body is not); see the Revision lines.
-- Design notes: mirrors the Davenport app's data layer but keyed by DAY.
-- The anon key is public; every table below is either anon-READABLE by design
-- (schedule, roster/config, time off, availability, east feed, versions) or
-- locked to authenticated users with role checks. The service-role key is
-- server-side only and never appears in client code.
-- CONTACT DATA: never in anon-readable tables and never in this file. Emails live
-- only in user_profiles (via Auth signup) and office_contacts (entered in Setup).
-- Revision 2026-09-22 (Prompt 2 review, docs/SCHEMA-REVIEW.md): user_profiles auto-created
-- from auth.users; person_id pinned against self-service; day-before check in the
-- time_off trigger (primary only); trade status transitions guarded; distinct-roles
-- check; snapshot source_updated_at; availability idempotency index; client heartbeat.
-- Revision 2026-09-22 b (Prompt 12 D, sql/migrations/2026-09-22-trade-guards.sql): BEFORE INSERT guard
-- on shift_trade_requests; apply_trade() checks roster / vacation / lock / other-role eligibility.
-- Revision 2026-09-22 c (Prompt 13 part 2, sql/migrations/2026-09-22-claim-open-slot.sql): claim_open_slot()
-- lets a linked surgeon take an OPEN slot (security definer; nine CL0xx refusals; audit + feed rows).
-- Revision 2026-09-23 d (Prompt 15 part 2, sql/migrations/2026-09-23-east-vacation-reviews.sql): east_vacation_reviews -
-- the away/home decision per mirrored Davenport vacation range (authenticated-read; own rows or scheduler write).
-- Revision 2026-09-23 e (audit RLS-6, sql/migrations/2026-09-23-trade-past-guard.sql): TRADE_PAST - a non-scheduler may
-- not apply, or accept, a trade whose day or return day is before today in America/Chicago (strict <, like CL003).
-- Revision 2026-09-23 f (Prompt 14 part 1, sql/migrations/2026-09-22-offers-periods.sql, applied by hand 9/22 15:15):
-- call_offers + call_periods, offer_status(), guards OF001/OF002/OF003, authenticated-only RLS (never anon).
-- Revision 2026-09-23 g (sql/migrations/2026-09-23-offer-modes.sql): call_periods.offer_modes jsonb
-- {person_id: 'exhaustive' | 'preferred'}; absent = 'preferred' (Faraz 9/22 evening).
-- Revision 2026-09-23 h (Prompt 14 part 2c, sql/migrations/2026-09-23-claim-offer.sql, applied live 9/23 07:05Z): a claim is
-- an offer made on the spot - claim_open_slot() upserts the claimer's call_offers row (none for a rules_only claimer; the
-- audit detail carries offer true/false) and call_offers_guard() skips OFFER_FROZEN while silvis.claim_in_progress is on.
-- The 2026-09-22 claim-open-slot migration stays frozen as applied; test/schema.test.js mirrors both bodies from this file.
-- Revision 2026-09-23 i (Prompt 14 part 3a, sql/migrations/2026-09-23-offer-mode-rpc.sql, applied 2026-09-23 ~12:45 Central): set_offer_mode()
-- (security definer; one person's key on one period) + save_offers() (security invoker; the painter's one-transaction Save -
-- rows and, when given, the period mode through set_offer_mode, one commit or nothing; a note-less repaint keeps the note).
-- Revision 2026-09-24 j (Prompt 16 A1, sql/migrations/2026-09-24-prelaunch-rls.sql, applied 2026-09-23 ~18:35 Central after the probe): pre-launch RLS -
-- user_profiles_read = own row + scheduler/admin rows (or a scheduler/admin caller); contacts_read scheduler/admin only;
-- notif_insert + audit_insert = scheduler/admin or a linked person (the audit row's actor_id = the caller's roster id);
-- notif_delete_sched; user_profiles_self_update pins email; OF004 OFFER_IMMUTABLE (a non-scheduler UPDATE may not move an
-- offer's day / person); both call_offers guards freeze by status as well as by date; offer_status() revoked from anon.
-- Revision 2026-09-24 k (Prompt 16 A7, sql/migrations/2026-09-24-coordinator-role.sql, applied 2026-09-23 ~19:42 Central after the probe): the COORDINATOR
-- role (office users, never linked to a roster id): silvis_is_coord(); time_off writes + a new availability policy for any person;
-- call_offers policies admit a coordinator only under the transaction-local silvis.office_relay flag that save_offers sets;
-- save_offers / set_offer_mode relay for another person (entered_by = the coordinator's profile id, source 'office-relay';
-- a roster id only: OS004 / OM007); notif_insert / audit_insert gain the coordinator clause (actor_id = auth.uid()::text); audit_read_coord = own family rows.
-- Revision 2026-09-24 l (Prompt 16 B6, sql/migrations/2026-09-24-definer-locks.sql, applied 2026-09-23 ~19:27 Central after the probes): apply_trade() and
-- claim_open_slot() take `lock table public.time_off in share mode` before the day-row locks and the vacation checks (every
-- time_off writer holds ROW EXCLUSIVE, so a vacation inserted or edited concurrently waits for the swap and its trigger then
-- sees it, or the function waits and its check sees the new row; no cycle - a time_off writer never waits on a day row);
-- trade_insert_guard() writes the from/to display names from the roster. Residual (outside B6's three functions):
-- trade_update_guard does not pin from_surgeon_name / to_surgeon_name, so a party's status PATCH may still rewrite the
-- stored strings - the client renders roster names by id (tradeNamed); the one-liner is queued in docs/SCHEMA-REVIEW.md.
-- Revision 2026-09-24 m (Prompt 16 follow-up 5b, sql/migrations/2026-09-24-trade-audit-names.sql, applied 2026-09-24 ~17:21 Central after the probes): apply_trade()'s
-- audit row carries actor_name (the caller's user_profiles.display_name, else the roster name, else the id) and detail.summary in the client's
-- trade.accept wording (roster names by id); claim_open_slot()'s audit detail gains the same summary key (its feed title). Nothing else in either body changes.
-- Revision 2026-09-24 n (Prompt 19 give a day, sql/migrations/2026-09-24-give-kind.sql, applied 2026-09-25 ~00:34 Central after the probes): shift_trade_requests.kind
-- 'trade' | 'give' (default 'trade'; a give carries no return leg - shift_trade_requests_give_one_way); trade_insert_guard() lets a member
-- insert a 'give' with no return shift and refuses a 'give' with a return leg for every caller (TRADE_INELIGIBLE); trade_update_guard() adds kind
-- to the TRADE_IMMUTABLE leg list. apply_trade() is unchanged (the receiver already applies a one-way row as a party). The member return-leg
-- refusal (a member 'trade' without return_day AND return_role) is DEFERRED to the follow-up below - old installed builds send a whole-unit
-- trade's tail rows without a return leg, so a member's one-way 'trade' is still accepted, as today.
-- Revision 2026-09-24 o (Prompt 20 F1, sql/migrations/2026-09-24-followers.sql, applied 2026-09-27 00:43:54Z by the 24-hour gate after the probe): FOLLOWERS - user_profiles.follows jsonb
-- (the roster ids an account follows; a JSON array of non-empty strings, user_profiles_follows_shape; admin-set through user_profiles_admin -
-- user_profiles_self_update and _self_insert pin it); notification_preferences keyed by a new id (person_id stays UNIQUE and becomes nullable,
-- profile_id -> user_profiles for an unlinked follower, exactly one of the two: notification_preferences_one_owner); prefs_own adds profile_id = auth.uid().
-- Revision 2026-09-25 p (Prompt 19 follow-up, sql/migrations/2026-09-25-member-trade-return-leg.sql, applied 2026-09-27 00:43:01Z): trade_insert_guard() with the
-- member return-leg refusal added back (S1's body): a member's 'trade' without return_day AND return_role is refused (TRADE_INELIGIBLE: a trade needs a
-- return shift ...); scheduler / server rows and a give with no return leg are unchanged. Held back until the client_versions min_version bump to
-- 2026.09.25c (the rollout build, after Prompt 19's client) and 24 h with every heartbeat on it or newer (old builds sent a whole unit's tail rows
-- without a return leg); mirrored below since.
-- Revision 2026-09-25 q (Prompt 21 step 1, sql/migrations/2026-09-25-audit-read-own.sql, applied 2026-09-27 00:49:39Z after the probe): audit_read_own - a signed-in
-- user reads the audit_log rows he wrote (actor_id = his roster id when linked, else auth.uid()::text), so the client's logAudit INSERT ... RETURNING
-- (db.insert sent Prefer: return=representation until Prompt 21 step 2; builds from that step on send return=minimal) no longer fails 42501 / HTTP 403 for a linked surgeon, nor for a coordinator's row outside the
-- timeoff. / offers. / availability. families (prefs.save). audit_insert, audit_read and audit_read_coord are unchanged (audit_read_coord kept, now
-- redundant). Applied after the 24-hour gate had passed (applied earlier, it would have turned the gate's verify-rls C21 red); the lost audit rows
-- the tables could rebuild were backfilled (detail.backfilled = true; the rest listed - docs/SCHEMA-REVIEW.md).
-- Revision 2026-09-27 r (call pay, sql/migrations/2026-09-27-call-pay.sql, applied 2026-09-28 01:15:26Z after the probe): Faraz 9/27 reverses the 9/21
-- "no compensation logic" rule - primary call pay is tracked in the app. Two NEW tables and one NEW helper: call_pay_settings (one row
-- 'main': the rates the scheduler enters in Setup, null until then - no rate figure in this repo - plus the pay-model flags and
-- stipend_off_ids, the surgeons NOT paid by the call stipend; read by the scheduler, the office coordinator (read-only) and linked
-- surgeons who are switched on, written by the scheduler) and call_pay_logs (one row per call-in of the PRIMARY on a past call day;
-- own rows for a switched-on surgeon, every row for the scheduler and - read-only - the coordinator; call_pay_logs_guard refuses
-- PY004 PAY_READ_ONLY / PY005 PAY_STIPEND_OFF / PY001 PAY_FUTURE / PY002 PAY_NOT_PRIMARY / PY003 PAY_HOURS_OVER);
-- silvis_pay_enabled(pid) (security definer) reads the switch for the policies and the guard.
-- Neither is anon-readable (not in the read_all loop; anon's table privileges revoked on top). Nothing that exists is touched.
-- Revision 2026-09-30 s (vacation guard, sql/migrations/2026-09-30-vacation-guard.sql, applied 2026-10-01 16:53:33Z after the probe): Faraz 9/30 "need at least
-- 2 surgeons around" - one NEW trigger function time_off_vacation_guard() (security definer, search_path public, pg_temp) and one NEW
-- BEFORE INSERT OR UPDATE trigger time_off_vacation_guard_trg on time_off, firing after time_off_no_call_conflict_trg (unchanged):
-- VG001 VACATION_TOO_FEW_AROUND when, on a day the row takes the person off, fewer than groupRules.vacations.minSurgeonsAround
-- (default 2) active roster surgeons would stay around - off = a time_off row or an East vacation not reviewed 'home' (the
-- east_feed payload + east_vacation_reviews); the scheduler and a no-user session pass, the coordinator is refused like a surgeon.
-- No table, column, policy, grant or existing function changes. Known gap (review 10/1): the rule is enforced only when a time_off
-- row is written - an East review changed to 'away' or a new Davenport range arriving through the East feed refresh can push a
-- day under the minimum unrefused (no refusing trigger on east_vacation_reviews or east_feed: a Davenport absence is a fact);
-- sql/probes/vacation-guard-overlimit.sql lists such days (read-only).
-- Revision 2026-10-01 t (no-primary days, sql/migrations/2026-10-01-no-primary-days.sql, applied 2026-10-02 12:05:22Z after the probe): Faraz 10/1 (Prompt 28)
-- - surgeons mark their own no-primary days (Burchett: unavailable for primary, backup is fine). One NEW function save_no_primary(p_person,
-- p_add, p_clear) (security definer, search_path public, pg_temp): one availability row per day, kind backup_only, role any, note null, source
-- app / office-relay / email-relay; it clears the person's SINGLE-day backup_only rows of any source and never splits a range. save_offers
-- gains two optional parameters p_np_add / p_np_clear and calls it inside its own transaction (still security invoker; the five-argument
-- signature is dropped and re-created with seven, so an older build's five-key call resolves to it). Refusals NP001-NP009 (NO_PRIMARY_*: not
-- linked, not yours, unknown person for the office, bad day, past (everyone), frozen (not the scheduler), part of a longer range (everyone),
-- holds primary that day (everyone), an offer conflict - save_offers checks it too for the days it offers as primary / either). No table,
-- column, policy or trigger change (availability has no trigger; its policies are unchanged).
-- Revision 2026-10-02 v (APP call days, sql/migrations/2026-10-02-app-call-days.sql, applied 2026-10-02 19:19:27Z after the probe): Faraz 10/1 (Prompt 29) - the
-- APPs put themselves on call days; any day, ONE APP per day, everyone signed in sees it (never anon / the ?public=1 page), no e-mails
-- (the Activity log only). user_profiles.is_app boolean not null default false - a FLAG, not a role (an APP stays role 'viewer': the
-- follower e-mails pick followers by role, Setup's followsPatch clears follows on a role change) - with the check user_profiles_app_viewer
-- (an APP is an unlinked viewer row) and the is_app pin added to user_profiles_self_insert / _self_update (re-created in place;
-- _self_update also pins an APP's display_name - every signed-in user sees it); one NEW
-- helper silvis_is_app() and one NEW table app_call_days (day date PRIMARY KEY - one APP per day; profile_id -> user_profiles on delete
-- cascade; source 'app' / 'scheduler'; authenticated read through app_call_days_read, never anon - not in the read_all loop, anon's table
-- privileges revoked; authenticated keeps SELECT only); app_call_names() (security definer, stable: the display names of the APP days)
-- and save_app_days(p_profile, p_add, p_clear, p_replace) (security definer, volatile; the ONLY write path; AP001-AP007 APP_DAY_* refuse
-- before any write; it writes the appdays.save audit row itself). No existing function, trigger or anon surface changes. Letter t is
-- Prompt 28's no-primary days (applied, merged ahead of this client); u is taken by prepared, unmerged work (independent - either
-- apply order).
-- Revision 2026-10-03 w (phone push, sql/migrations/2026-10-03-push-notifications.sql, applied 2026-10-03 16:30:43Z after the probe): Faraz 10/2 (Prompt 30) -
-- Fierce's trade request reached his e-mail but not his phone; "Davenport's look, Silvis's own push" (Web Push with VAPID keys, the app's
-- own sw.js, no OneSignal). One NEW table push_subscriptions (one row per device: profile_id -> user_profiles on delete cascade; endpoint
-- unique and https on a known push service only; p256dh / auth shape-checked; device_label; last_ok_at / last_error_at / fail_count for
-- the edge function's bookkeeping). RLS on; anon holds nothing (revoked, no policy); authenticated SELECTs the non-secret columns only
-- (a column grant - never endpoint / p256dh / auth) and DELETEs its own rows (push_subscriptions_own_read / _own_delete: profile_id =
-- auth.uid()), never INSERTs or UPDATEs. Three NEW functions (security definer, search_path public, pg_temp, volatile - POST only, so
-- an endpoint never lands in a URL): save_push_subscription (the only write path: added / kept / refreshed / moved - only with the same
-- keys - the 10-device cap, the push.save audit row), delete_push_subscription (the caller's own row, the push.delete audit row) and
-- push_subscription_status; PS001-PS007 PUSH_* refuse before any write; EXECUTE for authenticated, never anon. notification_preferences
-- gains trade_updates_push / schedule_updates_push (boolean not null default true; prefs_own unchanged). Not in the realtime publication,
-- not in the read_all loop; no existing table, policy, function or trigger changes. Letter u stays taken by the weekend pair claim
-- (prepared, unmerged on its own branch).
-- Revision 2026-10-14 x (East vacations, sql/migrations/2026-10-14-east-vacations.sql, applied 2026-10-19 22:53:18Z after the probe): Faraz 10/9 (Prompt 31
-- Part A) - every East vacation range reviewed away, and every one still unreviewed, is seen by every signed-in role like a Silvis vacation;
-- Faraz 10/14 chose (a), a derived SQL function. Five NEW functions (search_path public, pg_temp): silvis_east_people() and silvis_east_ranges()
-- (internal, security invoker, stable; EXECUTE for the service role only - the ONE SQL port of east-feed.js eastVacations + eastMergeRanges and
-- the exact review match), silvis_derived_vacations() (security definer, stable: the away / unreviewed ranges as (person_id, start_date,
-- end_date), no East column; EXECUTE for authenticated and the service role, never anon), east_vacation_reset_stale(p_from) (security
-- definer, volatile: the ONE review reset of both feed refreshes - the scheduler or a no-user session only, EV001 / EV002 refuse before any
-- write; one eastvac.review audit row per deleted row) and silvis_vacation_short_days(p_from, p_to) (security invoker, stable; EXECUTE for
-- the service role only - the ONE SQL definition of the days under the vacation minimum by the guard's reading, which the server refresh's
-- east.refresh audit reads; critic A12). time_off_vacation_guard() is re-created: its East leg reads silvis_derived_vacations()
-- (the merged ranges; a 'home' review exempts only its exact range - stricter than 9/30 for a stale covering review); the time_off leg and
-- everything else are the 9/30 body. No table, column, policy, trigger, row or anon surface changes. Letter u stays taken by the weekend pair
-- claim; w was the last applied before it.
-- Revision 2026-10-18 y (trade offers, sql/migrations/2026-10-18-trade-offer.sql, applied 2026-10-20 00:41:25Z after the probe): Faraz 10/18 - a trade
-- records the receiver's offer like a claim does, so a traded day off a submitted receiver's offers / dated list no longer reads as a
-- conflict on his held slot. Two NEW nullable columns on shift_trade_requests, the consent stamps, written by the trade triggers only:
-- proposed_by (trade_insert_guard: the proposer's own roster id when the caller is the from surgeon, else 'scheduler') and accepted_by
-- (trade_update_guard on any move into accepted, before its scheduler early return: the receiver's own id when the caller is the to
-- surgeon, else 'scheduler'; a row inserted already accepted is stamped the same way; a change of the legs - the scheduler's only -
-- re-stamps both as the insert guard does); both kept as they are on every other update, never taken from the client. apply_trade() is revision m's body plus, after the schedule_days writes, one call_offers upsert per leg whose receiver
-- agreed himself (leg 1: accepted_by = to; the return leg: also proposed_by = from), for a day today or later inside an offer period
-- (the earliest start containing it, as rules.js picks) where the receiver is already submitted, not rules-only, not an outside surgeon,
-- and not a primary leg onto his No primary day (every leg's reads under save_offers' per-person advisory lock); the claim's merge (same role kept,
-- the other role -> 'either', owner fields handed over only when the role changes), source 'app', entered_by the receiver, the OF003
-- bypass through silvis.claim_in_progress; and the trade.apply audit detail gains offer / return_offer. trade_insert_guard() and
-- trade_update_guard() are their revision p / n bodies plus the stamp lines. No policy, grant, index, other function or anon surface
-- changes. Letter u stays taken by the weekend pair claim; x was the last applied before it (2026-10-19 22:53:18Z; independent - either apply order on the database, but this
-- file's apply script ran after Part A's, whose step 0 pinned scripts/verify-rls.sh until x's record step).
-- Revision 2026-10-20 z (phone push follow-ups, sql/migrations/2026-10-20-push-followups.sql, applied 2026-10-22 04:33:15Z after the probe): Faraz 10/20 -
-- "finish the backlog" with every recommended decision of the push follow-ups report (B: D2 the wrapper, D3 silent, D4-D7; C: D8 (a),
-- D10 default on, D11 one hour, D12 independent, D13 followers; D17 one migration). One NEW function replace_push_subscription(p_endpoint,
-- p_p256dh, p_auth, p_label, p_replaces) (security definer, volatile, search_path public, pg_temp; EXECUTE for authenticated, never anon):
-- it deletes the caller's OWN earlier row whose endpoint's first 16 hex of SHA-256 equal p_replaces (the device's flag; never another
-- account's row, never the endpoint being saved; a malformed or null hash deletes nothing), then calls save_push_subscription (unchanged)
-- in the same transaction - a refusal there rolls the delete back; no audit row for the replaced row (D3); the answer gains replaced.
-- notification_preferences gains shift_reminders_push (boolean not null default true: the day-before shift reminder's phone switch,
-- independent of shift_reminders_email; prefs_own unchanged). No table, policy, trigger, existing function, row or anon surface changes.
-- Letter u stays taken by the weekend pair claim; y was the last applied before it (2026-10-20 00:41:25Z; independent - either apply order).
-- Revision 2026-10-21 aa (East reset backstop, sql/migrations/2026-10-21-east-reset-backstop.sql, applied 2026-10-22 04:50:53Z after the probe): Faraz
-- 10/20 ("finish the backlog" - the recommended decisions of the private report that drafted it as z) - east_vacation_reset_stale(p_from)
-- is re-created with a backstop behind the callers' silent-empty guard (critic A7): an East person with reviews ending on or after
-- p_from but no merged cached range ending then keeps every review (none deleted or returned) and gets ONE eastvac.reset.kept audit
-- row; everyone else is reset exactly as before. The body is revision x's plus three insertions (two declarations; the held reading
-- and the kept loop after the advisory lock; one predicate in the delete loop); the signature, the result, security definer, the
-- grants, EV001 / EV002 and the lock are unchanged. No table, column, policy, trigger, row or anon surface changes. Letter u stays
-- taken by the weekend pair claim and z by the push follow-ups (prepared in parallel) - this revision's records follow z's; z was the
-- last applied before it (2026-10-22 04:33:15Z; independent - either apply order).
-- Revision 2026-10-25 ab (locked trades, sql/migrations/2026-10-25-locked-trade.sql, applied 2026-10-26 03:50:31Z after the probe): Faraz 10/25 - "all
-- locks, holidays included": apply_trade() moves a locked slot once the trade is accepted, whichever party applies - check (c), the
-- lock refusal for every caller but the scheduler, is gone (a three-line comment in its place) - and its party test is NULL-safe (a
-- signed-in caller with no roster link is refused TRADE_FORBIDDEN; a server session is unchanged); every other check, lock and write
-- is revision y's byte for byte (the moved role's lock flag cleared, source 'trade' - Generate keeps such a row fixed; the other
-- role's lock on the day stays). No table, column, policy, trigger, grant, other function or anon surface changes; claim_open_slot
-- keeps CL007 (a locked OPEN slot stays the scheduler's to assign). Letter u stays taken by the weekend pair claim; aa was the last
-- applied before it (2026-10-22 04:50:53Z; this body is y's, applied 2026-10-20 00:41:25Z, but for check (c) and the party test).
-- Revision 2026-11-17 ac (APP shifts and APP vacations, sql/migrations/2026-11-17-app-shifts.sql, applied 2026-11-18 03:04:10Z after the probe): Faraz 11/17
-- (Prompt 35) - the APPs put themselves on shifts that have hours and enter their own vacations; shift types are Setup data
-- (groupRules.appShiftTypes { id, label, start, end, weekdays, holidays, perDay } - today one, Inbox 07:00-17:00 Mon-Fri, not on the six
-- holidays, perDay 1; absent = that type, the code default helpers.js APP_SHIFT_TYPES_DEFAULT). app_call_days is EXTENDED, not replaced
-- (0 live rows; its read policy, grants, cascade and app_call_names stay): a guard refuses to type Prompt 29 rows, shift_type text not
-- null (app_call_days_shift_type_shape) and the primary key (day, shift_type, profile_id) - perDay is save_app_days' count. ONE NEW
-- table app_time_off (the APPs' vacations; profile_id -> user_profiles on delete cascade; source app / scheduler / office; the check
-- app_time_off_range) - authenticated read through app_time_off_read, never anon (time_off stays the surgeons' and anon-readable).
-- ONE NEW internal function silvis_app_shift_types(p_data) (sql, immutable, invoker; EXECUTE for service_role only - the ONE SQL reading
-- of the shift types); save_app_days RE-CREATED with typed JSON lists and p_replace uuid (the old date-list signature dropped; AP001-AP010
-- APP_DAY_* - perDay AP005, the type / weekday / holiday / retired AP008, overlap AP009, the APP's vacation AP010); ONE NEW function
-- save_app_vacations(p_profile, p_add, p_remove) (security definer, volatile; the APP for itself, the scheduler and the office coordinator
-- for any APP; AV001-AV008 APP_VACATION_* - a vacation over the APP's own shift AV005 "remove the shift first", a started vacation AV006
-- for all but the scheduler; no vacation guard; the appvac.save audit row); app_call_names() RE-CREATED (the vacation holders too, every
-- APP for the office coordinator). Both save functions take the one advisory lock app_call_days:save. No other table, policy, trigger,
-- function, row or anon surface changes. Letter u stays taken by the weekend pair claim; ab was the last applied before it
-- (2026-10-26 03:50:31Z; independent - either apply order).
-- Revision 2026-12-03 ad (the day cover, sql/migrations/2026-12-03-day-cover.sql, applied 2026-12-04 14:34:24Z after the pre-check and the probe): Faraz 12/3 (Prompt 43) - one of the six takes
-- the DAY part of another surgeon's primary day and the primary keeps the rest of the 07:00 -> 07:00 shift; the day counts half to each
-- (Totals, the monthly limits, call pay). schedule_days gains day_cover_id text, day_cover_start time, day_cover_end time (all null = no
-- cover) and three checks: schedule_days_day_cover_shape (all three or none; 07:00 <= start < end, before midnight, whole minutes),
-- schedule_days_day_cover_primary (a roster primary, no outside cover, the cover is not the primary), schedule_days_day_cover_backup (the
-- cover is not the backup). ONE NEW trigger function schedule_days_day_cover_guard() (plpgsql, security invoker; it reads NEW and OLD only)
-- BEFORE INSERT OR UPDATE on schedule_days: an update that moves primary_id and leaves the cover as it found it clears the three columns (a
-- cover goes with the primary it was arranged for; a write that changes the cover in the same statement stands), then a cover that is the
-- row's backup is refused DAY_COVER_BACKUP (P0001). time_off_no_call_conflict() RE-CREATED: a vacation is also refused over a day the
-- person covers ("(day cover)"; the day before the range stays a primary-only block; the words are unchanged when no cover day is
-- involved). call_pay_logs_guard() RE-CREATED: PY002 also lets the day's cover log a call-in (every other line is the 2026-09-27 body).
-- No policy, grant, index, row or other function changes: apply_trade and claim_open_slot are untouched (the guard answers for them).
-- Letter u stays taken by the weekend pair claim; ac was the last applied before it (2026-11-18 03:04:10Z; independent - either order).
-- Revision 2026-12-04 ae (the day cover swap, sql/migrations/2026-12-04-day-cover-swap.sql, applied 2026-12-05 01:15:58Z after the pre-check): Faraz 12/4
-- (Prompt 44) - a day cover MAY be the day's backup (the two trade places for the day part: in the cover's hours the primary backs him
-- up), and the day cover is paid the stipend only. The check schedule_days_day_cover_backup DROPPED; schedule_days_day_cover_guard()
-- RE-CREATED without its DAY_COVER_BACKUP refusal (its clear-on-primary-move is revision ad's, byte for byte); call_pay_logs_guard()
-- RE-CREATED as the 2026-09-27 body (the day's primary only - the cover logs no call-in); the comment on day_cover_id. No column,
-- policy, grant, index, row or other function changes. Revision ad was the last applied before it (2026-12-04 14:34:24Z).
-- Revision 2026-12-06 af (a fixed search_path, sql/migrations/2026-12-06-function-search-path.sql, applied 2026-12-06 06:12:46Z by SEC
-- through the Supabase connector): security hardening (the advisor's function_search_path_mutable). Six SECURITY INVOKER functions get
-- `search_path = ''` by ALTER FUNCTION: call_offers_guard(), call_offers_delete_guard(), time_off_no_call_conflict(),
-- trade_insert_guard(), trade_update_guard() and offer_status(uuid, text). Their bodies name only schema-qualified objects and pg_catalog
-- built-ins, so nothing they do changes (the probe's answer was the same before and after). The ALTER lines below follow each
-- function. A `create or replace` of one of them resets its SET clauses, so from 2026-12-06 every function a migration creates
-- carries a `set search_path` clause (test/schema.test.js). No body, grant, trigger, policy or row changes. ae was the last applied
-- before it.
-- Revision 2026-12-06 ag (trigger functions off the RPC route, sql/migrations/2026-12-06-trigger-functions-execute.sql, applied
-- 2026-12-06 06:30:57Z by SEC through the Supabase connector): security hardening (the advisor's anon_ and
-- authenticated_security_definer_function_executable). EXECUTE is revoked from public, anon and authenticated on the three SECURITY
-- DEFINER trigger functions: handle_new_auth_user(), time_off_vacation_guard() and the platform's rls_auto_enable() (its event
-- trigger ensure_rls is noted before the seed rows; this file does not create either). The owner and service_role keep it. Their
-- triggers fire as before: EXECUTE is checked when a trigger is created, not when it fires. The REVOKE lines below follow each
-- trigger. A DROP + CREATE of one of them brings the default grants back, so it must revoke again (test/schema.test.js). No body,
-- trigger, policy or row changes. af was the last applied before it.
-- Revision 2026-12-06 ah (anon loses its table write grants, sql/migrations/2026-12-06-anon-write-grants.sql, applied
-- 2026-12-06 07:02:12Z by SEC through the Supabase connector): a second lock behind RLS. anon loses INSERT, UPDATE, DELETE,
-- TRUNCATE, REFERENCES and TRIGGER on every public table; authenticated loses TRUNCATE, REFERENCES and TRIGGER; ALTER DEFAULT
-- PRIVILEGES does the same for every table postgres creates here later. anon's SELECT, authenticated's reads and writes (RLS
-- decides both), service_role, every policy and every function are unchanged. The four statements are the last of the DDL,
-- before the seed rows. ag was the last applied before it.
-- Revision 2026-12-06 ai (MAINTAIN goes too, sql/migrations/2026-12-06-maintain-grants.sql, applied 2026-12-06 08:02:07Z by SEC
-- through the Supabase connector): anon and authenticated lose PG 17's MAINTAIN on every public table and on every table postgres
-- creates here later (LOCK TABLE in any mode, VACUUM FULL, CLUSTER would freeze a table for everyone; the grant was the only lock).
-- The two statements follow revision ah's block, before the seed rows. claim_open_slot and apply_trade are SECURITY DEFINER and lock
-- as the owner, unchanged. ah was the last applied before it.
-- Revision 2026-12-06 aj (the policy helpers off anon, sql/migrations/2026-12-06-policy-helpers-anon.sql, applied 2026-12-06
-- 08:44:31Z by SEC through the Supabase connector): EXECUTE on silvis_role(), silvis_person_id(), silvis_is_sched() and
-- silvis_is_coord() is revoked from public and anon (one REVOKE line after the four definitions); authenticated and service_role keep
-- it. No policy, body, view or row changes. ai was the last applied before it.
-- Revision 2026-12-06 ak (anon off the private tables, sql/migrations/2026-12-06-anon-private-select.sql, applied 2026-12-06
-- 09:45:29Z by SEC through the Supabase connector): anon loses SELECT on the eleven public tables no anon policy reads (audit_log,
-- call_offers, call_periods, call_schedule_snapshots, east_vacation_reviews, notification_preferences, notifications,
-- office_contacts, office_notification_state, shift_trade_requests, user_profiles) - one REVOKE after revision ai's block, before
-- the seed rows. The eight anon-readable tables keep anon's SELECT; authenticated, service_role, every policy and every row are
-- unchanged. aj was the last applied before it.
-- Revision 2026-12-06 al (new tables give anon nothing, sql/migrations/2026-12-06-anon-default-privileges.sql, applied
-- 2026-12-06 15:29:28Z by SEC through the Supabase connector): postgres's default privileges in public no longer give anon SELECT
-- on a new table or any right on a new sequence - two ALTER DEFAULT PRIVILEGES lines after revision ak's revoke, before the seed
-- rows. Nothing that exists moves (public holds no sequence). The eight anon-readable tables hold anon's SELECT by an explicit
-- grant, after their read policies: a read policy alone is refused 42501. authenticated's and service_role's defaults, every
-- policy and every row are unchanged. ak was the last applied before it.
-- Revision 2026-12-06 am (the crash line, sql/migrations/2026-12-06-client-error-line.sql, applied 2026-12-07 03:56:39Z - 21:56 CT
-- on 12/6 - by SEC through the Supabase connector, on Faraz's go and his own approval of the connector's confirmation; the
-- improvement round's 2b): client_versions gains last_error (a crash's first line, at most 200 characters - a CHECK) and
-- last_error_at (stamped by the BEFORE trigger client_versions_stamp_error_at - stamp_client_error_at(), search_path '', not
-- executable by the API roles); client_versions_read_all (every signed-in member read every member's row) is replaced by
-- client_versions_read_main (anon and authenticated, the main row) and client_versions_read_own_or_sched (authenticated: his own
-- row, or every row for the scheduler). al was the last applied before it (C, 12/6, was a data change, not a migration).
-- Revision 2026-12-07 an (sql/migrations/2026-12-07-vacation-guard-call-dates.sql - applied 2026-12-08 11:52:54Z by SEC; the vacation
-- guard counts call dates and windows - gap 5 of the 2027 project, Faraz 12/7): NEW silvis_call_eligible(entry, rules, day) - inside
-- the roster entry's call dates (activeFrom / activeTo) and, with a non-empty availableWindows list in his surgeonRules, inside a window;
-- stable sql, security invoker, search_path pinned, EXECUTE for service_role only. time_off_vacation_guard() and
-- silvis_vacation_short_days() re-created to count, on each day, only the active surgeons who take call that day (the day's
-- total); the person's own day outside them is not checked; VG001 names each day's own total. Their grants are restated. No
-- table, column, policy, trigger or row changes. am was the last applied before it.
-- Revision 2026-12-15 ao (sql/migrations/2026-12-15-security-review.sql - applied 2026-12-16 08:20Z by SIL; the 12/15 security
-- review's database fixes, Faraz 12/15 20:48 CT): notif_insert by role and subject; user_profiles_read to the account's own row and
-- the scheduler, with NEW silvis_scheduler_person_ids(); trade_read to the parties and the scheduler; trade_update_guard keeps a
-- trade's words on a member's update; NEW silvis_note_guard() and two note triggers (time_off, availability);
-- user_profiles_self_update keeps display_name. Its rollback: sql/rollback/2026-12-15-security-review-ROLLBACK.sql. an was the
-- last applied before it.
-- Two same-day migrations redefining one function are ordered by a `-- supersedes:` header line in the one applied
-- later that names the earlier file (never by file name, never by renaming an applied file); the suite fails without it.
-- Revision 2026-12-23 ap (sql/migrations/2026-12-23-call-cutoff.sql - REPORT-FIRST, not applied; Faraz 12/23): the posting cutoff -
-- silvis_call_cutoff() and two guard triggers; past settings.callCutoff no schedule_days row is written and no trade is proposed.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------- helper: role of the calling user (security definer, no RLS recursion)
create table if not exists public.user_profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  person_id     text,                      -- roster id (s1..s6) or null for viewers
  role          text not null default 'viewer' check (role in ('admin','scheduler','surgeon','viewer','coordinator')),   -- coordinator: Prompt 16 A7 (office users)
  email         text,
  display_name  text,
  follows       jsonb not null default '[]'::jsonb,   -- Prompt 20 F1: roster ids this account follows (admin-set)
  is_app        boolean not null default false,       -- Prompt 29: an APP account (an unlinked viewer row; admin-set)
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- Prompt 16 A7: the role list on an EXISTING table (the inline check above applies to a from-scratch schema only), and
-- a coordinator is never a roster entry (the audit / notification clauses identify it by auth.uid(), never by a roster id).
alter table public.user_profiles drop constraint if exists user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role in ('admin','scheduler','surgeon','viewer','coordinator'));
alter table public.user_profiles drop constraint if exists user_profiles_coordinator_unlinked;
alter table public.user_profiles add constraint user_profiles_coordinator_unlinked
  check (role <> 'coordinator' or person_id is null);   -- an office account is never a roster entry
-- Prompt 20 F1 (followers, sql/migrations/2026-09-24-followers.sql): the column on an EXISTING table and its shape - a JSON
-- array of non-empty strings (roster ids, e.g. ["s2"]; strict jsonpath, so a nested array is refused). Only the admin writes
-- it (user_profiles_admin; user_profiles_self_update and _self_insert below pin it).
alter table public.user_profiles add column if not exists follows jsonb not null default '[]'::jsonb;
alter table public.user_profiles drop constraint if exists user_profiles_follows_shape;
alter table public.user_profiles add constraint user_profiles_follows_shape
  check (case when jsonb_typeof(follows) = 'array' then not jsonb_path_exists(follows, 'strict $[*] ? (@.type() != "string" || @ == "")') else false end);
-- Prompt 29 (APP call days, sql/migrations/2026-10-02-app-call-days.sql - report-first; applied 2026-10-02 19:19:27Z): the APP flag on an EXISTING
-- table and its rule - an APP is a viewer account, never a roster entry. Only the admin writes it (user_profiles_admin;
-- user_profiles_self_update and _self_insert below pin it).
alter table public.user_profiles add column if not exists is_app boolean not null default false;
alter table public.user_profiles drop constraint if exists user_profiles_app_viewer;
alter table public.user_profiles add constraint user_profiles_app_viewer
  check (not is_app or (role = 'viewer' and person_id is null));

-- Profile rows are created by the database when an auth user is created/invited (and the
-- email is kept in sync), so Setup -> Users can link a person who has never opened the app.
-- The client never writes an email. Signup lands as viewer with NO person_id; the admin
-- assigns person_id + role in Setup -> Users.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (id, email, role)
  values (new.id, new.email, 'viewer')
  on conflict (id) do update set email = excluded.email, updated_at = now();
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row execute function public.handle_new_auth_user();
-- Revision ag (2026-12-06, sql/migrations/2026-12-06-trigger-functions-execute.sql): no RPC route for the API roles; the trigger
-- fires all the same (EXECUTE on a trigger function is checked when the trigger is created, not when it fires).
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;

create or replace function public.silvis_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.user_profiles where id = auth.uid()), 'anon');
$$;

create or replace function public.silvis_person_id() returns text
language sql stable security definer set search_path = public as $$
  select (select person_id from public.user_profiles where id = auth.uid());
$$;

create or replace function public.silvis_is_sched() returns boolean
language sql stable security definer set search_path = public as $$
  select public.silvis_role() in ('admin','scheduler');
$$;

-- Prompt 16 A7: the office role (vacations / availability / offer relay for any surgeon; no scheduler power). Every guard
-- that asks silvis_is_sched() treats a coordinator as a non-scheduler. Grants as for the sibling (the default EXECUTE, less anon and
-- PUBLIC since revision aj - the revoke below).
create or replace function public.silvis_is_coord() returns boolean
language sql stable security definer set search_path = public as $$
  select public.silvis_role() = 'coordinator';
$$;
-- Revision aj (2026-12-06, sql/migrations/2026-12-06-policy-helpers-anon.sql): the four policy helpers above are not callable by
-- anon or PUBLIC (no RPC route for the internet); authenticated - every policy that calls one is TO authenticated - and service_role
-- keep EXECUTE.
revoke execute on function public.silvis_is_coord(), public.silvis_is_sched(), public.silvis_person_id(), public.silvis_role() from public, anon;

-- Prompt 29 (APP call days, revision v - report-first; applied 2026-10-02 19:19:27Z): the APP flag of the caller (save_app_days asks it; no
-- policy uses it). The constraint makes the role / person_id terms redundant; they stay as defence in depth.
create or replace function public.silvis_is_app() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_app and p.role = 'viewer' and p.person_id is null from public.user_profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.silvis_is_app() from public;
revoke all on function public.silvis_is_app() from anon;
grant execute on function public.silvis_is_app() to authenticated;
grant execute on function public.silvis_is_app() to service_role;
comment on function public.silvis_is_app() is 'Prompt 29 (APP call days): true when the signed-in account is an APP - an unlinked viewer row with is_app set by the admin in Setup > Users. Security definer (reads user_profiles past its RLS); EXECUTE for authenticated / service_role only; no policy uses it.';

-- ---------- roster + rules + settings blob (single row id='main')
create table if not exists public.call_schedule_data (
  id          text primary key,
  data        jsonb not null default '{}'::jsonb,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

-- ---------- the schedule: one row per day
create table if not exists public.schedule_days (
  day             date primary key,
  primary_id      text,                    -- roster id or null (OPEN)
  backup_id       text,
  primary_locked  boolean not null default false,
  backup_locked   boolean not null default false,
  source          text,                    -- import | generated | manual | east-derived | trade | claim
  external_cover  text,                    -- e.g. 'Atwell' — covered outside the roster; renders as covered, not tallied
  note            text,
  version         integer not null default 1,   -- compare-and-swap on publish
  updated_by      text,
  updated_at      timestamptz not null default now()
);
alter table public.schedule_days drop constraint if exists schedule_days_distinct_roles;
alter table public.schedule_days add constraint schedule_days_distinct_roles
  check (primary_id is null or backup_id is null or primary_id <> backup_id);   -- groupRules.backupDistinctFromPrimary
create index if not exists schedule_days_primary_idx on public.schedule_days(primary_id, day);
create index if not exists schedule_days_backup_idx  on public.schedule_days(backup_id, day);

-- ---------- the day cover (Prompt 43, revision ad; sql/migrations/2026-12-03-day-cover.sql - report-first; applied 2026-12-04 14:34:24Z)
-- Faraz 12/3: one of the roster's surgeons takes the DAY part of another surgeon's primary day; the primary keeps the rest of the
-- 07:00 -> 07:00 shift and the day counts half to each of the two. The cover is a fact of the day's row: day_cover_id (a roster id),
-- day_cover_start and day_cover_end (the day's own clock: 07:00 <= start < end, before midnight) - all three null without one. Only the
-- scheduler's row writes set one (the app's day editor); Generate, the importer, a trade, a claim and the command-line tools never do.
-- It stands only beside a roster primary, is never the day's primary, and goes with the primary it was arranged for:
-- schedule_days_day_cover_guard clears it when a write moves primary_id (unless the same write changes the cover itself), so apply_trade
-- and claim_open_slot carry no word about it.
-- Revision ae (sql/migrations/2026-12-04-day-cover-swap.sql - report-first; applied 2026-12-05 01:15:58Z; Prompt 44, Faraz 12/4): the cover MAY be
-- the day's backup - the two trade places for the day part (in the cover's hours the primary backs him up) - so the backup check and the
-- guard's DAY_COVER_BACKUP refusal are gone.
-- (1) the three columns: all null = no cover (every row today)
alter table public.schedule_days add column if not exists day_cover_id    text;
alter table public.schedule_days add column if not exists day_cover_start time;
alter table public.schedule_days add column if not exists day_cover_end   time;

-- (2) the checks
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_shape;
alter table public.schedule_days add constraint schedule_days_day_cover_shape
  check ((day_cover_id is null and day_cover_start is null and day_cover_end is null)
      or (day_cover_id is not null and day_cover_id <> '' and day_cover_start is not null and day_cover_end is not null
          and day_cover_start >= time '07:00' and day_cover_start < day_cover_end and day_cover_end < time '24:00'
          and extract(second from day_cover_start) = 0 and extract(second from day_cover_end) = 0));
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_primary;
alter table public.schedule_days add constraint schedule_days_day_cover_primary
  check (day_cover_id is null or (primary_id is not null and external_cover is null and day_cover_id <> primary_id));
-- revision ae (Prompt 44, Faraz 12/4): the cover may be the day's backup - schedule_days_day_cover_backup is gone
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;

-- (3) the guard: a cover goes with the primary it was arranged for (revision ae: no refusal of the backup any more)
create or replace function public.schedule_days_day_cover_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  -- A write that moves the primary and leaves the cover as it found it: the cover is cleared. A write that changes the cover
  -- in the same statement (another id, other hours, or nulls) is the caller's own word and stands - the checks read it next.
  if tg_op = 'UPDATE'
     and old.day_cover_id is not null
     and new.primary_id is distinct from old.primary_id
     and new.day_cover_id is not distinct from old.day_cover_id
     and new.day_cover_start is not distinct from old.day_cover_start
     and new.day_cover_end is not distinct from old.day_cover_end then
    new.day_cover_id := null;
    new.day_cover_start := null;
    new.day_cover_end := null;
  end if;
  -- revision ae (Faraz 12/4): the cover may be the day's backup - the two trade places for the day part (no refusal here any more)
  return new;
end $$;
drop trigger if exists schedule_days_day_cover_guard_trg on public.schedule_days;
create trigger schedule_days_day_cover_guard_trg
  before insert or update on public.schedule_days
  for each row execute function public.schedule_days_day_cover_guard();
comment on column public.schedule_days.day_cover_id is 'Revision ad (Prompt 43, Faraz 12/3) and ae (Prompt 44, 12/4): the roster id of the surgeon who takes the DAY part of this day''s primary shift (null = no cover). Never the day''s primary - when he is also its backup the two trade places for the day part (the primary backs him up in his hours). Cleared when the primary changes (schedule_days_day_cover_guard).';
comment on column public.schedule_days.day_cover_start is 'Revision ad: when the day cover starts, on the day''s own clock (07:00 or later - null without a cover).';
comment on column public.schedule_days.day_cover_end is 'Revision ad: when the day cover ends, the same day, after it starts and before midnight (null without a cover). The primary keeps the rest of the 07:00 to 07:00 shift.';

-- ---------- time off = VACATIONS ONLY (there are no "no-call days" at Silvis — Faraz 9/21)
-- Self-service: surgeons enter their own vacations, nothing is approved; the app logs them and the
-- generator blocks those days (and the day before — the 07:00 shift end falls on the vacation day).
create table if not exists public.time_off (
  id          uuid primary key default gen_random_uuid(),
  person_id   text not null,
  start_date  date not null,
  end_date    date not null,
  note        text,
  created_by  text,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists time_off_person_idx on public.time_off(person_id, start_date);

-- Rule (Faraz 9/21): a vacation cannot be taken over a day you are already published as primary or backup —
-- find a switch (trade) first. Enforced HERE, not only in the client, so no code path can bypass it.
-- The scheduler's override is to edit the schedule first (which is the honest fix), not to skip the check.
-- Revision ad (the day cover, sql/migrations/2026-12-03-day-cover.sql - report-first; applied 2026-12-04 14:34:24Z): a day the person COVERS blocks the vacation too
-- (listed as "(day cover)"; the scheduler changes a cover - it is not traded); the day before the range stays a primary-only block.
create or replace function public.time_off_no_call_conflict() returns trigger
language plpgsql as $$
declare
  conflicts text;
  covers    integer;
  total     integer;
begin
  -- The range itself blocks both roles and (revision ad) a day the person covers. The day BEFORE the range blocks
  -- PRIMARY only: that shift ends 07:00 on the first vacation day (trailing edge, groupRules.dayBeforeRules) - a day
  -- cover ends the same day, by midnight.
  select string_agg(to_char(day, 'MM/DD') || ' (' || case when primary_id = new.person_id then 'primary' when backup_id = new.person_id then 'backup' else 'day cover' end || ')', ', ' order by day),
         count(*) filter (where primary_id is distinct from new.person_id and backup_id is distinct from new.person_id),
         count(*)
    into conflicts, covers, total
    from public.schedule_days
   where (day between new.start_date and new.end_date
          and (primary_id = new.person_id or backup_id = new.person_id or day_cover_id = new.person_id))
      or (day = new.start_date - 1 and primary_id = new.person_id);
  if conflicts is not null then
    raise exception 'ON_CALL_CONFLICT: % is on call %; % before entering this vacation', new.person_id, conflicts,
      case when covers = 0 then 'trade those shifts'
           when covers = total then 'ask the scheduler to change the day cover'
           else 'trade those shifts (a day cover is changed by the scheduler)' end
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists time_off_no_call_conflict_trg on public.time_off;
create trigger time_off_no_call_conflict_trg
  before insert or update on public.time_off
  for each row execute function public.time_off_no_call_conflict();
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.time_off_no_call_conflict() set search_path = '';

-- ---------- vacation guard (2026-09-30, Faraz 9/30 - Prompt 27; sql/migrations/2026-09-30-vacation-guard.sql, revision s - report-first; applied 2026-10-01 16:53:33Z)
-- "Need at least 2 surgeons around": a vacation is refused when, on a day it takes the person off, fewer than
-- groupRules.vacations.minSurgeonsAround (blob; a whole number 0-99, absent / junk -> 2 = helpers.js VACATION_GUARD_DEFAULTS)
-- ACTIVE roster surgeons (active is not false, not type 'external') would stay around. Off = a time_off row, or an East
-- (Davenport) vacation range of an East-feature surgeon cached in the east_feed payload (data.vacations, matched by roster code)
-- on a day no 'home' east_vacation_reviews row covers - unreviewed counts as away. VG001 VACATION_TOO_FEW_AROUND names the
-- days and the count (helpers.js vacationGuardMessage builds the same text). The scheduler (silvis_is_sched()) and a session
-- with no signed-in user pass; the coordinator is refused like a surgeon. An UPDATE checks only the NEW-minus-OLD days of
-- the same person (a narrowing or a note edit is never checked). Security definer (the reads must not depend on RLS),
-- search_path pinned; one transaction advisory lock per vacation write. Fires after time_off_no_call_conflict_trg (name order),
-- so ON_CALL_CONFLICT still answers first. Known gap: only a time_off write is checked - an East review turned 'away' or a new
-- Davenport range from the feed refresh can leave a day under the minimum (sql/probes/vacation-guard-overlimit.sql lists such
-- days). Reviewed in docs/SCHEMA-REVIEW.md "2026-09-30 - vacation guard".
-- Revision x (2026-10-14, Prompt 31 Part A; sql/migrations/2026-10-14-east-vacations.sql - report-first; applied 2026-10-19 22:53:18Z) re-creates
-- the function: an East-feature surgeon is off on a day one of his silvis_derived_vacations() rows covers - the MERGED cached range,
-- away or unreviewed; a 'home' review exempts only when it is exactly that range (the app's reading - a covering, stale 'home' row no
-- longer exempts). The trigger, the time_off leg and everything else are the 9/30 body's.
-- The days already under the minimum by this reading: silvis_vacation_short_days() (sql/probes/vacation-short-days.sql); the over-limit
-- query above keeps the 9/30 reading.
-- Revision an (2026-12-07, gap 5; sql/migrations/2026-12-07-vacation-guard-call-dates.sql - applied 2026-12-08 11:52:54Z): a day
-- counts only the active surgeons who take call that day - silvis_call_eligible(entry, rules, day): inside their call dates (roster
-- activeFrom / activeTo) and, with a non-empty availableWindows list (surgeonRules), inside a window. The person's own day outside
-- them is not checked; the refusal names each day's own total (helpers.js vacationGuard / vacationGuardMessage read the same).
-- silvis_vacation_short_days below reads the same.
create or replace function public.silvis_call_eligible(p_entry jsonb, p_rules jsonb, p_day date) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
  select case
    when p_day is null then false
    when jsonb_typeof(p_entry -> 'activeFrom') = 'string' and (p_entry ->> 'activeFrom') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         and to_char(p_day, 'YYYY-MM-DD') < ((p_entry ->> 'activeFrom') collate "C") then false
    when jsonb_typeof(p_entry -> 'activeTo') = 'string' and (p_entry ->> 'activeTo') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         and to_char(p_day, 'YYYY-MM-DD') > ((p_entry ->> 'activeTo') collate "C") then false
    when jsonb_typeof(p_rules -> 'availableWindows') is distinct from 'array' then true
    when jsonb_array_length(p_rules -> 'availableWindows') = 0 then true
    else exists (select 1
                   from jsonb_array_elements(p_rules -> 'availableWindows') as w(x)
                  where jsonb_typeof(w.x) = 'object'
                    and jsonb_typeof(w.x -> 'start') = 'string' and (w.x ->> 'start') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    and jsonb_typeof(w.x -> 'end') = 'string' and (w.x ->> 'end') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    and ((w.x ->> 'start') collate "C") <= ((w.x ->> 'end') collate "C")
                    and to_char(p_day, 'YYYY-MM-DD') >= ((w.x ->> 'start') collate "C")
                    and to_char(p_day, 'YYYY-MM-DD') <= ((w.x ->> 'end') collate "C"))
  end
$$;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from public;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from anon;
revoke all on function public.silvis_call_eligible(jsonb, jsonb, date) from authenticated;
grant execute on function public.silvis_call_eligible(jsonb, jsonb, date) to service_role;
comment on function public.silvis_call_eligible(jsonb, jsonb, date) is 'Revision an (gap 5, Faraz 12/7): whether a roster entry takes call on p_day - inside its call dates (activeFrom / activeTo, ISO strings compared as text; anything else is no bound) and, when p_rules (its surgeonRules) holds a non-empty availableWindows array, inside one of its windows (start and end ISO, start <= end). The vacation guard and silvis_vacation_short_days count only those who take call that day; helpers.js vgOnCall reads the same. EXECUTE for the service role only.';

create or replace function public.time_off_vacation_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  blob        jsonb;
  min_around  int := 2;
  m           numeric;
  active      text[];
  o_start     date;
  o_end       date;
  ex_old      uuid;
  over_txt    text;
begin
  -- an edit that takes the person off no new day (same person, the range kept or narrowed, a note) is never checked
  if tg_op = 'UPDATE' then
    if new.person_id = old.person_id then
      if new.start_date >= old.start_date and new.end_date <= old.end_date then
        return new;
      end if;
      o_start := old.start_date;
      o_end := old.end_date;
    end if;
    ex_old := old.id;
  end if;
  -- one vacation write at a time: two concurrent entries cannot both pass the count (read-then-write)
  perform pg_advisory_xact_lock(hashtext('time_off:vacation_guard'));
  -- the scheduler may enter one anyway (the client asks him first); so may a session with no signed-in user (the SQL editor,
  -- the linked CLI, service_role - the scheduler's own tools)
  if auth.uid() is null or public.silvis_is_sched() then
    return new;
  end if;
  select c.data into blob from public.call_schedule_data c where c.id = 'main';
  -- the minimum: groupRules.vacations.minSurgeonsAround, a whole number 0-99; absent / junk -> 2 (helpers.js VACATION_GUARD_DEFAULTS)
  if jsonb_typeof(blob #> '{groupRules,vacations,minSurgeonsAround}') = 'number' then
    m := (blob #>> '{groupRules,vacations,minSurgeonsAround}')::numeric;
    if m = trunc(m) and m >= 0 and m <= 99 then
      min_around := m::int;
    end if;
  end if;
  -- the ACTIVE roster (active is not false, not an outside surgeon) in roster order; the East people and their ranges are
  -- silvis_derived_vacations()'s (Prompt 31 Part A, revision x)
  select coalesce(array_agg(x.id order by x.ord), '{}')
    into active
    from (select e.r->>'id' as id, e.ord
            from jsonb_array_elements(case when jsonb_typeof(blob->'roster') = 'array' then blob->'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
           where jsonb_typeof(e.r) = 'object' and coalesce(e.r->>'id', '') <> ''
             and coalesce(e.r->'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r->>'type', '') <> 'external') x;
  -- a person who is not an active roster surgeon changes nobody's count
  if not (new.person_id = any(active)) then
    return new;
  end if;
  -- per checked day: who of the active roster takes call that day (revision an: his call dates and, with on-site windows, his
  -- windows - silvis_call_eligible), who of them is off WITHOUT this row, then the days this row takes the person off on which
  -- he takes call and how many stay around; off = a time_off row (inline: earlier rows of a multi-row insert count) or a derived
  -- East vacation row (away / unreviewed, the merged range, a 'home' review only when it is exactly that range)
  with days as (
    select g::date as day
      from generate_series(new.start_date::timestamp, new.end_date::timestamp, interval '1 day') as g
     where o_start is null or g::date not between o_start and o_end
  ),
  east_off as materialized (
    select dv.person_id, dv.start_date, dv.end_date from public.silvis_derived_vacations() dv
  ),
  on_call as materialized (
    select d.day, e.r->>'id' as id
      from days d
      cross join jsonb_array_elements(case when jsonb_typeof(blob->'roster') = 'array' then blob->'roster' else '[]'::jsonb end) as e(r)
     where jsonb_typeof(e.r) = 'object' and coalesce(e.r->>'id', '') <> ''
       and coalesce(e.r->'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r->>'type', '') <> 'external'
       and public.silvis_call_eligible(e.r, blob #> array['surgeonRules', e.r->>'id'], d.day)
  ),
  off_before as (
    select c.day, c.id
      from on_call c
     where exists (select 1 from public.time_off t
                    where t.person_id = c.id and t.id <> new.id and t.id is distinct from ex_old
                      and c.day between t.start_date and t.end_date)
        or exists (select 1 from east_off eo
                    where eo.person_id = c.id and c.day between eo.start_date and eo.end_date)
  ),
  per_day as (
    select d.day,
           (select count(*) from on_call c where c.day = d.day)::int as total,
           (select count(*) from on_call c where c.day = d.day)::int - 1 - (select count(*) from off_before o where o.day = d.day)::int as around
      from days d
     where exists (select 1 from on_call c where c.day = d.day and c.id = new.person_id)
       and not exists (select 1 from off_before o where o.day = d.day and o.id = new.person_id)
  ),
  short_days as (
    select day, around, total from per_day where around < min_around
  ),
  runs as (
    select around, total, min(day) as s, max(day) as e, count(*) as n
      from (select day, around, total, day - (row_number() over (partition by around, total order by day))::int as grp from short_days) x
     group by around, total, grp
  ),
  by_count as (
    select around, total, min(s) as first_day,
           string_agg(case when n = 1 then to_char(s, 'FMMM/FMDD')
                           when n = 2 then to_char(s, 'FMMM/FMDD') || ', ' || to_char(e, 'FMMM/FMDD')
                           else to_char(s, 'FMMM/FMDD') || '-' || to_char(e, 'FMMM/FMDD') end, ', ' order by s) as txt
      from runs
     group by around, total
  )
  -- one total among the over days closes the list ("... only 1 of 4 surgeons"); different totals ride with their groups
  select case when count(distinct total) > 1
              then string_agg(txt || ' only ' || around || ' of ' || total, '; on ' order by first_day)
              else string_agg(txt || ' only ' || around, '; on ' order by first_day) || ' of ' || min(total) end
    into over_txt from by_count;
  if over_txt is not null then
    raise exception 'VACATION_TOO_FEW_AROUND: on % surgeons would be around (minimum %) - pick other dates or ask the scheduler',
      over_txt, min_around using errcode = 'VG001';
  end if;
  return new;
end $$;

drop trigger if exists time_off_vacation_guard_trg on public.time_off;
create trigger time_off_vacation_guard_trg
  before insert or update on public.time_off
  for each row execute function public.time_off_vacation_guard();
-- Revision ag (2026-12-06, sql/migrations/2026-12-06-trigger-functions-execute.sql): no RPC route for the API roles; the trigger
-- fires all the same (EXECUTE on a trigger function is checked when the trigger is created, not when it fires).
revoke execute on function public.time_off_vacation_guard() from public, anon, authenticated;

-- ---------- dated availability statements (Sarkar windows, Burchett lists, Philip weeks, Khan opt-ins…)
create table if not exists public.availability (
  id          uuid primary key default gen_random_uuid(),
  person_id   text not null,
  kind        text not null check (kind in ('available','unavailable','avoid','prefer','backup_only','no_backup')),
  role        text not null default 'any' check (role in ('any','primary','backup')),
  start_date  date not null,
  end_date    date not null,
  note        text,
  source      text,                        -- e.g. 'email 2026-09-17', 'setup', 'seed'
  created_by  text,
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists availability_person_idx on public.availability(person_id, start_date);
-- Idempotent imports key rows on person+kind+role+start+end+source (Prompt 5).
create unique index if not exists availability_stmt_uniq
  on public.availability(person_id, kind, role, start_date, end_date, coalesce(source, ''));

-- ---------- vacation and availability notes (revision ao, 2026-12-15; sql/migrations/2026-12-15-security-review.sql - applied
-- 2026-12-16 08:20Z): both tables are readable with the public key, so the database refuses a note carrying one of the page's
-- 19 personal words (index-source.html SU_NOTE_DENYLIST, importer.js IMP_NOTE_DENYLIST) from every writer - NOTE_PERSONAL.
-- Rows on file before it were not re-checked (none carried a listed word on 12/15).
create or replace function public.silvis_note_guard()
 returns trigger
 language plpgsql
 set search_path = ''
as $function$
declare
  hit text;
begin
  -- The page's denylist (index-source.html SU_NOTE_DENYLIST, importer.js IMP_NOTE_DENYLIST - the same 19 words); \m and \M are
  -- the word edges, ~* ignores case. Until revision ao only the page refused such a note.
  hit := substring(new.note from '(?i)\m(family|families|wife|husband|kid|kids|child|children|daughter|son|parents|in-laws|school|medical|maternity|hosts|hosting|illness|funeral)\M');
  if hit is not null then
    raise exception 'NOTE_PERSONAL: the note carries a personal word ("%") - keep it operational or leave it blank; this table is readable with the public key', hit
      using errcode = 'P0001';
  end if;
  return new;
end $function$;
comment on function public.silvis_note_guard() is
  'Revision ao (2026-12-15): refuses a time_off / availability note with one of the page''s 19 denylisted personal words (SU_NOTE_DENYLIST).';

drop trigger if exists time_off_note_guard on public.time_off;
create trigger time_off_note_guard before insert or update of note on public.time_off
  for each row execute function public.silvis_note_guard();
drop trigger if exists availability_note_guard on public.availability;
create trigger availability_note_guard before insert or update of note on public.availability
  for each row execute function public.silvis_note_guard();

-- ---------- East (Davenport) feed cache + manual overrides
create table if not exists public.east_feed (
  week_monday  date primary key,
  data         jsonb not null,             -- raw Davenport schedule_weeks.data for that week
  fetched_at   timestamptz not null default now()
);
create table if not exists public.east_overrides (
  day         date not null,
  person_id   text not null,
  busy        boolean not null,            -- true = treat as on East call; false = force free
  note        text,
  updated_by  text,
  updated_at  timestamptz not null default now(),
  primary key (day, person_id)
);
-- East FORECAST (scripts/east-forecast.js --sql), kept OUT of east_feed on purpose:
-- east_feed = published Davenport rows only. A forecast row is
--   { isForecast:true, runs, generatedAt, fakBusyProbabilityByDay:{date:p}, fierceWeekProbability }
-- and is read only through east-feed.js forecastFromFeedRows -> forecastToBusy;
-- every published-row deriver ignores data.isForecast rows as a second guard.
create table if not exists public.east_forecast (
  week_monday  date primary key,
  data         jsonb not null,
  generated_at timestamptz not null default now()
);

-- ---------- East vacation reviews (Prompt 15 part 2, 2026-09-23; sql/migrations/2026-09-23-east-vacation-reviews.sql)
-- One row per REVIEWED Davenport vacation range of a surgeon with an East code (the ranges
-- themselves live in the east_feed payload, data.vacations, and are never copied here): the
-- person's decision for that exact range - 'away' (also off at Silvis) or 'home' (available
-- at Silvis; no East call, no OR block). No row = unreviewed = treated like away by rules.js
-- (a derived vacation; never a time_off row). A range Davenport changes or removes no longer
-- matches its row (exact start/end), so the review resets and the app deletes the stale row.
-- "end" is a reserved word: quoted here, plain start/end over PostgREST ({ "start", "end" }
-- in JSON, ?start=eq.&end=eq. in the query string), the same shape as the feed payload.
-- Authenticated-read only (no anon policy): a decision says where a surgeon is on a given
-- day, so it stays off the anon-readable list like user_profiles. Writes: own rows or the
-- scheduler/admin. Dates only - never a note or a reason.
create table if not exists public.east_vacation_reviews (
  id          uuid primary key default gen_random_uuid(),
  person_id   text not null,
  "start"     date not null,
  "end"       date not null,
  decision    text not null check (decision in ('away', 'home')),
  decided_at  timestamptz not null default now(),
  decided_by  text,
  check ("end" >= "start"),
  unique (person_id, "start", "end")
);
create index if not exists east_vacation_reviews_person_idx on public.east_vacation_reviews(person_id, "start");

-- ---------- East vacations, derived (Prompt 31 Part A, revision x; sql/migrations/2026-10-14-east-vacations.sql - report-first; applied 2026-10-19 22:53:18Z)
-- The ONE SQL reading of the cached East vacation ranges (Faraz 10/14, decision (a)): silvis_east_people() - the East people of the blob,
-- silvis_east_ranges() - their cached ranges merged (east-feed.js eastVacations + eastMergeRanges) with the exact-match review state (both
-- internal: EXECUTE for the service role only), silvis_derived_vacations() - the away / unreviewed ranges as (person_id, start_date, end_date)
-- for every signed-in role and the vacation guard above (security definer; never anon), east_vacation_reset_stale(p_from) - the ONE review
-- reset of both feed refreshes (the scheduler or a no-user session: EV001 / EV002; one eastvac.review audit row per deleted row),
-- silvis_vacation_short_days(p_from, p_to) - the ONE SQL definition of the days under the vacation minimum by the guard's reading (time_off
-- rows plus the derived rows; the service role only - the server refresh's east.refresh audit and sql/probes/vacation-short-days.sql read it;
-- critic A12). Kept after east_feed, the reviews and time_off: a sql body is validated when it is created.
-- Revision aa (2026-10-21, sql/migrations/2026-10-21-east-reset-backstop.sql - report-first; applied 2026-10-22 04:50:53Z) re-creates the reset below
-- with its backstop: an East person whose reviews end on or after p_from but whom the cache holds no merged range of ending then keeps
-- them all, with one eastvac.reset.kept audit row (behind the callers' silent-empty guard, critic A7); everyone else is reset as before.
create or replace function public.silvis_east_people() returns table (person_id text, code text, name text, ord bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select e.r ->> 'id', upper(e.r ->> 'code'), coalesce(nullif(btrim(e.r ->> 'name'), ''), e.r ->> 'id'), e.ord
    from public.call_schedule_data c
    cross join lateral jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
   where c.id = 'main'
     and jsonb_typeof(e.r) = 'object' and coalesce(e.r ->> 'id', '') <> ''
     and coalesce(e.r -> 'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r ->> 'type', '') <> 'external'
     and coalesce(e.r ->> 'code', '') <> ''
     and (c.data #> array['surgeonRules', e.r ->> 'id', 'eastFeed', 'enabled']) = 'true'::jsonb
     and ((c.data #> array['surgeonRules', e.r ->> 'id', 'eastFeed', 'eastBlocksPrimary']) = 'true'::jsonb
       or (c.data #> array['surgeonRules', e.r ->> 'id', 'eastFeed', 'eastBlocksBackup']) = 'true'::jsonb)
   order by e.ord;
$$;
revoke all on function public.silvis_east_people() from public;
revoke all on function public.silvis_east_people() from anon;
revoke all on function public.silvis_east_people() from authenticated;
grant execute on function public.silvis_east_people() to service_role;
comment on function public.silvis_east_people() is 'Prompt 31 Part A (revision x): the East people of the blob - an active roster surgeon with a code whose eastFeed is enabled and blocks a role (the app''s eastVacationPerson, strict JSON true). Internal: EXECUTE for the service role only; the definer functions call it.';

create or replace function public.silvis_east_ranges() returns table (person_id text, code text, start_date date, end_date date, state text)
language sql stable security invoker set search_path = public, pg_temp as $$
  with entries as (
    select p.person_id, p.code, p.ord, v.r ->> 'start' as s, v.r ->> 'end' as e
      from public.silvis_east_people() p
      cross join public.east_feed f
      cross join lateral jsonb_array_elements(case when jsonb_typeof(f.data -> 'vacations') = 'array' then f.data -> 'vacations' else '[]'::jsonb end) as v(r)
     where (f.data -> 'isForecast') is distinct from 'true'::jsonb
       and jsonb_typeof(v.r) = 'object'
       and upper(coalesce(v.r ->> 'code', '')) = p.code
  ),
  dated as (
    select x.person_id, x.code, x.ord,
           case when coalesce(x.s, '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' and substr(x.s, 1, 4) <> '0000'
                then case when substr(x.s, 9, 2)::int <= extract(day from (substr(x.s, 1, 7) || '-01')::date + interval '1 month - 1 day')::int
                          then x.s::date end end as sd,
           case when coalesce(x.e, '') ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' and substr(x.e, 1, 4) <> '0000'
                then case when substr(x.e, 9, 2)::int <= extract(day from (substr(x.e, 1, 7) || '-01')::date + interval '1 month - 1 day')::int
                          then x.e::date end end as ed
      from entries x
  ),
  valid as (
    select d.person_id, d.code, d.ord, d.sd, d.ed from dated d where d.sd is not null and d.ed is not null and d.sd <= d.ed
  ),
  marked as (
    select g.person_id, g.code, g.ord, g.sd, g.ed,
           case when max(g.ed) over (partition by g.person_id order by g.sd, g.ed rows between unbounded preceding and 1 preceding) >= g.sd - 1
                then 0 else 1 end as brk
      from valid g
  ),
  islands as (
    select k.person_id, k.code, k.ord, k.sd, k.ed,
           sum(k.brk) over (partition by k.person_id order by k.sd, k.ed rows between unbounded preceding and current row) as isl
      from marked k
  ),
  merged as (
    select i.person_id, min(i.code) as code, min(i.ord) as ord, min(i.sd) as start_date, max(i.ed) as end_date
      from islands i
     group by i.person_id, i.isl
  )
  select m.person_id, m.code, m.start_date, m.end_date,
         case w.decision when 'away' then 'away' when 'home' then 'home' else 'unreviewed' end
    from merged m
    left join public.east_vacation_reviews w on w.person_id = m.person_id and w."start" = m.start_date and w."end" = m.end_date
   order by m.ord, m.start_date;
$$;
revoke all on function public.silvis_east_ranges() from public;
revoke all on function public.silvis_east_ranges() from anon;
revoke all on function public.silvis_east_ranges() from authenticated;
grant execute on function public.silvis_east_ranges() to service_role;
comment on function public.silvis_east_ranges() is 'Prompt 31 Part A (revision x): the ONE SQL port of east-feed.js eastVacations + eastMergeRanges and helpers.js reviewStateFor - per East person the cached vacation ranges merged (overlapping or touching), each with its exact-match review state (away / home / unreviewed). Internal: EXECUTE for the service role only; read through silvis_derived_vacations and east_vacation_reset_stale.';

create or replace function public.silvis_derived_vacations() returns table (person_id text, start_date date, end_date date)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.person_id, r.start_date, r.end_date
    from public.silvis_east_ranges() r
   where r.state <> 'home'
   order by r.person_id, r.start_date;
$$;
revoke all on function public.silvis_derived_vacations() from public;
revoke all on function public.silvis_derived_vacations() from anon;
grant execute on function public.silvis_derived_vacations() to authenticated;
grant execute on function public.silvis_derived_vacations() to service_role;
comment on function public.silvis_derived_vacations() is 'Prompt 31 Part A (revision x): the derived vacation rows every signed-in role sees beside time_off - (person_id, start_date, end_date), dates only, no state and no source column. Security definer, stable (GET or POST); EXECUTE for authenticated / service_role, never anon. The vacation guard reads the same rows.';

create or replace function public.east_vacation_reset_stale(p_from date) returns table (person_id text, start_date date, end_date date, decision text, reason text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me       uuid := auth.uid();
  v_role   text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  v_actor  text;
  v_name   text;
  v_held   text[];
  k        record;
  x        record;
  n        int;
begin
  if me is null then
    if v_role in ('anon', 'authenticated') then
      raise exception 'EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)' using errcode = 'EV001';
    end if;
    v_actor := 'cron';
    v_name := case when v_role = 'service_role' then 'east-feed-refresh (cron)' else 'no signed-in user (SQL)' end;
  elsif not public.silvis_is_sched() then
    raise exception 'EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)' using errcode = 'EV001';
  else
    v_actor := coalesce(public.silvis_person_id(), me::text);
    v_name := coalesce((select nullif(btrim(u.display_name), '') from public.user_profiles u where u.id = me),
                       (select r ->> 'name' from public.call_schedule_data c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) r
                         where c.id = 'main' and r ->> 'id' = public.silvis_person_id() limit 1),
                       'Unknown');
  end if;
  if p_from is null then
    raise exception 'EAST_RESET_BAD_FROM: give the first day whose reviews may be reset (nothing was deleted)' using errcode = 'EV002';
  end if;
  -- one reset at a time (the in-app refresh and the server refresh may meet)
  perform pg_advisory_xact_lock(hashtext('east_vacation_reviews:reset'));
  -- revision aa (the backstop behind the callers' silent-empty guard, critic A7): the East people the cache holds a merged range of
  -- ending on or after p_from, read ONCE - both loops below decide by it, so a person is either kept or reset, never both
  select coalesce(array_agg(distinct r.person_id), '{}'::text[]) into v_held
    from public.silvis_east_ranges() r
   where r.end_date >= p_from;
  -- a person with reviews ending on or after p_from but NO such range keeps every one of them: a blocked or emptied read looks
  -- exactly like "every range removed" - nothing of his is deleted or returned, and ONE eastvac.reset.kept audit row says so
  for k in
    select q.pid, q.pname, count(*)::int as kept,
           jsonb_agg(jsonb_build_object('start', w."start", 'end', w."end", 'decision', w.decision) order by w."start", w."end") as reviews
      from public.east_vacation_reviews w
      join (select p.person_id as pid, p.name as pname, p.ord from public.silvis_east_people() p) q on q.pid = w.person_id
     where w."end" >= p_from
       and w.person_id <> all (v_held)
     group by q.pid, q.pname, q.ord
     order by q.ord
  loop
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (v_actor, v_name, 'eastvac.reset.kept',
            jsonb_build_object('summary', 'East vacation reviews of ' || k.pname || ' kept: the cache holds no East vacation of his ending on or after ' || to_char(p_from, 'YYYY-MM-DD') || ', so his ' || k.kept || ' review(s) ending then were not reset (a blocked or emptied Davenport read looks the same)',
                               'person_id', k.pid, 'from', p_from, 'kept', k.kept, 'reviews', k.reviews));
  end loop;
  for x in
    with cur as materialized (
      select r.person_id as pid, r.start_date as s, r.end_date as e from public.silvis_east_ranges() r
    ),
    ppl as materialized (
      select p.person_id as pid, p.name as pname, p.ord from public.silvis_east_people() p
    )
    select w.id as rid, w.person_id as pid, w."start" as s, w."end" as e, w.decision as dec, q.pname,
           case when exists (select 1 from cur c where c.pid = w.person_id and c.s <= w."end" and c.e >= w."start")
                then 'changed' else 'removed' end as why
      from public.east_vacation_reviews w
      join ppl q on q.pid = w.person_id
     where w."end" >= p_from
       and w.person_id = any (v_held)
       and not exists (select 1 from cur c where c.pid = w.person_id and c.s = w."start" and c.e = w."end")
     order by q.ord, w."start", w."end"
  loop
    delete from public.east_vacation_reviews d where d.id = x.rid;
    get diagnostics n = row_count;
    continue when n = 0;
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (v_actor, v_name, 'eastvac.review',
            jsonb_build_object('summary', 'East vacation ' || to_char(x.s, 'YYYY-MM-DD') || '..' || to_char(x.e, 'YYYY-MM-DD') || ' ' || x.pname || ': reset (' || x.why || ')',
                               'person_id', x.pid, 'start', x.s, 'end', x.e, 'decision', 'reset', 'reason', x.why, 'removed', 1, 'was', x.dec));
    person_id := x.pid;
    start_date := x.s;
    end_date := x.e;
    decision := x.dec;
    reason := x.why;
    return next;
  end loop;
end $$;
revoke all on function public.east_vacation_reset_stale(date) from public;
revoke all on function public.east_vacation_reset_stale(date) from anon;
grant execute on function public.east_vacation_reset_stale(date) to authenticated;
grant execute on function public.east_vacation_reset_stale(date) to service_role;
comment on function public.east_vacation_reset_stale(date) is 'Prompt 31 Part A (revision x) with revision aa''s backstop: the ONE review reset both feed refreshes run - deletes every review row of an East person ending on or after p_from whose exact range is no longer a merged cached range (changed / removed), one eastvac.review audit row each, and returns them; but an East person the cache holds NO merged range of ending on or after p_from keeps every review (none deleted or returned) and gets ONE eastvac.reset.kept audit row - a blocked or emptied read looks the same (defence in depth behind the callers'' silent-empty guard, critic A7). The scheduler or a no-user session (the service role) only: EV001; EV002 without p_from. Volatile (POST only); never anon.';

create or replace function public.silvis_vacation_short_days(p_from date, p_to date) returns table (day date, around int, active int, minimum int, off_ids text[], derived_only_ids text[])
language sql stable security invoker set search_path = public, pg_temp as $$
  with blob as (
    select c.data from public.call_schedule_data c where c.id = 'main'
  ),
  min_n as (
    select coalesce((select case when jsonb_typeof(b.data #> '{groupRules,vacations,minSurgeonsAround}') = 'number'
                                 then case when (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric between 0 and 99
                                            and (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric = trunc((b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric)
                                           then (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric::int end end
                       from blob b), 2) as n
  ),
  roster as (
    select e.r ->> 'id' as id, e.ord, e.r as entry, b.data #> array['surgeonRules', e.r ->> 'id'] as rules
      from blob b
      cross join lateral jsonb_array_elements(case when jsonb_typeof(b.data -> 'roster') = 'array' then b.data -> 'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
     where jsonb_typeof(e.r) = 'object' and coalesce(e.r ->> 'id', '') <> ''
       and coalesce(e.r -> 'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r ->> 'type', '') <> 'external'
  ),
  sources as (
    select t.person_id as id, t.start_date as s, t.end_date as e, false as derived from public.time_off t
    union all
    select dv.person_id, dv.start_date, dv.end_date, true from public.silvis_derived_vacations() dv
  ),
  off_days as (
    select g::date as d, x.id, x.derived
      from sources x
      cross join lateral generate_series(greatest(x.s, coalesce(p_from, '-infinity'::date))::timestamp,
                                         least(x.e, coalesce(p_to, 'infinity'::date))::timestamp, interval '1 day') as g
     where x.id in (select a.id from roster a)
  ),
  off_people as (
    select o.d, o.id, bool_and(o.derived) as derived_only, (select min(a.ord) from roster a where a.id = o.id) as ord
      from off_days o
     where exists (select 1 from roster a where a.id = o.id and public.silvis_call_eligible(a.entry, a.rules, o.d))
     group by o.d, o.id
  ),
  on_call_n as (
    select x.d, (select count(*)::int from roster a where public.silvis_call_eligible(a.entry, a.rules, x.d)) as n
      from (select distinct p.d from off_people p) x
  )
  select p.d, t.n - count(*)::int, t.n, (select n from min_n),
         array_agg(p.id order by p.ord, p.id),
         coalesce(array_agg(p.id order by p.ord, p.id) filter (where p.derived_only), '{}'::text[])
    from off_people p
    join on_call_n t on t.d = p.d
   group by p.d, t.n
  having t.n - count(*)::int < (select n from min_n)
   order by p.d;
$$;
revoke all on function public.silvis_vacation_short_days(date, date) from public;
revoke all on function public.silvis_vacation_short_days(date, date) from anon;
revoke all on function public.silvis_vacation_short_days(date, date) from authenticated;
grant execute on function public.silvis_vacation_short_days(date, date) to service_role;
comment on function public.silvis_vacation_short_days(date, date) is 'Prompt 31 Part A (revision x): the ONE SQL definition of the days under the vacation minimum (critic A12) - by the guard''s reading (the active roster surgeons who take call that day - since revision an, gap 5, 12/7: silvis_call_eligible, their call dates and on-site windows; groupRules.vacations.minSurgeonsAround; off = a time_off row or a silvis_derived_vacations row), one row per day in [p_from, p_to] (a null bound is open) with someone on call off and fewer than the minimum around; active = the day''s own total. The server refresh''s east.refresh audit and sql/probes/vacation-short-days.sql read it. EXECUTE for the service role only.';

-- ---------- trades (there is NO vacation_requests table — vacations need no approval)
create table if not exists public.shift_trade_requests (
  id                uuid primary key default gen_random_uuid(),
  from_surgeon_id   text not null,
  from_surgeon_name text,
  to_surgeon_id     text not null,
  to_surgeon_name   text,
  day               date not null,
  role              text not null check (role in ('primary','backup')),
  return_day        date,
  return_role       text check (return_role in ('primary','backup')),
  status            text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','applied')),
  submitted_at      timestamptz not null default now(),
  decided_at        timestamptz,
  detail            text
);
create index if not exists trade_status_idx on public.shift_trade_requests(status, submitted_at desc);
create index if not exists trade_day_idx    on public.shift_trade_requests(day);
-- 2026-09-24 (Prompt 19 give a day, sql/migrations/2026-09-24-give-kind.sql): what the row is. 'trade' = day for day (a member's
-- trade carries its return shift - enforced by trade_insert_guard since the follow-up
-- sql/migrations/2026-09-25-member-trade-return-leg.sql, revision p, applied 2026-09-27; the scheduler may still record a one-way 'trade', as before); 'give' = a
-- member offers one of his days (or each day of a unit, one row per day) to a named colleague and nothing comes back - never a
-- return leg, for any caller (the check below; trade_insert_guard raises the readable sentence first). Existing rows read 'trade'.
-- A give is accepted / declined / cancelled / applied exactly like a trade (apply_trade: a party or the scheduler; return_day null
-- is its one-way path). kind is a leg: immutable for a non-scheduler after insert (trade_update_guard, TRADE_IMMUTABLE).
alter table public.shift_trade_requests add column if not exists kind text not null default 'trade';
alter table public.shift_trade_requests drop constraint if exists shift_trade_requests_kind_check;
alter table public.shift_trade_requests add constraint shift_trade_requests_kind_check check (kind in ('trade','give'));
alter table public.shift_trade_requests drop constraint if exists shift_trade_requests_give_one_way;
alter table public.shift_trade_requests add constraint shift_trade_requests_give_one_way check (kind = 'trade' or (return_day is null and return_role is null));
comment on column public.shift_trade_requests.kind is '''trade'' (day for day; the default) | ''give'' (one-way, no return leg - Prompt 19, Faraz 2026-09-24)';
-- 2026-10-18 (revision y, sql/migrations/2026-10-18-trade-offer.sql): the consent stamps - who agreed, recorded on the row, so apply_trade
-- writes a receiver's offer only for a receiver who agreed himself, whoever applies the trade (a locked slot moved only when the scheduler
-- applied, until revision ab). Written ONLY by the triggers (trade_insert_guard / trade_update_guard overwrite whatever a client sends); null on every row
-- from before revision y: such a trade accepted before it writes no offer, and one proposed before it and accepted after it writes the
-- leg-1 receiver's only (his acceptance is stamped; the proposer's agreement never was). Values: a roster id, or 'scheduler' (the
-- scheduler, an admin or a server session). Re-applying revision y after a rollback is its own report-first step: null the stamps of
-- the rows not yet applied first (no trigger overwrote a client's value in between).
alter table public.shift_trade_requests add column if not exists proposed_by text;
alter table public.shift_trade_requests add column if not exists accepted_by text;
comment on column public.shift_trade_requests.proposed_by is 'revision y: the from surgeon''s own roster id when he inserted the row himself, else ''scheduler'' (trade_insert_guard; never from the client)';
comment on column public.shift_trade_requests.accepted_by is 'revision y: the to surgeon''s own roster id when he accepted himself, else ''scheduler''; null until the row is first accepted (trade_update_guard / trade_insert_guard; never from the client)';

-- Non-schedulers may only move a PENDING trade's status: the counter-party to accepted/declined,
-- the proposer to cancelled. Legs (who/day/role/return) are immutable except for the scheduler.
-- 2026-09-23 (audit RLS-6): the counter-party may not ACCEPT a trade whose day or return day is
-- already past in Central time (strict <: today's 07:00 shift stays tradeable) - TRADE_PAST, the
-- same sentence apply_trade() raises; declining or cancelling a stale trade stays open to them.
-- 2026-09-24 (Prompt 19 give a day, sql/migrations/2026-09-24-give-kind.sql): kind ('trade' | 'give') joins the legs - a
-- non-scheduler may not change it on any row, his own included (TRADE_IMMUTABLE); on a row he is no party to, policy
-- trade_update filters the UPDATE out first (0 rows). The status transitions below are unchanged.
-- 2026-10-18 y (sql/migrations/2026-10-18-trade-offer.sql): the consent stamps (proposed_by / accepted_by, above) are written at the
-- top, before the scheduler's return, for every caller; the body below them is revision n's (give-kind), byte for byte.
-- 2026-12-15 ao (sql/migrations/2026-12-15-security-review.sql - applied 2026-12-16 08:20Z): for a member (not the scheduler)
-- the trade's names, detail and submitted_at stay as they were on every update - a client's value is overwritten, like the
-- consent stamps; the rest is revision y's body, byte for byte. Mirrored from the migration as applied (its $function$ quoting
-- and its set search_path = '' clause).
create or replace function public.trade_update_guard()
 returns trigger
 language plpgsql
 set search_path = ''
as $function$
declare
  me      text := public.silvis_person_id();
  today_c date := (now() at time zone 'America/Chicago')::date;
begin
  -- (2026-10-18, revision y) the consent stamps are this trigger's alone, for EVERY caller (a client's value is overwritten), and
  -- run before the scheduler's return: moving into accepted stamps accepted_by - the to surgeon's own id when he accepts himself,
  -- else 'scheduler'; a change of the legs (the scheduler only - a member is refused below) re-stamps both, as the insert guard
  -- does, since an agreement to the old legs is not one to the new; every other update keeps both as they were.
  if new.from_surgeon_id is distinct from old.from_surgeon_id or new.to_surgeon_id is distinct from old.to_surgeon_id
     or new.day is distinct from old.day or new.role is distinct from old.role
     or new.return_day is distinct from old.return_day or new.return_role is distinct from old.return_role then
    new.proposed_by := case when me is not null and me = new.from_surgeon_id then me else 'scheduler' end;
    new.accepted_by := case when new.status = 'accepted' then (case when me is not null and me = new.to_surgeon_id then me else 'scheduler' end) end;
  elsif new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.proposed_by := old.proposed_by;
    new.accepted_by := case when me is not null and me = new.to_surgeon_id then me else 'scheduler' end;
  else
    new.proposed_by := old.proposed_by;
    new.accepted_by := old.accepted_by;
  end if;
  if public.silvis_is_sched() then return new; end if;
  -- (2026-12-15, revision ao) a member's update keeps the trade's words as they were: the names (the insert guard's, from the
  -- roster), the detail and when it was submitted - a client's value is overwritten, like the consent stamps above
  new.from_surgeon_name := old.from_surgeon_name;
  new.to_surgeon_name   := old.to_surgeon_name;
  new.detail            := old.detail;
  new.submitted_at      := old.submitted_at;
  if new.from_surgeon_id <> old.from_surgeon_id or new.to_surgeon_id <> old.to_surgeon_id
     or new.day <> old.day or new.role <> old.role
     or new.return_day is distinct from old.return_day or new.return_role is distinct from old.return_role
     or new.kind is distinct from old.kind then
    raise exception 'TRADE_IMMUTABLE: only the scheduler may change the legs of a trade' using errcode = 'P0001';
  end if;
  if current_setting('silvis.apply_trade', true) = '1' and old.status = 'accepted' and new.status = 'applied' then
    return new;   -- set only inside public.apply_trade()
  end if;
  if old.status <> 'pending' then
    raise exception 'TRADE_NOT_PENDING: this trade is already %', old.status using errcode = 'P0001';
  end if;
  if me = old.to_surgeon_id and new.status in ('accepted', 'declined') then
    if new.status = 'accepted' and (old.day < today_c or (old.return_day is not null and old.return_day < today_c)) then
      raise exception 'TRADE_PAST: % is before today (%) in Central time; past days are changed by the scheduler only',
        case when old.day < today_c then old.day else old.return_day end, today_c using errcode = 'P0001';
    end if;
    return new;
  end if;
  if me = old.from_surgeon_id and new.status = 'cancelled' then return new; end if;
  raise exception 'TRADE_FORBIDDEN: % may not set status % on this trade', coalesce(me, 'anon'), new.status using errcode = 'P0001';
end $function$;
drop trigger if exists trade_update_guard_trg on public.shift_trade_requests;
create trigger trade_update_guard_trg
  before update on public.shift_trade_requests
  for each row execute function public.trade_update_guard();
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.trade_update_guard() set search_path = '';

-- ---------- trade INSERT guard (2026-09-22, Prompt 12 D.1)
-- Runs BEFORE INSERT for every caller. Non-schedulers cannot choose the lifecycle fields:
-- the row lands as 'pending', from the caller's own roster id, stamped now, undecided. A
-- scheduler (or a server-side role: the CLI's postgres, service_role) may record a trade
-- as given, e.g. an already-accepted trade agreed by phone. A trade always needs two
-- different surgeons. The trigger fires before RLS's WITH CHECK, so the normalised row is
-- what trade_insert (from_surgeon_id = silvis_person_id() or scheduler) evaluates.
-- The server-side bypass (auth.uid() is null AND current_user in postgres / supabase_admin /
-- service_role) is a standing exception: PostgREST always runs as anon/authenticated, so no client
-- path reaches it, but any future SECURITY DEFINER function owned by postgres that inserts a trade
-- row would inherit it silently. Keep trade inserts out of security-definer code (or re-check
-- silvis_is_sched() there). test/schema.test.js pins the exact role list.
-- 2026-09-24 (Prompt 16 B6, review 9/23 section 3): from_surgeon_name / to_surgeon_name are written from the roster
-- (call_schedule_data 'main' -> roster[] -> name by id) for EVERY insert, after the id normalisation, instead of storing
-- the client's strings; an unknown id or a missing roster reads as the id (display data, never a refusal).
-- 2026-09-24 (Prompt 19 give a day, sql/migrations/2026-09-24-give-kind.sql): a member (neither scheduler nor server) may insert
-- a 'give' - one of his days to a named colleague, NO return day and NO return role; a 'give' with a return leg is refused for
-- every caller (TRADE_INELIGIBLE: a give is one-way ...). The scheduler / server may still insert a one-way 'trade' (unchanged) and may insert a 'give' - it
-- means the same one-way move, labelled as a give. from := me, the same-surgeon refusal and the roster names are unchanged: a
-- member's give on a day he does not hold lands from HIM and apply_trade refuses it later (TRADE_STALE).
-- 2026-09-25 p (Prompt 19 follow-up, sql/migrations/2026-09-25-member-trade-return-leg.sql, applied 2026-09-27 00:43:01Z): inside the member
-- branch, right after the normalisation, a member's 'trade' without return_day AND return_role is refused (TRADE_INELIGIBLE: a trade needs a
-- return shift ...), a half leg too. Split out of the give-kind file and held back until every installed app ran the Prompt 19 client (old
-- builds sent a whole unit's tail rows as one-way 'trade' rows); the body below is the follow-up's (S1's), byte for byte.
-- 2026-10-18 y (sql/migrations/2026-10-18-trade-offer.sql): plus the two consent-stamp lines after the same-surgeon refusal, for every
-- caller - the rest of the body is revision p's (the follow-up's), byte for byte.
create or replace function public.trade_insert_guard() returns trigger
language plpgsql as $$
declare
  me     text    := public.silvis_person_id();
  server boolean := auth.uid() is null and current_user in ('postgres', 'supabase_admin', 'service_role');
  roster jsonb;
begin
  if not (public.silvis_is_sched() or server) then
    if me is null then
      raise exception 'TRADE_FORBIDDEN: your account is not linked to a roster entry' using errcode = 'P0001';
    end if;
    new.from_surgeon_id := me;
    new.status          := 'pending';
    new.submitted_at    := now();
    new.decided_at      := null;
    -- (2026-09-24, Prompt 19) a member's 'trade' carries its return shift (return_day AND return_role); a one-way row from a
    -- member is a 'give'. kind null reads as a trade here (the not-null constraint refuses it after the trigger anyway).
    if new.kind is distinct from 'give' and (new.return_day is null or new.return_role is null) then
      raise exception 'TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead' using errcode = 'P0001';
    end if;
  end if;
  -- (2026-09-24, Prompt 19) a give is one-way for EVERY caller, the scheduler and the server-side roles included
  if new.kind = 'give' and (new.return_day is not null or new.return_role is not null) then
    raise exception 'TRADE_INELIGIBLE: a give is one-way - it carries no return shift' using errcode = 'P0001';
  end if;
  if new.from_surgeon_id = new.to_surgeon_id then
    raise exception 'TRADE_INELIGIBLE: a trade needs two different surgeons' using errcode = 'P0001';
  end if;
  -- (2026-10-18, revision y) the consent stamps, for EVERY caller (a client's value is overwritten), once from_surgeon_id is
  -- final: proposed_by is the from surgeon's own id when he inserts the row himself, else 'scheduler'; a row inserted already
  -- accepted (the scheduler or a server session - a member's lands pending) is stamped accepted_by the same way from the to
  -- surgeon; any other row starts with accepted_by null. apply_trade reads them to decide whose offer row a trade writes.
  new.proposed_by := case when me is not null and me = new.from_surgeon_id then me else 'scheduler' end;
  new.accepted_by := case when new.status = 'accepted' then (case when me is not null and me = new.to_surgeon_id then me else 'scheduler' end) end;
  -- (2026-09-24, Prompt 16 B6) the display names come from the roster, never from the client: call_schedule_data 'main'
  -- -> roster[] -> name (last name) by id, looked up AFTER from_surgeon_id is final. An id the roster does not know, or a
  -- missing / malformed roster, reads as the id itself - a name is display data, never a reason to refuse the insert.
  select d.data -> 'roster' into roster from public.call_schedule_data d where d.id = 'main';
  if roster is null or jsonb_typeof(roster) <> 'array' then roster := '[]'::jsonb; end if;
  new.from_surgeon_name := coalesce(nullif((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = new.from_surgeon_id limit 1), ''), new.from_surgeon_id);
  new.to_surgeon_name   := coalesce(nullif((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = new.to_surgeon_id limit 1), ''), new.to_surgeon_id);
  return new;
end $$;
drop trigger if exists trade_insert_guard_trg on public.shift_trade_requests;
create trigger trade_insert_guard_trg
  before insert on public.shift_trade_requests
  for each row execute function public.trade_insert_guard();
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.trade_insert_guard() set search_path = '';

-- Apply an ACCEPTED trade atomically. Members cannot write schedule_days (scheduler-only RLS), so the
-- swap runs here as security definer with explicit checks: caller must be a party or the scheduler;
-- the trade must be 'accepted'; each leg must still be held by the expected surgeon (stale -> error);
-- both days get version+1 and source 'trade'; the trade becomes 'applied'; an audit row is written.
-- The distinct-roles check constraint still applies (a swap that would double-book a day fails loudly).
-- 2026-09-22 (Prompt 12 D.2): before ANY write, each leg's RECEIVER (leg 1 = to_surgeon_id, return
-- leg = from_surgeon_id) is checked, in this order, and TRADE_INELIGIBLE is raised with a plain reason:
--   (a) the roster in call_schedule_data 'main' is present (fail closed) and the receiver is an
--       ACTIVE roster entry (pool or external - any active entry counts; like the client, an entry
--       with no `active` key is active: coalesce(active, 'true') <> 'false');
--   (b) the leg's day is not inside a time_off range of the receiver (and, for a PRIMARY leg, is not
--       the day before one: the 07:00 shift end falls on the vacation day, the same rule the
--       time_off trigger enforces from the other side). Like that trigger, the SQL side hardcodes
--       PRIMARY here; the client reads groupRules.dayBeforeRules.trailingEdgeRoles (default primary);
--   (c) the leg's role is not locked on that day unless the caller is the scheduler; the transfer
--       clears the transferred role's lock flag (a traded slot is no longer the locked import);
--   (d) the receiver does not already hold the OTHER role that day. Evaluated per leg against the
--       pre-swap row, so a same-day role SWAP (A's primary for B's backup on one day) is refused as
--       'already holds' - before this change the same case tripped schedule_days_distinct_roles and
--       the client refuses it too; it is not a supported trade shape.
-- The app shows these messages verbatim, so they read as sentences.
-- 2026-09-23 (audit RLS-6): right after the 'accepted' check and before the first row lock, a caller
-- who is not the scheduler is refused with TRADE_PAST when the day or the return day is before today
-- in America/Chicago (strict <, like claim_open_slot's CL003) - past days are the scheduler's to change.
-- 2026-09-24 (Prompt 16 B6, review 9/23 section 3): right after the TRADE_PAST refusal and BEFORE the day rows are
-- locked, the function takes `lock table public.time_off in share mode`. The race it closes: a vacation of a receiver
-- inserted or edited onto the day while the trade is applied - the time_off BEFORE trigger reads schedule_days without
-- locking, so under read committed both checks could pass (write skew). Every time_off writer holds ROW EXCLUSIVE on
-- the relation from statement start (before its trigger runs), and ROW EXCLUSIVE conflicts with SHARE: the vacation
-- write waits for this transaction and its trigger then sees the swap (ON_CALL_CONFLICT); in the other order this
-- function waits for the vacation and check (b), a fresh snapshot per statement, sees the new or moved range. A
-- row-level FOR SHARE would miss a row inserted concurrently (no predicate locks under read committed); the table lock
-- covers both sides. No cycle: a time_off writer never waits on a trade row or a day row (its trigger only READS
-- schedule_days; no function in this schema writes time_off), this function takes the time_off lock before any day
-- row, SHARE is not self-conflicting (concurrent applies do not serialise) and every reader holds ACCESS SHARE. The
-- lock runs as the table owner (security definer) and is held for the rest of the RPC's transaction - milliseconds.
-- Lock order: trade row (update) -> time_off table (share) -> day rows (update).
-- 2026-09-24 (Prompt 16 follow-up 5b, sql/migrations/2026-09-24-trade-audit-names.sql): the audit row names its actor and carries a
-- one-line summary. actor_name = the caller's user_profiles.display_name, else the roster name for the caller's roster id, else the
-- id (the Activity log showed "?"); detail.summary = "Trade applied: <to> takes <Role> <Dy Mon D> (from <from>, one-way)" for a
-- one-way trade, "Trade applied: <to> takes <Role> <Dy Mon D> (from <from>; <from> takes <Role> <Dy Mon D> in return)" for a
-- two-way one - the client's trade.accept wording family, rendered where the log showed the raw action. Both surgeon names are
-- the roster's by id (to_name / fr_name), never the stored from_surgeon_name / to_surgeon_name (a status PATCH may rewrite
-- those). Every other key of the detail object, the writes, the checks and the locks are as before.
-- 2026-10-18 y (sql/migrations/2026-10-18-trade-offer.sql, report-first; Faraz 10/18 - D1 claim parity, D2 submitted receivers only,
-- D3 the consent stamps): after the schedule_days writes and before the status flip, the function writes the receiver's call_offers
-- row for each leg he agreed to himself (see the comment above the loop) - a trade is an offer made on the spot, as a claim is, so a
-- submitted receiver's traded day no longer reads "not offered" (his My schedule tag, the day editor, Generate's fixedViolations).
-- The trade.apply audit detail gains two booleans, offer (leg 1 wrote or merged a row) and return_offer (the return leg did). Every
-- check, refusal, lock and write before the loop is revision m's, byte for byte; the loop adds save_offers' per-person advisory
-- lock for every leg that reaches the period read (after the day rows, in person order - review 10/18).
-- 2026-10-25 ab (sql/migrations/2026-10-25-locked-trade.sql, report-first; applied 2026-10-26 03:50:31Z; Faraz 10/25, "all locks, holidays included"):
-- check (c) above is gone - a locked slot moves like any other once the trade is accepted, whichever party applies (the receiver's
-- Accept in the app, or Retry apply by either party), as it did when the scheduler applied it; the transfer still clears the moved
-- role's lock flag and the other role's lock stays. The party test is NULL-safe: a signed-in caller with no roster link (the office,
-- a viewer, a follower, an APP) is refused TRADE_FORBIDDEN - the old test was NULL for him and let him apply any accepted trade; a
-- server session (no signed-in user) is unchanged. Every other check, refusal, lock and write is revision y's, byte for byte.
create or replace function public.apply_trade(p_trade_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t        public.shift_trade_requests%rowtype;
  d1       public.schedule_days%rowtype;
  d2       public.schedule_days%rowtype;
  me       text    := public.silvis_person_id();
  sched    boolean := public.silvis_is_sched();
  today_c  date    := (now() at time zone 'America/Chicago')::date;
  holder   text;
  roster   jsonb;
  leg_n    integer;
  leg_pid  text;
  leg_day  date;
  leg_role text;
  per_from date;
  per_to   date;
  per_ro   jsonb;
  wrote1   boolean := false;
  wrote2   boolean := false;
  to_name  text;
  fr_name  text;
  my_name  text;
  summary  text;
begin
  select * into t from public.shift_trade_requests where id = p_trade_id for update;
  if not found then raise exception 'TRADE_NOT_FOUND' using errcode = 'P0001'; end if;
  -- (2026-10-25, revision ab) a party by his roster link: a signed-in caller with none (the office, a viewer, a follower, an APP) is
  -- refused too - `me = ...` is NULL for him, which the old test let through; a server session (no signed-in user) is unchanged
  if not sched and auth.uid() is not null and (me is null or me not in (t.from_surgeon_id, t.to_surgeon_id)) then
    raise exception 'TRADE_FORBIDDEN: only a party or the scheduler may apply this trade' using errcode = 'P0001';
  end if;
  if t.status <> 'accepted' then
    raise exception 'TRADE_NOT_ACCEPTED: status is %', t.status using errcode = 'P0001';
  end if;
  -- (2026-09-23, audit RLS-6) a past day is the scheduler's to change: a member may not rewrite history
  if not sched and (t.day < today_c or (t.return_day is not null and t.return_day < today_c)) then
    raise exception 'TRADE_PAST: % is before today (%) in Central time; past days are changed by the scheduler only',
      case when t.day < today_c then t.day else t.return_day end, today_c using errcode = 'P0001';
  end if;
  -- (2026-09-24, Prompt 16 B6) SHARE on time_off before the day rows are locked and before the vacation check (b): a
  -- vacation of either receiver inserted or edited concurrently waits for this transaction (its trigger then sees the
  -- swap), or this function waits and (b) sees it - see the header. Lock order: trade row (update) -> time_off table
  -- (share) -> day rows (update).
  lock table public.time_off in share mode;
  select * into d1 from public.schedule_days where day = t.day for update;
  holder := case when t.role = 'primary' then d1.primary_id else d1.backup_id end;
  if not found or holder is distinct from t.from_surgeon_id then
    raise exception 'TRADE_STALE: % % is no longer held by %', t.day, t.role, t.from_surgeon_id using errcode = 'P0001';
  end if;
  if t.return_day is not null then
    select * into d2 from public.schedule_days where day = t.return_day for update;
    holder := case when t.return_role = 'primary' then d2.primary_id else d2.backup_id end;
    if not found or holder is distinct from t.to_surgeon_id then
      raise exception 'TRADE_STALE: % % is no longer held by %', t.return_day, t.return_role, t.to_surgeon_id using errcode = 'P0001';
    end if;
  end if;
  -- (a) roster present (fail closed) + each receiver is an ACTIVE roster entry
  select d.data -> 'roster' into roster from public.call_schedule_data d where d.id = 'main';
  if roster is null or jsonb_typeof(roster) <> 'array' or jsonb_array_length(roster) = 0 then
    raise exception 'TRADE_INELIGIBLE: roster unavailable' using errcode = 'P0001';
  end if;
  if not exists (select 1 from jsonb_array_elements(roster) r where r ->> 'id' = t.to_surgeon_id and coalesce(r ->> 'active', 'true') <> 'false') then
    raise exception 'TRADE_INELIGIBLE: % is not an active roster surgeon', t.to_surgeon_id using errcode = 'P0001';
  end if;
  if t.return_day is not null
     and not exists (select 1 from jsonb_array_elements(roster) r where r ->> 'id' = t.from_surgeon_id and coalesce(r ->> 'active', 'true') <> 'false') then
    raise exception 'TRADE_INELIGIBLE: % is not an active roster surgeon', t.from_surgeon_id using errcode = 'P0001';
  end if;
  to_name := coalesce((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = t.to_surgeon_id limit 1), t.to_surgeon_id);
  fr_name := coalesce((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = t.from_surgeon_id limit 1), t.from_surgeon_id);
  -- (b) neither receiver has a vacation over the day they would take (primary: nor the day before one)
  if exists (select 1 from public.time_off v where v.person_id = t.to_surgeon_id and t.day between v.start_date and v.end_date) then
    raise exception 'TRADE_INELIGIBLE: % is on vacation on %', to_name, t.day using errcode = 'P0001';
  end if;
  if t.role = 'primary' and exists (select 1 from public.time_off v where v.person_id = t.to_surgeon_id and v.start_date = t.day + 1) then
    raise exception 'TRADE_INELIGIBLE: % starts a vacation on % (primary the day before is blocked)', to_name, t.day + 1 using errcode = 'P0001';
  end if;
  if t.return_day is not null then
    if exists (select 1 from public.time_off v where v.person_id = t.from_surgeon_id and t.return_day between v.start_date and v.end_date) then
      raise exception 'TRADE_INELIGIBLE: % is on vacation on %', fr_name, t.return_day using errcode = 'P0001';
    end if;
    if t.return_role = 'primary' and exists (select 1 from public.time_off v where v.person_id = t.from_surgeon_id and v.start_date = t.return_day + 1) then
      raise exception 'TRADE_INELIGIBLE: % starts a vacation on % (primary the day before is blocked)', fr_name, t.return_day + 1 using errcode = 'P0001';
    end if;
  end if;
  -- (c) (2026-10-25, revision ab - Faraz: all locks, holidays included) a locked slot moves like any other once the trade is
  -- accepted, whichever party applies: no lock refusal for any caller. The transfer below clears the moved role's lock flag (the
  -- day's source becomes 'trade', which Generate keeps fixed); the other role's lock on that day stays as it was.
  -- (d) the receiver must not already hold the other role that day
  if (t.role = 'primary' and d1.backup_id = t.to_surgeon_id) or (t.role = 'backup' and d1.primary_id = t.to_surgeon_id) then
    raise exception 'TRADE_INELIGIBLE: % already holds % on %', to_name, case when t.role = 'primary' then 'backup' else 'primary' end, t.day using errcode = 'P0001';
  end if;
  if t.return_day is not null
     and ((t.return_role = 'primary' and d2.backup_id = t.from_surgeon_id) or (t.return_role = 'backup' and d2.primary_id = t.from_surgeon_id)) then
    raise exception 'TRADE_INELIGIBLE: % already holds % on %', fr_name, case when t.return_role = 'primary' then 'backup' else 'primary' end, t.return_day using errcode = 'P0001';
  end if;
  -- writes
  if t.role = 'primary' then
    update public.schedule_days set primary_id = t.to_surgeon_id, primary_locked = false, version = version + 1, source = 'trade', updated_by = coalesce(me, 'scheduler'), updated_at = now() where day = t.day;
  else
    update public.schedule_days set backup_id = t.to_surgeon_id, backup_locked = false, version = version + 1, source = 'trade', updated_by = coalesce(me, 'scheduler'), updated_at = now() where day = t.day;
  end if;
  if t.return_day is not null then
    if t.return_role = 'primary' then
      update public.schedule_days set primary_id = t.from_surgeon_id, primary_locked = false, version = version + 1, source = 'trade', updated_by = coalesce(me, 'scheduler'), updated_at = now() where day = t.return_day;
    else
      update public.schedule_days set backup_id = t.from_surgeon_id, backup_locked = false, version = version + 1, source = 'trade', updated_by = coalesce(me, 'scheduler'), updated_at = now() where day = t.return_day;
    end if;
  end if;
  -- (2026-10-18, revision y) a trade is an offer made on the spot, as a claim is: each leg's receiver gets a call_offers row
  -- for the day he takes when ALL hold - he agreed himself (the consent stamps: leg 1 when accepted_by is its receiver; the
  -- return leg when, besides, proposed_by is its receiver - a trade the scheduler accepted for someone writes none); the day
  -- is today or later in Central time (OF001 refuses a past day for every caller); it lies in an offer period - the earliest
  -- start_day containing it, as rules.js picks - where he already has an offer (submitted); he is not in its rules_only_ids
  -- and not an outside surgeon (roster type external); and a primary leg does not land on his No primary day (availability
  -- backup_only). Those reads run under the per-person advisory lock save_offers / save_no_primary take, for every leg (review
  -- 10/18: a save that clears his offers and turns him rules-only waits, or is waited for - never half seen). The claim's merge:
  -- the same role or an existing either is kept as it was; the other role becomes either and the trade hands the row to him
  -- (entered_by / source, as save_offers does). OFFER_FROZEN is bypassed for this write only (silvis.claim_in_progress). No
  -- exception handler: anything else rolls the whole apply back. Legs run in (person, day) order.
  for leg_n, leg_pid, leg_day, leg_role in
    select lg.n, lg.pid, lg.dy, lg.rl
      from (values (1, t.to_surgeon_id, t.day, t.role),
                   (2, t.from_surgeon_id, t.return_day, case when t.return_role = 'primary' then 'primary' else 'backup' end)) lg(n, pid, dy, rl)
     where lg.dy is not null
     order by lg.pid, lg.dy
  loop
    if leg_day < today_c then continue; end if;
    if t.accepted_by is distinct from t.to_surgeon_id then continue; end if;
    if leg_n = 2 and t.proposed_by is distinct from t.from_surgeon_id then continue; end if;
    if exists (select 1 from jsonb_array_elements(roster) e where e ->> 'id' = leg_pid and e ->> 'type' = 'external') then continue; end if;
    perform pg_advisory_xact_lock(hashtext('availability:no_primary:' || leg_pid));
    select p.start_day, p.end_day, p.rules_only_ids into per_from, per_to, per_ro
      from public.call_periods p where leg_day between p.start_day and p.end_day order by p.start_day limit 1;
    if not found then continue; end if;
    if per_ro ? leg_pid then continue; end if;
    if not exists (select 1 from public.call_offers o where o.person_id = leg_pid and o.day between per_from and per_to) then continue; end if;
    if leg_role = 'primary'
       and exists (select 1 from public.availability a where a.person_id = leg_pid and a.kind = 'backup_only' and leg_day between a.start_date and a.end_date) then
      continue;
    end if;
    perform set_config('silvis.claim_in_progress', 'on', true);
    insert into public.call_offers (person_id, day, role_pref, note, entered_by, source)
    values (leg_pid, leg_day, leg_role, null, leg_pid, 'app')
    on conflict (person_id, day) do update
       set role_pref  = case when public.call_offers.role_pref = excluded.role_pref then public.call_offers.role_pref else 'either' end,
           entered_by = case when public.call_offers.role_pref in (excluded.role_pref, 'either') then public.call_offers.entered_by else excluded.entered_by end,
           source     = case when public.call_offers.role_pref in (excluded.role_pref, 'either') then public.call_offers.source else excluded.source end,
           updated_at = now();
    perform set_config('silvis.claim_in_progress', '', true);
    if leg_n = 1 then wrote1 := true; else wrote2 := true; end if;
  end loop;
  perform set_config('silvis.apply_trade', '1', true);
  update public.shift_trade_requests set status = 'applied', decided_at = coalesce(decided_at, now()) where id = p_trade_id;
  perform set_config('silvis.apply_trade', '0', true);
  -- (2026-09-24, follow-up 5b) actor_name: display_name from the caller's own profile row, else the roster name for the caller's
  -- roster id, else the id; summary: the client's trade.accept wording family with the ROSTER names (to_name / fr_name), role
  -- words Primary / Backup and dates like "Sat Oct 10" (to_char 'Dy Mon FMDD' - English names regardless of lc_time).
  select nullif(p.display_name, '') into my_name from public.user_profiles p where p.id = auth.uid();
  my_name := coalesce(my_name, nullif((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = me limit 1), ''), me);
  summary := 'Trade applied: ' || to_name || ' takes ' || case when t.role = 'primary' then 'Primary' else 'Backup' end
             || ' ' || to_char(t.day, 'Dy Mon FMDD') || ' (from ' || fr_name
             || case when t.return_day is null then ', one-way)'
                     else '; ' || fr_name || ' takes ' || case when t.return_role = 'primary' then 'Primary' else 'Backup' end
                          || ' ' || to_char(t.return_day, 'Dy Mon FMDD') || ' in return)' end;
  insert into public.audit_log (actor_id, actor_name, action, detail)
  values (me, my_name, 'trade.apply', jsonb_build_object('summary', summary, 'trade_id', p_trade_id, 'day', t.day, 'role', t.role, 'return_day', t.return_day, 'return_role', t.return_role, 'from', t.from_surgeon_id, 'to', t.to_surgeon_id, 'offer', wrote1, 'return_offer', wrote2));
  return jsonb_build_object('ok', true, 'trade_id', p_trade_id, 'day', t.day, 'role', t.role, 'return_day', t.return_day, 'return_role', t.return_role);
end $$;
revoke all on function public.apply_trade(uuid) from public, anon;
grant execute on function public.apply_trade(uuid) to authenticated;

-- ============================================================================
-- claim_open_slot(p_day, p_role) - a linked surgeon takes an OPEN slot (2026-09-22, Prompt 13
-- part 2; applied live through sql/migrations/2026-09-22-claim-open-slot.sql, never by a git push)
--
-- A linked surgeon takes an OPEN slot from the Open shifts board. Modelled on
-- apply_trade(): security definer (members cannot write schedule_days under
-- RLS), explicit checks before the first write, version + 1 so every other
-- client's compare-and-swap sees the change, an audit row and an in-app feed
-- row in the SAME transaction (an error rolls all of it back).
--
-- What it guards: data integrity only - open, unlocked, not past (Central),
-- not external-covered, inside the published range, distinct roles, no
-- vacation conflict (incl. the day before a PRIMARY shift, mirroring the
-- time_off trigger). The JS eligibility rules (OR days, Clinton days, caps,
-- weekday patterns, consecutive runs) are enforced in the client before the
-- "Take this shift" button is offered, not here - the accepted boundary for a
-- six-surgeon group; everything the function does is logged.
--
-- Errors: each refusal has its own SQLSTATE (class CL, custom) and a plain
-- message prefixed with a stable token; PostgREST returns both and the app
-- shows the message verbatim.
--   CL001 CLAIM_NOT_LINKED      caller has no roster link (or is anon)
--   CL002 CLAIM_BAD_ROLE        role not in (primary, backup)
--   CL003 CLAIM_PAST            day is before today in America/Chicago
--   CL004 CLAIM_OUTSIDE_RANGE   day outside [min(day), max(day)] of schedule_days
--   CL005 CLAIM_HELD            slot already held
--   CL006 CLAIM_EXTERNAL        primary requested while external_cover is set
--   CL007 CLAIM_LOCKED          slot is locked (scheduler assigns from the editor)
--   CL008 CLAIM_OTHER_ROLE      caller already holds the other role that day
--   CL009 CLAIM_VACATION        a time_off row of the caller overlaps the day
--                               (or the next day when p_role = 'primary')
--
-- 2026-09-24 (Prompt 16 B6, review 9/23 section 3): after the four row-less refusals (CL001-CL004) and BEFORE the
-- day row is locked, the function takes `lock table public.time_off in share mode`, so a vacation of the caller
-- inserted or edited onto the day while the claim runs waits for this transaction (its trigger then sees the claim),
-- or the claim waits and CL009 sees the new row - the same write skew apply_trade() closes, same reasoning (every
-- time_off writer holds ROW EXCLUSIVE, which conflicts with SHARE), same deadlock argument (see apply_trade's header).
-- Lock order: time_off table (share) -> the day row (update).
-- 2026-09-24 (Prompt 16 follow-up 5b, sql/migrations/2026-09-24-trade-audit-names.sql): the audit detail gains a summary key -
-- the feed row's title, "<Name> took <M/D> <role>" - so the Activity log renders a sentence instead of the raw action;
-- actor_name (the roster name, my_name) is unchanged. Nothing else in the body changes.
-- ============================================================================
create or replace function public.claim_open_slot(p_day date, p_role text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me        text := public.silvis_person_id();
  today_c   date := (now() at time zone 'America/Chicago')::date;
  d         public.schedule_days%rowtype;
  lo        date;
  hi        date;
  other     text;
  held      text;
  is_locked boolean;
  my_name   text;
  vac       text;
  new_ver   integer;
  wrote_offer boolean := false;   -- P2 review: false for a rules_only claimer (no call_offers row)
  summary   text;
begin
  if auth.uid() is null or me is null then
    raise exception 'CLAIM_NOT_LINKED: sign in with an account that is linked to a roster entry to take a shift' using errcode = 'CL001';
  end if;
  if p_role is null or p_role not in ('primary', 'backup') then
    raise exception 'CLAIM_BAD_ROLE: role must be primary or backup (got %)', coalesce(p_role, 'null') using errcode = 'CL002';
  end if;
  if p_day is null or p_day < today_c then
    raise exception 'CLAIM_PAST: % is before today (%) in Central time; past days are not open', p_day, today_c using errcode = 'CL003';
  end if;

  -- The published range = every day between the first and the last schedule_days row.
  select min(day), max(day) into lo, hi from public.schedule_days;
  if lo is null or p_day < lo or p_day > hi then
    raise exception 'CLAIM_OUTSIDE_RANGE: % is outside the published schedule (% to %)', p_day, coalesce(lo::text, '-'), coalesce(hi::text, '-') using errcode = 'CL004';
  end if;

  -- (2026-09-24, Prompt 16 B6) SHARE on time_off before the day row is locked and before the vacation check (CL009): a
  -- vacation of the caller inserted or edited concurrently waits for this transaction, or this function waits and CL009
  -- sees it - see the header. Lock order: time_off table (share) -> the day row (update).
  lock table public.time_off in share mode;

  -- Lock the day's row; a day inside the range with no row gets one (source 'claim').
  select * into d from public.schedule_days where day = p_day for update;
  if not found then
    insert into public.schedule_days (day, source, version, updated_by, updated_at)
      values (p_day, 'claim', 1, me, now())
      on conflict (day) do nothing;
    select * into d from public.schedule_days where day = p_day for update;
  end if;

  other     := case when p_role = 'primary' then 'backup' else 'primary' end;
  held      := case when p_role = 'primary' then d.primary_id else d.backup_id end;
  is_locked := case when p_role = 'primary' then d.primary_locked else d.backup_locked end;

  if held is not null then
    raise exception 'CLAIM_HELD: % % is already held by %', p_day, p_role, held using errcode = 'CL005';
  end if;
  if p_role = 'primary' and coalesce(d.external_cover, '') <> '' then
    raise exception 'CLAIM_EXTERNAL: % primary is covered by % (outside the roster)', p_day, d.external_cover using errcode = 'CL006';
  end if;
  if is_locked then
    raise exception 'CLAIM_LOCKED: % % is locked; ask the scheduler to assign it', p_day, p_role using errcode = 'CL007';
  end if;
  if (case when p_role = 'primary' then d.backup_id else d.primary_id end) = me then
    raise exception 'CLAIM_OTHER_ROLE: you already hold % on %', other, p_day using errcode = 'CL008';
  end if;

  -- Vacation conflict: the day itself, plus the next day for a PRIMARY shift
  -- (the 07:00 shift end falls on the vacation day - same rule the time_off
  -- trigger enforces in the other direction).
  select string_agg(to_char(start_date, 'FMMM/FMDD') || '-' || to_char(end_date, 'FMMM/FMDD'), ', ' order by start_date)
    into vac
    from public.time_off
   where person_id = me
     and start_date <= (case when p_role = 'primary' then p_day + 1 else p_day end)
     and end_date   >= p_day;
  if vac is not null then
    raise exception 'CLAIM_VACATION: your vacation % conflicts with % % (a primary shift also blocks the day before a vacation)', vac, p_day, p_role using errcode = 'CL009';
  end if;

  -- The write. version + 1 makes every other client's compare-and-swap on this day fail loudly and reload.
  if p_role = 'primary' then
    update public.schedule_days
       set primary_id = me, version = version + 1, source = 'claim', updated_by = me, updated_at = now()
     where day = p_day
     returning version into new_ver;
  else
    update public.schedule_days
       set backup_id = me, version = version + 1, source = 'claim', updated_by = me, updated_at = now()
     where day = p_day
     returning version into new_ver;
  end if;

  -- Prompt 14 P2 (9/23): a claim is an offer made on the spot - the record stays honest. One row per person and
  -- day: the claimed role, entered by the claimer, source 'app', no note. An existing offer in the same role is
  -- left as it was; one in the other role becomes 'either'. The freeze guard (OFFER_FROZEN) is bypassed for this
  -- transaction-local write only - the period closed before the schedule was published; CLAIM_PAST and
  -- CLAIM_VACATION above already enforce what OF001 / OF002 would.
  -- Review 9/23: NOT for a claimer listed in rules_only_ids of the period containing the day - one offer row
  -- would make offer_status() read 'submitted' for his whole period (see the header). Outside every period the
  -- row is written like any other offer (it is then a plain dated availability row for the engine).
  if not exists (select 1 from public.call_periods p where p_day between p.start_day and p.end_day and p.rules_only_ids ? me) then
    perform set_config('silvis.claim_in_progress', 'on', true);
    insert into public.call_offers (person_id, day, role_pref, note, entered_by, source)
    values (me, p_day, p_role, null, me, 'app')
    on conflict (person_id, day) do update
       set role_pref  = case when public.call_offers.role_pref = excluded.role_pref then public.call_offers.role_pref else 'either' end,
           updated_at = now();
    perform set_config('silvis.claim_in_progress', '', true);
    wrote_offer := true;
  end if;

  -- Display name from the roster blob (last name); falls back to the id.
  select r->>'name' into my_name
    from public.call_schedule_data c, jsonb_array_elements(coalesce(c.data->'roster', '[]'::jsonb)) r
   where c.id = 'main' and r->>'id' = me
   limit 1;
  my_name := coalesce(nullif(my_name, ''), me);

  -- (2026-09-24, follow-up 5b) detail.summary = the feed title below, so the Activity log shows "<Name> took <M/D> <role>".
  summary := my_name || ' took ' || to_char(p_day, 'FMMM/FMDD') || ' ' || p_role;
  insert into public.audit_log (actor_id, actor_name, action, detail)
  values (me, my_name, 'schedule.claim', jsonb_build_object('summary', summary, 'day', p_day, 'role', p_role, 'person', me, 'version', new_ver, 'offer', wrote_offer));

  -- In-app feed row: the claimer sees it through data.surgeon_id, the scheduler sees everything.
  insert into public.notifications (type, title, message, data)
  values ('shift_claimed',
          my_name || ' took ' || to_char(p_day, 'FMMM/FMDD') || ' ' || p_role,
          my_name || ' took the open ' || p_role || ' shift on ' || to_char(p_day, 'Dy FMMM/FMDD') || ' (07:00 to 07:00).',
          jsonb_build_object('day', p_day, 'role', p_role, 'surgeon_id', me, 'person_id', me));

  return jsonb_build_object('ok', true, 'day', p_day, 'role', p_role, 'person_id', me, 'version', new_ver);
end $$;

revoke all on function public.claim_open_slot(date, text) from public, anon;
grant execute on function public.claim_open_slot(date, text) to authenticated;

-- ---------- offers + periods (2026-09-22, Prompt 14 part 1; sql/migrations/2026-09-22-offers-periods.sql, applied 15:15)
-- Silvis is an offers problem: surgeons paint the dates they will cover for any time ahead; a period is the
-- generation window (default 3 months) whose offers freeze six weeks before it starts; the rules engine reads both
-- (docs/SILVIS-BUILD-GUIDE.md section 17). Same conventions as the rest of this file: idempotent DDL, RLS on,
-- silvis_person_id() / silvis_is_sched(), triggers that fail closed with a stable message token + errcode.
-- NOT anon-readable on purpose: offers carry person ids and free-text notes; anon reads stay limited to the
-- published schedule. Snapshot / wipe-guard decision (part 1): call_schedule_snapshots.data gains call_offers[] +
-- call_periods[] when the client capture is extended (a later wave) so a restore brings the offers back;
-- payloadLooksWiped and the table-side wipe guards do not consider them.

-- call_periods: the generation windows (a period = 3 months by default)
create table if not exists public.call_periods (
  id               uuid primary key default gen_random_uuid(),
  label            text not null,                              -- "Nov 2026 - Jan 2027"
  start_day        date not null,
  end_day          date not null,
  offers_close_at  date not null,                              -- default start_day - 6 weeks (set by the app from groupRules.offerPeriods)
  publish_by       date not null,                              -- default start_day - 4 weeks
  status           text not null default 'upcoming' check (status in ('upcoming','closed','generated','published')),
  rules_only_ids   jsonb not null default '[]'::jsonb,         -- ["s1","s6"]: surgeons who chose "go by my rules" for this period
  offer_modes      jsonb not null default '{}'::jsonb,         -- {person_id: 'exhaustive' | 'preferred'}; absent = 'preferred' (2026-09-23, below)
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_day >= start_day),
  check (offers_close_at <= start_day),
  check (jsonb_typeof(rules_only_ids) = 'array')
);
create unique index if not exists call_periods_start_idx on public.call_periods(start_day);
-- 2026-09-23 (sql/migrations/2026-09-23-offer-modes.sql; Faraz 9/22 evening): the hardness each surgeon chose for the
-- period - 'exhaustive' = eligible only on the offered days in the offered role; 'preferred' = offered days first, own
-- rules fill the gaps (the default; an absent key means 'preferred'). Values are the two words above; the SQL side checks
-- the shape only (an object), the client and rules.js read the value. Derived status (offer_status) ignores the mode.
alter table public.call_periods add column if not exists offer_modes jsonb not null default '{}'::jsonb;
alter table public.call_periods drop constraint if exists call_periods_offer_modes_object;
alter table public.call_periods add constraint call_periods_offer_modes_object check (jsonb_typeof(offer_modes) = 'object');
comment on column public.call_periods.offer_modes is '{person_id: ''exhaustive'' | ''preferred''}; absent = ''preferred'' (the default, Faraz 9/22 evening); offer_status() is unchanged';

-- call_offers: one row per person and day ("I will cover this day")
create table if not exists public.call_offers (
  id          uuid primary key default gen_random_uuid(),
  person_id   text not null,                                    -- roster id (s1..s6)
  day         date not null,
  role_pref   text not null check (role_pref in ('primary','backup','either')),
  note        text,                                             -- operational only (scrubbed on import; checked at entry)
  entered_by  text not null,                                    -- the roster id, 'scheduler' when relaying an email, or a coordinator's profile id (office-relay)
  source      text not null default 'app' check (source in ('app','email-relay','import','office-relay')),   -- office-relay: Prompt 16 A7 (a coordinator through save_offers)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (person_id, day)
);
-- Prompt 16 A7: the source list on an EXISTING table (the inline check above applies to a from-scratch schema only).
alter table public.call_offers drop constraint if exists call_offers_source_check;
alter table public.call_offers add constraint call_offers_source_check
  check (source in ('app','email-relay','import','office-relay'));
create index if not exists call_offers_day_idx on public.call_offers(day);
create index if not exists call_offers_person_idx on public.call_offers(person_id, day);

-- Per-period, per-surgeon status is DERIVED (never stored twice):
--   'submitted'   if the person has >= 1 call_offers row with day between start_day and end_day
--   'rules_only'  else if the person is listed in call_periods.rules_only_ids
--   'not_started' otherwise
create or replace function public.offer_status(p_period uuid, p_person text) returns text
language sql stable security invoker as $$
  select case
    when exists (select 1 from public.call_offers o, public.call_periods p
                  where p.id = p_period and o.person_id = p_person and o.day between p.start_day and p.end_day) then 'submitted'
    when exists (select 1 from public.call_periods p, jsonb_array_elements_text(p.rules_only_ids) r
                  where p.id = p_period and r = p_person) then 'rules_only'
    else 'not_started' end;
$$;
-- Prompt 16 A1: not callable by anon (nothing anon needs it: the client derives the status in helpers.offerRollcall, the
-- share page and the ICS feed read schedule_days). Authenticated + service_role keep execute.
revoke execute on function public.offer_status(uuid, text) from public;
revoke execute on function public.offer_status(uuid, text) from anon;
grant execute on function public.offer_status(uuid, text) to authenticated;
grant execute on function public.offer_status(uuid, text) to service_role;
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.offer_status(uuid, text) set search_path = '';

-- ---------- triggers on call_offers (fail closed; the app checks the same things before the button)
--   OFFER_PAST        the day is before today in America/Chicago
--   OFFER_ON_VACATION the day lies inside one of the person's time_off ranges (mirror of time_off_no_call_conflict)
--   OFFER_IMMUTABLE   a non-scheduler UPDATE moves the offer's day or person (Prompt 16 A1: an offer is cleared and
--                     re-offered, never moved; save_offers' upsert and claim_open_slot's upsert touch neither column)
--   OFFER_FROZEN      a non-scheduler writes a day inside a period whose offers_close_at has passed OR whose status is
--                     no longer 'upcoming' (Prompt 16 A1: freeze by status too - a published period is frozen whatever
--                     its close date; the scheduler may still enter a late offer; every row carries entered_by/source,
--                     and the app writes an audit row 'offers.save' with the count)
create or replace function public.call_offers_guard() returns trigger
language plpgsql as $$
declare
  today_c date := (now() at time zone 'America/Chicago')::date;
  frozen  record;
begin
  if new.day < today_c then
    raise exception 'OFFER_PAST: % is before today (%) in Central time', new.day, today_c using errcode = 'OF001';
  end if;
  if exists (select 1 from public.time_off t where t.person_id = new.person_id and new.day between t.start_date and t.end_date) then
    raise exception 'OFFER_ON_VACATION: % is inside a vacation of %', new.day, new.person_id using errcode = 'OF002';
  end if;
  if tg_op = 'UPDATE' and not public.silvis_is_sched() and (new.day <> old.day or new.person_id <> old.person_id) then
    raise exception 'OFFER_IMMUTABLE: an offer keeps its day and person (% %) - clear it and offer the other day instead', old.person_id, old.day using errcode = 'OF004';
  end if;
  if not public.silvis_is_sched() and coalesce(current_setting('silvis.claim_in_progress', true), '') <> 'on' then
    select p.label, p.offers_close_at into frozen
      from public.call_periods p
     where new.day between p.start_day and p.end_day and (p.offers_close_at <= today_c or p.status <> 'upcoming')
     limit 1;
    if found then
      raise exception 'OFFER_FROZEN: offers for % closed on % - ask the scheduler', frozen.label, frozen.offers_close_at using errcode = 'OF003';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists call_offers_guard_trg on public.call_offers;
create trigger call_offers_guard_trg
  before insert or update on public.call_offers
  for each row execute function public.call_offers_guard();
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.call_offers_guard() set search_path = '';

-- Deleting an offer inside a frozen period (by close date or by status) is refused for non-schedulers the same way.
create or replace function public.call_offers_delete_guard() returns trigger
language plpgsql as $$
declare
  today_c date := (now() at time zone 'America/Chicago')::date;
  frozen  record;
begin
  if not public.silvis_is_sched() then
    select p.label, p.offers_close_at into frozen
      from public.call_periods p
     where old.day between p.start_day and p.end_day and (p.offers_close_at <= today_c or p.status <> 'upcoming')
     limit 1;
    if found then
      raise exception 'OFFER_FROZEN: offers for % closed on % - ask the scheduler', frozen.label, frozen.offers_close_at using errcode = 'OF003';
    end if;
  end if;
  return old;
end $$;
drop trigger if exists call_offers_delete_guard_trg on public.call_offers;
create trigger call_offers_delete_guard_trg
  before delete on public.call_offers
  for each row execute function public.call_offers_delete_guard();
-- Revision af (2026-12-06, sql/migrations/2026-12-06-function-search-path.sql): a fixed, empty search_path.
alter function public.call_offers_delete_guard() set search_path = '';

-- ============================================================================
-- set_offer_mode(p_period, p_mode, p_person) + save_offers(p_person, p_rows, p_clear, p_period, p_mode, p_np_add, p_np_clear) - the offer painter
-- (2026-09-23, Prompt 14 part 3a; sql/migrations/2026-09-23-offer-mode-rpc.sql - applied live 2026-09-23 ~12:45 Central,
-- the orchestrator runs it; probe sql/probes/offer-rpcs-probe.sql rolls itself back)
--
-- set_offer_mode: SECURITY DEFINER because a surgeon cannot write call_periods (RLS: scheduler / admin only), yet the
--   painter lets them choose exhaustive / preferred / rules_only for the next period. It writes THAT ONE PERSON'S key
--   and nothing else; a non-scheduler may only speak for silvis_person_id() and only before offers_close_at (OM005,
--   like OF003); rules_only is refused while the person has offers inside the period (OM006).
-- save_offers: SECURITY INVOKER - the painter's one Save as ONE transaction (upserts + deletes and, when p_mode is
--   given, the period mode through set_offer_mode - together or nothing; a row sent without a note keeps its note),
--   as the caller: the call_offers RLS policies and OF001 / OF002 / OF003 apply per row, nothing is bypassed;
--   entered_by / source come from who is calling (own id / 'app', or 'scheduler' / 'email-relay' when the
--   scheduler paints for someone). The client writes the audit row offers.save after ok. Both texts are the
--   migration's, byte for byte (test/schema.test.js pins the identity).
-- Tokens: OM001 MODE_NOT_LINKED, OM002 MODE_NOT_YOURS, OM003 MODE_BAD_MODE, OM004 MODE_NO_PERIOD, OM005 MODE_FROZEN,
--   OM006 MODE_HAS_OFFERS; OS001 OFFERS_NOT_LINKED, OS002 OFFERS_NOT_YOURS, OS003 OFFERS_BAD_ROW.
-- Prompt 16 A7 (sql/migrations/2026-09-24-coordinator-role.sql - the newest migration touching both): a coordinator (office
--   account, no roster link) may relay for another person in both functions - OS001 / OM001 and OS002 / OM002 admit it;
--   save_offers stamps entered_by = its profile id, source 'office-relay', and turns the transaction-local flag
--   silvis.office_relay on around its delete / upsert so the call_offers policies admit the rows (security invoker kept);
--   the freeze (OF003 / OM005) applies to it as to a surgeon.
-- Prompt 28 (2026-10-01, revision t; sql/migrations/2026-10-01-no-primary-days.sql - report-first; applied 2026-10-02 12:05:22Z): no-primary
--   days. save_no_primary(p_person, p_add, p_clear) - SECURITY DEFINER (search_path public, pg_temp) because a surgeon cannot
--   write availability under RLS (no policy changes): one availability row per day, kind backup_only, role any, note null,
--   source app / office-relay / email-relay and created_by as save_offers'; it deletes the person's SINGLE-day backup_only rows of
--   any source and never splits a longer range. save_offers gains p_np_add / p_np_clear and calls it inside its own transaction
--   (still security invoker - the five-argument signature is dropped right before the create, so an older build's five-key
--   call resolves to the seven-argument function; the drop line stays here on purpose: a wholesale re-run on a database that
--   still has the five-argument function must not leave two overloads), then refuses a day it offers as primary / either
--   that carries a backup_only row afterwards (NP009); it takes save_no_primary's per-person advisory lock before its first
--   write (review 10/1), so that read and a concurrent mark of the same person serialise. The client writes the audit row
--   offers.save after ok.
-- Tokens: NP001 NO_PRIMARY_NOT_LINKED, NP002 NO_PRIMARY_NOT_YOURS, NP003 NO_PRIMARY_UNKNOWN_PERSON, NP004 NO_PRIMARY_BAD_DAY,
--   NP005 NO_PRIMARY_PAST (everyone), NP006 NO_PRIMARY_FROZEN (not the scheduler), NP007 NO_PRIMARY_RANGE (everyone),
--   NP008 NO_PRIMARY_ON_CALL (a held primary, everyone), NP009 NO_PRIMARY_OFFER_CONFLICT.
-- ============================================================================
create or replace function public.set_offer_mode(p_period uuid, p_mode text, p_person text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me       text := public.silvis_person_id();
  sched    boolean := public.silvis_is_sched();
  coord    boolean := public.silvis_is_coord();
  who      text;
  today_c  date := (now() at time zone 'America/Chicago')::date;
  p        public.call_periods%rowtype;
  n_offers integer;
begin
  if auth.uid() is null or (me is null and not sched and not coord) then
    raise exception 'MODE_NOT_LINKED: sign in with an account that is linked to a roster entry' using errcode = 'OM001';
  end if;
  who := coalesce(nullif(btrim(p_person), ''), me);
  if who is null then
    raise exception 'MODE_NOT_LINKED: name the person (your account is not linked to a roster entry)' using errcode = 'OM001';
  end if;
  if who <> coalesce(me, '') and not sched and not coord then
    raise exception 'MODE_NOT_YOURS: only the scheduler or the office can set another surgeon''s mode' using errcode = 'OM002';
  end if;
  -- The office relays for a roster id only (review of Prompt 16 A7): call_offers.person_id has no foreign key, so a
  -- hand-made call could otherwise leave offer_modes keys for nobody. The scheduler's relay is unchanged.
  if coord and not exists (select 1 from public.call_schedule_data d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'roster') = 'array' then d.data -> 'roster' else '[]'::jsonb end) r where d.id = 'main' and r ->> 'id' = who) then
    raise exception 'MODE_UNKNOWN_PERSON: % is not a roster id - the office relays for a roster surgeon only', who using errcode = 'OM007';
  end if;
  if p_mode is null or p_mode not in ('exhaustive', 'preferred', 'rules_only') then
    raise exception 'MODE_BAD_MODE: mode must be exhaustive, preferred or rules_only (got %)', coalesce(p_mode, 'null') using errcode = 'OM003';
  end if;

  select * into p from public.call_periods where id = p_period for update;
  if not found then
    raise exception 'MODE_NO_PERIOD: no period % on file', coalesce(p_period::text, 'null') using errcode = 'OM004';
  end if;
  if not sched and (p.status <> 'upcoming' or p.offers_close_at <= today_c) then
    raise exception 'MODE_FROZEN: offers for % closed on % - ask the scheduler', p.label, p.offers_close_at using errcode = 'OM005';
  end if;

  if p_mode = 'rules_only' then
    select count(*) into n_offers from public.call_offers o where o.person_id = who and o.day between p.start_day and p.end_day;
    if n_offers > 0 then
      raise exception 'MODE_HAS_OFFERS: % has % offered day(s) inside % - clear them first to go by the rules', who, n_offers, p.label using errcode = 'OM006';
    end if;
    update public.call_periods
       set rules_only_ids = (select coalesce(jsonb_agg(distinct x), '[]'::jsonb)
                               from (select jsonb_array_elements_text(rules_only_ids) as x union all select who) s),
           offer_modes    = offer_modes - who,
           updated_at     = now()
     where id = p_period;
  else
    update public.call_periods
       set rules_only_ids = (select coalesce(jsonb_agg(x), '[]'::jsonb)
                               from jsonb_array_elements_text(rules_only_ids) as x where x <> who),
           offer_modes    = offer_modes || jsonb_build_object(who, p_mode),
           updated_at     = now()
     where id = p_period;
  end if;

  select * into p from public.call_periods where id = p_period;
  return jsonb_build_object('ok', true, 'period_id', p.id, 'label', p.label, 'person_id', who, 'mode', p_mode,
                            'rules_only_ids', p.rules_only_ids, 'offer_modes', p.offer_modes, 'by', coalesce(me, case when sched then 'scheduler' else auth.uid()::text end));
end $$;
revoke all on function public.set_offer_mode(uuid, text, text) from public;
revoke all on function public.set_offer_mode(uuid, text, text) from anon;
grant execute on function public.set_offer_mode(uuid, text, text) to authenticated;
comment on function public.set_offer_mode(uuid, text, text) is 'Prompt 14 part 3a (+ Prompt 16 A7): one person''s offer mode on one period (exhaustive / preferred -> offer_modes[person], off rules_only_ids; rules_only -> on rules_only_ids, key dropped; refused with offers inside the period). Security definer because surgeons cannot write call_periods; a non-scheduler may only set their own - or, as a coordinator, another ROSTER person''s (OM007 otherwise) - and only before the freeze.';

create or replace function public.save_no_primary(p_person text, p_add date[], p_clear date[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me       text := public.silvis_person_id();
  sched    boolean := public.silvis_is_sched();
  coord    boolean := public.silvis_is_coord();
  who      text := nullif(btrim(p_person), '');
  today_c  date := (now() at time zone 'America/Chicago')::date;
  adds     date[];
  clears   date[];
  v_by     text;
  v_src    text;
  v_name   text;
  frozen   record;
  bad      text;
  n_add    integer := 0;
  n_clear  integer := 0;
begin
  if auth.uid() is null or (me is null and not sched and not coord) then
    raise exception 'NO_PRIMARY_NOT_LINKED: sign in with an account that is linked to a roster entry to mark no-primary days' using errcode = 'NP001';
  end if;
  who := coalesce(who, me);
  if who is null then
    raise exception 'NO_PRIMARY_NOT_LINKED: name the person (your account is not linked to a roster entry)' using errcode = 'NP001';
  end if;
  if who <> coalesce(me, '') and not sched and not coord then
    raise exception 'NO_PRIMARY_NOT_YOURS: only the scheduler or the office can mark another surgeon''s no-primary days' using errcode = 'NP002';
  end if;
  -- The office relays for a roster id only (availability.person_id has no foreign key); the scheduler's relay is not checked (as OS004).
  if coord and not exists (select 1 from public.call_schedule_data d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'roster') = 'array' then d.data -> 'roster' else '[]'::jsonb end) r where d.id = 'main' and r ->> 'id' = who) then
    raise exception 'NO_PRIMARY_UNKNOWN_PERSON: % is not a roster id - the office relays for a roster surgeon only', who using errcode = 'NP003';
  end if;
  -- One no-primary write per person at a time: two Saves from two devices serialise, and every read below sees the other's commit.
  perform pg_advisory_xact_lock(hashtext('availability:no_primary:' || who));
  if array_position(p_add, null) is not null or array_position(p_clear, null) is not null then
    raise exception 'NO_PRIMARY_BAD_DAY: a day in the list is empty - nothing was saved' using errcode = 'NP004';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into adds from unnest(coalesce(p_add, '{}'::date[])) d;
  select coalesce(array_agg(distinct d order by d), '{}') into clears from unnest(coalesce(p_clear, '{}'::date[])) d;
  select string_agg(to_char(d, 'FMMM/FMDD'), ', ' order by d) into bad from unnest(adds) d where d = any(clears);
  if bad is not null then
    raise exception 'NO_PRIMARY_BAD_DAY: % is both marked and cleared in one save - nothing was saved', bad using errcode = 'NP004';
  end if;
  -- Past days stay as they were for every caller, the scheduler included (like OF001).
  select string_agg(to_char(d, 'FMMM/FMDD'), ', ' order by d) into bad from unnest(adds || clears) d where d < today_c;
  if bad is not null then
    raise exception 'NO_PRIMARY_PAST: % is before today (%) in Central time - a past day stays as it was', bad, to_char(today_c, 'FMMM/FMDD') using errcode = 'NP005';
  end if;
  -- The offers freeze (the OF003 reading: closed by date or no longer upcoming); the scheduler is exempt, the office is not.
  if not sched then
    select p.label, p.offers_close_at,
           (select string_agg(to_char(x, 'FMMM/FMDD'), ', ' order by x) from unnest(adds || clears) x where x between p.start_day and p.end_day) as days
      into frozen
      from public.call_periods p
     where exists (select 1 from unnest(adds || clears) x where x between p.start_day and p.end_day)
       and (p.offers_close_at <= today_c or p.status <> 'upcoming')
     order by p.start_day
     limit 1;
    if found then
      raise exception 'NO_PRIMARY_FROZEN: offers for % closed on % - ask the scheduler (%)', frozen.label, frozen.offers_close_at, frozen.days using errcode = 'NP006';
    end if;
  end if;
  -- A longer range is never split, not by the scheduler either: he edits it in Setup > Availability statements.
  select string_agg(to_char(d, 'FMMM/FMDD'), ', ' order by d) into bad from unnest(clears) d
   where exists (select 1 from public.availability a where a.person_id = who and a.kind = 'backup_only' and a.start_date < a.end_date and d between a.start_date and a.end_date);
  if bad is not null then
    raise exception 'NO_PRIMARY_RANGE: % is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements', bad using errcode = 'NP007';
  end if;
  v_name := coalesce((select r ->> 'name' from public.call_schedule_data d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'roster') = 'array' then d.data -> 'roster' else '[]'::jsonb end) r where d.id = 'main' and r ->> 'id' = who limit 1), who);
  -- A day he holds as PRIMARY on the saved schedule is traded first, for every caller (holding backup is fine).
  select string_agg(to_char(s.day, 'FMMM/FMDD'), ', ' order by s.day) into bad from public.schedule_days s where s.day = any(adds) and s.primary_id = who;
  if bad is not null then
    raise exception 'NO_PRIMARY_ON_CALL: % holds primary on % - trade those days first, then mark them No primary', v_name, bad using errcode = 'NP008';
  end if;
  -- A primary / either offer on a day he marks (it sees the offers this Save wrote earlier in the transaction).
  select string_agg(to_char(o.day, 'FMMM/FMDD'), ', ' order by o.day) into bad from public.call_offers o
   where o.person_id = who and o.day = any(adds) and o.role_pref in ('primary', 'either');
  if bad is not null then
    raise exception 'NO_PRIMARY_OFFER_CONFLICT: % offers primary on % and marks it No primary - keep one of the two (nothing was saved)', v_name, bad using errcode = 'NP009';
  end if;

  -- Who entered it is a fact of the call, never a client field (save_offers' rule).
  if me is not null and who = me then v_by := me; v_src := 'app'; elsif sched then v_by := 'scheduler'; v_src := 'email-relay'; else v_by := auth.uid()::text; v_src := 'office-relay'; end if;

  -- Clear: every SINGLE-day backup_only row of the person on those days, any role, any source ('setup', 'seed', the app's).
  delete from public.availability a
   where a.person_id = who and a.kind = 'backup_only' and a.start_date = a.end_date and a.start_date = any(clears);
  get diagnostics n_clear = row_count;
  -- Add: one row per day not already covered by ANY backup_only row of the person (single or range, any source); note
  -- always null (an anon-readable table carries no reasons); role 'any'.
  insert into public.availability (person_id, kind, role, start_date, end_date, note, source, created_by)
  select who, 'backup_only', 'any', d, d, null, v_src, v_by
    from unnest(adds) d
   where not exists (select 1 from public.availability a
                      where a.person_id = who and a.kind = 'backup_only' and d between a.start_date and a.end_date)
  on conflict do nothing;
  get diagnostics n_add = row_count;

  return jsonb_build_object('ok', true, 'person_id', who, 'added', n_add, 'cleared', n_clear, 'kept', cardinality(adds) - n_add, 'source', v_src, 'created_by', v_by);
end $$;
revoke all on function public.save_no_primary(text, date[], date[]) from public;
revoke all on function public.save_no_primary(text, date[], date[]) from anon;
grant execute on function public.save_no_primary(text, date[], date[]) to authenticated;
comment on function public.save_no_primary(text, date[], date[]) is 'Prompt 28 (2026-10-01): a person''s no-primary days - one availability row per day, kind backup_only, role any, note null (p_add), and the deletion of his SINGLE-day backup_only rows of any source (p_clear). Security definer because surgeons cannot write availability under RLS; called by save_offers inside its transaction (the painter''s one Save) and callable directly with the same checks: a linked surgeon for himself, the office coordinator for a roster id (NP003), the scheduler for anyone. Refusals before any write: NP001 NO_PRIMARY_NOT_LINKED, NP002 NO_PRIMARY_NOT_YOURS, NP003 NO_PRIMARY_UNKNOWN_PERSON, NP004 NO_PRIMARY_BAD_DAY, NP005 NO_PRIMARY_PAST (everyone), NP006 NO_PRIMARY_FROZEN (not the scheduler), NP007 NO_PRIMARY_RANGE (a longer range is never split), NP008 NO_PRIMARY_ON_CALL (a held primary), NP009 NO_PRIMARY_OFFER_CONFLICT (a primary / either offer that day). source app / office-relay / email-relay, created_by as save_offers. Writes no audit row: the client writes the audit row offers.save after ok.';

drop function if exists public.save_offers(text, jsonb, date[], uuid, text);
create or replace function public.save_offers(p_person text, p_rows jsonb, p_clear date[], p_period uuid default null, p_mode text default null, p_np_add date[] default null, p_np_clear date[] default null) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  me        text := public.silvis_person_id();
  sched     boolean := public.silvis_is_sched();
  coord     boolean := public.silvis_is_coord();
  who       text := nullif(btrim(p_person), '');
  v_by      text;
  v_src     text;
  n_up      integer := 0;
  n_del     integer := 0;
  bad       text;
  np        jsonb;
  v_name    text;
begin
  if auth.uid() is null or (me is null and not sched and not coord) then
    raise exception 'OFFERS_NOT_LINKED: sign in with an account that is linked to a roster entry to save offers' using errcode = 'OS001';
  end if;
  who := coalesce(who, me);
  if who is null then
    raise exception 'OFFERS_NOT_LINKED: name the person (your account is not linked to a roster entry)' using errcode = 'OS001';
  end if;
  if who <> coalesce(me, '') and not sched and not coord then
    raise exception 'OFFERS_NOT_YOURS: only the scheduler or the office can save another surgeon''s offers' using errcode = 'OS002';
  end if;
  -- The office relays for a roster id only (review of Prompt 16 A7): call_offers.person_id has no foreign key, so a
  -- hand-made call could otherwise leave orphan offer rows. The scheduler's relay is unchanged. Checked before any write.
  if coord and not exists (select 1 from public.call_schedule_data d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'roster') = 'array' then d.data -> 'roster' else '[]'::jsonb end) r where d.id = 'main' and r ->> 'id' = who) then
    raise exception 'OFFERS_UNKNOWN_PERSON: % is not a roster id - the office relays for a roster surgeon only', who using errcode = 'OS004';
  end if;
  if p_rows is not null and jsonb_typeof(p_rows) <> 'array' then
    raise exception 'OFFERS_BAD_ROW: rows must be a JSON array' using errcode = 'OS003';
  end if;
  -- Fail closed BEFORE any write: one malformed row means the whole batch is refused.
  select string_agg(coalesce(r->>'day', 'null') || ' ' || coalesce(r->>'role_pref', 'null'), ', ') into bad
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
   where r->>'day' !~ '^\d{4}-\d{2}-\d{2}$' or r->>'role_pref' is null or r->>'role_pref' not in ('primary', 'backup', 'either');
  if bad is not null then
    raise exception 'OFFERS_BAD_ROW: % (day must be YYYY-MM-DD, role_pref primary / backup / either) - nothing was saved', bad using errcode = 'OS003';
  end if;
  -- Prompt 28 (review 10/1): save_no_primary's per-person lock, before the first write - this Save's NP009 read below and a
  -- concurrent no-primary mark of the same person run one after the other (re-entrant: the nested call takes it again).
  perform pg_advisory_xact_lock(hashtext('availability:no_primary:' || who));

  -- Who entered it is a fact of the call, never a client field.
  if me is not null and who = me then v_by := me; v_src := 'app'; elsif sched then v_by := 'scheduler'; v_src := 'email-relay'; else v_by := auth.uid()::text; v_src := 'office-relay'; end if;

  -- A coordinator's rows pass the call_offers policies only inside this call (Prompt 16 A7): the transaction-local
  -- flag is what the policies' coordinator clause reads; it never exists outside save_offers.
  if coord then perform set_config('silvis.office_relay', 'on', true); end if;

  -- The deletes first, then the upserts (order is immaterial inside one transaction; the delete guard OF003 and the
  -- RLS delete policy apply per row). A day in both lists ends up upserted.
  if p_clear is not null and array_length(p_clear, 1) > 0 then
    delete from public.call_offers where person_id = who and day = any(p_clear);
    get diagnostics n_del = row_count;
  end if;
  insert into public.call_offers (person_id, day, role_pref, note, entered_by, source)
  select who, (r->>'day')::date, r->>'role_pref', nullif(btrim(r->>'note'), ''), v_by, v_src
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
  on conflict (person_id, day) do update
    set role_pref = excluded.role_pref, note = coalesce(excluded.note, call_offers.note), entered_by = excluded.entered_by, source = excluded.source, updated_at = now();
  get diagnostics n_up = row_count;
  if coord then perform set_config('silvis.office_relay', '', true); end if;

  -- Prompt 28: the no-primary days, in this same transaction, through the definer sibling (surgeons cannot write
  -- availability under RLS); a refusal there rolls the offer rows above back too.
  if coalesce(cardinality(p_np_add), 0) + coalesce(cardinality(p_np_clear), 0) > 0 then
    np := public.save_no_primary(who, p_np_add, p_np_clear);
  end if;

  -- Prompt 28 invariant: a day this Save offers as primary / either carries no no-primary row afterwards (a range from
  -- Setup, or a single day the Save did not lift).
  select string_agg(to_char(o.day, 'FMMM/FMDD'), ', ' order by o.day) into bad
    from public.call_offers o
   where o.person_id = who and o.role_pref in ('primary', 'either')
     and o.day in (select (r->>'day')::date from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r)
     and exists (select 1 from public.availability a
                  where a.person_id = who and a.kind = 'backup_only' and o.day between a.start_date and a.end_date);
  if bad is not null then
    v_name := coalesce((select r ->> 'name' from public.call_schedule_data d, jsonb_array_elements(case when jsonb_typeof(d.data -> 'roster') = 'array' then d.data -> 'roster' else '[]'::jsonb end) r where d.id = 'main' and r ->> 'id' = who limit 1), who);
    raise exception 'NO_PRIMARY_OFFER_CONFLICT: % offers primary on % and marks it No primary - keep one of the two (nothing was saved)', v_name, bad using errcode = 'NP009';
  end if;

  -- The mode, when the same Save changed it: inside this transaction, so a refused mode (OM001-OM006, checked by
  -- set_offer_mode itself) rolls the rows above back too - days + mode are one commit or nothing.
  if p_mode is not null then
    perform public.set_offer_mode(p_period, p_mode, who);
  end if;

  return jsonb_build_object('ok', true, 'person_id', who, 'upserted', n_up, 'deleted', n_del, 'entered_by', v_by,
                            'source', v_src, 'mode', p_mode, 'np_added', coalesce((np->>'added')::int, 0),
                            'np_cleared', coalesce((np->>'cleared')::int, 0), 'np_kept', coalesce((np->>'kept')::int, 0));
end $$;
revoke all on function public.save_offers(text, jsonb, date[], uuid, text, date[], date[]) from public;
revoke all on function public.save_offers(text, jsonb, date[], uuid, text, date[], date[]) from anon;
grant execute on function public.save_offers(text, jsonb, date[], uuid, text, date[], date[]) to authenticated;
comment on function public.save_offers(text, jsonb, date[], uuid, text, date[], date[]) is 'Prompt 14 part 3a (+ Prompt 16 A7, + Prompt 28): the offer painter''s one Save - upserts + deletes (+ the no-primary days through save_no_primary when p_np_add / p_np_clear carry days, + the period mode through set_offer_mode when p_mode is given) in ONE transaction as the caller (security invoker: RLS + OF001/OF002/OF003 apply per row; nothing bypassed - a coordinator''s rows pass the policies through the transaction-local silvis.office_relay flag this function sets). entered_by / source come from the caller identity (own id / app; scheduler / email-relay; the coordinator''s profile id / office-relay - for a roster id only, OS004 otherwise); a row sent without a note keeps its note. NP009 NO_PRIMARY_OFFER_CONFLICT when a day it offers as primary / either carries a backup_only row afterwards. The client writes the audit row offers.save after ok.';

-- ---------- notifications, prefs, audit, snapshots, versions, contacts
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  type        text not null,
  title       text not null,
  message     text,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_created_idx on public.notifications(created_at desc);

create table if not exists public.notification_preferences (
  id                        uuid primary key default gen_random_uuid(),   -- Prompt 20 F1: the key (person_id was, until revision o)
  person_id                 text unique,                                  -- a surgeon's row: his roster id (null on a follower's row)
  profile_id                uuid unique references public.user_profiles(id) on delete cascade,   -- a follower's row: his profile id (Prompt 20 F1)
  schedule_updates_email    boolean not null default true,
  trade_updates_email       boolean not null default true,
  shift_reminders_email     boolean not null default true,
  trade_updates_push        boolean not null default true,                -- Prompt 30 (revision w): phone switches, independent of e-mail
  schedule_updates_push     boolean not null default true,                -- Prompt 30 (revision w)
  shift_reminders_push      boolean not null default true,                -- revision z: the day-before shift reminder, independent of e-mail
  reminder_hour_central     integer check (reminder_hour_central between 0 and 23),
  updated_at                timestamptz not null default now(),
  constraint notification_preferences_one_owner check (num_nonnulls(person_id, profile_id) = 1)
);
-- Prompt 20 F1 (followers, sql/migrations/2026-09-24-followers.sql): the same shape on an EXISTING table, where person_id was
-- the primary key. person_id becomes UNIQUE before the key moves to id (an upsert that names on_conflict=person_id keeps
-- resolving; the client's prefs save does), then nullable; profile_id is an unlinked follower's key; exactly one of the two.
alter table public.notification_preferences add column if not exists id uuid not null default gen_random_uuid();
alter table public.notification_preferences add column if not exists profile_id uuid references public.user_profiles(id) on delete cascade;
alter table public.notification_preferences drop constraint if exists notification_preferences_person_id_key;
alter table public.notification_preferences add constraint notification_preferences_person_id_key unique (person_id);
alter table public.notification_preferences drop constraint if exists notification_preferences_pkey;
alter table public.notification_preferences add constraint notification_preferences_pkey primary key (id);
alter table public.notification_preferences alter column person_id drop not null;
alter table public.notification_preferences drop constraint if exists notification_preferences_profile_id_key;
alter table public.notification_preferences add constraint notification_preferences_profile_id_key unique (profile_id);
alter table public.notification_preferences drop constraint if exists notification_preferences_one_owner;
alter table public.notification_preferences add constraint notification_preferences_one_owner
  check (num_nonnulls(person_id, profile_id) = 1);   -- a surgeon's row (person_id) or a follower's row (profile_id), never both, never neither
-- Prompt 30 (phone push, sql/migrations/2026-10-03-push-notifications.sql - report-first; applied 2026-10-03 16:30:43Z): the two phone switches on an
-- EXISTING table (constant defaults: no rewrite; every existing row - a surgeon's or a follower's - reads on). prefs_own covers them.
alter table public.notification_preferences add column if not exists trade_updates_push boolean not null default true;
alter table public.notification_preferences add column if not exists schedule_updates_push boolean not null default true;
comment on column public.notification_preferences.trade_updates_push is 'Prompt 30: phone notifications for trade proposed / accepted / declined / applied (a give included). Default on; only an explicit false opts out. Independent of trade_updates_email.';
comment on column public.notification_preferences.schedule_updates_push is 'Prompt 30: phone notifications for schedule published, manual edit, open shifts, shift taken, vacation logged, offers heads-up / frozen. Default on; only an explicit false opts out. Independent of schedule_updates_email.';
-- revision z (phone push follow-ups, sql/migrations/2026-10-20-push-followups.sql - report-first; applied 2026-10-22 04:33:15Z): the day-before shift
-- reminder's phone switch on an EXISTING table (a constant default: no rewrite; every existing row - a surgeon's or a follower's - reads
-- on). prefs_own covers it; the daily-reminder edge function reads it with the service role (its push fan-out, v10 - deployed 2026-10-22 23:18:10 UTC).
alter table public.notification_preferences add column if not exists shift_reminders_push boolean not null default true;
comment on column public.notification_preferences.shift_reminders_push is 'Revision z: phone notifications for the day-before shift reminder (daily-reminder, at reminder_hour_central). Default on; only an explicit false opts out. Independent of shift_reminders_email.';

create table if not exists public.audit_log (
  id          uuid primary key default gen_random_uuid(),
  actor_id    text,
  actor_name  text,
  action      text not null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_created_idx on public.audit_log(created_at desc);

create table if not exists public.call_schedule_snapshots (
  id                 uuid primary key default gen_random_uuid(),
  reason             text,
  data               jsonb not null,       -- { config, schedule_days[], time_off[], availability[] }
  source_updated_at  timestamptz,          -- call_schedule_data.updated_at at capture time (Davenport contract)
  created_by         text,
  created_at         timestamptz not null default now()
);
alter table public.call_schedule_snapshots add column if not exists source_updated_at timestamptz;
create index if not exists snapshots_created_idx on public.call_schedule_snapshots(created_at desc);

-- Row 'main' carries min_version/message (the refresh banner). Every other row is a per-client
-- heartbeat keyed by the auth user id (app_version, user agent, person) so the scheduler can see
-- who is on which build. Anon may read only 'main'; a signed-in member 'main' and his own row (revision am).
create table if not exists public.client_versions (
  id             text primary key,           -- 'main' or auth.uid()::text
  min_version    text,
  message        text,
  app_version    text,
  user_agent     text,
  person_id      text,
  seen_at        timestamptz,
  updated_at     timestamptz not null default now(),
  last_error     text,                       -- revision am: a crash's first line (the client strips and caps it)
  last_error_at  timestamptz                 -- revision am: the server's stamp (the trigger below), never the client's
);
alter table public.client_versions add column if not exists app_version text;
alter table public.client_versions add column if not exists user_agent text;
alter table public.client_versions add column if not exists person_id text;
alter table public.client_versions add column if not exists seen_at timestamptz;
-- Revision am (2026-12-06, sql/migrations/2026-12-06-client-error-line.sql): a crash's first line and its stamp. The line is at most
-- 200 characters (the CHECK; the client caps first). The trigger stamps last_error_at - now() when the line changes or the client
-- touches it (sends null over a stored stamp), null when the line is null - so a client can neither set nor backdate it. The
-- trigger function is not executable by the API roles (its trigger fires all the same).
alter table public.client_versions add column if not exists last_error text;
alter table public.client_versions add column if not exists last_error_at timestamptz;
alter table public.client_versions drop constraint if exists client_versions_last_error_len;
alter table public.client_versions add constraint client_versions_last_error_len check (last_error is null or char_length(last_error) <= 200);
create or replace function public.stamp_client_error_at() returns trigger language plpgsql set search_path to '' as $fn$
begin
  if tg_op = 'INSERT' then
    new.last_error_at := case when new.last_error is null then null else now() end;
  elsif new.last_error is distinct from old.last_error or new.last_error_at is distinct from old.last_error_at then
    new.last_error_at := case when new.last_error is null then null else now() end;
  end if;
  return new;
end;
$fn$;
revoke execute on function public.stamp_client_error_at() from public, anon, authenticated;
drop trigger if exists client_versions_stamp_error_at on public.client_versions;
create trigger client_versions_stamp_error_at before insert or update on public.client_versions
  for each row execute function public.stamp_client_error_at();

create table if not exists public.office_contacts (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null,
  role        text,                        -- e.g. 'Trauma coordinator'
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Office digest baseline (edge function office-notifications; service role only, no policies on purpose:
-- RLS enabled with no policy = nothing readable/writable with anon or user JWTs).
create table if not exists public.office_notification_state (
  id               text primary key,          -- 'digest_snapshot'
  snapshot         jsonb,                     -- { v, days: { day: { p, b, x } }, vacations, vacSource, window, captured_at }
  last_digest_at   timestamptz,
  last_publish_at  timestamptz,
  updated_at       timestamptz not null default now()
);

-- ---------- call pay (2026-09-27, Faraz: primary call pay is tracked in the app; sql/migrations/2026-09-27-call-pay.sql,
-- report-first; applied 2026-09-28 01:15:26Z - revision r). Authenticated only, never anon: the rates and the call-ins are pay data. The
-- 'main' settings row starts with every rate null (seed rows below) - the scheduler enters the figures in Setup > Pay rates,
-- so no rate figure is ever in this file. The client reads a missing table (404 PGRST205 / 42P01) as 'unavailable'.
-- stipend_off_ids (item 5b): the roster ids NOT paid by the call stipend (Setup > Pay rates' per-surgeon switch, default ON =
-- not listed; the list starts empty and is data the scheduler sets). silvis_pay_enabled(pid) (security definer, stable,
-- search_path public, pg_temp; EXECUTE for authenticated / service_role only) reads that list as its owner - the settings
-- read policy calls it without recursing on itself, and the guard sees the list whoever the caller is. It answers truly only
-- to the scheduler / admin, the coordinator, the person pid himself or a session with no signed-in user (auth.uid() null);
-- any other signed-in caller (viewer, follower, a surgeon asking about a colleague) gets an uninformative true - it is
-- callable over /rest/v1/rpc, and who is switched off is pay status (9/27 review). Every policy passes the caller's own id.
-- call_pay_logs_guard is security invoker (schedule_days is readable by every role) and applies to every caller:
--   PY004 PAY_READ_ONLY    the caller is the office coordinator (it reads call pay, writes none)
--   PY005 PAY_STIPEND_OFF  the person is switched off (not paid by the call stipend) - no new or edited call-in, for anyone
--   PY001 PAY_FUTURE       the day is after today in America/Chicago
--   PY002 PAY_NOT_PRIMARY  the person is not the day's primary in schedule_days (backup is never paid)
--   PY003 PAY_HOURS_OVER   more than 24 h on one call day for one person
-- The guard takes a transaction advisory lock on (person, day) before the 24 h sum (no read-then-write race); both functions pin
-- search_path. Deletes have no guard (RLS only), so a surgeon can remove his own row left behind after the day's primary changed.
-- authenticated keeps select / insert / update / delete only (TRUNCATE / REFERENCES / TRIGGER from the default privileges revoked).
-- `revoke all ... from anon`: defence in depth beyond RLS (the other authenticated-only tables rely on RLS alone) - an anon
-- request is refused outright instead of answered 200 + [].
create table if not exists public.call_pay_settings (
  id                              text primary key default 'main' check (id = 'main'),
  stipend_per_shift               numeric(10,2) check (stipend_per_shift is null or stipend_per_shift between 0 and 99999),
  weekday_callin_rate             numeric(10,2) check (weekday_callin_rate is null or weekday_callin_rate between 0 and 99999),
  weekend_holiday_callin_rate     numeric(10,2) check (weekend_holiday_callin_rate is null or weekend_holiday_callin_rate between 0 and 99999),
  activation_rate                 numeric(10,2) check (activation_rate is null or activation_rate between 0 and 99999),
  activation_unit                 text not null default 'hour' check (activation_unit in ('hour','activation')),
  weekend_days                    jsonb not null default '["Sat","Sun"]'::jsonb check (jsonb_typeof(weekend_days) = 'array' and weekend_days <@ '["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]'::jsonb),
  holiday_unit_days_are_holidays  boolean not null default true,
  callin_required_weekday         boolean not null default true,
  callin_required_weekend_holiday boolean not null default true,
  stipend_off_ids                 jsonb not null default '[]'::jsonb check (case when jsonb_typeof(stipend_off_ids) = 'array' then not jsonb_path_exists(stipend_off_ids, 'strict $[*] ? (@.type() != "string" || @ == "")') else false end),
  updated_by                      text,
  updated_at                      timestamptz not null default now()
);

-- re-run over an older (pre-5b) call_pay_settings, e.g. a scratch database: create table if not exists skipped it - add the column
alter table public.call_pay_settings add column if not exists stipend_off_ids jsonb not null default '[]'::jsonb check (case when jsonb_typeof(stipend_off_ids) = 'array' then not jsonb_path_exists(stipend_off_ids, 'strict $[*] ? (@.type() != "string" || @ == "")') else false end);

create table if not exists public.call_pay_logs (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  person_id   text not null,
  hours       numeric(5,2) not null default 0 check (hours >= 0 and hours <= 24 and hours * 4 = trunc(hours * 4)),
  note        text check (note is null or (char_length(note) <= 200 and note !~ '@' and note !~ '[0-9]{3}[^0-9]?[0-9]{3}[^0-9]?[0-9]{4}')),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists call_pay_logs_person_day_idx on public.call_pay_logs(person_id, day);

create or replace function public.silvis_pay_enabled(pid text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select pid is not null and (
    not coalesce(auth.uid() is null or public.silvis_is_sched() or public.silvis_is_coord() or pid = public.silvis_person_id(), false)
    or not exists (select 1 from public.call_pay_settings s where s.stipend_off_ids ? pid));
$$;
revoke execute on function public.silvis_pay_enabled(text) from public;
revoke execute on function public.silvis_pay_enabled(text) from anon;
grant execute on function public.silvis_pay_enabled(text) to authenticated;
grant execute on function public.silvis_pay_enabled(text) to service_role;

-- revision ae (sql/migrations/2026-12-04-day-cover-swap.sql - report-first; applied 2026-12-05 01:15:58Z; Prompt 44, Faraz 12/4): the 2026-09-27 body
-- again, byte for byte - PY002 passes the day's primary only: a day cover is paid the stipend and logs no call-in.
create or replace function public.call_pay_logs_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  today_c date := (now() at time zone 'America/Chicago')::date;
  others  numeric;
begin
  if public.silvis_is_coord() then
    raise exception 'PAY_READ_ONLY: the office reads call pay and writes none - a call-in is logged by the surgeon or the scheduler' using errcode = 'PY004';
  end if;
  if not public.silvis_pay_enabled(new.person_id) then
    raise exception 'PAY_STIPEND_OFF: % is not paid by the call stipend - no call-in is logged for him (switched off in Setup > Pay rates)', new.person_id using errcode = 'PY005';
  end if;
  if new.day > today_c then
    raise exception 'PAY_FUTURE: % is after today (%) in Central time - a call-in is logged once it happened', new.day, today_c using errcode = 'PY001';
  end if;
  if not exists (select 1 from public.schedule_days d where d.day = new.day and d.primary_id = new.person_id) then
    raise exception 'PAY_NOT_PRIMARY: % is not the primary on % - call pay is logged for the primary only', new.person_id, new.day using errcode = 'PY002';
  end if;
  -- one writer per person and day at a time: two concurrent call-ins cannot both pass the 24 h sum (read-then-write)
  perform pg_advisory_xact_lock(hashtext('call_pay:' || new.person_id || ':' || new.day::text));
  select coalesce(sum(l.hours), 0) into others
    from public.call_pay_logs l
   where l.person_id = new.person_id and l.day = new.day and l.id is distinct from new.id;
  if others + new.hours > 24 then
    raise exception 'PAY_HOURS_OVER: % already has % h logged on % - one call day holds at most 24 h', new.person_id, others, new.day using errcode = 'PY003';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(public.silvis_person_id(), auth.uid()::text, new.created_by);
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists call_pay_logs_guard_trg on public.call_pay_logs;
create trigger call_pay_logs_guard_trg
  before insert or update on public.call_pay_logs
  for each row execute function public.call_pay_logs_guard();

create or replace function public.call_pay_settings_touch() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(public.silvis_person_id(), auth.uid()::text, new.updated_by);
  return new;
end $$;
drop trigger if exists call_pay_settings_touch_trg on public.call_pay_settings;
create trigger call_pay_settings_touch_trg
  before insert or update on public.call_pay_settings
  for each row execute function public.call_pay_settings_touch();

revoke all on table public.call_pay_settings from anon;
revoke all on table public.call_pay_logs from anon;
revoke truncate, references, trigger on table public.call_pay_settings from authenticated;
revoke truncate, references, trigger on table public.call_pay_logs from authenticated;
grant select, insert, update, delete on table public.call_pay_settings to authenticated;
grant select, insert, update, delete on table public.call_pay_logs to authenticated;

-- ---------- APP call days (Prompt 29, revision v; sql/migrations/2026-10-02-app-call-days.sql - report-first; applied 2026-10-02 19:19:27Z)
-- Faraz 10/1: the APPs put themselves on call days - any day; ONE APP per day; everyone signed in sees it, not the ?public=1 page;
-- no e-mails, the Activity log only. One row per day (day is the primary key - the database enforces one APP per day). Read by every
-- signed-in role (app_call_days_read below), never anon: not in the read_all loop and anon's table privileges revoked, so an anon
-- request is refused (401 / 403) instead of answered 200 + []. authenticated keeps SELECT only - save_app_days() (security definer,
-- the table owner) is the only write path, so a direct INSERT / UPDATE / DELETE is 42501. Deleting the account removes its days
-- (on delete cascade); the audit_log keeps the history. Not part of the blob, snapshots, the data export or a factory reset.
-- save_app_days refusals (all before any write; custom SQLSTATEs, HTTP 400 through PostgREST):
--   AP001 APP_DAY_NOT_ALLOWED   no signed-in user / neither an APP nor the scheduler; the scheduler named no APP
--   AP002 APP_DAY_NOT_YOURS     an APP names another profile / sends p_replace / removes a day another APP holds
--   AP003 APP_DAY_NOT_APP       an add for a profile that is not a current APP (the scheduler too; clears stay allowed)
--   AP004 APP_DAY_BAD_DAY       an empty day, a day that is not a calendar day (infinity), more than 400 days in one save,
--                               a day both added and removed
--   AP005 APP_DAY_TAKEN         an add on a day another APP holds (without p_replace)
--   AP006 APP_DAY_PAST          a day before today (Central) - the APP only, adds and removals; the scheduler is exempt
--   AP007 APP_DAY_STALE         the scheduler removes a day another profile holds (a stale picture)
-- Revision ac (Prompt 35, the block below) re-keys the table to (day, shift_type, profile_id) and replaces app_call_names and save_app_days:
-- the list above is Prompt 29's; revision ac's block lists its own refusals.
create table if not exists public.app_call_days (
  day         date primary key check (isfinite(day)),                                  -- one APP per day: the database enforces it (never infinity)
  profile_id  uuid not null references public.user_profiles(id) on delete cascade,     -- deleting the account removes its days
  source      text not null check (source in ('app', 'scheduler')),                    -- the APP itself / the scheduler for an APP
  created_by  uuid,                                                                    -- auth.uid() of the writer (no FK: a deleted scheduler account touches nothing)
  created_at  timestamptz not null default now()
);
create index if not exists app_call_days_profile_idx on public.app_call_days (profile_id, day);
revoke all on table public.app_call_days from anon;
revoke all on table public.app_call_days from authenticated;
grant select on table public.app_call_days to authenticated;
comment on table public.app_call_days is 'Prompt 29 (Faraz 10/1): the APP on call per day - ONE APP per day (day is the primary key). Read by every signed-in role, never anon (no anon policy, anon privileges revoked); written only through save_app_days() (authenticated holds SELECT only). Deleting the account removes its days (on delete cascade); the audit_log keeps the history.';

-- ---------- APP shifts and APP vacations (Prompt 35, revision ac; sql/migrations/2026-11-17-app-shifts.sql - report-first; applied 2026-11-18 03:04:10Z)
-- Faraz 11/17: the APPs put themselves on shifts that have hours and enter their own vacations. Shift types are Setup data
-- (groupRules.appShiftTypes; absent = Inbox 07:00-17:00 Mon-Fri, not on holidays, perDay 1 - helpers.js APP_SHIFT_TYPES_DEFAULT); perDay
-- (how many APPs may hold a shift on one day) is enforced here, in save_app_days. app_call_days keeps Prompt 29's read policy, grants and
-- cascade, gains shift_type and the key (day, shift_type, profile_id). app_time_off holds the APPs' vacations: read by every signed-in role
-- (app_time_off_read below), never anon (anon's privileges revoked; not in the read_all loop); authenticated keeps SELECT only -
-- save_app_vacations() (security definer, the table owner) is the only write path. Neither table is part of the blob, snapshots, the
-- data export or a factory reset. A shift of type T on day D runs from T.start on D to T.end (the next day when end < start; 24 hours
-- when end = start, Central wall clock; minutes from 2000-01-01 counted as bigint); two shifts of one APP overlap when their spans share a minute; a shift conflicts with a vacation
-- when its span reaches into a vacation day; a holiday is a day of a stored holiday unit (call_schedule_data.data.holidays.units).
-- save_app_days refusals (all before any write; custom SQLSTATEs, HTTP 400 through PostgREST):
--   AP001 APP_DAY_NOT_ALLOWED   no signed-in user / neither an APP nor the scheduler; the scheduler named no APP
--   AP002 APP_DAY_NOT_YOURS     an APP names another profile / sends p_replace / removes a shift another APP holds
--   AP003 APP_DAY_NOT_APP       an add for a profile that is not a current APP (the scheduler too; clears stay allowed)
--   AP004 APP_DAY_BAD_DAY       not a list, an item that is not {day, type}, not a calendar day, more than 400 shifts in one save, a
--                               shift both added and removed, a change naming no shift or the same APP twice
--   AP005 APP_DAY_TAKEN         an add on a shift other APPs already fill (perDay; the APP a change takes over from does not count)
--   AP006 APP_DAY_PAST          a day before today (Central) - the APP only, adds and removals; the scheduler is exempt
--   AP007 APP_DAY_STALE         the scheduler removes a shift another profile holds, or a change from an APP that no longer holds it
--                               or to an APP that already holds it
--   AP008 APP_DAY_NO_SHIFT     an unknown or retired type, a weekday the type does not run, a holiday it does not run on
--   AP009 APP_DAY_OVERLAP       two shifts of one APP overlapping (added against added or kept)
--   AP010 APP_DAY_VACATION      an added shift reaching into one of the APP's vacation days
-- save_app_vacations refusals (all before any write):
--   AV001 APP_VACATION_NOT_ALLOWED  no signed-in user / not an APP, the scheduler or the office; no APP named
--   AV002 APP_VACATION_NOT_YOURS    an APP names another profile
--   AV003 APP_VACATION_NOT_APP      an add for a profile that is not a current APP
--   AV004 APP_VACATION_BAD_RANGE    not a list, an item that is not {start, end}, an empty id, more than 50, not a calendar day, an end
--                                   before the start, longer than a year, two adds overlapping
--   AV005 APP_VACATION_ON_SHIFT     a vacation reaching any minute of one of the APP's own shifts (remove the shift first)
--   AV006 APP_VACATION_PAST         removing (or changing) a vacation that has started - everyone but the scheduler
--   AV007 APP_VACATION_STALE        an id that is gone or is not that APP's
--   AV008 APP_VACATION_OVERLAP      an add touching a vacation the APP keeps (an equal one is kept, not refused)
-- (0) the guard: Prompt 29's rows are whole call days, not typed shifts - never type them here
do $$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.app_call_days'::regclass and a.attname = 'shift_type' and not a.attisdropped)
     and exists (select 1 from public.app_call_days) then
    raise exception 'APP_SHIFTS_MIGRATION: app_call_days holds % Prompt 29 call day(s) - nothing was changed; export them (select * from public.app_call_days order by day;), clear them in the day editor, then run this file again',
      (select count(*) from public.app_call_days);
  end if;
end $$;

-- (1) app_call_days: one row per APP per shift per day; perDay is save_app_days' count, not the key
alter table public.app_call_days add column if not exists shift_type text not null;
alter table public.app_call_days drop constraint if exists app_call_days_shift_type_shape;
alter table public.app_call_days add constraint app_call_days_shift_type_shape check (shift_type ~ '^[a-z][a-z0-9-]{0,23}$');
alter table public.app_call_days drop constraint if exists app_call_days_pkey;
alter table public.app_call_days add constraint app_call_days_pkey primary key (day, shift_type, profile_id);
comment on table public.app_call_days is 'Prompt 29 (Faraz 10/1) / revision ac (Prompt 35, Faraz 11/17): the APP shifts - one row per APP per shift type per day (primary key day, shift_type, profile_id); how many APPs a shift may hold on one day is its type''s perDay (groupRules.appShiftTypes), counted by save_app_days. Read by every signed-in role, never anon (no anon policy, anon privileges revoked); written only through save_app_days() (authenticated holds SELECT only). Deleting the account removes its shifts (on delete cascade); the audit_log keeps the history.';

-- (2) app_time_off: the APPs' vacations - never in time_off, which anon reads
create table if not exists public.app_time_off (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.user_profiles(id) on delete cascade,     -- deleting the account removes its vacations
  start_date  date not null check (isfinite(start_date)),
  end_date    date not null check (isfinite(end_date)),
  source      text not null check (source in ('app', 'scheduler', 'office')),          -- the APP itself / the scheduler / the office coordinator
  created_by  uuid,                                                                    -- auth.uid() of the writer (no FK)
  created_at  timestamptz not null default now(),
  constraint app_time_off_range check (end_date >= start_date and end_date - start_date <= 365)
);
create index if not exists app_time_off_profile_idx on public.app_time_off (profile_id, start_date);
revoke all on table public.app_time_off from anon;
revoke all on table public.app_time_off from authenticated;
grant select on table public.app_time_off to authenticated;
comment on table public.app_time_off is 'Revision ac (Prompt 35, Faraz 11/17): the APPs'' vacations - self-entered, no approval; the scheduler and the office coordinator for any APP. Read by every signed-in role, never anon (no anon policy, anon privileges revoked; time_off stays the surgeons'' and anon-readable); written only through save_app_vacations() (authenticated holds SELECT only). Deleting the account removes its vacations (on delete cascade).';

-- (3) the shift types the database reads: groupRules.appShiftTypes of the blob it is given (absent / not a list = the one decided type)
create or replace function public.silvis_app_shift_types(p_data jsonb)
returns table (id text, label text, start_min int, end_min int, weekdays int[], holidays boolean, per_day int, retired boolean)
language sql immutable security invoker set search_path = public, pg_temp as $$
  with list as (
    select case when jsonb_typeof(p_data #> '{groupRules,appShiftTypes}') = 'array' then p_data #> '{groupRules,appShiftTypes}'
                else '[{"id":"inbox","label":"Inbox","start":"07:00","end":"17:00","weekdays":[1,2,3,4,5],"holidays":false,"perDay":1}]'::jsonb end as l
  ),
  valid as (
    select e.t, e.ord
      from list, jsonb_array_elements(list.l) with ordinality as e(t, ord)
     where jsonb_typeof(e.t) = 'object'
       and jsonb_typeof(e.t -> 'id') = 'string' and (e.t ->> 'id') ~ '^[a-z][a-z0-9-]{0,23}$'
       and jsonb_typeof(e.t -> 'start') = 'string' and (e.t ->> 'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       and jsonb_typeof(e.t -> 'end') = 'string' and (e.t ->> 'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       and jsonb_typeof(e.t -> 'weekdays') = 'array' and jsonb_array_length(e.t -> 'weekdays') > 0
       and not exists (select 1 from jsonb_array_elements(e.t -> 'weekdays') w
                        where jsonb_typeof(w) <> 'number' or (w #>> '{}')::numeric not in (0, 1, 2, 3, 4, 5, 6))
  ),
  firsts as (
    select distinct on (v.t ->> 'id') v.t, v.ord from valid v order by v.t ->> 'id', v.ord
  )
  select f.t ->> 'id',
         coalesce(nullif(btrim(case when jsonb_typeof(f.t -> 'label') = 'string' then f.t ->> 'label' end), ''), f.t ->> 'id'),
         split_part(f.t ->> 'start', ':', 1)::int * 60 + split_part(f.t ->> 'start', ':', 2)::int,
         split_part(f.t ->> 'end', ':', 1)::int * 60 + split_part(f.t ->> 'end', ':', 2)::int,
         (select array_agg(distinct (w #>> '{}')::numeric::int order by (w #>> '{}')::numeric::int) from jsonb_array_elements(f.t -> 'weekdays') w),
         coalesce(f.t -> 'holidays' = 'true'::jsonb, false),
         case when jsonb_typeof(f.t -> 'perDay') = 'number' and (f.t ->> 'perDay')::numeric = trunc((f.t ->> 'perDay')::numeric)
                   and (f.t ->> 'perDay')::numeric between 1 and 20 then (f.t ->> 'perDay')::numeric::int else 1 end,
         coalesce(f.t -> 'retired' = 'true'::jsonb, false)
    from firsts f
   order by f.ord;
$$;
revoke all on function public.silvis_app_shift_types(jsonb) from public;
revoke all on function public.silvis_app_shift_types(jsonb) from anon;
revoke all on function public.silvis_app_shift_types(jsonb) from authenticated;
grant execute on function public.silvis_app_shift_types(jsonb) to service_role;
comment on function public.silvis_app_shift_types(jsonb) is 'Revision ac (Prompt 35): the APP shift types of a blob - groupRules.appShiftTypes; absent or not a list = the one decided type (Inbox 07:00-17:00 Mon-Fri, not on holidays, perDay 1 - helpers.js APP_SHIFT_TYPES_DEFAULT). One row per valid entry (id ^[a-z][a-z0-9-]{0,23}$, start / end HH:MM, a non-empty weekdays list of 0-6 with 0 = Sunday; the first entry of an id wins; label = the trimmed label, else the id; holidays only when exactly true; perDay a whole number 1-20, else 1; retired only when exactly true). Minutes from midnight; end = start is 24 hours, end < start ends the next day. Internal: EXECUTE for the service role only; save_app_days and save_app_vacations call it as their owner.';

-- (4) save_app_days, re-created with typed shifts: the old date-list signature is dropped (an old build is refused, never an untyped row)
drop function if exists public.save_app_days(uuid, date[], date[], boolean);
create or replace function public.save_app_days(p_profile uuid, p_add jsonb, p_clear jsonb, p_replace uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me        uuid := auth.uid();
  sched     boolean := public.silvis_is_sched();
  c_app     boolean := public.silvis_is_app();
  who       uuid := p_profile;
  today_c   date := (now() at time zone 'America/Chicago')::date;
  blob      jsonb;
  a_day     date[];
  a_type    text[];
  c_day     date[];
  c_type    text[];
  t_app     boolean;
  t_name    text;
  r_name    text;
  v_src     text;
  bad       text;
  ins       jsonb := '[]'::jsonb;
  del       jsonb := '[]'::jsonb;
  replaced  jsonb := '[]'::jsonb;
  v_sum     text;
begin
  if me is null or (not sched and not c_app) then
    raise exception 'APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift' using errcode = 'AP001';
  end if;
  if who is null and c_app then who := me; end if;
  if who is null then
    raise exception 'APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)' using errcode = 'AP001';
  end if;
  if not sched and who <> me then
    raise exception 'APP_DAY_NOT_YOURS: an APP adds or removes only their own shifts - ask the scheduler' using errcode = 'AP002';
  end if;
  if p_replace is not null and not sched then
    raise exception 'APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a shift' using errcode = 'AP002';
  end if;
  -- the lists: JSON arrays of {"day": "YYYY-MM-DD", "type": "<shift type id>"}
  if (p_add is not null and jsonb_typeof(p_add) <> 'array') or (p_clear is not null and jsonb_typeof(p_clear) <> 'array') then
    raise exception 'APP_DAY_BAD_DAY: the shifts must come as a list - nothing was saved' using errcode = 'AP004';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_add, '[]'::jsonb) || coalesce(p_clear, '[]'::jsonb)) x
              where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'day') is distinct from 'string'
                 or jsonb_typeof(x -> 'type') is distinct from 'string' or (x ->> 'type') !~ '^[a-z][a-z0-9-]{0,23}$') then
    raise exception 'APP_DAY_BAD_DAY: a shift in the list is not a day and a shift type - nothing was saved' using errcode = 'AP004';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_add, '[]'::jsonb) || coalesce(p_clear, '[]'::jsonb)) x
              where (x ->> 'day') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    raise exception 'APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved' using errcode = 'AP004';
  end if;
  if coalesce(jsonb_array_length(p_add), 0) + coalesce(jsonb_array_length(p_clear), 0) > 400 then
    raise exception 'APP_DAY_BAD_DAY: at most 400 shifts in one save - nothing was saved' using errcode = 'AP004';
  end if;
  begin
    select coalesce(array_agg(s.d order by s.d, s.t), '{}'), coalesce(array_agg(s.t order by s.d, s.t), '{}') into a_day, a_type
      from (select distinct (x ->> 'day')::date as d, x ->> 'type' as t from jsonb_array_elements(coalesce(p_add, '[]'::jsonb)) x) s;
    select coalesce(array_agg(s.d order by s.d, s.t), '{}'), coalesce(array_agg(s.t order by s.d, s.t), '{}') into c_day, c_type
      from (select distinct (x ->> 'day')::date as d, x ->> 'type' as t from jsonb_array_elements(coalesce(p_clear, '[]'::jsonb)) x) s;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved' using errcode = 'AP004';
  end;
  select string_agg(to_char(a.d, 'FMMM/FMDD') || ' ' || a.t, ', ' order by a.d, a.t) into bad
    from unnest(a_day, a_type) a(d, t)
   where exists (select 1 from unnest(c_day, c_type) c(d, t) where c.d = a.d and c.t = a.t);
  if bad is not null then
    raise exception 'APP_DAY_BAD_DAY: % is both added and removed in one save - nothing was saved', bad using errcode = 'AP004';
  end if;
  if p_replace is not null and (p_replace = who or cardinality(a_day) = 0) then
    raise exception 'APP_DAY_BAD_DAY: a change takes a shift over from another APP - name the shift and that APP (nothing was saved)' using errcode = 'AP004';
  end if;
  select (p.is_app and p.role = 'viewer' and p.person_id is null), nullif(btrim(p.display_name), '')
    into t_app, t_name from public.user_profiles p where p.id = who;
  if cardinality(a_day) > 0 and not coalesce(t_app, false) then
    raise exception 'APP_DAY_NOT_APP: % is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)', coalesce(t_name, 'that account') using errcode = 'AP003';
  end if;
  -- One APP write at a time - shifts AND vacations (save_app_vacations takes the same lock): every read below sees the other's commit.
  perform pg_advisory_xact_lock(hashtext('app_call_days:save'));
  if not sched then
    select string_agg(to_char(x.d, 'FMMM/FMDD'), ', ' order by x.d) into bad
      from (select distinct d from unnest(a_day || c_day) d where d < today_c) x;
    if bad is not null then
      raise exception 'APP_DAY_PAST: % is before today (%) in Central time - a past day stays as it was', bad, to_char(today_c, 'FMMM/FMDD') using errcode = 'AP006';
    end if;
  end if;
  select c.data into blob from public.call_schedule_data c where c.id = 'main';
  -- every added shift's type: known, not retired, running that weekday and - unless it runs on holidays - not on a holiday unit's day
  select string_agg(x.msg, ', ' order by x.d, x.t) into bad
    from (select a.d, a.t,
                 case when st.id is null then 'there is no ' || a.t || ' shift type'
                      when st.retired then 'the ' || a.t || ' shift is retired'
                      when not (extract(dow from a.d)::int = any(st.weekdays))
                        then to_char(a.d, 'FMMM/FMDD') || ' is a ' || trim(to_char(a.d, 'Day')) || ' (' || st.label || ' does not run that day)'
                      when not st.holidays and exists (
                        select 1
                          from jsonb_each(case when jsonb_typeof(blob #> '{holidays,units}') = 'object' then blob #> '{holidays,units}' else '{}'::jsonb end) y(k, v),
                               jsonb_array_elements(case when jsonb_typeof(y.v) = 'array' then y.v else '[]'::jsonb end) u,
                               jsonb_array_elements(case when jsonb_typeof(u) = 'object' and jsonb_typeof(u -> 'days') = 'array' then u -> 'days' else '[]'::jsonb end) hd
                         where hd = to_jsonb(to_char(a.d, 'YYYY-MM-DD')))
                        then to_char(a.d, 'FMMM/FMDD') || ' is a holiday (' || st.label || ' does not run on holidays)'
                 end as msg
            from unnest(a_day, a_type) a(d, t)
            left join public.silvis_app_shift_types(blob) st on st.id = a.t) x
   where x.msg is not null;
  if bad is not null then
    raise exception 'APP_DAY_NO_SHIFT: % - nothing was saved', bad using errcode = 'AP008';
  end if;
  -- a clear names the APP's own shift: one that another APP holds instead (and this one does not) is a stale picture
  select string_agg(to_char(c.d, 'FMMM/FMDD') || ' ' || c.t || ' is ' || h.names || ' shift', ', ' order by c.d, c.t)
    into bad
    from unnest(c_day, c_type) c(d, t)
    cross join lateral (select string_agg(coalesce(nullif(btrim(p.display_name), ''), 'another APP') || '''s', ' and '
                                          order by coalesce(nullif(btrim(p.display_name), ''), 'another APP')) as names
                          from public.app_call_days x left join public.user_profiles p on p.id = x.profile_id
                         where x.day = c.d and x.shift_type = c.t and x.profile_id <> who) h
   where h.names is not null
     and not exists (select 1 from public.app_call_days x where x.day = c.d and x.shift_type = c.t and x.profile_id = who);
  if bad is not null then
    if sched then
      raise exception 'APP_DAY_STALE: % - reload the calendar (nothing was saved)', bad using errcode = 'AP007';
    end if;
    raise exception 'APP_DAY_NOT_YOURS: % - only that APP or the scheduler can remove it (nothing was saved)', bad using errcode = 'AP002';
  end if;
  -- the scheduler's change: the APP it takes over from must still hold every shift added
  if p_replace is not null then
    select nullif(btrim(p.display_name), '') into r_name from public.user_profiles p where p.id = p_replace;
    select string_agg(to_char(a.d, 'FMMM/FMDD') || ' ' || a.t, ', ' order by a.d, a.t) into bad
      from unnest(a_day, a_type) a(d, t)
     where not exists (select 1 from public.app_call_days x where x.day = a.d and x.shift_type = a.t and x.profile_id = p_replace);
    if bad is not null then
      raise exception 'APP_DAY_STALE: % is no longer %''s shift - reload the calendar (nothing was saved)', bad, coalesce(r_name, 'another APP') using errcode = 'AP007';
    end if;
    -- ... and the APP it gives the shift to must not hold it already (a fresh picture never sends that; it would delete the other
    -- holder's row with nothing inserted - and no audit row)
    select string_agg(to_char(a.d, 'FMMM/FMDD') || ' ' || a.t, ', ' order by a.d, a.t) into bad
      from unnest(a_day, a_type) a(d, t)
     where exists (select 1 from public.app_call_days x where x.day = a.d and x.shift_type = a.t and x.profile_id = who);
    if bad is not null then
      raise exception 'APP_DAY_STALE: % is already %''s shift - reload the calendar (nothing was saved)', bad, coalesce(t_name, 'the APP') using errcode = 'AP007';
    end if;
  end if;
  -- perDay: an added shift that other APPs already fill (the one taken over from does not count) is refused, naming them
  select string_agg(to_char(a.d, 'FMMM/FMDD') || ' ' || a.t || ' already has ' || h.names
                    || case when st.per_day > 1 then ' (' || st.per_day || ' a day)' else '' end, '; ' order by a.d, a.t)
    into bad
    from unnest(a_day, a_type) a(d, t)
    join public.silvis_app_shift_types(blob) st on st.id = a.t
    cross join lateral (select count(*) as n,
                               string_agg(coalesce(nullif(btrim(p.display_name), ''), 'another APP'), ' and '
                                          order by coalesce(nullif(btrim(p.display_name), ''), 'another APP')) as names
                          from public.app_call_days x left join public.user_profiles p on p.id = x.profile_id
                         where x.day = a.d and x.shift_type = a.t and x.profile_id <> who and x.profile_id is distinct from p_replace) h
   where h.n >= st.per_day
     and not exists (select 1 from public.app_call_days x where x.day = a.d and x.shift_type = a.t and x.profile_id = who);
  if bad is not null then
    raise exception 'APP_DAY_TAKEN: % - nothing was saved', bad using errcode = 'AP005';
  end if;
  -- an added shift reaching into one of the APP's own vacation days (any minute of it) is refused
  select string_agg(to_char(x.d, 'FMMM/FMDD') || ' ' || x.t, ', ' order by x.d, x.t) into bad
    from (select distinct a.d, a.t
            from unnest(a_day, a_type) a(d, t)
            join public.silvis_app_shift_types(blob) st on st.id = a.t
            join public.app_time_off v on v.profile_id = who
           where (a.d - date '2000-01-01')::bigint * 1440 + st.start_min < (v.end_date - date '2000-01-01' + 1)::bigint * 1440
             and (v.start_date - date '2000-01-01')::bigint * 1440 < (a.d - date '2000-01-01')::bigint * 1440 + st.start_min
                   + case when st.end_min > st.start_min then st.end_min - st.start_min else st.end_min - st.start_min + 1440 end) x;
  if bad is not null then
    raise exception 'APP_DAY_VACATION: % is on %''s vacation - change the vacation first (nothing was saved)', bad, coalesce(t_name, 'the APP') using errcode = 'AP010';
  end if;
  -- two shifts of one APP may not overlap: the added ones against each other and against the shifts the APP keeps
  -- (a kept row whose type the blob no longer lists counts as its whole calendar day)
  with mine as (
    select a.d, a.t, true as added from unnest(a_day, a_type) a(d, t)
    union all
    select x.day, x.shift_type, false from public.app_call_days x
     where x.profile_id = who
       and not exists (select 1 from unnest(c_day, c_type) c(d, t) where c.d = x.day and c.t = x.shift_type)
       and not exists (select 1 from unnest(a_day, a_type) a(d, t) where a.d = x.day and a.t = x.shift_type)
  ),
  iv as (
    select m.d, m.t, m.added,
           (m.d - date '2000-01-01')::bigint * 1440 + coalesce(st.start_min, 0) as s,
           (m.d - date '2000-01-01')::bigint * 1440 + coalesce(st.start_min, 0)
             + coalesce(case when st.end_min > st.start_min then st.end_min - st.start_min else st.end_min - st.start_min + 1440 end, 1440) as e
      from mine m left join public.silvis_app_shift_types(blob) st on st.id = m.t
  )
  select string_agg(to_char(p.d, 'FMMM/FMDD') || ' ' || p.t || ' overlaps ' || to_char(q.d, 'FMMM/FMDD') || ' ' || q.t, ', ' order by p.d, p.t, q.d, q.t)
    into bad
    from iv p join iv q on p.added and (q.d, q.t) <> (p.d, p.t) and (not q.added or (p.d, p.t) < (q.d, q.t)) and p.s < q.e and q.s < p.e;
  if bad is not null then
    raise exception 'APP_DAY_OVERLAP: % - one APP holds one shift at a time (nothing was saved)', bad using errcode = 'AP009';
  end if;

  v_src := case when who = me then 'app' else 'scheduler' end;
  if p_replace is not null then
    with d as (
      delete from public.app_call_days x using unnest(a_day, a_type) a(d, t)
       where x.day = a.d and x.shift_type = a.t and x.profile_id = p_replace
      returning x.day, x.shift_type
    ) select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'type', d.shift_type, 'profile_id', p_replace, 'name', coalesce(r_name, 'another APP')) order by d.day, d.shift_type), '[]'::jsonb)
        into replaced from d;
  end if;
  with d as (
    delete from public.app_call_days x using unnest(c_day, c_type) c(d, t)
     where x.day = c.d and x.shift_type = c.t and x.profile_id = who
    returning x.day, x.shift_type
  ) select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'type', d.shift_type) order by d.day, d.shift_type), '[]'::jsonb) into del from d;
  with i as (
    insert into public.app_call_days (day, shift_type, profile_id, source, created_by)
    select a.d, a.t, who, v_src, me from unnest(a_day, a_type) a(d, t)
    on conflict (day, shift_type, profile_id) do nothing
    returning day, shift_type
  ) select coalesce(jsonb_agg(jsonb_build_object('day', i.day, 'type', i.shift_type) order by i.day, i.shift_type), '[]'::jsonb) into ins from i;
  -- defence in depth (the lock makes it unreachable through this function): no shift this save inserted may now hold more APPs than
  -- its perDay (a shift the APP already held is not counted again: a perDay lowered in Setup keeps a day's holders)
  if exists (select 1 from jsonb_array_elements(ins) x join public.silvis_app_shift_types(blob) st on st.id = x ->> 'type'
              where (select count(*) from public.app_call_days d where d.day = (x ->> 'day')::date and d.shift_type = x ->> 'type') > st.per_day) then
    raise exception 'APP_DAY_TAKEN: a shift filled up during this save - reload and try again (nothing was saved)' using errcode = 'AP005';
  end if;

  if jsonb_array_length(ins) + jsonb_array_length(del) > 0 then
    v_sum := coalesce(t_name, 'APP') || ': ' || concat_ws('; ',
      (select string_agg(g.txt, '; ' order by g.first_day, g.t)
         from (select x ->> 'type' as t, min((x ->> 'day')::date) as first_day,
                      (x ->> 'type') || ' ' || string_agg(to_char((x ->> 'day')::date, 'FMMM/FMDD')
                        || coalesce(' (was ' || (select r ->> 'name' from jsonb_array_elements(replaced) r
                                                  where r ->> 'day' = x ->> 'day' and r ->> 'type' = x ->> 'type' limit 1) || ')', ''),
                        ', ' order by (x ->> 'day')::date) as txt
                 from jsonb_array_elements(ins) x group by x ->> 'type') g),
      (select string_agg('removed ' || g.txt, '; ' order by g.first_day, g.t)
         from (select x ->> 'type' as t, min((x ->> 'day')::date) as first_day,
                      (x ->> 'type') || ' ' || string_agg(to_char((x ->> 'day')::date, 'FMMM/FMDD'), ', ' order by (x ->> 'day')::date) as txt
                 from jsonb_array_elements(del) x group by x ->> 'type') g));
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (coalesce(public.silvis_person_id(), me::text),
            coalesce((select nullif(btrim(u.display_name), '') from public.user_profiles u where u.id = me),
                     (select r ->> 'name' from public.call_schedule_data c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) r
                       where c.id = 'main' and r ->> 'id' = public.silvis_person_id() limit 1),
                     'Unknown'),
            'appdays.save',
            jsonb_build_object('summary', v_sum, 'profile_id', who, 'added', ins, 'removed', del, 'replaced', replaced, 'source', v_src));
  end if;
  return jsonb_build_object('ok', true, 'profile_id', who, 'added', jsonb_array_length(ins), 'removed', jsonb_array_length(del),
                            'kept', cardinality(a_day) - jsonb_array_length(ins), 'absent', cardinality(c_day) - jsonb_array_length(del),
                            'replaced', jsonb_array_length(replaced), 'source', v_src, 'audit', jsonb_array_length(ins) + jsonb_array_length(del) > 0);
end $$;
revoke all on function public.save_app_days(uuid, jsonb, jsonb, uuid) from public;
revoke all on function public.save_app_days(uuid, jsonb, jsonb, uuid) from anon;
grant execute on function public.save_app_days(uuid, jsonb, jsonb, uuid) to authenticated;
comment on function public.save_app_days(uuid, jsonb, jsonb, uuid) is 'Prompt 29 / revision ac (Prompt 35): the only write path into app_call_days - typed shifts, the lists JSON arrays of {day, type}. An APP for its own profile, the scheduler (admin / scheduler) for any APP (adds) or any holder (clears; p_replace = the APP a change takes a shift over from). All or nothing; refusals before any write: AP001 APP_DAY_NOT_ALLOWED, AP002 APP_DAY_NOT_YOURS, AP003 APP_DAY_NOT_APP, AP004 APP_DAY_BAD_DAY, AP005 APP_DAY_TAKEN (perDay), AP006 APP_DAY_PAST (not the scheduler), AP007 APP_DAY_STALE, AP008 APP_DAY_NO_SHIFT (type, weekday, holiday, retired), AP009 APP_DAY_OVERLAP, AP010 APP_DAY_VACATION. Writes one appdays.save audit row per Save that changed something (the client writes none); no notification row, no e-mail.';

-- (5) save_app_vacations: the only write path into app_time_off
create or replace function public.save_app_vacations(p_profile uuid, p_add jsonb, p_remove uuid[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  me        uuid := auth.uid();
  sched     boolean := public.silvis_is_sched();
  coord     boolean := public.silvis_is_coord();
  c_app     boolean := public.silvis_is_app();
  who       uuid := p_profile;
  today_c   date := (now() at time zone 'America/Chicago')::date;
  blob      jsonb;
  a_s       date[];
  a_e       date[];
  rm        uuid[];
  t_app     boolean;
  t_name    text;
  v_src     text;
  bad       text;
  ins       jsonb := '[]'::jsonb;
  del       jsonb := '[]'::jsonb;
  n_kept    int := 0;
  v_sum     text;
begin
  if me is null or not (sched or coord or c_app) then
    raise exception 'APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation' using errcode = 'AV001';
  end if;
  if who is null and c_app then who := me; end if;
  if who is null then
    raise exception 'APP_VACATION_NOT_ALLOWED: name the APP (pick one in Time off)' using errcode = 'AV001';
  end if;
  if not (sched or coord) and who <> me then
    raise exception 'APP_VACATION_NOT_YOURS: an APP enters, changes or removes only their own vacations - ask the scheduler or the office' using errcode = 'AV002';
  end if;
  -- the lists: p_add a JSON array of {"start": "YYYY-MM-DD", "end": "YYYY-MM-DD"}, p_remove the ids of the APP's vacations to remove
  if p_add is not null and jsonb_typeof(p_add) <> 'array' then
    raise exception 'APP_VACATION_BAD_RANGE: the vacations must come as a list - nothing was saved' using errcode = 'AV004';
  end if;
  if array_position(p_remove, null) is not null then
    raise exception 'APP_VACATION_BAD_RANGE: a vacation in the remove list is empty - nothing was saved' using errcode = 'AV004';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_add, '[]'::jsonb)) x
              where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'start') is distinct from 'string' or jsonb_typeof(x -> 'end') is distinct from 'string') then
    raise exception 'APP_VACATION_BAD_RANGE: a vacation in the list is not a first and a last day - nothing was saved' using errcode = 'AV004';
  end if;
  if coalesce(jsonb_array_length(p_add), 0) + coalesce(cardinality(p_remove), 0) > 50 then
    raise exception 'APP_VACATION_BAD_RANGE: at most 50 vacations in one save - nothing was saved' using errcode = 'AV004';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_add, '[]'::jsonb)) x
              where (x ->> 'start') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (x ->> 'end') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    raise exception 'APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved' using errcode = 'AV004';
  end if;
  begin
    select coalesce(array_agg(s.a order by s.a, s.b), '{}'), coalesce(array_agg(s.b order by s.a, s.b), '{}') into a_s, a_e
      from (select distinct (x ->> 'start')::date as a, (x ->> 'end')::date as b from jsonb_array_elements(coalesce(p_add, '[]'::jsonb)) x) s;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved' using errcode = 'AV004';
  end;
  select string_agg(to_char(a.s, 'FMMM/FMDD') || '-' || to_char(a.e, 'FMMM/FMDD'), ', ' order by a.s, a.e) into bad
    from unnest(a_s, a_e) a(s, e) where a.e < a.s;
  if bad is not null then
    raise exception 'APP_VACATION_BAD_RANGE: % ends before it starts - nothing was saved', bad using errcode = 'AV004';
  end if;
  select string_agg(to_char(a.s, 'FMMM/FMDD') || '-' || to_char(a.e, 'FMMM/FMDD'), ', ' order by a.s, a.e) into bad
    from unnest(a_s, a_e) a(s, e) where a.e - a.s > 365;
  if bad is not null then
    raise exception 'APP_VACATION_BAD_RANGE: % is longer than a year - nothing was saved', bad using errcode = 'AV004';
  end if;
  select string_agg(to_char(p.s, 'FMMM/FMDD') || case when p.e > p.s then '-' || to_char(p.e, 'FMMM/FMDD') else '' end || ' and '
                    || to_char(q.s, 'FMMM/FMDD') || case when q.e > q.s then '-' || to_char(q.e, 'FMMM/FMDD') else '' end, ', ' order by p.s, p.e, q.s, q.e)
    into bad
    from unnest(a_s, a_e) with ordinality p(s, e, i) join unnest(a_s, a_e) with ordinality q(s, e, i) on p.i < q.i and p.s <= q.e and q.s <= p.e;
  if bad is not null then
    raise exception 'APP_VACATION_BAD_RANGE: % overlap - nothing was saved', bad using errcode = 'AV004';
  end if;
  select coalesce(array_agg(distinct r), '{}') into rm from unnest(coalesce(p_remove, '{}'::uuid[])) r;
  select (p.is_app and p.role = 'viewer' and p.person_id is null), nullif(btrim(p.display_name), '')
    into t_app, t_name from public.user_profiles p where p.id = who;
  if cardinality(a_s) > 0 and not coalesce(t_app, false) then
    raise exception 'APP_VACATION_NOT_APP: % is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)', coalesce(t_name, 'that account') using errcode = 'AV003';
  end if;
  -- One APP write at a time - the same lock as save_app_days (a vacation and a shift of one APP are checked against each other).
  perform pg_advisory_xact_lock(hashtext('app_call_days:save'));
  if exists (select 1 from unnest(rm) r where not exists (select 1 from public.app_time_off v where v.id = r and v.profile_id = who)) then
    raise exception 'APP_VACATION_STALE: a vacation in the list is gone or is not %''s - reload Time off (nothing was saved)', coalesce(t_name, 'this APP') using errcode = 'AV007';
  end if;
  if not sched then
    select string_agg(to_char(v.start_date, 'FMMM/FMDD') || case when v.end_date > v.start_date then '-' || to_char(v.end_date, 'FMMM/FMDD') else '' end,
                      ', ' order by v.start_date, v.end_date)
      into bad
      from public.app_time_off v where v.id = any(rm) and v.start_date <= today_c;
    if bad is not null then
      raise exception 'APP_VACATION_PAST: % has started or passed (today is % in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)', bad, to_char(today_c, 'FMMM/FMDD') using errcode = 'AV006';
    end if;
  end if;
  -- an add equal to a vacation the APP keeps is kept (a re-sent Save); any other add touching a kept vacation is refused
  select count(*) into n_kept
    from unnest(a_s, a_e) a(s, e)
   where exists (select 1 from public.app_time_off v where v.profile_id = who and not (v.id = any(rm)) and v.start_date = a.s and v.end_date = a.e);
  select string_agg(x.txt, ', ' order by x.s, x.e) into bad
    from (select distinct v.start_date as s, v.end_date as e,
                 to_char(v.start_date, 'FMMM/FMDD') || case when v.end_date > v.start_date then '-' || to_char(v.end_date, 'FMMM/FMDD') else '' end as txt
            from unnest(a_s, a_e) a(s, e)
            join public.app_time_off v on v.profile_id = who and not (v.id = any(rm)) and v.start_date <= a.e and a.s <= v.end_date
           where not (v.start_date = a.s and v.end_date = a.e)) x;
  if bad is not null then
    raise exception 'APP_VACATION_OVERLAP: % is already away % - change that vacation instead (nothing was saved)', coalesce(t_name, 'the APP'), bad using errcode = 'AV008';
  end if;
  -- the APP's own shifts: a vacation reaching any minute of one is refused (a shift whose type the blob no longer lists counts as its day)
  select c.data into blob from public.call_schedule_data c where c.id = 'main';
  select string_agg(x.txt, ', ' order by x.day, x.shift_type) into bad
    from (select distinct s.day, s.shift_type, to_char(s.day, 'FMMM/FMDD') || ' ' || s.shift_type as txt
            from public.app_call_days s
            left join public.silvis_app_shift_types(blob) st on st.id = s.shift_type
            join unnest(a_s, a_e) a(s, e) on true
           where s.profile_id = who
             and (s.day - date '2000-01-01')::bigint * 1440 + coalesce(st.start_min, 0) < (a.e - date '2000-01-01' + 1)::bigint * 1440
             and (a.s - date '2000-01-01')::bigint * 1440 < (s.day - date '2000-01-01')::bigint * 1440 + coalesce(st.start_min, 0)
                   + coalesce(case when st.end_min > st.start_min then st.end_min - st.start_min else st.end_min - st.start_min + 1440 end, 1440)) x;
  if bad is not null then
    raise exception 'APP_VACATION_ON_SHIFT: % holds % - remove the shift first (nothing was saved)', coalesce(t_name, 'the APP'), bad using errcode = 'AV005';
  end if;

  v_src := case when who = me then 'app' when sched then 'scheduler' else 'office' end;
  with d as (
    delete from public.app_time_off v where v.id = any(rm) and v.profile_id = who returning v.id, v.start_date, v.end_date
  ) select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'start', d.start_date, 'end', d.end_date) order by d.start_date, d.end_date), '[]'::jsonb) into del from d;
  with i as (
    insert into public.app_time_off (profile_id, start_date, end_date, source, created_by)
    select who, a.s, a.e, v_src, me from unnest(a_s, a_e) a(s, e)
     where not exists (select 1 from public.app_time_off v where v.profile_id = who and v.start_date = a.s and v.end_date = a.e)
    returning id, start_date, end_date
  ) select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'start', i.start_date, 'end', i.end_date) order by i.start_date, i.end_date), '[]'::jsonb) into ins from i;
  if jsonb_array_length(ins) + jsonb_array_length(del) > 0 then
    v_sum := coalesce(t_name, 'APP') || ': ' || concat_ws('; ',
      (select 'vacation ' || string_agg(to_char((x ->> 'start')::date, 'FMMM/FMDD')
                 || case when (x ->> 'end')::date > (x ->> 'start')::date then '-' || to_char((x ->> 'end')::date, 'FMMM/FMDD') else '' end,
               ', ' order by (x ->> 'start')::date)
         from jsonb_array_elements(ins) x having count(*) > 0),
      (select 'removed vacation ' || string_agg(to_char((x ->> 'start')::date, 'FMMM/FMDD')
                 || case when (x ->> 'end')::date > (x ->> 'start')::date then '-' || to_char((x ->> 'end')::date, 'FMMM/FMDD') else '' end,
               ', ' order by (x ->> 'start')::date)
         from jsonb_array_elements(del) x having count(*) > 0));
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (coalesce(public.silvis_person_id(), me::text),
            coalesce((select nullif(btrim(u.display_name), '') from public.user_profiles u where u.id = me),
                     (select r ->> 'name' from public.call_schedule_data c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) r
                       where c.id = 'main' and r ->> 'id' = public.silvis_person_id() limit 1),
                     'Unknown'),
            'appvac.save',
            jsonb_build_object('summary', v_sum, 'profile_id', who, 'added', ins, 'removed', del, 'source', v_src));
  end if;
  return jsonb_build_object('ok', true, 'profile_id', who, 'added', jsonb_array_length(ins), 'removed', jsonb_array_length(del),
                            'kept', n_kept, 'source', v_src, 'audit', jsonb_array_length(ins) + jsonb_array_length(del) > 0);
end $$;
revoke all on function public.save_app_vacations(uuid, jsonb, uuid[]) from public;
revoke all on function public.save_app_vacations(uuid, jsonb, uuid[]) from anon;
grant execute on function public.save_app_vacations(uuid, jsonb, uuid[]) to authenticated;
comment on function public.save_app_vacations(uuid, jsonb, uuid[]) is 'Revision ac (Prompt 35): the only write path into app_time_off - p_add a JSON array of {start, end}, p_remove the ids to remove (a change = remove + add in one Save). An APP for itself; the scheduler and the office coordinator for any APP (adds only for a current APP). All or nothing; refusals before any write: AV001 APP_VACATION_NOT_ALLOWED, AV002 APP_VACATION_NOT_YOURS, AV003 APP_VACATION_NOT_APP, AV004 APP_VACATION_BAD_RANGE, AV005 APP_VACATION_ON_SHIFT (remove the shift first), AV006 APP_VACATION_PAST (a started vacation; not the scheduler), AV007 APP_VACATION_STALE, AV008 APP_VACATION_OVERLAP. No vacation guard (the surgeons'' minimum does not count APPs). Writes one appvac.save audit row per Save that changed something; no notification row, no e-mail.';

-- (6) app_call_names(), re-created: the holders of APP vacations too, and every APP profile for the office coordinator
create or replace function public.app_call_names() returns table (profile_id uuid, display_name text, is_app boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, nullif(btrim(p.display_name), ''), (p.is_app and p.role = 'viewer' and p.person_id is null)
    from public.user_profiles p
   where auth.uid() is not null
     and (exists (select 1 from public.app_call_days a where a.profile_id = p.id)
          or exists (select 1 from public.app_time_off v where v.profile_id = p.id)
          or (p.is_app and p.role = 'viewer' and p.person_id is null
              and (p.id = auth.uid() or public.silvis_is_sched() or public.silvis_is_coord())))
   order by p.id;
$$;
revoke all on function public.app_call_names() from public;
revoke all on function public.app_call_names() from anon;
grant execute on function public.app_call_names() to authenticated;
comment on function public.app_call_names() is 'Prompt 29 / revision ac (Prompt 35): the display names of the APP shifts and vacations - every profile that holds a shift or a vacation (any signed-in caller), the caller''s own APP profile and, for the scheduler and the office coordinator, every APP profile (the day editor''s and Time off''s pick lists). Display name and the APP flag only - never an email, never a role. Stable: the client calls it with GET.';

-- ---------- phone push (Prompt 30, revision w; sql/migrations/2026-10-03-push-notifications.sql - report-first; applied 2026-10-03 16:30:43Z)
-- Faraz 10/2: "Davenport's look, Silvis's own push" - Web Push with VAPID keys and the app's own sw.js (no OneSignal). One row per
-- device that turned phone notifications on. Own rows only: authenticated SELECTs the non-secret columns (a column grant - endpoint,
-- p256dh and auth are capability secrets and never come back in a response) and DELETEs its own rows (the policies below); it never
-- INSERTs or UPDATEs - save_push_subscription() (security definer, the table owner) is the only write path, and the edge function
-- send-notification keeps last_ok_at / last_error_at / fail_count and removes 404 / 410 rows with the service role. Never anon: not in
-- the read_all loop, anon's privileges revoked (an anon request is refused 401 / 403, never answered 200 + []); not in the realtime
-- publication. The endpoint must be https on a known push service (the edge function POSTs to it - no server-side request forgery
-- lever). Deleting the account removes its rows (on delete cascade); the audit_log keeps push.save / push.delete (profile id + device
-- label only). Refusals of the three functions (all before any write; custom SQLSTATEs, HTTP 400 through PostgREST):
--   PS001 PUSH_NOT_SIGNED_IN   no signed-in user (all three)
--   PS002 PUSH_NO_PROFILE      the account has no user_profiles row
--   PS003 PUSH_BAD_ENDPOINT    not https on fcm.googleapis.com / android.googleapis.com / push.apple.com / push.services.mozilla.com /
--                              notify.windows.com (or a subdomain), or longer than 2048
--   PS004 PUSH_BAD_KEYS        p256dh not B + 86 base64url characters, or auth not 22
--   PS005 PUSH_BAD_LABEL       a device label outside 1-40 of letters, digits, spaces and . ( ) / -
--   PS006 PUSH_HELD            the endpoint is held by another account and the keys differ (same keys = moved to the caller)
--   PS007 PUSH_TOO_MANY        the caller already has 10 devices
create table if not exists public.push_subscriptions (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid not null references public.user_profiles(id) on delete cascade,
  endpoint       text not null,
  p256dh         text not null,
  auth           text not null,
  device_label   text,
  created_at     timestamptz not null default now(),
  last_ok_at     timestamptz,
  last_error_at  timestamptz,
  fail_count     integer not null default 0,
  constraint push_subscriptions_endpoint_key unique (endpoint),
  constraint push_subscriptions_endpoint_shape check (length(endpoint) <= 2048 and endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[!-~]*$'),
  constraint push_subscriptions_p256dh_shape check (p256dh ~ '^B[A-Za-z0-9_-]{86}$'),
  constraint push_subscriptions_auth_shape check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  constraint push_subscriptions_label_shape check (device_label is null or device_label ~ '^[A-Za-z0-9 .()/-]{1,40}$'),
  constraint push_subscriptions_fail_count_check check (fail_count >= 0)
);
create index if not exists push_subscriptions_profile_idx on public.push_subscriptions (profile_id);
comment on table public.push_subscriptions is 'Prompt 30: one row per device that turned phone notifications on (Web Push, VAPID). Own rows only: authenticated SELECTs the non-secret columns and DELETEs its own rows; it never INSERTs or UPDATEs (save_push_subscription is the only write path; the edge function keeps last_ok_at / last_error_at / fail_count and removes 404 / 410 rows with the service role). endpoint / p256dh / auth are capability secrets: never in a response, a log, an anon-readable table or a URL. Not in the realtime publication. Deleting the account removes its rows (on delete cascade).';

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me        uuid := auth.uid();
  v_label   text := nullif(btrim(coalesce(p_label, '')), '');
  cur       record;
  v_found   boolean := false;
  v_action  text;
  v_dev     text;
  v_name    text;
  n         integer;
begin
  if me is null then
    raise exception 'PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account' using errcode = 'PS001';
  end if;
  if not exists (select 1 from public.user_profiles u where u.id = me) then
    raise exception 'PUSH_NO_PROFILE: this account has no profile yet - ask the scheduler (nothing was saved)' using errcode = 'PS002';
  end if;
  if p_endpoint is null or length(p_endpoint) > 2048 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[!-~]*$' then
    raise exception 'PUSH_BAD_ENDPOINT: this browser''s push address is not one the app sends to - nothing was saved' using errcode = 'PS003';
  end if;
  if p_p256dh is null or p_p256dh !~ '^B[A-Za-z0-9_-]{86}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'PUSH_BAD_KEYS: this browser''s push keys are malformed - tap Reset subscription, then Enable (nothing was saved)' using errcode = 'PS004';
  end if;
  if v_label is not null and v_label !~ '^[A-Za-z0-9 .()/-]{1,40}$' then
    raise exception 'PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)' using errcode = 'PS005';
  end if;
  -- one save at a time (the cap and a move read other rows); the volume is a handful of devices
  perform pg_advisory_xact_lock(hashtext('push_subscriptions:save'));
  select s.id, s.profile_id, s.p256dh, s.auth, s.device_label into cur from public.push_subscriptions s where s.endpoint = p_endpoint;
  v_found := found;
  if v_found and cur.profile_id = me then
    if cur.p256dh = p_p256dh and cur.auth = p_auth and (v_label is null or v_label = cur.device_label) then
      v_action := 'kept';
    else
      update public.push_subscriptions
         set p256dh = p_p256dh, auth = p_auth, device_label = coalesce(v_label, cur.device_label), fail_count = 0, last_error_at = null
       where id = cur.id;
      v_action := 'refreshed';
    end if;
    v_dev := coalesce(v_label, cur.device_label);
  elsif v_found then
    if cur.p256dh <> p_p256dh or cur.auth <> p_auth then
      raise exception 'PUSH_HELD: this browser''s push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)' using errcode = 'PS006';
    end if;
    select count(*) into n from public.push_subscriptions s where s.profile_id = me;
    if n >= 10 then
      raise exception 'PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)' using errcode = 'PS007';
    end if;
    update public.push_subscriptions
       set profile_id = me, device_label = coalesce(v_label, cur.device_label), created_at = now(), last_ok_at = null, last_error_at = null, fail_count = 0
     where id = cur.id;
    v_action := 'moved';
    v_dev := coalesce(v_label, cur.device_label);
  else
    select count(*) into n from public.push_subscriptions s where s.profile_id = me;
    if n >= 10 then
      raise exception 'PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)' using errcode = 'PS007';
    end if;
    insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth, device_label) values (me, p_endpoint, p_p256dh, p_auth, v_label);
    v_action := 'added';
    v_dev := v_label;
  end if;
  if v_action in ('added', 'moved') then
    v_name := coalesce((select nullif(btrim(u.display_name), '') from public.user_profiles u where u.id = me),
                       (select r ->> 'name' from public.call_schedule_data c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) r
                         where c.id = 'main' and r ->> 'id' = public.silvis_person_id() limit 1),
                       'Unknown');
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (coalesce(public.silvis_person_id(), me::text), v_name, 'push.save',
            jsonb_build_object('summary', v_name || ': phone notifications on (' || coalesce(v_dev, 'a device') || ')' || case when v_action = 'moved' then ' - moved from another account' else '' end,
                               'profile_id', me, 'device_label', v_dev, 'action', v_action));
  end if;
  select count(*) into n from public.push_subscriptions s where s.profile_id = me;
  return jsonb_build_object('ok', true, 'action', v_action, 'devices', n, 'audit', v_action in ('added', 'moved'));
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public;
revoke all on function public.save_push_subscription(text, text, text, text) from anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
comment on function public.save_push_subscription(text, text, text, text) is 'Prompt 30: the only write path into push_subscriptions - the caller''s own device (auth.uid()). added / kept (no write) / refreshed (keys or label changed) / moved (an endpoint held by another account, only with the same p256dh and auth). Refusals before any write: PS001 PUSH_NOT_SIGNED_IN, PS002 PUSH_NO_PROFILE, PS003 PUSH_BAD_ENDPOINT, PS004 PUSH_BAD_KEYS, PS005 PUSH_BAD_LABEL, PS006 PUSH_HELD, PS007 PUSH_TOO_MANY (10 devices). One push.save audit row on added / moved (profile id + device label only). Never returns the endpoint or the keys.';

create or replace function public.delete_push_subscription(p_endpoint text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me      uuid := auth.uid();
  v_n     integer := 0;
  v_label text;
  v_name  text;
  n       integer;
begin
  if me is null then
    raise exception 'PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account' using errcode = 'PS001';
  end if;
  with del as (
    delete from public.push_subscriptions s where s.endpoint = p_endpoint and s.profile_id = me returning s.device_label
  ) select count(*), max(del.device_label) into v_n, v_label from del;
  if v_n > 0 then
    v_name := coalesce((select nullif(btrim(u.display_name), '') from public.user_profiles u where u.id = me),
                       (select r ->> 'name' from public.call_schedule_data c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'roster') = 'array' then c.data -> 'roster' else '[]'::jsonb end) r
                         where c.id = 'main' and r ->> 'id' = public.silvis_person_id() limit 1),
                       'Unknown');
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (coalesce(public.silvis_person_id(), me::text), v_name, 'push.delete',
            jsonb_build_object('summary', v_name || ': phone notifications off (' || coalesce(v_label, 'a device') || ')',
                               'profile_id', me, 'device_label', v_label, 'action', 'removed'));
  end if;
  select count(*) into n from public.push_subscriptions s where s.profile_id = me;
  return jsonb_build_object('ok', true, 'removed', v_n, 'devices', n, 'audit', v_n > 0);
end $$;
revoke all on function public.delete_push_subscription(text) from public;
revoke all on function public.delete_push_subscription(text) from anon;
grant execute on function public.delete_push_subscription(text) to authenticated;
comment on function public.delete_push_subscription(text) is 'Prompt 30: removes the caller''s own row for this endpoint (another account''s row is never touched and answers removed 0, like an absent one). POST only (volatile): the endpoint travels in the body, never in a URL. One push.delete audit row when a row went. PS001 PUSH_NOT_SIGNED_IN.';

create or replace function public.push_subscription_status(p_endpoint text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account' using errcode = 'PS001';
  end if;
  return jsonb_build_object('ok', true,
    'saved', exists (select 1 from public.push_subscriptions s where s.profile_id = me and s.endpoint = p_endpoint),
    'devices', (select count(*) from public.push_subscriptions s where s.profile_id = me));
end $$;
revoke all on function public.push_subscription_status(text) from public;
revoke all on function public.push_subscription_status(text) from anon;
grant execute on function public.push_subscription_status(text) to authenticated;
comment on function public.push_subscription_status(text) is 'Prompt 30: whether THIS endpoint is saved for the caller, and how many devices the caller has (Settings > Diagnose, the start-up ownership check). Volatile on purpose: PostgREST refuses GET, so the endpoint never lands in a URL. PS001 PUSH_NOT_SIGNED_IN.';

-- ---------- phone push follow-ups (revision z; sql/migrations/2026-10-20-push-followups.sql - report-first; applied 2026-10-22 04:33:15Z)
-- Faraz 10/20 (D2 the wrapper, D3 silent): the re-arm save. A re-armed device (a new endpoint, or a registration Davenport's update
-- reset wiped) saved a NEW row and left its old one until the next 404 / 410 or a Send test. The device keeps only the first 16 hex of
-- SHA-256(endpoint) - its flag, never the endpoint - so the server deletes the caller's own earlier row by that hash, then runs
-- save_push_subscription (unchanged - still the only path that inserts, updates or moves a row) in the same transaction: a refusal
-- there rolls the delete back; the delete comes before the cap is counted. A malformed or null hash, or the hash of the endpoint being
-- saved, deletes nothing; another account's row is never touched. No audit row for the replaced row (like the edge function's 404 / 410
-- delete). EXECUTE for authenticated, never anon; POST only (volatile).
create or replace function public.replace_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text, p_replaces text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  me     uuid := auth.uid();
  v_gone integer := 0;
begin
  if me is null then
    raise exception 'PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account' using errcode = 'PS001';
  end if;
  -- the lock save_push_subscription takes (re-entrant in this transaction): the delete, the cap and a move read the same rows
  perform pg_advisory_xact_lock(hashtext('push_subscriptions:save'));
  -- THIS account's earlier row for THIS device: its endpoint hashes (first 16 hex of SHA-256 - the device's flag) to p_replaces.
  -- Never another account's row, never the endpoint being saved; a malformed or null hash replaces nothing.
  if p_replaces ~ '^[0-9a-f]{16}$' and p_endpoint is not null
     and left(encode(sha256(convert_to(p_endpoint, 'UTF8')), 'hex'), 16) <> p_replaces then
    delete from public.push_subscriptions s
     where s.profile_id = me and left(encode(sha256(convert_to(s.endpoint, 'UTF8')), 'hex'), 16) = p_replaces;
    get diagnostics v_gone = row_count;
  end if;
  -- every check, refusal (PS001-PS007), the cap and the push.save audit row stay save_push_subscription's; a refusal there
  -- rolls the delete back with it (one transaction)
  return public.save_push_subscription(p_endpoint, p_p256dh, p_auth, p_label) || jsonb_build_object('replaced', v_gone);
end $$;
revoke all on function public.replace_push_subscription(text, text, text, text, text) from public;
revoke all on function public.replace_push_subscription(text, text, text, text, text) from anon;
grant execute on function public.replace_push_subscription(text, text, text, text, text) to authenticated;
comment on function public.replace_push_subscription(text, text, text, text, text) is 'Revision z: the re-arm save - deletes the caller''s own earlier row for this device (its endpoint''s first 16 hex of SHA-256 = p_replaces, the device''s flag; never another account''s row, never the endpoint being saved; a malformed or null hash deletes nothing), then runs save_push_subscription in the same transaction (every refusal PS001-PS007, the cap and the push.save audit row are its; a refusal rolls the delete back). Answers save''s {ok, action, devices, audit} plus replaced (0 or 1). No audit row for the replaced row (D3). POST only (volatile). Never returns the endpoint or the keys.';

-- ============================================================================
-- Row Level Security
-- ============================================================================
alter table public.user_profiles           enable row level security;
alter table public.call_schedule_data      enable row level security;
alter table public.schedule_days           enable row level security;
alter table public.time_off                enable row level security;
alter table public.availability            enable row level security;
alter table public.east_feed               enable row level security;
alter table public.east_overrides          enable row level security;
alter table public.east_forecast           enable row level security;
alter table public.east_vacation_reviews   enable row level security;
alter table public.shift_trade_requests    enable row level security;
alter table public.notifications           enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.audit_log               enable row level security;
alter table public.call_schedule_snapshots enable row level security;
alter table public.client_versions         enable row level security;
alter table public.office_contacts         enable row level security;
alter table public.office_notification_state enable row level security;
alter table public.call_offers             enable row level security;
alter table public.call_periods            enable row level security;
alter table public.call_pay_settings       enable row level security;
alter table public.call_pay_logs           enable row level security;
alter table public.app_call_days           enable row level security;
alter table public.app_time_off            enable row level security;
alter table public.push_subscriptions      enable row level security;

-- Anon-readable tables (shareable page + calendar-sync need these without a JWT)
do $$ declare t text; begin
  foreach t in array array['call_schedule_data','schedule_days','availability','east_feed','east_forecast','client_versions'] loop
    execute format('drop policy if exists %I on public.%I', t||'_read_all', t);
    execute format('create policy %I on public.%I for select using (true)', t||'_read_all', t);
    execute format('drop policy if exists %I on public.%I', t||'_write_sched', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.silvis_is_sched()) with check (public.silvis_is_sched())', t||'_write_sched', t);
  end loop;
end $$;

-- client_versions: anon reads ONLY the 'main' row (the minimum-version gate); a signed-in member reads 'main' and his own heartbeat
-- row, the scheduler every row (the Client versions card); each upserts his own heartbeat row. Revision am (2026-12-06,
-- sql/migrations/2026-12-06-client-error-line.sql) replaced client_versions_read_all (id = 'main' or auth.uid() is not null: every
-- signed-in member read every member's row, and now its crash line) with the two read policies below. The loop above still makes
-- the table's _read_all (using true) beside its _write_sched; the first is dropped here.
drop policy if exists client_versions_read_all on public.client_versions;
drop policy if exists client_versions_read_main on public.client_versions;
create policy client_versions_read_main on public.client_versions for select to anon, authenticated using (id = 'main');
drop policy if exists client_versions_read_own_or_sched on public.client_versions;
create policy client_versions_read_own_or_sched on public.client_versions for select to authenticated
  using (id = (auth.uid())::text or public.silvis_is_sched());
drop policy if exists client_versions_heartbeat_insert on public.client_versions;
create policy client_versions_heartbeat_insert on public.client_versions for insert to authenticated
  with check (id = auth.uid()::text);
drop policy if exists client_versions_heartbeat_update on public.client_versions;
create policy client_versions_heartbeat_update on public.client_versions for update to authenticated
  using (id = auth.uid()::text) with check (id = auth.uid()::text);

-- time_off: anon-readable (generator + shareable page), self-service writes for the surgeon's OWN rows, scheduler for all,
-- and (Prompt 16 A7) a coordinator for any row - the on-call trigger above refuses a coordinator's range like anyone's
drop policy if exists time_off_read_all on public.time_off;
create policy time_off_read_all on public.time_off for select using (true);
drop policy if exists time_off_self_insert on public.time_off;
create policy time_off_self_insert on public.time_off for insert to authenticated
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched() or public.silvis_is_coord());
drop policy if exists time_off_self_update on public.time_off;
create policy time_off_self_update on public.time_off for update to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched() or public.silvis_is_coord())
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched() or public.silvis_is_coord());
drop policy if exists time_off_self_delete on public.time_off;
create policy time_off_self_delete on public.time_off for delete to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched() or public.silvis_is_coord());
-- availability (Prompt 16 A7): beside the generated availability_write_sched, a coordinator may insert / update / delete any
-- row (dated statements the office relays for a surgeon; no client UI writes them outside Setup yet - the door is probed).
drop policy if exists availability_write_coord on public.availability;
create policy availability_write_coord on public.availability for all to authenticated
  using (public.silvis_is_coord()) with check (public.silvis_is_coord());

-- east_overrides: read all, write scheduler
drop policy if exists east_overrides_read on public.east_overrides;
create policy east_overrides_read on public.east_overrides for select using (true);
drop policy if exists east_overrides_write on public.east_overrides;
create policy east_overrides_write on public.east_overrides for all to authenticated
  using (public.silvis_is_sched()) with check (public.silvis_is_sched());

-- Revision al (2026-12-06, sql/migrations/2026-12-06-anon-default-privileges.sql): the eight anon-readable tables above hold
-- anon's SELECT by a stated grant, beside their read policies. A table postgres creates in public no longer gets it by default
-- (the two ALTER DEFAULT PRIVILEGES lines after revision ak's revoke), and a read policy alone is refused 42501. On the live
-- tables this is a no-op: they hold anon=r.
grant select on table public.availability, public.call_schedule_data, public.client_versions, public.east_feed, public.east_forecast, public.east_overrides, public.schedule_days, public.time_off to anon;

-- east_vacation_reviews: authenticated read (NO anon policy - an anon read is a silent 200 + [],
-- which verify-rls.sh section 9 checks against the probe's fixture rows), writes own rows or scheduler
drop policy if exists east_vacation_reviews_read on public.east_vacation_reviews;
create policy east_vacation_reviews_read on public.east_vacation_reviews for select to authenticated using (true);
drop policy if exists east_vacation_reviews_self_insert on public.east_vacation_reviews;
create policy east_vacation_reviews_self_insert on public.east_vacation_reviews for insert to authenticated
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched());
drop policy if exists east_vacation_reviews_self_update on public.east_vacation_reviews;
create policy east_vacation_reviews_self_update on public.east_vacation_reviews for update to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched())
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched());
drop policy if exists east_vacation_reviews_self_delete on public.east_vacation_reviews;
create policy east_vacation_reviews_self_delete on public.east_vacation_reviews for delete to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched());

-- user_profiles (Prompt 16 A1): a signed-in user reads their OWN row plus the scheduler / admin rows (the rows a surgeon's
-- session addresses notifications to - schedulerIdsLoud); a scheduler / admin reads every row. Self-update of display_name
-- only: role, person_id AND email are pinned against self-service (the Resend sender must never be re-pointed by its
-- owner); corrections are the admin's (user_profiles_admin; Setup -> Users is isAdmin-gated in the client).
-- Prompt 20 F1: follows (whom an account follows) is pinned the same way, and a self-insert follows nobody - the admin sets it.
-- Prompt 29 (APP call days, revision v - report-first; applied 2026-10-02 19:19:27Z): is_app (an APP account) is pinned the same way - a
-- self-insert is never an APP and self-service never flips the flag; the admin sets it in Setup > Users. An APP's display_name
-- is pinned too (review 10/2: app_call_names shows it to every signed-in user - the calendar's A line, the refusal texts, the
-- audit summary), so the admin names APPs; every other account still renames itself. Both texts are the followers texts plus
-- those clauses (self_insert: not is_app; self_update: the is_app pin and the APP display_name pin).
-- Revision ao (2026-12-15, applied 2026-12-16 08:20Z): a member reads his own row only - the scheduler / admin every row (the
-- Users and Client versions cards); it read "or role in ('admin','scheduler')" too, so every member read those rows, e-mail
-- included. A member's page gets the scheduler's roster ids from silvis_scheduler_person_ids() below.
drop policy if exists user_profiles_read on public.user_profiles;
create policy user_profiles_read on public.user_profiles for select to authenticated
  using (id = auth.uid() or public.silvis_is_sched());
drop policy if exists user_profiles_self_insert on public.user_profiles;
create policy user_profiles_self_insert on public.user_profiles for insert to authenticated
  with check (id = auth.uid() and role = 'viewer' and person_id is null and follows = '[]'::jsonb and not is_app);   -- signup lands as viewer, unlinked, following nobody, not an APP; admin links + promotes
-- Revision ao (2026-12-15, applied 2026-12-16 08:20Z): every member keeps his display_name (it was kept for an APP account
-- only); the admin names accounts (user_profiles_admin). Self-service still may not re-point person_id or email, choose whom it
-- follows or flip the APP flag.
drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.user_profiles p where p.id = auth.uid())
    and not (person_id is distinct from (select p.person_id from public.user_profiles p where p.id = auth.uid()))
    and not (email is distinct from (select p.email from public.user_profiles p where p.id = auth.uid()))
    and not (follows is distinct from (select p.follows from public.user_profiles p where p.id = auth.uid()))
    and not (is_app is distinct from (select p.is_app from public.user_profiles p where p.id = auth.uid()))
    and not (display_name is distinct from (select p.display_name from public.user_profiles p where p.id = auth.uid()))
  );
drop policy if exists user_profiles_admin on public.user_profiles;
create policy user_profiles_admin on public.user_profiles for all to authenticated
  using (public.silvis_role() = 'admin') with check (public.silvis_role() = 'admin');
-- Revision ao (2026-12-15, applied 2026-12-16 08:20Z): the roster ids of the scheduler and admin accounts, nothing else - all a
-- member's page needs of their rows (index-source.html schedulerIdsLoud asks it first and reads the table only on a 404).
create or replace function public.silvis_scheduler_person_ids()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct p.person_id order by p.person_id), '{}'::text[])
    from public.user_profiles p
   where auth.uid() is not null
     and p.role in ('scheduler', 'admin')
     and p.person_id is not null;
$$;
revoke execute on function public.silvis_scheduler_person_ids() from public, anon;
grant execute on function public.silvis_scheduler_person_ids() to authenticated, service_role;
comment on function public.silvis_scheduler_person_ids() is
  'Revision ao (2026-12-15): the roster ids of the scheduler and admin accounts - all a member''s page needs of their rows (index-source.html schedulerIdsLoud). No e-mail, no name.';

-- shift_trade_requests: parties + scheduler
drop policy if exists trade_insert on public.shift_trade_requests;
create policy trade_insert on public.shift_trade_requests for insert to authenticated
  with check (from_surgeon_id = public.silvis_person_id() or public.silvis_is_sched());
-- Revision ao (2026-12-15, applied 2026-12-16 08:20Z): the scheduler / admin read every trade, a linked surgeon the trades he is a
-- party to, nobody else any (it read using (true) - every signed-in account read every trade).
drop policy if exists trade_read on public.shift_trade_requests;
create policy trade_read on public.shift_trade_requests for select to authenticated
  using (public.silvis_is_sched() or public.silvis_person_id() in (from_surgeon_id, to_surgeon_id));
drop policy if exists trade_update on public.shift_trade_requests;
create policy trade_update on public.shift_trade_requests for update to authenticated
  using (public.silvis_is_sched() or from_surgeon_id = public.silvis_person_id() or to_surgeon_id = public.silvis_person_id());

-- call_offers (2026-09-22, Prompt 14 part 1): every signed-in user reads (the group has always seen each other's offers
-- on the email chain; it is also how a surgeon sees who else offered a day); a surgeon writes only rows whose person_id
-- is their own roster id; scheduler/admin any row (relaying an email: entered_by 'scheduler', source 'email-relay');
-- (Prompt 16 A7) a coordinator ONLY while the transaction-local silvis.office_relay flag is on, which save_offers alone
-- sets - a direct REST write by a coordinator never sees it (insert 42501, update / delete 0 rows).
-- Never anon: not in the read_all loop above.
drop policy if exists call_offers_read on public.call_offers;
create policy call_offers_read on public.call_offers for select to authenticated using (true);
drop policy if exists call_offers_insert on public.call_offers;
create policy call_offers_insert on public.call_offers for insert to authenticated
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched() or (public.silvis_is_coord() and coalesce(current_setting('silvis.office_relay', true), '') = 'on'));
drop policy if exists call_offers_update on public.call_offers;
create policy call_offers_update on public.call_offers for update to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched() or (public.silvis_is_coord() and coalesce(current_setting('silvis.office_relay', true), '') = 'on'))
  with check (person_id = public.silvis_person_id() or public.silvis_is_sched() or (public.silvis_is_coord() and coalesce(current_setting('silvis.office_relay', true), '') = 'on'));
drop policy if exists call_offers_delete on public.call_offers;
create policy call_offers_delete on public.call_offers for delete to authenticated
  using (person_id = public.silvis_person_id() or public.silvis_is_sched() or (public.silvis_is_coord() and coalesce(current_setting('silvis.office_relay', true), '') = 'on'));

-- call_periods: every signed-in user reads; scheduler/admin write.
drop policy if exists call_periods_read on public.call_periods;
create policy call_periods_read on public.call_periods for select to authenticated using (true);
drop policy if exists call_periods_write on public.call_periods;
create policy call_periods_write on public.call_periods for all to authenticated
  using (public.silvis_is_sched()) with check (public.silvis_is_sched());

-- notifications: authenticated read; insert by a scheduler / admin, a caller linked to a roster entry (Prompt 16 A1:
-- an unlinked account writes nothing into the group's feed) or a coordinator (Prompt 16 A7: the vacation-logged feed row);
-- delete by scheduler / admin only (spam removal; no UI yet).
drop policy if exists notif_read on public.notifications;
create policy notif_read on public.notifications for select to authenticated using (true);
-- Revision ao (2026-12-15, sql/migrations/2026-12-15-security-review.sql - applied 2026-12-16 08:20Z): each role adds only the
-- alerts the page writes for it - the scheduler / admin any; the office vacation_logged; a linked surgeon vacation_logged about
-- himself and the trade alerts of a trade he is a party to; nobody else any (before it, any linked surgeon or the office added
-- any row). claim_open_slot and the edge functions write as the owner or the service role, outside the policy.
drop policy if exists notif_insert on public.notifications;
create policy notif_insert on public.notifications for insert to authenticated
  with check (
    public.silvis_is_sched()
    or (public.silvis_is_coord() and type = 'vacation_logged')
    or (public.silvis_person_id() is not null and (
          (type = 'vacation_logged' and data ->> 'surgeon_id' = public.silvis_person_id())
       or (type in ('trade_proposed', 'trade_accepted', 'trade_declined', 'trade_cancelled', 'trade_applied', 'day_cover_removed')
           and exists (select 1 from public.shift_trade_requests t
                        where t.id::text = data ->> 'trade_id'
                          and public.silvis_person_id() in (t.from_surgeon_id, t.to_surgeon_id)))))
  );
drop policy if exists notif_delete_sched on public.notifications;
create policy notif_delete_sched on public.notifications for delete to authenticated using (public.silvis_is_sched());

-- notification_preferences: own row - a linked person's by person_id, an unlinked follower's by profile_id (Prompt 20 F1) - or scheduler
drop policy if exists prefs_own on public.notification_preferences;
create policy prefs_own on public.notification_preferences for all to authenticated
  using (person_id = public.silvis_person_id() or profile_id = auth.uid() or public.silvis_is_sched())
  with check (person_id = public.silvis_person_id() or profile_id = auth.uid() or public.silvis_is_sched());

-- audit_log: insert by a scheduler / admin, by a linked person writing as themself (actor_id = their roster id - what
-- the client's logAudit sends; Prompt 16 A1) or by a coordinator writing as itself (actor_id = auth.uid()::text - logAudit's
-- fallback for an account without a roster link; Prompt 16 A7); read by scheduler/admin (every row) and by a coordinator
-- (audit_read_coord: its own rows in the timeoff. / offers. / availability. families - the Settings Activity log for the office)
-- and (Prompt 21 step 1, revision q - applied 2026-09-27 00:49:39Z) by every signed-in user for the rows he wrote himself
-- (audit_read_own: actor_id = his roster id when linked, else his profile id - the row audit_insert has just let him write).
-- Why: the client's db.insert sent Prefer: return=representation (until Prompt 21 step 2: logAudit now sends return=minimal; builds
-- older than that rely on audit_read_own), so logAudit ran INSERT ... RETURNING, and a RETURNING that
-- reads columns needs a SELECT policy that sees the new row - without one a linked surgeon's audit insert (and a coordinator's
-- prefs.save) was refused with 42501 / HTTP 403 and lost (Acton's two vacations of 9/24). audit_read_coord is kept although
-- audit_read_own covers its rows (the smallest change, Faraz 9/25); an unlinked viewer still writes and reads none (decision 1c).
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated
  with check (public.silvis_is_sched() or (public.silvis_person_id() is not null and actor_id = public.silvis_person_id()) or (public.silvis_is_coord() and actor_id = auth.uid()::text));
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.silvis_is_sched());
drop policy if exists audit_read_coord on public.audit_log;
create policy audit_read_coord on public.audit_log for select to authenticated
  using (public.silvis_is_coord() and actor_id = auth.uid()::text and (action like 'timeoff.%' or action like 'offers.%' or action like 'availability.%'));
drop policy if exists audit_read_own on public.audit_log;
create policy audit_read_own on public.audit_log for select to authenticated
  using ((public.silvis_person_id() is not null and actor_id = public.silvis_person_id()) or actor_id = auth.uid()::text);

-- snapshots: scheduler/admin only
drop policy if exists snap_sched on public.call_schedule_snapshots;
create policy snap_sched on public.call_schedule_snapshots for all to authenticated
  using (public.silvis_is_sched()) with check (public.silvis_is_sched());

-- office_contacts: scheduler / admin read AND write (Prompt 16 A1: the client loads the table only for isScheduler; the
-- office digest reads it with the service role)
drop policy if exists contacts_read on public.office_contacts;
create policy contacts_read on public.office_contacts for select to authenticated using (public.silvis_is_sched());
drop policy if exists contacts_write on public.office_contacts;
create policy contacts_write on public.office_contacts for all to authenticated
  using (public.silvis_is_sched()) with check (public.silvis_is_sched());

-- call pay (2026-09-27, revision r - applied 2026-09-28 01:15:26Z): the settings row is read by the scheduler / admin, by the
-- office COORDINATOR (read-only - it prepares the stipends) and by a SURGEON-role account linked to a roster id that is paid by
-- the call stipend (silvis_pay_enabled - the rates his own pay is computed with); written by the scheduler / admin only. A
-- call-in row is read by the scheduler / admin and the coordinator (every row, a switched-off surgeon's earlier rows included)
-- and by a surgeon for his OWN roster id while he is switched on; written by the scheduler / admin (every row) and that surgeon
-- (own rows, switched on). Viewer, follower and anon read and write nothing. Never anon: not in the read_all loop above.
drop policy if exists call_pay_settings_read on public.call_pay_settings;
create policy call_pay_settings_read on public.call_pay_settings for select to authenticated
  using (public.silvis_is_sched() or public.silvis_is_coord() or (public.silvis_role() = 'surgeon' and public.silvis_pay_enabled(public.silvis_person_id())));
drop policy if exists call_pay_settings_write on public.call_pay_settings;
create policy call_pay_settings_write on public.call_pay_settings for all to authenticated
  using (public.silvis_is_sched()) with check (public.silvis_is_sched());
drop policy if exists call_pay_logs_read on public.call_pay_logs;
create policy call_pay_logs_read on public.call_pay_logs for select to authenticated
  using (public.silvis_is_sched() or public.silvis_is_coord() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));
drop policy if exists call_pay_logs_insert on public.call_pay_logs;
create policy call_pay_logs_insert on public.call_pay_logs for insert to authenticated
  with check (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));
drop policy if exists call_pay_logs_update on public.call_pay_logs;
create policy call_pay_logs_update on public.call_pay_logs for update to authenticated
  using (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)))
  with check (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));
drop policy if exists call_pay_logs_delete on public.call_pay_logs;
create policy call_pay_logs_delete on public.call_pay_logs for delete to authenticated
  using (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));

-- app_call_days (Prompt 29, revision v - report-first; applied 2026-10-02 19:19:27Z): every signed-in role reads (surgeon, coordinator, viewer,
-- APP, follower, scheduler - the calendar's third line); never anon (not in the read_all loop; anon's privileges revoked). No write
-- policy and no write privilege for authenticated: save_app_days() is the door (an APP for its own days, the scheduler for any APP).
drop policy if exists app_call_days_read on public.app_call_days;
create policy app_call_days_read on public.app_call_days for select to authenticated using (true);

-- app_time_off (Prompt 35, revision ac; sql/migrations/2026-11-17-app-shifts.sql - report-first; applied 2026-11-18 03:04:10Z): every signed-in role reads
-- the APP vacations (surgeon, coordinator, viewer, APP, follower, scheduler - Time off, Mine and the calendar's vacation bar); never anon (not
-- in the read_all loop; anon's privileges revoked). No write policy and no write privilege for authenticated: save_app_vacations() is the door.
drop policy if exists app_time_off_read on public.app_time_off;
create policy app_time_off_read on public.app_time_off for select to authenticated using (true);

-- push_subscriptions (Prompt 30, revision w - report-first; applied 2026-10-03 16:30:43Z): own rows only. anon holds nothing (every privilege
-- revoked, no policy); authenticated SELECTs the non-secret columns of its own rows and DELETEs its own rows (the sign-out cleanup,
-- Settings > Turn off); no INSERT / UPDATE privilege - save_push_subscription() is the door; the service role (the edge function) reads
-- the keys and keeps the bookkeeping.
revoke all on table public.push_subscriptions from public;
revoke all on table public.push_subscriptions from anon;
revoke all on table public.push_subscriptions from authenticated;
grant select (id, profile_id, device_label, created_at, last_ok_at, last_error_at, fail_count) on table public.push_subscriptions to authenticated;
grant delete on table public.push_subscriptions to authenticated;
grant select, insert, update, delete on table public.push_subscriptions to service_role;
drop policy if exists push_subscriptions_own_read on public.push_subscriptions;
create policy push_subscriptions_own_read on public.push_subscriptions for select to authenticated using (profile_id = auth.uid());
drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated using (profile_id = auth.uid());

-- ---------- the posting cutoff (revision ap, Faraz 12/23): call_schedule_data 'main' settings.callCutoff = the last day with a posted
-- call schedule ('YYYY-MM-DD'; absent = no cutoff). Past it no schedule_days row is written (a claim, a trade, Generate, the day
-- editor, a restore, an import) and no trade is proposed or accepted; deleting rows stays possible. The scheduler sets and clears it
-- in Setup > Posting cutoff. Both triggers are SECURITY INVOKER: the row they read is readable to every role that writes.
create or replace function public.silvis_call_cutoff() returns date
language plpgsql stable security invoker set search_path = public as $$
declare v text; d date;
begin
  select data#>>'{settings,callCutoff}' into v from public.call_schedule_data where id = 'main';
  if v is null or v !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  d := to_date(v, 'YYYY-MM-DD');
  return case when to_char(d, 'YYYY-MM-DD') = v then d end;   -- to_date reads 2027-01-00 as Jan 1
exception when datetime_field_overflow or invalid_datetime_format then
  return null;   -- not a real date reads as no cutoff, as in the page (helpers.callCutoffOf)
end $$;
revoke execute on function public.silvis_call_cutoff() from public, anon;
grant execute on function public.silvis_call_cutoff() to authenticated, service_role;

create or replace function public.schedule_days_call_cutoff_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare cut date := public.silvis_call_cutoff();
begin
  if cut is not null and new.day > cut then
    raise exception 'CALL_CUTOFF: No call schedule posted after % - nothing was changed', to_char(cut, 'FMMon FMDD, YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.schedule_days_call_cutoff_guard() from public, anon, authenticated;
drop trigger if exists schedule_days_call_cutoff_guard_trg on public.schedule_days;
create trigger schedule_days_call_cutoff_guard_trg
  before insert or update on public.schedule_days
  for each row execute function public.schedule_days_call_cutoff_guard();

create or replace function public.trade_call_cutoff_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
declare cut date := public.silvis_call_cutoff();
begin
  if tg_op = 'UPDATE' then
    if new.status = old.status and new.day = old.day and new.return_day is not distinct from old.return_day then return new; end if;   -- nothing proposed or accepted here
  end if;
  if cut is not null and new.status in ('pending', 'accepted') and (new.day > cut or new.return_day > cut) then
    raise exception 'CALL_CUTOFF: No call schedule posted after % - nothing was changed', to_char(cut, 'FMMon FMDD, YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.trade_call_cutoff_guard() from public, anon, authenticated;
drop trigger if exists trade_call_cutoff_guard_trg on public.shift_trade_requests;
create trigger trade_call_cutoff_guard_trg
  before insert or update on public.shift_trade_requests
  for each row execute function public.trade_call_cutoff_guard();

-- ---------- RLS on every new table: the platform's event trigger (revision ag notes it; this file does not create it)
-- The live project has an event trigger ensure_rls (ddl_command_end on CREATE TABLE, CREATE TABLE AS and SELECT INTO) that calls
-- public.rls_auto_enable(), a SECURITY DEFINER function owned by postgres with search_path pg_catalog. It turns RLS on for any new
-- table in public, so a table created without its policies is closed to the API roles instead of open. The platform created both
-- with the project; this file does not. Revision ag (2026-12-06, sql/migrations/2026-12-06-trigger-functions-execute.sql) took
-- EXECUTE on the function from the API roles; where the function exists, the block below does the same.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ---------- Revision ah (2026-12-06, sql/migrations/2026-12-06-anon-write-grants.sql): a second lock behind RLS
-- Last of the DDL, after every table and grant above: anon may write no public table and neither API role may TRUNCATE one (TRUNCATE
-- is not subject to RLS); the same for every table postgres creates here later. anon keeps SELECT, authenticated keeps SELECT /
-- INSERT / UPDATE / DELETE - RLS decides both. (A re-run puts the platform's default grants back on a table it creates, then this
-- block takes them away again.)
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges for role postgres in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from authenticated;
-- Revision ai (2026-12-06, sql/migrations/2026-12-06-maintain-grants.sql): and no MAINTAIN for either API role (VACUUM, ANALYZE,
-- REINDEX, CLUSTER, REFRESH MATERIALIZED VIEW, LOCK TABLE) - claim_open_slot and apply_trade lock as the owner (SECURITY DEFINER)
revoke maintain on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke maintain on tables from anon, authenticated;
-- Revision ak (2026-12-06, sql/migrations/2026-12-06-anon-private-select.sql): anon may not select the eleven tables no anon policy
-- reads (RLS answered anon 0 rows there; now the grant refuses it too - 401 / 42501). The eight anon-readable tables keep it. Until
-- revision al the default privileges gave anon SELECT on a new table, so a new private table's migration revokes it
-- (test/schema.test.js; a no-op since al, kept against al's rollback).
revoke select on table public.audit_log, public.call_offers, public.call_periods, public.call_schedule_snapshots, public.east_vacation_reviews, public.notification_preferences, public.notifications, public.office_contacts, public.office_notification_state, public.shift_trade_requests, public.user_profiles from anon;
-- Revision al (2026-12-06, sql/migrations/2026-12-06-anon-default-privileges.sql): and anon gets nothing on a table or sequence
-- postgres creates in public later. An anon-readable table needs its read policy AND a GRANT SELECT ON TABLE ... TO anon (the eight
-- hold theirs, after their read policies above); a private table needs nothing more.
alter default privileges for role postgres in schema public revoke select on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;

-- ============================================================================
-- Seed rows
-- ============================================================================
insert into public.call_schedule_data (id, data) values ('main', '{}'::jsonb) on conflict (id) do nothing;
insert into public.client_versions (id, min_version, message) values ('main', null, null) on conflict (id) do nothing;
-- call pay (revision r): the settings row with every rate null - the scheduler enters the figures in the app, never here.
insert into public.call_pay_settings (id) values ('main') on conflict (id) do nothing;
-- Office contacts are entered by hand in Setup (authenticated-read table). Template, kept commented so no
-- contact data is ever committed:
-- insert into public.office_contacts (name, email, role) values
--   ('<name>', '<email>', 'Trauma & Pediatric Quality Coordinator — maintains the ER Call Panels Word document');

-- ============================================================================
-- Verification (run after applying; expectations in comments)
-- ============================================================================
-- curl -s "$URL/rest/v1/schedule_days?select=day&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $ANON"      → 200 + [] or rows (anon read OK)
-- curl -s -X POST "$URL/rest/v1/schedule_days" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -d '{"day":"2030-01-01"}' → 401/403 (anon write blocked)
-- same POST with a scheduler user's JWT                                                                                  → 201
-- After Faraz signs up: update public.user_profiles set role='admin', person_id='s1' where email='<the address you signed up with>';
-- Trigger check: insert a time_off row for a surgeon over a day they are published on → expect an ON_CALL_CONFLICT error;
--   a range starting the day AFTER a day they are published PRIMARY → ON_CALL_CONFLICT too (trailing edge);
--   the same range for a surgeon with no shifts in it → 201.
-- scripts/verify-rls.sh runs all of these (curl for the anon checks; the CLI's linked SQL for the trigger checks).
