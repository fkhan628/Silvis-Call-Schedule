// Silvis Call Schedule - buildWeekRows / slotIsOpen / todayCentral (helpers.js) unit test.
// the ER-panel author's ER Call Panels layout: one row per Mon-Sun week, "M/D Name"
// entries, same-surgeon consecutive days collapsed to "M/D-M/D Name", OPEN
// days each listed in red, externalCover days as "M/D Atwell".
// An unassigned slot is OPEN only from today (Central) forward; before today
// it produces NO entry (Faraz 9/22). Every fixture below passes an explicit
// opts.today so the suite never depends on the wall clock; one check covers
// the default (todayCentral) path with a 2020 and a 2099 fixture.
// Prompt 43 (Faraz 12/3): a day with a day cover - the primary's entry says who
// covers and when ("12/7-12/9 Fierce (Acton covers 7a-5p)", a `cover` key), a
// run collapses only over the same cover and hours, and a week without a
// cover is exactly what it was.
// Run: node test/week-rows.test.js   (exit 1 on any failure)
const assert = require("assert");
const path = require("path");
const H = require(path.join(__dirname, "..", "helpers.js"));

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.message || e)); }
};

const roster = [
  { id: "s1", name: "Khan", code: "FAK" }, { id: "s2", name: "Burchett", code: "MAB" }, { id: "s3", name: "Acton", code: "BDA" },
  { id: "s4", name: "Philip", code: "AFP" }, { id: "s5", name: "Fierce", code: "NF" }, { id: "s6", name: "Sarkar", code: "SRK" },
];
const day = (primary, backup, extra) => Object.assign({ primary: primary || null, backup: backup || null, primaryLocked: false, backupLocked: false, source: "import", externalCover: null, note: null }, extra || {});

// The imported shape around the Sep/Oct boundary (docs/silvis-seed.json section 7).
const schedule = {
  "2026-09-28": day(null, "s5", { externalCover: "Atwell" }), "2026-09-29": day(null, "s5", { externalCover: "Atwell" }),
  "2026-09-30": day(null, "s5", { externalCover: "Atwell" }), "2026-10-01": day(null, "s5", { externalCover: "Atwell" }),
  "2026-10-02": day(null, "s5", { externalCover: "Atwell" }), "2026-10-03": day(null, "s5", { externalCover: "Atwell" }),
  "2026-10-04": day(null, "s5", { externalCover: "Atwell" }),
  "2026-10-05": day("s3", "s4"), "2026-10-06": day("s2", "s3"), "2026-10-07": day("s3", null), "2026-10-08": day("s4", "s3"),
  "2026-10-09": day("s3", null), "2026-10-10": day("s3", null), "2026-10-11": day("s3", null),
  "2026-10-12": day("s5", "s2"), "2026-10-13": day("s4", null), "2026-10-14": day("s2", "s4"), "2026-10-15": day(null, null),
  "2026-10-16": day("s4", null), "2026-10-17": day("s4", null), "2026-10-18": day("s4", null),
};

const TODAY_OCT = "2026-10-01"; // fixed "today" for the October fixtures: every October day is today or later
const rows = H.buildWeekRows(schedule, roster, "2026-10-01", "2026-10-31", { today: TODAY_OCT });
const byMonday = {}; rows.forEach(r => { byMonday[r.monday] = r; });

