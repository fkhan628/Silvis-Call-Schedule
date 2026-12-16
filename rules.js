// Silvis Call Schedule - rules engine (pure functions; no DOM, no fetch, no
// Date.now()/Math.random inside eligibility). The one clock read is buildContext's
// ctx.today fallback (Prompt 23 B4: the Central date when the input carries no today).
//
// Loadable two ways:
//   * browser: classic <script> after helpers.js/config.js. Classic scripts share
//     one global lexical scope, so every top-level name here is either part of
//     the public API (matchesPattern, buildContext, eligibility, ...) or carries
//     an rd/RD_ prefix that nothing else in the app declares.
//   * Node: `const rules = require("./rules.js")` (module.exports at the bottom).
//
// eligibility(ctx, date, role, surgeonId) is the single chokepoint: every
// assignment, repair move, trade acceptance and manual edit consults it. It is
// evaluated in two layers:
//   1. STATIC layer - memoized per (surgeon, role, date, asBlockMember): roster
//      activity, time off, dated availability rows, whitelist modes, recurring
//      and weekday patterns, East busy/forecast/unknown, holiday waivers.
//   2. DYNAMIC layer - read live from ctx.schedule on every call: external
//      cover, slot locks, derived (East) locks, same-day other role, monthly
//      caps, max consecutive, backup caps, Sarkar's window-week count, major
//      holiday limits and the schedule-shape soft penalties.
// ctx.schedule is the live schedule object: the generator mutates it in place
// and eligibility sees the change on the next call (no tally refresh needed).
// Hard reasons from the static layer are complete; the dynamic gates are only
// evaluated once the static layer passes - unless the caller asks for every
// reason (opts.allHard, 11/2): then each layer runs and the hard list carries
// every failed rule in layer order, the first reason the same. The surfaces that
// name reasons to a person ask for it (the day editor and its audit rows, the
// trade words, the board's Take, the painter); the generator never does.
//
// Lock holders: a surgeon who holds a locked slot (import/manual lock, or a
// derived East lock that no import/manual lock overrides) always evaluates
// { ok:true, lockHolder:true }; rules the locked row violates are listed in
// `conflicts` so callers keep the lock and surface a warning.
//
// Input shapes the caller must respect (buildContext warns on the rest):
//   eastDerived   [{ surgeonId, weekMonday, silvisRole }] - deriveFierceWeeks()
//                 returns rows WITHOUT surgeonId; the caller attaches the roster
//                 id it resolves by code (never a literal id) before passing them.
//                 Faraz 11/11 (rdDerivedUnitsAndVacations, read once in
//                 buildContext): a holiday unit with a day in a derived week is
//                 the derived surgeon's in that role on ALL its days (the days
//                 outside the week become derived days - ctx.derivedUnitDays),
//                 and a derived lock YIELDS on a day of his own vacation (a
//                 holiday unit yields whole - ctx.derivedVacationYields); a
//                 yielded day is filled like any other day. Faraz 11/12: the
//                 day BEFORE a vacation does not yield - the lock stands there
//                 (the 11/11 reading, the day before yielding too for a
//                 trailing-edge role, is data:
//                 groupRules.eastFeed.derivedWeeks.yieldDayBefore exactly true).
//   eastBusyDays  { [surgeonId]: Array | Set | { 'YYYY-MM-DD': truthy } |
//                 { busy: Set, reasons } } - the last is deriveKhanBusyDays()'s
//                 own return shape.
//   surgeonRules[id].eastStanding  [{ name, days: ['MM-DD'] }] (Prompt 12 V,
//                 9/22 evening) - standing East call in EVERY year (Khan:
//                 Christmas 12-24 + 12-25), treated like a published busy day:
//                 the same hard 'east-busy' for the roles East blocks, ahead of
//                 the forecast and of east-unknown; ignored with a warning
//                 unless eastFeed.enabled blocks a role (eastBlocksPrimary /
//                 eastBlocksBackup); standingEastDays(ctx, id, from, to)
//                 lists the concrete days of a range.
//   eastOverrides { [surgeonId]: { 'YYYY-MM-DD': true | false } } - the
//                 east_overrides rows grouped per person (east-feed.js
//                 overridesByPerson). Prompt 12 C (9/22): precedence is
//                 published > override > forecast. true = 'east-busy' that day
//                 whatever the feed or forecast says; false = the day is clear -
//                 it is removed from the busy set AND the forecast is not
//                 consulted for it (a busy:false override clears a forecast-busy
//                 day). Either value counts as a known answer (no east-unknown).
//                 Non-date keys / non-boolean values are dropped with a warning.
//                 applyOverrides on the busy set (older callers) still works.
//   eastForecast  { [surgeonId]: { 'YYYY-MM-DD': probability } } - consulted
//                 only OUTSIDE the published coverage (eastFeedCoverage); inside
//                 it published rows win and the forecast is ignored entirely.
//   surgeonRules[id].explicitListMonths  ['YYYY-MM', ...] or { month, roles }.
//                 The role scope is read literally (Prompt 12 I + T, 9/22): a
//                 plain 'YYYY-MM' entry governs PRIMARY only (backup is open to
//                 everyone; under backupPolicy.openToEveryone false it governs
//                 both roles again), an object entry governs exactly the roles
//                 it names - { month, roles: ['primary', 'backup'] } restricts
//                 both, the form the seed writes for a list the office has
//                 published (Burchett's and Acton's November, T).
//   eastVacationRanges { [surgeonId]: [{ start, end }] } (Prompt 15 part 2,
//                 9/23) - the person's Davenport VACATIONS from the east_feed
//                 cache (east-feed.js eastVacations(rows, code)), keyed by the
//                 roster id the caller resolves from the East CODE (never a
//                 Davenport id). Ignored with a warning for an unknown id, an
//                 outside surgeon or a surgeon whose eastFeed feature is off.
//   eastVacationReviews  [{ person_id, start, end, decision }] - the
//                 east_vacation_reviews rows. A range with no row that matches
//                 it exactly (same person, start and end) is UNREVIEWED; a row
//                 decides 'away' or 'home' (rdEastReviewState over the rows
//                 filtered to this person mirrors helpers.js
//                 reviewStateFor(range, rows, personId); a test pins them equal).
//                 unreviewed and away -> a DERIVED vacation: every day of the
//                 range joins P.vacation exactly like a time_off row (both
//                 roles, the trailing edge for primary; the same hard codes
//                 'time-off:<date>' / 'day-before-vacation', so every consumer
//                 already understands them) and the result carries
//                 res.eastVacation = 'away' | 'unreviewed' for the UI gloss. A
//                 Silvis time_off day inside the range stands as the Silvis
//                 vacation (no gloss). home -> NOT a vacation: the day is
//                 eastClear - read as a dated availability for both roles
//                 (rowAvail: the weekday-pattern family incl. hardNeverWeekdays
//                 is lifted, obligations are not), known to East (no
//                 east-unknown; the forecast is not consulted - a Davenport
//                 vacation is Davenport's own statement he is off; a forecast
//                 value at or over the threshold there is a warning) and a
//                 small PRIMARY-only soft bonus { east-clear, -weights.eastClear }
//                 (default 2, Setup-editable); res.eastClear = true. On a home
//                 day the East feed cannot also say busy: if the data disagree
//                 the feed (published busy day, standing day, busy:true
//                 override) wins - no east-clear that day, one ctx warning per
//                 surgeon naming the days. Nothing here writes time_off rows.
//                 ctx.eastVacations[id] = { ranges, vacationDays, clearDays,
//                 feedBusyOnHome } is the derived picture for the UI and the
//                 generator's diagnostics. eastVacationConflicts(ctx, schedule)
//                 mirrors the time_off trigger for the derived ranges (a held
//                 day inside an unreviewed/away range, and the day before it
//                 for primary) - a report, never a block on a published lock.
//   surgeonRules[id].backupOptOut  true -> hard 'backup-opt-out' on every
//                 backup slot, holiday units included; never waived, no dated
//                 row lifts it (Faraz 9/22; nobody has opted out).
//   surgeonRules[id].hardNeverWeekdaysRoles  default ['primary'] (9/22); an
//                 empty list reads as the default.
//   Row precedence (Prompt 12 W, Faraz 9/22 evening - "own dates beat own
//                 patterns"): an explicit dated available / backup_only row for
//                 a role lifts every WEEKDAY-PATTERN rule for that date and
//                 role - hardNeverWeekdays included (it moved out of the
//                 never-lifted gates) - and never lifts an obligation: time off
//                 and its trailing edge, East busy / forecast-busy days,
//                 derived-week locks, availableWindows (moved INTO the
//                 never-lifted gates: a row outside a window opens nothing),
//                 backupOptOut, caps, consecutive limits, the other role. A
//                 manual/import lock is not a row: a lock holder on a pattern
//                 day keeps the lock with the rule listed in `conflicts`.
//   offers / periods (Prompt 14 P2, 9/23 - offers first, rules as the fallback):
//                 offers  = call_offers rows { person_id, day, role_pref
//                 primary|backup|either, source, entered_by, note }; periods =
//                 call_periods rows { id, label, start_day, end_day,
//                 offers_close_at, publish_by, status, rules_only_ids,
//                 offer_modes }. Per surgeon per period the STATUS is derived
//                 exactly like SQL offer_status(): 'submitted' when >= 1 offer
//                 lies inside [start_day, end_day], else 'rules_only' when the
//                 id is in rules_only_ids, else 'not_started'; the MODE is
//                 offer_modes[id] ('exhaustive' | 'preferred'), absent =
//                 'preferred'. Inside a period a SUBMITTED surgeon is
//                 offers-governed: exhaustive -> hard 'not-offered' on any
//                 day/role he did not offer ('either' = both roles); preferred
//                 -> soft 'offered' (-weights.offerBonus) on an offered day and
//                 soft 'outside-offers' (+weights.outsideOffers) on any other
//                 day, which stays eligible under his ORDINARY rules (weekday
//                 patterns, recurring lists, Aledo, caps, runs...). The
//                 'offered' bonus is emitted in BOTH modes (so an offered day
//                 beats a rules-only candidate whatever hardness he chose; the
//                 generator tapers it at his share - weights.offerBonusOverShare),
//                 and 'outside-offers' is pushed on a non-offered day of a
//                 submitted surgeon in both modes too - in preferred mode only
//                 in a calendar MONTH where he offered at least one day OF THAT
//                 PERIOD (B10, 9/23: a month he did not paint at all reads like a
//                 rules-only colleague's; status and mode stay period-wide); in exhaustive
//                 mode the day is also the hard 'not-offered' whatever the
//                 month, so the soft surfaces only on a claim result
//                 (opts.claim) and names the day as outside his offers for the
//                 open-shifts board. outsideOffersOn(ctx, day, role, id) is the
//                 ONE reading of that preferred-mode month scope (painting fix B,
//                 10/18): eligibility always carries the term, and the generator
//                 waives it while a placement still brings him towards his
//                 share (the mirror of the offered taper). Every
//                 offer is folded into P.avail as a dated available row for
//                 its role (item W: it lifts the weekday-pattern family incl.
//                 hardNeverWeekdays for that date and role; obligations never
//                 lift) - one code path decides. The dated lists
//                 (whitelist-month, outside-available-weeks) are set aside
//                 for a submitted EXHAUSTIVE surgeon inside the period (his
//                 not-offered governs) and STAND for a preferred one (10/18,
//                 Faraz: "List always stands" - painting only adds days; an
//                 offer, a dated row, lifts them on its own date and role);
//                 for rules_only / not_started surgeons, and on any day
//                 outside every period, today's rules apply byte for byte.
//                 opts.claim (a Prompt 13 claim = an offer made on the spot;
//                 the board's claims and every trade path) skips the
//                 exhaustive 'not-offered' and, for a surgeon submitted for
//                 the period (either mode), his dated lists (10/18, Faraz:
//                 "taking it counts as painting it"). offerState(ctx,
//                 day, id) / offeredOn(ctx, day, role, id) / outsideOffersOn(ctx,
//                 day, role, id) expose the facts;
//                 malformed rows and periods warn and are dropped (fail
//                 closed: a dropped offer never widens anyone's days).
//   groupRules.backupPolicy.openToEveryone  the 9/22 switch (absent = true);
//                 false restores the pre-9/22 both-roles reading of the rules
//                 listed below (explicit per-surgeon data is honoured either way).
//   surgeonRules[id].daysPerWindowWeek  { target, countsBackup } (Prompt 12 N,
//                 9/22 evening): a SOFT target of `target` PRIMARY days per
//                 Mon-Sun window week (countsBackup true counts either role);
//                 a placement at or under the target (0 or 1 other primaries
//                 held for target 2) -> 'window-week-below-target:<t>' at
//                 -weights.medium, over -> 'window-week-over-target:<t>' at
//                 weights.medium per day over. There is no hard window-week
//                 min/max: the pre-N keys min / max / minIsSoft are ignored
//                 with one ctx warning.
//   surgeonRules[id].preferAlternateDays  true -> soft 'consecutive-primary'
//                 (weights.medium) on a primary whose day before or after is
//                 his/her own primary (replaces the old handoff-partner soft).
//   surgeonRules[id].weekendBlockPenalty  a weight ('strong' | number): added
//                 by weekendUnitPatterns to every multi-day block and every
//                 split membership of that surgeon (a weekend day stays
//                 available as a standalone day in a daily pattern).
//   surgeonRules[id].weekendStyle 'daily'  a standalone weekend day is the
//                 normal pattern (memberPen 0); 'saturday-only' (older blobs)
//                 still means Saturday member of a split / daily only.
//   surgeonRules[id].handoffPartnerRequired  a DIAGNOSTICS flag the generator
//                 reads (diagnostics.handoffGaps); no eligibility effect.
//   surgeonRules[id].primaryContribution 'weekends'  (Prompt 12 L, 9/22; Khan)
//                 with groupRules.weights.weekendContribution (3 = medium; 0
//                 switches it off): a Fri/Sat/Sun PRIMARY evaluated as a member
//                 of a full Fri+Sat+Sun block (opts.asBlockMember) -> soft
//                 'weekend-primary' at -weekendContribution per day; a Fri/Sat/Sun
//                 BACKUP -> soft 'weekend-backup' at +weekendContribution per day.
//                 weekendUnitPatterns (which evaluates with skipPatternSoft) adds
//                 ONE unit-level term instead: -weekendContribution on his full
//                 primary block, +weekendContribution per membership of his in a
//                 backup pattern - so when East allows he is the weekend primary
//                 and someone else backs him up. Holiday units are not weekend
//                 units: no term on a holiday-unit day, no block bonus on a weekend
//                 a unit pre-empts (reduced). Any other value warns once.
//   surgeonRules[id].primaryContribution 'weekdays'  (Prompt 23 B1, Faraz 9/30;
//                 Khan) - the mirror of 'weekends': a PRIMARY on a weekday (a day
//                 outside groupRules.weekendUnit.days - Mon-Thu - or a STANDALONE
//                 Friday: a Friday whose Saturday and Sunday he does not hold as
//                 primary) -> soft 'weekday-primary' at -weights.weekendContribution;
//                 no weekend-block bonus and no backup term (his backups are
//                 balanced by the share alone). weekendUnitPatterns carries it as a
//                 unit-level term (-weekendContribution once on a pattern whose
//                 Friday he holds without its Saturday and Sunday). Never on a
//                 holiday-unit day.
//   surgeonRules[id].hardNeverWeekdaysNoticeDays  N (Prompt 23 B4, 9/30; Khan 56)
//                 - hardNeverWeekdays stays HARD only for a date at most N days
//                 after ctx.today (the day the placement is made - see below; a
//                 past date is inside the notice); a date further out is allowed
//                 for those roles with the soft 'hard-never-beyond-notice:<wd>' at
//                 +weights.hardNeverBeyondNotice (3), so his allowed weekdays fill
//                 first. A dated row / offer of his lifts the rule entirely, as
//                 before (W); absent or not a whole number >= 0 = hard everywhere
//                 (a malformed value warns once). A slot he already HOLDS on the
//                 STANDING schedule (ctx.heldSchedule, below) reads the soft term
//                 inside the notice too (Prompt 23 review, 10/1): it was placed when
//                 the notice allowed it, so the passing of time never turns it into a
//                 hard violation (fill-open-only fixedViolations, the publish
//                 preflight, the day editor's saved holder). A NEW placement - an
//                 open slot, someone else's slot (a claim, a trade, an editor pick),
//                 a preview's own new rows, every slot the generator places - stays
//                 measured from ctx.today.
//   heldSchedule  (review 2, 10/1) the standing schedule the caller declares -
//                 the rows that are FACTS (published / saved rows; a fill-open-only
//                 run's kept rows). buildContext snapshots { date: { primary, backup } }
//                 of input.heldSchedule, else of input.schedule AS GIVEN, into
//                 ctx.heldSchedule - a copy, so the generator's in-place working
//                 schedule and a caller's later edits never change it. The notice's
//                 held test reads ONLY this snapshot (never ctx.schedule, never
//                 assume-slots): the publish CLI passes the live rows (a preview's new
//                 row is new), the day editor the saved rows (a newly picked holder is
//                 new), and generate() narrows it for the run to the rows the run
//                 starts from (its own placements are new). Not an object -> one
//                 warning and nothing held.
//   ctx.today     input.today ('YYYY-MM-DD'); absent -> the Central date when the
//                 context is built (rdTodayCentral - the same expression as
//                 helpers.todayCentral and generator genTodayStr). Every ctx the
//                 app builds - Generate's run, the day editor's draft, the board's
//                 claim gate, the trade and give checks - therefore measures the
//                 notice from the day it is made; eligibility() itself never reads
//                 a clock. Tests pass a fixed today (test/seed-adapter.js).
//   surgeonRules[id].standaloneFriday  true (Prompt 23 B2, 9/30; Khan) - as
//                 PRIMARY a Friday on its own is a normal pattern for him (no style
//                 mismatch, no daily-pattern penalty), and the Saturday + Sunday
//                 then form their own unit for someone else; his own weekend
//                 shapes are {Fri}, {Sat, Sun} and {Fri, Sat, Sun}.
//                 weekendUnitPatterns adds the 'friday' pattern kind (one surgeon
//                 on the Friday + the Saturday-Sunday as a reduced unit: a block of
//                 two or two daily days) for a full weekend whenever the Friday
//                 holder or the Sat+Sun block holder carries the key. Backup
//                 weekends are unchanged.
//   surgeonRules[id].noLoneWeekendDay  true (Prompt 23 B2) - HARD for PRIMARY:
//                 never a lone Saturday or Sunday; holding one of the two needs the
//                 other (schedule, assume-slots or the evaluated slot) -
//                 'lone-weekend-day:<Sat|Sun>'. A weekend a holiday unit cuts (the
//                 partner day is a holiday-unit day) and a holiday-unit day itself
//                 are exempt; a dated row / offer of his for the day lifts it (a
//                 shape rule of his own, the weekday-pattern family - W); a lock is
//                 a fact (conflicts).
//   surgeonRules[id].weekendCap  { perMonth, countsEast, roles, days, weight }
//                 (Prompt 23 B3, 9/30; Khan { perMonth: 2, countsEast: true,
//                 roles: ["primary"], weight: "strong" }) - SOFT: at most perMonth
//                 weekends a month. A weekend (Fri-Sun) counts ONCE, in the month
//                 of its Saturday, when he holds a role in `roles` (default
//                 ["primary"]) on one of its `days` (default ["Sat", "Sun"] - a
//                 standalone Friday is a weekday and does not count) or, with
//                 countsEast, is East-busy on one of those days (rdEastBusyOn: the
//                 feed's busy days with the overrides, eastStanding days, and the
//                 forecast at or over the busy threshold outside the published
//                 coverage - the set rdStatic blocks primary on). The term is
//                 'weekend-cap:<n>' at `weight` for each weekend past perMonth, on the
//                 weekend's first held counted day, never on a weekend the East data
//                 already count (Prompt 23 review, 10/1 - it used to read weight x
//                 (count - perMonth) on every held weekend of the month, which a
//                 finished schedule summed past "weight per weekend over"): a NEW
//                 weekend (a candidate placement - the weekend is not on ctx.schedule
//                 yet) pays weight when the month then counts more than perMonth (the
//                 cost of adding it), a candidate day of a weekend that already counts
//                 through another day he holds pays nothing (review 2, 10/1 - it adds
//                 no weekend); a weekend he already holds pays weight when it
//                 is past perMonth in the month's order - the East weekends first,
//                 then his locked weekends, then the rest by date - so the terms of a
//                 finished schedule add up to weight x (count - perMonth) whenever the
//                 East data alone stay within the cap. Never lifted by an offer (a
//                 cap). Malformed -> one warning, ignored.
//   surgeonRules[id].restBetweenStretches  { minDaysOff, weight } (Faraz 10/18,
//                 Acton's rest preference; Acton { minDaysOff: 2, weight: "medium" })
//                 - SOFT: at least minDaysOff days off between his call stretches.
//                 Primary AND backup are call days (schedule, assume-slots and the
//                 evaluated slot). A stretch is his held days in a row, and the held
//                 days of one weekend unit (the groupRules.weekendUnit.days of a
//                 Fri-Sun weekend - all three in the seed) or of one holiday unit
//                 count as ONE stretch however they sit, transitively (his split
//                 Fri + Sun, a colleague on the Saturday, is one stretch - never a
//                 short rest; so are a holiday unit and the weekend it shares a day
//                 with), and every held day between a stretch's first and last day
//                 belongs to it (a unit's days need not be consecutive); the run inside a
//                 stretch stays the max-consecutive limits' business. Fewer than
//                 minDaysOff days off between the stretch through the evaluated day
//                 and the one before or after it -> 'short-rest:<days off>' at weight x
//                 (minDaysOff - days off) per short side, read only on the stretch's
//                 FIRST day (the rest before it) and LAST day (the rest after it): a
//                 candidate pays for the rest its placement shortens, an inner day
//                 pays nothing, and a finished schedule shows each short rest on the
//                 call day on either side of it (Generate's score and preview: on
//                 each such day it placed in the range - a locked side or one beyond
//                 the range is not scored, so such a rest counts once). Never hard,
//                 never lifted by an offer;
//                 claims and trades only see the term. minDaysOff a whole number from
//                 1 to 14 (1 = no effect), weight a weight name or a number >= 0
//                 (default "medium"); malformed -> one warning, ignored.
//
// Backup is open to everyone (Faraz 9/22, rules doc section 1 "Roles per day"):
// outreach days, OR days, Clinton/Aledo days, the recurring whitelist, governed
// months and the weeks whitelist restrict PRIMARY only. Still blocking backup:
// vacations, holiday opt-outs, explicit unavailable / no_backup rows, derived
// East locks, the other role the same day, backup caps, Sarkar's windows and an
// explicit backupOptOut. Fierce's outsideDerivedWeeks pattern stays per-role
// data (the seed says backup:true on every weekday).
//
// Every rule reads data from surgeonRules / groupRules - there is no
// surgeon-specific branch in this file.

var RD_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
var RD_DAY_MS = 86400000;
var RD_MASK = { primary: 1, backup: 2, any: 3 };
var rdInfoCache = Object.create(null);
var rdMonthCache = Object.create(null);

/* ------------------------------------------------------------------ dates */

function rdPad2(n) { return n < 10 ? "0" + n : "" + n; }

// Day number (days since 1970-01-01, UTC arithmetic so DST never shifts a day).
function rdFromDayNum(n) {
  var dt = new Date(n * RD_DAY_MS);
  return dt.getUTCFullYear() + "-" + rdPad2(dt.getUTCMonth() + 1) + "-" + rdPad2(dt.getUTCDate());
}

// Cached facts about one 'YYYY-MM-DD' string.
function rdInfo(s) {
  var i = rdInfoCache[s];
  if (i) return i;
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("rules.js: bad date string " + JSON.stringify(s));
  var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
  var n = Math.round(Date.UTC(y, m - 1, d) / RD_DAY_MS);
  var wdi = ((n + 3) % 7 + 7) % 7; // 1970-01-01 was a Thursday -> index 3 (Mon = 0)
  i = {
    s: s, y: y, m: m, d: d, n: n, wdi: wdi, wd: RD_WEEKDAYS[wdi],
    month: s.slice(0, 7),
    nth: Math.floor((d - 1) / 7) + 1,              // nth occurrence of this weekday in its month
    monday: rdFromDayNum(n - wdi),                  // Monday of the Mon-Sun week containing s
    friday: wdi >= 4 ? rdFromDayNum(n - (wdi - 4)) : null // Friday of the weekend unit (Fri/Sat/Sun only)
  };
  rdInfoCache[s] = i;
  return i;
}

function rdFmt(d) { return d.getFullYear() + "-" + rdPad2(d.getMonth() + 1) + "-" + rdPad2(d.getDate()); }
function rdParse(s) { var i = rdInfo(s); return new Date(i.y, i.m - 1, i.d); }
function rdAddDays(s, n) { return rdFromDayNum(rdInfo(s).n + n); }
function rdWeekday(s) { return rdInfo(s).wd; }
function rdDaysBetween(a, b) { return rdInfo(b).n - rdInfo(a).n; }
function rdDaysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function rdMonthKey(y, m) { return y + "-" + rdPad2(m); }

// All date strings of 'YYYY-MM' (cached).
function rdMonthDays(month) {
  var c = rdMonthCache[month];
  if (c) return c;
  var y = +month.slice(0, 4), m = +month.slice(5, 7), dim = rdDaysInMonth(y, m), out = [];
  for (var d = 1; d <= dim; d++) out.push(month + "-" + rdPad2(d));
  rdMonthCache[month] = out;
  return out;
}

// Date of the nth <weekday> of month (y, m), or null when the month has no nth one.
function rdNthWeekdayOfMonth(y, m, weekday, n) {
  var first = rdInfo(rdMonthKey(y, m) + "-01");
  var target = RD_WEEKDAYS.indexOf(weekday);
  if (target < 0) return null;
  var day = 1 + ((target - first.wdi + 7) % 7) + (n - 1) * 7;
  if (day > rdDaysInMonth(y, m)) return null;
  return rdMonthKey(y, m) + "-" + rdPad2(day);
}

/* --------------------------------------------------------------- patterns */

// matchesPattern(dateStr, pattern) -> boolean. Weekday names are 'Mon'..'Sun'.
//   { dates: [...] }                     explicit list (membership)
//   { start, end }                       inclusive range
//   { weekday }                          every such weekday
//   { weekday, nth: [2,4] }              nth occurrence of that weekday in its month
//                                        (nth = floor((dayOfMonth-1)/7)+1)
//   { weekday, nthWeekOfMonth: 3 }       that weekday inside the Mon-Sun week that CONTAINS
//                                        the nth anchor weekday (anchor default 'Wed') of the
//                                        month. 'Friday of the 3rd week' = the Friday of the
//                                        Mon-Sun week containing the 3rd Wednesday. Because
//                                        such a week can start in the previous month (a Mon/Tue
//                                        before a 1st Wednesday on the 1st-3rd), the date's own
//                                        month AND the following month are both tried.
//   { weekday, beforeNthMonday: [2,4] }  the weekday immediately before an nth Monday, i.e.
//                                        date + 1 day is a Monday whose nth is in the list
//                                        (with weekday 'Sun' this is the Sunday before it).
// A pattern that names none of these keys never matches. An array of patterns
// matches when any element matches.
function matchesPattern(dateStr, pattern) {
  if (!pattern) return false;
  if (Array.isArray(pattern)) {
    for (var k = 0; k < pattern.length; k++) if (matchesPattern(dateStr, pattern[k])) return true;
    return false;
  }
  var info = rdInfo(dateStr);
  var matchedSomething = false;
  if (pattern.dates) {
    if (pattern.dates.indexOf(dateStr) < 0) return false;
    matchedSomething = true;
  }
  if (pattern.start || pattern.end) {
    if (pattern.start && dateStr < pattern.start) return false;
    if (pattern.end && dateStr > pattern.end) return false;
    matchedSomething = true;
  }
  if (pattern.weekday) {
    if (pattern.weekday !== info.wd) return false;
    matchedSomething = true;
  }
  if (pattern.nth !== undefined && pattern.nth !== null) {
    var nthList = Array.isArray(pattern.nth) ? pattern.nth : [pattern.nth];
    if (nthList.indexOf(info.nth) < 0) return false;
    matchedSomething = true;
  }
  if (pattern.nthWeekOfMonth !== undefined && pattern.nthWeekOfMonth !== null) {
    var anchor = pattern.anchorWeekday || "Wed";
    var inWeek = false;
    for (var step = 0; step < 2 && !inWeek; step++) {
      var y = info.y, m = info.m + step;
      if (m > 12) { m = 1; y++; }
      var anchorDate = rdNthWeekdayOfMonth(y, m, anchor, pattern.nthWeekOfMonth);
      if (!anchorDate) continue;
      var monN = rdInfo(rdInfo(anchorDate).monday).n;
      if (info.n >= monN && info.n <= monN + 6) inWeek = true;
    }
    if (!inWeek) return false;
    matchedSomething = true;
  }
  if (pattern.beforeNthMonday !== undefined && pattern.beforeNthMonday !== null) {
    var list = Array.isArray(pattern.beforeNthMonday) ? pattern.beforeNthMonday : [pattern.beforeNthMonday];
    var next = rdInfo(rdAddDays(dateStr, 1));
    if (next.wd !== "Mon" || list.indexOf(next.nth) < 0) return false;
    matchedSomething = true;
  }
  return matchedSomething;
}

