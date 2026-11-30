// Silvis - the rules context the command-line tools build, ONE copy (Prompt 41, 11/30).
//
// Until 11/30 scripts/preview-generate.js and scripts/publish-preview.js each carried their own copy of the app's
// ctxInputs (index-source.html, `const ctxInputs = useMemo(...)`), and the copies drifted: on 11/23 (Prompt 37) the
// preview script learned the East vacation ranges, the publish script never did - so its preflight passed the East
// person on his Davenport-away days. Both scripts now build the context here, and test/publish.test.js pins this
// file's keys against the app's.
//
//   buildCtxInputs(live, opts)  -> { input, notes, eastFeedCoverage, eastDerived, eastDerivedWarnings, eastVacationRanges }
//     live: the seven anon-readable sources { blob, dayRows, timeOffRows, availabilityRows, feedRows, forecastRows, overrideRows }
//     opts: { schedule, rangeStart, rangeEnd, today?, heldSchedule?, listedWeeks? (undefined = the rows' own copy,
//             null = none, { eastPrimary, eastBackup } = laid over the rows in memory), signedIn? (readSignedIn's result),
//             fetchEastRoster? (async () => Davenport roster; default: one GET through east-feed.js) }
//     input is what rules.buildContext takes. notes[] = what could not be put into the context (an East person with no
//     East id): FATAL for the publish preflight - a context missing his busy days would pass every East day.
//   readSignedIn(file) -> { file, sha256, readAt, offers, periods, eastVacationReviews, counts }
//     The signed-in rows (call_offers, call_periods, east_vacation_reviews) as ONE JSON file a person saved (the SELECT
//     in scripts/publish-preview.js's header). Fails closed: a missing key, a non-list or a malformed row throws. The
//     file is private (offers and review decisions): no tool prints its rows, and it never goes into the repo.
//   The PLAN conversion (Prompt 41: publish a calendar decided beforehand, judged by the real rules):
//     planHeld(plan, liveMap, start, end)       -> { held, problems }  the plan's days as held rows
//     assignPlanSources(ctx, held, start, end)  -> counts               'manual' / 'east-derived' / 'generated'
//     rejectedSlots(ctx, final, liveMap, start, end) -> [{ day, role, id, hard }]  as the publish preflight reads them
//     releaseSlots(held, rejected)              -> the released list   (the slots made OPEN for fill-open-only to refill)
//     alternativesFor(ctx, final, day, role, excludeId) -> [{ id, ok, hard, soft }] best first
//   holdsFullBlock(F, day, role, id)  generator.js genHoldsFullBlock, restated (the publish preflight's block reading).
//
// Pure apart from the optional Davenport GET (East id resolve). Nothing here writes anything anywhere.
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const H = require(path.join(ROOT, "helpers.js"));
const R = require(path.join(ROOT, "rules.js"));
const EF = require(path.join(ROOT, "east-feed.js"));

const ROLES = ["primary", "backup"];
const PLAN_SOURCES = ["import", "generated", "manual", "east-derived"];

function isIso(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s; }
function dayNum(s) { return Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000); }
function addDays(s, k) { return new Date((dayNum(s) + k) * 86400000).toISOString().slice(0, 10); }
function listDays(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
function weekdayMon0(s) { return ((dayNum(s) + 3) % 7 + 7) % 7; }
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }

// generator.js genHoldsFullBlock, restated: the surgeon holds Fri+Sat+Sun of this day's weekend in this role.
function holdsFullBlock(F, day, role, id) {
  const w = weekdayMon0(day);
  if (w < 4) return false;
  const fri = addDays(day, -(w - 4));
  for (let k = 0; k < 3; k++) { const e = F[addDays(fri, k)]; if (!e || e[role] !== id) return false; }
  return true;
}

/* --------------------------------------------------------------- signed-in rows */

