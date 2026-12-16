# Silvis Surgical Care Call Schedule — Build Guide for Claude Code

*Read this first, then `SILVIS-CALL-RULES.md` (the rules), then `silvis-seed.json` (the data). The prompt
sequence that built the app and the other working papers are history (`HISTORY.md` indexes them; the files live in the private folder); `CLAUDE.md` is the file that goes
in the new repo's root so Claude Code reads it automatically.*

---

## 0. What we are building, in one paragraph

A React PWA (no bundler — single `index-source.html` JSX block transpiled by `build.js`, plus plain-JS modules)
that generates and publishes the daily **primary + backup** trauma/acute-care call schedule for the six-surgeon
Silvis Surgical Care group at MercyOne Genesis Medical Center – Silvis. It is a **sibling of the Davenport app**
(`github.com/fkhan628/Call-Schedule-App`, live at `fkhan628.github.io/Call-Schedule-App`): same stack, same
build/CI pipeline, same data-safety architecture, same Supabase-REST client, same auth, same exports — but a
**different shift model** (one 24-hour day at a time instead of a weekly service-week rotation), a **different
fairness model** (per-surgeon targets and caps instead of equal shares), and a **rules engine** that expresses each
surgeon's individual availability pattern. Faraz Khan (FAK) is the scheduler, admin and sole developer; he is
also one of the six surgeons and is on the Davenport rotation too, so the app reads the Davenport schedule as
a feed.

## 1. Decisions already made (do not re-open)

| Decision | Value |
|---|---|
| Backend | **New, separate Supabase project from day one**: `https://bzhsroegtagqhutbnsrp.supabase.co` (ref `bzhsroegtagqhutbnsrp`). Anon (publishable) key to be pasted into `config.js` by Faraz. The service-role key never enters the repo or client. |
| Hosting | New public GitHub repo (suggested name `Silvis-Call-Schedule`) under `fkhan628`, GitHub Pages from `main`, same `build.yml` CI as Davenport (bump version → transpile → commit `index.html` back with `[skip ci]`). |
| Features | **Keep from Davenport:** generator + calendar views + locks; vacations + holidays; shift trades; stats (shift counts + fairness, running yearly tally); exports (.ics, shareable read-only HTML, printable, the ER-panel author's panel); auth + roles; **office notifications; calendar sync; refresh / client-version check; data management (backup, restore, export, import, snapshots); every safety feature; audit log; in-app notifications + email.** **Drop:** APP roster/shifts/vacations (-> 10/1: APP call days, §21; -> 11/17: Silvis's own APP shifts with hours and APP vacations, §27); Fierce's separate backup weeks; no-call days; the vacation approval workflow + deadline reminders; half-day / weighted shift accounting (⟶ 10/11, Prompt 32: Silvis's own weighted load - a backup day counts 0.5 beside the whole-day counts, §23); anything to do with compensation (no $ display, no stipend math); the Davenport holiday A/B convention. OneSignal push is not requested (optional later). |
| Shift model | Daily 24-h primary + backup, 07:00→07:00 (confirmed). Weekend handled as a unit (block / split / daily). Holidays are units (same six as Davenport) with one primary + one backup sticking through the unit. **One 24-h day = one shift** — no partial shifts ~~or weighted shifts~~ (⟶ 10/11, Prompt 32: the counts stay whole days; a weighted load - primary 1, backup 0.5 - sits beside them, §23). |
| Fairness | An **equal share per role** — of the open primary slots and, separately, of the open backup slots — for every pool member, with per-surgeon caps and explicit targets on top (rules §6; Prompt 12 J, 9/22, §15). ⟶ 10/11 (Prompt 32): the backup share is weighted across the roles and the group's soft 7 bounds the primary share (§23). |
| Reuse | Clone the Davenport repo as the starting point; copy the shell and data layer; rewrite the generator. |
| Roster | Six surgeons: Khan, Burchett, Acton, Philip, Fierce, Sarkar. **No Atwell** (his 9/28–10/4 week is imported as `externalCover`). |
| **Contact data** | **None in the repo, the seed, the docs, the schema, `config.js`, or any anon-readable table.** It lives only in the private `silvis-contacts.md` (OneDrive, gitignored) and, once users exist, in `user_profiles` (via Supabase Auth) and `office_contacts` (entered in Setup) — both authenticated-read only. See §3.1. |
| **First milestone** | **A published schedule through 2026-12-31.** Generation range 2026-11-02 → 2027-01-03 (covers the New Year's weekend) on top of the locked Sep 14–Nov 1 import. After this round, Generate offers **3 / 6 / 9 / 12-month presets** from the last published day ⟶ **9/22 late (Prompt 12 AB): from the first open slot on or after today** (locks are never touched; on the 9/22 rows that is 10/07, the first open October backup — §6, §15). Everything in phases 0–6 serves the milestone; exports, edge functions and hardening follow. |

## 2. Repo layout and the reuse map

Start by cloning `fkhan628/Call-Schedule-App` into the new repo directory, then apply this map.

```
Silvis-Call-Schedule/
├── index-source.html      ADAPT   — the app (one <script type="text/babel"> block). Keep the shell; retarget every shift-model-specific piece.
├── config.js              ADAPT   — Supabase URL/key, DB client, safeguards, auth, constants. Replace roster/shift constants; keep the client & auth verbatim.
├── generator.js           REWRITE — new daily constraint model (§6).
├── rules.js               NEW     — pure availability/eligibility engine (§5). No DOM, no React, fully unit-testable.
├── east-feed.js           NEW     — Davenport read-only feed (§7). Pure fetch + parse.
├── helpers.js             ADAPT   — keep date utils, ICS, download, printable; retarget ICS/label builders to day+role.
├── app-styles.js          COPY    — palette/theme; rebrand colors if desired.
├── build.js               COPY    — byte-for-byte (mojibake gate, babel gates). Do not weaken any gate.
├── bump-version.js        COPY
├── package.json           COPY    — rename to silvis-call-schedule-build.
├── .github/workflows/     COPY    — build.yml + ci-owned-files-gate.yml; add `node test/generator-regression.js` and `node test/rules.test.js` before the build step.
├── manifest.json, icons   ADAPT   — "Silvis Call", new icon (a different color than Davenport so users can tell the two PWAs apart on a phone).
├── test/
│   ├── rules.test.js            NEW — recurring-pattern + eligibility unit tests (Node, no deps).
│   └── generator-regression.js  REWRITE — independent re-statement of every hard rule in SILVIS-CALL-RULES.md.
├── sql/schema.sql         NEW     — full schema + RLS for the Silvis Supabase project (§4).
├── docs/                  NEW     — SILVIS-CALL-RULES.md, silvis-seed.json, this guide.
├── CLAUDE.md              NEW     — from the provided file.
└── index.html             CI-OWNED — never hand-edit (build output).
```

**Drop entirely:** APP shifts (`app_shifts_data`, `INIT_APPS`, MonthPainterSheet APP modes, APP badges, APP day-off, APP
vacations - Silvis's own typed APP shifts and APP vacations, §27, share none of it), `backupMondaySet`/`fierceBackupSet` and every "Fierce Primary / Fierce Backup week" concept (replaced by the
daily backup role and the derived Fierce weeks), **no-call days** (`kind === "nocall"` branches, the separate
`vacationsOnly` map), the **vacation request/approval workflow** (`vacation_requests`, pending/approved/denied states,
`VACATION_DEADLINE_WEEKS_BEFORE`, the vacation-deadline reminder), `MIN_AVAILABLE_SURGEONS` request gating, the AI
file-scanner remnants, OneSignal SDK tags and `OneSignalSDKWorker.js`, all weighting/billing schemes (SW×6 / 7-1-3 / etc.),
`SHIFT_LABELS/SHIFT_TIMES/NIGHT_KEYS/ALL_SHIFT_KEYS`, and the holiday surgeon-A/surgeon-B convention. (⟶ 10/13, Prompt 31
Part B: the Davenport `NIGHT_KEYS` line is back in one place only, `call-totals.js` - part of the Davenport call-totals
counter ported verbatim for the East-code surgeon's call-totals card, which counts Davenport's billing units - 12 hours of call each, by shift - as a display;
the Silvis shift model stays as above - §24.)

**Carry over intact (retargeted to day + role):** the office-notifications flow (`office_contacts`, the digest/change
emails), calendar sync (per-surgeon ICS subscription feed via the `calendar-sync` edge function), the refresh mechanism
(`client_versions` min-version check + reload, `reloadTrigger` second pass), Settings → Data management (JSON backup /
restore, export, import, snapshots list + restore, factory reset behind the wipe guards), and every safety feature in §4.4.

**Keep verbatim (config.js):** `dbHeaders`, `dbAuthHeaders()`, `jwtIsFresh()`, `dbReadHeaders()`, the minimal
`supabase` wrapper, `db.*`, `payloadLooksWiped` (retarget its fields), `snapshots.capture/restore`, `auth`, `dbAuth`,
`biometric`. Change every localStorage key prefix from `dsg-` to `silvis-` so both PWAs can live in one browser.

## 3. Identity model

Roster entries are `{ id, name, code, fullName, active, roles }` (+ optional call dates `activeFrom` / `activeTo`,
`'YYYY-MM-DD'` - 12/7 gap 4, rules doc §2) — **no `email` field**. `id` = `s1`…`s6`; `name` is
the **last name** (what people read on the calendar); `code` is a 3-letter chip for narrow cells. **The schedule stores
ids.** Davenport's ids are a different namespace (FAK is `s6` there, `s1` here) — the East feed maps by code (`FAK`).

| id | name | code | pool |
|---|---|---|---|
| s1 | Khan | FAK | ⟶ 9/30 (Prompt 23): **weekdays preferred** (`primaryContribution: "weekdays"`; was weekend primary, 9/22), a **standalone Friday** allowed and **never a lone Sat/Sun** as primary (`standaloneFriday`, `noLoneWeekendDay`), **at most 2 weekends a month across DSG and Silvis** (soft `weekendCap`), Tue/Thu primary hard only **within 56 days** (`hardNeverWeekdaysNoticeDays`); Mon/Wed auto-offered when East is clear (= eligible with a soft +1, `auto-offer-weekday` / `weights.noTargetWeekday` — audit RG-3, 9/23); backup any day since 9/22; East blocks primary only |
| s2 | Burchett | MAB | yes |
| s3 | Acton | BDA | yes |
| s4 | Philip | AFP | yes |
| s5 | Fierce | NF | derived weeks (locks) + weekday pattern outside them; cap 14/month |
| s6 | Sarkar | SRK | monthly windows only (Mon–Thu since Faraz 10/29 - no Friday call; Mon–Fri 9/22 evening); soft target 3 primary days per window week (2 until 10/29), no alternate-days preference and no any-role limit since 10/29 (on call Mon–Thu of a window week); never a Fri–Sun block; backup inside her windows allowed, not targeted |

### 3.1 Contact data policy (Faraz 9/21 — established by the Prompt 0A redaction)

- **Never in a tracked file**: not in `docs/`, `sql/`, `config.js`, tests, fixtures or commit messages. The repo is public.
- **Never in an anon-readable table**: `call_schedule_data` (the roster/config blob), `schedule_days`, `time_off`,
  `availability`, `east_feed`, `east_overrides` (its operational note included), `east_forecast` and `client_versions` — the
  eight tables listed under §4.3 — are readable with the public anon key, so anything in them is as public
  as the repo. The roster in the blob carries names and codes only.
- **Where it lives**: the private `silvis-contacts.md` in the OneDrive folder (listed in `.gitignore`), which Faraz uses
  to invite users; `user_profiles.email` (populated by Supabase Auth at signup, authenticated-read only); and
  `office_contacts` (entered by hand in Setup, authenticated-read only). Server-side email sending reads
  `user_profiles` / `office_contacts` with the service-role key inside edge functions.
- **Onboarding flow**: Faraz invites each surgeon from the Supabase dashboard (Auth → Users → Invite) using the private
  file; the surgeon sets a password through the emailed link; the app creates their `user_profiles` row as `viewer`;
  Faraz assigns `person_id` + role in Setup → Users. No email ever passes through the client except the one the user
  types at login.
- **Notes are public too**: `note` columns in anon-readable tables and every string in the blob carry **no reasons at
  all — not even a category token** (Faraz 9/22 late: "one standard for the blob: no reasons, only the rule"); a table
  note is operational status at most ("unavailable (stated 9/22)", "vacation (seed)", "Khan covers 11/25, 2026 only").
  Reasons live in `docs/SILVIS-CALL-RULES.md`. The importer enforces this for the blob (next bullet); table notes are
  checked at entry.
- **Rule notes are dropped by the importer, never classified (Prompt 12 F, then AA on 9/22 late)**: the seed keeps
  its prose, the blob never gets it in any form. `importer.js` (`impScrubRuleNotes`) removes every note-like key in
  `surgeonRules`, `groupRules` and `holidays` — `note`, `notes[]`, any `*Note`, `*Notes` or `*Reason`, at any depth,
  arrays included — before `call_schedule_data` is assembled; the blob's `timeOff` entries carry dates only. There is
  no keyword table, no category token and no `NOTE_UNCLASSIFIED` refusal any more (item F's `outreach` / `family` /
  `personal` / `OR day` / `preference` tokens were themselves reasons; `s1.hardNeverWeekdaysReason` left the seed with
  them — its wording sits in `s1.hardNeverWeekdaysNote` and in the rules doc §3). A denylist gate then scans every
  string in the assembled blob (family/families, wife, husband, kid(s), child(ren), daughter, son, parents, in-laws,
  school, medical, maternity, hosts/hosting, illness, funeral as whole words) and refuses on any hit
  (`NOTE_DENYLIST: <path> ("<word>")`), no string exempt; the order is pinned — the scrub runs first, so a note-like
  key can never trip the gate, and a reason smuggled under a non-note key is caught only when it uses a listed word
  (the denylist is a word list, not a classifier). `node scripts/import-seed.js --dry-run` prints the inventory
  (`<path> -> drop`, one line per note-like key) so the scrub is visible before anything is written; refusal messages
  name paths, never the note text. Nothing in the app parses notes, so the scrub changes no rule. `time_off` public
  notes (`public: true`, item S) are not blob keys: they are written as stated when they pass the same denylist and
  name no roster surname, and the tests assert that none of the seed's carries a reason word. The standard covers
  non-note keys too (AA review): a stated wish under a plain prose key belongs in a `*Note` key, not the blob —
  `s5.statedPreferenceNotARule` became `statedPreferenceNotARuleNote` and the Burchett sentence of `groupRules.holidayPolicy`
  moved to `groupRules.holidayPolicyNote` (both dropped; a test walks every string of the blob). One prose field remains by
  design pending Faraz's ruling: Fierce's `weekdayPattern.<day>.where` ("Clinton all day", "East (Davenport)"…), which Setup →
  Rules shows as the *Where* column and no engine code reads — if a location counts as a reason it becomes `whereNote` and
  the column is retired (rules doc §3 Fierce). Two entry paths in the app still bypass the gate (follow-ups): Setup's
  "Edit as JSON" editors, and the pattern-row note input in Setup → Rules (`PatternListEditor`, placeholder "operational
  note (public)", used by recurringAvailable / recurringUnavailable / recurringAvoid / clinic days) — a note typed there
  autosaves into `call_schedule_data` verbatim, unchecked, and the next seed import silently drops it; gate it with
  `SU_NOTE_DENYLIST` or remove the field. Until then the importer is the only enforcement of the standard.

There is deliberately **no Atwell entry**. A `DayAssignment` may carry `externalCover: "Atwell"` (primary `null`) for
the imported 9/28–10/4 week; the UI renders the label instead of OPEN and tallies ignore it.

`user_profiles.person_id` links an auth user to a roster id; roles are `admin`, `scheduler` (the two count as the scheduler -
`silvis_is_sched()`, the client's `isScheduler`; only the admin edits accounts in Setup > Users), `surgeon`, `viewer`
(read-only - the office viewer, a follower - unless the admin marks it APP: an APP writes its own shifts and vacations, §21 /
§27; administration (rules doc §2) has no account) and, since Prompt 16 A7 (2026-09-24), `coordinator`:
an office account with **no roster link** (a check constraint refuses one) that enters and edits any surgeon's
upcoming vacations, may write dated availability rows for them (DB policy only; no UI yet) and relays their offered
dates into the painter (`save_offers` / `set_offer_mode` with `p_person` - a roster id only, OS004 / OM007 otherwise;
`entered_by` = its profile id, `source 'office-relay'`), enters a vacation for any APP and changes or removes one that has
not started (since Prompt 35, §27; it never sets or clears an APP shift), and reads
its own Activity log entries — with no scheduler power anywhere else. To every guard that asks `silvis_is_sched()` a
coordinator is a non-scheduler (offer freeze, OF004, the time_off on-call trigger, the trade guards). `send-notification`
refuses the role like a viewer. Client: `isCoordinator` sees the viewer's views plus Time off with a person picker, the APP
vacations card's form (an APP picker and Add vacation; Edit / Remove before one starts - every signed-in role reads the
card, a surgeon, a viewer or a follower once there is one; §27) and the "Offers - enter for a surgeon" card; no Setup, no
Generate, the day tap opens the read-only summary, APP lines included (§8, day-click summary; its APP lines §27.3).

## 4. Data model (Supabase)

### 4.1 In-memory schedule shape

```js
// schedule: { "YYYY-MM-DD": DayAssignment }
// DayAssignment: { primary: id|null, backup: id|null,
//                  primaryLocked: bool, backupLocked: bool,
//                  source: "import"|"generated"|"manual"|"east-derived"|"trade",
//                  externalCover: string|null,   // e.g. "Atwell" — covered by someone outside the roster; not OPEN, not tallied
//                  note: string|null }
// + only on a day that has a DAY COVER (Prompt 43, 12/3 - section 28):
//                  dayCover: id, dayCoverStart: "HH:MM", dayCoverEnd: "HH:MM"
```
Everything keyed by ISO date. Weeks are a *view* (Mon–Sun rows), never the storage key. A day without a day cover carries
none of the three cover keys (read a cover only through `helpers.dayCoverOf`).

### 4.2 Tables

Paste `sql/schema.sql` into the Supabase SQL editor once. Summary:

| Table | Purpose | Mirrors Davenport |
|---|---|---|
| `call_schedule_data` (`id text pk = 'main'`, `data jsonb`, `updated_at`, `updated_by`) | Roster (names/codes only — **no contact data**) + `surgeonRules` + `groupRules` + holidays + settings blob. Anon-readable. | yes (same name) |
| `schedule_days` (`day date pk`, `primary_id`, `backup_id`, `primary_locked`, `backup_locked`, `source`, `external_cover`, `note`, `version int`, `updated_by`, `updated_at`) | One row per day. Publish = upsert changed days with compare-and-swap on `version`. Revision ad (Prompt 43, 12/3 - report-first, applied 2026-12-04 14:34:24Z; section 28) adds three nullable columns, `day_cover_id` / `day_cover_start` / `day_cover_end`: the day cover. | replaces `schedule_weeks` |
| `time_off` (`id uuid`, `person_id`, `start_date`, `end_date`, `note`, `created_by`, `created_at`) | **Vacations only** (no `kind` column — there are no no-call days). Self-entered by surgeons, no approval; a DB trigger refuses a range that overlaps a published day where that surgeon is primary or backup (see schema). Generator source. | adapted |
| `availability` (`id uuid`, `person_id`, `kind: available\|unavailable\|avoid\|prefer\|backup_only\|no_backup`, `role: any\|primary\|backup`, `start_date`, `end_date`, `note`, `source`, `created_by`, `created_at`) | Dated availability statements (Sarkar windows, Burchett December list, Philip weeks, Acton October days…). Recurring patterns live in the config blob, not here. | new |
| `east_feed` (`week_monday date pk`, `data jsonb`, `fetched_at`; since 11/11 the payload also carries `data.eastLists`, the two East week lists - §26) + `east_overrides` (`day date pk`, `person_id`, `busy bool`, `note`) + `east_forecast` (`week_monday date pk`, `data jsonb`, `generated_at`) | Cached *published* Davenport weeks, manual corrections, and the separate East forecast (§7) | new |
| `east_vacation_reviews` (`id uuid pk`, `person_id`, `"start" date`, `"end" date`, `decision: away\|home`, `decided_at`, `decided_by`; `unique (person_id, "start", "end")`) | The **away / home** decision per mirrored Davenport vacation range (§18). The ranges themselves stay in the `east_feed` payload `data.vacations`, and no `time_off` row is ever written for them. **Authenticated-read only — not in the anon list.** Applied live 2026-09-23 04:37 (orchestrator, linked CLI) from `sql/migrations/2026-09-23-east-vacation-reviews.sql` (schema revision d); the observed strings are in `docs/SCHEMA-REVIEW.md`. | new |
| `shift_trade_requests` (`from_id`, `to_id`, `day`, `role`, `return_day`, `return_role`, `status`, …) | trades by day+role instead of week+shift | adapted |
| `notifications`, `notification_preferences`, `audit_log`, `call_schedule_snapshots`, `client_versions`, `office_contacts`, `user_profiles` | same roles as Davenport (`office_contacts` drives office notifications; `client_versions` drives refresh; `call_schedule_snapshots` drives data management) | yes |
| `call_pay_settings` (`id text pk = 'main'`, four `numeric(10,2)` rates - null until the scheduler enters them, no default, `activation_unit`, `weekend_days`, three flags, `stipend_off_ids` (the roster ids NOT paid by the call stipend, default `[]`), `updated_by`, `updated_at`) + `call_pay_logs` (`id uuid`, `day`, `person_id`, `hours` quarter hours 0-24, `note`, `created_by`, `created_at`, `updated_at`) | Primary call pay (Faraz 9/27; `sql/migrations/2026-09-27-call-pay.sql`, report-first, applied 2026-09-28): the rates + pay-model flags and one row per call-in of the primary. **Authenticated only** (the scheduler; the office coordinator read-only; linked surgeons paid by the call stipend - `silvis_pay_enabled`; anon privileges revoked) - the figures never reach the repo, the seed, the blob or an anon-readable table. | new |
| `app_call_days` (`day date pk` - one APP per day, `profile_id` -> `user_profiles` on delete cascade, `source` app / scheduler, `created_by`, `created_at`) + `user_profiles.is_app` (Prompt 29, 10/1 - report-first, applied 2026-10-02; §21) | The days an APP account is on call (an APP = a viewer the admin marks APP). **Authenticated-read only** (every signed-in role; never anon - privileges revoked); written only through the definer function `save_app_days()`, which also writes the audit row; display names through `app_call_names()`. Not in the blob, the snapshots, the exports or any anon-readable table. | new (Davenport's APP shifts are a different, dropped feature) |
| `app_call_days` typed (revision ac - `shift_type` with the key `day, shift_type, profile_id`) + `app_time_off` (`id uuid pk`, `profile_id` -> `user_profiles` on delete cascade, `start_date` / `end_date` (at most 365 days apart), `source` app / scheduler / office, `created_by`, `created_at`) (Prompt 35, 11/17 - report-first, applied 2026-11-18 03:04 UTC; §27) | The APP shifts (a shift type on a day; its type's perDay APPs may hold it) and the APP vacations. **Authenticated-read only** (every signed-in role; never anon - privileges revoked; never `time_off`); written only through the definer functions `save_app_days()` and `save_app_vacations()`, which write the audit rows; the shift types are Setup data in the blob (`groupRules.appShiftTypes`), read by the database through `silvis_app_shift_types()`. Not in the snapshots, the exports or any anon-readable table. | new |

Holiday units and their primary/backup assignments live in the config blob (`call_schedule_data.data.holidays`), like
Davenport's `holidayAssignments`, keyed by year.

### 4.3 RLS posture (report-first before any change to a live DB)

- **Anon-readable:** `schedule_days`, `call_schedule_data`, `time_off`, `availability`, `east_feed`, `east_overrides` (day, roster id, busy flag, an operational note), `east_forecast` (week flags + busy probabilities) and `client_versions` (anon reads the `main` row only) — required for the shareable page and the `calendar-sync` function (which sends no auth header). **Therefore nothing sensitive may live in them** — no contact data, no personal notes (§3.1).
- **Authenticated write, role-gated:** all writes require a JWT; `schedule_days`, `call_schedule_data`, `availability`, `east_*`, `office_contacts`, `call_schedule_snapshots` writable only by `scheduler`/`admin` (checked via a `security definer` function `silvis_role()` that reads `user_profiles` for `auth.uid()`); `time_off` insertable/deletable by the surgeon named in the row (own vacations, self-service) and by scheduler/admin; `shift_trade_requests` insertable by the surgeon named in the row, updatable by scheduler/admin (and by the counter-party for accept/decline); `notifications` insert by any authenticated user, read by all authenticated; `user_profiles` read by all authenticated, self-update of display fields only, role changes admin-only; `audit_log` insert by authenticated, read by scheduler/admin (the launch baseline - Prompt 16 A1 narrows the insert to the writer as himself, A7 adds a coordinator's read of its own family rows, and Prompt 21 step 1 (`audit_read_own`) every user's read-back of the rows he wrote: the bullets below carry each one's status); `east_vacation_reviews` (§18, applied 2026-09-23) read by all authenticated only — **no anon policy** (a decision says where a surgeon is on a given day; an anon read is the silent `200 + []`) — and inserted / updated / deleted by the surgeon named in the row or by scheduler/admin.
- Remember the Davenport lesson: **an RLS-blocked read returns HTTP 200 + `[]`** — the client must treat "empty" and "failed" differently (`db.query` throws on non-2xx; keep that).
- Its sibling: **PostgREST caps every answer at max-rows (Supabase default 1000) without a word**, so a table that grows is read in pages. `schedule_days` (`loadScheduleDays`), the snapshot reader, the pay reads (`PAY_PAGE`) and, since Prompt 28's residual 4 (Faraz 10/1), `availability` and `time_off` (`config.js` `db.queryAll`: limit / offset pages of `DB_PAGE` 1000 until a short page, on a total order ending on `id`; any failed page throws, so the caller keeps its rows - `loadAvailability` / `loadTimeOff` and the seed import's live read; `test/data-layer.test.js` D15). Since its review (10/1) `db.queryAll` sends ONE identity per read (the read headers built before page 1), starts each later page on the last row of the page before and throws unless that row comes back first (the table moved between two requests, or offset is ignored), and both loaders adopt only the newest-started read (during the startup load a failed read goes to its one combined toast, §4.8). Still read in one request (small today; page them before they near the cap): `call_offers` (one row per offered day - the largest grower), `call_periods` and the four East tables. **`db.queryAll` is for tables anon may read in full** (availability / time_off: `using (true)`) - its read headers fall back to anon when the token is stale at the start, and an authenticated-only table such as `call_offers` answers anon `200 + []`, which reads as an empty (or short last) page. Page those with the user's token: `readAuthOnlyTable`'s fresh-token gate in front of every page, or the `PAY_PAGE` pattern (`dbAuthHeaders`).
- **Pre-launch tightening (Prompt 16 A1, `sql/migrations/2026-09-24-prelaunch-rls.sql`, prepared 2026-09-24 — report-first; applied 2026-09-23 ~18:35 Central by the orchestrator after the BEFORE probe, verify-rls.sh section 10 green).** The `notifications` / `user_profiles` / `audit_log` / `office_contacts` clauses in the bullet above are the live posture until it is applied; afterwards, one row per change:

| change | before | after | client read that depends on it |
|---|---|---|---|
| `user_profiles_read` | every authenticated user reads every row | own row, or the caller is scheduler/admin, or the row's role is admin/scheduler | `fetchProfile` (own row), `schedulerIdsLoud` (scheduler/admin rows); the whole-table reads run only for scheduler / admin |
| `user_profiles_self_update` | pins `role`, `person_id` | also pins `email` on the REST path (display_name stays self-editable; corrections via `user_profiles_admin`, admin only). Residual, accepted (closed 9/24): GoTrue's self-service email change (`PUT /auth/v1/user`, confirmed at the new mailbox) still re-syncs `user_profiles.email` through `handle_new_auth_user` (security definer) — decided 9/24: *Secure email change* is ON in the Supabase dashboard (both mailboxes confirm), no `handle_new_auth_user` migration planned (SCHEMA-REVIEW, A1 "What could break") | none — the client has no self-update path |
| `contacts_read` | every authenticated user | scheduler/admin only | the office-contacts effect is `isScheduler`-gated |
| `notif_insert` | any authenticated user | scheduler/admin or a caller linked to a roster entry | `addNotification` — reached only from linked-person / scheduler actions |
| `audit_insert` | any authenticated user | scheduler/admin, or a linked caller with `actor_id` = their own roster id | `logAudit` writes `actor_id = userProfile.person_id` |
| `notif_delete_sched` | no delete policy | scheduler/admin may delete | none yet (spam removal UI is Part B) |
| `call_offers_guard` / `call_offers_delete_guard` | OF003 freezes by `offers_close_at` only | OF003 also when the period's status is not `upcoming` (matches `helpers.offerPeriodOpen` and OM005); new `OF004 OFFER_IMMUTABLE` — a non-scheduler UPDATE may not move an offer's day or person | the painter clears + inserts (`save_offers`), never moves. The CLI importer (`scripts/import-seed.js`, postgres, no JWT) and the service role are non-schedulers to the guards: a seed change that adds / edits an offer inside a period no longer `upcoming` is refused with OF003 and the import rolls back — late offers go through the app as the scheduler |
| `offer_status` | executable by PUBLIC / anon | authenticated + service_role only | none — the client derives status in `helpers.offerRollcall` |

Proof: `sql/probes/prelaunch-rls-probe.sql` (rolled back; header states every case before and after), `scripts/verify-rls.sh` section 10, the record in `docs/SCHEMA-REVIEW.md` "2026-09-24 - pre-launch RLS".

- **Coordinator role (Prompt 16 A7, `sql/migrations/2026-09-24-coordinator-role.sql`, prepared 2026-09-24 — report-first, ran AFTER A1; applied 2026-09-23 ~19:42 Central by the orchestrator, the AFTER probe's 31 cases all as expected, verify-rls.sh section 11 green).** `user_profiles.role` gains `coordinator` (office users, never linked to a roster id: `user_profiles_coordinator_unlinked`); `silvis_is_coord()` beside `silvis_is_sched()`. One row per change:

| change | before | after | client path that depends on it |
|---|---|---|---|
| `silvis_is_coord` | — | new security-definer helper: own row's role = `coordinator` (default EXECUTE, like the sibling) | every clause below |
| `time_off_self_insert` / `_update` / `_delete` | own rows or scheduler/admin | also any row for a coordinator; the on-call trigger is untouched (a coordinator's range over a published day is refused like anyone's) | Time off → person picker (`isScheduler \|\| isCoordinator`); `created_by` = the coordinator's profile id |
| `availability_write_coord` | scheduler/admin only (`availability_write_sched`) | a coordinator may insert / update / delete any row | none yet (Setup is scheduler-only; the door for the office's future entry path, probed) |
| `call_offers_insert` / `_update` / `_delete` | own rows or scheduler/admin | also a coordinator **while `silvis.office_relay` is on** — the transaction-local flag only `save_offers` sets; a direct REST write by a coordinator never sees it and stays refused (insert 42501, update / delete 0 rows) | the painter's Save (`rpc/save_offers` with `p_person`) |
| `save_offers` / `set_offer_mode` | a non-scheduler may only speak for `silvis_person_id()` (OS001 / OS002, OM001 / OM002) | a coordinator may relay for another person **on the roster** (`call_schedule_data 'main'`; `OS004 OFFERS_UNKNOWN_PERSON` / `OM007 MODE_UNKNOWN_PERSON` otherwise - `call_offers.person_id` has no foreign key; the scheduler's relay is not checked); `entered_by` = its profile id, `source 'office-relay'` (the scheduler's relay keeps `scheduler` / `email-relay`); the freeze (OF003 by close date and status, OM005) applies to it as to a surgeon; `call_offers.source` check gains `office-relay` | "Offers - enter for a surgeon" (Time off view) opens the painter as the office (relayed) |
| `notif_insert` | scheduler/admin or a linked person | also a coordinator | `addNotification` on a coordinator's vacation entry (feed row; the e-mail send is skipped — the function answers 403) |
| `audit_insert` | scheduler/admin, or a linked caller with `actor_id` = own roster id | also a coordinator with `actor_id` = `auth.uid()::text` — what `logAudit` already writes for an unlinked account (`person_id \|\| authUser.id`) | every coordinator write goes through `logAudit` |
| `audit_read_coord` | no read for a non-scheduler | a coordinator reads its **own** rows in the `timeoff.` / `offers.` / `availability.` families | Settings → Activity log ("your entries") for a coordinator; `audit_read` (scheduler/admin) unchanged |

Unchanged for coordinators, proven by the probe: `schedule_days`, `call_schedule_data`, `call_periods`, `shift_trade_requests`, `call_schedule_snapshots`, `office_contacts`, `east_vacation_reviews`, `user_profiles` beyond the own row (and the own role / person_id / email stay pinned). Proof: `sql/probes/coordinator-probe.sql` (rolled back; fixtures in 2030-08 keyed `probe-coord`; BEFORE the migration its setup raises `PROBE_SETUP` — the role check refuses `coordinator`), `scripts/verify-rls.sh` section 11, the record in `docs/SCHEMA-REVIEW.md`.

- **Trade / claim audit rows (Prompt 16 follow-up 5b, `sql/migrations/2026-09-24-trade-audit-names.sql`, prepared 2026-09-24 — report-first, applied 2026-09-24 ~17:21 Central after Faraz's go; two SECURITY DEFINER functions, no table / policy / trigger / row).** `apply_trade` wrote its `audit_log` row without `actor_name` or `detail.summary`, so the Activity log showed `?` and `trade.apply`; `claim_open_slot` named its actor but had no summary. One row per function:

| change | before | after | client read that depends on it |
|---|---|---|---|
| `apply_trade` audit row | `(actor_id, action, detail)` — `actor_name` null, no summary | `actor_name` = the caller's `user_profiles.display_name`, else the roster name for his roster id, else the id; `detail.summary` = "Trade applied: <to> takes <Primary\|Backup> <Dy Mon D> (from <from>, one-way)" / "... (from <from>; <from> takes <Role> <Dy Mon D> in return)" — roster names by id, never the stored name columns; every other detail key kept | Settings → Activity log (`(en.detail && en.detail.summary) \|\| en.action` on 9/24; since Prompt 19 S4 `helpers.auditEntryText`, since Prompt 38 text only - `detail.summary` when a non-empty string, `helpers.displayText`; actor chip from `actor_name`) |
| `claim_open_slot` audit row | `actor_name` = roster name, no summary | `detail.summary` = the feed title "<Name> took <M/D> <role>"; `actor_name` unchanged | the same log line |

Proof: trade probe `E3` / `F2` and claim probe `B3` (rolled back; expected strings in their headers), `scripts/verify-rls.sh` sections 5 and 7, the record in `docs/SCHEMA-REVIEW.md` "2026-09-24 - trade / claim audit rows carry actor_name + summary (item 5b)" (status PREPARED until the orchestrator's *observed:* line; applied: 2026-09-24 22:21 UTC by the orchestrator through the linked CLI - probes E3 / F2 / B3 as expected, verify-rls sections 5 and 7 green; the two earlier `trade.apply` rows backfilled (actor Khan + summary)).

- **Give a day (Prompt 19, `sql/migrations/2026-09-24-give-kind.sql`, prepared 2026-09-24 — report-first, applied 2026-09-25 ~00:34 Central; one column + two checks on `shift_trade_requests`, two trigger functions, no policy / RPC / row).** A member may give one of his days (or each day of a unit) to a named colleague with nothing coming back; the colleague accepts or declines and `apply_trade` applies it like a one-way trade. One row per change:

| change | before | after | client path that depends on it |
|---|---|---|---|
| `shift_trade_requests.kind` | — (every row a trade with an optional return leg) | `text not null default 'trade'`, `'trade'` \| `'give'` (`shift_trade_requests_kind_check`); `shift_trade_requests_give_one_way`: a give never carries a return leg, for any writer; existing rows read `'trade'` | the Prompt 19 client step sends `kind` (never before the apply: PostgREST refuses an unknown column) |
| `trade_insert_guard` | a member's one-way trade is refused by the client only | a `'give'` with a return leg is refused for every caller (`TRADE_INELIGIBLE: a give is one-way ...`); a member's `'give'` with no return leg is accepted; the scheduler may still record a one-way `'trade'` and may insert a `'give'`; from := me / same-surgeon / roster names unchanged (a member's give of a day he does not hold lands from him and `apply_trade` refuses it, TRADE_STALE). The member return-leg refusal (`TRADE_INELIGIBLE: a trade needs a return shift ...`) is **deferred** to the follow-up `sql/migrations/2026-09-25-member-trade-return-leg.sql` (report-first; applied 2026-09-27 00:43 UTC by the 24-hour gate, after the `client_versions` min_version bump to the Prompt 19 build and a day for old builds to drain - revision p: `Q` / `Q3` refused, the other 32 probe cases unchanged, verify-rls 192 / 0) | `submitTradeRequest` — the live build's one-way UNIT TAIL rows (rows 2..n of a whole-unit trade with one return day) keep landing after this file; the follow-up would refuse them until EVERY installed app runs the client step, which sends them as `'give'` (a stale app's announced unit proposal could then be applied as a unit split - hence the split and the follow-up's gate; SCHEMA-REVIEW has both sections) |
| `trade_update_guard` | TRADE_IMMUTABLE legs: from / to / day / role / return_day / return_role | kind joins the list (a member may not change it, on his own row either; a non-party's UPDATE is filtered by RLS, 0 rows) | none — the client PATCHes status only |
| `apply_trade` | a party or the scheduler applies; `return_day null` = one-way | unchanged (checked): the receiver applies an accepted give; the 5b summary reads "... (from <from>, one-way)" | accept -> `runApplyTrade` |

Proof: trade probe `GIVE_SETUP` and `O` .. `U3` (rolled back; expected strings in its header - Q / Q3 read stored before and after this file; their refused value is the follow-up's acceptance case), `scripts/verify-rls.sh` section 5 (and 6a posts a return leg) and section 5c (anon `select=kind` reads HTTP 200 - the gate before the client push), the record in `docs/SCHEMA-REVIEW.md` "2026-09-24 - give a day: shift_trade_requests.kind (Prompt 19)" (status PREPARED until the orchestrator's *observed:* line; applied: 2026-09-25 05:34 UTC by the orchestrator (linked CLI) - probes GIVE_SETUP / O .. U3 as expected, Q / Q3 / U unchanged, verify-rls 160 / 0).

- **Followers (Prompt 20 F1, `sql/migrations/2026-09-24-followers.sql`, prepared 2026-09-24 — report-first, applied 2026-09-27 00:43 UTC by the 24-hour gate; revision o, after Prompt 19's n).** A viewer (or coordinator) account follows one or more surgeons and receives what they receive, read-only — no new role. The data half: whom an account follows, and a prefs row for an account with no roster link. The client's prefs save names `on_conflict=person_id` in the same branch and ships BEFORE the apply (without it PostgREST merges on the primary key, which moves to `id`: 23505 / HTTP 409 for every existing surgeon row). One row per change:

| change | before | after | client / function path that depends on it |
|---|---|---|---|
| `user_profiles.follows` | — | `jsonb not null default '[]'`, an array of non-empty strings (`user_profiles_follows_shape`, strict jsonpath) | written by the admin through `user_profiles_admin` (Setup → Users, `isAdmin`-gated; not widened to a non-admin scheduler — the client lets none save accounts); read by the later Prompt 20 steps |
| `user_profiles_self_update` | pins `role`, `person_id`, `email` | also pins `follows` | a follower / surgeon cannot choose whom he follows |
| `user_profiles_self_insert` | viewer, `person_id is null` | also `follows = '[]'` | the self-insert door lands following nobody |
| `notification_preferences` key | `person_id` primary key | `id` primary key; `person_id` UNIQUE + nullable; `profile_id` UNIQUE → `user_profiles` on delete cascade; exactly one of the two (`notification_preferences_one_owner`) | `saveNotifPref` upserts with `?on_conflict=person_id` (through `notifPrefsDb.save({ personId })`, P20 R2); `send-notification` / `daily-reminder` read the surgeons' rows by `person_id` with the service role (unchanged) and a follower's row by `profile_id` through the `@followers` block (v8 / v6) — the row his R2 switches write |
| `prefs_own` | own `person_id` or scheduler | also `profile_id = auth.uid()` | a follower's own prefs row (Settings > Notification settings, Prompt 20 R2: read by `profile_id=eq.<id>`, saved with `?on_conflict=profile_id`) |

Proof: `sql/probes/followers-probe.sql` (rolled back; BEFORE the migration it raises `PROBE_SETUP ... rows=N`, AFTER it `R1` must read `rows=N person=N profile=0 ids=N` with the same N on the apply-time run, and ids = rows, person + profile = rows on every later run; 28 cases in its header), `scripts/verify-rls.sh` section 12 (12a' observes the live Pages client before the apply; `SILVIS_PREFS_ROWS_BEFORE=<N>` on the apply-time run), the record in `docs/SCHEMA-REVIEW.md` "2026-09-24 - followers" (status PREPARED until the orchestrator's *observed:* line; applied: 2026-09-27 00:43:54 UTC by the 24-hour gate, run by hand (linked CLI) - `PROBE_SETUP ... rows=2` before, `R1=rows=2 person=2 profile=0 ids=2` after, every case as expected, verify-rls 192 / 0; `send-notification` v8 + `daily-reminder` v6 deployed 00:46 UTC).

Decisions (Faraz 9/25, recorded in the SCHEMA-REVIEW section): followers **do** get the publish e-mail (`schedule_published`); the `user_profiles_self_insert` pin (`follows = '[]'`) and the self-update pin **stay** - a profile never chooses whom it follows; a role change away from viewer / coordinator **keeps clearing** `follows`. The follower's own prefs editor (three switches and the reminder hour, by `profile_id`) is built (Prompt 20 R2, the "A follower's notification settings" bullet in the UI section) and ships in the same push, and revision o ships in ONE rollout with the member return-leg follow-up: push -> min_version bump -> 24 h with every heartbeat on that build -> both migrations (probes + verify-rls) -> `send-notification` v8 + `daily-reminder` v6.

- **Audit read-back (Prompt 21 step 1, `sql/migrations/2026-09-25-audit-read-own.sql`, prepared 2026-09-25 — report-first, applied 2026-09-27 00:49 UTC after the 24-hour gate; revision q).** A surgeon's own changes never reached `audit_log` (Acton's two vacations of 9/24: `POST /rest/v1/audit_log` -> 403): `db.insert` sent `Prefer: return=representation`, so `logAudit`'s `INSERT ... RETURNING` needed a SELECT policy that sees the new row (until Prompt 21 step 2: from that build on `logAudit` passes `db.insert`'s `{ returning: "minimal" }` option - `Prefer: return=minimal`, no column read back, a 2xx with an empty body answers `{ data: null, error: null }` - and it is the option's only caller), and none did for a linked surgeon (nor for a coordinator's row outside its three families). One policy, no other change (`audit_insert`, `audit_read`, `audit_read_coord` byte-unchanged; `audit_read_coord` kept although now redundant); nothing for viewers / followers (decision 1c - `audit_insert` still refuses them). It is applied only after the 24-hour gate has run and Faraz has approved (the gate's `33e529d` verify-rls expects `C21` `own_other=0`; with this policy it reads `own_other=1`), with the branch first rebased onto `origin/main` (planned onto the gate's record commit; as run 2026-09-27 onto `7a23f09`, the record commit following the push), then verify-rls, then the push; step 3 backfills every member / coordinator write that has no audit row, reconciled against the gateway log's `POST /rest/v1/audit_log` 403s (`detail.backfilled = true`, snapshot first, Faraz sees the rows - and any 403 the tables cannot explain - first). The read follows `actor_id`, not role: a demoted coordinator keeps its own past rows, and an account the admin links to a roster id reads that id's history.

| change | before | after | client path that depends on it |
|---|---|---|---|
| `audit_read_own` | a non-scheduler reads no audit row (a coordinator: its own `timeoff.` / `offers.` / `availability.` rows) | every signed-in user reads the rows he wrote: `actor_id` = his roster id when linked, else `auth.uid()::text` | `logAudit` (`db.insert`: `return=representation` before Prompt 21 step 2, `return=minimal` since) - builds before step 2 stop failing 42501 on every surgeon write (and on a coordinator's `prefs.save`, the step-1 probe's C4 - today's client never audits that save); from step 2 on the audit insert reads nothing back; `loadAudit` runs for the scheduler / coordinator only, so a surgeon's screen does not change |

Proof: `sql/probes/audit-read-own-probe.sql` (rolled back; 22 cases, BEFORE and AFTER in its header - S1 / S2 insert as a surgeon WITH `RETURNING *` and in PostgREST's return=representation shape - RLS-equivalent, not its byte-identical statement - the case verify-rls lacked; the CLI's and the `daily-reminder`'s rows stay unread, `S6` / `C6`), `scripts/verify-rls.sh` section 13 (red before the apply on `P1 S1 S2 S5 T1 C2 C4 C5 D1`) and section 11's `C21` (`own_other=1`), the record in `docs/SCHEMA-REVIEW.md` "2026-09-25 - audit_log read-back" (status PREPARED until the orchestrator's *observed:* line; applied: 2026-09-27 00:49:39 UTC by the orchestrator (linked CLI) after the 24-hour gate - probe BEFORE / AFTER 22 / 22 each, verify-rls 214 / 0 with section 13 green and `C21` `own_other=1`, leftovers 0; step 3 backfilled 4 audit rows (Acton's two 9/24 vacations, Fierce's 9/25 prefs save, Fierce's 9/26 mode-only offers save; `detail.backfilled = true`, snapshot first), one of Fierce's 403s (9/25 23:06:06Z) listed as not recoverable; 403 coverage closed by Cowork's 2026-09-27 ~13:15Z read (no failed write; four reads, launch -> apply, no gap).

- **Call pay (2026-09-27, report-first, applied 2026-09-28 01:15 UTC; `sql/migrations/2026-09-27-call-pay.sql`, revision r).** Faraz 9/27 reverses the 9/21 "no compensation" rule: the app tracks PRIMARY call pay (backup never paid). Folded in before the apply (Faraz's decisions on the 9/27 build report, item 5): (5a) the office coordinator reads pay READ-ONLY (Totals > Pay + its CSV; no My pay, no writes - the office prepares the stipends); (5b) a per-surgeon "Paid by the call stipend" switch in Setup > Pay rates (`stipend_off_ids`, default on): a switched-off surgeon gets no My pay, is left out of Totals > Pay, and cannot read the rates - in RLS through the new helper `silvis_pay_enabled(pid)` (security definer), plus guard `PY005`. Two new tables and one helper, nothing existing touched; neither is in the anon `read_all` loop and anon's privileges on both are revoked. The client reads a missing table as "unavailable" (My schedule > My pay, Totals > Pay, Setup > Pay rates say so), so it can ship before the apply. One row per change:

| change | before | after | client path that depends on it |
|---|---|---|---|
| `call_pay_settings` | - | one row `main`: the rates (null until entered; no figure in the repo) + the flags + `stipend_off_ids`; read by scheduler/admin, the coordinator (read-only) and linked surgeon-role accounts that are switched on; written by scheduler/admin | `payDb.loadSettings` / `saveSettings` (config.js) - Setup > Pay rates with the stipend switches (scheduler), My pay (surgeon - not rendered when his read answers no row -, scheduler), Totals > Pay (scheduler, coordinator) |
| `call_pay_logs` | - | one row per call-in; own rows for a switched-on surgeon-role account, every row for scheduler/admin, every row READ-ONLY for the coordinator; guard PY004 the office / PY005 switched off / PY001 future / PY002 not primary / PY003 over 24 h (every caller) | `payDb.loadLogs` / `addLog` / `updateLog` / `deleteLog` - My pay's "Log a call-in", Totals > Pay (reads) |
| `silvis_pay_enabled(pid)` | - | security definer helper: pid not null and not in `stipend_off_ids` - the real answer only to the scheduler / admin, the coordinator, the person himself or a no-user session (anyone else gets true: it is callable over RPC, 9/27 review); EXECUTE for authenticated / service_role only | none directly (the policies and the guard call it) |
| anon | (no such tables) | `revoke all` on both - an anon request is refused, never 200 + rows | none (the public page, calendar feeds and e-mails carry no pay) |

Proof: `sql/probes/call-pay-probe.sql` (rolled back; 52 cases in its header - the coordinator's C1-C7 and the switched-off O1-O12 among them; PROBE_SETUP before the apply), `scripts/verify-rls.sh` section 14 (anon count=exact reads + anon POST + the probe + the stipend switch list unchanged by it, compared by its `off_ids` value; strict since the record step - a 404, an anon 200 or PROBE_SETUP FAILs), the record in `docs/SCHEMA-REVIEW.md` "2026-09-27 - call pay" (applied: 2026-09-28 01:15:26 UTC by the orchestrator (linked CLI) on Faraz's go - probe BEFORE PROBE_SETUP, AFTER 52 / 52, verify-rls 271 / 0 with section 14 green after the 14d boundary fix, leftovers 0, `stipend_off_ids` `[]`; no rate or switch entered yet - Faraz sets them in Setup > Pay rates).

- **Vacation guard (2026-09-30, report-first, applied 2026-10-01 16:53 UTC; `sql/migrations/2026-09-30-vacation-guard.sql`, revision s).** Faraz 9/30: "need at least 2 surgeons around". One NEW trigger function `time_off_vacation_guard()` (security definer, `search_path = public, pg_temp`, one transaction advisory lock per vacation write) and one NEW `BEFORE INSERT OR UPDATE` trigger `time_off_vacation_guard_trg` on `time_off`, firing after the unchanged on-call trigger: `VG001 VACATION_TOO_FEW_AROUND` (the days and the count) when, on a day the row takes the person off, fewer than `groupRules.vacations.minSurgeonsAround` (default 2) active roster surgeons would stay around - off = a `time_off` row, or an East vacation range cached in the `east_feed` payload on a day no *home* `east_vacation_reviews` row covers (unreviewed counts as away). The scheduler and a session with no signed-in user pass; the office coordinator is refused like a surgeon; an UPDATE checks only its new days. No table, column, policy or grant changes. The client checks the same rule first (section 8) - it shipped before the apply; the trigger backs it since. Known gap (review 10/1): only a `time_off` write is checked - an East review turned *away* or a new Davenport range from the feed refresh can leave a day under the minimum unrefused (a Davenport absence is a fact); the over-limit query lists such days. ⟶ **Revision x (Prompt 31 Part A, 2026-10-14 - report-first, applied 2026-10-19 22:53 UTC):** the East leg reads `silvis_derived_vacations()` instead - the merged range, a *home* review exempting only its exact range (stricter in that one case only) - the "East vacations, derived" bullet at the end of this section and §25.1; the known gap stays, and the scheduler is warned about the East person's own range instead (§25.3).

Proof: `sql/probes/vacation-guard-probe.sql` (rolled back; 20 cases in its header - P1-P4 the live picture and the triggers, S1-S4 the count / partial range / widening / narrowing, E1-E3 away / home / unreviewed East, I1 an inactive id, K1-K2 the on-call trigger first / also, C1 the office, M1 a bulk insert, A1 the scheduler, N1 no signed-in user, D1 a person already off that day, U1 a row moved to another person; PROBE_SETUP before the apply), `sql/probes/vacation-guard-overlimit.sql` (read-only: the days already under the minimum), `scripts/verify-rls.sh` section 15 (the graded probe + leftovers; strict since the record step - a PROBE_SETUP FAILs), the record in `docs/SCHEMA-REVIEW.md` "2026-09-30 - vacation guard" (pre-apply 2026-10-01: the over-limit query 0 rows at ~05:10 UTC, probe BEFORE `PROBE_SETUP`; the orchestrator's apply was refused by the permission classifier - Faraz applies it; applied: 2026-10-01 16:53:33 UTC by Faraz (`apply-vacation-guard.sh`, Git's bash.exe, `AI_AGENT=1`) - the over-limit query 0 rows again, probe BEFORE `PROBE_SETUP`, AFTER 20 / 20, verify-rls 292 / 0 with section 15 graded strictly, leftovers 0; the migration file kept as it ran, its sha256 pinned).

- **No-primary days (2026-10-01, Prompt 28, report-first, applied 2026-10-02 12:05 UTC; `sql/migrations/2026-10-01-no-primary-days.sql`, revision t).** Faraz 10/1: surgeons mark their own no-primary days. `save_offers` gains two optional parameters `p_np_add date[]` / `p_np_clear date[]` (the five-argument signature is dropped and re-created with seven, so an older build's five-key call resolves to it; still `security invoker`) and calls the NEW `save_no_primary(p_person, p_add, p_clear)` (`security definer`, `search_path = public, pg_temp`) inside the same transaction: one `availability` row per day, kind `backup_only`, role `any`, note NULL, source `app` / `office-relay` / `email-relay` - surgeons still cannot write `availability` under RLS (no policy changes). Refusals NP001-NP009 (`NO_PRIMARY_*`): not linked, not yours, unknown person (the office), bad day, past (everyone), frozen (not the scheduler), part of a longer range (everyone), holds primary that day (everyone), and an offer conflict (a primary / either offer on a no-primary day after the Save).

Proof: `sql/probes/no-primary-probe.sql` (rolled back; 43 cases; its collision guard first, then PROBE_SETUP before the apply), `sql/probes/no-primary-precheck.sql` (read-only), `scripts/verify-rls.sh` section 16 (the anon RPC checks, the graded probe + leftovers; strict since the record step - a PROBE_SETUP or an anon 404 FAILs), one command: Faraz's apply script `apply-no-primary-days.sh`, kept OUTSIDE the repo (Faraz 10/1: the apply scripts carry machine paths and do not live in the repo; he runs it from the repo root and pastes the log back), the record in `docs/SCHEMA-REVIEW.md` "2026-10-01 - no-primary days"; applied: 2026-10-02 12:05:22 UTC by Faraz (`apply-no-primary-days.sh`, Git's bash.exe, the script exports `AI_AGENT`) - the pre-check gate `np_fn=no offers5=yes offers7=no overloads=1` before and `np_fn=yes offers5=no offers7=yes overloads=1` after, probe BEFORE `PROBE_SETUP`, AFTER 43 / 43, verify-rls 338 / 0 with section 16 graded strictly (16a / 16b HTTP 401), leftovers 0; the migration file kept as it ran, its sha256 pinned.

- **APP call days (2026-10-02, report-first, applied 2026-10-02 19:19 UTC; `sql/migrations/2026-10-02-app-call-days.sql`, revision v).** Faraz 10/1: APPs put themselves on call days; any day, ONE APP per day, everyone signed in sees it (not `?public=1`), no e-mails - the Activity log only. A flag, not a role: `user_profiles.is_app boolean not null default false` with the check `user_profiles_app_viewer` (an APP is an unlinked viewer) and the two self-service policies re-created with an `is_app` pin (no self-promotion) - `self_update` also pins an APP's `display_name` (review 10/2: every signed-in user sees it; the admin names APPs); a NEW authenticated-only table `app_call_days` (`day date primary key check (isfinite(day))` - one APP per day -, `profile_id` -> `user_profiles` on delete cascade, `source` app / scheduler, `created_by`, `created_at`; one SELECT policy for `authenticated`, anon's privileges revoked - an anon read is refused, never 200 + []; no write privilege at all); three NEW security definer functions - `silvis_is_app()`, `app_call_names()` (stable: the display names of the holders, of the caller's own APP profile and, for the scheduler, of every APP - never an email or a role) and `save_app_days(p_profile, p_add, p_clear, p_replace)` (the only write path: AP001-AP007 refusals before any write - AP004 also refuses `infinity` / `-infinity` -, one advisory lock, all or nothing, idempotent; it writes the one `appdays.save` audit row - an unlinked viewer cannot insert audit rows). No existing function, table or anon surface changes; independent of every other prepared migration (either apply order).

| change | before | after | client path that depends on it |
|---|---|---|---|
| `app_call_days` | - | one row per day; read by every signed-in role, never anon; written only through `save_app_days` | `appDaysDb.load` / `save` (config.js) - the grid's third line, the day summary / editor, the legend, My schedule > My APP days |
| `user_profiles.is_app` | - | the APP flag, set by the admin (Setup > Users Role `app`); pinned in the self insert / update policies | `userRolePatch` (helpers.js) through `saveUserProfile`; `isApp` (index-source.html) |
| `save_app_days` / `app_call_names` / `silvis_is_app` | - | security definer, `search_path = public, pg_temp`, EXECUTE for authenticated (and `silvis_is_app` for service_role), never anon | `appDaysDb.save` (POST, the four keys), `appDaysDb.load` (GET `app_call_names`) |
| anon | - | nothing: no policy, privileges revoked on the table, EXECUTE revoked on the three functions | none (`?public=1`, the share page, the exports, the calendar feeds and the e-mails carry no APP day) |

Proof: `sql/probes/app-call-days-probe.sql` (rolled back; 69 cases in its header - the APP's own add / remove, an APP for another APP, a second APP on a taken day, a past day (added and removed), infinity, an APP renaming itself, the surgeon, the coordinator, a plain viewer, the scheduler (set / change / clear, past days exempt), a former APP, account deletion, anon; PROBE_SETUP before the apply), `sql/probes/app-call-days-precheck.sql` (read-only: the objects gate, the profile counts by role), `scripts/verify-rls.sh` section 18 (16 is Prompt 28's no-primary days, applied - the section before it; 17 the weekend pair claim, prepared, on its branch; the anon REST checks, the graded probe + leftovers; strict since the record step - a PROBE_SETUP or an anon 404 FAILs), the client tests (`test/data-layer.test.js` [P29], `test/ui/contrast.mjs` the APP rows, `test/ui/smoke.mjs` "Prompt 29: APP call days" against a mocked table and functions), the record in `docs/SCHEMA-REVIEW.md` "2026-10-02 - APP call days"; applied: 2026-10-02 19:19:27 UTC by Faraz (`apply-app-call-days.sh`, Git's bash.exe, the script exports `AI_AGENT`; two earlier runs stopped at the APPLY prompt, nothing applied) - the pre-check gate `table=no is_app=no is_app_fn=no save_fn=no names_fn=no pins=0` before and `table=yes is_app=yes is_app_fn=yes save_fn=yes names_fn=yes pins=2` after, probe BEFORE `PROBE_SETUP`, AFTER 69 / 69, verify-rls 366 / 0 with section 18 graded strictly (74 / 0; 18a-18d HTTP 401), leftovers 0; the migration file kept as it ran, its sha256 pinned. APP accounts work from the build that ships Prompt 29's client (pushed on Faraz's go; Prompt 28's client, which it follows, is live since 2026-10-02 - main `bc6c89e`); then Faraz sets Role = `app` on each APP account.

- **East vacations, derived (2026-10-14, Prompt 31 Part A, report-first, applied 2026-10-19 22:53 UTC; `sql/migrations/2026-10-14-east-vacations.sql`, revision x).** Faraz 10/9: Khan's away / unreviewed East ranges shown to every signed-in role as a vacation, with one source of truth and no orphan rows; decision (a) of 10/14 - one derived SQL reading, nothing written (§25.1). Five NEW functions and the vacation guard's function re-created; no table, column, policy, trigger or row, and no anon surface. The guard's East leg reads the derived rows - the merged range, a *home* review only when it is exactly that range (decision 3). Supabase grants EXECUTE on every new function to anon by default: the migration revokes it from PUBLIC and anon on all five (critic A6).

| object | security | EXECUTE | client / server path that depends on it |
|---|---|---|---|
| `silvis_east_people()` | invoker, stable | service_role | none (internal: the East people of the blob - the app's `eastVacationPerson`) |
| `silvis_east_ranges()` | invoker, stable | service_role | none (internal: the merged ranges with their exact-match review state) |
| `silvis_derived_vacations()` | definer, stable, `search_path = public, pg_temp` | authenticated, service_role - never anon | `config.js` `derivedVacDb.load` (the signed-in display, §25.2); the vacation guard; `silvis_vacation_short_days`; `east-feed-refresh` |
| `east_vacation_reset_stale(p_from)` | definer, volatile | authenticated (the body refuses all but the scheduler - `EV001`; `EV002` without `p_from`), service_role - never anon | `derivedVacDb.resetStale` (the in-app refresh, §25.4); `east-feed-refresh` |
| `silvis_vacation_short_days(p_from, p_to)` | invoker, stable | service_role | `east-feed-refresh` (its audit's warning days, §25.3); `sql/probes/vacation-short-days.sql` |
| `time_off_vacation_guard()` | definer (re-created; its trigger kept) | - (a trigger function) | every non-scheduler `time_off` INSERT / UPDATE (the Time off form, its Edit, the office's entry) |
| anon | - | nothing | none (`?public=1`, share, print, the calendar feeds, the digest and e-mails keep reading `time_off`) |

Proof: `sql/probes/east-vacations-probe.sql` (rolled back; 56 cases in its header - P1-P6 the live picture and the catalog, D1-D10 the reading, A1-A8 who may call what, G1-G11 the guard, S1-S7 the short days, R1-R14 the reset; its collision guard first, then PROBE_SETUP before the apply), `sql/probes/east-vacations-precheck.sql` (read-only: the objects gate, the guard body's md5, the feed, the reviews, the new reading, cron, pg_net, realtime), `sql/probes/vacation-short-days.sql` (read-only: the days under the minimum by the new reading, after the apply), `scripts/verify-rls.sh` section 20 (20a-20d and 20h anon REST, 20e as a surgeon, 20f the graded probe, 20g leftovers; strict since the record step - a PROBE_SETUP or an anon 404 FAILs) and section 15 re-run unchanged (the re-created guard keeps its 20 cases), one command: Faraz's apply script `apply-east-vacations.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"; applied: 2026-10-19 22:53:18 UTC by Faraz (`apply-east-vacations.sh`, the script exports `AI_AGENT`; from the main clone at `b0344bd`; an earlier `--dry-run` and a run that stopped at the APPLY prompt applied nothing) - the pre-check gate `people_fn=no ranges_fn=no derived_fn=no reset_fn=no short_fn=no guard=yes guard_derived=no` before and `people_fn=yes ranges_fn=yes derived_fn=yes reset_fn=yes short_fn=yes guard=yes guard_derived=yes` after (the guard body md5 `c69066960303545b0028e0a820f6e1ab` -> `2c81df20b98b3eb78a1d5b94fe8c30cf`), probe BEFORE `PROBE_SETUP`, AFTER 56 / 56, verify-rls 533 / 0 with section 20 graded strictly (62 / 0; 20a-20d and 20h HTTP 401) and section 15's 20 cases unchanged, leftovers 0, 0 days under the minimum before and after; the migration file kept as it ran, its sha256 pinned. `east-feed-refresh` is deployed since 2026-10-20 01:42:59 UTC (v1) and its cron job `silvis-east-feed-daily` was created the same day (§25.6).

- **Trade offers (2026-10-18, revision y, report-first, applied 2026-10-20 00:41 UTC; `sql/migrations/2026-10-18-trade-offer.sql`).** Faraz 10/18: a trade records the receiver's offer the way a claim does (D1 claim parity, D2 submitted receivers only, D3 the consent stamps; the report `REPORT-APPLY-TRADE-OFFER-2026-10-18.md`, private folder). Two NEW nullable columns on `shift_trade_requests` - `proposed_by` / `accepted_by`, a roster id when that surgeon agreed himself, else `scheduler` - written by `trade_insert_guard` / `trade_update_guard` only (a client's value is overwritten, the scheduler's PATCH included); `apply_trade` (security definer, EXECUTE for authenticated, never anon - unchanged) writes, after the day rows, the `call_offers` row of each leg's receiver who agreed himself (a return leg only when both surgeons agreed themselves - the giver proposed the trade and the other accepted it), on a day today or later inside an offer period where he is already submitted, not rules-only, not an outside surgeon and not a primary leg onto his No primary day - every leg's reads under `save_offers`' per-person advisory lock; the claim's merge, `OFFER_FROZEN` bypassed for that write only, and `offer` / `return_offer` in the `trade.apply` audit row. No policy, grant, index, other function or anon surface changes; the client sends and reads no stamp.
Proof: `sql/probes/trade-offer-probe.sql` (rolled back; 32 cases in its header - P1 the catalog, S1-S9 the stamps, A1-A11 who agreed decides whoever applies, M1-M3 the merge, R1-R8 the receivers and days that get none and the two that do (R5, R8); its collision guard first, then PROBE_SETUP before the apply), `sql/probes/trade-offer-precheck.sql` (read-only: the objects gate with Part A's function, the four bodies' md5, the signatures, the grants, no FORCE RLS and the owner match; facts: applied legs in a period without a covering offer), `scripts/verify-rls.sh` section 21 (the graded probe - its 32 AFTER strings, the count of 32 - and its leftover count; added by the record step, a PROBE_SETUP FAILs; not yet run live), one command: Faraz's apply script `apply-trade-offer.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-10-18 - apply_trade writes the receiver's offer (revision y)"; applied: 2026-10-20 00:41:25 UTC by Faraz (`apply-trade-offer.sh`, the script exports `AI_AGENT`; from the main clone at `b0344bd`, the pins from `fed3151`; two earlier `--dry-run`s and a run that stopped at the APPLY prompt applied nothing) - the pre-check gate `cols=none insert_trg=yes update_trg=yes offers_trg=yes east_vacations=yes` before and `cols=proposed_by,accepted_by insert_trg=yes update_trg=yes offers_trg=yes east_vacations=yes` after (apply_trade `a9ab025feaba32b3fdc3a65f3cdfbc65` -> `b5cca6f0f35b07923e6facb940d1f180`, insert_guard `dd067d544c89c5622ab7e3687dcde5a0` -> `303f173367b9c386dc0786bc4892657a`, update_guard `7319d0c5ba9b001f554b7a7db7a227f5` -> `304e0fddfcbda63c48340314003d441b`, offers_guard `c48783939fd53dc56be90af140297abe` unchanged), facts `legs=4 in_period=0 uncovered=0 open_trades=0` (no backfill - D5), probe BEFORE `PROBE_SETUP`, AFTER 32 / 32, leftovers 0, the regression probes 34 / 15 the same before and after; the migration file kept as it ran, its sha256 pinned.
- **Locked trades (2026-10-25, revision ab, report-first, applied 2026-10-26 03:50 UTC; `sql/migrations/2026-10-25-locked-trade.sql`).** Faraz 10/25 (a partner found trading too hard "with the locks and the multiple verifications"): "all locks, holidays included". `apply_trade` is revision y's body with check (c) - the lock refusal for every caller but the scheduler - replaced by a comment: an accepted trade or give over a locked slot applies when either party applies it (the receiver's Accept, or Retry apply), the moved role's lock flag clears (source `trade`, which Generate keeps fixed) and the other role's lock stays. Its party test is made NULL-safe too (the review of 10/25: `if not (sched or me = ... or me = ...)` was NULL - and passed - for a signed-in account with no roster link, the office or a viewer, which could apply an accepted trade on an unlocked slot; a non-scheduler with no link is now refused TRADE_FORBIDDEN, a server session passes the party test as before); every other check, refusal, lock and write is y's byte for byte. Before it, the client let both surgeons propose and accept a trade on a locked slot (its trade checks ignore locks) and the receiver's Accept then left it 'accepted', not applied, until the scheduler pressed Retry apply. No client, table, policy, trigger or grant changes; `claim_open_slot` keeps CL007; the client's rules still keep a member off an East-derived locked day (`derived-lock-held`). Proof: `sql/probes/locked-trade-probe.sql` (rolled back; 18 cases - P1 the catalog, L1-L7 a locked slot moves whichever party applies, N1-N6 every other refusal still holds on one, N7-N8 a viewer and the coordinator apply nothing, C1 a locked open slot is still not claimable, A1 the audit row), `sql/probes/locked-trade-precheck.sql` (read-only: the gate, the four bodies' md5, the signatures, the grants; facts: locked slots from today, accepted trades left on a locked leg), one command: Faraz's apply script `apply-locked-trade.sh` (kept outside the repo; `--dry-run` first), which also runs the trade-guards, claim and trade-offer probes before and after and expects exactly trade-guards D and trade-offer A4 to change; applied: 2026-10-26 03:50:31 UTC by Faraz (`apply-locked-trade.sh`, from the main clone at `2b7a293`; a `--dry-run` first applied nothing) - the gate `lock_check=yes null_safe=no` before and `lock_check=no null_safe=yes` after (apply_trade `b5cca6f0f35b07923e6facb940d1f180` -> `4d4bd67a722ff3e29b52b99a9a1cf1ef`), facts `locked_from_today=55 accepted_locked=0` (nothing stuck), probe BEFORE `PROBE_SETUP`, AFTER 18 / 18, leftovers 0, the regression probes the same but D and A4; the record step moved verify-rls section 5 D and section 21 A4 (A4 rewritten to read the receiver's own apply) and added section 24 (expected plain run 657 / 0); the migration file kept as it ran, its sha256 pinned.

- **Phone push follow-ups (2026-10-20, revision z, report-first, applied 2026-10-22 04:33 UTC; `sql/migrations/2026-10-20-push-followups.sql`).** Faraz 10/20: "finish the backlog" with every recommended decision of the push follow-ups report (B: D2 the wrapper, D3 silent; C: D8 (a), D10-D13; D17 one migration - the report `REPORT-PUSH-FOLLOWUPS-2026-10-20.md`, private folder). One NEW function `replace_push_subscription(p_endpoint, p_p256dh, p_auth, p_label, p_replaces)` (security definer, volatile - POST only, `search_path = public, pg_temp`; EXECUTE for authenticated, never anon - revoked from PUBLIC and anon): it deletes the caller's OWN earlier row whose endpoint's first 16 hex of SHA-256 equal `p_replaces` (the device's flag - the client's `_hash`; never another account's row, never the endpoint being saved; a malformed or null hash deletes nothing), then calls `save_push_subscription` (unchanged) in the same transaction - a refusal there (PS002-PS007) rolls the delete back, and the cap is counted after the delete; no audit row for the replaced row; the answer is save's plus `replaced`. One NEW column `notification_preferences.shift_reminders_push` (boolean not null default true: the day-before shift reminder's phone switch, independent of `shift_reminders_email`, a follower's row too; `prefs_own` unchanged, never anon-readable). No table, policy, trigger, existing function or anon surface changes; a client before the wrapper, or after a rollback, saves through `save_push_subscription` (the plain save). The client half (the re-arm and Enable through the wrapper, the third phone switch - live since 2026.10.20b, before the apply, falling back until it) and `daily-reminder` v10 (its push, deployed LAST - D16; deployed 2026-10-22 23:18:10 UTC): section 22.5.
Proof: `sql/probes/push-followups-probe.sql` (rolled back; 46 cases in its header - P1-P3 the catalog, H1 the client's hash, R1-R7 a re-arm and the hashes that replace nothing, K1 the answer's keys, O1-O2 another account's row, M1-M2a the move, B1-B4 a refusal after the delete, C1-C6s the cap, N1-N3 anon and no signed-in user, F1-F7 the column; its collision guard first, then PROBE_SETUP before the apply), `sql/probes/push-followups-precheck.sql` (read-only: the objects gate, save's body md5 unchanged, the signatures, the grants, no FORCE RLS and the owners; facts: prefs rows, devices, push audit rows - counts only), the Prompt 30 probe's 51 cases before and after, `scripts/verify-rls.sh` section 22 (the graded probe - its 46 AFTER strings, the count of 46 - its leftover count and the anon REST checks 22c-22e: the function refused, its five keys known to PostgREST, the column's anon GET `200 []`; added by the record step, a PROBE_SETUP or an anon 404 FAILs; not yet run live), one command: Faraz's apply script `apply-push-followups.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-10-20 - phone push follow-ups (revision z)"; applied: 2026-10-22 04:33:15 UTC by Faraz (`apply-push-followups.sh`, its CLI in agent mode `AI_AGENT=1`; from the main clone at `cc4cecc`, the pins from `25ad475`; a `--dry-run` at 04:27Z applied nothing) - the pre-check gate `replace_fn=no reminder_col=no save_fn=yes sha256=yes` before and `replace_fn=yes reminder_col=yes save_fn=yes sha256=yes` after (save `10c2561dbe84d22b116491deb92e95ad` unchanged, replace `966c4117d3e5a1e1d5224dcade3e63ad`), the prefs rows all on after (`rows=2 ... reminder_push_on=2 reminder_push_off=0`), probe BEFORE `PROBE_SETUP`, AFTER 46 / 46, leftovers 0, the Prompt 30 probe's 51 cases the same before and after; the migration file kept as it ran, its sha256 pinned. `daily-reminder` v10 is deployed since 2026-10-22 23:18:10 UTC (22.5).

- **East reset backstop (2026-10-21, revision aa, report-first, applied 2026-10-22 04:50 UTC; `sql/migrations/2026-10-21-east-reset-backstop.sql`).** Faraz 10/20 ("finish the backlog"): every recommended decision of the report `REPORT-RESET-BACKSTOP-2026-10-20.md` (private folder), which drafted it as revision z - the letter went to the push follow-ups, so this is aa and its records follow z's. `east_vacation_reset_stale(p_from)` (security definer, EXECUTE for authenticated and the service role, never anon - unchanged) is re-created as revision x's body plus three insertions: ONE reading, after the advisory lock, of the East people the cache holds a merged range of ending on or after `p_from` (`silvis_east_ranges()` - a forecast row never counts); a person with reviews ending then but no such range keeps every one of them - none deleted, none returned - and gets one `eastvac.reset.kept` audit row (dates and decisions only; the scheduler's Activity log); everyone else is reset exactly as before (§25.4). The callers' silent-empty guard uses the cache as its witness, so a cache that already lost his ranges let a blocked or empty read delete every review of his; the reviews are the second witness. The signature, the result, the grants, `EV001` / `EV002` and the lock are unchanged; no table, column, policy, trigger, row or anon surface changes, and neither caller changes (the kept row is named by neither - D6).
Proof: `sql/probes/east-reset-backstop-probe.sql` (rolled back; 15 cases in its header - B1 the catalog, B2 each refused call raises `EV001` / `EV002` and leaves no kept row (the order is pinned in `test/schema.test.js`), B3-B7 a kept person by caller and the audit row (B4 its `person_id` by value), B8-B10 and B15 the test's edges (each undone; B15 a range reviewed home holds him), B11-B14 the normal reset, the kept decision back, nothing else written; its collision guard first, then PROBE_SETUP before the apply), `sql/probes/east-reset-backstop-precheck.sql` (read-only: the objects gate, the reset's body md5 - revision x's before, aa's after - the grants and the owner; facts: who the backstop would keep at the next run, the resets since revision x), the regression probe `sql/probes/east-vacations-probe.sql` (its 56 cases the same before and after), `scripts/verify-rls.sh` section 23 (the graded probe - its 15 AFTER strings, the count of 15 - and its leftover count: tagged rows FAIL with their DELETEs, the window's audit rows FAIL after a run that wrote its fixtures and are listed for review otherwise; added by the record step, a PROBE_SETUP FAILs; no anon check of its own - section 20's 20b refuses anon on the reset; not yet run live), one command: Faraz's apply script `apply-east-reset-backstop.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-10-21 - east_vacation_reset_stale keeps a person's reviews when the cache holds no range of his (revision aa)"; applied: 2026-10-22 04:50:53 UTC by Faraz (`apply-east-reset-backstop.sh`, its CLI in agent mode `AI_AGENT=1`; from the main clone at `cc4cecc`, the pins from `a0a322c`; a `--dry-run` at 04:41Z applied nothing) - the pre-check gate `reset_fn=yes ranges_fn=yes people_fn=yes backstop=no` before and `reset_fn=yes ranges_fn=yes people_fn=yes backstop=yes` after (the reset's body `ecd1e0de45cc01e127617fb943e7d99e` -> `cf8a2882f00f3d81f6c3ca111a1ca1ae`), row 5 `p_from=2026-09-21 east_people=1 held=1 would_keep=0/0 would_reset=0` before and after, probe BEFORE `PROBE_SETUP`, AFTER 15 / 15, leftovers 0, the regression probe's 56 cases the same before and after; the migration file kept as it ran, its sha256 pinned.

- **APP shifts and APP vacations (2026-11-17, Prompt 35, report-first, applied 2026-11-18 03:04 UTC; `sql/migrations/2026-11-17-app-shifts.sql`, revision ac).** Faraz 11/17: APPs enter their own vacations and put themselves on shifts that have hours. Shift types are Setup data (`groupRules.appShiftTypes`; today one - Inbox 07:00-17:00 Mon-Fri, not on the six holidays, one APP a day); perDay enforced by the database; no overlapping shifts; no shift on the APP's own vacation day; vacations self-entered, no approval, the scheduler and the office for any APP; a vacation over the APP's own shift refused; the surgeons' vacation guard does not count APPs; everyone signed in sees both, anon nothing (§27). `app_call_days` is EXTENDED, not replaced: `shift_type text not null` (the id pattern `^[a-z][a-z0-9-]{0,23}$`) joins the primary key (`day, shift_type, profile_id`) - a guard refuses the apply while a Prompt 29 row exists (none live on 11/17); ONE NEW authenticated-only table `app_time_off` (SELECT for authenticated, anon's privileges revoked, no write privilege); `silvis_app_shift_types(p_data)` (invoker, immutable, EXECUTE for the service role only - the database's reading of the types, the same rule as `helpers.appShiftTypesOf`); `save_app_days(p_profile, p_add jsonb, p_clear jsonb, p_replace uuid)` re-created (typed lists `{day, type}`, `p_replace` the APP a scheduler's change takes over from; AP001-AP010 - AP008 no such shift that day, AP009 an overlap, AP010 the APP's own vacation; the date-list signature dropped, so an old build's Save is refused - HTTP 400, its true / false replace flag is no uuid - never an untyped row); NEW `save_app_vacations(p_profile, p_add jsonb, p_remove uuid[])` (AV001-AV008; a change = remove + add in one call); `app_call_names()` re-created (the holders of a vacation too, every APP for the office coordinator). Both save functions take ONE advisory lock, are all or nothing and idempotent, and write one audit row per Save that changed something (`appdays.save` / `appvac.save` - display names and type ids, never an e-mail). No other table, policy, trigger or anon surface changes.

| change | before | after | client path that depends on it |
|---|---|---|---|
| `app_call_days` | one row per day (`day` the key) | one row per APP per shift type per day (`day, shift_type, profile_id`); a type's perDay counted by `save_app_days` | `appDaysDb.load` (the typed select, paged on the key) / `save` (typed lists) - the A lines with their hours, the day editor's shift lines, My APP shifts |
| `app_time_off` | - | the APP vacations; read by every signed-in role, never anon; written only through `save_app_vacations` | `appDaysDb.load` (paged on the id) / `saveVacations` - the vacation bar's APP entries, "APPs off", My vacations, Time off's APP vacations |
| `save_app_days` / `save_app_vacations` / `app_call_names` / `silvis_app_shift_types` | Prompt 29's date lists | typed shifts; vacations; the holders of either; the types of a blob (internal) | `appDaysDb.save` (POST, the four keys), `saveVacations` (POST, the three keys), `load` (GET `app_call_names`) |
| anon | nothing | nothing: no policy, privileges revoked on both tables, EXECUTE revoked on the four functions | none (`?public=1`, share, print, the exports, the calendar feeds and the e-mails carry no APP shift or vacation) |

Proof: `sql/probes/app-shifts-probe.sql` (rolled back; 135 cases in its header - the catalog, the types' reading, the APP's own shifts and vacations, perDay, the overlaps, the vacation refusals both ways, the weekdays and the holidays, the scheduler's set / change / clear, the office, a surgeon, a viewer, a former APP, account deletion, anon; it sets its shift types and one holiday unit in the blob INSIDE its rolled-back transaction - the first probe to edit the blob; PROBE_SETUP before the apply), `sql/probes/app-shifts-precheck.sql` (read-only: the gate `shift_type=no pk=day vac_table=no types_fn=no save_sig=old vac_fn=no names_vac=no` before and `shift_type=yes pk=day,shift_type,profile_id vac_table=yes types_fn=yes save_sig=new vac_fn=yes names_vac=yes` after; the row counts - `appdays_rows` must be 0 -, the APP accounts, the blob's types and holiday years, the grants, realtime), Prompt 29's probe superseded from the apply on (its setup says so; verify-rls 18f passes it), `scripts/verify-rls.sh` section 25 (25a-25e anon REST, 25f as a surgeon, 25g the graded probe - every case by name and the count of 135 -, 25h leftovers incl. the blob's probe types; strict since the record step - a PROBE_SETUP or an anon 404 FAILs), one command: Faraz's apply script `apply-app-shifts.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-11-17 - APP shifts and APP vacations"; offline proof (PGlite in a scratch folder, never a repo dependency): Prompt 29's probe 69 / 69 before, this probe 135 / 135 after (the migration as first reviewed failed D19 and W5 / W7 / W8 / W9 - the review's fixes), leftovers 0, a second run of the migration changes nothing, the guard refuses a Prompt 29 row with nothing changed, and `sql/schema.sql` from scratch equals main + the migration on 54 facts; applied: 2026-11-18 03:04:10 UTC by Faraz (`apply-app-shifts.sh`, its CLI in agent mode `AI_AGENT=1`; repo HEAD `6b8f502` on `feat/app-shifts`, the pins from `6b8f502`; a `--dry-run` at 03:01Z applied nothing) - the pre-check gate `shift_type=no pk=day vac_table=no types_fn=no save_sig=old vac_fn=no names_vac=no` before and `shift_type=yes pk=day,shift_type,profile_id vac_table=yes types_fn=yes save_sig=new vac_fn=yes names_vac=yes` after (`appdays_rows=0` both times; the grants `save=- vac=- types=- names=t/f` -> `save=t/f vac=t/f types=f/f/t names=t/f`), Prompt 29's probe 69 / 69 before and superseded after, probe BEFORE `PROBE_SETUP`, AFTER 135 / 135, leftovers 0, verify-rls 731 / 0 with section 25 graded strictly (142 / 0; 25a-25e HTTP 401); the migration file kept as it ran, its sha256 pinned. APP shifts and APP vacations work from the build that ships Prompt 35's client (pushed on Faraz's go; an earlier build's APP Save is refused - HTTP 400, nothing written).

- **The day cover (2026-12-03, Prompt 43, report-first, applied 2026-12-04 14:34:24Z; `sql/migrations/2026-12-03-day-cover.sql`, revision ad).** Faraz 12/3: one of the six takes the day part of a primary day and the primary keeps the night; half each in Totals and in call pay; 7a-5p by default, editable on each day (§28). `schedule_days` gains THREE nullable columns - `day_cover_id text`, `day_cover_start time`, `day_cover_end time` - all null (no cover: every row at the apply) or all set; three checks (`schedule_days_day_cover_shape`: all or none, `07:00 <= start < end < 24:00` on whole minutes; `_primary`: only beside a roster primary - `primary_id` set, `external_cover` null, not the primary himself; `_backup`: never the day's backup); ONE NEW trigger function `schedule_days_day_cover_guard()` (invoker, reads NEW and OLD only) with its `BEFORE INSERT OR UPDATE` row trigger - the table's first trigger: a write that moves `primary_id` and leaves the cover as it found it clears the cover, and a row whose cover is its backup is refused `DAY_COVER_BACKUP` (`P0001`) by name before the check; `time_off_no_call_conflict()` re-created (a vacation over a day the person COVERS is refused too, listed "(day cover)"; the day before a vacation stays a primary-only block; its words are today's when no cover day is involved); `call_pay_logs_guard()` re-created (`PY002` passes the day's cover as well as its primary; every other line is the 9/27 body). `apply_trade`, `claim_open_slot`, the vacation guard, every policy, grant, index and row are unchanged: the two definer functions write `primary_id` / `backup_id` by plain UPDATEs and name no cover column, so the row trigger answers for them - a trade that moves a covered day's primary clears the cover inside the trade, and a trade or claim that would make the cover the day's backup fails whole with `DAY_COVER_BACKUP`. The three columns are anon-readable with the rest of the row (a roster id and two clock times - no name, no contact data, no reason). The migration ends with `notify pgrst, 'reload schema'`.

| change | before | after | client path that depends on it |
|---|---|---|---|
| `schedule_days` columns | none | `day_cover_id` / `day_cover_start` / `day_cover_end`, null on every row until the scheduler sets a cover | `loadScheduleDays` (`select=*` - the build reads `dayCoverReady` from the rows it gets), `dayRowToAssignment`, the row writers (`assignmentToDayRow` names the columns only when a cover is set or cleared) |
| a write that moves the primary of a covered day | - | the cover is cleared by the database | the day editor's two saves (the sync's two writes, `dayCoverWriteSteps`, for a restore), `apply_trade` (unchanged), `tradeCoversLost` / the Alerts rows |
| a row whose cover is its backup | - | refused `DAY_COVER_BACKUP` | `describeDbError` (its words reach the trade and claim toasts), eligibility's `holds-day-cover` |
| a vacation over a day the person covers | allowed | refused `ON_CALL_CONFLICT ... (day cover)` | the vacation form's own check (`vacConflictText`) and the trigger behind it |
| a call-in logged by the day's cover | refused `PY002` | accepted | My pay's call-in entry on a day he covers (`payDb`) |
| anon | reads `schedule_days` | the same policy; three more columns in the row | `?public=1`, share and print show the D line |

Proof: `sql/probes/day-cover-probe.sql` (rolled back; 43 cases in its header - the catalog, the checks, the guard's clear and its refusal, the vacation trigger both ways and the day before, the pay guard; throwaway roster ids `probe-dc-*` on days of 2031-03 and one in 2020-06; three `PROBE_SETUP` refusals before any write, so before the apply it answers `PROBE_SETUP`), `sql/probes/day-cover-precheck.sql` (ONE read-only statement: the gate `cols=0 checks=0 guard_fn=no guard_trg=no vac_fn=old pay_fn=old` before and `cols=3 checks=3 guard_fn=yes guard_trg=yes vac_fn=new pay_fn=new` after; the md5 of the three function bodies, exact and whitespace-normalised - the two bodies the migration replaces must be the ones it was written from before it runs; the triggers; the facts - rows, covered days; the coming week's rows), no `scripts/verify-rls.sh` section (that script's sha256 is pinned; the probe and the pre-check carry the proof), one command: Faraz's apply script `apply-day-cover.sh` (kept outside the repo; `--dry-run` first), the record in `docs/SCHEMA-REVIEW.md` "2026-12-03 - the day cover (revision ad)"; offline proof (PGlite in a scratch folder, never a repo dependency): the pre-check gate before and after, the probe `PROBE_SETUP` before and 43 / 43 after with leftovers 0 0 0, a second run of the migration changes nothing, the nine earlier probes of the three tables answer as before, and `apply_trade` / `claim_open_slot` over covered days 9 of 9 as expected (a scratch harness - the live probe stays at its 43 cases). **Either order:** the build reads and writes no cover column until the rows it reads carry them (the editor's Day cover line is off and says so, a save naming a cover is refused in words), and the applied database behaves as today for every row without a cover - so the push and the apply may land in either order. *As run (2026-12-04), by Claude Code on Faraz's instruction in chat: the script's `--dry-run`, then its steps 3-6 by hand (its `APPLY` question was not used - his instruction stood in for it) - the gate before and after, the probe `PROBE_SETUP` before and 43 / 43 after with leftovers 0 0 0, and the anon read-back 200 on the first try; the client push had gone first (main `4dc864d`, live as 2026.12.04a); applied 14:34:24 UTC.*

- **The day cover swap (2026-12-04, Prompt 44, report-first, applied 2026-12-05 01:15:58Z; `sql/migrations/2026-12-04-day-cover-swap.sql`, revision ae).** Faraz 12/4: a day cover may be the day's backup - the two trade places for the day part - and the cover is paid the stipend only; the call-in pay is the primary's (§29). The check `schedule_days_day_cover_backup` is DROPPED; `schedule_days_day_cover_guard()` is re-created without its `DAY_COVER_BACKUP` refusal (its other half - a write that moves `primary_id` and leaves the cover as it found it clears the cover - byte for byte as applied on 12/4; the trigger itself is untouched); `call_pay_logs_guard()` is re-created as the 9/27 file has it, byte for byte (its sha256 pinned in `test/schema.test.js`) - `PY002` passes the day's primary only again; and the comment on `day_cover_id`. No column, policy, grant, index, row or other function changes: `time_off_no_call_conflict()` stays as applied on 12/4 (a vacation over a day the person covers is refused - a swap day's cover as its backup), and `apply_trade` / `claim_open_slot` stay untouched - a trade or a claim that would make a day's cover its backup now passes the database, and the app refuses it (`holds-day-cover`). The migration ends with `notify pgrst, 'reload schema'`.

| change | before | after | client path that depends on it |
|---|---|---|---|
| a row whose cover is its backup | refused `DAY_COVER_BACKUP` | accepted - the swap | the day editor (`opts.daySwap`, its swap lines); `dayCoverIsSwap`, `dayBackupShare`, `onCallBackupNow` |
| a call-in logged by the day's cover | accepted | refused `PY002` | My pay offers no day he covers (`payLogValidate`, `loggable`); `payErrorText`'s `PY002` words |
| a write that moves the primary of a covered day | the cover is cleared | the same | unchanged |
| a vacation over a day the person covers | refused `ON_CALL_CONFLICT ... (day cover)` | the same (a swap day's cover is refused as its backup) | unchanged |

Proof: `sql/probes/day-cover-swap-probe.sql` (rolled back; 13 cases in its header - the picture, a swap inserted and one made from a covered day, the primary moving (the cover goes), the backup moving (the swap ends, the cover stays), the cover cleared, the cover as the primary refused, the hours changed, a vacation over a swap day, and the pay guard for the primary, the cover, the backup and a swap day's cover; throwaway ids `probe-sw-*` on days of 2031-04 and one in 2020-07; before the apply it answers `PROBE_SETUP`), `sql/probes/day-cover-swap-precheck.sql` (ONE read-only statement: the gate `backup_check=yes guard_refuses_backup=yes pay_cover=yes swap_rows=0 cover_logs=0 guard_md5=f6637e818e9915fe13439917c940ea43 pay_md5=816d0f821c4c52537f1f7c4f487e1181` before and `backup_check=no guard_refuses_backup=no pay_cover=no swap_rows=0 cover_logs=0 guard_md5=71ebac72d462f83ed953c1c57ef424d9 pay_md5=13f0229854235c27e4a8712beb0b9711` after), no `scripts/verify-rls.sh` section and no apply script - the steps are in the migration's header, run on Faraz's go in chat; the record in `docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap (revision ae)". Offline proof (a scratch Postgres 16, never a repo dependency): main's `sql/schema.sql` and then the file, run twice - the gate before and after, the probe `PROBE_SETUP` before and 13 / 13 after; the new `sql/schema.sql` on its own, twice, the same. **The order: the apply first, then the push.** The build live at the apply (2026.12.04a) is safe against the applied database: it never makes a swap (its day editor never offers one), and the one write of it the apply turns away - a call-in by a day's cover - has none on file and is refused with its own words. The new build offers the swap as soon as it is live, and against the database before the apply its save would be refused only at the write - after the day editor's audit row and notices went out - and the day retried (the review, 12/4). **And that build must not write a swap day:** its `dayCoverOf` reads a cover that is the backup as no cover, so its calendar, Totals and pay show the primary's whole day there; its day editor refuses to save the day, and its other writes of it - an accepted Generate that replaces held slots, the holiday plan's accept, an Undo or a restore - send the three cover columns as nulls and remove the cover (§29.4). So: the apply, the push, `min_version` raised and every open page refreshed, then the swaps. *As run (the evening of 12/4; UTC 2026-12-05), by Claude Code through the Supabase connector on Faraz's go in chat: the pre-check's before row, the migration (01:15:42Z - 01:15:58Z), the after row, the probe 13 / 13 with leftovers 0 0 0; then the push (main `59d2291`, 01:33:33Z - live as 2026.12.04b); then, out of the order above, the two swaps before `min_version` was raised - entered by Claude Code in the day editor (01:37-01:38 UTC), signed in as the scheduler in Faraz's own Chrome: its raise of `min_version` was refused by its session's permission check, so the raise is still Faraz's step, and until it is done no page of his on an older build may write a swap day.* *Then, 2026-12-05 19:25 UTC: `min_version` raised to 2026.12.04b (from 2026.09.25c), in a separate session from a prompt Claude Code wrote at Faraz's ask, which he sent there - `docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap (revision ae)", its observed paragraph on the minimum version; reloading his other devices is his own step.*

### 4.4 Data-loss safeguards (copy, don't reinvent)

`payloadLooksWiped` (retarget to: no `schedule_days` rows would be written AND no vacations AND no availability),
one-shot `intentionalScheduleWipeRef`, snapshot-before-destructive (capture failure **blocks** the action), scheduler
restore UI in Settings, once-per-session snapshot if newest > 6 h. The two Davenport wipe incidents happened because
LOAD is permissive and AUTOSAVE is unconditional — keep the same guards.
**Backup / snapshot scope (Faraz 9/22; Prompt 14 P5, 9/23):** `call_schedule_snapshots.data` = `{ config, schedule_days,
time_off, availability, call_offers, call_periods }` — the client capture (`config.js snapshots.capture`, read with the
writer's identity; both offer tables are authenticated-read) and the importer's pre-import snapshot write the same six
keys, so a restore CAN bring the offers and their periods back; `normalizePayload` accepts a backup without the two keys
(pre-P5) and hands them to the app's table applier — which, as of the 9/23 rebase, still writes `time_off` /
`availability` only: `applyPayload` reports the two tables as `*_in_backup` + `notApplied`, and the app's restore and
JSON import say **PARTIAL** in the alert, the toast and the audit row (`notAppliedSuffix`) instead of claiming them.
Wiring the upsert is an open item (`call_offers_guard` refuses past-day rows on insert and update — OF001 — so it needs
a today-forward filter and `on_conflict=person_id,day`); until then the SQL path restores them. The wipe guards
(`payloadLooksWipedDaily`, the table-side guards) deliberately do not consider offers: a schedule with no assigned day
is still a wipe whatever was offered.

**Seed re-import over a published schedule — the CLI and the app agree: app-edited days are kept (IB, 9/23 overnight).**
A plan day whose live `schedule_days` row the app owns (`source` not `import`, or `updated_by` not `seed` — the shape of
the 31 October/November days the server-side publish updated) and that differs from the seed is never overwritten by
either path. Setup → Import → Apply skips it (`helpers.suSeedDayMerge`, reported as "kept (app-edited)") and applies
the rest; `scripts/import-seed.js --apply` now does the same instead of refusing: `planDiff` lists the day as BLOCKED and
returns it in `blockedDays`, `importSql(plan, { excludeDays })` emits **no statement** for it (neither the insert/update
VALUES nor the stale delete's key list — and the row is app-owned, so that delete's ownership clause could not reach it
anyway), the blob / availability / time_off parts apply, the report prints the blocked list plus `kept N app-edited
day(s)`, and the post-apply verify accepts a fresh plan reading `Total changes: 0 (+N blocked)`. `--strict-blocked`
restores the old fail-closed refusal (exit 3, nothing written). Without this a published schedule froze every
blob-only seed change (observed 9/23: `Total changes: 3 (+32 blocked)` could not land). Pinned in `test/importer.test.js`
(IB block: synthetic app-owned days, the SQL string, the exit-code decision, the verify). Three edges (IB review):
**(1)** the two paths read one shape differently — a row with `source 'import'` and a **NULL** `updated_by` is
seed-owned to the CLI (`planDiff` and the SQL guard `coalesce(updated_by, 'seed')`) but app-edited to the app's Apply
(`suSeedDayMerge` reads NULL as not `seed`); pre-existing, left as is because aligning it changes which live rows a
re-import may touch (report-first item); none of the 31 published rows has a NULL `updated_by`. **(2)** kept days keep
their live (generated) holders, so a seed vacation that overlaps a kept day's holder is refused by the `time_off`
`ON_CALL_CONFLICT` trigger and rolls the **whole** import back (one transaction, exit 1, nothing written) — trade or
edit that day in the app first. **(3)** when *every* plan day is app-owned, the SQL emits no stale delete at all (an
empty key list is not valid SQL; an unlisted delete would be wipe-shaped) and `planDiff` reports the stale seed-owned
days as KEPT, so the dry run never promises a delete the SQL cannot carry.

### 4.5 Session lifecycle (Prompt 16 A3, 9/23)

A tab or installed PWA kept open past the project's JWT expiry used to have every write fail 401 for the rest of its life (the token was refreshed only inside `auth.getUser()`, at mount and on biometric unlock), a day-editor save re-tried and toasted every five seconds, and the only way out was Sign out - which also disabled Face ID and dropped the unsaved edit. Now `config.js` has `auth.ensureFresh()`: when the stored access token is inside its last `AUTH_REFRESH_AHEAD_MS` (5 min) or past its exp (or undecodable) and a refresh token exists, it refreshes through the existing GoTrue refresh path (single-flight for concurrent callers), stores the new pair (`_saveSession`, which also hands the token to the Realtime client), and returns `{ ok, expired, refreshed }` - it never throws. It runs on `visibilitychange -> visible`, at the top of the 60-second poll's `refreshAll`, and inside `authFetch(url, init)`, the send path of `db.insert / update / upsert`, `postDayRow / patchDayRow`, the four RPCs (`claim_open_slot`, `apply_trade`, `save_offers`, `set_offer_mode`) and the `send-notification` / `office-notifications` POSTs. `authFetch` rebuilds the auth headers **at send time** from `dbAuthHeaders()` (a header object built before the refresh would carry the old token) and, on a 401, refreshes ONCE and retries the same request ONCE; a rejected refresh (HTTP 400 / 401 / 403 only since 10/1 - a 5xx, 429 or 408 is a network error, §4.9) returns the 401 to the caller unchanged (every write's error contract still fires; the dead pair stays in storage so `dbAuthHeaders()` keeps failing loudly, never as anon), flips `auth.sessionExpired` once (`onSessionChange("expired")`, the same rejected pair is not retried) and the component shows ONE persistent banner "Your session expired - sign in again" (`data-testid="session-expired"`). Its button opens the sign-in card in place - no reload, no `biometric.unenroll()`, no data dropped. `syncScheduleDaysNow` treats a 401 / 403 as final for that run (status "Save failed - sign in again" when the session is known dead, "Save failed - will retry" for a 401 whose refresh only hit a network error, "Not saved - no permission" for a 403; **no** 5-second retry, and no toast beside the banner; the blob leg does the same); after the sign-in `adoptSignedInUser` bumps `reloadTrigger` and the re-run of the data load **merges** the table like `refreshDays` (`mergeLoadedDays`, shared) and re-enqueues `syncScheduleDays`, so an edit made while expired lands as its CAS write. The blob leg of that re-run keeps the same promise (9/23 review): when `call_schedule_data.updated_at` still equals `blobTsRef` (the row has not moved since our last read - `refreshBlobRow`'s rule) leg A does **not** `adoptBlob`; the local Setup state stays the truth and an armed `pendingSaveRef` re-fires the autosave through `saveTick` (a state counter in the autosave's dependencies), so the Setup edit made while expired lands; when the row moved, it is adopted and the scheduler is told to re-check. `loadedAtRef` is set on the **first** load only - a re-run does not re-open the 3-second hydration window, so an edit made right after the card closes syncs like any other. A *different* account signing in on the card (`lastAuthUidRef` vs the new id) drops the pending payload and adopts both tables wholesale (`switchedUserRef`) instead of writing the previous account's edit under the new JWT. After a **granted** proactive refresh (the poll or `visibilitychange`) `resyncPendingRef` re-sends what a 401 left behind: `syncScheduleDays` (a no-op when nothing is pending) plus one autosave run when a payload is armed. `getUser()` (mount / biometric unlock) and `ensureFresh()` share one in-flight refresh (`auth._refreshShared`), so a cold open with an expired token never POSTs the same refresh token twice (outside GoTrue's reuse interval that revokes the family). Realtime: `getSupabaseRT()` creates the client with the SDK's third-party-auth `accessToken` callback (the stored token while fresh, `null` -> anon otherwise) because supabase-js 2.x re-pulls the token from that callback on connect, every heartbeat and each channel join and would otherwise fall back to the anon key a moment after any bare `realtime.setAuth()`; `client.auth` is then a throwing proxy the app never touches (pinned). `auth.applyRealtimeAuth()` (from `adoptSignedInUser`, `_saveSession` and at client creation) still pushes a new token at once so `notifications`, `shift_trade_requests`, `call_offers`, `call_periods` and `east_vacation_reviews` stream without waiting for the next heartbeat. Behaviour tests with a stubbed fetch and the lifted `syncScheduleDaysNow` live in `test/data-layer.test.js` (section A3); the smoke runs the expired-tab scenario end to end in its **own BrowserContext** (own storage and routes, so the main page's poll cannot add refresh attempts to its counters; `session-expired.png`): the heartbeat's single refresh attempt and the banner, a save answered 401 with no retry / no toast over 12 s, a Rules edit whose upsert 401s, the in-place sign-in that lands the pending POST v1 **and** the blob write carrying that edit with the new bearer, then - after a settle marker, not a fixed wait - a granted refresh **before** the next PATCH. Not routed through `authFetch` (out of A3's list, still `dbAuthHeaders()`): the raw-fetch writes of time off, availability, East, trades' status PATCH, periods, contacts, the snapshot capture and the keepalive flush - they benefit from the poll's proactive refresh only. Still to set in the dashboard (review 2 B): the project's JWT expiry.

### 4.6 Blob autosave - content gate and compare-and-swap (Prompt 16 A4, 9/23)

The scheduler's tab used to rewrite the shared setup (`call_schedule_data` 'main') every 60 seconds: the poll re-created the vacation and availability arrays, both were dependencies of the ONE autosave effect, and its blob leg upserted the whole blob with a fresh `updated_at` on every run - no change check, no compare-and-swap - so two scheduler sessions re-triggered each other on every adoption and a stale copy on a slow device could overwrite a Setup edit made on the other (the 9/23 review, item C). Now the autosave is **two effects** (`index-source.html`, "Supabase: Auto-save on changes"): the schedule_days leg keyed on `[loaded, schedule, vacations, availabilityRows, saveTick]` exactly as before (CAS per day, the empty-save guard, the one-shot `allowWipeSaveRef` consumed there), and the blob leg keyed on the setup state **alone** - `[loaded, surgeons, surgeonRules, groupRules, holidays, settings, lastPublished, lastGenerate, saveTick]` - so nothing the poll refreshes can re-fire it (the same hydration window, `loadFailedRef`, `canWriteBlob` and `blobLoadedRef` gates, the same wipe guard). Its write is `saveBlobNow` (serialized through `blobSaveChainRef`, counted in `blobSaveBusyRef`): **(1)** a content gate - `helpers.js blobSignature` (the seven blob keys, JSON with keys sorted at every depth because jsonb reorders them, a null top-level value read as absent) against `lastBlobJsonRef`, which `adoptBlob` records through `adoptBlobState` (what the local state becomes under the same field-by-field rules; `blobLocalRef` follows the committed setup state for that merge) and every 2xx updates - an equal signature is not written at all, so adopting another session's write never produces a write of our own; **(2)** `PATCH /rest/v1/call_schedule_data?id=eq.main&updated_at=eq.<blobTsRef>` (`is.null` before any stamp) with `Prefer: return=representation` through `authFetch`, body `{ data, updated_by, updated_at }` - never an upsert; **(3)** a 2xx **with a row** stamps `blobTsRef` from the RETURNED `updated_at` (PostgREST renders the timestamptz as `...+00:00` with microseconds, not the `...Z` string we sent, and the poll's equality check and the next CAS must match a later GET) and remembers the signature; **(4)** a 2xx with **zero rows** means the row moved under this session: `reloadBlobAfterMiss` re-reads it, adopts the newer copy, toasts "Setup changed elsewhere - reloaded", sets the status and does **not** retry the write (the local edit is superseded, the scheduler is told); a re-read row that already holds the payload's content is this session's own earlier write of the same edit (the keepalive flush landed first) and counts as a silent save - stamp and signature adopted, no toast, no second PATCH; when no 'main' row exists at all (a project before its first seed) one `POST` with `return=representation` inserts it; **(5)** an HTTP failure throws `blob save failed: HTTP <status> ...` for the effect's existing catch (401 / 403 / other classification, the session-expired banner rules of A3). The keepalive flush's blob leg is the same gate and the same CAS PATCH with `keepalive: true` (an unchanged blob is not sent, so a phone lock no longer re-stamps the row for every other session's poll; a blob write already in flight owns the stamp, so the flush skips its blob leg and keeps the payload armed; zero rows -> `reloadBlobAfterMiss`; a rejected response re-arms the payload), and the flush's own PATCH joins the write chain in turn (`blobSaveBusyRef` / `blobSaveChainRef`), so the debounced run of the same edit - whose 800 ms timer may fire before the flush's response arrives - waits for it and skips on the signature instead of sending a second PATCH over the same stamp (the loser of that race used to miss the CAS and toast "changed elsewhere" for the session's own write). The factory reset stamps `blobTsRef` with its clear's `updated_at` (the sent string - PostgREST compares instants, so the CAS matches) and forgets the signature; `adoptBlob` ignores the `{ _intentionalClear: true }` marker without recording a signature, so even when the echo of the clear (realtime or the poll) is re-read inside the debounce the follow-up autosave still PATCHes the defaults over the marker. New with the split: `pendingSaveRef` is released by the leg that landed its payload (the days leg on a sync that reported ok, the blob leg on a 2xx, a skip or a reload) - before, only the blob leg's 2xx cleared it, so a member's or a day-edit payload stayed armed for the life of the tab. Unchanged: the wipe guards, the snapshot rules, `dbAuthHeaders()` on every write. Behaviour tests with a fake PostgREST row (real CAS semantics) and the lifted `adoptBlob` / `refreshBlobRow` / `saveBlobNow` live in `test/data-layer.test.js` (section A4): two polls over an unchanged row write nothing, one Setup change writes exactly once with `updated_at=eq.<last seen>`, a zero-row answer reloads and does not retry, two sessions adopting each other's blob do not ping-pong (two PATCHes total), the missing-row insert, the 401 throw, the silent same-content miss, the flush / debounce race of one edit (one PATCH, no toast) and the reset's echo (the defaults still written over the marker); the smoke asserts that a day edit and a realtime schedule echo write no `call_schedule_data`, that the Rules save lands once as the CAS PATCH, that a Rules edit hidden inside the debounce goes out as the keepalive CAS PATCH carrying the previous write's stamp, that the keepalive-busy flush sends no blob write while the setup is unchanged, and that no `call_schedule_data` write follows the seed import's merge PATCH (the adoption's signature equals the state).

### 4.7 Write retry - a failed write stays red and re-sends itself (review 9/27 Do first 2, 9/30; branch `fix/day-write-network-failure`)

Until 9/30 a day write whose fetch **rejected** (offline, a DNS failure, a timeout - `authFetch` rethrows) threw out of `syncScheduleDaysNow`'s loop into `syncScheduleDays`' catch, which only toasted: no status, no retry, `lastSyncRef` not even updated for the days that had landed, and the header went on saying "Synced"; an HTTP 5xx retried every 5 s and toasted every 5 s for as long as the outage lasted; the blob leg said "Save failed - retrying" but nothing re-fired it, and leg 1 (the next poll's re-created arrays) overwrote or released `pendingSaveRef`, silently dropping the failed Setup change. Days recovered only by accident, through the poll. Now:
- **Day leg.** Each day's `postDayRow` / `fetchDayRow` / `patchDayRow` runs inside a try whose catch maps a rejection to `{ error: "network error: ...", status: 0 }`, so it takes the existing failed branch (the day stays un-advanced in `lastSyncRef` and its version unchanged, so every retry re-sends the same CAS write). The 401 / 403 branch still comes first and arms no timer; there is still exactly ONE `scheduleDaySyncRetry();` call site; the wipe gate still precedes the first write. `daySyncStreakRef` counts consecutive failed runs of one kind (`daySyncFailKindRef`: "retry" - a network error or a 5xx -, "401", "403"; a failure of another kind starts a new streak, so it toasts and backs off from 5 s - review 9/30): the retry waits `helpers.js syncRetryDelay(streak)` - **5 s, 15 s, then 60 s** - and only the streak's **first** failure toasts ("Couldn't save schedule changes - check your connection." for status 0). A run that fails nothing (or finds nothing to write) ends the streak (`daySyncSettled`: streak 0, an armed retry cleared, the red line cleared), and so does a run the wipe gate blocks (review 9/30: a retry never carries the one-shot grant, so an intentional clear that failed offline is blocked on its retry - the header then shows "Wipe blocked - schedule not changed", not a "retrying" that nothing does).
- **Two failure lines, React state.** Each leg keeps its unresolved failure in its own state - `daySyncFail` (schedule_days) and `blobSyncFail` (the shared setup) - set when a write fails, cleared only when that leg's next write lands. The header shows `helpers.js syncFailLine(daySyncFail, blobSyncFail)` in red (`hdr-sync-failed`: "Schedule: Save failed - retrying", "Setup: Save failed - retrying", both joined by " | " - each part names its leg, since a green "Saved" of the other leg can sit beside it) beside the transient `saveStatus` ("Saved", "Saving generated days" - emptied when a write fails), and says **"Synced" only while both lines are empty**. So a later day "Saved" can never clear a failing blob's red line, and vice versa; the blob leg's two guard exits ("Save blocked - empty data not written", "Not saved - shared setup not loaded") show on its line too (review 9/30), so a day write's emptying of `saveStatus` cannot hide them. Nothing reads `daySyncBusyRef` for display (it can stay above 0 by design).
- **Blob leg.** `blobWriteFailed(text, kind)` (the effect's catch; kind "retry" / "401" / "403", a new kind starts a new streak) sets `blobSyncFail` and, for "retry", arms the same backoff (`blobRetryRef`, `blobFailStreakRef`); a 401 arms no timer but stays owed (`blobDirtyRef` - the sign-in / a granted refresh re-send it, as in the day leg); a 403 is **not owed** (review 9/30: the poll and 'online' never re-send a write this account may not make - a new Setup edit or a reload tries again); `blobWriteLanded()` runs on every exit of `saveBlobNow` that did not throw (saved, skipped - the row already holds the content -, landed earlier, reloaded - a newer row replaced the change, and said so). An owed Setup write is re-fired (a `saveTick`) by the blob retry timer, the window **'online'** event, the 60 s poll (`refreshAll`, after its reads; not while the session is known dead) and the sign-in re-run's leg A - whether or not `pendingSaveRef` is still armed - and the keepalive flush builds the current state when a leg still owes a write (`blobDirtyRef` or `daySyncFail`) and `pendingSaveRef` was released, through the same gates and the same diff.
- **'online'.** A window `online` listener (none in public mode; its cleanup also stops both retry timers) calls `resyncPendingRef.current("online")`: the days re-sync at once (a success clears the armed backoff timer) and an owed Setup write re-fires. `resyncPendingRef` does nothing while signed out or while a switched account's re-run has not adopted the tables (`switchedUserRef`).
- **Account switch and sign-out (review 9/30).** The retry state belongs to the account that owed the writes. A different account signing in (`adoptSignedInUser`'s switched branch, beside the A3 drop of `pendingSaveRef`, synchronously before the profile read makes it a writer) runs `resetWriteRetryState()` - both timers cleared, `blobDirtyRef` false, both streaks and kinds reset, both red lines "" - and clears `blobLoadedRef` / `blobTsRef` (the ONE place `blobLoadedRef` turns false): the previous account's local setup is not a read of this account's, so the blob leg and the keepalive flush's blob leg stay shut until the re-run's read (or, if that fails, the poll's) ADOPTS the row. Otherwise the blob timer, the poll, 'online' or the flush could send the previous account's failed Setup change under the new JWT. Sign-out only stops the timers (`clearWriteRetryTimers`); what is owed stays for the same account signing back in.
- **What stays the same.** `payloadLooksWiped`, the one-shot `intentionalScheduleWipeRef` (spent at enqueue), the wipe gate before the first write, the snapshots, the CAS on `version`, `loadFailedRef` and every autosave gate. A PATCH whose request landed but whose answer was lost is re-sent against the old version, matches zero rows and takes the existing conflict reload (safe; it toasts "Changed by someone else - reloaded"). The poll de-dup ("Worth doing") has NOT been done here - it had to wait for this.
- **Header while the schedule is unread (Faraz 9/29).** While no `schedule_days` read has been taken in (`daysReadOk` false) the header keeps **"Schedule not loaded"** throughout: the autosave legs refuse exactly as before while `loadFailedRef` is up, but they set `LOAD_FAILED_STATUS` ("Not saving - data failed to load") only when the days were read once (`daysReadOkRef`) - a session that had read them and lost a later read still says it. The unread line renders whatever the status line says.
- **Proof.** `test/data-layer.test.js` section DF2 lifts the day leg with its retry timer, the blob bookkeeping, the re-send bridge, the 'online' effect and leg 1 of the autosave verbatim and runs them against rejecting writes and a fake clock (backoff 5/15/60/60, one toast per streak, one landed PATCH against the same version, a success clearing an armed retry, the owed Setup write surviving leg 1 and re-fired by 'online' / the timer / the poll, a day "Saved" leaving the blob's red line, the unread header); the smoke aborts a day's CAS PATCH (`abortDayWrite`, `route.abort`) and sees the red line with no "Synced" and one toast, the app's own 5 s retry landing ONE PATCH ?version=eq.1 (v2), then a two-failure streak with one toast that the 'online' event lands at once as ONE PATCH ?version=eq.2 (v3) (`day-write-network-failure.png`); its days-fail case samples the header past the 3 s window and requires "Schedule not loaded" throughout.

### 4.8 Startup load and the poll (review 9/27 Do first 4 and 5, 10/1; branch `perf/startup-and-poll`, merged - on main since 7f760d0)

- **The startup load runs its reads at once (Do first 4).** The load effect (`[reloadTrigger]`: the mount run, and the re-run a sign-in of the stored session triggers) used to await about eleven reads one after another before `loaded` - 1.5-3 s on cellular, twice on a signed-in open. Now Leg A (the blob) and Leg B (`schedule_days`) are inner async functions and run in ONE `Promise.allSettled` with every secondary read: trades, notifications, offers, periods, the `client_versions` min-version row, time off, availability, the three East tables and the East vacation reviews. They are independent: Leg B reads no blob state (`loadScheduleDays` / `adoptLoadedDays` / `mergeLoadedDays` / `syncScheduleDays` touch only the day refs), and `refreshAll` has run the same readers in parallel since Prompt 16. What did not move: `setLoaded(true)`, `loadedAtRef` (set once, on the first load) and `switchedUserRef` run only after everything has settled; only the `schedule_days` catch arms `loadFailedRef` (and raises the Do-first-1 banner flag); the days-read placeholders and `daysReadOk` work as before.
- **One toast for the reads that failed.** Parallel toasts replace each other, so the loaders no longer toast during the load: `loadTimeOff`, `loadAvailability`, `loadEastTables` and `loadEastVacationReviews` take `quiet` as a function there - the load's collector - and hand it the sentence they would have toasted (`quiet` true = console only, falsy = a toast, as for every other caller). Since Prompt 28's residual 4 (§4.3) these two read in pages: a failed page hands the collector the same sentence and adopts nothing, and a read overtaken by a newer one is dropped without a word (it returns true - the newer one is on screen). Leg A's failure and its "changed elsewhere" notice on a re-run, and Leg B's failure, go to the same collector, and after the batch `helpers.js combinedLoadToast` shows them in ONE toast, in a fixed order: the schedule, the shared setup, time off, availability, the East feed cache, the East reviews (the two East parts still reach the collector for the scheduler only - Item E4). Offers, periods, trades, notifications and the min-version read stay console-only, as before. Since Prompt 29's merge with main (10/2) the APP-day read of a signed-in load is in the batch too (`loadAppDaysRef.current(sayLoadFail("appDays"))`; it returns at once before the profile read and on `?public=1`) and goes last in the toast (`appDays`, "the APP days", `helpers.APP_DAYS_LOAD_FAIL_TEXT`); the account-change effect no longer reads at once - it owes the account's first read, which the load re-run that follows the profile read pays, and runs it a tick later only when no load run did (a profile read the poll recovered, the in-place "Sign in again" card). Ship review 10/2: ONE read of an account is in flight at a time - a quiet read (the poll, the `refreshAll` a Realtime `SUBSCRIBED` runs on every channel, the owed read) or the load's collector that starts while a read is out joins it (under 30 s old; nothing bumps the read sequence), so the re-run's channel answering `SUBSCRIBED` no longer overtakes the load's read and drops its sentence from the toast; an explicit reload (a Save, Retry, the editor, a Users switch) always reads anew. A `SUBSCRIBED` `refreshAll` still re-reads every other table. The poll's APP read stays quiet and is part of `refreshAll`, so it pauses with the rest in a hidden tab (§21).
- **Generate refuses an unread schedule.** With the secondary reads no longer inside Leg B's try, a failed days read leaves offers and periods loaded, so `runGenerate` refuses explicitly while no `schedule_days` read has been taken in (`daysReadOkRef`; `GEN_DAYS_UNREAD_MSG`), before the offers verdict and the busy flag. Before, the refusal was indirect (offers and periods unread) and lasted only until the first poll read them.
- **... and unread vacations / availability (Prompt 28 ship review, 10/2).** A failed time_off or availability read leaves `timeOffRows` / `availabilityRows` at their initial `[]` (the collector's one toast, then nothing records it), and a run over them ignores every vacation and every No primary day - no `schedule_days` trigger checks either. `runGenerate` now also refuses, right after the days refusal and before the offers verdict, while either list has never been read this session (`timeOffReadSeqRef` / `availabilityReadSeqRef` `.adopted` still 0; `GEN_TA_UNREAD_MSG`, or `GEN_DAYS_LOADING_MSG` while the load runs); a later failed poll keeps the rows on screen and does not refuse. The offer painter gets `availabilityRead` (`availabilityReadOk`, set only by an adopted `loadAvailability` read): until then its No primary brush is disabled and one alert line (`ofp-np-unread`) says the person's No primary days could not be loaded (the server keeps the writes right - `np_kept`, NP009 - but the sheet would show none and could lift none). Proof: `test/data-layer.test.js` (DF4's lifted head, the P28 ship-review pins) and the smoke's Do first 4 step (every time_off / availability GET 500: the painter's line and the disabled brush, Generate refused with no preview and no write).
- **Review fixes (10/1).** *Account switch:* with the reads in parallel, time_off / availability can land before the re-run's `schedule_days` read and re-fire leg 1 of the autosave with the previous account's map - so leg 1 now returns while `switchedUserRef` is up (the gate `resyncPendingRef` already had), and its 800 ms timer re-checks `loadFailedRef || switchedUserRef` when it fires (a timer armed before a switch, or before the same run's days read failed, writes nothing); `adoptSignedInUser`'s switched branch also resets the local map to a copy of `lastSyncRef`, so a later merge cannot keep the previous account's unsaved day edits as local changes. *The toast:* one failed read keeps its reader's sentence; two or more are ONE compact sentence naming each read by its short name with one piece of advice ("then Retry or reload" only while the Retry banner is up) and the "Setup changes won't save" clause for the scheduler only (`combinedLoadToast(fails, { retry, isScheduler })`); `mergeLoadedDays(fresh, sink)` hands its empty-read tripwire sentence to the load's collector (key `daysEmpty`, a notice kept verbatim, like `blobMoved`). The "changed elsewhere" notice reads what was owed when the run started (`setupOwedAtStart`), not when the blob lands. Generate's refusal says "still loading" before `loaded` (`GEN_DAYS_LOADING_MSG`). *The poll:* the interval's full tick skips when a full refresh started under 30 s ago (`pollFullRecent` - an iOS PWA brought back fires the overdue interval right after the catch-up); a clock set backwards counts as due in `pollCatchUpDue` / `eastPollDue`. Left as they are, with reasons in the review's report: no in-flight guard on `refreshAll`, the `SUBSCRIBED` handler not routed through `pollTick`, `lastEastPollAt` not seeded from the load's East read, the 50vw toast width cap (Do first 8).
- **Review fixes 2 (10/1).** *The Setup clause:* the load effect closes over `reloadTrigger` only, so the `isScheduler` in its closure comes from the render that bumped it, before the profile effect moved the state (false on app open and after a sign-in, still true right after a switch from the scheduler to a member). The role is now read when each sentence is built, through `isSchedulerRef`. The profile effect sets the ref together with the state, and it is declared above the load's effect, so the re-run started by `adoptSignedInUser`'s commit already reads it. The blob read's own sentence, the compact toast's options and the "changed elsewhere" notice all use it. *A write in flight at a switch:* when a day-sync run of the previous account is still queued or in flight (`daySyncBusyRef > 0`), the switched branch waits once on `daySyncChainRef`. If the map is still the copy it set (an updater compares the latest state), it replaces it with a fresh copy of `lastSyncRef`. A write that landed after the copy then cannot read as a local edit, which a later merge would keep and leg 1 would write back under the new JWT. *Leg 1 after a switch:* dropping `switchedUserRef` changes no state, so a change made through `setSchedule` alone while the flag was up waited for the next trigger. The end of a switched run now calls `resyncPendingRef.current("switch")` once the flag is down. The bridge keeps its own gates (`loadFailedRef`, signed in, the flag), and the adopted table alone is an empty diff. Known edge, unchanged: a sync run of the previous account that was queued behind a hung write and starts after the switch still sends that account's map under the new token (the previous account's runs 401 at once while its session is dead, so a queue needs a hung request). The same family (re-check 10/1, pre-existing): a previous-account write still in flight that lands AFTER the switched re-run adopted its schedule_days read resets lastSyncRef to that run's snapshot, so the next leg-1 run can PATCH the older value back under the new account (before this branch the next poll did the same within 60 s); a later fix would apply each written day onto the current lastSyncRef or skip the bookkeeping when the account changed during the run.
- **The 60-second poll pauses in hidden tabs (Do first 5).** `setInterval(refreshAll, 60000)` ran whatever the tab's state - 14 GETs a run, all of `schedule_days` and the East jsonb among them, about 840 requests an hour per desktop tab - and at the sign-in card, where its authenticated reads only logged "read skipped". The interval now runs `pollTick` (`POLL_MS`), whose mode is `helpers.js pollTickMode`: **skip** at the sign-in card (no signed-in user, not `?public=1`) and in a hidden `?public=1` tab; **head** in a hidden tab of a signed-in person - the same `auth.ensureFresh()` / re-send head as `refreshAll` (Prompt 16 A3's token upkeep needs the 60 s cadence), the notifications read (background browser pop-ups: `sendBrowserNotif` fires only while the page lacks focus) and the re-send of an owed Setup write (§4.7); **full** = `refreshAll` otherwise. A `visibilitychange` listener of its own inside the load effect (removed in the cleanup with the interval) catches up at once with `refreshAll` when the tab is shown and the last full refresh - the load counts - started more than a minute ago (`pollCatchUpDue`). Inside `refreshAll`, `east_feed` and `east_forecast` are read every 10 minutes (`EAST_POLL_MS`, `eastPollDue`; also on the first run after a load and on the run after a failed read - `refreshEastTables`, `loadEastTables(true, overridesOnly)`), while `east_overrides` and the East vacation reviews stay on every run (the client-side East claim gate needs fresh overrides - review section 5); a Refresh in Setup > East feed re-reads all three as before. Unchanged: the realtime `SUBSCRIBED` handler and the "Schedule not loaded" Retry still run `refreshAll`, and the other `visibilitychange` listeners (the keepalive flush, A3's `ensureFresh`, the version check, the shift clock) are untouched. The midnight rollover still re-renders through the shift clock (30 s) and the notifications read.
- **Proof.** `test/data-layer.test.js` section DF4 lifts the load's body verbatim and runs it against deferred stub reads: all eleven reads in flight before any answers, `setLoaded` after the last answer whichever it is, one toast in the fixed order whatever order the reads fail in, `loadFailedRef` armed by the days failure only, the re-run's merge / unchanged-row / moved-row paths; plus `combinedLoadToast` and the `runGenerate` refusal's place. The smoke's "Do first 4" page (its own context and token, Realtime silenced) holds the blob read 2.5 s and answers time_off / availability 500: every startup read is issued before the blob answers, the header says "Connecting" until it does, and both failures arrive in one compact toast on each of the two loads (the recorder logs every showing; the re-run's blob read is held until the mount run's toast has gone, and its toast, measured at 375 x 812, stays under 20% of the screen height); Item E4's scheduler page requires its two East reads named in one compact toast. The 10/1 review fixes are run in DF4 too: a switched re-run where time_off / availability land before a slow or failed `schedule_days` read drives the lifted leg 1 and syncs nothing of the previous account's map, a timer armed before a switch or before a failed days read writes nothing, the switched branch's map reset, the tripwire through the collector, the start-time "changed elsewhere" decision, and `runGenerate`'s head run with the days unread; the real time_off / availability loaders' collector path is run in the E4 loader lift; DF5's stub records the poll's `quiet` argument. Review fixes 2 are run there as well. Every lifted load gets a stale closure `isScheduler` (the opposite of the role), so a read of it fails the toast checks. The lifted profile effect sets the ref before or during a run: the scheduler and the admin get the clause; a viewer, the office, a surgeon, a failed profile read and `?public=1` do not, even right after a switch from the scheduler. The lifted switched branch is run with a pending day-sync queue (the landed value is adopted once it drains; a map replaced meanwhile is left alone; an idle queue is not waited on). The real `resyncPendingRef` is driven with the lifted leg 1: a `setSchedule`-only change made under the flag is sent once the run ends, and nothing is sent when the days read failed. Section DF5 lifts `refreshEastTables` / `refreshAll` / `pollTick` / the catch-up listener against stub readers, a stub `document` and a stub clock (each mode, the 10-minute East cadence, the catch-up threshold) and `loadEastTables`' overrides-only mode; the smoke's "Do first 5" pages take over the 60 s interval and the page's visibility and clock from an init script and count the reads of one tick: hidden = notifications only, shown after 61 s = `refreshAll` at once, a visible tick a minute later = no `east_feed` / `east_forecast`, eleven minutes on = both again, the sign-in card = nothing.

### 4.9 An Auth outage is not a sign-out (review 9/27 Do first 7, 10/1; branch `fix/do-first-6-9`, merged - on main since c6e4976)

*Prompt 29's merge with main (10/2): `save_app_days` goes through `authFetch` like every write - a 5xx from it is a failed save ("may or may not have gone through"), never a sign-out; a 401 whose forced refresh meets an Auth 5xx / 429 / 408 leaves the session alive (`auth.sessionExpired` false), so My APP days and the day editor's APP line say "Your session couldn't be refreshed - nothing was saved. Try again in a moment." (`helpers.appDaysErrorWords(body, status, { sessionExpired })`), and "Your session expired - sign in again" only once the session is known dead. Ship review 10/2: the day editor keeps a refused save's words on screen even when the reload after it failed (they show under its "APP days could not be loaded" line; ⟶ 11/17, Prompt 35: "APP shifts and vacations could not be loaded"), and its words are its own (`appDaysErrorWords(..., { where: "editor", reloaded })`: "The APP line was reloaded - set it again if it is wrong." / "Check this day's APP after the next refresh ..." - never "My APP days"); a 5xx without a PostgREST code (a gateway page or its own JSON) is "may or may not have gone through", and My APP days reloads after such a save or a lost connection (`helpers.appDaysSaveUnsure`) and says whether that reload landed ("The calendar was reloaded - save again if a day is missing."). ⟶ 11/17 (Prompt 35): the editor's words are now "The APP lines were reloaded - set them again if one is wrong." / "Check this day's APPs after the next refresh, then set them again if one is wrong.", and My APP shifts' "The calendar was reloaded - save again if a shift is missing." - section 27.*

Until 10/1 any non-2xx from GoTrue counted as a dead session: a brief 5xx or a 429 at open made `auth.getUser()` clear the stored pair (the person landed on a bare sign-in card, no message - and Face ID users rarely know their password), `ensureFresh()` set `_deadRefresh` and raised the "session expired" banner, and `_probeLinkPair` called a good invite / reset link dead. Now `config.js authAnswerKind(status)` decides every Auth answer: 2xx `ok`; **only 400 / 401 / 403 are `rejected`** (invalid_grant, a bad / expired JWT); 5xx, 429 and 408 are `network`; any other status is `unexpected` - and the session paths treat everything but `rejected` exactly like a thrown fetch.
- **Session paths.** `_refresh` returns `{ error: "network", status }` for a non-rejection (and for a 2xx without an access token); `ensureFresh` marks the pair dead only on an explicit `rejected` from the shared refresh (else `reason: "network"`: pair kept, no `_deadRefresh`, no banner, the next poll / write tries again); `getUser` answers `{ user: null, error: "network" }` for a non-rejection of `/auth/v1/user` **without** a refresh attempt, and after a 401 / 403 clears the pair only when the shared refresh was rejected; `_probeLinkPair` answers `dead` only on 400 / 401 / 403 from either request (a 5xx there is the probe's existing network verdict: the live pair kept, the card opens).
- **The card at mount.** When the stored session's check comes back `network`, the sign-in card shows `helpers.SESSION_UNREACHED_MESSAGE` ("Couldn't reach the server to confirm your session - check your connection and try again.", the biometric tile's line, now one constant) in a `role="alert"` box (`data-testid="auth-unreached"`) with a **Retry** (`data-testid="auth-retry"`, `retrySessionCheck`: a live session signs in, a rejected one leaves the card with "Session expired. Please sign in with your password to refresh.", still unreachable shows `SESSION_STILL_UNREACHED_MESSAGE`); the password form stays below it. Any sign-in clears it (`adoptSignedInUser`); so does Sign out. Review fix 10/2: the Retry has its own busy flag (`retryBusy`, "Checking") - a hung check no longer disables Sign in, which the notice itself offers - and numbers its check (`sessionCheckReqRef`): `adoptSignedInUser` and a Sign in press bump it, so a late answer is dropped (never an `adoptSignedInUser` of the stored account over the one that just signed in, never a "Still couldn't reach" after a sign-in). Second review fixes (10/2): nor does it change the stored session - `getUser(opts)` compares the stored pair with the one its request started with; when it changed meanwhile (another account signed in, a sign-out, ensureFresh rotating the same account) a 401 / 403 about the old pair is never refreshed or cleared, and `getUser` asks once more about the pair stored now (`{ again: true }`; a second change answers `network`, nothing stored answers no user). `_refresh` drops an answer whose refresh token is no longer the stored one (`{ error: "network", stale: true }` - never stored over a newer sign-in, never signing a signed-out device back in), and `ensureFresh` raises no banner when its rejected refresh was about a pair no longer stored.
- **No hung buttons.** `auth.signIn` and `auth.resetPassword` follow `updatePassword`: the fetch inside try/catch ("No connection - try again"), `res.json().catch` (a 5xx or 408 reads "Couldn't reach the server (HTTP n) - try again" whatever its body - review fix 10/2, `config.js authServerDown`: a JSON 503 "Service Unavailable" or 500 "Database error querying schema" gave no hint to try again later; since the second review fixes GoTrue's words ride along inside the brackets when the body is a JSON error - `authServerDownMessage`, "Couldn't reach the server (HTTP 500: Error sending recovery email) - try again", at most 140 characters - so a persistent SMTP failure keeps its diagnosis; a 4xx and a 429 keep GoTrue's own words, "... failed (HTTP n)" without them), and a 2xx without a session is not taken for a sign-in. A day write's 401 while the refresh is only failing (no banner) toasts "your session couldn't be refreshed; the change goes out once it is", like the blob leg - not "your session expired. Sign in again." (review fix 10/2). `submitReset` carries a `.catch`; both "Back to sign in" buttons call `backToSignIn`, which ends the shared `authBusy` at once (a hung reset no longer leaves Sign in disabled) and bumps `resetReqRef` so the abandoned request's late answer is dropped.
- **Proof.** `test/data-layer.test.js`: the "DF7 ..." checks in the A3 harness (the classifier; `ensureFresh`, `authFetch`, `getUser` against a JSON 503, a 429, a 408, an HTML 502 and a 500 - pair kept, no banner, the next call refreshes again; signIn / resetPassword never reject; "DF7 stale pair (review 2)": a pair that changed while getUser's or a refresh's request was out is never refreshed over, cleared or flagged) and in the B7 harness (a good link meeting 503 / 429 / an HTML 502 on either probe request is kept, not dead); section DF7 lifts the mount branch, `retrySessionCheck` (with a held check overtaken by a sign-in), `submitReset` and `backToSignIn` and runs them against stubs (an unhandled rejection there is a FAIL line, not a crash of the suite), plus the source pins; the B7 harness also covers a 2xx refresh without a pair (not dead). The A3 / P20 / P21 cases that answered an unexpected refresh with `resp(500, ...)` now use `refreshSentinel()` (400 - the rejection the 500 used to mean) and assert no refresh went out (`noRefresh`). Not in the smoke (its Auth routes answer 400 / 401 only).

## 5. Rules engine (`rules.js`) — pure functions

```js
// Evaluate a recurring pattern against a date
matchesPattern(dateStr, { weekday:"Mon", nth:[2,4] })              // 2nd & 4th Monday of the month
matchesPattern(dateStr, { weekday:"Fri", nthWeekOfMonth:3 })       // Friday of the 3rd week (the week containing the 3rd Wednesday)
matchesPattern(dateStr, { weekday:"Sun", beforeNthMonday:[2,4] })  // the Sunday immediately before a 2nd/4th Monday

// Eligibility — the single chokepoint every assignment and every rebalancing move passes through
eligibility(ctx, dateStr, role, surgeonId) → { ok: bool, hard: [reasons], soft: [{reason, weight}] }
```

`ctx` bundles: roster, `surgeonRules`, `groupRules`, timeOff map, availability rows, East feed (busy-day set for
Khan, derived Fierce weeks), holidays, the schedule so far (for consecutive-day and monthly-cap checks), and tallies.

Hard blocks (any → `ok:false`): inactive on that date; `time_off` covering the day (vacation — blocks the day itself
*and, for primary only, the day before*, because the shift ends 07:00 on the vacation day — `groupRules.dayBeforeRules`, H; there are no no-call days); `availabilityMode` semantics violated (whitelist: any
`available` row for that surgeon in that month makes uncovered days ineligible; `unavailable` rows always block;
`backup_only` blocks primary; `no_backup` blocks backup); recurring `recurringUnavailable` (primary only since 9/22); `hardNeverWeekdays`
(Khan: Tue/Thu — since 9/30 hard only within 56 days of the placement, `hardNeverWeekdaysNoticeDays`, Prompt 23 below; Acton: Tue since 9/22 evening, Prompt 12 X — both primary only, `hardNeverWeekdaysRoles`; Sarkar has none since 9/22 evening); Khan **primary** on an East busy day (backup is allowed — `eastBlocksBackup:false`);
Philip's day-before-Aledo (primary only — `aledoDayBeforeRoles`, H); Fierce's weekday pattern outside his derived weeks (primary: Tue/Thu none, Mon backup-only, Wed preferred,
Fri/Sat/Sun only as one Fri+Sat+Sun block; backup every day since 9/22); Sarkar outside her windows (both roles; `daysPerWindowWeek` is a soft target since 9/22 evening); already
holds the other role that day; `backupOptOut` on a backup slot (I); would exceed `maxConsecutiveDays` (primary-only count by default,
`groupRules.countBackupInConsecutive` toggles; real days unless `holidayUnitCountsAsOneDay`, A); would exceed `monthlyCap.primary` (primary placements only — see the
9/22 paragraph below); Philip's `backupCap`.

**Backup is open to everyone (9/22, Prompt 12 I).** Every weekday-pattern, outreach, OR-day, Aledo and Clinton rule above
restricts *primary* only; a governed month's explicit list restricts the roles its `explicitListMonths` entry names (a plain
`'YYYY-MM'` = primary only; `{ month, roles }` = exactly those roles — Burchett's November and, since 9/23, December lists
govern both; Acton's November entry left with Prompt 12 Y). A scope change is data: 9/23 flipped Burchett's December entry
to the object form without touching code, and the published December rows were re-checked by hand rather than regenerated.
Vacations, East busy days (primary only), holiday opt-outs, derived-week locks, "holds the other role" and `backupOptOut`
still apply to backup.

**Holiday-unit days (small items, 9/22).** The holiday waiver (`groupRules.holidays.ignoreWeekdayRules`) lifts the
*recurring weekday patterns* only — `hardNeverWeekdays`, `recurringUnavailable`, the weekday allow-list, Fierce's outside-derived-weeks
pattern, the Aledo rules and the recurring whitelist. An **explicit dated list is never waived**: in a governed month
`whitelist-month` stays hard on a holiday-unit day (Burchett's December list omits 12/24 on purpose, so he cannot hold
the Christmas unit; 12/25, 12/31 and 1/1 are on it), and so does Philip's weeks list (`outside-available-weeks` —
Memorial Day 2027 sits outside his listed weeks). Still enforced on holidays as before: vacations, East, derived locks,
Sarkar's windows, caps, `maxMajorHolidays`, `backupOptOut`.

Soft penalties (weights configurable in `groupRules.weights`): `recurringAvoid` / `avoid` rows (medium), Philip on an
Aledo week (strong), `prefer` rows (negative), weekend-style mismatch (block-style surgeon on a lone Sat, etc.), holiday
preferences (`neverThanksgiving` is hard; `maxMajorHolidays` hard once reached; alternating-days preference soft),
back-to-back weekends, backup on the day right after a primary day (mild), distance from monthly target.

**Prompt 23 (Faraz 9/30) — four generic keys (Khan's new call preferences; rules doc §3 Khan, §8 item 23).**
`primaryContribution: "weekdays"` (the mirror of `"weekends"`): a primary on a weekday (outside `weekendUnit.days`) or a
standalone Friday → soft `weekday-primary` at −`weights.weekendContribution`; no block bonus, no backup term; never on a
holiday-unit day; `weekendUnitPatterns` carries it as a unit-level term (skipPatternSoft). `standaloneFriday` +
`noLoneWeekendDay`: the `friday` weekend pattern (§6) and the **hard** `lone-weekend-day:<Sat|Sun>` for primary (the partner
day held — schedule or assume-slots — or a holiday cut, or a dated row / offer of his lifting it; a dynamic reason, in
`HARD_REASONS`, the board's "weekday patterns and stated availability" category and the painter's confirm words).
`weekendCap { perMonth, countsEast, roles, days, weight }`: soft `weekend-cap:<n>` at `weight` per weekend over n, a weekend
counted once in its Saturday's month (Silvis `roles` on `days`, or East-busy — `rdEastBusyOn`: feed + overrides, standing,
forecast ≥ threshold outside the coverage, never a home day), on the weekend's first held counted day, only when the East
data do not already count it; a weekend not yet on `ctx.schedule` (a candidate) pays when the month then counts more than
n (a candidate day of a weekend that already counts through another day he holds there pays nothing - review 2, 10/1),
a held one when it is past n in the month's order (East weekends, then his locked weekends, then by date), so a finished
schedule's terms add up to weight × (count − n) (review 10/1 - it read weight × (count − n) on every held weekend);
`rules.weekendCapCounts(ctx, id, month)` lists the counted weekends. `hardNeverWeekdaysNoticeDays`:
`hard-never-weekday` only for a date ≤ N days after `ctx.today`; beyond it the soft `hard-never-beyond-notice:<wd>` at
`weights.hardNeverBeyondNotice` (code default 3 = medium: at the default `weekendContribution` 3 it equals the weekday bonus,
so a far Tue/Thu nets 0 - allowed, never preferred; a higher `weekendContribution` makes it preferred again unless this weight
rises too). A slot the surgeon already **holds** on the **standing** schedule reads the soft term inside the notice as well
(review 10/1: `rdStatic` flags the notice-bound reason, `eligibility()` swaps it for the soft term when the standing holder
of the evaluated slot and role is him) - a new placement (open slot, someone else's slot, a preview's own new row, every slot
the generator places) stays hard. Review 2 (10/1): the standing schedule is **`ctx.heldSchedule`**, a `{ day: { primary,
backup } }` snapshot `buildContext` takes of `input.heldSchedule`, else of `input.schedule` as given (`rules.heldSnapshot`;
a copy - later in-place writes to `ctx.schedule` never change it; a non-object warns and holds nothing); `eligibility()`
never reads the holder on `ctx.schedule`. Callers: the app's main context (saved rows) and Generate use the default; the day
editor's draft context passes `heldSchedule: ctxInputs.schedule` (the saved rows); `scripts/publish-preview.js` passes the
live rows to `buildLiveContext`, and `preflight()` installs the live holders from the plan (`plan.live`, else
`standingOf(plan)` = the final map with the planned changes put back when the plan carries a `changes` array, and
nothing held when it carries neither - 10/1 follow-ups; `main()` always passes `plan.live`) for its evaluation and
restores the ctx's own after;
`generate()` narrows it for the run (`genRunHeld`: outside the range the caller's snapshot, inside it only the rows the run
starts from - the locks / fixed slots `genSeedLocks` keeps - that the caller's snapshot holds with the same surgeon) and
restores it in its `finally`, so `genEvaluate` / `genDiagnostics` read the run's own placements as new.
**`ctx.today`** = `input.today`, else the Central date read once by
`buildContext` (`rdTodayCentral`) — `eligibility()` never reads a clock; tests pin a fixed today (`test/seed-adapter.js`
`SEED_TEST_TODAY` 2026-11-23). Malformed values warn once and are ignored (the notice: the rule stays hard everywhere).

**Rest between call stretches (Faraz 10/18, Acton's request; rules doc §3 Acton, §8 "Decided ... rest between call
stretches" and item 27) — `restBetweenStretches { minDaysOff, weight }`.** A generic SOFT key, any surgeon (Acton
`{ minDaysOff: 2, weight: "medium" }` in the seed). `buildContext` reads it into `P.restBetween = { minDaysOff, weight }` (the
weight resolved to a number of the weights table; `minDaysOff` a whole number 1–14, the weight a weight name whose table value
is a number, a number or a numeric string, at 0 or more - "medium" when absent; anything else warns once and is ignored; 1 day
or a weight of 0 has no effect). In `eligibility()`, beside `long-run` in the schedule-shape soft section (only when no hard
reason stands - it never blocks, so a claim or a trade carries it as a note), the **stretch** through the evaluated day is
grown with `holdsAny` (primary or backup - `ctx.schedule`, the assume-slots and the evaluated slot): the held day next to
either end joins (days in a row), and so does a held day that a held day of the stretch links to (`rdRestLinks`: the other
weekend-unit days - `groupRules.weekendUnit.days` - of its Fri–Sun weekend and the other days its holiday unit owns -
`ctx.holidayByDay`, so a day listed in two units is the last one's - by membership, the same from both sides), transitively, so a split Fri + Sun is one stretch and so are a unit and the weekend
it shares a day with; every held day between the stretch's first and last day belongs to it (review 10/18: a unit's days
need not be consecutive - `ctx.holidayUnitsGapped` lists the units whose owned days are not, none in the seed; a day that
is no date is skipped there, never a throw - so a held day between two held days of such a unit joins them, read the same
from any day). A side is short when he holds a day 2 .. `minDaysOff` days beyond the stretch's end: `short-rest:<days off>` at
`weight × (minDaysOff − days off)` per short side, read **only on the stretch's first day** (the rest before it) **and its
last day** (the rest after it), one entry per day (both sides summed, the shorter named). So a candidate pays for the rest
its placement shortens and an inner day pays nothing; a weekend pattern (its members assumed) and a holiday unit fill (the
other unit days assumed) pay once per short side; a finished schedule (`genEvaluate`, the preview) shows each short rest on
each call day on either side of it that the run placed in the range - two entries, counted twice in the run's soft sum
like a back-to-back weekend, or once when the other side is locked or outside the range (`genEvaluate` scores neither; the
generator needs no change: it sums the terms). The run inside a stretch stays the max-consecutive limits' business, and
`holidayUnitCountsAsOneDay` is unrelated (it changes how a run is counted). Words: `short-rest` in `REASON_WORDS`,
`reasonLabel` ("only 1 day off between call stretches") and `softTag` ("short rest: 1 day off"); `helpers.offerRulesWords`
(My rules) and `suRulesSummary`'s Limits line read the key exactly as `buildContext` does; Setup → Rules → Limits field
"Days off between call stretches" (`SU_RULE_FIELDS`, start `{ minDaysOff: 2, weight: "medium" }`; a number input 1–14 and a
low / medium / strong select that keeps a custom weight). Pins: `test/rules.test.js` "10/18 (Acton's rest preference)",
`test/generator-regression.js` (`shortRests` restates the rule on every run and equals the preview's entries; the on / off
runs), `test/data-layer.test.js` "10/18 rest between stretches", `test/importer.test.js` (the blob carries the rule only).

**The East-day switch (Faraz 11/22, Prompt 37; rules doc §3 Khan, §8 item 32) — `eastFeed.backupFreeOnEastDays`.** A
generic per-surgeon key, read only when exactly `true` (`P.backupFreeOnEast`; any other value is ignored, one that is
neither a boolean nor null with a `ctx.warnings` entry); off for everyone until Setup sets it (Khan's is on since 2026-11-30 -
Prompt 41 decision 4, beside his backup number 10; the seed carries it since the same day). `rdBackupFreeOn(P, day)` answers
whether a day is one of his own East CALL days on which the switch acts: a published busy day of any kind
(`P.eastBusy`, the overrides applied) or a standing day, with his East feature enabled - never a forecast day. In the
app it acts only for a feed that blocks primary and not backup (second review 11/22): `ctxInputs`, the preview
script and the publish script derive busy days only for a feed that blocks a role, `buildContext` drops a no-role surgeon's overrides and
standing days with a warning each, and where East days block backup no backup is placed there; the checkbox title
names the condition and the summary appends "(no effect while East call days block backup)" or "... block no role)".
The switch works both ways. (1) In `eligibility()` a BACKUP on such a day pushes none of the
five schedule-shape softs (`backup-after-primary`, `long-run`, `short-rest`, `back-to-back-weekend`,
`pattern-mismatch`). (2) When his OTHER days are judged, a day he holds as backup only on such a day is not a held
day for the any-role run, the rest between stretches or the back-to-back test (`holdsShape`, which is `holdsAny`
without the switch): the any-role run ends at it, so his other days read exactly as they would with no backup there.
The first build did (1) only; the independent review of 11/22 showed that the terms then landed on his neighbouring
days and his total shape penalty rose with the switch on. Nothing else moves: the hard section is untouched (the run
walk carries a flag per run, and the hard max-consecutive reads through the day as before), a primary is never
exempt, the weekend-style test still reads the day as held, and his other soft terms stay - among them `weekend-cap`
(it reaches a backup only when `weekendCap.roles` lists backup), `weekend-backup` and the unit's
`weekendBlockPenalty`, none of which his rules put on a backup. In `weekendUnitPatterns` the style term of a BACKUP
membership is dropped when every day of the membership is such a day (`eastFreeAll`: the one-day unit of a
block-style surgeon, the split's Fri + Sun side or its Saturday side, a daily day); a membership with a day that is
not one keeps its term. The generator's `genStyleMismatch` - the preview's style flag and the unit's fallback mark -
reads the same answer through the exported `backupFreeOnEastDay(ctx, id, day)`. No new weight and no new reason
code. Setup → Rules → East / Davenport has the checkbox; `helpers.js` lists the key (`SU_SUM_KNOWN.eastFeed`) and words it in the
East summary line only while it is on. Pins: `test/rules.test.js` "Prompt 37 ... eastFeed.backupFreeOnEastDays" (each
term off and on; the day after, the weekend after and the rest after an East-day backup, each against the same
schedule without it; the hard run; a primary; which days count; the unit's patterns; the style flag; since the
second review the assume-slot leg at a limit of 2, the rest rule's after side and unit links, the split style) and
`test/generator-regression.js` (seed-level November - December runs with the switch on and a milestone-range run
with a number beside it: `checkRun` with the style exemption restated, no positive-weight soft on his East-day
backups, every long-run term of his other days restated from the schedule without his East-day backups, and an
explicit `false` byte-identical to the run without the key - the seed carries it on since 11/30).

Every rule must be expressible in `call_schedule_data.data.surgeonRules` and editable in Setup — no surgeon-specific
`if (name === "Philip")` in code. Fierce's derivation and Khan's East dependency are generic features
(`eastFeed.enabled` + `eastBlocksPrimary` / `eastBlocksBackup` + a `derivedFrom` spec), so a future surgeon who splits
sites can reuse them. Fierce's `monthlyCap.countsEastDays` adds the days of his East *primary* weeks (derived Silvis backup,
7 per week) to his monthly primary count - see the 9/22 paragraph below (Prompt 12 K).

**Caps count primary days only (Prompt 12 K, 9/22).** `monthlyCap.primary` is the hard cap on the distinct days of a
calendar month on which the surgeon holds *primary* (schedule, assume-slots and the evaluated slot); `preferred` is the
soft ceiling on the same count; `eligibility()` runs the check for a primary placement only, so a backup placement never
trips `monthly-cap:N` or `over-preferred-cap:N` and backup days never count. `buildContext` reads the pre-9/22 key
`monthlyCap.total` (and `groupRules.defaultMonthlyCap.total`) as an alias of `primary` with one warning per surgeon;
`monthlyCapFor(ctx, id)` returns `{ primary, preferred }` plus `total = primary` for one release. Fierce
(`countsEastDays: true`) adds `P.eastPrimaryDays` — the days of his East *primary* weeks (derived Silvis backup,
`silvisRole: "backup"`); his East *backup* week is Silvis primary and counts through the primaries he holds; Khan's
busy-day set is never added to anyone's cap. Philip's `backupCap` (≤ 7 backup days, ≤ 1 backup weekend per month) is the
separate, explicit backup rule. The tallies' `cap` field follows the hard primary cap (preview column "Cap (P)"); the
generator's `genTargets` clip ~~follows the primary cap~~ ⟶ 10/11 (Prompt 32): is the soft limit when set, else the hard
cap, with no "− 1" (§23). A numeric `surgeonRules.<id>.monthlyTarget` is a **primary** target (J; small items 9/22): its soft
`over-target:<n>` / `under-target` term measures the same primary count as the cap and applies to a primary placement only —
a backup placement is never scored against it. `null` = equal share (§6).

**Monthly caps since Prompt 32 (Faraz 10/9 and 10/11; rules doc §1 Caps, §8; full record §23).** 7 is the group's **soft**
monthly primary limit, not a hard rule. `buildContext` reads `groupRules.defaultMonthlyCap` into `ctx.defaultCap` (hard:
`primary`, else the legacy `total`, else null) and `ctx.defaultPreferred` (soft: `preferred`, a positive number, else null
with a warning when present but unreadable); the seed's group default is `{ preferred: 7 }` — no hard group cap. Per
surgeon `monthlyCap`: **absent or `null`** → the group default (both values); **`"none"`** → no limit at all; a **number N**
→ a hard N, no soft limit; an **object** → its own `primary` (or `total`, with the warning) else the group's hard cap, and
its own `preferred` else the group's soft limit **only when it has no hard cap of its own** (Burchett's `{ primary: 7 }` and
Fierce's 14 carry no soft limit); **anything else** (another string, a boolean, an array) → a warning and the group default
(it was silently uncapped). `eligibility()`'s cap block keeps its shape: over `capPrimary` → hard `monthly-cap:N`; else over
`capPreferred` → soft `over-preferred-cap:N` at `W.medium`; primary placements only. `monthlyCapFor(ctx, id)` → `{ primary,
preferred, total: primary }`. `rules.overSoftLimitDays` / `overSoftLimitMonths` are the one reading of the days and months
over a soft limit (§23).

## 6. Generator (`generator.js`)

**Entry:** `generate(ctx, startDate, endDate, opts) → { schedule, diagnostics }`, deterministic per seed, randomized
across runs, wrapped in **best-of-N** (N = 200 default; days × surgeons is tiny so this is cheap). The UI passes the
range from a preset: **this round = through 2026-12-31 (2026-11-02 → 2027-01-03)**; afterwards **3 / 6 / 9 / 12 months
from the last published day**. Any range works; the presets are conveniences. ⟶ **9/22 late (Faraz, Prompt 12 AB): every
preset now STARTS at the first open slot on or after today** (Central) — `helpers.suFirstOpenSlotDay(schedule, today)`: the
first saved day ≥ today whose primary (no holder, no external cover) or backup is open, or a missing day inside the saved
span; a past day is never a candidate (item Q), nor a day after the last saved row; when nothing is open from today on, the
start falls back to the day after `suLastContiguousDay` (the pre-AB rule; today when nothing is on file), clamped to today — a past day is never a start (AB review). Locks are seeded
first and never touched, so one run from that start fills October's open backups, the 10/15 and 10/24 primaries, every
11/5-type hole and the milestone; the preset END rules are unchanged (`rangePresets` receives start − 1). On the 73 rows of
the 9/22 import, run on 9/22, the start is **2026-10-07** — the first open October backup (10/7, 10/9–10/11, 10/13 precede the
open 10/15 primary).

**Pipeline for one candidate:**
1. **Seed locks** — existing locked days, manual locks, Fierce derived weeks (both roles as applicable), imported assignments. Locks are never moved.
2. **Build units** — each holiday (from `config.holidays.units[year]`) is a *holiday unit*: its days get **one primary and one backup who stick through the whole unit**; a holiday unit pre-empts any weekend unit it overlaps, and the leftover Fri/Sat/Sun days form a reduced weekend unit. Each remaining Fri/Sat/Sun triple is a *weekend unit*; every other day is a *day unit*. Holiday units are scored against the holiday pools (major/minor counts, tenure-normalized) and per-surgeon holiday rules (`neverThanksgiving`, `maxMajorHolidays`).
3. **Primary pass** — order units by constraint tightness (fewest eligible candidates first; weekend units generally first). For each unit enumerate legal patterns: day unit → each eligible surgeon; weekend unit → `block(x)`, `split(x,y)`, `daily(x,y,z)`, `friday(x; Sat-Sun as block(y) or daily(y,z))` (Prompt 23, a `standaloneFriday` surgeon on the roster) per §4 of the rules. Score = Σ soft penalties + target-deviation term + pattern penalty (`daily` is expensive; `split` cheap for split-style pairs; `block` cheap for block-style surgeons) + small jitter. Pick the min. If a unit has **no** legal pattern, leave it open and record `diagnostics.uncovered` with the blocking reasons per surgeon (the UI shows this — never silently skip).
4. **Backup pass** — same as 3 with primary fixed; backup ≠ primary; backup placements are scored against the per-role backup targets (J); caps count primary only (K), so a backup placement never trips a cap (Philip's explicit `backupCap` is the one backup cap).
5. **Repair pass** — for each open slot, try 1-hop and 2-hop swaps that free an eligible surgeon (mirrors Davenport's Phase-1B chain swaps) while keeping every move inside `eligibility()`.
6. **Target smoothing** — per role, primary first: while any pool surgeon is above his primary (then backup) target and another below, move a *non-locked* day-unit slot of that role from high→low if eligibility holds, the soft score does not worsen beyond `weights.smoothingTolerance` and that role's total deviation strictly falls.

**Candidate score (lexicographic, lower is better) — Prompt 12 J, 9/22:**
`uncoveredPrimary ×1e9 + uncoveredBackup ×1e7 + hardViolations ×1e6 (should be 0 by construction) + Σsoft ×1e3 + primaryDeviation ×300 + backupDeviation ×100 + weekendSpread ×10 + holidaySpread`.
Targets are per role (`genTargets`; **equal shares — Faraz 9/22; water-filled share — Faraz 9/23, item WF**): each pool
member (active, `poolMember !== false`, no `availableWindows`, not `type: "external"`) gets, per role, the **water-filled
share** of *all* the pool's slots of the month — the open ones (primary: after the windows surgeon's reserved window
primaries; Sarkar's own target is `daysPerWindowWeek.target` × her window weeks in the month, N) **plus** the days pool
members already hold — poured over the members up to each member's clip (the K cap for primary, `backupCap.perMonthDays`
for backup; ⟶ 10/11, Prompt 32: the primary clip is the soft limit, else the hard cap, no "− 1", both clips are bounded by
what the rules allow, and the backup fill is **weighted** across the roles — §23); a member's target is `min(level, clip)`,
**never floored at his locked days** (they count against his share).
`monthlyTarget: null` means that share, a number sets the primary target, `{ primary, backup }` sets each; there is no
neutral term (⟶ 11/22, Prompt 37: a backup number is prorated by the days away and moves backup shares only - §23). The deviation term is convex (`|count − target| ^ weights.deviationConvexity`, 2). Step 4 scores backup
placements against the backup targets (caps count primary only — K), step 6 smooths primary days and then backup days
separately, and `diagnostics.impliedTargets` shows every level plus, per member, the two targets, `lockedHeld` and the
"allowed by rules" slot counts so an availability shortfall is visible. The model, the knob and the diagnostics are in §15.

**Fill-open-only mode (T, 9/22):** `generate(ctx, start, end, { fillOpenOnly: true })` fixes every slot held on the input
(locked or not, `externalCover` included) and fills only the open ones — `diagnostics.mode = "fill-open-only"`,
`diagnostics.fixedSlots`, and a held unlocked slot that breaks a rule is a fact in `diagnostics.fixedViolations`, never a
hard violation (10/18: each entry's `kept` says why it was kept - `claim` / `trade`, the day's source (both its held roles;
fixed in every mode), or `fill-open-only` - and the summary warning counts them by it, naming the day and never the holder's
act: "N held slot(s) kept as facts, not as locks, break a rule - see fixedViolations: 1 on a claimed day and 1 on a traded
day, fixed in every mode; 1 kept by fill-open-only". It used to say "kept by fill-open-only" for a plain generate's claimed or
traded day too. "Not as locks", not "unlocked": with the panel's respect-locks box off, an input lock on a claimed day is no
lock in the run, so that slot is listed here. An outside surgeon's slot never is - the rules read his own slot as ok). `scripts/preview-generate.js --backfill <from>..<to>` runs it over the live rows (the October open backups). ⟶ **Prompt 23 (9/30):** `--rules-override <file>` (`{ surgeonRules: { id: { key: value|null } }, groupRules: { ... } }`, applied to the blob in memory only - a null deletes a key) previews values before they are set in Setup, `--today <day>` sets the rules today (the `hardNeverWeekdaysNoticeDays` notice; default the Central date), and the report gains a weekend-caps table (`rules.weekendCapCounts` on the merged schedule) - read-only like the rest of the script.
Outside surgeons (`type: "external"`, M) are never generated: a day one holds is a fixed slot in every mode and comes off
the pool's open-slot count.

**Prompt 23 (Faraz 9/30) — the `friday` weekend pattern.** For a full primary weekend unit, whenever an active surgeon
carries `surgeonRules.<id>.standaloneFriday`, `rules.weekendUnitPatterns` adds the kind **`friday`**: one surgeon alone on the
Friday + the Saturday–Sunday as their own reduced unit — a block of two by one surgeon, or two daily days (with
`weights.patternDaily`) — offered when the Friday holder or the block-of-two holder carries the key. The key holder's Friday
costs nothing (the Sarkar-Friday reading of a standalone day), anyone else's Friday their weekendStyle's daily member
penalty; the Sat–Sun block of two is no mismatch for a key holder only — anyone else pays `weights.patternMismatch` once, a
block-style holder included (+ `weekendBlockPenalty`). ⟶ *Review 10/1: the block-style holder's pair used to be free here
(read like a holiday-CUT Sat–Sun, where his two days are his whole block), while per-day `eligibility()` charged
`pattern-mismatch:block` on both days and `genStyleMismatch` flagged him - on a whole weekend his style wants the Friday too,
so the unit choice now pays it like the other two (pinned together in `test/rules.test.js`).* The daily enumeration skips the
shapes the kind covers. **Effect on the other surgeons' weekend units:** only weekends where the key holder (Khan) holds the
Friday alone or the Sat+Sun pair change — then the rest of the weekend goes to someone else as a two-day block (Philip, block
style, +3 — his style's mismatch; Acton / Burchett, split style, +3; or a daily Sat / Sun pair with `patternDaily`; Fierce
never — his Fri–Sun is block-only) or as a lone Friday beside Khan's pair (Sarkar's window Fridays pair naturally at 0 - none since her windows end on Thursday, 10/29; a
block- or split-style Friday costs its +3). With no key on the roster the enumeration — and the whole generate — is byte-identical to the pre-23
engine (checked on Nov–Dec and Jan–Mar, three seeds each, 10/1). The generator writes the kind like any pattern
(`diagnostics.weekendUnits[].kind`), counts its daily sub-pattern in `pattern-daily`, reads the key holder's legal primary
shapes ({Fri}, {Sat, Sun}, {Fri, Sat, Sun}) as no style mismatch (`genStyleMismatch`), and `buildUnits` judges a surgeon
blocked ONLY by `lone-weekend-day` with the partner day assumed (the allowed-slot count). ⟶ *Review 10/1:* `genFillWeekend`'s
reduced-unit fallback (no full pattern) does the same - a Saturday / Sunday only such a surgeon can take is kept WITH its open
partner when one surgeon blocked solo only by `lone-weekend-day` passes both days with the other assumed (that set is tried
first, the plain solo set after it), so his pair is placed instead of the Saturday being dropped beside an open Friday
(`test/generator-regression.js` "pair fixture", with its noLoneWeekendDay-off control). The other three keys (weekday
bonus, weekend cap, Tue/Thu notice) reach the generator as ordinary soft terms through `eligibility()`; the notice is
measured from `ctx.today`, which the app's Generate builds fresh per run (the Central date). **Trades card (review 10/1):**
`tradeUnitOf` reads a `noLoneWeekendDay` holder's primary Sat + Sun as one "weekend-block" unit (name "weekend pair"; his
Fri–Sun of block style stays the "weekend block"), so the unit paths apply - a member cannot give or trade one day of it, the
scheduler confirms a split, the receiver is checked over both days with the other assumed (`test/data-layer.test.js` lifts
the function). Not covered: the board's Take (one day at a time) and the day editor's clear (rules doc §8 item 23 (i), (m)).

**Diagnostics** returned with every run: per-surgeon tallies (primary, backup, weekend days, holidays, consecutive max,
month totals vs cap/target), a list of open slots with reasons, the soft penalties incurred (so Faraz can see *why*
Acton got a Tuesday), and the East-feed snapshot used.

**Cross-boundary seeding:** when generating November with October already published, the generator must see the
last 7 published days (consecutive-day, back-to-back-weekend and - 10/18 - rest-between-stretches checks) and the month-to-date tallies of any
partially generated month.

## 7. East feed (`east-feed.js`) — read-only integration with the Davenport app

The Davenport project's `schedule_weeks` table is anon-readable — **verified 2026-09-21** with a plain GET using the anon key from the public repo's `config.js` (rows published through the week of 2026-11-09 at that time).
Fetch: `GET {DAV_URL}/rest/v1/schedule_weeks?select=week_monday,data&week_monday=gte.{from}&week_monday=lte.{to}`
with `apikey`/`Authorization: Bearer {DAV_ANON}`. Never write to it.

Week row `data` shape (Davenport `generator.js` line ~825):
`{ dayCall, nights: { mon, tue, wed, thu, wknd }, off, isBackup, isFierceBackup, holidayCoverage: { date: { surgeonId, … } } | null }`
where ids are Davenport ids (FAK = `s6`). Resolve FAK by matching the Davenport roster code, not by hard-coding `s6`.
9/23 (audit RG-8): `fetchEastWeeks` requires no code at all — it resolves the codes the caller passes (`opts.codes` / `vacationCodes`) into `idsByCode` and reports a missing one in `codesUnresolved` (never a throw; `fakId` stays as a deprecated alias for the first requested code), `scripts/east-forecast.js` takes its code from the seed roster entry whose `eastFeed.forecast` is on and writes `data.code` beside `data.fakId`, and the app and the scripts take a forecast row's id only for that code (older rows without `code` fall through to the roster read).

Derivations (pure functions, unit-tested):
- **Khan busy days:** `dayCall === FAK` → Mon…Sat busy (service week; Sat 07:00→Sun 07:00 is his); `nights.mon/tue/wed/thu === FAK` → that day busy; `nights.wknd === FAK` → Fri and Sun busy (Sat 07:00–Sun 07:00 is not his, but a lone Silvis Saturday breaks his block style — allow only as fallback); `holidayCoverage[d].surgeonId === FAK` → `d` busy. Busy days block Silvis **primary only** — Khan may be Silvis **backup** on an East call day (Faraz 9/21). East backup weeks (`isBackup` true) count as busy for primary too — but only the shifts he actually holds in such a week (his dayCall / override / night / weekend / holiday days), never all seven days; pinned by `test/east-feed.test.js` ("never busy wholesale").
- **Precedence on one date: holiday 24h > `dayCallOverrides` > `dayCall`.** A `holidayCoverage[d]` entry for *another* surgeon means that surgeon holds the whole 07:00→07:00 day (Davenport's calendar drops the Svc/Sat/Ngt/Wknd entries for `d`; its generator reassigns the night/weekend slot), so `d` carries **no** Khan reason — not service-week, override, night or weekend. Verified on the live row 2026-09-07 (dayCall FAK, Labor Day held by another surgeon). In the milestone window this matters for Thanksgiving Thu–Sat 2026 and New Year 12/31–1/2 whenever FAK is the East service surgeon (reviewer finding east-1, 2026-09-22).
- **Fierce derived weeks:** `isBackup` → Silvis **backup** Mon–Sun; `isFierceBackup` → Silvis **primary** Mon–Sun. Faraz's stated weeks (`surgeonRules.s5.eastFeed.statedWeeks`) fill only weeks with no *published* row. ⟶ **11/11 (Prompt 34, §26): between the two sits the Davenport app's own pair of week lists** — `deriveFierceWeeks` reads a published week, then the lists the cache rows carry (`data.eastLists`), then the stated weeks; and since 11/11 the rules read a holiday unit a derived week touches as the derived surgeon's on all its days, and let a derived lock yield to his own vacation (§26.5).
- Cache each fetched week into `east_feed`; the generator reads the cache, never the network. Setup shows "East feed: fetched 2026-09-21 14:02, 26 weeks, next Fierce primary week 2026-12-07" plus a manual override list (`east_overrides`) for days Faraz knows differ. If the fetch fails, keep the cache and warn — never treat failure as "no East call".
- **Forecast rows live in their own table `east_forecast`** (`week_monday pk`, `data`, `generated_at`; printed by `scripts/east-forecast.js --sql`, never executed by the script). `east_feed` holds published Davenport rows only. A forecast row is `{ isForecast:true, runs, generatedAt, fakBusyProbabilityByDay:{date:p}, fierceWeekProbability }` and is consumed only via `forecastFromFeedRows(rows)` → `forecastToBusy(forecast, groupRules.eastFeed.forecast.busyThreshold)`. As a second guard, `deriveKhanBusyDays`, `deriveFierceWeeks`, `coverageOf` and `toEastFeedRows` treat any `data.isForecast === true` row as absent, so a forecast can never read as "published" (Khan silently free, a stated Fierce week suppressed, coverage claimed) — reviewer finding east-2, 2026-09-22.
- **Precedence, pruning and the conflict report (Prompt 12 C, 9/22): published > override > forecast.** Inside the published coverage (`ctx.eastCoverage` = `coverageOf` of the cached Davenport weeks - since A9, 12/16, a day of a published week: its Monday in the set `coverageOf` names, not merely a day between the bounds) the forecast is never consulted — no `east-forecast-busy`, no soft `east-forecast`; only the busy set derived from published rows counts, so a stale probability can never block Khan after Davenport publishes (published-free day + forecast 0.9 = eligible). `east_overrides` reach `buildContext` as their own input (`eastOverrides[id] = { day: true|false }`, grouped by `overridesByPerson`): `busy:false` clears the day whether it came from a published row or from the forecast (the day stays "known", never `east-unknown`), `busy:true` is `east-busy` regardless of the forecast; `applyOverrides` on the busy set stays for older callers. Outside the coverage the forecast rule stands as before (`forecastOutsideCoverage` prunes the map the app and `scripts/preview-generate.js` pass). **Refreshing the feed** caches Davenport's published weeks and then `DELETE`s the `east_forecast` rows of the published weeks it fetched (`week_monday=in.(...)`, their own Mondays, since A9 - before, every row between the bounds; `Prefer: return=representation` to count them; a failed delete is a toast + warning, never silent); the `east.refresh` audit row carries `forecastRowsDeleted`. The forecast only ever fills weeks Davenport has not published. **Conflict report:** `rules.eastConflicts(ctx, days)` walks the held slots of the given days and lists `{ day, role, id, reasons }` where the East data makes the holder ineligible — `east-busy`, `east-forecast-busy`, `derived-lock:` (the derived surgeon held in the other role of his derived week) and `derived-lock-held:` (someone else in his derived slot); locks are reported too (a lock is a fact that now collides), a holder who is the derived surgeon in the derived role is fine. The generator puts it in `diagnostics.eastConflicts` over the final schedule (empty for generated slots; locked ones may conflict) and the East feed card shows "Conflicts with the published schedule" over the whole schedule map after every load or refresh, each row opening the day editor. `scripts/east-forecast.js` defaults `--runs` to the seed's `groupRules.eastFeed.forecast.runs` (200), the budget to 900 s, and writes `requestedRuns` and `runs` (executed) into `docs/east-forecast-latest.json`. **Fix round (review 9/22):** the app prunes the forecast with the *same* coverage the engine receives (null while an East id is unresolved, so a hard forecast block never degrades to `east-unknown`); the East card's own forecast strip reads the pruned map and names how many rows lie inside the coverage (ignored); a `DELETE` that returns no array records `forecastRowsDeleted: null` ("count unknown"), never a confident 0, and one final toast (tone error) carries a prune failure; an `east_overrides` map for a surgeon whose East feature blocks no role is dropped with a `ctx.warnings` entry; My schedule's F badge honours `busy:false` (an O badge marks the cleared day; the month grid has carried no F badge since item E2, 9/25). For a holder with `outsideDerivedWeeks` the conflict report also keeps `weekday-pattern:` / `weekend-block-only` on days outside his current derived weeks and from his `eastFeed.deriveFrom` on (evaluated as a block member when he holds the whole Fri+Sat+Sun block, as the generator does) — that is a derived week that moved away; before `deriveFrom` nothing was ever derived, so Faraz's single locked 10/12 is never listed; a former derived week where he holds *backup* is undetectable here (backup is open) and is covered by `diagnostics.derivedYields` and the day editor's "East week -> Silvis <role> (derived)" line, or at a glance Setup > East feed's derived-weeks list (`east-derived`) (plus My schedule's E badge; the month grid's E badge came off on 9/25, item E2). `scripts/preview-generate.js` dumps `diagnostics.eastConflicts` in the report and the backfill section. Contiguity: until A9 `coverageOf` was one `[first Monday, last Sunday]` range with no gap check, so the prune `DELETE` and `rdInPublishedCoverage` both assumed Davenport's published weeks contiguous (they were, 2026-06-01..2026-11-09, and still are on 2026-12-16: 60 weeks, 2025-12-29..2027-02-15, none skipped); a gap week inside the range would have been pruned and read as known-clear. **A9 (Astra's 12/15 review; Faraz's go 12/16):** `coverageOf` returns the published Mondays beside the bounds (`{ from, to, mondays }`, sorted, once each); `rdInPublishedCoverage` reads the set (`ctx.eastCoverage.mondays`, a Set; the bounds only for a caller without it) and `rules.eastPublishedOn(ctx, day)` is its public reading - the generator's East snapshot (`eastUnknownDays`, the cap-month warning) and the day editor's East line use it; `forecastOutsideCoverage` keeps a day unless `coverageHasDay` (the set); `helpers.js` `planHolidays` reads the same; both refreshes prune `week_monday=in.(<the published Mondays>)` - the in-app Refresh, and `east-feed-refresh` from v4 (deployed 2026-12-16 16:58:42 UTC - `edge-functions/README.md` section 3, "2026-12-16 - the gap weeks"; before it the daily v3 run pruned between the bounds); `coverageGaps` names the skipped weeks - Setup > East feed's status line (`east-coverage-gaps`), the refresh's toast, summary and audit row (`missingMondays`; the server's answer too). A skipped week therefore reads as unpublished: its forecast applies, `east-unknown` without one, and Fierce's week comes from the week lists.
- **East vacations (Prompt 15 part 1a, 2026-09-23).** Davenport's `time_off` table (`id, person_id, kind, start_date, end_date`; inclusive dates; `kind` `vacation` | `nocall`) is read through the East feed's existing read path (probed read-only 2026-09-22; the probe's raw output stays out of the repo), so the path is 1a: no paste box, no Davenport change. *Refresh from Davenport* passes `fetchEastWeeks(from, to, { vacationCodes })` the roster codes of every surgeon whose `eastFeed` feature reads busy days (`eastBlocksPrimary`/`eastBlocksBackup`; FAK today); east-feed.js resolves each code to its Davenport id through the roster blob (never a hard-coded id), reads `time_off?kind=eq.vacation&person_id=in.(ids)&end_date=gte.{from}&start_date=lte.{vacationsTo}` (no-call days stay a Davenport concept; `opts.vacationsTo` defaults to the weeks window's Sunday + 365 days — the `time_off` read does not depend on what Davenport has published and vacations reach further than the weeks, Generate will offer 12-month presets — review E1 finding 2) and merges adjacent/overlapping ranges per code (`eastMergeRanges`, `vacationsFromTimeOff`). The cache stays per week: `attachVacationsToWeeks` writes into every published week's payload the ranges touching its Mon–Sun, whole, as `data.vacations: [{ code, start, end }]` (dates only, never a note — `east_feed` is anon-readable), so a refresh replaces them cleanly; a range that touches **no** cached week — Davenport publishes a few months ahead, vacations reach further (Khan's later ranges lie beyond the published 11/09 week today) — rides on the latest cached week before it (or the first), and moves to its own row once that week is published. **The split runs over the whole cache, not the refresh window** (`planVacationCache(eastFeedRows, feed.weeks, feed.vacations, { from })`, review E1 finding 1): the carriers are the cached published rows plus the fetched weeks (the fetched payload wins per Monday), and every cached row *outside* the window whose list changed — a ride-on range now hosted by a newly published week, or cancelled / shortened in Davenport — is upserted too, with its own payload, the new list and its own `fetched_at`; otherwise a range riding on the newest cached week would go stale the day that host left the 28-day window (still a Silvis vacation under part 2's conservative default while Davenport had cancelled it), and a refresh that fetched 0 weeks would never touch the host. Ranges the read cannot see (`end < from`) stay as cached, so old rows neither churn nor lose past ranges; a row without the key whose computed list is empty is not rewritten. The toast and the audit row name the count ("N older cached week(s) rewritten"). `eastVacations(rows, code)` merges the per-week copies back into one sorted list — the single read path for the app and `rules.js` (`ctx.eastVacations`, part 2). **Failure contract, same as the weeks:** the `time_off` read is a separate step after the weeks and the roster; a non-2xx leaves `vacations: null` + `vacationsError` (unknown, never "no vacations"), the weeks are still cached, `keepCachedVacations` copies each week's previously cached list into the new payload so the upsert never wipes known vacations, and the one final toast (tone error) and the `east.refresh` audit row (`vacations: { codes, ranges, unresolved, error }`) name it. Known blind spot: an RLS-blocked read on the Davenport side is HTTP 200 + `[]` — indistinguishable from "no vacations in the window"; the toast therefore always states the count ("N East vacation range(s) for FAK cached"), so a sudden 0 is visible. ⟶ Prompt 31 Part A (critic A7, §25.4): the blind spot is guarded now - `eastVacationReadGuard` distrusts a code that answers 0 ranges while the cache holds ranges of it in the read's window (and a failed read, an unresolved code or a missing list): every fetched week keeps its cached list and no review is reset. Callers that pass no `vacationCodes` (`scripts/preview-generate.js`, `scripts/publish-preview.js`) do no `time_off` read and are unchanged. Nothing visual yet: the review states, badges and the coverage-strip count are parts 2–3.
- **Refresh windows (Prompt 31 item 7, 10/13 - §24.5).** *Refresh from Davenport* reads two windows from
  `eastRefreshWindows(todayCentral())`: the main one (Monday of today - 28, + 210 days) with the vacations, exactly as
  before, and a weeks-only extra leg (12 months back to 3 years ahead) that caches the past weeks, and the weeks ahead only
  while contiguous with the main read's last week (`eastExtraWeeks`) - so the contiguity assumption above still holds ahead
  of today. The East-code surgeon's call-totals card (§24) counts those cached weeks.
- **The daily server refresh (Prompt 31 Part A item 6, 10/14 - §25.5).** The edge function `east-feed-refresh`
  (`edge-functions/east-feed-refresh/index.ts`) runs the in-app refresh unattended once a day (pg_cron `silvis-east-feed-daily`,
  10:30 UTC): the same windows, mirrored in UTC, the same plan and the writes in the same order, the review reset through the one
  SQL function both refreshes call, never a delete of a cached week. Deployed 2026-10-20 01:42:59 UTC (v1) with its cron job
  (§25.6); the in-app *Refresh from Davenport* stays.

## 8. UI (index-source.html) — what changes

Views: `calendar` (month grid + week-rows list), `myschedule`, `setup`, `totals`, `timeoff` (vacations + trades), `settings`.
Keep Davenport's auth gate, toasts, dark mode, Collapsible, publish dialog, snapshot/restore, audit view, share/print/ICS
buttons, the notification center, the refresh/version banner, and Settings → Data management exactly as they are.

- **Month grid cell:** two lines — `P Burchett` / `B Acton` — colored per surgeon (-> 10/1, Prompt 29: a third line "A <last name>" when an APP is on call - section 21; -> 11/17, Prompt 35: one A line per APP shift, with its hours - "A <last name> 7a-5p" - section 27); open slot = red "OPEN" (the ER-panel author's convention); weekend units get a subtle bracket; locked slots show a padlock (since 10/21 the scheduler's only - below). **No East-derived / forecast marking on the month grid, for anyone (item E2, Faraz 9/25: "remove the east specific markings on the calendar because it makes it busy ... just want to improve readability"):** the E (East-derived week) and F / f (East forecast at / above threshold, 20% or more) cell badges, their two legend lines and the "East-derived: ..." hover-title bit are gone from the grid - the scheduler included (item E, 9/24, had kept them for the scheduler behind `eastBadgesVisible = isScheduler && !isPublicMode`; the flag and the grid-only `forecastByDay` map went with them). `nBadges` now counts the confirm "?" badge alone (the holiday-label gutter stays at its 30px floor). The scheduler reads the East status where it always was: the day editor's East lines (`eastStatusLines` - "East week -> Silvis <role> (derived)", "East forecast NN% (treated as busy / below the threshold)") and Setup > East feed (its derived-weeks list `east-derived` and forecast-days line `east-forecast-days` are the at-a-glance view), both unchanged. E2 left the editor's East lines visible to every role (`?public=1` included) and the East-vacation diamonds, their legend line and "East vacation:" hover (Prompt 15), My schedule / Following's E / O / F / EV badges and the coverage strip's forecast / feed items as they were. **Item E3 (Faraz 9/25: "East and override details are the scheduler's business"):** ONE flag, `eastDetailsVisible = isScheduler && !isPublicMode` (the pattern item E used), makes these the scheduler's only - surgeons, coordinators, viewers, followers and `?public=1` get none of them, with no empty heading or East word left in a title: the day editor's East lines (`eastStatusLines` is not even built; the East-vacation review state and its diamond included - which also ends the public page's "unreviewed" Davenport-vacation line, since public mode never loads the reviews) and its "locked holder breaks: ..." line (override detail); the grid's East-vacation diamonds with their "East vacation:" cell / dots hover bits (`eastVacByDay` is empty) and the legend line; the coverage strip's "forecast-busy as primary", "East feed through" and "unreviewed East vacations" items (the last was the scheduler's and Khan's - Faraz is both, so nothing is lost); Totals' East days column (header tooltip, cells, the fairness row's " + N East P-week", the footnote; the cap tooltips word a counted East day neutrally as "the other days this cap counts" - the numbers and the over-cap flag are unchanged for everyone) and the Totals CSV, which follows the screen: without the flag the "East days" column is left out (21 columns) and the cap-count header reads "Counted vs cap"; the scheduler's file is unchanged, column for column. A derived-week row's `source` "east-derived" reads "generated" in the editor for non-schedulers. Unchanged on purpose (decided 9/24): My schedule / Following's badges, Khan's `?east=1` calendar feed and the office digest's Davenport section. Overrides no longer write reason codes into `schedule_days.note` (anon-readable; CLAUDE.md: notes there carry no reasons) - see the day editor bullet below. **Item E4 (Faraz 9/26: "the East details still visible to non-schedulers. The open-shifts board's chip hovers, the Take button title, the claim sheet list, the claim-gate toast and trade reasons say 'not available' to non-schedulers; the scheduler keeps the detail. The two 'couldn't load East ...' toasts show to the scheduler only"):** the same flag (declared with the role flags since E4 - `tradeReasonText` and the loaders read it far above its old line) is read through ONE helper beside `reasonLabel`, `eastMaskedReasons(list, eastDetailsVisible, eastVacation)` (two arguments since Prompt 31 Part A decision 7, section 25: the `eastVacation` argument and the derived-vacation masking below are gone - a derived East vacation reads "on vacation" like a Silvis one). With the flag the list comes back as it went in (the same array), so the scheduler's strings are byte for byte what they were. Without it an East hard code - `east-busy`, `east-forecast-busy:<p>`, `derived-lock:<role>`, `derived-lock-held:<id>` (the four of `rules.js` `RD_EAST_CONFLICT_PREFIXES`, and the codes `helpers.openSlotReason` reads as `not available` since E3) - and a `time-off` / `day-before-vacation` code that a DERIVED East vacation produced (the result's `eastVacation` gloss; a Silvis vacation still reads "on vacation") read `not available`, once, where the first of them stood; an East soft note (`east-forecast:<p>` "East 25%", `east-unknown` "East unknown", `east-clear`) is **dropped** (decided 9/26: a soft note blocks nothing, and "not available" would read as a block - a chip whose only note was East reads "no rule warnings", the claim sheet "No rule warnings for you on this day"); every other reason is kept verbatim, in order. `rules.js` has no `east-vacation` or `east-id-unresolved` code ("East id unresolved" is a day-editor status line, E3-gated). The helper feeds the board's eligible-chip hover and Take title (`boardElig` now carries `eastVacation`), the claim sheet's "Allowed, shown so you know" list (masked where the sheet opens) and the claim-gate toast "Not eligible any more: ..."; on the trade card `tradeReasonText` (the `trade-to-reason` / `trade-return-reason` boxes, the "Blocked: ..." and "Can't accept: ..." toasts, the scheduler's two confirms), the greyed counter-party option (its raw code) and "Allowed with a note" (`trade-to-note`). The East-feed-cache and East-vacation-reviews load toasts are the scheduler's: the two loaders run from the mount load's effect, whose closure predates the profile, so they read `eastDetailsVisibleRef` (mirrored after every render, like `userProfileRef`); the `console.warn`s stay for everyone, and a scheduler whose profile has not arrived when the mount read fails gets the toast from the sign-in re-run (`reloadTrigger`) - Setup > East feed shows the failed table either way (pins: `test/data-layer.test.js` "Item E4 (9/26)" - the helper lifted with `REASON_WORDS` / `reasonLabel` / `softTag` and run, its two key lists equal to every East code `rules.js` pushes (hard and soft) and to the `not available` codes of `openSlotReason`, seven call sites and no raw `hard[0]` left in the App, the two loaders lifted and run with the ref false / true; smoke "Item E4 (scheduler | surgeon | Khan as surgeon | coordinator | viewer | ?public=1)" - two PRIMARY slots the harness opens in what those pages are served (a day the rules give Khan an East hard reason, a day he is allowed with an East soft note): the board's text and titles, Khan's Take title and claim sheet, and the trade card's option, box, note and "Blocked" toast (a Burchett day whose counter-party's first hard reason is East; nothing written) read `not available` / drop the note, each proven against that page's own rules context, while a second scheduler page keeps every East word; every page reloaded with its `east_feed` / `east_vacation_reviews` reads answering 500 shows the two toasts to the scheduler only; the claim-gate toast's trigger (the rules changing under an open sheet) is a 60 s poll away, so its reason is evaluated through the page's shipped helper, the Take title being the real surface). Still showing East wording to non-schedulers after E4 (none on Faraz's E4 list): the offer painter (days greyed "East busy" / "East forecast busy" / "your East/Silvis week" and its rules summary); the trade card's intro sentence ("checked against the rules (vacations, patterns, East call, caps, consecutive days)" - the rule list, no one's detail); a suggested partner's "allowed with N notes" count still counts an East note the card no longer names (a count, no East word); Khan's own East-vacation list (My schedule, Time off) with its "Couldn't load the reviews" line; the importer's 11/9-11/16 seed notes ("East primary week ...") in the grid hover, the NOTE marker (until 10/21), the editor's Note line and the share page - data, a pending decision for Faraz (removing them needs the seed AND the live rows, or the next import brings them back); unchanged on purpose (9/24): My schedule / Following's badges, Khan's `?east=1` feed and the office digest. Display only - rules (`ctx.derivedByDay`), the feed, the forecast and the generator are untouched (pins: `test/data-layer.test.js` "Item E2 (9/25)" and "Item E3 (9/25)"; smoke "Item E3 (surgeon | Khan as surgeon | coordinator | viewer | ?public=1)" - each page's role read from the page first (its Time off tab, the office's offers card); no East text (case-insensitive), title or `[data-eastvac]` in the day editor (a derived day, an unreviewed East-vacation day, 10/15's locked holder, the first served `east-derived` row - "Source: generated"), the grid + legend, the coverage strip or Totals (month, fairness, every CSV line at 21 fields), non-vacuous against that page's own rules context - except the public grid, which never drew an East-vacation marker (public mode, 9/23), and the strip's East-vacation item, which only the scheduler and the East-code person ever saw: "Khan as surgeon" is the page that proves its gate; a day's note is left out and reported by day as the pending decision above - and "Item E3 (scheduler)" - every one of them still shown (22-field CSV lines, the footnote, Fierce's " + N East P-week"); "Item E3 (override save)" - the block-member step's override writes no tag or reason into the note while `schedule.override` / `schedule.day_edit` carry the reasons; smoke "Item E2 (scheduler, 1180)" / "Item E2 (scheduler, day editor)" - the editor's derived-week and forecast lines checked, day by day, against the rules context on the first month from November 2026 with a derived week and the first with a forecast day of 20% or more (exact match both ways; nothing East in 12 months fails) - / "Item E2 (scheduler, 390 dark)" / "Item E (surgeon, 390 dark|light)" / "Item E (?public=1)").
- **The vacation bar (10/21, Faraz: "put the people on vacation in the bottom of each day ... similar to how the Davenport calendar
  looks. The dots can be removed, the unnecessary labels can be removed to make the calendar a little less busy. It should really
  state who is on primary, back up and who is on vacation"):** each day cell is a column - the date, `P` / `B` (and the APP line),
  then one grey bar at the bottom naming who is off (`calVac(d)`: the day's `vacByDay` ids - `time_off`, plus the derived East
  ranges for everyone signed in but the scheduler - and, for the scheduler, his East people while away or unreviewed, "name?"
  while unreviewed, nothing on a home day; codes on a phone). The bar joins the next day's when the same people are off inside a
  week row (`calVacKey`), Davenport's look; the theme's `vacBar` / `vacText` (7.93:1 light, 8.16 dark - `test/ui/contrast.mjs`).
  Gone from the grid: the vacation dots, the scheduler's East diamonds (the day editor's East line, the coverage strip and
  Setup > East feed keep the review state), the NOTE tag (the note stays in the hover and the day editor) and the Fri header's
  "weekend unit" label (the tint stays; -> 10/30 no legend line names it either); the padlock and its legend line are the scheduler's - and, for everyone signed in, a
  locked slot that is still OPEN (today onward) shows the padlock too, with the legend line "locked slot (ask the scheduler)", since the
  board will not let them take it. The grid keeps its 3 px gaps and rounded cells, so a joined run reads as joined tabs, not one
  strip (Davenport's grid has 1 px gaps - not copied). The bar wraps between people ("Acton, Fierce" - the comma ends a name, the
  icon is glued to the first); on a phone the icon gives way (the grey bar and the codes say it).
  `data-vac` marks a `time_off` / derived entry in the bar, `data-eastvac` (+ `-state`) the scheduler's East entry.
- **The legend and the phone clutter (Faraz 10/30: "make the calendar less cluttered with less written in the legend ... change
  what you think would be useful for the group"):** the legend always shows the colour swatches, the phone's "top line = primary"
  line and OPEN; every other line shows only while the visible month draws its mark, read from the rows the cells read - the external
  cover by its own name (`legend-ext`), the padlock (same gate as before), the holiday's name on a phone only (`legend-hol`; a wide
  cell prints it), the vacation bar (`legend-vac`), "over N" (`legend-over-soft`, "= past the primary's monthly soft limit"), the APP
  line ("A name = APP on call"; ⟶ 11/17, Prompt 35: "A name 7a-5p = APP shift (its hours)", the hours of the shifts the month
  draws, and "A name = APP on vacation" while the bar shows one - §27) and the scheduler's "name? = an East vacation not reviewed yet" (only in a month with one). Gone:
  "Fri-Sun tinted = weekend unit", "orange outline = today", the fixed "Atwell = external cover" and the scheduler's
  "compare-and-swap" sentence. Around it: the on-call banner's monospace share text shows only when copying fails (signed in;
  ?public=1 keeps it; it is hidden, not unmounted) and rides in Share today's hover; P and B never wrap away from their names;
  "Week rows" opens closed except on ?public=1 (a stored choice wins); on a phone the scheduler's East all-clear strip items (a count
  of 0: forecast-busy, East vacation warnings / unreviewed) give way (`.cov-zero` - "0 open primary / backup" stay, the all-clear)
  and the nav tabs take 8 px side padding (`.navtab`), so a surgeon's eight tabs fit two rows at 390 px (measured with the fallback
  font; -> 11/1 item 6 the phone has no header tabs - the bottom tab bar below - and the rule is gone). The same night: the Open shifts board opens on All, Take sits right after the role (Why and Last announced are the
  scheduler's), the claim sheet shows no generator weights to a surgeon; the day summary and the cell hover drop the importer's
  "seed: <source>" provenance (and a trailing "; source <slug>") for everyone but the scheduler (`dayNoteShown`); shorter Time off,
  trade, Totals, Fairness and My pay notes (the method behind closed `<details>`, 36 px toggles on a phone); Totals draws its four
  target columns only when a row has a target; a refused vacation reads without the database token on every path, Paint month
  included (`helpers.vacationGuardWords`); the offer painter's My rules box and its "Only these days" sentence carry no East word
  for a non-scheduler (`helpers.offerRulesWords(rules, groupRules, { eastDetails })`, decision 11 - "Outside the weeks set in
  advance", "your other counted call days included").
- **Phone polish (Faraz 11/1: "Go ahead and build 1-6"):** six presentation changes, mostly for the phone; no rule, eligibility,
  write path, permission or RLS moves. One module-scope hook, `useMediaQuery(query)` (after `cvAccountLabel`; a change listener,
  the `addListener` fallback for old Safari, a re-read on `visibilitychange`), gives the app `isPhone` (`(max-width: 600px)`, the
  CSS phone blocks' width) and the theme's device reading.
  - **1 - the month on the first screen.** "On call now" opens the calendar card at every width (then the urgent offer notice,
    the next 60 days, the month controls right above the grid they drive - the 1180 grid top does not move). On a phone the banner
    is compact (`.ocn-banner`: "(until 07:00 Dow)" and Share's "today" are spans that give way - the strong's title and the share
    text keep them; the group-call rule sentence stays, Faraz 9/29), prev / the month title / next / Today are one row of 44 px
    targets (`.cal-navbtn`) whose title opens the month select and the year field (`cal-month-toggle` over the title, `calPickOpen`,
    `#cal-picks`; a wide screen keeps them in the row - the wrappers are `display: contents` there), and the six code chips + only
    OPEN are one row of 44 px (`.cal-chip`). At 340 px and under (an iPhone SE 1st generation, Display Zoom on the small phones)
    the title is 12 px with a 3 px caret margin, Today slimmer (its 44 px minimum stays) and the row's gaps 4 px, so "Month Year"
    keeps its year: at 320 px the title has 99 px of room and "September 2026" (the longest month name) is 92 px in Outfit
    (measured on the live page 11/1; with 6 px gaps the room was 93 px - 1 px to spare, and "September 2030", 93.06 px, would not
    fit). The smoke reaches the pickers through `openCalPicks` / `closeCalPicks`.
  - **2 - your own days stand out.** For a signed-in surgeon (`mySurgeon`, so the scheduler too as Khan; never the office, a
    viewer, a follower, an APP or `?public=1`) the grid rings his own P / B pills (`SlotLine`: `data-mine="1"`, the pill's own border
    recoloured + a box shadow in `THEME.mineRim` / `THEME.mineRing` - one ink in light, a light ring around a dark rim in dark;
    nothing moves or grows), the legend shows his ringed pill "= you on call" only while the month draws one (`legend-mine`), and
    On call now gains his line (`my-next-call`, `helpers.myNextCallLine` over Mine's `upcomingDaysOf` list, read against the shift
    clock): "Your next call: Backup Thu 11/5 (in 4 days)" / "(tomorrow)" / "(today, from 07:00)", "You're on call now - next: ...",
    "Your next call: none published through 1/3"; nothing before the schedule_days read landed. The exports never see the viewer.
  - **3 - small fixes.** The day editor's close x is a 44 x 44 target (`editor-x`; its negative margins keep the 36 px row and
    reach into the dialog's 18 px right padding, the row's gap 4); the ER Call Panels preset is **Next 6 weeks** (`er-preset-6w`:
    six Mon-Sun weeks starting with the week that holds tomorrow - this week Monday to Saturday, the next one on a Sunday;
    `monOf(addD(parse(todayStr), 1))` + 41 days; it replaced the fixed 11/2-12/13 button).
  - **4 - the padlock is the scheduler's.** On My schedule and the Following view the row padlock and the hero's " - locked" show
    only to the scheduler (trades ignore locks - `tradeEligibility` passes `ignoreLocks`); on a phone Download my calendar + Copy my
    calendar-sync URL sit under the Upcoming list (`mine-cal-actions`), on a wide screen in the header beside Paint my offers (one
    `mineCalButtons` const, rendered in one of the two places).
  - **5 - Light / Dark / Auto.** Settings > Appearance has three buttons (`theme-light` / `theme-dark` / `theme-auto`); Auto
    follows the device's `prefers-color-scheme` live. `silvis-dark-mode` keeps its meaning for every build ("true" while the device
    shows dark - all an older cached build reads) and is the Light / Dark choice; `silvis-theme` = "auto" marks Auto; nothing stored
    = Auto, so every device that ran an older build (they wrote the flag on every start) keeps its Light / Dark until Auto is tapped
    (`helpers.themePrefFromStorage` / `themeIsDark` / `themeStorageWrites`).
  - **6 - the bottom tab bar.** At <= 600 px the header shrinks to its title row and a fixed bottom bar is the nav (ONE nav in the
    DOM: the header nav renders only when `!isPhone`; both read `navTabs`): Calendar, Mine (Following), Open shifts and Time off -
    each where the role has it - then More, whose sheet (mounted while the bar shows, `hidden` when closed) holds Totals, Paint offers
    (a linked surgeon), Settings, Alerts (the unread count on More too), and Setup and Undo for the scheduler. The bar is navy in both
    themes (the Storm charcoal since 12/15; `css.tabBar`, z 9100, 56 px + the home-indicator inset - `TABBAR_H` / `TABBAR_CLEAR` in app-styles.js); the three
    bottom banners stand on it (`css.bottomBanner(n, bannerLift)`), the toast sits 24 px above it (`css.aboveTabBar(24)`; at the top -
    `css.topToast` - while More or the phone Alerts sheet is open, so it never covers their rows), the page's
    scroll padding and an in-flow spacer keep content above it; More and the phone Alerts sheet are modal sheets on the bar (Escape,
    the Tab trap, focus back on More). A notification tap that spec F lets through (`setView` answered true) closes them - the
    wide Alerts panel too - and on a phone shows the target from its top (the sw message handler `onMsg`; it reads
    `tabBarShownRef`, which every render refreshes, as its closure is an old render's); `goToDay` closes them and Recent errors as
    it opens the day editor (a day a notification queued opens once the data loaded, maybe after one was opened), so the editor
    never opens over one - the wide Alerts panel, with no backdrop and under the editor, stays open as it always did. The claim
    sheet and the open-shifts e-mail preview render inside Open shifts, so their state goes when the view leaves it (only a
    notification tap can move the view while one is up) - unless its claim or send is in flight: that dialog stays, busy, for a
    return to the board and closes itself. The toast rule reads the day editor and the claim sheet on screen (`editorUp` /
    `claimSheetUp`), so state that outlives its view (a clean editor's day after a tap, a claim in flight) never puts the toast
    over More / Alerts. A bar tap or a More pick shows the page from its top. The bar is absent on `?public=1`, the
    sign-in cards and under the painter sheets. Icons are inline SVG (`NavIcon`, hidden from assistive tech). The smoke reaches More
    destinations through `clickTab` / `clickNav` and reads a role's phone nav with `phoneNavModel`.
  Proof: `test/data-layer.test.js` item 1, [I2], [PP34], [N6], the Item 5 pins, "PD F x P30" (d) - an open sheet closes only once
  spec F let the tap through, (d2) one opened before the queued day opens closes with goToDay on a phone (the wide panel stays),
  (d3) the phone's scroll to the top, also from a listener made wide - with nine mutants - and "review 11/1" (the claim sheet /
  e-mail preview state goes with the view unless in flight; the toast rule's editorUp / claimSheetUp; the 340 px gaps; the ref
  mirrored every render);
  `test/exports.test.js` Item 5 helpers; `test/ui/contrast.mjs` own-day ring / rim rows and the tab bar's count digits; the
  smoke's item 1 to 6 checks, "item 1 (surgeon, 320)" (November and September keep their year with 2 px or more to spare,
  measured fractionally in the smoke's fallback font - Google Fonts are stubbed), "11/1 toast over a phone sheet" and "P30 x
  11/1" (a tap over More / Alerts at 390 px, the scroll to the top, the wide panel at 1180).
- **Week rows list:** the same rows as the ER-panel author's Word document (MON/SUN DATES | TRAUMA | TRAUMA BACKUP — the primary column is headed TRAUMA since 9/22, Prompt 12 P) with ranges collapsed (`9/15–9/18 Philip`) — this is also the export format (§9).
- **Day editor** (click a cell): set primary/backup from a dropdown that shows eligibility — eligible names first, ineligible greyed with the first reason, the *Not eligible* line naming every failed rule (11/2: `eligibility(..., { allHard: true })` - the Override panel and the `schedule.override` / `schedule.day_edit` audit rows carry the whole list, section 17); lock toggle; note. Backup lists everyone (9/22: backup is open unless `backupOptOut`). Outside surgeons (M) sit under their own "Outside surgeons" heading for both roles; picking one locks the role and saves `source: "manual-external"`. A Fri/Sat/Sun candidate who already holds the other two block days is judged as a block member (small items 9/22 — Fierce can complete a Fri–Sun block by hand); the same holds for a block-style receiver of a whole Fri–Sun block in the trade path. The editor **fails closed**: a thrown eligibility check makes the option ineligible with the error as its reason and disables Save until the rules evaluate again. **Overrides (Item E3, Faraz 9/25):** an override assigns anyway and its reasons go to the audit log only - `schedule.day_edit` (`detail.overrides`) and `schedule.override` ("Override on M/D: <Name> <role> despite <reasons>"); `saveDayEdit` no longer puts an `[override: ...]` tag in front of the day's note (`schedule_days` is anon-readable). The audit rows being the only copy of the reasons now, `logAudit` answers true / false (every other caller still ignores it) and when BOTH rows of an override are refused / fail the scheduler gets an error toast with the reasons - also while the session has expired, since audit rows are never re-sent after the sign-in (one written row still keeps them; a console line names it); as before E3, the audit rows go out before the autosave's CAS sync, so a sync conflict leaves them standing for an override that did not land (accepted). An old tag is still stripped on the day's next save (and `awaitingConfirmation` still skips one); the one live tag (10/15, written by the app 9/25 15:24 CDT) waits for Faraz's go: a snapshot-first compare-and-swap that removes only the tag.
- **Open shifts** (board, self-claim, weekly reminders): §16.
- **Day-click summary (Faraz 9/27: "me as the scheduler needs the full view, users don't need as much"):** the scheduler
  (`canEdit`) keeps the full day editor unchanged (the keyboard hint alone hides at <= 600 px, `.editor-kbd-hint`).
  Everyone else - a surgeon on his own or another's day, the office, a viewer, a follower, `?public=1` - gets a summary in
  the same dialog: the date header, one line per role with the holder's full name (the phone grid shows codes),
  "(outside surgeon)" for outside cover, a "You" chip (`editor-you`, `T.accentText` on the card with a `T.accent` border -
  the text-class pair) on the viewer's own row, an empty slot worded as the grid words it (`slotIsOpen`: OPEN from today,
  "-" on a past day), the awaiting-confirmation badge with the words "(not final yet)" beside it (`editor-not-final` - a
  phone has no hover title), and the holiday unit / note / "Off: ..." only when there is one. The offers lines, the
  Source line, the eligibility plumbing (unavailable / rules-not-imported / eval-error), the padlock and the keyboard hint
  are the scheduler's; the eligibility sweeps and the offers read are not computed for the summary. A linked surgeon
  (never the office, a viewer, a follower or `?public=1`) gets Propose a trade (`editor-trade`, now a button) and Give
  away (`editor-give`, `proposeGiveForDay` - the Propose card in give mode) on his own day from today on (a trade or give
  on a past day would only be refused at accept, TRADE_PAST - Faraz 9/27: the trade follows the give; the scheduler's
  full editor keeps its trade link on every day), and "See it on Open shifts" (`editor-open-shifts`) on
  an OPEN slot the board lists (`openOnBoard`, the App's `boardKeys` from `obBoardSlots` - not a day after the published
  block with no row) on a day he does not already hold (the board's Take is off for him there); My schedule's rows carry
  Give away (`mine-give`, the row owner as From when the scheduler picked another surgeon) beside Trade (`mine-trade`), and a
  signed-in non-scheduler's coverage-strip open counts lead to the Open shifts board instead of a read-only day.
- **Header sync status, a schedule that did not load, and the coverage strip (review 9/27 Do first 1 + the strip's publish line; 9/28, branch `fix/days-load-failed-display`):**
  the header under the title reads "Connecting" before the first load, then the save status (e.g. "Saved", "Not saving -
  data failed to load") while it has one and a write leg's red failure line (§4.7, 9/30) while one is failing, else
  **"Synced"** - but only once a `schedule_days` read has been taken in this session. Faraz 9/29: while unread the
  header keeps "Schedule not loaded" throughout (no switch to "Not saving - data failed to load" after the 3 s window;
  §4.7). `loaded` turns true even when the first read threw (the load finishes with an
  empty map, `loadFailedRef` armed so nothing autosaves), and until 9/28 that empty map read as every slot OPEN under a
  green "Synced". Now `daysReadOk` turns true where a read lands - `adoptLoadedDays`, the sign-in re-run's merge, the
  poll's `refreshDays` (an adopted read only) - and never turns back; until then the header reads **"Schedule not
  loaded"** (the public header " - Schedule not loaded"; never wording with "synced" in it: the smoke waits on
  `text=Synced`), a persistent `role="alert"` banner (`days-load-failed`, every role and `?public=1`) says so with a
  **Retry** (`days-load-retry`) that runs the poll's full `refreshAll` and toasts "Schedule loaded." or "Still couldn't
  load the schedule ...", and every site that read the map shows a placeholder instead of OPEN / "none" / zero: grid
  slots (`unread-slot`, italic "not loaded" - its own testid; `loading-slot` stays the before-load skeleton) and no
  cell is `data-open`; the today banner (`HolderTag` -> `unread-holder`, message "Silvis call now: schedule not
  loaded") with **Share today disabled** (and refused) until the schedule loads; the coverage strip's counts ("...");
  the week rows; the Open shifts board's header line and empty row; Mine / Following's next call and 90-day list;
  the Totals period line (and its CSV is disabled); "No schedule days in the database yet" only after a read; the Open
  shifts tail (`openshifts-tail` with `data-unread="1"` and no counts - not "60 / 60 ... Generate covers them");
  Setup > Periods' "slots still open" (no count while unread); Setup > Holidays' coverage and held counts ("Schedule
  not loaded", "?/?"); and **every export** - Calendar tools' .ics pills and Full group, Share read-only page / Copy,
  Open printable view, ER Call Panels Copy for Word / Download (disabled, each handler refuses with "The schedule has
  not loaded - nothing to export yet.") with the ER preview replaced by `er-preview-unread`, and My schedule's
  Download my calendar. **No day opens while unread, by any route:** `refuseUnreadDay()` guards the cell tap,
  `goToDay` (Setup > Holidays "Edit M/D" - also disabled - the East conflicts, Time off's vacation conflicts, the
  trades list "Open M/D in the day editor") and `saveDayEdit`, and the DayEditor is not mounted over an unread
  schedule - the editor would read the day as OPEN, and a scheduler's edit there survives the recovery merge as a
  local change (base `{}`) and is CAS-written over the real row. A days read that lands (`markDaysRead`) also clears a
  stale "Not saving - data failed to load" (`LOAD_FAILED_STATUS`, and only that status): Retry / the poll run
  `refreshAll`'s reads in parallel, an availability read could re-run the autosave while `loadFailedRef` was still up,
  and the following 0-row sync never reset the header.
  The notifications panel reads its feed in three states (`notifsRead`: "unread" - not yet, or skipped without a
  fresh token; "failed"; "ok"), so "No notifications yet" shows only after a read that landed. Display only:
  `loadFailedRef`, every `loaded` gate (autosave, keepalive, the session snapshot) and the wipe guards are unchanged.
  **Coverage strip (Calendar, "Next 60 days:"):** open primary / open backup (each links to its first day, or - for a
  signed-in non-scheduler - to the Open shifts board), the scheduler's three East items (item E3), then
  **"published through M/D"** (`cov-published-through`) = `lastPublishedDay` (`suLastContiguousDay(schedule)`, the Open
  shifts board's `board.end`; every role and `?public=1` can read it) and **"last published <time>"**
  (`cov-last-published`) only when the publish dialog's Send stamped `lastPublished.at` in the blob - the 9/23 CLI
  publish never did, so live it was null and the strip used to say "last published never". Neither shows while the
  days are unread. The publish dialog, Send and the notification paths are unchanged. Pins: `test/data-layer.test.js`
  "review 9/27 Do first 1 (9/28)", the four "review 9/28" checks and "9/28: the coverage strip"; smoke "days-fail"
  (the page's first `schedule_days` GET answers 500: banner, header, no OPEN, Share disabled, no strip counts, Calendar
  tools disabled with no OPEN in the ER preview, the Open shifts tail uncounted, Setup > Holidays not loaded with Edit
  disabled; Retry, clicked past the 3 s hydration window, recovers - the header reads Synced, never "Not saving",
  the exports and the tail are live, and "published through" equals the board's `data-to`).
- **Toasts and Recent errors (review 9/27 Do first 8, 10/1; branch `fix/do-first-6-9`, merged - on main since c6e4976):** the app keeps ONE visible
  toast and the newest always shows at once (`showToast(msg, tone)`, ~285 call sites, unchanged). Until 10/1 every toast
  faded after 4.5 s, so a ~370-character error could not be read and the next toast (often ~1 s later) erased it for
  good - the override reasons when both audit rows were refused among them. Now `helpers.js toastDurationMs`: success /
  info keep **4.5 s**; an **error stays until tapped or for max(8 s, 60 ms per character)**; `toastNext` makes an
  identical repeat of the toast on screen (same text and tone) one toast whose count goes up (an "x2" chip,
  `toast-count`) and whose time restarts; `toastErrorLogPush` puts **every error** on a stack of the last 10, newest first,
  one entry per distinct text (a repeat moves to the top, counted). The stack is not a queue: the slot never brings an
  older toast back. The header's status line shows **"N errors"** (`hdr-errors`, every role and `?public=1`) once the
  stack has one; it opens **Recent errors** (`error-log`, a fixed dialog at z 9550 under the toast's 9999): each entry's
  time, "N times since ..." and **Copy** (clipboard, else the hidden-textarea copy; "Copied" / "Blocked" on the button -
  never a `prompt()` or a toast), Clear and Close. It opens from the header only, never by itself (an auto-opened modal
  could cover a flow still running); sign-out empties it. `data-testid="toast"` is the message span alone - the smoke
  reads and clicks it - inside `toast-box` (the position, the tap-to-dismiss, the count chip, and a close control
  `toast-close` for an error or over a painter sheet, where the toast sits on the sheet's header and its Close).
  `dismissToast` and `showToast` are the only writers of the slot; refs (`toastRef`, `toastTimerRef`) decide the repeat
  and own the timer, since older renders' closures call `showToast`. Not built: a separate persistent dialog for the
  both-audit-rows-refused override (the review's "M" part) - its error toast lands on the stack with Copy instead.
  Proof: `test/data-layer.test.js` section DF8 (the three helpers; `dismissToast` / `showToast` and `copyErrorEntry`
  lifted and run with fake timers / clipboard; the render and header pins); the A5 / B9c toast pins moved to
  `toast-box`; the smoke's `__df2Toasts` / `__toastLog` recorders key on the text and the `toast-count` chip, so a repeat
  that arrives while its toast is still up still counts as a showing.
  Review fixes (10/2): the box is **`width: max-content` up to `min(90vw, 640px)`** - with `left: 50%` and no width it
  shrank to the half of the screen right of centre (195 px on a 390 px phone; a 160-character error 10 lines tall, now 5
  at 351 px). Over the **day editor or the claim sheet** a layout effect lifts it (`toastLift`, a spread after the A5
  position) to 8 px above the dialog's action row (`editor-footer` / `claim-actions`) when it would overlap it - at 390 px
  a long error covered Save, and the next tap there only dismissed the toast; it stays lifted while the dialog is open
  (never over a painter sheet, where it sits at the top). Tap targets: `toast-close` 36 x 36; "N errors" carries the class
  `hdr-errors` (24 px on a wide screen, 36 x 36 in the first phone block; negative vertical margins keep the header's
  height - 67 / 191 px with or without it; the inline `minHeight: 24` had beaten the phone button rule). Recent errors
  keeps the focus: the dialog (`tabIndex -1`) traps Tab (`helpers.focusTrapNext`) and closes on Escape itself, and every
  close returns the focus to the opener (`openErrorLog` / `closeErrorLog`). The previous account's stack never reaches
  the next one: the in-place account switch (`adoptSignedInUser`'s switch branch) and "Sign out and continue"
  (`signOutForLink`) empty it like Sign out, which also takes the toast down. A second Copy restarts one label timer.
  Smoke: "Do first 8 toast 390px" (a page whose availability reads answer 500; the day editor opens while the error is up -
  the box >= 300 px wide, Save's and Cancel's centres not in it, the close control and "N errors" >= 36 px). At the
  merge of main (Do first 4/5, 10/2), main's "Do first 4" recorder (`__df4Toasts`, keyed on the text only, with
  `DF4_GAP_MS` built on the 4.5 s fade) took the same adaptation: it keys on the text and the `toast-count` chip and
  measures the `toast-box`, and `DF4_GAP_MS` waits out `helpers.toastDurationMs` (8 s for its 109 characters), so each
  load's combined toast is recorded on its own (pinned in data-layer next to the toast-390 pin; the patch and its offline
  replay are in the gate folder, `run-2026-10-01/3b/df69-fix/`). The merge review (10/2) made the step enforce that: each
  record carries the chip, and a combined-toast record with one (an "x2" on the mount run's toast still up) fails it.
  The smoke's start-time tokens (`FAKE_JWT`, the A3 sign-in / refresh pair, the office, viewer and follower sessions)
  live 4 h (`SMOKE_JWT_LIFE_SEC`, was 1 h): a run slowed past an hour (72 min under memory pressure) failed late steps on
  an expired session.
  Second review fixes (10/2): the layout effect runs after a render of the app only, but a choice inside the day editor
  (a pick that raises the override box) re-renders `DayEditor` alone - the centred dialog grew, its row moved under a toast
  that had been clear of it (1180 x 800: Save covered). While a toast and the day editor / claim sheet are up
  (`toastWatch`), a ResizeObserver on the dialog and its action row, the dialog's `scroll` and the window's `resize`
  re-measure through `toastLiftNow(prev)` (the same function as the layout effect; the `toastLiftRef` mirror; set only on a
  change; all removed when the toast or the dialog goes). A lift never puts the box off the top of the screen: with no room
  above the row (a claim sheet scrolled up) it goes back to the bottom. The "N errors" button is now a transparent tap box
  with the outlined pill inside (`hdr-errors-pill`): at 360 px the status words can wrap it onto a line of its own (+12 px,
  the only height change), and the 36 px outlined box overlapped "Silvis Surgical Care" above by 11 px - the 17 px pill
  stays on its line. Smoke "Do first 8 toast 1180x800 editor resize" (the same page: an ineligible pick, or a 600 px spacer
  when the pick does not move the row under the toast). Recent errors > Clear still lets the focus fall to the page (its
  opener goes with the last error) - left as is.
  **Copy keeps the focus (12/6, DAV 2020 - found porting Recent errors to Davenport, 2a):** the hidden-textarea copy (when
  the clipboard is missing or refuses) takes the focus to select its text, and until 12/6 left it on the page's body once the
  textarea was gone - outside the dialog, so Escape (the dialog's own `onKeyDown`) stopped closing it and Tab left the
  trap. `copyErrorEntry` now notes `document.activeElement` before the textarea and focuses it again after, if
  `document.contains` it - Davenport's port, line for line. Proof: DF8's "DAV 2020" check runs it against a page model whose
  textarea takes the focus (copied, blocked, thrown, the button gone, a `focus()` that throws) and a mutant without the line;
  the smoke's "DAV 2020 Recent errors Copy keeps the focus (390)" makes Chromium's clipboard refuse, copies, and reads the
  focus on Copy, Escape closing the dialog and the focus back on "N errors".
- **My schedule / Following rows on a phone (review 9/27 Do first 9, 10/1; branch `fix/do-first-6-9`, merged - on main since c6e4976):** the hero + 90-day
  list is one renderer, `daysBlock(who, own)` (Mine and the Following view). Until 10/1 a row was date (92 px), role
  (58 px), holder (min 120 px), padlock, badges, offer tag and the buttons; at 390 px the card leaves ~308 px, so the
  padlock wrapped onto a line of its own on every locked row, and the list was a nested 420 px scroller (about 6 rows
  visible on a phone). Now: the **padlock sits inside the date span** (`mine-date`, `inline-flex`, nowrap, 92 px, no
  shrink); the holder (`mine-holder`) is nowrap, `minWidth: 0`, with an ellipsis kept for words longer than a whole row (the
  full words on its `title`; its phone flex below); on the own view **"Trade"** (was "Propose a trade"; title "Propose a trade for this day") and **Give
  away** sit together in `mine-acts` (class `mine-acts`, `marginLeft: auto`) - one line with the row on a wide screen.
  `.mine-upcoming { max-height: 420px; overflow-y: auto; }` is the wide-screen scroller; the phone block (`<= 600px`, the
  grid's) sets **`max-height: none; overflow-y: visible`** (the page scrolls; no cap on the rows - the smoke compares the
  count with the served rows) and **`.mine-acts { flex-basis: 100%; justify-content: flex-end; }`**, so a phone row is
  date (padlock inside) / role / holder on one line and, on the own view, Trade + Give away right-aligned on the line
  under it (each >= 36 px by the phone `button` rule). A holiday-unit badge (`data-badge="H"`) carries the unit's name
  (`.mine-hol-name`) and the legend letter (`.mine-hol-letter`, hidden outside the phone block); on a phone the name gives
  way to **H** (the full words stay on its `title`, as the grid's `.cal-hol` gives way) - gate fix 10/2: the full smoke
  found Acton's Christmas rows wrapping at 390 px ("Christmas" + "not offered" need ~314 px beside the date and role, ~308
  px is there). Review fixes (10/2): on the **own view the badges and the offer tag sit inside `mine-acts`**, ahead of
  Trade and Give away - beside the date and role they left the holder 11-64 px at 390 px ("bac...", the colleague's name
  lost; the `title` is unreachable on a touch screen), and every row of a submitted period carries a tag. On a phone they
  share the second line with the buttons (`mine-acts` wraps, so H + F + EV + a tag on a 360 px phone never push the page
  sideways) and the holder keeps line one (~138 px at 390). The holder's flex is the class `mine-holder`'s: `0 1 auto` on a
  wide screen (the Following view's badges follow the name again instead of sitting at the row's far end; the own rows'
  badges sit at the row's end next to Trade - accepted at the second review), and since the second review fixes
  **`flex: 1 0 auto; max-width: 100%`** in the phone block (was `1 1 0`): the holder grows into the rest of the line but
  never shrinks below its words - the Following view's badges, right after it, had clipped the colleague's name ("bac..."
  at 360-390 px, every row at 320 px); now badges that do not fit wrap under the name, and a name that does not fit
  beside the date and role takes a line of its own (an own row at 320 px is three lines, 87 px). A short screen (`@media (max-height: 500px)`, a phone in landscape) drops the 420 px scroller too (smoke "DF9 844x390", since the merge review, 10/2). Smoke
  "DF9 390px own rows" now also fails a clipped holder (`scrollWidth > clientWidth + 1`) or a chip outside `mine-acts`.
  Measured offline on the seed rows at 390 px: a Following row 25 px
  (was 44-48), an own row 67 px (was 71), the list part of the page (was a 420 px box). The `mine-give` line, the
  `mine-trade` prefix and the `mine-role` span are unchanged (pinned). Proof: `test/data-layer.test.js` section DF9
  (`daysBlock` lifted and run on a `createElement` stub - the padlock in the date span, the holder's style, `mine-acts`
  with Trade / Give away and their handlers, no inline scroller, 60 days = 60 rows; the `<style>` rules by block); smoke
  "DF9 1180px" (the 420 px scroller, one line per row), "DF9 390px own rows" (Acton through the scheduler's picker) and
  "DF9 follower (light | dark) 390px: every row's date / role / holder is one line" (since 11/1 every row - a follower's rows carry no padlock; badges may wrap under the
  name), all through `DF9_ROWS_PROBE`, and "DF9 follower (light | dark) names" (no Following holder clipped: the real rows
  at 390 px, then H + E + F + EV injected after every holder at 390 / 360 / 320 px).
- **Theme (O/R, 9/22; delivered 9/23, Prompt 12 TH):** every colour is a named token in `app-styles.js` — `THEME.light` / `THEME.dark`, read in the JSX as `T = THEME[dk ? "dark" : "light"]` (the older `dkBg` / `dkText` / `dkSubtext` / `dkCardBorder` names are aliases of `T.*`). Light: navy `#13294B` for the header bar, nav, primary buttons and card titles; orange `#FF5F05` as an **accent only** (count badges, the active-tab underline, the today ring), `#C2410C` wherever orange is text on white, `#FFECE2` as its tint (`#FFE8DB` until 12/6); page `#F6F8FB`, card white, text `#1F2A3A`, muted `#5B6B82`; **OPEN stays red `#B91C1C`**. Dark: page `#0B1A33`, surface `#13294B`, text `#E6ECF5`, accent `#FF8A4C`, muted `#9FB0C8` (OPEN `#F06060`); the dark `<style>` sheet matches the light literals in React's `rgb()` form and re-paints them. Per-surgeon colours are **data keyed by roster id** (`SURGEON_COLOR_BY_ID`: s1 navy `#1F3A6B`, s2 orange `#B74916`, s3 teal `#0F766E`, s4 plum `#6B3FA0`, s5 olive `#637518`, s6 slate `#475569`; each with a pill tint and a dark-page variant; 12/6 (Faraz, "5 yes to all"): s2 from `#D9561A` and s5 from `#6B7F1A` a step darker in the same hue, so every pill name reads >= 4.5:1 - WCAG's text class, which `test/ui/contrast.mjs` holds them to since then) and by roster **type** (`OUTSIDE_SURGEON_COLOR`: grey `#6E6E6E` - `#737373` until 12/6, which the dashed border keeps) — `rosterColors(entry, idx)` / `rosterNameColor(c, dark)` / `pillBorder(c)`, never a name in code; P/B stay text weight. The opening screens (sign-in / sign-up / reset / set-password card's SSC tile, links and button, the biometric tile, loading, crash) use the orange `OPENING` gradient `#CC4C04 → #C34508` with white text in both themes, as does the call to action `css.cta` (12/6, Faraz "You can darken": a step darker in the same hue than `#FF5F05 → #E8520A`, whose white read 3.05 / 3.72:1 - now 4.56 / 5.03, WCAG's text class); `manifest.json` `theme_color` + `background_color` and `<meta name="theme-color">` are `#FF5F05`; the three icons are the supplied orange "SSC" tiles (installed PWAs pick them up on their next manifest refresh; iOS may need remove + re-add). The exports (share page, printable month, ER panels — `helpers.js exportColorsFor`) resolve through the same `rosterColors(entry, idx)`, and the export CSS carries the theme (`.hd a` `#C2410C`, `.ro` / `.wh` `#13294B`, navy toolbar button); roster pills rendered as buttons carry `data-pill`, which the dark sheet's generic button rule (`button:where(:not([data-pill]):not([data-tab]):not([aria-label="Notifications"]))`) leaves alone; the Fairness bars use `T.barTrack` / `T.barStart` / `T.barEnd` (both gradient stops ≥ 3:1 on the track in each theme); count-badge digits are `onAccent` (`#13294B` light, `#0B1A33` dark, ≥ 4.5:1). The theme is a per-device choice in Settings > Appearance - Light / Dark / Auto (item 5, Faraz 11/1; `helpers.js` `themePrefFromStorage` / `themeIsDark` / `themeStorageWrites`): `silvis-dark-mode` keeps its meaning for every build (`"true"` while the device shows dark - all an older cached build reads) and is the Light / Dark choice; `silvis-theme` = `"auto"` marks Auto, which follows `prefers-color-scheme` live (the module-scope `useMediaQuery` hook: a `matchMedia` listener, `addListener` on old Safari, re-read when the app returns to the screen). Nothing stored = Auto; a device that ran an older build has the flag, so its Light / Dark stays. Proof: `test/data-layer.test.js` [TH] pins, `test/ui/contrast.mjs` (every token pair in WCAG's own class since 12/6 - 4.5:1 text, 3:1 large text and graphics; `KNOWN_BELOW` lists a row below its minimum with its floor, empty since Faraz's "You can darken" the same day; printed by the smoke), `test/ui/smoke.mjs` (sign-in + month view screenshots per theme, computed-colour probes, the source grep for the Davenport blues / `DSG`).
- **Storm and Illini orange (Faraz 12/15, his pick from the colour review SIL ran with Astra):** the structure moved from Illini Blue to a deep Storm, the University of Illinois brand's own neutral (brand.illinois.edu/visual-identity/color). Light: `#242927` for the header bar, nav, primary buttons and card titles (the tokens keep their name `navy`), page `#F7F8F8`, text `#282A29`, muted `#676B6A`. Dark: page `#181C1A`, surface `#242927`, text `#EAECEB`, muted `#ACAFAE`. Every navy and blue-grey literal of the 9/22 theme moved to Storm's hue at the same OKLab lightness - in `app-styles.js` and `index-source.html` alike, in hex and in `rgb()` form, so the dark sheet's selectors follow the literals they name - with the dark card a step darker (`#242927`) so the dark OPEN red keeps 4.6:1 on it; comments keep the 9/22 values they quote. Unchanged: Illini Orange with its text, tint and dark tones and the orange opening; the meaning colours (OPEN red, success green, the backup / warning amber, a Generate preview's violet, the APP rose, the East-vacation states); the six surgeon pills; the painters' pending / draft rows (`PAINT_ROWS`, which keep their blue tints so a drafted row never reads as a weekend row); the manifest and the SSC icons; and the exports (`helpers.js` keeps Illini Blue - a follow-up if wanted). `test/ui/contrast.mjs` passes all 258 pairs; the pins of exact colours moved with the scheme (`test/data-layer.test.js`, `test/open-shifts.test.js`, `test/ui/theme-regions.js`, `test/ui/smoke.mjs`).
- **Week starts on Sunday (Item A, Faraz 9/23 evening):** the month grid starts the week on Sunday, like the Davenport app, by a per-device setting - `weekStartsOn` (`'sun'` default / `'mon'`), stored in localStorage `silvis-week-start` (read through `helpers.normalizeWeekStart`, so a missing or garbage value is Sunday) and set under Settings > Appearance ("Week starts on: Sunday / Monday", `data-testid="week-start-sun"` / `week-start-mon`, `aria-pressed`). ONE grid builder serves the three month grids: `helpers.monthGridDays(year, month0, weekStartsOn)` runs from the Sunday (Monday) on/before the 1st, padded to whole weeks (28 / 35 / 42 cells), and `helpers.weekdayLabels(weekStartsOn, names?)` rotates the header labels; the calendar view's `gridDays` and header row read the state (the grid carries `data-week-start`, each header `data-dow` / `data-weekend`), the share page (`generateShareHTML(..., { weekStartsOn })`) and the printable month (`buildPrintableCalendarHTML({ ..., weekStartsOn })` - week rows, DOW ribbon and the mini calendars) take it as an option and default to Sunday. The weekend-unit tint follows the day, not the column - Fri, Sat and Sun wherever they fall (columns 0, 5, 6 in Sunday mode, where Sunday opens the row and Fri/Sat close it) - and the small "weekend unit" label sat on the Fri header until 10/21 (gone since - the tint and the legend say it). Nothing week-based moves: `monOf()`, the ER-panel author's Mon-Sun week rows (MON/SUN DATES - the ER panels and the share page's table), the East weeks and the forecast are untouched, and the day cells are identical in both modes (only the padding cells move). Proof: `test/exports.test.js` (the three Item A checks: the helper over 24 months, the share grid and the printable in both modes, the week rows unchanged), `test/data-layer.test.js` (the Item A source pins) and the smoke's Item A step (header Sun..Sat by default, Mon..Sun after the Settings control, Sun..Sat again; `calendar-oct-2026-{sunday,monday}-first.png`).
- **Vacations grouped per surgeon (Item B, Faraz 9/23 evening):** the Time off card and Setup > Vacations render one block per surgeon in roster order instead of one date-sorted row per range: a header (`data-testid="vac-group-<id>"`, with `data-upcoming` / `data-past`) carrying the Badge (the last name), the roster full name only when it exists and differs from the chip (Sarkar's is empty in the seed, so his header is Badge + count; whether the header should read Badge + count only, Badge + given name, or as now is Faraz's call - open), "N upcoming" and - with Show past on (`data-testid="vac-show-past"`) - "+M past", then that person's ranges underneath as compact lines (`data-testid="vac-line-<id>-<start>"`, `data-start` / `data-end`): "Nov 19–22", "Nov 25–29", "Jan 9–10 (2027)", a single day as one date, a cross-month range as "Nov 30–Dec 2" (`helpers.vacRangeLabel(start, end, todayStr)` - the year suffix appears only when the range leaves the current year; the ISO dates stay on the line's `title`), the operational note in italics after the range, the "past" tag as before, and each line's Edit / Remove controls with the same permissions (scheduler or coordinator for anyone, a surgeon for own future ranges). `helpers.groupVacationRows(vacations, personIds, todayStr, showPast)` does the grouping (order given = roster order, rows sorted by start, past rows counted on the header and listed only with Show past; a person with nothing to show is omitted); a one-person view (My schedule > My vacations, `data-testid="mine-vacations"`, or a surgeon's own Time off card) shows just the lines without the header. The East (Davenport) list (`EastVacationList`) was already one block per person and is unchanged. Proof: `test/data-layer.test.js` (the two Item B helper checks and the Item B source pins) and the smoke's Item B steps (Time off: groups in roster order, Khan's header, the new "Mar 2–3 (2027) harness range" line with Edit / Remove, the Show past toggle; My schedule: no header in the one-person view - with the fixture holding no upcoming Khan range the smoke says so and the data-layer pin carries the proof; Setup > Vacations: the same groups).
- **Suggested trade partner (Item C, Faraz 9/23 evening):** once "My day + role" (or the date + role) names a slot the From surgeon holds, the Propose a shift trade card shows a "Suggested" row (`data-testid="trade-suggested"`) above Trade with: up to three ranked chips (`data-testid="trade-suggest-chip"`, `data-id`, `data-return-day` / `data-return-role`), each "Name - reason"; one tap fills Trade with and, when one was suggested, the return day + role. The ranking is the pure `helpers.suggestTradePartners(ctx, schedule, day, role, fromId, opts)` over INJECTED checks - the card passes its own `tradeEligibility` / `tradeEligibilityOver` (the rules.js chokepoint, locks ignored, claim flag) as `opts.eligibility(days, role, id)` and `tradeUnitOf` as `opts.unitOf` - through the App-scope `tradeSuggestionsFor(day, role, fromId, kind)`: (a) hard-eligible only (an unknown or thrown check = not shown; no rules context = no row, the existing warning stands); (b) fewer soft flags first; (c) then the lowest running total in that role for the day's year (`ttTotalsFor` from Jan 1 / the year's floor `TOTALS_YTD_FLOORS` to Dec 31 - the Totals numbers), reason "lowest primary total, 9" / "primary total 11" - one clause; the soft-note count and the tally window ("backup total 9/14-12/31: 17", `entry.window`) live in the chip's tooltip; (d) for a member's two-way proposal, people holding an upcoming day (every published day from today on - `opts.horizonDays` is an opt-in cap, none by default, like the card's own return picker) the proposer is eligible to take back rank first, the earliest workable one becomes the chip's return day ("can give back Tue 10/20 P"), someone with none is still listed ("no return day found") but last - the scheduler's proposals and a give (Prompt 19: `kind` "give", the card's Give away switch) skip (d); a return day never falls inside the vacation range that was just refused (`opts.avoidReturnDays`, a `{ start, end }` or predicate that skips a unit when any of its days is inside - the App-scope `tradeAvoidWindow(day, fromId)` supplies `vacConflict`'s range for the refused person's own conflicting slots, so the box and the card agree; the rules cannot know the range because the time_off row was never written); (e) unit-aware: a unit day with "Trade the whole unit" on is ranked over the whole unit and a return unit pairs day for day (a unit day of theirs never comes back as a split; the reason then says "(3-day unit)"). Ties keep roster order. The top suggestion also appears on the vacation-conflict box's button ("propose a trade - suggested: Acton", `data-suggested`) and on the day editor's "Propose a trade for this day" link (via the `suggestTrade` prop); both only pre-fill the card through `proposeTradeForDay(day, role, pick)` - `pick = { from, to, returnDay, returnRole }` sets Trade with and the return day, and for the scheduler also From (the holder the suggestion was made for - a pool member only; the editor suggests nothing for a slot an outside surgeon holds, so From never becomes an id the select cannot show). Nothing about proposing, accepting or applying changed. Proof: `test/data-layer.test.js` (the three Item C helper checks over a fixture schedule with a stubbed check - one-way ranking, two-way return days, the opt-in horizon, the unit pairing, the avoid window and the whole-schedule scan - and the Item C source pins) and the smoke's Item C steps (390 px: chips inside the card, no page scroll, tap fills Trade with; desktop: the editor link names the suggestion and pre-fills the card; the Time off refusal step reads the box's "suggested: <Name>" button and the pre-filled Trade with). The two-way path (a chip carrying a return day filling the return fields) is proven by the helper checks and the source pins only - the main harness session is the scheduler; the Prompt 19 S2 member session (smoke A2m, Burchett at 390 px) shows trade-mode chips carrying a return day and give-mode chips carrying none.
- **Sign-in card (Prompt 16 A2, 9/23):** invite-only. The card has no sign-up path (no "Sign up" link, no sign-up branch in `handleAuthSubmit`, no `auth.signUp` helper in `config.js`; Faraz turns public sign-ups off in the dashboard) and its one secondary action is "Forgot your password?" (accent-coloured). At mount, before the success-hash branch, the app runs `helpers.authLinkError(location.hash, location.search)`: GoTrue sends an expired or already-used invite / reset link back as `#error=…&error_code=otp_expired&error_description=…` (or the same keys as a `?error=…` query), and any such shape shows the ONE message "This invite or reset link has expired or was already used - ask the scheduler for a new invite, or use Forgot your password." — on the card (`data-testid="auth-error"`) when signed out or when a stored session turns out dead (`auth.getUser()` returns no user, so the card follows the spinner), as a toast only once a stored session actually signs the person in or hands over to the biometric tile (never at mount under the Loading spinner) — then `history.replaceState(pathname + cleanSearch)` drops the three error keys (other query keys survive) so a reload does not repeat it. The success hash (`#access_token=…&type=recovery|invite`) is untouched. The parser is unit-tested for the hash, query and success shapes and the card is pinned in `test/data-layer.test.js` (section A2); the smoke opens the signed-out page with the error hash and the query form (`signin-expired-link.png`).
- **Setup:** roster (names/codes; no contact fields); **Users** (link auth users to roster ids, set roles — the only place emails appear, read from `user_profiles`); **Rules** editor per surgeon (availability mode, recurring patterns with a live "next 8 matching dates" preview, weekend style + partner + "Primary contribution" ((none) / weekends, L), max consecutive (hard primary-only, soft any-role), days off between call stretches (soft, 10/18), holiday-unit-as-one-day opt-in, monthly cap (primary days) and target (blank = equal share; a number = primary target), "Does not take backup", holiday rules, East feed toggle) ⟶ **10/1 (Prompt 24, Faraz 9/30: "the rules section in the settings is overwhelming"; UI only): per surgeon a read-only summary in plain words first (`helpers.js` `suRulesSummary` - one line per family, built from the data, an unknown key listed on an "Other" line as not read by the engine; review fixes 10/1: every day-limiting rule described on its own, soft terms marked soft and read with the group weights, cross-checked against `rules.js` eligibility in `test/data-layer.test.js` [P24]), then only the rules that surgeon uses (`SU_RULE_FIELDS`: a key present with a value other than its default) with an "Add a rule" menu for the rest (grouped: availability, weekdays and patterns, weekends, limits, East / Davenport, holidays, backup; the select only chooses, an Add button adds) and a Remove per rule (it asks first, naming what goes, when the rule holds more than what Add writes - `suRuleRemoveConfirm`); the select is "Prefers" ((none) / weekends / weekdays); one collapsed **Advanced** section holds the per-surgeon JSON editor, the group rules, the weights (their own collapsed group, plain names) and the group JSON editor; the same Save / Revert / Unsaved flow and save path;** **Roster** also takes outside surgeons ("Add outside surgeon": name + code + operational note, M) and, 12/7 (gap 4), each entry's call dates ("Call from" / "Call until": a real day or empty, the first not after the last - `helpers.js rosterCallDates`; the save keeps them after the six keys and the `roster.edit` audit row names them; `test/data-layer.test.js` [RD], the smoke's roster-dates pass); **Availability** entry (dated rows by kind, plus quick paste of a date list like Burchett's); vacations (scheduler view of everyone's, with override entry); **Holidays** editor — per year, each unit's days (editable) and its primary + backup, with the major/minor fairness counts beside each name; East feed panel; **Generate** with range presets — *Through end of year* (this round) and *3 / 6 / 9 / 12 months from the last published day* ⟶ **9/22 late (Prompt 12 AB): every preset starts at the first open slot on or after today** (§6, §15) — plus N, "respect locks", preview → publish with diff; import from `silvis-seed.json` (file picker; the importer writes no contact fields and refuses a file that contains any); office contacts (entered by hand — the ER-panel author).
- **Setup asks before unsaved edits go (U17, Silvis M10, 12/7 - BEHAVIOUR; the review doc's UI improvements):** collapsing a Setup card or switching views unmounted the editor, and its draft went without a word. Spec F's model (My APP days) now covers Setup: each editor with a Save button reports its draft through `useSetupUnsaved(label, dirty)` (module scope, beside `Collapsible`) - the roster, the APP shift types, a surgeon's rules (named by his roster name), the group rules, the holiday units, the holiday plan's swaps since Plan, the pay settings. A dirty editor stands in `SETUP_UNSAVED` with its words and the cks of the cards it sits in (`CollapsibleCksContext`: each card adds its own ck), registered in a layout effect so the registry is current before the next event, and taken out in the commit that saves, reverts or unmounts it. Closing a card that holds one asks first and stays open on Cancel (opening never asks; another card's draft is not its question); every way off Setup asks first through `leaveSetupOk`, beside spec F's `leaveMineOk` - a view change through `setView`, an update banner's reload, Sign in again - and the question names what would go (`helpers.setupLeaveWords`: "Leave Setup and discard your unsaved changes to the roster and Khan's rules?"). While dirty the editor also arms the browser's leave-page question (beforeunload: a desktop browser, an Android one on a reload; iOS never shows it, and a phone's app switcher skips it); `reloadForUpdate` switches it off after its own OK (`SETUP_UNSAVED.unloadOk`). The questions are the browser's `confirm()`, like every unsaved-draft guard today: `setView` answers synchronously and its callers stop on false, so moving them to the in-app dialog is C3's remaining group, in one piece. Out of scope: the add forms (availability, East overrides, office contacts - the last keeps its fields in CallSchedule), the Users names (saved on blur), and Generate, the period and the vacation forms (their state lives in CallSchedule, so a view change keeps it). A new Setup editor with a Save button calls the hook at its top level, before any return. Proof: `test/data-layer.test.js` [US] (the words, the registry and the hook on a stand-in React, the card's close, the leave guard - each run - and the wiring; 28 mutants) and the smoke's U17 step (Acton's rules: close and leave declined keep the draft, leave accepted drops it, close accepted closes, a clean card asks nothing, no blob write).
- **iOS safe area (Prompt 16 A5, 9/23):** the viewport meta carries `viewport-fit=cover` (the `#FF5F05` `theme-color` meta and the black-translucent status bar stay), so the installed PWA draws under the notch and the home indicator, and `app-styles.js SAFE_AREA` (the two `env(safe-area-inset-*, 0px)` readers, spread after the padding shorthand because React applies style keys in order) keeps the UI out of them: `css.hdr` pads its top by the inset on top of its 14 px, the three fixed bottom banners (update-available, minimum-version, session-expired, 44 px apart) position through `css.bottomBanner(stacked)` - the lowest pads by the inset, the ones above are lifted by it - the toast lifts by it (and by the top inset while a painter sheet parks it at the top), and the day editor's sticky Cancel / Save row pads by it like the painter sheets' footers; proof: `test/data-layer.test.js` [A5] and the smoke's 390 px step under Chromium's `Emulation.setSafeAreaInsetsOverride` (47 / 34 px: header padding-top 61 px, editor footer padding-bottom 46 px, the session-expired banner 43 px at bottom 0; review shots in `docs/screenshots/ios-safe-area/`).
- **Undo per edit and per day (Prompt 16 B1, 9/23):** the header's Undo button used to put back a whole-map snapshot of the schedule, which silently reverted any claim, trade or other device's write that had landed since the edit (the 9/23 review, section 3). Now every push site (the day editor save, Clear range, Accept & Publish, the seed import's schedule leg, a snapshot restore) hands `pushUndo(prev, next)` both maps and `helpers.undoEntry` stores only the days that differ, each as `{ day, before, version }` - the assignment the day had before (null for a day with no row) and the `schedule_days` version this session had last seen for it (`dayVersionsRef`, null when none). Undo (`helpers.undoApply`) puts back only those days and only where the version is still the recorded one; a day whose version moved is left as the table has it and named in the toast ("Undo: 2 of 3 days restored; 1 changed since (10/16)."; "Undo: 1 day restored (10/29)." when nothing was skipped). The session's own write moves the version too (POST -> 1, PATCH v -> v+1), so `syncScheduleDaysNow` reports it right after it advances `dayVersionsRef` through `helpers.undoNoteWrite`, which advances every entry that carried the version the write went out against (`sentAgainst`: the map's version, or - in the duplicate-POST branch, when another device created the row inside the debounce - the re-read version the CAS retry used, so an entry recorded at "no row" is NOT advanced there and that day reads as changed since; the review of B1) - an entry stays restorable across its own save and across a later edit of the same day; the realtime handler, the poll merge and the conflict reload never note anything, which is exactly what makes a foreign move "changed since". The history lives in `scheduleHistoryRef` (the sync loop and the `[]`-deps handlers read it) mirrored into `scheduleHistory` for the button; a restored day re-syncs through the ordinary CAS path (a day restored to "no row" is written empty, never deleted). Proof: `test/data-layer.test.js` [B1] (the helpers, the two stubbed-map scenarios - one action over A and B with a claim on B, and edit A / edit B / foreign change on B's day - the sync-loop note inside the app-safety-2 harness, and the source pins) and the smoke's B1 step (two saves then Undo restores exactly the later one with a `PATCH ?day&version=eq.1`; a save followed by a foreign v9 row is skipped and named, nothing written).
- **Recovery / invite link on a device that already holds a session (Prompt 16 B7, 9/23):** the mount effect used to store the pair from `#access_token=…&type=recovery|invite` unconditionally, so a reset or invite link opened on a shared computer silently replaced whoever was signed in there (the 9/23 review, section 3, security minors). Now the hash leaves the URL first (`history.replaceState`, so a reload never replays the tokens) and the pair goes to `config.js auth.adoptLinkSession(pair)`, the only place that decides: it decodes the link token's `sub` (`jwtClaims`), re-checks a stored session through `auth.getUser()` (which may refresh it, and clears it when it is dead) and stores the pair only for the **same** account or for **nobody** (a dead stored pair counts as nobody) — and when the same account is *live* on the device the link pair is probed first (`auth._probeLinkPair`: `GET /auth/v1/user` with the link's bearer, then one refresh POST with the link's refresh token when the access token is rejected; storage and the session flags untouched), so a dead link answers `{ status: "dead", kept: true }` and the live session stays (the mount effect then goes on to the ordinary session path and the expired-link message is a toast over the signed-in app, never a sign-out), a link whose access token expired but whose refresh token is good is stored as the rotated pair, and a probe that hits a network error - since 10/1 also a 5xx / 429 / 408 on either request; only 400 / 401 / 403 make a link dead (§4.9) - keeps the live pair and opens the card for it (`{ status: "ok", kept: true }` — the password PUT goes out with the live session, the same account); for a **different** account it stores nothing and answers `{ status: "conflict", signedIn: { id, email }, linkEmail }` — when the stored session cannot be re-checked (network) the two tokens' `sub` claims decide and the answer is flagged `unverified`. After a store it calls `auth.getUser()` again on the new token and answers `{ status: "ok", user, email }` (`user` null and `unverified` on a network error, the e-mail then from the token's claim), `{ status: "dead" }` when the link token is rejected (nothing left in storage) or `{ status: "invalid" }` for an undecodable pair; it never throws. In the app the set-password card says "Setting a password for **<email>**" (`data-testid="link-account"`); on a conflict the card switches to `authMode === "linkconflict"` (`data-testid="link-conflict"`): "This device is signed in as <signed-in e-mail>. The link you opened sets a password for <link e-mail>." with **Sign out and continue** (`data-testid="link-signout"`: `auth.signOut()`, biometric enrollment dropped like `handleSignOut`, then the same pair is adopted and the set-password card follows) and **Keep me signed in** (the pair is dropped and the page reloads — the hash is already gone, so that is the ordinary mount with the stored session). The waiting pair lives in `pendingLinkRef` (memory only; the app never calls `auth._saveSession` and never writes a token to storage itself); a dead link token shows the A2 expired-link message on the sign-in card. `auth.updatePassword` catches a thrown fetch (`{ error: "No connection - try again" }`, a non-JSON error body still reads as an error) and `submitNewPassword` carries a `.catch`, so an offline password PUT ends the busy state with a message instead of a stuck "Updating" button. Proof: `test/data-layer.test.js` [B7] (twelve behaviour checks with a stubbed `getUser` and a bearer-aware fetch stub — no session, same user (probed once), same account live + dead link (kept, nothing stored), same account live + expired access token with a good refresh token (the rotated pair), same account live + probe on network (kept), different user, different user then `signOut()` and a second adopt, dead stored session, network on the re-check both ways, dead link token, network after the store, junk, `updatePassword` offline — plus the source pins) and the smoke's B7 step (390 px, both themes, a fixture session stored: the same account's hash opens the card at once; the same account's dead hash (`/auth/v1/user` 401, its refresh 400) leaves the stored pair alone and the app comes up signed in with the toast; another account's hash shows the conflict card with both addresses and leaves the stored pair and the logout endpoint untouched; "Keep me signed in" comes back signed in; "Sign out and continue" makes exactly one `POST /auth/v1/logout` with the old bearer and only then stores the link pair; `recovery-conflict-390-*.png`, `recovery-setpassword-390-*.png`).
- **Viewer role (Prompt 16 B3, 9/24):** the read-only account — `userProfile.role === "viewer"` with no roster link (the office viewer, and every invited account until the admin links *and* promotes it in Setup → Users) — used to get the office's dead ends (the 9/23 review, section 3): a permanent "not linked" banner on every view, the same sentence twice on Time off & Trades, an empty calendar-sync card and an unfiltered Alerts feed. `isViewer` (declared beside `isCoordinator`; a failed profile read is never a viewer — its fallback profile also reads `viewer`, but `profileLoadFailed` keeps the red banner and every gate as it was) branches four places: the unlinked banner never renders; Time off & Trades is one "Vacations" card with the viewer's own sentence (`data-testid="viewer-timeoff-note"`), no form and the whole group's vacation list read-only (`renderVacationList(all, false)`; `time_off` is readable by every signed-in account), and the trades IIFE returns null as it does for the office (no card, no request list - and the nav tab reads "Time off" rather than "Time off & Trades" for both roles, pinned); Settings → Live calendar sync offers the public full-schedule feed (`${EDGE_FN_BASE}/calendar-sync`, `data-testid="calsync-full"` — the block the scheduler already had, now shared; the per-surgeon pills stay the scheduler's and the personal block still keys on the roster link, so no empty "My calendar" block); the Alerts feed is `helpers.notifVisibleTo(notifications, { isScheduler, isViewer, mySurgeon, clearedBefore })` — one pure function for every role (scheduler: everything; a linked surgeon: the four group-wide types plus the rows that name them; a viewer: `schedule_published` and `open_shifts` only; an account with a role but no link yet: everything, unchanged) — and the Account line says "a read-only account" instead of "unlinked account". Mine, Paint offers and the offer painter already keyed on the roster link. Proof: `test/data-layer.test.js` [B3] (the helper over a six-row feed for each role and the Clear watermark, plus the source pins) and the smoke's viewer session (a third mocked profile, role `viewer`, no `person_id`, its own `notifications` GET answering four types; 390 px in both themes: no `unlinked-banner`, no `trade-card`, the "not linked" sentence absent from the whole page, `calsync-full` holding the public URL with no "My calendar" block, the Alerts panel listing exactly the publish and open-shifts rows with the badge reading 2; `viewer-390-light.png`, `viewer-390-dark.png`).
- **Setup > Users: Follows (Prompt 20 F2, 9/24):** the admin chooses whom a viewer or coordinator account follows in a "Follows" column between Roster link and Since: one chip per *active* roster surgeon in roster order (code on the chip, name in the title, `aria-pressed`, `data-testid="user-follow-<uuid>-<id>"`), plus any id the row follows that the active roster no longer lists, placed after them so it can still be cleared. Surgeon, scheduler and admin rows show a muted "-" (`user-nofollow-<uuid>`) and no control. A click saves through the existing path, `onSave` -> `saveUserProfile` (admin only; `PATCH user_profiles?id=eq.<uuid>` with `return=representation`), one save per row at a time, and its `users.link` audit summary names the ids: "follows s2, s5" or "follows none". Before the PATCH, `helpers.followsPatch` checks every save. It refuses `follows` unless the role after the patch is viewer or coordinator, and it refuses anything but distinct roster ids (or ids the row already follows). A role change away from viewer or coordinator on a row that follows someone adds `follows: []` to the same PATCH, because a list left on a row with no control would be invisible; the audit reads e.g. "role -> surgeon, follows none". The Setup > Users read stays `user_profiles?select=*`, since naming the column would answer 400 before revision o is applied. `helpers.followsColumnState(rows)` then says "present" (any row carries the key; the column is NOT NULL with a default), "absent" (rows without it) or "unknown" (no rows). While it is absent the card shows `users-follows-pending`, the chips are disabled and `toggleFollow`'s own guard refuses the save, so the page loads normally and writes nothing. Proof: `test/data-layer.test.js` [P20 F2] (the helpers' behaviour, the `saveUserProfile` gate and summary, the source pins) and the smoke's Setup > Users pass at 390 px (`setup-users-follows-390.png`).
- **What a follower gets (Prompt 20 F3, 9/24):** read-only, driven by `user_profiles.follows` and the follower's OWN prefs row (keyed by `profile_id`; no row = every flag on, the default hour). In the app, `helpers.followedIdsOf(profile, rosterIds)` gives `myFollows` (a viewer / coordinator with no roster link only; never after a failed profile read): `notifVisibleTo(..., { follows })` shows him exactly what each followed surgeon reads; the Mine tab reads "Following" and renders one `following-card` per followed surgeon through the same `daysBlock(who, own)` as Mine (hero + 90-day list; `own` false = no trade button, no offer tag, no painter, no vacation entry); Settings > Live calendar sync lists each followed surgeon's `calendar-sync?surgeon=<CODE>` with Copy (`follow-sync`) above the full feed; Settings > Notification settings gives him his own switches (Prompt 20 R2 - the next bullet; F3's `notif-follower-note`, which sent him to the scheduler, is gone). `profilePollMerge` also compares `follows` (order-aware), so an added or removed follow reaches an open app on the next 60-second poll. His one client write path is his own prefs row (R2). In the functions (repo only until deployed after revision o - `edge-functions/README.md` section 3): the `@followers` plain-JS block (identical in both) - `daily-reminder` reminder mode mails "Reminder: Dr. <Name> is on primary call at Silvis tomorrow (Fri 10/9), backup <Name>" once per followed surgeon on call tomorrow at the follower's own hour and `shift_reminders_email`, and its dryRun answers `followers`; `send-notification` adds, after every gate and on the follower's own flag, the followers of `followerUniverse` - the notice's own parties (the trade row's two, the claimer; never a scheduler-linked copy), a targeted list, or for a broadcast every follower - for `trade_*` (a give included), `shift_claimed`, `open_shifts` and `schedule_published` (the publish broadcast reaches linked persons only, so a follower was never in it), and answers the `followers_*` counts (`followers_added` to an admin / scheduler caller only). The follower frames' footers point him at his own switches ("... use Notification settings under Settings in the app" - Prompt 20 R2; F3 said "ask the scheduler"), which is what the section 3 deploy PRECONDITION asks for. Both read the accounts with `select=*` (no follower before revision o, never a 400). Proof: `test/data-layer.test.js` [P20 F3], `test/edge-functions.test.js` P20 F3, the smoke's follower session at 390 px.
- **A follower's notification settings (Prompt 20 R2, Faraz 9/25):** Settings > Notification settings gives a follower (a viewer / coordinator with follows and no roster link) the same three switches a surgeon has - schedule e-mails (publish, open shifts, shifts taken), trade e-mails, the day-before reminder - and the reminder hour (Central; default 5:00 PM), under a line naming whom he follows (`notif-follower-prefs`, its `data-state` the read state). His row is keyed by `profile_id` = his own `user_profiles.id` (= `auth.uid()`, what `prefs_own` checks): `config.js` `notifPrefsDb.loadFollower(id)` reads `notification_preferences?select=*&profile_id=eq.<id>` with his JWT and `saveFollowerPref` (the same 500 ms debounce as a surgeon's) sends `notifPrefsDb.save({ profileId })` = ONE `POST ...?on_conflict=profile_id` whose body names `profile_id` and carries no `person_id` key (the row's `person_id` stays null - `notification_preferences_one_owner`); a surgeon's save is `notifPrefsDb.save({ personId })` = `?on_conflict=person_id`, never naming `profile_id` (the row is `helpers.notifPrefSaveRequest`'s for both). The switches are enabled - and a save can be sent - only after his row was read (`ok`; no row = every switch on). Before revision o the column is missing and the read answers PostgREST's HTTP 400 `42703` ("column notification_preferences.profile_id does not exist", observed live 9/25): the card says "Follower settings are available after the next update" (`notif-follower-unavailable`) with every control disabled and writes nothing; any other failed read says "Couldn't load your saved notification settings" (`notif-follower-load-failed`), also disabled - never a silent empty state. No audit entry for either follower role (`audit_insert` refuses a viewer; a coordinator, whom it would accept, is not audited either - one follower path, a named deviation from the surgeons' `prefs.save` entry). The roster prefs load skips a row without `person_id` (his own row, which `prefs_own` also returns). The e-mails' follower footers now say to use Notification settings under Settings in the app. Proof: `test/data-layer.test.js` "P20 R2" (the save / read behaviour through `notifPrefsDb`, the surgeon pin, the card pins), `test/edge-functions.test.js` (the two footers), the smoke's follower session at 390 px in both themes (the three switches read from his served row, one toggle = one POST `?on_conflict=profile_id` with his `profile_id`; the column-missing card disabled, no write).
- **Six regions in theme tokens + the contrast gate (Prompt 16 B2, 9/24):** the notification-settings labels, the publish diff's lines and notice, the snapshot list, every `SuCheck` label (each Setup checkbox), the open-shifts board and the claim sheet / open-shifts e-mail dialog were written in light-only literals (`#3a4a58`, `#7a8a98`, `#5a6a78`, `#8a94a0`, `#c04040` OPEN, `#1a8040`) that the dark `<style>` sheet never repaints — `#3a4a58` read **1.59:1** on the dark card, `#7a8a98` only 3.55:1 even on white (the 9/23 review, section 3). They now read `T.text` / `T.muted` / `T.open` / `T.border` and a new token pair **`THEME.*.success`** (`#1A8040` light 4.99:1 on the card, `#40C060` dark 6.17:1 — the green the sheet already gave `span`s), the snapshot-load error box is `css.errBox`, and `SuCheck` (module scope, no `dk`) takes `css.suCheck` from `app-styles.js` — the light set's text token, as every `css.*` style is — which the sheet's `label[style*="color: rgb(31, 42, 58)"]` rule repaints (the [TH] pin that keeps `THEME.light.` out of the JSX still holds); the publish dialog's duplicated notice paragraph (a second copy left under the first by the 9/23 theme commit) is gone. `test/ui/theme-regions.js` (CommonJS, shared) names the six regions as unique source anchors with each region's surface per theme, scans a region for every inline `color:` hex literal (plain or `dk ? … : …`, with the element name, the style's own background literal and its font size / weight) and models what the dark sheet does to a light literal per element. **`test/ui/contrast.mjs` is now in package.json's test chain and a build.yml step ("Theme contrast gate", after the data-layer step; both files were in the paths filter until 10/2, when Do first 10 made the filter the runtime inputs only - test.yml runs the gate on every push and build.yml's step still runs it before the bump)**: besides the token table it prints the region table — every literal still written in a region, measured on the region's surface in both themes, 4.5:1 for text and 3:1 for large text (24 px, or 18.66 px at 700+) — and exits 1 on any failing row; on the pre-B2 tree it reported 23 failing rows, worst `notif-settings dark line 6141 <label> #3a4a58 paints #3a4a58 on #1A2A3E = 1.59:1`. Proof: `test/data-layer.test.js` [B2] (no old-set literal and no hex text colour at all in the six regions, the tokens where the literals were, the single notice paragraph, the sheet's label rule, the `success` tokens and `css.suCheck`, the chain / step wiring (the filter part since 10/2: test.yml runs `npm test` with no paths filter and build.yml's filter watches no test file), and the region table run in a child process against a tree that puts `#3a4a58` back on the SuCheck label — exactly one failing row, `sucheck dark label 1.59:1` — and against this tree, zero rows) and the smoke's (b2) block (the region table, then computed-colour measurements in both themes at 390 px of the notification-settings labels, the snapshot rows or empty line, the Generate card's `SuCheck` labels and every text element of the open-shifts board against the first painted background above it; `b2-settings-<theme>-390.png`, `b2-openshifts-<theme>-390.png`, both full-page so the PNG shows the cards that were measured). Review fix (9/24): the empty open-shifts row's green sits on an inner `<span>`, not the `<td>` - the dark sheet's `td { color: #C9D6E8 !important }` beats an inline td colour, so a td-level `T.success` painted only in light mode; on the span the token paints `#40C060` in dark as well (pinned in [B2], with the full-page screenshots).
- **The painters and My APP days in dark mode (fix/painter-dark-mode, 10/3; spec `silvis-gate/run-2026-10-01/ux/painter-dark-spec.md` A-H from the Prompt 28 / 29 phone checks):** the dark `<style>` sheet's active-navy rule `button[style*="background: rgb(19, 41, 75)"]` (meant for the LIGHT set's navy `css.mini(true)` / filter buttons, which it lifts to `#2E5090`) also caught every dark-aware button drawn on `T.surface` - `#13294B` in dark too - so free painter rows and free My APP days tiles read bright "selected" while drafted / weekend / taken ones stayed dark, and its forced border-color erased the "+ You" / removal / today outlines. Such a button now carries **`data-surface`** and the rule reads `:where(:not([data-surface]))` (zero specificity - every other button meets it exactly as before; the smoke checks a `css.mini(true)` and a `css.btn(true)` still get `#2E5090` in dark). The mechanism is opt-out: a new dark-aware button on `T.surface` needs `data-surface` itself - the [PD] sweep catches an inline `background:` written with `T.surface` / `panelBg` / `rowBg` / `lk.bg` / `dkHdr` / `#13294B`, not other variable names or a `style={x}` object, and leaves `T.navy` out on purpose (a button on `T.navy` is an active-navy button and keeps the lift). The sweep found four: the offer painter's and the vacation painter's day rows, My APP days' tiles and its month arrow (disabled = no fill, like light; pinned in [PD] by a scan of every `<button>`). The brushes get a dark outline per brush (`OFFER_BRUSH.*.dkBorder`, each >= 3:1 on the dark panel: 4.72 / 6.57 / 5.91 / 4.77 / 4.09; light unchanged) and the armed primary a `dkGradient` the navy-gradient rule cannot reach. Both painter sheets are theme regions (`offer-painter`, `vacation-painter` in `test/ui/theme-regions.js`): their `#a05010` / `#c04040` / `#1a8040` literals became `T.paintText` (new: light `#A05010` - the literal, 4.82:1 even on the range-start row where `T.accentText` reads 4.33 - dark `#FF8A4C`), `T.open`, `T.success` and `css.errBox`; the row tints are `app-styles.js PAINT_ROWS` and `contrast.mjs` measures `T.paintText` / `T.text` / `T.muted` on each, the brush outlines and the pills. Not measured yet - a known gap from before the branch: the armed brush labels (13 px / 800, held to the 3:1 label class). (The other gap, `T.open` ("OPEN") on the dark drafted / range-start rows at 4.12 / 3.62:1, closed on 10/4. The offer painter's "OPEN" now reads its own token `T.paintOpen`: light = `T.open` `#B91C1C`, unchanged; dark `#FF8A8A`, the header's error red. It reads 6.40 / 7.05 / 5.11 / 5.83 / 7.56:1 unrounded on the free / weekend / range-start / drafted rows and the blocked row's tint. `contrast.mjs` measures all five rows in both themes, and [PD OPEN] pins the wiring. It also pins that the old red fails exactly those two rows.) Review (10/3): every pass / fail in `contrast.mjs` compares the unrounded ratio (`contrastRatioExact`; the printed ratio stays rounded), which failed the light range-start tint `#DCECF8` (`T.muted` 4.495:1, printed 4.50) - it is `#DEEDF8` now (4.54). The error boxes' `css.errBox` shows mainly in dark (the painters' dark-red box became the app's pink one, `#fdeaea` / `#8a3030`); light changes: "range starts here", the error boxes and both "cancel start" buttons (`#c04040` / `#c05050` -> `T.open` `#B91C1C`) - in dark the sheet's generic button colour still paints "cancel start" `#C9D6E8`, only its border is `T.open`. The Primary pill span carries `data-pill` (the navy-text span rule had repainted it `#C9D6E8` on its own light tint, 1.26:1). The No primary legend now ends "A 'No primary (set by the scheduler)' range only the scheduler can change." (a single day the scheduler entered stays the person's own). **Behaviour (spec F):** My APP days' unsaved taps are never dropped silently - the painter's model, confirm before the draft goes: the card reports its count (`onDirty`), `setView` (every way off Mine), Sign in again and both update banners' reload buttons ask `helpers.appDaysLeaveWords` ("Discard N unsaved APP day changes and leave Mine?"; Cancel stays), and the page's `beforeunload` asks while taps are unsaved (a desktop browser, or an Android browser on a reload; iOS never fires it and closing an app from a phone's switcher skips it - so the banner's reload asks itself (`reloadForUpdate`, "... and reload?") and, after an OK, switches the card's question off through `APP_DAYS_UNLOAD` so a desktop asks once); the guard reads the current view through `viewRef` (a `setView` held by a long-lived listener still asks) and `setView` returns false when it stayed, so a caller stops (the Alerts row keeps its panel and the unread marks, `goToDay` opens nothing, the trade / give / open-shifts jumps fill nothing); a Save the server refuses after the APP left Mine mid-save is toasted ("My APP days: ...", the card that shows it is gone). **Merged with Prompt 30 (10/3):** a notification tap goes through the same guard - the service worker's `onMsg` (created once per account, so it holds an old render's `setView`) returns with no `setPushDay` when `setView(r.tab)` answers false, the deep link stops the same way, and the queued day's `goToDay` asks before it moves anything; with the day editor's guard (`pushTapKeepsDraft`) each asks at most once per tap and a Cancel on either keeps both drafts (the day draft goes only after the view moved - `pushTapDropDraft`); `test/data-layer.test.js` [PD] "PD F x P30" runs the lifted code with 17 mutants (8 here; 9 more since 11/1 - the phone polish's open sheets, scroll and ref) and the smoke's "F x P30" taps an open window. A drafted tile shows the unsaved mark "*" (`T.paintText`) with a key line (spec G). On a phone the grid's APP name gives way to `helpers.appGridLabels` (at most four letters, distinct: "Appl" / "Bram", "P.App" / "J.App" for two APPs starting alike, numbered with one count per stem when still alike - "App1".."App4" for two such pairs), the way a surgeon's pill gives way to his code (spec H); the phone APP line fits the 66 px cell (no top margin, a 9.5 px line), so a week with an APP day is as tall as one without - since Prompt 29 it was 70 px against 66 (the smoke now compares whole weeks; a per-cell check met the APP cells' own week-mates and could not fail - and, since the re-check, on a month the APP pages see with no vacation dot: their time_off answer leaves out the rows overlapping it, so a live vacation on a test APP day never fails it, and a dot that still shows fails the check rather than skip it). Still taller: a day with both an APP line and vacation dots, and today's cell (2 px ring) with an APP line (+0.8 px) - both from before. Best effort below 390 px: at 320 px a label ellipsizes ("P.A...", still distinct by its initial). My APP days' own tiles still show another APP's short name (ellipsized at 390 px) - a follow-up.
- **Own profile on the poll (Prompt 16 B4, 9/24):** the app read `user_profiles` once, in `adoptSignedInUser`, so a surgeon whose account the admin linked (or promoted) in Setup -> Users while their tab or installed PWA was open stayed "not linked" - no Mine, no painter, no role gates - until a reload (the 9/23 review, section 3). Now the 60-second poll's `refreshAll` re-reads the account's own row (`refreshOwnProfile(fr)`, inside the settled batch, so it runs AFTER A3's `ensureFresh` and the read carries a live token; the realtime `SUBSCRIBED` handler goes through the same `refreshAll`, so there is one read site) and `helpers.profilePollMerge(prev, row)` decides what the answer means: only `person_id` / `role` / `display_name` count (null, "" and undefined are one value), an unchanged row answers the same object with `changed: false` and never reaches `setUserProfile` (no re-render), a moved field answers the fresh row once (the roster link appearing shows one toast, "Your account is now linked to <name> - Mine, your alerts and your offers follow it."; a role or name move re-renders silently), a failed mount read (`_loadFailed`) is replaced by the first successful poll read and `profileLoadFailed` clears even when the row still reads viewer / unlinked - and when that recovered read comes back linked the link is applied silently (no toast: the link may predate the session; review 9/24). What it never does: a failed read (non-2xx) keeps the current profile with a console warning (never a demotion - failure != empty), an empty read keeps it too (the own row is always readable under RLS, so `[]` is a surprise, not an unlink), nothing is read on a dead session (`fr.expired` or `auth.sessionExpired` - the banner owns that state) or before the mount profile exists, and an answer that lands after a sign-out or an account switch is dropped (`authUserRef` / `userProfileRef` mirror the two states because the poll effect closes over `reloadTrigger` only). The Users card's own-row PATCH still updates the admin's profile directly, as before. Proof: `test/data-layer.test.js` [B4] (the helper over every shape, then `fetchProfile` + `refreshOwnProfile` lifted verbatim and ticked against a stub fetch: a link flips the profile once and the next ticks make the GET but never call `setUserProfile`; role / name moves; HTTP 500 and `[]` keep the profile; expired session reads nothing; the `_loadFailed` recovery; sign-out and account switch mid-read; the source pins). The smoke's mocked `user_profiles` GET always answers `FAKE_PROFILE`, so the extra read at subscribe time is a no-op there until the Users-card step (which PATCHes the admin's own `display_name` to "Khan (harness)" in state while the GET keeps answering "Khan" - a tick after that step would silently revert the name in the harness only; against the real DB the read returns the patched row); no smoke assertion depends on it and the 60-second tick itself is not exercised in the smoke. Making the mock echo the last PATCH would let a future step exercise the poll.
- **Nine client items from the 9/23 review (Prompt 16 B9, 9/24):** (a) **Generate runs off the main thread.** `runGenerate` posts the same inputs the page would build a ctx from (`ctxInputs` + the live schedule + the range; rows and Sets, which structured clone carries) to a classic Web Worker built from a Blob of `helpers.genWorkerSource(urls)` — the worker `importScripts` the page's own `helpers.js` / `rules.js` / `generator.js` (`GEN_WORKER_MODULES`) at the page's `?v=APP_VERSION` URLs (`genWorkerUrls`), so it runs the bytes the page loaded and no second script file is built, versioned or deployed; `buildContext` + `generate` run inside it and it answers `{ id, ok, schedule, diagnostics, warnings }` or `{ ok: false, error }`, never a throw. One worker per run, terminated when it answers or after the time budget plus 20 s. Any failure (no `Worker` / Blob-URL support, `importScripts`, a clone error, a worker error event, a hung run) rejects and the run falls back to the inline path — and `genWorkerBroken` keeps that device inline for the session. The page CSP (B8) carries a worker-src blob: allowance for it since 2026-09-24 - without that directive every device silently ran Generate inline (seen on the landing branch smoke: "Generate worker failed" + a CSP violation).js` fetched a second time by its `importScripts`, the busy line naming the worker, no `Generate worker failed` warning anywhere in the run) is the gate that would catch it. The busy line under Run now says what is true for the mode that will run (`busyMode`): "in a background worker - the page stays usable while it runs" or "on this page - it may pause for a few seconds until the run finishes"; the old "stays responsive between candidates" is gone. (b) **Day editor:** one `requestClose` — the backdrop tap, the x, Cancel and Escape all go through it, and a dirty draft is dropped only after `confirm("Discard your unsaved changes to this day?")`; the dialog traps Tab / Shift+Tab over every focusable (`helpers.focusTrapNext`, `dialogKeyDown`), takes focus when it opens (`tabIndex -1`, unless the open-shifts board asked for the external-cover input) and returns it to the opener on close. (c) **Banners under the dialogs:** the three fixed bottom banners are `zIndex: 9200` — below the painter sheets (9300), the day editor and the claim sheet (9500); the toast stays at 9999 — so a banner never covers a sticky Save row or the claim buttons on a phone. The session-expired banner is deliberately among them: its Sign in (`openSignInAgain`) sets `authUser` null, which unmounts an open day editor and would drop a dirty draft past the discard confirm — so while a dialog is open a save fails loudly (A3) and Sign in is one tap away the moment the dialog closes. (d) `sendBrowserNotif` answers `true` only when `new Notification()` did not throw (iOS Safari's page context throws even when permission reads granted) and the test button's line comes from `helpers.notifTestMessage(shown, permission)` — "Browser notification sent." only then, otherwise the reason (blocked / not allowed yet / the browser could not show one - install to the Home Screen). (e) **Saved toasts after the write:** `saveGroupRules` / `saveHolidays` register a waiter (`awaitBlobWrite(label)`) instead of toasting at once, and the autosave's blob leg settles the waiters on every exit through `helpers.setupSaveToasts` — "Group rules saved." / "Holiday units saved." once `saveBlobNow` returned a row (skipped and landed-earlier count as saved), "… NOT saved - <why>" on the hydration return, the load-failed and role gates, the wiped and not-loaded guards, a CAS-miss reload and the catch (no permission / session expired / connection). A run settles only the waiters that existed when its timer fired (`takeBlobWaiters` before `saveBlobNow`), so a save clicked while an earlier PATCH is still in flight waits for its own write; one run's labels go out as one line ("Group rules and Holiday units saved.") because the toast is single-slot, and in the catch that line is toasted last so it is the one that stays. (f) `deleteOfficeContact` sends `Prefer: return=representation` and treats a 2xx with zero rows (an RLS-filtered DELETE) as not deleted: the contact stays, an error toast says so, no audit row. (g) `PatternListEditor` keys each row and its typed text by a stable id (`helpers.suPatternRowIds`; Remove splices the id list, Add lets the reconcile mint one) — a Remove no longer shifts the rows below it onto reused DOM. (h) **schedule_days tripwire:** `helpers.daysReadTripped(count, lastCount)` — zero rows after a read of N > 0 is a failed read (200 + [] is what RLS or a dead token answers), so `mergeLoadedDays` keeps the map and the persisted base, logs a console warning on every such read and toasts once until a read with rows arrives (`lastDaysCountRef` / `daysTripwireWarnedRef`; `adoptLoadedDays` records the baseline, the poll's `refreshDays` clears `loadFailedRef` only for an adopted read, the CAS conflict reload keeps the local map too, and the factory reset zeroes the count after its own DELETE so the empty table it made is not a false alarm). A table emptied by another device's factory reset reads the same as a failed read here, so both toasts name both causes and say reload to confirm (a reload adopts the empty table as the new baseline); a Clear range never removes rows — the days leg writes them empty — so it cannot trip the device that ran it. (i) **One today:** every DATE default reads `todayCentral()` — the vacation and clear-range defaults and the vacation form reset, the pasted-list year, the month painter's first month and the East refresh window (the calendar, the board and the claim path already did). Proof: `test/data-layer.test.js` [B9] (the worker script run in a worker-shaped `vm` sandbox — `self`, `importScripts`, `postMessage`, no `window` / `document` — over the seed, a bad message, the pins; `focusTrapNext`; `sendBrowserNotif` lifted and run against a throwing constructor; `notifTestMessage`; `setupSaveToasts` and the blob-leg pins; `deleteOfficeContact` lifted and run against a zero-row 200; `suPatternRowIds`; `daysReadTripped` and `mergeLoadedDays` lifted and fed an empty read after three rows; the `new Date()` sweep) and the smoke: `b9EditorGuard` at 390 px in both themes (focus in the dialog, Tab wrap, a dirty draft kept through a declined backdrop tap and a declined Escape, closed on the accepted one, the cell unchanged), and on the refresh-banner page the day editor's Save centre hitting Save with the banner under it (`elementFromPoint`, z 9200 < 9500) followed by one schedule_days poll answered `200 + []` that keeps every assigned October cell with the toast and one console warning. The harness serves every file from a cache read once at start-up (`servedCache`), so a `git checkout -- index.html` under a running smoke cannot swap the page it serves — run smokes from one tree at a time all the same.
- **Totals:** per surgeon by month, year-to-date and rolling 12 months: primary shifts, backup shifts, weekend days, major/minor holidays, max consecutive (primary-only and any-role, real days), each vs target/cap — the cap is primary-only and the deviation is primary minus target (J/K); an "Outside surgeons" section lists their day counts (M); fairness view (deviation from target). One 24-h day = one shift~~, nothing weighted~~. ⟶ **10/11 (Prompt 32): a Weighted column** — primary days × 1 + backup days × 0.5, Silvis days only (`helpers.ttWeightedLoad` over `rules.shiftWeightsOf`, the one reader of `groupRules.shiftAccounting.weights`; '-' without the rules engine) — beside the raw Primary / Backup / Total for the period on screen (a month, the year to date, the rolling 12 months), appended to the CSV as its last column; the fairness view reads the weighted load against the weighted share (primary target × 1 + backup target × 0.5, `ttWeightedShare`); a non-integer deviation prints one decimal (`ttDeviation`; integers unchanged); each month over the holder's soft limit is flagged on the cap cell and the fairness row ("over 7", or "over 7: Oct, Nov" over a longer period — `rules.overSoftLimitMonths`, each month's own count, never cap × months; a hard cap keeps its red cap cell). Totals → Pay is unchanged. ~~**No stipend, pay or $ figures anywhere** (Faraz 9/21).~~ ⟶ 9/27: the counts stay unweighted; primary call pay is its own "Pay" mode (the scheduler; the office coordinator read-only, with its CSV; a surgeon switched off the call stipend is left out).
- **Time off & trades:** a surgeon enters a vacation range for themselves — no approval; the entry is refused if any day in the range has them published as primary or backup (the conflicting dates are listed with a "propose a trade" shortcut), otherwise it is saved, logged to `audit_log`, and those days are blocked from call. Scheduler can enter for anyone and override. (⟶ 11/17, Prompt 35: the APP vacations sit beside the surgeons' - Time off's "APP vacations" card, read by every signed-in role (a surgeon, a viewer or a follower once there is one), the scheduler and the office adding one for any APP and changing or removing one (the office only before it starts); an APP enters its own in Mine > My vacations; never `time_off` and never the vacation guard - §27.) Trades by day+role with eligibility checked for the recipient; an accepted trade is applied to the schedule with an audit entry and notifications (scheduler can revert). **Give away (Prompt 19 S2):** the Propose a shift trade card opens with a two-way switch above the form - "Trade (day for day)" / "Give away (nothing in return)" (`data-testid="trade-kind-trade"` / `"trade-kind-give"`, `aria-pressed`, state `tradeKind`; every "Propose a trade" entry point resets it to trade). In give mode any chosen return day is cleared and every return control (`trade-theirs-pick`, `trade-return-day`, `trade-return-role`, `trade-return-unit`, `trade-return-reason`) is gone; the receiver select reads "Give to"; the Suggested chips take the one-way ranking; the button reads "Offer this day to <Name>" or "Offer the <unit> to <Name>" - a weekend or holiday day goes as the whole unit unless the scheduler splits it, exactly as a trade. `submitTradeRequest` runs the trade's holder, unit-split and receiver-eligibility checks (`tradeEligibility` / `tradeEligibilityOver`), then skips the return leg and the scheduler's one-way confirm; the rows come from the pure `helpers.tradeProposalRows` (a give: `kind: 'give'`, `return_day` / `return_role` null on every row; a member's whole-unit trade for one return day sends its tail rows as `'give'` too - `trade_insert_guard` refuses a member `'trade'` without a return leg; a trade row with its return leg and every scheduler trade row send no `kind`). The `trade.propose` audit row carries `kind`; the in-app `trade_proposed` notification is titled "Day offered - nothing in return" with `data.kind` and the receiver-addressed line `helpers.tradeGiveMsg` ("Acton offers you Sat 10/10 primary - nothing in return (a give to Burchett)"); the `trade_proposed` e-mail goes to both parties, so its words are the neutral `helpers.tradeGiveEmail` ("Day offered: Sat 10/10 primary (Acton to Burchett)"). The scheduler keeps his one-way trade. Rollout: the client push follows the `2026-09-24-give-kind.sql` apply (PostgREST refuses the unknown `kind` column before it). **Accept / decline a give (Prompt 19 S3):** a proposal is a give only when every row of it is (`helpers.tradeIsGive`: kind `'give'` and no return leg), decided on the WHOLE proposal in every status (`helpers.tradeProposalIsGive` / `tradeProposalOf`: the same unit stamp, parties and role, live or closed like the row, submitted within 10 minutes of it - the app's `tradeIsGiveProposal`), so a member's unit trade whose tail rows went as `'give'` stays a trade even when its rows drift apart in status (a refused tail apply, a part-way PATCH). The Trades row (`data-kind="give"`, `data-testid="trade-give-line"`) and the Alerts row for a pending give addressed to this account (`notifGiveTrade`: the receiver only - the scheduler answers from the Trades row; `notif-give-line`, `notif-give-accept`, `notif-give-decline`, the click does not reach the row's Tap to view) read `helpers.tradeGiveLine` - "Acton offers you Sat 10/10 primary (weekend unit, 10/10-10/11) - nothing in return" (em / en dash in the app) for the receiver, both names for the giver and the scheduler. Accept re-checks the receiver's eligibility (the trade path, `tradeEligibility` / `tradeEligibilityOver`; a give has no return leg to check), PATCHes every row accepted, writes `trade.accept` with `kind: 'give'` and a "Give accepted" row naming both parties (`helpers.giveAcceptedNotes`), applies each row through `apply_trade` one-way (`{ p_trade_id }` only), then `notifyGiveApplied`: one "Give applied" row ("Give applied: Acton -> Burchett, 10/10-10/11 primary", arrow in the app) and ONE `trade_applied` e-mail to `[from, to, ...schedulerIds]` (`schedulerIdsLoud({ quiet: true })`; a failed lookup mails the two parties and the final toast says the scheduler was not e-mailed) - `helpers.giveAppliedNotes` / `tradeAppliedTargets`. This needs `send-notification` v7 (prepared, NOT deployed - `edge-functions/README.md` section 3: `trade_applied` may add scheduler-linked ids beside the two parties, nobody else, and a surgeon sender must be one of the parties; the scheduler list is consulted only when the targets name someone beyond the parties; the other `trade_*` stay exactly the two parties); deploy v7 BEFORE the client push, or the v6 gate refuses that mail whole. Decline ("Give declined", the `trade_declined` e-mail to the two parties) and the proposer's Withdraw ("Give withdrawn", in-app only) are the trade paths worded as a give, `kind` on their audit rows; a Retry apply on an accepted give row reports it as a give; the scheduler reverts an applied give in the day editor (the link's title says one-way: put the giver back on the day, nothing else moves). A trade's `trade.accept` / `trade.decline` / `trade.cancel` audit rows now carry `kind: 'trade'`. Proof: `test/data-layer.test.js` (the helpers, and acceptTrade / declineTrade / cancelTrade / retryApplyTrade lifted verbatim and run against stubs - the PATCH / rpc order and bodies, the feed rows, the mail targets), `test/edge-functions.test.js` (the v7 gate) and the smoke's A3r step (a receiver session accepts from Alerts at 390 px). **Give wording everywhere (Prompt 19 S4):** the Trades cards are titled by `helpers.tradeListTitle` ("Pending trades (2)" with no give - the old title -, "Pending gives (1)" with no trade, "Pending trades (2) and gives (1)"; rows, not proposals, with the app's whole-proposal predicate; `data-testid="trades-pending-title"` / `"trades-completed-title"`), the empty lines read "No pending trades or gives." (`tradeListEmpty`), a give row's status chip reads "give - pending" (`tradeRowStatus`, `data-testid="trade-status"`) and its meta line "offered by <giver>" (`trade-meta`). Every give e-mail carries `data.kind: 'give'` (the proposed, the declined and the applied give; a trade's mail carries no kind) and `send-notification` heads it "Day Offered" / "Give Declined" / "Give Applied" ("Give Accepted" for `trade_accepted`) through the same `trade_*` category - `frameTitle`, part of the pending v7. The Activity log reads each row through `helpers.auditEntryText`: `apply_trade` writes `trade.apply` with no kind ("Trade applied: ... (from Acton, one-way)"), so the app knows a give's trade ids from the loaded trade rows and from the give's own audit rows (`kind: 'give'`, `trade_id` / `trade_ids` - `helpers.auditGiveTradeIds`) and shows "Give applied: Burchett takes Primary Sat Oct 10 (from Acton, nothing in return)" with the action "trade.apply (give)"; a give's `trade.propose` row, logged with the receiver-addressed line ("Acton offers you ... (a give to Burchett)"), reads neutral in the log ("Give offered: Acton -> Burchett, Sat 10/10 primary - nothing in return"); every `trade.*` row of a give reads "<action> (give)". The error toasts on the give path (submit, accept, "accepted but NOT applied", Retry apply, decline, withdraw) name a give, not a trade. The publish diff: `schedule_days` knows only `source: 'trade'`, so `helpers.labelGiveChanges` takes, for a primary / backup change on a day whose source is `trade`, the LATEST applied `shift_trade_requests` leg landing on that slot (day / role -> the receiver, or a return leg -> the proposer); when that leg put the new holder there and belongs to a give the change carries `via: 'give'` and `formatDayChange` reads "10/10 P Acton -> Burchett (give)" (the publish dialog, the group's `schedule_published` e-mail lines and the office payload's `text` / `change_lines`; office-notifications renders its own lines from day / role / from / to and is unchanged). A trade's change stays unlabelled, as before; so do a hand edit over the given slot (even when `keepPersonSource` keeps source `trade`), a give later traded away and back, and a give whose slot later moved by trade return legs (the latest leg decides). Nothing in the database changes.
- **Text only from jsonb (Prompt 38, Faraz 11/27: Settings crashed for the scheduler on every open):** `daily-reminder` v11's offers close wrote the 11/23 `period.close` audit row with its roll call as an OBJECT `detail.summary` (`{ painted, added_vacations, following_rules }`, roster ids); `auditEntryText` handed it on, the Activity log rendered it as a React child (minified error #31) and the app-wide error boundary replaced the whole app. Now `auditEntryText(en, giveIds, nameOf)` takes `detail.summary` only when it is a non-empty string; the object form of a `period.close` row reads "Offers for <label> closed by the morning run - painted: <names>; added vacations: <names>; following their rules: <names>" (`helpers.auditCloseLine` with the app's `nameOf`; "none" for an empty list); any other non-string summary reads as the action; a give line past 1,000 characters is shown as it is (the re-wording pattern backtracks). Every jsonb field (`detail.*`, `data.*`) and the text columns `title` / `message` that a view prints go through `helpers.displayText` - a string, a finite number as text, else the fallback - and ids (`auditGiveTradeIds`, a give's `trade_id`) and the East refresh's error the same way: never `String()` of a jsonb value, which throws for an object carrying its own `toString` key. The Alerts tab lookup reads the map's own keys only. Each Activity log row and each Alerts row sits under its own `CardGuard` (an error boundary) with the row's own computation (`auditEntryText`, `notifGiveTrade`, `tradeGiveLine`, ...) one fiber down in `GuardedRow` (`render()` called in its own render), and every `Collapsible` body sits one element under a guard too: an object child, or a helper throwing on an odd row, shows one line in that row or card. Both guards show their line for any thrown value (`failed`, not `error`, decides - a `throw undefined` too), and so does the app-wide `ErrorBoundary`. What still runs in CallSchedule's own render reaches the app-wide boundary - the memos over all rows (`auditGiveTradeIds`, `notifVisibleTo`), a `Collapsible`'s children built by its parent, the row keys - so those must stay total. `logAudit` writes its summary last, as text; sign-out and the in-place account switch empty the Activity log and East refresh rows. The 11/23 row stays as it is (the audit log is history). The server half: `daily-reminder` v12 writes the close's summary as text (`offersClosedLine`: the close e-mail's words in one line) and the lists under `rollcall_summary`, and reads its body failing closed (`reminderBody`: only an object with `mode` / `dryRun`; text that does not parse - a `curl.exe -d` body from Windows PowerShell 5.1 - is a 400, never the live hourly reminder v11 ran on it) - deployed 2026-11-28 15:41:28 UTC by Faraz (`deploy-close-summary.sh`; `edge-functions/README.md` §3, "2026-11-27 - the close summary as text"). The Activity log says "No activity recorded yet" only after a read that worked (`auditState`), and its reads skip a signed-out / session-expired page, wait for that account's own profile (the role gate is set one render after it), take their account from the render that started them and drop an answer or a failure for another account or from an older read (only the newest read lands and clears Loading). Proof: `test/data-layer.test.js` (the Prompt 38 checks - failing first on the old code; the Activity log's rows rendered on a stand-in React that refuses an object child as React does; the helpers total over jsonb; the pins), `test/edge-functions.test.js` (`offersClosedLine`; the real handler's offers close, dry and live, against the README's pg_net pattern; the fail-closed body) and the smoke (Settings as the scheduler with the 11/23 row served, as the office with its own object-summary row, and the guard step: on a page of its own, the real React's Activity log and Alerts row guards catching an object child and a throwing row computation - one line each, the app stays).
- **Vacation guard (Prompt 27, Faraz 9/30: "Need at least 2 surgeons around"):** still no approval - a vacation is refused when, on a day it takes the person off, fewer than `groupRules.vacations.minSurgeonsAround` (default 2 - `helpers.js` `VACATION_GUARD_DEFAULTS`; with six active surgeons at most four off) active roster surgeons would stay around; off = a `time_off` row or an East (Davenport) vacation not reviewed *home* (unreviewed counts as away). The pure `helpers.vacationGuard({ personId, start, end, timeOffRows, eastAway, roster, groupRules, excludeId, eastReviewsLoaded })` returns the per-day count, the over-limit days, who else is off (`alsoOff`) and the refusal (`message`, the database's `VACATION_TOO_FEW_AROUND` text from `vacationGuardMessage`) or the scheduler's question (`confirmText`); `vacationGuardLine` words the form's line. The app feeds it `timeOffRows`, `vacEastAway` (the unreviewed / away ranges of `eastVacPeople`) and `eastReviewsLoaded` (`eastVacReviewState === "ok"`). While the dates are typed the form shows `vac-also-off` (the others in roster order: "Also off: Burchett 3/18-3/20, Acton 3/15-3/21 - after yours, 3 of 6 are around 3/18-3/20"; the scheduler sees each range with the East gloss "(East, unreviewed)", item E3 - everyone else one merged list of days per person); an Edit row shows the same line and refusal box (`vac-edit-also-off`, `vac-edit-guard-refusal`). `vacGuardGate` runs in `toAdd` (after the on-call check, before the insert) and `toEdit` (the edited row excluded - only its new days count): a surgeon and the office coordinator are refused with the database's words (toast + the refusal box, which follows the data: it clears or rewords when a reload changes the answer), the scheduler gets a confirm and may proceed - his override goes into the audit row (`detail.vacation_guard_override` - the short days and the count, `helpers.vacationGuardOverride`) and the toast; the month painter (the scheduler's, in Setup) counts its whole draft cumulatively the same way. Review fixes 10/1: while the East review rows are not loaded, another surgeon's East range does not count toward a refusal (the scheduler's line marks it "(East - reviews not loaded)"); a range of over ten years (`VG_MAX_DAYS`) is refused as a typing slip for everyone, before any check. The Time off card says the minimum (`vac-guard-note`). Database: `time_off_vacation_guard` (applied 2026-10-01 16:53 UTC - section 4.3; it backs this check for a stale build or a direct REST call). Proof: `test/data-layer.test.js` [VG] (the helper's count, `vacGuardGate` and `vacRefusalShown` lifted and run, the source pins), `test/importer.test.js` (the seed block = the code default), the smoke's vacation-guard page (a surgeon with mocked rows: the line, the refusal, no write). ⟶ **Prompt 31 Part A (10/14, §25):** the client's `eastAway` stays `vacEastAway` - the JS picture with the review state (critic A5: the stateless derived rows carry none, and the scheduler's "(East, unreviewed)" gloss reads it) - while the signed-in display reads the database's derived rows; revision x (applied 2026-10-19 22:53 UTC) makes the trigger's East leg read `silvis_derived_vacations()` - the merged range, a *home* review only when exact - the client's own reading, so the two agree. The East person's own range is never refused: the scheduler is warned (§25.3). ⟶ **Gap 5 (12/7, Faraz):** a day counts only the active surgeons who take call that day - `helpers.vgOnCall(entry, rules, day)`: inside the roster entry's call dates (`activeFrom` / `activeTo`, compared as text) and, with a non-empty `availableWindows` list in his `surgeonRules`, inside a window (Faraz 23:14: Sarkar "Only on her window days"). `vacationGuard` takes `surgeonRules` (the page passes its state; the previews, the refusal reset and `eastVacationOwnWarnings` depend on it); each day carries its `total`; the person's own day outside his dates or windows is not checked; `alsoOff` lists a range only when it holds a day the other surgeon takes call. `vacationGuardMessage` closes the list with one total, as before, and lets different totals ride with their groups; `vacationGuardLine`, `vacationGuardOverride` and the day editor's East lines say the day's own total. The Time off card says "(counting only those who take call that day)". The database reads the same through revision an (`silvis_call_eligible`; applied 2026-12-08 11:52:54Z - `docs/SCHEMA-REVIEW.md`). Proof: `test/data-layer.test.js` "VG gap 5" (the scenarios and fifteen anchored mutants of `helpers.js`), `test/schema.test.js` "revision an".

## 9. Exports

- **.ics** — per surgeon (`silvis-call-<name>.ics`) and full group; since 2026-09-25 (Faraz: "the calendar looks busy, and 07:00 -> 07:00 shifts draw across two days") **all-day runs**: `helpers.js` `buildICSEvents` writes one all-day event per run of consecutive days (`DTSTART;VALUE=DATE` = the first day, `DTEND;VALUE=DATE` = the day after the last) — per surgeon the same role, titled `Silvis Primary` / `Silvis Backup` (a Fri–Sun block is one 3-day bar); the group file the same primary AND backup, titled `P Burchett · B Acton` — with the exact times in the description (`07:00 Fri → 07:00 Mon (Central)`, then the Primary / Backup holders, each with its days when it changes inside the run). The download writes exactly the VEVENTs of the `calendar-sync` feed's default format (`test/exports.test.js` evaluates the feed's `@icsCore` block and compares them; the live feed is v9 since 2026-12-05, so it matches on a run that holds a covered day too) and is **all-day only**: the old per-day 07:00 → 07:00 events exist only in the feed, behind `?timed=1`.
- **Shareable read-only HTML** — same mechanism as Davenport (self-contained page, Outfit font), month grid + week rows.
- **Printable month** — reuse `buildPrintableCalendarHTML` with the new cell content.
- **ER Call Panels export for the ER-panel author** — an HTML table in her exact layout (MON/SUN DATES | TRAUMA | TRAUMA BACKUP; one row per Mon–Sun week; entries `M/D Name`, consecutive same-surgeon days collapsed `M/D–M/D Name`; open days in red) with a **Copy for Word** button (writes `text/html` to the clipboard so it pastes as a table). Stretch: true `.docx` via the `docx` UMD build from cdnjs.
- Unassigned slots before today (Central) render blank in the grid, week rows and every export; OPEN is shown from today forward (Faraz 9/22, Q): one definition, `slotIsOpen(dateStr, holder, today)` / `buildWeekRows(..., { today })` in `helpers.js`, and one notion of today — `todayCentral()` — shared by the grid, the legend ("OPEN = nobody assigned (today onward)"), the calendar's default month, the exports and `generator.rangePresets`.
- **On call now follows the 07:00 handoff (review 9/27, Do first 3):** a call day is one 07:00 → 07:00 shift, so the Calendar's today banner (`data-testid="today-banner"`), **Share today** and the same banner on `?public=1` name the pair on call **now**: `helpers.js` `shiftDayCentral(now)` / `shiftClockCentral(now)` read the Central wall clock through `Intl.DateTimeFormat` (`timeZone: "America/Chicago"`, `hourCycle: "h23"` - never the device zone or hour12) and answer the previous calendar day before 07:00 (both DST days included: 01:30 CDT and 01:30 CST on 11/1, 01:59 CST → 03:00 CDT on 3/14, all before the handoff). `onCallNow(schedule, now)` gives the banner its view and `onCallNowMsg` the share text: the banner reads "On call now (until 07:00 <Dow>): P … B …" (its `data-shift-day` carries the shift day) and, from 00:00 to 06:59 only, a second line "From 07:00: <P> / <B>" (`today-banner-next`) with the calendar day's pair; Share today sends "Silvis call now (until 07:00 <Dow>): P <name> / B <name>" plus "; from 07:00: P … / B …" before the handoff - names only, never contact data. An unassigned slot of the current shift reads OPEN even when the shift began yesterday (the banner renders through `HolderTag` / `holderLabel`, never `slotIsOpen`, which answers false for a past day); before the first load the banner keeps its loading placeholder. `todayStr` stays `todayCentral()` - the calendar date - for everything else (the OPEN logic, the today ring, the coverage strip, Mine, the board, the notices). A 30-second shift-clock tick (plus `visibilitychange`, both removed on unmount) re-renders the banner across 00:00 and 07:00 even when the 60-second poll finds nothing new; because the tick keys on the calendar day too, the same re-render also rolls the calendar-day consumers (`todayStr`: the today ring, the OPEN logic, the coverage strip, Mine, the notices) over within 30 s of 00:00 instead of at the next poll - intended, and the only change to them. Pinned in `test/data-layer.test.js` [G] (the helper's cases in America/Chicago and under other device zones, the message, the banner / share / tick pins); the smoke compares the banner and the captured Share text with the page's own `shiftClockCentral(new Date())`, so it holds at any hour.
- **Group call (Faraz 9/29, Prompt 22 - docs/SILVIS-CALL-RULES.md §1 "Group call"):** weekdays from the 07:00 handoff until `groupRules.groupCall.ownPatientsUntil` (5 PM) each provider takes their own patients' calls; otherwise (weeknights, weekends and - `holidayUnitDaysAllDay` - every holiday-unit day, `holidayNameByDay`'s reading) the Trauma primary has group call. Data with code defaults: `helpers.js` `GROUP_CALL_DEFAULTS` / `groupCallRules(groupRules)` (each absent or junk key falls back on its own - the `OP_NOTICE_DEFAULTS` pattern; the seed carries the same block, a 2026-09-29 revision). `groupCallNow(schedule, now, { groupRules, holidays })` answers `{ mode: "own", day, until, untilLabel, entry, holder }` (that day's primary, who takes over at 5 PM) or `{ mode: "group", day, entry, holder }` (`onCallNow(...).current`), `null` when disabled - Central time whatever the device zone (`shiftCentralParts` gained the minute; `shiftClockCentral`'s output is unchanged). `groupCallRuleSentence(groupRules)` builds the sentence from the data ("Group call: weekdays until 5 PM, each provider takes their own patients' calls. Weeknights from 5 PM, weekends and holidays, the Trauma primary takes group call."). The banner's second part (`data-testid="group-call"`, `data-group-mode` / `data-group-day`, then `group-call-rule`) names the holder through `HolderTag` (loading / not loaded / OPEN / external as above); one instant (`clockNow`) feeds `onCall` and `groupCall`, and the shift-clock key also carries the group-call mode, so the 30-second tick re-renders at 5 PM too. `generateShareHTML` / `buildPrintableCalendarHTML` take `opts.groupRules` and put the sentence under their title (the printable: under every month page's title); disabled adds nothing (the styles `GROUP_CALL_SHARE_CSS` / `GROUP_CALL_PRINT_CSS` come with the sentence). Unchanged: Share today, the ER Call Panels, the .ics files and the feed. Pinned in `test/data-layer.test.js` [G3] (every boundary, both DST days, other device zones, missing / OPEN / external, "18:00", holidays off, disabled), `test/importer.test.js` (9/29 step), `test/exports.test.js` (the sentence, disabled = byte-equal); the smoke checks the banner as scheduler, surgeon, coordinator, viewer and `?public=1` against the page's own `groupCallNow(rows, new Date())`, the days-fail case (no name) and the printable / share sentence.

## 10. Notifications, office notifications, calendar sync, refresh, data management

All of these are **in scope and carried over from Davenport** (Faraz 9/21):

- **In-app notifications** (`notifications` + per-user `notification_preferences`) — same center, same categories minus vacation approvals: schedule published, manual edit affecting you, trade proposed/accepted/declined/applied, vacation logged, shift reminder.
  - **Browser pop-ups (review 9/27 Do first 6, 10/1).** While the app is open but not focused, a new Alerts row raises a browser `Notification` (`sendBrowserNotif`; the phone notification is the separate Web Push of §22). Which rows pop is decided by `helpers.notifPopupStep`, by **notification id**: the device keeps a set of seen ids for the signed-in account (`notifSeenRef`, `{ uid, ids }`, memory only). The set is seeded on that account's first *authenticated* read (`notifsRead` "ok" — not the skipped pass at the sign-in card, after which every row would look new) and pops nothing; after that every unseen row is marked seen and only the unseen rows of `myNotifications` (`notifVisibleTo`) pop — never the raw feed, so the office viewer gets no trade / vacation pop-ups its Alerts feed hides, and a row hidden now never pops later when a follow, a roster link or a promotion widens the feed. The step waits (nothing marked, nothing popped) while the profile is not this account's or `isScheduler` has not caught up with it; signed out it does nothing and keeps the set; a different account drops it and seeds at its own first read. `addNotification` marks this device's own inserted row seen before it enters the feed. The read and the insert keep the 50-row cap; by ids it no longer matters (the old check compared `notifications.length` and stopped for good once the feed reached 50 rows). No `created_at` watermark: the inserting device stamps it. Accepted edges (review 10/2): a row below the 50-row seed window that re-enters it after newer rows are deleted (only the scheduler can delete, in the SQL editor or a probe cleanup) pops once; and if this device's own insert comes back through Realtime before the POST answers (and the window lost focus meanwhile) it can pop once on the device that wrote it. Pins: `test/data-layer.test.js` [DF6] (the helper, the effect and `addNotification` lifted and run; an in-place account switch while the previous account's profile is still in state waits instead of popping by it); the E3 `newOnes.forEach` line stays pinned in `test/open-shifts.test.js`.
- **Email** via the `send-notification` edge function pattern (per-user email prefs); recipients come from `user_profiles.email` / `office_contacts`, read server-side with the service-role key — never from the blob.
- **Office notifications** — `office_contacts` (the office contact first) receive the schedule-change digest / publish notice through the `office-notifications` edge function pattern, retargeted to day + role.
  - **What the office was told (Astra's A23 + A19, the 12/15 review; Faraz's go 12/16 - `office-notifications` v10, `edge-functions/README.md` section 3, "2026-12-16 - what the office was told").** The digest baseline moves only for what the office was told: a publish moves it only when every active contact accepted the e-mail, and then only for the primary / backup items its e-mail showed that read exactly as the baseline and the current schedule do (`officeProjectPublish`, the `@officeProjection` block) - a vacation, another day, a covered day (the page sends a cover as prose), an external cover stays for the next digest, which reports it; a digest moves it only when every contact with an address accepted. Every such write is a compare-and-swap on the row's `updated_at` (a publish and a digest that cross never write over each other). A publish's `publication_ref` (the page's SHA-256 of the reviewed list and the last publication record) becomes each e-mail's provider `Idempotency-Key`, so Send again reaches only those who missed it. The answers say `complete`, `sent`, `replayed`, `failed` (a publish's counts a blank address too), `omitted` and `outstanding`; the page's own check (`sent` above 0, `failed` 0) keeps the publish record and the group notice until the office has it. The function is deployed - v10, 2026-12-16 18:29:50 UTC, by SIL through the Supabase connector on Faraz's go (its digest dry run `200`, nothing sent or written). The page followed the same day: `triggerPublishNotify` sends `publication_ref` as the body's last key (`publicationRefOf` - the hex SHA-256 of the last publication record, the label and the office list, so one review's Sends share it; null without Web Crypto, when the function sends as v9 did), and its toasts read v10's answer - an incomplete Send names the omitted contacts and, with the reference, says Send again reaches only those who did not get it; a complete one names the replays and says when the next digest repeats the changes (`snapshot_updated` false). Pinned by `test/publish.test.js` (the reference, the toasts, 9 mutants) and the smoke's publish step (64 hex, the last key). v9 refused the key (400): a rollback rolls the page back first.
- **Calendar sync** — the `calendar-sync` edge function serves a per-surgeon ICS feed URL (`?surgeon=<CODE>`), matched on `code`, reading `schedule_days`; `verify_jwt` must stay OFF (clients send no auth header) — verify with an unauthenticated GET → 200 + `BEGIN:VCALENDAR`. Subscription instructions in Settings.
  - **All-day runs (v5, 2026-09-25)** — the feed is all-day by default: one all-day event per run of consecutive days (per surgeon: the same role, `Silvis Primary` / `Silvis Backup`; the full-group feed: the same primary AND backup, `P Burchett · B Acton`, OPEN for an empty slot, `<name> (external cover)` for a cover; a day with neither assignment is no event), `DTSTART;VALUE=DATE` = the first day, `DTEND;VALUE=DATE` = the day after the last (exclusive), the times in the description (`07:00 Fri → 07:00 Mon (Central)`; a run of 7 days or more adds the dates, `07:00 Mon 1/4 → 07:00 Mon 1/11 (Central)`, since the weekdays alone would repeat). UIDs `silvis-<start>-<role>@silvis-call` / `silvis-<start>-group@silvis-call` are keyed on the run's start day: a run that grows or shrinks at its end updates in place; a new start day is a new UID (the old event disappears and the new one is added on the next refresh — accepted). The combined feed's Davenport days merge the same way (consecutive days with the same reason; a service week is one bar). Rows are read 14 days before the window, so a run straddling today−60 that started at most 14 days before it keeps its start day (a longer straddling run would still get a start, and a UID, that moves daily - not expected for a Silvis run). `?timed=1` keeps the old format byte-for-byte (one 07:00 → 07:00 event per day and role, `Silvis Primary Call[ - <Name>]`, UIDs `silvis-<day>-<role>@silvis-call`) for anyone who prefers it; the app's own .ics download is all-day only.
  - **Combined Silvis + Davenport feed (Item D, 2026-09-24)** — `?surgeon=<CODE>&east=1` is the same per-surgeon feed plus one all-day event per run of consecutive Davenport busy days with the same reason since v5, one per busy day under `?timed=1` ("Khan – Davenport night / service week / weekend / holiday / day call", the reasons `east-feed.js deriveKhanBusyDays` derives, mirrored in the function's `@eastCalendar` block and pinned by `test/edge-functions.test.js`) and one per East vacation range reviewed as away, read from this project's `east_feed` cache and `east_vacation_reviews` (service role) — no new table, no write. It works for any roster surgeon whose East feature reads busy days (the app's `eastVacationPerson` predicate; today Khan); `east=1` without such a surgeon answers exactly like today, and an unresolvable Davenport id answers 502 rather than a feed without the East events (a subscription replaces its event set on refresh). Settings shows the scheduler the combined link with Copy for office staff at either site; the weekly office digest carries a "Khan at Davenport this week" section (next 14 days, same words) and the link in its footer. Note: the combined feed is an unauthenticated URL; it makes the away / not-away decision of each East vacation range visible to anyone holding the link (dates and last name only, no reason) although `east_vacation_reviews` itself stays authenticated-read (4.3) - the plain per-surgeon feed exposes nothing new. Since Prompt 31 item 7 (§24.5) every Refresh from Davenport also re-upserts the cached weeks in [Monday(today - 74), Monday(today - 28)), so this feed follows a later Davenport edit to them, and the published weeks the refresh caches ahead of its 30-week main window (only while contiguous) reach this feed as well.
- **Shift reminders** — the `daily-reminder` edge function pattern (reminder hour per user, Central time).
  - **The clock changes (Astra's G3, the 12/15 review; Faraz's go 12/16 - `daily-reminder` v15, `edge-functions/README.md` section 3, "2026-12-16 - the clock changes").** The hourly job runs on UTC hours, so on the spring-forward day 2:00 Central never comes and on the fall-back day 1:00 comes twice. Each tick serves the Central hours of its own date from the hour after the previous tick's up to its own (`reminderDueHours`, the plain-JS `@reminderClock` block): normally its own hour alone; the spring-forward 3:00 tick also 2; the fall-back day's second 1:00 tick none. Every reminder hour of every Central date is served once, for the person, his followers and the phone push alike (the follower and push plans read each hour as the tick serves it, `reminderServedPrefs`; the `@followers` and `@reminderPush` blocks are unchanged). A clock-change tick's answer adds `served_hours`; every other tick is answered, mailed, pushed and logged byte for byte as in v14. A missed tick is not made up - there is no delivery record (Astra also proposed one with catch-up to the shift's start; that is its own decision). Pinned by `test/edge-functions.test.js` "G3" (the block over every tick of both 2027 clock changes and the days around them; the real handler across whole Central dates). The function is deployed - v15, 2026-12-16 19:51:06 UTC, by SIL through the Supabase connector on Faraz's go (its hourly dry run `200`, nothing sent).
- **East feed refresh (server, Prompt 31 Part A)** — the `east-feed-refresh` edge function on pg_cron `silvis-east-feed-daily` (10:30 UTC) keeps the East cache fresh without anyone opening the app; cron-only, it never mails (§25.5 - deployed 2026-10-20, v1).
  - **The watch (Astra's G4, the 12/15 review; Faraz's go 12/16, "Me, in-app alert" - `edge-functions/README.md` section 4, "G4 - the sixth job").** pg_cron `silvis-east-feed-watch` at 10:45 UTC - SQL alone, so it alerts even when the function cannot run - reads the newest `east.refresh` audit row of actor `cron` (the in-app Refresh's rows carry the scheduler's id) since 10:25 UTC today; none is `missed`, one that does not read `ok` true is `degraded` (its summary quoted, at most 300 characters). Either writes ONE Alerts row, type `east_refresh_alert`, `data` `{ slot, outcome }`, at most one a day (`not exists` on the slot). The page shows that type to the scheduler alone (`helpers.js` `NOTIF_SCHEDULER_TYPES` in `notifVisibleTo`: the office coordinator, who reads every other row, skips it), with the browser pop-up of any new Alerts row, and its tap opens Setup (East feed, Refresh from Davenport). Astra's hold of the whole write on any incomplete read is not taken: the refresh keeps the cached vacations and lists on an untrusted read and never deletes a cached week, and a hold on a gap would stop the cache's other weeks whenever Davenport skips one (A9 made a gap a note). Pinned by `test/edge-functions.test.js` "G4" (the job's statement and the page's filter). Live since 2026-12-16: the page as 2026.12.16i, then the job, created at about 20:15 UTC by SIL on Faraz's go (jobid 9, its command the README statement byte for byte).
- **Refresh** — `client_versions` min-version check with the reload banner, plus the `reloadTrigger` second-pass load (its reads run in parallel since review 9/27 Do first 4 - §4.8).
  - **The update reset touches only Silvis's own (cross-app fix, 2026-10-02).** `nukeAndReload` (the head script; every `APP_VERSION` change, and the Refresh buttons through `window.__silvisHardReset`) unregisters only service workers scoped inside the page's own folder (`new URL("./", location)`: `/Silvis-Call-Schedule/` live, the served folder on a local or preview host; a last path segment with no dot, other than `index`, is read as a folder missing its trailing slash, which can only narrow the base) and never one whose script (active / waiting / installing) is OneSignal's, and deletes only caches named `silvis-*` (none exist today); the `_v` reload and its plain-reload fallback are unchanged (review 10/2: a synchronous throw takes the fallback too, and a clear that never settles reloads with `_v` after 3 s). A page already open on 2026.10.02c or older still holds the old reset: its "Tap to reload" / "Reload now" banner or Settings > Refresh now runs it once more, so a device used for both apps should come onto the fixed build by closing and reopening Silvis, and re-enable Davenport push only after that. Why: `getRegistrations()` and `caches.keys()` cover the whole origin `fkhan628.github.io`, so the old reset removed Davenport's OneSignal worker (scope `/`) - and that browser's Davenport push subscription - on every Silvis update. `keepRegistration` also keeps Silvis's own push worker since Prompt 30 (`<folder>sw.js`, compared without its query / fragment; a `sw.js` in a subfolder scope still goes - §22). Pinned by data-layer section XR (the real head script against fake registrations and caches) and the smoke's cross-app reset step (real workers at the origin root, in the app folder and in a sibling folder).
  - **A crash's first line (2b, 12/6 - SEC 1548 / 2136, DAV 2134 / 2316; the database half is revision am, `docs/SCHEMA-REVIEW.md` "2026-12-06 - the crash line (revision am)").** A crash - the app-wide ErrorBoundary catching a render, or an uncaught error or rejection from the app's own scripts - sends ONE line to this account's own `client_versions` row, and Settings > Client versions shows it under that account (scheduler only): "Last crash - <time>: <line>", a text child (`displayText`), never HTML or a link, in inks of 6.63:1 (light) and 7.08:1 (dark). The line is `helpers.js` `crashLine` ("<name>: <message>", its first line; a JWT, the `token=` / `access_token=` / `refresh_token=` / `apikey=` / `key=` values, "Bearer ..." and a base64 / hex run of 24+ with a digit cut to "[…]" first, then e-mail addresses, phone numbers and digit runs; at most 200 characters) and "the app's own" is `crashFromApp` over the app's FOLDER, never the origin it shares with Davenport - both are Davenport's code (its PR 139) token for token, with this app's comments (data-layer [CL] CL0 parses both). The reporter (`silvisReportCrash`, module level above `CallSchedule`, so the boundary can still send after a render crash) PATCHes `client_versions?id=eq.<the stored session's sub>` with that session's token (`dbAuthHeaders`) and `{ last_error, last_error_at: null }` - the server's trigger stamps the time. The `?id=eq.` filter matters: the scheduler's write policy is ALL, so without it his crash would land on every row. Silent and best-effort: an HTTP error, a refusal (0 rows: RLS, or no heartbeat row yet) or a failed fetch is a console line, never a toast; at most once per page load per (account, line). Nothing is sent from `?public=1`, a framed page, with no stored session, or when the stored session is not this tab's account - the storage is shared, so another tab may have signed in or out: the tab's account is the stored session's sub when the page loaded (`SILVIS_CRASH.uid0`) until CallSchedule's account effect sets it (`SILVIS_CRASH.uid`; null once that account leaves the tab). A card's own crash (`CardGuard`) is not sent - it is caught and the app keeps running. Proof: data-layer [CL] (CL0-CL4 executed, CL5 26 mutants each turning a check red) and the smoke's "2b crash line" step (a viewer's page: the app's own error twice - one line - and a third-party one send exactly one PATCH with his token and the scrubbed body; `?public=1` none).
- **Data management** — Settings → JSON backup/restore, export, import, snapshots list + one-click restore, factory reset behind the wipe guards.
- **Keepalive flush (RF2, 9/23)** — while a `syncScheduleDays` run is enqueued or in flight (`daySyncBusyRef`), a `visibilitychange` flush skips its `schedule_days` leg (keeps the blob leg), re-arms the pending payload and enqueues the pending days BEHIND the in-flight run (the chain serializes them; nothing is left to the debounce timer), so a long Accept & Publish with the phone locked mid-way never gets the same days PATCHed twice at the same versions. `pagehide` / `beforeunload` keep the keepalive days leg (review fix: the chain dies with the page there; a CAS duplicate matches zero rows). A never-settling fetch keeps the count > 0 for the session by design.

Edge-function sources are **not in the Davenport repo**: Faraz will copy them from his OneDrive
`...\Genesis\Schedules\Call Schedule App\edge-functions\` folder into `...\Silvis Call Schedule\edge-functions\` for
Claude Code to retarget. Deploy convention is the same as Davenport (Supabase CLI, `--no-verify-jwt`, back up the
deployed source before overwriting, byte-diff after). OneSignal is not used: phone push is Silvis's own Web Push since Prompt 30 (§22).

## 11. Build & deploy (identical to Davenport — follow its CLAUDE.md rules)

- Edit only `index-source.html` and the plain-JS modules. `index.html` and `APP_VERSION` are CI-owned.
- Before every push: `npm test && node build.js` (every suite in package.json's test chain, the generator regression last, then the build); all gates green; `git restore index.html` before committing; `npm run smoke` for anything touching `index-source.html`.
- Repo secrets: none needed (Pages + `GITHUB_TOKEN`). The Supabase anon key is public by design; the service-role key is never committed.
- Pages URL once live: `https://fkhan628.github.io/Silvis-Call-Schedule/`.
- One push to `main` is a live deploy — branch + PR for anything touching destructive paths, sync/state, RLS, or many call sites.
- Supply chain (Prompt 16 B8, 2026-09-23): React 18.3.1, ReactDOM 18.3.1 and supabase-js 2.117.1 are served from `vendor/` (the npm registry's bytes; source URL, version and sha256 per file in `vendor/README.md`, the same hashes pinned in `test/ci.test.js` section 8) through the `?v=APP_VERSION` loader — no script comes from a CDN, and Babel is never loaded at runtime (`build.js` transpiles). To bump one: replace the file, re-hash it, update the README row and the test table together, `npm test && node build.js && npm run smoke` (the smoke fails on any unpkg / jsdelivr request), push — `vendor/**` is a watched path. The page carries a `Content-Security-Policy` meta: `script-src 'self'` plus a hash list that `build.js` fills from the three inline scripts it emits (the `__CSP_SCRIPT_HASHES__` token) plus the printable popup's toolbar script (a static hash — re-hash it when that script in `helpers.js` changes); `connect-src` is this project (https + wss) and the Davenport project; styles allow inline + Google Fonts; `frame-ancestors` cannot travel in a meta and is absent. CI installs with `npm ci` from the committed `package-lock.json` (a dependency change is a lockfile change in the same commit), and both actions are pinned to a full commit SHA with the tag in a trailing comment.
- Two workflows (review 9/27 Do first 10, 10/2). **`.github/workflows/test.yml`** runs on every push to any branch and every pull request, with no paths filter: `contents: read`, the same two SHA-pinned actions and Node as `build.yml`, `npm ci`, then `npm test` with `EXPORTS_OFFLINE=1` (default wall-clock budgets); it never bumps, builds, commits or deploys, and a newer push to the same ref cancels the run it supersedes. **`.github/workflows/build.yml`** (the deploy) runs only on a push to `main` that touches a **runtime input** — `index-source.html`, `build.js`, `bump-version.js`, `package.json`, `package-lock.json`, the `?v=` loader modules (`config.js`, `helpers.js`, `rules.js`, `east-feed.js`, `app-styles.js`, `call-totals.js` - the last since Prompt 31 Part B) - since S2 (12/6) the built page carries these six inline and comment-free, per `build.js` `INLINE_MODULES` - the scheduler's on-demand modules (`generator.js`, `importer.js` - out of the loader since S2: `loadScriptOnce` adds them for a scheduler session, Generate and the seed import wait on them), `vendor/**`, the PWA shell (`manifest.json` and the three icons) and the CI-owned outputs `index.html` / `version.json` (merge review 10/2: a hand-committed copy pushed with tests runs the gate and is rebuilt over instead of going live unbuilt; the bot's commit-back never re-triggers, and ci-owned-files-gate.yml still refuses both in a PR) — and still runs every suite of the chain step by step before it bumps `APP_VERSION` and builds (the deploy keeps its own gate). A push touching only tests, fixtures, the seed, docs, sql, scripts or the edge-function sources (deployed by hand) is no deploy and no update banner; test.yml runs its suites. `test/ci.test.js` section 2 pins the filter exactly, pins that every loader file, every local `href`/`src` of the page and every build input is in it, and that every tracked file outside it sits under a known non-runtime path (`test/`, `docs/`, `sql/`, `scripts/`, `edge-functions/`, `.github/`, the READMEs) — so a new runtime file fails the tests instead of silently never deploying. Because that classification goes by folder, section 2 also pins the indirect loads (review 10/2): the generator worker's `importScripts` list (`helpers.js` `GEN_WORKER_MODULES`) is loader or on-demand files only (since S2 `generator.js` is on demand), every path-shaped relative literal (or `base + "file"`) the page or any watched root script hands to `fetch` / `importScripts` / `new URL` / `new Worker` / `serviceWorker.register` / `window.open` is watched (no exemption: the CI-owned `index.html` and `version.json` are watched too, so a service worker's `fetch("./index.html")` fallback passes), and every manifest icon is watched. **Adding a runtime file** (a new root module, a service worker such as Prompt 30's `sw.js`, an icon) is one line in build.yml's `paths:` and one in `RUNTIME_FILTER` in `test/ci.test.js`, in the same commit — until both agree section 2 fails (§2d fails an unlisted tracked root file; §2g pins that `NON_RUNTIME` can never classify one — `sw.js`, a root module, an icon); `scripts/ci-watched-paths.js` reads the filter itself. Every `paths:` entry is written `- "path"`: section 1 and the matcher refuse any other shape (an unquoted or single-quoted entry is a valid GitHub filter both would otherwise skip; the matcher exits 2). Conservative by design: a push changing only `vendor/README.md` or only `package.json`'s scripts (a suite added to the chain) still matches the filter and bumps `APP_VERSION`. Section 2b pins test.yml (also: no `if:`, no `continue-on-error`, a 10–60 min job timeout — 20 today — and `persist-credentials: false`); section 1 pins that build.yml has no `continue-on-error`, that its only `if:` is the job's `[skip ci]` guard and that the chain ends with the generator regression; sections 1 and 2b pin that neither workflow overrides `shell:` / `working-directory:` / `defaults:` (a `shell: bash -c 'true' {0}` would make a suite step a green no-op); section 7 pins the build job's 10–60 min timeout (30 today). The header of build.yml says what the gate does not hold back: Pages serves `main` directly, so a raw runtime module is live before the gate finishes and stays live if it fails (deploying Pages from the workflow is a separate task). `test/nov-backups.test.js` is no chain entry of its own: it runs inside `test/generator-regression.js` (`require` + `NB.run`), which ci.test.js also pins.
- Two pushes to `main` within one run's window (~30 s; audit T3, 9/23): the commit-back step fetches `origin/main` first — a move touching only unwatched paths (tests / docs / sql / scripts / edge-function sources) is carried by this run (its push queued no build run): reset onto `origin/main`, the whole chain re-run there (`EXPORTS_OFFLINE=1 npm test` — since 10/2 a test, fixture or seed change can land in that window, and test.yml's run of that push does not gate the deploy; a failure is an `::error::`, nothing pushed), then bump and rebuild; a watched move is left to its own queued run (a notice, nothing pushed), and a push that is still rejected fails the run with an `::error::` — re-run "Build & deploy" from the Actions tab (workflow_dispatch); the live site stays on the previous build until then. The matcher reads the filter as of `origin/main` (`scripts/ci-watched-paths.js --ref=origin/main`, since 10/2): GitHub judged that push with the filter in the pushed commit. A run already in progress when a filter change lands still runs its OLD commit-back step, so **push a change to build.yml's filter only when no "Build & deploy" run is queued or running**, and afterwards check that the last runtime commit got its `[skip ci]` build commit. CI runs Node 24 (audit T2): the Babel 8 packages need `^22.18.0 || >=24.11.0`, and `package.json` `engines` carries the same floor.

## 12. Testing

`test/generator-regression.js` must **re-state every hard rule independently** (no shared code with `rules.js` beyond
date helpers), generate 50 seeds × 4 ranges (Oct 2026 with imports; Nov–Dec 2026; Jan–Mar 2027; the milestone 2026-11-02 → 2027-01-03 on the
even seeds), the fill-open-only October backfill runs (Prompt 12 T) and the fixture runs from
`docs/silvis-seed.json` + a synthetic East feed (`test/fixtures/`), and assert:

1. Every day in range has a primary and a backup, **or** appears in `diagnostics.uncovered` with reasons (never both, never neither).
2. `primary !== backup` on every day.
3. Locks (imports, manual, Fierce derived) are byte-identical in the output.
4. No assignment on a `time_off` day or on the day before a vacation day.
5. Khan: never Tue/Thu **as primary** (backup any day since 9/22) — ⟶ since 9/30 (Prompt 23) only inside his notice (56 days after the run's today; beyond it the day is allowed, soft), and never a lone Saturday or Sunday **as primary** (`noLoneWeekendDay`); never **primary** on an East busy day (backup on an East day is legal).
6. Acton: never **primary** on a 2nd/4th Mon or Wed (backup allowed since 9/22); never **primary** on a Tuesday (X, 9/22 evening; backup allowed); never 2026-11-19..22 or 11-25..29; never Thanksgiving.
7. Burchett: primary only on whitelist days (recurring or explicit `available`; a governed month's explicit list is not waived on a holiday-unit day); backup only on listed days in a month whose entry governs backup too (November, and December since 9/23); ≤ 2 consecutive primary days (real days); ~~≤ 8~~ ≤ 7 **PRIMARY** days per month (backup never counts — K; ⟶ 10/11, Prompt 32: his own hard 7, no soft limit). ~~Acton and Khan have no cap (a `monthlyCap: null` must not fall back to the group default).~~ ⟶ 10/11 (Prompt 32): `monthlyCap: null` and an absent key both read the group default — Khan, Acton, Philip and Sarkar carry the soft 7 and no hard cap (the caps are restated from the seed, `capOf`, and must equal `rules.monthlyCapFor`); a month may pass 7 (no hard reason names a surgeon without a hard cap), and every in-range primary day past its holder's soft limit is restated independently and must equal `diagnostics.overSoftLimit` in every checked run (the restatement must list at least one day across the runs, or it is vacuous).
8. Philip: never **primary** the day before an Aledo day (H); never **primary** outside his listed weeks from 11/2026 (holiday-unit days included — small items 9/22); never 2026-10-15; backup ≤ 7 days and ≤ 1 weekend per month; ≤ 1 major holiday; ≤ 4 consecutive primary days.
9. Fierce: his derived weeks appear whole, with the correct role, as locks; outside them never **primary** on Tue/Thu or Mon (backup any day since 9/22), a Friday primary only as the start of a Fri+Sat+Sun block; Silvis primary days + East primary-week days ≤ 14 per month (K).
10. Sarkar: only inside her windows (Mon–Fri since 9/22 evening; ⟶ Mon–Thu since Faraz 10/29 — no Friday call), either role; no Fri–Sun block; ≤ 2 consecutive primary days (hard); the primaries per window week (2; ⟶ 3 since 10/29) are a **soft** target (diagnostics `windowWeeks`, never a violation — N revised).
11. Weekend units: block-style surgeons never hold a lone Fri/Sat/Sun unless the unit is flagged `fallback:true` in diagnostics.
12. Best-of-N returns the candidate with the minimum score; determinism: same seed → same output.
13. Holiday units: every unit in range has one primary and one backup for all its days (same surgeon throughout), the unit pre-empts the overlapping weekend unit, `neverThanksgiving` and `maxMajorHolidays` hold.
14. Time off: a `time_off` row overlapping a published on-call day for that surgeon is refused (DB trigger test via curl or SQL, not just the client check).
15. ⟶ 10/11 (Prompt 32): the targets are restated independently of `generator.js` — the cap clip (soft limit, else hard cap, − East days; no "− 1"), the fill clips (allowed + held), the primary water-fill, the weighted backup fill (one weighted level W*) and the reverse makeup — and must equal `diagnostics.impliedTargets` (levels, `weightedShare`, `makeupRounds`, `fillClip`, `makeupPrimary`, every target); `tallies[id].months[m].target` stays exactly `{ primary, backup }` with `weighted` / `weightedShare` beside it; the over-soft-limit fixtures (S1–S7: a day unit, a weekend unit, a holiday unit, the repair, an East-day cap) give the over-limit day to the lowest weighted load and list it in `diagnostics.overSoftLimit`; a run with no soft limit anywhere is unchanged. ⟶ 10/12 (review fixes): `diagnostics.overSoftLimit` is restated over the whole calendar months the range touches, trimmed to the (holder, month) pairs the run gave an in-range primary (a February fixture ending mid-month pins the later held days its placements push past 7, and the same days from `helpers.overSoftLimitForChanges` / `overSoftLimitAudit`); three `generate()` runs on a synthetic pool with `groupRules.shiftAccounting.weights` null, `{ primary: 1, backup: 0.25 }` and `{ primary: 2, backup: 1 }` re-derive `impliedTargets.weights`, the month's `weightedShare`, every target and the tallies' weighted view by hand (a member 4 primaries short: 2, 4, 2 backups per missing primary).

`test/rules.test.js` covers `matchesPattern` (nth weekday, week-of-month, Sunday-before-nth-Monday, month edges),
whitelist vs blacklist semantics, trailing-edge vacation logic, East-feed derivations.

CI runs both before the build, exactly like Davenport's workflow runs its regression harness.

RF2 (9/23) pins: `test/data-layer.test.js` [RF2] exercises `suHeldUnlockedSlotChanges` (extracted from index-source.html into the helpers sandbox) and pins the Accept confirm order, the flush guard, the fill-open-only checkbox / seed text and the in-app Apply's retired-key removal; `test/importer.test.js` RF2 pins `seedRevisionCount` / `seedLastRevision`, the SQL's `- 'seedRevisions'` in SET and WHERE, `planDiff` reading a leftover key as `settings=update`, `impBlobOwner` and the CLI guard's source; `test/ui/smoke.mjs` asserts the held-but-unlocked confirm on both Accept clicks (count derived from the grid vs the live rows), the flush during a held-open CAS write (zero schedule_days writes, blob leg sent, the skipped edit lands afterwards) and the checkbox default. Review of RF2 (same night): `importer.test.js` pins `impCoreHash` / `impBlobEditState` (the content-based guard, the `settings.seedCoreHash` stamp, the schema's empty row is no row) and the CLI's `coreWouldChange` refusal; `data-layer` pins the `visibilitychange`-only skip with its enqueue, the conditional checkbox pointer and the `gen-mode` diagnostics line; the fixture smoke injects one unlocked generated November backup (2026-11-19) so the Accept confirm's positive branch runs and is counted.

## 13. Guardrails carried over from the Davenport CLAUDE.md (non-negotiable)

- ONE task at a time; report-first and wait for approval on anything destructive, sync/state, or RLS.
- Show every edit and command before running; verify by **observing** (a passing test, a real row, a green CI run) — silent failures are this codebase family's signature bug class (empty catch blocks, RLS-empty reads, HTTP errors returned as data).
- Never put the service-role key in client code or a URL. Never hand-edit `index.html`.
- Snapshot before destructive writes; capture failure blocks the action.
- Keep `docs/` in sync: when a rule changes in Setup, update `SILVIS-CALL-RULES.md` and the regression test in the same PR.

## 14. Phases and definition of done

| Phase | Deliverable | Done when |
|---|---|---|
| 0 Scaffold | Repo from Davenport clone, rebranded, builds, CI green, empty app loads against the Silvis Supabase | Pages serves the shell; login works |
| 1 Schema | `sql/schema.sql` applied; RLS verified with anon + user JWT curl checks | anon can read `schedule_days`; anon write is 401/403; scheduler write succeeds |
| 2 Rules engine | `rules.js` + `rules.test.js` | all pattern/eligibility tests pass |
| 3 Generator | `generator.js` + regression harness; Setup → Generate → Preview | 50×3 runs: zero hard violations, uncovered slots explained |
| 4 Import | `silvis-seed.json` loader → roster, rules, availability, locks Sep 14–Nov 1 | calendar matches the ER-panel author's doc exactly (Atwell week shows as external cover) |
| 5 East feed | fetch, cache, derive Khan busy days + Fierce weeks, Setup panel + overrides | Fierce weeks appear as locks; Khan's East days grey out |
| 6 UI | calendar/week rows/day editor/totals/requests/trades retargeted | Faraz can hand-edit any day, publish with diff, restore a snapshot — **and publishes Nov 2 → Dec 31 (Jan 3)** |
| 7 Exports | ICS, share page, print, the ER-panel author's panel copy | the ER-panel author pastes the table into Word with no cleanup |
| 8 Edge functions | calendar-sync, office-notifications, send-notification (email), daily-reminder — ported from the Davenport copies and retargeted to `schedule_days` | unauthenticated GET → `BEGIN:VCALENDAR`; a real office email received; a real reminder received |
| 9 Hardening | audit log everywhere, refresh banner, data management verified end-to-end (backup → wipe → restore), mobile pass | 6 surgeons + the ER-panel author onboarded |

## 15. Amendments of 2026-09-22 (Faraz, in Cowork) — override anything above that conflicts

- **Backup is open to everyone, every day**, on-site or off-site, unless a surgeon explicitly opts out
  (`surgeonRules.<id>.backupOptOut`). Outreach days, OR days, Clinton/Aledo days and weekday patterns restrict **primary
  only**. Vacations, East busy days (primary only), holiday opt-outs, derived-week locks and "holds the other role" still
  apply to backup. (Resolves the open Thursday backups.)
- **Fairness = everyone as equal as possible**: implied equal shares of primary slots and, separately, of backup slots
  for every pool member; no neutral/zero terms; primary spread then backup spread in the score; smoothing moves backup
  days too. Sarkar is outside the equal-share pool; her soft target is 2 primary days per window week instead (the clinic manager
  9/22 evening; supersedes the daytime 3–4; Prompt 12 N revised) (⟶ 3 since Faraz 10/29 - the roster row and this section's
  Sarkar bullet).
- **Water-filled share + convex deviation (Faraz 9/23, item WF, after the November-backups report - history, `docs/HISTORY.md`)** —
  supersedes §6's "flat share" paragraph. *Model* (`generator.js genTargets` / `genWaterFill` / `genDevCost`): per role and
  calendar month the pool's slots = the open in-range slots (primary: after Sarkar's reserved window primaries) **plus every
  day of the month a pool member already holds** (import, manual, derived, claimed, published outside the range); they are
  water-filled over the members up to each member's clip (K clip for primary, `backupCap.perMonthDays` for backup): a member
  whose clip is below the level takes the clip and the rest share the remainder; a member's target = min(level, clip),
  **never floored at `lockedHeld`** — his fixed days count against his share and, when they exceed it, he stands above
  target. A numeric `monthlyTarget` still overrides (the member leaves the fill for that role, his number comes off the
  slots; ⟶ 11/22, Prompt 37: true of a PRIMARY number - a backup number leaves the primary side as it is, §23). The deviation term is `|count − target| ^ convexity` in every place it is read — `genTargetDelta` (day fill,
  weekend / holiday unit patterns summed per member, repair's `genBestFor`), `genSmooth` (donor = furthest above, receiver
  = furthest below, any pair whose convex sum strictly falls) and `genEvaluate` (`primaryDeviation` / `backupDeviation` are
  the convex sums; `GEN_SCORE_WEIGHTS` unchanged). *Knob*: `groupRules.weights.deviationConvexity`, seed **2** = code
  default `GEN_DEVIATION_CONVEXITY`; `1` is the old flat term; anything below 1 or non-numeric reads as 2. *Diagnostics*:
  `impliedTargets.convexity`, per month `poolSlots`, `heldByPool`, `primaryShare` / `backupShare` (= the level),
  `placeableAtTarget` (≥ the open slots now) and `heldAboveShare` (the fixed days over share). *Effect on the published
  range* (report, nothing regenerated): November backups Fierce 16 → 11, Khan 3 → 5; 34 of 224 slots differ; soft sum 70 →
  96 — the fairness term outweighs medium soft terms once a member is 2+ days from share, which is the decision's intent;
  the knob is the lever if the group wants it softer. Tests: `test/nov-backups.test.js` (synthetic; fails on a locked floor
  and on a flat term) and `test/water-fill.test.js` (`test/fixtures/water-fill-2026-10-07-to-2027-01-03.json`, the
  pre-publish inputs, the two bestOf-200 runs of the publish, pinned tallies; its own chain step and workflow step, default
  budget 6000 ms via `SILVIS_GEN_BUDGET_MS`, pinned by `test/ci.test.js`). *Review fixes (9/23, fix stage):* the November
  case left `test/generator-regression.js` (the harness read 9.9–11.1 s loaded with it inside against its 10 s failing
  budget); `genWaterFill` reports `level: null` when every member sits on his clip (`primaryShare` / `backupShare` null, the
  shares at the clips — it read 0); a `weights.deviationConvexity` that is present but rejected is named in
  `diagnostics.warnings` ("… ignored: needs a finite number >= 1; using 2"); the seed's `s1.monthlyTargetNote` no longer
  describes the flat share. *Wording follow-up (9/23, after the rebase):* the Generate panel's per-month head line in
  `index-source.html` now prints the pool slots and the level (`primary S pool slots (X open − Y reserved + H held) = level
  L each of N; backup …`, `at caps` when every member sits on his clip and the level is null; a preview persisted before
  9/23 without `poolSlots` is labelled `pre-9/23 preview (flat share)`), its shares paragraph and per-member table (the
  held-day columns read `Held P` / `Held B`, once `Locked P` / `Locked B`; held = locked, derived, claimed or published),
  the Generate tallies table's `Target P` / `Target B` titles, and the Totals table's fairness sentence, footnote and
  `Target` / `Target B` column titles (`TotalsCard`; the second follow-up commit — the first had re-titled only the tallies
  table) describe the water-filled share, and `scripts/preview-generate.js` prints the same head line, heading and table
  header; `test/data-layer.test.js` pins the wording. *Still open outside this item:* `rules.js
  defaultWeights()` does not carry `deviationConvexity` yet, so Setup shows no placeholder until the blob has it; rules doc
  §8 item 18 (Sarkar as backup inside her windows under the convex term).
- **Caps count primary days only**; backup does not count toward any total cap (Burchett's 8, Fierce's 14). Philip's
  explicit backup cap (≤ 7 days, ≤ 1 weekend) remains.
- **Khan contributes primary on weekends when available** (⟶ superseded 9/30, Prompt 23: weekdays preferred, at most 2
  weekends a month across DSG and Silvis - §5); his backup count is balanced like everyone else's (⟶ 11/22, Prompt 37:
  or follows an explicit backup target once one is set in Setup - §23; Khan's is 10 since 11/30, Prompt 41); East
  cross-reference covers all Davenport call (service weeks, nights, weekends, backup weeks, holiday coverage, forecast).
- **Outside surgeons ("internal locums")**: roster entries of `type: "external"`, written in by hand in the day editor,
  never generated, tallied separately, exported like anyone else. Legacy `externalCover` stays for the Atwell import.
- **Sarkar**: soft target 2 primary days per window week (9/22 evening; the daytime statement said 3–4; primary counts only),
  alternating days when possible (soft), windows Mon–Fri (a window Friday is an ordinary standalone day; the Saturdays came
  off with the Mon–Fri windows), never a Fri–Sun block, max 2 consecutive (hard), backup optional inside windows.
  ⟶ **Faraz 10/29 (Prompt 33):** windows Mon–Thu (no Friday call), soft target **3** primary days per window week, no
  alternate-days preference and no any-role limit (on call Monday to Thursday of a window week); max 2 consecutive primary
  days stays hard (rules doc §3 Sarkar, §8 item 28).
- **Day-before rules stay primary-only** under the open-backup rule.
- **Theme**: University of Illinois blue and orange, softened — navy #13294B as the structural color, orange #FF5F05 as
  an accent only (darkened #C2410C for text on white), red reserved for OPEN; dark mode on deep navy. See Prompt 12 O.
  ⟶ **Faraz 12/15: Storm and Illini orange** - the navy became a deep Storm charcoal `#242927`, the orange stays (§8, "Storm and
  Illini orange").
  **Delivered 9/23 (Prompt 12 TH = O.1–O.3 + R; O.4 superseded by R):** tokens live in `app-styles.js` `THEME`
  (light / dark, same names), per-surgeon colours keyed by roster id / type (`SURGEON_COLOR_BY_ID`,
  `OUTSIDE_SURGEON_COLOR`), the opening is the orange `OPENING` gradient (`#CC4C04 → #C34508` since 12/6, `#FF5F05 → #E8520A` before; white text) with the
  supplied SSC icons and `#FF5F05` manifest / meta theme colour — §8 has the full token list and the proof files.
  The wave-9 review folded `helpers.js` in: the export CSS carries the theme and `exportColorsFor` resolves through
  `rosterColors` (no Davenport blue anywhere outside history comments).
- The repo's `docs/silvis-seed.json` is canonical from the overnight build onward; docs flow repo → OneDrive.
- **UI, from Faraz's first look at the live app (9/22, Prompt 12 P–Q)**: the week-rows / ER Call Panels primary column
  is headed **TRAUMA** (no "cardiothoracic"); an unassigned slot is **OPEN only from today forward** — earlier days
  render blank, never red.
- **Minor Monday holidays absorb the weekend before (Faraz 9/22 evening, Prompt 12 U)**: a minor holiday (Memorial Day,
  July 4th, Labor Day) that falls on a Monday is a **Sat–Mon** unit; the Friday is the reduced weekend unit — and, since
  9/22 late (Prompt 12 AC), July 4th is read on its **observed** day (Sunday → Monday, so 2027 = Sat 7/3 – Mon 7/5;
  Saturday → the Friday; that unit's shape is still open, builder default the Friday alone) while Thanksgiving is
  **Thu–Sun** every year (2027: 11/25–11/28). Data, not
  code: `groupRules.holidays.mondayMinorAbsorbsWeekend` (true), applied when a year's units are built —
  `helpers.defaultHolidayUnits(year, opts)` (generic, pure) pre-fills Setup → Holidays → Add year (name / tier / days
  only — no notes reach the blob); stored unit days stay authoritative and editable per year **until the next seed
  re-import**: the importer replaces `blob.holidays` from the seed wholesale (no app-edited guard, unlike
  `schedule_days`), so mirror Setup holiday edits into `docs/silvis-seed.json` before re-importing, or stop re-importing
  the blob after go-live. 2027: Memorial Day 5/29–5/31, Labor Day 9/4–9/6, July 4th Sat 7/3 – Mon 7/5 (observed Monday;
  AC), Thanksgiving Thu 11/25 – Sun 11/28 (AC); 2026 left as built (the milestone range does not move; the seed's July 4
  2026 stays 7/4 although the builder now reads a Saturday July 4 as the observed Friday). Proof: `test/holidays.test.js`
  (CI step "Holiday unit builder tests").
- **Standing East rule (Faraz 9/22 evening, Prompt 12 V)**: Khan is on Davenport call every Christmas Eve and Christmas
  Day, so he is never Silvis **primary** on 12/24–12/25 in any year (backup stays open under his East-day rule). Data,
  not code: `surgeonRules.<id>.eastStanding = [{ name, days: ["MM-DD"] }]` (s1: Christmas 12-24 + 12-25), read by
  `rules.buildContext` and applied inside the existing East block of `eligibility()` as the same hard `east-busy`,
  ahead of the forecast and of `east-unknown`, behind the same gate as busy days — `eastFeed.enabled` blocking a role (a
  bad day, a nameless entry, a disabled feature or one that blocks no role warns and is ignored); not counted in the
  Totals "East days" column until the feed carries the day; `rules.standingEastDays(ctx, id, from, to)` lists the
  concrete days, `diagnostics.eastStandingDays` carries them per run and they are never "East-unknown"; the Setup East
  card shows a read-only "Standing:" line (`east-standing-<id>`) and the day editor's East line names the entry. No
  Setup field yet (seed/blob data; the rule is inert in the app until the seed re-import carries the key to the blob);
  a one-year exception is a manual override with the visible warning. Proof: `test/rules.test.js` V block,
  `test/generator-regression.js` V pin (every stored run over Christmas 2026), `test/holidays.test.js` D1 (Christmas 2027).

- **Own dates beat own patterns (Faraz 9/22 evening; Prompt 12 W)**: a surgeon's explicit dated `available` /
  `backup_only` row (entered by them or by the scheduler for them) lifts every weekday-pattern rule for that date and
  role, `hardNeverWeekdays` included (`rules.js rdStatic` reads the same `rowAvail` flag as the rest of the family); it
  never lifts an obligation — vacations and the trailing edge, East busy / forecast-busy days, derived-week locks,
  `availableWindows` (moved to the never-lifted gates: a row outside a window no longer opens the day; edit the window
  in Setup instead), `backupOptOut`, caps, consecutive limits, the other role. A manual/import lock is not a row (the
  holder keeps the lock, the rule is listed in `conflicts`). Seed: `groupRules.availabilityPrecedence` tiers and
  `availabilityPrecedenceNote`, `surgeonRules.s1.hardNeverWeekdaysNote`, `s6.availableWindowsNote`; pinned in
  `test/rules.test.js` (Prompt 12 W block) and `test/generator-regression.js` (generic hardNeverWeekdays pin +
  `test/fixtures/khan-dated-row-2026-12-01.json`).
- **Default Generate start = the first open slot from today (Faraz 9/22 late; Prompt 12 AB)**: "Locks are never
  touched, so starting at the first gap is safe and catches the October opens and any 11/5-type hole in one run."
  `helpers.suFirstOpenSlotDay(schedule, todayCentral())` — the first saved day on/after today (Central) with an open
  primary (no holder, no external cover) or an open backup, or a missing day inside the saved span; never a past day
  (item Q), never a day beyond the last saved row; null → the day after `suLastContiguousDay` as before (today when
  nothing is on file), clamped to today (AB review: never a past start). The presets, the default Start/End and the "days with a held slot from the start on" list all
  derive from that start; the panel sentence names it (`data-testid="gen-last-published"`, `data-gen-start`). On the
  live rows of 9/22 that is **2026-10-07** (the first open October backup), not 10/15 — five October backups precede
  the open 10/15 primary. Proof: `test/data-layer.test.js` AB block (helper pins on synthetic maps and on the seed's
  rows; source pin on the wiring), `test/ui/smoke.mjs` (the start restated from the live rows, never from the helper).
- **Review fixes 2 — app safety (RF2, 9/23 overnight)**: Accept & Publish names every **held but unlocked** slot the
  merge replaces (manual / trade / claim / generated / import holder or external cover, not locked in that role) in the
  same confirm as the locked ones, before the snapshot — Cancel writes nothing (since Prompt 41 a REPLACE prompt - the
  next bullet); Generate has a **"Fill open slots only (keep every held day)"** checkbox (T's `fillOpenOnly` - kept on
  re-roll, named in the toast / meta line / audit detail; default off until Prompt 41, **ON since 11/30**) and the Seed
  field says where the seed shows (`random - the toast shows the seed`); the keepalive flush
  yields to an in-flight CAS sync (§10); `scripts/import-seed.js` reads the blob's `updated_by` and prints **BLOB WAS
  EDITED IN THE APP at <ts> by <who>** when the live blob's seed-owned keys (pool roster, surgeonRules, groupRules,
  holidays) no longer match the `settings.seedCoreHash` stamp `importPlan` writes (review fix: content-based - the
  autosave re-stamps `updated_by` on any state change, so `updated_by` is information and the fallback only until the
  first stamped import), refusing `--apply` (exit 4) only when the plan would change a **core** key, unless
  `--overwrite-blob` (a settings-only plan never refuses; rows unaffected); and `blob.settings.seedRevisions` (the
  paragraphs) is replaced by `seedRevisionCount` +
  `seedLastRevision` — the SQL subtracts the retired key in SET and WHERE, the in-app Apply deletes it, so the next
  re-import removes the paragraphs from the live blob.
- **Prompt 41 (11/30) - later edits stick**: Generate runs **fill open slots only** by default - every held slot, locked or
  not (a hand edit, a claim, a trade, a generated day), stays; a full regenerate is the explicit untick. A preview keeps
  the rows its run read (`helpers.suPreviewBase`: every day of the months the range touches and a week either side) and
  Accept **refuses a stale preview** (`suPreviewStaleDays`: holders, locks, source, external cover, note) before any
  dialog or write - and again when a row lands on those days while the snapshot saves (no schedule day written); the
  toast names each changed day and says to re-roll. A fill-open-only preview keeps every held slot at Accept too
  (`suMergePreview` keepHeld; the "With preview" view merges the same way). Replacing held or locked slots takes the word
  **REPLACE typed** (trimmed): the instruction, the counts and the warning first, then every replaced slot - locked ones
  too - with hand-edited and holiday-plan DAYS marked (a row has one source for both roles); the holiday plan's Accept and
  swap ask the same when they replace held slots. A day editor whose row changed while it was open says what changed (in
  its sticky footer, beside the disabled Save) and refuses Save; `saveDayEdit` compares the row it opened on with the
  rendered row and the latest map. Accept also writes its days against the versions its run READ (`suPreviewPins`): a
  claim, a trade or another device's write that lands while the CAS loop is still writing fails the compare-and-swap into
  the conflict reload, where the newer row wins (a pinned day that had no row and gained one is a conflict, never retried
  over). A locked slot whose holder the merge keeps but whose lock or day source it drops (respect locks and fill-open-only
  both off) is counted, listed and takes REPLACE (`suLockDropChanges`). Proof: `test/data-layer.test.js` (the Prompt 41
  pins and the readings run lifted - the sync loop too), `test/ui/smoke.mjs` (the stale editor, the stale preview, the
  snapshot window, the REPLACE prompts). Not compared yet (a follow-up): the vacations, availability, offers and periods
  the run read - a vacation entered between Generate and Accept is not a stale preview.
- **The in-app confirm dialog (C3, 12/6 - SIL 1740, DAV 1756's additions; Davenport's dialogs match it):** the four typed
  guards (Generate's Accept REPLACE, the holiday plan's Accept / swap REPLACE and its second REPLACE after the snapshot,
  Reset all data's RESET), their two plain confirms and the blocked-clipboard copy are ONE `ConfirmDialog` at the app root,
  driven by `askConfirm({ title, message, word, okLabel, copy })` -> `{ ok, typed }`, never `prompt()` / `confirm()`. The
  message is the text the prompt carried (pre-wrap, its own scroll box, so the field and buttons stay on screen under a long
  list of slots). The focus opens on the field, the copy field or Cancel - never on OK - and Tab stays inside
  (`helpers.focusTrapNext`); Escape, the backdrop and Cancel cancel; the page behind does not scroll; the opener gets the focus
  back. A typed guard's OK is HELD with `aria-disabled` (never `[disabled]`, which drops it from the Tab order) until
  `helpers.typedConfirmReady(field, word)` - the word exactly, spaces around it aside - and the field takes no help from the
  phone (autocapitalize characters, autocorrect / spellcheck / autocomplete off). Each caller keeps its own check of the word
  behind the dialog's, and its toasts. The dialog is asynchronous where `prompt()` held the page still, so the callers read
  the map again after it: Generate's Accept refuses a preview whose days changed while the dialog was open ("changed while
  the dialog was open", before the snapshot); the holiday plan's re-derive after the snapshot covers its first dialog, and its
  second dialog refuses a slot or cover changed again while it was open. The other `confirm()` / `alert()` calls and U16's
  parts follow in later changes. Proof: `test/data-layer.test.js` [C3] and the re-pointed Prompt 41 / RF2 / P25 pins,
  `test/ui/smoke.mjs` (`watchInAppConfirm` answers the dialog in the steps that answered the prompts; the wrong word holds
  OK; Escape; the focus; a row landing while the dialog is open; the copy dialog).
  **Group D (12/6, SIL 1939; SEC 2025 and DAV 2020's conditions):** the data-management asks are the dialog too - Setup's
  Clear schedule (range) and the seed import's Apply, Settings' Restore a snapshot, Import a backup, the weekly digest test
  and Refresh now - and the restore / import summary is its **info** mode (`info: true`: OK alone and focused; Escape and the
  backdrop act as OK; nothing awaits it or reads its answer - the toast follows it, as it followed the `alert()`). The digest's
  result and a non-scheduler's Reset all data are toasts. Clear schedule decides over the map, so it takes its range ONCE at
  the click (an empty end is the map's last day then) and asks over ONE plan (`helpers.clearSchedulePlan`: the range's rows,
  each unlocked held slot with its holder, each cover that goes with a nulled primary, and a key over all of it); after the
  snapshot it takes the plan again over the map as it is then and refuses on any difference - a row landing in the range, a
  lock flipped either way, a cover added or a day row appearing ("the range changed while you were answering", the days
  named) - and builds the clear (`helpers.clearScheduleApply`) and its Undo from that current map, so a row that landed
  outside the range stays and survives Undo. The seed Apply keeps its setup-stamp re-check; Restore and Import decide nothing
  from the map. **The session guard (DAV 2020 note 2):** the dialog outlives a sign-out (CallSchedule stays mounted) and the
  tabs share the stored session, so each acting ask records the session it was asked in (`sessionEpochRef`, the page's
  account, the stored session's account); an OK pressed once any of them moved is HELD with a line saying why, and Cancel
  answers as ever - the OK acts for nobody. A token refresh (the same account) or an expired token (the write fails loudly)
  is not a boundary; copy, info and `session: false` (Refresh, which writes nothing) carry no guard. Proof: data-layer
  [C3 D] (the plan helpers against the inline clear they replaced on 300 random maps; Clear schedule lifted and run with
  four mutants; the guard and the dialog lifted and run with theirs), smoke (the seed Apply's ask, the summaries as the info
  dialog, Clear range's ask and Cancel, and another account's session stored while it is open - OK held, nothing written).
- **Publishing from the command line (Faraz 9/22 evening: "go ahead and deploy, publish and move forward without my
  go"; Prompt 12 PUB, 9/23 overnight)**: `scripts/publish-preview.js` publishes the regenerated preview
  (the 9/23 milestone + October backfill preview - since B10 in the private folder, `docs/HISTORY.md`; its copy is `test/fixtures/publish-preview-2026-09-23.json`) server-side, mirroring Accept & Publish
  step for step — snapshot `generate_publish` first, compare-and-swap writes on the version the dry run saw, one
  `schedule.generate_accept` audit row — as ONE atomic DO block through the linked CLI. Dry run by default (anon
  reads; prints the plan, writes the SQL and a report to the scratch path); `--apply --workdir <linked dir>` runs it
  and verifies by re-reading. Locked roles never change (a differing locked holder aborts), app-edited slots
  (manual / trade / claim) are refused and listed, an import holder is never cleared, `external_cover` is never set or
  cleared and an existing note is never overwritten, the app's wipe guard runs, and it sends no notice of any kind — the app's publish dialog (office notice, in-app notice, mail)
  stays Faraz's step. Details in §19. Proof: `test/publish.test.js` (CI step "Publish-preview plan tests").

  Prompt 12 SM2 (9/23, after the overnight publish through 2027-01-03): the smoke's other date-bound pins — week-row / ER-copy OPEN entries, the fail-closed and Fri–Sun block days, the Generate preview range (that derived start through the end of its month) and the Import dry-run / apply counts (blocked days, availability / time_off skipped, "kept (app-edited)") — derive from the live rows and the importer's own plan the same way, so the harness survives a published schedule.

## 16. Open shifts — board, self-claim, notifications (Faraz 9/22; Prompt 13)

*Status 2026-09-23 (overnight review): built on branch `feat/open-shifts`, merged to `main` and live — the Pages build
`2026.09.23b` (origin/main `0d78493`) carries it; `claim_open_slot` and both edge functions are deployed (commit `d6df687`).
The Prompt 12 review branch this note was written on predates that merge; the section reads as built.*

After generation some slots may stay open. Prompt 13 (its prompt text is history, `docs/HISTORY.md`) gives the group one list of
them, lets any surgeon take one, and tells everyone while any remain. Five things to know, in order: what "open"
means (16.1), where the claim is checked (16.2), how the group hears about it (16.3), the cron job (16.4), and what a
`git push` does NOT do (16.5).

### 16.1 The single definition

One pure definition — `openSlots(schedule, from, to, today, opts)` in
`helpers.js` → `[{ day, role, unit, reason }]` for every day in `[from, to]` (inclusive) that is `>= today` (inclusive;
the Prompt 12 rule that days before today are never open) where the role is unassigned: **primary** = no `primary_id`
AND no `external_cover`; **backup** = no `backup_id`; a day with NO row inside the range is open in both roles; sorted
by day then role (primary before backup); invalid inputs → `[]`, never throws. `opts` is optional:
`{ holidayByDay, weekendKinds: { '<friday>': 'block'|'split'|'daily'|'friday' }, reasons: { 'YYYY-MM-DD|primary': string } }`
('friday' - Prompt 23 B2's pattern - kept since the 10/1 follow-ups; `OPEN_SLOT_PATTERN_WORDS` words the four for the board's Unit
column and `openSlotsLine`: "weekend block" / "weekend split" / "weekend daily" / "weekend, Friday on its own", an
unknown pattern plain "weekend"; `openSlotPatternWords(pattern, role)` takes the slot's role because 'friday' is a
primary-only shape - a backup slot of such a weekend reads plain "weekend" (review of the 10/1 follow-ups); the board's
`boardUnitText` is lifted and run by `test/open-shifts.test.js`);
`from`/`to` must be real calendar days (`'2026-13-40'` → `[]`). `unit` is decided per day, as the generator builds its
units: `{ kind: 'holiday', name }` on a holiday-unit day, else `{ kind: 'weekend', pattern, friday }` on any Fri/Sat/Sun
(including the leftover days of a weekend a holiday pre-empts — the generator's reduced weekend unit; `tradeUnitOf`
voiding a whole block *trade* over such a weekend is a trading rule), else `null`; `reason` is the last generate's
operational wording from `opts.reasons`, trimmed, or `null` (a lock flag never holds a slot). Companions:
`openSlotKey(day, role)` (`'day|role'`), `openSlotCounts(list)` → `{ primary, backup, total }`,
`openSlotWeekendKinds(diagnostics.weekendUnits)`, and `openSlotsLine(slot, nameOfUnit?)` →
`'Fri 11/06 - primary (weekend block) - open'` (the board's Copy list: weekday, zero-padded `MM/DD`, role, the unit in
parentheses, `- open`, and ` - <reason>` appended when the slot has one). Pinned by `test/open-shifts.test.js` against
`test/fixtures/open-slots.json` (which also states the `schedule_days` column mapping); part 5 mirrors the function in
TypeScript in `edge-functions/daily-reminder/index.ts` against the same fixture (except the 'friday' pattern words until
daily-reminder v8 is deployed - 10/1 follow-ups, item 2: the deployed v7 reads that kind as unknown, plain "weekend") —
this one function feeds everything:
the coverage strip (`suCoverageGlance` computes its open lists through it), the "only OPEN" filter (a memoized Set of
`openSlotKey`s over the grid's span, a generator preview overlaid per day exactly as the cells draw it; `slotIsOpen`
is the one predicate: `openSlots` applies it per slot as `slotIsOpen(d, dayHolder(a, role), today)` (P13R), and the cells render the same rule), a new **Open shifts** view
(nav badge with the count; table of open slots from today to the end of the published range with weekday, role, unit,
the generator's operational reason, who is eligible now, when it was last announced), and the notifications.
After this prompt there is no second place that decides what "open" means.

**Why it is open (Prompt 13 part 4).** Accept & Publish, once the CAS write of the generated days succeeded, stores
`helpers.lastGenerateFromDiagnostics(diagnostics, at)` as blob key `call_schedule_data.data.lastGenerate =
{ at, range: { start, end }, openSlots: [{ day, role, reason }], weekendKinds: { '<friday>': 'block'|'split'|'daily'|'friday' } }`
(next to `lastPublished`: in the state bundle, read back by `adoptBlob`, kept across every autosave). Nothing else from
the diagnostics is persisted. Each `reason` is `helpers.openSlotReason(reasonsById)` — the per-surgeon hard codes of
`diagnostics.uncovered[i].reasons` reduced by PREFIX to a fixed category table (`vacations`; `weekday patterns and
stated availability`; `not available` (the four East codes `east-busy`, `east-forecast-busy`, `derived-lock`, `derived-lock-held` since Item E3, Faraz 9/25 - the two East categories `East feed busy` / `East-derived week` before it); `caps reached`; `already on call that day`;
`holiday opt-outs`; `backup opt-outs`; `locks`; unknown codes `other rules`), unioned across surgeons and rendered as
`no eligible surgeon - vacations, caps reached` (`no eligible surgeon` when nothing applies). The generator's two
placeholders (`eligible-but-not-placed`, `holiday-unit:eligible-but-unit-not-filled` — someone WAS eligible, the
generator still left the slot open) never read as a rules outcome: they render the fixed sentence `generator could not
place - report it`, with the other surgeons' categories in parentheses when there are any. The blob is anon-readable,
so the sentence never carries an id, a name, a date or free text from the diagnostics — never a name-plus-reason pair.
`rules.HARD_REASONS` exports the vocabulary as data and `test/open-shifts.test.js` renders every code through the
importer's denylist gate (`impRefuseNoteDenylist`, Prompt 12 F) and pins the fixture `test/fixtures/last-generate-diagnostics.json`;
the Playwright smoke reads the recorded blob write after Accept & Publish and checks the same (since Item E3: no reason
names East). The board's Why column and
unit patterns read this record, and a live preview overlays the slots and weekends it covers (rendered through the same
`openSlotReason`). **Sentences stored before Item E3 (9/25)** may still name `East feed busy` / `East-derived week`: the
client reads every stored sentence through `helpers.openSlotReasonCurrent` (renamed to `not available`, deduplicated, put
back in table order; a current sentence passes byte for byte) - in `boardReasons` (the Why column, in-app Alerts and the
5a / 5b e-mails composed from it) and on the carry-over below, so the next Accept & Publish rewrites the whole stored
record - and an Alerts row already posted through `helpers.openSlotsMessageCurrent` (the feed and the browser
notification; the row is never rewritten). The Monday cron (5c, `daily-reminder` mode `open-shifts`) relays the stored
sentence as is (it has no copy of the table - pinned); its job `silvis-open-shifts-weekly` is active (16.4: a read-only
`cron.job` check on 2026-09-28 listed it; first observed run 2026-09-28 12:00Z), so a record stored before Item E3 reaches
the Monday e-mail in its old wording until the next Accept & Publish rewrites it - or mirror `openSlotReasonCurrent` into
the function. **Merge across runs (P13R (e), 9/23):** `lastGenerateFromDiagnostics(diagnostics, atIso, previous)`
records the run facts too — `mode` (`generate` | `fill-open-only`, item T) and `fixedSlots` — and inside the newest run's
range its reasons and weekend kinds replace the earlier ones; slots and weekends OUTSIDE that range keep the earlier
record's entries, and the record then carries `carriedFrom` = that earlier record's `at` (so an October fill-open-only
backfill, or item AB's first-open default start, never erases the November–January reasons). The board's
`openshifts-lastgen` line shows mode, fixed count, range and the carried note (`no generate recorded yet` before the
first Accept). Accept & Publish passes the previous record (`acceptMerged`); the fixture and the smoke pin the shape.

### 16.2 The claim boundary

**Any surgeon may claim** an open slot ("Take this shift"): the client offers the button only when `eligibility()`
passes the hard rules (soft-rule warnings are shown, not blocking); the write goes through a security-definer
`claim_open_slot(day, role)` that guards data integrity (open, unlocked, not past, not external-covered, distinct roles,
no vacation conflict, inside the published range), logs `schedule.claim`, and adds an in-app feed row. The scheduler
assigns from the day editor as before, or writes in outside cover.

**Past days (audit RLS-6, 2026-09-23).** `apply_trade` and `trade_update_guard` refuse a non-scheduler applying, or accepting, a trade whose day or return day is before today in Central time (`TRADE_PAST`, strict `<` like `claim_open_slot`'s `CL003`; `sql/migrations/2026-09-23-trade-past-guard.sql`, applied by hand like the other migrations - the apply record lives in `docs/SCHEMA-REVIEW.md`).

**Definer locks + roster names (Prompt 16 B6, 2026-09-24; `sql/migrations/2026-09-24-definer-locks.sql`, applied 2026-09-23 ~19:27 Central by the orchestrator; trade probe E2 share_locks=1, claim probe B2 share_locks=1, verify-rls.sh 70 / 0 afterwards).** `apply_trade` and `claim_open_slot` run `lock table public.time_off in share mode` before the day-row locks and the vacation checks: every `time_off` writer holds ROW EXCLUSIVE, which conflicts with SHARE, so a vacation inserted or edited while a trade or claim is decided waits for the swap and is then refused by its own trigger (or the function waits and its own check sees the new row); a `time_off` writer never waits on a day row, so there is no cycle (lock order in both function headers; the probes read the lock from `pg_locks`). `trade_insert_guard` writes the from/to display names from the roster instead of storing the client's strings; `trade_update_guard` does not pin them yet (a party's status PATCH may still rewrite them - the one-liner is queued in `docs/SCHEMA-REVIEW.md`), so the client's `tradeNamed` resolves both names from the roster by id and never renders the stored strings. The vacation note gets the roster note's denylist in the client (`toAdd` refuses; the backup-restore applier `applyTablesUpsert` blanks the note and counts it); no note column has a server-side denylist.

**The claim boundary (Prompt 13 part 2).** The JS eligibility rules (OR days, Clinton/Aledo days, caps, weekday
patterns, consecutive runs, East busy days, holiday opt-outs) are enforced in the client before the "Take this shift"
button is offered - `eligibility()` must pass the hard rules; soft-rule warnings are shown, not blocking - and NOT in
SQL. `claim_open_slot(p_day, p_role)` guards data integrity only: linked caller, valid role, not past in Central time,
inside the published range (`min(day)..max(day)` of `schedule_days`), open, not external-covered for primary,
unlocked, distinct roles, no vacation conflict (including the day before a primary shift), each refusal with its own
SQLSTATE `CL001`-`CL009` and a token-prefixed message that part 3 surfaces verbatim (`describeDbError` passes
`ON_CALL_CONFLICT` / `TRADE_*` / `CLAIM_*` through; `shift_claimed` is in the notification `tabMap`) - and it logs
everything (`audit_log` `schedule.claim`, `notifications` `shift_claimed`) in the same transaction as the
`version + 1` write. The client never writes `schedule_days`, the audit row or the feed row for a claim itself; it
logs `schedule.claim` only with `outcome: "failed"` when the function refused. For six surgeons that is the accepted
boundary: a claim that slips past a client rule is visible in the audit log and the feed, and the scheduler corrects it
from the day editor, which is untouched. **Decided (P13R, 9/23 — the rebase onto the Prompt 12 head):** a claim sets `source = 'claim'` and no lock flag, and
the generator treats a row whose source is `claim` or `trade` (`generator.GEN_PERSON_FIXED_SOURCES` — the two
sources a surgeon writes for himself, neither path sets a lock) as **fixed in both modes exactly like a lock**: every
held role of that day stays byte-identical, counts in `diagnostics.fixedSlots`, and its rule conflicts are facts in
`diagnostics.fixedViolations` (`kept` `claim` / `trade`, 10/18) — a claim is never silently discarded by a later Generate. `manual` is not in the set:
the day editor has its own lock toggle, so an unlocked manual slot stays regenerable. **A scheduler edit of a
claimed / traded day keeps its source (P13R-2 review fix, 9/23)** while any role the day held before still has the same
holder: a note, a lock toggle, or "Assign..." on the open partner role from the board leave `source = claim` /
`trade` in place (`saveDayEdit` `keepPersonSource`), so the claimer's unlocked slot never becomes a regenerable
`manual` one behind his back; only when every held role changes hands or is cleared does the row become `manual` — the
scheduler's explicit replacement, audited (`schedule.day_edit`) and mailed (`manual_edit`) to every holder involved.
**Known limitation (row-level fixing):** `schedule_days.source` is one fact per DAY, so on a claimed day the OTHER
role is fixed too — a generated fill of the partner role (or a scheduler's later Assign there) stays put on every
later Generate, and the published row keeps `source = claim` for that generated holder. Conservative on purpose
(nothing on a claimed day moves; conflicts are facts in `fixedViolations`); role-level precision needs the claimed
role recorded (a `claimed_roles` column, or a role-suffixed source such as `claim:backup`) — a schema change, open
for Faraz. To hand a claimed day back to the generator the scheduler clears or replaces every holder on it (source
`manual`) and regenerates. Pinned in `test/generator-regression.js` (fixture `test/fixtures/claim-fixed-2026-10.json`,
plus the unlocked-partner run) and `test/open-shifts.test.js` (the SQL-to-generator contract and the `saveDayEdit`
source rule); `docs/SCHEMA-REVIEW.md` review note 5 is closed. Definition in `sql/schema.sql`
right after `apply_trade()`, applied live only through `sql/migrations/2026-09-22-claim-open-slot.sql` (never by a
git push), proven by the rolled-back `sql/probes/claim-open-slot-probe.sql` and `scripts/verify-rls.sh` section 7
(`docs/SCHEMA-REVIEW.md`).

### 16.3 The three notification paths

**The group is told** on Accept & Publish when open
slots remain (`send-notification` category `open_shifts`, honouring `schedule_updates_email`), on demand from the board
("Email the group now", logged as `openshifts.notify`), and — by the job of 16.4, active (read-only `cron.job` check 2026-09-28; first observed run 2026-09-28 12:00Z) — every **Monday 07:00 Central** (12:00 UTC: 07:00 CDT /
06:00 CST, see 16.4) while any open slot lies in
the next 30 days (`daily-reminder` mode `open-shifts`, cron job `silvis-open-shifts-weekly`, Vault secret like the
others). Reasons persisted in `call_schedule_data.data.lastGenerate` are operational wording only (anon-readable blob).

The three paths, and the message that follows a claim, in detail (Prompt 13 part 5):

1. **On Accept & Publish (5a).** The notice is a property of Accept & Publish, not of the office e-mail: Accept arms it
   once the generated days are on file; it goes out after the office publish POST succeeded (on Send), or once on Skip /
   closing the publish dialog. The client computes `openSlots` over the schedule ON FILE from today to the last
   contiguous published day; nothing goes out when the range is fully covered. Otherwise it writes one `notifications`
   row (type `open_shifts`, title = the subject `N open shifts through M/D`, `data.slots = [{ day, role }]`,
   `data.through`, `data.origin: "publish"`), then POSTs `send-notification` category `open_shifts` as a **broadcast** (no
   `targetIds`; the function resolves every linked account and gates each recipient on `schedule_updates_email`; frame
   title "Open Shifts", call to action "Open shifts"), then logs `openshifts.notify` with
   `{ count, through, origin, slots, email: "sent N" | "not enabled" | "failed" }`. The message is the Copy-list lines
   grouped under `Week of Mon M/D:` headings; the detail line is the deep link `Take this shift: <app>#openshifts`. A
   failure is reported in the Published toast and never undoes the publish; the board's button is the retry.
2. **On demand (5b).** "Email the group now" on the board (scheduler only) opens a confirm dialog with a **Preview** of
   the subject, the week-grouped list and the deep link, writes nothing until Send, then runs the same three writes with
   `origin: "board"`. The board's "last announced" column reads the most recent `open_shifts` feed row whose
   `data.slots` contains that day + role (the rows are fetched auth-only when the board opens; a fresh session reads
   `never` until the first notice).
3. **Monday cron (5c).** `daily-reminder` with body `{"mode":"open-shifts"}`, behind the same `x-cron-secret` gate and
   `dryRun` contract as the hourly reminder (an unknown mode is a 400, an absent mode is the hourly reminder, unchanged).
   It reads `schedule_days` for `[today, today+30]` in Central time, computes the open slots with the TypeScript mirror
   of `openSlots` (pinned to the same fixture by `test/open-shifts.test.js`), answers `200 { open: 0, sent: 0 }` when
   nothing is open, else e-mails every linked surgeon whose `schedule_updates_email` is not false (addresses from
   `user_profiles` via the service role, results keyed by `person_id` only) and inserts the `notifications` row
   `{ type: 'open_shifts', data: { slots, through, source: 'cron' } }` that "last announced" reads. `dryRun` composes,
   sends nothing and writes no feed row. A day WITHOUT a `schedule_days` row is never announced by the cron: it is not
   published and `claim_open_slot` refuses it. The job is `silvis-open-shifts-weekly` (16.4).
4. **After a claim (5d).** The in-app feed row (`shift_claimed`, title `<Name> took <M/D> <role>`) comes from the SQL
   function. The client then sends `send-notification` category `shift_claimed` to the scheduler(s) (roles
   `scheduler` / `admin`, looked up, never hardcoded) plus the claimer - `targetIds`, never a broadcast. The office learns
   of it through the existing weekly digest diff.

Preferences and the feed: all four categories (`open_shifts`, `shift_claimed`, alongside `schedule_published` and
`manual_edit`) ride the one preference `schedule_updates_email` ("Schedule published / changes affecting me" in
Settings); a missing preference row means on. In the feed, `open_shifts` rows show to everyone and open the Open shifts
tab when tapped (`tabMap` `open_shifts` → `openshifts`); `shift_claimed` rows reach the claimer (`data.surgeon_id`) and
the scheduler, who sees everything, and open the calendar. No message on any path carries an address, an id-plus-reason
pair or free text from the diagnostics: subjects and lines are built from `openSlotsLine` and the fixed reason
categories of 16.1 (`test/fixtures/open-shifts-email.json` pins the composition for the client and the function alike).

### 16.4 The cron job

**Status: created and active.** A read-only `cron.job` check (Cowork, 2026-09-28) lists `silvis-open-shifts-weekly` with
schedule `0 12 * * 1` beside the other three jobs (four in all); its first observed run was 2026-09-28 12:00Z (Monday
07:00 Central). When it was created is not recorded. The SQL below stays the reference (for a rebuild: `cron.unschedule`
first).

Pasted once in the SQL editor, after the secret is in Vault and `daily-reminder` is deployed (order: secret →
function → cron, so nothing ever runs ungated). `12:00 UTC` = Monday 07:00 CDT / 06:00 CST. Verbatim, as in
`edge-functions/README.md` section 4 next to the other three jobs:

```sql
select cron.schedule('silvis-open-shifts-weekly', '0 12 * * 1', $$
  select net.http_post(
    url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),
    body := '{"mode":"open-shifts"}'::jsonb);
$$);

select jobid, jobname, schedule, active from cron.job;                 -- four rows after this job (the hourly reminder, the weekly digest, silvis-offers-daily and this one); five since 2026-10-20 with silvis-east-feed-daily (jobid 8)
```

The secret is read from Vault (`vault.create_secret('<value>', 'silvis_cron_secret')` once; the other live jobs read
it the same way - the first two since 9/22, `silvis-offers-daily` since 9/23 and, since 2026-10-20, `silvis-east-feed-daily`), so `cron.job.command` holds only the lookup. Proof after the deploy: one `dryRun` POST
(`{"mode":"open-shifts","dryRun":true}`) through pg_net or curl with the 200 body quoted; the function answers
`{ open: 0, sent: 0 }` when nothing in the window is open, so the job is safe to leave running. Rotation and the
fail-closed 401 behaviour are in the README (section 4, Notes).

### 16.5 What is NOT automatic

A `git push` to `main` redeploys the PWA and nothing else. Everything below is done by hand, in this order, and each
step is proven by observing it (a real row, a quoted 200 body, a byte-diff) — never assumed:

1. **Schema:** `sql/migrations/2026-09-22-claim-open-slot.sql` pasted in the SQL editor (report-first; `sql/schema.sql`
   carries the identical text and `test/schema.test.js` pins the identity). Proven by the rolled-back
   `sql/probes/claim-open-slot-probe.sql` and `scripts/verify-rls.sh` section 7 (anon refused; the nine refusals; a
   linked surgeon's claim succeeds inside the probe and rolls back; leftover count 0).
2. **Deploys:** `send-notification` (the two new categories) and `daily-reminder` (mode `open-shifts`) redeployed with
   the Supabase CLI `--no-verify-jwt` (README section 3), the deployed source downloaded and byte-compared with the repo
   copy afterwards. A dashboard deploy would re-enable Verify JWT — always the CLI.
3. **Vault secret + cron job:** `vault.create_secret` once, then the `cron.schedule` of 16.4; `select ... from cron.job`
   must show the job. **Done:** the read-only `cron.job` check of 2026-09-28 shows four jobs, `silvis-open-shifts-weekly`
   among them, active; first observed run 2026-09-28 12:00Z. The Monday notice is a real send (README section 6) to
   every opted-in surgeon whenever anything in the next 30 days is open.
4. **Live mail on the client paths** needs step 2 plus `RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL` set by name. Until
   `send-notification` is redeployed, the live function answers `400 unknown notification type` for `open_shifts` /
   `shift_claimed`; the client treats that as `notEnabled` — an INFO toast ("the e-mail for this notice is not enabled
   yet"), never an error — and still writes the feed row and the audit row, so the in-app list is complete either way.

Nothing in Prompt 13 publishes a schedule, and no part of it sends mail on its own before steps 2–3 are done.

## 17. Offers — paint the dates you'll cover; the generator fills the gaps (Faraz 9/22 evening; Prompt 14)

**Prompt 36 (Faraz 11/22) - the next period is Jan 2027 – Apr 2027 (1/4 – Sun 4/4); the days from April 5 get their own period later.** Data and docs only - no rule, engine, schema or client change. The `call_periods` row that starts 2027-01-04 is cut back from 6/30 to **Sun 4/4** (label "Jan 2027 - Apr 2027"; the end was first set to Wed 3/31 the same day and moved before anything was run); `offers_close_at` 11/23, `publish_by` 12/7, the status, `rules_only_ids` and `offer_modes` stay. **How:** the app cannot change a period's label or dates once it is created - after Create it writes a period's row only through Close now (the status) and the painter's `set_offer_mode` (the `offer_modes` / `rules_only_ids` entries) - so the live change is one guarded SQL statement Faraz runs in the SQL editor: its checks, the one-row update and the `period.update` audit row are a single statement, as on 10/1 (`docs/SCHEMA-REVIEW.md` 2026-11-22; its read-only check query and its undo are kept with it outside the repo, with an offline test against `sql/schema.sql`). An in-app "Edit dates" was weighed and not built: it would ship new code to every user and check every refusal in the browser only, where the one statement's checks run in the database. The seed's `offerPeriods[1]` carries the cut-back row (the CLI seed apply upserts a period by `start_day` and would write 6/30 back), and the statement runs before any seed apply. **A day outside every period:** `call_offers`, `availability` and `time_off` rows belong to a period only by their dates (no foreign key), so the rows dated after 4/4 are untouched. For such a day `rules.offerState` answers null - no status, no mode, no `offered` bonus, no `not-offered` / `outside-offers`, and the generator's offers-first fill does not see it - while the offer row still reads as a dated available row (item W: `rdBuildOffers` writes every offer into `P.avail`, whatever its date). `OF003` and the painter's read-only days apply only inside a period closed by date or status, so those rows are their surgeon's to change again; the heads-ups and the roll call read an upcoming period's own range. **The next period** is New period (part 3b below): start = the day after the last period on file, Mon 4/5/2027; `groupRules.offerPeriods.lengthMonths` stays 6, and the form's 3-month preset gives 4/5 – 6/30 (close 2/22, publish by 3/8). Known edges, recorded as readings in the rules doc §8 item 31: the period ends on a Sunday, so no week or derived week is split, but April is - its first four days are generated with this period (monthly counts stay calendar months; an explicit backup target counts for the days in play, §23); the painter's footer names the current period's line under every month. **Applied** as written 2026-11-30 18:42:20Z (by Claude Code on Faraz's go - Prompt 41, ahead of the Jan 4 - Apr 4 publish; `docs/SCHEMA-REVIEW.md` 2026-11-22), and the period was marked published the same day (`docs/PUBLISH-2026-11-30.md`).

**Prompt 26 (Faraz 9/30) - the heads-up before a freeze: vacations in, painting optional** ("the generator makes most of the decisions and less work to paint"). Wording, audience and labels only - no rule, offer, period or `offer_status()` change. The cron's reminders (daily-reminder mode `offers`, 14 and 3 days before the freeze) go to **every pool surgeon** with a linked account and an e-mail (schedule updates on), **whatever their offer status**: subject "Silvis call - the <period> schedule is built from your rules on <Mon 11/23>", body "Before <freeze>, enter your vacations for <period> in the app. If there are days you'd like to work, or can't, paint them too. Otherwise there is nothing to do - the schedule follows your rules."; the **last call** (the smallest of two or more offsets - 3 days) says the same in one line with the days left; the **office coordinators** get the first one (14 days) in their own words ("when one asks you, enter it for them under Time off"). In the app the deadline notice says the same with "Enter vacations" and "Paint days (optional)" and shows to every pool surgeon on My schedule from `noticeDaysBeforeClose` (on the Calendar while urgent); the nav's count badge is gone; "not started" reads **"following your rules"** to the person and "following their rules" to the scheduler; the freeze roll call (the cron's close summary, the Periods box, Close now) lists who **painted days** and who **added vacations** (time off overlapping the period) and everyone else as following their rules - never "missing" or "never answered". The Periods "Remind" button sends the same first heads-up to any pool surgeon. Code: `helpers.js` `offerDeadlineNotices` (every pool member, a `status` per row; window and urgent unchanged), `offerHeadsUpWords` / `offerFreezeDay` (the Remind words; `edge-functions.test.js` pins them equal to the cron's first heads-up), `offerFreezeRollcall` / `offerFreezeWords` (the roll call with vacations); `edge-functions/daily-reminder/index.ts` the plain-JS `@offersMail` block (`offersReminderKind`, `offersCoordinators`, `offersHeadsUpPlan`, `offersHeadsUpText`, `offersVacationRanges`, `offersCloseSummary`) beside the unchanged `@offerTimeline-mirror`; `send-notification`'s `offers_reminder` / `offers_closed` frames ("Schedule Heads-up" / "Period Frozen") equal the cron's. Deployed 2026-10-01 04:11 UTC: `daily-reminder` v7 and `send-notification` v9 (`edge-functions/README.md` §3 - byte-identical to main 325b1e1), ahead of the first e-mail, Mon 2026-11-09 13:00 UTC (apply the period fold before it, or the heads-up names Jan 2027 only).

*Status 2026-09-23 evening (B10; supersedes the overnight status this paragraph used to carry): everything in this
section is on `main` and live. Schema: `call_periods` (incl. `offer_modes`), `call_offers`, `offer_status()`, OF001–OF003
(applied 9/22 15:15 and 9/23 07:05Z), the claim-as-offer bodies of `claim_open_slot` / `call_offers_guard` (9/23 07:05Z) and
the painter RPCs `set_offer_mode` / `save_offers` (`sql/migrations/2026-09-23-offer-mode-rpc.sql`, applied 9/23 ~18:45 UTC —
`docs/SCHEMA-REVIEW.md` carries each observed probe; `sql/schema.sql` mirrors every applied body). Data: the seed applied
through the CLI twice on 9/23 — the first period (Nov 2026 – Jan 2027, status `published` since the 9/23 publish) with its 79
seed-relayed offers and modes, and the Feb 2027 – Apr 2027 period (freeze 12/21, publish by 1/4; 9/24: Faraz moved its end from Fri 4/30 to Sun 5/2 by SQL — audit `period.update` — so the last weekend unit stays whole, and created **Jan 2027** — 1/4 – 1/31, freeze 11/23, publish by 12/7 — by SQL 9/24 (with an `audit_log` row) to fill the gap after 1/3; the seed's `offerPeriods[]` carries all three so a re-apply matches the live table - 9/30 (Faraz, six-month periods): Jan 2027 widens to **Jan 2027 – Jun 2027** (1/4 – 6/30, freeze 11/23, publish by 12/7) and Feb – Apr 2027 folds into it and is deleted; the seed carries the two periods since 9/30; the live change is docs/SCHEMA-REVIEW.md 2026-09-30 - applied by Faraz 2026-10-01 04:33:12Z, before any seed apply as required - 11/22 (Faraz, Prompt 36): that row is cut back to **Jan 2027 – Apr 2027** (1/4 – Sun 4/4; freeze 11/23 and publish by 12/7 kept) and the days from April 5 get their own period later; the seed carries the cut-back row since 11/22; the live change is docs/SCHEMA-REVIEW.md 2026-11-22 - prepared 11/22; Faraz runs it in the SQL editor, before any seed apply; see "Prompt 36" at the head of this section). App: the painter
(part 3a), the Periods section with Remind / Close now / Enter for someone / Generate this period (3b), the day editor's
offer column and My schedule's offers (3c), the period-aware Setup import dry run (item IP below), and since Prompt 16 A7 the
office's relay path ("Offers - enter for a surgeon", `source office-relay`). Functions and cron: `send-notification` v5 and
`daily-reminder` v4 deployed 9/23 ~18:50 UTC, cron job `silvis-offers-daily` (jobid 3, `0 13 * * *`) created the same minute
(`edge-functions/README.md` §3 deploy record). Still open, as listed at the end of part 3c: the publish e-mail's off-list
line from `diagnostics.offers.outsideOffers` and the period `generated` / `published` status flips from the app (today the
seed apply sets them); the `apply_trade()` offer upsert is done - revision y, applied 2026-10-20 00:41 UTC (§4.3).*
**9/23 (item IP):** the in-app Setup import's dry run is now period-aware — `pickSeedFile` plans with `importPlan(seed, { now, offerPeriods: true })` exactly as the CLI does (same Central `today`, the two authenticated-read tables unknown), displays the `call_periods` / `call_offers` legs (`seed-period-legs`) and reads the CLI's totals, while Apply of a period-carrying seed remains the CLI's (`scripts/import-seed.js --apply`); rule (review, same day): once a period is live, `docs/silvis-seed.json` is never applied in-app with its `offerPeriods` removed — the app cannot read `call_periods`, and a period-free plan re-adds the available rows the period retired (the Setup card says so) — and the "legacy plan" statements later in this section describe the state before IP.
Everything below is live; the section reads as its specification.*

Silvis is an **offers** problem where Davenport is a rules problem: the schedule has always been assembled from the
days each surgeon emails in, relayed through whoever is collecting them and retyped by the ER-panel author. From Prompt 14 the
app is where offers live. **Surgeons may enter offers for any future date, whenever they like** (`call_offers`, one row
per person and day, primary / backup / either). A **period** (code default 3 months, the data's 6 since 9/30, presets 3 / 6; `groupRules.offerPeriods`)
is the generation window: the days inside the next period **freeze six weeks before that period starts**
(`offers_close_at` = start − `closeWeeksBeforeStart` weeks, editable per period; 9/27: this line said "before the current
period ends", true only when periods run back to back), the schedule is due four weeks before
(`publish_by`), and reminders go out 14 and 3 days before the freeze (`groupRules.offerPeriods.remindDaysBeforeClose` - `[14, 3]` since Faraz's 9/30 decision, set live 9/30 20:32 CDT; `[42, 14, 3]` from 9/27 to 9/30; the built-in default is 14 and 3) to anyone with nothing entered for that period who
has not chosen **"go by my rules"** (until 9/30 - since Prompt 26 the reminders go to every pool surgeon whatever the status;
see the head of this section). Status per surgeon per period is derived, never typed: submitted / rules-only /
not started (shown since 9/30 as painted days / following their rules). A daily cron mode (`daily-reminder` mode `offers`, job `silvis-offers-daily`, Vault secret like the
others) sends the reminders and the close summary; it never generates or publishes. **Data (part 1, applied live
2026-09-22 15:15; `sql/migrations/2026-09-22-offers-periods.sql`, mirrored in `sql/schema.sql`):** `call_offers`
(`person_id`, `day`, `role_pref` primary / backup / either, operational `note`, `entered_by` = the roster id or
`scheduler`, `source` app / email-relay / import; unique per person and day) and `call_periods` (`label`, `start_day`,
`end_day`, `offers_close_at`, `publish_by`, `status` upcoming / closed / generated / published, `rules_only_ids` jsonb
array). The per-period status is `offer_status(period, person)`, never a column. Three fail-closed triggers on
`call_offers`: `OFFER_PAST` (`OF001`, before today in Central time), `OFFER_ON_VACATION` (`OF002`, inside the person's
`time_off`), `OFFER_FROZEN` (`OF003`, a non-scheduler writing or deleting inside a period whose `offers_close_at` has
passed; the scheduler may still enter a late offer). RLS is **authenticated-only** for both tables (never anon: offers
carry person ids and free text): every signed-in user reads, a surgeon writes only their own rows, scheduler/admin
any row and the periods. `call_periods.offer_modes` jsonb (`sql/migrations/2026-09-23-offer-modes.sql`; Faraz 9/22
evening) holds `{person_id: 'exhaustive' | 'preferred'}`, an absent key meaning `preferred`; the SQL side checks only
that it is an object — **applied live 2026-09-23 07:05Z** (the 9/23 audit's column probe reads it; the observed
line goes into `docs/SCHEMA-REVIEW.md` once the orchestrator pastes the probe output; it precedes the seed apply of
part 5, which writes `offer_modes`). Proof: `sql/probes/offers-probe.sql` (rolls itself back) and
`scripts/verify-rls.sh` section 8; the observed runs are in `docs/SCHEMA-REVIEW.md`.

**Part 3a — the painter (built 9/23, sub-part U3a; on `main` and live since the 9/23 merge; the rest of part 3 is below).** `OfferPainterSheet`
in `index-source.html` is a MODULE-SCOPE component (the Davenport reason: inside the app function it would remount on
every parent render and lose the draft), mounted once beside the vacation painter, outside the view conditionals. Entry
points: **My schedule → "Paint my offers"** (the scheduler's person picker turns it into "Paint offers for <name>" — the
relay path: the sheet says "as the scheduler (relayed)" and the function stamps `entered_by 'scheduler'` / `source
'email-relay'`), the nav-bar action **"Paint offers"** for any signed-in surgeon with a roster link, and the deep link
`<app>#offers` (dropped from the URL once opened, like `#openshifts`). The app reads `call_offers` / `call_periods`
through `readAuthOnlyTable` (authenticated-only tables: no fresh token = the read is skipped, never an RLS-empty `[]`
adopted), on load, on the 60-s poll and on realtime changes to either table; My schedule also shows the person's own
future offers and their status on the next period. The sheet: a vertical day list (one row per day, min 52 px,
safe-area padding), month ‹ › from the current Central month forward without limit (‹ is disabled on the current month); brushes Primary / Backup / Either /
No primary (Prompt 28) / Clear (`css.brush` + `OFFER_BRUSH` tokens in `app-styles.js`: the armed chip is a gradient with white text, which the
dark stylesheet exempts); tap = paint the armed brush, tap again with the same brush = clear; a **Range** toggle turns
taps into start / end (same day twice = one day; the hint line names the step and offers "x cancel start"); a
paste-a-date-list box reusing `suParseDateList` (rows become drafts with the armed brush, never writes). Each row shows
the drafted / saved offer as a pill, what is published that day (holders, or OPEN in red at/after today), "N others
offered", and — greyed and disabled — WHY it cannot be offered: `past`, `frozen - offers for <label> closed <date> - ask
the scheduler` (a non-scheduler inside a period whose `offers_close_at` has passed or whose status is no longer
`upcoming` — one reading, `helpers.offerPeriodOpen`, shared with the period box; the scheduler is never frozen, like
OF003), and every **obligation** `rules.eligibility(ctx, day, role, id, { claim: true })` reports for BOTH roles,
classified by `helpers.offerDayWhy` (`OFFER_BLOCK_WORDS`: time-off, day-before-vacation, east-busy, east-forecast-busy,
derived-lock / derived-lock-held, outside-window, holiday-opt-out, backup-opt-out, inactive, **and the person's own
dated rows** unavailable-row / no-backup-row / backup-only-row — `rules.js` keeps those hard whatever an offer says, an
offer only adds a dated *available* bit and never clears a dated statement, so the painter greys them with "ask the
scheduler to change that row first" rather than promising a lift it cannot deliver; 9/23 review). ⟶ Prompt 28 (10/1): own
`backup_only` rows are no longer an obligation grey in the painter - they are the **No primary** state (below);
unavailable / no-backup rows still grey. Blocked in one role
only = paintable in the other ("backup only - East busy"). The **weekday-pattern family** (`OFFER_CONFIRM_WORDS`:
hard-never-weekday, weekday-not-allowed, recurring-unavailable, not-recurring-available, weekday-pattern,
weekend-block-only, day-before-aledo, whitelist-month, outside-available-weeks) never greys: painting such a day asks
once per batch ("Tuesday 11/3 is normally not one of your primary call days (never a call day by your rules) - offer it
anyway?") because the saved offer is a dated row that lifts the pattern (item W); obligations are never liftable here.
11/2 (Faraz: "fix it"): `eligibility()` returns at the first layer that fails, so a role whose hard list carried only what the painter
lifts - a code of that family, or (Prompt 28) the person's own single-day **No primary** row, filtered before `offerDayWhy` - is
asked again with `{ claim: true, assumeOffer: true, allHard: true }` (as if offered - the same hard list a saved offer gives, data-layer
U3a -, and every layer) and `helpers.offerWhyIfOffered` makes a block behind it the role's block before anything is painted: a
colleague's derived East week (derived-lock-held, worded "a colleague's East/Silvis week" - it read "your") blocked that role only
after the save before (time travel to 1/4/2027: Khan's Tue 2/2 behind Fierce's derived week), and a No primary day in front of such a
week read free for primary until a Primary / Either paint lifted the mark and saved (the fix's leftover, closed the same evening -
data-layer U3b). `assumeOffer` gives the same HARD list as a saved offer (U3a; the review compared 61,200 cases over ten states); the
soft 'offered' term follows only for a surgeon already submitted for the period. **`opts.allHard`** (rules.js, 11/2 evening) is the
engine's side of it: without it `eligibility()` returns at the first layer that fails (static; the derived locks / the other role;
caps, runs and the shape rules) - the generator, the regression and the publish preflight keep that flow byte for byte; with it
every layer runs and `hard` lists each failed rule in layer order (hard[0] unchanged; an import holder's `conflicts` likewise;
ok / lockHolder / the glosses as before; a derived-lock holder blocked by his static layer still stops there). The surfaces that
name reasons to a person all ask for it now and name them all: the day editor's *Not eligible* line (each gloss on its own code),
its Override panel and the `schedule.override` / `schedule.day_edit` audit rows ("despite a, b, c"; `scripts/day-edit.js` the same),
the trade words (`tradeReasonText`: the Blocked / Can't accept toasts, the card's boxes, the scheduler's confirms) and the board's
disabled Take (`takeTitle` / `ob-take-why`) and claim-gate toast - the last three through the App's `reasonsText`, every reason
through `eastMaskedReasons` (the East ones collapse into one "not available" for everyone but the scheduler) and `reasonLabel`,
joined with "; ". The editor's option text and the trade card's greyed option keep the first code (a select stays short).
Every other hard reason (caps, runs, a lock, the other role, `not-offered` — hence `{ claim: true }`) is the generator's
business and neither greys nor asks. `test/data-layer.test.js` section F checks every code in `rules.HARD_REASONS` is
classified on purpose **and proves the split from a real seed ctx**: every confirm code the first period raises (seven)
vanishes once the offer is saved, the three dated-row codes survive it. The **Clear** brush is the one brush that may
reach a greyed row: a SAVED offer under a later obligation (a vacation entered over it) stays tappable for Clear and a
range with Clear armed takes such rows back, while past and frozen rows are skipped and named (the delete guard would
refuse them with OF003 and fail the whole batch). Header counts: primary / backup / either offered in the shown month
(draft applied) and the days offered in the next period against `monthlyCapFor(ctx, id).primary`. **Save = ONE
request** — `POST rpc/save_offers(p_person, p_rows, p_clear, p_period, p_mode)` with the diff
`helpers.offersDraftDiff(saved, draft)` computes (insert + update as upserts, delete as clears, no-ops dropped,
malformed days refused client-side) **and, when the same Save changed the toggle, the period id + mode** — a `security
invoker` function (`sql/migrations/2026-09-23-offer-mode-rpc.sql`, **not yet applied live as of 9/23** - until then Save
answers `404 PGRST202` and the sheet keeps the draft; probe `sql/probes/offer-rpcs-probe.sql`, cases A..K-anon + L / M)
that upserts and deletes in one transaction as the caller, so RLS and OF001–OF003 apply per row, then runs
`set_offer_mode` **inside that transaction** when `p_mode` is given, so a refused mode rolls the rows back too — days +
mode are one commit or nothing (the 9/23 review's finding; two requests could not promise that). A repaint that sends
no note keeps the row's note (`coalesce(excluded.note, call_offers.note)`: the importer's `seed: <tag>` and the relay's
e-mail date survive a role change). `entered_by` / `source` come from the caller identity, never from the client. A
mode-only save (the toggle alone, "Go by my rules") is one `POST rpc/set_offer_mode(p_period, p_mode, p_person)` — a
`security definer` function because a surgeon cannot write `call_periods`: it writes that one person's key only
(`exhaustive` / `preferred` → `offer_modes[person]` and off `rules_only_ids`; `rules_only` → on `rules_only_ids`, key
dropped, refused with OM006 while the person has offers inside the period), refuses a non-scheduler after the close
(OM005) or naming someone else (OM002). Then **ONE audit row `offers.save`** (`detail.count`, `inserted` / `updated` /
`deleted`, `period_id`, `period`, `mode`). A draft that turned into nothing to write (equalised by a reload from another
device) is dropped with "Already saved - nothing to write" — no request, no audit row. A failed batch shows "Nothing
was saved" naming every pending entry with the database's token verbatim (`describeDbError` now shows `OFFER_*`,
`OFFERS_*`, `MODE_*`), keeps the draft and the unsaved count; Discard and Close confirm on a dirty draft; the saved
note clears after 3 s. The period box speaks to `helpers.offerNextPeriod`: **the earliest period still OPEN for offers**
(status `upcoming`, `offers_close_at` after today), falling back to the running frozen one only when nothing is open —
so from the freeze (10/2) the sheet targets the next period as soon as part 3b creates it, and until then a
non-scheduler sees the frozen one **read-only** ("Offers for <label> closed 10/2 - ask the scheduler for a late
change", no toggle, no "Go by my rules"; the scheduler keeps both, as OM005 lets him). On the phone the box is **one
summary line** by default (`<label> - freezes 10/2 - nothing yet - preferred days`, beside "Paste dates" and "My
rules"), so the day list keeps at least 45 % of a 390 x 844 viewport (the smoke measures it); **Change** expands the
toggle **"Only these days"** / **"These are my preferred days - use my rules to fill gaps"** (default) with one
explaining line and **"Go by my rules for <label>"** (shown until the person has offers inside the period; its confirm
speaks that person's rules in words from `surgeonRules` — `helpers.offerRulesWords`, data-driven, no name branch; its
never-on notice sentence says "allowed further ahead" only where no other day rule of a covered role closes the day and
names the roles the engine applies - `helpers.suHnOtherDayRules`, the predicate the Setup summary's notice clause reads,
10/1 follow-ups); a
dirty mode keeps the box open, a Save or Discard folds it. A rules-only surgeon who paints a day inside the period
comes off the list by that save (the derived status would contradict it otherwise). Smoke (`test/ui/smoke.mjs`, both
themes, 390 px + 1180): paint five days with three brushes including a range, the Tue/Thu confirmation counted once
per batch, "1 other offered", the header counts, the list height, Change + the toggle, a forced OF002 failure (one
attempt, nothing else written, every entry named, draft kept), the real Save = exactly one `save_offers` carrying
`p_mode` + one `offers.save` audit and **no** `set_offer_mode`, rows read back saved, the box folded, the note
clearing, tap-again = "will clear", Close confirming, the scheduler's relay for Fierce with Change → "Go by my rules"
(one mode call, one audit), dark at both widths; screenshots `offers-greyed-390.png`, `offers-armed-390.png`,
`offers-range-390.png`, `offers-saved-390.png`, `offers-desktop.png`, `offers-desktop-dark.png`, `offers-390-dark.png`.

**No primary (Prompt 28, 10/1 - Faraz: "I do want them to be able to do that").** Burchett's e-mail of 10/1 asked to be
blocked out for primary on his Jackson County days while still covering backup; the painter's fifth brush **No primary**
(`ofp-brush-noprimary`, the purple `OFFER_BRUSH.noprimary` token) gives every surgeon that: not on primary that day, backup
is fine. **Storage:** one `availability` row per day, kind `backup_only`, role `any`, note NULL (no reason in an
anon-readable table) - the engine already reads it (`rules.js`: primary hard `backup-only-row`, backup available, which also
lifts the weekday-pattern family for backup that day). The rows are written only through the one Save: `rpc/save_offers`
carries `p_np_add` / `p_np_clear` (days) **only when non-empty** - so an offers-only Save keeps the five keys the pre-apply
function knows and keeps working before the apply and after a rollback, while a No primary Save before the apply fails
loudly ("nothing was saved", draft kept) - and the function hands them to the security-definer `save_no_primary` inside its
transaction (section 4.3; a surgeon cannot write `availability` under RLS). That is why the client ships only after the
apply (applied 2026-10-02 12:05 UTC - section 4.3). **What the painter shows:** the person's own SINGLE-day `backup_only` rows of any source (the app's, Setup's - e.g.
Burchett's 13 Jackson County days entered by Cowork - or the seed's) are his **No primary** days, editable here; a
multi-day `backup_only` row (a range the scheduler entered in Setup) reads **"No primary (set by the scheduler)"**
(`NO_PRIMARY_RANGE_WORDS`) on each of its days, dashed, and stays read-only (the database never splits it, NP007); the
painter receives `availabilityRows` at its one mount (no new read) and filters `backup-only-row` out of the PRIMARY hard
list before `offerDayWhy` (`OFFER_BLOCK_WORDS` unchanged for other readers). **The brushes**
(`helpers.offerPaintCell(cell, brush, { single })`, first matching rule wins): No primary on a day with a Primary or
Either offer **replaces** the offer (the hint adds "No primary replaced the offer on N day(s)"), a Backup offer **stays**
beside it (backup preferred that day); Primary or Either on a No primary day **lifts** it after **one question per batch**
("Tuesday 1/12 is marked No primary - offer primary there and lift it?" / "N of these days are marked No primary (...) -
offer ... there and lift the block?"; declined days are left out, "N No primary day(s) left out"); Backup leaves the mark
alone; **Clear** takes back both; a single tap with No primary on a marked day takes it back; **Range** and **Paste dates**
take the brush like the others (a batch over an already-marked day changes nothing). Greyed for No primary: past, frozen
(not for the scheduler, as OF003), both roles blocked, and **a day he holds as primary** on the saved schedule ("you hold
primary that day - trade it first", `NO_PRIMARY_HELD_WORDS`, NP008) - the row's `data-np-why` names it while the brush is
armed. A legend (`ofp-legend`, only while the brush is armed) and the hint ("Tap a day to mark yourself No primary (backup
is still fine); tap again to take it back.") explain it - review 10/1: when the shown month holds a day of a period the person
runs as "Only these days" (exhaustive; the sheet's own period reads the drafted mode) a No primary day is not an offer there, so
the legend (`data-exh="1"`), the hint and the "replaced the offer" note say paint Backup too instead; each row carries `data-noprimary` own / range, `data-np-draft`
add / clear and the pill `ofp-np-pill` ("No primary", "No primary (set by the scheduler)", "will lift No primary");
`data-state` keeps meaning the OFFER (a saved No primary day with no offer reads `free`); the header adds "N no primary"
(`data-month-noprimary`). A No primary day is not an offer: the period count, the derived status and "Go by my rules" keep
reading offers only. **The audit:** the one `offers.save` row's summary names the days through
`helpers.offersAuditSummary` - "Burchett: no primary on 1/6, 1/15" or "Burchett: 2 offer change(s); no primary on 1/6; no
primary lifted on 2/3 (Jan 2027 - Jun 2027)" - byte-for-byte the old text when no No primary day changed; the detail
carries `np_add` / `np_clear` (days only). A refusal (`NO_PRIMARY_*`, NP001-NP009) is shown in the error box without its
token (`helpers.noPrimaryErrorWords`; `describeDbError` passes `NO_PRIMARY_[A-Z_]+` verbatim). Helpers: `noPrimaryDays`,
`offerPaintCell`, `noPrimaryDraftDiff`, `offersAuditSummary`, `noPrimaryErrorWords`, `NO_PRIMARY_RANGE_WORDS`,
`NO_PRIMARY_HELD_WORDS`. Tests: `test/offers.test.js` section F (every brush rule - replace, keep Backup, lift, clear, the
read-only range, past / frozen / held primary - the draft diff, the four audit texts, the error words, the engine's reading
of the row), `test/data-layer.test.js` [P28] (the source pins and `commitOffersPaint` evaluated: five keys for an
offers-only Save, ONE request carrying the days, the audit text, a refusal shown verbatim; and the cross-check against
the migration - the body's keys are its `save_offers` parameters, every `NO_PRIMARY_` raise with its NP code reaches the
error box, the smoke mock mirrors its texts and return keys), and the smoke step "No primary
(s2)" (a surgeon page as Burchett marks two days, saves - ONE `save_offers` with `p_np_add` - reloads, the lift question
once for two days, clears one; screenshot `no-primary-390.png`). Setup > Availability statements is unchanged.

**The scheduler's side — Periods (part 3b, U3b, 9/23):** Setup → Generate grows a **Periods** section above the
Generate panel (`PeriodsSection`, module scope, behind the Setup view's scheduler gate; RLS on `call_periods` is
scheduler-only as well). **New period** opens a form pre-filled from the presets in `groupRules.offerPeriods`
(`presets` 3 / 6 as buttons; `helpers.offerTimeline` fills end = the last day of the Nth calendar month, extended to
the following Sunday from a Friday or Saturday, offers close = start − `closeWeeksBeforeStart` weeks, publish by =
start − `publishWeeksBeforeStart` weeks, label "Jan 2027 - Mar 2027"); the start defaults to the day after the last
period on file; every date stays editable per period (a preset click refills every date from the rules; a changed
Start re-derives only the fields the scheduler has not edited by hand, so a hand-set close date or label survives a
nudged start), and the form refuses — before any request — a close after the start (the DB check), a duplicate
start (the unique index) and an overlap with an existing period, and warns when the close has already passed. The
draft is `CallSchedule` state (`prdDraft`, like `genOpts`), so collapsing the Generate card or changing tabs keeps a
half-filled form. **Create** = ONE `POST call_periods` with `Prefer: return=representation` through
`dbAuthHeaders()`, status `upcoming`, empty `rules_only_ids` / `offer_modes`; a 2xx that returns no row (an RLS no-op)
is a failure, and only after the row comes back does the client write ONE audit row **`period.create`**. Each period
renders as a box: label, range, a status pill (upcoming / upcoming − frozen once `offers_close_at` ≤ today / closed /
generated / published), "offers close … publish by …" with the days to go, and a **per-surgeon table** derived on
the spot through `helpers.offerRollcall` over `helpers.offerPoolIds` (active, non-outside roster entries): *submitted
N days* (title = primary / backup / either breakdown), *rules only*, *not started*, and the mode (*only these days* /
*preferred days* / *preferred days (default)*; "-" for rules-only). Per row: **Remind** — on `not_started` rows of a
still-open upcoming period only; ONE `send-notification` call, category `offers_reminder`, `targetIds` [that person],
the words composed by the client exactly like the morning run's (`buildOffersReminder`: "Your dates for <label> (<start>
to <end>) freeze on <date> (in N days) - paint them in the app or choose 'go by my rules'…", `detail` = the `#offers`
deep link; the dates spelled as the cron spells them — `prdDayWords` mirrors `fmtDay`, "Friday, Oct 2" — so a surgeon
who gets both notes reads one spelling); the server honours `schedule_updates_email` and the client already greys the button when the loaded
preference says off; the row then reads "reminded <time>" / "e-mail off - not sent" / "no linked e-mail - not sent";
nothing else is written. **Enter for <name>** opens the offer painter as that surgeon, targeted at that period (the
sheet's new `preferPeriodId`: its period box, toggle and counts speak to it and it opens on the period's first month);
`entered_by 'scheduler'` / `source 'email-relay'` are stamped by `save_offers` from the caller identity — the client
sends neither. The scheduler's own row reads **Paint my offers** instead (his own offers: `entered_by` him, `source
'app'`, exactly as My Schedule's button). **Close now** = the freeze, early: a confirm that names the standing (who has how many days, who goes by
the rules, who has nothing), then ONE compare-and-swap `PATCH call_periods?id=eq.<id>&status=eq.upcoming` to `closed`
with `return=representation` — zero rows back means the morning run or another scheduler got there first (or the
account cannot write periods) and is reported, never audited; one row back → ONE audit row **`period.close`** (`by
scheduler`, the roll call in the detail). The two closers therefore meet on the same flip and only one of them logs
it. **Generate this period** = the existing preview flow (`runGenerate`) with the range set to the period — same
options, confirmations, snapshot and CAS writes, Accept & Publish below it unchanged. Until `offerRows` /
`periodRows` enter `ctxInputs` (below) this places **by the standing rules**, not offers-first, and the section says
so where the scheduler reads it (the intro paragraph, the Close-now toast, the button's title); a data-layer pin
trips when the wiring lands so the copy is rewritten with it. The section paints its own text in the muted token the
dark sheet remaps (`PRD_MUTED` = `#5B6B82` → `#9FB0C8`); only the status pill, which keeps its own light background,
uses an unmapped grey. Smoke (`test/ui/smoke.mjs`, Setup section, both themes, 1180 + 390): the seed period's table
equals the harness's own restatement of `offer_status()` over its stores, Remind on the not-started rows only while
open, the scheduler's own row 'Paint my offers' and the others 'Enter for <name>'; Remind on one = exactly one
`send-notification offers_reminder` with the cron's subject and date spelling and nothing else; a start inside the
seed period refused with zero writes; the 3-month preset's four dates and label equal the harness's date maths; a
hand-set close survives a nudged Start while publish re-derives, the draft survives the card collapsing and
reopening, a preset click refills every date; Create = one POST + one `period.create`; Close
now dismissed = zero writes, confirmed = one CAS PATCH + one `period.close`, the box closed with no Remind / Close
now; Enter for Acton opens the relayed painter targeted at the seed period on its first month; Generate this period
runs the existing flow over the period with no writes; screenshots `periods-desktop.png`, `periods-390.png`,
`periods-desktop-dark.png`, `periods-390-dark.png`.

**What part 3b left for later, and where each item stands (B10, 9/23 evening):** the wiring of `offerRows` /
`periodRows` into `ctxInputs` → `buildContext` (`offers`, `periods`) — done in part 3c below (the painter and the Periods
sub-part had deliberately not done it, because the moment offers reach the ctx an exhaustive surgeon's `not-offered`
becomes live in the day editor, the generator and the trade path, and the trade path had to take the claim reading
first); the in-app Setup import planning with `importPlan(seed, { now, offerPeriods: true })` and refusing Apply for a
seed that carries periods — done (item IP, top of this section); the day editor's "offered primary / either / backup —
rules — not offered" line per candidate — done (3c). The two RPCs are mirrored byte for byte into `sql/schema.sql`,
pinned by `test/schema.test.js` and recorded in `docs/SCHEMA-REVIEW.md` with the observed probe of the 9/23 ~18:45 UTC
apply. Still open: the publish e-mail line from `diagnostics.offers.outsideOffers`, and the period's `generated` /
`published` status flips from the app (today the seed apply carries a status; proposed: Accept & Publish marks the
periods its range covers `published`).

**Part 3c — the wiring, the day editor and My schedule (U3c, 9/23):** `offerRows` / `periodRows` now enter `ctxInputs` as `offers` / `periods` (the one site; `[]` for an anon or token-less reader, so public mode is never offers-governed), which makes "Generate this period" offers-first and an exhaustive surgeon's `not-offered` live in the day editor; the board gate and `tradeEligibility` pass `{ claim: true }` (a claim or a trade acceptance is an offer made on the spot — the hard reason is skipped, the soft `outside-offers` still surfaces; `apply_trade()` did not yet write the offer row — done 10/20: revision y (applied 2026-10-20 00:41 UTC, §4.3) writes it for a receiver who agreed himself (for a return leg, both surgeons did) and is submitted in the day's period); the day editor shows, per role block, `Offers (<period label>): <name> - offered primary | backup | either / offered <x> only, not <role> - … / not offered - only these days: ineligible | preferred days: penalty / rules (chose go by my rules | nothing entered)` (`offerCandidateWords`, module scope, from `rules.offerState` on the draft ctx; an eligible dropdown option carries the short tag; `REASON_WORDS` glosses the hard `not-offered`, `softTag` the two soft reasons); My schedule marks each upcoming assignment inside a period the person submitted for `offered` / `offered P|B only` (the other role) / `not offered` and each My-offers pill `(placed)` when the day is already held. Review fixes (9/23): offers-first is only claimed when the two tables were actually read — `offersLoad` records ok / skipped / failed per table and `offersLoadVerdict` (module scope) makes `runGenerate` refuse before the first successful read of both (a token-less scheduler cannot preview a rules-only schedule under offers-first copy) and stamp `previewGen.offersStale` (red warning in the preview header, forced confirm on Accept & Publish) when a later refresh was skipped; the editor's Offers line lists an inactive surgeon only while he holds the draft's slot. Still ahead from the list above (the in-app Setup import switch landed as item IP): the publish e-mail line, the `generated` / `published` status flips, and the `apply_trade()` offer upsert (done: revision y, applied 2026-10-20 00:41 UTC, §4.3).

**Eligibility is offers-first, at the hardness each surgeon chooses (built in Prompt 14 P2, 9/23):** `rules.buildContext`
takes two more inputs, `offers` (`call_offers` rows) and `periods` (`call_periods` rows with `rules_only_ids` and
`offer_modes`), and derives per surgeon per period the same status SQL `offer_status()` gives — submitted (one or more
offers inside the period), else rules-only (listed), else not started — and the mode, `offer_modes[id]` or `preferred`.
Inside a period a submitted surgeon is offers-governed: in **exhaustive** mode ("only these days") every day/role he
did not offer is the hard `not-offered` (`either` covers both roles); in **preferred** mode (the default, "my
preferred days; use my rules to fill gaps") an offered day carries the soft `offered` bonus (`-weights.offerBonus`, 6)
and any other day is eligible under his ordinary rules with the soft `outside-offers` penalty (`+weights.outsideOffers`,
6) — since B10 (9/23, rules doc §6) **only in a calendar month where he offered at least one day of that period** (`P.offerMonths`, keyed per period — an offer after the period's end or in the next period never switches a month on for this one);
in a month he did not paint at all he competes on the equal share like a rules-only colleague, while his status stays
submitted period-wide and `diagnostics.offers.outsideOffers` still lists every off-list placement — both weights
Setup-editable like the others (`outside-offers` is also carried on an exhaustive surgeon's claim result in any month,
where `not-offered` is skipped, so the board can name the day as outside his offers). Every offer is folded into the same dated-row map the availability
rows feed, so it is a dated row in item W's sense: it lifts the weekday-pattern family (hardNeverWeekdays included)
for that date and role and never an obligation — vacations and the trailing edge, East busy / forecast / standing days,
derived-week locks, windows, backupOptOut, caps, runs, the other role all still apply on an offered day. The dated
lists (`whitelist-month`, `outside-available-weeks`) are set aside for a submitted **exhaustive** surgeon inside the
period (`listsAside` — his `not-offered` governs every day he did not paint) and **stand** for a preferred one (Faraz
10/18, "List always stands": painting only adds days — an offer, a dated row, lifts them on its own date and role; from
9/23 being submitted set them aside in both modes, so nothing held a preferred weeks-list surgeon to his weeks — rules doc §8);
rules-only and silent surgeons, and every day outside a period, get today's rules
byte for byte (the whole regression runs unchanged with `periods: []`). This is the answer to the Tue/Thu gap (rules
doc §8 item 15): Acton's and Philip's rules allow those days even when their painting does not name them — since 10/18
not a day a dated list of theirs excludes (Philip's weeks) unless they painted it. A Prompt 13
claim is an offer made on the spot: `eligibility(ctx, day, role, id, { claim: true })` skips the exhaustive
`not-offered` and — for a surgeon submitted for the period, either mode — his dated lists (Faraz 10/18, "taking it
counts as painting it"; the trade paths pass the same flag; a surgeon who never painted keeps his lists on claims), and
`claim_open_slot()` writes the `call_offers` row (`sql/migrations/2026-09-23-claim-offer.sql`,
applied after the open-shifts branch; the freeze guard yields to a claim in progress, transaction-locally) — except
for a claimer listed in the period's `rules_only_ids`: he chose "go by my rules", one offer row would flip his derived
status to submitted for the whole period, so his claim is recorded in `schedule_days` and the audit row (`detail.offer
= false`) only; a surgeon with nothing entered does get the row and becomes submitted (preferred) by it. **Trades
(review 9/23; settled by part 3c):** the trade path (`tradeEligibility` / `tradeEligibilityOver` in `index-source.html`)
passes `{ claim: true }` — a trade acceptance is an offer made on the spot, the same reading as a claim — so an
exhaustive surgeon can be traded onto a non-offered day and, since 10/18, any submitted surgeon onto a day his dated
list excludes (read as if his lists did not exist — `claimHard`, his recurring whitelist included). Since revision y
(`sql/migrations/2026-10-18-trade-offer.sql`, applied 2026-10-20 00:41 UTC; §4.3) `apply_trade` writes the receiver's row the way a
claim does when he agreed to the trade himself (the consent stamps `proposed_by` / `accepted_by`; a return leg only when both
surgeons agreed themselves - the giver proposed the trade and the other accepted it) and is already submitted in the day's period,
so his traded day reads offered; a leg it writes no row for (one the scheduler accepted for the receiver, the return leg of a trade
the scheduler proposed for the giver, a past day, a receiver in the period's `rules_only_ids`, a primary leg onto his No primary day,
a trade accepted before the apply) still reads as a conflict on his held slot (the day editor names it; Generate keeps it and lists
it under `fixedViolations`). An outside surgeon gets no row either, but his held slot is judged on the slot's facts only and never
reads as a conflict. A claim records its offer, so a claimed day does not
— except for a claimer listed in the period's `rules_only_ids` (submitted only by an offer of his elsewhere in the
period): `claim_open_slot` writes no row for him, so his claimed day off his list can show the same conflict. The painter consults `eligibility` with the same flag: a day
his dated list excludes asks one confirmation ("outside your listed weeks") while he has not painted the period yet,
and none once he is submitted (as before 10/18). The generator adds order and one fairness rule: after locks, holiday units and derived weeks, the
day and weekend units an eligible surgeon offered are filled before the rest (`genOfferedUnits` / `genOrder`), so a
surgeon's offered days are placed before his own non-offered placements can consume his caps or runs; the bonus
already makes an offered candidate beat a rules-only candidate for the same slot; and **the bonus stops at the share**
(`genOfferTaper` in every candidate score and `genTaperSoftList` in the evaluation): once a placement no longer brings
him towards his target for the role and month, the offered term reads `-weights.offerBonusOverShare` (seed 0; 6 =
the untapered reading), so a surgeon who paints the whole month ends the month at his share within
`smoothingTolerance` and the rest goes to the colleagues below theirs — an offer is not a demand (review 9/23
measured Acton offering every November day, seeds 1–3: 12 primaries / 5 backups against targets of 8 / 3 before the
taper, 11 / 10 / 9 primaries and 3 backups after it — his eight primary locks already equal his target and November's
open primaries exceed the sum of everyone's targets, so every over-share day of his is one no colleague below his own
share could take, which is the invariant the regression pins; caps stay hard; a surgeon with no target — a windows
surgeon — is never tapered). ⟶ **Painting fix B (Faraz 10/18; Prompt 32 step 5 (b)) — the taper's mirror:** a
preferred colleague's `outside-offers` term is **waived while the placement still brings him towards his share** and
stands beyond it. Same capacity (`genOfferCapacity`: `ceil(T − 0.5)` − his count — **every day he holds** in the month
and role), consumed in **one order in the fill and the evaluation: his days that carry neither term first** (a day of the
month in a period he is not submitted for or did not paint that month in, or in no period — a month split by a period
boundary: January 2027, the first period ending Sun 1/3; `helpers.offerTimeline` moves a Friday / Saturday end to the
Sunday, so the shape recurs), **then his offered days, then his outside days**: in the fill `genOfferTaper` takes the
placement's own neither-term days off the capacity, tapers its offered days beyond what is left and subtracts
`weights.outsideOffers` for each outside day within what the offered days then leave; in the evaluation `genTaperSoftList`
starts from the lock-only count (`G.base`), takes off his generated neither-term days and then his generated offered slots
(`genPlacedKinds` — read from the schedule by `rules.offeredOn` / `rules.outsideOffersOn`, whatever their dates and
whatever the weights, so the order holds with the taper switched off too), re-labels or drops the offered bonuses beyond
what the neither-term days leave, and drops the `outside-offers` terms of his first outside days (date order) within the
remainder — a zero-weight term never stays in the list (review 10/18 round 2: the evaluation used to measure the capacity
on the lock-only schedule and take off only his offered days, so in a split month it waived terms — and kept bonuses —
for a surgeon already past his share; `test/painting.test.js` splitInput pins the January shape). The days in scope come from **`rules.outsideOffersOn(ctx, day,
role, id)`**, the ONE reading of B10's per-month scope (preferred, submitted, a month he painted in, the role not offered
that day) — `rdStatic`'s soft push reads it for its preferred leg too, so the rule and the waiver cannot drift; the
generator never reads `P.offerMonths` itself (its browser rules API lists the helper). Exhaustive is untouched (the
helper answers false; its claim-result term is never waived); a surgeon with no target for the role is neither tapered
nor waived; `eligibility()` itself always carries the term (the day editor and the board still read "preferred days:
penalty"). Why: before it a full painter kept winning placements up to about share + 3 against a partial painter
(the +6 never stopped; smoothing tolerance 2 < 6 never moved them back). Measured on the painting fixture (§23): p1 / p2
99 / 100 and 99 / 99 primaries / backups over 16 months (were 110 / 123 and 111 / 122), max weighted excess +1.2 / +0.7
(were +2.6 / +2.6), every surgeon within share + 1 per role; both controls unchanged. `diagnostics.offers`
= the periods touching the range, `byPerson[id] = { status, mode, offered, placed, unplaced: [{ day, role, reason,
holidayUnit }] }` (unplaced offers carry the slot's reason — `slot-locked:<id>`, `holds-other-role`, `held-by:<id>`…;
on a holiday-unit day the cause, `holiday-unit:<name> <day> <reason>`, the unit's other day he fails, because one
holder covers every unit day), and `outsideOffers = [{ day, role, id }]`
(every generated placement of a submitted surgeon on a day he did not list — the report the publish e-mail of part 4/6
is to read, "you were placed on 11/5, a day you did not list — trade if needed"; that e-mail line is **not built yet**
(still open, listed at the end of part 3c above) — no e-mail names these days today; a REPORT built from the schedule,
not from the soft list: since fix B it still lists every such placement, its term waived below his share or standing
beyond it; the Generate preview renders it as "Placed outside painted days" (GenDiagnostics, `gen-outside-offers`; review
10/18 round 2 — the soft-penalty list there shows only the standing terms), and My schedule tags each such published day
`not offered`); an open slot inside a period carries
`offered` (who offered it) and the note "no offer and no rule allows it" when nobody did. Helpers own the period
maths (`periodFor`, `offerStatus` mirroring the SQL, `offerTimeline` from `groupRules.offerPeriods`: close = start −
6 weeks, publish by = start − 4 weeks, reminders 14 and 3 days before the close (the built-in default; the seed carries [14, 3] since 9/30 - [42, 14, 3] from 9/27; `lengthMonths` 6 since 9/30), end = the last day of the Nth month
extended to a Sunday like the Generate presets). The ER-panel author's Word document is **retired at go-live** (Faraz 9/22
evening): the app is the source of truth; the ER-panel author keeps a viewer account, the weekly office digest and the ER Call Panels
export for a paper copy. Published assignments remain locks. Proof: `test/rules.test.js` and
`test/generator-regression.js` Prompt 14 P2 blocks (the real November lists as offers,
`test/fixtures/offers-2026-11.json`), `test/offers.test.js` (period maths, SQL parity, seed and migration pins).

**The first period, through the importer — one mechanism (part 5, built 9/23).** The dated lists that reach the
first period do so as `call_offers` rows planned by `importer.js` from `docs/silvis-seed.json`, never by hand. The
seed carries `offerPeriods[]` — Nov 2026 – Jan 2027 = 2026-11-02 .. 2027-01-03 (the milestone range), `offersCloseAt`
2026-10-02 set by hand (the computed date is past; Faraz may rename it), `publishBy` 2026-10-05, `status upcoming`,
`rulesOnly` Khan + Sarkar, `offerModes` Burchett + Philip **exhaustive**, Acton + Fierce **preferred** — and, per surgeon,
`offerSources` tags on the lists that *are* the offers: Burchett's `explicitAvailable` November (role-keyed, his 9/17
email) and December (plain, the 9/17 thread), Acton's relayed November days under a new `offeredDays['2026-11']` (not
`explicitAvailable`, whose key alone would re-govern November — Prompt 12 Y), Philip's `availableWeeks` (his 9/20
email). Burchett's and Acton's **October** lists are not tagged: October precedes the first period and stays a dated
availability list. Fierce has no dated single day inside the period in the seed (10/12 is October; his 11/9–11/16
backup rows are his derived week plus Faraz's 11/16 decision, locks), so he reads *not started* until he paints
(seed open question 16). `importPlan(seed, { offerPeriods: true })` — **opt-in; the CLI always passes it, the in-app
Setup import does not until part 3** (it applies availability / time_off / schedule_days only and cannot write
offers, so a period-aware default there would retire a whitelist without writing the offers) — plans one `call_periods`
row (upsert by `start_day`; the seed owns label, dates, `rules_only_ids` and its `offer_modes` keys, merged so app-set
modes for others stay; the seed's `status` advances the live row one way — upcoming < closed < generated < published — and never moves it back, so the 9/23 `published` of the first period reaches its row while a stale seed `upcoming` cannot reopen a period the cron or the app closed; PD 9/23, before it status was written on insert only) and the `call_offers` rows: one
per listed day inside the period **on or after today in America/Chicago** (the trigger refuses a past day, OF001);
`role_pref` from the list's role, a plain list = `either` (an optional `rolePref` on the tag overrides it); a day
inside the person's seed vacation is skipped and listed (OF002 would refuse it); a day that is already locked stays an
offer (Burchett's superseded 11/9, 11/14–16 backups and 11/25 primary, Acton's 11/5 backup — they come back as unplaced
offers, the record stays honest); `entered_by 'scheduler'`, `source 'email-relay'`, `note 'seed: <tag>'`. That note
shape plus source and `entered_by` is the seed's ownership mark (as `schedule_days` notes carry `seed: <source>`):
stale seed-owned offers are deleted set-based for days on/after today only, and an offer entered or relayed **in the
app** is never updated or deleted (a planned row over the surgeon's own entry reads *blocked* in the diff). For a
surgeon so *submitted* in **exhaustive** mode the importer writes **no `available` row** for a day inside the period and
**no `explicitListMonths` entry** for a month overlapping it (since 10/18 only exhaustive — in a preferred period both
stay beside his offers, Faraz "List always stands"; Burchett, exhaustive: his blob entry becomes October only; his statement
lists stay in the blob as data); `unavailable` / `no_backup` / `backup_only` rows and everything outside the period
are unchanged, row for row. The per-surgeon status the dry run prints (`surgeon | status | mode | offered days`) is
derived like SQL `offer_status()` from the whole list, whatever today is. Live consequences of the first apply:
`call_periods` insert 1, `call_offers` insert 79 (Burchett 34 = 7 P + 8 B + 19 either, Acton 10 = 7 P + 3 B, Philip
35 = five weeks × 7 either), `availability` delete = Burchett's November / December available rows, blob
`surgeonRules` update, `schedule_days` / `time_off` unchanged. Two facts about the two tables shape the tooling:
they are **authenticated-read**, so the CLI never fetches them with the anon key (200 + `[]` would masquerade as an
empty table — probe I, 9/22): the dry run reads them as *unknown* (every planned row an upsert, counted so the apply
is never skipped) and `--apply` verifies them from the rows the SQL's own returning select hands back
(`call_offers_rows` / `call_periods_rows`); and the `call_offers` insert **selects from a VALUES list and proposes
only rows that would change** (a new `(person_id, day)`, or a seed-owned row whose role / note / source differ) —
a row-level BEFORE INSERT trigger runs for *every* proposed row before the conflict check, so a plain
`insert … values … on conflict do update where …` would put all 79 rows through OF001/OF002/OF003 on every run and,
from `offers_close_at` on, roll the whole import back although nothing changed (the CLI runs as postgres, not as the
scheduler; 9/23 review). As written, a re-run of identical data proposes nothing and fires no trigger; a re-run that
*adds or changes* a seed-owned offer inside the period after `offers_close_at` (2026-10-02) is refused by OF003 and
rolls back loudly — so **the seed's offers must be applied before 2026-10-02**, and late offers are the scheduler's to
enter in the app **once the Periods section ships (the UI wave)** — before that the only late path is a scheduler-JWT
REST write (OF003 is skipped for `silvis_is_sched()`; the CLI is refused). Three consistency refusals guard the seed itself, whether or not the option is on: a surgeon *with*
a mode in a period may not keep an **untagged** `explicitAvailable` / `offeredDays` / `availableWeeks` list that
reaches into it (`OFFER_SOURCE_INVALID` — in an exhaustive period his status would retire the rows and the month while
no offer carried the days; since 10/18 only an **exhaustive** period retires them — `impOfferCoverage` — and a preferred
surgeon's month lists and available rows stay beside his offers, Faraz "List always stands"), periods never overlap, and a period label is gated against the note denylist like an offer note (it reaches
the authenticated-read `call_periods`). A submitted surgeon whose planned rows come to 0 (listed days all past or on
a vacation) is named in the dry run's warnings: the retirement follows the whole list, but a fresh database would read
him `not_started` until a row exists.
A planned offer inside a **live** vacation (`time_off` is anon-readable) is listed and blocks `--apply` (exit 3): the
whole transaction would roll back on OF002. One consequence for Faraz (seed open question 15): a plain list under
exhaustive is `either`, so Philip's weeks now limit his **backup** to the listed days too (before the period the weeks
whitelist governed primary only; Burchett's December list already governs both roles since 9/23 - the object entry -
so nothing changes for him) — `rolePref: "primary"` on the tag or `preferred` mode restores the old reading, data only; **his answer is time-coupled**: it lands as a seed re-import,
which after 2026-10-02 is refused by OF003 (above), so it must be settled before the close or entered in-app by the
scheduler. **Where the in-app side stands after the 9/23 rebase (part 3 landed):** `index-source.html` passes `offers` /
`periods` into `buildContext` (the U3c pin in `test/data-layer.test.js`), so every in-app consumer of `eligibility()`
(Generate, trade acceptance, the day editor's warning) reads the period as soon as its row exists — after the apply the
live blob has no November / December whitelist for Burchett and none of his 20 `available` rows, and the offers carry
those days instead. The in-app Setup import, however, still builds the **legacy** plan (`importPlan(seed, { now })`,
no `offerPeriods`): it writes no `call_periods` / `call_offers`, and after the apply it would re-add the whitelist and
the 20 rows. The panel therefore **refuses Apply** for a seed that carries periods the plan did not convert
(`plan.offerPeriods = { enabled: false, seedPeriods: n }` → the `seed-period-block` note naming the count and the CLI
command, the button disabled, a second guard in `applySeedImport`; the dry run stays informational and its diff text
carries the importer's own 'offer periods: the seed carries n period(s) that this plan did NOT convert' line; the
smoke pins it with the seed plus one date, then runs the Apply mechanics on the same seed without `offerPeriods`, a
byte-identical legacy plan). The CLI is the period-aware path; switching the in-app import to
`importPlan(seed, { offerPeriods: true })` with period / offer writers is still open. The published / locked rows are
untouched by the apply either way. `--offers-json <path>` writes the planned `{ periods, offers }`
for an offers-aware generate run; `importer.impSeedContextInput(seed, { offerPeriods: true })` builds the same world
for tests. Proof: `test/importer.test.js` Prompt 14 P5 block (the period row, the 79 offers with exact days and roles,
the Central today filter, the vacation skip, the retired rows and months, October untouched, the SQL shape, the
unknown / exact / blocked diffs, an app-entered offer never deleted, the offers-aware ctx), `test/data-layer.test.js`
P5 block (snapshot scope).

**Notifications — the timeline runs itself (part 4, built 9/23).** `send-notification` gains the categories
`offers_reminder` and `offers_closed`: the client composes the words, both honour `schedule_updates_email`, recipients
are `user_profiles` rows by `person_id` like every other category (the Periods "Remind" button of part 3 sends
`offers_reminder` with a session to one `not_started` surgeon; never a broadcast). `daily-reminder` gains mode
`offers` behind the same `x-cron-secret` gate and `dryRun` contract as its other modes, posted once a morning by the
pg_cron job `silvis-offers-daily` (`0 13 * * *` = 08:00 CDT / 07:00 CST, Vault secret, body `{"mode":"offers"}`;
`edge-functions/README.md` §4). For every `call_periods` row still `upcoming` it runs the timeline maths: on a
reminder day (`offers_close_at` − each `groupRules.offerPeriods.remindDaysBeforeClose`; built-in default 14 and 3, the seed [42, 14, 3] since the 9/27 ship) it e-mails
the pool members whose derived status is `not_started` — "your dates for <label> freeze on <date> — paint them in
the app or choose 'go by my rules'"; from `offers_close_at` on it flips the row to `closed` by compare-and-swap
(`status = upcoming` → `closed`, so a parallel close or the app's "Close now" wins and no second summary goes out),
writes the audit row `period.close` (`actor_id` `cron`) and e-mails the scheduler / admin accounts the roll call —
who submitted how many days, who is rules-only, who never answered (the reminder honours `schedule_updates_email`;
the roll call is unconditional — an operational notice to whoever runs the period, so a period never closes with
nobody told; the reminder's footer names the effective offsets, never a literal). It never generates or publishes, never writes
`call_offers`, and a dry run composes without writing or sending; responses carry person ids and counts (and, from v12 - Prompt 38,
deployed 2026-11-28 - the close's one line of e-mail words with roster names and vacation ranges), never an address. **The date maths lives once:** `helpers.offerCronPlan(period, today, rules)` (remind / close / none with the
reason and `days_to_close`; close beats a 0-day reminder; any status but `upcoming` is `none`), `offerRollcall(period,
offers, ids)` (status per `offerStatus` + distinct offered days inside the period) and `offerPoolIds(roster, period)` (active,
non-external; since gap 6 - Faraz 12/7 - with a period, an entry whose call dates (`activeFrom` / `activeTo`) leave the WHOLE period
is not in its pool: no heads-up, no reminder, not on its roll call or close summary - the page's Periods card, Close now, Remind
and the heads-up notices pass the period, and `daily-reminder` v14 - deployed 2026-12-09 03:18:42 UTC; README section 3 - reads each
period's own pool), built on `offerTimeline`; the edge function carries a plain-JavaScript mirror between the
`@offerTimeline-mirror-start` / `-end` markers, and `test/offers-timeline.test.js` runs helpers and the extracted
mirror against the same `test/fixtures/offer-timeline.json` (plus 400 seeded random periods), then pins the
categories, the gate and dispatch, the read set (periods, offers, blob, `user_profiles`, `notification_preferences` —
never an anon-readable table for recipients), the CAS + dry-run guards, the README cron statement and this
paragraph. For the first period (close 2026-10-02) the reminder days are 2026-09-18 (past) and 2026-09-29, and the
close summary goes out on 2026-10-02 — the cron must be live by 9/29 for Fierce (`not_started`) to be reminded.

**Where Prompt 14 stands after the 9/23 rebase onto `main`'s audit landing (parts 1, 2, 4, 5, 6 and the UI wave 3a /
3b / 3c are on `main` together — this text is part 6 brought up to date).** In the repo: the schema artefacts
(`sql/migrations/2026-09-22-offers-periods.sql`, `2026-09-23-offer-modes.sql`, `2026-09-23-claim-offer.sql`,
`2026-09-23-offer-mode-rpc.sql`, `sql/probes/offers-probe.sql`, `sql/probes/offer-rpcs-probe.sql`, `sql/schema.sql`
mirroring every applied body), the engine (`rules.js`, `generator.js` — offers first on top of the water-filled share,
`helpers.js`), the importer plan and CLI (`importer.js`, `scripts/import-seed.js`), the two edge-function sources, the
painter, the Periods section, the day editor's offer column and My schedule's offers (`index-source.html`), the seed's
`offerPeriods[]` / `offerSources` and every test named above. **Live (all three of the 9/23 live steps landed the same
day; B10 restates them):** (1) the two RPCs — `sql/migrations/2026-09-23-offer-mode-rpc.sql` (`set_offer_mode`,
`save_offers`) and their probe, applied 9/23 ~18:45 UTC (before it the painter's Save answered `404 PGRST202`); (2) the
seed apply — `node scripts/import-seed.js --apply --workdir <linked dir>` — the first period's `call_periods` row, 79
`call_offers` rows (Burchett 34, Acton 10, Philip 35), the 20 retired `available` rows and the blob's `surgeonRules` /
`groupRules` / `settings`, then (PD, 9/23 afternoon) the second apply: the first period's row updated to `published`, the
Feb 2027 – Apr 2027 row inserted (freeze 12/21, publish by 1/4, no rules-only list, no modes; its end 4/30 → Sun 5/2 since Faraz's 9/24 SQL update, and the Jan 2027 row he created the same morning sits before it — both in the seed), Burchett's 2027-07-22..08-02
`time_off` row, the offers unchanged at 79 — all before 2026-10-02 (OF003 refuses seed-entered offers inside a period
from its close on); (3) `send-notification` v5 (the offers categories over the v4 role / party gate) and
`daily-reminder` v4 (mode `offers` beside open-shifts) deployed 9/23 ~18:50 UTC, then the `silvis-offers-daily` cron
(jobid 3; README §3 deploy record + §4) — in time for Jan 2027's 11/9 and 11/20 reminders (freeze 11/23) and Feb – Apr 2027's 12/7 and 12/18 (the first period is
`published`, so its 9/29 reminder and 10/2 close mail never fire). The in-app Setup import plans period-aware since item
IP (top of this section) and refuses Apply for a seed that carries periods; a snapshot restore in the app writes
`time_off` / `availability` back but not the offers or periods it captured - it says PARTIAL (§3 backup scope). The
**offers-aware preview regeneration** the prompt's part 5 asks for was **not** run for the first period (it was published
9/23 from the rules-based preview; `scripts/import-seed.js --offers-json <path>` writes the generate input, but
`scripts/preview-generate.js` does not read it) — the Prompt 14 P2 regression on `test/fixtures/offers-2026-11.json` is
the proof that Burchett's and Acton's November days come out as the ER-panel author published, and the app's "Generate
this period" is the offers-first path for every period after the published one (Jan 2027, then Feb – Apr 2027). Decisions recorded for the first period: the offer modes
(rules doc §8 item 20 — Burchett / Philip exhaustive, Acton / Fierce preferred, Khan / Sarkar rules-only, set 9/23 as
defaults) and the two consequences recorded there; `offers_close_at` 2026-10-02 (data, renameable).

**Deadline notices (9/27; Faraz: "add a 6 week warning for choosing shifts so that the new schedule can be produced at
least 4-6 weeks before").** The reading implemented (rules doc §1 Process row, §8 item 21): the freeze stays at start − 6
weeks and publish-by at start − 4 weeks; what was missing was visibility. Data: `groupRules.offerPeriods.noticeDaysBeforeClose`
(seed 42 from 9/27, 14 since 9/30) and `noticeUrgentDaysBeforeClose` (seed 14; since the 9/27 ship) — defaults in `helpers.js` `OP_NOTICE_DEFAULTS`
(`{ noticeDaysBeforeClose: 42, noticeUrgentDaysBeforeClose: 14 }`), deliberately **not** in `OP_PERIOD_DEFAULTS`, which stays
the literal twin of the `daily-reminder` mirror's `OTM_DEFAULTS` — `offerTimeline`'s output never carries either key and the
cron never reads them). Two pure readers in `helpers.js`: `offerDeadlineNotices({ periods, offers, personId, today, groupRules })`
returns one notice per open period (status upcoming, `offers_close_at` after today) on which the person's `offerStatus` is
`not_started` and the freeze is at most `noticeDaysBeforeClose` days away — `{ periodId, label, closeAt, daysToClose,
startDay, publishBy, urgent }`, urgent = `daysToClose` ≤ `noticeUrgentDaysBeforeClose` (14; 0 = never; absent / junk = 14 —
its own key since the 9/27 ship: it used to be the largest `remindDaysBeforeClose`, which the six-week e-mail turned into 42,
so every notice would have been urgent and on the Calendar for all six weeks); several periods can be open at
once (Jan 2027 and Feb – Apr 2027 on 9/27) and each gets its row. `offerPeriodLeadWarnings({ periods, today, groupRules,
openCounts })` returns the scheduler's lines: `short-lead` (an upcoming period whose close is later than start − 7 ×
`closeWeeksBeforeStart`), `publish-due` / `publish-passed` (publish-by 7 days or less away, or passed, while the range still
has open slots from today on — the app never flips a status to `published`, so the parent counts `openSlots` over the
schedule; a row whose status does read `published` gets neither line — it has shipped and the open-shifts board reports its
holes, review 9/27), and `next` ("create the next period (from M/D) - choices for it should close by M/D" once today ≥ (last end + 1)
− 7 × `closeWeeksBeforeStart` − `noticeDaysBeforeClose`). UI (`index-source.html`, display only — no write, no send, no
`confirm()`): for the linked surgeon (`mySurgeon && !isPublicMode`; followers, viewers, the office and `?public=1` have no
`mySurgeon`) the `offer-deadline-notice` box lists every notice at the top of My schedule's `mine-offers` card (his own page
only), the Calendar shows the urgent rows only, and the nav's *Paint offers* carries `offer-deadline-badge` (the count, in
the accent tokens); each row's *Choose shifts* opens the painter for him aimed at that period (`setOfferSheet({ personId:
mySurgeon, periodId })` — the `preferPeriodId` path Enter-for uses, so the painter opens on the period's first month).
Colours are THEME tokens `noticeText` / `noticeBg` / `noticeBorder` (both themes; rows in `test/ui/contrast.mjs`); on a phone a
class stacks the sentence over the button. Setup → Periods renders the lines as `prd-lead-warn` (`data-kind`) in
`css.warnBox`, and the New-period form's `prd-form-warn` adds the short-lead case with a STRICT `>` (the 3-month preset
lands exactly on start − 42). Proof: `test/offers.test.js` section E, `test/data-layer.test.js` section G (9/27 pins), the
smoke's offer-deadline-notice step (a surgeon page, dates restated from the harness stores) and its Periods (a2) / (c3)
steps. The e-mail at the notice's moment (decided 9/27, Faraz: keep 42, yes to the six-week e-mail): `remindDaysBeforeClose`
**[42, 14, 3]** — data only, the cron and `edge-functions/` are unchanged (the deployed `daily-reminder` reads any length of
list and reminds on the exact days `offers_close_at` − n; its built-in default and `OP_PERIOD_DEFAULTS` stay [14, 3]). **The
live value is set in the app:** Setup → Rules → **Advanced** → **Edit group rules as JSON** (Prompt 24, 10/1; was Group rules → Edit as JSON) → set `offerPeriods.remindDaysBeforeClose` to `[42, 14, 3]` (`noticeUrgentDaysBeforeClose` is optional — absent reads 14) → Apply JSON → **Save group rules**; the next morning's run (13:00 UTC) reads it, no redeploy; a later seed
apply carries the same values. The Periods "Remind" note names the list ("the morning run sends the same note 42, 14 and 3
days before the freeze"). Rules doc §8 item 21 has the cron's dates for the two open periods and the caveats. Proof:
`test/offers.test.js` E4 / E7 (urgent reads its own key, default 14) and [C] (the seed block), `test/offers-timeline.test.js`
(9/27: the seed's periods reminded 42 days out; since 9/30 the seed reminds 14 and 3 days out and the 42-day reading is pinned on an explicit 9/27 rule set - helpers and the mirror alike), `test/importer.test.js` 9/27 step (the block reaches
the blob).

## 18. East vacations — the person's Davenport time off, reviewed away / home (Faraz 9/22 evening; Prompt 15, built 2026-09-23)

*Status 2026-09-23: merged to `main` (branch `feat/east-vacations`, head `19b9efc`) and live on Pages since build `2026.09.23g`
(`23efd7f`, built from that commit; every later build carries it — trust `version.json`). `east_vacation_reviews` was applied
04:37 (§18.5; leftover 0 at apply time). The East feed has NOT been refreshed since the deploy (newest `east_feed.fetched_at`
2026-09-22 05:54 UTC, no `data.vacations` key in any cached week — anon probe 9/23), so no Davenport vacation is cached and
nothing derived is in force: Setup → East feed → Refresh from Davenport is the first live step (§18.5 item 6).*

Faraz: *"there are days where I am on vacation at East, where we are not going anywhere, and I can cover call at
Silvis."* So the East feed mirrors his Davenport vacations into Silvis and **nothing is mirrored blindly**: each range
is **unreviewed** until he decides **away** (also off at Silvis) or **home** (available at Silvis — and his best Silvis
days, because a Davenport vacation day has no East call and no OR block). A generic `eastFeed` feature for any roster
surgeon with an East code (matched by roster **code** through the Davenport roster blob, never by a Davenport id);
only Khan (FAK) has one today. Rules-doc text: `SILVIS-CALL-RULES.md` §3 Khan (the 9/22 evening entry).

### 18.1 The pipeline (three parts, delivered on branch `feat/east-vacations`, merged)

| part | what | where |
|---|---|---|
| 1 (E1) | *Refresh from Davenport* also reads the Davenport `time_off` table (read through the East feed's existing read path — probed 2026-09-22; path **1a**, no paste box, no Davenport change) for the codes of every surgeon whose East feature reads busy days, `kind = vacation` only, and caches the ranges per published week in the `east_feed` payload `data.vacations: [{ code, start, end }]`; a range beyond the published weeks rides on the latest cached week; a failed `time_off` read keeps the cache and says so. Details in §7 (the *East vacations* bullet). | `east-feed.js` (`fetchEastWeeks(from, to, { vacationCodes })`, `planVacationCache`, `eastVacations(rows, code)`), `refreshEastFeed` in `index-source.html` |
| 2 (E2) | The review table **`east_vacation_reviews`** (`person_id text`, `"start" date`, `"end" date`, `decision check in ('away','home')`, `decided_at`, `decided_by`, `unique (person_id, "start", "end")`; RLS read all authenticated — **no anon policy** — write own rows or scheduler/admin) as a migration (**applied live 2026-09-23 04:37**; observed strings in the schema review) + self-rolling-back probe + `verify-rls.sh` section 9 (`docs/SCHEMA-REVIEW.md`, section *2026-09-23 - east_vacation_reviews*). `rules.js` derives the consequences: `buildContext` inputs `eastVacationRanges { rosterId: [{ start, end }] }` + `eastVacationReviews` (rows); **unreviewed and away = a derived vacation** (every day joins `P.vacation` — the same hard codes `time-off:<date>` for both roles and `day-before-vacation` for primary, so the generator, the day editor, the claim gate and the open-shifts eligibility all see it; `res.eastVacation = 'away' \| 'unreviewed'` for the gloss); **home = `eastClear`** (a dated availability for both roles: the weekday-pattern family incl. `hardNeverWeekdays` is lifted, no `east-unknown`, a primary-only soft bonus `{ east-clear, -weights.eastClear }`, default 2, Setup-editable; `res.eastClear = true`); the published feed wins over home with a `ctx.warnings` line; `eastVacationConflicts(ctx, schedule?)` mirrors the `time_off` trigger for the derived ranges (report only). `helpers.js` `reviewStateFor(range, reviews, personId)` / `derivedEastVacations(ranges, reviews, personId)` — **person-scoped**: another surgeon's row never decides a range and is never listed stale. | `sql/migrations/2026-09-23-east-vacation-reviews.sql`, `sql/schema.sql` rev. d, `sql/probes/east-vacation-reviews-probe.sql`, `scripts/verify-rls.sh` §9, `rules.js`, `helpers.js`, `generator.js` (`diagnostics.eastVacations`) |
| 3 (E3) | The UI: the review controls, the markers, the strip count, the lists, the write path, the refresh resets — this section. | `index-source.html`, `app-styles.js`, `test/ui/smoke.mjs`, `test/data-layer.test.js` |

**No `time_off` row is ever written for an East vacation.** A change of mind is one row in `east_vacation_reviews` (or
its deletion) and leaves no orphans; the Silvis vacation form and its trigger are untouched. **Client-side only
(known, documented):** `rpc/claim_open_slot` (`CL009`), `apply_trade`'s vacation check and the `time_off` trigger read
`time_off` rows only, so a direct REST claim or a stale PWA that passes no East inputs is not stopped by the database;
the client gate (`eligibility`) enforces the derived vacation. Extending `CL009` to read the feed + the reviews is a
possible later migration.

### 18.2 The review step in the app (E3)

- **Loading.** `east_vacation_reviews` is authenticated-read only, so the app reads it with `readAuthOnlyTable`
  (`loadEastVacationReviews`, at start and in the 60-s poll): no fresh token → not read, the last list is kept
  (state `skipped`); an HTTP 404 → state `missing` (the table is missing — a stale-project guard now that the migration went live 2026-09-23 04:37; the panel banner says so and a
  save attempt refuses with a toast; the start-up load itself does **not** toast a 404 to every signed-in user — review
  fix); any other failure → `failed` with a toast. In every non-`ok` state a range without a row still reads
  **unreviewed = away** (the conservative default the rules apply), and the panel names why the decisions are missing.
- **One picture, one component.** `eastVacPeople` = per surgeon for whom **`eastVacationPerson(s, ef)`** holds — the one
  predicate (the East feature reads busy days, i.e. `eastBlocksPrimary || eastBlocksBackup`, a roster code, not an
  outside surgeon) that also decides the ctx input `eastVacationRanges` and the refresh's `vacationCodes`, so the rules
  never derive a vacation the UI has no control for (a derived-weeks-only feature such as Fierce's has none):
  `derivedEastVacations(eastVacations(eastFeedRows, code), reviewRows, rosterId)`
  → `ranges` with `state` / `review` and the person's `stale` rows. Empty in public mode (the reviews are never loaded
  there, so every state would read unreviewed — the public calendar draws no East-vacation marker, legend or strip item).
  `EastVacationList` renders it in **three places** —
  Setup → East feed (card *East vacations (Davenport time off, reviewed here)*, `data-testid="eastvac-card"`), the
  person's own **Time off** view (`eastvac-timeoff`; the scheduler sees every East person) and **My schedule**
  (`mine-eastvac`) — each range as a row (`eastvac-range-<id>-<start>`, `data-state`) with a tappable three-way
  control `Unreviewed | Away | Home` (`eastvac-set-<state>`, `aria-pressed` = the state, ≥ 32 px, the active segment
  white on its tone in both themes — `app-styles.js` `eastVacSegStyle`), the decision's time and author, a *show past*
  toggle, and (in the Setup card) the conflicts list `eastvac-conflicts` = `rules.eastVacationConflicts(rulesCtx)`:
  published days the person holds inside an unreviewed / away range (and a published primary the day before one),
  each opening the day editor — a report, never a block on a lock. Read-only text instead of the control when the
  viewer may not decide (the RLS mirrored: own rows or the scheduler).
- **The write path — `saveEastVacationReview(personId, { start, end }, decision, opts)`**, the only writer. `away` /
  `home` → `POST /rest/v1/east_vacation_reviews?on_conflict=person_id,start,end` with `Prefer:
  resolution=merge-duplicates,return=representation` and `{ person_id, start, end, decision, decided_at, decided_by }`
  (the primary key is `id`, so the upsert must name the unique triple); an empty representation is a **refused save**
  (RLS no-op), never success. `unreviewed` (a change of mind, or the refresh's reset) → `DELETE ...?person_id=eq.
  &start=eq.&end=eq.` with `return=representation`, the count recorded. Every mutation uses `dbAuthHeaders()`. After a
  successful write the rows are re-read (the picture, the rules ctx and every list rebuild), **one audit row
  `eastvac.review`** `{ person_id, start, end, decision: 'away' | 'home' | 'reset', reason, removed? }` is logged;
  nothing else is written.
- **The `home` → `either` offers step: retired (B10, 9/23).** Prompt 15 had left a hook, `offerEitherForHomeRange`, as
  a documented no-op (it returned `{ ok: true, offered: 0, pending: "prompt-14" }` and carried a `TODO(Prompt 14 UI wave)`)
  for the day the painter existed: a home decision would offer to paint the range's days as `either` offers in one tap.
  The painter exists (§17 part 3a) and is the one place a surgeon offers days, with one write path
  (`commitOffersPaint` → `save_offers`); a second entry into `call_offers` from the East-vacation review was not worth a
  second confirm sheet, so the hook and its call were removed. A home decision saves the review row only; the toast says
  the days are available at Silvis and preferred for primary, and the person paints them in *Paint my offers* if he wants
  them offered. Data-layer pin: the hook, its `pending: "prompt-14"` shape and the `TODO(Prompt 14 UI wave)` marker are
  gone from `index-source.html`, and `saveEastVacationReview` writes no `call_offers` row.
- **Refresh resets.** After *Refresh from Davenport* caches the new lists and **re-reads the cache** (`loadEastTables`
  hands the `east_feed` rows back), for each East person whose code was read:
  `derivedEastVacations(eastVacations(cacheRows, CODE), reviewRows, rosterId).stale` — computed against the **reloaded
  cache picture** (the same merged list the panel, the ctx and the markers show), never the raw fetched list: a
  kept-unseen cached range adjacent to a fetched one is joined in the cache, the review is saved on the joined range,
  and the raw list would have reset it on every refresh (review fix). A row that matches no current range
  exactly is **`changed`** (it still overlaps a current range: the dates moved) or **`removed`** (gone from Davenport);
  rows whose `end` lies before the read's lower bound (`from` = today − 28 days) are kept, exactly as the cache keeps
  those ranges; a failed `time_off` read or a failed cache reload resets nothing. Each stale row is deleted through
  `saveEastVacationReview(..., "unreviewed", { quiet: true, reason })` — `quiet` silences that function's own toasts, so
  the resets are audited like any reset and the **one final refresh toast** names them
  ("East vacation review(s) reset: 3/2-3/6 (was home; dates changed), 4/10-4/12 (was away; removed from
  Davenport).") or the failure ("could NOT reset ... - delete the row by hand", tone error); the `east.refresh` audit row
  carries `reviewResets` / `reviewResetFailures`. A range already reviewed and unchanged keeps its decision.
  ⟶ **Prompt 31 Part A (10/14, §25.4):** the reset is ONE SQL function both refreshes call, `east_vacation_reset_stale(p_from)`
  (with its own `eastvac.review` audit rows); the loop above runs only while the function is missing (before the revision x
  apply, or after a rollback), and a refresh whose vacation read cannot be trusted (critic A7) resets nothing.

### 18.3 Where it shows

- **Calendar day cells** (since 10/21 the vacation bar's "name?" / "name" instead - section 8's vacation bar note): an East-vacation **marker** beside the vacation dots — a small diamond, distinct from the
  round Silvis dot, in the review state (`app-styles.js` `eastVacMarkStyle(state, dark, personColor)`: unreviewed =
  dashed amber outline, away = solid outline in the person's colour, home = filled green; `data-eastvac="<id>"`,
  `data-eastvac-state`); the legend explains the three; the cell title names "East vacation: Khan (unreviewed)". The
  marker is **per day from the rules ctx** when it is available (the same picture the day editor shows): unreviewed /
  away from `P.eastVacationDays`, home from `P.eastClear`; a home day the East feed says busy keeps the home diamond
  with `data-eastvac-feedbusy="1"` and a title saying the feed wins; a Silvis `time_off` day inside a range carries no
  East marker (the Silvis dot stands, as the day editor shows no East line there); without a ctx the range state is
  drawn as is. Nothing is drawn in public mode. Since Item E3 (Faraz 9/25) the markers, their hover bits and the legend
  line are the scheduler's only (`eastDetailsVisible`), and so are the day-editor line and the strip item below.
- **Day editor:** `eastStatusLines` adds the person's line — *East (Davenport) vacation, unreviewed - treated as a
  Silvis vacation until decided*, *... home - available at Silvis: no East call, Tue/Thu rule lifted, preferred as
  primary*, or *... starts tomorrow - primary blocked (07:00 handoff)* — with the marker and `data-eastvac=<state>`;
  the *Not eligible* list glosses a `time-off:` / `day-before-vacation` reason with "(East vacation, unreviewed - decide
  it in Setup > East feed or Time off)"; `east-clear` reads "home East vacation day (no East call, no OR block -
  preferred as primary)" among the soft tags.
- **Coverage strip:** `unreviewed East vacations: N (Khan)` (`cov-eastvac-unreviewed`, `data-count`) = the person's
  upcoming ranges without a row (any horizon, not the 60-day window); it opens the place where the decision is made —
  the scheduler's Setup → East feed (the card forced open) or the person's own Time off view. Rendered for the
  **scheduler and the person with the East code only** (another surgeon's or the viewer's Time off view has no East
  card, so the item would be a dead end); hidden in public mode and when nobody has an East code. Since Item E3
  (9/25) for the **scheduler only** - Faraz is both, so nothing is lost; the Time off branch of `openEastVacPanel`
  is no longer reached from the strip.
- **My schedule:** the card *My East (Davenport) vacations (N unreviewed)* with the list, and an **EV** badge on a held
  day inside the person's own East vacation (the locked Thanksgiving unit case: the range over his own unit, unreviewed, lists his four
  held days until he marks the range home) or on a home day.
- **Time off view:** the same list for the person with the East code (the scheduler: every East person) beside his
  Silvis vacations — nothing is entered there and no Silvis row is written.
- **Untouched on purpose:** the office digest, the daily reminder and the ER Call Panels export show assignments, not
  availability (data-layer pin).
- ⟶ **Prompt 31 Part A (Faraz 10/9 item 1; decisions 10/14):** everyone signed in but the scheduler now sees an away / unreviewed
  range as a plain vacation, from the database's derived rows (§25.2): the calendar dot (the vacation bar since 10/21), "Off: Khan", and a read-only line
  "set by the scheduler" where a Time off list shows other people's vacations (the office coordinator's, a viewer's / follower's,
  an APP's). A surgeon's own list shows no one else's vacations, so he sees such a line only on a range of his own (none today:
  the one East person is the scheduler). The scheduler keeps the diamond and no dot (decision 6; since 10/21 his East entry in the vacation bar, "Khan?" while unreviewed) and sees the ranges in his lists
  with the East marker (decision 10); the diamond, its legend, the strip items and the day-editor lines stay his, the Mine /
  Following badges and the two East cards became his only (decision 11), and *home* ranges show to nobody else.

### 18.4 Proof

- `test/rules.test.js` (part 2): unreviewed / away range → ineligible both roles + the trailing edge; home → eligible,
  Tue/Thu lifted, the primary bonus; the feed wins over home with a warning; the helpers are person-scoped and equal to
  the ctx's decision. `test/east-feed.test.js` (part 1): the payload key, the ride-on host, the whole-cache rewrite.
  `test/schema.test.js`: the migration = `schema.sql`, columns, constraints, the four policies, no anon policy.
- `test/data-layer.test.js` `[P15]` (part 3): the ctx inputs keyed by roster id from `eastVacations(rows, code)`; the
  reviews read through `readAuthOnlyTable` (never `db.query`), 404 → `missing`, start + poll; the write path (upsert on
  the triple, merge-duplicates + representation checked, the exact-triple delete, `dbAuthHeaders()` only, one audit
  action, own-or-scheduler); the no-op hook with its TODO and no `call_offers` write; the refresh reset through the
  person-scoped `stale` list with the `end >= from` guard and the toast wording; every place it shows; the digest / ER
  export / daily reminder untouched; the marker styles (dashed / hollow / filled diamond, 3:1 outlines in both themes)
  and the segment tones (flat gradient, white text ≥ 4.5:1). Fix-round pins: the one predicate `eastVacationPerson` in
  all three places; the stale list from the reloaded cache (`eastVacations(cacheRows, code)`, never the raw list); the
  quiet toasts and the un-toasted start-up 404; the public-mode guard and the strip's render condition; the per-day
  marker from the ctx (`P.eastVacationDays` / `P.eastClear` / `feedBusy` / the Silvis time_off skip).
- `test/ui/smoke.mjs` (part 3): the harness overlays three FAK ranges on the newest cached `east_feed` row (every live
  `data.vacations` list stripped first), serves `east_vacation_reviews` from an in-harness store (one away, one home;
  the third unreviewed) and answers the mocked Davenport `time_off` with the same rows, then reads the panel, drives the
  three controls (the POST / DELETE shapes, the audit rows, no `time_off` and no `call_offers` write), the conflicts
  list, the markers on three days (dashed / hollow / filled, no Silvis dot), the day editor lines and glosses (Khan
  ineligible on the unreviewed Tuesday, **eligible** on the home Tuesday), the strip count and its click (the card's
  collapse flag set to `0` first, so the click is what opens it), My schedule and the Time off list, and — fix round —
  the **refresh-reset path**: the first Refresh (unchanged ranges) issues no `east_vacation_reviews` DELETE; a second
  Refresh whose mocked Davenport answer moved one range and dropped another issues exactly two DELETEs by the old
  triples, two `eastvac.review` reset audits (reason `changed` / `removed`, `removed: 1`), names both in the toast and
  keeps the unchanged range's row; screenshots `eastvac-panel.png`, `eastvac-panel-390.png`, `eastvac-panel-dark.png`,
  `eastvac-panel-390-dark.png`, `calendar-eastvac.png`, `mine-eastvac.png` — written to **`test/ui/out/`**, which
  is **gitignored**; nothing was copied into `docs/screenshots/` in this delivery, as of `19b9efc` (part 4 added no binaries),
  and since B10 (9/23) the repo carries no screenshot folder at all: the open-shifts set that used to live there showed the
  local harness URL in the e-mail preview, and the harness cannot render the production origin, so review shots stay in
  `test/ui/out/` on the machine that ran the smoke. The files of the 2026-09-23 07:15 run were 43 / 41 / 44 / 41 / 106 / 137 KB.
- **`scripts/verify-rls.sh` section 9** (part 2; before the migration 9a / 9b accept the 404 by name, while 9c — linked
  CLI only — prints two *expected* FAIL lines, "no sentinel-terminated PROBE_RESULTS" and "leftover count could not be
  read (table missing before the migration is expected)", so the RESULT line is red by exactly those two until the
  migration is applied; after it every section-9 line is PASS):
  **9a** anon `GET /rest/v1/east_vacation_reviews?select=person_id,start,end,decision&limit=5` → after the migration
  `HTTP 200` with the body exactly `[]` (no anon policy — the silent Davenport-lesson shape, so the script checks for an
  *empty* body and a non-empty one is FAIL); before it `HTTP 404`, accepted by name ("not created yet - apply the
  migration"). **9b** anon `POST` → `401`/`403` (`404` before). **9c** (linked CLI only) runs
  `sql/probes/east-vacation-reviews-probe.sql` — one batch, fixtures in 2030-05 with `decided_by = 'probe-eastvac'`, two
  throwaway `auth.users` `probe-eastvac-<uuid>@example.test` linked to `s3`/surgeon and `s1`/scheduler — and grades the
  sentinel-terminated `PROBE_RESULTS ...;END` string case by case: A1 `rows=0`, A2 `ERR 42501`, B `ok visible=3`,
  C `ERR 42501`, D `updated=0 decision=home`, E `deleted=0`, F `updated=1 decision=home`, G `updated=1 decision=away
  deleted=1`, H `ERR 23514`, I `ERR 23505`, J `ERR 23514` (the SQLSTATE and the `=`-values, never the message text);
  before the migration the probe's setup raises `PROBE_SETUP` and 9c reports "no sentinel". Then the rollback is
  **observed**, never assumed: a `leftover` count over `east_vacation_reviews where decided_by = 'probe-eastvac'` plus
  `auth.users where email like 'probe-eastvac-%@example.test'` must be `0`; a non-zero count prints the two clean-up
  deletes and fails. **9d** (only with `SILVIS_SURGEON_JWT`, none exists until invites go out) a linked surgeon's REST
  read → `200` + an array; read-only — a REST write there would be a real decision. `docs/SCHEMA-REVIEW.md` (section
  *2026-09-23 - east_vacation_reviews*) holds the full expected string and the *Observed* placeholders the orchestrator
  fills.
- `test/data-layer.test.js` `[P15]` docs pins (part 4): the §18 sub-headings, the 4.2 / 4.3 rows, the rules doc's final
  Khan wording and its §8 item, the ONBOARDING paragraph, the edge-functions README's "nothing deployed" statement, the
  prompt's delivery note, and no address-shaped string in any of them.

### 18.5 Live steps and open questions

**Live steps (DONE 2026-09-23 04:37 by the orchestrator via the linked CLI, under Faraz's mandate; the only database change of this prompt — report-first is
the `docs/SCHEMA-REVIEW.md` section; `<dir>` = the workdir linked with `supabase link --project-ref bzhsroegtagqhutbnsrp`,
`<abs>` = the absolute repo path):**

1. Before: `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` — section 9 reads 9a `HTTP 404` (PASS, named), 9b `404`
   blocked (PASS) and, with the CLI linked, the two expected FAIL lines from 9c ("no sentinel", "leftover count could
   not be read ... table missing before the migration is expected"): the RESULT line is red by exactly those two until
   step 2. Nothing else in the script changes.
2. Apply: `supabase db query --linked --workdir <dir> -f <abs>/sql/migrations/2026-09-23-east-vacation-reviews.sql` —
   idempotent; one table, one index, RLS on, four policies; touches no existing table, row, policy or function. **Done 2026-09-23 04:37:**
   `pg_policies` → 4 rows, all `{authenticated}` (`_read` SELECT, `_self_insert`, `_self_update`, `_self_delete`), `relrowsecurity` true.
3. Probe: `supabase db query --linked --workdir <dir> -f <abs>/sql/probes/east-vacation-reviews-probe.sql` — paste the
   `PROBE_RESULTS ...;END` string verbatim into the *Observed* block of `docs/SCHEMA-REVIEW.md`; then the leftover
   query printed there (`... ::int as leftover`) — must be `0`. **Done:** the verbatim string is in that *Observed* block (every case
   as expected); leftover `0`; the table is empty.
4. After: `SILVIS_WORKDIR=<dir> bash scripts/verify-rls.sh` — 9a `HTTP 200` + `[]`, 9b `401`/`403`, 9c every case
   graded + leftover `0`; record the 9a, 9b and RESULT lines in the same *Observed* block and turn its status line from
   PREPARED to APPLIED. **Done in part:** 9a observed `HTTP 200` + `[]` and the status line reads APPLIED with the strings; the
   9b and RESULT lines of the after-run were not handed over — paste them on the next run.
5. Nothing else is live for this prompt: no edge-function deploy, no cron change, no Davenport change, no data written
   to either project (`edge-functions/README.md` records the "nothing deployed" state).
6. Faraz, after the deploy: Setup → East feed → *Refresh from Davenport* (his Davenport `time_off` rows arrive —
   fewer *ranges* where adjacent or overlapping rows merge (`eastMergeRanges`), so the toast names the merged count,
   which may be fewer than the rows), then **home** on the range over his Silvis Thanksgiving unit (per the prompt) and the rest as he decides. Until he
   does, the
   unreviewed default lists his four locked Thanksgiving days in the card's conflicts list (a report, never a block).

**Open questions (unknowns, not defaults to bake in; every default taken is data in `groupRules` / `surgeonRules`):**

1. **Horizon of the conservative default** — should the hard block apply only inside the next **60 days** (the strip's
   open-slot window; the strip's unreviewed count is not windowed, so the nag already reaches every horizon)? Open; the
   canonical text is `SILVIS-CALL-RULES.md` §8 item 17 (not built).
2. **The command-line generate path** — `scripts/preview-generate.js` (and `publish-preview.js` after it) pass no
   `eastVacationRanges` / `eastVacationReviews` inputs — open; see `SILVIS-CALL-RULES.md` §8 item 17. ⟶ **11/22 (Prompt 37):**
   `scripts/preview-generate.js` now passes `eastVacationRanges` from the cached feed rows (the app's own predicate,
   restated in the script) and says so in its report; `eastVacationReviews` still needs a sign-in, so there every range
   reads unreviewed - a vacation, stricter than the app for a range reviewed home - and the offers and periods are not
   read either (rules only). `publish-preview.js`'s preflight still passes neither (more permissive, never stricter).
   ⟶ **11/30 (Prompt 41):** both tools build their rules context through ONE copy, `scripts/live-ctx.js`
   `buildCtxInputs` (the app's ctxInputs restated; `test/publish.test.js` P41-A pins its keys against the app's), so the
   publish preflight reads the East vacation ranges too (P41-B: a Khan primary on his East vacation day now fails it).
   With `--signed-in <file>` (the signed-in rows `call_offers`, `call_periods`, `east_vacation_reviews` as one JSON file,
   read once with a sign-in - the SELECT is in `publish-preview.js`'s header; private: both tools refuse it inside a git
   checkout, and refuse to write a preview or report built from it into one) both read the reviews, offers and periods
   exactly as the app does; without it they say "rules only" in their reports.
3. **Server-side enforcement** (`claim_open_slot`, `apply_trade`, the `time_off` trigger) — open; see `SILVIS-CALL-RULES.md` §8 item 17. ⟶ 10/14 (Prompt 31 Part A): the
   `time_off` vacation guard counts these ranges since 9/30 and, with revision x, reads them through the database's derived rows
   (§25.1); `claim_open_slot` / `apply_trade` / `OF002` stay out (decision 17).
4. **The `home` → `either` offers step** is a documented no-op until Prompt 14's painter lands on `main`; the
   confirm sheet listing the dates is that wave's.
5. **Davenport side** (not changed from here): Silvis reads only FAK's rows, through the East feed's existing read
   path; the Davenport project's own read posture is Faraz's call there.
6. **Who refreshes.** `east_feed` is scheduler-written, so a future East surgeon who is not the scheduler depends on
   the scheduler's refresh for his ranges to appear (moot while Khan is both). ⟶ 10/14 (Prompt 31 Part A): the daily server
   refresh, deployed with its cron job on 2026-10-20 (§25.5), refreshes the cache for everyone.

## 19. Publishing from the command line (Prompt 12 PUB, 2026-09-23 overnight)

Publishing normally happens in the app (Setup → Generate → Accept & Publish) under the scheduler's signed-in session.
On 9/22 evening Faraz authorised the overnight run to publish without him ("no one has access yet except me"), and
nobody else can sign in as him, so `scripts/publish-preview.js` publishes a preview JSON written by
`scripts/preview-generate.js` **server-side**, mirroring the app's path exactly and proving what it did.

```
node scripts/publish-preview.js --preview <json>                                          # dry run (default): plan + preflight, SQL + report to the scratch path
node scripts/publish-preview.js --preview <json> --apply --workdir <linked dir> --authorised YYYY-MM-DD   # runs the SQL through `supabase db query --linked -f`, then verifies
   [--signed-in <file>] [--allow-open <day:role,...>] [--out <sql>] [--report <md>] [--force-app-edited]
```

*11/30 (Prompt 41, the Jan 4 - Apr 4 2027 publish): `--authorised YYYY-MM-DD` is required with `--apply` - the rows'
`updated_by`, the snapshot's `created_by` and the audit row's `actor_name` carry `publish-preview (Faraz, <date>)` and the
audit note names that authorisation (the 9/23 constants stay the 9/23 publish's record); a dry run without it writes SQL
whose DO block raises first (`PUBLISH_DRY_RUN` - pasted into the SQL editor, it publishes nothing), and so does a batch
written while the plan or the preflight failed (`PUBLISH_REFUSED`: a dry run with `--authorised` that would refuse, a
refused `--apply`). `--signed-in` reads the
signed-in rows as above; it must be the very file the preview was built with (its sha256 equals `preview.signedIn.sha256`),
its `read_at` the read's own timestamp, and a file read more than 24 h ago is warned about. `--allow-open` lists the slots
the milestone may leave open for pick-ups - the preview's open list must equal it exactly (preflight (a)), and so must the
open slots of what gets WRITTEN (preflight (c): a day the plan refuses is skipped whole and can leave open a slot the
preview filled). Private files: the signed-in file, a preview built with it or from a plan, and every report or SQL file
written while one is in play stay outside every git checkout (`scripts/live-ctx.js gitTreeOf`; an `--apply` then needs an
explicit `--report` - the default `docs/PUBLISH-*.md` is in the repo; the public publish record is written by hand from
the rows). A calendar decided BEFORE the publish is converted with `scripts/preview-generate.js --from-plan <plan.json>
--plan-sha256 <hex> [--keep-plan-locks] [--release-rejected]` - one function, `scripts/live-ctx.js convertPlan`
(`test/publish.test.js` P41-H drives it): the plan's days become held rows over the live map (an unpublished range only),
judged as this preflight judges them (the LIVE rows are the "already held" reading). A LOCKED plan slot is a claim the
plan makes, not a fact on record: each conflict the rules list for it ON THE RESULT (after the release and the fill - a
lock's conflict can come from an unlocked slot the release opens, or appear only once one is released) must be declared
in the plan's `lockViolationsKept` and `--keep-plan-locks` given, else the run stops; and at the publish such a preview's
lock conflicts pass preflight (b) only as far as the conversion kept them (`keptLocksOf` - one that appeared since, a
vacation entered in between, fails it). An UNLOCKED plan slot the rules reject stops the run unless
`--release-rejected`, which opens such slots ONE at a time - each time the one whose release leaves the fewest rejected,
the latest day on a tie, so a cap or a run gives back only the slots over it - until none is rejected. `generate()` then
runs with `{ fillOpenOnly: true }` - every held slot kept byte for byte, only the open slots filled - and its result is
judged again before anything is written. The report and the JSON's `fromPlan` list every slot that moved against the plan
as written (holder or lock flag), every source change, the plan's own soft terms (the run carries those slots as fixed, so
its score never counts them) and the over-soft-limit days read against the live rows - what the audit row names, as the
app's Accept row would. Sources a plan does not give: `manual` for a hand lock, `east-derived` for the derived surgeon's
own locked slot, else `generated` (`assignPlanSources`); a slot holding the derived surgeon in his derived role UNLOCKED is
published unlocked, as the plan says, and listed.*

*9/23 (audit T1 / T4): the 9/23 preview (`PREVIEW-2026-11-02-to-2027-01-03.{md,json}`, since B10 in the private folder - `docs/HISTORY.md`; the JSON's copy is `test/fixtures/publish-preview-2026-09-23.json`) and the committed `docs/PUBLISH-2026-09-23.md` are the record of the 9/23 publish and are never regenerated or overwritten in place — `preview-generate.js` writes to the OS temp dir unless `--out` names a file (a new range gets a new file name), and `publish-preview.js` writes a dry run's, a refused apply's or a nothing-to-apply run's report to the scratch path and a real apply's report to a new dated `docs/PUBLISH-<YYYY-MM-DD>-<hhmm>.md` (UTC) unless `--report` names one; every script under `scripts/` answers `--help` and refuses an unknown flag without running anything (`test/ci.test.js` section 6).*

*9/23 (item IP): `scripts/import-seed.js --apply` remains the only apply path for a seed that carries offer periods — the in-app Setup import now plans period-aware like the CLI for its dry run (same `offerPeriods: true`, same Central `today`, `call_offers` / `call_periods` passed as unknown), displays the period / offer legs and refuses Apply for such a seed.*

- **Input**: the preview's `.schedule` (milestone `.start..end`) and `.backfill.schedule` (`.backfill.range`, the
  fill-open-only pass). A day in both must be identical (else abort). Live rows come from the seven anon-readable
  sources `preview-generate.js` reads (`client_versions`, the eighth anon-readable table, is not an input); the rules ctx is rebuilt the same way (since Prompt 41
  through the one shared builder, `scripts/live-ctx.js` - until then a duplicate here, which had stopped matching).
- **Plan, per day and role**: a locked live role is never changed and the preview must hold the same holder (else
  abort); a held, unlocked slot whose live source is not `import` / `generated` / `east-derived` is app-edited — the
  change is refused and listed, the day skipped, the run continues (`--force-app-edited` lifts that; unused); an
  `external_cover` is never cleared or set; otherwise a differing preview holder is a change, and holder → OPEN is
  allowed only when the preview left the slot open and the live holder was `generated` (an import holder is never
  cleared — refused and listed). Unchanged days are skipped; a day with no live row and both roles open is not
  inserted; `primary <> backup` is checked on every written row. **Documented deviation**: "unchanged" means the
  holders are equal — a lock / source / note-only difference is never written (the app's sync compares the whole
  row body and would PATCH such a day); conservative, and never the case on 9/23. The app's accidental-wipe guard
  (`helpers.scheduleWipeCheck`, live → final) aborts the plan when more than half of the populated primaries would
  be emptied, even when each single clear is allowed.
- **Row shape** (= `helpers.assignmentToDayRow` + what Accept & Publish writes): `source` is the preview entry's
  (`generator.js genSeedLocks`: a day with a fixed slot keeps its source — so a locked-import day whose backup was
  generated stays `import` — else `generated`; a derived week with no import lock is `east-derived`; a live app source
  whose held slots are untouched is kept); a live lock stays, otherwise the preview's flag (generated slots unlocked,
  a derived-week lock locked); an existing note is never overwritten (a new generated day gets `null`);
  `updated_by = 'publish-preview (Faraz, 2026-09-23 overnight)'` on 9/23 (since Prompt 41 the run's own
  `publish-preview (Faraz, <--authorised date>)`); `version` by compare-and-swap. **After `--apply`
  the updated days are app-owned**: `import-seed` applies only where `updated_by` is still `seed`, so it will no
  longer touch the 31 updated October/November days (their `updated_by` is the tag) — a later seed correction to any
  of them goes through the app (the importer's dry run lists them as BLOCKED). By design: it is what stops a
  re-import from wiping the generated backups, and identical to what an app publish does. IB (same night): those
  BLOCKED days no longer stop the rest of a re-import — `import-seed --apply` keeps them exactly as the app's Apply
  does (no SQL statement for them, `kept N app-edited day(s)` in the summary, verify accepts `Total changes: 0 (+N
  blocked)`), so blob / availability / time_off changes still land while a schedule is published; `--strict-blocked`
  restores the refusal (exit 3). See §4.4.
- **SQL**: one transaction, one `DO $pub$ … $pub$` block (a tagged quote, so a note containing `$$` cannot end the
  body) — snapshot **first** (`reason 'generate_publish'`, `created_by` the tool
  tag, the same `jsonb_build_object` shape as `snapshots.capture` / `importer.js`), then per day
  `UPDATE … SET version = version + 1 … WHERE day = X AND version = <seen>` or `INSERT … version 1 … ON CONFLICT DO
  NOTHING`, each followed by `GET DIAGNOSTICS` + `RAISE` unless exactly one row moved, a final count guard, then one
  `audit_log` row shaped like the app's `schedule.generate_accept` (`actor_name` = the tag, `mode: "command-line"`,
  the authorisation note, the snapshot id and counts). Any raise rolls everything back. **No `notifications` row, no
  edge-function call, no mail** — the office notice is the app's publish dialog, by Faraz, afterwards.
- **Preflight** (before any SQL): (a) `diagnostics.hardViolations` empty in both passes and the milestone's
  `uncovered` empty - or, since Prompt 41, exactly the `--allow-open` list (backfill opens are listed); (b) `rules.eligibility` over every placed slot of both ranges on the
  FINAL schedule — a lock holder's `conflicts` are the known locked facts (the preview's `lockViolations`), any other
  hard reason aborts (review 2, 10/1: the rules' "already held" reading - a Khan Tue/Thu inside his notice - reads the
  LIVE rows, `plan.live`, never the final map: a preview-new row inside the notice aborts, an unchanged live row passes);
  a ctx the builder could not complete (no East id resolved for an `eastBlocks` surgeon, a failed
  Davenport roster read) **fails the preflight outright** — an incomplete ctx would evaluate Khan's East days `ok`
  and PASS silently; (c) every range day covered or listed open, and (Prompt 41) the milestone's open slots as WRITTEN
  equal `--allow-open` exactly (none without it); (d) distinct roles. `--apply` refuses unless all pass.
- **Verification on `--apply`**: the batch's final `SELECT` (snapshot id, snapshots before → after, audit id,
  `stamped_at` and the rows stamped **at that timestamp** — the tag is a constant, so the count is scoped to the
  latest run, never all-time), an anon re-read proving every planned row with its incremented version and tag AND
  every row outside the plan unchanged with the total moved by exactly the inserts (`verifyUntouched`), a fresh plan
  reading zero rows, per-surgeon per-month tallies of the final rows; `docs/PUBLISH-2026-09-23.md` is written
  (on a dry run the report goes to the scratch path). Exit 0 verified / 1 not verified / 2 plan or preflight abort.
  A re-read that throws after the batch was sent still writes the report and exits 1 saying the batch may have
  committed (the remedy is a fresh dry run: it must read zero rows). The CLI's `-o json` shape was never observed:
  the final select's row is parsed from the END of stdout, and on a parse failure the trailing 400 characters are
  printed so the snapshot / audit ids can be read by hand.
- **Dry run of 2026-09-23 (read-only, live project)**: 73 live rows; plan 70 rows (39 inserts, 31 updates), 110 slot
  changes, 0 refused, 10/15 primary the only open slot; preflight PASS with the 9 known locked facts (Fierce 10/12 Mon
  pattern, Philip's seven October backup-cap locks, Acton 11/18 day-before-vacation).
- Proof: `test/publish.test.js` (synthetic live rows in `test/fixtures/publish-synthetic-2026-10.json`, a synthetic
  ctx from the seed for the preflight, SQL pins, idempotence); CI step "Publish-preview plan tests".

### 19.1 Day edits from the command line (`scripts/day-edit.js`, Prompt 12 item BK, 2026-09-23)

`node scripts/day-edit.js --set <day>:<role>=<id|OPEN|ext:label> [--set …] --by "<name>" [--expect <day>:<role>=<holder>]
[--lock|--no-lock] [--note …] [--override] [--availability-from-seed] [--dry-run | --apply --workdir <linked dir>]` is the
app's day editor save (`index-source.html` `saveDayEdit`, the ONLY manual mutation path) run server-side, for the case
where the scheduler cannot sign in and a published row must move now (first use: Burchett takes backup 10/9, 10/15,
10/20, 10/22 — the report is history, `docs/HISTORY.md`). It reads the live rows with the anon key, evaluates each
pick with `rules.eligibility` exactly as `DayEditor` does (the ctx built from the pick-time draft: the edited role
cleared and unlocked, `source: "manual"`; a Fri–Sun block holder asked as a block member; an outside surgeon with
`manual: true`), prints hard / soft per edit and refuses a hard failure as the editor's "Override?" warning unless
`--override` (then a `schedule.override` audit row and the `schedule.day_edit` row's `overrides` carry the reasons - since Item E3, 9/25, the note gets no `[override: …]` tag, and an old one is stripped; a check that throws
is never overridable). The row after is `saveDayEdit`'s: only the edited role's id + lock move (`--lock`, the default,
locks the pick — the editor itself locks only an outside surgeon automatically; a pool pick needs the "Lock" tick),
primary/backup must differ, a roster primary clears an external cover, the note is kept unless `--note`, and the whole
row's `source` becomes `manual` (a claim / trade row keeps its source while a held role keeps its holder). The SQL is
one `DO $de$` block: snapshot **first** (`reason 'day_edit'` — the editor takes none, it keeps an undo point; a failed
capture raises, exit 4), then per day `UPDATE … SET <role>_id, <role>_locked, source, note, version = version + 1,
updated_by = <--by>, updated_at = now() WHERE day = X AND version = <seen> AND <role>_id IS NOT DISTINCT FROM
<expected holder>` with `GET DIAGNOSTICS` + `RAISE 'DAY_EDIT_CAS_MISMATCH'` (exit 3; `--expect` lets the caller pin the
holder they saw and is refused before any SQL when it differs), a stamp-count guard, then the app's audit rows
(`schedule.day_edit` with before / after / overrides, `schedule.lock`, `schedule.override`; `actor_name` = the tag). It
writes **no `notifications` row and sends no mail**: it prints the `manual_edit` notice the editor would have queued
(message, recipients) so Faraz can decide. `--apply` re-reads and verifies every planned row (body, version + 1, tag),
every other row untouched and a fresh plan reading zero rows. **Prefer the app** whenever the scheduler is signed in:
the editor shows the same eligibility live, the notice goes out in one step, and the autosave keeps everyone's view in
sync; use the CLI for an authorised edit that cannot wait for a session, and never for a bulk change (that is
Generate / publish-preview). A multi-day batch is gated as **sequential editor saves** (review 9/23): day *n* is
evaluated on live + the `after` of every earlier day in the batch, so a hard rule two edits create together (Khan
Fri–Sun + Mon = max-consecutive) is refused on the day that trips it, as the app would show it. A role locked to
someone else is re-assigned in one step, but the plan prints `replacing LOCKED holder <name> (<role>)` per such role
and the audit detail carries `replacedLockedHolders` (the editor needs the Lock untick first). `--apply` without
`--workdir` and an `--expect` that no `--set` consumes are refused at parse time, before any read; the notice preview
is signed with a display name (`--by-name`, else the text of `--by` before ` (`), like the app; the exit 3 / 4
classification reads the RAISE text of the CLI's output whether or not the CLI exits non-zero, and a batch whose rows
did not move is reported NOT VERIFIED (exit 1) by the re-read — the `DO` block rolled back in every case. Proof:
`test/day-edit.test.js` (the live October rows as a fixture, before/after pinned, SQL pins, override gating, the
sequential Khan Fri–Mon batch, verify-after-apply); CI step "Day-edit CLI tests".

## 20. The yearly holiday plan (`helpers.js` `planHolidays`, Prompt 25, Faraz 9/30 — steps 1–5 built)

The rules are `docs/SILVIS-CALL-RULES.md` §5 ("the yearly holiday plan"); this is the machinery. One pure function in
the holiday block of `helpers.js` (beside `defaultHolidayUnits`; no clock, no network, no writes):
`planHolidays(year, { units, roster, surgeonRules, groupRules, history, east, vacations, seed })` →
`{ year, assignments: [{ unit, primary, backup, why, blocked }], counts, relaxed, warnings, search }`.

- **Inputs.** `units` = `holidays.units[year]` (or pass `holidays`); `roster` (pool = active, not `type: "external"`);
  `surgeonRules` / `groupRules` as stored; `east` uses the app's `ctxInputs` names (`eastBusyDays`, `eastForecast`,
  `eastOverrides`, `eastDerived`, `eastFeedCoverage`), so a later Setup card passes `ctxInputs` as it is; `vacations` =
  `time_off` rows (a caller may append the East vacation ranges, as the 2027 report did with Khan's Davenport ranges);
  `seed` = the last tie-break's RNG seed (default the year; mulberry32 with FNV-1a for strings, as `generator.js`).
  `history` = `holidayPlanHistory({ schedule, holidays, groupRules })` — every stored unit somebody holds in the schedule
  (split holders listed, an external cover kept as `ext:<label>`) plus `groupRules.holidayPlan.history`; without
  `history` the planner builds it from `schedule` + `holidays`. `holidayPlanRules(groupRules)` reads the block with
  `HOLIDAY_PLAN_DEFAULTS` per key (the `GROUP_CALL_DEFAULTS` pattern).
- **One refusal logic.** `hplPrepare(year, opts)` reads the inputs once — the units, the pool, the history and the
  lifetime counts, every hard limit below (`block[unit][id][role]`), the derived week's forced holders and the tier
  shape — and both the search (`planHolidays`) and the judges of a given plan (`holidayPlanCheck`,
  `holidayPlanSwapOptions`, `holidayPlanRecheck`, below) read it; there is no second copy of a rule.
- **Hard limits** are computed once per (unit, surgeon, role) in the rules engine's vocabulary (`inactive`,
  `holiday-opt-out:<name>`, `backup-opt-out`, `time-off:<day>`, `day-before-vacation`, `east-busy`,
  `east-forecast-busy:<p>`, `max-major-holidays:<n>`, `derived-lock:<role>`, `derived-lock-held:<id>`) with
  `rules.js`'s precedence (published > override > forecast; a standing day beats an override); each assignment carries
  them as `blocked`. `planHolidays` does not call `rules.eligibility`: to the planner a plan day is the surgeon's own
  availability (rule 1), so only this short list applies — `test/holiday-plan.test.js` C pins each item. (Once accepted
  the rows are ordinary locks to `rules.js` / `generator.js`: Generate lists a waived rule in `lockViolations` and keeps
  the slot — N1 pins it; rules doc §8 item 24 (d).)
- **Search.** Per tier, a depth-first walk over the slots (unit by unit, primary then backup) under the pass's hard
  rules — the shape per tier (n = the surgeons who can hold a slot of the tier: each serves floor(S/n)..ceil(S/n) of the
  S = 2 × units slots, at most ceil(units/n) primaries), primary ≠ backup, the 12-month window within the plan, and in
  pass 1 no repeat. Each complete tier plan is scored `[open, shape, repeats, load, primaryRate, sameHoliday,
  unitLength]` and grouped by its per-surgeon (primaries, served) signature, keeping the best and every plan tied with
  it; only the groups with the tier's best `[open, shape, repeats, load]` prefix can be in the best year (those terms
  do not depend on the other tier). Every pair of major × minor groups is then scored with the alternation count in the
  fifth place, and the seeded RNG picks uniformly among the plans still tied. Passes: 1 = everything hard; 2 = no repeat
  soft (only when pass 1 has no plan); 3 = the shape soft and open slots allowed (only when pass 2 has none) — the result
  says which (`search.pass`) and `relaxed` lists every repeat / shape miss kept. Six surgeons: at most 720 plans per tier,
  a few milliseconds; a cap of 3,000,000 per tier warns (`truncated`).
- **Output.** `why` per role holder (his rate or load, his role in the other tier, last year's units, a same-holiday or
  relaxed note, a derived week); `counts[id]` = `before` (per tier: primary, any, eligible, primaryRate, load),
  `lastYearDays`, `plan`; `warnings` name every refused input, a surgeon who can hold no unit of a tier, an alternation
  miss and an OPEN slot with each surgeon's reasons; `search.cost` the winning vector.
- **Proof:** `test/holiday-plan.test.js` (npm chain + CI step "Holiday plan tests"; `test/ci.test.js` pins the
  alignment) — the data (seed block = defaults, the blob, Khan's 9/30 opt-out, the one revision entry), the history
  builder, one section per rule, the 2027 plan on the seed inputs + the 2026 holders, and ten simulated years on the seed
  rules (every limit, no repeat unless a derived week forces it, the rotation exact until a derived-week override and
  caught up by the tenth year). `test/generator-regression.js` restates `holidaysOff` generically for the generator.
- **Judging a plan (steps 3–5).** A plan is the planner's `assignments` shape or `{ <unit>: { primary, backup } }`.
  `holidayPlanCheck(year, plan, opts)` → `{ ok, breaks, soft, open, cost, warnings }`: `breaks` (hard — each `{ rule,
  unit, role, id, text, key }`) are `refused` (the `block` reasons for that slot), `not-in-pool`, `same-person`,
  `max-major` (two majors of the plan inside the 12-month window, history included — the search's `majorOk`),
  `no-repeat` and `shape`; `soft` is the alternation miss; `open` the open slots (not a break); `cost` is the planner's
  vector computed exactly as the search scores a complete plan — for the planner's own plan it equals `search.cost`
  (pinned). `holidayPlanSwapOptions(year, plan, unit, role, opts)` lists every swap of the slot's holder with another
  filled slot's holder and every replacement by another pool member, each judged by the same check (`breaks`, `added`
  vs the plan, `resolved`, `ok`), sorted fewest breaks → cost vector → listing order (deterministic; the seeded draw is
  the planner's alone). `holidayPlanRecheck(year, opts + schedule)` reads the accepted slots (unit days whose row source
  is `holiday-plan-<year>`; one holder per role, else the slot is reported mixed and skipped), judges each on the
  current state with the slot rules (`refused`, `not-in-pool`, `same-person`, `max-major`) and suggests the first option
  that clears it and adds no break (`valid`), else the first that clears it. `holidayPlanAcceptRows(year, plan,
  schedule, { holidays | units, only, today })` builds the rows Accept writes — every planned role locked, source
  `holiday-plan-<year>` (`holidayPlanSource`), note `holidayPlanNote` = "<unit> unit - holiday plan <year>", a roster
  primary clears an external cover, an open plan role keeps what is on file (cleared if it would equal the other role),
  a started unit skipped — and `conflicts`: every planned slot the row already holds differently (locked or not).
  `holidayPlanInputs(year, state)` maps the app's state (`ctxInputs`) to the planner's opts: `time_off` + the away /
  unreviewed East ranges (`derivedEastVacations`), `holidayPlanHistory` over the schedule (its warnings apart), the East
  pieces as they are, seed = the year. `holidayPlanDefaultYear`, `holidayPlanUnitLines` (the notice lines).
- **The card (`index-source.html` `HolidayPlanPanel`, inside `HolidaysCard`, rendered for `isScheduler` only — Setup is
  the scheduler's view anyway).** Testids: `holplan` (the box), `holplan-year`, `holplan-run` ("Plan <year>"),
  `holplan-preview` (`data-year`, `data-pass`), `holplan-row` (`data-unit`, `data-tier`) with `holplan-p` / `holplan-b`
  (`data-id`), `holplan-swap` (`data-unit`, `data-role`; options labelled "keeps the rules" / "adds no break" / "BREAKS:
  <rules>"), `holplan-why`, `holplan-counts` / `holplan-count-<id>`, `holplan-breaks` (`data-count`) /
  `holplan-break` (`data-rule`), `holplan-soft`, `holplan-open`, `holplan-relaxed`, `holplan-warnings`,
  `holplan-swapped`, `holplan-accept`, `holplan-reset`, `holplan-discard`, `holplan-recheck` ("Re-check <year>"),
  `holplan-recheck-list` (`data-year`, `data-accepted`, `data-blocked`), `holplan-recheck-item` (`data-unit`,
  `data-role`, `data-id`), `holplan-recheck-suggestion`, `holplan-recheck-apply`, `holplan-recheck-close`. The plan is
  computed on Plan (inputs = the saved units; unsaved Holidays edits disable Accept); the check, the swap lists and the
  Re-check are recomputed from the live `ctxInputs` on every render, so a vacation or an East refresh after Plan shows at
  once. A swap whose `added` is not empty asks `confirm` naming each rule first. The panel itself never writes: its only
  write is `onAccept`, from Accept and from a Re-check *Apply swap*.
- **Accept (`acceptHolidayPlan(year, plan, meta)` in the App, the card's `onAccept`).** Refuses anyone but the scheduler
  and an unread schedule (`refuseUnreadDay`); `holidayPlanAcceptRows` over the current map; ONE `confirm` naming the
  broken rules (the card's check texts) and the conflicts (Cancel writes nothing); `snapshots.capture("holiday_plan")`
  (label "Before a holiday plan Accept / swap"; a failed capture blocks); re-derived over the current map when a realtime
  row landed meanwhile (a new conflict asks again); `pushUndo` + `setSchedule` + `syncScheduleDays(next)` — the same CAS
  path as every schedule write (POST v1 for a new day, PATCH `?day&version` otherwise, the wipe guard, the conflict
  reload); ONE audit row after the sync with its outcome (`holiday_plan.accept`, or `holiday_plan.swap` for a Re-check
  swap — `{ year, source, units: [{ name, days, primary, backup }], days, changes, replaced, breaks (keys), snapshot,
  outcome, error }`, roster ids, no amounts); once the days are on file the manual-edit notices (`addNotification` +
  `sendEmailNotif` "manual_edit" to the roster holders whose slot changed hands, one message for the plan). No office
  notice and no publish dialog (that stays Settings → Office notifications). `meta.mode "swap"` + `meta.only` write the
  swap's units only.
- **The accepted rows elsewhere.** `generator.js` keeps every slot with `primaryLocked` / `backupLocked` and a holder
  while `respectLocks` is on (the default; with it off, Accept & Publish confirms every locked slot it would replace) —
  `test/holiday-plan.test.js` N1 generates over Thanksgiving and Christmas / New Year's 2027 and finds the rows as
  accepted. `tradeUnitOf` reads the unit from `rulesCtx.holidayByDay` (every stored unit of every year) and the holder,
  never the row source, so a trade or a give of an accepted day moves the whole unit (N2 restates it and pins the source
  text); `apply_trade` moved a locked slot only for the scheduler and cleared its lock (source `trade`) - since revision ab
  (applied 2026-10-26 03:50 UTC) either party applies an accepted trade over a locked slot, holidays included.
- **Proof (steps 3–5):** `test/holiday-plan.test.js` J (the check: the planner's plans break nothing and score
  `search.cost`, every break kind), K (the swap options: each = the check of its assignments, the ranking, a swap twice =
  the original), M (the Accept rows, the conflicts, `only` / `today`, `holidayPlanInputs`, the default year), L (Re-check:
  a newer vacation, East day, rule and roster change, each with its suggestion; applying it clears the slot; a hand-edited
  or mixed unit), N (the generator, the trade unit); `test/data-layer.test.js` [P25] (scheduler-only, the confirm →
  snapshot → sync → audit order, the CAS path only, one audit row with no amounts, the hand-edit notices only after the
  write, no write in the panel but `onAccept`); `test/ui/smoke.mjs` "holiday plan" (Plan 2027 from the served rows, a
  breaking swap asks and a dismissed one changes nothing, Accept with a failing snapshot writes nothing, Accept for real =
  snapshot then one CAS write per unit day with both locks / the source / the note, one audit row, the notices; Re-check
  with a mocked vacation; every write answered by the harness). The 2027 report (on the 10/1 live inputs, beside
  Cowork's hand-worked plan) is outside the repo, in the gate folder of the 10/1 run.
- **Review fixes (10/1).** `same-person` is structural, not a confirmable break (`sql/schema.sql` CHECK
  `schedule_days_distinct_roles` refuses the row): `hplOptions` never offers a move leaving one surgeon in both roles of
  a unit it touches (both units of a swap checked), `holidayPlanAcceptRows` skips such a unit (`samePerson: true`) and
  `acceptHolidayPlan` stops before its confirm. `today` (Central) reaches `holidayPlanSwapOptions` / `holidayPlanRecheck`
  (`opts.today`): no swap with a unit that starts on or before it; a blocked slot of a started unit is listed with
  `started: true` and no suggestion. `holidayPlanAcceptRows` skips a unit that starts ON or before today (`started`,
  with its holders on file), keeps a non-plan note already on a day (`keptNotes`); `holidayPlanWrittenCheck` judges the
  year as Accept will leave it (a full Accept names the added breaks; a Re-check swap with a started partner is refused);
  `holidayPlanConflictLines` groups the replaced slots by unit + role + holder. `holidayPlanRecheck` counts a holder as
  accepted only where the role is locked on the plan row. `holidayPlanInputs` passes `east.eastClear` (the *home* East
  vacation days) and `eastReason` skips the forecast there, as `rules.js`. Rule 4 also looks at Y + 1 when it is on file
  (`repeatYears` / `repeatText`; never in the rates). The notices of an Accept diff the rows last persisted
  (`lastSyncRef`, read only) and a failed / conflicted Accept keeps its "before" rows (`holidayNoticePendingRef`) for the
  next Accept of that year that saves. Tests: holiday-plan D2–D5, F2b, I1, K3, L5, L6, M2–M3b, N1; data-layer [P25].
- **Review fixes 2 (10/1).** `hplOptions` lists no move of a unit that starts on or before `today` (no swap from it, no
  replacement; the card's select reads *started*), and takes `fileHeld` (`hplFileHeld`: per unit, the holders on file
  in a role the plan leaves open - Accept keeps them): `twoRoles` reads each as that role's holder, so no move puts him
  into the unit's other role (Accept's clash branch would clear it - left OPEN). `holidayPlanSwapOptions` reads it from
  `opts.schedule`, `holidayPlanRecheck` from its schedule. The held change notices: `holidayNoticePendingRef[year][day]`
  = `{ before, wrote, unit, swap }`; `holidayPlanNoticeChanges` gives an Accept's notices (the held `before` only while
  the persisted row is still it or the held `wrote`, else the persisted row), `holidayPlanHeldNotices` the card's *Send
  the held change notices (N)* (`sendHeldHolidayNotices`: landed days sent, waiting kept, the rest dropped);
  `holidayNoticeHeld` mirrors the ref for the render. The failure toast is worded per mode and shows on a conflict too.
  An external cover's not-in-pool text reads its label. Tests: holiday-plan K4, K5, M2e, O1, O2; data-layer [P25].

## 21. APP call days (Faraz 10/1; Prompt 29)

*Prepared 10/1-10/2 on `feat/app-call-days`; the database part (report-first) was applied 2026-10-02 19:19 UTC by Faraz
(`apply-app-call-days.sh`, kept outside the repo - section 4.3 and `docs/SCHEMA-REVIEW.md` "2026-10-02 - APP call days"). APP
accounts work from the build that ships Prompt 29's client (pushed on Faraz's go; Prompt 28's client, which it follows, is live
since 2026-10-02 - main `bc6c89e`); then Faraz sets Role = `app` on each APP account in Setup > Users.*

Faraz 10/1: "I want the APPs to be able to add themselves to call days - it would be a feature available to APPs or Me ...
This would also show up on the calendar". **The four decisions (10/1): any day; ONE APP per day; everyone signed in sees it,
not the `?public=1` page; no e-mails, the Activity log only.** The rules doc §1 row "APP call days" states them for the group.
⟶ **11/17 (Prompt 35):** an APP day is now a typed shift with hours (perDay per type, the key day + type + APP) and the APPs
enter their own vacations - section 27.

### 21.1 A flag, not a role

An APP account is a **viewer** account (no roster link) with `user_profiles.is_app = true` - not a new role `'app'`:
(1) both hand-deployed mail edge functions pick followers BY ROLE (`daily-reminder`, `send-notification`), so a new role would
silently stop an APP's follower e-mails until both were changed and redeployed; (2) `followsPatch` clears `follows` on a role
change away from viewer / coordinator - a flag never changes the role; (3) every viewer branch of the client and the policies
keeps working unchanged. Setup > Users shows a pseudo-role **`app`** in the Role select (the option reads `app`, its title "APP: a viewer account that
puts itself on call days" - review 10/2: the 110 px select cut a longer label off; offered once the loaded rows carry the column - `helpers.appColumnState` - or on a row that already is one); `userRoleValue`
/ `userRolePatch` turn it into `{ is_app: true }` on a viewer row (the audit reads "Account <name>: APP on"), `{ role: "viewer",
is_app: true }` on any other row, `{ is_app: false }` back to viewer. `saveUserProfile` refuses an APP with a roster link both
ways ("Refused: an APP account is never linked to a roster id - set the roster link to none first."); the database refuses it
too (`user_profiles_app_viewer`). Only the admin writes `user_profiles` - and an APP's name: review 10/2 pinned `display_name` for an
APP's own row in `user_profiles_self_update` (every signed-in user sees it through `app_call_names`); every other account still
renames itself.

**Where the code treats `viewer` specially, and what an APP gets there** (Prompt 29 item 1; the full 39-row table with line numbers
is A.1 of the Prompt 29 spec, kept with the build documents outside the repo; the database rows are in `docs/SCHEMA-REVIEW.md` "2026-10-02 - APP call days"):
- *Database:* the role default and check, `handle_new_auth_user`, `user_profiles_read` (own row), `user_profiles_admin`,
  `notif_insert`, `prefs_own`, `audit_insert` / `audit_read_own`, the call pay policies and the anon `read_all` loop - unchanged;
  the two self policies re-created with the `is_app` pin (and the APP `display_name` pin); NEW `user_profiles_app_viewer` and
  `silvis_is_app()`.
- *Client, changed for an APP:* `isApp = isViewer && userProfile.is_app === true`; the APP keeps the Mine tab (labelled "Mine")
  where a plain viewer has none - My APP days, then the Following cards; Settings > Account reads "(APP)" (a nameless APP: "an
  APP account", not "a read-only account"); Setup > Users' pseudo-role `app` and the roster-link option "none (viewer / APP /
  coordinator)"; `saveUserProfile`'s APP-unlinked refusal, its last-admin refusal covering `app`, the "APP on / off" audit words;
  `profilePollMerge` compares `is_app`.
- *Client, unchanged (an APP is still a viewer):* `notifVisibleTo`, the failed-profile fallback, `payVisible` (no pay), the vacation
  lead note, the unlinked banner, Waiting on you, the read-only Time off card, no trades card, the full-schedule calendar feed,
  the Follows column and `FOLLOWER_ROLES` / `followsPatch`.
- *Edge functions:* unchanged - an APP keeps the follower e-mails (its role stays viewer).

### 21.2 The database (`sql/migrations/2026-10-02-app-call-days.sql`, revision v; `docs/SCHEMA-REVIEW.md` "2026-10-02 - APP call days")

- `app_call_days` (`day date primary key` - the one-APP-per-day rule is the key; `profile_id` -> `user_profiles` on delete
  cascade; `source` app / scheduler; `created_by`; `created_at`): one SELECT policy for `authenticated` (every signed-in role),
  anon's privileges revoked (an anon read is refused - never a silent 200 + []), no write privilege for anyone.
- `silvis_is_app()`, `app_call_names()` (stable; display names of the holders, of the caller's own APP profile and - for the
  scheduler - of every APP; never an email, never a role), `save_app_days(p_profile, p_add, p_clear, p_replace)` - the only
  write path. Refusals before any write (PostgREST 400, message "<TOKEN>: <text>"): AP001 not an APP or the scheduler / no APP
  named; AP002 another APP's days, a replace from an APP, a held day removed by an APP; AP003 the profile is not an APP; AP004 an
  empty day, a day that is not a calendar day (`infinity` / `-infinity`, review 10/2 - the table checks `isfinite(day)` too), more
  than 400 days, a day both added and removed; AP005 a day another APP holds ("<M/D> already has <name> -
  nothing was saved"); AP006 a past day (Central) for the APP - the scheduler is exempt; AP007 the scheduler's stale picture.
  One advisory lock per save, all or nothing, idempotent (a re-sent Save is safe). It writes the ONE `appdays.save` audit row
  ("<APP>: on call 12/2, 12/3" / "removed 12/3" / "on call 12/2 (was <other APP>)") - an unlinked viewer cannot insert audit
  rows, so the client writes none. No notification row, no e-mail.
- A profile that stops being an APP keeps its rows (the scheduler clears them); deleting the account removes them (the audit
  rows stay). Not mirrored into the blob, `client_versions`, the snapshots, the data export or a factory reset.

### 21.3 The client

- **config.js `appDaysDb`** - the only client file that names the table and the two functions. `load()` reads only with a
  fresh user token (`skipped` otherwise - no request), pages the table by 1000, then GETs `app_call_names`; it answers `ok |
  unavailable | failed | skipped` and stops at the first non-2xx (`helpers.appDaysReadFailureState`: 404 PGRST205 / PGRST202 /
  42P01 = `unavailable`, "APP days are available after the next database update." - ⟶ 11/17, Prompt 35: "APP shifts and vacations are
  available after the next database update.", `helpers.APP_DAYS_UNAVAILABLE_TEXT`; revision ac's 400 42703 reads the same). Ship review 10/2: the pages carry
  `db.queryAll`'s guards (each later page starts ON the previous page's last `day`, which must come back first; a page over 1000 rows or more than
  `APP_DAYS_MAX_PAGES` pages is `failed`; one set of headers per read). `save()` = ONE `authFetch` POST with exactly
  `p_profile`, `p_add`, `p_clear`, `p_replace`.
- **index-source.html** - `isApp = isViewer && userProfile.is_app === true`; `appDaysAllowed = !isPublicMode && authUser &&
  userProfile && !profileLoadFailed` (every signed-in role, never `?public=1`); `loadAppDays` (a signed-in load's parallel batch - the
  re-run that follows the profile read, §4.8 -, the 60 s `refreshAll`, after every save; the account-change effect resets and owes
  the first read, run there a tick later only when no load run paid it; no realtime subscription; a failed read keeps the last
  rows - said in the load's ONE combined toast (key `appDays`; the merge with main, 10/2), quietly on the poll, with a toast of
  its own only on an explicit reload: Retry, a Save, the editor, a Users switch - review 10/2, a named deviation from spec D.3's
  "toast once", since every role shares the poll; while it lasts the grid's legend (`legend-app-failed`) and the day summary
  (`editor-app-summary-failed`) say it in place - never the look of "no APP days"; a first read with no fresh token says "APP
  days not loaded yet" in the legend (`legend-app-unread`), the day summary and the scheduler's editor, and "Sign in again to
  load the APP days." on My APP days - ship review 10/2 (⟶ 11/17, Prompt 35: "APP shifts and vacations not loaded yet" - the
  legend adds " - the A lines and APP vacations may be missing" - and "Sign in again to load the APP shifts." on My APP shifts); one read of an account in flight at a time: a quiet read or the load's
  collector joins a read already out, an explicit reload reads anew - §4.8); My APP days' save errors stay in the card (`appdays-error`, role=alert, until the next tap /
  Save / Discard) - they are not toasts, so Do first 8's toast model (stay, count, Recent errors, the lift) does not apply to
  them; `appByDay`
  (`helpers.appDaysByDay`, `{}` on `?public=1`).
  - The month grid: a third line `data-testid="cal-app"` "A <last name>" (italic, no pill, `THEME.appText` - light #86506A,
    dark #DDAFC2; the line never overflows; on a phone the name gives way to `cal-app-code`, `helpers.appGridLabels` - at most four letters, distinct between the APPs - since 10/3), the hover's "APP <name>", and the legend line `legend-app`
    only when a day of the grid has an APP.
  - The day editor: the summary's `editor-app-line` (the full name; a You chip on the APP's own day) for everyone but the
    scheduler; the scheduler's `editor-app-block` (the holder, a select of every APP, **Set APP** = set / change with
    `p_replace`, **Clear APP**; "Saved at once - separate from Save below."; past days allowed) - shown only when there is
    something to show, so nothing changes while no APP account exists.
  - My schedule > **My APP days** (`AppDaysCard`, module scope): a phone month of day buttons (`appdays-cell`, states past /
    past-mine / taken / mine / add / remove / free - `helpers.appDaysCellState`); a tap drafts (`appDaysToggle`), Range and
    Paste dates add every free day and name the skips (`appDaysPlan`), Save sends the draft diff as ONE request
    (`appDaysDraftDiff` -> `saveMyAppDays`; more than 400 days refused before any request; a stale refusal AP002 / AP005 / AP006
    / AP007 reloads the picture and drops the drafted days it made impossible - `appDaysDraftPrune`, which with `today` also drops a
    drafted day that turned past while the card was open, and `appDaysDraftDiff` never counts one - review 10/2); a failed reload
    reads "Couldn't load the APP days - the calendar below may be out of date." (⟶ 11/17: "Couldn't load the APP shifts - the calendar
    below may be out of date.") with Try again; the words come from
    `appDaysErrorWords`; "Your next APP days: ...". An APP keeps the Mine tab (labelled "Mine"); its Following cards follow the
    card when it follows anyone. Since 10/3 (fix/painter-dark-mode): a drafted tile carries the unsaved mark "*" (`appdays-unsaved`) and a key line, and leaving Mine (a tab, an Alerts row, Sign in again, an update banner's reload) with unsaved taps asks first (`onDirty` -> `appDaysDirtyRef` -> `setView` / `leaveMineOk`, `helpers.appDaysLeaveWords`; Cancel stays), as does closing or reloading the page (`beforeunload` - a desktop browser, or an Android browser on a reload: iOS never fires it and closing the app from a phone's switcher skips it, so the APP saves first).
  - Settings > Account reads "(APP)". The grid's short name drops trailing credentials written without a comma (`appShortName`:
    "Pat Appleton PA-C" -> "Appleton"; capitals only, so a surname "Do" stays).
- **Untouched:** the generator, `rules.js` / eligibility, offers, trades and give-away, the open-shifts board, Totals, pay, the
  calendar feeds and the ICS downloads, the share page / printable / ER panels / week rows / CSVs, the office digest, every
  e-mail and edge function, `describeDbError`, the blob, snapshots, the data export.

### 21.4 Tests and the apply order

- `test/data-layer.test.js` [P29] - every helper (edges included), `appDaysDb` in the vm sandbox (skipped / two pages / the
  names GET / unavailable / failed / one POST with exactly the four keys; since the ship review 10/2 the paging guards: the
  limit ignored, offset ignored, a moved table, an endless table, one identity per read), `loadAppDays` (with the single-flight
  joins, ship review 10/2), `saveMyAppDays` and `saveAppDayFromEditor` (the editor's refusal words, ship review 10/2) lifted verbatim,
  and the pins (the gates, the one write path, the REST paths named in config.js only, no client audit / notification /
  e-mail, the day editor's controls only under `canEdit`, `BLOB_KEYS` / `FOLLOWER_ROLES` unchanged); `test/ui/contrast.mjs`
  the APP rows per theme; `test/ui/smoke.mjs` "Prompt 29: APP call days" with the table and functions mocked (APP A adds two
  days, APP B is refused on one, A removes one; a surgeon, the coordinator and a plain viewer see it without controls; the
  scheduler sets / changes / clears; Setup > Users; `?public=1` and the share page show nothing; the "absent" state; since the ship review 10/2 the scheduler's Set APP during an
  outage - save 503, reload 500 - keeps the save's words under the failed line (5b), and a failed read with Realtime joins answered
  is ONE read with the load's toast (8c)). The
  database side: the probe (69 cases), the pre-check, verify-rls section 18, the schema test pins (the DB lane's). The
  integration cross pins (`test/data-layer.test.js` [P29] "cross pins") read the migration and hold the client to it: the
  four RPC keys = the function's parameters, `APP_DAY_CODES` = the codes and tokens it raises, the return keys, the GET of the
  stable `app_call_names` and its OUT columns, the table's columns, the smoke mock's refusal words, this guide's 4.3 bullet.
- Apply order: pre-check -> probe BEFORE (`PROBE_SETUP` absent) -> the migration -> probe AFTER (69 cases) ->
  `SILVIS_APP_DAYS_APPLIED=1 bash scripts/verify-rls.sh` -> the record step -> the client push on Faraz's go (after Prompt
  28's client) -> Faraz switches the APP accounts. *As run: everything up to the record step on 2026-10-02 (applied 19:19:27
  UTC; the record step made section 18 strict and dropped `SILVIS_APP_DAYS_APPLIED`); the client push and the account switch
  follow, on Faraz's go.* A rollback after the client push only empties the APP features (the client
  reads a missing table / function as "unavailable").

## 22. Phone push (Faraz 10/2; Prompt 30) - "Davenport's look, Silvis's own push"

Trigger: Fierce's trade request reached his e-mail but nothing showed on his phone. Faraz chose (10/2 6:40 PM) Davenport's
user-facing pattern on Silvis's own transport: **Web Push with VAPID** through Silvis's own service worker, the
`push_subscriptions` table and a fan-out inside `send-notification` - **no OneSignal** (two OneSignal apps on one origin
conflict; Davenport's OneSignal worker sits at the origin root `https://fkhan628.github.io/` and is never touched, nor its
OneSignal app or the Davenport repo). The binding contract is `push-design.md` (gate folder `run-2026-10-01/push/`); the
database half is `sql/migrations/2026-10-03-push-notifications.sql` (revision w, `docs/SCHEMA-REVIEW.md`), the server half
`edge-functions/send-notification/index.ts` (its `@webPush` / `@pushPlan` blocks, `edge-functions/README.md`). Order:
apply -> `setup-push-keys.sh` -> deploy send-notification -> the record step -> the client ship on Faraz's go -> each person
taps Enable phone notifications on each device. The first three ran on 2026-10-03 (the record step: `docs/SCHEMA-REVIEW.md`, `edge-functions/README.md`):
the migration applied 16:30:43Z (probe AFTER 51 / 51, verify-rls 469 / 0 with section 19 graded strictly), the VAPID keys set by
`setup-push-keys.sh --rotate` 16:35:42Z (replacing the pair the 03:29Z incident had set), send-notification v12 deployed 16:37:59 UTC
(the re-download byte-identical to the repo file); since the record step section 19 of `scripts/verify-rls.sh` is strict and
grades 19i with no flag. Phone push works from the build that ships this client.

### 22.1 Transport and the worker

- **`sw.js`** (repo root, served beside the page; registered with scope = the app folder, `/Silvis-Call-Schedule/` live,
  `updateViaCache: "none"`). Two jobs only, no fetch handler, no cache: `push` ALWAYS shows a notification (title / body /
  tag / tab / day from the payload `{ v: 1, title, body, tag, tab, params?: { day } }` when valid, else the generic
  "Silvis Call - Open the app for details." - iOS drops subscriptions that receive silent pushes); `notificationclick`
  builds `./?tab=<view>[&day=YYYY-MM-DD]` itself from the whitelist `PUSH_TABS` (calendar, openshifts, myschedule, timeoff,
  settings, setup - the same literal in `helpers.js`, `sw.js` and the edge function), relative to its scope - never a URL
  from the payload - and focuses an open app window + `postMessage({ type: "silvis-push-open", tab, day })` (no reload; a
  dirty day edit is kept unless the person confirms discarding it - the app asks the editor's own question first, review
  10/3 - and an APP's unsaved My APP day taps unless it confirms leaving Mine - §8 fix/painter-dark-mode spec F), or opens
  a new window when none is open.
- **Finding the worker:** `config.js` `pushDevice.registration()` filters `getRegistrations()` to scope === the app folder
  AND script === `<folder>sw.js` (query stripped). Never `navigator.serviceWorker.ready` / `getRegistration(url)`: on
  fkhan628.github.io both fall back to Davenport's root registration, whose scope covers the Silvis folder too.
- **The folder** is the head script's `silvisResetBase()`, exposed once as `window.__silvisAppBase` (the reset and the push
  worker agree on one base; a last segment without a dot, other than `index`, reads as a folder).
- **The update reset keeps it:** `keepRegistration` (the head script) keeps `<folder>sw.js` - compared without its query /
  fragment - beside any OneSignal script; a `sw.js` in a subfolder scope, or another Silvis-scoped script, still goes. Without
  this every Silvis update would drop the device's phone notifications.
- **Davenport's reset has the mirror bug** (its `nukeAndReload` unregisters every non-OneSignal registration on the origin,
  Silvis's included). Davenport stays unchanged; Silvis **re-arms itself** on start (22.3).

### 22.2 What the person sees (Settings > Notification settings > Phone notifications - every signed-in role)

The first box of the card, above Email, in Davenport's layout (helpers `pushStateWords` / `pushTestWords` / `pushDiagLine`):
a badge ("Subscribed on this device" green / "Blocked" red), the line "Turn this on once on each device you want alerts on.
iPhone / iPad: first Share > Add to Home Screen, then open the app from that icon.", the state line (on: "On for this device
(<label>)."; off: "Off for this device." - after a failed re-arm "... - tap Enable phone notifications to turn it back on."; iPhone / iPad Safari
outside the Home Screen app: add to Home Screen, open from the icon, **sign in there once** (the Home Screen app has its own
sign-in, separate from Safari), then tap Enable phone notifications; blocked on a computer / Android: "Blocked for <host>" + " - this also affects
the Davenport app" on fkhan628.github.io (permission is per origin) + the site-settings hint - in an installed Android app
(standalone, no address bar) instead "open your phone's Settings > Apps > Silvis Call (or Chrome / the browser you installed it
from, if Silvis Call is not listed) > Notifications, allow them, then reopen the app and tap Enable phone notifications." (review
fix 10/11: the installed app's own entry first - an app installed from Chrome is most likely its own Android app (a WebAPK, named
after the manifest's short_name) that holds the site's notification switch on Android 13+; the browser's entry is the fallback
for a shortcut-style install. Not yet checked on a real phone, including whether Settings lists it as Silvis Call or by its full name);
blocked in an iPhone Home Screen app: Settings > Notifications > Silvis Call; unsupported), the buttons **Enable phone notifications** (off), **Turn off** (on - a
deliberate addition beside Davenport's four), **Diagnose**, **Reset subscription**, **Send test** (everyone, to his own
devices; hidden while Blocked), a monospace message box, and "Which events reach your phones": two switches (`schedule_updates_push`,
`trade_updates_push` - a linked surgeon's own row, a follower's own row by profile_id, editable only once his row was read),
shown only when `notifPrefsDb.pushColumns()` reads "ok" (else "Phone switches are available after the next update."); an
unlinked account that follows nobody reads that only its own tests reach its phones. Nothing on `?public=1`. Revision z (22.5 -
its database half applied 2026-10-22 04:33 UTC, `daily-reminder` v10 deployed 2026-10-22 23:18:10 UTC) adds a third switch, "Reminder the day before my
call" (a follower: "Reminder the day before their call") on `shift_reminders_push`, shown only when its OWN probe
`notifPrefsDb.reminderPushColumn()` reads "ok" - never by widening `pushColumns()`, so a missing column hides that one switch,
never the two live ones; the note under the switches then reads "These cover every device you turned on; reminders arrive at the
hour set under Email." (until then "These cover every device you turned on. Reminders stay e-mail only for now.").

**Push UX (b)-(f) (10/11) - what each state shows** (`helpers.pushCardParts(state)` decides the lines and buttons; the card
reads it). (b) The **Pop-ups on this device** box below (pop-ups while the app is open - not phone push) names its buttons for
what they do: **Allow pop-ups** (`data-testid="popup-allow"`, only while the permission is not asked yet) and **Show a test
pop-up** (`popup-test`); its lines follow ("Not allowed yet - tap Allow pop-ups.", "... tap Allow pop-ups first."); the box
title stays and the push box's **Send test** keeps its name. Review fix (10/11): **Show a test pop-up** shows a pop-up and
nothing else - the test e-mail it used to send a linked surgeon behind the button's back moved to its own **Send a test
e-mail** button in the Email box (`email-test`, a linked surgeon only; its line `email-test-state` comes from
`helpers.emailTestMessage` and says "sent" only for an ok answer with a delivery). Follow-up (10/11): the box's Blocked line
(`notifPermissionText(permission, pushInfo)`) names the same place as the push card's - an iPhone / iPad Home Screen app's
Settings > Notifications > Silvis Call, an installed Android app's Settings > Apps > Silvis Call (the browser as the fallback) -
and only a browser tab keeps "the browser's site settings". Follow-up (10/12): the box's permission is no longer read once at
start - `refreshPushState` hands it the push card's reading, and a `visibilitychange` listener (never on `?public=1`) re-reads it,
and an open card's push state, when the app returns to the front - so after allowing notifications in the phone's Settings
neither box keeps saying Blocked. (c) Safari on an iPhone / iPad (`ios-home-screen`): the state
line is the ONE instruction - the generic "Turn this on once..." line and all four buttons (Enable phone notifications,
Diagnose, Reset subscription, Send test) are hidden, since none works outside the Home Screen app; the phone switches stay
(they cover every device); in the Home Screen app (standalone -> `off`) nothing changes and Enable is offered. (The Account
card's biometric-unavailable line is another feature and keeps its own iPhone hint.) (d) Reset's message: "Reset done. Close
and reopen the app (or reload the page), then tap Enable phone notifications." (a Home Screen app has no reload). (e) Blocked:
Send test is hidden (it cannot reach this device); the phone switches stay EDITABLE - they cover every device of the account
and the card cannot know whether another one works, so disabling them could lock out a person with a working phone - greyed
(`dkSubtext`) with the note "This device is blocked (see above), so nothing reaches it. These switches still apply to every
other device you turned on." (`push-prefs-blocked`); Diagnose and Reset subscription stay. (f) `pushStateWords` takes
`opts.standalone` (the card passes `pushDevice.state()`'s `standalone`): Blocked + standalone + device Android (iOS keeps its
own line) reads the phone's-Settings wording above; a browser tab and an installed computer app keep the address-bar wording.

**Push UX 1(a) (10/10) - one "Enable" per thing it turns on.** Collapsed, Notification settings used to leave the Account
card's Biometric "Enable" as the only Enable in sight, so a surgeon told "tap Enable" could enrol Face ID instead. Now the push
button reads **Enable phone notifications** (every "tap Enable" hint follows; the "tap Reset subscription, then Enable" family
stays word for word, because PS004 / PS006 raise it from the database), the Biometric button reads **Enable Face ID / Touch
ID**, and Settings opens Notification settings by itself while this device's push state is `off` or `ios-home-screen`: once per
account per page load (decided on Settings once the state is known - a visit after it arrived, or its arrival during a visit;
`pushAutoOpenRef`), a close sticks, a tap on the header is never overridden (`toggleSettingsCard` records it), and never when on
/ blocked / unsupported or on `?public=1`. The open / closed state stays in memory (`openSettingsCards`): a reload starts it
closed, and with push still off the first Settings visit after the reload opens it again. Its header carries
`data-testid="notif-settings-toggle"` and `aria-expanded`.

### 22.3 The flows (`config.js` `pushDevice`; contract 3.4)

- **Enable** (Davenport's `requestPushPermission`): iPhone outside the Home Screen app -> the line, stop; unsupported -> stop;
  `Notification.requestPermission()` is the FIRST await (Safari keeps the tap's gesture only that long); not granted -> "Permission
  was not granted..."; the public key (prefetched when the card opened, else `GET send-notification?vapid=public`; 404 / 405 /
  503 -> "available after the next update"); `registration(true)` active within 10 s (else "Not ready yet - wait a few seconds
  and tap Enable phone notifications again."); `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` (an InvalidStateError from
  an old key: drop it, subscribe again); `rpc/save_push_subscription` with exactly `{ p_endpoint, p_p256dh, p_auth, p_label }`
  - since revision z (22.5), when this account's own flag is on the device, `rpc/replace_push_subscription` with those four keys
  plus `p_replaces` = the flag's hash, so the earlier row for this device goes in the same transaction (the plain save while the
  function is missing) -
  (a refusal unsubscribes what was made, writes no flag and shows the function's words - PS001-PS007); the flag
  `silvis-push-on-<profileId>` = `{ v: 1, ep: <first 16 hex of SHA-256(endpoint)>, at }`; after 1.5 s a read-back (the
  subscription + the status RPC) -> "Subscribed (as <name>)." or "Permission granted, but this device is not registered yet -
  reload the app and check again."
- **Turn off:** `rpc/delete_push_subscription` (endpoint in the body) -> `unsubscribe()` -> the flag cleared; the worker stays.
  **Reset subscription:** the same plus unregistering ONLY the Silvis worker -> "Reset done. Close and reopen the app (or reload
  the page), then tap Enable phone notifications." (push UX d, 10/11: a Home Screen app has no reload).
- **Re-arm on start** (once per account per page load, after this account's profile read; never on `?public=1`; never a
  prompt): permission not "granted" -> no call at all (the card shows Off / Blocked; the flag stays for a later re-allow); a
  subscription with this account's flag and the same hash -> nothing; another hash (the browser moved the endpoint) -> re-saved
  silently; a subscription without the flag -> the status RPC decides (ours: the flag comes back; not ours: unsubscribed
  locally - a shared PC); the flag + permission + no worker / no subscription (a Davenport update's reset) -> re-register,
  subscribe silently, save, new flag; any failure -> "needs-tap" (the off line asks for a tap). The server drops the old
  endpoint on its next 404 / 410. Since revision z (22.5): both silent saves go through `pushDb.saveReplacing` - the flag's hash
  names this account's row for the old endpoint, which the server deletes with the save (one transaction; only the caller's
  own row, never the endpoint being saved); a refused re-save of a moved endpoint is "needs-tap" too (it read "skipped" while
  the card still said On); and `pushDevice.state()` counts the flag as on only when its hash is the current subscription's (in
  its own try - without `crypto.subtle` the reading is today's). After a rollback (the function missing, as before the 2026-10-22 apply),
  the plain save, and the old endpoint goes on its next 404 / 410 as before.
- **Sign-out** (`handleSignOut`, and `signOutForLink` before its sign-out): `pushDevice.teardown(id, 4000)` BEFORE
  `auth.signOut()` - the row delete with the still-valid token, THEN `unsubscribe()`, the flag cleared; capped at 4 s, never
  blocking. **An in-place account switch** (`adoptSignedInUser`'s different-account branch): `pushDevice.dropForeign(newId)` -
  the previous account's subscription is unsubscribed locally (its token is dead; the server drops the row on 404 / 410) and
  other accounts' flags go.
- **Tap-to-open:** an effect reads `helpers.pushDeepLink(location.search)` ONCE when signed in, strips `tab` / `day` with
  `history.replaceState` (`_v` and the rest kept - a refresh does not repeat it), `setView(tab)`, and a day opens through
  `goToDay` once the data is loaded (its unread-schedule refusal applies). An open window gets the worker's
  `silvis-push-open` message (`helpers.pushOpenMessage`, the same whitelist). A trade opens Time off (a follower's: his
  Following view), a manual edit the calendar on the edited day (`saveDayEdit`'s manual_edit mail data carries `day`), open
  shifts the board, offers Time off (closed: Setup).
- **The e-mail switches** stay as they were; once the push columns exist a prefs save also names `trade_updates_push` /
  `schedule_updates_push` (`notifPrefSaveRequest(owner, cur, now, { push: true })`), never before (a missing column would be
  refused).

### 22.4 Privacy and tests

- The endpoint and keys are capability secrets: they travel only in POST bodies (save / delete / status), never in a URL, a
  log line, localStorage (the flag holds a hash), a response the owner can read back (column grants) or the page; Diagnose
  says worker / permission / subscribed / saved on the server / signed in as - never the endpoint or a key.
- `test/push.test.js` (in the chain, build.yml step + paths with `sw.js`): the helpers, `sw.js` in a vm sandbox, `config.js`
  `pushDb` / `pushDevice` against fake workers (a root OneSignal registration and a `ready` that resolves to it),
  PushManager, Notification, localStorage and fetch, `handleSignOut` / `signOutForLink` lifted and run, source pins, and the
  contract's mutants (each must turn its check red: no sw.js keep rule, a re-arm prompt, the unsubscribe before the delete, a
  silent push on bad JSON, a click opening `data.url`, `ready` for the registration, an unstripped deep link, Blocked without
  the host, ...). `test/data-layer.test.js` XR: `silvis-push` (and its `?v=` / `#` variants) kept, a subfolder `sw.js`
  unregistered, `__silvisAppBase` in both branches; the DF4 lifts run `dropForeign`. `test/ui/smoke.mjs` "Prompt 30" (its own
  contexts under `/Silvis-Call-Schedule/`, Supabase answered locally, Notification / pushManager faked by an init script, the
  real `sw.js` registered): Enable -> the save body + badge + "Subscribed (as ...)", Diagnose, Send test, the phone switches,
  the version-change reset keeps the worker, re-arm after a wiped registration with no prompt, the deep link + `?tab=evil` +
  the open-window message, Turn off, Reset (the root dummy survives), the columns absent, sign-out order (delete ->
  unsubscribe -> logout), Blocked for the host, `?public=1`, iPhone Safari (the Home Screen line once, no push button - push UX (c)) and the
  Home Screen app (Enable phone notifications offered) at 390 px with screenshots. The shared route answers every push request on every other page
  (never the live project).
- Push UX 1(a): `test/push.test.js` lifts the auto-open effect and the header's toggle out of `index-source.html` and runs them
  (off / iOS open; on / blocked / unsupported stay closed and are decided once; not yet known, another view, `?public=1` and
  signed out decide nothing; a header tap before the state is known wins; a different account decides again; an open card
  keeps the same state object), with four mutants (the tap not recorded, no once-per-account guard, every state but on, any
  view). The smoke opens the card only through `openNotifSettings` (it reads `aria-expanded`, so a tap never closes a card that
  opened by itself) and checks the auto-open with no header tap, no bare "Enable" button on Settings, the sticky close across a
  tab switch, and the card left closed after a reload with push on.
- Push UX (b)-(f) (10/11): `test/push.test.js` checks `pushCardParts` per state, the installed-Android Blocked line (it names
  the installed app's own Settings > Apps entry - `manifest.json`'s `short_name` - first and the browser only as the fallback,
  review fix 10/11; and that a browser tab, an installed computer app and iOS keep theirs), `pushDevice.state()` handing
  `standalone` back for a display-mode-standalone Android fake, and Reset's close-and-reopen message; it lifts the card's IIFE and the Pop-ups box out
  of `index-source.html`, compiles them with Babel (classic runtime) and runs them on a `React.createElement` stub (Safari: no
  push button, no generic line, "Add to Home Screen" once, the switches kept; the Home Screen app: Enable; Blocked: Diagnose /
  Reset subscription only, the switches enabled and greyed with the note - for a surgeon and a follower whose row was read; an
  installed Android app's Blocked line through the card; the Pop-ups buttons per permission), with a mutant per behaviour
  (the old Pop-ups names, the generic line / Enable / Diagnose / Reset / Send test unguarded or offered in Safari, Send test
  while Blocked, the switches disabled / not greyed / without the note, the old Reset message, the Android branch dropped or
  naming Chrome's entry first, the card or `state()` not passing `standalone`). `test/data-layer.test.js` SD4 pins the Pop-ups
  names. The smoke's "Prompt 30" section: Reset's message; Blocked shows only Diagnose / Reset subscription and the note, and a tap on a phone switch still
  saves; iPhone Safari shows the Home Screen line once, no push button, no generic line, the switches; a new step opens an
  installed Android app (Android UA, `matchMedia("(display-mode: standalone)")` faked) with permission denied and reads the
  phone's-Settings line with no Send test (screenshot `p30-push-card-android-app-blocked-412.png`); Settings declutter reads
  the Pop-ups buttons.
- **Integration cross pins** (`test/data-layer.test.js` [P30], like Prompt 29's): they read the migration, the edge function
  (its `@pushPlan` / `@webPush` / `@sendGate` blocks, lifted) and `sw.js` (run in a sandbox) and hold the client to them - the
  three RPCs' names and parameters = what `config.js` posts (and verify-rls 19b-19d); `PUSH_CODES` and every refusal sentence
  = the migration's raises; the return keys the client reads (and the smoke mock answers); the two `*_push` columns on every
  side; one endpoint regex (the constraint, the function, `helpers.js`, the edge); the key / label shapes; the two routes and
  their order in the handler; and every payload the edge builds (each category, person / follower / the test, plain / long /
  emoji / empty messages) shown by `sw.js` unchanged and read back to the same view by `pushDeepLink` / `pushOpenMessage`.
  Integration fixed two seams there: `sw.js` counts the body in characters, as the edge cuts it (an emoji is two UTF-16 units,
  so a legal 180-character body used to turn generic), and `pushDb.sendTest` reads a pre-Prompt-30 function's role-gate 403
  ("not allowed: role viewer may not send notifications" - the test route never answers 403) as "needs the next update", like
  its 400 for a surgeon.
- Not in this prompt: the 6 AM / Monday reminder (daily-reminder) and its `shift_reminders_push` switch - built since as
  revision z's day-before shift reminder (22.5: its switch since the 2026-10-22 apply, its push with `daily-reminder` v10 - deployed 2026-10-22 23:18:10 UTC); suppressing the duplicate desktop pop-up for the same event.

### 22.5 Revision z - the push follow-ups (Faraz 10/20, "finish the backlog"; the database half APPLIED 2026-10-22 04:33:15Z, `daily-reminder` v10 DEPLOYED 2026-10-22 23:18:10 UTC)

The push follow-ups report (10/20, history - `docs/HISTORY.md`) with every recommended decision. One migration, revision z
(`sql/migrations/2026-10-20-push-followups.sql`, Faraz's `apply-push-followups.sh` - section 4.3; D17: B's function and C's
column, each with its own rollback lines - `docs/SCHEMA-REVIEW.md` "2026-10-20 - phone push follow-ups (revision z)"); one
redeploy, `daily-reminder` v10
(`edge-functions/README.md` section 3, "Deploy record - push reminders (revision z)"); `send-notification` unchanged (A, D1: its
header's Prompt 30 wording keeps waiting for its next source change).

- **B - the re-arm's stale rows (D2-D7).** A silent re-arm (a moved endpoint, or a registration Davenport's reset wiped) used to
  INSERT a new row beside the old one, which went only on the account's next push (404 / 410) or a Send test, and counted
  against the 10-device cap meanwhile. The wrapper `replace_push_subscription(p_endpoint, p_p256dh, p_auth, p_label,
  p_replaces)` deletes the caller's own row whose endpoint hashes to `p_replaces` (the device flag's 16 hex), then runs the
  unchanged `save_push_subscription` - every refusal, the cap and the audit row stay save's; no audit row for the replaced row
  (D3). `config.js` `pushDb.saveReplacing` sends it only with a well-formed hash and falls back to the plain save when the
  function is missing (404 PGRST202 / 42883 - after a rollback, as before the 2026-10-22 apply); a refusal is answered, never retried as a
  plain save. The re-arm's two saves and Enable (D4, this account's own flag) go through it; a refused re-save of a moved
  endpoint answers needs-tap, and `state()` reads Off for a flag whose hash is not the current subscription's (D5 - the card no
  longer says On while the server holds no row). No server-side prune (D6); Davenport's reset is not changed from here (D7). The
  no-flag cases (site data cleared, an in-place account switch) still wait for the next 404 / 410 or a Send test.
- **C - the day-before reminder as phone push (D8-D16).** The day-before shift reminder only (D8; the Monday open-shifts and the
  offers crons stay e-mail). `daily-reminder` gains send-notification's `@webPush` / `@pushPlan` blocks and device glue, copied
  byte for byte (D9 a - pinned identical by `test/edge-functions.test.js`), and its own plain-JS `@reminderPush` block: after the
  follower e-mails, in its own try, the person on call tomorrow at his reminder hour (D11: `reminder_hour_central`, else 17) and
  every follower of that surgeon at his own hour (D13) get "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 -
  backup Khan." (a follower: the e-mail's line under "Silvis Call (following Dr. X)") - tag `silvis-reminder-<yyyymmdd>-<role>`,
  a tap opens My schedule (D14) - on `shift_reminders_push` alone, default on (D10), whatever the e-mail switch or address
  (D12). The answer gains `push` (roster ids, follower tags, notification tags - never an endpoint, a key or the words); a
  dryRun plans and counts devices (`select=id,profile_id`) and sends nothing. The client: the third phone switch on its own
  probe (D15 - 22.2) and its save key (`notifPrefSaveRequest(..., { reminderPush: true })` only after that probe read ok).
- **Order (D16).** The SQL apply - `apply-push-followups.sh`, its steps in the order the migration header and
  `docs/SCHEMA-REVIEW.md` "The order" give them: the pre-check, probe BEFORE (PROBE_SETUP), the Prompt 30 probe BEFORE (its 51
  cases), APPLY, the gate after, probe AFTER (its 46 cases), the Prompt 30 probe AFTER (the same 51), the paste-back - then the
  client (the switch visible - tell the group: D10 makes it on for everyone), then the `daily-reminder` deploy LAST (the hourly
  job pushes within the hour), then the dryRun; the rollback in reverse - the backed-up v9 FIRST, then the SQL (with the column
  gone and v10 still live, a missing key would read as on). Either half of the client works before the apply and after a
  rollback: a missing function or column reads as "unavailable". *As run: the client went first - 2026.10.20b (built 2026-10-21
  03:29:56Z - 10/20 in Central time, the version's date) shipped before the apply and fell back until it; the apply followed
  (2026-10-22 04:33:15Z, about 25 hours later - `docs/SCHEMA-REVIEW.md` "2026-10-20 - phone push
  follow-ups (revision z)"); the `daily-reminder` v10 deploy followed, LAST - 2026-10-22 23:18:10 UTC by Faraz, its dryRun `200` at
  2026-10-23 00:18:57Z, its first live push not observed yet (`edge-functions/README.md` section 3).*
- **Tests.** `test/push.test.js`: `saveReplacing` (the five keys, the fallback on PGRST202 / 42883, a refusal never retried, no /
  a malformed hash -> the plain save), the re-arm (the wrapper with the flag's hash; needs-tap on PS007 / offline with the old flag
  kept; the fallback), Enable (its own flag's hash, never another account's), `state()` (a stale flag reads Off; no
  `crypto.subtle` keeps today's reading), the column's own probe and save key, the card's third switch per probe state, and a
  mutant for each. `test/edge-functions.test.js`: the copies identical, the `@reminderPush` block run, and the real handler
  (types stripped, a fixed clock) against a fake Silvis / Resend / push service - the e-mail part equal to the pre-z logic for
  every input, the decrypted pushes, 404 / 410 / 500, dryRun, the missing secrets and table; mutants bind. `test/data-layer.test.js`
  [Z] cross pins hold the client to the migration (compared when the migration is on the branch); `test/ui/smoke.mjs` answers the
  wrapper and the probe locally and checks the third switch, the re-arm through the wrapper, the fallback and the column absent.

## 23. Monthly caps and the weighted load (Faraz 10/9 and 10/11; Prompt 32)

The group's rule (rules doc §1 Caps and Shift accounting, §3, §6, §8): **7 is the group's soft monthly primary limit, not a
hard rule**, and **a backup day counts half a primary day** in the weighted load. Built on branch `feat/backup-weight-cap`;
client and engine only — no SQL, RLS, edge function, pay, trade or `?public=1` change.

- **Data (seed revision 2026-10-11).** `groupRules.defaultMonthlyCap = { preferred: 7 }` (was `{ primary: 8 }`);
  `groupRules.shiftAccounting.weights = { primary: 1, backup: 0.5 }` (was `null`); `surgeonRules.s2.monthlyCap = { primary: 7 }`
  (was `{ primary: 8, preferred: 7 }`); s1 / s3 keep `null`, s4 / s6 no key, s5 `{ primary: 14, countsEastDays: true }`. **The
  code ships together with the live values:** a live blob still holding `defaultMonthlyCap = { primary: 8 }` is read by the
  new code as a hard group 8 — and since `null` now means the group default, that hard 8 would bind Khan and Acton too. The
  values are entered in Setup → Rules (the group fields or *Edit group rules as JSON*, and Burchett's cap) right after the
  deploy; no seed apply is needed for them (a later apply carries the same values).
- **Caps** (`rules.js buildContext`, §5 "Monthly caps since Prompt 32"): absent / `null` = the group default, `"none"` = no
  limit, a number or an own `primary` = a hard cap with no soft limit unless it sets its own `preferred`, anything else = a
  warning and the group default. The cap block of `eligibility()` is unchanged in shape (hard `monthly-cap:N`, soft
  `over-preferred-cap:N`).
- **Weights.** `rules.js shiftWeightsOf(groupRules)` is the one reader of `groupRules.shiftAccounting.weights`
  (`SHIFT_WEIGHT_DEFAULTS { primary: 1, backup: 0.5 }` per key when null, absent or not a positive number; a present but
  unreadable value warns in `buildContext`) — never `groupRules.weights`, the soft-penalty table. Silvis days only.
- **Generator** (`genTargets`, `genWeightedShares`, `genWeightedFill`; the rule text is `GEN_TARGET_RULE`). Per role and
  month, as before, plus: `clipPrimary` = the soft limit when set, else the hard cap (the smaller when both) − East
  primary-week days not held as Silvis primary, no "− 1"; `fillClip.primary` = min(clipPrimary, allowedPrimary +
  lockedHeld.primary), `fillClip.backup` = min(backupCap.perMonthDays, allowedBackup + lockedHeld.backup); the primary
  water-fill over the fill clips; the backup by a **weighted** fill — one level W* with backup_i = clamp((W* − wP ×
  primary_i) / wB, 0, fillClip.backup) summing to the backup slots (bisection, then exact on the unclamped members; equal
  primaries give the plain equal backup share); the **reverse makeup** — a member at his backup fill clip below W* is held at
  min(fillClip.primary, (W* − wB × clipB) / wP) primaries from the unclipped pool, at most 3 rounds, stop below 0.05. Windows
  surgeons and numeric `monthlyTarget` overrides stay out of the weighted fill (⟶ 11/22: a backup number - the next
  bullet). The scored targets are still
  `diagnostics.targets[m][id] = { primary, backup }` (rounded to 0.1) and `tallies[id].months[m].target` stays exactly
  `{ primary, backup }`; the weighted view rides beside it (`impliedTargets` months `weightedShare`, `makeupRounds`,
  `weights`; members `weightedShare`, `fillClip`, `makeupPrimary`; tallies `weighted`, `weightedShare`). The Generate panel's
  shares head prints the weighted level, its table *Fill clip P / B* and *W share*; the tallies table *Weighted* and *W share*.
- **An explicit backup target (Faraz 11/22, Prompt 37; rules doc §3 Khan, §6, §8 item 32).** `monthlyTarget: { backup: N }`
  (Khan's is 10 since 2026-11-30 - Prompt 41 decision 4, written by SQL the way Setup writes it; the seed carries it since the
  same day, and `checkRun` restates it on every seed run - its `SEED_BT`, with a fixture's `extraTarget` over it).
  `rules.js backupTargetFor(ctx, id, month, inPlay)` is the ONE reading of the number - `{ asked, days, away, target }`,
  target = N × (the days counted that he is not away) ÷ days to 0.1, away = `P.vacation` (the days `eligibility()`
  refuses as time off; an East call day is not one) - called by `genTargets` and by the Totals card (a page global
  there; the generator reaches it through `genRulesApi`'s list). Three bounds live in it: `inPlay` (the generator
  passes the month's days that are in the range or already hold a backup when they are fewer than the month - a
  tail month - and the result then carries `counted`); a number above the month's days reads as the days; and the
  hard `backupCap.perMonthDays` wins (the result then carries `cap`). `genWeightedShares(fm, slots, w)` is a wrapper
  over the old solve (`genWeightedSharesCore`, now without its backup-override legs): with no backup number it
  returns the core's result, byte for byte; with one it (1) solves the core with every backup number set aside -
  primary shares, level, makeup holds and rounds are that solution's, so a backup number moves no primary; (2)
  reads each number as `max(ovB, min(ovBAsked, share))` - ovB the prorated number, ovBAsked the number as set for
  the days in play, share his backup share in that solution: the proration never goes below the share, and a number
  set below it stays as set; (3) when a number differs from its share, re-fills the members without one over the
  slots the numbers leave, each weighed at his unchanged primary share (`genWeightedFill`) - otherwise the month is
  the no-target solution itself. A number is not clipped at what the rules allow him (the preview's "(short)" flag
  shows one he cannot reach); numbers that exceed the pool's slots leave the others 0.
  `impliedTargets.months[m].members[id].backupOverride = { asked, days, away, prorated, share, target, counted?, cap? }`
  exists only on a member with a backup number (share null outside the pool, where the prorated number is the target
  and nothing comes off the pool's slots); the Generate panel and `scripts/preview-generate.js` print it after Target
  B through `helpers.backupTargetNote` ("set 20, away 16 of 31 days"; a part-covered month reads "4 of 30 days
  scheduled", a number stopped by the cap "at the backup cap 7"). `genWeightedOf` answers null without a primary
  target, like
  `helpers.ttWeightedShare`. `eligibility()` does not read a backup target, and reads a primary number only in the
  plain-number form (a known limit, rules doc §8 item 32 g). A value that is not a number is ignored with one
  `ctx.warnings` entry. Pins: `test/generator-regression.js` - the `genWeightedShares` unit pins (the no-target
  solution by hand, then a number below, above and at the share, a prorated number, two members, both numbers on one
  member, a number above his fill clip, numbers above the slots), the "Prompt 37 backup-target fixture" (a made-up
  month: no target, 20, 9, 5, a surgeon outside the pool, a hard backup cap, ten days of the month only, held days
  in play) and seed-level runs through `checkRun`, whose target leg (the seed's own numbers since 11/30, a fixture's
  `extraTarget` over them, `{ id: null }` for none) restates the number, the share and the
  re-fill on its own (January - March with away days; two members; the milestone range with the switch, which ends
  three days into January; the October fill-open-only range); `test/rules.test.js` "rules.backupTargetFor".
- **Over the soft limit** (`rules.js overSoftLimitDays` / `overSoftLimitMonths`, the one reading). A primary day is over when
  it is the (L+1)th or later primary of its holder's calendar month in date order, L = his soft limit (a countsEastDays cap
  counts his East primary-week days not held as Silvis primary first; a hard-cap breach keeps its own wording and is not
  listed; a surgeon with no soft limit is never listed). Derived, never stored. The generator: `genSoftLimitTie` adds W.low ×
  0.1 × his weighted load that month, once per placement day over the limit, **instead of** the jitter (the rng is still
  drawn) for a primary candidate the placement takes over his soft limit — day units, weekend and holiday unit patterns and
  the repair's `genBestFor`; null otherwise, so a run with no soft limit anywhere is byte-identical; `diagnostics.overSoftLimit`
  = `[{ day, id, month, count, limit }]` in date order — ⟶ 10/12 (review fix) every over day of the **whole calendar months the
  range touches** (a later held day outside the range that the run's earlier days push past the limit included), kept only
  for a (holder, month) the run **gave** an in-range primary (the output's primary differs from the input's) — the trim
  `helpers.overSoftLimitForChanges` applies to the Publish dialog, so the preview box, the Accept audit row and the Publish
  dialog name the same days; a month over the limit by held days alone (Acton's locked October / November) is not listed
  there (the badge and Totals still show it). The app: the calendar badge "over 7" (">7" on a phone) with its
  legend, the day summary and the day editor's tag (signed-in roles; never `?public=1`); Totals' per-month flag; the Generate
  preview's *Over the soft limit (N)* box first; the Publish dialog's section above the month groups (the days this publish's
  changes gave a primary — `helpers.overSoftLimitForChanges`); the Accept audit row `detail.overSoftLimit: [{ day, id }]`
  (`helpers.overSoftLimitAudit` — days and roster ids only, never a name or $). `scripts/preview-generate.js` prints the same
  list after the score. Words: `helpers.overSoftLimitWords` / `overSoftLimitLine` / `overSoftLimitTitle` / `overSoftLimitLegend`
  ("over 7" when the limit is the group's 7, else "over L").
- **Totals** (§8 Totals line): the Weighted column + CSV, the fairness view's weighted load vs weighted share, one-decimal
  deviations, the per-month over-soft-limit flag. Totals → Pay unchanged. ⟶ 11/22 (Prompt 37): an explicit backup target
  reads the sum of the months' numbers - `backupTargetFor` per month, or the last preview's `backupOverride.target` for a
  month that preview covers WHOLE with the same number (a part-covered month's note is not the month's number) - and '-'
  without the rules context; `helpers.ttWeightedShare` answers
  null without a primary target, so a backup-only target no longer reads as a weighted share made of his backups alone.
  The two readings differ in a month whose number Generate held at the share or kept as set (Totals alone cannot work
  out the share), and the number counts for every month on screen - rules doc §8 item 32 (l), (m).
- **Setup → Rules.** Per surgeon *Monthly cap*: "group default" (deletes the key) / "no limit" (writes `"none"`) / "a number"
  (writes `{ primary: N }`, starting from his own hard cap, else the group's soft limit, else 7 — no hard-coded 8) with
  *Primary days per month* (hard) and *Soft limit (primary days)*. *Advanced → Group rules*: *Group soft limit*
  (`defaultMonthlyCap.preferred`) and *Group hard cap* (`defaultMonthlyCap.primary`; blank deletes it). The weights have no
  field: *Edit group rules as JSON*. The plain-words summaries read one helper, `helpers.suMonthlyCapReading`
  (`offerRulesWords`, `suRulesSummary`: "soft limit 7 primary days a month (the group's)"). ⟶ 11/22 (Prompt 37): the
  *Monthly target* field has two boxes - the primary number and *Backup target (days a month)* - stored as the plain
  number (primary only), `{ backup }` or `{ primary, backup }`, and null when both are blank; the East field gains the
  checkbox *Backup on East call days carries no run, rest or weekend-shape penalty* (`eastFeed.backupFreeOnEastDays`, §5;
  its hover text names the days that count, says the backup is left out of his other days' counts too, and when the
  switch acts); the Limits
  summary line adds "at most his backup cap of N" when a surgeon's backup cap is below his backup number.
- **Painting (step 5, `test/painting.test.js`, its own chain and workflow step, 4000 ms budget).** A synthetic fixture
  measures painters who offer every day against partial painters and two controls. Prompt 32's soft 7 holds every painter-month
  at 7 primaries, but a full painter still ends above his weighted share (backup up to about share + 2.8) because a partial
  painter's untapered `outside-offers` term (+6) protects the colleague's unpainted days; the engine is unchanged and a fix is
  a decision for Faraz (the private report). ⟶ **10/18: fix B applied (Faraz: "go ahead with ... painting fix")** - the
  taper's mirror, §17: a preferred colleague's `outside-offers` term is waived while the placement still brings him towards
  his share (offered days consume the capacity first), stands beyond it; `rules.outsideOffersOn` is the one reading of the
  scope. The fixture's partial pins moved to the prototype's row, reproduced exactly (p1 99 / 100, p2 99 / 99; max weighted
  +1.2 / +0.7, mean +0.46 / +0.43; the partial painters at a mean weighted -0.19 / -0.35 / -0.35; everyone within share + 1
  per role), the two control pins did not move. The suite now also restates fix B per run, colleague, month and role from
  the fixture's own offers (the terms left = the outside days beyond the capacity; `diagnostics.offers.outsideOffers` still
  reports all of them - 268 waived and 3 standing over the 8 seeds) and runs an order fixture (two surgeons; one is forced past
  his explicit target of 3, his two painted days late in the month) that pins the offered-days-first count against a
  date-ranked reading in the evaluation. The fill's own count is pinned on one placement (review 10/18: no run's fill met
  the case): `fillOrder` drives `genOfferTaper` (exported for it) on the order board's two weekend blocks at the capacity
  edge - a painted day and unpainted days of one block, the painted day first or last by date - with the seed's weights and
  two variants where the waiver and the taper differ (with the seed's 6 / 6 a date-ranked fill scores the same sum), plus
  exhaustive (never waived), no target and no period. Review 10/18 round 2 added three pins: the taper switched off
  (`offerBonusOverShare` = `offerBonus`, 6 / 6 - Setup data) in `fillOrder` and on the order board (8 / 14 outside-offers
  terms left per seed, primary / backup), so a fill or an evaluation that counted the painted days only while the taper is
  on fails; and a split-month board (`splitInput`, the January shape - the first period to Sun 1/3, the next from Mon 1/4,
  the painter in the second only, two surgeons) whose run restates the terms and bonuses left counting EVERY day he holds
  (his first-period days first), with `splitFill` driving `genOfferTaper` on a Sun 1/3 - Tue 1/5 placement across the
  boundary. The regression's P2 offers fixture moved exactly one pin, and what moved is the schedule, not a standing term:
  the old pin ("one outside-offers term per Acton placement off his list") compared 0 with 0 on 393d5ec, where this run gave
  Acton no off-list November placement; under fix B the waiver lets the fill give him Mon 11/30 backup, off his list but
  below his November backup share (capacity 1), with no term - the day is pinned, the count restated from the fixture with
  the same capacity rule, and `diagnostics.offers.outsideOffers` still names it; `test/rules.test.js` pins the helper, its
  equivalence with eligibility's term, and the source contract; `test/data-layer.test.js` pins the new Periods and painter
  words and the preview's "Placed outside painted days" list (GenDiagnostics lifted and run).
- **Tests.** `test/rules.test.js` (the cap reading table, `"none"`, unreadable values, the weights helper, the over-soft-limit
  walk), `test/generator-regression.js` (§12 items 7 and 15), `test/water-fill.test.js` and `test/nov-backups.test.js`
  (re-pinned), `test/totals.test.js`, `test/exports.test.js`, `test/importer.test.js` (the seed's values), `test/publish.test.js`,
  `test/data-layer.test.js` (UI pins), `test/painting.test.js`, `test/ui/smoke.mjs`. Every moved pin says "pin moved
  deliberately 10/11" (or 10/12) and why.

## 24. My call - Silvis + Davenport (Faraz 10/9; Prompt 31 Part B) - the East-code surgeon's call totals

Faraz asked (10/9) for one card that counts his call at both sites: his Silvis primary and backup days beside his Davenport
call days, counted exactly as the Davenport app counts them, for this month, the year to date, the full year, the rolling 12
months and month by month - shown only to the signed-in surgeon who has an East code (Khan today), keyed by that code. The
Davenport app gets the same card through its own prompt and the two cards must show the same numbers for the same period
(item 11), so there is ONE counting definition: the Davenport app's own counter, ported verbatim. Part B also carries the
in-app half of item 7 (the refresh windows, 24.5), which the card needs. **No SQL, RLS, trigger, function, edge function,
secret or apply script:** Part B is client-only and ships as a normal PWA push (CI transpiles and bumps) on Faraz's go,
before or after Part A (Khan's East vacations for everyone signed in, and the daily server-side East refresh - its own
report and apply). The binding design is `PART-B-DESIGN.md` with its critic corrections of 10/13 (private folder,
`docs/HISTORY.md`).

### 24.1 One counting definition - `call-totals.js`, ported verbatim

- **A new root classic-script module, loaded LAST** in `index-source.html`'s `?v=` loader list - after `helpers.js`, which
  provides `fmt` / `parse` / `addD` (byte-identical to the Davenport app's helpers.js:4-6), and after `east-feed.js`, which
  provides `efIsForecastRow`. It declares none of them: the classic scripts share one global scope, so a second `const fmt`
  is a SyntaxError and the module would never load. Wired like every runtime module, in the same commit: build.yml's paths
  filter, `test/ci.test.js`'s RUNTIME_FILTER and loader-list literal, and its suite `test/call-totals.test.js` in
  package.json's chain right after totals, with its own build.yml step. In Node it loads in ONE vm context after
  `helpers.js` and `east-feed.js` (require() alone gives functions whose `fmt` is undefined).
- **PORTED VERBATIM from the Davenport app (`github.com/fkhan628/Call-Schedule-App`) at commit 686ffe9** (2026-12-05,
  "helpers.js: the functions the Silvis app ports are ASCII (comments only)" - the counting itself is the Davenport app's
  PR #113, merged 2026-12-04: its card counts by shift, as its Stats > Billing does), read with `git show 686ffe9:<path>`
  in the davenport-ref clone: `weekBillingUnits` (its helpers.js:177-179), `weekBillingDetail` (:185-275),
  `callTotalPeriods` (:475-490), `callTotalsFor` (:511-562), `handoffOn` (:593-600), `weekHolders` (:622-645) and the
  `NIGHT_KEYS` line (its config.js:478), between the `// ---- verbatim (686ffe9) ----` / `// ---- end verbatim ----`
  markers. The Davenport app's PARITY CONTRACT comment (its helpers.js:454-467, addressed to this prompt) asks for exactly
  this module. The header names the commit and the lines; the Davenport doc comments are not copied (they are not ASCII),
  the bodies are - the Davenport app's own check (its sync-guards Y11) keeps the six bodies ASCII for this port. The first
  port, of commit eff3b81 on 2026-10-11, counted Davenport by date (`weekBillingCredits`); the 2026-12-05 re-port follows
  the Davenport card to its Stats > Billing units.
- **Never edit the verbatim block here.** A change to the counting is made in the Davenport app first and then re-ported:
  the bodies, the header's commit, the sha256 digests in `test/call-totals.test.js` and this section's commit change
  together. Below the block, the **Silvis adapter** (Silvis's own code, 24.3) shapes the app's data into the counter's input
  and its output into the card's text; it counts nothing itself and reads no Davenport week field (pinned).
- **Why not an existing module:** `helpers.js`, `config.js`, `app-styles.js` and `index-source.html` sit under the
  data-layer WEEKLY ban (Davenport's weekly-model words, comments included) and R.4 (`DSG`, case-insensitive), which the
  verbatim bodies cannot pass; `east-feed.js` is the busy-day module (a counter beside `deriveKhanBusyDays` invites a second
  definition) and the scripts and the edge-function mirrors depend on it.

### 24.2 Units, periods and today

- **Davenport units are its Stats > Billing units** (`weekBillingUnits`, by shift - since the 2026-12-05 re-port), not its
  Stats > Counts week units: 12 hours of call = 1, each shift counted on the date it STARTS (so in that date's month).
  **Day call** = the service week's Mon..Fri days (7a-5p), 1 each, and its Saturday (Sat 7a-Sun 7a), 2 (`dayCall`; a
  `dayCallOverrides[date]` holds the service shift of that date - both Saturday units - in a week with no service surgeon
  too); **weeknights** = the Mon..Thu nights (5p-7a), 1 each; **weekend** = its Friday night (5p-Sat 7a), 1, and its Sunday
  (Sun 7a-Mon 7a), 2 - a Sunday handed off part-way is split by the hours; **holiday** = a `holidayCoverage[date]` with a
  surgeon inside the week, a swap included = **2** to the coverer, in place of the shifts that start that date. A backup
  week (`isBackup`) is counted by the SAME function as if it were first call, its kinds listed apart (the Davenport card's
  backup-week columns). **Silvis:** one 07:00-07:00 day = 1 per role (primary, backup).
- **Sums:** Davenport = day call + weeknights + weekend + holiday; the backup-week days the same over the backup kinds; the
  total = both sites; **the weighted total counts every backup role 0.5** (Silvis backup days and Davenport backup-week
  days; Faraz 10/9) and everything else 1. The 0.5 is the counter's own fixed constant, the same at both sites:
  `call-totals.js` never reads `groupRules.shiftAccounting` - the Silvis shift accounting, whatever weights the group rules
  hold there - or any other Setup weight (pinned), so no Setup change moves the card and the two apps' cards stay in
  parity; where a Silvis backup weight is also 0.5, that is the same number, never a shared setting. It is a display line
  on one surgeon's card and nothing reads it: the generator, the shares, the caps, Totals and pay keep their own
  accounting (rules doc §1 Shift accounting, §6), and the card counts a Silvis 24-h day as one shift per role.
- **Different definitions on purpose - never reused for the card:** `deriveKhanBusyDays` (busy days: service Mon-Sat,
  weekend Fri + Sun), the rules context's East days, Totals' East days column, Totals' `ttRangeFor` / `TOTALS_YTD_FLOORS`
  periods, and the Davenport app's week-unit tallies.
- **Periods** (`callTotalPeriods(today)`): this month; year to date (Jan 1 .. today); the full year (Jan 1 .. Dec 31,
  scheduled days included); 12 months (the day after the same date last year - Feb 29 -> Feb 28 - .. today); the month list
  Jan..Dec. A day on or before `today` is **worked**, a later one **scheduled**.
- **`today` is the device date:** `callTotalsDeviceToday()` = `fmt(new Date())`, the module's only clock read, per the
  Davenport PARITY CONTRACT's decision of 2026-10-11 (both cards count to the device date, so they agree on one phone). The
  rest of Mine, and the app, keep the Central date; the footnote says "this device's date", so a traveller sees why the
  month edge can differ around midnight. `index-source.html` gains no `fmt(new Date())` (B9i).

### 24.3 Published data only - the inputs, and "?" never zero

- **Silvis days** = the in-memory `schedule` map (every `schedule_days` row - a Silvis edit is live on save), never the
  Generate preview (`previewGen`) or the office's last-published snapshot; ids map to the roster `code` upper-cased, null
  for an id with no code (never the id itself); an outside-cover day has primary null.
- **Davenport weeks** = the `east_feed` cache rows that are not forecast-marked (`efIsForecastRow`) - never `east_forecast`,
  `east_overrides`, the stated weeks or the busy days. Davenport has no publish flag (every `schedule_weeks` row is
  published; its Generate preview stays in its client until Accept), so the largest non-forecast row the cache holds is
  the last published week the cache reaches - not always Davenport's last one: the in-app refresh caches the weeks ahead
  only while contiguous (24.5), so a block Davenport publishes past a gap is not cached. The vacation list a cached
  payload carries rides along; the counter ignores it.
- **The Davenport id of the code** comes from `eastIdByCode` (a served `east_forecast` row's `fakId` + `code`, else a read
  of the Davenport roster), never a hard-coded id - the Davenport app numbers its roster differently.
- **Unknown is never zero** (`callTotalsInputs`). Davenport is unknown, with its reason, while "the Davenport cache is still
  loading", when "the Davenport cache could not be read", when "no Davenport weeks are cached yet", while "the Davenport
  roster is still loading", when "the Davenport roster could not be read", and when "code FAK is not in the Davenport
  roster"; Silvis when "the Silvis schedule is not loaded". The unknown site's cells, the total and the weighted total read
  "?" with a note naming the reason; the known site keeps its numbers.
- **Months before the cache** (critic 10/13 item 11): a month that starts before the first cached Davenport week reads "?"
  in its Davenport, Dav. backup, Total and Wtd cells - a month the cache covers only in part too (stricter than the critic's
  "ends before", so a month never undercounts silently) - with a note naming that week; each period's range line adds
  "Davenport weeks are cached from M/D/YYYY - nothing earlier is counted." when the cache starts after the period does, and
  "Silvis days start M/D/YYYY." likewise.
- **Months after the cache** (merge review 10/14 - item 11 parity): a month that ends after the last cached Davenport week
  (the counter's `range.dsgTo`, that week's Sunday) prints the counter's numbers, exactly as the Davenport app's card prints
  them for every month - in the normal case (the cache reaches Davenport's last published week) nothing later is published,
  so the two cards agree month by month. The month list then carries the note "Davenport weeks are cached through M/D/YYYY -
  nothing later is counted.", the same sentence the range line of a period that ends after it adds (`afterCache` in the
  model, `data-after-cache` on the row). Only months BEFORE the cache read "?": the Davenport app holds weeks there that
  the cache lacks. (The 10/14 review minors had made these months "?" too; that put "?" in Khan's live November and
  December 2026 where the Davenport card prints numbers, so it was reverted - a decision for Faraz to confirm, 24.6.) Past
  a gap the numbers are the cached weeks only and the note says where they stop: on 3/1/2027 with Davenport published
  through the 9/27/2027 week and again from 11/1/2027, the cache ends 10/3/2027; October counts 10/1-10/3, November and
  December count no Davenport day - there, and on the Full year chip, the Silvis card is lower than the Davenport card
  (pinned).
- **The data line** is built from the counter's own ranges and the cache's newest published `fetched_at` - never a
  hard-coded date: "Data: Silvis from <first day> to <last day>; Davenport from <first Monday> to <last Sunday> (its last
  cached week; cache refreshed <date>)." Expected live after the first Refresh: Silvis from 9/14/2026, Davenport from
  12/29/2025 (where the Davenport app's data starts).
- **Crash-safe:** `callTotalsCardFor(args)` is the card's ONE call (the page never calls the counter itself). It runs while
  the app renders and the only error boundary above it is the whole app's (Prompt 38's `CardGuard`s sit below the call), so anything that throws on malformed data comes back
  `{ ok:false, error }` and the card reads "Totals unavailable - ..." - never a crash screen, never zeros (critic item 10).

### 24.4 Who sees the card - the gate, the mount and the words

- **The gate** (`callTotalsShown`, beside `payVisible` in CallSchedule): not `?public=1`, not a failed profile read, signed
  in, linked (`mySurgeon`), not the office, not a viewer (followers and APPs are viewer accounts), and
  `eastVacationPerson(his roster entry, surgeonRules[his id].eastFeed)` - the predicate the East-code features already share
  (eastFeed enabled with a blocked role, a roster code, not an outside surgeon). **Khan only today**; Fierce's eastFeed
  blocks no role, so he is out. The mount adds `pid === mySurgeon`, so the scheduler's person picker never shows the card on
  anyone else's page.
- **The mount:** once, in the own-Mine return (after the APP and Following returns, so neither reaches it), after My pay and
  before My offers: `CallTotalsCard` gets the model `callTotalsCardFor({ feedRows: eastFeedRows, feedState:
  eastLoadState.feed, idByCode: eastIdByCode, schedule, scheduleKnown: daysShown, roster: surgeons, personId: mySurgeon,
  today: callTotalsDeviceToday() })`.
- **The component** (`CallTotalsCard`, module scope after the call pay components) renders the model and nothing else - no
  fetch, db, storage, timer, clock or write path; THEME tokens and `css.*` only (the dark sheet repaints them): the period
  chips (This month first), the Worked / Scheduled / Total table (the backup-week sub rows only when the period has some),
  "Month by month (YYYY)" in the swipe-hint scroller, the data line and the footnote. At 390 px nothing has a fixed width but
  the month table, inside its scroller.
- **Words:** the card says "Davenport" - it is the East-code surgeon's own card, and the prompt names it so - and never
  "East" or "DSG" (every model string is pinned ASCII and free of both). Nothing else changes: `?public=1`, its share links,
  the printable month, the calendar feeds, the office digest, the ER export, Totals (pay included), e-mails, notifications
  and push neither read the module nor render the card (privacy A6g).
- **Switching it on for another surgeon later** is data, no code branch: his roster code and an eastFeed with a blocked role,
  in Setup. That same switch also makes his Davenport call block his Silvis eligibility, makes his Davenport vacations Silvis
  vacations and starts the id resolver (critic item 12); a card without those rules would need its own data key (for example
  `surgeonRules.<id>.eastFeed.callTotals`). Faraz's call when it comes - with the wording question, since a non-scheduler
  would then read "Davenport" on his own card.

### 24.5 Item 7 - the refresh windows (the in-app refresh; `east-feed.js`)

- **`eastRefreshWindows(today)`** (`today` = `todayCentral()`) -> `{ main, extra }` | null. **main** = Monday of (today - 28)
  .. that Monday + 210 days - exactly the old inline window, so the vacations read, `planVacationCache`'s floor, the
  review-reset floor and the forecast prune are unchanged. **extra** = Monday of the same date one year back (Feb 29 -> Feb
  28) .. Monday of today + `EAST_AHEAD_DAYS` (1095), for the weeks only. A null window throws into the refresh's outer catch
  ("East feed refresh FAILED").
- **`eastExtraWeeks(mainWeeks, extraWeeks, win)`** picks what the extra leg caches: the weeks of the 12 months back (from
  `extra.from` up to `main.from` - a gap there is harmless, no past day is generated) and the weeks after the main window
  ONLY while contiguous with the last week the main read returned (critic item 9: the rules' published coverage is
  `coverageOf` over every cached row - one first..last range with no gap check - so a week past a gap would make the
  unpublished weeks between read as known clear, the forecast ignored and Khan placeable on forecast-busy days). Never a
  week the main read returned, a forecast or a malformed row; the weeks skipped after a gap are counted. (Since A9, 12/16,
  the rules read the published Mondays themselves - a week past a gap no longer makes the weeks between read as clear;
  the contiguity guard stays, as the cache's own limit ahead.)
- **The extra leg in `refreshEastFeed`** runs after the main upsert, the forecast prune, the reload and the review resets,
  and only on a reloaded cache: `fetchEastWeeks(extra.from, extra.to, {})` (no vacation codes, so no Davenport time off
  read), the selection, `keepCachedVacations` over the RELOADED cache (a cached week keeps its list, a new week gets none),
  one merge-duplicates upsert, then `loadEastTables`. No review reset, forecast prune or vacation plan inside it. Its own
  try / catch: a failed read or upsert keeps the cache, and the `east.refresh` audit row (`detail.extra` = from, to, weeks,
  past, ahead, skipped, error) and the one final toast name it ("... could NOT be cached (the call totals may
  undercount)", tone error) - never "no East call".
- **What it changes (design Q4 / Q5, critic items 7-8; review 10/14) - beyond the scheduler's own screens:** the first
  Refresh after the ship caches the published Davenport weeks back 12 months (Jan-May 2026 if the cache starts in June
  2026); every later Refresh re-upserts every published week in [`extra.from`, `main.from`), so a later Davenport edit to a
  past week now reaches the past busy days, Totals' East days, Fierce's past weeks and the s1 / s5 cap counts of past
  months. **Khan's `?east=1` calendar feed is office-facing** (the combined link the scheduler copies for the office staff
  at either site - section 10) and reads every cached row (calendar-sync: from today - 60 days, with its 14-day run
  lookback, through today + 400): every Refresh now re-upserts the weeks in [Monday(today - 74), `main.from`), so that feed
  follows a later Davenport edit there (before item 7 a week froze once it left the 28-day window), and the weeks ahead of
  the main window (cached only while contiguous) reach that feed too - Davenport events out to today + 400 it never
  carried before. The busy days and the derived weeks gain those ahead weeks as well; a forecast row for such a week stays
  in `east_forecast`, ignored by the rules inside the coverage, until the main window reaches it (Setup > East feed's
  forecast line names those apart from the rows a Refresh deletes, and from any row before the main window, which no
  refresh deletes). The office digest (today .. + 13 days) reads inside the main window and is unchanged. **No delete:** a
  week the Davenport app removed stays cached (Part A's question - never delete on an empty or sharply shrunk read).
- **Part A's server refresh** must mirror `eastRefreshWindows`, `EAST_AHEAD_DAYS` and `eastExtraWeeks` (one window in both
  refreshes), pinned against `east-feed.js`.

### 24.6 Tests and the ship

- **`test/call-totals.test.js`** (in the chain after totals, with its own build.yml step): T1 one global scope, no name
  clash, loaded last; T2 the six bodies and the `NIGHT_KEYS` line pinned by sha256; T3 the Davenport session's fixture
  (`test/fixtures/call-totals-card-synthetic-2026-10-14.json`, copied byte for byte - never edit it) gives its `expected`
  exactly; T4-T8 the invariants, the periods, the fail-loud refusals, purity (no clock but the device date, no second
  definition) and two time zones; **T9 clone parity** against the PINNED commit (`git -C <clone> show 686ffe9:<path>`, LF
  blobs, never the CRLF working tree; the clone is `DAVENPORT_REF` or `../davenport-ref`): the clone's bodies, `NIGHT_KEYS`
  line, date helpers and fixture equal ours, and the Davenport app's own counter runs beside ours on the fixture, its two
  live-week fixtures (read from the clone, never copied) and 300 seeded synthetic inputs (Sunday handoffs among them). T9
  (e), since the 2026-12-05 re-port: the FIRST port's counter (eff3b81, also read from the clone) runs beside ours on the
  same 413 inputs, and every Silvis number must be alike - Silvis primary and backup days, worked and scheduled, in every
  period and month, the Silvis share of the total and of the weighted total, and the Silvis range - while Davenport numbers
  move. No clone (CI): "clone parity: SKIPPED"; a clone whose HEAD changed the counter after 686ffe9 prints a NOTE (one
  BEHIND it is told to pull). **`CT_REQUIRE_CLONE=1 node test/call-totals.test.js`** makes T9 and that drift failures -
  the implementer's gate and Faraz's pre-push run set it. T10-T11 the adapter and the model on
  `test/fixtures/call-totals-silvis-shapes-2026-10-14.json` (every unknown state, malformed inputs, a Sunday handoff sent
  through the adapter, the hand-transcribed cells, the footnote's units); T12 these docs.
- **Elsewhere:** `test/east-feed.test.js` (the windows for every day from 12/1/2025 through 2028, in two time zones, and
  `eastExtraWeeks`);
  `test/data-layer.test.js` P31B (the name collisions, the B9i pin moved to the `eastWin` lines, the extra leg's place,
  guards and bans and the leg run on a lifted copy, the gate run on a 22-case truth table, the one mount, the component
  compiled and run on a React stand-in); `test/privacy.test.js` A6g (the gate's exclusions, one mount, no exporter, feed,
  digest, e-mail, push, script or edge function names the card); `test/ui/smoke.mjs` (every cell against a Node computation
  on the served rows, the picker on s2 -> no card, 390 px light and dark, the hidden roles, a failed `east_feed` read -> "?",
  the extra leg's two POSTs and its abort).
- **The ship (Faraz's go; Part B can go first):** before it, his read-only probe of the cache's range (`select
  min(week_monday), max(week_monday), count(*), max(fetched_at) from east_feed;` - a cache starting later than 74 days before
  today would also give Khan's `?east=1` feed past Davenport events after the backfill); merge -> CI builds and deploys;
  then **Setup > East feed > Refresh from Davenport** once (the backfill). Until Part A's daily server job lands, the card is
  as fresh as the last Refresh. Cowork then compares the two live cards for 2026 (item 11) - the four chips and all twelve
  month rows; the Davenport card counts Silvis through its own Silvis feed, which must reach the whole year. Once the
  backfill has run, a difference is expected only where a note names it: a "?" month row before the cache's first week
  (none for 2026 after the backfill), and, when the Davenport app has published a block past a gap that the refresh does
  not cache (24.5), the months and chips after the last cached week the note names (the Silvis card counts the cached
  weeks only).
- **Defaults taken, for Faraz to confirm** (the design's section 7): the device date; the gate = `eastVacationPerson` (Khan
  only); the fixed 0.5; the extra leg 12 months back and ahead only while contiguous (3 years at most); no delete of a week
  the Davenport app removed (Part A); the data line from the real ranges; the month rows after the last cached Davenport
  week print the counter's numbers under a note (parity with the Davenport card), not "?" (24.3, merge review 10/14).

## 25. East vacations for everyone + the daily server refresh (Faraz 10/9; Prompt 31 Part A)

*Status: built on branch `feat/east-vacations-part-a` (worktree `silvis-p31a`) and merged to main on 2026-10-18 (`80c2c2b`); the
client is live since 2026.10.18b. The database half - revision x, `sql/migrations/2026-10-14-east-vacations.sql` - was report-first
and is APPLIED 2026-10-19 22:53:18Z (Faraz, `apply-east-vacations.sh`, kept outside the repo; the observed lines in
`docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"). The client shipped before the apply; by design it reads a missing function as
"unavailable" and, since the apply, the derived rows - the apply observed no signed-in client read (verify-rls 20e a SKIP line; probe
A1-A3 prove the reads in SQL), and no in-app refresh since 2026-10-15 cached a freshly fetched week. `east-feed-refresh` is
DEPLOYED 2026-10-20 01:42:59 UTC by Faraz (v1; the re-downloaded source's sha256 = the repo file's), its gate graded (verify-rls 20i,
two PASS lines), its dryRun answered `200` with `"ok":true`, and its cron job `silvis-east-feed-daily` is active (`30 10 * * *`) -
the observed lines in `edge-functions/README.md` section 3, "Deploy record - Prompt 31 Part A". Its first scheduled run, 2026-10-20
10:30 UTC, is observed (25.6, step (7)): one `east.refresh` audit row from `cron`, 10:30:08Z, `ok` true (Faraz's read), and 60
`east_feed` rows (an anonymous read by Claude Code): the 22 published weeks of the main window with `fetched_at` 2026-10-20
10:30:06.524Z, the other 38 with 10:30:07.546Z.*

Faraz asked (10/9) for two things in Part A. **Item 1:** every East range reviewed *away*, and every range still *unreviewed*, shows
to every signed-in role exactly like a Silvis vacation - the word is "vacation", never "East", "Davenport" or "DSG" for anyone but the
scheduler; *home* ranges stay the scheduler's; `?public=1` and everything that leaves the app stay as they are. **Item 6:** the East
cache stays fresh without anyone opening the app - a daily server refresh beside the in-app one, with the same review resets through
ONE shared function and its errors kept where Setup shows them. The rules and the generator do not change: they have treated an
away / unreviewed range as a vacation since 9/23 (section 18; rules doc section 3, Khan), and the vacation guard has counted those
ranges since 9/30 (section 4.3). The binding texts are the report-first findings of 10/13 (`REPORT-PROMPT-31-2026-10-13.md`, private
folder - `docs/HISTORY.md`), its critic of 10/13 (A1-A12 - the critic wins where the two differ) and Faraz's PART A DECISIONS of
10/14: (a) the derived SQL function, and the other 16 as the report recommended (rules doc section 8 item 26 lists them). Item 7's
window is Part B's (section 24.5); the Davenport side is never written.

### 25.1 One reading in the database - revision x

- **Decision (a), not (b).** The away / unreviewed ranges are DERIVED from the East cache and the reviews by one SQL reading;
  nothing is written - no `time_off` row with a source marker, so nothing can orphan, `time_off_no_call_conflict` never refuses a
  Davenport fact, and `time_off` (which the public page, the share page, print and the office digest read) carries nothing new. The
  full record, with the migration verbatim, is `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations".
- **Five new functions** (EXECUTE revoked from PUBLIC and anon on every one - Supabase grants a new function to anon by default):

  | function | security | EXECUTE | what |
  |---|---|---|---|
  | `silvis_east_people()` | invoker, stable | service_role | internal: the blob's East people - the app's `eastVacationPerson` (an active roster surgeon with a code whose `eastFeed` is enabled and blocks a role; Khan today) |
  | `silvis_east_ranges()` | invoker, stable | service_role | internal: the ONE SQL port of `eastVacations` + `eastMergeRanges` + `reviewStateFor` - the merged ranges with their exact-match state |
  | `silvis_derived_vacations()` | **security definer**, stable | authenticated, service_role - never anon | `(person_id, start_date, end_date)` of the away / unreviewed ranges: no state, no code, no East column |
  | `east_vacation_reset_stale(p_from)` | security definer, volatile | authenticated (the body: the scheduler only, `EV001`), service_role | the ONE review reset (25.4); revision aa (report-first, applied 2026-10-22 04:50 UTC; §4.3) adds its backstop - a person the cache holds no range of ending on or after `p_from` keeps his reviews |
  | `silvis_vacation_short_days(p_from, p_to)` | invoker, stable | service_role | the ONE SQL definition of the days under the vacation minimum by the guard's reading (critic A12) |

  The derived rows are a security definer with a fixed `search_path` (critic A6): an invoker would need EXECUTE on the two internal
  functions too, and an RLS-filtered read of `east_feed` or the reviews answers no rows - silently.
- **`time_off_vacation_guard()` re-created.** Its East leg reads the derived rows: the MERGED range, and a *home* review exempting
  only a range it matches exactly (decision 3 - the app's own reading; a stale *home* row that merely covers a day stops exempting
  it). Its `time_off` leg stays inline and everything else is the 9/30 body; `VG001` reads as before.
- **The client guard keeps `vacEastAway`** (critic A5): `vacationGuard`'s `eastAway` is the JS picture with the review state, which
  the scheduler's "(East, unreviewed)" gloss reads and the stateless derived rows lack. It is the same reading (merged ranges, an
  exact match), so the client's check and the trigger agree; the display reads the derived rows (25.2).
- **Not changed:** every table, policy and trigger but the guard's function; `time_off_no_call_conflict`; server enforcement of an
  East vacation in `claim_open_slot` (`CL009`), `apply_trade` and `call_offers_guard` (`OF002`) stays out (decision 17 - the client
  gate enforces it, as since 9/23; rules doc section 8 item 17).
- **Proof:** `sql/probes/east-vacations-probe.sql` (rolled back, 2031 fixtures, 56 cases), the read-only pre-check and
  `sql/probes/vacation-short-days.sql`, `scripts/verify-rls.sh` section 20 (anon refused, the graded probe, leftovers) with section 15,
  the 9/30 guard's 20 cases, re-run unchanged (section 4.3; `test/schema.test.js` grades both against a faked CLI).

### 25.2 What everyone signed in sees

- **The read.** `config.js` `derivedVacDb.load()` - ONE `GET rpc/silvis_derived_vacations` with the user's JWT, on the mount load
  (quiet - a console line, no toast) and the 60 s poll, the `readAuthOnlyTable` contract: no fresh token -> "skipped" and no request;
  the function missing (404 `PGRST202` - before the apply, or after a rollback) -> "unavailable" = today's picture, never `[]` read as
  "no vacations"; anything else -> "failed", the last rows kept. `?public=1` and a signed-out page never call it (anon could not). A
  changed signature after the first read reloads the East tables, so the rules and the editor follow an away / home tap on the same
  poll (decision 13).
- **One source per audience** (critic A5). `derivedVacMap` (`helpers.derivedVacationMap`) holds the derived rows for everyone signed
  in but the scheduler, `{}` for the scheduler, on `?public=1` and signed out. `vacShown` = the `time_off` map + `derivedVacMap`
  (`helpers.vacationMapWithExtra`, a new map) feeds the calendar dots (the vacation bar since 10/21). `vacListExtra` = `derivedVacMap` for everyone but the
  scheduler and his own `vacEastAway` (with the review state) for him; it feeds the vacation lists (`renderVacationList`), Mine's "My
  vacations", Setup's vacation count, the vacation painter's shading and `vacListMap`, which the day summary's and the editor's names
  read. **Never** `timeOffRows` or `vacations`: the rules, the guard's `time_off` leg, backup / restore, the empty-save guard,
  `?public=1`, the share page and print keep reading `time_off` (decision 9).
- **Per surface and role:**

  | surface | the scheduler | everyone else signed in (a surgeon, the office coordinator, a viewer / follower, an APP), where that role has the surface | `?public=1`, share links, print |
  |---|---|---|---|
  | calendar dots (since 10/21 the vacation bar) | `time_off` only; the East diamond in its review state stays his (decision 6, section 18.3; since 10/21 his East people in the bar, "name?" while unreviewed) | `time_off` + the derived ranges - one dot per person a day (one name in the vacation bar since 10/21) | `time_off` only |
  | day summary / day editor | the editor's "Vacations: Khan" (decision 8), its East lines and the "(East vacation, <state> ...)" gloss | "Off: Khan" (decision 8 - the existing words, no new literal) | "Off:" from `time_off` only |
  | Time off list | a read-only line with the East marker: "East vacation (<state>) - decide in Setup > East feed" | where the list shows other people's vacations (the office coordinator's, a viewer's / follower's, an APP's): a read-only line "set by the scheduler" (decision 12), no Edit / Remove - the office coordinator included (item 3). A surgeon's own list shows no one else's vacations, as with a Silvis vacation: he sees such a line only on a range of his own (none today - the one East person is the scheduler) | - |
  | Mine "My vacations (N upcoming)" | his own away / unreviewed ranges join as read-only lines; his East card stays (decision 10) | an East-code surgeon who is not the scheduler: his derived ranges, read-only | - |
  | board, claim and trade reasons | "on vacation" (his editor keeps the gloss) | "on vacation" (decision 7 - it read "not available"; `eastMaskedReasons` no longer masks a derived East vacation) | - |
  | vacation guard line | "Also off: ... (East, <state>)" | "Also off: Khan ..." - plain, as since 9/30 | - |

- **The words non-schedulers no longer see** (decision 11 - reverses the 9/24 "unchanged on purpose" of section 18.3): the Mine /
  Following E / O / F / EV badges and their legend, both East vacation cards (Mine, Time off) and the offer painter's East block words
  (`helpers.offerDayWhy(hard, { eastDetails: false })` -> "not available"; the day stays greyed) are under `eastDetailsVisible`
  (-> 10/30 also the painter's My rules lines - `offerRulesWords(..., { eastDetails })` - its "Only these days" sentence and a
  surgeon's trade note, which still said "East").
  Nothing a non-scheduler sees says "East", "Davenport" or "DSG"; *home* ranges show to nobody but the scheduler.
- **A failed read is said in place:** under the Time off list, "Some vacations set by the scheduler could not be loaded - the list may
  be incomplete until they load." (`vac-derived-failed`) - never the look of "no vacations".
- **Unchanged (item 4):** `?public=1` and its share links, print, the calendar feeds (`calendar-sync`; `?east=1` still draws *away*
  only), the office digest, the daily reminder, the ER export, e-mails, push and pay read `time_off`, or no vacations at all, and
  never call the function.
- **How fast (item 5):** an away <-> home tap reaches every signed-in client on its next 60 s poll; a range Davenport changes reaches
  the cache at the next refresh (the daily server job, 25.5, or the scheduler's button) and every client on the poll after it.

### 25.3 The scheduler's warning for the East person's own range (item 2)

- **Davenport owns it**, so his own away / unreviewed range is never refused, dropped or moved. `eastVacationOwnWarnings`
  (`helpers.js`) lists, per upcoming range of `vacEastAway`: the days from today on that leave fewer than the minimum around with him off
  (`vacationGuard` run for him with his own East ranges taken out of `eastAway` - otherwise his own range would exempt every day),
  and the published days he holds inside it plus a primary the day before (`eastVacConflictRows`). A warning only - never a block,
  a dropped range or a moved lock.
- **Where (the scheduler's only, `eastDetailsVisible`):** `EastVacWarnBox` in Setup > East feed and in the Time off East card (a
  button per date opens the day editor; `eastVacationWarnText` words each line - dates only, no reason); the coverage strip's count
  `cov-eastvac-warn` (it opens that panel); the day editor's East lines (`eastVacationWarnDays` / `eastVacationWarnLine`: "... a
  Davenport range is never refused").
- **Server side:** a run of the daily refresh that makes a new or changed away / unreviewed range writes into its `east.refresh`
  audit detail - dates only - the days that range leaves under the minimum (`silvis_vacation_short_days`, the ONE SQL definition -
  never a third copy of the guard's counting) and the published days held inside it (25.5). No e-mail, no push.

### 25.4 The review reset and the silent-empty guard - both refreshes

- **ONE reset** (decision 4): `east_vacation_reset_stale(p_from)` deletes, over the cache as the database holds it, every review of an
  East person ending on or after `p_from` whose exact range is no longer a merged range (reason `changed` when it still overlaps one,
  else `removed`), with one `eastvac.review` audit row each. The in-app refresh calls it through `runEastReviewResets` ->
  `derivedVacDb.resetStale` (`p_from` = `fromMon`, the main window's Monday) with the scheduler's token and re-reads the reviews
  (it writes no audit row of its own on that
  path); while the function is missing (404 `PGRST202`) it runs its 9/23 client loop, and any other failure resets nothing and is
  named - never a fallback that could reset twice. The server refresh calls the same function with the service role, `p_from` = the
  main window's Monday.
- **The backstop - applied 2026-10-22 04:50 UTC** (revision aa, 2026-10-21 - report-first; `sql/migrations/2026-10-21-east-reset-backstop.sql`,
  section 4.3). The guard below uses the cache as its witness, so it cannot see a cache that already lost a person's ranges (a write
  to `east_feed` outside the two guarded refreshes, a future regression of the write plan, a hand call of the reset); after that a
  blocked or empty read passes it and the reset would delete every review of his as `removed`. Since the apply, the function first
  reads ONCE the East people the cache holds a merged range of ending on or after `p_from`; a person with reviews ending then but no
  such range keeps every one of them - none deleted, none returned - and gets one `eastvac.reset.kept` audit row per call while the
  state lasts (the scheduler's Activity log; neither caller names it - D6, not now). Everyone else is reset exactly as above, and
  both callers are unchanged. The cost: a range Davenport truly removed keeps its review until a range of his shows again (a review
  with no range derives nothing), and a range re-added with the same dates gets its old decision back; a review the scheduler
  knows is gone is deleted by hand (D8). The record: `docs/SCHEMA-REVIEW.md` "2026-10-21 - east_vacation_reset_stale keeps
  a person's reviews when the cache holds no range of his (revision aa)".
- **The silent-empty guard** (critic A7). An RLS-blocked read on the Davenport side answers HTTP 200 + [] - trusted, it would clear
  the cached ranges and the reset would delete every review as `removed`. `eastVacationReadGuard` (`east-feed.js`; its arguments
  feed, cachedRows, codes, from) trusts the vacation leg only when none of four problems holds: `read-failed` (the `time_off` read failed), `unresolved`
  (a code is not in the Davenport roster), `missing` (no list came back for a code) and `empty-while-cached` (a code answered 0 ranges
  while the cache holds ranges of it inside the read's window); `eastGuardText` words them. Untrusted: every fetched week keeps its
  cached list (`keepCachedVacations`), no review is reset, the run records `ok:false` and the toast says why. The server's copy is
  pinned behaviour-equal.
- **The cache is read first** (the A3 review): the in-app refresh reads `east_feed` itself (`loadEastTables(true)`, after the codes,
  before Davenport) and runs the guard and the plan over that read (`cacheBefore`), never the state's copy; a failed read stops the
  whole refresh - writing a week needs its cached list - with one `ok:false` audit row ("stopped": cache-read) and an error toast.
- **Where a run shows.** Every run writes ONE `east.refresh` audit row - the in-app one per press with `ok` / `error` / `errors` /
  `source` `app` / `vacations.trusted` / `guard` / `reviewResetVia`, the server one per day with actor `cron` (decision 5). Setup >
  East feed reads the newest rows when it opens and after each refresh (the scheduler's `audit_read`; never on the poll) and shows
  them through `eastRefreshStatus`: "Server refresh (daily) <time>: ok - N published week(s) cached", or FAILED with the error and
  "the cached weeks were kept"; "No refresh on record yet." until the first. When the newest row is an in-app one, a second line
  gives the newest server run, or "No server refresh in the 10 newest refresh records (the daily job runs at 10:30 UTC)." when
  none of the 10 rows read is the server's. Setup's staleness warning fires after 2 days (`EAST_FEED_STALE_DAYS`, decision 5; it
  was 14 while only the button wrote the cache).
- **No phantom-week delete** (decision 14, deferred): a week the Davenport app removed stays cached; a delete would need the same
  guard (never on an empty or sharply shrunk read) and a re-plan of the vacations riding on it.

### 25.5 The daily server refresh - `east-feed-refresh` (items 6 and 7)

- **A fifth edge function** (`edge-functions/east-feed-refresh/index.ts`), deployed 2026-10-20 01:42:59 UTC (v1 - 25.6); not a mode of `daily-reminder` or
  `office-notifications`, which are pinned to read no East vacation. One run is the in-app *Refresh from Davenport*, unattended.
- **The gate first:** the `x-cron-secret` compare (the `@cronSecret` block, byte-identical to `daily-reminder`'s) is the handler's
  first statement and fails closed (401, nothing read; no CORS answer); then 405 (not POST) and 500 (no config). The body fails
  closed too (the A2 review): only `{}` or `{"dryRun": <boolean>}` runs - text that does not parse, an array, null or an unknown key is
  a 400 before any read (Windows PowerShell 5.1 strips the inner quotes of a `-d` JSON argument; a mangled dry run must never run
  live).
- **The windows** (decision 15, critic A1): Central today -> `eastRefreshWindows`, mirrored in UTC date arithmetic - the main window
  with the vacations, and the weeks-only extra leg (12 months back; ahead only while contiguous - `eastExtraWeeks`). The mirror is
  pinned against `east-feed.js` by behaviour under six time zones (critic A9), not byte-identical text.
- **Reads:** Silvis with the service role (the blob -> the East codes, the app's `eastVacationPerson`; every `east_feed` row); the
  other project with its public anon key - `fetchEastWeeks`' three reads, GET only, 8 s each.
- **Writes, in the in-app order:** the `east_feed` upsert (merge-duplicates), the `east_forecast` prune inside the published
  coverage, the cache re-read, the ONE reset (a trusted vacation leg and a re-read cache only - 25.4), the extra leg, then ONE
  `east.refresh` audit row with actor `cron` (`actor_name` 'east-feed-refresh (cron)'), `ok`, `error` and `errors`. There is
  never a delete of a cached week, a write to the other project, a mail, a push or a `time_off` row.
- **Failures:** a read the plan needs or the cache write failing is a stop - 502, the cache kept, an `ok:false` audit row; a failed
  `time_off` read, guard, prune, re-read, reset or extra leg is named in `errors` with `ok:false` (200). Never "no East call", never
  "no vacations".
- **dryRun** reads and plans everything and writes nothing (no row, no prune, no reset, no audit row); its answer starts with
  `"dryRun"` and says what a live run would write - the post-deploy proof through pg_net.
- **Item 2's warning:** when the run made a new or changed away / unreviewed range (`silvis_derived_vacations` against the cache before
  the run), the audit detail carries `newRanges`, `shortDays` (from `silvis_vacation_short_days`) and `heldDays` - dates only (25.3).
- **The cron job** (decision 16): `silvis-east-feed-daily`, `30 10 * * *` UTC (05:30 CDT / 04:30 CST - before the Monday 11:00 UTC
  digest, which reads `east_feed`, and the 13:00 UTC offers job), `timeout_milliseconds` 60000 (pg_net's default is a few seconds;
  one run makes up to five reads of the other project), the Vault secret every job reads. No new secret. Scheduled since 2026-10-20
  (`cron.job` jobid 8, active; its first run, 2026-10-20 10:30 UTC, observed - its `east.refresh` audit row, `ok` true - 25.6):
  `edge-functions/README.md` section 4 holds the statement, section 3 the deploy order and its record.

### 25.6 Tests, the apply, the deploy and the ship

- **Tests.** `test/schema.test.js` (the migration pinned statement by statement, `schema.sql`'s mirror, the probe's 56 cases and its
  header, the pre-check, the short days, verify-rls section 20 graded against a faked CLI (20i included), no apply script in the
  repo, the `docs/SCHEMA-REVIEW.md` record); `test/edge-functions.test.js` (the real handler against a fake Silvis and a fake other
  project - the gate, the body, the order, dryRun, the A7 guard (at the read window's edges too: a cached range straddling the main
  window's Monday or `vacationsTo` keeps the cache - the review of 10/18), a rewritten older cached row, every stop; the UTC mirror
  against `east-feed.js` by behaviour in child processes under UTC, America/Chicago, Asia/Tokyo, Pacific/Kiritimati, Pacific/Pago_Pago
  and Australia/Lord_Howe; the README's deploy record line for line); `test/east-feed.test.js` (the guard, its window edges and its
  words); `test/data-layer.test.js` [P31A3] (every helper, `derivedVacDb` against a fake fetch, the refresh and the display lifted and
  run per role, the pins), [P31A5] (these docs) and [P31A-R] (the review of 10/18); `test/ui/smoke.mjs` (both functions answered by
  the harness on every page, never passed through - an unmocked reset POST would be a live write; the refresh-reset step asserts ONE
  reset POST, critic A8; the scheduler's derived line, the East range's own short days gaining the harness's day (read before from the
  Time off East card's box - never the strip's total, a count of ranges the live rows can already hold a warning in: the review of
  10/18), the strip's wording, the box, the editor line and the last-refresh line; an office page's dot, "Off: Khan" and read-only
  line; `?public=1` calls neither function). Offline, the SQL ran on PGlite in a scratch folder outside the repo (the probe 56 / 56,
  21 mutants, the JS <-> SQL parity, the guard against the short days).
- **The order** (Faraz, one step at a time, each pasted back): (1) `apply-east-vacations.sh` from the Part A worktree - `--dry-run`
  first (steps 0-3, nothing applied), then the run (type APPLY in capital letters); (2) the record step (`docs/SCHEMA-REVIEW.md`,
  verify-rls section 20 strict, `schema.sql` revision x applied, this status line); (3) the Part A client on Faraz's go (main merged,
  the gates and the smoke); (4) the `east-feed-refresh` deploy from PowerShell - the file's sha256, the deploy with
  `--no-verify-jwt --use-api`, the download-and-compare, then an unauthenticated POST answering `401` (`edge-functions/README.md`
  section 3), then `SILVIS_EAST_REFRESH_DEPLOYED=1 bash scripts/verify-rls.sh` - 20i: an unauthenticated POST and a wrong
  `x-cron-secret`, each the function's own `401` `{"error":"unauthorized"}` (a 401 with another body is the gateway's JWT check);
  (5) the dryRun proof through pg_net in the SQL editor; (6) the cron job `silvis-east-feed-daily`; (7) the next morning, Setup > East
  feed shows "Server refresh (daily) ... ok". Then the README's record step rewords its four-functions / four-jobs sentences and drops
  `SILVIS_EAST_REFRESH_DEPLOYED` - every plain verify-rls run grades 20i from then on, as 19i since Prompt 30's record step.
  *As run: (1) on 2026-10-19 - the `--dry-run` at 04:29Z from the Part A worktree, then the run at 22:52:38Z from the main clone at
  `b0344bd` (applied 22:53:18Z; a 13:12Z run stopped at APPLY, nothing applied); (2) the record step (`8576902`); (3) came first -
  main merged and shipped on 10/18 as 2026.10.18b, before the apply; (4)-(6) by Faraz on 2026-10-20 (UTC; the evening of 10/19
  Central): (4) from the main clone at `477936d` (its `index.ts` the same bytes as at the Part A merge `80c2c2b`, sha256
  `ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0`) - `east-feed-refresh` v1 listed ACTIVE at 01:42:59 UTC, the
  uploaded and the re-downloaded `index.ts` both that sha256, an unauthenticated POST `401`, then that clone's verify-rls (sections
  1-20) with the flag: 20i's two PASS lines, each `401` `{"error":"unauthorized"}`, section 20 64 / 0, `RESULT: 535 passed, 0
  failed`; (5) in the SQL editor, the dryRun answered at 01:55:53Z - `200`, the answer starting
  `{"dryRun":true,"ok":true,"error":null,"errors":[]` (only its first 400 characters read); (6) `silvis-east-feed-daily` created
  there (jobid 8, `30 10 * * *`, active - five jobs). The deploy's record step then dropped `SILVIS_EAST_REFRESH_DEPLOYED`:
  verify-rls grades 20i on every plain run since. (7) on 2026-10-20, the first scheduled run (10:30 UTC, 05:30 CDT), read back that
  morning: Faraz's `audit_log` read in the SQL editor (the README's section 3 step 6 read) - exactly one `east.refresh` row with
  `actor_id` `cron` (the 01:55:53Z dryRun wrote none), created 10:30:08Z, `ok` `true`, its summary naming 22 published weeks in the
  main window, 0 forecast rows deleted, 9 East vacation ranges and 38 more weeks cached; then Claude Code's anonymous read of
  `east_feed` - 60 rows, first week 2025-12-29, last 2027-02-15 (as the 10/19 pre-check read them), the 22 published weeks
  of the main window (2026-09-21 .. 2027-02-15) with `fetched_at` 2026-10-20 10:30:06.524Z and the other 38 (2025-12-29 .. 2026-09-14)
  with 10:30:07.546Z (the pre-check's latest 2026-10-15 03:07:29Z) - the summary's 22 + 38. Not read: the row's `errors` (`ok`
  true - none recorded) and whether a review reset ran (the summary names none). The source's header still reads "NOT DEPLOYED" on
  purpose - the repo copy stays byte-identical to the deployed v1; it flips, with its pin, at the next source change.*
- **Rollback** (only on Faraz's and Claude Code's decision), in this order: unschedule the job; leave or delete the function; revert
  the client merge; the database - the 9/30 guard body first, then the five drops (the migration header). The data needs none: a run
  writes only what the in-app refresh writes, and every reset review is in its `eastvac.review` audit row.
- **Revision aa** (the backstop, 25.4 - report-first, applied 2026-10-22 04:50:53Z by Faraz with `apply-east-reset-backstop.sh`; its
  record is section 4.3's and `docs/SCHEMA-REVIEW.md` "2026-10-21 - east_vacation_reset_stale keeps a person's reviews when the cache
  holds no range of his (revision aa)"): `test/schema.test.js` pins the file kept as it ran (its body's sha256), its mirror, its probe
  (15 cases) and pre-check; verify-rls section 23 grades the probe on every plain run (its 15 cases, the count, its leftovers - added
  by its record step). Its own rollback is revision x's file re-run (aa writes no review; its `eastvac.reset.kept` rows stay as history).
- **Still open:** the 60-day horizon of an unreviewed range (rules doc section 8 item 17); phantom weeks (decision 14); the wording on
  a future East-code surgeon's own lines if he is not the scheduler ("set by the scheduler" while he decides them himself - decision
  12); server enforcement in `CL009` / `apply_trade` / `OF002` (decision 17).

## 26. Fierce's weeks from the DSG lists (Faraz 11/11; Prompt 34)

*Faraz's decision of 2026-11-11 (Prompt 34): "Silvis reads Fierce's Davenport weeks from the DSG app, for the weeks Davenport
hasn't published." Built 11/11 on branch `feat/fierce-weeks-from-dsg`; the client and the rules ship with the merge, the server
function's v3 with its own deploy (26.6). Merged 11/12 (the client live as 2026.11.12a); the same day
Faraz answered the day-before-a-vacation reading (26.5 item 2; branch `fix/derived-day-before`). `east-feed-refresh` v3 was
deployed 2026-11-30 18:43:25 UTC, then its dry-run proof and a first refresh at 18:44 UTC caching both lists (26.6). Rules
doc: section 3 (Fierce) and section 8 item 29.*

### 26.1 The source - two lists, one fact

The Davenport app keeps two lists of Mondays in its setup row (`call_schedule_data` `main`, the row `fetchEastWeeks` already
reads for the roster): `backupMondays` and `fierceBackup`, each written as an array from a Set (unsorted, past weeks kept).
Its generator stamps a week's flags from them (`isBackup = backupMondays.has(monday)`, `isFierceBackup =
fierceBackup.has(monday)`), and its Backup Weeks card writes a mark and an existing week's flag in one action - "two
representations of one fact"; a Monday on a list with no generated week is its own pending mark. So:

| Davenport list | week flag | Fierce at East | Silvis | key here |
|---|---|---|---|---|
| `backupMondays` | `isBackup` | primary | backup all week | `eastPrimary` |
| `fierceBackup` | `isFierceBackup` | backup | primary all week | `eastBackup` |

(the key names are `statedWeeks`' own). Read 11/11: 13 Mondays on each list, none invalid, none on both; every one of
Davenport's 60 published weeks carried exactly the flags the lists say.

### 26.2 The cache - no schema change

Both refreshes already read that row and already upsert the main-window `east_feed` rows, so the lists ride in those rows'
payload, beside `data.vacations`: `data.eastLists = { eastPrimary: [Mondays], eastBackup: [Mondays], readAt, dropped }` -
valid Mondays from the refresh window's first Monday on, sorted; `readAt` the time of the last TRUSTED read; `dropped` a
count. `fetchEastWeeks` returns `lists: eastListsFromBlob(blob)` (no request added: the same GETs, request for request in
both refreshes), `eastListsPlan(feed, cacheBefore, today, from)` decides what the weeks written carry, `eastAttachLists` writes
it into every week a refresh writes (the main upsert's and the extra leg's), and `eastCachedLists(rows)` reads the copy with the
newest `readAt` back. Nothing else
of the Davenport row is cached; an entry that is no Monday never reaches the cache as text (the scheduler's toast and audit
row name it). No table, column, policy, RPC or apply; `east_feed` stays anon-readable and holds Mondays only.

Why not its own table: a migration, RLS, a verify-rls section, an apply script and its harness, a smoke route and a
missing-table contract in the client and the function - for one small object both writers can already place. Why not the
Silvis blob (a second row or a column): its autosave, compare-and-swap and wipe guards. Why not a marked week row in
`east_feed`: every reader of that table takes a row for a published week (coverage, Khan's busy days, the calendar feed, the
digest). The price of riding in the rows: a refresh by an OLDER writer rewrites the payload without the key (26.6), and the
copy is repeated on every row the two legs write (about sixty rows - some 30 KB in all).

A refresh that fetches no week at all writes nothing, so the copies stay; a cached week rewritten for its vacation list keeps
the copy it had. **The weeks of the extra leg (outside the main window) carry the copy too** (the 11/11 review - they carried
none): a week that slides out of the main window is rewritten by that leg, so a run whose MAIN read is empty (Davenport's
newest published week more than five weeks back - exactly when the lists are the only source of his weeks) rewrote every week
that held the lists without them, while its toast said "read" or "kept". `written` (the answer, the audit detail) is true
when a week of either leg holds the lists; "NOT cached" is said when none does.

### 26.3 The read guard (`eastListsGuard`) - the rule chosen

On the pattern of `eastVacationReadGuard`. Trusted when both keys are arrays and no upcoming week is lost. NOT trusted - both
cached lists kept as they are, nothing new taken, the run ok:false with the words of `eastListsGuardText`:

- `missing` / `not-array` - a key did not come back as an array;
- `empty-while-cached` - a list has no valid Monday, or
- `lost-week` - it no longer names a cached Monday of this week or later that Davenport has not published - **unless the read
  is clearly healthy: that list still holds every week Davenport has published with its flag** (the weeks just fetched, then
  the cached rows; forecast rows never), and there is at least one such week;
- `empty-while-published` (the 11/11 review) - a list has no valid Monday while a published week carries its flag, whatever
  the cache holds - a cache with no copy included. Davenport keeps past weeks on its lists, so an empty list beside a flagged
  week is a wipe or a reset; before, such a read over a cold cache was taken as "0 weeks", ok true. An empty list is taken
  only when nothing speaks against it: no cached upcoming week of it, and no published week with its flag.

**Which published weeks count (the 11/11 review):** the ones the run can vouch for - a week it just fetched, or a cached row a
refresh re-read within `EAST_LISTS_VOUCH_HOURS` (84) before the run's own time (`eastListsPlan` passes `feed.fetchedAt`; the
daily server run re-reads both windows, so two missed runs are tolerated - 72 h, the first choice, sat exactly on the third
run, and a run a second later in its minute found the rows stale). A cached row no refresh reads any more - older than
the 12-month window, or a week Davenport no longer returns - keeps whatever flag it had: counted, one such row whose Monday had
left the list refused every later edit of that list for months, with nothing on this side able to accept the read. It
neither blocks nor vouches. Whether a lost week is PUBLISHED is still read from any row.

**So the verdict follows the cache's age as well as the read** (the re-check, 11/11). After a gap longer than the window, a
list that lost a week and is vouched for only by flagged weeks OUTSIDE the main window is kept by the first refresh - whose
extra leg re-reads those weeks - and taken by the next (`test/edge-functions.test.js` runs the two refreshes through the
handler). A flagged week inside the main window is fetched by the run itself and vouches at once, and with the daily run in
place no cached row is that old.

A lost week Davenport HAS published is no loss (the published row decides); a past week neither; with no cache nothing can be
lost, so a first read that names weeks is taken as it is. What it catches: a wiped, reset or reformatted list, and one reverted past a published
marked week. What it cannot: a revert that loses only marks made after Davenport's last publish - indistinguishable from a
real edit on our side. A kept list clears by itself when Davenport publishes the week, when the mark is repaired there, or
when the week passes. The blob read itself failing fails the whole refresh as before (the roster comes from the same read).

### 26.4 Precedence, warnings and Setup

`deriveFierceWeeksDetail(weeks, opts)` -> `{ weeks, warnings, lists }` (`deriveFierceWeeks` returns `.weeks`): a published
row first (flagged or not; a forecast row is no published row), then the lists - by default the copy the rows carry, so no
caller passes them and none can forget them (`opts.listedWeeks` overrides; `null` = none) - then the stated weeks.
`source` is `feed` | `list` | `stated`, shown as published / DSG list / stated (`eastSourceLabel`). Two warnings: `both-lists`
(a Monday on both lists reads as East primary = Silvis backup, the reading of a published row with both flags) and
`list-vs-stated` (the list stands). `deriveFrom` filters weeks and warnings. The app's `ctxInputs` carries the warnings
(`eastDerivedWarnings`); `scripts/preview-generate.js` and `scripts/publish-preview.js` read the lists through the rows like
the app.

Setup > East feed > Derived weeks: the legend (`EAST_DERIVED_LEGEND`), the lists line (`eastListsStatus` /
`eastListsStatusText`: last read, the counts, **KEPT** when a later refresh wrote an older copy back - a row stamped more than
five minutes after the copy's read, since the extra leg's rows of the same refresh are stamped seconds after it - or "none in the cache"),
the warnings, then the upcoming weeks each with its source and - from the rules context - the days a holiday unit adds or
his vacation takes away; earlier weeks fold away. The Setup issues list says when a derive-weeks surgeon's cache holds weeks
but no lists - and so does **Generate** (the 11/11 review: the notice was silent where the lists are used): a run in that state
stamps its preview with a red warning beside Accept and warns in its toast, from the same two readings (`helpers.js`
`suDerivesFromEast` / `suEastListsCached`); `scripts/preview-generate.js` prints the lists' state and records it in its JSON.
The day editor's East line names the two new kinds of day: a day a holiday unit adds ("outside the East week") and a day whose
derived lock yields to his vacation. The words that name the other app live in `east-feed.js`, not in `index-source.html` (the rebrand pin R.4).

### 26.5 Faraz's two calls on the preview (11/11) - `rules.js` `rdDerivedUnitsAndVacations`

Read once in `buildContext`, right after the derived days are set, so `eligibility`, the generator's lock seeding, the
conflict reports and the UI see one picture:

1. **"Give Fierce Memorial Day."** A holiday unit with a day in a derived week is the derived surgeon's in that role on ALL
   its days: the unit's days outside the week become derived days (`ctx.derivedUnitDays`). Before, the lock held the unit's
   days inside the week, the unit's one-holder rule kept everyone else off the rest and his run limit refused him there - a
   slot nobody could hold. The yearly holiday plan has read it so since Prompt 25 (section 20); the generator now agrees.
   Never before `deriveFrom`, never over a day his other derived week gives him the other role (a warning), never over another
   surgeon's derived slot; an explicit locked row still beats it (the yield rule - rules doc section 3; `rdDerivedOverridden`).
   **And only while the unit is his** (the 11/11 review): an added day keeps the unit days of his week behind it
   (`ctx.derivedUnitBase`), and when every one of them is someone else's in that role - a hand lock, a trade, a published row,
   an outside cover, or he himself locked into the other role - the unit is that holder's and the added day counts as
   overridden (`derivedUnitLost`, read live from the schedule by `rdDerivedOverridden` and by the generator's lock seeding
   over its working copy). Before that fix a unit Acton held on Saturday and Sunday was split: the Monday was locked to
   Fierce. A regenerate over unlocked rows inside the range keeps the unit with him (those rows are cleared first).
   The added day then follows the unit's one holder - or stays OPEN, with reasons, when that holder cannot take it (the unit
   rule's own outcome, as before 11/11; rules doc section 8 item 29 (l)). With only PART of the unit's days of his week held
   by someone else the unit is not lost: the added day stays his, and a lock of his on it stands whatever the rest holds
   (locks never move) - the generator's warning names the split.
2. **"Don't put him on if he has a vacation listed."** A derived lock yields on a day of his own vacation (`time-off`); a
   holiday unit yields
   whole (`holiday-unit` on the days the vacation itself does not touch). **11/12 (Faraz: "he can be primary at Silvis that
   week now" - the vacation moved to start the Monday after his week, and Sunday stays his): the day BEFORE a vacation does
   not yield.** The derived lock stands there; `eligibility` still names `day-before-vacation` for him on that day, so the
   generator - which seeds a derived lock whatever his own reasons - lists it in `diagnostics.lockViolations` (lock
   `derived`; `import+derived` once the row is published or is an accepted plan unit; a held slot that is no lock - a
   fixed slot: fill-open-only, or a claimed or traded day - goes to `diagnostics.fixedViolations`) and adds one warning per derived week and role
   ("vacation: the derived week of ... keeps him on ..., the day before his vacation - the day before a vacation does not
   move a derived week"). The line is about his own derived day and that one reason (never another surgeon's lock the day
   before his vacation, never a derived lock over another rule), names the derived week also for a day a holiday unit
   added, and is not written with `yieldToVacation` false. The 11/11 reading - the day before
   yields too, `day-before-vacation`, for a trailing-edge role (`ctx.trailingEdgeRoles` - read once, in `buildContext`: a
   value that is no list reads as `["primary"]`, with a warning; the planner and the server function read it the same way,
   without one) - is the data switch `yieldDayBefore`. A yielded day leaves `P.derived` and `ctx.derivedByDay`
   (`ctx.derivedVacationYields`), so it is filled like any other day; `P.derivedYield` keeps the role, and `eligibility`
   still keeps an East primary week out of Silvis primary there (`east-busy`, as on an overridden derived backup day).
   `helpers.planHolidays` reads the same: a vacation on a unit of his derived week no longer leaves the unit open, and
   (11/12) a unit whose last day is the day before his vacation stays his - the planner sets his own day-before refusal
   aside for the slot his week gives him and says so in a warning - only when nothing else refuses him: with an opt-out or
   a limit on top the slot stays open, said once. The
   unit-whole reading is taken per role BEFORE the two-roles check, so a unit two derived weeks meet on in different roles
   yields in both when a vacation touches it (the 11/11 review). Without a vacation such a unit keeps each week's days, with
   a warning, and has slots nobody can hold (the engine's reading before 11/11; the planner reads "primary only") - none in the
   2027 lists, an open question in the rules doc (section 8 item 29 (j)).

They are data - `groupRules.eastFeed.derivedWeeks { keepHolidayUnit, yieldToVacation, yieldDayBefore }`: the first two on
unless exactly `false`, `yieldDayBefore` off unless exactly `true` (the seed carries all three; a blob without the key
reads as these defaults; `yieldDayBefore` adds to `yieldToVacation` and does nothing without it). The generator reports `diagnostics.derivedUnitDays` and
`diagnostics.derivedVacationYields` with ONE warning per unit / per yielding week - each stating the OUTCOME as read from
the finished schedule: the unit kept with him ("stays with", only when every added day is his and no unit day of his week is
someone else's); or not kept whole, with what became of each added day (his; held by a named surgeon or an outside cover;
left open; or his while named days of the unit in his week are not - a split to settle by hand); a held slot that keeps him
on a vacation day is said so, and so is the day before a vacation his derived week keeps him on (11/12) - and
`test/derived-weeks.test.js` (its own chain step since 11/22; in the regression until then) restates them from the seed (114 runs: the week of 3/29/2027 over a vacation - the day
before it kept, as his one lock violation - the same week with a vacation starting the Monday after, the 11/11 reading
switched on as data, the kept-day line's own conditions (`yieldToVacation` false, a blob without the key, a unit's added
day as the day before, two such days in one week, another surgeon's lock, another rule and his own lock in the other
role, a fixed slot of each kind), Memorial Day, Labor Day as backup, the review's cases - the unit held by someone else, a lock on
the added day, standing locks on his vacation - the re-check's - the holder unable to take the added day, an outside cover
on the unit's days or on the added day itself, he himself locked into the other role, a unit published to him and then
given away - and a unit held in part, or added by a week that starts on the holiday).

### 26.6 The server function - `east-feed-refresh` v3 (deployed 2026-11-30)

The same, function for function, in the `@eastRefresh` block (UTC): `efIsMonday`, `eastListsFromBlob`, `eastCachedLists`,
`eastListsGuard`, `eastListsGuardText`, `eastListsPlan`, `eastAttachLists`; `eastFetchWeeks` returns the lists; `eastMainPlan`
and `eastExtraPlan` attach them; the answer and the audit detail gain `lists`, the summary one clause; an untrusted read is one more entry in
`errors` (after the vacation guard's). No new request, secret, table, RPC or cron change. `test/edge-functions.test.js`
pins the block behaviour-equal to `east-feed.js` under six time zones, runs the handler against the fake Davenport (trusted,
every guard verdict, a dropped entry, nothing fetched, a main read that is empty while the extra leg rewrites the weeks
that held the lists, the run's own floor and today, an empty list over a cold cache, a refused upsert on either leg
(`written` counts only an upsert that went through: the main one refused stops the run with it false, the extra one
refused leaves it to the main leg's weeks), two refreshes after a long gap, dryRun) and pins the rows equal to the
in-app refresh's. One line outside the lists changed with it: `eastTrailingRoles` reads a `trailingEdgeRoles` that is no
list as the default, as `rules.js` does since 11/11 (26.5).

**An older writer drops the key.** An old client's Refresh (and v2's 10:30 UTC run, while v2 was live) rewrites the
main-window payloads from Davenport's raw rows. Until v3 was deployed the lists left the cache each morning and came back at
the next in-app Refresh; meanwhile the app derived from published and stated weeks and said the lists were missing. The plan
was: merge, deploy v3 the same day (`deploy-east-lists.sh`, private; `edge-functions/README.md` section 3), press Refresh
once, read Setup > East feed - the deploy came on 11/30 (below).

**Deployed 2026-11-30 18:43:25 UTC** (v2 -> v3; by Claude Code on Faraz's go, the script's steps run by hand - its DEPLOY
prompt reads the terminal): the dry-run proof answered `200` with `ok` true, both lists trusted (8 East-primary and 6
East-backup Mondays) and `written` true (in a dry run: would be written); one live run at 18:44 UTC (the daily job's own
body) cached them on all 60 `east_feed` rows. The record, with v3's first scheduled run still to read (12/1 10:30 UTC): `edge-functions/README.md` section 3,
"2026-11-11 - the East week lists".

### 26.7 Tests, the preview and the ship

- **Tests (failing first):** `test/east-feed.test.js` (the parse, the cached copy, every guard verdict and its edges, the
  plan, the attach, precedence from unsorted lists, a Monday on both lists, `deriveFrom`, the failed-read keep end to end,
  the words; since 12/8, gap 3 of the 2027 project: Davenport's relabel of 12/7 end to end on the shapes read live that
  night - a complete relabel trusted, as the live refresh of 12/7 21:31 CT was, and a partial one, an emptied list, a missing
  key or a loss with only a stale witness kept, with five anchored mutants of the guard and the plan, each turning exactly
  its named cases red); `test/rules.test.js` and `test/holiday-plan.test.js` (the two calls, their edges and their switches);
  `test/derived-weeks.test.js` (26.5); `test/edge-functions.test.js` (26.6); `test/data-layer.test.js` (the Refresh lifted
  and run: a trusted read written, every bad read kept, a dropped entry named; the pins); `test/ui/smoke.mjs` (Setup's list
  on lists the harness serves).
- **The preview** (read-only; `scripts/preview-generate.js --east-lists cache|live|none`: the cache's copy, the lists read
  from Davenport in memory the way the refresh reads them, or none): rules doc section 8 item 29 (g).
- **The ship:** no apply. The merge is the client; then the one function deploy and its dry-run proof - planned as Faraz's
  step, done 2026-11-30 by Claude Code on his go (26.6).

### 26.8 Held initials - his name on a derived week before any row exists (Faraz 11/12; display only)

*Faraz 11/12: "The app shows the areas shaded that are his primary shifts but not his initials - can we put those in as locks
so that when the next schedule is in place, his back up shifts and primary shifts are already marked out". Generate already
seeds every derived day as a locked row with his name (26.5); writing those locks months ahead would freeze them - a later
change of the Davenport lists would no longer follow - and leave the other role of some fifty days OPEN and claimable. Of
the two ways offered he chose: show the name, write nothing.*

- **The reading - `rules.js` `derivedPending(ctx, schedule, day)`** → `{ primary, backup }`: the derived surgeon of each role
  the schedule does not hold yet. A role is pending for him when it is derived for him that day (`ctx.derivedByDay`: a day
  that yields to his vacation has left it, a day a holiday unit added is in it, the day before a vacation stays - 26.5),
  nobody holds that role in the schedule (he himself included - the row shows him then; an outside cover holds a primary),
  he does not hold the other role that day, and a day a unit added is still his (`derivedUnitLost`). **Every slot it names
  is one a default Generate over that day seeds as his lock** (`test/derived-weeks.test.js` checks "pending implies
  seeded") - but for one narrow corner: a day a holiday unit added, while rows the run keeps without a lock flag (a claimed
  or traded day; any held row under fill-open-only) hold him in the other role on the unit's days of his week; and
  **the reverse does not hold**: where an unlocked row holds the role, or holds him in the other role, nothing is pending -
  the row shows what the schedule says - while a default-mode Generate over that range still clears such a row and seeds
  his lock (Accept names the change), unless it is a claimed or traded day, which every run keeps. A missing held name never means "Generate will not put him there". Pure, and display
  only: no rule, no export and no feed reads it, and `eligibility` answers exactly as before.
- **One gate** (App scope: `heldReady`, `heldFor(day, rows)`) for the three places that draw a held name: a signed-in
  session - never `?public=1` - the schedule AND the vacations read (before the `time_off` read his vacation days would
  read held too), a rules context, and from today on.
- **The calendar** (`SlotLine`'s `held`): such a slot reads his name in a hollow, dotted pill in the roster's name colour
  (`cal-held`, `data-testid="held-slot"`; the cell carries `data-held` = `P`, `B` or `PB`) where it read OPEN; a Generate
  preview's days show their own rows. The cell's `data-open`, the only-OPEN filter, the coverage strip, the Open-shifts
  board, the week rows, the share page, the print view, the exports, the calendar feeds, My schedule and the next-call line
  keep reading the schedule alone: the slot IS open until Generate writes it. The cell's hover says "held for <name>" and
  the pill's title "Held for <name> - set when the next schedule is made" - one sentence for everyone, with no East word
  (Item E2 took the East-derived marks off the grid for everyone, the scheduler included, and this puts none back; his day
  editor has the East lines). A surgeon chip filters
  his held days in, and the legend gains "= held for the next schedule (not published yet)" only while the month's grid
  draws one.
- **The day summary** (everyone but the scheduler, one tap from the pill): the role reads "<name> (held - set when the next
  schedule is made)" where it read OPEN (`editor-<role>-held`). The scheduler's editor keeps OPEN - it edits the row.
- **The offer painter:** the P / B line of such a day reads "<name> (held)" in place of OPEN (`ofp-held`; the row's
  `data-held`), for every painter.
- **Where the names come from, day to day:** a week Davenport has published derives from the cached feed and stays. A week
  that is only on the two lists (26.2) shows while the lists are in the cache - and until `east-feed-refresh` v3 was deployed
  (2026-11-30, 26.6) the daily 10:30 UTC run rewrote the cache without them: those names disappeared each morning and came back
  with the next in-app Refresh from Davenport (Setup's issues say when the lists are missing; the calendar itself does not).
- **Tests:** `test/rules.test.js` (the reading case by case, and `eligibility` unchanged on a pending day);
  `test/derived-weeks.test.js` (pending implies seeded, with and without rows in the way); `test/data-layer.test.js` (the
  gate lifted and run - public, signed out, each read missing, a past day, the preview overlay - the two call sites, the
  pins); `test/ui/contrast.mjs` (the name on the weekend and holiday tints); `test/ui/smoke.mjs` (the calendar and the
  painter on listed weeks the harness serves ten months ahead, restated from the page's own rules context; a non-scheduler's
  pill and day summary, and `?public=1` drawing none, on the first pending slot the served data holds).

### 26.9 The call dates cut the weeks (Faraz 12/7: "Starting Jan 1 2027, Dr Fierce is no longer taking call"; SIL gaps 2 and 1)

A roster entry's `activeFrom` / `activeTo` (Setup → Roster, rules doc §2) bound the derived weeks:
- `buildContext` skips a week's day outside them before it sets `P.derived` / `ctx.derivedByDay`, and so does
  `rdDerivedUnitsAndVacations` for a holiday unit's days. So nothing past his last day is locked, drawn as held or
  added from a unit.
- `helpers.planHolidays` reads the same dates for its derived map.
- `genPoolIds` leaves out of the equal-share pool a surgeon whose dates leave the whole run.

These are the same comparisons eligibility makes for `inactive`. Rules doc §8 item 37; `test/derived-weeks.test.js`
(fixture weeks, five mutants) and `test/holiday-plan.test.js` G1b.

## 27. APP shifts and APP vacations (Faraz 11/17; Prompt 35)

*Faraz's decisions of 2026-11-17 (Prompt 35): "APPs enter their own vacations and put themselves on shifts that have hours." Built
11/17 on branch `feat/app-shifts` from main `3dcbdc9` (+ its build `6bf8f8a`). The database part (revision ac,
`sql/migrations/2026-11-17-app-shifts.sql`, report-first) was applied 2026-11-18 03:04 UTC (11/17 in Central time) by Faraz
(`apply-app-shifts.sh`, kept outside the repo - section 4.3 and `docs/SCHEMA-REVIEW.md` "2026-11-17 - APP shifts and APP vacations");
the record step followed. APP shifts and APP vacations work from the build that ships Prompt 35's client (pushed on Faraz's go; an
earlier build's APP Save is refused - HTTP 400, nothing written). Rules doc: section 1 "APP shifts and APP vacations" and section 8
item 30. It builds on section 21 (Prompt 29's APP call days).*

The decisions (11/17): one shift type for now - **Inbox 07:00-17:00, Monday to Friday, not on the six holidays, one APP a
day** - and the shift types are data in Setup, not code (`{ id, label, start, end, weekdays, holidays, perDay }`; a later type
may cross midnight or run 24 hours); perDay enforced by the database; no overlapping shifts for one APP; no shift on the APP's
own vacation day; APP vacations self-entered with no approval; the scheduler and the office coordinators add them for any APP
and change or remove them (the office only before one starts - AV006); a vacation over the APP's own shift is refused
"remove the shift first"; the surgeons' vacation guard does not count APPs; everyone signed in sees APP shifts and APP
vacations, while `?public=1`, share, print and every anon-readable table show nothing; no e-mails or notices - audit rows
only. Left alone on purpose: the generator, `rules.js`, eligibility, offers,
trades, give-away, open shifts, Totals, pay, the calendar feeds, the exports, the office digest and every e-mail.

### 27.1 The data - least machinery

- **`app_call_days` is extended, not replaced.** A row gains `shift_type` and the primary key becomes `day, shift_type,
  profile_id`; how many APPs a shift holds on one day is its type's perDay, counted by `save_app_days` under its advisory lock
  (a key cannot count). Extending keeps the table's RLS, grants, cascade, index and its readers; replacing it would add a second
  table, policy set and names function for the same result. The migration's guard refuses to run while the table still holds a
  Prompt 29 call day (none live on 11/17) - there is nothing to convert.
- **APP vacations get their own table, `app_time_off`.** `time_off` is the surgeons': anon reads it (the public page, share,
  print) and its triggers are the surgeons' rules (the on-call guard, the vacation guard, the derived East reading). The new
  table is authenticated-read only, written only through `save_app_vacations`.
- **The shift types stay Setup data in the blob** (`groupRules.appShiftTypes`), read by the database the way the vacation
  guard reads `groupRules.vacations.minSurgeonsAround`: `silvis_app_shift_types(p_data)` and `helpers.appShiftTypesOf` apply
  the same rule to the same list (absent or not a list = the decided Inbox; an entry counts with a valid id, HH:MM hours and a
  non-empty list of weekdays 0-6; the first entry of an id wins; perDay a whole number 1-20, else 1). Setup > APP shifts writes
  the list through the group rules' save (its `rules.edit` audit row). The seed carries no `appShiftTypes` (the code default
  is the decided type), and like every group rule the seed's group rules replace the live ones whole on Setup > Import seed's
  Apply (its dry run shows `groupRules=update`; the command-line import refuses - RF2): after a Setup edit an in-app seed apply
  puts the types back to the decided Inbox (rules doc section 8 item 30 (j); carrying them through is a follow-up).
- **Spans.** A shift of type T on day D runs from T.start on D to T.end (the next day when end < start; 24 hours when end =
  start), Central wall clock, on a minute scale counted from 2000-01-01 with UTC arithmetic (a daylight-saving day is 1440
  minutes too). Two shifts of one APP overlap when their spans share a minute (touching is fine); a shift meets a vacation
  when its span reaches any minute of a vacation day; a holiday is any day of a stored holiday unit. A row whose type the list
  no longer names counts as its whole calendar day.

### 27.2 The database (revision ac; `docs/SCHEMA-REVIEW.md` "2026-11-17 - APP shifts and APP vacations")

- `save_app_days(p_profile uuid, p_add jsonb, p_clear jsonb, p_replace uuid default null)` - the lists are JSON arrays of
  `{day, type}`; `p_replace` names the APP a scheduler's change takes the shift over from. An APP for its own profile (from
  today on, Central); the scheduler for any current APP (a clear: any holder) on any date, past days included - AP005 and
  AP008-AP010 bind him too. Refusals, all before any write: AP001 not allowed, AP002 not yours,
  AP003 not an APP, AP004 a bad list, AP005 taken (perDay - it names the holders), AP006 past, AP007 stale, AP008 no such
  shift that day (unknown or retired type, the weekday, a holiday), AP009 an overlap, AP010 on the APP's own vacation (the
  review, 11/17: AP007 also refuses a change to an APP who already holds that shift - taken, it removed the other holder with
  no audit row; the time checks count minutes as bigint, so a far-future typo's vacation never overflows). The old
  date-list signature is dropped: an old build's Save is refused (HTTP 400 - its true / false replace flag is no uuid), never a
  row without a type.
- `save_app_vacations(p_profile uuid, p_add jsonb, p_remove uuid[])` - `p_add` a JSON array of `{start, end}`, `p_remove`
  the ids; a change is a remove plus an add in one call. An APP for itself; the scheduler and the office coordinator for any
  APP. Refusals: AV001 not allowed, AV002 not yours, AV003 not an APP, AV004 a bad range (ends before it starts, longer than a
  year, two in one Save overlapping, more than 50), AV005 on the APP's own shift ("remove the shift first"), AV006 a started
  vacation changed or removed by anyone but the scheduler, AV007 stale, AV008 overlapping another vacation of that APP. An
  identical range sent again is kept.
- `app_call_names()` re-created: the holders of a shift or a vacation, the caller's own APP profile and, for the scheduler and
  the office, every APP profile (display name and the APP flag only). `silvis_app_shift_types(p_data)` is internal (EXECUTE for
  the service role; the two save functions call it as their owner).
- Both save functions take ONE advisory lock (`app_call_days:save`) - a vacation and a shift of one APP are always checked
  against each other's commit - and write one audit row per Save that changed something: `appdays.save` ("<APP name>: inbox
  11/18, 11/19; removed inbox 11/25"; a change reads "inbox 11/18 (was <name>)") and `appvac.save` ("<APP name>: vacation
  12/1-12/5"). No notification row, no e-mail. The client writes no audit row of its own.

### 27.3 The client

- **`helpers.js`** (pure): `APP_SHIFT_TYPES_DEFAULT` and `appShiftTypesOf`; `appShiftHours` ("7a-5p" with an en dash),
  `appShiftWeekdayWords` ("Mon-Fri"); `appShiftSpan` / `appSpansOverlap` / `appVacationSpan`; `appShiftRunsOn` (unknown /
  retired / weekday / holiday); `appShiftDayMap` (the day's shifts as a list, in the types' order); `appVacationRows` /
  `appVacationMap` (the surgeons' vacation-map shape, so `groupVacationRows` and `vacRangeLabel` read APP vacations too) /
  `appVacationsOn`; `appShiftCellState` / `appShiftToggle` / `appShiftCellWords` / `appShiftPlan` / `appShiftDraftDiff` /
  `appShiftDraftPrune` (My APP shifts - since the review, 11/17, it also drops a drafted add a vacation of the APP's own or
  another shift of its own made impossible, so Save never sends one the database refuses); `appShiftSavedNote` /
  `appVacSavedNote` (the audit wording after "Saved: ");
  `appVacationEditable` (the surgeons' Time off rule) and `appVacationCheck` (the client's first look before a vacation save -
  the database checks again). The error words read the AV codes too, and a read answered 42703 (no `shift_type` column -
  revision ac absent or rolled back) is "unavailable", never an empty list.
- **`config.js` `appDaysDb`**: `load()` reads, with the user's fresh token, the typed shifts (paged on their key), the APP
  vacations (paged on their id) and the names, and answers `{ state, rows, vacations, names }`; `save(profileId, add, clear,
  replace)` sends typed lists and `p_replace` (a profile id or null); `saveVacations(profileId, add, remove)`. Nothing else in the
  client names the APP tables or their functions.
- **The calendar** (signed-in only): one A line per shift - "A <last name>" and its hours (`cal-app-hours`; on a phone the
  hours wrap under the name, readable at 390 px in both themes); the vacation bar's APP entries ("A" + the short name,
  `data-appvac`, after the surgeons'); the legend's `legend-app` (the hours this month draws) and `legend-appvac`. **The day
  editor**: the summary's `editor-app-line` per shift and "APPs off: ..." (`editor-app-off`); the scheduler's block - one
  `editor-app-type` line per type that runs that day, plus one per type a holder holds on a day it no longer runs
  (" - not offered this day", Clear only); a line of a type that runs that day has Set APP (Change APP on a shift of one APP
  a day that has its one holder) and a Clear per holder, one shift per click, saved at once apart from the day's Save. Once
  the APP read has loaded, no block on a day with no line, or while no account is marked APP and the day has no holder; a
  failed or unavailable read, or a first read skipped for want of a fresh token ("not loaded yet"), shows the block with its
  one state line on any day instead; while the account's first read is still out, no block.
- **Mine**: My APP shifts (`AppDaysCard` - a month of days for one type at a time, the type picker `appdays-type` once a second
  type is offered; a taken shift shows its holder; a grey day has no shift for the APP - the weekday, a holiday, its vacation,
  an overlap; one Save) and My vacations (`AppVacationsCard`, mode `mine`). **Time off**: APP vacations (`AppVacationsCard`,
  mode `all`) beside the surgeons' - every signed-in role reads it (a surgeon, a viewer or a follower once there is one); the
  scheduler and the office add one for any APP and change or remove one (the office only before it starts -
  `appVacationEditable`, AV006).
  **Setup > APP shifts** (`AppShiftTypesCard`, `setup_app_shifts`, between Users and Rules): add a type, rename one, change its
  hours, weekdays, holidays or perDay, retire one with no shift from today on (Restore offers it again); an id is fixed once
  saved, and so are a type's hours once it has a shift on file (review 11/17: the hours place every booked shift of the type -
  new hours are a new type). A former APP's vacation offers Remove, never Edit (an edit re-adds it, refused AV003); the phone
  grid's short labels count the APPs on vacation too; the empty-list lines show only after a read that worked.

### 27.4 Follow-ups (not built - Faraz's step 7)

- The APP's own calendar feed (today the feeds carry surgeons only).
- APP shift counts in Totals.
- APP coverage in the office digest.
- Carrying Setup's shift types through a seed apply (today the seed's group rules replace them - rules doc section 8 item 30
  (j)).

### 27.5 Tests, the apply and the ship

- `test/data-layer.test.js` [P29] - rewritten for the typed shifts and the vacations: every new helper run, `appDaysDb`
  sandboxed (the three paged reads, the two POST bodies), the client's loaders and saves lifted and run, the pins of each card,
  and the cross pins against revision ac (the parameters and the keys config.js sends, the AP / AV codes and words, the return
  keys, the columns, the paging keys = the primary keys, the default type and patterns, and `appShiftTypesOf` on the probe's own
  blob = the probe's P4 / P5 answers).
- `test/ui/smoke.mjs` "P35" (against a mock of both tables and the three functions in revision ac's order and words, the shift
  types and holidays read from the served blob): an APP adds two inbox shifts and a vacation, readable at 390 px in light and
  dark; a second APP is refused on the taken shift; a shift on the APP's own vacation is refused (the card, the vacation form,
  and AP010 through the scheduler's editor); the office adds, changes and removes an APP vacation; `?public=1` and the share page
  show none of it; Setup > APP shifts adds a type and reverts it without a write and shows the served type's hours fixed while it
  has shifts on file. The P29 steps run on the typed client, every page served the decided Inbox whatever Setup holds live
  (review 11/17); the phone row-height check (spec H) allows one hours line per APP shift, each line bounded by its own line
  height. Not driven: a second offered type (the picker, an
  overlap, "(n a day)"), Setup's Save / Retire, an APP changing its own vacation, the print view - the unit tests and the
  probe cover those rules.
- `test/schema.test.js` "revision ac" (the migration, its mirror in `sql/schema.sql`, the probe's 135 cases, the pre-check,
  verify-rls section 25 graded against a faked CLI, section 18's superseded arm, the docs) - CI's run on the feature branch
  stands in for the local one.
- The order (`docs/SCHEMA-REVIEW.md`'s ten steps; Faraz runs steps 1-8 with `apply-app-shifts.sh`, `--dry-run` first): the
  pre-check (`appdays_rows=0`), Prompt 29's probe BEFORE (69 / 69), this probe BEFORE (PROBE_SETUP), the migration after typing
  APPLY, the gate after, this probe AFTER (135 / 135, leftovers 0), Prompt 29's probe AFTER (superseded),
  `SILVIS_APP_SHIFTS_APPLIED=1 bash scripts/verify-rls.sh` (731 / 0); then the record step (one commit) and the client push, on
  his go. *As run: steps 1-8 on 2026-11-18 (applied 03:04:10 UTC - 11/17 in Central time; a `--dry-run` at 03:01 UTC first applied
  nothing), each as listed; the record step made section 25 strict and dropped `SILVIS_APP_SHIFTS_APPLIED`; the client push
  follows, on Faraz's go.*

## 28. The day cover (Faraz 12/3; Prompt 43)

*Faraz 2026-12-03 (Prompt 43): "Fierce is on call next week but he is having someone cover the days and he will be on at night -
can we make a way to do that in the app?" His decisions the same evening: the cover is one of the six - a roster id, checked like
any primary day, never a free-text name; the day counts half each - 0.5 to the primary and 0.5 to the day cover, in Totals and in
call pay; the hours are 7a-5p by default and editable on each day, and the primary keeps the rest of the 07:00 -> 07:00 shift.
Built 12/3 on a branch from main `4719382`; the database part (revision ad, `sql/migrations/2026-12-03-day-cover.sql`,
report-first) was applied 2026-12-04 14:34:24Z and the build went live the same day (2026.12.04a) - section 4.3 and
`docs/SCHEMA-REVIEW.md` "2026-12-03 - the day cover (revision ad)".
Rules doc: section 1 "Day cover" and section 8 item 33 (the readings taken).*

*Amended by Prompt 44 (12/4) - section 29: the cover may be the day's backup (the swap) and is paid the stipend only. Where 28.1-28.4
say the cover is never the backup, or that call pay is half each, section 29 stands.*

### 28.1 The data - least machinery

- **Three nullable columns on `schedule_days`, not a new table.** A cover is a fact of the day's row: read with the row (the
  calendar, the public page, every export), written with the row under its compare-and-swap `version`, and cleared with the row's
  primary. A second table would need its own read policy, its own write path and a join in every reader - and a cover could
  outlive the primary it was arranged for.
- **In memory** a covered day carries `dayCover` (a roster id), `dayCoverStart` and `dayCoverEnd` ("HH:MM"); a day without a
  cover carries none of the three keys, so every map, diff, export and snapshot of a schedule that has no cover is byte for
  byte what it was. `helpers.dayCoverOf(a)` is the ONE reading: `{ id, start, end }` or null - a cover stands only beside a
  roster primary and is never the day's primary or backup; anything else reads as no cover. (`rules.js` and `generator.js`
  load no helper: they read the row's `dayCover` raw, beside its `primary`. The two readings agree on every row the
  database's checks allow - the engine does not ask again that a cover is not the day's primary or backup.)
- **The default hours are Setup data:** `groupRules.dayCover { start, end }` (Setup > Rules > Advanced > Group rules; `dayCoverDefaults`
  reads 07:00 - 17:00 when the key is absent or does not make a day part; `dayCoverSetupProblem` refuses a save that states half
  of it). The seed carries the key (its 2026-12-03 revision entry) and no cover.
- **A day part:** start at 07:00 or later, end after the start and before midnight, whole minutes (`dayCoverHoursProblem`; the
  database's `schedule_days_day_cover_shape` says the same). The primary keeps the rest (`dayCoverPrimaryHours`: "5p-7a", or
  "7a-9a and 5p-7a" when the cover starts after the handoff).

### 28.2 The database (revision ad)

Section 4.3 has the summary and the table of what changes; `docs/SCHEMA-REVIEW.md` has the migration verbatim, the refusals, who
it binds, the blast radius, the pre-check's gate rows, the probe's 43 cases, the offline proof, the apply order and the rollback.
Three things a reader of the client must know:

- **The cover goes with the primary it was arranged for.** `schedule_days_day_cover_guard` clears the three columns on any
  write that moves `primary_id` and leaves the cover as it found it - the day editor, `apply_trade`, the importer, the SQL
  editor alike. A cover re-stated unchanged beside a new primary is therefore dropped by the database without a word, so the
  client never sends one: `helpers.dayCoverWriteSteps(day, prev, a)` turns such a change into TWO compare-and-swap writes (the
  new primary with the cover cleared, then the cover against the version the first write set). Since the review (12/4) the
  day editor never asks for that shape - it takes a change of primary and a new cover as two SAVES (28.4) - so the two writes
  are left to a restore, an imported backup or an Undo that carries such a day whole.
- **The cover is never the day's backup.** The guard refuses the row by name (`DAY_COVER_BACKUP`, `P0001`) before the check
  constraint speaks, so a trade or a claim that would make the cover the backup fails whole inside its function with words the
  app shows (`describeDbError` knows `DAY_COVER_*`).
- **Either order.** The build reads `dayCoverReady` from the rows a `schedule_days` read returns (`select=*` answers the
  three columns once revision ad is applied; a read of zero rows says nothing). Until then the editor's Day cover line is off and says why
  ("Not available yet - the day cover needs the next database update"), `saveDayEdit` refuses a draft that names a cover, and
  no write names a cover column: `assignmentToDayRow(day, a, prev)` sends the three columns only when the day has a cover, or as nulls when the row
  last persisted had one.

### 28.3 The rules and the generator

- **`eligibility(ctx, day, "primary", id, { dayCover: true })`** asks "may he be this day's cover". It is the primary check
  with four differences (the comment above `eligibility` lists them): no slot is taken (no `slot-locked:`, no
  `derived-lock-held:`, never the lock holder), neither role may be his that day (`holds-other-role`, whatever
  `backupDistinct` says), the two trailing-edge reasons (`day-before-vacation`, `day-before-aledo`) do not apply, and the day
  counts half in the monthly cap and the primary target. An outside surgeon is never a cover, by hand either.
- **`holds-day-cover`** (hard, backup only): the day's cover asked as its backup. It sits beside `holds-other-role` and is in
  the reason tables of the page, the open-shifts board and the regression.
- **Half each, where days are counted against a number** (`rdPrimaryShare`): the monthly cap and the primary target in
  `eligibility`, `talliesFor`, the over-soft-limit walk (an entry of a month counted in half days carries `split: true` and
  reads "7.5 primary days in December", never an ordinal). **A whole primary day of both, where the question is "is he on
  primary call"** (`rdOnPrimary`, `eligibility`'s `holdsRole`): the runs, the weekend shapes, the weekend cap, the
  major-holiday limit (`max-major-holidays`), the window count, `preferAlternate`, the lone-weekend-day partner test, the
  day-neighbour softs. An East primary-week
  day of a cap that counts East days stays one whole day.
- **A derived backup lock is moot on a day its surgeon covers** (`rdDerivedOverridden` (d), the generator's lock seeding): the
  cover is never also the backup, so nothing is held for him there.
- **The generator never sets, moves or removes a cover.** A day that carries one keeps its primary in every mode (`fixedWhy`
  "day-cover"), the cover rides into the run beside it and goes out on the output row as it came; the day's backup stays
  regenerable. The run's own fairness counts (the water-fill, the targets) take such a day as one whole primary day of its
  primary - they count in whole days (rules doc section 8 item 33 d).
- **A derived vacation over a covered day** (`eastVacationConflicts`): the cover is listed as role "dayCover", never with a
  trailing edge.

### 28.4 The client

- **The day editor** (the scheduler): the Day cover line between Primary and Backup - none, or one of the active pool minus
  the day's primary and backup, each judged through `opts.dayCover` on the same draft context as the two roles (a failed rule
  goes through the Override panel, role "dayCover"; a check that throws fails closed), and the two hours, defaulting to the
  group's. A pick that changes the primary, or makes the cover the backup, clears the cover in the draft and says so. **One
  change at a time (the review, 12/4):** while the draft's primary differs from the primary of a day that was opened WITH a
  cover, the Day cover line is off and says "Save the change of primary first" - the cover for the new primary is a second
  save. A day edit is therefore always ONE write, and its notices never announce a cover that a second write still has to
  land; `saveDayEdit` refuses the two-write shape itself, against the row as shown and against the row as last written
  (`lastSyncRef`). Everyone else sees the cover in the day summary. `saveDayEdit` refuses a cover the day cannot carry (`dayCoverProblem`), writes the
  `schedule.day_edit` audit row with the row before and after, and tells the cover like a holder (the in-app note and the
  `manual_edit` e-mail; its "D" line rides in the text).
- **The write path** (`syncScheduleDays`): per-day compare-and-swap as before. A two-step day (never from the day editor - a
  restore, an imported backup or an Undo only) marks only its first step persisted until the second lands, so a failure or a
  conflict in between leaves the new primary without a cover on file and on screen alike, never a cover the table does not
  hold. The page-close flush chains the same two writes (keepalive); a page that dies between them leaves the day with its
  new primary and no cover - the restore is run again, and no notice had named that cover.
- **Where it shows:** the calendar's "D <name> 7a-5p" line between P and B (the cover's pill - ringed when it is the viewer's
  own - and the hours; the legend's D entry only while the month draws one; `?public=1`, share and print carry it); On call now
  and the group-call line (`onCallNow`'s `cover` / `nextCover`, `onCallPrimaryNow`, `dayPrimaryAt`: the cover inside the day
  part, the primary before and after it); Mine (a row of its own, "Day cover 7a-5p" for the primary - no trade, give or claim
  action); the week rows and the exports (`D` beside the name and the hours, only on a day that has one).
- **Totals and pay.** `ttTotalsFor` adds half for each of the two (primary, total, weekend days; `halfDays` / `coverDays` and
  `ttHalfDaysTitle` say how a figure like 6.5 came about); the weighted load follows. `payForDay` answers for the cover as for
  the primary (`role`, `share`, `split`): the stipend and the call-in rate halved (`payHalf` - the primary's half takes the
  odd cent), the hours worked paid in full to whoever logged them; a day he covers is no orphan for his call-ins.
- **"My call - Silvis + Davenport"** (`call-totals.js`): the verbatim counter is not edited; the adapter moves half a day
  from the primary to the cover afterwards (`callTotalsDayCoverHalves` / `callTotalsApplyHalves`) and the card says so in a note.
- **Paths that could move a covered day's primary say what happens to the cover:** a trade or a give (`tradeCoversLost` - the
  card's warning before it is accepted, one "Day cover removed" Alerts row per cover after the apply, read by the cover, the
  two parties and the scheduler), Accept after Generate and Setup > Import seed (`dayCoverCarry` keeps the cover on file while
  the day keeps its primary; `suDayCoverFate` names the kept and the removed before anything is written), the holiday plan
  (`coversDropped` in its confirm), Publish (a cover set, changed or removed since the last publish is a change: its "D" line in
  the dialog, and one item of the office's notice - `officePublishChange` sends it as a primary item with display strings,
  because the office function as deployed prints primary and backup items only).
- **Vacations:** the form's own check lists a day the surgeon covers ("(day cover)", `vacConflictText` - the advice is to ask
  the scheduler, a cover is not traded), and the database's trigger says the same.
- **The command-line tools set no cover.** `scripts/day-edit.js` keeps a cover through a backup edit and removes it with the
  primary it belongs to, or when its edit makes the cover that day's backup ("day cover REMOVED", three nulls in the same
  UPDATE, `dayCoverRemoved` with its `why` in the audit detail); a lock-only edit of a covered day's primary keeps him in the
  draft his rules are judged on (the review, 12/4 - his covered days count half there too).
  `scripts/publish-preview.js` refuses to move the primary of a covered day or to write its cover as the backup; its check
  after the write compares each planned day's cover with the plan, and its tallies count a covered day half for each of the
  two (the review, 12/4).
- **Known limits (the review, 12/4).** `dayCoverReady` follows each read of the schedule's rows (a read of zero rows says
  nothing): a page kept open across the database apply, or across a rollback, changes at its next read, and a save in between
  is refused with words, nothing saved. A trade applied by a page whose schedule was stale, or by a build that predates this
  one, clears the cover in the database and posts no "Day cover removed" row (`docs/SCHEMA-REVIEW.md`, Known limits). Clear
  schedule, Accept after Generate, the holiday plan's accept, Undo and a restore act on the scheduler's own word and post
  nothing to a cover they remove (the first three count or name those covers in their confirm).

### 28.5 Not in this ship

- **The calendar file and the subscribed calendars, the morning reminder and the weekly office digest** read a covered day as
  the primary's whole day and do not name the cover. They are the second ship, after the database apply: the client's calendar
  export (`buildICSEvents`) and the `calendar-sync` function change together (one reading, the same words), then `daily-reminder`
  and the digest of `office-notifications`; the export went out alone with a push to main, and the three functions go out together
  in one run of Faraz's deploy script. The second ship was built on 12/4 - section 28.7 has what it does and
  where it stands: the calendar file reads the cover since its push (12/4 evening, 2026.12.04c), the subscribed calendars, the
  reminder and the digest since Faraz's deploy (2026-12-05 15:21 UTC) - the sentence above is the state before them.
- **The daily East refresh** needs no change: it reads the Davenport project's tables and writes this project's East cache,
  never `schedule_days`. It READS `schedule_days` in one place: when a refresh meets a new or changed East vacation range it
  counts the published days the person holds inside it - primary and backup - for the warning in its audit row (and the day
  before the range when he holds a trailing-edge role there - the primary by default). A day he only
  COVERS is not in that count (the app's own warning lists it - `eastVacationConflicts`, 28.3). Left as it is in both ships
  (28.7 says what a change would be).
- **The Davenport app** keeps its own copy of the Silvis schedule (day, primary code, backup code). A split day reads there as
  the primary's whole day, a Silvis day the East-code surgeon only covers is not in that copy, and its "My call" card counts
  accordingly - a change in the Davenport app if wanted; none was made.
- **Self-service** (the primary proposing his own cover, the cover accepting it) is not built: the scheduler sets a cover.

### 28.6 Tests, the apply and the ship

- `test/rules.test.js` "Prompt 43" (the dayCover ask on a locked derived week, no trailing edge, `holds-day-cover`, half each in
  the cap / the runs / `talliesFor` / the over-soft-limit walk, a standing cover inside the notice and a derived vacation over a
  covered day, Generate keeping the primary of a covered day) and `test/generator-regression.js` (its day-cover fixtures; every
  seed x range run restates `holds-day-cover`).
- `test/schema.test.js` "revision ad" (the migration statement by statement, its mirror in `sql/schema.sql`, the two re-created
  functions against the bodies they were written from, the probe's 43 cases, the read-only pre-check, the docs) - CI's run on
  the feature branch stands in for the local one.
- The model, the page and the scripts: `test/day-edit.test.js`, `test/publish.test.js`, `test/totals.test.js`,
  `test/pay.test.js`, `test/call-totals.test.js`, `test/week-rows.test.js`, `test/exports.test.js`, `test/holiday-plan.test.js`,
  `test/importer.test.js`, `test/open-shifts.test.js` and `test/data-layer.test.js` each carry their "Prompt 43" checks; the
  smoke (`test/ui/smoke.mjs` "P43") drives the day editor against rows without and with the three columns. The smoke serves no
  LIVE cover to any page: it takes the three columns off every `schedule_days` row it serves (its other checks restate a day from
  its primary and backup) and "P43" serves its own picture on its own pages - so the run reads the same before and after the
  apply, and once covers are set; its last lines say whether the live rows carry the columns and which covered days it served
  without their cover.
- The order (`docs/SCHEMA-REVIEW.md`'s eight steps; Faraz runs steps 1-6 with `apply-day-cover.sh`, `--dry-run` first): the
  pre-check (the gate row, and the two function bodies the migration replaces), the probe BEFORE (`PROBE_SETUP`), the migration
  after typing APPLY, the gate after, the probe AFTER (43 / 43, leftovers 0 0 0), the anon read-back of the three columns; then
  the record step (one commit) and the client push, on his go - in either order with the apply (28.2). *As run (2026-12-04): the
  client push first (main `4dc864d`, 14:28 UTC - live as 2026.12.04a); then, by Claude Code on Faraz's instruction in chat ("you can
  do the apply"), the script's `--dry-run` (14:31 UTC, steps 1-2, nothing applied) and its steps 3-6 by hand - the script was not run
  past its dry run, so its `APPLY` question was not used and his instruction stood in for it; applied 14:34:24 UTC, each step as
  listed; then the record step.*

### 28.7 The second ship: the calendars, the reminder and the digest (12/4)

*Status: built 2026-12-04 on branch `p43-ship2` (Faraz's go to start it that day), and built again that evening on top of Prompt 44
(section 29 - the swap) on branch `p43-ship2-swap` (his go). The calendar file is out: on `main` since 2026-12-05 04:51:29Z
(`74f92d7`, his go; the build `9e0751d`, live as 2026.12.04c), and the three functions since 2026-12-05 15:21 UTC (Faraz's
`deploy-day-cover-functions-r2.sh`: `calendar-sync` v9, `office-notifications` v9, `daily-reminder` v13) - `edge-functions/README.md` section 3,
"2026-12-04 - the day cover in the calendars, the reminder and the digest", has the plan, the order, the proof, the rollback and what was observed.*

Ship 1 put the cover in the app. Three server functions read `schedule_days` with the columns they name, and the app's own
calendar file was left alone so that it kept matching the subscribed feed; all four read a covered day as the primary's whole
day. The second ship makes them read the cover.

- **One reading of a row, shared.** `calendar-sync`, `daily-reminder` and `office-notifications` each carry the same plain-JS
  block, `@dayCover` (`dcOfRow`, `dcHours`, `dcKeeps`): a row's cover as `helpers.dayCoverOf(dayRowToAssignment(row))` reads it,
  the hours as `dayCoverHoursLabel` ("7a-5p") and what the primary keeps as `dayCoverPrimaryHours` ("5p-7a").
  `test/edge-functions.test.js` checks the three copies are identical and runs the block against those helpers. Each function's
  schedule read names the three cover columns; a database without them answers 400 and the function 502 - never a run that
  leaves the covers out without saying so.
- **The calendars** (`helpers.buildICSEvents` and `calendar-sync`'s `@icsCore`, changed together - `test/exports.test.js`
  compares the two files event for event). The cover has events of his own: the days he covers with the same hours are one
  all-day run, "Silvis Day cover 7a-5p" (UID `silvis-<start>-cover@silvis-call`), whose first line is the day part. The group
  calendar's run is the same primary, backup AND cover, and its title names him: "P Fierce - D Acton 7a-5p - B Philip" (middle
  dots). Every description of a run with a covered day carries "Day cover: Acton 7a-5p (Fierce keeps 5p-7a)" between its
  Primary and Backup lines - the primary's own run (still titled "Silvis Primary") and the backup's too. `?timed=1` gives the
  cover a timed event for his hours and leaves the primary's at 07:00 to 07:00.
- **The reminder** (`daily-reminder`, the hourly mode). The evening before a covered day three people are reminded: the primary
  and the backup first, in today's order (their e-mails go out before the cover's, whose is then the first of the three at risk
  if the e-mail service refuses a burst - rules doc section 8 item 35 (e)), then the cover. The cover is treated like
  a holder - his own reminder hour, his own two switches (e-mail, phone), his followers with him; there is no separate switch. A
  follower of two of the day's three gets one reminder for each, as a follower of the primary and the backup does today. Each reminder says who has which hours ("Tomorrow you are the Silvis DAY
  COVER, 7a-5p; the primary is Fierce (5p-7a) and the backup is Philip."). The words are the `@reminderWords` block; the two
  blocks shared with `send-notification` (`@followers`, the phone push) are not touched, so `send-notification` is not redeployed.
- **The digest** (`office-notifications`). A cover set, changed or removed since the last notice is a line of its own between
  the day's Primary and Backup lines: "Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)". A cover set again, the
  same, beside a new primary (the database clears a cover with its primary) has its line too, so the office reads who keeps the
  night. The baseline keeps a covered day's cover beside its primary and backup and stays version 2, so the baseline on file
  stays usable; the first digest after the deploy lists the covers that stand then - even one a publish notice sent before the
  deploy announced. The publish notice needs nothing: the app already sends a cover change in a form the function prints (28.4).
- **A swap day** (section 29 - the cover is also the day's backup, and the two trade places for the day part; built 12/4 evening on top
  of Prompt 44). The shared block reads a swap as the app does (`dcIsSwap` is `dayCoverIsSwap`). The calendars keep every event's title
  and times - the cover keeps both of his, the day cover's and the backup's - and every Backup line says who backs up the day part:
  "Backup: Philip (Fierce backs up 7a-5p)", the week rows' words; the group title names the backup of record. The reminder reminds
  two people: the primary, then the cover ONCE, as the cover - "Tomorrow you are the Silvis DAY COVER, 7a-5p, and the BACKUP
  5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p." (the primary's: "..., 5p-7a, and back up the day cover 7a-5p;
  the day cover is Philip (7a-5p) and backs you up 5p-7a."). The digest's Day cover line names the swap - "Philip 7a-5p (Fierce
  keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)", `dayCoverSwapText`'s words - and a swap that begins or ends with a change
  of backup prints that line too; once they are deployed, a swap a publish notice already announced is not reported again (the notice
  prints the cover and the backup without the swap's words - rules doc item 34 (j) - and the baseline it writes holds the
  swap; a notice sent before the deploy writes v8's baseline, so the first digest lists the swap once more). The readings: rules
  doc section 8 item 35 (k)-(m). Revision ae is applied (2026-12-05 01:15:58Z) and the week's two swaps (Mon 12/7, Tue 12/8) stand:
  the calendars, the reminder and the digest read them as swaps - the app's calendar file since 2026.12.04c, the three functions since
  their deploy (2026-12-05). A covered day that is no swap is untouched by it: "P43 swap (6)" holds a covered week that is no
  swap, on 16 schedules, to hashes of what the version reviewed on 12/4 (`c44df28`) gives, byte for byte.
- **A schedule without a cover is untouched** in all four: the same events and UIDs, the same reminders and tags, the same
  digest lines and baseline shape. Once covers stand, a day without one is still reminded and reported as before; in the
  calendars a run without a covered day is written as before, and a run that holds one is drawn anew (its group bar splits at the
  covered day, its descriptions gain the Day cover line). The older tests pass on their fixtures as they stand, and the new ones
  compare rows that carry the three columns as nulls with rows that do not carry them. One more ("P43 ship 2 (6)") holds the
  prepared versions, on 28 schedules without a cover, to hashes of what the deployed versions (main `bfbba01`'s files) give on
  the same schedules: the same answers, e-mails, phone notices, log lines, baselines and calendars, byte for byte.
- **Not changed, and why.** `send-notification` reads no schedule row. `east-feed-refresh` counts held days for one warning
  (28.5); counting a covered day there would be one more column in its read and one more comparison - a deploy of its own if
  wanted. The Davenport app's copy of the Silvis schedule holds the primary and the backup only (28.5): the day the East-code
  surgeon covers at Silvis is not in it, so Davenport's own generator and its "My call" card do not see him busy that day - its
  rule against a Davenport call over his Silvis primary day (`silvisBusy`, hard) does not stop one over his cover hours, since a
  day he only covers is neither a primary nor a backup day there. A change in the Davenport app, not here.
- **Rolling back.** The three functions go back to their backups (the README's section 7). And the other way round: once they are
  live, the database part is rolled back only after them - they name its columns.

## 29. The day cover swap and the cover's pay (Faraz 12/4; Prompt 44)

*Faraz 2026-12-04 (Prompt 44): for the week of 12/7 Philip covers the day time (7a-5p) of three of Fierce's primary days and gets
the stipend; Fierce covers the nights. On two of those days Philip is also the day's backup - asked who backs up the day part
there, Faraz: "Fierce". On pay: the stipend goes "Always" to the day cover, and "Fierce if called in. Philip just gets stipend".
Built 12/4 on a branch from main `bfbba01`; its database part (revision ae, `sql/migrations/2026-12-04-day-cover-swap.sql`,
report-first) was applied 2026-12-05 01:15:58Z and the build went live after it (main `59d2291`, 2026.12.04b) - section 4.3
and `docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap (revision ae)". Rules doc:
section 1 "Day cover" and "Call pay" (their 12/4 amendments) and section 8 item 34 (the readings taken).*

### 29.1 The data and the database

- **No new key or column.** A swap is a covered day whose `backup` is its `dayCover`. `helpers.dayCoverOf(a)` stays the ONE
  reading of a cover - it no longer reads a cover that is the day's backup as no cover (only one that is its primary);
  `dayCoverIsSwap(a)` says whether a day is a swap, and `dayCoverProblem` no longer refuses the backup.
- **The database (4.3):** the backup check dropped, the guard without `DAY_COVER_BACKUP`, the pay guard back to the 9/27 body.
  The cover still goes with its primary - the guard's clear is unchanged - so a write that moves a swap day's primary clears the
  cover and leaves the backup of record where it is.

### 29.2 The rules

- **`opts.daySwap`** (`eligibility(ctx, day, "backup", id, { daySwap: true })`): the day editor's backup select asks the
  draft's cover with it - picking him makes the swap, so `holds-day-cover` is not read. Nothing else passes it.
- **A swap on file reads no reason** (`standingSwap`: `ctx.heldSchedule` holds this backup as the day's cover beside the same
  primary; `rdHeldSnapshot` carries `dayCover`, and Generate's run-held reading `genRunHeld` carries it beside a kept primary - the
  review, 12/4), so a day judged again - the editor reopened, Generate, the publish preflight - does not flag the swap the scheduler
  made. Generate keeps a swap whose backup it keeps (fill-open-only, or a locked backup); in its replace mode it clears an
  unlocked backup like any other and never puts the cover back on it - the swap ends, the cover stays.
- **`holds-day-cover` stands for every other path:** Generate, a trade, a give, a claim, the holiday plan and
  `scripts/publish-preview.js` never make a swap. Accept after Generate keeps the backup on file when a preview would make the
  cover the backup (`dayCoverCarry`), and the holiday plan's accept keeps a cover only where it makes no new swap
  (`holidayPlanAcceptRows`).
- **The cover asked as the cover** (`opts.dayCover`) is `holds-other-role` for the day's primary only: the backup reads no
  reason (the swap).
- **A derived backup lock** stays moot on a day its surgeon covers (`rdDerivedOverridden` (d)) - unless he is that day's backup
  too: on a swap day his slot stands.
- **The engine counts in whole backup days:** `talliesFor`, the backup target and Generate's shares take the backup of record
  whole on a swap day; only Totals splits it (29.3).

### 29.3 The client

- **The day editor:** the Day cover list keeps the day's backup. Picking him - or the cover as the backup - makes the swap and
  the info line says so ("Philip is the day cover and the backup - the two trade places 7a-5p: Fierce backs him up then,
  Philip backs up the rest of the shift."); a backup pick that ends it says that too ("The swap ended - ..."). Only a change of
  primary clears the cover in the draft now. Under the hours: "Fierce keeps 5p-7a. The day counts half each in Totals; the
  stipend is the day cover's, the call-in pay Fierce's." and, on a swap day, "Philip is also the backup - the two trade places
  for the day part: Fierce backs up 7a-5p, Philip the rest."
- **On call now and the Share today text:** inside the cover's hours on a swap day the B pill is the primary's
  (`onCallBackupNow`), and the text reads "B Fierce (until 5p, then Philip)" - before the hours "B Philip (Fierce backs up
  7a-5p)" (`onCallBackupText`).
- **Mine** reads "Philip covers 7a-5p, Fierce backs up then" on the primary's row; the week rows and the exports carry `swap` on
  the backup's entry and " (Fierce backs up 7a-5p)" beside it; the calendar cell adds "Fierce backs up 7a-5p, Philip the rest"
  to its hover text and `data-swap` to its D line.
- **Totals:** `ttTotalsFor` adds `dayBackupShare` - half of a swap day's backup day to each of the two (backup, total, weekend
  days; `backupHalfDays` and `ttBackupHalfDaysTitle` say how a figure came about); the weighted load follows.
- **Pay** (`payForDay`), on every day with a cover, swap or not: the cover's `share` is 1 - the whole stipend, no call-in rate,
  no hours (a call-in of his on file is listed and paid nothing) - and the primary's is 0: no stipend, the call-in rate and the
  hours whole under the usual rules; `split.swap` marks a swap day. `paySplitWords` reads "stipend only - day cover for Fierce
  7a-5p" / "no stipend - Philip covers 7a-5p". `paySummary`'s `primaryDays` adds the stipend shares - the stipend days, Totals >
  Pay's "Primary days" and its CSV - and `splitDays` counts the covered days. My pay offers no day he covers for a call-in
  (`loggable`; `payLogValidate`: "A day cover is paid the stipend only - ..."); `orphanLogs` lists a call-in on a day the person
  is not the primary of, a cover's included; `payErrorText` words `PY002` for the rule.
- **The command-line tools:** `scripts/day-edit.js` asks the cover as the backup with `daySwap` and prints "SWAP: ..." (and
  "swap ended: ..." when an edit moves a swap day's backup); it removes a cover only with its primary.
  `scripts/publish-preview.js` still refuses to write a cover as the backup - "the tool never makes a swap".

### 29.4 Not in this ship

- **The calendar file and the subscribed calendars, the morning reminder and the weekly office digest** (28.5) read a swap day as
  the primary's whole day and the backup's whole day - until the second ship (28.7) is out: it reads the swap. The calendar file
  does since 12/4 evening (2026.12.04c), the other three since Faraz's deploy (2026-12-05).
- **The "My call - Silvis + Davenport" card** moves half of a covered primary day to the cover, as before, and does not split a
  swap day's backup day (rules doc section 8 item 34 i).
- **A build before this one** (2026.12.04a and older) reads a swap day as a day without a cover - its `dayCoverOf` refuses a cover
  that is the backup - so its calendar, Totals and pay show the primary's whole day there. Its day editor refuses to save such a
  day; its other writes of the day (an accepted Generate that replaces held slots, the holiday plan's accept, an Undo or a restore)
  send the three cover columns as nulls: the cover is removed. Trades, gives and claims go through `apply_trade` /
  `claim_open_slot` and name no cover column. Hence the order: the apply, then the push, then `min_version` raised to this build and
  every open page refreshed, then the swaps (rules doc section 8 item 34 j).
- **The notices** - the changed-schedule notice and its e-mail, the office's publish notice - print the D and B lines as they are
  ("D none -> Philip 7a-5p") and do not say that the primary backs up the day part.

### 29.5 Tests, the apply and the ship

- `test/rules.test.js`, `test/pay.test.js`, `test/totals.test.js`, `test/week-rows.test.js`, `test/exports.test.js`,
  `test/holiday-plan.test.js`, `test/day-edit.test.js`, `test/publish.test.js`, `test/call-totals.test.js` and
  `test/data-layer.test.js` carry their Prompt 44 checks; `test/schema.test.js` "revision ae" checks the migration statement by
  statement, the guard against the 12/3 body it was cut from, the pay guard's sha256 against the 9/27 body, the mirror in
  `sql/schema.sql`, the pre-check and the probe's cases. The smoke's "P43 day cover" step expects the backup in the Day cover list
  now and the 12/4 pay words under the hours, and its step D ("P44 day cover swap") makes a swap in the day editor on the step's own
  rows - the info line, the swap line, one PATCH with the backup and the cover alike, the cell's hover text - and ends it with a new
  backup, the cover kept (`test/ui/smoke.mjs`).
- The order (the migration's header): the pre-check (the BEFORE gate), the migration, the pre-check again (the AFTER gate), the
  probe (13 / 13), then the record step; then the client push, `min_version` raised to the build CI deploys and every open page
  refreshed (29.4) - each on Faraz's go. Then the scheduler enters the week's swaps in the day editor. *As run (the evening of
  12/4; UTC 2026-12-05), by Claude Code on Faraz's go in chat ("Go ahead"): the pre-check, the migration (applied 01:15:58Z), the
  pre-check again and the probe (13 / 13) through the Supabase connector; then the client push (main `59d2291`, 01:33 UTC - live as
  2026.12.04b); then the two swaps (Mon 12/7, Tue 12/8), entered by Claude Code in the day editor at 01:37 and 01:38 UTC - before
  `min_version` was raised, out of this order: Claude Code's raise was refused by its own session's permission check, so it is still
  Faraz's step; then the record step.*
  *Then, 2026-12-05 19:25 UTC: `min_version` raised to 2026.12.04b (from 2026.09.25c), in a separate session from a prompt Claude
  Code wrote at Faraz's ask, which he sent there (`docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap (revision ae)", its
  observed paragraph on the minimum version); reloading his other devices is his own step.*