/* ---------------------------------------------------------------- weights */

function defaultWeights() {
  return {
    low: 1, medium: 3, strong: 10, preferred: -1,
    patternDaily: 5, patternMismatch: 3, backToBackWeekend: 3, backupAfterPrimary: 1,
    noTargetWeekday: 1, eastUnknown: 1, eastForecastBelowThreshold: 2, smoothingTolerance: 2,
    longRunPerDay: 3, // Prompt 12 A (9/22): per day beyond surgeonRules.<id>.maxConsecutiveAnyRole (= medium)
    weekendContribution: 3, // Prompt 12 L (9/22): primaryContribution "weekends" - full-block primary bonus / weekend backup penalty (= medium)
    eastClear: 2, // Prompt 15 part 2 (9/23): PRIMARY bonus on a 'home' East vacation day (no East call, no OR block); 0 switches it off
    offerBonus: 6,     // Prompt 14 P2 (9/23): soft 'offered' bonus on a submitted surgeon's offered day (strong; 0 = off)
    outsideOffers: 6,  // Prompt 14 P2 (9/23): soft 'outside-offers' penalty on a submitted surgeon's non-offered day - preferred mode, and an exhaustive surgeon's claim result (strong; 0 = off)
    offerBonusOverShare: 0, // Prompt 14 P2 review (9/23): what the 'offered' bonus reads in the GENERATOR once the placement no longer brings him towards his share for the role and month (0 = the bonus stops at the share; = offerBonus restores the untapered reading). rules.js itself always emits -offerBonus.
    hardNeverBeyondNotice: 3 // Prompt 23 B4 (9/30): soft 'hard-never-beyond-notice:<wd>' on a hardNeverWeekdays day further out than surgeonRules.<id>.hardNeverWeekdaysNoticeDays; 3 (= medium) equals the weekday-primary bonus at the DEFAULT weekendContribution 3, so such a day nets 0 for a "weekdays" surgeon - allowed, never preferred over a colleague - and his allowed weekdays fill first. It cancels the bonus only while weekendContribution is 3: raising weekendContribution in Setup makes a far Tue/Thu net negative (preferred over a colleague) again unless this weight is raised with it (the 10/1 Jan - Jun preview, rules today 11/23: at 3 Khan read Mon/Wed 18, Tue/Thu 9; at 5 and 10, 16 and 8 - rules doc section 8 item 23 (h)); 0 = off
  };
}

/* ------------------------------------------------------- shift weights */
// Prompt 32 step 1 (Faraz 10/11, decision 9): the WEIGHTED LOAD counts Silvis days only - a primary day
// weighs `primary`, a backup day `backup`. The weights are data, groupRules.shiftAccounting.weights; this
// is the ONE reader (Totals, the fairness view and - Prompt 32 step 2 - the generator all call it; rules.js
// holds it because the generator under Node requires rules.js only and the page / worker see it as a
// global). Each key falls back to SHIFT_WEIGHT_DEFAULTS on its own when it is not a positive finite
// number; null / an absent block read as the defaults (the live blob's null included). NOT
// groupRules.weights - that is the soft-penalty table (defaultWeights above). A present but unreadable
// value warns once in buildContext. Fresh copies; the blob's own object is never handed out.
var SHIFT_WEIGHT_DEFAULTS = Object.freeze({ primary: 1, backup: 0.5 });
function rdShiftWeightOk(v) { return typeof v === "number" && isFinite(v) && v > 0; }
function shiftWeightsOf(groupRules) {
  var sa = groupRules && typeof groupRules === "object" ? groupRules.shiftAccounting : null;
  var w = sa && typeof sa === "object" ? sa.weights : null;
  var obj = w && typeof w === "object" && !Array.isArray(w) ? w : {};
  return {
    primary: rdShiftWeightOk(obj.primary) ? obj.primary : SHIFT_WEIGHT_DEFAULTS.primary,
    backup: rdShiftWeightOk(obj.backup) ? obj.backup : SHIFT_WEIGHT_DEFAULTS.backup
  };
}
// The parts of a PRESENT shiftAccounting.weights that shiftWeightsOf cannot read: [] when it is null /
// absent / readable (a missing key is not junk - it reads the default quietly), ["weights"] when it is
// not an object at all - buildContext's warning.
function rdShiftWeightsBad(groupRules) {
  var sa = groupRules && typeof groupRules === "object" ? groupRules.shiftAccounting : null;
  var w = sa && typeof sa === "object" ? sa.weights : undefined;
  if (w === undefined || w === null) return [];
  if (typeof w !== "object" || Array.isArray(w)) return ["weights"];
  return ["primary", "backup"].filter(function (k) { return w[k] !== undefined && !rdShiftWeightOk(w[k]); });
}

// Prompt 23 B4: the Central date - the same expression as helpers.js todayCentral and
// generator.js genTodayStr. Read ONCE by buildContext when the input carries no today;
// eligibility() never reads a clock.
function rdTodayCentral() {
  try {
    var s = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
    if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s)) return s;
  } catch (e) { /* fall through to the device date */ }
  return rdFmt(new Date());
}

// resolveWeight(ctx, 'medium' | 4 | '2.5') -> number. Unknown strings fall back to medium.
function resolveWeight(ctx, w) {
  var W = (ctx && ctx.weights) || defaultWeights();
  if (typeof w === "number" && !isNaN(w)) return w;
  if (typeof w === "string") {
    if (Object.prototype.hasOwnProperty.call(W, w)) return W[w];
    var f = parseFloat(w);
    if (!isNaN(f)) return f;
  }
  return W.medium;
}

/* ------------------------------------------------------------- context */

function rdToSet(v) {
  if (!v) return new Set();
  if (v instanceof Set) return new Set(v);
  if (Array.isArray(v)) return new Set(v);
  if (typeof v === "object") return new Set(Object.keys(v).filter(function (k) { return v[k]; }));
  return new Set();
}

function rdEachDayInRange(start, end, fn) {
  if (!start || !end || end < start) return;
  var a = rdInfo(start).n, b = rdInfo(end).n;
  if (b - a > 5000) throw new Error("rules.js: range too long " + start + ".." + end);
  for (var n = a; n <= b; n++) fn(rdFromDayNum(n));
}

// Normalize schedule entries in place: a seed/import row may carry a single
// `locked` flag; the engine reads primaryLocked/backupLocked. A null slot is
// never locked (groupRules.locks.nullSlotIsNeverLocked).
function rdNormalizeSchedule(schedule) {
  var keys = Object.keys(schedule);
  for (var i = 0; i < keys.length; i++) {
    var e = schedule[keys[i]];
    if (!e || typeof e !== "object") continue;
    if (e.primary === undefined) e.primary = null;
    if (e.backup === undefined) e.backup = null;
    if (e.primaryLocked === undefined) e.primaryLocked = !!(e.locked && (e.primary != null || e.externalCover));
    if (e.backupLocked === undefined) e.backupLocked = !!(e.locked && e.backup != null);
    if (e.externalCover === undefined) e.externalCover = null;
  }
  return schedule;
}

// rdHeldSnapshot(schedule) -> { 'YYYY-MM-DD': { primary, backup } } - a copy of the holders of every row that has one
// (review 2, 10/1: ctx.heldSchedule, the standing schedule the notice's held test reads). Never mutates its input.
// Prompt 43 (12/3): a row with a day cover carries dayCover too - only then, so every other row reads { primary, backup }
// exactly as before - and a standing COVER asked again as the cover (opts.dayCover) is "held" for the notice like any
// standing holder of his own slot.
function rdHeldSnapshot(schedule) {
  var out = Object.create(null);
  if (!schedule || typeof schedule !== "object") return out;
  Object.keys(schedule).forEach(function (d) {
    var e = schedule[d];
    if (!e || typeof e !== "object") return;
    var p = e.primary || null, b = e.backup || null;
    if (p || b) { out[d] = { primary: p, backup: b }; if (p && e.dayCover) out[d].dayCover = e.dayCover; }
  });
  return out;
}

function rdAvailRec(map, date) {
  var r = map[date];
  if (!r) r = map[date] = { unavail: 0, avail: 0, backupOnly: false, noBackup: false, avoid: 0, prefer: 0 };
  return r;
}

// explicitListMonths -> { 'YYYY-MM': roleMask }. A string entry governs the
// roles of `stringMask` (buildContext passes primary only while backup is open
// to everyone, both roles under the closed policy); { month, roles } governs
// exactly the listed roles whatever the policy (an object without roles = both).
function rdGovernedMonths(list, stringMask) {
  var out = Object.create(null);
  var sm = typeof stringMask === "number" ? stringMask : RD_MASK.any;
  (list || []).forEach(function (e) {
    if (typeof e === "string") out[e] = (out[e] || 0) | sm;
    else if (e && typeof e === "object" && e.month) {
      var roles = Array.isArray(e.roles) && e.roles.length ? e.roles : ["primary", "backup"];
      roles.forEach(function (r) { out[e.month] = (out[e.month] || 0) | (RD_MASK[r] || 0); });
    }
  });
  return out;
}

// eastBusyDays[id] -> Set of date strings. Accepts an array, a Set, a
// { date: truthy } map or deriveKhanBusyDays()'s { busy, reasons } object; any
// non-date key is dropped with a ctx warning instead of silently becoming a
// never-matching "day" (which would make the surgeon never East-busy).
function rdBusySet(ctx, id, v) {
  if (!v) return new Set();
  if (typeof v === "object" && !(v instanceof Set) && !Array.isArray(v) && v.busy) v = v.busy;
  var out = new Set(), bad = [];
  rdToSet(v).forEach(function (d) {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) out.add(d); else bad.push(String(d));
  });
  if (bad.length) ctx.warnings.push("eastBusyDays[" + id + "]: ignored " + bad.length + " non-date key(s) [" + bad.slice(0, 3).join(", ") + "] - pass date strings or the { busy } object from deriveKhanBusyDays");
  return out;
}

// eastOverrides[id] -> { 'YYYY-MM-DD': true | false }. Non-date keys and
// non-boolean values are dropped with ONE ctx warning per surgeon (an override
// that silently did nothing would be the worst outcome - Prompt 12 C, 9/22).
function rdOverrideMap(ctx, id, v) {
  var out = Object.create(null);
  if (!v || typeof v !== "object") return out;
  var bad = [];
  Object.keys(v).forEach(function (d) {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof v[d] === "boolean") out[d] = v[d];
    else bad.push(d + "=" + JSON.stringify(v[d]));
  });
  if (bad.length) ctx.warnings.push("eastOverrides[" + id + "]: ignored " + bad.length + " entr" + (bad.length === 1 ? "y" : "ies") + " [" + bad.slice(0, 3).join(", ") + "] - pass { 'YYYY-MM-DD': true|false } (east-feed.js overridesByPerson)");
  return out;
}

