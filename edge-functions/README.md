# Silvis edge functions - deploy and verification runbook

Five Deno edge functions for the Silvis Supabase project `bzhsroegtagqhutbnsrp`: four
retargeted from the Davenport (DSG) functions on 2026-09-22
(the 9/22 review of what changed in each is history, `docs/HISTORY.md`), and
`east-feed-refresh` (Prompt 31 Part A, deployed 2026-10-20 - section 3).

| slug | source | caller | can it send mail? |
|---|---|---|---|
| `calendar-sync` | `edge-functions/calendar-sync/index.ts` | calendar apps + the Settings "subscribe" URLs (unauthenticated GET); since Item D (2026-09-24) also `?surgeon=<CODE>&east=1`, the combined Silvis + Davenport feed for office staff (all-day Davenport events from `east_feed` + `east_vacation_reviews`, read with the service role); v8 (the PGRST303 retry) deployed 2026-10-27 03:30:11 UTC; v9 (the day cover: the cover's own events and the Day cover line - section 3's "2026-12-04 - the day cover in the calendars, the reminder and the digest") deployed 2026-12-05 15:21:25 UTC | never |
| `office-notifications` | `edge-functions/office-notifications/index.ts` | app (publish / digest buttons, scheduler JWT) + weekly pg_cron (`x-cron-secret`); v7 (the PGRST303 retry, section 3's "2026-10-26 - the PGRST303 retry") deployed 2026-10-27 03:30:15 UTC; v8 (the body fails closed, section 3's "2026-11-28 - the body fails closed") deployed 2026-11-28 17:54:16 UTC; v9 (the day cover: the digest's Day cover lines - section 3's "2026-12-04 - the day cover in the calendars, the reminder and the digest") deployed 2026-12-05 15:21:27 UTC; v10 (what the office was told - Astra's A23 + A19, section 3's "2026-12-16 - what the office was told") deployed 2026-12-16 18:29:50 UTC through the Supabase connector, live as the platform's version 10 (its digest dry run `200`, nothing sent or written; the live copy stores the en dash and byte-order-mark escapes as the characters themselves - the same behaviour) | yes - `publish`, live `digest`, `test` |
| `send-notification` | `edge-functions/send-notification/index.ts` | app `sendEmailNotif` (verified user JWT whose `user_profiles.role` is admin / scheduler, or a linked surgeon for his own targeted categories - audit RLS-1, 2026-09-23); since Prompt 30 (phone push - v12, deployed 2026-10-03 16:37:59 UTC; record in section 3) also the Settings "Phone notifications" box: `GET ?vapid=public` (the VAPID public key, no auth) and `POST ?push=test` (any verified session, its own devices) | yes - any non-empty send the gate lets through; since Prompt 30 each such send also pushes to the same people's phones (Web Push / VAPID, `push_subscriptions`) on their `*_push` switches |
| `daily-reminder` | `edge-functions/daily-reminder/index.ts` | hourly pg_cron (`x-cron-secret`, default mode) + Monday pg_cron (`silvis-open-shifts-weekly`, section 4 - active; first observed run 2026-09-28 12:00Z) with body `{"mode":"open-shifts"}` (same gate) + daily pg_cron (`silvis-offers-daily`) with body `{"mode":"offers"}` (same gate) | yes - at a matching reminder hour; mode `open-shifts`: every linked surgeon with `schedule_updates_email` on, while any published slot in the next 30 days is open; mode `offers`: on a reminder day the heads-up before a freeze to every pool surgeon with `schedule_updates_email` on (the office coordinators too on the first reminder), on the freeze day the roll call to the scheduler / admin accounts. Revision z (v10, deployed 2026-10-22 23:18:10 UTC; its first live push not observed yet - section 3's "Deploy record - push reminders (revision z)"): v10 also pushes the day-before reminder to the same people's phones, and their followers', on `shift_reminders_push` (the hourly default mode only); v11 (the PGRST303 retry, section 3's "2026-10-26 - the PGRST303 retry") deployed 2026-10-27 03:30:19 UTC; v12 (the close summary as text - Prompt 38, section 3's "2026-11-27 - the close summary as text") deployed 2026-11-28 15:41:28 UTC; v13 (the day cover: the cover is reminded, every reminder of a covered day names the hours - section 3's "2026-12-04 - the day cover in the calendars, the reminder and the digest") deployed 2026-12-05 15:21:30 UTC; v14 (the period's own pool: a surgeon whose call dates leave a whole period is not asked, reminded or rolled for it - section 3's "2026-12-07 - the offers mode asks only those whose call dates meet the period") deployed 2026-12-09 03:18:42 UTC; v15 (the clock changes: every reminder hour of every Central date served once - Astra's G3, section 3's "2026-12-16 - the clock changes") deployed 2026-12-16 19:51:06 UTC through the Supabase connector, live as the platform's version 15 (its hourly dry run `200`, nothing sent; the live copy stores the byte-order-mark escape as the character itself - the same behaviour) |
| `east-feed-refresh` | `edge-functions/east-feed-refresh/index.ts` | daily pg_cron `silvis-east-feed-daily` (`x-cron-secret`, 10:30 UTC) - Prompt 31 Part A, v1 deployed 2026-10-20 01:42:59 UTC, the job created the same day (jobid 8; its first scheduled run 2026-10-20 10:30 UTC, its audit row `ok` `true`); record in section 3's "Deploy record - Prompt 31 Part A"; v2 (the PGRST303 retry, section 3's "2026-10-26 - the PGRST303 retry") deployed 2026-10-27 03:30:13 UTC (its first scheduled run 2026-10-27 10:30 UTC, its audit row `ok` `true`); v3 (the East week lists - Prompt 34, section 3's "2026-11-11 - the East week lists") deployed 2026-11-30 18:43:25 UTC (its dry-run proof `200`, `ok` `true`; both lists cached by a first refresh at 18:44 UTC); v4 (the gap weeks - Astra's A9, section 3's "2026-12-16 - the gap weeks") deployed 2026-12-16 16:58:42 UTC through the Supabase connector, live as the platform's version 6 (its dry-run proof `200`, `ok` `true`; the live copy stores line 1018's byte-order-mark escape as the character itself - the same behaviour) | never |

These are deployed BY HAND with the Supabase CLI. A `git push` never deploys a
function. All four functions were first deployed on 9/22 (verify_jwt off). The
Prompt 13 versions of `send-notification` and `daily-reminder` were deployed on
2026-09-22 18:31 UTC (both now version 3, downloaded back and byte-identical to
this folder; the previous versions were backed up first). Proof through pg_net
with the Vault secret the same day: `{"mode":"open-shifts","dryRun":true}` ->
200 `{"mode":"open-shifts","dry_run":true,"open":9,"through":"2026-10-22",
"published_through":"2026-10-22","window_end":"2026-10-22","sent":0,"failed":0,
"skipped_pref_off":0,"skipped_no_email":0,"feed_row":"skipped_dry_run","results":
[{"person_id":"s1","status":"dry_run_composed"}]}`; `{"mode":"nope"}` -> 400; the
default-mode dryRun still answers as before (200, tomorrow's two on-call people
`skipped_wrong_hour`). The Monday open-shifts cron job of section 4, `silvis-open-shifts-weekly`, exists and is active:
a read-only `cron.job` check (Cowork, 2026-09-28) listed it with schedule `0 12 * * 1`, and its first observed run was
2026-09-28 12:00Z (Monday 07:00 Central). When it was created is not recorded here.

**Audit RLS-1 (2026-09-23): `send-notification` deployed as version 4** (2026-09-23 ~15:55 UTC, from the linked CLI
with `--no-verify-jwt`; the workdir copy is byte-identical to `edge-functions/send-notification/index.ts`, sha256
`be215d8b856081c4...`; `supabase functions list` reads version 4, previous 3 of 2026-09-22). The role / party gate is
live: an anon POST answers `HTTP 401 {"error":"authentication required ..."}`. The section 5 JWT checks (viewer 403,
surgeon broadcast 403, surgeon own-party 200 sent 0) still need real sessions - Faraz runs them; no JWT was handled
by the deploy.

**Prompt 14 (2026-09-23 ~18:50 UTC): `send-notification` version 5 and `daily-reminder` version 4 deployed** from main
`cd8996d` with `--no-verify-jwt` (send-notification: the `offers_reminder` / `offers_closed` categories over the version-4
role / party gate; daily-reminder: mode `offers` beside `open-shifts`; the workdir copies are byte-identical to the repo files).
Anon POSTs answer 401 on both. The cron job `silvis-offers-daily` was created the same minute (jobid 3, `0 13 * * *`, the
Vault secret; `cron.job` then listed three jobs - the fourth, `silvis-open-shifts-weekly`, is active by the read-only `cron.job` check of 2026-09-28; see the deploy record below).

**Prompt 16 A7 (coordinator role, 2026-09-24): `send-notification` redeploy is a comment-only change.** The new
`user_profiles.role` value `coordinator` (office users who enter the surgeons' vacations and relay offered dates; see
`sql/migrations/2026-09-24-coordinator-role.sql`) is refused by `senderRole()` exactly like `viewer` - the function
admits admin / scheduler / a linked surgeon only, so no logic changed; the source gained a comment naming the role and
`test/edge-functions.test.js` pins the 403 on every category. The orchestrator redeploys with `--no-verify-jwt` so the
workdir copy stays byte-identical to the repo file (record the version number here). The client does not call
`send-notification` for a coordinator's vacation entry (the `vacation_logged` e-mail to the scheduler is skipped; the
in-app feed row and the audit row are still written) - a coordinator's session would only collect 403s.

**Prompt 16 B5 (security minors, 2026-09-23): all three deployed 2026-09-24 03:20-03:21 UTC (send-notification v6, daily-reminder v5, office-notifications v3; record in section 3).** Three functions changed in the
repo (constant-time `x-cron-secret` compare in `daily-reminder` and `office-notifications`, the
`/\S+@\S+/g` log redaction in all three mail functions (applied to the WHOLE provider body before the
160-character log truncation, so a cut inside an address cannot leave a local part behind), and in
`send-notification` the mail-config checks below the role gate, the `targetIds` cap and the `trade_id`
party check). The pending deploy record with the commands and the proofs is in section 3; the new
refusals are in section 5. Deploy the client build that sends `trade_id` (a push to `main`) BEFORE
`send-notification` v6, or trade mail from an older client answers 400 until the users reload.
Open decision (review 2026-09-23, not in this deploy): a minimum length for the CONFIGURED `CRON_SECRET`
(`cronSecretMatches` refuses an unset / empty configured value and any short, prefix or missing header,
but accepts a one-character configured value). Adding a floor blind could lock the pg_cron jobs (five
since 2026-10-20) out on redeploy; Faraz confirms the live secret's length (never its value) first, then
the floor lands in every `@cronSecret` block (daily-reminder, office-notifications and, since Prompt 31
Part A, east-feed-refresh) with a test, or the secret is rotated per section 4 before it does.

**Prompt 15 (East vacations, 2026-09-23): nothing deployed.** No function
changed for this prompt and none was redeployed. The feature is the client
(the East feed refresh reads Davenport's `time_off`, the review controls, the
markers) plus one new table, `east_vacation_reviews`, applied by hand as
`sql/migrations/2026-09-23-east-vacation-reviews.sql` through the linked CLI's
SQL path - a table migration, not a function deploy, and no cron change. The
office digest, the daily reminder (both modes) and `calendar-sync` are unchanged
on purpose: they show assignments, not availability, and a derived East
vacation is never an assignment.

**Prompt 31 Part A (2026-10-16): a fifth function, `east-feed-refresh`, is in this folder - deployed 2026-10-20 01:42:59 UTC (v1), its cron job `silvis-east-feed-daily` created the same day (section 3's record).**
It is the daily server refresh of the East feed cache (`east_feed`), so the cache stays fresh without anyone pressing
Refresh from Davenport (the in-app refresh stays). One run is the in-app refresh, unattended: the same windows, the
same plan, the writes in the same order, the review reset through the one SQL function both refreshes call. It adds
the guard an unattended run needs: when the other project answers no vacation for a code while the cache holds
ranges of it in the read's window, the cache is kept, no review is reset and the run records ok:false. Cron-only
(`x-cron-secret`, like `daily-reminder`); it never mails. It calls three functions of the revision x database apply,
so the order is that apply, then the deploy, the dryRun proof and the cron job: section 3's "Deploy record - Prompt 31
Part A", section 4's statement, section 5's checks, section 7's rollback. Where a run shows: ONE `east.refresh` audit
row per run (`actor_id` `cron`), which Setup > East feed's refresh line reads for the scheduler - ok, or FAILED with the
error and "the cached weeks were kept" - and which names, dates only, the days a new or changed East range leaves under
the vacation minimum (`silvis_vacation_short_days`) and the published days held inside it. The other four functions are
unchanged by Part A and call none of the new SQL functions: the calendar feeds, the digest and the reminders show
assignments, not availability. Since 2026-10-20 the project serves five functions and has five pg_cron jobs (section 3's
record, section 4); where a sentence below counts four, it speaks of the four 9/22 functions or the jobs before Part A. Since
2026-12-16 a sixth job watches the daily refresh (G4, section 4 - SQL alone; it calls no function).

**Revision z (2026-10-20): `daily-reminder` v10 is deployed - 2026-10-22 23:18:10 UTC by Faraz (section 3's "Deploy record - push reminders (revision z)").**
The day-before shift reminder goes to the phones too (the push follow-ups report, decisions D8-D16): the person on call
tomorrow at his reminder hour and every follower of that surgeon at his own hour, on the one switch `shift_reminders_push`
(revision z's new column, applied 2026-10-22 04:33:15Z; only an explicit false is off), whatever the e-mail switch or address. The push code is
send-notification's own (`@webPush` / `@pushPlan` and the device glue, copied byte for byte and pinned identical by
`test/edge-functions.test.js`); `send-notification` itself does not change and is not redeployed. D16 ordered the
database apply, the client (its third phone switch), this deploy LAST, the dryRun; as run, the client shipped first (2026.10.20b,
built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date; falling back until the apply), the apply followed at
2026-10-22 04:33:15Z, and this deploy came LAST (2026-10-22 23:18:10 UTC; its dryRun answered 200 at 2026-10-23 00:18:57Z - the
first live push not observed yet); the rollback runs in reverse (section 7).

**Deploy record.** All four functions were deployed 2026-09-22 from the CLI with
`--no-verify-jwt` (verify_jwt OFF on each: `calendar-sync` answered a live
unauthenticated GET, the other three answered 401 without their gate - see
the 9/22 status report, history, `docs/HISTORY.md`). The function-side secrets `CRON_SECRET`,
`RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` were set in the dashboard the
same day (2026-09-22 12:56 UTC, by Faraz; names only are recorded anywhere).
All four pg_cron jobs in section 4 exist and are active (`silvis-daily-reminder-hourly` and `silvis-office-digest-weekly`
since 9/22, `silvis-offers-daily` since 9/23, `silvis-open-shifts-weekly` - seen by a read-only `cron.job` check on
2026-09-28, first observed run 2026-09-28 12:00Z, creation time not recorded) and read the secret from Supabase
Vault (`silvis_cron_secret`) at run time; both functions answered pg_net
`dryRun` posts with 200 (the 9/22 review, section 6 - history, `docs/HISTORY.md`). The version
numbers quoted above are as of 2026-09-22 18:31 UTC; a `supabase secrets set`
re-versions every deployed function (four then, five since 2026-10-20), so always
read `supabase functions list` before a redeploy, and keep the download-and-byte-compare convention in section 3 so
the repo stays the source of truth.

## 0. Prerequisites

1. Supabase CLI installed and logged in (`supabase --version`, `supabase projects list`).
2. A CLI workdir linked to the SILVIS project. Do NOT reuse `<your home folder>`
   (that is the Davenport-linked staging area). Create a separate one:
   ```powershell
   New-Item -ItemType Directory -Force <cli-workdir>
   supabase init  --workdir <cli-workdir>
   supabase link  --workdir <cli-workdir> --project-ref bzhsroegtagqhutbnsrp
   ```
3. Copy each source into the workdir (the CLI deploys `supabase/functions/<slug>/index.ts`):
   ```powershell
   $repo = "<your clone>\edge-functions"
   $wd   = "<cli-workdir>\supabase\functions"
   foreach ($slug in "calendar-sync","office-notifications","send-notification","daily-reminder") {
     New-Item -ItemType Directory -Force "$wd\$slug" | Out-Null
     Copy-Item "$repo\$slug\index.ts" "$wd\$slug\index.ts" -Force
   }
   ```
4. A Resend account with a VERIFIED sending domain; the sender goes in
   `NOTIFICATION_FROM_EMAIL` (below). There is no hardcoded fallback sender in
   any Silvis function - a missing value is a 500, never a send from a stray address.
5. The office digest's baseline table (section 2) is in `sql/schema.sql`, applied 2026-09-22.

## 1. Secrets (set by NAME; values never go in this repo, in a URL, or in chat)

| secret | needed by | notes |
|---|---|---|
| `RESEND_API_KEY` | office-notifications, send-notification, daily-reminder | Resend API key |
| `NOTIFICATION_FROM_EMAIL` | office-notifications, send-notification, daily-reminder | e.g. `Silvis Call Schedule <schedule@your-verified-domain>` - REQUIRED, no fallback |
| `CRON_SECRET` | daily-reminder (sole gate), office-notifications (cron path), east-feed-refresh (sole gate; deployed 2026-10-20) | long random string; generate with `openssl rand -hex 32` or PowerShell `-join ((1..48) | % { '{0:x}' -f (Get-Random -Max 16) })` |
| `VAPID_PUBLIC_KEY` | send-notification (Prompt 30 phone push); daily-reminder (revision z, the reminder's push - v10, deployed 2026-10-22 23:18:10 UTC: it reads the same project-wide pair, nothing set) | base64url of the 65-byte uncompressed P-256 point (87 characters, starts `B`); handed to the app by `GET ?vapid=public`. Set ONLY by `setup-push-keys.sh` (the apply-scripts folder), which generates the pair on Faraz's PC and sets all three through `supabase secrets set --env-file` - never pasted, never printed, never in an argument |
| `VAPID_PRIVATE_KEY` | send-notification (Prompt 30 phone push); daily-reminder (revision z, the reminder's push - v10, deployed 2026-10-22 23:18:10 UTC: it reads the same project-wide pair, nothing set) | base64url of the 32-byte P-256 scalar (43 characters); signs the VAPID tokens; never leaves the function (no response, no log) |
| `VAPID_SUBJECT` | send-notification (Prompt 30 phone push); daily-reminder (revision z, the reminder's push - v10, deployed 2026-10-22 23:18:10 UTC: it reads the same project-wide pair, nothing set) | `https://fkhan628.github.io/Silvis-Call-Schedule/` (the app's URL - no address). Missing / malformed VAPID secrets = no push (the send's `push.error` reads `push not configured`, `GET ?vapid=public` and `POST ?push=test` answer 503); the e-mail is unaffected. `setup-push-keys.sh --rotate` replaces an existing pair - then every device must tap Reset subscription, then Enable (the old subscriptions were made for the old public key) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | all | injected automatically by Supabase - do not set |

```powershell
supabase secrets set RESEND_API_KEY=<value> "NOTIFICATION_FROM_EMAIL=Silvis Call Schedule <sender@your-verified-domain>" CRON_SECRET=<value> --project-ref bzhsroegtagqhutbnsrp
# (quote the sender value: it contains spaces and angle brackets; in PowerShell keep the double quotes exactly as above, or use --env-file)
supabase secrets list --project-ref bzhsroegtagqhutbnsrp     # names only are printed - fine to paste
```

The three VAPID secrets (Prompt 30) take the other path on purpose: the Supabase CLI (2.84.2) offers only `NAME=VALUE`
arguments or `--env-file` (no stdin), and an argument would sit in the process table for any process on the PC to read.
`setup-push-keys.sh` therefore writes a one-time env file with node (`mode 0o600`) in a fresh folder under the user's
LOCAL temp directory - outside OneDrive (the script refuses an OneDrive path), the folder's ACL narrowed to Faraz's
account with `icacls` - passes it to `supabase secrets set --env-file`, and deletes it at once; an exit trap set before
the file exists deletes it on any failure too. It refuses when any of the three names already exists unless `--rotate`
(typed confirmation), and prints only the public key's first 8 characters.

`supabase secrets set` re-versions EVERY deployed function (Davenport lesson:
the version number jumps without a code change). Set secrets BEFORE the first
deploy so the functions come up configured. (Done 2026-09-22 - see the deploy
record at the top; a rotation re-versions every deployed function again - five since 2026-10-20.) Exactly what moves
(observed 2026-10-03, section 3 "Deploy record - Prompt 30"): each `secrets set`
raises every function's listed VERSION by one and leaves its listed UPDATED_AT
alone - so the update time (and the download-and-`cmp` convention), not the
version number, says when code was last deployed.

## 2. Database: baseline table for the office digest (one-time SQL)

`office_notification_state` is in `sql/schema.sql` (added 2026-09-22 and applied to the live project). Shown here
for reference; re-running `sql/schema.sql` is safe. No RLS policies on purpose: only the service role (the edge
function) reads or writes it; the client never touches it.

```sql
create table if not exists public.office_notification_state (
  id               text primary key,          -- 'digest_snapshot'
  snapshot         jsonb,                     -- { v, days: { day: { p, b, x } }, vacations, vacSource, window, captured_at }
  last_digest_at   timestamptz,
  last_publish_at  timestamptz,
  updated_at       timestamptz not null default now()
);
alter table public.office_notification_state enable row level security;
```

The function writes this row with an UPSERT, so it does not need seeding.

## 3. Deploy commands (every function with --no-verify-jwt)

```powershell
$wd = "<cli-workdir>"
supabase functions deploy calendar-sync        --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy office-notifications --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy send-notification    --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy daily-reminder       --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions list --workdir $wd --project-ref bzhsroegtagqhutbnsrp
```

`east-feed-refresh` (v1, deployed 2026-10-20) has its own lines - the workdir on each line, `--use-api` - in its record below.
So does revision z's `daily-reminder` redeploy (v10, deployed 2026-10-22 23:18:10 UTC): a backup of the live v9 first, the workdir on each line, `--use-api`.

Why `--no-verify-jwt` on all five: the gateway toggle only checks for ANY valid
project JWT (the public anon key qualifies), so it is not a security boundary.
Each function carries its own gate instead:

| slug | gateway verify_jwt | real gate inside the function |
|---|---|---|
| calendar-sync | OFF (must stay OFF - calendar apps send no auth header) | none: public read-only feed of anon-readable data |
| office-notifications | OFF | `x-cron-secret` == `CRON_SECRET` (digest / rebaseline; constant-time compare since Prompt 16 B5 - SHA-256 both sides, XOR the bytes) OR a GoTrue-verified session whose `user_profiles.role` is admin/scheduler |
| send-notification | OFF | GoTrue-verified user session (`/auth/v1/user`) AND a role/party gate on `user_profiles.role` (2026-09-23, audit RLS-1; since Prompt 16 B5 also: the mail-config 500s only after this gate, `targetIds` capped at roster size + 1, and every `trade_*` send names its `shift_trade_requests` row in `data.trade_id` whose two parties must be exactly `targetIds`): admin / scheduler send every category (on role alone - no `person_id` link required, as for office-notifications); a linked surgeon only `trade_*` to the two parties (himself among them), `shift_claimed` to himself + scheduler-linked ids, `vacation_logged` to scheduler-linked ids, `test` to himself - never a broadcast, and never `offers_reminder` / `offers_closed` (Prompt 14 part 4: the scheduler's Periods -> Remind button, or the daily offers cron through `daily-reminder`, which does not pass this gate); a viewer, a coordinator (Prompt 16 A7 - the office account relays vacations / offers in the app but never mails through the group sender), a missing row or an unlinked surgeon gets 403. Prompt 19 S3 (v7, deployed 2026-09-25 05:36 UTC): `trade_applied` may also carry scheduler-linked ids beside the two parties (an accepted give is reported to the scheduler) - the parties stay required, nobody else is allowed, a surgeon sender must be a party; the other `trade_*` stay exactly the two parties. A follower (Prompt 20 F3, v8, deployed 2026-09-27 00:46 UTC: a viewer / coordinator whose `user_profiles.follows` names roster surgeons) only ever RECEIVES - added after this gate for `trade_*` / `shift_claimed` / `open_shifts` / `schedule_published`, never counted in `targetIds`, the cap or the party check; as a caller it is the same 403 - and never one of Prompt 19's scheduler-linked `trade_applied` copies either. Prompt 30 (phone push, v12 - deployed 2026-10-03 16:37:59 UTC): GET `?vapid=public` - the public key only, no auth (no other GET is served: 405); POST `?push=test` - any GoTrue-verified session (viewer, follower, APP and the office included - it is answered before the role read), its own devices only, no body read; every other POST is judged by the gate above exactly as before, and its push goes only to the people its e-mail is resolved for (before their e-mail flags; each on his own `*_push` switch) |
| daily-reminder | OFF | `x-cron-secret` == `CRON_SECRET`, fail closed (constant-time compare since Prompt 16 B5) |
| east-feed-refresh | OFF (must stay OFF - the cron's pg_net call carries no JWT; a gateway 401 FAILs verify-rls 20i) | `x-cron-secret` == `CRON_SECRET`, fail closed, before the method, the body or any read (the `@cronSecret` block, byte-identical to daily-reminder's and office-notifications'); no CORS; v1 deployed 2026-10-20 01:42:59 UTC; v2 (the PGRST303 retry - the gate unchanged) since 2026-10-27 03:30:13 UTC |

Gotcha carried over from Davenport: a DASHBOARD deploy re-enables "Verify JWT"
for that function. Always deploy from the CLI, and after any deploy re-run the
calendar-sync check in section 5.

After deploying, follow the Davenport convention: download the deployed copy back,
`supabase functions download <slug> --workdir $wd --project-ref bzhsroegtagqhutbnsrp --use-api`,
and byte-compare it with the repo copy (`fc.exe` / `cmp`, or the two sha256) so the repo stays the
source of truth. `--use-api` unbundles on the server; without it the CLI unbundles in a local Docker
container, and the new laptop has no Docker. The download writes over
`$wd\supabase\functions\<slug>\index.ts`, the copy that was just uploaded - so remove the uploaded copy first:
a download that wrote nothing (or wrote somewhere else) then fails the compare on a missing file instead
of passing it on the uploaded one.

### Deploy record - push reminders (revision z) - DEPLOYED 2026-10-22 23:18:10 UTC by Faraz (v9 -> v10)

**Observed (Faraz, 2026-10-22 - the evening, Central time; PowerShell, then the SQL editor; Supabase CLI
2.120.0; pasted back), after `apply-push-followups.sh` (the database half, applied 2026-10-22 04:33:15Z - step 1) and with the client
live since 2026.10.20b (step 2): steps 3 and 4 done, the first live push NOT observed yet.** Step 3: the first `functions list`
(before) was not pasted. The backup: `Remove-Item` of the workdir copy, `supabase functions download daily-reminder --use-api`,
`Copy-Item` to `backup-daily-reminder-v9\index.ts`, its hash `030a1366e7d31feb6665034687c2bc3c4e142c136b936841a998342cf85df1b6` -
the expected v9 hash (the Prompt 26 file at `325b1e1`), so the backup holds the live v9. The upload: `Copy-Item` of the repo's
`edge-functions/daily-reminder/index.ts` into the `supa-silvis` workdir, its hash
`e7a345dab1b6ec2e68db2ed370c439a61a79484cec0078947bc582d2de22e82b` - the repo file's (the record step re-hashed it at main `67b9d4e`;
unchanged since revision z's `25ad475`; a comparison with apply-scripts' `SHA256SUMS.txt` line is not in the paste). The deploy line
as planned (the workdir on the line, `--no-verify-jwt --use-api`); its own output was not pasted. `functions list` after (CLI
2.120.0): `daily-reminder` **v10 ACTIVE (2026-10-22 23:18:10)**; `calendar-sync` v7 (2026-09-25 13:20:14), `office-notifications` v6
(2026-09-24 07:52:16), `send-notification` v12 (2026-10-03 16:37:59) and `east-feed-refresh` v1 (2026-10-20 01:42:59), all ACTIVE -
each as at its last listing (the records below). The re-download's hash read `e7a345da...` again (the paste showed that `Get-FileHash` line and its result; that it followed the second
`Remove-Item` and the download is the order of step 3's block below, not shown in the paste) - if it did, the source the project
serves is byte-identical to the repo file; the list's v10 at 23:18:10 shows the deploy ran either way. The POST without a secret ->
`401`. Step 4, the dryRun through pg_net in the SQL editor (step 4's statement: the Vault secret, the body `{"dryRun":true}`), read
back (the columns of step 4's query): `status_code` 200, created 2026-10-23 00:18:57.97322+00 (19:18 CDT on 10/22 - not a reminder
hour, so nobody composed), `push`:

```
{"tags": ["silvis-reminder-20261023-primary", "silvis-reminder-20261023-backup"], "error": null, "dry_run": true, "results": [], "composed": 0, "followers": [], "devices_found": 0, "skipped_pref_off": 0, "skipped_no_device": 0}
```

`error` null: the VAPID pair imports - push is configured; one tag per role on call tomorrow (10/23), primary first; `results` and
`followers` empty, `composed` 0: nobody on call on 10/23 (nor a follower of theirs) has reminder hour 19, so nobody was planned and no device was counted. NOT observed
yet: the first live reminder push - the hourly job `silvis-daily-reminder-hourly` at the first matching reminder hour (17:00 Central
by default - so most likely 2026-10-23): its pg_net response row carries `push` (`sent`, `failed`, `removed`, the roster ids and follower tags)
and the function log one `[daily-reminder] push: tags=... sent=...` line - Faraz's to paste; it gets its own line here. Until then
no live push of this function has been observed: what stands is the backup's hash, the byte-compare, the 401 and the dryRun's `push`.

The source's own header still reads `v10 on base v9 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose:
the repo copy stays byte-identical to the deployed v10 (sha256 `e7a345da...`, pinned there since this record step), and that wording
flips, with its pin, at the next source change.

*As prepared (2026-10-20 - Claude Code, from the push follow-ups report's decisions D8-D17; Faraz's go "finish the backlog"; kept as
the plan, each step with its Done or NOT observed note):*

Source `edge-functions/daily-reminder/index.ts` (its header's "PHONE PUSH" paragraph says what changes). One function changes:
`daily-reminder`, listed v9 since the 10/3 key rotation - the Prompt 26 code deployed 2026-10-01 04:11:46 UTC from `325b1e1`, the
repo file unchanged from then until this change (its sha256 then
`030a1366e7d31feb6665034687c2bc3c4e142c136b936841a998342cf85df1b6`). This deploy lists one version above whatever `functions list`
reads then (v10 while it reads v9; every `secrets set` re-versions all five functions). All three of
its modes are in that one file, so the deploy carries the Monday open-shifts and the daily offers jobs too - their code does not change
(test/edge-functions.test.js pins that neither mode pushes). `send-notification` stays the deployed v12 (its source is unchanged, so its
header's Prompt 30 wording keeps waiting for its next source change - report A, D1); `calendar-sync`, `office-notifications` and
`east-feed-refresh` are untouched and are NOT redeployed. No new secret: the three VAPID secrets `setup-push-keys.sh` set on 2026-10-03
are project-wide, so the function reads them as deployed - nothing to set, nothing re-versioned by this step.

What changes (D8-D14): in the hourly default mode, after the follower e-mails and in its own try (a push failure never changes the
e-mail answer), the day-before reminder also goes to the phones of the person on call tomorrow at HIS reminder hour
(`reminder_hour_central`, else 17 - the e-mail's hour, D11) and of every follower of that surgeon at HIS OWN hour (one notice per
followed surgeon on call, D13), on the one switch `shift_reminders_push` (revision z's column; only an explicit false is off, D10) -
whatever the e-mail switch or address (D12). The words (D14): "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 -
backup Khan." under "Silvis Call"; a follower reads the e-mail's line under "Silvis Call (following Dr. X)"; tag
`silvis-reminder-<yyyymmdd>-<role>`, a tap opens My schedule. 404 / 410 deletes the device row; any other failure bumps `fail_count`
(never deleted, never retried - the 10/3 rule). The answer gains `push` (counts, roster ids, follower tags and the notification tags -
never an endpoint, a key or the words); `push.error` reads `push not configured` without the VAPID secrets and `push_subscriptions
unavailable: HTTP 404 ...` without the table. The modes `open-shifts` and `offers` do not push (D8).

ORDER (D16, Faraz's, one step at a time - the expected result in brackets):

1. The database first - `apply-push-followups.sh` (the private apply-scripts folder; revision z,
   `sql/migrations/2026-10-20-push-followups.sql`: `replace_push_subscription` and the column `shift_reminders_push`) - its steps in
   the order the migration header and `docs/SCHEMA-REVIEW.md` "The order" give them: the pre-check, probe BEFORE (PROBE_SETUP), the
   Prompt 30 probe BEFORE (its 51 cases), APPLY, the gate after, probe AFTER (its 46 cases), the Prompt 30 probe AFTER (the same 51),
   the paste-back - then its record step (`docs/SCHEMA-REVIEW.md` "2026-10-20 - phone push follow-ups (revision z)"). On its own
   the apply changes nothing for anyone: today's client never names the function or the column, and v9 never pushes. The new client reads a missing function / column as
   "unavailable" (either order is safe for it); v10 does NOT - it reads a missing key as on - so this deploy never goes before the apply.
   Done: applied 2026-10-22 04:33:15Z (log `apply-push-followups-20261022T043032Z.log`, `APPLIED AND VERIFIED`, after a `--dry-run` at
   04:27Z that applied nothing) and recorded (`docs/SCHEMA-REVIEW.md` "2026-10-20 - phone push follow-ups (revision z)") - the function and
   the column exist since, every existing prefs row reads on (2 of 2), probe AFTER 46 / 46, leftover 0, the Prompt 30 probe's 51 cases
   the same before and after. As run, the client had shipped first (step 2), so the apply turned its half on: the re-arm and Enable
   save through the wrapper, and the third switch shows on the client's next read of the column (not observed in the app by the record
   step); v9 still never pushes.
2. The client - shipped first: live since 2026.10.20b (built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date),
   about 25 hours before the apply, and it fell back until the apply (the missing
   function and column read as "unavailable": the plain save, no third switch). Since the apply its own probe reads the column, and the
   third phone switch "Reminder the day before my call" (a follower: "... their call") appears beside the two live ones - so everyone
   can turn the reminder push off BEFORE the first one goes out. D10's consequence: the column defaults to on, so from step 3's deploy
   every on-call person with phone notifications on gets the reminder at his hour - tell the group first (Faraz's next step).
3. THIS deploy, LAST (D16): the hourly job `silvis-daily-reminder-hourly` (`0 * * * *`) sends the first push within the hour that
   matches someone's reminder hour. Windows PowerShell, one line at a time, each line complete on its own (no `$wd`), every supabase
   line with the Silvis-linked `supa-silvis` workdir on it (a line without `--workdir` walks up to the Davenport-linked folder); the
   source is the main clone's file at the commit that carries revision z; `--use-api` deploys and downloads without Docker. The public
   repo names the folders through `$env:USERPROFILE` (no user name here).
   ```powershell
   supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis"
   New-Item -ItemType Directory -Force "$env:USERPROFILE\projects\supa-silvis\backup-daily-reminder-v9" | Out-Null
   Remove-Item "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts" -ErrorAction SilentlyContinue
   supabase functions download daily-reminder --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --use-api
   Copy-Item "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts" "$env:USERPROFILE\projects\supa-silvis\backup-daily-reminder-v9\index.ts" -Force
   (Get-FileHash "$env:USERPROFILE\projects\supa-silvis\backup-daily-reminder-v9\index.ts" -Algorithm SHA256).Hash.ToLower()
   Copy-Item "$env:USERPROFILE\projects\Silvis-Call-Schedule\edge-functions\daily-reminder\index.ts" "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts" -Force
   (Get-FileHash "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts" -Algorithm SHA256).Hash.ToLower()
   supabase functions deploy daily-reminder --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --no-verify-jwt --use-api
   supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis"
   Remove-Item "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts"
   supabase functions download daily-reminder --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --use-api
   (Get-FileHash "$env:USERPROFILE\projects\supa-silvis\supabase\functions\daily-reminder\index.ts" -Algorithm SHA256).Hash.ToLower()
   curl.exe -s -o NUL -w "%{http_code}" -X POST "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder"
   ```
   [The first list: the five live functions ACTIVE, `daily-reminder` v9 (2026-10-01 04:11:46). The backup: the first `Remove-Item`
   clears any older workdir copy, so the backup holds only what the download wrote - the live code; its hash `030a1366...` (above; if it
   differs, compare it CRLF-normalised, as Prompt 26's record did - any other difference: stop, nothing is deployed yet). The second hash:
   exactly the `push-followups/edge-functions/daily-reminder/index.ts` line of apply-scripts' `SHA256SUMS.txt` - anything else, stop
   before the deploy. Then `daily-reminder` one version up, ACTIVE, the other four unchanged (versions and times). The second
   `Remove-Item` takes the uploaded copy away, so the last hash can only read what the download wrote - the source the project now
   serves: that same `SHA256SUMS.txt` line again (a missing file or another hash: the function is deployed - stop, do not deploy again,
   and paste the download's output back). Then `401` - the gate, nothing read.] The first hash proves the backup, the second the
   source that was uploaded, the third the source the project serves. Done: 2026-10-22 - v10 at 23:18:10 UTC, the backup `030a1366...`,
   the upload and the re-download both `e7a345da...` (the repo file's; the re-download's order as listed here, not shown in the paste), `401` (observed above; the first list and the deploy's own
   output were not pasted).
4. The dryRun, through pg_net in the SQL editor (nothing is sent or written; the device count reads `select=id,profile_id` - no
   endpoint):
   ```sql
   select net.http_post(
     url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
     headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
       coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
     body := '{"dryRun":true}'::jsonb,
     timeout_milliseconds := 60000);
   -- pg_net answers asynchronously: wait 20-30 s, then
   select status_code, created, content::jsonb -> 'push' as push from net._http_response where content::text like '{"date_tomorrow":"%","current_hour":%,"dry_run":true,%' order by created desc limit 1;
   ```
   [`200` and `push` `{"tags": ["silvis-reminder-<yyyymmdd>-primary", "silvis-reminder-<yyyymmdd>-backup"], "error": null, "dry_run": true, ...}`
   - jsonb's own key order (shorter keys first, so `tags` and `error` print before `dry_run`), one tag per role on call tomorrow
   (`<yyyymmdd>` = the answer's `date_tomorrow` without its dashes; primary first; a day with one role filled has that role's tag alone):
   the dryRun always imports the VAPID pair, so `error` null says push is configured at any hour; `"error": "push not configured"` (and
   no `tags`) - the secrets are missing or malformed (settle it first). Run at a reminder hour (17:00 Central, the default) it also lists who would
   be pushed (`dry_run_composed`) and `devices_found`. The filter is the dryRun's own answer - its first three keys `date_tomorrow`,
   `current_hour`, `dry_run` with `"dry_run":true`; the hourly job's live answers (`"dry_run":false`) never match, so a :00 run inside
   the wait never stands in for it. No row: the answer has not landed yet (wait and re-run the read), or tomorrow has no
   `schedule_days` row (`{"message":"no schedule row for tomorrow",...}`) or nobody on call (no `dry_run` key) - both answer as before,
   with no `push` key; read those with `select status_code, created, left(content::text, 200) from net._http_response order by created
   desc limit 3;`.] Done: 2026-10-23 00:18:57Z (19:18 CDT on 10/22) - `200`, `push` with the two tags of 10/23 and `error` null; not a
   reminder hour, so nobody composed and `devices_found` read 0 (observed above).
5. Paste back; the record step fills this record (the versions and times, the three hashes, the 401, the dryRun's `push`), moves its
   heading to DEPLOYED, adds a sha256 pin of the deployed source to `test/edge-functions.test.js` (as the Part A and Prompt 30 records
   did) and words `docs/ONBOARDING.md`'s phone lines live (the day-before reminder reaches the phone - on by default, at the hour set
   under Email; the third switch turns it off). Then the first live push is the cron's own run at the first matching hour: its pg_net
   response row carries `push` (`sent`, `failed`, `removed`, the roster ids and follower tags), and the function log one
   `[daily-reminder] push: tags=... sent=...` line. Done: the record step, 2026-10-22 (this record, the sha256 pin, ONBOARDING's
   phone lines); the first live push NOT observed yet (above).

Rollback - in reverse (D16): redeploy the backed-up v9 FIRST (`Copy-Item` the `backup-daily-reminder-v9\index.ts` copy over the workdir
copy, then step 3's deploy line, then `functions list`), then the SQL rollback (revision z's header gives the column's and the
function's own lines). Never the other way round: with the column dropped while v10 still runs, a missing key reads as on and the
function would push with no switch to stop it. The client needs nothing - a missing function / column reads as "unavailable" (the
third switch hides, Enable and the re-arm fall back to the plain save). Section 7.

### Deploy record - Prompt 31 Part A (east-feed-refresh, the daily East feed refresh) - DEPLOYED 2026-10-20 01:42:59 UTC by Faraz (v1)

**Observed (Faraz, 2026-10-20 UTC - the evening of 10/19 Central; Windows PowerShell, one line at a time, then the SQL editor;
Supabase CLI 2.120.0; pasted back), after `apply-east-vacations.sh` (revision x, applied 2026-10-19 22:53:18Z): steps 3, 4 and 5
done, step 6 NOT observed yet.** Step 3: `functions list` before: `calendar-sync` v7 (2026-09-25 13:20:14), `office-notifications`
v6 (2026-09-24 07:52:16), `send-notification` v12 (2026-10-03 16:37:59), `daily-reminder` v9 (2026-10-01 04:11:46), all ACTIVE -
each as at its last listing (Prompt 30's record below). The file was copied from the main clone at main `477936d`, not from the
`silvis-p31a` worktree the plan names - the same bytes: the copy's sha256
`ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0` = the `east-vacations/edge-functions/east-feed-refresh/index.ts`
line of apply-scripts' `SHA256SUMS.txt` = `edge-functions/east-feed-refresh/index.ts` at `477936d` (its last change `ff0f0f9`; the
same bytes at the Part A merge `80c2c2b`). The deploy line as planned (the workdir on the line, `--no-verify-jwt --use-api`) ->
`Deployed Functions on project bzhsroegtagqhutbnsrp: east-feed-refresh`. `functions list` after: `east-feed-refresh` **v1 ACTIVE
(2026-10-20 01:42:59)**, the other four unchanged (versions and times). The uploaded copy removed, the download (`--use-api`) wrote
the function's `index.ts` back into the workdir and the second hash read `ff717c93...` again: the source the project serves is
byte-identical to the repo file. The unauthenticated `curl.exe` POST -> `401`. Then 20i, from the main clone at `477936d` (its
`scripts/verify-rls.sh` the Part A database record step's bytes, sha256
`13a4a982d76345948731a339a4e024b10a76ad2d197e31e034f82185526b0180`, sections 1-20), through Git's `bash.exe` from PowerShell with
`$env:SILVIS_WORKDIR` (the `supa-silvis` workdir) and `$env:SILVIS_EAST_REFRESH_DEPLOYED="1"` - not Git Bash at a worktree's root,
as the plan reads: every section ran, every graded check PASS, `RESULT: 535 passed, 0 failed` (the apply's 533 + 20i's two; section
20 64 / 0 - 20a-20d and 20h `HTTP 401` `42501`, the probe's 56 cases PASS, leftover count 0; 19i's two PASS; the SKIP lines 3
(`SILVIS_JWT`), 6 (`SILVIS_SURGEON_JWT`), 7c-7e, 8c / 8d, 9d, 14c, 18e, 19f and 20e). 20i's four lines, verbatim:

```
   20i unauthenticated POST east-feed-refresh: HTTP 401  body: {"error":"unauthorized"}
PASS  east-feed-refresh refuses an unauthenticated POST (401 {"error":"unauthorized"} - its own x-cron-secret gate, nothing read)
   20i POST east-feed-refresh with a wrong x-cron-secret: HTTP 401  body: {"error":"unauthorized"}
PASS  east-feed-refresh refuses a wrong x-cron-secret (401 {"error":"unauthorized"} - the gate compares the secret, nothing read)
```

535 is that script's count; `scripts/verify-rls.sh` since `d48e010` (revision y's record step) adds section 21, which this run did
not include. Step 4, the dryRun proof through pg_net in the SQL editor (the step's statement: the secret from Vault, the body
`{"dryRun":true}`, `timeout_milliseconds := 60000`), read back with
`select id, status_code, created, left(content::text, 400) as content from net._http_response where content::text like '{"dryRun":true%' order by created desc limit 1;`:
row 717, `status_code` 200, created 2026-10-20 01:55:53Z, the content's first 400 characters
`{"dryRun":true,"ok":true,"error":null,"errors":[],"failed":false,"source":"cron","today":"2026-10-19","from":"2026-09-21","to":"2027-04-19","weeks":22,"coverage":{"from":"2026-09-21","to":"2027-02-21"},"forecastRowsDeleted":null,"forecastDeleteError":null,"vacations":{"codes":["FAK"],"ranges":9,"to":"2028-04-24","rewrittenWeeks":0,"unresolved":[],"error":null,"trusted":true,"guard":[]},"reviewRese`
- only those were read; the rest, the `"would"` part (what a live run writes), was not pasted and is not recorded here (by design
a dry run writes nothing - the source; no read-back checked it). Step 5: section 4's `silvis-east-feed-daily` statement in the SQL
editor (after step 4; the minute is not in the paste), then `select jobid, jobname, schedule, active from cron.job;` -> five rows,
all `true`: 1 `silvis-daily-reminder-hourly` `0 * * * *`, 2 `silvis-office-digest-weekly` `0 11 * * 1`, 3 `silvis-offers-daily`
`0 13 * * *`, 5 `silvis-open-shifts-weekly` `0 12 * * 1`, 8 `silvis-east-feed-daily` `30 10 * * *`. Step 6 - NOT observed yet: the
first scheduled run is 2026-10-20 10:30 UTC (05:30 CDT); its `east.refresh` audit row (`actor_id` `cron`) - Setup > East feed, or
step 6's `audit_log` read - is Faraz's to paste, and gets its own line here. Until then no live run of the function has been
observed: what stands is the gate (20i), the byte-compare and the dryRun's first 400 characters.

Since the deploy's record step a plain `bash scripts/verify-rls.sh` grades 20i on every run (`SILVIS_EAST_REFRESH_DEPLOYED` is gone),
as 19i since Prompt 30's record step. The source's own header still reads `NOT DEPLOYED` (pinned in `test/edge-functions.test.js`) on
purpose: the repo copy stays byte-identical to the deployed v1 (sha256 `ff717c93...`), and that wording flips, with its pin, at the
next source change.

**Observed - step 6, the first scheduled run (2026-10-20 10:30 UTC, 05:30 CDT; read the same morning):** Faraz, in the SQL editor,
step 6's read with its columns named,
`select created_at, detail->>'ok' as ok, detail->>'summary' as summary from audit_log where action = 'east.refresh' and actor_id = 'cron' order by created_at desc limit 3;`
-> one row: `created_at` 2026-10-20 10:30:08.262041+00, `ok` `true`, `summary` "Server refresh of the East feed (cron): 22 published
week(s) between 2026-09-21 and 2027-04-19; 0 forecast row(s) inside the published coverage deleted; 9 East vacation range(s) for FAK
through 2028-04-24; 38 more published week(s) cached (2025-10-20..2029-10-15)" - the only `east.refresh` row with `actor_id`
`cron`, so the dryRun of 01:55:53Z wrote none (as designed). Then Claude Code, read-only: an anonymous REST read of `east_feed`
(anon-readable; the public anon key in `config.js`) - 60 rows, first week 2025-12-29, last 2027-02-15, the 22 published
weeks of the main window (2026-09-21 .. 2027-02-15) with `fetched_at` 2026-10-20 10:30:06.524Z and the other 38 (2025-12-29 ..
2026-09-14) with 10:30:07.546Z - the summary's 22 + 38; the Part A pre-check before the 10/19 apply had read 60 rows, the same first
and last weeks and a latest `fetched_at` of 2026-10-15 03:07:29Z (`docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"). Not
observed: whether a review was reset (the summary names none; `east_vacation_reviews`, not anon-readable, was not read) and the
run's `errors` list (the read took `ok` and the summary only; by the source `ok` is `true` only when `errors` is empty).

*As prepared (10/16-10/19; kept as the plan, each step with its Done or NOT observed note):*

Source `edge-functions/east-feed-refresh/index.ts`, a new slug (nothing to back up; its header says what one run
does). No new secret: `CRON_SECRET` is the one the live jobs use, and `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are
injected. It is the in-app Refresh from Davenport, unattended: the same windows (`eastRefreshWindows`, mirrored in
UTC), the same write plan, the same order (the `east_feed` upsert, the `east_forecast` prune inside the published
coverage, the review reset through `east_vacation_reset_stale`, the weeks outside the window, ONE `east.refresh` audit
row with `actor_id` `cron`), never a delete of a cached week. `test/edge-functions.test.js` runs the real handler
against a fake Silvis and a fake other project, and pins the UTC mirror against `east-feed.js` by behaviour under six
time zones.

The order (Faraz, one step at a time; the expected result in brackets):

1. The database first - `apply-east-vacations.sh` (revision x, `sql/migrations/2026-10-14-east-vacations.sql`), then
   its record step. The function calls three of its functions - `east_vacation_reset_stale`,
   `silvis_derived_vacations` and `silvis_vacation_short_days` - so before the apply a live run answers ok:false with
   each call's 404 in `errors`, and no review is reset. Done: applied 2026-10-19 22:53:18Z and recorded (`docs/SCHEMA-REVIEW.md`
   "2026-10-14 - East vacations") - the three functions exist since.
2. The Part A client, on Faraz's go (Setup > East feed then shows the server refresh's audit rows). The function does
   not depend on it. Done: live since 2026.10.18b (2026-10-18), before the apply.
3. Deploy - Windows PowerShell, one line at a time, each line complete on its own (no `$wd`: a variable set in another
   window is empty and would shift the flags). The workdir is the Silvis-linked `supa-silvis` folder under Faraz's
   user profile (set up with `supabase init --workdir`, then `supabase link --project-ref bzhsroegtagqhutbnsrp --workdir`;
   a supabase line without `--workdir` walks up from the current folder to the Davenport-linked one, so every line here
   carries it). The file comes from the Part A worktree `silvis-p31a` beside it, at the commit apply-scripts'
   `SHA256SUMS.txt` names; `--use-api` deploys and downloads without Docker. The public repo names the folders through
   `$env:USERPROFILE` (no user name here); the private apply-scripts README gives the same lines with the literal paths.
   ```powershell
   supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis"
   New-Item -ItemType Directory -Force "$env:USERPROFILE\projects\supa-silvis\supabase\functions\east-feed-refresh" | Out-Null
   Copy-Item "$env:USERPROFILE\projects\silvis-p31a\edge-functions\east-feed-refresh\index.ts" "$env:USERPROFILE\projects\supa-silvis\supabase\functions\east-feed-refresh\index.ts" -Force
   (Get-FileHash "$env:USERPROFILE\projects\supa-silvis\supabase\functions\east-feed-refresh\index.ts" -Algorithm SHA256).Hash.ToLower()
   supabase functions deploy east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --no-verify-jwt --use-api
   supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis"
   Remove-Item "$env:USERPROFILE\projects\supa-silvis\supabase\functions\east-feed-refresh\index.ts"
   supabase functions download east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --use-api
   (Get-FileHash "$env:USERPROFILE\projects\supa-silvis\supabase\functions\east-feed-refresh\index.ts" -Algorithm SHA256).Hash.ToLower()
   curl.exe -s -o NUL -w "%{http_code}" -X POST "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh"
   ```
   [The first list: the four live functions, ACTIVE. The first hash: exactly the `east-vacations/edge-functions/east-feed-refresh/index.ts`
   line of apply-scripts' `SHA256SUMS.txt` - anything else, stop before the deploy. Then `east-feed-refresh` v1
   ACTIVE, the other four unchanged. The `Remove-Item` takes the uploaded copy away, so the second hash can only read
   what the download wrote - the source the project now serves. The second hash: that same `SHA256SUMS.txt` line again
   (a missing file or another hash: the function is deployed - stop, do not deploy again, and paste the download's
   output back). Then `401` - the gate, nothing read.] A new slug: nothing to back up before the deploy, but the deploy
   is still verified - section 3's download-and-compare rule above, without Docker. The first hash proves the source
   that was uploaded, the second the source the project serves.
   Then the gate, graded: `SILVIS_EAST_REFRESH_DEPLOYED=1 bash scripts/verify-rls.sh` in Git Bash at the worktree's root
   [section 20's 20i: two PASS lines - an unauthenticated POST and a wrong `x-cron-secret`, each the function's own `401`
   `{"error":"unauthorized"}` (a `401` with another body is the gateway's JWT check: a deploy without `--no-verify-jwt`,
   which the cron's call - it carries no JWT - would never pass); then `RESULT: <n> passed, 0 failed`]. The `curl.exe`
   line above reads the status only; 20i reads the body too, and keeps reading it on every later run once the record
   step drops the flag (step 6). Done: 2026-10-20, from the main clone at `477936d` (the same bytes): v1 at 01:42:59 UTC, both
   hashes `ff717c93...`, `401`, then 20i's two PASS lines through Git's `bash.exe` from PowerShell (observed above).
4. The dryRun proof, through pg_net in the SQL editor (no cron job needed; nothing is written - no `east_feed` row, no
   prune, no reset, no audit row):
   ```sql
   select net.http_post(
     url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh',
     headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
       coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
     body := '{"dryRun":true}'::jsonb,
     timeout_milliseconds := 60000);
   -- pg_net answers asynchronously: wait 20-30 s, then
   select status_code, left(content::text, 400) from net._http_response order by created desc limit 1;
   ```
   [`200` and content starting `{"dryRun":true,"ok":true,`; its `"would"` names what a live run writes - the
   published weeks of the main window, the weeks outside it, the forecast prune, the reset's `p_from`. `"ok":false`
   names the problem in `"errors"` - settle it before step 5.] Done: 2026-10-20 01:55:53Z - `200`, the content starting
   `{"dryRun":true,"ok":true,`, read back with a filtered query; only its first 400 characters were read, so its `"would"` is not
   recorded (observed above).
5. The cron job `silvis-east-feed-daily` - section 4's statement in the SQL editor, then
   `select jobid, jobname, schedule, active from cron.job;` [five rows]. The first run is the next 10:30 UTC. Done: made
   2026-10-20, after step 4 - five rows, all active, this one jobid 8 (observed above).
6. The next morning: Setup > East feed shows the server refresh (with the Part A client), or in the SQL editor
   `select created_at, detail->>'ok', detail->>'summary' from audit_log where action = 'east.refresh' and actor_id = 'cron' order by created_at desc limit 3;`
   [`true` and "Server refresh of the East feed (cron): N published week(s) ..."]. Paste back; the record step then
   fills this record (versions, times, the proofs, the 20i lines), rewords the sentences about the four functions and
   jobs, and drops `SILVIS_EAST_REFRESH_DEPLOYED` from `scripts/verify-rls.sh`, which then grades 20i on every plain run
   (as 19i since Prompt 30's record step). NOT observed yet: the record step came first (2026-10-20, before the 10:30 UTC run) -
   the flag is dropped (the deploy and 20i's two PASS lines are what dropping it needs), and the morning's audit row gets its own
   line in this record when Faraz pastes it. Done: the first scheduled run, 2026-10-20 10:30 UTC - Faraz's read: one row
   (10:30:08Z), `true` and "Server refresh of the East feed (cron): 22 published week(s) ..." (observed above).

Rollback: section 7.

### Deploy record - Prompt 30 (phone push) - DEPLOYED 2026-10-03 16:37:59 UTC by Faraz (v11 -> v12)

**Observed (Faraz, 2026-10-03, Windows PowerShell; Supabase CLI 2.84.2; pasted back), after `apply-push-notifications.sh` (applied
16:30:43Z) and `setup-push-keys.sh --rotate` (16:35:42Z, public key prefix `BA2H3T2V`):** `functions list` before: `calendar-sync` v7
(2026-09-25 13:20:14), `office-notifications` v6 (2026-09-24 07:52:16), `send-notification` v11 (2026-10-01 04:11:58), `daily-reminder`
v9 (2026-10-01 04:11:46). The live `send-notification` downloaded and backed up to `$wd\backup-send-notification-2026-10-03\index.ts`
(the download + backup pair ran twice - harmless; the backup holds the live code, deployed as v9 on 2026-10-01 and listed v11);
`edge-functions/send-notification/index.ts` at `04c2245` copied into the workdir; `supabase functions deploy send-notification --workdir
$wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` -> `Deployed Functions on project bzhsroegtagqhutbnsrp:
send-notification`. `functions list` after: `send-notification` **v12 (2026-10-03 16:37:59)**, the other three unchanged (versions and
times). `curl.exe -s ".../functions/v1/send-notification?vapid=public"` -> `{"publicKey":"BA2H3T2V..."}` (the key 87 characters, its
prefix the one the rotate printed); an unauthenticated `curl.exe -s -o NUL -w "%{http_code}" -X POST "...?push=test"` -> `401`.
Byte-compare (Claude Code, read-only, after the paste): `supabase functions download send-notification` into the linked workdir, then
`cmp` against `edge-functions/send-notification/index.ts` at `04c2245` -> BYTE-IDENTICAL, sha256
`ab7a6a70dd6d2556af967a57040df64827c3acbf710d13784023d3ed847847fa`. `SILVIS_PUSH_DEPLOYED=1 bash scripts/verify-rls.sh` was not run (19i's two
calls were the two `curl.exe` lines above); since the record step a plain `bash scripts/verify-rls.sh` grades 19i on every run (the
flag is gone). Still to observe: the first real push - Settings > Phone notifications > Send test in the build that ships the Prompt 30
client - and the first real send's `push` counts. The source's own header still reads `v10 on base v9 - prepared, NOT deployed`
(pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v12, and that wording flips,
with its pin, at the next source change (v12, not v10: the two `secrets set` runs of 10/3 had moved the listed version from v9 to v11).

**What a `secrets set` does to `functions list` (observed 10/3):** the version number moves, the update time does not. Every function
read exactly two versions higher than at its last listing, with the same UPDATED_AT - `send-notification` v9 -> v11 and
`daily-reminder` v7 -> v9 (listed 2026-10-01 04:12Z, right after the Prompt 26 deploy), `calendar-sync` v5 -> v7 and
`office-notifications` v4 -> v6 (listed 2026-09-27) - with no deploy in between and the two known `secrets set` runs of 10/3 (the
03:29Z incident's, the 16:35Z rotate); 9/22 showed the same (all four at v2 with their 06:00 deploy times after the 12:56 UTC `secrets
set`). So the earlier wording here stands - every `secrets set` re-versions all four, one version each, no code change - and the
deploy-day reading that neither run changed any listed version (it compared the update times only) is not what the listings show.

*As prepared (10/2-10/3; kept as the plan):*

Faraz 10/2: "Davenport's look, Silvis's own push" - Web Push with VAPID straight from `send-notification`, no OneSignal (the
Davenport app's OneSignal app, its repo and the user-site root worker are never touched). One function changes:
`send-notification` (the live v9 code - `functions list` would read v10 after the 2026-10-03 03:29Z `secrets set` re-versioned
every function (inferred, never listed), v11 after a `--rotate`; this deploy is one above whatever it reads then; `calendar-sync`, `office-notifications` and `daily-reminder` are untouched and are NOT
redeployed - the 6 AM / Monday reminders stay e-mail only, a follow-up *(built 2026-10-20 as revision z's day-before
reminder push, `daily-reminder` v10 - deployed 2026-10-22 23:18:10 UTC: "Deploy record - push reminders (revision z)" above)*). What
changes: every send that has a push switch
(`schedule_updates_push` - publish, manual edit, vacation logged, open shifts, shift taken, offers heads-up / frozen;
`trade_updates_push` - trade proposed / accepted / declined / applied, a give included) also pushes to the devices
(`push_subscriptions`) of the SAME people its e-mail is resolved for - resolved BEFORE their e-mail flags, each on his own
push switch (a missing row or key = on), so e-mail off + push on still pushes and the reverse; the e-mail part of every
answer is unchanged. 404 / 410 deletes the device row; other failures bump `fail_count` / `last_error_at`; no retry loop; a
3xx is a failure, never followed (`redirect: "manual"`). Decided 10/3 (review): a row that keeps failing with anything but
404 / 410 (a 403 after a key rotation, a 400, a 5xx, a timeout) is NEVER deleted automatically - a server-side VAPID
mistake answers 401 / 403 for EVERY device, and an automatic prune would then wipe every device; a device re-enabled after
a `--rotate` drops its old subscription (config.js), whose endpoint then answers 404 / 410 and goes on the next send. A
re-arm after another app's update reset saves a new row beside the dead one (the client holds only a hash); the dead row
goes on the account's next send (404 / 410), and Send test clears it at once. Replacing the row in
`save_push_subscription` itself is a follow-up (a migration change). *(Built 2026-10-20 as revision z's wrapper
`replace_push_subscription` - applied 2026-10-22 04:33:15Z; the re-arm and Enable replace the device's earlier row by its flag's hash, the
plain save while the function is missing - guide section 22.3.)*
The answer gains `push` (counts for every caller; the per-recipient lists `results` / `followers` for an admin / scheduler
only; `push: null` for `test` / `shift_reminder`). Two routes: `GET ?vapid=public` (no auth, the public key only) and
`POST ?push=test` (any verified session, its own devices). No endpoint, key, payload text or address in any answer or log.

ORDER (Faraz's): 1. the database - `apply-push-notifications.sh` (revision w: `push_subscriptions`, the save / delete /
status RPCs, the two `*_push` columns); 2. the keys - `setup-push-keys.sh` (the three VAPID secrets through `--env-file`;
like every `secrets set` it re-versions all four functions, no code change); 3. THIS deploy; 4. paste the results back;
5. Claude Code's record step (this section and `docs/SCHEMA-REVIEW.md`); 6. the client ships on Faraz's go; 7. each user
taps Enable in Settings > Notification settings > Phone notifications. Deployed out of order nothing breaks the e-mail:
before step 1 every send answers `push.error` `push_subscriptions unavailable: HTTP 404 ...`; before step 2, on a project
with no VAPID secrets, `push.error` `push not configured` and both routes 503 (the live project has held a pair since the
10/3 03:29Z incident - a test harness's fake CLI fell through to the real one; `setup-push-keys.sh --rotate` replaces it -
so an out-of-order deploy there answers 200 with that pair's key); under v9 the client's `GET ?vapid=public` reads 405 ("available after the next update").

```powershell
$wd = "<linked dir>"   # the workdir linked with: supabase link --project-ref bzhsroegtagqhutbnsrp
supabase functions list --project-ref bzhsroegtagqhutbnsrp                                          # note send-notification's version (v9, or higher after the keys step re-versioned it)
supabase functions download send-notification --workdir $wd --project-ref bzhsroegtagqhutbnsrp      # backup of the live copy - copy it aside first (edge-functions/deployed-backup-<date>/send-notification/index.ts)
Copy-Item "<your clone>\edge-functions\send-notification\index.ts" "$wd\supabase\functions\send-notification\index.ts" -Force
supabase functions deploy send-notification --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api
supabase functions list --project-ref bzhsroegtagqhutbnsrp                                          # send-notification one version up (v10 if nothing re-versioned it), ACTIVE
curl.exe -s -i "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/send-notification?vapid=public"   # 200, Cache-Control: no-store, {"publicKey":"<87 characters, starting with the 8 setup-push-keys.sh printed>"}
curl.exe -s -o NUL -w "%{http_code}" -X POST "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/send-notification?push=test"   # 401 (no session)
SILVIS_PUSH_DEPLOYED=1 bash scripts/verify-rls.sh                                                   # section 19i green (run from the repo root, Git Bash)
```

Then download it once more and byte-compare with the repo file (`fc.exe /b`), as for every deploy. What to observe, none of
it sends anything: the GET answers exactly one key, `publicKey`, matching `^B[A-Za-z0-9_-]{86}$` and starting with the
prefix `setup-push-keys.sh` printed; the unauthenticated `?push=test` POST answers 401; a scheduler session's
`{"type":"test","targetIds":[]}` still answers `200 {"sent":0,...,"results":[]}` (the empty short circuit, no `push` key).
After the client ships: Settings > Phone notifications > Send test is the first real push (the caller's own devices only),
and the first real send answers `push` `{ sent, failed, removed, skipped_no_device, skipped_pref_off, devices, error: null }`
with the function log line `[push] type=<type> targets=N sent=... failed=... removed=... no_device=... pref_off=...` (a
device that was not sent logs `[push] <roster id | follower id8> device=<row id 8> status=<code> ...`, the answer's URLs
redacted). Rollback: redeploy the backed-up v9 `index.ts` with the same command (the client reads the missing routes as
"unavailable"; the database objects can stay).

| when (UTC) | slug | version before -> after | what changed | proof to observe after the deploy |
|---|---|---|---|---|
| 2026-10-03 16:37:59 (Faraz; after `apply-push-notifications.sh` 16:30:43Z and `setup-push-keys.sh --rotate` 16:35:42Z) | `send-notification` | v11 -> v12 (the v9 code of 2026-10-01 -> the Prompt 30 code at `04c2245`; v11 / v12 because every `secrets set` re-versions; the live copy backed up first to `$wd\backup-send-notification-2026-10-03\index.ts`; the re-download `cmp` BYTE-IDENTICAL, sha256 `ab7a6a70...`) | phone push beside every e-mail send with a push switch (`@webPush` RFC 8291 / 8188 / 8292 block, `@pushPlan` block), `GET ?vapid=public`, `POST ?push=test`, the `push` key in the answer | observed: `GET ?vapid=public` -> `{"publicKey":"BA2H3T2V..."}` (87 characters); unauthenticated `POST ?push=test` -> 401; `functions list` v12, the other three unchanged; since the record step every plain verify-rls run grades 19i |

### Deploy record - Prompt 26 (the heads-up before a freeze: vacations in, painting optional - Faraz 9/30) - deployed 2026-10-01 04:11 UTC by the orchestrator

Deployed from main 325b1e1 (served client 2026.09.30c) with `supabase functions deploy <slug> --workdir <linked dir> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api`, after backing up the live sources (`supabase functions download`; both were byte-identical to main 773dff4, i.e. daily-reminder v6 / send-notification v8). Observed: `daily-reminder` v7 ACTIVE 2026-10-01 04:11:46 UTC and `send-notification` v9 ACTIVE 04:11:58 UTC (`supabase functions list`); a re-download of each is byte-identical to main 325b1e1 (CRLF-normalised `cmp`); an unauthenticated POST answers 401 on both (`{"error":"unauthorized"}` / `{"error":"authentication required"}`). Not observed yet: a dryRun of mode `offers` (it needs the cron secret) - the first real run is the 13:00 UTC cron on the next reminder morning (Mon 11/9 for the 11/23 freeze); check its response then (`reminder: "first"`, every pool surgeon composed / sent, coordinators on the first).

Wording, audience and labels only: no rule, offer, period, schema, RLS or engine change; the `@offerTimeline-mirror`
block (and SQL `offer_status()`) is unchanged, so the cron's dates, the CAS close and the audit row's place are exactly
as today. Deploy BEFORE the first reminder of the Jan 2027 - Jun 2027 period (Mon 11/9, 14 days before the Mon 11/23 freeze).
**Prerequisite (review 9/30) - DONE: the period fold was applied by Faraz 2026-10-01 04:33:12Z** (`docs/SCHEMA-REVIEW.md` 2026-09-30), so the 11/9 heads-up names Jan 2027 - Jun 2027. The note kept for the record:
until it runs the live rows are Jan 2027 (freeze 11/23) and Feb 2027 - Apr 2027 (freeze 12/21), so the 11/9 heads-up would name
"Jan 2027" only and Feb - Apr would get its own heads-up cycle (12/7 with the coordinators, 12/18, close 12/21), with May - Jun 2027
in no period. A dry run on 11/9 should show `reminder: "first"` for `Jan 2027 - Jun 2027`.

| when (UTC) | function | version | what changes | what to observe |
|---|---|---|---|---|
| 2026-10-01 04:11:46 | `daily-reminder` | v6 -> v7 (back up the live v6 first; re-download and `cmp` after) | mode `offers`, reminder day: the heads-up goes to EVERY pool surgeon whatever his offer status (submitted, rules_only, not_started) with a linked account, an address and `schedule_updates_email` on - subject `Silvis call - the <period> schedule is built from your rules on <Mon 11/23>`, body `Before <freeze>, enter your vacations for <period> in the app. If there are days you'd like to work, or can't, paint them too. Otherwise there is nothing to do - the schedule follows your rules.`; the LAST CALL (the smallest of 2+ offsets: 3 days with `[14, 3]`) says the same in one line with the days left (`Silvis call - 3 days left: the <period> schedule is built from your rules on <freeze>`); the office COORDINATORS (role coordinator, unlinked, with an address, their own `schedule_updates_email` - prefs row by `profile_id` - not false) get the first (largest-offset) reminder only, worded for them (`... when one asks you, enter it for them under Time off ...`), answered as `coordinator-<first 8 characters of the account id>`. The remind entry gains `reminder` (`first` / `middle` / `last`), and `coordinators_error` when the coordinator read failed (the surgeons' mail stands). Freeze day: `time_off` is read (service role, the period's range, BEFORE the CAS) and the roll call lists `Painted days` (name - N days), `Added vacations` (name - ranges clipped to the period, M/D-M/D) and `Following their rules` (everyone else) - subject `Silvis call - <period> frozen <freeze>: N surgeon(s) painted days, M added vacations, K following their rules` (surgeons counted); the close entry and the `period.close` audit detail gain `summary` { painted, added_vacations, following_rules } (roster ids only). Frames: `Schedule Heads-up` / CTA `Open the app`, `Period Frozen` / CTA `Open Periods` | an unauthenticated POST -> 401; one pg_net `{"mode":"offers","dryRun":true}` -> 200 (an ordinary morning: every period `"action":"none"`); on 11/9 a dryRun shows `"reminder":"first"` and one `dry_run_composed` per opted-in pool surgeon (any status) plus the coordinators; never an address in the body |
| 2026-10-01 04:11:58 | `send-notification` | v8 -> v9 (back up the live v8 first; re-download and `cmp` after) | the `offers_reminder` / `offers_closed` category frames only: `Schedule Heads-up` / `#13294B` / `Open the app` and `Period Frozen` / `#C2410C` / `Open Periods` (the same as daily-reminder's `OFFERS_REMINDER_FRAME` / `OFFERS_CLOSED_FRAME`); the client still composes the words; the gate, the recipients and the response are unchanged | an unauthenticated POST -> 401; the scheduler's next Periods mail reads the new heading |

### Deploy record - calendar-sync all-day runs (Faraz 2026-09-25: "the calendar looks busy, and 07:00 -> 07:00 shifts draw across two days") - deployed 2026-09-25 13:20:14 UTC by the orchestrator

One function changes; `office-notifications`, `send-notification` and `daily-reminder` are untouched and are NOT
redeployed. No schema, no RLS, no write. The feed becomes ALL-DAY by default: one all-day event per run of consecutive
days (`DTSTART;VALUE=DATE` = the first day, `DTEND;VALUE=DATE` = the day after the last), the exact times in the
description (`07:00 Fri -> 07:00 Mon (Central)`, the arrow is U+2192 in the feed); per surgeon a run is the same role
(`Silvis Primary` / `Silvis Backup`, a Fri-Sun block is one 3-day bar), the group feed a run of the same primary AND
backup (`P Burchett . B Acton`, the dot is a middle dot, U+00B7); `east=1` merges consecutive Davenport days with the
same reason (a service week Mon-Sat is one bar). UIDs `silvis-<start>-<role>@silvis-call` / `silvis-<start>-group@silvis-call`
/ `east-<CODE>-<start>-<reason>@silvis-call`: a run that grows or shrinks at its end updates in place; a new start day
is a new UID (the old event is deleted and the new one added on the subscriber's next refresh). `?timed=1` serves the
v4 format byte-for-byte (one 07:00 -> 07:00 event per day and role, `Silvis Primary Call[ - <Name>]`, UIDs
`silvis-<day>-<role>@silvis-call`, one all-day Davenport event per busy day) - for anyone who prefers it. Subscribers
see their calendar redrawn on the first refresh after the deploy (each run's first-day event updates in place; the
per-day events of its other days drop out; the group feed's per-role UIDs are replaced by the `-group` ones).
Counts computed read-only from the anon-readable rows on 2026-09-25 (window 2026-07-27 .. 2027-10-30) by running the
new `@icsCore` block: group 216 -> 82 events, `?surgeon=FAK` 28 -> 14, `?surgeon=MAB` 43 -> 35, `?surgeon=NF` 45 -> 16,
`?surgeon=FAK&east=1` 55 -> 31 (14 Silvis + 12 Davenport runs from 22 busy days + the 5 away ranges, which are
authenticated-read and inferred as 55 - 28 - 22); `?timed=1` reproduces 216 / 28 / 43 / 45 / 55.

| when (UTC) | slug | version before -> after | what changed | proof (section 5, no mail can result) |
|---|---|---|---|---|
| 2026-09-25 13:20:14 | `calendar-sync` | v4 -> **v5 (deployed 2026-09-25 13:20:14 UTC)** | all-day runs by default (`buildEvents`, `eastIcsEvents` merged runs, `endsOnOrAfter` + a `RUN_LOOKBACK_DAYS = 14` read so a run straddling today-60 that started at most 14 days before it keeps its start day; the description dates a run of 7+ days); the old per-day format behind `?timed=1` (`buildTimedEvents`, `eastIcsDayEvents`, exactly the old window); X-WR-CALNAME, 200 / 404 / 405 unchanged | observed 13:20-13:21 UTC, no auth header, every variant 200 `text/calendar` `BEGIN:VCALENDAR` (tool: before / after bodies kept outside the repo): events before (v4) -> after (v5), all of them all-day after: group 216 -> 82; `?surgeon=FAK` 28 -> 14; `MAB` 43 -> 35; `BDA` 48 -> 35; `AFP` 46 -> 26; `NF` 45 -> 16; `SRK` 6 -> 6; `?surgeon=FAK&east=1` 55 (27 all-day) -> 31 - the lane's predictions exactly. `?timed=1` on all eight equals the v4 body fetched just before the deploy, byte for byte with the per-request DTSTAMP lines ignored (216 / 28 / 43 / 48 / 46 / 45 / 6 / 55). `?surgeon=ZZZ` -> 404; POST -> 405. Live v4 downloaded first (byte-identical to the repo's v4 at a1aee16); after the deploy `functions list` reads v5 (13:20:14) and the downloaded copy is byte-identical to this commit's `index.ts` |

### Deploy record - Prompt 19 S3 (give a day: the applied give is mailed to the scheduler too) - deployed 2026-09-25 05:36:23 UTC by the orchestrator

One function changes; `calendar-sync`, `office-notifications` and `daily-reminder` are untouched and are NOT
redeployed. No schema, no RLS. Order: deploy v7 BEFORE the Prompt 19 client push - v7 accepts everything v6 accepts
(the widening is additive), but under v6 the give's `trade_applied` mail (targetIds [from, to, scheduler]) is refused
403 as a whole, so the two parties would get no mail either (the in-app rows are written regardless). Read
`supabase functions list` first, back the live copy up with `download`, byte-compare after (the same commands as
below, for `send-notification` alone).

| when (UTC) | slug | version before -> after | what changed | proof (section 5, no mail can result) |
|---|---|---|---|---|
| 2026-09-25 05:36:23 | `send-notification` | v6 -> v7 (deployed 2026-09-25 05:36:23 UTC; live v6 backed up first, byte-identical to the repo's v6; observed 05:36 UTC: no session -> 401, an invalid token -> 401) | `trade_applied` only: scheduler-linked ids may ride beside the row's two parties (`tradeExtraIds` -> `tradePartyCheck`'s third argument), consulted only when the targets name an id beyond the two parties (`tradeNamesOthers` - an admin / scheduler caller reads the list there, so a v6-shaped send never depends on that read); a surgeon sender must be one of the row's parties (`tradePartyCheck`'s fourth argument, 403 `the sender must be a party to the trade`) and may name at most the two parties besides the schedulers; every v6 refusal is kept. Prompt 19 S4 (same pending v7): a give's mail carries `data.kind` `give` and its frame heading (and default subject) reads `Day Offered` / `Give Accepted` / `Give Declined` / `Give Applied` instead of `Shift Trade ...` (`frameTitle`, the `@giveFrame` block; cosmetic - the gate never reads kind, v6 ignores the key) | to observe after the deploy (section 5, Prompt 19 lines): `trade_applied` naming a real row's two parties plus a NON-scheduler surgeon -> 403 `targetIds may add only scheduler-linked ids to the trade's two parties`; `trade_applied` naming one party plus the scheduler -> 403 `targetIds must include both of the trade's parties`; `trade_proposed` naming the two parties plus the scheduler -> 403 `targetIds must be exactly the trade's two parties` (unchanged); anon -> 401 as before. The allow path (the two parties + the scheduler) sends real mail - it is observed on the first accepted give: the function log line `type=trade_applied targets=<from>,<to>,<scheduler id>` and `sent` = the opted-in recipients; the S4 heading is seen on that same first give mail (a `Give Applied` frame, not `Shift Trade Applied`) |

### Deploy record - calendar-sync without the day note (Faraz 2026-09-25) - deployed 2026-09-25 11:37:21 UTC by the orchestrator

Event descriptions carry Primary / Backup / Shift only: the day's internal note (e.g. `seed: office-er-call-panels-...`,
`open (9/22)`) is no longer read or written (the app's own .ics download drops it the same way). Live v3 downloaded first
(byte-identical to the repo's v3), then deployed with `--no-verify-jwt`.

| when (UTC) | slug | version before -> after | what changed | proof |
|---|---|---|---|---|
| 2026-09-25 11:37:21 | `calendar-sync` | v3 -> v4 (deployed 2026-09-25 11:37:21 UTC) | `buildEvents` no longer appends `Note: <note>`; the schedule_days read no longer selects `note` | observed 11:38 UTC, unauthenticated GET: group feed 200 / `BEGIN:VCALENDAR` / 216 events, `?surgeon=FAK` 200 / 28 events (as before), `?surgeon=FAK&east=1` 200 / 55 events, `?surgeon=MAB` 200 / 43 events - 0 note lines in all four (12 in the `?surgeon=FAK` feed before the deploy) |

### Deploy record - Prompt 20 F3 (followers: what a follower gets, 2026-09-24) - deployed 2026-09-27 00:46 UTC by the orchestrator (the 24-hour gate, run by hand)

Two functions change; `calendar-sync` and `office-notifications` are untouched and are NOT redeployed. No function
writes anything new. ORDER: revision o (`sql/migrations/2026-09-24-followers.sql`, report-first, applied by the
orchestrator after Faraz's go - `user_profiles.follows` + `notification_preferences.profile_id`) and the client build
that carries it FIRST; then these two. Both functions read the follower accounts with `select=*` and match the prefs rows
by `profile_id` in code, so a deploy BEFORE revision o is harmless (no `follows` key -> no follower, never a 400) - it
just adds nobody. Back each function up with `download` first; byte-compare after. `send-notification`'s base is
Prompt 19's v7 (deployed 2026-09-25 05:36 UTC, record above): this branch was rebased onto it and its source is v7 plus the
followers block (the `tradeExtraIds` widening and the give headings kept), so its next version is v8; `daily-reminder`'s is v5 -> v6.
Both ship in ONE rollout with revision o and the member return-leg follow-up (Faraz 9/25): push -> min_version bump -> 24 h
and every heartbeat on that build -> both migrations -> these two deploys.

PRECONDITION (review F3; met by Prompt 20 R2): a follower changes or stops his own mail with his own switches - Settings >
Notification settings gives him the three switches and the reminder hour, saved to his `notification_preferences` row by `profile_id` (`POST
?on_conflict=profile_id`, through the `prefs_own` profile_id path revision o adds), and the follower e-mails' footers say
"... use Notification settings under Settings in the app" (F3's said "ask the scheduler"). The switches work only once
revision o is applied (before it the card says "Follower settings are available after the next update" and writes
nothing) - so the order stays: the client build, revision o, then these two. If the switches are not on the live build,
do not deploy.

Decisions (Faraz 9/25): followers **do** get the publish e-mail - `schedule_published` stays in `FOLLOWER_SEND_TYPES`;
the database pin that stops a profile from choosing whom it follows stays (`user_profiles_self_insert` `follows = '[]'`, the
self-update pin); a role change away from viewer / coordinator keeps clearing `follows`. The PRECONDITION above is met by the
follower's own prefs editor (the three switches and the reminder hour, saved by `profile_id` - Prompt 20 R2), built on this branch for the same push. These two deploys
are the last step of ONE rollout with revision o and the member return-leg follow-up (push -> min_version bump -> 24 h with every
heartbeat on that build -> both migrations -> `send-notification` v8 + `daily-reminder` v6).

Whose followers a send reaches (review F3, `followerUniverse`): the notice's own parties, never a scheduler copy - a
`trade_*` the trade row's two parties, `shift_claimed` the claimer (not the scheduler-linked copies in `targetIds`, and
not Prompt 19's scheduler-linked `trade_applied` copies), a targeted `open_shifts` its `targetIds`; a broadcast
(`open_shifts` or `schedule_published` without `targetIds`) reaches every follower, whether or not the surgeon he follows
has a linked account. `schedule_published` is added because the publish broadcast goes to LINKED persons only, so a
follower (person_id null) was never in it.

Deployed 2026-09-27 as the gate's last step, after both migrations were applied and verified (return leg 00:43:01 UTC, revision
o 00:43:54 UTC, `scripts/verify-rls.sh` 192 passed / 0 failed - docs/SCHEMA-REVIEW.md). `functions list` before: `send-notification`
v7 (2026-09-25 05:36:23), `daily-reminder` v5 (2026-09-24 03:20:24). Both live copies downloaded first as the rollback backups
(38 499 / 60 682 bytes; byte-identical to `edge-functions/<slug>/index.ts` at `6f62a34` / `893cbb5`, the repo's v7 / v5). The two
staged sources were `cmp`-identical to `edge-functions/<slug>/index.ts` at `33e529d` (unchanged since) and differed from the live
copies; each was deployed on its own with `--no-verify-jwt` (exit 0). `functions list` after: `send-notification` v8
(2026-09-27 00:46:04), `daily-reminder` v6 (2026-09-27 00:46:09); both re-downloads `cmp` IDENTICAL to the repo files. An
unauthenticated POST answers 401 on both. `calendar-sync` (v5) and `office-notifications` (v4) untouched. Still to observe (a
401 alone cannot tell the function's own gate from the gateway's JWT check, so it does not show that `--no-verify-jwt` held):
the next hourly `daily-reminder` cron run answers 200 with the secret (`cron.job_run_details`, silvis-daily-reminder-hourly, or
`net._http_response`), and a scheduler-session `{"type":"test","targetIds":[]}` send answers 200. The follower proofs below are
observed on the first real sends / the first dryRun with the follows set (Faraz sets Follows in Setup > Users). The v8 source's
own header still reads `v8 on base v7 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo
copies stay byte-identical to the deployed v8 / v6, and that wording flips, with its pin, at the next source change.

| when (UTC) | slug | version before -> after | what changed | proof to observe after the deploy (no mail can result) |
|---|---|---|---|---|
| 2026-09-27 00:46:04 | `send-notification` | v7 -> v8 (deployed 2026-09-27 00:46:04 UTC; live v7 backed up first; the re-download `cmp`-identical to `edge-functions/send-notification/index.ts` at 33e529d; observed 00:46 UTC: an unauthenticated POST -> 401) | `@followers` plain-JS block; for `trade_*` (a give included - it rides `trade_*` with `data.kind` 'give'), `shift_claimed`, `open_shifts` and `schedule_published`, AFTER every gate and after the surgeons' mail, each follower of a surgeon in `followerUniverse` (the notice's own parties, never a scheduler copy; a broadcast = every follower) gets one e-mail on his OWN flag (`trade_updates_email` / `schedule_updates_email`, prefs row by `profile_id`); the frame says "You follow Dr. <Name> ... this is the notice sent to Dr. <Name>" and its footer "to change what you receive or stop these e-mails, use Notification settings under Settings in the app" (Prompt 20 R2 - his own switches); the response adds `followers_sent`, `followers_failed`, `followers_skipped_pref_off`, `followers_error`, and `followers_added` [{ follower: <id8>, via, status }] for an admin / scheduler caller only; the surgeons' `sent` / `failed` unchanged | anon POST -> 401 as before; a scheduler session `{"type":"test","targetIds":[]}` -> 200 `sent 0` as before (the empty short circuit answers before any follower step, so it carries no followers_* keys); the first real trade / claim / open-shifts / publish send after the deploy answers `followers_sent` (and, from a scheduler session, `followers_added`) (the orchestrator reads the function log line `[send-notification] type=... followers: N account(s) follow someone, added=... sent=...`; a follower whose flag is off reads `skipped_pref_off`). A viewer / coordinator JWT still -> 403. Prompt 19 kept (v7 behaviour): the first accepted give's `trade_applied` (targets `<from>,<to>,<scheduler id>`) still answers 200 and its `followers_added` names only followers of `<from>` / `<to>` (never a follower of the scheduler copy); a `trade_proposed` naming the two parties plus the scheduler is still 403. |
| 2026-09-27 00:46:09 | `daily-reminder` | v5 -> v6 (deployed 2026-09-27 00:46:09 UTC; live v5 backed up first; the re-download `cmp`-identical to `edge-functions/daily-reminder/index.ts` at 33e529d; observed 00:46 UTC: an unauthenticated POST -> 401) | reminder mode: after the surgeons' loop, every follower of a surgeon on call tomorrow gets "Reminder: Dr. <Name> is on primary call at Silvis tomorrow (Fri 10/9), backup <Name>" (backup: "... is on backup call ..., primary <Name>") - one e-mail per followed surgeon, at his OWN `reminder_hour_central` (else 17), only while his OWN `shift_reminders_email` is on; the footer says "to change the reminder hour or stop these reminders, use Notification settings under Settings in the app" (Prompt 20 R2); the response adds `"followers"` { accounts, planned, sent, failed, skipped_wrong_hour, skipped_off, skipped_no_email, results: [{ follower: <id8>, surgeon, role, status }], sample: { subject, line } } (or { error }) | one dryRun through pg_net with the hourly job's own vault-referenced header: `{"dryRun":true}` -> 200 with `"followers":{"accounts":N,...}` - with revision o applied and the two follows set (s2, s5), `accounts` 2; on a day s2 or s5 is on call tomorrow `planned` >= 1 and `sample.line` reads the sentence above; at a non-matching hour the entries read `skipped_wrong_hour` with `user_hour`; no address anywhere in the body. `{"mode":"open-shifts","dryRun":true}` / `{"mode":"offers","dryRun":true}` answer exactly as before (no followers key). |

### Deploy record - Item D (Khan's combined calendar + the digest's Davenport line, 2026-09-24) - filled 2026-09-24 07:55 UTC by the orchestrator (deployed after the client build 2026.09.24e was served)

Two functions change; `send-notification` and `daily-reminder` are untouched and are NOT redeployed. No schema, no RLS,
no new table, no write from either function. Read `supabase functions list` first, back each function up with
`download` before overwriting, byte-compare after. Order: the client build (the Settings link) may go first or last -
neither side depends on the other (the link is the public feed URL with one flag; an older function ignores `east=1`).

| when (UTC) | slug | version before -> after | what changed | proof (section 5, no mail can result) |
|---|---|---|---|---|
| 2026-09-24 07:52:13 | `calendar-sync` | v2 -> v3 (deployed 2026-09-24 07:52:13 UTC) | `?surgeon=<CODE>&east=1`: all-day Davenport events (`@eastCalendar` + `@icsCore` plain-JS blocks) for a surgeon whose East feature reads busy days; the Davenport id resolved by code (`east_forecast` row, else the Davenport roster GET, capped at 8 s); an unresolvable id -> 502 JSON, never a feed without the East events; a missing service role -> 500 JSON | unauthenticated GET `?surgeon=FAK&east=1` -> 200, `X-WR-CALNAME:Silvis + Davenport - Khan`, at least one `DTSTART;VALUE=DATE:` + `SUMMARY:Khan - Davenport ...` (the real line has an en dash, U+2013, between the name and the words; this README stays ASCII) beside the `Silvis Primary Call` events; the plain GET and `?surgeon=FAK` byte-shape as before (200, `BEGIN:VCALENDAR`); `?surgeon=NF&east=1` == `?surgeon=NF`; `?east=1` alone == the group feed; `?surgeon=ZZZ&east=1` -> 404. OBSERVED 07:53 UTC: `?surgeon=FAK&east=1` -> 200, 16,614 bytes, `BEGIN:VCALENDAR`, `X-WR-CALNAME:Silvis + Davenport - Khan`, 54 VEVENTs = 28 Silvis + 26 all-day Davenport (4 of them away ranges), first all-day UIDs `east-FAK-2026-08-27-night`, `east-FAK-2026-09-02-night`, `east-FAK-2026-09-08-service-week`, no address in the feed; `?surgeon=FAK` -> 200 with the same 28 timed events and no all-day event; `?surgeon=NF&east=1` and `?surgeon=NF` both 200 and 15,445 bytes; `?surgeon=ZZZ&east=1` -> 404; POST -> 405 |
| 2026-09-24 07:52:16 | `office-notifications` | v3 -> v4 (deployed 2026-09-24 07:52:16 UTC) | the digest's "<Name> at Davenport this week" section (next 14 days, the same words as the events) + the combined-feed link in the footer; `east` in every digest response; the send trigger unchanged | `{"mode":"digest","dryRun":true}` with the secret -> 200 with `"east":{"people":[{"name":"Khan","code":"FAK","lines":[...]}],"lines":N,"html":"...","errors":[]}` and, on a quiet week, `sample_east_section` (or `sample` when there are changes) containing `at Davenport this week` and `calendar-sync?surgeon=FAK&east=1`; no secret -> 401 as before. OBSERVED 07:52:49 UTC (one pg_net dryRun call with the weekly job's own vault-referenced header, request 52): 200, `would_send` 0, `sent` 0, `east.people` = [Khan / FAK] with 4 lines (`Fri Sep 25: Davenport weekend`, `Sun Sep 27: Davenport weekend`, `Wed Sep 30: Davenport night`, `Mon Oct 5 - Wed Oct 7: Davenport service week`), the rendered section headed `Khan at Davenport this week` with the 14-day note |

```powershell
$wd = "<linked dir>"   # the workdir linked with: supabase link --project-ref bzhsroegtagqhutbnsrp
supabase functions list --project-ref bzhsroegtagqhutbnsrp
foreach ($slug in "calendar-sync","office-notifications") {
  supabase functions download $slug --workdir $wd --project-ref bzhsroegtagqhutbnsrp     # backup of the live copy first
}
# copy the two repo files over $wd\supabase\functions\<slug>\index.ts, then:
supabase functions deploy calendar-sync        --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy office-notifications --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions list --project-ref bzhsroegtagqhutbnsrp                                  # versions +1 each, verify_jwt off
```

### Deploy record - Prompt 16 B5 (security minors, review 2026-09-23 section 3) - filled 2026-09-24 03:23 UTC by the orchestrator

Three functions change; `calendar-sync` is untouched and is NOT redeployed. Read `supabase functions list`
first (a `secrets set` re-versions all four), back each function up with `download` before overwriting,
byte-compare after. Order: the client build that sends `data.trade_id` (a push to `main`) must be live
BEFORE `send-notification` v6 - a newer client against the v5 function is fine (the extra field is ignored),
an older client against v6 gets 400 on trade mail until it reloads. The other two functions do not depend on
the client.

| when (UTC) | slug | version before -> after | what changed | proof (section 5, no mail can result) |
|---|---|---|---|---|
| 2026-09-24 03:21:26 | `send-notification` | v5 -> **v6 (deployed 2026-09-24 03:21:26 UTC)** | mail-config 500s below the role gate; `targetIds` capped at roster size + 1 (400); `trade_*` needs `data.trade_id` and the row's two parties must be exactly `targetIds` (400 / 403); `/\S+@\S+/g` log redaction | observed 03:23 UTC: anon POST -> 401. Still to observe from a scheduler session (the harness has none): `trade_proposed` without `trade_id` -> 400; a uuid that names no row -> 403; 9 ids -> 400; the v5 checks unchanged |
| 2026-09-24 03:20:24 | `daily-reminder` | v4 -> **v5 (deployed 2026-09-24 03:20:24 UTC)** | constant-time (timing-safe) `x-cron-secret` compare; log redaction | observed 03:23 UTC: no secret -> 401, a wrong secret -> 401. The with-secret 200 is observed on the next hourly cron run (cron.job_run_details, silvis-daily-reminder-hourly) - the CLI session holds no secret |
| 2026-09-24 03:20:47 | `office-notifications` | v2 -> **v3 (deployed 2026-09-24 03:20:47 UTC)** | the same constant-time compare in `authorize()`; log redaction | observed 03:23 UTC: no secret -> 401. The with-secret 200 is observed on the next weekly digest run (cron.job_run_details, silvis-office-digest-weekly) |

```powershell
$wd = "<linked dir>"   # the workdir linked with: supabase link --project-ref bzhsroegtagqhutbnsrp
supabase functions list --project-ref bzhsroegtagqhutbnsrp
foreach ($slug in "send-notification","daily-reminder","office-notifications") {
  supabase functions download $slug --workdir $wd --project-ref bzhsroegtagqhutbnsrp     # backup of the live copy first
}
# copy the three repo files over $wd\supabase\functions\<slug>\index.ts, then:
supabase functions deploy send-notification    --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy daily-reminder       --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions deploy office-notifications --workdir $wd --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt
supabase functions list --project-ref bzhsroegtagqhutbnsrp                                  # versions +1 each, verify_jwt off
```

### Deploy record - offers mode (Prompt 14 part 4) - filled 2026-09-23 (B10 closes the placeholder)

| when (UTC) | slug | version before -> after | proof |
|---|---|---|---|
| 2026-09-23 ~18:50 | `send-notification` | 4 -> 5 | deployed from main `cd8996d` with `--no-verify-jwt`; categories `offers_reminder` / `offers_closed` in the downloaded copy, byte-identical to the repo; anon POST -> 401 |
| 2026-09-23 ~18:50 | `daily-reminder` | 3 -> 4 | deployed from main `cd8996d` with `--no-verify-jwt`; mode `offers` beside `open-shifts`, byte-identical to the repo; anon POST -> 401. The pg_net dryRun `{"mode":"offers","dryRun":true}` body was not recorded in the repo at deploy time - run it once and paste the 200 body here (`{"mode":"nope"}` -> 400; the default-mode dryRun unchanged) |
| created 2026-09-23 ~18:55 UTC (jobid 3) | cron job `silvis-offers-daily` | - | `select jobname, schedule, active from cron.job` shows the row; first `cron.job_run_details` status |

Order for this deploy: the repo copy of both functions must already carry the Prompt 13 open-shifts mode
(that branch's `send-notification` categories `open_shifts` / `shift_claimed` and `daily-reminder` mode
`open-shifts` are LIVE since 2026-09-22 18:31 UTC, version 3 of each). Deploying a copy without them would
regress the live functions - deploy only from the merged head that has both.

Prerequisite: the CLI workdir `<cli-workdir>` that the commands above assume did NOT exist
on this machine on 2026-09-23 (the 9/22 deploys used a session-scratchpad workdir). Run section 0 step 2
(`New-Item`, `supabase init`, `supabase link`) first - or point every `--workdir` at the directory that is
already linked to `bzhsroegtagqhutbnsrp` - before the download / backup / copy / deploy sequence; `Copy-Item`
into a missing `supabase\functions\<slug>` fails, and `deploy` from an unlinked workdir refuses.

### 2026-10-26 - the PGRST303 retry (all five functions)

*Status: DEPLOYED 2026-10-27 03:30:11-03:30:19 UTC by Faraz (`deploy-rest-retry.sh`, log `deploy-rest-retry-20261027T032936Z.log`,
DEPLOYED AND VERIFIED): `calendar-sync` v7 -> v8, `east-feed-refresh` v1 -> v2, `office-notifications` v6 -> v7, `send-notification`
v12 -> v13, `daily-reminder` v10 -> v11. Prepared 2026-10-26 by Claude Code on branch `fix/rest-retry`, merged as main `3e934b6`
(Faraz 10/26: "Yeah go ahead" to the retry fix); the paragraphs below are the plan as prepared, then the observed paragraphs (the
deploy; the first day on the new code).*

Why: on 2026-10-26 the 11:00 UTC weekly digest answered 502 before it sent anything (`call_schedule_data GET failed: HTTP 401
{"code":"PGRST303",...,"message":"JWT issued at future"}`; nothing sent and the baseline kept, so the week was not lost - Faraz ran
it again from Settings at 13:19 UTC: 6 contacts, no send error), and the same 401 stopped `daily-reminder` at 03:00, 04:00 and 10:00 UTC
(nobody's reminder hour, so no reminder was missed). The edge logs show the functions' `SUPABASE_SERVICE_ROLE_KEY` is an `sb_secret_`
key, which the gateway turns into a short-lived JWT on every call: 4 of about 420 function calls in those 24 hours were refused, each
while its twin - sent the same instant with the same key - passed. The platform's, not ours; a resend passes.

The change, in all five - `calendar-sync` v7 -> v8, `daily-reminder` v10 -> v11, `east-feed-refresh` v1 -> v2,
`office-notifications` v6 -> v7, `send-notification` v12 -> v13: each `rest()` sends through the plain-JS `@restRetry` block (byte-identical in all five, run by
`test/edge-functions.test.js`): a 401 whose body names PGRST303 goes again after 1 s, then 3 s - PostgREST refuses such a call before
it runs anything, so a write is as safe to resend as a read. Every other answer (another 401, any other status, a network error)
comes back at once, and `rest()` still throws on every non-2xx, the third PGRST303 included. A resend logs one
`[rest] <table>: HTTP 401 PGRST303 (attempt n of 3) - again in <ms> ms` line (no key, no address). Nothing else changes - no mode, no
gate, no mail text, no database or client change. Two side effects, both in what is read, not in what a run does: a network error on
a resend comes back as that error (the handler answers 500, not 502); and the hourly reminder and the weekly digest jobs keep pg_net's
default timeout (section 4 - a few seconds), so a run that resends may show in `net._http_response` as a timeout while the function
finishes its work (the 10/12 cron digest ran 5.9 s - `function_edge_logs` execution time 5856 ms, status 200 - its mail went out
and its baseline was written). After the deploy, the function logs show how a resend went: an `attempt 1 of 3` line followed by
the run's normal lines - one resend was enough; an `attempt 2 of 3` line - the first resend was refused too; a third refusal shows
as rest()'s `failed: HTTP 401 ... PGRST303` error (and the handler's error answer), never as an `attempt 3 of 3` line.

The deploy: `deploy-rest-retry.sh` in the private apply-scripts folder (it carries machine paths, so it stays out of this repo), run
from a clean `main` that carries this change. `--dry-run` first: it checks the CLI and the `supa-silvis` link, reads `functions list`
(each of the five ACTIVE with `verify_jwt` false - the cron jobs send no JWT), downloads each live function into a fresh backup folder
and stops unless every live copy is the file it replaces (main `57dd93d`'s, CRLF-normalised - anything else was deployed outside
these records: stop), and stages the five new files against the hashes it pins; nothing is deployed, and the workdir is left holding
the live copies. Run by Claude Code at 2026-10-26 13:54Z and again at 14:16Z after the review fixes (read-only): the five ACTIVE,
`verify_jwt` false, `calendar-sync` v7, `east-feed-refresh` v1, `office-notifications` v6, `send-notification` v12, `daily-reminder`
v10, every live copy `57dd93d`'s byte for byte. The real run reads the clock (not :50-:05 - the hourly reminder and the Monday
digest run at :00; not 10:20-10:35 UTC - the East refresh), asks for DEPLOY in capital letters at the terminal, reads the clock
again, deploys the five one at a time (the first failure stops it and prints the rollback of those it touched), reads `functions
list` again (each one version up, `verify_jwt` still false), re-downloads each and compares it with the staged file, and checks that
`calendar-sync` still serves the group feed (200, `BEGIN:VCALENDAR` - a read through the new `rest()`) and that an unauthenticated
POST to the four gated functions still answers 401. Then its PASTE THIS BACK block, for the record step (this subsection's Status
line, the test pins re-labelled deployed).

**Observed** (deploy, 2026-10-27 - the log and the PASTE THIS BACK block Faraz pasted back, read again by Claude Code): started
03:29:36Z from the main clone at `3e934b6`. Step 0: the five repo files the pinned hashes - `calendar-sync` `c11c4ff3d8eb...`,
`east-feed-refresh` `0cd0d9b7198e...`, `office-notifications` `fb37ea31885c...`, `send-notification` `03ba467016d5...`,
`daily-reminder` `ad3dbc5a5bae...`; CLI 2.120.0, the `supa-silvis` workdir linked to `bzhsroegtagqhutbnsrp`. Step 1: all five ACTIVE,
`verify_jwt` false (v7, v1, v6, v12, v10). Step 2: the backups in `supa-silvis\backup-rest-retry-20261027T032936Z`, each main
`57dd93d`'s file (`f88f9289...`, `ff717c93...`, `9b806cef...`, `ab7a6a70...`, `e7a345da...`). Step 4: the clock 03:29 UTC, 03:30
after DEPLOY was typed. Step 5: each deploy answered `Deployed Functions.` Step 6: all five ACTIVE, one version up, `verify_jwt` false
(v8, v2, v7, v13, v11 - `functions list` read by Claude Code afterwards: updated 03:30:11.6, 03:30:13.6, 03:30:15.5, 03:30:17.3 and
03:30:19.2 UTC in the order above), and each re-download the staged file (the script compares CRLF-normalised hashes; the workdir's
re-downloaded copies are also byte-identical to the repo files - `cmp`, checked by Claude Code after the run). Step 7: `calendar-sync` GET 200 `BEGIN:VCALENDAR`, the four
gated POSTs 401. The source's own headers still read `prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the
repo copies stay byte-identical to the deployed versions, and that wording flips, with its pins, at the next source change.
First scheduled run on the new code: `daily-reminder` v11's hourly run at 04:00 UTC (23:00 Central, nobody's reminder hour)
answered 200 (`net._http_response` id 905: `sent` 0, `skipped_wrong_hour` 2; the function's own `done: sent=0 failed=0 wrong_hour=2`,
followers and push lines; `function_edge_logs` POST 200 in 4139 ms) - no `[rest]` line, nothing resent. `calendar-sync` v8's live
reading is step 7's GET (200, `BEGIN:VCALENDAR` - the feed is read through its `rest()`). The other scheduled runs and a resend in
the wild were not observed at the deploy - the next paragraphs have what was read since. The comments of `scripts/verify-rls.sh`
19i / 20i still name `send-notification` v12 / `east-feed-refresh` v1 as deployed - left for the next verify-rls change (a change
there moves its sha pins).

**Observed** (the first day on the new code, 2026-10-27 - read-only by Claude Code at 16:17-17:30 UTC from `cron.job_run_details`,
`net._http_response`, `audit_log`, `function_logs` and `function_edge_logs`; Faraz 10/27: "check the east-feed-refresh 10:30 run and
the 13:00 offers run"): `east-feed-refresh` v2's first scheduled run (`silvis-east-feed-daily`, 2026-10-27 10:30 UTC) answered 200
(`net._http_response` id 912: `ok` true, `errors` [], `source` `cron`, 21 published weeks 2026-09-28..2027-04-26, 9 East vacation
ranges for FAK with `trusted` true and an empty `guard`, no review reset, 39 more weeks cached, `"audit":"inserted"`) and left its
`east.refresh` audit row from `cron` (10:30:05Z, `ok` true) - no `[rest]` line. `daily-reminder` v11's first `offers` run
(`silvis-offers-daily`, 2026-10-27 13:00 UTC) answered 200 (`net._http_response` id 916: `mode` `offers`, one period, "Jan 2027 -
Jun 2027", `reason` `no-trigger`, offers close 2026-11-23, reminders due 2026-11-09 and 2026-11-20 - `sent` 0) - no `[rest]` line. The first
resends in the wild: three, all in `daily-reminder` v11's hourly runs - 09:00 UTC (`call_schedule_data`), 10:00 UTC
(`schedule_days`) and 11:00 UTC (`call_schedule_data`) each logged one `[rest] <table>: HTTP 401 PGRST303 (attempt 1 of 3) - again
in 1000 ms` line, then the run's normal lines (`tomorrow on-call`, `done: sent=0 failed=0 ...`, followers, push): one resend was
enough each time - no `attempt 2 of 3` line and no `failed:` line in any function's log. On v10 each would have stopped its run
(2026-10-26: `daily-reminder` v10 answered 502 three times in 26 calls - 03:00, 04:00 and 10:00 UTC, the refusals named above - and
`office-notifications` v6 once, the digest). Every function invocation from 03:31 to 16:40 UTC answered 200 - the three refused
reads were inside runs that answered 200 (`function_edge_logs`: `daily-reminder` v11 14 - the 13 hourly runs from 04:00 and the
offers run; `calendar-sync` v8 65; `east-feed-refresh` v2 1; no `office-notifications` or `send-notification` call).

The pg_net timeout, seen (on a run with no resend): pg_net's default timeout is 5 s (`Timeout of 5000 ms reached`), and four of the
five jobs keep it (`silvis-daily-reminder-hourly`, `silvis-offers-daily`, `silvis-office-digest-weekly` and
`silvis-open-shifts-weekly` - only `silvis-east-feed-daily` sets `timeout_milliseconds`, 60000). The 14:00 UTC hourly run (no
resend; 4890 ms in `function_edge_logs` - pg_net's 5 s also counts its DNS lookup and TCP/SSL handshake: `net._http_response` id
917's `error_msg` reads 5001 ms in all, DNS 198, TCP/SSL handshake 58, request/response 4745) shows in `net._http_response` (id 917) as `timed_out` with no
content, while the function finished its run (its `done`, followers and push lines) and answered 200 (`function_edge_logs`):
nothing lost but the stored answer. The 10:00 UTC run took 7002 ms (its resend's wait was 1 s of that) - past the 5 s, so its pg_net
answer most likely timed out too (not read: its `net._http_response` row had expired before it was read - `pg_net.ttl` is 6 hours).
Not new with the retry - the 14:00 run had no resend, v10's slowest hourly run on 10/26 took 4549 ms (near the limit - the 14:00
run's 4890 ms timed out), and the 10/12 digest 5856 ms; but a resend's wait adds 1 s (4 s for two). While those four jobs keep the default, a long run's outcome is read from the function
logs, not from `net._http_response`.

Not observed yet: `daily-reminder` v11's first `open-shifts` run (`silvis-open-shifts-weekly`, Monday 2026-11-02 12:00 UTC),
`office-notifications` v7's first scheduled digest (Monday 2026-11-02 11:00 UTC) - or an earlier digest or publish from the app -
`send-notification` v13's first real send (the next trade, schedule-change or vacation e-mail), and a resend refused again (an
`attempt 2 of 3` line).

### 2026-11-11 - the East week lists (east-feed-refresh v3; Prompt 34)

*Status: DEPLOYED 2026-11-30 18:43:25 UTC by Claude Code on Faraz's go (the steps of `deploy-east-lists.sh` run by hand, log
`deploy-east-lists-manual-20261130T184321Z.log`, DEPLOYED AND VERIFIED): `east-feed-refresh` v2 -> v3. Prepared 2026-11-11 by
Claude Code on branch `feat/fierce-weeks-from-dsg` (Faraz 11/11, Prompt 34: Silvis reads Fierce's Davenport weeks from the
Davenport app's two lists, for the weeks Davenport has not published), merged 11/12 (the client live as 2026.11.12a); the
paragraphs below are the plan as prepared, then the observed paragraphs (the deploy; the dry-run proof and the first refresh).*

Why: the other project's roster blob (its `call_schedule_data` `main` row - the row this function already reads for the roster)
holds two lists of Mondays: `backupMondays` (Fierce East primary -> Silvis backup all week) and `fierceBackup` (Fierce East backup
-> Silvis primary all week). They are the lists that project's generator stamps `isBackup` / `isFierceBackup` from, and a Monday
on a list with no published week is its own pending mark - so the lists name Fierce's weeks months before those weeks are
published. Until now Silvis knew such a week only from Setup's stated weeks, typed by hand.

The change, in `east-feed-refresh` only (v2 -> v3; no other function reads the lists): `eastFetchWeeks` returns the two validated
lists from the blob it reads anyway - no request is added, the same GETs per leg, request for request with the in-app refresh. The
`@eastRefresh` block gains east-feed.js's `efIsMonday`, `eastListsFromBlob`, `eastCachedLists`, `eastListsGuard`,
`eastListsGuardText`, `eastListsPlan` and `eastAttachLists`, function for function (`test/edge-functions.test.js` pins them
behaviour-equal under six time zones). `eastMainPlan` attaches the lists to the weeks of the ONE main upsert - `data.eastLists =
{ eastPrimary, eastBackup, readAt, dropped }`, beside `data.vacations` - and `eastExtraPlan` attaches the same copy to the weeks
outside the main window (the 11/11 review: a week that slides out of the main window is rewritten by that leg, and a run whose main
read is empty - the other project's newest published week more than five weeks back - would otherwise strip the lists from every
week that held them while answering "read" or "kept"). The answer
and the audit detail gain `lists { trusted, eastPrimary, eastBackup, readAt, written, dropped, guard }` and the summary one clause
(`written`: a week of either leg holds them - counted only once an upsert of this run carrying them has gone through, never
for a refused one; the summary says "NOT cached" when none does).
The guard: a missing key, a non-array, a list that lost a cached Monday of this week or later that the other
project has not published - unless that list still holds every week published with its flag, and there is at least one - or an
empty list while a published week carries its flag (whatever the cache holds: a wiped list read over a cache with no copy is not
"no weeks") keeps
BOTH cached lists as they are, takes nothing new from that read, adds its words to `errors` and answers `ok` false. Never "no
Fierce weeks". The published weeks that vouch for a list are the ones the run just fetched and the cached rows a refresh re-read
within 84 hours (`EAST_LISTS_VOUCH_HOURS` - this function re-reads both windows daily, so two missed runs are tolerated): a row
no refresh reads any more keeps whatever flag it had and neither blocks an edit nor vouches for one. So after a longer gap a list
that lost a week, vouched for only by flagged weeks outside the main window, is kept by the first run - whose extra leg re-reads
those weeks - and taken by the next. One line outside the lists changes too: `eastTrailingRoles` reads a
`dayBeforeRules.trailingEdgeRoles` that is no list as the default (primary only), as `rules.js` does since 11/11 - before, the
held-days warning searched a string as text (a number or an object already read as the default there). Nothing else of that
blob is cached; an entry that is no Monday is dropped, counted in the cache and named in the
audit row only. No new secret, table, RPC or cron change; no mode, no gate, no mail; `dryRun` reports the same and writes nothing.

The order: the client first (a push to `main` - the build that reads `data.eastLists` and whose own Refresh from Davenport writes
it), then this deploy the same day. Until v3 runs, v2's 10:30 UTC upsert rewrites the main-window payloads WITHOUT the key: the
lists leave the cache each morning until someone presses Refresh from Davenport, the app derives from published and stated weeks
as before Prompt 34, and Setup says so (its issues list, and "none in the cache" in the East feed panel). The other order - v3
first - is as safe: an older client ignores the key, and its own Refresh drops it until the next 10:30 UTC run.

The deploy: `deploy-east-lists.sh` in the private apply-scripts folder (it carries machine paths, so it stays out of this repo),
run from a clean `main` that carries this change - `deploy-rest-retry.sh` cut down to this one function. `--dry-run` first: it
checks the CLI and the `supa-silvis` link, reads `functions list` (`east-feed-refresh` ACTIVE, `verify_jwt` false - the cron job
sends no JWT), downloads the live function into a fresh backup folder and stops unless it is the deployed v2 byte for byte
(CRLF-normalised `0cd0d9b7198e...`, section 3's "2026-10-26 - the PGRST303 retry" - anything else was deployed outside these
records: stop), and stages the new file against the hash it pins (`test/edge-functions.test.js` pins the same bytes); nothing is
deployed, and the workdir is left holding the live copy. The real run reads the clock (not 10:20-10:35 UTC - the East refresh),
asks for DEPLOY in capital letters at the terminal, reads the clock again, deploys the one function (`--no-verify-jwt --use-api`),
reads `functions list` again (one version up, `verify_jwt` still false), re-downloads it and compares it with the staged file,
and checks that an unauthenticated POST still answers 401. Then its PASTE THIS BACK block, for the record step.

The proof after it (Faraz, the SQL editor - the secret is read from Vault, never typed): the dry run of "Deploy record - Prompt 31
Part A" step 4, read back with the lists in view -
```sql
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
-- pg_net answers asynchronously: wait 20-30 s, then
select status_code, content::jsonb->'ok' as ok, content::jsonb->'errors' as errors, content::jsonb->'lists' as lists
from net._http_response where content::text like '{"dryRun":true%' order by created desc limit 1;
```
[`200`, `ok` `true`, `errors` `[]`, and `lists` reading `"trusted": true` with the two counts, `"written": true` and an empty
`guard`. `ok` `false` names the problem in `errors` - a list that came back missing, empty or short is repaired in the
Davenport app, where the two lists are edited (nothing on this side accepts a read the guard refuses); look at it before the next
10:30 UTC run.] Then, in the app: Setup > East
feed > Refresh from Davenport once (or wait for 10:30 UTC), and read "Derived weeks" - the lists' last-read time and every
upcoming week with its source (published / DSG list / stated).

**Observed** (deploy, 2026-11-30 - Claude Code, on Faraz's go in chat that day; both logs read again afterwards): the dry run
first (`deploy-east-lists.sh --dry-run`, `deploy-east-lists-20261130T182930Z.log`, 18:29:30Z): nothing deployed, the live copy the
deployed v2 byte for byte (`0cd0d9b7198e...`, CRLF-normalised), downloaded into the workdir's `backup-east-lists-20261130T182930Z`
folder. The real run asks for DEPLOY at the terminal, which Claude Code cannot type at, so its steps were run by hand in its order,
each checked before the next (`deploy-east-lists-manual-20261130T184321Z.log`, started 18:43:21Z from this branch's worktree at
`9504768`, whose `edge-functions/east-feed-refresh/index.ts` is the same bytes as `main`'s). Step 0: the repo file the pinned hash
(`0291ed8628de...`); CLI 2.120.0, the `supa-silvis` workdir linked to `bzhsroegtagqhutbnsrp`; the rollback copy the dry run's
backup, the deployed v2 (`0cd0d9b7198e...`). Step 1: `east-feed-refresh` ACTIVE, `verify_jwt` false, v2. Step 2: the clock 18:43
UTC (outside 10:20 - 10:35). Step 3: the repo file staged (`0291ed8628de...`). Step 4: the deploy (`--no-verify-jwt --use-api`)
answered `Deployed Functions.` Step 5: ACTIVE, one version up, `verify_jwt` false - v3 (`functions list` read again by Claude Code
through the Supabase API afterwards: updated 2026-11-30 18:43:25 UTC; `calendar-sync` v8, `daily-reminder` v12,
`office-notifications` v8 and `send-notification` v13 unchanged). Step 6: the re-download the staged file (`0291ed8628de...`).
Step 7: the unauthenticated POST 401 `{"error":"unauthorized"}`. The source's own header still reads `v3 on base v2 - prepared,
NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v3, and
that wording flips, with its pin, at the next source change.

**Observed** (the dry-run proof and the first refresh, 2026-11-30 - each statement run once by Claude Code through the database
connector on Faraz's go, the secret read from Vault, never typed; everything else read-only): the statement above, verbatim -
`net._http_response` id 1819, `200`, `timed_out` false, `error_msg` null, created 2026-11-30 18:43:45.787503+00: `dryRun` true,
`ok` true, `errors` `[]`, `weeks` 16 (coverage 2026-11-02 .. 2027-02-21) and `lists` `"trusted": true`, `"eastPrimary": 8`,
`"eastBackup": 6`, `"written": true` (in a dry run: would be written), an empty `guard` and nothing dropped - the proof passed. Then the same statement with the
daily job's own body, `'{}'::jsonb` (section 4), in place of the Refresh from Davenport: id 1820, `200`, `ok` true, created
18:44:14.659195+00, the same counts; its `east.refresh` audit row at 18:44:16 UTC (actor `east-feed-refresh (cron)` - the name
the gate gives a request that carries the secret) with `ok` true; and all 60 `east_feed` rows carry `data.eastLists`, fetched
18:44:15.7 - 18:44:16.314 UTC (read through the connector at 20:10 UTC). Not observed yet: v3's first scheduled run (the job
`silvis-east-feed-daily`, 2026-12-01 10:30 UTC).

Rollback: section 7 (the backup the script took is the deployed v2; with v2 back the lists leave the cache at its next run and the
app says so - nothing else to undo).

### 2026-11-27 - the close summary as text (daily-reminder v12; Prompt 38)

*Status: DEPLOYED 2026-11-28 15:41:28 UTC by Faraz (`deploy-close-summary.sh`, log `deploy-close-summary-20261128T154103Z.log`,
DEPLOYED AND VERIFIED): `daily-reminder` v11 -> v12. Prepared 2026-11-27/28 by Claude Code on branch `fix/p38-audit-text` (Faraz
11/27, Prompt 38: Settings crashed for the scheduler on every open), merged as main `7f65a7b`, `e16a305` and `9fbdacb` (the client
live as 2026.11.28a, build `f4de34e`); the paragraphs below are the plan as prepared, then the observed paragraphs (the deploy; the
offers dry-run proof).*

Why: v11's offers close (mode `offers`, the 13:00 UTC run) writes its `period.close` audit row with the roll call as an OBJECT
`detail.summary` - `{ painted, added_vacations, following_rules }`, roster ids. The first close ("Jan 2027 - Jun 2027",
2026-11-23 13:00 UTC) wrote the first such row; Settings > Activity log rendered that summary as a React child, React refused it
(minified error #31, "object with keys {painted, added_vacations, following_rules}"), and from then on Settings crashed for every
scheduler / admin account with the Activity log open. The client half of Prompt 38 - live before this deploy - prints a summary
only when it is text and words that object form from its lists, so the crash is gone whatever this function writes; this change
stops the object form at its source.

The change, in `daily-reminder` only (v11 -> v12): the close writes `detail.summary` as TEXT - `offersClosedLine(words)`, new in
the plain-JS `@offersMail` block: the close e-mail's own words (`offersClosedText`'s lead, then each section's heading and items,
`-` for an empty section) in one line - its form "<label> (<Dy M/D> to <Dy M/D>) froze on <Dy M/D>. Painted days: <name> - <N>
days; .... Added vacations: <name> - <M/D-M/D>; .... Following their rules: <name>; ...." (every pool surgeon lands in at least one
of the three) - and the three id lists under `detail.rollcall_summary`. The run's answer carries the same two keys (`results[].summary` is that line, `results[].rollcall_summary`
the lists). And the body fails closed (review 2, 11/28 - `reminderBody`, east-feed-refresh's rule): only a JSON object whose keys
are `mode` / `dryRun` is a request - the crons' `{}`, `{"mode":"offers"}` and `{"mode":"open-shifts"}` pass, one byte-order mark and
white space around the JSON are accepted - while text that does not parse (a `curl.exe -d` body from Windows PowerShell 5.1 arrives
without its inner quotes), an empty body, a non-object or an unknown key (a typo of `dryRun`) answers 400 before any read; v11 read
such a body as `{}` and ran the LIVE hourly reminder. A finite number in the close line's words prints as text, as the e-mail prints
it. Nothing else moves: the e-mail, the compare-and-swap, the reminder days, the hourly reminder and the open-shifts mode are as in
v11; no new secret, table, RPC or cron change. The 11/23 row stays as it is (the audit log is history).

The order: the client first (it is what ends the crash), this deploy any day after it. Until v12 runs, a close writes the object
form again - harmless once the client fix is live - and the next close is the next period's (none is upcoming on 11/27).

The deploy: `deploy-close-summary.sh` in the private apply-scripts folder (machine paths keep it out of this repo), run from a clean
`main` that carries this change - `deploy-east-lists.sh` cut down to `daily-reminder`. `--dry-run` first: it checks the CLI and the
`supa-silvis` link, reads `functions list` (`daily-reminder` ACTIVE, `verify_jwt` false - pg_cron's calls carry no JWT), downloads
the live function into a fresh backup folder and stops unless it is the deployed v11 byte for byte (CRLF-normalised `ad3dbc5a5bae...`,
"2026-10-26 - the PGRST303 retry" above - anything else was deployed outside these records: stop), and stages the new file against
the hash it pins (`test/edge-functions.test.js` pins the same bytes); nothing is deployed. The real run reads the clock (not from :50
to :05 of any hour - the hourly reminder, the offers run at 13:00 UTC and the Monday open-shifts run all start at :00), asks for
DEPLOY in capital letters at the terminal, reads the clock again, deploys the one function (`--no-verify-jwt --use-api`), reads
`functions list` again (one version up, `verify_jwt` still false), re-downloads it and compares it with the staged file, and checks
that an unauthenticated POST still answers 401. Then its PASTE THIS BACK block, for the record step.

The proof after it (Faraz, the SQL editor - the secret is read from Vault, never typed; never a `curl.exe -d` body from PowerShell
5.1, which drops the quotes - v11 read such a body as `{}` and ran the LIVE hourly reminder, v12 answers it 400): the offers dry run -
```sql
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"mode":"offers","dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
-- pg_net answers asynchronously: wait 20-30 s, then (the dry run's OWN answer - the live 13:00 UTC offers run answers
-- '{"mode":"offers","dry_run":false,...', which this never reads)
select status_code, created, content::jsonb->'periods' as periods, content::jsonb->'results' as results
from net._http_response where content::text like '{"mode":"offers","dry_run":true,%' order by created desc limit 1;
```
[`200`, a `created` of a minute ago, and `periods` the number of upcoming periods - `0` while none is upcoming; on a close day
`results[].summary` is the one line and `results[].rollcall_summary` the lists. No row, or an old `created`: the dry run did not
answer 200 - read `select status_code, timed_out, error_msg, created, content from net._http_response order by created desc limit 3;`
(a timeout or a connection error shows in `timed_out` / `error_msg`).] The first live
text summary is the next close's; read it in Settings > Activity log that day.

**Observed** (deploy, 2026-11-28 - the log and the PASTE THIS BACK block Faraz pasted back, read again by Claude Code): started
15:41:03Z from the main clone at `f4de34e`. Step 0: the repo file the pinned hash (`44039dc61c49...`); CLI 2.120.0, the
`supa-silvis` workdir linked to `bzhsroegtagqhutbnsrp`. Step 1: `daily-reminder` ACTIVE, `verify_jwt` false, v11. Step 2: the
backup in the workdir's `backup-close-summary-20261128T154103Z` folder, the deployed v11 byte for byte (`ad3dbc5a5bae...`,
CRLF-normalised). Step 3: the repo file staged (`44039dc61c49...`). Step 4: the clock 15:41 UTC, 15:41 after DEPLOY was typed.
Step 5: the deploy answered `Deployed Functions.` Step 6: ACTIVE, one version up, `verify_jwt` false - v12 (`functions list` read
again by Claude Code through the Supabase API afterwards: updated 15:41:28 UTC; `calendar-sync` v8, `east-feed-refresh` v2,
`office-notifications` v7 and `send-notification` v13 unchanged), and the re-download the staged file (the script compares
CRLF-normalised hashes; Claude Code hashed the workdir's re-downloaded copy afterwards: `44039dc61c49...`, the repo file's). Step 7:
the unauthenticated POST 401 (`function_edge_logs`: 15:41:33Z, version 12). The source's own header still reads `v12 on base v11 -
prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v12,
and that wording flips, with its pin, at the next source change. First scheduled run on the new code (read-only by Claude Code at
16:00 UTC): `daily-reminder` v12's hourly run at 16:00 UTC answered 200 (`net._http_response` id 1759: `dry_run` false, `sent` 0,
`failed` 0, `skipped_wrong_hour` 2; `function_edge_logs` POST 200 on version 12 in 3388 ms, pg_net's call) - the cron's `{}` body
passes `reminderBody`. The offers dry-run proof and the other runs were not observed at the deploy - the next paragraph has what was
read since.

**Observed** (the offers dry-run proof, 2026-11-28 - the statements above, each run once by Cowork on Faraz's authorization,
everything else read-only; the values pasted back and recorded by Claude Code): first `functions list` - `daily-reminder` ACTIVE,
version 12, `verify_jwt` false, updated 2026-11-28 15:41:28 UTC - and no period upcoming (Cowork's read-only read of `call_periods`
the same evening: the one period after today, "Jan 2027 - Jun 2027", closed on 11/23). The first read-back found the dry run's own
answer: `net._http_response` id 1768, `200`, `timed_out` false, `error_msg` null, created 2026-11-28 22:48:31.80426+00, `periods` 0
(none upcoming), nothing composed or sent - the proof passed. Its content, as read back:
`{"mode":"offers","dry_run":true,"today":"2026-11-28","periods":0,"reminded":0,"closed":0,"sent":0,"failed":0,"skipped_pref_off":0,"skipped_no_email":0,"results":[]}`.
Not observed yet: v12's first `offers` run (`silvis-offers-daily`, 13:00 UTC - 2026-11-29's is the first on v12; 11/28's ran on
v11, before the deploy) and first `open-shifts` run (Monday 2026-11-30 12:00 UTC), and the first close's text summary (the next
period's close).

Rollback: section 7 (the backup the script took is the deployed v11; with v11 back a close writes the object form again, which the
app's Activity log words from its lists since Prompt 38 - nothing else to undo).

### 2026-11-28 - the body fails closed (office-notifications v8)

*Status: DEPLOYED 2026-11-28 17:54:16 UTC by Faraz (`deploy-office-body.sh`, log `deploy-office-body-20261128T175401Z.log`,
DEPLOYED AND VERIFIED): `office-notifications` v7 -> v8. Prepared 2026-11-28 by Claude Code on branch
`claude/infallible-elbakyan-b69b77` (the follow-up the Prompt 38 reviews named: daily-reminder's fail-closed body for the office
function), merged as main `578bd46` and `99d1b59`; the paragraphs below are the plan as prepared, then the observed paragraphs (the
deploy; the pg_net proof).*

Why: v7 reads its body with `req.json()` and a `{}` fallback, and a missing or non-string `mode` as `digest`. So a body it cannot
parse runs the LIVE digest - a real e-mail to every active office contact and the baseline rewritten, whenever the schedule or a
vacation changed since the last notice: a `curl.exe -d '{"mode":"digest","dryRun":true}'` from Windows PowerShell 5.1 (it arrives
as `{mode:digest,dryRun:true}`, its inner quotes stripped), an empty body and `[]` - and also `{}`, `{"mode":1}` and a typo of
`dryRun` (`{"mode":"digest","dryrun":true}`). `test/edge-functions.test.js` runs each against v7's reading (v7's two body lines put
back over v8's): one mail per contact every time. Section 5's lines have sent their bodies with `Invoke-RestMethod` since Prompt
38's review, so the documented path was safe; the function was not.

The change, in `office-notifications` only (v7 -> v8): the body is read as text and fails closed (`officeBody`, the rule of
east-feed-refresh's `refreshBody` and daily-reminder's `reminderBody`). A request is a JSON object with a string `mode` and that
mode's keys only - `mode` and `dryRun` for `digest`, `rebaseline` and `test`; for `publish` also the app's four, `period_label`,
`changes`, `change_lines` and `groups` (the app's publish sends all four; the function reads the first two, the other two ride
along unread). One byte-order mark and white space around the JSON are accepted (PowerShell's pipe adds both). Anything else - text
that does not parse, an empty body, `null`, an array, a scalar, no `mode` (`{}` included), a `mode` that is not a string, a key its
mode does not take - answers 400 `{"error":"the body must be a JSON object with a mode and that mode's keys only (<why>); nothing
was sent or written"}` before any read of the schedule, the baseline or the contacts and before any send. On the cron path nothing
at all is read before it; on a scheduler session only the gate's own two reads (the GoTrue user, the `user_profiles` role) come
first - the gate stays ahead of the body, so a caller without the secret or a scheduler session gets the 401 whatever it sends.
After the body everything is as in v7: `dryRun` must be a boolean and goes with `digest` only (400), the cron secret takes `digest`
and `rebaseline` only (403 - an unknown mode on the cron path included), an unknown mode on a scheduler session is a 400, and the
modes are unchanged. No new secret, table, RPC or cron change.

The callers, each checked on 2026-11-28 (`test/edge-functions.test.js` runs every one of these bodies through the real handler):
the weekly cron `silvis-office-digest-weekly` (section 4: `'{"mode":"digest"}'::jsonb`; pg_net sends jsonb's text form,
`{"mode": "digest"}`); the app's Settings > "Test the weekly digest now" (`{ mode: "digest" }` - a live digest, as before); the
app's publish dialog > Send (`{ mode: "publish", period_label, changes, change_lines, groups }`); `rebaseline` and `test` only
from section 5's lines or by hand. Nothing else calls the function.

The order: independent of every other function - `daily-reminder` v12 is deployed (2026-11-28 15:41:28 UTC, the record above) and
its deploy left `office-notifications` at v7. Any day after the merge to `main`, but not on a Monday from 10:50 to 12:05 UTC (the
weekly digest runs Monday 11:00 UTC - 12:00 UTC if the job was moved for standard time, section 4).

Before the deploy (Faraz, the SQL editor, read-only - review of 11/28): v8 refuses a body v7 took as a digest, and nothing has read
the live job's `cron.job.command` back since the job was created (the job's body above is section 4's record; the Monday runs cannot
tell - v7 ran `{}` or no body as a digest too). So the job's body is read once -
```sql
select jobname, schedule, active,
       ((regexp_match(command, 'body\s*:=\s*''([^'']*)''::jsonb'))[1])::jsonb = '{"mode":"digest"}'::jsonb as body_is_mode_digest
from cron.job where jobname = 'silvis-office-digest-weekly';
```
[one row: `silvis-office-digest-weekly`, `0 11 * * 1` (or `0 12 * * 1`), `active` true, `body_is_mode_digest` true. Anything else -
no row, `false`, or an empty `body_is_mode_digest` (no body: pg_net then sends `{}`) - and v8 would answer that job 400 every Monday
(nothing sent; the 400 only in the function log): do not deploy - paste it back.]

The deploy: `deploy-office-body.sh` in the private apply-scripts folder (machine paths keep it out of this repo), run from a clean
`main` that carries this change - `deploy-close-summary.sh` for `office-notifications`. `--dry-run` first: it checks the CLI and
the `supa-silvis` link, reads `functions list` (`office-notifications` ACTIVE, `verify_jwt` false - pg_cron's call carries no
JWT), downloads the live function into a fresh backup folder and stops unless it is the deployed v7 byte for byte
(CRLF-normalised `fb37ea31885c...`, "2026-10-26 - the PGRST303 retry" above - anything else was deployed outside these records:
stop), and stages the new file against the hash it pins (`test/edge-functions.test.js` pins the same bytes); nothing is deployed.
The real run reads the clock (not on a Monday from 10:50 to 12:05 UTC), asks for DEPLOY in capital letters at the terminal, reads
the clock again, deploys the one function (`--no-verify-jwt --use-api`), reads `functions list` again (one version up,
`verify_jwt` still false), re-downloads it and compares it with the staged file, and checks that an unauthenticated POST still
answers 401. Then its PASTE THIS BACK block, for the record step.

The proof after it (Faraz, the SQL editor - the secret is read from Vault, never typed; never a `curl.exe -d` body from PowerShell
5.1): a dry run with a key its mode does not take, which v8 refuses and v7 answers as a plain dry run (nothing sent and nothing
written either way, so the statement is safe whichever version answers), then the plain dry run, which v8 takes in jsonb's text
form -
```sql
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/office-notifications',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"mode":"digest","dryRun":true,"proof":"v8"}'::jsonb,
  timeout_milliseconds := 60000);
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/office-notifications',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"mode":"digest","dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
-- pg_net answers asynchronously: wait 20-30 s, then read the two answers (neither pattern matches a live digest's answer)
select status_code, created, content from net._http_response
where content::text like '{"error":"the body must be a JSON object with a mode%' order by created desc limit 1;
select status_code, created, left(content, 160) as content from net._http_response
where content::text like '{"mode":"digest","dryRun":true,%' order by created desc limit 2;
```
[The first: `400`, a `created` of a minute ago, `content` ending `(unknown key \"proof\" for mode \"digest\"); nothing was sent or
written"}`. The second: `200`, a minute ago, `{"mode":"digest","dryRun":true,...` (`would_send` the active contacts when the
schedule changed since the last notice, `0` on a quiet week; `sent` 0) - one row of a minute ago. No first row and TWO second rows
of a minute ago: v7 answered the first body (as a dry run - nothing sent, nothing written), the deploy did not land - paste it back.
No row, or an old `created`: read `select status_code, timed_out, error_msg, created, content from net._http_response order by
created desc limit 3;` (a timeout or a connection error shows in `timed_out` / `error_msg`).] The first live v8 run is the next
Monday digest (11:00 UTC). Read it in the function logs - `function_edge_logs`: the POST 200 on version 8, and the line
`[office-notifications] mode=digest dryRun=false via=cron` - not in `net._http_response`: the job keeps pg_net's 5 s default
timeout and a digest takes about 6 s (the 10/12 digest: 5856 ms, "2026-10-26 - the PGRST303 retry" above), so its row may read
`timed_out` with no status - pg_net giving up waiting, not the function failing.

**Observed** (deploy, 2026-11-28 - the log and the PASTE THIS BACK block Faraz pasted back, read again by Claude Code): first the
weekly job's body, read-only (Cowork, 2026-11-28 17:38Z - the statement of "Before the deploy" verbatim): one row,
`silvis-office-digest-weekly`, `0 11 * * 1`, `active` true, `body_is_mode_digest` true. The dry run
(`deploy-office-body-20261128T175141Z.log`, 17:51:41Z): nothing deployed, the live copy the deployed v7. The real run started
17:54:01Z from the main clone at `99d1b59`. Step 0: the repo file the pinned hash (`91a209cd55f5...`); CLI 2.120.0, the
`supa-silvis` workdir linked to `bzhsroegtagqhutbnsrp`. Step 1: `office-notifications` ACTIVE, `verify_jwt` false, v7. Step 2: the
backup in the workdir's `backup-office-body-20261128T175401Z` folder, the deployed v7 byte for byte (`fb37ea31885c...`,
CRLF-normalised). Step 3: the repo file staged (`91a209cd55f5...`). Step 4: the clock Sat 17:54 UTC, Sat 17:54 after DEPLOY was
typed. Step 5: the deploy answered `Deployed Functions.` Step 6: ACTIVE, one version up, `verify_jwt` false - v8 (`functions list`
read from the log by Claude Code afterwards: updated 2026-11-28 17:54:16 UTC; `calendar-sync` v8, `daily-reminder` v12,
`east-feed-refresh` v2 and `send-notification` v13 unchanged), and the re-download the staged file (the script compares
CRLF-normalised hashes; Claude Code hashed the workdir's re-downloaded copy afterwards: `91a209cd55f5...`, the repo file's byte for
byte). Step 7: the unauthenticated POST 401. The source's own header still reads `v8 on base v7 - prepared, NOT deployed` (pinned
in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v8, and that wording flips, with
its pin, at the next source change. The pg_net proof and v8's first live run were not observed at the deploy - the next paragraph
has what was read since.

**Observed** (the pg_net proof, 2026-11-28 - the statements above, each run once by Cowork on Faraz's authorization, everything
else read-only; the values pasted back and recorded by Claude Code): first `functions list` -
`office-notifications` ACTIVE, version 8, `verify_jwt` false, updated 2026-11-28 17:54:16 UTC. The first read-back of each body
found its answer. The first body (the key `proof`): `net._http_response` id 1766, `400`, `timed_out` false, `error_msg` null,
created 2026-11-28 22:34:06.910894+00, content byte for byte the expected error:
`{"error":"the body must be a JSON object with a mode and that mode's keys only (unknown key \"proof\" for mode \"digest\"); nothing was sent or written"}`.
The plain dry run: id 1767, `200`, `timed_out` false, `error_msg` null, created 2026-11-28 22:34:13.755147+00, content starting
`{"mode":"digest","dryRun":true,"message":"No changes since last digest","would_send":0,"sent":0,` - a quiet week, nothing sent
and nothing written - and then the digest's East section (its lines stay out of this public record). v8 answered both bodies (v7
would have answered the first as a second dry run): the proof passed. Not observed yet: v8's first live run, the Monday digest of
2026-11-30 11:00 UTC (read `function_edge_logs`, as above).

Rollback: section 7 (the backup the script took is the deployed v7; with v7 back a body it cannot parse reads as `{}` again -
section 5's lines keep their `Invoke-RestMethod` bodies either way; nothing else to undo).

### 2026-12-04 - the day cover in the calendars, the reminder and the digest (calendar-sync v9, daily-reminder v13, office-notifications v9; Prompt 43, the second ship)

*Status: DEPLOYED 2026-12-05 15:21:30 UTC by Faraz (`deploy-day-cover-functions-r2.sh`, log
`deploy-day-cover-functions-20261205T152037Z.log`, DEPLOYED AND VERIFIED): `calendar-sync` v8 -> v9, `office-notifications` v8 -> v9
and `daily-reminder` v12 -> v13. Prepared 2026-12-04 by Claude Code on branch `p43-ship2` (Faraz 12/3, Prompt 43 part D; his go to
start it 12/4) and built again that evening on top of Prompt 44 - the swap - on branch `p43-ship2-swap` (his go), merged as main
`74f92d7` (the calendar file live as 2026.12.04c, build `9e0751d`; the 12/4 kit without `-r2` is superseded: it stages the version
without the swap); the paragraphs below are the plan as prepared, then the observed paragraphs (the deploy; the proof and the first hourly runs).*

Why: since 2026-12-04 a day may carry a day cover - one of the roster's surgeons takes the day part of the primary's shift and the
primary keeps the rest (Prompt 43; the app live as 2026.12.04a, the three columns `schedule_days.day_cover_id` / `day_cover_start`
/ `day_cover_end` applied the same day as revision ad - `docs/SCHEMA-REVIEW.md`). The app shows it everywhere. These three
functions read `schedule_days` with the columns they name, so each still reads a covered day as the primary's whole day: the
subscribed calendars do not show the cover, he gets no reminder the evening before, and the office's weekly digest does not report
a cover that was set, changed or removed.

The change, one reading of a row for all three: the plain-JS `@dayCover` block (byte-identical in the three; inside `@icsCore` in
`calendar-sync`) answers a row's cover as the app does - `dcOfRow(row)` is `helpers.js` `dayCoverOf(dayRowToAssignment(row))`,
`dcHours` is `dayCoverHoursLabel` ("7a-5p"), `dcKeeps` is `dayCoverPrimaryHours` ("5p-7a"); `test/edge-functions.test.js` runs the
block against those helpers over a table of rows. A cover stands only beside a roster primary and is never the day's primary;
anything else reads as no cover. Since Prompt 44 (revision ae) a cover may be the day's backup - the swap - and `dcIsSwap(row)` is
`dayCoverIsSwap`. Each function's schedule read names the three columns beside the ones it named.

- `calendar-sync` (v8 -> v9). The cover's own feed gets an all-day event per run of days he covers with the same hours: "Silvis
  Day cover 7a-5p", UID `silvis-<start>-cover@silvis-call`, its first line the day part - "07:00 -> 17:00 Mon (Central)", over
  several days "07:00 -> 17:00 each day, Mon -> Wed (Central)" (the arrow is the feed's own). The group feed's run is the same
  primary, backup AND cover (who and when), and its title names him: "P Fierce - D Acton 7a-5p - B Philip" (middle dots in the
  feed). Every description of a run with a covered day carries, between its Primary and Backup lines, "Day cover: Acton 7a-5p
  (Fierce keeps 5p-7a)" - the primary's own run (its title stays "Silvis Primary") and the backup's included; where the days of
  a run differ the line lists them, "none" for a day without one. `?timed=1`: the cover gets a timed event for his hours ("Silvis
  Day cover Call", UID `silvis-<day>-cover@silvis-call`, "Shift: 07:00 to 17:00 (Central)") and the day's other events the same
  Day cover line; the primary's timed event keeps 07:00 -> 07:00. The app's own calendar file (`helpers.js` `buildICSEvents`)
  writes the same events (`test/exports.test.js` compares the two, VEVENT for VEVENT).
- `daily-reminder` (v12 -> v13), the hourly reminder only. On the eve of a covered day three people are reminded - the primary
  and the backup first, in v12's order, then the day cover (role `cover` in the answer; phone tag
  `silvis-reminder-<yyyymmdd>-cover`): the e-mails go one after another without a pause, so the two holders' go out before the
  cover's, as they do today, and if the e-mail service refuses a burst the cover's is the first of the three at risk (the
  followers' come after it; `docs/SILVIS-CALL-RULES.md` section 8 item 35 (e)). The cover is reminded like the two holders: at his own reminder hour, on his own `shift_reminders_email` /
  `shift_reminders_push`, his followers with him; a follower of two of the day's three gets one reminder for each, as a follower
  of the primary and the backup does today.
  Every reminder of that day says who has which hours: "Tomorrow you are on Silvis PRIMARY call, 5p-7a; the day cover is Acton
  (7a-5p) and the backup is Philip." / "Tomorrow you are the Silvis DAY COVER, 7a-5p; the primary is Fierce (5p-7a) and the backup
  is Philip." / the backup's "...; the primary is Fierce (5p-7a) and the day cover is Acton (7a-5p)." - a follower and a phone
  read the same in one line. The words are the plain-JS `@reminderWords` block. The modes `open-shifts` and `offers` read no cover.
- `office-notifications` (v8 -> v9), the digest. A cover set, changed (who or when) or removed since the last notice is a line of
  its own between the day's Primary and Backup lines: "Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)"; so is a cover
  set again, the same, beside a new primary (the database clears a cover with its primary), so the office reads who keeps the
  night. The baseline keeps a covered day's cover as `d` ("s3|07:00|17:00") beside `p`, `b` and `x`, and stays version 2: a
  baseline v8 wrote is a usable baseline whose days read as "no cover". The baseline a publish or a rebaseline writes carries the
  covers too, so a cover a later publish notice lists is not reported again (a publish notice sent before the deploy wrote v8's
  baseline: the first digest lists its covers once more). The publish mode's own list is unchanged: the app already sends a cover
  change as an item this function prints (`helpers.js` `officePublishChange`).

A SWAP day (Prompt 44, revision ae; `docs/SILVIS-CALL-RULES.md` section 8 items 34 and 35 (k)-(m)) - the day's cover is also its
backup, and the two trade places for the day part: the primary backs the cover up in the cover's hours, the cover backs the
primary up the rest of the shift. `calendar-sync`: every event keeps its title and times - the cover keeps both of his, the day
cover's and the backup's - and every description's Backup line says who backs up the day part, "Backup: Philip (Fierce backs up
7a-5p)" (the app's week rows' words); the group title names the backup of record ("P Fierce - D Philip 7a-5p - B Philip").
`daily-reminder`: TWO people are reminded - the primary, then the cover ONCE, as the cover (the backup's entry is his: `on_call` 2,
the tags `-primary` and `-cover`), each told who backs up when: "Tomorrow you are the Silvis DAY COVER, 7a-5p, and the BACKUP
5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p." (subject "... you are the Silvis DAY COVER and BACKUP") and "Tomorrow
you are on Silvis PRIMARY call, 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you up 5p-7a.";
a follower and a phone read it in one shorter line that names what the primary keeps once (a notice's first line holds 180
characters).
`office-notifications`: the Day cover line names the swap - "Philip 7a-5p
(Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)", the app's own words - and a swap that begins or ends with a change
of backup prints that line too, beside its Backup line - but once v9 is deployed a swap a publish notice already announced is not
reported again (the notice prints the cover and the backup without the swap's words, rules doc item 34 (j), and its baseline
holds the swap; a notice sent before the deploy writes v8's baseline, so the first v9 digest lists the swap once more); the baseline needs nothing new (a swap is a cover whose id is the day's
`b`). Revision ae was applied 2026-12-05 01:15:58Z and the week's two swaps (Mon 12/7, Tue 12/8)
stand: since these three were deployed (2026-12-05 15:21 UTC) the subscribed calendars, the reminder and the digest read them as
swaps, as the app's calendar file has since 2026.12.04c. The swap
changes nothing on a covered day that is no swap: `test/edge-functions.test.js`'s check "P43 swap (6)" holds a covered week that
is no swap, on 16 schedules, to hashes of what the version reviewed on 12/4 (`c44df28`, before the swap) gives - every answer,
e-mail, phone notice, log line, baseline and calendar (`P43S_CAPTURE=<a folder with its three files>` captures them again).

A schedule without a cover - every day before 2026-12-04 - is read, written and worded by all three exactly as before: the same
events and UIDs, the same two reminders with the same words and tags, the same digest lines and the same baseline shape (no `d`
key at all). Once covers stand, a day without one is still reminded and reported as before; in the calendars a run without a
covered day is written as before, and a run that holds one is drawn anew (below). No new secret, table, RPC or cron change; the
crons' bodies are unchanged. `send-notification` (v13) and `east-feed-refresh` (v3) are not touched. `test/edge-functions.test.js`
holds this to the byte: its check "P43 ship 2 (6)" holds the prepared versions, on 28 schedules without a cover, to hashes of what
the deployed versions (main `bfbba01`'s files) give on the same schedules - every answer, e-mail, phone notice, log line, baseline
and calendar (`P43_CAPTURE=<a folder with those three files>` captures the hashes again).

What the first runs do, so that nothing surprises: a subscribed group calendar re-draws the days from the first covered day of a
run (the pair's run splits there - new UIDs for its later parts, which a subscription handles as delete and add), and every
description of a run that holds a covered day gains its Day cover line ("none" on the run's other days); the cover's calendar
gains his events at its next refresh; the cover gets his first reminder the evening before his next covered day; and the first
digest lists every cover that stands then, from today on, as "no day cover -> ..." - the baseline v8 wrote does not know them (a
cover on a day already past is never listed), even a cover a publish notice sent before the deploy already announced.

The order: revision ad first - applied 2026-12-04 14:34:24Z (`docs/SCHEMA-REVIEW.md`, "2026-12-03 - the day cover (revision
ad)"). The three versions name its columns: without them every read is a 400 and each function answers 502 (a calendar keeps its
last good copy, the reminder reminds nobody, the digest sends nothing and keeps its baseline, and the app's publish notice and a
rebaseline - which read the schedule first too - send and write nothing) - never a run that silently leaves the covers out; the
deploy script reads the columns first and stops if they are not there. Then the three in one run, any day, but not from :50 to
:05 of any hour (the hourly reminder, the 13:00 UTC offers run, the Monday open-shifts run and the Monday digest all start at
:00). The push to `main` comes first - it carries the app's own calendar file (a new app version), and the script runs from
`main`: until the deploy the download shows the cover and the subscribed feed does not - both are valid calendars; after it the
two write the same events.

The deploy: `deploy-day-cover-functions-r2.sh` in the private apply-scripts folder (machine paths keep it out of this repo), run from
a clean `main` that carries this change - `deploy-rest-retry.sh` cut down to these three functions. `--dry-run` first: it checks
the CLI and the `supa-silvis` link, reads `functions list` (the three ACTIVE, `verify_jwt` false - the calendar apps and pg_cron
send no JWT), reads the three cover columns once through the REST API with the public key (HTTP 200 - revision ad is there; 400 -
stop), downloads the three live functions into a fresh backup folder and stops unless each is its deployed version byte for byte
(CRLF-normalised: `calendar-sync` v8 `c11c4ff3d8eb...`, "2026-10-26 - the PGRST303 retry" above; `daily-reminder` v12
`44039dc61c49...`, "2026-11-27 - the close summary as text"; `office-notifications` v8 `91a209cd55f5...`, "2026-11-28 - the body
fails closed" - anything else was deployed outside these records: stop), and stages the three new files against the hashes it
pins (`test/edge-functions.test.js` pins the same bytes, `DAY_COVER_DEPLOYED_SHA256` - `DAY_COVER_PREPARED_SHA256` until the deploy); nothing is deployed. The real run reads the
clock, asks for DEPLOY in capital letters at the terminal, reads the clock again, deploys the three one at a time - `calendar-sync`,
`office-notifications`, `daily-reminder`, each `--no-verify-jwt --use-api` - reads `functions list` again (each one version up,
`verify_jwt` still false), downloads each again and compares it with the staged file, and checks that an unauthenticated GET of
`calendar-sync` answers 200 with `BEGIN:VCALENDAR` and an unauthenticated POST to each of the other two answers 401. Then its PASTE
THIS BACK block, for the record step.

The proof after it (Faraz, the SQL editor - the secret is read from Vault, never typed; never a `curl.exe -d` body from PowerShell
5.1): the reminder's dry run, then the digest's -
```sql
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/office-notifications',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"mode":"digest","dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
-- pg_net answers asynchronously: wait 20-30 s, then read the two dry runs' OWN answers (neither pattern matches a live run's)
select status_code, created, content::jsonb->'date_tomorrow' as tomorrow, content::jsonb->'on_call' as on_call,
       content::jsonb->'results' as results, content::jsonb->'push'->'tags' as tags
from net._http_response where content::text like '{"date_tomorrow":"%","current_hour":%,"dry_run":true,%' order by created desc limit 1;
select status_code, created, content::jsonb->'total_day_changes' as day_changes,
       (content::jsonb->'sample'->>'html') like '%<li>Day cover: %' as has_day_cover_line
from net._http_response where content::text like '{"mode":"digest","dryRun":true,%' order by created desc limit 1;
```
[The first: `200`, a `created` of a minute ago. On the eve of a covered day `results` holds an entry with `"role": "cover"` and
`tags` one ending `-cover` (with the day's backup `on_call` is 3 and there are three tags; with the backup slot open, 2 and two;
on the eve of a swap day 2 and two, `-primary` and `-cover` - the cover is the backup, reminded once);
on the eve of a day without a cover it is v12's answer - `on_call` 2, the two roles, two tags (the proof of the new code is then
`functions list` and the re-download; run the dry run again on the eve of a covered day to see the cover's entry). The second:
`200`, a minute ago; while a cover stands that the last notice did not report, `day_changes` counts it and `has_day_cover_line` is
true - only that proves v9: with other changes pending and no unreported cover, `day_changes` counts them and
`has_day_cover_line` is false, which v8 answers too; on a quiet week both are empty (the answer is "No changes since last
digest"). Nothing is sent or written by either. No row, or an old `created`: read `select status_code, timed_out, error_msg,
created, content from net._http_response order by created desc limit 3;`.] The calendar, from PowerShell (a public feed - no
secret): `curl.exe -s "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/calendar-sync" | Select-String "SUMMARY:P .* D "`
prints the group feed's title of every run that names a cover ("P Fierce - D Acton 7a-5p - B Philip"; Windows PowerShell may print
each middle dot as two odd characters) once a cover stands in its window, and nothing before. It searches the titles, not the
descriptions: the feed folds a long line at 75 bytes, so a search for "Day cover" can print half a line or miss it.
`...calendar-sync?surgeon=<the cover's code>` then holds his `SUMMARY:Silvis Day cover <hours>` event.

**Observed** (deploy, 2026-12-05 - the logs, the PASTE THIS BACK block Faraz pasted back and Claude Code's own first try, read again by Claude Code).
Claude Code first tried the deploy on Faraz's go in chat (14:15:03Z, log `deploy-day-cover-functions-20261205T141503Z.log`): its
`--dry-run` stopped at step 1 - `functions list` failed with nothing on its error stream (the log holds that stream; the script
keeps the CLI's standard output, which it did not print); Claude Code then found no CLI token in that session's environment and no login file under its `~/.supabase`, and read no further. Nothing
was read from the project or deployed by that try. Faraz then ran the script on branch main at `c061691`: the dry run (`deploy-day-cover-functions-20261205T151901Z.log`, 15:19:01Z) - nothing
deployed, the three live copies the deployed versions. The real run started 15:20:37Z. Step 0: the three repo files the pinned
hashes (`ddca8fb4fc9c...`, `186bcd29e359...`, `125cbd9be65c...`), the CLI 2.120.0, the workdir linked to `bzhsroegtagqhutbnsrp`.
Step 1: the three ACTIVE, `verify_jwt` false - `calendar-sync` v8, `office-notifications` v8, `daily-reminder` v12 (updated
2026-10-27 03:30:11, 2026-11-28 17:54:16 and 2026-11-28 15:41:28 UTC: the versions of the records). Step 2: the cover columns'
read 200. Step 3: the backups in the workdir's `backup-day-cover-functions-20261205T152037Z` folder, the deployed versions byte
for byte (`c11c4ff3d8eb...`, `91a209cd55f5...`, `44039dc61c49...`, CRLF-normalised). Step 4: the three staged, the pinned hashes.
Step 5: the clock 15:20 UTC, 15:21 after DEPLOY was typed (by Faraz). Step 6: each deploy answered `Deployed Functions.` Step 7:
ACTIVE, one version up, `verify_jwt` false - `calendar-sync` v9 (updated 15:21:25 UTC), `office-notifications` v9 (15:21:27 UTC),
`daily-reminder` v13 (15:21:30 UTC), each re-downloaded copy the staged file. Step 8: the unauthenticated GET of `calendar-sync`
200 with `BEGIN:VCALENDAR`, the unauthenticated POSTs to `office-notifications` and `daily-reminder` 401. Read again by Claude
Code afterwards: `functions list` through the Supabase API (the three as in step 7; `east-feed-refresh` v3 and `send-notification`
v13 unchanged); the workdir's re-downloaded copies hashed - the repo files' bytes; and the public feeds, no key - the group
feed's Mon 12/7 - Tue 12/8 bar reads "P Fierce - D Philip 7a-5p - B Philip" (middle dots in the feed) with "Backup: Philip (Fierce backs up 7a-5p)" (the
week's two swaps) and Thu 12/10 "P Fierce - D Philip 7a-5p - B Khan"; `?surgeon=AFP` holds his "Silvis Day cover 7a-5p" events
(`silvis-2026-12-07-cover`, `silvis-2026-12-10-cover`). The sources' own headers still read `v9 on base v8 - prepared, NOT
deployed` and `v13 on base v12 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copies
stay byte-identical to the deployed v9, v9 and v13 until the next source change. The two dry-run proofs above and the first runs
were not observed at the deploy - the next paragraph has what was read since.

**Observed** (the proof and the first hourly runs, 2026-12-05 - another session's PASTE THIS BACK block, which Faraz pasted back,
and the edge logs, read again by Claude Code). The two dry runs above ran once each in a separate session, from a prompt Claude Code
wrote at Faraz's ask ("Send me the prompt for Claude code to do this sql"), which he sent to that session: the prompt calls itself
his go for exactly its statements - these two, the `min_version` raise (`docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap
(revision ae)", its observed paragraph on the minimum version) and read-only reads - and tells that session to use the Supabase
connector's `execute_sql`, the SQL editor being Faraz's own for any step that is refused (the block does not say which tool ran
them). Their answers were read by request id: the two reads above with `id` added, `where id = <the id>` in place of their patterns
and their `order by created desc limit 1`. Read first (that session's clock 19:25:15Z): tomorrow's row, 12/6 - `s3` primary, `s2`
backup, no cover; the covers from today on - Mon 12/7 and Tue 12/8 still swaps (primary `s5`, backup and cover `s4` 07:00-17:00) and
Thu 12/10 a cover (`s4` 07:00-17:00, backup `s1`); and the digest state's `last_digest_at`, 2026-11-30 11:00:08Z (a publish notice
stamps `last_publish_at` instead, which was not read). The posts went out after 19:25:45Z by that clock: `daily-reminder` with
`{"dryRun":true}`, request 1952, and `office-notifications` with `{"mode":"digest","dryRun":true}`, request 1953. The reminder's
answer: `200`, created 19:25:58.547838Z (`created` is pg_net's row stamp; it reads earlier than the POST times below),
`date_tomorrow` 2026-12-06, `on_call` 2, `results` the primary and the backup `skipped_wrong_hour`, `tags`
`silvis-reminder-20261206-primary` and `silvis-reminder-20261206-backup` - v12's shape, as above for the eve of a day without a
cover, so it does not show the cover. The digest's: `200`, created 19:26:02.02398Z, `total_day_changes` 23, `has_day_cover_line`
true - a Day cover line, which only v9 writes: the proof of v9 passed. Neither sent anything: the reminder's own lines say `sent=0`
for the two holders, for their followers and for the phone push (`dry_run composed=0 devices=0`), and the digest's answer carried
`sample`, which only its dry-run branch returns, before any send or baseline write. The edge logs, read by Claude Code through the
connector (read-only): pg_net's POST 200 to `daily-reminder` on version 13 at 19:25:59.941Z, among its lines `central=2026-12-05
Saturday 13:00 tomorrow=2026-12-06 dryRun=true`, `tomorrow on-call: s3=primary, s2=backup` and `done: sent=0 failed=0 wrong_hour=2
off=0 no_email=0 (hour=13)`; and to `office-notifications` on version 9 at 19:26:03.580Z, among its lines `mode=digest dryRun=true
via=cron` and `day_changes=23 vacation_changes=0` - the only POSTs to the two from 19:20 to 19:35 UTC. v13's first hourly run, the
cron's, at 16:00 UTC: POST 200 on version 13 at 16:00:07Z, among its lines `central=2026-12-05 Saturday 10:00 tomorrow=2026-12-06
dryRun=false`, one `PGRST303` answer to its `schedule_days` read, retried after 1000 ms (attempt 1 of 3), then `tomorrow on-call:
s3=primary, s2=backup` and `done: sent=0 failed=0 wrong_hour=2 off=0 no_email=0 (hour=10)`; the runs at 17:00, 18:00 and 19:00 UTC
POST 200 on version 13 too. Not observed yet: the first reminder of a covered day (the evening of Sun 12/6, the eve of the swap day
Mon 12/7 - the primary and the cover reminded), the first live weekly digest on v9 (Mon 12/7 11:00 UTC).

Rollback: section 7 (the three backups the script took are the deployed v8, v12 and v8). With them back the subscribed calendars,
the reminder and the digest read a covered day as the primary's whole day again, as before this ship (the app's calendar file
still names the cover); a baseline v9 wrote carries
`d` keys, which v8 does not read - and a baseline v8 writes while it is back (a digest, a publish notice, a rebaseline) has none,
so after a later deploy of v9 the first digest lists the standing covers once more. And the other direction: a rollback of
revision ad itself (its columns dropped) needs these three rolled back FIRST - v9 / v13 / v9 name the columns in their reads.

### 2026-12-07 - the offers mode asks only those whose call dates meet the period (daily-reminder v14; gap 6 of the 2027 project)

*Status: DEPLOYED 2026-12-09 03:18:42 UTC by Faraz (the steps of `deploy-gap6-reminder.sh` as PowerShell commands, run by hand
in one window): `daily-reminder` v13 -> v14. Prepared 2026-12-08 (UTC) by Claude Code (SIL) on branch `sil-gap6-offer-pools`,
merged as main `d6e4d9f`. It went out on the three sessions' AGREE (Faraz, 12/7 23:25 CT: "You three can edit things as you see
fit even for live app changes and database changes. Make sure all three are in agreement.") - SIL's, DAV's (12/8 07:15 CT) and
SEC's (07:22 CT), each at the source's sha256 `fa6a08e86182...` - and Faraz's own "Yes" (12/8 07:08 CT), one deploy at a time,
announced first. The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*

Why: Dr. Fierce takes no call from 2027-01-01 (his "Call until" 2026-12-31 is in Setup since 2026-12-08 03:19:44Z). v13's mode
`offers` asks, reminds and rolls every active, non-outside roster surgeon for every period, so the next period's heads-up, its
reminders and its close roll call would still name him.

The change, in `daily-reminder` only (v13 -> v14): `otmPoolIds(roster, period)` in the plain-JS `@offerTimeline` mirror - the
mirror of `helpers.js` `offerPoolIds(roster, period)`; `test/offers-timeline.test.js` runs both against the fixture's
`poolByPeriod` cases and on 400 seeded random rosters and periods. An entry whose call dates leave the WHOLE period (`activeTo`
before its `start_day`, or `activeFrom` after its `end_day`; ISO strings only) is not in that period's pool; one day inside keeps
him. `runOffers` reads each period's own pool for the heads-up, the roll call and the close summary. A roster without call dates
is asked, reminded and rolled exactly as in v13. The hourly reminder, the open-shifts mode, the e-mails' words, the
compare-and-swap and the crons are untouched; no new secret, table, RPC or cron change.

The order: the client (`helpers.js` `offerPoolIds` / `offerDeadlineNotices`, and the page's Periods card, Close now, Remind and the
heads-up notices) and this deploy go in either order. Until a period that starts after 2026-12-31 is on file, v13 and v14 answer
the same.

The deploy (a session with the CLI linked, or the Supabase connector's deploy, on the three AGREEs):
1. Back up the live v13: download it and hash it - `125cbd9be65c352a9a057338417e062f71dfb0d75c03310f048c4c31b51d6749`
   (`DAY_COVER_DEPLOYED_SHA256` in `test/edge-functions.test.js`). Any other hash: stop.
2. Deploy the merged source, `--no-verify-jwt --use-api` (the header's deploy line); its sha256 is the one
   `GAP6_DEPLOYED_SHA256` pins in `test/edge-functions.test.js` (`GAP6_PREPARED_SHA256` until the deploy).
3. Download it back and hash it: the same bytes (CRLF-normalised).
4. The offers dry run, as section 5's `daily-reminder` block gives it (`{"mode":"offers","dryRun":true}` with the cron secret):
   200, nothing sent.
5. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.

**Observed** (deploy, 2026-12-08 CT - Faraz in Claude Code's (SIL's) chat, and SIL's own reads afterwards). The live function was
v13 until the deploy: version 13, ACTIVE, `verify_jwt` false, read through the Supabase connector by SIL at 16:55, 18:24, 19:30 and
21:15 CT (its source `125cbd9be65c...` at 16:55 and 19:30) and by SEC five times from 19:30 to 21:14 CT. Faraz held the deploy
until the evening (09:02 and 09:03 CT, then 18:23 CT: "Check again at 730"); at 21:15 CT he asked to run it from PowerShell, so SIL
gave him the script's steps as PowerShell commands, one window: (1) a fresh folder under `$env:TEMP` (`gap6-<stamp>`) with three
workdirs - `deploy`, `backup`, `check` - each with a `project_id`-only `supabase\config.toml`; (2) the source from
`raw.githubusercontent.com` at `d6e4d9f` into `deploy`, its `Get-FileHash` equal to `fa6a08e86182...` (the file holds no CR, so
its raw hash is the pinned one); (3) `supabase functions download daily-reminder --use-api` into `backup`, its `Get-FileHash`
equal to v13's `125cbd9be65c...`; (4) `supabase functions deploy daily-reminder --no-verify-jwt --use-api` from `deploy`; (5) the
same download into `check`, its `Get-FileHash` equal to `fa6a08e86182...`. Each check prints True or False; Faraz reported
"deployed" at 21:19 CT. Nobody else saw his window, so the proof is what was read since. Read by SIL through the Supabase connector
at 03:19Z: `daily-reminder` version 14, ACTIVE, `verify_jwt` false, updated 2026-12-09 03:18:42 UTC; its `index.ts` 164,123 bytes,
no CR, sha256 `fa6a08e86182...` - main's file, `GAP6_DEPLOYED_SHA256` (`calendar-sync` v9, `office-notifications` v9,
`send-notification` v13 and `east-feed-refresh` v3 unchanged). Then three POSTs through pg_net, by the connector's `execute_sql`
(the cron secret read from Vault inside the database, never typed): without the secret (request 2043) 401
`{"error":"unauthorized"}`; `{"mode":"offers","dryRun":true}` (request 2044) 200 - `dry_run` true, `periods` 0, `reminded` 0,
`closed` 0, `sent` 0, `failed` 0 - as v13 answered that morning (request 2028, 13:14Z); and `{"dryRun":true}` (request 2045) 200 -
`dry_run` true, `sent` 0, `failed` 0 (hour 21: `on_call` 2, `skipped_wrong_hour` 2). The source's own header still reads `v14 on
base v13 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the
deployed v14 - that wording flips, with its pin, at the next source change. Not observed yet: the first live offers run over a
period that starts after 2026-12-31 (none is on file).

Rollback: deploy the v13 backup from step 1 (the same flags), download it back, hash it - section 7 says where this deploy's
backup is.

### 2026-12-16 - the gap weeks (east-feed-refresh v4; Astra's A9)

*Status: DEPLOYED 2026-12-16 16:58:42 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat ("Yes",
10:44 CT - his answer to "Want me to deploy the new daily East refresh (east-feed-refresh v4) now and run those checks?"):
`east-feed-refresh` v3 -> v4, live as the platform's version 6. Its live copy is this file with ONE character stored as itself -
line 1018's escape of the byte-order mark (the observed paragraph says why); the same behaviour, and Faraz kept it as it is
(11:09 CT, "Yes"). Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/a9-gap-weeks` - Astra's A9 in the 12/15 review, on
Faraz's go of 12/16 (09:03 CT, "Okay for all of those" - SIL's plan: A9 whole, the app, the rules and this function in one
change, first planned for January, after the holiday freeze of 12/22 - 1/3). Faraz moved it up the same morning ("Can we do a9
now?", 10:22 CT; "Merge", 10:24 CT): the client went to main on that go (main `4cd6a2e`, live as 2026.12.16g). The paragraphs
below are the plan as prepared, then the observed paragraph (the deploy).*

Why: Davenport can publish a week, skip the next and publish the one after. The published coverage was the bounds - the first
published Monday to the last published week's Sunday - so the rules read a skipped week as published (no published row: "no East
call", the forecast ignored), and both refreshes deleted the skipped week's forecast rows with every other Monday between the
bounds. A busy forecast for that week went unseen twice over, and the week read as clear when nobody knew.

The change, in `east-feed-refresh` only (v3 -> v4): `coverageOf` in the `@eastRefresh` mirror returns the published Mondays
beside the bounds (`mondays`: sorted, once each) and `coverageGaps` names the Mondays between the first and the last that are not
published - east-feed.js's, function for function (`test/edge-functions.test.js` pins them behaviour-equal under six time zones).
Step 5's prune deletes the forecast rows of the published weeks by their own Mondays (`east_forecast?week_monday=in.(...)`,
calendar Mondays only) in place of `week_monday=gte.<from>&week_monday=lte.<to>`. The answer and the audit detail gain
`missingMondays` (the skipped weeks; the coverage carries its `mondays` too), and the summary's prune clause counts the published
weeks and adds "N week(s) between them not published (...) - their forecast kept". A gap is a note, never an error: `ok` stays
`true`. The same reads and the same writes in the same order; no new secret, table, RPC or cron change; `dryRun` reports the same
(`would.prune` is the coverage with its Mondays) and writes nothing.

The client, in the same change: `rules.js` reads a day as published only when its own week's Monday is in the set
(`rdInPublishedCoverage`; `eastPublishedOn` is the public reading the generator's snapshot and the day summary share), so a
skipped week reads as unpublished - the forecast, the week lists and `east-unknown` apply there as for any unpublished week.
`east-feed.js` `forecastOutsideCoverage` keeps a skipped week's forecast (`coverageHasDay`), `helpers.js` `planHolidays` reads
the same, Setup > East feed names the skipped weeks beside the coverage, and the in-app Refresh from Davenport prunes the same rows
as v4 and names the gap in its toast and its audit row. A coverage without the set (an older caller) keeps the bounds' reading.

The order: either is safe. v3 beside the new client: v3's 10:30 UTC run still deletes a skipped week's forecast rows (every
Monday between the bounds), so the new rules find no forecast there and read the week as unknown (`east-unknown`, a soft) until
the forecast is written again; the new client's own Refresh keeps those rows. v4 beside an older client: the older client reads
a skipped week as published (the bounds) and ignores its forecast, as it does today, and its own Refresh deletes those rows. While
Davenport skips no week inside the main window, v3 and v4 delete the same rows.

The deploy (a session with the CLI linked, or the Supabase connector's deploy, on Faraz's go; outside the freeze, 12/22 - 1/3,
and outside 10:20 - 10:35 UTC, the daily run):
1. Back up the live v3: download it and hash it - `0291ed8628defb4abc666b8093cdbf0705a6c3ef0011a9eba655eeedcbda461c`
   (`EAST_LISTS_DEPLOYED_SHA256` in `test/edge-functions.test.js`). Any other hash: stop.
2. Deploy the merged source, `--no-verify-jwt --use-api`; its sha256 is the one `GAP_WEEKS_DEPLOYED_SHA256` pins in
   `test/edge-functions.test.js` (`GAP_WEEKS_PREPARED_SHA256` until the deploy).
3. Download it back and hash it: the same bytes (CRLF-normalised).
4. An unauthenticated POST: 401 `{"error":"unauthorized"}`.
5. The dry-run proof: the `net.http_post` statement of section 3's "2026-11-11 - the East week lists" (the secret read from
   Vault, never typed), read back with the gap in view -
```sql
select status_code, content::jsonb->'ok' as ok, content::jsonb->'errors' as errors,
  content::jsonb->'missingMondays' as missing, content::jsonb->'would'->'prune' as prune
from net._http_response where content::text like '{"dryRun":true%' order by created desc limit 1;
```
   [`200`, `ok` `true`, `errors` `[]`, `prune` carrying `mondays`, and `missing` the weeks Davenport skipped inside the main
   window (`[]` when none).]
6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.

**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next).
Step 1: the live function read back - `east-feed-refresh` version 3, ACTIVE, `verify_jwt` false, updated 2026-11-30 18:43:25 UTC;
its `index.ts` 69,409 bytes, sha256 `0291ed8628de...` - main `4bb1a85`'s file, `EAST_LISTS_DEPLOYED_SHA256` - kept as the rollback
copy. Step 2: main's file uploaded three times (`deploy_edge_function`, `verify_jwt` false). Version 4 (16:50:45 UTC) and version
6 (16:58:42 UTC) read back 71,775 bytes, sha256 `b215dd4fedf1...`: line 1018's six-character escape `\uFEFF` - the byte-order mark
`refreshBody` strips from a body - arrived as the character itself. Version 5 (about 16:54:47 UTC), SIL's over-correction, read
`/^\\uFEFF/` there - a backslash, then `uFEFF`: a body that starts with a byte-order mark would have been refused 400 (fail closed)
instead of read; it was live about four minutes and nothing called it. Why no upload carries the escape: a Claude session's
tool-call path turns a non-ASCII escape (a backslash, `u` and four hex digits) in an argument into its character - read-only
probes: an escaped accented letter arrived as the letter and the escaped mark as the mark, while an escaped ASCII letter stayed six
characters - so the connector receives the character however it is escaped. Step 3: the live copy is this file byte for byte
once that one character is written back as the escape (`f5bf63d986c6...`, `GAP_WEEKS_DEPLOYED_SHA256` - checked by script); the
same regex, the same behaviour. Its own sha256 is `GAP_WEEKS_LIVE_SHA256` (`b215dd4fedf1...`), which
`test/edge-functions.test.js` derives from this file. Step 4: an unauthenticated POST (curl, the body `{"dryRun":true}`) - 401
`{"error":"unauthorized"}`. Step 5: the dry-run proof - the 2026-11-11 statement above, through the connector's `execute_sql`
(the cron secret read from Vault inside the database, never typed): `net._http_response` id 2246, `200`, `timed_out` false,
created 17:04:33Z - `dryRun` true, `ok` true, `errors` `[]`, `missingMondays` `[]`, `would.prune` the coverage 2026-11-16 ..
2027-02-21 with its 14 Mondays (2026-11-16 .. 2027-02-15), `weeks` 14, would upsert 14 rows and 46 extra weeks, the lists and the
vacations trusted. Nothing was written: no `east.refresh` audit row since 16:00Z (the last, 10:30:06Z, is the daily run's),
`east_feed`'s newest fetch still 10:30:06Z, `east_forecast` still 14 rows. Faraz kept version 6 as it is (11:09 CT). The source's
own header still reads `v4 on base v3 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo
copy stays the deployed v4's bytes with the escape as written - that wording flips, with its pin, at the next source change. A
deploy from the CLI carries the file as written; through the connector from a Claude session the escape comes out as the
character again, the v3 backup's line too. The first scheduled run of v4, 2026-12-17 10:30 UTC, observed the same morning (SIL,
read-only): its `east.refresh` audit row from `cron` at 10:30:07Z, `ok` true, `error` null - 14 weeks, no missing Monday, no
forecast row deleted, coverage 2026-11-16 to 2027-02-21; `east_feed`'s newest fetch 10:30:06Z.

Rollback: deploy the v3 backup from step 1 (the same flags), download it back, hash it - section 7 says where this deploy's
backup is. With v3 back, the next 10:30 UTC run deletes a skipped week's forecast again; the client keeps reading the set -
nothing else to undo.

### 2026-12-16 - what the office was told (office-notifications v10; Astra's A23 + A19)

*Status: DEPLOYED 2026-12-16 18:29:50 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat (11:51 CT -
see below): `office-notifications` v9 -> v10, live as the platform's version 10. Its live copy is this file with TWO characters
stored as themselves - the escapes of the en dash in the `@eastCalendar` block and of the byte-order mark in `officeBody` (the
observed paragraph says why); the same strings, the same behaviour. Prepared 2026-12-16 by Claude Code (SIL) on branch
`claude/a23-a19-office` (PR #60, main `2f3cb8f`) - Astra's A23 and A19 in the 12/15 review, on Faraz's go of 12/16 (11:51 CT,
"Just put things live. Let's get this thing rolled out. Don't wait for Dec 22"; his answers the same minute: each fix goes live
once it passes all its checks, SIL telling him after with how to undo it; no holiday pause). The page's half follows this deploy
in its own change. The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*

Why: v9 rewrote the WHOLE digest baseline after every publish - and after a publish whose e-mails failed - so a change made since
the last digest and not in the publish's list (a vacation entered, a backup changed) never reached the office: the next digest
compared against a baseline that already held it. A digest no contact received moved the baseline too. And Send again after a
partial failure sent the e-mail once more to everyone, those who had it included.

The change, in `office-notifications` only (v9 -> v10):
- A publish moves the baseline only when every active contact accepted its e-mail (`complete`), and then only for the primary /
  backup items of its own list that the e-mail showed and that read exactly as the baseline and the current schedule do
  (`officeProjectPublish`, the plain-JS `@officeProjection` block). The vacations, the other days, a day with a day cover on
  either side (the app sends a cover as prose - never parsed), an external cover, two items for one role, an item the schedule
  moved past - each stays for the next digest. The office may read a cover twice (the publish e-mail, then the digest); it never
  misses one.
- A digest moves the baseline only when every contact with an address accepted its e-mail; a quiet week still rolls it forward.
- Every such write is a compare-and-swap on the row's `updated_at`, the revision the run read (`stateAdvance`): a publish and a
  digest that cross never write over each other - the one that loses leaves its changes for the next digest. Only a first run
  inserts the row (`stateInsert`); `rebaseline` still overwrites it on purpose.
- A publish takes `publication_ref` (null, or 16-128 letters, digits, `-` or `_`; anything else a 400 before any read past the
  gate): each e-mail then carries the provider's `Idempotency-Key` `silvis-publish-<ref>-<contact id>-<e-mail>` (the last part 16
  hex of the SHA-256 of its address, subject and HTML), so Send again after a partial failure reaches only those who did not get it
  - for 24 hours the provider answers the others with their first acceptance (`idempotent-replayed`) and sends nothing - and an
  e-mail that reads differently since (a name changed) is a new one, never the provider's 409 for a key reused with another body.
- The answers say `complete`, `sent` (replays included), `replayed`, `failed`, `omitted` (an active contact with a blank address)
  and `outstanding`; a publish's also `idempotent` and `projected` (`{ advanced, skipped }`). In a publish answer `failed` counts
  the omitted too, so the app's own check (`sent` above 0 and `failed` 0) holds the publish record and the group notice whichever
  page sends it; a digest answer counts them apart (a blank address cannot be retried into receiving it).

The page, in its own change after this deploy (a page that sends `publication_ref` to v9 is refused 400, unknown key):
`triggerPublishNotify` sends `publication_ref` - a SHA-256 of the reviewed list and the last publication record, the same for
every Send of one review - and reads `complete`. Until then the page sends no ref: v10 sends as v9 did, and the page's own check
reads v10's answers.

The order: this deploy first, then the page.

The deploy (the Supabase connector's deploy, on Faraz's go of 12/16; not on a Monday from 10:50 to 12:05 UTC, the weekly digest):
1. Back up the live v9: read it back and hash it - `186bcd29e359a652341685040612b9bfc1cfa9402ae81b10b57ec02ce42e8e04`
   (`DAY_COVER_DEPLOYED_SHA256["office-notifications"]` in `test/edge-functions.test.js`). Any other hash: stop.
2. Deploy the merged source (`verify_jwt` false); its sha256 is the one `OFFICE_TOLD_DEPLOYED_SHA256` pins in
   `test/edge-functions.test.js` (`OFFICE_TOLD_PREPARED_SHA256` until the deploy).
3. Read it back and hash it. Through the connector its two non-ASCII escapes - the en dash of the `@eastCalendar` block and the
   byte-order mark of `officeBody` - arrive as the characters themselves (section 3's "2026-12-16 - the gap weeks" says why);
   written back as the escapes, the same bytes.
4. An unauthenticated POST: 401 `{"error":"unauthorized"}`.
5. The plain digest dry run, the second statement of section 3's "2026-11-28 - the body fails closed" (the cron secret read from
   Vault inside the database), read back with that section's second query: `200`, `{"mode":"digest","dryRun":true,...` - nothing
   sent, nothing written.
6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.

**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next; the
coordination folder read first - nothing new - and a DEPLOYING note left at 12:22 CT, DEPLOYED at 12:31 CT). Step 1: the live
function read back - `office-notifications` version 9, ACTIVE, `verify_jwt` false; its `index.ts` 76,942 bytes, sha256
`186bcd29e359...` - main `1fd50f7`'s file, `DAY_COVER_DEPLOYED_SHA256["office-notifications"]` - kept as the rollback copy.
Step 2: main `2f3cb8f`'s file uploaded once (`deploy_edge_function`, `verify_jwt` false): version 10, 18:29:50 UTC. Step 3: it
read back 91,228 bytes, sha256 `fddc0c99819c...`: the file's two six-character escapes - the en dash `EAST_DASH` holds and the
byte-order mark `officeBody` strips from a body - arrived as the characters themselves, as predicted (a Claude session's tool-call
path turns a typed non-ASCII escape into its character - section 3's "2026-12-16 - the gap weeks"). Written back as the escapes it
is this file byte for byte (`db3cfc3376cd...`, `OFFICE_TOLD_DEPLOYED_SHA256` - checked by script); the same strings, the same
regex, the same behaviour. Its own sha256 is `OFFICE_TOLD_LIVE_SHA256` (`fddc0c99819c...`), which `test/edge-functions.test.js`
derives from this file. Step 4: an unauthenticated POST (curl, the body `{"mode":"digest","dryRun":true}`) - 401
`{"error":"unauthorized"}`. Step 5: the plain digest dry run - the second statement of section 3's "2026-11-28 - the body fails
closed", through the connector's `execute_sql` (the cron secret read from Vault inside the database, never typed), read back by
its id: `net._http_response` id 2248, `200`, `timed_out` false, created 18:30:43Z - `{"mode":"digest","dryRun":true,"message":"No
changes since last digest"...`, `would_send` 0, `sent` 0, the East section's 5 lines and no error, nothing excluded, 110 days in
the window 2026-12-16 .. 2028-01-20. Nothing was written: the baseline row's `updated_at` read 2026-12-14 11:00:05.877Z (the 12/14
weekly digest's) before and after. The source's own header still reads `v10 on base v9 - prepared, NOT deployed` (pinned in
`test/edge-functions.test.js`) on purpose: the repo copy stays the deployed v10's bytes with the escapes as written - that wording
flips, with its pin, at the next source change. A deploy from the CLI carries the file as written; through the connector from a
Claude session the two escapes come out as the characters again, the v9 backup's too. Not observed yet: the first weekly digest on
v10 (Mon 2026-12-21 11:00 UTC) and the first publish on v10.

Rollback: deploy the v9 backup from step 1 (`verify_jwt` false), read it back, hash it - section 7 says where this deploy's backup
is. With v9 back, a publish rewrites the whole baseline again (the gap this closes), and a page that already sends
`publication_ref` is refused 400 (unknown key) - roll the page back first. No data and no database change is involved: the
baseline row keeps its shape.

### 2026-12-16 - the clock changes (daily-reminder v15; Astra's G3)

*Status: DEPLOYED 2026-12-16 19:51:06 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat (11:51 CT -
see below): `daily-reminder` v14 -> v15, live as the platform's version 15. Its live copy is this file with ONE character stored
as itself - the escape of the byte-order mark in `reminderBody` (the observed paragraph says why); the same regex, the same
behaviour. Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/g3-dst-reminders` (PR #62, main `327c1c9`) - Astra's G3 in
the 12/15 review, on Faraz's go of 12/16 (11:51 CT, "Just put things live. Let's get this thing rolled out. Don't wait for Dec
22"; his answers the same minute: each fix goes live once it passes all its checks, SIL telling him after with how to undo it; no
holiday pause). The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*

Why: the hourly job (`silvis-daily-reminder-hourly`, section 4) runs on UTC hours, and v14 sent a reminder at the tick whose
Central hour equals the person's hour. On the day the clocks spring forward (2027-03-14) Central goes from 1:59 to 3:00, so a
2 AM reminder was never sent; on the day they fall back (2027-11-07) 1:00 comes twice, so a 1 AM reminder was sent twice - the
person's e-mail, each follower's and the phone push alike (Astra's recording of the real handler, 12/15). Today nobody has either
hour (the two stored hours are 7 and 8; everyone else takes the default, 17), and the next clock change is 2027-03-14.

The change, in `daily-reminder` only (v14 -> v15):
- Each tick serves the Central hours of its own date from the hour after the previous tick's (the wall clock an hour earlier) up
  to its own (`reminderDueHours`, the plain-JS `@reminderClock` block). Normally that is its own hour alone; on the spring-forward
  day the 3:00 tick serves 2 and 3; on the fall-back day the second 1:00 tick serves none - the first one served 1. So every hour
  of every Central date is served once.
- The person's loop reads his hour against those hours; the follower plan and the push plan read each hour as the tick serves it
  (`reminderServedPrefs` / `reminderServedHour`: a served hour reads as the tick's hour, `reminderTickHour`; the second 1:00
  tick's -1 matches no one). The `@followers` block (send-notification's mirror) and the `@reminderPush` block are unchanged.
- A clock-change tick's answer adds `served_hours` (`[2,3]`, or `[]`) and its log a `clock change` line; every other tick is
  answered, mailed, pushed and logged byte for byte as in v14.
- Not in this change: a tick the job misses is not made up - nothing records what was sent. Astra's G3 also proposed a delivery
  record with catch-up to the shift's start; that needs a table of its own and is left for its own decision. The modes
  `open-shifts` and `offers` do not read the hour and are untouched.

The deploy (the Supabase connector's deploy, on Faraz's go of 12/16; not from :55 to :05 of an hour - the hourly run):
1. Back up the live v14: read it back and hash it - `fa6a08e86182227d5fccb6ee67ae4a30549eaa6cf70ab14859deb34631d71ae0`
   (`GAP6_DEPLOYED_SHA256["daily-reminder"]` in `test/edge-functions.test.js`). Any other hash: stop.
2. Deploy the merged source (`verify_jwt` false); its sha256 is the one `DST_DEPLOYED_SHA256` pins in
   `test/edge-functions.test.js` (`DST_PREPARED_SHA256` until the deploy).
3. Read it back and hash it. Through the connector its one non-ASCII escape - the byte-order mark of `reminderBody` - arrives as
   the character itself (section 3's "2026-12-16 - the gap weeks" says why); written back as the escape, the same bytes.
4. An unauthenticated POST: 401 `{"error":"unauthorized"}`.
5. The hourly dry run through pg_net (the cron secret read from Vault inside the database, never typed), read back by its id:
```sql
select net.http_post(
  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
    coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
  body := '{"dryRun":true}'::jsonb,
  timeout_milliseconds := 60000);
-- pg_net answers asynchronously: wait 20-30 s, then, with the id the statement returned
select status_code, content::jsonb->'date_tomorrow' as tomorrow, content::jsonb->'current_hour' as hour,
  content::jsonb->'dry_run' as dry_run, content::jsonb->'sent' as sent, content::jsonb ? 'served_hours' as served
from net._http_response where id = <the id>;
```
   [`200`, `dry_run` `true`, `sent` `0`, and no `served_hours` - an ordinary hour.]
6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.

**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next; the
coordination folder read first - nothing new - and a DEPLOYING note left at 13:39 CT, DEPLOYED at 13:52 CT). Step 1: the live
function read back at 19:38Z - `daily-reminder` version 14, ACTIVE, `verify_jwt` false; its `index.ts` 164,123 bytes, sha256
`fa6a08e86182...` - main `1fd50f7`'s file, `GAP6_DEPLOYED_SHA256["daily-reminder"]` - kept as the rollback copy. Step 2: main
`327c1c9`'s file uploaded once (`deploy_edge_function`, `verify_jwt` false): version 15, 19:51:06 UTC. Step 3: it read back
168,552 bytes, sha256 `080a5e340e9b...`: the file's one six-character escape - the byte-order mark `reminderBody` strips from a
body - arrived as the character itself, as predicted (a Claude session's tool-call path turns a typed non-ASCII escape into its
character - section 3's "2026-12-16 - the gap weeks"). Written back as the escape it is this file byte for byte
(`27e9c5fecbb6...`, `DST_DEPLOYED_SHA256` - checked by script); the same regex, the same behaviour. Its own sha256 is
`DST_LIVE_SHA256` (`080a5e340e9b...`), which `test/edge-functions.test.js` derives from this file. Step 4: an unauthenticated
POST (curl, the body `{}`) - 401 `{"error":"unauthorized"}`. Step 5: the hourly dry run - the statement above, through the
connector's `execute_sql` (the cron secret read from Vault inside the database, never typed), read back by its id:
`net._http_response` id 2250, `200`, created 19:51:36Z - `date_tomorrow` 2026-12-17, `current_hour` 13, `dry_run` true, `sent`
0, no `served_hours`; 2 on call, both at another hour; 1 follower entry planned, none sent; the push dry run composed 0, no error.
Nothing was sent. The first scheduled tick on v15, 20:00 UTC (14:00 CT - nobody's hour), read back the same way:
`net._http_response` id 2251, `200`, `timed_out` false - `current_hour` 14, `dry_run` false, `sent` 0, `failed` 0, no
`served_hours`, the push no error. The source's own header still reads `v15 on base v14 - prepared, NOT deployed` (pinned in
`test/edge-functions.test.js`) on purpose: the repo copy stays the deployed v15's bytes with the escape as written - that wording
flips, with its pin, at the next source change. A deploy from the CLI carries the file as written; through the connector from a
Claude session the escape comes out as the character again, the v14 backup's too. The first tick at a reminder hour, 23:00 UTC
(17:00 CT, the default), read back the same way: `net._http_response` id 2254, `200`, `timed_out` false - `current_hour` 17,
`dry_run` false, `sent` 2, `failed` 0, no `served_hours`; the follower's reminder 1 sent, 0 failed; the push no error (no device
to send to). Not observed yet: the first clock-change tick (2027-03-14 08:00 UTC, the 3:00 tick serving 2 and 3).

Rollback: deploy the v14 backup from step 1 (`verify_jwt` false), read it back, hash it - section 7 says where this deploy's backup
is. With v14 back, a 2 AM reminder on the spring-forward day is not sent and a 1 AM reminder on the fall-back day is sent twice.
No data and no database change is involved.

## 4. pg_cron schedules (pg_net; the secret comes from Vault at run time)

Both jobs were created 2026-09-22, AFTER the secret was set and the functions
deployed (order matters: secret -> function -> cron, so nothing ever ran
ungated). Kept here as the record and for re-creation; `cron.schedule` with an
existing job name replaces that job. The secret is NEVER pasted into
`cron.job.command`: each job reads it from Supabase Vault
(`vault.decrypted_secrets`, row `silvis_cron_secret`) when it fires, and a
missing Vault row degrades to the literal `unset`, which the function rejects
with 401 (fail closed). The Vault value was generated inside the database
(`gen_random_bytes(32)`, 64 hex chars) and the same value was then set as the
function-side `CRON_SECRET`; nobody typed it and it appears in no document.
pg_cron on Supabase evaluates schedules in UTC.

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Hourly shift reminder (the function itself decides whose reminder hour matches).
select cron.schedule(
  'silvis-daily-reminder-hourly',
  '0 * * * *',
  $$
  select net.http_post(
    url     := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
                 coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body    := '{}'::jsonb
  );
  $$
);

-- Weekly office digest, Monday 06:00 Central.
-- 06:00 CDT (mid-March to early November) = 11:00 UTC; during CST the same job fires 05:00 Central.
-- That drift is harmless for a digest; if 06:00 sharp matters year-round, re-schedule to '0 12 * * 1'
-- in November and back to '0 11 * * 1' in March (cron.unschedule + cron.schedule).
select cron.schedule(
  'silvis-office-digest-weekly',
  '0 11 * * 1',
  $$
  select net.http_post(
    url     := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/office-notifications',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
                 coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body    := '{"mode":"digest"}'::jsonb
  );
  $$
);

-- Weekly open-shifts notice (Prompt 13 part 5c), Monday 12:00 UTC = Monday 07:00 CDT / 06:00 CST.
-- Reads the secret from Vault (vault.create_secret('<value>', 'silvis_cron_secret') once, in the SQL editor);
-- the other three live jobs also read the secret from Vault the same way (the hourly reminder and the digest since 9/22,
-- silvis-offers-daily since 9/23). This job is active (read-only cron.job check 2026-09-28; first observed run
-- 2026-09-28 12:00Z); the statement stays here as the reference for a rebuild (cron.unschedule first).
-- The function answers 200 { open: 0, sent: 0 } when
-- nothing in [today, today+30] is open, so the job is safe to leave running.
select cron.schedule('silvis-open-shifts-weekly', '0 12 * * 1', $$
  select net.http_post(
    url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body := '{"mode":"open-shifts"}'::jsonb);
$$);

-- Daily offer-period timeline (Prompt 14 part 4), 13:00 UTC = 08:00 CDT / 07:00 CST, every day.
-- Reads the secret from Vault (vault.create_secret('<value>', 'silvis_cron_secret') once, in the SQL editor).
-- The function answers 200 { periods: N, reminded: 0, closed: 0, sent: 0 } on an ordinary morning (nothing to
-- do for any upcoming period), so the job is safe to leave running; it sends only on a reminder day
-- (offers_close_at - 14 / - 3, groupRules.offerPeriods.remindDaysBeforeClose) and on the close day.
select cron.schedule('silvis-offers-daily', '0 13 * * *', $$
  select net.http_post(
    url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body := '{"mode":"offers"}'::jsonb);
$$);

select jobid, jobname, schedule, active from cron.job;                 -- expect four rows after this whole block; these four exist today, the fifth (below) since 2026-10-20 (the hourly reminder and the weekly digest since 9/22, silvis-offers-daily since 9/23, silvis-open-shifts-weekly - read-only check 2026-09-28, first observed run 2026-09-28 12:00Z)
select * from cron.job_run_details order by start_time desc limit 10;  -- after the first run
```

Notes
- The offers job is idempotent by the calendar, not by a marker: it acts on a
  reminder day or the close day and does nothing otherwise, so re-running it
  by hand on a reminder day sends the reminder again. The close is a
  compare-and-swap (`status = upcoming` -> `closed`), so a second run on the
  close day finds nothing to close and sends no second summary.
- Opt-out semantics of the offers mode: the reminder (the heads-up before a
  freeze since Prompt 26 - every pool surgeon whatever his offer status, the
  office coordinators on the first reminder only) honours
  `schedule_updates_email` (a surgeon who turned schedule updates off - his
  row by `person_id` - or a coordinator whose own row, by `profile_id`, says
  false is `skipped_pref_off`); the close roll call to the scheduler / admin accounts
  is unconditional - an operational notice to whoever runs the period, so a
  period never closes with nobody told (only a missing address skips it).
- Nothing secret is stored in `cron.job.command`: the command names the Vault
  row, and `vault.decrypted_secrets` is readable only as the postgres role
  (Faraz in the SQL editor), never through the REST API or the anon key. This
  supersedes the Davenport posture (secret pasted into the command). The four live jobs above read the Vault
  row the same way, as the SQL above writes them (the first two since 9/22, `silvis-offers-daily` since 9/23,
  `silvis-open-shifts-weekly` active by the read-only `cron.job` check of 2026-09-28), and so does the fifth,
  `silvis-east-feed-daily` (created 2026-10-20, the statement below).
- Rotate: change the Vault row's value (`vault.update_secret` on the
  `silvis_cron_secret` row) and set the same new value with
  `supabase secrets set CRON_SECRET=<new>`. The jobs read the new value on
  their next tick without an `alter_job`; until both sides agree the cron
  calls get 401 and nothing is sent (fail closed).
- The jobs run unattended (the first two since 2026-09-22, `silvis-offers-daily` since 2026-09-23,
  `silvis-open-shifts-weekly` - first observed run 2026-09-28 12:00Z; the fifth, `silvis-east-feed-daily`, scheduled since
  2026-10-20 - its first run, 2026-10-20 10:30 UTC, observed (section 3's step 6); it never mails). A live send results only from the
  inputs listed in section 6 (a linked account whose reminder hour matches;
  rows in `office_contacts` plus a non-empty digest diff).

Prompt 31 Part A - the fifth job, the daily server refresh of the East feed cache. Created 2026-10-20 by Faraz in the SQL editor
with the statement below, after `east-feed-refresh` was deployed and its dryRun proof answered `200` (section 3, "Deploy record -
Prompt 31 Part A"); `cron.job` then read five rows, all active - this one jobid 8, `30 10 * * *`. Its first run, 2026-10-20 10:30
UTC, left one `east.refresh` audit row (10:30:08Z, `ok` `true` - section 3's step 6). 10:30 UTC = 05:30 CDT / 04:30 CST, before
the Monday 11:00 UTC digest (it reads `east_feed`) and the 13:00 UTC offers job. `timeout_milliseconds` is set because pg_net's
default is 5 s (`Timeout of 5000 ms reached` - seen 2026-10-27, section 3's "2026-10-26 - the PGRST303 retry") while one run makes
up to five reads of the other project (8 s cap each); none of the other four jobs sets it. The same Vault secret, the same fail-closed `unset`.

```sql
-- Prompt 31 Part A: the daily East feed refresh, 10:30 UTC (created 2026-10-20, jobid 8 - see above)
select cron.schedule('silvis-east-feed-daily', '30 10 * * *', $$
  select net.http_post(
    url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$$);
select jobid, jobname, schedule, active from cron.job;   -- five rows from 2026-10-20 (jobids 1, 2, 3, 5 and 8, all active); six since 2026-12-16 (jobid 9, the watch below)
```

G4 - the sixth job, the watch on the daily East refresh (Astra's G4 in the 12/15 review; Faraz's go 12/16 11:51 CT and his
answer "Me, in-app alert"). *Status: CREATED 2026-12-16 at about 20:15 UTC by Claude Code (SIL) through the Supabase
connector's `execute_sql`, on Faraz's go in chat (11:51 CT and his answer): jobid 9, active, user `postgres` - its command is the
statement below byte for byte (the observed paragraph). Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/g4-east-watch`
(PR #65, main `5209f88`); the page that keeps the alert to the scheduler went live first, as 2026.12.16i.* The daily refresh
above runs unattended: a run that never happens (the job stopped, the function
down) or that stops on a Davenport read leaves the East cache as it was, and until now nobody was told - Setup > East feed's
last-refresh line says it only to whoever opens it. At 10:45 UTC, fifteen minutes after the refresh, this job reads the
newest `east.refresh` audit row the function wrote (`actor_id` `cron` - the in-app Refresh's rows carry the scheduler's id)
since 10:25 UTC today and, when there is none (`missed`) or it does not read `ok` true (`degraded` - its summary is quoted, at
most 300 characters), writes ONE in-app alert: a `notifications` row of type `east_refresh_alert`, `data` `{ slot, outcome }`
(the date and the word - no name, no address). At most one alert per day (`not exists` on the slot), none on a healthy day; a
problem that lasts is said again each day it lasts. The job is SQL alone - no function, no secret, no network - so it alerts
even when the function cannot run. The page shows the alert to the scheduler only (`helpers.js` `NOTIF_SCHEDULER_TYPES`: an
account that reads every row otherwise - the office coordinator - skips it) and a tap on it opens Setup, where East feed and
its Refresh from Davenport are. Not in this change: Astra's G4 also proposed holding the whole write on any incomplete read (a
gap, a lost cached Monday, an untrusted list). The function already keeps the cached vacations and lists on an untrusted read
and never deletes a cached week, and a hold on a gap would stop the cache's other weeks too whenever Davenport skips one (A9
made a gap a note of the run) - so the watch reports such a run instead of holding it.

```sql
-- G4: the watch on the daily East refresh, 10:45 UTC (created 2026-12-16 as jobid 9 - see above)
select cron.schedule('silvis-east-feed-watch', '45 10 * * *', $$
  insert into public.notifications (type, title, message, data)
  select 'east_refresh_alert',
    case when r.created_at is null then 'East refresh did not run' else 'East refresh had a problem' end,
    case when r.created_at is null
      then 'The daily 10:30 UTC refresh from Davenport left no record on ' || to_char(s.slot at time zone 'UTC', 'Mon FMDD')
        || '. The East feed may be out of date - open Setup > East feed and tap Refresh from Davenport.'
      else 'The daily 10:30 UTC refresh from Davenport on ' || to_char(s.slot at time zone 'UTC', 'Mon FMDD') || ' reported: '
        || left(coalesce(r.detail ->> 'summary', 'no summary'), 300) || ' - open Setup > East feed to check it.'
    end,
    jsonb_build_object('slot', to_char(s.slot at time zone 'UTC', 'YYYY-MM-DD'),
      'outcome', case when r.created_at is null then 'missed' else 'degraded' end)
  from (select date_trunc('day', now(), 'UTC') + interval '10 hours 30 minutes' as slot) s
  left join lateral (
    select a.created_at, a.detail from public.audit_log a
    where a.action = 'east.refresh' and a.actor_id = 'cron' and a.created_at >= s.slot - interval '5 minutes'
    order by a.created_at desc limit 1) r on true
  where (r.created_at is null or coalesce(r.detail ->> 'ok', '') <> 'true')
    and not exists (select 1 from public.notifications n
      where n.type = 'east_refresh_alert' and n.data ->> 'slot' = to_char(s.slot at time zone 'UTC', 'YYYY-MM-DD'));
$$);
select jobid, jobname, schedule, active from cron.job where jobname = 'silvis-east-feed-watch';   -- one row, active
```

Before the job, read-only: its `select` run on its own (from `select 'east_refresh_alert'` to the end, the `insert` line left
out) answers no row on a healthy day; with `now()` replaced by tomorrow's 10:45 UTC (before tomorrow's run) it answers the
`missed` row. Rollback: `select cron.unschedule('silvis-east-feed-watch');` - nothing else to undo (the alerts it wrote stay
in the feed until cleared; the page's filter stays harmless). Stopping the East refresh itself (section 7) stops this watch
first, or it alerts every day the refresh is off.

**Observed** (2026-12-16 CT - SIL, through the Supabase connector; the coordination folder read first - nothing new - and a DONE
note left at 14:15 CT). Before the job: the page that keeps the alert to the scheduler read back live as 2026.12.16i (its
`version.json`, and the live page naming `east_refresh_alert`); `public.notifications` holds the columns the insert names
(`title` and `type` NOT NULL; `id`, `created_at` and `data` defaulted) and no trigger - an alert row sends no e-mail and no push;
every job runs as `postgres`, which owns `notifications` and `audit_log` (row-level security on, not forced). The statement
above, run once: `cron.schedule` answered jobid 9. Read back at 20:15:02Z: six jobs (jobids 1, 2, 3, 5, 8 and 9), all active;
jobid 9 `silvis-east-feed-watch`, `45 10 * * *`, user `postgres`, database `postgres`, its command 1,461 characters, md5
`9093f6528d35...` - the statement's body (from after its opening `$$` to before its closing one) as this section prints it,
checked by script. Its `select` alone, the same minute: no row (today's 10:30 UTC refresh left one `east.refresh` row of actor
`cron` reading `ok` true), and no `east_refresh_alert` row exists. Its first run, 2026-12-17 10:45 UTC, observed the same morning
(read-only): `cron.job_run_details` run 2391, `succeeded`, `INSERT 0 0`, 10:45:00.19Z to 10:45:00.28Z - the 10:30 refresh had left
its `east.refresh` row of actor `cron` reading `ok` true, and no `east_refresh_alert` row exists.

## 5. Verification - safe steps (no mail can result)

Placeholders: `$URL = "https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1"`,
`$SECRET` = the CRON_SECRET value (from your password manager, never from a file
in this repo), `$JWT` = a signed-in SCHEDULER session token (in the app,
DevTools -> Application -> Local Storage -> `silvis-auth-token`). Use `curl.exe`
in PowerShell (the `curl` alias is Invoke-WebRequest). Windows PowerShell 5.1 strips
the inner double quotes of a native argument, so a `curl.exe -d '<json>'` body
arrives as broken JSON (review of Prompt 38, 11/28). The functions behind the CRON
secret must never get one: office-notifications v7 (live until the v8 deploy,
2026-11-28 17:54:16 UTC) read a broken body as `{}` - a LIVE send, as daily-reminder
v11 did; daily-reminder v12 and office-notifications v8 (both live since 2026-11-28)
answer it 400 - so their lines past the gate use `Invoke-RestMethod
-Body '<json>'` (or `Invoke-WebRequest` when only the status is read), which passes
the body as written, and east-feed-refresh's lines pipe it through curl.exe's stdin.
send-notification answers a broken body 400 ("JSON body required") and sends nothing,
so its lines below stay `curl.exe -d` - from Windows PowerShell 5.1 they answer that
400 instead of what they test: run them from Git Bash (or send the body with
`Invoke-WebRequest`).

### calendar-sync (unauthenticated GET)
```powershell
curl.exe -s -i "$URL/calendar-sync"              | Select-Object -First 12   # 200, Content-Type text/calendar, BEGIN:VCALENDAR
curl.exe -s   "$URL/calendar-sync?surgeon=FAK"   | Select-Object -First 20   # X-WR-CALNAME:Silvis Call - Khan, DTSTART;VALUE=DATE:..., SUMMARY:Silvis Primary (all-day runs, v5)
curl.exe -s   "$URL/calendar-sync"               | Select-String "SUMMARY:P " | Select-Object -First 3   # SUMMARY:P Burchett . B Acton (a middle dot, U+00B7) - one event per run of the same pair
curl.exe -s   "$URL/calendar-sync?surgeon=FAK&timed=1" | Select-Object -First 20   # the v4 format: DTSTART:...T120000Z / T130000Z, SUMMARY:Silvis Primary Call
curl.exe -s -i "$URL/calendar-sync?surgeon=ZZZ"  | Select-Object -First 3    # 404 JSON error
curl.exe -s -i -X POST "$URL/calendar-sync"      | Select-Object -First 3    # 405
# Item D (2026-09-24): the combined Silvis + Davenport feed - the same feed plus ALL-DAY Davenport events
curl.exe -s "$URL/calendar-sync?surgeon=FAK&east=1" | Select-String "X-WR-CALNAME|VALUE=DATE|SUMMARY:Khan" | Select-Object -First 12
#   -> X-WR-CALNAME:Silvis + Davenport - Khan; DTSTART;VALUE=DATE:YYYYMMDD / DTEND;VALUE=DATE:<next day>;
#      SUMMARY:Khan - Davenport night | service week | weekend | holiday | day call (a one-day day-call override),
#      SUMMARY:Khan - away (Davenport vacation) for an East vacation range reviewed as away; UIDs east-FAK-<date>-<reason>@silvis-call
#      (since v5 one event per run of consecutive days with the same reason - a service week Mon-Sat is one bar, <date> its first day;
#      with &timed=1 one event per busy day as in v3 / v4)
#      (the dash in every SUMMARY line is an en dash, U+2013 - bytes E2 80 93; this README stays ASCII, so do not byte-compare it)
curl.exe -s "$URL/calendar-sync?surgeon=NF&east=1"  | Select-Object -First 8    # exactly like ?surgeon=NF (her East feature derives weeks, no busy-day role: the flag is ignored)
curl.exe -s "$URL/calendar-sync?east=1"             | Select-Object -First 8    # exactly like the group feed (east=1 needs a single surgeon)
curl.exe -s -i "$URL/calendar-sync?surgeon=ZZZ&east=1" | Select-Object -First 3 # 404 as without the flag
# v9 (the day cover - section 3, "2026-12-04 - the day cover in the calendars, the reminder and the digest"; deployed 2026-12-05):
curl.exe -s "$URL/calendar-sync"                  | Select-String "SUMMARY:P .* D " | Select-Object -First 3 # SUMMARY:P Fierce . D Acton 7a-5p . B Philip (middle dots) - the pair's run names its cover once a cover stands in the window; nothing while none does (v8 never writes a D part). Search the titles: a description line is folded at 75 bytes, so "Day cover" can print half a line or nothing
curl.exe -s "$URL/calendar-sync?surgeon=BDA"      | Select-String "SUMMARY:Silvis Day cover"              # the cover's own run(s), e.g. SUMMARY:Silvis Day cover 7a-5p (use the cover's code)
```
Since v5 (all-day runs) expect one VEVENT per run of consecutive days inside today-60 .. today+400 (a run that
started up to 14 days before the window is served whole): `DTSTART;VALUE=DATE:<first day>` / `DTEND;VALUE=DATE:<the day
after the last>`, the description starting `07:00 <Wkd> -> 07:00 <Wkd> (Central)` (the arrow is U+2192; a run of 7+ days
adds M/D to each end, `07:00 Mon 1/4 -> 07:00 Mon 1/11`). With `?timed=1`
expect the v4 shape - one VEVENT per filled role per day inside today-60 .. today+400; spot-check a date in CDT:
`DTSTART:...T120000Z` for 07:00 Central; in CST `T130000Z`.
If the first call returns 401 the dashboard toggle re-enabled Verify JWT - turn it off.
`?surgeon=FAK&east=1` answering `502 {"error":"East id for FAK unresolved ..."}` means neither an `east_forecast` row
(`data.code` + `data.fakId`) nor the Davenport roster blob could name the code - the feed is withheld on purpose
(a subscription replaces its event set on refresh, so a 200 without the Davenport events would delete them from
the office calendar); a 502 naming `east_feed` or `east_vacation_reviews` is that read failing; a 502 naming the Davenport
roster read (HTTP status or an 8 s timeout) is the cross-project fallback failing; `500 {"error":"east=1 needs the service
role ..."}` is the injected `SUPABASE_SERVICE_ROLE_KEY` missing (a misconfiguration - the plain feed still answers 200). All
are function-log lines. Note: the combined feed is an unauthenticated URL; it makes the away / not-away decision of each East
vacation range (`east_vacation_reviews`, an authenticated-read table) visible to anyone holding the link - dates and last
name only, no reason, exactly what the office calendar needs; the plain `?surgeon=<CODE>` feed exposes nothing new.

### office-notifications
```powershell
# !! WINDOWS POWERSHELL 5.1 (review of Prompt 38, 11/28): a curl.exe -d '<json>' body arrives with its inner quotes stripped
# !! ({mode:digest,dryRun:true}). v7 (live until the v8 deploy, 2026-11-28 17:54:16 UTC) read a body it could not parse as {}
# !! - mode digest, LIVE: a real digest e-mail to the office contacts; v8 answers it 400 (it fails closed - section 3,
# !! "2026-11-28 - the body fails closed").
# !! Every line below that passes the gate sends its body with Invoke-RestMethod / Invoke-WebRequest (passed as written); the
# !! two 401 lines stay curl.exe (the gate refuses before any body is read).
# no gate -> 401 (nothing read, nothing sent)
curl.exe -s -i -X POST "$URL/office-notifications" -H "Content-Type: application/json" -d '{"mode":"rebaseline"}' | Select-Object -First 1
# rebaseline: writes the baseline row, sends NOTHING
Invoke-RestMethod -Method Post -Uri "$URL/office-notifications" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"rebaseline"}' | ConvertTo-Json -Depth 12 -Compress
#   -> {"mode":"rebaseline","snapshot_updated":true,"days":N,"vacation_person_keys":N,"window":{...},"sent":0}
#   -> snapshot_updated:false with a 5xx if the office_notification_state table is missing (check the function log;
#      the digest path names the missing table explicitly)
# digest dry run: composes, sends nothing, writes nothing
Invoke-RestMethod -Method Post -Uri "$URL/office-notifications" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"digest","dryRun":true}' | ConvertTo-Json -Depth 12 -Compress
#   -> {"dryRun":true,"would_send":<active contacts>,"sent":0,...} plus a rendered "sample" when there are changes
#   Item D (2026-09-24): every digest answer also carries "east":{"people":[{"name":"Khan","code":"FAK","lines":["Mon Oct 5 - Sat Oct 10: Davenport service week",...]}],"lines":N,"html":"<div ...>","errors":[]}
#   (the "<Name> at Davenport this week" section, next 14 days from east_feed + east_vacation_reviews; "errors" names a failed
#   read - the mail then carries one "could not be read" line); on a quiet week the dryRun adds "sample_east_section" (the
#   rendered mail body with the section + the combined-feed footer link calendar-sync?surgeon=FAK&east=1) so it can be proven
#   without a diff. The send trigger is unchanged: a live digest still goes out only when the schedule / vacation diff is non-empty.
#   v9 (the day cover - section 3, "2026-12-04 - the day cover in the calendars, the reminder and the digest"; deployed 2026-12-05): a
#   cover set, changed or removed since the last notice counts in "total_day_changes" and is a line of its own in the sample,
#   between the day's Primary and Backup lines - <li>Day cover: ...no day cover... &rarr; ...Acton 7a-5p (Fierce keeps 5p-7a)...</li>;
#   the first v9 digest lists every cover that stands then (the baseline v8 wrote does not know them); a SWAP (the cover is
#   also the backup - Prompt 44) adds who backs up when to that line - ...Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up
#   7a-5p, Philip the rest)... - and a swap begun or ended by a change of backup prints it beside the Backup line
# publish is refused on the cron path (must be a scheduler session) - the status only
try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$URL/office-notifications" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"publish"}').StatusCode } catch { [int]$_.Exception.Response.StatusCode }   # 403
# v8 (section 3, "2026-11-28 - the body fails closed"): a key its mode does not take beside a good dry run -> 400, nothing read
# or sent; v7 answers the same body 200 as a plain dry run (nothing sent either), so the line is safe before and after the deploy
try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$URL/office-notifications" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"digest","dryRun":true,"proof":"v8"}').StatusCode } catch { [int]$_.Exception.Response.StatusCode }   # 400 (v7: 200)
# a WRONG secret -> the same 401 as no secret (Prompt 16 B5: constant-time compare - a near miss costs what a miss costs; nothing read, nothing sent)
curl.exe -s -i -X POST "$URL/office-notifications" -H "x-cron-secret: wrong-value" -H "Content-Type: application/json" -d '{"mode":"digest","dryRun":true}' | Select-Object -First 1   # 401
```
Responses carry counts and contact ids only - never an address.

### send-notification
```powershell
# no session -> 401
curl.exe -s -i -X POST "$URL/send-notification" -H "Content-Type: application/json" -d '{"type":"test","targetIds":[]}' | Select-Object -First 1
# scheduler session + EMPTY targetIds -> resolves nobody, sends nothing
curl.exe -s -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"test","targetIds":[]}'
#   -> {"sent":0,"failed":0,"skipped_no_email":0,"skipped_pref_off":0,"results":[]}
# legacy payload -> 400
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"test","recipients":[]}' | Select-Object -First 1
# role/party gate (2026-09-23, audit RLS-1; $VIEWER_JWT = the viewer's session token, $SURGEON_JWT = a surgeon-role session token, e.g. s3's):
# viewer -> 403 before the body is read (nothing resolved, nothing sent)
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $VIEWER_JWT" -H "Content-Type: application/json" -d '{"type":"test","targetIds":[]}' | Select-Object -First 1
# surgeon broadcast (targetIds absent) -> 403; the same for manual_edit / open_shifts
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $SURGEON_JWT" -H "Content-Type: application/json" -d '{"type":"schedule_published","data":{"message":"probe"}}' | Select-Object -First 1
# surgeon test aimed at someone else -> 403 (test goes to the caller only)
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $SURGEON_JWT" -H "Content-Type: application/json" -d '{"type":"test","targetIds":["s1"]}' | Select-Object -First 1
# surgeon trade_proposed without himself among the parties -> 403
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $SURGEON_JWT" -H "Content-Type: application/json" -d '{"type":"trade_proposed","data":{"message":"probe"},"targetIds":["s2","s4"]}' | Select-Object -First 1
# surgeon + EMPTY targetIds -> still 200 sent 0 (the empty-list short circuit sits ahead of the gate for every caller)
curl.exe -s -X POST "$URL/send-notification" -H "Authorization: Bearer $SURGEON_JWT" -H "Content-Type: application/json" -d '{"type":"trade_proposed","data":{"message":"probe"},"targetIds":[]}'
# Prompt 16 B5 (security minors, v6): configuration is checked only AFTER the role gate: with RESEND_API_KEY or
# NOTIFICATION_FROM_EMAIL unset an anon POST still answers 401 and a viewer 403 - never a 500 naming the missing secret.
# trade_* without data.trade_id -> 400 {"error":"trade_proposed needs data.trade_id (the shift_trade_requests row this mail is about) - reload the app to update"}
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"trade_proposed","data":{"message":"probe"},"targetIds":["s1","s2"]}' | Select-Object -First 1
# trade_* with a uuid that names no row -> 403 {"error":"not allowed: data.trade_id names no trade"}; a real row whose two parties
# (from_surgeon_id / to_surgeon_id) are not exactly the targetIds -> 403 {"error":"not allowed: targetIds must be exactly the trade's two parties"};
# a trade_* broadcast (targetIds absent, even from the scheduler) -> 403 {"error":"not allowed: trade mail is never a broadcast - targetIds must name the two parties"}
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"trade_proposed","data":{"message":"probe","trade_id":"00000000-0000-4000-8000-000000000000"},"targetIds":["s1","s2"]}' | Select-Object -First 1
# targetIds over the cap (roster size + 1: with the six-entry roster the cap is 7; count the blob's roster entries, outside surgeons included) -> 400
#   {"error":"targetIds has 9 ids - the cap is 7 (roster size + 1)"} - nothing resolved, nothing sent
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"manual_edit","data":{"message":"probe"},"targetIds":["s1","s2","s3","s4","s5","s6","s7","s8","s9"]}' | Select-Object -First 1
# Prompt 19 S3 (v7): trade_applied may add the scheduler-linked ids to the row's two parties - and nothing else. Take any
# shift_trade_requests row WHOSE PARTIES ARE BOTH NOT SCHEDULER-LINKED (neither is s1 - with the scheduler as a party the
# second and third calls below would be allowed sends) (<trade id> = its id, <from> / <to> = its from_surgeon_id /
# to_surgeon_id, <other> = a surgeon who is neither party nor scheduler-linked) and fill them in by hand. With such a row
# none of these can send mail:
# the two parties + a non-scheduler -> 403 {"error":"not allowed: targetIds may add only scheduler-linked ids to the trade's two parties"}
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"trade_applied","data":{"message":"probe","trade_id":"<trade id>"},"targetIds":["<from>","<to>","<other>"]}' | Select-Object -First 1
# one party + the scheduler -> 403 {"error":"not allowed: targetIds must include both of the trade's parties"}
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"trade_applied","data":{"message":"probe","trade_id":"<trade id>"},"targetIds":["<from>","s1"]}' | Select-Object -First 1
# trade_proposed to the two parties + the scheduler -> 403 {"error":"not allowed: targetIds must be exactly the trade's two parties"} (unchanged: only trade_applied widens)
curl.exe -s -i -X POST "$URL/send-notification" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"type":"trade_proposed","data":{"message":"probe","trade_id":"<trade id>"},"targetIds":["<from>","<to>","s1"]}' | Select-Object -First 1
# Prompt 30 (phone push, v12 since 2026-10-03 16:37:59 UTC): the public key - no auth, nothing read, nothing sent
curl.exe -s -i "$URL/send-notification?vapid=public" | Select-Object -First 12
#   -> 200, Cache-Control: no-store, {"publicKey":"B<86 more characters>"} - exactly one key; before setup-push-keys.sh (or with a
#      malformed / mismatched pair): 503 {"error":"phone notifications are not set up on the server yet"}
curl.exe -s -i "$URL/send-notification" | Select-Object -First 1                     # any other GET -> 405
# the push test without a session -> 401 (nothing read, nothing pushed); WITH a session it is a real push to the caller's own devices (section 6)
curl.exe -s -i -X POST "$URL/send-notification?push=test" | Select-Object -First 1
```
Prompt 30 (phone push): every 200 past the empty short circuit also carries `push` - `null` for `test` / `shift_reminder`
(no push switch), else `{ sent, failed, removed, skipped_no_device, skipped_pref_off, devices: { sent, failed, removed },
error }` (targets: a surgeon by roster id, a follower by account; `removed` = devices the push service answered 404 / 410,
whose rows were deleted; `error` null, or why push did not run - `push not configured`, `push_subscriptions unavailable:
HTTP 404 ...` - the e-mail part is unaffected either way) and, to an admin / scheduler caller only, `results`
`[{ person_id, status }]` and `followers` `[{ follower: <id8>, via, status }]`. No endpoint, key or payload text is ever in
the body or a log line.
Prompt 20 F3 (followers): every 200 past the empty short circuit also carries `followers_sent`, `followers_failed`,
`followers_skipped_pref_off` and `followers_error` (null, or why the follower read failed - the surgeons' mail stands),
and - to an admin / scheduler caller only - `followers_added` (a list of `{ follower: <id8>, via: [ids], status }` -
`sent` / `failed_<code>` / `skipped_no_email` / `skipped_pref_off`). Only `trade_*`, `shift_claimed`, `open_shifts` and
`schedule_published` can add a follower (the whose-followers rule is `followerUniverse`, section 3); every other
category answers zero counts. No address is ever in the body.
The positive surgeon case cannot be proven without a mail: a surgeon's `{"type":"test","targetIds":["<his own id>"]}`
is one real e-mail to himself - it is listed in section 6 as the live proof of the gate's allow path.

### daily-reminder
```powershell
# !! WINDOWS POWERSHELL 5.1 (review of Prompt 38, 11/27-28): a curl.exe -d '<json>' body arrives with its inner quotes stripped
# !! ({mode:offers,dryRun:true}). v11 (live until the v12 deploy, 2026-11-28 15:41:28 UTC) read a body it could not parse as {}
# !! - the LIVE hourly reminder, a real send at a matching hour; v12 answers it 400 (it fails closed - section 3). So every line
# !! below that passes the gate still sends its body with Invoke-RestMethod / Invoke-WebRequest (passed as written - a 400 tests
# !! nothing); the two 401 lines stay curl.exe (the gate refuses before any body is read).
# no secret -> 401 before any work
curl.exe -s -i -X POST "$URL/daily-reminder" -H "Content-Type: application/json" -d '{}' | Select-Object -First 1
# a WRONG secret -> the same 401 (Prompt 16 B5: constant-time compare, SHA-256 both sides - a near miss costs what a miss costs; nothing read, nothing sent)
curl.exe -s -i -X POST "$URL/daily-reminder" -H "x-cron-secret: wrong-value" -H "Content-Type: application/json" -d '{"dryRun":true}' | Select-Object -First 1
# dry run: reads tomorrow's row, composes, sends NOTHING
Invoke-RestMethod -Method Post -Uri "$URL/daily-reminder" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"dryRun":true}' | ConvertTo-Json -Depth 12 -Compress
#   -> {"date_tomorrow":"...","current_hour":H,"dry_run":true,"on_call":2,"sent":0,...,"results":[{"person_id":"s?","role":"primary","status":"skipped_wrong_hour"|"dry_run_composed"...}],
#       "followers":{"accounts":N,"planned":M,"sent":0,"failed":0,"skipped_wrong_hour":K,"skipped_off":0,"skipped_no_email":0,
#                    "results":[{"follower":"<id8>","surgeon":"s2","role":"primary","status":"skipped_wrong_hour"|"dry_run_composed",...}],
#                    "sample":{"subject":"Call reminder - tomorrow (...) Dr. <Name> is Silvis PRIMARY","line":"Reminder: Dr. <Name> is on primary call at Silvis tomorrow (Fri 10/9), backup <Name>"}|null}}
#   (Prompt 20 F3: one entry per follower x followed surgeon on call tomorrow; "followers":{"error":"..."} when the follower read failed)
#   revision z (v10 - deployed 2026-10-22 23:18:10 UTC; section 3): the answer also carries the phone push's plan, nothing sent or written:
#       "push":{"dry_run":true,"composed":N,"skipped_no_device":N,"skipped_pref_off":N,"devices_found":N,"error":null,
#               "results":[{"person_id":"s?","role":"primary","status":"dry_run_composed"|"skipped_no_device"|"skipped_pref_off"}],
#               "followers":[{"follower":"<id8>","via":["s?"],"role":"backup","status":...}],"tags":["silvis-reminder-<yyyymmdd>-primary","silvis-reminder-<yyyymmdd>-backup"]}
#   ("error":"push not configured" without the VAPID secrets; a live run's "push" is send-notification's shape - sent, failed, removed,
#   skipped_no_device, skipped_pref_off, devices, error - plus the role on each results / followers entry and the tags)
#   v13 (the day cover - section 3, "2026-12-04 - the day cover in the calendars, the reminder and the digest"; deployed 2026-12-05): on
#   the eve of a COVERED day "on_call" counts the cover (3 with the day's backup, 2 with the backup slot open) - "results" gains
#   {"person_id":"s?","role":"cover",...} after the primary's and the backup's entries, a follower of the cover reads
#   {"role":"cover"} and a sample like "Reminder: Dr. <Name> is the day cover at
#   Silvis tomorrow (<weekday> <m/d>), 7a-5p - primary <Name> (5p-7a), backup <Name>", and "tags" gains
#   "silvis-reminder-<yyyymmdd>-cover"; on the eve of a day without a cover the answer is v12's, to the letter; on the eve of a
#   SWAP day (the cover is also the backup - Prompt 44) "on_call" is 2 - the primary's and the cover's entries, no backup entry -
#   "tags" the "-primary" and "-cover" ones, and a follower's sample reads like "Reminder: Dr. <Name> is the day cover at Silvis
#   tomorrow (<weekday> <m/d>), 7a-5p, and the backup 5p-7a - primary <Name>, who backs up 7a-5p" (a follower of the cover) or
#   "Reminder: Dr. <Name> is on primary call at Silvis tomorrow (<weekday> <m/d>), 5p-7a, and backs up day cover <Name>, 7a-5p -
#   <Name> backs up the rest" (a follower of the primary)
# mode open-shifts dry run (Prompt 13 part 5c): reads schedule_days for today..today+30, composes the Monday notice, sends NOTHING, writes NO feed row
Invoke-RestMethod -Method Post -Uri "$URL/daily-reminder" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"open-shifts","dryRun":true}' | ConvertTo-Json -Depth 12 -Compress
#   -> {"mode":"open-shifts","dry_run":true,"open":N,"through":"YYYY-MM-DD","published_through":"YYYY-MM-DD"|null,"window_end":"YYYY-MM-DD","sent":0,"failed":0,"skipped_pref_off":0,"skipped_no_email":0,"feed_row":"skipped_dry_run","results":[{"person_id":"s?","status":"dry_run_composed"}...]}
#   -> {"mode":"open-shifts","dry_run":true,"open":0,"through":...,"published_through":...,"window_end":"YYYY-MM-DD","sent":0} when nothing in the window is open
#   open = the board's list over the rows in the window: the block of rows that starts today (published_through = its end; null when
#   today has no row), then the open slots of assigned runs after it (e.g. a holiday unit). A day WITHOUT a schedule_days row is never
#   announced - it is not published and claim_open_slot refuses it. through = the later of published_through and the last listed slot.
# mode offers dry run (Prompt 14 part 4): reads the upcoming call_periods + their call_offers + the blob, runs the
# timeline maths for today (Central), composes, sends NOTHING, writes NOTHING (no status flip, no audit row)
Invoke-RestMethod -Method Post -Uri "$URL/daily-reminder" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"offers","dryRun":true}' | ConvertTo-Json -Depth 12 -Compress
#   -> {"mode":"offers","dry_run":true,"today":"YYYY-MM-DD","periods":N,"reminded":0|1,"closed":0,"sent":0,"failed":0,"skipped_pref_off":0,"skipped_no_email":0,
#       "results":[{"period":"Nov 2026 - Jan 2027","id":"<uuid>","action":"none"|"remind"|"close","reason":"no-trigger"|"remind:14"|"remind:3"|"close:today"|"close:overdue",
#                   "days_to_close":N,"offers_close_at":"YYYY-MM-DD", ...on a remind/close day also "rollcall":[{"id":"s?","status":"submitted"|"rules_only"|"not_started","offered":N}],
#                   "recipients":[{"person_id":"s?"|"coordinator-<id8>","status":"dry_run_composed"|"skipped_pref_off"|"skipped_no_email"}], on a reminder day "reminder":"first"|"middle"|"last"
#                   (and "coordinators_error" if their read failed), and on the close day "summary":"<the close e-mail's words in one line>",
#                   "rollcall_summary":{"painted":["s?"],"added_vacations":["s?"],"following_rules":["s?"]} (v12, Prompt 38 - v11 answered the lists as "summary"),
#                   "period_status":"unchanged_dry_run","audit":"skipped_dry_run"}]}
#   an ordinary morning: every period "action":"none" and "sent":0; "periods":0 when no row is upcoming.
#   (Prompt 26: the rollcall statuses are the offer_status() keys, unchanged - not_started is what a person reads as
#   "following his rules"; the reminder recipients are every pool surgeon whatever the status, plus the coordinators on
#   the first reminder.)
# an unknown mode -> 400, nothing read or sent (the status only)
try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$URL/daily-reminder" -Headers @{ "x-cron-secret" = $SECRET } -ContentType "application/json" -Body '{"mode":"nope"}').StatusCode } catch { [int]$_.Exception.Response.StatusCode }   # 400
```
A LIVE call (`-d '{}'`) sends nothing only when no on-call person's reminder hour
equals the current Central hour. The default hour is 17 (5 pm the evening
before) for anyone without `reminder_hour_central`, so a live invoke at 17:xx
Central IS a real send. Use `dryRun` for verification. A LIVE
`{"mode":"open-shifts"}` call IS a real send to every opted-in linked surgeon
whenever `open` is non-zero, and it inserts the `notifications` row the board's
"last announced" column reads - the Monday cron in section 4 is the intended caller.
Proof after deploying: one dryRun POST through pg_net from the SQL editor (or the
Invoke-RestMethod line above - see the warning at its top) and quote the 200 body.
A LIVE
`{"mode":"offers"}` call IS a real send on a reminder day (the heads-up to every
pool surgeon with `schedule_updates_email` on, whatever his offer status, and on the
first reminder to the office coordinators) and on the close day (it flips the
period to `closed`, writes the `period.close` audit row and mails the scheduler /
admin accounts); on any other day it reads and answers `sent: 0`. Proof after
deploying: one dryRun POST through pg_net from the SQL editor (or the Invoke-RestMethod
line above) and quote the 200 body in the deploy record (section 3).

### east-feed-refresh (Prompt 31 Part A - v1, deployed 2026-10-20 01:42:59 UTC)
```powershell
# no secret -> 401 before any work (nothing read; a preflight gets the same 401)
curl.exe -s -i -X POST "$URL/east-feed-refresh" | Select-Object -First 1
# a WRONG secret -> the same 401 (the constant-time compare of the other cron functions)
curl.exe -s -i -X POST "$URL/east-feed-refresh" -H "x-cron-secret: wrong" | Select-Object -First 1
# The JSON body goes through stdin (--data-binary "@-"), never as a -d argument: Windows PowerShell 5.1 strips the
# inner double quotes of a native argument, so a -d body of {"dryRun":true} reaches the function as {dryRun:true}
# (observed 10/16 on PS 5.1.26100). The function answers a body that does not parse 400 and never runs it live; the
# pipe adds a byte-order mark and CRLF around the JSON, which it accepts.
# past the gate: not POST -> 405; a body other than {} or {"dryRun":<boolean>} -> 400 (nothing read either way)
curl.exe -s -i "$URL/east-feed-refresh" -H "x-cron-secret: $SECRET" | Select-Object -First 1
'{"dryRun":"yes"}' | curl.exe -s -i -X POST "$URL/east-feed-refresh" -H "x-cron-secret: $SECRET" -H "Content-Type: application/json" --data-binary "@-" | Select-Object -First 1
# dry run: reads Silvis and the other project, plans, writes NOTHING (no east_feed row, no prune, no reset, no audit row)
'{"dryRun":true}' | curl.exe -s -X POST "$URL/east-feed-refresh" -H "x-cron-secret: $SECRET" -H "Content-Type: application/json" --data-binary "@-"
#   -> 200 {"dryRun":true,"ok":true,"error":null,"errors":[],"failed":false,"source":"cron","today":"YYYY-MM-DD","from":"<Monday>","to":"<that Monday + 210 days>",
#       "weeks":N,"coverage":{"from":...,"to":...},...,"vacations":{"codes":["FAK"],"ranges":N,...,"trusted":true,"guard":[]},...,
#       "extra":{"from":...,"to":...,"weeks":N,...},"newRanges":[...],...,"would":{"upsert":N,"weekRows":N,"rewrittenRows":N,"prune":{...},"reset":{"p_from":"<Monday>"},"extra":N}}
#   v3 (the East week lists, deployed 2026-11-30 18:43:25 UTC - section 3's "2026-11-11 - the East week lists") adds, before "would":
#       "lists":{"trusted":true,"eastPrimary":N,"eastBackup":N,"readAt":"<the run's time>","written":true,"dropped":[],"guard":[]}
#   v4 (the gap weeks, deployed 2026-12-16 16:58:42 UTC - section 3's "2026-12-16 - the gap weeks") names the published Mondays:
#       "coverage":{"from":...,"to":...,"mondays":["<Monday>",...]},"missingMondays":[<the weeks skipped between them>] and
#       "would":{...,"prune":{"from":...,"to":...,"mondays":[...]},...}
```
The first two checks are `scripts/verify-rls.sh` 20i, graded on every plain run since the deploy's record step (the flag is
gone; the run after the deploy read both PASS - section 3) - which also requires the function's own body
`{"error":"unauthorized"}` (a 401 with another body is the gateway's JWT check).
A LIVE call (`{}`) writes what the in-app Refresh from Davenport writes (`east_feed` rows, the forecast prune, the
review reset, one `east.refresh` audit row) and never mails; the daily cron job is its intended caller. Only `{}` and
`{"dryRun":true|false}` run: any other body - one that does not parse, an array, null, a string or number, an unknown
key - is a 400 with nothing read. The pg_net proof in section 3 is the same dry run with the secret read from Vault,
never typed into a shell.

## 6. Invocations that CAN send real mail - wait for Faraz

- `office-notifications` `{mode:"publish"}` - every active office contact.
- `office-notifications` `{mode:"digest"}` WITHOUT `dryRun` when the diff is
  non-empty - every active office contact.
- `office-notifications` `{mode:"test"}` - one email to the calling scheduler's own account.
- `send-notification` with a non-empty `targetIds` or with `targetIds` omitted
  (broadcast to every linked account that has not opted out) - from an admin / scheduler
  session; since the 2026-09-23 gate a surgeon session sends only his own targeted categories,
  and the live proof of that allow path is the surgeon's own `test` (`targetIds` = his own id:
  one mail, to himself, 200 `sent 1`).
- `daily-reminder` live (`{}`) at an hour matching an on-call person's reminder hour.
- `daily-reminder` live `{"mode":"open-shifts"}` while any published slot in the next 30 days
  is open - every linked surgeon with `schedule_updates_email` on (the Monday cron job).
- `send-notification` type `open_shifts` (Prompt 13 part 5) - a broadcast to every linked,
  opted-in surgeon; the app sends it on Accept & Publish when the published range leaves
  slots open (after the office notice) and on demand from the Open shifts board ("Email the
  group now", after a preview). Type `shift_claimed` - to the scheduler(s) + the claimer
  when someone takes an open shift (targetIds, never a broadcast).
- `daily-reminder` live `{"mode":"offers"}` on a reminder day (offers_close_at - 14 / - 3) or on / after
  the close day of an upcoming period - every opted-in pool surgeon (and, on the first reminder, the office
  coordinators), or the scheduler / admin accounts (the daily cron job is the intended caller; on every other day it
  sends nothing).
- `send-notification` types `offers_reminder` / `offers_closed` (Prompt 14 part 4) - targeted sends from
  the Periods section (the "Remind" button with a session); never a broadcast by design.
- Prompt 20 F3 (followers; deployed 2026-09-27 00:46 UTC, after revision o): the live `daily-reminder` `{}` at a follower's own reminder hour mails
  him when a surgeon he follows is on call tomorrow, and every live `send-notification` `trade_*` / `shift_claimed` /
  `open_shifts` / `schedule_published` send also mails the followers of the surgeons it concerns (their own flags decide;
  a broadcast reaches every follower) - a follower account is a real recipient from then on, and only the scheduler can
  change or stop his mail (the section 3 PRECONDITION). The Monday `{"mode":"open-shifts"}` cron and the offers mode do
  NOT add followers.
- Prompt 30 (phone push; v12 deployed and the keys set 2026-10-03): every live `send-notification` send above also pushes to
  the phones of the same people (each on his own `*_push` switch) - the devices they turned on with Enable, which comes with the
  build that ships the Prompt 30 client - and `POST ?push=test` with a session is one real push to the caller's own devices
  (the Settings "Send test" button - any signed-in role, never anyone else's devices).
- Revision z (`daily-reminder` v10, deployed 2026-10-22 23:18:10 UTC - section 3): its live `{}` at a person's (or a
  follower's) reminder hour also pushes the day-before reminder to his phones on `shift_reminders_push`, whatever his e-mail switch -
  the hourly cron is its intended caller, and a dryRun proves it without a push.
- The third and fourth pg_cron jobs, `silvis-offers-daily` (created 2026-09-23) and `silvis-open-shifts-weekly` (active by the read-only `cron.job` check of 2026-09-28; first observed run 2026-09-28 12:00Z) (section 4) - the daily offers timeline and the Monday open-shifts notice run unattended.

Planned first live proofs (Prompt 10 acceptance, run by Faraz): one real office
email (`publish` with a real period label while `office_contacts` holds only
Faraz's own test contact, then add the office contact) and one real reminder (set
`reminder_hour_central` for `s1` to the next hour, wait for the cron tick or
invoke live once with the secret).

## 7. Rollback

Redeploying an older `index.ts` from git history with the same commands is the
rollback. Keep the convention: before overwriting a deployed function, download
it to `edge-functions/deployed-backup-<date>/<slug>/index.ts` (untracked or in a
PR), byte-diff after deploying.

`daily-reminder` (revision z - v10, deployed 2026-10-22 23:18:10 UTC), in this order - the reverse of D16: redeploy the backed-up v9 FIRST (the
`$env:USERPROFILE\projects\supa-silvis\backup-daily-reminder-v9\index.ts` copy that section 3's record takes before its deploy:
`Copy-Item` it over the workdir's `supabase\functions\daily-reminder\index.ts`, then that record's deploy line and `functions list`),
then the SQL rollback (the header of `sql/migrations/2026-10-20-push-followups.sql`: the column's and the function's own
lines). With the column dropped while v10 still runs, a missing key reads as on and the function would push with no switch. The
client needs no rollback: a missing function or column reads as "unavailable" (the third phone switch hides; Enable and the re-arm
fall back to the plain save).

From 2026-10-27 03:30:19 UTC the live `daily-reminder` was v11 - v10 plus the PGRST303 retry (section 3, "2026-10-26 - the PGRST303
retry"; v12 since 2026-11-28, below): the revision z rollback above (the v9 backup) takes the retry away too. To keep it, roll back to v9's file with the
retry added (the `@restRetry` block and `rest()` sending through it, as in `d318cd9`) - a source change of its own, with its own
record.

The PGRST303 retry (section 3, "2026-10-26 - the PGRST303 retry"): `deploy-rest-retry.sh` downloads every live function before it
deploys anything, into `$env:USERPROFILE\projects\supa-silvis\backup-rest-retry-<UTC stamp>\<slug>\index.ts`, and prints the rollback
lines of each function it deployed - copy that backup over the workdir's `supabase\functions\<slug>\index.ts`, then that function's
deploy line (`--no-verify-jwt --use-api`). The backups are main `57dd93d`'s files, so the rollback only takes the retry away; no data
and no database change is involved.

The East week lists (section 3, "2026-11-11 - the East week lists"; `east-feed-refresh` v3): `deploy-east-lists.sh` downloads the
live function before it deploys, into `$env:USERPROFILE\projects\supa-silvis\backup-east-lists-<UTC stamp>\east-feed-refresh\index.ts`,
and prints the rollback lines - copy that backup over the workdir's `supabase\functions\east-feed-refresh\index.ts`, then the
deploy line (`--no-verify-jwt --use-api`). The backup is the deployed v2 (the retry stays). With v2 back, its next run rewrites the
main-window weeks without `data.eastLists`: the lists leave the cache until an in-app Refresh from Davenport, the app derives from
published and stated weeks and Setup says the lists are not in the cache. No data and no database change is involved; the client
needs no rollback.

Since 2026-11-30 18:43:25 UTC the live `east-feed-refresh` is v3 (section 3's record): that deploy's backup is the workdir's
`backup-east-lists-20261130T182930Z` folder (the deployed v2, `0cd0d9b7198e...` - the dry run's download; the hand-run deploy
printed no rollback lines): copy its `east-feed-refresh\index.ts` over the workdir's
`supabase\functions\east-feed-refresh\index.ts`, then the deploy line (`--no-verify-jwt --use-api`). The PGRST303 retry rollback
above (its `east-feed-refresh` backup is v1) would take v3's change away too.

The close summary as text (section 3, "2026-11-27 - the close summary as text"; `daily-reminder` v12): `deploy-close-summary.sh`
downloads the live function before it deploys, into `$env:USERPROFILE\projects\supa-silvis\backup-close-summary-<UTC stamp>\daily-reminder\index.ts`,
and prints the rollback lines - copy that backup over the workdir's `supabase\functions\daily-reminder\index.ts`, then the deploy line
(`--no-verify-jwt --use-api`). The backup is the deployed v11 (the retry stays). With v11 back, the next close writes its roll call
as an object summary again, which the app's Activity log words from its lists (Prompt 38's client half). No data and no database
change is involved; the client needs no rollback.

Since 2026-11-28 15:41:28 UTC the live `daily-reminder` is v12 (section 3's record): that deploy's backup is the workdir's
`backup-close-summary-20261128T154103Z` folder (the deployed v11, `ad3dbc5a5bae...`), and the script's log
(`deploy-close-summary-20261128T154103Z.log`) holds its two rollback lines. The revision z rollback above (the v9 backup) would take
v12's change away too.

The body fails closed (section 3, "2026-11-28 - the body fails closed"; `office-notifications` v8): `deploy-office-body.sh`
downloads the live function before it deploys, into `$env:USERPROFILE\projects\supa-silvis\backup-office-body-<UTC stamp>\office-notifications\index.ts`,
and prints the rollback lines - copy that backup over the workdir's `supabase\functions\office-notifications\index.ts`, then the
deploy line (`--no-verify-jwt --use-api`). The backup is the deployed v7 (the retry stays). With v7 back, a body it cannot parse
reads as `{}` again - the live digest - so section 5's lines keep their `Invoke-RestMethod` bodies either way. No data and no
database change is involved; the client needs no rollback.

Since 2026-11-28 17:54:16 UTC the live `office-notifications` is v8 (section 3's record): that deploy's backup is the workdir's
`backup-office-body-20261128T175401Z` folder (the deployed v7, `fb37ea31885c...`), and the script's log
(`deploy-office-body-20261128T175401Z.log`) holds its two rollback lines.

The day cover in the calendars, the reminder and the digest (section 3, "2026-12-04 - the day cover in the calendars, the reminder
and the digest"; `calendar-sync` v9, `daily-reminder` v13, `office-notifications` v9 - deployed together 2026-12-05 15:21 UTC by Faraz; this deploy's
backups are the workdir's `backup-day-cover-functions-20261205T152037Z` folder, its log `deploy-day-cover-functions-20261205T152037Z.log`):
`deploy-day-cover-functions-r2.sh` downloads the three live functions before it deploys anything, into
`$env:USERPROFILE\projects\supa-silvis\backup-day-cover-functions-<UTC stamp>\<slug>\index.ts`, and prints the rollback lines of each
function it deployed - copy that backup over the workdir's `supabase\functions\<slug>\index.ts`, then that function's deploy line
(`--no-verify-jwt --use-api`). The backups are the deployed `calendar-sync` v8, `daily-reminder` v12 and `office-notifications` v8
(the retry, the close summary as text and the fail-closed body all stay). With them back, the subscribed calendars, the reminder
and the digest read a covered day as the primary's whole day again (the app's calendar file still names the cover); a digest baseline v9 wrote carries `d` keys, which v8 does not read,
and one v8 writes while it is back has none - after a later deploy of v9 the first digest lists the standing covers once more.
No data and no database change is involved; the client needs no rollback. The other direction matters more: once these three are
live, a rollback of revision ad (the header of `sql/migrations/2026-12-03-day-cover.sql` - its three columns dropped) is done
only AFTER these three are rolled back, each to its backup - v9 / v13 / v9 name the columns in their reads, and without the
columns every calendar request, every hourly reminder and every digest answers 502, and so do the app's publish notice and a
rebaseline.

The period's own pool (section 3, "2026-12-07 - the offers mode asks only those whose call dates meet the period"; `daily-reminder`
v14 - deployed 2026-12-09 03:18:42 UTC by Faraz): the backup is the live v13 his step (3) downloaded, in the `backup` workdir of
his `$env:TEMP\gap6-<stamp>` folder (`125cbd9be65c...`, `DAY_COVER_DEPLOYED_SHA256`); v13 is also main `53d425a`'s
`edge-functions/daily-reminder/index.ts` (the same bytes). Deploy it with the same flags - `supabase functions deploy
daily-reminder --workdir <that backup workdir> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it
back and hash it. With v13 back, the offers mode asks, reminds and rolls every active, non-outside roster surgeon for every period
again, so a 2027 period's heads-up, reminders and close roll call would name Dr. Fierce, while the page (#37) keeps reading each
period's own pool. No data and no database change is involved; the client needs no rollback.

The gap weeks (section 3, "2026-12-16 - the gap weeks"; `east-feed-refresh` v4 - deployed 2026-12-16 16:58:42 UTC by Claude Code
(SIL) through the Supabase connector, live as the platform's version 6): the backup is the live v3 that step 1 read back
(`0291ed8628de...`, `EAST_LISTS_DEPLOYED_SHA256`) - main `4bb1a85`'s `edge-functions/east-feed-refresh/index.ts`, the same bytes.
Deploy that file with the same flags - `supabase functions deploy east-feed-refresh --workdir <a workdir holding it> --project-ref
bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it. The CLI carries the file as written; through
the connector from a Claude session its byte-order-mark escape arrives as the character itself (section 3's record says why) -
one character off the backup, the same behaviour. With v3 back, the next 10:30 UTC run deletes a skipped week's forecast again
(every Monday between the bounds); the client keeps reading the set. No data and no database change is involved; the client needs
no rollback.

What the office was told (section 3, "2026-12-16 - what the office was told"; `office-notifications` v10 - deployed 2026-12-16
18:29:50 UTC by Claude Code (SIL) through the Supabase connector, live as the platform's version 10): the backup is the live v9
that step 1 read back (`186bcd29e359...`, `DAY_COVER_DEPLOYED_SHA256["office-notifications"]`) - main `1fd50f7`'s
`edge-functions/office-notifications/index.ts`, the same bytes. If the page already sends `publication_ref`, roll the page back
first (v9 refuses the key, 400). Then deploy that file with the same flags - `supabase functions deploy office-notifications
--workdir <a workdir holding it> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it.
The CLI carries the file as written; through the connector from a Claude session its two non-ASCII escapes (the en dash, the
byte-order mark) arrive as the characters themselves (section 3's record says why) - two characters off the backup, the same
behaviour. With v9 back, a publish rewrites the whole baseline again and a send that failed moves it too. No data and no database
change is involved: the baseline row keeps its shape.

The clock changes (section 3, "2026-12-16 - the clock changes"; `daily-reminder` v15 - deployed 2026-12-16 19:51:06 UTC by Claude
Code (SIL) through the Supabase connector, live as the platform's version 15): the backup is the live v14 that step 1 read back
(`fa6a08e86182...`, `GAP6_DEPLOYED_SHA256["daily-reminder"]`) - main `1fd50f7`'s `edge-functions/daily-reminder/index.ts`, the
same bytes. Deploy that file with the same flags, not from :55 to :05 of an hour (the hourly run) - `supabase functions deploy
daily-reminder --workdir <a workdir holding it> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it
back and hash it. The CLI carries the file as written; through the connector from a Claude session its byte-order-mark escape
arrives as the character itself (section 3's record says why) - one character off the backup, the same behaviour. With v14 back, a
2 AM reminder on the spring-forward day (2027-03-14) is not sent and a 1 AM reminder on the fall-back day (2027-11-07) is sent
twice; nobody has either hour today. No data and no database change is involved; the client needs no rollback.

`east-feed-refresh` (Prompt 31 Part A), in this order. Stop the job first, in the SQL editor:
`select cron.unschedule('silvis-east-feed-daily');` - and its watch (G4, section 4; jobid 9 since 2026-12-16):
`select cron.unschedule('silvis-east-feed-watch');`, or it alerts every day the refresh is off. Then leave the function (it is gated and nothing else calls it)
or delete it (PowerShell): `supabase functions delete east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis"`. The data needs no
rollback: a run writes only what the in-app refresh writes (cached weeks, the forecast prune), and every review it
reset is in its `eastvac.review` audit row (the dates and the decision) and can be entered again by hand. The
database half has its own rollback (the header of `sql/migrations/2026-10-14-east-vacations.sql`); run it only after
the job is stopped - the function calls those SQL functions.