const SIGNED_IN_KEYS = ["read_at", "note", "call_offers", "call_periods", "east_vacation_reviews"];
function readSignedIn(file) {
  const bytes = fs.readFileSync(file);
  let j;
  try { j = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, "")); } catch (e) { throw new Error("--signed-in " + file + " is not JSON (" + e.message + ")"); }
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("--signed-in wants a JSON object { call_offers, call_periods, east_vacation_reviews }");
  Object.keys(j).forEach((k) => { if (SIGNED_IN_KEYS.indexOf(k) < 0) throw new Error("--signed-in: unknown key '" + k + "' (allowed: " + SIGNED_IN_KEYS.join(", ") + ")"); });
  ["call_offers", "call_periods", "east_vacation_reviews"].forEach((k) => { if (!Array.isArray(j[k])) throw new Error("--signed-in: '" + k + "' must be a list (a missing table is never read as empty)"); });
  const bad = (what, i, why) => { throw new Error("--signed-in: " + what + "[" + i + "] " + why); };
  const offers = j.call_offers.map((o, i) => {
    if (!o || typeof o.person_id !== "string" || !o.person_id) bad("call_offers", i, "has no person_id");
    const day = String(o.day || "").slice(0, 10);
    if (!isIso(day)) bad("call_offers", i, "has no real day");
    if (["primary", "backup", "either"].indexOf(o.role_pref) < 0) bad("call_offers", i, "role_pref is not primary / backup / either");
    return { person_id: o.person_id, day, role_pref: o.role_pref };
  });
  const periods = j.call_periods.map((p, i) => {
    if (!p || typeof p.label !== "string") bad("call_periods", i, "has no label");
    ["start_day", "end_day", "offers_close_at", "publish_by"].forEach((k) => { if (!isIso(String(p[k] || "").slice(0, 10))) bad("call_periods", i, k + " is not a date"); });
    if (["upcoming", "closed", "generated", "published"].indexOf(p.status) < 0) bad("call_periods", i, "status is not upcoming / closed / generated / published");
    if (!Array.isArray(p.rules_only_ids)) bad("call_periods", i, "rules_only_ids is not a list");
    if (!p.offer_modes || typeof p.offer_modes !== "object" || Array.isArray(p.offer_modes)) bad("call_periods", i, "offer_modes is not an object");
    return { id: p.id || null, label: p.label, start_day: String(p.start_day).slice(0, 10), end_day: String(p.end_day).slice(0, 10), offers_close_at: String(p.offers_close_at).slice(0, 10), publish_by: String(p.publish_by).slice(0, 10), status: p.status, rules_only_ids: p.rules_only_ids.slice(), offer_modes: Object.assign({}, p.offer_modes) };
  });
  const eastVacationReviews = j.east_vacation_reviews.map((r, i) => {
    if (!r || typeof r.person_id !== "string" || !r.person_id) bad("east_vacation_reviews", i, "has no person_id");
    const start = String(r.start || "").slice(0, 10), end = String(r.end || "").slice(0, 10);
    if (!isIso(start) || !isIso(end) || end < start) bad("east_vacation_reviews", i, "start / end are not a date range");
    if (["away", "home"].indexOf(r.decision) < 0) bad("east_vacation_reviews", i, "decision is not away / home");
    return { person_id: r.person_id, start, end, decision: r.decision };
  });
  return {
    file, sha256: sha256(bytes), readAt: typeof j.read_at === "string" ? j.read_at : null, offers, periods, eastVacationReviews,
    counts: { offers: offers.length, periods: periods.length, eastVacationReviews: eastVacationReviews.length }
  };
}
// One line for a report: never a row, never a person.
function signedInSummary(si) {
  if (!si) return "offers, periods and East vacation reviews not read (sign-in only): rules only, every East vacation range unreviewed";
  return "signed-in rows from " + path.basename(si.file) + " (sha256 " + si.sha256.slice(0, 12) + ", read " + (si.readAt || "?") + "): " + si.counts.offers + " offer(s), " + si.counts.periods + " period(s), " + si.counts.eastVacationReviews + " East vacation review(s)";
}

/* --------------------------------------------------------------- the context */

async function defaultEastRoster() {
  const feed = await EF.fetchEastWeeks("2026-09-28", "2026-09-28");
  return feed.roster;
}