// buildContext(input) -> ctx. See the file header and the docs for the input
// shape. Everything per surgeon is precomputed once here so eligibility() is
// O(1)-ish per call.
function buildContext(input) {
  input = input || {};
  var roster = input.roster || [];
  var surgeonRules = input.surgeonRules || {};
  var groupRules = input.groupRules || {};
  var weights = Object.assign(defaultWeights(), groupRules.weights || {});
  var holidaysIn = input.holidays || {};
  var weekendDays = (groupRules.weekendUnit && groupRules.weekendUnit.days) || ["Fri", "Sat", "Sun"];
  var schedule = rdNormalizeSchedule(input.schedule || {});
  // Review 2 (10/1): the standing schedule the notice's held test reads - input.heldSchedule when the caller declares
  // one (the publish CLI: the live rows; the day editor: the saved rows), else input.schedule as given; always a copy.
  var heldIn = input.heldSchedule, heldBad = heldIn !== undefined && heldIn !== null && (typeof heldIn !== "object" || Array.isArray(heldIn));
  var heldSchedule = rdHeldSnapshot(heldIn === undefined || heldIn === null ? schedule : (heldBad ? null : heldIn));
  var dayBefore = groupRules.dayBeforeRules || {};
  var forecastThreshold = (groupRules.eastFeed && groupRules.eastFeed.forecast && groupRules.eastFeed.forecast.busyThreshold);
  if (typeof forecastThreshold !== "number") forecastThreshold = 0.5;
  // 9/22 doctrine switch (groupRules.backupPolicy.openToEveryone; absent = open).
  // false restores the pre-9/22 reading: the weekday-pattern family, the dated
  // whitelists, the Aledo week and the hardNeverWeekdays default govern BOTH roles.
  var backupOpen = !(groupRules.backupPolicy && groupRules.backupPolicy.openToEveryone === false);
  // 9/22 (Prompt 12 K): the group default cap is on PRIMARY days per month
  // (groupRules.defaultMonthlyCap.primary). The pre-K key 'total' is read as an
  // alias (one warning) so an older blob keeps its cap until Setup rewrites it.
  // Prompt 32 (Faraz 10/11): the group default is { primary (HARD, optional),
  // preferred (SOFT, optional) } - the seed's is { preferred: 7 }: 7 is the group's
  // soft monthly primary limit, not a hard rule. A preferred that is not a positive
  // number is ignored with one warning (no group soft limit).
  var dmc = groupRules.defaultMonthlyCap;
  var defaultCap = null, defaultCapLegacy = false, defaultPreferred = null, defaultPreferredBad = false;
  if (dmc && typeof dmc.primary === "number") defaultCap = dmc.primary;
  else if (dmc && typeof dmc.total === "number") { defaultCap = dmc.total; defaultCapLegacy = true; }
  if (dmc && typeof dmc.preferred === "number" && isFinite(dmc.preferred) && dmc.preferred > 0) defaultPreferred = dmc.preferred;
  else if (dmc && typeof dmc === "object" && dmc.preferred !== undefined && dmc.preferred !== null) defaultPreferredBad = true;
  // Prompt 23 B4: the day the placement is made (the hardNeverWeekdays notice is measured from it) -
  // input.today, else the Central date now (the one clock read; see the header). A malformed value
  // warns below and falls back the same way.
  var todayIn = input.today;
  var todayOk = rdIsDateStr(todayIn) && rdFromDayNum(rdInfo(todayIn).n) === todayIn;
  var today = todayOk ? todayIn : rdTodayCentral();

  var ctx = {
    roster: roster,
    rosterById: {},
    activeIds: [],
    allIds: [],
    externalIds: [],   // active roster entries of type "external" (Prompt 12 M): hand-written only, never in activeIds
    surgeonRules: surgeonRules,
    groupRules: groupRules,
    weights: weights,
    weekendDays: weekendDays,
    holidays: holidaysIn,
    holidayFlags: groupRules.holidays || {},
    schedule: schedule,
    heldSchedule: heldSchedule,         // review 2 (10/1): the standing rows (a snapshot) - the notice's held test reads only this
    per: {},
    holidayByDay: Object.create(null),
    holidayUnitsAll: [],
    holidayUnitsGapped: [],             // review 10/18: units whose days are not consecutive (restBetweenStretches; filled below)
    derivedByDay: Object.create(null),
    derivedUnitDays: [],                // Faraz 11/11: [{ day, role, surgeonId, unit }] - the days a holiday unit adds to a derived week
    derivedUnitBase: Object.create(null), // 11/11 review: "day|role|id" of an added day -> { base: the unit days of his week, weekMonday } (derivedUnitLost)
    derivedVacationYields: [],          // Faraz 11/11: [{ day, role, surgeonId, reason, unit }] - derived days that yield to his own vacation
    eastCoverage: null,
    forecastThreshold: forecastThreshold,
    trailingEdgeRoles: Array.isArray(dayBefore.trailingEdgeRoles) ? dayBefore.trailingEdgeRoles : ["primary"],   // a non-list reads as the default (warned below; helpers.planHolidays reads it the same way)
    aledoDayBeforeRoles: dayBefore.aledoDayBeforeRoles || ["primary"],
    countBackupInConsecutive: !!groupRules.countBackupInConsecutive,
    defaultMaxConsecutive: typeof groupRules.defaultMaxConsecutiveDays === "number" ? groupRules.defaultMaxConsecutiveDays : 2,
    defaultCap: defaultCap,        // HARD cap on PRIMARY days per month for a surgeon on the group default - no key or null (null = none)
    defaultPreferred: defaultPreferred, // Prompt 32: the group's SOFT limit on the same count (null = none; the seed's 7)
    backupDistinct: groupRules.backupDistinctFromPrimary !== false,
    backupOpen: backupOpen,
    rangeStart: input.rangeStart || null,
    rangeEnd: input.rangeEnd || null,
    today: today,                       // Prompt 23 B4: 'YYYY-MM-DD' the notice is measured from
    todayN: rdInfo(today).n,
    periods: [],                        // Prompt 14 P2: normalized call_periods rows, sorted by start (rdBuildOffers)
    periodOfDay: Object.create(null),   // Prompt 14 P2: 'YYYY-MM-DD' -> index into ctx.periods (first period wins an overlap)
    warnings: [],
    _memo: Object.create(null)
  };

  // 9/22 (Prompt 12 A): the holiday-unit collapse is per surgeon now
  // (surgeonRules.<id>.holidayUnitCountsAsOneDay); an older blob's group key is
  // never honoured - one warning so Setup can drop it.
  if (ctx.holidayFlags && Object.prototype.hasOwnProperty.call(ctx.holidayFlags, "unitExemptFromMaxConsecutive")) {
    ctx.warnings.push("groupRules.holidays.unitExemptFromMaxConsecutive is ignored (Prompt 12 A, 9/22): a holiday unit counts as one day for the consecutive limits only for a surgeon whose surgeonRules.<id>.holidayUnitCountsAsOneDay is true - remove the group key from the blob");
  }
  if (heldBad) ctx.warnings.push("heldSchedule is not a { 'YYYY-MM-DD': row } object (review 2, 10/1): read as nothing held - every Tue/Thu inside a hardNeverWeekdays notice is judged as a new placement");
  if (todayIn !== undefined && todayIn !== null && !todayOk) ctx.warnings.push("today " + JSON.stringify(todayIn) + " is not a 'YYYY-MM-DD' date (Prompt 23): read as the Central date " + today + " - the hardNeverWeekdays notice is measured from it");
  if (dayBefore.trailingEdgeRoles !== undefined && dayBefore.trailingEdgeRoles !== null && !Array.isArray(dayBefore.trailingEdgeRoles)) ctx.warnings.push("groupRules.dayBeforeRules.trailingEdgeRoles = " + JSON.stringify(dayBefore.trailingEdgeRoles) + " is not a list (11/11): read as [\"primary\"] - the day before a vacation refuses primary only");
  if (defaultCapLegacy) ctx.warnings.push("groupRules.defaultMonthlyCap.total is a legacy key (Prompt 12 K, 9/22): read as defaultMonthlyCap.primary = " + defaultCap + " (a cap on PRIMARY days per month) - rename it in Setup");
  if (defaultPreferredBad) ctx.warnings.push("groupRules.defaultMonthlyCap.preferred = " + JSON.stringify(dmc.preferred) + " is not a positive number (Prompt 32): ignored - the group has no soft monthly limit; set it in Setup -> Rules");
  // Prompt 32 step 1: an unreadable shift weight would fall back silently - say so once, with what is read instead
  var swBad = rdShiftWeightsBad(groupRules);
  if (swBad.length) {
    var swRead = shiftWeightsOf(groupRules);
    ctx.warnings.push("groupRules.shiftAccounting.weights = " + JSON.stringify(groupRules.shiftAccounting.weights) + ": " + swBad.join(" / ") + " is not a positive number (Prompt 32) - read as { primary: " + swRead.primary + ", backup: " + swRead.backup + " } (an unreadable key takes the default { primary: " + SHIFT_WEIGHT_DEFAULTS.primary + ", backup: " + SHIFT_WEIGHT_DEFAULTS.backup + " }); fix it in Setup -> Rules -> Edit group rules as JSON");
  }
  // audit RG-1 (9/23): "anyone not opted out may cover a holiday" is fixed behaviour - the opt-out is
  // surgeonRules.<id>.holidayRules.holidaysOff (hard holiday-opt-out:<name>), the waiver family is
  // holidays.ignoreWeekdayRules; eligibility() never read the former group key. Warn so the blob can drop it.
  if (ctx.holidayFlags && Object.prototype.hasOwnProperty.call(ctx.holidayFlags, "anyoneMayCoverUnlessOptedOut")) {
    ctx.warnings.push("groupRules.holidays.anyoneMayCoverUnlessOptedOut is ignored (audit RG-1, 9/23; never read since e7eec23, 9/22): anyone not opted out (surgeonRules.<id>.holidayRules.holidaysOff) may cover a holiday is fixed behaviour - remove the key from the blob");
  }
  // audit RG-2 (9/23): a day no East data (published or forecast) covers is always clear with the soft
  // east-unknown penalty (weights.eastUnknown) and listed in diagnostics - no key flips that.
  if (groupRules.eastFeed && Object.prototype.hasOwnProperty.call(groupRules.eastFeed, "unknownIsBusy")) {
    ctx.warnings.push("groupRules.eastFeed.unknownIsBusy is not read by the engine (audit RG-2, 9/23): an uncovered East day is always clear with the soft east-unknown penalty (weights.eastUnknown) - remove the key from the blob");
  }
  // B10 (9/23, pre-launch review section 4): three more group keys the engine never read left the seed; an older blob
  // that still carries one warns once, like RG-1 / RG-2, and nothing changes.
  if (groupRules.generationHorizons && Object.prototype.hasOwnProperty.call(groupRules.generationHorizons, "presets")) {
    ctx.warnings.push("groupRules.generationHorizons.presets is not read by the engine (B10, 9/23): the 3 / 6 / 9 / 12-month presets are the app's own (Generate) - remove the key from the blob");
  }
  if (groupRules.eastFeed && groupRules.eastFeed.forecast && Object.prototype.hasOwnProperty.call(groupRules.eastFeed.forecast, "penaltyBelowThreshold")) {
    ctx.warnings.push("groupRules.eastFeed.forecast.penaltyBelowThreshold is not read by the engine (B10, 9/23): the below-threshold forecast penalty is always weights.eastForecastBelowThreshold - remove the key from the blob");
  }
  if (groupRules.locks && Object.prototype.hasOwnProperty.call(groupRules.locks, "nullSlotIsNeverLocked")) {
    ctx.warnings.push("groupRules.locks.nullSlotIsNeverLocked is not read by the engine (B10, 9/23): an empty slot is never locked - fixed importer behaviour, not a switch - remove the key from the blob");
  }

  if (input.eastFeedCoverage && input.eastFeedCoverage.from && input.eastFeedCoverage.to) {
    // A9 (Astra's 12/15 review; Faraz's go 12/16): the published Mondays (east-feed.js coverageOf's set) decide - a week
    // Davenport skipped between two published ones is NOT published (forecast, week lists, east-unknown as for any
    // unpublished week). An input without the set (an older caller) keeps the bounds' reading. A malformed entry or a
    // date that is not a Monday never matches a day.
    var cm = Array.isArray(input.eastFeedCoverage.mondays) ? input.eastFeedCoverage.mondays.filter(function (m) {
      return typeof m === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m) && rdInfo(m).wdi === 0;
    }) : null;
    ctx.eastCoverage = { from: input.eastFeedCoverage.from, to: input.eastFeedCoverage.to,
      fromN: rdInfo(input.eastFeedCoverage.from).n, toN: rdInfo(input.eastFeedCoverage.to).n, mondays: cm ? new Set(cm) : null };
  }

  // Holiday units: arbitrary sorted day lists, looked up by day across every year key.
  var unitsByYear = holidaysIn.units || {};
  Object.keys(unitsByYear).sort().forEach(function (yearKey) {
    (unitsByYear[yearKey] || []).forEach(function (u) {
      if (!u || !Array.isArray(u.days) || !u.days.length) return;
      var unit = { name: u.name, tier: u.tier || "major", year: yearKey, days: u.days.slice().sort() };
      ctx.holidayUnitsAll.push(unit);
      unit.days.forEach(function (d) { ctx.holidayByDay[d] = unit; });
    });
  });
  ctx.holidayUnitsAll.sort(function (a, b) { return a.days[0] < b.days[0] ? -1 : a.days[0] > b.days[0] ? 1 : 0; });
  // restBetweenStretches (review 10/18): the units whose days are not consecutive (Setup > Holidays takes any list) - a held
  // day between two held days of such a unit belongs to their stretch; none in the seed, so the term's walk skips this. A
  // unit's days here are the days it OWNS - ctx.holidayByDay's reading (a day listed in two units is the last one's, as
  // everywhere in the engine) - and a day that is no 'YYYY-MM-DD' date is skipped (never a throw: the rest of the engine
  // accepts such a unit).
  ctx.holidayUnitsAll.forEach(function (u) {
    var own = u.days.filter(function (d) { return ctx.holidayByDay[d] === u && rdIsDateStr(d); });
    for (var k = 1; k < own.length; k++) if (rdInfo(own[k]).n !== rdInfo(own[k - 1]).n + 1) { ctx.holidayUnitsGapped.push({ name: u.name, days: own }); return; }
  });

  // Roster.
  roster.forEach(function (r) {
    if (!r || !r.id) return;
    ctx.rosterById[r.id] = r;
    ctx.allIds.push(r.id);
    if (r.active === false) return;
    if (r.type === "external") ctx.externalIds.push(r.id); else ctx.activeIds.push(r.id);
  });

  // Per-surgeon precompute.
  ctx.allIds.forEach(function (id) {
    var r = ctx.rosterById[id];
    var rules = surgeonRules[id] || {};
    var ef = rules.eastFeed || {};
    var hr = rules.holidayRules || {};
    var P = {
      id: id,
      active: r.active !== false,
      external: r.type === "external",   // Prompt 12 M: outside surgeon - see eligibility()
      activeFrom: r.activeFrom || null,
      activeTo: r.activeTo || null,
      rules: rules,
      mode: rules.availabilityMode || "",
      vacation: new Set(),
      dayBeforeVacation: new Set(),
      avail: Object.create(null),
      governedMonths: rdGovernedMonths(rules.explicitListMonths, backupOpen ? RD_MASK.primary : RD_MASK.any), // month -> role mask (T: a plain entry = primary only while backup is open)
      weekDays: new Set(),        // days inside rules.availableWeeks (Mon..Sun per listed Monday)
      weeksFromN: null,           // first day the weeks whitelist governs (day number)
      windowDays: new Set(),      // days inside rules.availableWindows
      hasWindows: !!(rules.availableWindows && rules.availableWindows.length),
      eastEnabled: !!ef.enabled,
      blocksPrimary: !!ef.eastBlocksPrimary,
      blocksBackup: !!ef.eastBlocksBackup,
      // Prompt 37 (Faraz 11/22): eastFeed.backupFreeOnEastDays (exactly true) - his own East call days count as in town for
      // BACKUP: a backup on such a day carries none of the schedule-shape softs (rdBackupFreeOn; eligibility(),
      // weekendUnitPatterns). Off for everyone unless Setup says so.
      backupFreeOnEast: ef.backupFreeOnEastDays === true,
      eastBusy: rdBusySet(ctx, id, input.eastBusyDays && input.eastBusyDays[id]),
      eastOverrides: rdOverrideMap(ctx, id, input.eastOverrides && input.eastOverrides[id]), // C: { day: true|false }
      eastForecast: (input.eastForecast && input.eastForecast[id]) || null,
      // Prompt 12 V (9/22 evening): surgeonRules.<id>.eastStanding [{ name, days: ["MM-DD"] }] -
      // standing East call in EVERY year (Khan: Christmas 12-24 + 12-25), treated like a
      // published busy day: "MM-DD" -> entry name, plus the validated list for display.
      eastStanding: new Map(),
      eastStandingList: [],
      // Prompt 15 part 2 (9/23): East vacations - the person's Davenport time off (input
      // eastVacationRanges, from the east_feed cache) under the review decisions (input
      // eastVacationReviews). Filled after the time-off loop below.
      eastVacationDays: Object.create(null), // date -> 'away' | 'unreviewed' (a DERIVED vacation day, not a Silvis time_off day)
      eastDayBefore: Object.create(null),    // date -> that state when the derived range starts the next day (trailing-edge gloss)
      eastClear: new Set(),                  // 'home' days: a dated availability for both roles + the east-clear primary bonus
      eastVacationRanges: [],                // [{ start, end, state }] as derived (display / conflicts)
      derived: Object.create(null), // date -> forced Silvis role
      derivedYield: Object.create(null), // Faraz 11/11: date -> the derived role that yielded to his vacation that day (he is still on East call that week)
      eastDays: new Set(),          // every day he holds ANY East call (busy days + derived weeks) - display / East-only tallies
      // 9/22 (Prompt 12 K): the days of his East PRIMARY weeks only (derived Silvis
      // backup, silvisRole "backup") - the East days a countsEastDays cap adds.
      // A busy-day set (Khan's) is never added to anyone's cap.
      eastPrimaryDays: new Set(),
      capPrimary: null,             // HARD cap on PRIMARY days per calendar month (null = none)
      capPreferred: null,           // SOFT limit on the same count (null = none; Prompt 32: the group's 7 for a surgeon on the default)
      countsEastDays: false,        // add eastPrimaryDays of the month to the primary count
      maxConsec: typeof rules.maxConsecutiveDays === "number" ? rules.maxConsecutiveDays : ctx.defaultMaxConsecutive,
      // 9/22 (Prompt 12 A): the any-role SOFT limit (null = no soft check; there is no
      // group default) and the per-surgeon holiday-unit collapse (opt-in; Khan today).
      maxConsecAnyRole: typeof rules.maxConsecutiveAnyRole === "number" ? rules.maxConsecutiveAnyRole : null,
      unitCollapse: rules.holidayUnitCountsAsOneDay === true,
      holidaysOff: new Set(hr.holidaysOff || []),
      maxMajor: null,
      hardNever: new Set(rules.hardNeverWeekdays || []),
      // 9/22: OR days etc. block primary only unless the list says otherwise. An
      // absent OR empty list reads as the default (an empty list never means "no
      // role" - one click too many in Setup must not open Khan's OR days for primary).
      hardNeverRoles: new Set(Array.isArray(rules.hardNeverWeekdaysRoles) && rules.hardNeverWeekdaysRoles.length ? rules.hardNeverWeekdaysRoles : (backupOpen ? ["primary"] : ["primary", "backup"])),
      backupOptOut: rules.backupOptOut === true,
      weekendStyle: rules.weekendStyle || null,
      // Prompt 12 N (9/22 evening): the window-week SOFT target (null = none), what
      // it counts, the alternate-days soft, the weekend-block soft weight (0 = none)
      // and the handoff diagnostics flag (read by the generator, not here).
      windowTarget: null,
      windowCountsBackup: false,
      preferAlternate: rules.preferAlternateDays === true,
      blockPenalty: rules.weekendBlockPenalty !== undefined && rules.weekendBlockPenalty !== null ? resolveWeight(ctx, rules.weekendBlockPenalty) : 0,
      handoffPartnerRequired: rules.handoffPartnerRequired === true,
      // Prompt 12 L (9/22): "weekends" = weekend primary is his main contribution
      // (weights.weekendContribution as a full-block primary bonus / weekend backup
      // penalty); Prompt 23 B1 (9/30): "weekdays" = the mirror, a weekday-primary
      // bonus (Mon-Thu or a standalone Friday); null = no contribution term.
      contribution: rules.primaryContribution === "weekends" || rules.primaryContribution === "weekdays" ? rules.primaryContribution : null,
      // Prompt 23 B4: hardNeverWeekdays is hard only up to this many days after ctx.today (null = everywhere)
      noticeDays: null,
      // Prompt 23 B2: a Friday on its own is a normal primary pattern; never a lone Saturday / Sunday as primary
      standaloneFriday: rules.standaloneFriday === true,
      noLoneWeekend: rules.noLoneWeekendDay === true,
      // Prompt 23 B3: the soft weekends-per-month cap (normalized below; null = none) and its East memo (Saturday -> bool)
      weekendCap: null,
      wkEastMemo: Object.create(null),
      // Faraz 10/18 (Acton): the soft rest between call stretches { minDaysOff, weight } (normalized below; null = none)
      restBetween: null,
      // Prompt 14 P2 (9/23): his offers ('YYYY-MM-DD' -> role mask) and, per period key, the derived status
      // ('submitted' | 'rules_only' | 'not_started') and mode ('exhaustive' | 'preferred') - rdBuildOffers.
      offers: Object.create(null),
      offerStatus: Object.create(null),
      offerMode: Object.create(null),
      offerMonths: Object.create(null) // B10: "<period key>:YYYY-MM" -> true for every month he offered at least one day in, per period (the fallback penalty's scope)
    };
    // B10 (9/23, pre-launch review section 4): per-surgeon keys the engine never read left the seed; an older blob
    // that still carries any of them earns ONE warning per surgeon naming them (like RG-1 / RG-2) and nothing changes.
    // splitPartner and outsideDerivedWeeks.canBePrimary are deliberately not listed: the Setup panel still writes them.
    (function () {
      var dead = [];
      ["weekendsInPool", "holidays2026", "holidayPreference"].forEach(function (k) { if (Object.prototype.hasOwnProperty.call(rules, k)) dead.push(k); });
      if (rules.holidayRules && typeof rules.holidayRules === "object") ["christmasOrNewYearOk", "alternatingDaysOk"].forEach(function (k) { if (Object.prototype.hasOwnProperty.call(rules.holidayRules, k)) dead.push("holidayRules." + k); });
      if (rules.preferences && typeof rules.preferences === "object" && Object.prototype.hasOwnProperty.call(rules.preferences, "noFullWeek")) dead.push("preferences.noFullWeek");
      if (rules.eastFeed && typeof rules.eastFeed === "object") Object.keys(rules.eastFeed).forEach(function (k) { if (/^liveVerified/.test(k)) dead.push("eastFeed." + k); });
      if (dead.length) {
        // the gloss names only what the keys found stand for (review 9/23: one generic sentence for every surgeon read as noise)
        var gloss = [];
        if (dead.indexOf("preferences.noFullWeek") >= 0) gloss.push("a full-week aversion is maxConsecutiveAnyRole");
        if (dead.indexOf("holidays2026") >= 0) gloss.push("the Thanksgiving unit is its locked rows + holidays.units");
        if (dead.some(function (k) { return k.indexOf("eastFeed.liveVerified") === 0; })) gloss.push("derived weeks come from the East feed at run time");
        ctx.warnings.push("surgeonRules." + id + ": ignored key" + (dead.length === 1 ? "" : "s") + " " + dead.join(", ") + " - not read by the engine (B10, 9/23" + (gloss.length ? "; " + gloss.join(", ") : "") + ") - remove from the blob");
      }
    })();
    if (rules.primaryContribution !== undefined && rules.primaryContribution !== null && rules.primaryContribution !== "" && P.contribution === null) {
      ctx.warnings.push("surgeonRules." + id + ".primaryContribution = " + JSON.stringify(rules.primaryContribution) + " is not a value the engine knows (Prompt 12 L / Prompt 23: \"weekends\" or \"weekdays\"): ignored - no contribution term for this surgeon");
    }
    // Prompt 23 B4: the notice horizon of hardNeverWeekdays - a whole number of days >= 0; anything else
    // warns once and is ignored (the rule stays hard everywhere - never a silent relaxation).
    var nd = rules.hardNeverWeekdaysNoticeDays;
    if (nd !== undefined && nd !== null) {
      if (typeof nd === "number" && isFinite(nd) && nd >= 0 && Math.floor(nd) === nd) P.noticeDays = nd;
      else ctx.warnings.push("surgeonRules." + id + ".hardNeverWeekdaysNoticeDays = " + JSON.stringify(nd) + " is not a whole number of days >= 0 (Prompt 23): ignored - hardNeverWeekdays stays hard on every date");
    }
    // Prompt 23 B2: the two shape keys are booleans; any other value is ignored with one warning.
    ["standaloneFriday", "noLoneWeekendDay"].forEach(function (k) {
      var v = rules[k];
      if (v !== undefined && v !== null && v !== true && v !== false) ctx.warnings.push("surgeonRules." + id + "." + k + " = " + JSON.stringify(v) + " is not true / false (Prompt 23): ignored");
    });
    // Prompt 37: eastFeed.backupFreeOnEastDays is a boolean too (exactly true = on): any other value is ignored with one
    // warning. And monthlyTarget is null, a number (the PRIMARY target) or { primary, backup } whose members are numbers
    // or null - a value, or a member, that is none of these is ignored by every reader (generator.js genTargetOverride,
    // backupTargetFor below), with one warning, so a number typed as text never reads silently as "no target".
    var bfv = ef.backupFreeOnEastDays;
    if (bfv !== undefined && bfv !== null && bfv !== true && bfv !== false) ctx.warnings.push("surgeonRules." + id + ".eastFeed.backupFreeOnEastDays = " + JSON.stringify(bfv) + " is not true / false (Prompt 37): ignored");
    var mtv = rules.monthlyTarget;
    if (mtv !== undefined && mtv !== null) {
      var mtNum = function (v) { return v === undefined || v === null || (typeof v === "number" && isFinite(v)); };
      var mtOk = typeof mtv === "number" ? isFinite(mtv) : (typeof mtv === "object" && !Array.isArray(mtv) && mtNum(mtv.primary) && mtNum(mtv.backup));
      if (!mtOk) ctx.warnings.push("surgeonRules." + id + ".monthlyTarget = " + JSON.stringify(mtv) + " is not a number or { primary, backup } with numbers (Prompt 37): what is not a number is ignored");
    }
    // Prompt 23 B3: weekendCap { perMonth, countsEast, roles, days, weight } -> P.weekendCap (null when absent or malformed).
    var wcIn = rules.weekendCap;
    if (wcIn !== undefined && wcIn !== null) {
      var wcBad = [];
      if (typeof wcIn !== "object" || Array.isArray(wcIn)) wcBad.push("not an object");
      else {
        if (!(typeof wcIn.perMonth === "number" && isFinite(wcIn.perMonth) && wcIn.perMonth >= 0 && Math.floor(wcIn.perMonth) === wcIn.perMonth)) wcBad.push("perMonth must be a whole number >= 0");
        var wcRoles = wcIn.roles === undefined ? ["primary"] : wcIn.roles;
        if (!Array.isArray(wcRoles) || !wcRoles.length || wcRoles.some(function (r) { return r !== "primary" && r !== "backup"; })) wcBad.push("roles must be a non-empty list of primary / backup");
        var wcDays = wcIn.days === undefined ? ["Sat", "Sun"] : wcIn.days;
        if (!Array.isArray(wcDays) || !wcDays.length || wcDays.some(function (d) { return d !== "Fri" && d !== "Sat" && d !== "Sun"; })) wcBad.push("days must be a non-empty list of Fri / Sat / Sun");
        if (wcIn.countsEast !== undefined && wcIn.countsEast !== true && wcIn.countsEast !== false) wcBad.push("countsEast must be true / false");
        var wcW = wcIn.weight === undefined ? "strong" : wcIn.weight;
        if (!(typeof wcW === "number" && isFinite(wcW)) && !(typeof wcW === "string" && (Object.prototype.hasOwnProperty.call(ctx.weights, wcW) || !isNaN(parseFloat(wcW))))) wcBad.push("weight must be a weight name or a number");
      }
      if (wcBad.length) ctx.warnings.push("surgeonRules." + id + ".weekendCap ignored (Prompt 23): " + wcBad.join("; ") + " - use { perMonth: 2, countsEast: true, roles: [\"primary\"], weight: \"strong\" }");
      else P.weekendCap = { perMonth: wcIn.perMonth, countsEast: wcIn.countsEast === true, roles: wcRoles.slice(), days: wcDays.slice(), weight: resolveWeight(ctx, wcW) };
    }
    // Faraz 10/18 (Acton): restBetweenStretches { minDaysOff, weight } -> P.restBetween (null when absent or malformed).
    var rbIn = rules.restBetweenStretches;
    if (rbIn !== undefined && rbIn !== null) {
      var rbBad = [], rbW = "medium";
      if (typeof rbIn !== "object" || Array.isArray(rbIn)) rbBad.push("not an object");
      else {
        if (!(typeof rbIn.minDaysOff === "number" && isFinite(rbIn.minDaysOff) && Math.floor(rbIn.minDaysOff) === rbIn.minDaysOff && rbIn.minDaysOff >= 1 && rbIn.minDaysOff <= 14)) rbBad.push("minDaysOff must be a whole number from 1 to 14");
        if (rbIn.weight !== undefined) rbW = rbIn.weight;
        // a weight name must name a NUMBER of the table (its prose "note" key is no weight); 0 = off, below 0 is refused
        var rbNum = typeof rbW === "number" ? rbW : typeof rbW === "string" ? (Object.prototype.hasOwnProperty.call(ctx.weights, rbW) ? ctx.weights[rbW] : parseFloat(rbW)) : NaN;
        if (!(typeof rbNum === "number" && isFinite(rbNum) && rbNum >= 0)) rbBad.push("weight must be a weight name or a number >= 0");
      }
      if (rbBad.length) ctx.warnings.push("surgeonRules." + id + ".restBetweenStretches ignored (10/18): " + rbBad.join("; ") + " - use { minDaysOff: 2, weight: \"medium\" }");
      else P.restBetween = { minDaysOff: rbIn.minDaysOff, weight: rbNum };
    }
    // Prompt 12 V (9/22 evening): standing East days. The same gate as busy days (the
    // surgeon's East feature must be on AND block at least one role - blocksPrimary /
    // blocksBackup - or the entries could never act); a bad entry is a warning and is
    // ignored - never a silent block, never a silent pass.
    if (rules.eastStanding !== undefined && rules.eastStanding !== null) {
      if (!Array.isArray(rules.eastStanding)) ctx.warnings.push("surgeonRules." + id + ".eastStanding is not a list (Prompt 12 V): ignored - use [{ name, days: [\"MM-DD\"] }]");
      else if (!P.eastEnabled || (!P.blocksPrimary && !P.blocksBackup)) { if (rules.eastStanding.length) ctx.warnings.push("surgeonRules." + id + ".eastStanding ignored - enable surgeonRules." + id + ".eastFeed with eastBlocksPrimary or eastBlocksBackup (a standing day is a published East busy day, and busy days act only for the roles a surgeon's East feature blocks)"); }
      else rules.eastStanding.forEach(function (e, idx) {
        var name = e && typeof e.name === "string" && e.name.trim() ? e.name.trim() : null;
        var days = e && Array.isArray(e.days) ? e.days : null;
        if (!name || !days || !days.length) { ctx.warnings.push("surgeonRules." + id + ".eastStanding[" + idx + "]: ignored - needs { name, days: [\"MM-DD\"] } (got " + JSON.stringify(e) + ")"); return; }
        var good = [];
        days.forEach(function (md) {
          if (rdValidMonthDay(md)) { good.push(md); P.eastStanding.set(md, name); }
          else ctx.warnings.push("surgeonRules." + id + ".eastStanding[" + idx + "] (" + name + "): ignored day " + JSON.stringify(md) + " - use \"MM-DD\" with a real month and day");
        });
        if (good.length) P.eastStandingList.push({ name: name, days: good.slice().sort() });
      });
    }
    // (N review) weekendBlockPenalty: a weight name ("strong", "medium", ...) or a number is
    // applied as given; anything else falls back to weights.medium inside resolveWeight - say
    // so once, so a typo in the blob is never a silent downgrade from strong (10) to medium (3).
    var wbp = rules.weekendBlockPenalty;
    if (wbp !== undefined && wbp !== null && !(typeof wbp === "number" && !isNaN(wbp)) && !(typeof wbp === "string" && (Object.prototype.hasOwnProperty.call(ctx.weights, wbp) || !isNaN(parseFloat(wbp))))) {
      ctx.warnings.push("surgeonRules." + id + ".weekendBlockPenalty = " + JSON.stringify(wbp) + " is not a weight name or a number (Prompt 12 N): read as weights.medium = " + P.blockPenalty + " - use \"strong\", \"medium\" or a number in Setup -> Rules");
    }
    var dpw = rules.daysPerWindowWeek;
    if (dpw && typeof dpw === "object") {
      if (typeof dpw.target === "number") P.windowTarget = dpw.target;
      P.windowCountsBackup = dpw.countsBackup === true;
      var legacyKeys = ["min", "max", "minIsSoft"].filter(function (k) { return Object.prototype.hasOwnProperty.call(dpw, k); });
      if (legacyKeys.length) ctx.warnings.push("surgeonRules." + id + ".daysPerWindowWeek." + legacyKeys.join("/") + " are legacy keys (Prompt 12 N, 9/22 evening): ignored - the window-week count is a SOFT target now (daysPerWindowWeek.target, primary days" + (P.windowTarget === null ? "; no target is set" : "") + ") and there is no hard window-week min/max; rewrite it in Setup -> Rules");
    }
    if (hr.neverThanksgiving) P.holidaysOff.add("Thanksgiving");
    if (typeof hr.maxMajorHolidays === "number") P.maxMajor = hr.maxMajorHolidays;
    else if (rules.preferences && typeof rules.preferences.maxMajorHolidays === "number") P.maxMajor = rules.preferences.maxMajorHolidays;

    // monthlyCap semantics (9/22, Prompt 12 K - caps count PRIMARY days only;
    // Prompt 32, Faraz 10/11 - null is the group default, "none" the explicit no-limit):
    //   absent or null -> the group default: capPrimary = ctx.defaultCap (hard),
    //                     capPreferred = ctx.defaultPreferred (soft)
    //   "none"         -> no limit at all (both null)
    //   a number N     -> a hard N, no soft limit
    //   an object      -> { primary, preferred, countsEastDays }: an own hard cap
    //                     (primary; the pre-K key 'total' is its alias, one warning
    //                     per surgeon) or else the group's hard default; an own soft
    //                     limit (preferred), else the group's soft limit ONLY when the
    //                     object has no hard cap of its own (Fierce's 14 and
    //                     Burchett's 7 have no soft limit). The pre-K countsEastDays
    //                     string "distinct-days" reads as true.
    //   anything else  -> one warning and the group default (a string, a boolean or
    //                     an array was silently uncapped before Prompt 32)
    var mc = Object.prototype.hasOwnProperty.call(rules, "monthlyCap") ? rules.monthlyCap : undefined;
    if (mc === undefined || mc === null) { P.capPrimary = ctx.defaultCap; P.capPreferred = ctx.defaultPreferred; }
    else if (mc === "none") { P.capPrimary = null; P.capPreferred = null; }
    else if (typeof mc === "number") { P.capPrimary = mc; P.capPreferred = null; }
    else if (typeof mc === "object" && !Array.isArray(mc)) {
      var ownCap = null;
      if (typeof mc.primary === "number") ownCap = mc.primary;
      else if (typeof mc.total === "number") {
        ownCap = mc.total;
        ctx.warnings.push("surgeonRules." + id + ".monthlyCap.total is a legacy key (Prompt 12 K, 9/22): read as monthlyCap.primary = " + mc.total + " (a cap on PRIMARY days per month) - rename it in Setup");
      }
      P.capPrimary = ownCap !== null ? ownCap : ctx.defaultCap;
      P.capPreferred = typeof mc.preferred === "number" ? mc.preferred : (ownCap === null ? ctx.defaultPreferred : null);
      P.countsEastDays = mc.countsEastDays === true || mc.countsEastDays === "distinct-days";
      if (mc.countsEastDays && !P.countsEastDays) ctx.warnings.push("surgeonRules." + id + ".monthlyCap.countsEastDays = " + JSON.stringify(mc.countsEastDays) + " is not true - ignored (use true)");
    } else {
      P.capPrimary = ctx.defaultCap; P.capPreferred = ctx.defaultPreferred;
      ctx.warnings.push("surgeonRules." + id + ".monthlyCap = " + JSON.stringify(mc) + " is not a number, an object or \"none\" (Prompt 32): read as the group default (" + (ctx.defaultCap !== null ? "hard " + ctx.defaultCap : "no hard cap") + ", " + (ctx.defaultPreferred !== null ? "soft " + ctx.defaultPreferred : "no soft limit") + " primary days a month) - fix it in Setup -> Rules");
    }

    // Whitelist of weeks (Philip): governs from the first day of the month of the
    // earliest listed Monday (or rules.availableWeeksFrom) onward; earlier months
    // fall back to explicit-list governance (explicitListMonths) or open rules.
    if (rules.availableWeeks && rules.availableWeeks.length) {
      var mondays = rules.availableWeeks.slice().sort();
      mondays.forEach(function (mon) { for (var k = 0; k < 7; k++) P.weekDays.add(rdAddDays(mon, k)); });
      var from = rules.availableWeeksFrom || (mondays[0].slice(0, 7) + "-01");
      P.weeksFromN = rdInfo(from).n;
      // audit RG-7 (9/23): the list is a whitelist - past its last listed week the surgeon is primary-ineligible
      // everywhere ("outside-available-weeks") until he supplies more weeks. Say so when the range runs past it
      // (generic: every surgeon with a weeks list; the warning rides into diagnostics.warnings and the Generate panel).
      var lastListedSunday = rdAddDays(mondays[mondays.length - 1], 6);
      if (ctx.rangeEnd && ctx.rangeEnd > lastListedSunday) {
        ctx.warnings.push("surgeonRules." + id + ".availableWeeks ends with the week of " + mondays[mondays.length - 1] + " - no primary for " + (r.name || id) + " after " + lastListedSunday + " in this range (outside-available-weeks) until more weeks are entered in Setup -> Rules -> availableWeeks; backup stays open");
      }
    }
    if (P.hasWindows) {
      rules.availableWindows.forEach(function (w) { rdEachDayInRange(w.start, w.end, function (d) { P.windowDays.add(d); }); });
    }
    // C (fix round 9/22, finding 7): an override for a surgeon whose East feature blocks
    // no role could never change an answer - warn and drop it, never silently inert.
    var ovKeys = Object.keys(P.eastOverrides);
    if (ovKeys.length && !P.blocksPrimary && !P.blocksBackup) {
      ctx.warnings.push("eastOverrides[" + id + "]: " + ovKeys.length + " entr" + (ovKeys.length === 1 ? "y" : "ies") + " ignored - this surgeon's East feature blocks no role (surgeonRules." + id + ".eastFeed.eastBlocksPrimary / eastBlocksBackup)");
      P.eastOverrides = Object.create(null);
    }
    // C: overrides beat the published busy set - true adds the day, false removes it.
    // (The forecast side of a false override is handled in rdStatic.)
    Object.keys(P.eastOverrides).forEach(function (d) { if (P.eastOverrides[d] === true) P.eastBusy.add(d); else P.eastBusy.delete(d); });
    P.eastBusy.forEach(function (d) { P.eastDays.add(d); });
    ctx.per[id] = P;
  });

  // Time off (vacations only): the day itself and the trailing-edge day before it.
  (input.timeOffRows || []).forEach(function (row) {
    var P = ctx.per[row.person_id];
    if (!P || !row.start_date) return;
    var end = row.end_date || row.start_date;
    rdEachDayInRange(row.start_date, end, function (d) { P.vacation.add(d); });
  });

  // East vacations (Prompt 15 part 2, 9/23): the person's Davenport vacation ranges under
  // the review decisions. unreviewed / away -> the days join P.vacation like a time_off row
  // (the trailing edge below follows); home -> eastClear days. A Silvis time_off day inside
  // a range stands as the Silvis vacation. See the header for the contract.
  ctx.eastVacations = Object.create(null);
  var evRanges = input.eastVacationRanges;
  var evReviews = input.eastVacationReviews;
  if (evReviews !== undefined && evReviews !== null && !Array.isArray(evReviews)) {
    ctx.warnings.push("eastVacationReviews is not a list: ignored - every East vacation range reads as unreviewed (pass the east_vacation_reviews rows)");
    evReviews = [];
  }
  evReviews = evReviews || [];
  if (evRanges !== undefined && evRanges !== null && (typeof evRanges !== "object" || Array.isArray(evRanges))) {
    ctx.warnings.push("eastVacationRanges is not a { surgeonId: [{ start, end }] } map: ignored");
    evRanges = null;
  }
  Object.keys(evRanges || {}).forEach(function (id) {
    var list = evRanges[id];
    var P = ctx.per[id];
    if (!P) { ctx.warnings.push("eastVacationRanges[" + id + "]: ignored - unknown surgeon id (key the map by the roster id resolved from the East code, never by a Davenport id)"); return; }
    if (!Array.isArray(list)) { ctx.warnings.push("eastVacationRanges[" + id + "]: ignored - not a list of { start, end } (got " + JSON.stringify(list) + ")"); return; }
    if (!list.length) return;
    if (P.external) { ctx.warnings.push("eastVacationRanges[" + id + "]: " + list.length + " range(s) ignored - " + id + " is an outside surgeon (never generated; the East fields do not apply to him)"); return; }
    if (!P.eastEnabled) { ctx.warnings.push("eastVacationRanges[" + id + "]: " + list.length + " range(s) ignored - this surgeon has no East feature (surgeonRules." + id + ".eastFeed.enabled is not true); East vacations apply to a surgeon with an East code only"); return; }
    var mine = evReviews.filter(function (r) { return r && r.person_id === id; });
    var busyOnHome = [], forecastOnHome = [];
    list.forEach(function (rg, idx) {
      if (!rg || !rdIsDateStr(rg.start) || !rdIsDateStr(rg.end) || rg.end < rg.start) { ctx.warnings.push("eastVacationRanges[" + id + "][" + idx + "]: ignored - needs { start, end } as 'YYYY-MM-DD' with end >= start (got " + JSON.stringify(rg) + ")"); return; }
      var state = rdEastReviewState(rg, mine);
      P.eastVacationRanges.push({ start: rg.start, end: rg.end, state: state });
      rdEachDayInRange(rg.start, rg.end, function (d) {
        if (P.vacation.has(d) && !P.eastVacationDays[d]) return; // his Silvis time_off day: the Silvis vacation stands, no East gloss
        if (state === "home") {
          if (P.eastVacationDays[d]) return;                    // an away/unreviewed range already claimed the day (overlap): conservative
          if (P.eastBusy.has(d) || rdStandingName(P, d)) { busyOnHome.push(d); return; } // the feed wins
          if (P.eastForecast && typeof P.eastForecast[d] === "number" && P.eastForecast[d] >= ctx.forecastThreshold) forecastOnHome.push(d + " (" + P.eastForecast[d].toFixed(2) + ")");
          P.eastClear.add(d);
        } else {
          if (P.eastClear.has(d)) P.eastClear.delete(d);       // overlap with a home range: the vacation wins
          P.vacation.add(d);
          P.eastVacationDays[d] = state;
        }
      });
    });
    if (busyOnHome.length) ctx.warnings.push("eastVacations[" + id + "]: the East feed says busy on " + busyOnHome.join(", ") + " inside a 'home' East vacation range - the feed wins (no east-clear on " + (busyOnHome.length === 1 ? "that day" : "those days") + "); check the Davenport schedule or the override");
    if (forecastOnHome.length) ctx.warnings.push("eastVacations[" + id + "]: the East forecast is at or over the threshold on " + forecastOnHome.join(", ") + " inside a 'home' East vacation range - the forecast is not consulted there (a Davenport vacation is Davenport's own statement he is off); refresh the forecast if it predates the vacation");
    var vacDays = Object.keys(P.eastVacationDays).sort(), clearDays = [];
    P.eastClear.forEach(function (d) { clearDays.push(d); });
    ctx.eastVacations[id] = { ranges: P.eastVacationRanges.slice(), vacationDays: vacDays, clearDays: clearDays.sort(), feedBusyOnHome: busyOnHome.slice().sort() };
  });

  ctx.allIds.forEach(function (id) {
    var P = ctx.per[id];
    P.vacation.forEach(function (d) {
      var before = rdAddDays(d, -1);
      if (!P.vacation.has(before)) {
        P.dayBeforeVacation.add(before);
        if (P.eastVacationDays[d]) P.eastDayBefore[before] = P.eastVacationDays[d]; // the edge of a DERIVED range (gloss only; the code is the same)
      }
    });
  });

  // Dated availability rows.
  (input.availabilityRows || []).forEach(function (row) {
    var P = ctx.per[row.person_id];
    if (!P || !row.start_date) return;
    var mask = RD_MASK[row.role || "any"] || 3;
    var kind = row.kind;
    var end = row.end_date || row.start_date;
    rdEachDayInRange(row.start_date, end, function (d) {
      var rec = rdAvailRec(P.avail, d);
      if (kind === "available") rec.avail |= mask;
      else if (kind === "unavailable") rec.unavail |= mask;
      else if (kind === "backup_only") { rec.backupOnly = true; rec.avail |= RD_MASK.backup; }
      else if (kind === "no_backup") rec.noBackup = true;
      else if (kind === "avoid") rec.avoid = Math.max(rec.avoid, resolveWeight(ctx, row.weight || "medium"));
      else if (kind === "prefer") rec.prefer = Math.min(rec.prefer, typeof row.weight === "number" ? row.weight : weights.preferred);
    });
  });

  // Derived (East) weeks -> forced Silvis role per day, from deriveFrom onward.
  (input.eastDerived || []).forEach(function (w, idx) {
    if (!w || !w.surgeonId || !w.weekMonday || !w.silvisRole) {
      ctx.warnings.push("eastDerived[" + idx + "]: dropped - needs surgeonId + weekMonday + silvisRole (got " + JSON.stringify(w) + "); attach the roster id resolved by code before calling buildContext");
      return;
    }
    var P = ctx.per[w.surgeonId];
    if (!P) { ctx.warnings.push("eastDerived[" + idx + "]: dropped - unknown surgeonId " + w.surgeonId); return; }
    // Prompt 12 M (review 9/22): an outside surgeon is never generated - a derived week entered for him
    // (Setup -> Rules eastFeed.deriveFrom / statedWeeks) would otherwise become a whole generated week.
    if (P.external) { ctx.warnings.push("eastDerived[" + idx + "]: ignored - " + w.surgeonId + " is an outside surgeon (written in by hand only, never generated; the East fields do not apply to him)"); return; }
    var ef = P.rules.eastFeed || {};
    var fromN = ef.deriveFrom ? rdInfo(ef.deriveFrom).n : -Infinity;
    for (var k = 0; k < 7; k++) {
      var d = rdAddDays(w.weekMonday, k);
      P.eastDays.add(d); // he is on East call (primary or backup) all week either way
      // K: an East PRIMARY week is the derived Silvis BACKUP week - those days count
      // toward a countsEastDays cap; an East BACKUP week is Silvis primary and
      // counts through the Silvis primary days he holds instead.
      if (w.silvisRole === "backup") P.eastPrimaryDays.add(d);
      if (rdInfo(d).n < fromN) continue;
      // Faraz 12/7 (SIL gap 2): "Starting Jan 1 2027, Dr Fierce is no longer taking call" - a derived week never reaches
      // past his call dates: a day outside his roster activeFrom / activeTo is no derived day (no lock, no held pill, no
      // unit added from it), read exactly as eligibility reads 'inactive'. He is still on East call there if East says so.
      if ((P.activeFrom && d < P.activeFrom) || (P.activeTo && d > P.activeTo)) continue;
      P.derived[d] = w.silvisRole;
      var slot = ctx.derivedByDay[d] || (ctx.derivedByDay[d] = {});
      slot[w.silvisRole] = w.surgeonId;
    }
  });
  // Faraz 11/11: holiday units and his own vacations, over the derived days just set.
  rdDerivedUnitsAndVacations(ctx);

  // Offers + periods (Prompt 14 P2).
  rdBuildOffers(ctx, input);

  return ctx;
}

