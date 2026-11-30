#!/usr/bin/env node
/*
 * Silvis Call Schedule - Prompt 8 preview runner (Node, read-only).
 *
 * Builds the rules context from the live anon-readable rows (blob, schedule_days,
 * time_off, availability, east_feed, east_forecast, east_overrides) the way the app
 * does - with two limits, both named in the report: the East vacation REVIEWS and the
 * OFFERS / PERIODS need a sign-in, so every East vacation range reads as unreviewed
 * (a vacation - stricter than the app when a range was reviewed home) and the run is
 * rules-only for everyone (see "East vacations" below) - then
 * runs generator.generate() for a range and writes a Markdown report + a JSON
 * dump of the candidate schedule. It never writes to the database - publishing
 * happens in the app (Setup -> Generate -> Accept & Publish) after Faraz's review.
 *
 * Usage:
 *   node scripts/preview-generate.js [--start 2026-11-02] [--end 2027-01-03]
 *        [--bestOf 200] [--seed 7] [--out <report.md>]
 *        [--backfill 2026-10-15..2026-11-01]
 *        [--rules-override <rules.json>] [--today YYYY-MM-DD]
 *   -h / --help prints the usage and exits 0; an unknown argument or a flag
 *   without its value is refused (exit 1) - neither runs a generate.
 *
 * --out defaults to <os tmpdir>/silvis-preview-<start>-to-<end>.md (the JSON
 * dump lands beside it). Writing under docs/ is an explicit choice (audit T1,
 * 9/23): the committed docs/PREVIEW-*.{md,json} are the record of a publish
 * (scripts/publish-preview.js reads the JSON as its default preview), never
 * regenerated in place - a new range gets a new file name. Never with
 * --signed-in or --from-plan: those files are private (see below).
 *
 * --backfill A..B (Prompt 12 T, 9/22): after the milestone generate, run a
 * SECOND generate over A..B with { fillOpenOnly: true } on the same live rows
 * (independent of the milestone result) and append the section
 * "## October backfill (fill-open-only, A..B)" - per open slot of the input:
 * day, weekday, role, the placed candidate (or "open" + per-surgeon reasons)
 * and the alternatives (every active surgeon eligible for that slot on the
 * input schedule), plus the backfill's own tally delta. The JSON gains
 * backfill: { range, schedule, diagnostics, openSlots, talliesDelta }. The
 * milestone sections are unchanged (the preview-diff tool reads .schedule).
 *
 * --rules-override <file> (Prompt 23, 9/30): a JSON file { "surgeonRules": { "<id>": { key: value | null, ... } },
 * "groupRules": { key: value | null, ... } } applied to the blob IN MEMORY ONLY before buildContext - per surgeon (and
 * for groupRules) each listed key replaces the live one, a null deletes it; unlisted keys stay live. Read-only like the
 * rest of the script: it answers "what would Generate do once these values are set in Setup" (the Prompt 23 preview ran
 * Khan's 9/30 keys before they were live). The report and the JSON name the file and every key it changed.
 * --today YYYY-MM-DD (Prompt 23): the rules' today (ctx.today - the hardNeverWeekdaysNoticeDays notice is measured from
 * it); absent = the Central date when the script runs, the same as the app's Generate.
 * --east-lists cache|live|none (Prompt 34, Faraz 11/11): the two East week lists behind Fierce's derived weeks for the
 * weeks Davenport has not published. cache (the default) = the copy the cached east_feed rows carry, exactly what the
 * app's Generate reads. live = read the two lists from Davenport now (GET only - the refresh's own read, parse and guard,
 * east-feed.js eastListsPlan) and lay them over the rows IN MEMORY: what Generate will read once a refresh has cached
 * them (an untrusted read stops the script). none = ignore any cached copy (the picture before Prompt 34). The report
 * names which one ran; nothing is written either way.
 * East vacations (Prompt 37, Faraz 11/22 - until then this script passed none, and a preview placed the East person on
 * days the app's Generate refuses): for each East person (the app's eastVacationPerson, restated: an enabled East feature
 * that blocks a role, a roster code, not an outside surgeon) the ranges of east-feed.js eastVacations(rows, code) from the
 * cached east_feed rows go to buildContext as eastVacationRanges, exactly as the app passes them. The review rows
 * (east_vacation_reviews) need a sign-in and are NOT read: every range reads as unreviewed, which the rules treat as a
 * vacation - right for an away or unreviewed range, stricter than the app for one reviewed home. The call_offers and
 * call_periods rows need a sign-in too and are not read: nobody's painted days are placed first and no period governs.
 * --signed-in <file> (Prompt 41, 11/30): those three signed-in tables as ONE JSON file a person saved (the SELECT in
 * scripts/publish-preview.js's header; private - never in a git checkout): offers, periods and the East vacation reviews
 * then reach buildContext exactly as the app's ctxInputs passes them. The console and the report's first lines name the
 * file's hash and counts; the report's and the JSON's diagnostics then carry what the rules read from those rows (offer
 * placements, the review states, rule reasons), so both stay private: --out must lie outside every git checkout. A file
 * read more than 24 h ago is warned about (offers and reviews move).
 * The rules context is scripts/live-ctx.js buildCtxInputs - the ONE copy this script and publish-preview.js share.
 * --from-plan <file> --plan-sha256 <hex> [--keep-plan-locks] [--release-rejected] (Prompt 41): publish a calendar decided
 * beforehand. scripts/live-ctx.js convertPlan does it (ONE function; test/publish.test.js P41-H drives it): the plan's days
 * ({ range: [start, end], schedule: { day: { primary, backup, primaryLocked?, backupLocked?, source? } },
 * lockViolationsKept?: [{ day, role, id, reasons }] }) become HELD rows over the live map (the range must hold no live
 * row), judged by the real rules as the publish preflight judges them (the LIVE rows are the "already held" reading).
 * A LOCKED plan slot is a claim the plan makes on an unpublished range, not a fact on record: each conflict the rules list
 * for it must be declared in the plan's lockViolationsKept AND --keep-plan-locks given, else the run stops. An UNLOCKED
 * plan slot the rules reject stops the run - unless --release-rejected opens such slots ONE at a time (the one whose
 * release leaves the fewest rejected, the latest day on a tie) until nothing is rejected. generate() then runs
 * { fillOpenOnly: true }: every held slot kept byte for byte, only the open ones filled; the result is judged again
 * before anything is written. The report and the JSON's fromPlan name every slot that moved (holder or lock flag) and
 * every source change, the plan's own soft terms (also in the soft section) and the over-soft-limit days read against
 * the live rows (what the publish's audit row names). A plan entry without a source gets the one the app would leave:
 * 'manual' for a hand lock, 'east-derived' for the derived surgeon's own locked slot, else 'generated'. The plan's hash
 * (either case) is checked before anything is read; the plan is private like the signed-in file (never in a git
 * checkout, nor the --out it writes).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const REPO = path.resolve(__dirname, "..");
const H = require(path.join(REPO, "helpers.js"));
const R = require(path.join(REPO, "rules.js"));
const EF = require(path.join(REPO, "east-feed.js"));
const G = require(path.join(REPO, "generator.js"));
const LC = require(path.join(REPO, "scripts", "live-ctx.js"));
const crypto = require("crypto");

function usage() {
  console.log("usage: node scripts/preview-generate.js [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--bestOf N] [--seed N] [--out <report.md>] [--backfill YYYY-MM-DD..YYYY-MM-DD] [--rules-override <rules.json>] [--today YYYY-MM-DD] [--east-lists cache|live|none] [--signed-in <file>] [--from-plan <file> --plan-sha256 <hex> [--keep-plan-locks] [--release-rejected]]\n" +
    "  Reads the LIVE anon-readable rows and runs generator.generate() - nothing is written to the database.\n" +
    "  --rules-override: { surgeonRules: { id: { key: value|null } }, groupRules: { key: value|null } } applied to the blob in memory only (null deletes a key).\n" +
    "  --today: the rules' today for the hardNeverWeekdays notice (default: the Central date now).\n" +
    "  --east-lists: the two East week lists - cache (default: the copy the cached rows carry), live (read from Davenport now, GET only, in memory) or none (ignored).\n" +
    "  --signed-in: the signed-in rows (offers, periods, East vacation reviews) as one JSON file - the run then reads them as the app does.\n" +
    "  --from-plan: a decided calendar as held rows, fill-open-only over it (--plan-sha256 = its sha256, checked first; --keep-plan-locks keeps the lock conflicts the plan declares; --release-rejected opens the slots the real rules reject, one at a time).\n" +
    "  With --signed-in or --from-plan the files read and the --out written must lie outside every git checkout (they are private).\n" +
    "  --out defaults to <os tmpdir>/silvis-preview-<start>-to-<end>.md (+ .json beside it); writing under docs/ is an explicit choice:\n" +
    "  the committed docs/PREVIEW-*.{md,json} are the record of a publish and are never regenerated in place (a new range = a new file name).");
}
// The same contract as scripts/import-seed.js / east-forecast.js (audit T1, 9/23): -h/--help is help (exit 0), an
// unknown token or a flag missing its value is refused (exit 1) - a typo can never start a live-data generate.
function parseArgs(argv) {
  const a = { start: "2026-11-02", end: "2027-01-03", bestOf: 200, seed: 7, out: null, backfill: null, rulesOverride: null, today: null, eastLists: "cache",
    signedIn: null, fromPlan: null, planSha256: null, releaseRejected: false, keepPlanLocks: false, startGiven: false, endGiven: false };
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const value = (i, flag) => { const v = argv[i]; if (v === undefined || /^--/.test(v)) { console.error("FAIL: " + flag + " needs a value"); usage(); process.exit(1); } return v; };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--start") { a.start = value(++i, t); a.startGiven = true; }
    else if (t === "--end") { a.end = value(++i, t); a.endGiven = true; }
    else if (t === "--bestOf") a.bestOf = Number(value(++i, t));
    else if (t === "--seed") a.seed = Number(value(++i, t));
    else if (t === "--out") a.out = path.resolve(value(++i, t));
    else if (t === "--backfill") a.backfill = value(++i, t); // "YYYY-MM-DD..YYYY-MM-DD" (Prompt 12 T)
    else if (t === "--rules-override") a.rulesOverride = path.resolve(value(++i, t)); // Prompt 23: in-memory blob override (read-only)
    else if (t === "--today") a.today = value(++i, t); // Prompt 23: the rules' today (ctx.today)
    else if (t === "--east-lists") a.eastLists = value(++i, t); // Prompt 34: cache | live | none
    else if (t === "--signed-in") a.signedIn = path.resolve(value(++i, t)); // Prompt 41
    else if (t === "--from-plan") a.fromPlan = path.resolve(value(++i, t)); // Prompt 41
    else if (t === "--plan-sha256") a.planSha256 = value(++i, t); // Prompt 41
    else if (t === "--release-rejected") a.releaseRejected = true; // Prompt 41
    else if (t === "--keep-plan-locks") a.keepPlanLocks = true; // Prompt 41 (11/30 review): keep the lock conflicts the plan declares
    else if (t === "-h" || t === "--help") { usage(); process.exit(0); }
    else { console.error("unknown argument: " + t); usage(); process.exit(1); }
  }
  // Prompt 41: --from-plan reads its range from the plan (hash first); an explicit --start / --end must agree with it
  if (a.fromPlan !== null) {
    const fail = (m) => { console.error("FAIL: " + m); process.exit(1); };
    if (!/^[0-9a-fA-F]{64}$/.test(String(a.planSha256 || ""))) fail("--from-plan needs --plan-sha256 <the plan file's sha256, 64 hex> - it is checked before anything is read");
    a.planSha256 = a.planSha256.toLowerCase(); // PowerShell's Get-FileHash prints it in capitals
    if (a.backfill !== null) fail("--from-plan and --backfill do not go together");
    const planTree = LC.gitTreeOf(a.fromPlan);
    if (planTree) fail("--from-plan " + a.fromPlan + " lies inside the git checkout " + planTree + " - the plan is private (the private folder or the Project); nothing was read");
    let bytes; try { bytes = fs.readFileSync(a.fromPlan); } catch (e) { fail("--from-plan " + a.fromPlan + " cannot be read (" + e.message + ")"); }
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    if (sha !== a.planSha256) fail("the plan's sha256 is " + sha + ", not the --plan-sha256 given (" + a.planSha256 + ") - nothing was run");
    // the hash is over the bytes as saved; a byte-order mark in front (PowerShell 5.1 writes one) is dropped before the parse,
    // and the parser's own message is left out (it quotes a piece of the private file)
    let planText = bytes.toString("utf8");
    if (planText.charCodeAt(0) === 0xFEFF) planText = planText.slice(1);
    let plan; try { plan = JSON.parse(planText); } catch (e) { fail("--from-plan is not JSON - nothing was run (the parser's message is left out: it would quote the private file)"); }
    if (!plan || !Array.isArray(plan.range) || plan.range.length !== 2 || !isDate(plan.range[0]) || !isDate(plan.range[1])) fail("the plan has no range [start, end]");
    if ((a.startGiven && a.start !== plan.range[0]) || (a.endGiven && a.end !== plan.range[1])) fail("--start / --end differ from the plan's range " + plan.range.join(".."));
    a.start = plan.range[0]; a.end = plan.range[1];
    a.fromPlanData = { file: a.fromPlan, sha256: sha, plan };
  } else if (a.planSha256 !== null || a.releaseRejected || a.keepPlanLocks) { console.error("FAIL: --plan-sha256 / --release-rejected / --keep-plan-locks need --from-plan"); process.exit(1); }
  if (a.signedIn !== null) {
    const siTree = LC.gitTreeOf(a.signedIn);
    if (siTree) { console.error("FAIL: --signed-in " + a.signedIn + " lies inside the git checkout " + siTree + " - the signed-in rows are private (offers, review decisions); move the file out, nothing was read"); process.exit(1); }
  }
  if (!isDate(a.start) || !isDate(a.end) || a.start > a.end) { console.error("FAIL: --start / --end want YYYY-MM-DD with start <= end (got " + a.start + " / " + a.end + ")"); process.exit(1); }
  if (!(a.bestOf > 0) || !Number.isFinite(a.seed)) { console.error("FAIL: --bestOf wants a positive number and --seed a number"); process.exit(1); }
  if (a.backfill !== null) {
    const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(a.backfill);
    if (!m || m[1] > m[2]) { console.error("FAIL: --backfill wants YYYY-MM-DD..YYYY-MM-DD (got " + a.backfill + ")"); process.exit(1); }
    a.backfill = { start: m[1], end: m[2] };
  }
  const realDay = (s) => { if (!isDate(s)) return false; const t = Date.parse(s + "T00:00:00Z"); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; };
  if (a.today !== null && !realDay(a.today)) { console.error("FAIL: --today wants a real YYYY-MM-DD day (got " + a.today + ")"); process.exit(1); }
  if (["cache", "live", "none"].indexOf(a.eastLists) < 0) { console.error("FAIL: --east-lists wants cache, live or none (got " + a.eastLists + ")"); process.exit(1); }
  if (a.rulesOverride !== null) {
    let o;
    try { o = JSON.parse(fs.readFileSync(a.rulesOverride, "utf8")); } catch (e) { console.error("FAIL: --rules-override " + a.rulesOverride + " is not a readable JSON file (" + e.message + ")"); process.exit(1); }
    const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    if (!isObj(o) || Object.keys(o).some((k) => k !== "surgeonRules" && k !== "groupRules") || (o.surgeonRules !== undefined && (!isObj(o.surgeonRules) || Object.values(o.surgeonRules).some((v) => !isObj(v)))) || (o.groupRules !== undefined && !isObj(o.groupRules))) {
      console.error("FAIL: --rules-override wants { surgeonRules: { id: { key: value|null } }, groupRules: { key: value|null } }"); process.exit(1);
    }
    a.rulesOverrideData = o;
  }
  if (!a.out) a.out = path.join(os.tmpdir(), `silvis-preview-${a.start}-to-${a.end}.md`);
  // 11/30 review: with the signed-in rows or a plan the report and the JSON carry private readings - never into a checkout
  const outTree = (a.signedIn !== null || a.fromPlan !== null) ? LC.gitTreeOf(a.out) : null;
  if (outTree) { console.error("FAIL: --out " + a.out + " lies inside the git checkout " + outTree + " - with --signed-in / --from-plan the report and the JSON are private; write them outside (the default is the OS temp folder)"); process.exit(1); }
  return a;
}
const ARGS = parseArgs(process.argv.slice(2));
const START = ARGS.start;
const END = ARGS.end;
const BEST_OF = ARGS.bestOf;
const SEED = ARGS.seed;
const OUT = ARGS.out;
const BACKFILL_RANGE = ARGS.backfill;
const TODAY = ARGS.today; // Prompt 23: null = the Central date (rules.js reads it once per context)

const cfg = fs.readFileSync(path.join(REPO, "config.js"), "utf8");
const URL = (cfg.match(/SUPABASE_URL\s*=\s*"([^"]+)"/) || [])[1];
const ANON = (cfg.match(/SUPABASE_ANON_KEY\s*=\s*"([^"]+)"/) || [])[1];
if (!URL || !ANON) { console.error("FAIL: SUPABASE_URL / anon key not found in config.js"); process.exit(1); }

async function rest(pathAndQuery) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${URL}/rest/v1/${pathAndQuery}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, Range: `${from}-${from + 999}`, "Range-Unit": "items" } });
    if (!res.ok) throw new Error(`GET ${pathAndQuery} -> HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error(`GET ${pathAndQuery} -> non-array body`);
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

function md(s) { return String(s == null ? "" : s).replace(/\|/g, "\\|"); }

(async () => {
  const t0 = Date.now();
  const [blobRows, dayRows, timeOffRows, availabilityRows, feedRows, forecastRows, overrideRows] = await Promise.all([
    rest("call_schedule_data?id=eq.main&select=data,updated_at"),
    rest("schedule_days?select=*&order=day.asc"),
    rest("time_off?select=*&order=start_date.asc,id.asc"),
    rest("availability?select=*&order=start_date.asc,id.asc"),
    rest("east_feed?select=week_monday,data,fetched_at&order=week_monday.asc"),
    rest("east_forecast?select=week_monday,data,generated_at&order=week_monday.asc"),
    rest("east_overrides?select=*"),
  ]);
  const blob = (blobRows[0] && blobRows[0].data) || {};
  // Prompt 23 (9/30): --rules-override - listed keys replace the live ones IN MEMORY (null deletes); nothing is written.
  const overrideApplied = [];
  if (ARGS.rulesOverrideData) {
    const o = ARGS.rulesOverrideData;
    blob.surgeonRules = Object.assign({}, blob.surgeonRules || {});
    Object.keys(o.surgeonRules || {}).forEach((id) => {
      if (!blob.surgeonRules[id]) throw new Error("--rules-override names surgeon " + id + " that the live blob does not have");
      const r = blob.surgeonRules[id] = Object.assign({}, blob.surgeonRules[id]);
      Object.keys(o.surgeonRules[id]).forEach((k) => { const v = o.surgeonRules[id][k]; if (v === null) delete r[k]; else r[k] = v; overrideApplied.push("surgeonRules." + id + "." + k + (v === null ? " (deleted)" : "")); });
    });
    if (o.groupRules) {
      blob.groupRules = Object.assign({}, blob.groupRules || {});
      Object.keys(o.groupRules).forEach((k) => { const v = o.groupRules[k]; if (v === null) delete blob.groupRules[k]; else blob.groupRules[k] = v; overrideApplied.push("groupRules." + k + (v === null ? " (deleted)" : "")); });
    }
  }
  const roster = blob.roster || [];
  const surgeonRules = blob.surgeonRules || {};
  const groupRules = blob.groupRules || {};
  const holidays = blob.holidays || { units: {} };
  if (!roster.length || !Object.keys(surgeonRules).length) throw new Error("blob has no roster/surgeonRules - run the seed import first");
  const byCode = Object.fromEntries(roster.map(r => [r.code, r.id]));
  const nameOf = id => (roster.find(r => r.id === id) || {}).name || (id == null ? "OPEN" : id);

  // schedule map from rows (helpers.dayRowToAssignment if present, else a direct map)
  const schedule = {};
  for (const row of dayRows) {
    schedule[row.day] = typeof H.dayRowToAssignment === "function" ? H.dayRowToAssignment(row) : {
      primary: row.primary_id, backup: row.backup_id, primaryLocked: !!row.primary_locked, backupLocked: !!row.backup_locked,
      source: row.source, externalCover: row.external_cover, note: row.note,
    };
  }

  // Prompt 34 (Faraz 11/11): the two East week lists behind the derived weeks of the weeks Davenport has not published.
  // cache: whatever copy the cached rows carry (deriveFierceWeeks reads it from the rows - the app's Generate does the
  // same). live: the refresh's own read of Davenport (GET only), parse and guard, laid over the rows in memory. none: no
  // lists at all. eastListsNote goes into the report's first line.
  let listedWeeksOpt; // undefined = read the rows' copy; null = none
  let eastListsNote;
  if (ARGS.eastLists === "live") {
    const todayFor = TODAY || (typeof H.todayCentral === "function" ? H.todayCentral() : new Date().toISOString().slice(0, 10));
    const win = EF.eastRefreshWindows(todayFor);
    if (!win) throw new Error("--east-lists live: no refresh window for " + todayFor);
    const live = await EF.fetchEastWeeks(win.main.from, win.main.to, {});
    const lp = EF.eastListsPlan(live, feedRows, todayFor, win.main.from);
    if (!lp.trusted || !lp.lists) throw new Error("--east-lists live: the read was not trusted (" + lp.guard.map(EF.eastListsGuardText).join(" | ") + ") - nothing was run");
    listedWeeksOpt = lp.lists;
    eastListsNote = "read LIVE from Davenport for this run, in memory only (" + lp.lists.eastPrimary.length + " East-primary + " + lp.lists.eastBackup.length + " East-backup Mondays from " + win.main.from + (lp.dropped.length ? "; " + lp.dropped.length + " entr" + (lp.dropped.length === 1 ? "y" : "ies") + " dropped" : "") + ")";
  } else if (ARGS.eastLists === "none") {
    listedWeeksOpt = null;
    eastListsNote = "ignored (--east-lists none)";
  } else {
    const st = EF.eastListsStatus(feedRows);
    eastListsNote = st.state === "none" ? "none in the cache" : "from the cache (" + st.eastPrimary + " East-primary + " + st.eastBackup + " East-backup Mondays, last read " + st.readAt + (st.state === "kept" ? ", KEPT by the refresh of " + st.writtenAt : "") + ")";
    // 11/11 review: a cache without the lists must not be silent where it is used - the console says so, not only the report
    if (st.state === "none") console.warn("WARNING: the East week lists are not in the cache - only published and stated East weeks derive in this run (--east-lists live reads them from Davenport in memory; Setup > East feed > Refresh from Davenport caches them)");
  }
  console.log("East week lists: " + eastListsNote);
  // ---- the rules context (Prompt 41): scripts/live-ctx.js buildCtxInputs - the app's ctxInputs, ONE copy for this script
  // and publish-preview.js (published > override > forecast; the East vacation ranges by roster code; the derived weeks:
  // a published week, then the East week lists - listedWeeksOpt - then the stated weeks; the signed-in rows when given)
  const SIGNED_IN = ARGS.signedIn ? LC.readSignedIn(ARGS.signedIn) : null;
  console.log("rules context: " + LC.signedInSummary(SIGNED_IN));
  const signedInAge = LC.signedInAgeHours(SIGNED_IN);
  if (signedInAge !== null && signedInAge > 24) console.warn("WARNING: the signed-in rows were read " + Math.round(signedInAge) + " h ago (" + SIGNED_IN.readAt + ") - offers, periods or East vacation reviews may have moved since; read them again before a publish");
  const liveMap = Object.assign({}, schedule);
  const FROM_PLAN = ARGS.fromPlanData || null;
  const ctxOpts = { schedule, rangeStart: START, rangeEnd: END, signedIn: SIGNED_IN };
  if (TODAY) ctxOpts.today = TODAY;
  if (listedWeeksOpt !== undefined) ctxOpts.listedWeeks = listedWeeksOpt;
  const built = await LC.buildCtxInputs({ blob, dayRows, timeOffRows, availabilityRows, feedRows, forecastRows, overrideRows }, ctxOpts);
  built.notes.forEach((n) => console.warn("East: " + n));
  const eastFeedCoverage = built.eastFeedCoverage, eastDerived = built.eastDerived, eastVacationRanges = built.eastVacationRanges;
  const eastDerivedWarnings = built.eastDerivedWarnings.map((x) => nameOf(x.surgeonId) + ": " + EF.eastDerivedWarningText(x.warning));
  const input = built.input;
  const altText = (alts) => (alts || []).map((a) => nameOf(a.id) + (a.ok ? " eligible (soft " + a.soft + ")" : " no - " + a.hard.join(","))).join("; ");
  let ctx, result, fromPlan = null;
  const t1 = Date.now();
  if (FROM_PLAN) {
    // --from-plan (Prompt 41): scripts/live-ctx.js convertPlan - the plan's days held over the live map, its locks and its
    // slots judged as the publish preflight judges them (the LIVE rows are the rules' "already held" reading), the rejected
    // ones released one at a time (--release-rejected), fill-open-only, the result judged again before anything is written
    const cv = LC.convertPlan(input, FROM_PLAN.plan, liveMap, START, END, { releaseRejected: ARGS.releaseRejected, keepPlanLocks: ARGS.keepPlanLocks, seed: SEED, bestOf: BEST_OF });
    const fp = cv.fromPlan;
    fp.lockConflicts.forEach((x) => console.warn("PLAN lock with a conflict: " + x.day + " " + x.role + " " + nameOf(x.id) + " - " + x.reasons.join(", ") + (x.undeclared.length ? " - NOT declared in the plan's lockViolationsKept: " + x.undeclared.join(", ") : " (declared)")));
    fp.rejected.forEach((x) => console.warn("PLAN slot the real rules reject: " + x.day + " " + x.role + " " + nameOf(x.id) + " - " + x.hard.join(", ") + "; nearest: " + altText(x.nearest)));
    fp.released.forEach((x) => console.warn("released (" + x.step + "): " + x.day + " " + x.role + " " + nameOf(x.from) + " - " + x.hard.join(", ") + " (" + x.leftRejected + " rejected after it)"));
    if (!cv.ok) { cv.problems.forEach((p) => console.error("PLAN (" + cv.stage + "): " + p)); throw new Error("--from-plan stopped at '" + cv.stage + "' (" + cv.problems.length + " problem(s), listed above) - nothing was written"); }
    ctx = cv.ctx; result = cv.result;
    fromPlan = Object.assign({ file: path.basename(FROM_PLAN.file), sha256: FROM_PLAN.sha256 }, fp);
    console.log("from plan: " + fromPlan.file + " sha256 " + fromPlan.sha256.slice(0, 12) + "; sources " + JSON.stringify(fp.sources) + "; plan locks with declared conflicts " + fp.lockConflicts.length + "; rejected " + fp.rejected.length + ", released " + fp.released.length + "; moved " + fp.moved.length + "; the plan's soft terms " + fp.softTerms.length + "; over the soft limit (vs the live rows) " + fp.overSoftLimit.length);
  } else {
    ctx = R.buildContext(input);
    result = G.generate(ctx, START, END, { seed: SEED, bestOf: BEST_OF, respectLocks: true });
  }
  const t2 = Date.now();
  const sched = result.schedule || {};
  const dg = result.diagnostics || {};

  // ---- report
  const L = [];
  L.push(`# Generate preview ${START} -> ${END}`);
  L.push("");
  L.push(`*Generated ${new Date().toISOString()} by scripts/preview-generate.js from the LIVE rows (read-only; nothing published). seed ${SEED}, bestOf ${BEST_OF}, candidates tried ${dg.candidatesTried != null ? dg.candidatesTried : "?"}, generate() ${t2 - t1} ms, data fetch ${t1 - t0} ms. East feed coverage ${eastFeedCoverage ? eastFeedCoverage.from + ".." + eastFeedCoverage.to : "none"}; forecast rows ${forecastRows.length}; derived weeks ${eastDerived.map(d => d.weekMonday + ":" + d.silvisRole + "(" + EF.eastSourceLabel(d.source) + ")").join(", ") || "none"}; East week lists ${eastListsNote}; East vacation ranges ${Object.keys(eastVacationRanges).map(id => nameOf(id) + " " + eastVacationRanges[id].filter(r => r.end >= START && r.start <= END).length + " in the range (" + eastVacationRanges[id].length + " cached)").join(", ") || "none"}${SIGNED_IN ? "; " + LC.signedInSummary(SIGNED_IN) : " - each read as unreviewed, a vacation (the review rows need a sign-in); offers and periods not read (sign-in only): rules only"}${fromPlan ? "; FROM THE PLAN " + fromPlan.file + " (sha256 " + fromPlan.sha256.slice(0, 12) + "): fill-open-only over its days as held rows, " + fromPlan.released.length + " released, " + fromPlan.moved.length + " moved" : ""}; rules today ${ctx.today || "-"}${TODAY ? " (--today)" : " (the Central date)"}.*`);
  if (fromPlan) {
    L.push(""); L.push("## From the plan"); L.push("");
    L.push(`*${md(fromPlan.file)}, sha256 ${fromPlan.sha256}. Every slot of the range is the plan's, kept byte for byte by the fill-open-only pass, except the ones under "Moved". Judged as the publish preflight judges it (the LIVE rows are the rules' "already held" reading). Sources given: ${md(JSON.stringify(fromPlan.sources))}.*`); L.push("");
    L.push(`Plan locks with conflicts (each one declared in the plan's lockViolationsKept, kept with --keep-plan-locks): ${fromPlan.lockConflicts.length}`); L.push("");
    fromPlan.lockConflicts.forEach((x) => L.push(`- ${x.day} ${x.role} ${nameOf(x.id)}: ${md(x.reasons.join(", "))}`));
    if (fromPlan.declaredUnused.length) { L.push(""); L.push(`Declared in the plan, not found by the rules now: ${md(fromPlan.declaredUnused.map((x) => x.day + " " + x.role + " " + nameOf(x.id) + " (" + x.reasons.join(", ") + ")").join("; "))}`); }
    L.push(""); L.push(`Unlocked plan slots the real rules reject (the first pass): ${fromPlan.rejected.length}`); L.push("");
    fromPlan.rejected.forEach((x) => L.push(`- ${x.day} ${x.role} ${nameOf(x.id)}: ${md(x.hard.join(", "))}; nearest: ${md(altText(x.nearest))}`));
    L.push(""); L.push(`Released for the fill-open-only pass, one at a time (each time the slot whose release leaves the fewest rejected, the latest day on a tie): ${fromPlan.released.length}`); L.push("");
    fromPlan.released.forEach((x) => L.push(`- ${x.step}. ${x.day} ${x.role} ${nameOf(x.from)}: ${md(x.hard.join(", "))} (${x.leftRejected} rejected after it)`));
    L.push(""); L.push(`Moved vs the plan as written (holder or lock flag): ${fromPlan.moved.length}`); L.push("");
    fromPlan.moved.forEach((m) => L.push(`- ${m.day} ${m.role}: ${nameOf(m.from)}${m.lockedFrom ? " (locked)" : ""} -> ${nameOf(m.to)}${m.lockedTo ? " (locked)" : ""} - ${m.why}`));
    if (fromPlan.sourceChanges.length) { L.push(""); L.push(`Source changes vs the source the plan's day was given: ${md(fromPlan.sourceChanges.map((s) => s.day + " " + s.from + " -> " + s.to).join(", "))}`); }
    if (fromPlan.seededLocks.length) { L.push(""); L.push(`Locks the run added (a derived week on an open plan slot): ${md(fromPlan.seededLocks.map((s) => s.day + " " + s.role + " " + nameOf(s.id) + (s.reasons.length ? " (" + s.reasons.join(", ") + ")" : "")).join("; "))}`); }
    if (fromPlan.derivedUnlocked.length) { L.push(""); L.push(`The derived surgeon in his derived role UNLOCKED, as the plan says (published unlocked; lock the slot in the plan to publish it locked 'east-derived'): ${md(fromPlan.derivedUnlocked.map((s) => s.day + " " + s.role + " " + nameOf(s.id)).join(", "))}`); }
    const planSoftWeight = fromPlan.softTerms.reduce((t, s) => t + (Number(s.weight) || 0), 0);
    L.push(""); L.push(`The plan's own soft terms: ${fromPlan.softTerms.length} (weight ${planSoftWeight}) - listed with the run's own under "Soft penalties" below (the score counts only the run's). Over the soft limit, read against the live rows: ${fromPlan.overSoftLimit.length} day(s), listed below (the run's own list, read against its input, named ${fromPlan.overSoftLimitRun.length}).`);
  }
  if (overrideApplied.length) { L.push(""); L.push(`**Rules override (in memory only - nothing saved): ${md(ARGS.rulesOverride)}** - ${md(overrideApplied.join(", "))}.`); }
  if (eastDerivedWarnings.length) { L.push(""); L.push(`**Derived-week warnings:** ${md(eastDerivedWarnings.join("; "))}.`); }
  L.push("");
  if (dg.score) { L.push("## Score"); L.push(""); L.push("```"); L.push(JSON.stringify(dg.score, null, 2)); L.push("```"); L.push(""); }
  // Prompt 32 step 4 (Faraz 10/11 decision 5): the over-soft-limit days, listed first - before the calendar and the tallies.
  // Since the 10/12 review fix: every such day of the months the range touches (outside the range too) for a holder the run
  // gives a primary that month - the days the app's Publish dialog and Accept audit row name
  if (Array.isArray(dg.overSoftLimit)) {
    L.push("## Over the soft limit (" + dg.overSoftLimit.length + ")"); L.push("");
    if (!dg.overSoftLimit.length) L.push("None - nobody this run gives a primary ends that month past his soft monthly limit.");
    else dg.overSoftLimit.forEach((o) => L.push("- " + md(H.overSoftLimitLine(o, nameOf))));
    L.push("");
  }

  // calendar as week rows over the merged schedule (locks + generated)
  const merged = Object.assign({}, schedule, sched);
  L.push("## Calendar (week rows, ER-panel layout)"); L.push("");
  if (typeof H.buildWeekRows === "function") {
    const rows = H.buildWeekRows(merged, roster, START, END, {});
    L.push("| MON/SUN DATES | TRAUMA | TRAUMA BACKUP |"); L.push("|---|---|---|");
    for (const r of rows) {
      const cell = k => (r[k] || r[k === "primary" ? "primaryEntries" : "backupEntries"] || []).map(e => (typeof e === "string" ? e : (e.text || e.label || JSON.stringify(e)))).join("<br>");
      L.push(`| ${md(r.label || r.dates || (r.monday + " - " + r.sunday))} | ${md(cell("primary"))} | ${md(cell("backup"))} |`);
    }
  } else {
    L.push("| Day | P | B | source |"); L.push("|---|---|---|---|");
    for (const d of Object.keys(merged).filter(d => d >= START && d <= END).sort()) { const a = merged[d]; L.push(`| ${d} | ${a.externalCover ? a.externalCover : nameOf(a.primary)} | ${nameOf(a.backup)} | ${a.source || ""} |`); }
  }
  L.push("");

  // tallies
  L.push("## Per-surgeon tallies vs cap / target"); L.push("");
  if (dg.tallies && Object.values(dg.tallies).every(v => v && v.months)) {
    // Max consec. P = consecutive PRIMARY days (the hard limit's measure); Max consec. any = either role (the soft limit's
    // measure). Real days; a holiday unit is one day only for a surgeon who opted in (Prompt 12 A, 9/22). Both are the
    // longest runs TOUCHING the month / range, followed across its edges (12/30 -> 1/1 reads 3 in Dec and in Jan).
    // Target P / Target B (Prompt 12 J, 9/22): the per-role targets of diagnostics.tallies[id].months[m].target
    // = { primary, backup } - the water-filled share per role for a pool member (WF 9/23), the window target for Sarkar (no backup target), '-'
    // where none. A legacy numeric target (a pre-J preview) reads as the primary target.
    const tgt = (x, role) => { const t = x && x.target; if (t && typeof t === "object") return typeof t[role] === "number" ? Math.round(t[role] * 10) / 10 : "-"; return role === "primary" && typeof t === "number" ? Math.round(t * 10) / 10 : "-"; };
    L.push("| Surgeon | Month | Primary | Backup | Total | Weekend days | Major | Minor | Max consec. P | Max consec. any | Cap (P) | Target P | Target B | Weighted | W share |"); L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const s of roster) { const tl = dg.tallies[s.id]; if (!tl) continue; const months = Object.keys(tl.months).sort(); for (const m of months) { const x = tl.months[m]; L.push(`| ${s.name} | ${m} | ${x.primary} | ${x.backup} | ${x.total} | ${x.weekendDays} | ${x.majorHolidays} | ${x.minorHolidays} | ${x.maxConsecutive} | ${x.maxConsecutiveAnyRole} | ${x.cap == null ? "-" : x.cap} | ${tgt(x, "primary")} | ${tgt(x, "backup")} | ${x.weighted == null ? "-" : x.weighted} | ${x.weightedShare == null ? "-" : x.weightedShare} |`); } if (tl.range) { const x = tl.range; L.push(`| **${s.name}** | **range** | **${x.primary}** | **${x.backup}** | **${x.total}** | **${x.weekendDays}** | **${x.majorHolidays}** | **${x.minorHolidays}** | **${x.maxConsecutive}** | **${x.maxConsecutiveAnyRole}** | | **${tgt(x, "primary")}** | **${tgt(x, "backup")}** | **${x.weighted == null ? "-" : x.weighted}** | **${x.weightedShare == null ? "-" : x.weightedShare}** |`); } }
    // Implied shares (J, water-filled WF 9/23): per month the pool slots (open + held), the pool and the two levels, then per member the target
    // against what the rules ALLOW on the lock-only schedule - a target above the allowed count is an
    // availability shortfall the generator cannot close, not a defect.
    const IT = dg.impliedTargets;
    if (IT && IT.months && Object.values(IT.months).some(I => I && I.members)) {
      L.push(""); L.push("## Implied shares (water-filled primary share, weighted backup share - Prompt 32 step 2; target vs what the rules allow)"); L.push("");
      L.push(`*Pool: ${(IT.pool || []).map(nameOf).join(", ")}. ${md(IT.rule || "")}*`); L.push("");
      for (const m of Object.keys(IT.months).sort()) {
        const I = IT.months[m]; if (!I || !I.members) continue;
        // placeable at target (J fix stage, WF): the open slots the targets ask for; below the open count where a cap
        // clips a member or he already holds more than the level - those days are placed by the soft terms alone
        const pl = I.placeableAtTarget ? ` | placeable at target ${I.placeableAtTarget.primary} P / ${I.placeableAtTarget.backup} B of ${I.primaryOpen} / ${I.backupOpen} open` : "";
        const partial = typeof I.rangeDays === "number" && I.rangeDays < new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate() ? ` | partial month: ${I.rangeDays} day(s) in range, whole-month targets` : "";
        const lvl = (x) => (x == null ? "at caps" : x);
        L.push(I.poolSlots
          ? `### ${m}: primary ${I.poolSlots.primary} pool slots (${I.primaryOpen} open - ${I.reservedForWindows} reserved for windows + ${I.heldByPool ? I.heldByPool.primary : "-"} held) = level ${lvl(I.primaryShare)} each of ${I.poolSize}; backup ${I.poolSlots.backup} pool slots (${I.backupOpen} open + ${I.heldByPool ? I.heldByPool.backup : "-"} held) = level ${lvl(I.backupShare)}${typeof I.weightedShare === "number" ? ` at the primary level; weighted level ${I.weightedShare}${I.makeupRounds ? ` (${I.makeupRounds} makeup round(s))` : ""}` : ""}${pl}${partial}`
          : `### ${m}: pre-9/23 preview (flat share): primary ${I.primaryOpen} open - ${I.reservedForWindows} reserved for windows, share ${I.primaryShare} each of ${I.poolSize}; backup ${I.backupOpen} open, share ${I.backupShare}${pl}${partial}`); L.push("");
        L.push("| Surgeon | Target P | Allowed P | Held P | Clip P | Target B | Allowed B | Held B | Fill clip P / B | W share |"); L.push("|---|---|---|---|---|---|---|---|---|---|");
        for (const s of roster) { const M = I.members[s.id]; if (!M) continue; const v = (x) => (x == null ? "-" : x); const flagP = typeof M.primaryTarget === "number" && M.allowedPrimary + M.lockedHeld.primary < M.primaryTarget ? " (short)" : ""; const flagB = typeof M.backupTarget === "number" && M.allowedBackup + M.lockedHeld.backup < M.backupTarget ? " (short)" : ""; L.push(`| ${s.name} | ${v(M.primaryTarget)} | ${M.allowedPrimary}${flagP} | ${M.lockedHeld.primary} | ${v(M.clipPrimary)} | ${v(M.backupTarget)}${typeof H.backupTargetNote === "function" ? H.backupTargetNote(M.backupOverride) : ""} | ${M.allowedBackup}${flagB} | ${M.lockedHeld.backup} | ${M.fillClip ? M.fillClip.primary + " / " + M.fillClip.backup : "-"} | ${v(M.weightedShare)}${M.makeupPrimary > 0 ? " (+" + M.makeupPrimary + " P makeup)" : ""} |`); }
        L.push("");
      }
    }
  } else if (dg.tallies) {
    L.push("```"); L.push(JSON.stringify(dg.tallies, null, 1).slice(0, 20000)); L.push("```");
  } else {
    const months = {}; for (const d of Object.keys(merged).filter(d => d >= START && d <= END)) { const m = d.slice(0, 7); months[m] = months[m] || {}; const a = merged[d]; if (a.primary) { months[m][a.primary] = months[m][a.primary] || { primary: 0, backup: 0 }; months[m][a.primary].primary++; } if (a.backup) { months[m][a.backup] = months[m][a.backup] || { primary: 0, backup: 0 }; months[m][a.backup].backup++; } }
    L.push("| Month | Surgeon | Primary | Backup | Total |"); L.push("|---|---|---|---|---|");
    for (const m of Object.keys(months).sort()) for (const id of roster.map(r => r.id)) { const t = months[m][id] || { primary: 0, backup: 0 }; L.push(`| ${m} | ${nameOf(id)} | ${t.primary} | ${t.backup} | ${t.primary + t.backup} |`); }
  }
  L.push("");

  // window weeks (Prompt 12 N): one row per window week overlapping the range; the count is a SOFT target
  if (Array.isArray(dg.windowWeeks) && dg.windowWeeks.length) {
    L.push("## Window weeks (soft target; a week off target is a warning, not a violation)"); L.push("");
    L.push("| Surgeon | Week of | Window days | In range | Primary | Backup | Target | Status |"); L.push("|---|---|---|---|---|---|---|---|");
    for (const w of dg.windowWeeks) L.push(`| ${nameOf(w.surgeonId)} | ${w.monday} | ${w.windowDays.join(", ")} | ${w.inRangeWindowDays.length}/${w.windowDays.length} | ${w.primaries} | ${w.backups} | ${w.target == null ? "-" : w.target} | ${w.status} |`);
    L.push("");
  }
  if (Array.isArray(dg.handoffGaps) && dg.handoffGaps.length) {
    L.push(`## Handoff gaps (${dg.handoffGaps.length})`); L.push("");
    L.push("| Day | Surgeon | Next day | Problem |"); L.push("|---|---|---|---|");
    for (const g of dg.handoffGaps) L.push(`| ${g.day} | ${nameOf(g.surgeonId)} | ${g.next} | ${g.problem} |`);
    L.push("");
  }

  // uncovered
  const unc = dg.uncovered || [];
  L.push(`## Open slots (${unc.length})`); L.push("");
  if (!unc.length) L.push("None."); else {
    L.push("| Day | Role | Why nobody is eligible |"); L.push("|---|---|---|");
    for (const u of unc) { const reasons = u.reasons || {}; const txt = Object.keys(reasons).map(id => `${nameOf(id)}: ${(Array.isArray(reasons[id]) ? reasons[id] : [reasons[id]]).join(", ")}`).join("; "); L.push(`| ${u.day} | ${u.role} | ${md(txt)} |`); }
  }
  L.push("");

  // soft penalties grouped by surgeon
  const soft = dg.softPenalties || [];
  L.push(`## Soft penalties incurred (${soft.length}), grouped by surgeon`); L.push("");
  const bySurgeon = {}; for (const p of soft) { (bySurgeon[p.id] = bySurgeon[p.id] || []).push(p); }
  for (const id of Object.keys(bySurgeon).sort()) {
    const list = bySurgeon[id]; const sum = list.reduce((n, p) => n + (Number(p.weight) || 0), 0);
    L.push(`### ${nameOf(id)} - ${list.length} entries, weight ${sum}`); L.push("");
    const byReason = {}; for (const p of list) { const k = p.reason; byReason[k] = byReason[k] || { n: 0, w: 0, days: [] }; byReason[k].n++; byReason[k].w += Number(p.weight) || 0; if (byReason[k].days.length < 8) byReason[k].days.push(`${p.day} ${p.role ? p.role[0].toUpperCase() : ""}`); }
    L.push("| Reason | Count | Weight | Days (first 8) |"); L.push("|---|---|---|---|");
    for (const k of Object.keys(byReason).sort((a, b) => byReason[b].w - byReason[a].w)) L.push(`| ${md(k)} | ${byReason[k].n} | ${byReason[k].w} | ${byReason[k].days.join(", ")} |`);
    L.push("");
  }

  // Prompt 23 (9/30): weekend caps (surgeonRules.<id>.weekendCap, soft) - per month the weekends the cap counts on the merged
  // schedule (a weekend by its Saturday: S = Silvis, E = East); a month over its perMonth is marked. rules.js decides.
  const capRows = [];
  if (typeof R.weekendCapCounts === "function") {
    const months = []; for (let d = START; d <= END; d = new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10)) { const m = d.slice(0, 7); if (!months.includes(m)) months.push(m); }
    for (const s of roster) for (const m of months) { const c = R.weekendCapCounts(ctx, s.id, m, merged); if (c) capRows.push({ id: s.id, month: m, perMonth: c.perMonth, weekends: c.weekends }); }
  }
  if (capRows.length) {
    L.push("## Weekend caps (soft; a weekend counts once, in its Saturday's month)"); L.push("");
    L.push("| Surgeon | Month | Weekends | Cap | Saturdays (S = Silvis, E = East) |"); L.push("|---|---|---|---|---|");
    for (const r of capRows) L.push(`| ${nameOf(r.id)} | ${r.month} | ${r.weekends.length}${r.weekends.length > r.perMonth ? " (over)" : ""} | ${r.perMonth} | ${r.weekends.map(w => w.saturday.slice(5) + " " + (w.silvis ? "S" : "") + (w.east ? "E" : "")).join(", ") || "-"} |`);
    L.push("");
  }

  for (const key of ["holidayUnits", "weekendUnits", "lockViolations", "derivedUnitDays", "derivedVacationYields", "eastConflicts", "eastForecast", "eastUnknownDays", "impliedTargets", "warnings"]) {
    if (dg[key] == null) continue;
    L.push(`## diagnostics.${key}`); L.push(""); L.push("```"); L.push(JSON.stringify(dg[key], null, 1).slice(0, 12000)); L.push("```"); L.push("");
  }

  // ---- October backfill (Prompt 12 T, 9/22): a SECOND generate over --backfill A..B with fillOpenOnly on the same
  // live rows. generate() restores ctx.schedule after every run, so this is independent of the milestone result
  // above. Every held slot of the input (locked or not, externalCover included) is fixed; only the open slots are
  // filled. Per open slot: the placed candidate (or "open" + the generator's per-surgeon reasons) and the
  // alternatives = every active surgeon eligible for that slot on the INPUT schedule (the lock-only base, before any
  // backfill placement), with the sum of the soft weights eligibility reports. Then the backfill's own tally delta.
  let backfill;
  if (BACKFILL_RANGE) {
    const bStart = BACKFILL_RANGE.start, bEnd = BACKFILL_RANGE.end;
    const tb0 = Date.now();
    const bres = G.generate(ctx, bStart, bEnd, { seed: SEED, bestOf: BEST_OF, respectLocks: true, fillOpenOnly: true });
    const tb1 = Date.now();
    const bs = bres.schedule || {}, bd = bres.diagnostics || {};
    const WDN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const weekdayOf = d => WDN[new Date(d + "T00:00:00Z").getUTCDay()];
    const nextDay = d => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
    const bDays = []; for (let d = bStart; d <= bEnd; d = nextDay(d)) bDays.push(d);
    const heldIn = (d, role) => { const e = schedule[d]; return !!(e && (e[role] || (role === "primary" && e.externalCover))); };
    const bUnc = bd.uncovered || [];
    const openRows = [];
    bDays.forEach(d => ["primary", "backup"].forEach(role => {
      if (heldIn(d, role)) return;
      const placed = (bs[d] && bs[d][role]) || null;
      // Alternatives = standalone eligibility on the INPUT schedule (no asBlockMember: a block-only surgeon may still
      // be eligible as part of a whole weekend). The surgeon the backfill itself placed in the OTHER role of the same
      // day is skipped - he cannot hold both roles (review 9/22).
      const otherRoleHolder = bs[d] && bs[d][role === "primary" ? "backup" : "primary"];
      const alternatives = (ctx.activeIds || roster.map(r => r.id)).map(id => { if (id === otherRoleHolder) return null; const r = R.eligibility(ctx, d, role, id); return r.ok ? { id, name: nameOf(id), soft: (r.soft || []).reduce((n, x) => n + (Number(x.weight) || 0), 0) } : null; }).filter(Boolean);
      const u = bUnc.find(x => x.day === d && x.role === role);
      const reasons = u ? Object.keys(u.reasons || {}).map(id => nameOf(id) + ": " + [].concat(u.reasons[id]).join(", ")).join("; ") : "";
      openRows.push({ day: d, weekday: weekdayOf(d), role, placed, placedName: placed ? nameOf(placed) : "open", alternatives, reasons });
    }));
    const talliesDelta = {};
    roster.forEach(r => { talliesDelta[r.id] = { primary: 0, backup: 0, days: [] }; });
    bDays.forEach(d => ["primary", "backup"].forEach(role => { const id = bs[d] && bs[d][role]; if (id && !heldIn(d, role) && talliesDelta[id]) { talliesDelta[id][role]++; talliesDelta[id].days.push(d + " " + role[0].toUpperCase()); } }));
    backfill = { range: { start: bStart, end: bEnd }, schedule: bs, diagnostics: bd, openSlots: openRows, talliesDelta, generateMs: tb1 - tb0 };
    const nFilled = openRows.filter(r => r.placed).length;
    L.push(`## October backfill (fill-open-only, ${bStart}..${bEnd})`); L.push("");
    L.push(`*A second generate() over the same LIVE rows with fillOpenOnly (independent of the milestone result above): every held slot - locked or not - is fixed and never rewritten; only the open slots are filled. Alternatives are standalone eligibility on the lock-only input (a block-only surgeon may still be eligible as part of a whole weekend; the backfill's own same-day other-role placement is excluded). seed ${SEED}, bestOf ${BEST_OF}, candidates tried ${bd.candidatesTried != null ? bd.candidatesTried : "?"}, generate() ${tb1 - tb0} ms; diagnostics.mode ${bd.mode}; fixed slots ${bd.fixedSlots}; open slots of the input ${openRows.length}: ${nFilled} filled, ${openRows.length - nFilled} still open. Nothing is published by this script.*`); L.push("");
    L.push("| Day | Weekday | Role | Placed | Alternatives (standalone eligibility on the input schedule; soft weight) | Why open (per surgeon) |"); L.push("|---|---|---|---|---|---|");
    openRows.forEach(r => L.push(`| ${r.day} | ${r.weekday} | ${r.role} | ${r.placed ? "**" + r.placedName + "**" : "open"} | ${md(r.alternatives.map(a => a.name + (a.soft ? " (" + a.soft + ")" : "")).join(", ") || "-")} | ${md(r.reasons)} |`));
    L.push("");
    L.push("### Backfill tally delta (days added by the backfill only)"); L.push("");
    L.push("| Surgeon | +Primary | +Backup | Days |"); L.push("|---|---|---|---|");
    roster.forEach(r => { const t = talliesDelta[r.id]; if (!t || (!t.primary && !t.backup)) return; L.push(`| ${r.name} | ${t.primary} | ${t.backup} | ${t.days.join(", ")} |`); });
    L.push("");
    for (const key of ["fixedViolations", "lockViolations", "eastConflicts", "derivedYields", "warnings"]) {
      if (bd[key] == null || (Array.isArray(bd[key]) && !bd[key].length)) continue;
      L.push(`### backfill diagnostics.${key}`); L.push(""); L.push("```"); L.push(JSON.stringify(bd[key], null, 1).slice(0, 8000)); L.push("```"); L.push("");
    }
  }

  fs.writeFileSync(OUT, L.join("\n"), "utf8");
  const jsonOut = OUT.replace(/\.md$/, ".json");
  fs.writeFileSync(jsonOut, JSON.stringify({ start: START, end: END, seed: SEED, bestOf: BEST_OF, generatedAt: new Date().toISOString(), rulesToday: ctx.today || null, eastLists: { mode: ARGS.eastLists, note: eastListsNote }, rulesOverride: overrideApplied.length ? { file: ARGS.rulesOverride, keys: overrideApplied } : null, weekendCaps: capRows, schedule: sched, diagnostics: dg, backfill, signedIn: SIGNED_IN ? { file: path.basename(SIGNED_IN.file), sha256: SIGNED_IN.sha256, readAt: SIGNED_IN.readAt, counts: SIGNED_IN.counts } : null, fromPlan }, null, 1), "utf8");
  console.log(`report: ${OUT}\njson:   ${jsonOut}\nopen slots: ${unc.length} | soft penalties: ${soft.length} | generate ${t2 - t1} ms` + (backfill ? `\nbackfill ${backfill.range.start}..${backfill.range.end}: ${backfill.openSlots.length} open input slots, ${backfill.openSlots.filter(r => r.placed).length} filled, ${backfill.openSlots.filter(r => !r.placed).length} still open | generate ${backfill.generateMs} ms` : ""));
})().catch(e => { console.error("FAIL:", e && e.stack || e); process.exit(1); });
