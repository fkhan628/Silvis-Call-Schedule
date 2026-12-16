// Silvis Call Schedule - call pay (Faraz 9/27; reverses the 9/21 "no compensation logic" rule). Pure Node assertions.
//   node test/pay.test.js
// [A]-[H] the helpers.js pay model (payForDay / payForMonth / settings / validation / CSV) with OBVIOUSLY FAKE rates
// (stipend 100, weekday call-in 10, weekend/holiday call-in 20, activation 5) - the group's real figures are entered by
// the scheduler in the app and never appear in the repo (test/privacy.test.js A6d). Currency strings are built without a
// literal currency sign followed by digits (CUR below), so the privacy pin's "$ amount" scan stays clean.
// [I] config.js payDb in a vm sandbox (the four read states, no request without a fresh token, 0-row writes refused).
// [J] source pins: who sees the pay UI (payVisible), where the tables are named, what the audit rows carry, and that no
// notification / e-mail / calendar feed / share page / edge function ever mentions pay.
// [K] Faraz 9/27 item 5: (5a) the office coordinator reads pay read-only (Totals > Pay + its CSV; no My pay, no log form, no
// Pay rates, no write); (5b) the per-surgeon "Paid by the call stipend" switch (stipend_off_ids): a switched-off surgeon has
// no My pay and is left out of Totals > Pay and its CSV (fake rates, fake roster).
// [P43] Prompt 43 (Faraz 12/3): a day with a day cover is paid half to its primary and half to its cover - the stipend and
// the call-in rate halved (payHalf: the primary's half takes the odd cent), each paid only for his own call-in, the hours
// worked in full to whoever logged them; the month's primary days add the shares (fake rates).
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..");
const H = require(path.join(ROOT, "helpers.js"));

let passed = 0, failed = 0;
const queue = [];   // async checks run one after another (they share the sandbox's fetch stub and localStorage)
function check(name, fn) {
  if (fn.constructor && fn.constructor.name === "AsyncFunction") { queue.push({ name, fn }); return; }
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n     " + String(e && e.message || e).split("\n").join("\n     ")); }
}
const CUR = String.fromCharCode(36);
const day = (p, b, extra) => Object.assign({ primary: p || null, backup: b || null, primaryLocked: false, backupLocked: false, source: null, externalCover: null, note: null }, extra || {});
// FAKE rates only (see the header).
const FAKE_ROW = { id: "main", stipend_per_shift: 100, weekday_callin_rate: 10, weekend_holiday_callin_rate: 20, activation_rate: 5,
  activation_unit: "hour", weekend_days: ["Sat", "Sun"], holiday_unit_days_are_holidays: true, callin_required_weekday: true, callin_required_weekend_holiday: true };
const settings = (patch) => H.paySettingsFromRow(Object.assign({}, FAKE_ROW, patch || {}));
// Oct 2026: 10/1 Thu, 10/2 Fri, 10/3 Sat, 10/4 Sun, 10/5 Mon. Thanksgiving 2026: Thu 11/26 - Sun 11/29.
const HOLIDAYS = { units: { "2026": H.defaultHolidayUnits(2026) } };
const SCHED = {
  "2026-10-01": day("s1", "s2"), "2026-10-02": day("s1", "s2"), "2026-10-03": day("s1", "s2"), "2026-10-04": day("s2", "s1"),
  "2026-10-05": day(null, "s1", { externalCover: "Atwell" }), "2026-10-06": day("s1", null), "2026-10-20": day("s1", "s3"),
  "2026-11-26": day("s1", "s2"), "2026-11-28": day("s1", "s2"), "2026-01-15": day("s1", "s2"), "2026-12-24": day("s1", "s2"),
};
const log = (d, p, h, extra) => Object.assign({ id: "L-" + d + "-" + p + "-" + h, day: d, person_id: p, hours: h, note: null }, extra || {});
const TODAY = "2026-10-10";
const base = (patch) => Object.assign({ schedule: SCHED, holidays: HOLIDAYS, logs: [], settings: settings(), today: TODAY }, patch || {});

console.log("[A] day kinds - weekday / weekend / holiday, from the settings");
check("Thu is a weekday, Sat / Sun are weekend, Friday is a WEEKDAY by default (flag for Faraz)", () => {
  const s = settings(), hs = H.payHolidaySet(HOLIDAYS);
  assert.strictEqual(H.payDayKind("2026-10-01", s, hs), "weekday");
  assert.strictEqual(H.payDayKind("2026-10-02", s, hs), "weekday", "Friday");
  assert.strictEqual(H.payDayKind("2026-10-03", s, hs), "weekend");
  assert.strictEqual(H.payDayKind("2026-10-04", s, hs), "weekend");
  assert.deepStrictEqual(H.PAY_FLAG_DEFAULTS.weekendDays, ["Sat", "Sun"]);
});
check("Friday becomes a weekend day when added to weekendDays", () => {
  assert.strictEqual(H.payDayKind("2026-10-02", settings({ weekend_days: ["Fri", "Sat", "Sun"] }), {}), "weekend");
});
check("every day of a holiday unit is a holiday (Thanksgiving Thu-Sun, Christmas Eve), and a holiday beats a weekend", () => {
  const s = settings(), hs = H.payHolidaySet(HOLIDAYS);
  assert.strictEqual(H.payDayKind("2026-11-26", s, hs), "holiday", "Thanksgiving Thu");
  assert.strictEqual(H.payDayKind("2026-11-28", s, hs), "holiday", "Thanksgiving Sat - holiday, not weekend");
  assert.strictEqual(H.payDayKind("2026-12-24", s, hs), "holiday", "Christmas Eve");
});
check("holidayUnitDaysAreHolidays = false turns unit days back into weekday / weekend", () => {
  const s = settings({ holiday_unit_days_are_holidays: false }), hs = H.payHolidaySet(HOLIDAYS);
  assert.strictEqual(H.payDayKind("2026-11-26", s, hs), "weekday");
  assert.strictEqual(H.payDayKind("2026-11-28", s, hs), "weekend");
});
check("payHolidaySet reads the blob shape, a unit array and the ctx map", () => {
  assert.strictEqual(H.payHolidaySet(HOLIDAYS)["2026-11-27"], "Thanksgiving");
  assert.strictEqual(H.payHolidaySet([{ name: "X", days: ["2026-10-03"] }])["2026-10-03"], "X");
  assert.strictEqual(H.payHolidaySet({ "2026-10-03": { name: "Y", tier: "minor" } })["2026-10-03"], "Y");
  assert.deepStrictEqual(H.payHolidaySet(null), {});
});

console.log("\n[B] payForDay - components in integer cents");
check("a weekday primary day without a call-in: the stipend only", () => {
  const d = H.payForDay("2026-10-01", "s1", base());
  assert.deepStrictEqual(d.components, { stipend: 10000, callIn: 0, activation: 0 });
  assert.strictEqual(d.totalCents, 10000);
  assert.strictEqual(d.kind, "weekday");
  assert.strictEqual(d.calledIn, false);
  assert.strictEqual(d.projected, false);
  assert.deepStrictEqual(d.missing, []);
});
check("a weekday call-in with 2.75 after-hours hours: stipend + weekday call-in + 2.75 h x activation", () => {
  const d = H.payForDay("2026-10-01", "s1", base({ logs: [log("2026-10-01", "s1", 2.75)] }));
  assert.deepStrictEqual(d.components, { stipend: 10000, callIn: 1000, activation: 1375 });
  assert.strictEqual(d.totalCents, 12375);
  assert.strictEqual(d.hours, 2.75);
  assert.strictEqual(d.quarters, 11);
  assert.strictEqual(d.activations, 1);
});
check("a weekend call-in uses the weekend/holiday rate; several call-ins add their hours, the call-in rate is paid once", () => {
  const d = H.payForDay("2026-10-03", "s1", base({ logs: [log("2026-10-03", "s1", 1.75), log("2026-10-03", "s1", 1.5, { id: "L2" })] }));
  assert.strictEqual(d.kind, "weekend");
  assert.deepStrictEqual(d.components, { stipend: 10000, callIn: 2000, activation: 1625 });
  assert.strictEqual(d.activations, 2);
  assert.strictEqual(d.hours, 3.25);
});
check("a holiday call-in uses the weekend/holiday rate", () => {
  const d = H.payForDay("2026-11-26", "s1", base({ today: "2026-12-01", logs: [log("2026-11-26", "s1", 4)] }));
  assert.strictEqual(d.kind, "holiday");
  assert.strictEqual(d.holiday, "Thanksgiving");
  assert.deepStrictEqual(d.components, { stipend: 10000, callIn: 2000, activation: 2000 });
});
check("a call-in with 0 hours still earns the call-in rate (called in at all), no activation", () => {
  const d = H.payForDay("2026-10-01", "s1", base({ logs: [log("2026-10-01", "s1", 0)] }));
  assert.deepStrictEqual(d.components, { stipend: 10000, callIn: 1000, activation: 0 });
  assert.strictEqual(d.calledIn, true);
});
check("callInRequiredWeekday = false pays the weekday call-in rate on every weekday primary day", () => {
  const d = H.payForDay("2026-10-01", "s1", base({ settings: settings({ callin_required_weekday: false }) }));
  assert.strictEqual(d.components.callIn, 1000);
  const w = H.payForDay("2026-10-03", "s1", base({ settings: settings({ callin_required_weekday: false }) }));
  assert.strictEqual(w.components.callIn, 0, "the weekend flag is separate");
});
check("callInRequiredWeekendHoliday = false pays the weekend/holiday rate on every weekend / holiday primary day", () => {
  const w = H.payForDay("2026-10-03", "s1", base({ settings: settings({ callin_required_weekend_holiday: false }) }));
  assert.strictEqual(w.components.callIn, 2000);
  assert.strictEqual(H.payForDay("2026-10-01", "s1", base({ settings: settings({ callin_required_weekend_holiday: false }) })).components.callIn, 0);
});
check("activationUnit 'activation' pays per call-in, not per hour", () => {
  const d = H.payForDay("2026-10-03", "s1", base({ settings: settings({ activation_unit: "activation" }), logs: [log("2026-10-03", "s1", 1.75), log("2026-10-03", "s1", 6, { id: "L2" })] }));
  assert.strictEqual(d.components.activation, 1000, "2 call-ins x 5");
});
check("quarter-hour arithmetic stays in whole cents (0.25 h x a rate with cents rounds once)", () => {
  const d = H.payForDay("2026-10-01", "s1", base({ settings: settings({ activation_rate: 7.35 }), logs: [log("2026-10-01", "s1", 0.25)] }));
  assert.strictEqual(d.components.activation, 184, "735 x 1 / 4 = 183.75 -> 184");
  assert.ok(Number.isInteger(d.totalCents));
});
check("backup days and externally covered days are unpaid (null); another surgeon's primary day is null", () => {
  assert.strictEqual(H.payForDay("2026-10-04", "s1", base()), null, "s1 backup");
  assert.strictEqual(H.payForDay("2026-10-05", "s1", base()), null, "external cover, s1 backup");
  assert.strictEqual(H.payForDay("2026-10-05", "Atwell", base()), null, "external cover is nobody's");
  assert.strictEqual(H.payForDay("2026-10-01", "s2", base()), null, "s2 is backup that day");
  assert.strictEqual(H.payForDay("2026-10-07", "s1", base()), null, "no schedule row");
  assert.strictEqual(H.payForDay("bad", "s1", base()), null);
});
check("only the person's own logs of that day count", () => {
  const d = H.payForDay("2026-10-01", "s1", base({ logs: [log("2026-10-01", "s2", 3), log("2026-10-02", "s1", 3), log("2026-10-01T00:00:00", "s1", 1)] }));
  assert.strictEqual(d.activations, 1, "a timestamp-shaped day is read by its date");
  assert.strictEqual(d.hours, 1);
});

