#!/usr/bin/env node
// Silvis - Fierce 2027 (Faraz 12/7): what a fill-open-only Generate would do, measured on a snapshot of the live
// rows with in-memory "what if" changes. SIL's harness behind SIL 1929 / 1934 / 1949 (the S1 / S2 numbers), kept so any
// session can re-run it.
//
//   node scripts/fierce-2027/measure-fill.js --snap <anon.json> --scenario <scenario.json>
//        [--signed-in <signed-in.json>] [--repo <a checkout of this repo>] [--out <prefix outside every git checkout>]
//
// --snap       the file scripts/fierce-2027/snapshot-anon.js wrote (the anon-readable rows).
// --signed-in  the signed-in rows (call_offers, call_periods, east_vacation_reviews) as ONE JSON file, read with a sign-in
//              - the SELECT in scripts/publish-preview.js's header; scripts/live-ctx.js readSignedIn. Private: it never
//              enters a git checkout. Without it the rules context is rules only, as publish-preview reads it.
// --repo       the code to measure (default: this checkout) - e.g. a second checkout with a change in it.
// --out        writes <prefix>.json (the summary and the run's schedule); refused inside any git checkout (this one or
//              another - DAV 2103 (b)), since with --signed-in the result carries reasons read from offers and reviews,
//              and refused when <prefix>.json is one of the inputs (the scenario, the snapshot, the signed-in file) - on
//              12/7 an --out named like its scenario wrote over it.
//
// A scenario is JSON (scripts/fierce-2027/scenarios/):
//   { name, today, start, end, seed?, bestOf?, fillOpenOnly? (default true),
//     release?: true + releaseId: <roster id>   - that surgeon's slots in start..end come open first (his locks too);
//                                                 every other held slot stays fixed (fill-open-only)
//     relabelFrom?: 'YYYY-MM-DD'                - SEC 1936 route A': Davenport's relabel laid over the cached rows in
//                                                 memory: the East week lists lose their Mondays from that day, and the
//                                                 published weeks from it lose isBackup / isFierceBackup
//     roster?: { <id>: { key: value | null } }, surgeonRules?: { <id>: { key: value | null } },
//     groupRules?: { key: value | null }        - in-memory overrides (null deletes the key)
//     listedWeeks?: null | { eastPrimary, eastBackup } - passed to live-ctx (null = no lists) }
// It prints the open slots with every surgeon's reasons, any other held slot that moved (must be none), the hard and lock
// violations, the days over the soft monthly limit, per-surgeon primary / backup counts by month before and after, the
// longest runs, and a warnings sample. It never writes to the database: everything runs in memory.
// Names come from the snapshot's roster; no name is written in this code.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const ROLES = ["primary", "backup"];

