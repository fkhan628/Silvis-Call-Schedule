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
//     in scripts/publish-preview.js's header). Fails closed: a missing key, a non-list, a malformed row or a read_at that
//     is not the read's timestamp throws. The file is private (offers and review decisions): it never goes into a git
//     checkout (gitTreeOf), and what the tools build from it (a preview, a report) goes outside one too.
//   signedInAgeHours(si, nowMs?) -> hours since the file's read_at (the tools warn past 24: offers and reviews move)
//   gitTreeOf(p) -> the git checkout p lies in (the nearest directory up holding .git), or null
//   The PLAN conversion (Prompt 41: publish a calendar decided beforehand, judged by the real rules):
//     convertPlan(input, plan, liveMap, start, end, opts) -> the whole --from-plan pipeline, ONE function (the 11/30 review:
//       it lived inline in scripts/preview-generate.js, untested); test/publish.test.js P41-H drives it with synthetic rows.
//     Its steps, each exported: planHeld, assignPlanSources, lockConflicts, declaredLocks, rejectedSlots, pickRelease,
//     releaseSlots, alternativesFor, overSoftLimitVsLive.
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

// a real YYYY-MM-DD day; an impossible month or day is false, never a RangeError (11/30 review)
function isIso(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}
function dayNum(s) { return Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000); }
function addDays(s, k) { return new Date((dayNum(s) + k) * 86400000).toISOString().slice(0, 10); }
function listDays(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
function weekdayMon0(s) { return ((dayNum(s) + 3) % 7 + 7) % 7; }
function lastDayOfMonth(month) { return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10); }
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function copyJson(x) { return JSON.parse(JSON.stringify(x)); }

// generator.js genHoldsFullBlock, restated: the surgeon holds Fri+Sat+Sun of this day's weekend in this role.
function holdsFullBlock(F, day, role, id) {
  const w = weekdayMon0(day);
  if (w < 4) return false;
  const fri = addDays(day, -(w - 4));
  for (let k = 0; k < 3; k++) { const e = F[addDays(fri, k)]; if (!e || e[role] !== id) return false; }
  return true;
}

/* --------------------------------------------------------------- private files */

// gitTreeOf(p): the git checkout p lies in - the nearest directory up from p (resolved through junctions where the path
//   exists) that holds a .git entry - or null. The repo is public and nothing in .gitignore covers the private files: the
//   signed-in rows, a plan, and every preview or report built from them stay outside every checkout (11/30 review).
function gitTreeOf(p) {
  let cur = path.resolve(String(p));
  while (!fs.existsSync(cur)) { const up = path.dirname(cur); if (up === cur) return null; cur = up; }
  const walk = (start) => {
    let dir = start;
    try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch (e) { dir = path.dirname(dir); }
    for (;;) {
      if (fs.existsSync(path.join(dir, ".git"))) return dir;
      const up = path.dirname(dir);
      if (up === dir) return null;
      dir = up;
    }
  };
  // the path as written first (11/30 re-review: git walks a junction inside a checkout as a folder of it, so a junction
  // there pointing at the private folder is INSIDE the checkout), then its real target (a junction outside pointing in)
  const plain = walk(cur);
  if (plain) return plain;
  let real = null;
  try { real = fs.realpathSync.native(cur); } catch (e) { real = null; }
  return real && real !== cur ? walk(real) : null;
}

/* --------------------------------------------------------------- signed-in rows */