console.log("\n[C] earned vs projected");
check("today is earned; a later day is projected and counts the stipend only", () => {
  assert.strictEqual(H.payForDay("2026-10-06", "s1", base({ today: "2026-10-06" })).projected, false);
  const f = H.payForDay("2026-10-20", "s1", base());
  assert.strictEqual(f.projected, true);
  assert.deepStrictEqual(f.components, { stipend: 10000, callIn: 0, activation: 0 });
});
check("a projected day counts the call-in part when no call-in is required; logs on a future day are ignored", () => {
  const f = H.payForDay("2026-10-20", "s1", base({ settings: settings({ callin_required_weekday: false }), logs: [log("2026-10-20", "s1", 5)] }));
  assert.deepStrictEqual(f.components, { stipend: 10000, callIn: 1000, activation: 0 });
  assert.strictEqual(f.calledIn, false);
});

console.log("\n[D] missing rates are never 0");
check("no rates at all: every total is null and the missing keys are listed; the counts still show", () => {
  const s = H.paySettingsFromRow({ id: "main" });
  assert.strictEqual(s.state, "unset");
  const d = H.payForDay("2026-10-01", "s1", base({ settings: s, logs: [log("2026-10-01", "s1", 2)] }));
  assert.strictEqual(d.totalCents, null);
  assert.deepStrictEqual(d.components, { stipend: null, callIn: null, activation: null });
  assert.deepStrictEqual(d.missing.sort(), ["activationRate", "callInWeekdayRate", "stipendPerShift"]);
  assert.strictEqual(d.hours, 2);
  const m = H.payForMonth("s1", 2026, 9, base({ settings: s, logs: [log("2026-10-01", "s1", 2)] }));
  assert.strictEqual(m.month.earnedCents, null);
  assert.strictEqual(m.month.primaryDays, 5);
  assert.strictEqual(m.month.calledInDays, 1);
  assert.strictEqual(m.month.hours, 2);
});
check("partial rates: a component whose rate is not needed does not make the day null", () => {
  const s = settings({ weekend_holiday_callin_rate: null, activation_rate: "" });
  assert.strictEqual(s.state, "partial");
  const plain = H.payForDay("2026-10-03", "s1", base({ settings: s }));
  assert.strictEqual(plain.totalCents, 10000, "no call-in -> the weekend rate is not needed");
  const called = H.payForDay("2026-10-03", "s1", base({ settings: s, logs: [log("2026-10-03", "s1", 1)] }));
  assert.strictEqual(called.totalCents, null);
  assert.deepStrictEqual(called.missing.sort(), ["activationRate", "callInWeekendHolidayRate"]);
});

