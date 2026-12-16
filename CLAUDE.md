# Silvis-Call-Schedule — Project Context for Claude Code

*Created 2026-09-21. This file lives at the repo root so Claude Code reads it automatically. It holds conventions
and build rules only; the rules of the schedule itself are in `docs/SILVIS-CALL-RULES.md`, the architecture in
`docs/SILVIS-BUILD-GUIDE.md`, the data in `docs/silvis-seed.json`, and the index of the build's history documents (prompts, reviews, status reports - kept in the private folder) in `docs/HISTORY.md`.*

Daily primary + backup trauma / acute-care surgery call schedule generator (React PWA) for the six-surgeon
**Silvis Surgical Care** group at MercyOne Genesis Medical Center – Silvis. Sibling of the Davenport app
(`github.com/fkhan628/Call-Schedule-App`, live at `fkhan628.github.io/Call-Schedule-App`) — same stack and pipeline,
different shift model. Frontend on GitHub Pages, backend on Supabase project `bzhsroegtagqhutbnsrp`
(`https://bzhsroegtagqhutbnsrp.supabase.co`). Faraz Khan (FAK, roster `s1`) is the scheduler, admin, sole
developer, one of the six surgeons, and the user you're working with. Live users: 6 surgeons, the office coordinator(s) and
viewers / followers; APP accounts - viewers with `user_profiles.is_app` who put themselves on call days (Prompt 29, applied
2026-10-02) - once Faraz switches them on; since Prompt 35 (Faraz 11/17; revision ac, applied 2026-11-18 03:04:10Z; the app part
is Prompt 35's client build, pushed on his go) those days are typed shifts with hours (Setup data `groupRules.appShiftTypes`; one for now, Inbox 7a-5p Mon-Fri) and
the APPs enter their own vacations (the scheduler and the office coordinator any APP's; `app_time_off`, never `time_off`) - build guide §27. Repo: `github.com/fkhan628/Silvis-Call-Schedule` (public); live: `fkhan628.github.io/Silvis-Call-Schedule`.

## Identity model — get this right

Roster entries are `{ id, name, code, fullName, active, roles }`; ids `s1`–`s6`; `name` is the surgeon's
**last name** (Khan, Burchett, Acton, Philip, Fierce, Sarkar); `code` is a 3-letter chip (FAK, MAB, BDA, AFP, NF, SRK).
An entry may also carry **call dates** `activeFrom` / `activeTo` (`'YYYY-MM-DD'`, the first and last day he takes call;
Setup → Roster "Call from" / "Call until", 12/7 gap 4): outside them `rules.js` eligibility reads him as `inactive`. Every
writer keeps them (Setup's roster save, the seed importer; an import never drops a live one) - rules doc §2, §8 item 36.
A derived East week, the holiday plan's derived map and the equal-share pool stop at them too (12/7 gaps 2 and 1 - item 37).
A period asks, reminds and rolls only the surgeons whose call dates meet it (gap 6: the page since #37, `daily-reminder` v14
since 2026-12-09 03:18:42 UTC - `edge-functions/README.md` §3).
**The schedule stores ids.** There is no Atwell. Roster entries carry **no email field**.
The Davenport app uses a different id namespace (FAK is `s6` there) — the East feed matches on `code`, never on id.

**No contact data in the repo — or in any anon-readable table (Faraz 9/21, guide §3.1):** emails and phone numbers never
appear in `docs/`, `sql/`, `config.js`, tests or any tracked file (the repo is public), and never in `call_schedule_data`,
`schedule_days`, `time_off`, `availability`, `east_feed`, `east_overrides`, `east_forecast` or `client_versions` (every
anon-readable table under RLS below; `east_overrides` carries an operational note field). They
exist only in the private `silvis-contacts.md` in the OneDrive folder (gitignored; Faraz uses it to invite users) and, in
Supabase, only in `user_profiles` (via Auth signup) and `office_contacts` (entered in Setup) — both authenticated-read.
Notes in anon-readable tables carry no reasons at all (not even category tokens); the rule itself is the only content -
since 9/22 (reasons live in `docs/SILVIS-CALL-RULES.md`). Surgeons are contacted at home addresses, never
MercyOne/MercyHealth work addresses.

## Shift model — the thing that differs from Davenport

One calendar day = one 24-hour shift (07:00 → 07:00). Two roles per day: `primary` (in Silvis) and `backup`.
In-memory schedule: `{ "YYYY-MM-DD": { primary, backup, primaryLocked, backupLocked, source, externalCover, note } }`.
Persisted one row per day in `schedule_days` with compare-and-swap on `version`. Fri/Sat/Sun form a *weekend unit*
(block / split / daily). Fairness is an **equal share per role** — water-filled over all of the month's primary slots (the
open ones plus the days pool members already hold, which count against the holder; WF 9/23) and, separately, its backup
slots — for every pool member, with per-surgeon caps and explicit targets on top (Prompt 12 J, 9/22; an explicit BACKUP target - `monthlyTarget { backup }`, Prompt 37, 11/22 - counts for the days a surgeon is not away, is never prorated below his equal share and moves backup shares only: primary shares are worked out as if nobody had one), balanced across
roles by a **weighted load** (primary 1, backup 0.5 - `groupRules.shiftAccounting.weights`, read only through
`rules.shiftWeightsOf`; Prompt 32, Faraz 10/9-10/11): a surgeon short of his primary share makes it up in backups, two per
primary, and the reverse - never pushed over a primary limit. Monthly caps: the group's **soft 7** primary days a month
(`defaultMonthlyCap { preferred: 7 }`, no hard group cap; `null` / an absent key = the group default, `"none"` = no limit; a
surgeon's own number is hard - Burchett 7, Fierce 14 with East days); days over 7 are flagged ("over 7"), never refused.
Fill primary first, then backup.
One 24-h day = **one shift** — no partial shifts; totals are a running yearly tally (raw per role, plus the weighted load
beside them since Prompt 32). The one split of a day is a **day cover** (Prompt 43, Faraz 12/3): one of the six takes the day
part of a primary day (7a-5p by default - `groupRules.dayCover`; editable on each day) and the primary keeps the night; the day
then counts **half** for each of the two in Totals and the monthly primary limits. Call pay (Prompt 44, Faraz 12/4 - it replaces
12/3's half each): the cover is paid the day's **whole stipend** and nothing else, and logs no call-in; the primary keeps the
call-in pay and his hours whole, with no stipend for that day. The row carries `dayCover` /
`dayCoverStart` / `dayCoverEnd` only on such a day (read a cover only through `helpers.dayCoverOf`); the scheduler sets it in
the day editor, checked like a primary pick (`eligibility` with `opts.dayCover`); it goes with the primary it was arranged for
(the database clears it when the primary changes). Since Prompt 44 the cover may also be the day's **backup** - a **swap**: the
two trade places for the day part (the primary backs the cover up in his hours, the cover backs the primary up the rest of the
shift) and the backup day counts half for each too; only the scheduler makes one (`opts.daySwap`). Generate never sets a cover -
build guide §28 and §29, rules doc §1 "Day cover". Time off is
**vacations only** (no no-call days), self-entered with **no approval**, refused over a day the surgeon is already on call
(DB trigger + client check — trade first), and refused when fewer than `groupRules.vacations.minSurgeonsAround` (default 2)
active surgeons would stay around on one of its days — the vacation guard (Prompt 27, 9/30): the scheduler may override after a
confirm (logged in the audit row); its `time_off` trigger is applied (2026-10-01, `docs/SCHEMA-REVIEW.md`) and backs the
client check. Since gap 5 (Faraz 12/7) a day counts only those who take call that day - their call dates and, with on-site
windows, their windows (`helpers.vgOnCall`; the database's `silvis_call_eligible`, revision an - applied 2026-12-08 11:52:54Z by SEC:
`docs/SCHEMA-REVIEW.md` "2026-12-07 - the vacation guard counts call dates and windows (revision an)"). Holidays are the same six as Davenport, as **units** with one primary + one
backup sticking through the unit. **Call pay (Faraz 9/27 - reverses the 9/21 "no compensation logic and no $ display"
rule):** the app tracks **primary** call pay only (backup is never paid) - stipend per primary shift, a call-in rate
(weekday or weekend/holiday) when called in, an activation rate for the hours worked (model: `helpers.js` `payForDay` /
`payForMonth`, `docs/SILVIS-CALL-RULES.md` §1 "Call pay"). Who sees pay (9/27 decisions): each surgeon his own (My
schedule > My pay); the scheduler everyone's (Totals > Pay with its CSV, Setup > Pay rates); the office coordinator
read-only, for preparing the stipends (Totals > Pay and its CSV only - no My pay, no call-in entry, no Pay rates, no write);
viewer / follower / `?public=1` see no $ and no pay UI. A per-surgeon "Paid by the call stipend" switch (Setup > Pay rates,
default on; `call_pay_settings.stipend_off_ids`) takes a surgeon out: no My pay, not in Totals > Pay, and no read of the
rates - enforced in RLS (`silvis_pay_enabled`), not only in the UI; who is switched off is data Faraz sets, never code.
The **rates and pay flags live only in the authenticated `call_pay_settings` table and the call-ins in `call_pay_logs`** (`sql/migrations/2026-09-27-call-pay.sql`, applied 2026-09-28 01:15:26Z - recorded in `docs/SCHEMA-REVIEW.md`) - never in the repo, the seed, the
blob or any anon-readable table (a deliberate exception to "defaults are data in groupRules": the pay flags are data in
`call_pay_settings`, not the public blob; `test/privacy.test.js` A6d pins no figure anywhere); tests use obviously fake
rates. No $ in notifications, e-mails, calendar feeds, the public page or exports others see; pay audit rows carry keys /
roster ids / days / hours, never an amount.
Carried over from Davenport on purpose: office notifications, calendar sync, refresh/version check, data management,
every safety feature, trades. Dropped: Davenport's APP shifts (Silvis APPs put themselves on call days, or the scheduler sets
them in the day editor - Prompt 29,
applied 2026-10-02; the generator, Totals, pay and e-mails ignore them - and the typed shifts and APP vacations of Prompt 35 too),
Fierce backup weeks, no-call days, vacation
approvals, Davenport's split-shift accounting (Silvis weighs whole days instead - the weighted load above, Prompt 32).
The East-code surgeon (Khan today) sees a "My call - Silvis + Davenport" card in Mine (Prompt 31 Part B): Silvis days plus
Davenport call counted by `call-totals.js`, the Davenport app's own counter ported verbatim, so both apps' cards agree.
His East vacations (his away / unreviewed Davenport ranges; Prompt 31 Part A, decisions 10/14 - rules doc §8 item 26,
build guide §25): the calendar's vacation bar, "Off: Khan" and the read-only Time off / My vacations lines every signed-in role but the
scheduler (who sees the review state instead - "Khan?" in the bar while unreviewed) sees come from ONE database reading, `silvis_derived_vacations()`, which revision x's
`time_off` guard trigger reads too (the client check keeps `vacEastAway`, the same reading in JS) -
revision x applied 2026-10-19 22:53:18Z (Faraz's `apply-east-vacations.sh`; `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"),
so the live client (since 2026.10.18b) shows them; a missing function (404 - after a rollback) reads as "unavailable": no derived
line, never "no vacations". Client-side and live since 2026.10.18b whatever the apply:
non-schedulers read "on vacation" for such a day on the board, the claim sheet and the trade card, and see no East /
Davenport word. `?public=1`, share and print stay `time_off` only; the calendar feeds (Khan's `?east=1` keeps its away
events), the digest, e-mails and pay are unchanged and never call the function. The daily server refresh `east-feed-refresh` (the in-app Refresh unattended, gated by the cron
secret; cron `silvis-east-feed-daily` at 10:30 UTC) was deployed by hand after that apply - v1, 2026-10-20 01:42:59 UTC (Faraz),
its dryRun 200 and the cron job active the same day; its first scheduled run, 2026-10-20 10:30 UTC, observed (its `east.refresh`
audit row `ok` true) - `edge-functions/README.md` §3.
Phone push since Prompt 30: Web Push + VAPID through Silvis's own `sw.js` (the app folder; no OneSignal, Davenport's root
worker untouched; the update reset keeps `sw.js`) - build guide, Prompt 30. Its database part was applied, the VAPID keys set and
send-notification v12 deployed on 2026-10-03; phone push works from the build that ships Prompt 30's client.

## Working locations

1. **Git clone: `<your clone>`** — the ONLY place to edit repo files. Git identity is
   configured repo-locally. The Davenport reference clone lives beside it at `..\davenport-ref` (read-only, fresh clone
   of `fkhan628/Call-Schedule-App`; `..\Call-Schedule-App` is Faraz's own Davenport working clone — never edit either
   from here).
2. **OneDrive folder** (outside the repo; its path is machine-specific) — non-repo material (the office's Word docs,
   email exports, backups), the private `silvis-contacts.md`, and the source copies of `CLAUDE.md`, `docs/` and `sql/`
   (refreshed from the repo after each merge, never the other way round — both contact-free; the history docs moved out of the repo on 9/23 live in its `docs/history/`, see `docs/HISTORY.md`). Never edit app files there.
3. **Supabase** — schema in `sql/schema.sql` plus the hand-applied files in `sql/migrations/` (each recorded in
   `docs/SCHEMA-REVIEW.md`; applied by hand in the SQL editor or through the linked CLI). Edge-function sources live in the repo
   under `edge-functions/<slug>/index.ts` but are deployed by hand with the Supabase CLI (`--no-verify-jwt`), exactly
   like Davenport — a git push does NOT deploy functions.

## Deploy path — repo (the PWA)

- Edit **only** `index-source.html` (one `<script type="text/babel">` JSX block) and the plain-JS modules
  (`config.js`, `rules.js`, `generator.js`, `east-feed.js`, `helpers.js`, `importer.js`, `app-styles.js`, the push worker
  `sw.js`, and `call-totals.js` - its verbatim block is the Davenport app's call-totals counter, ported from Davenport commit
  686ffe9 (re-ported 2026-12-05: Davenport days by shift, as its Stats > Billing counts them; the first port was eff3b81,
  by date); never edit that block here - change Davenport first, re-port, and run `CT_REQUIRE_CLONE=1 node
  test/call-totals.test.js` beside the davenport-ref clone; guide §24).
- **NEVER hand-edit `index.html` or `APP_VERSION`** — CI transpiles and bumps on a push to `main` that touches a runtime
  input (build.yml's paths filter; a test/docs-only push runs only test.yml), commits back with `[skip ci]`, Pages redeploys.
  Since 12/6 (SEC 1410 #2) nothing is committed back unless the page CI just built renders: `scripts/render-check.mjs`
  loads it at its real URL in headless Chromium under the production CSP, every request answered by the check (the app
  folder from the checkout, the database from fixtures; no live host), and fails on a page error, a CSP violation, the
  ErrorBoundary or no "On call now" naming a fixture surgeon; its `--self-test` plants each failure and must see it caught;
  the commit step's rebuild arm re-checks. The checkout keeps no credentials and npm ci runs `--ignore-scripts`: the write
  token lives only in the last step, "Push the build", which runs git alone (SEC 1446).
- Before ANY push: `npm test && node build.js` (= every suite in package.json's test chain — 25 suites: rules, east-feed, data-layer,
  contrast, schema, importer, week-rows, exports, totals, call-totals, pay, holidays, holiday-plan, publish, day-edit, open-shifts,
  offers, offers-timeline, edge-functions, ci, privacy, push, water-fill, painting, derived-weeks — then the generator regression as the 26th, then the build; `test/ci.test.js` keeps the chain and
  build.yml's steps aligned and pins build.yml's paths filter to exactly the runtime inputs (`.github/workflows/test.yml`
  runs the chain on every push and PR since 10/2), so trust it over this list; since 10/13, on the new laptop where
  `test/schema.test.js` takes 10+ hours, the FEATURE branch is pushed and test.yml's green run of the whole chain stands in for
  the local schema run - every other suite, the regression and the build still run locally before main moves; since 12/6
  `SCHEMA_SKIP_SCRIPTS=1 node test/schema.test.js` runs the rest of it (3.4 s on Linux, against 31 s) - its 16 bash-run
  blocks, the 13,613 program starts, skipped and listed, and the run says it is NOT THE GATE; `test/ci.test.js` keeps the
  flag out of every workflow and package.json script);
  every gate must pass (one babel block, classic React runtime, zero injected imports, no jsx-runtime artifacts, no mojibake).
  For anything touching index-source.html also run `npm run smoke` (Playwright smoke harness, test/ui/smoke.mjs). `build.js`
  writes `index.html` locally as a byproduct — `git restore index.html` before committing (CI owns it). Since R3 (12/6) the built
  CSP takes scripts and workers from the app's folder (`https://fkhan628.github.io/Silvis-Call-Schedule/`), not `'self'` (the
  whole origin, shared with Faraz's other Pages sites); `npm run smoke` builds with `--local-csp` for its local serve, which
  keeps `'self'` - CI never passes it (`test/ci.test.js`). Since S2 (12/6, SEC 1410 #6) `build.js` writes the six plain-JS
  modules the loader names (config, helpers, rules, east-feed, app-styles, call-totals - `INLINE_MODULES`) INTO the built page as
  inline scripts without their comments (each comment cut by its parser range; every other byte the source's; each block hashed
  in the CSP), the loader keeps only the vendor files, and `generator.js` / `importer.js` load on demand for the scheduler
  (`loadScriptOnce`; Generate and the seed import wait on them): a phone's first load 6.1 s -> 3.7 s on a slow link (SIL 1654).
  The sources are unchanged and still served (the tests, the Generate worker's `importScripts` and a page built before S2 read
  them); `test/ci.test.js` proves each block parses to the same program as its source. Since the frame guard (12/6, Faraz's go; Davenport's PR #129
  ported) the page refuses to run inside any frame (clickjacking): GitHub Pages can't send X-Frame-Options or frame-ancestors
  and a meta CSP can't carry it, so the head script's first lines set `window.SILVIS_FRAMED` and, framed, hide the document, ask
  the top to load the page and, once the body exists, show ONE static notice with a link that opens the app in its own tab
  (Faraz 11:43 via DAV: not a blank page); the mount at the end of the JSX block runs only when not framed. data-layer [FG]
  (with its mutants) and the smoke's framing-guard step (cross-origin and sandboxed frames: the notice, nothing mounted, 0
  reads; a same-origin frame: the top moves to the app) pin it. Since 2026-12-16 09:10:05Z the `client_versions` `main` row's
  `min_version` is 2026.12.15e, revision ao's page (since revision ao an older page skips its e-mail to the scheduler), raised by
  SIL's one guarded UPDATE on Faraz's word, the message kept - `docs/SCHEMA-REVIEW.md` "2026-12-16 - the minimum version raised to
  2026.12.15e". Before it, from 2026-12-08 03:15:54Z, it was 2026.12.07c, the call dates' build (PR #32 - an older build's Roster
  save drops the dates), raised from 2026.12.06e (the frame guard's build, raised 2026-12-06 19:12:42Z from 2026.12.04b); each
  time SEC's one guarded UPDATE on Faraz's word, the message kept - `docs/SCHEMA-REVIEW.md` "2026-12-06 - the minimum version
  raised to 2026.12.06e" and "2026-12-07 - the minimum version raised to 2026.12.07c": a page on an older build shows the reload
  banner, which forces nothing.
- Branch + PR for anything touching destructive paths, sync/state, RLS, or many call sites. **A push to `main` is a live deploy.**
- localStorage keys are prefixed `silvis-` (Davenport uses `dsg-`) so both PWAs coexist in one browser.

## Data layer — key facts

- Two client auth paths in `config.js`: `dbReadHeaders()` (expiry-aware, anon fallback) for reads; `dbAuthHeaders()`
  (user JWT, sends even an expired token so a dead write fails loudly) for **every** mutation.
- **RLS:** anon-readable — `schedule_days`, `call_schedule_data`, `time_off`, `availability`, `east_feed`, `east_overrides`
  (day, roster id, busy flag, an operational note), `east_forecast` (week flags + busy probabilities) and `client_versions` (anon
  reads the `main` row only). Since revision am (applied 2026-12-07 03:56:39Z by SEC, on Faraz's go - `docs/SCHEMA-REVIEW.md`
  "2026-12-06 - the crash line (revision am)") a signed-in member reads `client_versions`' `main` row and his own heartbeat row
  only, the scheduler every row (the Client versions card), and the table carries `last_error` (a crash's first line, at most 200
  characters) and `last_error_at` (stamped by the server's trigger, never by the client); a crash writes them through the page's
  own reporter (`silvisReportCrash` in `index-source.html` - this account's own row only, `?id=eq.<the stored session's sub>`;
  never from `?public=1` or a framed page; build guide, the Refresh feature's "A crash's first line").
  Pay data (`call_pay_settings`, `call_pay_logs`) is never anon-readable (anon privileges revoked on top of
  RLS); the client reads them only through `config.js` `payDb` with a fresh user token and reads a missing table as
  "unavailable", never as an empty list. The same contract holds for the authenticated-only RPC `silvis_derived_vacations()`
  (Prompt 31 Part A; EXECUTE for authenticated + service_role, never anon - a new function's EXECUTE is revoked from PUBLIC
  and anon, since Supabase grants it to anon by default), read through `config.js` `derivedVacDb`: a missing function (404)
  is "unavailable". So for the APP tables (`app_call_days`, and `app_time_off` from revision ac): authenticated-read only,
  written only through `save_app_days()` / `save_app_vacations()`, read through `config.js` `appDaysDb` - a missing table,
  function or column (404, 42703) is "unavailable".
  Since revision ao (the 12/15 security review; applied 2026-12-16 08:20Z by SIL on Faraz's go - `docs/SCHEMA-REVIEW.md`
  "2026-12-15 - the security review's fixes (revision ao)"): a signed-in member reads only his own `user_profiles` row (the
  scheduler / admin every row; a member's page gets the scheduler's roster ids from `silvis_scheduler_person_ids()` - no e-mail,
  no name), a surgeon reads only the trades he is a party to (the scheduler all), each role adds only the Alerts rows the page
  writes for it, a member's trade update keeps the trade's names and text, no member renames himself (the admin names accounts),
  and the database refuses a `time_off` / `availability` note carrying one of the page's 19 personal words (`silvis_note_guard`,
  NOTE_PERSONAL). A page older than 2026.12.15e skips its e-mail to the scheduler until it is reloaded (the in-app alert still
  lands); `min_version` is 2026.12.15e since 09:10:05Z the same morning, so such a page shows the reload banner.
  An RLS-blocked read returns HTTP 200 + `[]` — **silent**. Reads must distinguish failure from empty (`db.query` throws on
  non-2xx; keep that). **The service-role key is server-side only — never in client code or a URL.** RLS changes apply to
  the live DB instantly — always report-first with blast radius.
- **Function hardening (revisions af and ag, applied 2026-12-06 by SEC, the security session, on Faraz's 12/5 go; recorded in
  `docs/SCHEMA-REVIEW.md`):** every function in `public` has a fixed search_path. A `create or replace` resets a function's SET
  clauses, so a migration dated 2026-12-06 or later that creates a function without a `set search_path` clause fails
  `test/schema.test.js`. The SECURITY DEFINER trigger functions `handle_new_auth_user`, `time_off_vacation_guard` and the platform's
  `rls_auto_enable` are not executable by anon or authenticated; their triggers fire all the same. (`rls_auto_enable`'s event trigger,
  `ensure_rls`, turns RLS on for every new public table.) A drop and re-create brings the default grants back, so such a migration
  must revoke again; the suite checks it. Since revision ah (07:02:12Z the same night) anon holds no INSERT / UPDATE / DELETE /
  TRUNCATE on any public table and neither API role may TRUNCATE one - for new tables too (default privileges); anon still reads, and
  RLS still decides every signed-in write. A migration that grants anon a write or an API role TRUNCATE fails the suite. Revision ai
  (08:02:07Z) took MAINTAIN (LOCK TABLE, VACUUM, CLUSTER...) from both API roles too, new tables included; claim_open_slot and
  apply_trade lock as the owner (SECURITY DEFINER), so nothing they do changes. Revision aj (08:44:31Z) took EXECUTE on the four RLS
  policy helpers (`silvis_role`, `silvis_person_id`, `silvis_is_sched`, `silvis_is_coord`) from PUBLIC and anon: anon may execute no
  SECURITY DEFINER function in public. Every policy that calls one is TO authenticated, which keeps EXECUTE, as service_role does. A
  migration that grants one back to anon or PUBLIC, or drops one without revoking again, fails the suite. Revision ak (09:45:29Z)
  took anon's SELECT on the eleven tables no anon policy reads (`audit_log`, `call_offers`, `call_periods`, `call_schedule_snapshots`,
  `east_vacation_reviews`, `notification_preferences`, `notifications`, `office_contacts`, `office_notification_state`,
  `shift_trade_requests`, `user_profiles`): anon reads only the eight anon-readable tables above, and a signed-out read of a private
  table fails loud (401 / 42501) instead of answering 200 []. A migration that creates a public table no anon policy reads still
  revokes anon's SELECT in the same file (a no-op since revision al, kept against its rollback); the suite checks that, and refuses
  a grant of SELECT on one of the eleven back to anon or PUBLIC. Revision al (15:29:28Z) changed the default itself: a table or
  sequence postgres creates in public gives anon nothing. So an anon-readable table needs its read policy AND a `GRANT SELECT ON
  TABLE ... TO anon` in the same file (a policy alone is refused 42501), and schema.sql states the eight's grant. The suite refuses
  an anon read policy without that grant (schema.sql, and migrations from 2026-12-06), any grant to anon or PUBLIC on a sequence,
  and any ALTER DEFAULT PRIVILEGES that grants anon or PUBLIC a right on tables or sequences.
- Data-loss safeguards (inherited from two Davenport wipe incidents): `payloadLooksWiped`, one-shot
  `intentionalScheduleWipeRef`, snapshots to `call_schedule_snapshots` before destructive actions (capture failure
  BLOCKS the action), scheduler restore UI in Settings. Preserve all of it. Unsaved drafts are asked about before they go:
  the day editor, the painters, My APP days (spec F) and, since U17 (12/7), every Setup editor with a Save button - it calls
  `useSetupUnsaved(label, dirty)` at its top level, and a card's close, `setView`, the update reload and Sign in again ask first
  (build guide, "Setup asks before unsaved edits go"). The typed guards (REPLACE, RESET) and their plain
  confirms are the app's own dialog since C3 (12/6): `askConfirm` -> `ConfirmDialog`, never `prompt()` - OK held with
  `aria-disabled` until `helpers.typedConfirmReady`, each caller's own check of the word kept behind it. The dialog is
  asynchronous where `prompt()` held the page still, so a caller that decides over the schedule map reads it again after the
  dialog (build guide, "The in-app confirm dialog").
- **Day sync (the day-sync release, 12/6 - the 12/5 review's S2, S11, S18, S20, S78, S97):** a read never moves the version of a
  day with an unsaved local edit, unless the row is this session's own write or already holds the edit. "Own" is the ledger in
  `daySyncRef` (`helpers.makeDaySync`): a row read back at version N+1 holding a body this session sent against N. Anything else
  is left to the edit's write, which misses the compare-and-swap into the conflict reload: the newer row wins and the toast names
  the dropped day - never a silent write over a claim, a trade or another device. A read that left before one of our writes of a
  day landed skips that day, and no read lowers a held version (a re-created row - no local edit, a newer `updated_at` - excepted).
  Zero rows over a row whose version did not move is a refusal (RLS), not a conflict, and with no session stored nothing is sent.
  A queued run re-bases on the current map when a read changed it after the run was enqueued (the ledger's epoch); an open
  Generate preview's pins follow our own landed writes (`suPreviewNoteWrite`). The own-write ledger resets at every session
  boundary; the landed marks and the stamps stay (they describe the rows, not the account - DAV 0505).
  test/data-layer.test.js [DS] runs all of it against a fake table that really compares-and-swaps, and its mutant battery
  (12/6) re-runs every [DS] check against 36 anchored mutants of helpers.js and the page: each must turn one red with an
  assertion. A change to the day leg moves a mutant's anchor on purpose, never drops it.
- **What the app prints from jsonb is TEXT (Prompt 38, Faraz 11/27):** `audit_log.detail` and `notifications.data` are jsonb
  and no check constrains them - the morning run's 11/23 `period.close` row held an object `summary`, which the Activity log
  rendered as a React child (#31) and Settings crashed for the scheduler. Every printed jsonb field goes through
  `helpers.displayText` / `auditEntryText` (typeof-gated; never `String()` of a jsonb value - an object with its own `toString`
  key makes it throw). Every Activity log / Alerts row sits under its own `CardGuard` with its own computation one fiber down
  (`GuardedRow`), and every `Collapsible` body under one: a render error there - an object child, a helper throwing on a row -
  costs that row or card. What still runs in CallSchedule's own render reaches the app-wide boundary - the memos over all rows
  (`auditGiveTradeIds`, `notifVisibleTo`), a `Collapsible`'s children built by its parent, the row keys - so those must stay
  total. The Activity log says "No activity recorded yet" only after a read that worked (`auditState`; a failure is never
  empty), and its reads skip a signed-out / session-expired page (and wait for that account's profile) and drop an answer or
  failure for another account or from an older read.
  `daily-reminder` v12 (the close's summary as text, the ids under `rollcall_summary`; a body that does not parse answers 400
  instead of running the live hourly reminder) is deployed - 2026-11-28 15:41:28 UTC, Faraz's `deploy-close-summary.sh`
  (`edge-functions/README.md` section 3). From PowerShell 5.1 a JSON body past a gate goes through `Invoke-RestMethod`, never
  `curl.exe -d` (README section 5). `office-notifications` v8 reads its body the same way (text that does not parse, no string
  `mode` - `{}` included - or a key its mode does not take answers 400; v7 sends the live digest on a body it cannot parse, on `{}`
  and on a typo of `dryRun`) and is deployed - 2026-11-28 17:54:16 UTC, Faraz's `deploy-office-body.sh`, after the read-only check
  of the weekly job's body (README section 3, "2026-11-28 - the body fails closed").
- **What the office was told (Astra's A23 + A19, Faraz's go 12/16 - `office-notifications` v10, README section 3, "2026-12-16 -
  what the office was told"):** the digest baseline moves only for what the office was told - a publish only when every active
  contact accepted its e-mail, and only for the items it showed that read exactly as the baseline and the schedule do
  (`officeProjectPublish`); a digest only when every contact with an address accepted - each write a compare-and-swap on the row's
  `updated_at`. A publish's `publication_ref` is each e-mail's provider `Idempotency-Key` (Send again reaches only those who missed
  it). The answers say `complete` / `replayed` / `omitted` / `outstanding`; a publish's `failed` counts a blank address too, so the
  page's check (`sent` above 0, `failed` 0) holds the publish record and the group notice. The function went first - v10 deployed
  2026-12-16 18:29:50 UTC by SIL through the Supabase connector on Faraz's go, live as the platform's version 10 (its live copy
  stores the en dash and byte-order-mark escapes as the characters themselves, as `east-feed-refresh` v4's does - the same
  behaviour); then the page (12/16, the same go): `triggerPublishNotify` sends `publication_ref` as the body's last key - the hex
  SHA-256 of the last publication record, the label and the office list (`publicationRefOf`; the same for every Send of one
  review; null without Web Crypto, and the function then sends as v9 did) - and its toasts read `complete`, `omitted` (a contact
  without an address), `idempotent` ("Send again reaches only those who did not get it"), `replayed` and `snapshot_updated`
  (false: the next digest repeats the changes). v9 refused the key (400), so a page that sends it needs v10 - a rollback rolls the
  page back first (README section 7).
- **The clock changes (Astra's G3, Faraz's go 12/16 - `daily-reminder` v15, README section 3, "2026-12-16 - the clock
  changes"):** the hourly job runs on UTC hours, so 2:00 Central never comes on the spring-forward day and 1:00 comes twice on the
  fall-back day (v14 sent a 2 AM reminder not at all and a 1 AM one twice). Each tick serves the hours of its Central date after
  the previous tick's, up to its own (`reminderDueHours`, the plain-JS `@reminderClock` block): every reminder hour of every date
  once - the person, his followers and the push alike; a clock-change tick's answer adds `served_hours`, every other tick is
  answered byte for byte as in v14. A tick the job misses is not made up (nothing records what was sent). Deployed 2026-12-16
  19:51:06 UTC by SIL through the Supabase connector on Faraz's go, live as the platform's version 15 (its live copy stores the
  byte-order-mark escape as the character itself, as v4's and v10's do - the same behaviour).
- **The East refresh watch (Astra's G4, Faraz's go 12/16 and his answer "Me, in-app alert" - `edge-functions/README.md`
  section 4, "G4 - the sixth job"):** pg_cron `silvis-east-feed-watch` at 10:45 UTC, SQL alone (no function, no secret), reads
  the newest `east.refresh` audit row of actor `cron` since 10:25 UTC today and, when there is none (`missed`) or it does not read
  `ok` true (`degraded`), writes ONE `east_refresh_alert` row (`data` `{ slot, outcome }`) - at most one a day. The page shows that
  type to the scheduler alone (`helpers.js` `NOTIF_SCHEDULER_TYPES`; the office coordinator, who reads every other row, skips it)
  and its tap opens Setup. Astra's hold of the whole write on any incomplete read is not taken: the refresh already keeps the
  cached vacations and lists on an untrusted read and never deletes a cached week, and a hold on a gap would stop the cache's
  other weeks whenever Davenport skips one (A9 made a gap a note). The page went first (2026.12.16i, PR #65); the job was created
  2026-12-16 at about 20:15 UTC by SIL on Faraz's go - jobid 9, its command section 4's statement byte for byte; rollback
  `select cron.unschedule('silvis-east-feed-watch');`.
- East feed (`east-feed.js`) reads the Davenport project's `schedule_weeks` **read-only** with its public anon key and
  caches into `east_feed`. Fetch failure keeps the cache and warns — never "no East call". Its Davenport `time_off` read is
  guarded the same way (`eastVacationReadGuard`: a failed or suspiciously empty read keeps the cached ranges and resets no
  review - never "no vacations"), and the review resets go through ONE SQL function, `east_vacation_reset_stale` (the 9/23
  client loop while it is missing); since revision aa (applied 2026-10-22 04:50:53Z) it keeps every review of an East person the
  cache holds no range of ending on or after its first day, with one `eastvac.reset.kept` audit row.
  **Published is a week's own Monday (A9, Astra's 12/15 review; Faraz's go 12/16):** `coverageOf` returns the published
  Mondays beside the bounds and the rules read the set (`rdInPublishedCoverage`, `rules.eastPublishedOn`), so a week
  Davenport skips between two published ones reads as unpublished (its forecast, `east-unknown`, the week lists) and keeps
  its forecast rows: the in-app Refresh prunes `week_monday=in.(<the published Mondays>)`, as `east-feed-refresh` v4 does
  (deployed 2026-12-16 16:58:42 UTC by SIL through the Supabase connector on Faraz's go, live as the platform's version 6 -
  `edge-functions/README.md` section 3, "2026-12-16 - the gap weeks"). Its live copy stores one character of the repo's file as
  itself - line 1018's byte-order-mark escape (a Claude session's tool path turns a typed non-ASCII escape into its character;
  the same behaviour; Faraz kept it, 12/16): a connector deploy of any function with such an escape does the same, a CLI deploy
  carries the file as written. Setup > East feed and the refresh name a skipped week (`coverageGaps`, `missingMondays`).
- **The East week lists (Prompt 34, Faraz 11/11; rules doc §8 item 29, build guide §26):** for the weeks Davenport has not
  published, Fierce's weeks come from the Davenport app's two lists of Mondays (`backupMondays` = East primary = Silvis
  backup, `fierceBackup` = East backup = Silvis primary). Both refreshes take them from the Davenport setup row they already
  read (no request added) and cache them in the payload of the `east_feed` rows they write - both legs (`data.eastLists`, beside
  `data.vacations`; Mondays only - no schema change); `deriveFierceWeeks` reads a published week, then the lists, then
  Setup's stated weeks. Guarded like the vacations (`eastListsGuard`): a missing key, a non-list, a list
  that lost an upcoming unpublished week without still holding every week Davenport published with that flag, or an empty
  list beside a published week carrying its flag (a cold cache included) keeps both
  cached lists - never "no Fierce weeks"; only weeks a refresh re-read in the last 84 h vouch. A writer that predates this
  (the function before v3, an old client) rewrites those payloads without the key; the app then says the lists are not in
  the cache - in Setup's issues and on a Generate preview.
- **The cross-app contract (12/6, rank 1 of the cross-app shortlist):** what this app reads of Davenport (five readers:
  east-feed.js, the `east-feed-refresh`, `calendar-sync` and `office-notifications` functions, `scripts/east-forecast.js` -
  which also loads Davenport's code) and what it gives Davenport (the `roster {id, code}` in the blob and `schedule_days`'
  day, primary_id, backup_id and day_cover_ columns, anon-readable) are written out and pinned in test/east-feed.test.js
  [XA], each pin with a mutant. The apps join on the roster CODE; neither frames the other. A change to a read, or to what
  this app gives, updates the contract in the same change: [XA], Davenport's test/cross-app.test.js or the server's
  tools/cross-app-reads.js, and SEC's audit list (its cross-app read line checks the columns live).

## Rules engine + generator contract

- `rules.js` is pure (no DOM/React); `eligibility(ctx, date, role, surgeonId)` is the **single chokepoint** — every
  assignment, repair, trade acceptance and manual edit consults it (manual edits may override with a visible warning).
- No surgeon-specific `if (name === ...)` in code: every rule is data in `call_schedule_data.data.surgeonRules` and
  editable in Setup. Fierce's derived weeks and Khan's East dependency are generic `eastFeed` features; Acton's rest
  preference is the generic soft `restBetweenStretches { minDaysOff, weight }` (10/18 - `short-rest` between call stretches,
  both roles; Setup > Rules > Limits; it acts once Faraz enters it there); Khan's backup target is the generic `monthlyTarget { backup }` (prorated through the ONE reading `rules.backupTargetFor`) and his East-day switch the generic `eastFeed.backupFreeOnEastDays` (a backup on his own East call day carries no shape soft and is left out of his other days' run, rest and back-to-back counts) - Prompt 37, 11/22; both are Setup data - Khan's since 2026-11-30 (backup 10, the switch on; Prompt 41 decision 4, written by SQL the way Setup writes them). Since 11/11 (Faraz, on Prompt 34's preview)
  `buildContext` reads two more generic things about a derived week (`rdDerivedUnitsAndVacations`; data:
  `groupRules.eastFeed.derivedWeeks { keepHolidayUnit, yieldToVacation }`, on unless exactly `false`): a holiday unit with a
  day in the week is the derived surgeon's in that role on all its days ("Give Fierce Memorial Day"), and the lock yields on
  a day of his own vacation - a holiday unit whole ("don't put him on if he has a vacation listed"). Since 11/12 (Faraz:
  "he can be primary at Silvis that week now") the day BEFORE a vacation does not move a derived week: the lock stands
  there and a Generate lists it as a lock violation, with a line in words (`yieldDayBefore`, off unless exactly `true` -
  the 11/11 reading, the day before yielding too); `helpers.planHolidays` reads the same. A day a unit adds stands only while the unit is his
  (`derivedUnitLost`, read live by `rdDerivedOverridden` and the generator's lock seeding): when ALL the unit's days of his
  week are someone else's the added day is not his - it follows that holder, or stays open with reasons when he cannot take
  it; the generator's warnings say what became of each added day. Display only (Faraz 11/12, "show his initials"): `derivedPending`
  names the derived slots the schedule does not hold yet - the calendar's hollow dotted "held" pill, the day summary's line and
  the offer painter's "<name> (held)", signed-in sessions only, once the schedule and the vacations are read; nothing is written and no rule, export or feed reads it (build guide §26.8).
- **Offers are the mechanism (Prompt 14):** `rules.buildContext` reads `offers` (`call_offers`) and `periods` (`call_periods`) and eligibility is offers-first inside a period (exhaustive / preferred per surgeon, rules-only by choice); the seed's dated lists (`explicitAvailable`, `offeredDays`, `availableWeeks`, tagged `surgeonRules.<id>.offerSources`) are **offer sources** the importer turns into `call_offers` rows for a surgeon with a mode in the period; recurring patterns, derived weeks and windows stay rules. **Since 10/18 (rules doc §8):** an *exhaustive* ("only these days") surgeon's dated lists are set aside for the period - his hard `not-offered` governs and the importer retires his month lists and available rows there, so for him they are never a second whitelist path; a *preferred* surgeon's dated lists STAND all period ("List always stands": painting only adds days - an offer lifts a list on its own date and role only) and the importer keeps his rows and months beside his offers (`offeredDays` is offers only). **Painting fix B:** in the generator a preferred painter's soft `outside-offers` is waived while a placement still brings him towards his share for the role and month and stands beyond it (`diagnostics.offers.outsideOffers` lists every off-list day either way). **Claims and trades** (`opts.claim`) skip the exhaustive `not-offered`, and for a surgeon submitted for the day's period (either mode) read the day as if his dated lists did not exist ("taking it counts as painting it"; his recurring whitelist and every other hard rule stand); rules-only / not-started surgeons, and every day outside a period, keep today's rules byte for byte.
- `generator.js`: locks → weekend/day units → primary pass → backup pass → repair → target smoothing, wrapped in
  best-of-N; returns `{ schedule, diagnostics }` and **never silently leaves a slot empty** — open slots carry reasons.
- `test/generator-regression.js` re-states every hard rule independently and runs 50 seeds × 4 ranges (Oct with the
  imports, Nov–Dec, Jan–Mar, the milestone 11/2 → 1/3 on the even seeds) plus the fill-open-only October backfill runs
  and the fixture runs, all from `docs/silvis-seed.json` and `test/fixtures/`; CI runs it before the build. Since 10/18 it
  also restates the soft rest rule (`restBetweenStretches`) against the preview's `short-rest` entries on every seed × range
  run and on the rule-on half of its rule-on / rule-off comparison (the rule-off runs must carry no `short-rest` entry). When a rule changes, update `docs/SILVIS-CALL-RULES.md`, the seed, and the test in the same PR.

## Session ground rules (non-negotiable)

- ONE task at a time; stop and wait for go-ahead between tasks. For **report-first** tasks (RLS, destructive paths,
  anything that touches published schedule rows), report findings and WAIT for approval before editing.
- Show every edit and every command before running it. No auto-accept.
- Verify by OBSERVING behavior (a passing test, a real row in Supabase, a green CI run, a byte-diff) — never by
  assuming success. Silent failures are this codebase family's signature bug class.
- Tests that fake a CLI (supabase) must inject it explicitly (SUPABASE_BIN / an absolute POSIX path), prove it resolves
  first, and never use a workdir holding the real project ref - a fake that did not resolve set live secrets on 10/3.
- Current milestone: **a published schedule through 2027-04-04** — **Jan 4 – Apr 4 2027 published 2026-11-30** from
  Faraz's expected calendar (Prompt 41; `docs/PUBLISH-2026-11-30.md`: 91 days, five primaries left open for the board, the
  period marked published) and **re-published 2026-12-07** with Dr. Fierce's 41 slots of 2027 released and refilled by the
  rules (he takes no call from 2027-01-01 - roster `s5` "Call until" 2026-12-31; `docs/PUBLISH-2026-12-07.md`: Generate
  fill-open-only, 37 filled, 9 open on the board after Tue 2/2 was opened on Faraz's word), after **the 9/23 publish** from the committed preview
  (`docs/PUBLISH-2026-09-23.md`: 2026-10-07 → 2027-01-03 over the import locks (to 11/29); east-derived primary locks run
  12/7–12/13 and manual backup locks reach 12/18 — Generate never touches any lock). Generate's default range
  and its 3 / 6 / 9 / 12-month presets start at the first open slot on or after today (Prompt 12 AB); locks are never
  touched.
  Don't gold-plate exports or edge functions until the surgeons are on the live app.
- Pending inputs: Sarkar's home email, Philip's monthly cap, and the yearly holiday plan's defaults to confirm (§8 item 24:
  Khan off Christmas in both roles, the 2026 minor holders from the office, the tie-2 reading, accepted plan units kept as
  locks) — see `docs/SILVIS-CALL-RULES.md §8`. (Answered, not
  pending: Thu 10/15 primary — the 9/23 publish left it OPEN; Burchett took it with Khan as backup, set by the scheduler
  9/25 15:24 CDT, primary locked (the seed's `openQuestions` 1 is struck since 9/26; the seed row stays the import
  record); and Khan as backup on ordinary Tue/Thu — backup is open to everyone since 9/22.) Treat the open ones as
  unknowns, not assumptions to bake in. Every default taken for an unanswered question is data in
  `call_schedule_data.data.groupRules` / `surgeonRules` (listed in `docs/SILVIS-CALL-RULES.md` §8 and the seed's
  `openQuestions`; the 9/21 orientation that first listed them is history, `docs/HISTORY.md`), never a code branch.
  Faraz's own Prompt 31 Part A steps, in order: the database apply (done - applied 2026-10-19 22:53:18Z, recorded in
  `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"), then the `east-feed-refresh` deploy, its dryRun, the cron job (done -
  2026-10-20: v1 deployed 01:42:59 UTC, the dryRun 200 `"ok":true`, `silvis-east-feed-daily` active; recorded in
  `edge-functions/README.md` §3), and the first scheduled run's read-back (done - 2026-10-20 10:30 UTC: one `east.refresh` audit
  row from `cron`, `ok` true; README §3 step 6). Readings taken, to confirm: §8 items 25-27 (no-primary days, East
  vacations' open questions, the rest rule) and item 29 (Prompt 34: a Monday on both lists, the general reading of the
  Memorial Day call; the day before a vacation was answered 11/12 - it stays his - which leaves a holiday unit ending the
  day before one). Prompt 34's server step: `east-feed-refresh` v3 deployed 2026-11-30 18:43:25 UTC (by Claude Code on
  Faraz's go - the steps of `deploy-east-lists.sh` run by hand), its dry-run proof 200 `ok` true, and a first refresh at 18:44
  UTC cached both lists (recorded in `edge-functions/README.md` §3, "2026-11-11 - the East week lists"); v3's first scheduled
  run is the one of 12/1 10:30 UTC, to read then.
  Prompt 35 (APP shifts and APP vacations, 11/17): revision ac applied 2026-11-18 03:04:10Z (Faraz's `apply-app-shifts.sh`; recorded in
  `docs/SCHEMA-REVIEW.md` "2026-11-17 - APP shifts and APP vacations"); APP shifts and vacations work from the build that ships Prompt
  35's client (pushed on Faraz's go - an earlier build's APP Save is refused, nothing written); readings to confirm: §8 item 30.
  Prompt 36 (the period, Faraz 11/22): the next period is Jan 2027 - Apr 2027 (1/4 - Sun 4/4) and April 5 onward gets its own period
  later; the seed and the docs carry it. The one guarded SQL statement that cuts the live `call_periods` row back: applied as written
  2026-11-30 18:42:20Z (by Claude Code on Faraz's go - Prompt 41; `docs/SCHEMA-REVIEW.md` "2026-11-22 - data change"), and the
  period was marked published the same day (18:53:34Z); readings to confirm: §8 item 31.
  Prompt 37 (Khan's monthly backup target and the East-day switch, Faraz 11/22): the engine reads `monthlyTarget { backup }` and
  `eastFeed.backupFreeOnEastDays`; Faraz's entries are in Setup since 2026-11-30 18:46:52Z (backup target 10, the switch on - Prompt
  41 decision 4, written the way Setup writes them, with its audit row). The seed carries both since the 11/30 record change (its
  2026-11-30 revision entry), so a seed apply keeps them; the regression restates them on every seed run (checkRun's `SEED_BT` /
  `SEED_EAST_FREE`), and the offers fixtures, built before them, set them aside; readings to confirm: §8 item 32.
  Prompt 38 (the Activity log crash, Faraz 11/27): the client fix shipped first and ended the crash (2026.11.28a); `daily-reminder`
  v12 was deployed after it (2026-11-28 15:41:28 UTC, Faraz's `deploy-close-summary.sh`; recorded in `edge-functions/README.md` §3,
  "2026-11-27 - the close summary as text"). Faraz's own step, its offers dry-run proof (the two statements of that section): done -
  2026-11-28 22:48 UTC, run by Cowork on his authorization: 200, `periods` 0, nothing sent (README §3, its observed paragraph).
  The office body (11/28, the follow-up Prompt 38's reviews named): `office-notifications` v8 reads its body failing closed like
  daily-reminder's - deployed 2026-11-28 17:54:16 UTC (Faraz's `deploy-office-body.sh`, after the weekly job's body read back as
  `{"mode":"digest"}`; recorded in `edge-functions/README.md` §3, "2026-11-28 - the body fails closed"). Faraz's own step, its
  pg_net proof (the statements of that section): done - 2026-11-28 22:34 UTC, run by Cowork on his authorization: the proof body 400
  with the expected error, the plain dry run 200, nothing sent (README §3, its observed paragraph).
  Prompt 41 (the Jan 4 - Apr 4 expected calendar, Faraz 11/29): later edits stick - Generate fills open slots only by default,
  replacing a held day takes REPLACE typed, a stale preview or day editor is refused (build guide, "Prompt 41 (11/30) - later
  edits stick"); live as 2026.11.30a. The calendar was published 2026-11-30 by Claude Code on Faraz's go (`docs/PUBLISH-2026-11-30.md`:
  the period cut, v3, the forecast and Khan's Setup entries first; the publish dialog's baseline set at 20:00:21Z, so its list is
  this publish's 177 changes). Faraz's own step: the dialog's Send (Settings > Office notifications > Publish and notify office -
  the office notice, the group's e-mail and the open-shifts note for the five open primaries).
  Prompt 43 (the day cover, Faraz 12/3): shipped 12/4 - the client on main `4dc864d` (pushed on Faraz's go, live as 2026.12.04a) and
  revision ad (`sql/migrations/2026-12-03-day-cover.sql` - three nullable columns on `schedule_days`, three checks, one trigger, two
  functions re-created) applied 2026-12-04 14:34:24Z - by hand by Claude Code on Faraz's instruction in chat that day ("you can do the
  apply"): Claude Code ran his `apply-day-cover.sh` with `--dry-run` only and then ran the script's steps 3-6 by hand, so the script's
  APPLY question was not used - it was never reached and the script was not changed; his instruction in chat stood in for it (recorded
  in `docs/SCHEMA-REVIEW.md` "2026-12-03 - the day cover (revision ad)"). That go covered that one apply: every other live apply
  stays Faraz's to run through its apply script. The scheduler sets covers in the day editor; the first cover saved is the proof of
  the write path (no read proves it). The first was saved 2026-12-04 23:35:51Z (Thu 12/10, 7a-5p - in the day editor, on Faraz's go
  in chat): the write path works. A second ship follows (the calendar file and the subscribed calendars, the morning reminder, the
  weekly office digest - until then they read a covered day as the primary's whole day; the calendar file reads it since 2026.12.04c,
  the other three since 2026-12-05).
  Readings to confirm: §8 item 33.
  Prompt 44 (the day cover swap and the cover's pay, Faraz 12/4): a day cover may be the day's backup - the two trade places for the
  day part - and is paid the whole stipend only; the day's call-ins are the primary's again (rules doc §1 "Day cover" and "Call
  pay", build guide §29). Shipped the evening of 12/4 on Faraz's go in chat ("Go ahead", 19:14 CST - his answer to the plan that
  listed the apply, the push, the swaps and the record), in that order: revision ae (`sql/migrations/2026-12-04-day-cover-swap.sql` -
  the backup check dropped, the guard re-created without `DAY_COVER_BACKUP`, the pay guard back to the 9/27 body) applied
  2026-12-05 01:15:58Z by Claude Code through the Supabase connector (recorded in `docs/SCHEMA-REVIEW.md` "2026-12-04 - the day
  cover swap (revision ae)"), then the client on main `59d2291` (live as 2026.12.04b), then the week's two swaps (Mon 12/7, Tue 12/8),
  entered by Claude Code in the day editor - before `min_version` was raised, out of the documented order: Claude Code's raise was
  refused by its session's permission check. That go covered those steps only - not a standing exception: every other live apply
  stays Faraz's. `min_version` was raised to 2026.12.04b on 2026-12-05 19:25 UTC (from 2026.09.25c - in a separate session, from a
  prompt Claude Code wrote at Faraz's ask ("Send me the prompt for Claude code to do this sql"), which he sent there;
  `docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap (revision ae)", its observed paragraph on the minimum version). His own
  step left: reload the app on his other devices - until each is reloaded no page of his on an older build may write 12/7 or 12/8 (an
  older build reads a swap day as uncovered, and its writes of that day outside the day editor remove the cover; the banner does not
  stop a write). Readings to confirm: §8 item 34.
  Prompt 43's second ship (the day cover in the calendars, the reminder and the digest; Faraz's go 12/4): built 12/4 on branch
  `p43-ship2` (pushed 12/4 evening, CI green) and built again that evening on top of Prompt 44, with the swap, on branch
  `p43-ship2-swap` (Faraz's go); on main since 2026-12-05 04:51:29Z (`74f92d7`, Faraz's go; the build `9e0751d`, live as
  2026.12.04c), the three functions deployed 2026-12-05 15:21 UTC (Faraz's `deploy-day-cover-functions-r2.sh`). The app's calendar file (`helpers.js` `buildICSEvents`) reads the cover through
  `helpers.dayCoverOf`, and three functions through one shared plain-JS block, `@dayCover`, pinned to it: `calendar-sync` v9 (the cover's own
  "Silvis Day cover 7a-5p" events, the group title's D part, a "Day cover: ..." line in each description), `daily-reminder` v13 (the
  cover is reminded like a holder - his own hour, his own switches, his followers - and every reminder of a covered day says who has
  which hours) and `office-notifications` v9 (the digest's Day cover lines; the baseline keeps the cover and stays version 2). A
  schedule without a cover is read, written and worded as before. On a swap day (Prompt 44 - the cover is also the backup) the
  calendars' Backup line says who backs up the day part, the cover is reminded once for both parts, and the digest's Day cover line
  names the swap. Revision ae is applied and the week's two swaps (12/7, 12/8) stand: the subscribed calendars, the reminder and the digest read them
  as swaps since the three functions' deploy (2026-12-05), the app's calendar file since 2026.12.04c. The three name the cover columns in their reads, so they go out only after
  the database part (done) and come back out before it ever would. Faraz ran
  `deploy-day-cover-functions-r2.sh` on 2026-12-05 (DEPLOYED AND VERIFIED, 15:21 UTC; the 12/4 kit without `-r2` is superseded); its
  two dry-run proofs ran the same day, 19:25-19:26 UTC, in a separate session, from a prompt Claude Code wrote at his ask, which he
  sent there: both 200, the digest's with a Day cover line - only v9 writes one (`edge-functions/README.md` §3, "2026-12-04 - the day
  cover in the calendars, the reminder and the digest"; build guide §28.7). To observe: the first reminder of a covered day (Sun 12/6
  evening) and the first live weekly digest on v9 (Mon 12/7 11:00 UTC). Readings to confirm: §8 item 35.