// The app's ctxInputs (index-source.html `const ctxInputs = useMemo(...)`), restated for live rows read with the anon key.
async function buildCtxInputs(live, opts) {
  opts = opts || {};
  const notes = [];
  const blob = live.blob || {};
  const roster = blob.roster || [];
  const surgeonRules = blob.surgeonRules || {};
  const groupRules = blob.groupRules || {};
  const holidays = blob.holidays || { units: {} };
  if (!roster.length || !Object.keys(surgeonRules).length) throw new Error("blob has no roster/surgeonRules - run the seed import first");
  const feedRows = live.feedRows || [];
  const forecastRows = live.forecastRows || [];
  const overrideRows = live.overrideRows || [];
  const weeks = feedRows.map((r) => ({ weekMonday: r.week_monday, data: r.data || {} }));
  const publishedCoverage = EF.coverageOf(weeks);
  const forecastAll = EF.forecastFromFeedRows(forecastRows.map((r) => ({ weekMonday: r.week_monday, data: r.data })));
  const eastOverrides = EF.overridesByPerson(overrideRows);
  // the app's id resolve: a forecast row carries the Davenport id and the roster code it was built for (RG-8, 9/23);
  // else the Davenport roster, read once (GET only)
  const fc0 = (forecastRows.find((r) => r && r.data && r.data.fakId && r.data.code) || {}).data || {};
  const forecastCode = fc0.code ? String(fc0.code).toUpperCase() : null;
  let eastRoster = null, rosterFailed = null;
  const resolveId = async (code) => {
    if (forecastCode && String(code || "").toUpperCase() === forecastCode && fc0.fakId) return fc0.fakId;
    if (!eastRoster && !rosterFailed) { try { eastRoster = await (opts.fetchEastRoster || defaultEastRoster)(); } catch (e) { rosterFailed = e; } }
    if (rosterFailed) { notes.push("East roster resolve failed for " + code + ": " + (rosterFailed.message || rosterFailed)); return null; }
    return EF.eastResolveFakId(eastRoster || [], code) || null;
  };
  const eastBusyDays = {}, eastForecast = {}, eastDerived = [], eastDerivedWarnings = [], eastVacationRanges = {};
  const forecastIds = [];
  for (const s of roster) {
    const ef = (surgeonRules[s.id] || {}).eastFeed || null;
    if (!ef || !ef.enabled) continue;
    // the app's eastVacationPerson(s, ef): the East feature reads busy days, a roster code, not an outside surgeon
    if ((ef.eastBlocksPrimary || ef.eastBlocksBackup) && s.code && s.type !== "external") {
      const ranges = EF.eastVacations(feedRows, s.code);
      if (ranges.length) eastVacationRanges[s.id] = ranges;
    }
    if (ef.eastBlocksPrimary || ef.eastBlocksBackup) {
      const eastId = await resolveId(s.code);
      let busy = new Set();
      if (eastId) busy = EF.deriveKhanBusyDays(weeks, eastId, { eastBackupCountsAsBusy: ef.eastBackupCountsAsBusy !== false }).busy;
      else if (weeks.length) notes.push("no East id for " + s.code + " - his East busy days are NOT in the ctx");
      eastBusyDays[s.id] = EF.applyOverrides(busy, overrideRows, s.id);
      if (ef.forecast) forecastIds.push(s.id);
    }
    if (ef.deriveFrom || ef.statedWeeks) {
      // a published week, then the East week lists (the rows' own copy unless opts.listedWeeks says otherwise), then the stated weeks
      const o = { deriveFrom: ef.deriveFrom, statedWeeks: ef.statedWeeks };
      if (opts.listedWeeks !== undefined) o.listedWeeks = opts.listedWeeks;
      const dd = EF.deriveFierceWeeksDetail(weeks, o);
      dd.weeks.forEach((w) => eastDerived.push({ surgeonId: s.id, weekMonday: w.weekMonday, silvisRole: w.silvisRole, source: w.source }));
      dd.warnings.forEach((w) => eastDerivedWarnings.push({ surgeonId: s.id, warning: w }));
    }
  }
  // the app claims coverage only when every busy-days surgeon resolved (an unresolved id reads "unknown", never "clear"),
  // and prunes the forecast with that same coverage
  const coverage = notes.length ? null : publishedCoverage;
  const forecast = EF.forecastOutsideCoverage(forecastAll, coverage);
  if (Object.keys(forecast).length) forecastIds.forEach((id) => { eastForecast[id] = forecast; });
  const input = {
    roster, surgeonRules, groupRules, holidays,
    timeOffRows: live.timeOffRows || [], availabilityRows: live.availabilityRows || [], schedule: opts.schedule || {},
    eastBusyDays, eastForecast, eastOverrides, eastDerived, eastFeedCoverage: coverage, eastVacationRanges,
    rangeStart: opts.rangeStart, rangeEnd: opts.rangeEnd
  };
  if (opts.signedIn) {
    input.offers = opts.signedIn.offers;
    input.periods = opts.signedIn.periods;
    input.eastVacationReviews = opts.signedIn.eastVacationReviews;
  }
  if (opts.today) input.today = opts.today;
  if (opts.heldSchedule) input.heldSchedule = opts.heldSchedule;
  return { input, notes, eastFeedCoverage: coverage, eastDerived, eastDerivedWarnings, eastVacationRanges };
}