check("boundaries: October 2026 yields the 5 Mon-Sun weeks that intersect it, partial weeks included", () => {
  assert.deepStrictEqual(rows.map(r => r.monday), ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
  assert.strictEqual(rows[0].sunday, "2026-10-04");
  assert.strictEqual(rows[4].sunday, "2026-11-01");
  assert.strictEqual(rows[0].label, "9/28 - 10/4");
  rows.forEach(r => assert.strictEqual(r.days.length, 7, "a full week per row by default"));
});
check("externalCover week collapses to '9/28-10/4 Atwell' in primary; the backup collapses to '9/28-10/4 Fierce'", () => {
  const r = byMonday["2026-09-28"];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["9/28-10/4 Atwell"]);
  assert.strictEqual(r.primary[0].kind, "external");
  assert.deepStrictEqual(r.backup.map(e => e.text), ["9/28-10/4 Fierce"]);
  assert.strictEqual(r.backup[0].id, "s5");
});
check("collapsing: consecutive same-surgeon days merge, different surgeons stay separate (week of 10/5)", () => {
  const r = byMonday["2026-10-05"];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["10/5 Acton", "10/6 Burchett", "10/7 Acton", "10/8 Philip", "10/9-10/11 Acton"]);
  const last = r.primary[r.primary.length - 1];
  assert.strictEqual(last.start, "2026-10-09"); assert.strictEqual(last.end, "2026-10-11"); assert.strictEqual(last.kind, "surgeon");
});
check("OPEN days never collapse: each open backup day is its own 'M/D OPEN' entry", () => {
  const r = byMonday["2026-10-05"];
  assert.deepStrictEqual(r.backup.map(e => e.text), ["10/5 Philip", "10/6 Acton", "10/7 OPEN", "10/8 Acton", "10/9 OPEN", "10/10 OPEN", "10/11 OPEN"]);
  r.backup.filter(e => e.name === "OPEN").forEach(e => assert.strictEqual(e.kind, "open"));
});
check("the one open primary (10/15) shows as '10/15 OPEN' between Burchett and a collapsed Philip run", () => {
  const r = byMonday["2026-10-12"];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["10/12 Fierce", "10/13 Philip", "10/14 Burchett", "10/15 OPEN", "10/16-10/18 Philip"]);
});
check("days with no schedule row read as OPEN (week of 10/19 has no rows here)", () => {
  const r = byMonday["2026-10-19"];
  assert.strictEqual(r.primary.length, 7);
  assert.ok(r.primary.every(e => e.kind === "open" && /^10\/\d+ OPEN$/.test(e.text)));
  assert.strictEqual(r.backup.length, 7);
});
check("a run is not merged across a non-adjacent gap and a primary beats a stale externalCover on the same day", () => {
  const s = { "2026-11-02": day("s2", null), "2026-11-04": day("s2", null, { externalCover: "Atwell" }) };
  const r = H.buildWeekRows(s, roster, "2026-11-02", "2026-11-08", { today: "2026-11-01" })[0];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["11/2 Burchett", "11/3 OPEN", "11/4 Burchett", "11/5 OPEN", "11/6 OPEN", "11/7 OPEN", "11/8 OPEN"]);
});
check("clipToRange keeps only in-range days (first week of October starts at 10/1)", () => {
  const clipped = H.buildWeekRows(schedule, roster, "2026-10-01", "2026-10-31", { clipToRange: true, today: TODAY_OCT });
  assert.deepStrictEqual(clipped[0].days, ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04"]);
  assert.deepStrictEqual(clipped[0].primary.map(e => e.text), ["10/1-10/4 Atwell"]);
  assert.deepStrictEqual(clipped[clipped.length - 1].days, ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31"]);
});
check("unknown roster ids fall back to the id; an invalid or reversed range returns []", () => {
  const r = H.buildWeekRows({ "2026-11-02": day("s9", null) }, roster, "2026-11-02", "2026-11-02", { clipToRange: true, today: "2026-11-01" })[0];
  assert.strictEqual(r.primary[0].text, "11/2 s9");
  assert.deepStrictEqual(H.buildWeekRows(schedule, roster, "2026-10-31", "2026-10-01", { today: TODAY_OCT }), []);
  assert.deepStrictEqual(H.buildWeekRows(schedule, roster, "nope", "2026-10-01", { today: TODAY_OCT }), []);
  assert.deepStrictEqual(H.buildWeekRows(null, null, "2026-10-05", "2026-10-05", { clipToRange: true, today: TODAY_OCT })[0].primary.map(e => e.text), ["10/5 OPEN"]);
});
check("pure: the input schedule is not mutated", () => {
  const before = JSON.stringify(schedule);
  H.buildWeekRows(schedule, roster, "2026-09-01", "2026-12-31", { today: TODAY_OCT });
  assert.strictEqual(JSON.stringify(schedule), before);
});

/* ---- Item Q (Faraz 9/22): OPEN only from today (Central) forward ---- */
check("slotIsOpen: an empty holder is open today (inclusive) and later, never before today; any holder (roster id, ext:) is never open", () => {
  assert.strictEqual(typeof H.slotIsOpen, "function", "helpers.js must export slotIsOpen");
  assert.strictEqual(H.slotIsOpen("2026-10-08", null, "2026-10-08"), true, "today is inclusive");
  assert.strictEqual(H.slotIsOpen("2026-10-09", undefined, "2026-10-08"), true);
  assert.strictEqual(H.slotIsOpen("2026-10-09", "", "2026-10-08"), true);
  assert.strictEqual(H.slotIsOpen("2026-10-07", null, "2026-10-08"), false, "yesterday is blank, not OPEN");
  assert.strictEqual(H.slotIsOpen("2025-12-31", null, "2026-10-08"), false);
  assert.strictEqual(H.slotIsOpen("2026-10-09", "s1", "2026-10-08"), false, "a roster holder is not open");
  assert.strictEqual(H.slotIsOpen("2026-10-09", "ext:Atwell", "2026-10-08"), false, "an external cover is a holder");
  assert.strictEqual(H.slotIsOpen("2026-10-07", "s1", "2026-10-08"), false);
});
check("todayCentral: 'YYYY-MM-DD' in America/Chicago (the bump-version.js expression); slotIsOpen falls back to it when today is missing or malformed", () => {
  assert.strictEqual(typeof H.todayCentral, "function", "helpers.js must export todayCentral");
  // 11/2 (review): the Central date can change between two reads (midnight Central) - t is checked against the date read on
  // either side of it, and 'today is open' below allows a t that midnight has just made yesterday
  const central = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const before = central(), t = H.todayCentral(), after = central();
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(t), "not an ISO day: " + t);
  assert.ok(t === before || t === after, "todayCentral() " + t + " is neither " + before + " nor " + after + " (the Central date read around it)");
  assert.strictEqual(H.slotIsOpen("2020-01-06", null), false, "2020 is in the past under the default today");
  assert.strictEqual(H.slotIsOpen("2099-01-05", null), true, "2099 is in the future under the default today");
  assert.strictEqual(H.slotIsOpen("2020-01-06", null, "nope"), false, "a malformed today falls back to todayCentral()");
  assert.strictEqual(H.slotIsOpen("2099-01-05", null, "nope"), true);
  assert.strictEqual(H.slotIsOpen(t, null) || H.todayCentral() !== t, true, "today itself is open under the default (unless the Central date moved on since t was read)");
});
check("buildWeekRows opts.today: a past unassigned day produces NO entry; today and later stay 'M/D OPEN'; assigned past days stay listed; a same-surgeon run across the boundary stays collapsed (week of 10/5, today 10/10)", () => {
  const r = H.buildWeekRows(schedule, roster, "2026-10-05", "2026-10-11", { today: "2026-10-10" })[0];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["10/5 Acton", "10/6 Burchett", "10/7 Acton", "10/8 Philip", "10/9-10/11 Acton"], "assigned past days are unchanged and the 10/9-10/11 run spans today unbroken");
  assert.deepStrictEqual(r.backup.map(e => e.text), ["10/5 Philip", "10/6 Acton", "10/8 Acton", "10/10 OPEN", "10/11 OPEN"], "10/7 and 10/9 (open, past) vanish; 10/10 (today) and 10/11 stay OPEN");
  assert.deepStrictEqual(r.days, ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"], "the row still lists all seven days");
  r.backup.filter(e => e.name === "OPEN").forEach(e => assert.strictEqual(e.kind, "open"));
});
check("buildWeekRows opts.today: the 10/15 open primary is listed when today is 10/15 (inclusive) and absent when today is 10/16", () => {
  const on = H.buildWeekRows(schedule, roster, "2026-10-12", "2026-10-18", { today: "2026-10-15" })[0];
  assert.deepStrictEqual(on.primary.map(e => e.text), ["10/12 Fierce", "10/13 Philip", "10/14 Burchett", "10/15 OPEN", "10/16-10/18 Philip"]);
  const after = H.buildWeekRows(schedule, roster, "2026-10-12", "2026-10-18", { today: "2026-10-16" })[0];
  assert.deepStrictEqual(after.primary.map(e => e.text), ["10/12 Fierce", "10/13 Philip", "10/14 Burchett", "10/16-10/18 Philip"]);
  assert.deepStrictEqual(after.backup.map(e => e.text), ["10/12 Burchett", "10/14 Philip", "10/16 OPEN", "10/17 OPEN", "10/18 OPEN"], "past open backups 10/13 and 10/15 vanish");
});
check("buildWeekRows opts.today: same-surgeon collapsing does not bridge a blank (past, unassigned) day; a past external cover stays listed", () => {
  const s = { "2026-11-02": day("s2", null), "2026-11-04": day("s2", null), "2026-11-05": day(null, "s5", { externalCover: "Atwell" }) };
  const r = H.buildWeekRows(s, roster, "2026-11-02", "2026-11-08", { today: "2026-11-06" })[0];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["11/2 Burchett", "11/4 Burchett", "11/5 Atwell", "11/6 OPEN", "11/7 OPEN", "11/8 OPEN"]);
  assert.strictEqual(r.primary[2].kind, "external");
  assert.deepStrictEqual(r.backup.map(e => e.text), ["11/5 Fierce", "11/6 OPEN", "11/7 OPEN", "11/8 OPEN"]);
  const wholeWeekPast = H.buildWeekRows({}, roster, "2026-11-02", "2026-11-08", { today: "2026-11-09" })[0];
  assert.deepStrictEqual(wholeWeekPast.primary, []); assert.deepStrictEqual(wholeWeekPast.backup, []);
  assert.strictEqual(wholeWeekPast.label, "11/2 - 11/8", "the row itself is still produced");
});
check("buildWeekRows default today (none given): a 2020 fixture week is blank, a 2099 week lists seven OPEN days", () => {
  const past = H.buildWeekRows({}, roster, "2020-01-06", "2020-01-12", { clipToRange: true })[0];
  assert.deepStrictEqual(past.primary, []); assert.deepStrictEqual(past.backup, []);
  const future = H.buildWeekRows({}, roster, "2099-01-05", "2099-01-11", { clipToRange: true })[0];
  assert.strictEqual(future.primary.length, 7); assert.strictEqual(future.backup.length, 7);
  assert.ok(future.primary.every(e => e.kind === "open" && /^1\/\d+ OPEN$/.test(e.text)));
  const malformed = H.buildWeekRows({}, roster, "2020-01-06", "2020-01-12", { clipToRange: true, today: "yesterday" })[0];
  assert.deepStrictEqual(malformed.primary, [], "a malformed today falls back to todayCentral()");
});