const SIGNED_IN_KEYS = ["read_at", "note", "call_offers", "call_periods", "east_vacation_reviews"];
// read_at: the read's own timestamp as the SELECT's now() prints it (2026-11-30T06:15:33.123456+00:00). It reaches the
// publish's audit row inside the SQL body, so nothing but a timestamp gets through (11/30 review: a string carrying the
// body's dollar-quote tag would end the DO block early).
const READ_AT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}(:?\d{2})?)$/;
function readSignedIn(file) {
  const bytes = fs.readFileSync(file);
  let text = bytes.toString("utf8");
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1); // a byte-order mark (PowerShell 5.1 writes one)
  let j;
  // the parser's own message is not passed on: it quotes a piece of the text, and the file is private
  try { j = JSON.parse(text); } catch (e) { throw new Error("--signed-in " + file + " is not JSON - nothing was read (the parser's message is left out: it would quote the private file)"); }
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("--signed-in wants a JSON object { read_at, call_offers, call_periods, east_vacation_reviews }");
  Object.keys(j).forEach((k) => { if (SIGNED_IN_KEYS.indexOf(k) < 0) throw new Error("--signed-in: unknown key '" + k + "' (allowed: " + SIGNED_IN_KEYS.join(", ") + ")"); });
  if (typeof j.read_at !== "string" || !READ_AT.test(j.read_at) || isNaN(Date.parse(j.read_at.replace(" ", "T")))) throw new Error("--signed-in: read_at must be the read's timestamp (the SELECT's now(), e.g. 2026-11-30T06:15:33.123456+00:00)");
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
    file, sha256: sha256(bytes), readAt: j.read_at, offers, periods, eastVacationReviews,
    counts: { offers: offers.length, periods: periods.length, eastVacationReviews: eastVacationReviews.length }
  };
}
// One line for a report: never a row, never a person.
function signedInSummary(si) {
  if (!si) return "offers, periods and East vacation reviews not read (sign-in only): rules only, every East vacation range unreviewed";
  return "signed-in rows from " + path.basename(si.file) + " (sha256 " + si.sha256.slice(0, 12) + ", read " + (si.readAt || "?") + "): " + si.counts.offers + " offer(s), " + si.counts.periods + " period(s), " + si.counts.eastVacationReviews + " East vacation review(s)";
}
function signedInAgeHours(si, nowMs) {
  if (!si || typeof si.readAt !== "string") return null;
  const t = Date.parse(si.readAt.replace(" ", "T"));
  return isNaN(t) ? null : ((nowMs === undefined ? Date.now() : nowMs) - t) / 3600000;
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
  // The app's id resolve (index-source.html "Resolve Davenport ids by CODE", restated - 11/30 review): the codes that need
  // an East id are the enabled East features that block a role; a forecast row's id is taken only when exactly ONE code
  // needs one and the row was built for it (RG-8, 9/23); otherwise the Davenport roster, read once (GET only), NAME -> id -
  // the last duplicate wins and an entry without an id is skipped, as the app's map does. No feed rows: nothing to read
  // busy days from, so no roster read (the app's own guard).
  const needCodes = roster.filter((s) => { const ef = (surgeonRules[s.id] || {}).eastFeed; return ef && ef.enabled && (ef.eastBlocksPrimary || ef.eastBlocksBackup) && s.code; }).map((s) => String(s.code).toUpperCase());
  const fc = forecastRows.find((r) => r && r.data && r.data.fakId && r.data.code);
  const fcCode = fc ? String(fc.data.code).toUpperCase() : null;
  let idByCode = null, rosterFailed = null;
  if (fc && needCodes.length === 1 && needCodes[0] === fcCode) idByCode = { [fcCode]: fc.data.fakId };
  else if (needCodes.length && weeks.length) {
    try {
      const eastRoster = await (opts.fetchEastRoster || defaultEastRoster)();
      idByCode = {};
      (Array.isArray(eastRoster) ? eastRoster : []).forEach((x) => { if (x && x.name && x.id) idByCode[String(x.name).toUpperCase()] = x.id; });
    } catch (e) { rosterFailed = e; }
  }
  const resolveId = async (code) => (code && idByCode && idByCode[String(code).toUpperCase()]) || null;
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
      else if (rosterFailed) notes.push("East roster resolve failed for " + (s.code || s.id) + ": " + (rosterFailed.message || rosterFailed));
      else if (weeks.length) notes.push("no East id for " + (s.code || s.id) + " - his East busy days are NOT in the ctx");
      eastBusyDays[s.id] = EF.applyOverrides(busy, overrideRows, s.id);
      if (ef.forecast) forecastIds.push(s.id);
    }
    if (ef.deriveFrom || ef.statedWeeks) {
      // The app's call (11/30 review): every derived week goes to buildContext - which reads the weeks before deriveFrom
      // into his East days and his East-primary count (a 14th primary of a month that began in such a week is a hard cap
      // there) and applies deriveFrom itself; only the warnings are filtered by it. A published week, then the East week
      // lists (the rows' own copy unless opts.listedWeeks says otherwise), then the stated weeks.
      const o = { statedWeeks: ef.statedWeeks || null };
      if (opts.listedWeeks !== undefined) o.listedWeeks = opts.listedWeeks;
      const dd = EF.deriveFierceWeeksDetail(weeks, o);
      dd.weeks.forEach((w) => eastDerived.push({ surgeonId: s.id, weekMonday: w.weekMonday, silvisRole: w.silvisRole, source: w.source }));
      dd.warnings.forEach((w) => { if (!ef.deriveFrom || !w || !w.weekMonday || w.weekMonday >= ef.deriveFrom) eastDerivedWarnings.push({ surgeonId: s.id, warning: w }); });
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

// planHeld(plan, liveMap, start, end) -> { held: { day: assignment }, declared: [], problems: [] }
//   plan = { schedule: { day: { primary, backup, primaryLocked?, backupLocked?, source? } }, range?: [start, end],
//   lockViolationsKept?: [{ day, role, id, reasons: [text] }] }. Every day of start..end must be in the plan; a plan day
//   outside it, an unknown key, a primary equal to the backup, a lock on an open slot, a malformed lockViolationsKept entry
//   or a live schedule_days row already inside the range is a problem (the run stops: the conversion publishes into an
//   UNPUBLISHED range only - an edited range goes through the app).
function planHeld(plan, liveMap, start, end) {
  const problems = [], held = {}, declared = [];
  if (!plan || typeof plan !== "object" || !plan.schedule || typeof plan.schedule !== "object") return { held, declared, problems: ["the plan has no .schedule object"] };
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
  if (plan.lockViolationsKept !== undefined) {
    if (!Array.isArray(plan.lockViolationsKept)) problems.push("lockViolationsKept is not a list");
    else plan.lockViolationsKept.forEach((x, i) => {
      const okEntry = x && isIso(x.day) && x.day >= start && x.day <= end && ROLES.indexOf(x.role) >= 0 && typeof x.id === "string" && x.id &&
        Array.isArray(x.reasons) && x.reasons.length > 0 && x.reasons.every((r) => typeof r === "string" && r);
      if (!okEntry) { problems.push("lockViolationsKept[" + i + "] is not { day (in the range), role, id, reasons: [text] }"); return; }
      const e = plan.schedule[x.day] || {};
      if (e[x.role] !== x.id || e[x.role + "Locked"] !== true) { problems.push("lockViolationsKept[" + i + "] names " + x.day + " " + x.role + " " + x.id + ", which the plan does not hold locked"); return; }
      declared.push({ day: x.day, role: x.role, id: x.id, reasons: x.reasons.slice() });
    });
  }
  return { held, declared, problems };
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

// Judge on the final map exactly as scripts/publish-preview.js's preflight reads it: ctx.schedule = the final map and
// ctx.heldSchedule = the LIVE rows (a new placement inside Khan's notice is hard; only a row already on file reads held).
function judging(ctx, final, liveMap, fn) {
  const savedS = ctx.schedule, savedH = ctx.heldSchedule;
  ctx.schedule = final; ctx.heldSchedule = R.heldSnapshot(liveMap || {});
  try { return fn(); } finally { ctx.schedule = savedS; ctx.heldSchedule = savedH; }
}

// lockConflicts(ctx, final, liveMap, start, end, keys?) -> [{ day, role, id, reasons }]: every LOCKED slot of start..end
//   (only the "day|role" keys given, when given) whose holder the rules list conflicts for - eligibility's lock-holder
//   answer with every reason (allHard). On an unpublished range a lock is a claim the plan makes, not a fact on record
//   (11/30 review: the preflight passes a lock holder's conflicts as "locked facts", so nothing else would judge it).
function lockConflicts(ctx, final, liveMap, start, end, keys) {
  const out = [];
  judging(ctx, final, liveMap, () => {
    listDays(start, end).forEach((d) => ROLES.forEach((role) => {
      const e = final[d]; const id = e && e[role];
      if (!id || !e[role + "Locked"] || (keys && !keys.has(d + "|" + role))) return;
      const r = R.eligibility(ctx, d, role, id, { asBlockMember: holdsFullBlock(final, d, role, id), allHard: true });
      const reasons = r.ok ? (r.conflicts || []) : (r.hard || []);
      if (reasons.length) out.push({ day: d, role, id, reasons: reasons.slice() });
    }));
  });
  return out;
}

// declaredLocks(conflicts, declared) -> { list, unused }: list = every conflict with `undeclared` (its reasons the plan does
//   not declare for that day, role and surgeon in lockViolationsKept); unused = the declarations no conflict needed.
function declaredLocks(conflicts, declared) {
  const key = (x) => x.day + "|" + x.role + "|" + x.id;
  const dmap = {};
  (declared || []).forEach((x) => { dmap[key(x)] = (dmap[key(x)] || []).concat(x.reasons); });
  const list = conflicts.map((c) => Object.assign({}, c, { undeclared: c.reasons.filter((r) => !(dmap[key(c)] || []).includes(r)) }));
  const seen = {};
  conflicts.forEach((c) => { seen[key(c)] = c.reasons; });
  const unused = (declared || []).map((x) => ({ day: x.day, role: x.role, id: x.id, reasons: x.reasons.filter((r) => !(seen[key(x)] || []).includes(r)) })).filter((x) => x.reasons.length);
  return { list, unused };
}

// rejectedSlots(ctx, final, liveMap, start, end): every UNLOCKED slot of start..end that rules.eligibility rejects, read
//   as the publish preflight reads it (judging), with every hard reason (allHard). Locks are lockConflicts' business.
function rejectedSlots(ctx, final, liveMap, start, end) {
  const out = [];
  judging(ctx, final, liveMap, () => {
    listDays(start, end).forEach((d) => ROLES.forEach((role) => {
      const e = final[d]; const id = e && e[role];
      if (!id || e[role + "Locked"]) return;
      const asBlockMember = holdsFullBlock(final, d, role, id);
      const r = R.eligibility(ctx, d, role, id, { asBlockMember });
      if (r.ok) return;
      const all = R.eligibility(ctx, d, role, id, { asBlockMember, allHard: true });
      out.push({ day: d, role, id, hard: (all.hard && all.hard.length ? all.hard : r.hard).slice() });
    }));
  });
  return out;
}

// pickRelease(ctx, held, liveMap, start, end, rejected) -> { pick, left }: the ONE rejected slot to open next. Judged with
//   every other slot held, each participant in a count rule (a cap, a run) is rejected - releasing them all opened the
//   whole month (11/30 review). So: the slot whose release leaves the fewest slots rejected, the latest day on a tie, the
//   backup before the primary on one day; left = how many stay rejected once it is open.
function pickRelease(ctx, held, liveMap, start, end, rejected) {
  let best = null;
  (rejected || []).forEach((x) => {
    const trial = Object.assign({}, held, { [x.day]: Object.assign({}, held[x.day], { [x.role]: null }) });
    const left = rejectedSlots(ctx, Object.assign({}, liveMap || {}, trial), liveMap, start, end).length;
    const later = best && (x.day > best.pick.day || (x.day === best.pick.day && x.role === "backup" && best.pick.role === "primary"));
    if (!best || left < best.left || (left === best.left && later)) best = { pick: x, left };
  });
  return best;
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

// overSoftLimitVsLive(ctx, out, liveMap, start, end): generator.js genOverSoftLimit read against the LIVE map - every
//   over-soft-limit day of the months start..end touches, for a holder the result gives a primary there that the live
//   rows do not. The generator compares with its own input, and a plan run's input holds the plan: it would name none of
//   the plan's days (11/30 review) where the app's Accept row of the same calendar names them all.
function overSoftLimitVsLive(ctx, out, liveMap, start, end) {
  const live = liveMap || {}, gave = Object.create(null);
  listDays(start, end).forEach((d) => {
    const to = out[d] && out[d].primary ? out[d].primary : null, from = live[d] && live[d].primary ? live[d].primary : null;
    if (to && to !== from) gave[to + "|" + d.slice(0, 7)] = true;
  });
  return R.overSoftLimitDays(ctx, out, start.slice(0, 7) + "-01", lastDayOfMonth(end.slice(0, 7))).filter((x) => gave[x.id + "|" + x.month] === true);
}

// convertPlan(input, plan, liveMap, start, end, opts) - the --from-plan pipeline of scripts/preview-generate.js.
//   input = buildCtxInputs(...).input; its schedule and heldSchedule are set here: the live map with the plan's days held
//   over it, and the LIVE rows as the rules' "already held" reading (as the publish preflight reads it).
//   opts: { releaseRejected, keepPlanLocks, seed, bestOf, generate? (generator.generate unless a test passes its own) }
//   -> { ok, stage, problems[], fromPlan, ctx?, runInput?, result?, out? }
//   stage 'plan'     planHeld's problems.
//   stage 'rejected' an UNLOCKED plan slot the rules reject and no releaseRejected (--release-rejected). With it the
//                    rejected slots are opened ONE at a time (pickRelease), everything judged again after each, until
//                    nothing is rejected.
//   stage 'output'   generate() ran { fillOpenOnly: true } over the held map; its result is judged again exactly as the
//                    publish preflight will judge it - a plan slot not kept byte for byte, or an unlocked slot rejected,
//                    stops it.
//   stage 'locks'    a LOCKED plan slot with a conflict ON THE RESULT: each reason must be declared in
//                    plan.lockViolationsKept AND keepPlanLocks given (--keep-plan-locks), else the run stops. Judged on the
//                    result, not on the plan as written (the 11/30 re-review): a lock's conflict can come from an unlocked
//                    slot the release opens (a cap), and one can appear only once a slot is released (a weekend rule).
//   stage 'done'     ok. fromPlan:
//     sources, declared, lockConflicts ({ day, role, id, reasons, undeclared } - on the result), declaredUnused,
//     lockConflictsAsWritten (the same reading of the plan as written, before any release - for the report only),
//     rejected (the first pass, each with its nearest alternatives), released (in order: step, leftRejected, nearest),
//     moved: every slot whose holder or lock flag differs from the plan AS WRITTEN (why: released / filled / derived),
//     sourceChanges: every day whose output source differs from the one assignPlanSources gave it,
//     softTerms: eligibility's soft terms of every slot the plan holds, on the output - the run carries those slots fixed, so
//       its own softPenalties never list them; they are appended to result.diagnostics.softPenalties (plan: true). Raw per
//       slot: the generator's taper (generator.js genTaperSoftList - the offered bonus capped at the share, the painting
//       fix-B outside-offers waiver) is not applied to them (softTermsReading says so),
//     overSoftLimit: overSoftLimitVsLive - it REPLACES result.diagnostics.overSoftLimit (the run's own list stays as
//       overSoftLimitRun), so the publish's audit row names what the app's Accept row would,
//     derivedUnlocked: the derived surgeon in his derived role, unlocked - published unlocked as the plan says (the app's
//       default Generate writes such a slot locked 'east-derived'; lock it in the plan for that),
//     seededLocks: the locks the run itself added (a derived week seeded onto an open plan slot), with any conflicts.
function convertPlan(input, plan, liveMap, start, end, opts) {
  opts = opts || {};
  const generate = opts.generate || require(path.join(ROOT, "generator.js")).generate;
  const live = liveMap || {};
  const fromPlan = { sources: null, declared: [], lockConflicts: [], declaredUnused: [], lockConflictsAsWritten: [], rejected: [], released: [], moved: [], sourceChanges: [], softTerms: [], softTermsReading: "raw eligibility per slot - the generator's taper (offered bonus capped at the share, the outside-offers waiver) not applied", overSoftLimit: [], overSoftLimitRun: [], derivedUnlocked: [], seededLocks: [] };
  const stop = (stage, problems, extra) => Object.assign({ ok: false, stage, problems, fromPlan }, extra || {});
  const ph = planHeld(plan, live, start, end);
  if (ph.problems.length) return stop("plan", ph.problems);
  const held = ph.held, days = listDays(start, end);
  fromPlan.declared = ph.declared;
  const mapOf = () => Object.assign({}, live, held);
  const ctxOf = (schedule) => R.buildContext(Object.assign({}, input, { schedule, heldSchedule: live, rangeStart: start, rangeEnd: end }));
  let ctx = ctxOf(mapOf());
  fromPlan.sources = assignPlanSources(ctx, held, start, end);
  const assigned = {};
  days.forEach((d) => { assigned[d] = held[d].source; });
  ctx = ctxOf(mapOf()); // a held row's source is a row fact the rules and the generator read
  const planLocks = new Set();
  days.forEach((d) => ROLES.forEach((role) => { if (held[d][role] && held[d][role + "Locked"]) planLocks.add(d + "|" + role); }));
  const near = (c, map, x) => alternativesFor(c, map, x.day, x.role, x.id).slice(0, 3).map((a) => ({ id: a.id, ok: a.ok, hard: a.hard, soft: a.soft }));
  // 1. the plan's locks AS WRITTEN - a reading for the report only. The locks are judged on the RESULT (step 4b): a lock's
  //    conflict can come from an unlocked slot the release below opens (a cap), and one can appear only once a slot is
  //    released (a weekend rule) - the 11/30 re-review
  fromPlan.lockConflictsAsWritten = declaredLocks(lockConflicts(ctx, mapOf(), live, start, end, planLocks), ph.declared).list;
  // 2. the unlocked slots the rules reject, released one at a time
  let rejected = rejectedSlots(ctx, mapOf(), live, start, end);
  fromPlan.rejected = rejected.map((x) => Object.assign({}, x, { nearest: near(ctx, mapOf(), x) }));
  if (rejected.length && !opts.releaseRejected) return stop("rejected", [rejected.length + " plan slot(s) the real rules reject - re-run with --release-rejected to open them (one at a time) for the fill-open-only pass, or change the plan; nothing was run"]);
  let guard = days.length * 2 + 1;
  while (rejected.length) {
    const choice = pickRelease(ctx, held, live, start, end, rejected);
    const x = choice && choice.pick;
    const nearest = x ? near(ctx, mapOf(), x) : [];
    if (!x || guard-- <= 0 || releaseSlots(held, [x]).length !== 1) return stop("rejected", ["the release did not settle (" + rejected.length + " slot(s) still rejected: " + rejected.map((r) => r.day + " " + r.role).join(", ") + ") - nothing was run"]);
    fromPlan.released.push({ day: x.day, role: x.role, from: x.id, hard: x.hard.slice(), step: fromPlan.released.length + 1, leftRejected: choice.left, nearest });
    ctx = ctxOf(mapOf());
    rejected = rejectedSlots(ctx, mapOf(), live, start, end);
  }
  // 3. fill-open-only over the held map: every held slot kept byte for byte, only the open ones filled
  const runInput = mapOf();
  ctx = ctxOf(runInput);
  const result = generate(ctx, start, end, { seed: opts.seed, bestOf: opts.bestOf, respectLocks: true, fillOpenOnly: true });
  const out = Object.assign({}, live, (result && result.schedule) || {});
  // 4. the output judged again, as the publish preflight will judge it
  const ctxOut = ctxOf(out);
  const problems = [];
  days.forEach((d) => {
    const h = held[d], g = out[d] || {};
    ROLES.forEach((role) => { if (h[role] && (g[role] !== h[role] || !!g[role + "Locked"] !== !!h[role + "Locked"])) problems.push(d + " " + role + ": the plan's " + h[role] + (h[role + "Locked"] ? " (locked)" : "") + " came out as " + (g[role] || "OPEN") + (g[role + "Locked"] ? " (locked)" : "") + " - a held slot must be kept byte for byte"); });
    if ((h.primary || h.backup) && (g.source || null) !== h.source) problems.push(d + ": the day's source " + h.source + " came out as " + (g.source || null));
  });
  rejectedSlots(ctxOut, out, live, start, end).forEach((x) => problems.push(x.day + " " + x.role + " " + x.id + ": rejected on the result - " + x.hard.join(", ")));
  if (problems.length) return stop("output", problems, { ctx, runInput, result, out });
  // 4b. the plan's LOCKS, judged on the result: on an unpublished range a lock is a claim the plan makes, not a fact on
  //     record (the publish preflight passes a lock holder's conflicts as "locked facts") - each conflict the rules list
  //     must be declared in lockViolationsKept, and --keep-plan-locks given
  const outLocks = declaredLocks(lockConflicts(ctxOut, out, live, start, end, planLocks), ph.declared);
  fromPlan.lockConflicts = outLocks.list;
  fromPlan.declaredUnused = outLocks.unused;
  const undeclared = outLocks.list.filter((x) => x.undeclared.length);
  if (undeclared.length) return stop("locks", [undeclared.length + " plan lock(s) carry a conflict the plan does not declare in lockViolationsKept: " + undeclared.map((x) => x.day + " " + x.role + " " + x.id + " (" + x.undeclared.join(", ") + ")").join("; ") + " - change the plan (a new file); nothing was written"], { ctx, runInput, result, out });
  if (outLocks.list.length && !opts.keepPlanLocks) return stop("locks", [outLocks.list.length + " plan lock(s) carry the conflicts the plan declares - re-run with --keep-plan-locks to keep them as decided; nothing was written"], { ctx, runInput, result, out });
  // 5. the report
  const releasedKeys = new Set(fromPlan.released.map((x) => x.day + "|" + x.role));
  const seededKeys = new Set();
  days.forEach((d) => {
    const want = plan.schedule[d] || {}, g = out[d] || {}, ds = (ctxOut.derivedByDay && ctxOut.derivedByDay[d]) || {};
    ROLES.forEach((role) => {
      const from = want[role] || null, to = g[role] || null, lockedFrom = want[role + "Locked"] === true, lockedTo = !!g[role + "Locked"];
      if (to && lockedTo && !(held[d][role] && held[d][role + "Locked"])) seededKeys.add(d + "|" + role);
      if (to && !lockedTo && ds[role] === to) fromPlan.derivedUnlocked.push({ day: d, role, id: to });
      if (from === to && lockedFrom === lockedTo) return;
      const why = releasedKeys.has(d + "|" + role) ? "released" : (!from && lockedTo && ds[role] === to ? "derived" : "filled");
      fromPlan.moved.push({ day: d, role, from, to, lockedFrom, lockedTo, why });
    });
    if ((g.source || null) !== assigned[d]) fromPlan.sourceChanges.push({ day: d, from: assigned[d], to: g.source || null });
  });
  fromPlan.seededLocks = Array.from(seededKeys).sort().map((k) => {
    const [d, role] = k.split("|"), id = out[d][role];
    const c = lockConflicts(ctxOut, out, live, d, d, new Set([k]))[0];
    return { day: d, role, id, reasons: c ? c.reasons : [] };
  });
  judging(ctxOut, out, live, () => {
    days.forEach((d) => ROLES.forEach((role) => {
      const id = held[d][role];
      if (!id) return; // a released or open slot is the run's own placement now (its terms are in the run's softPenalties)
      const r = R.eligibility(ctxOut, d, role, id, { asBlockMember: holdsFullBlock(out, d, role, id) });
      (r.soft || []).forEach((q) => { if (q.weight) fromPlan.softTerms.push({ day: d, role, id, reason: q.reason, weight: q.weight, plan: true }); });
    }));
  });
  fromPlan.overSoftLimit = overSoftLimitVsLive(ctxOut, out, live, start, end);
  const dg = result.diagnostics = result.diagnostics || {};
  fromPlan.overSoftLimitRun = Array.isArray(dg.overSoftLimit) ? copyJson(dg.overSoftLimit) : [];
  dg.overSoftLimit = copyJson(fromPlan.overSoftLimit);
  dg.softPenalties = (dg.softPenalties || []).concat(fromPlan.softTerms.map((t) => Object.assign({}, t)));
  return { ok: true, stage: "done", problems: [], fromPlan, ctx, runInput, result, out };
}

module.exports = {
  buildCtxInputs, readSignedIn, signedInSummary, signedInAgeHours, gitTreeOf, holdsFullBlock,
  planHeld, assignPlanSources, lockConflicts, declaredLocks, rejectedSlots, pickRelease, releaseSlots, alternativesFor,
  overSoftLimitVsLive, convertPlan,
  PLAN_SOURCES, SIGNED_IN_KEYS, READ_AT
};

// Run directly (test/ci.test.js section 6: every script under scripts/ answers --help and refuses an unknown argument
// without running anything): this file is a module and runs nothing by itself.
if (require.main === module) {
  const usage = () => console.log("usage: scripts/live-ctx.js is a module (require it) - the rules context of scripts/preview-generate.js and scripts/publish-preview.js, the signed-in file reader and the plan conversion (convertPlan); it runs nothing by itself.");
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === "-h" || args[0] === "--help")) { usage(); process.exitCode = 0; }
  else { if (args.length) console.error("unknown argument: " + args[0]); usage(); process.exitCode = 1; }
}