console.log("\n[E] payForMonth - month, YTD, orphans");
check("October: rows per primary day, month + YTD totals split by today", () => {
  const logs = [log("2026-10-01", "s1", 2.75), log("2026-10-03", "s1", 3)];
  const m = H.payForMonth("s1", 2026, 9, base({ logs }));
  assert.deepStrictEqual(m.days.map(d => d.day), ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-06", "2026-10-20"]);
  // earned: 10/1 12375, 10/2 10000, 10/3 13500, 10/6 10000 = 45875; projected: 10/20 10000
  assert.strictEqual(m.month.earnedCents, 45875);
  assert.strictEqual(m.month.projectedCents, 10000);
  assert.strictEqual(m.month.earnedDays, 4);
  assert.strictEqual(m.month.projectedDays, 1);
  assert.strictEqual(m.month.calledInDays, 2);
  assert.strictEqual(m.month.hours, 5.75);
  // YTD adds Jan 15 (10000)
  assert.strictEqual(m.ytd.earnedCents, 55875);
  assert.strictEqual(m.ytd.primaryDays, 6);
  assert.strictEqual(m.ytdFrom, "2026-01-01");
  assert.strictEqual(m.to, "2026-10-31");
});
check("YTD ends at the selected month's last day (a later month's days are not in an earlier month's YTD)", () => {
  const sep = H.payForMonth("s1", 2026, 8, base());
  assert.strictEqual(sep.month.primaryDays, 0);
  assert.strictEqual(sep.ytd.primaryDays, 1, "Jan 15 only");
  const dec = H.payForMonth("s1", 2026, 11, base({ today: "2027-01-05" }));
  assert.strictEqual(dec.ytd.primaryDays, 9, "1/15, five in October, 11/26, 11/28, 12/24");
  assert.strictEqual(dec.ytd.projectedCents, 0);
});
check("orphan logs: a call-in on a day the person is no longer primary is listed, never counted", () => {
  const logs = [log("2026-10-04", "s1", 2), log("2026-10-01", "s1", 1), log("2026-10-04", "s2", 1)];
  const m = H.payForMonth("s1", 2026, 9, base({ logs }));
  assert.deepStrictEqual(m.orphanLogs.map(l => l.day), ["2026-10-04"]);
  assert.strictEqual(m.month.hours, 1);
});
check("payTotalsRows: one row per active pool surgeon, roster order; outside surgeons never; an inactive one only with pay in that year", () => {
  const roster = [{ id: "s1", name: "Khan", code: "FAK" }, { id: "s2", name: "Burchett", code: "MAB" }, { id: "x1", name: "Atwell", type: "external" }, { id: "s9", name: "Gone", active: false }];
  const rows = H.payTotalsRows(roster, 2026, 9, base({ logs: [log("2026-10-04", "s2", 1)] }));
  assert.deepStrictEqual(rows.map(r => r.id), ["s1", "s2"], "s9 has no primary day and no call-in in 2026 - left out");
  assert.ok(rows.every(r => r.inactive === false));
  assert.strictEqual(rows[1].month.primaryDays, 1);
  assert.strictEqual(rows[1].month.earnedCents, 10000 + 2000 + 500);
  assert.deepStrictEqual(H.payTotalsRows(null, 2026, 9, base()), []);
});
check("payTotalsRows keeps an INACTIVE surgeon who earned pay earlier in the year (month + YTD + the CSV), marked inactive", () => {
  const roster = [{ id: "s1", name: "Khan", code: "FAK" }, { id: "s9", name: "Gone", code: "GON", active: false }];
  const sched = Object.assign({}, SCHED, { "2026-03-10": day("s9", "s1"), "2026-10-07": day("s9", "s1") });
  const rows = H.payTotalsRows(roster, 2026, 9, base({ schedule: sched }));
  assert.deepStrictEqual(rows.map(r => r.id), ["s1", "s9"]);
  const gone = rows[1];
  assert.strictEqual(gone.inactive, true);
  assert.strictEqual(gone.month.primaryDays, 1, "10/7");
  assert.strictEqual(gone.ytd.primaryDays, 2, "3/10 + 10/7");
  assert.strictEqual(gone.ytd.earnedCents, 20000);
  assert.strictEqual(H.payCsv(rows, 2026, 9).text.split("\r\n")[2], "2026-10,Gone (inactive),GON,1,0,0,100.00,0.00,200.00,0.00");
  // a call-in in the year without a primary day (an orphan) also keeps him listed; another year's pay does not
  assert.deepStrictEqual(H.payTotalsRows(roster, 2026, 9, base({ logs: [log("2026-10-04", "s9", 1)] })).map(r => r.id), ["s1", "s9"]);
  assert.deepStrictEqual(H.payTotalsRows(roster, 2026, 9, base({ schedule: Object.assign({}, SCHED, { "2025-03-10": day("s9", "s1") }) })).map(r => r.id), ["s1"]);
});

console.log("\n[F] settings row <-> settings");
check("paySettingsFromRow tolerates null, [] and junk (defaults, rates null, state unset)", () => {
  [null, undefined, [], "x", 42, { stipend_per_shift: "abc", weekend_days: "junk", activation_unit: "day", callin_required_weekday: "yes" }].forEach((v) => {
    const s = H.paySettingsFromRow(v);
    assert.strictEqual(s.state, "unset", JSON.stringify(v));
    assert.deepStrictEqual(s.weekendDays, ["Sat", "Sun"]);
    assert.strictEqual(s.activationUnit, "hour");
    assert.strictEqual(s.callInRequiredWeekday, true);
    assert.strictEqual(s.holidayUnitDaysAreHolidays, true);
    H.PAY_RATE_KEYS.forEach(k => assert.strictEqual(s.rates[k], null));
  });
});
check("paySettingsFromRow reads string numerics (numeric columns come back as numbers or strings), a one-row array, a JSON-string weekend list", () => {
  const s = H.paySettingsFromRow([{ stipend_per_shift: "100.00", weekday_callin_rate: 10, weekend_holiday_callin_rate: "20", activation_rate: "5.5", weekend_days: '["Sun","Fri","Sat"]' }]);
  assert.strictEqual(s.state, "set");
  assert.deepStrictEqual(s.rates, { stipendPerShift: 100, callInWeekdayRate: 10, callInWeekendHolidayRate: 20, activationRate: 5.5 });
  assert.deepStrictEqual(s.weekendDays, ["Fri", "Sat", "Sun"], "week order");
  assert.strictEqual(H.paySettingsFromRow({ stipend_per_shift: -1 }).rates.stipendPerShift, null, "out of range = not set");
  assert.deepStrictEqual(H.paySettingsFromRow({ weekend_days: [] }).weekendDays, [], "an empty weekend list is valid");
});
check("paySettingsToRow round-trips, keeps null as null (never 0) and rounds to cents", () => {
  const row = H.paySettingsToRow(settings({ activation_rate: 5.555, weekday_callin_rate: null }));
  assert.strictEqual(row.id, "main");
  assert.strictEqual(row.activation_rate, 5.56);
  assert.strictEqual(row.weekday_callin_rate, null);
  assert.deepStrictEqual(H.paySettingsToRow(H.paySettingsFromRow(row)), row);
  // 9/27 item 5b: stipend_off_ids (the roster ids NOT paid by the call stipend) is saved with the rates - deliberate pin change
  assert.deepStrictEqual(Object.keys(row).sort(), ["activation_rate", "activation_unit", "callin_required_weekday", "callin_required_weekend_holiday", "holiday_unit_days_are_holidays", "id", "stipend_off_ids", "stipend_per_shift", "weekday_callin_rate", "weekend_days", "weekend_holiday_callin_rate"]);
  assert.deepStrictEqual(row.stipend_off_ids, [], "nobody is switched off by default");
});
check("payRatesChanged names the changed keys and carries no value", () => {
  const ch = H.payRatesChanged(FAKE_ROW, Object.assign({}, FAKE_ROW, { stipend_per_shift: 101, weekend_days: ["Fri", "Sat", "Sun"] }));
  assert.deepStrictEqual(ch, ["stipendPerShift", "weekendDays"]);
  assert.ok(ch.every(k => typeof k === "string" && !/\d/.test(k)));
  assert.deepStrictEqual(H.payRatesChanged(null, { id: "main" }), []);
  assert.deepStrictEqual(H.payRatesChanged(null, FAKE_ROW), H.PAY_RATE_KEYS);
});
check("PAY_FLAG_DEFAULTS holds flags only - no number anywhere", () => {
  const walk = (v) => typeof v === "number" ? assert.fail("a number in PAY_FLAG_DEFAULTS") : (v && typeof v === "object" ? Object.values(v).forEach(walk) : null);
  walk(H.PAY_FLAG_DEFAULTS);
});

console.log("\n[G] validation, read states, error words");
const V = (input, patch) => H.payLogValidate(input, Object.assign({ schedule: SCHED, personId: "s1", today: TODAY, logs: [] }, patch || {}));
check("payLogValidate accepts a past primary day with quarter hours and a plain note", () => {
  assert.strictEqual(V({ day: "2026-10-01", hours: 2.25, note: "trauma activation, OR till 2am" }), null);
  assert.strictEqual(V({ day: "2026-10-01", hours: "0", note: "" }), null);
  assert.strictEqual(V({ day: TODAY === "2026-10-10" ? "2026-10-06" : TODAY, hours: 24 }), null);
});
check("payLogValidate refuses: no day, not primary (backup), future, bad hours, over 24 h per day, long / contact-like note", () => {
  assert.match(V({ day: "", hours: 1 }), /Pick the call day/);
  assert.match(V({ day: "2026-10-04", hours: 1 }), /primary only/, "s1 is backup on 10/4");
  assert.match(V({ day: "2026-10-20", hours: 1 }), /after today/);
  ["", null, "abc", -0.25, 24.25, 0.3, 1.1].forEach(h => assert.match(V({ day: "2026-10-01", hours: h }), /quarter-hour/, String(h)));
  assert.match(V({ day: "2026-10-01", hours: 2 }, { logs: [log("2026-10-01", "s1", 23)] }), /at most 24 hours/);
  assert.strictEqual(V({ day: "2026-10-01", hours: 2 }, { logs: [log("2026-10-01", "s1", 23, { id: "E" })], editingId: "E" }), null, "editing a row replaces its own hours");
  assert.match(V({ day: "2026-10-01", hours: 1, note: "x".repeat(201) }), /200 characters/);
  assert.match(V({ day: "2026-10-01", hours: 1, note: "reach me a@b" }), /contact data/);
  assert.match(V({ day: "2026-10-01", hours: 1, note: "call 5551234567" }), /contact data/);
});
check("payReadFailureState: a missing table is 'unavailable', every other failure 'failed'", () => {
  assert.strictEqual(H.payReadFailureState(404, '{"code":"PGRST205","message":"Could not find the table \'public.call_pay_logs\' in the schema cache"}'), "unavailable");
  assert.strictEqual(H.payReadFailureState(404, '{"code":"42P01","message":"relation \\"public.call_pay_logs\\" does not exist"}'), "unavailable");
  assert.strictEqual(H.payReadFailureState(400, 'relation "public.call_pay_settings" does not exist'), "unavailable");
  assert.strictEqual(H.payReadFailureState(500, "PGRST205"), "failed");
  assert.strictEqual(H.payReadFailureState(401, "JWT expired"), "failed");
  assert.strictEqual(H.payReadFailureState(403, "permission denied"), "failed");
  assert.strictEqual(H.payReadFailureState(404, "<html>not found</html>"), "failed", "a 404 without the token is not a missing table");
  assert.strictEqual(H.payReadFailureState(400, '{"code":"42703","details":null,"hint":null,"message":"column call_pay_logs.xyz does not exist"}'), "failed", "a missing COLUMN (400 42703) is a real failure, not 'available after the next update'");
  assert.strictEqual(H.payReadFailureState(400, 'column "xyz" does not exist'), "failed");
  assert.strictEqual(H.payReadFailureState(400, 'relation "public.schedule_days" does not exist'), "failed", "only a pay table's absence is 'unavailable'");
  assert.strictEqual(H.payReadFailureState(404, '{"code":"PGRST204","message":"Could not find the column"}'), "failed");
});
console.log("\n[G2] year-aware view state - another year's call-ins are never shown as this year's");
{
  const S0 = { settings: "unread", logs: "unread", loadedYear: null, attemptYear: null, settingsLoaded: false };
  const OK = (rows) => ({ state: "ok", rows: rows || [], row: null });
  const after = (prev, y, st, lg) => H.payStateAfterRead(H.payStateBeforeRead(prev, y), y, st, lg);
  check("payViewState: nothing read yet -> loading; 'unavailable' wins over everything", () => {
    assert.strictEqual(H.payViewState(null, 2026), "loading");
    assert.strictEqual(H.payViewState(S0, 2026), "loading");
    assert.strictEqual(H.payViewState(Object.assign({}, S0, { logs: "unavailable", loadedYear: 2026, attemptYear: 2026 }), 2026), "unavailable");
    assert.strictEqual(H.payViewState(Object.assign({}, S0, { settings: "unavailable", logs: "ok", loadedYear: 2026, attemptYear: 2026 }), 2026), "unavailable");
  });
  check("a loaded year reads ok; the same year after a failed refresh reads stale (the rows ARE that year's)", () => {
    const s26 = after(S0, 2026, OK(), OK());
    assert.deepStrictEqual(s26, { settings: "ok", settingsLoaded: true, logs: "ok", loadedYear: 2026, attemptYear: 2026 });
    assert.strictEqual(H.payViewState(s26, 2026), "ok");
    const stale = after(s26, 2026, OK(), { state: "failed" });
    assert.strictEqual(H.payViewState(stale, 2026), "stale");
  });
  check("year mismatch: 2026 held, 2025 requested -> loading while in flight, never ok", () => {
    const s26 = after(S0, 2026, OK(), OK());
    const inFlight = H.payStateBeforeRead(s26, 2025);
    assert.strictEqual(inFlight.logs, "unread");
    assert.strictEqual(H.payViewState(inFlight, 2025), "loading");
    assert.strictEqual(H.payViewState(s26, 2025), "loading", "even without a read started (Totals' year differs for a render)");
  });
  check("year mismatch + failed read -> failed (not ok with no call-ins)", () => {
    const s = after(after(S0, 2026, OK(), OK()), 2025, OK(), { state: "failed" });
    assert.strictEqual(s.loadedYear, 2026);
    assert.strictEqual(H.payViewState(s, 2025), "failed");
    assert.strictEqual(H.payViewState(S0.logs && after(S0, 2025, OK(), { state: "failed" }), 2025), "failed", "a first read that failed");
  });
  check("year mismatch + skipped read (no fresh token) -> skipped, not a carried-over ok", () => {
    const s = after(after(S0, 2026, OK(), OK()), 2025, { state: "skipped" }, { state: "skipped" });
    assert.strictEqual(s.logs, "skipped");
    assert.strictEqual(H.payViewState(s, 2025), "skipped");
    assert.strictEqual(s.settings, "ok", "the settings read before stays");
    const first = after(S0, 2026, { state: "skipped" }, { state: "skipped" });
    assert.strictEqual(H.payViewState(first, 2026), "skipped", "a skipped FIRST read is not an endless 'Loading'");
    assert.strictEqual(first.settings, "skipped");
    const same = after(after(S0, 2026, OK(), OK()), 2026, { state: "skipped" }, { state: "skipped" });
    assert.strictEqual(H.payViewState(same, 2026), "ok", "same year: a skip keeps what is held");
  });
  check("switching back to the held year reads ok at once (its rows are held), and a later answer settles it", () => {
    const s = after(after(S0, 2026, OK(), OK()), 2025, OK(), { state: "failed" });
    const back = H.payStateBeforeRead(s, 2026);
    assert.strictEqual(H.payViewState(back, 2026), "ok");
  });
  check("out-of-order answers: only the latest request's answer is applied (the caller's sequence check), so the view matches the year shown", () => {
    // 2026 -> 2025 -> 2026: requests A(2025) and B(2026) both in flight; B answers first, A late. The component drops A (seq).
    let s = after(S0, 2026, OK(), OK());
    let seq = 0; const reqA = { y: 2025, seq: ++seq }; s = H.payStateBeforeRead(s, 2025);
    const reqB = { y: 2026, seq: ++seq }; s = H.payStateBeforeRead(s, 2026);
    const land = (req, st, lg) => { if (req.seq !== seq) return; s = H.payStateAfterRead(s, req.y, st, lg); };
    land(reqB, OK(), OK());
    land(reqA, OK(), OK());   // late, dropped
    assert.strictEqual(s.loadedYear, 2026);
    assert.strictEqual(H.payViewState(s, 2026), "ok");
    // without the sequence check the late answer would move loadedYear to 2025 and 2026 would read "loading" again
    assert.strictEqual(H.payViewState(H.payStateAfterRead(s, 2025, OK(), OK()), 2026), "loading");
  });
  check("payRatesView: a rates read that never succeeded is failed / loading - never 'rates not set yet'", () => {
    assert.strictEqual(H.payRatesView(Object.assign({}, S0, { settings: "failed" }), null), "failed");
    assert.strictEqual(H.payRatesView(Object.assign({}, S0, { settings: "skipped" }), null), "failed");
    assert.strictEqual(H.payRatesView(S0, null), "loading");
    assert.strictEqual(H.payRatesView(Object.assign({}, S0, { settings: "ok", settingsLoaded: true }), null), "unset");
    assert.strictEqual(H.payRatesView(Object.assign({}, S0, { settings: "failed", settingsLoaded: true }), FAKE_ROW), "set", "a failed refresh keeps the rates loaded before");
    assert.strictEqual(H.payRatesView(Object.assign({}, S0, { settings: "ok", settingsLoaded: true }), { id: "main", stipend_per_shift: 100 }), "partial");
  });
}
check("payErrorText maps the guard tokens, RLS and a 0-row answer to words", () => {
  assert.match(H.payErrorText({ message: "PY001 PAY_FUTURE: ..." }), /after today/);
  assert.match(H.payErrorText('{"code":"PY002","message":"PAY_NOT_PRIMARY: ..."}'), /primary only/);
  assert.match(H.payErrorText("PY003"), /24 hours/);
  assert.match(H.payErrorText({ code: "23514", message: "violates check constraint" }), /quarter hours/);
  assert.match(H.payErrorText("42501 new row violates row-level security policy"), /Not allowed/);
  assert.match(H.payErrorText("0 rows: the call-in was not changed"), /Nothing changed/);
  assert.strictEqual(H.payErrorText({ message: "PGRST205" }), H.PAY_UNAVAILABLE_TEXT);
  assert.match(H.payErrorText("boom"), /connection/);
});
check("payLogAuditText names the person, the day and the hours - never an amount", () => {
  assert.strictEqual(H.payLogAuditText("logged", "Khan", { day: "2026-10-03", hours: 1.5 }), "Call-in logged: Khan Sat 10/3, 1.5 h");
  assert.ok(!/\$|USD/.test(H.payLogAuditText("deleted", "Khan", { day: "2026-10-03", hours: 2 })));
});

console.log("\n[H] money + CSV");
check("payMoney formats cents in en-US currency and null as '-'", () => {
  assert.strictEqual(H.payMoney(123450), CUR + "1,234.50");
  assert.strictEqual(H.payMoney(0), CUR + "0.00");
  assert.strictEqual(H.payMoney(null), "-");
  assert.strictEqual(H.payMoney(undefined), "-");
});
check("payCsv: file name, header, plain 2-decimal amounts, no currency sign, an unset amount left empty", () => {
  const roster = [{ id: "s1", name: "Khan", code: "FAK" }, { id: "s2", name: "Burchett", code: "MAB" }];
  const rows = H.payTotalsRows(roster, 2026, 9, base({ logs: [log("2026-10-01", "s1", 2.75)] }));
  const c = H.payCsv(rows, 2026, 9);
  assert.strictEqual(c.name, "silvis-pay-2026-10.csv");
  const lines = c.text.split("\r\n");
  assert.strictEqual(lines[0], "Month,Surgeon,Code,Primary days,Called-in days,Hours,Earned (month),Projected (month),YTD earned,YTD projected");
  assert.strictEqual(lines[1], "2026-10,Khan,FAK,5,1,2.75,423.75,100.00,523.75,100.00");
  assert.ok(!c.text.includes(CUR));
  const unset = H.payCsv(H.payTotalsRows(roster, 2026, 9, base({ settings: H.paySettingsFromRow(null) })), 2026, 9);
  assert.strictEqual(unset.text.split("\r\n")[1], "2026-10,Khan,FAK,5,0,0,,,,");
});

console.log("\n[I] config.js payDb (sandboxed)");
{
  const sandbox = {
    console: { log() {}, warn() {}, error() {} }, atob: (s) => Buffer.from(s, "base64").toString("binary"), btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    localStorage: { _m: {}, getItem(k) { return this._m[k] === undefined ? null : this._m[k]; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
    navigator: { userAgent: "node" }, Date, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, Promise, encodeURIComponent, setTimeout, clearTimeout,
    __fetch: null,
  };
  sandbox.fetch = (...a) => sandbox.__fetch(...a);
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8"), sandbox, { filename: "config.js" });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "helpers.js"), "utf8"), sandbox, { filename: "helpers.js" });
  const payDb = vm.runInContext("payDb", sandbox);
  const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => (typeof body === "string" ? JSON.parse(body) : body), text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64").replace(/=+$/, "");
  const FRESH = "h." + b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 3600 }) + ".s";
  const STALE = "h." + b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) - 60 }) + ".s";
  const calls = [];
  const serve = (fn) => { calls.length = 0; sandbox.__fetch = async (url, init) => { calls.push({ url: String(url), init: init || {} }); return fn(String(url), init || {}); }; };
  check("no token / a stale token -> 'skipped', and NO request goes out (never an anon read of pay data)", async () => {
    serve(() => resp(200, []));
    sandbox.localStorage._m = {};
    assert.strictEqual((await payDb.loadSettings()).state, "skipped");
    sandbox.localStorage._m = { "silvis-auth-token": STALE };
    assert.strictEqual((await payDb.loadLogs({ from: "2026-01-01", to: "2026-12-31" })).state, "skipped");
    assert.strictEqual(calls.length, 0);
  });
  check("ok: the settings row (or null), the logs with the person filter and the user's JWT", async () => {
    sandbox.localStorage._m = { "silvis-auth-token": FRESH };
    serve((url) => resp(200, /call_pay_settings/.test(url) ? [{ id: "main" }] : [{ id: "a", day: "2026-10-01", person_id: "s1", hours: 1 }]));
    const s = await payDb.loadSettings();
    assert.strictEqual(s.state, "ok");
    assert.strictEqual(s.row.id, "main");
    assert.match(calls[0].url, /\/rest\/v1\/call_pay_settings\?select=\*&id=eq\.main$/);
    assert.strictEqual(calls[0].init.headers.Authorization, "Bearer " + FRESH);
    const l = await payDb.loadLogs({ personId: "s1", from: "2026-01-01", to: "2026-12-31" });
    assert.strictEqual(l.state, "ok");
    assert.strictEqual(l.rows.length, 1);
    assert.match(calls[1].url, /call_pay_logs\?select=\*&day=gte\.2026-01-01&day=lte\.2026-12-31&person_id=eq\.s1&order=day\.asc,created_at\.asc,id\.asc&limit=1000&offset=0$/);
    serve(() => resp(200, []));
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await payDb.loadSettings())), { state: "ok", row: null });
    const all = await payDb.loadLogs({ personId: null, from: "2026-01-01", to: "2026-12-31" });
    assert.ok(!/person_id=/.test(calls[1].url), "the scheduler's read names no person");
    assert.strictEqual(all.rows.length, 0, "a real empty answer is ok + []");
  });
  check("the call-in read PAGES past PostgREST's max-rows (a capped 200 must not drop the latest days); the settings read does not", async () => {
    sandbox.localStorage._m = { "silvis-auth-token": FRESH };
    const page = (n, from) => Array.from({ length: n }, (_, i) => ({ id: "r" + (from + i), day: "2026-10-01", person_id: "s1", hours: 1 }));
    serve((url) => { const off = Number((url.match(/offset=(\d+)/) || [])[1]); return resp(200, off === 0 ? page(1000, 0) : off === 1000 ? page(1000, 1000) : page(7, 2000)); });
    const l = await payDb.loadLogs({ from: "2026-01-01", to: "2026-12-31" });
    assert.strictEqual(l.state, "ok");
    assert.strictEqual(l.rows.length, 2007);
    assert.deepStrictEqual(calls.map(c => (c.url.match(/offset=(\d+)/) || [])[1]), ["0", "1000", "2000"]);
    assert.strictEqual(new Set(l.rows.map(r => r.id)).size, 2007);
    serve((url) => /offset=1000/.test(url) ? resp(500, "boom") : resp(200, page(1000, 0)));
    assert.strictEqual((await payDb.loadLogs({ from: "2026-01-01", to: "2026-12-31" })).state, "failed", "a failing later page fails the whole read (never a truncated ok)");
    serve(() => resp(200, [{ id: "main" }]));
    await payDb.loadSettings();
    assert.ok(!/limit=|offset=/.test(calls[0].url), "the one-row settings read is not paged");
  });
  check("unavailable: the missing-table 404 (PGRST205) - never an empty ok", async () => {
    sandbox.localStorage._m = { "silvis-auth-token": FRESH };
    serve(() => resp(404, '{"code":"PGRST205","details":null,"hint":null,"message":"Could not find the table \'public.call_pay_logs\' in the schema cache"}'));
    assert.strictEqual((await payDb.loadLogs({ from: "2026-01-01", to: "2026-12-31" })).state, "unavailable");
    assert.strictEqual((await payDb.loadSettings()).state, "unavailable");
  });
  check("failed: a 500, a 403, a non-array body, a network error, missing dates", async () => {
    sandbox.localStorage._m = { "silvis-auth-token": FRESH };
    serve(() => resp(500, "boom"));
    assert.strictEqual((await payDb.loadSettings()).state, "failed");
    serve(() => resp(403, '{"code":"42501"}'));
    assert.strictEqual((await payDb.loadSettings()).state, "failed");
    serve(() => resp(200, { message: "not a list" }));
    assert.strictEqual((await payDb.loadSettings()).state, "failed");
    serve(() => { throw new Error("offline"); });
    const n = await payDb.loadSettings();
    assert.strictEqual(n.state, "failed");
    assert.match(n.error, /offline/);
    assert.strictEqual((await payDb.loadLogs({ from: "x", to: "2026-12-31" })).state, "failed");
  });
  check("writes: update / delete with 0 rows come back refused; a real row comes back ok; saveSettings upserts on id", async () => {
    sandbox.localStorage._m = { "silvis-auth-token": FRESH };
    serve(() => resp(200, []));
    assert.match((await payDb.updateLog("a", { hours: 2 })).error, /^0 rows/);
    assert.match((await payDb.deleteLog("a")).error, /^0 rows/);
    assert.strictEqual(calls[1].init.method, "DELETE");
    assert.match(calls[1].url, /call_pay_logs\?id=eq\.a$/);
    serve(() => resp(200, [{ id: "a", hours: 2 }]));
    assert.strictEqual((await payDb.updateLog("a", { hours: 2 })).error, null);
    assert.strictEqual((await payDb.deleteLog("a")).error, null);
    serve(() => resp(201, [{ id: "n1", day: "2026-10-01" }]));
    const add = await payDb.addLog({ day: "2026-10-01", person_id: "s1", hours: 1 });
    assert.strictEqual(add.error, null);
    assert.strictEqual(add.data.id, "n1");
    serve(() => resp(403, '{"code":"42501","message":"new row violates row-level security policy"}'));
    assert.match((await payDb.addLog({ day: "2026-10-01", person_id: "s2", hours: 1 })).error, /42501|row-level/);
    serve(() => resp(201, ""));
    await payDb.saveSettings({ id: "main" });
    assert.match(calls[0].url, /call_pay_settings\?on_conflict=id$/);
    assert.strictEqual(calls[0].init.method, "POST");
  });
}

