// Silvis rules engine unit tests (plain Node asserts, no framework).
// Exits non-zero on the first failure with a clear message; prints
// 'ok <n> assertions' on success. Builds ctx from docs/silvis-seed.json via
// test/seed-adapter.js plus small synthetic East-feed inputs.
// Wall-clock gate: the whole file must finish inside SILVIS_RULES_BUDGET_MS
// (default 5000 ms; a loaded machine may raise it, and the value is printed
// when set). It is a failing assertion, never a warning - a slow rules engine
// is a bug, and CI keeps the default.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const R = require("../rules.js");
const SA = require("./seed-adapter.js");

const t0 = Date.now();
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "silvis-seed.json"), "utf8"));

let N = 0;
let current = "";
function step(name) { current = name; }
function fail(msg) { console.error("FAIL [" + current + "]: " + msg); process.exit(1); }
function ok(cond, msg) { N++; if (!cond) fail(msg || "expected truthy"); }
function eq(a, b, msg) { N++; try { assert.deepStrictEqual(a, b); } catch (e) { fail((msg || "") + " expected " + JSON.stringify(b) + " got " + JSON.stringify(a)); } }
function has(arr, item, msg) { N++; if (!arr.some(x => x === item || (typeof x === "string" && x.startsWith(item)))) fail((msg || "") + " expected " + JSON.stringify(arr) + " to contain " + item); }
function lacks(arr, item, msg) { N++; if (arr.some(x => x === item || (typeof x === "string" && x.startsWith(item)))) fail((msg || "") + " expected " + JSON.stringify(arr) + " not to contain " + item); }
function hasSoft(r, reason, msg) { N++; if (!r.soft.some(s => s.reason === reason || s.reason.startsWith(reason))) fail((msg || "") + " expected soft " + JSON.stringify(r.soft) + " to contain " + reason); }
function lacksSoft(r, reason, msg) { N++; if (r.soft.some(s => s.reason === reason || s.reason.startsWith(reason))) fail((msg || "") + " expected soft " + JSON.stringify(r.soft) + " not to contain " + reason); }
function okElig(r, msg) { N++; if (!r.ok) fail((msg || "") + " expected eligible, hard=" + JSON.stringify(r.hard)); }
function blocked(r, reason, msg) { N++; if (r.ok) fail((msg || "") + " expected blocked by " + reason + " but ok"); has(r.hard, reason, msg); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

const KHAN = "s1", BURCHETT = "s2", ACTON = "s3", PHILIP = "s4", FIERCE = "s5", SARKAR = "s6";
const P = "primary", B = "backup";

/* ------------------------------------------------ date helpers */
step("date helpers");
eq(R.rdWeekday("2026-11-01"), "Sun");
eq(R.rdWeekday("2026-11-02"), "Mon");
eq(R.rdWeekday("2026-12-01"), "Tue");
eq(R.rdWeekday("2027-02-01"), "Mon");
eq(R.rdWeekday("2026-10-01"), "Thu");
eq(R.rdAddDays("2026-12-31", 1), "2027-01-01");
eq(R.rdAddDays("2026-03-08", 1), "2026-03-09", "DST day");
eq(R.rdAddDays("2026-11-01", -1), "2026-10-31");
eq(R.rdFmt(R.rdParse("2026-11-26")), "2026-11-26");
eq(R.rdDaysBetween("2026-11-01", "2026-12-01"), 30);

/* ------------------------------------------------ matchesPattern */
step("matchesPattern nth weekday");
// December 2026 starts on a Tuesday: Mondays 7, 14, 21, 28 -> 2nd = 14, 4th = 28
const mon24 = { weekday: "Mon", nth: [2, 4] };
ok(R.matchesPattern("2026-12-14", mon24), "2nd Monday Dec 2026");
ok(R.matchesPattern("2026-12-28", mon24), "4th Monday Dec 2026");
ok(!R.matchesPattern("2026-12-07", mon24), "1st Monday Dec 2026");
ok(!R.matchesPattern("2026-12-21", mon24), "3rd Monday Dec 2026");
ok(!R.matchesPattern("2026-12-15", mon24), "a Tuesday never matches");
// February 2027 starts on a Monday: Mondays 1, 8, 15, 22 -> 2nd = 8, 4th = 22
ok(R.matchesPattern("2027-02-08", mon24), "2nd Monday Feb 2027");
ok(R.matchesPattern("2027-02-22", mon24), "4th Monday Feb 2027");
ok(!R.matchesPattern("2027-02-01", mon24), "1st Monday Feb 2027");
// March 2027 also starts Monday and has a 5th Monday (29th) which is not 2nd/4th
ok(!R.matchesPattern("2027-03-29", mon24), "5th Monday");
ok(R.matchesPattern("2026-11-03", { weekday: "Tue", nth: [1] }), "1st Tuesday Nov 2026");
ok(R.matchesPattern("2026-11-03", { weekday: "Tue", nth: 1 }), "nth as a number");

step("matchesPattern nthWeekOfMonth");
const fri3 = { weekday: "Fri", nthWeekOfMonth: 3 };
// Nov 2026: 3rd Wednesday = 11/18 -> week Mon 11/16..Sun 11/22 -> Friday 11/20
ok(R.matchesPattern("2026-11-20", fri3), "3rd-week Friday Nov 2026 = 11/20");
ok(!R.matchesPattern("2026-11-13", fri3), "11/13 is not the 3rd-week Friday");
ok(!R.matchesPattern("2026-11-27", fri3), "11/27 is not the 3rd-week Friday");
// Feb 2027: 3rd Wednesday = 2/17 -> week 2/15..2/21 -> Friday 2/19
ok(R.matchesPattern("2027-02-19", fri3), "3rd-week Friday Feb 2027 = 2/19");
ok(!R.matchesPattern("2027-02-12", fri3), "2/12 not");
// Oct 2026 starts Thursday: 3rd Wednesday = 10/21 -> Friday 10/23 (the 3rd Friday would be 10/16)
ok(R.matchesPattern("2026-10-23", fri3), "3rd-week Friday Oct 2026 = 10/23 (Aledo Friday in the emails)");
ok(!R.matchesPattern("2026-10-16", fri3), "10/16 (3rd Friday) is not the Friday of the 3rd-Wednesday week");
// Week containing the 1st Wednesday can start in the previous month: Oct 2026 1st Wed = 10/7, week 10/5..10/11;
// July 2026 1st Wed = 7/1, week Mon 6/29..Sun 7/5 -> Mon 6/29 matches nthWeekOfMonth 1 via the following month.
ok(R.matchesPattern("2026-06-29", { weekday: "Mon", nthWeekOfMonth: 1 }), "previous-month Monday of the 1st-Wednesday week");
ok(R.matchesPattern("2026-11-18", { weekday: "Wed", nth: [1, 3] }), "3rd Wednesday");
ok(R.matchesPattern("2026-11-04", { weekday: "Wed", nth: [1, 3] }), "1st Wednesday");

step("matchesPattern beforeNthMonday");
const sunB = { weekday: "Sun", beforeNthMonday: [2, 4] };
// Nov 2026 starts on Sunday: Mondays 2, 9, 16, 23, 30 -> Sundays before 2nd/4th = 11/8 and 11/22
ok(R.matchesPattern("2026-11-08", sunB), "Sunday before 2nd Monday (month starts Sunday)");
ok(R.matchesPattern("2026-11-22", sunB), "Sunday before 4th Monday");
ok(!R.matchesPattern("2026-11-01", sunB), "Sunday before the 1st Monday");
ok(!R.matchesPattern("2026-11-15", sunB), "Sunday before the 3rd Monday");
ok(!R.matchesPattern("2026-11-29", sunB), "Sunday before the 5th Monday");
ok(!R.matchesPattern("2026-11-09", sunB), "the Monday itself never matches");

step("matchesPattern other shapes");
ok(R.matchesPattern("2026-11-10", { weekday: "Tue" }), "every Tuesday");
ok(!R.matchesPattern("2026-11-11", { weekday: "Tue" }));
ok(R.matchesPattern("2026-10-15", { dates: ["2026-10-15", "2026-10-16"] }));
ok(!R.matchesPattern("2026-10-17", { dates: ["2026-10-15", "2026-10-16"] }));
ok(R.matchesPattern("2026-10-20", { start: "2026-10-19", end: "2026-10-24" }));
ok(!R.matchesPattern("2026-10-25", { start: "2026-10-19", end: "2026-10-24" }));
ok(R.matchesPattern("2026-10-20", { weekday: "Tue", start: "2026-10-19", end: "2026-10-24" }), "weekday inside a range");
ok(!R.matchesPattern("2026-10-20", {}), "an empty pattern never matches");
ok(R.matchesPattern("2026-12-14", [{ weekday: "Tue", nth: [1] }, mon24]), "array = any");
// Prompt 23 A (9/30, Acton's 2027 outreach days): a start / end on a weekday + nth pattern is ANDed with it - the engine
// already read it (matchesPattern), so the change is data only. Verified here on his four live entries.
step("matchesPattern start / end bound an nth pattern (Prompt 23 A)");
const monTo26 = { weekday: "Mon", nth: [2, 4], end: "2026-12-31" }, mon2From27 = { weekday: "Mon", nth: [2], start: "2027-01-01" };
const wed24 = { weekday: "Wed", nth: [2, 4] }, wed3From27 = { weekday: "Wed", nth: [3], start: "2027-01-01" };
ok(R.matchesPattern("2026-12-28", monTo26) && R.matchesPattern("2026-12-31", { weekday: "Thu", end: "2026-12-31" }), "the end day itself is inside (inclusive)");
ok(!R.matchesPattern("2027-01-25", monTo26), "the 4th Monday of January 2027 is past the end");
ok(R.matchesPattern("2027-01-11", mon2From27) && !R.matchesPattern("2026-12-14", mon2From27), "the 2nd-Monday entry starts 1/1/2027");
ok(!R.matchesPattern("2027-01-25", mon2From27), "...and never matches a 4th Monday");
ok(R.matchesPattern("2027-01-20", wed3From27) && !R.matchesPattern("2026-12-16", wed3From27), "the 3rd-Wednesday entry starts 1/1/2027");
ok(R.matchesPattern("2027-01-13", wed24) && R.matchesPattern("2027-01-27", wed24) && R.matchesPattern("2026-12-09", wed24), "the 2nd/4th Wednesday entry has no bound");
const acton27 = [monTo26, mon2From27, wed24, wed3From27];
eq(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-01-06", "2027-01-13", "2027-01-20", "2027-01-27"].map(d => R.matchesPattern(d, acton27)), [false, true, false, false, false, true, true, true], "January 2027 under his four entries: 2nd Monday, 2nd/3rd/4th Wednesday");
eq(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23"].map(d => R.matchesPattern(d, acton27)), [false, true, false, true, false, true, false, true], "December 2026: 2nd/4th Monday and 2nd/4th Wednesday as before");
ok(R.matchesPattern("2026-12-27", { weekday: "Sun", beforeNthMonday: [2, 4], end: "2026-12-31" }) && !R.matchesPattern("2027-01-24", { weekday: "Sun", beforeNthMonday: [2, 4], end: "2026-12-31" }) && R.matchesPattern("2027-01-10", { weekday: "Sun", beforeNthMonday: [2], start: "2027-01-01" }), "the Sunday-before avoid follows: 12/27/2026 yes, 1/24/2027 no, 1/10/2027 yes");

/* ------------------------------------------------ context builders */
const EAST_COVER = { from: "2026-11-01", to: "2027-01-31" };
const DERIVED = [
  { weekMonday: "2026-11-09", surgeonId: FIERCE, silvisRole: "backup" },   // East primary week -> Silvis backup
  { weekMonday: "2026-12-07", surgeonId: FIERCE, silvisRole: "primary" }   // East backup week -> Silvis primary
];
function makeCtx(extras) {
  return R.buildContext(SA.seedToContextInput(seed, Object.assign({ eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }, extras || {})));
}
const ctx = makeCtx();                                  // seed schedule (locked import + Thanksgiving)
const clean = makeCtx({ schedule: {} });                // no assignments at all
// Prompt 23 (Faraz 9/30): Khan's rules BEFORE his 9/30 preferences - primaryContribution "weekends", no standaloneFriday /
// noLoneWeekendDay / weekendCap / hardNeverWeekdaysNoticeDays. The generic block-style, weekends-contribution and
// hard-never pins below keep their example surgeon through these rules (the mechanics are generic and unchanged - pins
// moved deliberately to this ctx, not weakened); Khan's 9/30 keys are pinned on the seed in the Prompt 23 block.
const srPre23 = clone(SA.seedToSurgeonRules(seed));
srPre23[KHAN].primaryContribution = "weekends";
["standaloneFriday", "noLoneWeekendDay", "weekendCap", "hardNeverWeekdaysNoticeDays"].forEach(k => { delete srPre23[KHAN][k]; });
const cleanPre23 = makeCtx({ schedule: {}, surgeonRules: srPre23 });
// Faraz 10/29 (Prompt 33): Sarkar's rules BEFORE 10/29 - the clinic manager's Mon-Fri windows, daysPerWindowWeek.target 2,
// preferAlternateDays true and maxConsecutiveAnyRole 2 (her 9/22 evening keys). The engine pins below keep testing those
// mechanics (a window Friday as a standalone day, the target-2 bonus / penalty, consecutive-primary, the any-role long-run)
// through this fixture - pins moved deliberately to it, not weakened; her 10/29 seed keys (windows end Thursday, target 3,
// no alternate days, no any-role limit) are pinned on the seed in the "Sarkar seed keys" step and the 10/29 blocks below.
const SR_SARKAR_922 = clone(SA.seedToSurgeonRules(seed));
Object.assign(SR_SARKAR_922[SARKAR], {
  availableWindows: [{ start: "2026-10-19", end: "2026-10-23" }, { start: "2026-11-16", end: "2026-11-20" }, { start: "2026-12-14", end: "2026-12-18" }, { start: "2027-01-11", end: "2027-01-15" }],
  daysPerWindowWeek: { target: 2, countsBackup: false }, preferAlternateDays: true, maxConsecutiveAnyRole: 2
});
const makeCtx922 = (extras) => makeCtx(Object.assign({ surgeonRules: SR_SARKAR_922 }, extras || {}));
const clean922 = makeCtx922({ schedule: {} });

step("seed adapter");
const rows = SA.seedToAvailabilityRows(seed);
ok(rows.length > 40, "adapter produced rows");
ok(rows.every(r => !JSON.stringify(r).match(/@|\d{3}[-.]\d{3}[-.]\d{4}/)), "no contact data in rows");
ok(rows.some(r => r.person_id === ACTON && r.kind === "available" && r.role === "primary" && r.start_date === "2026-10-05"), "role-scoped available row");
ok(rows.some(r => r.person_id === BURCHETT && r.kind === "backup_only" && r.start_date === "2026-10-12"), "backup_only row");
ok(rows.some(r => r.person_id === PHILIP && r.kind === "no_backup" && r.role === "backup" && r.start_date === "2026-10-23"), "no_backup row");
ok(!rows.some(r => r.person_id === PHILIP && r.kind === "available" && r.start_date === "2026-11-09"), "availableWeeks are NOT rows (rules.js reads them directly; a row would be a pattern-lifting exception)");
ok(!rows.some(r => r.person_id === SARKAR && r.kind === "available"), "availableWindows are NOT rows (rules.js reads them directly; a row would be a pattern-lifting exception)");
ok(rows.some(r => r.person_id === ACTON && r.kind === "available" && r.role === "primary" && r.start_date === "2026-10-23"), "Acton 10/23 (Burchett 9/18 delta) is on his list");
// explicitListMonths derived from the explicitAvailable keys, role-scoped when the list names one role
const derivedSR = SA.seedToSurgeonRules({ surgeonRules: {
  a: { explicitAvailable: { "2026-10": { primary: ["2026-10-05"], backup: ["2026-10-06"] } } },
  b: { explicitAvailable: { "2026-10": { primary: ["2026-10-08"] } } },
  c: { explicitAvailable: { "2026-12": ["2026-12-01"], "2026-10": ["2026-10-06"] }, explicitListMonths: ["2026-10"] },
  d: { recurringAvailable: [] }
} });
eq(derivedSR.a.explicitListMonths, ["2026-10"], "both roles listed -> plain month");
eq(derivedSR.b.explicitListMonths, [{ month: "2026-10", roles: ["primary"] }], "one role listed -> role-scoped entry");
eq(derivedSR.c.explicitListMonths, ["2026-10", "2026-12"], "seed entries kept as written, missing month derived");
eq(derivedSR.d.explicitListMonths, undefined, "no explicit list -> nothing governed");
// Prompt 12 Y FLIP (9/22 evening): T pinned Acton's November object entry here; his list is preferences now, so the adapter
// sees October only (and no November completion, because the seed has no explicitAvailable['2026-11'] key any more).
eq(SA.seedToSurgeonRules(seed)[ACTON].explicitListMonths, ["2026-10"], "Y: Acton's explicitListMonths = October only (T had the November object entry)");
eq(SA.seedToSurgeonRules(seed)[PHILIP].explicitListMonths, [{ month: "2026-10", roles: ["primary"] }]);
eq(SA.seedToSurgeonRules(seed)[BURCHETT].explicitListMonths, ["2026-10", { month: "2026-11", roles: ["primary", "backup"] }, { month: "2026-12", roles: ["primary", "backup"] }], "T: Burchett likewise, between his October and December entries (Y leaves his November object entry as written); 9/23: December is an object entry too - his 9/17 list names primary or backup");
// pin moved deliberately 10/10: Burchett withdrew 1/9-1/10 and 1/16-1/17/2027 - this read 8 (Burchett x5); his remaining rows are pinned exactly
eq(SA.seedToTimeOffRows(seed).length, 6, "six vacation rows (Acton x2, Philip x1, Burchett x3 - the Feb / Apr 2027 weekends stated 9/22 evening + 2027-07-22..08-02 stated 9/23; 1/9-1/10 and 1/16-1/17/2027 withdrawn 10/10)");
eq(SA.seedToTimeOffRows(seed).filter(r => r.person_id === BURCHETT).map(r => [r.start_date, r.end_date]), [["2027-02-12", "2027-02-14"], ["2027-04-09", "2027-04-11"], ["2027-07-22", "2027-08-02"]], "10/10: Burchett's vacation rows are exactly 2/12-14, 4/9-11 and 7/22-8/2/2027 (1/9-1/10 and 1/16-1/17 withdrawn 10/10)");
const sched = SA.seedToSchedule(seed);
eq(sched["2026-09-30"].primaryLocked, true, "externalCover day is primary-locked");
eq(sched["2026-10-15"].primaryLocked, false, "null slot is never locked");
eq(sched["2026-10-15"].backupLocked, true, "BK 9/23: 10/15 backup is Burchett, locked (the primary stays open and unlocked)");
eq(sched["2026-10-24"].backupLocked, false, "null backup slot is never locked (10/24: both roles open in the seed)");
eq(sched["2026-11-26"].primaryLocked, true);
eq(sched["2026-11-26"].backupLocked, false);

step("buildContext basics");
eq(ctx.activeIds, [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR]);
// 9/22 (Prompt 12 K): the cap is on PRIMARY days (monthlyCap.primary); monthlyCapFor
// also returns total = primary for one release so UI callers mid-edit keep working.
// Prompt 32 (Faraz 10/11): an absent key and an explicit null both read the group default; the seed's group default is
// the SOFT limit 7 (defaultMonthlyCap { preferred: 7 } - no hard group cap); "none" is the explicit no-limit; Burchett's
// own cap is a hard 7 with no soft limit (an own hard cap never inherits the group's soft limit).
// pin moved deliberately 10/11: Prompt 32 null = the group default (was "explicit null = no cap"), the group default is the soft 7 (was a hard 8), Burchett { primary: 7 } (was { primary: 8, preferred: 7 })
eq([ctx.defaultCap, ctx.defaultPreferred], [null, 7], "Prompt 32: the seed's group default = no hard cap, soft limit 7 (ctx.defaultCap / ctx.defaultPreferred)");
eq(R.monthlyCapFor(ctx, KHAN), { primary: null, preferred: 7, total: null }, "Prompt 32: Khan's explicit null = the group default (soft 7, no hard cap)");
eq(R.monthlyCapFor(ctx, ACTON), { primary: null, preferred: 7, total: null }, "Prompt 32: Acton's explicit null = the group default (soft 7, no hard cap)");
eq(R.monthlyCapFor(ctx, PHILIP), { primary: null, preferred: 7, total: null }, "absent = the group default (Prompt 32: the soft 7)");
eq(R.monthlyCapFor(ctx, SARKAR), { primary: null, preferred: 7, total: null }, "absent = the group default (Prompt 32: the soft 7)");
eq(R.monthlyCapFor(ctx, BURCHETT), { primary: 7, preferred: null, total: 7 }, "Prompt 32: Burchett { primary: 7 } = a hard 7 and no soft limit, plus the one-release total alias");
eq(R.monthlyCapFor(ctx, FIERCE), { primary: 14, preferred: null, total: 14 }, "Fierce 14 hard, total alias = primary, no soft limit (Prompt 32: his own hard cap does not inherit the group's 7)");
ok(ctx.per[FIERCE].countsEastDays === true, "seed: Fierce countsEastDays is boolean true");
eq(ctx.per[FIERCE].eastPrimaryDays.size, 7, "K: eastPrimaryDays = the 7 days of his East PRIMARY week (derived Silvis backup 11/9-11/15) only");
ok(ctx.per[FIERCE].eastPrimaryDays.has("2026-11-09") && ctx.per[FIERCE].eastPrimaryDays.has("2026-11-15") && !ctx.per[FIERCE].eastPrimaryDays.has("2026-12-09"), "K: the East BACKUP week (12/7-12/13, Silvis primary) is not an East primary-week day");
ok(!ctx.warnings.some(w => /monthlyCap\.total|defaultMonthlyCap\.total/.test(w)), "K: the seed carries no legacy total keys: " + JSON.stringify(ctx.warnings));
eq(R.resolveWeight(ctx, "medium"), 3);
eq(R.resolveWeight(ctx, "strong"), 10);
eq(R.resolveWeight(ctx, 4), 4);
eq(R.resolveWeight(ctx, "2.5"), 2.5);
eq(R.resolveWeight(ctx, "nonsense"), 3, "unknown string falls back to medium");
eq(R.defaultWeights().patternDaily, 5);
ok(R.isHolidayDay(ctx, "2026-11-27") && R.isHolidayDay(ctx, "2026-11-27").name === "Thanksgiving");
eq(R.isHolidayDay(ctx, "2026-11-25"), null);
ok(R.isHolidayDay(ctx, "2027-01-01") && R.isHolidayDay(ctx, "2027-01-01").year === "2026", "New Year's Day 2027 belongs to the 2026 unit");

/* ------------------------------------------------ Sarkar */
// 9/22 evening (Prompt 12 N, revised): none of Sarkar's rules are hard and fast yet
// (Faraz) - her WINDOWS are the only hard rule (both roles, holidays included). The
// window-week count is a SOFT target (daysPerWindowWeek.target 2, primary only),
// alternate days are a soft preference (preferAlternateDays), a Fri-Sun block is a
// strong soft penalty (weekendBlockPenalty), weekendStyle "daily" makes a window
// Friday an ordinary standalone day, and handoffPartnerRequired is a diagnostics
// flag the generator reads (no soft in eligibility any more).
step("Sarkar seed keys (9/22 evening; Faraz 10/29)");
// pin moved deliberately 10/29 (Prompt 33, Faraz): target 3 (was 2 - the clinic manager 9/22 evening), the windows end on Thursday
// (were Mon-Fri), preferAlternateDays and maxConsecutiveAnyRole removed (were true / 2); the 9/22 values live on in SR_SARKAR_922
eq(seed.surgeonRules[SARKAR].daysPerWindowWeek.target, 3, "seed: Sarkar daysPerWindowWeek.target = 3 (Faraz 10/29; 2 from the clinic manager 9/22 evening)");
eq(seed.surgeonRules[SARKAR].availableWindows, [{ start: "2026-10-19", end: "2026-10-23" }, { start: "2026-11-16", end: "2026-11-19" }, { start: "2026-12-14", end: "2026-12-17" }, { start: "2027-01-11", end: "2027-01-14" }], "seed: her windows [1..3] end on Thursday since Faraz 10/29 (no Friday call; Mon-Fri before) - October's past window unchanged");
eq(seed.surgeonRules[SARKAR].daysPerWindowWeek.countsBackup, false, "seed: Sarkar's window-week count is primary only");
ok(!("min" in seed.surgeonRules[SARKAR].daysPerWindowWeek) && !("max" in seed.surgeonRules[SARKAR].daysPerWindowWeek) && !("minIsSoft" in seed.surgeonRules[SARKAR].daysPerWindowWeek), "seed: no hard window-week min/max keys any more");
eq(seed.surgeonRules[SARKAR].weekendStyle, "daily", "seed: Sarkar weekendStyle daily (a Friday is a standalone day)");
ok(!("hardNeverWeekdays" in seed.surgeonRules[SARKAR]) && !("hardNeverWeekdaysRoles" in seed.surgeonRules[SARKAR]) && !("hardNeverWeekdaysReason" in seed.surgeonRules[SARKAR]) && !("hardNeverWeekdaysRolesNote" in seed.surgeonRules[SARKAR]), "seed: Sarkar carries no hardNeverWeekdays keys (her windows are the only hard rule)");
ok(!("preferAlternateDays" in seed.surgeonRules[SARKAR]) && !("preferAlternateDaysNote" in seed.surgeonRules[SARKAR]), "seed: preferAlternateDays (and its note) removed Faraz 10/29 - consecutive window days are her pattern (was true, 9/22 evening)");
eq(seed.surgeonRules[SARKAR].weekendBlockPenalty, "strong", "seed: weekendBlockPenalty strong (soft)");
eq(seed.surgeonRules[SARKAR].handoffPartnerRequired, true, "seed: handoffPartnerRequired stays as a diagnostics flag");
eq([seed.surgeonRules[SARKAR].maxConsecutiveDays, "maxConsecutiveAnyRole" in seed.surgeonRules[SARKAR]], [2, false], "seed: max 2 consecutive primary (hard, real days) unchanged; the soft any-role limit removed Faraz 10/29 (was 2)");
eq([clean.per[SARKAR].maxConsecAnyRole, clean.per[SARKAR].preferAlternate, clean.per[SARKAR].windowTarget], [null, false, 3], "rules.js reads the 10/29 seed: no any-role limit, alternate days off, window target 3");
eq([clean922.per[SARKAR].maxConsecAnyRole, clean922.per[SARKAR].preferAlternate, clean922.per[SARKAR].windowTarget], [2, true, 2], "...and the 9/22 fixture: any-role 2, alternate days on, target 2");
eq(seed.surgeonRules[SARKAR].monthlyTarget, null, "seed: monthlyTarget stays null (her target comes from the window target)");

step("Sarkar windows (the only hard rule)");
["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"].forEach(d => okElig(R.eligibility(clean, d, P, SARKAR), d));
// windows Mon-Fri since 9/22 evening (the clinic manager): Sat 10/24 is outside the October window now; a Saturday is
// still fine whenever a window carries one again (synthetic window Oct 19-24 - the pre-9/22 shape)
blocked(R.eligibility(clean, "2026-10-24", P, SARKAR), "outside-window", "Sat 10/24 is outside the Mon-Fri window (9/22 evening)");
const srSatWin = clone(SA.seedToSurgeonRules(seed)); srSatWin[SARKAR].availableWindows = srSatWin[SARKAR].availableWindows.map(w => w.start === "2026-10-19" ? { start: w.start, end: "2026-10-24" } : w);
const satWin = makeCtx({ schedule: {}, surgeonRules: srSatWin });
okElig(R.eligibility(satWin, "2026-10-24", P, SARKAR), "Saturday inside a window is fine");
okElig(R.eligibility(clean, "2026-10-23", P, SARKAR), "9/22 evening: a window Friday PRIMARY is an ordinary standalone day (was hard-never-weekday:Fri)");
okElig(R.eligibility(clean, "2026-10-23", B, SARKAR), "a window Friday is open for backup");
blocked(R.eligibility(clean, "2026-10-25", P, SARKAR), "outside-window");
lacks(R.eligibility(clean, "2026-10-25", P, SARKAR).hard, "hard-never-weekday", "no hard-never rule on her any more: a Sunday is simply outside every window");
blocked(R.eligibility(clean, "2026-10-26", P, SARKAR), "outside-window");
blocked(R.eligibility(clean, "2026-11-15", P, SARKAR), "outside-window", "every Sunday is outside every window");
blocked(R.eligibility(clean, "2026-11-22", B, SARKAR), "outside-window", "Sunday backup outside the window");
okElig(R.eligibility(clean, "2026-11-16", P, SARKAR), "Nov window");
okElig(R.eligibility(clean, "2026-11-19", P, SARKAR), "Nov window Thursday");   // windows Mon-Fri since 9/22 evening (was Sat 11/21)
okElig(R.eligibility(clean922, "2026-11-20", P, SARKAR), "9/22 fixture: Nov window Friday primary (9/22 evening: eligible; was hard-never-weekday:Fri)");
// a Saturday / Sunday is outside every window now - pinned for BOTH roles
blocked(R.eligibility(clean, "2026-11-21", P, SARKAR), "outside-window", "Sat 11/21 primary is outside the Nov 16-20 window (9/22 evening)");
blocked(R.eligibility(clean, "2026-11-21", B, SARKAR), "outside-window", "Sat 11/21 backup is outside the window too");
blocked(R.eligibility(clean, "2026-11-22", P, SARKAR), "outside-window", "Sun 11/22 primary");
okElig(R.eligibility(clean922, "2026-12-18", P, SARKAR), "9/22 fixture: Dec window Friday primary (was hard-never-weekday:Fri)");
okElig(R.eligibility(clean, "2026-12-17", P, SARKAR));
blocked(R.eligibility(clean, "2026-12-19", P, SARKAR), "outside-window");
eq(R.eligibility(clean922, "2026-11-20", P, SARKAR).hard, [], "9/22 fixture: the window Friday carries no hard reason at all");
lacks(R.eligibility(clean922, "2026-11-20", P, SARKAR).hard, "hard-never-weekday:Fri", "before 9/22 evening this was hard-never-weekday:Fri");
// Faraz 10/29 (Prompt 33): no Friday call - the seed's windows end on Thursday. Each Friday of her Nov / Dec / Jan windows is outside
// every window in BOTH roles (the obligation: no dated row or offer reopens it), each Thursday inside; October's past window is
// unchanged (Fri 10/23 stays inside it); the weekends stay outside
["2026-11-20", "2026-12-18", "2027-01-15"].forEach(d => {
  blocked(R.eligibility(clean, d, P, SARKAR), "outside-window", "10/29: Friday " + d + " primary is outside her window (no Friday call)");
  blocked(R.eligibility(clean, d, B, SARKAR), "outside-window", "10/29: Friday " + d + " backup is outside her window too");
});
["2026-11-19", "2026-12-17", "2027-01-14"].forEach(d => { okElig(R.eligibility(clean, d, P, SARKAR), "10/29: Thursday " + d + " primary is inside"); okElig(R.eligibility(clean, d, B, SARKAR), "10/29: Thursday " + d + " backup is inside"); });
["2026-11-16", "2026-12-14", "2027-01-11"].forEach(d => okElig(R.eligibility(clean, d, P, SARKAR), "10/29: Monday " + d + " starts the window"));
okElig(R.eligibility(clean, "2026-10-23", P, SARKAR), "10/29: October's past window keeps its Friday (unchanged)");
const friRow = makeCtx({ schedule: {}, availabilityRows: SA.seedToAvailabilityRows(seed).concat([{ person_id: SARKAR, kind: "available", role: "any", start_date: "2026-11-20", end_date: "2026-11-20", note: "test", source: "seed" }]) });
blocked(R.eligibility(friRow, "2026-11-20", P, SARKAR), "outside-window", "10/29: a dated available row on Fri 11/20 does not reopen it (a window is an obligation, never lifted by a row - W)");

step("Sarkar window-week SOFT target (the 9/22 fixture: 2 primary days per window week; the seed since 10/29: 3)");
// count = her PRIMARY days in the Mon-Sun week (schedule + assume + the evaluated slot); target 2:
//   a placement at or under the target (0 or 1 OTHER primaries held) -> 'window-week-below-target:2' at -weights.medium (-3),
//   so every day up to the target is wanted (not only the first); over -> 'window-week-over-target:2' at medium x (count - 2)
// pin moved deliberately 10/29: these target-2 mechanics run on SR_SARKAR_922 (the seed's target is 3 since Faraz 10/29 - pinned below)
const softW = (r, prefix) => { const s = r.soft.find(x => x.reason.indexOf(prefix) === 0); return s ? s.weight : null; };
const alone = R.eligibility(clean922, "2026-11-18", P, SARKAR);   // count 1 (this slot only)
okElig(alone, "window Wednesday alone");
eq(softW(alone, "window-week-below-target:2"), -3, "0 other primaries in the week: below-target bonus -3");
lacksSoft(alone, "window-week-over-target", "and no over-target");
const one = makeCtx922({ schedule: { "2026-11-16": { primary: SARKAR } } });
const atTarget = R.eligibility(one, "2026-11-18", P, SARKAR);    // count 2 = target
eq(softW(atTarget, "window-week-below-target:2"), -3, "1 other primary: the slot that reaches the target still earns the bonus (-3 at 0 or 1 others)");
lacksSoft(atTarget, "window-week-over-target", "...and no penalty");
const two = makeCtx922({ schedule: { "2026-11-16": { primary: SARKAR }, "2026-11-20": { primary: SARKAR } } });
const skOver3 = R.eligibility(two, "2026-11-18", P, SARKAR);     // count 3
okElig(skOver3, "a third primary in the window week is still ELIGIBLE (soft, not hard)");
eq(softW(skOver3, "window-week-over-target:2"), 3, "3 primaries: over-target +3 (medium x 1)");
const three = makeCtx922({ schedule: { "2026-11-16": { primary: SARKAR }, "2026-11-17": { primary: SARKAR }, "2026-11-20": { primary: SARKAR } } });
const skOver4 = R.eligibility(three, "2026-11-19", P, SARKAR);   // count 4 (Mon, Tue, Thu, Fri) - Thu-Fri is a 2-run, under her hard 2
okElig(skOver4, "a fourth primary is still eligible");
eq(softW(skOver4, "window-week-over-target:2"), 6, "4 primaries: over-target +6 (medium x 2)");
// countsBackup false: her backup days never count, and a backup placement carries no window-week soft at all
const skBk = makeCtx922({ schedule: { "2026-11-16": { primary: null, backup: SARKAR }, "2026-11-17": { primary: null, backup: SARKAR } } });
eq(softW(R.eligibility(skBk, "2026-11-18", P, SARKAR), "window-week-below-target:2"), -3, "two window backups do not count: the Wednesday primary is still 1 of 2");
lacksSoft(R.eligibility(skBk, "2026-11-18", B, SARKAR), "window-week", "a backup placement carries no window-week soft");
okElig(R.eligibility(skBk, "2026-11-18", B, SARKAR), "...and stays eligible (backup inside a window is allowed, not targeted)");
// Faraz 10/29 on the seed: target 3 - the bonus holds up to the THIRD primary of the week (0, 1 or 2 others), the fourth pays +3;
// her November shape (Mon P, Tue P, Wed B, Thu P) reads the bonus on each of its primaries, and its backup no window-week soft
eq(softW(R.eligibility(clean, "2026-11-18", P, SARKAR), "window-week-below-target:3"), -3, "10/29 seed: a lone window primary earns window-week-below-target:3 (-3)");
const nov3 = makeCtx({ schedule: { "2026-11-16": { primary: SARKAR }, "2026-11-17": { primary: SARKAR } } });
eq(softW(R.eligibility(nov3, "2026-11-19", P, SARKAR), "window-week-below-target:3"), -3, "10/29 seed: Thu 11/19 as her third primary (Mon, Tue held) still earns the bonus - the target is 3");
lacksSoft(R.eligibility(nov3, "2026-11-19", P, SARKAR), "window-week-over-target", "...and pays no over-target");
const novShape = makeCtx({ schedule: { "2026-11-16": { primary: SARKAR }, "2026-11-17": { primary: SARKAR }, "2026-11-19": { primary: SARKAR } } });
lacksSoft(R.eligibility(novShape, "2026-11-18", B, SARKAR), "window-week", "10/29 seed: the Wednesday backup of her November shape carries no window-week soft (countsBackup false)");
const srSeed7 = clone(SA.seedToSurgeonRules(seed)); srSeed7[SARKAR].maxConsecutiveDays = 7;
eq(softW(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srSeed7 }), "2026-11-19", P, SARKAR, { assume: [{ date: "2026-11-16", role: P }, { date: "2026-11-17", role: P }, { date: "2026-11-18", role: P }] }), "window-week-over-target:3"), 3, "10/29 seed (hard limit raised in the clone): a fourth primary pays window-week-over-target:3 +3 (medium x 1)");
// NO hard window-week maximum anywhere: with four primaries ASSUMED in the week a fifth is still eligible
// (maxConsecutiveDays raised to 7 in this clone so the hard consecutive limit stays out of the picture)
const srLongRun = clone(SR_SARKAR_922); srLongRun[SARKAR].maxConsecutiveDays = 7; srLongRun[SARKAR].maxConsecutiveAnyRole = 7;
const fifth = R.eligibility(makeCtx({ schedule: {}, surgeonRules: srLongRun }), "2026-11-18", P, SARKAR, { assume: [{ date: "2026-11-16", role: P }, { date: "2026-11-17", role: P }, { date: "2026-11-19", role: P }, { date: "2026-11-20", role: P }] });
okElig(fifth, "9/22 evening: a fifth primary in the window week is eligible (was window-week-max:4)");
lacks(fifth.hard, "window-week-max", "no hard window-week-max exists any more");
eq(softW(fifth, "window-week-over-target:2"), 9, "5 primaries: over-target +9 (medium x 3)");
// legacy min/max keys in an older blob: ignored with ONE ctx warning, never a hard reason
const srLegacy = clone(SR_SARKAR_922); srLegacy[SARKAR].daysPerWindowWeek = { min: 3, max: 4, minIsSoft: true, countsBackup: true }; srLegacy[SARKAR].maxConsecutiveDays = 7; srLegacy[SARKAR].maxConsecutiveAnyRole = 7;
const legacy = makeCtx({ schedule: {}, surgeonRules: srLegacy });
eq(legacy.warnings.filter(w => /daysPerWindowWeek/.test(w)).length, 1, "legacy daysPerWindowWeek.min/max: exactly one ctx warning: " + JSON.stringify(legacy.warnings));
ok(/surgeonRules\.s6\.daysPerWindowWeek/.test(legacy.warnings.join(" ")) && /ignored/.test(legacy.warnings.join(" ")), "the warning names the path and says ignored");
const legacyFifth = R.eligibility(legacy, "2026-11-18", P, SARKAR, { assume: [{ date: "2026-11-16", role: P }, { date: "2026-11-17", role: P }, { date: "2026-11-19", role: P }, { date: "2026-11-20", role: P }] });
okElig(legacyFifth, "legacy max 4 is not enforced");
lacks(legacyFifth.hard, "window-week-max", "no hard reason from the legacy keys");
lacksSoft(legacyFifth, "window-week", "and no target soft either (min/max carry no target)");
ok(clean.warnings.every(w => !/daysPerWindowWeek/.test(w)), "the shipped seed raises no daysPerWindowWeek warning");

step("Sarkar alternate days (soft) and consecutive (hard)");
const sk2 = makeCtx({ schedule: { "2026-10-20": { primary: SARKAR }, "2026-10-21": { primary: SARKAR } } });
blocked(R.eligibility(sk2, "2026-10-22", P, SARKAR), "max-consecutive:2", "the group-wide hard limit on real primary days still applies (Prompt 12 A)");
// preferAlternateDays: 'consecutive-primary' (medium) when the day before OR after is her primary; replaces the old handoff-partner soft
// pin moved deliberately 10/29: these run on SR_SARKAR_922 (preferAlternateDays true) - the seed has no preferAlternateDays since Faraz 10/29
const cp = R.eligibility(makeCtx922({ schedule: { "2026-11-18": { primary: SARKAR } } }), "2026-11-19", P, SARKAR);
okElig(cp, "Thursday after her Wednesday: eligible");
eq(softW(cp, "consecutive-primary"), 3, "11/18 hers -> 11/19 primary carries consecutive-primary +3 (medium)");
lacksSoft(cp, "handoff-partner", "the handoff-partner soft is gone (handoffPartnerRequired is a diagnostics flag now)");
eq(softW(R.eligibility(makeCtx922({ schedule: { "2026-11-18": { primary: SARKAR } } }), "2026-11-17", P, SARKAR), "consecutive-primary"), 3, "the day BEFORE her primary too");
lacksSoft(R.eligibility(makeCtx922({ schedule: { "2026-11-18": { primary: SARKAR } } }), "2026-11-20", P, SARKAR), "consecutive-primary", "two days apart: no penalty");
lacksSoft(R.eligibility(makeCtx922({ schedule: { "2026-11-18": { primary: null, backup: SARKAR } } }), "2026-11-19", P, SARKAR), "consecutive-primary", "her BACKUP the day before is not a consecutive primary");
lacksSoft(R.eligibility(makeCtx922({ schedule: { "2026-11-18": { primary: SARKAR } } }), "2026-11-19", B, SARKAR), "consecutive-primary", "a backup placement after her primary carries no consecutive-primary (backup-after-primary is the generic soft)");
const srNoAlt = clone(SR_SARKAR_922); srNoAlt[SARKAR].preferAlternateDays = false;
lacksSoft(R.eligibility(makeCtx({ schedule: { "2026-11-18": { primary: SARKAR } }, surgeonRules: srNoAlt }), "2026-11-19", P, SARKAR), "consecutive-primary", "preferAlternateDays false: no penalty (data, not a name branch)");
// the any-role long-run on the 9/22 fixture (maxConsecutiveAnyRole 2): her November shape is a run of 4 -> long-run:4 at 3 x (4 - 2)
const novShape922 = makeCtx922({ schedule: { "2026-11-16": { primary: SARKAR }, "2026-11-17": { primary: SARKAR }, "2026-11-19": { primary: SARKAR } } });
eq(softW(R.eligibility(novShape922, "2026-11-18", B, SARKAR), "long-run:4"), 6, "9/22 fixture: Wed backup inside Mon P / Tue P / Thu P reads long-run:4 (+6)");
// Faraz 10/29 on the seed: no alternate-days soft and no any-role limit - consecutive window days are her pattern
lacksSoft(R.eligibility(makeCtx({ schedule: { "2026-11-18": { primary: SARKAR } } }), "2026-11-19", P, SARKAR), "consecutive-primary", "10/29 seed: no consecutive-primary (preferAlternateDays removed)");
lacksSoft(R.eligibility(novShape, "2026-11-18", B, SARKAR), "long-run", "10/29 seed: her November shape's Wednesday backup reads no long-run (maxConsecutiveAnyRole removed)");
okElig(R.eligibility(novShape, "2026-11-18", B, SARKAR), "10/29 seed: ...and is eligible");
hasSoft(R.eligibility(novShape, "2026-11-18", B, SARKAR), "backup-after-primary", "10/29 seed: the generic backup-after-primary soft stays (group weight)");
const decShape = makeCtx({ schedule: { "2026-12-14": { primary: null, backup: SARKAR }, "2026-12-15": { primary: SARKAR }, "2026-12-17": { primary: null, backup: SARKAR } } });
const dec16 = R.eligibility(decShape, "2026-12-16", P, SARKAR);
okElig(dec16, "10/29 seed: her December shape (Mon B, Tue P, Wed P, Thu B) - Wed 12/16 primary is eligible (2 primaries in a row = her hard limit)");
lacksSoft(dec16, "consecutive-primary", "10/29 seed: ...with no consecutive-primary");
lacksSoft(dec16, "long-run", "10/29 seed: ...and no long-run over the four days");
eq(softW(dec16, "window-week-below-target:3"), -3, "10/29 seed: ...and the target-3 bonus (2 primaries in the week)");
// PR review: every placement of both weeks is ELIGIBLE with the other three held (a soft weight alone cannot stand in for it -
// rules.js keeps the soft list on a schedule-dependent block such as max-consecutive)
const SK_SHAPES = { November: [["2026-11-16", P], ["2026-11-17", P], ["2026-11-18", B], ["2026-11-19", P]], December: [["2026-12-14", B], ["2026-12-15", P], ["2026-12-16", P], ["2026-12-17", B]] };
for (const [wk, shape] of Object.entries(SK_SHAPES)) shape.forEach(([d, role]) => {
  const held = {};
  shape.filter(([o]) => o !== d).forEach(([o, r]) => { held[o] = r === P ? { primary: SARKAR } : { primary: null, backup: SARKAR }; });
  okElig(R.eligibility(makeCtx({ schedule: held }), d, role, SARKAR), "10/29 seed: her " + wk + " shape - " + d + " " + role + " is eligible with the other three held");
});
const dec3 = makeCtx({ schedule: { "2026-12-15": { primary: SARKAR }, "2026-12-17": { primary: SARKAR } } });
blocked(R.eligibility(dec3, "2026-12-16", P, SARKAR), "max-consecutive:2", "10/29 seed: Wed 12/16 between her Tue and Thu primaries is three in a row - the hard limit 2 (why Thu 12/17 went to Acton)");
okElig(R.eligibility(sk2, "2026-10-22", B, SARKAR), "backup after two primaries is legal (primary-only counting)");
// the seed schedule itself: her locked days evaluate as eligible for herself
okElig(R.eligibility(ctx, "2026-10-20", P, SARKAR), "locked self");
okElig(R.eligibility(ctx, "2026-10-22", P, SARKAR), "locked self Thursday");   // windows Mon-Fri since 9/22 evening (was "locked self Saturday" 10/24)
// 9/22 evening: 10/24 came off Sarkar in the seed (locked-open like 10/15) and sits outside her Mon-Fri window
eq([ctx.schedule["2026-10-24"].primary, ctx.schedule["2026-10-24"].primaryLocked], [null, false], "seed: 10/24 primary open, not locked (null slot)");
blocked(R.eligibility(ctx, "2026-10-24", P, SARKAR), "outside-window", "Sarkar is not eligible for the day she came off");

/* ------------------------------------------------ Burchett */
step("Burchett December list (governed month)");
okElig(R.eligibility(clean, "2026-12-01", P, BURCHETT));
okElig(R.eligibility(clean, "2026-12-09", B, BURCHETT));
okElig(R.eligibility(clean, "2026-12-25", P, BURCHETT), "listed holiday day");
blocked(R.eligibility(clean, "2026-12-02", P, BURCHETT), "whitelist-month");
blocked(R.eligibility(clean, "2026-12-08", P, BURCHETT), "whitelist-month", "1st-Tuesday recurring rule does not apply in a governed month (12/1 is the 1st Tue anyway)");
blocked(R.eligibility(clean, "2026-12-08", B, BURCHETT), "whitelist-month", "9/23: his December list governs BOTH roles (9/17 email: the dates he can take primary call or backup) - an unlisted day blocks backup too (before 9/23 this read okElig: a plain entry governed primary only)");
// 9/23 consequence for the published schedule: his generated backups on the unlisted Fri 12/4, Thu 12/10 and Fri 12/18
// are invalid under the both-role entry; his backups on the listed 12/6, 12/19 and 12/20 stand.
["2026-12-04", "2026-12-10", "2026-12-18"].forEach(d => blocked(R.eligibility(clean, d, B, BURCHETT), "whitelist-month", "9/23: published backup " + d + " is off his December list"));
["2026-12-06", "2026-12-19", "2026-12-20"].forEach(d => okElig(R.eligibility(clean, d, B, BURCHETT), "9/23: published backup " + d + " is on his December list"));
blocked(R.eligibility(clean, "2026-12-11", P, BURCHETT), "whitelist-month", "unlisted Friday in a governed month");
// Small items (9/22): an EXPLICIT dated list is never waived on a holiday-unit day - only the recurring
// weekday patterns are. Burchett's December list omits 12/24 on purpose and names 12/25.
const dec24 = R.eligibility(clean, "2026-12-24", P, BURCHETT);
blocked(dec24, "whitelist-month", "Christmas Eve is a holiday-unit day, but 12/24 is missing from his explicit December list: hard");
lacksSoft(dec24, "holiday-waiver:whitelist-month", "no soft waiver for an explicit list either");
okElig(R.eligibility(clean, "2026-12-25", P, BURCHETT), "...while 12/25, which IS on his list, stays eligible");
okElig(R.eligibility(clean, "2026-12-24", P, FIERCE), "a recurring weekday pattern (Fierce's Thursday) is still waived on the same holiday-unit day");
lacks(R.eligibility(clean, "2026-12-24", P, KHAN).hard, "hard-never-weekday", "...and so is Khan's Thursday");
step("Burchett January 2027 is NOT whitelist mode");
okElig(R.eligibility(clean, "2027-01-02", P, BURCHETT), "spill-over date is additive");
okElig(R.eligibility(clean, "2027-01-03", B, BURCHETT), "spill-over date is additive");
okElig(R.eligibility(clean, "2027-01-11", P, BURCHETT), "2nd Monday via recurring whitelist");
okElig(R.eligibility(clean, "2027-01-05", P, BURCHETT), "1st Tuesday");
okElig(R.eligibility(clean, "2027-01-13", P, BURCHETT), "2nd Wednesday");
okElig(R.eligibility(clean, "2027-01-23", P, BURCHETT), "weekend via weekendsAvailable");   // was Sat 1/9 - a vacation from 9/22 evening until 10/10 (withdrawn)
okElig(R.eligibility(clean, "2027-01-08", B, BURCHETT), "Friday backup via weekendsAvailable");
// 9/22 evening (Burchett email): the 2027 weekends he cannot work are seed vacations - both roles blocked, the day before primary only
// pin moved deliberately 10/10: Burchett withdrew 1/9-1/10 and 1/16-1/17/2027. These lines read time-off blocks on Sat 1/9 (primary),
// Sun 1/10 (backup), Sat 1/16 and Sun 1/17 (primary), day-before-vacation on Fri 1/8 primary, and Fri 1/15 open as backup with no
// time-off on primary. The January days now read open in both roles; the vacation pins moved to his 2/12-14 and 4/9-11 weekends
// (both roles, exact hard lists) and the day-before pin to Thu 2/11 with its exact hard list (2/11 also carries
// not-recurring-available, so the whole list is asserted - dropping day-before-vacation still fails it).
["2027-01-08", "2027-01-09", "2027-01-10", "2027-01-15", "2027-01-16", "2027-01-17"].forEach(d => [P, B].forEach(role => okElig(R.eligibility(clean, d, role, BURCHETT), "10/10: " + d + " " + role + " is open again (1/9-1/10 and 1/16-1/17/2027 withdrawn 10/10)")));
["2027-02-12", "2027-02-13", "2027-02-14", "2027-04-09", "2027-04-10", "2027-04-11"].forEach(d => blocked(R.eligibility(clean, d, B, BURCHETT), "time-off:" + d, "Burchett vacation " + d));
["2027-02-12", "2027-02-13", "2027-02-14", "2027-04-09", "2027-04-10", "2027-04-11"].forEach(d => [P, B].forEach(role => eq(R.eligibility(clean, d, role, BURCHETT).hard, ["time-off:" + d], "10/10 (was Sat 1/9, Sun 1/10, 1/16-17): Burchett vacation " + d + " " + role + " - time-off is the only block")));
eq(R.eligibility(clean, "2027-02-11", P, BURCHETT).hard, ["day-before-vacation", "not-recurring-available"], "10/10 (was Fri 1/8): Thu 2/11 primary, the day before the 2/12-14 vacation");
okElig(R.eligibility(clean, "2027-02-11", B, BURCHETT), "10/10 (was Fri 1/8 and 1/15): Thu 2/11 backup is open - the day before a vacation blocks primary only, and 2/11 is not itself a vacation day");
blocked(R.eligibility(clean, "2027-01-04", P, BURCHETT), "not-recurring-available", "1st Monday is not on his recurring list");
blocked(R.eligibility(clean, "2027-01-12", P, BURCHETT), "not-recurring-available", "a Tuesday that is not the 1st");
step("Burchett October import rows");
blocked(R.eligibility(clean, "2026-10-12", P, BURCHETT), "backup-only-row");
okElig(R.eligibility(clean, "2026-10-12", B, BURCHETT));
blocked(R.eligibility(clean, "2026-10-18", P, BURCHETT), "unavailable-row");
blocked(R.eligibility(clean, "2026-10-18", B, BURCHETT), "unavailable-row");
blocked(R.eligibility(clean, "2026-10-13", P, BURCHETT), "whitelist-month");
step("Burchett max consecutive 2 and his hard cap 7");
const bk = makeCtx({ schedule: { "2026-12-12": { primary: BURCHETT }, "2026-12-13": { primary: BURCHETT } } });
blocked(R.eligibility(bk, "2026-12-14", P, BURCHETT), "max-consecutive:2");
const bk14 = R.eligibility(bk, "2026-12-14", B, BURCHETT);
okElig(bk14, "backup is not counted toward consecutive");
hasSoft(bk14, "backup-after-primary");
// pin moved deliberately 10/11: Prompt 32 Burchett's cap is { primary: 7 } (Faraz 10/11: a hard 7 for him, no preferred) -
// was { primary: 8, preferred: 7 }: the 8th primary was eligible with over-preferred-cap:7 and the 9th blocked monthly-cap:8.
const bk6 = {};
["2026-12-01", "2026-12-05", "2026-12-06", "2026-12-09", "2026-12-12", "2026-12-13"].forEach(d => { bk6[d] = { primary: BURCHETT }; });
const b7 = R.eligibility(makeCtx({ schedule: bk6 }), "2026-12-19", P, BURCHETT);
okElig(b7, "Prompt 32: 6 primaries held, the 7th is within his hard 7");
lacksSoft(b7, "over-preferred-cap", "Prompt 32: ...and carries no soft-limit term (his own hard cap has no soft limit and never inherits the group's 7)");
const bk7 = Object.assign({}, bk6, { "2026-12-14": { primary: BURCHETT } });
const bkc = makeCtx({ schedule: bk7 });
const b8 = R.eligibility(bkc, "2026-12-19", P, BURCHETT);
blocked(b8, "monthly-cap:7", "Prompt 32: 7 primaries held, an 8th primary is over his hard 7");
lacksSoft(b8, "over-preferred-cap", "Prompt 32: the hard block is the only cap reason (no soft limit of his own)");
// 9/22 (Prompt 12 K): caps count PRIMARY days only - a backup never trips the cap or the preferred cap.
lacksSoft(R.eligibility(bkc, "2026-12-19", B, BURCHETT), "over-preferred-cap", "K: 7 primaries held, a backup does not carry over-preferred-cap");
okElig(R.eligibility(bkc, "2026-12-19", B, BURCHETT), "K: 7 primaries held (his cap), a backup that month is still eligible (was monthly-cap - caps counted both roles)");
step("K: backup days never count toward the monthly cap");
const bkB = {};
["2026-12-01", "2026-12-05", "2026-12-06", "2026-12-09", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-19"].forEach(d => { bkB[d] = { backup: BURCHETT }; });
const bkBctx = makeCtx({ schedule: bkB });
const p1223 = R.eligibility(bkBctx, "2026-12-23", P, BURCHETT);
okElig(p1223, "K: 8 backup days held in December and 0 primaries -> primary on a listed December day is eligible (was monthly-cap:8)");
lacksSoft(p1223, "over-preferred-cap", "K: 8 backups do not reach the preferred cap either");
okElig(R.eligibility(bkBctx, "2026-12-23", B, BURCHETT), "K: a 9th backup is eligible - no total cap on backup");

/* ------------------------------------------------ Acton */
step("Acton time off and trailing edge");
["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"].forEach(d => {
  blocked(R.eligibility(ctx, d, P, ACTON), "time-off:" + d);
  blocked(R.eligibility(ctx, d, B, ACTON), "time-off:" + d);
});
const vacJan = makeCtx({ schedule: {}, timeOffRows: SA.seedToTimeOffRows(seed).concat([{ person_id: ACTON, start_date: "2027-01-20", end_date: "2027-01-21" }]) }); // synthetic January vacation: since T his real edge 11/18 is a locked published day and 11/18 backup is off his November list
blocked(R.eligibility(vacJan, "2027-01-19", P, ACTON), "day-before-vacation");
okElig(R.eligibility(vacJan, "2027-01-19", B, ACTON), "day before a vacation blocks PRIMARY only");
blocked(R.eligibility(clean, "2026-11-18", P, ACTON), "day-before-vacation", "his real edge: 11/18 is on his November primary list, the vacation rule still blocks primary");
blocked(R.eligibility(ctx, "2026-11-24", P, ACTON), "day-before-vacation", "before the Thanksgiving-week vacation");
// Prompt 12 H (9/22, Faraz): under the open-backup rule both day-before rules stay PRIMARY-only - a standby backup the
// day before a vacation or an Aledo day is acceptable. Pinned in the seed (role lists exactly [primary], note records
// the decision) and in the built ctx; on his real edges the trailing edge never reaches the backup slot (since T his
// 11/18 and 11/24 backups are off his both-role November list, so whitelist-month - not day-before-vacation - is what
// keeps him off them; the January vacation above shows the backup slot eligible).
eq(seed.groupRules.dayBeforeRules.trailingEdgeRoles, [P], "H: seed dayBeforeRules.trailingEdgeRoles is exactly [primary]");
eq(seed.groupRules.dayBeforeRules.aledoDayBeforeRoles, [P], "H: seed dayBeforeRules.aledoDayBeforeRoles is exactly [primary]");
ok(/9\/22/.test(seed.groupRules.dayBeforeRules.note || ""), "H: seed dayBeforeRules.note records the 9/22 decision, got: " + JSON.stringify(seed.groupRules.dayBeforeRules.note));
ok(/standby backup/.test(seed.groupRules.dayBeforeRules.note || ""), "H: seed dayBeforeRules.note says a standby backup the day before is acceptable");
eq(ctx.trailingEdgeRoles, [P], "H: ctx.trailingEdgeRoles from the seed");
eq(ctx.aledoDayBeforeRoles, [P], "H: ctx.aledoDayBeforeRoles from the seed");
lacks(R.eligibility(clean, "2026-11-18", B, ACTON).hard, "day-before-vacation", "H: Acton backup 11/18 (day before his 11/19 vacation) carries no day-before-vacation");
lacks(R.eligibility(clean, "2026-11-24", B, ACTON).hard, "day-before-vacation", "H: Acton backup 11/24 (day before his Thanksgiving-week vacation) carries no day-before-vacation");
step("Acton recurring blacklist and avoid");
// Pinned in January 2027, an ungoverned month: since Prompt 12 T (9/22) November is governed for both of his roles by
// the ER-panel author's published list, so a November day off that list reads whitelist-month before anything recurring.
blocked(R.eligibility(clean, "2027-01-11", P, ACTON), "recurring-unavailable:Mon", "2nd Monday");
// Prompt 23 A FLIP (Faraz 9/30, Acton's 2027 outreach days): this line read blocked(1/25, "recurring-unavailable:Mon", "4th
// Monday") - from January 2027 Maquoketa is the 2nd Monday and the 3rd Wednesday, Aledo the 2nd and 4th Wednesday, so the
// 4th Monday is open in 2027 and stays blocked through 12/31/2026 (the seed's dated entries: start / end on the pattern).
okElig(R.eligibility(clean, "2027-01-25", P, ACTON), "Prompt 23 A: a 2027 4th Monday is no outreach day any more");
blocked(R.eligibility(clean, "2026-12-28", P, ACTON), "recurring-unavailable:Mon", "Prompt 23 A: the 4th Monday of December 2026 is still blocked (end 2026-12-31)");
okElig(R.eligibility(clean, "2027-01-25", B, ACTON), "9/22: outreach days restrict primary only");
okElig(R.eligibility(clean, "2027-01-11", B, ACTON), "9/22: outreach days restrict primary only (a 2027 2nd Monday)");
blocked(R.eligibility(clean, "2027-01-13", P, ACTON), "recurring-unavailable:Wed", "2nd Wednesday");
blocked(R.eligibility(clean, "2027-01-20", P, ACTON), "recurring-unavailable:Wed", "Prompt 23 A: the 3rd Wednesday from 1/1/2027 (Maquoketa)");
okElig(R.eligibility(clean, "2026-12-16", P, ACTON), "Prompt 23 A: a 2026 3rd Wednesday stays open (start 2027-01-01)");
blocked(R.eligibility(clean, "2027-01-27", P, ACTON), "recurring-unavailable:Wed", "4th Wednesday (Aledo from 2027)");
okElig(R.eligibility(clean, "2027-01-18", P, ACTON), "3rd Monday is fine");
okElig(R.eligibility(clean, "2027-01-06", P, ACTON), "1st Wednesday is fine");
const sun8 = R.eligibility(clean, "2027-01-10", P, ACTON);
okElig(sun8); hasSoft(sun8, "recurring-avoid:Sun", "Sunday before the 2nd Monday");
eq(sun8.soft.find(s => s.reason === "recurring-avoid:Sun").weight, 3, "medium = 3");
// Prompt 23 A: the Sunday before a Maquoketa Monday follows the outreach change - before the 4th Monday through 2026 only
lacksSoft(R.eligibility(clean, "2027-01-24", P, ACTON), "recurring-avoid", "Prompt 23 A: the Sunday before a 2027 4th Monday is not avoided");
hasSoft(R.eligibility(clean, "2026-12-27", P, ACTON), "recurring-avoid:Sun", "Prompt 23 A: the Sunday before the 4th Monday of December 2026 still is");
const tue10 = R.eligibility(clean, "2027-01-12", P, ACTON);
// Prompt 12 X FLIP (9/22 evening): before X this read okElig(tue10); hasSoft(tue10, "recurring-avoid:Tue") - Faraz made his
// Tuesday a hard PRIMARY rule (surgeonRules.s3.hardNeverWeekdays ["Tue"], roles ["primary"]); the soft avoid left the seed.
blocked(tue10, "hard-never-weekday:Tue", "X: Acton PRIMARY on an ungoverned Tuesday is hard");
lacksSoft(R.eligibility(clean, "2027-01-17", P, ACTON), "recurring-avoid", "Sunday before the 3rd Monday is not avoided");
okElig(R.eligibility(clean, "2027-01-04", B, ACTON), "a 1st Monday backup (nothing held: no cap or limit reached)");
blocked(R.eligibility(clean, "2026-11-23", P, ACTON), "recurring-unavailable:Mon", "T then Y: a November 4th Monday carries the recurring reason");
// Prompt 12 Y FLIP (9/22 evening): under T this line read has(..., "whitelist-month") (November governed for both roles by the
// relayed list); Faraz ruled that list preferences, so the recurring reason now stands alone.
lacks(R.eligibility(clean, "2026-11-23", P, ACTON).hard, "whitelist-month", "Y: ...and nothing else - November is his recurring rules again");
// pin moved deliberately 10/11: Prompt 32 Acton's explicit null now reads the group default - the soft 7 - instead of no cap
step("Acton: explicit null = the group default (Prompt 32: the soft 7)");
const ak = {};
["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-16"].forEach(d => { ak[d] = { backup: ACTON }; });
okElig(R.eligibility(makeCtx({ schedule: ak }), "2026-11-17", B, ACTON), "10th backup day: backup days never count toward a monthly cap or limit");
lacksSoft(R.eligibility(makeCtx({ schedule: ak }), "2026-11-17", B, ACTON), "over-preferred-cap", "...nor toward the soft limit");
// January 2027 (ungoverned for him): six / seven assumed primaries on days his rules allow, then Thu 1/28
const actJan6 = ["2027-01-04", "2027-01-06", "2027-01-08", "2027-01-14", "2027-01-18", "2027-01-21"].map(d => ({ date: d, role: P }));
const actJan7 = actJan6.concat([{ date: "2027-01-25", role: P }]);
const a7th = R.eligibility(clean, "2027-01-28", P, ACTON, { assume: actJan6 });
okElig(a7th, "Prompt 32: Acton's 7th January primary is eligible");
lacksSoft(a7th, "over-preferred-cap", "Prompt 32: 6 + 1 = 7 is at the group's soft limit, not over it");
const a8th = R.eligibility(clean, "2027-01-28", P, ACTON, { assume: actJan7 });
okElig(a8th, "Prompt 32: Acton's 8th January primary is still eligible - the group's 7 is soft (Faraz 10/11: no hard rule at 7)");
eq(a8th.soft.filter(s => s.reason.indexOf("over-preferred-cap") === 0), [{ reason: "over-preferred-cap:7", weight: 3 }], "Prompt 32: ...with the soft over-preferred-cap:7 at medium (3)");
eq(a8th.hard, [], "Prompt 32: no hard reason at 8 (no hard group cap)");

/* ------------------------------------------------ Khan */
step("Khan weekdays and East");
blocked(R.eligibility(clean, "2026-11-03", P, KHAN), "hard-never-weekday:Tue");
okElig(R.eligibility(clean, "2026-11-03", B, KHAN), "9/22: his OR days restrict primary only");
blocked(R.eligibility(clean, "2026-11-05", P, KHAN), "hard-never-weekday:Thu");
const mon2 = R.eligibility(clean, "2026-11-02", P, KHAN);
okElig(mon2, "Monday with East clear"); hasSoft(mon2, "auto-offer-weekday");
lacksSoft(mon2, "east-unknown", "inside coverage");
okElig(R.eligibility(clean, "2026-11-04", B, KHAN), "Wednesday backup");
// Prompt 23 B2 FLIP (Faraz 9/30): this line read okElig for each of 11/6, 11/7, 11/8 on its own. With noLoneWeekendDay his
// Saturday and Sunday come as a pair: alone each is the hard lone-weekend-day; with the partner held (assume) both pass;
// the Friday stands alone (standaloneFriday).
okElig(R.eligibility(clean, "2026-11-06", P, KHAN), "weekend Friday on its own (B2)");
blocked(R.eligibility(clean, "2026-11-07", P, KHAN), "lone-weekend-day:Sat", "B2: a lone Saturday");
blocked(R.eligibility(clean, "2026-11-08", P, KHAN), "lone-weekend-day:Sun", "B2: a lone Sunday");
okElig(R.eligibility(clean, "2026-11-07", P, KHAN, { assume: [{ date: "2026-11-08", role: P }] }), "B2: Saturday with his Sunday");
okElig(R.eligibility(clean, "2026-11-08", P, KHAN, { assume: [{ date: "2026-11-07", role: P }] }), "B2: Sunday with his Saturday");
const busy = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2026-11-02", "2026-11-07"] } });
blocked(R.eligibility(busy, "2026-11-02", P, KHAN), "east-busy");
okElig(R.eligibility(busy, "2026-11-02", B, KHAN), "backup allowed on an East day");
okElig(R.eligibility(busy, "2026-11-06", P, KHAN));
blocked(R.eligibility(busy, "2026-11-07", P, KHAN), "east-busy");
okElig(R.eligibility(busy, "2026-11-07", B, KHAN));
// Prompt 23 B2 FLIP: this line read okElig(busy, 11/8 primary). An East-busy Saturday does not complete the Silvis pair - the
// rule is about his Silvis shapes - so a Silvis Sunday alone after a DSG Saturday is a lone Sunday (his own dated row lifts it).
blocked(R.eligibility(busy, "2026-11-08", P, KHAN), "lone-weekend-day:Sun", "B2: a Silvis Sunday after an East-busy Saturday is still a lone Sunday");
okElig(R.eligibility(busy, "2026-11-08", B, KHAN), "B2 is a primary rule: backup on the Sunday stays open");
const busySet = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: new Set(["2026-11-02"]) } });
blocked(R.eligibility(busySet, "2026-11-02", P, KHAN), "east-busy", "Set input accepted");
step("Khan East forecast and unknown coverage");
// Prompt 12 C (9/22): the forecast is consulted only OUTSIDE the published coverage
// (EAST_COVER ends 2027-01-31) - these Wednesdays are in February 2027.
const fc = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-03": 0.7, "2027-02-10": 0.2, "2027-02-17": 0.5 } } });
blocked(R.eligibility(fc, "2027-02-03", P, KHAN), "east-forecast-busy:0.70");
okElig(R.eligibility(fc, "2027-02-03", B, KHAN), "forecast never blocks backup");
blocked(R.eligibility(fc, "2027-02-17", P, KHAN), "east-forecast-busy", "threshold is inclusive (>= 0.5)");
const fc11 = R.eligibility(fc, "2027-02-10", P, KHAN);
okElig(fc11); hasSoft(fc11, "east-forecast:0.20");
eq(fc11.soft.find(s => s.reason.startsWith("east-forecast")).weight, 2);
lacksSoft(fc11, "east-unknown", "a forecast entry outside coverage is not 'unknown'");
const unk = R.eligibility(clean, "2027-02-03", P, KHAN); // Wednesday outside coverage (ends 2027-01-31)
okElig(unk); hasSoft(unk, "east-unknown");
eq(unk.soft.find(s => s.reason === "east-unknown").weight, 1);
lacksSoft(R.eligibility(clean, "2027-02-03", B, KHAN), "east-unknown", "unknown only matters for the role East blocks");
const noCover = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, eastDerived: DERIVED }));
hasSoft(R.eligibility(noCover, "2026-11-02", P, KHAN), "east-unknown", "no coverage at all = unknown everywhere");
ok(R.eligibility(noCover, "2026-11-02", P, KHAN).ok, "unknown is never silently busy");

/* ------------------------------------------------ Philip */
step("Philip Aledo and available weeks");
blocked(R.eligibility(clean, "2026-11-03", P, PHILIP), "day-before-aledo", "Tue before the 1st Wed");
lacks(R.eligibility(clean, "2026-11-03", B, PHILIP).hard, "day-before-aledo", "primary-only");
blocked(R.eligibility(clean, "2026-11-19", P, PHILIP), "day-before-aledo", "Thu before the 3rd-week Fri (11/20)");
lacks(R.eligibility(clean, "2026-11-19", B, PHILIP).hard, "day-before-aledo");
blocked(R.eligibility(clean, "2026-11-17", P, PHILIP), "day-before-aledo", "Tue before the 3rd Wed");
okElig(R.eligibility(clean, "2026-11-10", P, PHILIP), "Tue in an available week, 2nd Wed is not Aledo");
lacksSoft(R.eligibility(clean, "2026-11-10", P, PHILIP), "aledo-week");
okElig(R.eligibility(clean, "2026-11-12", P, PHILIP), "Thu 11/12 in week 11/9 (primary; 11/13 is not an Aledo day)");
blocked(R.eligibility(clean, "2026-11-12", B, PHILIP), "derived-lock-held:s5", "backup that week is Fierce's derived lock");
blocked(R.eligibility(clean, "2026-11-04", P, PHILIP), "outside-available-weeks", "week of 11/2 is not on his list");
okElig(R.eligibility(clean, "2026-11-04", B, PHILIP), "9/22: the weeks whitelist restricts primary only");
blocked(R.eligibility(clean, "2026-11-30", P, PHILIP), "outside-available-weeks");
// Small items (9/22, review): his weeks list is an EXPLICIT dated list too - never waived on a holiday-unit day.
// Memorial Day 2027 (Mon 5/31) is a holiday-unit day outside every listed week (5/24 covers 5/24-5/30).
const memorial27 = R.eligibility(clean, "2027-05-31", P, PHILIP);
blocked(memorial27, "outside-available-weeks", "Memorial Day 2027 sits outside his listed weeks: hard although it is a holiday-unit day");
lacksSoft(memorial27, "holiday-waiver", "no soft holiday waiver for an explicit weeks list");
okElig(R.eligibility(clean, "2027-05-31", B, PHILIP), "...backup that day is still open (the weeks list restricts primary only)");
okElig(R.eligibility(clean, "2027-05-25", P, PHILIP), "Tue 5/25 inside the listed week of 5/24 (5/26 is the 4th Wed, not Aledo)");
okElig(R.eligibility(clean, "2026-11-26", P, PHILIP), "Thanksgiving 11/26 is inside his listed week of 11/23: eligible as before");
okElig(R.eligibility(clean, "2026-12-08", B, PHILIP), "week of 12/7 (backup; primary that week is Fierce's derived lock)");
blocked(R.eligibility(clean, "2026-12-08", P, PHILIP), "derived-lock-held:s5");
const aledoWeek = R.eligibility(clean, "2026-12-14", P, PHILIP); // week of 12/14 contains 3rd Wed 12/16 + Fri 12/18 (not on his list anyway)
blocked(aledoWeek, "outside-available-weeks");
hasSoft(aledoWeek, "aledo-week", "strong soft on the Aledo week is reported even when hard-blocked");
eq(aledoWeek.soft.find(s => s.reason === "aledo-week").weight, 10, "strong = 10");
step("Philip October: lists are additive, day-before rules from the hand schedule");
blocked(R.eligibility(clean, "2026-10-15", P, PHILIP), "time-off:2026-10-15");
blocked(R.eligibility(clean, "2026-10-14", P, PHILIP), "day-before-vacation");
okElig(R.eligibility(clean, "2026-10-14", B, PHILIP), "he was backup 10/14 in the hand schedule");
blocked(R.eligibility(clean, "2026-10-22", P, PHILIP), "day-before-aledo", "Thu 10/22 before Aledo Friday 10/23");
okElig(R.eligibility(clean, "2026-10-22", B, PHILIP), "he was backup 10/22 in the hand schedule");
// Prompt 12 H (9/22): day-before-Aledo stays PRIMARY-only under the open-backup rule - a standby backup the day before
// an Aledo day is acceptable (his November edges too: Tue 11/03 and 11/17, Thu 11/19).
["2026-11-03", "2026-11-17", "2026-11-19", "2026-10-22"].forEach(d => {
  blocked(R.eligibility(clean, d, P, PHILIP), "day-before-aledo", "H: Philip primary " + d);
  lacks(R.eligibility(clean, d, B, PHILIP).hard, "day-before-aledo", "H: Philip backup " + d);
  okElig(R.eligibility(clean, d, B, PHILIP), "H: Philip backup " + d + " the day before an Aledo day is eligible");
});
blocked(R.eligibility(clean, "2026-10-23", B, PHILIP), "no-backup-row");
okElig(R.eligibility(clean, "2026-10-13", P, PHILIP), "October primary list day");
step("Philip backup caps");
const pb = {};
["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].forEach(d => { pb[d] = { backup: PHILIP }; });
blocked(R.eligibility(makeCtx({ schedule: pb }), "2026-12-21", B, PHILIP), "backup-cap:7");
okElig(R.eligibility(makeCtx({ schedule: pb }), "2026-12-21", P, PHILIP), "the backup cap does not touch primary (no primary held - Prompt 32: far under the group's soft 7)");
lacksSoft(R.eligibility(makeCtx({ schedule: pb }), "2026-12-21", P, PHILIP), "over-preferred-cap", "Prompt 32: 7 backups never count toward the soft limit");
const pw = makeCtx({ schedule: { "2026-12-12": { backup: PHILIP } } });
blocked(R.eligibility(pw, "2026-12-26", B, PHILIP), "backup-weekend-cap:1", "second backup weekend in the month");
okElig(R.eligibility(pw, "2026-12-13", B, PHILIP), "same weekend counts once");
okElig(R.eligibility(pw, "2026-12-22", B, PHILIP), "a weekday backup is not a weekend");
step("Philip max one major holiday");
const pm = makeCtx({ schedule: { "2026-12-24": { primary: PHILIP }, "2026-12-25": { primary: PHILIP } } });
blocked(R.eligibility(pm, "2026-12-31", P, PHILIP), "max-major-holidays:1");
blocked(R.eligibility(pm, "2027-01-01", B, PHILIP), "max-major-holidays:1", "either role counts");
okElig(R.eligibility(clean, "2026-12-31", P, PHILIP), "first major holiday is fine");
okElig(R.eligibility(pm, "2026-12-25", P, PHILIP), "re-evaluating a held day of the same unit does not double count");

/* ------------------------------------------------ Fierce */
step("Fierce weekday pattern outside derived weeks");
const noDerived = makeCtx({ schedule: {}, eastDerived: [] });
blocked(R.eligibility(noDerived, "2026-11-10", P, FIERCE), "weekday-pattern:Tue", "11/10 with no derived week");
okElig(R.eligibility(noDerived, "2026-11-10", B, FIERCE), "9/22: a Clinton Tuesday is open for backup");
blocked(R.eligibility(clean, "2026-11-17", P, FIERCE), "weekday-pattern:Tue", "Tuesday outside a derived week");
okElig(R.eligibility(clean, "2026-11-17", B, FIERCE), "9/22: backup on a Clinton Tuesday");
okElig(R.eligibility(clean, "2026-11-05", B, FIERCE), "9/22: backup on a Clinton Thursday");
blocked(R.eligibility(clean, "2026-11-02", P, FIERCE), "weekday-pattern:Mon");
okElig(R.eligibility(clean, "2026-11-02", B, FIERCE), "Monday backup only");
blocked(R.eligibility(clean, "2026-11-06", P, FIERCE), "weekend-block-only");
blocked(R.eligibility(clean, "2026-11-07", P, FIERCE), "weekend-block-only", "Saturday standalone too");
okElig(R.eligibility(clean, "2026-11-06", P, FIERCE, { asBlockMember: true, assume: [{ date: "2026-11-07", role: P }, { date: "2026-11-08", role: P }] }), "Friday as the start of a Fri+Sat+Sun block");
okElig(R.eligibility(clean, "2026-11-08", P, FIERCE, { asBlockMember: true }), "block member flag alone relaxes the rule");
const wed18 = R.eligibility(clean, "2026-11-18", P, FIERCE);
okElig(wed18);
ok(wed18.soft.some(s => s.reason === "preferred" && s.weight === -1), "Wednesday carries a 'preferred' negative-weight soft entry: " + JSON.stringify(wed18.soft));
step("Fierce derived-week locks");
blocked(R.eligibility(clean, "2026-11-11", P, FIERCE), "derived-lock:backup", "Wed of his East-primary week is forced to Silvis backup");
okElig(R.eligibility(clean, "2026-11-11", B, FIERCE));
okElig(R.eligibility(clean, "2026-11-10", B, FIERCE), "Tue inside the derived week: the pattern does not apply");
blocked(R.eligibility(clean, "2026-11-11", B, PHILIP), "derived-lock-held:s5", "nobody else takes his derived slot (Philip: week of 11/9 is on his list; Burchett's 11/11 backup is off his November list since T)");
okElig(R.eligibility(clean, "2026-11-11", P, BURCHETT), "the other role is open");
blocked(R.eligibility(clean, "2026-12-09", B, FIERCE), "derived-lock:primary", "East backup week -> Silvis primary");
okElig(R.eligibility(clean, "2026-12-09", P, FIERCE));
okElig(R.eligibility(clean, "2026-12-13", P, FIERCE), "Sunday of a derived primary week (7 days, max consecutive 7)");
// import lock beats the derived lock
const ovr = makeCtx({ schedule: { "2026-11-11": { primary: null, backup: BURCHETT, backupLocked: true, primaryLocked: false } } });
okElig(R.eligibility(ovr, "2026-11-11", B, BURCHETT), "import lock holder stays");
blocked(R.eligibility(ovr, "2026-11-11", B, FIERCE), "slot-locked:s2");
lacks(R.eligibility(ovr, "2026-11-11", P, FIERCE).hard, "derived-lock", "the overridden derived lock no longer forces him");
// derivation starts at deriveFrom (2026-11-02): an October week is not derived
const octDerived = makeCtx({ schedule: {}, eastDerived: [{ weekMonday: "2026-10-12", surgeonId: FIERCE, silvisRole: "primary" }] });
lacks(R.eligibility(octDerived, "2026-10-14", B, FIERCE).hard, "derived-lock", "October is not derived (single locked day in the import instead)");
step("Fierce 14-day cap counting East days");
// 9/22 (Prompt 12 K): his 14 counts Silvis PRIMARY days plus the days of his East
// PRIMARY week (derived Silvis backup, 11/9-11/15). Backup days on either site and
// a Khan-style East busy-day set never count.
const capFree = makeCtx({ schedule: {} });
okElig(R.eligibility(capFree, "2026-11-04", P, FIERCE), "7 East primary-week days + 1 = 8");
const capBusy = makeCtx({ schedule: {}, eastBusyDays: { [FIERCE]: ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"] } });
okElig(R.eligibility(capBusy, "2026-11-04", P, FIERCE), "K: an East busy-day set is not an East primary week - it does not count (was monthly-cap:14 at 7 + 7 + 1)");
// November arithmetic pinned against 14: 7 East primary-week days + N Silvis primaries (assume-slots on non-adjacent days).
const sixP = ["2026-11-02", "2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25", "2026-11-27"].map(d => ({ date: d, role: P }));
const sevenP = sixP.concat([{ date: "2026-11-30", role: P }]);
okElig(R.eligibility(capFree, "2026-11-04", P, FIERCE, { assume: sixP }), "K: 7 East primary-week days + 6 Silvis primaries + this one = 14 exactly");
blocked(R.eligibility(capFree, "2026-11-04", P, FIERCE, { assume: sevenP }), "monthly-cap:14", "K: 7 + 7 + 1 = 15");
okElig(R.eligibility(capFree, "2026-11-16", B, FIERCE, { assume: sevenP }), "K: at 14 primaries a backup is still eligible - backup days never count");
okElig(R.eligibility(capFree, "2026-12-02", P, FIERCE, { assume: sevenP }), "December is a fresh month");
// A Silvis backup held on an East primary-week day is the same day, never counted twice.
const capDistinct = makeCtx({ schedule: { "2026-11-09": { backup: FIERCE }, "2026-11-10": { backup: FIERCE } } });
okElig(R.eligibility(capDistinct, "2026-11-04", P, FIERCE, { assume: sixP }), "K: 7 (with two of them held as Silvis backup) + 6 + 1 = 14 exactly");
// His East BACKUP week 12/7-12/13 is Silvis primary: those 7 count as Silvis primaries, nothing is added for East.
const decHeld = {};
for (let k = 0; k < 7; k++) decHeld[R.rdAddDays("2026-12-07", k)] = { primary: FIERCE };
const decCtx = makeCtx({ schedule: decHeld });
const decSix = ["2026-12-02", "2026-12-18", "2026-12-21", "2026-12-23", "2026-12-28", "2026-12-30"].map(d => ({ date: d, role: P }));
okElig(R.eligibility(decCtx, "2026-12-16", P, FIERCE, { assume: decSix }), "K: 7 Silvis primaries of the derived week + 6 + this one = 14");
blocked(R.eligibility(decCtx, "2026-12-16", P, FIERCE, { assume: decSix.concat([{ date: "2026-12-04", role: P }]) }), "monthly-cap:14", "K: 7 + 7 + 1 = 15 in December");
step("K: legacy monthlyCap.total alias and the group default");
const srLeg = clone(seed.surgeonRules); srLeg[ACTON].monthlyCap = { total: 5 };
const legCtx = makeCtx({ schedule: {}, surgeonRules: srLeg });
eq(R.monthlyCapFor(legCtx, ACTON), { primary: 5, preferred: null, total: 5 }, "K: monthlyCap { total: 5 } behaves like { primary: 5 }");
ok(legCtx.warnings.some(w => w.indexOf(ACTON) >= 0 && /monthlyCap\.total/.test(w)), "K: buildContext warns once per surgeon still on the legacy total key: " + JSON.stringify(legCtx.warnings));
const fourP = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-10"].map(d => ({ date: d, role: P }));
okElig(R.eligibility(legCtx, "2026-11-16", P, ACTON, { assume: fourP }), "K: 4 + 1 = 5 within the aliased cap");
blocked(R.eligibility(legCtx, "2026-11-16", P, ACTON, { assume: fourP.concat([{ date: "2026-11-12", role: P }]) }), "monthly-cap:5", "K: the aliased cap blocks the 6th primary");
okElig(R.eligibility(legCtx, "2026-11-17", B, ACTON, { assume: fourP.concat([{ date: "2026-11-12", role: P }]) }), "K: and never a backup (11/17 is on his November backup list)");
const grLeg = clone(seed.groupRules); grLeg.defaultMonthlyCap = { total: 8 };
const grCtx = makeCtx({ schedule: {}, groupRules: grLeg });
eq(R.monthlyCapFor(grCtx, PHILIP).primary, 8, "K: groupRules.defaultMonthlyCap { total: 8 } still yields 8");
ok(grCtx.warnings.some(w => /defaultMonthlyCap\.total/.test(w)), "K: and warns about the legacy group key: " + JSON.stringify(grCtx.warnings));
const legStr = clone(seed.surgeonRules); legStr[FIERCE].monthlyCap = { primary: 14, countsEastDays: "distinct-days" };
ok(makeCtx({ schedule: {}, surgeonRules: legStr }).per[FIERCE].countsEastDays === true, "K: the legacy countsEastDays string 'distinct-days' still reads as true");

step("Prompt 32 (Faraz 10/11): the cap reading - absent / null = the group default, \"none\" = no limit, a number = hard, an object = own hard + own soft, anything else = a warning and the default");
// Every value on Acton (s3) against a group default; capRead = what monthlyCapFor reports without the total alias.
const capRead = (c, id) => { const m = R.monthlyCapFor(c, id); return { primary: m.primary, preferred: m.preferred }; };
const capCtx = (mc, dmc) => {
  const sr = clone(SA.seedToSurgeonRules(seed));
  if (mc === undefined) delete sr[ACTON].monthlyCap; else sr[ACTON].monthlyCap = mc;
  const gr = clone(seed.groupRules);
  if (dmc === undefined) delete gr.defaultMonthlyCap; else gr.defaultMonthlyCap = dmc;
  return makeCtx({ schedule: {}, surgeonRules: sr, groupRules: gr });
};
const capWarn = (c) => c.warnings.filter(w => /monthlyCap/.test(w));
// (a) under the seed's group default { preferred: 7 } (soft 7, no hard group cap)
const G7 = { preferred: 7 };
[
  [undefined, { primary: null, preferred: 7 }, "absent key = the group default"],
  [null, { primary: null, preferred: 7 }, "explicit null = the group default (was: no cap)"],
  ["none", { primary: null, preferred: null }, "\"none\" = no limit at all (the explicit no-limit)"],
  [5, { primary: 5, preferred: null }, "a number = that hard cap, no soft limit"],
  [{ primary: 6 }, { primary: 6, preferred: null }, "an object with its own hard cap and no preferred: no soft limit (the group's 7 is not inherited)"],
  [{ primary: 6, preferred: 4 }, { primary: 6, preferred: 4 }, "own hard + own soft"],
  [{ preferred: 5 }, { primary: null, preferred: 5 }, "own soft only: the group's hard default (none) + the own soft 5"],
  [{}, { primary: null, preferred: 7 }, "an empty object = the group default, soft limit included"],
  [{ countsEastDays: true }, { primary: null, preferred: 7 }, "an object with neither number = the group default, soft limit included"],
  [{ total: 6 }, { primary: 6, preferred: null }, "the legacy total is an own hard cap (warned): no soft limit inherited"],
].forEach(([mc, want, msg]) => {
  const c = capCtx(mc, G7);
  eq(capRead(c, ACTON), want, "Prompt 32: monthlyCap " + JSON.stringify(mc) + " - " + msg);
  if (!(mc && typeof mc === "object" && "total" in mc)) eq(capWarn(c), [], "Prompt 32: monthlyCap " + JSON.stringify(mc) + " is well formed - no warning");
});
eq(capCtx({}, G7).per[ACTON].countsEastDays, false, "an empty object counts no East days");
eq(capCtx({ countsEastDays: true }, G7).per[ACTON].countsEastDays, true, "an object without numbers still carries countsEastDays");
// anything else: a buildContext warning and the group default - never the silently-uncapped hole of the pre-32 reading
["8", true, false, [], [8], "None", "no limit"].forEach((bad) => {
  const c = capCtx(bad, G7);
  eq(capRead(c, ACTON), { primary: null, preferred: 7 }, "Prompt 32: an unreadable monthlyCap " + JSON.stringify(bad) + " reads as the group default (was: silently uncapped)");
  const w = capWarn(c);
  ok(w.length === 1 && w[0].indexOf("surgeonRules." + ACTON + ".monthlyCap") === 0 && w[0].indexOf(JSON.stringify(bad)) >= 0 && /group default/.test(w[0]), "Prompt 32: ...with one warning naming the key and the value: " + JSON.stringify(w));
});
// the soft limit and the hard cap in eligibility(): soft over the group's 7, nothing for "none", hard at an own number
const a7 = (c) => R.eligibility(c, "2027-01-28", P, ACTON, { assume: actJan7 });
eq(a7(capCtx(null, G7)).soft.filter(s => /^over-preferred-cap/.test(s.reason)), [{ reason: "over-preferred-cap:7", weight: 3 }], "Prompt 32: null - the 8th primary carries the group's soft over-preferred-cap:7");
okElig(a7(capCtx("none", G7)), "Prompt 32: \"none\" - the 8th primary is eligible");
lacksSoft(a7(capCtx("none", G7)), "over-preferred-cap", "Prompt 32: \"none\" - ...with no soft-limit term");
blocked(a7(capCtx(7, G7)), "monthly-cap:7", "Prompt 32: a number 7 - the 8th primary is hard-blocked");
lacksSoft(a7(capCtx({ primary: 7 }, G7)), "over-preferred-cap", "Prompt 32: { primary: 7 } - no soft term besides the hard block");
blocked(a7(capCtx({ primary: 7 }, G7)), "monthly-cap:7", "Prompt 32: { primary: 7 } - the 8th primary is hard-blocked");
// (b) group default variants: hard + soft, the legacy hard-only shape, the legacy total, none at all, a malformed soft value
const G97 = { primary: 9, preferred: 7 };
eq([capRead(capCtx(null, G97), ACTON), capRead(capCtx(null, G97), PHILIP), capRead(capCtx(null, G97), BURCHETT), capRead(capCtx({ preferred: 5 }, G97), ACTON), capRead(capCtx({ countsEastDays: true }, G97), ACTON), capRead(capCtx("none", G97), ACTON)],
  [{ primary: 9, preferred: 7 }, { primary: 9, preferred: 7 }, { primary: 7, preferred: null }, { primary: 9, preferred: 5 }, { primary: 9, preferred: 7 }, { primary: null, preferred: null }],
  "Prompt 32: group { primary: 9, preferred: 7 } - null / absent take both, an own hard cap neither soft, an own soft keeps the group's hard, \"none\" neither");
eq([capCtx(null, G97).defaultCap, capCtx(null, G97).defaultPreferred], [9, 7], "Prompt 32: ctx.defaultCap 9 / ctx.defaultPreferred 7");
blocked(R.eligibility(capCtx(null, G97), "2027-01-28", P, ACTON, { assume: actJan7.concat(["2027-01-01", "2027-01-11"].map(d => ({ date: d, role: P }))) }), "monthly-cap:9", "Prompt 32: null under a group hard 9 - the 10th primary is hard-blocked");
eq(capRead(capCtx(null, { primary: 8 }), ACTON), { primary: 8, preferred: null }, "Prompt 32: under the pre-32 group default { primary: 8 } an explicit null is capped at 8 (it was uncapped)");
eq(capRead(capCtx(null, { total: 8 }), ACTON), { primary: 8, preferred: null }, "Prompt 32: the legacy group total still reads as the hard default");
eq([capRead(capCtx(null, undefined), ACTON), capRead(capCtx(undefined, undefined), PHILIP), capCtx(null, undefined).defaultPreferred], [{ primary: null, preferred: null }, { primary: null, preferred: null }, null], "Prompt 32: no group default at all - null and absent mean no limit");
eq(capWarn(capCtx(null, undefined)), [], "...and no warning");
[0, -1, "7", true].forEach((badP) => {
  const c = capCtx(null, { preferred: badP });
  eq([c.defaultPreferred, capRead(c, ACTON)], [null, { primary: null, preferred: null }], "Prompt 32: a group soft limit " + JSON.stringify(badP) + " is not a positive number - no group soft limit");
  ok(c.warnings.some(w => w.indexOf("groupRules.defaultMonthlyCap.preferred") === 0 && w.indexOf(JSON.stringify(badP)) >= 0), "Prompt 32: ...and buildContext warns about it: " + JSON.stringify(c.warnings));
});
eq(capWarn(capCtx(null, { preferred: null })), [], "Prompt 32: an explicit null group soft limit = none, no warning");

/* ------------------------------------------------ holidays */
/* ------------------------------------------------ Prompt 12 A (9/22): consecutive-day rules */
// Seed pins: the holiday-unit collapse is a per-surgeon opt-in (Khan only); the
// any-role soft limit is per surgeon; the old group key is gone.
step("Prompt 12 A seed: per-surgeon consecutive keys");
ok(!("unitExemptFromMaxConsecutive" in seed.groupRules.holidays), "groupRules.holidays.unitExemptFromMaxConsecutive must be gone from the seed");
eq([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].map(id => seed.surgeonRules[id].holidayUnitCountsAsOneDay), [true, false, false, false, false, false], "only Khan opted in to the unit collapse");
eq([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].map(id => seed.surgeonRules[id].maxConsecutiveDays), [3, 2, 3, 4, 7, 2], "hard primary-only limits");
// pin moved deliberately 10/29 (Prompt 33, Faraz): Sarkar's soft any-role limit was removed (was 2) - she is on call Mon-Thu of a window week
eq([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].map(id => seed.surgeonRules[id].maxConsecutiveAnyRole), [4, 3, 4, 4, 7, undefined], "soft any-role limits (Sarkar none since Faraz 10/29; 2 from 9/22)");
eq(SR_SARKAR_922[SARKAR].maxConsecutiveAnyRole, 2, "...and the 9/22 fixture keeps her 2 for the long-run pins");
eq(seed.groupRules.weights.longRunPerDay, 3, "longRunPerDay = the medium weight");
eq(R.defaultWeights().longRunPerDay, 3, "engine default for longRunPerDay (older blobs without the key)");
const srNoCollapse = clone(SA.seedToSurgeonRules(seed)); srNoCollapse[KHAN].holidayUnitCountsAsOneDay = false;

step("Prompt 12 A: the hard max-consecutive counts REAL primary days unless the surgeon opted in");
// Burchett (max 2, no opt-in): locked primary 12/30 + 12/31 (both on his December list) -> 1/1 primary is a third real day.
// Before Prompt 12 A the New Year unit (12/31 + 1/1) collapsed to one commitment for everyone and 1/1 was ok.
const burNY = makeCtx({ schedule: { "2026-12-30": { primary: BURCHETT, primaryLocked: true }, "2026-12-31": { primary: BURCHETT, primaryLocked: true } } });
blocked(R.eligibility(burNY, "2027-01-01", P, BURCHETT), "max-consecutive:2", "Burchett 12/30 + 12/31 + 1/1 = 3 real primary days > 2");
okElig(R.eligibility(makeCtx({ schedule: { "2026-12-31": { primary: BURCHETT, primaryLocked: true } } }), "2027-01-01", P, BURCHETT), "12/31 + 1/1 = 2 real days is his limit, not over it");
const burNYb = R.eligibility(burNY, "2027-01-01", B, BURCHETT);
okElig(burNYb, "the hard limit stays primary-only: backup on 1/1 after two primaries is allowed");
lacksSoft(burNYb, "long-run", "12/30 P + 12/31 P + 1/1 B = 3 any-role days = his soft limit 3, no penalty");
const burNY3 = makeCtx({ schedule: { "2026-12-30": { primary: BURCHETT }, "2026-12-31": { primary: BURCHETT }, "2027-01-01": { backup: BURCHETT } } });
const bur0102 = R.eligibility(burNY3, "2027-01-02", B, BURCHETT);
okElig(bur0102, "a 4th any-role day is legal...");
hasSoft(bur0102, "long-run:4", "...but carries the long-run penalty");
eq((bur0102.soft.find(s => s.reason === "long-run:4") || {}).weight, 3, "weight = longRunPerDay * (4 - 3)");
// Review 9/22 (item A, fix stage): talliesFor reports the REAL run touching the month, followed across the
// month edges like helpers ttTotalsFor - Burchett 12/30 -> 1/1 reads 3 in December AND in January, not 2 / 1
// (the month cut was one of the two reasons the old "Max consec. 2" column hid that run). Counts stay month-scoped.
const burNY3d = makeCtx({ schedule: { "2026-12-30": { primary: BURCHETT, primaryLocked: true }, "2026-12-31": { primary: BURCHETT, primaryLocked: true }, "2027-01-01": { primary: BURCHETT, primaryLocked: true } } });
const burDec = R.talliesFor(burNY3d, BURCHETT, "2026-12"), burJan = R.talliesFor(burNY3d, BURCHETT, "2027-01");
eq([burDec.maxConsecutive, burDec.maxConsecutiveAnyRole], [3, 3], "talliesFor December follows Burchett's 12/30 -> 1/1 primary run across the month edge");
eq([burJan.maxConsecutive, burJan.maxConsecutiveAnyRole], [3, 3], "talliesFor January sees the same 3-day run from its side");
eq([burDec.primary, burJan.primary, burDec.total, burJan.total], [2, 1, 2, 1], "the counts stay month-scoped");
const burMixDec = R.talliesFor(burNY3, BURCHETT, "2026-12"), burMixJan = R.talliesFor(burNY3, BURCHETT, "2027-01");
eq([burMixDec.maxConsecutive, burMixDec.maxConsecutiveAnyRole], [2, 3], "12/30 P + 12/31 P + 1/1 B: December primary run 2, any-role run 3 across the edge");
eq([burMixJan.maxConsecutive, burMixJan.maxConsecutiveAnyRole], [0, 3], "January: no primary run, the any-role run through 1/1 is still 3");

step("Prompt 12 A: Khan's opt-in - the Thanksgiving unit is one day, the real days around it still count");
const khanTg = {}; ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"].forEach(d => { khanTg[d] = { primary: KHAN, primaryLocked: true }; });
const k1sched = Object.assign({ "2026-11-25": { primary: KHAN } }, khanTg);
okElig(R.eligibility(makeCtx({ schedule: k1sched }), "2026-11-30", P, KHAN), "11/25 + unit(1) + 11/30 = 3 commitments = his max 3");
blocked(R.eligibility(makeCtx({ schedule: Object.assign({ "2026-11-24": { primary: KHAN } }, k1sched) }), "2026-11-30", P, KHAN), "max-consecutive:3", "11/24 + 11/25 + unit(1) + 11/30 = 4 > 3");
blocked(R.eligibility(makeCtx({ schedule: k1sched, surgeonRules: srNoCollapse }), "2026-11-30", P, KHAN), "max-consecutive:3", "without his opt-in the unit is 4 real days: 11/25 + 4 + 11/30 = 6");
const k1b = R.eligibility(makeCtx({ schedule: k1sched }), "2026-11-30", B, KHAN);
okElig(k1b); lacksSoft(k1b, "long-run", "any-role with his opt-in: 11/25 + unit(1) + 11/30 B = 3 <= his soft limit 4");
const k1bReal = R.eligibility(makeCtx({ schedule: k1sched, surgeonRules: srNoCollapse }), "2026-11-30", B, KHAN);
hasSoft(k1bReal, "long-run:6", "without the opt-in the same shape is 6 real any-role days");
eq((k1bReal.soft.find(s => s.reason === "long-run:6") || {}).weight, 3 * (6 - 4), "weight 3 * (6 - 4) = 6");

step("Prompt 12 A: the any-role soft limit (Philip 4) with the long-run penalty");
const phSched = { "2026-12-22": { primary: PHILIP }, "2026-12-23": { backup: PHILIP }, "2026-12-24": { backup: PHILIP }, "2026-12-25": { backup: PHILIP }, "2026-12-26": { primary: PHILIP }, "2026-12-27": { primary: PHILIP }, "2026-12-28": { primary: PHILIP } };
const ph = makeCtx({ schedule: phSched });
const ph29 = R.eligibility(ph, "2026-12-29", P, PHILIP);
okElig(ph29, "12/29 primary: a 4th straight primary day = his hard max 4, allowed");
hasSoft(ph29, "long-run:8", "12/22 .. 12/29 = 8 straight any-role days");
eq((ph29.soft.find(s => s.reason === "long-run:8") || {}).weight, 3 * (8 - 4), "weight = longRunPerDay * (8 - 4) = 12");
hasSoft(R.eligibility(ph, "2026-12-29", B, PHILIP), "long-run:8", "a backup slot extends the run the same way");
const phGap = clone(phSched); delete phGap["2026-12-23"]; // the review's literal shape: 12/22 P, 12/24-25 B, 12/26-28 P (12/23 open)
const ph29g = R.eligibility(makeCtx({ schedule: phGap }), "2026-12-29", P, PHILIP);
hasSoft(ph29g, "long-run:6", "with 12/23 open the run through 12/29 is 12/24 .. 12/29 = 6");
eq((ph29g.soft.find(s => s.reason === "long-run:6") || {}).weight, 3 * (6 - 4), "weight 6");
lacksSoft(R.eligibility(makeCtx({ schedule: { "2026-12-26": { primary: PHILIP }, "2026-12-27": { primary: PHILIP }, "2026-12-28": { primary: PHILIP } } }), "2026-12-29", P, PHILIP), "long-run", "4 days = the limit itself, no penalty");
const srNoAny = clone(SA.seedToSurgeonRules(seed)); delete srNoAny[PHILIP].maxConsecutiveAnyRole;
lacksSoft(R.eligibility(makeCtx({ schedule: phSched, surgeonRules: srNoAny }), "2026-12-29", P, PHILIP), "long-run", "no maxConsecutiveAnyRole -> no soft limit (there is no group default)");
const phT = R.talliesFor(ph, PHILIP, "2026-12");
eq([phT.maxConsecutive, phT.maxConsecutiveAnyRole], [3, 7], "talliesFor December: 3 straight primaries, 7 straight any-role days (real days)");
const k1T = R.talliesFor(makeCtx({ schedule: Object.assign({ "2026-11-30": { primary: KHAN } }, k1sched) }), KHAN, "2026-11");
eq([k1T.maxConsecutive, k1T.maxConsecutiveAnyRole], [3, 3], "talliesFor Khan November with his opt-in: 11/25 + unit(1) + 11/30 = 3 for both measures");
const k1Treal = R.talliesFor(makeCtx({ schedule: Object.assign({ "2026-11-30": { primary: KHAN } }, k1sched), surgeonRules: srNoCollapse }), KHAN, "2026-11");
eq([k1Treal.maxConsecutive, k1Treal.maxConsecutiveAnyRole], [6, 6], "...and 6 real days for both without it");

step("Prompt 12 A: the legacy group key is ignored with ONE warning, never honoured");
const legacyGroup = clone(seed.groupRules); legacyGroup.holidays.unitExemptFromMaxConsecutive = true;
const ctxLegacy = makeCtx({ schedule: k1sched, surgeonRules: srNoCollapse, groupRules: legacyGroup });
eq(ctxLegacy.warnings.filter(w => /unitExemptFromMaxConsecutive/.test(w)).length, 1, "exactly one warning names the legacy key");
blocked(R.eligibility(ctxLegacy, "2026-11-30", P, KHAN), "max-consecutive:3", "the legacy group key does not collapse the unit for a surgeon who did not opt in");
eq(makeCtx({ schedule: k1sched }).warnings.filter(w => /unitExemptFromMaxConsecutive/.test(w)).length, 0, "no warning when the key is absent");

step("audit RG-1 / RG-2 (9/23): the two dead group keys warn once each and change nothing");
const deadKeys = clone(seed.groupRules);
deadKeys.holidays.anyoneMayCoverUnlessOptedOut = false;
deadKeys.eastFeed = Object.assign({}, deadKeys.eastFeed, { unknownIsBusy: true });
const ctxDead = makeCtx({ schedule: {}, groupRules: deadKeys });
eq(ctxDead.warnings.filter(w => /anyoneMayCoverUnlessOptedOut/.test(w)).length, 1, "RG-1: exactly one warning names the holiday key: " + JSON.stringify(ctxDead.warnings));
eq(ctxDead.warnings.filter(w => /unknownIsBusy/.test(w)).length, 1, "RG-2: exactly one warning names the East key: " + JSON.stringify(ctxDead.warnings));
ok(/holidaysOff/.test(ctxDead.warnings.find(w => /anyoneMayCoverUnlessOptedOut/.test(w))) && /east-unknown/.test(ctxDead.warnings.find(w => /unknownIsBusy/.test(w))), "each warning names the behaviour that IS in force");
ok(!Object.prototype.hasOwnProperty.call(seed.groupRules.holidays, "anyoneMayCoverUnlessOptedOut") && !Object.prototype.hasOwnProperty.call(seed.groupRules.eastFeed || {}, "unknownIsBusy"), "the shipped seed carries neither key");
eq(clean.warnings.filter(w => /anyoneMayCoverUnlessOptedOut|unknownIsBusy/.test(w)), [], "...and raises neither warning");

// B10 (9/23, pre-launch review section 4): the keys the seed dropped as read-by-nothing warn ONCE while an older blob
// still carries them (the same contract as RG-1 / RG-2) and change nothing. One warning per group key; one per
// surgeon listing every dead key of his. splitPartner and outsideDerivedWeeks.canBePrimary are NOT in the list: the
// Setup panel still writes them, so a warning would nag the scheduler for using a field the app offers.
step("B10: the dropped inert keys warn once per key (group) / once per surgeon (surgeon keys) and change nothing");
const B10_GROUP = clone(seed.groupRules);
B10_GROUP.generationHorizons = Object.assign({}, B10_GROUP.generationHorizons, { presets: [{ months: 3 }, { months: 6 }] });
B10_GROUP.eastFeed = Object.assign({}, B10_GROUP.eastFeed, { forecast: Object.assign({}, (B10_GROUP.eastFeed || {}).forecast, { penaltyBelowThreshold: "eastForecastBelowThreshold" }) });
B10_GROUP.locks = Object.assign({}, B10_GROUP.locks, { nullSlotIsNeverLocked: true });
const B10_SR = clone(seed.surgeonRules);
B10_SR[KHAN].weekendsInPool = true;
B10_SR[KHAN].holidays2026 = { thanksgiving: { days: ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"], role: "primary" } };
B10_SR[BURCHETT].holidayPreference = "Split Christmas";
B10_SR[ACTON].holidayRules = Object.assign({}, B10_SR[ACTON].holidayRules, { christmasOrNewYearOk: true, alternatingDaysOk: true });
B10_SR[PHILIP].preferences = Object.assign({}, B10_SR[PHILIP].preferences, { noFullWeek: true });
B10_SR[FIERCE].eastFeed = Object.assign({}, B10_SR[FIERCE].eastFeed, { liveVerifiedDavenportPrimaryWeeks: ["2026-11-09"], liveVerifiedDavenportBackupWeeks: ["2026-10-12"], liveVerifiedOn: "2026-09-21", liveVerifiedThrough: "2026-11-15" });
const ctxB10 = makeCtx({ schedule: {}, groupRules: B10_GROUP, surgeonRules: B10_SR });
const b10Warn = (re) => ctxB10.warnings.filter(w => re.test(w));
eq(b10Warn(/groupRules\.generationHorizons\.presets/).length, 1, "B10: one warning names generationHorizons.presets: " + JSON.stringify(ctxB10.warnings));
eq(b10Warn(/groupRules\.eastFeed\.forecast\.penaltyBelowThreshold/).length, 1, "B10: one warning names eastFeed.forecast.penaltyBelowThreshold");
eq(b10Warn(/groupRules\.locks\.nullSlotIsNeverLocked/).length, 1, "B10: one warning names locks.nullSlotIsNeverLocked");
[[KHAN, /weekendsInPool/, /holidays2026/], [BURCHETT, /holidayPreference/], [ACTON, /holidayRules\.christmasOrNewYearOk/, /holidayRules\.alternatingDaysOk/], [PHILIP, /preferences\.noFullWeek/], [FIERCE, /eastFeed\.liveVerifiedDavenportPrimaryWeeks/, /eastFeed\.liveVerifiedDavenportBackupWeeks/, /eastFeed\.liveVerifiedOn/, /eastFeed\.liveVerifiedThrough/]].forEach(([id, ...res]) => {
  const mine = b10Warn(new RegExp("^surgeonRules\\." + id + ": ignored key"));
  eq(mine.length, 1, "B10: exactly one dead-key warning for " + id + ": " + JSON.stringify(mine));
  res.forEach(re => ok(re.test(mine[0] || ""), "B10: the " + id + " warning names " + re.source));
});
eq(b10Warn(/ignored key/).filter(w => /splitPartner|canBePrimary/.test(w)), [], "B10: splitPartner / canBePrimary (Setup-written) never warn");
// nothing changes: every eligibility over November is byte-identical with and without the dead keys
{
  const ctxCleanB10 = makeCtx({ schedule: {} });
  let same = 0, total = 0;
  for (let d = new Date(Date.UTC(2026, 10, 1)); d <= new Date(Date.UTC(2026, 10, 30)); d.setUTCDate(d.getUTCDate() + 1)) {
    const ds = d.toISOString().slice(0, 10);
    [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].forEach(id => [P, B].forEach(role => { total++; if (JSON.stringify(R.eligibility(ctxB10, ds, role, id)) === JSON.stringify(R.eligibility(ctxCleanB10, ds, role, id))) same++; }));
  }
  eq(same, total, "B10: the dead keys change no eligibility (" + total + " checks over November)");
}
ok(!("weekendsInPool" in seed.surgeonRules[KHAN]) && !("holidays2026" in seed.surgeonRules[KHAN]) && !("holidayPreference" in seed.surgeonRules[BURCHETT]) && !("splitPartner" in seed.surgeonRules[BURCHETT]) && !("splitPartner" in seed.surgeonRules[ACTON]) && !("christmasOrNewYearOk" in seed.surgeonRules[ACTON].holidayRules) && !("alternatingDaysOk" in seed.surgeonRules[ACTON].holidayRules) && !("noFullWeek" in (seed.surgeonRules[PHILIP].preferences || {})) && !("canBePrimary" in seed.surgeonRules[FIERCE].outsideDerivedWeeks) && !Object.keys(seed.surgeonRules[FIERCE].eastFeed).some(k => /^liveVerified/.test(k)) && !("presets" in seed.groupRules.generationHorizons) && !("penaltyBelowThreshold" in seed.groupRules.eastFeed.forecast) && !("nullSlotIsNeverLocked" in seed.groupRules.locks), "B10: the shipped seed carries none of the dropped keys");
eq(clean.warnings.filter(w => /ignored key/.test(w)), [], "B10: ...and the shipped seed raises no dead-key warning");
eq([seed.surgeonRules[SARKAR].poolMember, seed.groupRules.weights.eastClear, R.defaultWeights().eastClear], [true, 2, 2], "B10: s6.poolMember stays true (false would switch her window-week target off - the generator gates it on the same flag; the seed note says so); weights.eastClear = 2 is in the seed and equals the engine default");
// holiday-unit days (Thanksgiving, Christmas Eve/Day, New Year) and an East day outside the coverage (2027-02-03,
// EAST_COVER ends 1/31) evaluate identically with both keys set to their non-default values
["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01", "2027-02-03"].forEach(d => [P, B].forEach(role => [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].forEach(id => {
  eq(R.eligibility(ctxDead, d, role, id), R.eligibility(clean, d, role, id), "RG-1/2: " + id + " " + role + " " + d + " is identical with the dead keys flipped");
})));
hasSoft(R.eligibility(ctxDead, "2027-02-03", P, KHAN), "east-unknown", "RG-2: unknownIsBusy true still reads as clear + soft east-unknown");

step("audit RG-7 (9/23): a weeks whitelist that ends before the range end warns - generic, primary only");
const rg7Far = makeCtx({ schedule: {}, rangeStart: "2026-11-02", rangeEnd: "2027-09-30" });
const rg7W = rg7Far.warnings.filter(w => /availableWeeks/.test(w));
eq(rg7W.length, 1, "one warning for the one seed surgeon with a weeks list (Philip): " + JSON.stringify(rg7Far.warnings));
ok(/surgeonRules\.s4\.availableWeeks/.test(rg7W[0]) && /2027-06-28/.test(rg7W[0]) && /2027-07-04/.test(rg7W[0]) && /outside-available-weeks/.test(rg7W[0]), "names the surgeon, the last listed Monday, the last covered day and the reason: " + rg7W[0]);
blocked(R.eligibility(rg7Far, "2027-07-05", P, PHILIP), "outside-available-weeks", "the warning describes a real block on the first day past the list");
okElig(R.eligibility(rg7Far, "2027-07-05", B, PHILIP), "...primary only: backup stays open");
eq(makeCtx({ schedule: {}, rangeStart: "2026-11-02", rangeEnd: "2027-07-04" }).warnings.filter(w => /availableWeeks/.test(w)), [], "a range ending on the last listed Sunday warns nothing");
eq(makeCtx({ schedule: {}, rangeStart: "2026-11-02", rangeEnd: "2027-01-03" }).warnings.filter(w => /availableWeeks/.test(w)), [], "the milestone range warns nothing");
eq(clean.warnings.filter(w => /availableWeeks/.test(w)), [], "no range -> no warning");
const srWeeks2 = clone(SA.seedToSurgeonRules(seed)); srWeeks2[ACTON] = Object.assign({}, srWeeks2[ACTON], { availableWeeks: ["2026-11-02"] });
const rg7Two = makeCtx({ schedule: {}, surgeonRules: srWeeks2, rangeStart: "2026-11-02", rangeEnd: "2027-09-30" });
eq(rg7Two.warnings.filter(w => /availableWeeks/.test(w)).map(w => (w.match(/surgeonRules\.(s\d)\./) || [])[1]).sort(), [ACTON, PHILIP], "generic: every surgeon with a weeks list is checked, nobody else");

step("Thanksgiving 2026 decisions");
const tg = R.eligibility(ctx, "2026-11-26", P, KHAN);
okElig(tg, "Khan primary on Thanksgiving Thursday: the Thu block is waived");
lacks(tg.hard, "hard-never-weekday");
okElig(R.eligibility(ctx, "2026-11-29", P, KHAN), "4-day unit is one day for Khan (holidayUnitCountsAsOneDay; max consecutive 3)");
okElig(R.eligibility(clean, "2026-11-29", P, KHAN, { assume: ["2026-11-26", "2026-11-27", "2026-11-28"].map(d => ({ date: d, role: P })) }), "unit evaluated with assume");
// 9/22 Prompt 12 A: the collapse is his opt-in, not a group flag
const noEx = R.eligibility(makeCtx({ surgeonRules: srNoCollapse }), "2026-11-29", P, KHAN);
ok(noEx.ok && noEx.lockHolder === true, "the locked holder stays ok...");
has(noEx.conflicts, "max-consecutive:3", "...but without his opt-in the 4th locked day is reported as a conflict (real days)");
const unlockedTg = {}; ["2026-11-26", "2026-11-27", "2026-11-28"].forEach(d => { unlockedTg[d] = { primary: KHAN }; });
blocked(R.eligibility(makeCtx({ schedule: unlockedTg, surgeonRules: srNoCollapse }), "2026-11-29", P, KHAN), "max-consecutive:3", "unlocked: without his opt-in the 4th real day breaks his max 3");
okElig(R.eligibility(makeCtx({ schedule: unlockedTg }), "2026-11-29", P, KHAN), "unlocked with his opt-in: fine");
blocked(R.eligibility(ctx, "2026-11-26", B, BURCHETT), "whitelist-month", "Burchett backup on Thanksgiving Thursday: his November list governs both roles (T) and an explicit list is not waived on a holiday-unit day (small items 9/22)");
okElig(R.eligibility(makeCtx({ schedule: {} }), "2026-12-31", B, BURCHETT), "Burchett backup on New Year's Eve Thursday: 12/31 is on his December list (9/23: the list governs both roles; before 9/23 December was ungoverned for backup and the holiday waiver carried the day)");
okElig(R.eligibility(ctx, "2026-11-26", B, FIERCE), "Fierce backup on a Thursday: holiday exemption");
okElig(R.eligibility(ctx, "2026-11-28", B, FIERCE), "Fierce lone Saturday: holiday exemption");
okElig(R.eligibility(ctx, "2026-11-26", B, PHILIP), "Philip: week of 11/23 is available; first major holiday");
const ac = R.eligibility(ctx, "2026-11-26", B, ACTON);
blocked(ac, "holiday-opt-out:Thanksgiving");
has(ac.hard, "time-off:2026-11-26");
blocked(R.eligibility(ctx, "2026-11-26", B, KHAN), "holds-other-role", "locked primary cannot also be backup");
blocked(R.eligibility(ctx, "2026-11-26", P, BURCHETT), "slot-locked:s1");
blocked(R.eligibility(ctx, "2026-11-26", B, SARKAR), "outside-window", "Sarkar windows still apply on holidays");
step("holidayUnits / holidayUnitCandidates");
const units = R.holidayUnits(ctx, "2026-11-01", "2027-01-01");
eq(units.map(u => u.name), ["Thanksgiving", "Christmas", "New Year's"]);
eq(units[2].days, ["2026-12-31", "2027-01-01"]);
eq(units[2].year, "2026");
eq(R.holidayUnits(ctx, "2027-01-01", "2027-01-10").map(u => u.name), ["New Year's"], "found by its second day across the year boundary");
eq(R.holidayUnits(ctx, "2026-12-01", "2026-12-23"), []);
eq(R.holidayUnitCandidates(ctx, units[0], P), [KHAN], "locked primary is the only primary candidate");
eq(R.holidayUnitCandidates(ctx, units[0], B), [PHILIP, FIERCE], "backup candidates: not Khan (primary), not Acton (opt-out), not Sarkar (window), not Burchett (his both-role November list omits 11/26-29 and an explicit list is not waived on a holiday - small items 9/22)");
const xmasP = R.holidayUnitCandidates(clean, units[1], P);
ok(xmasP.indexOf(ACTON) >= 0 && xmasP.indexOf(PHILIP) >= 0, "Christmas primary candidates include Acton, Philip: " + xmasP);
ok(xmasP.indexOf(KHAN) < 0, "...but not Khan since V (9/22 evening): standing East call on 12/24 + 12/25 every year - see the V block at the end: " + xmasP);
ok(xmasP.indexOf(SARKAR) < 0, "Sarkar is outside her window at Christmas");
// Small items (9/22): Burchett's explicit December list omits 12/24 on purpose, so he can never hold the whole
// Christmas unit (12/24 + 12/25) as primary - the list is not waived on a holiday-unit day; New Year's (12/31 + 1/1,
// both on his list) is still his to take.
ok(xmasP.indexOf(BURCHETT) < 0, "Burchett is NOT a Christmas primary candidate (12/24 is off his explicit list): " + xmasP);
ok(R.holidayUnitCandidates(clean, units[2], P).indexOf(BURCHETT) >= 0, "...but he is a New Year's primary candidate (12/31 and 1/1 are on it)");
// unit-wide counting: Philip (the week of 12/21 is on his list) with 7 December PRIMARY days under a HARD cap of 8
// cannot take the 2-day Christmas unit as primary.
// pin moved deliberately 10/11: Prompt 32 the seed's group default is the soft 7 (no hard group cap), so the hard cap 8 the
// unit is counted against is set on Philip here (monthlyCap: 8 - was the group default 8); under the seed's soft 7 he stays
// a candidate and each unit day carries the soft term instead.
const srPh8 = clone(SA.seedToSurgeonRules(seed)); srPh8[PHILIP].monthlyCap = 8;
const bx = {};
["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-21", "2026-12-22", "2026-12-28"].forEach(d => { bx[d] = { primary: PHILIP }; });
ok(R.holidayUnitCandidates(makeCtx({ schedule: bx, surgeonRules: srPh8 }), units[1], P).indexOf(PHILIP) < 0, "a 2-day unit is counted as a whole against the (hard) cap");
ok(R.eligibility(makeCtx({ schedule: bx, surgeonRules: srPh8 }), "2026-12-25", P, PHILIP).ok, "...even though each day alone would fit");
ok(R.holidayUnitCandidates(makeCtx({ schedule: bx }), units[1], P).indexOf(PHILIP) >= 0, "Prompt 32: under the seed's soft 7 the same 7 days leave him a Christmas primary candidate (the group's limit is soft)");
hasSoft(R.eligibility(makeCtx({ schedule: bx }), "2026-12-25", P, PHILIP, { assume: [{ date: "2026-12-24", role: P }] }), "over-preferred-cap:7", "Prompt 32: ...and the unit's second day carries the soft over-preferred-cap:7 (7 + 2 = 9)");
// 9/22 (Prompt 12 K): the same 7 days held as BACKUP do not count - his candidacy for the primary unit is whatever it is with an empty December
const bxB = {};
Object.keys(bx).forEach(d => { bxB[d] = { backup: PHILIP }; });
eq(R.holidayUnitCandidates(makeCtx({ schedule: bxB, surgeonRules: srPh8 }), units[1], P).indexOf(PHILIP) >= 0, R.holidayUnitCandidates(makeCtx({ schedule: {}, surgeonRules: srPh8 }), units[1], P).indexOf(PHILIP) >= 0, "K: 7 backup days held do not cost him the 2-day primary unit (was excluded by monthly-cap:8)");
ok(R.holidayUnitCandidates(makeCtx({ schedule: {}, surgeonRules: srPh8 }), units[1], P).indexOf(PHILIP) >= 0, "fixture: Philip is a Christmas primary candidate with an empty December (so the line above is a real check)");

/* ------------------------------------------------ external cover and locks */
step("externalCover 2026-09-30");
ctx.activeIds.forEach(id => blocked(R.eligibility(ctx, "2026-09-30", P, id), "external-cover", id));
okElig(R.eligibility(ctx, "2026-09-30", B, FIERCE), "Fierce is the locked backup");
blocked(R.eligibility(ctx, "2026-09-30", B, BURCHETT), "slot-locked:s5");
lacks(R.eligibility(ctx, "2026-09-30", B, BURCHETT, { ignoreLocks: true }).hard, "slot-locked", "ignoreLocks lifts the slot lock");
step("open October slots: 10/15 primary is open for nobody (rules doc section 8 item 1); since 9/22 its backup slot is open");
const OCT15 = "2026-10-15";
const why1015 = { [KHAN]: "hard-never-weekday:Thu", [BURCHETT]: "whitelist-month", [ACTON]: "whitelist-month", [PHILIP]: "time-off:2026-10-15", [FIERCE]: "weekday-pattern:Thu", [SARKAR]: "outside-window" };
ctx.activeIds.forEach(id => blocked(R.eligibility(ctx, OCT15, P, id), why1015[id], id + " primary 10/15"));
eq(ctx.activeIds.filter(id => R.eligibility(ctx, OCT15, P, id).ok), [], "nobody can take 10/15 primary");
eq(ctx.activeIds.filter(id => R.eligibility(ctx, OCT15, B, id, { ignoreLocks: true }).ok), [KHAN, BURCHETT, ACTON, FIERCE], "10/15 backup: open to everyone the day rules used to block (9/22; the seed's BK 9/23 lock on Burchett is ignored here)");
eq(ctx.activeIds.filter(id => R.eligibility(ctx, OCT15, B, id).ok), [BURCHETT], "BK 9/23: on the seed's rows 10/15 backup is Burchett's locked manual edit - everyone else reads slot-locked");
ok(R.eligibility(ctx, OCT15, B, BURCHETT).lockHolder === true, "BK 9/23: Burchett is the 10/15 backup lock holder on the seed");
blocked(R.eligibility(ctx, OCT15, B, PHILIP), "time-off:2026-10-15", "Philip backup 10/15");
has(R.eligibility(ctx, OCT15, B, PHILIP).hard, "no-backup-row", "Philip's own backup exclusion is reported too");
blocked(R.eligibility(ctx, OCT15, B, SARKAR), "outside-window", "Sarkar backup 10/15");
step("Acton/Philip October lists govern (role-scoped)");
blocked(R.eligibility(clean, "2026-10-06", P, ACTON), "whitelist-month", "10/6 is on his BACKUP list only");
okElig(R.eligibility(clean, "2026-10-06", B, ACTON));
blocked(R.eligibility(clean, "2026-10-16", P, ACTON), "whitelist-month", "an unlisted October Friday");
okElig(R.eligibility(clean, "2026-10-16", B, ACTON), "9/22: the governed month restricts primary only");
okElig(R.eligibility(clean, "2026-10-23", P, ACTON), "10/23 (Burchett 9/18 delta) is on his list");
okElig(R.eligibility(clean, "2026-10-10", P, ACTON), "10/10 (the ER-panel author 9/16 Fri-Sun block) is on his list");
okElig(R.eligibility(clean, "2026-11-02", P, ACTON), "11/2 (a 1st Monday) is open to him under his recurring rules (Y: November is no longer a governed month for him)");
okElig(R.eligibility(clean, "2027-01-04", P, ACTON), "January is not governed for Acton (1st Monday, recurring rules only)");
blocked(R.eligibility(clean, "2026-10-09", P, PHILIP), "whitelist-month", "Philip's October PRIMARY list governs primary");
okElig(R.eligibility(clean, "2026-10-09", B, PHILIP), "...but not backup: he only excluded four backup days");
blocked(R.eligibility(clean, "2026-10-21", B, PHILIP), "no-backup-row");
ctx.activeIds.forEach(id => { const r = R.eligibility(ctx, "2026-10-10", P, id); ok(r.ok === (id === ACTON), id + " on locked 10/10: " + JSON.stringify(r.hard)); });
eq(R.eligibility(ctx, "2026-10-10", P, ACTON).conflicts, [], "Acton's locked 10/10 has no rule conflict now that it is on his list");
eq(R.eligibility(ctx, "2026-10-15", P, "s9").hard, ["unknown-surgeon"]);
eq(R.eligibility(ctx, "2026-10-15", "night", KHAN).hard, ["bad-role:night"]);
const inactive = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, roster: seed.roster.map(r => r.id === SARKAR ? Object.assign({}, r, { active: false }) : r) }));
blocked(R.eligibility(inactive, "2026-10-20", P, SARKAR), "inactive");
ok(inactive.activeIds.indexOf(SARKAR) < 0);

/* ------------------------------------------------ weekend patterns */
step("weekendUnitPatterns");
// The generic pattern shapes are pinned on the 1/22-24 weekend (January 2027 is ungoverned for everyone): since
// Prompt 12 T (9/22) November is governed for Burchett and Acton in both roles by the ER-panel author's published lists, so a
// November weekend off their lists offers neither of them.
const wp = R.weekendUnitPatterns(clean, "2027-01-22");
ok(wp.length > 0, "patterns found");
ok(wp.every((p, i) => i === 0 || wp[i - 1].penalty <= p.penalty), "sorted by penalty");
const blocks = wp.filter(p => p.kind === "block");
const splits = wp.filter(p => p.kind === "split");
const dailies = wp.filter(p => p.kind === "daily");
ok(blocks.some(p => p.members.fri === KHAN && p.members.sat === KHAN && p.members.sun === KHAN), "Khan block");
ok(blocks.some(p => p.members.fri === FIERCE), "Fierce block (his only way to take a Friday)");
ok(!blocks.some(p => p.members.fri === BURCHETT && p.penalty === 0), "Burchett block carries a mismatch penalty");
ok(splits.some(p => p.members.fri === BURCHETT && p.members.sun === BURCHETT && p.members.sat === ACTON), "Burchett Fri+Sun / Acton Sat");
ok(splits.some(p => p.members.fri === ACTON && p.members.sun === ACTON && p.members.sat === BURCHETT), "Acton Fri+Sun / Burchett Sat");
ok(!splits.some(p => p.members.fri === FIERCE), "Fierce never splits");
ok(dailies.length > 0 && dailies.every(p => p.fallback === true), "daily is the fallback");
ok(blocks.concat(splits).every(p => p.fallback === false));
ok(wp[0].kind !== "daily", "cheapest pattern is not daily");
ok(wp.every(p => p.members.fri !== SARKAR && p.members.sat !== SARKAR && p.members.sun !== SARKAR), "Sarkar on no day of the 1/22 weekend (outside every window)");
ok(dailies.every(p => p.penalty >= 5), "daily carries weights.patternDaily");
ok(!dailies.some(p => p.members.fri === p.members.sat && p.members.sat === p.members.sun), "block shapes are not repeated as daily");
// 9/22 evening (Prompt 12 N): weekendStyle "daily" + weekendBlockPenalty "strong". A window Friday is an
// ordinary standalone day for her (memberPen 0 in a daily pattern); a multi-day block or a split membership
// is still offered but carries + resolveWeight(weekendBlockPenalty) = +10 per surgeon. Windows are Mon-Fri, so
// with the real seed she appears on Fri 11/20 only (Sat 11/21 and Sun 11/22 are outside the window).
// pin moved deliberately 10/29 (Prompt 33): the seed's windows end on Thursday since Faraz 10/29, so these window-Friday mechanics
// run on SR_SARKAR_922 (Mon-Fri windows); on the 10/29 seed she is on no day of that weekend at all (pinned right below)
const wpS = R.weekendUnitPatterns(clean922, "2026-11-20", "primary");
ok(!wpS.some(p => p.members.sat === SARKAR || p.members.sun === SARKAR), "9/22 fixture: Sarkar on no Sat/Sun of the 11/20 weekend (outside her Mon-Fri window)");
ok(R.weekendUnitPatterns(clean, "2026-11-20", "primary").every(p => p.members.fri !== SARKAR && p.members.sat !== SARKAR && p.members.sun !== SARKAR), "10/29 seed: Sarkar on no day of the 11/20 weekend - Fri 11/20 is outside her window (no Friday call)");
ok(R.weekendUnitPatterns(clean, "2026-12-18", "primary").every(p => p.members.fri !== SARKAR), "10/29 seed: ...nor of the 12/18 weekend");
// Prompt 23 B2 (9/30): on this weekend the only Sat/Sun primary holder left is Khan, and only as the Sat+Sun pair
// (noLoneWeekendDay); his pair beside her standalone Friday is the 'friday' kind now (it was a daily pattern - the daily
// enumeration skips the shapes the 'friday' kind covers). Her Friday reads the same either way: memberPen 0.
const dailyFriS = wpS.filter(p => (p.kind === "daily" || p.kind === "friday") && p.members.fri === SARKAR);
ok(dailyFriS.length > 0, "9/22 evening: a daily (since Prompt 23: or 'friday') pattern with Sarkar on the window Friday exists (before: no pattern contained her on a Friday)");
ok(!wpS.some(p => p.kind === "block" && p.members.fri === SARKAR), "9/22 fixture: no block with her (she cannot take Sat/Sun)");
// her Friday memberPen is 0: the same daily pattern costs exactly weights.patternMismatch (3) more when her style is "block"
const srBlockS = clone(SR_SARKAR_922); srBlockS[SARKAR].weekendStyle = "block";
const wpSB = R.weekendUnitPatterns(makeCtx({ schedule: {}, surgeonRules: srBlockS }), "2026-11-20", "primary");
const sameShape = (a, b) => a.members.fri === b.members.fri && a.members.sat === b.members.sat && a.members.sun === b.members.sun;
const cheapS = dailyFriS.slice().sort((a, b) => a.penalty - b.penalty)[0];
const cheapSB = wpSB.find(p => p.kind === cheapS.kind && sameShape(p, cheapS));
ok(cheapSB && cheapSB.penalty - cheapS.penalty === 3, "daily style: her Friday memberPen is 0 (block style on the same shape costs +3): " + JSON.stringify([cheapS, cheapSB]));
// a multi-day block with her carries the +10 weekendBlockPenalty: synthetic Nov 16-21 window (Saturday inside),
// reduced unit Fri+Sat (present.length 2; a 3-day block is hard-blocked by her max 2 consecutive anyway)
const srSatNov = clone(SR_SARKAR_922); srSatNov[SARKAR].availableWindows = srSatNov[SARKAR].availableWindows.map(w => w.start === "2026-11-16" ? { start: w.start, end: "2026-11-21" } : w);
// Prompt 23 B2 (9/30): the synthetic unit below is Fri+Sat with Sunday 11/22 left out WITHOUT a holiday, so Khan - the only
// other Saturday candidate that weekend - would be a lone Saturday (noLoneWeekendDay, hard). These pins are about Sarkar's
// shapes: his key is dropped in the synthetic rules so the Saturday partner stays (the pair rule has its own block below).
delete srSatNov[KHAN].noLoneWeekendDay;
const srSatNovNoPen = clone(srSatNov); delete srSatNovNoPen[SARKAR].weekendBlockPenalty;
const wpS2 = R.weekendUnitPatterns(makeCtx({ schedule: {}, surgeonRules: srSatNov }), "2026-11-20", "primary", ["2026-11-20", "2026-11-21"]);
const wpS2np = R.weekendUnitPatterns(makeCtx({ schedule: {}, surgeonRules: srSatNovNoPen }), "2026-11-20", "primary", ["2026-11-20", "2026-11-21"]);
const blockS = wpS2.find(p => p.kind === "block" && p.members.fri === SARKAR && p.members.sat === SARKAR);
const blockSnp = wpS2np.find(p => p.kind === "block" && p.members.fri === SARKAR && p.members.sat === SARKAR);
ok(blockS && blockSnp, "with a Saturday inside the window a Fri+Sat block with her is OFFERED (soft, not refused): " + JSON.stringify([blockS, blockSnp]));
eq(blockS && blockSnp ? blockS.penalty - blockSnp.penalty : null, 10, "...and carries the +10 weekendBlockPenalty (strong) on top of the same block without the key");
ok(wpS2.some(p => p.kind === "daily" && p.members.fri === SARKAR && p.members.sat !== SARKAR), "her standalone Friday in a daily pattern is still offered beside it");
ok(wpS2.some(p => p.kind === "daily" && p.members.sat === SARKAR && p.members.fri !== SARKAR), "and a standalone Saturday inside a window too");
// weekendStyle "saturday-only" (older blobs) keeps working: Saturday member of a split / daily only, never a block, never Fri/Sun
const srSatOnly = clone(srSatNov); srSatOnly[SARKAR].weekendStyle = "saturday-only";
const wpSO = R.weekendUnitPatterns(makeCtx({ schedule: {}, surgeonRules: srSatOnly }), "2026-11-20", "primary");
ok(wpSO.some(p => p.kind === "split" && p.members.sat === SARKAR), "legacy saturday-only: the Saturday member of a split");
ok(!wpSO.some(p => p.members.fri === SARKAR || p.members.sun === SARKAR), "legacy saturday-only: never on Fri/Sun");
ok(!wpSO.some(p => p.kind === "block" && p.members.sat === SARKAR), "legacy saturday-only: never a block");
// (N review, fix stage) weekendBlockPenalty values: a weight name or a number is applied as given; an unknown
// string falls back to weights.medium (resolveWeight's documented fallback) and buildContext says so ONCE, so a
// typo in the blob is never a silent downgrade from strong (10) to medium (3).
ok(!clean.warnings.some(w => /weekendBlockPenalty/.test(w)), "the seed's weekendBlockPenalty 'strong' warns nothing: " + JSON.stringify(clean.warnings));
const srNumPen = clone(SA.seedToSurgeonRules(seed)); srNumPen[SARKAR].weekendBlockPenalty = 4;
const numPenCtx = makeCtx({ schedule: {}, surgeonRules: srNumPen });
eq(numPenCtx.per[SARKAR].blockPenalty, 4, "a numeric weekendBlockPenalty is applied as given");
ok(!numPenCtx.warnings.some(w => /weekendBlockPenalty/.test(w)), "...and warns nothing");
const srBogusPen = clone(SA.seedToSurgeonRules(seed)); srBogusPen[SARKAR].weekendBlockPenalty = "bogus";
const bogusPenCtx = makeCtx({ schedule: {}, surgeonRules: srBogusPen });
eq(bogusPenCtx.per[SARKAR].blockPenalty, 3, "an unknown weekendBlockPenalty string falls back to weights.medium (3)");
eq(bogusPenCtx.warnings.filter(w => /surgeonRules\.s6\.weekendBlockPenalty/.test(w)).length, 1, "...and buildContext warns exactly once, naming the path: " + JSON.stringify(bogusPenCtx.warnings));
// backup role with primary already set: Khan holds primary Fri-Sun
const wb = makeCtx({ schedule: { "2026-11-06": { primary: KHAN }, "2026-11-07": { primary: KHAN }, "2026-11-08": { primary: KHAN } } });
const wpB = R.weekendUnitPatterns(wb, "2026-11-06", "backup");
ok(wpB.length > 0);
ok(wpB.every(p => p.members.fri !== KHAN && p.members.sat !== KHAN && p.members.sun !== KHAN), "backup != primary each day");
// reduced unit after a holiday pre-empted Friday (e.g. a Friday holiday): only Sat+Sun remain
const wpR = R.weekendUnitPatterns(clean, "2026-11-06", "primary", ["2026-11-07", "2026-11-08"]);
ok(wpR.length > 0);
ok(wpR.every(p => p.kind !== "split"), "no split in a reduced unit");
ok(wpR.every(p => p.members.fri === null), "absent day stays null");
ok(!wpR.some(p => p.kind === "block" && p.members.sat === FIERCE), "Fierce takes no reduced block (never a partial weekend)");
ok(wpR.some(p => p.kind === "block" && p.members.sat === KHAN && p.members.sun === KHAN), "Khan block(remaining)");
// Thanksgiving weekend: Fri-Sun are unit days, Khan locked -> Khan the only primary block
const wpT = R.weekendUnitPatterns(ctx, "2026-11-27");
ok(wpT.length === 1 && wpT[0].kind === "block" && wpT[0].members.fri === KHAN, "locked holder is the only weekend pattern: " + JSON.stringify(wpT));
let threw = false;
try { R.weekendUnitPatterns(clean, "2026-11-07"); } catch (e) { threw = true; }
ok(threw, "a non-Friday is refused");

/* ------------------------------------------------ tallies */
step("talliesFor");
const tOct = R.talliesFor(ctx, ACTON, "2026-10");
eq(tOct.primary, 10, "Acton October primaries in the import: 5,7,9,10,11,17,18,19,21,23");
eq(tOct.backup, 2, "Acton October backups: 6, 8 (10/20 went to Burchett - BK 9/23, a locked manual edit mirrored in the seed)");
eq(tOct.total, 12);
eq(R.talliesFor(ctx, BURCHETT, "2026-10").backup, 5, "BK 9/23: Burchett October backups on the seed: 10/12 (his 9/17 plan) + 10/9, 10/15, 10/20, 10/22 (his 9/23 email)");
eq(tOct.weekendDays, 6, "9,10,11,17,18,23");
eq(tOct.maxConsecutive, 3, "9-10-11 and 17-18-19 (backup 20 does not extend the run)");
const tNov = R.talliesFor(ctx, KHAN, "2026-11");
eq(tNov, { primary: 5, backup: 0, total: 5, weekendDays: 3, majorHolidays: 1, minorHolidays: 0, maxConsecutive: 2, maxConsecutiveAnyRole: 2 }, "T: 11/25 + the Thanksgiving unit = 5 shifts, 1 major holiday, run 2 for both measures (the unit is one day for Khan)");
eq(R.talliesFor(makeCtx({ surgeonRules: srNoCollapse }), KHAN, "2026-11").maxConsecutive, 5, "without his opt-in the same shape reads 5 real days (11/25 + 4)");
eq(R.talliesFor(ctx, SARKAR, "2026-10").primary, 2, "Sarkar October primaries 10/20 + 10/22 (10/24 came off her 9/22 evening)");
eq(R.talliesFor(clean, SARKAR, "2026-10"), { primary: 0, backup: 0, total: 0, weekendDays: 0, majorHolidays: 0, minorHolidays: 0, maxConsecutive: 0, maxConsecutiveAnyRole: 0 });
eq(R.talliesFor(ctx, FIERCE, "2026-09").backup, 3, "Fierce backup 9/28-9/30");

/* ------------------------------------------------ fix round 1 regressions */
const row = (id, kind, date, role, weight) => ({ person_id: id, kind: kind, role: role || "any", start_date: date, end_date: date, weight: weight });
function withRows(extraRows, extras) {
  return R.buildContext(SA.seedToContextInput(seed, Object.assign({ schedule: {}, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, availabilityRows: SA.seedToAvailabilityRows(seed).concat(extraRows) }, extras || {})));
}

step("fidelity-02/contract-003: a dated available row lifts the pattern family for its role - hardNeverWeekdays included since Prompt 12 W (9/22 evening), never availableWindows");
const lift = withRows([
  row(ACTON, "available", "2026-11-09", "primary"),
  row(FIERCE, "available", "2026-11-17"),
  row(FIERCE, "available", "2026-11-06", "primary"),
  row(FIERCE, "backup_only", "2026-11-05"),
  row(PHILIP, "available", "2026-11-03", "primary"),
  row(KHAN, "available", "2026-10-15"),
  row(SARKAR, "available", "2026-10-30"),
  row(SARKAR, "available", "2026-10-27", "primary")
]);
okElig(R.eligibility(lift, "2026-11-09", P, ACTON), "row lifts recurring-unavailable (2nd Monday)");
hasSoft(R.eligibility(lift, "2026-11-08", P, ACTON), "recurring-avoid:Sun", "soft preferences are not lifted");
blocked(R.eligibility(lift, "2026-11-09", B, PHILIP), "derived-lock-held:s5", "11/09 backup is Fierce's derived lock, not a pattern block (Philip; Acton's 11/9 backup is off his November list since T)");
okElig(R.eligibility(lift, "2026-12-14", B, ACTON), "9/22: backup on a 2nd Monday (12/14, outside any derived week) needs no row");
// Prompt 12 W (9/22 evening) FLIP: before W a primary row lifted outside-window here (okElig). Faraz's W puts Sarkar's
// windows among the obligations a dated row never lifts - a row outside a window does not open the day.
blocked(R.eligibility(lift, "2026-10-27", P, SARKAR), "outside-window", "W: a primary row does NOT lift outside-window (Tue 10/27 is after her October window; windows are an obligation)");
blocked(R.eligibility(lift, "2026-10-27", B, SARKAR), "outside-window", "a primary-only row does not free backup");
okElig(R.eligibility(lift, "2026-11-17", P, FIERCE), "row lifts weekday-pattern:Tue");
okElig(R.eligibility(lift, "2026-11-17", B, FIERCE), "any-role row lifts both roles");
okElig(R.eligibility(lift, "2026-11-06", P, FIERCE), "row lifts weekend-block-only (a standalone Friday)");
okElig(R.eligibility(lift, "2026-11-06", B, FIERCE), "9/22: a standalone Friday backup needs no row");
okElig(R.eligibility(lift, "2026-11-05", B, FIERCE), "backup_only row lifts the Thursday pattern for backup");
blocked(R.eligibility(lift, "2026-11-05", P, FIERCE), "backup-only-row");
okElig(R.eligibility(lift, "2026-11-03", P, PHILIP), "row lifts day-before-aledo");
// Prompt 12 W (9/22 evening) FLIP: before W this was blocked("hard-never-weekday:Thu", "hardNeverWeekdays is never lifted
// by a row"). Own dates beat own patterns: his any-role row on Thu 10/15 lifts the OR-day rule for primary that date.
okElig(R.eligibility(lift, "2026-10-15", P, KHAN), "W: a dated row of his lifts hard-never-weekday:Thu for primary on that date");
lacks(R.eligibility(lift, "2026-10-15", P, KHAN).hard, "weekday-not-allowed", "W: the Mon/Wed allow-list does not re-block a lifted OR day");
okElig(R.eligibility(lift, "2026-10-15", B, KHAN), "9/22: backup on his OR day needs no row");
// Prompt 12 W (9/22 evening) FLIP: before W these two read okElig + lacks("outside-window") - "a dated row opens a Friday
// outside her window". Windows never lift now; the Friday after her window stays outside-window with or without the row.
blocked(R.eligibility(lift, "2026-10-30", P, SARKAR), "outside-window", "W: a dated row does not open a Friday outside her window");
lacks(R.eligibility(lift, "2026-10-30", P, SARKAR).hard, "hard-never-weekday", "no hard-never on Fridays any more (N) - the block is the window alone");
okElig(R.eligibility(clean, "2026-10-23", P, SARKAR), "and without rows her window Friday is open (9/22 evening: a standalone Friday is her normal pattern)");
blocked(R.eligibility(clean, "2026-10-30", P, SARKAR), "outside-window", "without the row the Friday after her window stays outside-window");
eq(R.eligibility(clean, "2026-10-19", P, SARKAR).hard, [], "window Monday is still open without window rows");

step("fidelity-03: an overridden derived lock re-applies the pattern and the East week");
const ovrTue = makeCtx({ schedule: { "2026-11-10": { primary: null, backup: BURCHETT, backupLocked: true } } });
const f1110 = R.eligibility(ovrTue, "2026-11-10", P, FIERCE);
blocked(f1110, "east-busy", "Tue of his East-primary week: never Silvis primary");
has(f1110.hard, "weekday-pattern:Tue");
lacks(f1110.hard, "derived-lock");
const ovrWed = makeCtx({ schedule: { "2026-11-11": { primary: null, backup: BURCHETT, backupLocked: true } } });
blocked(R.eligibility(ovrWed, "2026-11-11", P, FIERCE), "east-busy", "Wednesday passes his pattern but he is East primary that week");
lacks(R.eligibility(ovrWed, "2026-11-11", P, FIERCE).hard, "weekday-pattern");
const ovrPri = makeCtx({ schedule: { "2026-12-07": { primary: BURCHETT, primaryLocked: true }, "2026-12-08": { primary: BURCHETT, primaryLocked: true } } });
okElig(R.eligibility(ovrPri, "2026-12-08", B, FIERCE), "East-backup week overridden: Tue backup falls back to the pattern, which allows backup since 9/22");
lacks(R.eligibility(ovrPri, "2026-12-08", B, FIERCE).hard, "east-busy", "an East BACKUP week does not block Silvis backup");
okElig(R.eligibility(ovrPri, "2026-12-07", B, FIERCE), "Mon backup is on his pattern");
blocked(R.eligibility(ovrPri, "2026-12-07", P, FIERCE), "slot-locked:s2");
okElig(R.eligibility(clean, "2026-11-10", B, FIERCE), "un-overridden derived week: lock holder, no pattern");
eq(R.eligibility(clean, "2026-11-10", B, FIERCE).lockHolder, true);

step("fidelity-04: maxMajorHolidays window = 12 calendar months between unit starts, symmetric");
// Philip's seed weeks list ends 6/28/2027 and an explicit weeks list is never waived on a holiday-unit day (small
// items 9/22), so this window fixture extends his list to the 2027 holiday weeks (11/22 and 12/20) - data, not a waiver.
const srPhil27 = clone(SA.seedToSurgeonRules(seed)); srPhil27[PHILIP].availableWeeks = srPhil27[PHILIP].availableWeeks.concat(["2027-11-22", "2027-12-20"]);
blocked(R.eligibility(clean, "2027-11-25", P, PHILIP), "outside-available-weeks", "with the seed list alone Thanksgiving 2027 is outside his weeks (no waiver)");
const tgHeld = makeCtx({ surgeonRules: srPhil27, schedule: { "2026-11-26": { primary: PHILIP }, "2026-11-27": { primary: PHILIP }, "2026-11-28": { primary: PHILIP }, "2026-11-29": { primary: PHILIP } } });
okElig(R.eligibility(tgHeld, "2027-11-25", P, PHILIP), "Thanksgiving 2026 -> Thanksgiving 2027 (364 days, 12 months): allowed");
const xmHeld = makeCtx({ surgeonRules: srPhil27, schedule: { "2026-12-24": { primary: PHILIP }, "2026-12-25": { primary: PHILIP } } });
okElig(R.eligibility(xmHeld, "2027-12-24", P, PHILIP), "Christmas 2026 -> Christmas 2027 (365 days, 12 months): allowed, same as Thanksgiving");
blocked(R.eligibility(xmHeld, "2027-11-25", P, PHILIP), "max-major-holidays:1", "Christmas 2026 -> Thanksgiving 2027 is 11 months");
blocked(R.eligibility(xmHeld, "2026-12-31", P, PHILIP), "max-major-holidays:1", "Christmas -> New Year's, same month");
const tg27 = makeCtx({ surgeonRules: srPhil27, schedule: { "2027-11-25": { primary: PHILIP } } });
blocked(R.eligibility(tg27, "2026-12-24", P, PHILIP), "max-major-holidays:1", "symmetric: a later held unit blocks an earlier date inside 12 months");
okElig(R.eligibility(tg27, "2026-11-26", P, PHILIP), "...but not one exactly 12 months earlier");

step("tests-03/contract-004: memoized soft entries survive caller mutation");
const m1 = R.eligibility(clean, "2026-11-02", P, KHAN);
const m1Before = JSON.stringify(m1.soft);
ok(m1.soft.length > 0);
m1.soft[0].weight = 999; m1.soft[0].reason = "corrupted";
eq(JSON.stringify(R.eligibility(clean, "2026-11-02", P, KHAN).soft), m1Before, "entry mutation does not leak into the memo");
const m2 = R.eligibility(clean, "2026-11-18", P, FIERCE);
m2.soft.forEach(s => { s.weight = 42; });
eq(R.eligibility(clean, "2026-11-18", P, FIERCE).soft, [{ reason: "preferred", weight: -1 }]);

step("tests-04: an import/manual lock holder stays eligible and reports conflicts");
const eastTg = makeCtx({ eastBusyDays: { [KHAN]: ["2026-11-13", "2026-11-14", "2026-11-15", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-12-11", "2026-12-12", "2026-12-13"] } });
const lh = R.eligibility(eastTg, "2026-11-26", P, KHAN);
okElig(lh, "locked Thanksgiving primary on an East-busy day");
eq(lh.lockHolder, true); eq(lh.hard, []); has(lh.conflicts, "east-busy");
eq(R.holidayUnitCandidates(eastTg, units[0], P), [KHAN], "the locked holder is still the unit's primary candidate");
eq(R.holidayUnitCandidates(eastTg, units[0], B), [PHILIP, FIERCE], "backup candidates (Burchett's November list is not waived on the unit - small items 9/22)");
blocked(R.eligibility(eastTg, "2026-11-13", P, KHAN), "east-busy", "an unlocked East-busy day is still blocked");
ok(R.weekendUnitPatterns(eastTg, "2026-11-27").length === 1 && R.weekendUnitPatterns(eastTg, "2026-11-27")[0].members.fri === KHAN, "Thanksgiving weekend keeps its locked block");
// Prompt 23 review (10/1): pin moved deliberately to Khan's pre-9/30 rules (no hardNeverWeekdaysNoticeDays - the OR-day rule
// hard on every date); with his 56-day notice a slot he HOLDS reads the soft term instead (pinned in the Prompt 23 B4 block)
const lh2 = R.eligibility(makeCtx({ schedule: { "2026-11-03": { primary: KHAN, primaryLocked: true } }, surgeonRules: srPre23 }), "2026-11-03", P, KHAN);
okElig(lh2); eq(lh2.lockHolder, true); eq(lh2.conflicts, ["hard-never-weekday:Tue"], "manual lock on an OR day: kept, conflict reported");
const lh3 = R.eligibility(ctx, "2026-10-20", P, SARKAR);
eq(lh3.lockHolder, true); eq(lh3.conflicts, [], "a clean locked row has no conflicts");
eq(R.eligibility(ctx, "2026-11-26", P, KHAN).lockHolder, true);
eq(R.eligibility(clean, "2026-11-26", P, KHAN).lockHolder, undefined, "an unlocked slot carries no lockHolder flag");
blocked(R.eligibility(ctx, "2026-11-26", B, KHAN), "holds-other-role", "the lock covers one role only");

step("tests-05: role mask on availability rows");
okElig(R.eligibility(clean, "2026-11-01", P, PHILIP), "11/1 primary via his October PRIMARY row (spill-over is additive)");
okElig(R.eligibility(clean, "2026-11-01", B, PHILIP), "9/22: backup is open outside his weeks regardless of the row (row scoping is shown on Sarkar's window in fidelity-02)");
const maskCtx = withRows([row(ACTON, "unavailable", "2026-11-17", "primary"), row(BURCHETT, "unavailable", "2027-01-23", "backup")]);   // Tue 11/17 is on Acton's November backup list (T); Sat 1/23 (1/9 was Burchett's vacation from 9/22 evening until 10/10)
blocked(R.eligibility(maskCtx, "2026-11-17", P, ACTON), "unavailable-row");
okElig(R.eligibility(maskCtx, "2026-11-17", B, ACTON), "a primary-only unavailable row leaves backup open");
blocked(R.eligibility(maskCtx, "2027-01-23", B, BURCHETT), "unavailable-row");
okElig(R.eligibility(maskCtx, "2027-01-23", P, BURCHETT), "a backup-only unavailable row leaves primary open");

step("tests-06: backup cap lower boundary");
const pb6 = {};
["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"].forEach(d => { pb6[d] = { backup: PHILIP }; });
okElig(R.eligibility(makeCtx({ schedule: pb6 }), "2026-12-21", B, PHILIP), "7th backup day is within the cap");
pb6["2026-12-13"] = { backup: PHILIP };
blocked(R.eligibility(makeCtx({ schedule: pb6 }), "2026-12-21", B, PHILIP), "backup-cap:7", "the 8th is not");

/* ------------------------------------------------ 9/22: backup is open to everyone */
step("backup open to everyone (9/22)");
// Rules doc section 1 "Roles per day" and the section 3 per-surgeon 9/22 lines:
// outreach days, OR days, Clinton/Aledo days and the dated whitelists restrict
// PRIMARY only. Every date below is a real seed date.
// Khan: Tue/Thu OR days
blocked(R.eligibility(clean, "2026-11-05", P, KHAN), "hard-never-weekday:Thu", "Khan primary on his OR day stays hard");
okElig(R.eligibility(clean, "2026-11-05", B, KHAN), "Khan backup Thu 11/05");
lacks(R.eligibility(clean, "2026-11-05", B, KHAN).hard, "weekday-not-allowed", "the Mon/Wed allow-list restricts primary only");
okElig(R.eligibility(clean, "2026-11-03", B, KHAN), "Khan backup Tue 11/03");
lacksSoft(R.eligibility(clean, "2026-11-02", B, KHAN), "auto-offer-weekday", "auto-offer is a primary soft");
hasSoft(R.eligibility(clean, "2026-11-02", P, KHAN), "auto-offer-weekday", "...and still applies to primary");
// Burchett: recurring whitelist and governed months
blocked(R.eligibility(clean, "2027-01-07", P, BURCHETT), "not-recurring-available", "an ordinary Thursday is not on his recurring list (January: ungoverned; November is governed for both roles since T)");
okElig(R.eligibility(clean, "2027-01-07", B, BURCHETT), "Burchett backup Thu 1/07");
blocked(R.eligibility(clean, "2026-12-03", P, BURCHETT), "whitelist-month", "12/03 is not on his December list");
blocked(R.eligibility(clean, "2026-12-03", B, BURCHETT), "whitelist-month", "9/23: Burchett backup 12/03 is off his December list, which governs both roles (before 9/23: okElig - primary only)");
// Acton: outreach Mondays/Wednesdays (hard) and his soft avoids (medium for primary, low for backup)
blocked(R.eligibility(clean, "2026-11-09", P, ACTON), "recurring-unavailable:Mon", "2nd Monday");
// Prompt 12 Y FLIP (9/22 evening): under T this read whitelist-month (11/09 off his November backup list). His list is
// preferences now; what still closes 11/09 backup to him is Fierce's derived week (the derived lock), so the open-backup
// check below keeps using the next 2nd Monday.
blocked(R.eligibility(clean, "2026-11-09", B, ACTON), "derived-lock-held:s5", "Y: 11/09 backup is inside Fierce's derived week - his derived lock, no whitelist-month any more");
lacks(R.eligibility(clean, "2026-11-09", B, ACTON).hard, "whitelist-month", "Y: ...no whitelist-month on his November backup");
blocked(R.eligibility(clean, "2026-12-14", P, ACTON), "recurring-unavailable:Mon", "2nd Monday of December");
okElig(R.eligibility(clean, "2026-12-14", B, ACTON), "Acton backup 12/14 (2nd Monday, outside any derived week)");
const tueP = R.eligibility(clean, "2027-01-12", P, ACTON), tueB = R.eligibility(clean, "2027-01-12", B, ACTON); // January: ungoverned
// Prompt 12 X FLIP (9/22 evening): before X these read weight 3 (primary) / 1 (backup) for the soft "recurring-avoid:Tue";
// the avoid is gone - Tuesday is a hard PRIMARY rule for him and backup carries no Tuesday term at all.
blocked(tueP, "hard-never-weekday:Tue", "X: Acton Tuesday primary is hard (no soft avoid left)");
okElig(tueB, "X: Acton Tuesday backup stays open"); lacksSoft(tueB, "recurring-avoid:Tue", "X: ...with no soft Tuesday term for backup");
eq((R.eligibility(clean, "2027-01-10", B, ACTON).soft.find(s => s.reason === "recurring-avoid:Sun") || {}).weight, 1, "Sunday before a 2nd Monday: low (1) for backup");
eq((R.eligibility(clean, "2027-01-10", P, ACTON).soft.find(s => s.reason === "recurring-avoid:Sun") || {}).weight, 3, "...medium (3) for primary");
// Philip: the weeks whitelist, the Aledo week (soft) and day-before-Aledo (hard) are primary rules
blocked(R.eligibility(clean, "2026-11-04", P, PHILIP), "outside-available-weeks", "Wed 11/04 is outside his weeks");
okElig(R.eligibility(clean, "2026-11-04", B, PHILIP), "Philip backup 11/04 outside his weeks");
const alP = R.eligibility(clean, "2026-11-17", P, PHILIP), alB = R.eligibility(clean, "2026-11-17", B, PHILIP); // Tue before the 3rd Wed, Aledo week of 11/16
hasSoft(alP, "aledo-week", "aledo-week soft for primary");
lacksSoft(alB, "aledo-week", "no aledo-week soft for backup");
blocked(alP, "day-before-aledo");
okElig(alB, "Philip backup the day before an Aledo day (aledoDayBeforeRoles stays [primary])");
// Fierce: the seed pattern opens Tue/Thu/Fri/Sat/Sun backup; primary is unchanged
blocked(R.eligibility(clean, "2026-11-03", P, FIERCE), "weekday-pattern:Tue", "Clinton Tuesday primary");
okElig(R.eligibility(clean, "2026-11-03", B, FIERCE), "Fierce backup Tue 11/03");
okElig(R.eligibility(clean, "2026-11-05", B, FIERCE), "Fierce backup Thu 11/05");
blocked(R.eligibility(clean, "2026-11-06", P, FIERCE), "weekend-block-only", "a standalone Friday primary stays block-only");
okElig(R.eligibility(clean, "2026-11-06", B, FIERCE), "Fierce standalone Friday backup (no asBlockMember)");
okElig(R.eligibility(clean, "2026-11-07", B, FIERCE), "Fierce standalone Saturday backup");
blocked(R.eligibility(clean, "2026-11-02", P, FIERCE), "weekday-pattern:Mon", "Monday primary unchanged");
okElig(R.eligibility(clean, "2026-11-02", B, FIERCE), "Monday backup unchanged");
// Sarkar: backup inside her windows only; since 9/22 evening she has no Fri/Sun rule at all (windows are Mon-Fri)
okElig(R.eligibility(clean, "2026-11-17", B, SARKAR), "Sarkar backup 11/17 inside the Nov 16-20 window");
blocked(R.eligibility(clean, "2026-11-25", B, SARKAR), "outside-window", "Sarkar backup 11/25 outside her window");
// pin moved deliberately 10/29 (Prompt 33): a window Friday exists only in the 9/22 fixture now (the seed's windows end on Thursday)
okElig(R.eligibility(clean922, "2026-11-20", P, SARKAR), "9/22 fixture: a window Friday primary is open (9/22 evening)");
okElig(R.eligibility(clean922, "2026-11-20", B, SARKAR), "9/22 fixture: a window Friday backup is open");
blocked(R.eligibility(clean, "2026-11-20", B, SARKAR), "outside-window", "10/29 seed: Fri 11/20 backup is outside her window (no Friday call - backup open to everyone, not outside a window)");
okElig(R.eligibility(clean, "2026-11-19", B, SARKAR), "10/29 seed: Thu 11/19 backup inside the Nov 16-19 window");
// hardNeverWeekdaysRoles: explicit in the seed (Khan), engine default [primary] when absent, listing both roles still closes backup.
// Sarkar's hardNeverWeekdays keys are gone since 9/22 evening (item N) - the synthetic hardNever below keeps the
// absent-roles-key behaviour pinned on her too.
eq(seed.surgeonRules[KHAN].hardNeverWeekdaysRoles, ["primary"], "seed: Khan's roles list is explicit");
ok(!("hardNeverWeekdaysRoles" in seed.surgeonRules[SARKAR]), "seed: Sarkar carries no hardNeverWeekdaysRoles (no hardNeverWeekdays either)");
// pin moved deliberately 10/29: her Mon-Fri windows come from SR_SARKAR_922 so the synthetic rule still meets a window Friday
const srNoRoles = clone(seed.surgeonRules); delete srNoRoles[KHAN].hardNeverWeekdaysRoles; srNoRoles[SARKAR].hardNeverWeekdays = ["Fri"]; srNoRoles[SARKAR].availableWindows = clone(SR_SARKAR_922[SARKAR].availableWindows);
const noRoles = makeCtx({ schedule: {}, surgeonRules: srNoRoles });
blocked(R.eligibility(noRoles, "2026-11-05", P, KHAN), "hard-never-weekday:Thu", "absent roles key: primary still blocked");
okElig(R.eligibility(noRoles, "2026-11-05", B, KHAN), "absent roles key: the engine default is [primary]");
blocked(R.eligibility(noRoles, "2026-11-20", P, SARKAR), "hard-never-weekday:Fri", "a synthetic hardNeverWeekdays [Fri] on Sarkar still blocks her window Friday primary (generic rule, data-driven)");
okElig(R.eligibility(noRoles, "2026-11-20", B, SARKAR), "absent roles key (Sarkar, synthetic hardNever): a window Friday backup is open");
const srBoth = clone(seed.surgeonRules); srBoth[KHAN].hardNeverWeekdaysRoles = ["primary", "backup"];
blocked(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srBoth }), "2026-11-05", B, KHAN), "hard-never-weekday:Thu", "listing both roles still closes backup");

step("still blocks backup (9/22 pins)");
blocked(R.eligibility(ctx, "2026-11-20", B, ACTON), "time-off:2026-11-20");
blocked(R.eligibility(ctx, "2026-11-26", B, ACTON), "holiday-opt-out:Thanksgiving");
blocked(R.eligibility(ctx, "2026-11-26", B, KHAN), "holds-other-role", "locked Thanksgiving primary");
blocked(R.eligibility(clean, "2026-12-09", B, FIERCE), "derived-lock:primary");
blocked(R.eligibility(clean, "2026-11-11", B, PHILIP), "derived-lock-held:s5");
blocked(R.eligibility(clean, "2026-11-11", B, BURCHETT), "whitelist-month", "T: Burchett 11/11 backup is off his November list");
blocked(R.eligibility(ctx, "2026-09-30", B, BURCHETT), "slot-locked:s5");
blocked(R.eligibility(clean, "2026-10-18", B, BURCHETT), "unavailable-row");
blocked(R.eligibility(clean, "2026-10-23", B, PHILIP), "no-backup-row");
const pbCap = {};
["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"].forEach(d => { pbCap[d] = { backup: PHILIP }; });
blocked(R.eligibility(makeCtx({ schedule: pbCap }), "2026-12-21", B, PHILIP), "backup-cap:7");
blocked(R.eligibility(makeCtx({ schedule: { "2026-12-12": { backup: PHILIP } } }), "2026-12-26", B, PHILIP), "backup-weekend-cap:1");
const eastThu = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2026-11-05"] } });
blocked(R.eligibility(eastThu, "2026-11-05", P, KHAN), "east-busy");
okElig(R.eligibility(eastThu, "2026-11-05", B, KHAN), "Khan backup on an East-busy Thursday: East never blocks backup (eastBlocksBackup false)");

step("backup opt-out (9/22)");
ok(ctx.activeIds.every(id => seed.surgeonRules[id].backupOptOut === false), "seed: every surgeon carries backupOptOut:false - nobody has opted out");
const srOpt = clone(seed.surgeonRules); srOpt[BURCHETT].backupOptOut = true; srOpt[KHAN].backupOptOut = true;
const opt = makeCtx({ surgeonRules: srOpt }); // seed schedule: Thanksgiving locked to Khan
blocked(R.eligibility(opt, "2026-11-05", B, BURCHETT), "backup-opt-out", "ordinary Thursday");
blocked(R.eligibility(opt, "2026-11-26", B, BURCHETT), "backup-opt-out", "holiday-unit day: never waived");
blocked(R.eligibility(opt, "2026-12-09", B, BURCHETT), "backup-opt-out", "a day on his own December list does not lift it");
okElig(R.eligibility(opt, "2026-12-14", P, BURCHETT), "primary unaffected (listed December Monday outside Fierce's derived week)");
okElig(R.eligibility(opt, "2026-12-01", P, BURCHETT), "primary unaffected (1st Tuesday, listed)");
blocked(R.eligibility(opt, "2026-12-02", B, KHAN), "backup-opt-out", "Khan on a Wednesday");
okElig(R.eligibility(opt, "2026-12-02", P, KHAN), "Khan primary Wednesday unaffected (12/2: 11/4 is Acton's locked primary since T)");
blocked(R.eligibility(withRows([row(BURCHETT, "available", "2026-11-05", "backup")], { surgeonRules: srOpt }), "2026-11-05", B, BURCHETT), "backup-opt-out", "an explicit available row does not lift it");
eq(R.holidayUnitCandidates(opt, units[0], B), [PHILIP, FIERCE], "opted out: no longer a Thanksgiving backup candidate");
const lockedOpt = R.buildContext(SA.seedToContextInput(seed, { schedule: { "2026-11-05": { backup: BURCHETT, backupLocked: true } }, surgeonRules: srOpt, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER }));
const lo = R.eligibility(lockedOpt, "2026-11-05", B, BURCHETT);
ok(lo.ok && lo.lockHolder === true, "a manual lock is a fact: the holder stays ok...");
has(lo.conflicts, "backup-opt-out", "...with the opt-out reported as a conflict");

step("9/22 review fixes: empty roles list, backupPolicy switch, Sarkar backup not targeted");
// An empty hardNeverWeekdaysRoles list (one click too many in Setup) reads as the
// default [primary], never as "no role" - otherwise Khan's OR days would silently
// stop blocking primary too.
const srEmpty = clone(seed.surgeonRules); srEmpty[KHAN].hardNeverWeekdaysRoles = []; srEmpty[SARKAR].hardNeverWeekdays = ["Fri"]; srEmpty[SARKAR].hardNeverWeekdaysRoles = [];
const emptyRoles = makeCtx({ schedule: {}, surgeonRules: srEmpty });
blocked(R.eligibility(emptyRoles, "2026-11-05", P, KHAN), "hard-never-weekday:Thu", "empty roles list: primary still blocked (reads as the default)");
okElig(R.eligibility(emptyRoles, "2026-11-05", B, KHAN), "empty roles list: backup open (reads as the default)");
blocked(R.eligibility(emptyRoles, "2026-11-20", P, SARKAR), "hard-never-weekday:Fri", "empty roles list (Sarkar with a synthetic hardNever Fri): a window Friday primary still blocked");
// groupRules.backupPolicy.openToEveryone is the data switch for the 9/22 doctrine
// (CLAUDE.md: every rule is data). true (the seed, and the default when the key is
// absent) = backup open to everyone; false restores the pre-9/22 reading in which
// the weekday-pattern family, the dated whitelists, the Aledo week and the
// hardNeverWeekdays default govern BOTH roles. Explicit per-surgeon data
// (hardNeverWeekdaysRoles, backupOptOut) is honoured either way.
eq(seed.groupRules.backupPolicy.openToEveryone, true, "seed: backupPolicy.openToEveryone is true");
const grClosed = clone(seed.groupRules); grClosed.backupPolicy.openToEveryone = false;
const closed = makeCtx({ schedule: {}, groupRules: grClosed, surgeonRules: srNoRoles });
blocked(R.eligibility(closed, "2026-11-05", B, KHAN), "hard-never-weekday:Thu", "closed policy: the hardNeverWeekdaysRoles default is both roles again");
blocked(R.eligibility(closed, "2027-01-07", B, BURCHETT), "not-recurring-available", "closed policy: recurring whitelist governs backup (January: ungoverned)");
blocked(R.eligibility(closed, "2026-12-03", B, BURCHETT), "whitelist-month", "closed policy: governed December governs backup");
blocked(R.eligibility(closed, "2026-12-14", B, ACTON), "recurring-unavailable:Mon", "closed policy: outreach Monday blocks backup");
// Prompt 12 X FLIP (9/22 evening): this pin used Acton's Tuesday avoid on 11/10 backup; that avoid is now the hard primary rule,
// so the same closed-policy weight check reads his remaining soft avoid (the Sunday before a 2nd Monday, 1/10/2027).
eq((R.eligibility(closed, "2027-01-10", B, ACTON).soft.find(s => s.reason === "recurring-avoid:Sun") || {}).weight, 3, "closed policy: recurring-avoid weighs medium for backup too");
blocked(R.eligibility(closed, "2026-11-04", B, PHILIP), "outside-available-weeks", "closed policy: weeks whitelist governs backup");
hasSoft(R.eligibility(closed, "2026-11-17", B, PHILIP), "aledo-week", "closed policy: aledo-week soft applies to backup");
hasSoft(R.eligibility(closed, "2026-11-02", B, KHAN), "auto-offer-weekday", "closed policy: auto-offer applies to backup");
okElig(R.eligibility(closed, "2026-11-02", P, KHAN), "closed policy: primary unchanged (Monday auto-offer)");
const grAbsent = clone(seed.groupRules); delete grAbsent.backupPolicy;
okElig(R.eligibility(makeCtx({ schedule: {}, groupRules: grAbsent, surgeonRules: srNoRoles }), "2026-11-05", B, KHAN), "absent backupPolicy key: open is the default");
const srOptClosed = clone(srNoRoles); srOptClosed[BURCHETT].backupOptOut = true;
blocked(R.eligibility(makeCtx({ schedule: {}, groupRules: grClosed, surgeonRules: srOptClosed }), "2026-12-01", B, BURCHETT), "backup-opt-out", "closed policy: the opt-out is independent of the switch");
// Sarkar (rules doc section 3, 9/22 evening; Prompt 12 item N): backup inside a window is
// allowed but never targeted - the window-week target bonus is a PRIMARY soft, so
// opening her window Fridays for backup (item I) must not reward a Friday backup.
// pin moved deliberately 10/29 (Prompt 33): the window-Friday pins run on SR_SARKAR_922 (the seed has no window Friday since Faraz 10/29)
hasSoft(R.eligibility(clean, "2026-11-16", P, SARKAR), "window-week-below-target", "window Monday primary: below-target bonus");
lacksSoft(R.eligibility(clean922, "2026-11-20", B, SARKAR), "window-week-below-target", "9/22 fixture: window Friday BACKUP carries no below-target bonus");
lacksSoft(R.eligibility(clean, "2026-11-17", B, SARKAR), "window-week-below-target", "window Tuesday BACKUP carries no below-target bonus");
okElig(R.eligibility(clean922, "2026-11-20", B, SARKAR), "9/22 fixture: ...and stays eligible (allowed, not targeted)");
lacksSoft(R.eligibility(clean, "2026-11-19", B, SARKAR), "window-week-below-target", "10/29 seed: window Thursday BACKUP carries no below-target bonus either");
okElig(R.eligibility(clean, "2026-11-19", B, SARKAR), "10/29 seed: ...and stays eligible (allowed, not targeted)");

step("tests-08: soft penalties that feed the score");
// Prompt 23: the block-style example reads Khan's pre-9/30 rules (srPre23 - see the context builders); his 9/30 shapes
// (a Friday alone is no mismatch, a lone Saturday is hard) are pinned in the Prompt 23 block.
const wkHeld = makeCtx({ schedule: { "2026-11-06": { primary: KHAN }, "2026-11-07": { primary: KHAN }, "2026-11-08": { primary: KHAN } }, surgeonRules: srPre23 });
eq(R.eligibility(wkHeld, "2026-11-13", P, KHAN).soft, [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "Friday after a full weekend");
eq(R.eligibility(cleanPre23, "2026-11-14", P, KHAN).soft, [{ reason: "pattern-mismatch:block", weight: 3 }], "lone Saturday for a block-style surgeon");
eq(R.eligibility(cleanPre23, "2026-11-14", P, KHAN, { skipPatternSoft: true }).soft, [], "skipPatternSoft drops the mismatch");
eq(R.eligibility(wkHeld, "2026-11-07", P, KHAN).soft, [], "Saturday inside the held block: no mismatch, no b2b");
eq(R.eligibility(wkHeld, "2026-11-14", P, KHAN).soft, [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "lone Saturday the weekend after the held block: both");
eq(R.eligibility(clean, "2027-01-23", P, BURCHETT).soft, [], "split-style surgeon on a lone Saturday: no mismatch (1/23: January is ungoverned)");
eq(R.eligibility(clean, "2027-01-22", P, BURCHETT).soft, [], "split-style on Friday with Saturday free: no mismatch");
eq(R.eligibility(makeCtx({ schedule: { "2027-01-23": { primary: BURCHETT } } }), "2027-01-22", P, BURCHETT).soft, [{ reason: "pattern-mismatch:split", weight: 3 }], "split-style holding Sat and asking for Fri: mismatch");
const srTarget = clone(seed.surgeonRules); srTarget[ACTON].monthlyTarget = 2;
const under = R.eligibility(makeCtx({ schedule: {}, surgeonRules: srTarget }), "2026-11-16", P, ACTON);
eq(under.soft.filter(s => s.reason.indexOf("target") >= 0), [{ reason: "under-target", weight: -1 }]);
const over1 = R.eligibility(makeCtx({ schedule: { "2026-11-04": { primary: ACTON }, "2026-11-16": { primary: ACTON } }, surgeonRules: srTarget }), "2026-11-06", P, ACTON); // 11/6: on his November list (governed since T)
eq(over1.soft.filter(s => s.reason.indexOf("target") >= 0), [{ reason: "over-target:1", weight: 1 }], "low * 1 over");
const over2 = R.eligibility(makeCtx({ schedule: { "2026-11-04": { primary: ACTON }, "2026-11-16": { primary: ACTON }, "2026-11-12": { primary: ACTON } }, surgeonRules: srTarget }), "2026-11-06", P, ACTON);
eq(over2.soft.filter(s => s.reason.indexOf("target") >= 0), [{ reason: "over-target:2", weight: 2 }], "low * 2 over");
eq(R.eligibility(makeCtx({ schedule: { "2026-11-04": { primary: ACTON } }, surgeonRules: srTarget }), "2026-11-16", P, ACTON).soft.filter(s => s.reason.indexOf("target") >= 0), [], "exactly on target: nothing");
eq(R.eligibility(clean, "2026-11-16", P, ACTON).soft.filter(s => s.reason.indexOf("target") >= 0), [], "monthlyTarget null: nothing");
// Small items (9/22, after J): a numeric monthlyTarget is a PRIMARY target - backup days never count toward it and a
// backup placement is never scored against it.
const tgtB = R.eligibility(makeCtx({ schedule: { "2026-11-03": { backup: ACTON }, "2026-11-05": { backup: ACTON }, "2026-11-17": { backup: ACTON } }, surgeonRules: srTarget }), "2026-11-06", P, ACTON);
eq(tgtB.soft.filter(s => s.reason.indexOf("target") >= 0), [{ reason: "under-target", weight: -1 }], "three BACKUP days held: still under the primary target of 2 (was over-target:2 when backup counted)");
const tgtOnB = R.eligibility(makeCtx({ schedule: { "2026-11-02": { primary: ACTON }, "2026-11-04": { primary: ACTON }, "2026-11-06": { primary: ACTON } }, surgeonRules: srTarget }), "2026-11-03", B, ACTON);
okElig(tgtOnB, "Acton backup 11/3 (on his list)");
eq(tgtOnB.soft.filter(s => s.reason.indexOf("target") >= 0), [], "a BACKUP placement carries no over/under-target term even with 3 primaries over a target of 2");
const ap = withRows([row(ACTON, "avoid", "2026-11-16"), row(ACTON, "prefer", "2026-11-17"), row(BURCHETT, "avoid", "2026-11-09", "any", "strong"), row(BURCHETT, "prefer", "2026-11-23", "any", -4)]);
eq(R.eligibility(ap, "2026-11-16", P, ACTON).soft.filter(s => s.reason === "avoid-row"), [{ reason: "avoid-row", weight: 3 }], "avoid defaults to medium");
eq(R.eligibility(ap, "2026-11-17", P, ACTON).soft.filter(s => s.reason === "prefer-row"), [{ reason: "prefer-row", weight: -1 }], "prefer defaults to weights.preferred");
eq(R.eligibility(ap, "2026-11-09", P, BURCHETT).soft.filter(s => s.reason === "avoid-row"), [{ reason: "avoid-row", weight: 10 }], "string weights resolve through the table");
eq(R.eligibility(ap, "2026-11-23", P, BURCHETT).soft.filter(s => s.reason === "prefer-row"), [{ reason: "prefer-row", weight: -4 }], "numeric prefer weight");
const srNoHard = clone(srPre23); srNoHard[KHAN].hardNeverWeekdays = []; // Prompt 23: from the pre-9/30 Khan (a lone Saturday was a pool day then; srPre23)
const nh = makeCtx({ schedule: {}, surgeonRules: srNoHard });
blocked(R.eligibility(nh, "2026-11-03", P, KHAN), "weekday-not-allowed:Tue", "without hardNever the allow-list itself blocks Tuesday");
okElig(R.eligibility(nh, "2026-11-05", B, KHAN), "9/22: the allow-list restricts primary only");
okElig(R.eligibility(nh, "2026-11-04", P, KHAN));
okElig(R.eligibility(nh, "2026-11-07", P, KHAN), "weekend days are pool days, not on the allow-list");
okElig(R.eligibility(withRows([row(KHAN, "available", "2026-11-03")], { surgeonRules: srNoHard }), "2026-11-03", P, KHAN), "a dated row lifts weekday-not-allowed");
blocked(R.eligibility(withRows([row(KHAN, "available", "2026-11-03", "backup")], { surgeonRules: srNoHard }), "2026-11-03", P, KHAN), "weekday-not-allowed:Tue", "but only for its own role");

step("tests-09: weekend pattern penalty arithmetic and shape dedupe");
// Prompt 23 (9/30): the Khan arithmetic below reads his pre-9/30 rules (srPre23: weekends contribution, block style, no
// 'friday' kind) - the generic block / split / daily mechanics it pins are unchanged; his 9/30 shapes have their own block.
const wpPre = R.weekendUnitPatterns(cleanPre23, "2027-01-22");
const dailiesPre = wpPre.filter(p => p.kind === "daily");
const penOf = (kind, f, s, u, list) => { const p = (list || wpPre).find(q => q.kind === kind && q.members.fri === f && q.members.sat === s && q.members.sun === u); return p ? p.penalty : null; };
// 9/22 (Prompt 12 L): Khan's primaryContribution "weekends" makes his full PRIMARY block the unit-level bonus
// -weights.weekendContribution (3); Fierce (block style, no contribution key) stays at 0.
eq(penOf("block", KHAN, KHAN, KHAN), -3, "block-style surgeon with primaryContribution weekends in a full primary block: -weekendContribution");
eq(penOf("block", FIERCE, FIERCE, FIERCE), 0, "block-style surgeon without the key in a block");
eq(penOf("block", BURCHETT, BURCHETT, BURCHETT), null, "Burchett cannot block: max consecutive 2");
eq(penOf("split", BURCHETT, ACTON, BURCHETT), 0, "the designed split pair");
// Prompt 23 A FLIP (9/30): this pin read penOf("split", ACTON, BURCHETT, ACTON) = 3 on 1/22-24 - Acton's recurring-avoid on
// Sunday 1/24 (before the 4th Monday). From January 2027 he avoids only the Sunday before the 2nd Monday, so 1/24 is free
// and the same mirror-split cost is pinned on 2/5-7 (Sunday 2/7 precedes the 2nd Monday 2/8; Burchett was away 1/9 until 10/10).
eq(penOf("split", ACTON, BURCHETT, ACTON), 0, "Prompt 23 A: Sunday 1/24 is no longer avoided - the mirror split on 1/22-24 is free");
eq(R.weekendUnitPatterns(cleanPre23, "2027-02-05").find(q => q.kind === "split" && q.members.fri === ACTON && q.members.sat === BURCHETT).penalty, 3, "the mirror split costs Acton's recurring-avoid on Sunday 2/7 (before the 2nd Monday 2/8)");
eq(R.weekendUnitPatterns(clean, "2027-01-29").find(q => q.kind === "split" && q.members.fri === ACTON && q.members.sat === BURCHETT).penalty, 0, "on a weekend without that Sunday (1/31) the mirror split is free");
eq(penOf("split", KHAN, BURCHETT, KHAN), 3, "block-style X in a split: one mismatch");
eq(penOf("split", KHAN, ACTON, KHAN), 3);
eq(penOf("split", BURCHETT, KHAN, BURCHETT), 3, "block-style Y on the Saturday: one mismatch");
ok(dailies.every(p => !(p.members.fri === p.members.sun && p.members.fri !== p.members.sat)), "split shapes are not repeated as daily");
ok(dailiesPre.every(p => !(p.members.fri === p.members.sun && p.members.fri !== p.members.sat)), "split shapes are not repeated as daily (pre-9/30 Khan)");
eq(Math.min.apply(null, dailiesPre.map(p => p.penalty)), 11, "cheapest daily = patternDaily 5 + Khan Fri mismatch 3 + Burchett Sun mismatch 3");
eq(penOf("daily", KHAN, BURCHETT, BURCHETT), 11);
const softSum = r => r.soft.reduce((a, s) => a + s.weight, 0);
const expectKBA = 5
  + softSum(R.eligibility(cleanPre23, "2027-01-22", P, KHAN, { skipPatternSoft: true })) + 3
  + softSum(R.eligibility(cleanPre23, "2027-01-23", P, BURCHETT, { skipPatternSoft: true })) + 0
  + softSum(R.eligibility(cleanPre23, "2027-01-24", P, ACTON, { skipPatternSoft: true })) + 3;
eq(penOf("daily", KHAN, BURCHETT, ACTON), expectKBA, "daily penalty = patternDaily + per-member mismatch + soft sums");
// Prompt 23 A FLIP: this read eq(expectKBA, 14, "Acton's Sunday-before-4th-Monday avoid (3) is inside it") - 1/24 carries no
// avoid from January 2027, so the same daily costs 11 (5 + Khan's Fri mismatch 3 + Acton's Sun mismatch 3).
eq(expectKBA, 11, "Prompt 23 A: Acton's Sunday 1/24 carries no recurring-avoid any more (14 before)");
const srPre23D = clone(srPre23);
const wpD = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, surgeonRules: srPre23D, groupRules: Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { patternDaily: 9 }) }) }));
eq(Math.min.apply(null, R.weekendUnitPatterns(wpD, "2027-01-22").filter(p => p.kind === "daily").map(p => p.penalty)), 15, "patternDaily weight is read from groupRules.weights");

step("contract-002: East feed shapes are validated, never silently dropped");
const EF = require("../east-feed.js");
const rawRows = EF.deriveFierceWeeks([{ weekMonday: "2026-11-09", data: { isBackup: true } }], { deriveFrom: "2026-11-02", statedWeeks: { eastBackup: ["2026-12-07"] } });
eq(rawRows.map(r => r.silvisRole), ["backup", "primary"]);
ok(rawRows.every(r => !r.surgeonId), "deriveFierceWeeks rows carry no surgeonId");
const rawCtx = makeCtx({ schedule: {}, eastDerived: rawRows });
eq(rawCtx.warnings.length, 2, "one warning per dropped row: " + JSON.stringify(rawCtx.warnings));
ok(rawCtx.warnings.every(w => w.indexOf("surgeonId") >= 0));
eq(Object.keys(rawCtx.derivedByDay).length, 0);
const nfId = seed.roster.find(x => x.code === "NF").id;
const fixedCtx = makeCtx({ schedule: {}, eastDerived: rawRows.map(r => Object.assign({}, r, { surgeonId: nfId })) });
eq(fixedCtx.warnings, []);
blocked(R.eligibility(fixedCtx, "2026-11-11", P, FIERCE), "derived-lock:backup", "with surgeonId attached the derivation works");
blocked(R.eligibility(fixedCtx, "2026-12-09", B, FIERCE), "derived-lock:primary");
eq(makeCtx({ schedule: {}, eastDerived: [{ surgeonId: "s9", weekMonday: "2026-11-09", silvisRole: "backup" }] }).warnings.length, 1, "unknown surgeonId warns");
eq(clean.warnings, [], "the normal fixtures produce no warnings");
const kb = { busy: new Set(["2026-11-02"]), reasons: { "2026-11-02": ["service-week"] } };
const kbCtx = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: kb } });
eq(kbCtx.warnings, []);
blocked(R.eligibility(kbCtx, "2026-11-02", P, KHAN), "east-busy", "deriveKhanBusyDays' { busy, reasons } object is accepted as-is");
okElig(R.eligibility(kbCtx, "2026-11-04", P, KHAN));
const badCtx = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: { foo: true, "2026-11-02": true } } });
eq(badCtx.warnings.length, 1, "non-date keys warn: " + JSON.stringify(badCtx.warnings));
blocked(R.eligibility(badCtx, "2026-11-02", P, KHAN), "east-busy", "the date keys still count");

/* ------------------------------------------------ Prompt 12 L (9/22): Khan = weekend primary when available */
step("L: primaryContribution weekends - per-day softs in eligibility");
// surgeonRules.<id>.primaryContribution === "weekends" (data; Khan in the seed, any surgeon in Setup) with
// groupRules.weights.weekendContribution (3 = medium): a Fri/Sat/Sun PRIMARY evaluated as a member of a full
// Fri+Sat+Sun block (opts.asBlockMember) earns the soft 'weekend-primary' at -weekendContribution per day, so
// repair and smoothing keep the block whole; a Fri/Sat/Sun BACKUP costs the soft 'weekend-backup' at
// +weekendContribution per day (single-day fills and repair keep him off weekend backup). Both are skipped under
// skipPatternSoft: weekendUnitPatterns adds ONE unit-level term of its own instead (next step) - never both.
// Prompt 23 B1 FLIP (Faraz 9/30): this pin read eq(seed Khan primaryContribution, "weekends"). Khan moved to "weekdays" (the
// mirror - pinned in the Prompt 23 block). The "weekends" mechanics below are generic and stay pinned on his pre-9/30 rules
// (srPre23 / cleanPre23 / busyPre23), the example surgeon they were written for.
eq(seed.surgeonRules[KHAN].primaryContribution, "weekdays", "Prompt 23: seed Khan primaryContribution = weekdays (was weekends)");
eq(srPre23[KHAN].primaryContribution, "weekends", "the pre-9/30 rules these pins read keep weekends");
const busyPre23 = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2026-11-02", "2026-11-07"] }, surgeonRules: srPre23 });
const wpRPre = R.weekendUnitPatterns(cleanPre23, "2026-11-06", "primary", ["2026-11-07", "2026-11-08"]);
eq(seed.groupRules.weights.weekendContribution, 3, "seed: groupRules.weights.weekendContribution = 3 (medium)");
eq(cleanPre23.weights.weekendContribution, 3, "ctx.weights carries weekendContribution");
const WC = cleanPre23.weights.weekendContribution;
const WK1 = ["2026-11-06", "2026-11-07", "2026-11-08"];
const asBlock = (d, trio) => ({ asBlockMember: true, assume: trio.filter(x => x !== d).map(x => ({ date: x, role: P })) });
const softOf = (r, reason) => r.soft.filter(s => s.reason === reason);
WK1.forEach(d => eq(softOf(R.eligibility(cleanPre23, d, P, KHAN, asBlock(d, WK1)), "weekend-primary"), [{ reason: "weekend-primary", weight: -WC }], "Khan primary as a full-block member on " + d + ": weekend-primary -" + WC));
lacksSoft(R.eligibility(cleanPre23, "2026-11-07", P, KHAN), "weekend-primary", "a lone Saturday primary (no asBlockMember) earns no bonus");
lacksSoft(R.eligibility(cleanPre23, "2026-11-06", P, KHAN, { assume: [{ date: "2026-11-08", role: P }] }), "weekend-primary", "Fri+Sun without the block flag earns no bonus");
lacksSoft(R.eligibility(cleanPre23, "2026-11-04", P, KHAN, { asBlockMember: true }), "weekend-primary", "a weekday is never a weekend block member");
lacksSoft(R.eligibility(cleanPre23, "2026-11-06", P, KHAN, Object.assign(asBlock("2026-11-06", WK1), { skipPatternSoft: true })), "weekend-primary", "skipPatternSoft drops weekend-primary (weekendUnitPatterns adds the unit-level term)");
WK1.forEach(d => eq(softOf(R.eligibility(cleanPre23, d, B, KHAN), "weekend-backup"), [{ reason: "weekend-backup", weight: WC }], "Khan backup on " + d + ": weekend-backup +" + WC));
okElig(R.eligibility(cleanPre23, "2026-11-07", B, KHAN), "weekend backup stays ELIGIBLE - the term is soft");
lacksSoft(R.eligibility(cleanPre23, "2026-11-03", B, KHAN), "weekend-backup", "a Tuesday backup carries no weekend-backup");
lacksSoft(R.eligibility(cleanPre23, "2026-11-06", B, KHAN, { skipPatternSoft: true }), "weekend-backup", "skipPatternSoft drops weekend-backup");
lacksSoft(R.eligibility(cleanPre23, "2026-11-06", P, KHAN, asBlock("2026-11-06", WK1)), "weekend-backup", "a primary never carries weekend-backup");
// Holiday units are NOT weekend units (review 9/22, fix stage): the per-day view must equal the unit view, where
// weekendUnitPatterns never sees a holiday-unit day (the generator's present = the non-holiday days) and 'full'
// means three present days. So: no weekend-backup on a holiday-unit day (genFillHoliday ranks by soft sums and
// "anyone can be on backup for holidays"); no weekend-primary when any of the weekend's Fri/Sat/Sun is a
// holiday-unit day (a reduced weekend is never a full block, whatever genHoldsFullBlock says); a non-holiday day of
// a reduced weekend still carries weekend-backup (the enumerator charges its backup term on reduced patterns too).
// pin moved deliberately 9/30 (Prompt 25): the seed's s1.holidayRules.holidaysOff ['Christmas'] (Faraz to confirm - seed
// openQuestions) now refuses Khan's Christmas backup, which would leave the weekend-backup check below vacuous (a blocked
// result never reaches the dynamic softs). The opt-out is pinned here; the per-day L check runs on Khan's pre-9/30 rules
// (srPre23, Prompt 23) WITHOUT it (srPre23NoXmas; srNoXmasOff - the current seed rules without it - is reused by the East and V
// blocks below), so it still proves that a holiday-unit Friday carries no weekend-backup.
blocked(R.eligibility(clean, "2026-12-25", B, KHAN), "holiday-opt-out:Christmas", "9/30: the seed's Christmas opt-out refuses Khan's Christmas Day backup");
const srNoXmasOff = clone(SA.seedToSurgeonRules(seed)); delete srNoXmasOff[KHAN].holidayRules;   // the seed rules without the opt-out (the East / V blocks below reuse it)
const srPre23NoXmas = clone(srPre23); delete srPre23NoXmas[KHAN].holidayRules;              // Khan pre-9/30 (the weekends contribution this L check is about), no opt-out
const xmasB = R.eligibility(makeCtx({ schedule: {}, surgeonRules: srPre23NoXmas }), "2026-12-25", B, KHAN);
okElig(xmasB, "Khan backup on Christmas Day (a holiday-unit Friday) is eligible without the 9/30 opt-out");
lacksSoft(xmasB, "weekend-backup", "...and carries no weekend-backup: holiday units are not weekend units");
lacksSoft(R.eligibility(cleanPre23, "2027-01-01", B, KHAN), "weekend-backup", "New Year's Day (unit Friday): no weekend-backup");
lacksSoft(R.eligibility(cleanPre23, "2026-11-27", B, KHAN), "weekend-backup", "Thanksgiving Friday (unit day): no weekend-backup");
const WKX = ["2026-12-25", "2026-12-26", "2026-12-27"];
const xmasSat = R.eligibility(cleanPre23, "2026-12-26", P, KHAN, asBlock("2026-12-26", WKX));
okElig(xmasSat, "Khan primary Sat 12/26 as a block member is eligible");
lacksSoft(xmasSat, "weekend-primary", "...but earns no weekend-primary: the Friday is Christmas, the weekend is reduced (unit view: full blocks only)");
lacksSoft(R.eligibility(cleanPre23, "2026-12-27", P, KHAN, asBlock("2026-12-27", WKX)), "weekend-primary", "Sun 12/27 likewise");
const TGF = ["2026-11-27", "2026-11-28", "2026-11-29"];
lacksSoft(R.eligibility(cleanPre23, "2026-11-28", P, KHAN, asBlock("2026-11-28", TGF)), "weekend-primary", "Thanksgiving Saturday as a 'block member' (genHoldsFullBlock ignores unit pre-emption): no bonus on a holiday-unit weekend");
hasSoft(R.eligibility(cleanPre23, "2026-12-26", B, KHAN), "weekend-backup", "Sat 12/26 is not a holiday day: backup there is still discouraged (reduced-weekend backup patterns carry the term too)");
eq(R.weekendUnitPatterns(cleanPre23, "2026-12-25", "primary", ["2026-12-26", "2026-12-27"]).find(q => q.kind === "block" && q.members.sat === KHAN).penalty, 0, "the unit view agrees: Khan's reduced Sat+Sun block after Christmas earns nothing");
ok(R.weekendUnitPatterns(cleanPre23, "2026-12-25", "backup", ["2026-12-26", "2026-12-27"]).filter(p => p.surgeons.indexOf(KHAN) >= 0).every(p => p.penalty >= WC), "...and every reduced backup pattern with him costs at least +" + WC);
// the East busy ctx: backup on an East day is allowed AND still carries the weekend-backup soft (it is a weekend day)
hasSoft(R.eligibility(busyPre23, "2026-11-07", B, KHAN), "weekend-backup", "backup on an East-busy Saturday: allowed, still discouraged");
// nobody else carries the key: Philip (block style too) gets neither term
lacksSoft(R.eligibility(cleanPre23, "2026-11-06", P, PHILIP, asBlock("2026-11-06", WK1)), "weekend-primary", "Philip: no primaryContribution, no bonus");
lacksSoft(R.eligibility(cleanPre23, "2026-11-07", B, PHILIP), "weekend-backup", "Philip: no primaryContribution, no penalty");
// generic and data-driven: the key on another surgeon, a different weight, the engine default, and 0 = off
const srWC = clone(srPre23); srWC[PHILIP].primaryContribution = "weekends"; delete srWC[KHAN].primaryContribution;
const grWC = Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { weekendContribution: 5 }) });
const wcCtx = makeCtx({ schedule: {}, surgeonRules: srWC, groupRules: grWC });
eq(softOf(R.eligibility(wcCtx, "2026-11-07", B, PHILIP), "weekend-backup"), [{ reason: "weekend-backup", weight: 5 }], "the key on Philip with weights.weekendContribution 5");
const WK2 = ["2026-11-13", "2026-11-14", "2026-11-15"]; // the weekend of Philip's listed week 11/09 (11/06 is outside his weeks: hard, no softs at all)
eq(softOf(R.eligibility(wcCtx, "2026-11-14", P, PHILIP, asBlock("2026-11-14", WK2)), "weekend-primary"), [{ reason: "weekend-primary", weight: -5 }], "...and his full block earns -5 (on his listed week)");
blocked(R.eligibility(wcCtx, "2026-11-07", P, PHILIP, asBlock("2026-11-07", WK1)), "outside-available-weeks", "the bonus never opens a weekend his hard rules close");
lacksSoft(R.eligibility(wcCtx, "2026-11-07", B, KHAN), "weekend-backup", "Khan without the key: nothing");
lacksSoft(R.eligibility(wcCtx, "2026-11-07", P, KHAN, asBlock("2026-11-07", WK1)), "weekend-primary", "Khan without the key: no bonus");
const grNoWC = clone(seed.groupRules); delete grNoWC.weights.weekendContribution;
eq(makeCtx({ schedule: {}, groupRules: grNoWC }).weights.weekendContribution, 3, "an older blob without weights.weekendContribution reads the engine default 3");
const grOffWC = Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { weekendContribution: 0 }) });
const offCtx = makeCtx({ schedule: {}, groupRules: grOffWC, surgeonRules: srPre23 });
lacksSoft(R.eligibility(offCtx, "2026-11-07", B, KHAN), "weekend-backup", "weekendContribution 0 switches the feature off (backup)");
lacksSoft(R.eligibility(offCtx, "2026-11-07", P, KHAN, asBlock("2026-11-07", WK1)), "weekend-primary", "weekendContribution 0 switches the feature off (primary)");
eq(R.weekendUnitPatterns(offCtx, "2026-11-06").find(q => q.kind === "block" && q.members.fri === KHAN).penalty, 0, "weekendContribution 0: his block is back at 0");

step("L: weekendUnitPatterns - the unit-level weekend contribution (no double count)");
// Inside weekendUnitPatterns every member is evaluated with skipPatternSoft, so the per-day softs above are OFF and
// exactly one unit-level term applies: role primary -> a FULL block held by a contribution surgeon gets
// -weekendContribution once; role backup -> every membership of a contribution surgeon (block, split X or Y,
// daily) gets +weekendContribution once per surgeon. Reduced blocks, splits and daily days earn no primary bonus.
ok(wpPre[0].kind === "block" && wpPre[0].members.fri === KHAN && wpPre[0].penalty === -WC, "the cheapest 1/22 primary pattern is Khan's full block at -" + WC + ": " + JSON.stringify(wpPre[0]));
eq(penOf("split", KHAN, BURCHETT, KHAN), 3, "primary split with Khan as X: only the style mismatch, no bonus (not a full block)");
eq(penOf("daily", KHAN, BURCHETT, BURCHETT), 11, "primary daily with Khan on Friday: unchanged (patternDaily 5 + mismatch 3 + Burchett Sun mismatch 3)");
eq(wpRPre.find(q => q.kind === "block" && q.members.sat === KHAN && q.members.sun === KHAN).penalty, 0, "a reduced Sat+Sun block (Friday pre-empted) earns no bonus - full blocks only");
// backup enumeration on 12/04-06 (11/13-15 is inside Fierce's derived Silvis-backup week: locked, no backup patterns)
const wpKB = R.weekendUnitPatterns(cleanPre23, "2026-12-04", "backup");
const penB = (kind, f, s, u) => { const p = wpKB.find(q => q.kind === kind && q.members.fri === f && q.members.sat === s && q.members.sun === u); return p ? p.penalty : null; };
eq(penB("block", KHAN, KHAN, KHAN), WC, "Khan as the weekend BACKUP block: +" + WC + " exactly once (not +" + 3 * WC + " - no per-day double count)");
eq(penB("split", KHAN, BURCHETT, KHAN), 3 + WC, "Khan as X of a backup split: style mismatch 3 + weekend contribution " + WC);
eq(penB("split", ACTON, KHAN, ACTON), 3 + WC, "Khan as the Saturday of a backup split (Acton Fri+Sun): 3 + " + WC + " (before 9/23 the partner here was Burchett)");
eq(penB("split", BURCHETT, KHAN, BURCHETT), null, "9/23: no Burchett Fri+Sun backup split on 12/04-06 - Fri 12/4 is off his December list, which governs backup too now");
eq(penB("split", ACTON, BURCHETT, ACTON), 0, "the Acton/Burchett backup split stays free");
ok(wpKB.filter(p => p.surgeons.indexOf(KHAN) >= 0).every(p => p.penalty >= WC), "every backup pattern that includes Khan costs at least +" + WC);
ok(wpKB.filter(p => p.kind === "daily" && p.surgeons.indexOf(KHAN) >= 0).every(p => p.penalty >= 5 + 3 + WC), "a daily backup pattern with Khan: patternDaily + his style mismatch + the contribution");
ok(wpKB[0].surgeons.indexOf(KHAN) < 0 && wpKB[0].penalty === 0, "the cheapest backup pattern excludes Khan: " + JSON.stringify(wpKB[0]));
// the same terms for Philip once the key moves to him (generic rule)
const wpPh = R.weekendUnitPatterns(wcCtx, "2026-11-13");
eq(wpPh.find(q => q.kind === "block" && q.members.fri === PHILIP).penalty, -5, "Philip's full primary block at -5 with the key on him (the weekend of his listed week 11/09)");
eq(wpPh.find(q => q.kind === "block" && q.members.fri === KHAN).penalty, 0, "Khan's block back at 0 without the key");
ok(R.weekendUnitPatterns(wcCtx, "2026-11-13", "backup").filter(p => p.surgeons.indexOf(PHILIP) >= 0).every(p => p.penalty >= 5), "Philip's backup memberships cost at least +5 with the key on him");

/* ------------------------------------------------ Prompt 12 L.2 (9/22): East cross-reference, end to end */
step("L: East cross-reference covers every Davenport source (week row -> deriveKhanBusyDays -> ctx -> eligibility)");
// One synthetic Davenport week row per source, run through east-feed.deriveKhanBusyDays exactly as the app's ctx
// builder and scripts/preview-generate.js do, fed as ctx input eastBusyDays[s1], then eligibility(): PRIMARY is
// blocked by 'east-busy' on every day he holds East call and BACKUP stays eligible on the same day (subject only
// to the ordinary rules - eastBlocksBackup false). The rows use "s6" for FAK: that is his DAVENPORT id (production
// resolves it by roster code, never by id); the Silvis roster id is s1 - the East feed matches on code.
const DFAK = "s6";
const sortedSet = s => [...s].sort();
const eastCtx = (weekRows, opts) => {
  const kb = EF.deriveKhanBusyDays(weekRows, DFAK, Object.assign({ eastBackupCountsAsBusy: seed.surgeonRules[KHAN].eastFeed.eastBackupCountsAsBusy === true }, opts || {}));
  // 9/30 (Prompt 25), moved deliberately: the seed rules without the Christmas opt-out (srNoXmasOff), so the holidayCoverage
  // row's 12/24 - 12/25 checks below stay about East ("backup stays eligible") and not about holidaysOff.
  return { kb, ctx: makeCtx({ schedule: {}, surgeonRules: srNoXmasOff, eastBusyDays: { [KHAN]: kb } }) };
};
const busyPrimaryFreeBackup = (c, d, why) => { has(R.eligibility(c, d, P, KHAN).hard, "east-busy", why + ": primary must be east-busy on " + d); okElig(R.eligibility(c, d, B, KHAN), why + ": backup must stay eligible on " + d); lacks(R.eligibility(c, d, B, KHAN).hard, "east-busy", why + ": backup never cites east-busy"); };
const freePrimaryAndBackup = (c, d, why) => { lacks(R.eligibility(c, d, P, KHAN).hard, "east-busy", why + ": primary must NOT be east-busy on " + d); okElig(R.eligibility(c, d, B, KHAN), why + ": backup eligible on " + d); };
const NIGHTS_OTHERS = { mon: "s1", tue: "s2", wed: "s3", thu: "s4", wknd: "s5" };
eq(seed.surgeonRules[KHAN].eastFeed.eastBackupCountsAsBusy, true, "seed: s1.eastFeed.eastBackupCountsAsBusy true");
eq([seed.surgeonRules[KHAN].eastFeed.eastBlocksPrimary, seed.surgeonRules[KHAN].eastFeed.eastBlocksBackup], [true, false], "seed: East blocks primary only");
{ // dayCall = the service week Mon..Sat (Sat 07:00 -> Sun 07:00 is his); Sunday is not
  const { kb, ctx: c } = eastCtx([{ weekMonday: "2026-11-02", data: { dayCall: DFAK, nights: NIGHTS_OTHERS, off: "s7" } }]);
  eq(sortedSet(kb.busy), ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"], "dayCall: Mon..Sat derived");
  ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"].forEach(d => busyPrimaryFreeBackup(c, d, "dayCall"));
  freePrimaryAndBackup(c, "2026-11-08", "dayCall Sunday");
  eq(kb.reasons["2026-11-07"], ["service-week"], "the Saturday carries the service-week reason");
}
{ // nights.mon / tue / wed / thu = that weeknight (one row, all four, so each weekday is checked)
  const { kb, ctx: c } = eastCtx([{ weekMonday: "2026-11-30", data: { dayCall: "s2", nights: { mon: DFAK, tue: DFAK, wed: DFAK, thu: DFAK, wknd: "s5" }, off: "s7" } }]);
  eq(sortedSet(kb.busy), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"], "nights.mon..thu: Mon..Thu derived");
  [["mon", "2026-11-30"], ["tue", "2026-12-01"], ["wed", "2026-12-02"], ["thu", "2026-12-03"]].forEach(([k, d]) => { eq(kb.reasons[d], ["night"], "nights." + k + " -> " + d); busyPrimaryFreeBackup(c, d, "nights." + k); });
  freePrimaryAndBackup(c, "2026-12-04", "the Friday after four weeknights");
}
{ // nights.wknd = Friday night + Sunday, NOT Saturday day
  const { kb, ctx: c } = eastCtx([{ weekMonday: "2026-11-16", data: { dayCall: "s2", nights: Object.assign({}, NIGHTS_OTHERS, { wknd: DFAK }), off: "s7" } }]);
  eq(sortedSet(kb.busy), ["2026-11-20", "2026-11-22"], "nights.wknd: Fri + Sun derived");
  busyPrimaryFreeBackup(c, "2026-11-20", "nights.wknd Friday");
  busyPrimaryFreeBackup(c, "2026-11-22", "nights.wknd Sunday");
  freePrimaryAndBackup(c, "2026-11-21", "nights.wknd Saturday (the service-week surgeon's day)");
}
{ // holidayCoverage: his own 24h holiday is busy; a holiday held by someone else clears his service-week day
  const { kb, ctx: c } = eastCtx([{ weekMonday: "2026-12-21", data: { dayCall: DFAK, nights: NIGHTS_OTHERS, off: "s7",
    holidayCoverage: { "2026-12-24": { surgeonId: DFAK, role: "holiday_24h" }, "2026-12-25": { surgeonId: "s3", role: "holiday_24h" } } } }]);
  eq(sortedSet(kb.busy), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-26"], "holidayCoverage: 12/24 his, 12/25 someone else's (service-week Friday cleared)");
  eq(kb.reasons["2026-12-24"], ["service-week", "holiday"], "his holiday keeps every reason");
  busyPrimaryFreeBackup(c, "2026-12-24", "holidayCoverage (his 24h unit, a Silvis holiday-unit day)");
  // V (9/22 evening): the FEED clears 12/25 (kb.busy above lacks it), but 12/25 is a standing East day every year - primary blocked by V, backup still free
  const v1225 = R.eligibility(c, "2026-12-25", P, KHAN);
  blocked(v1225, "east-busy", "holidayCoverage held by another Davenport surgeon clears the feed day, yet 12/25 is a standing East day (V)");
  eq(v1225.eastStanding, "Christmas", "...named as the standing entry, not a feed day");
  okElig(R.eligibility(c, "2026-12-25", B, KHAN), "backup 12/25 stays eligible");
  busyPrimaryFreeBackup(c, "2026-12-26", "the service-week Saturday after the holiday");
  const lone = eastCtx([{ weekMonday: "2026-11-23", data: { dayCall: "s2", nights: NIGHTS_OTHERS, off: "s7", holidayCoverage: { "2026-11-26": { surgeonId: DFAK, role: "holiday_24h" } } } }]);
  eq(sortedSet(lone.kb.busy), ["2026-11-26"], "a holiday unit alone: only that day");
  busyPrimaryFreeBackup(lone.ctx, "2026-11-26", "holidayCoverage alone (Thanksgiving Thursday, clean schedule)");
  freePrimaryAndBackup(lone.ctx, "2026-11-25", "the Wednesday before it");
}
{ // dayCallOverrides: an override of a service-week day to someone else frees it; an override TO FAK on another
  // surgeon's week marks it (holiday 24h > overrides > dayCall)
  const { kb, ctx: c } = eastCtx([
    { weekMonday: "2026-11-02", data: { dayCall: DFAK, nights: NIGHTS_OTHERS, off: "s7", dayCallOverrides: { "2026-11-04": "s2" } } },
    { weekMonday: "2026-12-14", data: { dayCall: "s2", nights: NIGHTS_OTHERS, off: "s7", dayCallOverrides: { "2026-12-16": DFAK } } }
  ]);
  eq(sortedSet(kb.busy), ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06", "2026-11-07", "2026-12-16"], "dayCallOverrides: 11/04 released, 12/16 taken");
  freePrimaryAndBackup(c, "2026-11-04", "dayCallOverrides to someone else on his service week");
  busyPrimaryFreeBackup(c, "2026-11-02", "the rest of that service week");
  eq(kb.reasons["2026-12-16"], ["override"], "an override to FAK on a non-service week");
  busyPrimaryFreeBackup(c, "2026-12-16", "dayCallOverrides to FAK");
  freePrimaryAndBackup(c, "2026-12-14", "the other days of that week are not his");
}
{ // isBackup week (the Davenport group is backup): the days FAK holds count as busy for primary with
  // eastBackupCountsAsBusy true (the seed), and are free with false - backup allowed either way
  const row = [{ weekMonday: "2027-01-04", data: { dayCall: "s2", nights: Object.assign({}, NIGHTS_OTHERS, { mon: DFAK }), off: "s7", isBackup: true } }];
  const on = eastCtx(row);
  eq(sortedSet(on.kb.busy), ["2027-01-04"], "isBackup week: his Monday night derived (seed flag true)");
  eq(on.kb.reasons["2027-01-04"], ["night", "backup-week"], "tagged backup-week");
  busyPrimaryFreeBackup(on.ctx, "2027-01-04", "isBackup week with eastBackupCountsAsBusy true");
  freePrimaryAndBackup(on.ctx, "2027-01-05", "a backup week is never busy wholesale");
  const off = eastCtx(row, { eastBackupCountsAsBusy: false });
  eq(sortedSet(off.kb.busy), [], "eastBackupCountsAsBusy false: dropped from the busy set");
  eq(off.kb.reasons["2027-01-04"], ["ignored:night", "ignored:backup-week"], "...but still explained");
  freePrimaryAndBackup(off.ctx, "2027-01-04", "isBackup week with eastBackupCountsAsBusy false");
}
{ // all sources in one feed: the busy set is the union, nothing leaks onto a day with no East call
  const all = eastCtx([
    { weekMonday: "2026-11-02", data: { dayCall: DFAK, nights: NIGHTS_OTHERS, off: "s7", dayCallOverrides: { "2026-11-04": "s2" } } },
    { weekMonday: "2026-11-16", data: { dayCall: "s2", nights: Object.assign({}, NIGHTS_OTHERS, { wknd: DFAK }), off: "s7" } },
    { weekMonday: "2026-11-30", data: { dayCall: "s2", nights: Object.assign({}, NIGHTS_OTHERS, { wed: DFAK }), off: "s7" } },
    { weekMonday: "2026-12-21", data: { dayCall: DFAK, nights: NIGHTS_OTHERS, off: "s7", holidayCoverage: { "2026-12-24": { surgeonId: DFAK }, "2026-12-25": { surgeonId: "s3" } } } },
    { weekMonday: "2027-01-04", data: { dayCall: "s2", nights: Object.assign({}, NIGHTS_OTHERS, { mon: DFAK }), off: "s7", isBackup: true } }
  ]);
  eq(sortedSet(all.kb.busy), ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-20", "2026-11-22", "2026-12-02", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-26", "2027-01-04"], "every source in one feed");
  eq(all.ctx.warnings, [], "the { busy, reasons } object is accepted without a warning");
  all.kb.busy.forEach(d => has(R.eligibility(all.ctx, d, P, KHAN).hard, "east-busy", "primary east-busy on " + d));
  all.kb.busy.forEach(d => okElig(R.eligibility(all.ctx, d, B, KHAN), "backup eligible on " + d));
  ["2026-11-04", "2026-11-08", "2026-11-21", "2026-12-27", "2027-01-05"].forEach(d => lacks(R.eligibility(all.ctx, d, P, KHAN).hard, "east-busy", "no East reason leaks onto " + d));
  ok(!all.kb.busy.has("2026-12-25"), "the FEED clears 12/25 (someone else's holiday coverage) - the primary block that day is V's standing rule (below), not the feed");
  // and his Friday 11/20 (East Friday night) still allows the weekend BACKUP, never a hard block. Prompt 23 B1 FLIP (9/30):
  // this read hasSoft(fb, "weekend-backup") - his contribution is "weekdays" now, which has no backup term (the weekends
  // mode's backup penalty stays pinned on his pre-9/30 rules in the L block above).
  const fb = R.eligibility(all.ctx, "2026-11-20", B, KHAN);
  okElig(fb, "backup on an East Friday"); lacksSoft(fb, "weekend-backup", "Prompt 23: no weekend-backup term under primaryContribution weekdays");
}

/* ------------------------------------------------ purity and speed */
step("purity and speed");
const before = JSON.stringify(seed);
const t1 = Date.now();
let calls = 0;
for (let i = 0; i < 20; i++) {
  ["2026-11-02", "2026-11-06", "2026-11-11", "2026-11-18", "2026-11-26", "2026-12-09", "2026-12-24"].forEach(d => {
    ctx.activeIds.forEach(id => { R.eligibility(ctx, d, P, id); R.eligibility(ctx, d, B, id); calls += 2; });
  });
  R.weekendUnitPatterns(clean, "2026-11-13");
  R.weekendUnitPatterns(clean, "2026-12-11", "backup");
}
const elapsed = Date.now() - t1;
ok(elapsed < 1500, "hot loop took " + elapsed + " ms for " + calls + " eligibility calls plus 40 weekend enumerations");
eq(JSON.stringify(seed), before, "the seed object is never mutated by the engine");
const r1 = R.eligibility(ctx, "2026-11-04", P, KHAN), r2 = R.eligibility(ctx, "2026-11-04", P, KHAN);
eq(r1, r2, "deterministic");
r1.hard.push("mutated"); r1.soft.push({ reason: "mutated", weight: 1 });
eq(R.eligibility(ctx, "2026-11-04", P, KHAN), r2, "callers cannot corrupt the memo");

step("rules-1: Fierce manually locked PRIMARY on a derived-backup day frees that day's backup slot (generator review)");
const manPri = makeCtx({ schedule: { "2026-11-10": { primary: FIERCE, primaryLocked: true, backup: null } } });
const fp1110 = R.eligibility(manPri, "2026-11-10", P, FIERCE);
ok(fp1110.ok === true && fp1110.lockHolder === true, "manual primary lock: he is the holder, conflicts reported not blocking: " + JSON.stringify(fp1110));
lacks(R.eligibility(manPri, "2026-11-10", B, KHAN).hard, "derived-lock-held", "Khan may take backup: the derived backup lock is moot once Fierce is locked primary");
okElig(R.eligibility(manPri, "2026-11-10", B, KHAN), "Khan backup 11/10 (Tue; backup any day since 9/22)");
// Prompt 12 Y FLIP (9/22 evening): under T this read blocked whitelist-month (11/10 off his November backup list). His list is
// preferences now, a Tuesday BACKUP is allowed (X restricts primary) and the derived lock is moot, so the freed slot is open to him.
okElig(R.eligibility(manPri, "2026-11-10", B, ACTON), "Y: Acton may take the freed 11/10 backup (Tuesday backup allowed; no whitelist; derived lock moot)");
lacks(R.eligibility(manPri, "2026-11-10", B, ACTON).hard, "derived-lock-held", "Y: ...and the derived backup lock does not name him either");
lacks(R.eligibility(manPri, "2026-11-10", B, PHILIP).hard, "derived-lock-held", "Philip too (week of 11/9 is on his list)");
blocked(R.eligibility(manPri, "2026-11-10", B, FIERCE), "holds-other-role", "he cannot also be backup that day");
okElig(R.eligibility(manPri, "2026-11-11", B, FIERCE), "the other derived days stay his");
eq(R.eligibility(manPri, "2026-11-11", B, FIERCE).lockHolder, true, "still the derived lock holder on 11/11");
blocked(R.eligibility(manPri, "2026-11-11", B, PHILIP), "derived-lock-held:s5", "and still held against everyone else on 11/11 (Philip: week of 11/9 is on his list, so only the derived lock blocks him)");

/* ------------------------------------------------ Prompt 12 T (9/22): November governed for BOTH roles + the 9/22 locks */
step("Prompt 12 T: a plain 'YYYY-MM' entry governs PRIMARY only; an object entry governs exactly the roles it names");
// explicitListMonths -> role mask (1 = primary, 2 = backup). Burchett's and Acton's November entries are the explicit
// object form { month, roles: [primary, backup] } (the ER-panel author published their lists, so neither is placed on a November day
// he did not offer, in either role); their October entries stay the plain form = primary only (item I). 9/23: Burchett December -> object form too.
eq(Object.assign({}, ctx.per[BURCHETT].governedMonths), { "2026-10": 1, "2026-11": 3, "2026-12": 3 }, "T: Burchett governed months - Oct plain (primary only), Nov object (both roles) and, since 9/23, Dec object (both roles; was 1 = primary only)");
eq(Object.assign({}, ctx.per[ACTON].governedMonths), { "2026-10": 1 }, "T then Y FLIP: Acton governed months - Oct plain (primary only) ONLY; the November object entry left with Prompt 12 Y (9/22 evening: his list is preferences)");
eq(Object.assign({}, ctx.per[PHILIP].governedMonths), { "2026-10": 1 }, "T: Philip October object naming primary only");
blocked(R.eligibility(clean, "2026-11-10", B, BURCHETT), "whitelist-month", "T: Burchett backup 11/10 - not on his November backup list (before T: eligible, backup any day)");
blocked(R.eligibility(clean, "2026-11-17", B, BURCHETT), "whitelist-month", "T: Burchett backup 11/17 - not offered (a Tuesday outside the derived week)");
blocked(R.eligibility(clean, "2026-11-25", B, BURCHETT), "whitelist-month", "T: 11/25 is on his PRIMARY list only - backup blocked");
blocked(R.eligibility(clean, "2026-11-09", P, BURCHETT), "whitelist-month", "T: 11/9 is on his BACKUP list only - primary blocked");
blocked(R.eligibility(clean, "2026-11-13", P, BURCHETT), "whitelist-month", "T: Burchett primary 11/13 (Fri; not offered)");
okElig(R.eligibility(clean, "2026-11-04", B, BURCHETT), "T: Burchett backup 11/4 - on his backup list");
okElig(R.eligibility(clean, "2026-11-03", P, BURCHETT), "T: Burchett primary 11/3 - on his primary list");
// Prompt 12 Y FLIP (9/22 evening): under T these two read whitelist-month (Acton's November governed for both roles); his list is
// preferences now, so 11/11 backup is open again and 11/10 primary is blocked by his Tuesday rule (X) alone.
blocked(R.eligibility(clean, "2026-11-11", B, ACTON), "derived-lock-held:s5", "Y: Acton backup 11/11 - inside Fierce's derived week, so his derived lock (T read whitelist-month here)");
lacks(R.eligibility(clean, "2026-11-11", B, ACTON).hard, "whitelist-month", "Y: ...and no whitelist-month");
okElig(R.eligibility(clean, "2026-11-23", B, ACTON), "Y: Acton backup on his outreach Monday 11/23 (outside any derived week) - backup any day again (T: whitelist-month)");
blocked(R.eligibility(clean, "2026-11-10", P, ACTON), "hard-never-weekday:Tue", "Y: Acton primary 11/10 - his Tuesday rule (X), no whitelist-month any more (T had whitelist-month here)");
okElig(R.eligibility(clean, "2026-11-05", B, ACTON), "T: Acton backup 11/5 - backup any day (Y: no November list any more)");
okElig(R.eligibility(clean, "2026-11-16", P, ACTON), "T: Acton primary 11/16 - a 3rd Monday under his recurring rules (Y: no November list any more)");
blocked(R.eligibility(clean, "2026-12-08", B, BURCHETT), "whitelist-month", "T read December as the plain form (backup open on a non-list day); since 9/23 his December entry is the object form too, so backup on a non-list day is whitelist-month");
blocked(R.eligibility(clean, "2026-12-08", P, BURCHETT), "whitelist-month", "T: December primary governed as before");
okElig(R.eligibility(clean, "2026-10-13", B, BURCHETT), "T: October stays the plain form - Burchett backup any day (item I, unchanged)");
okElig(R.eligibility(clean, "2026-10-14", B, ACTON), "T: Acton October backup on a non-list day (item I, unchanged)");
const tgBur = R.eligibility(clean, "2026-11-27", B, BURCHETT);
blocked(tgBur, "whitelist-month", "T + small items: November governs both roles and an explicit list is not waived on a Thanksgiving-unit day (backup too)");
lacksSoft(tgBur, "holiday-waiver:whitelist-month", "no soft waiver");
blocked(R.eligibility(closed, "2026-11-10", B, BURCHETT), "whitelist-month", "T: the object entry governs backup under the closed policy too");
blocked(R.eligibility(closed, "2026-12-03", B, BURCHETT), "whitelist-month", "T: closed policy: a plain month governs both roles again (unchanged)");
step("Prompt 12 T: the 9/22 locks on the seed schedule");
eq(R.eligibility(ctx, "2026-11-16", B, FIERCE).lockHolder, true, "T: Fierce backup 11/16 is an import lock holder (the Monday after his derived week)");
eq(R.eligibility(ctx, "2026-11-16", B, FIERCE).conflicts, [], "T: ...with no conflicts (Monday backup is on his pattern)");
eq(R.eligibility(ctx, "2026-11-12", B, FIERCE).lockHolder, true, "T: 11/12 - derived AND import lock, one holder");
blocked(R.eligibility(ctx, "2026-11-12", B, BURCHETT), "slot-locked:s5", "T: everyone else sees the import lock on 11/12");
const k25 = R.eligibility(ctx, "2026-11-25", P, KHAN);
ok(k25.ok === true && k25.lockHolder === true, "T: Khan 11/25 primary is a lock holder (amendment A): " + JSON.stringify(k25));
eq(k25.conflicts, [], "T: 11/25 + the Thanksgiving unit = 2 commitments <= his max 3 - no max-consecutive conflict");
eq([ctx.schedule["2026-11-25"].backup, ctx.schedule["2026-11-25"].backupLocked], [null, false], "T: 11/25 backup is open");
okElig(R.eligibility(ctx, "2026-11-25", B, PHILIP), "T: Philip may take 11/25 backup (week of 11/23 is on his list; backup any day)");
blocked(R.eligibility(ctx, "2026-11-25", B, KHAN), "holds-other-role", "T: Khan holds the primary that day");
blocked(R.eligibility(ctx, "2026-11-25", P, BURCHETT), "slot-locked:s1", "T: the ER-panel author's Burchett 11/25 entry is superseded - the slot is Khan's");
okElig(R.eligibility(ctx, "2026-11-30", P, KHAN), "T: 11/25 + unit(1) + 11/30 = 3 = his max 3 (Monday auto-offer, East clear here)");
const a18 = R.eligibility(ctx, "2026-11-18", P, ACTON);
ok(a18.ok === true && a18.lockHolder === true, "T: Acton 11/18 primary is the ER-panel author's locked entry: " + JSON.stringify(a18));
has(a18.conflicts, "day-before-vacation", "T: ...kept as a fact, the day before his 11/19 vacation reported as a conflict");
// Prompt 12 Y FLIP (9/22 evening): under T this read [] ("11/5 primary has no eligible surgeon once Acton is its locked backup",
// section 8 item 13) and Acton's hard list carried whitelist-month. Faraz resolved item 13: 11/5 is Acton's locked primary.
eq([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].filter(id => R.eligibility(ctx, "2026-11-05", P, id).ok), [ACTON], "Y: 11/5 (Thu) primary - Acton, its lock holder, is the one eligible surgeon (T: nobody)");
eq(R.eligibility(ctx, "2026-11-05", P, ACTON).conflicts, [], "Y: ...and his lock carries no conflict (T: whitelist-month in hard)");

// ---- Prompt 12 U (9/22 evening) ----
// groupRules.holidays.mondayMinorAbsorbsWeekend is DATA the per-year unit builder
// (helpers.defaultHolidayUnits, Setup's Add year) reads; the engine reads only the
// stored unit days. The flag reaches ctx without a warning and changes nothing on a
// milestone day: unit membership and eligibility are identical with the flag removed.
step("U: mondayMinorAbsorbsWeekend reaches ctx.holidayFlags, warns nothing, leaves the milestone units and eligibility alone");
eq(seed.groupRules.holidays.mondayMinorAbsorbsWeekend, true, "seed: groupRules.holidays.mondayMinorAbsorbsWeekend");
eq(ctx.holidayFlags.mondayMinorAbsorbsWeekend, true, "buildContext keeps the flag in ctx.holidayFlags (data; no code branch in rules.js reads it)");
eq(ctx.warnings.filter(w => /mondayMinor/i.test(w)), [], "no buildContext warning about the key");
eq(R.isHolidayDay(ctx, "2026-11-27").days, ["2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"], "Khan's Thanksgiving Friday is still a day of the 4-day 2026 unit");
eq(R.isHolidayDay(ctx, "2026-12-25").days, ["2026-12-24", "2026-12-25"], "Christmas 2026 still Thu 12/24 + Fri 12/25");
eq(R.isHolidayDay(ctx, "2027-01-01").days, ["2026-12-31", "2027-01-01"], "New Year's still 12/31 + 1/1");
const noFlagSeed = clone(seed); delete noFlagSeed.groupRules.holidays.mondayMinorAbsorbsWeekend;
const noFlag = R.buildContext(SA.seedToContextInput(noFlagSeed, { eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }));
["2026-11-27", "2026-11-30", "2026-12-24", "2026-12-31", "2027-01-01"].forEach(d => ctx.activeIds.forEach(id => {
  eq(R.eligibility(ctx, d, P, id), R.eligibility(noFlag, d, P, id), "primary eligibility " + d + " " + id + " is independent of the flag");
  eq(R.eligibility(ctx, d, B, id), R.eligibility(noFlag, d, B, id), "backup eligibility " + d + " " + id + " is independent of the flag");
}));

// ---- Prompt 12 V (9/22 evening) ----
// surgeonRules.<id>.eastStanding [{ name, days: ["MM-DD"] }] - a standing East day is a
// published East busy day in EVERY year, independent of the feed and the forecast: the
// same hard "east-busy" for the roles East blocks (Khan: primary only), precedence over
// the forecast and over east-unknown, the same eastFeed gate as busy days. Khan:
// Christmas Eve + Day (Faraz 9/22 evening; the Davenport standing rule of 2026-08-06).
step("V: seed - surgeonRules.s1.eastStanding is Christmas 12-24 + 12-25");
eq(seed.surgeonRules[KHAN].eastStanding.map(e => ({ name: e.name, days: e.days })), [{ name: "Christmas", days: ["12-24", "12-25"] }], "seed: s1.eastStanding");
step("V: Khan PRIMARY on 12/24 and 12/25 is hard east-busy every year (no feed busy day, no forecast)");
// pin moved deliberately 9/30 (Prompt 25): V is the standing East rule, so its context is the seed rules WITHOUT the 9/30
// Christmas opt-out (s1.holidayRules.holidaysOff ['Christmas'], Faraz to confirm) - with it every Khan Christmas slot is refused
// by holiday-opt-out and the "backup stays open" / "fixture" pins below could no longer tell the two rules apart. The opt-out
// on the seed context is pinned right after.
const vClean = makeCtx({ schedule: {}, surgeonRules: srNoXmasOff });   // eastBusyDays {}, no forecast, coverage 2026-11-01..2027-01-31
eq(vClean.warnings.filter(w => /eastStanding/.test(w)), [], "a well-formed eastStanding list raises no warning");
["2026-12-24", "2027-12-25"].forEach(d => blocked(R.eligibility(makeCtx({ schedule: {} }), d, B, KHAN), "holiday-opt-out:Christmas", "9/30: on the seed's own rules Khan's Christmas BACKUP " + d + " is refused by the opt-out (not by East)"));
["2026-12-24", "2026-12-25", "2027-12-24", "2027-12-25", "2028-12-24", "2028-12-25"].forEach(d => {
  const r = R.eligibility(vClean, d, P, KHAN);
  blocked(r, "east-busy", "standing East day " + d);
  eq(r.eastStanding, "Christmas", d + ": the result names the standing entry for the day editor");
  lacks(r.hard, "east-forecast-busy", d + ": no forecast reason");
  lacksSoft(r, "east-unknown", d + ": a standing day is never East-unknown (" + d + " is " + (d < "2027-02-01" ? "inside" : "outside") + " the feed coverage)");
});
step("V: Khan BACKUP on 12/24 and 12/25 is not east-busy (eastBlocksBackup false)");
["2026-12-24", "2026-12-25", "2027-12-25"].forEach(d => { const r = R.eligibility(vClean, d, B, KHAN); lacks(r.hard, "east-busy", "backup " + d); eq(r.eastStanding, undefined, "no standing name on the backup result " + d); });
okElig(R.eligibility(vClean, "2026-12-24", B, KHAN), "Christmas Eve backup stays open to him");
step("V: the neighbouring days carry no east-busy from the standing rule");
["2026-12-23", "2026-12-26", "2027-12-23", "2027-12-26"].forEach(d => lacks(R.eligibility(vClean, d, P, KHAN).hard, "east-busy", "primary " + d + " (other rules may still apply)"));
step("V: standing beats the forecast and the coverage");
const vFc = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2026-12-24": 0.10, "2026-12-25": 0.70 } } });
const vFc24 = R.eligibility(vFc, "2026-12-24", P, KHAN);
blocked(vFc24, "east-busy", "forecast 0.10 on a standing day: still the hard east-busy");
lacksSoft(vFc24, "east-forecast", "...and NO east-forecast soft term");
const vFc25 = R.eligibility(vFc, "2026-12-25", P, KHAN);
blocked(vFc25, "east-busy", "forecast 0.70 on a standing day: east-busy, not east-forecast-busy");
lacks(vFc25.hard, "east-forecast-busy", "the forecast-busy code is not added on a standing day");
const vNoCov = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, eastDerived: DERIVED, eastBusyDays: {} }));   // no eastFeedCoverage at all
const vNoCov24 = R.eligibility(vNoCov, "2026-12-24", P, KHAN);
blocked(vNoCov24, "east-busy", "outside any feed coverage: still east-busy");
lacksSoft(vNoCov24, "east-unknown", "...and no east-unknown soft term");
hasSoft(R.eligibility(vNoCov, "2026-12-23", P, KHAN), "east-unknown", "fixture: without coverage the day before IS East-unknown (so the line above is a real check)");
step("V: a malformed entry warns and blocks nothing; a surgeon whose eastFeed is off warns and blocks nothing");
const srBad = clone(SA.seedToContextInput(seed).surgeonRules);
srBad[KHAN].eastStanding = [{ name: "Christmas", days: ["12/24", "12-25"] }, { name: "Bogus", days: ["13-01", "02-30"] }, { days: ["01-01"] }];
const vBad = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, surgeonRules: srBad, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }));
const wBad = vBad.warnings.filter(w => /eastStanding/.test(w));
ok(wBad.some(w => /surgeonRules\.s1\.eastStanding\[0\]/.test(w) && /"12\/24"/.test(w)), "warning names the surgeon, the entry and the bad day: " + JSON.stringify(wBad));
ok(wBad.some(w => /eastStanding\[1\]/.test(w) && /"13-01"/.test(w)) && wBad.some(w => /eastStanding\[1\]/.test(w) && /"02-30"/.test(w)), "13-01 and 02-30 are not real month/days: " + JSON.stringify(wBad));
ok(wBad.some(w => /eastStanding\[2\]/.test(w)), "an entry without a name is refused: " + JSON.stringify(wBad));
lacks(R.eligibility(vBad, "2026-12-24", P, KHAN).hard, "east-busy", "the malformed 12/24 day blocks nothing");
blocked(R.eligibility(vBad, "2026-12-25", P, KHAN), "east-busy", "the well-formed 12-25 day of the same entry still counts");
lacks(R.eligibility(vBad, "2027-01-01", P, KHAN).hard, "east-busy", "the nameless entry blocks nothing");
const srOff = clone(SA.seedToContextInput(seed).surgeonRules);
srOff[KHAN].eastFeed = Object.assign({}, srOff[KHAN].eastFeed, { enabled: false });
const vOff = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, surgeonRules: srOff, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }));
ok(vOff.warnings.some(w => /surgeonRules\.s1\.eastStanding ignored/.test(w) && /enable surgeonRules\.s1\.eastFeed/.test(w)), "eastFeed off: one warning that names the gate: " + JSON.stringify(vOff.warnings.filter(w => /eastStanding/.test(w))));
lacks(R.eligibility(vOff, "2026-12-24", P, KHAN).hard, "east-busy", "eastFeed off: the standing day blocks nothing (same gate as busy days)");
// (V review) eastFeed enabled but blocking neither role: the entries could never act, so they are
// ignored with the same warning (naming the roles) - never validated into the list, never a silent no-op.
const srNoRole = clone(SA.seedToContextInput(seed).surgeonRules);
srNoRole[KHAN].eastFeed = Object.assign({}, srNoRole[KHAN].eastFeed, { enabled: true, eastBlocksPrimary: false, eastBlocksBackup: false });
const vNoRole = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, surgeonRules: srNoRole, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }));
const wNoRole = vNoRole.warnings.filter(w => /eastStanding/.test(w));
ok(wNoRole.length === 1 && /surgeonRules\.s1\.eastStanding ignored/.test(wNoRole[0]) && /eastBlocksPrimary or eastBlocksBackup/.test(wNoRole[0]), "eastFeed on but no role blocked: one warning naming the roles: " + JSON.stringify(wNoRole));
eq(vNoRole.per[KHAN].eastStandingList, [], "eastFeed on but no role blocked: nothing reaches the display list");
eq(R.standingEastDays(vNoRole, KHAN, "2026-11-02", "2027-01-03"), [], "eastFeed on but no role blocked: standingEastDays lists nothing");
lacks(R.eligibility(vNoRole, "2026-12-24", P, KHAN).hard, "east-busy", "eastFeed on but no role blocked: primary not east-busy");
lacks(R.eligibility(vNoRole, "2026-12-24", B, KHAN).hard, "east-busy", "eastFeed on but no role blocked: backup not east-busy");
step("V: standingEastDays(ctx, id, from, to) lists the concrete days of every year in the range");
eq(R.standingEastDays(vClean, KHAN, "2026-11-02", "2027-01-03"), ["2026-12-24", "2026-12-25"], "milestone range");
eq(R.standingEastDays(vClean, KHAN, "2026-12-25", "2028-12-24"), ["2026-12-25", "2027-12-24", "2027-12-25", "2028-12-24"], "edges inclusive, every year in between");
eq(R.standingEastDays(vClean, KHAN, "2027-01-02", "2027-12-23"), [], "none in range");
eq(R.standingEastDays(vClean, BURCHETT, "2026-11-02", "2027-12-31"), [], "a surgeon without entries");
eq(R.standingEastDays(vClean, "nobody", "2026-11-02", "2027-12-31"), [], "unknown surgeon -> []");
step("V: holidayUnitCandidates - Christmas 2026: Khan is absent from primary and present for backup");
const vUnits = R.holidayUnits(vClean, "2026-12-01", "2026-12-31");
eq(vUnits.map(u => u.name), ["Christmas", "New Year's"]);
const vXmasP = R.holidayUnitCandidates(vClean, vUnits[0], P), vXmasB = R.holidayUnitCandidates(vClean, vUnits[0], B);
ok(vXmasP.indexOf(KHAN) < 0, "Khan is not a Christmas 2026 primary candidate: " + vXmasP);
ok(vXmasP.length >= 2, "others remain primary candidates: " + vXmasP);
ok(vXmasB.indexOf(KHAN) >= 0, "Khan IS a Christmas 2026 backup candidate: " + vXmasB);
// and without the standing entry he is a primary candidate again (the exclusion is this rule, nothing else)
const srNoSt = clone(srNoXmasOff); delete srNoSt[KHAN].eastStanding; // 9/30: from the no-opt-out rules, so the only difference is eastStanding
const vNoSt = R.buildContext(SA.seedToContextInput(seed, { schedule: {}, surgeonRules: srNoSt, eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {} }));
ok(R.holidayUnitCandidates(vNoSt, vUnits[0], P).indexOf(KHAN) >= 0, "fixture: without eastStanding he is a Christmas primary candidate (so the exclusion above is V's)");

/* ------------------------------------------------ Prompt 12 C: East precedence + conflict report */
// Published coverage > override > forecast (review item C, 9/22). EAST_COVER in these
// tests is 2026-11-01..2027-01-31; 2026-11-04 and 2027-02-03 are Wednesdays (Khan's
// auto-offered weekday), so nothing but East decides the primary answer.
step("C.1: a forecast is never consulted inside the published coverage");
const cStale = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2026-11-04": 0.9, "2026-11-11": 0.3 } } });
const cFree = R.eligibility(cStale, "2026-11-04", P, KHAN);
okElig(cFree, "C.1: published-free day inside coverage + stale forecast 0.9 -> eligible primary (published rows win)");
lacksSoft(cFree, "east-forecast", "C.1: no soft forecast term inside coverage either");
lacksSoft(cFree, "east-unknown", "C.1: a covered day is known-clear");
lacksSoft(R.eligibility(cStale, "2026-11-11", P, KHAN), "east-forecast", "C.1: a below-threshold forecast inside coverage adds no soft penalty");
lacks(R.eligibility(cStale, "2026-11-04", P, KHAN).hard, "east-forecast-busy", "C.1: no east-forecast-busy inside coverage");
step("C.1: outside coverage the forecast rule stands");
const cOut = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-03": 0.9, "2027-02-10": 0.2 } } });
blocked(R.eligibility(cOut, "2027-02-03", P, KHAN), "east-forecast-busy:0.90", "C.1: a forecast-busy day outside coverage still blocks primary");
const cOutLow = R.eligibility(cOut, "2027-02-10", P, KHAN);
okElig(cOutLow); hasSoft(cOutLow, "east-forecast:0.20"); lacksSoft(cOutLow, "east-unknown");
step("C.3: east_overrides as a first-class input (busy:false clears forecast AND busy; busy:true busies)");
const cOvF = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-03": 0.9 } }, eastOverrides: { [KHAN]: { "2027-02-03": false } } });
const cOvFr = R.eligibility(cOvF, "2027-02-03", P, KHAN);
okElig(cOvFr, "C.3: override busy:false clears a forecast-busy day (overrides apply AFTER the forecast)");
lacksSoft(cOvFr, "east-forecast", "C.3: ...and its soft term"); lacksSoft(cOvFr, "east-unknown", "C.3: an explicit override is a known answer, not 'unknown'");
const cOvB = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2026-11-02", "2026-11-04"] }, eastOverrides: { [KHAN]: { "2026-11-02": false } } });
okElig(R.eligibility(cOvB, "2026-11-02", P, KHAN), "C.3: override busy:false clears a published busy day");
blocked(R.eligibility(cOvB, "2026-11-04", P, KHAN), "east-busy", "C.3: the other busy day stays busy");
ok(!cOvB.per[KHAN].eastBusy.has("2026-11-02") && cOvB.per[KHAN].eastBusy.has("2026-11-04"), "C.3: P.eastBusy reflects the override (display + tallies)");
const cOvT = makeCtx({ schedule: {}, eastOverrides: { [KHAN]: { "2026-11-02": true } } });
blocked(R.eligibility(cOvT, "2026-11-02", P, KHAN), "east-busy", "C.3: override busy:true busies a free day for primary");
okElig(R.eligibility(cOvT, "2026-11-02", B, KHAN), "C.3: ...backup stays open on an East day");
ok(cOvT.per[KHAN].eastBusy.has("2026-11-02"), "C.3: an override true lands in P.eastBusy");
const cOvTF = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-10": 0.1 } }, eastOverrides: { [KHAN]: { "2027-02-10": true } } });
blocked(R.eligibility(cOvTF, "2027-02-10", P, KHAN), "east-busy", "C.3: override busy:true beats a low forecast");
const cOvBad = makeCtx({ schedule: {}, eastOverrides: { [KHAN]: { "2026-11-02": "yes", "nonsense": true } } });
ok(cOvBad.warnings.some(w => /eastOverrides\[s1\]/.test(w)), "C.3: a malformed override map warns instead of silently doing nothing: " + JSON.stringify(cOvBad.warnings));
okElig(R.eligibility(cOvBad, "2026-11-02", P, KHAN), "C.3: ...and a non-boolean value is ignored");
step("C.4: eastConflicts(ctx, days) - the conflict report over held slots");
ok(typeof R.eastConflicts === "function", "C.4: rules.eastConflicts is exported");
const cFx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "east-conflicts-2026-11.json"), "utf8"));
const cCtx = makeCtx({ schedule: clone(cFx.schedule), eastBusyDays: cFx.eastBusyDays, eastForecast: cFx.eastForecast });
const cRep = R.eastConflicts(cCtx, Object.keys(cFx.schedule).sort());
eq(cRep, cFx.expected, "C.4: the report lists exactly the fixture's conflicts (Khan primary on an East day, someone else in Fierce's derived slot, Fierce in the other role, a forecast-busy generated primary) and not Fierce holding his own derived role");
eq(R.eastConflicts(cCtx, ["2026-11-11", "2026-11-16"]), [], "C.4: the derived surgeon in the derived role and an open day report nothing");
eq(R.eastConflicts(cCtx, []), [], "C.4: no days, no report");
ok(cCtx.schedule["2026-11-06"].primary === KHAN && cCtx.schedule["2026-11-06"].primaryLocked === true, "C.4: the report never changes the schedule");
// Fix round (review 9/22, finding 9): "a Fierce derived week that no longer matches" -
// for a holder whose rules carry outsideDerivedWeeks the pattern reasons that fire only
// outside his derived weeks (weekday-pattern:, weekend-block-only) are East conflicts
// too; a full Fri+Sat+Sun primary block is evaluated as a block and is fine.
const cRepKeys = cRep.map(r => r.day + " " + r.role + " " + r.reasons.join(","));
has(cRepKeys, "2026-11-30 primary weekday-pattern:Mon", "C fix 9: Fierce primary on a Monday outside his derived weeks (a week that is no longer derived) is listed");
has(cRepKeys, "2026-12-04 primary weekend-block-only", "C fix 9: a standalone Friday primary outside his derived weeks is listed");
ok(!cRep.some(r => r.day >= "2026-11-20" && r.day <= "2026-11-22"), "C fix 9: his full Fri+Sat+Sun primary block 11/20-22 is NOT listed (evaluated as a block): " + JSON.stringify(cRep));
ok(!cRep.some(r => r.day === "2026-10-12"), "C fix 9: his locked Monday 10/12 primary lies BEFORE eastFeed.deriveFrom (October is not derived) - the pattern reasons do not count there: " + JSON.stringify(cRep.filter(r => r.day === "2026-10-12")));
// Fix round (finding 3/8): with no published coverage at all (the app passes null while an
// East id is unresolved) the forecast is still consulted - never a soft 'east-unknown'.
step("C fix: no published coverage -> the forecast still applies");
const cNoCov = makeCtx({ schedule: {}, eastFeedCoverage: null, eastForecast: { [KHAN]: { "2026-11-04": 0.9 } } });
blocked(R.eligibility(cNoCov, "2026-11-04", P, KHAN), "east-forecast-busy:0.90", "C fix: coverage null + forecast 0.9 -> hard block (the app must prune with the coverage it passes, not a wider one)");
// ---- A9 (Astra's 12/15 review; Faraz's go 12/16): a week Davenport skipped between two published ones is NOT published ----
// The app passes east-feed.js coverageOf - the bounds and the published Mondays. Before A9 the bounds alone decided, so the
// skipped week read as published: Khan "known clear", the forecast ignored. Now only a published week's days are covered.
step("A9: a week skipped between two published ones reads as unpublished - the forecast applies, unknown without it");
const A9_COVER = { from: "2026-11-02", to: "2026-11-22", mondays: ["2026-11-02", "2026-11-16"] }; // 11/09 skipped
const a9 = makeCtx({ schedule: {}, eastFeedCoverage: A9_COVER, eastForecast: { [KHAN]: { "2026-11-04": 0.9, "2026-11-11": 0.9, "2026-11-18": 0.9 } } });
ok(a9.eastCoverage.mondays instanceof Set && a9.eastCoverage.mondays.has("2026-11-16") && !a9.eastCoverage.mondays.has("2026-11-09") && a9.eastCoverage.from === "2026-11-02", "A9: buildContext keeps the bounds and the published Mondays");
blocked(R.eligibility(a9, "2026-11-11", P, KHAN), "east-forecast-busy:0.90", "A9: Wed 11/11 in the skipped week - the 0.90 forecast blocks, as in any unpublished week");
lacks(R.eligibility(a9, "2026-11-04", P, KHAN).hard, "east-forecast-busy", "A9: Wed 11/04 in a published week - published wins, the forecast is not consulted");
lacks(R.eligibility(a9, "2026-11-18", P, KHAN).hard, "east-forecast-busy", "A9: Wed 11/18 in the other published week - the same");
const a9NoFc = makeCtx({ schedule: {}, eastFeedCoverage: A9_COVER, eastBusyDays: {} });
hasSoft(R.eligibility(a9NoFc, "2026-11-12", P, KHAN), "east-unknown", "A9: Thu 11/12 in the skipped week with no forecast - 'east-unknown', not known clear");
lacksSoft(R.eligibility(a9NoFc, "2026-11-05", B, KHAN), "east-unknown", "A9: a published week's day is known (backup: East blocks no backup for him anyway)");
lacksSoft(R.eligibility(a9NoFc, "2026-11-17", P, KHAN), "east-unknown", "A9: Tue 11/17 in a published week is known");
const a9Range = makeCtx({ schedule: {}, eastFeedCoverage: { from: A9_COVER.from, to: A9_COVER.to }, eastForecast: { [KHAN]: { "2026-11-11": 0.9 } } });
lacks(R.eligibility(a9Range, "2026-11-11", P, KHAN).hard, "east-forecast-busy", "A9: an older caller's bounds without the set keep the old reading (the skipped week covered)");
ok(a9Range.eastCoverage.mondays === null, "A9: ...and buildContext says so (no set)");
const a9Bad = makeCtx({ schedule: {}, eastFeedCoverage: { from: "2026-11-02", to: "2026-11-22", mondays: ["2026-11-03", "junk", 7, "2026-11-16"] } });
ok(a9Bad.eastCoverage.mondays.size === 1 && a9Bad.eastCoverage.mondays.has("2026-11-16"), "A9: a set entry that is not a Monday date never matches a day");
// eastPublishedOn: the public reading the generator's snapshot and the page's day summary share with eligibility
ok(R.eastPublishedOn(a9, "2026-11-04") && R.eastPublishedOn(a9, "2026-11-22") && !R.eastPublishedOn(a9, "2026-11-11") && !R.eastPublishedOn(a9, "2026-11-01") && !R.eastPublishedOn(a9, "2026-11-23"), "A9: eastPublishedOn - a published week's days (Monday to Sunday) only");
ok(R.eastPublishedOn(a9Range, "2026-11-11") && !R.eastPublishedOn(makeCtx({ schedule: {}, eastFeedCoverage: null }), "2026-11-04") && !R.eastPublishedOn(null, "2026-11-04") && !R.eastPublishedOn(a9, "junk") && !R.eastPublishedOn(a9, undefined), "A9: eastPublishedOn - the bounds for an older caller; false without a context, a coverage or a well-formed day (never a throw)");
// Fix round (finding 7): an east_overrides map for a surgeon whose East feature blocks no
// role can never change an answer - it warns and is ignored, never silently inert.
step("C fix: an override for a surgeon whose East feature blocks no role warns and is ignored");
const cOvInert = makeCtx({ schedule: {}, eastOverrides: { [FIERCE]: { "2026-11-04": true, "2026-11-18": false } } });
ok(cOvInert.warnings.some(w => /eastOverrides\[s5\]: 2 entries ignored - this surgeon's East feature blocks no role/.test(w)), "C fix 7: inert override map warns: " + JSON.stringify(cOvInert.warnings));
ok(!cOvInert.per[FIERCE].eastBusy.has("2026-11-04") && !cOvInert.per[FIERCE].eastDays.has("2026-11-04") && cOvInert.per[FIERCE].eastOverrides["2026-11-04"] === undefined, "C fix 7: ...and the entries never land in his override / busy / East-day sets");
okElig(R.eligibility(cOvInert, "2026-11-04", P, FIERCE), "C fix 7: ...eligibility unchanged (a Wednesday primary is open to Fierce)");
ok(!makeCtx({ schedule: {}, eastOverrides: { [KHAN]: { "2026-11-04": true } } }).warnings.some(w => /blocks no role/.test(w)), "C fix 7: Khan's East feature blocks primary - no such warning for him");
// ---- Prompt 12 W (9/22 evening) ----
// Faraz: "Own dates beat own patterns (his East OR days are not every Tue/Thu): a surgeon's explicit dated
// availability, entered by them or by the scheduler for them, lifts that surgeon's WEEKDAY-PATTERN rules for that
// date and role, including hard ones (Khan's Tue/Thu primary, Fierce's Clinton days, Burchett's outreach days,
// Acton's Tuesdays). It never lifts obligations: vacations, East feed busy days, derived-week locks, Sarkar's windows."
// Engine: rdStatic applies hard-never-weekday:<wd> only when no dated available/backup_only row covers the role that
// day (the same rowAvail flag the rest of the family reads); outside-window no longer reads rowAvail at all.
step("Prompt 12 W: Khan on an ordinary Tuesday - a dated primary row lifts hard-never-weekday, nothing else does");
const W_TUE = "2026-12-01"; // an ordinary Tuesday: no lock, no holiday, no East busy day in these contexts
const wRow = withRows([row(KHAN, "available", W_TUE, "primary")]);
okElig(R.eligibility(wRow, W_TUE, P, KHAN), "W: Khan PRIMARY on Tue 12/1 with a dated available/primary row");
lacks(R.eligibility(wRow, W_TUE, P, KHAN).hard, "hard-never-weekday", "W: the OR-day reason is gone for that date");
blocked(R.eligibility(clean, W_TUE, P, KHAN), "hard-never-weekday:Tue", "W: the same Tuesday without a row stays his OR day");
eq(R.eligibility(clean, W_TUE, P, KHAN).hard, ["hard-never-weekday:Tue"], "W: ...and that is the only hard reason (reason code unchanged)");
blocked(R.eligibility(clean, "2026-12-08", P, KHAN), "hard-never-weekday:Tue", "W: the row is date-scoped - the next Tuesday is still blocked in the row context too");
blocked(R.eligibility(wRow, "2026-12-08", P, KHAN), "hard-never-weekday:Tue", "W: (row context) 12/8 has no row");
// role scope: an available/backup row on a Tuesday lifts nothing for primary (his backup was open anyway)
const wRowB = withRows([row(KHAN, "available", W_TUE, "backup")]);
blocked(R.eligibility(wRowB, W_TUE, P, KHAN), "hard-never-weekday:Tue", "W: a backup-role row does not lift his PRIMARY block (role-scoped)");
okElig(R.eligibility(wRowB, W_TUE, B, KHAN), "W: backup on a Tuesday needs no row (9/22) - the row changes nothing there");
okElig(R.eligibility(clean, W_TUE, B, KHAN), "W: ...and without the row too");
// an any-role row lifts primary (mask 3 covers both roles)
okElig(R.eligibility(withRows([row(KHAN, "available", W_TUE)]), W_TUE, P, KHAN), "W: an any-role row lifts the primary block as well");
step("Prompt 12 W: obligations never lift - East busy, vacation, trailing edge, derived locks, other role, consecutive, opt-out");
const wEast = withRows([row(KHAN, "available", W_TUE, "primary")], { eastBusyDays: { [KHAN]: [W_TUE] } });
blocked(R.eligibility(wEast, W_TUE, P, KHAN), "east-busy", "W: a dated row on an East busy day - east-busy still hard");
lacks(R.eligibility(wEast, W_TUE, P, KHAN).hard, "hard-never-weekday", "W: (the row did lift the OR-day rule; East is the block)");
okElig(R.eligibility(wEast, W_TUE, B, KHAN), "W: backup on his East day stays allowed (eastBlocksBackup false)");
// (merge with Prompt 12 C: the forecast is consulted only OUTSIDE the published coverage - EAST_COVER ends 2027-01-31 -
// so the forecast-obligation case uses Tue 2027-02-02; inside coverage the published rows decide, see the C.1 tests)
const W_TUE_OUT = "2027-02-02"; // a Tuesday outside EAST_COVER
const wFc = withRows([row(KHAN, "available", W_TUE_OUT, "primary")], { eastForecast: { [KHAN]: { [W_TUE_OUT]: 0.9 } } });
blocked(R.eligibility(wFc, W_TUE_OUT, P, KHAN), "east-forecast-busy:0.90", "W: a forecast-busy day (outside published coverage) is an obligation too");
lacks(R.eligibility(wFc, W_TUE_OUT, P, KHAN).hard, "hard-never-weekday", "W: (the row lifted the OR-day rule there as well; the forecast is the block)");
const W_THU = "2026-12-03"; // Thursday inside a synthetic vacation 12/3-12/4
const wVac = withRows([row(KHAN, "available", W_THU, "primary"), row(KHAN, "available", "2026-12-02", "primary")], { timeOffRows: SA.seedToTimeOffRows(seed).concat([{ person_id: KHAN, start_date: W_THU, end_date: "2026-12-04" }]) });
blocked(R.eligibility(wVac, W_THU, P, KHAN), "time-off:" + W_THU, "W: a dated row on a Thursday inside his vacation - time-off still hard");
lacks(R.eligibility(wVac, W_THU, P, KHAN).hard, "hard-never-weekday", "W: (the OR-day rule was lifted; the vacation is the block)");
blocked(R.eligibility(wVac, W_THU, B, KHAN), "time-off:" + W_THU, "W: vacation blocks backup too, row or no row");
blocked(R.eligibility(wVac, "2026-12-02", P, KHAN), "day-before-vacation", "W: a row on the trailing-edge day does not lift day-before-vacation (Wed 12/2 is an allowed weekday otherwise)");
// derived-week locks: Fierce with a dated row inside his derived weeks
const wDer = withRows([row(FIERCE, "available", "2026-11-10", "primary"), row(FIERCE, "available", "2026-12-08", "backup")]);
blocked(R.eligibility(wDer, "2026-11-10", P, FIERCE), "derived-lock:backup", "W: a primary row inside his East-primary (Silvis backup) week - the derived lock still governs");
blocked(R.eligibility(wDer, "2026-12-08", B, FIERCE), "derived-lock:primary", "W: a backup row inside his East-backup (Silvis primary) week - the derived lock still governs");
eq(R.eligibility(wDer, "2026-11-10", B, FIERCE).lockHolder, true, "W: he is still the derived backup holder that day");
// same-day other role
const wOther = withRows([row(KHAN, "available", W_TUE, "primary")], { schedule: { [W_TUE]: { primary: null, backup: KHAN } } });
blocked(R.eligibility(wOther, W_TUE, P, KHAN), "holds-other-role", "W: a row does not lift holds-other-role");
// max consecutive (Khan 3 on real primary days): Wed 12/2 - Fri 12/4 held, the lifted Tuesday would make 4
const wRun = withRows([row(KHAN, "available", W_TUE, "primary")], { schedule: { "2026-12-02": { primary: KHAN }, "2026-12-03": { primary: KHAN }, "2026-12-04": { primary: KHAN } } });
blocked(R.eligibility(wRun, W_TUE, P, KHAN), "max-consecutive:3", "W: a row does not lift max-consecutive (Tue + Wed-Fri = 4 > 3)");
// backup opt-out: a backup row never lifts it
const srWOpt = clone(SA.seedToSurgeonRules(seed)); srWOpt[KHAN].backupOptOut = true;
blocked(R.eligibility(withRows([row(KHAN, "available", W_TUE, "backup")], { surgeonRules: srWOpt }), W_TUE, B, KHAN), "backup-opt-out", "W: a backup row does not lift backup-opt-out");
step("Prompt 12 W: the rest of the pattern family keeps lifting (regression) - Fierce Clinton, Burchett outreach, Acton 2nd Monday");
const wFam = withRows([row(FIERCE, "available", "2026-12-01", "primary"), row(BURCHETT, "available", "2027-01-07", "primary"), row(ACTON, "available", "2026-12-14", "primary")]);
okElig(R.eligibility(wFam, "2026-12-01", P, FIERCE), "W: Fierce Clinton Tuesday primary with a dated row (weekday-pattern:Tue lifted; outside any derived week)");
blocked(R.eligibility(clean, "2026-12-01", P, FIERCE), "weekday-pattern:Tue", "W: ...and blocked without it");
okElig(R.eligibility(wFam, "2027-01-07", P, BURCHETT), "W: Burchett off-list Thursday primary with a dated row (not-recurring-available lifted; January ungoverned)");
blocked(R.eligibility(clean, "2027-01-07", P, BURCHETT), "not-recurring-available", "W: ...and blocked without it");
okElig(R.eligibility(wFam, "2026-12-14", P, ACTON), "W: Acton 2nd-Monday primary with a dated row (recurring-unavailable:Mon lifted; December ungoverned)");
blocked(R.eligibility(clean, "2026-12-14", P, ACTON), "recurring-unavailable:Mon", "W: ...and blocked without it");
// generic, data-driven: a synthetic hardNeverWeekdays ["Tue"] primary rule on Acton (item X's shape) lifts the same way
const srWAct = clone(SA.seedToSurgeonRules(seed)); srWAct[ACTON].hardNeverWeekdays = ["Tue"]; srWAct[ACTON].hardNeverWeekdaysRoles = ["primary"];
blocked(R.eligibility(withRows([], { surgeonRules: srWAct }), "2027-01-12", P, ACTON), "hard-never-weekday:Tue", "W: a hard Tuesday rule on Acton blocks an ungoverned January Tuesday primary");
okElig(R.eligibility(withRows([row(ACTON, "available", "2027-01-12", "primary")], { surgeonRules: srWAct }), "2027-01-12", P, ACTON), "W: ...and his own dated row lifts it (no surgeon-specific code: the rule is data)");
okElig(R.eligibility(withRows([], { surgeonRules: srWAct }), "2027-01-12", B, ACTON), "W: his Tuesday backup stays open (roles [primary])");
step("Prompt 12 W: Sarkar's windows are an obligation - a row inside a window changes nothing, a manual lock is not a row");
okElig(R.eligibility(withRows([row(SARKAR, "available", "2026-11-17", "primary")]), "2026-11-17", P, SARKAR), "W: a dated row on a window day - eligible as before");
blocked(R.eligibility(withRows([row(SARKAR, "available", "2026-11-23")]), "2026-11-23", P, SARKAR), "outside-window", "W: an any-role row on the Monday after her November window does not open it");
blocked(R.eligibility(withRows([row(SARKAR, "available", "2026-11-23")]), "2026-11-23", B, SARKAR), "outside-window", "W: ...for backup either");
blocked(R.eligibility(withRows([row(SARKAR, "available", "2026-11-26", "backup")]), "2026-11-26", B, SARKAR), "outside-window", "W: a row on a holiday-unit day outside a window - still enforced on holidays");
// a manual lock is not a dated availability row: the holder keeps the lock and the OR-day rule is reported as a conflict
// (Prompt 23 review 10/1: on Khan's pre-9/30 rules - no notice key - so the OR-day rule is hard on every date; with his
// notice a held slot reads the soft term, pinned in the Prompt 23 B4 block)
const wLock = R.eligibility(makeCtx({ schedule: { [W_TUE]: { primary: KHAN, primaryLocked: true } }, surgeonRules: srPre23 }), W_TUE, P, KHAN);
ok(wLock.ok === true && wLock.lockHolder === true, "W: a manual lock on an OR day keeps the holder");
eq(wLock.conflicts, ["hard-never-weekday:Tue"], "W: ...with hard-never-weekday:Tue reported in conflicts (a lock lifts nothing)");
// holiday-unit days: the family is waived there anyway (unchanged) - the row adds nothing and the East rule still holds
blocked(R.eligibility(withRows([row(KHAN, "available", "2026-12-24", "primary")], { eastBusyDays: { [KHAN]: ["2026-12-24"] } }), "2026-12-24", P, KHAN), "east-busy", "W: Christmas Eve (Thu) with a row - hard-never is waived on the unit day anyway, the East day still blocks primary");
// review fix (Prompt 12 W): the BACKUP branch of the rowAvail read - a both-roles hardNeverWeekdays rule
// (hardNeverWeekdaysRoles ["primary","backup"], the openToEveryone=false shape) blocks backup without a row and is
// lifted for backup by a backup_only row or an available/backup row (rdStatic sets RD_MASK.backup for both).
step("Prompt 12 W: a backup_only / available-backup row lifts a both-roles hardNeverWeekdays rule for BACKUP");
const srWBoth = clone(SA.seedToSurgeonRules(seed)); srWBoth[KHAN].hardNeverWeekdaysRoles = ["primary", "backup"];
blocked(R.eligibility(withRows([], { surgeonRules: srWBoth }), W_TUE, B, KHAN), "hard-never-weekday:Tue", "W: roles [primary,backup] - Tuesday backup blocked without a row");
okElig(R.eligibility(withRows([row(KHAN, "backup_only", W_TUE)], { surgeonRules: srWBoth }), W_TUE, B, KHAN), "W: ...a backup_only row lifts it for backup");
okElig(R.eligibility(withRows([row(KHAN, "available", W_TUE, "backup")], { surgeonRules: srWBoth }), W_TUE, B, KHAN), "W: ...an available/backup row lifts it for backup too");
blocked(R.eligibility(withRows([row(KHAN, "backup_only", W_TUE)], { surgeonRules: srWBoth }), W_TUE, P, KHAN), "hard-never-weekday:Tue", "W: ...and a backup_only row lifts nothing for PRIMARY (role-scoped; backup-only-row blocks it as well)");

// ---- Prompt 12 X (9/22 evening) ----
// Faraz: "Acton (s3): never PRIMARY on a Tuesday - promote his Tuesday soft-avoid to a hard primary rule
// (hardNeverWeekdaysRoles primary: ["Tue"]); backup on Tuesdays stays allowed. Any note in an anon-readable table says
// only 'not Tuesdays' - no reason." Data only: surgeonRules.s3.hardNeverWeekdays ["Tue"] + hardNeverWeekdaysRoles
// ["primary"]; the recurringAvoid Tuesday entry left the seed with its note; no *Reason key (a *Reason key becomes a
// category token in the blob). The engine is item W's: the same generic hardNeverWeekdays read, lifted only by his own
// dated available/primary row for that date; a manual/import lock is not a row.
step("Prompt 12 X seed: Acton's Tuesday is a hard PRIMARY rule - no reason key, no soft Tuesday avoid left");
eq(seed.surgeonRules[ACTON].hardNeverWeekdays, ["Tue"], "X seed: s3.hardNeverWeekdays = [Tue]");
eq(seed.surgeonRules[ACTON].hardNeverWeekdaysRoles, ["primary"], "X seed: s3.hardNeverWeekdaysRoles = [primary] (backup on Tuesdays stays allowed)");
ok(!("hardNeverWeekdaysReason" in seed.surgeonRules[ACTON]), "X seed: no hardNeverWeekdaysReason key (no reason may reach the anon-readable blob)");
// Prompt 23 A (9/30): the Sunday avoid is two dated entries now (before the 2nd/4th Monday to 12/31/2026, before the 2nd Monday
// from 1/1/2027) - pin moved deliberately from ["Sun"]; still no Tuesday entry.
eq((seed.surgeonRules[ACTON].recurringAvoid || []).map(r => r.weekday), ["Sun", "Sun"], "X seed: the Tuesday soft avoid (and its note) left; the Sunday avoid stays (two dated entries since Prompt 23 A)");
ok(!/\bfamily\b/i.test(JSON.stringify([seed.surgeonRules[ACTON].hardNeverWeekdaysNote, seed.surgeonRules[ACTON].recurringAvoid, seed.surgeonRules[ACTON].notes.filter(n => /Tuesday/i.test(n))])), "X seed: the Tuesday rule carries no reason wording anywhere in s3 (the rules doc is the only place)");
step("Prompt 12 X: Acton PRIMARY on an ordinary Tuesday is hard; BACKUP stays open; his own dated row lifts it (W); the Sunday avoid stays soft");
const X_TUE = "2026-12-01"; // an ordinary Tuesday (December is ungoverned for him; no lock, no holiday)
const xP = R.eligibility(clean, X_TUE, P, ACTON);
blocked(xP, "hard-never-weekday:Tue", "X: Acton PRIMARY on Tue 12/1 is hard");
eq(xP.hard, ["hard-never-weekday:Tue"], "X: ...and that is his only hard reason");
lacksSoft(xP, "recurring-avoid:Tue", "X: no soft Tuesday term for primary either");
const xB = R.eligibility(clean, X_TUE, B, ACTON);
okElig(xB, "X: Acton BACKUP on the same Tuesday needs no row");
lacks(xB.hard, "hard-never-weekday", "X: no hard-never term on his Tuesday backup");
lacksSoft(xB, "recurring-avoid:Tue", "X: no recurring-avoid:Tue soft term remains anywhere for him (checked on a Tuesday backup)");
okElig(R.eligibility(withRows([row(ACTON, "available", X_TUE, "primary")]), X_TUE, P, ACTON), "X/W: a dated available/primary row of his on that Tuesday lifts the block");
blocked(R.eligibility(withRows([row(ACTON, "available", X_TUE, "backup")]), X_TUE, P, ACTON), "hard-never-weekday:Tue", "X/W: a backup-role row lifts nothing for PRIMARY");
blocked(R.eligibility(withRows([row(ACTON, "available", X_TUE, "primary")]), "2026-12-08", P, ACTON), "hard-never-weekday:Tue", "X/W: the row is date-scoped - the next Tuesday stays blocked");
const xSun = R.eligibility(clean, "2027-01-10", P, ACTON);
okElig(xSun, "X: the Sunday before a 2nd Monday is still only avoided"); hasSoft(xSun, "recurring-avoid:Sun", "X: his Sunday avoid still applies (soft)");
eq(xSun.soft.find(s => s.reason === "recurring-avoid:Sun").weight, 3, "X: ...medium (3) for primary as before");
// November (the ER-panel author's locks; not a governed month since Y): his Tuesday entries there are BACKUPS (11/3, 11/17) - locks he holds, untouched by X
["2026-11-03", "2026-11-17"].forEach(d => { const r = R.eligibility(ctx, d, B, ACTON); ok(r.ok === true && r.lockHolder === true && r.conflicts.length === 0, "X: his locked November Tuesday backup " + d + " is unaffected: " + JSON.stringify(r)); });
has(R.eligibility(clean, "2026-11-03", P, ACTON).hard, "hard-never-weekday:Tue", "X: a November Tuesday primary carries the hard-never reason (Y: no whitelist-month beside it any more)");
// a lock is not a row (W): the ER-panel author's published Tue 9/22 primary (the past) keeps its holder, the rule is reported as a conflict
const xLock = R.eligibility(ctx, "2026-09-22", P, ACTON);
ok(xLock.ok === true && xLock.lockHolder === true, "X/W: the published Tue 9/22 primary lock keeps its holder");
has(xLock.conflicts, "hard-never-weekday:Tue", "X/W: ...with hard-never-weekday:Tue in conflicts (a lock lifts nothing)");

// ---- Prompt 12 Y (9/22 evening) ----
// Faraz: "Acton's November list is preferences, not a limit (his 9/17 message gave rules, never dates; the dates came via
// Burchett's relay): remove the November governed-month whitelist for s3. His listed days stay locked; his recurring rules
// govern the rest of November - which makes Thu 11/5 his (primary 11/4-11/6, within his max of 3) with backup from anyone
// eligible. Burchett's November whitelist stays." Data only (seed): s3.explicitListMonths = ["2026-10"], no
// s3.explicitAvailable["2026-11"] block (the importer completes a governed month from the KEY alone), 2026-11-05 = Acton
// primary locked / backup open. The engine is unchanged: rdGovernedMonths + the recurring rules do the rest.
step("Prompt 12 Y seed: Acton's governed months = October (primary) only; Burchett's November object entry stays");
eq(Object.assign({}, ctx.per[ACTON].governedMonths), { "2026-10": 1 }, "Y: Acton governed months - October plain (primary only); November is no longer governed (before Y: '2026-11': 3)");
eq(Object.assign({}, ctx.per[BURCHETT].governedMonths), { "2026-10": 1, "2026-11": 3, "2026-12": 3 }, "Y: Burchett unchanged by Y - his November whitelist stays for both roles (December both roles since 9/23)");
step("Prompt 12 Y: 11/5 is Acton's locked primary with no conflict - 11/4-11/6 is a run of 3 within his max 3; the backup is open to anyone eligible");
const y5 = R.eligibility(ctx, "2026-11-05", P, ACTON);
ok(y5.ok === true && y5.lockHolder === true, "Y: Acton 11/5 primary is the lock holder (before Y: blocked whitelist-month, and he held the backup): " + JSON.stringify(y5));
eq(y5.conflicts, [], "Y: ...with no conflict - no whitelist-month, no max-consecutive (11/4, 11/5, 11/6 = 3 = his max), no other role");
eq([ctx.schedule["2026-11-05"].primary, ctx.schedule["2026-11-05"].primaryLocked, ctx.schedule["2026-11-05"].backup, ctx.schedule["2026-11-05"].backupLocked], [ACTON, true, null, false], "Y: the seed schedule reads 11/5 = Acton P locked, backup open");
["2026-11-04", "2026-11-06"].forEach(d => { const r = R.eligibility(ctx, d, P, ACTON); ok(r.ok === true && r.lockHolder === true && r.conflicts.length === 0, "Y: his locked " + d + " primary keeps its holder with no max-consecutive conflict (the run is exactly 3): " + JSON.stringify(r)); });
// the run counter is real: a 4th day in a row would be too many (11/7 opened up for the probe; it is Burchett's lock on the seed)
{
  const sched7 = clone(ctx.schedule); sched7["2026-11-07"] = { primary: null, backup: null, primaryLocked: false, backupLocked: false };
  const ctx7 = makeCtx({ schedule: sched7 });
  blocked(R.eligibility(ctx7, "2026-11-07", P, ACTON), "max-consecutive:3", "Y: 11/4-11/6 + 11/7 would be four primaries in a row - blocked by his max 3 (so the run of 3 above is counted, not ignored)");
}
blocked(R.eligibility(ctx, "2026-11-05", B, ACTON), "holds-other-role", "Y: Acton cannot also be 11/5 backup");
okElig(R.eligibility(ctx, "2026-11-05", B, PHILIP), "Y: Philip may take 11/5 backup (backup any day; Aledo restricts primary only)");
okElig(R.eligibility(ctx, "2026-11-05", B, KHAN), "Y: Khan may take 11/5 backup (a Thursday backup is fine since 9/22; East clear in this ctx)");
okElig(R.eligibility(ctx, "2026-11-05", B, FIERCE), "Y: Fierce may take 11/5 backup (Clinton restricts primary only)");
blocked(R.eligibility(ctx, "2026-11-05", B, BURCHETT), "whitelist-month", "Y: Burchett is still whitelist-month blocked - 11/5 is not on his November backup list (his whitelist stays)");
blocked(R.eligibility(ctx, "2026-11-05", B, SARKAR), "outside-window", "Y: Sarkar is outside her window");
ok([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].filter(id => R.eligibility(ctx, "2026-11-05", B, id).ok).length >= 3, "Y: 11/5 backup has eligible surgeons (before Y the day's open slot was the primary, open for nobody)");
step("Prompt 12 Y: the rest of November is Acton's recurring rules again (primary) - restated independently and compared day by day");
{
  // his rules, restated: never Tuesday (X), not the 2nd/4th Monday or Wednesday (outreach), not a vacation day (11/19-22,
  // 11/25-29) nor the day before one (11/18, 11/24), not Thanksgiving (opted out; inside the vacation anyway).
  const nthOf = (d) => Math.floor((+d.slice(8, 10) - 1) / 7) + 1;
  const vac = new Set(["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
  const dayBefore = new Set(["2026-11-18", "2026-11-24"]);
  const expected = [], got = [];
  for (let i = 1; i <= 30; i++) {
    const d = "2026-11-" + (i < 10 ? "0" + i : i), wd = R.rdWeekday(d);
    const allowed = wd !== "Tue" && !((wd === "Mon" || wd === "Wed") && [2, 4].includes(nthOf(d))) && !vac.has(d) && !dayBefore.has(d);
    if (allowed) expected.push(d);
    if (R.eligibility(clean, d, P, ACTON).ok) got.push(d);
  }
  eq(got, expected, "Y: Acton's primary-eligible November days on an empty schedule = exactly his recurring rules (before Y: only the 7 listed dates)");
  eq(expected, ["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-30"], "Y: ...and that set, spelled out (11/5 and 11/12 are the Thursdays; 11/13 the Friday; 11/30 the 5th Monday)");
}
okElig(R.eligibility(ctx, "2026-11-12", P, ACTON), "Y: Thu 11/12 primary is open to Acton on the seed schedule (its backup is Fierce's locked derived week - the other role)");
// Fri 11/13 is open to his RULES (the clean-schedule list above) but not on the seed schedule: his locked 11/14-11/16 run
// would make it a fourth consecutive primary - the same counter that lets 11/4-11/6 stand at exactly 3.
blocked(R.eligibility(ctx, "2026-11-13", P, ACTON), "max-consecutive:3", "Y: Fri 11/13 primary on the seed schedule - blocked only by his max 3 (11/13 + locked 11/14-16 = 4), not by any whitelist");
lacks(R.eligibility(ctx, "2026-11-13", P, ACTON).hard, "whitelist-month", "Y: ...no whitelist-month on 11/13");
blocked(R.eligibility(ctx, "2026-11-10", P, ACTON), "hard-never-weekday:Tue", "Y: Tue 11/10 stays hard (item X), no longer whitelist-month");
lacks(R.eligibility(ctx, "2026-11-10", P, ACTON).hard, "whitelist-month", "Y: ...and whitelist-month is gone from his November reasons");
const y24 = R.eligibility(ctx, "2026-11-24", P, ACTON);
blocked(y24, "hard-never-weekday:Tue", "Y: Tue 11/24 hard (X)"); has(y24.hard, "day-before-vacation", "Y: ...and the day before his 11/25 vacation");
["2026-11-21", "2026-11-22"].forEach(d => blocked(R.eligibility(ctx, d, P, ACTON), "time-off:" + d, "Y: " + d + " is inside his 11/19-22 vacation - his weekend rules do not reach it"));
blocked(R.eligibility(ctx, "2026-11-09", P, ACTON), "recurring-unavailable:Mon", "Y: 2nd Monday 11/9 stays his outreach day (primary)");
okElig(R.eligibility(clean, "2026-11-23", B, ACTON), "Y: backup on his outreach Monday 11/23 is open again (before Y: whitelist-month for backup too; 11/11 would be Fierce's derived week)");
blocked(R.eligibility(ctx, "2026-11-10", P, BURCHETT), "whitelist-month", "Y: Burchett 11/10 primary - still whitelist-month (his November list is unchanged)");
blocked(R.eligibility(ctx, "2026-11-12", P, BURCHETT), "whitelist-month", "Y: Burchett 11/12 primary likewise");
has(R.eligibility(clean, "2026-11-03", P, ACTON).hard, "hard-never-weekday:Tue", "Y: his Tuesday reason stands alone now on 11/3 (an ungoverned November)");
eq(R.eligibility(clean, "2026-11-03", P, ACTON).hard, ["hard-never-weekday:Tue"], "Y: ...exactly one hard reason");

/* ------------------------------------------------ Prompt 12 M: outside surgeons (internal locums) */
// A roster entry of type "external" is written in by hand only: it is in
// rosterById / allIds, in externalIds when active, never in activeIds (the
// generation universe). eligibility() answers the generator path with the hard
// reason external-surgeon; the day editor asks with opts.manual and gets the
// slot facts only (external-cover, slot-locked, holds-other-role, inactive).
step("M: outside surgeons - roster type external");
const G = require("../generator.js");
const LOCUM = { id: "x1", name: "Locum", code: "LOC", fullName: "Locum Tenens", active: true, roles: ["surgeon"], type: "external", note: "covers when asked" };
const LOCUM_OFF = { id: "x2", name: "Retired", code: "RET", active: false, roles: ["surgeon"], type: "external" };
const mRoster = seed.roster.concat([LOCUM, LOCUM_OFF]);
const mSched = clone(ctx.schedule);   // the seed's locked import + Thanksgiving + November rows
mSched["2026-11-10"] = { primary: "x1", backup: null, primaryLocked: true, backupLocked: false, source: "manual-external", externalCover: null, note: null };  // Tue, hand-written primary
mSched["2026-11-12"] = { primary: null, backup: "x1", primaryLocked: false, backupLocked: true, source: "manual-external", externalCover: null, note: null };  // Thu, hand-written backup
const mCtx = makeCtx({ roster: mRoster, schedule: mSched });
ok(mCtx.rosterById.x1 && mCtx.allIds.indexOf("x1") >= 0, "M: an external entry is in rosterById / allIds");
eq(mCtx.activeIds.indexOf("x1"), -1, "M: ...but NOT in activeIds (the generation universe)");
eq(mCtx.externalIds, ["x1"], "M: ctx.externalIds lists the ACTIVE externals only (x2 is inactive)");
eq(mCtx.activeIds, ctx.activeIds, "M: the pool's activeIds are unchanged by the two external entries");
blocked(R.eligibility(mCtx, "2026-11-13", P, "x1"), "external-surgeon", "M: generator path, primary");
blocked(R.eligibility(mCtx, "2026-11-13", B, "x1"), "external-surgeon", "M: generator path, backup");
okElig(R.eligibility(mCtx, "2026-11-13", P, "x1", { manual: true }), "M: manual primary on an open day");
okElig(R.eligibility(mCtx, "2026-11-19", B, "x1", { manual: true }), "M: manual backup on an open day (11/19: 11/13 backup is Fierce's locked week)");
const mMan = R.eligibility(mCtx, "2026-11-13", P, "x1", { manual: true });
eq(mMan.soft, [], "M: the manual path carries no soft terms (no pattern, cap, run or target rule applies to an outside surgeon)");
ok(mMan.external === true, "M: the manual result is flagged external");
blocked(R.eligibility(mCtx, "2026-11-12", P, "x1", { manual: true }), "holds-other-role", "M: manual primary on the day he holds backup");
blocked(R.eligibility(mCtx, "2026-11-03", P, "x1", { manual: true }), "slot-locked:s2", "M: manual primary on a day locked to Burchett");
blocked(R.eligibility(mCtx, "2026-09-30", P, "x1", { manual: true }), "external-cover", "M: manual primary on an Atwell external-cover day");
const mExtB = R.eligibility(mCtx, "2026-09-30", B, "x1", { manual: true });
lacks(mExtB.hard, "external-cover", "M: external-cover never applies to the backup slot on the manual path");
has(mExtB.hard, "slot-locked:s5", "M: ...the backup beside the Atwell cover is judged on its own slot fact (locked to Fierce)");
blocked(R.eligibility(mCtx, "2026-11-13", P, "x2", { manual: true }), "inactive", "M: an inactive external is not assignable by hand either");
const mHeld = R.eligibility(mCtx, "2026-11-10", P, "x1");
ok(mHeld.ok && mHeld.lockHolder === true && (mHeld.conflicts || []).length === 0, "M: the hand-written holder is ok / lockHolder with no conflicts: " + JSON.stringify(mHeld));
blocked(R.eligibility(mCtx, "2026-11-10", P, BURCHETT), "slot-locked:x1", "M: the pool sees his day as locked");
[[PHILIP, B, "2026-11-19"], [KHAN, B, "2026-11-19"], [ACTON, P, "2026-11-13"], [BURCHETT, B, "2026-11-19"]].forEach(([id, role, d]) => eq(R.eligibility(mCtx, d, role, id), R.eligibility(ctx, d, role, id), "M: a pool surgeon's answer is untouched by the two external roster entries (" + id + " " + role + " " + d + ")"));
const mT = R.talliesFor(mCtx, "x1", "2026-11");
eq([mT.primary, mT.backup, mT.total], [1, 1, 2], "M: talliesFor counts an outside surgeon's own held days");
ok(!R.holidayUnitCandidates(mCtx, R.holidayUnits(mCtx, "2026-11-01", "2026-12-31")[0], P).some(id => id === "x1"), "M: holiday-unit candidates never include an external");
ok(!R.weekendUnitPatterns(mCtx, "2026-11-13", P).some(p => JSON.stringify(p.surgeons || p.members || {}).indexOf('"x1"') >= 0), "M: weekend-unit patterns never include an external");
// generator: his held days are fixed input (locked or not), he is never placed, and the open-slot count excludes his days
step("M: generator never touches an outside surgeon");
const mGenSched = clone(mSched);
mGenSched["2026-11-10"].primaryLocked = false;   // held but UNLOCKED: still fixed (design decision c)
const mGenCtx = makeCtx({ roster: mRoster, schedule: mGenSched, rangeStart: "2026-11-02", rangeEnd: "2026-11-15" });
const mGen = G.generate(mGenCtx, "2026-11-02", "2026-11-15", { seed: 1, bestOf: 1 });
const mOut = mGen.schedule;
eq(mOut["2026-11-10"].primary, "x1", "M: the unlocked hand-written primary is kept as a fixed slot");
eq(mOut["2026-11-10"].primaryLocked, false, "M: ...and its lock flag is the input's (unlocked stays unlocked)");
eq(mOut["2026-11-12"].backup, "x1", "M: the locked hand-written backup is kept");
const mStray = Object.keys(mOut).filter(d => (mOut[d].primary === "x1" && d !== "2026-11-10") || (mOut[d].backup === "x1" && d !== "2026-11-12") || mOut[d].primary === "x2" || mOut[d].backup === "x2");
eq(mStray, [], "M: the generator never assigns an external anywhere else");
const mDg = mGen.diagnostics;
ok(!(mDg.lockViolations || []).some(v => v.id === "x1") && !(mDg.fixedViolations || []).some(v => v.id === "x1"), "M: his held days are never reported as lock / fixed violations: " + JSON.stringify((mDg.lockViolations || []).concat(mDg.fixedViolations || []).filter(v => v.id === "x1")));
ok(!Object.prototype.hasOwnProperty.call(mDg.tallies || {}, "x1"), "M: the generator's tallies cover the generation universe only (externals are tallied by the Totals view)");
ok(mDg.impliedTargets.pool.indexOf("x1") < 0 && !mDg.impliedTargets.months["2026-11"].members.x1, "M: not in the equal-share pool and no member row");
// control run without his day: exactly one more open primary slot in November
const mCtrlSched = clone(mGenSched); mCtrlSched["2026-11-10"] = { primary: null, backup: null, primaryLocked: false, backupLocked: false, source: null, externalCover: null, note: null };
const mCtrl = G.generate(makeCtx({ roster: mRoster, schedule: mCtrlSched, rangeStart: "2026-11-02", rangeEnd: "2026-11-15" }), "2026-11-02", "2026-11-15", { seed: 1, bestOf: 1 });
eq(mCtrl.diagnostics.impliedTargets.months["2026-11"].primaryOpen - mDg.impliedTargets.months["2026-11"].primaryOpen, 1, "M: the day an outside surgeon holds is not an open slot (his days reduce the pool's share)");
ok(mCtrl.schedule["2026-11-10"].primary && mCtrl.schedule["2026-11-10"].primary !== "x1", "M: control - without his row the generator fills 11/10 from the pool");

// review 9/22 (M, finding 4): his own vacation is a slot fact on the manual path (the day itself only -
// the trailing-edge day before is a pool pattern rule, not a fact about him)
step("M: an outside surgeon's own vacation is a slot fact on the manual path");
const mVacCtx = makeCtx({ roster: mRoster, schedule: mSched, timeOffRows: SA.seedToTimeOffRows(seed).concat([{ person_id: "x1", start_date: "2026-12-15", end_date: "2026-12-16" }]) });
blocked(R.eligibility(mVacCtx, "2026-12-15", P, "x1", { manual: true }), "time-off:2026-12-15", "M: manual primary on his own vacation day");
blocked(R.eligibility(mVacCtx, "2026-12-16", B, "x1", { manual: true }), "time-off:2026-12-16", "M: manual backup on his own vacation day");
okElig(R.eligibility(mVacCtx, "2026-12-14", P, "x1", { manual: true }), "M: the day before his vacation is not a slot fact (no day-before-vacation for an outside surgeon)");
okElig(R.eligibility(mVacCtx, "2026-12-17", P, "x1", { manual: true }), "M: the day after his vacation is open again");
eq(R.eligibility(mVacCtx, "2026-12-15", P, BURCHETT), R.eligibility(makeCtx({ roster: mRoster, schedule: mSched }), "2026-12-15", P, BURCHETT), "M: a pool surgeon's answer is untouched by the outside surgeon's vacation");

// review 9/22 (M, finding 6): the East derived-week path (Setup -> Rules eastFeed.deriveFrom / statedWeeks) must
// never turn into a generated week for an outside surgeon
step("M: the East derived-week path never assigns an outside surgeon");
const mDerCtx = makeCtx({ roster: mRoster, schedule: {}, eastDerived: DERIVED.concat([{ surgeonId: "x1", weekMonday: "2027-02-01", silvisRole: "backup" }]) });
eq(Object.keys(mDerCtx.derivedByDay).filter(d => mDerCtx.derivedByDay[d].primary === "x1" || mDerCtx.derivedByDay[d].backup === "x1"), [], "M: derivedByDay never names an outside surgeon");
ok(mDerCtx.warnings.some(w => /^eastDerived\[\d+\]: ignored - x1 is an outside surgeon/.test(w)), "M: the ignored derived week is reported in ctx.warnings: " + JSON.stringify(mDerCtx.warnings.filter(w => /x1/.test(w))));
eq(mDerCtx.per.x1.eastDays.size, 0, "M: ...and marks no East days for him");
const mDerCtx2 = makeCtx({ roster: mRoster, schedule: {}, rangeStart: "2027-02-01", rangeEnd: "2027-02-07", eastDerived: [{ surgeonId: "x1", weekMonday: "2027-02-01", silvisRole: "backup" }] });
const mDerGen = G.generate(mDerCtx2, "2027-02-01", "2027-02-07", { seed: 1, bestOf: 1 });
eq(Object.keys(mDerGen.schedule).filter(d => mDerGen.schedule[d].primary === "x1" || mDerGen.schedule[d].backup === "x1"), [], "M: the generator never writes a derived week for an outside surgeon");
ok(!!mDerGen.schedule["2027-02-03"].backup && mDerGen.schedule["2027-02-03"].backupLocked === false, "M: ...the week's backup slots are filled from the pool, unlocked: " + JSON.stringify(mDerGen.schedule["2027-02-03"]));
ok(mDerGen.diagnostics.warnings.some(w => /^eastDerived\[0\]: ignored - x1 is an outside surgeon/.test(w)), "M: ...and the ignored week rides along in the generator's warnings");

// review 9/22 (M, finding 2): a hand-written outside surgeon on one day of a holiday unit must not leave the
// other in-range unit days open - they are filled day by day around him (as a broken weekend unit is)
step("M: a holiday unit broken by a hand-written outside surgeon is filled day by day around him");
const mHolSched = clone(ctx.schedule);
mHolSched["2026-12-25"] = { primary: "x1", backup: null, primaryLocked: true, backupLocked: false, source: "manual-external", externalCover: null, note: null };
const mHolCtx = makeCtx({ roster: mRoster, schedule: mHolSched, rangeStart: "2026-11-02", rangeEnd: "2027-01-03" });
const mHol = G.generate(mHolCtx, "2026-11-02", "2027-01-03", { seed: 1, bestOf: 2 });
eq(mHol.schedule["2026-12-25"].primary, "x1", "M: Christmas Day stays his");
const mEve = mHol.schedule["2026-12-24"];
ok(mEve && mEve.primary && mEve.primary !== "x1", "M: Christmas Eve primary is filled from the pool around him: " + JSON.stringify(mEve));
eq((mHol.diagnostics.uncovered || []).filter(u => u.day === "2026-12-24" && u.role === P), [], "M: 12/24 primary is not an open slot");
ok(mHol.diagnostics.warnings.some(w => /^holiday unit Christmas .*broken by hand-written outside surgeon x1 on 2026-12-25/.test(w)), "M: one warning names the broken unit: " + JSON.stringify(mHol.diagnostics.warnings.filter(w => /broken/.test(w))));
ok(mHol.schedule["2026-12-24"].backup && mHol.schedule["2026-12-24"].backup === mHol.schedule["2026-12-25"].backup, "M: the backup side of the unit is untouched by his primary and stays one holder");
const mHolUnit = (mHol.diagnostics.holidayUnits || []).find(u => /Christmas/.test(u.name) && (u.days || []).indexOf("2026-12-25") >= 0);
ok(mHolUnit && mHolUnit.primaryBrokenBy && mHolUnit.primaryBrokenBy.id === "x1" && mHolUnit.primaryBrokenBy.days[0] === "2026-12-25" && mHolUnit.primaryDaily && mHolUnit.primaryDaily["2026-12-24"] === mEve.primary, "M: the unit diagnostic records the break and the daily fill: " + JSON.stringify(mHolUnit));
// the same for a hand-written BACKUP on the eve (the other role of the unit is one holder as usual)
const mHolSched2 = clone(ctx.schedule);
mHolSched2["2026-12-24"] = { primary: null, backup: "x1", primaryLocked: false, backupLocked: true, source: "manual-external", externalCover: null, note: null };
const mHol2 = G.generate(makeCtx({ roster: mRoster, schedule: mHolSched2, rangeStart: "2026-12-01", rangeEnd: "2027-01-03" }), "2026-12-01", "2027-01-03", { seed: 2, bestOf: 1 });
ok(mHol2.schedule["2026-12-25"].backup && mHol2.schedule["2026-12-25"].backup !== "x1", "M: Christmas Day backup is filled from the pool beside his hand-written eve: " + JSON.stringify(mHol2.schedule["2026-12-25"]));
ok(mHol2.schedule["2026-12-24"].primary && mHol2.schedule["2026-12-24"].primary === mHol2.schedule["2026-12-25"].primary, "M: the primary side of that unit is one holder");

/* ------------------------------------------------ Prompt 15 part 2: East vacations (9/23) */
// Khan's Davenport vacations reach rules.js as eastVacationRanges (from the east_feed cache, keyed by
// the roster id resolved from his East code) with the east_vacation_reviews rows. unreviewed / away =
// a DERIVED vacation with the existing codes (time-off:<date> both roles, day-before-vacation primary)
// plus res.eastVacation for the gloss; home = eastClear (pattern lifted like a dated row, no
// east-unknown, no forecast, a PRIMARY-only east-clear bonus); the published feed wins over home.
const H = require("../helpers.js");
const IDS6 = [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR];
const EV_RANGE = { start: "2027-01-12", end: "2027-01-14" }; // Tue 1/12 - Thu 1/14 2027: inside EAST_COVER, no lock, no holiday; Tue/Thu are his OR days
const EV_RANGES = { [KHAN]: [EV_RANGE] };
const EV_DAYS = ["2027-01-12", "2027-01-13", "2027-01-14"];
const awayRow = { person_id: KHAN, start: EV_RANGE.start, end: EV_RANGE.end, decision: "away" };
const homeRow = { person_id: KHAN, start: EV_RANGE.start, end: EV_RANGE.end, decision: "home" };
eq([R.rdWeekday("2027-01-12"), R.rdWeekday("2027-01-14"), R.rdWeekday("2027-01-11")], ["Tue", "Thu", "Mon"], "P15 fixture: Tue/Thu range, Monday before");
blocked(R.eligibility(clean, "2027-01-12", P, KHAN), "hard-never-weekday:Tue", "P15 fixture: without the range the Tuesday is his OR day");
okElig(R.eligibility(clean, "2027-01-12", B, KHAN), "P15 fixture: backup open on the Tuesday");

step("P15: unreviewed East vacation range = a derived vacation, both roles, trailing edge for primary");
const evUnrev = makeCtx({ schedule: {}, eastVacationRanges: EV_RANGES });
eq(evUnrev.warnings, [], "P15: a well-formed range warns about nothing");
EV_DAYS.forEach(d => {
  const rp = R.eligibility(evUnrev, d, P, KHAN), rb = R.eligibility(evUnrev, d, B, KHAN);
  blocked(rp, "time-off:" + d, "P15 unreviewed primary " + d); eq(rp.eastVacation, "unreviewed", "P15 unreviewed: res.eastVacation gloss on primary " + d);
  blocked(rb, "time-off:" + d, "P15 unreviewed backup " + d); eq(rb.eastVacation, "unreviewed", "P15 unreviewed: res.eastVacation gloss on backup " + d);
  lacksSoft(rp, "east-clear", "P15 unreviewed: no bonus on a vacation day");
});
const evEdge = R.eligibility(evUnrev, "2027-01-11", P, KHAN);
blocked(evEdge, "day-before-vacation", "P15 unreviewed: the day before blocks primary"); eq(evEdge.eastVacation, "unreviewed", "P15: the trailing edge carries the gloss");
okElig(R.eligibility(evUnrev, "2027-01-11", B, KHAN), "P15 unreviewed: the day before leaves backup open (trailingEdgeRoles = primary)");
eq(R.eligibility(evUnrev, "2027-01-11", B, KHAN).eastVacation, undefined, "P15: no gloss where no rule fired");
eq(evUnrev.eastVacations[KHAN], { ranges: [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "unreviewed" }], vacationDays: EV_DAYS, clearDays: [], feedBusyOnHome: [] }, "P15: ctx.eastVacations[s1] carries the derived picture");
ok(!R.HARD_REASONS.some(c => /east-vacation|vacation-east/.test(c)), "P15: no new hard code - the derived vacation reuses time-off: / day-before-vacation");
okElig(R.eligibility(evUnrev, "2027-01-13", P, BURCHETT), "P15: nobody else is touched (Burchett Wed 1/13 = 2nd Wednesday, his day)");

step("P15: away = the same as unreviewed, glossed 'away'");
const evAway = makeCtx({ schedule: {}, eastVacationRanges: EV_RANGES, eastVacationReviews: [awayRow] });
eq(evAway.warnings, []);
EV_DAYS.forEach(d => {
  const rp = R.eligibility(evAway, d, P, KHAN), rb = R.eligibility(evAway, d, B, KHAN);
  blocked(rp, "time-off:" + d, "P15 away primary " + d); eq(rp.eastVacation, "away");
  blocked(rb, "time-off:" + d, "P15 away backup " + d); eq(rb.eastVacation, "away");
});
blocked(R.eligibility(evAway, "2027-01-11", P, KHAN), "day-before-vacation", "P15 away: the day before blocks primary");
eq(R.eligibility(evAway, "2027-01-11", P, KHAN).eastVacation, "away");
eq(evAway.eastVacations[KHAN].ranges, [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "away" }]);
EV_DAYS.concat(["2027-01-11"]).forEach(d => [P, B].forEach(role => {
  const a = R.eligibility(evAway, d, role, KHAN), u = R.eligibility(evUnrev, d, role, KHAN);
  eq([a.ok, a.hard, a.soft], [u.ok, u.hard, u.soft], "P15: away and unreviewed evaluate identically on " + d + " " + role + " (only the gloss differs)");
}));

step("P15: home = not a vacation; Tue/Thu lifted, east-clear bonus on PRIMARY only, backup unchanged, no east-unknown");
const evHome = makeCtx({ schedule: {}, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] });
eq(evHome.warnings, []);
const homeTueP = R.eligibility(evHome, "2027-01-12", P, KHAN);
okElig(homeTueP, "P15 home: his OR Tuesday is open for primary"); lacks(homeTueP.hard, "hard-never-weekday", "P15 home: hard-never-weekday:Tue lifted");
hasSoft(homeTueP, "east-clear", "P15 home: the primary bonus"); eq(softW(homeTueP, "east-clear"), -2, "P15 home: weights.eastClear default 2, as a bonus (negative)");
eq(homeTueP.eastClear, true, "P15 home: res.eastClear for the gloss"); eq(homeTueP.eastVacation, undefined, "P15 home: no vacation gloss");
lacksSoft(homeTueP, "east-unknown", "P15 home: a home day is known clear");
const homeThuP = R.eligibility(evHome, "2027-01-14", P, KHAN);
okElig(homeThuP, "P15 home: Thursday too"); hasSoft(homeThuP, "east-clear");
const homeWedP = R.eligibility(evHome, "2027-01-13", P, KHAN);
okElig(homeWedP); hasSoft(homeWedP, "east-clear"); hasSoft(homeWedP, "auto-offer-weekday", "P15 home: the ordinary Wednesday softs still apply");
EV_DAYS.forEach(d => {
  const hb = R.eligibility(evHome, d, B, KHAN), cb = R.eligibility(clean, d, B, KHAN);
  okElig(hb, "P15 home backup " + d); lacksSoft(hb, "east-clear", "P15 home: no bonus on backup " + d);
  eq([hb.ok, hb.hard, hb.soft], [cb.ok, cb.hard, cb.soft], "P15 home: backup evaluates exactly as without the range on " + d);
  eq(hb.eastClear, true, "P15 home: the flag still marks the day for the UI on backup " + d);
});
lacks(R.eligibility(evHome, "2027-01-11", P, KHAN).hard, "day-before-vacation", "P15 home: no trailing edge before a home range");
eq(evHome.eastVacations[KHAN], { ranges: [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "home" }], vacationDays: [], clearDays: EV_DAYS, feedBusyOnHome: [] });
// the weight is data: groupRules.weights.eastClear (Setup -> Rules -> weights); 0 switches the bonus off
const grEC = clone(seed.groupRules); grEC.weights = Object.assign({}, grEC.weights, { eastClear: 5 });
eq(softW(R.eligibility(makeCtx({ schedule: {}, groupRules: grEC, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] }), "2027-01-12", P, KHAN), "east-clear"), -5, "P15 home: weights.eastClear 5 -> -5");
const grEC0 = clone(seed.groupRules); grEC0.weights = Object.assign({}, grEC0.weights, { eastClear: 0 });
const home0 = R.eligibility(makeCtx({ schedule: {}, groupRules: grEC0, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] }), "2027-01-12", P, KHAN);
okElig(home0, "P15 home: weight 0 keeps the day open"); lacksSoft(home0, "east-clear", "P15 home: weight 0 = no bonus term");
eq(R.defaultWeights().eastClear, 2, "P15: defaultWeights().eastClear = 2 (the Setup weights editor lists every default key)");
// outside the published coverage: no east-unknown and the FORECAST is not consulted on a home day (warned)
const febRange = { start: "2027-02-02", end: "2027-02-04" };
const evHomeFeb = makeCtx({ schedule: {}, eastVacationRanges: { [KHAN]: [febRange] }, eastVacationReviews: [{ person_id: KHAN, start: febRange.start, end: febRange.end, decision: "home" }], eastForecast: { [KHAN]: { "2027-02-03": 0.7, "2027-02-10": 0.7 } } });
const febWed = R.eligibility(evHomeFeb, "2027-02-03", P, KHAN);
okElig(febWed, "P15 home: a forecast-busy value on a home day does not block"); lacks(febWed.hard, "east-forecast-busy"); lacksSoft(febWed, "east-unknown"); hasSoft(febWed, "east-clear");
blocked(R.eligibility(evHomeFeb, "2027-02-10", P, KHAN), "east-forecast-busy:0.70", "P15 home: the forecast still counts outside the home range");
eq(evHomeFeb.warnings.filter(w => /forecast is at or over the threshold on 2027-02-03 \(0\.70\) inside a 'home' East vacation range/.test(w)).length, 1, "P15 home: the ignored forecast value is a ctx warning: " + JSON.stringify(evHomeFeb.warnings));
eq(evHomeFeb.eastVacations[KHAN].clearDays, ["2027-02-02", "2027-02-03", "2027-02-04"]);

step("P15: East busy inside a home range - the feed wins, with a warning naming the day");
const evHomeBusy = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-01-13"] }, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] });
const busyWed = R.eligibility(evHomeBusy, "2027-01-13", P, KHAN);
blocked(busyWed, "east-busy", "P15: the published busy day wins over 'home'"); lacksSoft(busyWed, "east-clear", "P15: no bonus on the disputed day"); eq(busyWed.eastClear, undefined, "P15: not flagged clear");
okElig(R.eligibility(evHomeBusy, "2027-01-13", B, KHAN), "P15: backup on the busy day as on any East day");
okElig(R.eligibility(evHomeBusy, "2027-01-12", P, KHAN), "P15: the other home days stay clear"); hasSoft(R.eligibility(evHomeBusy, "2027-01-14", P, KHAN), "east-clear");
eq(evHomeBusy.warnings.filter(w => /^eastVacations\[s1\]: the East feed says busy on 2027-01-13 inside a 'home' East vacation range - the feed wins/.test(w)).length, 1, "P15: one warning names the day: " + JSON.stringify(evHomeBusy.warnings));
eq(evHomeBusy.eastVacations[KHAN], { ranges: [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "home" }], vacationDays: [], clearDays: ["2027-01-12", "2027-01-14"], feedBusyOnHome: ["2027-01-13"] });
// a standing East day (V: Christmas 12-24 / 12-25) inside a home range: the standing day wins the same way
const xmasRange = { start: "2026-12-23", end: "2026-12-26" };
const evHomeXmas = makeCtx({ schedule: {}, eastVacationRanges: { [KHAN]: [xmasRange] }, eastVacationReviews: [{ person_id: KHAN, start: xmasRange.start, end: xmasRange.end, decision: "home" }] });
blocked(R.eligibility(evHomeXmas, "2026-12-24", P, KHAN), "east-busy", "P15: the standing Christmas day wins over 'home'");
eq(R.eligibility(evHomeXmas, "2026-12-24", P, KHAN).eastStanding, "Christmas", "P15: ...and keeps the V gloss");
eq(evHomeXmas.eastVacations[KHAN].feedBusyOnHome, ["2026-12-24", "2026-12-25"]); eq(evHomeXmas.eastVacations[KHAN].clearDays, ["2026-12-23", "2026-12-26"]);
// an east_overrides busy:true inside a home range wins too; busy:false on a home day is simply clear
const evHomeOv = makeCtx({ schedule: {}, eastOverrides: { [KHAN]: { "2027-01-12": true } }, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] });
blocked(R.eligibility(evHomeOv, "2027-01-12", P, KHAN), "east-busy", "P15: a busy:true override wins over 'home'"); eq(evHomeOv.eastVacations[KHAN].feedBusyOnHome, ["2027-01-12"]);

step("P15: ranges for a surgeon without an East feature / an unknown id / malformed input are ignored with a warning");
const actonRange = { start: "2027-01-06", end: "2027-01-07" }; // Wed 1/6 (1st Wed - not his outreach day) + Thu 1/7
const evActon = makeCtx({ schedule: {}, eastVacationRanges: { [ACTON]: [actonRange] } });
okElig(R.eligibility(evActon, "2027-01-06", P, ACTON), "P15: Acton has no East code / feature - his range changes nothing");
lacks(R.eligibility(evActon, "2027-01-05", P, ACTON).hard, "day-before-vacation", "P15: ...and no trailing edge either (1/5 is a Tuesday - his own OR-day rule is the only reason there)");
okElig(R.eligibility(evActon, "2027-01-05", B, ACTON), "P15: ...backup the day before is open as ever");
eq(evActon.warnings.filter(w => /^eastVacationRanges\[s3\]: 1 range\(s\) ignored - this surgeon has no East feature \(surgeonRules\.s3\.eastFeed\.enabled is not true\)/.test(w)).length, 1, "P15: one warning says why: " + JSON.stringify(evActon.warnings));
eq(evActon.eastVacations[ACTON], undefined, "P15: nothing derived for him");
const evJunk = makeCtx({ schedule: {}, eastVacationRanges: { s99: [EV_RANGE], [KHAN]: [{ start: "2027-01-12" }, { start: "2027-01-20", end: "2027-01-19" }, EV_RANGE] }, eastVacationReviews: "nope" });
ok(evJunk.warnings.some(w => /^eastVacationRanges\[s99\]: ignored - unknown surgeon id/.test(w)), "P15: unknown id warned");
ok(evJunk.warnings.some(w => /^eastVacationRanges\[s1\]\[0\]: ignored - needs \{ start, end \}/.test(w)) && evJunk.warnings.some(w => /^eastVacationRanges\[s1\]\[1\]: ignored/.test(w)), "P15: malformed / inverted ranges warned, by index");
ok(evJunk.warnings.some(w => /^eastVacationReviews is not a list: ignored/.test(w)), "P15: a non-list reviews input warned");
eq(evJunk.eastVacations[KHAN].ranges, [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "unreviewed" }], "P15: the good range still counts (unreviewed - the reviews input was junk)");
blocked(R.eligibility(evJunk, "2027-01-13", P, KHAN), "time-off:2027-01-13");
const evExt = makeCtx({ roster: mRoster, schedule: {}, eastVacationRanges: { x1: [EV_RANGE] } });
ok(evExt.warnings.some(w => /^eastVacationRanges\[x1\]: 1 range\(s\) ignored - x1 is an outside surgeon/.test(w)), "P15: an outside surgeon's ranges are ignored with a warning");

step("P15: a Silvis time_off day inside an East range stands as the Silvis vacation (no East gloss); a home day before it keeps the trailing edge");
const evBoth = makeCtx({ schedule: {}, timeOffRows: SA.seedToTimeOffRows(seed).concat([{ person_id: KHAN, start_date: "2027-01-13", end_date: "2027-01-13" }]), eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] });
const bothWed = R.eligibility(evBoth, "2027-01-13", P, KHAN);
blocked(bothWed, "time-off:2027-01-13", "P15: his own time_off day blocks"); eq(bothWed.eastVacation, undefined, "P15: a Silvis vacation carries no East gloss"); eq(bothWed.eastClear, undefined, "P15: ...and is not 'clear'");
const bothTue = R.eligibility(evBoth, "2027-01-12", P, KHAN);
blocked(bothTue, "day-before-vacation", "P15: the home Tuesday is the day before his Silvis vacation - the obligation stands"); eq(bothTue.eastVacation, undefined);
okElig(R.eligibility(evBoth, "2027-01-12", B, KHAN), "P15: backup on that Tuesday is open");
okElig(R.eligibility(evBoth, "2027-01-14", P, KHAN), "P15: the home Thursday after it is open for primary"); hasSoft(R.eligibility(evBoth, "2027-01-14", P, KHAN), "east-clear");
eq(evBoth.eastVacations[KHAN].clearDays, ["2027-01-12", "2027-01-14"], "P15: the Silvis vacation day is not a clear day");

step("P15: eastVacationConflicts mirrors the time_off trigger for derived ranges (report, never a block)");
const pubSched = {
  "2027-01-11": { primary: KHAN, backup: null, primaryLocked: false, backupLocked: false },
  "2027-01-12": { primary: KHAN, backup: BURCHETT, primaryLocked: true, backupLocked: false },
  "2027-01-13": { primary: ACTON, backup: KHAN, primaryLocked: false, backupLocked: true },
  "2027-01-15": { primary: KHAN, backup: null, primaryLocked: false, backupLocked: false }
};
const evPub = makeCtx({ schedule: pubSched, eastVacationRanges: EV_RANGES, eastVacationReviews: [awayRow] });
eq(R.eastVacationConflicts(evPub), [
  { day: "2027-01-11", role: P, surgeonId: KHAN, state: "away", trailingEdge: true },
  { day: "2027-01-12", role: P, surgeonId: KHAN, state: "away" },
  { day: "2027-01-13", role: B, surgeonId: KHAN, state: "away" }
], "P15 conflicts: his held days inside the range and the primary the day before, by day, primary first; 1/15 (after the range) is not listed");
const lockedRes = R.eligibility(evPub, "2027-01-12", P, KHAN);
ok(lockedRes.ok && lockedRes.lockHolder, "P15 conflicts: the published lock is never blocked"); has(lockedRes.conflicts, "time-off:2027-01-12", "P15: ...the rule is listed in conflicts"); eq(lockedRes.eastVacation, "away", "P15: ...with the gloss");
eq(R.eastVacationConflicts(makeCtx({ schedule: pubSched, eastVacationRanges: EV_RANGES, eastVacationReviews: [homeRow] })), [], "P15 conflicts: a home range conflicts with nothing");
eq(R.eastVacationConflicts(makeCtx({ schedule: pubSched, eastVacationRanges: EV_RANGES })).map(c => c.state), ["unreviewed", "unreviewed", "unreviewed"], "P15 conflicts: an unreviewed range is reported the same way");
eq(R.eastVacationConflicts(evPub, { "2027-01-14": { primary: null, backup: KHAN }, "2027-01-11": { primary: null, backup: KHAN } }), [{ day: "2027-01-14", role: B, surgeonId: KHAN, state: "away" }], "P15 conflicts: an explicit schedule argument; a backup the day before is no conflict");
eq(R.eastVacationConflicts(makeCtx({ schedule: { "2026-11-20": { primary: ACTON } } })), [], "P15 conflicts: Silvis time_off days are the trigger's business, not listed here");

step("P15: helpers reviewStateFor / derivedEastVacations are person-scoped, and parity with rules.js");
eq(H.reviewStateFor(EV_RANGE, [], KHAN).state, "unreviewed");
eq(H.reviewStateFor(EV_RANGE, [awayRow], KHAN), { state: "away", review: awayRow });
eq(H.reviewStateFor(EV_RANGE, [homeRow], KHAN).state, "home");
eq(H.reviewStateFor(EV_RANGE, [Object.assign({}, awayRow, { end: "2027-01-15" })], KHAN).state, "unreviewed", "a changed range no longer matches its row");
eq(H.reviewStateFor(EV_RANGE, [{ person_id: KHAN, start_date: EV_RANGE.start, end_date: EV_RANGE.end, decision: "home" }], KHAN).state, "home", "time_off-shaped keys are read too");
const burchettRow = Object.assign({}, homeRow, { person_id: BURCHETT });
eq(H.reviewStateFor(EV_RANGE, [burchettRow], KHAN).state, "unreviewed", "P15 scope: Burchett's row with Khan's dates never decides Khan's range (personId argument)");
eq(H.reviewStateFor(Object.assign({ person_id: KHAN }, EV_RANGE), [burchettRow]).state, "unreviewed", "P15 scope: ...nor when the person comes from range.person_id");
eq(H.reviewStateFor(EV_RANGE, [burchettRow, homeRow], KHAN), { state: "home", review: homeRow }, "P15 scope: a mixed list - his own row is the one found");
eq(H.reviewStateFor(EV_RANGE, [homeRow]).state, "unreviewed", "P15 scope: no person at all (no argument, no range.person_id) -> nothing matches, unreviewed");
eq(H.reviewStateFor(Object.assign({ person_id: BURCHETT }, EV_RANGE), [homeRow], KHAN).state, "home", "P15 scope: the argument wins over range.person_id");
const dv = H.derivedEastVacations([EV_RANGE, febRange, { start: "junk" }], [homeRow, { person_id: KHAN, start: "2027-02-02", end: "2027-02-05", decision: "away" }, { person_id: KHAN, start: "2027-03-01", end: "2027-03-02", decision: "away" }, null], KHAN);
eq(dv.ranges.map(r => r.start + ".." + r.end + ":" + r.state), ["2027-01-12..2027-01-14:home", "2027-02-02..2027-02-04:unreviewed"], "derivedEastVacations: states per range, junk dropped");
eq(dv.stale.map(s => s.reason + " " + s.review.start + ".." + s.review.end + (s.range ? " -> " + s.range.start + ".." + s.range.end : "")), ["changed 2027-02-02..2027-02-05 -> 2027-02-02..2027-02-04", "removed 2027-03-01..2027-03-02"], "derivedEastVacations: a moved range's row is 'changed' (with the range it now overlaps), a vanished range's row is 'removed'");
eq(H.derivedEastVacations([], [], KHAN), { ranges: [], stale: [] });
eq(H.derivedEastVacations(null, "x", KHAN), { ranges: [], stale: [] }, "junk inputs -> empty");
// the delete path of a generic feature: the app passes ALL east_vacation_reviews rows (read-all RLS) for ONE
// person's ranges - the other East surgeons' rows must neither decide his ranges nor be listed stale (the
// scheduler may delete anyone's row, so a mis-scoped stale list would wipe their reviews on his refresh)
const mixedRows = [burchettRow, homeRow, { person_id: BURCHETT, start: "2027-03-01", end: "2027-03-02", decision: "away" }, { person_id: KHAN, start: "2027-03-01", end: "2027-03-02", decision: "away" }];
const dvMixed = H.derivedEastVacations([EV_RANGE], mixedRows, KHAN);
eq(dvMixed.ranges, [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "home", review: homeRow }], "P15 scope: Khan's range is decided by Khan's row only");
eq(dvMixed.stale, [{ review: mixedRows[3], reason: "removed", range: null }], "P15 scope: only Khan's vanished row is stale - Burchett's rows never appear in .stale");
eq(H.derivedEastVacations([EV_RANGE], [burchettRow], KHAN), { ranges: [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "unreviewed", review: null }], stale: [] }, "P15 scope: Burchett's row with Khan's dates leaves Khan's range unreviewed and is not stale");
eq(H.derivedEastVacations([Object.assign({ person_id: KHAN }, EV_RANGE)], mixedRows), dvMixed, "P15 scope: the person may come from the ranges themselves when they all name one");
eq(H.derivedEastVacations([EV_RANGE], mixedRows), { ranges: [{ start: EV_RANGE.start, end: EV_RANGE.end, state: "unreviewed", review: null }], stale: [] }, "P15 scope: no person at all -> every range unreviewed, NOTHING stale (never an unscoped delete)");
eq(H.derivedEastVacations([Object.assign({ person_id: KHAN }, EV_RANGE), Object.assign({ person_id: BURCHETT }, febRange)], mixedRows).stale, [], "P15 scope: ranges of two persons and no argument -> no person resolved, nothing stale");
[[], [awayRow], [homeRow], [Object.assign({}, awayRow, { end: "2027-01-15" })], [burchettRow], [awayRow, homeRow], [burchettRow, homeRow], mixedRows].forEach((rev, i) => {
  const c = makeCtx({ schedule: {}, eastVacationRanges: EV_RANGES, eastVacationReviews: rev });
  eq(c.eastVacations[KHAN].ranges[0].state, H.reviewStateFor(EV_RANGE, rev, KHAN).state, "P15 parity #" + i + ": rules.js and helpers.reviewStateFor(range, ALL rows, personId) agree on the state");
  eq(c.eastVacations[KHAN].ranges[0].state, H.derivedEastVacations([EV_RANGE], rev, KHAN).ranges[0].state, "P15 parity #" + i + ": ...and derivedEastVacations too");
});

step("P15: empty inputs = identical behaviour");
const evBase = makeCtx({ schedule: {} }), evEmpty = makeCtx({ schedule: {}, eastVacationRanges: {}, eastVacationReviews: [] });
eq(evEmpty.warnings, [], "P15: empty inputs warn about nothing");
eq(Object.keys(evEmpty.eastVacations), [], "P15: ctx.eastVacations is empty"); eq(Object.keys(evBase.eastVacations), [], "P15: ...also when the inputs are absent");
["2026-11-02", "2026-11-03", "2026-11-06", "2026-11-07", "2026-11-08", "2026-11-26", "2026-12-15", "2026-12-24", "2027-01-12", "2027-02-03"].forEach(d => [P, B].forEach(role => IDS6.forEach(id => {
  eq(R.eligibility(evEmpty, d, role, id), R.eligibility(evBase, d, role, id), "P15: " + id + " " + role + " " + d + " evaluates identically with and without the empty inputs");
})));
eq(R.eastVacationConflicts(makeCtx({})), [], "P15: no conflicts on the seed schedule without East vacation data");

// ---- Prompt 14 P2 (9/23) ----
// Offers first, rules as the fallback (docs/PROMPT-14-OFFER-PERIODS.md part 2, Faraz 9/22 evening). New ctx inputs:
// `offers` (call_offers rows) and `periods` (call_periods rows incl. rules_only_ids + offer_modes). Per surgeon per
// period the status is derived exactly like SQL offer_status(): 'submitted' when >= 1 offer lies inside the period,
// else 'rules_only' when listed, else 'not_started'; the mode is offer_modes[id] or 'preferred'. Inside a period a
// SUBMITTED surgeon is offers-governed: exhaustive -> hard "not-offered" off his offered days / roles; preferred ->
// soft "offered" (-weights.offerBonus) on an offered day, soft "outside-offers" (+weights.outsideOffers) on any other
// day under his ordinary rules. An offer is a DATED ROW (item W): it lifts the weekday-pattern family for its date and
// role; the dated lists (whitelist-month, outside-available-weeks) are set aside for a submitted EXHAUSTIVE surgeon inside
// the period and stand for a PREFERRED one (10/18, Faraz - an offer lifts them on its own date only); obligations never lift. rules_only / not_started / a day outside every period = today's behaviour.
step("Prompt 14 P2: periods + offers parsed, status derived like offer_status(), mode from offer_modes");
const P14_PERIOD = { id: "p14-test", label: "Nov 2026 - Jan 2027", start_day: "2026-11-02", end_day: "2027-01-03", offers_close_at: "2026-10-02", publish_by: "2026-10-05", status: "upcoming", rules_only_ids: [KHAN, SARKAR], offer_modes: { [BURCHETT]: "exhaustive", [ACTON]: "preferred" } };
const P14_BUR = seed.surgeonRules[BURCHETT].explicitAvailable["2026-11"]; // his real November statement: 7 primary + 8 backup dates
const P14_ACT = { primary: ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-14", "2026-11-15", "2026-11-16", "2026-11-18"], backup: ["2026-11-03", "2026-11-05", "2026-11-17"] }; // Burchett's 9/17 relay of Acton's days (rules doc section 3)
const p14Offer = (id, day, pref, extra) => Object.assign({ person_id: id, day: day, role_pref: pref, source: "email-relay", entered_by: "scheduler", note: null }, extra || {});
const p14List = (id, lists) => [].concat(lists.primary.map(d => p14Offer(id, d, "primary")), lists.backup.map(d => p14Offer(id, d, "backup")));
const P14_OFFERS = p14List(BURCHETT, P14_BUR).concat(p14List(ACTON, P14_ACT));
eq([P14_BUR.primary.length, P14_BUR.backup.length, P14_OFFERS.length], [7, 8, 25], "P2: 15 Burchett + 10 Acton offers");
function p14Ctx(extras) { return makeCtx(Object.assign({ schedule: {}, periods: [P14_PERIOD], offers: P14_OFFERS }, extras || {})); }
const oc = p14Ctx();
eq(oc.warnings, [], "P2: a well-formed period + offers input raises no ctx warning");
const p14State = (c, day, id) => { const s = R.offerState(c, day, id); return s && { key: s.period.key, status: s.status, mode: s.mode, roles: s.roles }; };
eq(p14State(oc, "2026-11-10", BURCHETT), { key: "p14-test", status: "submitted", mode: "exhaustive", roles: [] }, "P2: Burchett submitted / exhaustive; nothing offered on 11/10");
eq(p14State(oc, "2026-11-11", BURCHETT), { key: "p14-test", status: "submitted", mode: "exhaustive", roles: [P] }, "P2: 11/11 offered as primary");
eq(p14State(oc, "2026-11-02", BURCHETT).roles, [B], "P2: 11/2 offered as backup only");
eq(p14State(oc, "2026-11-02", ACTON), { key: "p14-test", status: "submitted", mode: "preferred", roles: [P] }, "P2: Acton submitted / preferred (the default mode)");
eq(p14State(oc, "2026-11-10", KHAN), { key: "p14-test", status: "rules_only", mode: "preferred", roles: [] }, "P2: Khan listed in rules_only_ids");
eq(p14State(oc, "2026-11-10", SARKAR).status, "rules_only", "P2: Sarkar listed in rules_only_ids");
eq(p14State(oc, "2026-11-10", PHILIP), { key: "p14-test", status: "not_started", mode: "preferred", roles: [] }, "P2: Philip - no offer, not listed -> not_started");
eq(p14State(oc, "2026-11-10", FIERCE).status, "not_started", "P2: Fierce not_started");
eq([R.offerState(oc, "2026-10-15", BURCHETT), R.offerState(oc, "2027-01-04", BURCHETT)], [null, null], "P2: a day outside every period has no offer state");
eq(p14State(oc, "2027-01-03", BURCHETT).status, "submitted", "P2: the period's last day is inside it (end_day inclusive, like SQL between)");
eq([R.offeredOn(oc, "2026-11-11", P, BURCHETT), R.offeredOn(oc, "2026-11-11", B, BURCHETT), R.offeredOn(oc, "2026-11-02", B, BURCHETT), R.offeredOn(oc, "2026-11-02", P, BURCHETT)], [true, false, true, false], "P2: offeredOn reads the offered role");
const ocEither = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(PHILIP, "2026-12-09", "either")]) });
eq([R.offeredOn(ocEither, "2026-12-09", P, PHILIP), R.offeredOn(ocEither, "2026-12-09", B, PHILIP), p14State(ocEither, "2026-12-09", PHILIP).roles], [true, true, [P, B]], "P2: 'either' = both roles");
eq(p14State(ocEither, "2026-11-10", PHILIP).status, "submitted", "P2: one offer anywhere inside the period makes the whole period 'submitted' for him");
// SQL precedence: an offer inside the period beats the rules_only listing (offer_status() tests offers first)
const ocSrk = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(SARKAR, "2026-11-17", "primary")]) });
eq(p14State(ocSrk, "2026-11-10", SARKAR).status, "submitted", "P2: a listed rules_only surgeon who offers a day is 'submitted' (offer beats the list, as in SQL)");
eq(oc.per[BURCHETT].offers["2026-11-11"], 1, "P2: the per-surgeon offer map carries the role mask (primary = 1)");
eq(oc.per[BURCHETT].avail["2026-11-02"] && (oc.per[BURCHETT].avail["2026-11-02"].avail & 2), 2, "P2: an offer is folded into the same P.avail map the availability rows feed (backup mask) - one code path (W)");

step("Prompt 14 P2: exhaustive - eligible ONLY on an offered day in the offered role; 'not-offered' is hard, first, and never 'whitelist-month'");
const bur1110 = R.eligibility(oc, "2026-11-10", P, BURCHETT);
blocked(bur1110, "not-offered", "P2: Burchett primary Tue 11/10 - not on his list");
eq(bur1110.hard[0], "not-offered", "P2: not-offered is the first (visible) hard reason: " + JSON.stringify(bur1110.hard));
lacks(bur1110.hard, "whitelist-month", "P2: the governed-month whitelist is NOT applied to a submitted EXHAUSTIVE surgeon inside the period (his not-offered governs; a preferred surgeon's lists stand since 10/18)");
blocked(R.eligibility(oc, "2026-11-10", B, BURCHETT), "not-offered", "P2: ...backup 11/10 likewise (exhaustive governs both roles)");
const bur1111 = R.eligibility(oc, "2026-11-11", P, BURCHETT);
okElig(bur1111, "P2: Burchett primary Wed 11/11 - offered");
eq(bur1111.soft.filter(s => s.reason === "offered").map(s => s.weight), [-6], "P2: an offered day carries the soft 'offered' bonus at -weights.offerBonus (6)");
lacksSoft(bur1111, "outside-offers", "P2: no outside-offers on an offered day");
blocked(R.eligibility(oc, "2026-11-02", P, BURCHETT), "not-offered", "P2: 11/2 offered as BACKUP only - primary is not-offered (role scope)");
okElig(R.eligibility(oc, "2026-11-02", B, BURCHETT), "P2: ...backup 11/2 is eligible");
hasSoft(R.eligibility(oc, "2026-11-02", B, BURCHETT), "offered", "P2: ...with the bonus");
blocked(R.eligibility(oc, "2026-11-10", B, BURCHETT, { manual: true }), "not-offered", "P2: the day editor path (manual) still shows not-offered (a manual override warns, it does not silently pass)");
// exhaustive on a holiday-unit day: the holiday waiver lifts weekday patterns, never a dated list (small items 9/22) - Christmas Day 12/25 is on his December list, Christmas Eve 12/24 is not
const ocDec = p14Ctx({ offers: P14_OFFERS.concat(seed.surgeonRules[BURCHETT].explicitAvailable["2026-12"].map(d => p14Offer(BURCHETT, d, "either"))) });
okElig(R.eligibility(ocDec, "2026-12-25", P, BURCHETT), "P2: Christmas Day - offered");
blocked(R.eligibility(ocDec, "2026-12-24", P, BURCHETT), "not-offered", "P2: Christmas Eve - not offered, exhaustive: hard even on a holiday-unit day (the waiver never lifts a dated statement)");

step("Prompt 14 P2: preferred - offered day bonus, non-offered day eligible under the ordinary rules with the outside-offers penalty");
const act1102 = R.eligibility(oc, "2026-11-02", P, ACTON);
okElig(act1102, "P2: Acton primary Mon 11/2 - offered");
eq(act1102.soft.filter(s => s.reason === "offered").map(s => s.weight), [-6], "P2: offered bonus -6");
lacksSoft(act1102, "outside-offers", "P2: no penalty on an offered day");
const act1112 = R.eligibility(oc, "2026-11-12", P, ACTON);
okElig(act1112, "P2: Acton primary Thu 11/12 - not offered, but his ordinary rules allow a Thursday (preferred mode)");
eq(act1112.soft.filter(s => s.reason === "outside-offers").map(s => s.weight), [6], "P2: outside-offers penalty +weights.outsideOffers (6)");
lacksSoft(act1112, "offered", "P2: no bonus on a non-offered day");
// B10 (9/23, pre-launch review section 5 item 2): the preferred-mode fallback penalty is scoped per MONTH. "submitted" stays
// period-wide (status, mode; exhaustive's dated lists aside - since 10/18 a preferred surgeon's lists stand), but 'outside-offers' is pushed only in a month where the
// surgeon offered at least one day: Acton offered November days only, so a December or January day of his carries no
// penalty and competes on the equal share like a rules-only colleague. Exhaustive semantics are untouched (checked below).
const act1210 = R.eligibility(oc, "2026-12-17", P, ACTON), act0114 = R.eligibility(oc, "2027-01-02", B, ACTON);
okElig(act1210, "B10: Acton primary Thu 12/17 - inside the period, a month he offered nothing in - eligible under his rules");
lacksSoft(act1210, "outside-offers", "B10: no outside-offers penalty in December (he offered no December day)");
// (January: the test period ends 2027-01-03, so Sat 1/2 backup stands in for a January day - eligibility itself is not pinned there)
lacksSoft(act0114, "outside-offers", "B10: no outside-offers penalty on Sat 1/2 backup (January - he offered no January day)");
eq([p14State(oc, "2026-12-17", ACTON).status, p14State(oc, "2027-01-02", ACTON).status], ["submitted", "submitted"], "B10: his status stays submitted period-wide (the month scope is the penalty's alone)");
hasSoft(act1112, "outside-offers", "B10: November (a month he offered in) keeps the penalty on a non-offered day");
lacksSoft(R.eligibility(oc, "2026-12-17", B, ACTON), "outside-offers", "B10: backup in December - no penalty either");
// exhaustive: Burchett (November offers only) is still 'not-offered' (hard) on a December day - "only these days" is period-wide
blocked(R.eligibility(oc, "2026-12-17", P, BURCHETT), "not-offered", "B10: exhaustive stays period-wide - Burchett is hard not-offered on 12/17");
const burClaim1210 = R.eligibility(oc, "2026-12-17", P, BURCHETT, { claim: true });
hasSoft(burClaim1210, "outside-offers", "B10: an exhaustive surgeon's claim result still names a December day as outside his offers (the board's label)");
// B10 review (9/23): the month scope is read PER PERIOD. A day is painted for one period, so a January offer that lies
// after this period's end (1/10, inside no period) or inside the NEXT period (1/20) must not switch January on for this
// period's own January days (1/1 - 1/3); the next period's January non-offered days do carry it.
const ocJanOut = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(ACTON, "2027-01-10", "either")]) });
lacksSoft(R.eligibility(ocJanOut, "2027-01-02", B, ACTON), "outside-offers", "B10: an offer after the period's end (1/10) puts no outside-offers on the period's Sat 1/2 (the month scope is per period)");
eq(p14State(ocJanOut, "2027-01-02", ACTON).status, "submitted", "B10: ...his period status is still submitted (his November offers)");
hasSoft(R.eligibility(ocJanOut, "2026-11-12", P, ACTON), "outside-offers", "B10: ...and November keeps the penalty");
const P14_PERIOD2 = { id: "p14-test-2", label: "Jan - Mar 2027", start_day: "2027-01-04", end_day: "2027-03-31", status: "upcoming", rules_only_ids: [], offer_modes: { [ACTON]: "preferred" } };
const ocSplit = p14Ctx({ periods: [P14_PERIOD, P14_PERIOD2], offers: P14_OFFERS.concat([p14Offer(ACTON, "2027-01-20", "either")]) });
lacksSoft(R.eligibility(ocSplit, "2027-01-02", B, ACTON), "outside-offers", "B10: a January offer inside the NEXT period leaves this period's Sat 1/2 without the penalty");
okElig(R.eligibility(ocSplit, "2027-01-21", P, ACTON), "B10: Thu 1/21 (next period, not offered) - eligible under his rules");
hasSoft(R.eligibility(ocSplit, "2027-01-21", P, ACTON), "outside-offers", "B10: ...and carries the penalty - he offered a January day in THAT period");
eq([p14State(ocSplit, "2027-01-02", ACTON).key === p14State(ocSplit, "2027-01-21", ACTON).key, p14State(ocSplit, "2027-01-21", ACTON).status], [false, "submitted"], "B10: the two January days lie in different periods; he is submitted in the second by his 1/20 offer");
lacks(act1112.hard, "not-offered", "P2: preferred never says not-offered");
blocked(R.eligibility(oc, "2026-11-09", P, ACTON), "recurring-unavailable:Mon", "P2: a non-offered 2nd Monday is still his outreach day (ordinary rules apply, they are not lifted by the mode)");
blocked(R.eligibility(oc, "2026-11-03", P, ACTON), "hard-never-weekday:Tue", "P2: 11/3 offered as BACKUP only - his Tuesday primary rule stands (an offer lifts the pattern for its own role only)");
okElig(R.eligibility(oc, "2026-11-03", B, ACTON), "P2: ...11/3 backup is offered and eligible");
hasSoft(R.eligibility(oc, "2026-11-03", B, ACTON), "offered", "P2: ...with the bonus");
// an offer IS a dated row (W): Acton offering a Tuesday as primary lifts hardNeverWeekdays for that date and role
const ocTue = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(ACTON, "2026-11-10", "primary")]) });
const actTue = R.eligibility(ocTue, "2026-11-10", P, ACTON);
okElig(actTue, "P2/W: Acton offered Tue 11/10 primary - the offer lifts hard-never-weekday:Tue like a dated row");
lacks(actTue.hard, "hard-never-weekday", "P2/W: no OR-day reason on an offered Tuesday");
hasSoft(actTue, "offered", "P2/W: ...and it carries the offered bonus");
blocked(R.eligibility(oc, "2026-11-10", P, ACTON), "hard-never-weekday:Tue", "P2/W: without the offer the Tuesday rule stands (and he is not not-offered: preferred)");
lacks(R.eligibility(oc, "2026-11-10", P, ACTON).hard, "not-offered", "P2/W: (preferred: never not-offered)");
// Khan (rules_only in the base period) submits one Tuesday primary offer in a variant: the mode defaults to preferred and W lifts his OR-day rule
const ocKhan = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(KHAN, "2026-12-01", "primary", { source: "app", entered_by: KHAN })]) });
eq(p14State(ocKhan, "2026-12-01", KHAN), { key: "p14-test", status: "submitted", mode: "preferred", roles: [P] }, "P2: Khan's own offer makes him submitted (beats rules_only_ids), default mode preferred");
const khanTue = R.eligibility(ocKhan, "2026-12-01", P, KHAN);
okElig(khanTue, "P2/W: Khan primary on his offered Tuesday 12/1");
lacks(khanTue.hard, "hard-never-weekday", "P2/W: the OR-day rule is lifted for that date");
hasSoft(khanTue, "offered", "P2/W: offered bonus");
blocked(R.eligibility(ocKhan, "2026-12-08", P, KHAN), "hard-never-weekday:Tue", "P2/W: the next Tuesday is not offered - OR day (hard) - and, preferred, it would carry outside-offers if it were eligible");

// Painting fix B (Faraz 10/18; Prompt 32 step 5 (b)): rules.outsideOffersOn(ctx, day, role, id) is the ONE reading of
// B10's per-month scope for PREFERRED mode - true when the day lies inside a period he is submitted for, in preferred mode,
// he did not offer that role that day, and he offered at least one day of THAT period in the day's month. rdStatic's soft
// push (the preferred leg) and the generator's outside-offers waiver (genOfferTaper / genTaperSoftList) both read it, so the
// two can never drift. Exhaustive answers false everywhere (its term is its own leg - the claim result, period-wide).
step("Painting fix B: rules.outsideOffersOn - the one reading of B10's per-month scope (preferred mode)");
ok(typeof R.outsideOffersOn === "function", "fix B: rules.js exports outsideOffersOn(ctx, day, role, id)");
const oo = (c, d, role, id) => R.outsideOffersOn(c, d, role, id);
eq([oo(oc, "2026-11-12", P, ACTON), oo(oc, "2026-11-12", B, ACTON)], [true, true], "fix B: Acton Thu 11/12 (November, not offered) - both roles in scope");
eq([oo(oc, "2026-11-02", P, ACTON), oo(oc, "2026-11-02", B, ACTON)], [false, true], "fix B: Acton 11/2 offered as primary only - primary out of scope, backup in scope (the mask is per role)");
eq([oo(oc, "2026-12-17", P, ACTON), oo(oc, "2027-01-02", B, ACTON)], [false, false], "fix B: December / January - months he painted nothing in (B10)");
eq([oo(oc, "2026-11-10", P, BURCHETT), oo(oc, "2026-12-17", P, BURCHETT)], [false, false], "fix B: exhaustive Burchett - never in the preferred scope (his day is the hard not-offered)");
eq([oo(oc, "2026-11-10", P, KHAN), oo(oc, "2026-11-10", B, SARKAR), oo(oc, "2026-11-10", P, PHILIP), oo(oc, "2026-11-10", B, FIERCE)], [false, false, false, false], "fix B: rules_only / not_started - out of scope");
eq([oo(oc, "2026-10-15", P, ACTON), oo(oc, "2027-01-04", P, ACTON)], [false, false], "fix B: a day outside every period - out of scope");
eq([oo(oc, "2026-11-12", P, "nobody"), oo(oc, "2026-11-12", "any", ACTON), oo(null, "2026-11-12", P, ACTON), oo({}, "2026-11-12", P, ACTON)], [false, false, false, false], "fix B: an unknown surgeon, a role that is not primary / backup, no ctx - false, never a throw");
eq([oo(ocJanOut, "2027-01-02", B, ACTON), oo(ocSplit, "2027-01-02", B, ACTON), oo(ocSplit, "2027-01-21", P, ACTON)], [false, false, true], "fix B: the per-period month scope (an offer after the period, or in the next one, switches no month on for this one)");
eq([oo(ocEither, "2026-12-10", P, PHILIP), oo(ocEither, "2026-12-09", P, PHILIP), oo(ocEither, "2026-11-10", P, PHILIP)], [true, false, false], "fix B: Philip's one December 'either' offer - his other December days in scope, the offered day and November not");
eq([oo(ocKhan, "2026-12-08", P, KHAN), oo(ocKhan, "2026-12-01", B, KHAN), oo(ocKhan, "2026-12-01", P, KHAN)], [true, true, false], "fix B: Khan's own Tuesday offer - scope is about the offer, not eligibility (12/8 is hard-blocked, yet in scope)");
// equivalence: wherever a surgeon is not exhaustive, eligibility carries 'outside-offers' exactly when outsideOffersOn says so
// (every day of both test periods and a margin, both roles, all six, four contexts); an exhaustive surgeon is never in scope
{
  let n = 0, inScopeN = 0;
  const diff = [], exh = [];
  [["oc", oc], ["ocSplit", ocSplit], ["ocEither", ocEither], ["ocKhan", ocKhan]].forEach(([cn, c]) => {
    for (let d = "2026-10-30"; d <= "2027-04-02"; d = R.rdAddDays(d, 1)) {
      [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].forEach(id => [P, B].forEach(role => {
        const st = R.offerState(c, d, id), inScope = R.outsideOffersOn(c, d, role, id);
        if (st && st.status === "submitted" && st.mode === "exhaustive") { if (inScope) exh.push(cn + " " + d + " " + role + " " + id); return; }
        n++;
        if (inScope) inScopeN++;
        const term = R.eligibility(c, d, role, id).soft.some(s => s.reason === "outside-offers");
        if (term !== inScope) diff.push(cn + " " + d + " " + role + " " + id + " term " + term + " scope " + inScope);
      }));
    }
  });
  eq(diff, [], "fix B: eligibility's 'outside-offers' (non-exhaustive) = outsideOffersOn on all " + n + " checks");
  eq(exh, [], "fix B: outsideOffersOn is false on every day of an exhaustive surgeon");
  ok(n > 5000 && inScopeN > 100, "fix B: the equivalence walk is not vacuous (" + n + " checks, " + inScopeN + " in scope)");
}
hasSoft(R.eligibility(oc, "2026-12-17", P, BURCHETT, { claim: true }), "outside-offers", "fix B: exhaustive keeps its own leg - the claim result still names a December day as outside his offers");
eq(oo(oc, "2026-12-17", P, BURCHETT), false, "fix B: ...while outsideOffersOn (the preferred scope the generator waives) stays false for him");
// the source contract: rdStatic's preferred leg reads the helper, the generator never reads the per-month map itself, and
// its browser rules API (the shared globals) names the helper
{
  const rulesSrc = fs.readFileSync(path.join(__dirname, "..", "rules.js"), "utf8"), genSrc = fs.readFileSync(path.join(__dirname, "..", "generator.js"), "utf8");
  ok(rulesSrc.includes('if (W.outsideOffers && (P.offerMode[perKey] === "exhaustive" || outsideOffersOn(ctx, date, role, id))) soft.push({ reason: "outside-offers", weight: W.outsideOffers });'), "fix B: rdStatic's outside-offers push reads outsideOffersOn for the preferred leg (one reading of the month scope)");
  eq((rulesSrc.match(/offerMonths\[/g) || []).length, 2, "fix B: rules.js touches P.offerMonths[...] twice only - rdBuildOffers writes it, outsideOffersOn reads it");
  eq(/offerMonths/.test(genSrc), false, "fix B: generator.js never reads P.offerMonths (it asks rules.outsideOffersOn)");
  ok(genSrc.includes("offerState: offerState, offeredOn: offeredOn, outsideOffersOn: outsideOffersOn"), "fix B: generator.js's browser rules API (the shared globals) names outsideOffersOn");
}

step("Prompt 14 P2: obligations still apply on an offered day - East busy, vacation, trailing edge, derived lock, window, other role");
const ocKhanEast = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(KHAN, "2026-12-01", "primary")]), eastBusyDays: { [KHAN]: ["2026-12-01"] } });
blocked(R.eligibility(ocKhanEast, "2026-12-01", P, KHAN), "east-busy", "P2: an offered day that is East-busy stays blocked");
lacks(R.eligibility(ocKhanEast, "2026-12-01", P, KHAN).hard, "hard-never-weekday", "P2: (the offer did lift the OR-day rule; East is the block)");
okElig(R.eligibility(ocKhanEast, "2026-12-01", B, KHAN), "P2: backup on his East day stays allowed (eastBlocksBackup false) - not offered as backup, so outside-offers");
hasSoft(R.eligibility(ocKhanEast, "2026-12-01", B, KHAN), "outside-offers", "P2: ...outside-offers on the non-offered role");
const ocVac = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(ACTON, "2026-11-20", "primary")]) });
blocked(R.eligibility(ocVac, "2026-11-20", P, ACTON), "time-off:2026-11-20", "P2: an offer inside his vacation (11/19-22) is still time-off (the DB trigger OF002 refuses such a row; the engine fails closed too)");
blocked(R.eligibility(oc, "2026-11-18", P, ACTON), "day-before-vacation", "P2: his offered 11/18 primary is the day before his 11/19 vacation - trailing edge still hard");
okElig(R.eligibility(oc, "2026-11-18", B, ACTON), "P2: ...11/18 backup is fine (trailing edge is primary-only) - offered as primary only, so outside-offers");
eq(R.eligibility(ctx, "2026-11-18", P, ACTON).lockHolder, true, "P2: on the seed schedule his published 11/18 primary is a lock holder with the conflict listed");
has(R.eligibility(makeCtx({ periods: [P14_PERIOD], offers: P14_OFFERS }), "2026-11-18", P, ACTON).conflicts || [], "day-before-vacation", "P2: ...in the offers context too");
const ocFierce = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(FIERCE, "2026-11-10", "primary")]) });
blocked(R.eligibility(ocFierce, "2026-11-10", P, FIERCE), "derived-lock:backup", "P2: an offered primary inside his East-primary (Silvis backup) week - the derived lock still governs");
blocked(R.eligibility(ocSrk, "2026-11-23", P, SARKAR), "outside-window", "P2: Sarkar offering a day outside her window - the window is her only rule and no offer lifts it");
okElig(R.eligibility(ocSrk, "2026-11-17", P, SARKAR), "P2: her offered window day is eligible");
hasSoft(R.eligibility(ocSrk, "2026-11-17", P, SARKAR), "offered", "P2: ...with the bonus");
const ocOther = p14Ctx({ schedule: { "2026-11-02": { primary: null, backup: ACTON } } });
blocked(R.eligibility(ocOther, "2026-11-02", P, ACTON), "holds-other-role", "P2: an offered primary on a day he already holds backup - holds-other-role");
// caps and runs: the same dynamic gates as always (max-consecutive here: his offered Sat 11/14 primary against a held 11/15-17 run = a 4th day over his max 3)
const ocRun = p14Ctx({ schedule: { "2026-11-15": { primary: ACTON }, "2026-11-16": { primary: ACTON }, "2026-11-17": { primary: ACTON } } });
blocked(R.eligibility(ocRun, "2026-11-14", P, ACTON), "max-consecutive:3", "P2: an offer never lifts max-consecutive");

step("Prompt 14 P2 + 10/18: the dated lists - set aside for an EXHAUSTIVE submitted surgeon (his not-offered governs), standing for a PREFERRED one (painting only adds days), applied for rules_only / not_started");
blocked(R.eligibility(oc, "2026-12-03", P, PHILIP), "outside-available-weeks", "P2: Philip not_started - his weeks whitelist still governs Thu 12/3 (week of 11/30 is not on his list)");
const phOff = R.eligibility(ocEither, "2026-12-03", P, PHILIP);
// 10/18 FLIP (Faraz, "List always stands"): from 9/23 'submitted' set his weeks list aside for the whole period, so this read
// okElig with the outside-offers penalty - and since painting fix B that penalty is waived below his share, so nothing kept a
// preferred surgeon to his own weeks. A dated list is his rule; painting adds days, it never removes the list.
blocked(phOff, "outside-available-weeks", "10/18: Philip submitted PREFERRED (one December offer) - his weeks list stands: Thu 12/3 (week of 11/30, off his list) is blocked, as for a colleague who did not paint");
hasSoft(phOff, "outside-offers", "10/18: ...the outside-offers term still rides beside it on the non-offered day (December is a month he painted - B10)");
hasSoft(phOff, "aledo-week", "P2: ...his ordinary Aledo-week soft still applies");
blocked(R.eligibility(ocEither, "2026-12-15", P, PHILIP), "day-before-aledo", "P2: his hard day-before-Aledo rule still applies on a non-offered day (Tue 12/15 before the 3rd Wednesday)");
blocked(R.eligibility(ocEither, "2027-01-05", P, PHILIP), "outside-available-weeks", "P2: ...outside the period (1/5/2027 > end_day 1/3) his weeks list governs too (inside it as well since 10/18 - he is preferred)");
const ocBurRules = p14Ctx({ offers: p14List(ACTON, P14_ACT), periods: [Object.assign({}, P14_PERIOD, { rules_only_ids: [KHAN, SARKAR, BURCHETT] })] });
eq(p14State(ocBurRules, "2026-11-10", BURCHETT).status, "rules_only", "P2: Burchett with no offers, listed -> rules_only");
blocked(R.eligibility(ocBurRules, "2026-11-10", P, BURCHETT), "whitelist-month", "P2: rules_only - his November whitelist (governed both roles, T) applies exactly as before");
blocked(R.eligibility(ocBurRules, "2026-11-10", B, BURCHETT), "whitelist-month", "P2: ...backup too (the object entry names both roles)");
lacks(R.eligibility(ocBurRules, "2026-11-10", P, BURCHETT).hard, "not-offered", "P2: never not-offered for a rules_only surgeon");
const ocBurNone = p14Ctx({ offers: p14List(ACTON, P14_ACT) });
eq(p14State(ocBurNone, "2026-11-10", BURCHETT).status, "not_started", "P2: Burchett with no offers, not listed -> not_started");
eq(R.eligibility(ocBurNone, "2026-11-10", P, BURCHETT), R.eligibility(clean, "2026-11-10", P, BURCHETT), "P2: not_started = today's answer, byte for byte");

// 10/18 (Faraz, "List always stands"; found reviewing painting fix B): a PREFERRED surgeon's dated lists (whitelist-month,
// outside-available-weeks) stand for the whole period - painting only adds days: an offer is a dated row (W), so it lifts
// the list on its own date and role, and nowhere else. Exhaustive keeps them aside period-wide (its hard not-offered
// governs every day he did not paint). Before, 'submitted' set them aside for the whole period in both modes, so a
// weeks-list surgeon could be placed outside his weeks - in a month he painted nothing (no outside-offers term, B10), and
// since fix B also in a painted month below his share (the term waived).
step("10/18: a preferred surgeon's dated lists stand for the whole period - painting only adds days; exhaustive unchanged");
const phNov4 = R.eligibility(ocEither, "2026-11-04", P, PHILIP);
blocked(phNov4, "outside-available-weeks", "10/18: Philip (preferred, one December offer) Wed 11/4 - week of 11/2, off his list: blocked (November, a month he painted nothing in)");
lacksSoft(phNov4, "outside-offers", "10/18: ...and no outside-offers there (B10)");
const phDec22 = R.eligibility(ocEither, "2026-12-22", P, PHILIP);
okElig(phDec22, "10/18: Tue 12/22 - inside his week of 12/21, not painted: eligible under his rules (the week of 12/7 is Fierce's derived primary week)");
hasSoft(phDec22, "outside-offers", "10/18: ...with the outside-offers term (December is painted; fix B waives it in Generate below his share)");
const ocPh3 = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(PHILIP, "2026-12-03", "primary")]) });
const phOffered3 = R.eligibility(ocPh3, "2026-12-03", P, PHILIP);
okElig(phOffered3, "10/18: Philip PAINTS Thu 12/3 primary (off his weeks) - painting adds the day: the offer lifts his list on its own date");
hasSoft(phOffered3, "offered", "10/18: ...with the offered bonus");
blocked(R.eligibility(ocPh3, "2026-12-04", P, PHILIP), "outside-available-weeks", "10/18: ...and only that date - Fri 12/4 (same week, not painted) stays off his list");
lacks(R.eligibility(ocPh3, "2026-12-04", B, PHILIP).hard, "outside-available-weeks", "10/18: (backup: his weeks list is primary-only - it never blocks backup, painted or not)");
// Burchett (month lists naming both roles) in PREFERRED mode, painting his December list only
const P14_PERIOD_BP = Object.assign({}, P14_PERIOD, { offer_modes: { [BURCHETT]: "preferred", [ACTON]: "preferred" } });
const burDecOffers = seed.surgeonRules[BURCHETT].explicitAvailable["2026-12"].map(d => p14Offer(BURCHETT, d, "either"));
const ocBurPref = p14Ctx({ periods: [P14_PERIOD_BP], offers: p14List(ACTON, P14_ACT).concat(burDecOffers) });
eq([p14State(ocBurPref, "2026-11-10", BURCHETT).status, p14State(ocBurPref, "2026-11-10", BURCHETT).mode], ["submitted", "preferred"], "10/18: Burchett submitted / preferred (December offers only)");
blocked(R.eligibility(ocBurPref, "2026-11-10", P, BURCHETT), "whitelist-month", "10/18: November - his November list stands");
blocked(R.eligibility(ocBurPref, "2026-11-10", B, BURCHETT), "whitelist-month", "10/18: ...backup too (the entry names both roles)");
const burDec3 = R.eligibility(ocBurPref, "2026-12-03", P, BURCHETT);
blocked(burDec3, "whitelist-month", "10/18: December (painted) - 12/3 is off his December list: his list stands there too");
hasSoft(burDec3, "outside-offers", "10/18: ...with the outside-offers term beside it (a painted month)");
okElig(R.eligibility(ocBurPref, "2026-12-05", P, BURCHETT), "10/18: Sat 12/5 - on his list and painted: eligible");
// verdict flips (each of these read ok before 10/18 - the pins above were already blocked by another reason there)
blocked(R.eligibility(ocBurPref, "2026-11-17", B, BURCHETT), "whitelist-month", "10/18: Tue 11/17 backup - off his November list (ok before 10/18)");
blocked(R.eligibility(ocBurPref, "2026-12-03", B, BURCHETT), "whitelist-month", "10/18: Thu 12/3 backup - off his December list, a painted month (ok before)");
blocked(R.eligibility(ocBurPref, "2026-12-04", P, BURCHETT), "whitelist-month", "10/18: Fri 12/4 primary (ok before)");
// an offer lifts a two-role month list for its OWN role only: Burchett paints Wed 12/2 as primary only
const ocBur122 = p14Ctx({ periods: [P14_PERIOD_BP], offers: p14List(ACTON, P14_ACT).concat(burDecOffers, [p14Offer(BURCHETT, "2026-12-02", "primary")]) });
okElig(R.eligibility(ocBur122, "2026-12-02", P, BURCHETT), "10/18: Burchett paints Wed 12/2 primary (off his list) - primary is lifted");
blocked(R.eligibility(ocBur122, "2026-12-02", B, BURCHETT), "whitelist-month", "10/18: ...backup that day is not (his December list names both roles; the offer only its own)");
// a holiday-unit day: Philip, preferred in a Jan - Jun 2027 period that does not name him, one painted day (2/9)
const P_JJ = { id: "p-jj-test", label: "Jan - Jun 2027", start_day: "2027-01-04", end_day: "2027-06-30", status: "upcoming", rules_only_ids: [], offer_modes: {} };
const ocJJ = p14Ctx({ periods: [P_JJ], offers: [p14Offer(PHILIP, "2027-02-09", "either")] });
eq([p14State(ocJJ, "2027-05-31", PHILIP).status, p14State(ocJJ, "2027-05-31", PHILIP).mode], ["submitted", "preferred"], "10/18: Philip submitted / preferred (offer_modes does not name him) in the Jan - Jun test period");
blocked(R.eligibility(ocJJ, "2027-05-31", P, PHILIP), "outside-available-weeks", "10/18: Memorial Day Mon 5/31/2027 - a holiday-unit day off his weeks: his list stands for Generate (eligible before 10/18)");
lacks(R.eligibility(ocJJ, "2027-05-31", P, PHILIP, { claim: true }).hard, "outside-available-weeks", "10/18: ...a claim of it is not blocked by the list (taking it counts as painting it)");
// exhaustive unchanged: Burchett (November offers only, exhaustive) on Thu 12/3 - not-offered, never whitelist-month
const burExhDec3 = R.eligibility(oc, "2026-12-03", P, BURCHETT);
blocked(burExhDec3, "not-offered", "10/18: exhaustive Burchett on 12/3 - not-offered, as before");
lacks(burExhDec3.hard, "whitelist-month", "10/18: exhaustive unchanged - his lists stay aside period-wide (not-offered governs)");
// claims and trades (opts.claim - the board's Take, every trade path; Faraz 10/18, "taking it counts as painting it"): for a
// surgeon SUBMITTED for the period, either mode, his dated lists do not block a claim; one who never painted keeps them
okElig(R.eligibility(ocEither, "2026-12-03", P, PHILIP, { claim: true }), "10/18 claims: Philip (preferred, painted) may CLAIM Thu 12/3 primary off his weeks - taking it counts as painting it");
okElig(R.eligibility(ocEither, "2026-11-04", P, PHILIP, { claim: true }), "10/18 claims: ...in his unpainted November too (submitted is period-wide)");
okElig(R.eligibility(ocBurPref, "2026-11-19", B, BURCHETT, { claim: true }), "10/18 claims: Burchett (preferred) may claim Thu 11/19 backup off his November list");
blocked(R.eligibility(ocBurPref, "2026-11-19", B, BURCHETT), "whitelist-month", "10/18 claims: ...while Generate (no claim flag) still reads his list there");
// a claim reads his day as if his dated lists did not exist - the pre-10/18 reading, where his recurring whitelist speaks in
// a month his list governed (re-check 10/18: dropping the list code alone lost it - Tue 11/10 read ok)
blocked(R.eligibility(ocBurPref, "2026-11-10", P, BURCHETT, { claim: true }), "not-recurring-available", "10/18 claims: Burchett (preferred) claiming Tue 11/10 primary - his November list is lifted, his recurring whitelist is not (as live today)");
blocked(R.eligibility(oc, "2026-11-10", P, BURCHETT, { claim: true }), "not-recurring-available", "10/18 claims: ...the same answer exhaustive Burchett gets - the two modes agree on a claim");
blocked(R.eligibility(oc, "2026-12-03", P, PHILIP, { claim: true }), "outside-available-weeks", "10/18 claims: Philip NOT painted (not_started) - his list still blocks a claim, as before");
blocked(R.eligibility(ocBurRules, "2026-11-10", P, BURCHETT, { claim: true }), "whitelist-month", "10/18 claims: Burchett rules_only (go by my rules) - his list still blocks a claim, as before");
// the walk: for a submitted PREFERRED surgeon, painting never removes a hard reason from a day (and role) he did not offer -
// there his hard reasons equal those he would have had without painting, and his soft terms too apart from the offers'
// own 'outside-offers'; on an offered day painting only lifts (his hard reasons are a subset)
{
  const LIST_CODES = ["whitelist-month", "outside-available-weeks"];
  const offRole = (offers, id, d, role) => offers.some(o => o.person_id === id && o.day === d && (o.role_pref === role || o.role_pref === "either"));
  const cases = [
    ["ocEither/Philip", [P14_PERIOD], P14_OFFERS.concat([p14Offer(PHILIP, "2026-12-09", "either")]), PHILIP],
    ["ocPh3/Philip", [P14_PERIOD], P14_OFFERS.concat([p14Offer(PHILIP, "2026-12-03", "primary")]), PHILIP],
    ["ocBurPref/Burchett", [P14_PERIOD_BP], p14List(ACTON, P14_ACT).concat(burDecOffers), BURCHETT],
    ["oc/Acton", [P14_PERIOD], P14_OFFERS, ACTON],
    ["ocSplit/Acton", [P14_PERIOD, P14_PERIOD2], P14_OFFERS.concat([p14Offer(ACTON, "2027-01-20", "either")]), ACTON]
  ];
  let n = 0, listN = 0, liftN = 0, claimLiftN = 0, recurN = 0;
  const diff = [];
  const noOffers = (soft) => soft.filter(s => s.reason !== "outside-offers" && s.reason !== "offered");
  const noListsFor = (id) => { const sr = clone(SA.seedToSurgeonRules(seed)); ["explicitListMonths", "availableWeeks", "availableWeeksFrom"].forEach(k => { delete sr[id][k]; }); return sr; };
  cases.forEach(([name, periods, offers, id]) => {
    const c = p14Ctx({ periods: periods, offers: offers }), c0 = p14Ctx({ periods: periods, offers: offers.filter(o => o.person_id !== id) });
    const cT = p14Ctx({ periods: periods, offers: offers, surgeonRules: noListsFor(id) });
    periods.forEach(per => {
      eq(p14State(c, per.start_day, id) && [p14State(c, per.start_day, id).status, p14State(c, per.start_day, id).mode], ["submitted", "preferred"], "10/18 walk: " + name + " is submitted / preferred in " + per.id);
      for (let d = per.start_day; d <= per.end_day; d = R.rdAddDays(d, 1)) [P, B].forEach(role => {
        n++;
        const e = R.eligibility(c, d, role, id), e0 = R.eligibility(c0, d, role, id);
        // a claim (or trade) of the same day reads exactly as if he had no dated lists at all (cT: the twin context without
        // his explicitListMonths / availableWeeks) - no list code, his recurring whitelist where his month list stood, every
        // later stage as usual (re-check 10/18: a filter that only dropped the list codes lost the recurring whitelist)
        const ec = R.eligibility(c, d, role, id, { claim: true }), ecT = R.eligibility(cT, d, role, id, { claim: true });
        if (JSON.stringify([ec.hard, ec.soft]) !== JSON.stringify([ecT.hard, ecT.soft])) diff.push(name + " " + d + " " + role + " (claim): " + JSON.stringify([ec.hard, ec.soft]) + " vs no lists " + JSON.stringify([ecT.hard, ecT.soft]));
        if (e.hard.some(h => LIST_CODES.includes(h))) claimLiftN++;
        if (e.hard.includes("whitelist-month") && ec.hard.includes("not-recurring-available")) recurN++;
        if (!offRole(offers, id, d, role)) {
          if (JSON.stringify([e.hard, noOffers(e.soft)]) !== JSON.stringify([e0.hard, noOffers(e0.soft)])) diff.push(name + " " + d + " " + role + ": " + JSON.stringify([e.hard, noOffers(e.soft)]) + " vs unpainted " + JSON.stringify([e0.hard, noOffers(e0.soft)]));
          if (e0.hard.some(h => LIST_CODES.includes(h))) listN++;
        } else {
          const extra = e.hard.filter(h => !e0.hard.includes(h));
          if (extra.length) diff.push(name + " " + d + " " + role + " (offered): painting added " + JSON.stringify(extra));
          if (e0.hard.some(h => LIST_CODES.includes(h)) && !e.hard.some(h => LIST_CODES.includes(h))) liftN++;
        }
      });
    });
  });
  eq(diff.slice(0, 6), [], "10/18: painting never removes a hard reason from a day he did not offer, and only lifts on one he did (" + diff.length + " differences of " + n + " checks)");
  ok(n > 600 && listN > 20 && liftN >= 1 && claimLiftN > 20 && recurN > 5, "10/18: the walk is not vacuous (" + n + " checks; " + listN + " non-offered checks where a list governs; " + liftN + " offered day(s) where the offer lifts a list; " + claimLiftN + " where a claim lifts one; " + recurN + " where the claim then meets his recurring whitelist)");
}

step("Prompt 14 P2: a claim is an offer made on the spot - opts.claim skips the exhaustive not-offered, every other rule stands");
const claimOk = R.eligibility(oc, "2026-11-09", P, BURCHETT, { claim: true });
okElig(claimOk, "P2: Burchett (exhaustive) may CLAIM Mon 11/9 primary - not offered, but a 2nd Monday is his recurring day");
lacks(claimOk.hard, "not-offered", "P2: the claim path skips not-offered");
hasSoft(claimOk, "outside-offers", "P2: ...and says it is outside his offers (the board shows the warning)");
blocked(R.eligibility(oc, "2026-11-09", P, BURCHETT), "not-offered", "P2: the same slot without the claim flag is not-offered");
const claimTue = R.eligibility(oc, "2026-11-10", P, BURCHETT, { claim: true });
blocked(claimTue, "not-recurring-available", "P2: a claim on Tue 11/10 primary fails his ordinary rules (2nd Tuesday is not on his recurring list)");
lacks(claimTue.hard, "not-offered", "P2: ...not-offered is not what blocks it");
okElig(R.eligibility(oc, "2026-11-17", B, BURCHETT, { claim: true }), "P2: a backup claim on Tue 11/17 passes (backup is open to everyone; 11/10 would be Fierce's derived backup)");
blocked(R.eligibility(oc, "2026-11-17", B, BURCHETT), "not-offered", "P2: ...and is not-offered without the claim flag");
okElig(R.eligibility(oc, "2026-11-12", P, ACTON, { claim: true }), "P2: preferred + claim = the ordinary preferred answer");
eq(R.eligibility(oc, "2026-11-12", P, ACTON, { claim: true }), R.eligibility(oc, "2026-11-12", P, ACTON), "P2: ...byte-identical (the flag only matters in exhaustive mode)");

step("Prompt 14 P2: empty periods = today's behaviour, byte for byte; an offer outside every period is exactly a dated availability row");
const novDays = []; for (let d = 1; d <= 30; d++) novDays.push("2026-11-" + (d < 10 ? "0" : "") + d);
const ALL6 = [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR];
const emptyPer = makeCtx({ schedule: {}, periods: [], offers: [] });
let same = 0;
ALL6.forEach(id => novDays.forEach(d => [P, B].forEach(role => { if (JSON.stringify(R.eligibility(emptyPer, d, role, id)) === JSON.stringify(R.eligibility(clean, d, role, id))) same++; else fail("P2: periods [] changed " + id + " " + d + " " + role); })));
eq(same, 360, "P2: 6 surgeons x 30 November days x 2 roles identical with periods: [] (the whole regression must pass unchanged)");
// offers without a period: Acton's November list as offers == the same dates as available rows (the seed has no Acton November rows since Y)
const ocNoPeriod = makeCtx({ schedule: {}, offers: p14List(ACTON, P14_ACT) });
const rowsAct = withRows([].concat(P14_ACT.primary.map(d => row(ACTON, "available", d, "primary")), P14_ACT.backup.map(d => row(ACTON, "available", d, "backup"))));
let sameRow = 0;
novDays.forEach(d => [P, B].forEach(role => { if (JSON.stringify(R.eligibility(ocNoPeriod, d, role, ACTON)) === JSON.stringify(R.eligibility(rowsAct, d, role, ACTON))) sameRow++; else fail("P2: offer-as-row differs on " + d + " " + role + ": " + JSON.stringify(R.eligibility(ocNoPeriod, d, role, ACTON)) + " vs " + JSON.stringify(R.eligibility(rowsAct, d, role, ACTON))); }));
eq(sameRow, 60, "P2: outside every period an offer is exactly a dated available row for its role (W), no bonus, no penalty");
eq([R.offerState(ocNoPeriod, "2026-11-02", ACTON), R.offeredOn(ocNoPeriod, "2026-11-02", P, ACTON)], [null, false], "P2: ...and it is not an 'offer' for the generator (no period)");
okElig(R.eligibility(ocNoPeriod, "2026-11-02", P, ACTON), "P2: (11/2 primary: eligible either way)");
lacksSoft(R.eligibility(ocNoPeriod, "2026-11-02", P, ACTON), "offered", "P2: no offered bonus without a period");

step("Prompt 14 P2: malformed inputs warn and fail closed - never a silent no-op, never a silent block");
const ocBadMode = p14Ctx({ periods: [Object.assign({}, P14_PERIOD, { offer_modes: { [BURCHETT]: "only-these" } })] });
ok(ocBadMode.warnings.some(w => /offer_modes\.s2 = "only-these"/.test(w) && /preferred/.test(w)), "P2: an unknown mode word warns and reads as preferred: " + JSON.stringify(ocBadMode.warnings));
eq(p14State(ocBadMode, "2026-11-10", BURCHETT).mode, "preferred", "P2: ...mode preferred");
lacks(R.eligibility(ocBadMode, "2026-11-10", P, BURCHETT).hard, "not-offered", "P2: ...so 11/10 is not not-offered (it is his ordinary not-recurring-available)");
hasSoft(R.eligibility(ocBadMode, "2026-11-11", P, BURCHETT), "offered", "P2: ...offered days still carry the bonus");
const ocBadOffer = p14Ctx({ offers: P14_OFFERS.concat([p14Offer("s9", "2026-11-10", "primary"), p14Offer(BURCHETT, "2026-11-10", "both"), p14Offer(BURCHETT, "11/12/2026", "primary")]) });
ok(ocBadOffer.warnings.some(w => /offers\[25\]/.test(w) && /unknown person "s9"/.test(w)), "P2: an offer for an unknown person is dropped with a warning: " + JSON.stringify(ocBadOffer.warnings));
ok(ocBadOffer.warnings.some(w => /offers\[26\]/.test(w) && /role_pref "both"/.test(w)), "P2: an unknown role_pref is dropped with a warning (fail closed - it never widens an exhaustive surgeon's days)");
ok(ocBadOffer.warnings.some(w => /offers\[27\]/.test(w) && /day "11\/12\/2026"/.test(w)), "P2: a non-ISO day is dropped with a warning");
blocked(R.eligibility(ocBadOffer, "2026-11-10", P, BURCHETT), "not-offered", "P2: ...the dropped 'both' row did not open 11/10 for him");
eq(ocBadOffer.warnings.length, 3, "P2: exactly three warnings");
const ocBadPeriod = p14Ctx({ periods: [P14_PERIOD, { id: "p2", label: "overlap", start_day: "2026-12-15", end_day: "2027-03-31", rules_only_ids: "[\"s4\"]", offer_modes: {} }, { id: "p3", start_day: "2027-05-01", end_day: "2027-04-01" }, { id: "p4", label: "no dates" }] });
ok(ocBadPeriod.warnings.some(w => /periods\[1\]/.test(w) && /overlaps/.test(w) && /2026-12-15/.test(w)), "P2: overlapping periods warn (the earlier period keeps the shared days): " + JSON.stringify(ocBadPeriod.warnings));
ok(ocBadPeriod.warnings.some(w => /periods\[2\]/.test(w) && /dropped/.test(w)), "P2: end before start -> dropped with a warning");
ok(ocBadPeriod.warnings.some(w => /periods\[3\]/.test(w) && /dropped/.test(w)), "P2: no dates -> dropped with a warning");
eq(p14State(ocBadPeriod, "2026-12-20", BURCHETT).key, "p14-test", "P2: a shared day belongs to the earlier period");
eq(p14State(ocBadPeriod, "2027-02-01", PHILIP), { key: "p2", status: "rules_only", mode: "preferred", roles: [] }, "P2: rules_only_ids given as a JSON string is parsed (PostgREST returns arrays; older callers may stringify)");
eq(ocBadPeriod.periods.length, 2, "P2: two periods survive");

// Fix stage (9/23 review): two offer rows for one person and day warn (the DB unique (person_id, day) prevents it
// live; a hand-built or duplicated input is the only way) - the roles are still OR-ed, never narrowed; and the
// share taper weight (weights.offerBonusOverShare, read by the generator only) defaults to 0.
step("Prompt 14 P2 (review): a duplicate offer row warns and merges; weights.offerBonusOverShare defaults to 0");
// (Tue 11/17: not on his list in either role and outside Fierce's derived backup week 11/9-15, so the merged backup offer is what makes it eligible)
const ocDup = p14Ctx({ offers: P14_OFFERS.concat([p14Offer(BURCHETT, "2026-11-17", "primary"), p14Offer(BURCHETT, "2026-11-17", "backup")]) });
eq(ocDup.warnings.length, 1, "P2: exactly one warning for the duplicated day: " + JSON.stringify(ocDup.warnings));
ok(/offers\[26\]/.test(ocDup.warnings[0] || "") && /duplicate/.test(ocDup.warnings[0] || "") && /s2 2026-11-17/.test(ocDup.warnings[0] || "") && /merged/.test(ocDup.warnings[0] || ""), "P2: the warning names the second row, the person and the day and says the roles were merged: " + ocDup.warnings[0]);
eq(ocDup.per[BURCHETT].offers["2026-11-17"], 3, "P2: the two rows OR into 'either' (mask 3)");
blocked(R.eligibility(oc, "2026-11-17", B, BURCHETT), "not-offered", "P2: (without the rows 11/17 backup is not-offered)");
okElig(R.eligibility(ocDup, "2026-11-17", B, BURCHETT), "P2: ...backup 11/17 is offered (merged)");
lacks(R.eligibility(ocDup, "2026-11-17", P, BURCHETT).hard, "not-offered", "P2: ...primary 11/17 is offered too (merged; his ordinary rules decide the rest)");
eq(p14State(ocDup, "2026-11-17", BURCHETT).roles, [P, B], "P2: ...offerState reads both roles");
eq(R.defaultWeights().offerBonusOverShare, 0, "P2: defaultWeights().offerBonusOverShare = 0 (the offered bonus stops at the share; 6 = the pre-review reading)");
eq(clean.weights.offerBonusOverShare, 0, "P2: ctx.weights carries offerBonusOverShare from the seed (0)");
eq(seed.groupRules.weights.offerBonusOverShare, 0, "P2: seed groupRules.weights.offerBonusOverShare = 0");

/* ------------------------------------------------ Prompt 23 (Faraz 9/30): Khan's new call preferences */
// Four generic keys (no if-Khan code), each pinned on Khan's seed data and, where it matters, on another surgeon:
//   B1 primaryContribution "weekdays", B2 standaloneFriday + noLoneWeekendDay, B3 weekendCap, B4 hardNeverWeekdaysNoticeDays.
step("Prompt 23 seed: Khan's 9/30 keys");
const SK = seed.surgeonRules[KHAN];
eq([SK.primaryContribution, SK.standaloneFriday, SK.noLoneWeekendDay, SK.hardNeverWeekdaysNoticeDays], ["weekdays", true, true, 56], "seed: Khan weekdays / standaloneFriday / noLoneWeekendDay / notice 56");
eq(SK.weekendCap, { perMonth: 2, countsEast: true, roles: ["primary"], weight: "strong" }, "seed: Khan weekendCap");
eq([SK.weekdays.allowed, SK.weekdays.autoOffer, SK.hardNeverWeekdays, SK.hardNeverWeekdaysRoles, SK.weekendStyle], [["Mon", "Wed"], true, ["Tue", "Thu"], ["primary"], "block"], "seed: unchanged - Mon/Wed allow-list + auto-offer, Tue/Thu primary, block style (his backup weekends)");
ok(!/main contribution/.test(SK.weekdays.note), "seed: the weekdays note no longer says weekends are his main contribution");
eq(clean.warnings, [], "the 9/30 keys build without a warning");
eq([clean.per[KHAN].contribution, clean.per[KHAN].standaloneFriday, clean.per[KHAN].noLoneWeekend, clean.per[KHAN].noticeDays], ["weekdays", true, true, 56], "ctx.per reads them");
eq(clean.per[KHAN].weekendCap, { perMonth: 2, countsEast: true, roles: ["primary"], days: ["Sat", "Sun"], weight: 10 }, "weekendCap normalized: days default Sat + Sun, weight strong = 10");
const IDS_P23 = [BURCHETT, ACTON, PHILIP, FIERCE, SARKAR];
IDS_P23.forEach(id => eq([clean.per[id].contribution, clean.per[id].standaloneFriday, clean.per[id].noLoneWeekend, clean.per[id].weekendCap, clean.per[id].noticeDays], [null, false, false, null, null], "nobody else carries a 9/30 key: " + id));

step("Prompt 23 B4: hardNeverWeekdays with notice - 56 days hard, 57 soft, from ctx.today");
eq(clean.today, SA.SEED_TEST_TODAY, "tests read the adapter's fixed today (never the clock)");
eq(R.defaultWeights().hardNeverBeyondNotice, 3, "defaultWeights().hardNeverBeyondNotice = 3 (= medium, cancels the weekday-primary bonus; the Setup weights editor lists every default key)");
const atToday = (today, extras) => makeCtx(Object.assign({ schedule: {}, today: today }, extras || {}));
// Tue 2027-01-12: 56 days after 2026-11-17, 57 after 2026-11-16. Thu 2027-01-14: 56 after 11/19, 57 after 11/18.
eq(R.rdDaysBetween("2026-11-17", "2027-01-12"), 56, "fixture arithmetic");
blocked(R.eligibility(atToday("2026-11-17"), "2027-01-12", P, KHAN), "hard-never-weekday:Tue", "Tue 56 days out: hard");
const tue57 = R.eligibility(atToday("2026-11-16"), "2027-01-12", P, KHAN);
okElig(tue57, "Tue 57 days out: allowed");
eq(tue57.soft.filter(s => s.reason.indexOf("hard-never") === 0), [{ reason: "hard-never-beyond-notice:Tue", weight: 3 }], "...with the soft hard-never-beyond-notice at weights.hardNeverBeyondNotice (3)");
lacks(tue57.hard, "weekday-not-allowed", "...and no weekday-not-allowed (Tue is in his hardNeverWeekdays, never on the allow-list check)");
blocked(R.eligibility(atToday("2026-11-19"), "2027-01-14", P, KHAN), "hard-never-weekday:Thu", "Thu 56 days out: hard");
hasSoft(R.eligibility(atToday("2026-11-18"), "2027-01-14", P, KHAN), "hard-never-beyond-notice:Thu", "Thu 57 days out: soft");
blocked(R.eligibility(atToday("2027-02-01"), "2027-01-12", P, KHAN), "hard-never-weekday:Tue", "a date already past (negative days out) is inside the notice: hard");
blocked(R.eligibility(atToday("2027-01-12"), "2027-01-12", P, KHAN), "hard-never-weekday:Tue", "the day itself (0 days out): hard");
// Prompt 23 review (10/1): a slot he already HOLDS is a fact as far as the notice goes - Tue 3/2/2027, placed beyond the
// notice (99 days after the 11/23 generation day), checked again on 2/1/2027 (29 days out): ok with the soft term, never
// the hard reason (fill-open-only fixedViolations, the publish preflight and the day editor's holder read it this way)
eq(R.rdDaysBetween("2027-02-01", "2027-03-02"), 29, "fixture arithmetic (holder)");
const heldTue = (sched, today) => makeCtx({ schedule: sched, today: today });
const hTue = R.eligibility(heldTue({ "2027-03-02": { primary: KHAN } }, "2027-02-01"), "2027-03-02", P, KHAN);
okElig(hTue, "his own Tue 3/2 checked 29 days out: still eligible (the held slot is a fact)");
eq(hTue.soft.filter(s => s.reason.indexOf("hard-never") === 0), [{ reason: "hard-never-beyond-notice:Tue", weight: 3 }], "...with the soft hard-never-beyond-notice:Tue at 3, as when it was placed");
lacks(hTue.hard, "hard-never-weekday", "...and no hard reason");
blocked(R.eligibility(atToday("2027-02-01"), "2027-03-02", P, KHAN), "hard-never-weekday:Tue", "the same date as a NEW placement (open slot) 29 days out: hard");
blocked(R.eligibility(heldTue({ "2027-03-02": { primary: BURCHETT } }, "2027-02-01"), "2027-03-02", P, KHAN), "hard-never-weekday:Tue", "...and on someone else's slot (a trade / an editor pick): hard");
blocked(R.eligibility(heldTue({ "2027-03-02": { primary: BURCHETT } }, "2027-02-01"), "2027-03-02", P, KHAN, { claim: true }), "hard-never-weekday:Tue", "...the claim flag changes nothing (a claim is a new placement)");
blocked(R.eligibility(heldTue({ "2027-03-02": { primary: null, backup: KHAN } }, "2027-02-01"), "2027-03-02", P, KHAN), "hard-never-weekday:Tue", "...holding the BACKUP of the day is not holding the primary");
const hLock = R.eligibility(heldTue({ "2027-03-02": { primary: KHAN, primaryLocked: true } }, "2027-02-01"), "2027-03-02", P, KHAN);
ok(hLock.ok && hLock.lockHolder && hLock.conflicts.length === 0 && hLock.soft.some(s => s.reason === "hard-never-beyond-notice:Tue"), "a LOCKED held Tue inside the notice: no conflict, the soft term: " + JSON.stringify(hLock));
const hW0 = R.eligibility(makeCtx({ schedule: { "2027-03-02": { primary: KHAN } }, groupRules: grN0Held(), today: "2027-02-01" }), "2027-03-02", P, KHAN);
okElig(hW0, "weights.hardNeverBeyondNotice 0: the held slot is still eligible"); lacksSoft(hW0, "hard-never", "...with no soft");
blocked(R.eligibility(makeCtx({ schedule: { "2026-11-03": { primary: ACTON } } }), "2026-11-03", P, ACTON), "hard-never-weekday:Tue", "no notice key (Acton): a held Tuesday stays hard - the holder reading belongs to the notice only");
function grN0Held() { return Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { hardNeverBeyondNotice: 0 }) }); }
// Review 2 (10/1): "held" is read on the STANDING schedule (ctx.heldSchedule: a snapshot of input.heldSchedule, else of
// input.schedule as given) - never on ctx.schedule, which may be a preview, a draft or the generator's working copy.
{
  const TUEH = "2027-03-02", T0 = "2027-02-01";
  const kRow = () => ({ primary: KHAN, backup: null, primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null });
  const hsDefault = makeCtx({ schedule: { [TUEH]: kRow() }, today: T0 });
  eq(hsDefault.heldSchedule[TUEH], { primary: KHAN, backup: null }, "buildContext: no input.heldSchedule -> ctx.heldSchedule snapshots input.schedule's holders");
  ok(hsDefault.heldSchedule !== hsDefault.schedule && hsDefault.heldSchedule[TUEH] !== hsDefault.schedule[TUEH], "...as a copy (never the schedule object or its rows)");
  // a preview's own NEW row: on ctx.schedule (the final map) but not on the standing rows -> measured from today: hard
  blocked(R.eligibility(makeCtx({ schedule: { [TUEH]: kRow() }, heldSchedule: {}, today: T0 }), TUEH, P, KHAN), "hard-never-weekday:Tue", "a preview row new against the standing rows (heldSchedule {}) 29 days out: hard");
  const hsLive = makeCtx({ schedule: { [TUEH]: kRow() }, heldSchedule: { [TUEH]: kRow() }, today: T0 });
  okElig(R.eligibility(hsLive, TUEH, P, KHAN), "...the same row unchanged from the standing rows: eligible");
  hasSoft(R.eligibility(hsLive, TUEH, P, KHAN), "hard-never-beyond-notice:Tue", "...with the soft term (a held slot is a fact)");
  // the day editor's reading: the draft switched the slot to Burchett, the SAVED holder is Khan -> putting him back is no new placement
  const hsDraft = makeCtx({ schedule: { [TUEH]: Object.assign(kRow(), { primary: BURCHETT }) }, heldSchedule: { [TUEH]: kRow() }, today: T0 });
  okElig(R.eligibility(hsDraft, TUEH, P, KHAN), "the saved holder judged on a draft that moved him off: eligible (the standing holder)");
  hasSoft(R.eligibility(hsDraft, TUEH, P, KHAN), "hard-never-beyond-notice:Tue", "...with the soft term");
  blocked(R.eligibility(makeCtx({ schedule: { [TUEH]: kRow() }, heldSchedule: { [TUEH]: Object.assign(kRow(), { primary: BURCHETT }) }, today: T0 }), TUEH, P, KHAN), "hard-never-weekday:Tue", "...and a draft pick of Khan over Burchett's saved slot: hard (the Override panel)");
  // the snapshot is taken at build time: an in-place write to ctx.schedule (the generator's working copy, a caller's edit) never makes a row held
  const hsMut = makeCtx({ schedule: {}, today: T0 });
  hsMut.schedule[TUEH] = kRow();
  blocked(R.eligibility(hsMut, TUEH, P, KHAN), "hard-never-weekday:Tue", "a row written into ctx.schedule after the build is not held: hard");
  const srcSched = { [TUEH]: kRow() }, hsCopy = makeCtx({ schedule: srcSched, today: T0 });
  srcSched[TUEH].primary = BURCHETT;
  eq(hsCopy.heldSchedule[TUEH].primary, KHAN, "...and a later edit of the input rows does not move the snapshot");
  const hsBad = makeCtx({ schedule: { [TUEH]: kRow() }, heldSchedule: [TUEH], today: T0 });
  ok(hsBad.warnings.some(w => /heldSchedule is not a/.test(w)), "a malformed heldSchedule warns: " + JSON.stringify(hsBad.warnings));
  blocked(R.eligibility(hsBad, TUEH, P, KHAN), "hard-never-weekday:Tue", "...and nothing is held (the conservative reading)");
  eq(clone(R.heldSnapshot({ "2027-03-02": { primary: KHAN }, "2027-03-03": { primary: null, backup: null }, x: null })), { "2027-03-02": { primary: KHAN, backup: null } }, "rules.heldSnapshot keeps the holders of the rows that have one");
  // generate(): the run's held reading is the schedule it STARTS from. Tue 1/5/2027, today 12/1/2026 (35 days out); the
  // input row is an UNLOCKED Khan primary (published / generated); everyone else carries a primary-scoped unavailable row.
  // Default mode clears the row first, so Khan there is a NEW placement (hard - the slot stays open, his reason the OR-day
  // rule, and a placement bug there would read as a hard violation in genEvaluate); fill-open-only keeps the row as a
  // standing fact (soft - no fixed violation). A spy on rules.eligibility records what the run's ctx.heldSchedule said.
  const TUEG = "2027-01-05", TG = "2026-12-01";
  eq(R.rdDaysBetween(TG, TUEG), 35, "fixture arithmetic (generator held reading)");
  const rowsG = [BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].map(id => ({ person_id: id, kind: "unavailable", role: P, start_date: TUEG, end_date: TUEG }));
  const inG = SA.seedToContextInput(seed, { eastDerived: DERIVED, eastFeedCoverage: EAST_COVER, eastBusyDays: {}, today: TG, schedule: { [TUEG]: Object.assign(kRow(), { backup: BURCHETT }) } });
  inG.availabilityRows = inG.availabilityRows.concat(rowsG);
  const cG = R.buildContext(inG), heldBefore = cG.heldSchedule;
  const seen = { generate: [], fill: [] }; let mode = null;
  const realElig = R.eligibility;
  R.eligibility = function (c, d, role, id) { if (mode && d === TUEG && role === P && id === KHAN) seen[mode].push(!!(c.heldSchedule && c.heldSchedule[d] && c.heldSchedule[d].primary === KHAN)); return realElig.apply(this, arguments); };
  let outG, outF;
  try {
    mode = "generate"; outG = G.generate(cG, "2027-01-04", "2027-01-10", { seed: 1, bestOf: 1 });
    mode = "fill"; outF = G.generate(cG, "2027-01-04", "2027-01-10", { seed: 1, bestOf: 1, fillOpenOnly: true });
  } finally { R.eligibility = realElig; mode = null; }
  ok(seen.generate.length > 0 && seen.generate.every(x => x === false), "generate (default mode): the cleared unlocked Khan Tue is never held inside the run: " + JSON.stringify(seen.generate));
  eq(outG.schedule[TUEG].primary, null, "...so he is not put back on it inside the notice (the slot stays open)");
  eq((outG.diagnostics.uncovered.find(u => u.day === TUEG && u.role === P) || { reasons: {} }).reasons[KHAN], ["hard-never-weekday:Tue"], "...his reason: the OR-day rule (a new placement)");
  ok(seen.fill.length > 0 && seen.fill.every(x => x === true), "fill-open-only: the kept row is held inside the run: " + JSON.stringify(seen.fill));
  eq([outF.schedule[TUEG].primary, outF.diagnostics.hardViolations, outF.diagnostics.fixedViolations.filter(v => v.day === TUEG && v.role === P)], [KHAN, [], []], "...kept, no hard violation, no fixed violation (the soft term)");
  ok(cG.heldSchedule === heldBefore && cG.heldSchedule[TUEG].primary === KHAN, "generate() restores the caller's held snapshot after the run");
}
okElig(R.eligibility(atToday("2026-11-17"), "2027-01-12", B, KHAN), "backup was never restricted (hardNeverWeekdaysRoles primary)");
lacksSoft(R.eligibility(atToday("2026-11-16"), "2027-01-12", B, KHAN), "hard-never-beyond-notice", "no soft on a backup either");
// his own dated row lifts the rule entirely (W) - inside the notice AND beyond it (no soft either)
const rowTue = (today) => withRows([row(KHAN, "available", "2027-01-12", "primary")], { today: today });
okElig(R.eligibility(rowTue("2026-11-17"), "2027-01-12", P, KHAN), "a dated row of his lifts the hard rule inside the notice (W, unchanged)");
lacksSoft(R.eligibility(rowTue("2026-11-16"), "2027-01-12", P, KHAN), "hard-never-beyond-notice", "...and beyond it there is no soft either (his own date)");
// Mon/Wed fill first: beyond the notice a Tue/Thu soft sum is above his Mon/Wed one (auto-offer +1 < beyond-notice +3; the
// weekday bonus -3 on both: Mon/Wed net -2, a far Tue/Thu net 0 - allowed, never preferred over a colleague at 0)
const ssum = r => r.soft.reduce((a, s) => a + s.weight, 0);
const far = atToday("2026-11-01");
ok(ssum(R.eligibility(far, "2027-01-11", P, KHAN)) < ssum(R.eligibility(far, "2027-01-12", P, KHAN)) && ssum(R.eligibility(far, "2027-01-13", P, KHAN)) < ssum(R.eligibility(far, "2027-01-14", P, KHAN)), "beyond the notice Mon/Wed still score better than Tue/Thu (Mon/Wed fill first)");
// generic: the key on Acton (Tuesday primary) with 10 days; 0 switches the soft off; malformed values warn and keep the rule hard
const srN = clone(SA.seedToSurgeonRules(seed)); srN[ACTON].hardNeverWeekdaysNoticeDays = 10;
const nCtx = makeCtx({ schedule: {}, surgeonRules: srN, today: "2027-01-01" });
blocked(R.eligibility(nCtx, "2027-01-05", P, ACTON), "hard-never-weekday:Tue", "the key on Acton: a Tuesday 4 days out is hard");
hasSoft(R.eligibility(nCtx, "2027-01-12", P, ACTON), "hard-never-beyond-notice:Tue", "...a Tuesday 11 days out is the soft");
const grN0 = Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { hardNeverBeyondNotice: 0 }) });
const n0 = R.eligibility(makeCtx({ schedule: {}, groupRules: grN0, today: "2026-11-16" }), "2027-01-12", P, KHAN);
okElig(n0, "weights.hardNeverBeyondNotice 0: still allowed beyond the notice"); lacksSoft(n0, "hard-never-beyond-notice", "...with no soft");
[["56", "a string"], [-1, "negative"], [2.5, "not whole"]].forEach(([v, why]) => {
  const srBad = clone(SA.seedToSurgeonRules(seed)); srBad[KHAN].hardNeverWeekdaysNoticeDays = v;
  const bc = makeCtx({ schedule: {}, surgeonRules: srBad, today: "2026-11-01" });
  eq(bc.warnings.filter(w => /hardNeverWeekdaysNoticeDays/.test(w)).length, 1, "a malformed notice (" + why + ") warns once");
  blocked(R.eligibility(bc, "2027-01-12", P, KHAN), "hard-never-weekday:Tue", "...and the rule stays hard on every date (" + why + ")");
});
// today: input.today wins; absent = the Central date at build time; a malformed value warns and falls back
ok(/^\d{4}-\d{2}-\d{2}$/.test(R.buildContext({ roster: [] }).today), "no input.today: ctx.today is the Central date (YYYY-MM-DD)");
const badToday = R.buildContext({ roster: [], today: "2026-02-30" });
ok(badToday.warnings.some(w => /today "2026-02-30"/.test(w)) && /^\d{4}-\d{2}-\d{2}$/.test(badToday.today) && badToday.today !== "2026-02-30", "a malformed today warns and reads the Central date");

step("Prompt 23 B1: primaryContribution weekdays - Mon-Thu or a standalone Friday");
const WCW = clean.weights.weekendContribution;
const wdOf = (r) => r.soft.filter(s => s.reason === "weekday-primary");
["2027-01-11", "2027-01-13"].forEach(d => eq(wdOf(R.eligibility(clean, d, P, KHAN)), [{ reason: "weekday-primary", weight: -WCW }], "Mon/Wed primary " + d + ": weekday-primary -" + WCW));
eq(wdOf(R.eligibility(atToday("2026-11-01"), "2027-01-12", P, KHAN)), [{ reason: "weekday-primary", weight: -WCW }], "a Tuesday beyond the notice is a weekday too");
eq(wdOf(R.eligibility(clean, "2027-01-22", P, KHAN)), [{ reason: "weekday-primary", weight: -WCW }], "a standalone Friday (Sat/Sun not his): weekday-primary");
eq(wdOf(R.eligibility(clean, "2027-01-22", P, KHAN, { assume: [{ date: "2027-01-23", role: P }, { date: "2027-01-24", role: P }] })), [], "a Friday of his Fri-Sun block: none (no weekend-block bonus either)");
lacksSoft(R.eligibility(clean, "2027-01-22", P, KHAN, { assume: [{ date: "2027-01-23", role: P }, { date: "2027-01-24", role: P }], asBlockMember: true }), "weekend-primary", "no weekend-primary in weekdays mode");
eq(wdOf(R.eligibility(clean, "2027-01-23", P, KHAN, { assume: [{ date: "2027-01-24", role: P }] })), [], "Saturday: never");
["2027-01-11", "2027-01-22", "2027-01-23"].forEach(d => { lacksSoft(R.eligibility(clean, d, B, KHAN), "weekday-primary", "backup " + d + ": no term"); lacksSoft(R.eligibility(clean, d, B, KHAN), "weekend-backup", "backup " + d + ": no weekend-backup in weekdays mode"); });
lacksSoft(R.eligibility(clean, "2026-12-31", P, KHAN), "weekday-primary", "New Year's Eve (a holiday-unit Thursday): no term");
lacksSoft(R.eligibility(clean, "2027-01-22", P, KHAN, { skipPatternSoft: true }), "weekday-primary", "skipPatternSoft drops it (weekendUnitPatterns carries the unit-level term)");
const grW0 = Object.assign(clone(seed.groupRules), { weights: Object.assign({}, seed.groupRules.weights, { weekendContribution: 0 }) });
lacksSoft(R.eligibility(makeCtx({ schedule: {}, groupRules: grW0 }), "2027-01-11", P, KHAN), "weekday-primary", "weekendContribution 0 switches it off");
const srBadC = clone(SA.seedToSurgeonRules(seed)); srBadC[KHAN].primaryContribution = "weekday";
ok(makeCtx({ schedule: {}, surgeonRules: srBadC }).warnings.some(w => /primaryContribution = "weekday"/.test(w) && /"weekends" or "weekdays"/.test(w)), "an unknown value warns, naming both known values");
// generic: on Philip (block style, no standaloneFriday) a weekday primary of his earns it
const srWdPh = clone(SA.seedToSurgeonRules(seed)); srWdPh[PHILIP].primaryContribution = "weekdays";
eq(wdOf(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srWdPh }), "2026-11-10", P, PHILIP)), [{ reason: "weekday-primary", weight: -WCW }], "the key on Philip: his Tuesday 11/10 (listed week) earns it");

step("Prompt 23 B2: standalone Friday, the 'friday' weekend pattern, never a lone Saturday or Sunday");
const wp23 = R.weekendUnitPatterns(clean, "2027-01-22");
const fridays = wp23.filter(p => p.kind === "friday");
ok(fridays.some(p => p.members.fri === KHAN && p.members.sat !== KHAN && p.members.sat === p.members.sun), "Khan alone on the Friday + someone else's Sat+Sun block (the Sat-Sun forms its own unit)");
ok(fridays.some(p => p.members.fri !== KHAN && p.members.sat === KHAN && p.members.sun === KHAN), "someone else's Friday + Khan's Sat+Sun pair");
ok(fridays.some(p => p.members.fri === KHAN && p.members.sat !== p.members.sun), "Khan's Friday + two daily days for the Sat-Sun");
ok(!fridays.some(p => p.members.fri !== KHAN && p.members.sat !== KHAN && p.members.sun !== KHAN), "a 'friday' pattern always involves the key holder");
ok(fridays.every(p => p.surgeons.length === new Set(p.surgeons).size && p.surgeons.indexOf(p.members.fri) === 0), "the Friday holder holds nothing else of the weekend");
ok(!wp23.some(p => (p.members.sat === KHAN) !== (p.members.sun === KHAN)), "no pattern has Khan on a lone Saturday or a lone Sunday (noLoneWeekendDay)");
ok(!wp23.some(p => p.kind === "split" && p.surgeons.indexOf(KHAN) >= 0), "no split with Khan (Fri+Sun or a lone Saturday)");
ok(!wp23.some(p => p.kind === "daily" && p.members.fri === KHAN && p.members.sat !== KHAN && p.members.sun !== KHAN), "the daily enumeration skips the shapes the 'friday' kind covers (Khan's Friday)");
ok(!wp23.some(p => p.kind === "daily" && p.members.sat === KHAN && p.members.sun === KHAN), "...and Khan's Sat+Sun pair beside another Friday");
ok(wp23.some(p => p.kind === "block" && p.members.fri === KHAN && p.members.sat === KHAN), "his Fri-Sun block is still offered");
// arithmetic: Khan's Friday = his solo soft sum + 0 (key holder) - the weekday bonus; the Sat-Sun block = the holder's two days + mismatch rule
const fp = (f, s, u) => fridays.find(p => p.members.fri === f && p.members.sat === s && p.members.sun === u);
const soloS = (d, id) => ssum(R.eligibility(clean, d, P, id, { skipPatternSoft: true }));
const pairS = (id) => ssum(R.eligibility(clean, "2027-01-23", P, id, { assume: [{ date: "2027-01-24", role: P }], skipPatternSoft: true })) + ssum(R.eligibility(clean, "2027-01-24", P, id, { assume: [{ date: "2027-01-23", role: P }], skipPatternSoft: true }));
eq(fp(KHAN, PHILIP, PHILIP), undefined, "Philip cannot take 1/23-24 (outside his listed weeks) - no such pattern");
eq(fp(KHAN, BURCHETT, BURCHETT).penalty, soloS("2027-01-22", KHAN) - WCW + pairS(BURCHETT) + 3, "Khan Fri + Burchett Sat+Sun: Khan's soft - " + WCW + " + Burchett's two days + 3 (a split-style block of two)");
eq(fp(KHAN, FIERCE, FIERCE), undefined, "Fierce never takes a Sat+Sun pair (weekend-block-only needs the full block)");
eq(fp(BURCHETT, KHAN, KHAN).penalty, soloS("2027-01-22", BURCHETT) + 3 + pairS(KHAN), "Burchett Fri + Khan Sat+Sun: Burchett's Friday mismatch 3 (split style) + Khan's pair, no mismatch for the key holder");
// Prompt 23 review (10/1): a BLOCK-style holder's Sat+Sun pair pays the mismatch too (it used to be free in the unit choice
// while per-day eligibility charged pattern-mismatch:block and genStyleMismatch flagged him - every 'friday' weekend of the
// 10/1 preview was Khan Fri + Philip Sat/Sun with a mismatch the choice never paid). Weekend 1/29/2027 (Philip's listed week).
const fpP = R.weekendUnitPatterns(clean, "2027-01-29").find(p => p.kind === "friday" && p.members.fri === KHAN && p.members.sat === PHILIP && p.members.sun === PHILIP);
const pairOf = (id, sat) => ssum(R.eligibility(clean, sat, P, id, { assume: [{ date: R.rdAddDays(sat, 1), role: P }], skipPatternSoft: true })) + ssum(R.eligibility(clean, R.rdAddDays(sat, 1), P, id, { assume: [{ date: sat, role: P }], skipPatternSoft: true }));
eq(clean.per[PHILIP].weekendStyle, "block", "fixture: Philip is block style");
eq(fpP.penalty, soloS("2027-01-29", KHAN) - WCW + pairOf(PHILIP, "2027-01-30") + 3, "Khan Fri + Philip Sat+Sun: Khan's soft - " + WCW + " + Philip's two days + 3 (a block-style holder's block of two is a mismatch)");
const asgP = makeCtx({ schedule: { "2027-01-29": { primary: KHAN }, "2027-01-30": { primary: PHILIP }, "2027-01-31": { primary: PHILIP } } });
["2027-01-30", "2027-01-31"].forEach(d => eq(R.eligibility(asgP, d, P, PHILIP).soft.filter(s => s.reason.indexOf("pattern-mismatch") === 0), [{ reason: "pattern-mismatch:block", weight: 3 }], "...per-day eligibility charges Philip's " + d + " the same mismatch"));
eq(G.genStyleMismatch({ ctx: asgP }, { present: ["2027-01-29", "2027-01-30", "2027-01-31"] }, P, { fri: KHAN, sat: PHILIP, sun: PHILIP }), [PHILIP], "...and genStyleMismatch flags Philip (not Khan, whose lone Friday is his shape) for the same assignment");
const asgP3 = makeCtx({ schedule: { "2027-01-29": { primary: PHILIP }, "2027-01-30": { primary: PHILIP }, "2027-01-31": { primary: PHILIP } } });
eq(G.genStyleMismatch({ ctx: asgP3 }, { present: ["2027-01-29", "2027-01-30", "2027-01-31"] }, P, { fri: PHILIP, sat: PHILIP, sun: PHILIP }), [], "control: Philip's full Fri-Sun block is no mismatch");
eq(fp(SARKAR, KHAN, KHAN), undefined, "1/22 is outside Sarkar's windows");
// per-day shape softs agree with the unit view
lacksSoft(R.eligibility(clean, "2027-01-22", P, KHAN), "pattern-mismatch", "a Friday alone: no mismatch for the key holder");
eq(R.eligibility(clean, "2027-01-22", P, KHAN, { assume: [{ date: "2027-01-24", role: P }] }).soft.filter(s => s.reason.indexOf("pattern-mismatch") === 0), [{ reason: "pattern-mismatch:standalone-friday", weight: 3 }], "Fri + Sun is no shape of his: mismatch");
lacksSoft(R.eligibility(clean, "2027-01-23", P, KHAN, { assume: [{ date: "2027-01-24", role: P }] }), "pattern-mismatch", "Sat + Sun: no mismatch");
hasSoft(R.eligibility(clean, "2027-01-23", B, KHAN), "pattern-mismatch:block", "backup weekends keep his block style (a lone backup Saturday mismatches)");
// lone-weekend-day: hard, primary only, exempt where a holiday unit cuts the weekend, lifted by his own dated row, a lock is a fact
blocked(R.eligibility(clean, "2027-01-23", P, KHAN), "lone-weekend-day:Sat", "a lone Saturday");
blocked(R.eligibility(clean, "2027-01-24", P, KHAN, { assume: [{ date: "2027-01-22", role: P }] }), "lone-weekend-day:Sun", "Fri + Sun leaves the Sunday lone");
okElig(R.eligibility(clean, "2027-01-23", B, KHAN), "backup: no pair rule");
okElig(R.eligibility(makeCtx({ schedule: { "2027-01-24": { primary: KHAN } } }), "2027-01-23", P, KHAN), "Saturday with his Sunday on the schedule");
okElig(R.eligibility(clean, "2027-12-26", P, KHAN), "Sun 12/26/2027: its Saturday is the Christmas unit - a cut weekend, no pair rule");
okElig(R.eligibility(withRows([row(KHAN, "available", "2027-01-23", "primary")]), "2027-01-23", P, KHAN), "his own dated row for the Saturday lifts it (W)");
const lockSat = R.eligibility(makeCtx({ schedule: { "2027-01-23": { primary: KHAN, primaryLocked: true } } }), "2027-01-23", P, KHAN);
ok(lockSat.ok && lockSat.lockHolder && lockSat.conflicts.indexOf("lone-weekend-day:Sat") >= 0, "a locked lone Saturday stays (lockHolder) with the rule in conflicts");
// generic + switchable: without the keys nothing of this exists; the keys on Philip work the same
const srNoSf = clone(SA.seedToSurgeonRules(seed)); delete srNoSf[KHAN].standaloneFriday; delete srNoSf[KHAN].noLoneWeekendDay;
const noSfCtx = makeCtx({ schedule: {}, surgeonRules: srNoSf });
eq(R.weekendUnitPatterns(noSfCtx, "2027-01-22").filter(p => p.kind === "friday").length, 0, "no standaloneFriday on the roster: no 'friday' pattern at all");
okElig(R.eligibility(noSfCtx, "2027-01-23", P, KHAN), "no noLoneWeekendDay: a lone Saturday is eligible (soft mismatch only)");
eq(R.weekendUnitPatterns(noSfCtx, "2027-01-22", "backup").map(p => p.kind + JSON.stringify(p.members) + p.penalty), R.weekendUnitPatterns(clean, "2027-01-22", "backup").map(p => p.kind + JSON.stringify(p.members) + p.penalty), "backup enumeration is untouched by the two keys");
const srSfPh = clone(srNoSf); srSfPh[PHILIP].standaloneFriday = true; srSfPh[PHILIP].noLoneWeekendDay = true;
const sfPh = makeCtx({ schedule: {}, surgeonRules: srSfPh });
blocked(R.eligibility(sfPh, "2026-11-14", P, PHILIP), "lone-weekend-day:Sat", "the keys on Philip: a lone Saturday of his listed week is hard");
ok(R.weekendUnitPatterns(sfPh, "2026-11-13").some(p => p.kind === "friday" && p.members.fri === PHILIP), "...and his Friday alone is a 'friday' pattern");
["yes", 1].forEach(v => { const sb = clone(SA.seedToSurgeonRules(seed)); sb[KHAN].standaloneFriday = v; ok(makeCtx({ schedule: {}, surgeonRules: sb }).warnings.some(w => /standaloneFriday/.test(w)), "a non-boolean standaloneFriday (" + JSON.stringify(v) + ") warns"); });
ok(R.HARD_REASONS.indexOf("lone-weekend-day:") >= 0, "lone-weekend-day: is in the hard vocabulary");

step("Prompt 23 B3: weekendCap - at most 2 weekends a month across DSG and Silvis (soft)");
const capOf = (r) => r.soft.filter(s => s.reason.indexOf("weekend-cap:") === 0);
const PAIR = (sat) => [{ date: R.rdAddDays(sat, 1), role: P }];
// a month where DSG alone reaches 2 weekends: East-busy Sat 1/9 and Sun 1/17 (January 2027)
const dsg2 = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-01-09", "2027-01-17"] } });
eq(R.weekendCapCounts(dsg2, KHAN, "2027-01").weekends.map(w => w.saturday + (w.east ? "E" : "") + (w.silvis ? "S" : "")), ["2027-01-09E", "2027-01-16E"], "weekendCapCounts: the two DSG weekends of January (a weekend by its Saturday)");
eq(capOf(R.eligibility(dsg2, "2027-01-23", P, KHAN, { assume: PAIR("2027-01-23") })), [{ reason: "weekend-cap:2", weight: 10 }], "a third (Silvis) weekend: weekend-cap:2 at strong 10 x 1 over");
eq(capOf(R.eligibility(dsg2, "2027-01-24", P, KHAN, { assume: [{ date: "2027-01-23", role: P }] })), [], "...once per weekend - on the Saturday, not again on the Sunday");
okElig(R.eligibility(dsg2, "2027-01-23", P, KHAN, { assume: PAIR("2027-01-23") }), "the cap is soft: still eligible");
const dsg2two = makeCtx({ schedule: { "2027-01-02": { primary: KHAN }, "2027-01-03": { primary: KHAN } }, eastBusyDays: { [KHAN]: ["2027-01-09", "2027-01-17"] } });
// Prompt 23 review (10/1): pin moved deliberately from 20 (10 x 2 over) - a candidate pays what adding it costs, one more
// weekend over = 10; the old escalating reading summed past "10 per weekend over" on a finished schedule
eq(capOf(R.eligibility(dsg2two, "2027-01-23", P, KHAN, { assume: PAIR("2027-01-23") })), [{ reason: "weekend-cap:2", weight: 10 }], "a fourth weekend (one Silvis weekend already held): one more weekend over - 10");
eq(capOf(R.eligibility(makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-01-09"] } }), "2027-01-23", P, KHAN, { assume: PAIR("2027-01-23") })), [], "DSG 1 + this = 2: at the cap, no term");
// the placement adds nothing when the East data already count the weekend (generic reading, shown without the pair rule)
const srCapNL = clone(SA.seedToSurgeonRules(seed)); delete srCapNL[KHAN].noLoneWeekendDay;
const dsg3 = makeCtx({ schedule: {}, surgeonRules: srCapNL, eastBusyDays: { [KHAN]: ["2027-01-09", "2027-01-17", "2027-01-23"] } });
eq(capOf(R.eligibility(dsg3, "2027-01-24", P, KHAN)), [], "Silvis Sunday on a weekend whose Saturday is DSG: the weekend already counts - no term although the month counts 3");
// Silvis backup does not count (roles ["primary"]); a backup placement never carries the term
const bkCap = makeCtx({ schedule: { "2027-01-02": { backup: KHAN }, "2027-01-03": { backup: KHAN }, "2027-01-30": { backup: KHAN } }, eastBusyDays: { [KHAN]: ["2027-01-09", "2027-01-17"] } });
eq(R.weekendCapCounts(bkCap, KHAN, "2027-01").weekends.length, 2, "his Silvis backup weekends do not count");
eq(capOf(R.eligibility(bkCap, "2027-01-23", B, KHAN)), [], "a backup placement carries no weekend-cap term");
// a standalone Friday does not count (days Sat + Sun - Cowork's reading of 'M-F'); an East-busy Friday alone does not either
eq(capOf(R.eligibility(dsg2, "2027-01-22", P, KHAN)), [], "a standalone Friday in a month with 2 DSG weekends: no term (a weekday)");
const friE = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-01-08", "2027-01-15", "2027-01-22"] } });
eq(R.weekendCapCounts(friE, KHAN, "2027-01").weekends, [], "East-busy Fridays alone count no weekend");
eq(capOf(R.eligibility(friE, "2027-01-30", P, KHAN, { assume: PAIR("2027-01-30") })), [], "...so a Silvis weekend that month is the first");
// a weekend whose Saturday and Sunday fall in different months counts in its SATURDAY's month (Sat 7/31/2027 - Sun 8/1)
const splitM = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-07-11", "2027-07-18", "2027-08-01"] } });
eq(R.weekendCapCounts(splitM, KHAN, "2027-07").weekends.map(w => w.saturday), ["2027-07-10", "2027-07-17", "2027-07-31"], "East Sunday 8/1 counts the weekend of Saturday 7/31 - in July");
eq(R.weekendCapCounts(splitM, KHAN, "2027-08").weekends, [], "...and not in August");
eq(capOf(R.eligibility(splitM, "2027-07-24", P, KHAN, { assume: PAIR("2027-07-24") })), [{ reason: "weekend-cap:2", weight: 10 }], "July: 3 East weekends + this = 4 -> the placement adds one weekend over: 10 (review 10/1: was 10 x 2)");
eq(capOf(R.eligibility(splitM, "2027-08-07", P, KHAN, { assume: PAIR("2027-08-07") })), [], "August: the first weekend - no term");
// Prompt 23 review (10/1): a placement ON the split weekend itself (rules.js reads its month from the Saturday)
const jul2 = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-07-10", "2027-07-17"] } });
eq(capOf(R.eligibility(jul2, "2027-07-31", P, KHAN, { assume: PAIR("2027-07-31") })), [{ reason: "weekend-cap:2", weight: 10 }], "split weekend Sat 7/31 - Sun 8/1 is July's third weekend");
const aug3 = makeCtx({ schedule: {}, eastBusyDays: { [KHAN]: ["2027-08-07", "2027-08-14", "2027-08-21"] } });
eq(capOf(R.eligibility(aug3, "2027-07-31", P, KHAN, { assume: PAIR("2027-07-31") })), [], "...and never August's: three August DSG weekends add no term");
// ...and when the carrier is the SUNDAY 8/1 itself (shown without the pair rule, srCapNL): still July's weekend, never August's
eq(capOf(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srCapNL, eastBusyDays: { [KHAN]: ["2027-07-10", "2027-07-17"] } }), "2027-08-01", P, KHAN)), [{ reason: "weekend-cap:2", weight: 10 }], "a Silvis Sunday 8/1 alone counts in July (its Saturday's month)");
eq(capOf(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srCapNL, eastBusyDays: { [KHAN]: ["2027-08-07", "2027-08-14", "2027-08-21"] } }), "2027-08-01", P, KHAN)), [], "...so three August DSG weekends add no term to it");
// Prompt 23 review (10/1): 10 per weekend over, read over a FINISHED schedule - the terms of every day he holds add up to
// 10 x (count - 2): the weekends past the cap are the latest ones, East weekends first and his locked weekends next
// (February 2027: Saturdays 2/6, 2/13, 2/20, 2/27). A candidate pays what adding it costs, wherever it falls in the month.
const capSum = (c, m) => { let s = 0; Object.keys(c.schedule).filter(d => d.slice(0, 7) === m && c.schedule[d].primary === KHAN).forEach(d => { capOf(R.eligibility(c, d, P, KHAN)).forEach(x => { s += x.weight; }); }); return s; };
const wkPair = (sat, extra) => { const o = {}; o[sat] = Object.assign({ primary: KHAN }, extra || {}); o[R.rdAddDays(sat, 1)] = Object.assign({ primary: KHAN }, extra || {}); return o; };
const febE2 = makeCtx({ schedule: Object.assign({}, wkPair("2027-02-20"), wkPair("2027-02-27")), eastBusyDays: { [KHAN]: ["2027-02-06", "2027-02-14"] } });
eq(R.weekendCapCounts(febE2, KHAN, "2027-02").weekends.length, 4, "fixture: 2 DSG + 2 Silvis weekends in February");
eq(capSum(febE2, "2027-02"), 20, "finished: 2 DSG + 2 Silvis weekends = 2 over -> the terms add up to 20 (was 40: 20 on each Silvis weekend)");
eq([capOf(R.eligibility(febE2, "2027-02-20", P, KHAN)), capOf(R.eligibility(febE2, "2027-02-21", P, KHAN))], [[{ reason: "weekend-cap:2", weight: 10 }], []], "...10 on each weekend's Saturday, nothing on its Sunday");
const feb3 = makeCtx({ schedule: Object.assign({}, wkPair("2027-02-06"), wkPair("2027-02-13"), wkPair("2027-02-20")) });
eq(capSum(feb3, "2027-02"), 10, "finished: 3 Silvis weekends, no DSG = 1 over -> 10 in all (was 30)");
eq([capOf(R.eligibility(feb3, "2027-02-06", P, KHAN)).length, capOf(R.eligibility(feb3, "2027-02-13", P, KHAN)).length, capOf(R.eligibility(feb3, "2027-02-20", P, KHAN)).length], [0, 0, 1], "...carried by the latest weekend (2/20)");
const feb3L = makeCtx({ schedule: Object.assign({}, wkPair("2027-02-06"), wkPair("2027-02-13"), wkPair("2027-02-20", { primaryLocked: true })) });
eq([capOf(R.eligibility(feb3L, "2027-02-06", P, KHAN)).length, capOf(R.eligibility(feb3L, "2027-02-13", P, KHAN)).length, capOf(R.eligibility(feb3L, "2027-02-20", P, KHAN)).length], [0, 1, 0], "a LOCKED weekend counts ahead of the others (the generator never scores a lock): the latest unlocked one (2/13) carries the 10");
eq(capSum(feb3L, "2027-02"), 10, "...still 10 in all");
const feb2 = makeCtx({ schedule: Object.assign({}, wkPair("2027-02-06"), wkPair("2027-02-20")) });
eq(capOf(R.eligibility(feb2, "2027-02-13", P, KHAN, { assume: PAIR("2027-02-13") })), [{ reason: "weekend-cap:2", weight: 10 }], "a candidate between two held weekends pays the 10 adding it costs (the generator's choice), although once held the latest weekend carries it");
eq(capOf(R.eligibility(feb2, "2027-02-27", P, KHAN, { assume: PAIR("2027-02-27") })), [{ reason: "weekend-cap:2", weight: 10 }], "...a candidate after them too");
eq(capSum(feb2, "2027-02"), 0, "control: 2 Silvis weekends - at the cap, no term");
// Review 2 (10/1): a CANDIDATE day of a weekend that already counts through a day he holds (a lone Sunday 2/21 beside two
// held weekends) adds no weekend - it pays 0, the marginal cost (it used to take the held reading and pay 10 while the
// month's count did not move). Both lock variants of the review probe; the new-weekend candidate (2/27) still pays.
[[false, false, "the Sunday and the other weekends unlocked"], [true, true, "the Sunday and the other weekends locked"]].forEach(([othersL, sunL, label]) => {
  const lone = makeCtx({ schedule: Object.assign({}, wkPair("2027-02-06", { primaryLocked: othersL }), wkPair("2027-02-13", { primaryLocked: othersL }), { "2027-02-21": { primary: KHAN, primaryLocked: sunL } }) });
  eq(R.weekendCapCounts(lone, KHAN, "2027-02").weekends.map(w => w.saturday), ["2027-02-06", "2027-02-13", "2027-02-20"], "fixture (" + label + "): the lone Sunday already counts the 2/20 weekend");
  const sat = R.eligibility(lone, "2027-02-20", P, KHAN);
  okElig(sat, "candidate Sat 2/20 beside his lone Sunday (" + label + "): eligible");
  eq(capOf(sat), [], "...and no weekend-cap term: the weekend already counts (" + label + ")");
  eq(capOf(R.eligibility(lone, "2027-02-27", P, KHAN, { assume: PAIR("2027-02-27") })), [{ reason: "weekend-cap:2", weight: 10 }], "...while a NEW weekend (2/27) still pays the 10 adding it costs (" + label + ")");
});
// forecast days (Davenport unpublished): at or over the busy threshold count, below do not; never inside the published coverage
// (EAST_COVER ends 1/31/2027) and never on a busy:false override day
const fcCap = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-06": 0.6, "2027-02-14": 0.5, "2027-02-21": 0.4, "2027-01-09": 0.9 } } });
eq(R.weekendCapCounts(fcCap, KHAN, "2027-02").weekends.map(w => w.saturday), ["2027-02-06", "2027-02-13"], "forecast 0.6 and 0.5 (the threshold is inclusive) count; 0.4 does not");
eq(R.weekendCapCounts(fcCap, KHAN, "2027-01").weekends, [], "a forecast value inside the published coverage is never consulted");
eq(capOf(R.eligibility(fcCap, "2027-02-27", P, KHAN, { assume: PAIR("2027-02-27") })), [{ reason: "weekend-cap:2", weight: 10 }], "two forecast weekends + this = 3 -> 10");
const fcOv = makeCtx({ schedule: {}, eastForecast: { [KHAN]: { "2027-02-06": 0.6, "2027-02-14": 0.5 } }, eastOverrides: { [KHAN]: { "2027-02-06": false } } });
eq(R.weekendCapCounts(fcOv, KHAN, "2027-02").weekends.map(w => w.saturday), ["2027-02-13"], "a busy:false override clears a forecast weekend");
eq(R.weekendCapCounts(clean, KHAN, "2027-12").weekends.map(w => w.saturday), ["2027-12-25"], "a standing East day (Christmas Sat 12/25/2027) counts its weekend");
// countsEast false: only Silvis weekends; malformed caps warn and are ignored
const srCapNoE = clone(SA.seedToSurgeonRules(seed)); srCapNoE[KHAN].weekendCap = { perMonth: 2, countsEast: false };
eq(R.weekendCapCounts(makeCtx({ schedule: {}, surgeonRules: srCapNoE, eastBusyDays: { [KHAN]: ["2027-01-09", "2027-01-17"] } }), KHAN, "2027-01").weekends, [], "countsEast false: DSG weekends do not count");
[[{ perMonth: -1 }, "perMonth"], [{ perMonth: 2, roles: ["oncall"] }, "roles"], [{ perMonth: 2, days: ["Mon"] }, "days"], [{ perMonth: 2, weight: "huge" }, "weight"], [[2], "not an object"]].forEach(([v, what]) => {
  const sb = clone(SA.seedToSurgeonRules(seed)); sb[KHAN].weekendCap = v;
  const bc = makeCtx({ schedule: {}, surgeonRules: sb });
  ok(bc.warnings.some(w => /weekendCap ignored/.test(w) && w.indexOf(what) >= 0) && bc.per[KHAN].weekendCap === null, "a malformed weekendCap (" + what + ") warns and is ignored");
});
const srCapPh = clone(SA.seedToSurgeonRules(seed)); srCapPh[PHILIP].weekendCap = { perMonth: 0, roles: ["primary", "backup"], weight: 4 };
eq(capOf(R.eligibility(makeCtx({ schedule: {}, surgeonRules: srCapPh }), "2027-01-23", B, PHILIP)), [{ reason: "weekend-cap:0", weight: 4 }], "generic: on Philip with perMonth 0, both roles and weight 4 - his first backup weekend pays 4");

/* ------------------------------------------------ Prompt 32 step 4: over the soft limit */
// Faraz 10/11 decision 5: a primary day is "over the soft limit" when it is the (L+1)th or later primary of its holder's
// calendar month in date order, L = his SOFT limit (ctx.per[id].capPreferred - the group's 7 for a surgeon on the default).
// Derived from the schedule, never stored: rules.overSoftLimitDays(ctx, schedule?, from?, to?) -> [{ day, id, month, count,
// limit }] (the generator's diagnostics.overSoftLimit, the calendar / day badge, the Generate preview, the Publish dialog and
// the Accept audit row all read it) and rules.overSoftLimitMonths(...) -> [{ id, month, count, limit }] (Totals' per-month
// flag: the month's count over the soft limit). Every day of the calendar month counts toward the ordinal, the days outside
// from..to included; only days inside from..to are listed. No soft limit (a hard cap only, "none") -> never listed; a day
// over his HARD cap is a hard-cap breach and keeps its own wording (monthly-cap:N), so it is not a soft-limit day; an outside
// surgeon carries no cap rule; a countsEastDays limit counts his East primary-week days (not held as Silvis primary) first,
// as the cap does.
step("Prompt 32 step 4: overSoftLimitDays / overSoftLimitMonths - the (L+1)th and later primary days of a holder's calendar month");
{
  ok(typeof R.overSoftLimitDays === "function" && typeof R.overSoftLimitMonths === "function", "rules.overSoftLimitDays / rules.overSoftLimitMonths are not exported (Prompt 32 step 4)");
  const row = (p, b) => ({ primary: p, backup: b || null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null });
  const dayOf = (m, d) => m + "-" + String(d).padStart(2, "0");
  const JAN = "2027-01", FEB = "2027-02";
  const S = {};
  // Acton (null = the group default: soft 7, no hard cap) - 9 January primaries on the odd days 1..17: #8 = 1/15, #9 = 1/17
  [1, 3, 5, 7, 9, 11, 13, 15, 17].forEach(d => { S[dayOf(JAN, d)] = row(ACTON, KHAN); });
  // Burchett (his own hard 7, no soft limit) - 9 primaries on the even days 2..18: a hard-cap breach, never a soft-limit day
  [2, 4, 6, 8, 10, 12, 14, 16, 18].forEach(d => { S[dayOf(JAN, d)] = row(BURCHETT, PHILIP); });
  // Khan (the group default) - exactly 7 (19..25): AT his soft limit, not over it
  [19, 20, 21, 22, 23, 24, 25].forEach(d => { S[dayOf(JAN, d)] = row(KHAN, ACTON); });
  const c = makeCtx({ schedule: S });
  eq([c.per[ACTON].capPreferred, c.per[ACTON].capPrimary, c.per[BURCHETT].capPreferred, c.per[BURCHETT].capPrimary, c.per[KHAN].capPreferred], [7, null, null, 7, 7], "the seed's soft / hard limits the cases read");
  const want = [
    { day: "2027-01-15", id: ACTON, month: JAN, count: 8, limit: 7 },
    { day: "2027-01-17", id: ACTON, month: JAN, count: 9, limit: 7 }
  ];
  eq(R.overSoftLimitDays(c, S), want, "Acton's 8th and 9th January primaries (1/15, 1/17) are over the group's soft 7; Khan at 7 is not; Burchett's 8th and 9th are hard-cap breaches (his own hard 7), never soft-limit days");
  eq(R.overSoftLimitDays(c), want, "the schedule defaults to ctx.schedule");
  eq(R.overSoftLimitDays(c, S, "2027-01-16", "2027-01-31"), [want[1]], "only days inside from..to are listed - the ordinal still counts the month's earlier days (1/17 is still #9)");
  eq(R.overSoftLimitDays(c, S, "2027-01-01", "2027-01-14"), [], "nothing over the limit inside 1/1..1/14");
  eq(R.overSoftLimitDays(c, S, "2027-01-20", "2027-01-10"), [], "a reversed range lists nothing");
  ok(JSON.stringify(R.overSoftLimitDays(c, S)) === JSON.stringify(want) && R.overSoftLimitDays(c, S).every(o => Object.keys(o).join() === "day,id,month,count,limit"), "plain { day, id, month, count, limit } entries (structured-clone safe)");
  eq(R.overSoftLimitMonths(c, S), [{ id: ACTON, month: JAN, count: 9, limit: 7 }], "per month: Acton's January count 9 is over his soft 7 (Khan's 7 is not; Burchett has no soft limit)");
  eq(R.overSoftLimitMonths(c, S, "2027-01-20", "2027-01-20"), [{ id: ACTON, month: JAN, count: 9, limit: 7 }], "a range inside the month reads the WHOLE calendar month's count");
  eq(R.overSoftLimitMonths(c, S, "2027-02-01", "2027-02-28"), [], "February holds nothing");
  // the derived day agrees with the engine: with his first 7 January days held, the 8th (1/15) carries the soft term, the 7th does not
  const first7 = {}; [1, 3, 5, 7, 9, 11, 13].forEach(d => { first7[dayOf(JAN, d)] = row(ACTON, KHAN); });
  const c7 = makeCtx({ schedule: first7 });
  hasSoft(R.eligibility(c7, "2027-01-15", P, ACTON), "over-preferred-cap:7", "the engine's soft term on the day the helper lists as #8");
  const first6 = {}; [1, 3, 5, 7, 9, 11].forEach(d => { first6[dayOf(JAN, d)] = row(ACTON, KHAN); });
  const a7 = R.eligibility(makeCtx({ schedule: first6 }), "2027-01-15", P, ACTON);
  okElig(a7, "with 6 held, 1/15 would be his #7 - eligible");
  lacksSoft(a7, "over-preferred-cap", "...and carries no soft-limit term (#7 is at the limit, not over it)");
  // "none" = no limit: never listed
  const srNone = clone(SA.seedToSurgeonRules(seed)); srNone[ACTON].monthlyCap = "none";
  const cNone = makeCtx({ schedule: S, surgeonRules: srNone });
  eq([R.overSoftLimitDays(cNone, S), R.overSoftLimitMonths(cNone, S)], [[], []], "monthlyCap \"none\" (no limit): nothing is over a soft limit");
  // a soft AND a hard limit: the soft-limit days run from L + 1 to the hard cap; past it is a hard-cap breach (its own wording)
  const srBoth = clone(SA.seedToSurgeonRules(seed)); srBoth[PHILIP].monthlyCap = { primary: 9, preferred: 7 };
  const SB = {}; for (let d = 1; d <= 10; d++) SB[dayOf(FEB, d)] = row(PHILIP, KHAN);
  const cBoth = makeCtx({ schedule: SB, surgeonRules: srBoth });
  eq(R.overSoftLimitDays(cBoth, SB), [{ day: "2027-02-08", id: PHILIP, month: FEB, count: 8, limit: 7 }, { day: "2027-02-09", id: PHILIP, month: FEB, count: 9, limit: 7 }], "soft 7 + hard 9, ten February primaries: #8 and #9 are soft-limit days; #10 (2/10) is over the hard 9 and is not listed");
  blocked(R.eligibility(makeCtx({ schedule: Object.assign({}, SB, { "2027-02-10": row(null, KHAN) }), surgeonRules: srBoth }), "2027-02-10", P, PHILIP), "monthly-cap:9", "...the engine words that 10th day as the hard monthly-cap:9");
  eq(R.overSoftLimitMonths(cBoth, SB), [{ id: PHILIP, month: FEB, count: 10, limit: 7 }], "the month's count (10) is over his soft 7");
  // a cap that counts East days: his East primary-week days not held as Silvis primary count first (the cap counts them)
  const srEast = clone(SA.seedToSurgeonRules(seed)); srEast[FIERCE].monthlyCap = { primary: 14, preferred: 8, countsEastDays: true };
  const SE = { "2026-11-02": row(FIERCE, KHAN), "2026-11-10": row(FIERCE, KHAN), "2026-11-20": row(FIERCE, KHAN) };
  const cEast = makeCtx({ schedule: SE, surgeonRules: srEast });
  eq(cEast.per[FIERCE].eastPrimaryDays.size, 7, "Fierce's East primary week 11/9-11/15 (the DERIVED fixture)");
  eq(R.overSoftLimitDays(cEast, SE), [{ day: "2026-11-20", id: FIERCE, month: "2026-11", count: 9, limit: 8 }], "6 East primary-week days (11/10 is also his Silvis primary, counted once) + 11/2 (#7) + 11/10 (#8) + 11/20 (#9) - only 11/20 is over his soft 8");
  eq(R.overSoftLimitMonths(cEast, SE), [{ id: FIERCE, month: "2026-11", count: 9, limit: 8 }], "the month's count = the cap's count: 3 Silvis + 6 other East primary-week days");
  // an outside surgeon (roster type external) carries no cap rule: never listed
  const xRoster = seed.roster.concat([{ id: "x1", name: "Locum", code: "LOC", active: true, roles: ["surgeon"], type: "external" }]);
  const SX = {}; for (let d = 1; d <= 9; d++) SX[dayOf("2027-03", d)] = row("x1", KHAN);
  const cX = makeCtx({ roster: xRoster, schedule: SX });
  eq([R.overSoftLimitDays(cX, SX), R.overSoftLimitMonths(cX, SX)], [[], []], "an outside surgeon's 9 March primaries are nobody's soft-limit days");
  // junk never throws
  eq([R.overSoftLimitDays(null), R.overSoftLimitDays({}), R.overSoftLimitMonths(null, S)], [[], [], []], "no ctx -> nothing");
  eq(R.overSoftLimitDays(c, { "not-a-day": row(ACTON), "2027-01-15": null }), [], "a junk key / a null row are skipped");
}

step("10/18 (Acton's rest preference): restBetweenStretches - soft short-rest between call stretches, both roles, a weekend / holiday unit is one stretch");
{
  // Faraz 10/18, all three as recommended: SOFT (claims and trades never blocked); primary AND backup are call days; only
  // BETWEEN stretches - days in a row are one stretch (his max-consecutive limits govern it), and so are the held days of one
  // weekend unit (his split Fri + Sun) or of one holiday unit. Dates: Jan - Mar 2027 days his outreach / Tuesday rules leave open
  // for the role asked (a Tuesday or a 2nd-4th Wednesday is asked as backup only).
  const row = (p, b) => ({ primary: p || null, backup: b || null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null });
  const short = (r) => r.soft.filter(s => s.reason.indexOf("short-rest") === 0);
  const sr = (S, day, role, id, opts, extra) => { const r = R.eligibility(makeCtx(Object.assign({ schedule: S }, extra || {})), day, role, id || ACTON, opts); okElig(r, day + " " + role + " stays eligible (the rule is soft)"); return short(r); };
  const T3 = (n) => [{ reason: "short-rest:" + n, weight: 3 * (2 - n) }];
  // the seed: Acton's rule, nobody else's
  const c0 = makeCtx({ schedule: {} });
  eq(c0.per[ACTON].restBetween, { minDaysOff: 2, weight: 3 }, "seed: Acton { minDaysOff: 2, weight: \"medium\" } reads 2 days at medium (3)");
  eq([KHAN, BURCHETT, PHILIP, FIERCE, SARKAR].map(id => c0.per[id].restBetween), [null, null, null, null, null], "seed: nobody else carries the rule");
  ok(!c0.warnings.some(w => /restBetweenStretches/.test(w)), "seed: no warning");
  // one day off is short; two are fine; a run is one stretch
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", P), T3(1), "Mon primary, Tue off, Wed primary: short-rest:1 at medium");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-07", P), [], "Mon, Tue + Wed off, Thu: two days off - fine");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-05", B), [], "Mon primary + Tue backup: a run, one stretch - no rest to judge");
  eq(sr({ "2027-01-04": row(ACTON), "2027-01-07": row(ACTON) }, "2027-01-05", B), T3(1), "...but Tue backup then Wed off and Thu primary: the run's LAST day pays the one day off after it");
  // both roles count
  eq(sr({ "2027-01-04": row(KHAN, ACTON) }, "2027-01-06", P), T3(1), "a held BACKUP then a primary with one day between: short");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", B), T3(1), "a held primary then a BACKUP with one day between: short");
  eq(sr({ "2027-01-04": row(KHAN, ACTON) }, "2027-01-06", B), T3(1), "backup, a day off, backup: short");
  // his split weekend is one stretch - never a short rest, whoever holds the Saturday
  eq(sr({ "2027-01-15": row(ACTON), "2027-01-16": row(BURCHETT) }, "2027-01-17", P), [], "Fri + Sun with Burchett on the Saturday: one stretch, no short rest");
  eq(sr({ "2027-01-17": row(ACTON) }, "2027-01-15", P), [], "...read from the Friday too");
  eq(sr({ "2027-01-15": row(ACTON, null), "2027-01-16": row(BURCHETT) }, "2027-01-17", B), [], "...and a backup Sunday after his primary Friday");
  eq(sr({ "2027-01-15": row(ACTON), "2027-01-17": row(ACTON) }, "2027-01-19", B), T3(1), "split Fri + Sun, Mon off, Tue backup: the rest AFTER the stretch is judged - short");
  eq(sr({ "2027-01-15": row(ACTON), "2027-01-17": row(ACTON) }, "2027-01-20", B), [], "...Mon + Tue off, Wed backup: fine");
  eq(sr({ "2027-01-13": row(KHAN, ACTON) }, "2027-01-15", P), T3(1), "Wed backup, Thu off, Fri primary: short (the weekend links only weekend days)");
  // only the stretch's edge days read the rests: the first day the rest before, the last day the rest after
  const EDGE = { "2027-01-25": row(ACTON), "2027-01-27": row(KHAN, ACTON), "2027-01-28": row(ACTON) };
  eq(sr(EDGE, "2027-01-27", B), T3(1), "Mon / Tue off / Wed backup + Thu primary: the stretch's first day (Wed, held) pays the one day off before it");
  eq(sr(EDGE, "2027-01-28", P), [], "...its inner / last day (Thu, held) pays nothing for it");
  eq(sr(EDGE, "2027-01-29", P), [], "...and a Friday extending the stretch pays nothing either (the rest before is the first day's)");
  eq(sr({ "2027-01-04": row(ACTON), "2027-01-08": row(ACTON) }, "2027-01-06", B), [{ reason: "short-rest:1", weight: 6 }], "a lone day with one day off on BOTH sides: one entry, both sides' weight (3 + 3)");
  eq(sr({ "2027-01-04": row(ACTON), "2027-01-06": row(KHAN, ACTON) }, "2027-01-05", B), [], "filling the one-day gap joins the two stretches - no short rest left on that day");
  // a holiday unit is one stretch; with the weekend it shares a day with, one stretch too (transitively)
  eq(sr({ "2026-12-24": row(ACTON), "2026-12-25": row(ACTON), "2026-12-26": row(BURCHETT) }, "2026-12-27", P), [], "Christmas (Thu 12/24 + Fri 12/25) and Sun 12/27, Burchett on the Saturday: one stretch");
  eq(sr({ "2026-12-24": row(ACTON), "2026-12-25": row(ACTON), "2026-12-27": row(ACTON) }, "2026-12-29", B), T3(1), "...then Mon off and Tue backup: short");
  eq(sr({ "2026-12-22": row(KHAN, ACTON) }, "2026-12-24", P, ACTON, { assume: [{ date: "2026-12-25", role: P }] }), T3(1), "the unit fill (the other unit day assumed): Tue backup, Wed off, Christmas Eve - the unit's FIRST day pays");
  eq(sr({ "2026-12-22": row(KHAN, ACTON) }, "2026-12-25", P, ACTON, { assume: [{ date: "2026-12-24", role: P }] }), [], "...its last day does not (the rest before is the first day's)");
  const holT = clone(seed.holidays); holT.units["2027"] = holT.units["2027"].concat([{ name: "Test unit", tier: "minor", days: ["2027-02-01", "2027-02-03"] }]);
  eq(sr({ "2027-02-01": row(ACTON) }, "2027-02-03", P, ACTON, {}, { holidays: holT }), [], "a holiday unit whose days are Mon 2/1 + Wed 2/3 (data): one stretch, the Tuesday between is no rest");
  eq(sr({ "2027-02-01": row(ACTON) }, "2027-02-03", P), T3(1), "...the same two days with no unit: short");
  // review 10/18: the link is a day's MEMBERSHIP of a weekend / unit, the same from both sides, and every held day between a
  // stretch's first and last day belongs to it - the result never depends on which day is evaluated
  const holU = (days) => { const h = clone(seed.holidays); h.units["2027"] = h.units["2027"].concat([{ name: "Test unit", tier: "minor", days }]); return { holidays: h }; };
  const U14 = holU(["2027-02-01", "2027-02-04"]);
  eq(sr({ "2027-02-01": row(ACTON), "2027-02-04": row(ACTON) }, "2027-02-03", B, ACTON, {}, U14), [], "unit Mon 2/1 + Thu 2/4 held: a Wednesday backup between two held days of the unit (next to the Thursday) joins their stretch - an inner day, no short rest (re-check 10/18: decided by the between-days check from the Wednesday itself)");
  eq(sr({ "2027-02-01": row(ACTON), "2027-02-04": row(ACTON) }, "2027-02-03", B), T3(1), "...the same days with no unit: Tue off after Monday - short");
  const U15 = holU(["2027-02-01", "2027-02-05"]), S15 = { "2027-02-01": row(ACTON), "2027-02-03": row(KHAN, ACTON), "2027-02-05": row(ACTON) };
  eq(["2027-02-01", "2027-02-03", "2027-02-05"].map(d => sr(S15, d, d === "2027-02-03" ? B : P, ACTON, {}, U15)), [[], [], []], "unit Mon 2/1 + Fri 2/5 held with a Wednesday backup between: one stretch read from every day (no one-sided link)");
  eq(["2027-02-01", "2027-02-03", "2027-02-05"].map(d => sr(S15, d, d === "2027-02-03" ? B : P)), [T3(1), [{ reason: "short-rest:1", weight: 6 }], T3(1)], "...with no unit: three stretches, each rest shown on the call day either side");
  eq(sr({ "2027-02-03": row(KHAN, ACTON) }, "2027-02-01", P, ACTON, { assume: [{ date: "2027-02-05", role: P }] }, U15), [], "...the unit fill around the held Wednesday (the other unit day assumed): nothing - the unit day reads the same stretch");
  const U23 = holU(["2027-01-30", "2027-02-03"]), S23 = { "2027-01-29": row(ACTON), "2027-01-30": row(BURCHETT), "2027-01-31": row(ACTON), "2027-02-02": row(KHAN, ACTON), "2027-02-03": row(BURCHETT) };
  eq([sr(S23, "2027-01-31", P, ACTON, {}, U23), sr(S23, "2027-02-02", B, ACTON, {}, U23)], [T3(1), T3(1)], "a unit Sat 1/30 + Wed 2/3 he does not hold links none of his days: his split Fri + Sun, Mon off, Tue backup - short on both sides, as with no unit");
  eq([sr(S23, "2027-01-31", P), sr(S23, "2027-02-02", B)], [T3(1), T3(1)], "...the same with no unit");
  // re-check 10/18: a day listed in two units is the LAST unit's (ctx.holidayByDay, as everywhere in the engine) - the link
  // reads that the same from both sides; a unit day that is no date never throws (the rest of the engine accepts it)
  const holAB = clone(seed.holidays); holAB.units["2027"] = holAB.units["2027"].concat([{ name: "A", tier: "minor", days: ["2027-02-01", "2027-02-03"] }, { name: "B", tier: "minor", days: ["2027-02-03", "2027-02-09"] }]);
  const SAB = { "2027-02-01": row(KHAN, ACTON), "2027-02-03": row(KHAN, ACTON) };
  eq([sr(SAB, "2027-02-01", B, ACTON, {}, { holidays: holAB }), sr(SAB, "2027-02-03", B, ACTON, {}, { holidays: holAB })], [T3(1), T3(1)], "units A (Mon 2/1 + Wed 2/3) and B (Wed 2/3 + Tue 2/9): Wed is B's, so Mon and Wed are two stretches - read the same from both days");
  ["2027-2-1", "", null, "2027-02-01T00:00"].forEach(bad => {
    const hb = clone(seed.holidays); hb.units["2027"] = hb.units["2027"].concat([{ name: "Bad", tier: "minor", days: ["2027-02-01", bad] }]);
    let r = null; try { r = sr({ "2027-02-01": row(KHAN, ACTON) }, "2027-02-03", B, ACTON, {}, { holidays: hb }); } catch (e) { r = "threw: " + e.message; }
    eq(r, T3(1), "a unit day " + JSON.stringify(bad) + " that is no date: no throw, the term reads as before");
  });
  {
    const hb = clone(seed.holidays); hb.units["2027"] = hb.units["2027"].concat([{ name: "Bad", tier: "minor", days: ["2027-02-01", "2027-2-1"] }]);
    let r2 = null; try { r2 = sr({}, "2027-02-01", B, ACTON, { assume: [{ date: "2027-2-1", role: B }] }, { holidays: hb }); } catch (e) { r2 = "threw: " + e.message; }
    eq(r2, [], "re-check 10/18: the bad unit day links nothing even when an assume-slot holds it (no throw - origin/main returns ok there too)");
  }
  // the weekend link is the group's weekend unit (data): with Sat + Sun only, a Friday is a weekday
  const grSS = clone(seed.groupRules); grSS.weekendUnit = Object.assign({}, grSS.weekendUnit, { days: ["Sat", "Sun"] });
  eq(sr({ "2027-01-15": row(ACTON) }, "2027-01-17", P, ACTON, {}, { groupRules: grSS }), T3(1), "weekendUnit.days [Sat, Sun]: Fri + Sun is no longer one stretch - short");
  // the weight per missing day off, and the shorter side named
  const sr3 = clone(SA.seedToSurgeonRules(seed)); sr3[ACTON].restBetweenStretches = { minDaysOff: 3, weight: "strong" };
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", P, ACTON, {}, { surgeonRules: sr3 }), [{ reason: "short-rest:1", weight: 20 }], "minDaysOff 3, strong: one day off = 10 x (3 - 1)");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-07", P, ACTON, {}, { surgeonRules: sr3 }), [{ reason: "short-rest:2", weight: 10 }], "...two days off = 10 x (3 - 2)");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-08", P, ACTON, {}, { surgeonRules: sr3 }), [], "...three days off: fine");
  eq(sr({ "2027-01-04": row(ACTON), "2027-01-09": row(ACTON) }, "2027-01-07", B, ACTON, {}, { surgeonRules: sr3 }), [{ reason: "short-rest:1", weight: 30 }], "...Thu backup between Mon (2 off) and Sat (1 off): both sides, the shorter named (10 + 20)");
  eq(sr({ "2027-01-04": row(ACTON), "2027-01-09": row(ACTON) }, "2027-01-06", B, ACTON, {}, { surgeonRules: sr3 }), [{ reason: "short-rest:1", weight: 30 }], "...the mirror, Wed backup between Mon (1 off) and Sat (2 off): the shorter is the BEFORE side (20 + 10)");
  // soft only: a claim (and so a trade) is never blocked - it carries the note
  const cl = R.eligibility(makeCtx({ schedule: { "2027-01-04": row(ACTON) } }), "2027-01-06", P, ACTON, { claim: true });
  ok(cl.ok && cl.hard.length === 0 && short(cl).length === 1, "a claim on a short rest: ok, with the short-rest note");
  // generic data: any surgeon with the key, nobody without it - no name branch
  const srP = clone(SA.seedToSurgeonRules(seed)); srP[PHILIP].restBetweenStretches = { minDaysOff: 2 }; delete srP[ACTON].restBetweenStretches;
  eq(sr({ "2027-01-04": row(KHAN, PHILIP) }, "2027-01-06", B, PHILIP, {}, { surgeonRules: srP }), T3(1), "Philip with the key (weight absent = medium): the same term");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", P, ACTON, {}, { surgeonRules: srP }), [], "Acton without the key: no term");
  eq(sr({ "2027-01-04": row(KHAN) }, "2027-01-06", P, KHAN), [], "Khan (no key): no term at one day off");
  // off switches and malformed values: one warning, ignored (never a silent hard rule, never a silent no-op without a word)
  const srOff = (v) => { const x = clone(SA.seedToSurgeonRules(seed)); x[ACTON].restBetweenStretches = v; return x; };
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", P, ACTON, {}, { surgeonRules: srOff({ minDaysOff: 2, weight: 0 }) }), [], "weight 0: off");
  eq(sr({ "2027-01-04": row(ACTON) }, "2027-01-06", P, ACTON, {}, { surgeonRules: srOff({ minDaysOff: 1 }) }), [], "minDaysOff 1: no rest can be short");
  [{ minDaysOff: 0 }, { minDaysOff: 15 }, { minDaysOff: 1.5 }, { minDaysOff: "2" }, {}, { minDaysOff: 2, weight: "preferred" }, { minDaysOff: 2, weight: -3 }, { minDaysOff: 2, weight: "note" }, { minDaysOff: 2, weight: "huge" }, 2, [2], "medium"].forEach(v => {
    const cx = makeCtx({ schedule: { "2027-01-04": row(ACTON) }, surgeonRules: srOff(v) });
    ok(cx.per[ACTON].restBetween === null && cx.warnings.filter(w => /^surgeonRules\.s3\.restBetweenStretches ignored/.test(w)).length === 1, JSON.stringify(v) + ": ignored with one warning");
    eq(short(R.eligibility(cx, "2027-01-06", P, ACTON)), [], JSON.stringify(v) + ": no term");
  });
  // the weekend patterns: his split and his block pay ONCE for the rest before the weekend (the Friday), never for the split itself
  const srNo = clone(SA.seedToSurgeonRules(seed)); delete srNo[ACTON].restBetweenStretches;
  const pat = (S, rules) => R.weekendUnitPatterns(makeCtx(rules ? { schedule: S, surgeonRules: rules } : { schedule: S }), "2027-01-15", P); // an undefined surgeonRules would REPLACE the seed's
  const pick = (list, kind) => list.filter(p => p.kind === kind && (kind === "block" ? p.members.fri === ACTON : p.members.fri === ACTON && p.members.sun === ACTON)).map(p => p.penalty);
  ["split", "block"].forEach(kind => {
    const clean = pick(pat({}, undefined), kind), cleanNo = pick(pat({}, srNo), kind);
    ok(clean.length > 0 && JSON.stringify(clean) === JSON.stringify(cleanNo), kind + ": with no call day near, the rule costs his " + kind + " nothing (" + JSON.stringify([clean, cleanNo]) + ")");
    const wed = { "2027-01-13": row(KHAN, ACTON) }, onP = pick(pat(wed, undefined), kind), offP = pick(pat(wed, srNo), kind);
    ok(onP.length > 0 && onP.length === offP.length && onP.every((v, i) => v - offP[i] === 3), kind + ": a Wednesday backup before it costs his " + kind + " exactly one medium (" + JSON.stringify([onP, offP]) + ")");
  });
}

/* ------------------------------------------------ derived weeks: holiday units and vacations (Faraz 11/11) */
// Two calls Faraz made on Prompt 34's preview (11/11), read in buildContext - the one place every consumer gets its
// derived days from:
//  (1) "Give Fierce Memorial Day": a holiday unit with a day in a derived week belongs to the derived surgeon in that role
//      on ALL its days (the holiday plan's rule since Prompt 25). His primary week of 5/24/2027 ends Sunday; the unit runs
//      Sat 5/29 - Mon 5/31 - Monday became OPEN behind his 7-day run limit while the unit kept everyone else out.
//  (2) "Don't put him on if he has a vacation listed": a derived lock yields on a day of his own vacation. A holiday unit
//      yields whole. The day BEFORE a vacation does not yield (Faraz 11/12, after he moved that vacation to start the
//      Monday after the week of 3/29: "he can be primary at Silvis that week now" - Sunday stays his): the lock stands
//      there and the generator lists it as a lock violation. The 11/11 reading - the day before yields too, for a
//      trailing-edge role - is data: groupRules.eastFeed.derivedWeeks.yieldDayBefore, off unless exactly true.
step("derived weeks: a holiday unit stays with the derived surgeon (Faraz 11/11)");
{
  const wk = (monday, role) => ({ weekMonday: monday, surgeonId: FIERCE, silvisRole: role });
  const dctx = (derived, extras) => makeCtx(Object.assign({ schedule: {}, eastDerived: derived }, extras || {}));
  const days = (c) => Object.keys(c.per[FIERCE].derived).sort();
  const span = (from, n) => { const out = []; for (let k = 0; k < n; k++) out.push(R.rdAddDays(from, k)); return out; };

  // today's two published weeks touch no holiday unit and no vacation: nothing changes
  eq([clean.derivedUnitDays, clean.derivedVacationYields], [[], []], "the seed's derived weeks (11/9 backup, 12/7 primary): no unit day, no yield");
  eq(days(clean), span("2026-11-09", 7).concat(span("2026-12-07", 7)), "...and exactly their 14 days are derived");

  // (1) his primary week of 5/24 and the Memorial Day unit (Sat 5/29 - Mon 5/31)
  const mem = dctx([wk("2027-05-24", P)]);
  eq(days(mem), span("2027-05-24", 8), "Memorial Day: the week's seven days plus Mon 5/31, the unit's last day");
  eq(mem.derivedUnitDays, [{ day: "2027-05-31", role: P, surgeonId: FIERCE, unit: "Memorial Day" }], "ctx.derivedUnitDays names the day the unit adds");
  eq(mem.derivedByDay["2027-05-31"], { primary: FIERCE }, "the slot is his");
  const eMon = R.eligibility(mem, "2027-05-31", P, FIERCE);
  eq([eMon.ok, eMon.lockHolder, eMon.hard], [true, true, []], "Mon 5/31 primary: he is the lock holder - his 7-day run limit does not refuse a derived lock");
  [KHAN, BURCHETT, ACTON, PHILIP].forEach(id => blocked(R.eligibility(mem, "2027-05-31", P, id, { allHard: true }), "derived-lock-held:" + FIERCE, "Mon 5/31 primary is held for him: " + id));
  blocked(R.eligibility(mem, "2027-05-31", B, FIERCE), "derived-lock:primary", "he cannot be backup on the unit day he holds as primary");
  eq(R.eligibility(mem, "2027-06-01", P, FIERCE, { allHard: true }).lockHolder, undefined, "Tue 6/1 is no derived day");
  ok(!mem.per[FIERCE].eastDays.has("2027-05-31"), "the unit's extra day is no East day (his East week ended Sunday)");

  // the same for a backup week: 8/30 (East primary) runs into Labor Day (Sat 9/4 - Mon 9/6)
  const lab = dctx([wk("2027-08-30", B)]);
  eq([days(lab).length, lab.derivedUnitDays], [8, [{ day: "2027-09-06", role: B, surgeonId: FIERCE, unit: "Labor Day" }]], "Labor Day: his backup week keeps the unit's Monday as backup");
  blocked(R.eligibility(lab, "2027-09-06", B, KHAN, { allHard: true }), "derived-lock-held:" + FIERCE);

  // the other edge: a week that STARTS on the holiday Monday takes the unit's weekend before it
  const memAfter = dctx([wk("2027-05-31", P)]);
  eq(memAfter.derivedUnitDays.map(x => x.day), ["2027-05-29", "2027-05-30"], "a week starting Mon 5/31 takes Sat 5/29 and Sun 5/30 with the unit");
  eq(days(memAfter), span("2027-05-29", 9));
  // ...never before his deriveFrom
  const srFrom = clone(SA.seedToSurgeonRules(seed)); srFrom[FIERCE].eastFeed.deriveFrom = "2027-05-31";
  eq(dctx([wk("2027-05-31", P)], { surgeonRules: srFrom }).derivedUnitDays, [], "a unit day before his deriveFrom is not taken");
  // a unit wholly inside the week adds nothing; a week with no unit neither
  eq(dctx([wk("2027-11-22", P)]).derivedUnitDays, [], "Thanksgiving 2027 (Thu-Sun) lies inside the week of 11/22: nothing to add");
  eq(dctx([wk("2027-03-29", P)]).derivedUnitDays, [], "no holiday in the week of 3/29");
  // two derived weeks meeting on one unit in different roles: each keeps its own days, with a warning
  const both = dctx([wk("2027-05-24", P), wk("2027-05-31", B)]);
  eq([both.per[FIERCE].derived["2027-05-30"], both.per[FIERCE].derived["2027-05-31"], both.derivedUnitDays], [P, B, []], "primary week 5/24 + backup week 5/31 on one unit: no day changes role");
  ok(both.warnings.some(w => /Memorial Day/.test(w) && /both roles/.test(w)), "...and ctx.warnings says the unit gets him in both roles: " + JSON.stringify(both.warnings.filter(w => /Memorial/.test(w))));
}

step("derived weeks: the lock yields to his own vacation (Faraz 11/11)");
{
  const wk = (monday, role) => ({ weekMonday: monday, surgeonId: FIERCE, silvisRole: role });
  const vac = (start, end, id) => ({ person_id: id || FIERCE, start_date: start, end_date: end });
  const dctx = (derived, rows, extras) => makeCtx(Object.assign({ schedule: {}, eastDerived: derived, timeOffRows: rows || [] }, extras || {}));
  const days = (c) => Object.keys(c.per[FIERCE].derived).sort();

  // a primary week (3/29/2027, a derived week of the lists) and a vacation that starts on its Thursday - fixture dates
  const c = dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07")]);
  eq(days(c), ["2027-03-29", "2027-03-30", "2027-03-31"], "week of 3/29 over a vacation from Thu 4/1: Mon, Tue and Wed stay derived (Faraz 11/12: the day before a vacation stays his)");
  eq(c.derivedVacationYields, [
    { day: "2027-04-01", role: P, surgeonId: FIERCE, reason: "time-off", unit: null },
    { day: "2027-04-02", role: P, surgeonId: FIERCE, reason: "time-off", unit: null },
    { day: "2027-04-03", role: P, surgeonId: FIERCE, reason: "time-off", unit: null },
    { day: "2027-04-04", role: P, surgeonId: FIERCE, reason: "time-off", unit: null },
  ], "ctx.derivedVacationYields: the four vacation days - Wed 3/31, the day before, is not one of them");
  eq([c.derivedByDay["2027-03-30"], c.derivedByDay["2027-03-31"], c.derivedByDay["2027-04-02"]], [{ primary: FIERCE }, { primary: FIERCE }, undefined], "the day before keeps its derived slot; a vacation day holds none");
  blocked(R.eligibility(c, "2027-04-02", P, FIERCE), "time-off:2027-04-02", "he is not placed on a vacation day");
  blocked(R.eligibility(c, "2027-03-31", P, FIERCE), "day-before-vacation", "Wed 3/31: the day-before rule still names itself for him (the derived lock stands - the generator seeds it and lists the lock violation)");
  eq(R.eligibility(c, "2027-03-30", P, FIERCE).lockHolder, true, "Tue 3/30 is still his derived day");
  ["2027-04-01", "2027-04-02", "2027-04-03", "2027-04-04"].forEach(d => [KHAN, BURCHETT, ACTON, PHILIP].forEach(id => {
    lacks(R.eligibility(c, d, P, id, { allHard: true }).hard, "derived-lock-held", "a yielded day is open to the others like any day: " + d + " " + id);
  }));
  ["2027-03-30", "2027-03-31"].forEach(d => blocked(R.eligibility(c, d, P, ACTON, { allHard: true }), "derived-lock-held:" + FIERCE, d + " stays held for him"));
  blocked(R.eligibility(c, "2027-03-31", B, FIERCE, { allHard: true }), "derived-lock:primary", "Wed 3/31: his derived primary keeps him out of backup, as on any derived day");
  // the case of 11/12: a vacation that starts the Monday AFTER the week (fixture dates) - the whole week is his, Sunday included
  const mon = dctx([wk("2027-03-29", P)], [vac("2027-04-05", "2027-04-09")]);
  eq([days(mon), mon.derivedVacationYields], [["2027-03-29", "2027-03-30", "2027-03-31", "2027-04-01", "2027-04-02", "2027-04-03", "2027-04-04"], []], "week of 3/29 with a vacation from Mon 4/5: all seven days stay derived, nothing yields");
  eq(mon.derivedByDay["2027-04-04"], { primary: FIERCE }, "Sun 4/4, the day before his vacation, is his");
  blocked(R.eligibility(mon, "2027-04-04", P, ACTON, { allHard: true }), "derived-lock-held:" + FIERCE, "...and held for him against everyone else");
  has(R.eligibility(mon, "2027-04-04", P, FIERCE, { allHard: true }).hard, "day-before-vacation", "...while eligibility still says what day it is (a lock violation in a Generate, never a reason to move the lock)");
  // the 11/11 reading is data: yieldDayBefore exactly true makes the day before yield too (a trailing-edge role)
  const grEdge = (v) => { const g = clone(seed.groupRules); g.eastFeed.derivedWeeks = Object.assign({}, g.eastFeed.derivedWeeks, { yieldDayBefore: v }); return g; };
  const ce = dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07")], { groupRules: grEdge(true) });
  eq([days(ce), ce.derivedVacationYields.map(y => y.day + " " + y.reason)], [["2027-03-29", "2027-03-30"], ["2027-03-31 day-before-vacation", "2027-04-01 time-off", "2027-04-02 time-off", "2027-04-03 time-off", "2027-04-04 time-off"]], "yieldDayBefore true: Wed 3/31 yields with the four vacation days (the 11/11 reading)");
  eq(ce.derivedByDay["2027-03-31"], undefined, "...and holds no derived slot");
  lacks(R.eligibility(ce, "2027-03-31", B, FIERCE, { allHard: true }).hard, "derived-lock", "...so no derived lock keeps him out of backup that day");
  eq(dctx([wk("2027-03-29", P)], [vac("2027-04-05", "2027-04-09")], { groupRules: grEdge(true) }).derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-04-04 day-before-vacation"], "yieldDayBefore true, vacation from Mon 4/5: Sunday yields");
  [1, "true", "yes", {}, false, null, undefined].forEach(v => eq(dctx([wk("2027-03-29", P)], [vac("2027-04-05", "2027-04-09")], { groupRules: grEdge(v) }).derivedVacationYields, [], "yieldDayBefore " + JSON.stringify(v) + " is not exactly true: the day before stays his"));
  // ...and it only ADDS to yieldToVacation: with that one off nothing yields, whatever yieldDayBefore says (the 11/12 review)
  const grBothOff = grEdge(true); grBothOff.eastFeed.derivedWeeks.yieldToVacation = false;
  const off2 = dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07")], { groupRules: grBothOff });
  eq([days(off2).length, off2.derivedVacationYields], [7, []], "yieldDayBefore true with yieldToVacation false: nothing yields - all seven days stay derived");
  eq(seed.groupRules.eastFeed.derivedWeeks.yieldDayBefore, false, "seed: yieldDayBefore is written out, off");
  // a colleague's vacation changes nothing
  eq(dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07", ACTON)]).derivedVacationYields, [], "someone else's vacation yields nothing");

  // a backup week: only the vacation days yield (the day before a vacation is a primary rule - and since 11/12 it yields for no role unless yieldDayBefore is on)
  const b = dctx([wk("2027-04-19", B)], [vac("2027-04-22", "2027-04-23")]);
  eq(b.derivedVacationYields.map(y => y.day + " " + y.role + " " + y.reason), ["2027-04-22 backup time-off", "2027-04-23 backup time-off"], "backup week of 4/19 with a Thu-Fri vacation: those two days yield, Wed 4/21 does not");
  eq(days(b).length, 5);
  // ...with yieldDayBefore on, the day before yields for the trailing-edge roles: primary by default, backup too when the
  // group's trailing-edge roles name it (the data lever)
  const grBoth = clone(seed.groupRules); grBoth.dayBeforeRules.trailingEdgeRoles = ["primary", "backup"];
  eq(dctx([wk("2027-04-19", B)], [vac("2027-04-22", "2027-04-23")], { groupRules: grBoth }).derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-04-22 time-off", "2027-04-23 time-off"], "trailingEdgeRoles with backup, yieldDayBefore off: still only the vacation days");
  const grBothEdge = clone(grBoth); grBothEdge.eastFeed.derivedWeeks = Object.assign({}, grBothEdge.eastFeed.derivedWeeks, { yieldDayBefore: true });
  eq(dctx([wk("2027-04-19", B)], [vac("2027-04-22", "2027-04-23")], { groupRules: grBothEdge }).derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-04-21 day-before-vacation", "2027-04-22 time-off", "2027-04-23 time-off"], "trailingEdgeRoles with backup AND yieldDayBefore true: the day before yields for a backup week too");
  eq(dctx([wk("2027-04-19", B)], [vac("2027-04-22", "2027-04-23")], { groupRules: grEdge(true) }).derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-04-22 time-off", "2027-04-23 time-off"], "yieldDayBefore true with the seed's primary-only trailing edge: a backup week's day before does not yield");

  // a holiday unit is one piece: refused on any of its days, the lock yields on all of them
  const u = dctx([wk("2027-05-24", P)], [vac("2027-05-31", "2027-05-31")]);
  eq(days(u), ["2027-05-24", "2027-05-25", "2027-05-26", "2027-05-27", "2027-05-28"], "primary week of 5/24, vacation on Memorial Day Monday: the whole unit yields - Mon to Fri stay his");
  eq(u.derivedVacationYields, [
    { day: "2027-05-29", role: P, surgeonId: FIERCE, reason: "holiday-unit", unit: "Memorial Day" },
    { day: "2027-05-30", role: P, surgeonId: FIERCE, reason: "holiday-unit", unit: "Memorial Day" },
  ], "Sat 5/29 and Sun 5/30 yield with their unit (since 11/12 the day before a vacation is no reason of its own); Mon 5/31 was never added");
  eq(u.derivedUnitDays, [], "a yielded unit adds no day");
  eq(dctx([wk("2027-05-24", P)], [vac("2027-05-31", "2027-05-31")], { groupRules: grEdge(true) }).derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-05-29 holiday-unit", "2027-05-30 day-before-vacation"], "yieldDayBefore true: Sun 5/30 carries the day-before reason (the 11/11 reading)");
  // a vacation that starts the day AFTER the unit: no day of the unit is a vacation day, so the unit stays his whole - the
  // Monday the unit adds included, although it is the day before his vacation (rules doc section 8 item 29 (f))
  const after = dctx([wk("2027-05-24", P)], [vac("2027-06-01", "2027-06-03")]);
  eq([days(after).length, after.derivedVacationYields, after.derivedUnitDays.map(x => x.day)], [8, [], ["2027-05-31"]], "primary week of 5/24, vacation from Tue 6/1: the unit is kept, Mon 5/31 added, nothing yields");
  const afterEdge = dctx([wk("2027-05-24", P)], [vac("2027-06-01", "2027-06-03")], { groupRules: grEdge(true) });
  eq([days(afterEdge), afterEdge.derivedVacationYields.map(y => y.day + " " + y.reason), afterEdge.derivedUnitDays], [["2027-05-24", "2027-05-25", "2027-05-26", "2027-05-27", "2027-05-28"], ["2027-05-29 holiday-unit", "2027-05-30 holiday-unit"], []], "yieldDayBefore true: Mon 5/31 as the day before refuses him, so the unit yields whole (the 11/11 reading)");
  // on a day that yielded with its unit he is still on East call: an East PRIMARY week keeps him out of Silvis primary
  const ub = dctx([wk("2027-08-30", B)], [vac("2027-09-06", "2027-09-06")]);
  eq(ub.derivedVacationYields.map(y => y.day + " " + y.reason), ["2027-09-04 holiday-unit", "2027-09-05 holiday-unit"], "backup week of 8/30, vacation on Labor Day Monday: Sat and Sun yield with the unit");
  blocked(R.eligibility(ub, "2027-09-04", P, FIERCE, { allHard: true }), "east-busy", "Sat 9/4: his East primary week still keeps him out of Silvis primary");
  lacks(R.eligibility(ub, "2027-09-04", B, FIERCE, { allHard: true }).hard, "east-busy", "...and says nothing about backup");
  eq(ub.per[FIERCE].eastDays.has("2027-09-04"), true, "the yielded day is still an East day (the Totals column, the cap's East count)");
  // every yield and unit day is in order and carries the surgeon
  ok(c.derivedVacationYields.every(y => y.surgeonId === FIERCE) && JSON.stringify(c.derivedVacationYields.map(y => y.day)) === JSON.stringify(c.derivedVacationYields.map(y => y.day).slice().sort()), "yields come out by day");

  // both readings are DATA: groupRules.eastFeed.derivedWeeks { keepHolidayUnit, yieldToVacation }, on unless exactly false
  eq(seed.groupRules.eastFeed.derivedWeeks.keepHolidayUnit === true && seed.groupRules.eastFeed.derivedWeeks.yieldToVacation === true, true, "seed: both switches are on");
  const gr = (over) => { const g = clone(seed.groupRules); g.eastFeed.derivedWeeks = Object.assign({}, g.eastFeed.derivedWeeks, over); return g; };
  const noKey = clone(seed.groupRules); delete noKey.eastFeed.derivedWeeks;
  eq(dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07")], { groupRules: noKey }).derivedVacationYields.length, 4, "no key at all (the live blob today): both readings are on, and the day before stays his");
  eq(dctx([wk("2027-05-24", P)], [], { groupRules: noKey }).derivedUnitDays.length, 1);
  // yieldToVacation false: the lock stands over his vacation, as before 11/11 (the generator lists it as a lock violation)
  const stand = dctx([wk("2027-03-29", P)], [vac("2027-04-01", "2027-04-07")], { groupRules: gr({ yieldToVacation: false }) });
  eq([days(stand).length, stand.derivedVacationYields], [7, []], "yieldToVacation false: all seven days stay derived");
  blocked(R.eligibility(stand, "2027-04-02", P, ACTON, { allHard: true }), "derived-lock-held:" + FIERCE, "...and the slot is held for him");
  eq(dctx([wk("2027-05-24", P)], [vac("2027-05-31", "2027-05-31")], { groupRules: gr({ yieldToVacation: false }) }).derivedUnitDays.map(x => x.day), ["2027-05-31"], "...the unit is kept whatever his vacation says");
  // keepHolidayUnit false: the unit's day outside the week is not his by this rule, as before 11/11; vacations still yield
  const noUnit = dctx([wk("2027-05-24", P)], [], { groupRules: gr({ keepHolidayUnit: false }) });
  eq([days(noUnit).length, noUnit.derivedUnitDays, noUnit.derivedByDay["2027-05-31"]], [7, [], undefined], "keepHolidayUnit false: Mon 5/31 is no derived day");
  blocked(R.eligibility(makeCtx({ eastDerived: [wk("2027-05-24", P)], groupRules: gr({ keepHolidayUnit: false }), schedule: Object.fromEntries(["2027-05-24", "2027-05-25", "2027-05-26", "2027-05-27", "2027-05-28", "2027-05-29", "2027-05-30"].map(d => [d, { primary: FIERCE, primaryLocked: true, backup: null, backupLocked: false, source: "east-derived" }])) }), "2027-05-31", P, FIERCE, { allHard: true }), "max-consecutive:7", "...and his run limit refuses him there, the 11/11 finding");
  eq(dctx([wk("2027-05-24", P)], [vac("2027-05-31", "2027-05-31")], { groupRules: gr({ keepHolidayUnit: false }) }).derivedVacationYields.map(y => y.day), ["2027-05-29", "2027-05-30"], "keepHolidayUnit false, vacation on the unit's Monday: the unit still yields whole");
  // a non-boolean - even a falsy 0 - or a missing switch never turns a reading off (only exactly false does)
  eq(dctx([wk("2027-05-24", P)], [], { groupRules: gr({ keepHolidayUnit: 0 }) }).derivedUnitDays.length, 1, "keepHolidayUnit 0 is not false: still on");
}

step("derived weeks: the review's findings (11/11) - a unit someone else holds, two weeks in different roles with a vacation, malformed data");
{
  const wk = (monday, role, id) => ({ weekMonday: monday, surgeonId: id || FIERCE, silvisRole: role });
  const vac = (start, end) => ({ person_id: FIERCE, start_date: start, end_date: end });
  const row = (primary, backup, lockP, lockB, extra) => Object.assign({ primary: primary || null, backup: backup || null, primaryLocked: !!lockP, backupLocked: !!lockB, source: "manual", externalCover: null }, extra || {});
  const noHeld = (e, msg) => lacks(e.hard.concat(e.conflicts || []), "derived-lock-held", msg);

  // (B1) the unit stays with him only while it IS his. When every unit day of his week is held by someone else in that role
  // (a hand lock, a trade, a published row), the unit belongs to that holder: the day the unit added is no derived day of
  // his - the unit's one-holder rule decides it, as it did before 11/11. Read LIVE from ctx.schedule (the generator's
  // working copy during a run), never frozen at buildContext.
  [true, false].forEach(lock => {
    const how = lock ? "locked" : "published, not locked";
    const taken = makeCtx({ schedule: { "2027-05-29": row(ACTON, null, lock), "2027-05-30": row(ACTON, null, lock) }, eastDerived: [wk("2027-05-24", P)] });
    eq(taken.derivedUnitDays.map(x => x.day), ["2027-05-31"], "Acton holds Sat + Sun (" + how + "): the context still names the day the unit adds (who holds the unit is read live)");
    [KHAN, BURCHETT, ACTON, PHILIP].forEach(id => noHeld(R.eligibility(taken, "2027-05-31", P, id, { allHard: true }), "Acton holds Sat + Sun (" + how + "): Mon 5/31 primary is not held for Fierce - " + id));
    const eF = R.eligibility(taken, "2027-05-31", P, FIERCE, { allHard: true });
    ok(eF.lockHolder !== true, "...and Fierce is no lock holder there (" + how + "): " + JSON.stringify(eF.hard));
    lacks(eF.hard, "east-busy", "...nor East-busy: his East week ended Sunday");
    lacks(R.eligibility(taken, "2027-05-31", B, FIERCE, { allHard: true }).hard, "derived-lock", "...and no derived lock keeps him out of backup that Monday");
  });
  // the days of his week itself are judged as before: a LOCKED row of someone else overrides the derived lock there, an
  // unlocked one is a collision the report names
  const lockedA = makeCtx({ schedule: { "2027-05-29": row(ACTON, null, true), "2027-05-30": row(ACTON, null, true), "2027-05-31": row(ACTON, null, false) }, eastDerived: [wk("2027-05-24", P)] });
  eq(R.eastConflicts(lockedA, ["2027-05-29", "2027-05-30", "2027-05-31"]).map(c => c.day + " " + c.reasons.join("+")), ["2027-05-29 derived-lock-held:" + FIERCE, "2027-05-30 derived-lock-held:" + FIERCE], "the East conflict report names Sat and Sun (his East week) and not the Monday the unit had added");
  // (the re-check, 11/11) ...nor when he himself is the BACKUP on that Monday: no 'derived-lock:primary' on his row there
  const lockedB = makeCtx({ schedule: { "2027-05-29": row(ACTON, null, true), "2027-05-30": row(ACTON, null, true), "2027-05-31": row(ACTON, FIERCE, false, false) }, eastDerived: [wk("2027-05-24", P)] });
  eq(R.eastConflicts(lockedB, ["2027-05-31"]), [], "Mon 5/31 with Acton primary and Fierce backup: nothing to report - the day is no derived day of his once the unit is Acton's");
  eq(R.eastConflicts(makeCtx({ schedule: { "2027-05-31": row(ACTON, FIERCE, false, false) }, eastDerived: [wk("2027-05-24", P)] }), ["2027-05-31"]).map(c => c.role + " " + c.reasons.join("+")), ["primary derived-lock-held:" + FIERCE, "backup derived-lock:primary"], "...while with the unit still his (Sat + Sun open) the added Monday IS reported in both roles: Acton holds his derived primary, and he is the backup there");
  // only ONE of the two days is someone else's: the unit is still his where he holds it - the added day stands
  const part = makeCtx({ schedule: { "2027-05-29": row(ACTON, null, true) }, eastDerived: [wk("2027-05-24", P)] });
  blocked(R.eligibility(part, "2027-05-31", P, ACTON, { allHard: true }), "derived-lock-held:" + FIERCE, "Acton locked on Sat only: Sun is still Fierce's, so Mon stays held for him");
  eq(R.eligibility(part, "2027-05-31", P, FIERCE).lockHolder, true, "...and he is the lock holder on Monday");
  // he himself locked into the OTHER role on the unit's days of his week: the derived primary is overridden there, so the
  // unit is not his as primary and Monday is not added
  // (the re-check, 11/11: primary left OPEN on both days, so only "he is locked into the other role" can answer)
  const flipped = makeCtx({ schedule: { "2027-05-29": row(null, FIERCE, false, true), "2027-05-30": row(null, FIERCE, false, true) }, eastDerived: [wk("2027-05-24", P)] });
  eq(R.derivedUnitLost(flipped, flipped.schedule, "2027-05-31", P, FIERCE), true, "he is locked as backup on Sat + Sun, their primary open: the unit is not his as primary");
  eq(R.derivedUnitLost(makeCtx({ schedule: { "2027-05-29": row(null, FIERCE, false, false), "2027-05-30": row(null, FIERCE, false, false) }, eastDerived: [wk("2027-05-24", P)] }), { "2027-05-29": row(null, FIERCE, false, false), "2027-05-30": row(null, FIERCE, false, false) }, "2027-05-31", P, FIERCE), false, "...an UNLOCKED backup row of his overrides nothing (rdDerivedOverridden's own reading)");
  noHeld(R.eligibility(flipped, "2027-05-31", P, KHAN, { allHard: true }), "he is hand-locked as BACKUP on Sat + Sun: Mon primary is not held for him");
  // an outside cover on the unit's days of his week
  const cover = makeCtx({ schedule: { "2027-05-29": row(null, null, false, false, { externalCover: "locums" }), "2027-05-30": row(null, null, false, false, { externalCover: "locums" }) }, eastDerived: [wk("2027-05-24", P)] });
  noHeld(R.eligibility(cover, "2027-05-31", P, ACTON, { allHard: true }), "an outside cover holds Sat + Sun primary: Mon is not held for Fierce");
  // an open or unwritten Sat / Sun is not 'held by someone else': the unit is his and Monday stays his
  blocked(R.eligibility(makeCtx({ schedule: { "2027-05-29": row(null, KHAN), "2027-05-30": row(null, KHAN) }, eastDerived: [wk("2027-05-24", P)] }), "2027-05-31", P, ACTON, { allHard: true }), "derived-lock-held:" + FIERCE, "Sat + Sun primary open (someone is backup): the unit is still his");
  // the backup week and Labor Day: Khan holds the unit's backup on Sat + Sun
  const labTaken = makeCtx({ schedule: { "2027-09-04": row(ACTON, KHAN, false, true), "2027-09-05": row(ACTON, KHAN, false, true) }, eastDerived: [wk("2027-08-30", B)] });
  noHeld(R.eligibility(labTaken, "2027-09-06", B, KHAN, { allHard: true }), "Labor Day: Khan holds the backup on Sat + Sun - Mon backup is not held for Fierce");
  lacks(R.eligibility(labTaken, "2027-09-06", P, FIERCE, { allHard: true }).hard, "east-busy", "...and that Monday is no East day of his: Silvis primary is not refused as East-busy");
  blocked(R.eligibility(labTaken, "2027-09-05", P, FIERCE, { allHard: true }), "east-busy", "...while Sun 9/5, inside his East primary week, still is");
  // a week that STARTS on the holiday Monday: the added days are Sat + Sun, the unit day of his week is Monday
  const startTaken = makeCtx({ schedule: { "2027-05-31": row(ACTON, null, true) }, eastDerived: [wk("2027-05-31", P)] });
  ["2027-05-29", "2027-05-30"].forEach(d => noHeld(R.eligibility(startTaken, d, P, ACTON, { allHard: true }), "Acton locked on Mon 5/31 (the unit day of Fierce's week): " + d + " is not held for Fierce"));
  // the generator asks the same question of its own working copy: derivedUnitLost(ctx, schedule, day, role, id)
  eq(typeof R.derivedUnitLost, "function", "rules.js exports derivedUnitLost");
  const mem = makeCtx({ schedule: {}, eastDerived: [wk("2027-05-24", P)] });
  eq([R.derivedUnitLost(mem, {}, "2027-05-31", P, FIERCE), R.derivedUnitLost(mem, { "2027-05-29": row(ACTON), "2027-05-30": row(ACTON) }, "2027-05-31", P, FIERCE), R.derivedUnitLost(mem, { "2027-05-29": row(ACTON) }, "2027-05-31", P, FIERCE), R.derivedUnitLost(mem, { "2027-05-29": row(ACTON), "2027-05-30": row(ACTON) }, "2027-05-30", P, FIERCE), R.derivedUnitLost(mem, { "2027-05-29": row(ACTON), "2027-05-30": row(ACTON) }, "2027-05-31", B, FIERCE)],
    [false, true, false, false, false], "derivedUnitLost: only a day the unit ADDED, in the role it added, and only when every unit day of his week is someone else's");
  eq(mem.derivedUnitBase["2027-05-31|" + P + "|" + FIERCE], { base: ["2027-05-29", "2027-05-30"], weekMonday: "2027-05-24" }, "ctx.derivedUnitBase: the unit days of his week behind the added day, and that week's Monday");

  // (B2) two derived weeks in different roles meeting on one unit AND a vacation inside it: the unit is one piece for each
  // role - both yield on its days and the unit is planned like any other (before: only the vacation day yielded and four
  // slots were left that nobody could hold)
  const dv = makeCtx({ schedule: {}, eastDerived: [wk("2027-08-30", B), wk("2027-09-06", P)], timeOffRows: [vac("2027-09-05", "2027-09-05")] });
  eq(dv.derivedVacationYields.map(y => y.day + " " + y.role + " " + y.reason + " " + y.unit), ["2027-09-04 backup holiday-unit Labor Day", "2027-09-05 backup time-off Labor Day", "2027-09-06 primary holiday-unit Labor Day"], "backup week 8/30 + primary week 9/6 with a vacation on Sun 9/5: the Labor Day unit yields in both roles");
  eq([dv.derivedByDay["2027-09-04"], dv.derivedByDay["2027-09-05"], dv.derivedByDay["2027-09-06"], dv.derivedByDay["2027-09-07"], dv.derivedByDay["2027-09-03"]], [undefined, undefined, undefined, { primary: FIERCE }, { backup: FIERCE }], "the unit's three days hold no derived slot; Fri 9/3 and Tue 9/7 stay his");
  [KHAN, BURCHETT, ACTON, PHILIP].forEach(id => ["2027-09-04", "2027-09-05", "2027-09-06"].forEach(d => [P, B].forEach(role => noHeld(R.eligibility(dv, d, role, id, { allHard: true }), "the yielded unit is open to the others: " + d + " " + role + " " + id))));
  // ...without a vacation the two weeks keep their own days, as before (a warning; Faraz decides the unit by hand)
  const dn = makeCtx({ schedule: {}, eastDerived: [wk("2027-08-30", B), wk("2027-09-06", P)] });
  eq([dn.derivedVacationYields, dn.derivedUnitDays, dn.per[FIERCE].derived["2027-09-05"], dn.per[FIERCE].derived["2027-09-06"]], [[], [], B, P], "no vacation: no yield, no added day, each week keeps its role");
  ok(dn.warnings.filter(w => /Labor Day/.test(w) && /both roles/.test(w)).length === 1, "...with ONE warning: " + JSON.stringify(dn.warnings.filter(w => /Labor/.test(w))));

  // (review C) the East-busy reading of a yielded day, bound on both of its conditions: only a yielded Silvis BACKUP (an
  // East PRIMARY week) keeps him out of Silvis primary - a yielded Silvis primary (an East backup week) does not - and
  // only while the group's noOperatingElsewhereWhilePrimary rule is on
  const yp = makeCtx({ schedule: {}, eastDerived: [wk("2027-05-24", P)], timeOffRows: [vac("2027-05-31", "2027-05-31")] });
  eq(yp.per[FIERCE].derivedYield["2027-05-29"], P, "primary week of 5/24, vacation on Memorial Day Monday: Sat 5/29 yields as primary");
  lacks(R.eligibility(yp, "2027-05-29", P, FIERCE, { allHard: true }).hard, "east-busy", "...and his East BACKUP week does not make him East-busy for Silvis primary that day");
  const grOff = clone(seed.groupRules); grOff.noOperatingElsewhereWhilePrimary = false;
  const yb = (g) => makeCtx(Object.assign({ schedule: {}, eastDerived: [wk("2027-08-30", B)], timeOffRows: [vac("2027-09-06", "2027-09-06")] }, g ? { groupRules: g } : {}));
  blocked(R.eligibility(yb(), "2027-09-04", P, FIERCE, { allHard: true }), "east-busy", "backup week of 8/30, Sat 9/4 yielded with the unit: East-busy for Silvis primary (the rule is on)");
  lacks(R.eligibility(yb(grOff), "2027-09-04", P, FIERCE, { allHard: true }).hard, "east-busy", "...and not when noOperatingElsewhereWhilePrimary is off");

  // (B7) a trailingEdgeRoles that is no list must not lose the whole context (it is read at build time since 11/11). The
  // re-check (11/11): read as ["primary"] ONCE, in buildContext, for every reader - the planner's reading - so eligibility
  // still names the day before the vacation (and with yieldDayBefore on the yield agrees with it - both run below) and
  // nothing throws later (a string used to "work" by
  // String.indexOf, a number or an object threw at the first day before a vacation)
  [{ primary: true }, 7, "primary", "backup", null, undefined].forEach(bad => [true, false].forEach(edge => {
    const g = clone(seed.groupRules); g.dayBeforeRules.trailingEdgeRoles = bad; g.eastFeed.derivedWeeks = Object.assign({}, g.eastFeed.derivedWeeks, { yieldDayBefore: edge });
    const tag = "trailingEdgeRoles " + JSON.stringify(bad) + (edge ? " with yieldDayBefore on" : "");
    let built = null, threw = null, e1 = null;
    try { built = makeCtx({ schedule: {}, eastDerived: [wk("2027-03-29", P)], timeOffRows: [vac("2027-04-01", "2027-04-07")], groupRules: g }); e1 = R.eligibility(built, "2027-03-31", P, FIERCE, { allHard: true }); } catch (e) { threw = e; }
    ok(!threw && built && built.per, tag + ": the context builds and eligibility answers" + (threw ? " - threw " + threw.message : ""));
    if (threw) return;
    eq(built.trailingEdgeRoles, ["primary"], tag + " reads as [primary]");
    eq(built.derivedVacationYields.map(y => y.day + " " + y.reason).slice(0, 2), edge ? ["2027-03-31 day-before-vacation", "2027-04-01 time-off"] : ["2027-04-01 time-off", "2027-04-02 time-off"], tag + ": " + (edge ? "the day before yields with the vacation days" : "the vacation days yield and the day before stays his"));
    has(e1.hard, "day-before-vacation", tag + ": eligibility names the day before for primary" + (edge ? ", as the yield does" : ""));
    eq(built.warnings.filter(w => /trailingEdgeRoles/.test(w)).length, bad === null || bad === undefined ? 0 : 1, tag + ": " + (bad === null || bad === undefined ? "no warning for an absent key" : "one warning names the bad value"));
  }));
  eq(makeCtx({ schedule: {}, groupRules: Object.assign(clone(seed.groupRules), { dayBeforeRules: Object.assign({}, seed.groupRules.dayBeforeRules, { trailingEdgeRoles: [] }) }) }).trailingEdgeRoles, [], "an EMPTY list is a list: no role trails (as before)");

  // (B8) another surgeon's derived slot is never taken by a unit: Fierce's primary week 5/24 and a second surgeon derived as
  // primary from Mon 5/31 - each keeps his own days, with a warning each way
  const two = makeCtx({ schedule: {}, eastDerived: [wk("2027-05-24", P), wk("2027-05-31", P, KHAN)] });
  eq([two.derivedUnitDays, two.derivedByDay["2027-05-30"], two.derivedByDay["2027-05-31"]], [[], { primary: FIERCE }, { primary: KHAN }], "two derived surgeons meeting on Memorial Day: nobody's day is taken");
  eq(two.warnings.filter(w => /by his own derived week - not added/.test(w)).length, 3, "...three warnings (Mon for Fierce; Sat and Sun for the other): " + JSON.stringify(two.warnings.filter(w => /not added/.test(w))));
}

/* ------------------------------------------------ derived weeks: what the next Generate will seed (Faraz 11/12) */
// Faraz 11/12: "The app shows the areas shaded that are his primary shifts but not his initials" - chosen: show them,
// without writing anything. derivedPending(ctx, schedule, day) names the derived surgeon of each role the schedule does
// not hold yet (the slot genSeedLocks seeds at the next Generate); the calendar and the offer painter draw it as held.
step("derived weeks: derivedPending - the slots the next Generate seeds, for display only (Faraz 11/12)");
{
  const wk = (monday, role, id) => ({ weekMonday: monday, surgeonId: id || FIERCE, silvisRole: role });
  const row = (primary, backup, lockP, lockB, extra) => Object.assign({ primary: primary || null, backup: backup || null, primaryLocked: !!lockP, backupLocked: !!lockB, source: "manual", externalCover: null }, extra || {});
  const none = { primary: null, backup: null };
  eq(typeof R.derivedPending, "function", "rules.js exports derivedPending");
  const c = makeCtx({ schedule: {}, eastDerived: [wk("2027-03-29", P), wk("2027-04-19", B)] });
  eq(R.derivedPending(c, {}, "2027-03-31"), { primary: FIERCE, backup: null }, "a day of his primary week with no row: primary is pending for him");
  eq(R.derivedPending(c, {}, "2027-04-21"), { primary: null, backup: FIERCE }, "a day of his backup week: backup is pending");
  eq(R.derivedPending(c, {}, "2027-04-07"), none, "a day outside every derived week: nothing");
  eq(R.derivedPending(c, undefined, "2027-03-31"), { primary: FIERCE, backup: null }, "no schedule at all reads as no rows");
  // a row that holds the role - anyone, he himself included - shows itself: nothing is pending
  eq(R.derivedPending(c, { "2027-03-31": row(FIERCE, null, true) }, "2027-03-31"), none, "he holds it already: the row shows him");
  eq(R.derivedPending(c, { "2027-03-31": row(ACTON, null, false) }, "2027-03-31"), none, "someone else holds it: the row shows that holder");
  eq(R.derivedPending(c, { "2027-03-31": row(null, KHAN) }, "2027-03-31"), { primary: FIERCE, backup: null }, "a row with only the OTHER role held by someone else: still pending");
  eq(R.derivedPending(c, { "2027-03-31": row(null, null, false, false, { externalCover: "locums" }) }, "2027-03-31"), none, "an outside cover holds the primary");
  eq(R.derivedPending(c, { "2027-04-21": row(null, null, false, false, { externalCover: "locums" }) }, "2027-04-21"), { primary: null, backup: FIERCE }, "...which says nothing about a pending backup");
  eq(R.derivedPending(c, { "2027-03-31": row(null, FIERCE) }, "2027-03-31"), none, "he holds the other role that day: never both");
  eq(R.derivedPending(c, { "2027-04-21": row(FIERCE, null) }, "2027-04-21"), none, "...the same for a backup week: he is that day's primary");
  // his vacation: a vacation day has left the derived days; the day before stays his (11/12)
  const v = makeCtx({ schedule: {}, eastDerived: [wk("2027-03-29", P)], timeOffRows: [{ person_id: FIERCE, start_date: "2027-04-01", end_date: "2027-04-07" }] });
  eq([R.derivedPending(v, {}, "2027-03-31"), R.derivedPending(v, {}, "2027-04-01")], [{ primary: FIERCE, backup: null }, none], "the day before his vacation is pending, a vacation day is not");
  // a holiday unit: the day it adds is pending while the unit is his, and not once the unit is someone else's
  const m = makeCtx({ schedule: {}, eastDerived: [wk("2027-05-24", P)] });
  eq(R.derivedPending(m, {}, "2027-05-31"), { primary: FIERCE, backup: null }, "Memorial Day Monday, the day the unit adds");
  eq(R.derivedPending(m, { "2027-05-29": row(ACTON), "2027-05-30": row(ACTON) }, "2027-05-31"), none, "...not when Acton holds the unit's Sat + Sun (derivedUnitLost)");
  eq(R.derivedPending(m, { "2027-05-29": row(ACTON) }, "2027-05-31"), { primary: FIERCE, backup: null }, "...still his when only Saturday is someone else's");
  // one derived surgeon per role on one day
  const two = makeCtx({ schedule: {}, eastDerived: [wk("2027-03-29", P), wk("2027-03-29", B, KHAN)] });
  eq(R.derivedPending(two, {}, "2027-03-30"), { primary: FIERCE, backup: KHAN }, "two derived surgeons, one per role");
  eq(R.derivedPending(two, { "2027-03-30": row(null, ACTON) }, "2027-03-30"), { primary: FIERCE, backup: null }, "...each role judged on its own");
  // display only: no context / no map answers nothing, and the context is never written
  eq([R.derivedPending({}, {}, "2027-03-31"), R.derivedPending(null, {}, "2027-03-31")], [none, none], "no context or no map: nothing pending");
  const before = JSON.stringify([c.derivedByDay, c.per[FIERCE].derived]);
  const sched = { "2027-03-31": row(ACTON) }, schedBefore = JSON.stringify(sched);
  R.derivedPending(c, sched, "2027-03-31");
  eq([JSON.stringify([c.derivedByDay, c.per[FIERCE].derived]), JSON.stringify(sched)], [before, schedBefore], "it reads - the context and the schedule are as they were");
  // ...and eligibility does not read it: his own pending day answers as before (the lock holder), everyone else is held out
  eq([R.eligibility(c, "2027-03-31", P, FIERCE).lockHolder, R.eligibility(c, "2027-03-31", P, ACTON, { allHard: true }).hard.indexOf("derived-lock-held:" + FIERCE) >= 0], [true, true], "eligibility is unchanged on a pending day");
}

step("Prompt 37 (Faraz 11/22): rules.backupTargetFor - an explicit backup target counts for the days in town");
{
  // "A month's target shrinks in proportion to the days he's away." Made-up numbers and dates (set on a copy of the seed's
  // rules - the seed itself carries Khan's 10 since 11/30, Prompt 41 decision 4): June 2027 has 30 days, July 31. timeOffRows: [] replaces the seed's rows, so every
  // away day below is the test's own.
  const sr37 = (mt) => { const s = clone(seed.surgeonRules); s[KHAN].monthlyTarget = mt; return s; };
  const c37 = (mt, extras) => makeCtx(Object.assign({ schedule: {}, timeOffRows: [], surgeonRules: sr37(mt) }, extras || {}));
  const JUN = "2027-06", off = (a, b, id) => ({ person_id: id || KHAN, start_date: a, end_date: b });
  // only an object with a finite number in `backup` is a backup target
  eq([null, 6, { primary: 4 }, { backup: "12" }, { backup: null }, { backup: Infinity }, { backup: NaN }, [12]].map((mt) => R.backupTargetFor(c37(mt), KHAN, JUN)), [null, null, null, null, null, null, null, null], "no backup target: null, a plain number (that is a PRIMARY target), { primary } alone, a string, a null, a non-finite number, an array");
  eq([{ backup: 12 }, { primary: null, backup: 12 }, { primary: 4, backup: 12 }].map((mt) => R.backupTargetFor(c37(mt), KHAN, JUN)), [1, 2, 3].map(() => ({ asked: 12, days: 30, away: 0, target: 12 })), "the three shapes that carry one - { backup }, { primary: null, backup }, { primary, backup }; nobody away: the number as set");
  // time off: 6/1 - 6/10 is 10 of the 30 days -> 12 x 20 / 30 = 8; rows that overlap count a day once (6/1 - 6/12: 12 days)
  eq(R.backupTargetFor(c37({ backup: 12 }, { timeOffRows: [off("2027-06-01", "2027-06-10")] }), KHAN, JUN), { asked: 12, days: 30, away: 10, target: 8 }, "10 of 30 days away: 12 x 20 / 30 = 8");
  eq(R.backupTargetFor(c37({ backup: 12 }, { timeOffRows: [off("2027-06-01", "2027-06-10"), off("2027-06-08", "2027-06-12")] }), KHAN, JUN), { asked: 12, days: 30, away: 12, target: 7.2 }, "two overlapping rows: 12 distinct days away, 12 x 18 / 30 = 7.2");
  // a row across the month's end counts its days inside each month: 6/26 - 7/5 is 5 days of June and 5 of July
  const cross = c37({ backup: 12 }, { timeOffRows: [off("2027-06-26", "2027-07-05")] });
  eq([R.backupTargetFor(cross, KHAN, JUN), R.backupTargetFor(cross, KHAN, "2027-07"), R.backupTargetFor(cross, KHAN, "2027-08")], [{ asked: 12, days: 30, away: 5, target: 10 }, { asked: 12, days: 31, away: 5, target: 10.1 }, { asked: 12, days: 31, away: 0, target: 12 }], "a row across two months: June 12 x 25 / 30 = 10, July 12 x 26 / 31 = 10.1, August untouched");
  // the whole month away is 0, never null; one decimal; a 0 stays 0 and a negative number reads 0
  eq(R.backupTargetFor(c37({ backup: 12 }, { timeOffRows: [off("2027-05-28", "2027-07-02")] }), KHAN, JUN), { asked: 12, days: 30, away: 30, target: 0 }, "away the whole month: target 0");
  eq([R.backupTargetFor(c37({ backup: 7 }, { timeOffRows: [off("2027-06-01", "2027-06-10")] }), KHAN, JUN).target, R.backupTargetFor(c37({ backup: 0 }), KHAN, JUN).target, R.backupTargetFor(c37({ backup: -3 }), KHAN, JUN).target], [4.7, 0, 0], "7 x 20 / 30 = 4.67 reads 4.7; 0 stays 0; a negative number reads 0");
  // another surgeon's time off is not his
  eq(R.backupTargetFor(c37({ backup: 12 }, { timeOffRows: [off("2027-06-01", "2027-06-10", ACTON)] }), KHAN, JUN), { asked: 12, days: 30, away: 0, target: 12 }, "a colleague's vacation does not prorate his number");
  // his East ranges: away and unreviewed days are away days, a range reviewed home is not; a day that is both a time_off
  // day and a range day counts once. 6/14 - 6/17 away (4) + 6/21 - 6/24 unreviewed (4) + time off 6/17 - 6/18 (6/18 adds 1)
  // = 9 days; 6/28 - 6/29 home adds none -> 12 x 21 / 30 = 8.4
  const rg37 = [{ start: "2027-06-14", end: "2027-06-17" }, { start: "2027-06-21", end: "2027-06-24" }, { start: "2027-06-28", end: "2027-06-29" }];
  const ev37 = c37({ backup: 12 }, { eastVacationRanges: { [KHAN]: rg37 }, eastVacationReviews: [{ person_id: KHAN, start: rg37[0].start, end: rg37[0].end, decision: "away" }, { person_id: KHAN, start: rg37[2].start, end: rg37[2].end, decision: "home" }], timeOffRows: [off("2027-06-17", "2027-06-18")] });
  eq(ev37.per[KHAN].eastVacationRanges.map((r) => r.state), ["away", "unreviewed", "home"], "the three ranges read away / unreviewed / home");
  eq(R.backupTargetFor(ev37, KHAN, JUN), { asked: 12, days: 30, away: 9, target: 8.4 }, "East ranges: away + unreviewed + his own time off = 9 distinct days (home adds none): 12 x 21 / 30 = 8.4");
  // the away days are exactly the days eligibility() refuses him as time off - the two can never disagree
  { const md = []; for (let d = 1; d <= 30; d++) md.push(JUN + "-" + (d < 10 ? "0" : "") + d);
    eq(md.filter((d) => R.eligibility(ev37, d, B, KHAN, { allHard: true }).hard.some((h) => h.indexOf("time-off:") === 0)).length, 9, "the 9 away days are the days eligibility() answers time-off for his backup"); }
  // never a throw: an unknown surgeon, a month that is not 'YYYY-MM', no context
  const c12 = c37({ backup: 12 });
  eq([R.backupTargetFor(c12, "nobody", JUN), R.backupTargetFor(c12, KHAN, "2027-6"), R.backupTargetFor(c12, KHAN, "2027-13"), R.backupTargetFor(c12, KHAN, "2027-06-01"), R.backupTargetFor(c12, KHAN, null), R.backupTargetFor(null, KHAN, JUN), R.backupTargetFor({}, KHAN, JUN)], [null, null, null, null, null, null, null], "an unknown surgeon, a malformed month, no context: null");
  // his East CALL days are in-town days (Faraz: "count as in town"): a published busy day, a day an override added and
  // his standing 12/24 - 12/25 are never away days, whatever East blocks - only vacations are
  const busy37 = c37({ backup: 12 }, { eastBusyDays: { [KHAN]: ["2027-06-08", "2027-06-09", "2027-06-12"] }, eastOverrides: { [KHAN]: { "2027-06-15": true } } });
  ok(busy37.per[KHAN].eastBusy.has("2027-06-08") && busy37.per[KHAN].eastBusy.has("2027-06-15"), "fixture: 6/8 and the override day 6/15 are East call days of his");
  eq(R.backupTargetFor(busy37, KHAN, JUN), { asked: 12, days: 30, away: 0, target: 12 }, "four East call days in June (three published, one added by an override): none is an away day - the number as set");
  eq(R.standingEastDays(c12, KHAN, "2027-12-01", "2027-12-31"), ["2027-12-24", "2027-12-25"], "fixture: his standing East days in December");
  eq(R.backupTargetFor(c12, KHAN, "2027-12"), { asked: 12, days: 31, away: 0, target: 12 }, "his standing East days 12/24 - 12/25 are not away days either");
  // a month the schedule covers only in part (the generator's inPlay: the days in the range or already holding a backup):
  // only those days count. June 1 - 10 in play: 12 x 10 / 30 = 4; with time off 6/8 - 6/12 three of the ten are away
  // days (6/8, 6/9, 6/10 - 6/11 and 6/12 are not in play): 12 x 7 / 30 = 2.8
  const first10 = []; for (let d = 1; d <= 10; d++) first10.push(JUN + "-" + (d < 10 ? "0" : "") + d);
  const all30 = []; for (let d = 1; d <= 30; d++) all30.push(JUN + "-" + (d < 10 ? "0" : "") + d);
  eq(R.backupTargetFor(c12, KHAN, JUN, first10), { asked: 12, days: 30, away: 0, target: 4, counted: 10 }, "10 of June's 30 days in play: 12 x 10 / 30 = 4, counted 10");
  eq(R.backupTargetFor(c37({ backup: 12 }, { timeOffRows: [off("2027-06-08", "2027-06-12")] }), KHAN, JUN, first10), { asked: 12, days: 30, away: 3, target: 2.8, counted: 10 }, "...three of the ten away (the two away days outside the ten do not count): 12 x 7 / 30 = 2.8");
  eq(R.backupTargetFor(c12, KHAN, JUN, all30), { asked: 12, days: 30, away: 0, target: 12 }, "every day in play is the whole month: no `counted` key, the number as set");
  eq(R.backupTargetFor(c12, KHAN, JUN, ["2027-06-01", "2027-06-01", "2027-07-01", "2027-05-31", "junk", null]), { asked: 12, days: 30, away: 0, target: 0.4, counted: 1 }, "a day listed twice counts once; days of other months and junk are not days of this month: 12 x 1 / 30 = 0.4");
  eq(R.backupTargetFor(c12, KHAN, JUN, []), { asked: 12, days: 30, away: 0, target: 0, counted: 0 }, "no day in play: 0");
  eq(["2027-06-01", { "2027-06-01": true }, 10, true].map((v) => R.backupTargetFor(c12, KHAN, JUN, v)), [1, 2, 3, 4].map(() => ({ asked: 12, days: 30, away: 0, target: 12 })), "an inPlay that is not an array is ignored (the whole month counts)");
  // a number above the days of the month reads as the days of the month (a backup every day he is in town); asked stays as set
  eq([R.backupTargetFor(c37({ backup: 40 }), KHAN, JUN), R.backupTargetFor(c37({ backup: 40 }, { timeOffRows: [off("2027-06-01", "2027-06-10")] }), KHAN, JUN), R.backupTargetFor(c37({ backup: 30 }), KHAN, JUN), R.backupTargetFor(c37({ backup: 1e300 }), KHAN, "2027-02")],
    [{ asked: 40, days: 30, away: 0, target: 30 }, { asked: 40, days: 30, away: 10, target: 20 }, { asked: 30, days: 30, away: 0, target: 30 }, { asked: 1e300, days: 28, away: 0, target: 28 }], "40 in a 30-day month reads 30 (20 with ten days away); 30 is 30; an absurd number reads the month's days, never Infinity");
  // his HARD backup cap wins: a target above backupCap.perMonthDays is the cap (and says so); below it nothing changes
  const cap37 = (mt, extras) => { const s = sr37(mt); s[KHAN].backupCap = { perMonthDays: 7 }; return makeCtx(Object.assign({ schedule: {}, timeOffRows: [], surgeonRules: s }, extras || {})); };
  eq(R.backupTargetFor(cap37({ backup: 12 }), KHAN, JUN), { asked: 12, days: 30, away: 0, target: 7, cap: 7 }, "backup cap 7 and a number 12: the target is the cap 7");
  eq(R.backupTargetFor(cap37({ backup: 12 }, { timeOffRows: [off("2027-06-01", "2027-06-10")] }), KHAN, JUN), { asked: 12, days: 30, away: 10, target: 7, cap: 7 }, "...also when the prorated number (8) is above the cap");
  eq(R.backupTargetFor(cap37({ backup: 12 }, { timeOffRows: [off("2027-06-01", "2027-06-20")] }), KHAN, JUN), { asked: 12, days: 30, away: 20, target: 4 }, "...a prorated number below the cap (12 x 10 / 30 = 4) is untouched: no cap key");
  eq(R.backupTargetFor(cap37({ backup: 7 }), KHAN, JUN), { asked: 7, days: 30, away: 0, target: 7 }, "a number AT the cap is not 'stopped' by it: no cap key");
  blocked(R.eligibility(cap37({ backup: 12 }, { schedule: { "2027-06-01": { backup: KHAN }, "2027-06-02": { backup: KHAN }, "2027-06-03": { backup: KHAN }, "2027-06-07": { backup: KHAN }, "2027-06-08": { backup: KHAN }, "2027-06-09": { backup: KHAN }, "2027-06-10": { backup: KHAN } } }), "2027-06-14", B, KHAN), "backup-cap:7", "...and the cap it follows is the hard one eligibility() enforces (an 8th backup day is refused)");
  // a value that is no number is ignored by every reader - with ONE buildContext warning, so a number typed as text never
  // reads silently as no target; the valid shapes raise none
  eq(["12", { backup: "12" }, [12], true, { primary: "4", backup: 12 }].map((mt) => c37(mt).warnings.filter((w) => /monthlyTarget/.test(w)).length), [1, 1, 1, 1, 1], "a string, a string member, an array, true, a string beside a number: one monthlyTarget warning each");
  ok(/surgeonRules\.s1\.monthlyTarget = \{"backup":"12"\} is not a number or \{ primary, backup \} with numbers \(Prompt 37\)/.test(c37({ backup: "12" }).warnings.join("\n")), "the warning names the key and the value: " + JSON.stringify(c37({ backup: "12" }).warnings));
  eq([undefined, null, 6, { primary: 4 }, { backup: 12 }, { primary: null, backup: 12 }, { primary: 4, backup: 12 }, {}, { backup: null }, -3, { backup: -3 }].map((mt) => c37(mt).warnings.length), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], "absent, null, a number, { primary }, { backup }, both, an empty object, a null member, a negative number: no warning");
  eq(R.backupTargetFor(c37({ primary: "4", backup: 12 }), KHAN, JUN), { asked: 12, days: 30, away: 0, target: 12 }, "...and the member that IS a number is still read");
  // read-only, and on the seed Khan's 10 is the only one
  const vacBefore = JSON.stringify(Array.from(ev37.per[KHAN].vacation).sort());
  R.backupTargetFor(ev37, KHAN, JUN);
  eq(JSON.stringify(Array.from(ev37.per[KHAN].vacation).sort()), vacBefore, "it reads - his vacation set is as it was");
  // pin moved deliberately 11/30 (Prompt 41 decision 4, the seed record): the seed carries Khan's backup 10 - Setup data since
  // 11/30, in the seed so a seed apply keeps it - and nobody else's; June has no away day of his here
  eq([KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR].map((id) => R.backupTargetFor(clean, id, JUN)), [{ asked: 10, days: 30, away: 0, target: 10 }, null, null, null, null, null], "the seed carries Khan's backup target 10 and nobody else's");
  // eligibility() does not read a backup target (the generator's shares do): a backup placement answers the same with and without one
  eq(R.eligibility(c12, "2027-06-15", B, KHAN), R.eligibility(c37(null), "2027-06-15", B, KHAN), "eligibility() answers the same with and without a backup target");
  ok(c12.warnings.length === 0 && ev37.warnings.length === 0, "an object target and the East ranges raise no buildContext warning: " + JSON.stringify([c12.warnings, ev37.warnings]));
}

step("Prompt 37 (Faraz 11/22): eastFeed.backupFreeOnEastDays - a backup on his own East call day carries no shape soft");
{
  // "His Davenport 24-hour weekend days ... count as in town: he can be Silvis backup on them. So can his Davenport
  // weeknights. Nothing (East penalties, the weekend cap, run limits) may keep his backups off those days." The seed's
  // Khan: weekendStyle block, any-role limit 4, East blocks primary only. Made-up June 2027 dates (6/1 is a Tuesday:
  // Fri 6/4, 6/11, 6/18, 6/25); timeOffRows: [] so no seed vacation is in the way. The seed carries the switch ON since 11/30
  // (Prompt 41 decision 4 - the seed record): srFree(undefined) takes the key off, so every "off" run below is off by its own
  // hand, never by what the seed happens to hold.
  const srFree = (on, more) => { const s = clone(seed.surgeonRules); if (on !== undefined) s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { backupFreeOnEastDays: on }); else delete s[KHAN].eastFeed.backupFreeOnEastDays; if (more) Object.assign(s[KHAN], more); return s; };
  const cF = (on, extras, more) => makeCtx(Object.assign({ schedule: {}, timeOffRows: [], surgeonRules: srFree(on, more) }, extras || {}));
  const SHAPE = /^(backup-after-primary|long-run:|short-rest:|back-to-back-weekend|pattern-mismatch:)/;
  const shape = (r) => r.soft.filter((s) => SHAPE.test(s.reason)), rest = (r) => r.soft.filter((s) => !SHAPE.test(s.reason));
  // pin moved deliberately 11/30 (the seed record): the seed carries the switch on for Khan; the off baseline is explicit
  eq(seed.surgeonRules[KHAN].eastFeed.backupFreeOnEastDays, true, "the seed carries the switch on for Khan (Setup data, on since 11/30 - Prompt 41 decision 4; in the seed so a seed apply keeps it)");
  ok(!("backupFreeOnEastDays" in srFree(undefined)[KHAN].eastFeed) && srFree(false)[KHAN].eastFeed.backupFreeOnEastDays === false, "srFree(undefined) has no key (off), srFree(false) is false - the off runs below never read the seed's on");
  // (A) a lone weekend backup the weekend after a whole backup weekend, on his East Saturday 6/12
  const schedA = { "2027-06-04": { backup: KHAN }, "2027-06-05": { backup: KHAN }, "2027-06-06": { backup: KHAN } }, busyA = { [KHAN]: ["2027-06-12"] };
  const aOff = R.eligibility(cF(undefined, { schedule: schedA, eastBusyDays: busyA }), "2027-06-12", B, KHAN), aOn = R.eligibility(cF(true, { schedule: schedA, eastBusyDays: busyA }), "2027-06-12", B, KHAN);
  okElig(aOff, "Khan backup on his East Saturday"); okElig(aOn, "...with the switch");
  eq(shape(aOff), [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "(A) switch off: back-to-back weekends and his whole-weekend style weigh on the East Saturday (today's reading)");
  eq([shape(aOn), rest(aOn)], [[], rest(aOff)], "(A) switch on: neither weighs on his East call day; every other soft is as it was");
  // (B) the fifth day in a row, the day after his own primary, on his East Thursday 6/24
  const schedB = { "2027-06-20": { backup: KHAN }, "2027-06-21": { backup: KHAN }, "2027-06-22": { backup: KHAN }, "2027-06-23": { primary: KHAN } }, busyB = { [KHAN]: ["2027-06-24"] };
  const bOff = R.eligibility(cF(false, { schedule: schedB, eastBusyDays: busyB }), "2027-06-24", B, KHAN), bOn = R.eligibility(cF(true, { schedule: schedB, eastBusyDays: busyB }), "2027-06-24", B, KHAN);
  eq(shape(bOff), [{ reason: "backup-after-primary", weight: 1 }, { reason: "long-run:5", weight: 3 }], "(B) switch off (an explicit false): backup after his own primary and the 5th day of an any-role run (limit 4)");
  eq([bOn.ok, shape(bOn), rest(bOn)], [true, [], rest(bOff)], "(B) switch on: neither weighs on his East call day");
  // (B2) ...and the other way round: his OTHER days do not count that backup either. Holding the East Thursday 6/24 as
  // backup, Fri 6/25 (no East call) reads a run of ONE with the switch on - the any-role run ends at the East-day backup -
  // where it read 6 days in a row without the switch (6/20 - 6/25: two over his limit of 4, weight 3 a day = 6). What is
  // left on the Friday is what it carries with no backup on the Thursday at all: the weekend before (Sun 6/20) and his
  // whole-weekend style.
  // pin moved deliberately 11/22 (Prompt 37 fix round, the two-sided reading): this read "the East-day backup still
  // counts as held" - long-run:6 on the day after with the switch ON. An independent review showed what that did: the
  // run and weekend terms the East-day backup no longer paid landed on his neighbouring days, so his total shape
  // penalty ROSE with the switch and candidates with East-day backups scored worse - run limits still worked against
  // those backups, which the decision rules out. Now such a backup is left out of his other days' run, rest and
  // back-to-back counts.
  const schedB2 = Object.assign({ "2027-06-24": { backup: KHAN } }, schedB);
  const nOff = R.eligibility(cF(false, { schedule: schedB2, eastBusyDays: busyB }), "2027-06-25", B, KHAN), nOn = R.eligibility(cF(true, { schedule: schedB2, eastBusyDays: busyB }), "2027-06-25", B, KHAN);
  eq(nOff.soft, [{ reason: "long-run:6", weight: 6 }, { reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "(B2) switch off, the day after: 6 days in a row (6/20 - 6/25), the weekend before, a lone weekend day");
  eq(nOn.soft, [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "(B2) switch on, the day after: the run ends at the East-day backup - no long-run");
  eq(nOn.soft, R.eligibility(cF(true, { schedule: schedB, eastBusyDays: busyB }), "2027-06-25", B, KHAN).soft, "(B2) ...the day reads exactly as it does with NO backup on the East Thursday");
  // the run is cut on both sides: Wed 6/23 (his primary, already held) with backups 6/20 - 6/22 before it and the East
  // Thursday + Fri 6/25 after it reads 4 in a row (6/20 - 6/23) with the switch on, 6 without
  { const schedB3 = Object.assign({ "2027-06-25": { backup: KHAN } }, schedB2);
    const wOff = R.eligibility(cF(false, { schedule: schedB3, eastBusyDays: busyB }), "2027-06-23", P, KHAN, { ignoreLocks: true }), wOn = R.eligibility(cF(true, { schedule: schedB3, eastBusyDays: busyB }), "2027-06-23", P, KHAN, { ignoreLocks: true });
    hasSoft(wOff, "long-run:6", "(B2) switch off: his primary on 6/23 sits in a 6-day run");
    lacksSoft(wOn, "long-run", "(B2) switch on: the same primary reads 4 in a row (6/20 - 6/23) - at his limit, no term; the East-day backup and the day after it are not in its run"); }
  // a day that is not an East call day is counted as ever: the same schedule with NO East call on 6/24 reads the 6-day run with the switch on
  hasSoft(R.eligibility(cF(true, { schedule: schedB2, eastBusyDays: { [KHAN]: ["2027-07-01"] } }), "2027-06-25", B, KHAN), "long-run:6", "(B2) a backup on a day that is no East call day still counts in his run");
  // ...and a PRIMARY he holds on an East call day always counts (a made-up variant where East blocks no primary)
  { const s = srFree(true); s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { eastBlocksPrimary: false });
    const sp = { "2027-06-20": { backup: KHAN }, "2027-06-21": { backup: KHAN }, "2027-06-22": { backup: KHAN }, "2027-06-23": { backup: KHAN }, "2027-06-24": { primary: KHAN } };
    hasSoft(R.eligibility(makeCtx({ schedule: sp, timeOffRows: [], surgeonRules: s, eastBusyDays: busyB }), "2027-06-25", B, KHAN), "long-run:6", "(B2) a PRIMARY held on an East call day counts in his run - only a backup is left out"); }
  // the HARD run never reads the switch. Where the group counts backup days in the hard limit (countBackupInConsecutive -
  // off on the seed), primaries Mon 6/14 + Tue 6/15 and a backup on the East Wednesday 6/16 make Thu 6/17 a 4th day in a
  // row against his hard 3 - refused with and without the switch; with the seed's own rule (primary days only) it is not
  { const schedH = { "2027-06-14": { primary: KHAN }, "2027-06-15": { primary: KHAN }, "2027-06-16": { backup: KHAN } }, busyH = { [KHAN]: ["2027-06-16"] };
    const grCount = Object.assign({}, seed.groupRules, { countBackupInConsecutive: true });
    const hardOf = (on, gr) => R.eligibility(cF(on, Object.assign({ schedule: schedH, eastBusyDays: busyH }, gr ? { groupRules: gr } : {})), "2027-06-17", P, KHAN, { allHard: true }).hard.filter((h) => h.indexOf("max-consecutive") === 0);
    eq([hardOf(true, grCount), hardOf(false, grCount)], [["max-consecutive:3"], ["max-consecutive:3"]], "(B2) backup days counted in the hard limit: the East-day backup still counts there, switch on or off");
    eq([hardOf(true), hardOf(false)], [[], []], "(B2) the seed's hard limit counts primary days only: no max-consecutive either way"); }
  // (B3) back-to-back weekends: a backup on his East Saturday 6/12 does not make the NEXT weekend a back-to-back one
  { const schedW = { "2027-06-12": { backup: KHAN } }, busyW = { [KHAN]: ["2027-06-12"] };
    const b2bOf = (on, sched) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: busyW }), "2027-06-19", B, KHAN).soft;
    eq(b2bOf(false, schedW), [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "(B3) switch off: Sat 6/19 after a held weekend day pays back-to-back (and the lone-day style term)");
    eq(b2bOf(true, schedW), [{ reason: "pattern-mismatch:block", weight: 3 }], "(B3) switch on: the East Saturday is no held weekend for his other weekends");
    eq(b2bOf(true, Object.assign({ "2027-06-13": { backup: KHAN } }, schedW)), [{ reason: "back-to-back-weekend", weight: 3 }, { reason: "pattern-mismatch:block", weight: 3 }], "(B3) ...but a day of that weekend that is no East call day (Sun 6/13) still makes it one"); }
  // the weekend-STYLE test keeps reading an East-day backup as held: his whole weekend with the East Saturday in it is his
  // whole weekend, so the Friday pays no style term - and with the Saturday not held at all it would
  { const busyW = { [KHAN]: ["2027-06-12"] }, whole = { "2027-06-12": { backup: KHAN }, "2027-06-13": { backup: KHAN } };
    lacksSoft(R.eligibility(cF(true, { schedule: whole, eastBusyDays: busyW }), "2027-06-11", B, KHAN), "pattern-mismatch", "(B3) switch on: Fri + East Sat + Sun is his whole weekend - no style term on the Friday");
    hasSoft(R.eligibility(cF(true, { schedule: { "2027-06-13": { backup: KHAN } }, eastBusyDays: busyW }), "2027-06-11", B, KHAN), "pattern-mismatch:block", "(B3) ...Fri + Sun without the Saturday is not"); }
  // ...and for the SPLIT style too (second review 11/22: a mutant that dropped East-day backups from the split test passed
  // both suites - the style reading was pinned for block style only). A made-up split-style variant of his rules (Friday
  // goes with Sunday, Saturday stands alone) holding a backup on the East Saturday 6/12: Fri 6/11 beside it is a
  // split-style mismatch with the switch on exactly as without it, and none when the Saturday is not held
  { const split = { weekendStyle: "split" }, busyW = { [KHAN]: ["2027-06-12"] }, heldSat = { "2027-06-12": { backup: KHAN } };
    const styleOf = (on, sched, day) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: busyW }, split), day, B, KHAN).soft.filter((s) => s.reason.indexOf("pattern-mismatch") === 0);
    eq([styleOf(false, heldSat, "2027-06-11"), styleOf(true, heldSat, "2027-06-11"), styleOf(true, {}, "2027-06-11")], [[{ reason: "pattern-mismatch:split", weight: 3 }], [{ reason: "pattern-mismatch:split", weight: 3 }], []], "(B3) split style: the Friday beside his held East Saturday is a mismatch with and without the switch - the style test reads the East-day backup as held");
    // ...while the East Saturday ITSELF, beside a held Friday, pays the style term without the switch and none with it
    eq([false, true].map((on) => styleOf(on, { "2027-06-11": { backup: KHAN } }, "2027-06-12")), [[{ reason: "pattern-mismatch:split", weight: 3 }], []], "(B3) split style: his East Saturday beside a held Friday - the term is dropped on the East day itself only");
    // ...and the Saturday branch (fix check 11/22): a Saturday that is NO East call day, judged beside a backup he holds
    // on an East Friday or an East Sunday - the style test reads that backup as held, switch on or off
    const satOf = (on, sched, busy) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: { [KHAN]: busy } }, split), "2027-06-12", B, KHAN).soft.filter((s) => s.reason.indexOf("pattern-mismatch") === 0);
    eq([satOf(false, { "2027-06-11": { backup: KHAN } }, ["2027-06-11"]), satOf(true, { "2027-06-11": { backup: KHAN } }, ["2027-06-11"]), satOf(true, { "2027-06-13": { backup: KHAN } }, ["2027-06-13"]), satOf(true, {}, ["2027-06-11"])], [[{ reason: "pattern-mismatch:split", weight: 3 }], [{ reason: "pattern-mismatch:split", weight: 3 }], [{ reason: "pattern-mismatch:split", weight: 3 }], []], "(B3) split style: a Saturday beside a backup held on his East Friday or East Sunday is a mismatch with and without the switch"); }
  // (C) the rest between stretches (a surgeon who has that rule): primary Mon 6/28, backup Wed 6/30 = one day off
  const restRule = { restBetweenStretches: { minDaysOff: 2, weight: "medium" } }, schedC = { "2027-06-28": { primary: KHAN } }, busyC = { [KHAN]: ["2027-06-30"] };
  const cOff = R.eligibility(cF(false, { schedule: schedC, eastBusyDays: busyC }, restRule), "2027-06-30", B, KHAN), cOn = R.eligibility(cF(true, { schedule: schedC, eastBusyDays: busyC }, restRule), "2027-06-30", B, KHAN);
  eq([shape(cOff), shape(cOn)], [[{ reason: "short-rest:1", weight: 3 }], []], "(C) short-rest weighs without the switch and not with it");
  // ...and the other way round here too: a backup he HOLDS on his East Monday 6/28 is no stretch for the rest rule, so
  // Wed 6/30 (no East call) is not one day off after it - while the same backup on a Monday that is no East call day is
  { const heldC = { "2027-06-28": { backup: KHAN } };
    const restOf = (on, busy) => shape(R.eligibility(cF(on, { schedule: heldC, eastBusyDays: { [KHAN]: busy } }, restRule), "2027-06-30", B, KHAN));
    eq([restOf(false, ["2027-06-28"]), restOf(true, ["2027-06-28"]), restOf(true, ["2027-07-01"])], [[{ reason: "short-rest:1", weight: 3 }], [], [{ reason: "short-rest:1", weight: 3 }]], "(C) a held East-day backup is no stretch for his other days' rest (switch on); a backup on a day that is no East call day still is");
    // nor does it JOIN or bridge a stretch - his other days read as they would without it. Backups held on the East
    // Tuesday 6/29 and on Wed 6/30: without the switch Mon 6/28 starts one three-day stretch (no short rest); with it
    // the Tuesday is no held day for the rule, so the Monday is a stretch of its own one day before the Wednesday's -
    // exactly what the rule reads when he holds no backup on that East Tuesday
    const joinC = { "2027-06-29": { backup: KHAN }, "2027-06-30": { backup: KHAN } };
    const joinOf = (on, sched) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: { [KHAN]: ["2027-06-29"] } }, restRule), "2027-06-28", B, KHAN).soft.filter((s) => s.reason.indexOf("short-rest") === 0);
    eq([joinOf(false, joinC), joinOf(true, joinC), joinOf(true, { "2027-06-30": { backup: KHAN } })], [[], [{ reason: "short-rest:1", weight: 3 }], [{ reason: "short-rest:1", weight: 3 }]], "(C) a held East-day backup does not join or bridge his stretches (switch on): Mon + Wed read one day apart, as with no backup on the East Tuesday");
    // ...and from the other side (fix check 11/22: the mirror leg - the day BEFORE the judged day read as held whatever
    // it is - passed every suite). Backups held Mon 6/28 and on the East Tuesday 6/29, Wed 6/30 judged: without the
    // switch the three days are one stretch (no short rest); with it the Tuesday is no held day for the rule, so the
    // Wednesday is a stretch of its own one day off after the Monday's - as with no backup on the East Tuesday
    const beforeC = { "2027-06-28": { backup: KHAN }, "2027-06-29": { backup: KHAN } };
    const beforeOf = (on, sched) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: { [KHAN]: ["2027-06-29"] } }, restRule), "2027-06-30", B, KHAN).soft.filter((s) => s.reason.indexOf("short-rest") === 0);
    eq([beforeOf(false, beforeC), beforeOf(true, beforeC), beforeOf(true, { "2027-06-28": { backup: KHAN } })], [[], [{ reason: "short-rest:1", weight: 3 }], [{ reason: "short-rest:1", weight: 3 }]], "(C) a held East-day backup does not join his stretch from before either (switch on): Mon + Wed read one day apart"); }
  // (C2) second review (11/22): the same reading on the rule's AFTER side and through the stretch's unit links - two legs
  // no pin reached (a mutant reading every held day there passed both suites).
  // After: a backup he HOLDS on his East Wednesday 6/30 is no stretch for the rest after Mon 6/28 either - while the same
  // backup on a Wednesday that is no East call day is (one day off)
  { const afterOf = (on, busy) => shape(R.eligibility(cF(on, { schedule: { "2027-06-30": { backup: KHAN } }, eastBusyDays: { [KHAN]: busy } }, restRule), "2027-06-28", B, KHAN));
    eq([afterOf(false, ["2027-06-30"]), afterOf(true, ["2027-06-30"]), afterOf(true, ["2027-07-01"])], [[{ reason: "short-rest:1", weight: 3 }], [], [{ reason: "short-rest:1", weight: 3 }]], "(C2) a held East-day backup is no stretch for the rest AFTER his other days either (switch on); a backup on a day that is no East call day still is");
    // Links: a held day joins the other held days of its weekend into one stretch whatever sits between them. A three-day
    // rest rule, Fri 6/11 beside backups held on the East Sunday 6/13 and on Mon 6/14. Without the switch the Sunday
    // links to the Friday and the Monday follows it - one stretch 6/11 - 6/14, no short rest. With it the East Sunday is
    // no held day for the rule: nothing links, the Friday is a stretch of its own and the Monday starts another two days
    // off later (weight 3 x (3 - 2)) - exactly what the rule reads when he holds no backup on that East Sunday
    const rest3 = { restBetweenStretches: { minDaysOff: 3, weight: "medium" } }, linkC = { "2027-06-13": { backup: KHAN }, "2027-06-14": { backup: KHAN } };
    const linkOf = (on, sched) => R.eligibility(cF(on, { schedule: sched, eastBusyDays: { [KHAN]: ["2027-06-13"] } }, rest3), "2027-06-11", B, KHAN).soft.filter((s) => s.reason.indexOf("short-rest") === 0);
    eq([linkOf(false, linkC), linkOf(true, linkC), linkOf(true, { "2027-06-14": { backup: KHAN } })], [[], [{ reason: "short-rest:2", weight: 3 }], [{ reason: "short-rest:2", weight: 3 }]], "(C2) a held East-day backup is not linked into his stretch through its weekend (switch on): Fri + Mon read two days off apart, as with no backup on the East Sunday"); }
  // (D) the switch is about BACKUP on an East CALL day and nothing else
  blocked(R.eligibility(cF(true, { schedule: schedB, eastBusyDays: busyB }), "2027-06-24", P, KHAN), "east-busy", "(D) primary on the East day stays hard-blocked");
  const dCtx = (on) => cF(on, { schedule: schedB, eastBusyDays: { [KHAN]: ["2027-07-01"] } }); // the same run, but 6/24 is no East day
  eq(R.eligibility(dCtx(true), "2027-06-24", B, KHAN).soft, R.eligibility(dCtx(false), "2027-06-24", B, KHAN).soft, "(D) the same placement on a day that is not his East call day: unchanged by the switch");
  hasSoft(R.eligibility(dCtx(true), "2027-06-24", B, KHAN), "long-run:5", "(D) ...and it still carries the run term");
  // ...and a PRIMARY on an East call day is never exempt, even where East does not block primary (a made-up variant of his
  // East feature: eastBlocksPrimary false): Wed 6/23 as the 5th day of a run keeps its long-run term with the switch on
  { const schedD = { "2027-06-19": { backup: KHAN }, "2027-06-20": { backup: KHAN }, "2027-06-21": { backup: KHAN }, "2027-06-22": { backup: KHAN } };
    const dP = (on) => { const s = srFree(on); s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { eastBlocksPrimary: false }); return R.eligibility(makeCtx({ schedule: schedD, timeOffRows: [], surgeonRules: s, eastBusyDays: { [KHAN]: ["2027-06-23"] } }), "2027-06-23", P, KHAN); };
    okElig(dP(true), "(D) primary on an East day where East blocks no primary");
    hasSoft(dP(true), "long-run:5", "(D) a PRIMARY on his East call day keeps its run term - the switch is about backup");
    eq(dP(true).soft, dP(false).soft, "(D) ...and reads exactly as without the switch"); }
  // (E) which days are his East call days: a published busy day (the overrides applied) and a standing day; not a forecast day,
  // not a day an override cleared, not a day of an East vacation; and never without the switch (exactly true) or his East feature
  const eCtx = (on, extras) => cF(on, Object.assign({ eastBusyDays: { [KHAN]: ["2027-06-12", "2027-06-13"] }, eastOverrides: { [KHAN]: { "2027-06-13": false, "2027-06-19": true } }, eastForecast: { [KHAN]: { "2027-07-07": 0.9 } }, eastVacationRanges: { [KHAN]: [{ start: "2027-07-12", end: "2027-07-14" }] } }, extras || {}));
  const eOn = eCtx(true);
  eq(["2027-06-12", "2027-06-13", "2027-06-19", "2027-06-14", "2027-07-07", "2027-07-13", "2027-12-24", "2027-12-25"].map((d) => R.backupFreeOnEastDay(eOn, KHAN, d)), [true, false, true, false, false, false, true, true], "(E) busy 6/12 yes; 6/13 cleared by an override no; 6/19 added by an override yes; an ordinary day, a forecast day (0.9) and an East vacation day no; his standing 12/24 and 12/25 yes");
  eq([undefined, false, "yes", 1].map((v) => R.backupFreeOnEastDay(eCtx(v), KHAN, "2027-06-12")), [false, false, false, false], "(E) absent, false, a string and 1 are not the switch (exactly true only)");
  // without his East feature there is no East call day, even when a caller hands busy days for him (buildContext keeps
  // them in the set either way - the feature flag is what the switch reads)
  { const s = srFree(true); s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { enabled: false });
    const off = makeCtx({ schedule: {}, timeOffRows: [], surgeonRules: s, eastBusyDays: { [KHAN]: ["2027-06-12"] } });
    ok(off.per[KHAN].eastBusy.has("2027-06-12") && off.per[KHAN].backupFreeOnEast === true, "(E) fixture: the busy day is in his set and the switch is on - only the East feature is off");
    eq([R.backupFreeOnEastDay(off, KHAN, "2027-06-12"), R.backupFreeOnEastDay(off, KHAN, "2027-12-24")], [false, false], "(E) no East feature: no East call day (a busy day handed in and his standing day included)"); }
  eq([R.backupFreeOnEastDay(eOn, ACTON, "2027-06-12"), R.backupFreeOnEastDay(eOn, "nobody", "2027-06-12"), R.backupFreeOnEastDay(null, KHAN, "2027-06-12")], [false, false, false], "(E) another surgeon, an unknown one, no context: false");
  eq([undefined, null, 20270612, {}].map((d) => R.backupFreeOnEastDay(eOn, KHAN, d)), [false, false, false, false], "(E) a day that is not a string: false, never a throw");
  ok(eOn.warnings.length === 0, "(E) the switch raises no buildContext warning: " + JSON.stringify(eOn.warnings));
  // a value that is not true / false is ignored - with one warning, like the other boolean keys
  eq(["yes", 1, "true", 0].map((v) => eCtx(v).warnings.filter((w) => /backupFreeOnEastDays/.test(w))), ["\"yes\"", "1", "\"true\"", "0"].map((j) => ["surgeonRules.s1.eastFeed.backupFreeOnEastDays = " + j + " is not true / false (Prompt 37): ignored"]), "(E) a string, 1, \"true\" and 0 are ignored with one warning each");
  eq([true, false, undefined, null].map((v) => eCtx(v).warnings.length), [0, 0, 0, 0], "(E) true, false, absent and null raise none");
  // (E2) with the switch on, a backup on a clean East call day of the seed's Khan carries NO penalty of any kind - not only
  // none of the five shape softs
  eq(R.eligibility(cF(true, { eastBusyDays: { [KHAN]: ["2027-06-12", "2027-06-16"] } }), "2027-06-12", B, KHAN).soft.filter((s) => s.weight > 0), [], "(E2) his East Saturday, a clean schedule: no positive-weight soft at all");
  eq(R.eligibility(cF(true, { eastBusyDays: { [KHAN]: ["2027-06-12", "2027-06-16"] } }), "2027-06-16", B, KHAN).soft.filter((s) => s.weight > 0), [], "(E2) his East Wednesday, a clean schedule: no positive-weight soft at all");
  // ...and the terms the switch KEEPS, each on rules nobody carries today: a weekend cap that lists backup and does not
  // count East weekends, the weekend-backup term of a weekends-contribution surgeon, and (below, the unit) a block penalty
  { const capB = { weekendCap: { perMonth: 0, countsEast: false, roles: ["primary", "backup"], days: ["Sat", "Sun"], weight: "strong" } };
    hasSoft(R.eligibility(cF(true, { eastBusyDays: { [KHAN]: ["2027-06-12"] } }, capB), "2027-06-12", B, KHAN), "weekend-cap:0", "(E2) kept: a weekend cap whose roles list backup still weighs on his East-day backup");
    hasSoft(R.eligibility(cF(true, { eastBusyDays: { [KHAN]: ["2027-06-12"] } }, { primaryContribution: "weekends" }), "2027-06-12", B, KHAN), "weekend-backup", "(E2) kept: the weekend-backup term of a weekends-contribution surgeon");
    ok(seed.surgeonRules[KHAN].weekendCap.roles.join() === "primary" && seed.surgeonRules[KHAN].primaryContribution === "weekdays" && !seed.surgeonRules[KHAN].weekendBlockPenalty, "(E2) ...none of which his seed rules carry: his weekend cap covers primary only, his contribution is weekdays, no block penalty"); }
  // (F) the weekend unit's own style terms (weekendUnitPatterns), BACKUP enumeration of the 6/11 weekend, a clean schedule
  const FRI = "2027-06-11", SAT = "2027-06-12", SUN = "2027-06-13";
  const pats = (on, busy, present) => { const m = {}; R.weekendUnitPatterns(cF(on, { eastBusyDays: { [KHAN]: busy } }), FRI, B, present).forEach((p) => { m[p.kind + "|" + JSON.stringify(p.members)] = { penalty: p.penalty, members: p.members, kind: p.kind }; }); return m; };
  const khanDays = (mem) => ["fri", "sat", "sun"].filter((k) => mem[k] === KHAN);
  const cmp = (busy, expectDrop, label) => {
    const off = pats(false, busy), on = pats(true, busy), keys = Object.keys(off);
    eq(Object.keys(on).sort(), keys.slice().sort(), label + ": the same patterns are enumerated with and without the switch");
    let dropped = 0;
    keys.forEach((k) => { const d = expectDrop(off[k]); if (d) dropped++; if (on[k].penalty !== off[k].penalty - d) fail(label + ": pattern " + k + " penalty " + off[k].penalty + " -> " + on[k].penalty + ", expected a drop of " + d); N++; });
    ok(dropped > 0, label + ": at least one pattern loses a style term (the comparison is not vacuous)");
    return dropped;
  };
  // his East Saturday only: every pattern where he holds the Saturday without the whole block loses ONE style term (3) -
  // the split's Saturday side, a daily Saturday; his Fri + Sun split side and his whole block are untouched
  cmp([SAT], (p) => { const kd = khanDays(p.members); return kd.indexOf("sat") >= 0 && kd.length < 3 ? 3 : 0; }, "(F) East Saturday");
  // his East Friday + Sunday (a weekend call around a free Saturday): his Fri + Sun split side loses its one term; a daily
  // Friday or Sunday loses its own; holding the Saturday changes nothing
  cmp([FRI, SUN], (p) => { const kd = khanDays(p.members); if (kd.length === 3 || !kd.length) return 0; return p.kind === "split" ? (kd.indexOf("fri") >= 0 ? 3 : 0) : 3 * kd.filter((k) => k !== "sat").length; }, "(F) East Friday + Sunday");
  // a membership with a day that is NOT an East call day keeps its term: East Friday only, his Fri + Sun split side still pays 3
  { const off = pats(false, [FRI]), on = pats(true, [FRI]);
    const kx = Object.keys(off).filter((k) => off[k].kind === "split" && off[k].members.fri === KHAN);
    ok(kx.length > 0 && kx.every((k) => on[k].penalty === off[k].penalty), "(F) East Friday only: his Fri + Sun split side keeps its style term (Sunday is no East call day)"); }
  // a ONE-day unit (only the Saturday present): his whole-weekend style charges a lone day 3 - not on his East Saturday
  { const off = pats(false, [SAT], [SAT]), on = pats(true, [SAT], [SAT]);
    const kb = Object.keys(off).filter((k) => off[k].kind === "block" && off[k].members.sat === KHAN);
    eq(kb.map((k) => off[k].penalty - on[k].penalty), [3], "(F) a one-day unit on his East Saturday: the block-style term is dropped");
    ok(Object.keys(off).filter((k) => off[k].members.sat !== KHAN).every((k) => on[k].penalty === off[k].penalty), "(F) ...and nobody else's pattern moves"); }
  // PRIMARY enumerations never read the switch
  { const pp = (on) => JSON.stringify(R.weekendUnitPatterns(cF(on, { eastBusyDays: { [KHAN]: [SAT] } }), FRI, P));
    eq(pp(true), pp(false), "(F) the primary enumeration is identical with and without the switch"); }
  // ...shown on a surgeon the comparison can bite on: on the seed's Khan East blocks his primary and his Friday key covers
  // his primary shapes, so no primary pattern holds him on the East Saturday at all. A made-up block-style variant - East
  // blocks no primary, no standaloneFriday / noLoneWeekendDay key - does hold primary patterns on his lone East Saturday,
  // each with its style term, and they read the same with and without the switch
  { const variant = (on) => { const s = srFree(on); s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { eastBlocksPrimary: false }); delete s[KHAN].standaloneFriday; delete s[KHAN].noLoneWeekendDay; return makeCtx({ schedule: {}, timeOffRows: [], surgeonRules: s, eastBusyDays: { [KHAN]: [SAT] } }); };
    const pv = (on) => R.weekendUnitPatterns(variant(on), FRI, P);
    const loneSat = pv(true).filter((p) => p.members.sat === KHAN && p.members.fri !== KHAN && p.members.sun !== KHAN);
    ok(loneSat.length > 0, "(F) the variant holds primary patterns with him on the lone East Saturday (the comparison is not vacuous): " + pv(true).length + " patterns");
    eq(JSON.stringify(pv(true)), JSON.stringify(pv(false)), "(F) ...and every primary pattern, penalties included, is identical with and without the switch");
    eq(R.backupFreeOnEastDay(variant(true), KHAN, SAT), true, "(F) ...although the Saturday IS one of his East call days for backup"); }
  // (F2) second review (11/22): the two-sided reading through ASSUME-slots - how weekendUnitPatterns and
  // holidayUnitCandidates judge a block (each day with the unit's other days assumed held). At the seed's any-role limit
  // of 4 a three-day block raises no run term, so no pin above reached this leg (a mutant that counted an ASSUMED
  // East-day backup again passed both suites). A made-up limit of 2: his whole backup weekend with the East Saturday in
  // it reads 3 in a row on each of its days without the switch (weight 3 x (3 - 2) a day, 9 for the block) and nothing
  // with it - the East Saturday is left out of the Friday's and the Sunday's run and carries no term of its own
  { const two = { maxConsecutiveAnyRole: 2 }, busyS = { [KHAN]: [SAT] }, WK = [FRI, SAT, SUN];
    const runOf = (on, d, busy) => R.eligibility(cF(on, { eastBusyDays: busy || busyS }, two), d, B, KHAN, { asBlockMember: true, skipPatternSoft: true, assume: WK.filter((x) => x !== d).map((x) => ({ date: x, role: B })) }).soft.filter((s) => s.reason.indexOf("long-run") === 0);
    eq(WK.map((d) => runOf(false, d)), [[{ reason: "long-run:3", weight: 3 }], [{ reason: "long-run:3", weight: 3 }], [{ reason: "long-run:3", weight: 3 }]], "(F2) switch off: each day of the block reads 3 in a row against a limit of 2 (the other two assumed)");
    eq(WK.map((d) => runOf(true, d)), [[], [], []], "(F2) switch on: the ASSUMED East Saturday backup is left out of the Friday's and the Sunday's run, and the Saturday carries no term");
    eq(runOf(true, FRI, { [KHAN]: ["2027-07-01"] }), [{ reason: "long-run:3", weight: 3 }], "(F2) ...an assumed backup on a day that is no East call day still counts (switch on)");
    const blockPen = (on) => R.weekendUnitPatterns(cF(on, { eastBusyDays: busyS }, two), FRI, B).filter((p) => p.kind === "block" && khanDays(p.members).length === 3).map((p) => p.penalty);
    eq([blockPen(false), blockPen(true)], [[9], [0]], "(F2) weekendUnitPatterns: his whole backup block costs 9 without the switch and 0 with it at a limit of 2"); }
  // (G) the generator's style-mismatch flag (genStyleMismatch - the preview's "style mismatch" and the unit's fallback mark)
  // reads the same answer: a BACKUP holding of his made only of East call days is no mismatch; one with a day that is not an
  // East call day still is; without the switch it is; and a primary holding never is exempt. Burchett (split style) holds
  // the other days, so Khan is the only block-style member.
  { const unit = { present: [FRI, SAT, SUN] };
    const row = (fri, sat, sun, role) => ({ [FRI]: { [role]: fri }, [SAT]: { [role]: sat }, [SUN]: { [role]: sun } });
    const flag = (on, sched, role, members, busy) => G.genStyleMismatch({ ctx: cF(on, { schedule: sched, eastBusyDays: { [KHAN]: busy || [SAT] } }), R: R }, unit, role, members);
    eq(clean.per[BURCHETT].weekendStyle === "block", false, "(G) fixture: Burchett is not block style");
    eq(flag(true, row(BURCHETT, KHAN, BURCHETT, B), B, { fri: BURCHETT, sat: KHAN, sun: BURCHETT }), [], "(G) switch on: his backup on the East Saturday alone is no style mismatch");
    eq(flag(false, row(BURCHETT, KHAN, BURCHETT, B), B, { fri: BURCHETT, sat: KHAN, sun: BURCHETT }), [KHAN], "(G) switch off: the same holding is one (today's reading)");
    eq(flag(true, row(KHAN, KHAN, BURCHETT, B), B, { fri: KHAN, sat: KHAN, sun: BURCHETT }), [KHAN], "(G) switch on: Fri + East Sat - the Friday is no East call day, so the holding is still a mismatch");
    eq(flag(true, row(KHAN, BURCHETT, KHAN, B), B, { fri: KHAN, sat: BURCHETT, sun: KHAN }, [FRI, SUN]), [], "(G) switch on: Fri + Sun, both East call days - no mismatch");
    eq(flag(true, row(KHAN, KHAN, KHAN, B), B, { fri: KHAN, sat: KHAN, sun: KHAN }), [], "(G) his whole weekend is never a mismatch");
    // a PRIMARY holding is never exempt: the block-style variant of (F) on the lone East Saturday, switch on and off
    const variantCtx = (on, sched) => { const s = srFree(on); s[KHAN].eastFeed = Object.assign({}, s[KHAN].eastFeed, { eastBlocksPrimary: false }); delete s[KHAN].standaloneFriday; delete s[KHAN].noLoneWeekendDay; return makeCtx({ schedule: sched, timeOffRows: [], surgeonRules: s, eastBusyDays: { [KHAN]: [SAT] } }); };
    eq([true, false].map((on) => G.genStyleMismatch({ ctx: variantCtx(on, row(BURCHETT, KHAN, BURCHETT, P)), R: R }, unit, P, { fri: BURCHETT, sat: KHAN, sun: BURCHETT })), [[KHAN], [KHAN]], "(G) a PRIMARY on his lone East Saturday is a style mismatch with and without the switch");
    // a caller that hands only { ctx } (no rules module) gets the same answer - it used to throw for the backup role
    eq(G.genStyleMismatch({ ctx: cF(true, { schedule: row(BURCHETT, KHAN, BURCHETT, B), eastBusyDays: { [KHAN]: [SAT] } }) }, unit, B, { fri: BURCHETT, sat: KHAN, sun: BURCHETT }), [], "(G) genStyleMismatch({ ctx }) without the rules module: the same answer, no throw"); }
}

/* ------------------------------------------------ Prompt 43: the day cover (Faraz 12/3) */
// "Someone covers the days and he is on at night": a schedule row may carry dayCover (a roster id) with dayCoverStart /
// dayCoverEnd - the cover takes the day part of the primary's shift, the primary keeps the night, and the day counts
// half for each. rules.js: eligibility's opts.dayCover ("checked like any primary day", minus what belongs to the slot
// and to the night), the hard holds-day-cover (the day's cover is never its backup), the half-day shares of the monthly
// cap / talliesFor / the over-soft-limit walk, and the day as a primary day of the cover's runs and weekends.
step("Prompt 43: eligibility's dayCover ask on a locked derived week");
{
  const DC = { dayCover: true };
  const D = (n) => "2026-12-" + String(n).padStart(2, "0");
  // Fierce's East-backup week as it is on file: primary Fierce 12/7 - 12/13 (derived, locked), backup Philip, Khan on 12/10
  const wk = (extra) => { const s = {}; for (let i = 7; i <= 13; i++) s[D(i)] = { primary: FIERCE, backup: i === 10 ? KHAN : PHILIP, primaryLocked: true, backupLocked: true, source: "east-derived", externalCover: null, note: null }; return Object.assign(s, extra || {}); };
  const dc = makeCtx({ schedule: wk(), timeOffRows: [] });
  ok(R.HARD_REASONS.includes("holds-day-cover"), "holds-day-cover is in the vocabulary");
  const aMon = R.eligibility(dc, D(7), P, ACTON, DC);
  eq([aMon.ok, aMon.hard, "lockHolder" in aMon, "conflicts" in aMon], [true, [], false, false], "(a) Acton may cover Mon 12/7: ok - nothing reads who holds or locks the primary slot");
  eq(R.eligibility(dc, D(7), P, ACTON, { allHard: true }).hard, ["slot-locked:" + FIERCE, "derived-lock-held:" + FIERCE], "(a) ...while as that day's PRIMARY the lock and the derived week refuse him (the slot stays Fierce's)");
  const fOwn = R.eligibility(dc, D(7), P, FIERCE, Object.assign({ allHard: true }, DC));
  eq([fOwn.ok, fOwn.hard, "lockHolder" in fOwn], [false, ["holds-other-role"], false], "(b) the day's primary is never his own cover - and his locked derived primary makes him no lock holder in a cover ask");
  ok(R.eligibility(dc, D(7), P, FIERCE).lockHolder === true, "(b) ...asked as the primary he is the lock holder, as before");
  // pin moved deliberately 12/4 (Prompt 44, Faraz 12/4 - revision ae): the day's BACKUP may be its cover - the swap (the two trade places
  // for the day part) - so the backup asked as the cover reads no holds-other-role; the primary still does
  const pSwap = R.eligibility(dc, D(7), P, PHILIP, Object.assign({ allHard: true }, DC));
  eq([pSwap.ok, pSwap.hard], [true, []], "(b) the day's backup may be its cover (the swap): Philip on 12/7 reads no reason");
  lacks(R.eligibility(dc, D(10), P, KHAN, Object.assign({ allHard: true }, DC)).hard, "holds-other-role", "(b) ...nor Khan on 12/10 (his own rules still apply)");
  const loose = makeCtx({ schedule: wk(), timeOffRows: [], groupRules: Object.assign({}, seed.groupRules, { backupDistinctFromPrimary: false }) });
  eq(loose.backupDistinct, false, "fixture: backupDistinctFromPrimary false");
  okElig(R.eligibility(loose, D(7), P, PHILIP, DC), "(b) ...whatever backupDistinct says");
  blocked(R.eligibility(loose, D(7), P, FIERCE, DC), "holds-other-role", "(b) the primary is never his own cover, whatever backupDistinct says: the row's own check is unconditional");
  eq(R.eligibility(dc, D(7), B, ACTON, DC), { ok: false, hard: ["bad-role:backup+dayCover"], soft: [] }, "(c) a cover is asked with role primary only");
  // the cover's OWN rules are the primary reading: each of these is the surgeon's own primary rule that day
  blocked(R.eligibility(dc, D(8), P, KHAN, DC), "hard-never-weekday:Tue", "(d) checked like a primary day: Khan's Tuesday");
  blocked(R.eligibility(dc, D(9), P, ACTON, DC), "recurring-unavailable:Wed", "(d) ...Acton's outreach Wednesday");
  blocked(R.eligibility(dc, D(7), P, BURCHETT, DC), "whitelist-month", "(d) ...Burchett's December list");
  blocked(R.eligibility(dc, D(7), P, SARKAR, DC), "outside-window", "(d) ...Sarkar outside her window");
  blocked(R.eligibility(dc, D(12), P, KHAN, DC), "lone-weekend-day:Sat", "(d) ...Khan's lone Saturday (the shape rules count the covered day as a primary day)");
  okElig(R.eligibility(dc, D(9), P, BURCHETT, DC), "(d) Burchett may cover Wed 12/9 (a day on his December list)");
  // an outside cover's day has no roster primary to share a shift with; an outside surgeon is never a cover
  const ext = makeCtx({ roster: mRoster, schedule: wk({ [D(14)]: { primary: null, backup: null, primaryLocked: true, backupLocked: false, source: "manual", externalCover: "Locum", note: null } }), timeOffRows: [] });
  blocked(R.eligibility(ext, D(14), P, ACTON, DC), "external-cover", "(e) no cover over an outside cover's day");
  eq(R.eligibility(ext, D(7), P, "x1", Object.assign({ manual: true }, DC)), { ok: false, hard: ["external-surgeon"], soft: [], external: true }, "(e) an outside surgeon is never a day cover - by hand either");
  okElig(R.eligibility(makeCtx({ roster: mRoster, schedule: {}, timeOffRows: [] }), D(7), P, "x1", { manual: true }), "(e) ...while a hand-written PRIMARY of his is allowed, as before");
  eq(R.eligibility(mCtx, "2026-11-10", P, "x1", Object.assign({ manual: true }, DC)), { ok: false, hard: ["holds-other-role", "external-surgeon"], soft: [], external: true }, "(e) ...and his own locked hand-written primary day does not make him its lock holder in a cover ask");
  // (f) the derived surgeon asked as the cover of a day of his own derived PRIMARY week that someone else holds unlocked:
  // judged like anyone - a cover holds no slot, so the derived lock never makes him its holder
  const unl = makeCtx({ schedule: { [D(8)]: { primary: ACTON, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null } }, timeOffRows: [] });
  eq(R.eligibility(unl, D(8), P, FIERCE).lockHolder, true, "(f) fixture: as the primary of that derived day Fierce is the lock holder");
  const fCov = R.eligibility(unl, D(8), P, FIERCE, DC);
  eq([fCov.ok, fCov.hard, "lockHolder" in fCov], [true, [], false], "(f) as its cover he is judged on like anyone: ok, no lock-holder reading");
}

step("Prompt 43: the day part has no trailing edge");
{
  const DC = { dayCover: true };
  // Acton's vacation Tue 1/19 - Wed 1/20 2027; Mon 1/18 is the day before it. Burchett is that Monday's primary.
  const vac = makeCtx({ schedule: { "2027-01-18": { primary: BURCHETT, backup: null }, "2027-01-19": { primary: BURCHETT, backup: null } }, timeOffRows: [{ person_id: ACTON, start_date: "2027-01-19", end_date: "2027-01-20" }] });
  eq(R.rdWeekday("2027-01-18"), "Mon", "fixture: 1/18/2027 is a Monday (not one of his outreach Mondays in 2027: the 2nd only)");
  has(R.eligibility(vac, "2027-01-18", P, ACTON, { allHard: true, ignoreLocks: true }).hard, "day-before-vacation", "as the PRIMARY the day before his vacation blocks (the shift runs to 07:00)");
  const cv = R.eligibility(vac, "2027-01-18", P, ACTON, Object.assign({ allHard: true }, DC));
  eq([cv.ok, cv.hard], [true, []], "as the day COVER it does not: the day part ends by midnight");
  blocked(R.eligibility(vac, "2027-01-19", P, ACTON, DC), "time-off:2027-01-19", "...the vacation day itself blocks a cover like anyone");
  // Philip's Aledo rule: Tue 12/15/2026 is the day before the 3rd-Wednesday clinic
  const al = makeCtx({ schedule: { "2026-12-15": { primary: ACTON, backup: null } }, timeOffRows: [] });
  has(R.eligibility(al, "2026-12-15", P, PHILIP, { allHard: true }).hard, "day-before-aledo", "fixture: as the primary Tue 12/15 is day-before-aledo for Philip");
  lacks(R.eligibility(al, "2026-12-15", P, PHILIP, Object.assign({ allHard: true }, DC)).hard, "day-before-aledo", "as the day cover day-before-aledo does not apply either");
  // ...also where the pattern family runs LATE: a surgeon with derived weeks whose derived primary day another surgeon's
  // lock overrode (rdPatternRules in the dynamic layer). Made-up data: Fierce with Philip's Aledo days, derived week 12/14.
  const srA = clone(SA.seedToSurgeonRules(seed)); srA[FIERCE].aledo = clone(srA[PHILIP].aledo);
  const late = makeCtx({ surgeonRules: srA, eastDerived: DERIVED.concat([{ weekMonday: "2026-12-14", surgeonId: FIERCE, silvisRole: "primary" }]), schedule: { "2026-12-15": { primary: ACTON, backup: null, primaryLocked: true, backupLocked: false, source: "manual", externalCover: null, note: null } }, timeOffRows: [] });
  has(R.eligibility(late, "2026-12-15", P, FIERCE, { allHard: true, ignoreLocks: true }).hard, "day-before-aledo", "fixture: the late pattern run raises day-before-aledo for a primary ask");
  lacks(R.eligibility(late, "2026-12-15", P, FIERCE, Object.assign({ allHard: true }, DC)).hard, "day-before-aledo", "...and never for the cover ask");
}

step("Prompt 43: holds-day-cover - the day's cover is never its backup");
{
  const row = (p, b, cover, extra) => Object.assign({ primary: p, backup: b, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null }, cover ? { dayCover: cover, dayCoverStart: "07:00", dayCoverEnd: "17:00" } : {}, extra || {});
  const WED = "2026-12-16";                                      // the 3rd Wednesday of December 2026: not an Acton outreach day
  const sched = { [WED]: row(BURCHETT, null, ACTON) };
  const hc = makeCtx({ schedule: sched, timeOffRows: [] });
  eq(R.eligibility(hc, WED, B, ACTON, { allHard: true }).hard, ["holds-day-cover"], "the cover asked as that day's backup: holds-day-cover, and nothing else");
  eq(R.eligibility(hc, WED, B, ACTON).ok, false, "...refused without allHard too");
  // Prompt 44 (Faraz 12/4, revision ae): the swap - only the scheduler's pick in the day editor (opts.daySwap) or a swap on file lifts it
  const sw = R.eligibility(hc, WED, B, ACTON, { allHard: true, daySwap: true });
  eq([sw.ok, sw.hard], [true, []], "Prompt 44: the day editor's backup select asks the draft's cover with daySwap - no holds-day-cover (the swap)");
  const swapSched = { [WED]: row(BURCHETT, ACTON, ACTON) };
  const hs = makeCtx({ schedule: swapSched, timeOffRows: [] });
  eq(R.eligibility(hs, WED, B, ACTON, { allHard: true }).hard, [], "Prompt 44: a swap standing on file (the held schedule) reads no reason for its backup - the publish preflight and the day editor accept it (Generate: the step below)");
  const moved = makeCtx({ schedule: { [WED]: row(PHILIP, ACTON, ACTON) }, heldSchedule: swapSched, timeOffRows: [] });
  has(R.eligibility(moved, WED, B, ACTON, { allHard: true }).hard, "holds-day-cover", "Prompt 44: ...not when the primary in front of it is not the one on file (that write drops the cover)");
  const hcLoose = makeCtx({ schedule: sched, timeOffRows: [], groupRules: Object.assign({}, seed.groupRules, { backupDistinctFromPrimary: false }) });
  blocked(R.eligibility(hcLoose, WED, B, ACTON), "holds-day-cover", "...whatever backupDistinct says");
  lacks(R.eligibility(hc, WED, B, PHILIP, { allHard: true }).hard, "holds-day-cover", "anyone else is not touched by it");
  okElig(R.eligibility(hc, WED, B, PHILIP), "...Philip may be that day's backup");
  const asP = R.eligibility(hc, WED, P, ACTON, { allHard: true });
  eq(asP.hard.filter((h) => h.indexOf("holds-") === 0), [], "the cover taking the PRIMARY of his covered day is no reason: he then has the whole day (the write drops the cover)");
  // the standing cover asked again as the cover: his own slot, counted once
  const again = R.eligibility(hc, WED, P, ACTON, { allHard: true, dayCover: true });
  eq([again.ok, again.hard], [true, []], "the standing cover asked again as the cover is fine");
  eq(R.heldSnapshot(sched)[WED], { primary: BURCHETT, backup: null, dayCover: ACTON }, "heldSnapshot carries the cover of a row that has one");
  eq(R.heldSnapshot({ [WED]: row(BURCHETT, PHILIP, null) })[WED], { primary: BURCHETT, backup: PHILIP }, "...and nothing new for a row without one");
  eq(hc.heldSchedule[WED], { primary: BURCHETT, backup: null, dayCover: ACTON }, "...buildContext's standing snapshot too");
  // a derived BACKUP lock is moot for the derived surgeon who is that day's cover (rdDerivedOverridden (d)); DERIVED: Fierce Silvis backup the week of 11/9
  const TUE = "2026-11-10";
  const dv = (cover) => makeCtx({ schedule: { [TUE]: row(ACTON, null, cover, { primaryLocked: true }) }, timeOffRows: [] });
  has(R.eligibility(dv(null), TUE, B, PHILIP, { allHard: true }).hard, "derived-lock-held:" + FIERCE, "fixture: without a cover the derived backup slot is Fierce's");
  eq(R.derivedPending(dv(null), dv(null).schedule, TUE).backup, FIERCE, "fixture: ...and shown as held for him");
  lacks(R.eligibility(dv(FIERCE), TUE, B, PHILIP, { allHard: true }).hard, "derived-lock-held", "with Fierce as that day's cover his derived backup lock yields: the slot is open to the others");
  const fB = R.eligibility(dv(FIERCE), TUE, B, FIERCE, { allHard: true });
  eq([fB.ok, "lockHolder" in fB], [false, false], "...and he is no lock holder of it");
  has(fB.hard, "holds-day-cover", "...he himself is refused there as the day's cover");
  eq(R.derivedPending(dv(FIERCE), dv(FIERCE).schedule, TUE).backup, null, "...nothing is drawn as held for him");
  has(R.eligibility(dv(null), TUE, P, FIERCE, { allHard: true, dayCover: true }).hard, "derived-lock:backup", "asked as a cover on his derived-backup day he carries his derived week's own reason (the editor's Override)");
  const dvB = (cover) => makeCtx({ schedule: { [TUE]: row(ACTON, PHILIP, cover, { primaryLocked: true }) }, timeOffRows: [] });
  eq(R.eastConflicts(dvB(null), [TUE]).filter((c) => c.role === B).map((c) => c.reasons), [["derived-lock-held:" + FIERCE]], "fixture: Philip as backup in Fierce's derived backup slot is an East conflict");
  eq(R.eastConflicts(dvB(FIERCE), [TUE]).filter((c) => c.role === B), [], "...and none once Fierce is that day's cover: his cover voided the slot");
}

step("Prompt 43: half each - the monthly cap, the runs, talliesFor, the over-soft-limit walk");
{
  const DC = { dayCover: true };
  const M = (n) => "2027-03-" + String(n).padStart(2, "0");
  const row = (p, b, cover) => Object.assign({ primary: p, backup: b || null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null }, cover ? { dayCover: cover, dayCoverStart: "07:00", dayCoverEnd: "17:00" } : {});
  const mk = (rows) => makeCtx({ schedule: rows, timeOffRows: [] });
  const capOf = (r) => r.hard.filter((h) => h.indexOf("monthly-cap") === 0);
  const softCap = (r) => r.soft.filter((s) => s.reason.indexOf("over-preferred-cap") === 0).map((s) => s.reason);
  const ask = (c, d, id, o) => R.eligibility(c, d, P, id, Object.assign({ allHard: true, ignoreLocks: true }, o || {}));
  // Burchett: a HARD cap of 7 primary days a month. Seven days he holds, every other day (his max run is 2)
  const B7 = [1, 3, 5, 8, 10, 12, 15];
  const bur = (covered, extra) => { const s = {}; B7.forEach((n) => { s[M(n)] = row(BURCHETT, null, covered.indexOf(n) >= 0 ? ACTON : null); }); return Object.assign(s, extra || {}); };
  eq(mk({}).per[BURCHETT].capPrimary, 7, "fixture: Burchett's hard cap is 7");
  eq(capOf(ask(mk(bur([])), M(17), BURCHETT)), ["monthly-cap:7"], "seven whole days: an eighth is over the cap (8 > 7)");
  eq(capOf(ask(mk(bur([1])), M(17), BURCHETT)), ["monthly-cap:7"], "one of the seven split (6.5): a whole eighth still is (7.5 > 7)");
  eq(capOf(ask(mk(bur([1, 3])), M(17), BURCHETT)), [], "two of the seven split (6): the eighth day fits (7)");
  eq(capOf(ask(mk(bur([], { [M(17)]: row(ACTON) })), M(17), BURCHETT, DC)), ["monthly-cap:7"], "seven whole days: covering an eighth day is over too (7.5 > 7)");
  eq(capOf(ask(mk(bur([1], { [M(17)]: row(ACTON) })), M(17), BURCHETT, DC)), [], "6.5 and a covered half: exactly 7, within the cap");
  eq(capOf(ask(mk(bur([1], { [M(17)]: row(BURCHETT) })), M(1), BURCHETT)), ["monthly-cap:7"], "the standing primary of a split day, asked again: his own day counts half (0.5 + 7 whole = 7.5 > 7)");
  eq(capOf(ask(mk(bur([1])), M(1), BURCHETT)), [], "...0.5 + 6 whole = 6.5 fits");
  eq(capOf(ask(mk(bur([1, 3], { [M(17)]: row(BURCHETT) })), M(1), BURCHETT)), [], "...two split days and six whole: his own split day asked again is 0.5 + 0.5 + 6 = 7, within the cap (whole it would read 7.5)");
  eq(capOf(ask(mk(bur([1])), M(1), KHAN)), [], "fixture: a NEW primary of that split day is no cap case for Khan");
  // the COVER's halves count toward his own month: Acton is on the group's soft 7
  const A6 = [1, 4, 5, 11, 12, 15];
  const act = (extra) => { const s = {}; A6.forEach((n) => { s[M(n)] = row(ACTON); }); return Object.assign(s, extra || {}); };
  eq([mk({}).per[ACTON].capPrimary, mk({}).per[ACTON].capPreferred], [null, 7], "fixture: Acton has no hard cap and the soft 7");
  eq(softCap(ask(mk(act()), M(18), ACTON)), [], "six whole days: a seventh is at the soft limit, not over it");
  eq(softCap(ask(mk(act({ [M(8)]: row(BURCHETT, null, ACTON) })), M(18), ACTON)), ["over-preferred-cap:7"], "six whole days and one he covers (6.5): a seventh whole day is over 7 (7.5)");
  eq(softCap(ask(mk(act({ [M(8)]: row(BURCHETT), [M(18)]: row(ACTON) })), M(8), ACTON, DC)), ["over-preferred-cap:7"], "seven whole days: covering one more is over 7 (7.5) - soft, as for a primary");
  eq(softCap(ask(mk(act({ [M(8)]: row(BURCHETT) })), M(8), ACTON, DC)), [], "six whole days: covering one more is 6.5, not over");
  // runs: a day he covers is a primary day of his run (Acton: at most 3 primary days in a row)
  const runOf = (r) => r.hard.filter((h) => h.indexOf("max-consecutive") === 0);
  eq(mk({}).per[ACTON].maxConsec, 3, "fixture: Acton's hard run limit is 3");
  const run3 = { [M(4)]: row(ACTON), [M(5)]: row(ACTON), [M(6)]: row(BURCHETT, null, ACTON) };
  eq(runOf(ask(mk(run3), M(7), ACTON)), ["max-consecutive:3"], "Thu + Fri primary, Sat covered: Sunday primary would be a 4th day in a row");
  eq(runOf(ask(mk(Object.assign({}, run3, { [M(6)]: row(BURCHETT) })), M(7), ACTON)), [], "...without the cover on Saturday it is not");
  eq(runOf(ask(mk({ [M(4)]: row(ACTON), [M(5)]: row(ACTON), [M(6)]: row(ACTON), [M(7)]: row(BURCHETT) }), M(7), ACTON, DC)), ["max-consecutive:3"], "three primary days: COVERING the fourth is a 4th day in a row too");
  eq([R.runThrough(mk(run3), ACTON, M(5), false), R.runThrough(mk(run3), ACTON, M(6), true), R.runThrough(mk(run3), BURCHETT, M(6), false)], [3, 3, 1], "runThrough counts the covered day whole for the cover and for the primary");
  eq([R.runThrough(mk(run3), undefined, M(4), false), R.runThrough(mk(run3), undefined, M(4), true)], [0, 0], "...and a row without a cover is never read as covered by 'nobody' (undefined === undefined)");
  // talliesFor: half each in primary, total and weekendDays; the cover holds the day's holiday unit
  const T = mk({ [M(4)]: row(ACTON), [M(6)]: row(BURCHETT, PHILIP, ACTON), [M(9)]: row(KHAN, ACTON) });
  const tA = R.talliesFor(T, ACTON, "2027-03"), tB = R.talliesFor(T, BURCHETT, "2027-03"), tP = R.talliesFor(T, PHILIP, "2027-03");
  eq([tA.primary, tA.backup, tA.total, tA.weekendDays, tA.maxConsecutive], [1.5, 1, 2.5, 0.5, 1], "talliesFor, the cover: Thu primary + half of Sat + a backup = 1.5 P, 1 B, 2.5 days, half a weekend day");
  eq([tB.primary, tB.backup, tB.total, tB.weekendDays], [0.5, 0, 0.5, 0.5], "talliesFor, the primary of the split day: half");
  eq([tP.primary, tP.backup, tP.total, tP.weekendDays], [0, 1, 1, 1], "talliesFor, its backup: a whole backup day, as before");
  const xmas = Object.keys(clean.holidayByDay).filter((d) => d.slice(0, 7) === "2026-12" && clean.holidayByDay[d].tier === "major")[0];
  ok(!!xmas, "fixture: a major holiday-unit day in December 2026");
  eq(R.talliesFor(mk({ [xmas]: row(BURCHETT, null, ACTON) }), ACTON, "2026-12").majorHolidays, 1, "the cover of a holiday-unit day holds that unit like any holder");
  // the over-soft-limit walk: shares, in date order; the day's entry stays its primary's
  const eight = (covered) => { const s = {}; for (let n = 1; n <= 8; n++) s[M(n)] = row(ACTON, null, covered.indexOf(n) >= 0 ? BURCHETT : null); return s; };
  const walk = (rows) => { const c = mk(rows); return { days: R.overSoftLimitDays(c, rows), months: R.overSoftLimitMonths(c, rows) }; };
  eq(walk(eight([])), { days: [{ day: M(8), id: ACTON, month: "2027-03", count: 8, limit: 7 }], months: [{ id: ACTON, month: "2027-03", count: 8, limit: 7 }] }, "eight whole days: the 8th is over 7 (the entry as it always was - no split key)");
  eq(walk(eight([1])), { days: [{ day: M(8), id: ACTON, month: "2027-03", count: 7.5, limit: 7, split: true }], months: [{ id: ACTON, month: "2027-03", count: 7.5, limit: 7 }] }, "one of them split: the last day stands at 7.5, marked split");
  eq(walk(eight([1, 2])), { days: [], months: [] }, "two of them split: 7 in all - nothing is over");
  const sevenPlusCover = (() => { const s = {}; for (let n = 1; n <= 7; n++) s[M(n)] = row(ACTON); s[M(20)] = row(KHAN, null, ACTON); return s; })();
  eq(walk(sevenPlusCover), { days: [], months: [{ id: ACTON, month: "2027-03", count: 7.5, limit: 7 }] }, "seven whole days and one he covers: his month reads 7.5 (over 7); the covered day is its primary's entry, never his");
  const coverFirst = (() => { const s = {}; s[M(1)] = row(KHAN, null, ACTON); for (let n = 2; n <= 8; n++) s[M(n)] = row(ACTON); return s; })();
  eq(walk(coverFirst).days, [{ day: M(8), id: ACTON, month: "2027-03", count: 7.5, limit: 7, split: true }], "a covered half earlier in the month pushes his later whole day over (7.5)");
  // the weekend cap counts a weekend he covers a day of (Khan: weekendCap on primary)
  eq(R.weekendCapCounts(mk({ [M(6)]: row(BURCHETT, null, KHAN) }), KHAN, "2027-03").weekends, [{ saturday: M(6), silvis: true, east: false }], "weekendCapCounts: a Saturday he covers counts that weekend for him");
  eq(R.weekendCapCounts(mk({ [M(6)]: row(BURCHETT, KHAN) }), KHAN, "2027-03").weekends, [], "...a backup there does not, as before");
  // ...and so does the soft weekend-cap term of eligibility (Khan: at most 2 weekends a month)
  // (a blocked result carries no soft at all, so every reading below states ok beside the term - Khan's Saturday and
  // Sunday come as a pair, and a day he covers is the partner day)
  const wcSoft = (r) => [r.ok, r.hard, r.soft.filter((s) => s.reason.indexOf("weekend-cap") === 0).map((s) => s.reason)];
  const pair = (sat) => ({ [M(sat)]: row(KHAN), [M(sat + 1)]: row(KHAN) });
  const twoLater = Object.assign({}, pair(13), pair(20));         // his weekends of 3/13 and 3/20
  eq(wcSoft(ask(mk(twoLater), M(6), KHAN, { assume: [{ date: M(7), role: P }] })), [true, [], ["weekend-cap:2"]], "fixture: with two weekends held a third (Sat 3/6 + Sun 3/7) pays weekend-cap");
  eq(wcSoft(ask(mk(Object.assign({}, twoLater, { [M(7)]: row(BURCHETT, null, KHAN) })), M(6), KHAN)), [true, [], []], "a Saturday beside the Sunday he COVERS adds no weekend: that weekend already counts through the covered day (and the covered Sunday is its pair)");
  const coverWeekend = Object.assign({}, pair(6), pair(13), { [M(20)]: row(BURCHETT, null, KHAN), [M(21)]: row(BURCHETT, null, KHAN) });
  eq(wcSoft(ask(mk(coverWeekend), M(20), KHAN, DC)), [true, [], ["weekend-cap:2"]], "a standing cover weekend, third of the month, takes the held reading: it is the weekend past the cap");
  eq(wcSoft(ask(mk(coverWeekend), M(21), KHAN, DC)), [true, [], []], "...once per weekend - on its Saturday, not again on the Sunday");
  // a cap that counts East days: the covered East primary-week day is ONE whole day, counted once (made-up data: Fierce
  // with a soft 7 beside his hard 14; his East primary week 11/9 - 11/15 is seven days)
  const srE = clone(SA.seedToSurgeonRules(seed)); srE[FIERCE].monthlyCap = { primary: 14, preferred: 7, countsEastDays: true };
  const east = (rows) => makeCtx({ surgeonRules: srE, schedule: rows, timeOffRows: [] });
  const N10 = "2026-11-10", N20 = "2026-11-20";
  eq([east({}).per[FIERCE].capPreferred, east({}).per[FIERCE].countsEastDays, east({}).per[FIERCE].eastPrimaryDays.has(N10)], [7, true, true], "fixture: Fierce on a soft 7 that counts his East primary-week days; 11/10 is one");
  const eCov = { [N10]: row(ACTON, null, FIERCE) };
  eq(softCap(ask(east({ [N10]: row(ACTON) }), N10, FIERCE, DC)), [], "covering a day of his own East primary week adds nothing to the count: seven East days, exactly at 7");
  eq(R.overSoftLimitMonths(east(eCov), eCov), [], "...the walk agrees: 6 other East days + the covered one, whole = 7");
  const eCov2 = Object.assign({}, eCov, { [N20]: row(FIERCE) });
  eq(R.overSoftLimitDays(east(eCov2), eCov2), [{ day: N20, id: FIERCE, month: "2026-11", count: 8, limit: 7 }], "...and a whole Silvis day after it is the 8th (no half in his month: no split mark)");
}

step("Prompt 43: a standing cover inside the notice, and a derived vacation over a covered day");
{
  const DC = { dayCover: true };
  const TUE = "2026-12-15";                                       // 22 days after the tests' today (11/23): inside Khan's 56-day notice
  const rows = { [TUE]: { primary: BURCHETT, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null, dayCover: KHAN, dayCoverStart: "07:00", dayCoverEnd: "17:00" } };
  const standing = makeCtx({ schedule: rows, timeOffRows: [] });
  const sres = R.eligibility(standing, TUE, P, KHAN, Object.assign({ allHard: true }, DC));
  lacks(sres.hard, "hard-never-weekday", "a cover already on file is a fact as far as the notice goes (as a standing holder is)");
  hasSoft(sres, "hard-never-beyond-notice:Tue", "...it reads the soft term");
  blocked(R.eligibility(makeCtx({ schedule: rows, heldSchedule: {}, timeOffRows: [] }), TUE, P, KHAN, DC), "hard-never-weekday:Tue", "a NEW cover pick inside the notice is hard, like a new primary");
  blocked(R.eligibility(makeCtx({ schedule: rows, heldSchedule: { [TUE]: { primary: KHAN, backup: null } }, timeOffRows: [] }), TUE, P, KHAN, DC), "hard-never-weekday:Tue", "...a standing PRIMARY of that day is not a standing cover");
  // eastVacationConflicts lists the cover of a day inside his derived range - never with a trailing edge
  const ev = makeCtx({ schedule: { "2027-01-11": { primary: BURCHETT, backup: null, dayCover: KHAN }, "2027-01-13": { primary: ACTON, backup: null, dayCover: KHAN }, "2027-01-14": { primary: null, backup: null, dayCover: KHAN } }, eastVacationRanges: EV_RANGES, eastVacationReviews: [awayRow] });
  eq(R.eastVacationConflicts(ev), [{ day: "2027-01-13", role: "dayCover", surgeonId: KHAN, state: "away" }], "the covered day inside the range is listed as role dayCover; the day before is the primary's block only; a cover with no primary beside it is no cover");
}

step("Prompt 44 (the review, 12/4): Generate reads a SWAP on file as standing - fill-open-only and a locked backup keep it with no violation; the replace mode ends it (the cover stays, never put back on the backup)");
{
  const M = (n) => "2027-03-" + String(n).padStart(2, "0");
  const swapRow = (locked) => ({ primary: BURCHETT, backup: ACTON, primaryLocked: false, backupLocked: !!locked, source: "manual", externalCover: null, note: null, dayCover: ACTON, dayCoverStart: "07:00", dayCoverEnd: "17:00" });
  const run = (locked, opts) => G.generate(makeCtx({ schedule: { [M(3)]: swapRow(locked) }, timeOffRows: [], rangeStart: M(1), rangeEnd: M(14) }), M(1), M(14), Object.assign({ seed: 1, bestOf: 2 }, opts || {}));
  const onDay = (o) => (o.diagnostics.fixedViolations || []).concat(o.diagnostics.lockViolations || []).filter((v) => v.day === M(3) && v.role === B);
  const fill = run(false, { fillOpenOnly: true });
  eq([fill.schedule[M(3)].backup, fill.schedule[M(3)].dayCover], [ACTON, ACTON], "fill-open-only keeps a swap's held backup and its cover");
  eq(onDay(fill), [], "...and lists no violation for it (it read holds-day-cover before the review: genRunHeld dropped the cover)");
  // (review round 2) the summary warning names no slot kept by fill-open-only - before the fix it read "...; 1 kept by fill-open-only"
  ok(!fill.diagnostics.warnings.some((w) => /kept by fill-open-only/.test(w)), "...and the summary warning names no slot kept by fill-open-only: " + JSON.stringify(fill.diagnostics.warnings));
  const locked = run(true);
  eq([locked.schedule[M(3)].backup, locked.schedule[M(3)].dayCover, locked.schedule[M(3)].backupLocked], [ACTON, ACTON, true], "a LOCKED swap backup is kept by a plain Generate, the cover beside it");
  eq(onDay(locked), [], "...with no lock violation (the preview's red 'Lock violations' would name holds-day-cover)");
  const replaced = run(false);
  ok(replaced.schedule[M(3)].backup && replaced.schedule[M(3)].backup !== ACTON && replaced.schedule[M(3)].dayCover === ACTON, "the replace mode clears an UNLOCKED swap backup and never puts the cover back on it - the swap ends, the cover stays: " + JSON.stringify(replaced.schedule[M(3)]));
}

step("Prompt 43: Generate keeps the primary of a day with a cover, carries the cover and never makes him that day's backup");
{
  const M = (n) => "2027-03-" + String(n).padStart(2, "0");
  const base = () => ({ [M(3)]: { primary: BURCHETT, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null, dayCover: ACTON, dayCoverStart: "07:00", dayCoverEnd: "17:00" } });
  const run = (sched, seedN, opts) => G.generate(makeCtx({ schedule: sched, timeOffRows: [], rangeStart: M(1), rangeEnd: M(14) }), M(1), M(14), Object.assign({ seed: seedN, bestOf: 2 }, opts || {}));
  const seeds = [1, 2, 3, 4, 5, 6];
  const outs = seeds.map((s) => run(base(), s));
  eq(outs.map((o) => o.schedule[M(3)].primary), seeds.map(() => BURCHETT), "an UNLOCKED hand-set primary with a day cover is kept by every run (like a claimed day)");
  eq(outs.map((o) => [o.schedule[M(3)].dayCover, o.schedule[M(3)].dayCoverStart, o.schedule[M(3)].dayCoverEnd, o.schedule[M(3)].primaryLocked, o.schedule[M(3)].source]), seeds.map(() => [ACTON, "07:00", "17:00", false, "manual"]), "...the cover and its hours ride out on the row, with the row's own lock flag and source");
  ok(outs.every((o) => o.schedule[M(3)].backup !== ACTON), "...and the cover is never placed as that day's backup: " + JSON.stringify(outs.map((o) => o.schedule[M(3)].backup)));
  ok(outs.every((o) => o.schedule[M(3)].backup), "...the backup of the day is filled from the others: " + JSON.stringify(outs.map((o) => o.schedule[M(3)].backup)));
  ok(outs.every((o) => Object.keys(o.schedule).every((d) => d === M(3) || !("dayCover" in o.schedule[d]))), "no other output row carries a cover key");
  eq(Object.keys(run({}, 1).schedule[M(3)]).sort(), ["backup", "backupLocked", "externalCover", "note", "primary", "primaryLocked", "source"], "a row without a cover goes out with its seven keys, as before");
  // without the cover the same unlocked manual primary is regenerable (it does not stay Burchett's in every run)
  const plain = () => ({ [M(3)]: { primary: BURCHETT, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null } });
  eq(run(base(), 1).diagnostics.fixedSlots - run(plain(), 1).diagnostics.fixedSlots, 1, "the cover fixes exactly one more slot than the same row without it (the primary; its backup stays regenerable)");
  // a kept primary that breaks a rule is listed as kept "day-cover" (Burchett on a day off his recurring list)
  const o1 = run(base(), 1);
  eq(o1.diagnostics.fixedViolations, [{ day: M(3), role: P, id: BURCHETT, source: "manual", kept: "day-cover", reasons: ["not-recurring-available"] }], "a rule conflict of that kept primary reads kept 'day-cover'");
  ok(o1.diagnostics.warnings.indexOf("1 held slot(s) kept as facts, not as locks, break a rule - see fixedViolations: 1 on a day with a day cover, fixed in every mode") >= 0, "...and the summary warning says so in words: " + JSON.stringify(o1.diagnostics.warnings));
  // fill-open-only: the primary still reads "day-cover" (fixed in every mode comes first); a rule-breaking BACKUP of the same
  // day is kept by the mode, never by the cover (Sarkar outside her window) - and a plain Generate replaces that backup
  const withB = () => { const s = base(); s[M(3)].backup = SARKAR; return s; };
  eq(run(withB(), 1, { fillOpenOnly: true }).diagnostics.fixedViolations.filter((v) => v.day === M(3)).map((v) => [v.role, v.id, v.kept, v.reasons]), [[P, BURCHETT, "day-cover", ["not-recurring-available"]], [B, SARKAR, "fill-open-only", ["outside-window"]]], "fill-open-only: the primary is kept by the cover, the backup by the mode");
  const reB = run(withB(), 1).schedule[M(3)];
  ok(reB.backup && reB.backup !== SARKAR && reB.backup !== ACTON && reB.dayCover === ACTON, "a plain Generate regenerates the backup of a day with a cover (never to the cover): " + JSON.stringify(reB));
  // the cover is the only surgeon left for that day's backup: the slot stays open, with the reason in words for him
  const away = [KHAN, PHILIP, FIERCE, SARKAR].map((id) => ({ person_id: id, start_date: M(3), end_date: M(3) }));
  const forced = G.generate(makeCtx({ schedule: base(), timeOffRows: away, rangeStart: M(1), rangeEnd: M(14) }), M(1), M(14), { seed: 1, bestOf: 2 });
  eq([forced.schedule[M(3)].primary, forced.schedule[M(3)].backup, forced.schedule[M(3)].dayCover], [BURCHETT, null, ACTON], "with everyone else away the backup of the covered day stays OPEN - the cover is never its backup");
  const unc = forced.diagnostics.uncovered.filter((u) => u.day === M(3) && u.role === B);
  eq(unc.map((u) => [u.reasons[ACTON], u.reasons[BURCHETT]]), [[["holds-day-cover"], ["holds-other-role"]]], "...and the open slot says why: the cover holds-day-cover, the primary holds-other-role");
  // the preview's tallies: the split day is half a primary day for each of the two (range row = genRunStats, month row =
  // rules.talliesFor), restated here from the output rows - a weekend day too (Sat 3/6: Philip with Acton covering)
  const two = () => Object.assign(base(), { [M(6)]: { primary: PHILIP, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null, dayCover: ACTON, dayCoverStart: "07:00", dayCoverEnd: "17:00" } });
  const o2 = run(two(), 1), ids6 = [KHAN, BURCHETT, ACTON, PHILIP, FIERCE, SARKAR];
  const restated = {}; ids6.forEach((id) => { restated[id] = { primary: 0, backup: 0, total: 0, weekendDays: 0 }; });
  Object.keys(o2.schedule).forEach((d) => {
    const e = o2.schedule[d], wk = ["Fri", "Sat", "Sun"].indexOf(R.rdWeekday(d)) >= 0, part = e.dayCover ? 0.5 : 1;
    const add = (id, p, b) => { const t = restated[id]; if (!t) return; t.primary += p; t.backup += b; t.total += p + b; if (wk) t.weekendDays += p + b; };
    if (e.primary) add(e.primary, part, 0);
    if (e.dayCover) add(e.dayCover, 0.5, 0);
    if (e.backup) add(e.backup, 0, 1);
  });
  const view = (t) => ({ primary: t.primary, backup: t.backup, total: t.total, weekendDays: t.weekendDays });
  eq([o2.schedule[M(3)].dayCover, o2.schedule[M(6)].dayCover, o2.schedule[M(6)].primary], [ACTON, ACTON, PHILIP], "fixture: both covered days stand in the output");
  ok(restated[ACTON].primary % 1 === 0 && restated[BURCHETT].primary % 1 === 0.5 && restated[PHILIP].weekendDays % 1 === 0.5, "fixture: Acton's two halves make a whole, Burchett and Philip end on a half: " + JSON.stringify(restated));
  ids6.forEach((id) => {
    eq(view(o2.diagnostics.tallies[id].range), restated[id], "range tallies of " + id + " count a split day half for its primary and half for its cover");
    eq(view(o2.diagnostics.tallies[id].months["2027-03"]), restated[id], "...and the month row (rules.talliesFor) agrees for " + id);
  });
  // a cover key beside NO primary is no cover: the day is generated like any other and the stray key does not ride out
  const stray = { [M(3)]: { primary: null, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null, dayCover: ACTON, dayCoverStart: "07:00", dayCoverEnd: "17:00" } };
  const sOut = run(stray, 1);
  eq([!!sOut.schedule[M(3)].primary, "dayCover" in sOut.schedule[M(3)], sOut.diagnostics.fixedSlots], [true, false, run({}, 1).diagnostics.fixedSlots], "a cover key without a primary fixes nothing, the primary is generated and no cover key goes out");
  // the cover of a day of his own derived BACKUP week (Fierce, week of 11/9): the derived lock is not seeded on that day -
  // listed as a yield to his own cover - and stands on the other six
  const N = (n) => "2026-11-" + String(n).padStart(2, "0");
  const dRows = { [N(10)]: { primary: ACTON, backup: null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null, dayCover: FIERCE, dayCoverStart: "07:00", dayCoverEnd: "17:00" } };
  const dOut = G.generate(makeCtx({ schedule: dRows, timeOffRows: [] }), N(9), N(15), { seed: 1, bestOf: 2 });
  eq([dOut.schedule[N(10)].primary, dOut.schedule[N(10)].dayCover, dOut.schedule[N(10)].backup === FIERCE], [ACTON, FIERCE, false], "the cover of a day of his own derived backup week is not made its backup");
  eq(dOut.diagnostics.derivedYields, [{ day: N(10), role: B, derivedId: FIERCE, holderId: FIERCE, holderRole: "dayCover", holderSource: "manual" }], "...the day is listed as a yield to his own day cover");
  ok(dOut.diagnostics.warnings.indexOf("derived lock skipped: " + N(10) + " backup derived " + FIERCE + " but he is the day cover that day") >= 0, "...with its warning in words");
  eq([9, 11, 12, 13, 14, 15].map((n) => [dOut.schedule[N(n)].backup, dOut.schedule[N(n)].backupLocked]), [9, 11, 12, 13, 14, 15].map(() => [FIERCE, true]), "...and his derived backup lock stands on the other six days of the week");
}

// S1 (review 12/5): a two-way trade is judged on what each surgeon holds after BOTH legs - opts.release names the slots he
// gives up in the same trade, and they are counted off him (caps, runs, week and weekend counts). Generate, the regression and
// the publish preflight never pass it; the same-day other role stays refused; the evaluated slot is always his.
step("S1: opts.release - a trade is judged on the holdings after both legs");
{
  const J = (n) => "2027-06-" + String(n).padStart(2, "0");
  const row = (p, b) => ({ primary: p || null, backup: b || null, primaryLocked: false, backupLocked: false, source: "manual", externalCover: null, note: null });
  const T = { ignoreLocks: true, claim: true, allHard: true };   // tradeEligibility's own options
  const rel = (days, role) => ({ release: days.map(d => ({ date: d, role: role })) });
  // Burchett holds his hard 7 June primaries: one more is refused - unless he gives one of them up in the same trade
  const s7 = {}; [1, 4, 6, 9, 11, 13, 18].forEach(n => { s7[J(n)] = row(BURCHETT, null); });
  const c7 = makeCtx({ schedule: s7 });
  blocked(R.eligibility(c7, J(25), P, BURCHETT, T), "monthly-cap:7", "S1: his 8th June primary, nothing given up");
  okElig(R.eligibility(c7, J(25), P, BURCHETT, Object.assign({}, T, rel([J(18)], P))), "S1: a one-for-one primary swap inside the month at his 7");
  blocked(R.eligibility(c7, J(25), P, BURCHETT, Object.assign({}, T, rel([J(18)], B))), "monthly-cap:7", "S1: a released BACKUP slot frees no primary day");
  blocked(R.eligibility(c7, J(25), P, BURCHETT, Object.assign({}, T, rel([J(25)], P))), "monthly-cap:7", "S1: the evaluated slot is never released");
  // ... and his two-in-a-row primary limit: a day next to his run, when he gives the far end of the run away
  const s2 = {}; [12, 13].forEach(n => { s2[J(n)] = row(BURCHETT, null); });
  const c2 = makeCtx({ schedule: s2 });
  blocked(R.eligibility(c2, J(14), P, BURCHETT, T), "max-consecutive:2", "S1: a third primary in a row, nothing given up");
  okElig(R.eligibility(c2, J(14), P, BURCHETT, Object.assign({}, T, rel([J(12)], P))), "S1: the run stays two when he gives its first day away");
  // Philip's one backup weekend a month: his June weekend for another June weekend, as the trade card asks it (whole block)
  const sw = {}; [4, 5, 6].forEach(n => { sw[J(n)] = row(null, PHILIP); });
  const cw = makeCtx({ schedule: sw });
  const blk = [J(11), J(12), J(13)];
  const askBlock = (extra) => blk.map(d => R.eligibility(cw, d, B, PHILIP, Object.assign({ asBlockMember: true, assume: blk.filter(x => x !== d).map(x => ({ date: x, role: B })) }, T, extra || {})));
  askBlock().forEach((r, i) => blocked(r, "backup-weekend-cap:1", "S1: a second June backup weekend, day " + (i + 1)));
  askBlock(rel([J(4), J(5), J(6)], B)).forEach((r, i) => okElig(r, "S1: his June backup weekend swapped for another, day " + (i + 1)));
  // the same-day other role stays refused (the row's own check - schedule_days_distinct_roles, apply_trade check (d))
  const so = Object.assign({}, s7); so[J(19)] = row(null, BURCHETT);
  blocked(R.eligibility(makeCtx({ schedule: so }), J(19), P, BURCHETT, Object.assign({}, T, { release: [{ date: J(19), role: B }, { date: J(18), role: P }] })), "holds-other-role", "S1: giving up the day's backup never makes him its primary the same day");
  // without the option every result is the old one (Generate, the regression, the publish preflight)
  eq(R.eligibility(c7, J(25), P, BURCHETT), R.eligibility(c7, J(25), P, BURCHETT, { release: [] }), "S1: an empty release reads exactly as none");
  eq(R.eligibility(cw, J(12), B, PHILIP, { asBlockMember: true }), R.eligibility(cw, J(12), B, PHILIP, { asBlockMember: true, release: null }), "S1: a null release reads exactly as none");
}

const total = Date.now() - t0;
const BUDGET_MS = process.env.SILVIS_RULES_BUDGET_MS ? Math.floor(+process.env.SILVIS_RULES_BUDGET_MS) : 5000;
const budgetNote = "budget " + BUDGET_MS + " ms" + (process.env.SILVIS_RULES_BUDGET_MS ? " via SILVIS_RULES_BUDGET_MS" : "");
if (!(BUDGET_MS > 0)) { console.error("FAIL: SILVIS_RULES_BUDGET_MS must be a positive number of milliseconds, got " + JSON.stringify(process.env.SILVIS_RULES_BUDGET_MS)); process.exit(1); }
if (total > BUDGET_MS) { console.error("FAIL: test file took " + total + " ms (" + budgetNote + ")"); process.exit(1); }
console.log("ok " + N + " assertions (" + total + " ms; " + budgetNote + ")");