/* --------------------------------------------------------------- the PLAN conversion */

// planHeld(plan, liveMap, start, end) -> { held: { day: assignment }, problems: [] }
//   plan = { schedule: { day: { primary, backup, primaryLocked?, backupLocked?, source? } }, range?: [start, end] }.
//   Every day of start..end must be in the plan; a plan day outside it, an unknown key, a primary equal to the backup or a
//   live schedule_days row already inside the range is a problem (the run stops: the conversion publishes into an
//   UNPUBLISHED range only - an edited range goes through the app).
function planHeld(plan, liveMap, start, end) {
  const problems = [], held = {};
  if (!plan || typeof plan !== "object" || !plan.schedule || typeof plan.schedule !== "object") return { held, problems: ["the plan has no .schedule object"] };
  if (plan.range !== undefined) {
    if (!Array.isArray(plan.range) || plan.range.length !== 2 || plan.range[0] !== start || plan.range[1] !== end) problems.push("the plan's range " + JSON.stringify(plan.range) + " is not " + start + ".." + end);
  }
  const days = listDays(start, end);
  Object.keys(plan.schedule).forEach((d) => { if (!isIso(d) || d < start || d > end) problems.push("plan day " + d + " lies outside " + start + ".." + end); });
  days.forEach((d) => {
    const e = plan.schedule[d];
    if (!e || typeof e !== "object") { problems.push("the plan has no entry for " + d); return; }
    Object.keys(e).forEach((k) => { if (["primary", "backup", "primaryLocked", "backupLocked", "source"].indexOf(k) < 0) problems.push(d + ": unknown key '" + k + "'"); });
    ROLES.forEach((role) => { if (e[role] !== null && e[role] !== undefined && typeof e[role] !== "string") problems.push(d + " " + role + ": not a roster id"); });
    if (e.primary && e.primary === e.backup) problems.push(d + ": primary and backup are both " + e.primary);
    if (e.primaryLocked && !e.primary) problems.push(d + ": a primary lock on an open slot (a lock counts only with a holder)");
    if (e.backupLocked && !e.backup) problems.push(d + ": a backup lock on an open slot (a lock counts only with a holder)");
    if (e.source !== undefined && PLAN_SOURCES.indexOf(e.source) < 0) problems.push(d + ": source '" + e.source + "' is not one of " + PLAN_SOURCES.join(" / "));
    if (liveMap && liveMap[d]) problems.push(d + ": a live schedule_days row already exists - the plan converts only into an unpublished range");
    held[d] = Object.assign(H.emptyDayAssignment(), {
      primary: e.primary || null, backup: e.backup || null,
      primaryLocked: e.primaryLocked === true, backupLocked: e.backupLocked === true,
      source: e.source === undefined ? null : e.source
    });
  });
  return { held, problems };
}

// assignPlanSources(ctx, held, start, end): a plan entry without a source of its own gets the one the app would leave -
//   'manual' when the day holds a lock that is NOT the derived East slot's own surgeon (a hand decision, as the day
//   editor writes it), 'east-derived' when every lock is the derived surgeon in his derived role, else 'generated'.
//   ctx.derivedByDay is the rules' own reading of the derived weeks (units and vacation yields included).
function assignPlanSources(ctx, held, start, end) {
  const counts = { manual: 0, "east-derived": 0, generated: 0, own: 0 };
  listDays(start, end).forEach((d) => {
    const e = held[d]; if (!e) return;
    if (e.source) { counts.own++; return; }
    const ds = (ctx.derivedByDay && ctx.derivedByDay[d]) || {};
    const locks = ROLES.filter((role) => e[role + "Locked"] && e[role]);
    if (!locks.length) e.source = "generated";
    else if (locks.every((role) => ds[role] && ds[role] === e[role])) e.source = "east-derived";
    else e.source = "manual";
    counts[e.source]++;
  });
  return counts;
}