// rdDerivedUnitsAndVacations(ctx) - Faraz 11/11, the two calls he made on Prompt 34's preview. Read HERE, once, so every
// consumer of P.derived / ctx.derivedByDay (eligibility, the generator's lock seeding, the conflict reports, the UI) sees
// one picture:
//  (1) "Give Fierce Memorial Day." A holiday unit with a day in a derived week belongs to the derived surgeon in that role
//      on ALL its days - the holiday plan's reading since Prompt 25 (helpers.planHolidays: "a unit on any day of a derived
//      week takes the surgeon in that role"). The unit's days outside the week (a Sat - Mon unit against a Mon - Sun week)
//      become derived days: ctx.derivedUnitDays. Before, the lock put him on the unit's days inside the week, the unit's
//      one-holder rule kept everyone else off the rest, and his own run limit refused him there - a slot nobody could
//      hold. Never before his eastFeed.deriveFrom; never over a day his other derived week gives him the OTHER role (a
//      warning), never over another surgeon's derived slot. And only while the unit IS his (the 11/11 review): an added
//      day keeps the unit days of his week behind it (ctx.derivedUnitBase), and when every one of them is held by
//      someone else in that role the added day counts as overridden - derivedUnitLost, read LIVE from the schedule by
//      rdDerivedOverridden and by the generator's lock seeding (a unit Acton holds on Sat + Sun is Acton's on Monday).
//  (2) "Don't put him on if he has a vacation listed." A derived lock YIELDS on a day of his own vacation (time-off, a
//      derived East vacation included). Faraz 11/12, after he moved that vacation to start the Monday after the week
//      ("he can be primary at Silvis that week now"): the day BEFORE a vacation does NOT yield - the derived lock stands
//      there (eligibility still names 'day-before-vacation' for him; the generator seeds the lock and lists the day in
//      lockViolations, with one warning). The 11/11 reading - the day before yields too, for a trailing-edge role
//      (ctx.trailingEdgeRoles - primary) - is data: yieldDayBefore, off unless exactly true. A holiday unit is one
//      piece: refused on ANY of its days, the
//      lock yields on all of them (reason 'holiday-unit' on the days the vacation itself does not touch) - read per
//      role BEFORE the two-roles check below, so a unit two derived weeks meet on in different roles yields in both
//      when a vacation touches it (the 11/11 review). The day leaves
//      P.derived and ctx.derivedByDay, so it is filled like any other day; P.derivedYield keeps the role that yielded -
//      he is still on East call that week (eligibility keeps an East PRIMARY week out of Silvis primary there).
// ctx.derivedVacationYields: [{ day, role, surgeonId, reason: 'time-off' | 'holiday-unit' | 'day-before-vacation' (only with yieldDayBefore), unit }]
// by surgeon (roster order), then day. Needs P.vacation / P.dayBeforeVacation and ctx.holidayByDay (all set above).
// The readings are DATA (groupRules.eastFeed.derivedWeeks { keepHolidayUnit, yieldToVacation, yieldDayBefore }; no Setup
// field, the group rules' Edit-as-JSON). keepHolidayUnit and yieldToVacation are on unless the key is exactly false:
// keepHolidayUnit false leaves a unit's days outside the week alone (the reading before 11/11: the unit's one-holder rule
// and his run limit decide), yieldToVacation false keeps the lock over his vacation (the lock stands; the generator
// lists the days as lockViolations). yieldDayBefore is OFF unless exactly true (Faraz 11/12): on, the day before a
// vacation yields too for a trailing-edge role - the 11/11 reading; it adds to yieldToVacation and does nothing without it.
function rdDerivedUnitsAndVacations(ctx) {
  var dwRules = (ctx.groupRules && ctx.groupRules.eastFeed && ctx.groupRules.eastFeed.derivedWeeks) || {};
  var keepUnit = dwRules.keepHolidayUnit !== false, yieldVac = dwRules.yieldToVacation !== false, yieldEdge = dwRules.yieldDayBefore === true;
  var trailing = ctx.trailingEdgeRoles;   // always a list: buildContext reads a non-list as ["primary"], with a warning
  function refusal(P, d, role) {
    if (!yieldVac) return null;
    if (P.vacation.has(d)) return "time-off";
    if (yieldEdge && P.dayBeforeVacation.has(d) && trailing.indexOf(role) >= 0) return "day-before-vacation";
    return null;
  }
  function yieldDay(P, id, d, role, reason, unit) {
    delete P.derived[d];
    P.derivedYield[d] = role;
    var slot = ctx.derivedByDay[d];
    if (slot && slot[role] === id) { delete slot[role]; if (!slot.primary && !slot.backup) delete ctx.derivedByDay[d]; }
    ctx.derivedVacationYields.push({ day: d, role: role, surgeonId: id, reason: reason, unit: unit ? unit.name : null });
  }
  ctx.allIds.forEach(function (id) {
    var P = ctx.per[id];
    if (!P) return;
    var base = Object.keys(P.derived).sort();
    if (!base.length) return;
    var ef = (P.rules && P.rules.eastFeed) || {};
    var fromN = ef.deriveFrom ? rdInfo(ef.deriveFrom).n : -Infinity;
    var yields = [], seen = Object.create(null);
    // the holiday units his derived days touch - each once per role
    base.forEach(function (d) {
      var role = P.derived[d], u = ctx.holidayByDay[d];
      if (!role || !u) return;
      var key = u.name + "|" + u.days[0] + "|" + role;
      if (seen[key]) return;
      seen[key] = true;
      // gap 2 (12/7): never a unit day outside his call dates either (read as eligibility reads 'inactive')
      var own = u.days.filter(function (x) { return ctx.holidayByDay[x] === u && rdIsDateStr(x) && rdInfo(x).n >= fromN && !(P.activeFrom && x < P.activeFrom) && !(P.activeTo && x > P.activeTo); });
      // (2) first, per role: a vacation that refuses him this role on ANY day of the unit yields his days of the unit in
      // this role (the other role of a unit two weeks meet on is judged on its own turn through this loop)
      if (own.some(function (x) { return refusal(P, x, role); })) {
        own.forEach(function (x) { if (P.derived[x] === role) yields.push({ day: x, role: role, reason: refusal(P, x, role) || "holiday-unit", unit: u }); });
        return;
      }
      // his other derived week gives him the OTHER role on a day of this unit: nobody can hold both - leave the days as they are
      var clash = own.filter(function (x) { return P.derived[x] && P.derived[x] !== role; });
      if (clash.length) {
        if (role === "primary") ctx.warnings.push("derived weeks: " + id + " holds both roles on " + u.name + " " + u.year + " (" + clash.join(", ") + " in the other role) - each week keeps its own days; check the unit by hand");
        return;
      }
      if (!keepUnit) return;
      // (1) the unit days of his week(s) in this role - what an added day stands on (derivedUnitLost)
      var mine = own.filter(function (x) { return P.derived[x] === role; });
      own.forEach(function (x) {
        if (P.derived[x] === role) return;
        var slot = ctx.derivedByDay[x] || (ctx.derivedByDay[x] = {});
        if (slot[role] && slot[role] !== id) { ctx.warnings.push("derived weeks: " + u.name + " " + u.year + " " + role + " on " + x + " is " + slot[role] + "'s by his own derived week - not added to " + id + "'s"); return; }
        P.derived[x] = role;
        slot[role] = id;
        ctx.derivedUnitDays.push({ day: x, role: role, surgeonId: id, unit: u.name });
        ctx.derivedUnitBase[x + "|" + role + "|" + id] = { base: mine.slice(), weekMonday: rdInfo(d).monday };
      });
    });
    // every other derived day his vacation refuses
    Object.keys(P.derived).forEach(function (d) {
      var role = P.derived[d];
      if (yields.some(function (y) { return y.day === d && y.role === role; })) return;
      var why = refusal(P, d, role);
      if (why) yields.push({ day: d, role: role, reason: why, unit: null });
    });
    yields.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
    yields.forEach(function (y) { yieldDay(P, id, y.day, y.role, y.reason, y.unit); });
  });
  ctx.derivedUnitDays.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.surgeonId < b.surgeonId ? -1 : a.surgeonId > b.surgeonId ? 1 : 0; });
}

/* ------------------------------------------------------ offers + periods */

// Prompt 14 P2 (9/23). call_periods rows -> ctx.periods (sorted by start; a day
// shared by two periods stays with the earlier one, with a warning) and
// ctx.periodOfDay; call_offers rows -> P.offers (day -> role mask) AND P.avail
// (an offer is a dated available row for its role - item W, one code path);
// then, per surgeon per period, the derived status and mode exactly as SQL
// offer_status() / offer_modes read them. Everything malformed is dropped with
// one ctx warning naming the row - a dropped offer never widens anyone's days
// (fail closed), a dropped period leaves its days ungoverned (today's rules).
var RD_OFFER_MASK = { primary: 1, backup: 2, either: 3 };
var RD_OFFER_MODES = { exhaustive: true, preferred: true };
function rdDayOf(v) {
  if (v instanceof Date && !isNaN(v)) return rdFmt(v);
  var s = typeof v === "string" ? v.slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
function rdJsonish(v) {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch (e) { return undefined; }
}
function rdBuildOffers(ctx, input) {
  var warn = function (m) { ctx.warnings.push(m); };
  var periodsIn = input.periods, offersIn = input.offers;
  if (periodsIn !== undefined && periodsIn !== null && !Array.isArray(periodsIn)) { warn("periods: not a list - ignored (pass the call_periods rows)"); periodsIn = []; }
  if (offersIn !== undefined && offersIn !== null && !Array.isArray(offersIn)) { warn("offers: not a list - ignored (pass the call_offers rows)"); offersIn = []; }
  periodsIn = periodsIn || []; offersIn = offersIn || [];

  var list = [];
  periodsIn.forEach(function (p, idx) {
    var label = p && (p.label || p.id) ? String(p.label || p.id) : "#" + idx;
    var start = p ? rdDayOf(p.start_day !== undefined ? p.start_day : p.start) : null;
    var end = p ? rdDayOf(p.end_day !== undefined ? p.end_day : p.end) : null;
    if (!start || !end) { warn("periods[" + idx + "] (" + label + "): dropped - needs start_day + end_day as 'YYYY-MM-DD' (got " + JSON.stringify(p && p.start_day) + " .. " + JSON.stringify(p && p.end_day) + ")"); return; }
    if (end < start) { warn("periods[" + idx + "] (" + label + "): dropped - end_day " + end + " is before start_day " + start); return; }
    var ro = rdJsonish(p.rules_only_ids);
    if (ro !== undefined && ro !== null && !Array.isArray(ro)) { warn("periods[" + idx + "] (" + label + "): rules_only_ids is not a list - read as [] (nobody is rules-only by listing)"); ro = []; }
    var rulesOnly = new Set((ro || []).filter(function (x) { return typeof x === "string"; }));
    var modesIn = rdJsonish(p.offer_modes);
    if (modesIn !== undefined && modesIn !== null && (typeof modesIn !== "object" || Array.isArray(modesIn))) { warn("periods[" + idx + "] (" + label + "): offer_modes is not an object - read as {} (everyone preferred)"); modesIn = {}; }
    var modes = Object.create(null);
    Object.keys(modesIn || {}).forEach(function (id) {
      var m = modesIn[id];
      if (RD_OFFER_MODES[m]) modes[id] = m;
      else warn("periods[" + idx + "] (" + label + "): offer_modes." + id + " = " + JSON.stringify(m) + " is not 'exhaustive' or 'preferred' - read as preferred");
    });
    list.push({
      key: p.id !== undefined && p.id !== null ? String(p.id) : label + "|" + start, id: p.id !== undefined && p.id !== null ? p.id : null,
      label: label, start: start, end: end, startN: rdInfo(start).n, endN: rdInfo(end).n,
      closeAt: rdDayOf(p.offers_close_at), publishBy: rdDayOf(p.publish_by), status: typeof p.status === "string" ? p.status : null,
      rulesOnly: rulesOnly, modes: modes, idx: idx
    });
  });
  list.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : a.idx - b.idx; });
  list.forEach(function (per, k) {
    var shared = [];
    rdEachDayInRange(per.start, per.end, function (d) {
      if (ctx.periodOfDay[d] !== undefined) shared.push(d); else ctx.periodOfDay[d] = k;
    });
    if (shared.length) {
      var other = list[ctx.periodOfDay[shared[0]]];
      warn("periods[" + per.idx + "] (" + per.label + ") overlaps periods[" + other.idx + "] (" + other.label + ") on " + shared[0] + ".." + shared[shared.length - 1] + " - the earlier period keeps those days; fix the dates in Setup -> Periods");
    }
  });
  ctx.periods = list;

  offersIn.forEach(function (o, idx) {
    var pid = o && o.person_id;
    var P = pid ? ctx.per[pid] : null;
    if (!P) { warn("offers[" + idx + "]: dropped - unknown person " + JSON.stringify(pid === undefined ? null : pid) + " (roster ids only)"); return; }
    if (P.external) { warn("offers[" + idx + "]: dropped - " + pid + " is an outside surgeon (written in by hand only, never generated)"); return; }
    var day = rdDayOf(o.day);
    if (!day) { warn("offers[" + idx + "]: dropped - day " + JSON.stringify(o.day === undefined ? null : o.day) + " is not 'YYYY-MM-DD'"); return; }
    var mask = RD_OFFER_MASK[o.role_pref];
    if (!mask) { warn("offers[" + idx + "]: dropped - role_pref " + JSON.stringify(o.role_pref === undefined ? null : o.role_pref) + " is not primary / backup / either (fail closed: this row offers nothing)"); return; }
    if (P.offers[day] !== undefined) warn("offers[" + idx + "]: duplicate row for " + pid + " " + day + " - roles merged (the table's unique (person_id, day) prevents this live; a hand-built or duplicated input is the only way here)");
    P.offers[day] = (P.offers[day] || 0) | mask;
    rdAvailRec(P.avail, day).avail |= mask; // W: an offer is a dated available row for its role
  });

  ctx.allIds.forEach(function (id) {
    var P = ctx.per[id];
    var days = Object.keys(P.offers);
    ctx.periods.forEach(function (per) {
      var submitted = false;
      // B10 (review 9/23): the months he painted in are kept PER PERIOD ('<period key>:YYYY-MM') from the days inside
      // that period only - an offer after a period's end, or in the next period, never switches a month on for this one.
      for (var i = 0; i < days.length; i++) if (days[i] >= per.start && days[i] <= per.end) { submitted = true; P.offerMonths[per.key + ":" + days[i].slice(0, 7)] = true; }
      P.offerStatus[per.key] = submitted ? "submitted" : per.rulesOnly.has(id) ? "rules_only" : "not_started";
      P.offerMode[per.key] = per.modes[id] || "preferred";
    });
  });
}

// offerState(ctx, day, surgeonId) -> null when the day lies outside every period
// (or the surgeon is unknown), else { period: { key, id, label, start, end,
// status, closeAt, publishBy }, status: 'submitted' | 'rules_only' |
// 'not_started', mode: 'exhaustive' | 'preferred', roles: the roles he offered
// that day ([], ['primary'], ['backup'] or both) }. Read-only.
function offerState(ctx, day, surgeonId) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  var k = ctx && ctx.periodOfDay ? ctx.periodOfDay[day] : undefined;
  if (!P || k === undefined) return null;
  var per = ctx.periods[k], m = P.offers[day] || 0, roles = [];
  if (m & RD_MASK.primary) roles.push("primary");
  if (m & RD_MASK.backup) roles.push("backup");
  return {
    period: { key: per.key, id: per.id, label: per.label, start: per.start, end: per.end, status: per.status, closeAt: per.closeAt, publishBy: per.publishBy },
    status: P.offerStatus[per.key], mode: P.offerMode[per.key], roles: roles
  };
}
// offeredOn(ctx, day, role, surgeonId) -> true when the day lies inside a period,
// the surgeon is 'submitted' for it and offered that role that day.
function offeredOn(ctx, day, role, surgeonId) {
  var st = offerState(ctx, day, surgeonId);
  return !!(st && st.status === "submitted" && st.roles.indexOf(role) >= 0);
}
// outsideOffersOn(ctx, day, role, surgeonId) -> true when a PREFERRED-mode surgeon's
// soft 'outside-offers' term applies to that day and role: the day lies inside a
// period he is 'submitted' for, his mode there is 'preferred', he did not offer that
// role that day, and he offered at least one day OF THAT PERIOD in the day's calendar
// month (B10, 9/23 - P.offerMonths, keyed per period). The ONE reading of B10's
// per-month scope (painting fix B, Faraz 10/18): rdStatic's soft push (its preferred
// leg) and the generator's waiver (genOfferTaper / genTaperSoftList - the term is
// waived while a placement still brings him towards his share) both call it, so the
// two can never drift. Exhaustive answers false: his day is the hard 'not-offered',
// and the soft term rdStatic pushes for him (period-wide, for the claim result) is
// its own leg - never waived. Read-only; false (never a throw) for an unknown
// surgeon, a role other than primary / backup, or a day outside every period.
function outsideOffersOn(ctx, day, role, surgeonId) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  var k = ctx && ctx.periodOfDay ? ctx.periodOfDay[day] : undefined;
  if (!P || k === undefined || (role !== "primary" && role !== "backup")) return false;
  var key = ctx.periods[k].key;
  if (P.offerStatus[key] !== "submitted" || P.offerMode[key] !== "preferred") return false;
  if ((P.offers[day] || 0) & RD_MASK[role]) return false;
  return !!P.offerMonths[key + ":" + day.slice(0, 7)];
}

/* ------------------------------------------------------------ helpers */

function rdIsWeekendDay(ctx, info) { return ctx.weekendDays.indexOf(info.wd) >= 0; }

function rdRecurringMatches(list, dateStr) {
  if (!list || !list.length) return null;
  for (var k = 0; k < list.length; k++) if (matchesPattern(dateStr, list[k])) return list[k];
  return null;
}

function rdIsAledoDay(rules, dateStr) {
  var a = rules.aledo;
  if (!a || !a.weekdays) return false;
  return !!rdRecurringMatches(a.weekdays, dateStr);
}

function rdWeekHasAledo(rules, mondayStr) {
  for (var k = 0; k < 7; k++) if (rdIsAledoDay(rules, rdAddDays(mondayStr, k))) return true;
  return false;
}

function rdIsDateStr(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }

// The review decision for one East vacation range (Prompt 15 part 2): the first
// review row of the same person whose start AND end equal the range's decides
// 'away' | 'home'; no such row (a new, changed or removed range) = 'unreviewed'.
// The exact-match rule is what makes a refresh reset a changed range: the old
// row no longer matches anything (helpers.js derivedEastVacations lists it as
// stale for the app to delete). Mirrors helpers.js reviewStateFor; test/rules.test.js
// pins the two equal. Rows may spell the dates start/end (the table) or
// start_date/end_date (a time_off-shaped copy).
function rdEastReviewState(range, reviews) {
  for (var k = 0; k < reviews.length; k++) {
    var r = reviews[k];
    if (!r) continue;
    var rs = r.start !== undefined ? r.start : r.start_date, re = r.end !== undefined ? r.end : r.end_date;
    if (rs === range.start && re === range.end) return r.decision === "away" ? "away" : r.decision === "home" ? "home" : "unreviewed";
  }
  return "unreviewed";
}

// "MM-DD" naming a real month and day (02-29 counts: it exists in leap years).
function rdValidMonthDay(md) {
  if (typeof md !== "string" || !/^\d{2}-\d{2}$/.test(md)) return false;
  var m = +md.slice(0, 2), d = +md.slice(3, 5);
  return m >= 1 && m <= 12 && d >= 1 && d <= rdDaysInMonth(2000, m);
}

// The standing East entry (its name) that covers `date` for this surgeon, or null (Prompt 12 V).
function rdStandingName(P, date) {
  return P.eastStanding.size ? (P.eastStanding.get(date.slice(5)) || null) : null;
}

// standingEastDays(ctx, surgeonId, from, to) -> the concrete 'YYYY-MM-DD' days of the
// surgeon's standing East entries inside [from, to], every year in the range, sorted
// (Prompt 12 V; the generator's diagnostics and the UI read it). [] for an unknown
// surgeon, no entries or an empty range; a 02-29 entry appears in leap years only.
function standingEastDays(ctx, surgeonId, from, to) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  var out = [];
  if (!P || !P.eastStanding.size || typeof from !== "string" || typeof to !== "string" || from > to) return out;
  var y0 = +from.slice(0, 4), y1 = +to.slice(0, 4);
  for (var y = y0; y <= y1; y++) {
    P.eastStanding.forEach(function (name, md) {
      if (+md.slice(3, 5) > rdDaysInMonth(y, +md.slice(0, 2))) return;
      var d = y + "-" + md;
      if (d >= from && d <= to) out.push(d);
    });
  }
  return out.sort();
}

// Inside the PUBLISHED East coverage (ctx.eastCoverage = coverageOf of the cached
// Davenport weeks)? Prompt 12 C (9/22): published rows win - the forecast is never
// consulted for such a day, only the busy set derived from the published rows.
// A9 (12/16): the day's own week must be published (ctx.eastCoverage.mondays); the
// bounds decide only for an input without the set.
function rdInPublishedCoverage(ctx, info) {
  var c = ctx.eastCoverage;
  if (!c) return false;
  if (c.mondays) return c.mondays.has(info.monday);
  return info.n >= c.fromN && info.n <= c.toN;
}
// eastPublishedOn(ctx, day) -> is the day's own East week published (A9, 12/16)? The public reading the generator's
// snapshot and the page's day summary share with eligibility (rdInPublishedCoverage); false without a context, a coverage
// or a well-formed day.
function eastPublishedOn(ctx, day) {
  return !!ctx && !!ctx.eastCoverage && typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && rdInPublishedCoverage(ctx, rdInfo(day));
}
// Is the East answer for this day KNOWN (no 'east-unknown' soft)? Busy, inside the
// published coverage, an explicit override (either value), or a forecast entry
// (which by construction only matters outside the coverage).
function rdEastCovered(ctx, P, info) {
  if (P.eastBusy.has(info.s)) return true;
  if (rdStandingName(P, info.s)) return true; // Prompt 12 V: a standing East day is known, feed or no feed
  if (P.eastClear.has(info.s)) return true;   // Prompt 15 part 2: a 'home' East vacation day is known clear (no East call by Davenport's own statement)
  if (rdInPublishedCoverage(ctx, info)) return true;
  if (P.eastOverrides && P.eastOverrides[info.s] !== undefined) return true;
  return !!(P.eastForecast && P.eastForecast[info.s] != null);
}

// Prompt 23 B3: is the surgeon East-busy on day d - the set rdStatic blocks a role on: a published busy day (the
// overrides applied - buildContext), a standing East day, or - outside the published coverage, not on a 'home'
// East-vacation day and not cleared by a busy:false override - a forecast probability at or over the threshold.
// (A day the feed derived from an East BACKUP week is in the busy set exactly when eastFeed.eastBackupCountsAsBusy
// is on - Khan's seed value - and the forecast is always derived that way.) Independent of which roles East blocks.
function rdEastBusyOn(ctx, P, d) {
  if (!P.eastEnabled) return false;
  if (P.eastBusy.has(d) || rdStandingName(P, d)) return true;
  if (P.eastClear.has(d)) return false;
  var info = rdInfo(d);
  if (rdInPublishedCoverage(ctx, info) || (P.eastOverrides && P.eastOverrides[d] === false)) return false;
  var prob = P.eastForecast ? P.eastForecast[d] : undefined;
  return typeof prob === "number" && prob >= ctx.forecastThreshold;
}
// Prompt 37 (Faraz 11/22): "His Davenport 24-hour weekend days ... count as in town: he can be Silvis backup on them. So
// can his Davenport weeknights. Nothing (East penalties, the weekend cap, run limits) may keep his backups off those
// days." Is day d one of the surgeon's own East CALL days on which, by his eastFeed.backupFreeOnEastDays switch, a
// BACKUP carries no schedule-shape soft and is left out of the run, rest and back-to-back counts of his other days
// (eligibility())? A call day here is a KNOWN one, of any kind the feed publishes - a service-week day, a weeknight, a
// weekend or holiday call day, a day the scheduler's override added (the overrides applied - buildContext) - or a
// standing East day. A forecast day is a guess and is not one. (His East vacations are a separate reading: a day of an
// away range is hard time off and counts as away; a published call day inside one would still answer true here, with
// nothing to act on but a backup already locked on it.) False without the switch or without his East feature. With
// eastBlocksBackup on the day is hard-blocked for backup anyway, so the switch has nothing to act on but a backup
// already held on such a day (a manual edit over the warning, or a day Davenport published later) - that one is
// still left out of his other days' counts. And for a feed that blocks NO role the callers derive no busy day at all
// (the app's ctxInputs, scripts/preview-generate.js and scripts/publish-preview.js - each writes eastBusyDays in ONE
// place, inside that gate; test/data-layer.test.js pins it) while buildContext drops his overrides and standing days
// with a warning each - so in the app the switch acts only while East call days block primary and not backup (second
// review 11/22; Setup's title and summary say so). This function itself still honours a busy set a caller hands in
// for such a feed (test/rules.test.js (F)).
function rdBackupFreeOn(P, d) {
  return !!P && P.backupFreeOnEast === true && P.eastEnabled && (P.eastBusy.has(d) || !!rdStandingName(P, d));
}
// backupFreeOnEastDay(ctx, surgeonId, day) -> the same answer for callers outside this file (the generator's
// style-mismatch flag). Read-only; false for an unknown surgeon or a day that is not a string.
function backupFreeOnEastDay(ctx, surgeonId, day) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  return typeof day === "string" && rdBackupFreeOn(P, day);
}
// Prompt 23 B3: does the East data alone count the weekend of Friday friStr for this surgeon's weekendCap (countsEast
// on and East-busy on one of weekendCap.days)? Static per ctx - memoized per Friday.
function rdWeekendEastCounted(ctx, P, friStr) {
  var wc = P.weekendCap;
  if (!wc || !wc.countsEast) return false;
  var m = P.wkEastMemo[friStr];
  if (m !== undefined) return m;
  var out = false;
  for (var k = 0; k < 3 && !out; k++) { var d = rdAddDays(friStr, k); if (wc.days.indexOf(rdInfo(d).wd) >= 0 && rdEastBusyOn(ctx, P, d)) out = true; }
  P.wkEastMemo[friStr] = out;
  return out;
}

// weekendCapCounts(ctx, surgeonId, 'YYYY-MM', schedule?) -> null when the surgeon has no weekendCap, else
// { perMonth, weekends: [{ saturday, silvis: bool, east: bool }] } - every weekend of the month (by its Saturday) the
// cap counts, from the schedule (default ctx.schedule) and the East data. Read-only; the preview and the tests read it.
function weekendCapCounts(ctx, surgeonId, month, schedule) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  if (!P || !P.weekendCap) return null;
  var wc = P.weekendCap, sched = schedule || ctx.schedule || {}, out = [];
  rdMonthDays(month).forEach(function (d) {
    if (rdInfo(d).wd !== "Sat") return;
    var f = rdAddDays(d, -1), silvis = false;
    for (var k = 0; k < 3; k++) {
      var x = rdAddDays(f, k), e = sched[x];
      if (wc.days.indexOf(rdInfo(x).wd) < 0 || !e) continue;
      for (var r = 0; r < wc.roles.length; r++) if (e[wc.roles[r]] === surgeonId || (wc.roles[r] === "primary" && e.dayCover === surgeonId)) silvis = true; // Prompt 43: a day he covers is a primary day of his
    }
    var east = rdWeekendEastCounted(ctx, P, f);
    if (silvis || east) out.push({ saturday: d, silvis: silvis, east: east });
  });
  return { perMonth: wc.perMonth, weekends: out };
}

