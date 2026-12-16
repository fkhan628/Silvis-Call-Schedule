# Silvis Surgical Care — Call Schedule Rules & Availability

*Compiled 2026-09-21 from the group's email threads (Aug 27 – Sep 20, 2026), the ER-panel author's ER Call Panels
Word document (9/14–12/13/26 version dated 9/16), Fierce's rules relayed by Faraz, and Faraz Khan's in-session
answers (9/21 and **9/22 — see the "9/22 amendments" marked ⟶ throughout and §8**). This is "the bones" the generator
must honor. The machine-readable twin is the repo's `docs/silvis-seed.json` (canonical since the overnight build) — when
the two disagree, fix both.*

---

## 1. The call model

| Item | Rule | Source |
|---|---|---|
| Unit of call | **One calendar day = one 24-hour shift, 07:00 → 07:00 next day** (confirmed) | Khan 9/21 |
| Roles per day | **Primary** (must be physically in Silvis — applies to everyone, Fierce included) + **Backup** (standby). ⟶ **9/22: backup is open to everyone, on-site or off-site, every day** — outreach days, OR days and Clinton/Aledo days restrict **primary only** — **unless a surgeon explicitly opts out of backup** (none has so far). | Burchett 9/18, Khan 9/12, 9/21, **9/22** |
| Weekdays (Mon–Thu) | Primary + backup, one surgeon each, 24 h at a time | Khan 9/21 |
| Own dates beat own patterns | ⟶ **9/22 evening: a surgeon's weekday-pattern rules (OR days, outreach and clinic days, Acton's Tuesdays) are defaults; a specific date the surgeon enters as available lifts the pattern for that date and role.** Obligations never lift: vacations, East call days from the feed, Fierce's derived weeks, Sarkar's windows. *Engine (Prompt 12 W): a dated `available` / `backup_only` row for the role lifts `hardNeverWeekdays` too (`rules.js` `rowAvail`, the flag the whole weekday-pattern family reads); `availableWindows` never lift (`outside-window` no longer reads a row); a manual lock is not a row. Seed: `groupRules.availabilityPrecedence` + `availabilityPrecedenceNote`.* | Khan 9/22 |
| Weekend (Fri–Sun) | Handled as a **weekend unit** whose shape depends on the surgeon (see §3, §4) | Khan 9/21, Burchett 9/10 |
| Handoff | Service hands off every morning; whoever operated/consulted on a patient hands them to the next day's primary. The weekend surgeon covers everyone Fri–Sun. Only the primary must be in Silvis; everyone else can be off-site. | Khan 9/9, Burchett 9/10 |
| Group call (9/29) | ⟶ **9/29 (Faraz; current practice, written down because some providers were not sure - the office asked for it on the calendar).** On **weekdays until 5 PM** each provider takes **their own patients' calls**. On **weeknights from 5 PM and on weekends**, the **Trauma primary on call** also takes the clinic's patient calls - **"group call"**, the word the providers know from the old schedule. **Every day of a holiday unit counts like a weekend** (Faraz 9/29 - the reading call pay already uses), so on those days the Trauma primary has group call all day. Central time: the own-patients window runs Mon–Fri from the 07:00 handoff to 5 PM; before 07:00 the previous day's primary holds group call (the 07:00 → 07:00 shift), so a split weekend changes hands at 07:00. **Data, not code:** `groupRules.groupCall` `{ enabled: true, ownPatientsUntil: "17:00", holidayUnitDaysAllDay: true }` - the same values are the code defaults (`helpers.js` `GROUP_CALL_DEFAULTS`), so the live blob needs no edit; change them in Setup → Rules → Advanced → Edit group rules as JSON (`enabled` false hides it everywhere; `holidayUnitDaysAllDay` false makes a weekday holiday follow the weekday rule). The block names no one and gives no reason (the blob is anon-readable). **Shown:** the Calendar's On call now banner for every role and on `?public=1` ("Group call: own patients until 5 PM · from 5 PM: <name>" / "Group call now: <name> (Trauma primary)", then the rule sentence), and the rule sentence (text only) under the title of the printable month and the share page. **Not** in Share today, the ER Call Panels, the .ics files or the calendar feed. | Faraz 9/29 (Prompt 22) |
| APP call days (10/1) | ⟶ **10/1 (Faraz: "I want the APPs to be able to add themselves to call days - it would be a feature available to APPs or Me ... This would also show up on the calendar").** An **APP account** is a viewer account (no roster link) the admin marks APP in Setup → Users (`user_profiles.is_app` - a flag, not a role, so an APP keeps everything a viewer has). The APP adds and removes its own days in **My schedule → My APP days** (tap a day, one Save); the scheduler sets, changes or clears the APP of any day in the **day editor**. The four decisions: **(1) any day** - no rules, eligibility or fairness apply; a past day (Central) is refused for the APP, the scheduler may fix one; **(2) one APP per day** - the database enforces it (`app_call_days.day` is the primary key; a second APP is refused "<M/D> already has <APP name>"); **(3) everyone signed in sees it** - the grid's third line "A <name>", the day summary, the day editor, the legend - but **not** the `?public=1` page, its share links, the exports, the calendar feeds, the office digest or any anon-readable table; **(4) no e-mails** and no notification rows - one Activity log row per Save ("<APP name>: on call 10/14, 10/21"), written by the database function. The generator, Totals, pay, trades, give-away and the open-shifts board ignore APP days. ⟶ **11/17 (Prompt 35):** an APP day becomes a typed **shift** - shift types with hours and perDay in Setup (Inbox Mon-Fri, not on holidays, one APP a day), the key day + type + APP, **Mine → My APP shifts**, the refusal "<M/D> inbox already has <APP name>", the Activity log "<APP name>: inbox 10/14" and the APPs' own vacations - the next row. Schema: `sql/migrations/2026-10-02-app-call-days.sql` (report-first, **applied 2026-10-02**; `docs/SCHEMA-REVIEW.md`); the app part is Prompt 29's client build (pushed on Faraz's go) - the build guide §21. | Faraz 10/1 (Prompt 29) |
| APP shifts and APP vacations (11/17) | ⟶ **11/17 (Faraz: "APPs enter their own vacations and put themselves on shifts that have hours").** An APP call day is now a **shift**: a **shift type** on a day. **Data, not code:** the shift types are Setup data - `groupRules.appShiftTypes`, a list of `{ id, label, start, end, weekdays, holidays, perDay }` edited in **Setup → APP shifts**; absent, it reads as the one type decided 11/17, **Inbox 07:00-17:00, Monday to Friday, not on the six holidays, one APP a day** (the code default `helpers.js` `APP_SHIFT_TYPES_DEFAULT` and the database's `silvis_app_shift_types()` read the same list the same way). A later type may cross midnight (an end before its start, 17:00-07:00, ends the next morning) or run 24 hours (end = start); it belongs to the day it starts. The APP puts itself on shifts and takes them off in **Mine → My APP shifts** (a month of days for one type at a time, one Save) and enters its own vacations in **Mine → My vacations**; the scheduler sets, changes or clears each shift of a day in the **day editor** (one line per shift type that runs that day; a shift held on a day its type no longer runs keeps a Clear-only line); the scheduler and the office coordinator enter, change or remove a vacation for any APP in **Time off → APP vacations** (the office changes or removes only one that has not started - decision (5)). The decisions (Faraz 11/17): **(1) perDay** - how many APPs one shift holds on a day - is enforced by the database (a fuller shift is refused "<M/D> inbox already has <APP name>"); **(2) no overlapping shifts** for one APP (shifts that only touch - 07:00-17:00 then 17:00-07:00 - do not overlap); **(3) no shift on the APP's own vacation day** (any minute of it); **(4) APP vacations are self-entered, no approval**; **(5) the scheduler and the office coordinator** add, change and remove an APP's vacation (the office, like the APP itself, changes or removes only one that has not started - a started one stays on record, the scheduler corrects it; entering one whose days have passed is allowed, §8 item 30 (e)); **(6) a vacation over the APP's own shift is refused** "remove the shift first"; **(7) the surgeons' vacation guard does not count APPs** (`minSurgeonsAround` counts active roster surgeons only); **(8) everyone signed in sees** APP shifts and APP vacations - the calendar's A line with its hours ("A <name> 7a-5p"), the vacation bar's "A <name>", the day summary, Time off - but **not** the `?public=1` page, share, print or any anon-readable table (APP vacations live in their own authenticated-only table, never in `time_off`); **(9) no e-mails** and no notification rows - one Activity log row per Save ("<APP name>: inbox 11/18, 11/19", "<APP name>: vacation 12/1-12/5"), written by the database. A past day (Central) is refused for the APP, allowed for the scheduler. A type's weekdays, holidays and perDay are checked when a shift is added, so changing them moves no booked shift; a new name shows on every shift of the type; its hours place every shift of it (a booked shift keeps no hours of its own), so they are fixed once the type has a shift on file - new hours are a new type, and a type with no shift from today on can be retired (offered no more; its past shifts keep their label and hours). The generator, rules, eligibility, offers, trades, give-away, open shifts, Totals, pay, the calendar feeds, the exports, the office digest and every e-mail ignore APP shifts and APP vacations. Schema: `sql/migrations/2026-11-17-app-shifts.sql` (revision ac, report-first, **applied 2026-11-18 03:04 UTC** - Faraz's `apply-app-shifts.sh`; `docs/SCHEMA-REVIEW.md`); the app part is Prompt 35's client build (pushed on Faraz's go) - the build guide §27. Readings taken: §8 item 30. | Faraz 11/17 (Prompt 35) |
| Fill order | **Fill every primary day first (top priority), then backup.** | Burchett 9/17, 9/18 |
| Fairness | ⟶ **9/22: everyone as equal as possible.** Primary counts are balanced across the pool and backup counts are balanced across the pool, each within the person's availability; nobody is a "neutral" filler. See §6. ⟶ **11/22 (Faraz, Prompt 37): a surgeon may carry an explicit monthly BACKUP target** (Khan; the number is Setup data - §3 Khan). It counts for the days he is not away, moves no primary share - his or anyone's - and the others share the backup slots it leaves (§6; readings §8 item 32). | Khan 9/22, Faraz **11/22** |
| Caps | ⟶ **9/22: monthly caps count primary days only** — backup days do not count toward Burchett's 8 (or anyone's total cap). An explicitly stated backup cap (Philip: ≤ 7 backup days and ≤ 1 backup weekend per month) still applies. Seed keys (Prompt 12 K): `surgeonRules.<id>.monthlyCap = { primary, preferred, countsEastDays }` — `primary` = hard cap on primary days per calendar month, `preferred` = soft limit on the same count, `countsEastDays: true` adds the days of an East *primary* week (Fierce); ~~`null` = no cap, absent = `groupRules.defaultMonthlyCap.primary` (8)~~ (superseded 10/11, below). The pre-9/22 key `total` is read as an alias of `primary` with a warning. Philip's `backupCap = { perMonthDays: 7, weekendsPerMonth: 1 }` is the separate backup rule. ⟶ **10/9 and 10/11 (Faraz; Prompt 32): 7 is the group's SOFT monthly primary limit, not a hard rule.** `groupRules.defaultMonthlyCap = { preferred: 7 }` — no hard group cap (an optional `primary` there would add one). **An absent key and `null` both mean the group default** (the soft 7); **`"none"` means no limit at all** (Setup → Rules → Monthly cap → "no limit"); a number N, or an object with its own `primary`, is a hard cap of the surgeon's own with **no** soft limit unless the object sets its own `preferred` (an own hard cap does not take the group's soft 7); an object with neither number takes both group values; any other value (another string, a boolean, an array) is read as the group default with a warning (before 10/11 it was silently uncapped). Who carries what: **Burchett a hard 7** (`{ primary: 7 }`, no soft limit — was 8 hard / 7 preferred), **Fierce a hard 14** with his East primary-week days (unchanged), **Khan and Acton** (`null` — was no cap) and **Philip and Sarkar** (no key — was a hard 8) **the group's soft 7**. Beyond the soft limit a primary is allowed: `eligibility()` adds the soft `over-preferred-cap:7` (medium) and Generate gives such a day to the eligible surgeon with the **lowest weighted load** that month (§6). A primary day is **"over 7"** when it is the 8th or later primary of its holder's calendar month in date order (the (L+1)th, L = his soft limit) — derived from the schedule, never stored; flagged on the day (calendar cell, day summary, day editor — signed-in roles, never `?public=1`), per month in Totals, listed first in the Generate preview and the Publish dialog, and named in the Accept audit row (day and roster id only). A breach of a hard cap keeps its own wording (`monthly-cap:N`). Months already over 7 before 10/11 (Acton's October and November 2026) stay as published; Totals flags them. A day no rule lets anyone take stays open as before (Open shifts board). Trades are unchanged. | Khan 9/22, Faraz **10/9, 10/11** |
| Trades judged after both legs (12/5) | ⟶ **12/5 (review item S1; Faraz's go for the review fixes, 12/5 23:30 CT): a two-way trade is checked on what each surgeon would hold after BOTH legs** — the giver loses the day he gives and gains the day he takes back; the receiver loses the return day and gains the given day. The caps (a hard monthly cap, the soft limit, the backup caps and the backup weekend cap), the consecutive-day limits, the weekend counts and every shape rule count the day a surgeon gives away in the same trade as no longer his. Before 12/5 each leg was checked against the schedule as it stood, as if each kept the day he gives away (Philip could never swap his one backup weekend for another in the same month; Burchett at his 7 could never swap one primary day for another). Unchanged: a surgeon is never primary and backup on the same day (the database's own check), a give (nothing back) and the scheduler's one-way trade are checked as before, and Generate, the publish check and the day editor never read it. Engine: `rules.js` `eligibility` `opts.release`, passed only by the Trades card, Propose, Accept and the suggestion chips' return-day search. Known gap: a unit trade is applied one row at a time (`apply_trade` per row) while the check reads the whole proposal; an apply that stops part way is finished with the scheduler's Retry apply (the database checks no caps). |
| Outside surgeons | ⟶ **9/22: the roster can carry outside surgeons ("internal locums", e.g. a Davenport surgeon willing to take a shift)** who are **written in by hand** for specific days, never auto-assigned by the generator, and tallied separately. | Khan 9/22 |
| Backup contract | Backup should never be called if the primary stays true to the location. (Stipend transfer on activation is a group/admin matter.) **Backup is never paid in the app.** ~~The app carries no compensation logic or $ display at all.~~ ⟶ **9/27: primary call pay is tracked in the app** (next row). | Burchett 9/18, Khan 9/21, **9/27** |
| Call pay (9/27) | ⟶ **9/27 (Faraz; reverses the 9/21 "no compensation" rule): the app tracks PRIMARY call pay.** Per primary 24-h call day (07:00 → 07:00): a **stipend** per shift; a **call-in rate** when the primary is called in that day — the weekday rate on a weekday, the weekend / holiday rate (paid in addition to the stipend) on a weekend or holiday day; an **activation rate** for the hours worked (on a weekday the after-hours hours the surgeon enters, on a weekend / holiday all hours) — or, by a setting, per call-in. wRVU conversion is not tracked yet. A day is paid to whoever is its primary in the **current** schedule (a trade moves the pay with the day; a call-in logged on a day that later moved is listed as not counted). Days up to today are *earned*, later days *projected* (stipend only). **The figures are data, never in this document, the seed, the repo or any public table:** the scheduler enters them in Setup → Pay rates (`call_pay_settings`, authenticated only); surgeons log call-ins in My schedule → My pay (`call_pay_logs`, own rows only; a future day, a backup day and more than 24 h a day are refused; the optional note carries **no patient and no contact details** — hours only, e.g. "OR till 2am"). Who sees pay: each surgeon his own, the scheduler everyone's (Totals → Pay, with a CSV), and — **9/27 decision (item 5a)** — the office coordinator read-only (Totals → Pay and its CSV, for preparing the stipends; no My pay, no call-in entry, no rates screen); viewers, followers and the public page see none. **Paid by the call stipend (9/27, item 5b):** a per-surgeon switch in Setup → Pay rates, on for everyone by default; the scheduler switches off a surgeon who is not paid by the call stipend — he then gets no My pay, is left out of Totals → Pay and its CSV, and cannot read the rates (the database enforces it). Which surgeons are switched off is data the scheduler sets, never in this document. No amount in notifications, e-mails, calendar feeds or exports others see. Defaults taken for the open questions (§8 item 22): Friday is a weekday for pay, every day of a holiday unit is a holiday, the call-in rates need a logged call-in, activation is per hour. Schema: `sql/migrations/2026-09-27-call-pay.sql` (applied 2026-09-28 01:15:26Z, recorded in `docs/SCHEMA-REVIEW.md`; a missing table - the guard - still makes the cards say "Pay tracking is available after the next database update"). ⟶ **12/3 (Faraz; Prompt 43):** ~~a day with a day cover is paid half to its primary and half to its cover~~ (the Day cover row; §8 item 33 e). ⟶ **12/4 (Faraz; Prompt 44 - it replaces the 12/3 half each: "Philip just gets stipend", "Fierce if called in"):** a day with a day cover pays its **cover the whole stipend** and nothing else - he logs no call-in that day (the app does not offer the day; the database's `PY002` refuses it - revision ae, applied 2026-12-05 01:15 UTC) - and its **primary no stipend**, and the call-in rate and his hours **whole** when he is called in, under the rules above; a cover who is not paid by the call stipend leaves that day's stipend unpaid (the Day cover row; §8 item 34). | Khan **9/27**, Faraz **12/3**, **12/4** |
| Practice hygiene | No operating at another facility while on Silvis primary. 30-minute response time. | Khan 8/29, Burchett 8/27 |
| Consecutive days | Default max **2 consecutive 24-h PRIMARY periods** (hard, real days); per-surgeon overrides below (weekend blocks are 3; Fierce weeks are 7). ⟶ **9/22 (Prompt 12 A): a holiday unit counts as one day only for a surgeon who opted in (Khan); any-role runs (primary or backup) have a SOFT per-surgeon limit (Burchett 3, Sarkar 2, Khan 4, Acton 4, Philip 4, Fierce 7) with a penalty that grows per day beyond it.** ⟶ **10/29 (Faraz): Sarkar's any-role limit removed - none for her (§3 Sarkar, §8 item 28); her hard 2 consecutive primary days stand.** ⟶ **10/18: a per-surgeon SOFT rest between call stretches (`restBetweenStretches` - Acton 2 days off; §3 Acton, §8).** ⟶ **11/11 (Faraz): a holiday unit that one of Fierce's derived weeks touches is his on all its days - his week of 5/24/2027 plus Memorial Day Monday is 8 locked primary days (a derived lock is not measured against the limit; a ninth day is still refused) - §3 Fierce, §8 item 29.** ⟶ **11/22 (Faraz, Prompt 37): with the East-day switch on (`eastFeed.backupFreeOnEastDays` - Khan's, off until it is set in Setup - on since 11/30, Prompt 41; §3 Khan) a BACKUP on a surgeon's own East call day is not charged the any-role penalty and is left out of the any-role run of his other days (their rest and back-to-back counts too).** | Burchett 8/27, Khan 8/29, review 9/22, Khan 11/11, Faraz 11/22 |
| Week-long stints | No more week-long call stints for the general pool (Atwell/Fierce legacy pattern). Fierce's derived weeks are the explicit exception (§3). | Burchett 8/27, Khan 9/21 |
| Period | **The generation window is the offer period** (Process row below; `groupRules.offerPeriods`). ⟶ **9/30 (Faraz): periods are six months - "go from January to June. We will do 6 months."** `lengthMonths` 6 (a new period's preset; was 3), the in-app notice from **14 days** before the freeze (`noticeDaysBeforeClose` 14, was 42) and the reminder e-mails **14 and 3 days** before it (`remindDaysBeforeClose` [14, 3], was [42, 14, 3] - Faraz: "October 12 is too soon"; Cowork set the three live in Setup on 9/30 at 20:32 CDT). Nov 2026 – Jan 2027 was generated and published 9/23 (`docs/PUBLISH-2026-09-23.md`); the next one is **Jan 2027 – Jun 2027** (1/4 – 6/30; freeze **Mon 11/23**, publish by **12/7**; reminders 11/9 and 11/20) - the Jan 2027 row Faraz created by SQL 9/24 (1/4 – 1/31) widened, with the **Feb 2027 – Apr 2027** row (2/1 – Sun 5/2, freeze 12/21) folded into it and deleted (decided 9/30; **applied 2026-10-01 04:33:12Z** by Faraz in the SQL editor - `docs/SCHEMA-REVIEW.md` 2026-09-30, with the `period.update` / `period.delete` audit rows; the Feb – Apr row carried no rules-only choice or mode to merge; offers are keyed by person and day). Fierce's "go by my rules" choice for January now covers January – June. Each period is generated from Setup → Periods → "Generate this period". **Sep 14 – Nov 1 stays exactly as the emails describe it** (locked import, §7). Generate's own range field keeps its 3-, 6-, 9- and 12-month presets, and (9/22 late, Prompt 12 AB) **its default range starts at the first open slot on or after today** — locks are never touched, whatever the range. ⟶ *B10 (9/23): the two range rules this row used to state — "this round: generate through the end of 2026 (2026-11-02 → 2027-01-03)" and "after that, presets from the last published day" — were the milestone plan, done on 9/23 and superseded by AB; dropped.* ⟶ **11/22 (Faraz, Prompt 36): the next schedule runs Jan 4 – Apr 4, 2027; the days from April 5 get their own period later.** The same row is cut back to **Jan 2027 – Apr 2027** (1/4 – Sun 4/4, so the run after it starts on a Monday; first set to Wed 3/31 the same day and moved to 4/4 before anything was run): its label and end only - the freeze (**Mon 11/23**), publish-by (**12/7**), the reminders (11/9 and 11/20), the status, the rules-only list and the offer modes stay. **Nothing entered is lost:** offers, No-primary days and vacations belong to a period only by their dates, so everything dated after 4/4 stays on file, outside any period, until the next period covers it - not frozen (its surgeon can change or clear it again), in no heads-up and no roll call, and read as on any day outside a period: an offer there still lifts its surgeon's weekday patterns and his dated lists for its date and role, with no bonus and no place in the offers-first fill (Process row). Fierce's "go by my rules" choice covers the period; it is stored on the period's row and does not carry to the next one. The next period is created in Setup → Periods → New period (it starts the day after the last one, Mon 4/5; `lengthMonths` stays 6 - the form's 3-month button gives 4/5 – 6/30, freeze 2/22, publish by 3/8); the app cannot change a period's dates after it is created. The live change is one guarded SQL statement with a `period.update` audit row (`docs/SCHEMA-REVIEW.md` 2026-11-22 - prepared 11/22; applied as written 2026-11-30 18:42:20 UTC by Claude Code on Faraz's go, before any seed apply). ⟶ **11/30: Jan 4 – Apr 4 2027 published** (Faraz's expected calendar, Prompt 41 - `docs/PUBLISH-2026-11-30.md`) and the period marked published the same day. Readings taken: §8 item 31. | Khan 9/21, **9/22**, 9/23, 9/24, **11/22** |
| Time off | **Vacations only — there are no "no-call days."** Surgeons **enter their own vacations; nothing is approved** — the app logs them (audit trail) and blocks those days from call. A vacation **cannot be entered over a day the surgeon is already published as primary or backup**: the entry is refused, the conflicting dates are listed, and the surgeon must find a switch (trade) first. A vacation day also blocks the day before it (the 07:00 shift end falls on the vacation day). ⟶ **9/22 (Faraz, Prompt 12 H): under the open-backup rule the day-before block stays PRIMARY-only — a standby backup the day before a vacation is acceptable** (seed `groupRules.dayBeforeRules.trailingEdgeRoles = ["primary"]`; the DB trigger likewise checks `start_date - 1` for primary only). ⟶ **9/30 (Faraz, Prompt 27: "a warning when people are taking vacations and a warning that stops vacations if more than 4 people are on vacation. Need at least 2 surgeons around") — the vacation guard.** Still no approval. **The rule:** a vacation is refused when, on a day it takes the person off, fewer than **2** active surgeons would stay around — with six active surgeons, at most four are off on any day. **The default is data:** `groupRules.vacations.minSurgeonsAround` (a whole number 0-99; absent or junk reads 2 — `helpers.js` `VACATION_GUARD_DEFAULTS`; the seed carries `{ minSurgeonsAround: 2 }`; Setup → Rules → Advanced → Edit group rules as JSON). **Counted** per calendar day over the active roster surgeons (not an inactive or an outside surgeon); a surgeon is **off** on a day inside one of the `time_off` rows of that surgeon, or inside an **East (Davenport) vacation** range not reviewed *home* — an *away* range counts, an **unreviewed** one counts too (as everywhere in the app: unreviewed counts as away), a *home* one does not. A person already off that day (by another vacation row, or by an East range) is not counted twice; an **edit** is checked on its new days only and a shortening never. **While a vacation is typed** (before Save) the Time off form shows who else is off and how many stay around (the others in roster order: "Also off: Burchett 3/18-3/20, Acton 3/15-3/21 - after yours, 3 of 6 are around 3/18-3/20"; the East days carry no East word except for the scheduler, item E3 - everyone else reads one merged list of days per person; an Edit of a vacation shows the same line). **Under the minimum** a surgeon — and the office coordinator entering for a surgeon — is refused before saving with the database's own words ("VACATION_TOO_FEW_AROUND: on 3/18, 3/19 only 1 of 6 surgeons would be around (minimum 2) - pick other dates or ask the scheduler"); **the scheduler gets a confirm instead** ("... enter it anyway?") and may proceed. The month painter counts its whole draft the same way. **Database:** the `time_off` trigger `time_off_vacation_guard` (`sql/migrations/2026-09-30-vacation-guard.sql`, report-first, **applied 2026-10-01**; `docs/SCHEMA-REVIEW.md` "2026-09-30 - vacation guard") refuses the same (`VG001`, the same text), lets the scheduler and a session with no signed-in user through, reads the East ranges from the `east_feed` cache and the *home* reviews, and fires after the on-call trigger (`ON_CALL_CONFLICT` still answers first); it backs the app's own check (a stale build or a direct REST call is refused by the database too). ⟶ **10/14 (Faraz 10/9, Prompt 31 Part A): the East person's away / unreviewed ranges, seen by everyone signed in.** An East range that is *away* or still *unreviewed* now shows to every signed-in role exactly like a vacation: the calendar's vacation bar and "Off: Khan" for everyone but the scheduler (his bar shows the review state instead - "Khan?" while unreviewed, decision 6 as of 10/21; the East diamond and the dot until then); a read-only line that says "set by the scheduler" (no Edit or Remove, the office coordinator included) where a Time off list shows other people's vacations - the office coordinator's, a viewer's / follower's, an APP's (a surgeon's own list shows no one else's vacations, as with a Silvis vacation, so another surgeon sees no such line; the scheduler's lines carry the East marker); the person's own My vacations; the word is "vacation" - never East / Davenport / DSG for anyone but the scheduler; *home* ranges, `?public=1`, the share page, print, the calendar feeds, the digest, the ER export, e-mails and pay are unchanged (§3 Khan). The counting above does not change - those ranges already counted. What changes with **revision x** (`sql/migrations/2026-10-14-east-vacations.sql`, report-first, **applied 2026-10-19** - Faraz's `apply-east-vacations.sh`; `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations"): the trigger reads the East ranges through the database's one derived reading, `silvis_derived_vacations()` - the merged range, a *home* review exempting only a range it matches exactly, the app's own reading (a stale *home* row that merely covers a day no longer exempts it). **The East person's own range is never refused** - Davenport owns it: when it leaves fewer than the minimum around, or covers a published day he holds, the scheduler is warned with the dates (Setup → East feed, the Time off East card, the coverage strip, the day editor) - never a block, a dropped range or a moved lock. ⟶ **12/3 (Faraz; Prompt 43):** a vacation over a day the surgeon covers as a day cover is refused like one over a call day; the day before a vacation blocks the primary only (the Day cover row). ⟶ **12/7 (Faraz; gap 5 of the 2027 project): the guard counts only those who take call that day.** A day counts the active surgeons inside their **call dates** (Setup → Roster's "Call from" / "Call until" - Dr. Fierce's last day is 2026-12-31) and, for a surgeon with **on-site windows** (`surgeonRules.<id>.availableWindows`), only on a **window day** (Faraz 23:14, of Dr. Sarkar: "Only on her window days"). The day's total is that count, and the refusal names it ("on 3/19 only 1 of 4 surgeons would be around"; days with different totals carry their own - "on 3/18 only 1 of 5; on 3/19 only 1 of 4 surgeons would be around"). A day on which the person entering the vacation takes no call is not checked. So in 2027, until Sarkar's 2027 windows are entered, a day counts Khan, Burchett, Acton and Philip: with the minimum of 2, at most two of them are off. **Client:** `helpers.js` `vgOnCall` / `vacationGuard`. **Database:** revision an (`sql/migrations/2026-12-07-vacation-guard-call-dates.sql` - applied 2026-12-08 11:52:54Z; `docs/SCHEMA-REVIEW.md` "2026-12-07 - the vacation guard counts call dates and windows (revision an)"): `silvis_call_eligible`, the guard and `silvis_vacation_short_days` read the same. Rows already on file are not re-checked. | Khan 9/21, **9/22**, **9/30**, Faraz **10/9, 10/14**, **12/7** |
| No-primary days (10/1) | ⟶ **10/1 (Faraz: "I do want them to be able to do that"; Burchett's e-mail of 10/1):** a surgeon marks a day **No primary** in the offer painter — not on primary that day, backup is fine. Stored as one `availability` row per day, kind `backup_only`, role `any` (`rules.js` already reads it: primary blocked, backup available - a dated row, so it lifts the weekday-pattern family for backup that day). Surgeons write them only through `save_offers` -> `save_no_primary` (security definer; the surgeon for himself, the office or the scheduler for anyone; prepared 10/1, report-first, **applied 2026-10-02**); the scheduler (Setup) and the office can still write availability rows directly. Refused on a past day, inside a period whose offers have closed (the scheduler excepted) and on a day he holds as primary (trade first). His single-day rows are his to clear whatever their source; a multi-day range from Setup stays the scheduler's. Not an offer: it does not make him "submitted" for a period. No reason is stored with the row. | Faraz 10/1, Burchett 10/1 |
| Shift accounting | **Each 24-hour day is one shift.** No half-days, ~~no weighted burden,~~ none of the Davenport split accounting. Primary and backup shifts are counted separately; weekend days and holidays are tracked as well. **Totals are a running yearly tally** (month, year-to-date, rolling 12 months). ⟶ **10/9 and 10/11 (Faraz; Prompt 32): the weighted load — a backup day counts half a primary day.** Weighted load = primary days × 1 + backup days × 0.5 (`groupRules.shiftAccounting.weights = { primary: 1, backup: 0.5 }`, read in one place — `rules.js shiftWeightsOf`, which reads a null, absent or unreadable value as these same weights). **Silvis days only:** East days keep counting toward Fierce's cap and never enter the weighted load. The raw primary and backup counts stay as they are; Totals shows a **Weighted** column beside them (and in its CSV), the fairness view compares the weighted load with the weighted share, and Generate balances on it (§6). Call pay is unchanged (primary days only). ⟶ **12/3 (Faraz; Prompt 43): one exception to "no half-days" - a day with a day cover counts half for its primary and half for its cover** (next row). ⟶ **12/4 (Faraz; Prompt 44): on a swap day - the day cover is also the backup - the backup day counts half for each of the two as well** (next row). | Khan 9/21, Faraz **10/9, 10/11**, **12/3**, **12/4** |
| Day cover (12/3) | ⟶ **12/3 (Faraz: "Fierce is on call next week but he is having someone cover the days and he will be on at night - can we make a way to do that in the app?").** A primary day may carry a **day cover**: one of the six takes the **day part** of that day's primary shift and the primary keeps the rest of the 07:00 → 07:00 shift - the night. **Who:** a surgeon of the group - a roster id, never a free-text name, never an outside surgeon - **checked like any primary pick for that day** (`rules.js` `eligibility()` with `opts.dayCover`; a failed rule goes through the day editor's Override panel like any pick). Four things differ, each the day part's own: he takes no slot (the primary's locks and derived weeks are not asked of him); ~~he may hold **neither role** that day~~ he is never that day's primary (⟶ 12/4: he may be its backup - the swap); the day before a vacation or an Aledo day does not block him (the day part ends by midnight); and the day counts half. **Hours:** 7a-5p by default (`groupRules.dayCover { start, end }` - Setup → Rules → Advanced → Group rules; 07:00-17:00 when unset), editable on each day: it starts at 07:00 or later and ends the same day, after it starts and before midnight. **Counting - half each:** the day is **half a primary day for the primary and half for the cover** in Totals (primary, total, weekend days, the weighted load), in the monthly primary limits (the soft 7, a surgeon's own cap, an explicit primary target) ~~and in **call pay** (the stipend and the call-in rate halved, the primary's half taking an odd cent; each logs his own call-ins and is paid his own hours in full)~~ (call pay: ⟶ 12/4, below). Where the question is "is he on primary call that day" - the consecutive-day runs, the weekend shapes, the weekend cap, a holiday unit held - the day is a primary day of **both**. **Who sets it:** the scheduler, in the day editor (the Day cover line between Primary and Backup) - the one place a cover is set. A cover is not claimed, traded or given; Generate never sets, moves or removes one - it keeps the primary of a covered day where he is - and the command-line tools set none (`scripts/day-edit.js` removes a cover only with the primary it belongs to~~, or when its edit makes the cover that day's backup,~~ and says so - ⟶ 12/4: an edit that makes the cover the backup makes the swap, and says so; `scripts/publish-preview.js` refuses to move the primary of a covered day or to write its cover as the backup). **The cover goes with the primary it was arranged for:** when that day's primary changes hands (a day edit, a trade, a give, an accepted Generate, a holiday plan) the cover is removed and the app says so - the editor's line, the trade card's warning, an Alerts row for the cover, the two parties and the scheduler; the scheduler sets it again if it still applies (in the day editor a second save, once the change of primary is saved). ~~**Never the day's backup:** the pick list leaves the day's primary and backup out, and a trade or a claim that would make the cover that day's backup is refused.~~ (⟶ 12/4: the swap, below - a trade or a claim still never makes one.) **Vacations:** a vacation over a day the surgeon covers is refused like one over a call day ("(day cover)" - a cover is not traded: ask the scheduler to change it); the day BEFORE a vacation blocks the primary only. **Where it shows:** the calendar's line "D <name> 7a-5p" between P and B (everyone who sees the schedule - the public page, share and print too), On call now (the cover inside the day part, the primary before and after it), Mine (the cover's own row "Day cover 7a-5p" for the primary), the day summary, Totals and pay, the office's publish notice and the changed-schedule notice the cover gets like a holder. **The second ship (item 35):** the calendar file names the cover since 2026.12.04c (12/4 evening), the subscribed feeds, the morning reminder and the weekly office digest since 2026-12-05 (Faraz's deploy). **Database:** three nullable columns on `schedule_days`, three checks and one trigger - revision ad, `sql/migrations/2026-12-03-day-cover.sql`, prepared 12/3, report-first, **applied 12/4** (2026-12-04 14:34 UTC; the build that reads it went live the same day, 2026.12.04a); were it ever rolled back the editor's Day cover line would be off and say so ("needs the next database update"), and no cover could be saved. The readings taken: §8 item 33. ⟶ **12/4 (Faraz; Prompt 44 - the week of 12/7: Philip covers the day part of three of Fierce's primary days and is the backup on two of them; for those two, "Fierce" backs up the day part; on pay, "Philip just gets stipend", "Fierce if called in").** **The swap:** a day's cover may be its **backup** - the two trade places for the day part: inside the cover's hours the cover is on primary call and the primary backs him up; the rest of the 07:00 → 07:00 shift the primary is primary and the cover backs him up. **Only the scheduler makes one**, in the day editor: the cover's pick list keeps the day's backup (picking him makes the swap), and the cover picked as the backup makes it too (`eligibility()` with `opts.daySwap`). Generate, a trade, a give, a claim, the holiday plan and `scripts/publish-preview.js` never make one (`holds-day-cover` stands for them; a swap on file reads no reason), and `scripts/day-edit.js` prints SWAP when its edit makes one. A change of backup ends the swap and the cover stays; a change of primary removes the cover, as before, and the backup stays. **Counting:** on a swap day the **backup day counts half for each too** in Totals (backup, total, weekend days, the weighted load); the engine's own backup counts (a backup target, Generate's shares) take the backup of record whole. **Where it shows:** On call now's B and the Share today text name the primary as the backup inside the cover's hours ("B Fierce (until 5p, then Philip)"); the day editor, Mine and the week rows say who backs up when; the calendar cell keeps its P, D and B lines and names the swap in its hover text. **Call pay - it replaces the half each above, on every covered day, swap or not:** the cover is paid the day's **whole stipend** and nothing else - he logs no call-in that day; the primary is paid no stipend for that day, and the call-in rate and his hours **whole** when he is called in (the Call pay row). **Database:** revision ae, `sql/migrations/2026-12-04-day-cover-swap.sql` (the backup check dropped, the guard's `DAY_COVER_BACKUP` refusal taken out, the pay guard back to the 9/27 body - the day's primary only), prepared 12/4, report-first, **applied 2026-12-05 01:15 UTC** (the evening of 12/4; the build that makes a swap went live after it, 2026.12.04b, and the two swaps of the week of 12/7 were entered that evening - §8 item 34's as-run line); were it ever rolled back, a swap would be refused at the write with the old words - the day not saved, though the day editor's notices may already have gone out. The readings taken: §8 item 34. | Faraz **12/3**, **12/4** |
| Process (offers first — from the Nov 2026 – Jan 2027 period) | ⟶ **9/22 evening: offers first, rules as the fallback.** Surgeons paint the dates they are willing to cover **for any time ahead, whenever they like** (phone-first calendar, like Davenport's Paint Month); the dates inside the **next period (default 3 months, or 6) freeze six weeks before that period starts** (`closeWeeksBeforeStart` 6 — ⟶ *9/27: this row used to say "before the current period ends", which matches only when periods run back to back; the code and every period on file use the start*), and its schedule is due four weeks before the start (`publishWeeksBeforeStart` 4); the generator places what was offered and **fills the gaps**; anyone with nothing entered for a period is scheduled **by their rules** below; what is still open goes to the open-shifts board. When submitting, a surgeon says whether the list is **"only these days"** (exhaustive) or **"my preferred days — use my rules to fill gaps"** (preferred, the default; every off-list placement is named in that surgeon's publish e-mail — trade if needed; ⟶ *10/18: that e-mail line is not built yet (build guide §17, still open) — the Generate preview lists these placements and My schedule tags each such day "not offered"*), or chooses **"go by my rules"** for the period. Obligations never lift on an offered day (vacations, East days, derived weeks, windows, caps, runs, the other role); a day is refused if it is past, on the person's vacation, or inside a period already frozen (the database lets the scheduler role enter a late offer — OF003 is skipped for `silvis_is_sched()` — from Setup → Periods → "Enter for someone", and since Prompt 16 A7 the office relays one from Time off → "Offers - enter for a surgeon"; the seed CLI runs as postgres and is refused from a period's close on). The status per surgeon per period is derived, never typed: submitted / rules-only / not started; reminders go 14 and 3 days before the freeze to anyone not started (⟶ **9/27 ship (Faraz): 42, 14 and 3 days** — `remindDaysBeforeClose` [42, 14, 3], the six-week e-mail; data, §8 item 21), the scheduler gets the roll call at the freeze. ⟶ **9/27 (Faraz: "a 6 week warning for choosing shifts so that the new schedule can be produced at least 4-6 weeks before") — the deadline notice:** from **six weeks before the freeze** (`groupRules.offerPeriods.noticeDaysBeforeClose`, default 42; §8 item 21) a surgeon whose status on an open period is *not started* sees it in the app — on My schedule one line per such period ("Choose your shifts for <period> before <freeze> (they freeze in N days) - the schedule is built 4-6 weeks before <start>", with a *Choose shifts* button that opens the painter on that period), on the Calendar only once it is urgent (14 days — `noticeUrgentDaysBeforeClose`, its own key since the 9/27 ship; it used to read the largest `remindDaysBeforeClose`, which the six-week e-mail made 42), and as a count on the nav's *Paint offers*. Rules-only and submitted surgeons, followers, viewers, the office and the public link never see it. The scheduler's Setup → Periods warns per period when a close is set later than start − 6 weeks, when publish-by is 7 days or less away (or passed) while the period still has open slots and is not yet published, and "create the next period" once today reaches (last period's end + 1) − 6 weeks − the notice window. The notice itself is in-app only; the e-mail at the same moment is the six-week reminder (`remindDaysBeforeClose` [42, 14, 3], decided 9/27 — §8 item 21). See the build guide §17 and Prompt 14. **Live since 9/23 (Prompt 14, every part; B10 restates):** the tables (`call_offers`, `call_periods` with its `offer_modes` column, applied 9/22 and 9/23 07:05Z), the RPCs `save_offers` / `set_offer_mode` (9/23 ~18:45 UTC), the engine below, the first period's offers from the seed through the importer (§3, P5 note — applied 9/23, twice), the timeline e-mails (`daily-reminder` mode `offers` v4 and `send-notification` v5 deployed 9/23 ~18:50 UTC, cron `silvis-offers-daily` the same minute), the painter, the Periods section and the day-editor / My Schedule labels (build guide §17). Modes for the first period: §8 item 16. *Engine (Prompt 14 P2, 9/23): `rules.js` reads `offers` (`call_offers` rows) and `periods` (`call_periods` rows incl. `rules_only_ids` + `offer_modes`); per surgeon per period the status is derived exactly like SQL `offer_status()` (submitted / rules_only / not_started) and the mode is `offer_modes[id]` or `preferred`. Inside a period a submitted surgeon is offers-governed: **exhaustive** = hard `not-offered` off his offered days and roles (`either` = both); **preferred** (default) = soft `offered` (-`weights.offerBonus`, 6) on an offered day and soft `outside-offers` (+`weights.outsideOffers`, 6) on any other day, which stays eligible under his ordinary rules (the `outside-offers` term is also carried on an exhaustive surgeon's claim result, where `not-offered` is skipped, so the board can name the day as outside his offers). An offer is a dated row (item W): it lifts the weekday patterns for its date and role; obligations never lift; `whitelist-month` / `outside-available-weeks` are set aside for a submitted **exhaustive** surgeon inside the period (his `not-offered` governs) and **stand** for a preferred one (Faraz 10/18, "List always stands" — painting only adds days; an offer lifts them on its own date and role; §8). rules_only / not_started, and every day outside a period, are today's rules byte for byte. `generator.js` fills offered units first (after locks, holiday units and derived weeks); **an offer is not a demand: the offered bonus stops at the surgeon's share** — once a placement no longer brings him towards his target for the role and month the bonus reads `weights.offerBonusOverShare` (0), so a surgeon who offers more than his share is placed to his share (within `smoothingTolerance`) and the rest goes to the colleagues below theirs (measured 9/23 review, Acton offering every November day, seeds 1–3: 12 primaries / 5 backups against targets of 8 / 3 before the taper; 11 / 10 / 9 primaries and 3 backups after it — his eight primary locks already equal his target and November's open primaries exceed the sum of everyone's targets, so the surplus has to go somewhere: every over-share day of his is one that no colleague below his own share could take); caps and runs are hard either way. ⟶ **10/18 (Faraz, painting fix B — §6 "Painting and the share"):** its mirror — a preferred surgeon's `outside-offers` penalty is waived while a placement still brings him towards his share (every day he holds that month counts against the same capacity — his painted days before his unpainted ones) and stands beyond it; exhaustive unchanged. It reports `diagnostics.offers` (per surgeon offered / placed / unplaced with the slot's reason — a holiday-unit day names the unit's other day that failed; `outsideOffers` — every off-list placement, its penalty waived or not: the report the Generate preview lists and the publish e-mail's off-list line will read once that line is built, build guide §17) and marks an open slot "no offer and no rule allows it"; a Prompt 13 claim is an offer made on the spot (`eligibility(..., { claim: true })` + `sql/migrations/2026-09-23-claim-offer.sql`, which writes no offer row for a surgeon who chose "go by my rules" for the period — he keeps that status). Seed: `groupRules.offerPeriods`, `weights.offerBonus` / `outsideOffers` / `offerBonusOverShare`.* ⟶ **9/23 afternoon (PD): the first period's schedule is published, so its `call_periods` row reads `published` (no 9/29 reminder, no 10/2 close mail — the offers cron reads `upcoming` rows only and the painter shows it read-only; the importer's period upsert carries a seed status forward, never back), and the next period is what the painter, My schedule and the reminders point at.** ⟶ **9/24 (Faraz): two rows follow the published one — Jan 2027 (2027-01-04 → 01-31, freeze 11/23, publish by 12/7; created by SQL 9/24 (with an `audit_log` row) to fill the gap after 1/3; reminders 11/9 + 11/20) and Feb 2027 – Apr 2027 (2027-02-01 → 05-02, freeze 12/21, publish by 1/4 — the 3-month preset's dates; the end moved from Fri 4/30 to Sun 5/2 by SQL with an `audit_log` `period.update` row so the last weekend unit stays whole; reminders 12/7 + 12/18); nobody rules-only, no offers yet in either. The painter speaks to the earliest open one — Jan 2027 until its 11/23 freeze, then Feb – Apr.** ⟶ **9/30: superseded for the periods and the reminder days — see the Period row and §8 item 21: one six-month period, Jan 2027 – Jun 2027 (freeze 11/23; the live fold applied 10/1 04:33Z), the in-app notice and the e-mails 14 and 3 days before the freeze (`noticeDaysBeforeClose` 14, `remindDaysBeforeClose` [14, 3]), new periods 6 months (`lengthMonths` 6).** ⟶ **11/22 (Faraz, Prompt 36): that period is cut back to Jan 2027 – Apr 2027 (it ends Sun 4/4; the Period row above, §8 item 31) - its freeze and its reminder days are unchanged, and a new period's preset stays 6 months.** ⟶ **Prompt 26 (Faraz 9/30): the heads-up before a freeze - vacations in, painting optional** (§8 item 21): the reminders, the in-app notice and the Periods "Remind" go to **every pool surgeon whatever his status** (not only "not started"; the office coordinators get the first e-mail), the notice says "enter your vacations; painting days is optional; otherwise the schedule follows your rules" with "Enter vacations" / "Paint days (optional)" and no nav count; "not started" reads "following your rules"; the freeze roll call lists who painted days or added vacations, everyone else following their rules. The not-started-only statements above are the pre-9/30 record. ⟶ **12/7 (Faraz; gap 6 of the 2027 project): a period asks only the surgeons who take call in it.** A surgeon whose call dates (Setup → Roster "Call from" / "Call until") leave the WHOLE period - his last day before it starts, or his first after it ends - is not in that period's pool: no heads-up, no reminder e-mail, not on its roll call or its close summary (Dr. Fierce, whose last call day is 2026-12-31, for the periods of 2027). One call day inside the period keeps him. The app reads it now (`helpers.offerPoolIds(roster, period)`); the morning reminder from `daily-reminder` v14 (prepared, not yet deployed - `edge-functions/README.md` section 3). | Khan 9/22, **9/23**, 9/24, 9/30, **11/22**, **12/7** |
| Contact info | Surgeons are contacted at **home email** addresses, never MercyOne/MercyHealth. **No contact data in this document, the seed, the schema or the repo** — it lives only in `silvis-contacts.md` in the OneDrive folder (gitignored), and in Supabase only in authenticated-read tables (`user_profiles`, `office_contacts`), never in anon-readable ones. | Khan 9/21; Prompt 0A redaction |

## 2. Roster

| id | Display | Status | Pool? |
|---|---|---|---|
| s1 | **Khan** (FAK) | Active; scheduler/admin; also on Davenport (East) call | Weekdays preferred since 9/30 (Mon/Wed auto-offered; Tue/Thu only more than 8 weeks out); at most 2 weekends a month across DSG and Silvis (§3) |
| s2 | **Burchett** (MAB) | Active; Silvis-based; outreach DeWitt / Jackson County | Yes |
| s3 | **Acton** (BDA) | Active; Silvis-based; outreach Maquoketa | Yes |
| s4 | **Philip** (AFP) | Active; Silvis-based; outreach Aledo | Yes |
| s5 | **Fierce** (NF) | Active; alternates with Davenport; Clinton/Dubuque outreach | Derived weeks + weekday pattern |
| s6 | **Sarkar** (SRK) | Active; one window per month (availability relayed by administration) | Window only |

Contact details for all six (and for the office contact / administration) are in the private `silvis-contacts.md`.

**Outside surgeons (9/22):** Setup → Roster can add an *outside* surgeon (name + code, `type: "external"`, no account
needed). They appear only in the day editor under "Outside surgeons", never in the generator's pool, and in Totals under
their own heading. They must be written in by hand for each day they agree to cover.
Key names (Prompt 12 M, 9/22): the roster entry is `{ id, name, code, fullName, active, roles, type: "external", note }` —
ids `x1`, `x2`, … (generated by Setup → Roster "Add outside surgeon"; a pool surgeon stays `s<n>`), codes unique across the
whole roster (Setup refuses a duplicate), `note` optional and **operational only** (shown in Setup only; the item-F denylist
applies in Setup and in the importer because the setup blob is anon-readable; never exported). `rules.buildContext` keeps
the entry in `ctx.rosterById` / `allIds` and, when active, in **`ctx.externalIds`**, never in `ctx.activeIds` (the generation
universe); `eligibility(ctx, day, role, x1)` answers the generator path with the hard reason **`external-surgeon`** and the
day editor's manual path (`opts.manual === true`) with the slot facts only (`external-cover`, `slot-locked:`, `inactive`,
`time-off:` on his own vacation day, `holds-other-role`), ok otherwise, result flagged `external: true`. Picking one in the day editor locks the role and the
save carries **`source: "manual-external"`**; the generator treats a day he holds as a fixed slot in every mode (locked or
not; his own lock flag is kept) and his days come off the pool's open-slot count (`impliedTargets` `primaryOpen` /
`backupOpen`). Totals lists him under "Outside surgeons" (`helpers.js ttOutsideSurgeons`: active externals, plus an inactive
one that still holds a day in the period; the CSV appends a `Type` column, `pool` / `outside`). Exports (ICS, share page,
printable, ER Call Panels) and `calendar-sync` (`?surgeon=<CODE>`) render and serve him by last name / code exactly like a
pool surgeon. The seed adds no outside surgeon (`groupRules.outsideSurgeonsNote` documents it); the legacy
`externalCover` field below is untouched and not migrated. Review 9/22 (same day): **a seed import keeps him** — the seed
owns the pool rows only; live roster rows of type `external` the seed does not name are carried over by `planDiff`
(`roster=unchanged` plus an "outside surgeon(s) kept from the live roster" line), the app's Apply and the generated SQL
(`importer.js impMergeRoster`). A **holiday unit broken by him** (he holds one unit day of a role) is filled day by day
around him from the pool with one warning per unit and role (`diagnostics.holidayUnits[].<role>BrokenBy` / `<role>Daily`)
— he is never a unit candidate, so the other unit days would otherwise stay open. An **East derived week** entered for
him (`eastFeed.deriveFrom` / `statedWeeks`) is ignored with a warning; Setup → Rules offers no rules editing for an `x` id,
and Setup issues never ask for his rules. He is kept out of the vacation form, availability statements, trade parties
(nobody could accept), the Users roster link and the month painter; calendar chips, legend, ICS buttons and exports keep
him. Written in over a slot fact through the override confirm he is locked exactly like a plain pick, and the "written in
by hand" line is an info line, never the red error hint.

**Call dates (Faraz 12/7: "Starting Jan 1 2027, Dr Fierce is no longer taking call"; SIL gap 4):** a roster entry may
carry `activeFrom` / `activeTo` - the first and the last day the surgeon takes call, `'YYYY-MM-DD'`, both optional, both
days included. Outside them `rules.js` eligibility reads him as `inactive` (a hard reason: the generator does not place him)
and the holiday tools leave him out (`helpers.js`); the days before keep their history (schedule, Totals, pay) and `active`
stays as it is. Setup → Roster edits them ("Call from" / "Call until"; empty = no limit); the roster save keeps them after
the entry's six keys and refuses a value that is no real day, or a first day after the last (`helpers.js rosterCallDates`),
and the `roster.edit` audit row names them. The seed importer carries a seed's dates the same way (`importer.js
impRosterDates`; a bad one refuses the import as `ROSTER_DATE_INVALID`), and **an import never drops a live one**: the dry
run lists every call-date difference (`roster call dates (live -> plan)`) and both apply paths - Setup → Import's Apply and
`scripts/import-seed.js --apply`, flag or no flag - refuse a plan that would drop or change a date set in Setup (write it
into the seed's roster first, or change it in Setup). **A derived East week stops at them too** (SIL gap 2, item 37):
a day outside them is no derived day, so no lock, no held name and no holiday unit added from it, in `rules.js` and in the
holiday plan alike. **A Generate run that lies wholly outside them leaves him out of the equal-share pool** (gap 1): no
share and no target row. A run they only cut keeps him, and the water-fill clips his share to the days he can hold.
The vacation guard (gap 5) and the offer pools (gap 6) read them too since 12/8: the guard in the page since #36 and in the
database since revision an (applied 2026-12-08 11:52:54Z), the pools in the page since #37 and in `daily-reminder` since v14
(deployed 2026-12-09 03:18:42 UTC). Items 36 and 37 (§8).

**Atwell is not in the roster** (Faraz, 9/21). His legacy primary week 9/28–10/4 is imported as `externalCover: "Atwell"`
so those days render as covered rather than OPEN and count toward nobody's tallies. If that changes, Faraz will say so.

Other people: **the ER-panel author, RN, TNS** (Trauma & Pediatric Quality Coordinator, Silvis) has maintained the ER Call
Panels Word document until now. ⟶ **9/22 evening (Faraz): once the app goes live, the app is the source of truth and
the ER-panel author's document is retired** — she gets a **read-only (viewer) account**, the weekly office digest, and the ER Call
Panels export whenever a paper copy is wanted; she is the one office contact entered in Setup. Nothing is corrected in
her document from now on; corrections go into the app. **Administration** relays Sarkar's availability; no account. **The COO**
decides the Trauma Director role.

## 3. Per-surgeon rules

### Khan (s1) — weekdays preferred since 9/30 (was: weekend primary when available), East-dependent
- ⟶ **11/22 (Faraz, Prompt 37): a monthly BACKUP target, for the days he is not away.** Faraz: *"Khan gets a monthly
  backup target, the others share what's left."* One **generic** `surgeonRules` key (any surgeon; no name branch):
  `monthlyTarget: { backup: N }` (with `primary` beside it when a primary target is set too). **The number is Setup
  data** (Setup → Rules → Limits → "Backup target (days a month)" - while he has no target, add "Monthly target" from
  "Choose a rule to add..." first): Faraz picks it after the preview, and the seed carries none. ⟶ **11/30 (Faraz,
  Prompt 41 decision 4): 10, with the switch of item 4 on** - written into his rules 2026-11-30 18:46:52 UTC by Claude
  Code on Faraz's go (SQL, the way Setup writes them, with its audit row); the seed carries it since the same day (§8
  item 32 h).
  1. **Days away shrink it.** *"A month's target shrinks in proportion to the days he's away."* A month's number is
     N × (the days of the month he is not away) ÷ (the days of the month), to one decimal. "Away" is what already
     blocks him in both roles: a vacation of his, and a day of an East range that is *away* or still *unreviewed* -
     never a *home* range, never the day before a vacation, never an East call day. One reading (`rules.js
     backupTargetFor`) for Generate and for Totals. In a month the schedule covers only in part - the tail of a range,
     its other days not scheduled yet - only the days in the schedule count (the days of the range plus the days that
     already hold a backup), so the number shrinks with the part of the month being scheduled, as the others' shares
     do. A number above the days of the month reads as the days, and a hard backup cap ("Backup days per month")
     always wins over the number.
  2. **The proration stops at his equal share.** A month he is mostly away never gives him fewer backups than no
     target would: the month's number is never taken below the backup share he has without a target. A number that
     was itself SET below that share stays as set - it asks for fewer (reading taken 11/22, §8 item 32). That share is
     his own for the month, as the rules give it to him: 0 in a month he is away throughout, and above the plain
     level in a month the rules allow him few primaries (the weighted load already makes those up in backups).
  3. **Primary shares are untouched.** *"His extra backups don't lower his primary share, and don't give anyone else
     extra primaries."* Every pool member's primary share, the primary level and the makeup are worked out as if
     nobody had a backup target; the others share the backup slots his number leaves, each weighed at his unchanged
     primary share (§6).
  4. **His East call days count as in town for backup.** Backup was already allowed on them (below). *"Nothing (East
     penalties, the weekend cap, run limits) may keep his backups off those days."* No East rule and no cap did. Five
     soft terms could, on any day: the any-role run limit (`long-run`), his whole-weekend style (`pattern-mismatch`),
     back-to-back weekends, backup the day after his own primary, and the rest between stretches (for a surgeon who
     has that rule). A second generic key, `eastFeed.backupFreeOnEastDays: true`, drops those five for a **backup on
     his own East call day** - any day Davenport has published him on call (a service-week day, a weeknight, a
     weekend or holiday call day), a day the scheduler's override added, or a standing one; never a forecast day. In
     the weekend unit a backup holding made only of such days carries no style term and is no "style mismatch" in
     the preview. **It works both ways** (fix round 11/22, after the independent review): such a backup is also left
     out of the run, rest and back-to-back counts of his *other* days, which read exactly as they would without it -
     he is on call at East that day whatever Silvis does. (The first build dropped only the day's own terms; the run
     and weekend terms then landed on his neighbouring days, his total penalty rose with the switch on, and run
     limits still worked against those backups.) His weekend style still reads the day as held - a whole weekend
     with an East day in it is his whole weekend. Every hard rule stands, his other soft terms stay (his own dated
     rows, the offers terms), and a primary is never exempt. The switch is Setup data too (Setup → Rules → East /
     Davenport → "Backup on East call days carries no run, rest or weekend-shape penalty") and is **off until Faraz
     turns it on** - for Khan **on since 2026-11-30** (Prompt 41 decision 4). It acts only for a surgeon whose East call days block primary and not backup - his shape: where
     they block backup there is no backup to free, and for an East feed that blocks no role the app reads no East
     call day at all (the Setup summary says "no effect" in both cases).
  The target steers Generate only: it never overrides a hard rule and never leaves a slot open, and claims, trades
  and the day editor do not read it. The preview's shares table shows each month's number with its note ("set 20,
  away 16 of 31 days"). Readings to confirm: §8 item 32.
- ⟶ **9/30 (Faraz, Prompt 23): new call preferences — they supersede the 9/22 "weekends are his main contribution" reading
  below.** Four changes, each a **generic** `surgeonRules` key (any surgeon; no name branch), all soft unless said:
  1. **Weekdays preferred** — `primaryContribution: "weekdays"` (was `"weekends"`), the mirror: a **primary on a weekday**
     (Mon–Thu, or a **standalone Friday** — a Friday whose Saturday and Sunday he does not hold as primary) earns the soft
     `weekday-primary` at `groupRules.weights.weekendContribution` (3). No weekend-block bonus, no backup term (the 9/22
     weekend-backup penalty has no mirror — his backups are balanced by the share alone, on any day; ⟶ *11/22: or by an
     explicit backup target once one is set - above*). Never on a holiday-unit
     day. Mon/Wed keep the +1 auto-offer, so a Mon/Wed primary nets −2.
  2. **Standalone Fridays** — `standaloneFriday: true`: as primary he may hold a Friday on its own; the Saturday–Sunday then
     forms its own unit for someone else. **His own weekends stay Sat–Sun or Fri–Sun, never a lone Saturday or Sunday** —
     `noLoneWeekendDay: true`, **hard** for primary (`lone-weekend-day:<Sat|Sun>`): holding one of the two needs the other.
     Exempt: a weekend a holiday unit cuts (the partner day is a holiday-unit day — e.g. Sun 12/26/2027 after the Christmas
     Saturday) and a holiday-unit day itself; a dated row or offer of his for the day lifts it (his own date beats his own
     shape rule — item W), and so does a **'home' East-vacation day** (it counts as a dated row of his — the same `rowAvail`
     the rest of the weekday-pattern family reads); a lock is a fact (kept, rule in `conflicts`). An **East-busy partner day
     does not complete the pair**: a Silvis Sunday alone after a DSG Saturday is still a lone Sunday (the rule is about his
     Silvis shapes - §8 item 23 (d)). His `weekendStyle "block"` keeps governing his **backup** weekends (unchanged; ⟶ *11/22: with the
     East-day switch on, not a backup on his own East call days - above*).
     ⟶ *Review 10/1:* on a weekend where he holds the Friday alone, someone else's Sat–Sun block costs that surgeon his
     style's mismatch (+3) unless he carries `standaloneFriday` himself — a block-style holder (Philip) included, as the
     per-day check and the diagnostics always read it (§4 item 4); a trade or give of one day of his Sat–Sun primary pair
     moves the pair (the Trades card's weekend unit; §8 item 23 (m)).
  3. **At most 2 weekends a month across DSG and Silvis** — `weekendCap: { perMonth: 2, countsEast: true, roles: ["primary"],
     weight: "strong" }`, **soft**: a weekend counts **once, in its Saturday's month** (Sat 7/31 – Sun 8/1/2027 is a July
     weekend), when he is **Silvis primary** on its Saturday or Sunday **or East-busy** on either day — the feed's busy days
     (overrides applied; **his shifts in the weeks the Davenport group is backup count while `eastFeed.eastBackupCountsAsBusy`
     is true, his seed value — the forecast always derives them that way**), the standing days (Christmas), and the forecast
     at or over the busy threshold (0.5) outside the published coverage while Davenport is unpublished (never on a busy:false
     override day or a 'home' East-vacation day). **Silvis backup does not count. A standalone Friday is a weekday and does
     not count** (Cowork's reading of "M-F", 9/30 — §8 item 23 (a)). **10 for each weekend over 2** (strong), carried as
     `weekend-cap:2` on the weekend's first held day, never on a weekend the East data already count: a placement that adds
     a weekend to a month that then counts more than 2 pays 10 (what adding it costs - a day of a weekend that already
     counts through another day he holds adds nothing and pays 0, review 2 10/1); read over a finished schedule the
     terms add up to 10 × (weekends over 2) — the weekends past the cap are the latest ones, the East weekends and his
     locked weekends counted first. ⟶ *Review 10/1: it used to read 10 × (weekends over 2) on every weekend he held in such
     a month, which a finished schedule summed past 10 per weekend over.* Never lifted by an offer (a cap).
  4. **Tue/Thu with more than 8 weeks' notice** — `hardNeverWeekdaysNoticeDays: 56`: the Tue/Thu primary rule stays **hard
     only for a date within 56 days of the day the placement is made** (Central today — Generate's run, a claim, a trade, a
     give, the day editor; **56 days out = hard, 57 = soft**; a past date is inside). Further out the day is allowed as primary
     with the soft `hard-never-beyond-notice:<wd>` at `groupRules.weights.hardNeverBeyondNotice` (**3**, a code default — Setup's
     weights list shows it), so Mon/Wed (+1) fill first. His dated rows / offers still lift the rule entirely. His Mon/Wed
     allow-list and auto-offer stay. ⟶ *Review 10/1:* **a Tue/Thu he already holds stays legal** — placed beyond the notice
     (Generate on the period's generation day, then published or locked), it reads the same soft term when the date comes
     within 56 days, never the hard reason (so a later fill-open-only run lists no fixed violation, the publish CLI's
     preflight passes it, and the day editor shows his saved day as an eligible holder). ⟶ *Review 2 (10/1):* **"holds"
     means held on the standing schedule** — the published / saved rows, or the rows a fill-open-only run keeps — never on a
     preview or a draft. Everything else is a **new** placement, measured from today: an open slot, someone else's slot (a
     claim, a trade, a give to him, an editor pick), **a preview's own new rows** (the publish CLI checks them against the
     live rows: a Khan Tue/Thu the preview adds inside the notice fails the preflight, an unchanged live one passes) and
     **every slot Generate places itself** (the default mode clears the unlocked slots first, so even his own published
     unlocked Tue/Thu inside the notice is not put back; Generate's hard-violation check reads its own placements as new).
     Engine: `rules.js buildContext()` snapshots the standing rows into `ctx.heldSchedule` (`input.heldSchedule` when the
     caller passes one — the publish CLI the live rows, the day editor the saved rows — else the schedule it is given), and
     `eligibility()` reads the holder only there (never on `ctx.schedule`, never from assume-slots); `generate()` narrows it
     for the run to the rows the run starts from.
  **Unchanged:** DSG call blocks Silvis primary (`east-busy` / `east-forecast-busy`), Christmas Eve/Day on DSG (eastStanding),
  max consecutive 3 (holiday unit = one day), offers first (his offered dates still beat his patterns), backup open every day.
  **Engine:** `rules.js eligibility()` stays the single chokepoint; the today comes from the context (`ctx.today` =
  `input.today`, else the Central date when the context is built — eligibility itself reads no clock); the generator gets the
  terms through eligibility / `weekendUnitPatterns`, which adds the **`friday` pattern kind** (one surgeon alone on the
  Friday + the Saturday–Sunday as a reduced unit: a block of two, or two daily days) whenever the Friday holder or the
  block-of-two holder carries `standaloneFriday` (§4 item 4, build guide §6). When no full pattern exists, the weekend
  fill keeps a Saturday + Sunday only he can take together (the pair is legal for him) instead of dropping both
  (review 10/1). **Live:** the seed carries the five keys (with Note keys the
  importer drops); Cowork sets them in Setup → Rules → Khan → *Edit as JSON* after the ship (no seed apply). The Setup form's
  "Primary contribution" select lists only `weekends` and shows "(none)" for `weekdays`, but saving the form keeps the value
  (the draft is the whole rules object) — the other four keys exist only in the JSON editor. **Preview:** the Jan – Jun 2027
  before/after on the 10/1 live inputs is in the Prompt 23 report (private folder) — run before the 10/1 review fixes (the
  block-style Sat–Sun mismatch, 10 per weekend over, the held-slot notice reading, the weekend pair fill), which can move its
  weekend numbers; the post-fix re-run is pending.
- ⟶ **9/22: main contribution = PRIMARY on weekends when available** (Fri+Sat+Sun as a block). ⟶ **Superseded 9/30 (above): weekdays preferred.** He is not a backup filler: his backup count is balanced like everyone else's, and the generator should prefer him as weekend *primary* over weekend *backup* whenever East allows. ⟶ **11/22 (Faraz, Prompt 37, above): he may carry an explicit monthly backup target; without one his backup count is the equal share, as here.**
- ⟶ **Seed keys (Prompt 12 L, 9/22) — ⟶ 9/30: his value is `"weekdays"` now (Prompt 23, above); the `"weekends"` mechanics below stay generic for any surgeon:** `surgeonRules.s1.primaryContribution: "weekends"` (generic — any surgeon; seed/blob data today, no Setup field yet) with `groupRules.weights.weekendContribution` = 3 (medium; 0 = off): his full Fri+Sat+Sun primary block earns the soft `weekend-primary` (−3 per day in the score, only as a member of a whole block; once per block inside the weekend-unit choice) and any weekend backup day of his costs the soft `weekend-backup` (+3 per day; once per pattern membership in the unit choice) — both soft, never a block; the weight is editable in Setup → Rules → weights (0 = off). Holiday units are not weekend units: neither term applies on a holiday-unit day and a weekend a unit pre-empts earns no block bonus. East cross-reference sources (`east-feed.js deriveKhanBusyDays`): `dayCall` Mon–Sat, `nights.mon..thu`, `nights.wknd` (Fri + Sun), `holidayCoverage` (24 h; someone else's holiday clears his day), `dayCallOverrides`, `isBackup` weeks (busy for primary while `eastFeed.eastBackupCountsAsBusy` is true — an East backup week busies only the shifts he actually holds in it (his dayCall/override/night/weekend/holiday days), never all seven days; pinned by `test/east-feed.test.js` "never busy wholesale"); each blocks primary (`east-busy`) and leaves backup open.
- **Mondays and Wednesdays are auto-offered as primary** whenever East is clear ("I'll have to figure it out on those days"). **Never Tuesday, never Thursday as primary** — those are his OR days (hard). ⟶ **9/22: backup on any day is fine, Tue/Thu included.** *(Supersedes the earlier "no Mon/Wed nights" statement and the "never Tue/Thu for both roles" reading.)* ⟶ **9/23 (audit RG-3): "auto-offered" = eligible with a soft +1** (`auto-offer-weekday`, `groupRules.weights.noTargetWeekday`), so on otherwise equal terms another surgeon takes the day and weekends stay his main contribution — set the weight to 0 in Setup → Rules → weights for equal footing (the Setup label reads "offer those days (soft +1, weights.noTargetWeekday)"). ⟶ **9/30 (Prompt 23): the Tue/Thu rule is hard only within 56 days (item 4 above), and weekdays are his preferred primary days (the −3 weekday-primary bonus outweighs the +1, so a Mon/Wed nets −2 and a Tue/Thu beyond the notice 0 — allowed, never preferred over a colleague).**
- ⟶ **9/22 late (Prompt 12 AA): the OR-day reason stays here and nowhere else** — the blob carries the rule only (`surgeonRules.s1.hardNeverWeekdays: ["Tue", "Thu"]`, `hardNeverWeekdaysRoles: ["primary"]`); the former `hardNeverWeekdaysReason` key ("OR day" token in the live blob) is gone from the seed, its wording folded into `hardNeverWeekdaysNote` (a Note key the importer drops), and the importer no longer writes a category token for any surgeon's note. One standard for anything anon-readable: no reasons, only the rule.
- East feed: **primary** only on days he is **not on call at East (Davenport)**; **backup is allowed even on East call days** (⟶ 11/22, Prompt 37: and, with the East-day switch on, without the shape penalties - above). ⟶ **9/22: cross-reference ALL of his Davenport call** — service weeks (Mon–Sat), weeknights, weekends, backup weeks, holiday coverage — from the Davenport app's `schedule_weeks` rows for the surgeon coded FAK, plus the forecast until Davenport publishes.
- ⟶ **9/22 evening: his OR days are not every Tuesday and Thursday.** On a Tuesday or Thursday with no East OR block
  he can take Silvis primary — so the Tue/Thu rule is the default, and **a specific date he enters himself lifts it**
  for that date (Setup → availability date list now; the offers painter from Prompt 14). Nothing else lifts it.
- ⟶ **Engine (Prompt 12 W, 9/22 evening):** a dated `available` / `backup_only` row of his for the role lifts `hard-never-weekday:Tue|Thu` for that date (`rules.js rdStatic` reads the same `rowAvail` flag as the rest of the weekday-pattern family; the reason code is unchanged where it applies); a manual lock is not a row (a locked holder on an OR day keeps the lock with `hard-never-weekday:<wd>` in `conflicts`); East busy / forecast-busy days, vacations and derived locks stay hard with or without a row. Seed: `surgeonRules.s1.hardNeverWeekdaysNote`.
- Max consecutive **3** primary days (hard, real days). ⟶ **9/22 (Prompt 12 A): he is the one surgeon who opted in to count a holiday unit as one day** (`holidayUnitCountsAsOneDay`; his 4-day Thanksgiving unit vs his max 3); any-role soft limit **4** with the long-run penalty beyond it. Monthly target: **the equal (water-filled) share of §6**, like every pool member (`monthlyTarget: null` = equal share, never "no target"; B10 9/23 corrects the earlier "No monthly target" here — the seed had followed §6 all along). ⟶ **11/22 (Prompt 37, above): the equal share stays his PRIMARY target; a backup target, once Faraz enters one in Setup, is `monthlyTarget: { backup: N }`.**
- ⟶ **Monthly cap (10/11, Prompt 32): the group's soft limit of 7 primary days a month.** `surgeonRules.s1.monthlyCap` stays
  `null`, which since 10/11 means the group default (§1 Caps); until then `null` meant no cap (9/21, §8). No hard cap of his
  own. His Davenport (East) call never counts toward it.
- ⟶ **9/22 evening — standing East rule: on Davenport call every Christmas Eve and Christmas Day.** Never Silvis primary
  on 12/24–12/25 in any year (the Christmas unit is someone else's); backup allowed as on any East day.
- ⟶ **Seed key (Prompt 12 V, 9/22 evening):** `surgeonRules.s1.eastStanding = [{ "name": "Christmas", "days": ["12-24", "12-25"] }]` — generic for any surgeon (an `MM-DD` list per named entry; no Setup field yet — seed/blob data like item L; the Setup East card shows it read-only as "Standing: Christmas 12-24, 12-25 (every year)"). `rules.js` treats a standing day exactly like a published East busy day in every year: the same hard `east-busy` for the roles his `eastFeed` blocks (primary), ahead of the forecast and of `east-unknown`, behind the same gate (`eastFeed.enabled` with `eastBlocksPrimary` or `eastBlocksBackup`; a malformed day, a disabled East feature or a feature that blocks no role is a warning, never a silent block or a silent no-op). Not counted in the Totals "East days" column or the East-only tallies until the feed itself carries the day (those count published busy days and derived weeks). A one-year exception (say he swaps Christmas at Davenport once) is a **manual edit in the day editor**, which may override with the visible warning per the eligibility contract — not a data field.
- **Thanksgiving 2026: Khan takes Thu 11/26 – Sun 11/29 as one unit, primary** — Faraz 9/21 evening, **confirmed by Faraz 9/22 (evening)**; locked in the seed (four `existingAssignments` rows, source `faraz-2026-09-21`, note "Thanksgiving unit - Khan primary Thu-Sun (Faraz 9/21 evening; confirmed 9/22)"). ⟶ Prompt 12 B had flagged the rows `awaitingConfirmation: true` (the importer wrote their `schedule_days` note as `awaiting confirmation - seed: …` and the month grid and day editor showed a "confirm" badge) because the daytime record had said pending; ⟶ **Prompt 12 Z (9/22 late): the flag is gone, no badge, the marker leaves the four notes on the next import** — the importer's marker feature itself stays available for future provenance flags; open question #8 closed.
- ⟶ **9/22 (Prompt 12 T, Faraz ~15:40): covers Wed 11/25, 2026 only** — a locked one-off (`existingAssignments` source
  `faraz-2026-09-22-khan-1125`, row note "Khan covers 11/25, 2026 only"), **not a rule** (no Khan rule was added) and **not part
  of the Thanksgiving unit: the unit is 11/26–11/29 only, no eve at Silvis** — 11/25 belongs to no holiday unit; Christmas
  12/24–25 and New Year's 12/31–1/1 keep their eves. The ER-panel author's document had Burchett on 11/25 — superseded (`pendingDeltas`, applied);
  ~~**11/25 backup is open.**~~ ⟶ 9/23: 11/25 backup published to Fierce (generated, unlocked). His run reads 11/25 + the unit (one day for him) = 2 commitments under his max 3.
- ⟶ **9/22 evening — East vacations, away / home (Prompt 15).** Faraz: *"I wonder if I can transfer my vacations over to Silvis as well. The issue is that there are days where I am on vacation at East, where we are not going anywhere, and I can cover call at Silvis."* So his Davenport vacations (`time_off`, kind `vacation` only — no-call days stay a Davenport concept) are mirrored into Silvis by the East feed refresh (part 1, cached per week in the `east_feed` payload `data.vacations`, matched by roster **code**), and **nothing is mirrored blindly**: he marks each range **away** (also off at Silvis) or **home** (available at Silvis — and those are his best Silvis days: a Davenport vacation day has no East call and no OR block). **Rules:**
  - **unreviewed (the default, no decision yet) and away → a Silvis vacation, derived.** Every day of the range is treated exactly like a `time_off` range — both roles blocked (`time-off:<date>`), the day before blocked for primary (`day-before-vacation`, `dayBeforeRules.trailingEdgeRoles`) — in eligibility, the holiday-unit candidates, the generator, the day editor, the claim gate and the open-shifts eligibility. The conservative default: never schedule someone who may be out of town. No `time_off` row is ever written (a change of mind is one tap, no orphan rows); the result carries `eastVacation: 'away' | 'unreviewed'` so the UI can gloss the marker. A Silvis `time_off` day inside the range stands as the Silvis vacation. **Client-side only:** the server-side guards that read `time_off` — `rpc/claim_open_slot` (`CL009 CLAIM_VACATION`), `apply_trade`'s vacation check and the `time_off` trigger — do not see a derived East vacation; it is enforced by the client gate (`eligibility`), so a direct REST claim or a stale PWA that passes no East inputs is not stopped by the database. Extending `CL009` to read the `east_feed` vacations + `east_vacation_reviews` is a possible later migration. **Operational note (9/23):** his real Davenport range over Thanksgiving week covers the locked Thanksgiving unit 11/26–29 and his 11/25 primary — as soon as the app passes the inputs, the unreviewed default lists those four locks as `lockViolations` (`time-off:<date>`, away gloss in the day editor), blocks him for 11/25 backup and shows in any Generate over that week **until he marks the range *home***. **Where he decides (part 3, 9/23):** the *Unreviewed | Away | Home* control on each range in Setup → East feed (the card *East vacations (Davenport time off, reviewed here)*, with the conflicts list), in his own Time off view and in My schedule; the decision is one row in `east_vacation_reviews` (applied by the orchestrator the same night — until then the panel says the table is missing and every range reads unreviewed). His first action after the deploy: *Refresh from Davenport* (his Davenport rows arrive; fewer ranges where adjacent rows merge — the toast names the merged count), then **home** on the range over his Silvis Thanksgiving unit; the rest as he decides.
  - **home → NOT a Silvis vacation.** Those days are `eastClear`: read as **a dated availability of his for both roles** — it lifts exactly what a dated available row lifts (`rules.js` `rowAvail`, Prompt 12 W): `hard-never-weekday` (the Tue/Thu OR-day rule), `recurring-unavailable`, `weekday-not-allowed`, `weekday-pattern`, `weekend-block-only`, `day-before-aledo`, `whitelist-month`, `not-recurring-available`, `outside-available-weeks`, and since Prompt 23 `lone-weekend-day` (his Sat/Sun pair rule - a home Saturday may stand alone); never an obligation — `outside-window`, a vacation (`time-off`) or its trailing edge (`day-before-vacation`), `backup-opt-out`, caps, runs, the other role (Khan has none of the whitelist / Aledo rules today; the list matters for a future East surgeon who does) —, known to East (no `east-unknown`; the forecast is not consulted there, a Davenport vacation being Davenport's own statement that he is off), and they carry a small **primary-only bonus** `east-clear` (−`groupRules.weights.eastClear`, default 2, Setup → Rules → weights; 0 = off) so the generator prefers him as primary there. Backup is unchanged (open anyway).
  - **On a home day the East feed cannot also say busy.** If the data disagree, the feed wins: a published busy day, a standing day (Christmas 12/24–25) or a `busy:true` override inside a home range stays `east-busy` for primary (no bonus), and a diagnostics warning names the day so the Davenport schedule or the override can be checked.
  - **The `time_off` trigger's refusal is mirrored client-side for the derived ranges:** `rules.eastVacationConflicts(ctx)` lists every published day he holds inside an unreviewed/away range (and a published primary the day before one) — a report, never a block on a published lock; the East feed panel shows the list so he can decide *home* or trade.
  - **A refreshed feed that changes or removes a range resets its review** (the match is the exact range: same start and end) — a changed range reads unreviewed again and the old row is deleted (audit `eastvac.review`, reason reset), a removed range's row is dropped the same way, the refresh toast says so; an unchanged range keeps its decision. Audit `eastvac.review { person_id, start, end, decision }`. ⟶ **10/14 (Prompt 31 Part A):** one SQL function, `east_vacation_reset_stale`, resets the reviews for both refreshes - the in-app button and the daily server refresh - and writes the same audit rows; a refresh whose Davenport vacation read cannot be trusted (it failed, a code did not resolve, a list is missing, or it came back empty while the cache holds ranges - critic A7) resets nothing and keeps the cached ranges. ⟶ **10/21 (revision aa - report-first, applied 2026-10-22 04:50 UTC):** since the apply, the reset also keeps every review of a person the cache holds no range of ending on or after the refresh's first day (the main window's Monday) - a blocked or emptied read looks exactly like "every range removed" once the cache lost his ranges some other way - with one `eastvac.reset.kept` audit row; a range Davenport truly removed then keeps its review until a range of his shows again, and the scheduler deletes one he knows is gone by hand (build guide §25.4).
  - **Engine keys (generic `eastFeed` feature — any surgeon whose `surgeonRules.<id>.eastFeed.enabled` is true and who has an East code; only Khan today):** `buildContext` inputs `eastVacationRanges { [id]: [{ start, end }] }` (from `east-feed.js eastVacations(rows, code)`, keyed by the roster id resolved from the code) and `eastVacationReviews` (the `east_vacation_reviews` rows: `person_id, start, end, decision`); `ctx.eastVacations[id] = { ranges, vacationDays, clearDays, feedBusyOnHome }`; `diagnostics.eastVacations` in the generator. Ranges for a surgeon without an East feature, an unknown id or an outside surgeon are ignored with a warning. The app-side twins are **person-scoped**: `helpers.reviewStateFor(range, reviews, personId)` and `helpers.derivedEastVacations(ranges, reviews, personId)` consult and list only *that* roster id's rows (the app passes all rows — read-all RLS — for one person's code-resolved ranges; another surgeon's row never decides his range and never appears in `.stale`; with no resolvable person every range is unreviewed and nothing is stale, so the refresh delete is never unscoped). Table + RLS: `docs/SCHEMA-REVIEW.md` (2026-09-23 section).
  - ⟶ **10/14 (Faraz 10/9, Prompt 31 Part A; decisions 10/14): seen by everyone signed in.** Faraz: *"Every East range reviewed 'away', and every range still 'unreviewed', shows to every signed-in role exactly like a Silvis vacation."* So an away / unreviewed range now shows to every signed-in role but the scheduler - a surgeon, the office coordinator, a viewer / follower, an APP - as a plain vacation: the calendar's vacation bar (a dot until 10/21), "Off: Khan" in the day summary and "on vacation" in the open-shifts board, claim and trade reasons, and a read-only line that says "set by the scheduler" (no Edit, no Remove - the office cannot change it) where a Time off list shows other people's vacations - the office coordinator's, a viewer's / follower's, an APP's (a surgeon's own list shows no one else's vacations, as with a Silvis vacation, so another surgeon sees no such line). The scheduler - Khan - keeps the review state (decision 6: the diamond, not a dot, until 10/21; since then "Khan?" in the vacation bar while unreviewed), and sees such ranges as read-only lines with the East marker in his Time off list and in My vacations (decision 10). The word is "vacation": East / Davenport / DSG stay the scheduler's only, and so do the review control, the review marker (the diamond until 10/21, "Khan?" in the vacation bar since), the unreviewed count, the E / O / F / EV badges and the two East cards; *home* ranges show to nobody else. Unchanged: ?public=1 and its share links, print, the calendar feeds, the office digest, the ER export, e-mails and pay (`time_off` only). **One source of truth - nothing is written** (Faraz chose the derived reading): the database's `silvis_derived_vacations()` gives the person and the dates of every away / unreviewed range - no `time_off` row, so no orphan - and the vacation guard reads the same rows (§1 Time off). **The daily server refresh** keeps the cache fresh without anyone opening the app (the in-app *Refresh from Davenport* stays). The engine (`rules.js`, the generator) is unchanged. Status: built and live - the client since 2026.10.18b, the database part (revision x) applied 2026-10-19; the server refresh deployed 2026-10-20 with its daily cron job (its first scheduled run, 2026-10-20 10:30 UTC, observed - its `east.refresh` audit row, `ok` true) - build guide §25; the decisions are §8 item 26.
- **East forecast while Davenport is unpublished** (Faraz 9/21 evening): the Davenport schedule for the next period is not out until the end of 2026. Until it is, the East feed carries a forecast built by running the Davenport generator many times over the next period with the live Davenport inputs; days where Khan is on East call in ≥ 50 % of runs are treated as East-busy for Silvis primary (backup allowed), lower probabilities are a soft penalty, and such days show a “forecast” badge (since 9/25, item E2, only in My schedule and as the day editor's “East forecast NN%” line - the month grid carries no East badge for anyone; since item E3, the same evening, the day editor's East lines, the coverage strip's “forecast-busy as primary” / “East feed through” and Totals' East days column are the scheduler's only; since item E4, 9/26, the open-shifts board and the trade card read an East reason as “not available” and leave out an East soft note such as “East 25%” for everyone but the scheduler, and the two “Couldn't load the East ...” toasts are the scheduler's - display only, the rules are unchanged). When Davenport publishes, the real feed replaces the forecast and a conflict report lists any Silvis day needing a trade. Faraz can also enter his published Silvis days as Davenport constraints when he generates DSG. ⟶ **9/22 (Prompt 12 C): precedence published > override > forecast** — inside Davenport's published coverage the forecast is never consulted (published rows win: a published-free day with a stale forecast is eligible); an `east_overrides` `busy:false` clears a published or forecast-busy day and `busy:true` busies it whatever the feed says (an override for a surgeon whose East feature blocks no role is ignored with a warning); *Refresh from Davenport* deletes the `east_forecast` rows for weeks that are now published (count in the `east.refresh` audit row; "count unknown" when the delete returned no rows, never a confident 0); the East feed card ("Conflicts with the published schedule") and `diagnostics.eastConflicts` list the held Silvis slots the new East data makes ineligible. ⟶ **9/23 (overnight review): the published Nov–Jan schedule rests on the 100-run forecast of 2026-09-22** (`docs/east-forecast-latest.json` = `test/fixtures/east-forecast-2026-09-22.json`, `runs: 100`, period 11/16 → 2/21, 14 forecast weeks; 49 of its days fall inside the preview range, 21 of them listed in `diagnostics.eastForecast`); regenerate at 200 runs when convenient (`scripts/east-forecast.js`, a live Davenport read, run by Faraz) and read the conflict report before trusting any Khan weekday it flips. ⟶ **12/16 (A9, Astra's 12/15 review; Faraz's go 12/16): "published" is a week's own Monday among the published weeks**, not any day between the first and the last published week: a week Davenport skips between two published ones reads as unpublished - its forecast applies (≥ 50 % blocks his primary), `east-unknown` without one, the Davenport app's week lists name Fierce's week there - and neither refresh deletes its forecast rows (they delete the published weeks' rows by their Mondays). Setup > East feed and the refresh name such a week. Before A9 the published coverage was one first-to-last range, so a skipped week read as "no East call" and lost its forecast; there was no such week on 2026-12-16 (60 published weeks, 2025-12-29 → 2027-02-15, none skipped), so nothing changes until Davenport skips one.

### Burchett (s2) — recurring whitelist (primary) + weekends
- Typically available **for primary**: **2nd & 4th Monday** (unless in Jackson County), **1st Tuesday**, **2nd & 4th Wednesday**. Otherwise in DeWitt / Jackson County most days. ⟶ **9/22: backup on any day** (off-site is fine for standby).
- Weekends: available for **backup every weekend incl. Fridays** when not primary; takes primary weekends too.
- Weekend style: **split** with Acton — one takes Fri+Sun, the other Sat. (the ER-panel author's doc shows exactly this: 9/25 Burchett, 9/26 Acton, 9/27 Burchett.)
- **Max 2 consecutive 24-h primary periods.** **Monthly cap 7–8 primary days** ⟶ 9/22: backup days do not count toward it; 7 preferred (soft, every month — `s2.monthlyCap.preferred`), 8 hard — Prompt 12 K reading; see §1 Caps. ⟶ **10/11 (Faraz, Prompt 32): a hard 7** — `s2.monthlyCap = { primary: 7 }`, no soft limit (an own hard cap does not take the group's soft 7); the 9/22 reading (8 hard, 7 preferred) is superseded. Backup days still never count toward it.
- ⟶ **9/22 (Prompt 12 A): the 2-day limit is hard on real primary days** — 12/30, 12/31 and 1/1 are three days even though 12/31 + 1/1 is one holiday unit (no opt-in); any-role (primary or backup) soft limit **3**, a growing penalty beyond it.
- Christmas: prefers to **split it up** (every other day, or 2 on then off).
- October: available 10/6, 10/10, 10/11, 10/12 (backup only), 10/14, 10/26, 10/28. Not available 10/2–10/4, 10/18, 10/23, 10/24, 10/30, 10/31, 11/1. Takes 10/25 (Sun) with Sarkar on 10/24 (Sat).
- ⟶ **9/23 (Burchett email, via Faraz 9/23 morning): backup also on 10/9, 10/15, 10/20, 10/22 — dated backup-only rows** (`s2.explicitBackupOnly["2026-10"]`, source `burchett-email-2026-09-23`; the rows' note stays the importer's `seed: Burchett October list`). The four backups moved to him from Khan (10/9, 10/15), Acton (10/20) and Philip (10/22, over his backup cap there) as **locked manual edits** through `scripts/day-edit.js` (guide §19.1); primaries untouched, 10/15 primary stays open (§8 item 1). ⟶ **9/25: the scheduler filled 10/15 — Burchett primary (locked), Khan back on its backup (§8 item 1).**
- December (can take primary or backup): 12/1, 12/5, 12/6, 12/9, 12/12, 12/13, 12/14, 12/19, 12/20, 12/23, 12/25, 12/26, 12/27, 12/28, 12/30, 12/31, 1/1, 1/2, 1/3. "I don't need all these dates but am able to do them."
- ⟶ **9/23 (Faraz): his December list governs BOTH roles** — his 9/17 email offered "the dates I can take primary call (or
  backup)", so `s2.explicitListMonths` carries `{ month: "2026-12", roles: ["primary", "backup"] }` like November (data
  only; `rules.js` already reads the object form, and the importer keeps an entry as written). He is not placed on a December
  day he did not offer in either role; 12/24 is off the list, so no Christmas-Eve backup either. **The published schedule is
  not regenerated.** The entry invalidates three published backups, all generated and unlocked: **Fri 12/4** (primary Acton),
  **Thu 12/10** (primary Fierce, his derived week) and **Fri 12/18** (primary Khan); his backups on the listed 12/6, 12/19 and
  12/20 stand, as do his primaries (all on the list). Eligible replacements on the published schedule as it stands
  (`eligibility(ctx, day, "backup", id)` with that slot cleared, live rows of 9/23): **12/4 → Khan or Fierce** (Acton holds
  primary, Philip is at his 7-backup December cap and weekend cap, Sarkar is outside her window; Khan already holds the
  12/1, 12/2 and 12/3 backups, so 12/4 would make a 4-day any-role standby run 12/1–12/4 — exactly his `maxConsecutiveAnyRole`
  of 4, no penalty but at the limit; Fierce is the cheaper pick, soft 6 vs Khan's 9); **12/10 → Khan or Acton**
  (Philip at cap, Fierce holds the derived primary, Sarkar outside her window); **12/18 → Acton, Fierce or Sarkar** (Khan
  holds primary, Philip at cap). Faraz reassigns them in the day editor; the rest of December is untouched. Full eligibility table for the three slots, every roster id:
  the December report (history, `docs/HISTORY.md`).
- ⟶ **November (Burchett 9/17 "November Silvis Trauma Call days"; the ER-panel author entered them on 9/22): primary Tue 11/3,
  Sat 11/7, Sun 11/8, Wed 11/11, Fri 11/20, Mon 11/23, Wed 11/25; backup Mon 11/2, Wed 11/4, Fri 11/6, Mon 11/9,
  Sat 11/14, Sun 11/15, Mon 11/16, Wed 11/18.** ⟶ 9/22 evening: backup 11/9, 11/14, 11/15 and 11/16 go to Fierce instead (his derived week, Faraz's call), and **Khan takes Wed 11/25 primary from Burchett this year** — a one-off for 2026, locked, not a rule and not part of the Thanksgiving unit (which stays Thu 11/26 – Sun 11/29); his other entries stand. These match his recurring pattern exactly (1st Tue, 2nd/4th Mon and Wed,
  weekends) but are narrower than it — a whitelist for November (governed month, both roles) and, since the ER-panel author has
  published them, **locked assignments** (§7). He also offered Thanksgiving Day 11/26 with 11/27–28 off and 11/29 —
  superseded by Khan's Thu–Sun unit. Holidays: "every other day or 2-day blocks."
- ⟶ **Faraz 9/22 (final, Prompt 12 T): 11/25 → Khan (2026 only, a locked one-off, not a rule); backup 11/9, 11/14, 11/15,
  11/16 → Fierce (his derived-week rule, Faraz 9/22: it stands moving forward).** Those five entries stay in his list as his
  statement (`s2.explicitAvailable["2026-11"]`, role-keyed: 7 primary + 8 backup dates) but are **not imported as locks**
  (`pendingDeltas`, status applied). Seed keys: `existingAssignments` primary 11/3, 11/7, 11/8, 11/11, 11/20, 11/23 and backup
  11/2, 11/4, 11/6, 11/18 (source `office-er-call-panels-2026-09-22`, locked); `s2.explicitListMonths` gains the object
  entry `{ month: "2026-11", roles: ["primary", "backup"] }`. `rules.js` reads the role scope literally: a plain `'YYYY-MM'`
  entry governs **primary only** (the 9/22 backup rule — his October; his December was one too until 9/23 — see the 9/23 bullet above), an object entry governs **exactly the roles
  it names**, so **November restricts BOTH roles**: he is not generated onto a November day he did not offer, in either role
  (`groupRules.whitelistMonths.roleScope`).
- ⟶ **9/22 evening (Burchett email): weekends in early 2027 he CANNOT work, either role:** **Sat 1/9–Sun 1/10, Sat 1/16–Sun 1/17,
  Fri 2/12–Sun 2/14, Fri 4/9–Sun 4/11.** Exactly as listed — the two January entries are Sat+Sun only, so Fri 1/8 and
  Fri 1/15 are not excluded. ⟶ **Faraz 9/22: "can essentially be considered vacations"** — entered as four `time_off`
  (vacation) ranges for s2, which blocks both roles and the day before each range for primary, exactly like any other
  vacation; source `burchett-email-2026-09-22`. Beyond the current milestone; recorded now for the next generate period.
  ⟶ **10/10: 1/9–1/10 and 1/16–1/17 withdrawn** — Burchett deleted both `time_off` rows himself in the app between 10/4
  and 10/10 (Faraz 10/10: intentional), so both left `s2.timeOff` in the seed and a seed apply does not re-insert them;
  he is available on those days like any other. 2/12–2/14 and 4/9–4/11 stand.
- ⟶ **9/23 (Faraz): vacation Thu 7/22 – Mon 8/2, 2027** — a fifth `time_off` range for s2 (both roles blocked, 7/21 blocks primary, like any vacation; source `burchett-via-faraz-2026-09-23`); no schedule exists for July 2027, so nothing conflicts, and the July 4th unit (7/3–7/5) is clear of it.
- ⟶ **10/1 (Burchett e-mail): his Jackson County days in 2027 - unavailable for primary, backup is fine.** Entered by Cowork on 10/1 as 13 single-day `backup_only` rows, 1/6 - 4/26/2027 (source `setup`; the list is the audit row `availability.add` of 10/1 12:03:17Z). Since Prompt 28 he sees them in his painter as **No primary** and can change them himself. The rows' public note "Jackson County" is a reason in an anon-readable table - §8 item 25.

### Acton (s3) — recurring blacklist (primary)
- **Unavailable for primary on the 2nd & 4th Monday and Wednesday** (outreach in Maquoketa). These align with Burchett's available days — the two are designed to complement each other. ⟶ **9/22: backup on those days is allowed.** ⟶ **Through 12/31/2026 only — see 9/30 below.**
- Avoid (soft, medium): the **Sunday immediately before a 2nd/4th Monday** (morning carryover before Maquoketa; "may not be as much of an issue" with a true handoff). ⟶ **From 1/1/2027 the Sunday before the 2nd Monday only (9/30 below).**
- ⟶ **9/30 (Faraz, relaying Acton — Prompt 23 A): his outreach days change from January 2027.** *"I will be in Maquoketa 2nd
  Monday and 3rd Wednesday. Aledo 2nd and 4th Wednesday. (Previously was doing 2nd/4th Monday)."* So, for **primary**:
  through **12/31/2026** the 2nd/4th Monday and the 2nd/4th Wednesday as before; from **1/1/2027** the **2nd Monday** and the
  **2nd, 3rd and 4th Wednesday** (the 4th Monday opens). Backup stays open on all of them. The Sunday-before-Maquoketa avoid
  follows the Mondays: before the 2nd/4th Monday through 12/31/2026, before the 2nd Monday from 1/1/2027 (soft, medium).
  **Data only — no code:** `rules.js matchesPattern` ANDs a pattern's `start` / `end` with its weekday + `nth` (verified and
  pinned in `test/rules.test.js`, "matchesPattern start / end bound an nth pattern"), so the change is four dated
  `recurringUnavailable` entries — `{ weekday: "Mon", nth: [2, 4], end: "2026-12-31" }`, `{ weekday: "Mon", nth: [2], start:
  "2027-01-01" }`, `{ weekday: "Wed", nth: [2, 4] }`, `{ weekday: "Wed", nth: [3], start: "2027-01-01" }` — and two dated
  `recurringAvoid` entries (`beforeNthMonday [2, 4]` with `end 2026-12-31`; `beforeNthMonday [2]` with `start 2027-01-01`).
  **Live since 9/30** (Cowork, Setup → Rules; read back anon 10/1 01:33Z — the live blob carries exactly these rules and no
  notes); the seed mirrors them with notes (`surgeonRules.s3.recurringUnavailableNote` and the entries' `note`, dropped by
  the importer — the blob is public). The painter's "Go by my rules" words carry the bounds (`helpers.offerRulesWords`: "the
  2/4 Mon until 12/31/2026, the 2 Mon from 1/1/2027, ..."). Setup caveat: the pattern editor keeps `start` / `end` when the
  weekday, the nth list, the weight or the note is edited, but **drops them when the pattern's kind is changed** (it builds a
  new object) and its row label does not show them (its "next 8" preview does) — edit dated entries in *Edit as JSON*.
- ⟶ **No Tuesdays for Acton — hard for primary** (Faraz 9/22 evening, at Acton's request); backup on Tuesdays allowed.
- ⟶ **Seed keys (Prompt 12 X, 9/22 evening):** `surgeonRules.s3.hardNeverWeekdays: ["Tue"]`, `hardNeverWeekdaysRoles: ["primary"]` (the generic W read — `rules.js rdStatic`, reason `hard-never-weekday:Tue`, lifted for a date only by his own dated `available`/primary row; a lock is not a row, so his published Tue 9/22 keeps its holder with the rule in `conflicts`), `hardNeverWeekdaysNote` (dropped by the importer); no `hardNeverWeekdaysReason` key on purpose (⟶ 9/22 late, Prompt 12 AA: a `*Reason` key is dropped like every note-like key now — no category token reaches the blob for anyone); the old `recurringAvoid` Tuesday entry left the seed with its note. Data only — no code change; editable in Setup → Rules (hard never weekdays + roles).
- Time off: **Nov 19–22** and **Nov 25–29**; never on Thanksgiving. Christmas or New Year's is fine (alternating days, like Burchett).
- Weekend style: **split** with Burchett; has also taken full Fri–Sun (10/9–10/11), so max consecutive 3.
- ⟶ **9/22 (Prompt 12 A): max consecutive 3 primary days is hard on real days** (no holiday-unit opt-in); any-role soft limit **4**.
- ⟶ **10/18 (Faraz, at Acton's request — "more than 1 day off between call shifts"): rest between call stretches, soft, both
  roles.** Generate avoids leaving him only one day off between two stretches of call, and may still do it when nobody else
  can reasonably take the slot (a soft `short-rest` penalty, listed in the preview); his own claims and trades are never
  blocked (the board, the claim sheet and the trade card show the note). Primary and backup are both call days. Days in a
  row are ONE stretch (still governed by his max 3 primary / 4 in any role above), and so are the call days of one Fri–Sun
  weekend (his split Fri + Sun with someone else on the Saturday is never a short rest) and of one holiday unit — a unit and
  the weekend it shares a day with too (Christmas 2026 Thu–Fri and Sun 12/27 are one stretch). After a stretch ends, 2 or more
  days off before the next one are preferred. (Not `holidayUnitCountsAsOneDay`, his `false` — that key changes how a run is
  counted, this one only groups days for the rest.) **Seed key:** `surgeonRules.s3.restBetweenStretches = { minDaysOff: 2,
  weight: "medium" }` (+ `restBetweenStretchesNote`, dropped by the importer) — a generic key (any surgeon), editable in Setup →
  Rules → Limits ("Days off between call stretches"); **not live until Faraz enters it there**. My rules says it: "At least
  2 days off between your call stretches, primary or backup ...". The reading and the proof: §8 "Decided by Faraz on 10/18 —
  rest between call stretches", build guide §5.
- October: primary Oct 5, 7, 9, 17, 18, 19, 21, 23; backup Oct 6, 8, 20. Offered to send a full monthly date list like Burchett.
- ⟶ **November (Burchett's 9/17 relay of "the days Acton submitted"; the ER-panel author entered them into the official
  document on 9/22): primary Mon 11/2, Wed 11/4, Fri 11/6, Sat 11/14, Sun 11/15, Mon 11/16, Wed 11/18; backup Tue 11/3,
  Thu 11/5, Tue 11/17.** A whitelist for November (governed month, both roles) ⟶ 9/22 evening: **no longer — preferences,
  whitelist off (Prompt 12 Y, below)** — and, because the ER-panel author has published them, **locked assignments** (§7). 11/14–16 is
  three consecutive primaries (his max).
- ⟶ **Seed keys (Prompt 12 T, 9/22):** `existingAssignments` primary 11/2, 11/4, 11/6, 11/14, 11/15, 11/16, 11/18 and backup
  11/3, 11/5, 11/17 (locked, source `office-er-call-panels-2026-09-22`; one row per day merges the roles — 11/2 = Acton P +
  Burchett B, 11/14 = Acton P + Fierce B); `s3.explicitAvailable["2026-11"]` role-keyed + the object entry
  `{ month: "2026-11", roles: ["primary", "backup"] }` in `explicitListMonths` (both roles governed; his October stays a plain
  entry = primary only). Consequences: **11/18 primary is the day before his 11/19 vacation** — published as submitted, reported
  as a lock violation, never changed; with him locked as **11/5 backup**, **Thu 11/5 primary has no eligible surgeon** (§8 item 13).
- ⟶ **Seed keys (Prompt 12 Y, 9/22 evening — Faraz: his November list is preferences, not a limit; his 9/17 message gave rules,
  never dates, the dates came via Burchett's relay):** `s3.explicitListMonths` = `["2026-10"]` (the November object entry removed)
  and **no** `s3.explicitAvailable["2026-11"]` block — the importer completes a governed month from that key alone
  (`groupRules.whitelistMonths.rule`, `importer.js impSeedSurgeonRules`), so the data-only way to lift the whitelist is to drop the
  block; his relayed days live on as **locks** in `existingAssignments`, not as availability rows (importer: `availability` delete 8
  — the s3 November rows the T import wrote, 5 primary ranges + 3 backup rows). `existingAssignments` **2026-11-05 = Acton primary
  locked, backup open** (source `faraz-2026-09-22-acton-1105`, row note "Acton primary per his recurring rules (Faraz 9/22 evening);
  his relayed 11/5 backup entry superseded"); `pendingDeltas` 11/5 B s3 → open and 11/5 P open → s3 (applied). Burchett's `s2`
  lists are unchanged (his November whitelist stays). Consequences on the seed: **Thu 11/5 = Acton primary 11/4–11/6, a run of 3 =
  his max**, no conflict on the lock; 11/5 backup open to Khan, Philip, Fierce (Burchett: `whitelist-month`, Sarkar: window);
  Thu 11/12 primary opens to him (its backup is Fierce's derived lock, the other role); **Fri 11/13 is Philip's or Khan's** — Acton is out on his max 3
  (11/13 + his locked 11/14–16 = 4), Burchett on his November whitelist, Sarkar outside her window, Fierce in his derived backup week;
  Khan has **no** Davenport shift that week (the live feed's published coverage runs to 11/15; he is OFF at Davenport the week
  of 11/9, so November inside the coverage holds no East-busy day for him — his East days in the coverage are all Sep/Oct:
  9/30, 10/5–10/10, 10/13, 10/20, 10/26 — and the regression's synthetic feed that busies him 11/13–15 is a test fixture, not
  the feed) and a lone Friday costs him only the soft
  `pattern-mismatch:block`; the 9/23 publish placed Philip; the Tuesdays 11/10 and 11/24 stay Philip's alone
  (item X; §8 item 15); 11/19–22 vacation, 11/18 and 11/24 day-before, 2nd/4th Mon/Wed as before. The milestone preview has no open
  slot any more. §8 item 13 answered.
- ~~**No specific monthly cap** (Faraz 9/21)~~ ⟶ **10/11 (Prompt 32): the group's soft limit of 7 primary days a month.**
  `s3.monthlyCap` stays `null`, which since 10/11 means the group default (§1 Caps; until then it meant no cap); no hard cap
  of his own. His October and November 2026, already over 7 when they were published, stay as published; Totals flags both
  months over 7. No target stated (the equal share, §6).

### Philip (s4) — whitelist of weeks (primary)
- In **Aledo the 1st and 3rd Wednesday** of each month **and the Friday of that 3rd week**; tries to avoid Silvis *primary* those whole weeks (strong soft). ⟶ **9/22: backup on any day, Aledo weeks included.**
- **Hard (primary):** not primary the **day before an Aledo day** (Tue before a 1st/3rd Wed; Thu before the 3rd-week Fri) — he leaves before 7 AM, i.e. before the shift ends, and would dump late non-emergent work on the next person. ⟶ **9/22 (Faraz, Prompt 12 H): under the open-backup rule this stays PRIMARY-only — a standby backup the day before an Aledo day is acceptable** (seed `groupRules.dayBeforeRules.aledoDayBeforeRoles = ["primary"]`; the hand schedule itself had him backup 10/22 before Aledo Friday 10/23).
- Weeks he could be primary or backup (week-of Monday): 11/9, 11/23, 12/7, 12/21, 12/28, 1/11, 1/25, 2/8, 2/22, 3/8, 3/22, 3/29, 4/12, 4/26, 5/10, 5/24, (6/7 tentative vacation), 6/21, 6/28. He does **not** want all of them. ⟶ **B10 (9/23), periods as of 9/24: his 2027 weeks — Jan 2027 (1/11, 1/25) and Feb–Apr 2027 (2/8, 2/22, 3/8, 3/22, 3/29, 4/12, 4/26) — stay a rule** — `surgeonRules.s4.availableWeeks` (primary-only `outside-available-weeks` off them, backup open) — **until he paints those periods himself** (since 10/18 in preferred mode not even then — below): neither Jan 2027 (freeze 11/23) nor Feb 2027 – Apr 2027 (2/1 – 5/2, freeze 12/21) has an offer of his or a mode, so he is *not started* there and the weeks list governs; the first period read them as `either` offers under `exhaustive` (§8 item 15 / item 20), which is the pattern he should not repeat — paint, or be set `preferred`. ⟶ **9/30:** Jan 2027 – Jun 2027 is one period (freeze 11/23; the live fold applied 10/1 04:33Z): his weeks 1/11 – 6/28 all fall inside it and stay a rule there. ⟶ **11/22 (Faraz, Prompt 36):** the period is cut back to Jan 2027 – Apr 2027 (§1 Period row; it ends Sun 4/4): his weeks 1/11 – 3/29 fall inside it, the last one whole; the rest of the list, from the week of 4/12, lies outside every period until the next one is created. The list is his rule either way. ⟶ **10/18 (Faraz, "List always stands"):** they stay his rule even after he paints that period in **preferred** mode (his default there — the period's `offer_modes` does not name him): painting only adds days, and a claim or trade of his is not blocked by them (taking a slot himself counts as painting it); only under "only these days" are they set aside, where `not-offered` governs (§8). Before 10/18, once he painted any day of the period `availableWeeks` stopped applying inside it.
- ⟶ **9/23 (audit RG-7): his weeks list runs through the week of 2027-06-28; from 2027-07-05 on he is primary-ineligible everywhere (`outside-available-weeks`) until he supplies more weeks — backup stays open**, and `buildContext` warns (Generate panel, diagnostics) whenever a range runs past any surgeon's last listed week (§8 item 19).
- **No more than one major holiday** (Thanksgiving / Christmas / New Year). **Prefers not a full week at a time.**
- Backup cap (stated for October, treat as monthly): **≤ 7 days and ≤ 1 weekend** of backup — an explicit backup cap, so it survives the 9/22 "backup doesn't count" rule. ~~The group default primary cap (8) applies to his primary days.~~ ⟶ **10/11 (Prompt 32):** he has no cap key, so the group default applies to his primary days — since 10/11 the **soft limit of 7 primary days a month**, no hard cap (it was a hard 8). Whether he wants a number of his own stays open (§8 item 5). His backup cap is unchanged.
- Weekend style: **block**; in practice Thu–Sun (10/29–11/1), so max consecutive 4.
- ⟶ **9/22 (Prompt 12 A): max consecutive 4 primary days is hard on real days**; any-role soft limit **4** with the long-run penalty — this is how "prefers not a full week" is implemented (review item E: 12/22 P, 12/24–25 B, 12/26–29 P is now penalised).
- October: **cannot 10/15** (hard). Primary 10/8, 10/13, 10/16, 10/27, 10/29–11/1. Backup: not 10/15, 10/7, 10/21, 10/23.

### Fierce (s5) — derived East weeks + a weekday pattern the rest of the time
- Takes East call **one week at a time**, alternating between East primary weeks and East backup weeks.
- **East primary week → Silvis BACKUP every day, Mon–Sun.** **East backup week → Silvis PRIMARY every day, Mon–Sun, 24/7.** These are hard pre-assignments (locks) generated from the East feed, never rebalanced. (His own words: "week I am primary at East I cover backup Silvis; week primary at Silvis cover backup East.")
- Source of truth: Davenport `schedule_weeks` rows — `isBackup: true` = Fierce is East primary; `isFierceBackup: true` = Fierce is East backup. **Live-verified 9/21** (Davenport is published through the week of 11/9): East primary weeks **9/28** and **11/9**; East backup week **10/12**. (The Davenport config's `MAY_AUG_FIERCE_*` constants are stale — never use them.) The rule reproduces what the group already did by hand: the ER-panel author's doc has him as Silvis backup all of 9/28–10/4, and Burchett has him primary on 10/12.
- For October the rule is **not** applied retroactively — 10/12 is a single locked day (Faraz 9/21). From November on it is: Silvis **backup 11/9–11/15**. **Faraz 9/21 (evening): East primary week 11/9; East backup weeks 10/12 and 12/7** — so Silvis **primary 12/7–12/13**, carried by `surgeonRules.s5.eastFeed.statedWeeks.eastBackup` (Setup → Rules → Fierce → stated East weeks) until the Davenport rows exist — **not** an `east_overrides` row (that table is empty as of 9/23; the preview and the 9/23 publish derive the week from `statedWeeks`).
- ⟶ **9/22 (Prompt 12 T; Faraz's final word ~15:25): "The original Fierce plan should stand — that rule of his will follow
  moving forward. Primary at East for Fierce = Silvis backup. Silvis primary = East backup."** His derivation rule is
  **authoritative** for his derived weeks: **Silvis BACKUP 11/9–11/16** as explicit locked rows (source
  `fierce-2026-09-22-backup-week`; since 9/26 their public row notes say only who and which days, §7) — 11/9–11/15
  coincide with the derived week (same-holder locks that confirm it) and
  **Mon 11/16 is Faraz's explicit decision** (~15:35: "11/16 stays Fierce — that was my decision, not an inference"; an ordinary
  import lock outside any derived week). The ER-panel author's Burchett backup entries on 11/9, 11/14, 11/15, 11/16 are superseded
  (`pendingDeltas`). **Import side:** an ER-panel/email entry that collides with one of his derived weeks is dropped with a
  `pendingDelta` note, never imported as a lock. **Engine side (general rule, unchanged for genuine overrides):** an explicit
  published / import / manual / claimed row beats a derived-week lock — the generator keeps the explicit row, lists the day in
  `diagnostics.derivedYields` (`{ day, role, derivedId, holderId, holderRole, holderSource }`) with ONE warning per derived week
  ("derived week <monday> (<name> Silvis <role>) yields to published entries on <days>"), and lists a day whose explicit holder
  IS the derived surgeon in `diagnostics.derivedConfirmed`. A derived week is *whole* when every day is the derived lock, a
  same-holder explicit lock, or a listed yield. After this amendment November shows **no yield** (`derivedConfirmed` = 11/9–11/15,
  holder Fierce).
- ⟶ **9/22 (Prompt 12 C) — conflict report:** when a refresh adds or moves a derived week, the East feed card ("Conflicts with the
  published schedule") and `diagnostics.eastConflicts` list every held Silvis slot the new East data makes ineligible: someone else
  in his derived slot (`derived-lock-held`), Fierce held in the other role of his derived week (`derived-lock`, plus `east-busy` for a
  primary in an East primary week), and — for a week that is no longer derived — his primary rows that now fall under his weekday
  pattern (`weekday-pattern`, `weekend-block-only`; a full Fri+Sat+Sun block is fine; only from his `deriveFrom` 11/2 on — the single
  locked 10/12 is never listed). A former derived week where he holds **backup**
  raises nothing (backup is open to him every day); the day editor's "East week -> Silvis <role> (derived)" line (the scheduler's only since item E3, 9/25), Setup > East feed's derived-weeks list (the month grid's E badge came off on 9/25, item E2) and `diagnostics.derivedYields` cover it. Locked rows
  are listed too; the report never edits the schedule — open the day to trade or reassign.
- ⟶ **11/11 (Prompt 34, Faraz's decision): for the weeks Davenport has not published, his weeks come from the Davenport (DSG)
  app's two lists.** That app keeps two lists of Mondays in its setup — `backupMondays` (Fierce East primary → Silvis
  **backup** all week) and `fierceBackup` (Fierce East backup → Silvis **primary** all week) — and stamps `isBackup` /
  `isFierceBackup` on a week from them when the week is generated; a Monday on a list with no published week is that app's own
  pending mark. Both refreshes (Setup → East feed → Refresh from Davenport, and the daily server refresh) take the two lists
  from the Davenport setup row they already read (GET only, no request added), keep the valid Mondays (anything else is
  dropped and named in the refresh's warning) and cache them in the East feed cache (the `east_feed` payload of the weeks the
  refresh writes, `data.eastLists`); nothing else of that row is cached, and Generate, the day editor and the rules read the
  cache, never Davenport. **Precedence: a published Davenport week (flagged or not) → the DSG lists → Setup's stated weeks**
  (`statedWeeks` stays as the manual override for a week the lists do not name); `deriveFrom` (11/2/2026) still applies.
  **The read guard:** a missing key, a non-list, or a list that lost an upcoming week Davenport has not
  published — unless that list still holds every week Davenport has published with that flag — keeps **both** cached lists
  as they are, and the refresh reports NOT OK (never read as "no Fierce weeks"); so does an **empty** list while a published
  week carries its flag, even when nothing is cached yet; a lost week that Davenport has published is
  no loss (the published row decides). The published weeks that count are the ones the refresh has just read or re-read in
  the last three and a half days (84 hours; §8 item 29 (c)). Setup → East feed lists his upcoming derived weeks with each one's source (published /
  DSG list / stated), when the lists were last read, and two warnings: a Monday in both lists (read as East primary = Silvis
  backup, the reading of a published week carrying both flags) and a listed week whose stated role differs (the list stands).
  **As read 11/11:** 2027 East backup weeks (Silvis primary) 2/1, 3/29, 5/24, 9/13, 11/1; East primary weeks (Silvis backup)
  1/4, 2/22, 4/19, 6/21, 7/19, 8/30, 11/29 — 1/4 and 2/1 already published by Davenport (through the week of 2/15/2027), the
  rest from the lists. §8 item 29 has the readings taken.
- ⟶ **11/11 (Faraz, on the Jan–Jun 2027 preview): "Give Fierce Memorial Day."** His primary week of 5/24/2027 ends Sunday
  5/30; the Memorial Day unit runs Sat 5/29 – Mon 5/31. The lock put him on the unit's Saturday and Sunday, the unit keeps one
  primary through all its days, and his own limit of 7 consecutive primary days refused him the Monday — a slot nobody could
  hold, left open. **Rule (general, read once when the rules are built): a holiday unit with a day in a derived week belongs
  to the derived surgeon in that role on all its days** — the unit's days outside the week become derived days (locks; caps
  and run limits do not apply to a derived lock), so he holds 5/24 – 5/31, eight days, and a ninth day in a row is still
  refused. It is the yearly holiday plan's reading since 9/30 (§5 item 5), now the generator's too. It holds for both roles
  and both edges of a week (his backup week of 8/30/2027 keeps Labor Day Monday 9/6 as backup; a week that starts on a
  holiday Monday takes the unit's weekend before it), never before his `deriveFrom`, and an explicit locked row still beats
  it day by day (the yield rule above). **And only while the unit is his:** when the unit's days inside his week are all held
  by someone else (a hand lock, a trade, a published row), the unit is that holder's and the day it would have added is not
  his: it follows the unit's one holder, as before 11/11 — or is left open, with reasons, when that holder cannot take it (a
  vacation of his own, a limit). When only some of those days are someone else's the added day stays his, and a lock of his
  on it stands whatever the rest holds — the unit is then split, and the warning says so (settle it by hand).
  `diagnostics.derivedUnitDays` and the generator's warnings name the added days and what became of each. Data:
  `groupRules.eastFeed.derivedWeeks.keepHolidayUnit` (on unless exactly `false`).
- ⟶ **11/11 (Faraz, on the same preview): "Don't put him on if he has a vacation listed."** His primary week of 3/29/2027
  ran into a vacation of his. **Rule (general): a derived lock yields on a day of the derived surgeon's own vacation**,
  and that day is filled like any other day; a holiday unit yields whole (a vacation day on any of its days, the lock
  yields on all of them, so the unit goes to one other surgeon). Before, the lock placed him over the vacation and the
  preview listed five lock violations. `diagnostics.derivedVacationYields` and one warning per week name the days; the
  holiday plan reads the same (§5 item 5). Data: `groupRules.eastFeed.derivedWeeks.yieldToVacation` (on unless exactly
  `false`).
- ⟶ **11/12 (Faraz): the day before a vacation does not move a derived week.** He moved that vacation to start the Monday
  after the week of 3/29 ("he can be primary at Silvis that week now"), and Sunday 4/4, the day before it, stays his. The
  11/11 build had read "a vacation listed" with the vacation's trailing edge (§1: no primary the day before a vacation), so
  it still took that Sunday off him - and before the move, the Wednesday before the vacation's first day. **Rule (general):
  a derived lock yields on the vacation's own days (a holiday unit whole) and never on the day before one; there the lock
  stands.** The day-before
  rule itself is unchanged for everyone and for every other day of his, and on that day it still names itself: a Generate
  keeps him there, lists the day under Lock violations ("vacation starts the next morning") and adds one line saying his
  derived week keeps him on it. A holiday unit whose last day is the day before his vacation stays his too (the yearly
  holiday plan names him for it, with a warning). **What follows for that vacation:** once the week is published he is on
  call the day before it, so the on-call guard of §1 (the app's check and the database's, which count the day before for
  primary) refuses a later edit of that vacation that keeps its first day or moves it earlier - a new end date included:
  the guard looks at the new range and at the day before its new first day - and nobody else can take a derived day in a
  trade; the scheduler changes that day by hand first (the day editor), then the vacation can be edited. Moving the
  first day later, and deleting the vacation, are not refused. Data: `groupRules.eastFeed.derivedWeeks.yieldDayBefore` — off unless
  exactly `true`, which brings back the 11/11 reading (the day before yields too, for a trailing-edge role).
- ⟶ **11/12 (Faraz): his initials show on his East weeks before the schedule is made.** He asked to put his derived days
  in as locks ahead of time, so that they are already marked out when the next schedule is in place. Generate does that
  by itself - every derived day comes out as a locked row with his name - and locks written months ahead would stop
  following the Davenport lists and leave the other role of those days OPEN and claimable. Chosen instead: the app
  **shows** his name on those days and writes nothing - a hollow, dotted pill on the calendar where the slot read OPEN,
  his name with "held" in the day summary a tap away (the scheduler's own day editor keeps OPEN - it edits the row) and
  "<name> (held)" on the offer painter's P / B line - for everyone signed in (not on
  the public page, the share page, the calendar feeds, My schedule or the next-call line, which show the published
  schedule only). Until Generate writes the row the slot is still open in the schedule, nobody else can take it (as
  before), and the display follows the lists as they change - which, until the server function v3 was deployed
  (2026-11-30), meant the names on the weeks Davenport has not published disappeared each morning at 10:30 UTC and came
  back with the next press of Refresh from Davenport. A missing name never means Generate will not put him there (a slot somebody already holds
  shows that holder). Build guide §26.8.
- **Outside those weeks he is in the pool and can be primary**, under his weekday pattern (via Faraz, 9/21):

  | Day | Where he is | Silvis eligibility |
  |---|---|---|
  | Mon | East (Davenport) | **backup only** — he must be on site at Silvis when primary (Faraz 9/21) |
  | Tue | Clinton all day | no primary; ⟶ 9/22 backup OK |
  | Wed | Office Clinton/Silvis | **preferred** primary — "good day to be on call" |
  | Thu | Clinton all day | no primary; ⟶ 9/22 backup OK |
  | Fri | Clinton or Dubuque (rotates) | primary only as the start of a **Fri+Sat+Sun block** — never a standalone Friday; ⟶ 9/22 backup OK |
  | Sat / Sun | — | primary as part of his Fri+Sat+Sun block (Faraz 9/21: "his Sat/Sun will run with his Fri"); backup any day |

- ⟶ **9/22 late (Prompt 12 AA review) — open ruling for Faraz:** the "Where he is" column above is also in the anon-readable blob as `surgeonRules.s5.outsideDerivedWeeks.weekdayPattern.<day>.where` ("Clinton all day", "Office Clinton/Silvis", "Clinton or Dubuque (rotates)", "East (Davenport)") because Setup → Rules has a *Where* column for it; no engine code reads it — the rule is the primary/backup flags per weekday, the location is why. Under "no reasons, only the rule" it is the one prose field of his rules left in the blob. **Left as is pending his one-word ruling:** *strict* → the seed key becomes `whereNote` (dropped), the Setup column is retired; *keep* → this line becomes the stated exception. His `statedPreferenceNotARule` sentence (the "ideal" bullet two lines down) already moved to a Note key (`statedPreferenceNotARuleNote`, dropped) — it never was a rule.
- **Cap: up to 14 primary call days per month**, counting Silvis primary days and his East primary week (from the feed) ⟶ 9/22: backup days (either site) do not count. ⟶ **10/11 (Prompt 32): unchanged** — his own hard 14 (`s5.monthlyCap = { primary: 14, countsEastDays: true }`), no soft limit (an own hard cap does not take the group's soft 7). His East days count toward this cap only, never toward the weighted load (§1 Shift accounting).
- He described an ideal of East week → following week Silvis → ~10 days with no call. **Not a rule** (Faraz 9/21): no penalty, no Davenport-side alignment; recorded only as his stated preference.
- Max consecutive 7 (his derived weeks). Weekend style **block** (Fri–Sun).
- ⟶ **9/22 (Prompt 12 A): 7 is hard on real primary days**; any-role soft limit **7**.

### Sarkar (s6) — monthly windows only
- ⟶ **Faraz 10/29 (Prompt 33): no Friday call — her windows end on THURSDAY (Nov 16–19, Dec 14–17, Jan 11–14), and she is
  on call Monday to Thursday of a window week: primary on most of those days, backup on the rest.** Her rules since 10/29:
  `availableWindows` [1–3] end on Thursday (October's past window stays), `daysPerWindowWeek.target` **3** (`countsBackup`
  false), `preferAlternateDays` and `maxConsecutiveAnyRole` **removed** (consecutive window days are her pattern now);
  `maxConsecutiveDays` 2 stays hard. Her two weeks: **November** Mon 11/16 P, Tue 11/17 P, Wed 11/18 B, Thu 11/19 P (three
  primaries); **December** Mon 12/14 B, Tue 12/15 P, Wed 12/16 P, Thu 12/17 B — Khan gave her his traded 12/16 primary, so the
  Thursday primary went to Acton (the only surgeon eligible that day), who gives her the 12/14 backup, and Burchett kept the
  12/14 primary. December's two primaries are one under her target of 3 by that choice: Generate's diagnostics read that
  week as under its target, as expected. §8 item 28 has the details; the bullets below are the 9/22 record (superseded where
  they say Mon–Fri, a window Friday, every other day, the target 2 or the any-role soft limit 2; the hard limit of 2
  consecutive primary days stands).
- Available **only** inside windows supplied by administration. ⟶ **9/22 evening (the clinic manager, after
  meeting Dr. Sarkar): the weeks are Oct 19–23, Nov 16–20, Dec 14–18, Jan 11–15 — Mon–Fri.** (Earlier, via the administrator
  and Burchett's 9/17 plan: Oct 19–24, Nov 16–21, Jan 11–16 with Saturdays. The Saturdays are no longer stated; see §7
  for what that does to 10/24.)
- ⟶ **9/22 evening: she starts with 2 primary days per window week** ("open to adding more days but wants to see how
  call goes first and then reassess"). This supersedes the 9/22 daytime "3–4 days". Primary days count; backup days do
  not. (⟶ 3 since 10/29, Faraz - the first bullet.)
- ⟶ **Faraz 9/22 evening: none of Sarkar's rules are hard and fast at this point — "she will adjust once she gets here
  because she will need to."** So: the **2 days is a SOFT target** (`daysPerWindowWeek` target 2, no hard min/max — a
  week with 1 or 3 is a warning in diagnostics, not a violation; ⟶ the target is 3 since 10/29, still soft); every-other-day
  is a soft preference (⟶ removed 10/29); the only hard
  facts are her **windows** (she is physically here only those weeks) and the group-wide vacation/lock rules. Keep all
  of it as data in Setup → Rules so it can be tightened after her first window.
- **Mainly every other day when possible** (soft). **A Friday may be taken as a standalone day, separate from
  Saturday/Sunday**; a Saturday standalone is fine if it is ever inside a window again; no Fri–Sun block (soft, strong);
  Sunday is never inside a window. Backup on her remaining window days is allowed but not required. (⟶ 10/29: no
  every-other-day preference and no Friday - her windows end on Thursday; the first bullet.)
- Her target is her window-week days, not an equal share. A handoff partner the next morning is a diagnostics check.
- ⟶ **Seed keys (Prompt 12 N, 9/22 evening; ⟶ since 10/29 the target is 3 and `preferAlternateDays` is gone - the first
  bullet):** `daysPerWindowWeek.target` = 2 (soft; a primary placement that keeps her **at or under** the target earns the bonus `window-week-below-target`, every day over it costs `window-week-over-target`; `countsBackup: false` = primary days only; the old `min`/`max` keys are ignored with a warning), `preferAlternateDays: true` (soft `consecutive-primary`), `weekendBlockPenalty: "strong"` (soft, on any multi-day block or split membership), `weekendStyle: "daily"` (a window Friday is a standalone day; `saturday-only` is legacy), `handoffPartnerRequired: true` = diagnostic only (`diagnostics.handoffGaps`); no `hardNeverWeekdays` — `availableWindows` is her only hard rule; her monthly primary target = target × window weeks in the month (`diagnostics.impliedTargets…windowTarget`, `diagnostics.windowWeeks`).
- ⟶ **9/22 (Prompt 12 A): max 2 consecutive primary days is hard on real days**; any-role soft limit **2** (⟶ removed
  10/29, Faraz - see the first bullet).
- ⟶ **Monthly cap (10/11, Prompt 32):** no cap key — the group default, the **soft limit of 7 primary days a month** (a hard 8
  until 10/11); her window-week target keeps her well below it.

## 4. Weekend unit — how the styles combine

The generator treats Fri/Sat/Sun as one unit and chooses a pattern per weekend:

1. **Block** — one surgeon Fri+Sat+Sun (Khan (his backup weekends; as primary, Fri–Sun is legal but earns no bonus since 9/30), Philip, Fierce — for Fierce this is the *only* way he takes a Friday). ⟶ **11/22 (Prompt 37):** with a surgeon's East-day switch on, a BACKUP holding of his that consists only of his own East call days carries no style term in any pattern - the split's side, a daily day, a one-day unit (§3 Khan); a holding with a day that is not one keeps its term.
2. **Split** — one surgeon Fri+Sun, another Sat (Acton/Burchett pair; also valid for any two surgeons who both accept split). Keeps each under the 2-consecutive limit. Sarkar is offered in a split or block only under her `weekendBlockPenalty` (strong soft, 9/22 evening); with Mon–Fri windows she holds no Saturday or Sunday anyway (⟶ since 10/29 her windows end on Thursday: no Friday either).
3. **Daily** — three independent days; fallback only — except for Sarkar (`weekendStyle: "daily"`), for whom a window Friday is a standalone day, the normal pattern (9/22 evening); no window carries a Saturday or Sunday now (⟶ and since 10/29 no Friday: her windows end on Thursday).
4. **Friday** (Prompt 23, 9/30) — one surgeon takes the **Friday alone** and the **Saturday–Sunday is its own reduced unit**: a two-day block by one surgeon, or two daily days (with the daily-pattern penalty). Primary only, on a whole weekend, and only when the Friday holder or the Sat–Sun block holder carries `standaloneFriday` (Khan today): Khan's Friday alone beside someone else's Sat–Sun, or someone else's Friday beside Khan's Sat–Sun pair (two daily days go only beside his Friday). Costs: Khan's lone Friday has no style penalty (it is his shape; it earns his weekday bonus) and his Sat–Sun pair no mismatch. Anyone else's two-day block pays his style's mismatch (+3) — a **block-style holder too** (Philip: his style wants the Friday as well; ⟶ *review 10/1: the unit choice used to charge him nothing while the per-day check and the diagnostics flagged the mismatch*), a split-style holder (Acton, Burchett) +3. Anyone else's lone Friday beside Khan's pair costs his style's daily-member penalty: 0 for Sarkar's window Fridays (daily style; ⟶ none from November since 10/29 - her windows end on Thursday), +3 for a block- or split-style Friday. **Fierce never takes one** — his Friday, Saturday and Sunday outside his derived weeks are block-only (`weekend-block-only`), so neither a lone Friday nor a Sat–Sun pair is open to him. With nobody carrying the key, no `friday` pattern exists at all.

Backup for the weekend is filled with the same unit logic after primary. A surgeon's `weekendStyle` is a preference; the hard constraints (availability, caps, max consecutive) always win.

## 5. Holidays — same set as Davenport, but as primary + backup units

Silvis uses the **same six holidays as the DSG app** (major: New Year's, Thanksgiving, Christmas; minor: Memorial Day,
July 4th, Labor Day), but the Davenport "surgeon A on the day, surgeon B the night before" convention does not carry
over. Instead each holiday is a **unit of one or more days with one primary and one backup who both stick through the
whole unit** (Faraz 9/21: "that person will probably stick through for each eve, day"). A holiday unit takes precedence
over any weekend unit it overlaps; the leftover weekend days form a reduced weekend unit.

⟶ **Confirmed 9/22 evening (Faraz): the minor holidays are July 4, Labor Day and Memorial Day** — the tiers in the
table below stand as the rule. ⟶ **9/22 evening (Faraz): a minor holiday that falls on a Monday absorbs the weekend
before it** — the unit is **Sat–Mon** (one primary + one backup through all three days); the Friday stays a standalone
weekend day (the reduced weekend unit). So Memorial Day 2027 = Sat 5/29 – Mon 5/31 and Labor Day 2027 = Sat 9/4 – Mon 9/6.
July 4 is its own day when its observed day is not a Monday (2028: Tue 7/4). Day membership stays **editable per year in Setup**.
⟶ **Decided 9/22 late (Faraz, Prompt 12 AC): Thanksgiving is Thu–Sun every year** (2027: Thu 11/25 – Sun 11/28, the
same shape as 2026), **and July 4 uses its observed day** — July 4, 2027 falls on a Sunday and is observed Monday 7/5,
so the unit is **Sat 7/3 – Mon 7/5** under the Monday-absorbs-the-weekend rule (Fri 7/2 is the reduced weekend unit).
A Saturday July 4 is observed on the Friday; the builder default for that shape is the Friday alone (next: 2037), which
nobody has decided yet — the one point still open. Data only (`holidays.units["2027"]`), editable in Setup; the
per-year builder follows the same shapes for Add year.
Seed keys (Prompt 12 U): `groupRules.holidays.mondayMinorAbsorbsWeekend` (true) — read by the per-year unit builder (`helpers.defaultHolidayUnits`) that Setup's Add year pre-fills; stored days stay authoritative and editable in Setup **until the next seed re-import** (`scripts/import-seed.js --apply` replaces `blob.holidays` from the seed wholesale — mirror Setup holiday edits into `docs/silvis-seed.json` before re-importing, or stop re-importing the blob after go-live); 2026 left as built.

⟶ **9/22 evening — standing East rule: Khan is on Davenport call every Christmas Eve and Christmas Day.** That is
treated like a published East busy day every year, independent of the feed and the forecast: Khan is never Silvis
**primary** on 12/24 or 12/25 (so never the Christmas unit's primary); backup on those days follows his normal
East-day rule (allowed).
Seed key (Prompt 12 V): `surgeonRules.s1.eastStanding` (generic — any surgeon, an `MM-DD` list per named entry; seed/blob data, no Setup field yet) — read by `rules.js` as a published busy day in every year (`east-busy`, primary only for Khan, ahead of the forecast and of the coverage), so `holidayUnitCandidates` never lists him for the Christmas primary; `diagnostics.eastStandingDays` lists the concrete days of a run. Same gate as busy days (`eastFeed.enabled` blocking a role; otherwise a warning). Not counted in the Totals "East days" column until the feed carries the day. A one-year exception is a manual edit with the visible warning.

| Holiday | Tier | 2026 unit days | Notes |
|---|---|---|---|
| Memorial Day | minor | Mon 5/25 (past) | 2027: **Sat 5/29 – Mon 5/31** (Monday absorbs the weekend) |
| July 4th | minor | Sat 7/4 (past) | 2027: **Sat 7/3 – Mon 7/5** (Sunday holiday observed Monday 7/5; the Monday absorbs the weekend — Faraz 9/22 late, Prompt 12 AC); 2028: Tue 7/4 alone |
| Labor Day | minor | Mon 9/7 (past) | 2027: **Sat 9/4 – Mon 9/6** (Monday absorbs the weekend) |
| Thanksgiving | major | **Thu 11/26 – Sun 11/29 (one unit; Khan primary — Faraz 9/21, confirmed by Faraz 9/22 evening; Prompt 12 Z)** | Acton never (opted out); Philip ≤ 1 major; backup: anyone not opted out. 2027: **Thu 11/25 – Sun 11/28** (Thu–Sun every year — Faraz 9/22 late, Prompt 12 AC) |
| Christmas | major | Thu 12/24 + Fri 12/25 | Eve + Day as one unit; **Khan never primary (East, every year)**; ⟶ 9/30: **Khan never backup either** (`holidaysOff`, default taken — Faraz to confirm; the holiday plan below); Burchett available 12/25–28 |
| New Year's | major | Thu 12/31 + Fri 1/1/2027 | Eve + Day as one unit; Burchett available 12/30–1/3 |

**The day rules are not for holidays (Faraz 9/21 evening).** On a holiday-unit day the weekday-pattern rules do not apply — not Khan's Tue/Thu or Mon/Wed-only, not Burchett's recurring whitelist, not Acton's 2nd/4th Monday and Wednesday, not Fierce's Clinton days or Monday-backup-only, not Philip's Aledo weekday rules — for primary or backup. **Anyone can be backup (or primary) on a holiday unless they explicitly want that holiday off** (Acton: Thanksgiving). Still enforced on holidays: vacations, East call days and the East forecast, Fierce's derived-week locks, Sarkar's windows, monthly caps, Philip's one-major-holiday limit and, since 9/22, every explicit dated list (a governed month's list, Philip's listed weeks — see the small-items note below). ⟶ 9/22 (Prompt 12 A): a holiday unit counts as one day for the consecutive limits **only for a surgeon who opted in** (`surgeonRules.<id>.holidayUnitCountsAsOneDay` — Khan); everyone else counts real days. Encoded as `groupRules.holidays` plus per-surgeon `holidayRules.holidaysOff` in the seed. ⟶ 9/22 (Prompt 12 small items): an **EXPLICIT dated list is never waived** — a governed month's list (`whitelist-month`) and Philip's weeks list (`outside-available-weeks`) stay hard on a holiday-unit day (Burchett's December list omits 12/24 on purpose, so he cannot hold the Christmas unit, and his both-role November list keeps him off Thanksgiving backup; Philip is not a Memorial Day 2027 primary candidate: Sat 5/29 and Sun 5/30 fall in his listed week of Mon 5/24, but Mon 5/31 does not, and a holiday unit needs every day clear); only the recurring weekday patterns above are waived. ⟶ 10/1 (Prompt 25 review): **the yearly holiday plan's accepted units are the one exception** — the planner (below, rule 1) does not consult windows, dated lists, caps or run limits, so an accepted unit can stand where this paragraph would refuse the holder; the engine keeps such a unit as a lock and Generate lists it as a lock violation (see *After Accept* below).

Burchett's stated Christmas preference ("2 days on then off") is satisfied by the two-day unit. Holiday fairness is
tracked separately from shift counts: major and minor counts per surgeon, lifetime, tenure-normalized — the same idea
as the Davenport holiday pools.

**⟶ 9/30 — the yearly holiday plan (Prompt 25, Faraz: "copy Davenport's split of major and minor holidays"; "the
generator makes most of the decisions").** `helpers.js` `planHolidays` proposes one primary and one backup for every
holiday unit of a year, the whole year at once. It is a proposal only: nothing is locked or published by it — **only
the scheduler's Accept in Setup → Holidays locks a plan** (Prompt 25 steps 3–5, built 10/1; the flow is below the rules).
The rules (data in `groupRules.holidayPlan`, with code defaults `HOLIDAY_PLAN_DEFAULTS` — the seed's block equals them):

1. **Pool: every active roster surgeon** — Sarkar included ("in for all rotations"); an outside surgeon never. **To the
   planner** a plan assignment counts as the surgeon's **own availability for those days**: windows, weekday
   patterns, dated lists, offers, caps and run limits are not consulted. What still refuses (the rules engine's words):
   vacations (`time-off`, and `day-before-vacation` for primary), East busy days for the roles his East feature blocks
   (the feed, an override, `eastStanding`, the forecast at or over `groupRules.eastFeed.forecast.busyThreshold` outside
   the published coverage and never on a day of a *home* Davenport vacation range — as the engine), `holidaysOff`,
   `backupOptOut`, `maxMajorHolidays` and the derived East week (5 below). **Once accepted, the rows are ordinary locks
   to the rules engine and the generator — not the holder's availability:** Generate lists a waived rule as a lock
   violation and keeps the unit, and a trade of a plan unit still faces windows, dated lists (except for a receiver
   submitted for that period — 10/18, §8), caps and run limits (*After Accept* below; whether the engine should read an accepted row as availability is §8 item 24 (d)).
2. **The tiers split as at Davenport:** major = New Year's, Thanksgiving, Christmas; minor = Memorial Day, July 4th,
   Labor Day (each unit's `tier`). Each unit has a primary and a backup, so a tier has six slots a year. **With six in
   the pool everyone holds exactly one major and one minor.** With fewer, the extra slots are **backups**, to the lowest
   lifetime load (units held in either role ÷ units eligible, in that tier); with more, the highest load sits the tier out.
3. **Primary in one tier, backup in the other** within a year, where the pool allows (`alternateTiers`; otherwise the plan
   names who could not alternate). **Across years the primaries go to the lowest lifetime primary rate** — units held
   as primary ÷ units eligible, per tier, Davenport's tenure-normalized `holidayRate` (eligible = the recorded units of
   the tier dated within the surgeon's `activeFrom` / `activeTo`; zero eligible reads 0, never NaN). Because alternation
   ties the two tiers together (a major primary is a minor backup), the plan picks the primaries by the lowest primary
   rate **summed across both tiers** — so one tier can get a primary whose rate in that tier is higher than a colleague's
   who is primary in the other.
4. **Nobody gets the same holiday in the same role two years running** (`noRepeatSameRole`) — checked against the year
   before and, when the year after is already on file (re-planning a year), against that year too; relaxed only when no
   plan exists, and then listed (`relaxed`). Ties, in order: a different holiday than last year (either role); the longer
   unit to whoever had the shorter one last year — **read (default taken, Faraz to confirm — §8 item 24 (c)) as the sum
   over the pool of last year's days in the tier × this year's days**, the rearrangement reading (a surgeon with no unit
   last year adds 0 whether counted as 0 days or left out); a seeded draw.
5. **Hard per-person limits are data:** `holidaysOff` (Acton: Thanksgiving; **Khan: Christmas, both roles** — he is on
   Davenport call 12/24–12/25 every year; default taken 9/30, Faraz to confirm, seed `openQuestions` 21 — data only:
   `surgeonRules.s1.holidayRules.holidaysOff ["Christmas"]`, which the generator reads too, so once applied he is no
   Christmas backup candidate there either), `maxMajorHolidays` (Philip: 1 per rolling 12 months — unit START months fewer
   than 12 apart, history included, the engine's window), and **Fierce's derived week**: a unit on any day of one of his
   derived East weeks takes him in that week's Silvis role and nobody else in it; if he is refused that slot by anything
   but his own vacation (his holiday opt-out, a major-holiday limit), it stays OPEN and the plan says so. ⟶ **11/11 (Faraz:
   "don't put him on if he has a vacation listed"): a vacation day of his on the unit - any of its days - makes the derived
   week yield the whole unit, and it is planned like any other** (the plan's warning says so; §3 Fierce). ⟶ **11/12
   (Faraz): the day before a vacation does not move a derived week** - a unit whose last day is the day before his
   vacation stays his: his own day-before refusal is set aside for the slot his week gives him, and the plan says so in a
   warning; another refusal of his on top (an opt-out, a limit) still leaves the slot open, as above (§3 Fierce; data:
   `yieldDayBefore`). ⟶ **11/11 ("Give Fierce Memorial Day"): the generator reads this rule too** - every day of such a unit
   is a derived day of his, the days outside the week included (§3 Fierce).
6. **History:** lifetime counts come from the schedule (every stored unit somebody holds; only the years BEFORE the one
   being planned count — the planned year never, and a later year on file feeds only the `maxMajorHolidays` 12-month window
   and rule 4)
   plus `groupRules.holidayPlan.history`, the units before the app — `[{ year, name, primary, backup }]` with
   roster ids, **empty until the office supplies the 2026 minors** (seed `openQuestions` 21); the schedule wins a unit
   both carry. 2026 on record, verified on the live `schedule_days` rows 10/1: Thanksgiving Khan / Philip (the import
   locks), Christmas Acton / Fierce and New Year's Burchett / Khan (the 9/23 publish, generated, unlocked).

How it decides (lexicographic over complete plans; each item only breaks ties of the ones before): the hard limits
above, primary ≠ backup, the tier shape (rule 2) and no repeat (rule 4) → fewest open slots / shape misses (only when
no plan keeps the shape) → fewest repeats (only when no plan avoids one) → tier load (extras to the lowest load, the
highest sits out) → alternation → the primaries' summed primary rate → the three ties of rule 4. Keys:
`groupRules.holidayPlan.alternateTiers` (true), `.noRepeatSameRole` (true), `.history` ([]); per surgeon
`holidayRules.holidaysOff`, `holidayRules.maxMajorHolidays`, `backupOptOut`, `eastFeed`, `eastStanding`; group
`eastFeed.forecast.busyThreshold`, `dayBeforeRules.trailingEdgeRoles`. Not copied from Davenport: FAK's Christmas lock
(data here), its presets and the A / B night-before coverage. The architecture is in the build guide §20.

**⟶ 10/1 — Plan, swap, Accept and Re-check in the app (Prompt 25 steps 3–5, Faraz 9/30: "nothing is locked or
published without the scheduler's Accept").** Setup → Holidays (units per year) → **Yearly holiday plan**, the
scheduler's only:

- **Plan ‹year›** (the year picker opens on the first year after today's with units in the shared setup — 2027 now)
  runs the planner on the app's live state: the saved units of that year, the roster, every surgeon's rules and the
  group rules, the history (the schedule's units + `groupRules.holidayPlan.history`), the East feed / forecast /
  overrides / derived weeks the app already reads, and the vacations — the `time_off` rows **plus** each East
  surgeon's Davenport vacation ranges that are *away* or still *unreviewed* (what the rules engine reads as a vacation;
  a *home* range is not — on its days the forecast is not consulted either, as the engine). It shows, per unit, the
  primary and the backup with the planner's **why**; each surgeon's
  counts (major / minor **before** — held as primary / held / eligible — and **in the plan**); what was relaxed; the
  warnings. **Nothing is written.**
- **Swaps keep the rules.** Each slot has a *swap…* list: swap the holder with any other slot's holder, or replace him
  with any other pool surgeon. Every move is judged by the planner's own refusal logic (`holidayPlanCheck` — the same
  limits as rules 1–5: a refusal reason, two majors inside Philip's 12 months, the same holiday and role as last (or
  next) year, the tier shape) and the list says *keeps the rules* or *BREAKS: …*. A move that breaks a rule asks
  first, naming each rule; Cancel keeps the plan (never a silent break). An accepted rule-breaking move stays listed
  under the table, and Accept names it again. *Back to the planner's plan* undoes every swap. Preferences that are not
  limits (alternation) are listed, never asked. ⟶ 10/1 review: **one surgeon in both roles of a unit is not a rule to
  confirm past** — the database refuses such a day outright (`schedule_days_distinct_roles`), so no move that leaves it
  is ever listed, and Accept stops before its confirm if a unit still has one (nothing is written). A swap with a unit
  that starts today or has started is not listed either (Accept leaves that unit as on file, so the swap would land
  half). ⟶ 10/1 second review: nor is **any move of such a unit itself** — no swap from it, no replacement (its list
  reads *started*; the day editor changes it); and no move puts **the surgeon on file in a role the plan leaves open**
  into that unit's other role (Accept keeps him in his role, so it would have to clear it and leave it OPEN — a move
  labelled *keeps the rules* that left a role open; judged on the schedule as it stands).
- **Accept ‹year›** locks every planned unit day for everyone: **both roles locked, source `holiday-plan-‹year›`, note
  "‹unit› unit - holiday plan ‹year›"** (the unit only — no name, no reason; `schedule_days` is anon-readable; a note
  already on a unit day that is not a plan note is **kept**, and the confirm lists it). One
  confirm comes first and names every rule the plan breaks and every planned slot whose row already holds someone else
  (one line per unit, role and holder — every replaced slot is listed)
  — **a different locked holder or a published (unlocked) holder is replaced only when the scheduler presses OK on that
  confirm; Cancel writes nothing**. A unit that **starts today or has started** is left as it is on file (a 24-hour shift
  under way is never rewritten); the confirm then also names any rule the year *as it will actually stand* breaks (the
  started unit's holders on file next to the new ones), and a Re-check swap whose partner unit has started is refused
  outright. Then, in order: a backup
  **snapshot** (a failed capture blocks — nothing is locked), the days through the normal schedule write (per-day
  compare-and-swap, the wipe guard, the "changed by someone else" reload), **one audit row** `holiday_plan.accept` (the
  year, the units with roster ids, the slots replaced, the broken rules, the snapshot counts — no amounts), and the
  notices a hand edit of those days would send — one in-app *Schedule changed* note and one e-mail (category *schedule
  updates*) to the surgeons whose slot changed hands (judged against the rows last saved, not the screen), one message
  for the whole plan. If the write fails or hits someone else's change, the notices are held. ⟶ 10/1 second review:
  the failure toast says which (the plan's days retry on their own — no need to Accept again; a failed Re-check swap
  leaves nothing to Apply again, since the Re-check list already reads the swapped holders; on someone else's change the
  schedule is reloaded and the days that did not collide save on their own), names the surgeons whose notices are held,
  and points at **Send the held change notices (N)** on the plan card (shown while a year has held days). Pressed once
  the header shows *Saved*, it sends — one note and one e-mail, as the Accept would — for the days **now on file as the
  Accept wrote them** (judged against the rows last saved), keeps the days not saved yet, and drops a day someone else
  has changed since (or an undo took back): nothing is sent for it. The next Accept of that year that saves still sends
  the held days it rewrites; its "before" is the held one only while the saved row is still that row or the one the
  held Accept wrote — after someone else's change in between, the notice is judged against that change, so the surgeon
  the plan actually replaces is told. The office notice stays Settings → Office notifications → *Publish and notify
  office*.
- **After Accept the units are kept as locks:** Generate never touches them (locks are respected); a trade or
  a give moves the whole unit (the trade card reads the unit from the holiday units, not from the row's source), and a
  locked slot moved only when the scheduler applied the trade (the database's rule for every lock; ⟶ **10/25 (Faraz, revision ab -
  applied 2026-10-26 03:50 UTC):** "all locks, holidays included" - since revision ab a locked slot moves like any other when
  either party applies an accepted trade, the moved role's lock clears and the other role's stays, a locked OPEN slot stays the
  scheduler's to assign, and a non-scheduler account with no roster link applies no trade). A hand edit or a
  trade turns the day's source into `manual` / `trade`. **The rules engine reads them as locks, not as the holder's
  availability** (rule 1 is the planner's alone): a slot the usual rules would refuse is listed by Generate as a **lock
  violation** — kept as a fact, never changed — and the day editor shows it as a locked holder who breaks a rule. On the
  2027 plan (verified 10/1): Sarkar's Memorial Day backup and Thanksgiving primary (`outside-window` — her windows; her
  4-day Thanksgiving also passes her 2-day run limit, which the engine names once a window covers it), Burchett's
  3-day July 4th primary (`max-consecutive:2`) and Philip's Christmas primary (`outside-available-weeks`). A trade of a
  plan unit faces those rules like any trade (windows, dated lists — not for a receiver submitted for that period, 10/18
  §8 — caps, run limits) — a holder-to-holder swap the plan
  card calls rule-keeping can still be refused there. Whether the engine should read an accepted row as availability
  instead is §8 item 24 (d).
- **Re-check ‹year›** (read-only; shown after an Accept, or on its button) lists every accepted slot — a unit day still
  carrying the plan's source, and on it a role the plan locked (a holder the plan left open on file is not the plan's)
  — that the current state now refuses: a newer East day or forecast, a new vacation (a
  Davenport one included), a rule change (an opt-out, a 12-month limit) or a surgeon leaving the roster. Each comes with
  the best swap by the planner's own ordering (fewest broken rules, then the planner's cost terms) and whether it keeps
  every rule; never a swap with a unit that has started, and no suggestion for a unit that has itself started (the
  day editor changes it). ⟶ 10/1 second review: never a move that puts the holder the plan left open on file (or one of
  the holders of a role whose accepted days disagree) into that unit's other role — *Apply* would have to clear his
  role and leave it OPEN. *Apply swap* goes through the same Accept path (its confirm, the snapshot first, audit
  `holiday_plan.swap`, the same notices, the same held notices if its write fails) and writes the swap's units only.

## 6. Fairness model (differs from Davenport) — ⟶ rewritten 9/22; ⟶ water-filled share decided 9/23; ⟶ weighted load and the soft 7, 10/11

**"We want everyone to be as equal as possible."** Fairness is measured on two separate counts per surgeon per month
(and rolling 12 months): **primary shifts** and **backup shifts** — ⟶ 10/11 (Prompt 32): and, across them, the **weighted
load** (a primary day 1, a backup day 0.5; the weighted-load bullet below). The generator drives both spreads down across
the pool, within each person's availability:

- **Water-filled share by default (Faraz 9/23, after the November-backups report - history, `docs/HISTORY.md`).** Every active pool member
  (Khan, Burchett, Acton, Philip, Fierce) gets an implied target per role = his share of **all** the month's slots of the
  pool for that role — the open ones **and** the ones already fixed (imports, manual locks, Fierce's derived weeks, claims,
  published days outside the range) — water-filled across the members' clips (a member whose cap / East-day clip is below
  the level takes the clip and the remainder is shared by the others). A surgeon's own locked and derived-week days
  **count against** his share; the target is **never floored at his locked count**. The deviation term is **convex**
  (`|count − target| ^ 2` by default): each slot above share costs more than the one before, and of two candidates below
  share the one **furthest below** wins — so the leftover slots of a month go to whoever is furthest below share, in both
  roles, instead of being split by soft terms and jitter (November 2026: Fierce's 8 derived-week backups made his flat
  target 8 and he took 8 more; with the water-filled share he stands above his 5.8 and the generated backups go to
  Khan / Acton / Philip — the what-if in the water-fill report - history, `docs/HISTORY.md`; `test/water-fill.test.js` restates its runs). Nobody has a "neutral" or zero term;
  `monthlyTarget: null` means "equal share", not "no target". The published schedule was **not** regenerated for the
  decision; it applies to every Generate from 9/23 on.
- **Offers and the share (B10, 9/23 — after the pre-launch review, §5 item 2).** Inside a period a surgeon who painted
  days in **preferred** mode carries the soft `outside-offers` penalty (+`weights.outsideOffers`, 6) on a non-offered day
  **only in a calendar month where he offered at least one day of that period** (an offer after the period's end, or in the next period, never switches a month on for this one); in a month he did not paint at all he competes on the
  equal share like a rules-only colleague (before B10 the penalty rode on every day of the period once he had any offer
  in it — Acton, who painted November only, carried the penalty on all of December and January). The scoping is the
  penalty's alone: his status stays *submitted* period-wide (mode, the e-mail's off-list
  list — `diagnostics.offers.outsideOffers` still names every off-list placement; a preferred surgeon's dated lists stand
  all period since 10/18, §8), **exhaustive** stays "only these days"
  over the whole period, and the water-filled share itself is untouched — the penalty is a score term, never a target,
  so in a month without offers he is simply placed to his share. Offers-first placement of offered units is unchanged.
- **Painting and the share — fix B (Faraz 10/18; Prompt 32 step 5).** What "preferred days" means: his **painted days are
  placed first**; **until he reaches his fair share** for the role and month, Generate **does not hold a day he did not
  paint against him** (the day editor and the board still show its `outside-offers` term); **beyond his share** the `outside-offers` penalty (+`weights.outsideOffers`, 6) stands, so he is kept to his
  painted days unless no colleague can reasonably take the slot. This is the mirror of the offered bonus, which already
  stops at the share (`weights.offerBonusOverShare`): the same capacity — the placements that still bring him towards his
  share — is consumed first by his painted days, then by his unpainted ones. **Every day he holds in that month and role
  counts against his share**, including days that carry neither (a day of the month in another period he did not paint
  in, or in no period — the January 2027 shape: the first period ends Sun 1/3, the next starts Mon 1/4); those count
  first, so a surgeon whose days already reach his share is never waived the penalty (review 10/18). Why: before fix B a surgeon who painted every
  day kept winning slots up to about share + 3 against a colleague who painted a few days of the month, because the
  colleague's penalty never stopped (measured on a synthetic board, `test/painting.test.js`: the full painters ended up to
  2.8 backups and 2.6 weighted days over their share, the partial painters below theirs; with fix B everyone ends within
  his share + 1 per role, the weighted +1.2 being the same rounding a board with no painting shows). The scope is B10's
  (preferred mode, a month he painted in, the role he did not offer that day); **exhaustive** ("only these days") is
  unchanged; caps, runs and every hard rule are unchanged; the share itself is untouched. The penalty is still a rule
  fact — the day editor and the board still show "not offered - preferred days: penalty" — the generator waives it only
  while the placement brings him towards his share. **The off-list list is a report:**
  `diagnostics.offers.outsideOffers` still names **every** placement on a day he did not paint, below his share or
  beyond it. Where it shows today: the Generate preview's "Placed outside painted days" list (the scheduler; the soft
  penalties there show only the ones beyond his share), and, once published, each such day carries "not offered" on the
  surgeon's own My schedule ("trade if needed"). The publish e-mail's off-list line that is to read it is **not built yet**
  (build guide §17, still open) — no e-mail names these days today.
- **Availability limits the share, not the intent.** Someone who cannot take Thursdays or 2nd/4th Mondays gets fewer of
  those, and the generator makes it up elsewhere for them where it can; the diagnostics show each person's share vs.
  what their rules allowed.
- ⟶ **10/14 (Prompt 31 Part A): the East vacations everyone signed in now sees change no count, share, target or cap.** The
  generator, the shares, the caps and Totals have read an away / unreviewed East range as a vacation since 9/23 (§3 Khan) and
  still read it from the same East cache; Part A changes who SEES those days (and the guard's reading of a stale *home* review),
  not the fairness model.
- **Weighted load (Faraz 10/9 and 10/11, Prompt 32).** A backup day counts half a primary day: weighted load = primary
  days × 1 + backup days × 0.5 (`groupRules.shiftAccounting.weights`, §1 Shift accounting), Silvis days only. The
  **per-role equal share stays**: primary is still water-filled first, exactly as above, and every pool member still gets a
  primary target and a backup target scored by the convex term. What changed: (1) the primary share is clipped at the
  surgeon's **soft limit** when he has one, else at his hard cap (minus East primary-week days, as before; no "− 1" any
  more), and at what his rules and availability let him reach this month (allowed + already held) — a surgeon who cannot
  reach the level takes what he can and the others share the rest; (2) the backup share is **weighted across the roles**:
  one common weighted level for the pool, each member's backup share = (that level − his primary share) / 0.5, within 0
  and his backup clip (`backupCap.perMonthDays`, and what the rules allow) — so a member short of primaries carries two
  backups per missing primary, and when every primary share is equal it is exactly the plain equal backup share; (3) a
  member who reaches his backup clip and is still below the level is given extra primary share towards it (never past his
  soft limit or cap), taken from the others, at most three deterministic rounds. The targets stay per role, rounded to
  0.1; the **weighted share** (primary target × 1 + backup target × 0.5) is shown beside them (Generate's tallies and
  shares, Totals) and is what the fairness view compares the weighted load with. Windows surgeons (Sarkar) and a surgeon
  with a numeric `monthlyTarget` stay out of the weighted fill (today's handling; ⟶ 11/22: an explicit BACKUP target is
  the next bullet).
- ⟶ **An explicit backup target (Faraz 11/22, Prompt 37; §3 Khan).** `monthlyTarget: { backup: N }` gives a pool member a
  backup number of his own - *"Khan gets a monthly backup target, the others share what's left"* - in three steps.
  (1) **The primary side first, as if nobody had one:** every primary share, the primary level and the makeup of (3)
  above are exactly what they are with no backup target - *"His extra backups don't lower his primary share, and don't
  give anyone else extra primaries."* (2) **The month's number:** N prorated by his days away (N × the days he is not
  away ÷ the days of the month, to 0.1; away = the days that already block him as time off), never taken below the
  backup share he has in (1) - and a number set below that share stays as set: `max(prorated, min(N, share))`. In a
  month the schedule covers only in part, N counts for the days in the schedule (the range plus the days already
  holding a backup) - both the prorated number and the N the floor reads; a number above the month's days reads as
  the days; and a hard backup cap (`backupCap.perMonthDays`) wins over the number.
  (3) **The others share what is left:** the pool's backup slots minus his number go to the members without a backup
  target, each weighed at his unchanged primary share, up to his backup clip. When his number equals his share the
  month is the no-target month, exactly. The number is not clipped at what his rules allow that month (his
  availability): a number he cannot reach shows as "(short)" in the preview, and the days it does not cover are placed
  by the soft terms; numbers that together exceed the pool's backup slots leave the others a target of 0. It is the
  SHARES that hold still: the placed primaries can drift a little with the number. The cause (review, 11/22): the
  smoothing pass runs after the backups are placed and cannot hand a primary to a member who is that day's backup,
  and best-of-N then favours candidates in which he holds fewer primaries. On the period's own rows (ten seeds,
  measured 11/22) his placed primaries average 13.6 with no number, 13.3 at 10, 13.2 at 15 and 12.5 at 20 - about
  one primary fewer at 20, half a day or less below it; in a made-up quarter with no day away the drift reached
  about 0.3 a month at 12 - 14 and 0.8 a month at 20, all of it off his own count. Where the extra backups land is
  not a rule either: weekend units are filled before single days when they are equally tight, so a high number
  takes weekend backups first (§8 item 32). A surgeon outside the pool has no share: his number is only prorated,
  and nothing comes off the pool's slots for it. Totals shows the sum of the months' numbers, and for a month the
  last Generate preview covered whole, the number that run used. Totals' own reading is the prorated number alone
  (only Generate knows the share), so once that preview is accepted or discarded a month whose number was held at
  the share, or kept as set, reads lower in Totals than the number Generate used; and Totals counts the number for
  every month on screen, months published before it was set included (§8 item 32 l, m).
- **The soft 7 (Faraz 10/11, Prompt 32; §1 Caps).** The share clip sits on the soft limit, so Generate stays at or under
  7 primaries a month for everyone on the group default when it can. When a slot can only go to candidates already at or
  over their soft limit, it is filled anyway (the soft `over-preferred-cap`), and it goes to the eligible candidate with
  the **lowest weighted load** that month (a small deterministic tie-break — 0.1 × the low weight × his weighted load per
  day over — takes the place of the random jitter for those candidates only). Such a day is **"over 7"**: the 8th or later
  primary of the holder's calendar month in date order, derived from the schedule, never stored (`diagnostics.overSoftLimit`),
  flagged on the day and per month in Totals, listed first in the Generate preview and the Publish dialog, and named in
  the Accept audit row. ⟶ 10/12 (review fix): the preview, the Publish dialog and the audit row list the same days — for
  each surgeon the run (or the publish) gives a primary in a month, every over-7 day of that month, a later day outside the
  generated range included (the earlier new days push it past 7); a month over 7 by days he already held is not listed
  there (the calendar and Totals still flag it). A day no rule lets anyone take stays open (Open shifts). Trades are unchanged.
- **Caps count primary only** (9/22). Backup runs are unlimited by count; long any-role runs are discouraged by a soft
  penalty (see §1 consecutive days and Prompt 12 A). ⟶ 10/11: the soft limit counts primary only too; a backup day
  counts toward no cap or soft limit, only (at 0.5) toward the weighted load.
- **Khan's weekend preference** is a bonus term: weekend primary for Khan scores better than weekend backup for Khan when
  East allows; his backup count is still balanced like everyone else's. ⟶ **Superseded 9/30 (Prompt 23, §3 Khan):** his
  preference is **weekdays** now — a weekday-primary bonus (Mon–Thu or a standalone Friday), no weekend term, and a soft
  cap of 2 weekends a month across DSG and Silvis; his backups are balanced by the share alone. ⟶ **11/22 (Prompt 37):**
  or by an explicit backup target, once Faraz sets one (the bullet above; §3 Khan).
- **Sarkar** is targeted at her window-week primaries (⟶ 9/22 evening: 2 per week to start, adjustable in Setup → Rules; ⟶ Faraz 10/29: 3 per week, no alternate-days preference, windows Mon–Thu), alternating days when possible (until 10/29); she is outside the
  equal-share pool. **Fierce's** derived weeks count toward his primary/backup tallies and the pool balances the rest.
- **Outside surgeons** (internal locums) are never in the pool; their hand-written days reduce the pool's slot count.
- Metrics per surgeon — by month, year-to-date and rolling 12 months: primary shifts, backup shifts, weekend days,
  major/minor holidays, longest run (primary-only and any-role), each vs. share/cap. One 24-hour day = one shift; nothing
  is split. ~~Nothing is weighted.~~ The counts stay unweighted — ⟶ **10/11 (Prompt 32):** the raw primary and backup
  counts stay whole days, and the **weighted load** sits beside them (primary × 1 + backup × 0.5; Totals' Weighted column
  for the period on screen — a month, the year to date, the rolling 12 months — and its CSV), compared in the fairness view
  with the weighted share; each month over the holder's soft limit is flagged ("over 7"); ~~no compensation, stipend or $
  figures anywhere in the app~~ ⟶ 9/27: primary call pay is tracked separately (§1 "Call pay"; Totals → Pay - the
  scheduler, and the office coordinator read-only) and never weights a count or a share.
- ⟶ **10/9 (Faraz, Prompt 31 Part B): "My call - Silvis + Davenport"** - a card on the East-code surgeon's own Mine page
  (Khan today; nobody else sees it) that sets his Silvis primary and backup days beside his Davenport call days, counted
  exactly as the Davenport app counts them (its Stats > Billing units, 12 hours of call to the unit, by shift - the Davenport counter ported verbatim), with a total of both
  sites and a weighted total in which every backup role counts 0.5. It is display only and stands apart from any weighting
  of the Silvis load: the 0.5 is the card's own fixed constant at both sites - the card never reads
  `groupRules.shiftAccounting` (§1 Shift accounting, whatever weights the group rules hold there), so no Setup change moves
  the card and the two apps' cards stay in parity - and nothing reads the card: the generator, the shares, the caps, Totals
  and pay keep their own accounting. The card counts a Silvis 24-hour day as one shift per role (build guide §24).
- Generation objective, in order: (1) zero uncovered primary days, (2) zero uncovered backup days, (3) zero hard-rule
  violations, (4) minimize soft penalties, (5) minimize primary spread, (6) minimize backup spread, (7) balance weekends
  and holidays.

**Key names (Prompt 12 J, 9/22 — `generator.js genTargets`; data in `call_schedule_data.data.surgeonRules`):**

- `surgeonRules.<id>.monthlyTarget`: `null` or absent = **equal share** (both roles); a **number** = the **primary** target
  for the month (the backup target stays the share); `{ "primary": n, "backup": m }` sets each, either one alone too. There
  is no neutral or zero term. ⟶ **11/22 (Prompt 37):** `{ "backup": m }` is the explicit backup target of the bullet
  above - prorated by the days away, never moving a primary share. Setup → Rules → Limits edits both numbers: "Monthly
  target" (the primary number; blank = equal share) and "Backup target (days a month)"; a primary number alone is
  stored as the plain number, as before. `rules.js eligibility()` reads only the plain-number form, as a soft PRIMARY
  term (`under-target` / `over-target`): once a surgeon has both numbers, the object's primary number still steers
  Generate's shares but that per-day term is not applied (a known limit; no surgeon has a primary number today). ⟶ *This
  bullet read until 11/22 that Setup edits the number form only, that the field's hint said "blank = no target" and that
  `rules.js` reads the number as an any-role term - all three were out of date.*
- `surgeonRules.<id>.poolMember: false` takes a surgeon out of the pool (no targets); a roster entry of `type: "external"`
  is never in it; `availableWindows` + `daysPerWindowWeek.target` gives the window target instead (primary only, no
  backup target — item N); `backupCap.perMonthDays` clips the backup target; ~~the K clip
  (`min(monthlyCap.preferred, monthlyCap.primary − 1) − East primary-week days`) clips the primary target~~ ⟶ 10/11
  (Prompt 32): the primary target's clip (`clipPrimary`) is the **soft limit when set, else the hard cap** (the smaller
  when both are set) − the East primary-week days he does not hold as Silvis primary — no "− 1"; the fill clips add what
  the rules allow: `fillClip.primary` = min(clipPrimary, allowedPrimary + lockedHeld.primary), `fillClip.backup` =
  min(`backupCap.perMonthDays`, allowedBackup + lockedHeld.backup); the backup fill is weighted
  (`groupRules.shiftAccounting.weights`, the weighted-load bullet above).
- Per month the generator reports `diagnostics.impliedTargets.months[m]` = `{ primaryOpen, backupOpen, poolSize,
  reservedForWindows, primaryShare, backupShare, rangeDays, placeableAtTarget: { primary, backup }, members }` with
  `members[id]` = `{ primaryTarget, backupTarget, lockedHeld: { primary, backup }, clipPrimary, eastPrimaryDays,
  allowedPrimary, allowedBackup }` — `allowed` is the number of the month's open slots the rules let the surgeon take
  (a weekend day of a full Fri–Sat–Sun unit counts as a block member, a holiday day as a unit candidate), so a target
  above it is an availability shortfall. `lockedHeld`, `poolSlots` and the targets are whole-calendar-month figures even
  where the range only touches the month (`rangeDays`) - an explicit backup number excepted, which in such a month
  counts the days in the schedule (the explicit-backup-target bullet above; §8 item 32 i). ⟶ 9/23: `poolSlots: { primary, backup }` = the pool's slots of
  the month (open + held by pool members), `heldByPool`, `primaryShare` / `backupShare` = the water **level** (the share
  of an unclipped member), `placeableAtTarget` = Σ max(0, target − lockedHeld) per role = the room below the targets (at
  least the open slots; above them by `heldAboveShare` = Σ max(0, lockedHeld − target), the fixed days already over share,
  which the generator balances only by placing nothing more on their holders), `convexity` = the exponent in force;
  `primaryShare` / `backupShare` read `null` when every member sits on his clip (no level exists — ⟶ 9/23 review fix; the
  seed never produces that month).
  `diagnostics.tallies[id].months[m].target` = `{ primary, backup }` (the Totals
  view's **Target** and **Target B** columns — both compare that role's days only; the range row carries the sums).
  ⟶ 10/11 (Prompt 32): beside them, never inside `.target` — per month `weightedShare` (the weighted level),
  `makeupRounds` and `weights`; per member `weightedShare`, `fillClip` and `makeupPrimary`; per tally month `weighted`
  (P × 1 + B × 0.5) and `weightedShare` (the range row: the range's weighted load and the sum of the monthly weighted
  shares); and `diagnostics.overSoftLimit` = `[{ day, id, month, count, limit }]` in date order (⟶ 10/12: over the whole
  calendar months the range touches, for a holder the run gave an in-range primary that month). The weights are
  `groupRules.shiftAccounting.weights` as Setup holds them (⟶ 10/12: the regression pins that Generate reads the blob's —
  a pool member 4 primaries short carries 2 backups per missing primary at backup 0.5 and 4 at backup 0.25).
- `groupRules.weights.deviationConvexity` (⟶ 9/23; seed value **2**, also the code default): the exponent of the deviation
  term, `|count − target| ^ convexity`, read wherever the deviation is scored — the primary and backup passes, weekend and
  holiday unit patterns (the pattern total sums the per-member convex terms), repair, target smoothing and the best-of-N
  score. `1` restores the flat ±1 term; values between temper the growth (the report shows 1.5 and 1 next to 2). A value
  that is present but rejected (non-numeric, `NaN`, below 1) is named in `diagnostics.warnings` (`weights.deviationConvexity
  … ignored: needs a finite number >= 1; using 2`) and 2 applies (⟶ 9/23 review fix; `impliedTargets.convexity` shows the
  value in force either way).
- Score parts, lexicographic: `uncoveredPrimary`, `uncoveredBackup`, `hardViolations`, `softSum`, **`primaryDeviation`
  (×300)**, **`backupDeviation` (×100)**, `weekendSpread`, `holidaySpread` — the two deviations are the sums of the
  per-member convex terms since 9/23; target smoothing moves primary days and, separately, backup days from the surgeon
  furthest above his target to one further below through `eligibility()` whenever the convex deviation strictly falls
  (two members both above share included).

## 7. Existing assignments to import (locks)

`silvis-seed.json → existingAssignments` holds every day from **2026-09-14 through 2026-11-01** exactly as the emails
describe it: the ER-panel author's 9/16 document plus the later email updates, already applied (49 days; the 7 Atwell-covered days
flagged `externalCover`; 16 open backup days). Import them as **locked** slots. ⟶ 9/22 (Prompt 12 T): the file now also
holds Khan's four Thanksgiving rows and the 20 November rows of the ER-panel author's 9/22 document (below) — 73 rows in all. The applied updates (logged in
`pendingDeltas` with `status: applied`):

- 10/12 primary → Fierce, **single day only** (Burchett 9/18); the full-week derivation rule applies from November.
- 10/23 primary → Acton (Burchett 9/18).
- 10/20, 10/22, 10/24 primary → Sarkar; 10/25 primary → Burchett (Burchett's 9/17 October plan). ⟶ 9/22 evening: **10/24 taken back off Sarkar** (two days a week, October included) — open primary.
- Seed keys touched 9/22 evening (Prompt 12 S): `existingAssignments` 2026-10-24 -> `primary: null`, `source: "faraz-2026-09-22-sarkar-two-days"`, `note` (locked-open like 10/15); `pendingDeltas` gains the 10/24 row (`surgeon: null`, `replaces: "s6"`, `status: "applied"`); `surgeonRules.s6.availableWindows` = the four Mon-Fri ranges + `availableWindowsNote`; `surgeonRules.s2.timeOff` = the four 2027 weekends (two withdrawn 10/10 - §3 Burchett; `public: true`, note `"unavailable (stated 9/22)"`, `source: "burchett-email-2026-09-22"`) + one `notes` line; `_meta.revisions`, `answeredQuestions`, `openQuestions` 6-7. The importer writes a `public: true` vacation note to `time_off` only when it passes the item-F denylist and names no roster surname: a denylist word refuses the import, a surname falls back to `vacation (seed)` (dry run: `-> private-name`); a private note is always `vacation (seed)`.
- Seed keys touched 9/22 evening (Prompt 12 Y): `existingAssignments` 2026-11-05 -> `primary: "s3"`, `backup: null`, `locked: true`, `source: "faraz-2026-09-22-acton-1105"`, note "Acton primary per his recurring rules (Faraz 9/22 evening); his relayed 11/5 backup entry superseded" (the row count stays 73); `pendingDeltas` gains 11/5 B s3 -> open and 11/5 P open -> s3 (both `status: "applied"`); `surgeonRules.s3.explicitListMonths` = `["2026-10"]` and the `s3.explicitAvailable["2026-11"]` block removed (his November list is preferences; the days stay as locks); `openQuestions` 13 answered; `_meta.revisions`. Importer dry run against the live tables (9/22 evening): `schedule_days` update 1 (`11/5 P OPEN -> Acton`, `11/5 B Acton -> OPEN`), `availability` delete 8 (the s3 November rows: 11/2, 11/4, 11/6, 11/14..16, 11/18 primary; 11/3, 11/5, 11/17 backup), blob `surgeonRules=update`, `time_off` unchanged.
- Seed keys touched 9/26 (Faraz 9/26: the notes are public, so neutral text — who and which days, no East, Davenport or decision history; keep the seed slug): `existingAssignments` 2026-11-09 … 11-16 `note` only — 11/9–11/15 "Fierce backup week 11/9-11/15" (Faraz's own example), Mon 11/16 "Fierce backup 11/16"; the four rows whose source is `office-er-call-panels-2026-09-22` (11/11, 11/14, 11/15, 11/16 — that slug is the primary's provenance) keep "; source fierce-2026-09-22-backup-week" for the backup slot and drop the old "backup: " prefix and the superseded tail. Every row keeps its own slug, holders and lock, so `schedule_days.note` reads e.g. "seed: fierce-2026-09-22-backup-week - Fierce backup week 11/9-11/15". Nothing else of the 11/9–11/16 wording reaches an anon-readable table (`surgeonRules` / `groupRules` note keys are dropped before the blob; `pendingDeltas` and the question lists are never imported), so the reasons — his East primary week, Faraz's 11/16 decision, the superseded Burchett entries — stay in §3 (Fierce) and in `pendingDeltas`. Same revision: `openQuestions` 1 answered (§8 item 1). Live (expected; the dry run confirms which days each step writes): the seed apply rewrites the notes of the days still seed-owned (`updated_by 'seed'`) and keeps the app-owned ones (the 9/23 publish filled their primary); those get a snapshot-first, compare-and-swap note-only rewrite (audit `schedule.note`). ⟶ **Observed 2026-09-27 (the orchestrator, on Faraz's 9/26 approval):** the pre-flight of the apply's `call_periods` / `call_offers` legs first read `Jan 2027` as a WRITE - Fierce had chosen "Go by my rules" for Jan 2027 in the app on 2026-09-26 00:16:35Z and the importer replaces `rules_only_ids` - so the seed now mirrors it (`offerPeriods` Jan 2027 `rulesOnly` ["s5"], same revision) and the re-run pre-flight read all three periods unchanged, offers 79 with no insert / update / proposal / stale delete. Dry run: blob core keys unchanged, `settings=update`; `schedule_days: insert 0, update 4, delete 0, unchanged 38, BLOCKED 31` (the 30 expected plus 10/14, edited in the app 9/25), the four updates 11/11, 11/14, 11/15, 11/16 `locks/note change`; `Total changes: 87 (+36 blocked)`. Apply 2026-09-27 03:35:59Z: `VERIFIED` (a fresh plan reads `Total changes: 0 (+36 blocked)`), offers unchanged 79, periods unchanged 3; it wrote the notes of 11/11 (v2) and 11/14 - 11/16 (v3), `updated_by 'seed'`. Note-only rewrite (snapshot `241dec1a-7586-41a1-a13a-ef33460b4697`, audit `schedule.note` `7b4a3dff-2b7c-4e46-a58a-327e2e5f33a2`): 11/9, 11/10, 11/12, 11/13 -> v3, `updated_by 's1'`; holders, locks and source unchanged on all eight. Verification: an anon read of the eight notes matches the neutral text and none names East / Davenport / a decision; the re-run dry run reads every blob key unchanged, `schedule_days` update 0 and `Total changes: 82 (+36 blocked)` (the offer / period upserts an anon dry run always counts); the re-run pre-flight reads the same three periods and 79 offers.

**The open primary days in the import are 10/15 (Thu) and, since 9/22 evening, Sat 10/24 (see below).** 10/15: Philip cannot (hard), Burchett and Acton did not offer it,
Khan never takes Thursdays (the 9/22 reading; since 9/30 his Tue/Thu are hard only within 56 days - §3 Khan item 4), and Fierce is in Clinton on Thursdays. It needs a human decision (still open after the 9/23 publish, which left 10/15 primary OPEN). ⟶ **9/25: filled — Burchett primary (locked), Khan backup, set by the scheduler 9/25 15:24 CDT (§8 item 1).** ⟶ **9/23: from 11/2 on the
schedule is the 24 locked import rows (20 of the ER-panel author's 9/22 entries, below, plus Khan's 11/25–29) and the generated rows published
2026-09-23 from the committed preview** (`docs/PUBLISH-2026-09-23.md`; unlocked, editable in the day editor) — every November day
holds a row.

⟶ **9/22 evening — Sat 10/24 is now in question.** the clinic manager's email has Sarkar at **2 days** in the week of
**Oct 19–23 (Mon–Fri)**; the import carries her on 10/20, 10/22 **and Sat 10/24** (Burchett's 9/17 plan). If the new
statement stands, 10/24 comes off Sarkar and becomes a second open primary day in October (Burchett already holds
Sun 10/25 and said he cannot do 10/24; Acton's rules allow a Saturday). ⟶ **Faraz 9/22 evening: adjust her to two days
a week, October locks included — so Sarkar keeps 10/20 and 10/22 and comes OFF Sat 10/24.** 10/24 primary is now the
second open primary day of the import (locked-open like 10/15, listed with reasons; backup 10/24 was already open).
Candidates by the rules: Acton (a Saturday is allowed; he is primary Fri 10/23, so 10/24 would make 2 consecutive),
Khan (weekend primary if East is clear that day - the 9/22 reading; since 9/30 weekdays are his preference, §3), Philip (his October list is the model — check it), or an outside
surgeon written in. Burchett said he cannot do 10/24.

### ⟶ 9/22 evening — the ER-panel author's updated document ("ER Sp Trauma 9-14-26 thru 12-13-26", sent 12:49)

The ER-panel author entered Burchett's and Acton's **November** days from the 9/17 email into the official schedule and listed what
is still open in **October**. Two consequences:

1. **November is no longer a blank sheet.** The 25 entries she made (Burchett 7 primary + 8 backup, Acton 7 primary +
   3 backup, §3) are published to the group and are imported as **locked assignments**, exactly like Sep 14 – Nov 1.
   The generator fills the rest of November around them. Both surgeons' November lists also become governed-month
   whitelists, so neither is placed on a November day he did not offer. Open primaries left for the generator after
   the locks: 11/5, 11/9, 11/10, 11/12, 11/13, 11/17, 11/19, 11/21, 11/22, 11/24, 11/30 (11/26–29 is Khan's unit) ⟶ 9/22
   evening (Y): 11/5 became Acton's lock; ⟶ 9/23: the other ten were filled by the published generate
   (`docs/PUBLISH-2026-09-23.md`) — this open list is history, not the current state.
   ⟶ **9/22 (Prompt 12 T, seed):** 20 of the 25 entries are imported — rows 11/2–11/18 daily, 11/20, 11/23, 11/25
   (`schedule_days` total 73); one row per day merges the roles (11/2 = Acton P + Burchett B; 11/14 = Acton P + Fierce B;
   11/9 = Fierce B, primary open; 11/25 = Khan P, backup open; ⟶ 9/22 evening, Prompt 12 Y: **11/5 = Acton P locked, backup
   open**, source `faraz-2026-09-22-acton-1105` — his relayed 11/5 backup entry superseded); a null slot is open for the generator. The five entries
   Faraz's amendments supersede are **not** imported (`pendingDeltas`, applied): Burchett 11/25 primary → **Khan, 2026 only**
   (a locked one-off, source `faraz-2026-09-22-khan-1125`, note "Khan covers 11/25, 2026 only"; not part of the Thanksgiving
   unit, which stays 11/26–11/29) and Burchett backup 11/9, 11/14, 11/15, 11/16 → **Fierce** (below).
2. **One conflict inside her entries:** Burchett as backup on **11/9, 11/14, 11/15, 11/16** falls inside Fierce's
   derived Silvis-backup week (East primary week of 11/9). ⟶ **Decided (Faraz 9/22 evening): Fierce takes backup
   11/9 through 11/16** (Mon–Mon, the derived week plus the Monday). Burchett's published backup on those four days is
   superseded, and **11/25 primary goes to Khan for 2026** (Faraz's one-off, locked; the Thanksgiving unit itself is still
   Thu–Sun). His other November entries (primary 11/3, 11/7, 11/8, 11/11, 11/20, 11/23; backup 11/2, 11/4, 11/6, 11/18)
   stand. (No correction to the ER-panel author's document — it is retired when the app goes live; §2.)

**October per the ER-panel author's document** — open primary: 10/15, 10/20, 10/22, 10/24, 10/25; open backup: 10/15, 10/21,
10/23, 10/24, 10/25, 10/30, 10/31, 11/1. So the ER-panel author does **not** yet have Sarkar on 10/20 and 10/22 (Burchett's 9/17
plan, now consistent with the clinic manager's two-days statement) nor Burchett on 10/25 (his own plan). ⟶ Nothing goes back into her document: the app carries 10/20, 10/22 (Sarkar),
10/25 (Burchett, to confirm) and the open 10/15 and 10/24, and the app is the source of truth from go-live. The eight open October backups are fillable by
anyone under the 9/22 backup rule: run the generator over 10/15 – 11/1 in **fill-open-only** mode (locks untouched)
before publishing, or assign them by hand.
⟶ **9/22 (Prompt 12 T):** the import carries **three more open backups** inside 10/15 – 11/1 than the ER-panel author's list — **10/16, 10/27,
10/29** (Philip primary days her 9/16 document left without a backup; §8 item 14) — eleven open backups in all, plus the two
open primaries 10/15 and 10/24 (⟶ history: all filled by the 9/23 publish, `docs/PUBLISH-2026-09-23.md`, except 10/15 primary — §8 items 6, 11, 14). The fill-open-only pass is `generator.generate(ctx, start, end, { fillOpenOnly: true })`: every
slot held on the input (locked or not, `externalCover` included) is fixed and never rewritten, only open slots are filled,
`diagnostics.mode = "fill-open-only"`, `diagnostics.fixedSlots` = the fixed count, a held unlocked slot that breaks a rule is a
fact in `diagnostics.fixedViolations` (never a hard violation); `scripts/preview-generate.js --backfill 2026-10-15..2026-11-01`
runs it as a second generate over the same live rows and prints a separate section per open slot (placed candidate, or "open"
with per-surgeon reasons, and the alternatives eligible on the input schedule) plus the backfill's tally delta; the JSON gains
`backfill: { range, schedule, diagnostics }`. Nothing is published by the script — Faraz decides (§8 item 11).
⟶ **9/22 late (Prompt 12 AB):** the import also carries **five open backups before 10/15** — **10/7, 10/9, 10/10, 10/11 (Acton primary) and
10/13 (Philip primary)**, the ER-panel author's 9/16 rows, locked — so the first open slot from 9/22 is **10/7**, not 10/15; the in-app default Generate
range now starts there (§1 Period row) and fills those five backups, the eleven above, 10/15 and 10/24 and the milestone in ONE run
(locks untouched — the 10/15 – 11/1 fill-open-only script path above remains available). Whether the five pre-10/15 backups are wanted
filled, or stay open, is Faraz’s call — a floor at 10/15 would be group-rule data, not a code branch (§8 item 11).

⟶ **9/23 (Prompt 13 / P13R):** a slot a surgeon takes **himself** — through the Open shifts board (`claim_open_slot`,
row source `claim`) or a trade (`apply_trade`, row source `trade`), neither of which sets a lock flag — is **fixed for
the generator in both modes exactly like a lock** (every held role of that day; `generator.GEN_PERSON_FIXED_SOURCES`).
A later Generate never silently discards it; its rule conflicts are facts in `diagnostics.fixedViolations`, and it
counts in `diagnostics.fixedSlots`. An unlocked slot written in the **day editor** (source `manual`) stays regenerable —
the lock toggle there is the scheduler's choice. Editing a claimed or traded day (a note, a lock, an assignment on
its open partner role) **keeps** its source while any holder it had stays in place (P13R-2, 9/23); only replacing or
clearing every holder turns it into a `manual` row — the scheduler's explicit, audited and mailed replacement. Because
the source is one fact per day, the partner role of a claimed day is fixed with it (known limitation; guide §16.2). The
board's "Take this shift" gate is `eligibility()` with the same option set the day editor uses (a surgeon
completing his own Fri–Sun block is asked as a block member; outside surgeons are never candidates); the function checks
data integrity only (guide §16.2).

⟶ **9/23 (Prompt 14 P2) — how the lists above meet the offer periods.** From the first period (Nov 2026 – Jan 2027, part 5) the dated lists in this document live as `call_offers` rows and the engine reads them offers-first: Burchett's November list as **exhaustive** offers reproduces his governed-month whitelist exactly (he is placed on no November day he did not name, in either role) and his five superseded entries — backup 11/9, 11/14, 11/15, 11/16 (Fierce's week) and primary 11/25 (Khan) — come back as *unplaced offers* with the slot's reason (`slot-locked`) instead of vanishing; Acton's relayed list as **preferred** offers keeps his locks, lets his recurring rules fill the rest of November with every off-list placement named in `diagnostics.offers.outsideOffers` (his publish email says "trade if needed"), and reports his superseded 11/5 backup as unplaced (`holds-other-role` — he is the 11/5 primary); Khan and Sarkar as **rules-only** are scheduled exactly as before (Khan's East days, Sarkar's windows; her window days are her rules, not offers). The ER-panel locks stay locks whatever the offers say (a lock holder's off-list day is a `conflicts` entry, never a move). An offer is not a demand: whoever offers more than his share is placed to his share — the offered bonus stops there (`weights.offerBonusOverShare`, §1 Process row) — and a claim from the open-shifts board by a rules-only surgeon leaves his status alone (no offer row), while a claim by a surgeon with nothing entered is his first offer. Proof: `test/fixtures/offers-2026-11.json` + the Prompt 14 P2 blocks of `test/generator-regression.js`. ⟶ **9/23 (Prompt 14 P5) — how the lists reach the app:** every list above that falls inside the first period enters `call_offers` through the seed importer (`node scripts/import-seed.js --apply`, `docs/silvis-seed.json` `offerPeriods[]` + `surgeonRules.<id>.offerSources` tags; note `seed: burchett-email-2026-09-17` / `seed: acton-via-burchett-relay-2026-09-17` / `seed: philip-email-2026-09-20`, `entered_by scheduler`, `source email-relay`), never by hand — Burchett's November and December lists and Philip's weeks as **exhaustive** offers, Acton's relayed November days as **preferred** offers, Khan and Sarkar as rules-only, Fierce not started (no single day of his inside the period is on record); the October lists stay dated availability rows, the ER-panel author locks stay locks, and the seed keeps the statements as written (build guide §17, part 5). *Applied 9/23 through the CLI, twice: the first period with its offers and modes, then (PD, the same afternoon) the first period's row set `published` and the second period inserted (Feb 2027 – Apr 2027 — the third since the Jan 2027 row of 9/24, its end Sun 5/2 since 9/24) — build guide §17, "Live".*

## 8. Answered (9/21) and still open

**Answered by Faraz on 9/21:** shift boundary 07:00→07:00; October stays as the emails describe it (Fierce 10/12 single
day, Acton 10/23, Sarkar 10/20/22/24 — ⟶ 9/22 evening: 10/24 removed —, Burchett 10/25) and the rules generate from November; Sarkar 3–4 days per window
week, Saturday OK, never Fri/Sun, no target; Khan may be backup on East days, Mon/Wed are auto-offered, no cap (⟶ 10/11, Prompt 32: the group's soft 7 - §1 Caps); Fierce is
in the pool outside his derived weeks under his weekday pattern — Monday backup-only because primary must be on site,
weekends as Fri+Sat+Sun blocks, 14 call days/month cap, and his "10 days off" is a preference not a rule; Acton has no
specific cap (⟶ 10/11, Prompt 32: the group's soft 7 too); the office contact gets a viewer account (administration none); no compensation in the app (⟶ **reversed 9/27**: primary call pay is tracked - §1 "Call pay"); no Atwell; no APPs (⟶ 10/1: APP call days are back in a narrow form - §1 "APP call days"; ⟶ 11/17: APP shifts with hours and APP vacations - §1 "APP shifts and APP vacations").

**Scope decisions (Faraz 9/21):** dropped from Davenport — APP info/call/vacation (⟶ 10/1: APP call days are back in a narrow form - §1 "APP call days"; ⟶ 11/17: APP shifts with hours and APP vacations, Silvis's own - §1 "APP shifts and APP vacations"), Fierce's separate backup weeks, no-call
days, the vacation approval workflow, split/weighted shift accounting (⟶ 10/11, Prompt 32: Silvis has a weighted load of its own - a backup day counts half a primary day; §1 Shift accounting, §6), compensation (⟶ **9/27: Silvis tracks primary call pay, its own model** - §1). Kept — shift trades, stats with shift
counts and fairness, a running yearly tally. Carried over — office notifications, calendar sync, refresh, data management
and every safety feature. Holidays are the same DSG set, as primary + backup units.

**Answered by Faraz on 9/21 (evening, in chat with Claude Code):** Thanksgiving 2026 = Khan primary Thu 11/26 – Sun 11/29 as one unit (confirmed by Faraz 9/22 evening — open question 8, closed); the day rules do not apply on holidays and anyone may be backup unless opted out; the Davenport schedule is not out until year end, so Silvis includes Khan and avoids his most likely East days via a forecast; Fierce East primary week 11/9, East backup weeks 10/12 and 12/7; port the bones and safety features, adjust whatever will not work for Silvis. The defaults taken for every remaining ambiguity (lock semantics for open slots, whitelist months, precedence, consecutive counting, caps, weights, Fierce cap arithmetic, Sarkar minimum, day-before rules primary-only) are listed in the 9/21 orientation (history, `docs/HISTORY.md`) §3 and written into `silvis-seed.json` (`groupRules.*`).

**Answered by Faraz on 9/22 (in Cowork):** backup is open to everyone every day unless a surgeon explicitly opts out;
everyone as equal as possible; monthly caps count primary only (backup days do not count toward the 8); Khan's main
contribution is weekend primary when available, cross-referenced against all of his Davenport call; outside surgeons
("internal locums", e.g. from Davenport) can be added to the roster and written in by hand; Sarkar is primary 3–4 days
of her window week, mainly every other day, and may take a Friday as a standalone day.

**New statements received 9/22 evening (emails forwarded by Faraz):** Sarkar starts with **2 days per window week**
(the clinic manager, after meeting her; weeks Oct 19–23, Nov 16–20, Dec 14–18, Jan 11–15, Mon–Fri; open to
more later) — supersedes "3–4"; Burchett **cannot work** the 2027 weekends 1/9–1/10, 1/16–1/17, 2/12–2/14, 4/9–4/11
(1/9–1/10 and 1/16–1/17 withdrawn by him 10/10, §3).
**Faraz's reading (9/22 evening):** Sarkar's rules are **not hard and fast** at this point — she will adjust once she is
here — so her day count is a soft target and only her windows are hard; **but the two-days-a-week figure is applied to
the October locks too: Sarkar keeps 10/20 and 10/22 and comes off Sat 10/24**, which is now open. Burchett's dates
**are vacations**.

**Answered by Faraz on 9/22 afternoon (Prompt 12 T, final wording ~15:25–15:40):** Fierce's original plan stands and his
derivation rule follows moving forward (East primary = Silvis backup, Silvis primary = East backup) — he is Silvis backup
11/9–11/16, Mon 11/16 by Faraz's explicit decision ("not an inference"), so the ER-panel author's Burchett backup entries on 11/9, 11/14,
11/15, 11/16 are superseded (item 10); Khan takes 11/25 from Burchett **for 2026 only** — a locked one-off, not a rule, not part
of the Thanksgiving unit (still Thu 11/26 – Sun 11/29); the rest of the ER-panel author's November entries are imported as locks and both
November lists govern both roles.

**Notes recorded with the Prompt 12 small items (9/22):** Acton's October backup list (10/6, 10/8, 10/20) no longer governs
under the open-backup rule — his October entry is a plain (primary-only) governed month, so it only matters for an October
backfill; Sarkar may be backup on her window Fridays since 9/22 (her windows are her only hard rule; a Friday primary stands
alone - ⟶ until 10/29: her windows end on Thursday since then, item 28). Also since 9/22 (small items): an explicit dated list is never waived on a holiday-unit day — Burchett cannot hold the
Christmas unit (12/24 is off his December list; 12/25, 12/31 and 1/1 are on it) and, his November list governing both roles,
he is not a Thanksgiving backup candidate either; Philip's listed weeks are an explicit dated list too (Mon 5/31 of the Memorial Day 2027
unit is outside them, so he cannot hold the Sat–Mon unit as primary; the list binds primary only, so his backup stays possible); only the recurring weekday patterns are waived on holidays (§5).

**Answered by Faraz on 9/23 (morning):** Burchett's December list governs **both roles** — his 9/17 email gives the dates as the
ones he can take primary call or backup — so the seed's December entry becomes an object entry naming both roles (§3, Burchett);
the three published December backups off his list (12/4, 12/10, 12/18) are reassigned by hand in the day editor, nothing is
regenerated (the December report - history, `docs/HISTORY.md`). Item 16 below: TRIM. **Also 9/23 (after
the November-backups report - history, `docs/HISTORY.md`): the water-filled share is adopted** — the open spec decision the 9/22 J review left
(§6): fixed days count against the share, never a locked floor, convex deviation, both roles; the published schedule is not
regenerated (the water-fill report - history, `docs/HISTORY.md`).

**Decided by Faraz on 10/9 and 10/11 (Prompt 32) — the group's rule on monthly caps and the weighted load:** (1) **7 is
the group's soft monthly primary limit, not a hard rule** (`groupRules.defaultMonthlyCap = { preferred: 7 }`), with no
hard ceiling beyond a surgeon's own explicit cap; (2) `monthlyCap: null` and an absent key both mean the group default,
and `"none"` is the explicit no-limit; (3) the generator's primary share clip is the soft limit when set, else the hard
cap (no more "cap − 1"); (4) months already over 7 (Acton's October and November 2026) stay as published, and Totals
flags every month over 7; (5) Generate fills an over-7 day itself, giving it to the eligible surgeon with the lowest
weighted load, and the day is flagged — derived from the schedule, never stored (§1 Caps); a day no rule allows stays on
the Open shifts path; (6) trades are unchanged; (7) Burchett's own cap is a hard 7 (`{ primary: 7 }`); (8) the weighted
load counts Silvis days only, a primary day 1 and a backup day 0.5 (`groupRules.shiftAccounting.weights`), and East
primary-week days keep counting toward Fierce's cap only. Khan's and Acton's 9/21 "no cap" above and Philip's hard-8
default (item 5) are superseded. The engine: §6 and the build guide §23.

**Decided by Faraz on 10/18 — painting fix B (Prompt 32 step 5):** a "preferred days" surgeon's painted days are placed
first; until he reaches his fair share for the role and month Generate does not hold a day he did not paint against him,
and beyond his share he is kept to his painted days (the `outside-offers` penalty stands) unless no colleague can
reasonably take the slot - in each month where he painted at least one day of the period (B10). Every day he holds in the month counts against his share (review 10/18: days in another period of the same month
first). "Only these days" is unchanged, and every day he is placed on outside his painted days is still reported
(`diagnostics.offers.outsideOffers` — the Generate preview lists them, My schedule tags each "not offered"; the publish
e-mail's off-list line that is to read it is still open, build guide §17). The rule: §6 "Painting and the share"; the
engine: the build guide §17 and §23.

**Decided by Faraz on 10/18 — a dated list always stands ("List always stands"):** a "preferred days" surgeon whose
rules carry a dated list — Listed weeks (Philip's weeks: his mode defaults to preferred in a period whose `offer_modes`
does not name him, e.g. Jan–Jun 2027; the seed has him exhaustive for Nov 2026 – Jan 2027) or a month's stated list
(`explicitListMonths`) — keeps that list as his rule for the whole period: painting only adds days (an offer is a dated
row, so it lifts the list on its own date and role, and nowhere else). Found reviewing fix B's words: from 9/23 being
*submitted* set the lists aside for the whole period, so nothing held him to them in a month he painted nothing (B10:
no `outside-offers` term there) and, since fix B, in a painted month below his share either (the term waived) — in
`test/painting.test.js`'s lists fixture (a five-surgeon pool, Feb–Mar 2027; the painter has listed weeks 2/1 and 3/1,
paints one day, 2/10, and nobody else paints) the engine before this change put him on 10 primaries outside his weeks
in seed 1 (4 in February, 6 in March); now none. (The seed's Philip happened to stay inside his weeks in the runs tried —
his Aledo-week rules pull him back — but that was luck, not the rule.) "Only these days" is unchanged: its lists stay
aside and `not-offered` keeps Generate off every day he did not paint (a claim or trade skips `not-offered`, as since
9/23). This narrows the 9/23 Tue/Thu answer (build guide §17): a preferred surgeon's own rules still reach days his painting does not name,
but not days his dated list excludes unless he painted them. **Claims and trades (Faraz 10/18, "taking it counts as
painting it"):** a surgeon who is submitted for the period — either mode — may claim an open shift or take a trade on a
day outside his dated list: taking it himself is his own choice, like painting the day (`claim_open_slot` also records the
offer). The claim is read as if his dated lists did not exist — so his other rules, his recurring available days
included, still apply. That is exactly how claims and trades already worked in the live Nov 2026 – Jan 2027 period, so
nothing changes there; a surgeon who never painted (rules-only / not started) keeps his list on claims, as before. Since
revision y (applied 2026-10-20 00:41 UTC; Faraz 10/18, D1 claim parity, D2 submitted receivers only, D3 the consent stamps) a
trade records the receiver's offer the way a claim does when he agreed to it himself (a return leg only when both surgeons
agreed themselves) and is already submitted in the day's period, so his traded day off his list reads offered; a traded day it
records none for (one the scheduler accepted for him, the return leg of a trade the scheduler proposed for the giver, a past
day, a receiver listed in the period's `rules_only_ids`, a primary leg onto his No primary day, a trade accepted before the
apply) still shows as a conflict on his held slot. A claimed day does not (`claim_open_slot` records the offer — except for a claimer listed in
the period's `rules_only_ids`, whose claim writes none, so his claimed day off his list can show the same conflict).
**Imports:** the importer
retires a surgeon's month lists and their available rows only for an "only these days" period; in a preferred period
they stay beside his offers. Engine: `rules.js` (`listsAside`; the claim lift in `eligibility()`), `importer.js`
(`impOfferCoverage`); proof: `test/rules.test.js` (painting never removes a hard reason from a day he did not offer; a
claim never meets a dated list), `test/generator-regression.js` (Philip's weeks restated on the offers fixture) and
`test/importer.test.js` (a preferred Burchett keeps his November / December lists).

**Decided by Faraz on 10/18 — rest between call stretches (Acton's request; all three as recommended):** (1) **soft** —
Generate avoids leaving him only one day off between call stretches but may still do it when nobody else can reasonably take
the slot (a soft penalty in the preview); his own claims and trades are never blocked; (2) **both roles count** — primary
and backup are both call days; (3) **only between stretches** — consecutive call days are one stretch, still governed by his
max-consecutive limits (3 primary, 4 in any role); after a stretch ends, 2 or more days off before the next one are preferred;
the call days of one Fri–Sun weekend (his split Fri + Sun) and of one holiday unit count as ONE stretch, so the rule never
penalizes his own split shape. Data, not code: `surgeonRules.<id>.restBetweenStretches = { minDaysOff, weight }` for any
surgeon (Setup → Rules → Limits); Acton `{ minDaysOff: 2, weight: "medium" }` in the seed, entered in live Setup by Faraz.
On the 11/23 Jan – Jun 2027 Generate (the live rows of 10/18, seed 7, bestOf 200, rules today 11/23) the rule takes Acton's
short rests from 14 to 0 with the same call days (37 primary, 36 backup), the same share deviations and the same 3 open
slots (the two previews are in the private history folder, `preview-2027-01-04-to-2027-06-30-today-2026-11-23-{before,after}-rest`).
Engine: `rules.js` (`buildContext` → `P.restBetween`, the `short-rest` term in `eligibility()`); proof: `test/rules.test.js`
(one day off penalized, two fine, a run fine, his split fine, both roles, a holiday unit, edge-only attribution, malformed
values), `test/generator-regression.js` (the short rests restated independently on every run and equal to the preview's
entries; on 10 seeds his short rests drop from 15 to 3 in Nov – Dec and from 102 to 8 in Jan – Mar, no slot opened; the 20
seeds it ran until 10/20 - cut for the 10 s budget - read 27 to 4 and 182 to 16) and
`test/data-layer.test.js` (the words, My rules, the Setup summary read as rules.js reads the key). Readings taken: item 27.

**Still open:**

1. ~~**10/15 (Thu) primary** — the only open slot in the published schedule after the 9/23 publish (`docs/PUBLISH-2026-09-23.md`; 10/24 went to Khan in that publish, item 6); nobody's rules allow it. The group will discuss. Default: stays OPEN, shown on the Open shifts board; its backup is Burchett (locked by hand 9/23 08:38). (Imported unlocked; the generator lists it as uncovered with reasons.)~~ ⟶ **9/25: Burchett took Thu 10/15 primary with Khan as backup — set by the scheduler 9/25 15:24 CDT, primary locked** (Generate never touches a lock). ⟶ 9/26: the seed follows — `openQuestions` 1 struck with the answer plus an `answeredQuestions` line; `existingAssignments` 2026-10-15 stays the import record (primary open, Burchett backup): the live row is app-owned, so every import dry run lists it BLOCKED and every apply keeps it, as with 10/24 (item 6).
2. **Sarkar's home email** — none on record (goes into the private `silvis-contacts.md`, not here).
3. ~~Holiday unit days for 2027~~ — tiers confirmed and Monday minors absorb the weekend before (Sat–Mon), decided 9/22 evening; **decided 9/22 late (Prompt 12 AC): Thanksgiving is Thu–Sun every year (2027: 11/25–11/28) and July 4 uses its observed day (2027: Sunday → Monday 7/5, unit Sat 7/3 – Mon 7/5)**; Christmas and New Year's stay Eve + Day. Data in `holidays.units`, editable in Setup. Not yet decided: a Saturday July 4 (observed Friday; the builder default is the Friday alone; next in 2037).
4. ~~Khan as backup on ordinary Tue/Thu~~ — answered 9/22: backup is open to everyone.
5. **Philip's monthly cap** — none stated; the group default (8 primary) applies from November although his own October was 15 days. ⟶ **10/11 (Prompt 32): the group default is now the soft limit of 7 primary days a month, with no hard cap** (it was a hard 8); still open: does he want a number of his own (Setup → Rules → Philip → add the "Monthly cap" rule → "a number")? ⟶ B10 (9/23): and his **2027 weeks remain a rule** (`availableWeeks`, §3) for Jan 2027 (1/11, 1/25) and Feb–Apr 2027 until he paints them — he has no offer and no mode there, so he is *not started* and the list governs primary; ask him to paint (or set him `preferred`) before the freezes (Jan 2027: 11/23; Feb–Apr 2027: 12/21) rather than importing the weeks as `either` offers again (item 15's consequence).
6. ~~**Sat 10/24 primary** — open since Sarkar dropped to two days (Faraz 9/22 evening); who covers it (see §7 candidates).~~ ⟶ published 9/23: Khan primary, Fierce backup (generated, UNLOCKED — lock the row in the day editor if it should survive a re-Generate: the default range starts at the first open slot, 10/15, and covers 10/24). ⟶ 9/25: 10/15 is filled (item 1), so the default range no longer starts there — it starts at the first open slot on or after today.
7. ~~**Sarkar's day count after her first window** — soft target 2 for now; tighten or raise `daysPerWindowWeek` in Setup → Rules once she has been here.~~ ⟶ **answered 10/29 (Faraz, Prompt 33): raised to `daysPerWindowWeek.target` 3** after her October window (still soft, primary days only — `countsBackup` false); item 28 (d), §3 Sarkar.
8. ~~Thanksgiving 11/26–29 for Khan~~ — **confirmed by Faraz 9/22 (evening)** (Prompt 12 Z): the item-B `awaitingConfirmation` flag and the "confirm" badge are cleared; the four rows stay locked (source `faraz-2026-09-21`). Wed 11/25 stays a separate locked one-off for Khan (2026 only), not part of the unit.
9. **Backup opt-outs** — the 9/22 rule says anyone may opt out of backup explicitly; nobody has. Ask the group once.
10. ~~11/9, 11/14, 11/15 backup~~ — decided 9/22 evening: **Fierce is backup 11/9–11/16** and **Khan is primary 11/25 (2026 only)**; Burchett's four backup days and his 11/25 are superseded (in the app; the ER-panel author's document is retired).
11. ~~**October's open backups + 10/24 primary** — fill by generator (fill-open-only over 10/15 – 11/1: `scripts/preview-generate.js --backfill`, Prompt 12 T) or by hand before publishing? The backfill section of the preview lists a candidate and the alternatives per open slot; Faraz decides. (The import has eleven open backups in that range, not eight — item 14.)~~ ⟶ answered 9/23: the fill-open-only backfill ran and was published (`docs/PUBLISH-2026-09-23.md`); four October backups were then re-locked to Burchett by hand 9/23 08:38 (10/9, 10/15, 10/20, 10/22 — the October report (history, `docs/HISTORY.md`)).
12. **Burchett 10/25** — in his own 9/17 plan but not in the ER-panel author's document; confirm it stands now that Sarkar is off 10/24. (Published 9/23: Burchett primary — an import lock — with Fierce backup, generated; the confirmation is of a published row.)
13. ~~Thu 11/5 primary~~ — resolved 9/22 evening: Acton's 9/17 message gave rules and preferences, never a date list
    (the November dates came through Burchett's relay), so his November list is preferences, the whitelist comes off,
    and his rules allow Thursday 11/5 (primary 11/4–11/6, within his max of three) with someone else as backup.
14. **10/16, 10/27, 10/29 backup** — ~~open in the import~~ published 9/23 by the backfill as Burchett, Acton, Khan (generated, unlocked). The ER-panel author's 9/16 document had Philip primary and no backup there, and the open-backup list of her 9/22 document (10/15, 10/21, 10/23, 10/24, 10/25, 10/30, 10/31, 11/1) does not name them. Still to confirm: does her 9/22 document carry a backup on those three days? If so, send it and it is imported as a lock, replacing the generated holder (a manual/import row beats a generated one).
15. **Tuesdays and Thursdays are the group's structural gap.** Three of six can never take them as primary (Khan: OR
    days — ⟶ since 9/30 only within 56 days of the placement, see item 23 (k); Fierce: Clinton; Burchett: outreach except the 1st Tuesday), so every Tue/Thu falls on Acton, Philip or
    Sarkar — and with Acton now off Tuesdays (hard, 9/22 evening), **Tuesdays fall on Philip and Sarkar alone** (plus
    Burchett's first Tuesday, and Khan on any Tuesday/Thursday he has no East OR block and enters himself); Thursdays
    on Acton, Philip, Sarkar and those Khan dates. In a month where Acton is held to his list
    (November) that meant Philip alone on 11/10, 11/12, 11/24. After Prompt 12 Y (his November list is preferences) the
    sole-candidate set is the Tuesdays **11/10 and 11/24** (Philip alone — `eligibility()` on the lock-only seed with the live
    East facts, 9/23); Thu 11/12 opened to Acton, and Fri 11/13 is Philip or Khan (Acton's max 3; Khan has no East call that
    week — §3, Acton), so 11/13 is not a sole-candidate day whatever an earlier draft of this item said. Either
    accept Philip carrying them (his own October was 15 days), or ask Acton and Burchett whether their lists are
    exhaustive or preferences, or write in an outside surgeon. ⟶ Faraz 9/22 evening: **treat lists as preferences
    unless the surgeon says "only these days"** — under Prompt 14 each surgeon picks that when submitting (default:
    preferred, rules fill gaps, and they are told which days). Ask Acton about November now ⟶ 9/23: 11/10 and 11/24 primary are published to Philip, so the question is now January onward / the Prompt 14 submissions, not November. The reminder email should
    say plainly that Tuesdays and Thursdays are the days the group most needs.
16. ~~**Personal reasons quoted in this public document — Faraz's call (raised by the 9/23 overnight review).**~~ **DECIDED 9/23: TRIM.**
    The public repo carries rules only, never reasons; the reasons live in Faraz's private notes file in the OneDrive folder
    (gitignored, never copied into `docs/` or the seed). Done 9/23: §3 Acton (the Tuesday and time-off lines) and Philip (10/15,
    the full-week line) carry the bare rule / dates; the seed's `surgeonRules.s3.timeOff[*].note`, `s4.timeOff[0].note` and
    `s3.holidayRules.neverThanksgivingNote` read "off (stated 9/17)" and `s4.notes[1]` "no more full weeks (stated 9/17)"
    (importer-dropped notes — `time_off` still gets "vacation (seed)"); the review and Prompt 12 records no longer quote the old
    note text. The OneDrive `docs/` copy follows the repo (repo → OneDrive).
17. **East vacations — how far out should an unreviewed range block him? (Prompt 15, 9/23).** An unreviewed Davenport
    vacation range is treated as *away* at **any** horizon (the prompt's conservative default: never schedule someone
    who may be out of town), while the coverage strip counts the unreviewed ranges until he decides. Davenport
    vacations reach a year ahead and Generate will offer 12-month presets, so a range he forgets to review would silently
    take him off every weekend in it. Should the hard block apply only inside the next **60 days** (the strip's
    open-slot window — its unreviewed count is not windowed, so the nag already reaches every horizon), with a soft
    penalty beyond that and the nag as today? If yes it is one data key in `groupRules.eastFeed` (e.g.
    `groupRules.eastFeed.vacations.unreviewedHardDays`) and a small rules change, not a code branch per surgeon — not built.
    Also still open from the same prompt (this item is the canonical list; guide §18.5 points here): whether `claim_open_slot`
    (`CL009`), `apply_trade`'s vacation check and the `time_off` trigger should read the feed + the reviews (today they read
    `time_off` rows only, so the derived vacation is enforced client-side only — extend `claim_open_slot` in a later migration,
    or accept client-side-only and say so to the group), and that a command-line generation (`scripts/preview-generate.js`,
    and `publish-preview.js` after it) passes no `eastVacationRanges` / `eastVacationReviews` inputs (`east_feed` is
    anon-readable; `east_vacation_reviews` needs a scheduler JWT or the service role server-side) — generate from the app
    while East vacations matter. His first action after the deploy: *Refresh from Davenport*, then **home** on
    the range over his Silvis Thanksgiving unit (the rest as he decides).
    ⟶ **10/14 (Prompt 31 Part A, decision 17):** the `time_off` trigger leg is answered - the 9/30 vacation guard counts the
    derived ranges, and revision x (applied 2026-10-19) has it read them through the database's derived rows; `claim_open_slot`
    (`CL009`), `apply_trade` and `call_offers_guard` (`OF002`) stay client-side only for an East vacation (out of Prompt 31's
    scope - a later migration, or say so to the group). The 60-day horizon and the command-line path above stay open.
    ⟶ **11/22 (Prompt 37):** the command-line preview (`scripts/preview-generate.js`) now passes the East vacation ranges from
    the cached feed rows, as the app does; the review rows still need a sign-in, so it reads every range as unreviewed - a
    vacation, stricter than the app for a range reviewed *home* - and it reads no offers or periods (rules only). The
    publish script's own preflight still passes none (more permissive, never stricter). The 60-day horizon stays open.
    ⟶ **11/30 (Prompt 41):** the command-line path is answered - both tools build the rules context through one copy
    (`scripts/live-ctx.js`), so the publish preflight reads the East vacation ranges too, and with `--signed-in <file>` (the
    signed-in rows saved once as one JSON file - private: both tools refuse it, and anything built from it, inside a git
    checkout) both read the reviews, the offers and the periods exactly as the app does. The 60-day horizon stays open.
18. **Sarkar as backup inside her windows under the convex term (raised by the 9/23 WF review).** A candidate with no
    target for a role — the windows surgeon as backup (§6, item N: no backup target) — carries a zero deviation delta, so once
    every pool member stands at or above his backup share she becomes the preferred backup on a window day (the what-if hands
    her Fri 11/20). Legal since 9/22 (backup allowed inside her window; §3, Sarkar). Ask the group: should she take backup on
    her window days at all, and if not, should a no-target candidate carry a flat soft weight for that role? Either answer is
    data — her `backupOptOut` / a `groupRules` weight — never a name branch. Not changed for now. (⟶ 10/29, item 28: Fri 11/20
    is outside her window now, and Faraz's 10/29 decision puts her on backup on three window days - Wed 11/18, Mon 12/14, Thu
    12/17, through his apply script (item 28 (e)); the generator question, a no-target candidate's backup weight, is unchanged.)
19. **Philip's H2-2027 weeks (audit RG-7, 9/23).** His `availableWeeks` list ends with the week of 2027-06-28, so any Generate whose end passes 2027-07-04 has no Philip primary at all from 2027-07-05 on (today only the 12-month preset, ending 2027-09-30; after the milestone the 9- and 12-month presets) — ask him for his July–December 2027 weeks (and confirm the 6/7 tentative vacation) before such a run and enter them in Setup → Rules → Philip → availableWeeks (blob data; no seed change needed for the live app); the generator warns when a range outruns the list.
20. **Offer modes per surgeon for the first period (Nov 2026 – Jan 2027) — defaults set 9/23 (Prompt 14 P5/P6),
    confirm.** Burchett and Philip **exhaustive** (Burchett's November list was published by the ER-panel author as his days and his
    December list governs both roles since 9/23; Philip's listed weeks are a whitelist — item T), Acton and Fierce **preferred**
    (Acton's relayed November days are preferences — item 13; Fierce's single days are extras on his pattern), Khan
    and Sarkar **rules-only** (East feed; windows — her two days a week are a soft target, not offers; ⟶ three since 10/29,
    item 28). Data, not code:
    `docs/silvis-seed.json` `offerPeriods[0].offerModes` / `rulesOnly` → `call_periods.offer_modes` / `rules_only_ids`
    through `node scripts/import-seed.js --apply`; from the next wave each surgeon sets it in the painter (the seed's
    keys win on a re-import — `offer_modes = coalesce(call_periods.offer_modes, '{}') || excluded.offer_modes` — so
    app-set modes for others are kept, but **once a surgeon has set his own mode in the app, remove his key from
    `offerPeriods[0].offerModes` before the next seed apply, or the apply overwrites his choice**). Two consequences
    of the defaults to confirm:
    (a) under exhaustive a plain list is `either`, so Philip's weeks limit his **backup** to the listed days too
    (before the period the weeks whitelist governed primary only, backup open to everyone; Burchett's December list
    already governs both roles since 9/23 — the object entry — so nothing changes for him) — `rolePref: "primary"` on
    the `offerSources` tag, or `preferred`, restores the old reading; (b) Fierce has no dated day inside the period on record (10/12 is October; 11/9–11/16 are his derived
    week plus the 11/16 decision, locks), so he reads **not started** and is reminded on 9/29 unless he paints or
    Faraz relays days for him. **Time-coupled:** a changed answer lands as a seed re-import, which the database refuses
    for this period's offers from 2026-10-02 on (OF003) — settle before the close, or wait for the UI wave (no
    scheduler entry path exists before it: the CLI runs as postgres, so OF003 refuses it; the only pre-UI alternative
    is a scheduler-JWT REST write). The 10/2 deadline is the only safe answer window. ⟶ **9/23 afternoon (PD): moot for
    this period — its schedule is published and its row reads `published` (the modes above stayed the seed's; a regenerate
    over Nov–Jan would still read the 79 offers, status does not gate the engine). The next answer windows are
    Jan 2027 (1/4 – 1/31; freeze 11/23, publish by 12/7 — Faraz created it 9/24) and then Feb 2027 – Apr 2027 (2/1 – Sun 5/2
    since 9/24; freeze 12/21, publish by 1/4): neither row carries a rules-only list or modes (the preset's shape) — each
    surgeon chooses in the painter, or Faraz lists them in `offerPeriods[1]` / `offerPeriods[2]` before an apply.**
    ⟶ **9/30 (Faraz): one six-month period, Jan 2027 – Jun 2027** (1/4 – 6/30; freeze 11/23, publish by 12/7; Fierce's
    rules-only choice for January carries over) — the Feb 2027 – Apr 2027 row folds into it and is deleted (§1 Period
    row; `docs/SCHEMA-REVIEW.md` 2026-09-30 data change - applied 2026-10-01 04:33:12Z).
    ⟶ **11/22 (Faraz, Prompt 36): that period is cut back to Jan 2027 – Apr 2027** (1/4 – Sun 4/4; freeze 11/23 and publish
    by 12/7 kept; Fierce's rules-only choice covers the period) - §1 Period row, item 31.
21. **The offer deadline notice — DECIDED 9/27 (Faraz: keep 42; yes to the six-week e-mail); CHANGED 9/30: 14 days and [14, 3].**
    ⟶ **9/30 (Faraz: "October 12 is too soon"):** `noticeDaysBeforeClose` **14** and `remindDaysBeforeClose` **[14, 3]**
    (set live in Setup by Cowork on 9/30 at 20:32 CDT - 10/1 01:32Z; the seed mirrored them the same evening), so for the Jan 2027 – Jun 2027 freeze (11/23) the e-mails go
    on **11/9 and 11/20** and the in-app notice starts 11/9. The 9/27 text below is the record of the 42-day decision.
    ⟶ **Prompt 26 (Faraz 9/30) - the heads-up before a freeze: vacations in, painting optional** ("the generator makes most of the decisions and less work to paint"). Wording, audience and labels only - no rule, offer, period or `offer_status()` change. The cron's reminders (daily-reminder mode `offers`, 14 and 3 days before the freeze) go to **every pool surgeon** with a linked account and an e-mail (schedule updates on), **whatever their offer status**: subject "Silvis call - the <period> schedule is built from your rules on <Mon 11/23>", body "Before <freeze>, enter your vacations for <period> in the app. If there are days you'd like to work, or can't, paint them too. Otherwise there is nothing to do - the schedule follows your rules."; the **last call** (the smallest of two or more offsets - 3 days) says the same in one line with the days left; the **office coordinators** get the first one (14 days) in their own words ("when one asks you, enter it for them under Time off"). In the app the deadline notice says the same with "Enter vacations" and "Paint days (optional)" and shows to every pool surgeon on My schedule from `noticeDaysBeforeClose` (on the Calendar while urgent); the nav's count badge is gone; "not started" reads **"following your rules"** to the person and "following their rules" to the scheduler; the freeze roll call (the cron's close summary, the Periods box, Close now) lists who **painted days** and who **added vacations** (time off overlapping the period) and everyone else as following their rules - never "missing" or "never answered". The Periods "Remind" button sends the same first heads-up to any pool surgeon.
    Faraz: "add a 6 week warning for choosing shifts so that
    the new schedule can be produced at least 4-6 weeks before". Read as: choices freeze **6 weeks before a period
    starts** (`closeWeeksBeforeStart` 6, unchanged), the schedule is due **4 weeks before** it (`publishWeeksBeforeStart`
    4, unchanged), and the warning is an **in-app notice from 6 weeks before the freeze** (12 weeks before the start) for
    anyone not started on an open period — `groupRules.offerPeriods.noticeDaysBeforeClose` **42** (seed `openQuestions`
    18, decided; editable in Setup → Rules as JSON) — **kept at 42**. **The e-mail at the same moment: yes** —
    `remindDaysBeforeClose` **[42, 14, 3]** (seed since the 9/27 ship). The in-app "urgent" window (the Calendar rows)
    is its own key, `groupRules.offerPeriods.noticeUrgentDaysBeforeClose` **14** (default 14 in `helpers.js`
    `OP_NOTICE_DEFAULTS`), so the six-week e-mail does not put the notice on the Calendar for all six weeks.
    **How the live value gets set (data, no deploy):** in the app, Setup → Rules → **Advanced** → **Edit group rules as JSON** (Prompt 24, 10/1; was Group rules → Edit as JSON) → set `offerPeriods.remindDaysBeforeClose` to `[42, 14, 3]` (`noticeUrgentDaysBeforeClose` is optional — absent reads 14) → Apply JSON → **Save group rules**. The deployed
    `daily-reminder` (mode `offers`) reads the live blob's `groupRules.offerPeriods` every morning (13:00 UTC), so the
    next run uses it — no redeploy (its built-in default stays [14, 3], the mirror of `helpers.js` `OP_PERIOD_DEFAULTS`,
    used only when the blob has no list). A later seed apply carries the same values (the seed's block equals them), so
    it changes nothing there. What the cron then does: on the exact mornings `offers_close_at` − 42 / − 14 / − 3 it
    e-mails each pool member whose status on that `upcoming` period is *not started* (linked account with an e-mail,
    `schedule_updates_email` not off) — for Jan 2027 (freeze 11/23) on 10/12, 11/9 and 11/20; for Feb – Apr 2027 (freeze
    12/21) on 11/9, 12/7 and 12/18 (so 11/9 can bring two notes, one per period). Caveats: *not started* people only
    (rules-only and submitted get nothing); exact days only (a period created after its 42-day mark never sends that
    one, a missed cron morning is not caught up); the mail's footer lists the offsets as "42 and 14 and 3 days" (the
    deployed composer joins the list with "and"; wording only).
22. **Call pay (Faraz 9/27) — the defaults taken; each is a setting in Setup → Pay rates (`call_pay_settings`), none a code
    branch.** (a) The stipend is **per primary 24-h shift** (a monthly stipend is not modelled - say so if it is monthly);
    (b) the call-in rates are paid **only when the primary is called in** that day (`callin_required_weekday` /
    `callin_required_weekend_holiday` = on) - or on every call day?; (c) the activation rate is **per hour worked** (weekday:
    the after-hours hours the surgeon enters; weekend / holiday: all hours) - or per call-in (`activation_unit`)?; (d)
    **Friday is a weekday** for pay (weekend days Sat + Sun); (e) **every day of a holiday unit is a holiday** (Christmas Eve,
    New Year's Eve, the Thanksgiving Fri-Sun, a Sat / Sun a Monday minor absorbs) - switched off, units stop affecting pay (a
    "named day only" list would be a later setting); (f) what counts as "after-hours" on a weekday is the surgeon's own entry;
    (g) call-ins stay editable (no month lock after payroll); (h) wRVU conversion is not tracked yet (room is left for it).
    ⟶ **Answered 9/27 (Faraz, the build report):** the stipend per primary 24-hour shift, call-ins editable (audited) and
    surgeons reading the rates are kept as built; Friday, holiday-unit days and the call-in requirement are switches Faraz sets
    with the rates. New: (i) the office coordinator reads pay read-only (Totals → Pay + CSV); (j) a per-surgeon "Paid by the
    call stipend" switch, default on (Faraz sets who is off).
23. **Khan's 9/30 preferences (Prompt 23) — the readings taken; each is data in `surgeonRules.s1` / `groupRules.weights`,
    none a code branch (§3 Khan).** ⟶ **ACCEPTED as built (Faraz, 10/1 3:30 PM)** - every reading below stands as it is.
    (a) **A standalone Friday is a weekday** — it earns the weekday bonus and does **not**
    count toward the 2-weekend cap (Cowork's reading of "M-F", 9/30); if a Friday should count, `weekendCap.days` takes
    `["Fri", "Sat", "Sun"]` (data, default `["Sat", "Sun"]`). (b) **DSG backup days count** toward the cap: in the weeks the
    Davenport group is backup, his own shifts are East-busy days while `eastFeed.eastBackupCountsAsBusy` is true (his seed
    value), and the forecast always derives them that way; a backup week with no shift of his adds nothing. (c) **Silvis
    backup does not count** (`weekendCap.roles ["primary"]`). (d) **An East-busy day does not complete his Silvis pair**: a
    Silvis Sunday alone after a DSG Saturday is a lone Sunday (`lone-weekend-day`) — the rule reads his Silvis shapes; if a
    DSG day should complete the pair, that is a one-line engine change (the partner held OR East-busy) — say so.
    (e) **The notice's "today" is the day the context is built** (Central date): Generate builds a fresh one per run, the day
    editor per draft; the app's main context is rebuilt whenever its data change, so a claim or trade made just after
    midnight on an untouched session can read yesterday's date — at most a one-day shift at the 56-day edge. ⟶ *Review
    10/1:* the notice applies to **new** placements only — a Tue/Thu he already **holds** reads the soft
    `hard-never-beyond-notice` term inside the notice too, so a legal far Tue/Thu never turns into a hard violation as the
    date approaches (fill-open-only `fixedViolations`, the publish CLI's preflight, the day editor's saved holder). ⟶
    *Review 2 (10/1):* "holds" = held on the **standing** schedule the caller declares, snapshotted when the rules context is
    built (`ctx.heldSchedule`): the published / saved rows (the app's main context; the day editor passes the saved rows
    for its draft; the publish CLI the live rows), or the rows a fill-open-only run keeps. It is **never** read on the
    working schedule: a preview's own new rows and every slot Generate places itself are new placements, measured from
    today (the first review's reading took the holder from the evaluated schedule itself, so the publish preflight - whose
    context is the live rows with the preview laid over them - read every preview row as held: a never-published Khan
    Tue/Thu inside the notice passed it, and Generate's own hard-violation check could not see a within-notice placement of
    its own). The flip side: a Tue/Thu written in by hand inside the notice and then saved reads soft from then on (the
    override was recorded when it was made). (f) **No backup
    term in weekdays mode** (the 9/22 weekend-backup penalty has no mirror). (g) **The cap is soft at 10 per weekend over**
    (strong) — Faraz may raise `weekendCap.weight`; it never blocks. ⟶ *Review 10/1:* exactly 10 per weekend over — a new
    weekend pays 10 when its month then counts more than 2, and the terms of a finished schedule add up to 10 × (weekends
    over 2) (the latest weekends carry them; East and locked weekends count first). It used to read 10 × (weekends over 2)
    on every Silvis weekend of such a month. ⟶ *Review 2 (10/1):* a candidate day of a weekend that **already counts**
    through a day he holds (a Saturday beside his locked lone Sunday) pays **0** - it adds no weekend (it used to pay 10).
    (h) **A Tue/Thu beyond the notice costs +3**
    (`weights.hardNeverBeyondNotice`, = medium): at the **default** `weekendContribution` 3 it equals the −3 weekday bonus
    (net 0 against Mon/Wed's −2), so his Mon/Wed fill first and a far Tue/Thu goes to him only where he is the better choice
    on the share. It cancels the bonus only while `weekendContribution` is 3 — raising `weekendContribution` in Setup makes a
    far Tue/Thu net negative (preferred over a colleague) again unless this weight is raised with it. The evidence (the 10/1
    Jan – Jun 2027 previews on the live inputs, rules today 11/23 — the period's generation day; files in the private run
    folder of 10/1): at **3**, Khan's primaries read **Mon/Wed 18, Tue/Thu 9**; at **5** and at **10**, **16 and 8** (the
    same eight Tuesdays/Thursdays both times — the nine of the weight-3 run minus Thu 2/18). The weight-2 run of that evening
    is not kept (the weight-3 rerun reused its file name); its reading — more Tue/Thu than Mon/Wed (17 against 11 in the
    commit record), a far Tue/Thu netting −1 against a colleague's 0 — cannot be re-checked from the files. With rules today
    10/1 (more dates beyond the notice) the weight-3 run read Mon/Wed 18, Tue/Thu 11. Setup → Rules → weights moves it.
    (i) **The day
    editor:** the first of his Sat/Sun pair saved alone reads `lone-weekend-day` until the partner is saved (an override with
    the visible warning, like any hard rule), and the editor showed the new codes raw (the UI's reason glosses were an
    index-source follow-up). ⟶ *Done 10/1 (follow-ups of the 10/1 queue; wording revised by its review):* the reason
    glosses word them, one clause each (no dash or brackets of their own - the editor prefixes "Name - ", the trade text
    appends the date in brackets) - `lone-weekend-day:Sat` "a Saturday alone as primary, without its Sunday" (the painter's
    words: his own rule, primary only), `weekend-cap:2` "past the soft weekend cap of 2 a month" (tag "over weekend cap 2"),
    `hard-never-beyond-notice:Tue` "Tue is a never-on day, allowed with a soft penalty far ahead or when already held" (tag
    "never-on Tue: far ahead or held" - rules.js gives the term beyond the notice and to a slot he already holds on the
    standing schedule, however it was placed, so the words claim neither), `weekday-primary` "weekday primary (contribution
    bonus)"; a soft code with no long words reads its short tag on the claim sheet and the board chip instead of the raw code,
    and the soft codes a claim can carry have long words there (`avoid-row`, `recurring-avoid`, `auto-offer-weekday`,
    `pattern-mismatch`, `under-target`); the dropdown option of an ineligible holder keeps the raw code by design. ⟶ *Review 10/1:* his own held Tue/Thu inside the notice shows as an eligible
    holder (item (e)). ⟶ *Review 2 (10/1):* the editor judges "held" on the **saved** rows, not the draft: his saved day
    stays eligible even after the draft is switched to someone else and he is picked back (the first review's reading asked
    for the override there), while picking him **new** on a Tue/Thu inside the notice is hard and goes through the Override
    panel - and after that pick he still shows as ineligible with the override tag, like any overridden pick. Known
    difference (conservative, no code change): `scripts/day-edit.js` judges each edited role on a draft with that role
    cleared, so re-saving (e.g. re-locking) his own saved Tue/Thu inside the notice from the CLI is judged as a new
    placement and refused without `--override`. Clearing one day of his Sat/Sun pair in the
    editor leaves the partner day lone without a warning (the editor judges the edited day only). (j) **The Open shifts board** shows a weekend filled with the new `friday` pattern
    as plain "weekend" (the board's pattern words and the daily-reminder mirror know block / split / daily). ⟶ *Done 10/1
    (follow-ups of the 10/1 queue), client half:* the board's Unit column, its Copy list and the publish / "Email the group
    now" e-mails word it "weekend, Friday on its own" (`helpers.OPEN_SLOT_PATTERN_WORDS`; `lastGenerate.weekendKinds` now
    keeps `friday`). The Monday cron e-mail (daily-reminder, deployed v7) still reads it as plain "weekend" until its
    prepared v8 is deployed (branch `feat/weekend-pair-claim`). The pattern is the weekend's **primary** kind, shown on its
    backup slots too, like block / split / daily before it - except `friday`, a primary-only shape: a backup slot of such a
    weekend reads plain "weekend" (review 10/1). (k) **Consequence
    for §8 item 15:** a Khan Tue/Thu more than 56 days out is now a (soft) candidate — the Tuesday/Thursday gap eases for
    periods generated more than eight weeks ahead (the Jan – Jun 2027 period is generated around 11/23: its January dates
    through 1/18 stay hard for him, later ones soft).
    ⟶ **Review fixes (10/1, same branch):** (l) **someone else's Sat–Sun block beside his lone Friday** pays that
    surgeon's style mismatch (+3) unless he carries `standaloneFriday` — a block-style holder (Philip) included: the unit
    choice used to charge a block-style holder nothing while the per-day check and the diagnostics' `styleMismatch` flagged
    him (in the 10/1 Jan – Jun previews, all 6 `friday` weekends of the rules-today-10/1 run and 6 of the 8 of the
    rules-today-11/23 run were Khan's Friday + Philip's Sat–Sun, each with Philip in `styleMismatch`; §4 item 4).
    ⟶ *Review 2 (10/1), known pre-existing inconsistency (no code change):* a **reduced** weekend unit (two of Fri–Sun
    present - a holiday unit takes the third day, or Generate's fallback dropped a day nobody may take) still scores a
    block-style holder's block of the present days with **no** mismatch in the unit choice (`weekendUnitPatterns`' block
    loop: two present days = a block for a "block" style), while the per-day check charges him `pattern-mismatch:block` on
    each day (he does not hold the third day) and that is what the final evaluation reads. Aligning the two needs a holiday-cut
    vs. dropped-day distinction in the unit choice (the cut weekend is his whole block), not a one-liner - left for a later
    pass.
    (m) **Trades and gives:** his primary Sat + Sun are one unit on the Trades card (the card's "weekend-block" unit, named
    "weekend pair"; his Fri–Sun stays the "weekend block") — a surgeon cannot give or trade one day of the pair (he is told
    it splits the unit), the scheduler is asked to confirm a split, and the receiver is checked over both days with the
    other assumed. Not covered: the **Open shifts board's Take** judges one day at a time, so an open Saturday + Sunday
    cannot be taken by him as a pair there (he is refused each day alone with `lone-weekend-day` — the same shape as
    Fierce's block-only Fridays); the day editor (item (i)). (n) **Generate:** when a weekend has no full pattern and the
    Saturday is his alone (nobody else may take it), the fill keeps the Saturday with its open Sunday as his pair instead
    of dropping it (before: the Saturday stayed open beside the open Friday and the Sunday went to someone else).
24. **The yearly holiday plan's inputs and readings (Prompt 25, Faraz 9/30; §5) — default taken, confirm.** (a) **Khan off
    Christmas in both roles** (the standing Davenport Christmas call): `surgeonRules.s1.holidayRules.holidaysOff
    ["Christmas"]` in the seed — data only, the plan and the generator both read it; without it the standing East rule
    blocks only his Christmas primary. (b) **The 2026 Memorial Day, July 4th and Labor Day holders** (before the app),
    from the office, into `groupRules.holidayPlan.history` (`{ year, name, primary, backup }`, roster ids). Until then
    nobody has a minor on record: who is a 2027 minor primary or backup follows from the majors (rule 3), and which minor
    each one gets is a seeded draw among equals. ⟶ 10/1 (Prompt 25 review), two more: (c) **the reading of tie 2** ("the
    longer unit to whoever had the shorter one last year"): default taken — the sum over the pool of last year's days in
    the tier × this year's days (the rearrangement reading; a surgeon with no unit last year adds 0 either way). It gives
    the 2027 majors Thanksgiving Sarkar / Khan and New Year's Fierce / Acton; a pairwise reading that leaves the
    no-unit surgeon out ("of two surgeons who both had a unit, the one with fewer days gets the longer one") gives
    Cowork's order instead (Thanksgiving Fierce, New Year's Sarkar). ⟶ **Decided 10/1 3:30 PM (Faraz): keep the planner's
    answer** - Sarkar Thanksgiving, Fierce New Year's 2027 (the sum reading stays the code's). (b) is waiting for the office's
    answer (the 2026 minor holders); (d) and Accept Plan 2027 stay open. (d) **Should the rules engine read an accepted
    holiday-plan row as the holder's own availability** (so Generate stops listing the waived ones and a trade of a plan
    unit is judged like the plan)? Default taken: **no** — kept as locks, listed as lock violations (§5 *After Accept*);
    changing it is an engine change (`rules.js`), not data. Known gap (review G), narrowed 10/1 (second review S1): the
    change notices of an Accept or swap whose write failed or met someone else's change are held and still **not sent
    on their own** — the plan card shows *Send the held change notices (N)* while a year has held days, and the
    scheduler presses it once the header shows *Saved* (or Accepts that year again); the held days live in this device's
    memory only, so a reload before that drops them (nobody is told). A plan day that landed and was then changed by
    someone else before the button was pressed is dropped too (its holder sees the current row). Seed `openQuestions` 21.
25. **No-primary days (Prompt 28, 10/1) — readings taken, confirm.** (a) **No primary painted over an Either offer removes the offer** - it is not turned into a Backup offer (paint Backup too if wanted); the other way round, Primary or Either painted on a No primary day lifts the mark. (b) **"Only these days" (exhaustive) mode:** a No primary day is not an offer - he must paint Backup on it too to be placed as backup there (review 10/1: the painter says so while that mode is on for the month shown - the legend, the tap hint and the "replaced" note - instead of "backup still fine"). (c) **Past days are refused for the scheduler too** (like an offer, OF001); the freeze spares the scheduler only. (d) **A vacation day may carry a No primary row** (harmless: the vacation still blocks both roles). (e) **The 13 Jackson County rows carry the public note "Jackson County"** - CLAUDE.md keeps reasons out of anon-readable tables; the painter writes no note; blanking the note is Faraz's call (nothing was changed live). (f) **The seed's October backup-only rows include 10/15**, which he holds as primary since 9/25 - harmless (the lock stands); a seed-sourced row he clears returns on the next seed apply unless `surgeonRules.s2.explicitBackupOnly` is edited too.
26. **East vacations seen by everyone signed in + the daily server refresh (Prompt 31 Part A, Faraz 10/9) — DECIDED 10/14: (a), the
    derived function; the other 16 defaults taken as the report-first findings of 10/13 recommended, each reversible.** (1) **(a) the
    derived SQL function** (item 5): one reading in the database, `silvis_derived_vacations()`, which the signed-in display and the
    vacation guard read - nothing written to `time_off`, so no orphan rows (option (b), marked `time_off` rows, would have broken the
    on-call trigger's "never block", kept the ranges in a table the public page reads, and left them editable by the office). (2) It
    returns the away / unreviewed rows only - the person and the dates, no East column. (3) The guard's *home* reading is an exact
    match on the merged range, as the app reads it (stricter only for a stale *home* row). (4) ONE SQL function,
    `east_vacation_reset_stale(p_from)`, does the review resets of both refreshes; since revision aa (applied 2026-10-22 04:50 UTC -
    build guide section 25.4) it keeps every review of an East person the cache holds no range of ending on or after `p_from`, with one
    `eastvac.reset.kept` audit row. (5) Every refresh writes an `east.refresh` audit
    row (the server's with actor `cron`), which the scheduler reads in Setup → East feed; Setup calls the East feed stale after 2 days
    (was 14). (6) The scheduler's calendar keeps the diamond only on those days (no dot as well) - since 10/21 the vacation bar, "Khan?" while unreviewed. (7) Everyone else reads "on
    vacation" for such a day on the open-shifts board, the claim and the trade card (it read "not available"). (8) The existing
    words - "Off: Khan", "Vacations: Khan", "on vacation" - and no new literal. (9) `?public=1`, the share page and print stay
    `time_off` only (item 4), so a signed-in grid can show a vacation (a dot until 10/21, the vacation bar since) the printout does not. (10) The East person's away / unreviewed
    ranges join his "My vacations" as read-only lines; his East card stays. (11) Every East / Davenport / DSG word non-schedulers saw
    (the Mine / Following E / O / F / EV badges and their legend, the East card titles, the offer painter's "East busy" words) is
    the scheduler's only (reverses the 9/24 "unchanged on purpose"). (12) The read-only lines say "set by the scheduler". (13) The
    app reloads the East cache when the derived rows change (no extra request; an away / home tap reaches everyone within about
    60 s). (14) No delete of a cached week the Davenport app removed (deferred - it needs the silent-empty guard first). (15) The
    refresh window is Part B's (`eastRefreshWindows`), mirrored in the server function. (16) The cron job `silvis-east-feed-daily`
    at `30 10 * * *` UTC (05:30 CDT / 04:30 CST), `timeout_milliseconds` 60000, gated by the cron secret only, with a dry run for
    the post-deploy proof. (17) Server enforcement of an East vacation in `claim_open_slot` / `apply_trade` / `OF002` stays out
    (item 17). Status: built and merged, the client live since 2026.10.18b; the database part (revision x) report-first, applied
    2026-10-19 22:53 UTC (Faraz's `apply-east-vacations.sh`); the server refresh `east-feed-refresh` deployed 2026-10-20 01:42 UTC
    (v1, Faraz) with its cron job `silvis-east-feed-daily` (`edge-functions/README.md` section 3); its first scheduled run
    (2026-10-20 10:30 UTC) observed - its `east.refresh` audit row, `ok` true - build guide §25,
    `docs/SCHEMA-REVIEW.md` "2026-10-14 - East vacations". **Still open:** (i) an East-code surgeon who is not the scheduler would read "set by the scheduler" on ranges he
    decides himself (the wording fits Khan, who is both) - what should his own lines say? (ii) Phantom weeks (decision 14). (iii) How
    far out an unreviewed range should block (item 17's 60 days).
27. **Rest between call stretches (Faraz 10/18, Acton) — readings taken, confirm.** Faraz decided the three questions (above,
    "Decided by Faraz on 10/18 — rest between call stretches"); these readings are the defaults taken beyond them, each data or
    a one-line change. (a) **Days off are calendar days with neither role** — a vacation day is a day off. (b) **The days before
    the range count:** a published or locked call day before Generate's first day ends a stretch like any other (the rest across
    the range edge is judged). (c) **Transitive stretches:** a holiday unit and the weekend it shares a day with are one stretch
    (Christmas 2026 Thu–Fri + Sun 12/27; New Year's 2026 Thu–Fri + Sun 1/3); the weekend is the group's weekend unit
    (`groupRules.weekendUnit.days`, Fri–Sun). (d) **The weight:** `medium` per missing day off and per side — with 2 days that
    is 3 for one day off, 6 when a lone call day has one day off on both sides; a `minDaysOff` of 3 would cost 2 × medium for
    one day off and 1 × medium for two. (e) **Where it shows:** on the call day on each side of the short rest (the earlier
    stretch's last day and the later one's first), so the preview lists each short rest twice — the two dates it sits between —
    and the run's score counts it on both days, like a back-to-back weekend; a rest next to a locked day or across the range
    edge is listed and scored once (Generate scores only the days it placed). A published or locked day reads the note too once
    the rule is live: the day editor, the board, the claim sheet and the trade card show "short rest: 1 day off" / "only 1 day
    off between call stretches" on such a day (his published October / November days include some), but a locked slot never
    enters Generate's score or its soft list; and a trade partner suggestion ranks a colleague with fewer notes first, so a
    swap that would leave him one day off ranks him lower. (f) **A holiday unit whose days are not consecutive** (Setup takes
    any list; none in the seed): his call days of the unit are one stretch, and so is any call day of his between two of them; a day
    listed in two units is the last one's, as everywhere in the engine (review 10/18).
28. **Sarkar's November and December weeks, and her rules (Faraz 10/29, Prompt 33) — DECIDED; APPLIED 2026-10-30.** (a) **No Friday call** in either
    week; she is on call **Monday to Thursday**, primary on most of those days as her target (3) says and backup on the rest -
    three primaries in November; December holds two by Faraz's choice (c). (b) **November:** Mon 11/16
    primary (from Acton, a locked holder), Tue 11/17 primary, Wed 11/18 backup (from Burchett, a locked holder), Thu 11/19 primary
    — three primaries, the most her hard limit of 2 in a row allows in four days. (c) **December:** Faraz (Khan) gave her his
    traded Wed 12/16 primary instead of Burchett's 12/14; with her Tue 12/15 and Thu 12/17 that would be three primaries in a
    row, so the **Thu 12/17 primary goes to Acton** (the only surgeon eligible that Thursday - nobody else can take Tue 12/15
    either) and she is backup on Mon 12/14 (from Acton) and Thu 12/17 (from Philip): Mon B, Tue P, Wed P, Thu B. Burchett
    keeps the 12/14 primary; Acton gives up the 12/14 backup and takes the 12/17 primary; Philip leaves the 12/17 backup,
    which also brings him back to his December backup cap of 7 (he held 8 - the live read of 10/29 evening, 2026-10-30
    02:15Z, confirmed by a read-only query the same night). Her December week holds
    two primaries, one under her target of 3, by that choice (Generate's diagnostics read it as under its target, as
    expected). Her only November-December roles before the edits were 11/17 P, 11/19 P, 12/15 P and 12/17 P (the same read) -
    none on Fri 11/20 or Fri 12/18 - so nothing of hers falls outside the Thursday-ending windows. Every edited role is
    locked; the 12/16 row keeps its `trade` source (Acton's backup is unchanged), as the day editor does. Tallies (the same
    read): November - Acton one primary fewer, Burchett one backup fewer, Sarkar 2 -> 3 primaries and 0 -> 1 backup;
    December - Khan 4 -> 3 primaries, Acton 6 -> 7 primaries and 7 -> 6 backups, Philip 8 -> 7 backups, Sarkar 2 primaries
    and 0 -> 2 backups; nobody else moves. (d) **Her rules** ("Put her rules
    in best you can"): windows end on Thursday (11/19, 12/17, 1/14), `daysPerWindowWeek.target` 3, `preferAlternateDays` and
    `maxConsecutiveAnyRole` removed (her §3 entry; the seed carries the same values since 10/29; item 7 struck). (e) **How it
    lands:** one apply script Faraz runs (the rules, then the five November / December days - six roles: her five and Acton's
    12/17 primary - as two day-edit batches, 12/16 only after
    12/17 has moved, because the tool gates a batch as editor saves in date order); nothing was written by Claude Code.
    ⟶ **APPLIED 2026-10-30 (Faraz, `apply-sarkar-weeks.sh` from its worktree pinned at ed69b53; started 11:32:21Z, result
    APPLIED AND VERIFIED):** her rules at 11:32:49Z (the blob's `updated_at` 2026-10-30 11:32:49.39044+00;
    snapshot `e2d93aed-f180-4368-a944-349bb3003543`, `rules_edit`; one `rules.edit` audit row), batch 1 at 11:32:59Z (11/16, 11/18,
    12/14, 12/17; snapshot `e2bbf16b-d002-4b1e-a97a-e6cc8839a047`, `day_edit`; six audit rows - four `schedule.day_edit` and
    two `schedule.lock`, the 12/14 backup and both 12/17 roles), batch 2 at 11:33:04Z (12/16;
    snapshot `0e66e68d-ee77-4981-97c4-374db1aa1de3`, `day_edit`; a `schedule.day_edit` and a `schedule.lock` row); verify-rls 657
    passed, 0 failed. No notification row was queued and no e-mail was sent (the day editor writes none - telling the group is
    Faraz's). Read back by Claude Code at 11:37Z (read-only queries): Mon 11/16 P (locked), Tue 11/17 P, Wed 11/18 B
    (locked), Thu 11/19 P, Fri 11/20 not hers; Mon 12/14 B (locked), Tue 12/15 P, Wed 12/16 P (locked, `trade`), Thu 12/17 B
    (locked, Acton's primary locked), Fri 12/18 not hers; 112 `schedule_days` rows; her rules: windows 11/16-11/19,
    12/14-12/17 and 1/11-1/14 (October's 10/19-10/23 kept), `daysPerWindowWeek` target 3 (`countsBackup` false), no
    `maxConsecutiveAnyRole`, no `preferAlternateDays`; the tallies (c) names read as it says (November: Sarkar 3 P / 1 B;
    December: Khan 3 P, Acton 7 P / 6 B, Philip 7 B, Sarkar 2 P / 2 B). Her 11/17, 11/19 and 12/15 primaries were hers before
    the run and stay unlocked. The rollback (Faraz's decision only) is in the run's log. (f) **The January window** (the 11/23
    Generate): with these rules no Friday can be placed (her window ends Thursday); the Generate gives her one or two primaries
    that week, because Burchett offered Mon 1/11 and wins it on his offered bonus. Her own offers for 1/11 primary, 1/12
    primary, 1/13 backup and 1/14 primary (Setup > Periods > Enter for Sarkar) repeat the November shape in most preview runs
    (33 of 36); locking those four days before the Generate repeats it every time - Faraz decides.
29. **Fierce's weeks from the DSG lists; the Memorial Day unit; his vacation (Faraz 11/11, Prompt 34) — DECIDED 11/11; (f)
    ANSWERED 11/12; the other readings taken, confirm.** (a) **The source and the precedence** are Faraz's decision (Prompt 34): a published Davenport
    week, then the Davenport (DSG) app's two lists, then Setup's stated weeks; `deriveFrom` applies; the stated weeks (all
    published or past now) stay as the manual override for a week the lists do not name. (b) **Where the lists are cached -
    no schema change:** in the `east_feed` payload of the weeks each refresh writes (`data.eastLists = { eastPrimary,
    eastBackup, readAt, dropped }`, beside `data.vacations`) - both refreshes already read that Davenport row and already
    write those cache rows, so no table, policy or apply is involved (the alternative Faraz saw in the 11/11 report: a new
    table with an apply). Mondays only - no name, no reason; an entry that is no Monday is counted there and named only in
    the scheduler's refresh record. (c) **The read guard - the rule chosen** (the prompt asked for the vacation guard's
    pattern and for the rule to be named): the lists are trusted when both came back as lists and no upcoming week is lost;
    a list that lost a cached Monday of this week or later that Davenport has not published is accepted
    only when that list still holds every week Davenport has published with its flag, and there is at least one - Davenport
    writes a list and its week flags together, and on 11/11 all 60 of its published weeks matched. An EMPTY list is accepted
    only when nothing speaks against it - no cached upcoming week of it, and no published week with its flag (the 11/11
    review: a wiped list read over a cache holding no copy was taken as "no weeks"; a first read that NAMES weeks is taken
    as it is). The published weeks that vouch are the ones the refresh has just fetched or a refresh re-read within 84
    hours (the daily server run re-reads them, so two missed runs are tolerated): a cached week nobody re-reads any more
    neither refuses an edit nor vouches for one. Otherwise both cached
    lists are kept whole, nothing new is taken from that read, and the refresh is NOT OK and names the weeks. It catches a
    wiped, reset or reformatted list and a list reverted past a published marked week; it cannot tell a revert that loses
    only marks added after Davenport's last publish from a real edit. A kept list clears when Davenport publishes the week,
    when the mark is repaired in the Davenport app, or when the week passes. (d) **Reading taken - a Monday in both lists**
    is read as East primary (Silvis backup), the way a published week carrying both flags is read, with a warning in Setup
    → East feed; **confirm**. (e) **"Give Fierce Memorial Day"** is read as the general rule of §3 (a holiday unit stays
    with the derived surgeon on all its days - the holiday plan's rule since 9/30), not as a one-off lock on 5/31/2027;
    **confirm the general reading** - its other case in 2027 is Labor Day Monday 9/6, as backup, after his backup week of
    8/30. (f) **"Don't put him on if he has a vacation listed" - the day before a vacation: ANSWERED 11/12.** The 11/11
    build read it with the vacation's own trailing edge (the day before a vacation is a primary rule, §1), so on that
    preview Wed 3/31 yielded too. On 11/12 Faraz moved the vacation to start the Monday after the week ("he can be primary
    at Silvis that week now") and, asked whether Sunday 4/4 - the day before it - stays his: **yes**. So a derived week
    yields on the vacation's own days (a holiday unit whole) and never on the day before; there the lock stands and a
    Generate lists it as a lock violation, with a line in words (§3). A holiday unit still yields whole when a vacation day falls on it. **Reading
    taken, confirm:** a holiday unit whose LAST day is the day before his vacation stays his whole - the day the unit
    adds included (no such case in the 2027 lists). His East call on a yielded day is Davenport's to cover. (e) and (f)
    are data: `groupRules.eastFeed.derivedWeeks { keepHolidayUnit, yieldToVacation, yieldDayBefore }` - the first two on
    unless exactly `false`, the third off unless exactly `true` (the 11/11 reading); Setup → Rules → Edit group rules as
    JSON; no key in the live blob reads as these defaults. (g) **The preview** (read-only: `scripts/preview-generate.js` 2027-01-04 → 2027-06-30, seed 7, bestOf
    200, today 2026-11-23, the live rows of 11/11 evening; *before* = the lists ignored, *after* = the lists read the way
    the refresh reads them, `--east-lists live`; the script cannot read offers, so the 11/23 Generate will fill
    differently): Fierce is Silvis backup all week of 1/4, 2/22, 4/19 and 6/21 and Silvis primary all week of 2/1 and
    5/24, the last through Memorial Day Monday 5/31 (Philip backup through the unit); the week of 3/29 is his on Monday
    and Tuesday only. Open slots 4 → 4, the same four primaries (Tue 1/19, Tue 2/16, Wed 2/17, Thu 4/8 - none of them
    this change's); no lock violation. Primary / backup days in the range, before → after: Khan 35 / 35 → 35 / 35;
    Burchett 34 / 34 → 33 / 32; Acton 36 / 37 → 34 / 36; Philip 35 / 35 → 37 / 33; Fierce 34 / 37 → 35 / 42 (weighted
    52.5 → 56; by month Feb 7 / 6 → 7 / 7, Mar 5 / 6 → 7 / 7, Apr 5 / 6 → 2 / 7, May 6 / 6 → 8 / 7, Jun 6 / 6 → 6 / 7);
    Sarkar none either way (no window of hers in the range). With the lists but without (e) and (f) - the first run of
    11/11 - Memorial Day Monday came out open and the week of 3/29 put him over his vacation with five lock violations.
    The *before* run on this code equals the same run on the code before it, slot for slot: without the lists neither
    rule changes anything. (h) **What changes for the group the moment the lists are cached:** the offer painter, the day
    editor, trades and the Open-shifts board show those weeks as held for the role he has - while the Jan – Jun 2027 offer
    period is still open (it closes 11/23); on 11/11 no published day was affected (the published schedule then ended
    1/3/2027, the first list-only week is 2/22/2027). Since the 11/30 publish (Jan 4 – Apr 4) the list-only weeks in its
    range are published rows: Fierce's locked backups 2/22 – 2/28 and his locked primaries 3/29 – 4/4. (i) **Status:** the app and the rules ship with the build that carries this;
    `east-feed-refresh` v3 was deployed 2026-11-30 18:43:25 UTC, and its first refresh at 18:44 UTC cached both lists
    (`edge-functions/README.md` section 3, "2026-11-11 - the East week lists") - before it, the daily 10:30 UTC run
    rewrote the cached weeks without the lists and an in-app Refresh from Davenport put them back (Setup says when the
    cache holds none, and so does a Generate preview). (j) **Open -
    two of his derived weeks in different roles meeting on one holiday unit** (a backup week ending on the unit's weekend
    and a primary week starting on its Monday, or the reverse; none in the 2027 lists): each week keeps its own days, with a
    warning, and the unit then has slots nobody can hold - the generator leaves them open with reasons, as it did before
    11/11. The yearly holiday plan reads such a unit as "primary only". **Faraz to decide** whether the engine should read
    it the same way; a vacation of his on such a unit already yields it in both roles. (k) **After the independent review
    (11/11)** these readings were tightened, none of them changing the preview above: a holiday unit stays with him only
    while it is his (when all the unit's days of his week are someone else's, the day it would add is not his - §3); the lists ride in every week a refresh
    writes, so a refresh whose main read is empty cannot drop them; an empty list is never taken beside a flagged
    published week, even on a first read; only weeks a refresh has re-read lately vouch for a list; Generate warns when
    the cache holds no lists. (l) **After the re-check of those fixes (11/11)**, the preview again unchanged: the vouching
    window is 84 hours (72 sat exactly on the third daily run), and the guard's verdict follows the cache's age as well as
    the read - after a longer gap a list that lost a week can be kept by one refresh and taken by the next, which finds
    the weeks the first one re-read; the generator's warnings say, in one line per unit, what became of each day a unit
    would add (his; held by another surgeon or an outside cover; left open; or his while days of the unit in his week
    are not - a split, named); a `dayBeforeRules.trailingEdgeRoles` that is no list reads as primary only - in the
    rules (with a warning), in the planner and in the server function.
    **Faraz to see:** when a holiday unit is someone else's inside his week and that holder cannot take the day the unit
    would have added, that day comes out OPEN with reasons (a unit keeps one holder - the rule before 11/11); the lock
    never gives it to Fierce. Say so if it should fall back to him instead. (m) **11/12 - the vacation moved, the day
    before answered (f), the preview again** (the same script and arguments on the live rows of 11/12 19:42 UTC, the lists
    read live; the 11/11 figures in (g) stand as that day's record - the live rows changed in between, so the two runs are
    not a like-for-like pair): the week of 3/29 is his on all seven days, Sunday 4/4 the one lock violation of the run
    (the day before his vacation), with its line in words; Memorial Day and the other listed weeks as in (g); open slots
    the same four. Primary / backup days in the range: Khan 36 / 36; Burchett 31 / 34; Acton 34 / 35; Philip 36 / 32;
    Fierce 37 / 41; Sarkar none. On the code before this answer the same run still gave that Sunday to someone else.
    One consequence to know (§3): once that week is published, his vacation can only be moved later or deleted - any
    other edit of it (a new end date included) waits until the scheduler takes Sunday 4/4 off him by hand, because the
    on-call guard counts the day before a vacation. An independent review of this
    change (11/12) found no defect in the rule; its findings - §5 item 5 still carried the 11/11 reading, and the
    new warning's conditions had no test of their own - are fixed with it, and so are the small ones of the re-check
    of those fixes.
30. **APP shifts and APP vacations (Faraz 11/17, Prompt 35) — DECIDED 11/17; the database part APPLIED 2026-11-18 03:04 UTC (revision ac,
    report-first - Faraz's `apply-app-shifts.sh`); readings taken, confirm.** The decisions are §1 "APP shifts and APP vacations".
    (a) **The data, least machinery:** the APP call-day table is extended, not replaced - each row gains its shift type
    and the key becomes day + shift type + APP, so one shift can hold its perDay APPs; APP vacations get their own
    authenticated-only table (never `time_off`, which anon reads and whose triggers are the surgeons' rules); the shift
    types stay Setup data in the blob, read by the client and the database the same way. The apply refuses to run while
    the table still holds a Prompt 29 call day (none live on 11/17) - there is nothing to convert. (b) **A holiday is
    every day of a stored holiday unit** (the Eve, Thanksgiving Friday to Sunday, a Monday holiday's Saturday and Sunday
    - the units in Setup → Holidays), so Inbox (Mon-Fri, not on holidays) is not offered on a weekday inside a unit,
    e.g. the Friday after Thanksgiving or Christmas Eve. **confirm** (c) **A shift belongs to the day it starts**; it
    meets a vacation when any minute of it falls on a vacation day - a 17:00-07:00 shift the evening before a vacation
    is refused, and so is a vacation whose first day such a shift already reaches. **confirm** (d) **Touching is not
    overlapping:** one APP may hold 07:00-17:00 and then 17:00-07:00 (a later type). **confirm** (e) **The office follows
    the surgeons' Time off rule:** it enters a vacation for any APP and changes or removes one that has not started; a
    started one stays on record and only the scheduler changes it - the APP gets the same refusal. Entering a vacation
    whose days have passed is allowed (the record). **confirm** (f) **One APP, no two overlapping vacations:** a second
    range that touches days of another is refused ("change that vacation instead"); the same range sent again is kept
    (a Save sent twice is safe). **confirm** (g) **What a type change does to booked shifts:** weekdays, holidays and perDay are
    checked when a shift is added, so changing them leaves every booked shift as it is (a perDay lowered below a day's
    holders keeps them); a new name shows on every shift of the type. The hours place every shift of the type - the
    calendar's hours and the overlap and vacation checks (a booked shift keeps no hours of its own) - so (review 11/17)
    Setup fixes a type's hours once it has a shift on file, past days included: new hours are a new type, the old one
    retired once it has no shift from today on. Retire, in Setup, needs no shift of that type from today on, and a
    retired type keeps its past shifts' label and hours. A type the list no longer names counts as its whole day for the
    overlap and vacation checks. **confirm** (h) **Names:**
    everyone signed in sees each holder's display name; the scheduler's and the office's pick lists hold every APP
    account. (i) **Not built (Faraz's step 7 - follow-ups):** the APP's own calendar feed; APP shift counts in Totals;
    APP coverage in the office digest; carrying Setup's shift types through a seed apply ((j)). (j) **A seed apply
    resets the shift types:** like every group rule, the seed's group rules replace the live ones whole when Setup →
    Import seed is applied (its dry run shows `groupRules=update`; the command-line import refuses - RF2). The seed
    carries no `appShiftTypes`, so after a Setup edit an in-app seed apply puts them back to the decided Inbox; a type it
    drops counts as its whole day until it is entered again in Setup. **confirm** (k) **The review's database fixes
    (11/17, before the apply):** a scheduler's change of a shift to an APP who already holds it is refused as a stale
    picture ("<M/D> inbox is already <APP name>'s shift - reload the calendar") - taken, it would have removed the other
    holder with no Activity log row; the time checks count minutes as bigint, so a far-future typo's vacation (7026 for
    2026) can never block that APP's later saves.
31. **The Jan 2027 – Apr 2027 period (Faraz 11/22, Prompt 36) — DECIDED 11/22; the live row's change APPLIED 2026-11-30
    18:42:20 UTC (as written, on Faraz's go - Prompt 41) and the period PUBLISHED the same day (`docs/PUBLISH-2026-11-30.md`);
    readings taken, confirm.** The decision is §1's Period row: the next schedule runs Jan 4 – Apr 4, 2027 (a
    Sunday) and the days from April 5 get their own period later. (The end was first set to Wed 3/31 the same day and
    moved to Sun 4/4 before anything was run.) (a) **Entries after 4/4 stay on file, in no period.** Offers, No-primary
    days and vacations dated after 4/4 are not touched and belong to no period until the next one covers them: their
    surgeon can change or clear them again (the freeze holds only inside a closed period), nobody is reminded about
    them, the freeze roll call counts the days inside the period only, and a Generate over such days reads an offer as
    on any day outside a period - it lifts that surgeon's weekday patterns and his dated lists for its date and role,
    earns no bonus and is not placed first. So those days are generated only after their period exists. A surgeon whose
    painted days all lie after 4/4 reads "following their rules" for this period (the statement's check query counts,
    per surgeon, the painted days inside the period and after it). His schedule inside the period changes if he
    chose "only these days" for it: with no painted day left inside it that choice no longer applies there, and he is
    placed by his rules (the check query's first line prints the modes); two smaller effects are in (b). **confirm** (b) **The period ends on a Sunday,
    four days into April.** No week, weekend unit, holiday unit or derived week is split: "Generate this period"
    writes through Sun 4/4, and a derived week that reaches the end (Fierce's week of 3/29 runs to Sun 4/4) is written
    whole. (With the first end, Wed 3/31, that week was written to 3/31 only and the run-length check could not see
    its held days beyond the end - the edge the Sunday end removes.) What is split is the month: April's first four
    days are generated with this period and the rest with the next. Monthly counts stay calendar months - a primary
    on 4/1 – 4/4 counts towards its holder's April cap and April totals when the next period is generated - and in
    this run the shares for April are shares of those four days' slots; an explicit backup target counts for those
    days only (item 32 i). Painting splits the same way (second review 11/22): a day painted on April 5 – 30 no
    longer counts as painting April for this period, so for a painter in the default mode who painted no day of
    4/1 – 4/4 the soft outside-his-painted-days term no longer applies there, whether or not he painted earlier
    months (the check query cannot show this); and a surgeon whose painted days all lie after 4/4 no longer counts as having painted
    for the period, so a claim or trade inside it reads his dated lists (his listed weeks) again.
    **confirm** (c) **The next period.** New period starts it the day after the last period on
    file (Mon 4/5) - keep that start: the form also accepts a later one, and the days in between would then lie in no
    period ("Generate this period" would not reach them). Its default length stays 6 months (`lengthMonths` 6; the
    3-month button gives 4/5 – 6/30, freeze 2/22, publish by 3/8). A heads-up whose day has already passed when a
    period is created is not sent later, and Setup's own "create the next period" prompt starts on the first heads-up
    day (2/8 for those dates) - create it before that day. A "go by my rules" choice is not carried to the new row;
    eligibility and Generate read "go by my rules" and "nothing entered" the same way (by the rules), with one
    difference: a shift taken from the open-shifts board is recorded as an offer for a surgeon with nothing entered
    (he then reads as having painted days for that period), and not for one who chose "go by my rules". **confirm**
    the default length (6, or back to 3). (d) **The painter's footer line.** The painter shows the current period's
    line under every month, so under the days outside every period (from April 5) a surgeon reads that period's
    "closed - ask the scheduler" line although those days are open to paint. Wording only; not changed. **confirm**
    (leave it, or reword it). (e) **The seed and the order.** The seed's `offerPeriods[1]` carries the cut-back row,
    because the command-line seed apply writes a period's label and end by its start day; the SQL statement runs
    before any seed apply, so the live row changes together with its audit row.
32. **Khan's monthly backup target and the East-day switch (Faraz 11/22, Prompt 37) — DECIDED 11/22; the number and the
    switch are Faraz's Setup entries - IN PLACE since 2026-11-30 (Prompt 41 decision 4: backup target 10, the switch on;
    written by SQL the way Setup writes them, 18:46:52 UTC, with its audit row); readings taken, confirm.** The decisions are §3 Khan (the 11/22
    bullet) and §6. (a) **The proration never goes below his equal share** (Faraz's pick 11/22: the target never falls
    below the share he has with no target) - and, the reading added in the build: **a number SET below that share stays
    as set.** It asks for fewer than the equal share and is neither prorated further nor lifted to the share; without
    this, a low number would do nothing. To hold someone below his share by rule, the backup cap ("Backup days per
    month") is the hard tool. "His equal share" is read as the share the rules give HIM that month without a target:
    0 in a month he is away throughout, the plain level in an ordinary month, and more than the level in a month the
    rules allow him few primaries - the weighted load already makes those up in backups. (A made-up December with 13
    of its 31 days off and 3 primaries allowed: 11.4 backups without any number, so a 12 or a 14 reads 11.4 and an 8
    or a 10 stays as set.) The other readings would be the plain level - a number could then give him fewer backups
    than no number - or no floor at all. **confirm** (b) **Away days** are exactly the days that block him as time
    off: his own vacations and his East ranges that are away or unreviewed. A range reviewed *home*, the day before a
    vacation and every East call day are in-town days: backup the day before he leaves stays allowed (Faraz's
    default, 11/22). **confirm** (c) **Which days are "his own East call days"** for the switch: every day Davenport
    has published him on call - the weekdays of a service week as much as the weeknights and the 24-hour weekend days
    Faraz named, a holiday call day, a day-call override - plus a day the scheduler's own East override added and a
    standing East day (the shifts he holds in a week Davenport is backup count while that feature's key says so). The
    app does not tell the kinds apart. A forecast day is a guess and is not one, so the switch does nothing in weeks
    Davenport has not published yet. And it acts only for a surgeon whose East call days block primary and not
    backup (his shape): where they block backup no backup is placed on such a day (one already held there - a manual
    edit over the warning, or a day Davenport published later - is still left out of his other days' counts), and
    for an East feed that blocks
    no role the app reads no East call day at all - the checkbox's hover text names the condition and the Setup
    summary says "no effect" (second review 11/22). **confirm** (d) **What the switch drops and what it keeps.** Dropped, for a
    backup on such a day: the any-role run term, the rest-between-stretches term, back-to-back weekends, the
    weekend-style term (per day, and in the unit when every day of his holding is such a day) and backup after his
    own primary. **And it works both ways** (fix round 11/22): that backup is left out of the run, rest and
    back-to-back counts of his OTHER days too - they read as they would without it. The first build kept it in those
    counts; the independent review measured the result (over a made-up quarter his shape penalties ROSE with the
    switch on, 11.2 to 17.8 without a number, and candidates with East-day backups scored worse) - run limits
    working against those backups by another door. Kept: every hard rule (the hard run counts what it counted); a
    primary on an East day; his weekend style's reading of the day as held; his own dated "avoid" rows and the
    offers terms; the unit-level daily-pattern weight; and three terms nobody's rules put on a backup today - a
    weekend cap whose roles list backup (his covers primary only), the weekend-contribution term of a surgeon who
    prefers weekends (not Khan since 9/30) and a weekend block penalty. Three terms on the generator's side also go
    on counting such a backup like any held day (second review 11/22): the holiday load of a holiday unit's
    candidates (units of that tier he already holds, either role), and in the candidate score the weekend spread
    (Fri – Sun days held in either role) and the holiday spread (major units held in either role). A day of either
    spread weighs no more than a hundredth of a soft point, and no holiday unit lies inside the coming period, so none of the
    three keeps a backup off his East days there. With the switch on and a high number the
    preview shows long Silvis runs across his East weeks - that is what the decision asks for; the number and the
    switch are his to weigh there. **confirm** (e) **Placed primaries may drift** with the number although the shares
    do not (§6, with the cause and the measurements): accepted 11/22. (f) **Clipped only by the hard cap:** a number
    above what his rules allow in a month (his availability) is kept and shown as "(short)" - the others' targets
    then sum to fewer than the slots and the soft terms place the rest - while a hard backup cap ("Backup days per
    month") below the number wins, a number above the days of the month reads as the days, and a negative one reads
    as 0 (Setup's box stores what is typed). **confirm** (g) **Not
    built:** `eligibility()`'s per-day primary-target term for a surgeon who has both numbers (§6 key names) - nobody
    has a primary number; and a surgeon outside the pool with a backup number takes nothing off the pool's slots
    (the pool's targets then add up to more than what is left). (h) **The seed** carried neither the number nor the
    switch at first: both are entered in Setup, and the seed, the regression's restated shares and the pins that read "Khan:
    no target" follow in a record change once the number is picked. The number is picked (10, entered 11/30 with the
    switch on) and the record change landed the same day: the seed carries both (its 2026-11-30 revision entry), so a
    seed apply keeps them - the importer writes surgeonRules whole; the regression restates them on every seed run, and
    its offers fixtures, built before them, set them aside. (i) **A month the schedule covers only in
    part** - a range that ends a few days into a month whose other days are not scheduled yet: the number counts for
    the days in the schedule only (the range plus the days already holding a backup), like the shares it is set
    against. A whole-month number over a few tail days would hand him every one of them and leave the others a
    target of 0. The Jan 2027 – Apr 2027 period is the first case: it ends Sun 4/4 (item 31 b), so his April number
    counts for those four days only - 15 reads 2 there - and the rest of April gets its share with the next period.
    **confirm** (j) **Where the extra
    backups fall is not a rule.** Weekend units are filled before single days when they are equally tight, so a
    high number takes weekend backups first; how far depends on the calendar (the preview gives his Fri-Sun and
    Mon-Thu counts at each number). If they should be spread, the existing hard tool is the backup cap's weekends
    a month - which could also keep a backup off an East weekend day, so it is his call. **confirm** (k)
    **Warnings.** A switch value other than true / false, or a monthly target that is not a number, is ignored
    with one rules warning - never silently (null reads as not set, with no warning, like the other keys). (l)
    **Totals has two readings of a month's number** (second review 11/22). While the scheduler's Generate preview is
    in memory, a month that preview covered whole shows the number that run used; otherwise - every other user, and
    the scheduler after Accept, Discard or a reload - Totals shows the plain prorated number, because only Generate
    can work out the share. In a month whose preview note reads "held at the equal share" or "kept as set" the plain
    number is the lower one, so his Target B drops there once the preview is gone and the row can read over although
    the schedule met Generate's number. **confirm** (m) **Totals counts the number for every month on screen** -
    months published before it was set and months before the schedule began included (year to date 2026 counts
    September whole; the 12-month view counts twelve months), as an explicit primary target always has. From the
    day the number is saved, every signed-in user sees Target B and Deviation B on his row for the published months
    too. A first month for the number would be a data decision of its own (both roles). **confirm**
33. **The day cover (Faraz 12/3, Prompt 43) — DECIDED 12/3; the database part APPLIED 2026-12-04 14:34 UTC (revision ad,
    report-first); readings taken, confirm.** The decisions are §1 "Day cover": who (one of the six, a roster id,
    checked like any primary day), the counting (half each, in Totals and in call pay) and the hours (7a-5p by
    default, editable on each day; the primary keeps the rest of the 07:00 → 07:00 shift). The readings the build
    took: (a) **"Checked like any primary day" means every primary rule of that day** - his vacations, his East call
    days, his weekday patterns, the offers of the period (a surgeon in "only these days" mode who did not paint the
    day is refused like a primary pick), his monthly limit and **his consecutive-day run**: a covered day is a
    primary day of his run, so his own limit of consecutive primary days applies (Setup → Rules → Limits; in the
    seed 2 for Burchett and Sarkar - the group's default - 3 for Khan and Acton, 4 for Philip) and a day cover past
    it asks for an override, exactly as a primary day past it would. A cover works the day part and sleeps at home,
    so the other reading - day covers stay out of the runs and the weekend shapes - is defensible; it is one
    function in `rules.js`. One surgeon covering every weekday of a week (the first use: the week of 12/7) meets
    this on the third, fourth or fifth day. A new primary picked on a day that has a cover is judged as taking the
    day whole (the cover goes with the old primary), and a No-primary mark on a day the surgeon already covers is
    not refused - the mark reads the primary only, in the painter and in the database. **confirm** (b) **What does not
    apply to a cover:** the day before his own vacation and the day before an Aledo day (those exist because a
    primary shift runs on to 07:00 the next morning; the day part ends by midnight), and the primary's locks and
    derived weeks (he takes no slot). His own vacation day itself blocks him. **confirm** (c) **The hours are a
    day part of that calendar day:** start at 07:00 or later, end after the start and before midnight - a cover
    cannot start before the 07:00 handoff or run past midnight (the database checks it). The primary keeps
    everything else: with 8a-4p he holds 7a-8a and 4p-7a. An evening or overnight cover is not this feature.
    **confirm** (d) **Half each, by day and not by hours:** a 7a-5p cover and a 7a-11p cover both count half. In
    the monthly limits an East primary-week day of a cap that counts East days (Fierce) stays one whole day for him
    - he is on East call all of it. Generate's own fairness counts (the equal shares, the targets) still take a
    covered day as one whole primary day of its primary: the generator counts in whole days and never sets a
    cover; Totals shows the halves. Removing a cover makes the day whole again for its primary - half a day more
    in his month - and neither he nor his limits are asked (the editor judges a pick, not a removal); he is told in
    the notice, and Totals and the over-7 flag show it. **confirm** (e) **Call pay:** the stipend is halved, and so is the call-in
    rate - each is paid his half of it when he himself has a call-in logged that day (one of the two called in =
    half the rate paid in all); the hours worked are paid in full to the one who logged them. Either may log a
    call-in on the day (the database accepts the cover like the primary). The other reading - the whole call-in
    rate to whoever was called in - is a one-line change. The hours of a call-in are not held to the logger's own
    part of the day (the 24 hours a day stand for each), and a surgeon who is not paid by the call stipend leaves
    his half unpaid: the other is paid his half, not the whole day. **confirm** (f) **Holiday units and weekends:** a cover on
    a day of a holiday unit holds that unit in Totals (one unit, like any holder), and a covered Fri - Sun day is
    half a weekend day for each. A cover on a day of a major holiday's unit counts against his own major-holiday
    limit like a primary day there, and the yearly holiday plan (its history and its check) reads the two holders
    only - a cover is no holder there. **confirm** (g) **The cover goes with the primary:** any write that moves the
    day's primary and leaves the cover as it found it removes the cover - the database does this for every path
    (the day editor, a trade, a give, the importer, the SQL editor), so a cover never outlives the arrangement it
    was made for; a new primary with a cover beside him is set as two saves in the day editor, the primary and then the cover
    (the Day cover line is off in between). The removal is recorded by the app, not the database: the editor's
    audit row, and after a trade the "Day cover removed" Alerts row of the page that applied it - an older build,
    or a page closed at once, leaves none, and the calendar shows the day without its cover. The app tells the cover, the two parties of a trade and the scheduler; nobody is asked first -
    the trade card names the cover it will remove before the receiver accepts. **confirm** (h) **Only the
    scheduler sets a cover.** The primary cannot enter his own, the cover cannot accept or decline one, and there
    is no trade, give or claim of a cover. Self-service would need its own rules (who may ask whom, what the
    office is told) and is not built. **confirm** (i) **Group call follows the day part:** on a weekday the
    clinic's calls go at 5 PM to whoever is on primary call then - a cover whose hours run past 5 PM takes them
    until his day part ends, then the primary. **confirm** (j) **Who is told:** setting, changing or removing a
    cover in the day editor sends the changed-schedule notice (in the app and by e-mail) to the cover like a
    holder, and the next Publish lists it for the office (the cover, his hours and the primary who keeps the rest
    of the shift). The morning reminder, the weekly office
    digest, the calendar file and the subscribed calendars are a second ship: until then they read a covered day
    as the primary's whole day and do not name the cover (the calendar file reads it since 12/4 evening - 2026.12.04c,
    item 35; the other three since 12/5). **confirm** (k) **The "My call - Silvis + Davenport"
    card** counts a covered Silvis day half for each of the two (a note under the card says so). The Davenport
    app's own card still counts such a day whole for the primary and not at all for the cover, and a Silvis day
    the East-code surgeon only covers is not in the Davenport app's copy of the Silvis schedule at all - both
    until the Davenport app learns the day cover (a change there, none made). **confirm** (l) **The seed** carries
    the default hours (`groupRules.dayCover`, its 2026-12-03 revision entry) and no cover: a cover is a fact of a
    published day, set by hand. The importer never sets one: a seed apply keeps the cover on file while the day
    keeps its primary, and the command-line import does not write a day that was edited in the app at all.
34. **The day cover swap and the cover's pay (Faraz 12/4, Prompt 44) — DECIDED 12/4; the database part APPLIED
    2026-12-05 01:15 UTC (revision ae, report-first); readings taken, confirm.** The decisions are §1 "Day cover" (its 12/4 amendment) and
    "Call pay": for the week of 12/7 Philip covers the day part (7a-5p) of three of Fierce's primary days and is the
    backup on two of them - Faraz's answer for those two, "Fierce" backs up the day part; and on pay, "Always the day
    cover" for the stipend, "Philip just gets stipend", "Fierce if called in". The readings the build took: (a) **The
    swap is the backup role traded for the day part:** inside the cover's hours the cover is on primary call and the
    primary backs him up; before and after them the primary is primary and the cover backs him up. The backup of record
    (the row's `backup`) stays the cover. **confirm** (b) **Only the scheduler makes a swap, in the day editor** (the
    cover's list keeps the day's backup, and the cover picked as the backup makes it too); `scripts/day-edit.js` makes
    one when its edit puts the cover on the backup, and prints SWAP. Generate, a trade, a give, a claim, the holiday plan,
    Accept after Generate and `scripts/publish-preview.js` never make one: `holds-day-cover` stands for them, and a
    preview that would make the cover the backup keeps the backup on file. A swap on file reads no reason when the day is
    judged again - Generate keeps a swap whose backup it keeps (fill-open-only, or a locked backup), and in its replace mode
    it clears an unlocked swap backup like any other and never puts the cover back on it: the swap ends and the cover stays
    (lock the backup to keep it). **confirm** (c) **When it ends:** a change of backup ends the
    swap and the cover stays - the new backup backs up the whole day (a trade or a give of the backup too; the trade card
    does not mention the swap); a change of primary removes the cover, as on any covered day, and the backup stays for the
    whole day; clearing the cover ends it too. **confirm** (d) **Counting:** in
    Totals the backup day of a swap day counts half for each of the two, beside the primary day's halves - each holds
    one whole day in the total, and the weighted load counts each 0.75 (half a primary day, half a backup day). The
    engine's own counts - the monthly backup target, Generate's backup shares, the runs - take the backup of record whole
    and the primary day half each: they count in whole backup days, and a swap is made by hand. **confirm** (e) **Call
    pay - every covered day, swap or not:** the cover is paid the day's whole stipend and nothing else - a day he covers
    is one stipend day for him in Totals → Pay's "Primary days" and its CSV, and none for the primary; he logs no call-in
    on it (the app does not offer the day; the database refuses one, `PY002`, after the apply), and a call-in of his
    already on file is listed as not counted. The primary is paid no stipend for that day, and the call-in rate and his
    hours whole when he is called in, by the same rules as any primary day (the weekday or weekend / holiday rate, the
    activation hours). A later day shows the stipend under the cover and nothing under the primary. A cover switched off
    the call stipend leaves that day's stipend unpaid: it does not go to the primary. **confirm** (f) **Where the swap
    shows:** On call now's B pill and the Share today text name the primary as the backup inside the cover's hours ("B
    Fierce (until 5p, then Philip)"); the day editor, Mine ("Philip covers 7a-5p, Fierce backs up then") and the week rows
    and exports ("(Fierce backs up 7a-5p)" beside the backup) say who backs up when; the calendar cell keeps its P, D and
    B lines and names the swap in its hover text only. **confirm** (g) **Vacations** are unchanged: a vacation over a
    swap day is refused for both - the cover as the day's backup. **confirm** (h) **The second ship of 12/3 (now out - item 35):**
    the calendar file and the subscribed calendars, the morning reminder and the weekly office digest read a swap day as
    the primary's whole day and the backup's whole day, and name neither the cover nor the swap - until
    the second ship is out (item 35; its readings (k)-(m) name the swap); the calendar file reads it since 12/4 evening
    (2026.12.04c), the other three since 12/5. **confirm** (i) **The
    "My call - Silvis + Davenport" card** moves half of a covered primary day to the cover as before; it does not split a
    swap day's backup day (the backup of record keeps it whole there), so on such a day the card and Totals differ by half
    a backup day for each. **confirm** (j) **Older builds:** a page still on a build before this one reads a swap day as a
    day without a cover, so it shows the primary's whole day there; its day editor refuses to save that day, and its other
    writes of it (an accepted Generate that replaces held slots, the holiday plan's accept, an Undo or a restore) remove the
    cover. The order: the database part first, then the client; every open page is refreshed (the minimum version raised
    to the new build) before the swaps are entered, and a page that shows an update is refreshed before a swap day is
    edited. The notices (the changed-schedule notice and e-mail, the office's publish notice) print the D and B lines and
    do not say that the primary backs up the day part.
    *As run (the evening of 12/4; UTC 2026-12-05): the database part 01:15, the client 01:33 (live as 2026.12.04b), the
    two swaps 01:37-01:38, entered by Claude Code in the day editor signed in as the scheduler - before the minimum version
    was raised: Claude Code's raise was refused by its session's permission check, so it is still Faraz's step, and until it
    is done no page of his on an older build may write 12/7 or 12/8 (`docs/SCHEMA-REVIEW.md` "2026-12-04 - the day cover swap
    (revision ae)").*
    *12/5, 19:25 UTC: the minimum version raised to 2026.12.04b, in a separate session from a prompt Claude Code wrote at
    Faraz's ask, which he sent there (the same section, its observed paragraph on the minimum version); a page of his still on
    an older build shows the red banner, which does not stop a write - until he reloads it, it may not write 12/7 or 12/8.*
35. **The day cover in the calendars, the reminder and the digest (Faraz 12/3, Prompt 43 part D - the second ship) — built 12/4,
    built again 12/4 evening on top of item 34 (the swap); the calendar file on main since 12/4 evening (74f92d7,
    2026.12.04c), the three functions deployed 12/5; readings taken, confirm.** Faraz 12/3
    (the prompt's part D): the cover gets
    "Silvis Day cover 7a-5p" events and the primary's description names the split; the cover gets tomorrow's
    reminder and the primary's says the split; the digest's day changes carry D lines. Faraz, 12/4 evening: teach it the swap
    (item 34) before main. Until this ship a covered
    day reads as the primary's whole day in the calendar file, the subscribed calendars, the morning reminder and
    the weekly office digest (item 33 j), and a swap day as the primary's whole day and the backup's whole day (item
    34 h). What was built (build guide 28.7; `edge-functions/README.md` section 3,
    "2026-12-04 - the day cover in the calendars, the reminder and the digest"): the app's calendar file and three
    functions - `calendar-sync`, `daily-reminder`, `office-notifications` - read a row's cover through one shared
    reading, and a schedule without a cover is written exactly as before (a calendar run that holds a covered day
    is drawn anew). **Live:** the calendar file since main
    74f92d7 on 12/4 evening (2026.12.04c), the three functions since Faraz's deploy on 12/5 (calendar-sync v9, office-notifications v9,
    daily-reminder v13). Readings taken, each data or one
    function to change: (a) **The cover's calendar event is an all-day bar with the hours in its title,** like
    every other event of the feed since 9/25 - "Silvis Day cover 7a-5p", one bar per run of days he covers with
    the same hours - not a block drawn from 7 to 5 on the day. The hours stand in the title and in the first line
    of the description; the feed's `?timed=1` form draws the block. **confirm** (b) **The group calendar names
    the cover in the title** - "P Fierce · D Acton 7a-5p · B Philip" - and a bar ends where the cover or his hours
    change, so the office sees who has the day part without opening the event. **confirm** (c) **The primary's
    own event keeps its title** ("Silvis Primary", one bar for his run): the split is in the description, day by
    day - on the tests' made-up week, not the live one: "Day cover: 12/7-12/9 Acton 7a-5p (Fierce keeps 5p-7a), 12/10
    none". **confirm** (d) **The backup reads
    the cover too,** in his calendar's description and in his reminder - he backs up whoever has the hour.
    **confirm** (e) **The cover is reminded like a holder:** the evening before, at his own reminder hour, on the
    same two switches as his call reminders (e-mail, phone) - there is no separate switch for cover reminders -
    and anyone who follows him gets the cover's reminder; a follower of two of the day's three gets one for each,
    as a follower of the primary and the backup does today. His e-mail goes after the two holders', whose go as
    today: the hourly run sends them one after another without a pause, so if the e-mail service refuses a burst
    (12/1) the cover's is the first of the three at risk (the followers' come after it); the other order would
    protect him - he works the day - and put the backup's at risk instead (one line to change; the pending fix
    for the refusals would end it). **confirm** (f) **The reminder's words** give each
    one's hours in the app's short form: "Tomorrow you are on Silvis PRIMARY call, 5p-7a; the day cover is Acton
    (7a-5p) and the backup is Philip." On a covered day the primary's reminder no longer says "07:00 to 07:00";
    the backup's still does (his shift is whole). **confirm** (g) **The digest** reports a cover set, changed or
    removed on a line of its own, "Day cover: no day cover → Acton 7a-5p (Fierce keeps 5p-7a)" - a cover set
    again, the same, beside a new primary has its line too, so the office reads who keeps the night - and the first
    digest after the deploy lists every cover that stands then, from that day on - once, including covers set
    before the deploy and covers a publish notice sent before it announced. **confirm** (h) **Two wordings reach the office:** the publish notice says "Acton 7a-5p
    (day cover), then Fierce" (ship 1; under its Primary line, because the function as deployed prints primary
    and backup items only) and the digest says "(Fierce keeps 5p-7a)". Either could be made the other's. For a swap only the digest
    names who backs up the day part (m).
    **confirm** (i) **In the timed form the primary's event stays 07:00 to 07:00** - the shift is his - with the
    Day cover line in its description; only the cover's event carries his hours. **confirm** (j) **Left as they
    are:** the daily East refresh counts the published days its person holds inside a new East vacation range
    (primary and backup) for one warning and does not count a day he only covers - the app's own warning lists
    it; and the Davenport app's copy of the Silvis schedule holds the primary and the backup only, so a Silvis day
    the East-code surgeon covers is not seen there (item 33 k). Each would be a change of its own. **confirm** (k) **A
    swap day in the calendars** (item 34 - the cover is also the backup): every event keeps its title and times - the
    cover keeps both of his bars, the day cover's and the backup's (Mine shows one row, "Day cover 7a-5p + backup") - and
    every description's Backup line says who backs up the day part, "Backup: Philip (Fierce backs up 7a-5p)" (the week
    rows' words); the group title names the backup of record ("P Fierce · D Philip 7a-5p · B Philip"). In the timed form (`?timed=1`) the cover's two events overlap - the day cover's hours and the
    backup's 07:00 to 07:00 - and the primary's 07:00 to 07:00 event runs over the hours the primary backs up. **confirm**
    (l) **A swap day's reminders:** two people, not three - the primary, then the cover ONCE, as the cover: "Tomorrow
    you are the Silvis DAY COVER, 7a-5p, and the BACKUP 5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p."
    (subject "... you are the Silvis DAY COVER and BACKUP", one phone notice, his followers one each) and "Tomorrow you
    are on Silvis PRIMARY call, 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you
    up 5p-7a." **confirm** (m) **A swap in the digest:** the Day cover line names it - "Philip 7a-5p (Fierce keeps
    5p-7a; Fierce backs up 7a-5p, Philip the rest)", the app's own words - and a swap that begins or ends with a change
    of backup prints that line too, beside its Backup line, so the office reads who backs up the day part. Once this ship
    is deployed, a swap a publish notice already announced is not reported again: the notice prints the cover and
    the backup without the swap's words (item 34 j), and the baseline it writes holds the swap; a notice sent before
    the deploy writes v8's baseline, so the first digest lists the swap once more (as (g) says for covers). **confirm**
36. **Roster call dates kept by every writer (Faraz 12/7, "Starting Jan 1 2027, Dr Fierce is no longer taking call";
    SIL 1929 gap 4) — built 12/7, awaiting another session's read; no data changes with it.** `rules.js` has read a
    roster entry's `activeFrom` / `activeTo` since the start (eligibility's hard `inactive` outside them), but no writer
    kept them: Setup's roster save rebuilt each entry from its six keys, so a date written any other way was erased by
    the next roster save, and the seed importer mapped the same six keys, so a re-import erased a live date without a
    word - the surgeon back in the pool. What was built: (a) **Setup → Roster** has "Call from" / "Call until" date
    fields per entry; Save keeps a real day after the six keys (an outside surgeon's type and note after them), adds no
    key for an empty field - a roster without dates saves byte for byte as before - and refuses, with a toast naming the
    entry, a day that is not a real day or a first day after the last (`helpers.js rosterIsoDay` / `rosterCallDates`).
    (b) The **`roster.edit` audit row** names the dates ("s5:Fierce/NF until 2026-12-31"; `rosterAuditText`; an entry
    without dates reads as before). (c) The **seed importer** carries a seed's dates (`impRosterDates`, the same reading,
    pinned to the helper in `test/importer.test.js`; a bad value refuses the import, `ROSTER_DATE_INVALID`). (d) **An
    import never drops a live date:** `planDiff` lists every call-date difference between the live roster and the
    roster the import writes (`call_schedule_data.rosterDates`, the `roster call dates (live -> plan)` line). A stored
    value is compared as stored: `rules.js` limits on any non-empty string, so a value that is no real day, written by
    hand, counts too (DAV 2029 N1). A
    plan that would drop or change a date set in Setup (`rosterDatesDropped`) is refused by Setup → Import's Apply (the
    button reads "Apply refused (call dates)", the card says for whom) and by `scripts/import-seed.js --apply` (exit 3,
    before the RF2 guard; `--overwrite-blob` does not lift it). A seed that adds a date where the live row has none
    applies as any roster update does. Setting Dr. Fierce's date is a separate data step that waits for Faraz's go.
    The seed does not carry it: the seed is also the suites' shared fixture, and his 2027 weeks are their example of a
    derived week. So until someone writes the date into the seed's roster (with that fixture work), every seed import is
    refused, and its dry run says why. Proof:
    `test/data-layer.test.js` [RD] (the helpers, the roster editor, the audit and the import card executed, 16
    mutants), `test/importer.test.js` (gap 4 step) and the smoke's roster-dates pass. Not in this item (SIL 1929): the
    derived East weeks (gap 2), the generator's pool list (gap 1), the vacation guard (gap 5) and the offer pools (gap 6)
    still read `active` alone.
37. **The derived weeks, the holiday plan and the pool read the call dates (Faraz 12/7; SIL 1929 gaps 2 and 1) — built
    12/7, to be read without rush; merged after the January publish, never inside the freeze (SEC 1954 step 10).** Item 36
    gave Setup the dates. What still ran past them: (a) **a derived East week** - `rules.js` `buildContext` set
    `P.derived` / `ctx.derivedByDay` on every day of the week, so the generator seeded his lock on days eligibility reads
    `inactive` (one lock violation `inactive` on each), the calendar drew his held name there, and `rdDerivedUnitsAndVacations`
    extended a holiday unit from them (a week across 12/31 took 1/1 of the New Year's unit). Now a day outside his
    `activeFrom` / `activeTo` is no derived day, read exactly as eligibility reads `inactive`; he stays on East call there if
    East says so. (b) **The holiday plan** (`helpers.js` `planHolidays`) built its own derived map the same way and forced a
    unit past his last day on him, which then read "nobody can hold that slot". It now skips those days, so the unit is
    planned like any other. (c) **The equal-share pool** (`generator.js` `genPoolIds`) kept a surgeon whose dates leave the
    whole run - a share of 0 (and 7 backups in a February the week touched), a target row and a weekend / holiday spread
    pinned at 0. Now he is out of the pool of such a run; a run his dates cut keeps him, and the water-fill clips his share.
    Under route A′ (the Davenport relabel first) the January release needs none of this: the relabel leaves no 2027 week to
    derive (SIL 1949: 0 of 182 slots differ). It closes the gap for any later week, and it ends the standing caution "nobody
    marks a 2027 Fierce week in Davenport's Setup" (SEC 1954). Proof: `test/derived-weeks.test.js` (a fixture week across
    12/31 and the New Year's unit, and a backup week after it: the real code and five mutants, each caught) and
    `test/holiday-plan.test.js` G1b (Thanksgiving after his last day). Nothing else moves: without a date every week reads
    as before.