console.log("\n[J] source pins - who sees pay, where the tables are named, what never carries pay");
const SRC = fs.readFileSync(path.join(ROOT, "index-source.html"), "utf8");
const CFG = fs.readFileSync(path.join(ROOT, "config.js"), "utf8");
const HLP = fs.readFileSync(path.join(ROOT, "helpers.js"), "utf8");
check("E2: identify the payroll download and keep the handling warning visible", () => {
  const i = SRC.indexOf('data-testid="pay-csv"');
  const control = SRC.slice(i, i + 650);
  assert.ok(i > 0 && control.includes('aria-describedby="pay-csv-help"') && control.includes("Download named pay report"));
  assert.ok(control.includes('id="pay-csv-help"') && control.includes("Contains pay by surgeon.") && control.includes("payroll location") && control.includes("close the preview on shared devices."));
});
check("A7: an unread schedule cannot reach either pay model, orphan Delete or the Pay CSV", () => {
  const page = SRC.replace(/\r\n/g, "\n");
  for (const [fn, model] of [["PayCard", "payForMonth("], ["PayTotalsPanel", "payTotalsRows("]]) {
    const body = page.slice(page.indexOf("function " + fn + "("));
    const wait = body.indexOf("if (!daysShown) return ");
    assert.ok(wait > 0 && wait < body.indexOf(model), fn + " must wait before calculating");
    assert.ok(body.slice(wait, body.indexOf(model)).includes("{payScheduleWait}"));
  }
  assert.match(page, /<PayCard .*daysShown=\{daysShown\}/);
  assert.match(page, /<TotalsCard .*payData=\{\{ daysShown, payScheduleWait,/);
  assert.match(page, /<PayTotalsPanel .*daysShown=\{payData && payData.daysShown\}/);
  assert.match(page, /const payScheduleWait = [\s\S]{0,400}onClick=\{retryDaysLoad\} disabled=\{daysRetrying\}/);
  const del = page.slice(page.indexOf("const deletePayLog = async"));
  assert.ok(del.indexOf("if (!daysShown)") > 0 && del.indexOf("if (!daysShown)") < del.indexOf("window.confirm("));
});
check("A7: calling exportPay directly is inert until days are shown, even with a paid year ready", () => {
  const page = SRC.replace(/\r\n/g, "\n"), a = page.indexOf("  const exportPay = () => {");
  const code = page.slice(a, page.indexOf("\n  };", a) + 5);
  for (const daysShown of [false, true]) {
    const seen = [];
    require("vm").runInNewContext(code + "\nexportPay()", {
      daysShown, state: { loadedYear: 2026 }, year: 2026, month0: 11, rows: [], payStipendKnown: () => true,
      payCsv: () => { seen.push("built"); return { text: "", name: "fake.csv" }; },
      downloadTextFile: () => seen.push("downloaded"), showToast() {},
    });
    assert.deepStrictEqual(seen, daysShown ? ["built", "downloaded"] : []);
  }
});
check("payVisible: never on the public page, never while the profile failed to load; the scheduler, the office coordinator (read-only, 9/27 item 5a), or a surgeon-role account linked to a roster id", () => {
  // 9/27 item 5a: `isCoordinator ||` joins the expression (deliberate pin change - the office reads pay, read-only)
  assert.ok(SRC.includes('const payVisible = !isPublicMode && !profileLoadFailed && (isScheduler || isCoordinator || (userProfile?.role === "surgeon" && !!mySurgeon));'), "the payVisible expression changed");
  assert.ok(SRC.includes('const payTotalsRole = payVisible && isScheduler ? "scheduler" : payVisible && isCoordinator ? "office" : null;'), "Totals > Pay: the scheduler's, or the office's read-only view");
  const at = SRC.indexOf("const payVisible = ");
  ["const [isScheduler", "const isPublicMode", "const mySurgeon", "const [profileLoadFailed", "const isCoordinator"].forEach((n) => assert.ok(SRC.indexOf(n) >= 0 && SRC.indexOf(n) < at, n + " must be declared before payVisible (no TDZ read)"));
});
check("the pay UI is rendered only behind payVisible and not the office (My pay) / isScheduler (Setup) / payVisible && payTotalsRole (Totals > Pay)", () => {
  const cardUses = Array.from(SRC.matchAll(/<PayCard\b/g)).map(m => m.index);
  assert.strictEqual(cardUses.length, 1, "one PayCard use");
  // 9/27 items 5a / 5b: `!isCoordinator && !payMyCardHidden &&` joins the gate (deliberate pin change - no My pay for the office,
  // none for a surgeon switched off the stipend)
  assert.ok(/\{payVisible && !isCoordinator && !payMyCardHidden && \(pid === mySurgeon \|\| isScheduler\) && pid && <PayCard\b/.test(SRC), "PayCard behind payVisible, never for the office, never for a switched-off surgeon, and the viewer's own id (or the scheduler)");
  const ratesUses = Array.from(SRC.matchAll(/<PayRatesCard\b/g)).map(m => m.index);
  assert.strictEqual(ratesUses.length, 1, "one PayRatesCard use");
  const SETUP_OPEN = '{view==="setup" && !isPublicMode && isScheduler && <>';
  const setupAt = SRC.indexOf(SETUP_OPEN);
  assert.ok(setupAt > 0 && SRC.indexOf(SETUP_OPEN, setupAt + 1) < 0, "exactly one scheduler-only Setup block opener: " + SETUP_OPEN);
  const setupEnd = SRC.indexOf("{view===", setupAt + SETUP_OPEN.length);
  assert.ok(setupEnd > setupAt, "the Setup block's end (the next {view=== block)");
  const setupBlock = SRC.slice(setupAt, setupEnd);
  assert.ok(ratesUses[0] > setupAt && ratesUses[0] < setupEnd, "PayRatesCard sits INSIDE the scheduler-only Setup block (view===\"setup\" && !isPublicMode && isScheduler)");
  const closeAt = setupBlock.indexOf("\n        </>}");   // the block's own closer (its opener's indentation)
  assert.ok(closeAt > 0 && closeAt === setupBlock.lastIndexOf("\n        </>}"), "the Setup block closes once with </>} at its opener's indentation");
  assert.ok(ratesUses[0] < setupAt + closeAt, "PayRatesCard sits before the Setup block's closing </>}");
  // 9/27 item 5a: payTotalsRole (the scheduler, or the office read-only) replaces isScheduler here - deliberate pin change
  assert.ok(/\{payVisible && payTotalsRole && modeBtn\("pay", "Pay"\)\}/.test(SRC), "the Totals > Pay mode button renders only for the scheduler and the office");
  assert.ok(/const modeEff = mode === "pay" && !\(payVisible && payTotalsRole\) \? "month" : mode;/.test(SRC), "a stale 'pay' mode falls back to month for anyone else");
});
check("a year switch never shows another year's call-ins: loadPay drops a stale answer (sequence + account) and the cards gate on payViewState", () => {
  const lp = SRC.slice(SRC.indexOf("const loadPay = async (year, explicit) => {"), SRC.indexOf("// Another account on this page"));
  assert.ok(/const seq = \+\+paySeqRef\.current;/.test(lp), "loadPay numbers its request");
  assert.ok(/setPayState\(prev => payStateBeforeRead\(prev, y\)\);\n\s*const \[st, lg\] = await/.test(lp), "loadPay marks the year loading BEFORE the await");
  assert.ok(/await Promise\.all\([^\n]*\);\n\s*if \(gen !== payGenRef\.current \|\| seq !== paySeqRef\.current\) return;/.test(lp), "right after the await, an answer that is not the latest request (or another account's) is dropped");
  assert.ok(/setPayState\(prev => payStateAfterRead\(prev, y, st, lg\)\);/.test(lp), "the state after the answer is helpers.js payStateAfterRead");
  const card = SRC.slice(SRC.indexOf("function PayCard("), SRC.indexOf("function PayRatesCard("));
  const vsAt = card.indexOf("const vs = payViewState(state, year);");
  assert.ok(vsAt > 0 && /if \(vs === "failed" \|\| vs === "skipped" \|\| vs === "loading"\) return /.test(card), "PayCard returns before any figure unless the call-ins held are this year's");
  assert.ok(card.indexOf("pay-total-month") > vsAt && card.indexOf("pay-log-form") > vsAt, "totals and the log form render only after the payViewState gate");
  const panel = SRC.slice(SRC.indexOf("function PayTotalsPanel("), SRC.indexOf("// ---- end call pay components"));
  const pvs = panel.indexOf("const vs = payViewState(state, year);");
  assert.ok(pvs > 0 && panel.indexOf("pay-csv") > pvs && /if \(vs === "failed" \|\| vs === "skipped" \|\| vs === "loading"\) return /.test(panel), "Totals > Pay (and its CSV) render only after the payViewState gate");
  // 9/27 review fix (deliberate pin change, same intent): "|| !payStipendKnown(state)" joins - nor before the stipend switches are known
  assert.ok(/data-testid="pay-csv" onClick=\{exportPay\} disabled=\{state\.loadedYear !== Number\(year\) \|\| !payStipendKnown\(state\)\}/.test(panel), "the pay CSV is disabled unless the rows held are this year's");
  assert.ok(/data-testid="pay-totals-refresh"/.test(panel), "Totals > Pay offers Refresh in the loading / failed / skipped states");
  assert.ok(/<PayCard key=\{pid\} /.test(SRC), "PayCard is keyed by the person (an open edit never carries over to another surgeon)");
  assert.ok(/payRatesNote\(ratesView, T, true\)/.test(card) && /const ratesView = payRatesView\(state, settingsRow\);/.test(card) && /payRatesNote\(ratesView, T, false\)/.test(panel), "both views show a failed rates read as failed (payRatesView), never 'not set yet'");
  assert.ok(/Note \(optional - no patient or contact details\)/.test(card), "the call-in note asks for no patient and no contact details");
});
check("the pay tables are named only in config.js payDb", () => {
  // Prompt 31 Part B (10/13): + call-totals.js (the call-totals card shows no $ and reads no pay table), and it must be
  // there to be scanned (the existence filter would otherwise skip it silently).
  const files = ["index-source.html", "helpers.js", "rules.js", "generator.js", "east-feed.js", "app-styles.js", "importer.js", "call-totals.js"].filter(f => fs.existsSync(path.join(ROOT, f)));
  assert.ok(files.includes("call-totals.js"), "call-totals.js is missing - nothing scanned it for a pay table");
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");   // comments may explain the tables
  files.forEach(f => assert.ok(!/call_pay_/.test(code(fs.readFileSync(path.join(ROOT, f), "utf8"))), f + " names a call_pay_ table in code (only config.js payDb may)"));
  const pd = CFG.slice(CFG.indexOf("const payDb = {"), CFG.indexOf("\n};", CFG.indexOf("const payDb = {")));
  const outside = CFG.replace(pd, "");
  assert.ok(!/call_pay_/.test(outside.replace(/^\/\/[^\n]*$/gm, "")), "config.js names a call_pay_ table outside payDb");
});
check("the pay audit rows carry keys / roster ids / days / hours only - never an amount", () => {
  // 9/27 item 5b: the switches add the roster ids switched off / on (deliberate pin change) - still no amount
  assert.ok(/logAudit\("pay\.rates", "Pay rates updated", \{ changed, stipendOff: stipend\.off, stipendOn: stipend\.on \}\)/.test(SRC), "pay.rates carries { changed, stipendOff, stipendOn } only");
  assert.ok(/const stipend = payStipendDelta\(paySettingsRow, row\);/.test(SRC), "the switch delta comes from helpers.js payStipendDelta (roster ids)");
  const logs = Array.from(SRC.matchAll(/logAudit\("pay\.log\.(add|edit|delete)"[^;]*;/g)).map(m => m[0]);
  assert.strictEqual(logs.length, 3, "pay.log.add / edit / delete");
  logs.forEach(l => { assert.ok(/payLogAuditText\(/.test(l), l); assert.ok(!/Cents|payMoney|rate/i.test(l), "an amount in " + l); });
});
check("no pay in notifications, e-mails, calendar feeds, the share page or the edge functions", () => {
  const fnDir = path.join(ROOT, "edge-functions");
  fs.readdirSync(fnDir).forEach(d => {
    const f = path.join(fnDir, d, "index.ts");
    if (fs.existsSync(f)) assert.ok(!/call_pay|payFor|stipend|PayCard|pay_rate/i.test(fs.readFileSync(f, "utf8")), "edge-functions/" + d + " mentions pay");
  });
  const body = (name) => { const at = HLP.indexOf("function " + name + "("); assert.ok(at >= 0, name); const next = HLP.indexOf("\nfunction ", at + 10); return HLP.slice(at, next < 0 ? HLP.length : next); };
  ["generateShareHTML", "buildICSEvents", "generateICS", "openShiftsEmail", "tradeProposeMsg", "tradeAcceptMsg", "tradeDeclineMsg", "tradeAppliedMsg", "tradeCancelMsg", "vacationLoggedMsg", "manualEditMsg", "schedulePublishedMsg", "tradeGiveEmail"].forEach(n => {
    assert.ok(!/\bpay[A-Z]|PAY_|stipend|call_pay/.test(body(n)), n + " mentions pay");
  });
  const addNotif = Array.from(SRC.matchAll(/addNotification\([^;]*;/g)).map(m => m[0]);
  addNotif.forEach(c => assert.ok(!/\bpay[A-Z]|stipend|Cents/.test(c), "a notification carries pay: " + c.slice(0, 120)));
});
check("the pay UI lives in module-scope components styled by THEME tokens (no hex colours in PayCard / PayRatesCard / PayTotalsPanel)", () => {
  const at = SRC.indexOf("const PAY_KIND_WORD = ");
  const end = SRC.indexOf("// ---- end call pay components", at);
  assert.ok(at > 0 && end > at && SRC.indexOf("function PayCard(") > at, "PAY_KIND_WORD ... PayCard ... end marker");
  const block = SRC.slice(at, end);
  ["function PayCard(", "function PayRatesCard(", "function PayTotalsPanel("].forEach(n => assert.ok(block.includes(n), n));
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(block), "a hex colour inside the pay components");
  assert.ok(block.includes("PAY_UNAVAILABLE_TEXT") && block.includes("PAY_RATES_UNSET_TEXT"), "the unavailable / rates-not-set words come from helpers");
});

console.log("\n[K] 9/27 item 5 - the office reads pay (5a); the per-surgeon 'paid by the call stipend' switch (5b)");
const ROSTER_K = [{ id: "s1", name: "Khan", code: "FAK" }, { id: "s2", name: "Burchett", code: "MAB" }, { id: "s3", name: "Acton", code: "BDA" }, { id: "x1", name: "Locum", type: "external" }];
const SCHED_K = Object.assign({}, SCHED, { "2026-10-07": day("s3", "s1"), "2026-10-08": day("s2", "s1") });
check("paySettingsFromRow reads stipend_off_ids: roster ids, de-duplicated and sorted; junk and non-strings dropped; default nobody", () => {
  assert.deepStrictEqual(settings().stipendOffIds, []);
  assert.deepStrictEqual(settings({ stipend_off_ids: ["s3", "s1", "s3", "", 7, null] }).stipendOffIds, ["s1", "s3"]);
  assert.deepStrictEqual(settings({ stipend_off_ids: '["s2"]' }).stipendOffIds, ["s2"], "a JSON-string array");
  assert.deepStrictEqual(settings({ stipend_off_ids: "junk" }).stipendOffIds, []);
  assert.deepStrictEqual(H.paySettingsFromRow(null).stipendOffIds, []);
  assert.deepStrictEqual(H.PAY_FLAG_DEFAULTS.stipendOffIds, [], "the default switches nobody off");
  assert.strictEqual(H.payStipendOn(settings({ stipend_off_ids: ["s3"] }), "s3"), false);
  assert.strictEqual(H.payStipendOn(settings({ stipend_off_ids: ["s3"] }), "s2"), true);
  assert.strictEqual(H.payStipendOn(settings(), null), false, "no person, no pay");
});
check("paySettingsToRow writes stipend_off_ids; payRatesChanged names the key; payStipendDelta lists roster ids switched off / on (never an amount)", () => {
  const before = Object.assign({}, FAKE_ROW, { stipend_off_ids: ["s2"] });
  const after = Object.assign({}, FAKE_ROW, { stipend_off_ids: ["s3"] });
  assert.deepStrictEqual(H.paySettingsToRow(after).stipend_off_ids, ["s3"]);
  assert.deepStrictEqual(H.payRatesChanged(before, after), ["stipendOffIds"]);
  assert.deepStrictEqual(H.payStipendDelta(before, after), { off: ["s3"], on: ["s2"] });
  assert.deepStrictEqual(H.payStipendDelta(FAKE_ROW, FAKE_ROW), { off: [], on: [] });
  assert.deepStrictEqual(H.payStipendDelta(null, after), { off: ["s3"], on: [] }, "a first save from no row");
});
check("payForMonth: a switched-off person answers stipendOff with no day, no orphan and empty totals; a switched-on one is unchanged", () => {
  const off = settings({ stipend_off_ids: ["s1"] });
  const logs = [log("2026-10-01", "s1", 2), log("2026-10-04", "s1", 1)];
  const m = H.payForMonth("s1", 2026, 9, base({ settings: off, logs }));
  assert.strictEqual(m.stipendOff, true);
  assert.deepStrictEqual(m.days, []);
  assert.deepStrictEqual(m.orphanLogs, []);
  assert.strictEqual(m.month.primaryDays, 0);
  assert.strictEqual(m.month.earnedCents, 0);
  assert.strictEqual(m.ytd.primaryDays, 0);
  const on = H.payForMonth("s1", 2026, 9, base({ settings: settings({ stipend_off_ids: ["s3"] }), logs }));
  assert.strictEqual(on.stipendOff, false);
  assert.deepStrictEqual(on, H.payForMonth("s1", 2026, 9, base({ logs })), "another person's switch changes nothing for s1");
});
check("payTotalsRows leaves a switched-off surgeon out (the table and the CSV); payStipendOffRows names him for the panel's line", () => {
  const off = settings({ stipend_off_ids: ["s3"] });
  const rows = H.payTotalsRows(ROSTER_K, 2026, 9, base({ schedule: SCHED_K, settings: off }));
  assert.deepStrictEqual(rows.map(r => r.id), ["s1", "s2"], "s3 is switched off; the outside surgeon is never listed");
  assert.deepStrictEqual(H.payTotalsRows(ROSTER_K, 2026, 9, base({ schedule: SCHED_K })).map(r => r.id), ["s1", "s2", "s3"], "switched on, s3 is listed");
  const csv = H.payCsv(rows, 2026, 9).text;
  assert.ok(!/Acton|BDA/.test(csv), "the switched-off surgeon is not in the pay CSV");
  assert.deepStrictEqual(H.payStipendOffRows(ROSTER_K, off), [{ id: "s3", name: "Acton" }]);
  assert.deepStrictEqual(H.payStipendOffRows(ROSTER_K, settings()), []);
});
check("paySettingsHidden: only a SUCCESSFUL settings read with no row reads as 'switched off' (RLS) - never loading / failed / skipped / unavailable", () => {
  const st = (patch) => Object.assign({ settings: "ok", logs: "ok", loadedYear: 2026, attemptYear: 2026, settingsLoaded: true }, patch || {});
  assert.strictEqual(H.paySettingsHidden(st(), null), true, "ok + no row = hidden");
  assert.strictEqual(H.paySettingsHidden(st(), []), true);
  assert.strictEqual(H.paySettingsHidden(st(), { id: "main" }), false, "a row = switched on");
  assert.strictEqual(H.paySettingsHidden(st({ settings: "unread", settingsLoaded: false }), null), false, "loading");
  assert.strictEqual(H.paySettingsHidden(st({ settings: "failed", settingsLoaded: false }), null), false, "a failed first read");
  assert.strictEqual(H.paySettingsHidden(st({ settings: "skipped", settingsLoaded: false }), null), false, "no fresh token");
  assert.strictEqual(H.paySettingsHidden(st({ settings: "unavailable", settingsLoaded: false }), null), false, "a missing pay table (the unavailable guard)");
  assert.strictEqual(H.paySettingsHidden(null, null), false);
});
check("payErrorText maps PY004 (the office) and PY005 (switched off) to words", () => {
  assert.match(H.payErrorText({ message: "PAY_READ_ONLY: the office reads call pay" }), /office reads call pay only/);
  assert.match(H.payErrorText("ERR PY005 PAY_STIPEND_OFF: s3 is not paid"), /Not paid by the call stipend/);
});
check("5a source pins: the office reads every row, writes nothing, has no My pay / log form / Pay rates; its Totals > Pay says read-only", () => {
  const lp = SRC.slice(SRC.indexOf("const loadPay = async (year, explicit) => {"), SRC.indexOf("// Another account on this page"));
  assert.ok(/const who = isScheduler \|\| isCoordinator \? null : mySurgeon;/.test(lp), "the scheduler and the office read every call-in row");
  assert.ok(SRC.includes("const payMayWrite = (personId) => payVisible && !isCoordinator && !!personId && (isScheduler || personId === mySurgeon);"), "the office never writes pay");
  ["addPayLog", "updatePayLog", "deletePayLog"].forEach(fn => {
    const at = SRC.indexOf("const " + fn + " = async ");
    assert.ok(at > 0 && /payMayWrite\(/.test(SRC.slice(at, at + 300)), fn + " is gated by payMayWrite");
  });
  assert.ok(/const savePayRates = async \(next\) => \{\n    if \(!isScheduler\) return false;/.test(SRC), "only the scheduler saves the rates and the switches");
  assert.ok(/ytdFloors=\{TOTALS_YTD_FLOORS\} payVisible=\{payVisible\} payTotalsRole=\{payTotalsRole\} payData=/.test(SRC), "TotalsCard gets payTotalsRole");
  assert.ok(/office=\{payTotalsRole === "office"\}/.test(SRC), "Totals > Pay knows it is the office's view");
  const panel = SRC.slice(SRC.indexOf("function PayTotalsPanel("), SRC.indexOf("// ---- end call pay components"));
  assert.ok(/office \? "Read-only - for preparing the stipends\." : "Visible to the scheduler and, read-only, the office\."/.test(panel), "the panel says who sees it");
  assert.ok(!/onAdd|onUpdate|onDelete|saveSettings|addLog|updateLog|deleteLog/.test(panel), "Totals > Pay has no write path");
});
check("5b source pins: the switches in Setup > Pay rates (default on), the one-line card, the hidden My pay, the left-out line in Totals > Pay", () => {
  const rates = SRC.slice(SRC.indexOf("function PayRatesCard("), SRC.indexOf("function PayTotalsPanel("));
  assert.ok(/data-testid="pay-stipend-switches"/.test(rates) && /testid=\{"pay-stipend-" \+ r\.id\}/.test(rates), "a switch per surgeon, testid pay-stipend-<id>");
  assert.ok(/checked=\{draft\.stipendOffIds\.indexOf\(r\.id\) < 0\}/.test(rates), "on = not in stipend_off_ids (default on)");
  assert.ok(/r\.type !== "external"/.test(rates), "outside surgeons get no switch");
  assert.ok(/<PayRatesCard [^\n]*roster=\{surgeons\}/.test(SRC), "the switches list the roster");
  // 9/27 review fix (deliberate pin change, same intent): payStipendPending joins - no My pay card before the first settings read answers
  assert.ok(SRC.includes("const payMyCardHidden = !isScheduler && (paySettingsHidden(payState, paySettingsRow) || payStipendPending(payState));"), "a linked surgeon whose settings read answered no row gets no My pay card (nor one before that read answers)");
  const card = SRC.slice(SRC.indexOf("function PayCard("), SRC.indexOf("function PayRatesCard("));
  const offAt = card.indexOf("if (pm.stipendOff) return ");
  assert.ok(offAt > 0 && offAt < card.indexOf("pay-total-month") && offAt < card.indexOf("pay-log-form"), "PayCard answers one line for a switched-off surgeon before any figure or the log form");
  assert.ok(/data-state="stipend-off"/.test(card) && /PAY_STIPEND_OFF_TEXT/.test(card), "the one line reads PAY_STIPEND_OFF_TEXT");
  assert.strictEqual(H.PAY_STIPEND_OFF_TEXT, "Not paid by the call stipend.");
  const panel = SRC.slice(SRC.indexOf("function PayTotalsPanel("), SRC.indexOf("// ---- end call pay components"));
  assert.ok(/const offRows = payStipendOffRows\(roster \|\| \[\], settings\);/.test(panel) && /data-testid="pay-totals-stipend-off"/.test(panel), "Totals > Pay names who is left out");
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  ["index-source.html", "helpers.js", "config.js"].forEach(f => assert.ok(!/stipend[^\n]{0,80}["'](s[0-9]+|Sarkar|SRK)["']/.test(code(fs.readFileSync(path.join(ROOT, f), "utf8"))), f + " names a surgeon next to the stipend switch (it is data Faraz sets)"));
});

check("9/27 review fix (behaviour): payStipendKnown / payStipendPending - a failed settings read beside a good call-ins read leaves the switches unknown (payViewState still 'ok'); a later failed refresh keeps them known", () => {
  const fresh = { settings: "unread", logs: "unread", loadedYear: null, attemptYear: null, settingsLoaded: false };
  assert.strictEqual(H.payStipendKnown(fresh), false);
  assert.strictEqual(H.payStipendPending(fresh), true, "the first read has not answered");
  const s1 = H.payStateAfterRead(H.payStateBeforeRead(fresh, 2026), 2026, { state: "failed" }, { state: "ok" });
  assert.strictEqual(s1.settingsLoaded, false);
  assert.strictEqual(H.payViewState(s1, 2026), "ok", "the call-ins view alone would render");
  assert.strictEqual(H.payStipendKnown(s1), false, "but the switches are unknown - no rows, no CSV, no figures");
  assert.strictEqual(H.payStipendPending(s1), false, "the read answered (failed): the own card shows its note");
  assert.strictEqual(H.payRatesView(s1, null), "failed");
  const s2 = H.payStateAfterRead(H.payStateBeforeRead(s1, 2026), 2026, { state: "ok", row: FAKE_ROW }, { state: "ok" });
  assert.strictEqual(H.payStipendKnown(s2), true);
  const s3 = H.payStateAfterRead(H.payStateBeforeRead(s2, 2026), 2026, { state: "failed" }, { state: "ok" });
  assert.strictEqual(H.payStipendKnown(s3), true, "a later failed refresh keeps the row read before");
  const un = H.payStateAfterRead(H.payStateBeforeRead(fresh, 2026), 2026, { state: "unavailable" }, { state: "unavailable" });
  assert.strictEqual(H.payStipendPending(un), false, "'unavailable' answered: the card says so");
  assert.strictEqual(H.payStipendKnown(null), false);
  assert.strictEqual(H.payStipendPending(null), false);
});
check("9/27 review fix source pins: Totals > Pay (table + CSV) and PayCard (figures + form) wait for payStipendKnown", () => {
  const panel = SRC.slice(SRC.indexOf("function PayTotalsPanel("), SRC.indexOf("// ---- end call pay components"));
  const gate = panel.indexOf("if (!payStipendKnown(state)) {");
  assert.ok(gate > 0 && gate < panel.indexOf("payTotalsRows(") && gate < panel.indexOf('data-testid="pay-totals-table"') && gate < panel.indexOf('data-testid="pay-csv"'), "no rows, table or CSV button before the switches are known");
  assert.ok(panel.includes('disabled={state.loadedYear !== Number(year) || !payStipendKnown(state)}'), "the CSV button is disabled until they are");
  assert.ok(/const exportPay = \(\) => \{\n    if \(!payStipendKnown\(state\)\) return;/.test(panel), "and the export itself refuses");
  assert.ok(panel.includes('data-state={"settings-" + rv0}') && panel.includes("payRatesNote(rv0, T, false)"), "the rates' note (failed / loading) with Refresh");
  const card = SRC.slice(SRC.indexOf("function PayCard("), SRC.indexOf("function PayRatesCard("));
  const cg = card.indexOf("if (!payStipendKnown(state)) {");
  assert.ok(cg > card.indexOf("if (unavailable) return ") && cg < card.indexOf("if (pm.stipendOff) return ") && cg < card.indexOf("pay-total-month") && cg < card.indexOf("pay-log-form"), "PayCard: after 'unavailable', before the stipend-off line, any figure or the form");
});

console.log("\n[P44] Prompt 44 (Faraz 12/4): on a day with a day cover the cover is paid the stipend only and the primary keeps the call-in pay (fake rates)");
{
  // pin moved deliberately 12/4 (Prompt 44, Faraz 12/4 - "Philip just gets stipend", "Fierce if called in"): it replaces Prompt 43's half each
  const COV = (id, s, e) => ({ dayCover: id, dayCoverStart: s || "07:00", dayCoverEnd: e || "17:00" });
  // Dec 2026: Mon 12/7, Tue 12/8, Wed 12/9, Sat 12/12, Mon 12/14 - none of them a holiday-unit day. s5 primary with s3 as
  // the day cover on 12/7, 12/8 (8a-4p) and Sat 12/12; 12/9 has no cover; 12/14 is s3's own primary day; 12/10 is a SWAP
  // (the cover s4 is also the backup)
  const S44 = { "2026-12-07": day("s5", "s4", COV("s3")), "2026-12-08": day("s5", "s4", COV("s3", "08:00", "16:00")), "2026-12-09": day("s5", "s4"), "2026-12-10": day("s5", "s4", COV("s4")), "2026-12-12": day("s5", "s4", COV("s3")), "2026-12-14": day("s3", "s5") };
  const b44 = (patch) => Object.assign({ schedule: S44, holidays: HOLIDAYS, logs: [], settings: settings(), today: "2026-12-20" }, patch || {});
  const nameOf = (id) => ({ s3: "Acton", s4: "Philip", s5: "Fierce" }[id] || id);
  check("P44 payForDay: the cover gets the whole stipend and nothing else, the primary no stipend - role, share (the stipend share) and split say who; the backup gets nothing; a day without a cover is the whole day it was", () => {
    const p = H.payForDay("2026-12-07", "s5", b44()), c = H.payForDay("2026-12-07", "s3", b44());
    assert.deepStrictEqual([p.role, p.share, p.primary, p.components, p.totalCents], ["primary", 0, true, { stipend: 0, callIn: 0, activation: 0 }, 0]);
    assert.deepStrictEqual([c.role, c.share, c.primary, c.components, c.totalCents], ["dayCover", 1, true, { stipend: 10000, callIn: 0, activation: 0 }, 10000]);
    assert.deepStrictEqual(p.split, { primaryId: "s5", coverId: "s3", start: "07:00", end: "17:00", hours: "7a-5p", swap: false });
    assert.deepStrictEqual(c.split, p.split);
    assert.strictEqual(H.payForDay("2026-12-08", "s3", b44()).split.hours, "8a-4p");
    assert.strictEqual(H.payForDay("2026-12-07", "s4", b44()), null, "the backup is never paid");
    const w = H.payForDay("2026-12-09", "s5", b44());
    assert.deepStrictEqual([w.role, w.share, w.split, w.components.stipend, w.totalCents], ["primary", 1, null, 10000, 10000]);
    assert.strictEqual(H.payForDay("2026-12-09", "s3", b44()), null);
    const odd = b44({ settings: settings({ stipend_per_shift: 100.01 }) });
    assert.deepStrictEqual([H.payForDay("2026-12-07", "s5", odd).components.stipend, H.payForDay("2026-12-07", "s3", odd).components.stipend], [0, 10001], "the whole stipend, cent for cent, to the cover");
    const noRate = b44({ settings: settings({ stipend_per_shift: null }) });
    assert.deepStrictEqual([H.payForDay("2026-12-07", "s3", noRate).components.stipend, H.payForDay("2026-12-07", "s3", noRate).totalCents, H.payForDay("2026-12-07", "s3", noRate).missing], [null, null, ["stipendPerShift"]], "a rate that is not set stays unknown for the cover");
    assert.deepStrictEqual([H.payForDay("2026-12-07", "s5", noRate).components.stipend, H.payForDay("2026-12-07", "s5", noRate).missing], [0, []], "...and the primary of a covered day needs no stipend rate");
  });
  // (the review, 12/4) a cover's call-in on file is paid nothing and listed ONCE - among the month's orphans, not on the day too
  check("P44 payForDay: the call-in pay - the rate and the hours - is the PRIMARY's, whole, under the usual rules; a cover's call-in on file is paid nothing and listed once, as an orphan of his month", () => {
    const logs = [log("2026-12-07", "s5", 2), log("2026-12-07", "s3", 1)];
    const p = H.payForDay("2026-12-07", "s5", b44({ logs })), c = H.payForDay("2026-12-07", "s3", b44({ logs }));
    assert.deepStrictEqual([p.calledIn, p.hours, p.components, p.totalCents], [true, 2, { stipend: 0, callIn: 1000, activation: 1000 }, 2000]);
    assert.deepStrictEqual([c.calledIn, c.hours, c.logs.length, c.components, c.totalCents], [false, 0, 0, { stipend: 10000, callIn: 0, activation: 0 }, 10000]);
    const cm = H.payForMonth("s3", 2026, 11, b44({ logs }));
    assert.deepStrictEqual([cm.orphanLogs.map((l) => [String(l.day).slice(0, 10), l.person_id]), cm.days.filter((d) => d.day === "2026-12-07").map((d) => d.logs.length)], [[["2026-12-07", "s3"]], [0]], "...his month lists it once, apart (with its Delete), and his day lists none");
    const sat = [log("2026-12-12", "s5", 1)];
    assert.deepStrictEqual([H.payForDay("2026-12-12", "s5", b44({ logs: sat })).kind, H.payForDay("2026-12-12", "s5", b44({ logs: sat })).components], ["weekend", { stipend: 0, callIn: 2000, activation: 500 }], "a weekend day: the whole weekend / holiday rate to the primary");
    const notReq = settings({ callin_required_weekday: false });
    assert.deepStrictEqual([H.payForDay("2026-12-07", "s5", b44({ settings: notReq })).components.callIn, H.payForDay("2026-12-07", "s3", b44({ settings: notReq })).components.callIn], [1000, 0], "where no call-in is required the rate is part of the PRIMARY's day, logged or not - never the cover's");
  });
  check("P44 a SWAP day (the cover is also the backup): the same pay - the stipend to the cover, the call-in pay to the primary; split.swap says so", () => {
    const logs = [log("2026-12-10", "s5", 1)];
    const p = H.payForDay("2026-12-10", "s5", b44({ logs })), c = H.payForDay("2026-12-10", "s4", b44({ logs }));
    assert.deepStrictEqual([p.role, p.share, p.components, p.split.swap], ["primary", 0, { stipend: 0, callIn: 1000, activation: 500 }, true]);
    assert.deepStrictEqual([c.role, c.share, c.components, c.split.swap], ["dayCover", 1, { stipend: 10000, callIn: 0, activation: 0 }, true]);
  });
  check("P44 payForMonth: primaryDays counts the STIPEND days (a covered day is the cover's, never the primary's), splitDays the days with a cover; a call-in on a day he covers is an orphan now (the primary logs the day's), the backup's too", () => {
    const logs = [log("2026-12-07", "s3", 2), log("2026-12-07", "s4", 1), log("2026-12-09", "s3", 1), log("2026-12-07", "s5", 1)];
    const f = H.payForMonth("s5", 2026, 11, b44({ logs })), a = H.payForMonth("s3", 2026, 11, b44({ logs })), ph = H.payForMonth("s4", 2026, 11, b44({ logs }));
    assert.deepStrictEqual([f.month.primaryDays, f.month.splitDays, f.month.earnedDays, f.month.earnedCents, f.month.calledInDays], [1, 4, 5, 10000 + 1000 + 500, 1]);
    assert.deepStrictEqual(f.days.map(d => [d.day, d.role, d.share]), [["2026-12-07", "primary", 0], ["2026-12-08", "primary", 0], ["2026-12-09", "primary", 1], ["2026-12-10", "primary", 0], ["2026-12-12", "primary", 0]]);
    assert.deepStrictEqual([a.month.primaryDays, a.month.splitDays, a.month.earnedDays, a.month.calledInDays, a.month.hours, a.month.earnedCents], [4, 3, 4, 0, 0, 40000], "three covered days and his own: four stipends, no call-in pay");
    assert.deepStrictEqual(a.orphanLogs.map(l => l.day), ["2026-12-07", "2026-12-09"], "a cover's call-in is an orphan now (paid nothing, deletable); so is one on a day that is not his");
    assert.deepStrictEqual([ph.month.primaryDays, ph.month.splitDays, ph.days.map(d => d.day), ph.orphanLogs.map(l => l.day)], [1, 1, ["2026-12-10"], ["2026-12-07"]], "Philip: the swap day he covers is a stipend day of his; his call-in on 12/7 (he is that day's backup) is an orphan");
    assert.deepStrictEqual([H.payPrimaryDays(S44, "s3", "2026-12-01", "2026-12-31"), H.payPrimaryDays(S44, "s4", "2026-12-01", "2026-12-31")], [["2026-12-07", "2026-12-08", "2026-12-12", "2026-12-14"], ["2026-12-10"]]);
  });
  check("P44 pay words, the payroll CSV, the call-in form and a projected day: a covered day's line says whose stipend it is; the CSV's Primary days column carries the stipend days; the cover may NOT log a call-in on the day he covers; a projected covered day is the cover's stipend", () => {
    const p = H.payForDay("2026-12-07", "s5", b44()), c = H.payForDay("2026-12-08", "s3", b44());
    assert.deepStrictEqual([H.paySplitWords(p, nameOf), H.paySplitWords(c, nameOf), H.paySplitWords(H.payForDay("2026-12-09", "s5", b44()), nameOf), H.paySplitWords(null, nameOf)], ["no stipend - Acton covers 7a-5p", "stipend only - day cover for Fierce 8a-4p", "", ""]);
    assert.strictEqual(H.paySplitWords(p), "no stipend - s3 covers 7a-5p", "no name lookup: the id");
    const roster = [{ id: "s3", name: "Acton", code: "BDA" }, { id: "s5", name: "Fierce", code: "NF" }];
    const rows = H.payTotalsRows(roster, 2026, 11, b44());
    assert.deepStrictEqual(rows.map(r => [r.id, r.month.primaryDays, r.month.splitDays, r.month.earnedCents]), [["s3", 4, 3, 40000], ["s5", 1, 4, 10000]]);
    const csv = H.payCsv(rows, 2026, 11).text.split("\r\n");
    assert.ok(csv[1].startsWith("2026-12,Acton,BDA,4,0,0,400.00,") && csv[2].startsWith("2026-12,Fierce,NF,1,0,0,100.00,"), csv.slice(1, 3).join(" | "));
    assert.strictEqual(H.payLogValidate({ day: "2026-12-07", hours: 2, note: "" }, { schedule: S44, personId: "s3", today: "2026-12-20", logs: [] }), "A day cover is paid the stipend only - no call-in is logged on a day you cover (12/7); the primary logs his.");
    assert.strictEqual(H.payLogValidate({ day: "2026-12-07", hours: 2, note: "" }, { schedule: S44, personId: "s5", today: "2026-12-20", logs: [] }), null, "the primary logs the day's call-ins");
    assert.strictEqual(H.payLogValidate({ day: "2026-12-07", hours: 2, note: "" }, { schedule: S44, personId: "s4", today: "2026-12-20", logs: [] }), "Call pay is logged for the primary only - 12/7 is not a primary call day of this surgeon.");
    assert.match(H.payErrorText('{"code":"PY002","message":"PAY_NOT_PRIMARY: ..."}'), /a day cover is paid the stipend only/);
    const early = b44({ today: "2026-12-01" });
    const pj = H.payForDay("2026-12-07", "s3", early), pp = H.payForDay("2026-12-07", "s5", early);
    assert.deepStrictEqual([pj.projected, pj.components, pj.totalCents, pp.components, pp.totalCents], [true, { stipend: 10000, callIn: 0, activation: 0 }, 10000, { stipend: 0, callIn: 0, activation: 0 }, 0]);
    const m = H.payForMonth("s3", 2026, 11, early);
    assert.deepStrictEqual([m.month.projectedDays, m.month.projectedCents, m.month.primaryDays, m.month.earnedDays], [4, 40000, 4, 0]);
  });
  check("P44: a schedule without a cover pays exactly as before - share 1, split null, no split day anywhere", () => {
    const pm = H.payForMonth("s1", 2026, 9, base());
    assert.ok(pm.days.length > 0 && pm.days.every(d => d.role === "primary" && d.share === 1 && d.split === null));
    assert.deepStrictEqual([pm.month.splitDays, pm.ytd.splitDays, pm.month.primaryDays === pm.days.length], [0, 0, true]);
  });
}

(async () => {
  if (queue.length) console.log("\n[I, async] config.js payDb checks");
  for (const q of queue) {
    try { await q.fn(); passed++; console.log("ok   " + q.name); }
    catch (e) { failed++; console.log("FAIL " + q.name + "\n     " + String(e && e.stack || e).split("\n").join("\n     ")); }
  }
  console.log(`\npay.test.js: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
})();