/* ---- Prompt 43 (Faraz 12/3): the day cover - someone takes the day part of a primary day, the primary keeps the night ---- */
// The week Faraz asked about: Fierce primary Mon 12/7 - Sun 12/13, Philip backup (Khan on 12/10). Here Acton covers Mon-Wed and
// the weekend 7a-5p, nobody covers Thu, Sarkar covers Fri 8a-4p (the database's "08:00:00" form on that day).
const COV = (id, s, e) => ({ dayCover: id, dayCoverStart: s || "07:00", dayCoverEnd: e || "17:00" });
const wk43 = {
  "2026-12-07": day("s5", "s4", COV("s3")), "2026-12-08": day("s5", "s4", COV("s3")), "2026-12-09": day("s5", "s4", COV("s3")),
  "2026-12-10": day("s5", "s1"),
  "2026-12-11": day("s5", "s4", COV("s6", "08:00:00", "16:00:00")),
  "2026-12-12": day("s5", "s4", COV("s3")), "2026-12-13": day("s5", "s4", COV("s3")),
};
const bare43 = (s) => { const o = {}; Object.keys(s).forEach(d => { const a = Object.assign({}, s[d]); delete a.dayCover; delete a.dayCoverStart; delete a.dayCoverEnd; o[d] = a; }); return o; };
const row43 = (s, opts) => H.buildWeekRows(s, roster, "2026-12-07", "2026-12-13", Object.assign({ today: "2026-12-01" }, opts || {}))[0];
check("P43: a covered day's primary entry says who covers and when - '12/7-12/9 Fierce (Acton covers 7a-5p)'; a run collapses only over the SAME cover and hours, so the day without a cover and the day with other hours stand alone", () => {
  const r = row43(wk43);
  assert.deepStrictEqual(r.primary.map(e => e.text), ["12/7-12/9 Fierce (Acton covers 7a-5p)", "12/10 Fierce", "12/11 Fierce (Sarkar covers 8a-4p)", "12/12-12/13 Fierce (Acton covers 7a-5p)"]);
  assert.deepStrictEqual(r.primary.map(e => [e.start, e.end, e.kind, e.id, e.name]), [
    ["2026-12-07", "2026-12-09", "surgeon", "s5", "Fierce"], ["2026-12-10", "2026-12-10", "surgeon", "s5", "Fierce"],
    ["2026-12-11", "2026-12-11", "surgeon", "s5", "Fierce"], ["2026-12-12", "2026-12-13", "surgeon", "s5", "Fierce"]], "the entry stays the PRIMARY's: his id, his name, his colour");
  assert.deepStrictEqual(r.primary.map(e => e.cover || null), [
    { id: "s3", name: "Acton", start: "07:00", end: "17:00", hours: "7a-5p" }, null,
    { id: "s6", name: "Sarkar", start: "08:00", end: "16:00", hours: "8a-4p" },
    { id: "s3", name: "Acton", start: "07:00", end: "17:00", hours: "7a-5p" }], "cover: { id, name, start, end, hours } - the hours as HH:MM whatever form the row carried");
  assert.ok(!("cover" in r.primary[1]), "the entry of a day without a cover has no cover key at all");
});
check("P43: the backup column never reads the cover - same entries, same keys, as the week without one", () => {
  const r = row43(wk43), b = row43(bare43(wk43));
  assert.deepStrictEqual(r.backup.map(e => e.text), ["12/7-12/9 Philip", "12/10 Khan", "12/11-12/13 Philip"]);
  assert.deepStrictEqual(r.backup, b.backup, "the backup column is the cover-less week's");
  assert.ok(r.backup.every(e => !("cover" in e)));
});
check("P43: same person, other hours - two entries; the same cover and hours in two forms ('07:00' / '07:00:00') - one run", () => {
  const s = { "2026-12-07": day("s5", "s4", COV("s3")), "2026-12-08": day("s5", "s4", COV("s3", "07:00", "15:00")), "2026-12-09": day("s5", "s4", COV("s3", "07:00:00", "15:00:00")) };
  const r = H.buildWeekRows(s, roster, "2026-12-07", "2026-12-09", { clipToRange: true, today: "2026-12-01" })[0];
  assert.deepStrictEqual(r.primary.map(e => e.text), ["12/7 Fierce (Acton covers 7a-5p)", "12/8-12/9 Fierce (Acton covers 7a-3p)"]);
  // a different primary under the same cover never joins either
  const two = H.buildWeekRows({ "2026-12-07": day("s5", "s4", COV("s3")), "2026-12-08": day("s2", "s4", COV("s3")) }, roster, "2026-12-07", "2026-12-08", { clipToRange: true, today: "2026-12-01" })[0];
  assert.deepStrictEqual(two.primary.map(e => e.text), ["12/7 Fierce (Acton covers 7a-5p)", "12/8 Burchett (Acton covers 7a-5p)"]);
});
check("P43: a cover that cannot stand reads as no cover (helpers.dayCoverOf) - the day's own primary, an open day, an outside cover; hours that are not a day part read as 7a-5p; a cover off the roster shows its id (Prompt 44: the day's backup as its cover is the swap - it stands)", () => {
  const s = {
    "2026-12-07": day("s5", "s4", COV("s5")),                                  // the primary himself
    "2026-12-08": day("s5", "s4", COV("s4")),                                  // the day's backup - Prompt 44: the swap, it stands
    "2026-12-09": day(null, "s4", COV("s3")),                                  // an open primary
    "2026-12-10": day(null, "s4", Object.assign({ externalCover: "Atwell" }, COV("s3"))),   // an outside cover
    "2026-12-11": day("s5", "s4", COV("s3", "17:00", "09:00")),                // backwards hours
    "2026-12-12": day("s5", "s4", COV("s9")),                                  // not on the roster
    "2026-12-13": day("s5", "s4", { dayCover: "" }),
  };
  const r = row43(s);
  // pin moved deliberately 12/4 (Prompt 44, revision ae): 12/8's backup-as-cover is the swap now - its own entry, both columns say it
  assert.deepStrictEqual(r.primary.map(e => e.text), ["12/7 Fierce", "12/8 Fierce (Philip covers 7a-5p)", "12/9 OPEN", "12/10 Atwell", "12/11 Fierce (Acton covers 7a-5p)", "12/12 Fierce (s9 covers 7a-5p)", "12/13 Fierce"]);
  assert.deepStrictEqual(r.primary.map(e => "cover" in e), [false, true, false, false, true, true, false]);
  assert.strictEqual(r.primary[3].kind, "external"); assert.strictEqual(r.primary[2].kind, "open");
  assert.deepStrictEqual(r.backup.map(e => e.text), ["12/7 Philip", "12/8 Philip (Fierce backs up 7a-5p)", "12/9-12/13 Philip"], "Prompt 44: the swap day's backup entry names who backs up the cover's hours, a run of its own");
  assert.deepStrictEqual(r.backup[1].swap, { id: "s5", name: "Fierce", start: "07:00", end: "17:00", hours: "7a-5p" });
  assert.deepStrictEqual(r.backup.map(e => "swap" in e), [false, true, false], "Prompt 44: only a swap day's backup entry carries swap");
});
check("P43: a week without a cover is exactly what it was - the same entries with the same keys, whatever empty cover fields its days carry; the input is not mutated", () => {
  const nulls = {}; Object.keys(wk43).forEach(d => { nulls[d] = Object.assign({}, bare43(wk43)[d], { dayCover: null, dayCoverStart: null, dayCoverEnd: null }); });
  const a = row43(bare43(wk43)), b = row43(nulls);
  assert.deepStrictEqual(b, a, "null cover fields change nothing");
  assert.deepStrictEqual(a.primary, [{ kind: "surgeon", id: "s5", name: "Fierce", start: "2026-12-07", end: "2026-12-13", text: "12/7-12/13 Fierce" }], "one run, the six keys an entry always had");
  assert.deepStrictEqual(Object.keys(row43(wk43).primary[0]), ["kind", "id", "name", "start", "end", "cover", "text"], "a covered entry adds the one key");
  assert.deepStrictEqual(Object.keys(rows[1].primary[0]), ["kind", "id", "name", "start", "end", "text"], "the October fixture's entries keep theirs");
  const before = JSON.stringify(wk43); row43(wk43); assert.strictEqual(JSON.stringify(wk43), before);
});
check("P43: opts.today leaves a covered day alone (it is assigned) and clipToRange clips a covered run like any other", () => {
  assert.deepStrictEqual(row43(wk43, { today: "2026-12-20" }).primary.map(e => e.text), row43(wk43).primary.map(e => e.text), "past days: assigned, so listed");
  const clip = H.buildWeekRows(wk43, roster, "2026-12-08", "2026-12-12", { clipToRange: true, today: "2026-12-01" })[0];
  assert.deepStrictEqual(clip.primary.map(e => e.text), ["12/8-12/9 Fierce (Acton covers 7a-5p)", "12/10 Fierce", "12/11 Fierce (Sarkar covers 8a-4p)", "12/12 Fierce (Acton covers 7a-5p)"]);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