// Was the derived lock for (date, role) overridden by an import/manual lock?
// Two ways (import/manual locks beat derived locks, with a warning):
//   (a) another surgeon is locked into his derived slot, or
//   (b) he himself is locked into the OTHER role that day (a manual primary lock
//       on a derived-backup day frees the backup slot for everyone else -
//       he cannot hold both roles, so the derived backup lock is moot).
// This is the general yield rule (Prompt 12 T, 9/22): an explicit published,
// import, manual or claimed row - any locked row - beats a derived-week lock on
// that day. The generator (genSeedLocks) applies the same test when it seeds the
// locks, lists every yielded day in diagnostics.derivedYields with one warning per
// derived week, and lists the days whose locked holder IS the derived surgeon
// (Fierce's explicit backup rows 11/9-11/15) in diagnostics.derivedConfirmed -
// those days yield nothing and the week stays whole.
//   (c) the 11/11 review - a day a HOLIDAY UNIT added to his derived week (rdDerivedUnitsAndVacations) stands only while
//       the unit is his: when every unit day of his week is someone else's in that role, the unit belongs to that
//       holder and the added day is no derived day of his (derivedUnitLost).
//   (d) Prompt 43 (12/3) - he is the day's DAY COVER: his derived BACKUP lock is moot that day, exactly as (b) reads a
//       lock in the other role. A cover has no lock flag of its own; it is a hand-written fact beside the day's primary.
//       genSeedLocks applies the same test. Prompt 44 (12/4): unless he is that day's backup too - the swap the scheduler
//       made - where his backup slot stands.
function rdDerivedOverridden(ctx, date, role, id) {
  if (derivedUnitLost(ctx, ctx.schedule, date, role, id)) return true;
  var e = ctx.schedule[date];
  if (!e) return false;
  if (e[role + "Locked"] && e[role] && e[role] !== id) return true;
  if (role === "backup" && e.primary && e.dayCover && e.dayCover === id && e.backup !== id) return true; // Prompt 44: a swap day's backup IS the cover - his slot stands
  var other = role === "primary" ? "backup" : "primary";
  return !!(e[other + "Locked"] && e[other] === id);
}
// derivedUnitLost(ctx, schedule, date, role, id) -> boolean. (date, role) is a day a holiday unit ADDED to id's derived
// week (ctx.derivedUnitBase) AND every unit day of that week - the days the added one stands on - is lost to him in
// `schedule`: someone else holds it in that role (a row is a fact here, locked or not: a published holder owns the unit),
// an outside cover holds its primary, or he is locked into the other role there. An open or unwritten day is not lost.
// The schedule is a parameter because the generator asks while it seeds its own working copy (genSeedLocks - in-range
// rows that are not fixed are already cleared there, so a regenerate over published rows keeps the unit with him);
// everything else asks about ctx.schedule through rdDerivedOverridden. Never true for a day of the derived week itself.
function derivedUnitLost(ctx, schedule, date, role, id) {
  var ub = ctx && ctx.derivedUnitBase ? ctx.derivedUnitBase[date + "|" + role + "|" + id] : null;
  if (!ub || !ub.base || !ub.base.length || !schedule) return false;
  var other = role === "primary" ? "backup" : "primary";
  return ub.base.every(function (x) {
    var e = schedule[x];
    if (!e) return false;
    if (e[role] && e[role] !== id) return true;
    if (role === "primary" && e.externalCover && !e.primary) return true;
    return !!(e[other + "Locked"] && e[other] === id);
  });
}
// derivedPending(ctx, schedule, date) -> { primary: id | null, backup: id | null }. Faraz 11/12 ("the app shows the areas
// shaded that are his primary shifts but not his initials" - chosen: show them, write nothing). DISPLAY ONLY: the derived
// surgeon of each role on a day the schedule does not hold yet. Every slot it names is one a default Generate over that day
// seeds as his derived lock (test/derived-weeks.test.js checks "pending implies seeded") - but for one narrow corner: a day a holiday
// unit ADDED, while rows the run keeps without a lock flag (a claimed or traded day; any held row under fill-open-only)
// hold him in the other role on the unit's days of his week (derivedUnitLost reads the row's own lock flag, the run's
// working copy flags every fixed slot). The reverse does NOT hold - where an UNLOCKED row holds the role, or holds him in
// the other role, nothing is pending here (the row shows what the schedule says) while a default-mode Generate over that
// range clears such a row and seeds his lock (genSeedLocks; Accept names the change) unless it is a claimed or traded day. So
// "no held name" never means "Generate will not put him there". A role is pending for him when the day is a
// derived day of his in that role (ctx.derivedByDay: a day that yields to his vacation has left it, a day a holiday unit
// added is in it), nobody holds that role in `schedule` (he himself included - the row shows him then; an outside cover
// holds a primary), he does not hold the OTHER role that day, and a day a unit added is still his (derivedUnitLost).
// The calendar and the offer painter draw it as "held"; nothing is written and no rule reads it - eligibility, the
// generator and every export decide exactly as before.
function derivedPending(ctx, schedule, date) {
  var out = { primary: null, backup: null };
  var slot = ctx && ctx.derivedByDay ? ctx.derivedByDay[date] : null;
  if (!slot) return out;
  var e = (schedule && schedule[date]) || null;
  ["primary", "backup"].forEach(function (role) {
    var id = slot[role], other = role === "primary" ? "backup" : "primary";
    if (!id || !ctx.per || !ctx.per[id]) return;
    if (e && (e[role] || (role === "primary" && e.externalCover))) return;
    if (e && e[other] === id) return;
    if (e && role === "backup" && e.primary && e.dayCover && e.dayCover === id) return; // Prompt 43: the day's cover is never its backup - nothing is held for him there
    if (derivedUnitLost(ctx, schedule || {}, date, role, id)) return;
    out[role] = id;
  });
  return out;
}

// The weekday-pattern family for one (surgeon, date, role): recurring blacklist,
// weekday allow-list, the outside-derived-weeks pattern and the Aledo rules.
// rowAvail = an explicit dated available/backup_only row covers this role today;
// per groupRules.availabilityPrecedence it lifts every HARD rule in this family
// (soft preferences still apply). hardNeverWeekdays is the caller's and reads
// the same rowAvail flag (Prompt 12 W). Called from the static layer outside
// derived weeks and from the dynamic layer when a derived lock has been overridden.
// 9/22: the recurring blacklist, the allow-list and the Aledo week restrict
// PRIMARY only (backup is open to everyone); day-before-Aledo follows
// ctx.aledoDayBeforeRoles; the outside-derived-weeks pattern is per-role data;
// a recurringAvoid entry weighs its own weight for primary and weights.low for backup.
function rdPatternRules(ctx, P, info, role, asBlock, rowAvail, hard, soft) {
  var rules = P.rules, W = ctx.weights, date = info.s;
  var primary = role === "primary" || !ctx.backupOpen; // backupPolicy.openToEveryone false -> both roles again
  var ru = rdRecurringMatches(rules.recurringUnavailable, date);
  if (primary && ru && !rowAvail) hard.push("recurring-unavailable:" + info.wd);
  var ra = rdRecurringMatches(rules.recurringAvoid, date);
  if (ra) soft.push({ reason: "recurring-avoid:" + info.wd, weight: primary ? resolveWeight(ctx, ra.weight || "medium") : W.low });

  // Weekday allow-list (Khan): Mon-Thu primary only via the list; weekend days are pool days.
  if (primary && rules.weekdays && Array.isArray(rules.weekdays.allowed) && !rdIsWeekendDay(ctx, info)) {
    if (rules.weekdays.allowed.indexOf(info.wd) < 0) {
      if (!P.hardNever.has(info.wd) && !rowAvail) hard.push("weekday-not-allowed:" + info.wd);
    } else if (rules.weekdays.autoOffer !== false) {
      soft.push({ reason: "auto-offer-weekday", weight: W.noTargetWeekday });
    }
  }

  // Weekday pattern outside derived weeks (Fierce).
  var odw = rules.outsideDerivedWeeks;
  if (odw && odw.weekdayPattern) {
    var pd = odw.weekdayPattern[info.wd];
    var v = pd ? pd[role] : undefined;
    if (v === true) { if (pd.preferred) soft.push({ reason: "preferred", weight: W.preferred }); }
    else if (v === "weekend-block-only") { if (!asBlock && !rowAvail) hard.push("weekend-block-only"); }
    else if (!rowAvail) hard.push("weekday-pattern:" + info.wd);
  }

  // Aledo (Philip): hard day-before for the configured roles; strong soft on the whole week for primary.
  var al = rules.aledo;
  if (al) {
    if (!rowAvail && al.hardAvoidDayBefore !== false && ctx.aledoDayBeforeRoles.indexOf(role) >= 0 && rdIsAledoDay(rules, rdAddDays(date, 1))) hard.push("day-before-aledo");
    if (primary && al.avoidWholeWeek && rdWeekHasAledo(rules, info.monday)) soft.push({ reason: "aledo-week", weight: resolveWeight(ctx, al.avoidWholeWeek) });
  }
}

function rdMonthIndex(s) { var i = rdInfo(s); return i.y * 12 + i.m; }

/* ------------------------------------------------------- static layer */

// Hard reason vocabulary (test/generator-regression.js REASON_PREFIXES pins it;
// the UI's REASON_WORDS glosses the entries it knows and shows the raw code for
// the rest): unknown-surgeon, bad-role:, inactive,
// backup-opt-out, holiday-opt-out:, time-off:, day-before-vacation,
// unavailable-row, no-backup-row, backup-only-row, east-busy, east-forecast-busy:,
// hard-never-weekday:, recurring-unavailable:, weekday-not-allowed:,
// weekend-block-only, weekday-pattern:, day-before-aledo, whitelist-month,
// not-recurring-available, outside-available-weeks, outside-window,
// external-cover, external-surgeon, slot-locked:, derived-lock:,
// derived-lock-held:, holds-other-role, holds-day-cover, monthly-cap:,
// max-consecutive:, backup-cap:, backup-weekend-cap:, max-major-holidays:,
// not-offered, lone-weekend-day:.
// holds-day-cover (Prompt 43, Faraz 12/3): the day has a DAY COVER - one of the
// roster takes the day part of the primary's 07:00 -> 07:00 shift, the primary
// keeps the night (the row carries dayCover / dayCoverStart / dayCoverEnd only
// when one is set) - and this surgeon is that cover, asked as the day's BACKUP.
// Since Prompt 44 (Faraz 12/4, revision ae) the database takes that row - the
// SWAP: the two trade places for the day part - but only the scheduler makes
// one, in the day editor (opts.daySwap), so the reason stands for Generate, a
// trade, a claim and the publish preflight; a swap already on file (the held
// schedule) reads no reason. It sits beside holds-other-role and is never
// conditional on backupDistinct. The cover
// taking the PRIMARY of his covered day is no reason at all: he then has the
// whole day, and the write that moves the primary drops the cover. The mirror -
// "may he BE the cover" - is eligibility()'s opts.dayCover (below).
// lone-weekend-day:<Sat|Sun> (Prompt 23 B2, 9/30): a noLoneWeekendDay surgeon as
// PRIMARY on a Saturday or Sunday whose partner day he does not hold (schedule,
// assume-slots or the evaluated slot) - his weekend days come as a pair. Dynamic
// (the schedule decides), exempt where a holiday unit cuts the weekend, lifted by
// his own dated row / offer for the day (rowAvail). Prompt 23's soft codes:
// weekday-primary (-weights.weekendContribution, primaryContribution "weekdays"),
// hard-never-beyond-notice:<wd> (+weights.hardNeverBeyondNotice; also a slot held
// on ctx.heldSchedule inside the notice - review 10/1, review 2) and
// weekend-cap:<n> (weekendCap.weight per
// weekend past n - review 10/1).
// not-offered (Prompt 14 P2, 9/23): a SUBMITTED surgeon in EXHAUSTIVE mode on a
// day/role he did not offer inside the period - decided in rdStatic
// (res.notOffered), pushed by eligibility() unless opts.claim; it is the first
// hard reason after the slot facts. Its soft siblings: offered
// (-weights.offerBonus, any submitted surgeon's offered day) and outside-offers
// (+weights.outsideOffers, any submitted surgeon's non-offered day - visible in
// preferred mode and on an exhaustive surgeon's claim result, where not-offered
// is skipped).
// external-surgeon (Prompt 12 M, 9/22): the surgeon is a roster entry of type
// "external" (an outside surgeon / internal locum, ids x1, x2, ...) - written in
// by hand only. He is in ctx.rosterById / allIds and, when active, in
// ctx.externalIds, never in ctx.activeIds (the generation universe), so the
// generator never evaluates him; a caller that does (the trade path, a stray
// loop) gets this hard reason. The day editor asks with opts.manual === true
// and then gets the SLOT facts only (external-cover, slot-locked:, inactive,
// time-off: on his own vacation day, holds-other-role) and ok otherwise - no pattern, cap, run or target rule
// applies to an outside surgeon; the result carries external: true. A day he
// holds is a fact like any lock holder (ok, lockHolder, no conflicts).
// max-consecutive:<limit> is the HARD primary-only run limit on real days (a
// holiday unit is one day only for a surgeon who opted in). Its SOFT sibling
// long-run:<runLength> (Prompt 12 A, 9/22) marks an any-role run (primary or
// backup) longer than surgeonRules.<id>.maxConsecutiveAnyRole, weighted
// weights.longRunPerDay * (runLength - limit).
// Window-week vocabulary (Prompt 12 N, 9/22 evening) is SOFT only:
// window-week-below-target:<t> (-medium), window-week-over-target:<t>
// (medium x days over) and consecutive-primary (medium, preferAlternateDays).
// The pre-N hard reason window-week-max: no longer exists.
// Weekend-contribution vocabulary (Prompt 12 L, 9/22) is SOFT only:
// weekend-primary (-weights.weekendContribution per day, a Fri/Sat/Sun primary
// evaluated as a full-block member) and weekend-backup (+weekendContribution
// per day, a Fri/Sat/Sun backup) for a surgeon whose primaryContribution is
// "weekends"; both are skipped under skipPatternSoft (weekendUnitPatterns
// carries the unit-level term instead) and neither applies on a holiday-unit
// day; weekend-primary also needs the whole Fri/Sat/Sun free of holiday units.
// The same vocabulary as data (Prompt 13 part 4): helpers.openSlotReason maps
// every code to an operational category for the anon-readable blob;
// test/open-shifts.test.js pins this array equal to the comment above and a
// superset of every hard.push("...") literal in this file. P13R (rebase onto
// the Prompt 12 head): window-week-max: left with item N (soft only now),
// external-surgeon joined with item M.
var HARD_REASONS = [
  "unknown-surgeon", "bad-role:", "inactive",
  "backup-opt-out", "holiday-opt-out:", "time-off:", "day-before-vacation",
  "unavailable-row", "no-backup-row", "backup-only-row", "east-busy", "east-forecast-busy:",
  "hard-never-weekday:", "recurring-unavailable:", "weekday-not-allowed:",
  "weekend-block-only", "weekday-pattern:", "day-before-aledo", "whitelist-month",
  "not-recurring-available", "outside-available-weeks", "outside-window",
  "external-cover", "external-surgeon", "slot-locked:", "derived-lock:", "derived-lock-held:",
  "holds-other-role", "holds-day-cover", "monthly-cap:", "max-consecutive:", "backup-cap:",
  "backup-weekend-cap:", "max-major-holidays:", "not-offered", "lone-weekend-day:"
];
function rdStatic(ctx, date, role, id, asBlock, assumeOffer) {
  var key = id + "|" + role + "|" + date + (asBlock ? "|b" : "") + (assumeOffer ? "|o" : ""); // assumeOffer: eligibility() opts (11/2)
  var memo = ctx._memo[key];
  if (memo) return memo;

  var hard = [], soft = [];
  var W = ctx.weights;
  var P = ctx.per[id];
  var res = { hard: hard, soft: soft };
  if (!P) { hard.push("unknown-surgeon"); ctx._memo[key] = res; return res; }
  var info = rdInfo(date);
  var rules = P.rules;
  var mask = RD_MASK[role] || 0;

  if (!P.active || (P.activeFrom && date < P.activeFrom) || (P.activeTo && date > P.activeTo)) hard.push("inactive");

  // 9/22: an explicit backup opt-out is hard on every backup slot - holiday
  // units included, never waived, no dated row lifts it. Primary is unaffected.
  if (role === "backup" && P.backupOptOut) hard.push("backup-opt-out");

  // Holiday context.
  var hol = ctx.holidayByDay[date] || null;
  var HF = ctx.holidayFlags;
  var waive = !!(hol && HF.ignoreWeekdayRules !== false);
  var optedOut = !!(hol && P.holidaysOff.has(hol.name));
  if (optedOut) hard.push("holiday-opt-out:" + hol.name);

  // Time off (vacations only). Trailing edge: the day before blocks PRIMARY only.
  // Prompt 15 part 2: a DERIVED East vacation day (unreviewed / away range) sits in the
  // same sets and gets the same codes; res.eastVacation carries its state for the gloss.
  if (P.vacation.has(date)) { hard.push("time-off:" + date); if (P.eastVacationDays[date]) res.eastVacation = P.eastVacationDays[date]; }
  else if (P.dayBeforeVacation.has(date) && ctx.trailingEdgeRoles.indexOf(role) >= 0) { hard.push("day-before-vacation"); if (P.eastDayBefore[date]) res.eastVacation = P.eastDayBefore[date]; }

  // Dated availability rows (explicit statements - never waived).
  var rec = P.avail[date];
  var rowAvail = false;
  if (rec) {
    if (rec.unavail & mask) hard.push("unavailable-row");
    if (role === "backup" && rec.noBackup) hard.push("no-backup-row");
    if (role === "primary" && rec.backupOnly) hard.push("backup-only-row");
    if (rec.avoid) soft.push({ reason: "avoid-row", weight: rec.avoid });
    if (rec.prefer) soft.push({ reason: "prefer-row", weight: rec.prefer });
    rowAvail = !!(rec.avail & mask);
  }
  // Prompt 15 part 2 (9/23): a 'home' East vacation day (no East call, no OR block) is a
  // dated availability for BOTH roles - it lifts exactly what a dated row lifts (the
  // weekday-pattern family incl. hardNeverWeekdays, the dated whitelists), never an
  // obligation - and carries a small PRIMARY-only bonus so the generator prefers him
  // there. A day the feed says busy never reaches P.eastClear (buildContext).
  var homeDay = P.eastClear.has(date);
  if (homeDay) {
    rowAvail = true;
    res.eastClear = true;
    if (role === "primary" && W.eastClear) soft.push({ reason: "east-clear", weight: -W.eastClear });
  }

  // eligibility() opts.assumeOffer (11/2): the day as if he had offered this role - an offer is in P.avail too (below), so it
  // is a dated availability for the role, and it is offered (no not-offered / outside-offers for it)
  if (assumeOffer) rowAvail = true;
  // Offers (Prompt 14 P2, 9/23): inside a period a SUBMITTED surgeon is offers-governed.
  // An offered day (P.offers mask covers the role; it is also in P.avail, so rowAvail
  // is true and the weekday-pattern family below is lifted for it - W) earns the
  // 'offered' bonus in either mode; a non-offered day is 'not-offered' (hard, applied
  // by eligibility() unless the caller claims) in exhaustive mode and 'outside-offers'
  // (soft) under the ordinary rules in preferred mode. In EXHAUSTIVE mode the dated lists
  // (whitelist-month, outside-available-weeks) are set aside for him inside the period
  // (listsAside - his not-offered governs every day he did not paint). In PREFERRED mode
  // they stand (10/18, Faraz: "List always stands" - painting only adds days; an offer is
  // a dated row, so it lifts them on its own date and role): from 9/23 'submitted' set
  // them aside in both modes, so nothing kept a weeks-list surgeon to his weeks - in a
  // month he painted nothing (no outside-offers there, B10) and, since painting fix B,
  // in a painted month below his share (the term waived). rules_only / not_started, or a
  // day outside every period: nothing here.
  var offersGovern = false, listsAside = false;
  var perIdx = ctx.periodOfDay[date];
  if (perIdx !== undefined) {
    var perKey = ctx.periods[perIdx].key;
    if (P.offerStatus[perKey] === "submitted") {
      offersGovern = true;
      listsAside = P.offerMode[perKey] === "exhaustive";
      if (assumeOffer || ((P.offers[date] || 0) & mask)) { if (W.offerBonus) soft.push({ reason: "offered", weight: -W.offerBonus }); }
      else {
        if (P.offerMode[perKey] === "exhaustive") res.notOffered = true;   // hard unless the caller claims (eligibility)
        // B10 (9/23, pre-launch review section 5 item 2): the soft term is scoped per MONTH in preferred mode - it rides
        // only in a calendar month where he offered at least one day OF THIS PERIOD (P.offerMonths, keyed per period);
        // in a month he did not paint at all he competes on the equal share like a rules-only colleague. Status / mode
        // stay period-wide. Exhaustive is untouched: the day is outside "only these days" whatever the month, so the
        // label stays for the claim result. Painting fix B (10/18): the preferred leg reads outsideOffersOn - the ONE
        // reading of this month scope, the same the generator's waiver reads (the term is waived there while a
        // placement still brings him towards his share; eligibility itself always carries it).
        if (W.outsideOffers && (P.offerMode[perKey] === "exhaustive" || outsideOffersOn(ctx, date, role, id))) soft.push({ reason: "outside-offers", weight: W.outsideOffers });
      }
    }
  }
  res.offersGovern = offersGovern;

  // East feed: busy days / forecast / unknown for the roles East blocks.
  // Precedence (Prompt 12 C, 9/22): published > override > forecast. P.eastBusy
  // already carries the published busy days WITH the overrides applied (true added,
  // false removed - buildContext). The forecast is consulted only OUTSIDE the
  // published coverage and never on a day an override busy:false cleared.
  if (P.eastEnabled && (role === "primary" ? P.blocksPrimary : P.blocksBackup)) {
    // Prompt 12 V (9/22 evening): a standing East day (surgeonRules.<id>.eastStanding, every
    // year) is a published busy day - the same hard code, ahead of the forecast and of
    // east-unknown; res.eastStanding carries the entry's name for the day editor.
    var standing = rdStandingName(P, date);
    if (P.eastBusy.has(date) || standing) { hard.push("east-busy"); if (standing) res.eastStanding = standing; }
    else {
      // Prompt 15 part 2: never on a 'home' East vacation day (buildContext warned if a value sat there).
      var fcApplies = !homeDay && !rdInPublishedCoverage(ctx, info) && !(P.eastOverrides && P.eastOverrides[date] === false);
      var prob = (fcApplies && P.eastForecast) ? P.eastForecast[date] : undefined;
      if (typeof prob === "number") {
        if (prob >= ctx.forecastThreshold) hard.push("east-forecast-busy:" + prob.toFixed(2));
        else if (prob > 0) soft.push({ reason: "east-forecast:" + prob.toFixed(2), weight: W.eastForecastBelowThreshold });
      } else if (!rdEastCovered(ctx, P, info)) {
        soft.push({ reason: "east-unknown", weight: W.eastUnknown });
      }
    }
  }

  // Weekday-pattern family - waived on holiday-unit days (groupRules.holidays.ignoreWeekdayRules).
  // hardNeverWeekdays (its roles list defaults to primary only since 9/22) is a
  // member of the family: since Prompt 12 W (Faraz 9/22 evening, "own dates beat
  // own patterns") an explicit dated row for the role lifts it for that date like
  // the rest of the family - his OR days are not every Tue/Thu. Nothing else
  // lifts it (a manual lock is not a row; see the header). Inside a derived
  // (East) week the derived lock governs instead, so the rest of the family is
  // deferred: eligibility() re-applies it when an import/manual lock overrides
  // that derived lock (res.patternDeferred + res.rowAvail carry what it needs).
  // Prompt 23 B4 (Faraz 9/30): with surgeonRules.<id>.hardNeverWeekdaysNoticeDays N the rule is hard only for a
  // date at most N days after ctx.today (the day the placement is made; a past date is inside the notice); further
  // out the day is allowed with the soft hard-never-beyond-notice (weights.hardNeverBeyondNotice) so his allowed
  // weekdays fill first. A dated row still lifts it entirely (W) - no soft either.
  // Prompt 23 review (10/1): a notice-bound hard reason is flagged (res.noticeHard = the weekday) so eligibility() can
  // read a slot the surgeon already HOLDS on the standing schedule (ctx.heldSchedule) with the soft term instead - this
  // layer is schedule-free (memoized), the holder test is dynamic.
  var notRecurring = false;
  var patternDeferred = false;
  if (!waive) {
    if (P.hardNever.has(info.wd) && P.hardNeverRoles.has(role) && !rowAvail) {
      if (P.noticeDays !== null && info.n - ctx.todayN > P.noticeDays) { if (W.hardNeverBeyondNotice) soft.push({ reason: "hard-never-beyond-notice:" + info.wd, weight: W.hardNeverBeyondNotice }); }
      else { hard.push("hard-never-weekday:" + info.wd); if (P.noticeDays !== null) res.noticeHard = info.wd; }
    }
    if (P.derived[date]) patternDeferred = true;
    else rdPatternRules(ctx, P, info, role, asBlock, rowAvail, hard, soft);
  }
  res.patternDeferred = patternDeferred;
  res.rowAvail = rowAvail;

  // Dated whitelists. A governed month restricts exactly the roles its
  // explicitListMonths entry names (P.governedMonths carries the mask: a plain
  // entry = primary only since 9/22, an object entry = the roles it lists - T);
  // the recurring whitelist and the weeks whitelist restrict PRIMARY only (backup
  // is open to everyone). Sarkar's windows are her only availability and keep
  // governing both roles; since Prompt 12 W they are an OBLIGATION no dated row
  // lifts (edit the window in Setup instead) - unlike the weeks whitelist.
  var datedBlock = null;
  var isPrimary = role === "primary" || !ctx.backupOpen; // backupPolicy.openToEveryone false -> both roles again
  // the recurring whitelist's own answer, read whether or not a month list governs: it speaks whenever the month is not
  // governed - and, for a claim (below), whenever the dated lists are set aside
  var recurringOff = false;
  if (isPrimary && (P.mode === "whitelist-recurring" || (rules.recurringAvailable && rules.recurringAvailable.length))) {
    var wa = rules.weekendsAvailable;
    var weekendOk = rdIsWeekendDay(ctx, info) && wa && (wa === true || wa[role]);
    if (!(rowAvail || weekendOk || rdRecurringMatches(rules.recurringAvailable, date))) recurringOff = true;
  }
  var governed = !!((P.governedMonths[info.month] || 0) & mask) && !listsAside; // P2: exhaustive offers set the dated lists aside; 10/18: a preferred surgeon's lists stand
  if (governed) {
    if (!rowAvail) datedBlock = "whitelist-month";
  } else if (recurringOff) notRecurring = true;
  if (isPrimary && !listsAside && P.weeksFromN !== null && info.n >= P.weeksFromN && !(P.weekDays.has(date) || rowAvail)) datedBlock = datedBlock || "outside-available-weeks";
  if (P.hasWindows && !P.windowDays.has(date)) hard.push("outside-window"); // both roles; still enforced on holidays; never lifted by a row (W)

  // 10/18 (Faraz: "taking it counts as painting it"): a claim or a trade by a surgeon submitted for the period reads his
  // day as if his dated lists did not exist - exactly the pre-10/18 reading, where they were set aside: the month is then
  // not governed, so the recurring whitelist speaks, and neither list code appears. eligibility() uses it for opts.claim
  // (rdStatic's memo has no claim key). Exhaustive needs none - its lists are aside already (listsAside).
  if (offersGovern && !listsAside) res.claimHard = hard.concat(recurringOff && !waive ? ["not-recurring-available"] : []);
  if (notRecurring && !waive) hard.push("not-recurring-available");
  // Small items (9/22): an EXPLICIT dated list stays HARD on a holiday-unit day -
  // the holiday waiver (waive, above) lifts the recurring weekday patterns only,
  // never the dates a surgeon offered himself: a governed month's list
  // ("whitelist-month" - Burchett's December list omits 12/24 on purpose and names
  // 12/25) and the weeks list ("outside-available-weeks" - Mon 5/31 of Philip's
  // Memorial Day 2027 unit sits outside his listed weeks, which excludes him from
  // the whole unit). On a holiday-unit day the opt-out is
  // enforced by holidaysOff (optedOut, hard) and the waiver family by
  // holidays.ignoreWeekdayRules - nothing else about holiday cover is configurable
  // (audit RG-1, 9/23: the former anyoneMayCoverUnlessOptedOut key was never read).
  if (datedBlock) hard.push(datedBlock);

  ctx._memo[key] = res;
  return res;
}

/* ------------------------------------------------------ dynamic layer */