// rejectedSlots(ctx, final, liveMap, start, end): every UNLOCKED held slot of start..end that rules.eligibility rejects
//   exactly as scripts/publish-preview.js's preflight reads it - ctx.schedule = the final map, ctx.heldSchedule = the
//   LIVE rows (a new placement inside Khan's notice is hard) - with every hard reason (allHard). A lock holder is a fact
//   (its conflicts are the preview's lockViolations), never listed here.
function rejectedSlots(ctx, final, liveMap, start, end) {
  const out = [];
  const savedS = ctx.schedule, savedH = ctx.heldSchedule;
  ctx.schedule = final; ctx.heldSchedule = R.heldSnapshot(liveMap || {});
  try {
    listDays(start, end).forEach((d) => ROLES.forEach((role) => {
      const e = final[d]; const id = e && e[role];
      if (!id || e[role + "Locked"]) return;
      const asBlockMember = holdsFullBlock(final, d, role, id);
      const r = R.eligibility(ctx, d, role, id, { asBlockMember });
      if (r.ok) return;
      const all = R.eligibility(ctx, d, role, id, { asBlockMember, allHard: true });
      out.push({ day: d, role, id, hard: (all.hard && all.hard.length ? all.hard : r.hard).slice() });
    }));
  } finally { ctx.schedule = savedS; ctx.heldSchedule = savedH; }
  return out;
}

// releaseSlots(held, rejected): each rejected slot becomes OPEN (unlocked) in the held plan; returns what was released.
function releaseSlots(held, rejected) {
  const out = [];
  (rejected || []).forEach((x) => {
    const e = held[x.day]; if (!e || e[x.role] !== x.id || e[x.role + "Locked"]) return;
    e[x.role] = null;
    out.push({ day: x.day, role: x.role, from: x.id, hard: x.hard.slice() });
  });
  return out;
}

// alternativesFor(ctx, final, day, role, excludeId): every active pool surgeon for one slot, judged with the slot given to
//   him on the final map (allHard), eligible ones first by their soft weight, then the fewest hard reasons.
function alternativesFor(ctx, final, day, role, excludeId) {
  const savedS = ctx.schedule;
  const out = [];
  try {
    (ctx.activeIds || []).forEach((id) => {
      if (id === excludeId) return;
      const trial = Object.assign({}, final, { [day]: Object.assign(H.emptyDayAssignment(), final[day] || {}, { [role]: id }) });
      ctx.schedule = trial;
      const r = R.eligibility(ctx, day, role, id, { allHard: true, asBlockMember: holdsFullBlock(trial, day, role, id) });
      out.push({ id, ok: !!r.ok, hard: (r.hard || []).slice(), soft: (r.soft || []).reduce((t, q) => t + (Number(q.weight) || 0), 0) });
    });
  } finally { ctx.schedule = savedS; }
  return out.sort((a, b) => (a.ok === b.ok ? (a.ok ? a.soft - b.soft : a.hard.length - b.hard.length) : (a.ok ? -1 : 1)));
}

module.exports = {
  buildCtxInputs, readSignedIn, signedInSummary, holdsFullBlock,
  planHeld, assignPlanSources, rejectedSlots, releaseSlots, alternativesFor,
  PLAN_SOURCES, SIGNED_IN_KEYS
};

// Run directly (test/ci.test.js section 6: every script under scripts/ answers --help and refuses an unknown argument
// without running anything): this file is a module and runs nothing by itself.
if (require.main === module) {
  const usage = () => console.log("usage: scripts/live-ctx.js is a module (require it) - the rules context of scripts/preview-generate.js and scripts/publish-preview.js, the signed-in file reader and the plan-conversion helpers; it runs nothing by itself");
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) { usage(); process.exitCode = 0; }
  else { if (args.length) console.error("unknown argument: " + args[0]); usage(); process.exitCode = 1; }
}
