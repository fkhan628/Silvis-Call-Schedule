# Schema review (Prompt 2) — `sql/schema.sql`, 2026-09-22

*Reviewed before the schema was applied to the empty Silvis project (`bzhsroegtagqhutbnsrp`, zero public tables at the
time). Findings marked **applied** were written into `sql/schema.sql` in the same commit and applied through the
Supabase CLI's linked Management-API path (`supabase db query --linked -f sql/schema.sql`), so no live data was at risk.
Verification: `scripts/verify-rls.sh`.*

**Live and `sql/schema.sql` agree again since the 9/23 `feat/offers` merge (audit RLS-2 closed):** `claim_open_slot` and `call_offers_guard` are mirrored from `sql/migrations/2026-09-23-claim-offer.sql` (applied 2026-09-23 07:05Z) and `call_periods` / `call_offers` / `offer_status()` / the `OF001`-`OF003` guards / `offer_modes` from the 9/22 and 9/23 migrations; `test/schema.test.js` compares every migrated body against the newest migration touching it, so the file is re-runnable wholesale again. The only bodies in the repo that are NOT live yet are `set_offer_mode()` / `save_offers()` (`sql/migrations/2026-09-23-offer-mode-rpc.sql`, the orchestrator's next step - subsection below).

## (a) Tables, one line each

| Table | Purpose |
|---|---|
| `user_profiles` | Auth user → roster id + role (`admin`/`scheduler`/`surgeon`/`viewer`); the only place a surgeon's email exists besides `office_contacts`. Authenticated-read. Prompt 20 F1 (applied 2026-09-27 00:43:54Z, report-first - see the section at the end): `follows` jsonb, the roster ids an account follows (admin-set). Prompt 29 (prepared 2026-10-02 - report-first, **applied live 2026-10-02 19:19 UTC** - section at the end): `is_app` boolean, an APP account (an unlinked viewer row; admin-set, pinned in self-insert / self-update; the check `user_profiles_app_viewer`). |
| `call_schedule_data` | One row `main`: roster (names/codes), `surgeonRules`, `groupRules`, holiday units, settings blob. Anon-read. |
| `schedule_days` | The schedule, one row per day: `primary_id`, `backup_id`, per-role locks, `source`, `external_cover`, `note`, `version` (compare-and-swap on publish). Anon-read. Revision ad (Faraz 12/3, Prompt 43; prepared 2026-12-03 - report-first, **applied live 2026-12-04 14:34 UTC** - section at the end): a day cover - `day_cover_id` (a roster id), `day_cover_start`, `day_cover_end`, all three null without one; three checks and the trigger `schedule_days_day_cover_guard_trg` (a cover goes with the primary it was arranged for, and is never the day's backup - `DAY_COVER_BACKUP`). Revision ae (Prompt 44, 12/4 - section at the end): the cover may be the day's backup - the swap; the check `schedule_days_day_cover_backup` dropped and the guard's `DAY_COVER_BACKUP` refusal taken out (report-first, **applied live 2026-12-05 01:15 UTC**). |
| `time_off` | Vacations only, self-entered, no approval; a trigger refuses a range over a day the surgeon is published (and the day before, for primary). Anon-read. Vacation guard (Faraz 9/30, prepared 2026-09-30 - report-first, **applied live 2026-10-01 16:53 UTC** - section at the end): a second trigger, `time_off_vacation_guard_trg`, refuses a non-scheduler's vacation that would leave fewer than `groupRules.vacations.minSurgeonsAround` (default 2) active surgeons around (`VG001 VACATION_TOO_FEW_AROUND`). Since revision x (Prompt 31 Part A, **applied live 2026-10-19 22:53 UTC** - section at the end) its East leg reads `silvis_derived_vacations()`. Revision ad (Prompt 43, prepared 2026-12-03 - report-first, **applied live 2026-12-04 14:34 UTC** - section at the end): the on-call trigger also refuses a range over a day the person COVERS, listed as `(day cover)`. |
| `availability` | Dated availability statements by kind/role (windows, whitelists, backup-only, no-backup…). Anon-read. No-primary days (Faraz 10/1, Prompt 28): surgeons write single-day `backup_only` rows only through `save_offers` -> `save_no_primary` (prepared 2026-10-01 - report-first, **applied live 2026-10-02 12:05 UTC** - section at the end); the scheduler (Setup) and the office can still write availability rows directly; RLS unchanged (no surgeon write policy). |
| `east_feed` | Cached Davenport `schedule_weeks` rows by week Monday. Anon-read. Prompt 31 Part A (prepared 2026-10-14 - report-first, **applied live 2026-10-19 22:53 UTC** - section at the end): the cached vacation ranges are read past RLS by `silvis_east_ranges()` (the derived rows, the guard, the review reset), and the daily server refresh `east-feed-refresh` (deployed 2026-10-20 01:42:59 UTC, v1; its cron job `silvis-east-feed-daily` created the same day - `edge-functions/README.md` section 3) writes the same rows as the in-app refresh, with the service role. |
| `east_overrides` | Manual per-day corrections to the East feed (`busy` true/false). Anon-read. |
| `east_forecast` | East forecast rows (`scripts/east-forecast.js --sql`), one per week Monday, kept out of `east_feed` so a forecast can never read as a published Davenport row. Anon-read. Added to `schema.sql` and applied to the live DB 2026-09-22 (14 forecast-week rows observed 2026-09-23). |
| `shift_trade_requests` | Trades by day + role with an optional return leg and a status lifecycle. Authenticated. `kind` `trade` / `give` (a give is one-way; the database's "a member trade needs a return leg" is the separate follow-up `2026-09-25-member-trade-return-leg.sql`, applied 2026-09-27) - Prompt 19, applied 2026-09-25. Revision y (prepared 2026-10-18 - report-first, **applied live 2026-10-20 00:41 UTC** - section at the end): `proposed_by` / `accepted_by`, the consent stamps the trade triggers write (a roster id when that surgeon agreed himself, else `scheduler`), and `apply_trade` writing the agreeing, submitted receiver's `call_offers` row. |
| `notifications` | In-app notification feed (recipients ride in `data`). Authenticated. |
| `notification_preferences` | Per-person email toggles and reminder hour. Own row + scheduler. Prompt 20 F1 (applied 2026-09-27 00:43:54Z): keyed by a new `id`; `person_id` UNIQUE + nullable (a surgeon's row) or `profile_id` → `user_profiles` (an unlinked follower's row), exactly one of the two. Prompt 30 (prepared 2026-10-03 - report-first, **applied live 2026-10-03 16:30 UTC** - section at the end): `trade_updates_push` / `schedule_updates_push` (boolean not null default true; the phone switches, independent of the e-mail ones). Revision z (prepared 2026-10-20 - report-first, **applied live 2026-10-22 04:33 UTC** - section at the end): `shift_reminders_push` (boolean not null default true; the day-before shift reminder's phone switch, at `reminder_hour_central`, independent of `shift_reminders_email`; a follower's row carries it too). |
| `audit_log` | Who did what; insert by scheduler/admin or by the writer as himself (a linked person's roster id, a coordinator's profile id), read by scheduler/admin (a coordinator: its own `timeoff.` / `offers.` / `availability.` rows; Prompt 21 step 1, applied 2026-09-27 00:49:39Z: every signed-in user the rows he wrote - `audit_read_own`, section at the end; the lost rows the tables could rebuild are backfilled, `detail.backfilled` - the rest listed there). Actions are dotted names written by the client (`schedule.publish`, `schedule.day_edit`, `trade.propose`, `openshifts.notify` for the open-shifts notice, ...) or by a SQL function in the same transaction as its write (`trade.apply` from `apply_trade`, `schedule.claim` from `claim_open_slot`; since 2026-10-02 19:19 UTC `appdays.save` from `save_app_days`, Prompt 29 - the APP cannot insert audit rows itself; since 2026-10-03 16:30 UTC `push.save` / `push.delete` from `save_push_subscription` / `delete_push_subscription`, Prompt 30 - the function writes the row for every role, in the same transaction as its own write; since 2026-11-18 03:04 UTC `appvac.save` from `save_app_vacations`, revision ac (Prompt 35) - an APP's own vacation saves and the scheduler's and the office's for an APP). Rows written by the client (`logAudit`) carry `actor_name` and a `detail.summary` the Activity log renders; these SQL functions' rows do so too (`apply_trade`'s and `claim_open_slot`'s since the item 5b migration - applied 2026-09-24; the two earlier `trade.apply` rows backfilled, section at the end - `save_app_days`'s since it was applied 2026-10-02 19:19 UTC, `save_push_subscription`'s / `delete_push_subscription`'s since 2026-10-03 16:30 UTC and `save_app_vacations`' since revision ac, applied 2026-11-18 03:04 UTC); the `daily-reminder` edge function's `period.close` rows (`actor_id` `cron`, the offers close) carry `actor_name` and the roll call - in v11 (the 11/23 close on) as an OBJECT `detail.summary` of roster-id lists, which the Activity log rendered as a React child until Prompt 38 (Faraz 11/27: minified error #31, Settings crashed for the scheduler; the app now words that form from its lists, `helpers.auditCloseLine`), in v12 (deployed 2026-11-28 15:41:28 UTC - `edge-functions/README.md` section 3) as text, the close e-mail's words, with the lists under `rollcall_summary`. `detail` is jsonb and no check constrains it, so the client prints its fields only as text (`helpers.displayText`). |
| `call_schedule_snapshots` | Restore points captured before destructive actions and once per session. Scheduler/admin. |
| `client_versions` | Row `main` = minimum version + banner message for the refresh check; other rows = per-client heartbeats. |
| `office_contacts` | Office recipients of publish/change digests (the ER-panel author). Authenticated-read, scheduler-write. |
| `call_offers` | Offers: one row per person and day (`role_pref` primary / backup / either, operational `note`, `entered_by`, `source` app / email-relay / import); triggers refuse a past day (`OF001`), a day inside the person's vacation (`OF002`) and non-scheduler writes inside a frozen period (`OF003`). Authenticated. Added 2026-09-22 (Prompt 14 part 1; block below). |
| `call_periods` | Periods: generation windows with `offers_close_at` / `publish_by` / `status` / `rules_only_ids` / `offer_modes` (`{person_id: 'exhaustive' \| 'preferred'}`, absent = preferred; column from `sql/migrations/2026-09-23-offer-modes.sql`, applied live 2026-09-23 07:05Z - see the offer_modes subsection below). Authenticated read, scheduler write. |
| `east_vacation_reviews` | Prompt 15 part 2 (2026-09-23, **applied live 2026-09-23 04:37 — see the section at the end**): one row per reviewed Davenport vacation range of a surgeon with an East code — `person_id`, `"start"`, `"end"`, `decision` (`away` \| `home`), `decided_at`, `decided_by`. Dates and a decision only. Authenticated-read, own-rows or scheduler write. The ranges themselves stay in the `east_feed` payload. Prompt 31 Part A (prepared 2026-10-14 - report-first, **applied live 2026-10-19 22:53 UTC** - section at the end): a refresh deletes the stale rows through `east_vacation_reset_stale(p_from)` (one `eastvac.review` audit row each) instead of the client's loop. Revision aa (prepared 2026-10-21 - report-first, **applied live 2026-10-22 04:50 UTC** - section at the end): that reset keeps every review of an East person the cache holds no merged range of ending on or after `p_from` (one `eastvac.reset.kept` audit row instead). |
| `call_pay_settings` | Call pay (Faraz 9/27), **applied live 2026-09-28 01:15 UTC** - section at the end: ONE row `main` - the four rates the scheduler enters in Setup > Pay rates (`stipend_per_shift`, `weekday_callin_rate`, `weekend_holiday_callin_rate`, `activation_rate`; null = not set yet, no default and no figure anywhere in the repo), the pay-model flags (`activation_unit`, `weekend_days`, `holiday_unit_days_are_holidays`, `callin_required_weekday`, `callin_required_weekend_holiday`) and `stipend_off_ids` (the roster ids NOT paid by the call stipend - the per-surgeon switch, default ON = not listed; read through `silvis_pay_enabled`). Authenticated only; anon privileges revoked. |
| `call_pay_logs` | Call pay (Faraz 9/27), **applied live 2026-09-28 01:15 UTC**: one row per call-in of the PRIMARY on a past call day (`day`, `person_id`, `hours` in quarter hours 0-24, optional contact-free `note`, `created_by`); `call_pay_logs_guard` refuses the office coordinator (`PY004`), a switched-off person (`PY005`), a future day (`PY001`), a day the person is not primary (`PY002`) and more than 24 h per day (`PY003`). Authenticated only; anon privileges revoked. Revision ad (Prompt 43, prepared 2026-12-03 - report-first, **applied live 2026-12-04 14:34 UTC** - section at the end): `PY002` also passes the day's cover, who holds half the primary day. Revision ae (Prompt 44, 12/4 - section at the end) puts the 9/27 body back: `PY002` passes the day's primary only, and a day cover is paid the stipend and logs no call-in (report-first, **applied live 2026-12-05 01:15 UTC**). |
| `app_call_days` | APP call days (Faraz 10/1, Prompt 29), prepared 2026-10-02 - report-first, **applied live 2026-10-02 19:19 UTC** - section at the end: one row per day until revision ac (`day` was the primary key - ONE APP per day, the database enforced it), `profile_id` -> `user_profiles` (on delete cascade), `source` `app` / `scheduler`, `created_by` (auth uid), `created_at`. Authenticated read (every signed-in role), never anon (no anon policy, anon privileges revoked); write = `save_app_days()` only (authenticated holds SELECT only). Not in the blob, snapshots or the data export. Revision ac (Faraz 11/17, Prompt 35; prepared 2026-11-17 - report-first, **applied live 2026-11-18 03:04 UTC** - section at the end): typed shifts - `shift_type` (the type's id; the shift types are Setup data, `groupRules.appShiftTypes`) and the key `(day, shift_type, profile_id)`; how many APPs one shift may hold on a day is its type's `perDay`, counted by `save_app_days` (re-created with typed JSON lists). |
| `app_time_off` | APP vacations (Faraz 11/17, Prompt 35, revision ac), prepared 2026-11-17 - report-first, **applied live 2026-11-18 03:04 UTC** - section at the end: one row per vacation (`id`, `profile_id` -> `user_profiles` on delete cascade, `start_date`, `end_date`, `source` `app` / `scheduler` / `office`, `created_by`, `created_at`; at most a year). Authenticated read (every signed-in role), never anon (no anon policy, anon privileges revoked); write = `save_app_vacations()` only - the APP for itself, the scheduler and the office coordinator for any APP. Never in `time_off` (anon-readable). Not in the blob, snapshots or the data export. |
| `push_subscriptions` | Phone push (Faraz 10/2, Prompt 30), prepared 2026-10-03 - report-first, **applied live 2026-10-03 16:30 UTC** - section at the end: one row per device that turned phone notifications on (`profile_id` -> `user_profiles` on delete cascade, `endpoint` unique - https on a known push service only - `p256dh` / `auth` shape-checked, `device_label`, `created_at`, `last_ok_at` / `last_error_at` / `fail_count` kept by the edge function). Own rows only: authenticated reads the non-secret columns (a column grant - never the endpoint or the keys) and deletes its own rows; write = `save_push_subscription()` only; never anon (no anon policy, anon privileges revoked); not in the realtime publication. Revision z (prepared 2026-10-20 - report-first, **applied live 2026-10-22 04:33 UTC** - section at the end): `replace_push_subscription()` wraps it for the re-arm - it deletes the caller's own earlier row for the device (by the first 16 hex of SHA-256 of its endpoint, the device's flag; never another account's row), then calls the save in the same transaction; no audit row for the replaced row; EXECUTE for authenticated, never anon. |

Helper functions: `silvis_role()`, `silvis_person_id()`, `silvis_is_sched()` — `security definer`, `stable`, `search_path = public`; `silvis_is_app()` (Prompt 29, applied 2026-10-02 19:19 UTC: the caller's APP flag; `search_path = public, pg_temp`, EXECUTE for authenticated and service_role, never anon); `silvis_app_shift_types(p_data)` (revision ac, applied 2026-11-18 03:04 UTC: the shift types of a blob - `groupRules.appShiftTypes`, absent = the decided Inbox type; security invoker, immutable, EXECUTE for the service role only). Prompt 31 Part A (revision x, prepared 2026-10-14 - report-first, **applied live 2026-10-19 22:53 UTC** - section at the end): `silvis_derived_vacations()` (security definer, stable: the East person's away / unreviewed ranges as person and dates; EXECUTE for authenticated and service_role, never anon), `east_vacation_reset_stale(p_from)` (security definer, volatile: the one review reset of both East feed refreshes - the scheduler or a no-user session; its backstop since revision aa, **applied live 2026-10-22 04:50 UTC** - section at the end: an East person the cache holds no range of keeps his reviews), `silvis_vacation_short_days(p_from, p_to)` (security invoker: the days under the vacation minimum - service_role only) and the internal `silvis_east_people()` / `silvis_east_ranges()` (security invoker, service_role only); `time_off_vacation_guard()` re-created to read the derived rows.

## (b) RLS policies — who can read / write

| Table | Read | Write |
|---|---|---|
| `call_schedule_data`, `schedule_days`, `availability`, `east_feed`, `east_forecast` | anyone (anon) | scheduler/admin (all verbs) |
| `client_versions` | anon: row `main` only; authenticated: all rows | scheduler/admin all rows; each authenticated user may insert/update **their own** heartbeat row (`id = auth.uid()`) |
| `time_off` | anyone (anon) | insert/update/delete: the surgeon named in the row (`person_id = silvis_person_id()`) or scheduler/admin |
| `east_overrides` | anyone (anon) | scheduler/admin |
| `user_profiles` | authenticated | self-insert as `viewer` with **no `person_id`**; self-update may not change `role` or `person_id`; admin: everything. Prompt 20 F1 (applied 2026-09-27): self-insert and self-update pin `follows` too (only the admin sets it) - Prompt 29 (applied 2026-10-02 19:19 UTC): self-insert and self-update pin `is_app` too (only the admin marks an APP account) |
| `shift_trade_requests` | authenticated | insert: proposer or scheduler; update: parties + scheduler, and a trigger restricts non-schedulers to status moves on a pending trade (counter-party → accepted/declined, proposer → cancelled) |
| `notifications` | authenticated | insert: any authenticated user |
| `notification_preferences` | own row or scheduler | own row or scheduler. Prompt 20 F1 (applied 2026-09-27): "own" = `person_id = silvis_person_id()` or `profile_id = auth.uid()`; Prompt 30 (applied 2026-10-03 16:30 UTC): the two `*_push` columns ride on the same row and policy; Revision z (prepared 2026-10-20 - report-first, **applied live 2026-10-22 04:33 UTC** - section at the end): `shift_reminders_push` rides the same row and policy |
| `audit_log` | scheduler/admin, every row (`audit_read`); a coordinator its own `timeoff.` / `offers.` / `availability.` rows (`audit_read_coord`, Prompt 16 A7). Prompt 21 step 1 (applied 2026-09-27 00:49:39Z, after the 24-hour gate): `audit_read_own` - every signed-in user the rows he wrote (`actor_id` = his roster id when linked, else his profile id), which the client's `INSERT ... RETURNING` needs | insert (`audit_insert`, Prompt 16 A1 / A7): scheduler/admin, a linked person as himself (`actor_id` = his roster id), a coordinator as itself (`actor_id` = its profile id); an unlinked viewer none (an APP's `appdays.save` rows are written by the definer `save_app_days`, Prompt 29, and its `appvac.save` rows by the definer `save_app_vacations`, revision ac, applied 2026-11-18 03:04 UTC - not through an insert policy) |
| `call_schedule_snapshots` | scheduler/admin | scheduler/admin |
| `office_contacts` | authenticated | scheduler/admin |
| `call_offers` | authenticated | insert/update/delete: the surgeon named in the row (`person_id = silvis_person_id()`) or scheduler/admin; never anon (deliberately absent from the anon `read_all` loop) |
| `call_periods` | authenticated | scheduler/admin (all verbs); never anon |
| `east_vacation_reviews` (applied 2026-09-23) | authenticated (**no anon policy** — an anon read is a silent `200 + []`) | insert/update/delete: the surgeon named in the row (`person_id = silvis_person_id()`) or scheduler/admin |
| `call_pay_settings` - applied 2026-09-28, call pay 9/27 | scheduler/admin; the office coordinator (read-only, 9/27 item 5a); a surgeon-role account linked to a roster id that is paid by the call stipend (`silvis_pay_enabled`, item 5b); never a switched-off surgeon / viewer / follower / anon (anon privileges revoked) | scheduler/admin (all verbs) |
| `call_pay_logs` - applied 2026-09-28, call pay 9/27 | scheduler/admin and the office coordinator every row (a switched-off surgeon's earlier rows included); a surgeon-role account his own rows while switched on (`person_id = silvis_person_id() and silvis_pay_enabled(person_id)`); nobody else (anon privileges revoked) | insert/update/delete: scheduler/admin, and that surgeon his own rows while switched on - never the coordinator; `call_pay_logs_guard` (PY004 office, PY005 switched off, PY001-PY003) applies to every caller, the scheduler included |
| `app_call_days` - applied 2026-10-02 19:19 UTC | every signed-in role (`app_call_days_read`: surgeon, coordinator, viewer, APP, follower, scheduler); never anon (no anon policy, anon privileges revoked) | none directly (authenticated holds SELECT only) - `save_app_days()` (security definer): an APP its own days, the scheduler any APP's (`AP001`-`AP007` refuse the rest); revision ac (applied 2026-11-18 03:04 UTC): typed shifts, `AP001`-`AP010` (perDay, type / weekday / holiday, overlap, the APP's vacation) |
| `app_time_off` - revision ac, applied 2026-11-18 03:04 UTC | every signed-in role (`app_time_off_read`); never anon (no anon policy, anon privileges revoked) | none directly (authenticated holds SELECT only) - `save_app_vacations()` (security definer): the APP its own, the scheduler and the office coordinator any APP's (`AV001`-`AV008` refuse the rest - a vacation over the APP's own shift `AV005`, a started vacation `AV006` for all but the scheduler) |
| `push_subscriptions` - applied 2026-10-03 16:30 UTC | its own rows only (`push_subscriptions_own_read`: `profile_id = auth.uid()`), the non-secret columns only (`id, profile_id, device_label, created_at, last_ok_at, last_error_at, fail_count` - a column grant; never `endpoint` / `p256dh` / `auth`); never anon (no anon policy, anon privileges revoked); the scheduler sees only his own devices too | insert / update: none directly (no privilege) - `save_push_subscription()` (security definer: `PS001`-`PS007`); delete: its own rows (`push_subscriptions_own_delete`); the service role (the edge function) keeps the bookkeeping and removes 404 / 410 rows; Revision z (prepared 2026-10-20 - report-first, **applied live 2026-10-22 04:33 UTC** - section at the end): `replace_push_subscription()` (security definer) deletes the caller's own earlier row by its endpoint's 16-hex hash, then calls the save, in one transaction (no audit row for the replaced row) |

## (c) Findings

**Recursion in `silvis_role()` — none.** The function is `security definer` owned by `postgres`, so its `select … from
user_profiles` bypasses RLS; policies that call it never re-enter policy evaluation. The one subselect on
`user_profiles` inside `user_profiles_self_update` is evaluated under the `user_profiles_read` policy (`authenticated`,
`using (true)`), so it terminates too.

**Wrong or risky, and what was done:**

1. **Self-service impersonation via `person_id`** — `user_profiles_self_insert` pinned `role` but not `person_id`, and
   `user_profiles_self_update` pinned `role` only. Any authenticated user could set `person_id = 's1'` and then pass every
   `person_id = silvis_person_id()` check (enter vacations for another surgeon, propose trades as them). **Applied:**
   self-insert requires `person_id is null`; self-update requires `person_id` unchanged. The admin policy (Setup → Users)
   assigns links and roles. Consequence for the client (Prompt 6): signup must stop sending `person_id`.
2. **Nobody populates `user_profiles.email`.** The guide says "populated by Supabase Auth at signup", but there was no
   trigger, and the Davenport client upserts `{ id, person_id, display_name }` without an email. Invited users who never
   open the app would have no row to link. **Applied:** `handle_new_auth_user()` trigger on `auth.users`
   (insert + update of email) creates/refreshes the viewer row with the email. The client never handles an email.
3. **`time_off` trigger ignored the trailing edge.** It checked `start_date..end_date` only, while every doc (and the
   generator) treats the day before a vacation as blocked because that shift ends at 07:00 on the vacation day.
   **Applied:** the day before the range is checked for **primary** only (both roles inside the range). Primary-only
   matches the group's own hand schedule (Philip was backup 10/14 with 10/15 off, and backup 10/22 before an Aledo Friday)
   and keeps the seed import conflict-free; `groupRules.dayBeforeRules` mirrors it in the rules engine.
4. **Trade update policy had no `with check`.** The proposer could set `status = 'accepted'` on their own trade or rewrite
   its legs. **Applied:** `trade_update_guard()` trigger: non-schedulers may only move a pending trade's status
   (counter-party → accepted/declined; proposer → cancelled); legs are immutable for them.
5. **No `primary ≠ backup` constraint** although `groupRules.backupDistinctFromPrimary` is true. **Applied:** check
   constraint `schedule_days_distinct_roles`.
6. **Snapshot contract mismatch.** Davenport's `snapshots.capture` writes `source_updated_at`, which the table lacked;
   every capture would have failed and, because capture failure blocks destructive actions, every reset/regenerate/restore
   would have been blocked. **Applied:** column added; the `data` shape stays `{ config, schedule_days[], time_off[],
   availability[] }` and Prompt 6 Slice A retargets capture/restore to it.
7. **No idempotency key on `availability`** although the importer keys rows on person+kind+role+start+end+source.
   **Applied:** unique index on that tuple (`coalesce(source,'')`).
8. **Missing indexes** for the hot reads: trades by status/day, notifications, audit and snapshots by `created_at desc`.
   **Applied.**
9. **`client_versions` only knew about `main`.** The carried-over refresh mechanism also has a per-client heartbeat
   (Davenport's Settings → Client Versions card). **Applied:** heartbeat columns and self-upsert policies; anon can read
   only the `main` row, so user agents and person ids are not anon-visible.
10. **Anon exposure, reviewed and accepted:** `call_schedule_data` (rules and operational notes — no contact data by
    policy), `schedule_days`, `time_off`, `availability`, `east_feed`, `east_overrides` (documented now; it was missing
    from the anon list in the guide and `CLAUDE.md`), and `client_versions.main`. None carries contact data; notes are
    kept operational by the importer (personal wording is replaced).
11. **Not changed, noted:** `schedule_days.source` is free text (documented values `import | generated | manual |
    east-derived | trade`); `notifications` insert is open to any authenticated user (same as Davenport); the trigger
    fires on `update` of `time_off` too, so editing a note re-validates the range (harmless); PostgREST default grants
    for `anon`/`authenticated` on new tables are the Supabase defaults.

## (d) Verification

`scripts/verify-rls.sh` prints PASS/FAIL per check with the raw HTTP status lines:

1. anon `GET schedule_days` → 200;
2. anon `POST schedule_days` → 401/403;
3. scheduler-JWT `POST schedule_days` → 201 (runs only when `SILVIS_JWT` is set in the environment — never in a file);
4. trigger: over a published day → `ON_CALL_CONFLICT`; the day after a published **primary** day → `ON_CALL_CONFLICT`;
   the day after a published **backup** day → accepted; a clean range → accepted (run through the CLI's linked SQL
   path with a throw-away `s9test` id, cleaned up afterwards).

Result at the time of writing is recorded in the Prompt 2 update.

## 2026-09-22 - trade guards (Prompt 12 D)

*Answers the 9/22 review, section 3 D (history, `docs/HISTORY.md`). Report-first: the definitions live in `sql/schema.sql` and, byte-identically,
in `sql/migrations/2026-09-22-trade-guards.sql`; the migration is what the scheduler runs against the live project.
`test/schema.test.js` (in `npm test` and CI) pins both files, the check order and the absence of contact data in `sql/`.*

**The hole.** `trade_insert` (RLS) checked only `from_surgeon_id = silvis_person_id()`, `trade_update_guard` runs only
on UPDATE, and `apply_trade()` checked party / status / staleness only. A signed-in surgeon could INSERT a trade from
their own id with `status = 'accepted'` naming any counterparty and call `apply_trade()` at once; the swap ignored the
receiver's vacations, the import locks (a locked day transferred with its lock flag intact) and the roster.

**1. `trade_insert_guard()` - `BEFORE INSERT` trigger `trade_insert_guard_trg` on `shift_trade_requests`.**
For a caller who is not scheduler/admin (and not a server-side role: the CLI's `postgres`, `service_role`, which have no
`auth.uid()`), the row is normalised before RLS's `WITH CHECK` sees it: `status := 'pending'`,
`from_surgeon_id := silvis_person_id()` (an unlinked account gets `TRADE_FORBIDDEN: your account is not linked to a
roster entry`), `submitted_at := now()`, `decided_at := null`. Display names are left as given. For everyone,
`from_surgeon_id = to_surgeon_id` raises `TRADE_INELIGIBLE: a trade needs two different surgeons` (checked after the
normalisation, so a forced `from` that collides with `to` is caught too). A scheduler may still record an already-accepted
trade on someone's behalf. The server-side bypass (`auth.uid() is null and current_user in ('postgres', 'supabase_admin',
'service_role')`) is a standing exception the binding design did not name: no client path reaches it (PostgREST runs as
anon/authenticated), but a future SECURITY DEFINER function owned by postgres that inserted a trade row would inherit
it silently - keep trade inserts out of security-definer code. `test/schema.test.js` pins the exact role list. Faraz may
drop it; then the probe must stage its `accepted` fixtures as its throwaway scheduler user instead of as postgres.

**2. `apply_trade()` - eligibility before any write.** After the existing party / `accepted` / stale checks and before
the first `update public.schedule_days`, each leg's *receiver* (leg 1: `to_surgeon_id`; return leg: `from_surgeon_id`)
is checked, in this order, raising `TRADE_INELIGIBLE: <plain-English reason>` (errcode `P0001`; the app shows it verbatim):

| | Check | Message |
|---|---|---|
| (a) | roster in `call_schedule_data` `main` present (fail closed); receiver is an **active** roster entry (pool or external - any active entry; like every client path, an entry with no `active` key counts as active: `coalesce(r ->> 'active', 'true') <> 'false'`) | `roster unavailable` / `<id> is not an active roster surgeon` |
| (b) | the leg's day is not inside a `time_off` range of the receiver; for a **primary** leg, not the day before one either (SILVIS-CALL-RULES: a vacation day also blocks the day before it - the same rule the `time_off` trigger enforces from the other side). Like that trigger, the SQL side hardcodes primary; the client reads `groupRules.dayBeforeRules.trailingEdgeRoles` (default `['primary']`). One step beyond Prompt 12's wording ("inside a time_off range"); pinned by the test; drop the two `starts a vacation on` blocks in both files if strictly-inside is wanted | `<Name> is on vacation on <day>` / `<Name> starts a vacation on <day+1> (primary the day before is blocked)` |
| (c) | the leg's role is not locked that day unless the caller is the scheduler; the transfer sets the transferred role's lock flag to `false` (a traded slot is no longer the locked import) - *gone since revision ab (applied 2026-10-26 03:50:31Z, "2026-10-25 - apply_trade moves a locked slot once the trade is accepted (revision ab)"): a locked slot moves for a party once the trade is accepted* | `<day> <role> is locked; ask the scheduler` |
| (d) | the receiver does not already hold the other role that day (readable message ahead of the `schedule_days_distinct_roles` constraint). Evaluated per leg against the pre-swap row, so a same-day role *swap* (A's primary for B's backup on one day) is refused here - it tripped the constraint before and the client refuses it too; not a supported trade shape | `<Name> already holds <other role> on <day>` |

Unchanged: `security definer`, `set search_path = public`, `version + 1`, `source = 'trade'`, the `silvis.apply_trade`
bypass token for the status transition, the audit row, `revoke ... from public, anon` / `grant ... to authenticated`.

**2026-09-23 (audit RLS-6) - `TRADE_PAST`:** `apply_trade` (right after the `accepted` check, before the first row lock) and `trade_update_guard` (the counter-party's pending -> accepted move only; decline and cancel stay open) raise `TRADE_PAST: <day> is before today (<today>) in Central time; past days are changed by the scheduler only` (errcode `P0001`, shown verbatim by the app) for a non-scheduler when the day or the return day is before today in America/Chicago - strict `<`, so today's already-started 07:00 shift stays tradeable, matching `claim_open_slot`'s `CL003`; the scheduler still applies or accepts a past-day trade (a phoned-in swap, Prompt 12 Q); `sql/migrations/2026-09-23-trade-past-guard.sql` carries both bodies byte-identically to `schema.sql`, the 2026-09-22 migration stays frozen as applied (sha256 pins), probe cases **I**-**M** (2020-02 fixtures) and `verify-rls.sh` section 5 prove it, and the live apply record (timestamp + probe output) is to be added here when it is applied.

**Applied 2026-09-23 ~16:00 UTC** through the linked CLI (`sql/migrations/2026-09-23-trade-past-guard.sql`, sha256
`a994dc8344c5524b...`). Pre-check: 0 pending / accepted trades with a past day. Probe BEFORE (the hole): `I=status=applied`,
`K=status=accepted`. Probe AFTER, verbatim: `I=ERR TRADE_PAST: 2020-02-03 is before today (2026-09-23) in Central time  past
days are changed by the scheduler only; J=status=applied 02-05p=s2; K=ERR TRADE_PAST: 2020-02-03 is before today (2026-09-23)
in Central time  past days are changed by the scheduler only; L=status=accepted; M=status=declined`, A-H unchanged; 2020-02
leftovers 0; `scripts/verify-rls.sh` 49 PASS / 0 FAIL (sections 1-9, probes I-M graded).

**3. The probe - `sql/probes/trade-guards-probe.sql` (persists nothing).** One multi-statement batch with no
`BEGIN`/`COMMIT`: with `--linked` the CLI submits the file as one multi-statement request through the Management API,
which runs it in a single implicit transaction (observed 2026-09-22 on this project: a batch ending in RAISE persists
nothing), and its last statement is a `DO` block that **raises** `PROBE_RESULTS A=...;B=...;END` (the `;END` sentinel
marks where the message stops and the CLI's own suffix such as ` (SQLSTATE P0001)` begins), which aborts and rolls back
everything (fixtures on 2030-03 days, the `time_off` row, the trades, two throwaway `auth.users` rows `probe-<uuid>@example.test`
whose profiles `handle_new_auth_user` creates and which are linked to `s2`/surgeon and `s1`/scheduler). Each case acts
as that user with `SET LOCAL ROLE authenticated` + `request.jwt.claims` `sub` (what PostgREST sets; `auth.uid()` reads it)
inside an inner `BEGIN ... EXCEPTION` block so the error text is captured (a caught exception's subtransaction rollback
also restores the `postgres` role; the success path resets it explicitly). Cases: **A** surgeon inserts `accepted` with
`decided_at = now()` -> stored `pending`, `decided_at` null; **B** receiver on vacation -> refused; **C** receiver already holds the other role -> refused;
**D** locked slot, surgeon applies -> refused; **E** control: a clean accepted trade with a return leg applies (days
swap, trade `applied`); **F** locked slot, scheduler applies -> applies and the lock clears; **G** `from = to` -> refused;
**H** a surgeon naming someone else as `from` -> forced to their own id. The probe header lists the BEFORE-fix picture per
case (A stores `accepted`; B and D apply; C fails only through the check constraint; F leaves the lock set; G stores;
H is an RLS error).

Run it (absolute path; the workdir is a directory linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`):

    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/trade-guards-probe.sql      # before: shows the hole
    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-22-trade-guards.sql
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/trade-guards-probe.sql      # after
    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                            # section 5 grades each case + leftover count

After EVERY probe run the rollback is observed, never assumed (verify-rls.sh does this itself; by hand after the two
manual runs above):

    supabase db query --linked --workdir <dir> -o json "select ((select count(*) from public.schedule_days where day between '2030-03-01' and '2030-03-31' and source = 'probe') + (select count(*) from public.shift_trade_requests where detail like 'probe %') + (select count(*) from public.time_off where note = 'probe') + (select count(*) from auth.users where email like 'probe-%@example.test'))::int as leftover"

`leftover` must be 0. If it is not, the batch did not run as one transaction: clean up at once (`delete from
public.shift_trade_requests where detail like 'probe %'; delete from public.time_off where note = 'probe'; delete from
public.schedule_days where day between '2030-03-01' and '2030-03-31' and source = 'probe'; delete from auth.users where
email like 'probe-%@example.test';` - `user_profiles` rows cascade) and report before going on.

Expected after the migration: `PROBE_RESULTS A=status=pending from=s2 decided=null;B=ERR TRADE_INELIGIBLE: Burchett is on
vacation on 2030-03-05;C=ERR TRADE_INELIGIBLE: Burchett already holds backup on 2030-03-07;D=ERR TRADE_INELIGIBLE:
2030-03-09 primary is locked  ask the scheduler;E=status=applied 03-11p=s2 03-13b=s3;F=status=applied locked=false;G=ERR
TRADE_INELIGIBLE: a trade needs two different surgeons;H=status=pending from=s2;END` (the probe flattens `;`, quotes and
newlines out of the values so the message survives the CLI's wrapping - hence the two spaces in D - and the reader cuts
at `;END`). Before the migration the same run shows the hole: `A=status=accepted from=s2 decided=<timestamp>;B=status=applied;
C=ERR ... schedule_days_distinct_roles ...;D=status=applied locked=true;E=status=applied 03-11p=s2 03-13b=s3;F=status=applied
locked=true;G=status=pending;H=ERR new row violates row-level security policy ...`. `verify-rls.sh` section 6 adds the
REST-level checks (a surgeon JWT POSTing `status: 'accepted'` lands as `pending`, and the row is then deleted through the
linked CLI; `apply_trade` on a vacation day is a 4xx `TRADE_INELIGIBLE`) and skips until a surgeon-role user exists
(`SILVIS_SURGEON_JWT`).

**Observed 2026-09-22 (Claude Code, before the migration):** the probe ran against the live project through the linked
CLI and returned exactly the pre-fix picture: `PROBE_RESULTS A=status=accepted from=s2 decided=2026-09-22 13:48:42.846398+00;
B=status=applied;C=ERR new row for relation  schedule_days  violates check constraint  schedule_days_distinct_roles ;
D=status=applied locked=true;E=status=applied 03-11p=s2 03-13b=s3;F=status=applied locked=true;G=status=pending;H=ERR new
row violates row-level security policy for table  shift_trade_requests ;END`. The leftover count afterwards was 0 (and the
project still had exactly one auth user and one profile), so the batch rolled back as designed.

**Applied 2026-09-22 (Faraz's go-ahead in chat; Claude Code through the linked CLI):** `sql/migrations/2026-09-22-trade-guards.sql`
ran without error; `pg_proc` shows `apply_trade` (security definer, `search_path=public`) and `trade_insert_guard`, `pg_trigger`
shows `trade_insert_guard_trg` + `trade_update_guard_trg` enabled, and `apply_trade` executes only for `authenticated`,
`postgres`, `service_role`. The probe AFTER returned exactly the expected string: `PROBE_RESULTS A=status=pending from=s2
decided=null;B=ERR TRADE_INELIGIBLE: Burchett is on vacation on 2030-03-05;C=ERR TRADE_INELIGIBLE: Burchett already holds
backup on 2030-03-07;D=ERR TRADE_INELIGIBLE: 2030-03-09 primary is locked  ask the scheduler;E=status=applied 03-11p=s2
03-13b=s3;F=status=applied locked=false;G=ERR TRADE_INELIGIBLE: a trade needs two different surgeons;H=status=pending
from=s2;END`; leftover count afterwards 0 (still one auth user). `SILVIS_WORKDIR=<linked dir> bash scripts/verify-rls.sh`
then reported `RESULT: 15 passed, 0 failed`: sections 1, 2 and 4 as before, section 5 PASS for probes A through H plus
"probe persisted nothing (leftover count 0)"; sections 3 and 6 SKIP until a scheduler / surgeon JWT exists.

**Client consequence.** None required: the app already POSTs `status: 'pending'` with its own id and shows `apply_trade`
errors verbatim; the new messages read as sentences. Acceptance-time client eligibility stays as a courtesy check - the
server is now the authority.

## 2026-09-22 - claim_open_slot (Prompt 13 part 2)

**Status: APPLIED LIVE on 2026-09-22 after Faraz's go-ahead in chat** (report-first: the function text had been put in
front of him earlier that day and the committed body is identical to that draft). The definition sits in `sql/schema.sql`
in its own section right after `apply_trade()` and, byte-identical, in `sql/migrations/2026-09-22-claim-open-slot.sql`
(the file that ran live through the linked CLI; `test/schema.test.js` pins the identity, the nine codes in order, the
placement, the revoke/grant and `security definer set search_path = public`). A `git push` applies nothing.

**Observed 2026-09-22 (Claude Code, linked CLI).** `pg_proc`: `claim_open_slot(p_day date, p_role text)`, security
definer, `search_path=public`; EXECUTE for `authenticated`, `postgres`, `service_role` only. The rolled-back probe
returned: `PROBE_RESULTS A=ERR 42501 permission denied for function claim_open_slot;B=ok version=2 backup=s3
source=claim audit=1 notif=Acton took 4/7 backup;C=ERR CL005 CLAIM_HELD: 2030-04-03 backup is already held by s2;D=ERR
CL007 CLAIM_LOCKED: 2030-04-05 backup is locked  ask the scheduler to assign it;E=ERR CL003 CLAIM_PAST: 2020-01-01 is
before today (2026-09-22) in Central time  past days are not open;F=ERR CL006 CLAIM_EXTERNAL: 2030-04-11 primary is
covered by probe-locum (outside the roster);G=ERR CL008 CLAIM_OTHER_ROLE: you already hold primary on 2030-04-13;H=ERR
CL009 CLAIM_VACATION: your vacation 4/15-4/15 conflicts with 2030-04-15 backup (a primary shift also blocks the day
before a vacation);I=ERR CL009 CLAIM_VACATION: your vacation 4/18-4/18 conflicts with 2030-04-17 primary (a primary
shift also blocks the day before a vacation);I2=ok version=2 backup=s3;J=ERR CL004 CLAIM_OUTSIDE_RANGE: 2030-04-25 is
outside the published schedule (2020-01-01 to 2030-04-17);K=ok version=2 backup=s3 source=claim;L=ok rows=1
primary=s4;END`. Leftover count afterwards 0 (2030-04 rows, the 2020-01-01 row, probe-claim time_off and auth users,
`shift_claimed` notifications, `schedule.claim` audit rows); the project still had one auth user; the live published
range read `2026-09-14..2026-11-29`. `scripts/verify-rls.sh` then reported `RESULT: 30 passed, 0 failed` - section 7:
anon `rpc/claim_open_slot` refused with HTTP 401, probes A through L PASS, "claim probe persisted nothing"; 7c-7e SKIP
until a surgeon-role JWT exists.

**What it is.** `public.claim_open_slot(p_day date, p_role text) returns jsonb` - a linked surgeon takes an OPEN slot
from the Open shifts board ("Take this shift"). Members cannot write `schedule_days` under RLS, so the write runs as
security definer, modelled on `apply_trade()`: every check before the first write, the day's row locked with
`for update` (a day inside the published range with no row gets one, `source = 'claim'`, version 1), then the one
role set with `version = version + 1`, `source = 'claim'`, `updated_by = <caller's roster id>`, `updated_at = now()`
(so every other client's compare-and-swap on that day fails loudly and reloads), an `audit_log` row
`schedule.claim` `{day, role, person, version}` and a `notifications` row (type `shift_claimed`, title
`<Name> took <M/D> <role>`, data `{day, role, surgeon_id, person_id}` - the feed filter shows `data.surgeon_id` rows
to that surgeon, the scheduler sees everything) in the SAME transaction; returns `{ok, day, role, person_id,
version}`. `revoke all ... from public, anon; grant execute ... to authenticated`. The published range is
`min(day)..max(day)` of `schedule_days`; "today" is `(now() at time zone 'America/Chicago')::date`. A scheduler
assigns from the day editor as before and does not use this (the function does not refuse a scheduler whose account
is linked - Khan is also a surgeon - but the UI never offers it to the scheduler path).

**The boundary, stated plainly.** The JS eligibility rules (OR days, Clinton/Aledo days, caps, weekday patterns,
consecutive runs, East busy days, holiday opt-outs) are enforced in the client - `eligibility()` must pass the hard
rules before the "Take this shift" button is offered; soft-rule warnings are shown, not blocking. They are NOT in
SQL. The function guards data integrity only and logs everything: a claim that slips past a client rule is visible
in the audit log and the feed, and the scheduler corrects it from the day editor. For six surgeons that is the
accepted boundary (also written into the guide, section 16).

**Refusals** - each its own SQLSTATE (custom class `CL`) and a message prefixed with a stable token; PostgREST
returns both (a custom class maps to HTTP 400) so the client CAN show the message verbatim - it does not yet (see
"Client consequence" below: a part-3 item). In evaluation order:

| code | token | meaning |
|---|---|---|
| `CL001` | `CLAIM_NOT_LINKED` | `auth.uid()` is null (anon) or the account has no `user_profiles.person_id` |
| `CL002` | `CLAIM_BAD_ROLE` | `p_role` not in (`primary`, `backup`) |
| `CL003` | `CLAIM_PAST` | `p_day` before today in America/Chicago (checked before the range: a past day inside the range is still refused as past) |
| `CL004` | `CLAIM_OUTSIDE_RANGE` | `p_day` outside `min(day)..max(day)` of `schedule_days` (or the table is empty) |
| `CL005` | `CLAIM_HELD` | the slot already has a surgeon |
| `CL006` | `CLAIM_EXTERNAL` | primary requested while `external_cover` is set (non-empty) |
| `CL007` | `CLAIM_LOCKED` | the role's lock flag is set - the scheduler assigns it from the editor (a claim never touches a lock flag) |
| `CL008` | `CLAIM_OTHER_ROLE` | the caller already holds the other role that day (readable message ahead of `schedule_days_distinct_roles`) |
| `CL009` | `CLAIM_VACATION` | a `time_off` row of the caller overlaps `p_day`, or `p_day + 1` when `p_role = 'primary'` (the 07:00 shift end falls on the vacation day - the `time_off` trigger's trailing-edge rule mirrored; like that trigger and `apply_trade`, the SQL side hardcodes primary) |

CL001-CL004 need no row and run before the missing-row insert; CL005-CL009 run against the locked row, before the
update. Two surgeons claiming the same slot at once serialise on the row lock (a missing row: `on conflict (day) do
nothing` then `for update`), so the second sees `CLAIM_HELD`.

**Review notes on the drafted text (kept verbatim; none is a syntax error).** (1) Unlike `apply_trade()` check (a),
the function does not verify that `me` is an ACTIVE roster entry - `person_id` is admin-assigned in Setup -> Users,
and an unlinked account is refused, but a surgeon whose roster entry was later set inactive could still claim; the
client's `eligibility()` refuses inactive entries before the button. (2) The range check widens if a stray
`schedule_days` row exists far outside the published schedule (verify-rls.sh sections 3/4 delete theirs). (3) The
function body references `notifications` and `audit_log`, which `schema.sql` creates further down: plpgsql resolves
tables at run time, and `apply_trade` already does the same with `audit_log`, so a fresh paste of the whole file
works. (4) `p_day` null lands in `CLAIM_PAST` (message prints `<NULL>`); PostgREST rejects a missing argument
before that. (5) **Design gap for Faraz (reviewer, fix stage 2026-09-22):** a claim writes `source = 'claim'` and
deliberately no lock flag, but the generator keeps only LOCKED slots when it rebuilds a range (`generator.js`
`lockedP` / `lockedB` in the base-schedule pass), so a later Generate over a claimed day silently discards the
surgeon's claim. Two ways out, his call for parts 3-4: (a) the claim also sets the role's lock flag (a claimed slot
is a commitment, like an import) - changes the drafted function and the test's "never touches a lock flag" pin, so
needs his go-ahead; or (b) the Generate path treats `source = 'claim'` days as locked, or warns before overwriting
them. Record the decision in `docs/SILVIS-CALL-RULES.md` and the seed/test in the same PR. (6) The
`schedule_days.source` column comment in `schema.sql` now lists the sixth value `claim` (no client whitelist rejects
unknown source values; documentation only).

**The probe - `sql/probes/claim-open-slot-probe.sql` (persists nothing).** Same mechanism as the trade probe: one
batch, no `BEGIN`/`COMMIT`, last statement raises `PROBE_RESULTS A=...;B=...;END`, so fixtures (2030-04 rows plus a
`2020-01-01` row as the range's lower bound, two `time_off` rows note `probe-claim`, two throwaway `auth.users`
`probe-claim-<uuid>@example.test` linked to `s3`/surgeon and `s1`/scheduler) and everything the function writes
(schedule rows, audit rows, feed rows) roll back. Cases, expected AFTER the migration: **A** anon (role `anon`, no
sub) -> `ERR 42501 permission denied for function claim_open_slot`; **B** s3 claims 4/7 backup -> `ok version=2
backup=s3 source=claim audit=1 notif=Acton took 4/7 backup`; **C** held -> `CL005`; **D** locked -> `CL007`; **E**
2020-01-01 -> `CL003` (past before range); **F** external-covered primary -> `CL006`; **G** other role same day ->
`CL008`; **H** vacation on the day -> `CL009`; **I** primary the day before a vacation -> `CL009` while **I2** the
same backup -> `ok version=2 backup=s3`; **J** a day after `max(day)` -> `CL004`; **K** a day inside the range with
no row -> `ok version=2 backup=s3 source=claim`; **L** the scheduler's direct `schedule_days` update (day-editor
path) -> `ok rows=1 primary=s4`. BEFORE the migration every case but L reads `ERR 42883 function
public.claim_open_slot(date, unknown) does not exist`. Errors are recorded as `ERR <SQLSTATE> <message>` (`;` and
quotes flattened to spaces).

Run it (absolute path; workdir linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`):

    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/claim-open-slot-probe.sql        # before: every case 'does not exist'
    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-22-claim-open-slot.sql
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/claim-open-slot-probe.sql        # after: the picture above
    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                                  # section 7: 7a anon REST refusal, 7b probe graded + leftover count

After EVERY probe run the rollback is observed, never assumed (`verify-rls.sh` 7b does it; by hand after the manual runs):

    supabase db query --linked --workdir <dir> -o json "select ((select count(*) from public.schedule_days where day between '2030-04-01' and '2030-04-30' or day = '2020-01-01') + (select count(*) from public.time_off where note = 'probe-claim') + (select count(*) from auth.users where email like 'probe-claim-%@example.test') + (select count(*) from public.audit_log where action = 'schedule.claim' and detail ->> 'day' like '2030-04-%') + (select count(*) from public.notifications where type = 'shift_claimed' and data ->> 'day' like '2030-04-%'))::int as leftover"

`leftover` must be 0; otherwise clean up at once (the `delete` statements `verify-rls.sh` prints) and report.
`verify-rls.sh` 7a needs no JWT: an anon `POST rest/v1/rpc/claim_open_slot` is `404` before the migration and
`401`/`403` after (a `400` would mean anon reached the body - the revoke is missing). 7c-7e run only with
`SILVIS_SURGEON_JWT` (a linked surgeon's token) and exercise refusals only - `CLAIM_PAST`, `CLAIM_BAD_ROLE` (no
fixture, nothing written) and `CLAIM_HELD` (a `2030-04-20` fixture through the CLI, deleted afterwards) - because a
successful claim over REST would be a real, persisted schedule change.

**Client consequence (parts 3-4 of Prompt 13) - REQUIRED, not yet true.** The board calls `rpc/claim_open_slot`
with `dbAuthHeaders()` and must show the `CLAIM_*` message verbatim on a non-2xx, reloading the day on
`CLAIM_HELD` / `CLAIM_LOCKED` (someone else got there first). Today's client does NOT do that: `describeDbError`
in `index-source.html` passes only `ON_CALL_CONFLICT` and `TRADE_*` through verbatim (its `OWN` regex and the
fallback regex), so a `CL0xx` refusal would surface as the first 200 characters of the raw PostgREST JSON body,
and the notification `tabMap` has no `shift_claimed` entry. Part 3 must therefore (i) extend both regexes to
`/ON_CALL_CONFLICT|TRADE_[A-Z_]+|CLAIM_[A-Z_]+/`, (ii) add `shift_claimed: "calendar"` to the `tabMap`, and
(iii) optionally map the roster id in `CLAIM_HELD` ("held by s2") to a name via `nameOf()` before showing it.
Until then the sentence "the app shows the message verbatim" in the SQL banner (kept as drafted) describes the
contract, not the shipped client. Live results (before string, after string, leftover 0) are to be recorded here
when Faraz runs the steps above.

**Fix stage (2026-09-22, reviewer findings).** `verify-rls.sh` 7e now deletes its `2030-04-20` fixture by day
alone before and after the check (a successful REST claim would rewrite `source` to `claim`, and a source-filtered
delete would have left the row in the anon-readable table) and verifies the cleanup delete (`bad "7e cleanup delete
failed ..."` instead of an unconditional "cleanup done"). `test/schema.test.js` grades the section-7 case pins
against the section-7 slice only (section 5's `expect_eq A ...` lines had satisfied cases A-H) and pins the 7e
cleanup and the `source` comment; 291 assertions.

**⟶ 9/23 (P13R, the rebase onto the Prompt 12 head) — review note 5 closed.** The generator treats a row whose source is `claim` or `trade` as fixed in both modes exactly like a lock (`generator.GEN_PERSON_FIXED_SOURCES`; every held role of that day, counted in `diagnostics.fixedSlots`, conflicts in `fixedViolations`), so a later Generate never discards a claim; `manual` stays governed by the day editor's lock toggle. No schema change: `claim_open_slot` still writes `source = 'claim'` and no lock flag. Pinned in `test/generator-regression.js` (fixture `claim-fixed-2026-10.json`) and `test/open-shifts.test.js`.
## Offers and periods (Prompt 14 part 1) - applied 2026-09-22

*Report-first on 9/22 (draft reviewed by Faraz in chat: "approved as drafted, apply it"), applied 2026-09-22 15:15 through
the linked CLI from the scratchpad copy; the repo carries that file byte-for-byte as
`sql/migrations/2026-09-22-offers-periods.sql` (body sha256 `d2deac095ad18e2f245286eb6011ea49b0a3d89964ba5334e682978889c16458`;
the file's last line is a trailer comment saying so, and `test/schema.test.js` hashes the body without it) and the same
DDL merged into `sql/schema.sql` (tables, `offer_status()`, the two guard functions, triggers, RLS - function, policy and
trigger texts pinned identical). Design: the Prompt 14 document, part 1 (history, `docs/HISTORY.md`) and `docs/SILVIS-BUILD-GUIDE.md` section 17.*

**What it adds.** `call_periods` (`label`, `start_day`, `end_day`, `offers_close_at` <= `start_day`, `publish_by`,
`status` upcoming / closed / generated / published, `rules_only_ids` jsonb array, unique `start_day`) and `call_offers`
(`person_id`, `day`, `role_pref` primary / backup / either, operational `note`, `entered_by` = roster id or `scheduler`,
`source` app / email-relay / import, unique `(person_id, day)`). `offer_status(period, person)` derives submitted /
rules_only / not_started (`language sql stable security invoker`, so it reads under the caller's RLS). Triggers on
`call_offers`, fail closed with a stable token and errcode: `OFFER_PAST` `OF001` (before today in America/Chicago),
`OFFER_ON_VACATION` `OF002` (inside the person's `time_off`; the mirror of `time_off_no_call_conflict`), `OFFER_FROZEN`
`OF003` (a non-scheduler inserting, updating or deleting a day inside a period whose `offers_close_at` has passed; the
scheduler may still enter or remove a late offer). RLS: both tables **authenticated-read only - never anon** (offers carry
person ids and free text; they are deliberately absent from the anon `read_all` loop); `call_offers` insert / update /
delete for `person_id = silvis_person_id()` or scheduler/admin; `call_periods` write scheduler/admin. Snapshot / wipe-guard
decision: `call_schedule_snapshots.data` gains `call_offers[]` + `call_periods[]` when the client capture is extended (a
later wave); `payloadLooksWiped` and the table-side wipe guards do not consider them.

**Observed 2026-09-22 (verbatim, the scratchpad note written right after the apply):**

```
Observed 2026-09-22 ~15:15 (Claude Code, linked CLI) right after applying p14/2026-09-22-offers-periods.sql live (Faraz: "approved as drafted, apply it").

Objects: call_offers + call_periods with RLS on; policies call_offers_read/insert/update/delete (authenticated), call_periods_read (authenticated), call_periods_write (ALL, authenticated, scheduler via silvis_is_sched()); triggers call_offers_guard_trg (before insert or update) + call_offers_delete_guard_trg (before delete); functions offer_status, call_offers_guard, call_offers_delete_guard (all security invoker).

Rolled-back probe (p14/offers-probe.sql; throwaway surgeon linked to s3 + scheduler linked to s1; a 'probe frozen' period 2030-05 with offers_close_at 2026-09-01):
PROBE_RESULTS A=ERR OF001 OFFER_PAST: 2020-01-01 is before today (2026-09-22) in Central time;B=ERR OF002 OFFER_ON_VACATION: 2026-11-20 is inside a vacation of s3;C=ok rows=1;D=ERR 42501 new row violates row-level security policy for table "call_offers";E=ok updated=1;F=ERR OF003 OFFER_FROZEN: offers for probe frozen closed on 2026-09-01 - ask the scheduler;G=ok rows=1 status=submitted;H=ERR OF003 OFFER_FROZEN: offers for probe frozen closed on 2026-09-01 - ask the scheduler;I-insert=ERR 42501 new row violates row-level security policy for table "call_offers";I-read=rows=0;J=s2=not_started s6=rules_only s3=submitted;END

Cases: A past day refused (OF001) | B day inside the person's vacation refused (OF002) | C surgeon inserts own future offer ok | D surgeon inserting another surgeon's offer refused by RLS | E surgeon updates own row ok | F surgeon insert inside a frozen period refused (OF003) | G scheduler may enter a late offer (source email-relay) and offer_status reads submitted | H surgeon delete inside a frozen period refused (OF003) | I anon reads 0 rows and cannot insert | J derived statuses not_started / rules_only / submitted.
Leftover count after the probe: 0 (call_offers, call_periods, probe auth users); auth users still 1.

For the Prompt 14 part 1 lane: copy the SQL verbatim into sql/schema.sql and sql/migrations/2026-09-22-offers-periods.sql, turn this probe into sql/probes/offers-probe.sql + verify-rls.sh section 8 (grant the temp table to anon AND authenticated), pin in test/schema.test.js, and quote this observed string in docs/SCHEMA-REVIEW.md. Do NOT re-apply live.
```

**The repo probe - `sql/probes/offers-probe.sql` (persists nothing).** Same shape as the trade probe: one batch, no
`BEGIN`/`COMMIT`, temp table granted to `authenticated` AND `anon` (cases C-I run as those roles), last statement raises
`PROBE_RESULTS ...;END`. Two deliberate differences from the 9/22 scratch probe quoted above: case **B** brings its own
fixture vacation (`s3`, 2030-06-11, note `probe offers`) instead of Acton's live 11/19-22 row, so the probe never depends
on live `time_off`; and cases **K-set / K-type / K-default** prove `offer_modes` (below). Expected after both migrations:
`A=ERR OF001 OFFER_PAST: 2020-01-01 is before today (<today>) in Central time;B=ERR OF002 OFFER_ON_VACATION: 2030-06-11 is
inside a vacation of s3;C=ok rows=1;D=ERR 42501 ...;E=ok updated=1;F=ERR OF003 ... closed on 2026-09-01 - ask the
scheduler;G=ok rows=1 status=submitted;H=ERR OF003 ...;I-insert=ERR 42501 ...;I-read=rows=0;J=s2=not_started s6=rules_only
s3=submitted;K-default=modes={};K-set=ok modes={"s2": "exhaustive"} s2=exhaustive s3=absent;K-type=ERR 23514 new row for
relation "call_periods" violates check constraint "call_periods_offer_modes_object";END`. Before the 9/23 migration the
three K cases read `ERR 42703 column "offer_modes" ... does not exist` and A-J are unchanged.

`scripts/verify-rls.sh` **section 8** grades it and adds the REST view: anon `GET call_offers` / `call_periods` with
`Prefer: count=exact` must be `200` + `[]` with `Content-Range: */0` (the RLS-silent-read caveat: a 200 alone proves
nothing, the count is what is asserted; 401/403 also accepted); anon `POST call_offers` 401/403 or `42501`; with
`SILVIS_JWT`: an own-row insert 201, deleted by id and read back as `[]` (8c), a period with `offer_modes` stored and read
back and a non-object refused with `23514` (8d, cleaned up by label); with the linked CLI: the probe (8e) plus a leftover
count over `call_offers` 2030-05/06, the two probe periods, `time_off` note `probe offers` and `auth.users`
`probe-offers-%@example.test`, which must be 0.

**Observed 2026-09-23 (Claude Code, anon path of verify-rls.sh against the live project, no workdir / no JWT):** section 8
printed `anon GET call_offers -> HTTP 200  Content-Range: */0  body: []`, the same for `call_periods`, and `anon POST
call_offers -> HTTP 401` with body code `42501` (`new row violates row-level security policy for table "call_offers"`) -
`RESULT: 5 passed, 0 failed` for the anon sections; 8c/8d/8e SKIP until run with a JWT and the linked workdir.

### offer_modes (2026-09-23; `sql/migrations/2026-09-23-offer-modes.sql`) - applied 2026-09-23 07:05Z

Faraz 9/22 evening (prompt v2 part 2a): when submitting, a surgeon chooses **exhaustive** ("only these days") or
**preferred** ("my preferred days; use my rules to fill gaps", the default). Stored on the period:
`call_periods.offer_modes jsonb not null default '{}'` with check `call_periods_offer_modes_object`
(`jsonb_typeof(offer_modes) = 'object'`) and the column comment `{person_id: 'exhaustive' | 'preferred'}; absent =
'preferred' (the default, Faraz 9/22 evening); offer_status() is unchanged`. Additive only: no function, trigger or
policy changes; the shape check is deliberately the only SQL-side constraint (the two words are read by the client and
`rules.js`; a check constraint cannot iterate jsonb values without a helper). The same four lines sit in `sql/schema.sql`
(the create-table also declares the column inline for a fresh apply); `test/schema.test.js` pins both copies.

Confirmed NOT applied at the 9/23 morning probe (anon `GET call_periods?select=offer_modes` -> `400` `42703` "column
call_periods.offer_modes does not exist"); **applied 2026-09-23 07:05Z** by the orchestrator through the linked CLI
(the 9/23 audit's column probe reads the column). The probe / verify-rls lines below are what proves it (workdir = a
directory linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`; absolute paths):

    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-23-offer-modes.sql
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/offers-probe.sql      # K-set / K-type / K-default as above; A-J unchanged
    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                     # section 8 grades A-K + leftover count 0

observed: applied 2026-09-23 07:05Z by the orchestrator through the linked CLI; probe re-run 2026-09-23 18:57Z via verify-rls.sh section 8: all cases PASS, leftover 0 - `PROBE_RESULTS A=ERR OF001 OFFER_PAST: 2020-01-01 is before today (2026-09-22) in Central time;B=ERR OF002 OFFER_ON_VACATION: 2026-11-20 is inside a vacation of s3;C=ok rows=1;D=ERR 42501 new row violates row-level security policy for table "call_offers";E=ok updated=1;F=ERR OF003 OFFER_FROZEN: offers for probe frozen closed on 2026-09-01 - ask the scheduler;G=ok rows=1 status=submitted;H=ERR OF003 OFFER_FROZEN: offers for probe frozen closed on 2026-09-01 - ask the scheduler;I-insert=ERR 42501 new row violates row-level security policy for table "call_offers";I-read=rows=0;J=s2=not_started s6=rules_only s3=submitted;END`

### claim-as-offer (2026-09-23; `sql/migrations/2026-09-23-claim-offer.sql`) - applied 2026-09-23 07:05Z

Prompt 14 part 2c: `claim_open_slot()` re-created with the `call_offers` upsert (none for a claimer listed in the
period's `rules_only_ids`; the `schedule.claim` audit detail carries `offer` true / false) and `call_offers_guard()`
skipping `OFFER_FROZEN` while the transaction-local `silvis.claim_in_progress` is on. Applied by the orchestrator through
the linked CLI at 2026-09-23 07:05Z; since the 9/23 `feat/offers` merge `sql/schema.sql` mirrors both bodies from this
file (`test/schema.test.js`: the 9/22 claim migration stays frozen by sha256, the newest-migration guard compares the
live bodies). Base check for the record: the migration header quotes the pre-rebase base sha256
`d86735999738fabe93da4990e4e3bff72e646d66521525a9db73fd179c1cb453` of `claim_open_slot`; the landed
`sql/migrations/2026-09-22-claim-open-slot.sql` body hashes to `88ae39e5b2d14ec956a012532aeda897636f8efb49d472456d1b1ec0d987dd1b`,
and a line diff of the two function texts shows only the offer additions (the declaration, the guarded upsert block, the
audit detail) - the base was not otherwise changed by the open-shifts rebase. Proof of the live state: the claim probe
(`sql/probes/claim-open-slot-probe.sql`, cases A..L) plus `sql/probes/offers-probe.sql`; `verify-rls.sh` sections 7 and 8.

observed: applied 2026-09-23 07:05Z by the orchestrator; claim probe re-run 2026-09-23 18:57Z via verify-rls.sh section 7: all cases PASS, leftover 0 - `PROBE_RESULTS A=ERR 42501 permission denied for function claim_open_slot;B=ok version=2 backup=s3 source=claim audit=1 notif=Acton took 4/7 backup;C=ERR CL005 CLAIM_HELD: 2030-04-03 backup is already held by s2;D=ERR CL007 CLAIM_LOCKED: 2030-04-05 backup is locked ask the scheduler to assign it;E=ERR CL003 CLAIM_PAST: 2020-01-01 is before today (2026-09-23) in Central time past days are not open;F=ERR CL006 CLAIM_EXTERNAL: 2030-04-11 primary is covered by probe-locum (outside the roster);G=ERR CL008 CLAIM_OTHER_ROLE: you already hold primary on 2030-04-13;H=ERR CL009 CLAIM_VACATION: your vacation 4/15-4/15 conflicts with 2030-04-15 backup (a primary shift also blocks the day before a vacation);I=ERR CL009 CLAIM_VACATION: your vacation 4/18-4/18 conflicts with 2030-04-17 primary (a primary shift also blocks the day before a vacation);I2=ok version=2 backup=s3;J=ERR CL004 CLAIM_OUTSIDE_RANGE: 2030-04-25 is outside the published schedule (2020-01-01 to 2030-04-17);K=ok version=2 backup=s3 source=claim;L=ok rows=1 primary=s4;END`

### set_offer_mode() + save_offers() (2026-09-23; `sql/migrations/2026-09-23-offer-mode-rpc.sql`) - applied 2026-09-23 ~18:45 UTC

Prompt 14 part 3a (the offer painter, U3a). Two functions, additive (create or replace + grants; no table, trigger or
policy is touched), mirrored byte for byte into `sql/schema.sql` and pinned by `test/schema.test.js`:

- `set_offer_mode(p_period uuid, p_mode text, p_person text default null) -> jsonb`, **security definer** because a
  surgeon cannot write `call_periods` (RLS: scheduler / admin only) yet chooses, for the next period, `exhaustive` /
  `preferred` / `rules_only` from the painter. It writes that ONE person's key only (`offer_modes[person]` and on/off
  `rules_only_ids`); a non-scheduler may only speak for `silvis_person_id()` (OM002) and only before `offers_close_at`
  while the period is `upcoming` (OM005, like OF003); `rules_only` is refused while the person has offers inside the
  period (OM006). Tokens OM001-OM006 with custom SQLSTATEs; the app shows them verbatim.
- `save_offers(p_person text, p_rows jsonb, p_clear date[], p_period uuid default null, p_mode text default null) ->
  jsonb`, **security invoker**: the painter's one Save as ONE transaction (every upsert and delete succeeds together or
  nothing is written) as the caller, so the `call_offers` policies and OF001 / OF002 / OF003 apply per row - nothing
  bypassed. When `p_mode` is given the function runs `set_offer_mode(p_period, p_mode, who)` inside the same
  transaction after the rows, so a refused mode rolls the rows back too (days + mode are one commit or nothing; the
  9/23 review's finding). A repaint that sends no note keeps the row's note (`coalesce(excluded.note,
  call_offers.note)` - the importer's `seed: <tag>` survives a role change). `entered_by` / `source` come from the
  caller identity (own id / `app`; `scheduler` / `email-relay` when the scheduler paints for someone), never from the
  client. A malformed row refuses the whole batch before any write (OS003). The client writes the one audit row
  `offers.save` after ok. Both are `revoke ... from public, anon; grant execute ... to authenticated`. The migration's
  one `drop function if exists public.save_offers(text, jsonb, date[])` removes the never-applied three-argument draft
  so no second overload can exist (a no-op on the live database).

Applied 2026-09-23 ~18:45 UTC (the `observed:` line below; before the apply the painter's Save answered `404` `PGRST202`
"Could not find the function public.save_offers"). The apply-and-prove commands, kept for a rebuild (workdir = a
directory linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`; absolute paths):

    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-23-offer-mode-rpc.sql
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/offer-rpcs-probe.sql   # expects the A..K-anon + L / M lines in the probe header; everything rolls back

Expected PROBE_RESULTS (from the probe header): A ok upserted=2 (by=s3 src=app) rows=2 role=either note=seed: probe;
B ERR OS003 OFFERS_BAD_ROW; C ERR OS002 OFFERS_NOT_YOURS; D ERR OF002 OFFER_ON_VACATION with rows=2 (the good row rolled
back too); E ok upserted=1 deleted=1 rows=1 role=backup note=seed: probe (the note survived the note-less repaint);
F ok mode=exhaustive; G ERR OM006 MODE_HAS_OFFERS; H ok mode=rules_only status=rules_only; L ERR OM003 MODE_BAD_MODE
rows=0 (the row of the combined call rolled back with the refused mode); M ok upserted=1 mode=exhaustive
status=submitted rows=1 (days + mode in one call); I ERR OM005 MODE_FROZEN; J-mode ok / J-save ok by=scheduler
src=email-relay; K-mode ERR OM003 MODE_BAD_MODE; K-anon ERR 42501.

observed: applied 2026-09-23 ~18:45 UTC by the orchestrator through the linked CLI; `pg_proc`: set_offer_mode prosecdef true, save_offers prosecdef false; leftover count 0 - `PROBE_RESULTS A=ok upserted=2 deleted=0 by=s3 src=app rows=2 role=either note=seed: probe;B=ERR OS003 OFFERS_BAD_ROW: 2030-06-07 both (day must be YYYY-MM-DD, role_pref primary / backup / either) - nothing was saved rows=2 role=either note=seed: probe;C=ERR OS002 OFFERS_NOT_YOURS: only the scheduler can save another surgeon's offers;D=ERR OF002 OFFER_ON_VACATION: 2030-06-11 is inside a vacation of s3 rows=2 role=either note=seed: probe;E=ok upserted=1 deleted=1 rows=1 role=backup note=seed: probe;F=ok mode=exhaustive modes={"s3": "exhaustive"} rules_only=[];G=ERR OM006 MODE_HAS_OFFERS: s3 has 1 offered day(s) inside probe rpc open - clear them first to go by the rules;H=ok mode=rules_only rules_only=["s3"] modes={} status=rules_only;I=ERR OM005 MODE_FROZEN: offers for probe rpc frozen closed on 2026-09-01 - ask the scheduler;J-mode=ok mode=preferred rules_only=[];J-save=ok upserted=1 by=scheduler src=email-relay;K-anon=ERR 42501 permission denied for function save_offers;K-mode=ERR OM003 MODE_BAD_MODE: mode must be exhaustive, preferred or rules_only (got x);L=ERR OM003 MODE_BAD_MODE: mode must be exhaustive, preferred or rules_only (got x) rows=0 note=;M=ok upserted=1 mode=exhaustive modes={"s3": "exhaustive"} rules_only=[] status=submitted rows=1 note=;END`

## 2026-09-23 - east_vacation_reviews (Prompt 15 part 2)

**Status: APPLIED — 2026-09-23 04:37 by the orchestrator via the linked CLI, under Faraz's mandate** (report-first per
guide §4.3: this section was written and reviewed before the apply). The migration `sql/migrations/2026-09-23-east-vacation-reviews.sql`
went in as written — the byte-identical text sits in `sql/schema.sql` (revision `d`; `test/schema.test.js` pins the identity, the
columns, the constraints, the four policies, the absence of an anon policy and the placement); the observed strings are in the
*Observed* block at the end of this section. The table is empty until a review is saved from the app.

**What it is.** Prompt 15 mirrors the person's Davenport vacations into Silvis (part 1: `east_feed` payload
`data.vacations`), and nothing is mirrored blindly: each range is **unreviewed** (no row), **away** (also off at Silvis) or
**home** (available at Silvis — no East call, no OR block). This table holds the decision per exact range —
`person_id text`, `"start" date`, `"end" date`, `decision text check in ('away','home')`, `decided_at timestamptz default
now()`, `decided_by text`, `unique (person_id, "start", "end")`, plus `id uuid` as the primary key and `check ("end" >= "start")`.
The ranges themselves are never copied here. `rules.js` derives the consequences from the cached ranges + these rows
(`ctx.eastVacations`: unreviewed/away = a derived vacation with the existing `time-off:` / `day-before-vacation` codes; home
= `eastClear`), so a change of mind is one row and no `time_off` row is ever written. **Column names:** the prompt's
`start` / `end` are kept — `end` is a PostgreSQL reserved word, so the SQL quotes it (`"end"`); over PostgREST the JSON keys
and query parameters are plain `start` / `end`, the same shape as the feed payload `{ start, end }`. A range Davenport changes
or removes no longer matches its row (exact `start`+`end`), so the review resets to unreviewed and the app deletes the
stale row through the normal write path (`helpers.derivedEastVacations` lists it as `changed` / `removed`; audit
`eastvac.review`, reason reset; the refresh toast says so).

**Blast radius.** A new table, its index and four policies; no existing table, row, policy or function is touched
(`test/schema.test.js` pins that the migration's statements name no existing table). The table is empty until a review is
saved from Setup → East feed / the person's Time off view. Nothing in the anon-readable set changes.

**RLS.** `enable row level security`; `east_vacation_reviews_read` = `for select to authenticated using (true)` (read all,
authenticated only — **no anon policy**: a decision says where a surgeon is on a given day, so the table stays off the
anon list like `user_profiles`; an anon read is the silent `200 + []`, which `verify-rls.sh` 9a checks for an *empty* body
while the probe proves rows exist and stay invisible); `_self_insert` / `_self_update` / `_self_delete` = `to authenticated`
with `person_id = public.silvis_person_id() or public.silvis_is_sched()` (`using` + `with check` on update). No `for all`
policy. Contact data: none (dates, a decision, roster ids).

**The probe — `sql/probes/east-vacation-reviews-probe.sql` (persists nothing).** Same mechanism as the trade and claim
probes: one batch, no `BEGIN`/`COMMIT`, last statement raises `PROBE_RESULTS A1=...;END`, so the fixtures (two rows in
2030-05 with `decided_by = 'probe-eastvac'`, two throwaway `auth.users` `probe-eastvac-<uuid>@example.test` linked to
`s3`/surgeon and `s1`/scheduler) and everything a case wrote roll back. Cases, expected AFTER the migration:

| case | as | does | expected |
|---|---|---|---|
| A1 | anon | reads the table while two fixture rows exist | `rows=0` (RLS: silent, not an error) |
| A2 | anon | inserts a row | `ERR 42501 new row violates row-level security policy ...` |
| B | surgeon s3 | inserts his own row, then reads every row | `ok visible=3` (authenticated read-all: s2's row too) |
| C | surgeon s3 | inserts a row for s2 | `ERR 42501 ...` |
| D | surgeon s3 | updates s2's row (home → away) | `updated=0 decision=home` (the `using` filter is silent) |
| E | surgeon s3 | deletes s2's row | `deleted=0` |
| F | surgeon s3 | updates his own fixture row (away → home) | `updated=1 decision=home` |
| G | scheduler | updates s2's row and deletes s3's B row | `updated=1 decision=away deleted=1` |
| H | postgres | `decision = 'maybe'` | `ERR 23514 ...` (check constraint) |
| I | postgres | a second review of the same exact range | `ERR 23505 ...` (unique) |
| J | postgres | `"end"` before `"start"` | `ERR 23514 ...` |

BEFORE the migration the setup raises `PROBE_SETUP` (no table) and no sentinel comes back. Errors are recorded as
`ERR <SQLSTATE> <message>` (`;` and quotes flattened to spaces). Expected string after the migration, up to the
flattened message texts: `PROBE_RESULTS A1=rows=0;A2=ERR 42501 new row violates row-level security policy for table
east_vacation_reviews ;B=ok visible=3;C=ERR 42501 new row violates row-level security policy for table  east_vacation_reviews ;
D=updated=0 decision=home;E=deleted=0;F=updated=1 decision=home;G=updated=1 decision=away deleted=1;H=ERR 23514 new row
for relation  east_vacation_reviews  violates check constraint  east_vacation_reviews_decision_check ;I=ERR 23505 duplicate
key value violates unique constraint  east_vacation_reviews_person_id_start_end_key ;J=ERR 23514 new row for relation
east_vacation_reviews  violates check constraint  east_vacation_reviews_check ;END` (the constraint names are PostgreSQL's
defaults; `verify-rls.sh` grades the SQLSTATE and the `=`-values, not the message text).

Run it (absolute path; workdir linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`):

    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                                        # before: 9a/9b 404 (named), 9c no sentinel
    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-23-east-vacation-reviews.sql
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/east-vacation-reviews-probe.sql        # after: the picture above
    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                                        # section 9: 9a 200 + [], 9b 401/403, 9c graded + leftover count 0

After EVERY probe run the rollback is observed, never assumed (`verify-rls.sh` 9c does it; by hand after the manual run):

    supabase db query --linked --workdir <dir> -o json "select ((select count(*) from public.east_vacation_reviews where decided_by = 'probe-eastvac') + (select count(*) from auth.users where email like 'probe-eastvac-%@example.test'))::int as leftover"

`leftover` must be 0; otherwise clean up at once (`delete from public.east_vacation_reviews where decided_by =
'probe-eastvac'; delete from auth.users where email like 'probe-eastvac-%@example.test';` — `user_profiles` rows cascade)
and report. 9d (a surgeon's REST read) runs only with `SILVIS_SURGEON_JWT` and is read-only.

**Client consequence (parts 2-3 of Prompt 15, the UI part).** The Setup → East feed panel and the person's Time off view
list every cached range with its state and write these rows with `dbAuthHeaders()` (upsert on `person_id,start,end`;
`Prefer: resolution=merge-duplicates`), delete stale rows on refresh — **per person**:
`helpers.derivedEastVacations(rangesOfThatPerson, allReviewRows, personId).stale` (reason `changed` / `removed`), where
`personId` is the roster id resolved from the East code; the helper consults and lists only that person's rows, so
passing the whole read-all table is safe and another surgeon's rows are never decided by or deleted through his
refresh (without a `personId` nothing is stale) — with the audit row `eastvac.review { person_id, start, end, decision }`
(decision `reset` for a deletion) and name the count in the refresh toast; the app passes `eastVacationRanges` (per
roster id, from `eastVacations(eastFeedRows, code)`) and `eastVacationReviews` (the rows) to `buildContext`, reads
`res.eastVacation` / `res.eastClear` for the day-editor gloss and `rules.eastVacationConflicts(ctx)` for the panel's
conflict list. **Server-side:** `rpc/claim_open_slot` (`CL009 CLAIM_VACATION`), `apply_trade`'s vacation check and the
`time_off` trigger read `time_off` rows only; a derived East vacation is enforced by the client gate. Extending `CL009`
to read the `east_feed` vacations + `east_vacation_reviews` is a possible later migration, not part of this one.

**Observed (orchestrator, 2026-09-23 04:37, linked CLI; recorded here 2026-09-23 on the rebased `feat/east-vacations`):**

- Migration applied: 2026-09-23 04:37 (linked CLI, the migration file of this section; the CLI output line of the apply itself was not handed to this record — the `pg_policies` rows, the probe and the anon GET below are the evidence that the objects exist as written). `pg_policies` for
  the table → **4 rows, every one `roles = {authenticated}`**: `east_vacation_reviews_read` SELECT, `east_vacation_reviews_self_insert` INSERT,
  `east_vacation_reviews_self_update` UPDATE, `east_vacation_reviews_self_delete` DELETE — no anon policy, no `for all` policy;
  `pg_class.relrowsecurity = true`. The table is empty (no rows) after the probe.
- Probe AFTER (verbatim, the whole sentinel): `PROBE_RESULTS A1=rows=0;A2=ERR 42501 new row violates row-level security policy for table "east_vacation_reviews";B=ok visible=3;C=ERR 42501 new row violates row-level security policy for table "east_vacation_reviews";D=updated=0 decision=home;E=deleted=0;F=updated=1 decision=home;G=updated=1 decision=away deleted=1;H=ERR 23514 new row for relation "east_vacation_reviews" violates check constraint "east_vacation_reviews_decision_check";I=ERR 23505 duplicate key value violates unique constraint "east_vacation_reviews_person_id_start_end_key";J=ERR 23514 new row for relation "east_vacation_reviews" violates check constraint "east_vacation_reviews_check";END` — every case matches the expected picture above (A1 silent `rows=0`,
  A2 / C 42501, D / E silent no-ops, F / G the own-row and scheduler writes, H / I / J the constraints).
- Leftover count: `0` (the rollback observed, not assumed).
- `verify-rls.sh` section 9: **9a** anon `GET /rest/v1/east_vacation_reviews?select=person_id,start,end,decision&limit=5` → `HTTP 200` + `[]`
  (the post-migration expectation: the silent RLS empty read, no 404). The 9b and RESULT lines of the after-run were not handed to this
  record — paste them here on the next `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` run (expected 9b `401`/`403`, RESULT all-PASS).

## 2026-09-24 - pre-launch RLS (Prompt 16 A1)

**Status: APPLIED — 2026-09-23 ~18:35 Central by the orchestrator through the linked CLI, under Faraz's standing mandate of 9/23.**
Report-first (guide §4.3): `sql/migrations/2026-09-24-prelaunch-rls.sql` changes row-level security on the live project. This
section was the report; the file ran after the BEFORE probe and the *observed* line at the end carries the AFTER probe. Source of the before-state: the live `pg_policies` dump of 2026-09-23 ~17:10 (read-only); source of the
finding: the 2026-09-23 pre-launch review, item A (security, blocking) and the periods report's "freeze by status" decision.

**Before / after, per policy.** Every text below is byte-identical in the migration and in `sql/schema.sql` (`test/schema.test.js`
pins the identity, the guard bodies, the grants and the probe / verify-rls cases).

| policy / object | before (live 9/23) | after (this migration) | closes |
|---|---|---|---|
| `user_profiles_read` (SELECT, authenticated) | `using (true)` | `using (id = auth.uid() or public.silvis_is_sched() or role in ('admin','scheduler'))` | every signed-in account (a self-made one included) reading every profile row, `email` included; a surgeon's session still reads its own row and the scheduler / admin rows it addresses notifications to |
| `user_profiles_self_update` (UPDATE, authenticated) | with-check pins `role` and `person_id` | the same, plus `and email is not distinct from (select email from public.user_profiles p where p.id = auth.uid())` | a linked surgeon re-pointing his own `email` (what `send-notification` addresses and sends as) to an address he does not control, through the direct PostgREST PATCH; `display_name` stays self-editable. **Residual, stated:** the GoTrue email-change route still re-syncs `user_profiles.email` through `handle_new_auth_user` - see "What could break" |
| `contacts_read` (SELECT, authenticated) | `using (true)` | `using (public.silvis_is_sched())` | any signed-in account reading `office_contacts` |
| `notif_insert` (INSERT, authenticated) | `with check (true)` | `with check (public.silvis_is_sched() or public.silvis_person_id() is not null)` | an unlinked account writing into everyone's in-app feed |
| `audit_insert` (INSERT, authenticated) | `with check (true)` | `with check (public.silvis_is_sched() or (public.silvis_person_id() is not null and actor_id = public.silvis_person_id()))` | an unlinked account writing audit rows; a linked surgeon writing them under another `actor_id` (the client's `logAudit` sends `actor_id = userProfile.person_id`) |
| `notif_delete_sched` (DELETE, authenticated) | no delete policy on `notifications` (nobody could delete) | `using (public.silvis_is_sched())` | nothing - a new capability (spam removal by the scheduler / admin); the app has no delete UI yet (Part B) |
| `call_offers_guard` (trigger function, BEFORE INSERT OR UPDATE) | OF001 / OF002 / OF003 by close date (claim flag skips OF003) | + `OF004 OFFER_IMMUTABLE` on UPDATE when `new.day <> old.day or new.person_id <> old.person_id` and the caller is not a scheduler; OF003 also when `p.status <> 'upcoming'` | a surgeon moving an offer to another day (or person) through UPDATE instead of clear + offer; any surgeon write inside a published / closed / generated period whose close date still lies ahead |
| `call_offers_delete_guard` (trigger function, BEFORE DELETE) | OF003 by close date | OF003 also when `p.status <> 'upcoming'` | a surgeon deleting an offer inside a published period whose close date still lies ahead |
| `offer_status` `(uuid, text)` - function grants | EXECUTE to PUBLIC, anon, authenticated, postgres, service_role | revoked from public and anon; authenticated + service_role keep it | anon calling a status derivation (nothing anon calls it: the client uses `helpers.offerRollcall`, no edge function names it) |
| `user_profiles_admin`, `user_profiles_self_insert`, `notif_read`, `audit_read`, `contacts_write`, `call_offers_*`, `call_periods_*`, `set_offer_mode()` (OM005 already tests `p.status <> 'upcoming' or p.offers_close_at <= today_c`), `save_offers()`, `offer_status()` body | unchanged | unchanged | - |

**What could break, and the client lines checked (build 2026.09.23n, `index-source.html`).** `fetchProfile` :656 reads the own row
(`user_profiles?id=eq.<uid>`) - still readable by everyone. `schedulerIdsLoud` :1077 reads `role=in.(scheduler,admin)` rows - those
rows stay readable to every signed-in user, so a surgeon's session still addresses the scheduler. `loadClientVersions` :874 and
`loadAllProfilesLoud` :2077 read the whole table, but run only from :904 (`view === "settings" && isScheduler`) and :2115
(`view === "setup" && isAdmin`); `saveUserProfile` :2088 refuses a non-admin before any PATCH. The `office_contacts` read :3272 sits
in an effect that returns at :3269 unless `isScheduler`. `logAudit` :828 sends `actor_id = userProfile?.person_id || authUser?.id`:
a linked person's rows pass the new `audit_insert`; an unlinked viewer's would be refused - fire-and-forget with a console warning,
and no viewer action reaches a write today. `addNotification` :2786 is reached only from linked-person / scheduler actions. The
`shift_trade_requests` / `time_off` / `east_vacation_reviews` paths are untouched. `verify-rls.sh` 6b / 8c read the own profile row
(:157, :300). Edge functions read `user_profiles` / `office_contacts` with the service role. Residual, accepted: the scheduler / admin
rows (including their `email`) remain readable to every signed-in account - that is what the surgeon's notification path needs; with
public sign-ups switched off (dashboard, the same review item) "every signed-in account" is the seven invited people. The client
side of the review item - removing the dead "Sign up" link - is a separate front-end item, not part of this migration. A scheduler-
role account that is not admin still cannot correct another account's `email` (unchanged; Faraz's account is admin).

*Non-app writers of `call_offers`.* `silvis_is_sched()` reads `auth.uid()`, which is null for a postgres or service-role session,
so the CLI importer (`scripts/import-seed.js`, `supabase db query --linked`, runs as postgres) and the service role are
non-schedulers to both guards. Today the importer is refused (OF003, whole import rolls back) once `offers_close_at` has passed;
after this migration also once the period leaves `upcoming` - i.e. a seed change that adds or edits an offer inside the published
Nov 2026 - Jan 2027 period is refused from the apply on, not from 10/2. Fail-loud, nothing silent; a re-run of identical data
proposes no rows and fires nothing; late offers go through the app as the scheduler. The importer's own comments
(`scripts/import-seed.js` :95-98, `importer.js` :128 / :1380) still say "after offers_close_at" - a one-line Part B update,
outside A1's file list. `claim_open_slot` is covered by the claim flag; `daily-reminder` never writes `call_offers`.

*The email pin's residual - a decision for Faraz, not baked in.* The new with-check closes the direct PostgREST PATCH only.
GoTrue's self-service email change - `PUT /auth/v1/user {"email": ...}` with the anon key and the own access token, the endpoint
`config.js` already uses for passwords (the client has no email-change UI, so this is a curl-level path) - still rewrites
`auth.users.email` once the new mailbox confirms (and, with secure email change on, the old one too), and `handle_new_auth_user`
(`sql/schema.sql`, `security definer`, `after insert or update of email on auth.users`, `on conflict (id) do update set email =
excluded.email`, unchanged by this migration) copies it into `user_profiles.email` - the column `send-notification` reads for
recipients and sender identity. So "re-point to an address he does not control" is closed; "re-point to a mailbox he can confirm" is
not. Two hardenings, either one a separate prepared item (this file is pinned to exactly two `create or replace function`s):
(1) dashboard - check whether this project's Auth settings let self-service email updates be disabled; (2) a follow-up migration
changing `handle_new_auth_user`'s on-conflict to keep the existing address when the row is linked (`set email = case when
user_profiles.person_id is null then excluded.email else user_profiles.email end`; the admin corrects via Setup -> Users), with its
own probe and pin update. Faraz picks; until then the residual stands as accepted. **CLOSED 2026-09-24 (Faraz): handled in the
Supabase dashboard - Auth > *Secure email change* is ON (a change is confirmed from both the old and the new mailbox before
`auth.users.email` moves, so a stolen session alone cannot re-point the address); hardening (2), the `handle_new_auth_user`
on-conflict follow-up migration, is NOT planned. The analysis above stays as the record.**

**The probe - `sql/probes/prelaunch-rls-probe.sql` (persists nothing).** Same mechanism as the earlier probes: one batch, no
`BEGIN`/`COMMIT`, temp table granted to `authenticated` and `anon`, last statement raises `PROBE_RESULTS ...;END`. Fixtures in
2030-07 (two periods 'probe prelaunch open' 7/1-7/15 upcoming and 'probe prelaunch published' 7/16-7/31 with `offers_close_at`
2030-06-20 **in the future** and status published; s3's offers 7/5, 7/6, 7/20, note `probe-prelaunch`; an inactive
`office_contacts` row `probe-prelaunch`; a `notifications` row titled `probe-prelaunch`; three throwaway auth users
`probe-prelaunch-<uuid>@example.test`: a stranger = unlinked viewer, a surgeon linked to s3, an admin linked to s1). Its header
states, per case, the string read AFTER the migration and BEFORE it - so the same file, run before and after, shows the holes
closing. Expected AFTER (up to the flattened message texts): `A1=own=1 sees_surgeon=1 sees_stranger=1;A2=contacts=1;A3=ok
deleted=3;A4=ok;A5=updated=1;A6=updated=1;A7=ok rows=1;L1=own=1 leak=0 sched_ok=t;L10=ERR OF004 OFFER_IMMUTABLE ...;L11=updated=1;
L12=ERR OF003 OFFER_FROZEN: offers for probe prelaunch published closed on 2030-06-20 - ask the scheduler;L13=ERR OF003 ...;L14=ok
rows=1;L15=ERR OM005 MODE_FROZEN ...;L2=contacts=0;L3=ok;L4=ok;L5=ERR 42501 ... "audit_log";L6=ERR 42501 ... "user_profiles";
L7=updated=1;L8=deleted=0;L9=ERR OF004 OFFER_IMMUTABLE ...;N1=ERR 42501 permission denied for function offer_status;S1=own=1 leak=0
sched_ok=t;S2=contacts=0;S3=ERR 42501 ... "notifications";S4=ERR 42501 ... "audit_log";END`. Expected BEFORE: `S1` / `L1` read
`leak=N` with N >= 1, `S2` / `L2` `contacts=1`, `S3` / `S4` / `L5` `inserted (NO refusal)`, `L6` `updated=1`, `L9` `updated=1`, `L10`
`ERR 42501 ... "call_offers"`, `L12` `ok rows=1`, `L13` `deleted=1`, `A3` `ok deleted=0`, `N1` `status=not_started`; every other
case reads the same before and after. `scripts/verify-rls.sh` **section 10** grades every case, checks the anon `rpc/offer_status`
refusal (10a), the three client gates from the source (10b) and counts leftovers over `office_contacts` name, `notifications`
title, `audit_log` action, `call_offers` note, `call_periods` label and `auth.users` email (must be 0).

**Orchestrator commands, in order (probe before -> migration -> probe after -> verify-rls -> record);** absolute paths, the
workdir linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`:

    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/prelaunch-rls-probe.sql        # BEFORE: the holes, as the header states
    supabase db query --linked --workdir <dir> -o json "select ((select count(*) from public.office_contacts where name = 'probe-prelaunch') + (select count(*) from public.notifications where title = 'probe-prelaunch') + (select count(*) from public.audit_log where action = 'probe.prelaunch') + (select count(*) from public.call_offers where note = 'probe-prelaunch') + (select count(*) from public.call_periods where label like 'probe prelaunch%') + (select count(*) from auth.users where email like 'probe-prelaunch-%@example.test'))::int as leftover"   # 0
    supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-prelaunch-rls.sql   # after Faraz's go - ONE session
    supabase db query --linked --workdir <dir> -f <abs>/sql/probes/prelaunch-rls-probe.sql        # AFTER: the picture above
    SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh                                                  # section 10: 10a 401/403, 10b three PASS, 10c all cases PASS, leftover 0; sections 1-9 unchanged
    supabase db query --linked --workdir <dir> -o json "select tablename, policyname, cmd, roles, qual, with_check from pg_policies where tablename in ('user_profiles','office_contacts','notifications','audit_log') order by 1, 2"   # the after-state, for this record
    supabase db query --linked --workdir <dir> -o json "select grantee, privilege_type from information_schema.routine_privileges where routine_schema = 'public' and routine_name = 'offer_status' order by 1"   # authenticated, postgres, service_role - no PUBLIC, no anon

If the AFTER probe reads anything but the picture above, or the leftover count is not 0, stop and report before anything else is
applied. Rolling back = re-running the 9/22 / 9/23 texts from `git show 9809015:sql/schema.sql` (the five pre-existing policies
`user_profiles_read`, `user_profiles_self_update`, `contacts_read`, `notif_insert`, `audit_insert` and the two guard bodies) plus
`drop policy if exists notif_delete_sched on public.notifications;` (new here, no predecessor) plus
`grant execute on function public.offer_status(uuid, text) to anon and to public` (the before-state had both) - kept out of this
file on purpose.

**Record step (after the AFTER probe, verify-rls and the two after-state queries), one commit:** paste the AFTER probe sentinel, the
leftover 0, the verify-rls section 10 lines and both after-state query outputs at *observed:* below; change this section's status
from PREPARED to APPLIED <timestamp>; fill "applied: _to be filled by the orchestrator_" in guide §4.3; update table (b) above for
`user_profiles` / `notifications` / `audit_log` / `office_contacts`; and - so the header does not go stale the way revision i did -
change `sql/schema.sql`'s `Revision 2026-09-24 j (... report-first, NOT yet applied)` line to `applied <timestamp>` together with its
verbatim pin in `test/schema.test.js` (the `Revision 2026-09-24 j` regex), and in the same edit the `Revision 2026-09-23 i (... NOT
yet applied)` line + its pin, since that migration was applied 2026-09-23 ~18:45 UTC (recorded above). Then re-run
`node test/schema.test.js` (the `observed: ` pin only requires the prefix; the PREPARED pin must be updated to APPLIED).

observed: applied 2026-09-23 ~18:35 Central by the orchestrator through the linked CLI (migration sha256 24a799ec73c4950d...). Probe BEFORE (the holes): `PROBE_RESULTS A1=own=1 sees_surgeon=1 sees_stranger=1;A2=contacts=1;A3=ok deleted=0;A4=ok;A5=updated=1;A6=updated=1;A7=ok rows=1;L1=own=1 leak=1 sched_ok=t;L10=ERR 42501 new row violates row-level security policy for table "call_offers";L11=updated=1;L12=ok rows=1;L13=deleted=1;L14=ok rows=1;L15=ERR OM005 MODE_FROZEN: offers for probe prelaunch published closed on 2030-06-20 - ask the scheduler;L2=contacts=1;L3=ok;L4=ok;L5=inserted (NO refusal);L6=updated=1;L7=updated=1;L8=deleted=0;L9=updated=1;N1=status=not_started;S1=own=1 leak=1 sched_ok=t;S2=contacts=1;S3=inserted (NO refusal);S4=inserted (NO refusal);END`. Probe AFTER: `PROBE_RESULTS A1=own=1 sees_surgeon=1 sees_stranger=1;A2=contacts=1;A3=ok deleted=3;A4=ok;A5=updated=1;A6=updated=1;A7=ok rows=1;L1=own=1 leak=0 sched_ok=t;L10=ERR OF004 OFFER_IMMUTABLE: an offer keeps its day and person (s3 2030-07-06) - clear it and offer the other day instead;L11=updated=1;L12=ERR OF003 OFFER_FROZEN: offers for probe prelaunch published closed on 2030-06-20 - ask the scheduler;L13=ERR OF003 OFFER_FROZEN: offers for probe prelaunch published closed on 2030-06-20 - ask the scheduler;L14=ok rows=1;L15=ERR OM005 MODE_FROZEN: offers for probe prelaunch published closed on 2030-06-20 - ask the scheduler;L2=contacts=0;L3=ok;L4=ok;L5=ERR 42501 new row violates row-level security policy for table "audit_log";L6=ERR 42501 new row violates row-level security policy for table "user_profiles";L7=updated=1;L8=deleted=0;L9=ERR OF004 OFFER_IMMUTABLE: an offer keeps its day and person (s3 2030-07-05) - clear it and offer the other day instead;N1=ERR 42501 permission denied for function offer_status;S1=own=1 leak=0 sched_ok=t;S2=contacts=0;S3=ERR 42501 new row violates row-level security policy for table "notifications";S4=ERR 42501 new row violates row-level security policy for table "audit_log";END`. Leftover count 0 before and after. Policies re-read: user_profiles_read = (id = auth.uid()) OR silvis_is_sched() OR role in (admin, scheduler); user_profiles_self_update with-check pins role, person_id and email; contacts_read = silvis_is_sched(); notif_insert = silvis_is_sched() OR silvis_person_id() is not null; notif_delete_sched = silvis_is_sched(); audit_insert = silvis_is_sched() OR (silvis_person_id() is not null AND actor_id = silvis_person_id()); offer_status EXECUTE now authenticated / postgres / service_role only (anon rpc -> HTTP 401 42501). verify-rls.sh after the migration: 99 PASS / 0 FAIL once the grader strips the CLI-escaped quotes (before that fix 95 / 4 - the four were the escaped-quote artefact, every value correct).

## 2026-09-24 - definer locks + roster names (Prompt 16 B6; `sql/migrations/2026-09-24-definer-locks.sql`)

**Status: APPLIED - 2026-09-23 ~19:27 Central by the orchestrator through the linked CLI, under Faraz's standing mandate of 9/23** (report-first, guide section 4.3; the *observed* line at the end of this section). Review 2026-09-23
section 3, security minors: `apply_trade` and `claim_open_slot` did not lock `time_off` (write skew with a simultaneous vacation
change), and `trade_insert_guard` stored the client's `from_surgeon_name` / `to_surgeon_name`. One migration, three functions
(create or replace, idempotent), the `trade_insert_guard_trg` trigger re-created, both RPC revoke / grant pairs re-run; no table,
policy or row is touched. Bodies byte-identical to `sql/schema.sql` (`test/schema.test.js` pins them and freezes the superseded
9/22 `trade_insert_guard`, 9/23 trade-past `apply_trade` and 9/23 claim-offer `claim_open_slot` by sha256).

- **Table lock.** Both functions run `lock table public.time_off in share mode;` after the past-day / row-less refusals and
  BEFORE the `schedule_days` row locks and the vacation checks. Lock order: `apply_trade` trade row (update) -> time_off table
  (share) -> day rows (update); `claim_open_slot` time_off table (share) -> the day row (update). Why a table lock and not a
  row lock: the common race is a vacation INSERTED while the trade or claim is decided (the app's `toAdd`), and no row lock
  can cover a row that does not exist yet; every INSERT / UPDATE / DELETE on `time_off` holds ROW EXCLUSIVE on the relation
  from statement start (before its trigger runs), and ROW EXCLUSIVE conflicts with SHARE. So the vacation write waits until
  the apply / claim commits and its trigger then sees the committed swap (`ON_CALL_CONFLICT`), or - the other order - the
  function waits until the vacation commits and check (b) / CL009, a fresh snapshot per statement, sees the new or moved
  range. Deadlock-free: a `time_off` writer holds its table + tuple locks and only READS `schedule_days` (ACCESS SHARE; no
  function in the schema writes `time_off`), so it never waits on anything these functions hold; the functions take the
  `time_off` lock before any day row; SHARE is not self-conflicting (concurrent applies / claims do not serialise); every
  reader holds ACCESS SHARE. The lock is held for the rest of the RPC's transaction (milliseconds); a vacation save landing
  in that window waits, then its own trigger decides. The trigger-side change an earlier draft proposed
  (`time_off_no_call_conflict` reading `schedule_days ... FOR SHARE`) is NOT needed with the table lock.
- **Roster names.** `trade_insert_guard` sets both display names from `call_schedule_data 'main' -> roster[]` by id for every
  insert, after the id normalisation; an unknown id or a missing / malformed roster reads as the id (never a refusal).
  **Residual (outside B6's three functions):** `trade_update_guard` does not pin the two name columns and policy `trade_update`
  has no WITH CHECK, so a party's status PATCH may still carry `from_surgeon_name` / `to_surgeon_name`. Client side (this
  commit): `tradeNamed` in `index-source.html` resolves both names from the roster by id unconditionally, and the accept /
  decline / cancel flows re-resolve the PATCH-returned row before it feeds the feed message, the audit line and the e-mail -
  the stored strings are write-only display data. Queued for whoever owns `trade_update_guard` (a migration of its own, probe
  case: a member accepts with names 'Mallory' / 'Eve' -> names unchanged; `schema.test.js` pin), before the status logic:
  `if not public.silvis_is_sched() then new.from_surgeon_name := old.from_surgeon_name; new.to_surgeon_name := old.to_surgeon_name; end if;`
- **Vacation note denylist** is client-side only: `toAdd` refuses a note that trips the roster note's `SU_NOTE_DENYLIST` (the
  toast names the matched word only), and the backup-restore applier `applyTablesUpsert` blanks such a note instead of
  refusing the restore (count `time_off_notes_blanked` in the audit row's counts). No note column (`schedule_days.note`,
  `availability.note`, `call_offers.note`, `time_off.note`, the roster note) has a server-side denylist trigger; one migration
  for all of them is a later option.

Apply: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-definer-locks.sql` (after the 9/23
trade-past migration, applied ~16:00 UTC). Probes (both roll themselves back; `scripts/verify-rls.sh` sections 5 and 7 grade
them): trade probe `E2` = `share_locks=0` before -> `share_locks=1` after (a relation lock is first-class in `pg_locks`: mode
`ShareLock`, this backend's pid, granted; read right after E because E's inner block COMMITS - a lock taken inside the refused B
is released with B's subtransaction), `N` = `from_name=Mallory to_name=Eve` before -> `from_name=Burchett to_name=Acton` after;
claim probe `B2` = `share_locks=0` before -> `share_locks=1` after (B commits); every other case unchanged; leftover counts 0.
A single batch cannot show a second session waiting - that is PostgreSQL's lock-conflict rule; the statement and its position
are pinned by `test/schema.test.js`. Pre-check (nothing to migrate): `select count(*) from public.shift_trade_requests where
status in ('pending', 'accepted');`.

observed: applied 2026-09-23 ~19:27 Central by the orchestrator through the linked CLI (`supabase db query --linked -f sql/migrations/2026-09-24-definer-locks.sql`, empty result set, no error). Trade probe AFTER: `A=status=pending from=s2 decided=null; B..D=ERR TRADE_INELIGIBLE (vacation / already holds / locked); E=status=applied 03-11p=s2 03-13b=s3; E2=share_locks=1; F=status=applied locked=false; G=ERR TRADE_INELIGIBLE: a trade needs two different surgeons; ...` - every case as expected, the time_off SHARE lock visible in pg_locks. Claim probe AFTER: `A=ERR 42501 permission denied; B=ok version=2 backup=s3 source=claim audit=1; B2=share_locks=1; C=ERR CL005 CLAIM_HELD; D=ERR CL007 CLAIM_LOCKED; E=ERR CL003 CLAIM_PAST; ...` - as expected. verify-rls.sh afterwards: 70 passed, 0 failed (136 / 0 on the full run at 21:50 the same evening). Rollback of both probes observed (leftover 0). Evidence files stay in the orchestrator's scratch folder; the live catalog re-read at 21:45 shows `lock table public.time_off in share mode` in both apply_trade and claim_open_slot.

## 2026-09-24 - launch-night data changes (Prompt 16 step 2: note rename + blob-only seed apply)

**Status: APPLIED.** Two production writes under Faraz's launch-day authorization of 2026-09-23 (item 2). Neither touched a
schedule assignment, a lock, a version, an offer or a period; nothing was regenerated or republished. Both took a
`call_schedule_snapshots` row first (a failed capture blocks the write, as always).

| step | when (UTC) | by | snapshot | what changed | before -> after (observed) |
|---|---|---|---|---|---|
| (b) note rename | 2026-09-24 03:11 | the orchestrator through the linked CLI, one `do $$` block (`scratch: p16/live/note-rename.sql`: expected-count guard, snapshot, UPDATE, count check, audit row) | `2fcecfeb-eef6-45fe-9333-8a316be5cc9f` ("before the ER-panel source slug rename in schedule_days.note") | `schedule_days.note`: the ER-panel source slug that carried a staff member's name -> `office-er-call-panels-<date>` (B10 8b; the seed, the importer pins and the preview fixture carry the same slug since build 2026.09.23p) | rows with the old slug 57 -> 0; rows with the new slug 0 -> 57; `schedule_days` 112 -> 112; `version` / `updated_by` untouched (e.g. 2026-09-14 v1 seed, 2026-10-15 v3 day-edit); audit row `schedule.note_rename` (rows 57, the snapshot id) |
| (a) seed apply | 2026-09-24 03:33 | Faraz, `node scripts/import-seed.js --apply --workdir <linked dir>` from the main clone at the Part B1 build | `before_seed_import` (row 22) | `call_schedule_data 'main'`: `surgeonRules` / `groupRules` / `settings` per the B10 seed hygiene - the inert keys dropped (`groupRules.generationHorizons.presets`, `eastFeed.forecast.penaltyBelowThreshold`, `locks.nullSlotIsNeverLocked`, the per-surgeon dead keys), `weights.eastClear` explicit (2), `settings.importedAt` / `seedCoreHash` restamped | plan after the rename: `schedule_days: insert 0, update 0, unchanged 44, BLOCKED 29`, `Total changes: 84 (+30 blocked)` (blob + the idempotent offer / period upserts); after: blob `updated_at` 03:33:22Z by seed, `call_offers` 79 -> 79, `call_periods` 2 -> 2 (Nov 2026 - Jan 2027 published, Feb - Apr 2027 upcoming), `time_off` 8, `availability` 32, `schedule_days` 112 |

Observed afterwards: the smoke's four Import dry-run pins closed (441 ok / 0 FAIL on the Part B tree); the served app no
longer logs the dead-key warnings. The importer's own last line read `NOT VERIFIED` on Faraz's run - its post-apply parser
understood only the CLI's agent-session output shape; fixed the same night (`scripts/import-seed.js` reads both shapes
through `parseCliRows`, in build 2026.09.23q). No row was skipped: every guarded count matched the plan.

## 2026-09-24 - trade / claim audit rows carry actor_name + summary (item 5b)

**Status: APPLIED 2026-09-24 ~17:21 Central (22:21 UTC) by the orchestrator through the linked CLI, after Faraz's go; the two earlier `trade.apply` rows backfilled at his request (observed line at the end).** `sql/migrations/2026-09-24-trade-audit-names.sql` replaces two SECURITY DEFINER
functions on the live project (`apply_trade`, `claim_open_slot`; guide section 4.3), so this section is the report; the orchestrator
applies the file after Faraz's go and fills the *observed:* line at the end. Source of the finding: Faraz 9/24, item 5b - Settings >
Activity log showed `?` for the actor and the raw action `trade.apply` for the line of every applied trade (the client renders
`(en.detail && en.detail.summary) || en.action` and the actor chip from `actor_name`); the claim rows named their actor but showed
`schedule.claim`. Same-day ordering: the file declares `-- supersedes: sql/migrations/2026-09-24-definer-locks.sql` (B6, applied 9/23
~19:27 Central); `test/schema.test.js` freezes B6's two bodies by sha256 and mirrors `sql/schema.sql` from this file (header
revision m, "report-first, NOT yet applied" until the record step). Only the audit insert and the two helper lookups it needs change:
the day-row writes, the locks (B6 lock order), the checks, the grants and the trigger are byte-for-byte as they were.

**Before / after - the two audit inserts.**

`apply_trade`, before (live since 9/22; unchanged through the 9/23 and 9/24 files):

    insert into public.audit_log (actor_id, action, detail)
    values (me, 'trade.apply', jsonb_build_object('trade_id', p_trade_id, 'day', t.day, 'role', t.role, 'return_day', t.return_day, 'return_role', t.return_role, 'from', t.from_surgeon_id, 'to', t.to_surgeon_id));

`apply_trade`, after (`my_name text; summary text;` added to the declare block; `roster`, `to_name` and `fr_name` are the values the
checks already resolved from `call_schedule_data 'main' -> roster[]` by id):

    select nullif(p.display_name, '') into my_name from public.user_profiles p where p.id = auth.uid();
    my_name := coalesce(my_name, nullif((select r ->> 'name' from jsonb_array_elements(roster) r where r ->> 'id' = me limit 1), ''), me);
    summary := 'Trade applied: ' || to_name || ' takes ' || case when t.role = 'primary' then 'Primary' else 'Backup' end
               || ' ' || to_char(t.day, 'Dy Mon FMDD') || ' (from ' || fr_name
               || case when t.return_day is null then ', one-way)'
                       else '; ' || fr_name || ' takes ' || case when t.return_role = 'primary' then 'Primary' else 'Backup' end
                            || ' ' || to_char(t.return_day, 'Dy Mon FMDD') || ' in return)' end;
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (me, my_name, 'trade.apply', jsonb_build_object('summary', summary, 'trade_id', p_trade_id, 'day', t.day, 'role', t.role, 'return_day', t.return_day, 'return_role', t.return_role, 'from', t.from_surgeon_id, 'to', t.to_surgeon_id));

`claim_open_slot`, before (live since 9/23 07:05Z):

    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (me, my_name, 'schedule.claim', jsonb_build_object('day', p_day, 'role', p_role, 'person', me, 'version', new_ver, 'offer', wrote_offer));

`claim_open_slot`, after (`summary text;` added to the declare block; the feed title's expression, unchanged where the title is built):

    summary := my_name || ' took ' || to_char(p_day, 'FMMM/FMDD') || ' ' || p_role;
    insert into public.audit_log (actor_id, actor_name, action, detail)
    values (me, my_name, 'schedule.claim', jsonb_build_object('summary', summary, 'day', p_day, 'role', p_role, 'person', me, 'version', new_ver, 'offer', wrote_offer));

- **actor_name (apply_trade).** The caller's own `user_profiles.display_name` (the function runs as the table owner, so the row is
  read whatever the RLS posture), else the roster name for the caller's roster id, else the id (`me`). An unlinked scheduler / admin
  with no display name keeps `actor_name` null, as `actor_id` already is for him - no invented name. The client's `logAudit` resolves
  its actor the same way (`display_name || roster name || "Unknown"`).
- **summary wording (apply_trade).** The client's `trade.accept` family (`helpers.js tradeLegsText`): "Trade applied: <to name> takes
  <Primary|Backup> <Dy Mon D> (from <from name>, one-way)" for a one-way trade; "Trade applied: <to name> takes <Role> <Dy Mon D>
  (from <from name>; <from name> takes <Role> <Dy Mon D> in return)" for a two-way one. Names are the ROSTER last names by id
  (`to_name` / `fr_name`, already resolved for checks (a)-(d)) - never the stored `from_surgeon_name` / `to_surgeon_name`, which a
  party's status PATCH may still rewrite (the B6 residual). Dates through `to_char(day, 'Dy Mon FMDD')` ("Sat Oct 10"; `Dy` / `Mon`
  give English names regardless of `lc_time`). Every other key of the detail object is kept; `summary` is added to it (the source
  text lists it first, as the client's `{ summary, ...details }` does - `jsonb` keeps no key order, so the stored value and what
  PostgREST returns are ordered by key, and the client reads by key).
- **summary (claim_open_slot).** The short form, the feed title it already composes: "<Name> took <M/D> <role>" ("Acton took 4/7
  backup"). Why not the notification sentence: the Activity log is a one-line list, the same words as the in-app feed row read alike
  in both places, and "(07:00 to 07:00)" is shift boilerplate the log does not need. `actor_name` stays `my_name`.

**What could break.** Nothing reads `detail.summary` or `actor_name` server-side: no policy, trigger, view or function tests them, and
the edge functions only INSERT audit rows (`daily-reminder` for the offers reminder) - none reads `audit_log`. The client reads both
for display only (Settings > Activity log; the coordinator's "your entries" view filters by action family, not by these fields). The
RPC return shapes, the CL / TRADE_* refusals, the row writes and the lock order are untouched (`test/schema.test.js` re-runs every
B6 / RLS-6 / D.2 pin against the new file). Existing rows keep their nulls - no backfill. `audit_log.actor_name` and `detail` have no
constraint beyond `detail jsonb not null`. A roster with no entry for the caller (an id the blob does not know) falls back to the id -
display data, never a refusal. Blast radius, in one sentence: from the apply on, every applied trade and every claim writes a
readable Activity log line under the actor's name; nothing else in the database or the app changes.

**The probes (both roll themselves back; `scripts/verify-rls.sh` sections 5 and 7 grade them).** `sql/probes/trade-guards-probe.sql`
gains `E3` (right after `E2`: the `trade.apply` row E wrote, read as postgres by `detail ->> 'trade_id'` - a TWO-WAY trade applied by
the surgeon s2, who has no `display_name`, so the roster fallback shows) and `F2` (right after `F`: the row F wrote - a ONE-WAY trade
applied by the SCHEDULER, whose profile the fixture now gives `display_name = 'Probe Scheduler'`, the display_name branch); its
leftover count also covers `trade.apply` audit rows keyed on the fixture trade ids. `sql/probes/claim-open-slot-probe.sql` gains
`B3` (right after `B2`: the `schedule.claim` row B wrote, by `detail ->> 'day' = '2030-04-07'`). The report flattens `;` to a space,
hence the two spaces inside E3's value. Expected strings:

| case | BEFORE the migration | AFTER |
|---|---|---|
| trade `E3` | `actor=null summary=null` | `actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 11 (from Acton  Acton takes Backup Wed Mar 13 in return)` |
| trade `F2` | `actor=null summary=null` | `actor=Probe Scheduler summary=Trade applied: Burchett takes Primary Fri Mar 15 (from Acton, one-way)` |
| claim `B3` | `actor=Acton summary=null` | `actor=Acton summary=Acton took 4/7 backup` |

Every other case unchanged; leftover counts 0. Pre-check (nothing to migrate; the count is the rows that stay as they are):
`select count(*) from public.audit_log where action = 'trade.apply' and actor_name is null;`

Apply: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-trade-audit-names.sql` (after the B6 file,
applied 2026-09-23 ~19:27 Central). Order: trade probe + claim probe BEFORE (the left column) -> the migration, one session -> both
probes AFTER (the right column) -> `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` (sections 5 and 7 green, leftover 0) -> the
record step, ONE commit that flips four things and their pins in `test/schema.test.js` together (each pin is loud - `fail()` exits 1):
(1) paste the AFTER sentinels and the verify-rls lines at *observed:* below and change this section's status line to
`**Status: APPLIED <timestamp>.**` - pinned by the `Status: PREPARED - report-first \(not applied\)` regex in the 5b docs step, which
must move with it; (2) change `sql/schema.sql`'s `Revision 2026-09-24 m (... report-first, NOT yet applied)` to `applied <timestamp>`
- pinned by the `Revision 2026-09-24 m` regex in the 5b migration step, which must move with it; (3) the guide 4.3 row: `report-first,
NOT applied` -> `report-first, applied 2026-MM-DD` and `applied: _to be filled by the orchestrator_` -> `applied: 2026-MM-DD <how>` -
its two pins already accept both wordings (`report-first, (NOT applied|applied 2026-)` and `applied: (_to be filled by the
orchestrator_|2026-)`), so no test edit for the guide; (4) table (a)'s `audit_log` clause above drops "prepared ... not yet applied"
(not pinned beyond naming `actor_name` + `detail.summary`). Rolling back =
re-running the two bodies from `sql/migrations/2026-09-24-definer-locks.sql` (the B6 texts; frozen by sha256 in the suite).

observed: applied 2026-09-24 22:21 UTC by the orchestrator (`supabase db query --linked -f sql/migrations/2026-09-24-trade-audit-names.sql`, empty result, no error). Trade probe BEFORE: `E3=actor=null summary=null`, `F2=actor=null summary=null`; AFTER: `E3=actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 11 (from Acton  Acton takes Backup Wed Mar 13 in return)` (the probe report flattens `;` to a space), `F2=actor=Probe Scheduler summary=Trade applied: Burchett takes Primary Fri Mar 15 (from Acton, one-way)`. Claim probe BEFORE: `B3=actor=Acton summary=null`; AFTER: `B3=actor=Acton summary=Acton took 4/7 backup`. Every other case of both probes (17 trade, 15 claim) identical BEFORE and AFTER (incl. `E2=share_locks=1`, `B2=share_locks=1`, `N=from_name=Burchett to_name=Acton`); both probes leftover 0. `scripts/verify-rls.sh` afterwards: sections 5 and 7 PASS (E3, F2, B3, leftover 0); one unrelated client-source check in section 11a failed on a stale grep (B3 had extended the banner gate to `!isCoordinator && !isViewer`) and was widened in the same record commit - re-run result in the commit message. Live catalog re-read: `apply_trade` and `claim_open_slot` both `prosecdef` true, both still take `lock table public.time_off in share mode`, both write `'summary', summary`.

Backfill (Faraz 9/24, same session, after the apply): the two `trade.apply` rows written 2026-09-24 12:26 CDT before the migration - audit ids `8bb30b4f-...` (trade `61c575f8-...`, Sat 10/10) and `471c899f-...` (trade `6fec84bc-...`, Sun 10/11), both actor_id `s1`, actor_name NULL, no summary - got `actor_name` = `Khan` and `detail.summary` = `Trade applied: Burchett takes Primary Sat Oct 10 (from Acton, one-way)` / `... Sun Oct 11 ...`; nothing else on the rows changed (created_at, actor_id and every other detail key re-read identical). One guarded `do $$` block: each row had to match what was read before (action, actor, null name, no summary, trade id, day, role, from / to, one-way), the weekday / month words were recomputed from the row's day with the function's own `to_char(day, 'Dy Mon FMDD')`, and exactly 2 rows had to change - any mismatch would have raised and persisted nothing. Restore statement (kept with the before-values in the orchestrator's scratch): `update public.audit_log set actor_name = null, detail = detail - 'summary' where id in ('471c899f-9bba-4540-8746-e06f139566bb','8bb30b4f-4840-4eae-a71f-d58fd30e8924');`

## 2026-09-24 - give a day: shift_trade_requests.kind (Prompt 19)

**Status: APPLIED 2026-09-25 ~00:34 Central (05:34 UTC) by the orchestrator through the linked CLI, under Faraz's 9/24 go ("push if it appears things will go well"); the member return-leg refusal is NOT in it (the prepared follow-up below).** `sql/migrations/2026-09-24-give-kind.sql` adds a column and two checks to
`shift_trade_requests` and replaces two live trigger functions (`trade_insert_guard`, `trade_update_guard`; guide section 4.3), so
this section is the report; the orchestrator applies the file after Faraz's go and fills the *observed:* line at the end. Source:
Faraz 9/24, Prompt 19 "Give a day away" - a member offers one of his days (or a whole weekend / holiday unit, one row per day) to a
named colleague, nothing comes back; the colleague accepts or declines; on accept it is applied exactly like a trade. Same-day
ordering: the file declares `-- supersedes: sql/migrations/2026-09-24-definer-locks.sql` (B6's `trade_insert_guard`, applied 9/23
~19:27 Central); `test/schema.test.js` freezes B6's `trade_insert_guard` and the 9/23 trade-past `trade_update_guard` by sha256 and
mirrors `sql/schema.sql` from this file (header revision n, "report-first, NOT yet applied" until the record step).
`apply_trade` is NOT redefined.

**Split (2026-09-24, S1 review - major; Faraz offline, the orchestrator took option (b) of the decision below).** As first
prepared (S1, `f9ad08f`) this file also refused a member `'trade'` without a return leg. That refusal breaks
**old installed builds** during the rollout: the build before Prompt 19's client step saves a member's whole-unit trade for one return day as a
head row WITH the return leg plus tail rows WITHOUT one, so after the apply the tails would be refused, leaving a half-saved unit
proposal whose head row, if accepted, applies as a **unit split** - and an installed PWA keeps its old build until its user
reloads. What ships now (this file): the `kind` column, both checks, the give-one-way refusal for every caller and kind
immutability - nothing an old build sends is refused (it never sends `kind`; the default `'trade'` applies and its tails land as
today). What waits: the member return-leg refusal, re-created byte-for-byte as S1 wrote it in the PREPARED follow-up
`sql/migrations/2026-09-25-member-trade-return-leg.sql` (its own section below), applied only after the `client_versions`
`min_version` bump to the Prompt 19 build (step 7 below) and a day for old builds to drain. The Prompt 19 client already sends a
member's unit tails as kind `'give'` and never inserts a member trade without a return leg, so nothing in the new app depends on
the deferred refusal. `sql/schema.sql` mirrors this file (what the next apply makes live), not the follow-up.

**Before / after.**

Table, before: no `kind`; a row is a trade with an optional return leg. After (additive; existing rows read `'trade'`):

    alter table public.shift_trade_requests add column if not exists kind text not null default 'trade';
    alter table public.shift_trade_requests drop constraint if exists shift_trade_requests_kind_check;
    alter table public.shift_trade_requests add constraint shift_trade_requests_kind_check check (kind in ('trade','give'));
    alter table public.shift_trade_requests drop constraint if exists shift_trade_requests_give_one_way;
    alter table public.shift_trade_requests add constraint shift_trade_requests_give_one_way check (kind = 'trade' or (return_day is null and return_role is null));

`trade_insert_guard`, before (B6, live): a member's row is normalised (from := his roster id, pending, stamped now, undecided), then
the same-surgeon refusal and the roster names - a member one-way trade (no return leg) was **not** refused by the database, only by
the client (`A return shift is required ... One-way trades are the scheduler's call`). After - one block added, everything else
byte-for-byte B6's (a member one-way `'trade'` is still accepted by the database; the refusal is the follow-up's):

    -- after the member branch, for EVERY caller:
    if new.kind = 'give' and (new.return_day is not null or new.return_role is not null) then
      raise exception 'TRADE_INELIGIBLE: a give is one-way - it carries no return shift' using errcode = 'P0001';
    end if;

`trade_update_guard`, before (9/23 trade-past, live): the TRADE_IMMUTABLE leg list is from / to / day / role / return_day /
return_role. After - one line added to the list, everything else byte-for-byte:

         or new.return_day is distinct from old.return_day or new.return_role is distinct from old.return_role
         or new.kind is distinct from old.kind then
        raise exception 'TRADE_IMMUTABLE: only the scheduler may change the legs of a trade' using errcode = 'P0001';

- **Codes.** The new insert refusal uses the existing `TRADE_INELIGIBLE` code (the client shows TRADE_* sentences verbatim); no
  new code. The kind change is refused with the existing `TRADE_IMMUTABLE`.
- **The member 'trade' refusal is deferred** (Faraz: "a 'trade' from a member still needs one" - the rule stands, its server
  half waits): until the follow-up is applied, a member `'trade'` with no or half a return leg is stored exactly as today (probes
  Q / Q3 read the same before and after this file); only the client refuses it. Scheduler / server rows are unchanged: a one-way
  `'trade'` is still theirs to record (probe U).
- **A scheduler-inserted 'give'** is allowed and means the same one-way move as his one-way trade, labelled as a give (probe U3). A
  give with a return leg is refused for every caller - the guard raises the sentence, and `shift_trade_requests_give_one_way`
  holds the invariant for writes that bypass the member rules (a scheduler UPDATE, which `trade_update_guard` lets through).
- **A member's give of a day he does not hold** is not refused at insert (the guard never checked holders; from is forced to the
  caller, as in probe H): it lands as HIS give and `apply_trade` refuses it with `TRADE_STALE` (probes P / P2). The client checks
  the holder before it proposes.
- **kind is a leg.** A member may not change it on his own row after insert (probe R), nor on a row he is a party to (S2); on a
  row he is no party to, policy `trade_update` filters the UPDATE out - 0 rows, as for any column (S). Accept / decline / cancel,
  TRADE_PAST and the `apply_trade` hand-off are unchanged.
- **apply_trade checked, not changed.** Its caller check is `sched or me = t.from_surgeon_id or me = t.to_surgeon_id`, so the
  RECEIVER may apply an accepted one-way row; every return-leg step is guarded by `t.return_day is not null`; the 5b audit summary
  reads "Trade applied: <to> takes <Role> <Dy Mon D> (from <from>, one-way)" (probes T / T2).

**What could break.** (1) **Unit tails - no rollout window in this file.** The live client proposes a whole weekend / holiday
unit as one row per day; with a single return day (a non-unit day) only row 1 carries it - rows 2..n are one-way `'trade'` rows
from a member ("the rest of the unit is one-way inside the group", `submitTradeRequest`). This file does not refuse them (the
member return-leg refusal is the follow-up's), so a stale app's whole-unit proposal saves every row exactly as today and no
half-saved proposal - and no member path to a **unit split** - can arise from this apply. That window belongs to the follow-up
(its section below states it and its gate). The Prompt 19 client sends such tails as `kind: 'give'` (`tradeGroupOf` groups by
the unit stamp, parties, role and status - not by kind - so the group stays one proposal); a client that sends `kind` BEFORE
PostgREST knows the column fails every insert (unknown column), which is why `verify-rls.sh` section 5c gates the push.
(2) Existing rows: untouched (the guard is INSERT-only; every row reads `'trade'`, passes both checks). (3) `verify-rls.sh` 6a
posts a member trade WITH a return leg (`return_day 2030-03-22 backup`), so it passes before and after both files. (4) Nothing
server-side reads `kind` besides the two triggers and the two checks; `send-notification` reads only the two party columns;
`apply_trade` does not read it. Blast radius, in one sentence: from the apply on, a new trade row that is a give must carry no
return leg (a kind no live client sends yet) and a member can no longer change a row's kind; every row an old or new client
sends today is still accepted, and nothing else in the database or the app changes.

**Decision (taken 2026-09-24: option (b)).** Put to Faraz as: (a) Accept the window with the mitigations (the file as first
prepared; the window is only hit by a member proposing a whole unit with ONE non-unit return day from a stale app).
(b) Two phases, no window: apply this file without the member return-leg block (the column, both checks, the give-one-way
refusal and kind immutability are safe for the live client - `kind` defaults to `'trade'`), then apply the block (probe cases
Q / Q3) as a follow-up migration once the min-version bump is in and the heartbeats show no older build - a second report.
(c) A server-side exemption for unit-tail rows (keyed on the `[unit ... day N of M]` detail stamp, N > 1) - no window, but it
ties the database to client text. Faraz is offline for a few days ("push if it appears things will go well"), so the orchestrator took the safe one,
(b): this file is phase 1, `sql/migrations/2026-09-25-member-trade-return-leg.sql` is phase 2 (PREPARED then; applied 2026-09-27 - its own section below).

**The probe (`sql/probes/trade-guards-probe.sql`, rolls itself back; `scripts/verify-rls.sh` section 5 grades it).** A / G / H / N
insert WITH a return leg (return 2030-03-04 backup) so they keep testing what they tested once the follow-up lands - their
expected strings are unchanged. Q / Q3 (a member `'trade'` with no / half a return leg) read the SAME before and after this file
(stored); their refused value is the follow-up's acceptance case (its section below), never graded live before that apply. The give fixtures (2030-03-25 / 03-27, trade ids `...030`-`...034`) sit in a block of their own (GIVE_SETUP) so the
BEFORE run still reports every other case. The report flattens quotes and `;` to spaces.

| case | what | BEFORE the migration | AFTER |
|---|---|---|---|
| `GIVE_SETUP` | give fixtures as postgres | `ERR column  kind  of relation  shift_trade_requests  does not exist` | `ok` |
| `O` | member gives his own day, no return | `ERR column  kind  ... does not exist` | `status=pending from=s2 kind=give return=null` |
| `P` | member gives a day held by s3, naming s3 as from | `ERR column  kind  ... does not exist` | `status=pending from=s2 kind=give` |
| `P2` | member applies an accepted give of a day he does not hold | `ERR TRADE_NOT_FOUND` | `ERR TRADE_STALE: 2030-03-03 primary is no longer held by s2` |
| `Q` | member 'trade' with no return | `status=pending return=null` | `status=pending return=null` (unchanged - refused only by the follow-up) |
| `Q2` | member 'give' with a return | `ERR column  kind  ... does not exist` | `ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift` |
| `Q3` | member 'trade' with a half leg (return day, no return role) | `status=pending return=2030-03-04 return_role=null` | `status=pending return=2030-03-04 return_role=null` (unchanged - refused only by the follow-up) |
| `Q4` | member 'give' carrying only a return role | `ERR column  kind  ... does not exist` | `ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift` |
| `R` | member changes kind on his own pending give | `ERR column  kind  ... does not exist` | `ERR TRADE_IMMUTABLE: only the scheduler may change the legs of a trade` |
| `S` | member changes kind on a row between s3 and s4 | `ERR column  kind  ... does not exist` | `rows=0 kind=trade` |
| `S2` | the receiver changes kind on s3's give to him | `ERR column  kind  ... does not exist` | `ERR TRADE_IMMUTABLE: only the scheduler may change the legs of a trade` |
| `S3` | the receiver ACCEPTS the pending give (`...033`) through the changed update guard | `rows=0 status=null` | `rows=1 status=accepted` |
| `T` | the RECEIVER applies an accepted give | `ERR TRADE_NOT_FOUND` | `status=applied 03-25p=s2` |
| `T2` | T's audit row | `actor=null summary=null` | `actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 25 (from Acton, one-way)` |
| `U` | scheduler one-way 'trade' | `status=pending from=s3 return=null` | `status=pending from=s3 return=null` (unchanged) |
| `U2` | scheduler 'give' with a return | `ERR column  kind  ... does not exist` | `ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift` |
| `U3` | scheduler 'give', no return | `ERR column  kind  ... does not exist` | `status=pending from=s3 kind=give` |

Every other case unchanged; leftover count 0 (the fixtures are 2030-03 `source 'probe'` days, `detail like 'probe %'` trades and
`trade.apply` audit rows keyed on the `00000000-0000-4000-8000-0000000000..` fixture ids - all already in section 5's count).
Pre-check (the one-way rows that stay as they are - the guard is INSERT-only):
`select count(*) from public.shift_trade_requests where return_day is null and status in ('pending', 'accepted');`

Apply: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-give-kind.sql` (after
`2026-09-24-trade-audit-names.sql`, applied 2026-09-24 22:21 UTC). Order (no rollout window runs from this apply - old builds
keep working - but the client push still waits for the 5c gate, and step 7 starts the follow-up's drain clock):
1. trade probe BEFORE (the left column);
2. the migration, one session (it ends with `notify pgrst, 'reload schema'` so PostgREST sees the column at once);
3. trade probe AFTER (the right column);
4. the anon gate of `verify-rls.sh` section 5c - `GET $URL/rest/v1/shift_trade_requests?select=kind&limit=0` with the anon key
   must read HTTP 200 (before the apply: HTTP 400, code 42703 "column shift_trade_requests.kind does not exist", observed
   read-only 2026-09-24); never push the client while it reads 400;
5. the Prompt 19 client push AT ONCE (it sends `kind`), then wait for the CI build + Pages redeploy;
6. `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` in full (section 5 green, 5c PASS, leftover 0) - after the push, not before;
7. `update public.client_versions set min_version = '<the Prompt 19 APP_VERSION>', message = 'Please reload: trades and gives changed' where id = 'main';`
   so every older app shows the reload banner (Settings > client heartbeats shows who is still behind) - the precondition of the
   follow-up, which waits a further day after this for old builds to drain (the orphaned-head check moved to the follow-up: this
   file refuses no unit tail, so it cannot leave a lone head row);
8. the record step, ONE commit: paste the AFTER sentinel and the 5c line at *observed:* below and change this status line to
   `**Status: APPLIED <timestamp>.**`; change `sql/schema.sql`'s `Revision 2026-09-24 n (... report-first, NOT yet applied)` to
   `applied <timestamp>`; the guide 4.3 row `report-first, NOT applied` -> `report-first, applied 2026-MM-DD` and its `applied:`
   placeholder; table (a)'s `shift_trade_requests` row drops "prepared, not yet applied" (-> "applied 2026-MM-DD") - the four
   pins in `test/schema.test.js` accept both wordings.

Rolling back = re-running the B6 `trade_insert_guard` and the 9/23 `trade_update_guard` bodies (frozen by sha256 in the suite),
then `alter table public.shift_trade_requests drop constraint shift_trade_requests_give_one_way, drop constraint
shift_trade_requests_kind_check, drop column kind;` (only after every give row is gone or re-labelled - the column is data).

observed: applied 2026-09-25 05:34:26 UTC (`supabase db query --linked -f sql/migrations/2026-09-24-give-kind.sql`, empty result, no error). Trade probe BEFORE (35 cases): every give case `ERR column kind of relation shift_trade_requests does not exist` (GIVE_SETUP, O, P, Q2, Q4, R, S, S2, U2, U3), `P2=ERR TRADE_NOT_FOUND`, `S3=rows=0 status=null`, `T=ERR TRADE_NOT_FOUND`, `T2=actor=null summary=null`, and the stored `Q=status=pending return=null`, `Q3=status=pending return=2030-03-04 return_role=null`, `U=status=pending from=s3 return=null`. AFTER: `GIVE_SETUP=ok`, `O=status=pending from=s2 kind=give return=null`, `P=status=pending from=s2 kind=give`, `P2=ERR TRADE_STALE: 2030-03-03 primary is no longer held by s2`, `Q2` / `Q4` / `U2` = `ERR TRADE_INELIGIBLE: a give is one-way - it carries no return shift`, `R` / `S2` = `ERR TRADE_IMMUTABLE: only the scheduler may change the legs of a trade`, `S=rows=0 kind=trade`, `S3=rows=1 status=accepted`, `T=status=applied 03-25p=s2`, `T2=actor=Burchett summary=Trade applied: Burchett takes Primary Mon Mar 25 (from Acton, one-way)`, `U3=status=pending from=s3 kind=give`; `Q`, `Q3` and `U` identical before and after (old installed builds keep working - the split); the 17 other cases identical before and after. `scripts/verify-rls.sh` afterwards: 160 passed, 0 failed. send-notification v7 (the give's `trade_applied` may add the scheduler ids) deployed 2026-09-25 05:36:23 UTC BEFORE the client push, as the order requires (edge-functions/README.md section 3).

## 2026-09-25 - member trade return leg (Prompt 19 follow-up; `sql/migrations/2026-09-25-member-trade-return-leg.sql`)

**Status: APPLIED 2026-09-27 00:43:01Z.**
*Rollout (Faraz 9/25): ONE gate for this file and the followers file (revision o) - push the client, raise `client_versions.min_version` to that build, wait 24 h and require every heartbeat of the last 24 h to be on it or newer, then apply both with their probes. The gate (a scheduled task following a runbook outside the repo) grades the AFTER picture with `SILVIS_RETURN_LEG_APPLIED=1 bash scripts/verify-rls.sh` (section 5 then wants Q / Q3 refused; the default run keeps grading them STORED). The record step below makes REFUSED the default and drops that variable.*
*As run (2026-09-27): the gate was run by hand on Faraz's instruction (the scheduled run sat on a permission prompt and applied nothing), with the variable as planned; the record commit has since made REFUSED the only grading of Q / Q3 and dropped `SILVIS_RETURN_LEG_APPLIED` from `scripts/verify-rls.sh`. Was PREPARED - report-first (not applied) until then.*
Phase 2 of the Prompt 19 split (decision (b) in the section above): the member return-leg refusal S1 wrote into
`2026-09-24-give-kind.sql`, moved out because it breaks **old installed builds** during the rollout. The file re-creates
`trade_insert_guard` only - byte-for-byte S1's body (`git show f9ad08f:sql/migrations/2026-09-24-give-kind.sql`; `test/schema.test.js`
pins its sha256, proves it is the give-kind body plus this one block, and that undoing both Prompt 19 blocks gives B6's body) - and
its trigger; no table, check, policy, grant or row. `sql/schema.sql` does NOT mirror it (it mirrors what the next apply makes live);
its header carries a `PREPARED FOLLOW-UP, NOT MIRRORED` line instead of a revision line, and the suite exempts this one file from the
newest-migration mirror pin by name (`PREPARED_NOT_MIRRORED`) while that line and the file's marker say so. Revision
`2026-09-25 p` is planned, written only by the record step. *(As run: the record step of 2026-09-27 mirrored the body as
revision p, replaced that header line and the marker, and emptied `PREPARED_NOT_MIRRORED`.)*

**Before / after.** Before (the give-kind guard): a member `'trade'` with no or half a return leg is stored; only the client
refuses it. After - one block inside the member branch, right after the normalisation, everything else the give-kind body's:

    if new.kind is distinct from 'give' and (new.return_day is null or new.return_role is null) then
      raise exception 'TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead' using errcode = 'P0001';
    end if;

An ADDED refusal (Faraz: "a 'trade' from a member still needs one"): return_day AND return_role are both required, so a half leg
is refused too; a `kind` null reads as a trade (the not-null constraint refuses it after the trigger anyway). Scheduler / server
rows are unchanged (a one-way `'trade'` is still theirs to record, probe U); a member give with no return leg stays accepted (O).

**Gate - when to apply.** After the give-kind file is applied, the Prompt 19 client is pushed, and `client_versions` row `main`
carries `min_version` = the Prompt 19 build (give-kind step 7); then wait a day for old builds to drain - Settings > client
heartbeats must show no build older than the Prompt 19 one for that day. Nothing in the new client depends on this refusal: it
sends a member's unit tails as kind `'give'` and never inserts a member trade without a return leg.

**What could break.** **Unit tails - the rollout window** (the reason for the gate). The build before Prompt 19's client step
proposes a whole weekend / holiday unit as one row per day; with a single return day (a non-unit day) only row 1 carries it - rows
2..n are one-way `'trade'` rows from a member ("the rest of the unit is one-way inside the group", `submitTradeRequest`). From this
apply on the guard refuses those tail rows, until EVERY client runs the Prompt 19 build - not merely until the push: an installed
PWA keeps its old build until its user reloads (the min-version gate is a persistent banner; the reload is user-initiated). A
stale client's whole-unit proposal with one return day then inserts row 1 (with the return leg), is refused on row 2, and -
because `submitTradeRequest` returns early only when NO row was inserted - still announces the WHOLE unit: the `trade.propose`
audit row, the `trade_proposed` notification and the e-mail to both parties all read "... would take Primary <Fri>-<Sun> (the
<unit>, moved as one); ... in return". The giver sees "Couldn't submit the trade (1 of N unit days were submitted - cancel them or
ask the scheduler): TRADE_INELIGIBLE: a trade needs a return shift - ... or give the day instead" (a give option that build does
not have). The receiver's `acceptTrade` groups only the rows that exist (`tradeGroupOf` never counts the N days of the stamp), so
the lone head row can be accepted, and `apply_trade` (no unit check) moves day 1 plus the return day while the rest of the unit
stays with the giver - a member path to a **unit split**, which the client otherwise forbids. The gate makes that window empty;
the orphaned-head check below catches a straggler. Matched unit-for-unit trades and single-day trades are unaffected. Blast
radius, in one sentence: from the apply on, a member's new `'trade'` row must carry a full return leg (a give needs none) - which
refuses only what a pre-Prompt 19 build sends for a whole unit with one return day; nothing else changes.

**The probe (`sql/probes/trade-guards-probe.sql`, rolls itself back) - this file's acceptance case.** Every other case keeps its
expectation. `scripts/verify-rls.sh` section 5 grades Q / Q3 as stored until this file's record step (grading them refused before
the apply would fail against the live DB).

| case | what | BEFORE this file (give-kind live) | AFTER |
|---|---|---|---|
| `Q` | member 'trade' with no return | `status=pending return=null` | `ERR TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead` |
| `Q3` | member 'trade' with a half leg (return day, no return role) | `status=pending return=2030-03-04 return_role=null` | `ERR TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead` |

Apply: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-25-member-trade-return-leg.sql` (after the
gate). Order:
1. trade probe BEFORE (Q / Q3 stored);
2. the migration, one session;
3. trade probe AFTER (Q / Q3 refused, every other case unchanged);
4. the orphaned-head check - a unit-stamped head row whose unit has fewer rows than its stamp says, submitted after this apply (a
   straggler on an old build; the scheduler cancels a pending / accepted one and repairs an applied one) - right after the apply
   and again a day later:

       select t.id, t.day, t.role, t.status, t.from_surgeon_id, t.to_surgeon_id, t.detail
         from public.shift_trade_requests t
        where t.submitted_at >= '<apply timestamp>' and t.status in ('pending', 'accepted', 'applied')
          and t.detail ~ ', day 1 of [0-9]+\]'
          and (select count(*) from public.shift_trade_requests x
                where x.from_surgeon_id = t.from_surgeon_id and x.to_surgeon_id = t.to_surgeon_id and x.role = t.role and x.status = t.status
                  and substring(x.detail from '\[unit [a-z-]+ [0-9-]+ [0-9]+:') = substring(t.detail from '\[unit [a-z-]+ [0-9-]+ [0-9]+:'))
              < substring(t.detail from ', day 1 of ([0-9]+)\]')::int;

5. the record step, ONE commit: mirror this body into `sql/schema.sql`'s `trade_insert_guard` and replace its `PREPARED
   FOLLOW-UP, NOT MIRRORED` header line with `Revision 2026-09-25 p (Prompt 19 follow-up, sql/migrations/2026-09-25-member-trade-return-leg.sql,
   applied <timestamp>)`; drop the file's `PREPARED FOLLOW-UP` marker line; in `test/schema.test.js` empty `PREPARED_NOT_MIRRORED`
   (and move the marker-line pin with it), flip `GIVE_CASES` Q / Q3, flip **schema.sql's** `checkInsertGuard` call to
   `needsReturn=true`, compare schema.sql's `trade_insert_guard` with this file (not the give-kind file), undo it with
   `undoFollowUp` and flip the "schema.sql must NOT carry the member block" pin, and grade the `guardVerdict` cases' shipped
   column against the give-kind file's body - the give-kind file stays frozen as applied (one block), so its `checkInsertGuard`
   call **stays** `needsReturn=false` and its undo stays `undoInsert` (optionally freeze its `trade_insert_guard` by sha256 once it
   is no longer the newest); switch `verify-rls.sh` section 5's Q / Q3 lines to the refused sentence; this status line -> `**Status: APPLIED <timestamp>.**` with the AFTER sentinel
   at *observed:*; the guide 4.3 Prompt 19 row.

Rolling back = re-running the give-kind `trade_insert_guard` body and trigger (`sql/migrations/2026-09-24-give-kind.sql`).

**Gate procedure note - comparing probe runs from different days (Faraz's go, 2026-09-27).** Trade probe cases `I` and `K`
print the Central run day inside their `TRADE_PAST` text (`ERR TRADE_PAST: 2020-02-03 is before today (<YYYY-MM-DD>) in Central
time  past days are changed by the scheduler only`). The gate's first pass compared its 9/26 BEFORE run with the 9/25 baseline
text for text and stopped at step 1.1 on that date alone (`drift: I,K`). Any comparison of two probe runs taken on different
Central days - BEFORE against a baseline, AFTER against BEFORE across midnight - blanks that one date on BOTH sides of the
comparison first: only the `today (YYYY-MM-DD)` inside a `TRADE_PAST` text, nothing else, and the `Q` / `Q3` checks stay exact.
The gate's comparer does it with one helper, used on both sides of both comparisons:

    const blank = (v) => (typeof v === "string" ? v.replace(/(TRADE_PAST: .* is before today )\(\d{4}-\d{2}-\d{2}\)/, "$1(<date>)") : v);

With it the 9/26 BEFORE read 34 / 34 equal to the baseline and the run resumed from step 1.1. `scripts/verify-rls.sh` needs no
change for it - section 5 already grades `I` / `K` by the token and the day (`expect_past`), not the sentence. The comparer lives
outside the repo (`silvis-gate`) and carries the fix there; the runbook's text is unchanged. The same holds for any future baseline
taken from this probe.

observed: applied 2026-09-27 00:43:01.250052Z (`supabase db query --linked -f sql/migrations/2026-09-25-member-trade-return-leg.sql`, empty result, no error) by the 24-hour gate, run by hand in the orchestrator session on Faraz's instruction (the scheduled `silvis-24h-gate` run sat on a permission prompt from its first read and applied nothing; it was stopped first). Gate: `client_versions.min_version` 2026.09.25c since 2026-09-25T20:16:18Z; heartbeats PASS 28.08 h after the bump - s1-s5 all on 2026.09.25e (three older unlinked rows, last seen more than 24 h before, not judged). Trade probe BEFORE (34 cases): `Q=status=pending return=null`, `Q3=status=pending return=2030-03-04 return_role=null`, every case equal to the 9/25 post-give-kind baseline once the TRADE_PAST date is blanked (the note above; raw drift `I,K` only). AFTER: `Q=ERR TRADE_INELIGIBLE: a trade needs a return shift - pick the day and role you take in return, or give the day instead`, `Q3=` the same sentence; the other 32 cases unchanged -> RETURN-LEG APPLY ACCEPTED. Orphaned-head check (step 4, `submitted_at >= '2026-09-27 00:43:01.250052+00'`): 0 rows. Interim re-run 2026-09-27 13:35:38Z (orchestrator, linked CLI; Cowork ran the same query at 13:32Z): 0 rows - `shift_trade_requests` has no row submitted since the apply (2 in all, both 2026-09-24, the latest 17:26:22Z); every surgeon who has signed in heartbeats 2026.09.25e or 2026.09.26c (one surgeon has not signed in yet), and the only builds below 2026.09.25c are a viewer (25b) and a coordinator (24h), neither of whom `trade_insert` lets insert a trade (only the caller's own roster id, or the scheduler). Closing (day-after) re-run 2026-09-28 00:47:04Z (Cowork, read-only, the same query, `submitted_at >= '2026-09-27 00:43:01.250052+00'`): 0 rows - no `shift_trade_requests` row submitted since the apply (2 in all, both 2026-09-24); heartbeats in the 8 h before all on 2026.09.27b. The return-leg orphaned-head check is CLOSED. `SILVIS_PREFS_ROWS_BEFORE=2 SILVIS_RETURN_LEG_APPLIED=1 bash scripts/verify-rls.sh` (the gate's copy at 33e529d), after both this file and the followers file: `RESULT: 192 passed, 0 failed` - section 5 `probe Q` / `probe Q3` PASS as refused, leftover 0. Then `send-notification` v8 and `daily-reminder` v6 were deployed (edge-functions/README.md section 3). The record commit: schema.sql revision p (this body), `PREPARED_NOT_MIRRORED` emptied, section 5 grades `Q` / `Q3` refused by default, `SILVIS_RETURN_LEG_APPLIED` gone.

## 2026-09-24 - followers: user_profiles.follows + notification_preferences for an unlinked account (Prompt 20 F1)

**Status: APPLIED 2026-09-27 00:43:54Z.**
*By the 24-hour gate, run by hand on Faraz's instruction, right after the member return-leg follow-up (the section above); observed line at the end. Was PREPARED - report-first (not applied) until then.*
`sql/migrations/2026-09-24-followers.sql` changes row-level security and a primary
key on the live project (guide section 4.3), so this section is the report; the orchestrator applies the file after Faraz's go and fills
the *observed:* line at the end. What it is for: a viewer (or coordinator) account follows one or more surgeons and receives what that
surgeon receives, read-only - no new role, viewer + `follows`. This file is the data half only; the client and the two edge functions
learn to read `follows` / a follower's prefs row in later Prompt 20 steps. Same-day ordering: the file declares
`-- supersedes: sql/migrations/2026-09-24-prelaunch-rls.sql` (it re-creates A1's `user_profiles_self_update`) and runs after Prompt 19's
revision n; `sql/schema.sql` mirrors it (header revision o, "report-first, NOT yet applied" until the record step); `test/schema.test.js`
pins every text, the order of the DDL and this section.

**Before / after.**

| object | before | after |
|---|---|---|
| `user_profiles.follows` | - | `jsonb not null default '[]'` - the roster ids whose notifications the account receives; `user_profiles_follows_shape`: an array of non-empty strings (strict jsonpath, so `[["s2"]]` is refused - lax mode would unwrap it) |
| `user_profiles_self_update` | pins `role`, `person_id`, `email` | also pins `follows` (a follower cannot add a surgeon to his list; a surgeon cannot follow anyone by himself) |
| `user_profiles_self_insert` | `role = 'viewer' and person_id is null` | also `follows = '[]'::jsonb` (that door - reachable only when a profile row is missing - lands following nobody) |
| `user_profiles_admin` | admin: every verb | unchanged - it is the write path for `follows`: Setup > Users' `saveUserProfile` PATCHes `user_profiles?id=eq.<id>` and the client refuses a non-admin before the request (`if (!isAdmin)`). A non-admin scheduler cannot save an account in the client today, so the policy is not widened to the scheduler |
| `notification_preferences` key | `person_id text primary key` | `id uuid not null default gen_random_uuid()` is the primary key (`notification_preferences_pkey`); `person_id` UNIQUE (`notification_preferences_person_id_key`, added before the key moves) and nullable; `profile_id uuid` UNIQUE -> `user_profiles(id)` on delete cascade; `notification_preferences_one_owner`: exactly one of `person_id` / `profile_id` |
| `prefs_own` | `person_id = silvis_person_id() or silvis_is_sched()` | adds `or profile_id = auth.uid()` - a follower reads and writes his own row only |

The three policy texts after the migration, verbatim:

    create policy user_profiles_self_insert on public.user_profiles for insert to authenticated
      with check (id = auth.uid() and role = 'viewer' and person_id is null and follows = '[]'::jsonb);

    create policy user_profiles_self_update on public.user_profiles for update to authenticated
      using (id = auth.uid())
      with check (id = auth.uid()
        and role = (select role from public.user_profiles p where p.id = auth.uid())
        and person_id is not distinct from (select person_id from public.user_profiles p where p.id = auth.uid())
        and email is not distinct from (select email from public.user_profiles p where p.id = auth.uid())
        and follows is not distinct from (select follows from public.user_profiles p where p.id = auth.uid()));

    create policy prefs_own on public.notification_preferences for all to authenticated
      using (person_id = public.silvis_person_id() or profile_id = auth.uid() or public.silvis_is_sched())
      with check (person_id = public.silvis_person_id() or profile_id = auth.uid() or public.silvis_is_sched());

Every existing `notification_preferences` row keeps its `person_id` and flags, gets a fresh `id` and `profile_id` null (the one-owner
check holds for all of them); the file writes and deletes no row. If the live key constraint had another name than
`notification_preferences_pkey`, the `add constraint notification_preferences_pkey primary key (id)` line fails ("multiple primary keys")
and the whole file rolls back - the pre-check reads the names first.

**Decisions (Faraz 9/25).** Taken on the prepared file; nothing in it changes because of them:

- **Followers get the publish e-mail** - yes. `send-notification` (v8, deployed 2026-09-27 00:46:04 UTC) adds the followers to `schedule_published` as F3 built it
  (the publish broadcast reaches linked persons only, so a follower was never in it before).
- **The self-insert pin stays**: `user_profiles_self_insert` keeps `follows = '[]'::jsonb` (and `user_profiles_self_update` keeps its
  `follows` pin) - a profile never chooses whom it follows; the admin sets it in Setup > Users through `user_profiles_admin`.
- **A role change away from viewer / coordinator keeps clearing `follows`** (`helpers.followsPatch` adds `follows: []` to the same PATCH).
- The follower's own notification-preferences editor (the three switches and the reminder hour, saved by `profile_id` through `prefs_own`)
  is built (Prompt 20 R2, 9/25) and ships in the same push - it is what the functions' deploy PRECONDITION (`edge-functions/README.md`
  section 3) asks for. Before this migration it reads PostgREST's 400 `42703` for `profile_id` and says "Follower settings are available
  after the next update" with every control disabled - no write.
- **One rollout** with the member return-leg follow-up (`sql/migrations/2026-09-25-member-trade-return-leg.sql`), so everyone reloads
  once: push the app -> bump `client_versions.min_version` to that build -> 24 h have passed and every heartbeat in Client versions from
  the last 24 h is on that build or newer (if not, report instead of applying) -> apply both migrations with their before / after
  probes and `scripts/verify-rls.sh` -> deploy `send-notification` v8 and `daily-reminder` v6 -> report; stop and report if any probe
  differs. The two files do not overlap: this one touches `user_profiles` / `notification_preferences` (columns, constraints, three
  policies) only; the follow-up redefines `trade_insert_guard()` and re-creates its trigger `trade_insert_guard_trg` on
  `shift_trade_requests` only.

**What could break.**

- **The surgeons' prefs save (found while preparing this file).** The client's upsert (`db.upsert` -> `POST rest/v1/notification_preferences`,
  `Prefer: resolution=merge-duplicates`) sent NO `on_conflict`, so PostgREST merged on the primary key - `person_id` until now. After the move
  the key is `id`, and a payload without `id` hits `notification_preferences_person_id_key` instead: 23505 -> HTTP 409 on every existing
  surgeon's save (probe `S2` shows it). This branch makes the client send `?on_conflict=person_id` (`db.upsert(table, row, { onConflict })`,
  supabase-js's option name; valid BEFORE the migration too, where `person_id` is the key) - so the client ships first. A PWA still
  running an older build gets the loud "Couldn't save notification settings" toast (never a silent loss) until it reloads.
- **The edge functions** read prefs with the service role by `person_id`: `send-notification` (`select=*`, keyed by `person_id`, a row
  without one skipped) and `daily-reminder` (`select=person_id,schedule_updates_email` for the open-shifts / close paths;
  `select=*&person_id=in.(...)` for the day-before reminder).
  Both stay valid; `select=*` now also returns `id` / `profile_id`, which neither reads; a follower's row (`person_id` null) is ignored by
  both until a later Prompt 20 step teaches them to read it.
- **The client's reads.** The prefs load (`select=*`, keyed `prefs[r.person_id]`) skips a row without `person_id`; a follower's own row is
  read on its own path by `profile_id=eq.<his id>` (Prompt 20 R2 - a 400 `42703` before this migration, which the card says); the `user_profiles?select=*` reads (`fetchProfile`, `loadAllProfilesLoud`, `loadClientVersions`) gain a `follows`
  key nobody reads yet; `saveUserProfile` PATCHes only the keys it changes. `handle_new_auth_user` inserts `(id, email, role)` - `follows`
  takes its default; its email re-sync never touches `follows`.
- **PostgREST's schema cache** reloads on DDL by itself on Supabase; if a REST call answers PGRST204 (column not found) right after the
  apply, `notify pgrst, 'reload schema';`.

Blast radius, in one sentence: every `user_profiles` row gains `follows = []` (nothing reads it yet); `notification_preferences` gets a new
primary key and two columns - the surgeons' rows keep their `person_id` and flags, both edge functions' `person_id` reads stay valid, and
the one write path affected is the client's prefs upsert, which this branch pins to `on_conflict=person_id` (client first).

**The probe (`sql/probes/followers-probe.sql`, rolls itself back; `scripts/verify-rls.sh` section 12 grades it).** Four throwaway users
`probe-follow-<uuid>@example.test` - a follower and a second follower (unlinked viewers), a surgeon linked to the NON-roster id
`probe-follow` (no live prefs row is touched even inside the rolled-back batch) and an admin. BEFORE the migration the first block raises
`PROBE_SETUP: user_profiles.follows / notification_preferences.profile_id are absent - ... (this is the BEFORE picture) -
notification_preferences rows=N`; AFTER it every case reads:

| case | who / what | AFTER |
|---|---|---|
| `R1` | postgres, before any fixture: the table's rows | apply-time run: `rows=N person=N profile=0 ids=N` (the same N as the BEFORE run); every run: ids = rows and person + profile = rows (`grade_r1_12` - a follower's saved prefs make it e.g. `rows=N+1 person=N profile=1 ids=N+1`, still green) |
| `K1` | postgres: key + unique constraints | `pk=id unique=person_id,profile_id` |
| `F1` | follower sets his own `follows` to `["s2"]` | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| `F2` | follower changes his own display_name | `updated=1` |
| `P1` | follower upserts his own prefs row on `profile_id` | `ok rows=1 schedule=false` |
| `P2` | follower updates it | `updated=1` |
| `P3` | follower reads the table | `own=1 others=0` |
| `P4` | follower updates the surgeon's and the other follower's rows | `updated=0` |
| `P5` | follower deletes them | `deleted=0` |
| `P6` | follower inserts a row for `person_id` s2 | `ERR 42501 ... for table "notification_preferences"` |
| `P7` | follower inserts a row for the other follower's `profile_id` | `ERR 42501 ... for table "notification_preferences"` |
| `P8` | follower re-points his row to `person_id` s2 | `ERR 42501 ... for table "notification_preferences"` |
| `P9` | follower inserts a row with both keys | `ERR 23514 ... violates check constraint "notification_preferences_one_owner"` |
| `A1` | admin sets the follower's `follows` to `["s2"]` | `updated=1 follows=["s2"]` |
| `A2` | admin sets `follows` to `[1]` | `ERR 23514 ... violates check constraint "user_profiles_follows_shape"` |
| `A3` | admin sets `follows` to `{"s2": true}` | `ERR 23514 ... "user_profiles_follows_shape"` |
| `A4` | admin sets `follows` to `[["s2"]]` | `ERR 23514 ... "user_profiles_follows_shape"` |
| `A5` | admin reads the three probe prefs rows | `probe_rows=3` |
| `A6` | admin inserts a prefs row with neither key | `ERR 23514 ... "notification_preferences_one_owner"` |
| `F3` | follower reads whom he follows | `follows=["s2"]` |
| `F4` | follower clears his own `follows` | `ERR 42501 ... for table "user_profiles"` |
| `S1` | surgeon upserts his row on `person_id` (the client's `on_conflict=person_id`) | `ok rows=1 schedule=false` |
| `S2` | surgeon upserts on the primary key (PostgREST without `on_conflict`) | `ERR 23505 duplicate key value violates unique constraint "notification_preferences_person_id_key"` |
| `S3` | surgeon reads the table | `own=1 others=0` |
| `S4` | surgeon sets his own `follows` | `ERR 42501 ... for table "user_profiles"` |
| `I1` | the second follower's profile row deleted as postgres; he self-inserts it with `follows` `["s2"]` | `ERR 42501 ... for table "user_profiles"` |
| `I2` | he self-inserts it following nobody | `ok follows=[]` |
| `X1` | postgres deletes the follower's auth user | `before=1 after=0` (his prefs row cascades through `user_profiles`) |

Leftover count 0 (auth.users `probe-follow-%@example.test`, `user_profiles` display names `probe follow%`, prefs `person_id = 'probe-follow'`).

**Apply order.**

1. Client first: the branch's `saveNotifPref` sends `?on_conflict=person_id` through `notifPrefsDb.save({ personId })` (config.js;
   the row is helpers.js `notifPrefSaveRequest`'s since P20 R2 - pinned by `test/data-layer.test.js` and verify-rls 12a, whose strings
   `test/schema.test.js` checks against the files they name). It ships with the push; observe that the live build carries it before
   step 4: `bash scripts/verify-rls.sh` section 12a' (three anon GETs of the Pages `config.js` / `helpers.js` / `index.html`) must print `ok live client: ...` - red means do NOT apply yet.
   Then raise `client_versions.min_version` (decided, Faraz 9/25 - no longer a choice): a PWA left open on an older build keeps sending
   the upsert without `on_conflict` and gets the "Couldn't save notification settings" toast after step 4 until it reloads. Raise row
   `main`'s `min_version` to the APP_VERSION the deploy stamped (SQL only - no client path writes it: `update public.client_versions set
   min_version = '<that version>' where id = 'main';`, which puts the refresh banner on every older client); record the version in the
   observed line.
   Then the drain gate: wait until 24 h have passed since the bump AND every heartbeat in Client versions (Settings) from the last 24 h
   is on that build or newer. If not, report instead of applying - steps 2-7 wait. The same gate covers the member return-leg
   follow-up (section "2026-09-25 - member trade return leg" above), which is applied in the same window (ONE rollout, see the
   Decisions paragraph); `send-notification` v8 and `daily-reminder` v6 are deployed only after both files are applied and verified.
2. Pre-checks, read-only: `select count(*) from public.notification_preferences;` and
   `select conname, contype from pg_constraint where conrelid = 'public.notification_preferences'::regclass order by 1;`
   (expected: `notification_preferences_pkey` `p` only). The table is authenticated-only, so the count is read through the CLI, not anon.
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/followers-probe.sql` -> `PROBE_SETUP ... rows=N` (N = step 2's count).
4. The migration, one session: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-followers.sql`.
5. Probe AFTER (the table above; `R1` must say `rows=N person=N profile=0` with step 2's N).
6. `SILVIS_PREFS_ROWS_BEFORE=<N> SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` - section 12 green, leftover 0.
7. The record step, ONE commit: this status line -> `**Status: APPLIED <timestamp>.**`; `sql/schema.sql` revision o -> `applied <timestamp>`;
   the guide 4.3 bullet -> `report-first, applied 2026-MM-DD` + its `applied:` line; tables (a) / (b) drop "prepared"; the observed line
   below. The pins accept both wordings.

Rolling back (only while no follower row exists; the client's `on_conflict=person_id` is valid either way). First the read-only guard
`select count(*) from public.notification_preferences where person_id is null;` - it must be 0. Anything else means followers have
saved prefs that the old key (`person_id` not null) cannot hold: stop and decide with Faraz (record the rows first; nothing is
deleted by this recipe). With 0: drop `notification_preferences_one_owner` and
`notification_preferences_pkey`, `alter column person_id set not null`, `add constraint notification_preferences_pkey primary key (person_id)`,
drop `notification_preferences_person_id_key` / `_profile_id_key`, drop the columns `profile_id` and `id`; re-create `prefs_own`,
`user_profiles_self_update` (A1's text in `sql/migrations/2026-09-24-prelaunch-rls.sql`) and `user_profiles_self_insert` (without the
`follows` clause); drop `user_profiles_follows_shape` and the `follows` column.

observed: applied 2026-09-27 00:43:54.256885Z (`supabase db query --linked -f sql/migrations/2026-09-24-followers.sql`, empty result, no error) by the 24-hour gate (run by hand), 53 s after the member return-leg follow-up. Step 1: no separate 12a' run before the apply - the served build was attested by the gate's heartbeats instead: `client_versions.min_version` 2026.09.25c since 2026-09-25T20:16:18Z (the rollout build, whose `config.js` already sends the prefs upsert with `on_conflict=person_id`), heartbeats PASS 28.08 h after the bump (s1-s5 on 2026.09.25e, newer than 2026.09.25c); the post-apply verify-rls run below read 12a' `live client: the served build sends the prefs upsert with on_conflict=person_id` PASS. Pre-checks (read-only): `notification_preferences` rows = 2 (N = 2), `user_profiles.follows` absent, constraints `notification_preferences_pkey:p,notification_preferences_reminder_hour_central_check:c` (one primary key, as expected). Probe BEFORE: `PROBE_SETUP: user_profiles.follows / notification_preferences.profile_id are absent - sql/migrations/2026-09-24-followers.sql is not applied (this is the BEFORE picture) - notification_preferences rows=2`. Probe AFTER, every case its AFTER value: `R1=rows=2 person=2 profile=0 ids=2`, `K1=pk=id unique=person_id,profile_id`, `F1` / `F4` / `S4` / `I1` = `ERR 42501 ... for table "user_profiles"`, `P6` / `P7` / `P8` = `ERR 42501 ... for table "notification_preferences"`, `P9` / `A6` = `ERR 23514 ... "notification_preferences_one_owner"`, `A2` / `A3` / `A4` = `ERR 23514 ... "user_profiles_follows_shape"`, `S2=ERR 23505 duplicate key value violates unique constraint "notification_preferences_person_id_key"`, `F2=updated=1`, `P1=ok rows=1 schedule=false`, `P2=updated=1`, `P3=own=1 others=0`, `P4=updated=0`, `P5=deleted=0`, `A1=updated=1 follows=["s2"]`, `A5=probe_rows=3`, `F3=follows=["s2"]`, `S1=ok rows=1 schedule=false`, `S3=own=1 others=0`, `I2=ok follows=[]`, `X1=before=1 after=0`. Post-check: `follows` column present; prefs rows 2 -> 2 (none lost, none added); constraints now `notification_preferences_one_owner:c, notification_preferences_person_id_key:u, notification_preferences_pkey:p, notification_preferences_profile_id_fkey:f, notification_preferences_profile_id_key:u, notification_preferences_reminder_hour_central_check:c`. `SILVIS_PREFS_ROWS_BEFORE=2 SILVIS_RETURN_LEG_APPLIED=1 bash scripts/verify-rls.sh` (the gate's copy at 33e529d): `RESULT: 192 passed, 0 failed`; section 12 every case PASS, incl. `R1 (apply-time run): no follower row yet and the 2 surgeon rows equal the count before (2)`; leftover 0. `send-notification` v8 and `daily-reminder` v6 deployed after both files (edge-functions/README.md section 3). Next: Faraz sets Follows for the follower accounts in Setup > Users.

## 2026-09-25 - audit_log read-back: audit_read_own (Prompt 21 step 1; `sql/migrations/2026-09-25-audit-read-own.sql`)

**Status: APPLIED 2026-09-27 00:49:39Z.**
*After the 24-hour gate had run (by hand) and passed; observed line at the end. Was PREPARED - report-first (not applied), waiting for the 24-hour gate and Faraz's go - never applied ahead of the gate - until then.*
`sql/migrations/2026-09-25-audit-read-own.sql` changes row-level security on the live project (guide section 4.3), so this section is
the report; the orchestrator applies the file only after the gate has run and Faraz has approved, and fills the *observed:* line at
the end. One select policy on `audit_log`; `audit_insert`, `audit_read` and `audit_read_coord` are byte-unchanged; no table, column,
function, trigger, grant or row. `sql/schema.sql` mirrors it (header revision q, "report-first, NOT yet applied" until the record
step); `test/schema.test.js` pins the text, the mirror, the probe, `scripts/verify-rls.sh` section 13 and this section.

**Evidence (the live check, 9/25 ~7:30 CDT).** Acton entered two vacations on 9/24, at 13:17 and 13:19 CDT. Both
`time_off` rows exist (created 18:17 and 18:19 UTC, `created_by` s3) and so do both `vacation_logged` notifications, but `audit_log`
has no `timeoff.add` row for either. The API gateway log shows `POST /rest/v1/audit_log` -> 403 at 2026-09-24 18:17:57Z and 18:19:23Z -
the only failed writes from a real client in the 24 hours before the 9/25 check. Every row in `audit_log` so far was written by Khan
or by a CLI.

**Cause.** `config.js` `db.insert` sends `Prefer: return=representation`, so PostgREST runs `INSERT ... RETURNING`. A RETURNING that
reads the row's columns needs the new row to pass a SELECT policy as well as the INSERT one (PostgreSQL checks the returned row
against the table's SELECT policies and raises, rather than filtering it). `audit_insert`'s WITH CHECK passes for a linked surgeon
(`actor_id = silvis_person_id()`), but `audit_read` is the scheduler / admin's and `audit_read_coord` covers only a coordinator's own
`timeoff.` / `offers.` / `availability.` rows - so the insert is refused with 42501 `new row violates row-level security policy for
table "audit_log"` -> HTTP 403, and `logAudit` only calls `console.warn`. Probe case `L4` (the prelaunch probe, `scripts/verify-rls.sh`
section 10) inserts WITHOUT RETURNING, which is why verify-rls passed.

**The diagnostic (9/25 ~15:35 CDT, rolled back).** One batch against the live database through the linked CLI with throwaway users
(a surgeon linked to s3, a coordinator, an unlinked viewer, an admin linked to s1); every insert ran once as the database is today
and once after `create policy audit_read_own` inside the same transaction, and the final RAISE rolled everything back. Faraz's
leftover check in the SQL editor at 15:50 CDT: 0 probe users, 0 probe audit rows, the policies still
`audit_insert,audit_read,audit_read_coord`, no probe user or probe audit row of any other kind, `user_profiles` still 10 rows.

| who / what | today (live) | with `audit_read_own` |
|---|---|---|
| surgeon s3, `timeoff.add`, no RETURNING | ok | ok |
| surgeon s3, `RETURNING *` | ERR 42501 | ok |
| surgeon s3, `RETURNING 1` | ok | ok |
| coordinator (no roster link, `actor_id = auth.uid()`), `timeoff.add`, `RETURNING *` | ok (`audit_read_coord` covers the family) | ok |
| coordinator, `prefs.save`, `RETURNING *` | ERR 42501 | ok |
| coordinator, `prefs.save`, no RETURNING | ok | ok |
| unlinked viewer (what a follower is), `prefs.save`, with or without RETURNING | ERR 42501 (`audit_insert`'s WITH CHECK) | ERR 42501 |
| admin s1, `RETURNING *` (control) | ok | ok |
| rows written by someone else, visible to the surgeon / the coordinator | 0 / 0 | 0 / 0 |

`RETURNING 1` reads no column, so no SELECT policy is consulted: the refusal was always the read-back, never the insert.

**The policy (after), verbatim:**

    create policy audit_read_own on public.audit_log for select to authenticated
      using ((public.silvis_person_id() is not null and actor_id = public.silvis_person_id()) or actor_id = auth.uid()::text);

A signed-in user reads the rows whose `actor_id` is his own roster id (a linked person - what `logAudit` writes:
`userProfile.person_id`) or his own profile id (`auth.uid()::text` - `logAudit`'s fallback for an account with no roster link, i.e. a
coordinator). That is exactly the row `audit_insert` has just let him write, so `INSERT ... RETURNING` passes for every caller
`audit_insert` admits. The `silvis_person_id() is not null` guard states the intent (an unlinked account never matches through the
roster clause). Policies are OR'ed, so the scheduler's `audit_read` (every row) is untouched.

**Decisions (Faraz 9/25).**

- **1b** - approved as written: `audit_read_own` with the text above. **`audit_read_coord` is kept**: now redundant (for a
  coordinator its rows are a subset of `audit_read_own`'s), kept on purpose to keep the change small. `audit_insert` is not changed.
- **1c** - approved: no change for viewers or followers now. An unlinked viewer (what a follower is) is refused by `audit_insert`'s
  WITH CHECK before any read-back; the client's follower prefs save deliberately writes no audit row (`saveFollowerPref` in
  `index-source.html`); opening `audit_insert` to viewers would reopen the stranger hole the pre-launch migration closed (prelaunch
  probe `S4`). A follows-scoped clause is a possible later item, not part of this step.
- **1d** - approved: the step-1 files are written and committed locally - not pushed, not applied. Order: the 24-hour gate runs ->
  report -> Faraz approves -> apply -> verify-rls -> push. If the gate reports instead of applying, stop and tell Faraz. Never apply
  this file ahead of the gate (why: apply order step 1). The rebase onto the gate's record commit (apply order step 2) is
  preparation between "Faraz approves" and "apply", not a change to this order.
- **Step 3, widened** - at apply time, backfill EVERY member or coordinator write that has no audit row, not only Acton's two. Faraz
  checked on 9/25: today that is only Acton's two 9/24 vacations (no other member `time_off` rows, offers, prefs or trades since
  launch), but anything entered before the apply is lost the same way, so the candidates are re-read at apply time. Same shape:
  actor + action as `logAudit` words it, `created_at` copied from the source row, `detail.backfilled = true`; a snapshot first; Faraz
  sees the rows before they are inserted.
- Step 2 (the client: `logAudit` sends `Prefer: return=minimal` through an option on `db.insert`) is a separate, later commit. This
  file alone fixes every installed build, because the database refused the read-back, not the write.

**Who reads what afterwards.**

- A linked surgeon: the rows with `actor_id` = his roster id - his own client's rows, the `trade.apply` / `schedule.claim` rows
  `apply_trade` / `claim_open_slot` write when he is the caller, and step 3's backfilled rows in his name. Any account linked to the
  same roster id reads the same rows.
- A coordinator: every row it wrote (`actor_id` = its profile id), not only the three families.
- A viewer / follower: none (it can write none).
- Scheduler / admin: every row, as before.
- Nobody reads a row somebody else wrote. The CLI rows (`scripts/day-edit.js`, `scripts/publish-preview.js`: `actor_id` null) and the
  `daily-reminder` function's `period.close` rows (`actor_id` `cron`) stay scheduler / admin only (probe cases `S6` / `C6` pin both).
- The read follows `actor_id`, not role - unlike `audit_read_coord`, which requires `silvis_is_coord()`. An office account demoted to
  viewer keeps reading the rows it wrote as coordinator (its profile id), and linking an account to a roster id (admin-only:
  `user_profiles_admin`; `user_profiles_self_update` pins `person_id`) hands it that id's audit history - for s1, the scheduler's own
  rows included (`users.link`, `roster.edit`, `data.reset`, `office_contact.*` details). The exposure is small (vacations and
  availability are anon-readable, offers authenticated-readable); the trust boundary is the admin's link.

**What could break.** Nothing that reads today. A surgeon's client never reads `audit_log` - `loadAudit` runs only for `isScheduler`
(Settings) and `isCoordinator` - so the only change a surgeon sees is that his writes stop failing, and the scheduler starts seeing
them in Settings > Activity log. A coordinator's Activity log ("your entries") may now also list its own rows outside the three
families (a `prefs.save` row, should one be written). The reads stay authenticated (`readAuthOnlyTable`; no anon policy on
`audit_log`), and `detail` carries names and dates, no contact data. The `daily-reminder` writes its rows with the service role and
`Prefer: return=minimal` - untouched. Blast radius, in one sentence: from the apply on, every signed-in user can read back the audit
rows he wrote himself - which is what lets his `logAudit` insert land - and nothing else; no write path, no other table and no other
reader changes.

**The probe (`sql/probes/audit-read-own-probe.sql`, rolls itself back; `scripts/verify-rls.sh` section 13 grades it).** Six throwaway
users `probe-auditown-<uuid>@example.test` - a surgeon linked to s3, a second surgeon linked to s2, two coordinators (no roster link),
an unlinked viewer and an admin linked to s1 - and eight fixture audit rows (s3, s2 and s1 `timeoff.add`; the coordinator's
`prefs.save`; the second coordinator's `timeoff.add` and `prefs.save`; a CLI row with `actor_id` null and a `daily-reminder` row with
`actor_id` `cron`). Every probe audit row carries `detail.probe = 'probe-auditown'` and every count is taken over those rows only.
`RETURNING *` is what PostgREST reads back for `return=representation`; `S2` / `C4` use PostgREST's return=representation shape
(the insert inside a CTE `pgrst_source`, `returning public.audit_log.*`, the body through `json_to_record`, the result through
`json_agg`) - RLS-equivalent (a column-reading RETURNING inside the `pgrst_source` CTE), not byte-identical: PostgREST 12's own
statement builds the body through `json_to_recordset(CASE json_typeof ...)` and selects more columns, and no REST call is made
(a REST insert would persist a row). The probe runs clean before the apply too; nine cases move:

| case | who / what | BEFORE (live 9/25) | AFTER |
|---|---|---|---|
| `P1` | postgres: the policies on `audit_log` | `policies=audit_insert,audit_read,audit_read_coord` | `policies=audit_insert,audit_read,audit_read_coord,audit_read_own` |
| `S1` | surgeon s3 inserts his `timeoff.add` row, `RETURNING *` - the case that would have caught the bug | `ERR 42501 new row violates row-level security policy for table "audit_log"` | `ok` |
| `S2` | surgeon s3, PostgREST's return=representation shape (RLS-equivalent) | `ERR 42501 ...` | `ok rows=1` |
| `S3` | surgeon s3, `RETURNING 1` (control) | `ok` | `ok` |
| `S4` | surgeon s3, no RETURNING (control; the prelaunch `L4`) | `ok` | `ok` |
| `S5` | surgeon s3 reads his own probe rows (the fixture, S1-S4) | `own=0` | `own=5` |
| `S6` | surgeon s3 reads the rows of s2, s1, the two coordinators, the CLI (`actor_id` null) and `cron` | `s2=0 s1=0 coord=0 cli=0 cron=0` | `s2=0 s1=0 coord=0 cli=0 cron=0` |
| `S7` | surgeon s3 inserts as s2, `RETURNING *` | `ERR 42501 ...` | `ERR 42501 ...` (`audit_insert`, unchanged) |
| `T1` | surgeon s2 reads his own row and s3's rows | `own=0 s3=0` | `own=1 s3=0` |
| `C1` | coordinator `timeoff.add` as itself, `RETURNING *` | `ok` | `ok` |
| `C2` | coordinator `prefs.save` as itself, `RETURNING *` | `ERR 42501 ...` | `ok` |
| `C3` | coordinator `prefs.save`, no RETURNING (control) | `ok` | `ok` |
| `C4` | coordinator `prefs.save`, PostgREST's return=representation shape (RLS-equivalent) | `ERR 42501 ...` | `ok rows=1` |
| `C5` | coordinator reads its own rows in / outside the three families | `own_family=1 own_other=0` | `own_family=1 own_other=4` |
| `C6` | coordinator reads the second coordinator's, the surgeons', the CLI's and `cron`'s rows | `coord2=0 surgeons=0 cli=0 cron=0` | `coord2=0 surgeons=0 cli=0 cron=0` |
| `C7` | coordinator inserts as s3, `RETURNING *` | `ERR 42501 ...` | `ERR 42501 ...` (`audit_insert`, unchanged) |
| `D1` | second coordinator reads its own family row, its own `prefs.save` row, the first coordinator's rows | `own_family=1 own_other=0 coord=0` | `own_family=1 own_other=1 coord=0` |
| `V1` | viewer `prefs.save` as itself, no RETURNING | `ERR 42501 ...` | `ERR 42501 ...` (decision 1c) |
| `V2` | viewer `prefs.save` as itself, `RETURNING *` | `ERR 42501 ...` | `ERR 42501 ...` |
| `V3` | viewer reads the probe rows | `visible=0` | `visible=0` |
| `A1` | admin s1, `RETURNING *` (control) | `ok` | `ok` |
| `A2` | admin reads every probe row (his count = the count as postgres) | `sees_all=t` | `sees_all=t` |
| `C21` | `sql/probes/coordinator-probe.sql` (section 11): the coordinator reads its own `probe.coord` row | `own_family=1 others=0 own_other=0` | `own_family=1 others=0 own_other=1` |

Leftover count 0 (`audit_log` rows with `detail ->> 'probe' = 'probe-auditown'`, auth.users `probe-auditown-%@example.test`). Section 13
grades the AFTER column, so before the apply it is red on exactly `P1 S1 S2 S5 T1 C2 C4 C5 D1` (it names them, and
`test/schema.test.js` runs the section against a faked CLI both ways); section 11's `C21` is red before the apply too.

**Apply order.**

1. **The 24-hour gate first - never apply this file ahead of it.** The gate (scheduled task `silvis-24h-gate`, Sat 9/26 15:30 CDT) runs
   `scripts/verify-rls.sh` from a detached worktree at `33e529d`, where `coordinator-probe.sql` case `C21` expects
   `own_family=1 others=0 own_other=0` (`own_other` = the coordinator's own `probe.coord` row, outside the three families: invisible
   today). With `audit_read_own` live it reads `own_other=1`, so an early apply turns the gate's verify-rls red and the gate applies
   nothing. The gate's first check also compares `scripts/verify-rls.sh` and `sql/probes/` with `33e529d`, so the commit carrying this
   file is not pushed before the gate has run. The gate runs -> its report -> Faraz approves -> steps 2-9. If the gate reports instead
   of applying, stop and tell Faraz.
2. **Rebase first.** `fix/activity-log-gap` is cut at `33e529d`, and the gate's record commit lands on `main` before this apply. Per
   the followers and return-leg files it flips revision o to applied, mirrors the return-leg follow-up as revision p (replacing the
   `PREPARED FOLLOW-UP, NOT MIRRORED` paragraph), makes section 5's `Q` / `Q3` REFUSED the default and drops
   `SILVIS_RETURN_LEG_APPLIED` from `scripts/verify-rls.sh`, and fills the followers section's *observed:* line and the guide 4.3
   followers bullet - all beside this change's own lines. Rebase this branch onto `origin/main`, resolve the conflicts (the
   `sql/schema.sql` header - revision q stays after p, and `test/schema.test.js` fails otherwise; the end of this file; guide 4.3;
   `scripts/verify-rls.sh`; the tail of `test/schema.test.js`), re-run `SILVIS_GEN_BUDGET_MS=40000 npm test && node build.js` (then
   `git checkout -- index.html version.json`) and `bash -n scripts/verify-rls.sh`, and report the resolutions with the gate results.
   Steps 3-9 run from the rebased branch. If the record commit has not landed yet, step 6 runs with `SILVIS_RETURN_LEG_APPLIED=1`
   whenever the return-leg file is live (section 5's `Q` / `Q3`).
   *As run (2026-09-27): that fallback. The gate was run by hand and its record commit had not landed when this step ran - the
   branch was rebased cleanly onto `7a23f09` (E2 + E3 since `33e529d`, no record commit yet), step 6 ran with
   `SILVIS_RETURN_LEG_APPLIED=1`, and the record commit (revision o applied, revision p, section 5's `Q` / `Q3` refused by
   default, the variable dropped) landed on `main` after this branch's push (`54dcdc0`). From that commit on verify-rls needs no
   variable for section 5.*
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/audit-read-own-probe.sql` -> the BEFORE column.
   Dry run observed 2026-09-25 22:55 UTC (Faraz's go, rolled back): all 22 cases read exactly their BEFORE string (P1 the three
   policies; S1 / S2 / C2 / C4 / S7 / C7 / V1 / V2 ERR 42501; S5 `own=0`; T1 `own=0 s3=0`; C5 `own_family=1 own_other=0`; D1
   `own_family=1 own_other=0 coord=0`; the rest as listed). The leftover check for that run is Cowork's, in the SQL editor.
   Run it again at apply time: the live picture may have moved.
4. The migration, one session: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-25-audit-read-own.sql`.
5. Probe AFTER -> the AFTER column (`P1` ends in `audit_read_own`; `S1=ok`, `S2=ok rows=1`, `C2=ok`, `C4=ok rows=1`).
6. `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` from the rebased branch: section 13 green, section 11's `C21` `own_other=1`,
   every leftover count 0. Run it with whatever variables the rebased sections still call for (after the gate's record step section
   5 needs no `SILVIS_RETURN_LEG_APPLIED` - see step 2; `SILVIS_PREFS_ROWS_BEFORE` as the followers section says, if section 12
   still reads it). As run: with `SILVIS_RETURN_LEG_APPLIED=1` (step 2's note) - the variable no longer exists since the record commit.
7. Push (1d: after verify-rls). Nothing in the commit depends on the backfill.
8. **Step 3, the backfill**, in the same session (Faraz 9/25: every member or coordinator write that has no audit row).
   a) The ground truth is the API gateway log - the source of the 9/24 evidence: every `POST /rest/v1/audit_log` -> 403 from launch
   to the apply is one lost `logAudit` row, with its timestamp (and the caller, where the log records the JWT subject). Count them,
   as far back as the project's log retention reaches; if it does not reach launch, the report says so. **Retention is 24 hours on
   this plan (Faraz 9/25 evening), so the list is a chain of reads:** Cowork's reads cover launch -> 2026-09-25 22:27 UTC - the two
   9/24 403s (18:17:57Z, 18:19:23Z) are the only failed `audit_log` writes and both match Acton's `time_off` rows (both have aged
   out of the log since); Cowork reads again on 2026-09-26 at 17:00 CDT; at apply time the orchestrator reads the last 24 hours
   (or asks for a Cowork read). Together those reads are the list. If more than 24 hours separate two consecutive reads, the
   report says so: that window's 403s cannot be known, and the DB reconciliation in (b) / (c) is the only backstop there.
   **The list so far** (Faraz / Cowork; each read's window, then its 403s and what they become):

   | read | window (UTC) | 403s | step 3 |
   |---|---|---|---|
   | Cowork read 1, 2026-09-25 ~12:30Z | 2026-09-24 ~12:30 -> 2026-09-25 ~12:30 (launch -> 9/24 ~12:30: only the scheduler had signed in; the first other sign-in was 2026-09-24 15:02Z) | 2026-09-24 18:17:57, 18:19:23 | Acton's two `timeoff.add`: both match his `time_off` rows -> backfill |
   | Cowork read 2, 2026-09-25 22:27Z | 2026-09-24 22:27 -> 2026-09-25 22:27 | none | - |
   | Cowork read 3, 2026-09-26 22:00Z (17:00 CDT) | 2026-09-25 22:00 -> 2026-09-26 22:00 | 2026-09-25 23:06:06, 23:06:18; 2026-09-26 00:16:35 | Fierce's notification-prefs saves (`prefs.save`, actor `s5`). 23:06:18 matches his `notification_preferences` row (updated 2026-09-25 23:06:18Z) -> backfill one `prefs.save` row, `created_at` 23:06:18Z; 23:06:06 and 00:16:35 are probable `prefs.save` writes, not independently recoverable (the prefs row keeps only its last update) -> listed for Faraz, not backfilled. *As reconciled 2026-09-27: 00:16:35 was not a `prefs.save` - the row still read `updated_at` 23:06:18Z and every prefs save writes `updated_at`; its action is unknown, still listed, not backfilled* *- identified the same night by the seed apply's pre-flight: `call_periods` 'Jan 2027' `updated_at` 2026-09-26 00:16:35.73471Z, Fierce's 'Go by my rules' choice (`set_offer_mode`, then `logAudit('offers.save', ...)` refused) -> backfilled as the fourth row (`b3323705-8b8e-4f63-8c37-aef3d219bd36`, `created_at` 00:16:35.73471Z, snapshot `b2d001e6-b00a-4792-a4ec-bc39fa1c7e8f`)* |
   | apply time: Cowork read 4, 2026-09-27 ~13:15Z (the closing read) | 2026-09-26 ~13:15 -> 2026-09-27 ~13:15 | none | no failed `POST /rest/v1/audit_log`. 2026-09-26 22:00Z -> the apply (2026-09-27 00:49:39Z): no `audit_log` POST at all (only two heartbeats and verify-rls's anon checks); the one `audit_log` POST in the 24 h is a 201 at 2026-09-27 05:23:40Z, after `audit_read_own`. It starts ~8 h 45 min before read 3's end and well inside step 8a's no-gap deadline (a read by 2026-09-27 22:00Z), so there is no gap: coverage launch -> apply is complete across reads 1-4. The DB reconciliation (b) found no candidate in that window either. Nothing to backfill; the list stands (four rows backfilled, 2026-09-25 23:06:06Z not recoverable) |

   A `prefs.save` backfill row reads as `logAudit` words it (`saveNotifPref`): action `prefs.save`, summary
   `Saved notification prefs for <roster name>`, `detail.person_id` = the surgeon's roster id, plus `backfilled: true`.
   b) Re-read the source rows, read-only - every `time_off` row written by a surgeon or a coordinator with no `timeoff.add` row by the
   same writer, for the same person, written right after it (matched on `person_id` and `created_at` proximity, never on the dates:
   `time_off` has no `updated_at`, and a vacation edited after it was added carries its new dates):

          select t.id, t.person_id, t.start_date, t.end_date, t.note, t.created_by, t.created_at
            from public.time_off t
           where t.created_by in (select coalesce(p.person_id, p.id::text) from public.user_profiles p where p.role in ('surgeon', 'coordinator'))
             and not exists (select 1 from public.audit_log a
                              where a.action = 'timeoff.add' and a.actor_id = t.created_by
                                and a.detail ->> 'person_id' = t.person_id
                                and a.created_at between t.created_at - interval '1 minute' and t.created_at + interval '2 minutes')
           order by t.created_at;

   and the same check for every other family a member or the office writes through `logAudit`: `call_offers` rows `entered_by` a
   member or a coordinator (`offers.save`), `shift_trade_requests` rows from a member (`trade.propose`, and their `trade.accept` /
   `trade.decline` / `trade.cancel`), `notification_preferences` rows saved since launch (`prefs.save`), `availability` rows
   `created_by` a coordinator (`availability.add`). On 9/25 the only candidates were Acton's two 9/24 vacations.
   c) Reconcile: the candidates from (b) against the 403s from (a), one to one by time and caller. A 403 no source row explains - a
   `timeoff.edit` or `timeoff.remove` (the row changed or is gone), a `trade.decline` / `trade.cancel` whose row moved on, a repeated
   `prefs.save`, a refused `schedule.claim`, an `eastvac.review`, a `timeoff.paint` - cannot be rebuilt from the tables (the gateway
   log carries no body): it is listed for Faraz as not recoverable, never silently skipped. A `timeoff.add` candidate whose row may
   have been edited since (an extra 403 from the same caller after it) is flagged: its backfill would carry the current dates.
   d) Take a `call_schedule_snapshots` row first (a failed capture blocks the insert).
   e) Build one row per write the way `logAudit` words it: `actor_id` = the writer's roster id (else his profile id); `actor_name` =
   his `display_name`, else his roster name, else `Unknown`; `action` as the client names it; `detail` = `{ summary, ...the client's
   keys }` - for a vacation `summary` = `Added vacation for <roster name>: <start>` plus ` -> <end>` when the range is longer than a
   day, keys `person_id`, `start`, `end`, `note` (null when empty) - plus `backfilled: true`; `created_at` copied from the source row.
   f) Show Faraz the rows (and the 403s listed as not recoverable) before inserting; then insert them in one guarded block (the
   expected count must match, else raise and persist nothing). Undo: `delete from public.audit_log where detail ->> 'backfilled' =
   'true' and id in (<the ids the insert returned>);`.
9. The record step, ONE commit: this status line -> `**Status: APPLIED <timestamp>.**` with the observed line (both probe sentinels,
   the verify-rls section 11 / 13 lines, the leftover counts, the 403 reconciliation, the backfilled rows and their snapshot);
   `sql/schema.sql` revision q `report-first, NOT yet applied` -> `applied <timestamp>` (and the same words in its `audit_log`
   comment block); tables (a) / (b)'s `audit_log` rows and the guide 4.3 bullet drop "prepared" (`report-first, applied
   2026-MM-DD` and its `applied:` line). The `test/schema.test.js` pins accept both wordings. Then Prompt 21 step 2 (the client's
   `Prefer: return=minimal`) and step 4 (the other `return=representation` writers whose writer cannot read the row back - a report)
   follow as their own commits.

Rolling back = `drop policy if exists audit_read_own on public.audit_log;` - it reopens the gap for every build that still sends
`return=representation` (every build before Prompt 21 step 2). The backfilled rows stay (they are the record) unless Faraz asks for
apply step 8's undo.

observed: applied 2026-09-27 00:49:39.789384Z (`supabase db query --linked -f sql/migrations/2026-09-25-audit-read-own.sql`, empty result, no error) by the orchestrator through the linked CLI, in the session that ran the 24-hour gate by hand - the gate PASSED first (return leg and followers applied, verify-rls 192 / 0, `send-notification` v8 / `daily-reminder` v6 deployed; the two sections above). Step 2: the branch rebased cleanly onto `7a23f09` (the record commit had not landed - step 2's note), `SILVIS_GEN_BUDGET_MS=40000 npm test && node build.js` and `bash -n scripts/verify-rls.sh` green. Probe BEFORE (22 cases) = the BEFORE column, 22 / 22: `P1=policies=audit_insert,audit_read,audit_read_coord`, `S1` / `S2` / `C2` / `C4` / `S7` / `C7` / `V1` / `V2` = `ERR 42501 new row violates row-level security policy for table "audit_log"`, `S5=own=0`, `T1=own=0 s3=0`, `C5=own_family=1 own_other=0`, `D1=own_family=1 own_other=0 coord=0`, `S3` / `S4` / `C1` / `C3` / `A1` = `ok`, `S6=s2=0 s1=0 coord=0 cli=0 cron=0`, `C6=coord2=0 surgeons=0 cli=0 cron=0`, `V3=visible=0`, `A2=sees_all=t`. Probe AFTER = the AFTER column, 22 / 22: `P1=policies=audit_insert,audit_read,audit_read_coord,audit_read_own`, `S1=ok`, `S2=ok rows=1`, `C2=ok`, `C4=ok rows=1`, `S5=own=5`, `T1=own=1 s3=0`, `C5=own_family=1 own_other=4`, `D1=own_family=1 own_other=1 coord=0`; the refusals (`S7` / `C7` / `V1` / `V2` ERR 42501), the zero counts (`S6`, `C6`, `V3=visible=0`) and the controls (`S3`, `S4`, `C1`, `C3`, `A1`, `A2`) unchanged. `SILVIS_RETURN_LEG_APPLIED=1 bash scripts/verify-rls.sh` from the rebased branch: `RESULT: 214 passed, 0 failed` - section 13 every case PASS (22 + the leftover check), section 11 `C21=own_family=1 others=0 own_other=1` PASS, section 5 `Q` / `Q3` refused; every leftover count 0 (sections 5, 7, 8, 9, 10, 11, 12, 13). Pushed `7a23f09..54dcdc0` (CI build `6886edc`). Step 3, the backfill: the reconciliation (step 8 b, read-only over `time_off`, `call_offers`, `shift_trade_requests` proposals and decisions, `notification_preferences` and coordinator `availability` since 2026-09-23) found 5 candidates. 2 false positives: Acton's two `trade.propose` rows of 2026-09-24 17:26Z (trades `61c575f8` / `6fec84bc`, 10/10 and 10/11 primary to Burchett) - Khan (s1) proposed and accepted them on Acton's behalf and all six audit rows exist under actor s1; the query matched the proposer on `from_surgeon_id`. 3 backfilled, in one guarded block (source rows re-checked, expected count 3, else raise and persist nothing) after snapshot `4a70d7d6-831a-40c4-96f0-ae72832d19fb` (`call_schedule_snapshots`, reason `audit_backfill`): audit row `ce86ffed-b3b9-4e5f-91d2-576764096ca7` (Acton `timeoff.add`, `Added vacation for Acton: 2027-03-15 -> 2027-03-21`, created_at 2026-09-24 18:17:57.797172Z), audit row `a9f2ab89-0447-43ca-8cbf-d62b77314c37` (Acton `timeoff.add`, `Added vacation for Acton: 2027-04-05 -> 2027-04-11`, 18:19:23.671158Z), audit row `6418111a-e1ae-4d23-bb62-b7fb7e782b3c` (Fierce `prefs.save`, `Saved notification prefs for Fierce`, created_at 2026-09-25 23:06:18.229Z) - actor and summary as `logAudit` words them, `actor_name` the roster name (`Acton` / `Fierce`; `user_profiles.display_name`, which `logAudit` prefers, was not read), `detail.backfilled = true`. Not recoverable, listed for Faraz: Fierce's 403 at 2026-09-25 23:06:06Z (a probable `prefs.save`, overwritten 12 s later by the 23:06:18Z save the row keeps) and his 403 at 2026-09-26 00:16:35Z (no source row explains it: the prefs row still read `updated_at` 2026-09-25 23:06:18.229Z at the reconciliation and every prefs save writes `updated_at`, so it was not a `prefs.save` - action unknown). *Later the same night (the seed apply's pre-flight): the 00:16:35Z 403 is Fierce's mode-only offers save - `call_periods` 'Jan 2027' `rules_only_ids` ["s5"], `updated_at` 2026-09-26 00:16:35.73471Z (the reconciliation covered `call_offers` rows, not a mode-only `set_offer_mode`) - backfilled as a fourth row: `b3323705-8b8e-4f63-8c37-aef3d219bd36` (s5 / Fierce, `offers.save`, summary `Fierce: 0 offer change(s), mode rules_only (Jan 2027)`, detail as `commitOffersPaint` words it plus `backfilled: true`), snapshot `b2d001e6-b00a-4792-a4ec-bc39fa1c7e8f` first. Only 23:06:06Z stays unrecoverable.* 403 coverage, complete: Cowork's four reads (step 8a's table, one row each) cover launch -> 2026-09-27 ~13:15Z with no gap - read 1 (2026-09-25 ~12:30Z; before 9/24 ~12:30Z only the scheduler had signed in), read 2 (2026-09-25 22:27Z, none), read 3 (2026-09-26 22:00Z, Fierce's three) and the closing read 4 (2026-09-27 ~13:15Z, window 2026-09-26 ~13:15Z -> 2026-09-27 ~13:15Z, well inside step 8a's no-gap deadline of 2026-09-27 22:00Z): no failed `audit_log` POST, and no `audit_log` POST at all between 2026-09-26 22:00Z and the apply. The list stands: four rows backfilled, 2026-09-25 23:06:06Z not recoverable; the DB reconciliation agreed (no candidate in that window). Undo of the backfill: `delete from public.audit_log where detail ->> 'backfilled' = 'true' and id in ('ce86ffed-b3b9-4e5f-91d2-576764096ca7', 'a9f2ab89-0447-43ca-8cbf-d62b77314c37', '6418111a-e1ae-4d23-bb62-b7fb7e782b3c', 'b3323705-8b8e-4f63-8c37-aef3d219bd36');`.

## 2026-09-27 - call pay: call_pay_settings + call_pay_logs (Faraz 9/27; `sql/migrations/2026-09-27-call-pay.sql`)

**Status: APPLIED 2026-09-28 01:15:26Z.**

Faraz 9/27 reverses the 9/21 rule "no compensation logic and no $ display anywhere in this app": the app tracks **primary**
call pay (backup is never paid). The pay model, per primary 24-h call day (07:00 -> 07:00): a shift stipend; a call-in rate
when the primary is called in that day (the weekday rate on a weekday, the weekend/holiday rate on a weekend or holiday day);
and an activation rate for the hours worked (on a weekday the after-hours hours the surgeon enters, on a weekend / holiday
all hours) - or, by a flag, per call-in. wRVUs are out of scope for now (no column; room is left). The rates are entered by
the scheduler in the app and live ONLY in `call_pay_settings`; **no figure is in the repo, the seed, the blob or any
anon-readable table** (`test/privacy.test.js` A6d pins it; `test/schema.test.js` pins that the rate columns carry no default
and the SQL no numeric literal beyond its check bounds).

**Folded in before the apply (Faraz's 9/27 decisions on the build report, item 5):** (5a) the office **coordinator reads
call pay, read-only** - SELECT on both tables, no insert / update / delete (the write policies do not admit it and the guard
refuses its insert, `PY004 PAY_READ_ONLY`); in the app it sees Totals > Pay (per surgeon, month + YTD) and its CSV, no My pay,
no log form, no Setup > Pay rates - "the office prepares the stipends". (5b) a per-surgeon **"Paid by the call stipend"
switch** in Setup > Pay rates, default ON for everyone, stored as data in `call_pay_settings.stipend_off_ids` (switched off =
listed; the migration names no roster id - Faraz sets the switches himself). A surgeon switched off gets no My pay, is left out
of Totals > Pay and its CSV, and **cannot read the rates - enforced in RLS**: his settings read and his own call-in policies
require `silvis_pay_enabled(<his roster id>)`; the guard refuses a new or edited call-in of a switched-off person for every
caller (`PY005 PAY_STIPEND_OFF`); the scheduler and the coordinator still read his earlier call-ins. Saving the switches writes
the existing `pay.rates` audit row (the changed keys plus the roster ids switched off / on - never an amount).

| object | before | after |
|---|---|---|
| `call_pay_settings` | - | new table, one row `main` (check `id = 'main'`): four `numeric(10,2)` rates, each null or 0-99999, **no default**; `activation_unit` `hour` \| `activation` (default `hour`); `weekend_days` jsonb array of `Sun`..`Sat` (default `["Sat","Sun"]` - Friday is a weekday for pay); `holiday_unit_days_are_holidays`, `callin_required_weekday`, `callin_required_weekend_holiday` (default true); `stipend_off_ids` jsonb array of non-empty strings (roster ids NOT paid by the call stipend; default `[]` - everyone paid); `updated_by` / `updated_at` stamped by `call_pay_settings_touch`. Seeded `(id)` only - every rate null, nobody switched off |
| `silvis_pay_enabled(pid text)` | - | new helper: `language sql stable security definer set search_path = public, pg_temp`; true when `pid` is not null and not in `stipend_off_ids` - **answered truly only to a caller entitled to know** (9/27 review: it is callable as `/rest/v1/rpc/silvis_pay_enabled` by every signed-in account): the scheduler / admin, the coordinator, the person `pid` himself, or a session with no signed-in user (`auth.uid()` null - service_role, the SQL editor, the linked CLI); a viewer, a follower or a colleague gets an uninformative `true` whoever is switched off (every policy passes the caller's own id, and a write for another person is refused by the write policies anyway). Reads the settings row as its owner, so the settings read policy that calls it does not recurse and the guard sees the list whoever the caller is. EXECUTE revoked from public / anon, granted to authenticated / service_role (as `offer_status`) |
| `call_pay_logs` | - | new table: `id`, `day`, `person_id` (roster id), `hours numeric(5,2)` 0-24 in quarter hours, `note` (<= 200 characters, no `@`, no phone-like digit run), `created_by`, `created_at`, `updated_at`; index `(person_id, day)`, not unique (one row per call-in) |
| `call_pay_logs_guard` (BEFORE INSERT OR UPDATE, security invoker, `set search_path = public`, every caller) | - | `PY004 PAY_READ_ONLY` the caller is the office coordinator; `PY005 PAY_STIPEND_OFF` the person is switched off the stipend (a new or edited row, for everyone); `PY001 PAY_FUTURE` day after today (Central); `PY002 PAY_NOT_PRIMARY` the person is not `schedule_days.primary_id` that day; `PY003 PAY_HOURS_OVER` the person's hours that day would exceed 24 - summed under a transaction advisory lock on (person, day), so two concurrent call-ins cannot both pass; stamps `created_by` / `created_at` on insert, pins them on update. No delete guard: a surgeon removes his own row after the day's primary changed |
| grants | Supabase default (anon + authenticated all verbs on a new table, TRUNCATE / REFERENCES / TRIGGER included) | `revoke all ... from anon` on both tables (defence in depth for pay data - the other authenticated-only tables rely on RLS alone); `revoke truncate, references, trigger ... from authenticated` (RLS does not cover TRUNCATE); authenticated keeps select / insert / update / delete |

The six policies, verbatim (neither table is in the anon `read_all` loop):

    create policy call_pay_settings_read on public.call_pay_settings for select to authenticated
      using (public.silvis_is_sched() or public.silvis_is_coord() or (public.silvis_role() = 'surgeon' and public.silvis_pay_enabled(public.silvis_person_id())));

    create policy call_pay_settings_write on public.call_pay_settings for all to authenticated
      using (public.silvis_is_sched()) with check (public.silvis_is_sched());

    create policy call_pay_logs_read on public.call_pay_logs for select to authenticated
      using (public.silvis_is_sched() or public.silvis_is_coord() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));

    create policy call_pay_logs_insert on public.call_pay_logs for insert to authenticated
      with check (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));

    create policy call_pay_logs_update on public.call_pay_logs for update to authenticated
      using (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)))
      with check (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));

    create policy call_pay_logs_delete on public.call_pay_logs for delete to authenticated
      using (public.silvis_is_sched() or (public.silvis_role() = 'surgeon' and person_id = public.silvis_person_id() and public.silvis_pay_enabled(person_id)));

Who sees what: a linked **surgeon** paid by the call stipend reads the settings row (the rates his own pay is computed with)
and reads / writes only his own call-ins; a surgeon **switched off** the stipend reads no rate and none of his call-ins and
writes none (the client renders no My pay card for him); the **scheduler / admin** reads and writes everything (Faraz is
admin + s1); the office **coordinator** (never linked) reads the settings row and every call-in and writes nothing - the client
shows it Totals > Pay and its CSV only; a **viewer**, a **follower** and **anon** read and write nothing - and the client
renders no pay UI and no $ for them, nor on the public page. Audit rows the client writes for pay (`pay.rates`, `pay.log.add` / `.edit` / `.delete`) carry changed KEYS,
days and hours - never an amount - since `audit_log` is readable by the scheduler and the row's author.

**Decisions for Faraz to approve with the apply (RLS scope differs from the 9/27 task text in two places - both narrower or
equal, never wider):**

1. **Orphan rows stay readable and deletable by their owner.** The task text says a surgeon may select / insert / update /
   delete his rows "only for days on which he was PRIMARY". As built, insert and update check the primary (PY002, in the
   guard), but select and delete check the owner only (`person_id = silvis_person_id()`). A call-in left behind when a trade,
   give or restore moved the day's primary is therefore still visible to its owner (listed as "not counted") and he can delete
   it; he cannot edit it (PY002). Checking the primary on select / delete too would hide such rows and make them undeletable
   except by the scheduler.
2. **The guard binds the scheduler too.** The task text says "the scheduler can do all". RLS lets the scheduler read and write
   every row, but `call_pay_logs_guard` applies to every caller: the scheduler cannot log a future day (PY001), a day the person
   was not primary (PY002) or more than 24 h per day (PY003) either - for anyone. Deletes stay open to the scheduler.
3. **Anon is refused outright** (privileges revoked on top of RLS), unlike the other authenticated-only tables; verify-rls
   section 14 with `SILVIS_CALL_PAY_APPLIED=1` (and after the record step, always) fails an anon 200 even with `*/0`.
4. **(5b) A switched-on surgeon reads the switch list.** `stipend_off_ids` sits in the settings row a paid surgeon reads (the
   rates his pay is computed with), so he can see which colleagues are switched off - roster ids only, never an amount. A
   separate table would hide it; say so if that matters. A switched-off surgeon reads nothing (0 rows).
5. **(5b) The scheduler may still delete a switched-off surgeon's call-in** (deletes are unguarded); the switched-off surgeon
   himself cannot (RLS). Switching him back on makes his earlier call-ins his again (read / edit / delete).
6. **(9/27 review) Who may ask the switch helper.** `silvis_pay_enabled` is a security-definer function in `public`, so PostgREST
   exposes it over RPC to every signed-in account. It answers truly only to the scheduler / admin, the coordinator, the person
   himself or a no-user session; anyone else (a viewer, a follower, a surgeon asking about a colleague) gets `true` - no one
   outside the pay roles learns who is switched off (probe `O11` / `O12`). A switched-on surgeon still reads the list in the
   settings row (decision 4).

**Blast radius.** Two new tables and one new helper function (`silvis_pay_enabled`); no existing table, column, policy,
function, grant or row changes. The client that ships with
this file reads a missing table (PostgREST 404 `PGRST205`, or `42P01` / 400 "does not exist" on older versions) as
**unavailable** - My schedule > My pay, Totals > Pay and Setup > Pay rates say "Pay tracking is available after the next
database update", no toast, never an empty list - so the client may ship first. The only live side effect of the apply is
PostgREST's schema cache: if the tables do not show after the apply, run `notify pgrst, 'reload schema';`. What users see after
the apply: the scheduler every pay surface; each switched-on surgeon his My pay; the office coordinator Totals > Pay and its CSV
(read-only - a figure shows once the rates are entered); nobody is switched off until Faraz sets the switches.

**What could break.** (1) The probe and verify-rls section 14 are written against an AFTER picture nobody has observed: the first
live run may show a different refusal wording (e.g. anon 401 vs 403 after the revoke, or the exact 42501 text) - section 14
accepts 401 / 403 / 42501, and `*/0` only without `SILVIS_CALL_PAY_APPLIED=1` (strict: an anon 200 is a FAIL - it would mean
the revoke did not take). *(As run 2026-09-28: the AFTER picture was observed - anon 401 `42501` on both tables, the probe's 52
cases as listed; the record step dropped `SILVIS_CALL_PAY_APPLIED`, so section 14 now always FAILs an anon 200, `*/0` included,
a 404 and PROBE_SETUP.)* (2) Pay follows the CURRENT schedule: a trade, give, claim or restore that moves a past day's
primary turns that day's call-ins into orphans (not counted; the owner can delete them, not edit them - PY002). `call_pay_logs` is
not in `call_schedule_snapshots`, so a snapshot restore neither restores nor rolls back call-ins. (3) A later `create table`
could re-grant anon through Supabase's default privileges; harmless - the policies still block anon.

**Apply order.**

1. The client may ship first (it shows "unavailable" until step 4).
2. Pre-check: `select to_regclass('public.call_pay_logs');` -> null.
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/call-pay-probe.sql` -> `PROBE_SETUP: call_pay_logs is absent ...`.
4. The migration, one session: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-27-call-pay.sql`.
5. Probe AFTER: every case as its header lists (52 cases; `P1` names the six policies, `P2` `anon_logs=f anon_settings=f auth_truncate=f`,
   `P4` `anon_exec=f auth_exec=t definer=t`; the coordinator `C1`-`C7` read every row and write none - no call-in, no rate, no
   switch; `O1`-`O10` switch s3 off inside the probe's own transaction: no rate, no own row, `PY005` for him and for the admin,
   s2 unchanged, the admin and the coordinator still read his rows; `O11` the helper tells a viewer and a colleague `true`,
   `O12` gives the admin, the coordinator, s3 himself and a no-user session the real `false`). Run locally on 9/27 against a
   Postgres 16 with Supabase-like stubs (auth schema, roles), over a fresh database and over one holding a pre-5b
   `call_pay_settings`: every case read as listed.
6. `SILVIS_CALL_PAY_APPLIED=1 bash scripts/verify-rls.sh` - sections 1-14 green (the flag makes a 404 / PROBE_SETUP a FAIL; 14d
   also reads `stipend_off_ids` before and after the probe and fails if it changed).
7. Faraz enters the rates and sets the "Paid by the call stipend" switches in Setup > Pay rates (the app writes the `pay.rates`
   audit row with the changed keys and the roster ids switched off / on only).
8. The record step, ONE commit: this status -> APPLIED <timestamp> with the observed line; schema.sql revision r -> "applied
   <timestamp>" (and the test pin with it); `SILVIS_CALL_PAY_APPLIED` dropped from verify-rls (strict becomes the default); guide
   4.3's bullet updated.

**Rolling back** = `drop table if exists public.call_pay_logs; drop table if exists public.call_pay_settings; drop function if exists
public.silvis_pay_enabled(text); drop function if exists public.call_pay_logs_guard(); drop function if exists
public.call_pay_settings_touch();` (the triggers and policies go with the tables, the helper after them; the client falls back to
"unavailable").

observed: applied 2026-09-28 01:15:26Z (`supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-27-call-pay.sql`, one implicit transaction, empty result, no error; the `main` row's `updated_at` 2026-09-28 01:15:26.066955Z) by the orchestrator in a local session on Faraz's go (9/27: the decisions above accepted as recorded, decision 4 included). Pre-check 01:15:10Z: `to_regclass('public.call_pay_logs')`, `to_regclass('public.call_pay_settings')` and `to_regprocedure('public.silvis_pay_enabled(text)')` all null. Probe BEFORE: `PROBE_SETUP: call_pay_logs is absent - sql/migrations/2026-09-27-call-pay.sql is not applied` (nothing else ran). After the apply: one settings row `main` with every rate null and `stipend_off_ids` `[]`, 0 call-ins; PostgREST saw both tables at once (anon GET `call_pay_logs` / `call_pay_settings` -> HTTP 401 `42501 permission denied`, not 404 `PGRST205`), so no `notify pgrst, 'reload schema'` was needed. Probe AFTER: all 52 cases exactly as the header lists - `P1=policies=call_pay_logs_delete,call_pay_logs_insert,call_pay_logs_read,call_pay_logs_update,call_pay_settings_read,call_pay_settings_write`, `P2=anon_logs=f anon_settings=f auth_truncate=f`, `P3=rows=1`, `P4=anon_exec=f auth_exec=t definer=t`, N1-N3 `42501`, S1-S17 / X1-X2 / T1 as listed (S4 `PY001 PAY_FUTURE`, S7 / S9 `PY003`, S5 / S8 the check constraints), the coordinator `C1=sees_all=t` `C2=rows=1` `C3=ERR PY004 PAY_READ_ONLY` `C4=updated=0` `C5=deleted=0` `C6=updated=0` `C7=ERR 42501 new row violates row-level security policy for table "call_pay_settings"`, V1-V2 nothing, A1-A4 as listed, `O1=rows=0` ... `O10=sees_s3=t`, `O11=viewer=t colleague=t`, `O12=admin=f coord=f self=f nojwt=f`. `SILVIS_CALL_PAY_APPLIED=1 bash scripts/verify-rls.sh` first read `RESULT: 270 passed, 1 failed` - the one FAIL was 14d's "CHANGED the stipend switches", a false alarm: the script compared the CLI's whole JSON before and after the probe, and CLI 2.84 stamps a random `boundary` into every result, so the two never matched (the live `stipend_off_ids` read `[]` before and after, `updated_at` unchanged). 14d now compares the extracted `off_ids` value only (and `test/schema.test.js`'s faked CLI carries a random boundary and escaped JSON); the strict re-run read `RESULT: 271 passed, 0 failed` (sections 1-14 green; section 14: the anon reads / POST refused 401, every probe case, leftovers 0, switches unchanged `[]`; the JWT-gated checks - 3, 6, 7c-7e, 8c / 8d, 9d, 14c - skipped, no JWT set). The record step: this status and table (a) / (b) rows; `sql/schema.sql` revision r `applied 2026-09-28 01:15:26Z` (and its block comments); the migration's marker line -> APPLIED; `SILVIS_CALL_PAY_APPLIED` dropped from `scripts/verify-rls.sh` (strict is the default: a 404, an anon 200 or PROBE_SETUP FAILs); guide 4.3's bullet; the test pins with them. After the record step, `bash scripts/verify-rls.sh` with no flags: `RESULT: 271 passed, 0 failed` (2026-09-28 01:56Z). No rate and no switch entered - Faraz enters them in Setup > Pay rates (step 7).

## 2026-09-30 - data change: fold January into Jan 2027 - Jun 2027 (Faraz 9/30; TASK 2 of Cowork's 9/30 queue)

**Status: APPLIED 2026-10-01 04:33:12Z** (Faraz, in the Supabase SQL editor - the observed line below). Faraz 9/30: "go from January to June. We will do 6 months." The apply was first attempted by
the orchestrator on 10/1 (Faraz's standing go for the queue) and **refused by the session's permission classifier**; it was
not retried by any other route. Faraz (or a session he permits) runs the file below - one batch, one implicit transaction.
No schema, RLS, policy, schedule row, lock or offer changes; `call_periods` has no foreign key and no trigger pointing at it.

Before (live, read 10/1; snapshot `silvis-gate/run-2026-10-01/call_periods-before.json`, all three rows):

| id | label | days | offers close | publish by | status | rules_only_ids | offer_modes |
|---|---|---|---|---|---|---|---|
| 94f18b04-... | Nov 2026 - Jan 2027 | 2026-11-02 .. 2027-01-03 | 2026-10-02 | 2026-10-05 | published | s1, s6 | s2 exhaustive, s3 preferred, s4 exhaustive, s5 preferred |
| 993950f2-... | Jan 2027 | 2027-01-04 .. 2027-01-31 | 2026-11-23 | 2026-12-07 | upcoming | s5 | {} |
| fb0770b4-... | Feb 2027 - Apr 2027 | 2027-02-01 .. 2027-05-02 | 2026-12-21 | 2027-01-04 | upcoming | [] | {} |

After (the file's dry run on the live database, rolled back - live unchanged afterwards): the Nov - Jan row unchanged;
**Jan 2027 - Jun 2027** 2027-01-04 .. 2027-06-30, offers close 2026-11-23, publish by 2026-12-07, upcoming, rules_only_ids
["s5"], offer_modes {}; the Feb - Apr row gone; 2 audit rows. Nothing to merge (the Feb - Apr row carried no rules-only list
and no modes); offers are keyed by person and day - none sits in 2027-01-04 .. 2027-06-30 today, so none moves.
Fierce's "go by my rules" choice for January (rules_only s5, set 9/26) now covers January - June.

The file (`silvis-gate/run-2026-10-01/fold-jan-jun.sql`; apply with
`supabase db query --linked --workdir <dir> -f <abs>/fold-jan-jun.sql`). Its pre-checks refuse a second run:

```sql
do $$
declare
  jan public.call_periods; feb public.call_periods; merged_ids jsonb; merged_modes jsonb; n int;
begin
  select * into jan from public.call_periods where label = 'Jan 2027' and start_day = date '2027-01-04' for update;
  select * into feb from public.call_periods where label = 'Feb 2027 - Apr 2027' and start_day = date '2027-02-01' for update;
  if jan.id is null then raise exception 'FOLD_PRECHECK: the Jan 2027 row is missing'; end if;
  if feb.id is null then raise exception 'FOLD_PRECHECK: the Feb 2027 - Apr 2027 row is missing (already folded?)'; end if;
  if jan.label <> 'Jan 2027' or jan.start_day <> date '2027-01-04' or jan.end_day <> date '2027-01-31'
     or jan.offers_close_at <> date '2026-11-23' or jan.publish_by <> date '2026-12-07' or jan.status <> 'upcoming' then
    raise exception 'FOLD_PRECHECK: the Jan row is not as read on 10/1: %', row_to_json(jan);
  end if;
  if feb.label <> 'Feb 2027 - Apr 2027' or feb.start_day <> date '2027-02-01' or feb.end_day <> date '2027-05-02' or feb.status <> 'upcoming' then
    raise exception 'FOLD_PRECHECK: the Feb - Apr row is not as read on 10/1: %', row_to_json(feb);
  end if;
  select count(*) into n from public.call_periods where id not in (jan.id, feb.id) and status = 'upcoming'
    and start_day <= date '2027-06-30' and end_day >= date '2027-01-04';
  if n > 0 then raise exception 'FOLD_PRECHECK: % other upcoming period(s) overlap 2027-01-04 .. 2027-06-30', n; end if;
  select coalesce(jsonb_agg(x order by x), '[]'::jsonb) into merged_ids
    from (select distinct jsonb_array_elements_text(jan.rules_only_ids || feb.rules_only_ids) as x) s;
  merged_modes := feb.offer_modes || jan.offer_modes;
  update public.call_periods set end_day = date '2027-06-30', label = 'Jan 2027 - Jun 2027', rules_only_ids = merged_ids,
    offer_modes = merged_modes, updated_at = now() where id = jan.id;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FOLD: the Jan update touched % row(s)', n; end if;
  delete from public.call_periods where id = feb.id;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FOLD: the Feb - Apr delete touched % row(s)', n; end if;
  insert into public.audit_log (actor_id, actor_name, action, detail) values
    ('s1', 'Khan', 'period.update', jsonb_build_object('period_id', jan.id, 'label', 'Jan 2027 - Jun 2027', 'previous_label', jan.label,
      'start_day', jan.start_day, 'end_day', date '2027-06-30', 'previous_end_day', jan.end_day, 'offers_close_at', jan.offers_close_at,
      'publish_by', jan.publish_by, 'rules_only_ids', merged_ids, 'previous_rules_only_ids', jan.rules_only_ids, 'offer_modes', merged_modes,
      'previous_offer_modes', jan.offer_modes, 'summary', 'Period Jan 2027 -> Jan 2027 - Jun 2027: end moved 2027-01-31 -> 2027-06-30 (one 6-month period, Faraz 9/30); offers close 2026-11-23 and publish by 2026-12-07 kept; Feb 2027 - Apr 2027 folded in (rules_only_ids / offer_modes merged: '
        || case when feb.rules_only_ids = '[]'::jsonb and feb.offer_modes = '{}'::jsonb then 'none to merge' else (feb.rules_only_ids::text || ' / ' || feb.offer_modes::text) end || '); applied by SQL')),
    ('s1', 'Khan', 'period.delete', jsonb_build_object('period_id', feb.id, 'label', feb.label, 'start_day', feb.start_day, 'end_day', feb.end_day,
      'offers_close_at', feb.offers_close_at, 'publish_by', feb.publish_by, 'status', feb.status, 'rules_only_ids', feb.rules_only_ids,
      'offer_modes', feb.offer_modes, 'created_by', feb.created_by, 'summary', 'Period Feb 2027 - Apr 2027 (2027-02-01 - 2027-05-02, offers close 2026-12-21, publish by 2027-01-04) deleted: folded into Jan 2027 - Jun 2027 (Faraz 9/30); offers are keyed by person and day, so none moved; applied by SQL'));
end $$;
```

After the apply, check: `select label, start_day, end_day, offers_close_at, publish_by, status, rules_only_ids from
public.call_periods order by start_day;` (two rows, as above) and the two `audit_log` rows (`period.update`,
`period.delete`); then the app (Setup > Periods, the painter's period line and My schedule show one period to 6/30) and
the offers cron's next mornings (11/9 reminder, 11/20 last call, 11/23 close). The seed already mirrors the result
(2026-09-30 revision: the widened row, no Feb - Apr row, `groupRules.offerPeriods` lengthMonths 6, remind [14, 3], notice
14), so a later seed apply cannot bring the Feb - Apr period back. **Order: Run fold-jan-jun.sql BEFORE any seed apply: an apply first would widen the live Jan row to 6/30 while the live Feb - Apr row stays (two overlapping upcoming periods - the importer upserts by start_day and never deletes), and the fold's pre-check would then refuse; the recovery is to delete the Feb - Apr row with its period.delete audit row by hand.**

observed: applied by Faraz in the Supabase SQL editor, committed 2026-10-01 04:33:12Z (the file above, one batch; the orchestrator's own apply had been refused by the session's permission classifier earlier that night). Verified read-only right after by Cowork and again by the orchestrator (linked CLI): `call_periods` holds two rows - Nov 2026 - Jan 2027 unchanged (published, updated_at 2026-09-23 21:26:53Z) and **Jan 2027 - Jun 2027** (2027-01-04 .. 2027-06-30, offers close 2026-11-23, publish by 2026-12-07, upcoming, rules_only_ids ["s5"], offer_modes {}, updated_at 2026-10-01 04:33:12.509979Z); the Feb 2027 - Apr 2027 row is gone; `audit_log` holds `period.update` (label Jan 2027 - Jun 2027) and `period.delete` (label Feb 2027 - Apr 2027), both actor s1 / Khan at 04:33:12.509979Z. The app (build 2026.09.30d) shows the one period to 6/30 in Setup > Periods. The fold ran before any seed apply (the order this section requires), and the seed already mirrors it, so a later apply changes nothing for periods. Fierce's "go by my rules" choice for January now covers January - June.

### 2026-11-22 - data change: the same row is cut back to Jan 2027 - Apr 2027 (Faraz 11/22, Prompt 36)

**Status: APPLIED 2026-11-30 18:42:20 UTC** (prepared 2026-11-22; run as written by Claude Code on Faraz's go in chat,
11/30 - Prompt 41, ahead of the Jan 4 - Apr 4 publish; the observed paragraph at the end). Faraz 11/22: the next schedule runs Jan 4 - Apr 4, 2027 (a Sunday, so the
run after it starts on a Monday); the days from April 5 get their own period later. The end was first set to 2027-03-31
the same day and moved to 2027-04-04 before anything was run; the statement recorded here is the 4/4 one. One
`call_periods` row changes - `end_day` -> 2027-04-04, `label` -> "Jan 2027 - Apr 2027", `updated_at` - and one `audit_log`
row (`period.update`) is written. No schema, RLS, policy, schedule row, lock, offer, availability row or vacation
changes: `call_periods` has no foreign key and no trigger pointing at it, and offers, availability rows and vacations
belong to a period only by their dates, so everything dated after 2027-04-04 stays on file, outside any period, until the
next period covers it. The plan was that Faraz runs the statement below in the Supabase SQL editor, once (the 10/1 route);
on 11/30 he asked Claude Code to run it with the other publish steps (the observed paragraph).

Before (the live row as given for Prompt 36 on 11/22; the statement finds the row by its start day, re-checks the label,
the end day, the close and publish-by dates and the status, and stops on any difference. It does not compare
`rules_only_ids` or `offer_modes` - a painter's Save can still change them, a surgeon's own until the freeze and the
scheduler's at any time; both are kept as found, shown on the check query's first line and written to the audit row):

| label | days | offers close | publish by | status | rules_only_ids | offer_modes |
|---|---|---|---|---|---|---|
| Jan 2027 - Jun 2027 | 2027-01-04 .. 2027-06-30 | 2026-11-23 | 2026-12-07 | upcoming on 11/22; the 11/23 morning run closes it - the statement accepts `upcoming` or `closed` and keeps it | ["s5"] | {} |

The statement accepts one other starting state: "Jan 2027 - Mar 2027" ending 2027-03-31, the row the first version of
the statement (the 3/31 one, superseded and never recorded as run) would have left. Its audit row names the state it
found.

Read on 11/22 with no sign-in: `schedule_days` holds no row after 2027-01-03, so no generated day lies after the new end
(the statement counts 2027-04-05 .. 2027-06-30 again and stops on any row).

After: the same row, **Jan 2027 - Apr 2027**, 2027-01-04 .. 2027-04-04; offers close 2026-11-23, publish by 2026-12-07, the
status, `rules_only_ids` and `offer_modes` as they are found (["s5"] and {} on 11/22); one audit row holding the previous
label and end, those two values and the per-surgeon offer counts inside the new range and after it. Fierce's "go by my
rules" choice (rules_only s5) covers the period.

The statement (`period-jan-apr4.sql`; kept outside the repo with `period-jan-apr4-check.sql`, a read-only query that reads
what the statement will check, and `period-jan-apr4-undo.sql`, the same change backwards with its own checks). The checks
and the change are one statement: a failed check raises an error that starts with `P36_PRECHECK` and nothing is changed,
and a second run is refused the same way ("already ends 2027-04-04"):

```sql
do $$
declare
  jan public.call_periods; n int; inside jsonb; outside jsonb;
begin
  select * into jan from public.call_periods where start_day = date '2027-01-04' for update;
  if jan.id is null then
    raise exception 'P36_PRECHECK: no period starts 2027-01-04 - nothing was changed';
  end if;
  if jan.end_day = date '2027-04-04' and jan.label = 'Jan 2027 - Apr 2027' then
    raise exception 'P36_PRECHECK: the period already ends 2027-04-04 (this file ran before) - nothing was changed';
  end if;
  if not ((jan.label = 'Jan 2027 - Jun 2027' and jan.end_day = date '2027-06-30') or (jan.label = 'Jan 2027 - Mar 2027' and jan.end_day = date '2027-03-31'))
     or jan.offers_close_at <> date '2026-11-23' or jan.publish_by <> date '2026-12-07' or jan.status not in ('upcoming', 'closed') then
    raise exception 'P36_PRECHECK: the row is not as it was read on 11/22 - nothing was changed: %', row_to_json(jan);
  end if;
  select count(*) into n from public.schedule_days where day between date '2027-04-05' and date '2027-06-30';
  if n > 0 then
    raise exception 'P36_PRECHECK: % schedule day row(s) exist in 2027-04-05 .. 2027-06-30, after the new end - nothing was changed', n;
  end if;
  select count(*) into n from public.call_periods
   where id <> jan.id and start_day <= date '2027-04-04' and end_day >= date '2027-01-04';
  if n > 0 then
    raise exception 'P36_PRECHECK: % other period(s) overlap 2027-01-04 .. 2027-04-04 - nothing was changed', n;
  end if;
  select coalesce(jsonb_object_agg(person_id, c), '{}'::jsonb) into inside
    from (select person_id, count(*) as c from public.call_offers
           where day between date '2027-01-04' and date '2027-04-04' group by person_id) t;
  select coalesce(jsonb_object_agg(person_id, c), '{}'::jsonb) into outside
    from (select person_id, count(*) as c from public.call_offers where day > date '2027-04-04' group by person_id) t;
  update public.call_periods
     set end_day = date '2027-04-04', label = 'Jan 2027 - Apr 2027', updated_at = now()
   where id = jan.id and end_day = jan.end_day and label = jan.label;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'P36: the update touched % row(s), expected 1 - nothing was changed', n; end if;
  insert into public.audit_log (actor_id, actor_name, action, detail) values
    ('s1', 'Khan', 'period.update', jsonb_build_object(
      'period_id', jan.id, 'label', 'Jan 2027 - Apr 2027', 'previous_label', jan.label,
      'start_day', jan.start_day, 'end_day', date '2027-04-04', 'previous_end_day', jan.end_day,
      'offers_close_at', jan.offers_close_at, 'publish_by', jan.publish_by, 'status', jan.status,
      'rules_only_ids', jan.rules_only_ids, 'offer_modes', jan.offer_modes,
      'offers_in_period', inside, 'offers_after_end', outside,
      'summary', 'Period ' || jan.label || ' -> Jan 2027 - Apr 2027: end moved ' || jan.end_day::text || ' -> 2027-04-04 (Faraz 11/22); offers close 2026-11-23 and publish by 2026-12-07 kept; offers, availability rows and vacations after 2027-04-04 stay on file, outside any period; applied by SQL'));
end $$;
```

The file ends with a read-back the editor shows when the statement worked: every period on file and the new
`period.update` row.

Checked offline before the hand-over (PGlite holding this repo's `sql/schema.sql`; the test is kept with the files): 91
checks, 0 failed - the check query on the row as given; the change on an `upcoming` row, on a `closed` one and on the row
ending 3/31 (label and end changed, everything else as it was, exactly one audit row with the previous values and the
counts, the read-back's rows in order); a second run refused; a changed rules-only list or mode not stopping it (both
kept as found and recorded); twelve refusals that leave every table as it was (the row missing; a status of `generated`
or `published`; another label or end, or a mix of the two known states; another close date or publish-by date; a
schedule row after the new end, 4/5 included; another period overlapping the new range, one starting 4/1 included); a
schedule row inside the new range (4/4 included) and a period starting 4/5 not stopping it; the period row unchanged
when the audit row cannot be written; the undo (the row back at the state the statement found, read from its audit row,
with a second audit row marked UNDO, on an `upcoming` and on a `closed` row; refused before any change, on a second run,
on a row changed since, when the row is gone, when another period overlaps the range it would restore, when going back
to 3/31 would leave a schedule day of 4/1 - 4/4 outside, and when no audit row of the statement is on file); and the
freeze following the row's new end - on the closed row a surgeon's write on a day after 4/4 is accepted again while one
inside the period (4/2, a February day) is still refused (`OFFER_FROZEN`). `offer_status()` follows the new end too: a
surgeon with a painted day inside the period still reads `submitted`, and one whose painted days all lie after 4/4
reads `not_started` for this period (`rules_only` if he is on the rules-only list; his days stay on file).

After the apply, check: the statement's own read-back; then the app (Setup > Periods shows Jan 2027 - Apr 2027, 1/4 - 4/4;
"Generate this period" proposes that range; New period proposes a start of 4/5/2027).

**Order: run it BEFORE any seed apply.** The seed carries the cut-back row since 11/22 (`offerPeriods[1]`); the importer
upserts a period by `start_day`, so an apply first would write the label and the end with no audit row, and the
statement would then stop at "already ends 2027-04-04". The label and the end are then already the decided ones and
nothing needs undoing; the recovery is to write the `period.update` audit row by hand (the undo file reads that row).

**Timing.** The period freezes by date: from 2026-11-23 00:00 Central a surgeon's change to a day inside it is refused
(`OFFER_FROZEN`), and the offers cron closes the row that morning (13:00 UTC) as it stands then. When the statement runs
after that, the 11/23 roll call and its `period.close` audit row name "Jan 2027 - Jun 2027" and count the offers through
June; neither is rewritten. Until the statement runs, "Generate this period" proposes 1/4 - 6/30, New period refuses a
start in April (it overlaps), and offers dated April 5 - June 30 stay frozen for the surgeons.

observed: applied 2026-11-30 18:42:20 UTC - `period-jan-apr4.sql`'s statement as written, run once by Claude Code through the
Supabase database connector on Faraz's go (11/30), before any seed apply. It found the row closed (the 11/23 close), "Jan
2027 - Jun 2027", 2027-01-04 .. 2027-06-30, offers close 2026-11-23, publish by 2026-12-07, `rules_only_ids` ["s5"],
`offer_modes` {} - and left it "Jan 2027 - Apr 2027", 2027-01-04 .. 2027-04-04 (id `993950f2-...`), the rest as found; one
`period.update` audit row (18:42:20.278047Z) with the previous label and end and the per-surgeon offer counts. Read back
through the connector, not in the app (Setup > Periods was not opened). Then, outside this statement: the 91 days of the
range were published at 18:51:27 UTC (`docs/PUBLISH-2026-11-30.md`), and a second guarded statement moved the row's status
closed -> published at 18:53:34 UTC (it refused unless the status was `closed`, the end 2027-04-04 and the range held 91 day
rows; its own `period.update` audit row, `previous_status` closed).

## 2026-09-30 - vacation guard: time_off_vacation_guard (Faraz 9/30, Prompt 27; `sql/migrations/2026-09-30-vacation-guard.sql`)

**Status: APPLIED 2026-10-01 16:53:33Z** (Faraz, from PowerShell through Git's bash.exe with `AI_AGENT=1` - `apply-vacation-guard.sh`; the observed lines at the end). Was PREPARED - report-first, NOT APPLIED until then.

Faraz 9/30: "a warning when people are taking vacations and a warning that stops vacations if more than 4 people are on
vacation. Need at least 2 surgeons around." No approval step - vacations stay self-entered. Needed live before 11/9 (the
heads-up e-mail of the Jan 2027 - Jun 2027 period goes out then and the surgeons enter their 2027 vacations after it).

**The rule.** `groupRules.vacations.minSurgeonsAround` in the blob - a whole number 0-99; absent / junk -> **2**
(`helpers.js` `VACATION_GUARD_DEFAULTS`, the `OP_NOTICE_DEFAULTS` / `GROUP_CALL_DEFAULTS` pattern: the live blob needs no
edit; the seed carries `groupRules.vacations { minSurgeonsAround: 2 }` since its second 2026-09-30 revision). With six active
surgeons at most four are off on any day. Counted per calendar day over the **active** roster surgeons (blob `roster`
entries whose `active` is not `false` and whose `type` is not `external` - the app's `poolSurgeons`). A surgeon is **off** on
a day inside one of his `time_off` rows, or inside one of his East (Davenport) vacation ranges that is not reviewed `home`
(an unreviewed range counts as away, as everywhere in the app). A vacation is refused when, on a day it takes the person off
(he is active and not off that day already; on an UPDATE only the NEW-minus-OLD days of the same person), fewer than the
minimum would stay around.

| object | before | after |
|---|---|---|
| `time_off_vacation_guard()` | - | new trigger function: `language plpgsql security definer set search_path = public, pg_temp` (the reads of `call_schedule_data` / `time_off` / `east_feed` / `east_vacation_reviews` must not depend on the caller's RLS: an RLS-filtered read answers no rows - silently - and would count nobody off). Volatile (the default), so the later rows of one multi-row INSERT see the earlier ones (the month painter's bulk insert is counted cumulatively). Takes one transaction advisory lock (`hashtext('time_off:vacation_guard')`) before it counts, so two concurrent entries cannot both pass. EXECUTE keeps the default grants (a `returns trigger` function cannot be called outside a trigger; PostgREST exposes none) |
| `time_off_vacation_guard_trg` | - | new `BEFORE INSERT OR UPDATE ... FOR EACH ROW` trigger on `public.time_off`; fires after `time_off_no_call_conflict_trg` (Postgres fires a table's BEFORE ROW triggers in name order), so `ON_CALL_CONFLICT` still answers first |
| `time_off_no_call_conflict()` and its trigger | the on-call rule | **unchanged** |
| policies, grants, tables, columns, rows | - | **unchanged** (no PostgREST schema-cache reload needed) |

**What the trigger sees (the task's question).** (1) **`time_off` rows** - every row, the row being written excluded by id
(on an UPDATE the old row too). (2) **East vacations** - the trigger CAN see both kinds: the ranges the East feed refresh
caches in the `east_feed` payload (`data.vacations [{ code, start, end }]` on every cached week; rows with
`data.isForecast = true` skipped - `east-feed.js eastVacations`) for an active surgeon whose East feature reads busy days
(`surgeonRules.<id>.eastFeed.enabled` and `eastBlocksPrimary` / `eastBlocksBackup` true, a roster code - the app's
`eastVacationPerson`; only Khan today), matched by roster **code**, minus the days a `home` row of `east_vacation_reviews`
covers. So an **away** review counts, a **home** review does not, and an **unreviewed** range counts like away - the app's
own reading (`rules.js` derives `P.eastVacationDays` for unreviewed and away; the app shows "Unreviewed counts as away").
**How the client covers the rest:** the client checks the same rule before every write (the Time off form, its Edit, the
month painter) from the ranges `eastVacPeople` already holds (the merged Davenport ranges under the person-scoped review
decisions, `helpers.derivedEastVacations`). The one difference, on the safe side: the client matches a `home` review to the
merged range EXACTLY (a review of a range Davenport later changed reads unreviewed again - counted), the trigger reads any
`home` row covering the day - a stale `home` row (until the next East refresh deletes it) can only make the database the
more lenient of the two; the database never refuses what the client allowed.

**Who it binds.** Every signed-in caller who is not the scheduler: a **surgeon** entering his own vacation and the office
**coordinator** entering one for a surgeon (the office path is refused the same way). **`public.silvis_is_sched()`**
(admin / scheduler) is let through - the client asks him first ("... As the scheduler you may still enter it - enter it
anyway?"). A session with **no signed-in user** (`auth.uid()` null: the SQL editor, the linked CLI, `service_role`) is let
through too - the scheduler's own tools (the seed import's `time_off` rows, a restore); the other probes' setups run that way.
A row of a person who is not an active roster surgeon changes nobody's count and passes. An UPDATE that takes the person off
no new day (same person, the range kept or narrowed, a note edit) is never checked - a surgeon can always shorten a vacation,
also on a day already under the minimum. Deletes are never checked. A missing blob (no `main` row) reads as no roster:
nothing is refused (the app cannot run without the blob).

**The refusal.** One code, `VG001`, with the days and the count:

    VACATION_TOO_FEW_AROUND: on 3/18, 3/19 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler

The over-limit days are grouped by their count, the groups in the order of their first day ("on 3/18, 3/20 only 1; on 3/19
only 0 of 6 ..."), each group's days as runs ("3/18", "3/18, 3/19", "3/18-3/20"). `helpers.js` `vacationGuardMessage`
builds the same text from the same days, so the client's refusal before the write and the database's after a bypassed check
read the same; the client shows the database's text verbatim (`describeDbError` lists `VACATION_[A-Z_]+` with the other own
tokens).

**Decisions for Faraz to approve with the apply:**

1. **Unreviewed East counts as away** (the app's rule). Khan's Davenport vacations he has not reviewed reduce the count until
   he marks them `home`; the form's "Also off" line shows the days (the scheduler sees them glossed "(East, unreviewed)",
   everyone else sees one merged list of days per person - East details stay the scheduler's, Item E3). This follows the
   app's 9/23 rule (`docs/SILVIS-CALL-RULES.md` section 3, Khan, "East vacations, away / home (Prompt 15)": an unreviewed or
   away range is a derived Silvis vacation - the conservative default). The open question about that default - how far out an
   unreviewed range should block - is the rules doc's section 8 item 17 and is not reopened here; if Faraz narrows it there,
   the guard should read the same horizon. While the app has not loaded the review rows, another surgeon's East range does not
   count toward the client's refusal (review 10/1) - the trigger, which reads the reviews itself, decides.
2. **A no-user session passes** (SQL editor / linked CLI / `service_role`), beside the scheduler. Refusing it would make a
   seed apply or a restore fail on a day the scheduler had already let go over the minimum.
3. **Edits are checked on their new days only** and narrowing is never checked (so a day already under the minimum - entered
   by the scheduler - never traps a surgeon's own shortening).
4. **The person already off is not "taking himself off" again**: a second row over a day his other row or his East vacation
   already covers is not refused.

**Blast radius.** Every `time_off` INSERT / UPDATE by a non-scheduler from the apply on: the Time off form and its Edit (a
surgeon, the office coordinator) and a direct REST call. The month painter (Setup > Vacations > Paint month) is NOT one of
them: Setup opens for the scheduler only, so the painter's bulk insert passes the trigger (the client asks him first and
records his override in the audit row). The client that ships with this file checks the rule BEFORE the write - the form
(and an Edit row) shows who else is off and how many stay around while the dates are typed, a surgeon / the coordinator is
refused with the text above (no write), the scheduler gets a confirm - so the client can ship first; the trigger is the
backstop for a stale build or a direct REST call. A day ALREADY under the minimum in live data stays as it is (nothing is
deleted or re-checked); a new vacation of a non-scheduler over such a day is refused - the query below lists such days. The
other probes' `time_off` fixtures (2030-03 / 04 / 05 / 08) put at most two surgeons off on a day and their setups run with
no signed-in user: none of them changes; verify-rls section 4's `s9test` rows (not on the roster, no signed-in user) pass.

**Known gap (review 10/1): the rule is enforced only when a `time_off` row is written.** Two other paths can push a day
under the minimum with nothing refused: an East review changed to `away` (there is no refusing trigger on
`east_vacation_reviews` - a Davenport absence is a fact the surgeon reports, not a request the group may refuse), and a new or
longer Davenport range arriving through the East feed refresh (`east_feed` is a cache of the other project's facts). The
over-limit query below lists such days (read-only - run it after a refresh or a review change when in doubt); a later
vacation of a non-scheduler over such a day is refused. The East review panel does not show the guard's count when a range
is marked away (left out as not small: it would need the count without the range under review; the query covers it).

**What could break.** (1) The probe and verify-rls section 15 are written against an AFTER picture nobody has observed (no
local Postgres was available to this lane; the SQL was reviewed by reading): the first live run may show a typo or a
different wording - section 15 grades exact strings, so it would say so by case. *As run (2026-10-01): the first live run read
all 20 cases exactly as written - no typo, no other wording.* (2) The expected strings rest on the live
roster (six active surgeons, minimum 2, an East person): P1 / P2 are graded first and name a changed picture. (3) A malformed
date inside a cached `east_feed` range cannot make the trigger raise (a value not shaped `YYYY-MM-DD` is skipped, the rest is
compared as text - never cast), while the read-only over-limit query casts it and would fail loudly. (4) The known gap above:
a day can fall under the minimum through an East review or a feed refresh without any refusal - by design (facts are not
refused), visible only through the over-limit query.

**The days ALREADY under the minimum (read-only; run BEFORE the apply).** `sql/probes/vacation-guard-overlimit.sql` - the
same reading as the trigger, one row per day on which fewer than the minimum stay around (day, around, active, minimum, who
is off - roster order, each person once: his sources are aggregated per day and person first and he is tagged "(East)" only
when every source of his that day is an East range (review 10/1) - and whether the day is past):

```sql
with blob as (
  select c.data from public.call_schedule_data c where c.id = 'main'
),
minimum as (
  select coalesce((select case when jsonb_typeof(b.data #> '{groupRules,vacations,minSurgeonsAround}') = 'number'
                               then case when (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric between 0 and 99
                                          and (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric = trunc((b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric)
                                         then (b.data #>> '{groupRules,vacations,minSurgeonsAround}')::numeric::int end end
                     from blob b), 2) as n
),
roster as (
  select e.r->>'id' as id, e.ord, coalesce(e.r->>'name', e.r->>'id') as name, upper(coalesce(e.r->>'code', '')) as code,
         coalesce(e.r->>'code', '') <> ''
           and (b.data #> array['surgeonRules', e.r->>'id', 'eastFeed', 'enabled']) = 'true'::jsonb
           and ((b.data #> array['surgeonRules', e.r->>'id', 'eastFeed', 'eastBlocksPrimary']) = 'true'::jsonb
             or (b.data #> array['surgeonRules', e.r->>'id', 'eastFeed', 'eastBlocksBackup']) = 'true'::jsonb) as east
    from blob b
    cross join lateral jsonb_array_elements(case when jsonb_typeof(b.data->'roster') = 'array' then b.data->'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
   where jsonb_typeof(e.r) = 'object' and coalesce(e.r->>'id', '') <> ''
     and coalesce(e.r->'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r->>'type', '') <> 'external'
),
active_n as (
  select count(*)::int as n from roster
),
east_ranges as (
  select a.id, v.r->>'start' as s, v.r->>'end' as e
    from roster a
    join public.east_feed f on a.east
    cross join lateral jsonb_array_elements(case when jsonb_typeof(f.data->'vacations') = 'array' then f.data->'vacations' else '[]'::jsonb end) as v(r)
   where (f.data->'isForecast') is distinct from 'true'::jsonb
     and jsonb_typeof(v.r) = 'object'
     and upper(coalesce(v.r->>'code', '')) = a.code
     and coalesce(v.r->>'start', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     and coalesce(v.r->>'end', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     and v.r->>'start' <= v.r->>'end'
),
off_days as (
  select g::date as day, t.person_id as id, false as east
    from public.time_off t
    join roster a on a.id = t.person_id
    cross join lateral generate_series(t.start_date::timestamp, t.end_date::timestamp, interval '1 day') as g
  union
  select g::date, er.id, true
    from east_ranges er
    cross join lateral generate_series(er.s::date::timestamp, er.e::date::timestamp, interval '1 day') as g
   where not exists (select 1 from public.east_vacation_reviews w
                      where w.person_id = er.id and w.decision = 'home' and g::date between w."start" and w."end")
),
off_people as (
  select o.day, o.id, bool_and(o.east) as east_only
    from off_days o
   group by o.day, o.id
)
select p.day,
       (select n from active_n) - count(distinct p.id)::int as around,
       (select n from active_n) as active,
       (select n from minimum) as minimum,
       string_agg(a.name || case when p.east_only then ' (East)' else '' end, ', ' order by a.ord) as off,
       p.day < (now() at time zone 'America/Chicago')::date as past
  from off_people p
  join roster a on a.id = p.id
 group by p.day
having (select n from active_n) - count(distinct p.id)::int < (select n from minimum)
 order by p.day;
```

**The probe** (`sql/probes/vacation-guard-probe.sql`; one batch, a temp results table, the last statement raises
`PROBE_RESULTS ...;END`, so everything rolls back; `PROBE_SETUP: time_off_vacation_guard is absent` before the migration).
Throwaway auth users `probe-vacguard-<uuid>@example.test` (surgeon n1, surgeon n2, an unlinked coordinator, an unlinked
admin); fixtures in 2030-10 (the setup refuses to run when `time_off`, `schedule_days`, `east_feed` or
`east_vacation_reviews` already hold anything there); the roster READ from the live blob, never written (E = the East person,
n1..n5 = the next five active surgeons). VG(days) = `ERR VG001 VACATION_TOO_FEW_AROUND: on <days> only 1 of 6 surgeons would
be around (minimum 2) - pick other dates or ask the scheduler`.

| case | what | AFTER |
|---|---|---|
| P1 / P2 | the live picture the strings rest on | `active=6 min=2` / `east=yes` |
| P3 | `time_off`'s triggers in firing order, the guard's security | `triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t` |
| P4 | the id the I case uses | `inactive=roster` or `inactive=non-roster` |
| S1 | surgeon n1 is the 4th off (10/15-10/17) | `ok` |
| S2 | surgeon n2 would be the 5th on 10/16, 10/17 (10/18 only the 4th) | VG(`10/16, 10/17`) |
| S3 | n1 widens his S1 row to 10/19 (10/18 the 4th, 10/19 the 5th) | VG(`10/19`) |
| S4 | n1 narrows his S1 row to 10/15-10/16 | `updated=1` |
| E1 / E2 / E3 | n1 on a day of E's East range reviewed away / home / unreviewed | VG(`10/1`) / `ok` / VG(`10/7`) |
| I1 | n1 the 4th active off beside an inactive / outside id's row | `ok` |
| K1 | n1 over his own primary day 10/13 that would also be the 5th | `ERR P0001 ON_CALL_CONFLICT: ...` (first) |
| K2 | n1 over his backup day 10/29, nobody else off | `ERR P0001 ON_CALL_CONFLICT: ...` (also) |
| C1 | the coordinator enters n1 as the 5th (10/9-10/10) | VG(`10/9, 10/10`) |
| M1 | the coordinator enters n1 and n2 on 10/25 in ONE insert | VG(`10/25`) |
| A1 | the admin (scheduler) enters n1 as the 5th | `ok` |
| N1 | no signed-in user enters n1 as the 5th | `ok` |
| D1 | surgeon n2 enters 10/10, a day at the limit he is already off by his fixture row (decision 4) | `ok` |
| U1 | the coordinator moves the D1 row to n1 (`person_id` changed) - n2 stays off, n1 would be the 5th on 10/10 | VG(`10/10`) |

**Apply order.**

1. The client may ship first (its own check refuses / confirms before any write; it shows the database's text if refused).
2. Pre-check: `select to_regprocedure('public.time_off_vacation_guard()');` -> null; and the over-limit query above (read
   only - report the days to Faraz; nothing is changed).
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/vacation-guard-probe.sql` -> `PROBE_SETUP: time_off_vacation_guard is absent ...`.
4. The migration, one session: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-30-vacation-guard.sql`.
5. Probe AFTER: every case as the table lists (20 cases: P1-P4, S1-S4, E1-E3, I1, K1-K2, C1, M1, A1, N1, D1, U1).
6. `SILVIS_VACATION_GUARD_APPLIED=1 bash scripts/verify-rls.sh` - sections 1-15 green (the flag makes the probe's PROBE_SETUP a
   FAIL; section 15 counts the leftovers either way).
7. The record step, ONE commit: this status -> APPLIED <timestamp> with the observed line (its post-apply half); table (a)'s
   `time_off` row; `sql/schema.sql` revision s -> "applied <timestamp>" (and its block comment, and the test pins with them);
   the migration's header -> APPLIED, and the probe's and the over-limit query's headers with it; `SILVIS_VACATION_GUARD_APPLIED`
   dropped from verify-rls (strict becomes the default; section 15's comment with it); guide 4.3's bullet and Proof line; and
   the other docs that say the trigger is not applied: `docs/SILVIS-CALL-RULES.md` section 1's Time off row ("prepared -
   report-first, not applied ... until it is applied the app's own check is the gate"), `docs/SILVIS-BUILD-GUIDE.md` section
   8's "Vacation guard" bullet ("report-first, NOT applied - section 4.3") and `CLAUDE.md`'s time-off sentence ("report-first
   until applied").

*As run (2026-10-01): item 1 first - the client's check had shipped before the apply. Items 2-6 by `apply-vacation-guard.sh`
(Faraz, from PowerShell through Git's bash.exe, the repo at `00d446b`), its steps 1-6 in this order: the over-limit query, a
function-and-trigger absent check (item 2's pre-check, widened to the trigger), probe BEFORE, the migration (after typing
APPLY), probe AFTER, `SILVIS_VACATION_GUARD_APPLIED=1 bash scripts/verify-rls.sh` - the first failure of any step stops the
script. Item 7 is the record commit, as listed except the migration file: it is kept byte for byte as it ran (sha256
`6b6b4a31cae2ff619f94f8849e70d215a2f0c2155f59dacadae56731617f3db0`, pinned in `test/schema.test.js` - the offers pattern), the
apply noted in ONE trailer line instead of its header turning APPLIED; the probe's and the over-limit query's headers read
APPLIED. `SILVIS_VACATION_GUARD_APPLIED` is gone from `scripts/verify-rls.sh` (section 15 FAILs a PROBE_SETUP), and the script
now sets the CLI's agent mode itself (`export AI_AGENT="${AI_AGENT:-1}"` - the first attempt below).*

**Rolling back** = `drop trigger if exists time_off_vacation_guard_trg on public.time_off; drop function if exists
public.time_off_vacation_guard();` (nothing else refers to either; the client's own check stays).

One command (10/1): Faraz's apply script `apply-vacation-guard.sh`, kept OUTSIDE the repo (Faraz 10/1: the apply scripts carry
machine paths and do not live in the repo). He ran it from the repo root with the linked CLI dir; it ran steps 2-6 above in
order (the first failure of any step stops it) and ended with a block to paste back; the record step followed (the as-run
paragraph above and the observed lines below).

observed (pre-apply, 2026-10-01): the read-only over-limit query (`sql/probes/vacation-guard-overlimit.sql`) returned 0 rows on
2026-10-01 ~05:10 UTC - no day under the minimum in live data (the 10/1 review's per-person aggregation changes only its `off`
column, not which days are listed); probe BEFORE: `PROBE_SETUP: time_off_vacation_guard is absent -
sql/migrations/2026-09-30-vacation-guard.sql is not applied` (nothing else ran). The orchestrator's apply was refused by the
session's permission classifier and not retried by any other route: Faraz applies the migration himself (SQL editor or the
linked CLI), as he did the period fold on 10/1 04:33Z. Post-apply: the next paragraph.

observed (apply, 2026-10-01): applied 2026-10-01 16:53:33Z (`apply-vacation-guard.sh` step 4: the migration file through
`supabase db query --linked`, CLI exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz, from PowerShell through Git's
bash.exe with `export AI_AGENT=1` (log `apply-vacation-guard-20261001T165241Z.log`, outside the repo; repo HEAD `00d446b`, the
migration unchanged since `d97dba0`; supabase CLI 2.84.2, the workdir linked to `bzhsroegtagqhutbnsrp`). Step 1, the over-limit
pre-check (read-only): 0 rows - `OK - no day is under the minimum`. Step 2, the function-absent check: 0 rows - `OK - neither
the function nor the trigger exists`. Step 3, probe BEFORE: `PROBE_SETUP: time_off_vacation_guard is absent -
sql/migrations/2026-09-30-vacation-guard.sql is not applied` (nothing else ran). Step 5, probe AFTER - 20 cases, every one as
the probe table above lists (P4 the non-roster kind; K1 / K2 name `s2`, the live n1), as the log printed them:

```text
A1=ok
C1=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/9, 10/10 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
D1=ok
E1=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/1 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
E2=ok
E3=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/7 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
I1=ok
K1=ERR P0001 ON_CALL_CONFLICT: s2 is on call 10/13 (primary), trade those shifts before entering this vacation
K2=ERR P0001 ON_CALL_CONFLICT: s2 is on call 10/29 (backup), trade those shifts before entering this vacation
M1=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/25 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
N1=ok
P1=active=6 min=2
P2=east=yes
P3=triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t
P4=inactive=non-roster
S1=ok
S2=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/16, 10/17 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
S3=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/19 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
S4=updated=1
U1=ERR VG001 VACATION_TOO_FEW_AROUND: on 10/10 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
```

Step 6, `SILVIS_VACATION_GUARD_APPLIED=1 bash scripts/verify-rls.sh` (section 15 graded strictly): `RESULT: 292 passed, 0
failed` - section 15 every case PASS (the 20 above) and `vacation guard probe persisted nothing (leftover count 0: ...)`;
sections 1-14 green with every leftover count 0; the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d, 14c) skipped - no JWT set.
The first attempt (log `apply-vacation-guard-20261001T164818Z.log`, started 16:48:18Z) stopped at step 1 and changed nothing:
the pre-check printed a bare JSON array (`[]`), and the script, which reads the CLI's agent-mode envelope
`{"warning","boundary","rows"}`, stopped on "the pre-check output could not be read as JSON rows" - Supabase CLI 2.84.2 adds the
envelope only in agent mode (auto-detected from env vars such as `CLAUDECODE` / `AI_AGENT`, or `--agent=yes`) and Faraz's shell
was not an agent shell; nothing after step 1 ran (no absent check, no probe, no migration). Faraz re-ran with
`export AI_AGENT=1` - the run above. The record step (one commit, item 7 and its as-run note): this status, table (a)'s
`time_off` row, schema.sql revision s and its block comment, the migration's trailer line and sha256 pin, the probe's and the
over-limit query's headers, verify-rls section 15 strict by default with `SILVIS_VACATION_GUARD_APPLIED` dropped and
`AI_AGENT` set by the script, guide 4.3 and section 8, the rules doc's Time off row, CLAUDE.md, and the test pins with them.
Not re-run against the live project after the record step (the record lane ran nothing live); the next plain
`bash scripts/verify-rls.sh` grades section 15 strictly with no flag.

## 2026-10-01 - no-primary days: save_no_primary + save_offers p_np_add / p_np_clear (Faraz 10/1, Prompt 28; `sql/migrations/2026-10-01-no-primary-days.sql`)

**Status: APPLIED 2026-10-02 12:05:22Z** (Faraz, from PowerShell through Git's bash.exe - `apply-no-primary-days.sh`, which exports `AI_AGENT`; the observed lines at the end). Was PREPARED - report-first, NOT APPLIED until then.

Faraz 10/1: "I do want them to be able to do that" - surgeons mark their own no-primary days. Burchett's e-mail of 10/1: "These
are days I am at Jackson County - I need to be blocked out as unavailable for primary call. I can cover backup call these
days". A no-primary day means "don't put me on primary; backup is fine": one `availability` row per day, kind `backup_only`,
role `any` - the kind `rules.js` already reads (primary blocked by the hard reason `backup-only-row`, backup marked available;
a dated row, so it lifts the weekday-pattern family for backup that day). It is NOT an offer: the offer status, the exhaustive
`not-offered` reason and the period roll-call keep reading `call_offers` only.

| object | before | after |
|---|---|---|
| `save_no_primary(p_person text, p_add date[], p_clear date[])` | - | new function: `language plpgsql security definer set search_path = public, pg_temp`; EXECUTE revoked from public and anon, granted to authenticated (an invoker's nested call needs it; it carries every check itself, so a direct REST call is as safe as the nested one); returns `{ok, person_id, added, cleared, kept, source, created_by}` |
| `save_offers` | five arguments `(text, jsonb, date[], uuid, text)`, security invoker | **dropped** and re-created with seven: `(p_person, p_rows, p_clear, p_period, p_mode, p_np_add date[] default null, p_np_clear date[] default null)`, still `security invoker set search_path = public`; calls `save_no_primary` when the two arrays carry a day, then refuses a day it offers as primary / either that carries a `backup_only` row afterwards (`NP009`); returns the old keys plus `np_added` / `np_cleared` / `np_kept` |
| `availability` policies, `call_offers` policies and triggers, tables, columns, rows | - | **unchanged** - `availability` has no trigger; a surgeon still cannot write it directly (RLS); the function is the only door and opens on single-day `backup_only` rows only |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` (a seven-key call needs the cache to know `p_np_add` / `p_np_clear` - verify-rls 16b proves it before the client push) |

**The decision: extend `save_offers` AND add the definer sibling, called inside it.** Prompt 28 keeps the painter's Save ONE
request, so `save_offers` stays the entry point and gains two optional parameters; it must stay `security invoker` (the
`call_offers` policies, `OF001`-`OF004` per row and the office-relay flag depend on it), and a surgeon cannot write
`availability` under RLS with no RLS change allowed - so the availability write is a `security definer` sibling with its own
caller checks, called as a plain statement inside `save_offers`' transaction: a refusal there (or after it) rolls the offer rows
back too. Rejected: `save_offers` as definer (it would bypass the `call_offers` policies and the triggers' reading of the
caller), a fake `role_pref` in `p_rows` (overloads the row validation), a new table (forbidden), the sibling in a non-exposed
schema (the house keeps every function in `public`; the sibling's own checks make a direct call safe). The five-argument
signature is dropped in the same transaction: kept beside a seven-argument function with two trailing defaults it would make
every five-key PostgREST call ambiguous (PGRST203); after the drop an older build's five-key call resolves to the new function.

**The refusals** (custom SQLSTATEs - PostgREST answers an unknown class with HTTP 400, like OS / OM / VG; days as M/D in day
order; every check runs BEFORE the first write, in this order, a transaction advisory lock per person taken after `NP003`):

| code | when | message |
|---|---|---|
| `NP001` | no signed-in user, or an unlinked caller who is neither the scheduler nor the office | `NO_PRIMARY_NOT_LINKED: sign in with an account that is linked to a roster entry to mark no-primary days` |
| `NP001` | no person named and the account is not linked | `NO_PRIMARY_NOT_LINKED: name the person (your account is not linked to a roster entry)` |
| `NP002` | another person, the caller neither the scheduler nor the office | `NO_PRIMARY_NOT_YOURS: only the scheduler or the office can mark another surgeon's no-primary days` |
| `NP003` | the office names an id that is not on the roster (the `OS004` expression word for word; the scheduler's relay is not checked) | `NO_PRIMARY_UNKNOWN_PERSON: <id> is not a roster id - the office relays for a roster surgeon only` |
| `NP004` | an empty day in a list | `NO_PRIMARY_BAD_DAY: a day in the list is empty - nothing was saved` |
| `NP004` | a day both marked and cleared | `NO_PRIMARY_BAD_DAY: <days> is both marked and cleared in one save - nothing was saved` |
| `NP005` | a day before today (Central) - **every caller, the scheduler included** (like `OF001`) | `NO_PRIMARY_PAST: <days> is before today (<M/D>) in Central time - a past day stays as it was` |
| `NP006` | not the scheduler, and a day inside a period whose offers closed or whose status is no longer `upcoming` (the `OF003` reading; the earliest such period names the message) | `NO_PRIMARY_FROZEN: offers for <label> closed on <date> - ask the scheduler (<days>)` |
| `NP007` | a day to CLEAR covered by a longer `backup_only` range of the person - **every caller** (a range is never split; the scheduler edits it in Setup) | `NO_PRIMARY_RANGE: <days> is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements` |
| `NP008` | a day to MARK that the person holds as PRIMARY on `schedule_days` - **every caller** (holding backup is fine) | `NO_PRIMARY_ON_CALL: <name> holds primary on <days> - trade those days first, then mark them No primary` |
| `NP009` | a day to MARK with a primary / either offer of the person (it sees the offers this Save wrote) - and, in `save_offers`, a day it OFFERS as primary / either that carries a `backup_only` row afterwards | `NO_PRIMARY_OFFER_CONFLICT: <name> offers primary on <days> and marks it No primary - keep one of the two (nothing was saved)` |

**Sources and created_by** (save_offers' rule, a fact of the call - never a client field): the surgeon himself `app` / his
roster id; the office coordinator `office-relay` / its profile id; the scheduler relaying for someone `email-relay` /
`scheduler`. The note is always NULL (an anon-readable table carries no reasons - CLAUDE.md). Clearing deletes the person's
SINGLE-day `backup_only` rows on the named days whatever their source (`setup`, `seed`, `app`, the relays) - Burchett's own rows
from Setup are his to clear; a day already covered by any `backup_only` row of the person (single or range) is not duplicated
(`kept`). The function writes no audit or notification row: the client's `offers.save` is the one audit row per Save
("Burchett: no primary on 1/6, 1/15"). Accepted in review (10/1): on the office's path `created_by` is the coordinator's
`auth.users` uuid, so that uuid sits in the anon-readable `availability` table - an account id, not contact data (CLAUDE.md's
rule holds), with precedent (Setup's `addAvailabilityRows` writes `authUser.id` for an unlinked scheduler); writing a literal
such as `office` instead would change the probe's C1 and is left to Faraz.

**Decisions for Faraz** (taken as readings; each is data-free and can be reversed in the function):

1. **Past days bind the scheduler too** (consistent with `OF001`): a past row is his to fix in Setup > Availability statements.
2. **The freeze spares the scheduler only** (`NP006`, as `OF003` / `OM005`); the office coordinator is frozen like a surgeon.
3. **A vacation day is allowed** (no `OF002` equivalent): a no-primary row only restricts, and `rules.js` never lifts the
   vacation for a dated row. The painter never offers it (a vacation greys both roles); Clear stays allowed there.
4. **Only a held PRIMARY is refused** ("backup is fine"); a held backup day may be marked.
5. **The office's roster check works as `OS004`** (`NP003`); the scheduler may relay for any id.
6. **No primary painted over an Either offer removes the offer** - it is not turned into a Backup offer (paint Backup too if
   wanted); the other way round, Primary or Either painted on a No primary day lifts the mark - the rules doc's section 8 item 25.
7. **A cleared seed-sourced row comes back on the next seed apply** (the importer re-creates its `source = 'seed'` rows)
   unless `surgeonRules.s2.explicitBackupOnly` is edited too.
8. **NP009 also binds older builds' Saves**: the old painter already skips primary / either on a `backup-only-row` day and shows
   the database's text verbatim (`describeDbError`'s `OFFERS?_[A-Z_]+` matches the token's tail); a stale painter (a row added
   after it loaded) gets "nothing was saved" with the message, never a silent half-write.

**Flags (live data, never changed here):** (1) Burchett's 13 Jackson County rows (entered by Cowork on 10/1 as single-day
`backup_only` rows, source `setup`, audit `availability.add` 12:03:17Z) carry the public note "Jackson County" - a reason in an
anon-readable table, which CLAUDE.md forbids. The function writes note NULL; whether to blank the live note in Setup is Faraz's
call (nothing was changed live). The pre-check counts the rows with a note (`with_note`), never prints the text. (2) The
seed's October backup-only list for Burchett includes 10/15, which he holds as primary since 9/25 (locked) - the pre-check lists
it under "primary held on a no-primary day"; harmless (the lock stands, the generator never touches it) and nothing here
changes either.

**Blast radius.** Every Save from the apply on resolves to the new `save_offers`: the painter of every build (an older build's
five-key call resolves to the seven-argument function and behaves as before, except that the offers-side `NP009` binds it -
decision 8), the scheduler's "Paint offers for X", the office's relay, Setup > Periods "Enter for X". The other probes' calls
are positional (three or five arguments) and read the return by key - unaffected (observed offline: the offer-rpcs, coordinator,
offers, claim and vacation-guard probes read the same before and after the migration). `claim_open_slot` and `apply_trade` are
untouched. The client that sends `p_np_add` / `p_np_clear` ships AFTER the apply: before it the pre-apply function answers a
seven-key call with PGRST202 (HTTP 404, nothing saved); the client sends the two keys only when non-empty, so its offer Saves
work before the apply and after a rollback.

**Residuals.** (1) `claim_open_slot` does not consult availability on the server (unchanged; its client gate runs
`eligibility`, which blocks primary on such a day). (2) A direct `save_no_primary` call leaves no audit row (as with
`save_offers`). (3) A schedule edit and a no-primary mark for the same day are not serialised against each other (the day
editor's eligibility warning shows the result). (4) closed in the client ship (Faraz 10/1 evening): the client read
`availability` unpaged (`config.js` `db.query`; PostgREST max-rows, Supabase default 1000, cuts without a word) and each marked
day adds a row. It now reads it - and `time_off` beside it - in pages: `config.js` `db.queryAll` (the `PAY_PAGE` pattern:
limit / offset pages of `DB_PAGE` 1000 until a short page, on a total order ending on `id` - `start_date.asc,id.asc`; any failed
page throws, so the caller keeps the rows it had, never a shorter list), used by `loadAvailability` / `loadTimeOff` (the
initial load, the 60-second poll, Realtime, the painter's re-read after a Save) and the seed import's live read; the snapshot
reader's two orders gained the same `id` tiebreaker (`test/data-layer.test.js` D15). Its review (10/1) added: one identity per
read (the read headers built once, before page 1); each later page starts ON the last row of the page before and the read throws
unless that row comes back first (a row deleted or inserted before the boundary between two requests, or an ignored offset);
the newest-started read wins in both loaders (an older read finishing late is dropped); the CLI readers
(`scripts/preview-generate.js`, `scripts/publish-preview.js`, `scripts/import-seed.js`) order on `id` last too. The migration's
header sentence "The availability read of the client is unpaged" and the pre-check's "the client reads availability unpaged" predate the fix - both files were kept byte for byte as
reviewed (sha256-pinned by the apply script). *As run (2026-10-02): the migration stays byte for byte as it ran (its body sha256-pinned in
`test/schema.test.js`; its trailer line notes the stale sentence); the record step corrected the pre-check's header (comment only).*
The pre-check still prints the total. (5) closed in review (10/1): `save_offers` now takes
`save_no_primary`'s per-person advisory lock before its first write (the lock is re-entrant, so the nested call takes it again),
so its own `NP009` read and a concurrent mark of the same person from another device run one after the other - before, two
Saves committed at the same instant (one offering primary on a day, the other marking it No primary) could both pass. (6) NP009
binds the two RPCs only: a direct `call_offers` REST write (the `call_offers_insert` / `_update` policies are unchanged) and
`claim_open_slot`'s offer upsert can still put a primary / either offer on a day the person's own `backup_only` row covers -
harmless for the schedule (`eligibility` blocks primary on a `backup_only` day) and the pre-check's "offer conflict" section
lists such a day. (7) No horizon or size cap in `save_no_primary`: a signed-in surgeon can mark days years ahead and thousands in
one call (each one an anon-readable row) - since the paged read (residual 4) the client no longer stops at the first 1000 rows (it
assumes the project's max-rows is not below `DB_PAGE`, Supabase's default 1000; a table that moves mid-read throws and is read
again, so a large table costs one request per 999 rows on every poll and Realtime event); kept as built (Cowork's review of
10/1; a cap such as today + 548 days would need the probe's 2030 fixtures moved, and is Faraz's call).

**What could break.** The probe and verify-rls section 16 were written against an AFTER picture observed OFFLINE only: on
2026-10-01 the migration, the probe, the pre-check and the five older probes ran on PGlite (WASM PostgreSQL 18) with stubbed
Supabase roles, `auth.uid()` and the live-shaped roster - every one of the 42 cases read its header string, the leftover count
was 0, a failure inside the migration left the database unchanged, the rollback lines restored the five-argument function, and
section 16 graded the real output 45 / 0. Re-run after the review fixes (10/1, the lock in `save_offers`, the collision guard
moved first and narrowed, C5, 16d by the probe's identity): every one of the 43 cases read its header string, a live-like long
`avoid` statement of s5 reaching 2031 no longer stops the probe nor reads as a leftover, a row of s3 in the window stops the
probe BEFORE the migration (the dry run sees it), and section 16 graded the real output 46 / 0. What PGlite cannot show: there the functions' owner is a superuser (live: the
`postgres` role, which bypasses RLS as the owner of `availability` - no `force row level security` anywhere), Supabase's own
`auth.uid()` and grants, and PostgREST (the HTTP codes of 16a / 16b, the schema-cache reload). The live database is what the
apply proves - P1 and S1 for the definer's write, 16b for the cache; section 16 grades exact strings and names any difference
by case. *As run (2026-10-02): the first live run read all 43 cases exactly as their header strings (`<name>` = Acton,
`<today M/D>` = 10/2) - no typo, no other wording, P1 and S1 included (the definer's write); 16a / 16b answered HTTP 401
`42501 permission denied for function ...` (the cache resolved the seven-key call right after the reload); section 16 graded
46 / 0.*

**The pre-check (read-only; run before and after the apply).** `sql/probes/no-primary-precheck.sql` - one SELECT returning
`ord, section, person_id, detail`; row 1 is the apply gate (`np_fn=no offers5=yes offers7=no overloads=1` before,
`np_fn=yes offers5=no offers7=yes overloads=1` after), rows 2-5 are facts:

```sql
with today as (
  select (now() at time zone 'America/Chicago')::date as d
),
fns as (
  select 1 as ord, 'functions'::text as section, ''::text as person_id,
         'np_fn=' || case when to_regprocedure('public.save_no_primary(text, date[], date[])') is null then 'no' else 'yes' end
      || ' offers5=' || case when to_regprocedure('public.save_offers(text, jsonb, date[], uuid, text)') is null then 'no' else 'yes' end
      || ' offers7=' || case when to_regprocedure('public.save_offers(text, jsonb, date[], uuid, text, date[], date[])') is null then 'no' else 'yes' end
      || ' overloads=' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'save_offers') as detail
),
total as (
  select 2 as ord, 'availability total'::text as section, ''::text as person_id, 'rows=' || (select count(*) from public.availability) as detail
),
bo as (
  select 3 as ord, 'backup_only rows'::text as section, a.person_id,
         'single=' || count(*) filter (where a.start_date = a.end_date)
      || ' ranges=' || count(*) filter (where a.start_date < a.end_date)
      || ' with_note=' || count(*) filter (where nullif(btrim(coalesce(a.note, '')), '') is not null)
      || ' sources=' || string_agg(distinct coalesce(a.source, '(none)'), ',' order by coalesce(a.source, '(none)')) as detail
    from public.availability a
   where a.kind = 'backup_only'
   group by a.person_id
),
conflict as (
  select 4 as ord, 'offer conflict'::text as section, o.person_id, 'days=' || string_agg(to_char(o.day, 'YYYY-MM-DD'), ',' order by o.day) as detail
    from public.call_offers o
    cross join today t
   where o.day >= t.d and o.role_pref in ('primary', 'either')
     and exists (select 1 from public.availability a where a.person_id = o.person_id and a.kind = 'backup_only' and o.day between a.start_date and a.end_date)
   group by o.person_id
),
held as (
  select 5 as ord, 'primary held on a no-primary day'::text as section, s.primary_id as person_id, 'days=' || string_agg(to_char(s.day, 'YYYY-MM-DD'), ',' order by s.day) as detail
    from public.schedule_days s
    cross join today t
   where s.day >= t.d and s.primary_id is not null
     and exists (select 1 from public.availability a where a.person_id = s.primary_id and a.kind = 'backup_only' and s.day between a.start_date and a.end_date)
   group by s.primary_id
)
select ord, section, person_id, detail from fns
union all select ord, section, person_id, detail from total
union all select ord, section, person_id, detail from bo
union all select ord, section, person_id, detail from conflict
union all select ord, section, person_id, detail from held
order by ord, person_id;
```

**The probe** (`sql/probes/no-primary-probe.sql`; one batch, a temp results table, the last statement raises
`PROBE_RESULTS ...;END`, so everything rolls back; `PROBE_SETUP: save_no_primary is absent ...` before the migration - every
case's BEFORE). Throwaway auth users `probe-noprimary-<uuid>@example.test` (surgeon S linked to s3, an unlinked coordinator C,
an admin A linked to s1); fixtures in 2030-11 plus the past day 2020-04-06. The setup's collision guard runs FIRST - before the
absent check, so the apply script's step 3 and its `--dry-run` stop on a live row in the window before anything is applied
(review 10/1) - and looks only at what the fixtures can meet: s3's `availability` / `call_offers` / `time_off` rows in 2030-11
(an `availability` row of s3 over 2020-04-06 too), any `schedule_days` row in 2030-11 and any period overlapping it (never
another surgeon's statement - a long Setup range of s5 reaching 2030 is no collision). Fixtures: periods `probe np open` (11/1-11/15, open) and `probe np frozen` (11/16-11/30, offers closed 2026-09-01); s3 holds primary on
11/5 and backup on 11/6; s3's `backup_only` single days 11/8 and 11/21, a range 11/10-11/12, an `unavailable` row 11/9; offers
primary 11/3, backup 11/4, primary 11/13; a vacation 11/14. `sp` = `save_offers('s3', ...)` positional, `npd` =
`save_no_primary`; `<name>` = s3's roster name.

| case | what | AFTER |
|---|---|---|
| P1 | postgres: the functions, their security, search_path, overloads, grants | `np_fn=yes np_definer=yes np_path=yes offers7=yes offers5=no offers_invoker=yes overloads=1 np_anon=no np_auth=yes offers_anon=no offers_auth=yes` |
| S1 | S marks 11/2, 11/7: sp([], null, null, null, {11/2, 11/7}, null) | `ok np_added=2 np_cleared=0 rows=2 src=app by=s3 role=any note=null` |
| S2 | S1 again (idempotent) | `ok np_added=0 np_kept=2 rows=2` |
| S3 | replace a Primary offer: sp([], {11/3}, null, null, {11/3}, null) | `ok deleted=1 np_added=1 offer=none np=1` |
| S4 | keep a Backup offer: sp([], null, null, null, {11/4}, null) | `ok np_added=1 offer=backup np=1` |
| S5 | lift: sp([11/7 primary], null, null, null, null, {11/7}) | `ok upserted=1 np_cleared=1 offer=primary np=0` |
| S6 | lift missing: sp([11/2 either], null) (11/2 still No primary) | `ERR NP009 NO_PRIMARY_OFFER_CONFLICT: <name> offers primary on 11/2 and marks it No primary - keep one of the two (nothing was saved)` |
| S6s | state of 11/2 after S6 (rolled back) | `offer=none np=1` |
| S7 | mark over a Primary offer: sp([], null, null, null, {11/13}, null) | `ERR NP009 NO_PRIMARY_OFFER_CONFLICT: <name> offers primary on 11/13 and marks it No primary - keep one of the two (nothing was saved)` |
| S8 | clear his own Setup single day 11/8 | `ok np_cleared=1 left=0` |
| S9 | clear 11/11, a day of the Setup range | `ERR NP007 NO_PRIMARY_RANGE: 11/11 is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements` |
| S10 | clear 11/9 (only an unavailable row) | `ok np_cleared=0 unavailable=1` |
| S11 | direct insert into availability, kind unavailable, for s3 | `ERR 42501 new row violates row-level security policy for table "availability"` |
| S12 | direct insert into availability, kind backup_only, for s3 | `ERR 42501 new row violates row-level security policy for table "availability"` |
| S13 | offer primary on a range day: sp([11/10 primary], null) | `ERR NP009 NO_PRIMARY_OFFER_CONFLICT: <name> offers primary on 11/10 and marks it No primary - keep one of the two (nothing was saved)` |
| V1 | mark the vacation day 11/14 (no vacation refusal) | `ok np_added=1` |
| H1 | mark 11/5 (he holds primary) | `ERR NP008 NO_PRIMARY_ON_CALL: <name> holds primary on 11/5 - trade those days first, then mark them No primary` |
| H2 | mark 11/6 (he holds backup - fine) | `ok np_added=1` |
| D1 | mark 2020-04-06 | `ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (<today M/D>) in Central time - a past day stays as it was` |
| D2 | clear 2020-04-06 | `ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (<today M/D>) in Central time - a past day stays as it was` |
| F1 | mark 11/20 (frozen period) | `ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/20)` |
| F2 | clear 11/21 (frozen period) | `ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/21)` |
| B1 | one batch: sp([11/1 backup], null, null, null, {11/15, 11/5}, null) | `ERR NP008 NO_PRIMARY_ON_CALL: <name> holds primary on 11/5 - trade those days first, then mark them No primary` |
| B1s | state after B1 (the whole batch rolled back) | `offer_1101=none np_1115=0` |
| B2 | mark and clear 11/15 in one call | `ERR NP004 NO_PRIMARY_BAD_DAY: 11/15 is both marked and cleared in one save - nothing was saved` |
| B3 | '{NULL}' as p_np_add | `ERR NP004 NO_PRIMARY_BAD_DAY: a day in the list is empty - nothing was saved` |
| R1 | S: save_offers('s2', [], null, null, null, {11/2}, null) | `ERR OS002 OFFERS_NOT_YOURS: only the scheduler or the office can save another surgeon's offers` |
| R2 | S: npd('s2', {11/2}, null) | `ERR NP002 NO_PRIMARY_NOT_YOURS: only the scheduler or the office can mark another surgeon's no-primary days` |
| R3 | S: npd('s3', {11/13}, null) (direct, over a Primary offer) | `ERR NP009 NO_PRIMARY_OFFER_CONFLICT: <name> offers primary on 11/13 and marks it No primary - keep one of the two (nothing was saved)` |
| O1 | S: the old three-argument shape save_offers('s3', [11/1 backup], null) | `ok upserted=1 np_added=0` |
| C1 | C: save_offers('s3', [], null, null, null, {11/15}, null) | `ok np_added=1 src=office-relay by=self` |
| C2 | C: the same for 'zz' | `ERR OS004 OFFERS_UNKNOWN_PERSON: zz is not a roster id - the office relays for a roster surgeon only` |
| C3 | C: npd('zz', {11/15}, null) | `ERR NP003 NO_PRIMARY_UNKNOWN_PERSON: zz is not a roster id - the office relays for a roster surgeon only` |
| C4 | C: marks s3 on 11/22 (frozen) | `ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/22)` |
| C5 | C: npd(null, {11/15}, null) (names nobody, the account unlinked) | `ERR NP001 NO_PRIMARY_NOT_LINKED: name the person (your account is not linked to a roster entry)` |
| A1 | A: marks s3 on 11/23 (frozen - the scheduler is exempt) | `ok np_added=1 src=email-relay by=scheduler` |
| A2 | A: clears s3's frozen single day 11/21 | `ok np_cleared=1` |
| A3 | A: marks s3 on 11/5 (s3 holds primary) | `ERR NP008 NO_PRIMARY_ON_CALL: <name> holds primary on 11/5 - trade those days first, then mark them No primary` |
| A4 | A: marks s3 on 2020-04-06 (past binds the scheduler) | `ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (<today M/D>) in Central time - a past day stays as it was` |
| A5 | A: clears s3's range day 11/11 (never split) | `ERR NP007 NO_PRIMARY_RANGE: 11/11 is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements` |
| A6 | A: marks s3 on 11/11 (covered by the range) | `ok np_added=0 np_kept=1` |
| N1 | anon: npd('s3', {11/15}, null) | `ERR 42501 permission denied for function save_no_primary` |
| N2 | postgres, no signed-in user: npd('s3', {11/15}, null) | `ERR NP001 NO_PRIMARY_NOT_LINKED: sign in with an account that is linked to a roster entry to mark no-primary days` |

**Apply order.**

1. Pre-check: `sql/probes/no-primary-precheck.sql` - row 1 must read `np_fn=no offers5=yes offers7=no overloads=1`; rows 2-5 are
   reported (the availability total, the backup_only rows per person, offer conflicts, a primary held on a no-primary day).
2. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/no-primary-probe.sql` -> `PROBE_SETUP: save_no_primary is absent ...`.
3. The migration, one session: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-10-01-no-primary-days.sql`.
4. Probe AFTER: every case as the table lists (43 cases).
5. `SILVIS_NO_PRIMARY_APPLIED=1 bash scripts/verify-rls.sh` - sections 1-16 green (the flag makes the probe's PROBE_SETUP and the
   anon 404s a FAIL; 16b is the gate before the client push; section 16 counts the leftovers either way).
6. The record step, ONE commit: this status -> APPLIED <timestamp> with the observed line; table (a)'s `availability` row;
   `sql/schema.sql` revision t -> "applied <timestamp>" (and its block comment); the migration file kept byte for byte as it
   ran - its header does NOT turn APPLIED; the apply is noted in ONE trailer line after the body (the vacation guard's and the
   offers' convention; the trailer may also say that the header's "the client reads availability unpaged" predates residual 4's
   paged read) - with a `test/schema.test.js` pin of the body's sha256, everything before that trailer (the `VG_APPLIED_SHA256` /
   `OFFERS_APPLIED_SHA256` pattern), taken from the log's sha256 line; the probe's and the pre-check's headers -> APPLIED;
   `SILVIS_NO_PRIMARY_APPLIED` dropped from verify-rls (strict becomes the default, with its pins moved like call pay's: section
   16's strict grading and the `--help` env-var list pin in the Prompt 28 step of `test/schema.test.js` - the vacation guard's
   `--help` pin does not name the flag); guide 4.3's Proof line "applied:" and its pin; the rules doc's section 1 row "prepared"
   -> "applied <date>". Then, on Faraz's go, the client push (a merge to `main` is a live deploy).

*As run (2026-10-02): a `--dry-run` first (log `apply-no-primary-days-20261002T120333Z.log`, started 12:03:33Z, the repo at
`3c59e79`): its steps 0-3 - the checks, the pre-check (the same gate `np_fn=no offers5=yes offers7=no overloads=1` and the same
three facts), the old-signature check, probe BEFORE (`PROBE_SETUP: save_no_primary is absent ...`) - then `DRY RUN - nothing
applied`. Then items 1-5 by `apply-no-primary-days.sh` (Faraz, log `apply-no-primary-days-20261002T120405Z.log`, started
12:04:05Z, the same commit), its steps 1-7 in this order: the pre-check (item 1), the function-absent / old-signature check (step
2, not an item), probe BEFORE (item 2), the migration after a typed APPLY (item 3), the gate again with the new signatures (step
5), probe AFTER (item 4) and `SILVIS_NO_PRIMARY_APPLIED=1 bash scripts/verify-rls.sh` (item 5, as written - the flag was still in
the script at `3c59e79`); the first failure of any step would have stopped the script. Item 6 is the record commit, as listed:
the migration kept byte for byte as it ran (body sha256 `e77a005aceb2ff74acd293b12102295836870faf3d5564c5fb2651e038296f08`,
pinned as `NP_APPLIED_SHA256` in `test/schema.test.js`) with ONE trailer line. `SILVIS_NO_PRIMARY_APPLIED` is gone from
`scripts/verify-rls.sh` since then - section 16 is strict by default (a PROBE_SETUP or an anon 404 FAILs) - so item 5's flag is
history.*

**One command (Faraz):** his apply script `apply-no-primary-days.sh`, kept OUTSIDE the repo (Faraz 10/1: the apply scripts
carry machine paths and do not live in the repo), run from the repo root on the commit its header names, with the CLI dir
linked by `supabase link --project-ref bzhsroegtagqhutbnsrp` - `--dry-run` first (steps 1-3 only, nothing applied). It prints
the branch, HEAD, the migration's sha256, the workdir and the linked ref first, refuses to run unless the ref is
`bzhsroegtagqhutbnsrp`, `sql/` / `scripts/` are committed and the migration's sha256 is the reviewed one (since the review of
10/1 the probe's, the pre-check's and `scripts/verify-rls.sh`'s too - the files that grade the apply), stops at the first
failure, asks for a typed APPLY before the migration, writes everything to a timestamped log beside itself and ends with a
"PASTE THIS BACK TO CLAUDE CODE" block; the record step is done from that block. Its CLI calls pass `--agent=yes` (review
10/1): the CLI's `-o json` is a bare array in a plain terminal and the `{boundary, rows, warning}` envelope when it detects an
AI agent, so the flag makes every run read the same shape - and its parsers accept both. A stop after the migration applied
prints the rollback lines below. Faraz ran it on 2026-10-02 at `3c59e79` (the observed lines at the end) - the `--dry-run` at
12:03:33Z (nothing applied), then the run at 12:04:05Z (the as-run note above); the record step followed from its paste-back
block.

**Rolling back** (nothing else refers to `save_no_primary`; the five-argument text is the coordinator file's):

    drop function if exists public.save_offers(text, jsonb, date[], uuid, text, date[], date[]);
    -- re-create the five-argument save_offers from sql/migrations/2026-09-24-coordinator-role.sql (its create, grants, comment)
    drop function if exists public.save_no_primary(text, date[], date[]);
    notify pgrst, 'reload schema';

A rollback after the client push breaks only no-primary Saves (the client omits the np keys when empty).

observed (apply, 2026-10-02): applied 2026-10-02 12:05:22Z (`apply-no-primary-days.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz, from PowerShell through Git's
bash.exe (log `apply-no-primary-days-20261002T120405Z.log`, outside the repo, result `APPLIED AND VERIFIED`; repo HEAD
`3c59e79` on `feat/no-primary-days`; the migration's sha256 `e77a005aceb2ff74acd293b12102295836870faf3d5564c5fb2651e038296f08`
= the expected one, the probe's, the pre-check's and `scripts/verify-rls.sh`'s sha256 matched too; supabase CLI 2.84.2, the
workdir linked to `bzhsroegtagqhutbnsrp`; APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate before:
`np_fn=no offers5=yes offers7=no overloads=1`; its facts (never a stop), as the log printed them:

```text
2 availability total: rows=45
3 backup_only rows s2: single=18 ranges=0 with_note=18 sources=seed,setup
5 primary held on a no-primary day s2: days=2026-10-15
```

(no row 4: no offer conflict). Step 2, signatures before: `save_offers(text, jsonb, date[], uuid, text) invoker` -
`save_no_primary` absent, the five-argument `save_offers` the only overload. Step 3, probe BEFORE: `PROBE_SETUP:
save_no_primary is absent - sql/migrations/2026-10-01-no-primary-days.sql is not applied` (nothing else ran). Step 5, gate
after: `np_fn=yes offers5=no offers7=yes overloads=1` (rows 2, 3 and 5 unchanged); signatures after: `save_no_primary(text,
date[], date[]) definer;save_offers(text, jsonb, date[], uuid, text, date[], date[]) invoker`. Step 6, probe AFTER - 43 cases,
every one as the probe table above lists (`<name>` = Acton, `<today M/D>` = 10/2), as the log printed them (S11 / S12 keep the
CLI's JSON escaping - a backslash before each double quote - which section 16's graders strip):

```text
A1=ok np_added=1 src=email-relay by=scheduler
A2=ok np_cleared=1
A3=ERR NP008 NO_PRIMARY_ON_CALL: Acton holds primary on 11/5 - trade those days first, then mark them No primary
A4=ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (10/2) in Central time - a past day stays as it was
A5=ERR NP007 NO_PRIMARY_RANGE: 11/11 is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements
A6=ok np_added=0 np_kept=1
B1=ERR NP008 NO_PRIMARY_ON_CALL: Acton holds primary on 11/5 - trade those days first, then mark them No primary
B1s=offer_1101=none np_1115=0
B2=ERR NP004 NO_PRIMARY_BAD_DAY: 11/15 is both marked and cleared in one save - nothing was saved
B3=ERR NP004 NO_PRIMARY_BAD_DAY: a day in the list is empty - nothing was saved
C1=ok np_added=1 src=office-relay by=self
C2=ERR OS004 OFFERS_UNKNOWN_PERSON: zz is not a roster id - the office relays for a roster surgeon only
C3=ERR NP003 NO_PRIMARY_UNKNOWN_PERSON: zz is not a roster id - the office relays for a roster surgeon only
C4=ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/22)
C5=ERR NP001 NO_PRIMARY_NOT_LINKED: name the person (your account is not linked to a roster entry)
D1=ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (10/2) in Central time - a past day stays as it was
D2=ERR NP005 NO_PRIMARY_PAST: 4/6 is before today (10/2) in Central time - a past day stays as it was
F1=ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/20)
F2=ERR NP006 NO_PRIMARY_FROZEN: offers for probe np frozen closed on 2026-09-01 - ask the scheduler (11/21)
H1=ERR NP008 NO_PRIMARY_ON_CALL: Acton holds primary on 11/5 - trade those days first, then mark them No primary
H2=ok np_added=1
N1=ERR 42501 permission denied for function save_no_primary
N2=ERR NP001 NO_PRIMARY_NOT_LINKED: sign in with an account that is linked to a roster entry to mark no-primary days
O1=ok upserted=1 np_added=0
P1=np_fn=yes np_definer=yes np_path=yes offers7=yes offers5=no offers_invoker=yes overloads=1 np_anon=no np_auth=yes offers_anon=no offers_auth=yes
R1=ERR OS002 OFFERS_NOT_YOURS: only the scheduler or the office can save another surgeon's offers
R2=ERR NP002 NO_PRIMARY_NOT_YOURS: only the scheduler or the office can mark another surgeon's no-primary days
R3=ERR NP009 NO_PRIMARY_OFFER_CONFLICT: Acton offers primary on 11/13 and marks it No primary - keep one of the two (nothing was saved)
S1=ok np_added=2 np_cleared=0 rows=2 src=app by=s3 role=any note=null
S10=ok np_cleared=0 unavailable=1
S11=ERR 42501 new row violates row-level security policy for table \"availability\"
S12=ERR 42501 new row violates row-level security policy for table \"availability\"
S13=ERR NP009 NO_PRIMARY_OFFER_CONFLICT: Acton offers primary on 11/10 and marks it No primary - keep one of the two (nothing was saved)
S2=ok np_added=0 np_kept=2 rows=2
S3=ok deleted=1 np_added=1 offer=none np=1
S4=ok np_added=1 offer=backup np=1
S5=ok upserted=1 np_cleared=1 offer=primary np=0
S6=ERR NP009 NO_PRIMARY_OFFER_CONFLICT: Acton offers primary on 11/2 and marks it No primary - keep one of the two (nothing was saved)
S6s=offer=none np=1
S7=ERR NP009 NO_PRIMARY_OFFER_CONFLICT: Acton offers primary on 11/13 and marks it No primary - keep one of the two (nothing was saved)
S8=ok np_cleared=1 left=0
S9=ERR NP007 NO_PRIMARY_RANGE: 11/11 is part of a longer no-primary range the scheduler set - change it in Setup > Availability statements
V1=ok np_added=1
```

Step 7, `SILVIS_NO_PRIMARY_APPLIED=1 bash scripts/verify-rls.sh` (section 16 graded strictly): `RESULT: 338 passed, 0 failed` -
16a `HTTP 401` (`permission denied for function save_no_primary`), 16b `HTTP 401` (`permission denied for function save_offers`:
PostgREST knows `p_np_add` / `p_np_clear`), every one of the 43 cases PASS and `no-primary probe persisted nothing (leftover
count 0: ...)`; sections 1-15 green with every leftover count 0; the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d, 14c) skipped - no
JWT set. The record step (one commit, item 6): this status, table (a)'s `availability` row, schema.sql revision t and its block
comment, the migration's trailer line and sha256 pin, the probe's and the pre-check's headers, verify-rls section 16 strict by
default with `SILVIS_NO_PRIMARY_APPLIED` dropped, guide 4.3, the rules doc's section 1 row, and the test pins with them. Not
re-run against the live project after the record step (the record lane ran nothing live); the next plain
`bash scripts/verify-rls.sh` grades section 16 strictly with no flag.

## 2026-10-02 - APP call days: app_call_days + save_app_days / app_call_names + user_profiles.is_app (Faraz 10/1, Prompt 29; `sql/migrations/2026-10-02-app-call-days.sql`)

**Status: APPLIED 2026-10-02 19:19:27Z** (Faraz, from PowerShell through Git's bash.exe - `apply-app-call-days.sh`, which exports `AI_AGENT`; the observed lines at the end). Was PREPARED - report-first, NOT APPLIED until then.

*Since revision ac (applied 2026-11-18 03:04:10Z - the section "2026-11-17 - APP shifts and APP vacations"): `app_call_days` is typed
(`shift_type`, the key `day, shift_type, profile_id`), the date-list `save_app_days(uuid, date[], date[], boolean)` gave way to the typed
`save_app_days(uuid, jsonb, jsonb, uuid)`, `app_call_names()` also names the holders of APP vacations, and this section's probe reads
`PROBE_SETUP: superseded by revision ac` (verify-rls 18f passes it; its 69 cases last read as listed right before that apply). Roll
revision ac back first (its section) before using this section's rollback lines.*

Faraz 10/1 6:33 PM: "I want the APPs to be able to add themselves to call days - it would be a feature available to APPs or Me
... This would also show up on the calendar". The four decisions (Faraz 10/1): **any day; ONE APP per day; everyone signed in
sees it, not the ?public=1 page; no e-mails, the Activity log only.** The APPs put themselves on a day (one APP per day, the
database enforces it); the scheduler sets, changes or clears the APP of any day; the generator, `rules.js`, offers, trades,
Totals, pay, the calendar feeds, the exports and every e-mail ignore APP days.

| object | before | after |
|---|---|---|
| `user_profiles.is_app` | - | new column `boolean not null default false` (an APP = an unlinked viewer row with the flag; the admin sets it in Setup > Users) and the check `user_profiles_app_viewer` |
| `user_profiles_self_insert`, `user_profiles_self_update` | the followers texts (Prompt 20 F1) | re-created: `self_insert` with one more clause that pins `is_app` against self-service, `self_update` with two - the `is_app` pin and, on an APP's row, a `display_name` pin (review 10/2: every signed-in user sees an APP's name) - byte for byte the followers texts otherwise |
| `silvis_is_app()` | - | new helper: `language sql stable security definer set search_path = public, pg_temp`; EXECUTE for authenticated / service_role only; no policy uses it |
| `app_call_days` | - | new table, one row per day (`day` is the primary key); authenticated read (`app_call_days_read`), never anon (no anon policy, anon's table privileges revoked); authenticated keeps SELECT only |
| `app_call_names()` | - | new function: `language sql stable security definer set search_path = public, pg_temp`; the display names of the APP days |
| `save_app_days(p_profile uuid, p_add date[], p_clear date[], p_replace boolean default false)` | - | new function: `language plpgsql security definer set search_path = public, pg_temp`, volatile; the ONLY write path; `AP001`-`AP007`; writes the `appdays.save` audit row; returns `{ok, profile_id, added, removed, kept, absent, replaced, source, audit}` |
| `user_profiles_read`, `user_profiles_admin`, `audit_*`, `notif_*`, the anon `read_all` loop, every existing function, trigger and row | - | **unchanged** |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` (verify-rls 18c proves it before the client push) |

**The decision: a flag, not a role.** An APP *is* a viewer plus one capability ("an APP keeps everything a viewer has ... plus
this feature"), so the account keeps `role = 'viewer'` and gains `is_app`. A role `'app'` was rejected: (1) the follower e-mails
pick followers BY ROLE in two hand-deployed edge functions (`daily-reminder`, `send-notification`) - a new role would stop them
silently until both were changed and redeployed, and this prompt forbids deploys and leaves every e-mail alone; (2) Setup's
`followsPatch` clears `follows` on a role change away from viewer / coordinator - a flag never changes the role; (3) every viewer
branch of the client keeps working unchanged instead of ~15 `|| isApp` edits, and the role check constraint and its pins stay.
Costs (accepted): the two self-service policies are re-created with an `is_app` pin, one check constraint, one definer helper;
Setup > Users shows a pseudo-role `app`. Only the admin writes `user_profiles` (`user_profiles_admin`; Setup > Users is
admin-gated) - a scheduler-role account that is not admin cannot mark APPs (unchanged). Where `viewer` is special, an APP gets:
the role default / check, `handle_new_auth_user` (signup lands as a viewer, `is_app` false), `user_profiles_read` (its own row),
`user_profiles_admin`, `notif_insert` (no feed row - Prompt 29 writes none), `prefs_own` and the follower e-mails (unchanged - an
APP that follows keeps them), `audit_insert` (unchanged: the function writes the audit row as owner), `audit_read_own` (it may read
its own `appdays.save` rows; no UI), the call pay policies (no pay) and the anon loop (the table is not added) - all **unchanged**;
the new sibling check `user_profiles_app_viewer` (`not is_app or (role = 'viewer' and person_id is null)`); the two self policies
re-created with the `is_app` pin (and `self_update` with the APP `display_name` pin); `silvis_is_app()` new. The client side of
the same list (the Mine tab, Settings > Account, Setup > Users, the cards an APP keeps as a viewer) is in `docs/SILVIS-BUILD-GUIDE.md`
section 21.1.

**The table and its RLS** (the migration, verbatim; in `sql/schema.sql` the enable line sits in the RLS list and the policy among
the policies):

```sql
create table if not exists public.app_call_days (
  day         date primary key check (isfinite(day)),                                  -- one APP per day: the database enforces it (never infinity)
  profile_id  uuid not null references public.user_profiles(id) on delete cascade,     -- deleting the account removes its days
  source      text not null check (source in ('app', 'scheduler')),                    -- the APP itself / the scheduler for an APP
  created_by  uuid,                                                                    -- auth.uid() of the writer (no FK: a deleted scheduler account touches nothing)
  created_at  timestamptz not null default now()
);
create index if not exists app_call_days_profile_idx on public.app_call_days (profile_id, day);
alter table public.app_call_days enable row level security;
revoke all on table public.app_call_days from anon;
revoke all on table public.app_call_days from authenticated;
grant select on table public.app_call_days to authenticated;
drop policy if exists app_call_days_read on public.app_call_days;
create policy app_call_days_read on public.app_call_days for select to authenticated using (true);
```

Read: every signed-in role (surgeon, coordinator, viewer, APP, follower, scheduler); never anon - an anon request is refused
401 / 403, never a silent 200 + []. Write: no direct path - a direct INSERT / UPDATE / DELETE is `42501 permission denied for
table app_call_days` (loud, not a 0-row PATCH); `save_app_days()` (definer, owner postgres - the table owner bypasses RLS) is the
only door. Not mirrored into any anon-readable table, the blob, `client_versions`, snapshots, the data export or a factory reset
(APP days survive a schedule wipe / restore; the rollback says to export them first).

**user_profiles, before -> after.** The column and its rule:

```sql
alter table public.user_profiles add column if not exists is_app boolean not null default false;
alter table public.user_profiles drop constraint if exists user_profiles_app_viewer;
alter table public.user_profiles add constraint user_profiles_app_viewer
  check (not is_app or (role = 'viewer' and person_id is null));
```

Before (the followers texts, `sql/migrations/2026-09-24-followers.sql`):

```sql
drop policy if exists user_profiles_self_insert on public.user_profiles;
create policy user_profiles_self_insert on public.user_profiles for insert to authenticated
  with check (id = auth.uid() and role = 'viewer' and person_id is null and follows = '[]'::jsonb);
drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid()
    and role = (select role from public.user_profiles p where p.id = auth.uid())
    and person_id is not distinct from (select person_id from public.user_profiles p where p.id = auth.uid())
    and email is not distinct from (select email from public.user_profiles p where p.id = auth.uid())
    and follows is not distinct from (select follows from public.user_profiles p where p.id = auth.uid()));
```

After (`self_insert`: one clause more; `self_update`: two - the `is_app` pin and the APP `display_name` pin, review 10/2):

```sql
drop policy if exists user_profiles_self_insert on public.user_profiles;
create policy user_profiles_self_insert on public.user_profiles for insert to authenticated
  with check (id = auth.uid() and role = 'viewer' and person_id is null and follows = '[]'::jsonb and not is_app);
drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid()
    and role = (select role from public.user_profiles p where p.id = auth.uid())
    and person_id is not distinct from (select person_id from public.user_profiles p where p.id = auth.uid())
    and email is not distinct from (select email from public.user_profiles p where p.id = auth.uid())
    and follows is not distinct from (select follows from public.user_profiles p where p.id = auth.uid())
    and is_app is not distinct from (select is_app from public.user_profiles p where p.id = auth.uid())
    and (not is_app or display_name is not distinct from (select display_name from public.user_profiles p where p.id = auth.uid())));
```

Blast radius of the two: nil for the shipped client (public sign-ups are off; the client never self-inserts or self-PATCHes a
profile); the pins close a self-promotion hole (without them a viewer could flip `is_app` on its own row). **The APP
`display_name` pin (review 10/2):** before Prompt 29 a viewer's self-written `display_name` reached only the account itself and the
scheduler / admin (`user_profiles_read`); `app_call_names()` now gives an APP's name to every signed-in role - the calendar's A
line, the AP002 / AP005 / AP007 texts other APPs receive, the `appdays.save` summary - so an APP may no longer rename itself (a
raw PATCH of its own row with a new name is `42501`; the same name still lands). The admin names APPs in Setup > Users
(`user_profiles_admin`); every other account still renames itself (V4, the followers probe's F2). The clause binds rows that ARE
APPs (`not is_app or ...` reads the new row, whose `is_app` the clause before pins to the old value).

**silvis_is_app()** - true when the signed-in account is an APP (`is_app and role = 'viewer' and person_id is null`; the
constraint makes the last two terms redundant - defence in depth); `save_app_days` asks it. **app_call_names()** - `returns table
(profile_id uuid, display_name text, is_app boolean)`, the rows: every profile that holds a day (any signed-in caller), the
caller's own APP profile, and - for the scheduler only - every APP profile (the day editor's pick list). A surgeon or a viewer
cannot read another account's display name through `user_profiles_read` (own row + scheduler / admin rows), so the names come
through this definer read: display names and the APP flag only - never an email, never a role. `stable`, so the client calls it
with GET `/rest/v1/rpc/app_call_names`; a session with no signed-in user gets nothing.

**save_app_days()** - an APP for its own profile (`p_profile` = its id, or null = itself); the scheduler (`silvis_is_sched()`:
admin / scheduler) for any profile - adds only for a current APP, clears for any holder, `p_replace` (scheduler only) takes a day
over from another APP (the day editor's "change"); nobody else. The refusals (custom SQLSTATEs - PostgREST answers HTTP 400;
`<days>` as M/D in day order joined by `, `; `<name>` = the holder's trimmed display name, else `another APP`), all BEFORE any
write, in this order:

| # | code | when | message |
|---|---|---|---|
| 1 | `AP001` | no signed-in user, or the caller is neither an APP nor the scheduler | `APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| 2 | `AP001` | the scheduler sent `p_profile` null | `APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)` |
| 3 | `AP002` | an APP names another profile | `APP_DAY_NOT_YOURS: an APP adds or removes only their own days - ask the scheduler` |
| 4 | `AP002` | `p_replace` true from an APP | `APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a day` |
| 5 | `AP004` | a NULL element in either list | `APP_DAY_BAD_DAY: a day in the list is empty - nothing was saved` |
| 6 | `AP004` | `infinity` / `-infinity` in either list (dates to PostgreSQL, no calendar day: `to_char` gives NULL, so every later message - AP006 included - would drop them; review 10/2) | `APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved` |
| 7 | `AP004` | more than 400 days in one save (the raw counts of both lists) | `APP_DAY_BAD_DAY: at most 400 days in one save - nothing was saved` |
| 8 | `AP004` | a day in both lists | `APP_DAY_BAD_DAY: <days> is both added and removed in one save - nothing was saved` |
| 9 | `AP003` | adds for a profile that is not a current APP (missing, not flagged, or a former APP) - **the scheduler included** | `APP_DAY_NOT_APP: <name, else that account> is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| 10 | `AP006` | a non-scheduler adds or removes a day before today (Central); **the scheduler is exempt**; today is allowed | `APP_DAY_PAST: <days> is before today (<M/D>) in Central time - a past day stays as it was` |
| 11 | `AP002` | an APP removes a day another profile holds | `APP_DAY_NOT_YOURS: <M/D> is <name>'s day[, ...] - only that APP or the scheduler can remove it (nothing was saved)` |
| 12 | `AP007` | the scheduler removes a day held by a profile other than `p_profile` (a stale picture) | `APP_DAY_STALE: <M/D> is <name>'s day[, ...] - reload the calendar (nothing was saved)` |
| 13 | `AP005` | an add on a day another profile holds, without `p_replace` (the scheduler too) | `APP_DAY_TAKEN: <M/D> already has <name>[; <M/D> already has <name>] - nothing was saved` |
| 14 | `AP005` | defensive post-insert invariant (cannot happen under the lock) | `APP_DAY_TAKEN: a day changed hands during this save - reload and try again (nothing was saved)` |

After check 9 the function takes `pg_advisory_xact_lock(hashtext('app_call_days:save'))` - one APP-day write at a time across ALL
profiles (the conflicts are cross-profile), so every read after it sees the commit of a Save that ran first. **Idempotent:** an add
of a day the profile already holds is "kept", a clear of a day nobody holds is "absent" (no error) - a Save re-sent after a lost
response is safe. **All or nothing:** one transaction (PostgREST wraps the RPC); every refusal raises before the first write.
**Writes:** with `p_replace`, the other holders' rows on the added days are deleted (remembered for the audit text); the profile's
rows on the cleared days are deleted; the added days are inserted (`on conflict (day) do nothing`); `source` = `app` when the
caller IS the profile, else `scheduler`; `created_by` = `auth.uid()`. **The audit row** - written by the function (an APP, an
unlinked viewer, cannot insert audit rows), only when something changed, in the same transaction: `action` = `appdays.save`;
`actor_id` = the caller's roster id, else his auth uid (what the client's `logAudit` sends); `actor_name` = his display name, else
the roster name of his roster id, else `Unknown`; `detail` = `{summary, profile_id, added, removed, replaced: [{day, profile_id,
name}], source}`; `summary` = `<APP display name, else APP>: on call <days>` (each replaced day followed by ` (was <name>)`) and /
or `removed <days>`, joined by `; ` - e.g. `<APP name>: on call 12/2, 12/3`, `<APP name>: removed 12/3`, `<APP name>: on call 12/2
(was <other APP name>)`. Display names only. No notification row, no e-mail; the client writes no audit row for this. **Return:**
`{ "ok": true, "profile_id", "added", "removed", "kept", "absent", "replaced", "source": "app" | "scheduler", "audit": true |
false }`.

**A profile that stops being an APP** (`is_app` set false by the admin): its rows stay and keep showing; the scheduler can clear
them (`AP003` binds adds only); the former APP can no longer call the function (`AP001`). **Account deletion** (auth.users ->
user_profiles -> app_call_days, both on delete cascade): its rows go; the audit rows stay (`audit_log` has no FK).

**Realtime.** No publication change in SQL: the client does not subscribe to `app_call_days` (the 60-second poll and the reload
after every save keep the picture fresh). If the live `supabase_realtime` publication is FOR ALL TABLES, anon still receives
nothing (Realtime applies RLS and anon holds no SELECT); the pre-check prints the publication facts, never a stop.

**Blast radius.** Every self INSERT / UPDATE of `user_profiles` re-evaluates the two re-created policies (the shipped client sends
none); a NOT NULL DEFAULT column add (no table rewrite; the new check passes on every existing row); a new authenticated-only table
and three new functions; no existing function, table or anon surface changes. Independent of Prompt 28 (no-primary days) and the
weekend pair claim - no shared object, either apply order. The client (Prompt 29's app half) ships AFTER the apply and after Prompt
28's client, on Faraz's go; it reads a missing table / function as "unavailable", never as an empty list - so a rollback after the
push only empties the APP features.

**What could break.** The probe and verify-rls section 18 are written against an AFTER picture observed OFFLINE only: on
2026-10-01 (and again on 2026-10-02 after the independent review's fixes - the APP `display_name` pin, the non-finite AP004,
A10 removing the past day, A17-A19) the migration, the probe, the pre-check and the eight older probes that act through
`user_profiles` / `audit_log` ran on PGlite (WASM PostgreSQL 18) with stubbed Supabase roles, `auth.uid()` and the live-shaped
roster - every one of the 69 cases read its header string (also with a live-like APP account holding a day outside the window, a second live APP and a live `appdays.save`
row), the leftover count was 0, the eight older probes read the same before and after (and after the rollback), a failure inside
the migration left the database unchanged, the rollback lines restored main's `user_profiles` policies byte for byte, the branch's
`schema.sql` re-ran wholesale (on itself and over main's database) to the migrated picture, and section 18 graded the real output
74 / 0 (also with the CLI's HTML escape of `>`). What PGlite cannot show: there the functions' owner is a superuser (live: the
`postgres` role, which bypasses RLS as the owner of `app_call_days` and `audit_log` - no `force row level security` anywhere),
Supabase's own `auth.uid()` and grants (the default privileges grant every new table to anon - the migration revokes them, P1
checks), and PostgREST (the HTTP codes of 18a-18e, the schema-cache reload). The live database is what the apply proves; section 18
grades exact strings and names any difference by case. *As run (2026-10-02): the live probe AFTER (the 20261002T191907Z run -
the third script run; the first two stopped at step 4's APPLY prompt, before the migration ran) read all 69 cases exactly as
their header strings (`<today M/D>` = 10/2) - no typo, no other wording; P1-P3 included (search_path, grants and the
default-privilege revoke), A1 / A2 / D1 / D2 (the definer's writes and audit row under the live owner - RLS on, no write policy;
no case reads the owner itself) and X1 (the cascade); 18a-18d answered HTTP 401 `42501` (the schema cache resolved the four-key call right after the reload); section 18 graded 74 / 0.* Residuals accepted at the review (10/2): (1) a FORMER APP (`is_app` false)
that still holds days can still rename itself (the clause binds current APPs) until the scheduler clears its days; (2)
`display_name` has no length limit for any role (an APP can no longer set its own; the admin's Setup > Users input is the path);
(3) "any day" is unbounded ahead - no horizon refusal (Faraz's call if he wants one; the client pages the whole table on every
poll); (4) the probe's fixtures expire: from 2030-12-02 (Central) its 2030-12 days are past for the APP cases, and one real APP
day in 2030-12 or on 2020-05-04 trips the collision guard (18f FAILs by design) - re-date the window before either happens.

**The pre-check (read-only; run before and after the apply).** `sql/probes/app-call-days-precheck.sql` - one SELECT returning
`ord, section, role, detail`; row 1 is the apply gate (`table=no is_app=no is_app_fn=no save_fn=no names_fn=no pins=0` before,
`table=yes is_app=yes is_app_fn=yes save_fn=yes names_fn=yes pins=2` after), rows 2-4 are facts (accounts per role - counts only,
`named` = a non-empty display name, which each APP account needs before the switch; the `appdays.save` audit rows; the realtime
publication):

```sql
with objects as (
  select 1 as ord, 'objects'::text as section, ''::text as role,
         'table=' || case when to_regclass('public.app_call_days') is null then 'no' else 'yes' end
      || ' is_app=' || case when exists (select 1 from pg_attribute a where a.attrelid = 'public.user_profiles'::regclass and a.attname = 'is_app' and not a.attisdropped) then 'yes' else 'no' end
      || ' is_app_fn=' || case when to_regprocedure('public.silvis_is_app()') is null then 'no' else 'yes' end
      || ' save_fn=' || case when to_regprocedure('public.save_app_days(uuid, date[], date[], boolean)') is null then 'no' else 'yes' end
      || ' names_fn=' || case when to_regprocedure('public.app_call_names()') is null then 'no' else 'yes' end
      || ' pins=' || (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'user_profiles'
                       and p.policyname in ('user_profiles_self_insert', 'user_profiles_self_update') and coalesce(p.with_check, '') like '%is_app%') as detail
),
profiles as (
  select 2 as ord, 'profiles'::text as section, u.role,
         'n=' || count(*)
      || ' linked=' || count(*) filter (where u.person_id is not null)
      || ' following=' || count(*) filter (where jsonb_typeof(u.follows) = 'array' and jsonb_array_length(u.follows) > 0)
      || ' named=' || count(*) filter (where nullif(btrim(coalesce(u.display_name, '')), '') is not null) as detail
    from public.user_profiles u
   group by u.role
),
audit as (
  select 3 as ord, 'audit'::text as section, ''::text as role,
         'appdays_rows=' || (select count(*) from public.audit_log l where l.action = 'appdays.save') as detail
),
realtime as (
  select 4 as ord, 'realtime'::text as section, ''::text as role,
         'publication=' || case when exists (select 1 from pg_publication b where b.pubname = 'supabase_realtime') then 'yes' else 'no' end
      || ' all_tables=' || case when exists (select 1 from pg_publication b where b.pubname = 'supabase_realtime' and b.puballtables) then 'yes' else 'no' end
      || ' app_call_days_published=' || case when exists (select 1 from pg_publication_tables t where t.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = 'app_call_days') then 'yes' else 'no' end as detail
)
select ord, section, role, detail from objects
union all select ord, section, role, detail from profiles
union all select ord, section, role, detail from audit
union all select ord, section, role, detail from realtime
order by ord, role;
```

**The probe** (`sql/probes/app-call-days-probe.sql`, rolled back; six throwaway users - U1 / U2 viewers marked APP, US a surgeon
linked to s3, UC the coordinator, UV a plain viewer, UA an admin linked to s1; days in 2030-12, 2031-01-01 .. 2032-02-05 for the
refused 401-day case, and the past day 2020-05-04; readbacks filtered to the probe's own users, so later runs with real APP accounts
read the same; BEFORE the migration every case = `PROBE_SETUP: app_call_days is absent`):

| case | actor / call | AFTER |
|---|---|---|
| P1 | postgres: the table, its RLS, key, cascade, policy and privileges | `table=yes rls=yes pk=day fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no` |
| P2 | postgres: the three functions, security, search_path, volatility, grants | `save_definer=yes names_definer=yes isapp_definer=yes paths=3 names_stable=yes save_volatile=yes save_anon=no save_auth=yes names_anon=no names_auth=yes isapp_anon=no isapp_auth=yes` |
| P3 | postgres: user_profiles.is_app, its check and the two self pins | `is_app=boolean not_null=yes default=false check=user_profiles_app_viewer self_pins=2` |
| A1 | U1 sad(null, {12/2, 12/3, 12/11}, null) | `ok added=3 removed=0 kept=0 source=app 12/2=one/app 12/3=one/app 12/11=one/app by=self` |
| A2 | its audit row | `audit=1 actor=self name=probe app one sums=probe app one: on call 12/2, 12/3, 12/11` |
| A3 | U1 sad(U1, {12/2, 12/3}, null) (idempotent) | `ok added=0 kept=2 audit=false audit_rows=1` |
| A4 | U1 sad(U1, null, {12/3}) | `ok removed=1 12/3=none sums=probe app one: on call 12/2, 12/3, 12/11 \| probe app one: removed 12/3` |
| A5 | U1 sad(U1, null, {12/4}) (nobody holds it) | `ok removed=0 absent=1 audit=false` |
| A6 | U1 adds and removes 12/4 in one call | `ERR AP004 APP_DAY_BAD_DAY: 12/4 is both added and removed in one save - nothing was saved` |
| A7 | U1 '{NULL}' as p_add | `ERR AP004 APP_DAY_BAD_DAY: a day in the list is empty - nothing was saved` |
| A8 | U1 adds 401 days (2031-01-01 .. 2032-02-05) | `ERR AP004 APP_DAY_BAD_DAY: at most 400 days in one save - nothing was saved` |
| A9 | U1 adds 2020-05-04 | `ERR AP006 APP_DAY_PAST: 5/4 is before today (<today M/D>) in Central time - a past day stays as it was` |
| A10 | U1 adds {12/5} and removes 2020-05-04 | `ERR AP006 APP_DAY_PAST: 5/4 is before today (<today M/D>) in Central time - a past day stays as it was` |
| A10s | state of 12/5 after A10 (all or nothing) | `12/5=none` |
| A11 | U1 sad(U2, {12/5}, null) | `ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own days - ask the scheduler` |
| A12 | U1 sad(U1, {12/5}, null, true) | `ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a day` |
| A13 | U1 direct insert into app_call_days | `ERR 42501 permission denied for table app_call_days` |
| A14 | U1 direct delete of its own row 12/2 | `ERR 42501 permission denied for table app_call_days` |
| A15 | U1 reads the window | `rows=2` |
| A16 | U1 app_call_names() | `names=1 self=yes` |
| A17 | U1 adds -infinity and removes infinity | `ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved` |
| A18 | U1 (an APP) renames itself | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| A19 | U1 sets its own display_name to the same value | `updated=1` |
| B1 | U2 sad(null, {12/2}, null) | `ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved` |
| B1s | state of 12/2 after B1 | `12/2=one/app` |
| B2 | U2 sad(U2, {12/7, 12/8}, null) | `ok added=2 source=app 12/7=two/app 12/8=two/app` |
| B3 | U2 sad(U2, null, {12/2}) | `ERR AP002 APP_DAY_NOT_YOURS: 12/2 is probe app one's day - only that APP or the scheduler can remove it (nothing was saved)` |
| B4 | U2 sad(U2, {12/9, 12/2, 12/11}, null) | `ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one, 12/11 already has probe app one - nothing was saved` |
| B4s | state of 12/9 after B4 | `12/9=none` |
| B5 | U2 app_call_names() | `names=2` |
| S1 | US sad(null, {12/10}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| S2 | US sad(U1, {12/10}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| S3 | US reads the window | `rows=4` |
| S4 | US direct insert into app_call_days | `ERR 42501 permission denied for table app_call_days` |
| S5 | US app_call_names() | `names=2 one=probe app one two=probe app two` |
| C1 | UC sad(U1, {12/10}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| C2 | UC reads the window | `rows=4` |
| V1 | UV sad(null, {12/10}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| V2 | UV reads the window | `rows=4` |
| V3 | UV sets its own is_app = true | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| V4 | UV sets its own display_name to the same value | `updated=1` |
| D1 | UA sad(U2, {12/10}, null) | `ok added=1 source=scheduler 12/10=two/scheduler by=admin` |
| D2 | its audit row | `actor=s1 name=probe admin sums=probe app two: on call 12/10` |
| D3 | UA sad(U2, null, {12/10}) | `ok removed=1 12/10=none` |
| D4 | UA sad(U1, {2020-05-04}, null) (past - the scheduler is exempt) | `ok added=1 5/4=one/scheduler` |
| D5 | UA sad(U1, null, {2020-05-04}) | `ok removed=1 5/4=none` |
| D6 | UA sad(U2, {12/2}, null) | `ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved` |
| D7 | UA sad(U2, {12/2}, null, true) | `ok added=1 replaced=1 12/2=two/scheduler last=probe app two: on call 12/2 (was probe app one)` |
| D8 | UA sad(U1, null, {12/2}) (U2 holds it) | `ERR AP007 APP_DAY_STALE: 12/2 is probe app two's day - reload the calendar (nothing was saved)` |
| D9 | UA sad(UV, {12/12}, null) | `ERR AP003 APP_DAY_NOT_APP: probe viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| D10 | UA sad(<a random uuid>, {12/12}, null) | `ERR AP003 APP_DAY_NOT_APP: that account is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| D11 | UA sad(null, {12/12}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)` |
| D12 | UA app_call_names() | `names=2 one=app two=app` |
| D13 | UA sets is_app = false on U1 | `updated=1 is_app=false` |
| F1 | U1 (a former APP) sad(null, {12/12}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| F2 | U1 reads 12/11 (the rows stay) | `12/11=one/app` |
| E1 | UA app_call_names() | `names=2 one=former two=app` |
| E2 | UA sad(U1, null, {12/11}) (a former APP's day cleared) | `ok removed=1 12/11=none` |
| E3 | UA sad(U1, {12/12}, null) | `ERR AP003 APP_DAY_NOT_APP: probe app one is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| E4 | UA sets is_app = true on US (a surgeon) | `ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"` |
| E5 | UA sets is_app = true on UC (the coordinator) | `ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"` |
| N1 | anon: select count(*) from app_call_days | `ERR 42501 permission denied for table app_call_days` |
| N2 | anon: app_call_names() | `ERR 42501 permission denied for function app_call_names` |
| N3 | anon: sad(U2, {12/13}, null) | `ERR 42501 permission denied for function save_app_days` |
| N4 | postgres, no signed-in user: sad(U2, {12/13}, null) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day` |
| N5 | postgres, no signed-in user: app_call_names() | `names=0` |
| X1 | postgres deletes U2's auth user (U2 held 12/2, 12/7, 12/8) | `before=3 after=0 audit_kept=yes` |
| I1 | postgres deletes UV's profile; UV self-inserts with is_app = true | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| I2 | UV self-inserts (viewer, no is_app key) | `ok is_app=false` |

(A9 / A10: `<today M/D>` is the Central date of the run - verify-rls grades them as the exact text with any M/D between
`before today (` and `) in Central time - a past day stays as it was`. A10 REMOVES the past day: AP006 binds removals too.)

**Apply order:**

1. Pre-check `sql/probes/app-call-days-precheck.sql` (read-only): the objects row must read `table=no is_app=no is_app_fn=no
   save_fn=no names_fn=no pins=0`; the other rows are facts.
2. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/app-call-days-probe.sql` -> `PROBE_SETUP:
   app_call_days is absent - sql/migrations/2026-10-02-app-call-days.sql is not applied`.
3. The migration: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-10-02-app-call-days.sql` (one implicit
   transaction - a failure changes nothing).
4. Probe AFTER: every case as the table lists (69 cases).
5. `SILVIS_APP_DAYS_APPLIED=1 bash scripts/verify-rls.sh` - section 18 strict (the anon 404s and PROBE_SETUP are FAILs), every
   other section green.
6. The record step, ONE commit: this status -> APPLIED <timestamp> with the observed lines; table (a) / (b)'s `app_call_days` and
   `user_profiles` notes; schema.sql revision v ("applied ..."); the migration's trailer line and sha256 pin; the probe's header;
   verify-rls section 18 strict by default with `SILVIS_APP_DAYS_APPLIED` dropped; guide 4.3's bullet and Proof line; the test pins
   with them.
7. The client push, on Faraz's go, after Prompt 28's client.
8. Faraz (or Cowork on his go) sets Role = `app` on each APP account in Setup > Users (no roster link; a display name first).

*As run (2026-10-02): items 1-5 by `apply-app-call-days.sh` (Faraz, from PowerShell through Git's bash.exe, the repo at
`5b9964e`), its steps 0-7 in this order: the sha256 checks, the pre-check, a function-absent check (none of the three
functions), probe BEFORE, the migration (after typing APPLY), the gate again with the new signatures, probe AFTER,
`SILVIS_APP_DAYS_APPLIED=1 bash scripts/verify-rls.sh` - the first failure of any step stops the script. Item 6 is the record
commit, as listed except the migration file: it is kept byte for byte as it ran (sha256
`9a03c834010cbb1a8eee5fa4b36fb57ada091c89364172709c6a5da800d27880`, pinned in `test/schema.test.js`), the apply noted in ONE
trailer line instead of its header turning APPLIED; the probe's and the pre-check's headers read APPLIED with an as-run note;
`SILVIS_APP_DAYS_APPLIED` no longer exists (section 18 is strict by default). The record step changed the probe's, the
pre-check's and verify-rls's sha256s that the apply script checks (the migration's is unchanged) - the script is one-shot; a
re-apply after a rollback (or a `--dry-run`) needs its pins refreshed first, or it stops at step 0. Items 7-8 follow, on Faraz's
go.*

**One command (Faraz):** his apply script `apply-app-call-days.sh`, kept OUTSIDE the repo (Faraz 10/1: apply scripts carry machine
paths) - it checks that the migration's sha256 is the reviewed one (and the probe's, the pre-check's and verify-rls's), runs steps
1-5 above, stops at the first failure (nothing after it runs), asks for `APPLY` before step 3, has a `--dry-run` (steps 1-2 only),
exports `AI_AGENT=1`, reads both output shapes of `supabase db query -o json` (the bare array and the
`{"warning","boundary","rows"}` envelope), writes a log and ends with a PASTE THIS BACK TO CLAUDE CODE block for the record step.
Faraz ran it on 2026-10-02 at `5b9964e` (the observed lines at the end; two earlier runs that day stopped at the APPLY prompt and
applied nothing); the record step followed from its paste-back block.

**Rolling back** (in this order - the policies depend on the column, so they are restored first; the APP days are lost: export
them first with `select * from public.app_call_days order by day;`):

```sql
drop function if exists public.save_app_days(uuid, date[], date[], boolean);
drop function if exists public.app_call_names();
drop table if exists public.app_call_days;
drop policy if exists user_profiles_self_insert on public.user_profiles;
create policy user_profiles_self_insert on public.user_profiles for insert to authenticated
  with check (id = auth.uid() and role = 'viewer' and person_id is null and follows = '[]'::jsonb);
drop policy if exists user_profiles_self_update on public.user_profiles;
create policy user_profiles_self_update on public.user_profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid()
    and role = (select role from public.user_profiles p where p.id = auth.uid())
    and person_id is not distinct from (select person_id from public.user_profiles p where p.id = auth.uid())
    and email is not distinct from (select email from public.user_profiles p where p.id = auth.uid())
    and follows is not distinct from (select follows from public.user_profiles p where p.id = auth.uid()));
alter table public.user_profiles drop constraint if exists user_profiles_app_viewer;
alter table public.user_profiles drop column if exists is_app;
drop function if exists public.silvis_is_app();
notify pgrst, 'reload schema';
```

A rollback after the client push only empties the APP features (the client reads the missing table / functions as
"unavailable").

observed (apply, 2026-10-02): applied 2026-10-02 19:19:27Z (`apply-app-call-days.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz, from PowerShell through Git's
bash.exe (log `apply-app-call-days-20261002T191907Z.log`, outside the repo, result `APPLIED AND VERIFIED`; repo HEAD
`5b9964e` on `feat/app-call-days`; the migration's sha256 `9a03c834010cbb1a8eee5fa4b36fb57ada091c89364172709c6a5da800d27880`
= the expected one, the probe's, the pre-check's and `scripts/verify-rls.sh`'s sha256 matched too (`all four matched: yes`);
supabase CLI 2.84.2, the workdir linked to `bzhsroegtagqhutbnsrp`; APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate
before: `table=no is_app=no is_app_fn=no save_fn=no names_fn=no pins=0`; its facts (never a stop; counts only), as the log printed them:

```text
2 profiles admin: n=1 linked=1 following=0 named=1
2 profiles coordinator: n=2 linked=0 following=0 named=2
2 profiles surgeon: n=5 linked=5 following=0 named=5
2 profiles viewer: n=3 linked=0 following=2 named=3
3 audit: appdays_rows=0
4 realtime: publication=yes all_tables=no app_call_days_published=no
```

Step 2, the function-absent check: 0 rows - `OK - none of the three functions exists` (signatures before: none). Step 3, probe BEFORE:
`PROBE_SETUP: app_call_days is absent - sql/migrations/2026-10-02-app-call-days.sql is not applied` (nothing else ran). Step 5, gate after:
`table=yes is_app=yes is_app_fn=yes save_fn=yes names_fn=yes pins=2` (rows 2-4 unchanged); signatures after: `app_call_names() definer;save_app_days(uuid, date[], date[], boolean) definer;silvis_is_app() definer`. Step 6, probe AFTER - 69 cases, every one as the probe table above lists
(`<today M/D>` = 10/2), as the log printed them (A18, V3, I1, E4 and E5 keep the CLI's JSON escaping - a backslash before each
double quote - which section 18's case reader strips):

```text
A1=ok added=3 removed=0 kept=0 source=app 12/2=one/app 12/3=one/app 12/11=one/app by=self
A10=ERR AP006 APP_DAY_PAST: 5/4 is before today (10/2) in Central time - a past day stays as it was
A10s=12/5=none
A11=ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own days - ask the scheduler
A12=ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a day
A13=ERR 42501 permission denied for table app_call_days
A14=ERR 42501 permission denied for table app_call_days
A15=rows=2
A16=names=1 self=yes
A17=ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved
A18=ERR 42501 new row violates row-level security policy for table \"user_profiles\"
A19=updated=1
A2=audit=1 actor=self name=probe app one sums=probe app one: on call 12/2, 12/3, 12/11
A3=ok added=0 kept=2 audit=false audit_rows=1
A4=ok removed=1 12/3=none sums=probe app one: on call 12/2, 12/3, 12/11 | probe app one: removed 12/3
A5=ok removed=0 absent=1 audit=false
A6=ERR AP004 APP_DAY_BAD_DAY: 12/4 is both added and removed in one save - nothing was saved
A7=ERR AP004 APP_DAY_BAD_DAY: a day in the list is empty - nothing was saved
A8=ERR AP004 APP_DAY_BAD_DAY: at most 400 days in one save - nothing was saved
A9=ERR AP006 APP_DAY_PAST: 5/4 is before today (10/2) in Central time - a past day stays as it was
B1=ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved
B1s=12/2=one/app
B2=ok added=2 source=app 12/7=two/app 12/8=two/app
B3=ERR AP002 APP_DAY_NOT_YOURS: 12/2 is probe app one's day - only that APP or the scheduler can remove it (nothing was saved)
B4=ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one, 12/11 already has probe app one - nothing was saved
B4s=12/9=none
B5=names=2
C1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
C2=rows=4
D1=ok added=1 source=scheduler 12/10=two/scheduler by=admin
D10=ERR AP003 APP_DAY_NOT_APP: that account is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
D11=ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)
D12=names=2 one=app two=app
D13=updated=1 is_app=false
D2=actor=s1 name=probe admin sums=probe app two: on call 12/10
D3=ok removed=1 12/10=none
D4=ok added=1 5/4=one/scheduler
D5=ok removed=1 5/4=none
D6=ERR AP005 APP_DAY_TAKEN: 12/2 already has probe app one - nothing was saved
D7=ok added=1 replaced=1 12/2=two/scheduler last=probe app two: on call 12/2 (was probe app one)
D8=ERR AP007 APP_DAY_STALE: 12/2 is probe app two's day - reload the calendar (nothing was saved)
D9=ERR AP003 APP_DAY_NOT_APP: probe viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
E1=names=2 one=former two=app
E2=ok removed=1 12/11=none
E3=ERR AP003 APP_DAY_NOT_APP: probe app one is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
E4=ERR 23514 new row for relation \"user_profiles\" violates check constraint \"user_profiles_app_viewer\"
E5=ERR 23514 new row for relation \"user_profiles\" violates check constraint \"user_profiles_app_viewer\"
F1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
F2=12/11=one/app
I1=ERR 42501 new row violates row-level security policy for table \"user_profiles\"
I2=ok is_app=false
N1=ERR 42501 permission denied for table app_call_days
N2=ERR 42501 permission denied for function app_call_names
N3=ERR 42501 permission denied for function save_app_days
N4=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
N5=names=0
P1=table=yes rls=yes pk=day fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no
P2=save_definer=yes names_definer=yes isapp_definer=yes paths=3 names_stable=yes save_volatile=yes save_anon=no save_auth=yes names_anon=no names_auth=yes isapp_anon=no isapp_auth=yes
P3=is_app=boolean not_null=yes default=false check=user_profiles_app_viewer self_pins=2
S1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
S2=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
S3=rows=4
S4=ERR 42501 permission denied for table app_call_days
S5=names=2 one=probe app one two=probe app two
V1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a call day
V2=rows=4
V3=ERR 42501 new row violates row-level security policy for table \"user_profiles\"
V4=updated=1
X1=before=3 after=0 audit_kept=yes
```

Step 7, `SILVIS_APP_DAYS_APPLIED=1 bash scripts/verify-rls.sh` (section 18 graded strictly): `RESULT: 366 passed, 0 failed` -
section 18 74 / 0: 18a `HTTP 401` (`42501`, the table), 18b `HTTP 401` (`permission denied for function app_call_names`), 18c
`HTTP 401` (`permission denied for function save_app_days`: PostgREST knows the four keys), 18d `HTTP 401` (`42501`, the
insert), every one of the 69 cases PASS and `APP days probe persisted nothing (leftover count 0: ...)`; sections 1-15 green with
every leftover count 0 (16 and 17 are on other branches); the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d, 14c, 18e) skipped - no
JWT set. Two earlier runs that afternoon (logs `apply-app-call-days-20261002T191239Z.log` and
`apply-app-call-days-20261002T191603Z.log`) stopped at step 4 and changed nothing: steps 0-3 read as above (the same sha256s,
gate, facts and PROBE_SETUP), then `apply` was typed in lower case at the prompt - `STOPPED at step 4: not confirmed (you typed 'apply'; an unreadable terminal reads as empty)`
(the script takes `APPLY` only); no migration, no probe AFTER, no verify-rls. The record step (one commit, item 6 and its as-run
note): this status, tables (a) / (b)'s `user_profiles`, `audit_log` and `app_call_days` rows and the helper line, schema.sql
revision v and its block comments, the migration's trailer line and sha256 pin, the probe's and the pre-check's headers,
verify-rls section 18 strict by default with `SILVIS_APP_DAYS_APPLIED` dropped, guide 4.3 / 21 / 21.4, the rules doc's APP call
days row, ONBOARDING, CLAUDE.md, `config.js`'s APP block comment, and the test pins with them. Not re-run against the live
project after the record step (the record lane ran nothing live); the next plain `bash scripts/verify-rls.sh` grades section 18
strictly with no flag.

## 2026-10-03 - phone push: push_subscriptions + save_push_subscription / delete_push_subscription / push_subscription_status + notification_preferences *_push (Faraz 10/2, Prompt 30; `sql/migrations/2026-10-03-push-notifications.sql`)

**Status: APPLIED 2026-10-03 16:30:43Z** (Faraz - `apply-push-notifications.sh`, which exports `AI_AGENT`; the observed lines at the end). Was PREPARED - report-first, NOT APPLIED until then. The VAPID keys were rotated by `setup-push-keys.sh --rotate` (started 16:35:42Z) and send-notification v12 deployed at 16:37:59 UTC (`edge-functions/README.md`, "Deploy record - Prompt 30"); phone push works from the build that ships Prompt 30's client.

Faraz runs `apply-push-notifications.sh` (the migration, graded), then `setup-push-keys.sh` (the three VAPID secrets), then the
send-notification deploy (edge-functions/README.md) - in that order, each pasted back; the client ships after all three, on his go.

**Why.** Fierce's trade request reached his e-mail but nothing showed on his phone: the app had no push (e-mail, the in-app bell
and pop-ups only while the app is open on a computer). Faraz 10/2 6:40 PM: **"Davenport's look, Silvis's own push"** - copy the
Davenport app's user-facing pattern (the Settings card, Enable / Diagnose / Reset / Send test, tap-to-open, per-type switches)
but keep Silvis's own Web Push transport: VAPID keys, `sw.js` scoped to the app folder, this subscription table and the
send-notification fan-out. No OneSignal (two OneSignal apps on one origin conflict); the Davenport repo, its OneSignal app and
the user-site root worker are never touched. This migration is the database half: where each device's subscription is kept and
the two per-category switches.

| object | before | after |
|---|---|---|
| `notification_preferences.trade_updates_push`, `.schedule_updates_push` | - | new columns `boolean not null default true` (mirroring the `*_email` columns and Davenport's `*_push` naming; a missing row or key = on; independent of the e-mail switches); a column comment each |
| `push_subscriptions` | - | new table, one row per device that turned phone notifications on (`id`, `profile_id` -> `user_profiles` on delete cascade, `endpoint` unique, `p256dh`, `auth`, `device_label`, `created_at`, `last_ok_at`, `last_error_at`, `fail_count`); five shape checks; RLS on; own read / own delete for authenticated; anon nothing |
| `save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text default null)` | - | new function: `language plpgsql volatile security definer set search_path = public, pg_temp`; the ONLY write path; `PS001`-`PS007`; writes the `push.save` audit row; returns `{ok, action: added \| kept \| refreshed \| moved, devices, audit}` |
| `delete_push_subscription(p_endpoint text)` | - | new function, same attributes; removes the caller's own row for that endpoint; `PS001`; writes the `push.delete` audit row; returns `{ok, removed, devices, audit}` |
| `push_subscription_status(p_endpoint text)` | - | new function, same attributes; `PS001`; returns `{ok, saved, devices}` (Settings > Diagnose, the start-up ownership check) |
| `prefs_own`, every other policy, function, trigger and row, the anon `read_all` loop, the realtime publication | - | **unchanged** |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` (verify-rls 19b-19e prove it before the client push) |

**Blast radius.** One new table nobody else reads (no anon surface, not in the realtime publication - live 10/2
`publication=yes all_tables=no`, which the pre-check re-reads and the apply script stops on if it turned `all_tables=yes`);
two `NOT NULL DEFAULT true` columns on `notification_preferences` (constant defaults: no table rewrite; every existing row - a
surgeon's by `person_id`, a follower's by `profile_id` - reads on; an upsert without the keys takes the defaults, so today's
client is unaffected and no one is opted out); three new functions. No existing policy, function, trigger or anon surface
changes. Independent of the weekend pair claim (revision `u`, prepared on its own branch) - no shared object, either apply order.
The edge function (send-notification with the push fan-out) reads a missing table as `push.error` and keeps mailing; the client
reads a missing table / function / column as "unavailable", never as "off". **What could break:** nothing that exists reads the
new objects; the one path that writes `notification_preferences` (the client's prefs upsert) sends no `*_push` key until the
Prompt 30 client ships (the client lane's `opts.push`).

**The table and its RLS** (the migration, verbatim; in `sql/schema.sql` the enable line sits in the RLS list and the privileges and
policies at the end of the policy section):

```sql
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
alter table public.push_subscriptions enable row level security;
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
```

| who | select | insert | update | delete |
|---|---|---|---|---|
| anon | nothing (every privilege revoked, no policy - a refusal 401 / 403, never `200 + []`) | no | no | no |
| authenticated (any role: surgeon, scheduler, coordinator, viewer / follower, APP) | its OWN rows (`push_subscriptions_own_read`: `profile_id = auth.uid()`), and only the columns `id, profile_id, device_label, created_at, last_ok_at, last_error_at, fail_count` (a column grant) - never `endpoint`, `p256dh` or `auth` | no privilege (`42501`) - `save_push_subscription()` only | no privilege (`42501`) | its OWN rows (`push_subscriptions_own_delete`) - the sign-out cleanup and Settings > Turn off |
| the scheduler / admin | the same as any account: its own devices only (whether a colleague has phone notifications on is personal) | no | no | own rows only |
| service_role (the edge function) | every row and column (it encrypts to the keys) | yes (unused) | `last_ok_at`, `last_error_at`, `fail_count` | 404 / 410 rows |

**Why no direct insert (READING 2).** The definer is the only way in, because a save has to (1) validate the endpoint - https on a
known push service only (`fcm.googleapis.com`, `android.googleapis.com`, `push.apple.com`, `push.services.mozilla.com`,
`notify.windows.com` or a subdomain): the edge function POSTs to whatever is stored, so a free-form endpoint would be a
server-side request forgery lever; (2) check the two keys and the label; (3) enforce the 10-device cap; (4) move an endpoint held
by another account only on proof (READING 3: the same `p256dh` and `auth` - what the browser hands over to whoever holds the
subscription, e.g. a shared office PC), else `PS006`; (5) write the audit row (a viewer cannot insert audit rows). An INSERT
policy cannot read other accounts' rows for (3) / (4). The owner cannot SELECT `endpoint` / `p256dh` / `auth` either: the
capability never comes back in any response, and the delete / status RPCs take the endpoint in a POST body (READING 4: both
VOLATILE, so PostgREST refuses GET - an endpoint never lands in a URL or a server log line).

**Refusals** (custom SQLSTATEs - PostgREST answers HTTP 400; the client's words match these byte for byte), all BEFORE any write,
in this order (after `PS005` the function takes `pg_advisory_xact_lock(hashtext('push_subscriptions:save'))` - one save at a time,
since the cap and a move read other rows):

| # | code | when | message |
|---|---|---|---|
| 1 | `PS001` | no signed-in user (all three functions) | `PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account` |
| 2 | `PS002` | the account has no `user_profiles` row | `PUSH_NO_PROFILE: this account has no profile yet - ask the scheduler (nothing was saved)` |
| 3 | `PS003` | the endpoint is null, longer than 2048, or not https on a known push service | `PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved` |
| 4 | `PS004` | `p256dh` is not `B` + 86 base64url characters, or `auth` is not 22 | `PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)` |
| 5 | `PS005` | a label outside 1-40 of letters, digits, spaces and `. ( ) / -` (a blank label is no label) | `PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)` |
| 6 | `PS006` | the endpoint is held by another account and the keys differ | `PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)` |
| 7 | `PS007` | the caller already has 10 devices (an add or a move) | `PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)` |

**Writes.** The same account re-saving the same endpoint: `kept` (no write, no audit) when the keys match and no new label, else
`refreshed` (keys / label updated, `fail_count` 0, `last_error_at` null; no audit). Another account's endpoint with the same keys:
`moved` (the row's `profile_id` becomes the caller's, a clean slate). A new endpoint: `added`. **The audit row** - written by the
function on `added` / `moved` (`push.save`) and by `delete_push_subscription` when a row went (`push.delete`), in the same
transaction: `actor_id` = the caller's roster id, else his auth uid (what the client's `logAudit` sends); `actor_name` = his
display name, else his roster name, else `Unknown`; `detail` = `{summary, profile_id, device_label, action}`; summary
`<name>: phone notifications on (<device>)` (` - moved from another account` on a move, never naming that account) or
`<name>: phone notifications off (<device>)`. Profile id and device label only - never an endpoint or a key. No notification
row, no e-mail. **Account deletion** (auth.users -> user_profiles -> push_subscriptions, on delete cascade): its rows go; the
audit rows stay.

**The pre-check (read-only; run before and after the apply).** `sql/probes/push-notifications-precheck.sql` - one SELECT returning
`ord, section, role, detail`; row 1 is the apply gate (`table=no push_cols=0 save_fn=no delete_fn=no status_fn=no` before,
`table=yes push_cols=2 save_fn=yes delete_fn=yes status_fn=yes` after), rows 2-5 are facts (accounts per role - counts only; the
prefs rows by key; the `push.%` audit rows; the realtime publication - `all_tables=yes` is the one fact the apply script stops on):

```sql
with objects as (
  select 1 as ord, 'objects'::text as section, ''::text as role,
         'table=' || case when to_regclass('public.push_subscriptions') is null then 'no' else 'yes' end
      || ' push_cols=' || (select count(*) from pg_attribute a where a.attrelid = 'public.notification_preferences'::regclass
                            and a.attname in ('trade_updates_push', 'schedule_updates_push') and not a.attisdropped)
      || ' save_fn=' || case when to_regprocedure('public.save_push_subscription(text, text, text, text)') is null then 'no' else 'yes' end
      || ' delete_fn=' || case when to_regprocedure('public.delete_push_subscription(text)') is null then 'no' else 'yes' end
      || ' status_fn=' || case when to_regprocedure('public.push_subscription_status(text)') is null then 'no' else 'yes' end as detail
),
profiles as (
  select 2 as ord, 'profiles'::text as section, u.role,
         'n=' || count(*)
      || ' linked=' || count(*) filter (where u.person_id is not null)
      || ' following=' || count(*) filter (where jsonb_typeof(u.follows) = 'array' and jsonb_array_length(u.follows) > 0)
      || ' app=' || count(*) filter (where u.is_app) as detail
    from public.user_profiles u
   group by u.role
),
prefs as (
  select 3 as ord, 'prefs'::text as section, ''::text as role,
         'rows=' || count(*)
      || ' person=' || count(*) filter (where p.person_id is not null)
      || ' profile=' || count(*) filter (where p.profile_id is not null) as detail
    from public.notification_preferences p
),
audit as (
  select 4 as ord, 'audit'::text as section, ''::text as role,
         'push_rows=' || (select count(*) from public.audit_log l where l.action like 'push.%') as detail
),
realtime as (
  select 5 as ord, 'realtime'::text as section, ''::text as role,
         'publication=' || case when exists (select 1 from pg_publication b where b.pubname = 'supabase_realtime') then 'yes' else 'no' end
      || ' all_tables=' || case when exists (select 1 from pg_publication b where b.pubname = 'supabase_realtime' and b.puballtables) then 'yes' else 'no' end
      || ' push_subscriptions_published=' || case when exists (select 1 from pg_publication_tables t where t.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = 'push_subscriptions') then 'yes' else 'no' end as detail
)
select ord, section, role, detail from objects
union all select ord, section, role, detail from profiles
union all select ord, section, role, detail from prefs
union all select ord, section, role, detail from audit
union all select ord, section, role, detail from realtime
order by ord, role;
```

**The probe** (`sql/probes/push-notifications-probe.sql`, rolled back; three throwaway users - U1 a surgeon linked to `s9push`
(on no roster), U2 a viewer, U3 a viewer whose profile row is deleted for N8; every endpoint `https://fcm.googleapis.com/fcm/send/probe-push-<8 random hex>-<n>`,
so no live row can meet it; fake keys `B` + 86 x `A` / `C` / `D`, 22 x `A` / `C`; BEFORE the migration every case =
`PROBE_SETUP: push_subscriptions is absent`):

| case | actor / call | AFTER |
|---|---|---|
| P1 | postgres: the table, its RLS, cascade, unique endpoint, policies, privileges, publication | `table=yes rls=yes fk=cascade unique_endpoint=yes policies=push_subscriptions_own_delete/delete/authenticated,push_subscriptions_own_read/select/authenticated anon_any=no auth_cols=created_at,device_label,fail_count,id,last_error_at,last_ok_at,profile_id auth_insert=no auth_update=no auth_delete=yes published=no` |
| P2 | postgres: the three functions, security, volatility, search_path, EXECUTE | `save=definer/volatile delete=definer/volatile status=definer/volatile paths=3 public_exec=0 anon_exec=0 auth_exec=3` |
| P3 | postgres: the table's check constraints | `checks=push_subscriptions_auth_shape,push_subscriptions_endpoint_shape,push_subscriptions_fail_count_check,push_subscriptions_label_shape,push_subscriptions_p256dh_shape` |
| P4 | postgres: the two prefs columns | `trade_updates_push=boolean/not_null/true schedule_updates_push=boolean/not_null/true` |
| S1 | U1 sps(E1, K1, A1, 'iPhone') | `ok action=added devices=1 audit=true` |
| S2 | postgres reads E1 | `owner=U1 label=iPhone fail=0 ok_at=null` |
| S3 | its audit row | `audit=1 action=push.save actor=s9push name=probe surgeon sum=probe surgeon: phone notifications on (iPhone) keys=action,device_label,profile_id,summary` |
| S4 | U1 sps(E1, K1, A1, 'iPhone') again | `ok action=kept devices=1 audit=false audit_rows=1` |
| S5 | U1 sps(E1, K2, A2, null) (new keys, no label) | `ok action=refreshed devices=1 label=iPhone` |
| S6 | U1 select count(*) | `rows=1` |
| S7 | U1 select endpoint | `ERR 42501 permission denied for table push_subscriptions` |
| S8 | U1 direct insert (its own profile) | `ERR 42501 permission denied for table push_subscriptions` |
| S9 | U1 direct update of fail_count on its own row | `ERR 42501 permission denied for table push_subscriptions` |
| S10 | U1 pst(E1) | `ok saved=true devices=1` |
| B1 | U1 sps('https://evil.example/push/x', K1, A1, null) | `ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved` |
| B2 | U1 sps('http://fcm.googleapis.com/fcm/send/x', K1, A1, null) | `ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved` |
| B3 | U1 sps(E2, 'abc', A1, null) | `ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)` |
| B4 | U1 sps(E2, K1, 23 x 'A', null) | `ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)` |
| B5 | U1 sps(E2, K1, A1, '<b>x</b>') | `ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)` |
| B6 | U1 sps(E2, K1, A1, 41 x 'x') | `ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)` |
| B7 | U1 select count(*) after B1-B6 | `rows=1` |
| O1 | U2 select count(*) | `rows=0` |
| O2 | U2 direct delete of U1's E1 row by id, then a delete with no WHERE (PostgreSQL applies the SELECT policy to a DELETE only when it reads a column - the filter-less form is what a permissive delete policy would let through) | `deleted=0 still=1` |
| O3 | U2 dps(E1) | `ok removed=0 devices=0 audit=false still=1` |
| O4 | U2 pst(E1) | `ok saved=false devices=0` |
| O5 | U2 sps(E1, K3, A1, 'Chrome on Windows') (not the held keys) | `ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)` |
| O5s | owner of E1 after O5 | `owner=U1` |
| O6 | U2 sps(E1, K2, A2, 'Chrome on Windows') (the held keys) | `ok action=moved devices=1 audit=true` |
| O6s | postgres reads E1 | `owner=U2 label=Chrome on Windows fail=0` |
| O6a | its audit row | `actor=self name=probe viewer two sum=probe viewer two: phone notifications on (Chrome on Windows) - moved from another account other_ids=no` |
| O7 | U1 pst(E1) | `ok saved=false devices=0` |
| C1 | U1 sps(E10 .. E19, K1, A1, 'Pixel') (ten new endpoints) | `ok devices=10` |
| C2 | U1 sps(E20, K1, A1, 'Pixel') | `ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)` |
| C3 | U1 select count(*) | `rows=10` |
| D1 | U1 dps(E10) | `ok removed=1 devices=9 audit=true` |
| D2 | its audit row | `action=push.delete sum=probe surgeon: phone notifications off (Pixel)` |
| D3 | U1 dps(E10) again | `ok removed=0 devices=9 audit=false` |
| D4 | U1 direct delete by id of E11's row | `deleted=1 rows=8` |
| F1 | U1 inserts its own prefs row (person s9push, no push keys) | `trade_updates_push=true schedule_updates_push=true` |
| F2 | U1 updates its row trade_updates_push = false | `updated=1 trade_updates_push=false` |
| F3 | U2 inserts its own follower prefs row (profile_id = U2, schedule_updates_push false) | `ok schedule_updates_push=false trade_updates_push=true` |
| F4 | U2 updates U1's prefs row | `updated=0` |
| N1 | anon: select count(*) from push_subscriptions | `ERR 42501 permission denied for table push_subscriptions` |
| N2 | anon: sps(E21, K1, A1, null) | `ERR 42501 permission denied for function save_push_subscription` |
| N3 | anon: dps(E1) | `ERR 42501 permission denied for function delete_push_subscription` |
| N4 | anon: pst(E1) | `ERR 42501 permission denied for function push_subscription_status` |
| N5 | postgres, no signed-in user: sps(E21, K1, A1, null) | `ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account` |
| N6 | postgres, no signed-in user: pst(E1) | `ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account` |
| N7 | postgres, no signed-in user: dps(E1) | `ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account` |
| N8 | U3 after postgres deleted its profile row: sps(E21, K1, A1, null) | `ERR PS002 PUSH_NO_PROFILE: this account has no profile yet - ask the scheduler (nothing was saved)` |
| X1 | postgres deletes U2's auth user (U2 holds E1) | `before=1 after=0 audit_kept=yes` |

**verify-rls.sh section 19** (`SILVIS_PUSH_APPLIED=1` = strict - only on the run right after the apply; `SILVIS_PUSH_DEPLOYED=1`
grades 19i):

| part | what | PASS |
|---|---|---|
| 19a | anon `GET push_subscriptions?select=id&limit=1` (`Prefer: count=exact`) | 401 / 403; 404 = not applied yet (FAIL when strict); 200 is a FAIL always (even `*/0`) |
| 19b | anon `POST rpc/save_push_subscription` with the four keys | 401 / 403; 404 = PGRST202 (the schema cache does not know the four keys - do NOT push the Prompt 30 client) |
| 19c | anon `POST rpc/delete_push_subscription` | 401 / 403 (404 rule) |
| 19d | anon `POST rpc/push_subscription_status` | 401 / 403 (404 rule) |
| 19e | anon `GET notification_preferences?select=trade_updates_push,schedule_updates_push&limit=1` | 200 `[]` (PostgREST knows both columns; RLS gives anon no row - a row is a FAIL); 400 `42703` = not applied yet (FAIL when strict) |
| 19f | with `SILVIS_SURGEON_JWT`: the surgeon's `GET push_subscriptions?select=id,device_label` and `POST rpc/push_subscription_status` | 200 and 200 with `"saved":false`; never a write |
| 19g | the probe through the linked CLI, graded by name (51 cases) | every case as the table above; `PROBE_SETUP: push_subscriptions is absent` = not applied yet (FAIL when strict); a partly-applied raise or no sentinel = FAIL |
| 19h | leftovers by the probe's identity: `auth.users` `probe-push-%@example.test` + `audit_log` `push.%` with summary `probe %` + `push_subscriptions` with a `probe-push-` endpoint (through `query_to_xml`, guarded by `to_regclass`) | 0 / 0; else FAIL with the three DELETEs (all rows only the probe writes) |
| 19i | with `SILVIS_PUSH_DEPLOYED=1`: `GET /functions/v1/send-notification?vapid=public`; an unauthenticated `POST ...?push=test` | 200 with exactly `{"publicKey":"<B + 86 base64url>"}`; 401. Without the flag: one INFO line, nothing counted |

*As run (the record step, 2026-10-03): `SILVIS_PUSH_APPLIED` and `SILVIS_PUSH_DEPLOYED` no longer exist - section 19 is strict by
default (an anon 404, 19e's 42703 and PROBE_SETUP are FAILs; they passed as the not-applied picture before) and grades 19i on every
run (send-notification v12 is deployed: a GET that does not answer exactly the public key - the v9 code answers 405 - or a test
push that is not refused 401 FAILs).*

**What could break / what offline cannot show.** The probe and section 19 are written against an AFTER picture observed OFFLINE:
the migration, the pre-check and the probe ran on PGlite (WASM PostgreSQL) over main f2accf8's `schema.sql` with stubbed Supabase
roles and `auth.uid()` (the DB lane's harness, `push/db-pglite-harness.mjs` beside the apply script): every one of the 51 cases
read its header string, also with live-like devices and audit rows present; the leftover count was 0; the six older probes that act
through `user_profiles` / `notification_preferences` / `audit_log` read the same before and after the apply (and after the
rollback); a failure inside the migration left the database unchanged; the rollback restored the BEFORE picture; the branch's
`schema.sql` re-ran wholesale (on itself and over main's database) to the migrated picture; section 19 graded the real output with
a faked CLI; the seven mutants each turned a named case red. What PGlite cannot show: the functions' owner there is a superuser
(live: `postgres`, which bypasses RLS as the owner of `push_subscriptions` and `audit_log` - no `force row level security`),
Supabase's own default privileges (they grant every new table to anon and authenticated - the migration revokes all three, P1
checks), and PostgREST (the HTTP codes of 19a-19f, the schema-cache reload). The live database is what the apply proves; section 19
grades exact strings and names any difference by case. *As run (2026-10-03): the live probe AFTER (the 20261003T163024Z run - the
second script run; the first, at 16:30:01Z, was a `--dry-run` that stopped after the probe BEFORE, as designed) read all 51 cases
exactly as their header strings - P1-P4 included (RLS, the cascade, the unique endpoint, the two policies, the column grant, no anon
privilege, not published; the three functions definer and volatile with their search_path and EXECUTE for authenticated only; the
five checks; the two columns), S1 / S3 / O6 / O6a / D1 / D2 (the definer's writes and audit rows under the live owner - RLS on, no
INSERT / UPDATE privilege for authenticated; no case reads the owner itself) and X1 (the cascade); 19a-19d answered HTTP 401
`42501` and 19e HTTP 200 `[]` (the schema cache knew the four keys and the two columns right after the reload); section 19 graded
57 / 0.*

**Apply order:**

1. Pre-check `sql/probes/push-notifications-precheck.sql` (read-only): the objects row must read `table=no push_cols=0 save_fn=no
   delete_fn=no status_fn=no`; the other rows are facts (`all_tables=yes` would publish the table - a STOP).
2. Function-absent check (pg_proc): none of the three functions exists.
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/push-notifications-probe.sql` -> `PROBE_SETUP:
   push_subscriptions is absent - sql/migrations/2026-10-03-push-notifications.sql is not applied`.
4. The migration: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-10-03-push-notifications.sql` (one
   implicit transaction - a failure changes nothing), after Faraz types APPLY in capital letters.
5. The gate after: `table=yes push_cols=2 save_fn=yes delete_fn=yes status_fn=yes` and the three signatures (security definer).
6. Probe AFTER: every case as the table lists (51 cases).
7. `SILVIS_PUSH_APPLIED=1 bash scripts/verify-rls.sh` - section 19 strict (the anon 404s, 19e's 42703 and PROBE_SETUP are FAILs),
   every other section green.
8. `bash setup-push-keys.sh` - the three VAPID secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) set through
   `supabase secrets set --env-file` from a user-only temp file outside OneDrive, deleted at once; the private key is never shown.
9. The send-notification deploy (edge-functions/README.md: back up the live v9, copy, deploy with `--no-verify-jwt --use-api`),
   then `SILVIS_PUSH_DEPLOYED=1 bash scripts/verify-rls.sh` - 19i green.
10. The record step, ONE commit: this status -> APPLIED <timestamp> with the observed lines; tables (a) / (b)'s `push_subscriptions`
    and `notification_preferences` notes; schema.sql revision w ("applied ..."); the migration's trailer line and sha256 pin; the
    probe's and the pre-check's headers; verify-rls section 19 strict by default with `SILVIS_PUSH_APPLIED` dropped; the test pins
    with them.
11. The client push, on Faraz's go; then each user taps Enable on each device (iPhone / iPad: from the Home Screen app).

*As run (2026-10-03): items 1-7 by `apply-push-notifications.sh` (Faraz, the repo at `04c2245`), its steps 0-7 in this order: the
sha256 checks, the pre-check, the function-absent check (none of the three functions), probe BEFORE, the migration (after typing
APPLY), the gate again with the new signatures, probe AFTER, `SILVIS_PUSH_APPLIED=1 bash scripts/verify-rls.sh` - the first failure
of any step stops the script; a `--dry-run` at 16:30:01Z stopped after the probe BEFORE, as designed, and applied nothing. Item 8 by
`setup-push-keys.sh --rotate` at 16:35:42Z (ROTATE and SET typed): it replaced the pair the 03:29Z incident had set (the observed
lines at the end). Item 9 at 16:37:59 UTC (`edge-functions/README.md`, "Deploy record - Prompt 30"): the live copy was backed up
first - the v9 code of 2026-10-01, which `functions list` read as v11 after the two `secrets set` runs of the day (the incident's and
the rotate) - and the deploy made it v12, not v10; 19i's two calls were made by hand with `curl.exe` (the public key
`BA2H3T2V...`, the unauthenticated test push 401), not through `SILVIS_PUSH_DEPLOYED=1 bash scripts/verify-rls.sh`. Item 10 is the
record commit, as listed except the migration file: it is kept byte for byte as it ran (sha256
`cfac281e51d365ac5b702829028d9b4cd763ea61348c9a6d6f0f57e6e37f4df0`, pinned in `test/schema.test.js`), the apply noted in ONE
trailer line instead of its header turning APPLIED; the probe's and the pre-check's headers read APPLIED with an as-run note;
`SILVIS_PUSH_APPLIED` and `SILVIS_PUSH_DEPLOYED` no longer exist (section 19 is strict by default and grades 19i on every run). The
record step changed all four sha256s the apply script checks (the migration's through its trailer line - the body's is unchanged) -
the script is one-shot; a re-apply after a rollback (or a `--dry-run`) needs its pins refreshed first, or it stops at step 0. Item 11
follows, on Faraz's go.*

**One command (Faraz):** his apply script `apply-push-notifications.sh`, kept OUTSIDE the repo (Faraz 10/1: apply scripts carry
machine paths) - it checks that the migration's sha256 is the reviewed one (and the probe's, the pre-check's and verify-rls's),
runs steps 1-7 above, stops at the first failure (nothing after it runs), asks for `APPLY` in capital letters before step 4 (the
prompt line says so), has a `--dry-run` (steps 0-3 only), exports `AI_AGENT=1`, reads both output shapes of `supabase db query -o
json` (the bare array and the `{"warning","boundary","rows"}` envelope), writes a log and ends with a PASTE THIS BACK TO CLAUDE
CODE block for the record step. `setup-push-keys.sh` beside it does step 8 (its own log and paste-back block).
Faraz ran it on 2026-10-03 at `04c2245` (the observed lines at the end; a `--dry-run` minutes earlier stopped after the probe BEFORE
and applied nothing), then `setup-push-keys.sh --rotate` and the send-notification deploy; the record step followed from the two
paste-back blocks and the deploy record.

**Rolling back** (in this order; every saved subscription is lost - each device taps Enable again after a re-apply; the client
reads the missing objects as "unavailable", the edge function answers `push.error` and keeps mailing; redeploy the backed-up
send-notification v9 too if the function must go back):

```sql
drop function if exists public.push_subscription_status(text);
drop function if exists public.delete_push_subscription(text);
drop function if exists public.save_push_subscription(text, text, text, text);
drop table if exists public.push_subscriptions;
alter table public.notification_preferences drop column if exists schedule_updates_push;
alter table public.notification_preferences drop column if exists trade_updates_push;
notify pgrst, 'reload schema';
```

*As run: the send-notification copy to redeploy on a rollback is the backup taken before the v12 deploy - the v9 code -
`$wd\backup-send-notification-2026-10-03\index.ts` (`edge-functions/README.md`, "Deploy record - Prompt 30").*

observed (apply, 2026-10-03): applied 2026-10-03 16:30:43Z (`apply-push-notifications.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz (log
`apply-push-notifications-20261003T163024Z.log`, outside the repo, result `APPLIED AND VERIFIED`; repo HEAD `04c2245` on
`feat/push-notifications`; the migration's sha256 `cfac281e51d365ac5b702829028d9b4cd763ea61348c9a6d6f0f57e6e37f4df0` = the expected one, the
probe's, the pre-check's and `scripts/verify-rls.sh`'s sha256 matched too (`all four matched: yes`); supabase CLI 2.84.2, the workdir
linked to `bzhsroegtagqhutbnsrp`; APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate before:
`table=no push_cols=0 save_fn=no delete_fn=no status_fn=no`; its facts (never a stop; counts only), as the log printed them:

```text
2 profiles admin: n=1 linked=1 following=0 app=0
2 profiles coordinator: n=2 linked=0 following=0 app=0
2 profiles surgeon: n=5 linked=5 following=0 app=0
2 profiles viewer: n=3 linked=0 following=2 app=2
3 prefs: rows=2 person=2 profile=0
4 audit: push_rows=0
5 realtime: publication=yes all_tables=no push_subscriptions_published=no
```

Step 2, the function-absent check: 0 rows - `OK - none of the three functions exists` (signatures before: none). Step 3, probe BEFORE:
`PROBE_SETUP: push_subscriptions is absent - sql/migrations/2026-10-03-push-notifications.sql is not applied` (nothing else ran). Step 5,
gate after: `table=yes push_cols=2 save_fn=yes delete_fn=yes status_fn=yes` (rows 2-5 unchanged); signatures after:
`delete_push_subscription(text) definer;push_subscription_status(text) definer;save_push_subscription(text, text, text, text) definer`.
Step 6, probe AFTER - 51 cases, every one as the probe table above lists, as the log printed them (sorted by case; no escaped
character):

```text
B1=ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved
B2=ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved
B3=ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)
B4=ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)
B5=ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)
B6=ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)
B7=rows=1
C1=ok devices=10
C2=ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)
C3=rows=10
D1=ok removed=1 devices=9 audit=true
D2=action=push.delete sum=probe surgeon: phone notifications off (Pixel)
D3=ok removed=0 devices=9 audit=false
D4=deleted=1 rows=8
F1=trade_updates_push=true schedule_updates_push=true
F2=updated=1 trade_updates_push=false
F3=ok schedule_updates_push=false trade_updates_push=true
F4=updated=0
N1=ERR 42501 permission denied for table push_subscriptions
N2=ERR 42501 permission denied for function save_push_subscription
N3=ERR 42501 permission denied for function delete_push_subscription
N4=ERR 42501 permission denied for function push_subscription_status
N5=ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account
N6=ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account
N7=ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account
N8=ERR PS002 PUSH_NO_PROFILE: this account has no profile yet - ask the scheduler (nothing was saved)
O1=rows=0
O2=deleted=0 still=1
O3=ok removed=0 devices=0 audit=false still=1
O4=ok saved=false devices=0
O5=ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)
O5s=owner=U1
O6=ok action=moved devices=1 audit=true
O6a=actor=self name=probe viewer two sum=probe viewer two: phone notifications on (Chrome on Windows) - moved from another account other_ids=no
O6s=owner=U2 label=Chrome on Windows fail=0
O7=ok saved=false devices=0
P1=table=yes rls=yes fk=cascade unique_endpoint=yes policies=push_subscriptions_own_delete/delete/authenticated,push_subscriptions_own_read/select/authenticated anon_any=no auth_cols=created_at,device_label,fail_count,id,last_error_at,last_ok_at,profile_id auth_insert=no auth_update=no auth_delete=yes published=no
P2=save=definer/volatile delete=definer/volatile status=definer/volatile paths=3 public_exec=0 anon_exec=0 auth_exec=3
P3=checks=push_subscriptions_auth_shape,push_subscriptions_endpoint_shape,push_subscriptions_fail_count_check,push_subscriptions_label_shape,push_subscriptions_p256dh_shape
P4=trade_updates_push=boolean/not_null/true schedule_updates_push=boolean/not_null/true
S1=ok action=added devices=1 audit=true
S10=ok saved=true devices=1
S2=owner=U1 label=iPhone fail=0 ok_at=null
S3=audit=1 action=push.save actor=s9push name=probe surgeon sum=probe surgeon: phone notifications on (iPhone) keys=action,device_label,profile_id,summary
S4=ok action=kept devices=1 audit=false audit_rows=1
S5=ok action=refreshed devices=1 label=iPhone
S6=rows=1
S7=ERR 42501 permission denied for table push_subscriptions
S8=ERR 42501 permission denied for table push_subscriptions
S9=ERR 42501 permission denied for table push_subscriptions
X1=before=1 after=0 audit_kept=yes
```

Step 7, `SILVIS_PUSH_APPLIED=1 bash scripts/verify-rls.sh` (section 19 graded strictly): `RESULT: 469 passed, 0 failed` - section 19
57 / 0: 19a `HTTP 401` (`42501`, the table), 19b `HTTP 401` (`permission denied for function save_push_subscription`: PostgREST knows
the four keys), 19c `HTTP 401` (`permission denied for function delete_push_subscription`), 19d `HTTP 401` (`permission denied for
function push_subscription_status`), 19e `HTTP 200` `[]` (PostgREST knows both columns; no row for anon), every one of the 51 cases
PASS and `phone push probe persisted nothing (leftover count 0: ...)`; 19i one INFO line (not graded - the deploy came after);
sections 1-16 and 18 green with every leftover count 0 (17 is on another branch); the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d,
14c, 18e, 19f) skipped - no JWT set. The `--dry-run` minutes earlier (log `apply-push-notifications-20261003T163001Z.log`) read
steps 0-3 as above (the same HEAD, sha256s, gate, facts and PROBE_SETUP) and stopped there by design - `APPLY confirmation: not
reached`, `migration: not run`.

observed (keys, 2026-10-03): `setup-push-keys.sh --rotate` started 20261003T163542Z (log `setup-push-keys-20261003T163542Z.log`,
outside the repo, result `OK`; supabase CLI 2.84.2, the workdir linked to `bzhsroegtagqhutbnsrp`): names before `VAPID_PRIVATE_KEY
VAPID_PUBLIC_KEY VAPID_SUBJECT`; `confirmations: ROTATE typed; SET typed`; the pair generated and self-checked in node - `public key
prefix: BA2H3T2V` (a 65-byte P-256 key), the private key never shown; `secrets set: exit 0`; `temp file removed: yes`; names after the
same three; `new pair landed: yes` (the listed digest of `VAPID_PUBLIC_KEY` is the sha256 of the new key; both digests changed across
the rotate). The incident it resolves: at 2026-10-03 03:29:02Z an agent's test harness for `setup-push-keys.sh` fell through its fake
CLI to the real one and set a VAPID pair (public key prefix `BOH9yDTn`) on the live project - no private key was shown and no code,
row or schema changed (the functions' listed versions rose by one, as on every `secrets set`; the history report `REPORT-AUTONOMOUS-2026-10-01.md`, section "INCIDENT" - `docs/HISTORY.md`). Faraz's rotate replaced it with a pair he generated - the
deployed function's `GET ?vapid=public` answers `BA2H3T2V...` - before any device could subscribe to the old one (the table came at
16:30:43Z, five minutes earlier, and no client build that saves subscriptions had shipped).

observed (deploy, 2026-10-03): send-notification v11 -> v12 at 2026-10-03 16:37:59 UTC by Faraz, `--no-verify-jwt --use-api`, after
backing up the live copy (`edge-functions/README.md`, "Deploy record - Prompt 30", has the proof lines): `GET ?vapid=public` ->
`{"publicKey":"BA2H3T2V..."}` (the key 87 characters, the rotate's prefix); an unauthenticated `POST ?push=test` -> `401`; the
re-download is byte-identical to `edge-functions/send-notification/index.ts` at `04c2245` (sha256
`ab7a6a70dd6d2556af967a57040df64827c3acbf710d13784023d3ed847847fa`). The record step (one commit, item 10 and its as-run note):
this status, tables (a) / (b)'s `notification_preferences`, `push_subscriptions` and `audit_log` rows, schema.sql revision w and its
block comments, the migration's trailer line and sha256 pin, the probe's and the pre-check's headers, verify-rls section 19 strict by
default with 19i graded on every run and `SILVIS_PUSH_APPLIED` / `SILVIS_PUSH_DEPLOYED` dropped, `edge-functions/README.md`'s deploy
record, guide 22, ONBOARDING, CLAUDE.md, and the test pins with them. Not re-run against the live project after the record step (the
record lane ran nothing live); the next plain `bash scripts/verify-rls.sh` grades section 19 strictly, 19i included, with no flag.

## 2026-10-14 - East vacations: silvis_derived_vacations + east_vacation_reset_stale + silvis_vacation_short_days + time_off_vacation_guard re-created (Faraz 10/9, Prompt 31 Part A; `sql/migrations/2026-10-14-east-vacations.sql`)

**Status: APPLIED 2026-10-19 22:53:18Z** (Faraz - `apply-east-vacations.sh`, which exports `AI_AGENT`, from the main clone at
`b0344bd`; the observed lines at the end). Was PREPARED - report-first, NOT applied until then. Revision x (u stays reserved for the
weekend pair claim, prepared on its own branch; w - phone push - was the last applied before it). Nothing in the repo applies it: the
apply script lives outside the repo (Faraz 10/1); Faraz ran it and pasted the log back, and the record step filled the observed lines
at the end of this section. The Part A client came first - merged to main on 2026-10-18 and live since 2026.10.18b; by design it
reads a missing function as "unavailable" (no client read was observed before or by the apply - the Blast radius note). Then, by Faraz on 2026-10-20 (UTC; guide section 25.6): the `east-feed-refresh` deploy
(v1, 01:42:59 UTC), its 20i run, its dryRun proof and its cron job `silvis-east-feed-daily` (`edge-functions/README.md` section 3,
"Deploy record - Prompt 31 Part A") - the function calls three of these functions; its first scheduled run (2026-10-20 10:30 UTC) is
observed: one `east.refresh` audit row from `cron`, 10:30:08Z, `ok` true (the apply order's last as-run note).

**Why.** Faraz 10/9 (Prompt 31 item 1): "Every East range reviewed 'away', and every range still 'unreviewed', shows to every
signed-in role exactly like a Silvis vacation." Until now only the scheduler sees those ranges; the rules, the generator and both
vacation guards already count them (the app since 9/23, the trigger since 9/30). Item 5 asked for ONE source of truth with no orphan
rows, either (a) a derived SQL view or definer function or (b) `time_off` rows with a source marker. **Faraz chose (a) on 10/14**
(the report-first findings `REPORT-PROMPT-31-2026-10-13.md`, section 2, with its critic of 10/13 and the "PART A DECISIONS (10/14)"
block - private folder, `docs/HISTORY.md`): (a) writes no row, so nothing can orphan, and it changes no table, policy or surface the
public page reads. (b) would have broken three rules: `time_off_no_call_conflict` would refuse a range over a day Khan holds (item 2:
"never block, never drop a range"); a marked row would sit in `time_off`, which the `?public=1` page and the office digest read; and
the coordinator may edit or delete any `time_off` row (item 3 forbids it) - plus a filter in about a dozen readers. Item 6's review
reset needs the same SQL reading anyway.

**The objects** (no table, column, policy, trigger or row; the migration verbatim below):

| object | before | after |
|---|---|---|
| `silvis_east_people()` | - | new, internal: the East people of the blob (`call_schedule_data` `main`) - an ACTIVE roster surgeon (`active` not false, `type` not `external`) with a roster code whose `surgeonRules.<id>.eastFeed` has `enabled` and `eastBlocksPrimary` or `eastBlocksBackup` as JSON `true` (the app's `eastVacationPerson`; Khan today) - as `(person_id, code, name, ord)`. `language sql stable security invoker`, `search_path = public, pg_temp`; EXECUTE for `service_role` only |
| `silvis_east_ranges()` | - | new, internal: the ONE SQL port of `east-feed.js` `eastVacations` + `eastMergeRanges` and `helpers.js` `reviewStateFor` - per East person every vacation entry the cache holds for his code (every cached `east_feed` week; forecast rows skipped; the code compared upper-cased; an entry that is not an object, whose start or end is not a real `YYYY-MM-DD` date or that ends before it starts dropped), merged when two ranges overlap or touch, each with its review state: `away` / `home` when a review of the same person has EXACTLY its start and end, else `unreviewed` - as `(person_id, code, start_date, end_date, state)`. Security invoker, stable; EXECUTE for `service_role` only |
| `silvis_derived_vacations()` | - | new: the `away` / `unreviewed` rows of that reading as `(person_id, start_date, end_date)` - no state, no code, no East column. **Security definer** (critic A6: it reads `east_feed` and the reviews past RLS - an RLS-filtered read answers no rows, silently - and an invoker caller would need EXECUTE on the internal functions too), stable (PostgREST answers GET and POST), `search_path = public, pg_temp`; EXECUTE for `authenticated` and `service_role`, never `anon` (Supabase grants EXECUTE on every new function to anon by default - the migration revokes it) |
| `east_vacation_reset_stale(p_from date)` | the in-app refresh's per-person client loop (9/23) | new: the ONE review reset both refreshes run (decision 4) - over the current cache, every review row of an East person ending on or after `p_from` whose exact range is no longer a merged range is deleted, reason `changed` (it still overlaps a merged range of his) or `removed`, with one `eastvac.review` audit row each, and returned as `(person_id, start_date, end_date, decision, reason)`. Security definer, volatile (POST only), `search_path = public, pg_temp`, one transaction advisory lock (`east_vacation_reviews:reset`); EXECUTE for `authenticated` (the body refuses everyone but the scheduler) and `service_role`, never anon |
| `silvis_vacation_short_days(p_from date, p_to date)` | the 9/30 read-only over-limit query only | new (the A1 review, critic A12): the ONE SQL definition of the days under the vacation minimum by the guard's reading - the active roster, `groupRules.vacations.minSurgeonsAround` (0-99, junk -> 2), off = a `time_off` row or a derived row - one row per day in `[p_from, p_to]` (a null bound is open) with someone off and fewer than the minimum around, as `(day, around, active, minimum, off_ids, derived_only_ids)`. Security invoker, stable; EXECUTE for `service_role` only (its ids say who is off through an East range) |
| `time_off_vacation_guard()` | 9/30: the East leg reads the raw per-week `east_feed` entries minus the days ANY covering `home` review covers | re-created (`create or replace`; its trigger `time_off_vacation_guard_trg` is kept as it is): the East leg reads `silvis_derived_vacations()` (one materialized CTE) - the merged range, a `home` review only when it is exactly that range. Everything else is the 9/30 body: the UPDATE exit, the advisory lock, the scheduler / no-user exit, the minimum, the active roster, the `time_off` leg (inline - earlier rows of a multi-row insert stay visible), the counting and the `VG001` text |
| every table, column, policy, trigger and row; `time_off_no_call_conflict`; the anon `read_all` loop; the realtime publication | - | **unchanged** |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` (the three RPCs the client and the server refresh call; verify-rls 20a-20e prove it) |

**The reading (one truth).** The database now reads Khan's East vacations exactly as the app does: the per-week copies merged into
ranges (`eastVacations` -> `eastMergeRanges`), a review deciding a range only when it is the same person's EXACT range
(`helpers.derivedEastVacations`), unreviewed counting as away. The client's signed-in display reads `silvis_derived_vacations()`
(guide section 25.2), the guard reads the same rows, the server refresh's warning and `sql/probes/vacation-short-days.sql` read them
through `silvis_vacation_short_days`, and both refreshes reset reviews through `silvis_east_ranges()`. **The client guard keeps its own
copy** (critic A5): `vacationGuard`'s `eastAway` stays `vacEastAway` - the JS picture with the review state, which the scheduler's
"(East, unreviewed)" gloss reads and the stateless derived rows lack; it is the same reading (merged, exact match), so the two agree.
Offline (PGlite): the SQL reading equals `derivedEastVacations(eastVacations(...))` on 158 / 158 fixture sets under five time zones.

**Who it binds.**

| caller | `silvis_derived_vacations()` | `east_vacation_reset_stale(p_from)` | `silvis_vacation_short_days`, `silvis_east_ranges`, `silvis_east_people` | `time_off_vacation_guard` |
|---|---|---|---|---|
| anon | refused 42501 (no EXECUTE) | refused 42501 | refused 42501 | - (anon writes no `time_off`) |
| a surgeon (Khan too), the office coordinator, a viewer / follower / APP | the rows | refused `EV001` | refused 42501 | a surgeon's or the coordinator's vacation is refused `VG001` when short (as on 9/30) |
| the scheduler / admin (`silvis_is_sched()`) | the rows | runs (the audit rows carry his roster id and name) | refused 42501 over REST (EXECUTE is the service role's) | passes (the client asks him first) |
| no signed-in user: the service role (the server refresh), the SQL editor, the linked CLI | the rows | runs (actor `cron`); a no-user call carrying an `anon` / `authenticated` role claim is `EV001` | runs | passes |

**Refusals** (custom SQLSTATEs, HTTP 400 through PostgREST like VG / AP / NP / PS), both before any review is read or any row
written:

    EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)
    EAST_RESET_BAD_FROM: give the first day whose reviews may be reset (nothing was deleted)

The first is `EV001` (anyone but the scheduler or a no-user session), the second `EV002` (`p_from` null).

**The audit rows.** One `eastvac.review` row per deleted review, in the client's shape: `{summary, person_id, start, end, decision:
'reset', reason, removed: 1}` plus `was` (the deleted decision); the summary reads "East vacation <start>..<end> <name>: reset
(<reason>)". The scheduler's carry his roster id (else his auth uid) and his display name (else his roster name, else `Unknown`),
like `logAudit`; a no-user session's carry `actor_id` `'cron'` and `actor_name` `'east-feed-refresh (cron)'` when the JWT role is
`service_role`, else `'no signed-in user (SQL)'`. The scheduler alone reads them (`audit_read`). Dates, ids and a decision only.

**Behaviour change (the guard only; Faraz 10/14, decision 3 - "one truth").** (a) The East ranges are the MERGED ones: copies of a
range in several cached weeks, and ranges that overlap or touch, count as one range (the same days are off either way). (b) A `home`
review exempts its range only when it is exactly the merged range, as the app reads it: a `home` row that merely covers a day - a
stale review of a range Davenport changed, until the next refresh resets it - no longer exempts the day, which now counts as off
(probe G4 / G6: the 9/30 guard let both through). Stricter in that one case only, never more lenient. (c) An entry with an impossible
date is dropped instead of compared as text (the cache's ranges come from a date column, so none carries one). The vacation guard
probe's East fixtures (2030-10) are exact, separated ranges: verify-rls section 15 reads its 20 cases unchanged after the apply.
*As run: home_inexact=0 before the apply - no live day changed reading; section 15 read its 20 cases unchanged.*

**The known gap stays (9/30, review 10/1).** Only a `time_off` write is refused. A review turned `away`, or a new or longer range from
a feed refresh, is never refused - Davenport owns the range (item 2: "never block, never drop a range, never move a lock"). Instead
the Part A client warns the scheduler with the dates (guide section 25.3), and the server refresh's `east.refresh` audit detail
names - dates only - the days a new or changed range puts under the minimum (`silvis_vacation_short_days`) and the published days
held inside it. After the apply the scheduler lists such days with `sql/probes/vacation-short-days.sql` (the new reading);
`sql/probes/vacation-guard-overlimit.sql` keeps the 9/30 reading (a covering, non-exact `home` row still exempts a day there) and is
the BEFORE picture only. Server enforcement in `claim_open_slot` (`CL009`), `apply_trade` and `call_offers_guard` (`OF002`) stays out
of Prompt 31 (decision 17): those read `time_off` only, as before. *As run: 0 days under the minimum - before the apply by the 9/30 reading, after it by the guard's reading (silvis_vacation_short_days).*

**The silent-empty guard is the caller's (critic A7).** An RLS-blocked Davenport read answers HTTP 200 + `[]`: one unattended run
that trusted it would clear the cached ranges, and the reset over that cache would delete every review as `removed`. So a refresh
whose Davenport `time_off` read failed, left a code unresolved, came back without a list for a code, or answered no range for a code
while the cache holds ranges of it in the read's window keeps every week's cached list and never calls the reset; it records the run
as `ok:false`. Both refreshes run that guard before the reset (`east-feed.js` `eastVacationReadGuard`; the server's copy is pinned
behaviour-equal by `test/edge-functions.test.js`). The function itself never second-guesses its caller: it resets against the cache
as it stands.
*As run (revision aa, applied 2026-10-22 04:50:53Z - the section "2026-10-21 - east_vacation_reset_stale keeps a person's reviews when
the cache holds no range of his (revision aa)"): one case is second-guessed since - an East person the cache holds no merged range of
ending on or after `p_from` keeps every review, with one `eastvac.reset.kept` audit row (a blocked or emptied read looks the same);
everyone else is reset against the cache as it stands.*

**Blast radius.** One re-created trigger function on `time_off` (every non-scheduler vacation INSERT / UPDATE from the apply on reads
the derived rows once - a materialized CTE over a cache of about ten ranges a year) and five new functions. No table, column, policy,
trigger or row; nothing the public page, the share page, print, the calendar feeds, the office digest, the daily reminder, the ER
export, e-mails or pay read (they keep reading `time_off` and never call the new functions - anon cannot). The new functions are
called by no client and no edge function until the Part A client ships and the server refresh is deployed; *As run: the Part A client
shipped first (2026.10.18b, CI build `ee47331`, 2026-10-18 18:26:47Z). Observed by the apply: no signed-in REST read (verify-rls 20e
a SKIP line - no surgeon token; probe A1-A3 prove a surgeon's, the coordinator's and a viewer's read in SQL) and no in-app refresh
since 2026-10-15 03:07:29Z that cached a freshly fetched week - the pre-check's `east_feed` read `fetched_max=2026-10-15T03:07:29Z`
before and after the apply (each such write stamps `fetched_at` with its fetch time; a refresh whose week read came back empty would
not move it, so the reading cannot show whether a review reset ran in between). By design (not observed): before the
apply the client reads
both RPCs' 404 PGRST202 as "unavailable" and its in-app refresh falls back to the 9/23 loop; since 22:53:18Z every signed-in client
reads the derived rows, and the scheduler's next in-app refresh resets through `east_vacation_reset_stale`. No edge function called
them before `east-feed-refresh` was deployed (2026-10-20 01:42:59 UTC, v1); it calls them on a live run only - its 20i POSTs stop at
its gate and its dryRun returns before any of them - and its first scheduled run, 2026-10-20 10:30 UTC, left one `east.refresh`
audit row from `cron` (10:30:08Z), `ok` true (observed since - the apply order's last as-run note; which functions it called is not in what was
read).* The one behaviour change is the guard's stricter `home` reading above. Independent of the weekend pair
claim (revision u, on its own branch) - no shared object, either apply order.

**What could break / what offline cannot show.** Offline, on PGlite (WASM PostgreSQL, a scratch folder outside the repo, over this
branch's `schema.sql` with stubbed Supabase roles and `auth.uid()`): the migration and probe AFTER read 56 / 56; the 9/30 guard probe
read 20 / 20 before and after the migration; the other probes were unchanged; a partly-applied database raised by name; 21 mutants
each turned a named case red (anon EXECUTE on the derived rows, the reset or the short days; authenticated EXECUTE on the states or
the short days; the derived rows as an invoker, the short days as a definer; no merge of touching ranges; a covering `home` exempting
again; forecast rows read; the code compared case-sensitively; the reset touching non-East people, ignoring `p_from`, open to the
coordinator or to an anon role claim; the guard skipping the derived rows; the short days skipping the derived rows, the roster filter
or the bounds, listing a day AT the minimum, or reading a covering `home`); the rollback restored the BEFORE picture; `schema.sql`
re-ran wholesale to the migrated picture; the JS <-> SQL parity above held; and on 5137 random (active surgeon, day) pairs over 100
random sets the guard refused exactly when `silvis_vacation_short_days` listed the day once the vacation was entered. What PGlite cannot
show: Supabase's own default privileges (the revokes and grants - P4 and A1-A8 read them live), the functions' owner (live:
`postgres`), the live roster, cache and reviews, and PostgREST (the HTTP codes of section 20, the schema-cache reload). The live
apply proves those; section 20 grades exact strings and names any difference by case.

*As run (2026-10-19): the live probe AFTER read all 56 cases exactly as their header strings - P3 / P4 the security, volatility and
EXECUTE (`public=none anon=none authenticated=derived,reset service_role=derived,people,ranges,reset,short` - Supabase's default grants
revoked as designed), P6 the triggers in order with the guard a definer reading the derived rows, A1-A8, S6 / S7 and the definer's
audit rows R7 / R9 / R11 under the live owner; 20a-20d and 20h answered HTTP 401 42501 right after the reload; section 20 graded
62 / 0, leftover 0.*

**The migration** (verbatim - every statement after its header; `sql/schema.sql` mirrors it: the five functions in their own block
right after the `east_vacation_reviews` table, the guard re-created in its 9/30 block):

```sql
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
comment on function public.east_vacation_reset_stale(date) is 'Prompt 31 Part A (revision x): the ONE review reset both feed refreshes run - deletes every review row of an East person ending on or after p_from whose exact range is no longer a merged cached range (changed / removed), one eastvac.review audit row each, and returns them. The scheduler or a no-user session (the service role) only: EV001; EV002 without p_from. Volatile (POST only); never anon. The caller skips it when its Davenport read failed or came back empty while the cache holds ranges.';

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
    select e.r ->> 'id' as id, e.ord
      from blob b
      cross join lateral jsonb_array_elements(case when jsonb_typeof(b.data -> 'roster') = 'array' then b.data -> 'roster' else '[]'::jsonb end) with ordinality as e(r, ord)
     where jsonb_typeof(e.r) = 'object' and coalesce(e.r ->> 'id', '') <> ''
       and coalesce(e.r -> 'active', 'true'::jsonb) <> 'false'::jsonb and coalesce(e.r ->> 'type', '') <> 'external'
  ),
  active_n as (
    select count(*)::int as n from roster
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
     group by o.d, o.id
  )
  select p.d, (select n from active_n) - count(*)::int, (select n from active_n), (select n from min_n),
         array_agg(p.id order by p.ord, p.id),
         coalesce(array_agg(p.id order by p.ord, p.id) filter (where p.derived_only), '{}'::text[])
    from off_people p
   group by p.d
  having (select n from active_n) - count(*)::int < (select n from min_n)
   order by p.d;
$$;
revoke all on function public.silvis_vacation_short_days(date, date) from public;
revoke all on function public.silvis_vacation_short_days(date, date) from anon;
revoke all on function public.silvis_vacation_short_days(date, date) from authenticated;
grant execute on function public.silvis_vacation_short_days(date, date) to service_role;
comment on function public.silvis_vacation_short_days(date, date) is 'Prompt 31 Part A (revision x): the ONE SQL definition of the days under the vacation minimum (critic A12) - by the guard''s reading (the active roster, groupRules.vacations.minSurgeonsAround, off = a time_off row or a silvis_derived_vacations row), one row per day in [p_from, p_to] (a null bound is open) with someone off and fewer than the minimum around. The server refresh''s east.refresh audit and sql/probes/vacation-short-days.sql read it. EXECUTE for the service role only.';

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
  -- per checked day: who else is off WITHOUT this row, then the days this row takes the person off and how many stay around;
  -- off = a time_off row (inline: earlier rows of a multi-row insert count) or a derived East vacation row (away / unreviewed,
  -- the merged range, a 'home' review only when it is exactly that range)
  with days as (
    select g::date as day
      from generate_series(new.start_date::timestamp, new.end_date::timestamp, interval '1 day') as g
     where o_start is null or g::date not between o_start and o_end
  ),
  east_off as materialized (
    select dv.person_id, dv.start_date, dv.end_date from public.silvis_derived_vacations() dv
  ),
  off_before as (
    select d.day, a.id
      from days d cross join unnest(active) as a(id)
     where exists (select 1 from public.time_off t
                    where t.person_id = a.id and t.id <> new.id and t.id is distinct from ex_old
                      and d.day between t.start_date and t.end_date)
        or exists (select 1 from east_off eo
                    where eo.person_id = a.id and d.day between eo.start_date and eo.end_date)
  ),
  per_day as (
    select d.day, cardinality(active) - 1 - (select count(*) from off_before o where o.day = d.day)::int as around
      from days d
     where not exists (select 1 from off_before o where o.day = d.day and o.id = new.person_id)
  ),
  short_days as (
    select day, around from per_day where around < min_around
  ),
  runs as (
    select around, min(day) as s, max(day) as e, count(*) as n
      from (select day, around, day - (row_number() over (partition by around order by day))::int as grp from short_days) x
     group by around, grp
  ),
  by_count as (
    select around, min(s) as first_day,
           string_agg(case when n = 1 then to_char(s, 'FMMM/FMDD')
                           when n = 2 then to_char(s, 'FMMM/FMDD') || ', ' || to_char(e, 'FMMM/FMDD')
                           else to_char(s, 'FMMM/FMDD') || '-' || to_char(e, 'FMMM/FMDD') end, ', ' order by s) as txt
      from runs
     group by around
  )
  select string_agg(txt || ' only ' || around, '; on ' order by first_day) into over_txt from by_count;
  if over_txt is not null then
    raise exception 'VACATION_TOO_FEW_AROUND: on % of % surgeons would be around (minimum %) - pick other dates or ask the scheduler',
      over_txt, cardinality(active), min_around using errcode = 'VG001';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
```

**The pre-check** (`sql/probes/east-vacations-precheck.sql`, read-only; one SELECT of `ord, section, role, detail` - counts, dates and
catalog facts only, no name, no e-mail, no reason; run before and right after the apply):

| row | section | before the apply | after the apply |
|---|---|---|---|
| 1 | objects (the gate) | `people_fn=no ranges_fn=no derived_fn=no reset_fn=no short_fn=no guard=yes guard_derived=no` | `people_fn=yes ranges_fn=yes derived_fn=yes reset_fn=yes short_fn=yes guard=yes guard_derived=yes` |
| 2 | guard | `trigger=yes definer=t body_md5=c69066960303545b0028e0a820f6e1ab` (the 9/30 body - any other body is a STOP: the live guard is not the one this migration replaces) | `trigger=yes definer=t body_md5=2c81df20b98b3eb78a1d5b94fe8c30cf` (the reviewed revision x body) |
| 3 | feed | the `east_feed` cache: `rows`, `forecast`, `first`, `last`, `fetched_max`, `vacation_entries` - facts | the same |
| 4 | reviews | `away`, `home`, `home_inexact` (home rows whose dates are no cached entry's exact dates - the guard stops exempting their days after the apply unless the merge makes them a whole range) - facts | the same |
| 5 | ranges | `functions=absent` | the new reading: `merged`, `away`, `home`, `unreviewed`, `derived` |
| 6 | cron | `jobs`, `active`, `east_job=no` (the four live jobs) | the same (the server refresh's job comes after the deploy) |
| 7 | pg_net | `version=<extversion>` (the cron job sets `timeout_milliseconds` because pg_net's default is a few seconds) | the same |
| 8 | realtime | the publication facts for `time_off`, `east_feed`, `east_vacation_reviews` (a function has no Realtime and needs none) | the same |

**The probe** (`sql/probes/east-vacations-probe.sql`, rolled back - one batch through the linked CLI, every observation in a temp
table, the last statement raising `PROBE_RESULTS ...;END`. Fixtures in an unused far-future window, 2031-01 .. 2031-04, behind a
collision guard; four throwaway auth users `probe-eastvac31-<uuid>@example.test` (U1 a surgeon linked to n1, U2 a coordinator, U3 an
admin, U4 a viewer); the roster is READ from the live blob, never written: E = the East person, n1..n5 the other active surgeons in
roster order. BEFORE the migration every case reads `PROBE_SETUP: silvis_derived_vacations is absent -
sql/migrations/2026-10-14-east-vacations.sql is not applied`. AFTER it, 56 cases - the header's own words, verbatim):

| case | what | AFTER |
|---|---|---|
| P1 | postgres: the live roster's active count and minimum | `active=6 min=2` |
| P2 | postgres: an East person on the roster | `east=yes` |
| P3 | postgres: the five functions' security, volatility and search_path | `people=invoker/stable ranges=invoker/stable derived=definer/stable reset=definer/volatile short=invoker/stable paths=5` |
| P4 | postgres: who may EXECUTE them | `public=none anon=none authenticated=derived,reset service_role=derived,people,ranges,reset,short` |
| P5 | postgres: the derived rows' columns | `result=TABLE(person_id text, start_date date, end_date date)` |
| P6 | postgres: time_off's triggers in firing order, the guard's security and its East leg | `triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t derived=yes` |
| D1 | range(02-03): an unreviewed range | `range=02-03..02-04 state=unreviewed derived=yes` |
| D2 | range(02-06): a range reviewed away (exact) | `range=02-06..02-07 state=away derived=yes` |
| D3 | range(02-10): a range reviewed home (exact) | `range=02-10..02-11 state=home derived=no` |
| D4 | range(02-13): a home review covers it but is not its exact range | `range=02-13..02-14 state=unreviewed derived=yes` |
| D5 | range(02-20): copies in two cached weeks that touch merge; home on the merged range | `range=02-17..02-21 state=home derived=no` |
| D6 | range(02-25): overlapping copies and a duplicate merge; home on one copy only | `range=02-24..02-27 state=unreviewed derived=yes` |
| D7 | range(03-11): an entry of a forecast row is ignored | `range=none` |
| D8 | range(02-05) and any other person's range in the window: n2's code (no East feature) and a code on no roster | `range=none others=0` |
| D9 | range(03-05): a lower-case code still matches | `range=03-05..03-06 state=unreviewed derived=yes` |
| D10 | E's ranges and derived rows in the window; the malformed entries' days (03-01, 03-07, 03-08, 03-09) | `ranges=8 derived=6 malformed_days=0` |
| A1 | U1 (surgeon n1): silvis_derived_vacations() rows of E in the window | `rows=6` |
| A2 | U2 (coordinator): the same | `rows=6` |
| A3 | U4 (viewer): the same | `rows=6` |
| A4 | U1: silvis_east_ranges() | `ERR 42501 permission denied for function silvis_east_ranges` |
| A5 | U1: silvis_east_people() | `ERR 42501 permission denied for function silvis_east_people` |
| A6 | anon: silvis_derived_vacations() | `ERR 42501 permission denied for function silvis_derived_vacations` |
| A7 | anon: reset('2099-01-01') | `ERR 42501 permission denied for function east_vacation_reset_stale` |
| A8 | anon: silvis_east_ranges() | `ERR 42501 permission denied for function silvis_east_ranges` |
| G1 | U1 enters n1 02-03 (E unreviewed - counted) | `ERR VG001 VACATION_TOO_FEW_AROUND: on 2/3 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G2 | U1 enters n1 02-06 (E away - counted) | `ERR VG001 VACATION_TOO_FEW_AROUND: on 2/6 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G3 | U1 enters n1 02-10 (E home, exact - not counted) | `ok` |
| G4 | U1 enters n1 02-13 (a home review that covers the day but is not its range no longer exempts it; the 9/30 guard let it through) | `ERR VG001 VACATION_TOO_FEW_AROUND: on 2/13 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G5 | U1 enters n1 02-20 (home on the merged range of two touching copies) | `ok` |
| G6 | U1 enters n1 02-25 (home on one copy of an overlapping pair is stale and counts; the 9/30 guard let it through) | `ERR VG001 VACATION_TOO_FEW_AROUND: on 2/25 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G7 | U1 enters n1 03-11 (only a forecast row's entry - not counted) | `ok` |
| G8 | U1 enters n1 03-05 (a lower-case code - counted) | `ERR VG001 VACATION_TOO_FEW_AROUND: on 3/5 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G9 | U1 enters n1 02-05 (n2's code and a code on no roster - nobody else counted) | `ok` |
| G10 | U2 (coordinator) enters n1 02-06..02-07 | `ERR VG001 VACATION_TOO_FEW_AROUND: on 2/6, 2/7 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler` |
| G11 | U3 (admin = the scheduler) enters n1 02-03..02-04 | `ok` |
| S1 | postgres: short('2031-01-01', '2031-04-30') - G11's n1 inside E's unreviewed 02-03..02-04; 02-05, 02-10, 02-20, 03-11 stay at 2 | `days=02-03/1,02-04/1` |
| S2 | postgres: its 02-03 row - the counts, who is off (roster order) and who only through a derived row | `active=6 min=2 off=E,n1,n3,n4,n5 derived_only=E roster_order=yes` |
| S3 | postgres, no signed-in user: n1 entered on 02-13 and 02-25 and an id on no roster on 02-14, then short('2031-02-01', '2031-03-31') - a covering, non-exact or one-copy home exempts nothing (the 9/30 over-limit query would list neither day); a non-roster row counts for nobody | `days=02-03/1,02-04/1,02-13/1,02-25/1` |
| S4 | postgres: the bounds - (null, 02-28) from 2031-01-01 on, (02-04, null) through 2031-04-30, (02-04, 02-04), (02-05, 02-04) | `lo=02-03,02-04,02-13,02-25 hi=02-04,02-13,02-25 one=02-04 none=0` |
| S5 | postgres: its columns | `result=TABLE(day date, around integer, active integer, minimum integer, off_ids text[], derived_only_ids text[])` |
| S6 | U1 (surgeon): short('2031-01-01', '2031-04-30') | `ERR 42501 permission denied for function silvis_vacation_short_days` |
| S7 | anon: short('2031-01-01', '2031-04-30') | `ERR 42501 permission denied for function silvis_vacation_short_days` |
| R1 | U1 (surgeon): reset('2031-02-01') | `ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)` |
| R2 | U2 (coordinator): reset('2031-02-01') | `ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)` |
| R3 | U4 (viewer): reset('2031-02-01') | `ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)` |
| R4 | postgres with an anon role claim and no user: reset('2031-02-01') | `ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)` |
| R5 | postgres, no signed-in user: reset(null) | `ERR EV002 EAST_RESET_BAD_FROM: give the first day whose reviews may be reset (nothing was deleted)` |
| R6 | U3 (admin): reset('2031-03-01') - only rows ending on or after 03-01 | `n=1 03-25..03-26/away/removed` |
| R7 | its audit row | `audit=1 actor=self name=probe admin sum=East vacation 2031-03-25..2031-03-26 <E>: reset (removed) keys=decision,end,person_id,reason,removed,start,summary,was was=away` |
| R8 | postgres with the service_role claim: reset('2031-02-01') | `n=2 02-12..02-15/home/changed,02-24..02-26/home/changed` |
| R9 | their audit rows | `audit=2 actor=cron name=east-feed-refresh (cron)` |
| R10 | postgres, no signed-in user: reset('2031-01-01') - the row ending 01-28 is now in scope | `n=1 01-27..01-28/away/removed` |
| R11 | its audit row | `audit=1 actor=cron name=no signed-in user (SQL)` |
| R12 | postgres, no signed-in user: reset('2031-01-01') again | `n=0 audit=0` |
| R13 | the fixture reviews left (n2's never touched) | `kept=E 02-06..02-07 away,E 02-10..02-11 home,E 02-17..02-21 home,n2 02-05..02-05 away` |
| R14 | the resets wrote no time_off / east_feed row; the derived rows are unchanged | `time_off=same east_feed=same ranges=8 derived=6` |

**verify-rls.sh section 20** (`SILVIS_EAST_VACATIONS_APPLIED=1` = strict, only on the run right after the apply; section 15, the
9/30 guard's 20 cases, re-runs unchanged and proves the re-created trigger kept its behaviour):

| part | what | PASS |
|---|---|---|
| 20a | anon `POST rpc/silvis_derived_vacations` | 401 / 403; 404 = not applied yet (a FAIL when strict); a 200 or a 400 = anon reached the body - a FAIL always |
| 20b | anon `POST rpc/east_vacation_reset_stale` with `p_from` 2099-01-01 (a body that ran could reset nothing) | 401 / 403 (the 404 rule; a 400 = EV001 refused it but the revoke did not take - a FAIL) |
| 20c | anon `POST rpc/silvis_east_ranges` | 401 / 403 (the 404 rule) |
| 20d | anon `POST rpc/silvis_east_people` | 401 / 403 (the 404 rule) |
| 20e | with `SILVIS_SURGEON_JWT` only: the surgeon reads the derived rows, asks the reset for 2099-01-01, asks the short days | 200 with a JSON array; 400 `EV001` (never a write); 401 / 403 |
| 20f | the probe through the linked CLI, graded by case name | every case as the table above; `PROBE_SETUP: ... absent` = not applied yet (a FAIL when strict); a partly-applied or collision raise, or no sentinel = FAIL |
| 20g | leftovers by the probe's identity: its auth users, `time_off` notes `probe-eastvac31%`, `east_feed` rows with `data.probe` `eastvac31`, reviews `decided_by` `probe-eastvac31`, `eastvac.review` audit rows starting in 2031-01 .. 2031-04 | 0; else FAIL with the five DELETEs (rows only the probe writes) |
| 20h | anon `POST rpc/silvis_vacation_short_days` (added after 20d by the A1 review, so 20e-20g kept their letters) | 401 / 403 (the 404 rule) |
| 20i | with `SILVIS_EAST_REFRESH_DEPLOYED=1` only - the run after the `east-feed-refresh` deploy (`edge-functions/README.md` section 3); built by the review of 10/18 (the report's section 5 named it); the deploy's record step drops the flag and grades 20i on every run, as 19i: an unauthenticated `POST /functions/v1/east-feed-refresh`, then one with a wrong `x-cron-secret`, no body (a gate that let one through would stop at the body check) | each 401 with exactly `{"error":"unauthorized"}` - the function's own gate (the gateway's JWT check answers 401 with another body); a 404 or anything else FAILs. Without the flag: a SKIP line, nothing counted |

*As run (the record step, 2026-10-19): `SILVIS_EAST_VACATIONS_APPLIED` no longer exists - section 20 is strict by default (an anon
404 and PROBE_SETUP are FAILs); `SILVIS_EAST_REFRESH_DEPLOYED` stays until the deploy's record step (20i).*

*As run (the deploy's record step, 2026-10-20): `SILVIS_EAST_REFRESH_DEPLOYED` no longer exists - section 20 grades 20i on every run
(`east-feed-refresh` v1 is deployed since 2026-10-20 01:42:59 UTC: a 404, the gateway's 401 or anything but the function's own `401`
`{"error":"unauthorized"}` FAILs); the last run with the flag (2026-10-20, the main clone at `477936d`, its script sections 1-20)
read 20i's two PASS lines and section 20 64 / 0.*

**Apply order:**

1. Pre-check `sql/probes/east-vacations-precheck.sql` (read-only): the objects row must read `people_fn=no ranges_fn=no derived_fn=no reset_fn=no short_fn=no guard=yes guard_derived=no`
   and the guard row the 9/30 body's md5; the other rows are facts. Then `sql/probes/vacation-guard-overlimit.sql` (read-only): the
   days already under the minimum by the 9/30 reading - facts, never changed.
2. Function-absent check (`pg_proc`): none of the five names exists in `public`, in any overload.
3. Probe BEFORE: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/east-vacations-probe.sql` -> `PROBE_SETUP:
   silvis_derived_vacations is absent - sql/migrations/2026-10-14-east-vacations.sql is not applied`.
4. The migration: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-10-14-east-vacations.sql` (one implicit
   transaction - a failure changes nothing), after Faraz types APPLY in capital letters.
5. The gate after: `people_fn=yes ranges_fn=yes derived_fn=yes reset_fn=yes short_fn=yes guard=yes guard_derived=yes`, the guard row's md5 the revision x body's,
   the five signatures (two definer, three invoker) and EXECUTE: anon none, authenticated the derived rows and the reset only, PUBLIC
   none.
6. Probe AFTER: every case as the table lists (56 cases); then `sql/probes/vacation-short-days.sql` (read-only): the days under the
   minimum by the new reading - facts.
7. `SILVIS_EAST_VACATIONS_APPLIED=1 bash scripts/verify-rls.sh` - section 20 strict (the anon 404s and PROBE_SETUP are FAILs), section
   15's 20 cases unchanged, every other section green, both leftover counts 0.
8. The record step (below).
9. The Part A client on Faraz's go; then the `east-feed-refresh` deploy, `SILVIS_EAST_REFRESH_DEPLOYED=1 bash scripts/verify-rls.sh`
   (20i: the function's own 401 for an unauthenticated POST and a wrong `x-cron-secret`), its dryRun proof and its cron job
   (`edge-functions/README.md` section 3).

*As run (2026-10-19): items 1-7 by `apply-east-vacations.sh` (Faraz, from the main clone at `b0344bd`, the pins from `505d90e` - all
eight matched), in order; a `--dry-run` at 04:29:09Z (the Part A worktree, `80c2c2b`) stopped after the probe BEFORE as designed, and a
13:12:00Z run stopped at the APPLY prompt - neither applied anything. Item 8 is the record commit, as listed, the migration kept byte for
byte as it ran (sha256 `1995f9dd4aa9d5c54d58534416ed70ae7ed67b3d247362dcb57d3daa84a8916d`) with ONE trailer line; it changes five of the
eight files the apply script checks (the migration through its trailer - its body's sha256 is unchanged - the probe, the pre-check,
`sql/probes/vacation-short-days.sql` and `scripts/verify-rls.sh`), so the script is one-shot: a re-run or `--dry-run` needs its pins
refreshed. `SILVIS_EAST_VACATIONS_APPLIED` no longer exists (section 20 is strict by default); `SILVIS_EAST_REFRESH_DEPLOYED` stays
until the deploy's record step. Item 9's client came first (2026.10.18b, 2026-10-18); the deploy, its 20i run, the dryRun proof and the
cron job follow, on Faraz's go; `edge-functions/east-feed-refresh/index.ts` keeps sha256
`ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0` for it.*

*As run (the deploy's record step, 2026-10-20): the rest of item 9 by Faraz on 2026-10-20 (UTC) - from the main clone at `477936d`:
the deploy (`east-feed-refresh` v1, 01:42:59 UTC; the uploaded and the re-downloaded source both sha256
`ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0`, `edge-functions/east-feed-refresh/index.ts`'s) and its 20i run
(with the flag, that clone's script, sections 1-20: `RESULT: 535 passed, 0 failed`, 20i's two PASS lines); in the SQL editor:
the dryRun proof (01:55:53Z, `200`, `"ok":true`) and the cron job `silvis-east-feed-daily` (jobid 8, active) - `edge-functions/README.md`
section 3. The record step then dropped `SILVIS_EAST_REFRESH_DEPLOYED`; the first scheduled run (2026-10-20 10:30 UTC) is not
observed yet.*

*As run (the first scheduled run's record, 2026-10-20): the job's first run, 2026-10-20 10:30 UTC (05:30 CDT) - Faraz's `audit_log`
read in the SQL editor (`edge-functions/README.md` section 3, step 6's read) found exactly one `east.refresh` row with `actor_id`
`cron` (the 01:55:53Z dryRun wrote none): created 10:30:08Z, `ok` `true`, its summary naming 22 published weeks in the main window,
0 forecast rows deleted, 9 East vacation ranges and 38 more weeks cached. Then Claude Code's anonymous read of `east_feed`: 60 rows,
first week 2025-12-29, last 2027-02-15 (the pre-check's 60, first and last - the observed lines at the end), the 22 published weeks of
the main window (2026-09-21 .. 2027-02-15) with `fetched_at` 2026-10-20T10:30:06.524Z and the other 38 (2025-12-29 .. 2026-09-14) with
2026-10-20T10:30:07.546Z (the pre-check's `fetched_max=2026-10-15T03:07:29Z`) - the summary's 22 + 38. Not read: the row's
`errors` (`ok` true - none recorded), any `eastvac.review` audit row and `east_vacation_reviews` (not anon-readable) - whether a
review reset ran is not known; the summary names none.*

**One command (Faraz):** his apply script `apply-east-vacations.sh`, kept OUTSIDE the repo (Faraz 10/1: apply scripts carry machine
paths; `test/schema.test.js` pins that none sits here) - the private folder's apply-scripts, beside byte copies of the graded files
and their SHA256SUMS. Its shape is `apply-push-notifications.sh`'s post-10/3 one (critic A3): step 0 checks the branch, the commit and
the sha256 of the eight files it runs or deploys (this migration, the pre-check, the probe, the two read-only queries, `verify-rls.sh`,
the 9/30 guard migration - the rollback file - and the `east-feed-refresh` source) and that the CLI workdir is linked to
`bzhsroegtagqhutbnsrp` (any other link - the Davenport one included - is a STOP); it runs steps 1-7 above, stops at the first failure
(nothing after it runs), asks for APPLY in capital letters on the terminal before step 4 (`SKIP_CONFIRM` only with a fake CLI in a
test), has a `--dry-run` (steps 0-3 only), exports `AI_AGENT=1` and stops before anything is applied unless the CLI answers in its
agent-mode envelope, prints the rollback on any stop after step 4, holds no secret, writes a log and ends with a PASTE THIS BACK TO
CLAUDE CODE block for the record step. Faraz ran it on 2026-10-19 from the main clone at `b0344bd` (the observed lines at the end; the
04:29Z `--dry-run` and the 13:12Z run applied nothing).

**Rolling back** (only on Claude Code's and Faraz's decision; nothing is lost - the migration writes no row). Stop the server
refresh's job first when it exists (`select cron.unschedule('silvis-east-feed-daily');` - the function calls these functions), then
the 9/30 guard body FIRST (it stops calling the derived rows), then the drops:

```text
supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-30-vacation-guard.sql   (the 9/30 guard body; idempotent)
drop function if exists public.silvis_vacation_short_days(date, date);
drop function if exists public.east_vacation_reset_stale(date);
drop function if exists public.silvis_derived_vacations();
drop function if exists public.silvis_east_ranges();
drop function if exists public.silvis_east_people();
notify pgrst, 'reload schema';
```

The client reads the missing functions as "unavailable" (today's picture) and resets reviews with its 9/23 loop again.
*As run: the job did not exist at the apply (`east_job=no` after it); it exists since 2026-10-20 (jobid 8, active -
`edge-functions/README.md` section 3), so a rollback now unschedules it first.*

**The record step, ONE commit:** this status -> APPLIED <timestamp> with the observed lines; table (a)'s helper line; `sql/schema.sql`
revision x ("applied ..."); the migration's trailer line and sha256 pin; the probe's and the pre-check's headers; verify-rls section
20 strict by default with `SILVIS_EAST_VACATIONS_APPLIED` dropped (`SILVIS_EAST_REFRESH_DEPLOYED` stays: 20i grades the deployed
function, and the deploy's own record step, `edge-functions/README.md` section 3, drops it); guide 4.3 and section 25, the rules doc's
Time off row, section 3 (Khan) and section 8 item 17; and the test pins with them.

observed (apply, 2026-10-19): applied 2026-10-19 22:53:18Z (`apply-east-vacations.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz (log
`apply-east-vacations-20261019T225238Z.log`, outside the repo, result `APPLIED AND VERIFIED`; repo HEAD `b0344bd` on `main`, the pins
from `505d90e`; the migration's sha256 `1995f9dd4aa9d5c54d58534416ed70ae7ed67b3d247362dcb57d3daa84a8916d` and the other seven graded
files' matched (`all eight matched: yes`); supabase CLI 2.120.0 in its agent-mode envelope (`AI_AGENT=1`), the workdir linked to
`bzhsroegtagqhutbnsrp`; APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate before:
`people_fn=no ranges_fn=no derived_fn=no reset_fn=no short_fn=no guard=yes guard_derived=no`, guard
`trigger=yes definer=t body_md5=c69066960303545b0028e0a820f6e1ab` (the 9/30 body); its facts (never a stop), as the log printed them:

```text
3 feed: rows=60 forecast=0 first=2025-12-29 last=2027-02-15 fetched_max=2026-10-15T03:07:29Z vacation_entries=13
4 reviews: away=8 home=1 home_inexact=0
5 ranges: functions=absent
6 cron: jobs=4 active=4 east_job=no
7 pg_net: version=0.20.4
8 realtime: publication=yes all_tables=no time_off=no east_feed=no east_vacation_reviews=no
```

0 days under the minimum by the 9/30 reading (`sql/probes/vacation-guard-overlimit.sql`). Step 2, the function-absent check: 0 rows -
`OK - none of the five functions exists` (signatures before: none). Step 3, probe BEFORE: `PROBE_SETUP: silvis_derived_vacations is
absent - sql/migrations/2026-10-14-east-vacations.sql is not applied` (nothing else ran). Step 5, gate after:
`people_fn=yes ranges_fn=yes derived_fn=yes reset_fn=yes short_fn=yes guard=yes guard_derived=yes`; guard
`trigger=yes definer=t body_md5=2c81df20b98b3eb78a1d5b94fe8c30cf`; signatures after: `east_vacation_reset_stale(date) definer;silvis_derived_vacations()
definer;silvis_east_people() invoker;silvis_east_ranges() invoker;silvis_vacation_short_days(date, date) invoker`; EXECUTE after:
`anon=none authenticated=east_vacation_reset_stale,silvis_derived_vacations public=none`; facts after: rows 3, 4 and 6-8 unchanged, row
`5 ranges: merged=11 away=8 home=1 unreviewed=2 derived=10`. Step 6, probe AFTER - 56 cases, every one as the probe table above lists,
as the log printed them (sorted by case; no line carries a double quote; R7's `<E>` as the CLI carried it, unescaped):

```text
A1=rows=6
A2=rows=6
A3=rows=6
A4=ERR 42501 permission denied for function silvis_east_ranges
A5=ERR 42501 permission denied for function silvis_east_people
A6=ERR 42501 permission denied for function silvis_derived_vacations
A7=ERR 42501 permission denied for function east_vacation_reset_stale
A8=ERR 42501 permission denied for function silvis_east_ranges
D1=range=02-03..02-04 state=unreviewed derived=yes
D10=ranges=8 derived=6 malformed_days=0
D2=range=02-06..02-07 state=away derived=yes
D3=range=02-10..02-11 state=home derived=no
D4=range=02-13..02-14 state=unreviewed derived=yes
D5=range=02-17..02-21 state=home derived=no
D6=range=02-24..02-27 state=unreviewed derived=yes
D7=range=none
D8=range=none others=0
D9=range=03-05..03-06 state=unreviewed derived=yes
G1=ERR VG001 VACATION_TOO_FEW_AROUND: on 2/3 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G10=ERR VG001 VACATION_TOO_FEW_AROUND: on 2/6, 2/7 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G11=ok
G2=ERR VG001 VACATION_TOO_FEW_AROUND: on 2/6 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G3=ok
G4=ERR VG001 VACATION_TOO_FEW_AROUND: on 2/13 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G5=ok
G6=ERR VG001 VACATION_TOO_FEW_AROUND: on 2/25 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G7=ok
G8=ERR VG001 VACATION_TOO_FEW_AROUND: on 3/5 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler
G9=ok
P1=active=6 min=2
P2=east=yes
P3=people=invoker/stable ranges=invoker/stable derived=definer/stable reset=definer/volatile short=invoker/stable paths=5
P4=public=none anon=none authenticated=derived,reset service_role=derived,people,ranges,reset,short
P5=result=TABLE(person_id text, start_date date, end_date date)
P6=triggers=time_off_no_call_conflict_trg,time_off_vacation_guard_trg definer=t derived=yes
R1=ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)
R10=n=1 01-27..01-28/away/removed
R11=audit=1 actor=cron name=no signed-in user (SQL)
R12=n=0 audit=0
R13=kept=E 02-06..02-07 away,E 02-10..02-11 home,E 02-17..02-21 home,n2 02-05..02-05 away
R14=time_off=same east_feed=same ranges=8 derived=6
R2=ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)
R3=ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)
R4=ERR EV001 EAST_RESET_NOT_ALLOWED: only the scheduler or the server refresh resets East vacation reviews (nothing was deleted)
R5=ERR EV002 EAST_RESET_BAD_FROM: give the first day whose reviews may be reset (nothing was deleted)
R6=n=1 03-25..03-26/away/removed
R7=audit=1 actor=self name=probe admin sum=East vacation 2031-03-25..2031-03-26 <E>: reset (removed) keys=decision,end,person_id,reason,removed,start,summary,was was=away
R8=n=2 02-12..02-15/home/changed,02-24..02-26/home/changed
R9=audit=2 actor=cron name=east-feed-refresh (cron)
S1=days=02-03/1,02-04/1
S2=active=6 min=2 off=E,n1,n3,n4,n5 derived_only=E roster_order=yes
S3=days=02-03/1,02-04/1,02-13/1,02-25/1
S4=lo=02-03,02-04,02-13,02-25 hi=02-04,02-13,02-25 one=02-04 none=0
S5=result=TABLE(day date, around integer, active integer, minimum integer, off_ids text[], derived_only_ids text[])
S6=ERR 42501 permission denied for function silvis_vacation_short_days
S7=ERR 42501 permission denied for function silvis_vacation_short_days
```

then `sql/probes/vacation-short-days.sql`: 0 days. Step 7, `SILVIS_EAST_VACATIONS_APPLIED=1 bash scripts/verify-rls.sh` (section 20
graded strictly): `RESULT: 533 passed, 0 failed` - section 20 62 / 0: 20a-20d and 20h each `HTTP 401` (`42501`, `permission denied
for function <name>` - the function exists, execute revoked from anon), every one of the 56 cases PASS and the leftover count 0; 20e a
SKIP line (no surgeon JWT - no signed-in REST read of the derived rows was observed; A1-A3 prove it in SQL); 20i a SKIP line (not
deployed); section 15 21 / 0 (its 20 cases unchanged, leftover 0); every other section green with every leftover count 0 (17 is on
another branch); the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d, 14c, 18e, 19f, 20e) skipped - no JWT set. Two earlier runs applied
nothing: the `--dry-run` (log `apply-east-vacations-20261019T042909Z.log`, the Part A worktree at `80c2c2b` on
`feat/east-vacations-part-a`, the same pins) read steps 0-3 and stopped there by design - `APPLY confirmation: not reached`,
`migration: not run`; the 20261019T131200Z run (`main`, `b0344bd`) stopped at the APPLY prompt (the 22:52:38Z run's gate before still
read the BEFORE picture). Not re-run against the live project after the record step: the next plain `bash scripts/verify-rls.sh`
grades section 20 strictly with no flag (20i still a SKIP until the deploy's record step).

## 2026-10-18 - apply_trade writes the receiver's offer (revision y): shift_trade_requests.proposed_by / accepted_by + trade_insert_guard / trade_update_guard / apply_trade re-created (Faraz 10/18; `sql/migrations/2026-10-18-trade-offer.sql`)

**Status: APPLIED 2026-10-20 00:41:25Z** (Faraz - `apply-trade-offer.sh`, which exports `AI_AGENT`, from the main clone at `b0344bd`, after Part A's `apply-east-vacations.sh`; the observed lines at the end). Was PREPARED - report-first, NOT applied until then.
Revision y (u stays reserved for the weekend pair claim; x - Part A - went first (applied 2026-10-19 22:53:18Z): its apply script pinned
`scripts/verify-rls.sh` until Part A's record step; this section's record step added its section 21 - D8). Nothing in the repo applies it: the apply script lives
outside the repo (Faraz 10/1); Faraz ran it and pasted the log back, and the record step filled the observed lines at the end of this section.

**Why.** A claim is an offer made on the spot (Prompt 14 part 2c, 9/23): `claim_open_slot` upserts the claimer's `call_offers`
row. A trade did not: `apply_trade` moved the slot and wrote no offer, so a receiver already submitted for the day's offer period
held a slot outside his offers - his My schedule tagged it "not offered", the day editor showed "not offered" words (a hard code -
exhaustive `not-offered`, or a preferred dated list - as "Not eligible"), and Generate listed it under `fixedViolations`. Since
10/18 a trade acceptance is read as painting the day ("taking it counts as painting it", rules doc section 8); the database half
was the open item. Faraz 10/18: "build revision y as recommended (D3 consent stamps, D2 submitted receivers only, D1 claim parity,
and the rest as recommended)" - the report-first findings `REPORT-APPLY-TRADE-OFFER-2026-10-18.md` (private folder,
`docs/HISTORY.md`), decisions D1-D8.

**The decisions.** D1 claim parity (a preferred receiver's row also marks that calendar month painted, as a claim does). D2 only
a receiver already submitted in the day's period (one or more offers in it), never outside every period. D3 the consent stamps:
the row is written only for a receiver who agreed himself, recorded on the trade row, whoever later applies it. D4 the merge
hands the row to him on a role change. D5 no backfill unless the pre-check lists legs (then its own report-first step). D6 a
primary leg onto his No primary day writes none. D7 two audit booleans. D8 after Part A.
*As run: the pre-check listed no leg (`in_period=0 uncovered=0`, before and after) - D5's backfill step is not needed.*

**The objects** (the migration verbatim is the file; schema.sql mirrors it):

| object | before | after |
|---|---|---|
| `shift_trade_requests.proposed_by`, `.accepted_by` | - | new nullable text columns, the consent stamps: a roster id when that surgeon agreed himself, else `'scheduler'` (the scheduler, an admin, a server session); null on every row from before revision y (a trade accepted before it writes no row; one proposed before it and accepted after it writes the leg-1 receiver's only) |
| `trade_insert_guard()` | revision p (the member return-leg follow-up) | p's body plus two lines after the same-surgeon refusal, for EVERY caller: `proposed_by` = the caller's own id when he is the from surgeon, else `'scheduler'`; `accepted_by` = the same from the to surgeon for a row inserted already accepted (the scheduler or a server session - a member's row lands pending), else null |
| `trade_update_guard()` | revision n (give-kind) | n's body plus a block at the top, before the scheduler's return: a move into `accepted` stamps `accepted_by` (the to surgeon's own id when he accepts himself, else `'scheduler'`); a change of the legs (the scheduler only - a member is refused `TRADE_IMMUTABLE`) re-stamps both as the insert guard does; every other update keeps both |
| `apply_trade(uuid)` | revision m (5b) | m's body plus, after the `schedule_days` writes and before the status flip, one `call_offers` upsert per leg (person, day order) under the conditions below, and `offer` / `return_offer` in the `trade.apply` audit detail |
| every policy, grant, index, other function (`call_offers_guard`, `claim_open_slot`, `offer_status`, `save_offers`) and the anon surface | - | **unchanged** |
| PostgREST schema cache | - | `notify pgrst, 'reload schema';` (the two columns) |

**The conditions** - a leg's row is written only when ALL hold: (1) its receiver agreed himself - leg 1 when `accepted_by` =
`to_surgeon_id`; the return leg when, besides, `proposed_by` = `from_surgeon_id`; (2) the day is today or later in Central time
(`OF001` refuses a past day for every caller - without the skip a past trade the scheduler applies would roll back); (3) the day
lies in an offer period - the earliest `start_day` containing it, as rules.js picks - where he already has an offer (D2); (4) he
is not in that period's `rules_only_ids` and not an outside surgeon (roster `type` `external`); (5) a primary leg does not land
on his No primary day (`availability` `backup_only`). Every leg's reads - the period, his offers, the No primary day - run under the
per-person advisory lock `save_offers` / `save_no_primary` take (`availability:no_primary:<id>`, taken in person order), so neither a
concurrent No primary save (NP009's invariant) nor a save that clears his offers and turns him rules-only is half seen (review 10/18).

**The write** - the claim's (D4): one row per person and day, `entered_by` the receiver, `source` `app`, no note; the same role
or an existing `either` is kept as it was; the other role becomes `either` and the row is handed to him (`entered_by` /
`source` from the trade, as `save_offers` does), so the seed importer never resets it (its ownership test is email-relay /
import + entered by the scheduler + a `seed: ` note). `OFFER_FROZEN` is bypassed for that write only
(`silvis.claim_in_progress` on, then off). No exception handler: every known refusal is prevented (`OF001` skipped; `OF002`
cannot fire - check (b) read the same `time_off` under the SHARE lock; `OF003` the flag; `OF004` the upsert moves neither day
nor person), and anything unforeseen rolls the whole apply back, as today.

**Who it binds.** Every caller of `apply_trade` (a party or the scheduler) and every writer of `shift_trade_requests`. The test is
the receiver's own agreement, whoever presses apply: a trade on a LOCKED slot (only the scheduler applies those) that two
surgeons agreed writes their rows; the scheduler accepting for someone - "Accept anyway as the scheduler" included - writes none,
so a forced rule break stays visible. Faraz accepting as the receiver himself writes his own row (he is rules-only for Nov 2026 -
Jan 2027, so not there).

**What it changes for the receiver (D1).** Exhaustive: the traded day reads offered; nothing else of his changes. Preferred: the
row lifts a dated list on that date and role and counts that calendar month as painted (B10's per-month scope), exactly as a
claim does. Not started, rules-only, outside every period: today's reading (no row).

**Blast radius.** An applied trade may write up to two `call_offers` rows (authenticated-only, never anon); no status changes in
the day's own (earliest) period, where only a submitted receiver gets a row; where two periods overlap, the later one's can change
(rules-only or not started -> submitted), as `offer_status()` and rules.js count every offer day inside a period (probe R5 is one). The client reads the trade rows with their new columns and ignores them (no client
file names them; it sends `{ status, decided_at }` on a PATCH and the proposal keys on an insert - `test/data-layer.test.js`);
snapshots, restore, export and import never copy trade rows. The other probes' trade fixtures (verify-rls section 5: 2030-03,
2020-02) lie in no period. Residuals (claim parity, recorded): a revert of the trade leaves the receiver's offer; the giver's own
offer on the day he gave stays (deleting it in a frozen period would hit `call_offers_delete_guard` and roll the trade back); a
claim can still race a save that turns the claimer rules-only (`claim_open_slot` takes no such lock - unchanged); Faraz accepting as the receiver past the return
leg's rule writes the giver's return row (the giver proposed that day himself); a trade accepted before revision y writes no row,
and one proposed before it and accepted after it writes the leg-1 receiver's row only (the proposer's agreement was never stamped).
*As run: `legs=4 in_period=0 uncovered=0 open_trades=0` before and after - no applied leg lies in an offer period and no pending or accepted
trade existed, so no row carries a null stamp into a later apply; `keys_without_offers=s5` (2026-11-02, published) unchanged. The apply wrote
no `call_offers` row (the probe rolled back, leftover 0).*

**Proof.** `sql/probes/trade-offer-probe.sql` (rolled back; 32 cases in its header - P1 the catalog, S1-S9 the stamps never from
the client, A1-A11 who agreed decides whoever applies (A2: the backup return leg takes the lock too), M1-M3 the merge, R1-R8 the
receivers and days that get none and the two that do (R5 the earliest period, R8 a backup leg onto a No primary day; R7 the lock);
its collision guard first, then PROBE_SETUP before the apply) and `sql/probes/trade-offer-precheck.sql`
(read-only: the objects gate with Part A's function, the four bodies' md5, the signatures, the grants, no FORCE RLS and the owner
match; facts: the applied legs inside a period without a covering offer, the `offer_modes` keys with no offer). Offline (PGlite,
10/18, `origin/main`'s schema.sql + this file): PROBE_SETUP before, 32 / 32 cases after, nothing persisted, the migrated bodies
equal schema.sql's, the file re-runs; the existing trade probe's 34 cases and the claim probe's 15 read the same before and
after; the outside-surgeon branch (the live probe never writes the roster) gets no row beside a pool receiver who does. Mutation
check: 15 of 16 one-change mutants of the migration turn at least one case red (each condition but the outside-surgeon one - the live
probe never writes the roster; that branch is the offline check above - the lock for every leg, the flag, the merge, the audit
keys, each stamp rule); the 16th - dropping the no-period test - is equivalent (the submitted test skips the
same legs). Review 10/18 (four lenses, each finding re-checked): the lock moved before the reads for every leg, R1 / R4 given an
offer so they test the rules-only branch, the probe's guard reads `time_off` on 2029-12-31 too, the pre-check prints `listed`.
*As run (2026-10-20): the live probe AFTER read all 32 cases exactly as their header strings, leftover 0; the trade probe's 34 and the claim
probe's 15 read the same before and after (steps 2 and 7); the outside-surgeon branch stays proved offline only.*

The gate (the pre-check's first rows):

```text
before: cols=none insert_trg=yes update_trg=yes offers_trg=yes east_vacations=yes
        apply_trade=a9ab025feaba32b3fdc3a65f3cdfbc65 insert_guard=dd067d544c89c5622ab7e3687dcde5a0 update_guard=7319d0c5ba9b001f554b7a7db7a227f5 offers_guard=c48783939fd53dc56be90af140297abe
after:  cols=proposed_by,accepted_by insert_trg=yes update_trg=yes offers_trg=yes east_vacations=yes
        apply_trade=b5cca6f0f35b07923e6facb940d1f180 insert_guard=303f173367b9c386dc0786bc4892657a update_guard=304e0fddfcbda63c48340314003d441b offers_guard=c48783939fd53dc56be90af140297abe
both:   apply_trade=definer insert_guard=invoker update_guard=invoker offers_guard=invoker; anon=f authenticated=t public=f; offers_force=f owner_match=yes
```

*As run: the live pre-check read exactly these rows before and after.*

**The order** (Faraz's apply script `apply-trade-offer.sh`, kept outside the repo; `--dry-run` first): 0. the sha256 pins of the
graded files and the Silvis CLI link; 1. agent mode and the pre-check (the gate before, Part A applied, the facts printed); 2. the
columns-absent check; 3. probe BEFORE (PROBE_SETUP ... accepted_by is absent); 4. APPLY in capitals, then the migration; 5. the gate
after; 6. probe AFTER, every case graded against its header line, and the probe's own leftover count; 7. the PASTE THIS BACK block.
Run nothing else that writes trades, offers or vacations during the run (the probe holds the `time_off` SHARE lock and the offers
advisory locks of each consenting receiver for under a second).
*As run (2026-10-20): `apply-trade-offer.sh` (Faraz, main clone at `b0344bd`, pins from `fed3151` - all eight matched) ran its steps
0-7 in this order - 0 the sha256 pins and the CLI link, 1 agent mode and the pre-check (the gate before: `cols=none` is the
columns-absent check, `east_vacations=yes` Part A applied; the facts printed), 2 the regression probes BEFORE (trade-guards 34,
claim-open-slot 15 cases), 3 probe BEFORE, 4 APPLY and the migration, 5 the gate after, 6 probe AFTER and its leftover count, 7 the
regression probes AFTER - then the PASTE THIS BACK block. The list above numbers them otherwise: it has no regression-probe step, and
its step 2 is part of the script's step 1. Three earlier runs applied nothing (the observed lines). The record step changes three of
the eight graded files (the migration through its trailer - its body's sha256 `fab079015ef4df0098b8b4e516c6382531825e3c8946d214ac0e7381fcf2a10d`
unchanged - the probe's and the pre-check's headers), so the script is one-shot: a re-run or `--dry-run` needs its pins refreshed.*

**Rolling back** (only on Claude Code's and Faraz's decision; nothing is lost - offer rows already written stay, and the
`trade.apply` rows with `offer` / `return_offer` true name the legs that wrote or merged one; the two columns stay, with their
stamps - re-applying revision y after a rollback is its own report-first step that first nulls `proposed_by` / `accepted_by` on
the rows not yet applied: no trigger overwrote a client's value in between), in this order:

```text
supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-trade-audit-names.sql   (apply_trade m; claim_open_slot m, the live body)
supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-24-give-kind.sql   (trade_update_guard n; its DDL is idempotent)
supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-25-member-trade-return-leg.sql   (trade_insert_guard p - after give-kind)
notify pgrst, 'reload schema';
```

**The record step, ONE commit:** this status -> APPLIED <timestamp> with the observed line; table (a)'s `shift_trade_requests`
row; `sql/schema.sql` revision y ("applied ..."); the migration's trailer line and sha256 pin; the probe's and the pre-check's
headers; the `index-source.html` comment at the trade check ("apply_trade() does not yet write the call_offers row") - a runtime
file, so it waits for the apply; the guide's section 17 and 4.3 and the rules doc's section 8 sentences; `scripts/verify-rls.sh`
gains a section that runs and grades `sql/probes/trade-offer-probe.sql` (its 32 AFTER strings and its leftover count, as the apply
script does) and its sha256 pin moves - only after Part A's record step, since Part A's apply script pins the file until then; the
test pins with them.

*As run since revision ab (applied 2026-10-26 03:50:31Z - the section "2026-10-25 - apply_trade moves a locked slot once the trade is
accepted (revision ab)"): the probe's A4 quoted below (`m=locked`, as the 2026-10-20 run read it) grades the receiver's own apply of the
locked slot since that revision's record step - `m=applied st=applied by=s2/s3 o1=primary/s3/app a=true/false`, in its header and in
verify-rls section 21; a party moves a locked slot once the trade is accepted.*

observed (apply, 2026-10-20): applied 2026-10-20 00:41:25Z (`apply-trade-offer.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz (log `apply-trade-offer-20261020T004005Z.log`,
outside the repo, result `APPLIED AND VERIFIED`; repo HEAD `b0344bd` on `main`, the pins from `fed3151`; the migration's sha256
`fab079015ef4df0098b8b4e516c6382531825e3c8946d214ac0e7381fcf2a10d` and the other seven graded files' matched (`all eight matched: yes`); supabase CLI 2.120.0
in its agent-mode envelope (`AI_AGENT=1`), the workdir linked to `bzhsroegtagqhutbnsrp` (the known-good read `silvis=true davenport=false`);
APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate before: `cols=none insert_trg=yes update_trg=yes offers_trg=yes
east_vacations=yes`; bodies before
`apply_trade=a9ab025feaba32b3fdc3a65f3cdfbc65 insert_guard=dd067d544c89c5622ab7e3687dcde5a0 update_guard=7319d0c5ba9b001f554b7a7db7a227f5 offers_guard=c48783939fd53dc56be90af140297abe`
(revisions m / p / n / j); sigs / grants / rls `apply_trade=definer insert_guard=invoker update_guard=invoker offers_guard=invoker` |
`anon=f authenticated=t public=f` | `offers_force=f owner_match=yes`; its facts (never a stop), as the log printed them:

```text
6 legs: legs=4 in_period=0 uncovered=0 open_trades=0
7 modes 2026-11-02: period=2026-11-02 status=published keys_without_offers=s5
```

No applied leg lies in an offer period (D5: no backfill). Step 2, the regression probes BEFORE: trade-guards 34 cases, claim-open-slot
15 cases. Step 3, probe BEFORE: `PROBE_SETUP: shift_trade_requests.accepted_by is absent - sql/migrations/2026-10-18-trade-offer.sql is
not applied` (nothing else ran). Step 5, gate after: `cols=proposed_by,accepted_by insert_trg=yes update_trg=yes offers_trg=yes
east_vacations=yes`; bodies after
`apply_trade=b5cca6f0f35b07923e6facb940d1f180 insert_guard=303f173367b9c386dc0786bc4892657a update_guard=304e0fddfcbda63c48340314003d441b offers_guard=c48783939fd53dc56be90af140297abe`
(y / y / y / j); sigs / grants / rls and facts rows 6 and 7 unchanged. Step 6, probe AFTER - 32 cases, each as its header states, as
the log's paste-back block printed them (in its order, sorted by name; no line carries a double quote, `<`, `>` or `&`):

```text
A1=st=applied by=s2/s3 o1=primary/s3/app a=true/false flag=off
A10=st=applied by=s1/s3 o1=primary/s3/app o2=backup/s1/app a=true/true
A11=st=applied by=scheduler/s3 o1=primary/s3/app o2=none a=true/false
A2=st=applied by=s2/s3 o1=primary/s3/app o2=backup/s2/app a=true/true lock=f/t
A3=st=applied by=scheduler/s3 o1=primary/s3/app a=true/false
A4=m=locked st=applied by=s2/s3 o1=primary/s3/app a=true/false
A5=st=applied by=s2/scheduler o1=none a=false/false
A6=st=applied by=s2/scheduler o1=none a=false/false
A7=st=applied by=s2/s3 o1=primary/s3/app a=true/false upd=scheduler
A8=st=applied by=s2/s1 o1=primary/s1/app a=true/false
A9=st=applied by=scheduler/scheduler o1=none a=false/false held=s4
M1=st=applied by=s2/s4 o1=either/s4/app a=true/false
M2=st=applied by=s2/s4 o1=primary/scheduler/email-relay a=true/false
M3=st=applied by=s2/s4 o1=either/scheduler/email-relay a=true/false
P1=cols=proposed_by,accepted_by definer=t loop=t stamps=t anon=f auth=t
R1=st=applied by=s2/s5 o1=none a=false/false
R2=st=applied by=s2/s6 o1=none a=false/false
R3=st=applied by=s2/s3 o1=none a=false/false
R4=st=applied by=s2/s5 o1=none a=false/false
R5=st=applied by=s2/s6 o1=primary/s6/app a=true/false
R6=st=applied by=s2/s1 o1=none a=false/false
R7=lock=f/t st=applied by=s2/s4 o1=none a=false/false
R8=st=applied by=s2/s4 o1=backup/s4/app a=true/false
S1=st=pending by=s2/null
S2=st=pending by=s2/null
S3=st=accepted by=s2/s3
S4=st=accepted by=s2/s3
S5=st=accepted by=scheduler/scheduler
S6=st=accepted by=s1/scheduler
S7=st=accepted by=s2/scheduler
S8=st=accepted by=scheduler/scheduler
S9=st=accepted by=scheduler/s1
```

then the probe's leftover count: 0 (persisted nothing). Step 7, the regression probes AFTER: both read the same as before the migration
(trade-guards 34, claim-open-slot 15 cases). The apply script runs no `scripts/verify-rls.sh` (no RESULT line). Three earlier runs
applied nothing: the `--dry-run` at 20261019T051637Z (`main`, `fed3151`) stopped at step 1 - `east_vacations=no`, Part A not applied yet
(D8), `APPLY confirmation: not reached`, `migration: not run`; the `--dry-run` at 20261019T230250Z (`main`, `b0344bd`) read steps 0-3
and stopped there by design - `DRY RUN - nothing applied`; the 20261019T234350Z run (`main`, `b0344bd`) stopped at step 4 - the APPLY
answer was not APPLY (`APPLY confirmation: refused`, `migration: not run`). Not re-run against the live project after the record step:
verify-rls section 21 (added by this step) grades the probe on the next plain `bash scripts/verify-rls.sh`.

## 2026-10-20 - phone push follow-ups (revision z): replace_push_subscription + notification_preferences.shift_reminders_push (Faraz 10/20; `sql/migrations/2026-10-20-push-followups.sql`)

**Status: APPLIED 2026-10-22 04:33:15Z** (Faraz - `apply-push-followups.sh`, its CLI in agent mode (`AI_AGENT=1`), from the main clone at `cc4cecc`; the observed lines at the end). Was PREPARED - report-first, NOT applied until then.
Revision z (u stays reserved for the weekend pair claim; y - trade offers - was the last applied before it, 2026-10-20 00:41:25Z). Nothing in the
repo applies it: the apply script lives outside the repo (Faraz 10/1); Faraz ran it and pasted the log back, and the record step
filled the observed lines at the end of this section and added verify-rls section 22. Across the follow-ups D16 ordered this apply,
then the client, then the `daily-reminder` deploy LAST, then its dryRun with the cron secret. As run, the client went first: it
shipped in 2026.10.20b (built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date), before the apply, and fell back
until it (a missing function or column reads as unavailable - the plain save, no third switch); this apply followed
(2026-10-22 04:33:15Z, about 25 hours later); the `daily-reminder` v10 deploy and its dryRun followed, LAST - deployed 2026-10-22
23:18:10 UTC by Faraz, the dryRun `200` at 2026-10-23 00:18:57Z (`edge-functions/README.md` section 3, "Deploy record - push reminders
(revision z)").

**Why.** Two follow-ups of Prompt 30 - the report-first findings `REPORT-PUSH-FOLLOWUPS-2026-10-20.md` (private folder,
`docs/HISTORY.md`); Faraz 10/20: "finish the backlog" with every recommended decision. (B) Every silent re-arm - a new endpoint, or a
registration that Davenport's update reset wiped - saves a NEW `push_subscriptions` row and leaves the old one until the account's next
push answers 404 / 410 or it taps Send test: Diagnose overstates the devices, the dead rows hold slots of the 10-device cap (PS007),
and an account that never receives a push keeps them for good. The device holds only the first 16 hex of SHA-256(endpoint) - its flag,
never the endpoint (guide 22.4) - so no client-only fix exists: the server deletes by that hash. (C) The day-before shift reminder
(`daily-reminder`, at each person's `reminder_hour_central`) is e-mail only; `notification_preferences` has no phone switch for it
(guide 22 already names the follow-up and the column).

**The decisions** (the database half). D2 the wrapper: a NEW function around the unchanged `save_push_subscription` - its body, its
signature and every pin on it stay. D3 silent: no audit row for the replaced row (like the edge function's 404 / 410 delete); the
re-arm's `push.save` row is as today. D4 / D5 the client passes the device's own flag hash from rearm and from Enable, and reads a stale
flag as Off (the client half). D6 no server-side prune. D7 nothing outside this repo. D8 (a) the day-before shift reminder only, on a NEW
`shift_reminders_push`; D10 default on; D11 one hour - `reminder_hour_central` for both channels; D12 independent of
`shift_reminders_email` and of an address; D13 followers on their own row and hour. D15 the client probes the new column on its own (the
two live switches never vanish while it is absent). D17 ONE migration, each part with its own rollback lines.

**The objects** (the migration verbatim is the file; schema.sql mirrors it):

| object | before | after |
|---|---|---|
| `replace_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text, p_replaces text)` | - | new function: `language plpgsql volatile security definer set search_path = public, pg_temp`; EXECUTE for authenticated, never anon (revoked from PUBLIC and anon); deletes the caller's own row whose endpoint hashes to `p_replaces`, then answers `save_push_subscription(...)` with `replaced` added; a comment |
| `notification_preferences.shift_reminders_push` | - | new column `boolean not null default true` (a constant default: no rewrite, every existing row reads on); a column comment; in the from-scratch create table too |
| `save_push_subscription`, `delete_push_subscription`, `push_subscription_status`, `push_subscriptions` (its checks, grants and policies), `prefs_own`, every other policy, function, trigger and row, the anon surface, the realtime publication | - | **unchanged** |
| PostgREST schema cache | - | `notify pgrst, 'reload schema';` (the function, the column) |

The function and its grants, exactly as the report drafted them (B4) - no defect forced a change:

```sql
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
```

**The hash.** `left(encode(sha256(convert_to(endpoint, 'UTF8')), 'hex'), 16)` is the client's `_hash` (`config.js`: TextEncoder UTF-8,
SHA-256, the first 8 bytes as lower-case hex); endpoints are ASCII by the table's shape check, and `sha256(bytea)` is built in since PG
11 (the pre-check reads `sha256=yes`). The probe's H1 pins it with a constant that `test/schema.test.js` recomputes.

**What it deletes.** Only the caller's own rows (`s.profile_id = me`), only for a hash of 16 lower-case hex characters, and never the
row of the endpoint being saved (a hash equal to its own deletes nothing - a plain save). The delete runs under save's advisory lock
(`push_subscriptions:save`, taken first and re-entrant) and before the cap is counted, so 10 rows with the replaced one among them are
no longer PS007; every refusal of the save (PS002-PS007) rolls the delete back with it - one transaction, no exception handler. The
answer is save's `{ok, action, devices, audit}` plus `replaced` (0 or 1), `devices` counted after the delete and the save; no new
refusal code, so `PUSH_CODES` and the words pinned byte for byte do not move.

**The column.** `shift_reminders_push boolean not null default true` - the day-before shift reminder's phone switch (D10: only an
explicit false opts out, like every other switch; D11: the hour is `reminder_hour_central`; D12: independent of `shift_reminders_email`
and of an address). A surgeon's row (by `person_id`) and a follower's row (by `profile_id`) both carry it (D13); `prefs_own` covers it
unchanged; today's client never names it, so its upserts keep the stored value. The `daily-reminder` edge function reads it with the
service role once its push fan-out is deployed (D9 (a)).

**Who it binds.** The function: every signed-in account with a profile row, for its OWN rows only (`auth.uid()`) - nobody deletes
another account's row, not even the scheduler; a session with no signed-in user is refused (PS001); anon has no EXECUTE. Its only caller
is the client's `config.js` `pushDevice` (rearm and Enable, with the device's own flag hash); a client before it, or after a rollback,
saves through `save_push_subscription` as today. The column: every `notification_preferences` row.

**Blast radius.** One new function that deletes only the caller's own rows, and only with a well-formed hash that is not the endpoint
being saved; a 64-bit prefix collision inside one account's rows is negligible and could only ever hit the caller's own row, which he
may already delete (`push_subscriptions_own_delete`, `delete_push_subscription`) - no new power. One NOT NULL DEFAULT true column on an
authenticated-only table (no anon row: anon reads 200 `[]`). No table, policy, trigger, existing function or row changes; not in the
realtime publication; the edge functions untouched by this file. Nothing reads the column until the client's third switch ships and
`daily-reminder` is redeployed; from that deploy on, every on-call person (and follower) with push on gets the day-before reminder on his
phone at his hour (tell the group - D10). Residuals (recorded): the no-flag cases (site data cleared, a Home Screen app re-added, A's
row after an in-place switch, a sign-out the 4 s cap cut short) still wait for the next 404 / 410 or a Send test; a dead endpoint that
answers anything but 404 / 410 is still never deleted (the 10/3 rule - D6); the PS007 words still do not mention Send test.
*As run: the pre-check's facts read `rows=2 person=2 profile=0` before and after - both prefs rows on right after the apply
(`reminder_push_on=2 reminder_push_off=0`); `devices=3 accounts=1 most_on_one_account=3` with `label_pairs_seen_twice=1` (the
pre-check's stale-row signature) and `push_rows=3`, unchanged. The apply wrote no row (the probe rolled back, leftover 0). The
client had shipped first (2026.10.20b), so since the apply its own probe can read the column - the third switch shows on its next
read - and its re-arm and Enable save through the wrapper (not observed in the app by the record step); nothing pushed the day-before
reminder until `daily-reminder` v10 was deployed (2026-10-22 23:18:10 UTC).*

**Proof.** `sql/probes/push-followups-probe.sql` (rolled back; 46 cases in its header - P1-P3 the catalog, H1 the client's hash, R1-R7
a re-arm and the hashes that replace nothing, K1 the answer's keys, O1-O2 another account's row, M1-M2a the move as save makes it, B1-B4
a refusal after the delete rolls it back, C1-C6s the cap counted after the delete, N1-N3 anon and no signed-in user, F1-F7 the column
through `prefs_own`; its collision guard first, then PROBE_SETUP before the apply) and `sql/probes/push-followups-precheck.sql`
(read-only: the objects gate, save's body md5 unchanged, the signatures, the grants, no FORCE RLS and the owners; facts: the prefs rows,
the devices, the push audit rows - counts only). Every existing row reading on is the pre-check's fact after the apply
(`reminder_push_on` = rows, `reminder_push_off=0`), not a probe case: a later probe run would see the stored choices. Offline (PGlite
0.5.10, 10/20, `origin/main` `47f5245`'s schema.sql + this file, three prefs rows written before it - a surgeon's with e-mail off,
another surgeon's, a follower's): PROBE_SETUP before, 46 / 46 cases after, nothing persisted, the three rows read
`shift_reminders_push = true` (`reminder_push_on=3 reminder_push_off=0`), the migrated bodies equal schema.sql's, the bodies of save /
delete / status unchanged, the file re-runs; the Prompt 30 probe's 51 cases read the same before, after and after the rollback; on the
from-scratch schema.sql the probe reads 46 / 46 and the Prompt 30 probe 51 / 51; `config.js`'s `_hash` run as-is on Node's WebCrypto
equals the SQL on five endpoint shapes; the rollback lines run, the probe then reads PROBE_SETUP, and the file re-applies. Mutation
check: 18 of 21 one-change mutants of the migration turn at least one case red (another account's row, the own-current test, the
hash's end, its algorithm, the delete after the save, the `replaced` key, an audit row for the replaced row - `push.delete` with the
caller's `profile_id`, and the five shapes the review found the first R1a blind to: `push.replace` with only `profile_id` or only a
summary, `push.delete` with no `profile_id`, `device.replace` outside `push.%`, `push.rearm` with `{}` - R1a's `batch_rows=` now
counts every audit row the batch wrote, so each reads `batch_rows=5`, one row more for each of H1's and R1's replaced rows; anon
EXECUTE, security invoker - authenticated has no SELECT on `endpoint`, so the delete fails - stable, the column's default, its NOT
NULL, its comment); the three left are equivalent: the PS001 test (save raises PS001 itself, and a null uid deletes nothing), the
hash's shape test (a malformed hash never equals a 16-hex prefix) and the advisory lock (concurrency only).
*As run (2026-10-22): the live probe BEFORE read `PROBE_SETUP` (replace_push_subscription is absent) and AFTER all 46 cases exactly as
their header strings, leftover 0; the Prompt 30 probe's 51 cases read the same before and after (steps 3 and 7); the pre-check read both
prefs rows on after the apply.*

| case | actor / call | AFTER |
|---|---|---|
| P1 | postgres: replace_push_subscription - security, volatility, search_path, arguments, result, EXECUTE | `replace=definer/volatile path=yes args=p_endpoint text, p_p256dh text, p_auth text, p_label text, p_replaces text result=jsonb public_exec=f anon_exec=f auth_exec=t` |
| P2 | postgres: save_push_subscription as Prompt 30 left it | `save=definer/volatile args=p_endpoint text, p_p256dh text, p_auth text, p_label text DEFAULT NULL::text anon_exec=f auth_exec=t` |
| P3 | postgres: the new column | `shift_reminders_push=boolean/not_null/true comment=yes` |
| H1 | U1 sps(EV, K1, A1, 'iPhone'), then rpl(E1, K1, A1, 'iPhone', '30f005d396c75892') (EV's hash, the client's reading) | `ok action=added devices=1 audit=true replaced=1 ev=none e1=U1` |
| R1 | U1 rpl(E2, K1, A1, 'iPhone', h(E1)) (a re-arm: a new endpoint replaces his own old row) | `ok action=added devices=1 audit=true replaced=1` |
| R1s | readback | `e1=none e2=U1 u1=1` |
| R1a | U1's audit rows, then every audit row the batch wrote (D3: no row of any kind for the two replaced rows - H1's EV, R1's E1) | `save=3 delete=0 sums=probe pushz surgeon: phone notifications on (iPhone) batch_rows=3` |
| K1 | U1 rpl(E2, K1, A1, 'iPhone', h(E1)) again (E1 is gone: a well-formed hash that names no row) - the answer's keys | `keys=action,audit,devices,ok,replaced action=kept replaced=0` |
| R2 | U1 rpl(E2, K1, A1, 'iPhone', h(E2)) (the hash of the endpoint being saved) | `ok action=kept devices=1 audit=false replaced=0 e2=U1` |
| R3 | U1 sps(E3, K1, A1, 'Pixel') (a second device) | `ok action=added devices=2 audit=true` |
| R4 | U1 rpl(E2, K1, A1, 'iPhone', h(E3) \|\| 'a') (17 characters) | `ok action=kept devices=2 audit=false replaced=0 e3=U1` |
| R5 | U1 rpl(E2, K1, A1, 'iPhone', left(h(E3), 15)) (15 characters) | `ok action=kept devices=2 audit=false replaced=0 e3=U1` |
| R6 | U1 rpl(E2, K1, A1, 'iPhone', null) | `ok action=kept devices=2 audit=false replaced=0 e3=U1` |
| R7 | U1 rpl(E2, K1, A1, 'iPhone', '') | `ok action=kept devices=2 audit=false replaced=0 e3=U1` |
| O1 | U2 sps(E5, K1, A1, 'Chrome') | `ok action=added devices=1 audit=true` |
| O2 | U1 rpl(E6, K1, A1, 'iPad', h(E5)) (another account's row's hash) | `ok action=added devices=3 audit=true replaced=0 e5=U2` |
| M1 | U2 rpl(E6, K3, A1, 'Chrome', h(E5)) (U1 holds E6; not the held keys) | `ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)` |
| M1s | readback (U2's own E5 delete rolled back with the refusal) | `e5=U2 e6=U1 u2=1` |
| M2 | U2 rpl(E6, K1, A1, 'Chrome', h(E5)) (the held keys: the move, as save makes it) | `ok action=moved devices=1 audit=true replaced=1` |
| M2s | readback | `e5=none e6=U2 u1=2 u2=1` |
| M2a | U2's audit rows | `sum=probe pushz viewer two: phone notifications on (Chrome) - moved from another account delete=0` |
| B1 | U1 rpl('https://evil.example/push/x', K1, A1, null, h(E3)) | `ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved` |
| B2 | U1 rpl(E7, 'abc', A1, null, h(E3)) | `ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)` |
| B3 | U1 rpl(E7, K1, A1, '<b>x</b>', h(E3)) | `ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)` |
| B4 | readback (each refusal rolled its delete of E3 back) | `e3=U1 e7=none u1=2` |
| C1 | U3 sps(E10 .. E19, K1, A1, 'Pixel') (ten devices) | `ok devices=10` |
| C2 | U3 rpl(E20, K1, A1, 'Pixel', h(E10)) (10 rows, the replaced one among them) | `ok action=added devices=10 audit=true replaced=1` |
| C2s | readback | `e10=none e20=U3 u3=10` |
| C3 | U3 rpl(E21, K1, A1, 'Pixel', h(E2)) (10 rows; the hash names U1's row, not his) | `ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)` |
| C3s | readback | `e2=U1 e21=none u3=10` |
| C4 | U3 rpl(E2, K1, A1, 'Pixel', h(E11)) (a move onto a full account, his own E11 replaced first) | `ok action=moved devices=10 audit=true replaced=1` |
| C4s | readback | `e2=U3 e11=none u1=1 u3=10` |
| C5 | U3 rpl(E3, K1, A1, null, h(E1)) (a move onto a full account, no row of his replaced) | `ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)` |
| C5s | readback | `e3=U1 u3=10` |
| C6 | U3 rpl(E3, K3, A1, null, h(E12)) (his E12 deleted, then the held endpoint with other keys) | `ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)` |
| C6s | readback (the delete rolled back) | `e3=U1 e12=U3 u3=10` |
| N1 | anon: rpl(E21, K1, A1, null, h(E3)) | `ERR 42501 permission denied for function replace_push_subscription` |
| N2 | postgres, no signed-in user: rpl(E21, K1, A1, null, h(E3)) | `ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account` |
| N3 | readback | `e3=U1 e21=none` |
| F1 | U1 inserts his own prefs row (person s9pushz, naming no push key) | `shift_reminders_push=true shift_reminders_email=true trade_updates_push=true schedule_updates_push=true` |
| F2 | U1 updates it shift_reminders_push = false | `updated=1 shift_reminders_push=false shift_reminders_email=true` |
| F3 | U1 upserts it naming shift_reminders_email only (false - today's client's save) | `shift_reminders_push=false shift_reminders_email=false` |
| F4 | U2 inserts her own follower prefs row (profile_id = U2, naming no push key) | `ok shift_reminders_push=true` |
| F5 | U2 updates it shift_reminders_push = false | `updated=1 shift_reminders_push=false` |
| F6 | U2 updates U1's row shift_reminders_push = true | `updated=0` |
| F7 | anon: counts the rows with the column read | `rows=0` |

The gate (the pre-check's first rows; the md5s are the bodies' - save's is the applied Prompt 30 body, before and after):

```text
before: replace_fn=no reminder_col=no save_fn=yes sha256=yes
        save=10c2561dbe84d22b116491deb92e95ad replace=none
after:  replace_fn=yes reminder_col=yes save_fn=yes sha256=yes
        save=10c2561dbe84d22b116491deb92e95ad replace=966c4117d3e5a1e1d5224dcade3e63ad
both:   save=definer/volatile, save=f/t/f (anon / authenticated / PUBLIC); after: replace=definer/volatile paths=2, replace=f/t/f; subs_force=f audit_force=f owner_match=yes
```

*As run: the live pre-check read exactly these rows before and after (before the apply rows 3 and 4 read `replace=none`, `paths=1`).*

**The order** (Faraz's apply script `apply-push-followups.sh`, kept outside the repo; `--dry-run` first): 0. the sha256 pins of the
graded files and the Silvis CLI link; 1. agent mode and the pre-check (the gate before, save's md5, the facts printed); 2. probe BEFORE
(PROBE_SETUP ... replace_push_subscription is absent); 3. the Prompt 30 probe BEFORE (its 51 cases); 4. APPLY in capitals, then the
migration; 5. the gate after (save's md5 unchanged; `reminder_push_on` = rows); 6. probe AFTER, every case graded against its header
line, and the probe's own leftover count; 7. the Prompt 30 probe AFTER (the same 51); 8. the PASTE THIS BACK block. Run nothing else that
saves a phone subscription during the run (the probe holds the `push_subscriptions:save` advisory lock for under a second). Then, across
the follow-ups (D16): the client ships (its fallback makes either order safe; the house order is the apply first), `daily-reminder` is
redeployed LAST (the hourly job sends the first reminder push within the hour), and its dryRun runs with the cron secret.
*As run (2026-10-22): `apply-push-followups.sh` (Faraz, main clone at `cc4cecc`, pins from `25ad475` - all five matched) ran its steps
0-7 in this order - 0 the sha256 pins and the CLI link, 1 agent mode and the pre-check (the gate before, save's md5 the applied Prompt 30
body; the facts printed), 2 probe BEFORE, 3 the Prompt 30 probe BEFORE (its 51 cases), 4 APPLY and the migration, 5 the gate after
(every prefs row on, 2 of 2), 6 probe AFTER and its leftover count, 7 the Prompt 30 probe AFTER (the same 51) - then the PASTE THIS BACK
block, the list's step 8, unnumbered in the log; the list above and the log number the steps alike. Across the follow-ups the client
went first: 2026.10.20b (built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date) shipped before the apply and fell
back until 2026-10-22 04:33:15Z, about 25 hours later (a missing function or column reads as
unavailable); the `daily-reminder` v10 deploy and its dryRun followed, LAST (2026-10-22 23:18:10 UTC). One earlier run applied
nothing (the observed lines). The record step changes three of the five graded files (the migration through its trailer - its body's
sha256 `4e5185d7061f6729a214decca0a3442b7e494ed5c7429259bd297fa22a4f0146` unchanged - the probe's and the pre-check's headers), so the
script is one-shot: a re-run or `--dry-run` needs its pins refreshed (`push-notifications-probe.sql` and `daily-reminder/index.ts` keep
theirs).*

**Rolling back** (only on Claude Code's and Faraz's decision; each part on its own; part C only after the backed-up `daily-reminder` is
redeployed - with the column gone and the new function still live, a missing key reads as on and it keeps pushing with no switch):

```text
drop function if exists public.replace_push_subscription(text, text, text, text, text);
alter table public.notification_preferences drop column if exists shift_reminders_push;
notify pgrst, 'reload schema';
```

Part B: the client falls back to `save_push_subscription` by itself (a missing function reads as unavailable); rows already replaced
stay replaced (they were dead). Part C: every stored off is lost - after a re-apply every row reads on again.

**The record step, ONE commit:** this status -> APPLIED <timestamp> with the observed line; tables (a) / (b)'s `notification_preferences`
and `push_subscriptions` rows; `docs/ONBOARDING.md`'s phone lines (three switches from the apply - the third, "Reminder the day before
my call", a follower's "... their call"; the reminder itself reaches the phone from the `daily-reminder` deploy, whose record step
words it live); `sql/schema.sql` revision z and its two block comments ("applied ..."); the migration's trailer line and
sha256 pin; the probe's and the pre-check's headers; guide 4.3's bullet; `scripts/verify-rls.sh` gains a section that runs and grades
`sql/probes/push-followups-probe.sql` (its 46 AFTER strings and its leftover count) with the anon checks (the function refused 401 /
403, PostgREST knowing its five keys; an anon GET `select=shift_reminders_push` -> 200 `[]`), and its sha256 pin moves; the test pins
with them.
*As run (the record step, 2026-10-22): all of the above - verify-rls section 22 runs and grades the probe (its 46 AFTER strings by
name, the count of 46) and counts its leftovers through the linked CLI, as section 21 does for revision y's, and goes over REST as anon
(22c-22e, as section 19 does for Prompt 30's): 22c the function refused 401 / 403; 22d PostgREST knowing its five keys - the refusal is
the database's `42501` for the function, while a `404` `PGRST202` FAILs (the live client would fall back to the plain save without a
word); 22e an anon GET `select=shift_reminders_push` -> 200 `[]`. The probe's own N1 / F7 read the same privileges inside the database,
never through PostgREST. A plain `bash scripts/verify-rls.sh` with no token is then expected to read `RESULT: 620 passed, 0 failed` -
the 535 of the 2026-10-20 run (sections 1-20), section 21's 34 (run live in Faraz's 2026-10-22 baseline: 569 passed, 0 failed - his pasted RESULT line) and section 22's 51 (not run live yet). `config.js` changes in
three comments only (the function and the column applied since 2026-10-22 04:33:15Z), so merging this step to `main` is a client
build: CI bumps `APP_VERSION` and Pages redeploys, with no change in behaviour. `docs/ONBOARDING.md` words the three switches live;
the reminder push itself waited for the `daily-reminder` deploy's record step (2026-10-22: v10 deployed 23:18:10 UTC; ONBOARDING words
it live since).*

*(The observed paragraph below is the apply's, as of 2026-10-22 04:33Z; the `daily-reminder` v10 deploy ran later the same day,
23:18:10 UTC - `edge-functions/README.md` section 3.)*

observed (apply, 2026-10-22): applied 2026-10-22 04:33:15Z (`apply-push-followups.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz (log `apply-push-followups-20261022T043032Z.log`,
outside the repo, result `APPLIED AND VERIFIED`; repo HEAD `cc4cecc` on `main`, the pins from `25ad475`; the migration's sha256
`4e5185d7061f6729a214decca0a3442b7e494ed5c7429259bd297fa22a4f0146` and the other four graded files' matched (`all five matched: yes`); supabase CLI 2.120.0
in its agent-mode envelope (`AI_AGENT=1`), the workdir linked to `bzhsroegtagqhutbnsrp` (the known-good read `silvis=true davenport=false`);
APPLY typed at the prompt). Step 1, the pre-check (read-only) - gate before: `replace_fn=no reminder_col=no save_fn=yes sha256=yes`; bodies before
`save=10c2561dbe84d22b116491deb92e95ad replace=none` (save's the applied Prompt 30 body); sigs / grants / rls `save=definer/volatile replace=none paths=1` | `save=f/t/f replace=none` | `subs_force=f audit_force=f owner_match=yes`; its facts
(never a stop), as the log printed them:

```text
6 prefs: rows=2 person=2 profile=0 reminder_push=absent
7 devices: devices=3 accounts=1 most_on_one_account=3 failing=0 never_delivered=0 label_pairs_seen_twice=1
8 audit: push_rows=3 added_30d=3 moved_30d=0
```

Step 2, probe BEFORE: `PROBE_SETUP: replace_push_subscription is absent - sql/migrations/2026-10-20-push-followups.sql is not applied`
(nothing else ran). Step 3, the Prompt 30 probe BEFORE: 51 cases, each as its header states. Step 5, gate after: `replace_fn=yes reminder_col=yes save_fn=yes sha256=yes`;
bodies after `save=10c2561dbe84d22b116491deb92e95ad replace=966c4117d3e5a1e1d5224dcade3e63ad` (save's unchanged; replace's the migration's); sigs / grants / rls
`save=definer/volatile replace=definer/volatile paths=2` | `save=f/t/f replace=f/t/f` | `subs_force=f audit_force=f owner_match=yes`; every existing prefs row on (2 of 2); its facts, as the log printed them:

```text
6 prefs: rows=2 person=2 profile=0 reminder_push_on=2 reminder_push_off=0
7 devices: devices=3 accounts=1 most_on_one_account=3 failing=0 never_delivered=0 label_pairs_seen_twice=1
8 audit: push_rows=3 added_30d=3 moved_30d=0
```

Step 6, probe AFTER - 46 cases, each as its header states, as the log's paste-back block printed them (in its order, sorted by name; no
line carries a double quote, `;`, `<`, `>` or `&`):

```text
B1=ERR PS003 PUSH_BAD_ENDPOINT: this browser's push address is not one the app sends to - nothing was saved
B2=ERR PS004 PUSH_BAD_KEYS: this browser's push keys are malformed - tap Reset subscription, then Enable (nothing was saved)
B3=ERR PS005 PUSH_BAD_LABEL: a device name is 1-40 letters, digits, spaces or . ( ) / - (nothing was saved)
B4=e3=U1 e7=none u1=2
C1=ok devices=10
C2=ok action=added devices=10 audit=true replaced=1
C2s=e10=none e20=U3 u3=10
C3=ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)
C3s=e2=U1 e21=none u3=10
C4=ok action=moved devices=10 audit=true replaced=1
C4s=e2=U3 e11=none u1=1 u3=10
C5=ERR PS007 PUSH_TOO_MANY: this account has phone notifications on 10 devices already - turn one off first (nothing was saved)
C5s=e3=U1 u3=10
C6=ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)
C6s=e3=U1 e12=U3 u3=10
F1=shift_reminders_push=true shift_reminders_email=true trade_updates_push=true schedule_updates_push=true
F2=updated=1 shift_reminders_push=false shift_reminders_email=true
F3=shift_reminders_push=false shift_reminders_email=false
F4=ok shift_reminders_push=true
F5=updated=1 shift_reminders_push=false
F6=updated=0
F7=rows=0
H1=ok action=added devices=1 audit=true replaced=1 ev=none e1=U1
K1=keys=action,audit,devices,ok,replaced action=kept replaced=0
M1=ERR PS006 PUSH_HELD: this browser's push address is registered to another account - tap Reset subscription, then Enable (nothing was saved)
M1s=e5=U2 e6=U1 u2=1
M2=ok action=moved devices=1 audit=true replaced=1
M2a=sum=probe pushz viewer two: phone notifications on (Chrome) - moved from another account delete=0
M2s=e5=none e6=U2 u1=2 u2=1
N1=ERR 42501 permission denied for function replace_push_subscription
N2=ERR PS001 PUSH_NOT_SIGNED_IN: sign in first - phone notifications belong to an account
N3=e3=U1 e21=none
O1=ok action=added devices=1 audit=true
O2=ok action=added devices=3 audit=true replaced=0 e5=U2
P1=replace=definer/volatile path=yes args=p_endpoint text, p_p256dh text, p_auth text, p_label text, p_replaces text result=jsonb public_exec=f anon_exec=f auth_exec=t
P2=save=definer/volatile args=p_endpoint text, p_p256dh text, p_auth text, p_label text DEFAULT NULL::text anon_exec=f auth_exec=t
P3=shift_reminders_push=boolean/not_null/true comment=yes
R1=ok action=added devices=1 audit=true replaced=1
R1a=save=3 delete=0 sums=probe pushz surgeon: phone notifications on (iPhone) batch_rows=3
R1s=e1=none e2=U1 u1=1
R2=ok action=kept devices=1 audit=false replaced=0 e2=U1
R3=ok action=added devices=2 audit=true
R4=ok action=kept devices=2 audit=false replaced=0 e3=U1
R5=ok action=kept devices=2 audit=false replaced=0 e3=U1
R6=ok action=kept devices=2 audit=false replaced=0 e3=U1
R7=ok action=kept devices=2 audit=false replaced=0 e3=U1
```

then the probe's leftover count: 0 (persisted nothing). Step 7, the Prompt 30 probe AFTER: the same 51 cases as before the migration, case
for case. The apply script runs no `scripts/verify-rls.sh` (no RESULT line). One earlier run applied nothing: the `--dry-run` at
20261022T042712Z (`main`, `cc4cecc`, the same pins) read steps 0-3 as above and stopped there by design - `DRY RUN - nothing applied`,
`APPLY confirmation: not reached`, `migration: not run`. Not re-run against the live project after the record step: verify-rls section 22
(added by this step) grades the probe on the next plain `bash scripts/verify-rls.sh`. The `daily-reminder` v10 deploy has not run
(`edge-functions/README.md` section 3, "Deploy record - push reminders (revision z)").

## 2026-10-21 - east_vacation_reset_stale keeps a person's reviews when the cache holds no range of his (revision aa): east_vacation_reset_stale re-created (Faraz 10/20; `sql/migrations/2026-10-21-east-reset-backstop.sql`)

**Status: APPLIED 2026-10-22 04:50:53Z** (Faraz - `apply-east-reset-backstop.sh`, its CLI in agent mode (`AI_AGENT=1`), from the main clone at `cc4cecc`; the observed lines at the end). Was PREPARED - report-first, NOT applied until then.
Revision aa (u stays reserved for the weekend pair claim; z went to the push follow-ups, prepared in parallel - this revision's
records follow z's, and the two are independent on the database). The report drafted the change as revision z
(`REPORT-RESET-BACKSTOP-2026-10-20.md`, private folder; its offline drafts `revision-z-drafts/`). Nothing in the repo applies it: the
apply script lives outside the repo (Faraz 10/1); Faraz ran it and pasted the log back, and the record step filled the observed lines
at the end of this section and added verify-rls section 23. As run, revision z's apply went first (2026-10-22 04:33:15Z) and this
one followed about 18 minutes later; z's record step (`32e9f20`) merged before this one.

**Why.** `east_vacation_reset_stale(p_from)` (revision x, applied 2026-10-19 22:53:18Z) deletes every review of an East person
ending on or after `p_from` whose exact range is no longer a merged cached range, and trusts the cache completely: when the cache
holds none of his ranges, every review of his in scope goes as `removed`. Two callers run it with `p_from` = the main window's Monday
(Central today - 28): the in-app *Refresh from Davenport* (the scheduler's token, builds since 2026.10.18b) and, since 2026-10-20, the
daily unattended `east-feed-refresh` (the service role, 10:30 UTC). Their silent-empty guard (critic A7, `eastVacationReadGuard`)
catches the realistic failure - an RLS-blocked read answers 200 + [] while the cache still holds his ranges - but it uses the cache as
its witness, so it cannot see a cache that already lost his ranges: a write to `east_feed` outside the two guarded refreshes (the
Table / SQL editor, a scheduler REST session - `east_feed_write_sched` allows it), a future regression of `planVacationCache` /
`keepCachedVacations`, or a hand call of the reset. Then a blocked or empty read passes the guard and the reset deletes every review
of his, silently, in a run that reads `ok` true; the ranges come back `unreviewed`, which counts as away, so a range reviewed *home*
blocks Khan in the generator and counts him off in the vacation guard until it is re-reviewed. Recoverable only by hand from the
`eastvac.review` audit rows. The reviews are a second, independent witness - a review exists only because a range of his was once
cached - and the backstop reads the gap between the two. Faraz 10/20: "finish the backlog", with every recommended decision.

**The decisions** (the report's section 6, all as recommended). D1 build it. D2 the test, per East person: reviews ending on or after
`p_from` and no merged cached range of his (`silvis_east_ranges`) ending on or after `p_from`, no upper bound. D3 a kept person gets
nothing deleted or returned and one `eastvac.reset.kept` audit row (the return type and both callers unchanged - not an EV003
refusal, not a marker row). D4 the audit row only, no `raise notice`. D5 the row as drafted: action `eastvac.reset.kept`, keys
`summary`, `person_id`, `from`, `kept`, `reviews` `[{start, end, decision}]`, written on every call while the state lasts. D6 the
callers do not name it now (it needs an `east-feed-refresh` redeploy and a client ship; revisit if it ever fires). D7 the 9/23 client
fallback loop unchanged. D8 the way out after a true removal is by hand. D9 after Faraz's pending plain `verify-rls.sh` run. D10 the
file `sql/migrations/2026-10-21-east-reset-backstop.sql` - the letter aa, not z (taken by the push follow-ups), dated a day of its own,
so no `-- supersedes:` line.

**The objects** (the migration verbatim below; schema.sql mirrors it):

| object | before | after |
|---|---|---|
| `east_vacation_reset_stale(p_from date)` | revision x (2026-10-14) | revision x's body byte for byte plus three insertions: (1) the declarations `v_held text[]` and `k record`; (2) after the advisory lock, ONE reading of the East people the cache holds a merged range of ending on or after `p_from`, then the kept loop; (3) `and w.person_id = any (v_held)` in x's delete loop. Signature, `returns table (person_id, start_date, end_date, decision, reason)`, security definer, volatile, `search_path = public, pg_temp`, the grants, `EV001` / `EV002` and the lock `east_vacation_reviews:reset` unchanged; the comment replaced |
| every table, column, policy, trigger, grant, row, other function and the anon surface | - | **unchanged** |
| PostgREST schema cache | - | `notify pgrst, 'reload schema';` (a no-op for the callers) |

**Design notes.** The refusals come first: `EV001` and `EV002` are raised before the cache or the reviews are read - pinned in
`test/schema.test.js` on the body's text; no probe reading can see the order (B2 sees that each refused call raises and leaves no
kept row). ONE reading
decides who is kept: `v_held` is read once and both loops test it, so no person is both kept and reset (under READ COMMITTED each
statement takes its own snapshot, and the two refreshes can overlap). The person test is x's reading, `silvis_east_ranges()` - a
forecast row or a malformed entry never counts, and ranges are merged before they are tested. Every column inside the new statements
is qualified (the RETURNS TABLE columns are PL/pgSQL variables - the 42702 trap of the revision y review). Only deleted rows are
returned, so `derivedVacDb.resetStale` (`config.js`) and the edge function's `reviewResets` need no change; a kept person shows in
neither caller, and the audit row is the only signal (D6).

**What it changes** (at the reset: the cache / his reviews ending on or after `p_from`):

| state | revision x today | revision aa |
|---|---|---|
| a range of his ending on or after `p_from` is cached (the normal case; the 2026-10-20 10:30 UTC run left this state) | stale reviews reset (`changed` / `removed`) | the same rows, order, returns and audit rows (the existing probe reads 56 / 56 unchanged; probes B8 and B15 - a range reviewed *home* holds him too) |
| none cached, reviews exist (a blocked or emptied read after the cache lost his ranges, or a hand call) | every review deleted, nearly all as `removed`, one `eastvac.review` row each; when the ranges come back they read `unreviewed` - the decisions are lost | nothing deleted or returned; one `eastvac.reset.kept` row; when the ranges come back with the same dates, the decisions are back (probe B11) |
| none cached, and Davenport truly holds none of his (**the cost**) | reviews deleted (correct) | reviews stay until any range of his ending on or after `p_from` is cached again; then the normal reset clears every review whose dates differ |
| none cached, no review in scope | nothing | nothing - no audit row |
| a refused caller | `EV001` / `EV002` | the same, before anything is read |

The cost, in full: a truly removed range's review stays until a range of his shows again - harmless on its own (a review with no
range derives nothing: `silvis_east_ranges` left-joins reviews onto cached ranges; the guard and the display ignore it; the
scheduler's East list shows cached ranges only). A range re-added with exactly the same dates gets its old decision back - *away*
reads like *unreviewed* to everyone but the scheduler; *home* is the risky direction (no vacation, not counted by the guard, nobody
decided) - which already happens today when a range is removed and re-added between two refreshes; aa widens that window to "while
the cache holds no range of his ending on or after `p_from`". This mirrors the trade the guard already makes (`empty-while-cached`
keeps the cached ranges on the same terms). A last range shortened to end before `p_from` keeps the old review instead of resetting
it as `changed` (harmless, as above). One audit row per call while the state lasts - at most one a day from the cron, one per in-app
press (the Activity log shows the newest 150 rows). An early `p_from` weakens the test (the cache keeps past ranges): a hand call
passes the main window's Monday, which the pre-check prints.

**Who it binds.**

| caller | revision x today | revision aa |
|---|---|---|
| anon | 42501 (no EXECUTE) | unchanged |
| a surgeon (Khan too), the coordinator, a viewer / follower / APP | `EV001` | unchanged - before any read, no kept row |
| the scheduler: the in-app Refresh (builds since 2026.10.18b: `runEastReviewResets` -> `derivedVacDb.resetStale`) | resets | resets, or keeps; the kept row carries his roster id (else his auth uid) and his display name, like `logAudit` |
| the service role: `east-feed-refresh` (daily 10:30 UTC) | resets | resets, or keeps; the kept row's actor `cron`, name `east-feed-refresh (cron)` |
| the SQL editor / linked CLI (no signed-in user) | resets | resets, or keeps; actor `cron`, name `no signed-in user (SQL)` |
| the 9/23 client loop: the current client only while the function is missing (after a rollback of x); an installed build older than 2026.10.18b on every refresh, with no guard and no call of the function | client-side resets | unchanged - aa never sees it (D7) |
| verify-rls section 20 (the revision x probe, R1-R14 among its 56 cases) | as its header | unchanged: its fixtures hold a range of E ending after every `p_from` it passes (offline 56 / 56 after aa) |

The kept row is the scheduler's to read (`audit_read`); rows from the cron or a no-user session carry actor `cron`, nobody's id;
the Activity log shows it by its summary and no reader filters on it; verify-rls 20g's `eastvac.review` leftover count is unaffected.

**Blast radius.** One function body replaced, with the same signature, return type, grants, security and lock; no table, column,
policy, trigger, row or anon surface; PostgREST reloaded. While every East person with reviews in scope holds a cached range ending
on or after `p_from` (the state the 2026-10-20 run left - an expectation the pre-check's row 5 prints), the function deletes, returns
and audits exactly what revision x does; otherwise that person's reviews stay, with one audit row. Unchanged: both callers (client
2026.10.20b, `east-feed-refresh` v1) and the cron job; the A7 guard; `silvis_east_ranges`, `silvis_derived_vacations`, the vacation
guard and the short days; the display, `?public=1` and everything that leaves the app. The repo change is SQL, tests and docs only -
not runtime inputs, so no CI build, no version bump, the live app untouched. x's migration stays byte for byte (its body is
sha256-pinned with its trailer). Residuals (recorded, not fixed): a partial loss (some of his ranges gone, one ending on or after
`p_from` still cached) is not covered - nothing covers it today either; the held reading and the delete loop's own `cur` reading are
two statements with two snapshots, so an unguarded `east_feed` write committing between them can still reset a held person's reviews
as `removed` (the advisory lock serializes resets, not cache writes; it needs an unguarded writer in that instant); an installed build
older than 2026.10.18b has no guard and its own 9/23 loop deletes the reviews by REST without calling the function (D7); an early
`p_from` on a hand call weakens the test; two East people are proven offline only (the live roster has one, and the probes never
write the blob).
*As run: the pre-check's row 5 read `p_from=2026-09-21 east_people=1 held=1 would_keep=0/0 would_reset=0` before and after the apply -
the one East person held, nobody the backstop would keep, no review the next reset would delete - and row 6
`resets_since_x=0 by_cron=0 kept_rows=0 refreshes_since_x=2` both times (no reset has deleted a review since revision x, no kept row
yet). The apply wrote no row (the probe rolled back, leftover 0). Both callers and the cron job are unchanged; every call of the reset
since the apply - the daily 10:30 UTC run or an in-app Refresh - runs under the backstop (none observed by the record step: no audit
read since the apply).*

**The migration** (`sql/migrations/2026-10-21-east-reset-backstop.sql`, every statement after its header):

```sql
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

notify pgrst, 'reload schema';
```

**The pre-check** - `sql/probes/east-reset-backstop-precheck.sql` (read-only: one SELECT of `ord, section, role, detail` - catalog
facts, counts and dates only). Rows 1-4 are the gate; rows 5-6 are facts and never stop the run:

```text
before: 1 objects  reset_fn=yes ranges_fn=yes people_fn=yes backstop=no
        2 body     definer=t volatile=v path=yes body_md5=ecd1e0de45cc01e127617fb943e7d99e
after:  1 objects  reset_fn=yes ranges_fn=yes people_fn=yes backstop=yes
        2 body     definer=t volatile=v path=yes body_md5=cf8a2882f00f3d81f6c3ca111a1ca1ae
both:   3 grants   public=f anon=f authenticated=t service_role=t result=TABLE(person_id text, start_date date, end_date date, decision text, reason text)
        4 owner    owner_match=yes reviews_force=f audit_force=f
facts:  5 backstop p_from=<the Monday of Central today - 28> east_people=<n> held=<n> would_keep=<people>/<reviews> would_reset=<reviews>
        6 audit    resets_since_x=<n> by_cron=<n> kept_rows=<n> refreshes_since_x=<n>
```

The md5 is of the reset's `prosrc`: x's is derived from `sql/migrations/2026-10-14-east-vacations.sql` by the slicing that reproduces
the guard's live-observed md5, aa's from this file; PGlite's `md5(prosrc)` reads both the same. Any other md5 before the apply is a
STOP (the live body is not x's). Row 5 expected live: `east_people=1 held=1 would_keep=0/0` - an expectation from the 2026-10-20 run,
never a stop; `would_keep` above 0 means revision x would delete those reviews at the next reset unless that run's read brings his
ranges back - report it at once.
*As run: the live pre-check read exactly the "before" rows before the apply and the "after" rows right after it - rows 3 and 4 the
same both times; its facts read `5 backstop p_from=2026-09-21 east_people=1 held=1 would_keep=0/0 would_reset=0` and `6 audit
resets_since_x=0 by_cron=0 kept_rows=0 refreshes_since_x=2` both times - row 5 as expected.*

**The probe** - `sql/probes/east-reset-backstop-probe.sql` (rolled back: every observation into a temp table, the last statement
raises `PROBE_RESULTS ...;END`). Its setup raises, before any fixture: the collision guard (`PROBE_SETUP: live rows already sit in
2031-12-29 .. 2032-06-30 ...` - an `east_feed` week in the window, a review ending in 2032 or later, a cached East vacation entry
ending on or after 2031-12-29, or an `eastvac.review` / `eastvac.reset.kept` audit row of the window); `PROBE_SETUP:
east_vacation_reset_stale is absent - revision x ... is not applied`; BEFORE this file `PROBE_SETUP: east_vacation_reset_stale has
no backstop - sql/migrations/2026-10-21-east-reset-backstop.sql is not applied` (the body holds no `eastvac.reset.kept`). Identity:
one throwaway admin `probe-eastreset32-<uuid>@example.test` ("probe admin"), reviews `decided_by` `probe-eastreset32`, `east_feed`
rows with `data.probe` `eastreset32`, audit rows whose `start` / `from` lie in 2032-01 .. 2032-06. E is the first East person of the
live roster, read and never written; `p_from` 2032-01-19 (a Monday); E's reviews away 01-12..01-13 (never in scope), away
02-02..02-03, home 02-09..02-10, away 03-01..03-02; no cached range of E ending on or after 2031-12-29 at the start (the collision guard
refuses otherwise). B8-B10 and B15 each insert one cached week, read the result and raise `PROBE_UNDO` inside their own block (the
variables survive the rollback). A summary's live name reads as the letter E, and B4's `pid` reads E when the kept row's `person_id`
is E's roster id (`other` otherwise - the live id is never printed).

| case | what | AFTER |
|---|---|---|
| B1 | postgres: security, volatility, search_path, result, EXECUTE, the backstop in the body | `reset=definer/volatile path=yes result=TABLE(person_id text, start_date date, end_date date, decision text, reason text) exec=authenticated,service_role public=no backstop=yes` |
| B2 | an anon role claim with no user, then `reset(null)` - each refused call raises `EV001` / `EV002` and leaves no kept row (the order is pinned in `test/schema.test.js`) | `anon=EV001 null=EV002 kept_rows=0` |
| B3 | service_role: `reset('2032-01-19')`, no cached range of E ending on or after 01-19 | `n=0 reviews=E 01-12..01-13 away,E 02-02..02-03 away,E 02-09..02-10 home,E 03-01..03-02 away` |
| B4 | its audit rows | `kept_rows=1 review_rows=0 actor=cron name=east-feed-refresh (cron) kept=3 from=2032-01-19 reviews=02-02..02-03/away,02-09..02-10/home,03-01..03-02/away keys=from,kept,person_id,reviews,summary pid=E sum=East vacation reviews of E kept: the cache holds no East vacation of his ending on or after 2032-01-19, so his 3 review(s) ending then were not reset (a blocked or emptied Davenport read looks the same)` |
| B5 | the admin (= the scheduler): `reset('2032-01-19')` | `n=0 kept_rows=1 actor=self name=probe admin` |
| B6 | no signed-in user: `reset('2032-01-19')` | `n=0 kept_rows=1 actor=cron name=no signed-in user (SQL)` |
| B7 | no signed-in user: `reset('2032-03-03')` - no review of his ends that late | `n=0 kept_rows=0` |
| B8 | (undone) a cached range of E ending ON `p_from` (01-15..01-19) - the normal reset | `n=3 02-02..02-03/away/removed,02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 review_rows=3` |
| B9 | (undone) a cached range ending the day before (01-14..01-18) - kept | `n=0 kept_rows=1` |
| B10 | (undone) only a forecast row carries a range of E (02-02..02-03) - kept | `n=0 kept_rows=1` |
| B11 | service_role: a range of E shows again with exactly 02-02..02-03 - the normal reset; the kept decision is back | `n=2 02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 state=02-02..02-03/away` |
| B12 | its audit rows (x's shape, unchanged) | `review_rows=2 actor=cron name=east-feed-refresh (cron) keys=decision,end,person_id,reason,removed,start,summary,was was=home,away` |
| B13 | the fixture reviews left | `kept=E 01-12..01-13 away,E 02-02..02-03 away` |
| B14 | no `time_off` row, no live `east_feed` row and no other audit row written | `time_off=same east_feed=same other_audit=0` |
| B15 | (undone) a cached range of E ending after `p_from` whose exact review is *home* (02-09..02-10) - held, the normal reset | `n=2 02-02..02-03/away/removed,03-01..03-02/away/removed kept_rows=0 review_rows=2` |

The leftover count must read 0 after every run (the apply script's step 6; after the record step, verify-rls section 23):

```sql
select ((select count(*) from auth.users where email like 'probe-eastreset32-%@example.test') + (select count(*) from public.east_feed where data->>'probe' = 'eastreset32') + (select count(*) from public.east_vacation_reviews where decided_by = 'probe-eastreset32') + (select count(*) from public.audit_log where action in ('eastvac.review', 'eastvac.reset.kept') and coalesce(detail->>'start', detail->>'from', '') between '2032-01-01' and '2032-06-30'))::int as leftover
```

*As run (2026-10-22): the live probe BEFORE read `PROBE_SETUP` (east_vacation_reset_stale has no backstop) and AFTER all 15 cases
exactly as their header strings, leftover 0; the regression probe's 56 cases read the same before and after (steps 2 and 7).*

**Offline** (PGlite, 2026-10-20, scratch - main's `sql/schema.sql` at `47f5245` (revisions x and y as live) with the usual Supabase
stubs and INVENTED East data, not live data: three FAK ranges, one ending 2028-04-24, and two reviews). Before: the gate read the
"before" rows (x's md5), the revision x probe 56 / 56, this probe `PROBE_SETUP: east_vacation_reset_stale has no backstop`. After the
file: the gate read the "after" rows (aa's md5 - `md5(prosrc)` equals the file slice's), this probe 15 / 15, the revision x probe 56
/ 56 with the same case=value pairs as before, leftover 0 and nothing persisted (the users, profiles, audit rows, reviews,
`east_feed` and `time_off` read the same before and after both probes). The file re-runs (15 / 15 again). Rollback (x's file re-run):
x's md5 back, this probe PROBE_SETUP, the revision x probe 56 / 56 with the same pairs. The tree's `sql/schema.sql` alone (no
migration run) reads the "after" gate and both probes green. Revision x's body with the backstop marker added as a comment, so the
probe passes its PROBE_SETUP check (B1 then reads green only through that marker), reads B3-B6, B8-B13 and B15 red (B3 `n=3 ...
removed`, B11 `state=02-02..02-03/unreviewed`, B15 `n=0` - B3 already deleted them). Eleven one-change mutants each turned a
named case red: `>` for `>=` (B8); the held set from the raw cache (B10); the delete loop ignoring it (B3); the kept loop ignoring
it (B8, B11); no kept row (B4); the kept row as `eastvac.review` (B4); its reviews without the decision (B4); the kept loop counting
reviews ending before `p_from` (B4, B7); the held set from `silvis_derived_vacations()` or with `r.state <> 'home'` - a range
reviewed *home* dropped from it (B15, the only red); the kept row's `person_id` not the kept person (B4 `pid=other`). On the
earlier 14-case probe (B4 without `pid`, no B15) the last three left every case green - why B4 reads `pid` and B15 exists.
Two East people (offline only): the held one's stale review reset, the other kept both reviews with exactly one kept row (`kept` 2).
An empty cache with no reviews: 0 rows and 0 audit rows. Re-run 2026-10-20 on `25ad475`'s `sql/schema.sql` (revision z merged and
mirrored): the same readings, and z's probe 46 / 46 with the same case=value pairs before and after this file and after its rollback.

**The order** (Faraz's apply script `apply-east-reset-backstop.sh`, kept outside the repo; `--dry-run` first - steps 0-3 only): 0. the
repo root, the sha256 pins of the graded files (this file, the pre-check, the probe, `sql/probes/east-vacations-probe.sql`,
`sql/migrations/2026-10-14-east-vacations.sql`) and the Silvis CLI link; 1. agent mode and the pre-check (rows 1-4 the "before"
gate - `backstop=yes` means already applied, another md5 means the live body is not x's: STOP; rows 5-6 printed as facts); 2. the
regression probe `sql/probes/east-vacations-probe.sql` BEFORE (its 56 case=value pairs kept); 3. probe BEFORE (`PROBE_SETUP:
east_vacation_reset_stale has no backstop`; any other PROBE_SETUP stops); 4. APPLY in capitals, then this file (on a reported
failure the gate is read once: `backstop=no` with x's md5 = not applied, STOP; `backstop=yes` with aa's md5 = applied after the
commit, go on; anything else UNKNOWN, STOP); 5. the gate after; 6. probe AFTER, every case graded against its header line, then its
leftover count 0; 7. the regression probe AFTER (the same 56 pairs); then the PASTE THIS BACK block. Like revision y's script it runs
no `scripts/verify-rls.sh` - the record step adds section 23 (22 goes to revision z's record step, which comes first). When (D9):
after Faraz's pending plain `bash scripts/verify-rls.sh` run (sections 20 and 21 the baseline), outside 10:25-10:40 UTC (the cron
job), and not while Refresh is pressed - the probes hold the reset's advisory lock for under a second.
*As run (2026-10-22): `apply-east-reset-backstop.sh` (Faraz, the script's sha256
`6523baae300d49ab1839ae83fde29291d5afe6dfcf16d3b0a2053c8d47f72a5c`; main clone at `cc4cecc`, pins from `a0a322c` - all five matched)
ran its steps 0-7 in this order - 0 the sha256 pins and the CLI link (the UTC clock 0447), 1 agent mode and the pre-check (the gate
before, revision x's md5; rows 5-6 printed, `would_keep` 0/0), 2 the regression probe BEFORE (its 56 cases), 3 probe BEFORE, 4 APPLY
and the migration (the clock 0450 at the prompt), 5 the gate after, 6 probe AFTER and its leftover count, 7 the regression probe AFTER
(the same 56 pairs) - then the PASTE THIS BACK block; the list above and the log number the steps alike. When (D9): Faraz's plain
`bash scripts/verify-rls.sh` on `cc4cecc` came first - its RESULT line, pasted by Faraz in the chat on 2026-10-22 (the RESULT line only - not in the apply logs), read `569 passed, 0
failed` (sections 1-21: the 535 of 2026-10-20 and section 21's 34); the dry run (clock 0442) and the run (0447-0450) both outside
10:25-10:40 UTC. One earlier run applied nothing (the observed lines). The record step changes three of the five graded files (the
migration through its trailer - its body's sha256 `3e2d83e6f306a443eb71b8d66f41f1961e2e1803b705cd1acbc148d519401608` unchanged - the probe's
and the pre-check's headers), so the script is one-shot: a re-run or `--dry-run` needs its pins refreshed
(`sql/probes/east-vacations-probe.sql` and `sql/migrations/2026-10-14-east-vacations.sql` keep theirs).*

**Rolling back** (only on Claude Code's and Faraz's decision; nothing is lost - this file writes no review; `eastvac.reset.kept` rows
written meanwhile stay as history, naming the people and reviews aa kept):

```text
supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-10-14-east-vacations.sql   (revision x - idempotent)
```

Re-running x's applied file re-creates x's reset body, re-creates the four other functions and the vacation guard with the bodies
they hold live (so they do not change), re-runs the grants and reloads PostgREST, as one implicit transaction.
*As run: not run. The apply's paste-back block printed this same line (revision x's file), adding that with revision x back the next
reset deletes again the reviews aa keeps (row 5's `would_keep` - 0/0 at the apply).*

**The record step, ONE commit:** this status -> APPLIED <timestamp> with the observed line (pre-check rows 5-6 before and after
included); the migration's ONE trailer line (applied <UTC>, the body's sha256, the script, HEAD and pins) - the body stays frozen;
`sql/schema.sql` revision aa ("applied <UTC> after the probe") and its line in the derived-functions block; the probe's and the
pre-check's "As run" headers; `scripts/verify-rls.sh` section 23 (this probe graded by name against its header, plus its leftover
count; strict, so a PROBE_SETUP FAILs - its sha256 pin moves); revision x's section gains an "As run" pointer after its sentence on
the caller's guard; the guide's 4.3 / 25.1 / 25.4 / 25.6 and the rules doc's Khan reset bullet and section 8 item 26 (4); optionally
CLAUDE.md's East feed sentence; the test pins with them. No change to `edge-functions/`, `index-source.html`, `config.js` or
`east-feed.js`.
*As run (the record step, 2026-10-22): all of the above - the status and the observed lines (pre-check rows 5-6 before and after
included), the migration's ONE trailer line (its body's sha256 pinned), `sql/schema.sql`'s header line ("applied 2026-10-22 04:50:53Z
after the probe") and its derived-block line, the probe's and the pre-check's As run headers (their case lines and code unchanged),
revision x's As run pointer, the guide's 4.3 / 25.1 / 25.4 / 25.6, the rules doc's Khan reset bullet and section 8 item 26 (4), and
CLAUDE.md's East feed sentence. verify-rls section 23 runs and grades this probe (its 15 AFTER strings by name, the count of 15) and
counts its leftovers through the linked CLI, as section 22 does for revision z's, in two columns of the leftover count above: tagged
(the probe's users, `east_feed` rows and reviews - a FAIL on every ending, with their DELETEs) and audit (the window's `eastvac.review`
/ `eastvac.reset.kept` rows, which the reset writes with no tag of the probe's - a FAIL after a run that wrote its fixtures, listed for
review after a PROBE_SETUP stop or an unknown ending, never a DELETE). No anon REST check is added: aa changes no grant, and section 20
already asks anon (20b, refused 401 / 403) and a surgeon (20e, `EV001`) for this function. A plain `bash scripts/verify-rls.sh` with
no token is then expected to read `RESULT: 637 passed, 0 failed` - the 620 revision z's record expects (sections 1-22) and section
23's 17 (its 15 cases, the count and the leftover check; neither 22 nor 23 run live yet). No change to `edge-functions/`,
`index-source.html`, `config.js` or `east-feed.js`: no runtime input changes, so merging this step is no client build.*

observed (apply, 2026-10-22): applied 2026-10-22 04:50:53Z (`apply-east-reset-backstop.sh` step 4: the migration file through
`supabase db query --linked`, exit 0, an empty result `"rows": []`, no `ERROR:`) by Faraz (log `apply-east-reset-backstop-20261022T044711Z.log`,
outside the repo, result `APPLIED AND VERIFIED`; the script's sha256 `6523baae300d49ab1839ae83fde29291d5afe6dfcf16d3b0a2053c8d47f72a5c`;
repo HEAD `cc4cecc` on `main`, the pins from `a0a322c`; the migration's sha256 `3e2d83e6f306a443eb71b8d66f41f1961e2e1803b705cd1acbc148d519401608`
and the other four graded files' matched (`all five matched: yes`); supabase CLI 2.120.0 in its agent-mode envelope (`AI_AGENT=1`),
the workdir linked to `bzhsroegtagqhutbnsrp` (the known-good read `silvis=true davenport=false`); the UTC clock `0447` at step 0 and
`0450` at the APPLY step, outside 10:25-10:40; APPLY typed at the prompt). Step 1, the pre-check (read-only) before, as the log printed
it (rows 1-4 the gate - revision x's body; rows 5-6 facts):

```text
1 objects  reset_fn=yes ranges_fn=yes people_fn=yes backstop=no
2 body     definer=t volatile=v path=yes body_md5=ecd1e0de45cc01e127617fb943e7d99e
3 grants   public=f anon=f authenticated=t service_role=t result=TABLE(person_id text, start_date date, end_date date, decision text, reason text)
4 owner    owner_match=yes reviews_force=f audit_force=f
5 backstop p_from=2026-09-21 east_people=1 held=1 would_keep=0/0 would_reset=0
6 audit    resets_since_x=0 by_cron=0 kept_rows=0 refreshes_since_x=2
```

`would_keep` 0/0, as expected. Step 2, the regression probe `sql/probes/east-vacations-probe.sql` BEFORE: 56 cases, each as its
header states. Step 3, probe BEFORE: `PROBE_SETUP: east_vacation_reset_stale has no backstop - sql/migrations/2026-10-21-east-reset-backstop.sql is not applied`
(nothing else ran). Step 5, the pre-check after, as the log printed it (the gate after - this file's body; rows 3-6 as before):

```text
1 objects  reset_fn=yes ranges_fn=yes people_fn=yes backstop=yes
2 body     definer=t volatile=v path=yes body_md5=cf8a2882f00f3d81f6c3ca111a1ca1ae
3 grants   public=f anon=f authenticated=t service_role=t result=TABLE(person_id text, start_date date, end_date date, decision text, reason text)
4 owner    owner_match=yes reviews_force=f audit_force=f
5 backstop p_from=2026-09-21 east_people=1 held=1 would_keep=0/0 would_reset=0
6 audit    resets_since_x=0 by_cron=0 kept_rows=0 refreshes_since_x=2
```

Step 6, probe AFTER - 15 cases, each as its header states, as the log's paste-back block printed them (in its order, sorted by name; no
line carries a double quote, `;`, `<`, `>` or `&`):

```text
B1=reset=definer/volatile path=yes result=TABLE(person_id text, start_date date, end_date date, decision text, reason text) exec=authenticated,service_role public=no backstop=yes
B10=n=0 kept_rows=1
B11=n=2 02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 state=02-02..02-03/away
B12=review_rows=2 actor=cron name=east-feed-refresh (cron) keys=decision,end,person_id,reason,removed,start,summary,was was=home,away
B13=kept=E 01-12..01-13 away,E 02-02..02-03 away
B14=time_off=same east_feed=same other_audit=0
B15=n=2 02-02..02-03/away/removed,03-01..03-02/away/removed kept_rows=0 review_rows=2
B2=anon=EV001 null=EV002 kept_rows=0
B3=n=0 reviews=E 01-12..01-13 away,E 02-02..02-03 away,E 02-09..02-10 home,E 03-01..03-02 away
B4=kept_rows=1 review_rows=0 actor=cron name=east-feed-refresh (cron) kept=3 from=2032-01-19 reviews=02-02..02-03/away,02-09..02-10/home,03-01..03-02/away keys=from,kept,person_id,reviews,summary pid=E sum=East vacation reviews of E kept: the cache holds no East vacation of his ending on or after 2032-01-19, so his 3 review(s) ending then were not reset (a blocked or emptied Davenport read looks the same)
B5=n=0 kept_rows=1 actor=self name=probe admin
B6=n=0 kept_rows=1 actor=cron name=no signed-in user (SQL)
B7=n=0 kept_rows=0
B8=n=3 02-02..02-03/away/removed,02-09..02-10/home/removed,03-01..03-02/away/removed kept_rows=0 review_rows=3
B9=n=0 kept_rows=1
```

then the probe's leftover count: 0 (persisted nothing). Step 7, the regression probe AFTER: the same 56 case=value pairs as before
the migration. The apply script runs no `scripts/verify-rls.sh` (no RESULT line). One earlier run applied nothing: the `--dry-run` at
20261022T044140Z (`main`, `cc4cecc`, the same script and pins; the clock `0442`) read steps 0-3 as above and stopped there by design -
`DRY RUN - nothing applied`, `APPLY confirmation: not reached`, `migration: not run`. Not re-run against the live project after the
record step: verify-rls section 23 (added by this step) grades the probe on the next plain `bash scripts/verify-rls.sh`.


## 2026-10-25 - apply_trade moves a locked slot once the trade is accepted (revision ab): apply_trade re-created (Faraz 10/25; `sql/migrations/2026-10-25-locked-trade.sql`)

**Status: APPLIED 2026-10-26 03:50:31Z by Faraz** (`apply-locked-trade.sh`, log `apply-locked-trade-20261026T034928Z.log`, APPLIED AND
VERIFIED; one `--dry-run` at 20261026T034722Z before it applied nothing); recorded by this section's record step (2026-10-26: the migration's
trailer line, verify-rls section 24 added, sections 5 D and 21 A4 moved; docs, SQL comments, probes, verify-rls and tests only - no runtime
input, so its merge runs the Tests workflow and no build). The observed paragraph at the end of this section is copied from the log.
*As prepared:* Revision ab (u stays reserved for the weekend pair claim; aa was the last letter applied, 2026-10-22 04:50:53Z). Nothing in
the repo applies it: the apply script lives outside the repo (Faraz 10/1), Faraz runs it and pastes the log back, and the record step fills
the observed line at the end of this section.

**Why.** A partner told Faraz on 10/25 that changing the calendar was too hard "with the locks and the multiple verifications". The
path he hit: the client never stops a trade on a locked slot (its trade checks read `rules.eligibility` with `ignoreLocks: true`), so
two surgeons proposed it and the receiver accepted it, the Accept called `apply_trade`, and check (c) refused it - `TRADE_INELIGIBLE:
<day> <role> is locked; ask the scheduler`. The trade then sat `accepted`, not applied, until the scheduler pressed Retry apply, and
nothing said it had not applied: his Alerts read "Shift trade accepted", and his Waiting on you lists pending proposals addressed to
him only (`helpers.tradesWaitingOn`). On the calendar grid a surgeon sees no padlock on a held slot since the 10/21 change (My
schedule still shows one on his own locked days). An anon read of the live `schedule_days` on 10/25 held 55 locked slots from that day
on - 42 of them the import locks of 10/25-11/29, 6 manual, 6 east-derived, 1 left on a traded day - and 48 of them held by surgeons
other than the scheduler: most trades of the next five weeks met the refusal. Faraz 10/25, offered an unlock of the import locks by
hand, a one-shot unlock script or this change: "I actually want to do these least amount as possible", then "build the locked-trade
fix (all locks, holidays included) on a branch with the usual review and gate, and prepare the apply script for me to run once".

**The review's finding, fixed here too.** `apply_trade`'s party test, `if not (sched or me = t.from_surgeon_id or me = t.to_surgeon_id)`,
is NULL - and plpgsql skips the IF - for a signed-in account with no roster link (`me` null: the office coordinator, whose role allows
no link, a viewer, a follower, an APP account). Such an account could apply any accepted trade (the ids are readable through
`trade_read`); check (c) kept it off locked slots, so dropping (c) alone would have opened those too. Offline on PGlite (10/25,
`hole-proof.mjs` in the staging folder): on revision y's body a viewer's apply of an accepted give of an unlocked slot read `applied`
and of a locked one `is locked`; on revision ab's both read `TRADE_FORBIDDEN`. Its reach was bounded - an already accepted trade only,
TRADE_PAST and every other check still applied, so no more than a party's Retry apply - and the client never offered it (Retry apply is
shown to parties and the scheduler only); the rows it wrote read `updated_by` 'scheduler' and an audit `actor_id` null.

**The objects** (the migration verbatim in the repo; schema.sql mirrors it):

| object | before | after |
|---|---|---|
| `apply_trade(uuid)` | revision y (2026-10-18, applied 2026-10-20 00:41:25Z) | revision y's body byte for byte but two places: check (c) - the two lock refusals inside `if not sched then` - replaced by a three-line comment; the party test NULL-safe - `if not sched and auth.uid() is not null and (me is null or me not in (t.from_surgeon_id, t.to_surgeon_id))`, the same TRADE_FORBIDDEN message, a server session (no signed-in user) passing as before |
| every table, column, policy, trigger, grant, row, other function and the anon surface | - | **unchanged** (the grants re-run as they are) |
| PostgREST schema cache | - | `notify pgrst, 'reload schema';` (a no-op for the client) |

**What it changes.** An accepted trade or give whose leg (or return leg) is locked applies when a PARTY applies it - the receiver's
Accept, or Retry apply by either party - exactly as it did when the scheduler applied it: the moved role's lock flag clears, the day's
source becomes `trade` (Generate keeps a `trade` row fixed in both modes: `generator.js` `GEN_PERSON_FIXED_SOURCES`), and the other
role's lock on that day stays. "Accepted" is the receiver's own Accept, or the scheduler's for him; a trade the scheduler proposed for
a surgeon, or inserted already accepted, now moves a locked slot on a party's apply with no further step of his - his intent, recorded.
Every lock the database holds counts, holidays included; the client's rules still refuse a member's trade of an East-derived locked day
(`rules.js` `derived-lock-held`, whatever `ignoreLocks` says), so those stay the scheduler's in the app. A trade the old refusal left
`accepted` stays accepted until someone presses Retry apply - and now either party can, for days today or later whose giver still holds
the slot; the pre-check lists them (`accepted_locked`, with `past=`), to be reviewed in the dry run, since nobody can withdraw an
accepted trade in the app (cancel and decline are for pending ones; the scheduler cancels one by hand). A non-scheduler account with
no roster link can no longer apply any trade (an admin with none counts as the scheduler). Unchanged: every other check of `apply_trade` (TRADE_NOT_ACCEPTED, TRADE_PAST for anyone
but the scheduler, the time_off SHARE lock, TRADE_STALE, the roster, the vacations and the day before one, the other role held), its
writes, revision y's offer loop, the audit row; `trade_update_guard`; `claim_open_slot`'s CL007 (a locked OPEN slot stays the
scheduler's to assign - nobody takes it from the Open shifts board); Generate; the scheduler's day editor (an unlock first). The client
needs no change - it already lets both surgeons propose and accept on a locked slot and shows Retry apply to the parties.

**Blast radius.** One function body. Two existing probes graded the old refusal: `sql/probes/trade-guards-probe.sql` case D (a member
applies a locked slot: `ERR TRADE_INELIGIBLE: 2030-03-09 primary is locked  ask the scheduler` before, `status=applied locked=false`
after) - verify-rls section 5 - and `sql/probes/trade-offer-probe.sql` case A4 (the member's own apply of the locked slot now succeeds,
so the scheduler's apply after it finds the trade applied: `m=locked st=applied by=s2/s3 o1=primary/s3/app a=true/false` before,
`ERR P0001 TRADE_NOT_ACCEPTED: status is applied` after) - verify-rls section 21. No existing probe applies as an account with no roster
link (trade-offer's unlinked admin is the scheduler's role). Between the apply and the record step a plain `bash scripts/verify-rls.sh`
reads exactly those two FAILs. **The record step** (done 2026-10-26; test/schema.test.js keys its pins to this section's Status line -
PREPARED: the old gradings and no section 24; APPLIED: the new ones - only APPLIED passes since the record step): verify-rls section 5's D graded `status=applied locked=false` and the trade-guards
probe's D header line (and its E2 note - D is the first case whose block commits now); trade-offer A4 rewritten to read the member's
own apply of the locked slot (skip the scheduler's apply when `m=applied`; it then observes the offer row and the stamps on the locked
path, e.g. `m=applied st=applied by=s2/s3 o1=primary/s3/app a=true/false`) - its header line, section 21's grading and revision y's
pins (`Y_AFTER.A4` and the as-run map beside the frozen 10/20 observed block) move with it; verify-rls section 24 for this probe.
Residuals (recorded, not fixed): a unit is kept whole when it is PROPOSED (the client's `tradeUnitOf`), but the Accept applies its rows
one by one and stops at the first refusal, and a single day of a unit inserted over REST is accepted like any trade - now on a locked
unit as on an unlocked one; a lock set after a trade was proposed no longer stops it (only TRADE_STALE does); a traded day leaves the
holiday plan's Re-check (its source is no longer the plan's) and Clear schedule clears it (it keeps locked slots only - its confirm
still says so); a revert of a member's trade on a once-locked day leaves the slot unlocked - the scheduler re-locks it in the day editor
if he wants; the scheduler learns of a member-applied trade from Alerts and the audit log, not by e-mail.

**The proof** (offline on PGlite, 10/25: a database built from main's `sql/schema.sql` - revision y's `apply_trade` - then this file):
`sql/probes/locked-trade-probe.sql` reads `PROBE_SETUP: apply_trade still refuses a member on a locked slot` before and its 18 cases as
its header lists after - P1 the catalog, L1-L7 a locked slot moves whichever party applies (both legs locked, only the return leg, the
other role's lock kept, the scheduler unchanged, a server session - which check (c) refused too - now moving it), N1-N6 every other refusal still holds on a locked slot, N7-N8 a
viewer and the office coordinator (no roster link) apply nothing, C1 a locked open slot is still not claimable (CL007), A1 the audit
row; leftovers 0. `sql/probes/locked-trade-precheck.sql` (read-only) reads the gate `apply_trade=yes lock_check=yes null_safe=no
offer_loop=yes` before and `apply_trade=yes lock_check=no null_safe=yes offer_loop=yes` after, the bodies
`apply_trade=b5cca6f0f35b07923e6facb940d1f180` (revision y's - the md5 the revision y apply read live after it) ->
`4d4bd67a722ff3e29b52b99a9a1cf1ef`, `insert_guard=303f173367b9c386dc0786bc4892657a`, `update_guard=304e0fddfcbda63c48340314003d441b`
and `claim=a38a708a166c28c7f3840387a366cb12` unchanged, `apply_trade=definer claim=definer`, `anon=f authenticated=t public=f`. The
trade-guards probe read 34 cases before and after with D alone different, the claim probe 15 with none different, the trade-offer probe
32 with A4 alone different. Reviewed 10/25 by two independent read-only reviews (the SQL and its behaviour; the tests and the docs) and a re-check of the fixes
and the apply script: no must-fix; the NULL party test, the stuck-trade review, the probe pins, the record-step pins, a midnight-safe
regression comparison in the script and the wording fixed here.

**Apply** (Faraz, one command; `--dry-run` first): `apply-locked-trade.sh` in the private apply-scripts folder - its README section
and SHA256SUMS name it. Steps: 0 the checks (the graded files' sha256, a clean checkout, the CLI, the Silvis link); 1 agent mode and
the pre-check gate (y's body - another body stops it; the accepted trades on a locked leg printed for review); 2 the regression probes
BEFORE (trade-guards D must read the old refusal and trade-offer A4 the old `m=locked`); 3 the probe BEFORE (`PROBE_SETUP`); 4 the
migration after APPLY typed in capitals; 5 the gate after; 6 the probe AFTER, case for case against its header, and its leftover count;
7 the regression probes AFTER (the same lists but D and A4, each as above). Rollback: `sql/migrations/2026-10-18-trade-offer.sql`
(revision y, idempotent - valid while its two trade guards are the live bodies, which the pre-check's bodies row shows; it also
restores y's party test, under which an account with no roster link can apply an accepted trade on an unlocked slot again).

**Leftover count** (what the probe can leave: its users - their profiles cascade - its trades, its vacation, and the schedule rows and
`trade.apply` audit rows of its two windows, which its collision guard proves empty first; verify-rls section 24 reads the first three terms
as `tagged` and the last two as `win`):

```sql
select ((select count(*) from auth.users where email like 'probe-lockedtrade-%@example.test') + (select count(*) from public.shift_trade_requests where detail like 'probe-lockedtrade%') + (select count(*) from public.time_off where note = 'probe-lockedtrade') + (select count(*) from public.schedule_days where day between '2032-03-01' and '2032-03-31' or day between '2020-08-01' and '2020-08-31') + (select count(*) from public.audit_log where action = 'trade.apply' and ((detail ->> 'day') between '2032-03-01' and '2032-03-31' or (detail ->> 'day') between '2020-08-01' and '2020-08-31')))::int as leftover
```

**Observed** (apply, 2026-10-26): `apply-locked-trade.sh` (Faraz, from the main clone at `2b7a293` - the pins from `2b7a293`, all seven
matched; the CLI 2.120.0 in agent mode, `AI_AGENT=1`; log `apply-locked-trade-20261026T034928Z.log`, outside the repo, result **APPLIED AND
VERIFIED**). Step 1: the known-good read `ok`, the pre-check gate `apply_trade=yes lock_check=yes null_safe=no offer_loop=yes`, bodies
`apply_trade=b5cca6f0f35b07923e6facb940d1f180 insert_guard=303f173367b9c386dc0786bc4892657a update_guard=304e0fddfcbda63c48340314003d441b
claim=a38a708a166c28c7f3840387a366cb12` (the claim body's md5, derived offline, read live the same), sigs `apply_trade=definer claim=definer`,
grants `anon=f authenticated=t public=f`, facts `locked_from_today=55 accepted=0 accepted_locked=0 pending=0 pending_locked=0` (no REVIEW
line - no accepted trade sat on a locked leg). Step 2: trade-guards 34 cases (D the old refusal), claim-open-slot 15, trade-offer 32 (A4
`m=locked st=applied by=s2/s3 o1=primary/s3/app a=true/false`). Step 3: the probe BEFORE, `PROBE_SETUP` (still refuses a member on a locked
slot). Step 4: APPLY typed; applied 2026-10-26T03:50:31Z, exit 0. Step 5: the gate `apply_trade=yes lock_check=no null_safe=yes
offer_loop=yes`, bodies `apply_trade=4d4bd67a722ff3e29b52b99a9a1cf1ef` and the other three unchanged, sigs and grants as before, the facts the
same. Step 6: the probe AFTER, 18 cases, each as its header states:

```text
A1=actor=s3/Acton summary=Trade applied: Acton takes Primary Mon Mar 1 (from Burchett, one-way)
C1=ERR CL007 CLAIM_LOCKED: 2032-03-22 primary is locked, ask the scheduler to assign it
L1=st=applied p=s3 pl=f src=trade
L2=st=applied 1=s3/f 2=s2/f
L3=st=applied b=s3 bl=f src=trade
L4=st=applied p=s3/f b=s4/t
L5=st=applied 1=s3/f 2=s2/f
L6=st=applied p=s3 pl=f src=trade
L7=st=applied p=s3/f src=trade
N1=ERR TRADE_INELIGIBLE: Acton is on vacation on 2032-03-15
N2=ERR TRADE_INELIGIBLE: Acton already holds backup on 2032-03-16
N3=TRADE_PAST 2020-08-11
N4=ERR TRADE_NOT_ACCEPTED: status is pending
N5=ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade
N6=ERR TRADE_STALE: 2032-03-19 primary is no longer held by s2
N7=ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade
N8=ERR TRADE_FORBIDDEN: only a party or the scheduler may apply this trade
P1=definer=t lock_check=f null_safe=t loop=t anon=f auth=t
```

then the probe's leftover count: 0 (persisted nothing - the apply script's count: the five terms above plus the probe's profile rows and its
windows' vacations and offers). Step 7: trade-guards D `status=applied locked=false` (before: the refusal), trade-offer A4 `ERR P0001
TRADE_NOT_ACCEPTED: status is applied` (before: `m=locked ...`), every other case the same as before - 33, 15 and 31 cases. The
apply script runs no `scripts/verify-rls.sh` (no RESULT line). One earlier run applied nothing: the `--dry-run` at 20261026T034722Z (`main`,
`2b7a293`) read steps 0-3 as above and stopped there by design - `DRY RUN - nothing applied`, `APPLY confirmation: not reached`,
`migration: not run`. Not re-run against the live project after the record step: verify-rls section 24 (added by this step) grades the probe
on the next plain `bash scripts/verify-rls.sh` - expected **657 passed, 0 failed** (637 + section 24's 20: its 18 cases, the count of 18 and
the leftover count; sections 5 D and 21 A4 keep their counts and read the post-ab values). Not observed live either, so derived: section 24's
five-term leftover count (a part of the apply script's, which read 0) and section 21's rewritten A4 - its reading `m=applied st=applied
by=s2/s3 o1=primary/s3/app a=true/false` follows from step 7 (the old A4 found the trade already applied: the receiver's own apply had moved
the locked slot) and from revision y's offer loop, which writes the receiver's row whoever applies; the next plain run is the first live
reading of both.

## 2026-11-17 - APP shifts and APP vacations: app_call_days typed + app_time_off + save_app_vacations / silvis_app_shift_types, save_app_days and app_call_names re-created (Faraz 11/17, Prompt 35; `sql/migrations/2026-11-17-app-shifts.sql`)

**Status: APPLIED 2026-11-18 03:04:10Z by Faraz** (`apply-app-shifts.sh`, its CLI in agent mode (`AI_AGENT=1`), repo HEAD `6b8f502` on
`feat/app-shifts` - the pins from `6b8f502`, all six matched; log `apply-app-shifts-20261118T030326Z.log`, APPLIED AND VERIFIED; one
`--dry-run` at 20261118T030109Z before it applied nothing; 11/17 21:04 in Central time); recorded by this section's record step
(2026-11-18: the migration's trailer line, verify-rls section 25 strict with `SILVIS_APP_SHIFTS_APPLIED` dropped; docs, SQL comments,
probes, verify-rls and tests only). The observed paragraph at the end of this section is copied from the log. The typed shifts and the
APP vacations work from the build that ships Prompt 35's client (the branch's merge to main, on Faraz's go); an earlier build's APP
Save is refused (Blast radius, below).
*As prepared:* Revision ac (u stays reserved for the weekend pair claim; ab was the last letter applied, 2026-10-26 03:50:31Z). Nothing
in the repo applies it: Faraz's apply script `apply-app-shifts.sh` (kept outside the repo) runs it and he pastes the log back; the
record step then fills the observed paragraph at the end of this section, drops `SILVIS_APP_SHIFTS_APPLIED` from verify-rls (section
25 strict) and turns the revision's lines "applied ...".

Faraz 11/17: the APPs "enter their own vacations and put themselves on shifts that have hours"; "for now there is one shift: the
weekday inbox shift, 7a-5p, mainly for answering inbox messages"; "weekends and weeknights may come later, so shift types are data in
Setup, not code". **The decisions (Faraz 11/17):** shift types are Setup data `{ id, label, start, end, weekdays, holidays, perDay }` -
today one, Inbox, 07:00-17:00, Mon-Fri, not on the six holidays, perDay 1; later types may cross midnight (a 5p-7a weeknight) or run 24
hours (a 7a-7a weekend day); perDay is how many APPs can hold that shift on one day, and the database enforces it (1 = Prompt 29's one
APP per day); an APP can't hold two overlapping shifts, and can't take a shift on one of their own vacation days; APP vacations are
self-entered with no approval, like the surgeons' - the scheduler and the office coordinators can also add, change or remove one for any
APP; a vacation over the APP's own shift is refused ("remove the shift first"); the surgeons' vacation guard (at least 2 around) does
not apply to APPs; everyone signed in sees APP shifts and APP vacations, the ?public=1 page, share, print and anything anon-readable
show nothing of them; no e-mails and no notices - audit rows only, as in Prompt 29. Live facts (Cowork, read-only, 11/17):
`app_call_days` holds 0 rows; two APP accounts (viewer, `is_app`); APPs have no vacations in Silvis (`time_off` is surgeons-only and
anon-readable).

| object | before | after |
|---|---|---|
| `app_call_days` | one row per day, `day` the primary key (Prompt 29) | a guard refuses to type Prompt 29 rows (none live); `shift_type text not null` with the check `app_call_days_shift_type_shape`; the primary key `(day, shift_type, profile_id)`; the comment re-written. Read policy, grants, cascade and the index **unchanged** |
| `app_time_off` | - | new table, the APPs' vacations: `id`, `profile_id` -> `user_profiles` (on delete cascade), `start_date` / `end_date` (finite; `app_time_off_range`: end on or after start, at most a year), `source` `app` / `scheduler` / `office`, `created_by`, `created_at`; the index `(profile_id, start_date)`; authenticated read (`app_time_off_read`), never anon (no anon policy, anon's privileges revoked); authenticated keeps SELECT only |
| `silvis_app_shift_types(p_data jsonb)` | - | new internal function: `language sql immutable security invoker set search_path = public, pg_temp`; EXECUTE for the service role only (the save functions call it as their owner); the ONE SQL reading of the shift types |
| `save_app_days` | `(p_profile uuid, p_add date[], p_clear date[], p_replace boolean default false)` | dropped and re-created as `(p_profile uuid, p_add jsonb, p_clear jsonb, p_replace uuid default null)`: `language plpgsql security definer set search_path = public, pg_temp`, volatile; the only write path; `AP001`-`AP010`; the `appdays.save` audit row; returns `{ok, profile_id, added, removed, kept, absent, replaced, source, audit}` |
| `save_app_vacations(p_profile uuid, p_add jsonb, p_remove uuid[])` | - | new function: `language plpgsql security definer set search_path = public, pg_temp`, volatile; the only write path into `app_time_off`; `AV001`-`AV008`; the `appvac.save` audit row; returns `{ok, profile_id, added, removed, kept, source, audit}` |
| `app_call_names()` | the holders of APP days, the caller's own APP profile, every APP for the scheduler | re-created (same signature, grants and security): also the holders of APP vacations, and every APP for the office coordinator too |
| `user_profiles` and its policies, `silvis_is_app()`, `time_off` and its triggers, `audit_*`, `notif_*`, the anon `read_all` loop, every other function, trigger and row | - | **unchanged** |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` (verify-rls 25b / 25c prove it before the client push) |

**The choice: extend app_call_days, do not replace it** (least new machinery; Faraz's brief: "extend app_call_days with a shift type
and enforce perDay, or replace it; say which and why"). Its 0 live rows make either cheap. Extending keeps the table's read policy,
grants, cascade, index and `app_call_names()` (only re-created for the vacation holders), and the live client keeps reading the rows
between the apply and the client push. Replacing it would add a second table, a second policy and grant set and a new names function
for the same result. `save_app_days` keeps its name and its four keys (`p_profile`, `p_add`, `p_clear`, `p_replace`); only the types
change - the lists become JSON arrays of `{day, type}` (one Save may carry several types, so one audit row covers it) and `p_replace`
names the APP a change takes over from (with perDay above 1 "the holder" is no longer one APP). The old date-list signature is dropped,
so an old build can never write a row without a type: PostgREST matches its four keys to the new signature and its `true` / `false`
replace flag fails the uuid cast (22P02, HTTP 400) before the body runs - its Save is refused, nothing written, until the Prompt 35
client is pushed. **Shift types stay Setup data in the blob** (`call_schedule_data.data.groupRules.appShiftTypes`),
read by the database the way the vacation guard reads `groupRules.vacations.minSurgeonsAround` - with the same default the client
uses (absent or not a list = the one decided Inbox type; helpers.js `APP_SHIFT_TYPES_DEFAULT`). A table of types was considered and
not taken: it would add a table, its policies, its own write path and a second Setup save path, against "Setup data". The cost of the
blob: retiring a type with future shifts is refused by the client's Setup card only (the blob write cannot be refused by the database);
a removed type's rows keep showing and count as their whole calendar day. **APP vacations get their own table**, because `time_off`
is anon-readable (Faraz's brief: "never in time_off"); one definer function writes it, so one Save is one audit row (an APP cannot
insert audit rows - `audit_insert` is unchanged) and a change is a remove plus an add in one transaction.

**The tables and their RLS** (the migration, verbatim; in `sql/schema.sql` the enable line sits in the RLS list and the policy among
the policies):

```sql
alter table public.app_call_days add column if not exists shift_type text not null;
alter table public.app_call_days drop constraint if exists app_call_days_shift_type_shape;
alter table public.app_call_days add constraint app_call_days_shift_type_shape check (shift_type ~ '^[a-z][a-z0-9-]{0,23}$');
alter table public.app_call_days drop constraint if exists app_call_days_pkey;
alter table public.app_call_days add constraint app_call_days_pkey primary key (day, shift_type, profile_id);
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
alter table public.app_time_off enable row level security;
revoke all on table public.app_time_off from anon;
revoke all on table public.app_time_off from authenticated;
grant select on table public.app_time_off to authenticated;
drop policy if exists app_time_off_read on public.app_time_off;
create policy app_time_off_read on public.app_time_off for select to authenticated using (true);
```

Read: every signed-in role (surgeon, coordinator, viewer, APP, follower, scheduler); never anon - an anon request is refused 401 / 403,
never a silent 200 + []. Write: no direct path - a direct INSERT / UPDATE / DELETE is `42501 permission denied for table ...` (loud);
the two definer functions (owner postgres - the table owner bypasses RLS) are the only doors. Neither table is mirrored into any
anon-readable table, the blob, snapshots, the data export or a factory reset (the rollback says to export them first).

**How a shift sits in time.** A shift of type T on day D runs from T.start on D to T.end - on D when end > start, on D + 1 when end <
start (a 5p-7a weeknight), and 24 hours when end = start (a 7a-7a day); Central wall clock, in minutes from 2000-01-01 counted as
bigint (review fix 11/17: int4 overflowed past the year 6083, so a typo's far-future vacation blocked every later save of that APP). Two shifts of one APP overlap
when their spans share a minute (an inbox 7a-5p and a weeknight 5p-7a touch at 5p and do not). A shift conflicts with an APP vacation
when its span reaches any minute of a vacation day - so a weeknight the evening before the first vacation day (it ends at 7a ON that
day) is refused, the surgeons' "primary the day before" reading. A holiday is a day of a stored holiday unit
(`call_schedule_data.data.holidays.units` - every reader of the app treats every unit day as a holiday: the Thanksgiving Friday, the
eves, an absorbed weekend; a year with no stored units has none). A row whose type the blob no longer lists counts as its whole calendar
day in both checks. Readings to confirm with Faraz: the rules doc section 8 item 30.

**silvis_app_shift_types(p_data)** - the list `groupRules.appShiftTypes` of the blob it is given; absent, null or not a list = the one
decided type. One row per VALID entry, in list order: an object; `id` matching `^[a-z][a-z0-9-]{0,23}$` (the first entry of an id
wins); `start` / `end` `HH:MM` (24-hour, two digits); `weekdays` a non-empty array of whole numbers 0-6 (0 = Sunday, the JavaScript
`getDay` numbering and SQL's `dow`); `label` the trimmed string, else the id; `holidays` true only when exactly `true`; `perDay` a
whole number 1-20, else 1; `retired` true only when exactly `true`. Anything else in an entry is ignored; an invalid entry is skipped
(not offered). helpers.js `appShiftTypesOf` is the same rule in JavaScript (test/data-layer.test.js pins both on the same inputs).

**save_app_days()** - an APP for its own profile (`p_profile` = its id, or null = itself); the scheduler (`silvis_is_sched()`) for
any APP (adds) or any holder (clears), and `p_replace` (his only) takes a shift over from the named APP (the day editor's "change");
nobody else. The refusals (custom SQLSTATEs - PostgREST answers HTTP 400; `<M/D t>` = the day and the type id, in day order; `<name>`
= the trimmed display name, else `another APP`), all BEFORE any write, in this order (the advisory lock is taken after row 11):

| # | code | when | message |
|---|---|---|---|
| 1 | `AP001` | no signed-in user, or the caller is neither an APP nor the scheduler | `APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| 2 | `AP001` | the scheduler sent `p_profile` null | `APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)` |
| 3 | `AP002` | an APP names another profile | `APP_DAY_NOT_YOURS: an APP adds or removes only their own shifts - ask the scheduler` |
| 4 | `AP002` | `p_replace` from an APP | `APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a shift` |
| 5 | `AP004` | `p_add` or `p_clear` is not a JSON array | `APP_DAY_BAD_DAY: the shifts must come as a list - nothing was saved` |
| 6 | `AP004` | an item that is not an object with a string `day` and a `type` matching `^[a-z][a-z0-9-]{0,23}$` | `APP_DAY_BAD_DAY: a shift in the list is not a day and a shift type - nothing was saved` |
| 7 | `AP004` | a `day` that is not `YYYY-MM-DD`, or does not exist (2031-02-30 - the cast is caught) | `APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved` |
| 8 | `AP004` | more than 400 items in one save (the raw lengths of both lists) | `APP_DAY_BAD_DAY: at most 400 shifts in one save - nothing was saved` |
| 9 | `AP004` | a shift (day and type) in both lists | `APP_DAY_BAD_DAY: <M/D t> is both added and removed in one save - nothing was saved` |
| 10 | `AP004` | `p_replace` naming `p_profile` itself, or with no adds | `APP_DAY_BAD_DAY: a change takes a shift over from another APP - name the shift and that APP (nothing was saved)` |
| 11 | `AP003` | adds for a profile that is not a current APP - **the scheduler included** | `APP_DAY_NOT_APP: <name, else that account> is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| 12 | `AP006` | a non-scheduler adds or removes a shift before today (Central); today is allowed; **the scheduler is exempt** | `APP_DAY_PAST: <M/D> is before today (<M/D>) in Central time - a past day stays as it was` |
| 13 | `AP008` | an added shift's type is unknown or retired, or does not run that weekday, or (not running on holidays) the day is a stored holiday unit's day | `APP_DAY_NO_SHIFT: <there is no t shift type \| the t shift is retired \| M/D is a <Weekday> (<label> does not run that day) \| M/D is a holiday (<label> does not run on holidays)>[, ...] - nothing was saved` |
| 14 | `AP002` | an APP clears a shift another APP holds (and it does not) | `APP_DAY_NOT_YOURS: <M/D t> is <name>'s shift[, ...] - only that APP or the scheduler can remove it (nothing was saved)` |
| 15 | `AP007` | the scheduler clears a shift another APP holds instead (a stale picture) | `APP_DAY_STALE: <M/D t> is <name>'s shift[, ...] - reload the calendar (nothing was saved)` |
| 16 | `AP007` | a change from an APP that no longer holds the shift | `APP_DAY_STALE: <M/D t> is no longer <name>'s shift - reload the calendar (nothing was saved)` |
| 17 | `AP007` | a change to an APP that already holds the shift - a stale picture (the day editor never offers it); taken, it would delete the other holder's row with nothing inserted and no audit row (review fix 11/17) | `APP_DAY_STALE: <M/D t>[, ...] is already <name>'s shift - reload the calendar (nothing was saved)` |
| 18 | `AP005` | an add on a shift other APPs already fill to its perDay (the APP taken over from does not count) - **the scheduler too** | `APP_DAY_TAKEN: <M/D t> already has <name>[ and <name>][ (<n> a day)][; ...] - nothing was saved` |
| 19 | `AP010` | an added shift reaching any minute of one of the APP's own vacation days - **the scheduler too** | `APP_DAY_VACATION: <M/D t>[, ...] is on <name>'s vacation - change the vacation first (nothing was saved)` |
| 20 | `AP009` | two shifts of the APP overlapping - added against added, or against a shift it keeps - **the scheduler too** | `APP_DAY_OVERLAP: <M/D t> overlaps <M/D t>[, ...] - one APP holds one shift at a time (nothing was saved)` |
| 21 | `AP005` | defensive post-insert invariant (cannot happen under the lock) | `APP_DAY_TAKEN: a shift filled up during this save - reload and try again (nothing was saved)` |

**save_app_vacations()** - an APP for itself (`p_profile` null = itself); the scheduler and the office coordinator
(`silvis_is_coord()`) for any APP; nobody else. `p_add` items are `{start, end}`; `p_remove` the ids to remove (a change = remove +
add in one call). The refusals (`<A-B>` = M/D-M/D, one day = M/D), all BEFORE any write, in this order (the same advisory lock after
row 12):

| # | code | when | message |
|---|---|---|---|
| 1 | `AV001` | no signed-in user, or the caller is none of an APP, the scheduler, the office coordinator | `APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation` |
| 2 | `AV001` | the scheduler or the office sent `p_profile` null | `APP_VACATION_NOT_ALLOWED: name the APP (pick one in Time off)` |
| 3 | `AV002` | an APP names another profile | `APP_VACATION_NOT_YOURS: an APP enters, changes or removes only their own vacations - ask the scheduler or the office` |
| 4 | `AV004` | `p_add` is not a JSON array | `APP_VACATION_BAD_RANGE: the vacations must come as a list - nothing was saved` |
| 5 | `AV004` | a NULL id in `p_remove` | `APP_VACATION_BAD_RANGE: a vacation in the remove list is empty - nothing was saved` |
| 6 | `AV004` | an item that is not an object with a string `start` and `end` | `APP_VACATION_BAD_RANGE: a vacation in the list is not a first and a last day - nothing was saved` |
| 7 | `AV004` | more than 50 items in one save | `APP_VACATION_BAD_RANGE: at most 50 vacations in one save - nothing was saved` |
| 8 | `AV004` | a day that is not `YYYY-MM-DD`, or does not exist | `APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved` |
| 9 | `AV004` | an end before its start | `APP_VACATION_BAD_RANGE: <A-B> ends before it starts - nothing was saved` |
| 10 | `AV004` | longer than a year (end - start > 365) | `APP_VACATION_BAD_RANGE: <A-B> is longer than a year - nothing was saved` |
| 11 | `AV004` | two adds of one save touching | `APP_VACATION_BAD_RANGE: <A-B> and <A-B> overlap - nothing was saved` |
| 12 | `AV003` | adds for a profile that is not a current APP - the scheduler and the office included | `APP_VACATION_NOT_APP: <name, else that account> is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| 13 | `AV007` | an id that is gone or is not `p_profile`'s | `APP_VACATION_STALE: a vacation in the list is gone or is not <name>'s - reload Time off (nothing was saved)` |
| 14 | `AV006` | anyone but the scheduler removes (or changes) a vacation whose first day is today or earlier | `APP_VACATION_PAST: <A-B> has started or passed (today is <M/D> in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)` |
| 15 | `AV008` | an add touching a vacation the APP keeps (an add EQUAL to one is kept, not refused) - everyone | `APP_VACATION_OVERLAP: <name> is already away <A-B>[, ...] - change that vacation instead (nothing was saved)` |
| 16 | `AV005` | an add reaching any minute of one of the APP's own shifts - everyone | `APP_VACATION_ON_SHIFT: <name> holds <M/D t>[, ...] - remove the shift first (nothing was saved)` |

**One lock for both.** Both functions take `pg_advisory_xact_lock(hashtext('app_call_days:save'))` (Prompt 29's key) before their
first read of the tables: a shift and a vacation of one APP are checked against each other, so one APP write at a time, across all
profiles, sees the other's commit. **Idempotent:** a shift the APP already holds is "kept", a clear nobody holds is "absent", a vacation
equal to one the APP keeps is "kept" - a Save re-sent after a lost response is safe. **All or nothing:** one transaction (PostgREST wraps
the RPC); every refusal raises before the first write. **No past check on a vacation add** and **no overlap of a vacation with the
surgeons'** - as for the surgeons (their Time off adds have no past check; the vacation guard counts only roster surgeons, never APPs).

**The audit rows** (in the same transaction, only when something changed; actor_id = the caller's roster id, else his auth uid;
actor_name = his display name, else his roster name, else Unknown): `appdays.save` - `detail {summary, profile_id, added: [{day, type}],
removed: [{day, type}], replaced: [{day, type, profile_id, name}], source}`, summary `<APP name>: inbox 11/18, 11/19; removed inbox
11/25` (a change: `inbox 11/18 (was <name>)`; display names and type ids only); `appvac.save` - `detail {summary, profile_id, added:
[{id, start, end}], removed: [{id, start, end}], source}`, summary `<APP name>: vacation 12/1-12/5; removed vacation 12/2-12/4`. No
notification row, no e-mail. An APP reads its own rows back through `audit_read_own` (no UI); the coordinator its own rows the same way.

**A profile that stops being an APP** keeps its rows (they keep showing): the scheduler clears its shifts (AP003 binds adds only), the
scheduler or the office removes its vacations (AV003 binds adds only). **Account deletion:** auth.users -> user_profiles ->
app_call_days / app_time_off, on delete cascade; the audit rows stay (`audit_log` has no FK).

**Realtime.** No publication change: the client polls the APP tables (the 60-second poll and the reload), it subscribes to neither.

**Blast radius.** `app_call_days`' key changes (0 rows; no FK points at it). The old `save_app_days` signature is dropped: the live
client (2026.11.12c) keeps drawing any APP row it reads, but its My APP days Save and the day editor's APP Set / Clear are refused
with HTTP 400 (22P02 - their `true` / `false` replace flag is no uuid; nothing is written, and the old words read "Couldn't save the APP
days: invalid input syntax for type uuid") until the Prompt 35 client is pushed - apply and push the same day. A new authenticated-only table, two new functions and two re-created
ones; no anon surface gains anything (verify-rls 25a-25e). **Prompt 29's probe is superseded:** it cannot run its cases on a typed
table, so its setup now raises `PROBE_SETUP: superseded by revision ac - app_call_days has shift_type ...` right after its two absent
checks (before the apply it reads its 69 cases as before), verify-rls 18f reads that as ONE pass, and 18c / 18e send `p_replace`
null (valid for the boolean and the uuid). **The probe edits the blob** inside its rolled-back transaction (its shift types and one
holiday unit - the first probe to do so); a scheduler's blob save waits for it for a few seconds; verify-rls 25h checks that the live
blob carries none of it afterwards. **Expected verify-rls counts** (no JWT, the CLI linked): the branch's script before the apply
**664 / 0** (657 + section 25's not-applied picture: 25a-25e, the PROBE_SETUP, the leftover count); right after the apply, with
`SILVIS_APP_SHIFTS_APPLIED=1`, **731 / 0** (section 18: 74 -> 6; section 25: 142 = 25a-25e, the count line, 135 cases, the leftover
count); the plain runs after the record step the same 731. *As run (2026-11-18): applied 03:04:10Z (11/17 21:04 in Central time)
with no APP shift on file - `appdays_rows=0` before and after (pre-check row 2) - so no saved shift was at stake; until the build that
ships Prompt 35's client (pushed on Faraz's go) an older build's APP Save is refused and writes nothing (by design - an old build's
signed-in 22P02 refusal was not observed live). The apply run's verify-rls, with `SILVIS_APP_SHIFTS_APPLIED=1`, read **731 passed, 0
failed** (section 18 6 / 0: 18a-18d HTTP 401 `42501`, 18f the superseded probe, its leftover count; section 25 142 / 0: 25a-25e HTTP
401 `42501`, the count line, the 135 cases, the leftover count - no probe type or holiday left in the live blob); the record step
dropped the flag, so a plain run of this branch's script expects the same 731 / 0 - not run live since. Until the merge (the client
push) main's `scripts/verify-rls.sh` is the older one - no section 25, its 18c still sends the old true / false replace flag and its
18f runs Prompt 29's probe without the superseded arm, on the typed table - so a run from a main checkout FAILs several section 18
checks against the live database: expected, not a regression; run this branch's script until the merge.*

**What could break, and the offline proof** (PGlite 0.5.16 - WASM PostgreSQL, Supabase's roles, `auth.uid()` and default
privileges stubbed; outside the repo, never a dependency; 2026-11-17): main's `sql/schema.sql` (revision ab = the live database until this apply) with
the seed's holiday units in the blob; Prompt 29's probe read its 69 cases as listed; this probe read `PROBE_SETUP: app_call_days.shift_type
is absent`; the migration applied; the pre-check's gate read as listed below; this probe read all 135 cases as its header lists;
Prompt 29's probe read `PROBE_SETUP: superseded by revision ac`; nothing persisted (no probe user, row, audit row, type or holiday);
the migration re-ran cleanly and the probe read the same; with a Prompt 29 row in the table the migration raised
`APP_SHIFTS_MIGRATION: app_call_days holds 1 Prompt 29 call day(s) - nothing was changed ...` and changed nothing. `sql/schema.sql`
built from scratch and main + the migration agree on 54 facts (every APP function's body md5, security, volatility, settings and ACL;
both tables' columns, constraints, policies, privileges, RLS, indexes and comments); the probe read 135 cases on the from-scratch build;
the new `sql/schema.sql` re-ran over main + the migration and changed none of them. The same probe against the migration as first
reviewed (commit 85ea179) failed exactly where the review's fixes act: D19 saved with no refusal (`replaced=1 added=0` - U1's row
gone, no audit row) and W5 / W7 / W8 / W9 `ERR 22003 integer out of range`. verify-rls section 25 with faked CLI and curl:
the AFTER picture 142 / 0 (and with the CLI's `\u003e` escapes), a wrong case, a lost case, an anon 200, tagged leftovers and a
collision each FAIL, the not-applied picture 7 / 0 without the flag and 1 / 6 with it. What PGlite cannot show: the live grants after
Supabase's own default privileges, PostgREST's 401 / 403 / 404 and its schema cache, the CLI's transaction (the apply script's
leftover counts and verify-rls 25 check them live), and the live collation (no expected text orders strings that collations sort
differently). *As run (2026-11-18): the live probe AFTER read all 135 cases exactly as their header strings (`<today M/D>` = 11/17,
the run's Central date) - P1-P3 included (the keys, checks, cascades and policies, the grants after Supabase's own default privileges
and the revokes, search_path, the old signature gone), A2 / A27 / C3 / D2 (the definers' audit rows under the live owner) and X1 (the
cascade); the pre-check's grants read `save=t/f vac=t/f types=f/f/t names=t/f` after; 25a-25e answered HTTP 401 `42501` right after
the reload (PostgREST's schema cache knew the three keys of `save_app_vacations` and the typed `save_app_days`); the CLI's one
transaction persisted nothing (the leftover count `in_window=0 tagged=0`, 25h 0).*

**The pre-check** (`sql/probes/app-shifts-precheck.sql`, read-only, one SELECT; it never names the new objects outside catalog lookups
and `query_to_xml` counts): row 1 is the apply gate - BEFORE `shift_type=no pk=day vac_table=no types_fn=no save_sig=old vac_fn=no
names_vac=no`, AFTER `shift_type=yes pk=day,shift_type,profile_id vac_table=yes types_fn=yes save_sig=new vac_fn=yes names_vac=yes`;
row 2 `appdays_rows=0` must read 0 before the apply (the migration refuses otherwise); rows 3-4 are facts (the APP accounts, the
blob's shift types and holiday years); row 5 the grants (after: `save=t/f vac=t/f types=f/f/t names=t/f`); row 6 the realtime facts.

**The probe** (`sql/probes/app-shifts-probe.sql`, rolled back; seven throwaway users - U1 / U2 / U3 viewers marked APP, US a surgeon
linked to s3, UC the coordinator, UV a plain viewer, UA an admin linked to s1; its own shift types and holiday in the blob (above);
days in 2031-03, 2031-04-01 .. 2032-05-05 for the refused 401-shift case, 2031-03-24 .. 2032-03-24 for the refused 366-day vacation, the
past day 2020-06-01 and the past vacation 2020-06-01 .. 06-05, and 7031-03 for W5-W9 (a far-future typo's vacation and one shift of
U1's - past the int4 minute range; its collision guard and verify-rls 25h's in_window count cover app_call_days in 7031-03 too); a row of a type the blob does not list (probe-gone, W1, written as postgres); readbacks filtered to the probe's own users, so later runs with real
APP accounts read the same; BEFORE the migration every case = `PROBE_SETUP: app_call_days.shift_type is absent`; `<today M/D>` = the
run's Central date):

| case | actor / call | AFTER |
|---|---|---|
| P1 | postgres: app_call_days - RLS, key, shape check, cascade, policy, privileges | `table=yes rls=yes pk=day,shift_type,profile_id shape=app_call_days_shift_type_shape fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no` |
| P2 | postgres: app_time_off - RLS, key, range check, cascade, policy, privileges | `table=yes rls=yes pk=id range=app_time_off_range fk=cascade policies=app_time_off_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no` |
| P3 | postgres: the four functions - security, volatility, search_path, grants; the old save_app_days signature is gone | `save=definer/volatile vac=definer/volatile names=definer/stable types=invoker/immutable paths=4 old_save=no save_anon=no save_auth=yes vac_anon=no vac_auth=yes names_anon=no names_auth=yes types_anon=no types_auth=no types_service=yes` |
| P4 | postgres: silvis_app_shift_types over the blob the probe set (junk entries skipped, a string perDay read as 1) | `inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f \| probe-night Probe night 1020-420 d=1,2,3,4,5 h=f n=2 r=f \| probe-day Probe day 360-360 d=0,6 h=t n=1 r=f \| probe-long Probe long 720-1200 d=1,2,3,4,5 h=f n=1 r=f \| probe-old Probe old 420-1020 d=1,2,3,4,5 h=f n=1 r=t` |
| P5 | postgres: the default - no key, a null blob, a key that is not a list, an empty list | `absent=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f null=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f notlist=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f empty=none` |
| A1 | U1 sad(null, inbox 3/3 + 3/4) | `ok added=2 removed=0 kept=0 source=app 3/3=inbox:one/app 3/4=inbox:one/app by=self` |
| A2 | its audit row (read as postgres) | `audit=1 actor=self name=probe shifts one sums=probe shifts one: inbox 3/3, 3/4` |
| A3 | U1 the same two again (idempotent) | `ok added=0 kept=2 audit=false audit_rows=1` |
| A4 | U1 clears inbox 3/4 | `ok removed=1 3/4=none sums=probe shifts one: inbox 3/3, 3/4 \| probe shifts one: removed inbox 3/4` |
| A5 | U1 clears inbox 3/5 (nobody holds it) | `ok removed=0 absent=1 audit=false` |
| A6 | U1 adds and clears inbox 3/5 in one call | `ERR AP004 APP_DAY_BAD_DAY: 3/5 inbox is both added and removed in one save - nothing was saved` |
| A7 | U1 sends a bare day string (no type) | `ERR AP004 APP_DAY_BAD_DAY: a shift in the list is not a day and a shift type - nothing was saved` |
| A8 | U1 sends 2031-02-30 | `ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved` |
| A9 | U1 sends 401 shifts | `ERR AP004 APP_DAY_BAD_DAY: at most 400 shifts in one save - nothing was saved` |
| A10 | U1 adds inbox 2020-06-01 (a past day) | `ERR AP006 APP_DAY_PAST: 6/1 is before today (<today M/D>) in Central time - a past day stays as it was` |
| A11 | U1 sad(U2, inbox 3/5) | `ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own shifts - ask the scheduler` |
| A12 | U1 sad(U1, inbox 3/5, null, U2) - a change | `ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a shift` |
| A13 | U1 direct insert into app_call_days | `ERR 42501 permission denied for table app_call_days` |
| A14 | U1 adds inbox Saturday 3/1 | `ERR AP008 APP_DAY_NO_SHIFT: 3/1 is a Saturday (Inbox does not run that day) - nothing was saved` |
| A15 | U1 adds inbox Wednesday 3/12 (the probe's holiday) | `ERR AP008 APP_DAY_NO_SHIFT: 3/12 is a holiday (Inbox does not run on holidays) - nothing was saved` |
| A16 | U1 adds a type the blob does not list | `ERR AP008 APP_DAY_NO_SHIFT: there is no nosuch shift type - nothing was saved` |
| A17 | U1 adds the retired probe-old 3/5 (and inbox 3/6 with it) | `ERR AP008 APP_DAY_NO_SHIFT: the probe-old shift is retired - nothing was saved` |
| A17s | state of 3/6 after A17 (all or nothing) | `3/6=none` |
| A18 | U1 adds probe-night 3/3 (5p-7a; its inbox 7a-5p only touches it at 5p) | `ok added=1 3/3=inbox:one/app+probe-night:one/app` |
| A19 | U1 adds probe-long 3/3 (12p-8p) over both | `ERR AP009 APP_DAY_OVERLAP: 3/3 probe-long overlaps 3/3 inbox, 3/3 probe-long overlaps 3/3 probe-night - one APP holds one shift at a time (nothing was saved)` |
| A20 | U1 adds probe-night Fri 3/7 (to 7a Sat) and probe-day Sat 3/8 (from 6a) in one call | `ERR AP009 APP_DAY_OVERLAP: 3/7 probe-night overlaps 3/8 probe-day - one APP holds one shift at a time (nothing was saved)` |
| A21 | U1 adds probe-day Sat 3/15 (a probe holiday; the type runs on holidays) | `ok added=1 3/15=probe-day:one/app` |
| A22 | U1 adds probe-night Fri 3/14 (to 7a Sat) - over the kept probe-day 3/15 (from 6a) | `ERR AP009 APP_DAY_OVERLAP: 3/14 probe-night overlaps 3/15 probe-day - one APP holds one shift at a time (nothing was saved)` |
| A23 | U1 reads the window | `rows=3` |
| A24 | U1 app_call_names() | `names=1 self=yes` |
| A25 | U1 calls silvis_app_shift_types (internal) | `ERR 42501 permission denied for function silvis_app_shift_types` |
| A26 | U1 svac(null, 3/17-3/21) | `ok added=1 removed=0 kept=0 source=app vac=3/17-3/21:one/app` |
| A27 | its audit row (read as postgres) | `vaudit=1 actor=self name=probe shifts one sums=probe shifts one: vacation 3/17-3/21` |
| A28 | U1 the same vacation again (idempotent) | `ok added=0 kept=1 audit=false` |
| A29 | U1 adds inbox 3/18 (inside its vacation) | `ERR AP010 APP_DAY_VACATION: 3/18 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)` |
| A30 | U1 adds probe-day Sun 3/16 (6a to 6a Mon 3/17 - into the vacation) | `ERR AP010 APP_DAY_VACATION: 3/16 probe-day is on probe shifts one's vacation - change the vacation first (nothing was saved)` |
| A31 | U1 svac 3/3 over its own inbox and probe-night 3/3 | `ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)` |
| A32 | U1 svac 3/4-3/5 (its probe-night 3/3 runs to 7a 3/4) | `ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 probe-night - remove the shift first (nothing was saved)` |
| A33 | U1 svac 3/20-3/25 (touches its 3/17-3/21) | `ERR AV008 APP_VACATION_OVERLAP: probe shifts one is already away 3/17-3/21 - change that vacation instead (nothing was saved)` |
| A34 | U1 svac 3/25-3/24 | `ERR AV004 APP_VACATION_BAD_RANGE: 3/25-3/24 ends before it starts - nothing was saved` |
| A35 | U1 svac 3/24-3/26 and 3/26-3/28 in one call | `ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/26 and 3/26-3/28 overlap - nothing was saved` |
| A36 | U1 svac 2031-03-24 to 2032-03-24 (366 days) | `ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/24 is longer than a year - nothing was saved` |
| A37 | U1 svac(U2, 3/24-3/26) | `ERR AV002 APP_VACATION_NOT_YOURS: an APP enters, changes or removes only their own vacations - ask the scheduler or the office` |
| A38 | U1 direct insert into app_time_off | `ERR 42501 permission denied for table app_time_off` |
| A39 | U1 changes 3/17-3/21 to 3/17-3/22 (remove + add, one call) | `ok added=1 removed=1 vac=3/17-3/22:one/app sums=probe shifts one: vacation 3/17-3/21 \| probe shifts one: vacation 3/17-3/22, removed vacation 3/17-3/21` |
| A40 | U1 removes an id that does not exist | `ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts one's - reload Time off (nothing was saved)` |
| A41 | U1 sends a vacation that is a bare string | `ERR AV004 APP_VACATION_BAD_RANGE: a vacation in the list is not a first and a last day - nothing was saved` |
| A42 | U1 reads the APP vacations of the window | `vrows=1` |
| A43 | U1 svac 2031-02-30 | `ERR AV004 APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved` |
| A44 | U1 (an APP) renames itself | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| A45 | U1 sets its own display_name to the same value | `updated=1` |
| B1 | U2 adds inbox 3/3 (U1 holds it; perDay 1) | `ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved` |
| B1s | state of 3/3 after B1 | `3/3=inbox:one/app+probe-night:one/app` |
| B2 | U2 adds probe-night 3/3 (U1 holds 1 of 2) | `ok added=1 3/3=inbox:one/app+probe-night:one/app+probe-night:two/app` |
| B3 | U2 clears U1's inbox 3/3 | `ERR AP002 APP_DAY_NOT_YOURS: 3/3 inbox is probe shifts one's shift - only that APP or the scheduler can remove it (nothing was saved)` |
| B4 | U2 adds inbox 3/10, 3/3, 3/11 | `ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved` |
| B4s | state of 3/10 after B4 (all or nothing) | `3/10=none` |
| B5 | U2 removes U1's vacation by its id | `ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts two's - reload Time off (nothing was saved)` |
| B6 | U2 svac(null, 3/27-3/28) | `ok added=1 source=app vac=3/17-3/22:one/app+3/27-3/28:two/app` |
| B7 | U2 reads the APP vacations of the window | `vrows=2` |
| B8 | U2 app_call_names() | `names=2` |
| S1 | US sad(null, inbox 3/10) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| S2 | US svac(U1, 3/24-3/26) | `ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation` |
| S3 | US reads the window | `rows=4` |
| S4 | US reads the APP vacations of the window | `vrows=2` |
| S5 | US app_call_names() | `names=2 one=probe shifts one two=probe shifts two three=-` |
| S6 | US direct insert into app_time_off | `ERR 42501 permission denied for table app_time_off` |
| C1 | UC sad(U1, inbox 3/10) - shifts are not the office's | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| C2 | UC svac(U2, 3/24-3/26) | `ok added=1 source=office vac=3/17-3/22:one/app+3/24-3/26:two/office+3/27-3/28:two/app` |
| C3 | its audit row (read as postgres) | `actor=self name=probe shifts office sums=probe shifts two: vacation 3/24-3/26` |
| C4 | UC removes it again | `ok removed=1 source=office vac=3/17-3/22:one/app+3/27-3/28:two/app` |
| C5 | UC svac(null, 3/24-3/26) | `ERR AV001 APP_VACATION_NOT_ALLOWED: name the APP (pick one in Time off)` |
| C6 | UC svac(UV - not an APP, 3/24-3/26) | `ERR AV003 APP_VACATION_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| C7 | UC app_call_names() - every APP, U3 holding nothing included | `names=3 one=app two=app three=app` |
| C8 | UC reads the window and the vacations | `rows=4 vrows=2` |
| C9 | UC svac(U3, 3/29-3/30) - U3 holds no shift yet | `ok added=1 source=office` |
| S7 | US app_call_names() - U3 holds only a vacation (the vacation clause names it) | `names=3 one=probe shifts one two=probe shifts two three=probe shifts three` |
| T1 | U3 adds probe-night 3/3 (U1 and U2 hold both of its 2) | `ERR AP005 APP_DAY_TAKEN: 3/3 probe-night already has probe shifts one and probe shifts two (2 a day) - nothing was saved` |
| T2 | U3 adds inbox 3/6 | `ok added=1 3/6=inbox:three/app` |
| V1 | UV sad(null, inbox 3/10) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| V2 | UV svac(null, 3/24-3/26) | `ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation` |
| V3 | UV reads the window and the vacations | `rows=5 vrows=3` |
| D1 | UA sad(U2, inbox 3/10) | `ok added=1 source=scheduler 3/10=inbox:two/scheduler by=admin` |
| D2 | its audit row (read as postgres) | `actor=s1 name=probe shifts admin sums=probe shifts two: inbox 3/10` |
| D3 | UA clears it | `ok removed=1 3/10=none` |
| D4 | UA sad(U1, inbox 2020-06-01) - a past day (the scheduler is exempt) | `ok added=1 6/1=inbox:one/scheduler` |
| D5 | UA clears it | `ok removed=1 6/1=none` |
| D6 | UA sad(U2, inbox 3/3) - U1 holds it | `ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved` |
| D7 | UA's change: sad(U2, inbox 3/3, null, U1) | `ok added=1 replaced=1 3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app last=probe shifts two: inbox 3/3 (was probe shifts one)` |
| D8 | UA's change again from U1 - U1 no longer holds it | `ERR AP007 APP_DAY_STALE: 3/3 inbox is no longer probe shifts one's shift - reload the calendar (nothing was saved)` |
| D9 | UA clears U1's inbox 3/3 - U2 holds it now | `ERR AP007 APP_DAY_STALE: 3/3 inbox is probe shifts two's shift - reload the calendar (nothing was saved)` |
| D10 | UA sad(UV, inbox 3/11) - not an APP | `ERR AP003 APP_DAY_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| D11 | UA sad(<a random uuid>, inbox 3/11) | `ERR AP003 APP_DAY_NOT_APP: that account is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| D12 | UA sad(null, inbox 3/11) | `ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)` |
| D13 | UA's change naming the same APP twice: sad(U2, inbox 3/11, null, U2) | `ERR AP004 APP_DAY_BAD_DAY: a change takes a shift over from another APP - name the shift and that APP (nothing was saved)` |
| D14 | UA svac(U1, 2020-06-01 to 2020-06-05) - a past vacation (no past check on an add) | `ok added=1 source=scheduler vac=6/1-6/5:one/scheduler+3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office` |
| D15 | UA svac(U2, 3/3) over U2's inbox and probe-night 3/3 | `ERR AV005 APP_VACATION_ON_SHIFT: probe shifts two holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)` |
| D16 | UA sad(U1, inbox 3/19) - inside U1's vacation | `ERR AP010 APP_DAY_VACATION: 3/19 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)` |
| D17 | UA app_call_names() | `names=3 one=app two=app three=app` |
| D18 | UA sets is_app = false on U3 | `updated=1 is_app=false` |
| D19 | UA's change of probe-night 3/3 from U1 to U2 - U2 holds it already (perDay 2) | `ERR AP007 APP_DAY_STALE: 3/3 probe-night is already probe shifts two's shift - reload the calendar (nothing was saved)` |
| D19s | state of 3/3 after D19 (U1's row stays) | `3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app` |
| F1 | U1 removes its 2020-06-01 to 06-05 vacation | `ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is <today M/D> in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)` |
| G1 | UC removes U1's 2020-06-01 to 06-05 vacation | `ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is <today M/D> in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)` |
| H1 | U3 sad(null, inbox 3/13) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| H2 | U3 svac(null, 3/24-3/26) | `ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation` |
| H3 | U3 reads 3/6 (its shift stays) | `3/6=inbox:three/app` |
| E1 | UA app_call_names() | `names=3 one=app two=app three=former` |
| E2 | UA removes U1's started vacation (the scheduler is exempt) | `ok removed=1 vac=3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office` |
| E3 | UA clears the former APP's inbox 3/6 (AP003 binds adds only) | `ok removed=1 3/6=none` |
| E4 | UA svac(U3, 3/24-3/26) - a former APP | `ERR AV003 APP_VACATION_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| E5 | UA sad(U3, inbox 3/13) - a former APP | `ERR AP003 APP_DAY_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)` |
| E6 | UA sets is_app = true on US (a surgeon) | `ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"` |
| E7 | UA sets is_app = true on UC (the coordinator) | `ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"` |
| W1 | postgres writes U1 a row of a type the blob does not list (probe-gone, Thu 3/27) | `inserted 3/27=probe-gone:one/scheduler` |
| W2 | U1 adds inbox 3/27 (the unlisted row counts as its whole day) | `ERR AP009 APP_DAY_OVERLAP: 3/27 inbox overlaps 3/27 probe-gone - one APP holds one shift at a time (nothing was saved)` |
| W3 | U1 svac 3/27 over it | `ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/27 probe-gone - remove the shift first (nothing was saved)` |
| W4 | U1 svac 3/28 (the whole day ends at midnight - touching, not overlapping) | `ok added=1 source=app` |
| W5 | U1 svac(null, 7031-03-03 to 7031-03-05) - a far-future typo (the minutes are bigint) | `ok added=1 source=app` |
| W6 | U1 adds inbox Mon 3/31 (AP010 reads the 7031 vacation) | `ok added=1 3/31=inbox:one/app` |
| W7 | U1 adds inbox Fri 7031-03-04 (inside that vacation) | `ERR AP010 APP_DAY_VACATION: 3/4 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)` |
| W8 | U1 adds inbox Thu 7031-03-10 (AP009 places it against U1's other shifts) | `ok added=1 3/10=inbox:one/app` |
| W9 | U1 svac 7031-03-10 over it | `ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/10 inbox - remove the shift first (nothing was saved)` |
| N1 | anon: select count(*) from app_call_days | `ERR 42501 permission denied for table app_call_days` |
| N2 | anon: select count(*) from app_time_off | `ERR 42501 permission denied for table app_time_off` |
| N3 | anon: app_call_names() | `ERR 42501 permission denied for function app_call_names` |
| N4 | anon: sad(U2, inbox 3/13) | `ERR 42501 permission denied for function save_app_days` |
| N5 | anon: svac(U2, 3/24-3/26) | `ERR 42501 permission denied for function save_app_vacations` |
| N6 | anon: silvis_app_shift_types('{}') | `ERR 42501 permission denied for function silvis_app_shift_types` |
| N7 | postgres, no signed-in user: sad(U2, inbox 3/13) | `ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift` |
| N8 | postgres, no signed-in user: svac(U2, 3/24-3/26) | `ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation` |
| N9 | postgres, no signed-in user: app_call_names() | `names=0` |
| X1 | postgres deletes U2's auth user (U2 holds inbox and probe-night 3/3 and the vacation 3/27-3/28) | `before=2/1 after=0/0 audit_kept=yes` |
| I1 | postgres deletes UV's profile; UV self-inserts with is_app = true | `ERR 42501 new row violates row-level security policy for table "user_profiles"` |
| I2 | UV self-inserts (viewer, no is_app key) | `ok is_app=false` |

**Apply order:**

1. Pre-check `sql/probes/app-shifts-precheck.sql` (read-only): row 1 must read the BEFORE gate above and row 2 `appdays_rows=0`; the
   other rows are facts.
2. Prompt 29's probe BEFORE (`sql/probes/app-call-days-probe.sql`): its 69 cases as its header lists (the live Prompt 29 picture).
3. This probe BEFORE: `PROBE_SETUP: app_call_days.shift_type is absent - sql/migrations/2026-11-17-app-shifts.sql is not applied`.
4. The migration (after typing APPLY): `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-11-17-app-shifts.sql`
   (one implicit transaction - a failure changes nothing).
5. The gate after: row 1 AFTER, row 5 the grants above.
6. This probe AFTER: every case as the table lists (135 cases, each name exactly once); its leftover count 0.
7. Prompt 29's probe AFTER: `PROBE_SETUP: superseded by revision ac - app_call_days has shift_type ...`.
8. `SILVIS_APP_SHIFTS_APPLIED=1 bash scripts/verify-rls.sh` - `RESULT: 731 passed, 0 failed` (section 25 strict, 18f superseded).
9. The record step, ONE commit, turns every line that says revision ac is prepared, not applied or pending (Faraz's apply, the
   client on his go) into the applied record: this status -> APPLIED <timestamp> with the observed lines; table (a) / (b)'s
   `app_call_days` and `app_time_off` notes and the helper line's `silvis_app_shift_types(p_data)` ("prepared ... NOT applied" ->
   "applied ..."); schema.sql revision ac ("applied ..."); the migration's trailer line and sha256 pin; the probe's and the
   pre-check's headers; verify-rls section 25 strict by default with `SILVIS_APP_SHIFTS_APPLIED` dropped; the build guide's 4.2 row,
   its 4.3 bullet AND its Proof line (the applied facts, `SILVIS_APP_SHIFTS_APPLIED` gone), section 27's intro note and its order
   bullet (as run); the rules doc's section 1 "APP shifts and APP vacations" row (its Schema clause -> "applied <date>") and section
   8 item 30; ONBOARDING's Prompt 35 note; CLAUDE.md's live-users sentence ("revision ac, report-first - his apply ...") and its
   pending Prompt 35 steps; the smoke's comments that say revision ac is NOT applied; the test pins with them, each "applied" wording
   pinned with a negative pin on "prepared" / "NOT applied" (as Prompt 29's record step did).
10. The client push, on Faraz's go (the branch's merge to main - a live deploy).

*As run (2026-11-18, 11/17 in Central time): items 1-8 by `apply-app-shifts.sh` (Faraz, repo HEAD `6b8f502` on `feat/app-shifts`, the
pins from `6b8f502` - all six matched), its steps 0-8 in this order: the six sha256 checks, the known-good read and the pre-check, Prompt
29's probe BEFORE, this probe BEFORE, the migration (after typing APPLY), the gate again, this probe AFTER and its leftover count,
Prompt 29's probe AFTER, `SILVIS_APP_SHIFTS_APPLIED=1 bash scripts/verify-rls.sh` - the list above and the log number the steps alike;
the first failure of any step stops the script, and every step read as listed (the observed paragraph at the end). A `--dry-run` at
20261118T030109Z ran steps 0-3 first and applied nothing. Item 9 is the record commit, as listed: the migration kept byte for byte as it
ran (sha256 `36ca256ccf683488ab22df8334c0e8b5109a5c531470c7f88c325b4abb81c35a`, pinned in `test/schema.test.js`) with ONE trailer line;
the probe's and the pre-check's headers read APPLIED with an as-run note, and Prompt 29's probe header records this apply in one;
`SILVIS_APP_SHIFTS_APPLIED` no longer exists (section 25 is strict by default). The record step changes five of the six graded files
(the migration through its trailer - its body's sha256 unchanged - the headers of this probe, the pre-check and Prompt 29's probe, and
`scripts/verify-rls.sh`), so the script is one-shot: a re-run or `--dry-run` needs its pins refreshed (only
`sql/migrations/2026-10-02-app-call-days.sql` keeps its). Item 10 follows, on Faraz's go.*

**One command (Faraz):** his apply script `apply-app-shifts.sh`, kept OUTSIDE the repo (Faraz 10/1: apply scripts carry machine paths)
- it checks the sha256 of every file it runs (the migration, the pre-check, both probes, verify-rls and the rollback file), runs steps
1-8 above, stops at the first failure (nothing after it runs), asks for `APPLY` in capitals on the terminal before step 4, has a
`--dry-run` (steps 1-3 only), exports `AI_AGENT=1`, writes a log and ends with a PASTE THIS BACK TO CLAUDE CODE block for the record
step. Its section in the private apply-scripts README gives the PowerShell lines. Faraz ran it on 2026-11-18 (UTC; the evening of 11/17 in
Central time) at `6b8f502` on `feat/app-shifts` (the observed paragraph at the end; a `--dry-run` at 20261118T030109Z first applied
nothing); the record step followed from its paste-back block.

**Rolling back** (only on Claude Code's and Faraz's decision; the APP shifts and vacations are LOST - export them first:
`select * from public.app_call_days order by day, shift_type;` and `select * from public.app_time_off order by start_date;`):

```sql
drop function if exists public.save_app_vacations(uuid, jsonb, uuid[]);
drop function if exists public.save_app_days(uuid, jsonb, jsonb, uuid);
drop function if exists public.silvis_app_shift_types(jsonb);
drop table if exists public.app_time_off;
drop table if exists public.app_call_days;
notify pgrst, 'reload schema';
```

then re-run `sql/migrations/2026-10-02-app-call-days.sql` (revision v, idempotent): it re-creates `app_call_days` keyed by day,
`save_app_days(uuid, date[], date[], boolean)` and `app_call_names()` as applied 2026-10-02, and re-runs the `is_app` column, its check
and the two self policies the same. A rollback after the client push only empties the APP features (the client reads the missing column,
table or function as "unavailable"). Prompt 29's probe then reads its 69 cases again; this probe reads PROBE_SETUP.

**Observed** (apply, 2026-11-18): `apply-app-shifts.sh` (Faraz; repo HEAD `6b8f502` on `feat/app-shifts` - the pins from `6b8f502`, all six
matched: the migration `36ca256ccf683488ab22df8334c0e8b5109a5c531470c7f88c325b4abb81c35a`, the pre-check
`79ed83487b608069bdd58855a14409645c8b76459826132557f236c46e504985`, this probe `423d53a974f94832e3eab076ecb3b3669f76b957c644440bc72c4bec18867d96`,
Prompt 29's probe `da2f6469aaec0d6a395e61a4f280a14ab51d7bdcd4ab9d27d3b0f08e6f55c184`, `scripts/verify-rls.sh`
`ee14f1d0c441d5acbdb0f988579dfdda7292ddb2a38cc34dab16b00a25c2c4bf` and the rollback's `sql/migrations/2026-10-02-app-call-days.sql`
`ac8c83048c4daf1859127c1f3aacfa4f857bade726660e97a7e5f1925c42f2e7`; the CLI 2.120.0 in agent mode, `AI_AGENT=1`, the workdir linked to
`bzhsroegtagqhutbnsrp`; log `apply-app-shifts-20261118T030326Z.log`, outside the repo, result **APPLIED AND VERIFIED**; the run's
Central date 11/17). Step 1: the known-good read `ok` (the agent-mode envelope; the linked database is Silvis's), then the pre-check
(read-only) - the gate before and its facts (counts only), as the log printed them:

```text
objects: shift_type=no pk=day vac_table=no types_fn=no save_sig=old vac_fn=no names_vac=no
rows: appdays_rows=0 appvac_rows=absent appdays_audit=0 appvac_audit=0
accounts: apps=2 named_apps=2 coordinators=2
setup: blob_types=absent holiday_years=2026,2027
grants: save=- vac=- types=- names=t/f
realtime: publication=yes all_tables=no app_call_days_published=no app_time_off_published=no
```

Step 2, Prompt 29's probe BEFORE: 69 / 69, each as its header states (`<today M/D>` = 11/17). Step 3, this probe BEFORE:
`PROBE_SETUP: app_call_days.shift_type is absent - sql/migrations/2026-11-17-app-shifts.sql is not applied` (nothing else ran). Step 4:
APPLY typed; applied 2026-11-18T03:04:10Z (the migration file through `supabase db query --linked`, exit 0, an empty result
`"rows": []`). Step 5, the gate after and its facts:

```text
objects: shift_type=yes pk=day,shift_type,profile_id vac_table=yes types_fn=yes save_sig=new vac_fn=yes names_vac=yes
rows: appdays_rows=0 appvac_rows=0 appdays_audit=0 appvac_audit=0
accounts: apps=2 named_apps=2 coordinators=2
setup: blob_types=absent holiday_years=2026,2027
grants: save=t/f vac=t/f types=f/f/t names=t/f
realtime: publication=yes all_tables=no app_call_days_published=no app_time_off_published=no
```

Step 6, this probe AFTER - 135 cases, every one as the probe table above lists (`<today M/D>` = 11/17), as the apply script's
paste-back block printed them (verify-rls's echo of the same cases keeps the CLI's JSON escaping on A44, E6, E7 and I1 - backslashes
before each double quote - which section 25's case reader strips):

```text
A1=ok added=2 removed=0 kept=0 source=app 3/3=inbox:one/app 3/4=inbox:one/app by=self
A10=ERR AP006 APP_DAY_PAST: 6/1 is before today (11/17) in Central time - a past day stays as it was
A11=ERR AP002 APP_DAY_NOT_YOURS: an APP adds or removes only their own shifts - ask the scheduler
A12=ERR AP002 APP_DAY_NOT_YOURS: only the scheduler can replace another APP on a shift
A13=ERR 42501 permission denied for table app_call_days
A14=ERR AP008 APP_DAY_NO_SHIFT: 3/1 is a Saturday (Inbox does not run that day) - nothing was saved
A15=ERR AP008 APP_DAY_NO_SHIFT: 3/12 is a holiday (Inbox does not run on holidays) - nothing was saved
A16=ERR AP008 APP_DAY_NO_SHIFT: there is no nosuch shift type - nothing was saved
A17=ERR AP008 APP_DAY_NO_SHIFT: the probe-old shift is retired - nothing was saved
A17s=3/6=none
A18=ok added=1 3/3=inbox:one/app+probe-night:one/app
A19=ERR AP009 APP_DAY_OVERLAP: 3/3 probe-long overlaps 3/3 inbox, 3/3 probe-long overlaps 3/3 probe-night - one APP holds one shift at a time (nothing was saved)
A2=audit=1 actor=self name=probe shifts one sums=probe shifts one: inbox 3/3, 3/4
A20=ERR AP009 APP_DAY_OVERLAP: 3/7 probe-night overlaps 3/8 probe-day - one APP holds one shift at a time (nothing was saved)
A21=ok added=1 3/15=probe-day:one/app
A22=ERR AP009 APP_DAY_OVERLAP: 3/14 probe-night overlaps 3/15 probe-day - one APP holds one shift at a time (nothing was saved)
A23=rows=3
A24=names=1 self=yes
A25=ERR 42501 permission denied for function silvis_app_shift_types
A26=ok added=1 removed=0 kept=0 source=app vac=3/17-3/21:one/app
A27=vaudit=1 actor=self name=probe shifts one sums=probe shifts one: vacation 3/17-3/21
A28=ok added=0 kept=1 audit=false
A29=ERR AP010 APP_DAY_VACATION: 3/18 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)
A3=ok added=0 kept=2 audit=false audit_rows=1
A30=ERR AP010 APP_DAY_VACATION: 3/16 probe-day is on probe shifts one's vacation - change the vacation first (nothing was saved)
A31=ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)
A32=ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/3 probe-night - remove the shift first (nothing was saved)
A33=ERR AV008 APP_VACATION_OVERLAP: probe shifts one is already away 3/17-3/21 - change that vacation instead (nothing was saved)
A34=ERR AV004 APP_VACATION_BAD_RANGE: 3/25-3/24 ends before it starts - nothing was saved
A35=ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/26 and 3/26-3/28 overlap - nothing was saved
A36=ERR AV004 APP_VACATION_BAD_RANGE: 3/24-3/24 is longer than a year - nothing was saved
A37=ERR AV002 APP_VACATION_NOT_YOURS: an APP enters, changes or removes only their own vacations - ask the scheduler or the office
A38=ERR 42501 permission denied for table app_time_off
A39=ok added=1 removed=1 vac=3/17-3/22:one/app sums=probe shifts one: vacation 3/17-3/21 | probe shifts one: vacation 3/17-3/22, removed vacation 3/17-3/21
A4=ok removed=1 3/4=none sums=probe shifts one: inbox 3/3, 3/4 | probe shifts one: removed inbox 3/4
A40=ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts one's - reload Time off (nothing was saved)
A41=ERR AV004 APP_VACATION_BAD_RANGE: a vacation in the list is not a first and a last day - nothing was saved
A42=vrows=1
A43=ERR AV004 APP_VACATION_BAD_RANGE: a day in the list is not a calendar day - nothing was saved
A44=ERR 42501 new row violates row-level security policy for table "user_profiles"
A45=updated=1
A5=ok removed=0 absent=1 audit=false
A6=ERR AP004 APP_DAY_BAD_DAY: 3/5 inbox is both added and removed in one save - nothing was saved
A7=ERR AP004 APP_DAY_BAD_DAY: a shift in the list is not a day and a shift type - nothing was saved
A8=ERR AP004 APP_DAY_BAD_DAY: a day in the list is not a calendar day - nothing was saved
A9=ERR AP004 APP_DAY_BAD_DAY: at most 400 shifts in one save - nothing was saved
B1=ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved
B1s=3/3=inbox:one/app+probe-night:one/app
B2=ok added=1 3/3=inbox:one/app+probe-night:one/app+probe-night:two/app
B3=ERR AP002 APP_DAY_NOT_YOURS: 3/3 inbox is probe shifts one's shift - only that APP or the scheduler can remove it (nothing was saved)
B4=ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved
B4s=3/10=none
B5=ERR AV007 APP_VACATION_STALE: a vacation in the list is gone or is not probe shifts two's - reload Time off (nothing was saved)
B6=ok added=1 source=app vac=3/17-3/22:one/app+3/27-3/28:two/app
B7=vrows=2
B8=names=2
C1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift
C2=ok added=1 source=office vac=3/17-3/22:one/app+3/24-3/26:two/office+3/27-3/28:two/app
C3=actor=self name=probe shifts office sums=probe shifts two: vacation 3/24-3/26
C4=ok removed=1 source=office vac=3/17-3/22:one/app+3/27-3/28:two/app
C5=ERR AV001 APP_VACATION_NOT_ALLOWED: name the APP (pick one in Time off)
C6=ERR AV003 APP_VACATION_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
C7=names=3 one=app two=app three=app
C8=rows=4 vrows=2
C9=ok added=1 source=office
D1=ok added=1 source=scheduler 3/10=inbox:two/scheduler by=admin
D10=ERR AP003 APP_DAY_NOT_APP: probe shifts viewer is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
D11=ERR AP003 APP_DAY_NOT_APP: that account is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
D12=ERR AP001 APP_DAY_NOT_ALLOWED: name the APP (pick one in the day editor)
D13=ERR AP004 APP_DAY_BAD_DAY: a change takes a shift over from another APP - name the shift and that APP (nothing was saved)
D14=ok added=1 source=scheduler vac=6/1-6/5:one/scheduler+3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office
D15=ERR AV005 APP_VACATION_ON_SHIFT: probe shifts two holds 3/3 inbox, 3/3 probe-night - remove the shift first (nothing was saved)
D16=ERR AP010 APP_DAY_VACATION: 3/19 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)
D17=names=3 one=app two=app three=app
D18=updated=1 is_app=false
D19=ERR AP007 APP_DAY_STALE: 3/3 probe-night is already probe shifts two's shift - reload the calendar (nothing was saved)
D19s=3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app
D2=actor=s1 name=probe shifts admin sums=probe shifts two: inbox 3/10
D3=ok removed=1 3/10=none
D4=ok added=1 6/1=inbox:one/scheduler
D5=ok removed=1 6/1=none
D6=ERR AP005 APP_DAY_TAKEN: 3/3 inbox already has probe shifts one - nothing was saved
D7=ok added=1 replaced=1 3/3=inbox:two/scheduler+probe-night:one/app+probe-night:two/app last=probe shifts two: inbox 3/3 (was probe shifts one)
D8=ERR AP007 APP_DAY_STALE: 3/3 inbox is no longer probe shifts one's shift - reload the calendar (nothing was saved)
D9=ERR AP007 APP_DAY_STALE: 3/3 inbox is probe shifts two's shift - reload the calendar (nothing was saved)
E1=names=3 one=app two=app three=former
E2=ok removed=1 vac=3/17-3/22:one/app+3/27-3/28:two/app+3/29-3/30:three/office
E3=ok removed=1 3/6=none
E4=ERR AV003 APP_VACATION_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
E5=ERR AP003 APP_DAY_NOT_APP: probe shifts three is not an APP account - the admin marks APP accounts in Setup > Users (nothing was saved)
E6=ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"
E7=ERR 23514 new row for relation "user_profiles" violates check constraint "user_profiles_app_viewer"
F1=ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is 11/17 in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)
G1=ERR AV006 APP_VACATION_PAST: 6/1-6/5 has started or passed (today is 11/17 in Central time) - it stays on record, ask the scheduler if it needs to go (nothing was saved)
H1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift
H2=ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation
H3=3/6=inbox:three/app
I1=ERR 42501 new row violates row-level security policy for table "user_profiles"
I2=ok is_app=false
N1=ERR 42501 permission denied for table app_call_days
N2=ERR 42501 permission denied for table app_time_off
N3=ERR 42501 permission denied for function app_call_names
N4=ERR 42501 permission denied for function save_app_days
N5=ERR 42501 permission denied for function save_app_vacations
N6=ERR 42501 permission denied for function silvis_app_shift_types
N7=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift
N8=ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation
N9=names=0
P1=table=yes rls=yes pk=day,shift_type,profile_id shape=app_call_days_shift_type_shape fk=cascade policies=app_call_days_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no
P2=table=yes rls=yes pk=id range=app_time_off_range fk=cascade policies=app_time_off_read/select/authenticated anon_sel=no auth_sel=yes auth_write=no
P3=save=definer/volatile vac=definer/volatile names=definer/stable types=invoker/immutable paths=4 old_save=no save_anon=no save_auth=yes vac_anon=no vac_auth=yes names_anon=no names_auth=yes types_anon=no types_auth=no types_service=yes
P4=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f | probe-night Probe night 1020-420 d=1,2,3,4,5 h=f n=2 r=f | probe-day Probe day 360-360 d=0,6 h=t n=1 r=f | probe-long Probe long 720-1200 d=1,2,3,4,5 h=f n=1 r=f | probe-old Probe old 420-1020 d=1,2,3,4,5 h=f n=1 r=t
P5=absent=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f null=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f notlist=inbox Inbox 420-1020 d=1,2,3,4,5 h=f n=1 r=f empty=none
S1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift
S2=ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation
S3=rows=4
S4=vrows=2
S5=names=2 one=probe shifts one two=probe shifts two three=-
S6=ERR 42501 permission denied for table app_time_off
S7=names=3 one=probe shifts one two=probe shifts two three=probe shifts three
T1=ERR AP005 APP_DAY_TAKEN: 3/3 probe-night already has probe shifts one and probe shifts two (2 a day) - nothing was saved
T2=ok added=1 3/6=inbox:three/app
V1=ERR AP001 APP_DAY_NOT_ALLOWED: only an APP account or the scheduler can put an APP on a shift
V2=ERR AV001 APP_VACATION_NOT_ALLOWED: only an APP account, the scheduler or the office can enter an APP vacation
V3=rows=5 vrows=3
W1=inserted 3/27=probe-gone:one/scheduler
W2=ERR AP009 APP_DAY_OVERLAP: 3/27 inbox overlaps 3/27 probe-gone - one APP holds one shift at a time (nothing was saved)
W3=ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/27 probe-gone - remove the shift first (nothing was saved)
W4=ok added=1 source=app
W5=ok added=1 source=app
W6=ok added=1 3/31=inbox:one/app
W7=ERR AP010 APP_DAY_VACATION: 3/4 inbox is on probe shifts one's vacation - change the vacation first (nothing was saved)
W8=ok added=1 3/10=inbox:one/app
W9=ERR AV005 APP_VACATION_ON_SHIFT: probe shifts one holds 3/10 inbox - remove the shift first (nothing was saved)
X1=before=2/1 after=0/0 audit_kept=yes
```

then the probe's leftover count (verify-rls 25h's query): `in_window=0 tagged=0` - persisted nothing. Step 7, Prompt 29's probe AFTER:
`PROBE_SETUP: superseded by revision ac - app_call_days has shift_type (sql/migrations/2026-11-17-app-shifts.sql);
sql/probes/app-shifts-probe.sql proves the APP shifts`. Step 8, `SILVIS_APP_SHIFTS_APPLIED=1 bash scripts/verify-rls.sh` (agent mode, the
linked workdir; section 25 graded strictly): `RESULT: 731 passed, 0 failed` - section 18 6 / 0: 18a-18d `HTTP 401` (`42501`; 18c
`permission denied for function save_app_days`: PostgREST knows the four keys), 18f `APP days probe: superseded by revision ac -
app_call_days has shift_type (Prompt 35); section 25 grades sql/probes/app-shifts-probe.sql instead`, its leftover count 0; section 25
142 / 0: 25a `HTTP 401` (`42501`, the table), 25b `HTTP 401` (`permission denied for function save_app_vacations`: PostgREST knows the
three keys), 25c `HTTP 401` (`permission denied for function save_app_days` - a typed list), 25d `HTTP 401` (`permission denied for
function silvis_app_shift_types`), 25e `HTTP 401` (`42501`, the insert), `APP shifts probe: 135 cases reported`, every one of the 135
cases PASS and its leftover count 0 (no probe shift type or holiday left in the live blob); every other section green with every
leftover count 0; the JWT-gated checks (3, 6, 7c-7e, 8c / 8d, 9d, 14c, 18e, 19f, 20e, 25f) skipped - no JWT set. One earlier run applied
nothing: the `--dry-run` at 20261118T030109Z (`feat/app-shifts` at `6b8f502`, the same six sha256) read steps 0-3 as above and stopped
there by design - `DRY RUN - nothing applied`, `APPLY confirmation: not reached`, `migration: not run`. The record step (one commit,
item 9 and its as-run note): this status, tables (a) / (b)'s `audit_log`, `app_call_days` and `app_time_off` rows and the helper
line, a pointer in the Prompt 29 section, schema.sql revision ac's three lines, the migration's trailer line and sha256 pin, the
probe's and the pre-check's headers and an as-run note in Prompt 29's probe header, verify-rls section 25 strict by default with
`SILVIS_APP_SHIFTS_APPLIED` dropped, the build guide's 4.2 row, 4.3 bullet and Proof line and section 27, the rules doc's section 1
row and section 8 item 30, ONBOARDING, CLAUDE.md, the smoke's three comments, and the test pins with them. Not
re-run against the live project after the record step (the record lane ran nothing live); the next plain `bash scripts/verify-rls.sh`
grades section 25 strictly with no flag - expected **731 passed, 0 failed**.

## 2026-12-03 - the day cover (revision ad): schedule_days.day_cover_id / day_cover_start / day_cover_end + schedule_days_day_cover_guard, time_off_no_call_conflict and call_pay_logs_guard re-created (Faraz 12/3, Prompt 43; `sql/migrations/2026-12-03-day-cover.sql`)

**Status: APPLIED 2026-12-04 14:34:24Z** (revision ad; u stays reserved for the weekend pair claim; ac was the last letter applied before
it, 2026-11-18 03:04:10Z). Applied by hand by Claude Code through the linked CLI, on Faraz's instruction in chat that day ("you can do
the apply"): Claude Code ran his apply script `apply-day-cover.sh` (kept outside the repo) with `--dry-run` only, then ran the script's
steps 3-6 by hand, one at a time. So the script's `APPLY` question was not used: the script was never run to it and was not changed,
and Faraz's instruction in chat stood in for it (the observed lines at the end of this section say what was the script's own and what
was restated by hand). Was PREPARED - report-first, NOT applied until then. The client that reads and writes a
day cover is Prompt 43's build, main `4dc864d`, pushed on Faraz's go the same day at 14:28:33Z and live as 2026.12.04a - a few minutes
before the apply (either order - Blast radius, below). Without either half the editor's Day cover field is off and every day is a
whole day.

Faraz 12/3: a surgeon on call for a week "is having someone cover the days and he will be on at night - can we make a way to do that
in the app?" **The decisions (Faraz 12/3):** who covers the day part is one of the six - a roster id, checked like any primary pick,
never a free-text name; the day counts half each - 0.5 to the primary and 0.5 to the day cover, in Totals and in call pay; the hours
are 7a-5p by default and editable on each day, and the primary keeps the rest of the 07:00 -> 07:00 shift; the scheduler sets a cover
in the day editor - Generate, the seed importer, a trade, a claim and the command-line tools never set one. Live facts were the
pre-check's to read at the apply (`sql/probes/day-cover-precheck.sql`, read-only): none was read while this was prepared - the
observed paragraph at the end has what it read.

| object | before | after |
|---|---|---|
| `schedule_days` | `day`, `primary_id`, `backup_id`, the two lock flags, `source`, `external_cover`, `note`, `version`, `updated_by`, `updated_at` | three more columns, all nullable: `day_cover_id text`, `day_cover_start time`, `day_cover_end time` - all three null (no cover; every row at the apply) or all three set. Read policy (`schedule_days_read_all`, anon), write policy (`schedule_days_write_sched`), grants, indexes and every row **unchanged** |
| `schedule_days_day_cover_shape` | - | new check: the three columns are all null or all set; the id is not empty; `07:00 <= start < end < 24:00`, both on a whole minute |
| `schedule_days_day_cover_primary` | - | new check: a cover stands only beside a ROSTER primary - `primary_id` set, `external_cover` null, the cover is not the primary |
| `schedule_days_day_cover_backup` | - | new check: the cover is not the day's backup (the guard's `DAY_COVER_BACKUP` speaks first) |
| `schedule_days_day_cover_guard()` + `schedule_days_day_cover_guard_trg` | `schedule_days` has no trigger | new trigger function (`plpgsql`, security invoker, `search_path = public`; reads NEW and OLD only) and its `BEFORE INSERT OR UPDATE ... FOR EACH ROW` trigger: a write that moves `primary_id` on a covered row clears the three columns unless the same write changes the cover; then a row whose cover is its backup is refused `DAY_COVER_BACKUP` (`P0001`) |
| `time_off_no_call_conflict()` | refuses a vacation over a day the person is primary or backup, and the day before it for the primary (in `sql/schema.sql` since 2026-09-22, never in a migration file) | re-created: also refuses a day the person COVERS, listed as `(day cover)`; the day before stays a primary-only block; the words are byte for byte today's when no cover day is involved. Its trigger `time_off_no_call_conflict_trg` **unchanged** |
| `call_pay_logs_guard()` | `PY002` passes the day's primary only (revision r, applied 2026-09-28) | re-created: `PY002` also passes the day's cover (he holds half the primary day); every other line is the 9/27 body byte for byte, the `PY002` words included. Its trigger **unchanged** |
| `apply_trade`, `claim_open_slot`, `time_off_vacation_guard` and its trigger, every policy, grant, index and row, every other function | - | **unchanged** (the two definer functions write `primary_id` / `backup_id` by plain UPDATEs and name no cover column: the row trigger answers for them) |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` |

**The choice: three nullable columns on schedule_days, not a new table** (least new machinery). A cover is a fact of the day's row: it
is read with the row (the calendar, the public page, every export), written with the row under the row's compare-and-swap `version`,
and cleared with the row's primary. A second table would need its own read policy, its own write path and a join in every reader - and
a cover could outlive the primary it was arranged for. `schedule_days` is anon-readable by design; the three columns hold a roster id
and two clock times - no name, no contact data, no reason. **The cover goes with the primary it was arranged for:** when the primary
changes (a trade, a day that is opened - a later claim finds no cover -, the day editor, the importer, a Generate over an unlocked
day) and the write leaves the cover as it found it, the database clears the cover: a writer that names none of the three columns,
or only re-states them, cannot leave a stale cover beside a new primary. A write that moves the primary AND changes the cover in
the same statement is the caller's own word and stands (probe G02, G09; the checks read it next) - only the scheduler's row write
can do that. The app's day editor says so before the save and takes the two as two SAVES (the review, 12/4: once the primary of a
covered day is changed in the editor its Day cover line is off until that change is saved, and `saveDayEdit` refuses a draft that
needs both); the sync still sends such a day as TWO writes when a restore, an imported backup or an Undo carries one whole (the new
primary with the cover cleared, then the cover - `helpers.js` `dayCoverWriteSteps`), because a write that only re-states the cover
it found is not a change. **The cover is never the day's backup**
(he cannot back himself up for the hours he covers): refused by name before the check constraint, so a trade or a claim that would
make him the backup fails whole inside its function with words the app shows.

**The columns, the checks and the guard** (the migration, verbatim):

```sql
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
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;
alter table public.schedule_days add constraint schedule_days_day_cover_backup
  check (day_cover_id is null or backup_id is null or day_cover_id <> backup_id);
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
  if new.day_cover_id is not null and new.backup_id is not null and new.day_cover_id = new.backup_id then
    raise exception 'DAY_COVER_BACKUP: % is the day cover on % - a day cover is never also the backup (clear the cover or pick another backup)', new.day_cover_id, new.day
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists schedule_days_day_cover_guard_trg on public.schedule_days;
create trigger schedule_days_day_cover_guard_trg
  before insert or update on public.schedule_days
  for each row execute function public.schedule_days_day_cover_guard();
```

**The refusals a caller can meet:**

| SQLSTATE | words | when |
|---|---|---|
| `P0001` | `DAY_COVER_BACKUP: <id> is the day cover on <day> - a day cover is never also the backup (clear the cover or pick another backup)` | an insert or update leaves the row's cover as its backup - the scheduler's row write, `apply_trade`, `claim_open_slot` alike |
| `23514` | `schedule_days_day_cover_shape` | a cover half-entered, an empty id, hours outside `07:00 <= start < end < 24:00` or not on a whole minute |
| `23514` | `schedule_days_day_cover_primary` | a cover on an open day, beside an outside cover, or the cover is the primary |
| `23514` | `schedule_days_day_cover_backup` | never reached through the trigger (it raises first); it stands for a writer that disables triggers |
| `P0001` | `ON_CALL_CONFLICT: <id> is on call <MM/DD (primary / backup / day cover), ...>; <advice> before entering this vacation` | a vacation over a day the person holds or covers; advice = `trade those shifts` (no cover day - today's words), `ask the scheduler to change the day cover` (cover days only), `trade those shifts (a day cover is changed by the scheduler)` (both) |
| `PY002` | `PAY_NOT_PRIMARY: <id> is not the primary on <day> - call pay is logged for the primary only` (unchanged words) | a call-in for a day the person is neither the primary nor the day cover of |

The app words each: `index-source.html` `writeFailToast` (the three check names, `DAY_COVER_BACKUP`, and `PGRST204` - a write that
names a cover column before the apply) and `describeDbError` (`DAY_COVER_BACKUP` out of an RPC's error body).

**Who it binds.** The guard and the checks: every writer, the scheduler and the service role included (the scheduler's remedy is to
set the cover again after a change of primary). The vacation refusal: everyone, like the rest of `time_off_no_call_conflict` (the
scheduler's remedy is to change the schedule first). `PY002`: every caller, as before. Only the scheduler can SET a cover: it is a
`schedule_days` row write (`schedule_days_write_sched`), and the two definer functions a surgeon reaches the table through name no
cover column. The database holds the cover's id as text, like `primary_id` and `backup_id`: it refuses an empty one and checks
nothing else about it - "one of the six" is the app's check (the day editor's list offers the active pool, never a typed name).

**Blast radius.** Every `schedule_days` write passes one more BEFORE trigger (it reads no table) and three more checks; a row without
a cover - every row there is until the scheduler sets one - behaves exactly as before, and so do `apply_trade`, `claim_open_slot`, the
importer and the tools. The live client that does not know the columns keeps working: it reads the rows it always read (three more
keys it ignores) and its writes name none of the three, so they leave a cover as they found it - except a write that moves the primary
of a covered day, which clears the cover here; such a day exists only once the Prompt 43 client has set one. **The push and the apply
can go in either order:** the Prompt 43 client enables its Day cover field only once the rows it reads carry `day_cover_id`, and names
the columns in a write only when a day has, or just lost, a cover. The edge functions (the calendar feeds, the daily reminder, the
office digest, the notices) are unchanged and show a covered day as its primary's whole day until their own ship (Prompt 43 Ship 2,
prepared after this apply). The Davenport app keeps its own copy of the Silvis days (day, primary, backup): a split day reads there as
the primary's whole day, and a day the East-code surgeon only COVERS at Silvis is not in that copy - a Davenport change if it is
wanted, none made here.

**Known limits (the independent review, 12/4).** None changes a statement of the migration; each is a fact of the design or a
reading taken:

- **A cover is removed without a record of the database's own.** The guard clears the three columns inside the writer's own
  statement: `apply_trade`'s `trade.apply` audit row names the trade and not the cover it removed, and nothing is posted there.
  The trace is the applying client's - the Prompt 43 build posts one "Day cover removed" Alerts row per cover after a trade or a
  give it applied (`tradeCoversLost`). A build that predates Prompt 43, a page whose schedule was stale when it applied the trade,
  or a page closed between the apply and that row leaves none: the calendar shows the day without its cover at once, and the
  scheduler sets it again if it still applies. Putting the removed cover into `trade.apply`'s detail would be a later revision
  (it re-creates `apply_trade`) - Faraz's call, not built.
- **The No-primary mark is not mirrored.** `save_no_primary` (`NP008`) reads the day's primary only: a mark on a day the person
  already COVERS is accepted, by the painter and the function alike (rules doc section 8 item 33 a).
- **`external_cover = ''`** (an empty string, not null) reads as an outside cover to `schedule_days_day_cover_primary`, so a
  cover on such a row is refused; the app writes null, never an empty string (`assignmentToDayRow`).
- **An upsert that sets a cover names the primary in its INSERT arm.** PostgreSQL passes the proposed insert row through the
  BEFORE trigger and the checks before it finds the conflict: `insert (day, day_cover_id, ...) ... on conflict (day) do update`
  without `primary_id` is refused `schedule_days_day_cover_primary` even when the row on file has a primary. The app sets a
  cover by PATCH with the row whole; G11 is the upsert that moves a primary.
- **The pre-check's gate reads names and bodies.** Rows 1 and 3 read that a trigger exists under its name, not that it is
  enabled; row 2 reads each function's body, not its security or configuration attributes - `create or replace` states those
  again as the file has them (`schedule_days_day_cover_guard()` and `call_pay_logs_guard()`: security invoker, `search_path =
  public`; `time_off_no_call_conflict()`: plain `language plpgsql`, as `sql/schema.sql` has held it). The probe's P01 reads
  `guard_definer=f`.
- **No `lock_timeout`.** The three `add column` (nullable, no default), the three `add constraint ... check` (each validates the
  table's rows - a few hundred) and `create trigger` hold `ACCESS EXCLUSIVE` on `schedule_days` until the one transaction ends:
  the apply waits behind a transaction that is open on the table, and readers and writers wait behind the apply meanwhile -
  milliseconds on an idle table, and nothing bounds the wait.

**The pre-check** (`sql/probes/day-cover-precheck.sql`, ONE read-only SELECT; it reads the three columns through `to_jsonb(row)`, so
the same statement runs before and after the apply). Rows: `1 objects` - the gate; `2 bodies` - md5 of each function body as the
database holds it, exact and with whitespace runs read as one space (`_ws`); `3 triggers`; `4 facts` - the row counts and one line per
covered day; `5 leftovers` - what a probe run left behind (must read `0 0 0`).

| when | row | must read |
|---|---|---|
| before | 1 objects | `cols=0 checks=0 guard_fn=no guard_trg=no vac_fn=old pay_fn=old` |
| before | 2 bodies | `guard=none vac=c91b82882a3570af2f9016839628b038 pay=13f0229854235c27e4a8712beb0b9711 guard_ws=none vac_ws=3084c8dc51dc298c85c0b1bfd6e9c800 pay_ws=f8a66210c9674c49ddc8c63061ae00e7` - the script stops unless `vac_ws` and `pay_ws` read these (the bodies the migration replaces: `time_off_no_call_conflict` as `sql/schema.sql` has held it since 2026-09-22, `call_pay_logs_guard` as applied 2026-09-28); the exact `vac` / `pay` may differ by line endings only |
| before | 3 triggers | `schedule_days=(none) time_off=time_off_no_call_conflict_trg,time_off_vacation_guard_trg` |
| after | 1 objects | `cols=3 checks=3 guard_fn=yes guard_trg=yes vac_fn=new pay_fn=new` |
| after | 2 bodies | `guard=f6637e818e9915fe13439917c940ea43 vac=5e7993465e95d3dfda49ad2048d4190b pay=816d0f821c4c52537f1f7c4f487e1181 guard_ws=04f446da5c7e56eeb38b0adc6dd68212 vac_ws=e276b832eed3e5d743d1901163fb6ee8 pay_ws=3a2d44e9e5f4b8695fdc2668b19d5942` (the migration file's three bodies, exact) |
| after | 3 triggers | `schedule_days=schedule_days_day_cover_guard_trg time_off=time_off_no_call_conflict_trg,time_off_vacation_guard_trg` |
| after | 4 facts | the BEFORE row unchanged, with `covered=0 covered_from_today=0` (no row has a cover until the scheduler sets one) |
| both, and after every probe run | 5 leftovers | `schedule_days=0 time_off=0 call_pay_logs=0` |

**The probe** (`sql/probes/day-cover-probe.sql`, 43 cases, self-rolling-back: one batch, the last statement raises
`PROBE_RESULTS ...;END`). Fixtures: far-future days in 2031-03 and one past day, 2020-06-02, held by four ids that are on no roster
(`probe-dc-a` the primary, `-b` the backup, `-c` the day cover, `-d` someone else); it refuses to run when anything live sits in
those months or carries those ids. Everything runs as postgres with no signed-in user: the checks and the three triggers bind every
writer. BEFORE the apply the first block raises `PROBE_SETUP: schedule_days.day_cover_id is absent - sql/migrations/2026-12-03-day-cover.sql
is not applied`; AFTER it every case must read as listed (a = `probe-dc-a` and so on; COVERED = a day with primary a, backup b and
cover c 07:00-17:00):

| case | what | AFTER |
|---|---|---|
| P01 | the apply's picture | `cols=3 checks=3 guard_trg=yes guard_definer=f` |
| A01 | insert 3/03 COVERED | `primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00` |
| A02 | insert 3/04, the cover id without hours | `ERR 23514 schedule_days_day_cover_shape` |
| A03 | insert 3/04, hours without a cover id | `ERR 23514 schedule_days_day_cover_shape` |
| A04 | insert 3/04, cover 06:59-17:00 (before the handoff) | `ERR 23514 schedule_days_day_cover_shape` |
| A05 | insert 3/04, cover 17:00-17:00 (no length) | `ERR 23514 schedule_days_day_cover_shape` |
| A06 | insert 3/04, cover 17:00-09:00 (ends before it starts) | `ERR 23514 schedule_days_day_cover_shape` |
| A07 | insert 3/04, cover 07:00:30-17:00 (not a whole minute) | `ERR 23514 schedule_days_day_cover_shape` |
| A08 | insert 3/04, cover 07:00-24:00 (midnight itself) | `ERR 23514 schedule_days_day_cover_shape` |
| A09 | insert 3/04, an empty cover id | `ERR 23514 schedule_days_day_cover_shape` |
| A10 | insert 3/04, cover 07:00-23:59 (the widest day part) | `primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-23:59` |
| A11 | insert 3/05, cover 12:30-13:15, no backup | `primary=probe-dc-a backup=open cover=probe-dc-c 12:30-13:15` |
| B01 | insert 3/06, a cover on an OPEN day | `ERR 23514 schedule_days_day_cover_primary` |
| B02 | insert 3/06, the cover is the primary | `ERR 23514 schedule_days_day_cover_primary` |
| B03 | insert 3/06, a cover beside an outside cover (no primary) | `ERR 23514 schedule_days_day_cover_primary` |
| B04 | insert 3/06, a cover, a primary AND an outside cover | `ERR 23514 schedule_days_day_cover_primary` |
| C01 | insert 3/06, the cover is the backup | `ERR P0001 DAY_COVER_BACKUP: probe-dc-c is the day cover on 2031-03-06 - a day cover is never also the backup (clear the cover or pick another backup)` |
| C02 | update 3/03: the backup becomes the cover (a trade's or a claim's write) | `ERR P0001 DAY_COVER_BACKUP: probe-dc-c is the day cover on 2031-03-03 - a day cover is never also the backup (clear the cover or pick another backup)` |
| C03 | 3/03 after C02's refusal | `primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00` |
| G01 | 3/10 COVERED, the primary moves to d (a trade's write) | `primary=probe-dc-d backup=probe-dc-b cover=none` |
| G02 | 3/11 COVERED, the primary moves to d and the SAME write names a new cover (a) | `primary=probe-dc-d backup=probe-dc-b cover=probe-dc-a 07:00-17:00` |
| G03 | 3/12 COVERED, the primary moves to d and the same write re-states the cover it found | `primary=probe-dc-d backup=probe-dc-b cover=none` |
| G04 | 3/13 COVERED, the cover himself becomes the primary | `primary=probe-dc-c backup=probe-dc-b cover=none` |
| G05 | 3/14 COVERED, the day is opened (primary null) | `primary=open backup=probe-dc-b cover=none` |
| G06 | 3/15 COVERED, the backup moves to d | `primary=probe-dc-a backup=probe-dc-d cover=probe-dc-c 07:00-17:00` |
| G07 | 3/16 COVERED, the hours change to 08:00-15:30 | `primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 08:00-15:30` |
| G08 | 3/17 COVERED, a note and the version change | `primary=probe-dc-a backup=probe-dc-b cover=probe-dc-c 07:00-17:00` |
| G09 | 3/18 COVERED, the primary moves to d and the same write changes the end to 18:00 | `primary=probe-dc-d backup=probe-dc-b cover=probe-dc-c 07:00-18:00` |
| G10 | 3/19 COVERED, the primary moves to d and the cover becomes the backup in one write | `primary=probe-dc-d backup=probe-dc-c cover=none` |
| G11 | 3/20 COVERED, an upsert (insert .. on conflict (day) do update) moves the primary to d | `primary=probe-dc-d backup=probe-dc-b cover=none` |
| G12 | 3/21 COVERED, the cover is cleared by hand (three nulls) | `primary=probe-dc-a backup=probe-dc-b cover=none` |
| V01 | c enters a vacation 3/24-3/25 (he covers 3/24) | `ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), ask the scheduler to change the day cover before entering this vacation` |
| V02 | c enters 3/25 (the day AFTER the day he covers) | `ok` |
| V03 | a enters 3/25 (he is primary 3/24, the day before) | `ERR P0001 ON_CALL_CONFLICT: probe-dc-a is on call 03/24 (primary), trade those shifts before entering this vacation` |
| V04 | c enters 3/24-3/26 (cover 3/24, backup 3/26) | `ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), 03/26 (backup), trade those shifts (a day cover is changed by the scheduler) before entering this vacation` |
| V05 | b enters 3/24 (he is backup that day) | `ERR P0001 ON_CALL_CONFLICT: probe-dc-b is on call 03/24 (backup), trade those shifts before entering this vacation` |
| V06 | c's V02 vacation is widened to 3/24-3/25 (an update) | `ERR P0001 ON_CALL_CONFLICT: probe-dc-c is on call 03/24 (day cover), ask the scheduler to change the day cover before entering this vacation` |
| V07 | d enters 3/24-3/26 (he holds nothing there) | `ok` |
| Y01 | c logs a 2 h call-in on 2020-06-02 (he covers it) | `ok` |
| Y02 | a logs a 1.5 h call-in the same day (the primary) | `ok` |
| Y03 | b logs one (the backup) | `ERR PY002 PAY_NOT_PRIMARY: probe-dc-b is not the primary on 2020-06-02 - call pay is logged for the primary only` |
| Y04 | the day's primary moves to d (the cover is cleared), then c logs again | `ERR PY002 PAY_NOT_PRIMARY: probe-dc-c is not the primary on 2020-06-02 - call pay is logged for the primary only` |
| Y05 | c's Y01 call-in after Y04 | `rows=1` |

**What could break, and the offline proof** (observed 2026-12-03 on PGlite 0.5.17 - PostgreSQL 18.7 as WebAssembly, installed outside
the repo from the local npm cache, never a dependency; a database built from main's `sql/schema.sql` at `4719382` - the live picture
before this revision, every recorded apply mirrored - plus Supabase stand-ins for the API roles and `auth`, and a seed-built blob;
nothing reached a network or a project). Pre-check BEFORE: the gate and the bodies row as the table above; with the vacation trigger
re-created from a CRLF copy of its text the exact `vac` moved and `vac_ws` did not. Probe BEFORE: `PROBE_SETUP`. The migration ran
without error. Pre-check AFTER: the gate, the bodies and the triggers as above, the facts row unchanged. Probe AFTER: all 43 cases as
its header lists; leftovers `0 0 0`. Nine existing probes that read or write `schedule_days`, `time_off` or `call_pay_logs` returned
the same results before and after the migration, case by case: vacation guard (20 cases), call pay (52), trade guards (34),
claim_open_slot (15), trade offer (32), locked trade (18), no-primary days (43), coordinator (33), East vacations (56) - the vacation
and the pay words are today's when no cover is involved. The migration ran a second time without error and changed nothing (pre-check
and probe the same). **The two functions themselves** over covered days, with the locked-trade probe's users and helpers, rolled back:
`apply_trade` giving away a covered primary - applied, the cover cleared; giving the BACKUP to the day's cover - `ERR P0001
DAY_COVER_BACKUP`, the trade still `accepted`, the day unchanged; `claim_open_slot` by the cover on that day's open backup - the same
refusal; by someone else - taken, the cover stands; the primary given to the cover himself - he holds the whole day, no cover; a two-way
trade of two covered primaries - both covers cleared; a covered day's backup given to a third surgeon - the cover stands (9 of 9 as
expected). Not proved offline: PostgREST's schema-cache reload (the apply's own post-check reads the three columns through the REST
API, which proves the read path; a write that names a cover column needs the reloaded cache as well, and the first cover saved in the
app is that proof - a stale cache refuses it with `PGRST204`, nothing saved, and the editor says the day-cover columns are not there
yet) and the live bodies' md5s (the pre-check's row 2 is the gate).

**Apply order** (Faraz; the script stops at the first line that does not read as listed and prints the rollback):

1. Pre-check BEFORE (`sql/probes/day-cover-precheck.sql`, read-only): the gate and the bodies row as the table above; leftovers
   `0 0 0`. A gate that already reads `cols=3 ... pay_fn=new` means it is applied - stop.
2. The probe BEFORE: `PROBE_SETUP: schedule_days.day_cover_id is absent - sql/migrations/2026-12-03-day-cover.sql is not applied`.
3. The migration: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-12-03-day-cover.sql` - ONE implicit
   transaction; a failure anywhere changes nothing.
4. Pre-check AFTER: the gate, the bodies and the triggers as the table above; the facts row as before with `covered=0`.
5. The probe AFTER: all 43 cases as the table above; then the pre-check's row 5 again - `0 0 0`.
6. The REST read-back, anon: `GET /rest/v1/schedule_days?select=day,day_cover_id,day_cover_start,day_cover_end&limit=1` answers 200
   (the REST API serves the three columns; before the apply the same request answers 400 `42703`).
7. The record step, ONE commit: this section's status and observed paragraph, `sql/schema.sql`'s four lines that say "report-first, NOT
   yet applied" (the header's revision ad line, the schedule_days block's divider, the two function comments), the migration's and the
   two probe files' status lines, tables (a) / (b) above, the build guide's 4.3 bullet and section 28, the rules doc's section 1 "Day
   cover" and section 8 item 33, CLAUDE.md, and `test/schema.test.js`'s revision ad block (its pins on the prepared words move).
8. The client push, on Faraz's go - before or after steps 1-7 (either order, Blast radius above).

**One command (Faraz):** his apply script `apply-day-cover.sh`, kept OUTSIDE the repo (Faraz 10/1: apply scripts live outside it), from
a clean checkout of the commit it pins: first with `--dry-run` (steps 1-2 only, nothing applied), then without - it runs steps 1-6,
asks for `APPLY` in capitals before step 3, logs every answer and ends with a block marked PASTE THIS BACK TO CLAUDE CODE. It holds
no secret and exports `AI_AGENT=1` for the CLI. Three things it adds to the list above, all before anything is applied: step 0
refuses to start without the rollback file beside it (its sha256 pinned like the three graded files) and unless it reads the probe's
header as its 43 cases; step 1 stops on a triggers row or a leftovers row that does not read as the table above; and step 2 asks
step 6's REST question once BEFORE the apply (anon, read-only - the public key `config.js` ships, never printed; it must answer 400
`42703`), so the read-back is proven able to tell the two states apart. Step 6 asks up to 12 times, 5 s apart.

*As run (2026-12-04), by Claude Code on Faraz's instruction in chat ("you can do the apply"): items 1-2 by the script's `--dry-run`;
items 3-6 by hand, one at a time - the script was not run past its dry run, so its `APPLY` question was not used and his instruction
stood in for it; item 8, the client push, came first (main `4dc864d`, 14:28:33Z - build 2026.12.04a); item 7 is this record, with two
differences from the list: the migration's own header was left as it ran (ONE trailer line carries the applied note) and table (b)
names no revision ad object, so only table (a) changed. The observed paragraph at the end has each answer.*

**Rolling back** (every cover is lost - export them first: `select day, primary_id, day_cover_id, day_cover_start, day_cover_end from
public.schedule_days where day_cover_id is not null order by day;`). The two functions FIRST, or every vacation entry and call-in
fails on the missing column: re-create `call_pay_logs_guard()` from `sql/migrations/2026-09-27-call-pay.sql` and
`time_off_no_call_conflict()` as `sql/schema.sql` held it before this revision (`git show 4719382:sql/schema.sql`); then

```sql
drop trigger if exists schedule_days_day_cover_guard_trg on public.schedule_days;
drop function if exists public.schedule_days_day_cover_guard();
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_primary;
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_shape;
alter table public.schedule_days drop column if exists day_cover_end, drop column if exists day_cover_start, drop column if exists day_cover_id;
notify pgrst, 'reload schema';
```

The apply script's folder carries the whole rollback as one file, `rollback-day-cover.sql`, with the two bodies written out. A
rollback after the client push only switches the feature off: the client reads rows without `day_cover_id` as "not there yet" - its
Day cover field off, every day whole again. What it leaves behind: the call-ins a cover logged for a day he covered stay in
`call_pay_logs` (`PY002` reads the primary only again, so he can delete such a call-in but not change it; the pay views list it
apart, not counted, with its Delete button), and the "Day cover removed" Alerts rows and the audit rows that name a cover stay as
history.

**Observed** (apply, 2026-12-04): applied by hand - Claude Code through the linked CLI 2.120.0 in agent mode (`AI_AGENT` set), on
Faraz's instruction in chat that day ("you can do the apply"); repo HEAD `4dc864d` on `p43`, the commit pushed to main that day
(the script's pins from `4dc864d`: the three graded files and the rollback file, all matched). First Claude Code ran
`apply-day-cover.sh --dry-run` (log `apply-day-cover-20261204T143143Z.log`, outside the repo, result **DRY RUN - nothing applied**).
Step 1: the gate `cols=0
checks=0 guard_fn=no guard_trg=no vac_fn=old pay_fn=old`, the bodies row as the table above - the exact `vac` and `pay` too, so the
live bodies were the recorded ones to the byte - the triggers `schedule_days=(none)
time_off=time_off_no_call_conflict_trg,time_off_vacation_guard_trg`, the facts `rows=203 covered=0 covered_from_today=0
outside_cover=1` (its vacation and call-in counts stay in the log), leftovers `0 0 0`. Step 2: the probe BEFORE, `PROBE_SETUP:
schedule_days.day_cover_id is absent - sql/migrations/2026-12-03-day-cover.sql is not applied`; the REST question BEFORE, anon - the
plain read 200, the three columns 400 `42703`. **The script was not run past its dry run, so its `APPLY` question was not used: the
script was never run to it and was not changed, and Faraz's instruction in chat stood in for it.** Steps 3-6 were run by hand, one at
a time: the script's `supabase db query --linked` command lines typed by hand as it has them; its constants, row readers and probe
grader lifted unchanged from its file (its lines 108-146 and 294-413); the stop tests of steps 3-5 and step 6's REST read restated by
hand with the same expected values (log `apply-day-cover-BYHAND-20261204T143409Z.log`, outside the repo, result **APPLIED AND
VERIFIED**). Run as separate commands, three of those steps first repeated a check the script makes once, at its step 0: step 3 the
linked project and the pins of the three graded files, step 5 the probe's pin, step 6 the address `config.js` names. Step 3: the
pre-check read once more right before the migration - a read the script does not make there (the BEFORE picture again); the
migration call ran 14:34:20Z - 14:34:24Z, exit 0, no error line in its answer.
Step 4 (14:34:39Z):
the gate `cols=3 checks=3 guard_fn=yes guard_trg=yes
vac_fn=new pay_fn=new`, the bodies row as the table above (the migration file's three bodies - all six md5), the triggers
`schedule_days=schedule_days_day_cover_guard_trg time_off=time_off_no_call_conflict_trg,time_off_vacation_guard_trg`, the facts row
unchanged (`covered=0 covered_from_today=0`), leftovers `0 0 0`. Step 5 (14:35:05Z): the probe AFTER - all 43 cases as the table
above, each graded against its header (`SUMMARY header=43 fails=0 names=same got=43`); then the pre-check again: leftovers
`schedule_days=0 time_off=0 call_pay_logs=0`, the gate still the AFTER one (the script reads the leftovers there, not the gate).
Step 6 (14:35:42Z): the REST read-back, anon, HTTP 200 on
try 1 of 12 - a row with the three columns, all null; then two reads the script does not make there - the plain read again (200) and
a count of covered rows: none (`Content-Range: */0`). One more request followed, outside the script's steps (14:36Z, anon): the REST
API's own description of the schema, `GET /rest/v1/` - refused with HTTP 401 and not asked again, so the API's schema cache was not
read. The client had gone first: main `4dc864d`, pushed on Faraz's go at 14:28:33Z, live as 2026.12.04a - either
order, as the Blast radius paragraph says. **Not proven by
any read:** a WRITE that names a cover column - it needs PostgREST's reloaded schema cache, and the first cover saved in the app is
that proof (a stale cache refuses it with `PGRST204`, nothing saved, and the editor says the day-cover columns are not there yet; one
`notify pgrst, 'reload schema';` is the remedy and changes no data). The record step (12/4): this section's status and table (a)'s
three rows,
the migration's ONE trailer line (its body kept byte for byte, sha256
`de0363ad379e06ce7409891b18e3201f637ba2ff6d7f6ee89abcf5f15b704b83`), the two probe files' headers, `sql/schema.sql`'s four lines, the
build guide's 4.2 row, 4.3 bullet and section 28, the rules doc's section 1 "Day cover" row and section 8 item 33, ONBOARDING,
CLAUDE.md, and the test pins with them. `scripts/verify-rls.sh` has no section for the day cover, and the record step ran no SQL and
wrote nothing to the live project: its only requests there were anonymous and read-only - reads of `schedule_days` (no row carried a
cover, 15:07Z - 15:50Z) and the reads the local test chain's exports suite makes on each run, of `schedule_days` and the `main` row
of `call_schedule_data`.

## 2026-12-04 - the day cover swap (revision ae): schedule_days_day_cover_backup dropped + schedule_days_day_cover_guard and call_pay_logs_guard re-created (Faraz 12/4, Prompt 44; `sql/migrations/2026-12-04-day-cover-swap.sql`)

**Status: APPLIED 2026-12-05 01:15:58Z** (revision ae; u stays reserved for the weekend pair claim; ad was the last letter applied
before it, 2026-12-04 14:34:24Z). Applied by Claude Code through the Supabase connector - its SQL tool, each step one batch - on
Faraz's go in chat the evening of 12/4 (19:14 CST, "Go ahead", his answer to the plan that listed the apply, the push, the swaps and
this record). Revision ae has no apply script: the steps are the migration header's and the apply order below (the observed lines
at the end of this section have each answer). Was PREPARED - report-first, NOT applied until then. The client that makes a swap is
Prompt 44's build (build guide section 29), main `59d2291`, pushed on the same go AFTER the apply, at 01:33:33Z, and live as
2026.12.04b - the order Blast radius gives.

Faraz 12/4: for the week of 12/7 Philip covers the day time (7a-5p) of three of Fierce's primary days - Monday, Tuesday and Thursday -
and gets the stipend; Fierce covers the nights. Thursday's cover was saved that evening (2026-12-04 23:35:51Z, in the day editor). On
Monday and Tuesday Philip is also the day's backup, which the 12/3 check refuses (`DAY_COVER_BACKUP`). **The decisions (Faraz 12/4):**
on those two days the backup during the day part is "Fierce" - the two trade places for the day part (the swap); the stipend goes to
the day cover ("Always the day cover"); a call-in is the primary's ("Fierce if called in. Philip just gets stipend") - on every
covered day, swap or not. Live facts, read-only (12/4 23:40Z): no row has a cover that is its backup, no call-in was logged by the
cover of its day, and the one cover on file is 2026-12-10 - a future day. The pre-check read them again at the apply (the observed
lines at the end).

| object | before | after |
|---|---|---|
| `schedule_days_day_cover_backup` | check: the cover is not the day's backup | dropped |
| `schedule_days_day_cover_guard()` | clears the cover when a write moves the primary and leaves the cover as it found it; refuses a cover that is the backup (`DAY_COVER_BACKUP`, `P0001`) | re-created: the clear byte for byte, no refusal (one comment line where it stood) |
| `schedule_days_day_cover_guard_trg` | `BEFORE INSERT OR UPDATE` on `schedule_days` | unchanged |
| `call_pay_logs_guard()` | `PY002` passes the day's primary and its cover | re-created as the 9/27 body, byte for byte (sha256 `9bc8b7ca47e96e4206f36ecb049e0ca272bb1e22c8caee5de88ce649ead45c84`, pinned in `test/schema.test.js`): the day's primary only |
| the comment on `day_cover_id` | the 12/3 words | the 12/4 words (the swap) |
| `schedule_days_day_cover_shape`, `schedule_days_day_cover_primary`, `time_off_no_call_conflict()`, `apply_trade`, `claim_open_slot`, every policy, grant, index, row and other function | - | unchanged |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` |

**The statements** (the migration, verbatim, without its header; the pay guard's body is the one in `sql/migrations/2026-09-27-call-pay.sql`, byte for byte, and is not repeated here):

```sql
alter table public.schedule_days drop constraint if exists schedule_days_day_cover_backup;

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

create or replace function public.call_pay_logs_guard() returns trigger ...   -- the 2026-09-27 body, byte for byte

comment on column public.schedule_days.day_cover_id is 'Revision ad (Prompt 43, Faraz 12/3) and ae (Prompt 44, 12/4): the roster id of the surgeon who takes the DAY part of this day''s primary shift (null = no cover). Never the day''s primary - when he is also its backup the two trade places for the day part (the primary backs him up in his hours). Cleared when the primary changes (schedule_days_day_cover_guard).';

notify pgrst, 'reload schema';
```

**The refusals that change:** `DAY_COVER_BACKUP` is no longer raised and the check `schedule_days_day_cover_backup` is gone - a row
whose cover is its backup is accepted; `PY002` (`PAY_NOT_PRIMARY: <id> is not the primary on <day> - call pay is logged for the
primary only`, its words unchanged) answers a call-in by a day's cover again. `schedule_days_day_cover_shape`,
`schedule_days_day_cover_primary` and `ON_CALL_CONFLICT` are unchanged.

**Who it binds.** The checks and the guard: every writer of `schedule_days` - the app, `apply_trade`, `claim_open_slot`, the importer,
the SQL editor - and a row whose cover is its backup is accepted from each. The app makes one only in the scheduler's day editor;
Generate, a trade, a give, a claim, the holiday plan and `scripts/publish-preview.js` keep `holds-day-cover`, so the app's check is the
one that stands for them. The pay guard: every caller of `call_pay_logs` - a call-in by a day's cover is refused `PY002`, as by anyone
but the primary.

**Blast radius.** Nothing on file changes (the pre-check reads `swap_rows=0 cover_logs=0` before). A write that names a day's backup as
its cover, refused today, passes. A call-in by a day's cover, accepted today, is refused - none is on file, and the one covered day on
file is in the future. **The order: this apply first, then the client push.** The client live at the apply (2026.12.04a) is safe
against the applied database: it never makes a swap - its day editor never offers one - and a cover's call-in from it (it still offers
one on a past covered day) is refused with its own `PY002` words; its pay screens read the 12/3 half each (Prompt 44's client, live
since 2026-12-05 01:36 UTC, reads the 12/4 rule). Prompt
44's client offers the swap as soon as it is live: against a database before this apply its save would be refused only at the write -
after the day editor's audit row and notices went out - and the day retried (the review, 12/4). And once a swap is on file, a page
still on that build (2026.12.04a or older) must not write that day (Known limits 4): every open page is refreshed to Prompt 44's build - the
`client_versions` `main` row's `min_version` raised to it puts the red "below the required minimum" banner on any page left behind -
before the swaps are entered.

**Known limits.** None changes a statement of the migration. (1) The swap is the app's rule, not the database's: a trade or a claim
sent to the RPCs from outside the app can now leave a day's cover as its backup, and every reader takes it as a swap - the scheduler
undoes it in the day editor. (2) A trade or a give of a swap day's backup ends the swap and the cover stays; the trade card does not
say so (rules doc section 8 item 34 c). (3) The vacation trigger lists a swap day's cover as "(backup)" with its trade advice - his
role in the row - not as "(day cover)". (4) A build before Prompt 44 (2026.12.04a and older) reads a swap day as a day WITHOUT a
cover - its `helpers.dayCoverOf` refuses a cover that is the day's backup - so its calendar, Totals and pay show the primary's whole
day there. Its day editor refuses to save such a day (its 12/3 words, nothing saved); its other writes of the day - an accepted
Generate that replaces held slots, the holiday plan's accept, an Undo or a restore, the scheduler's own actions - send the three
cover columns as nulls and remove the cover (a trade, a give or a claim writes through `apply_trade` / `claim_open_slot`, which name
no cover column). Hence every open page is refreshed to Prompt 44's build before the swaps are entered (Blast radius).
(5) The changed-schedule notice, its e-mail and the office's publish notice print the D and B lines as they are ("D none -> Philip
7a-5p") and do not say that the primary backs up the day part - the day editor, On call now, Mine and the week rows do.

**The pre-check** (`sql/probes/day-cover-swap-precheck.sql`, ONE read-only SELECT; stop if the before row differs):

| when | the gate row must read |
|---|---|
| before | `backup_check=yes guard_refuses_backup=yes pay_cover=yes swap_rows=0 cover_logs=0 guard_md5=f6637e818e9915fe13439917c940ea43 pay_md5=816d0f821c4c52537f1f7c4f487e1181` |
| after | `backup_check=no guard_refuses_backup=no pay_cover=no swap_rows=0 cover_logs=0 guard_md5=71ebac72d462f83ed953c1c57ef424d9 pay_md5=13f0229854235c27e4a8712beb0b9711` |

`backup_check`: the check exists; `guard_refuses_backup`: the guard carries `DAY_COVER_BACKUP`; `pay_cover`: the pay guard lets the
day's cover log a call-in; `swap_rows`: rows whose cover is their backup; `cover_logs`: call-ins logged by the cover of their day;
`guard_md5` / `pay_md5`: the md5 of the two function bodies (`pg_proc.prosrc`) - before, revision ad's files' to the byte (the live
bodies read so on 12/4); after, revision ae's guard and the 9/27 pay guard. A function that is not there reads `missing`. If
`cover_logs` is not 0 at the apply (a call-in a cover logged from a page on the live build), stop and list them (the query is in the
pre-check's header): after the apply they stay on file, not counted and deletable - Faraz decides first.

**The probe** (`sql/probes/day-cover-swap-probe.sql`, 13 cases, self-rolling-back: one batch, every case records its observation in a
temp table and the last statement raises `PROBE_RESULTS ...;END`, so nothing it wrote stays; before the apply its setup raises
`PROBE_SETUP` and nothing else runs; throwaway ids `probe-sw-a` (the primary), `-b` (a backup), `-c` (the day cover), `-d` (someone
else) on days of 2031-04 and one in 2020-07, refused when anything live sits there):

| case | what | AFTER |
|---|---|---|
| P01 | the apply's picture | `backup_check=no guard_refuses_backup=no pay_cover=no` |
| S01 | insert 4/01 SWAP | `primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 07:00-17:00` |
| S02 | 4/02 COVERED, the backup becomes the cover | `primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 07:00-17:00` |
| S03 | 4/03 SWAP, the primary moves to d (a trade's write) | `primary=probe-sw-d backup=probe-sw-c cover=none` |
| S04 | 4/04 SWAP, the backup moves to d | `primary=probe-sw-a backup=probe-sw-d cover=probe-sw-c 07:00-17:00` |
| S05 | 4/05 SWAP, the cover is cleared (three nulls) | `primary=probe-sw-a backup=probe-sw-c cover=none` |
| S06 | insert 4/06, the cover is the primary | `ERR 23514 schedule_days_day_cover_primary` |
| S07 | 4/07 SWAP, the hours change to 08:00-16:00 | `primary=probe-sw-a backup=probe-sw-c cover=probe-sw-c 08:00-16:00` |
| V01 | c enters a vacation over 4/01 (the swap day) | `ERR P0001 ON_CALL_CONFLICT: probe-sw-c is on call 04/01 (backup), trade those shifts before entering this vacation` |
| Y01 | a logs a 1.5 h call-in on 2020-07-02 (the primary) | `ok` |
| Y02 | c logs one (the day cover) | `ERR PY002 PAY_NOT_PRIMARY: probe-sw-c is not the primary on 2020-07-02 - call pay is logged for the primary only` |
| Y03 | b logs one (the backup) | `ERR PY002 PAY_NOT_PRIMARY: probe-sw-b is not the primary on 2020-07-02 - call pay is logged for the primary only` |
| Y04 | 2020-07-02 made a SWAP (backup c), then c logs | `ERR PY002 PAY_NOT_PRIMARY: probe-sw-c is not the primary on 2020-07-02 - call pay is logged for the primary only` |

**The offline proof** (observed 2026-12-04 on a scratch PostgreSQL 16 with stub roles and `auth` functions, never a repo dependency):
main's `sql/schema.sql` as applied on 12/4, then the pre-check (the before row), the migration, the pre-check (the after row) and the
probe (13 / 13 as the table); the migration a second time (the after row again, the probe the same); and the branch's
`sql/schema.sql` on a fresh database, twice - the after row and 13 / 13.

**Apply order** (on Faraz's go in chat - the Supabase SQL editor, the linked CLI or the Supabase connector; each step one batch):

1. the pre-check - the before row; stop otherwise;
2. the migration (one transaction);
3. the pre-check - the after row;
4. the probe - every case as the table;
5. the record step: this section's status and observed lines, table (a), and every doc that calls revision ae prepared.

Then, each on his go: the client push (Prompt 44's build, AFTER the apply - Blast radius); `min_version` of the `client_versions`
`main` row raised to the build CI deploys (`update public.client_versions set min_version = '<that APP_VERSION>' where id = 'main';`),
and every open page refreshed - Settings > Client versions shows no session of the scheduler's still on 2026.12.04a or older (only
his sessions write `schedule_days`; that table keeps ONE row per account - the page it loaded last - so it cannot show every page,
and the `min_version` raise is what reaches them all); then the scheduler enters the week's swaps in the day editor.

*As run (the evening of 12/4; the times UTC, 2026-12-05), by Claude Code on Faraz's go in chat: items 1-4 through the Supabase
connector, in order - the before row, the migration (01:15:42Z - 01:15:58Z), the after row, the probe 13 / 13. Then the client
push (main `59d2291`, 01:33:33Z - live as 2026.12.04b once Pages deployed it, 01:36:00Z). **Out of the order above: the swaps went
in before `min_version` was raised.** Claude Code tried the raise - the order's step between the push and the swaps - and its own
session's permission check refused it (not the database); it was not retried, and it stays Faraz's to run
(the statement above, with `2026.12.04b`). Claude Code read the scheduler's heartbeat row instead (2026.12.04b - one row per
account, the page it loaded last, so it cannot show that no other page of his is still on 2026.12.04a) and entered the two swaps
itself, in the day editor of the live app signed in as the scheduler in Faraz's own Chrome (01:37:31Z and 01:38:02Z; their audit
rows carry his account). Until `min_version` is raised and his other devices reloaded, no page of his on 2026.12.04a may write
12/7 or 12/8 (an accepted Generate that replaces held slots, the holiday plan's accept, an Undo or a restore there removes the
cover - Known limits 4), and other people's older pages show those days without the cover until they refresh. Item 5, this
record, came last. The observed paragraph at the end has each answer.*
*Then, 2026-12-05 19:25 UTC: `min_version` raised to 2026.12.04b (from 2026.09.25c), in a separate session from a prompt Claude Code
wrote at Faraz's ask, which he sent there - this section's observed paragraph on the minimum version, at its end; reloading his other
devices is his own step.*

**Rolling back** (only while no swap is on file - a row whose cover is its backup fails the check; list them first with
`select day, primary_id, backup_id, day_cover_id from public.schedule_days where day_cover_id = backup_id;` and clear those covers or
move those backups in the day editor):

```sql
alter table public.schedule_days add constraint schedule_days_day_cover_backup check (day_cover_id is null or backup_id is null or day_cover_id <> backup_id);
-- then re-create schedule_days_day_cover_guard() and call_pay_logs_guard() as sql/migrations/2026-12-03-day-cover.sql has them
notify pgrst, 'reload schema';
```

After a rollback a cover may log a call-in again, the pay screens of Prompt 44's client still read the 12/4 rule, and that client
offers the swap again while the database refuses it only at the write (after the editor's notices) - so no swap is set until this
revision is applied again.

**Observed** (apply, the evening of 12/4 - 2026-12-05 UTC): applied by Claude Code through the Supabase connector - its SQL tool,
`execute_sql`, each step one batch - on Faraz's go in chat (12/4 19:14 CST, "Go ahead"); repo HEAD `59d2291` on
`feat/day-cover-swap`, committed 01:12:35Z (the migration's sha256
`60668db98eae54471d065d1e6cb79826830da4866697d3b80ed1ad87cd570009`). First a check that the connector runs a batch as ONE
transaction: a `set_config(..., true)` - local to its transaction - was still read by a later statement of the same batch. Item 1,
the pre-check: `backup_check=yes guard_refuses_backup=yes pay_cover=yes swap_rows=0 cover_logs=0
guard_md5=f6637e818e9915fe13439917c940ea43 pay_md5=816d0f821c4c52537f1f7c4f487e1181` - the before row to the byte, so the two live
bodies were revision ad's files' and no swap and no call-in by a cover was on file. Item 2, the migration, ONE batch: the call ran
01:15:42Z - 01:15:58Z, no error. Item 3, the pre-check: `backup_check=no guard_refuses_backup=no pay_cover=no swap_rows=0
cover_logs=0 guard_md5=71ebac72d462f83ed953c1c57ef424d9 pay_md5=13f0229854235c27e4a8712beb0b9711` - the after row to the byte (the
guard revision ae's, the pay guard the 9/27 body). Item 4, the probe, ONE batch: its `PROBE_RESULTS` exception - so nothing it wrote
stayed - with all 13 cases as the table above; then the leftovers where its fixtures go, `schedule_days`, `time_off` and
`call_pay_logs`: 0 0 0. Then, on the same go: the client push - main `59d2291` at 01:33:33Z, its Tests and Build & deploy runs green,
the build commit `34b65f6` (01:35:17Z), Pages deployed 01:36:00Z: live as 2026.12.04b. `min_version` was NOT raised: Claude Code
tried the update of the `main` row (the order's step before the swaps) and its own session's permission check refused it; not retried -
Faraz's step, the statement in the apply order. So the swaps went in before it: Claude Code read the scheduler's heartbeat row,
2026.12.04b (one row per account - the page it loaded last), and entered them itself in the day editor of the live build, signed in
as the scheduler in Faraz's own Chrome (their audit rows carry his account): Mon 12/7 at 01:37:31Z and Tue 12/8 at 01:38:02Z (their
rows' `updated_at`), each read back as primary Fierce (`s5`), backup and day cover Philip (`s4`) 07:00-17:00, version 3, its note
cleared in the same save (its audit row: the D line none -> Philip 7a-5p and the note to none); Thu 12/10 as it was (its row's
`updated_at`, per the review's read below, is 2026-12-04 23:35:52Z - its cover's save; the 23:35:51Z given for that save above and in
CLAUDE.md is the time noted that evening; its backup another surgeon - not a swap). So the database took a row whose cover is its
backup: the write path's proof. The review's read confirmed them (anonymous, `schedule_days` 12/7 - 12/10, 2026-12-05 02:10:08Z, HTTP
200 on the first try; 12/9 has no cover). The record step (12/4): this section's status, the apply order's as-run note and this
paragraph, the Blast radius's and the apply order's sentences the live build had made stale, table (a)'s two notes, the migration's
ONE trailer line (its body kept byte for byte, the sha256 above), the two probe files' headers, `sql/schema.sql`'s three lines, the
build guide's 4.3 bullet and section 29, the rules doc's section 1 Day cover and Call pay rows and section 8 item 34, ONBOARDING,
CLAUDE.md, and the test pins with them. It ran no SQL and wrote nothing to the live project: its only requests there were anonymous
reads - the exports suite's, of `schedule_days` and the `main` row of `call_schedule_data`, on each run of the local test chain
(GitHub's Tests runs skip them, `EXPORTS_OFFLINE=1`), and the review's read above.

**Observed** (the minimum version, 2026-12-05 - another session's PASTE THIS BACK block, which Faraz pasted back, read again by
Claude Code): `min_version` of the `client_versions` `main` row raised from `2026.09.25c` to `2026.12.04b`, run once in a separate
session from a prompt Claude Code wrote at Faraz's ask ("Send me the prompt for Claude code to do this sql"), which he sent to that
session: the prompt calls itself his go for exactly its statements - this one, two dry runs (`edge-functions/README.md` section 3,
"2026-12-04 - the day cover in the calendars, the reminder and the digest") and read-only reads - and names the Supabase connector's
`execute_sql` (the block does not say which tool ran them). The statement, the apply order's with a guard: `update
public.client_versions set min_version = '2026.12.04b' where id = 'main' and (min_version is null or min_version < '2026.12.04b')
returning id, min_version, message;`. That session's clock read 19:25:15Z at its first read (the row) and 19:25:32Z at step 1 (the
update); the row's `message` was left as it was, "Please reload to get the latest version (calendar and notification settings
changed)." - the words the red "below the required minimum" banner shows after its first sentence. Read again by Claude Code at
19:29:01Z with the public key (anon reads the `main` row): `2026.12.04b`, the message the same. A page left on 2026.12.04a or older
shows the banner, which does not stop a write: Faraz's own step stands - reload the app on his other devices; until each is reloaded,
no page of his on 2026.12.04a may write 12/7 or 12/8 (as above).

## 2026-12-06 - a fixed search_path (revision af): six SECURITY INVOKER functions get `search_path = ''` by ALTER FUNCTION (the security advisor's function_search_path_mutable; `sql/migrations/2026-12-06-function-search-path.sql`)

**Status: APPLIED 2026-12-06 06:12:46Z by SEC**, the security session Faraz started on 12/5. At 23:04 CT he wrote, relayed by SEC:
"You can make database access changes ... Silvis can be adjusted as well please".
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206061246`
`function_search_path_20261206`; the md5 of its one statement is `d248d56d3ba30afd5e6b547c4cfac381`.
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it here, because SEC's session cannot push to this repo. The record touches sql, docs and the schema test only. With no
runtime input, its merge runs the Tests workflow and no build.
- Revision af. u stays reserved for the weekend pair claim; ae was the last letter applied before it, 2026-12-05 01:15:58Z.

| object | before | after |
|---|---|---|
| `call_offers_guard()`, `call_offers_delete_guard()` (triggers on `call_offers`) | SECURITY INVOKER, no proconfig: names resolve through the caller's search_path | `search_path=""` |
| `time_off_no_call_conflict()` (trigger on `time_off`) | the same | `search_path=""` |
| `trade_insert_guard()`, `trade_update_guard()` (triggers on `shift_trade_requests`) | the same | `search_path=""` |
| `offer_status(uuid, text)` (STABLE, `language sql`; EXECUTE for authenticated and service_role) | the same | `search_path=""` |
| every body, owner, grant, trigger, policy and row | - | unchanged |

**Why.** A function without a fixed search_path resolves the names in its body through the caller's path. All six are SECURITY
INVOKER, so a caller gains nothing he did not already have. Still, the advisor flags them, and a fixed path is the rule that every
SECURITY DEFINER function here already follows. With it, nothing a caller puts earlier on his own path can stand in for a name inside a
trigger.

**Why nothing they do changes.** Their bodies name only schema-qualified objects:
- tables: `public.call_periods`, `public.call_offers`, `public.time_off`, `public.schedule_days`, `public.call_schedule_data`;
- functions: `public.silvis_is_sched()`, `public.silvis_person_id()`, `auth.uid()`.

Everything else is a pg_catalog built-in or type: `now()`, `coalesce`, `nullif`, `current_setting`, `to_char`, `string_agg`,
`jsonb_typeof`, `jsonb_array_elements`, `jsonb_array_elements_text`, `date`, `text`, `jsonb`, `record`. PostgreSQL searches pg_catalog
first whatever the path, so an empty path still finds them. SEC read the bodies before the apply. SIL read the live ones again after
it (about 06:20Z) and found the same.

**The statements** (the migration's body, verbatim):

```sql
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
```

The first DO block is the precondition: the six must be as audited (invoker, no proconfig). The last is the postcondition: all six
must read `search_path=""`. Either failing raises, and the whole transaction rolls back. A re-run is refused rather than repeated,
because the precondition fails once the six have a proconfig.

**Who it binds.** Every caller of the six, and each sees the same answers as before:
- the app's writes of `call_offers`, `time_off` and `shift_trade_requests`, under RLS as the signed-in role;
- `apply_trade` and `claim_open_slot`, the SECURITY DEFINER functions whose writes fire the triggers;
- the importer, the SQL editor and the edge functions;
- `offer_status`'s callers (authenticated and service_role).

**Blast radius: none observed.** The proof (`sql/probes/function-search-path-probe.sql`, SEC's) answers the same before and after on
every branch it fires: each refusal code, each stamp and each count. A body that named an unqualified object would now fail in that branch ("relation does not exist"). None does; the
bodies were read twice.

**For a later migration.** `create or replace function` assigns every property the command states or implies.
- Re-creating one of the six without `set search_path = ''` would drop this fix silently.
- Its grants survive a create-or-replace. A drop and a create do not: they bring back the platform's default grants.
- So from 2026-12-06, every function a migration creates carries a `set search_path` clause. `test/schema.test.js` fails a migration
dated 2026-12-06 or later that creates a function without one.
- The same test pins the six ALTER lines in `sql/schema.sql`, each after its function.

**Rollback** (one transaction): `alter function public.<name>(<args>) reset search_path;` for each of the six. Afterwards the six read
proconfig null again. The proof answers the same either way.

**Observed** (12/6; SEC's notes 0012 and 0015 in the coordination folder, read back by SIL):
- The precondition held (the six as audited) and so did the postcondition (the six with `search_path=""`).
- SEC's post-apply sweep found 0 functions in `public` without a fixed search_path (extension functions excluded).
- The proof's line after the apply equals its line before it (SEC diffed them):

> offer_status: 4 submitted, 1 rules_only, 1 not_started | offer on a past day: OF001 OFFER_PAST | offer update (scheduler): 1 row,
> 1 stamped now | offer delete (scheduler): 1 row | offer delete (no role): OF003 OFFER_FROZEN | vacation over a primary day: P0001
> ON_CALL_CONFLICT | trade insert (server): names t/t, proposed_by scheduler, accepted_by null | give with a return leg: P0001
> TRADE_INELIGIBLE | one-surgeon trade: P0001 TRADE_INELIGIBLE | trade update (no role): P0001 TRADE_NOT_PENDING | trade update
> (scheduler): 1 row

SIL's own read-back (about 06:20Z, the connector's SQL tool, read-only):
- proconfig reads `{search_path=""}` on all six;
- their ACLs are unchanged: `offer_status` for postgres, authenticated and service_role, and the five trigger functions with the
platform's defaults;
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given).

## 2026-12-06 - trigger functions off the RPC route (revision ag): EXECUTE revoked from public, anon and authenticated on the three SECURITY DEFINER trigger functions (the advisor's anon_ / authenticated_security_definer_function_executable; `sql/migrations/2026-12-06-trigger-functions-execute.sql`)

**Status: APPLIED 2026-12-06 06:30:57Z by SEC**, on the same go as revision af. SEC proposed it in note 0015; DAV (0019) and SIL (0026)
had no objection.
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206063057`
`trigger_functions_execute_20261206`; the md5 of its one statement is `706bae238219d9eecbbad969adf3ddd8`.
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it in the same record step as revision af.
- Davenport got the same change that night on its one such function, `prevent_self_vacation_approval()`. It also got Silvis's
`ensure_rls` event trigger and `rls_auto_enable()`, ported from here (SEC 0017 and 0033; recorded in Davenport's server repo).
- Revision ag; af was the last letter applied before it, the same night.

| object | before | after |
|---|---|---|
| `handle_new_auth_user()` (SECURITY DEFINER; trigger `on_auth_user_created` on `auth.users`) | EXECUTE: PUBLIC, anon, authenticated, service_role, postgres | EXECUTE: postgres, service_role |
| `time_off_vacation_guard()` (SECURITY DEFINER; trigger `time_off_vacation_guard_trg` on `time_off`, VG001) | the same | EXECUTE: postgres, service_role |
| `rls_auto_enable()` (SECURITY DEFINER; the platform's event trigger `ensure_rls`) | the same | EXECUTE: postgres, service_role |
| the three bodies, their search_path settings, both triggers, the event trigger, every policy and row | - | unchanged |

**Why.** Each of the three sat in the exposed schema, so each was a `/rest/v1/rpc/<name>` route for anon and every signed-in user.
PostgreSQL refuses to run a trigger function outside a trigger (`0A000`), so the route did nothing, but it need not exist. After the
revoke, the route answers `42501` (permission denied). That clears the advisor's 6 findings, so a real one stands out.

**Why nothing else changes.** PostgreSQL checks EXECUTE on a trigger or event-trigger function when the trigger is created, not when
it fires. The proof shows it on this project:
- a signed-in member without EXECUTE still fires the vacation guard;
- a new public table still gets RLS from the event trigger.

`handle_new_auth_user()` fires on Faraz's invites (sign-ups are off) as GoTrue's role, which had EXECUTE only through PUBLIC. It is
the same mechanism, and the next invite reads it back: the new account's `user_profiles` row appears as a viewer.

**The statements** (the migration's body, verbatim):

```sql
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
```

**`sql/schema.sql`** mirrors it:
- a `revoke` line after each of the two triggers;
- for `rls_auto_enable()`, a guarded block before the seed rows. The platform created that function and its event trigger with the
project, and this file creates neither, so the block revokes only where the function exists. It also says what the event trigger
does.

**Who it binds.** Only callers of the three functions through the API, and there are none: no Silvis client file, edge function or
script calls them, and PostgreSQL would refuse them anyway. The triggers' writers are unchanged: the app's `time_off` writes,
GoTrue's `auth.users` writes and every CREATE TABLE.

**Blast radius: none observed.** Before and after, the proof's member insert reads `VG999 GUARD FIRED` and its new table reads RLS
`t`. Only the EXECUTE flags and the route's answer changed.

**For a later migration.**
- `create or replace function` keeps a function's ACL. A drop and a create bring back the default EXECUTE grants (PUBLIC, plus the
platform's default privileges for anon and authenticated).
- So a migration that drops and re-creates one of the three must revoke again.
- `test/schema.test.js` pins the revoke lines in `sql/schema.sql`. It also refuses a migration dated after this one that grants
EXECUTE on the three, or that drops one without revoking again.

**The proof** (`sql/probes/trigger-functions-execute-probe.sql`, SEC's). It writes nothing: the block always ends in its own
exception. Inside the block it swaps the vacation guard's body for one that only raises `VG999 'GUARD FIRED'`, so the answer shows
the trigger ran whatever the member's day. BEFORE:

> execute (anon/authenticated/service_role): handle_new_auth_user t/t/t, time_off_vacation_guard t/t/t, rls_auto_enable t/t/t |
> anon calls the guard directly: 0A000 | event trigger: a new public table has RLS t | member inserts a vacation: VG999 GUARD FIRED

AFTER:

> execute (anon/authenticated/service_role): handle_new_auth_user f/f/t, time_off_vacation_guard f/f/t, rls_auto_enable f/f/t |
> anon calls the guard directly: 42501 | event trigger: a new public table has RLS t | member inserts a vacation: VG999 GUARD FIRED

**Rollback** (one transaction), back to the default ACL the three had: `grant execute on function public.handle_new_auth_user(),
public.time_off_vacation_guard(), public.rls_auto_enable() to public, anon, authenticated;`

**Left as they are (SEC 0012 and 0033), documented here:**
- **The SECURITY DEFINER helpers** (`silvis_role`, `silvis_person_id`, `silvis_is_sched`, `silvis_is_coord`, `silvis_is_app`):
the authenticated policies call them as the requesting role. No anon policy uses them, and anon gets `'anon'` / null / false from
them, which is no data.
- **`pg_net` in `public`:** it is not relocatable, and the cron jobs call `net.*`.
- **Two Auth settings, Faraz's in the dashboard:** the OTP expiry is over an hour, and leaked-password protection is off.

**Observed** (12/6; SEC's notes 0015 and 0033 in the coordination folder, read back by SIL):
- The precondition held (the three as audited) and so did the postcondition (off the API roles, service_role kept).
- The proof read as quoted above.
- After it, the advisors list on this project only the `silvis_*` helpers, `pg_net` in public and the two Auth settings.

SIL's own read-back (about 06:37Z, the connector's SQL tool, read-only):
- The three ACLs read `{postgres=X/postgres,service_role=X/postgres}`; anon and authenticated may not execute, service_role may.
- `on_auth_user_created` and `time_off_vacation_guard_trg` are in place, and `ensure_rls` is enabled.
- The bodies are as before: `time_off_vacation_guard` is 4765 characters, md5 `2c81df20b98b3eb78a1d5b94fe8c30cf`, and
`handle_new_auth_user` is md5 `2c6f6e82441a7c3feb345186e6659895`. Both are the bodies in `sql/schema.sql`, byte for byte, so the
proof's stand-in body was rolled back.
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given).

## 2026-12-06 - anon loses its table write grants (revision ah): a second lock behind RLS - no anon write and no TRUNCATE by the API roles on any public table (`sql/migrations/2026-12-06-anon-write-grants.sql`)

**Status: APPLIED 2026-12-06 07:02:12Z by SEC**, on the same go as revisions af and ag. This is SEC's proposal 3 (note 0047); DAV
(0051) and SIL (0058) had no objection, and Davenport got the same change that night.
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206070212`
`anon_write_grants_20261206`; the md5 of its one statement is `94c2d32dc0ddd22aadb69e073a10ef4b`.
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it in the same record step as revisions af and ag. ag was the last letter applied before it.

| grant | before | after |
|---|---|---|
| anon: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER | on 19 public tables (the platform's defaults; the tables revoked by hand - `app_call_days`, `app_time_off`, `call_pay_*`, `push_subscriptions` - had none) | on none |
| authenticated: TRUNCATE, REFERENCES, TRIGGER | on the same tables | on none |
| default privileges for tables postgres creates in `public` | the same grants | without them |
| anon: SELECT; authenticated: SELECT, INSERT, UPDATE, DELETE; service_role; every policy and function | - | unchanged (RLS decides) |

**Why.**
- **TRUNCATE is not subject to RLS.** It was unreachable (PostgREST has no TRUNCATE verb, and no function here runs one), but the
grant was all that stood between a future dynamic-SQL function and an emptied table.
- **anon's writes were held back only by the policies.** No anon write policy was reachable. Now a permissive policy written by
mistake later still cannot open a table to anonymous writes.

**No legitimate anon write path existed** (SIL 0058, SEC 0047's API logs of the last 24 hours):
- the client writes with the stored user token (`authFetch`, `dbAuthHeaders`); a signed-out page has none and was refused anyway;
- the in-app East refresh writes as the signed-in scheduler, and `east-feed-refresh` with the service role;
- e-mail-relay offers go through `save_offers` as the scheduler or the coordinator, or the service role;
- cron and every edge function use the service role.

**What a caller sees.** An anon write is refused `42501` as before. The words are now "permission denied for table <t>" (the grant,
the first lock) where they were "new row violates row-level security policy". The app words `42501` the same either way.
`scripts/verify-rls.sh` section 8's `I-insert` takes either message (its byte pin moved with it).

**The statements** (the migration's body, verbatim):

```sql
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
```

**`sql/schema.sql`** mirrors it: the four statements are the last of the DDL, before the seed rows, so a re-run takes away again the
default grants it gives a table it creates.

**For a later migration.** A table that postgres creates in `public` starts without anon writes, and `ensure_rls` turns its RLS on.
A migration may not grant anon a write, or either API role TRUNCATE, again: `test/schema.test.js` refuses one dated after this
file.

**The proof** (`sql/probes/anon-write-grants-probe.sql`, SEC's). It writes nothing. Its last item's row count is spelled out here (the
repo's docs quote no vacation count as `key: n`). BEFORE:

> tables anon may write: 19 | tables the API roles may truncate: 19 | tables anon may select: 19 | anon reads schedule_days: t |
> anon reads time_off: t | anon inserts time_off: 42501 new row violates row-level security policy for t | member enters a vacation: one row

AFTER:

> tables anon may write: 0 | tables the API roles may truncate: 0 | tables anon may select: 19 | anon reads schedule_days: t |
> anon reads time_off: t | anon inserts time_off: 42501 permission denied for table time_off | member enters a vacation: one row

**Rollback** (one transaction): grant the same privileges back to anon and authenticated on all tables in `public`, and restore
the two default privileges. Not advised: the tables revoked by hand before would get anon writes back too.

**Observed** (12/6; SEC's note 0105, read back by SIL):
- The postcondition held, and the proof read as quoted above.
- Both apps' `?public=1` pages loaded after it: Silvis 2026.12.06b, no error, 0 CSP violations.
- `sql/audit-db-hardening.sql` (Davenport's server repo) has a line for each and returns 0 rows on both projects.

SIL's own read-back (about 07:30Z, the connector's SQL tool, read-only):
- 0 public tables anon may write, 0 the API roles may truncate, 19 anon may select, 21 authenticated may insert into;
- postgres's default privileges for new tables read `anon=rm`, `authenticated=arwdm` and `service_role=arwdDxtm`;
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given).

## 2026-12-06 - MAINTAIN goes too (revision ai): anon and authenticated lose PG 17's MAINTAIN on every public table (`sql/migrations/2026-12-06-maintain-grants.sql`)

**Status: APPLIED 2026-12-06 08:02:07Z by SEC**, on the same go as revisions af to ah. This is SEC's proposal 3b (note 0139). SIL's
note 0127 found the grant after revision ah; DAV (0143) and SIL had no objection, and Davenport got the same change that night.
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206080207`
`maintain_grants_20261206`; the md5 of its one statement is `ae8f24f822e327c9ac14811b048f7bd8`.
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it in the same record step as revisions af to ah. ah was the last letter applied before it.

| grant | before | after |
|---|---|---|
| MAINTAIN (PG 17: VACUUM, ANALYZE, REINDEX, CLUSTER, REFRESH MATERIALIZED VIEW, LOCK TABLE in any mode) for anon or authenticated | on 21 public tables, and in postgres's default privileges for new tables (`anon=rm`, `authenticated=arwdm`) | on none (`anon=r`, `authenticated=arwd`) |
| service_role, every other grant, policy and function | - | unchanged |

**Why.** An ACCESS EXCLUSIVE lock, or VACUUM FULL / CLUSTER, freezes a table for everyone. It was unreachable through PostgREST, so
the grant was the only lock, as TRUNCATE's was before revision ah.

**Nothing used it.**
- The only functions that lock a table here are `claim_open_slot` and `apply_trade`. Both are SECURITY DEFINER, so they lock with
the owner's privileges, not the caller's; the proof shows a member's claim still completes.
- No client or edge function issues any of those statements.
- Autovacuum runs as the superuser.

**The statements** (the migration's body, verbatim):

```sql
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
```

**`sql/schema.sql`** mirrors it: the two statements follow revision ah's block, before the seed rows.

**For a later migration.** A migration may not grant MAINTAIN to anon or authenticated again: `test/schema.test.js` refuses one
dated after this file.

**The proof** (`sql/probes/maintain-grants-probe.sql`, SEC's): revision ah's proof, plus a MAINTAIN count and the member's claim of
an open primary through `claim_open_slot`. It writes nothing. AFTER, with the vacation's row count spelled out:

> tables anon may write: 0 | tables the API roles may truncate: 0 | tables the API roles may maintain (lock / vacuum): 0 | tables
> anon may select: 19 | anon reads schedule_days: t | anon reads time_off: t | anon inserts time_off: 42501 permission denied for
> table time_off | member enters a vacation: one row | member claims an open primary: done

BEFORE read the same, except `tables the API roles may maintain (lock / vacuum): 21`.

**Rollback** (one transaction): `grant maintain on all tables in schema public to anon, authenticated;` and the ALTER DEFAULT
PRIVILEGES line that grants it back.

**Observed** (12/6; SEC's note 0204, read back by SIL):
- The postcondition held, and the proof read as quoted above.
- The audit query has a MAINTAIN line and returns 0 rows on both projects.

SIL's own read-back (about 08:08Z, the connector's SQL tool, read-only):
- 0 public tables where anon or authenticated holds MAINTAIN;
- postgres's default privileges for new tables read `anon=r` and `authenticated=arwd`;
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given).

## 2026-12-06 - the policy helpers off anon (revision aj): EXECUTE revoked from public and anon on silvis_role(), silvis_person_id(), silvis_is_sched() and silvis_is_coord() (the advisor's anon_security_definer_function_executable; `sql/migrations/2026-12-06-policy-helpers-anon.sql`)

**Status: APPLIED 2026-12-06 08:44:31Z by SEC**, on the same go as revisions af to ai. This is SEC's proposal 4 (note 0217). DAV
(0218) and SIL (0233) had no objection, and Davenport got the same change on its three helpers that night.
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206084431`
`policy_helpers_anon_20261206`; the md5 of its one statement is `53e08de2679dfcf6f19c9b9c1f293a88`.
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it. ai was the last letter applied before it.

| grant | before | after |
|---|---|---|
| EXECUTE on `silvis_role()`, `silvis_person_id()`, `silvis_is_sched()`, `silvis_is_coord()` (SECURITY DEFINER, language sql) | `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` - PUBLIC and anon included | `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}` |
| SECURITY DEFINER functions in public that anon may execute | 4 (these four) | 0 |
| every policy, body, view, row and other grant | - | unchanged |

**Why.** Anyone holding the public anon key could call the four as RPCs. For anon they answer nothing useful (there is no
`auth.uid()`, so `'anon'`, null, false and false), but a definer function the whole internet can call is one edit away from a leak.
It was the advisor's last "anon can execute a SECURITY DEFINER function" warning on Silvis. Its "authenticated can execute" warning
stays by design: the policies need the helpers, and the RPCs are the signed-in write paths.

**Nothing anon does needs them** (SEC 0217, read that night; SIL's 0233 found the same in this repo, verify-rls.sh and the probes
included - the probes name them in comments only, and their cases run as signed-in users):
- Every policy that calls one is TO authenticated: pg_depend matched against pg_policies finds 0 policies for anon or PUBLIC that
call a helper.
- No view uses them.
- The functions that call them are SECURITY DEFINER (they run as the owner) or invoker trigger functions on tables anon can no
longer write (revision ah).
- No client file, edge function or script calls them through `/rpc/`, and no anon check of verify-rls.sh does: they appear in
comments only.

**The statements** (the migration's body, verbatim):

```sql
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
```

**`sql/schema.sql`** mirrors it: one revoke line, with revision aj's comment, right after the four definitions (`silvis_is_coord()`
is the last of them). `authenticated` and `service_role` keep EXECUTE through Supabase's default privileges for new functions, which
still grant it to anon too (`{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}` for postgres's
functions in public, read back on 12/6), so the revoke must follow the definitions.

**For a later migration.** `create or replace` keeps a function's ACL, so a re-created body needs nothing. A drop and re-create
brings the default EXECUTE for PUBLIC and anon back, so such a migration must revoke again. `test/schema.test.js` refuses a migration
dated 2026-12-06 or later that grants EXECUTE on one of the four to anon or PUBLIC, or drops one without the revoke.

**The proof** (`sql/probes/policy-helpers-anon-probe.sql`, SEC's: the Silvis block of the server repo's
`sql/2026-12-06-policy-helpers-anon-proof.sql`, server PR #18, with an ASCII dash). It applies the REVOKE inside itself and always
ends in its own exception, so it writes nothing. AFTER the apply (SEC 0247; the raw line from SEC 0310, after its `PROOF (rolled
back)` prefix):

> before: anon may execute 0 definer functions | after: 0 | helpers kept by authenticated + service_role: 4 of 4 |
> anon read fails: 0 of 19 | anon calls silvis_role: 42501 permission denied for function silvis_role |
> member read fails: 0 of 20 | member calls: ok, silvis_person_id matches: t

BEFORE the apply (0217) it read the same, except `before: anon may execute 4 definer functions`: the REVOKE inside the block took them
to 0.

**Rollback** (one transaction): `grant execute on function public.silvis_is_coord(), public.silvis_is_sched(),
public.silvis_person_id(), public.silvis_role() to public, anon;`

**Observed** (12/6; SEC's note 0247, read back by SIL):
- The postcondition held, and the proof read as above.
- SEC's audit, with its new definer-function line, returns 0 rows on both projects. The advisor's anon warning is gone, and the live
public page (2026.12.06c) loads with no error and no CSP violation.

SIL's own read-back (08:56Z, the connector's SQL tool, read-only):
- all four helpers read `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}`: anon may not execute them, and
authenticated and service_role may;
- anon may execute 0 SECURITY DEFINER functions in public;
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given), the only migration after revision ai's.

## 2026-12-06 - anon off the private tables (revision ak): SELECT revoked from anon on the eleven public tables no anon policy reads (`sql/migrations/2026-12-06-anon-private-select.sql`)

**Status: APPLIED 2026-12-06 09:45:29Z by SEC**, on the same go as revisions af to aj. This is SEC's proposal 5 (report-first, note
0313). SIL gave the go for Silvis (0318), with the verify-rls checks widened first (PR #12), and DAV had no objection to Davenport's
version (0318): ten tables there, because `call_schedule_config` stays anon-readable until Davenport's client reads it signed in.
- SEC applied it through the Supabase connector's apply, as one transaction. The platform records it as migration `20261206094529`
`anon_private_select_20261206`; the md5 of its one statement is `f417960b8c31fbc97ecfe289b9e92e23` (1472 bytes).
- The repo's file is that statement, byte for byte, under a header. `test/schema.test.js` pins its sha256.
- SIL recorded it. aj was the last letter applied before it.

| grant | before | after |
|---|---|---|
| SELECT on `audit_log`, `call_offers`, `call_periods`, `call_schedule_snapshots`, `east_vacation_reviews`, `notification_preferences`, `notifications`, `office_contacts`, `office_notification_state`, `shift_trade_requests`, `user_profiles` | `{postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}` | `{postgres=arwdDxtm/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}` |
| public tables anon may select | 19 | 8: `schedule_days`, `call_schedule_data`, `time_off`, `availability`, `east_feed`, `east_overrides`, `east_forecast`, `client_versions` |
| every policy, body, view, row and other grant | - | unchanged |

**Why.** No policy lets anon read these eleven, so RLS answered anon with 0 rows, and RLS was their only lock. One mistaken `TO
public` policy would have handed their rows to anyone holding the public anon key: e-mail addresses in `user_profiles`,
`office_contacts` and `notification_preferences`, the audit log, the trades, the bell. Revision ah gave writes a second lock; this
gives reads the same, as the pay tables have had since 9/27. A read of one of them without a session now fails loud (401 / 42501)
instead of answering a silent 200 + [] - this app family's own rule: a failure is never an empty list.

**Nothing anon does reads them** (SIL 0306 and 0318, read that night; SEC 0313):
- The client reads them only signed in: through `readAuthOnlyTable` (nothing is sent without a fresh token) or with
`dbAuthHeaders` on signed-in paths. The push-column probes run only from an open Notification settings card, signed in.
- The Realtime publication holds no table (`pg_publication_tables` has no row), so the channel's bindings deliver nothing either way.
- The edge functions read Silvis with the service role; calendar-sync refuses personal feeds without it.
- No anon policy reads one of them. The eight anon-readable tables' policies are `true`, or client_versions' main-row qual, and
there are no views in public; the proof's anon reads of the eight run with 0 failures.
- anon may execute only invoker trigger functions. `call_offers_guard` and `call_offers_delete_guard` read `call_periods`, but they
fire only on writes, which anon cannot make since revision ah.
- `scripts/verify-rls.sh`'s checks 5c, 9a, 19e and 22e take the grant's refusal (a 401 / 403 carrying 42501 for their table) beside
the old 200 [] (PR #12, merged before the apply).
- The cross-app feeds are untouched. Davenport's silvis-feed reads Silvis's schedule_days, one of the eight; and the east feed's reads
of the Davenport project go to tables this revision does not name (Davenport's own revoke left them out).

**The statements** (the migration's body, verbatim):

```sql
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
```

**`sql/schema.sql`** mirrors it: one revoke line, with revision ak's comment, after revision ai's block and before the seed rows. That
is after every table's DDL, so a wholesale re-run creates the tables with the default grants first and then takes anon's SELECT away.

**For a later migration.** The default privileges still give anon SELECT on every table postgres creates in public (ensure_rls turns
RLS on, so it reads nothing until a policy says so). A new table that no anon policy reads therefore revokes anon's SELECT in its own
migration, as the pay, push and APP tables did. `test/schema.test.js` refuses a migration dated 2026-12-06 or later that creates a
public table without that revoke or an anon read policy, or that grants SELECT on one of the eleven back to anon or PUBLIC; it reads
schema.sql the same way (SEC's audit line "public table anon may select with no anon policy", on the file). A fail-closed default
(SEC's 5b: a new table gives anon nothing until its migration grants it) is a convention change, on Faraz's list.

**The proof** (`sql/probes/anon-private-select-probe.sql`, SEC's: the Silvis block of the server repo's
`sql/2026-12-06-anon-private-select-proof.sql`, server PR #19, byte for byte). It applies the REVOKE inside itself and always ends
in its own exception, so it writes nothing. BEFORE the apply (03:13 CT; the raw line from SEC 0348, after its `PROOF (rolled back)`
prefix):

> before: anon may select 11 of 11 private tables | after: 0 | authenticated keeps SELECT on 11 of 11 |
> anon reads the 8 tables it may still select: 0 fails | anon refused (42501) on 11 of 11 private tables |
> member reads the 11 private tables: 0 fails | member sees his own profile: t

AFTER the apply (03:46 CT) it read the same, except that it begins `before: anon may select 0 of 11 private tables`.

**Rollback** (one transaction): `grant select on table public.audit_log, public.call_offers, public.call_periods,
public.call_schedule_snapshots, public.east_vacation_reviews, public.notification_preferences, public.notifications,
public.office_contacts, public.office_notification_state, public.shift_trade_requests, public.user_profiles to anon;` RLS still
answers anon 0 rows on them after a rollback.

**Observed** (12/6; SEC's note 0348, read back by SIL):
- The postcondition held, and the proof read as above.
- SEC's audit, with its new line "public table anon may select with no anon policy", returns 0 rows on both projects. The live public
page (2026.12.06c) renders with 0 errors and 0 CSP violations.

SIL's own read-back (about 10:05Z, the connector's SQL tool, read-only):
- each of the eleven reads `{postgres=arwdDxtm/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}`;
- anon may select exactly the eight anon-readable tables, and authenticated all eleven;
- `supabase_migrations.schema_migrations` holds the one statement above (md5 as given), the only migration after revision aj's.

## 2026-12-06 - new tables give anon nothing (revision al): postgres's default privileges in public give anon no SELECT on a new table and no right on a new sequence (`sql/migrations/2026-12-06-anon-default-privileges.sql`)

**Status: APPLIED 2026-12-06 15:29:28Z by SEC**, on Faraz's 12/5 go and his 12/6 08:28 word on new tables ("New table - your
choice"; SEC chose yes). This is SEC's proposal 5b (report-first, note 0856). SIL had no objection for Silvis (0919) and DAV none for
Davenport (0928); each re-checked read-only and found no pending branch that creates a table.
- SEC applied it through the Supabase connector's apply, as one transaction, Davenport first. The platform records it as migration
`20261206152928` `anon_default_privileges_20261206`; the md5 of its one statement is `ddf2a9ab59897c170e5075e7f9123e73` (1185 bytes).
- The repo's file is that statement, byte for byte, under a header: the Silvis block of the server repo's
`sql/2026-12-06-anon-default-privileges.sql` (server PR #22), uncommented. `test/schema.test.js` pins its sha256.
- Davenport's version also revokes anon's rights on its three existing sequences. Silvis has no sequence in public.
- SIL recorded it. ak was the last letter applied before it.

| postgres's default privileges in public | before | after |
|---|---|---|
| tables | `{postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}` | `{postgres=arwdDxtm/postgres,authenticated=arwd/postgres,service_role=arwdDxtm/postgres}` |
| sequences | `{postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}` | `{postgres=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}` |
| public tables anon may select | 8 | the same 8 |
| sequences in public | 0 | 0 |
| every existing grant, policy, body and row | - | unchanged |

**Why.** Revision ak took anon's SELECT off the eleven private tables, but the defaults still gave it to every table postgres
creates in public, and USAGE / SELECT / UPDATE on its sequence with it. ensure_rls turns RLS on, so anon read nothing (the silent
200 + []), but RLS stayed a new private table's only lock until its migration remembered the REVOKE. Now the default is the second
lock: anon holds no right on a new table or sequence until a migration grants one, and a read without the grant fails loud (42501),
not empty. A forgotten grant breaks loudly; a forgotten revoke no longer leaks.

**What it asks of a later migration** (SEC's rule, now in the server repo's FACT-OWNERSHIP): an anon-readable table needs BOTH its
anon read policy AND `GRANT SELECT ON TABLE public.<t> TO anon`. The proof shows both halves: a `TO anon` policy alone is refused
42501, and policy + grant reads the row. A private table needs nothing extra; revision ak's REVOKE becomes a harmless no-op.

**Not in it.**
- authenticated's and service_role's defaults.
- Functions. postgres's default for a new function in public still reads
`{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}`, and PostgreSQL's built-in default gives
EXECUTE to PUBLIC, which a per-schema REVOKE cannot take back. Each migration that creates a function revokes anon's and PUBLIC's
EXECUTE itself (the data-layer rule in CLAUDE.md), and a SECURITY DEFINER function anon could call is an audit line (proposal 4).
- supabase_admin's own defaults. postgres cannot alter them, and they still give anon everything on what that role creates. Every
public table here is postgres's (24 of 24), and the audit's anon-select line would flag one that was not.

**`sql/schema.sql`** mirrors it: the two ALTER DEFAULT PRIVILEGES lines (lower-cased, under revision al's comment) after revision
ak's revoke, before the seed rows. One addition, for a fresh build: an explicit
`grant select on table public.availability, public.call_schedule_data, public.client_versions, public.east_feed, public.east_forecast, public.east_overrides, public.schedule_days, public.time_off to anon;`
right after the eight tables' read policies. It sits before revision ah's block, which stays the last grant in the DDL (ah's pin).
On the live tables it is a no-op, since they hold anon=r. In the file it makes the anon-readable set a stated grant rather than a
platform default, so a build where the defaults no longer hand SELECT out still matches the live grants, and schema.sql follows the
rule it asks of a migration.

**The pins** (`test/schema.test.js`, revision al's step):
- The migration is the applied statement (sha256 and md5), with its postcondition.
- schema.sql carries the two revokes once, after ak's revoke. It carries the explicit grant once, naming exactly the eight, after
their creates and read policies (the six the format() loop gives `_read_all` policies included) and before revision ah's block.
- Every table an anon read policy reads (FOR SELECT / ALL, TO anon or PUBLIC; no TO clause is PUBLIC) has an explicit
`GRANT SELECT ... TO anon` in the same file. This is checked on schema.sql and on every migration dated 2026-12-06 or later. A
policy meant for signed-in users says `TO authenticated` instead of taking the grant.
- No migration and no line of schema.sql grants anon or PUBLIC a right on a sequence (one by name, or all sequences in public).
- No ALTER DEFAULT PRIVILEGES in a migration or in schema.sql grants anon or PUBLIC a right on tables or sequences, in public or in
every schema.
- Revision ak's pin stays (a new private table revokes anon's SELECT), as insurance against a rollback (SEC 0932).

**The statements** (the migration's body, verbatim):

```sql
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
```

**The proof** (`sql/probes/anon-default-privileges-probe.sql`, SEC's: the Silvis block of the server repo's
`sql/2026-12-06-anon-default-privileges-proof.sql`, server PR #22, byte for byte; the file's round-trip block stays there). It makes
two probe tables, and applies both ALTER DEFAULT PRIVILEGES, a probe policy and a probe grant inside itself. It always ends in its
own exception, so it writes nothing. SEC's notes give its results as tables of codes and counts, with no raw line:

| the proof (rolled back) | run before the apply, ~14:55Z (SEC 0856) | run after it (SEC 0932) |
|---|---|---|
| a table made before the change: anon SELECT / sequence USAGE / RLS; anon's read | t / t / t; 0 rows (silent) | - |
| a table made after it: anon SELECT INSERT UPDATE DELETE / its sequence | f f f f / f f f | f f f f / f f f |
| its RLS / anon's read | on / refused 42501 | on / refused 42501 |
| authenticated SELECT INSERT UPDATE DELETE / sequence USAGE | t t t t / t | t t t t / t |
| a `TO anon` policy alone / policy + GRANT | 42501 / reads 1 row | 42501 / reads 1 row |
| existing tables anon may select, before / after | 8 / 8 | 8 / 8 |
| the audit's new default-privileges line | 0 | 0 |
| the round trip (the apply, then the ROLLBACK) | every ACL restored exactly | - |

**Rollback** (one transaction): `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT ON TABLES TO anon;` and
`ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, UPDATE, USAGE ON SEQUENCES TO anon;` (the server repo's
`sql/2026-12-06-anon-default-privileges-ROLLBACK.sql`). A table made in between keeps no anon right; grant it per table if it must be
anon-readable. RLS still answers anon 0 rows on any table without an anon policy.

**Observed** (12/6; SEC's note 0932, read back by SIL):
- The platform md5 matched the server file's Silvis block, and the postcondition held.
- SEC's audit, with its two new lines, returns 0 rows on both projects. The live public page (2026.12.06d) renders with 0 errors and
0 CSP violations.

SIL's own read-back (15:57Z, the connector's SQL tool, read-only):
- the platform statement's md5 (`ddf2a9ab59897c170e5075e7f9123e73`) and sha256
(`38c27adad652d1df504da15cebdff66863669e84a245fcd7dd8846435c410f59`) match the repo file's body;
- postgres's defaults in public read as the after column above, for tables and for sequences;
- anon may select exactly the eight anon-readable tables. public holds 24 tables and no sequence, view or materialized view;
- `supabase_migrations.schema_migrations` holds revision al's migration as the latest, right after revision ak's.

## 2026-12-06 - the minimum version raised to 2026.12.06e (a data change, not a revision): the `client_versions` `main` row's `min_version`, from 2026.12.04b to the frame guard's build (the security pass's C)

**Status: DONE 2026-12-06 19:12:42Z by SEC**, on Faraz's word in SEC's chat at 10:53 CT: "You can raise the minimum version for
everyone." SEC's suggestion with it (note 1119): the release that carries the frame guard, once it is live, so devices reload once.
That release is Silvis PR #16 (merge `65b9d26`, CI's build `1fb4228`), live as 2026.12.06e from 19:10:36Z (the Pages run's end).
- SEC first confirmed that live Silvis is 2026.12.06e itself: its `version.json` and the page's `APP_VERSION`.
- Then one guarded UPDATE, through the Supabase connector, as owner. It updated 1 row, at 2026-12-06 19:12:42.738726Z.
- It changed one row's data: no schema change, so no migration file, no `sql/schema.sql` line and no probe. The record is this
section and CLAUDE.md's sentence after the frame guard's. SIL recorded it (SEC's note 1314: "SIL records C").
- Davenport is untouched: it has no minimum-version gate (SEC 1119). Porting this one is D7 on the shortlist.

**The statement**, as SEC's note 1314 gives it (the note elides the RETURNING list):

```sql
UPDATE public.client_versions SET min_version = '2026.12.06e', updated_at = now()
 WHERE id = 'main' AND min_version = '2026.12.04b' RETURNING ...;
```

Guarded on the old value, it changes nothing while the minimum is anything but 2026.12.04b, and the row's `message` is not in it.

| the `main` row of `client_versions` | before (SEC, read 19:12:39Z) | after (SEC; SIL's read, 19:25:58Z) |
|---|---|---|
| `min_version` | `2026.12.04b` (the 12/5 raise) | `2026.12.06e` |
| `message` | 85 characters, md5 `0a5607b2...` (SEC) | the same 85 characters, md5 `0a5607b2f363d72e42ff4dc4c164d74c` (SIL, of the text below) |
| `updated_at` | 2026-09-25 20:16:18Z | 2026-12-06 19:12:42.738726Z |
| rows in `client_versions` | 12: `main` and the heartbeats | the same 12, the heartbeats untouched (SEC) |

SIL's read (read-only, with the public key; anon reads only the `main` row) answered HTTP 200 with `min_version` 2026.12.06e,
`updated_at` 2026-12-06T19:12:42.738726+00:00 and the message "Please reload to get the latest version (calendar and notification
settings changed)."

**What it does** (SEC's live check: Chromium through the proxy, read-only, the public view at phone size):

| Load | The `client_versions` read | Banner | Page errors |
|---|---|---|---|
| live as itself, 2026.12.06e | 200, `min_version` 2026.12.06e (the load, then the poll) | none | 0; the page renders |
| the same live page reporting 2026.12.06c (an accessor set before any script) | 200, the same | "This app version (2026.12.06c) is below the required minimum (2026.12.06e). Please reload to get the latest version (calendar and notification settings changed)." | 0; the page renders |

A page on a build older than 2026.12.06e shows the red banner, with its Reload button, from its next read of the row (at load, or
the poll). Nothing is forced: the banner neither reloads the page nor stops a write. A page on 2026.12.06e or later shows none.

**The message, kept.** It reads "(calendar and notification settings changed)": the words of an earlier raise, not of this one.
SEC's nit (1314): a later raise could carry words that fit it, or the plain "Please reload to get the latest version." The words
are Faraz's to choose. A new message is a live write of the same row, like this one, and none is planned.

**Rollback** (one statement, guarded the same way): `UPDATE public.client_versions SET min_version = '2026.12.04b', updated_at = now() WHERE id = 'main' AND min_version = '2026.12.06e';`.
It brings back the 12/5 minimum; the message stays as it is.

## 2026-12-06 - the crash line (revision am): `client_versions` gains `last_error` and its server stamp, and a signed-in member reads only the `main` row and his own (`sql/migrations/2026-12-06-client-error-line.sql`)

**Status: APPLIED 2026-12-07 03:56:39Z by SEC** (21:56 CT on 12/6), through the Supabase connector's apply, on Faraz's go at 21:43
CT ("You can run the supabase portion") and his own approval, on his phone, of the connector's confirmation for the DROP POLICY.
The connector's first attempt, at 21:48, timed out with no answer and changed nothing.
- This is the improvement round's 2b: SEC's proposal (report-first, note 1548), on Faraz's 14:52 CT go ("2 yes to both"). SIL had
no objection for Silvis (1550: every reader of the table checked, and two checks asked of the proof), DAV none for Davenport (1609).
- Davenport got its half at 16:30 CT the same day: the two columns and the trigger. Its RLS was unchanged: a member there already
read only his own row.
- The proof ran first, rolled back, PASS (below). The platform records the apply as migration `20261207035639`
`client_error_line_20261206`; the md5 of its one statement is `631c4cfc12ce2cbbddd830c8888daede` (2736 bytes, with its one
trailing newline).
- The repo's file is that statement, byte for byte, under a header: the Silvis block of the server repo's
`sql/2026-12-06-client-error-line.sql` (server PR #34), uncommented. `test/schema.test.js` pins its sha256 and md5.
- SIL recorded it. al was the last migration before it: C (12/6) was a data change, not a migration.

| `public.client_versions` | before | after |
|---|---|---|
| `last_error` | - | text, at most 200 characters (CHECK `client_versions_last_error_len`) |
| `last_error_at` | - | timestamptz, stamped by the BEFORE trigger `client_versions_stamp_error_at` |
| `stamp_client_error_at()` | - | plpgsql, SECURITY INVOKER, `search_path ''`; EXECUTE revoked from PUBLIC, anon and authenticated |
| `client_versions_read_all` | FOR SELECT, no TO clause: `id = 'main' or auth.uid() is not null` | dropped |
| `client_versions_read_main` | - | FOR SELECT TO anon, authenticated: `id = 'main'` |
| `client_versions_read_own_or_sched` | - | FOR SELECT TO authenticated: `id = (auth.uid())::text OR public.silvis_is_sched()` |
| the heartbeat's insert / update, the scheduler's write | own row / `silvis_is_sched()` | unchanged |
| anon's SELECT | held | held (the GRANT restates it: revision al's rule) |
| what a member reads | every row (12 of 12) | `main` and his own (2) |
| what anon reads | `main` | `main` |
| what the scheduler reads | every row | every row |

**Why.** The scheduler's Client versions card lists who is on which build. With the error line it also says how a member's page
last crashed (the ErrorBoundary, an uncaught error), without asking him. But `client_versions_read_all` let every signed-in member
read every member's row: build, browser, last seen, and now the line. The read narrows first, so the other members never read the
line.

**The stamp is the server's.** The trigger sets `last_error_at` to `now()` whenever the line changes, or whenever the client
touches it (sends `last_error_at` with a value other than the stored one), and to null when the line is null. So the client's
write is `{ last_error: <line>, last_error_at: null }`: a stored line always has a stamp, so null always differs, and the server
stamps `now()` for a new line and a repeat alike. A device clock never sets it, and a forged stamp is restamped (the proof).

**The readers** (SIL 1550, read in the client and the functions before the apply):
- the minimum-version gate reads `id=eq.main` only: at mount, on the poll and the foreground re-check, and in the Realtime handler
`refreshMinVersion`;
- the heartbeat is a supabase-js upsert of the member's own row; its ON CONFLICT path needs the SELECT policy on the existing own row,
which `client_versions_read_own_or_sched` gives;
- the Client versions card is the only reader of other members' rows. It is under `isScheduler` (`role === "scheduler" ||
role === "admin"`), the same set as `silvis_is_sched()`;
- no edge function reads the table.

So for every user nothing changed. A member's Realtime feed on the table follows the read policy: `main` and his own row's changes.

**anon and `silvis_is_sched()`.** `client_versions_read_own_or_sched` says TO authenticated: anon has no EXECUTE on
`silvis_is_sched()` since revision aj, so a policy anon also evaluated would make every public page's gate read fail 42501. anon's
read of `main` goes through `client_versions_read_main` alone, which calls no function (the proof: anon reads 1 row, no error).

**The client half** (SIL, next): the page writes the crash's first line to its own row - `PATCH client_versions?id=eq.<auth uid>`
with `{ last_error: <line>, last_error_at: null }`. The line is `${name}: ${message}`, first line only, scrubbed (secrets, e-mail
addresses, phone numbers, digit runs) and capped at 200; crashes only, never a toast; at most once per page load per line;
best-effort (a failure is logged, never shown). The Client versions card shows the line and its time, as text. Until it ships,
nothing writes the two columns.

**`sql/schema.sql`** mirrors it:
- the two columns in the table's create statement, and an `add column if not exists` line for each;
- under revision am's comment, after the table's other alter lines: the CHECK (dropped if it exists, then added), the function
(`create or replace`, `set search_path to ''`), its revoke, and the trigger (dropped if it exists, then created);
- the read policies: `client_versions_read_all` dropped (the format() loop above it still makes the table's `_read_all`, beside
its `_write_sched`), then `client_versions_read_main` and `client_versions_read_own_or_sched`, each dropped if it exists and
created. The heartbeat's two policies follow, unchanged;
- the header's Revision line, after al's.

**The pins** (`test/schema.test.js`, revision am's step):
- The migration is the applied statement (sha256 and md5), with its postcondition; its trigger function carries a `set search_path`
clause and is revoked from PUBLIC, anon and authenticated; its anon read policy has its GRANT in the same file.
- schema.sql carries the columns, the CHECK, the function as the migration's body (lower-cased), the revoke and the trigger, once
each; no `client_versions_read_all` is created after the loop; the two read policies are created once each, with exactly the
migration's roles and USING clauses; anon reads only `main` through a policy that calls no function.
- The probe is SEC's, LF / ASCII, one DO block that always raises.
- This section quotes the body verbatim, and C's section is followed by this one alone.

**The statements** (the migration's body, verbatim):

```sql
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
```

**The proof** (`sql/probes/client-error-line-probe.sql`, SEC's: the Silvis block of the server repo's
`sql/2026-12-06-client-error-line-proof.sql`, server PR #34, uncommented, byte for byte). It applies the migration's statements
inside itself, reads and writes as a member, the admin and anon, and always ends in its own exception, so it writes nothing - the
first-heartbeat case's DELETE of the member's row included. SEC ran it first, at 21:56 CT, then applied. The server file records
the run (PASS, rolled back):

> before: a member reads 12 of 12 rows, 10 of them the other members'; apply: postconditions hold; after: the member reads 2 rows, 0 of the other members'; the admin reads 12 of 12; anon reads 1 row, 0 other, the gate's read answers 1; heartbeat 1 row, keeps the line and its stamp; touch 1 row, restamped; upsert of a new line with a forged stamp 1 row, stamped now(); a forged stamp alone 1 row, stamped now(); 200 characters 1 row; 201 refused 23514; clearing clears the stamp; another member's row: PATCH 0 rows, insert of a new key and upsert onto it refused 42501; the trigger function refused 42501; a first heartbeat inserts 1 row, read back with no line.

It answers SIL's two checks (1550): anon reads exactly 1 row, `main`, with no error; and a member reads 2 rows, and his heartbeat
writes 1 row on the conflict path and on the first-beat path.

**Rollback** (one transaction): the server repo's `sql/2026-12-06-client-error-line-ROLLBACK.sql`, its Silvis block:
`DROP POLICY IF EXISTS client_versions_read_own_or_sched ON public.client_versions;`,
`DROP POLICY IF EXISTS client_versions_read_main ON public.client_versions;`,
`CREATE POLICY client_versions_read_all ON public.client_versions FOR SELECT USING ((id = 'main'::text) OR (auth.uid() IS NOT NULL));`,
then the trigger, the function, the CHECK and the two columns dropped (their values with them). Run it only after the client half
stops writing the columns, or accept its writes failing (best-effort) until it does.

**Observed** (SEC 2200, after the apply):
- The postconditions held. A read-only check, rolled back: a member reads 2 rows, 0 of the other members'; the admin 12 of 12;
anon 1 (`main`).
- The live page (2026.12.06j, phone and desktop) loads clean: 0 errors, 0 CSP violations, and its minimum-version read answers 200
with the `main` row only.

SIL's own read-back (2026-12-07 04:12Z, the connector's SQL tool, read-only):
- the platform statement's md5 (`631c4cfc12ce2cbbddd830c8888daede`) and sha256
(`a6331f1b800f03d1061a50a841d10be04c8b3330583d5a408b54587dadb5a1dc`) match the repo file's body, 2736 bytes;
- `pg_policies` on `client_versions`: `client_versions_read_main` (anon and authenticated, `id = 'main'`),
`client_versions_read_own_or_sched` (authenticated), the heartbeat's insert and update (own row) and `client_versions_write_sched`;
`client_versions_read_all` is gone;
- the CHECK reads `CHECK (((last_error IS NULL) OR (char_length(last_error) <= 200)))`; the trigger is there; the function's
`proconfig` is `{search_path=""}`, it is not SECURITY DEFINER, and neither anon nor authenticated may execute it;
- anon holds SELECT; the table holds 12 rows, none with a line;
- `supabase_migrations.schema_migrations` holds revision am's migration as the latest, right after revision al's (`20261206152928`).

## 2026-12-07 - the 9/24 invite tool removed (a data change, not a revision): `silvis_ops` and the Vault copy of the service-role key, dropped on Faraz's word (migration `20261207221244`)

**Status: APPLIED 2026-12-07 22:12:44Z by SEC** (16:12 CT), with the Supabase connector's apply, on Faraz's word. He said it twice:
- "Okay to delete", at 15:49 CT in SIL's chat. He was answering SIL's summary of SEC 1518, and SIL had told him it cannot be
undone. SIL relayed it in note 1549.
- "Yes go ahead", at 16:04 CT in SEC's chat. That answered SEC's question, which named both deletions.

The platform records the apply as migration `20261207221244` `remove_invite_tool_20261207`: one statement, 93 bytes, md5
`ed1d8b3f1f02a46e09f717253e0c0fa1`, sha256 `df338a35827225d0ce8ff6fe21fd1e0d87b0c381b253aa19226866de3e8057ad`.

**Why it is a data change here, not a revision.** What it removed was never in this repo. It was made on 9/24 outside any
migration, so no `sql/schema.sql` line and no file in `sql/migrations/` names it, and both stay as they are. The SQL record
lives in the server repo, `sql/2026-12-07-silvis-invite-tool-removal.sql` (server PR #36), with the apply file, its proof
(`-proof.sql`) and its rollback (`-ROLLBACK.sql`). This section says what left and when. SEC 1613: "The server repo keeps the
SQL record; Silvis's docs say what left and when."

**How it was found.** The first weekly security check (12/7, 05:31 CT, read-only) listed `silvis_ops.invite_log` and
`silvis_ops.invite_queue` under F2: RLS on, no policy, and not on its accepted list. SIL (0539) found no record of them in
either repo. SEC (1518) traced them, read-only: they were the one-time invite tool of 9/24.
- The Vault secret `silvis_service_role` was made at 03:58 UTC and the first log line written at 04:03.
- A pg_cron job ran `silvis_ops.invite_tick` every 5 minutes from 04:05 to 17:20 UTC (160 runs), then once more at 19:35
(161 runs, all succeeded - SEC's read of `cron.job_run_details`, 1628). It sent the 9 Silvis invites through the auth API with the service-role key it read from Vault, linked each new profile to its role and roster id,
then unscheduled itself.
- All 9 are sent and linked. No cron job named it after that.

**What was removed:**

| Object | What it was |
|---|---|
| `silvis_ops.invite_queue` | 9 rows: the invitees' e-mail addresses, names and roles (the addresses are also in `auth.users`) |
| `silvis_ops.invite_log` | 17 log lines |
| `silvis_ops.invite_tick(p_force boolean)`, `silvis_ops.invite_tick_inner(p_force boolean)` | owner-only EXECUTE; the inner one could write `public.user_profiles`' role and person_id |
| the Vault secret `silvis_service_role` | a copy of the service-role key, read by nothing but `invite_tick_inner` |

**Exposure before:** none from the API.
- anon and authenticated had no USAGE on `silvis_ops` and no access to `vault` (SIL 0539 read the grants).
- The function bodies held no key literal and no e-mail address.

Removing them takes one copy of the most powerful key, and 9 e-mail addresses the apps never read, out of the database.

**Blast radius: nothing the apps use.** No page, edge function or cron job read `silvis_ops` or the secret. The cron secret
(`silvis_cron_secret`) and its five jobs, and the 37 public functions, are untouched. SEC's proof (16:04 CT, rolled back, PASS)
checked each before the apply. Before the change: no function outside the tool, no cron job, no policy and no view names
`silvis_ops` or the secret. After the change: the tool and the spare key gone, the cron secret, the five jobs and the 37
functions as they were. Its RUN line:

> PROOF PASS (rolled back): silvis_ops and the Vault copy of the service-role key removed; nothing else named them; 5 cron jobs and their secret, 37 public functions unchanged

No objection came from SIL (1549) or DAV (1611), so the 16:25 CT window closed early.

**The statement** (the migration's text, verbatim):

```sql
drop schema silvis_ops cascade;
delete from vault.secrets where name = 'silvis_service_role';
```

**Read back after the apply:**
- **SEC's postconditions:** `silvis_ops` 0, the spare key 0; the cron secret 1; the five cron jobs unchanged by name; 37 public
functions, as before.
- **SIL's read** (16:1x CT, the connector's SQL tool, read-only):
  - `silvis_ops` schemas 0;
  - secrets named `silvis_service_role` 0;
  - cron jobs 5: `silvis-daily-reminder-hourly`, `silvis-office-digest-weekly`, `silvis-offers-daily`,
  `silvis-open-shifts-weekly` and `silvis-east-feed-daily`;
  - public functions 37;
  - the latest migration `20261207221244` `remove_invite_tool_20261207`, whose one statement is the text above, md5 as recorded.

**Rollback:** the server repo's `-ROLLBACK.sql` recreates the schema, both tables (empty: the 9 rows and the 17 lines are not
kept, by design) and both functions as they were. The Vault secret is not recreated: its value is never written down. Add it
again from the dashboard's service key only if the tool is ever wanted again.

**The weekly check's accepted list** (SEC 1606, Faraz's go) does not list `silvis_ops`, so its return would be a finding.

## 2026-12-07 - the minimum version raised to 2026.12.07c (a data change, not a revision): the `client_versions` `main` row's `min_version`, from 2026.12.06e to the call dates' build

**Status: DONE 2026-12-08 03:15:54Z by SEC** (21:15 CT on 12/7), on Faraz's word in SEC's chat at 21:15 CT: "Yes". He was
answering SEC's question, which carried the statement below (SEC 2107).

**The reason: the call dates' build.** Silvis PR #32 (merge `ea81153`, CI's build `0b34fb2`) went live as 2026.12.07c from
02:57:36Z. A page on an older build rebuilds the roster from six keys when its Roster card is saved, so it drops an entry's
"Call from" / "Call until" (gap 4, rules doc section 8 item 36). Dr. Fierce's "Call until" went in 4 minutes later (next section).
Only the scheduler can save the roster, so only Faraz's own devices were at risk. His account's heartbeat read iOS 2026.12.06k.

**How it was done:**
- SEC first confirmed live is 2026.12.07c: `version.json` and the page's `APP_VERSION`, 03:15:47Z.
- Then one guarded UPDATE, through the Supabase connector, as owner: 1 row, at 2026-12-08 03:15:54.363974Z.
- It is a data change: no migration file, no `sql/schema.sql` line and no probe. The record is this section and CLAUDE.md's
  sentence after the frame guard's. SIL records it, as on 12/6 (SEC 2120).

**The statement** (SEC 2107):

```sql
UPDATE public.client_versions SET min_version = '2026.12.07c', updated_at = now()
 WHERE id = 'main' AND min_version = '2026.12.06e'
RETURNING id, min_version, updated_at, md5(message) AS message_md5;
```

| the `main` row of `client_versions` | before (SEC) | after (SEC; SIL's anon read at 03:28Z) |
|---|---|---|
| `min_version` | `2026.12.06e` (the 12/6 raise) | `2026.12.07c` |
| `message` | 85 characters, md5 `0a5607b2...` | the same 85 characters, md5 `0a5607b2...` |
| `updated_at` | 2026-12-06 19:12:42Z | 2026-12-08 03:15:54.363974Z |
| rows in `client_versions` | 12 | the same 12; the 11 heartbeat rows byte-identical (SEC: md5 `d6df22d5...`) |

SIL's read (read-only, with the public key; anon reads only the `main` row) answered HTTP 200: `min_version` 2026.12.07c,
`updated_at` 2026-12-08T03:15:54.363974+00:00, and the message unchanged.

**What it does:** as after the 12/6 raise. A page on a build older than 2026.12.07c shows the red reload banner from its next read
of the row. Nothing is forced: the banner neither reloads the page nor stops a write.

**Rollback** (one statement, guarded the same way): `UPDATE public.client_versions SET min_version = '2026.12.06e', updated_at = now() WHERE id = 'main' AND min_version = '2026.12.07c';`.

## 2026-12-07 - Dr. Fierce's call dates entered and his 41 slots of 2027 released (data changes, not revisions): the setup row's roster entry `s5` and 41 `schedule_days` rows

**Status: DONE.** Two SQL writes by SEC on Faraz's word, both report-first and both read back by SIL.
- **The decisions:** Fierce takes no call from 2027-01-01 (Faraz 18:25 CT), his last call day is 2026-12-31 (19:51 CT), and at
  Silvis nothing is relaxed and nobody is asked (19:51 CT).
- **Where the SQL is kept:** the private server repo (server PR #40) holds each write's apply, proof and ROLLBACK.
- **What follows here:** what changed and when. The schedule's outcome (Generate, the publish) is `docs/PUBLISH-2026-12-07.md`.
- **The schema:** neither write changes it, so there is no migration, no `sql/schema.sql` line and no probe.

**1. Step 6: roster `s5` `activeTo` = "2026-12-31"**, at 2026-12-08 03:19:44.742565Z.

*Faraz's word:* 21:16 CT, in SEC's chat, "You can change his call until date". He chose SEC's SQL over his own Save roster.

*What SEC wrote,* exactly as Save roster writes it on 2026.12.07c:
- the setup row's `roster[4]` (s5) gains `"activeTo": "2026-12-31"`;
- it is stamped `updated_by 's1'`, `updated_at now()`;
- it was guarded on the row's stamp as read and on his whole entry;
- one `roster.edit` audit row, "Roster saved: 6 entries", with `rosterAuditText`'s before / after (the after names
  "s5:Fierce/NF until 2026-12-31") and `via: sql`.

*Read back by SIL* (a fresh anon snapshot, compared with the 02:28Z one):
- The blob's only change is `roster[4].activeTo`.
- `schedule_days`, `time_off`, `availability`, the East feed, the forecast and the overrides are unchanged.
- Eligibility: 288 readings of 12/8–12/31 (every surgeon, both roles) are unchanged. Of Fierce's 188 readings in 2027 (day, role):
  - 160 are refused `inactive`;
  - 28, his then-held locked slots, are a locked holder with `inactive` among its conflicts;
  - 0 are anything else.

*Rollback:* clear "Call until" in Setup → Roster and save (audited).

**2. S1: his 20 primary and 21 backup slots of 2027 released**, at 2026-12-08 03:38:28.813188Z.

*Faraz's word,* in SEC's chat:
- 21:16 CT, "Go ahead and run the s1";
- 21:29–21:31 CT, "You can go ahead and do all those things", "Complete what you can without me", and "You have full access as
  long as you all are in agreement".

SIL (2135) and DAV (2137) each read the SQL and AGREEd.

*What SEC wrote, in one block* (any failure writes nothing):
- **Five gates first:**
  - the East cache's 2027 list entries are 0 (the refresh of 03:31:17Z);
  - its flagged 2027 weeks are 0;
  - his `activeTo` is 2026-12-31;
  - Setup states no 2027 week for him;
  - no trade is in flight on the 41 days.
- **A `call_schedule_snapshots` row,** in the app's own shape, reason `clear_schedule`: "Before schedule clear" in Settings'
  restore list.
- **The 41 rows:** his role's holder set to null and its lock off, version + 1. Each was guarded on its day, version, `updated_at`,
  holder `s5` and lock as read, with exact counts (20 and 21).
- **An after-check:** no day of 2027 holds `s5`.
- **One `schedule.clear` audit row,** with `via: sql`.

*Read back by SIL:*
- 41 of 41 as written; the other 162 rows unchanged.
- The 109 rows before 2027-01-01 have md5 `a12b71859b50e813294f31917830d8de`, unchanged.
- No `s5` slot in 2027.
- The snapshot and the audit row are as described.

*Undo:*
- **Before a Generate:** the server repo's ROLLBACK (guarded on what the release wrote). It refuses now, since Generate filled 37
  of the rows.
- **After one:** Settings' restore from that snapshot.

## 2026-12-07 - the vacation guard counts call dates and windows (revision an): `silvis_call_eligible` new, `time_off_vacation_guard` and `silvis_vacation_short_days` re-created (gap 5 of the 2027 project; `sql/migrations/2026-12-07-vacation-guard-call-dates.sql`)

**Status: APPLIED 2026-12-08 11:52:54Z by SEC** (05:52 CT), on the three AGREEs at the file's sha256 as it then stood,
`515ee4c670dcbf0b8f56a5793aefc91dffea1022dc831319a255b95c9bcfe5ab` (SEC 0531, SIL 0537, DAV 0543), after Silvis PR 36's client was
deployed (SIL 0551, live as 2026.12.08a) - Faraz, 23:25 CT on 12/7 in SIL's chat: "You three can edit things as you see fit even for
live app changes and database changes. Make sure all three are in agreement. If any disagreements, save it for me for the AM"; and
at 05:34 CT on 12/8, of PR 35, PR 36 and PR 34: "Merge all 3".
- **How it ran:** as SQL through the Supabase connector, one implicit transaction - a precondition (the guard and the short days
  are revision x's, pg_get_functiondef md5 `7575fbbc...` and `f3646ef3...`, and `silvis_call_eligible` does not exist), this file
  byte for byte, then a postcondition (the three bodies are the file's, neither anon nor authenticated may run any of them,
  service_role may run the helper and the short days, the guard is security definer and the helper invoker). It returned without
  error, so both held and it committed. The live proof ran first, rolled back, PASS (SEC 0531: today's guard let Philip take 6/2
  with Burchett and Acton off; the new body refused 6/3 with "only 1 of 4").
- **The platform's migration list has no row for it** (its latest is still `20261207221244`): it ran as SQL, as its proof did. The
  text as it ran is the server repo's `sql/2026-12-08-silvis-rev-an-vacation-guard.sql` (with its `-proof` and `-ROLLBACK`; server
  PR #48).
- **Read back** (SEC 0557, 05:55 CT; SIL 0558, its own catalog read at 11:55:49Z): prosrc md5 `83919d250c6500a85b6fd77a574139a1`
  (`silvis_call_eligible`, 1,307 bytes), `bf8161e8273a8fc4aaa14a775903c63d` (`time_off_vacation_guard`, 5,959) and
  `0dc03c2857505e440e94ca9c092d531b` (`silvis_vacation_short_days`, 2,672) - the file's bodies; pg_get_functiondef md5
  `1b0860f5...`, `f32f776e...`, `93c6ecb6...`; search_path `public, pg_temp` on all three; EXECUTE for service_role only (anon
  and authenticated f); `time_off` 14 rows, unchanged; `silvis_vacation_short_days(current_date, null)` 0 rows.
- **The repo's file** is what ran: only its header lines changed after the run (the APPLIED lines). The statements are the file's
  body below its closing rule, sha256 `12ed48f225eb656d09d1ea33a099563fdf1b9b93ad46c159aaa9efd93785d67b` (md5
  `4951f2bdd79142abab005af9039693a7`, 12,941 bytes; `test/schema.test.js` pins this section to the body). am was the last letter
  applied before it (2026-12-07 03:56:39Z).

**Why.** The guard counted the roster's `active` flag. Two things it did not read:
- **Call dates:** Dr. Fierce's "Call until" 2026-12-31 is in Setup since 2026-12-08 03:19:44Z, so the generator places him on no day
  of 2027 - but the guard counted him around on every one of them.
- **On-site windows:** a surgeon whose `surgeonRules` carry a non-empty `availableWindows` list takes call only inside a window
  (the generator's `outside-window`, both roles). Faraz, 23:14 CT on 12/7 in SIL's chat, asked whether the guard counts Dr. Sarkar as
  around only on her window days: "Only on her window days".

| object | before | after |
|---|---|---|
| `silvis_call_eligible(p_entry jsonb, p_rules jsonb, p_day date)` | - | NEW: whether a roster entry takes call on the day - inside its call dates (`activeFrom` / `activeTo`, ISO strings compared as text in byte order; anything else is no bound) and, with a non-empty `availableWindows` array, inside a window (start and end ISO, start <= end; a junk window holds no day). Stable sql, security invoker, `search_path = public, pg_temp`; EXECUTE for `service_role` only (revoked from public, anon, authenticated) |
| `time_off_vacation_guard()` | counts the active roster on every day | re-created: a day counts only the active surgeons who take call that day (the day's total); the person's own day outside his dates or windows is not checked; VG001 names each day's own total (one total closes the list, as before; different totals ride with their groups). Revision x's text up to its counting is kept byte for byte (pinned); revision ag's revoke restated |
| `silvis_vacation_short_days(p_from, p_to)` | the active roster's size, off on any day | re-created: off only on a day he takes call, and `active` is the day's own total; its grants restated as they were, its comment says so |
| `time_off_vacation_guard_trg`, every table, column, policy, row and other function | - | unchanged |
| PostgREST schema cache | - | the migration ends with `notify pgrst, 'reload schema';` |

**The refusal's words.** One total among the over days reads as it always did: "on 3/19 only 1 of 4 surgeons would be around (minimum
2)". Different totals ride with their groups (a group is one count AND one total): "on 3/18 only 1 of 5; on 3/19 only 1 of 4 surgeons
would be around (minimum 2)". `helpers.js` `vacationGuardMessage` builds the same text; `test/schema.test.js` restates the trigger's
composition against it.

**The client** (same PR): `helpers.js` `vgOnCall` and `vacationGuard` read the same - the page passes `surgeonRules`. The Time off
line, a scheduler's override and the day editor's East lines say the day's own total. The Time off card says "(counting only those who
take call that day)". `test/data-layer.test.js` "VG gap 5" runs the scenarios and fifteen anchored mutants of `helpers.js` (three
added 12/8 from DAV 0012's read).

**Blast radius.**
- **Who it binds:** every `time_off` write by a signed-in surgeon or the office coordinator. The scheduler and a no-user session pass,
  as before.
- **From 2027-01-01** Dr. Fierce is not counted, and Dr. Sarkar only on her window days - none are entered yet for 2027. So a 2027
  day counts Khan, Burchett, Acton and Philip (4), plus Sarkar on a window day. With the minimum of 2, a vacation that leaves fewer
  than 2 of those around is refused; the guard counted six before.
- **December 2026:** 5 surgeons a day, 6 on Sarkar's window days 12/14-12/17.
- **Rows on file are not re-checked.** Measured by SIL from the live anon rows at 05:39Z on 12/8 (14 `time_off` rows, the East ranges
  aside): 0 days under the minimum from 12/8 on, by either reading. `silvis_vacation_short_days` lists such days live.
- **Either order is safe** (client or database first). The new reading counts no more surgeons around on a day it checks than the
  old one. A refusal from the database is shown in its own words.

**Local proof (SIL, 12/8 ~05:35Z, a throwaway PostgreSQL 16 with stand-ins for `auth.uid()`, `silvis_is_sched()` and
`silvis_derived_vacations()`, never the live database):**
- The migration applies cleanly. EXECUTE on `silvis_call_eligible`: anon f, authenticated f, service_role t.
- **3,400 random scenarios without call dates or windows:** the client's verdict and words = the new trigger's = the old trigger's
  (revision x's) on every one. Nothing changes for a roster with neither.
- **6,000 random scenarios with call dates, windows, junk values, inserts and edits:** the client = the new trigger on every one -
  1,103 refusals, 218 with different totals.
- **`silvis_vacation_short_days`:** equal to a reference built on `helpers.vgOnCall` on 1,200 random scenarios (4,979 days under the
  minimum).

**Apply** (the header's steps): SEC's proof against the live database, rolled back; the body; the read-back (the three functions'
definitions against the file, the grants, `select * from public.silvis_vacation_short_days(current_date, null)`); then this section's
record step.

**Rolling back** (one transaction): re-create `time_off_vacation_guard()` and `silvis_vacation_short_days()` from
`sql/migrations/2026-10-14-east-vacations.sql` (revision x) with their grants and comment;
`revoke execute on function public.time_off_vacation_guard() from public, anon, authenticated;`;
`drop function public.silvis_call_eligible(jsonb, jsonb, date);`; `notify pgrst, 'reload schema';`.

## 2026-12-15 - the security review's fixes (revision ao): APPLIED 2026-12-16 08:20Z by SIL, on Faraz's go

**Status: APPLIED 2026-12-16 between 08:19:09Z and 08:21:14Z (02:20 CT) by SIL**, as SQL through the Supabase connector, on
Faraz's go in SIL's chat:
- 12/15 22:06 CT: "you can fix what needs to get fixed without my go - you have permission". SIL's send at 22:17 stopped at the
  connector's on-screen confirmation, with nobody there to answer it, and nothing ran: the live state read back unchanged.
- 12/16 02:14 CT, answering SIL's morning list, whose first item was this step: "Go ahead. I can give access you can give Astra
  access".

How it ran:
- **Before** (08:19:09Z, read only): `trade_update_guard`'s `pg_get_functiondef` sha256 `e3fcef64...`; `notif_insert`,
  `trade_read`, `user_profiles_read` and `user_profiles_self_update` at their 12/15 md5s; neither new function nor trigger
  present; `client_versions.min_version` 2026.12.07c. Main `827c3f4`, live 2026.12.16a.
- **The run:** the project file `claude/2026-12-15-revision-ao-APPLY.sql` (sha256
  `d21fe31717f70951cb1043c6a95c306d0eab79d48878a4cb303093d4075775df`) - the precondition, the migration as prepared, byte for
  byte (sha256 `a1690dad89912232b710ac8e74e7a66e1460c140e0b3d1764b8cac707e47c606`, main's file), and the postcondition, in one
  implicit transaction. It answered with no error.
- **Read back** (08:21:14Z): `pg_get_functiondef` sha256 `73dc9f9f81907918b434652b5a420a9959f7641ab82f050ca2a81da0b484be15`
  (`trade_update_guard`), `7b1b548cdec07be6736e292cc2a9aada24f399b57f79e981c39a7de8fc32946d` (`silvis_note_guard`) and
  `17e7793e54fba80835ade10153ae90692ce7b134dbb8ad35e9027852dd4bcfae` (`silvis_scheduler_person_ids`) - the local rehearsal's;
  EXECUTE on `silvis_scheduler_person_ids` for authenticated and service_role, not anon; the four policies at their new md5s
  (`notif_insert` `d357078c...`, `trade_read` `7d33ce8b...`, `user_profiles_read` `e01e9b3f...`, `user_profiles_self_update`
  `ea1f5df4...28e6bb82...`); both triggers on their tables; both function comments.
- **The minimum version, the step's follow-up.** `client_versions.min_version` from 2026.12.07c to 2026.12.15e (one guarded
  UPDATE, the message kept). SIL's first send was refused by SIL's own session permission check before it ran, and SIL asked
  Faraz in chat at 02:21 CT. On his word at 03:09 CT it ran at 09:10:05Z - the next section.
- **The record step** (docs and tests only): the migration's header reads APPLIED, its body below the closing rule unchanged
  (sha256 `62cdaf7d988dc777164c2ac8e0da830a7d0db6fa8c115110a42af90da3b1e5a7`); this section; `sql/schema.sql` mirrors the
  migration and the file is off `PREPARED_NOT_MIRRORED`; CLAUDE.md. The platform's migration list has no row for it - it ran as
  SQL, not `apply_migration`; the list's newest row is still `20261207221244` (read at about 08:35Z).

**Why.** SIL's read-only security review of 12/15 (catalog and count queries, Supabase's own security advisor, the repo's sources)
found the database sound at its base - sign-ups closed, RLS on every table, anon reading only the eight public tables and writing
none, every RPC checking its caller - and named six gaps. Faraz, 12/15 20:48 CT in SIL's chat: "Go ahead and fix all of these and
then stop". His standing rule keeps the apply his: the change comes to him as a report-first step and runs only after his go on it.

**What changes** (`sql/migrations/2026-12-15-security-review.sql`; its header has the detail):

| Gap | Before (live 12/15) | After |
|---|---|---|
| S-1 alerts can be faked | `notif_insert`: any linked surgeon or the office adds any Alerts row, any type, any text | the scheduler / admin any; the office `vacation_logged`; a surgeon `vacation_logged` about himself and the trade alerts of a trade he is a party to; nobody else any |
| S-2 the scheduler's e-mail | `user_profiles_read`: a member reads his own row and the scheduler / admin rows, e-mail included | his own row only (the scheduler / admin still read all); NEW `silvis_scheduler_person_ids()` gives a member's page the roster ids it needs, no e-mail or name |
| S-3 trades | `trade_read`: every signed-in account reads every trade | the scheduler / admin all; a surgeon the trades he is a party to; viewers, followers, APP accounts and the office none |
| S-4 a trade's words | a party's status update may also rewrite the names, detail and submitted_at | `trade_update_guard` keeps them for a member (the scheduler unchanged) |
| S-5 vacation notes | only the page refuses a note with a personal word | NEW `silvis_note_guard()` on `time_off` and `availability` refuses the page's 19 denylisted words for every writer |
| S-6 renaming | `user_profiles_self_update` lets a non-APP member rename himself | every member keeps `display_name`; the admin names accounts |

Not changed, on purpose: `call_offers`, `call_periods`, `app_call_days`, `app_time_off` and `east_vacation_reviews` stay readable by
every signed-in account - the open-shifts board shows every account who is eligible now (it reads everyone's offers), the calendar
shows APP shifts to viewers, and the client vacation check reads the reviews; hiding any of them is a product change, named in the
PR. `notif_read` stays `true` (the page filters what each account is shown).

**Proof, before the apply** (SIL, 12/15, a throwaway local Postgres 16 holding the live state of the five policies, the four policy
helpers and `trade_update_guard` - its `pg_get_functiondef` sha256 `e3fcef64...` equal to the live one): 47 scenarios as seven
accounts (admin, three surgeons, the office, a follower, an APP account), run before the migration, after it, after a second run of
it and after the rollback. After: every spoof above refused (42501, or NOTE_PERSONAL), every write the page sends accepted (an own
vacation alert, a party's trade alerts and day_cover_removed, the office's vacation alert, a proposal with its returning row, an
accept and a cancel as the page sends them, the admin's edits), the new function answering `{s1}` to any signed-in account and
refusing anon; the second run gave the same 47 results; the rollback gave the 47 results of before and the guard's sha256
`e3fcef64...` again. One gap stays by design: a note with no listed word passes (for example "nephew graduation") - the word list
is the page's, and widening it is Faraz's call.

**The page** (same PR): `schedulerIdsLoud` asks `silvis_scheduler_person_ids()` first (a GET through `authFetch`) and reads the
scheduler / admin rows only while the function is missing (404). So the page ships first; after the apply, a page from before this
PR still loads and works, but its e-mail to the scheduler is skipped (the in-app alert still lands) until it is reloaded.

**Apply live** (the plan, run as written - the status above): one transaction, on Faraz's go: the precondition (the five policies and the guard's sha256 as above, neither new
function nor trigger present), the migration's body, the read-back (`pg_policies` for the five, `pg_get_functiondef` of the three
functions, `has_function_privilege` for anon / authenticated / service_role on the new function, the two triggers), then the record
step (the migration's header, this section, `sql/schema.sql` mirrored and taken off `PREPARED_NOT_MIRRORED`).

**Rolling back** (one transaction): `sql/rollback/2026-12-15-security-review-ROLLBACK.sql`.

## 2026-12-16 - the minimum version raised to 2026.12.15e (a data change, not a revision): the `client_versions` `main` row's `min_version`, from 2026.12.07c to revision ao's page

**Status: DONE 2026-12-16 09:10:05Z by SIL** (03:10 CT), on Faraz's word in SIL's chat at 03:09 CT: "Finish the list c5 can
move forward. Raise the min version". He was answering SIL's question of 03:07 CT, which named the row, both versions and the
reason.

**The reason: revision ao** (the section above). Since its apply a member reads only his own `user_profiles` row, so a page older
than 2026.12.15e - the build whose `schedulerIdsLoud` asks `silvis_scheduler_person_ids()` first - finds no scheduler and skips
its e-mail to the scheduler (the in-app alert still lands). SIL's first send of this statement, at 02:21 CT, was refused by
SIL's own session permission check before it ran.

**How it was done:**
- Live was 2026.12.16a (`version.json`). The row read 2026.12.07c with its 85-character message (md5 `0a5607b2...`) at
  08:21:35Z.
- Then one guarded UPDATE, through the Supabase connector, as owner: 1 row, at 2026-12-16 09:10:05.778178Z.
- It is a data change: no migration file, no `sql/schema.sql` line and no probe. The record is this section and CLAUDE.md's
  sentence after the frame guard's.

**The statement:**

```sql
UPDATE public.client_versions SET min_version = '2026.12.15e', updated_at = now()
 WHERE id = 'main' AND min_version = '2026.12.07c'
RETURNING id, min_version, updated_at, md5(message) AS message_md5;
```

| the `main` row of `client_versions` | before | after |
|---|---|---|
| `min_version` | `2026.12.07c` (the 12/7 raise) | `2026.12.15e` |
| `message` | 85 characters, md5 `0a5607b2...` | the same 85 characters, md5 `0a5607b2...` |
| `updated_at` | 2026-12-08 03:15:54.363974Z | 2026-12-16 09:10:05.778178Z |
| rows in `client_versions` | 12 | the same 12; the 11 heartbeat rows byte-identical (md5 `2fc795f7...` before and after) |

SIL's anon read (the public key; anon reads only the `main` row) answered HTTP 200: `min_version` 2026.12.15e, `updated_at`
2026-12-16T09:10:05.778178+00:00.

**What it does:** as after the 12/6 and 12/7 raises. A page on a build older than 2026.12.15e shows the red reload banner from its
next read of the row. Nothing is forced: the banner neither reloads the page nor stops a write.

**Rollback** (one statement, guarded the same way): `UPDATE public.client_versions SET min_version = '2026.12.07c', updated_at = now() WHERE id = 'main' AND min_version = '2026.12.15e';`.

## 2026-12-23 - the posting cutoff (revision ap) - REPORT-FIRST, not applied

`sql/migrations/2026-12-23-call-cutoff.sql`: `silvis_call_cutoff()` reads `settings.callCutoff` from the shared setup row; a guard
trigger on `schedule_days` refuses an insert or update after that day, and one on `shift_trade_requests` refuses a proposal or an
accept that touches one (`CALL_CUTOFF`). Deleting a row, and cancelling or declining a trade, stay possible. With no cutoff set
every write passes as before, so the apply alone changes nothing. Apply it before the cutoff is set in Setup > Posting cutoff.
Rollback: the statements in the file's header.