// restBetweenStretches (Faraz 10/18): the days a HELD day links into one stretch whatever sits between them (when he
// holds them too) - the other weekend-unit days (groupRules.weekendUnit.days - Fri, Sat, Sun in the seed) of its Fri-Sun
// weekend when it is one of them, and the other days its holiday unit owns (ctx.holidayByDay: a day listed in two units
// is the last one's). Membership, never an interval: the relation is the same from both sides (review 10/18 - a unit's
// days need not be consecutive, Setup > Holidays takes any list).
function rdRestLinks(ctx, d) {
  var i = rdInfo(d), out = [];
  if (i.friday && rdIsWeekendDay(ctx, i)) {
    for (var k = 0; k < 3; k++) { var wd = rdAddDays(i.friday, k); if (wd !== d && rdIsWeekendDay(ctx, rdInfo(wd))) out.push(wd); }
  }
  var u = ctx.holidayByDay[d];
  if (u) for (var j = 0; j < u.days.length; j++) if (u.days[j] !== d && ctx.holidayByDay[u.days[j]] === u && rdIsDateStr(u.days[j])) out.push(u.days[j]); // a unit day that is no date links nothing (re-check 10/18)
  return out;
}

function rdAssumeMap(assume) {
  if (!assume || !assume.length) return null;
  var m = Object.create(null);
  for (var k = 0; k < assume.length; k++) {
    var a = assume[k];
    var d = Array.isArray(a) ? a[0] : a.date;
    var r = Array.isArray(a) ? a[1] : a.role;
    if (!d) continue;
    m[d] = (m[d] || 0) | (RD_MASK[r || "any"] || 3);
  }
  return m;
}

// Day cover (Prompt 43, Faraz 12/3). A schedule row may carry dayCover (a roster id) with dayCoverStart / dayCoverEnd:
// that surgeon takes the day part of the primary's shift and the primary keeps the night. "Half each": the day is half
// a primary day for its primary and half for its cover wherever primary days are COUNTED against a number (the monthly
// cap and the primary target in eligibility(), talliesFor, the over-soft-limit walk); wherever days are only asked
// "is he on primary call" (the runs, the weekend shapes, the weekend cap, the major-holiday limit, the window count,
// preferAlternate, the lone-weekend-day partner test, the day-neighbour softs) it is a primary day of both.
// rdPrimaryShare(entry, id) -> 0.5 for the primary or the cover of a row that has a cover, else 1 (also for a row that
// does not hold him at all - the caller counts such a day for another reason, an assume-slot, and it is a whole day).
function rdPrimaryShare(e, id) { return e && e.dayCover && (e.primary === id || e.dayCover === id) ? 0.5 : 1; }
// rdOnPrimary(entry, id): is he on primary call on that row - its primary, or its day cover? (false without an id: a
// row with no cover has no dayCover key at all, and undefined === undefined must never read as "he covers it")
function rdOnPrimary(e, id) { return !!e && !!id && (e.primary === id || e.dayCover === id); }
// The two hard reasons a day cover is not asked (eligibility's opts.dayCover): the day part ends by midnight.
function rdNotTrailingEdge(h) { return h !== "day-before-vacation" && h !== "day-before-aledo"; }

// eligibility(ctx, dateStr, role, surgeonId, opts?) -> { ok, hard:[string], soft:[{reason, weight}] }
//   plus lockHolder:true (and conflicts:[string]) when the surgeon holds the slot's lock.
// The returned arrays and soft entries are fresh copies: callers may mutate them.
// opts: { asBlockMember: bool, assume: [{date, role}], release: [{date, role}], ignoreLocks: bool, skipPatternSoft: bool, claim: bool, assumeOffer: bool, allHard: bool, dayCover: bool, daySwap: bool }
//   asBlockMember  - the caller is evaluating a full Fri+Sat+Sun block; relaxes only the
//                    'weekend-block-only' weekday-pattern rule and (Prompt 12 L) enables
//                    the 'weekend-primary' bonus of a primaryContribution "weekends" surgeon.
//   assume         - other slots to count as held by this surgeon (unit / block members)
//                    for caps, consecutive runs and week counts.
//   release        - (S1, review 12/5) slots this surgeon GIVES UP in the same two-way trade: the other leg's days. They
//                    count as NOT held by him for the caps, the runs, the week and weekend counts and every shape rule
//                    (inside holdsRole, and the weekend cap's own reads of the schedule), so a trade is judged on what he
//                    would hold after both legs - the giver loses X and gains Y, the taker loses Y and gains X. Before
//                    this, each leg was checked against the schedule as it stood, as if each kept the day he gives away
//                    (Philip could never swap his one backup weekend for another in the same month; Burchett at his 7
//                    could never swap one primary day for another). Only the four trade surfaces pass it: the trade card,
//                    Propose, Accept and the return-day search of the suggestion chips - Generate, the regression and the
//                    publish preflight never do, so their flow is byte for byte the old one. It never lifts the
//                    same-day other-role refusal (holds-other-role reads the row itself, as the database's
//                    schedule_days_distinct_roles and apply_trade check (d) do), and the evaluated slot is always his.
//   ignoreLocks    - do not report 'slot-locked' for a slot locked to someone else.
//   manual         - the day editor's hand-written path (Prompt 12 M): an outside surgeon
//                    (roster type "external") is judged on the slot facts only and is ok
//                    otherwise; without it he is hard 'external-surgeon'. Pool surgeons
//                    are unaffected by the flag.
//   skipPatternSoft - weekendUnitPatterns adds the style mismatch and the weekend-contribution
//                    term (weekend-primary / weekend-backup) itself, once per pattern.
//   claim          - a Prompt 13 claim is an offer made on the spot (Prompt 14 P2): the board's
//                    Take, every trade path and the painter's day check pass it. A submitted
//                    surgeon in exhaustive mode may claim a non-offered day when every other
//                    hard rule passes (the flag skips 'not-offered'; the result still carries the
//                    soft 'outside-offers' so the board can say so), and - 10/18, Faraz "taking
//                    it counts as painting it" - a surgeon submitted for the day's period, either
//                    mode, is read as if his dated lists did not exist (st.claimHard: no list
//                    code, his recurring whitelist where the month list stood). Every other hard
//                    rule stands; one who never painted keeps his lists.
//   assumeOffer    - (11/2, the painter) evaluate as if this surgeon had an offer of this role on this day: the day counts as
//                    offered and as a dated availability (rowAvail), so the weekday-pattern family and the dated whitelists
//                    are lifted for it exactly as a saved offer lifts them, and eligibility() goes on past the static layer
//                    to the blocks behind it (the derived East locks, the other role). The painter asks it for a role whose
//                    hard list held only the pattern family - else a colleague's derived week showed only after the save.
//   allHard        - (11/2, the leftovers of that fix) collect EVERY hard reason: eligibility() otherwise returns at the first
//                    layer that fails (the static layer; the derived locks / the other role; caps, runs and the shape rules),
//                    so a surface naming "why not" showed the pattern and never the block behind it. With the flag every
//                    layer runs and `hard` lists each failed rule in layer order - hard[0] is unchanged, an import holder's
//                    conflicts likewise; ok, lockHolder and the glosses are as without it. A derived-lock holder blocked by
//                    his static layer still stops there (caps and runs never apply to him). The generator, the regression
//                    and the publish preflight never pass it - their flow is byte for byte the old one. Asked by the day
//                    editor (its Not eligible line, the Override panel, the two audit rows) and scripts/day-edit.js, the
//                    trade check (tradeEligibility), the board gate (boardElig) and the painter's as-if-offered ask.
//   dayCover       - (Prompt 43, Faraz 12/3: "one of the six - a roster id, checked like any primary day") may this surgeon
//                    be the day's DAY COVER - take the day part of the primary's shift while the primary keeps the night?
//                    Asked with role "primary" only (anything else is bad-role:), by the day editor's Day cover line - the
//                    one place a cover is set (scripts/day-edit.js sets none and never asks it). It is a primary check
//                    with four differences, all of them the day part's own:
//                    (1) the slot stays the primary's, so nothing here reads who holds or locks it - no slot-locked:, no
//                        derived-lock-held:, and he is never the slot's lock holder (no lockHolder, no conflicts list);
//                    (2) he may not be the day's primary - asked as its cover he is holds-other-role whatever
//                        backupDistinct says (the database's check is unconditional). Since Prompt 44 (Faraz 12/4,
//                        revision ae) the day's BACKUP may be its cover - the swap: the two trade places for the day
//                        part (the primary backs him up in his hours) - so the backup asked as the cover reads no reason;
//                    (3) the day part ends by midnight, so the two trailing-edge reasons - day-before-vacation and
//                        day-before-aledo, which exist because a primary shift runs on to 07:00 the next morning - do
//                        not apply to it (a vacation day itself, time-off:, does);
//                    (4) the evaluated day counts as HALF a primary day in the monthly cap and the primary target
//                        (rdPrimaryShare, below) - the other half is the primary's.
//                    Everything else is the primary reading: the static layer, his own derived weeks, the runs, the
//                    weekend shapes and every soft term count the evaluated day as a primary day of his. An outside
//                    surgeon is never a cover (external-surgeon, with or without opts.manual): the row takes roster ids
//                    of the group only. The generator never asks it - a cover is written by hand.
//   daySwap        - (Prompt 44, Faraz 12/4) the day editor's backup select asks the draft's day cover with it: picking him
//                    as the backup makes the SWAP (above), so holds-day-cover is not read. Nothing else passes it - Generate,
//                    a trade or a claim never makes a swap (a swap already on file reads no reason either way).
function eligibility(ctx, dateStr, role, surgeonId, opts) {
  opts = opts || {};
  if (role !== "primary" && role !== "backup") return { ok: false, hard: ["bad-role:" + role], soft: [] };
  var isCover = opts.dayCover === true;
  if (isCover && role !== "primary") return { ok: false, hard: ["bad-role:" + role + "+dayCover"], soft: [] };
  var sched = ctx.schedule;
  var entry = sched[dateStr] || null;
  var hard = [], soft = [];

  // Day-level gates first (they describe the slot, not the surgeon):
  // external cover - the primary slot is covered by someone outside the roster;
  // slot locked to someone else (import / manual lock) - never asked of a day cover, who takes no slot.
  if (role === "primary" && entry && entry.externalCover) hard.push("external-cover");
  if (!isCover && !opts.ignoreLocks && entry && entry[role + "Locked"] && entry[role] && entry[role] !== surgeonId) hard.push("slot-locked:" + entry[role]);

  // Outside surgeon (Prompt 12 M): slot facts only - see the vocabulary comment above rdStatic.
  var PX = ctx.per[surgeonId];
  if (PX && PX.external) {
    var otherX = role === "primary" ? "backup" : "primary";
    if (!isCover && entry && entry[role + "Locked"] && entry[role] === surgeonId) return { ok: true, hard: [], soft: [], lockHolder: true, conflicts: [], external: true };
    if (!PX.active || (PX.activeFrom && dateStr < PX.activeFrom) || (PX.activeTo && dateStr > PX.activeTo)) hard.push("inactive");
    if (PX.vacation.has(dateStr)) hard.push("time-off:" + dateStr);   // his own stated absence (the day itself; no trailing edge for him)
    if (isCover ? !!(entry && (entry.primary === surgeonId || entry.backup === surgeonId)) : (ctx.backupDistinct && entry && entry[otherX] === surgeonId)) hard.push("holds-other-role");
    if (!opts.manual || isCover) hard.push("external-surgeon");   // Prompt 43: never a day cover, by hand either
    return hard.length ? { ok: false, hard: hard, soft: [], external: true } : { ok: true, hard: [], soft: [], external: true };
  }
  var st = rdStatic(ctx, dateStr, role, surgeonId, !!opts.asBlockMember, !!opts.assumeOffer);
  if (st.notOffered && !opts.claim) hard.push("not-offered"); // P2: exhaustive mode, the first reason after the slot facts
  // 10/18 (Faraz: "taking it counts as painting it"): a claim or a trade (opts.claim) by a surgeon SUBMITTED for the day's
  // period - either mode - is his own choice, like painting that day (claim_open_slot also records the offer), so it is read
  // as if his dated lists did not exist: st.claimHard (preferred - the pre-10/18 reading, the recurring whitelist included
  // where his month list stood); an exhaustive surgeon's st.hard has its lists aside already. Generate (no claim flag)
  // still never places a preferred surgeon off his list, and a surgeon who never painted keeps his lists on claims too.
  hard = hard.concat(opts.claim && st.claimHard ? st.claimHard : st.hard);
  // Prompt 43: the day part ends by midnight - the two trailing-edge reasons are the primary's (the dayCover note above).
  // rdPatternRules can add day-before-aledo again below (a derived lock an import overrode), so the same filter runs there.
  if (isCover) hard = hard.filter(rdNotTrailingEdge);
  soft = soft.concat(st.soft.map(function (s) { return { reason: s.reason, weight: s.weight }; })); // copies: the memo's entries stay pristine
  // Prompt 23 review (10/1): hardNeverWeekdaysNoticeDays measures a NEW placement from ctx.today. A slot he already
  // holds on the STANDING schedule was placed when the notice allowed it - the held slot is a fact as far as the notice
  // goes - so inside the notice it reads the soft hard-never-beyond-notice term, never the hard reason (else every legal
  // far Tue/Thu turns hard 56 days before it: fill-open-only fixedViolations, the publish preflight, the day editor's
  // saved holder). Review 2 (10/1): "holds" is read on ctx.heldSchedule - the snapshot buildContext took of the
  // standing rows (input.heldSchedule, else input.schedule as given) - NEVER on ctx.schedule, which may be a preview
  // (the publish preflight's final map), a draft (the day editor) or the generator's working copy, where every new row
  // would read as held. So an open slot, someone else's slot (a claim, a trade, a give, an editor pick), a preview's new
  // row and every slot generate() places (it narrows the snapshot to the rows the run starts from) stay hard; only the
  // standing holder of the evaluated slot and role qualifies; assume-slots never count here.
  var heldE = ctx.heldSchedule ? ctx.heldSchedule[dateStr] : null;
  if (st.noticeHard && heldE && (isCover ? heldE.dayCover === surgeonId : heldE[role] === surgeonId)) { // Prompt 43: a cover's own slot is the row's dayCover
    var nhAt = hard.indexOf("hard-never-weekday:" + st.noticeHard);
    if (nhAt >= 0) {
      hard.splice(nhAt, 1);
      if (ctx.weights.hardNeverBeyondNotice) soft.push({ reason: "hard-never-beyond-notice:" + st.noticeHard, weight: ctx.weights.hardNeverBeyondNotice });
    }
  }
  var P = ctx.per[surgeonId];
  if (!P) return { ok: false, hard: hard, soft: soft };

  // Import/manual lock holder: the row is a fact. Every violated rule is still
  // collected (as `conflicts`) so the caller can warn, but the result is ok.
  // (Prompt 43: never for a day-cover ask - the locked primary asked as his own cover is refused below, holds-other-role.)
  var importHolder = !isCover && !!(entry && entry[role + "Locked"] && entry[role] === surgeonId);
  // The static layer's glosses ride on every pool result: the standing East entry's name
  // (V), the derived East vacation state (Prompt 15: 'away' | 'unreviewed' - the reason
  // itself stays time-off: / day-before-vacation) and the 'home' flag (eastClear).
  function glossed(out) {
    if (st.eastStanding) out.eastStanding = st.eastStanding; // Prompt 12 V: the standing East entry's name (the reason itself stays "east-busy")
    if (st.eastVacation) out.eastVacation = st.eastVacation;
    if (st.eastClear) out.eastClear = true;
    return out;
  }
  function blockedResult() {
    return glossed(importHolder ? { ok: true, hard: [], soft: soft, lockHolder: true, conflicts: hard } : { ok: false, hard: hard, soft: soft });
  }
  if (hard.length && !opts.allHard) return blockedResult();   // allHard (11/2): go on to the layers behind

  var W = ctx.weights;
  var info = rdInfo(dateStr);
  var rules = P.rules;
  var other = role === "primary" ? "backup" : "primary";
  var assumeMap = rdAssumeMap(opts.assume);
  // S1 (review 12/5): the slots he gives up in the same trade (opts.release) - never the evaluated slot itself
  var releaseMap = rdAssumeMap(opts.release);
  function released(d, r) { if (!releaseMap || (d === dateStr && r === role)) return false; var x = releaseMap[d]; return !!(x && (x & RD_MASK[r])); }

  // Derived (East) locks.
  var lockHolder = false;
  var dRole = P.derived[dateStr];
  if (dRole) {
    if (!rdDerivedOverridden(ctx, dateStr, dRole, surgeonId)) {
      // Prompt 43: a day cover holds no slot, so his own derived primary day never makes him its lock holder - he is
      // judged on like anyone (and refused below when the day's primary is he himself).
      if (dRole !== role) hard.push("derived-lock:" + dRole); else if (!isCover) lockHolder = true;
    } else {
      // An import/manual lock overrode his derived slot. He is still on East call
      // that week: the ordinary weekday pattern applies to the role being asked
      // about, and an East PRIMARY week (derived Silvis backup) blocks Silvis
      // primary because the primary must be on site at Silvis. (11/11 review: only on a day of
      // the East week itself - a day a holiday unit added lies outside it, and he is not on East call there.)
      if (st.patternDeferred) { rdPatternRules(ctx, P, info, role, !!opts.asBlockMember, st.rowAvail, hard, soft); if (isCover) hard = hard.filter(rdNotTrailingEdge); }
      if (dRole === "backup" && role === "primary" && P.eastDays.has(dateStr) && ctx.groupRules.noOperatingElsewhereWhilePrimary !== false) hard.push("east-busy");
    }
  } else if (P.derivedYield[dateStr] === "backup" && role === "primary" && ctx.groupRules.noOperatingElsewhereWhilePrimary !== false) {
    // Faraz 11/11: the derived lock yielded here to his vacation (reached on a day that yielded with its holiday unit -
    // on the vacation day itself the static layer has refused him already). He is still East PRIMARY that week, and the
    // Silvis primary must be on site - the same reading as an overridden derived backup day above. The ordinary weekday
    // pattern was applied by the static layer (the day is no derived day).
    hard.push("east-busy");
  }
  var dslot = ctx.derivedByDay[dateStr];
  if (!isCover && dslot && dslot[role] && dslot[role] !== surgeonId && !rdDerivedOverridden(ctx, dateStr, role, dslot[role])) hard.push("derived-lock-held:" + dslot[role]);

  // Already holds the other role that day.
  // Prompt 43 (Faraz 12/3): a day cover holds NEITHER role of his day (asked with opts.dayCover - the day's primary or
  // its backup is holds-other-role), and the day's cover was never also its backup (holds-day-cover - see Prompt 44 below). Both were the
  // database's own checks on the row, so neither waits on backupDistinct.
  // Prompt 44 (Faraz 12/4, revision ae): the day's BACKUP may be its cover - the swap (the two trade places for the day part:
  // the primary backs the cover up in his hours). So a cover asked with opts.dayCover is holds-other-role for the day's primary
  // only. holds-day-cover stays for every other path - Generate, a trade, a claim, the publish preflight never make a swap -
  // except the two that do not make a new one: the scheduler's own pick in the day editor (opts.daySwap - the backup select
  // asks it for the draft's cover) and the swap standing on file (ctx.heldSchedule holds this backup with this cover).
  if (isCover) { if (entry && entry.primary === surgeonId) hard.push("holds-other-role"); }
  else {
    if (ctx.backupDistinct && entry && entry[other] === surgeonId) hard.push("holds-other-role");
    var standingSwap = !!(heldE && heldE.dayCover === surgeonId && heldE.backup === surgeonId && heldE.primary === (entry && entry.primary));
    if (role === "backup" && entry && entry.dayCover === surgeonId && !opts.daySwap && !standingSwap) hard.push("holds-day-cover");
  }

  if (hard.length && !opts.allHard) return blockedResult();   // allHard (11/2): on to caps, runs and the shape rules
  if (lockHolder) return hard.length ? blockedResult() : glossed({ ok: true, hard: hard, soft: soft, lockHolder: true }); // derived lock: caps/consecutive/patterns do not apply (allHard: blocked by his static layer, he stops here too)

  // --- counting helpers (the evaluated slot counts as held; assume-slots too) ---
  // Prompt 43 (Faraz 12/3): a day he COVERS is a primary day of his for every count below - the runs, the weekend
  // shapes and the weekend cap, the major-holiday limit (max-major-holidays), the window count, preferAlternate, the
  // lone-weekend-day partner test, the day-neighbour softs (the day part is primary call; only the monthly cap's and
  // the primary target's count take it as half - rdPrimaryShare).
  function holdsRole(d, r) {
    if (d === dateStr && r === role) return true;
    if (released(d, r)) return false; // S1: given up in the same trade - counted off him (opts.release)
    var e = sched[d];
    if (e && (e[r] === surgeonId || (r === "primary" && e.dayCover === surgeonId))) return true;
    if (assumeMap) { var a = assumeMap[d]; if (a && (a & RD_MASK[r])) return true; }
    return false;
  }
  function holdsAny(d) { return holdsRole(d, "primary") || holdsRole(d, "backup"); }
  // Prompt 37 (Faraz 11/22): the held days the schedule-SHAPE softs count - the any-role run, the rest between
  // stretches, back-to-back weekends. For a surgeon with eastFeed.backupFreeOnEastDays a day he holds as BACKUP ONLY on
  // one of his own East call days (rdBackupFreeOn) is not one of them: he is on call at East that day whatever Silvis
  // does, so that backup neither lengthens the run of his other days nor shortens their rest nor makes their weekend a
  // back-to-back one - his other days read exactly as they would without it. The evaluated slot itself always counts
  // (an East-day backup's own terms are dropped below). Everything else - the HARD run, the caps, the month counts,
  // the weekend-style test (a whole weekend with an East day in it is still his whole weekend) - reads holdsAny /
  // holdsRole as before. Without the switch this is holdsAny.
  var shapeFree = P.backupFreeOnEast === true;
  function holdsShape(d) { return holdsAny(d) && !(shapeFree && d !== dateStr && !holdsRole(d, "primary") && rdBackupFreeOn(P, d)); }

  // Monthly cap (9/22, Prompt 12 K): counts PRIMARY days only - distinct days of the
  // evaluated month on which he holds Silvis primary (schedule, assume-slots and
  // this slot) plus, for a countsEastDays cap, the days of his East PRIMARY weeks.
  // The check applies to a PRIMARY placement only: a backup placement never trips
  // monthly-cap or over-preferred-cap, and backup days never count. An explicit
  // backup cap (rules.backupCap, Philip) is the separate block below.
  // Prompt 32 (10/11): over the HARD cap (P.capPrimary) -> hard monthly-cap:N; else
  // over the SOFT limit (P.capPreferred - the group's 7 for a surgeon on the default)
  // -> soft over-preferred-cap:N at medium. The shape is unchanged; only buildContext's
  // reading of monthlyCap moved (null = the group default, "none" = no limit).
  // A numeric surgeonRules.<id>.monthlyTarget is a PRIMARY target (Prompt 12 J,
  // small items 9/22): its soft over/under-target term below measures the same
  // monthPrimary count as the cap and applies to a primary placement only - a
  // backup placement is never scored against it and backup days never count.
  var monthDays = rdMonthDays(info.month);
  var capApplies = role === "primary" && (P.capPrimary !== null || P.capPreferred !== null);
  var hasTarget = role === "primary" && typeof rules.monthlyTarget === "number";
  // Prompt 43 (Faraz 12/3, "half each"): a day with a day cover counts HALF for its primary and half for its cover
  // (rdPrimaryShare; an East primary-week day of a countsEastDays cap stays one whole day - he is on East call all of
  // it). The evaluated day: half when he is asked as its cover, or is the standing primary of a day that has one; one
  // whole day otherwise - a new primary takes the day whole, because the write that moves the primary drops the cover.
  // With no cover anywhere every share is 1 and the count is the old one, day for day.
  var monthPrimary = 0;
  if (capApplies || hasTarget) {
    for (var i = 0; i < monthDays.length; i++) {
      var md = monthDays[i];
      if (P.countsEastDays && P.eastPrimaryDays.has(md)) monthPrimary++;
      else if (holdsRole(md, "primary")) monthPrimary += md === dateStr ? (isCover || (entry && entry.dayCover && entry.primary === surgeonId) ? 0.5 : 1) : rdPrimaryShare(sched[md], surgeonId);
    }
  }
  if (capApplies) {
    if (P.capPrimary !== null && monthPrimary > P.capPrimary) hard.push("monthly-cap:" + P.capPrimary);
    else if (P.capPreferred !== null && monthPrimary > P.capPreferred) soft.push({ reason: "over-preferred-cap:" + P.capPreferred, weight: W.medium });
  }

  // Max consecutive days: the HARD limit counts PRIMARY days only (unless
  // groupRules.countBackupInConsecutive) on REAL calendar days; the days of one
  // holiday unit collapse to one day only for a surgeon who opted in
  // (surgeonRules.<id>.holidayUnitCountsAsOneDay - Khan; 9/22, Prompt 12 A).
  var countBackup = ctx.countBackupInConsecutive;
  var prevDay = rdAddDays(dateStr, -1), nextDay = rdAddDays(dateStr, 1); // computed once: the run walk and the day-neighbour softs below reuse them
  // Both runs through the evaluated day (held both ways; the slot itself and
  // assume-slots count) in ONE walk per direction: nHard = the run the hard limit
  // counts, nAny = the any-role run of the soft check below. The hard run is a
  // prefix of the any-role run (a counted day is a held day), so it stops at the
  // first held day that is not counted while the any-role walk goes on. An
  // isolated day (neither neighbour held) skips the walk - the common case.
  // Unit keys are tracked only for a surgeon who opted into the collapse.
  // Prompt 37: the any-role run ends at a backup he holds on his own East call day when his switch is on
  // (holdsShape) - the hard run reads on through it exactly as before, so the two are walked with a flag each.
  var wantHard = role === "primary" || countBackup;
  var wantAny = P.maxConsecAnyRole !== null && !!W.longRunPerDay;
  var nHard = 1, nAny = 1;
  if ((wantHard || wantAny) && (holdsAny(prevDay) || holdsAny(nextDay))) {
    var collapse = !!P.unitCollapse, keysH = null, keysA = null, ku;
    if (collapse) { ku = ctx.holidayByDay[dateStr]; var k0 = ku ? "H:" + ku.name + ":" + ku.days[0] : dateStr; keysH = {}; keysA = {}; keysH[k0] = true; keysA[k0] = true; }
    for (var dir = -1; dir <= 1; dir += 2) {
      var hardAlive = wantHard, anyAlive = true;
      for (var d1 = dir < 0 ? prevDay : nextDay, guard = 0; guard < 60 && (anyAlive || hardAlive) && holdsAny(d1); d1 = rdAddDays(d1, dir), guard++) {
        var k = null;
        if (collapse) { ku = ctx.holidayByDay[d1]; k = ku ? "H:" + ku.name + ":" + ku.days[0] : d1; }
        if (anyAlive && !holdsShape(d1)) anyAlive = false;
        if (anyAlive && (!collapse || !keysA[k])) { if (collapse) keysA[k] = true; nAny++; }
        if (hardAlive) {
          if (holdsRole(d1, "primary") || (countBackup && holdsRole(d1, "backup"))) { if (!collapse || !keysH[k]) { if (collapse) keysH[k] = true; nHard++; } }
          else hardAlive = false;
        }
      }
    }
  }
  if (wantHard && nHard > P.maxConsec) hard.push("max-consecutive:" + P.maxConsec);

  // Backup caps (Philip): days per month and weekends per month (a weekend counts once).
  var bc = rules.backupCap;
  if (role === "backup" && bc) {
    if (typeof bc.perMonthDays === "number") {
      var bcount = 0;
      for (var j = 0; j < monthDays.length; j++) if (holdsRole(monthDays[j], "backup")) bcount++;
      if (bcount > bc.perMonthDays) hard.push("backup-cap:" + bc.perMonthDays);
    }
    if (typeof bc.weekendsPerMonth === "number" && info.friday) {
      var wk = {}, wcount = 0;
      for (var q = 0; q < monthDays.length; q++) {
        var qi = rdInfo(monthDays[q]);
        if (qi.friday && holdsRole(qi.s, "backup") && !wk[qi.friday]) { wk[qi.friday] = true; wcount++; }
      }
      if (!wk[info.friday]) wcount++;
      if (wcount > bc.weekendsPerMonth) hard.push("backup-weekend-cap:" + bc.weekendsPerMonth);
    }
  }

  // Days per window week (Prompt 12 N, 9/22 evening): a SOFT target of PRIMARY days
  // in the Mon-Sun week (schedule + assume-slots + this slot); countsBackup true
  // counts either role and then applies to a backup placement too. A placement
  // that keeps her at or under the target (0 or 1 other primaries held when the
  // target is 2) is a bonus (-medium) - every day up to the target is wanted, not
  // just the first; a placement over it is a penalty (medium per day over). There
  // is NO hard window-week maximum or minimum (none of her rules are hard and
  // fast yet - Faraz 9/22 evening; the window itself is the hard rule, above).
  if (P.windowTarget !== null && (role === "primary" || P.windowCountsBackup)) {
    var wcnt = 0;
    for (var w = 0; w < 7; w++) {
      var wd = rdAddDays(info.monday, w);
      if (P.windowCountsBackup ? holdsAny(wd) : holdsRole(wd, "primary")) wcnt++;
    }
    if (wcnt <= P.windowTarget) soft.push({ reason: "window-week-below-target:" + P.windowTarget, weight: -W.medium });
    else soft.push({ reason: "window-week-over-target:" + P.windowTarget, weight: W.medium * (wcnt - P.windowTarget) });
  }

  // Prefer alternate days (Prompt 12 N, 9/22 evening): a primary whose day before or
  // after is the surgeon's own primary (schedule or assume-slots). Replaces the
  // pre-N handoff-partner soft; handoffPartnerRequired is a diagnostics flag now.
  if (P.preferAlternate && role === "primary" && (holdsRole(prevDay, "primary") || holdsRole(nextDay, "primary"))) {
    soft.push({ reason: "consecutive-primary", weight: W.medium });
  }

  // Max major holidays: at most N major units within any 12 calendar-month span,
  // measured between unit START months and symmetric (a later held unit blocks an
  // earlier date too). The same holiday next year is 12 months away and never
  // counts (Thanksgiving 11/26 -> 11/25 = 12, Christmas -> Christmas = 12);
  // Christmas -> next Thanksgiving is 11 and does.
  var hol = ctx.holidayByDay[dateStr] || null;
  if (P.maxMajor !== null && hol && hol.tier === "major") {
    var majors = 1, holMonth = rdMonthIndex(hol.days[0]);
    for (var u = 0; u < ctx.holidayUnitsAll.length; u++) {
      var unit = ctx.holidayUnitsAll[u];
      if (unit === hol || unit.tier !== "major") continue;
      if (Math.abs(rdMonthIndex(unit.days[0]) - holMonth) >= 12) continue;
      for (var ud = 0; ud < unit.days.length; ud++) if (holdsAny(unit.days[ud])) { majors++; break; }
    }
    if (majors > P.maxMajor) hard.push("max-major-holidays:" + P.maxMajor);
  }

  // Prompt 23 B2 (Faraz 9/30): noLoneWeekendDay - as PRIMARY his Saturday and Sunday come as a pair (Sat+Sun or
  // Fri+Sat+Sun). A Saturday or Sunday whose partner day he does not hold (schedule, assume-slots) is
  // 'lone-weekend-day'. Exempt: a holiday-unit day, a weekend whose partner day a holiday unit takes (the weekend is
  // cut - the unit is no weekend unit), and a day his own dated row / offer covers (rowAvail: a shape rule of his own,
  // the weekday-pattern family, W).
  if (role === "primary" && P.noLoneWeekend && !hol && !st.rowAvail && (info.wd === "Sat" || info.wd === "Sun")) {
    var partnerDay = info.wd === "Sat" ? nextDay : prevDay;
    if (!ctx.holidayByDay[partnerDay] && !holdsRole(partnerDay, "primary")) hard.push("lone-weekend-day:" + info.wd);
  }

  if (hard.length) return blockedResult();

  // --- schedule-shape soft penalties ---
  // Prompt 37 (Faraz 11/22): on his own East call day a BACKUP of a surgeon with eastFeed.backupFreeOnEastDays carries
  // none of the five shape softs below - backup-after-primary, long-run, short-rest, back-to-back-weekend,
  // pattern-mismatch (rdBackupFreeOn). And the other way round: when his OTHER days are judged, such a backup is not
  // counted in their any-role run (the walk above), their rest between stretches or their back-to-back test
  // (holdsShape) - he is on call at East that day whatever Silvis does. The weekend-style test below still reads it
  // as held (a whole weekend with an East day in it is his whole weekend). Every hard rule above stands, a primary
  // is never exempt, and his other softs are untouched - his own rows, the offers terms, and three terms nobody's
  // data puts on a backup today: the weekend cap (it reaches a backup only when weekendCap.roles lists backup),
  // weekend-backup (primaryContribution "weekends") and the unit's weekendBlockPenalty.
  var eastFree = role === "backup" && rdBackupFreeOn(P, dateStr);
  if (!eastFree && role === "backup" && W.backupAfterPrimary && holdsRole(prevDay, "primary")) soft.push({ reason: "backup-after-primary", weight: W.backupAfterPrimary });

  // 9/22 (Prompt 12 A): the any-role run (primary OR backup held, the evaluated
  // slot and assume-slots included, real days unless he opted in) beyond the
  // surgeon's SOFT limit. Backup is standby, so this is a penalty that grows per
  // day, never a block; no maxConsecutiveAnyRole -> no check (no group default).
  if (!eastFree && wantAny && nAny > P.maxConsecAnyRole) soft.push({ reason: "long-run:" + nAny, weight: W.longRunPerDay * (nAny - P.maxConsecAnyRole) });

  // Faraz 10/18 (Acton's rest preference): restBetweenStretches - see the header. The stretch [rsLo, rsHi] through the
  // evaluated day is grown from it until nothing joins: the held day next to either end (days in a row), a held day
  // that a held day of the stretch links to (rdRestLinks: its weekend unit, its holiday unit), and every held day between
  // rsLo and rsHi belongs to it (so its links count too - a unit whose days are not consecutive spans a held day between
  // them). Only the stretch's first day reads the rest before it and only its last day the rest after it; a side is short
  // when he holds a day 2 .. minDaysOff days beyond the end (1 .. minDaysOff - 1 days off) - nothing links that day to
  // the stretch, so it ends another one.
  // (Prompt 37: a backup he holds on his own East call day, switch on, is no held day here - holdsShape.)
  var RB = P.restBetween;
  if (!eastFree && RB && RB.weight && RB.minDaysOff > 1) {
    var rsLo = dateStr, rsHi = dateStr, rsRead = Object.create(null), x;
    for (var rg = 0; rg < 60; rg++) {
      var nLo = holdsShape(rdAddDays(rsLo, -1)) ? rdAddDays(rsLo, -1) : null, nHi = holdsShape(rdAddDays(rsHi, 1)) ? rdAddDays(rsHi, 1) : null;
      for (x = rsLo; x <= rsHi; x = rdAddDays(x, 1)) {
        if (rsRead[x] || !holdsShape(x)) continue;
        rsRead[x] = true;
        var rsL = rdRestLinks(ctx, x);
        // a held day between two held days of a unit whose days are not consecutive joins them (the same from both sides)
        for (var gu = 0, gUnits = ctx.holidayUnitsGapped || []; gu < gUnits.length; gu++) {
          var gD = gUnits[gu].days, gB = false, gA = false;
          if (!(gD[0] < x && x < gD[gD.length - 1]) || gD.indexOf(x) >= 0) continue;
          for (var gj = 0; gj < gD.length; gj++) if (holdsShape(gD[gj])) { if (gD[gj] < x) gB = true; else gA = true; }
          if (gB && gA) rsL = rsL.concat(gD);
        }
        for (var li = 0; li < rsL.length; li++) {
          var y = rsL[li];
          if ((y < rsLo && (nLo === null || y < nLo)) || (y > rsHi && (nHi === null || y > nHi))) { if (holdsShape(y)) { if (y < rsLo) nLo = y; else nHi = y; } }
        }
      }
      if (!nLo && !nHi) break;
      if (nLo) rsLo = nLo;
      if (nHi) rsHi = nHi;
    }
    var rsOff = null, rsWeight = 0, k2;
    if (rsLo === dateStr) for (k2 = 2; k2 <= RB.minDaysOff; k2++) if (holdsShape(rdAddDays(rsLo, -k2))) { rsOff = k2 - 1; rsWeight += RB.weight * (RB.minDaysOff - rsOff); break; }
    if (rsHi === dateStr) for (k2 = 2; k2 <= RB.minDaysOff; k2++) if (holdsShape(rdAddDays(rsHi, k2))) { if (rsOff === null || k2 - 1 < rsOff) rsOff = k2 - 1; rsWeight += RB.weight * (RB.minDaysOff - (k2 - 1)); break; }
    if (rsOff !== null) soft.push({ reason: "short-rest:" + rsOff, weight: rsWeight });
  }

  if (info.friday) {
    var b2b = false;
    for (var s = -7; s <= 7 && !b2b; s += 14) for (var t = 0; t < 3; t++) if (holdsShape(rdAddDays(info.friday, s + t))) { b2b = true; break; }
    if (b2b && W.backToBackWeekend && !eastFree) soft.push({ reason: "back-to-back-weekend", weight: W.backToBackWeekend });

    // Prompt 23 B2: a standaloneFriday surgeon's PRIMARY shapes are {Fri}, {Sat, Sun} and {Fri, Sat, Sun} - those
    // are no mismatch whatever his weekendStyle (which keeps governing his backup weekends).
    var sfShape = role === "primary" && P.standaloneFriday;
    if (!eastFree && !opts.skipPatternSoft && !opts.asBlockMember && (P.weekendStyle || sfShape) && W.patternMismatch) {
      var fri = info.friday, sat = rdAddDays(fri, 1), sun = rdAddDays(fri, 2);
      var mismatch = false;
      if (sfShape) {
        // a weekend a holiday unit cuts is no whole weekend: whatever he holds of the rest is his shape (no mismatch)
        var hF = holdsRole(fri, role), hS = holdsRole(sat, role), hU = holdsRole(sun, role);
        var cutWk = !!(ctx.holidayByDay[fri] || ctx.holidayByDay[sat] || ctx.holidayByDay[sun]);
        mismatch = !cutWk && !((hF && !hS && !hU) || (!hF && hS && hU) || (hF && hS && hU));
      } else if (P.weekendStyle === "block") {
        var others = [fri, sat, sun].filter(function (x) { return x !== dateStr; });
        mismatch = !(holdsRole(others[0], role) && holdsRole(others[1], role));
      } else if (P.weekendStyle === "split") {
        mismatch = info.wd === "Sat" ? (holdsRole(fri, role) || holdsRole(sun, role)) : holdsRole(sat, role);
      }
      if (mismatch) soft.push({ reason: "pattern-mismatch:" + (sfShape ? "standalone-friday" : P.weekendStyle), weight: W.patternMismatch });
    }

    // Prompt 12 L (9/22): primaryContribution "weekends". Per-day view, used by the
    // candidate score, single-day fills, repair and smoothing: a primary counts as
    // his contribution only as a member of a full Fri+Sat+Sun block (so a move that
    // breaks the block loses the bonus), a weekend backup is discouraged on any
    // weekend day. weekendUnitPatterns evaluates with skipPatternSoft and adds its
    // own unit-level term instead - exactly one of the two applies anywhere.
    // Holiday units are NOT weekend units (review 9/22): no term on a holiday-unit
    // day (the holiday fill ranks by soft sums; anyone may back up a holiday), and no
    // block bonus when a unit pre-empts any day of this weekend - the enumerator's
    // 'full' is three present non-holiday days, so the per-day view equals the unit
    // view even though genHoldsFullBlock ignores the pre-emption. A non-holiday day
    // of a reduced weekend still carries weekend-backup (reduced patterns do too).
    if (!opts.skipPatternSoft && P.contribution === "weekends" && W.weekendContribution && !hol) {
      var wkWhole = !ctx.holidayByDay[info.friday] && !ctx.holidayByDay[rdAddDays(info.friday, 1)] && !ctx.holidayByDay[rdAddDays(info.friday, 2)];
      if (role === "primary" && opts.asBlockMember && wkWhole) soft.push({ reason: "weekend-primary", weight: -W.weekendContribution });
      else if (role === "backup") soft.push({ reason: "weekend-backup", weight: W.weekendContribution });
    }
  }

  // Prompt 23 B1 (Faraz 9/30): primaryContribution "weekdays" - the mirror of "weekends". A PRIMARY on a weekday
  // (outside groupRules.weekendUnit.days: Mon-Thu) or on a STANDALONE Friday (he holds neither its Saturday nor its
  // Sunday as primary - schedule or assume-slots) earns 'weekday-primary' at -weights.weekendContribution. No
  // weekend-block bonus, no backup term. Never on a holiday-unit day; skipped under skipPatternSoft
  // (weekendUnitPatterns carries the unit-level term for a Friday held alone instead).
  if (!opts.skipPatternSoft && P.contribution === "weekdays" && W.weekendContribution && role === "primary" && !hol) {
    var aloneFri = info.wd === "Fri" && rdIsWeekendDay(ctx, info) && !holdsRole(nextDay, "primary") && !holdsRole(rdAddDays(dateStr, 2), "primary");
    if (!rdIsWeekendDay(ctx, info) || aloneFri) soft.push({ reason: "weekday-primary", weight: -W.weekendContribution });
  }

  // Prompt 23 B3 (Faraz 9/30): weekendCap - at most perMonth weekends a month (soft). The weekend of this day counts
  // once, in its SATURDAY's month; its counted days are weekendCap.days (default Sat + Sun: a standalone Friday is a
  // weekday). It counts when he holds a role in weekendCap.roles on a counted day, or - countsEast - is East-busy on
  // one (rdEastBusyOn). The term rides on the FIRST counted day of the weekend he holds (so a Sat+Sun pair pays once),
  // only when the East data do not already count the weekend (the placement then adds nothing).
  // Prompt 23 review (10/1): `weight` per weekend past perMonth - never weight x (count - perMonth) on every weekend of
  // the month (a finished schedule summed that past "weight per weekend over"). A NEW weekend (not on ctx.schedule yet:
  // the generator's candidates, the unit patterns, a claim) is the one being added, so it pays when the month then
  // counts more than perMonth - exactly what adding it costs. A weekend he already HOLDS pays when it is past perMonth in
  // the month's order: East-counted weekends first (fixed facts), then his locked weekends (facts the generator never
  // scores), then the rest by date - so the terms over a finished schedule add up to weight x (count - perMonth)
  // whenever the East data alone stay within the cap (weight per Silvis weekend when they do not).
  var wcap = P.weekendCap;
  if (wcap && info.friday && wcap.roles.indexOf(role) >= 0 && wcap.days.indexOf(info.wd) >= 0) {
    var wkFri = info.friday, wkSat = rdAddDays(wkFri, 1);
    var holdsCounted = function (d) { for (var r = 0; r < wcap.roles.length; r++) if (holdsRole(d, wcap.roles[r])) return true; return false; };
    var countedDaysOf = function (friStr) { return [friStr, rdAddDays(friStr, 1), rdAddDays(friStr, 2)].filter(function (d) { return wcap.days.indexOf(rdInfo(d).wd) >= 0; }); };
    // held on ctx.schedule itself (not the evaluated slot, not assume-slots); lockedOn: such a held day carries his lock
    var schedHolds = function (d) { var e = sched[d]; if (!e) return false; for (var r = 0; r < wcap.roles.length; r++) if (!released(d, wcap.roles[r]) && (e[wcap.roles[r]] === surgeonId || (wcap.roles[r] === "primary" && e.dayCover === surgeonId))) return true; return false; }; // Prompt 43: a day he covers is a primary day of his; S1: a slot he gives up in the same trade is not held
    var lockedOn = function (d) { var e = sched[d]; if (!e) return false; for (var r = 0; r < wcap.roles.length; r++) if (!released(d, wcap.roles[r]) && e[wcap.roles[r]] === surgeonId && e[wcap.roles[r] + "Locked"]) return true; return false; };
    var thisDays = countedDaysOf(wkFri), carrier = null;
    for (var cd = 0; cd < thisDays.length && !carrier; cd++) if (holdsCounted(thisDays[cd])) carrier = thisDays[cd];
    // Review 2 (10/1): a CANDIDATE (the evaluated slot is not his on ctx.schedule) whose weekend already counts through a
    // day he holds there - a Saturday beside his locked lone Sunday - adds no weekend: its marginal cost is 0 (it used to
    // take the held reading and pay weight while the month's count did not move).
    var wkCandidate = !(sched[dateStr] && (isCover ? sched[dateStr].dayCover === surgeonId : sched[dateStr][role] === surgeonId)); // Prompt 43: a day cover's own slot is the row's dayCover
    var wkAlready = wkCandidate && thisDays.some(schedHolds);
    if (carrier === dateStr && !wkAlready && !rdWeekendEastCounted(ctx, P, wkFri)) {
      var wkMonth = wkSat.slice(0, 7), wkCount = 0, wkAhead = 0;
      var wkHeld = thisDays.some(schedHolds);                       // on the schedule already (a finished / held reading)
      var wkClass = thisDays.some(lockedOn) ? 1 : 2;                // 0 East, 1 locked Silvis, 2 other Silvis
      rdMonthDays(wkMonth).forEach(function (d) {
        if (rdInfo(d).wd !== "Sat") return;
        var f = rdAddDays(d, -1);
        if (f === wkFri) { wkCount++; return; }
        var cls = rdWeekendEastCounted(ctx, P, f) ? 0 : (countedDaysOf(f).some(holdsCounted) ? (countedDaysOf(f).some(lockedOn) ? 1 : 2) : -1);
        if (cls < 0) return;
        wkCount++;
        if (cls < wkClass || (cls === wkClass && f < wkFri)) wkAhead++;
      });
      var wkPast = wkHeld ? wkAhead + 1 > wcap.perMonth : wkCount > wcap.perMonth;
      if (wkPast && wcap.weight) soft.push({ reason: "weekend-cap:" + wcap.perMonth, weight: wcap.weight });
    }
  }

  // Numeric monthly target = PRIMARY days only (see the cap block above).
  if (hasTarget) {
    if (monthPrimary > rules.monthlyTarget) soft.push({ reason: "over-target:" + (monthPrimary - rules.monthlyTarget), weight: W.low * (monthPrimary - rules.monthlyTarget) });
    else if (monthPrimary < rules.monthlyTarget) soft.push({ reason: "under-target", weight: W.preferred });
  }

  if (importHolder) return glossed({ ok: true, hard: hard, soft: soft, lockHolder: true, conflicts: [] });
  return glossed({ ok: true, hard: hard, soft: soft });
}