function usage() {
  console.log("usage: node scripts/fierce-2027/measure-fill.js --snap <anon.json> --scenario <scenario.json> [--signed-in <file>] [--repo <checkout>] [--out <prefix>]");
  console.log("  A fill-open-only Generate on a snapshot of the live rows, with the scenario's in-memory changes. Read-only.");
}
function parseArgs(argv) {
  const a = { snap: null, scenario: null, signedIn: null, repo: ROOT, out: null };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "-h" || t === "--help") return { help: true };
    else if (t === "--snap") a.snap = argv[++i];
    else if (t === "--scenario") a.scenario = argv[++i];
    else if (t === "--signed-in") a.signedIn = argv[++i];
    else if (t === "--repo") a.repo = path.resolve(argv[++i]);
    else if (t === "--out") a.out = argv[++i];
    else return { error: "unknown argument: " + t };
  }
  if (!a.snap || !a.scenario) return { error: "--snap and --scenario are required" };
  return a;
}
// Inside THIS checkout, or inside ANY git checkout (DAV 2103 (b)): walk up from the path's directory for a .git entry (a
// directory in a clone, a file in a worktree). The same function sits in each of the three tools.
function insideCheckout(p) {
  const abs = path.resolve(p);
  const rel = path.relative(ROOT, abs);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return true;
  for (let dir = path.dirname(abs); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".git"))) return true;
    if (path.dirname(dir) === dir) return false;
  }
}
// The output file is one of the inputs (it would be written over): compared as resolved paths.
function outIsInput(out, inputs) {
  const o = path.resolve(out + ".json");
  return inputs.filter(Boolean).some((p) => path.resolve(p) === o);
}
// One over-the-soft-limit day as printed: rules.js overSoftLimitDays' entry { day, id, month, count, limit }.
function overSoftText(x, names) { return x.day + " " + ((names && names[x.id]) || x.id) + " " + x.count + " (limit " + x.limit + ")"; }
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
function addDays(s, k) { const t = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) + k * 86400000; return new Date(t).toISOString().slice(0, 10); }
function wdName(d) { return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d + "T12:00:00Z").getUTCDay()]; }
function applyKeys(obj, over) { Object.keys(over || {}).forEach((k) => { if (over[k] === null) delete obj[k]; else obj[k] = over[k]; }); }

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return 0; }
  if (args.error) { console.error(args.error); usage(); return 1; }
  if (args.out && insideCheckout(args.out)) { console.error("refused: --out " + args.out + " lies inside a git checkout - results are written outside every repo"); return 1; }
  if (args.out && outIsInput(args.out, [args.scenario, args.snap, args.signedIn])) { console.error("refused: --out " + args.out + " would write " + args.out + ".json over an input (the scenario, the snapshot or the signed-in file) - pick another prefix"); return 1; }
  const SC = JSON.parse(fs.readFileSync(args.scenario, "utf8"));
  if (!isDay(SC.today) || !isDay(SC.start) || !isDay(SC.end) || SC.start > SC.end) { console.error("scenario: today, start and end must be days 'YYYY-MM-DD', start not after end"); return 1; }
  if (SC.release && typeof SC.releaseId !== "string") { console.error("scenario: release needs releaseId (a roster id)"); return 1; }
  if (SC.relabelFrom !== undefined && !isDay(SC.relabelFrom)) { console.error("scenario: relabelFrom must be a day 'YYYY-MM-DD'"); return 1; }
  const H = require(path.join(args.repo, "helpers.js"));
  const R = require(path.join(args.repo, "rules.js"));
  const G = require(path.join(args.repo, "generator.js"));
  const LC = require(path.join(args.repo, "scripts", "live-ctx.js"));
  const snap = JSON.parse(fs.readFileSync(args.snap, "utf8"));
  const SI = args.signedIn ? LC.readSignedIn(args.signedIn) : null;
  const START = SC.start, END = SC.end;
  const inRange = (d) => d >= START && d <= END;

  const blob = JSON.parse(JSON.stringify(snap.blob[0].data));
  blob.roster = blob.roster.map((r) => { const c = Object.assign({}, r); applyKeys(c, (SC.roster || {})[r.id]); return c; });
  Object.keys(SC.surgeonRules || {}).forEach((id) => { blob.surgeonRules[id] = Object.assign({}, blob.surgeonRules[id]); applyKeys(blob.surgeonRules[id], SC.surgeonRules[id]); });
  if (SC.groupRules) { blob.groupRules = Object.assign({}, blob.groupRules); applyKeys(blob.groupRules, SC.groupRules); }
  const NAMES = {}; blob.roster.forEach((r) => { NAMES[r.id] = r.name || r.id; });
  const IDS = blob.roster.filter((r) => r && r.id && r.active !== false && r.type !== "external").map((r) => r.id);
  const months = []; for (let d = START; d <= END; d = addDays(d, 1)) { const m = d.slice(0, 7); if (months.indexOf(m) < 0) months.push(m); }

  const schedule = {};
  snap.dayRows.forEach((row) => { schedule[row.day] = H.dayRowToAssignment(row); });
  const before = JSON.parse(JSON.stringify(schedule));
  const released = [];
  if (SC.release) {
    for (let d = START; d <= END; d = addDays(d, 1)) {
      const e = schedule[d]; if (!e) continue;
      ROLES.forEach((role) => { if (e[role] === SC.releaseId) { released.push({ day: d, role, locked: !!e[role + "Locked"], source: e.source }); e[role] = null; e[role + "Locked"] = false; } });
    }
  }
  let feedRows = snap.feedRows;
  if (SC.relabelFrom) {
    feedRows = feedRows.map((r) => {
      const d = Object.assign({}, r.data || {});
      if (d.eastLists) d.eastLists = Object.assign({}, d.eastLists, { eastPrimary: (d.eastLists.eastPrimary || []).filter((m) => m < SC.relabelFrom), eastBackup: (d.eastLists.eastBackup || []).filter((m) => m < SC.relabelFrom) });
      if (r.week_monday >= SC.relabelFrom) { d.isBackup = false; d.isFierceBackup = false; }
      return Object.assign({}, r, { data: d });
    });
  }
  const ctxOpts = { schedule, rangeStart: START, rangeEnd: END, today: SC.today, heldSchedule: JSON.parse(JSON.stringify(before)) };
  if (SI) ctxOpts.signedIn = SI;
  if (SC.listedWeeks !== undefined) ctxOpts.listedWeeks = SC.listedWeeks;
  const built = await LC.buildCtxInputs({ blob, dayRows: snap.dayRows, timeOffRows: snap.timeOffRows, availabilityRows: snap.availabilityRows, feedRows, forecastRows: snap.forecastRows, overrideRows: snap.overrideRows }, ctxOpts);
  const ctx = R.buildContext(built.input);
  const derivedInRange = Object.keys(ctx.derivedByDay).filter(inRange).map((d) => d + ":" + JSON.stringify(ctx.derivedByDay[d]));
  const t0 = Date.now();
  const res = G.generate(ctx, START, END, { seed: SC.seed || 7, bestOf: SC.bestOf || 200, respectLocks: true, fillOpenOnly: SC.fillOpenOnly !== false });
  const ms = Date.now() - t0;
  const dg = res.diagnostics;
  const after = Object.assign({}, schedule, res.schedule);

  function tally(map) {
    const t = {};
    IDS.forEach((id) => { t[id] = {}; months.forEach((m) => { t[id][m] = { p: 0, b: 0, wk: 0 }; }); });
    Object.keys(map).forEach((d) => {
      if (!inRange(d)) return;
      const e = map[d], m = d.slice(0, 7), wd = new Date(d + "T12:00:00Z").getUTCDay();
      ROLES.forEach((role) => { const id = e[role]; if (!id || !t[id]) return; t[id][m][role === "primary" ? "p" : "b"]++; if (wd === 5 || wd === 6 || wd === 0) t[id][m].wk++; });
    });
    return t;
  }
  const open = [];
  for (let d = START; d <= END; d = addDays(d, 1)) { const e = after[d]; ROLES.forEach((role) => { if (!e || (!e[role] && !(role === "primary" && e.externalCover))) open.push(d + " " + wdName(d) + " " + role); }); }
  const moved = [];
  for (let d = START; d <= END; d = addDays(d, 1)) {
    const b = before[d] || {}, a = after[d] || {};
    ROLES.forEach((role) => { const wasReleased = released.some((x) => x.day === d && x.role === role); if (!wasReleased && b[role] && b[role] !== a[role]) moved.push(d + " " + role + " " + b[role] + "->" + a[role]); });
  }
  function longestRun(map, id, anyRole) {
    let best = 0, cur = 0;
    for (let d = addDays(START, -10); d <= addDays(END, 10); d = addDays(d, 1)) {
      const e = map[d] || {}; const on = e.primary === id || (anyRole && e.backup === id);
      cur = on ? cur + 1 : 0; if (cur > best && (inRange(d) || inRange(addDays(d, -cur + 1)))) best = cur;
    }
    return best;
  }
  const summary = {
    name: SC.name || path.basename(args.scenario), repo: args.repo, today: SC.today, start: START, end: END, seed: SC.seed || 7, bestOf: SC.bestOf || 200, ms,
    signedIn: SI ? { sha256: SI.sha256, readAt: SI.readAt } : null, snapReadAt: snap.readAt,
    released: released.length, releasedLocked: released.filter((x) => x.locked).length,
    openAfter: open, openCount: { primary: open.filter((x) => x.endsWith("primary")).length, backup: open.filter((x) => x.endsWith("backup")).length },
    movedOtherHeld: moved, derivedInRange: derivedInRange.length, derivedSample: derivedInRange.slice(0, 6),
    poolIds: dg.impliedTargets && dg.impliedTargets.pool,
    hardViolations: dg.hardViolations.length, lockViolations: (dg.lockViolations || []).length,
    lockViolationSample: (dg.lockViolations || []).slice(0, 5).map((x) => x.day + " " + x.role + " " + x.id + " " + (x.reasons || []).join(",")),
    lockViolationList: (dg.lockViolations || []).map((x) => x.day + " " + x.role + " " + x.id + " " + (x.reasons || []).join(",")),
    softByReason: dg.softByReason,
    overSoftLimit: (dg.overSoftLimit || []).map((x) => overSoftText(x, NAMES)),
    uncovered: (dg.uncovered || []).map((u) => ({ slot: u.day + " " + wdName(u.day) + " " + u.role, why: Object.keys(u.reasons).map((id) => (NAMES[id] || id) + ":" + u.reasons[id].slice(0, 3).join("+")).join("; ") })),
    before: tally(before), after: tally(after),
    runs: Object.fromEntries(IDS.map((id) => [NAMES[id], { primary: longestRun(after, id, false), any: longestRun(after, id, true) }])),
    tueThuPrimaries: Object.fromEntries(IDS.map((id) => [NAMES[id], Object.keys(after).filter((d) => inRange(d) && after[d].primary === id && [2, 4].includes(new Date(d + "T12:00:00Z").getUTCDay())).length])),
    filled: released.map((x) => ({ day: x.day, role: x.role, to: (after[x.day] || {})[x.role] || null })),
    warningsCount: (dg.warnings || []).length,
    warningsSample: (dg.warnings || []).filter((w) => !/handoff/.test(w)).slice(0, 12)
  };
  if (args.out) fs.writeFileSync(args.out + ".json", JSON.stringify({ summary, schedule: res.schedule }, null, 1));
  const L = [];
  L.push("=== " + summary.name + " - today " + summary.today + ", " + START + " .. " + END + ", seed " + summary.seed + " bestOf " + summary.bestOf + " (" + ms + " ms); snapshot " + snap.readAt + (SI ? "; signed-in " + SI.readAt : "; rules only (no --signed-in)"));
  L.push("released " + summary.released + " (" + summary.releasedLocked + " locked); derived days in range " + summary.derivedInRange + (summary.derivedSample.length ? " e.g. " + summary.derivedSample.join(" ") : "") + "; pool " + JSON.stringify(summary.poolIds));
  L.push("OPEN after: P " + summary.openCount.primary + " / B " + summary.openCount.backup + (open.length ? " -> " + open.join(" | ") : ""));
  L.push("other held slots moved: " + moved.length + (moved.length ? " " + moved.slice(0, 5).join(" | ") : ""));
  L.push("hard violations " + summary.hardViolations + ", lock violations " + summary.lockViolations + (summary.lockViolationSample.length ? " e.g. " + summary.lockViolationSample.join(" | ") : ""));
  L.push("over the soft monthly limit: " + (summary.overSoftLimit.join(", ") || "none"));
  L.push("Tue / Thu primaries: " + Object.keys(summary.tueThuPrimaries).map((n) => n + " " + summary.tueThuPrimaries[n]).join(", "));
  L.push("longest runs (primary / any role): " + Object.keys(summary.runs).map((n) => n + " " + summary.runs[n].primary + "/" + summary.runs[n].any).join(", "));
  L.push("soft by reason: " + JSON.stringify(summary.softByReason));
  L.push("per surgeon, P/B (weekend days) by month " + months.join(" | ") + "   [before -> after]");
  IDS.forEach((id) => {
    const row = (t) => months.map((m) => t[id][m].p + "/" + t[id][m].b + " (" + t[id][m].wk + ")").join(" | ");
    const tot = (t) => { const p = months.reduce((s, m) => s + t[id][m].p, 0), b = months.reduce((s, m) => s + t[id][m].b, 0); return p + "/" + b + " w" + (p + b / 2); };
    L.push("  " + String(NAMES[id]).padEnd(9) + " before " + row(summary.before) + "  = " + tot(summary.before));
    L.push("  " + "".padEnd(9) + " after  " + row(summary.after) + "  = " + tot(summary.after));
  });
  if (summary.uncovered.length) { L.push("open slots, why each surgeon could not take it:"); summary.uncovered.forEach((u) => L.push("  " + u.slot + ": " + u.why)); }
  if (summary.warningsSample.length) L.push("warnings (sample): " + summary.warningsSample.join(" || ").slice(0, 1500));
  console.log(L.join("\n"));
  return 0;
}

if (require.main === module) main().then((c) => { process.exitCode = c; }).catch((e) => { console.error("FAIL " + (e && e.stack || e)); process.exitCode = 1; });
module.exports = { parseArgs, insideCheckout, outIsInput, overSoftText };