/* ---------------------------------------------------------- weekends */

function rdSoftSum(r) { var s = 0; for (var k = 0; k < r.soft.length; k++) s += r.soft[k].weight; return s; }

// weekendUnitPatterns(ctx, fridayStr, role = 'primary', daysPresent = null)
//   -> [{ kind:'block'|'split'|'daily'|'friday' (Prompt 23 B2), members:{fri,sat,sun}, penalty, fallback, surgeons }]
// sorted by penalty. daysPresent (array of date strings) restricts the unit to
// the days a holiday unit did not pre-empt; a reduced unit offers block(remaining)
// and daily only. Block members are evaluated with asBlockMember only for a full
// three-day block. Style mismatches add weights.patternMismatch once per surgeon.
// Prompt 12 N (9/22 evening): a surgeon with surgeonRules.<id>.weekendBlockPenalty
// is still offered in a multi-day block (present.length > 1) and in a split, but
// each such membership adds that weight; weekendStyle "daily" means a standalone
// weekend day is the normal pattern (memberPen 0). "saturday-only" (older blobs)
// keeps its meaning: Saturday member of a split / daily only, never a block.
// Prompt 12 L (9/22): a surgeon with surgeonRules.<id>.primaryContribution
// "weekends" earns -weights.weekendContribution ONCE on a FULL three-day
// primary block he holds, and every pattern membership of his in a BACKUP
// enumeration (block, split X or Y, daily) costs +weekendContribution once per
// surgeon. Members are evaluated with skipPatternSoft, so eligibility()'s
// per-day weekend-primary / weekend-backup softs are off in here: the unit-level
// term is the only one a pattern carries (no double count). Reduced blocks,
// splits and daily days earn no primary bonus (the block must be whole).
// Prompt 23 (Faraz 9/30), primary enumerations only:
//   B1 "weekdays": -weights.weekendContribution ONCE on a pattern whose Friday the
//      surgeon holds without its Saturday and Sunday (a standalone Friday is a
//      weekday primary; eligibility()'s per-day weekday-primary is off in here).
//   B2 standaloneFriday: for a FULL unit the 'friday' kind - X alone on the Friday,
//      the Saturday + Sunday as their own reduced unit (a block of two by one
//      surgeon Y, or two daily days with weights.patternDaily) - is offered when X
//      or the block-of-two holder carries the key. X's Friday costs nothing for a
//      key holder (the Sarkar-Friday reading: a standalone day is his normal
//      pattern) and his weekendStyle's daily member penalty otherwise; the
//      Sat-Sun block of two is no mismatch for a key holder only - anyone else
//      pays weights.patternMismatch once, a block-style holder included (review
//      10/1: the weekend is whole, so his style wants the Friday too - the
//      per-day check and genStyleMismatch read it so; a holiday-CUT Sat-Sun is
//      the case where a block-style holder's two days are his whole block);
//      + weekendBlockPenalty. The daily enumeration
//      skips the shapes the 'friday' kind covers. A key holder's primary shapes
//      {Fri}, {Sat, Sun}, {Fri, Sat, Sun} carry no style mismatch; any other
//      membership of his (a split side, a daily Sat / Sun) costs one.
//   B2 noLoneWeekendDay: a lone Saturday / Sunday is the hard lone-weekend-day in
//      eligibility(); a surgeon blocked solo ONLY by it stays a daily candidate,
//      so a daily shape where he holds the pair is still enumerated (and judged
//      with the pair assumed).
function weekendUnitPatterns(ctx, fridayStr, role, daysPresent) {
  role = role || "primary";
  if (rdWeekday(fridayStr) !== "Fri") throw new Error("weekendUnitPatterns: " + fridayStr + " is not a Friday");
  var W = ctx.weights;
  var fri = fridayStr, sat = rdAddDays(fri, 1), sun = rdAddDays(fri, 2);
  var all = [fri, sat, sun];
  var present = daysPresent ? all.filter(function (d) { return daysPresent.indexOf(d) >= 0; }) : all;
  if (!present.length) return [];
  var full = present.length === 3;
  var ids = ctx.activeIds;
  var out = [];

  function members(map) { return { fri: map[fri] || null, sat: map[sat] || null, sun: map[sun] || null }; }
  function styleOf(id) { return ctx.per[id].weekendStyle; }
  function assumeFor(days, skip) { return days.filter(function (d) { return d !== skip; }).map(function (d) { return { date: d, role: role }; }); }
  // L: the unit-level weekend-contribution term. Backup: +weekendContribution per
  // membership of a "weekends" surgeon in any pattern; primary: the block loop
  // subtracts it for a full block (blockBonus).
  function contrib(id) { return ctx.per[id].contribution === "weekends" && W.weekendContribution ? W.weekendContribution : 0; }
  function backupPen(id) { return role === "backup" ? contrib(id) : 0; }
  // Prompt 23 B1: the unit-level weekday term - the pattern's Friday holder is a "weekdays" surgeon who holds neither
  // the Saturday nor the Sunday (in the pattern, or - a day the unit does not carry - on the schedule).
  function heldBy(map, d, id) { return map[d] === id || (present.indexOf(d) < 0 && !!ctx.schedule[d] && ctx.schedule[d][role] === id); }
  function wkdayBonus(map) {
    var f = map[fri];
    if (role !== "primary" || !f || !W.weekendContribution || ctx.per[f].contribution !== "weekdays") return 0;
    return heldBy(map, sat, f) || heldBy(map, sun, f) ? 0 : W.weekendContribution;
  }
  // Prompt 23 B2: standaloneFriday is a PRIMARY shape key; noLoneWeekendDay alone may block a surgeon solo on Sat / Sun.
  function sfOf(id) { return role === "primary" && ctx.per[id].standaloneFriday; }
  // Prompt 37 (Faraz 11/22): a BACKUP membership whose every day is an East call day of a surgeon with
  // eastFeed.backupFreeOnEastDays carries no weekend-style term (rdBackupFreeOn; eligibility() drops the per-day shape
  // softs for those days itself). A membership with a day that is not one keeps its term.
  function eastFreeAll(id, daysHeld) {
    if (role !== "backup" || !daysHeld.length) return false;
    for (var i = 0; i < daysHeld.length; i++) if (!rdBackupFreeOn(ctx.per[id], daysHeld[i])) return false;
    return true;
  }
  function loneOnly(r) { return !r.ok && r.hard.length > 0 && r.hard.every(function (h) { return h.indexOf("lone-weekend-day:") === 0; }); }
  var sfLive = full && role === "primary" && ids.some(function (id) { return ctx.per[id].standaloneFriday; });

  // Solo eligibility per surgeon per day (daily / split-Sat members).
  var solo = {};
  ids.forEach(function (id) {
    solo[id] = {};
    present.forEach(function (d) { solo[id][d] = eligibility(ctx, d, role, id, { skipPatternSoft: true }); });
  });

  // Block: one surgeon on every present day.
  ids.forEach(function (id) {
    var style = styleOf(id);
    if (style === "saturday-only" && !(present.length === 1 && present[0] === sat)) return;
    var pen = 0, map = {};
    for (var k = 0; k < present.length; k++) {
      var r = eligibility(ctx, present[k], role, id, { asBlockMember: full, assume: assumeFor(present, present[k]), skipPatternSoft: true });
      if (!r.ok) return;
      pen += rdSoftSum(r);
      map[present[k]] = id;
    }
    if (!sfOf(id) && (present.length > 1 ? style !== "block" : style === "block") && !eastFreeAll(id, present)) pen += W.patternMismatch; // B2: every block of the present days is a legal shape for a key holder; Prompt 37: no style term on East call days (backup)
    if (present.length > 1) pen += ctx.per[id].blockPenalty; // N: a multi-day block for a weekendBlockPenalty surgeon (0 for everyone else)
    if (role === "primary" && full) pen -= contrib(id);        // L: his full primary block is the contribution (bonus once per block)
    pen += backupPen(id);                                       // L: him as the weekend backup block (penalty once)
    pen -= wkdayBonus(map);                                     // B1: a reduced unit's lone Friday is a weekday primary
    out.push({ kind: "block", members: members(map), penalty: pen, fallback: false, surgeons: [id] });
  });

  // Split: X on Fri+Sun, Y on Sat (full units only).
  if (full) {
    ids.forEach(function (x) {
      var sx = styleOf(x);
      if (sx === "saturday-only") return;
      var rf = eligibility(ctx, fri, role, x, { assume: [{ date: sun, role: role }], skipPatternSoft: true });
      if (!rf.ok) return;
      var rs = eligibility(ctx, sun, role, x, { assume: [{ date: fri, role: role }], skipPatternSoft: true });
      if (!rs.ok) return;
      var penX = rdSoftSum(rf) + rdSoftSum(rs) + ((sx === "split" && !sfOf(x)) || eastFreeAll(x, [fri, sun]) ? 0 : W.patternMismatch) + ctx.per[x].blockPenalty + backupPen(x); // N: split membership carries the surgeon's weekendBlockPenalty; L: a backup split membership carries his contribution penalty; B2: Fri+Sun is no shape of a key holder
      ids.forEach(function (y) {
        if (y === x || !solo[y][sat].ok) return;
        var sy = styleOf(y);
        var pen = penX + rdSoftSum(solo[y][sat]) + (((sy === "split" || sy === "saturday-only") && !sfOf(y)) || eastFreeAll(y, [sat]) ? 0 : W.patternMismatch) + ctx.per[y].blockPenalty + backupPen(y);
        var map = {}; map[fri] = x; map[sun] = x; map[sat] = y;
        out.push({ kind: "split", members: members(map), penalty: pen, fallback: false, surgeons: [x, y] });
      });
    });
  }

  // Daily member penalty (also the 'friday' kind's): a standalone day is the normal pattern for "daily" / no style;
  // B2: for a standaloneFriday key holder the Friday is (his lone Sat / Sun is not).
  function memberPen(id, d) {
    if (eastFreeAll(id, [d])) return 0; // Prompt 37: a backup on his own East call day carries no style term
    if (sfOf(id)) return d === fri ? 0 : W.patternMismatch;
    var s = styleOf(id);
    if (s === "block") return W.patternMismatch;
    if (s === "split" || s === "saturday-only") return d === sat ? 0 : W.patternMismatch;
    return 0; // "daily" (N) and no style: a standalone day is the normal pattern
  }

  // Prompt 23 B2: the 'friday' kind (full primary units with a standaloneFriday surgeon on the roster).
  if (sfLive) {
    var subs = []; // the Saturday-Sunday as its own reduced unit: { sat, sun, pen, surgeons, fallback, pairKey }
    ids.forEach(function (y) { // a block of two
      var sy = styleOf(y);
      if (sy === "saturday-only") return;
      var r1 = eligibility(ctx, sat, role, y, { assume: [{ date: sun, role: role }], skipPatternSoft: true });
      if (!r1.ok) return;
      var r2 = eligibility(ctx, sun, role, y, { assume: [{ date: sat, role: role }], skipPatternSoft: true });
      if (!r2.ok) return;
      // Prompt 23 review (10/1): only the key holder's pair is free - a block-style holder pays the mismatch too (the
      // weekend is whole, so his style wants the Friday as well: per-day eligibility and genStyleMismatch say the same)
      subs.push({ sat: y, sun: y, pen: rdSoftSum(r1) + rdSoftSum(r2) + (sfOf(y) ? 0 : W.patternMismatch) + ctx.per[y].blockPenalty, surgeons: [y], fallback: false, pairKey: sfOf(y) });
    });
    ids.forEach(function (y) { // two daily days
      if (!solo[y][sat].ok) return;
      ids.forEach(function (z) {
        if (z === y || !solo[z][sun].ok || styleOf(z) === "saturday-only") return;
        subs.push({ sat: y, sun: z, pen: W.patternDaily + rdSoftSum(solo[y][sat]) + memberPen(y, sat) + rdSoftSum(solo[z][sun]) + memberPen(z, sun), surgeons: [y, z], fallback: true, pairKey: false });
      });
    });
    ids.forEach(function (x) { // the Friday alone
      var rx = solo[x][fri];
      if (!rx.ok || styleOf(x) === "saturday-only") return;
      var xsf = sfOf(x), penX = rdSoftSum(rx) + memberPen(x, fri);
      subs.forEach(function (sp) {
        if (sp.surgeons.indexOf(x) >= 0 || !(xsf || sp.pairKey)) return;
        var map = {}; map[fri] = x; map[sat] = sp.sat; map[sun] = sp.sun;
        out.push({ kind: "friday", members: members(map), penalty: penX + sp.pen - wkdayBonus(map), fallback: sp.fallback, surgeons: [x].concat(sp.surgeons) });
      });
    });
  }

  // Daily: independent days (fallback). Shapes already covered by block/split (and B2's 'friday' kind) are skipped.
  // B2: a surgeon blocked solo only by lone-weekend-day stays a candidate (a repeat re-judges him with the pair assumed).
  var cands = present.map(function (d) { return ids.filter(function (id) { return solo[id][d].ok || loneOnly(solo[id][d]); }); });
  (function rec(idx, map, chosen) {
    if (idx === present.length) {
      var distinct = chosen.filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (present.length > 1 && distinct.length === 1) return;                    // == block
      if (full && distinct.length === 2 && chosen[0] === chosen[2]) return;        // == split
      if (sfLive && chosen[0] !== chosen[1] && chosen[0] !== chosen[2] && (sfOf(chosen[0]) || (chosen[1] === chosen[2] && sfOf(chosen[1])))) return; // == friday (B2)
      var pen = W.patternDaily;
      for (var k = 0; k < present.length; k++) {
        var d = present[k], id = chosen[k];
        var repeats = chosen.filter(function (c) { return c === id; }).length > 1;
        var r = repeats
          ? eligibility(ctx, d, role, id, { assume: present.filter(function (x, i) { return x !== d && chosen[i] === id; }).map(function (x) { return { date: x, role: role }; }), skipPatternSoft: true })
          : solo[id][d];
        if (!r.ok) return;
        pen += rdSoftSum(r) + memberPen(id, d);
      }
      for (var c2 = 0; c2 < distinct.length; c2++) pen += backupPen(distinct[c2]); // L: once per surgeon, however many days he holds
      pen -= wkdayBonus(map);                                                        // B1
      out.push({ kind: "daily", members: members(map), penalty: pen, fallback: true, surgeons: distinct });
      return;
    }
    var d0 = present[idx];
    for (var c = 0; c < cands[idx].length; c++) {
      var id0 = cands[idx][c];
      if (styleOf(id0) === "saturday-only" && d0 !== sat) continue;
      map[d0] = id0; chosen.push(id0);
      rec(idx + 1, map, chosen);
      chosen.pop(); delete map[d0];
    }
  })(0, {}, []);

  out.sort(function (a, b) { return a.penalty - b.penalty; });
  return out;
}

/* ---------------------------------------------------------- holidays */

function isHolidayDay(ctx, dateStr) { return ctx.holidayByDay[dateStr] || null; }

// Units with ANY day inside [startDate, endDate], across all year keys, sorted.
function holidayUnits(ctx, startDate, endDate) {
  return ctx.holidayUnitsAll.filter(function (u) {
    for (var k = 0; k < u.days.length; k++) if (u.days[k] >= startDate && u.days[k] <= endDate) return true;
    return false;
  });
}

// Surgeon ids eligible for EVERY day of the unit in that role (the other unit
// days are assumed held, so caps and consecutive runs see the whole unit). A
// locked holder on any unit day is the only candidate for that role.
function holidayUnitCandidates(ctx, unit, role) {
  role = role || "primary";
  return ctx.activeIds.filter(function (id) {
    for (var k = 0; k < unit.days.length; k++) {
      var d = unit.days[k];
      var r = eligibility(ctx, d, role, id, { assume: unit.days.filter(function (x) { return x !== d; }).map(function (x) { return { date: x, role: role }; }) });
      if (!r.ok) return false;
    }
    return true;
  });
}

/* ----------------------------------------------------------- tallies */

// runThrough(ctx, surgeonId, day, anyRole) -> the length of the run of counted
// days through `day` (inclusive) in ctx.schedule, walked both ways across month
// and range edges (guard 400 days each way), or 0 when `day` is not counted.
// Counted = primary (plus backup when groupRules.countBackupInConsecutive), or
// either role when anyRole. REAL days; the days of one holiday unit collapse to
// one only for a surgeon who opted in (holidayUnitCountsAsOneDay). The same
// walk helpers.js ttRunThrough does for the Totals view (review 9/22, item A).
// Prompt 43 (12/3): a day he COVERS (the row's dayCover) is a primary day of the run - a whole day of it, like the
// primary's own (he is on primary call that day; only the COUNTS take a split day as half).
function rdRunThrough(ctx, surgeonId, day, anyRole) {
  var sched = ctx.schedule, P = ctx.per[surgeonId];
  var collapse = !!(P && P.unitCollapse), countBackup = !!ctx.countBackupInConsecutive;
  function counts(d) { var e = sched[d]; if (!e) return false; if (rdOnPrimary(e, surgeonId)) return true; return e.backup === surgeonId && (anyRole || countBackup); }
  if (!counts(day)) return 0;
  function keyOf(d) { var u = collapse ? ctx.holidayByDay[d] : null; return u ? "H:" + u.name + ":" + u.days[0] : d; }
  var keys = {}, n = 1, d, g, k;
  keys[keyOf(day)] = true;
  for (d = rdAddDays(day, -1), g = 0; g < 400 && counts(d); d = rdAddDays(d, -1), g++) { k = keyOf(d); if (!keys[k]) { keys[k] = true; n++; } }
  for (d = rdAddDays(day, 1), g = 0; g < 400 && counts(d); d = rdAddDays(d, 1), g++) { k = keyOf(d); if (!keys[k]) { keys[k] = true; n++; } }
  return n;
}

// talliesFor(ctx, surgeonId, 'YYYY-MM') -> { primary, backup, total, weekendDays,
// majorHolidays, minorHolidays, maxConsecutive, maxConsecutiveAnyRole } read live
// from ctx.schedule. The counts are month-scoped; the two run measures are the
// longest runs TOUCHING the month, each followed across the month edges (a run
// 12/30 -> 1/1 reads 3 in December and in January - review 9/22, item A).
// maxConsecutive = the run the HARD limit counts (primary-only unless
// countBackupInConsecutive); maxConsecutiveAnyRole = primary or backup (the
// SOFT limit's measure). Both are REAL day counts; the days of a holiday unit
// collapse to one only for a surgeon who opted in (holidayUnitCountsAsOneDay -
// 9/22, Prompt 12 A).
// Prompt 43 (Faraz 12/3, "half each"): a day with a day cover is HALF a primary day for its primary and half for its
// cover - primary, total and weekendDays add 0.5 for each of the two (a day he also holds as backup stays one whole
// day of total); the cover holds the day's holiday unit like any holder, and both runs count the day whole for both
// (rdRunThrough). With no cover in the month every figure is the whole-day count it always was.
function talliesFor(ctx, surgeonId, month) {
  var days = rdMonthDays(month), sched = ctx.schedule;
  var t = { primary: 0, backup: 0, total: 0, weekendDays: 0, majorHolidays: 0, minorHolidays: 0, maxConsecutive: 0, maxConsecutiveAnyRole: 0 };
  var units = {}, prevIn = false, prevAny = false;
  var countBackup = !!ctx.countBackupInConsecutive;
  for (var i = 0; i < days.length; i++) {
    var d = days[i], e = sched[d], info = rdInfo(d);
    var isP = rdOnPrimary(e, surgeonId), isB = !!(e && e.backup === surgeonId);
    var share = isP ? rdPrimaryShare(e, surgeonId) : 0, dayShare = isB ? 1 : share;
    if (isP) t.primary += share;
    if (isB) t.backup++;
    if (isP || isB) {
      t.total += dayShare;
      if (rdIsWeekendDay(ctx, info)) t.weekendDays += dayShare;
      var u = ctx.holidayByDay[d];
      if (u) { var uk = u.name + ":" + u.days[0]; if (!units[uk]) { units[uk] = true; if (u.tier === "major") t.majorHolidays++; else t.minorHolidays++; } }
    }
    // measure each run once, from its first counted day inside the month (the walk reaches back before it)
    var inRun = isP || (countBackup && isB), anyRun = isP || isB;
    if (inRun && !prevIn) { var n = rdRunThrough(ctx, surgeonId, d, false); if (n > t.maxConsecutive) t.maxConsecutive = n; }
    if (anyRun && !prevAny) { var na = rdRunThrough(ctx, surgeonId, d, true); if (na > t.maxConsecutiveAnyRole) t.maxConsecutiveAnyRole = na; }
    prevIn = inRun; prevAny = anyRun;
  }
  return t;
}

// monthlyCapFor(ctx, surgeonId) -> { primary: number|null, preferred: number|null, total }
// 9/22 (Prompt 12 K): the cap is on PRIMARY days per month. 'total' is kept equal
// to 'primary' for ONE release so a UI caller mid-edit does not break; new code
// reads .primary. Remove 'total' with the next release.
// Prompt 32 (10/11): primary = the HARD cap, preferred = the SOFT limit, each as
// buildContext resolved it (a surgeon on the group default - no key or null - gets
// the group's: the seed's { preferred: 7 } reads { primary: null, preferred: 7 }).
function monthlyCapFor(ctx, surgeonId) {
  var P = ctx.per[surgeonId];
  var primary = P ? P.capPrimary : null;
  return { primary: primary, preferred: P ? P.capPreferred : null, total: primary };
}

/* ------------------------------------------------------ over the soft limit */
// overSoftLimitDays(ctx, schedule?, from?, to?)   -> [{ day, id, month, count, limit }]
// overSoftLimitMonths(ctx, schedule?, from?, to?) -> [{ id, month, count, limit }]
// Prompt 32 step 4 (Faraz 10/11 decision 5): a primary day is "over the soft limit" when it is the (L+1)th or later
// primary of its holder's calendar month in date order, L = his SOFT limit (P.capPreferred - the group's 7 for a surgeon
// on the default). Derived from `schedule` (default ctx.schedule), never stored - the ONE reading behind the generator's
// diagnostics.overSoftLimit, the calendar / day-summary / day-editor badge, the Generate preview, the Publish dialog and
// the Accept audit row; overSoftLimitMonths is Totals' per-month flag (the month's own count over L, never cap x months).
// - Every day of the calendar month counts toward the ordinal (days outside from..to included); only days inside
//   from..to are listed (each bound optional; both absent = every month the schedule touches; to < from = nothing).
// - A cap that counts East days (countsEastDays) counts his East primary-week days not held as Silvis primary FIRST, as
//   the cap's count does (eligibility's monthPrimary) - the Silvis days then follow in date order.
// - No soft limit (a hard cap only, "none") -> never listed; an outside surgeon (roster type external) carries no cap
//   rule -> never listed. A day over his HARD cap (P.capPrimary) is a hard-cap breach and keeps its own wording
//   (monthly-cap:N, the Totals cap cell) - it is not a soft-limit day; the month entry still carries the whole count.
// Plain data in date order (structured-clone safe: the Generate worker posts it); junk input reads as nothing.
// - Prompt 43 (Faraz 12/3, "half each"): a day with a day cover counts HALF for its primary and half for its cover, as
//   eligibility's monthPrimary counts it (rdPrimaryShare; on an East primary-week day of a countsEastDays cap either of
//   them counts the day whole - he is on East call all of it). So `count` is the running sum of his shares and may end
//   in .5; an entry whose month had a half in that sum up to its day carries split: true (helpers.js then words it as a
//   count - "7.5 primary days in December" - where a whole-day month reads "8th primary day of December"). The DAYS
//   list stays one entry per day, the day's PRIMARY: a cover's half counts toward his month (the months list, and
//   every later primary day of his) but the covered day itself is never listed for him - the day editor's Day cover
//   line carries eligibility's own over-preferred-cap for that. With no cover anywhere both lists are the old ones.
function rdOverSoftEastBase(P, id, month, sched) {
  if (!P.countsEastDays || !P.eastPrimaryDays || typeof P.eastPrimaryDays.forEach !== "function") return 0;
  var b = 0;
  P.eastPrimaryDays.forEach(function (d) { if (String(d).slice(0, 7) === month && !rdOnPrimary(sched[d], id)) b++; });
  return b;
}
// The share a split day adds for one of its two (the primary or the cover): half - one whole day on an East
// primary-week day of a cap that counts East days (eligibility's monthPrimary reads the same).
function rdOverSoftHalf(P, d) { return P.countsEastDays && P.eastPrimaryDays && typeof P.eastPrimaryDays.has === "function" && P.eastPrimaryDays.has(d) ? 1 : 0.5; }
function rdOverSoftWalk(ctx, schedule, from, to) {
  var out = { days: [], months: [] };
  if (!ctx || !ctx.per) return out;
  var sched = schedule && typeof schedule === "object" ? schedule : (ctx.schedule || {});
  var lo = rdIsDateStr(from) ? from : null, hi = rdIsDateStr(to) ? to : null;
  if (lo && hi && hi < lo) return out;
  var months = [];
  if (lo && hi) {
    var y = +lo.slice(0, 4), m = +lo.slice(5, 7), last = hi.slice(0, 7);
    for (var key = rdMonthKey(y, m); key <= last; key = rdMonthKey(y, m)) { months.push(key); m++; if (m > 12) { m = 1; y++; } }
  } else {
    Object.keys(sched).forEach(function (d) {
      if (!rdIsDateStr(d) || (lo && d < lo) || (hi && d > hi)) return;
      var k = d.slice(0, 7);
      if (months.indexOf(k) < 0) months.push(k);
    });
    months.sort();
  }
  var softIds = (ctx.allIds || Object.keys(ctx.per)).filter(function (id) { var P = ctx.per[id]; return !!P && !P.external && typeof P.capPreferred === "number"; });
  months.forEach(function (month) {
    var n = Object.create(null), split = Object.create(null);
    softIds.forEach(function (id) { n[id] = rdOverSoftEastBase(ctx.per[id], id, month, sched); });
    var mdays = rdMonthDays(month);
    for (var i = 0; i < mdays.length; i++) {
      var d = mdays[i], e = sched[d], id = e && typeof e === "object" ? e.primary : null;
      // Prompt 43: the day's cover takes his half first (it counts toward HIS month; the day's entry is its primary's)
      var cov = id && typeof e.dayCover === "string" && e.dayCover ? e.dayCover : null;
      if (cov && n[cov] !== undefined) { var hc = rdOverSoftHalf(ctx.per[cov], d); n[cov] += hc; if (hc !== 1) split[cov] = true; }
      if (!id || n[id] === undefined) continue;
      var P = ctx.per[id], sh = cov ? rdOverSoftHalf(P, d) : 1;
      n[id] += sh;
      if (sh !== 1) split[id] = true;
      if (n[id] <= P.capPreferred) continue;
      if (typeof P.capPrimary === "number" && n[id] > P.capPrimary) continue; // a hard-cap breach keeps its own wording
      if ((lo && d < lo) || (hi && d > hi)) continue;
      var over = { day: d, id: id, month: month, count: n[id], limit: P.capPreferred };
      if (split[id]) over.split = true;
      out.days.push(over);
    }
    softIds.forEach(function (id) { if (n[id] > ctx.per[id].capPreferred) out.months.push({ id: id, month: month, count: n[id], limit: ctx.per[id].capPreferred }); });
  });
  return out;
}
function overSoftLimitDays(ctx, schedule, from, to) { return rdOverSoftWalk(ctx, schedule, from, to).days; }
function overSoftLimitMonths(ctx, schedule, from, to) { return rdOverSoftWalk(ctx, schedule, from, to).months; }

/* ------------------------------------------------ explicit backup target (Prompt 37) */
// backupTargetFor(ctx, surgeonId, month 'YYYY-MM', inPlay) (Faraz 11/22). An explicit monthly BACKUP target - the backup
// number of the surgeon's monthlyTarget object, a finite number - counts for the days he is in town: it shrinks in
// proportion to the days of the calendar month he is away. "Away" is P.vacation, the days eligibility() refuses him as
// time off: his time_off days and the days of his East ranges that are away or still unreviewed (a range reviewed home
// is not away; the day before a vacation is not an away day; an East CALL day is not away). Returns null when he has no
// such target, else { asked, days, away, target }: asked = the number as set, days = the days of the month, away = his
// away days among the days counted, target = the number x (the days counted that he is not away) / days, rounded to
// 0.1, never below 0.
//   - inPlay (optional, an array of days): the days of the month that are in the schedule being worked on - the
//     generator passes them for a month its range only partly covers and whose other days are not scheduled yet. Only
//     those days are counted, so the number shrinks with the part of the month in play exactly as it shrinks with his
//     days away, and the result carries counted = how many days were counted. Without it every day of the month counts
//     (Totals, and every month the schedule covers whole) and there is no `counted` key.
//   - a number above the days of the month reads as the days of the month (every day he is in town); asked stays as set.
//   - his HARD backup cap wins: a target above backupCap.perMonthDays is that cap, and the result carries cap.
// The ONE reading of the number: the generator's targets and the Totals card both call it. (For a pool member the
// generator then keeps the proration from taking it below the backup share he has without a target; a number that
// was itself set below that share stays as set - generator.js genWeightedShares.) Read-only; null (never a throw) for
// an unknown surgeon or a month that is not 'YYYY-MM'.
function backupTargetFor(ctx, surgeonId, month, inPlay) {
  var P = ctx && ctx.per ? ctx.per[surgeonId] : null;
  var mt = P && P.rules ? P.rules.monthlyTarget : null;
  if (!mt || typeof mt !== "object" || typeof mt.backup !== "number" || !isFinite(mt.backup)) return null;
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  var mdays = rdMonthDays(month), away = 0, counted = 0, play = null, i;
  if (Array.isArray(inPlay)) { play = Object.create(null); for (i = 0; i < inPlay.length; i++) play[inPlay[i]] = true; }
  for (i = 0; i < mdays.length; i++) {
    if (play && !play[mdays[i]]) continue;
    counted++;
    if (P.vacation.has(mdays[i])) away++;
  }
  var n = mt.backup > mdays.length ? mdays.length : mt.backup;
  var target = Math.round(n * (counted - away) / mdays.length * 10) / 10;
  var out = { asked: mt.backup, days: mdays.length, away: away, target: target > 0 ? target : 0 };
  if (counted < mdays.length) out.counted = counted;
  var bc = P.rules.backupCap, cap = bc && typeof bc.perMonthDays === "number" && isFinite(bc.perMonthDays) ? bc.perMonthDays : null;
  if (cap !== null && out.target > cap) { out.target = cap > 0 ? cap : 0; out.cap = cap; }
  return out;
}

/* ------------------------------------------------------ East conflict report */
// eastConflicts(ctx, days) -> [{ day, role, id, reasons }]   (Prompt 12 C.4, 9/22)
// For every day in `days` whose ctx.schedule row holds a surgeon in a role, the
// East-related HARD reasons that make that holder ineligible now: east-busy,
// east-forecast-busy:, derived-lock: (the derived surgeon held in the OTHER role
// of his derived week) and derived-lock-held: (someone else in his derived
// slot). Locks are evaluated too (ignoreLocks; a lock holder's `conflicts` are
// read) - a locked row is a fact, the report says it now collides with East. A
// holder who IS the derived surgeon in the derived role is fine. The derived
// checks are made explicitly here because eligibility() applies the yield rule
// (a held row beats a derived lock, rdDerivedOverridden) and would otherwise
// stay silent about a locked collision; when the derived surgeon himself is
// held in the other role the day is reported once, on HIS row, not on the
// other role's holder (that slot is his to lose, not theirs). Read-only: the
// schedule is never touched. Rows come out by day, primary before backup.
// Fix round (review 9/22, finding 9) - "a derived week that no longer matches":
// for a holder whose rules carry outsideDerivedWeeks.weekdayPattern the pattern
// reasons that fire only outside his derived weeks (weekday-pattern:,
// weekend-block-only) count too, on days OUTSIDE his current derived weeks and
// from his eastFeed.deriveFrom on (before it nothing was derived): when a
// derived week moves away, the primary rows he kept there fall under the
// pattern. Every holder is evaluated as a block member when he holds the whole
// Fri+Sat+Sun block in that role (rdHoldsFullBlock, as the generator does), so a
// legitimate weekend block is never reported. A former derived week where he
// holds BACKUP cannot be detected here (backup is open to him every day) -
// diagnostics.derivedYields and the calendar's E badges cover it.
var RD_EAST_CONFLICT_PREFIXES = ["east-busy", "east-forecast-busy:", "derived-lock:", "derived-lock-held:"];
var RD_EAST_PATTERN_PREFIXES = ["weekday-pattern:", "weekend-block-only"];
function rdStartsWithAny(r, prefixes) {
  for (var k = 0; k < prefixes.length; k++) { var p = prefixes[k]; if (r === p || r.indexOf(p) === 0) return true; }
  return false;
}
function rdIsEastConflictReason(r) { return rdStartsWithAny(r, RD_EAST_CONFLICT_PREFIXES); }
// Does `id` hold `role` on all three days of the Fri+Sat+Sun block containing `day`?
// (Mirrors generator.js genHoldsFullBlock: Fri = weekday index 4.)
function rdHoldsFullBlock(ctx, day, role, id) {
  var info = rdInfo(day);
  if (info.wdi < 4) return false;
  var fri = rdAddDays(day, 4 - info.wdi);
  for (var k = 0; k < 3; k++) { var e = ctx.schedule[rdAddDays(fri, k)]; if (!e || e[role] !== id) return false; }
  return true;
}
function eastConflicts(ctx, days) {
  var out = [];
  (days || []).forEach(function (day) {
    var e = ctx.schedule[day];
    if (!e) return;
    var dslot = ctx.derivedByDay[day] || null;
    ["primary", "backup"].forEach(function (role) {
      var id = e[role];
      if (!id || !ctx.per[id]) return;
      var P = ctx.per[id];
      var other = role === "primary" ? "backup" : "primary";
      // Pattern reasons count only from his eastFeed.deriveFrom on (before it nothing was
      // ever derived - Faraz's single locked 10/12 must not be listed) and outside his
      // current derived weeks.
      var efc = P.rules && P.rules.eastFeed;
      var deriveFromN = efc && efc.deriveFrom ? rdInfo(efc.deriveFrom).n : null;
      var patternCounts = !!(P.rules && P.rules.outsideDerivedWeeks && P.rules.outsideDerivedWeeks.weekdayPattern) && deriveFromN !== null && rdInfo(day).n >= deriveFromN && !P.derived[day];
      var r = eligibility(ctx, day, role, id, { ignoreLocks: true, asBlockMember: rdHoldsFullBlock(ctx, day, role, id) });
      var reasons = (r.lockHolder ? (r.conflicts || []) : (r.hard || [])).filter(function (x) { return rdIsEastConflictReason(x) || (patternCounts && rdStartsWithAny(x, RD_EAST_PATTERN_PREFIXES)); });
      if (dslot) {
        // 11/11 review: a day a holiday unit added to a derived week is no derived slot once the unit is someone else's
        // (derivedUnitLost) - the collision is reported on the days of the East week itself, not on the added day
        // Prompt 43: the derived backup surgeon who is the day's COVER has no backup slot to lose there (rdDerivedOverridden (d))
        if (dslot[role] && dslot[role] !== id && e[other] !== dslot[role] && !(role === "backup" && e.dayCover && e.dayCover === dslot[role]) && !derivedUnitLost(ctx, ctx.schedule, day, role, dslot[role])) reasons.push("derived-lock-held:" + dslot[role]);
        if (dslot[other] === id && !derivedUnitLost(ctx, ctx.schedule, day, other, id)) reasons.push("derived-lock:" + other);
      }
      var seen = Object.create(null);
      reasons = reasons.filter(function (x) { if (seen[x]) return false; seen[x] = true; return true; });
      if (reasons.length) out.push({ day: day, role: role, id: id, reasons: reasons });
    });
  });
  return out;
}

/* ------------------------------------------------ East vacation conflict report */
// eastVacationConflicts(ctx, schedule?) -> [{ day, role, surgeonId, state, trailingEdge? }]
// (Prompt 15 part 2, 9/23). The time_off trigger refuses a vacation over a day the
// surgeon is published (and the day before it, for primary); a DERIVED East vacation
// writes no time_off row, so nothing refuses anything - this report mirrors the
// trigger's test client-side: every held slot of `schedule` (default ctx.schedule)
// whose holder's derived days (unreviewed / away range) cover the day, plus, with
// trailingEdge: true, a held PRIMARY the day before such a range starts (the roles
// in ctx.trailingEdgeRoles). Silvis time_off days are not listed (the trigger
// already guards them). Read-only, never a block: a published lock stays; the East
// feed panel lists the rows so the person can decide 'home' or trade. Sorted by day,
// primary before backup.
// Prompt 43 (12/3): the day's DAY COVER is listed too, as role "dayCover", after the two
// holders - the trigger refuses a vacation over a day he covers, and this is its mirror
// for a derived one. Never with trailingEdge: the day part ends by midnight, so the day
// before a vacation is the primary's block only (as in the trigger).
function eastVacationConflicts(ctx, schedule) {
  var sched = schedule || ctx.schedule || {};
  var out = [];
  Object.keys(sched).sort().forEach(function (day) {
    var e = sched[day];
    if (!e || !rdIsDateStr(day)) return;
    ["primary", "backup", "dayCover"].forEach(function (role) {
      if (role === "dayCover" && !e.primary) return; // a cover stands only beside a roster primary
      var id = e[role];
      var P = id ? ctx.per[id] : null;
      if (!P) return;
      if (P.eastVacationDays[day]) out.push({ day: day, role: role, surgeonId: id, state: P.eastVacationDays[day] });
      else if (P.eastDayBefore[day] && ctx.trailingEdgeRoles.indexOf(role) >= 0) out.push({ day: day, role: role, surgeonId: id, state: P.eastDayBefore[day], trailingEdge: true });
    });
  });
  return out;
}

if (typeof module !== "undefined") {
  module.exports = {
    HARD_REASONS: HARD_REASONS,
    matchesPattern: matchesPattern,
    buildContext: buildContext,
    eligibility: eligibility,
    eastConflicts: eastConflicts,
    derivedUnitLost: derivedUnitLost, // 11/11 review: is a day a holiday unit added to a derived week still his? (the generator asks of its working copy)
    derivedPending: derivedPending,   // Faraz 11/12: the derived slots the schedule does not hold yet - display only (the calendar's and the painter's "held")
    eastVacationConflicts: eastVacationConflicts,
    weekendUnitPatterns: weekendUnitPatterns,
    holidayUnits: holidayUnits,
    holidayUnitCandidates: holidayUnitCandidates,
    isHolidayDay: isHolidayDay,
    resolveWeight: resolveWeight,
    defaultWeights: defaultWeights,
    SHIFT_WEIGHT_DEFAULTS: SHIFT_WEIGHT_DEFAULTS,
    shiftWeightsOf: shiftWeightsOf,
    talliesFor: talliesFor,
    runThrough: rdRunThrough,
    monthlyCapFor: monthlyCapFor,
    overSoftLimitDays: overSoftLimitDays,     // Prompt 32 step 4: the ONE reading of the over-soft-limit primary days
    overSoftLimitMonths: overSoftLimitMonths, // Prompt 32 step 4: the months over the soft limit (Totals)
    backupTargetFor: backupTargetFor,         // Prompt 37: the ONE reading of an explicit backup target's proration (the generator, Totals)
    backupFreeOnEastDay: backupFreeOnEastDay, // Prompt 37: is a day an East call day on which his backup carries no shape soft (the generator's style flag)
    standingEastDays: standingEastDays,
    weekendCapCounts: weekendCapCounts,
    eastBusyOn: function (ctx, id, d) { var P = ctx && ctx.per ? ctx.per[id] : null; return !!P && rdEastBusyOn(ctx, P, d); },
    eastPublishedOn: eastPublishedOn, // A9 (12/16): is the day's own East week published? (the generator's snapshot, the day summary)
    offerState: offerState,
    offeredOn: offeredOn,
    outsideOffersOn: outsideOffersOn, // painting fix B (10/18): the ONE reading of B10's per-month scope (preferred mode)
    rdFmt: rdFmt,
    rdParse: rdParse,
    rdAddDays: rdAddDays,
    rdWeekday: rdWeekday,
    rdDaysBetween: rdDaysBetween,
    heldSnapshot: rdHeldSnapshot
  };
}
