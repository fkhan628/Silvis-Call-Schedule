// Silvis - publish-preview tests (Prompt 12 PUB, 2026-09-23 overnight).
// Drives the PURE plan / preflight / SQL functions of scripts/publish-preview.js
// against SYNTHETIC live rows (test/fixtures/publish-synthetic-2026-10.json)
// and a synthetic rules ctx built from docs/silvis-seed.json. No network, no
// database, no file written outside the scratch of this process.
// Plain Node asserts like the other suites; exits 1 on the first failure and
// prints 'ok <n> assertions' on success. Wired into `npm test` before the
// regression and into .github/workflows/build.yml.
//
// Sections
//   A  buildDesired: both ranges, an overlap that differs aborts, identical is fine
//   B  planPublish on the fixture: locked untouched, open filled, holder changes
//      only for generated / import-unlocked, app-edited (manual/trade/claim)
//      refused and listed, external_cover untouched, unchanged skipped,
//      holder -> OPEN only for a generated holder, no insert for an all-open new day
//   C  aborts: a differing locked holder, primary == backup, a preview primary
//      over an external cover
//   D  row shape: source / lock / note / external_cover semantics mirror the app
//   E  SQL pins: snapshot first + 'generate_publish', CAS WHERE version, the
//      RAISE guard, the audit row, no notifications table, no mail
//   F  preflight on a synthetic ctx: a hard violation is caught; a clean final passes
//   G  idempotence: planning against the post-apply state yields zero rows
//   H  the real preview file: shape, no overlap, preview checks pass
//   P43 (12/3) the day cover: on a live day that has one the tool never moves the primary and never writes the cover
//      as the backup (refused and listed, forced or not), a backup change beside the standing primary keeps the cover
//      (plan.final carries it), and no statement names the three day_cover columns
//   P41 (11/30) one rules context for both tools (scripts/live-ctx.js, keys = the app's ctxInputs), the East
//      vacation ranges in the preflight, the signed-in file (fails closed), --authorised, --allow-open, the plan conversion;
//      the 11/30 review round: the app's East id resolve and derived weeks, the open slots as written, the dry run that
//      raises, the conversion end to end (P41-H: locks judged, one release at a time, the result judged again, soft terms
//      and over-7 read against the live rows), the private files (P41-I); every spawned tool runs under a no-network,
//      no-child-process preload; the re-review round: the locks judged on the RESULT (P41-H 9), the publish gate keeps a
//      --from-plan preview's lock conflicts only as far as the conversion did (P41-J), PUBLISH_REFUSED, the junction
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const REPO = path.join(__dirname, "..");
const t0 = Date.now();
let n = 0;
function ok(cond, msg) { n++; assert.ok(cond, msg); }
function eq(a, b, msg) { n++; assert.deepStrictEqual(a, b, msg); }
function step(name) { console.log("- " + name); }
function clone(v) { return JSON.parse(JSON.stringify(v)); }

const PUB = require(path.join(REPO, "scripts", "publish-preview.js"));
const R = require(path.join(REPO, "rules.js"));
const SA = require(path.join(__dirname, "seed-adapter.js"));
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "publish-synthetic-2026-10.json"), "utf8"));
const seed = JSON.parse(fs.readFileSync(path.join(REPO, "docs", "silvis-seed.json"), "utf8"));
const nameOf = (id) => { const r = FX.roster.find(x => x.id === id); return r ? r.name : (id == null ? "OPEN" : id); };
const TAG = PUB.TAG;

/* ------------------------------------------------------------------ A */
step("A: buildDesired - both ranges, overlap rules");
{
  const d = PUB.buildDesired(FX.preview);
  eq(d.days.length, 14, "7 backfill + 7 milestone days");
  eq(d.days[0], "2026-10-05"); eq(d.days[13], "2026-10-18");
  eq(d.conflicts, [], "no overlap in the fixture");
  eq(d.desired["2026-10-05"].range, "backfill"); eq(d.desired["2026-10-12"].range, "milestone");
  eq(d.ranges.map(r => r.name + ":" + r.start + ".." + r.end), ["backfill:2026-10-05..2026-10-11", "milestone:2026-10-12..2026-10-18"]);
  // identical overlap: the milestone row wins silently
  const p2 = clone(FX.preview);
  p2.backfill.schedule["2026-10-12"] = clone(p2.schedule["2026-10-12"]);
  p2.backfill.range.end = "2026-10-12";
  const d2 = PUB.buildDesired(p2);
  eq(d2.conflicts, [], "identical overlap is not a conflict");
  eq(d2.desired["2026-10-12"].range, "milestone", "the milestone row is taken");
  // differing overlap: listed, and planPublish aborts on it
  const p3 = clone(p2);
  p3.backfill.schedule["2026-10-12"].backup = "s5";
  const d3 = PUB.buildDesired(p3);
  eq(d3.conflicts.map(c => c.day), ["2026-10-12"], "a differing overlap day is listed");
  const plan3 = PUB.planPublish(p3, FX.live);
  ok(!plan3.ok && plan3.aborts.some(a => /overlap/.test(a) && /2026-10-12/.test(a)), "planPublish aborts on a differing overlap: " + JSON.stringify(plan3.aborts));
  eq(plan3.rows, [], "an aborted plan carries no rows");
}

/* ------------------------------------------------------------------ B */
step("B: planPublish on the fixture");
const plan = PUB.planPublish(FX.preview, FX.live);
{
  ok(plan.ok, "the fixture plan is not aborted: " + JSON.stringify(plan.aborts));
  eq(plan.aborts, []);
  const byDay = {}; plan.rows.forEach(r => { byDay[r.day] = r; });
  // locked roles untouched
  ok(!byDay["2026-10-06"], "10/6 (both locked, identical) is not written");
  ok(plan.skipped.includes("2026-10-06"), "10/6 is listed as unchanged");
  // open filled on a locked-primary import day -> update with CAS on the seen version
  ok(byDay["2026-10-05"] && byDay["2026-10-05"].action === "update", "10/5: update");
  eq(byDay["2026-10-05"].seenVersion, 1);
  eq(byDay["2026-10-05"].changes, [{ day: "2026-10-05", role: "backup", from: null, to: "s5" }], "10/5 B OPEN -> Fierce");
  eq(byDay["2026-10-05"].row.primary_id, "s3", "the locked primary holder is kept");
  eq(byDay["2026-10-05"].row.primary_locked, true, "the lock is kept");
  eq(byDay["2026-10-05"].row.backup_locked, false, "the generated backup is unlocked");
  // holder -> holder on an import-unlocked slot is a change
  eq(byDay["2026-10-07"].changes, [{ day: "2026-10-07", role: "backup", from: "s1", to: "s2" }], "10/7 B Khan -> Burchett (import, unlocked)");
  eq(byDay["2026-10-07"].row.primary_id, "s4");
  // app-edited (manual) slot: refused, the day skipped, the run continues
  ok(!byDay["2026-10-08"], "10/8 (manual primary would change) is not written");
  const r8 = plan.refused.filter(x => x.day === "2026-10-08");
  eq(r8.map(x => x.role + ":" + x.from + "->" + x.to + ":" + x.liveSource), ["primary:s2->s3:manual"], "10/8 refusal lists the manual slot");
  // trade
  ok(!byDay["2026-10-17"], "10/17 (trade primary would change) is not written");
  eq(plan.refused.filter(x => x.day === "2026-10-17").map(x => x.liveSource), ["trade"]);
  // claim holder unchanged, open backup filled: allowed, source preserved
  ok(byDay["2026-10-18"] && byDay["2026-10-18"].action === "update", "10/18: the claim holder stays, the open backup is filled");
  eq(byDay["2026-10-18"].changes, [{ day: "2026-10-18", role: "backup", from: null, to: "s3" }]);
  eq(byDay["2026-10-18"].row.source, "claim", "an app source is preserved when its held slot is untouched");
  eq(byDay["2026-10-18"].row.primary_id, "s6");
  // external cover untouched
  ok(!byDay["2026-10-09"], "10/9 (external cover, locked backup, identical) is not written");
  ok(plan.skipped.includes("2026-10-09"));
  // holder -> OPEN allowed for a generated holder when the preview left it open
  eq(byDay["2026-10-10"].changes, [{ day: "2026-10-10", role: "primary", from: "s2", to: null }], "10/10 P Burchett -> OPEN (generated, preview open)");
  eq(byDay["2026-10-10"].row.primary_id, null); eq(byDay["2026-10-10"].row.backup_id, "s1");
  eq(byDay["2026-10-10"].seenVersion, 4);
  // holder -> OPEN refused for an import holder (never cleared), the whole day skipped
  ok(!byDay["2026-10-11"], "10/11 (import primary -> OPEN) is not written");
  const r11 = plan.refused.filter(x => x.day === "2026-10-11");
  eq(r11.map(x => x.role + ":" + x.from + "->" + x.to), ["primary:s2->null"], "10/11 refusal names the cleared import holder");
  ok(/never cleared|import/.test(r11[0].reason), "reason wording: " + r11[0].reason);
  // new day with holders -> insert v1
  eq(byDay["2026-10-12"].action, "insert"); eq(byDay["2026-10-12"].seenVersion, null);
  eq(byDay["2026-10-12"].changes.map(c => c.role + ":" + c.to), ["primary:s1", "backup:s4"]);
  // new day with both open -> no insert, listed open
  ok(!byDay["2026-10-13"], "10/13 (both open, no live row) is not inserted");
  eq(plan.noInsert, ["2026-10-13"]);
  ok(plan.openSlots.some(o => o.day === "2026-10-13" && o.role === "primary") && plan.openSlots.some(o => o.day === "2026-10-13" && o.role === "backup"), "10/13 both roles listed open");
  // milestone locked-primary import day, open backup filled
  eq(byDay["2026-10-14"].changes, [{ day: "2026-10-14", role: "backup", from: null, to: "s6" }]);
  // plain inserts
  eq(byDay["2026-10-15"].action, "insert"); eq(byDay["2026-10-16"].action, "insert");
  // totals
  eq(plan.rows.map(r => r.day), ["2026-10-05", "2026-10-07", "2026-10-10", "2026-10-12", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-18"], "the written days");
  eq(plan.rows.filter(r => r.action === "insert").length, 3);
  eq(plan.rows.filter(r => r.action === "update").length, 5);
  eq(plan.refused.length, 3, "three refused slots (10/8 manual, 10/11 import->OPEN, 10/17 trade)");
  eq(plan.skipped.sort(), ["2026-10-06", "2026-10-09"], "unchanged days");
  // open slots of the FINAL state: 10/10 P (cleared), 10/11 B (the day was skipped, its P keeps Burchett), 10/13 both, 10/8 B (skipped day)
  const open = plan.openSlots.map(o => o.day + " " + o.role).sort();
  eq(open, ["2026-10-08 backup", "2026-10-10 primary", "2026-10-11 backup", "2026-10-13 backup", "2026-10-13 primary"], "final open slots");
  // per-month counts
  eq(plan.byMonth["2026-10"], { insert: 3, update: 5, skip: 2, refused: 3, noInsert: 1, changes: plan.changes.length }, "October counts");
  eq(plan.changes.length, 11, "11 slot changes written (10/5 B, 10/7 B, 10/10 P, 10/12 P+B, 10/14 B, 10/15 P+B, 10/16 P+B, 10/18 B)");
  // final map = live overlaid with the plan
  eq(plan.final["2026-10-08"].primary, "s2", "a refused day keeps its live row in the final map");
  eq(plan.final["2026-10-12"].backup, "s4");
  ok(!plan.final["2026-10-13"], "no row for the all-open new day");
  // --force-app-edited (not used tonight): the refused slots become changes
  const forced = PUB.planPublish(FX.preview, FX.live, { forceAppEdited: true });
  ok(forced.ok && forced.rows.some(r => r.day === "2026-10-08") && forced.rows.some(r => r.day === "2026-10-17"), "forceAppEdited writes the app-edited days");
  eq(forced.refused.map(r => r.day), ["2026-10-11"], "under force only the import-holder clear stays refused");
  ok(!forced.rows.some(r => r.day === "2026-10-11"), "forceAppEdited still never clears an import holder");
}

/* ------------------------------------------------------------------ C */
step("C: aborts");
{
  const live = clone(FX.live);
  live.find(r => r.day === "2026-10-06").backup_id = "s4";   // locked backup differs from the preview's s2
  const p = PUB.planPublish(FX.preview, live);
  ok(!p.ok && p.aborts.some(a => /locked role differs/.test(a) && /2026-10-06/.test(a) && /backup/.test(a)), "a differing locked holder aborts: " + JSON.stringify(p.aborts));
  eq(p.rows, []);
  const pv = clone(FX.preview);
  pv.schedule["2026-10-15"].backup = "s2";                    // primary == backup
  const p2 = PUB.planPublish(pv, FX.live);
  ok(!p2.ok && p2.aborts.some(a => /distinct/.test(a) && /2026-10-15/.test(a)), "primary == backup aborts: " + JSON.stringify(p2.aborts));
  const pv3 = clone(FX.preview);
  pv3.backfill.schedule["2026-10-09"].primary = "s2";          // a primary over an external cover
  const p3 = PUB.planPublish(pv3, FX.live);
  ok(!p3.ok && p3.aborts.some(a => /external/.test(a) && /2026-10-09/.test(a)), "a preview primary over an external cover aborts: " + JSON.stringify(p3.aborts));
  // a live day the preview does not carry inside a range is a warning, never a write
  const live2 = clone(FX.live);
  live2.push({ day: "2026-10-13", primary_id: "s2", backup_id: null, primary_locked: false, backup_locked: false, source: "manual", external_cover: null, note: null, version: 1, updated_by: "s1" });
  const pv4 = clone(FX.preview); delete pv4.schedule["2026-10-13"];
  const p4 = PUB.planPublish(pv4, live2);
  ok(p4.ok && !p4.rows.some(r => r.day === "2026-10-13") && p4.warnings.some(w => /2026-10-13/.test(w)), "a range day missing from the preview is warned about and left alone");
  // wipe guard (helpers.scheduleWipeCheck, the app's accidental-wipe safeguard): a preview that empties
  // more than half of the populated primaries aborts even though every single clear is allowed (generated holders)
  const wipeLive = ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"].map((d, i) =>
    ({ day: d, primary_id: "s" + (1 + (i % 6)), backup_id: "s" + (1 + ((i + 1) % 6)), primary_locked: false, backup_locked: false, source: "generated", external_cover: null, note: null, version: 1, updated_by: "s1" }));
  const wipePreview = { start: "2026-10-12", end: "2026-10-18", seed: 1, bestOf: 1, generatedAt: "x", schedule: {}, diagnostics: { hardViolations: [], uncovered: [], lockViolations: [] } };
  wipeLive.forEach(r => { wipePreview.schedule[r.day] = { primary: null, backup: null, primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null }; });
  const pw = PUB.planPublish(wipePreview, wipeLive);
  ok(!pw.ok && pw.aborts.some(a => /wipe guard/.test(a) && /7 of 7/.test(a)), "emptying every generated primary trips the wipe guard: " + JSON.stringify(pw.aborts));
  eq(pw.rows, [], "the wipe abort carries no rows");
  // clearing a minority is still allowed (one day of seven)
  const pw2 = clone(wipePreview);
  wipeLive.slice(1).forEach(r => { pw2.schedule[r.day] = { primary: r.primary_id, backup: r.backup_id, primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null }; });
  const pw2plan = PUB.planPublish(pw2, wipeLive);
  ok(pw2plan.ok && pw2plan.rows.length === 1 && pw2plan.changes.length === 2, "clearing one generated day of seven is a plain change: " + JSON.stringify(pw2plan.aborts));
}

/* ------------------------------------------------------------------ D */
step("D: row shape mirrors the app's Accept & Publish");
{
  const byDay = {}; plan.rows.forEach(r => { byDay[r.day] = r; });
  const keys = Object.keys(byDay["2026-10-05"].row);
  eq(keys, ["day", "primary_id", "backup_id", "primary_locked", "backup_locked", "source", "external_cover", "note"], "helpers.assignmentToDayRow key order (version / updated_by are write-time facts)");
  // source: the preview entry's source (generator.js genSeedLocks: a day with a fixed slot keeps the row's source, else 'generated')
  eq(byDay["2026-10-05"].row.source, "import", "mixed day (locked import P + generated B) keeps 'import'");
  eq(byDay["2026-10-12"].row.source, "generated", "a new fully generated day is 'generated'");
  eq(byDay["2026-10-10"].row.source, "generated");
  // note: the live note is never overwritten; a new generated day gets null
  eq(byDay["2026-10-05"].row.note, "seed: synthetic-panel");
  eq(byDay["2026-10-12"].row.note, null);
  const pvN = clone(FX.preview); pvN.backfill.schedule["2026-10-05"].note = "something else";
  const pN = PUB.planPublish(pvN, FX.live);
  eq(pN.rows.find(r => r.day === "2026-10-05").row.note, "seed: synthetic-panel", "a differing preview note never replaces the live note");
  ok(pN.warnings.some(w => /note/.test(w) && /2026-10-05/.test(w)), "...and is warned about");
  // external_cover: live value kept, never set on a new day
  eq(byDay["2026-10-12"].row.external_cover, null);
  const liveX = clone(FX.live); liveX.find(r => r.day === "2026-10-05").external_cover = null;
  // locks: live lock kept; a derived-week lock from the preview comes out locked (as suMergePreview + genSnapshot write it)
  const pvL = clone(FX.preview); pvL.schedule["2026-10-15"].backupLocked = true; pvL.schedule["2026-10-15"].source = "east-derived";
  const pL = PUB.planPublish(pvL, FX.live);
  const r15 = pL.rows.find(r => r.day === "2026-10-15").row;
  eq([r15.primary_locked, r15.backup_locked, r15.source], [false, true, "east-derived"], "a derived lock is written locked, source east-derived");
  // a live lock can never come out unlocked even if the preview flag is false
  eq(byDay["2026-10-14"].row.primary_locked, true);
  eq(byDay["2026-10-14"].row.primary_id, "s5");
}

/* ------------------------------------------------------------------ E */
step("E: SQL pins");
const sql = PUB.publishSql(plan, FX.preview, { previewFile: "test/fixtures/publish-synthetic-2026-10.json" });
{
  ok(typeof sql === "string" && sql.length > 500, "SQL generated");
  const iSnap = sql.indexOf("insert into public.call_schedule_snapshots");
  const iDays = sql.indexOf("public.schedule_days");
  const iAudit = sql.indexOf("insert into public.audit_log");
  ok(iSnap > 0 && iDays > 0 && iSnap < sql.indexOf("update public.schedule_days") && iSnap < sql.indexOf("insert into public.schedule_days"), "the snapshot is inserted before any schedule_days write");
  ok(/'generate_publish'/.test(sql), "snapshot reason is the app's 'generate_publish'");
  ok(sql.indexOf("'" + TAG + "'") > 0, "the tool tag is a literal");
  ok(/created_by\)[\s\S]*'generate_publish'/.test(sql), "created_by column present in the snapshot insert");
  // the snapshot data shape is the importer's (same six keys since Prompt 14 P5 - config, schedule_days, time_off,
  // availability, call_offers, call_periods - same aggregation)
  const IMP = require(path.join(REPO, "importer.js"));
  const impSql = IMP.importSql(IMP.importPlan(seed, { now: "2026-09-23T06:00:00.000Z" }));
  const shapeLines = (s) => s.split("\n").map(l => l.trim()).filter(l => /^'(config|schedule_days|time_off|availability|call_offers|call_periods)',\s+\(select /.test(l));
  eq(shapeLines(sql), shapeLines(impSql), "snapshot data = the importer's jsonb_build_object shape");
  // CAS per update: WHERE day = X AND version = seen; each guarded by GET DIAGNOSTICS + RAISE
  plan.rows.filter(r => r.action === "update").forEach(r => {
    const re = new RegExp("update public\\.schedule_days[\\s\\S]*?where day = '" + r.day + "' and version = " + r.seenVersion + ";");
    ok(re.test(sql), "CAS update for " + r.day + " on version " + r.seenVersion);
    ok(new RegExp("version\\s*=\\s*version \\+ 1[\\s\\S]*?where day = '" + r.day + "'").test(sql), "version = version + 1 for " + r.day);
  });
  plan.rows.filter(r => r.action === "insert").forEach(r => {
    ok(new RegExp("insert into public\\.schedule_days[^;]*values \\('" + r.day + "'[^;]*, 1, '" + TAG.replace(/[()]/g, "\\$&") + "'\\)\\s*on conflict \\(day\\) do nothing;").test(sql), "insert v1 + on conflict do nothing for " + r.day);
  });
  const guards = (sql.match(/get diagnostics v_n = row_count;/g) || []).length;
  eq(guards, plan.rows.length, "one row_count guard per written day");
  ok((sql.match(/raise exception 'PUBLISH_CAS_MISMATCH/g) || []).length === plan.rows.filter(r => r.action === "update").length, "one CAS raise per update");
  ok((sql.match(/raise exception 'PUBLISH_INSERT_CONFLICT/g) || []).length === plan.rows.filter(r => r.action === "insert").length, "one insert raise per insert");
  ok(/raise exception 'PUBLISH_ABORT: snapshot/.test(sql), "a snapshot failure raises (aborting the whole block)");
  ok(/raise exception 'PUBLISH_ABORT: expected % row/.test(sql) || /PUBLISH_ABORT: schedule_days/.test(sql), "a final row-count mismatch raises");
  ok(/^do \$pub\$/m.test(sql) && /^end \$pub\$;/m.test(sql), "one DO block with a tagged quote: every write and guard is atomic");
  eq((sql.match(/\$pub\$/g) || []).length, 2, "exactly one opening and one closing body tag");
  ok(!/\$\$/.test(sql), "no bare $$ anywhere (a note containing $$ could not end the body early)");
  // a note carrying '$$' (seed / app text) stays inside the body
  {
    const liveD = clone(FX.live); liveD.find(r => r.day === "2026-10-05").note = "cost $$ note";
    const planD = PUB.planPublish(FX.preview, liveD);
    const sqlD = PUB.publishSql(planD, FX.preview, {});
    eq((sqlD.match(/\$pub\$/g) || []).length, 2, "a $$ in a note leaves exactly two body tags");
    ok(/note = 'cost \$\$ note'/.test(sqlD), "the $$ note is written as a plain literal inside the body");
    const iOpen = sqlD.indexOf("do $pub$"), iClose = sqlD.indexOf("end $pub$;"), iNote = sqlD.indexOf("cost $$ note");
    ok(iOpen < iNote && iNote < iClose, "the note sits between the body tags");
  }
  ok(/^begin;/m.test(sql) && /^commit;/m.test(sql), "explicit begin/commit like importer.js");
  // the final select's days_by_tool is scoped to THIS run's stamp (the tag is a constant; a later run must not accumulate)
  ok(/as stamped_at/.test(sql) && /days_by_tool/.test(sql), "final select exposes stamped_at");
  ok(/updated_at = \(select max\(updated_at\) from public\.schedule_days where updated_by = '[^']+'\)\) as days_by_tool/.test(sql), "days_by_tool counts only rows stamped at the latest run's timestamp");
  // the audit row: the app's action + detail keys
  ok(iAudit > iSnap && iAudit < sql.indexOf("commit;"), "the audit insert is inside the transaction after the snapshot");
  ok(/'schedule\.generate_accept'/.test(sql), "action schedule.generate_accept");
  const auditJson = /insert into public\.audit_log \(actor_id, actor_name, action, detail\)[\s\S]*?values \(null, '[^']+', 'schedule\.generate_accept', ('[\s\S]*?'::jsonb)/.exec(sql);
  ok(auditJson, "audit insert shape (actor_id null, actor_name tag, detail jsonb)");
  const detail = JSON.parse(auditJson[1].slice(1, -8).replace(/''/g, "'"));
  ok(/^Accepted a generated schedule 10\/12 - 10\/18 \(seed 7, best of 200\): \d+ slot change\(s\), \d+ open slot\(s\)/.test(detail.summary), "summary mirrors the app's: " + detail.summary);
  eq([detail.start, detail.end, detail.seed, detail.bestOf, detail.respectLocks, detail.outcome], ["2026-10-12", "2026-10-18", "7", 200, true, "ok"], "detail keys as the app writes them");
  eq(detail.changes, plan.changes.length); eq(detail.uncovered, 2);
  eq(detail.mode, "command-line");
  ok(/published from the command line on Faraz's authorisation of 2026-09-22 evening/.test(detail.note), "the authorisation note");
  eq(detail.backfill && detail.backfill.start, "2026-10-05");
  eq(detail.refused, 3);
  // Prompt 32 step 4 (DESIGN "Totals" - the Accept audit row): the command-line accept names the preview's over-soft-limit
  // days like the app's acceptMerged - diagnostics.overSoftLimit as [{ day, id }], ids and days only (never a name, the
  // ordinal or the limit); an older preview file without the list writes []
  eq(detail.overSoftLimit, [], "the synthetic preview lists no over-soft-limit day -> overSoftLimit []");
  {
    const pvO = clone(FX.preview);
    pvO.diagnostics = Object.assign({}, pvO.diagnostics, { overSoftLimit: [{ day: "2026-10-14", id: "s3", month: "2026-10", count: 8, limit: 7 }, { day: "2026-10-16", id: "s3", month: "2026-10", count: 9, limit: 7 }] });
    const dO = PUB.auditDetail(plan, pvO, {});
    eq(dO.overSoftLimit, [{ day: "2026-10-14", id: "s3" }, { day: "2026-10-16", id: "s3" }], "the over-soft-limit days reach the command-line audit detail as { day, id }");
    ok(!/count|limit|month|Acton/.test(JSON.stringify(dO.overSoftLimit)), "ids and days only: " + JSON.stringify(dO.overSoftLimit));
  }
  // never any mail: no notifications table, no edge function, no email
  ok(!/notification/i.test(sql), "the SQL never names a notifications table");
  ok(!/send-notification|office-notifications|functions\/v1|@/.test(sql), "no edge function call, no address");
  // updated_by tag on every schedule_days write
  const ubs = (sql.match(/updated_by\s*=\s*'[^']*'/g) || []);   // SET clauses of the updates + the stamp guard + the final select's WHERE
  ok(ubs.length >= plan.rows.filter(r => r.action === "update").length && ubs.every(u => u.indexOf(TAG) > 0), "every updated_by literal is the tag");
  eq((sql.match(/version = version \+ 1, updated_by = '/g) || []).length, plan.rows.filter(r => r.action === "update").length, "updated_by = tag in every update's SET");
  // 7-bit clean
  ok(!/[^\x00-\x7f]/.test(sql), "SQL is 7-bit clean");
  // the final select reports what --apply verifies
  ok(/snapshots_after/.test(sql) && /snapshot_id/.test(sql) && /audit_id/.test(sql) && /days_by_tool/.test(sql), "final select exposes snapshot_id / audit_id / counts");
  // an empty plan makes no SQL
  const empty = PUB.planPublish(FX.preview, PUB.applyToLive(FX.live, plan));
  eq(PUB.publishSql(empty, FX.preview, {}), null, "no rows -> no SQL");
}

/* ------------------------------------------------------------------ F */
step("F: preflight on a synthetic ctx (seed rules, no network)");
{
  const EAST_COVER = { from: "2026-09-28", to: "2026-11-01" };
  const mk = (schedule) => R.buildContext(SA.seedToContextInput(seed, { eastDerived: [], eastFeedCoverage: EAST_COVER, eastBusyDays: {}, schedule }));
  // preview checks: the real gate on diagnostics
  const pc = PUB.previewChecks(FX.preview);
  ok(!pc.ok && pc.problems.length === 1 && /milestone leaves 2 slot\(s\) open: 2026-10-13 primary, 2026-10-13 backup/.test(pc.problems[0]), "gate (a): the fixture's open milestone day FAILS (the real preview leaves none): " + JSON.stringify(pc.problems));
  eq(pc.milestoneOpen.length, 2, "milestone open slots listed");
  const covered = clone(FX.preview); covered.diagnostics.uncovered = [];
  ok(PUB.previewChecks(covered).ok, "with the milestone covered the diagnostics pass (backfill opens are allowed)");
  eq(PUB.previewChecks(covered).backfillOpen.map(o => o.day + " " + o.role), ["2026-10-10 primary", "2026-10-11 primary"], "backfill opens are listed, not fatal");
  const bad = clone(covered); bad.diagnostics.hardViolations = [{ day: "2026-10-12", role: "primary", id: "s1", reasons: ["x"] }];
  ok(!PUB.previewChecks(bad).ok, "a hard violation in the diagnostics fails the check");
  const badB = clone(covered); badB.backfill.diagnostics.hardViolations = [{ day: "2026-10-08", role: "primary", id: "s3", reasons: ["x"] }];
  ok(!PUB.previewChecks(badB).ok, "a backfill hard violation fails the check too");
  // eligibility over the final schedule: a clean seed schedule over an October week passes (locked facts are allowed)
  const base = SA.seedToSchedule(seed);
  const ctxClean = mk(base);
  const openOf = (F, days) => { const o = []; days.forEach(d => { const e = F[d]; if (!e || (!e.primary && !e.externalCover)) o.push({ day: d, role: "primary" }); if (!e || !e.backup) o.push({ day: d, role: "backup" }); }); return o; };
  const week = ["2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11"];
  // 10/1 follow-ups (item 4): every hand-built plan below states what is LIVE (plan.live, as planPublish always does) - a
  // plan meaning "nothing changes" passes its final's holders. A plan with neither live nor changes now holds nothing.
  const liveOf = (F) => { const o = {}; Object.keys(F || {}).forEach(d => { const e = F[d]; o[d] = { primary: (e && e.primary) || null, backup: (e && e.backup) || null }; }); return o; };
  // (c) with the opens NOT listed the seed week fails on coverage alone (the October backups are open on the seed)
  const pfUnlisted = PUB.preflight(ctxClean, { ok: true, days: week, final: base, live: liveOf(base), openSlots: [], aborts: [] });
  ok(!pfUnlisted.ok && pfUnlisted.hardRemaining.length === 0 && pfUnlisted.missingDays.length > 0, "seed week with opens unlisted fails (c) only: missing " + JSON.stringify(pfUnlisted.missingDays));
  const fakePlan = { ok: true, days: week, final: base, live: liveOf(base), openSlots: openOf(base, week), aborts: [] };
  const pfClean = PUB.preflight(ctxClean, fakePlan);
  ok(pfClean.ok, "seed week passes with its opens listed: hard remaining " + JSON.stringify(pfClean.hardRemaining) + " missing " + JSON.stringify(pfClean.missingDays));
  ok(Array.isArray(pfClean.lockedFacts), "locked facts are listed, not fatal");
  // a hard violation planted in the FINAL schedule is caught: Acton primary on a Tuesday (hard-never-weekday), unlocked.
  // Prompt 23 review (10/1): pin moved deliberately from Khan - his Tue/Thu rule carries a notice (hardNeverWeekdaysNoticeDays
  // 56), and a slot he already HOLDS reads the soft term (it was placed when the notice allowed it); Acton's Tuesday rule has
  // no notice, so a held Acton Tuesday is the hard violation the preflight must still catch.
  const planted = clone(base);
  planted["2026-10-06"] = { primary: "s3", backup: "s2", primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null };
  const ctxBad = mk(planted);
  const pfBad = PUB.preflight(ctxBad, { ok: true, days: ["2026-10-06"], final: planted, live: liveOf(planted), openSlots: [], aborts: [] });
  ok(!pfBad.ok, "the planted violation fails the preflight");
  ok(pfBad.hardRemaining.some(h => h.day === "2026-10-06" && h.role === "primary" && h.id === "s3" && h.reasons.some(r => /hard-never-weekday/.test(r))), "...naming Acton / Tuesday: " + JSON.stringify(pfBad.hardRemaining));
  // the same holder LOCKED is a locked fact (the app's import-holder reading), not a failure
  const lockedP = clone(planted); lockedP["2026-10-06"].primaryLocked = true; lockedP["2026-10-06"].source = "import";
  const pfLocked = PUB.preflight(mk(lockedP), { ok: true, days: ["2026-10-06"], final: lockedP, live: liveOf(lockedP), openSlots: [], aborts: [] });
  ok(pfLocked.ok && pfLocked.lockedFacts.some(f => f.day === "2026-10-06" && f.id === "s3"), "a locked holder's conflicts are reported as locked facts: " + JSON.stringify(pfLocked.lockedFacts));
  // Prompt 23 review (10/1): a Khan Tuesday published beyond his 56-day notice (Tue 3/2/2027 - 99 days after the 11/23
  // generation day) still passes the preflight when the CLI runs later, inside the notice (2/1/2027: 29 days out) - the held
  // slot is a fact as far as the notice goes. The same slot handed to him NEW on 2/1 is the hard rule (the control).
  {
    const TUE = "2027-03-02";
    const heldK = { [TUE]: { primary: "s1", backup: "s2", primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null } };
    const mkAt = (schedule, today) => R.buildContext(SA.seedToContextInput(seed, { eastDerived: [], eastFeedCoverage: EAST_COVER, eastBusyDays: {}, schedule, today }));
    const liveK = { [TUE]: { primary: "s1", backup: "s2" } };
    const pfHeld = PUB.preflight(mkAt(heldK, "2027-02-01"), { ok: true, days: [TUE], final: heldK, live: liveK, openSlots: [], aborts: [] });
    ok(pfHeld.ok && pfHeld.hardRemaining.length === 0 && pfHeld.evaluated === 2, "a held Khan Tue inside the notice passes the preflight (no hard reason): " + JSON.stringify(pfHeld));
    ok(PUB.preflight(mkAt(heldK, "2026-11-23"), { ok: true, days: [TUE], final: heldK, live: liveK, openSlots: [], aborts: [] }).ok, "...as it did on the generation day (beyond the notice)");
    // 10/1 follow-ups (item 4) - the hole closed: the SAME plan with neither live nor changes says nothing about what is
    // live, so it holds nothing - the Khan Tue inside the notice is judged as a new placement and FAILS (it used to read
    // every final row as held and pass); an empty changes array means final = live and still passes.
    const pfNeither = PUB.preflight(mkAt(heldK, "2027-02-01"), { ok: true, days: [TUE], final: heldK, openSlots: [], aborts: [] });
    ok(!pfNeither.ok && pfNeither.hardRemaining.some(h => h.day === TUE && h.role === "primary" && h.id === "s1" && h.reasons.some(r => /^hard-never-weekday:Tue/.test(r))), "a plan with neither live nor changes holds nothing: the Khan Tue inside the notice fails: " + JSON.stringify(pfNeither.hardRemaining));
    ok(PUB.preflight(mkAt(heldK, "2027-02-01"), { ok: true, days: [TUE], final: heldK, changes: [], openSlots: [], aborts: [] }).ok, "...an empty changes array (final = live) still holds it and passes");
    eq(PUB.standingOf({ final: heldK }), {}, "standingOf: neither live nor changes -> nothing held");
    eq([PUB.standingOf(null), PUB.standingOf(undefined), PUB.standingOf({}), PUB.standingOf({ final: heldK, changes: "x" })], [{}, {}, {}, {}], "standingOf: no plan / no changes array -> nothing held");
    eq(clone(PUB.standingOf({ final: heldK, changes: [] })), liveK, "standingOf: an empty changes array -> final's holders");
    ok(PUB.standingOf({ live: liveK, final: {}, changes: [{ day: TUE, role: "primary", from: null, to: "s1" }] }) === liveK, "standingOf: plan.live wins, returned as is");
    const rNew = R.eligibility(mkAt({}, "2027-02-01"), TUE, "primary", "s1");
    ok(!rNew.ok && rNew.hard.some(h => /^hard-never-weekday:Tue/.test(h)), "control: the same Tuesday as a NEW placement on 2/1 is hard: " + JSON.stringify(rNew.hard));
    // Review 2 (10/1) - pin moved deliberately: "held" is read on the LIVE rows, never on plan.final. The case above passes
    // because that hand-built plan states the live rows (live: Khan on the Tue - 10/1 follow-ups; before them it passed on
    // carrying no change, which the follow-ups now read as "nothing held" unless a changes array is given); a
    // preview-NEW Khan Tue inside the notice (live: primary OPEN; the plan's change OPEN -> s1) FAILS, although the ctx
    // is built from plan.final where the row is his - a preview generated weeks before the publish cannot slip one through.
    const planNew = { ok: true, days: [TUE], final: heldK, openSlots: [], aborts: [], changes: [{ day: TUE, role: "primary", from: null, to: "s1" }] };
    const pfNew = PUB.preflight(mkAt(heldK, "2027-02-01"), planNew);
    ok(!pfNew.ok && pfNew.hardRemaining.some(h => h.day === TUE && h.role === "primary" && h.id === "s1" && h.reasons.some(r => /^hard-never-weekday:Tue/.test(r))), "a preview-new Khan Tue inside the notice fails the preflight: " + JSON.stringify(pfNew.hardRemaining));
    ok(PUB.preflight(mkAt(heldK, "2026-11-23"), planNew).ok, "...and passes when the preflight runs beyond the notice (as on the generation day)");
    const ctxOwn = mkAt(heldK, "2027-02-01"), ownHeld = ctxOwn.heldSchedule;
    PUB.preflight(ctxOwn, planNew);
    ok(ctxOwn.heldSchedule === ownHeld && ctxOwn.heldSchedule[TUE].primary === "s1", "the preflight puts the ctx's own held snapshot back afterwards");
    // the same through planPublish (plan.live = the live rows): live OPEN -> preview Khan fails; live Khan unchanged passes
    const liveRow = (primary) => ({ day: TUE, primary_id: primary, backup_id: "s2", primary_locked: false, backup_locked: false, source: "generated", external_cover: null, note: null, version: 3, updated_by: "x" });
    const prevK = { start: TUE, end: TUE, seed: 1, bestOf: 1, generatedAt: "2026-11-23T12:00:00Z", schedule: heldK, diagnostics: { hardViolations: [], uncovered: [] } };
    const plOpen = PUB.planPublish(prevK, [liveRow(null)]);
    eq([plOpen.ok, plOpen.changes.map(c => c.day + " " + c.role + " " + c.from + "->" + c.to), plOpen.live[TUE].primary], [true, [TUE + " primary null->s1"], null], "planPublish: the change OPEN -> Khan, plan.live keeps the live row");
    const pfOpen = PUB.preflight(mkAt(plOpen.final, "2027-02-01"), plOpen);
    ok(!pfOpen.ok && pfOpen.hardRemaining.some(h => h.day === TUE && h.id === "s1"), "planPublish -> preflight: the preview-new Khan Tue inside the notice fails: " + JSON.stringify(pfOpen.hardRemaining));
    const plSame = PUB.planPublish(prevK, [liveRow("s1")]);
    eq([plSame.ok, plSame.changes.length, plSame.skipped], [true, 0, [TUE]], "planPublish: Khan already live on the Tue - nothing to write");
    ok(PUB.preflight(mkAt(plSame.final, "2027-02-01"), plSame).ok, "planPublish -> preflight: the unchanged live Khan Tue inside the notice passes");
    eq(clone(PUB.standingOf(planNew)), { [TUE]: { primary: null, backup: "s2" } }, "standingOf: a hand-built plan's final with the planned change put back");
    // 10/1 follow-ups (item 4): planPublish always states the live rows - an object even with no live row at all (main()
    // passes plan.live, so its preflight never falls back to the hand-built readings)
    const plNone = PUB.planPublish(prevK, []);
    ok(plNone.live && typeof plNone.live === "object" && !Array.isArray(plNone.live) && Object.keys(plNone.live).length === 0, "planPublish with zero live rows: plan.live is {} - " + JSON.stringify(plNone.live));
    ok(!PUB.preflight(mkAt(plNone.final, "2027-02-01"), plNone).ok, "...so the preview's new Khan Tue inside the notice (no live row) fails the preflight");
  }
  // coverage check: a range day with no row and not listed open fails
  const pfMissing = PUB.preflight(ctxClean, { ok: true, days: ["2026-10-06", "2030-01-01"], final: base, live: liveOf(base), openSlots: [], aborts: [] });
  ok(!pfMissing.ok && pfMissing.missingDays.includes("2030-01-01"), "an unlisted uncovered day fails the preflight");
  const pfListed = PUB.preflight(ctxClean, { ok: true, days: ["2026-10-06", "2030-01-01"], final: base, live: liveOf(base), openSlots: [{ day: "2030-01-01", role: "primary" }, { day: "2030-01-01", role: "backup" }], aborts: [] });
  ok(pfListed.ok, "...and passes once both roles are listed open");
  // a ctx note (an eastBlocks surgeon whose East busy days could not be resolved) is FATAL, never a silent PASS
  const pfNoted = PUB.preflight(ctxClean, fakePlan, ["no East id for FAK - his East busy days are NOT in the ctx"]);
  ok(!pfNoted.ok && pfNoted.ctxNotes.length === 1 && pfNoted.hardRemaining.length === 0, "a ctx note fails the preflight on its own: " + JSON.stringify(pfNoted.ctxNotes));
  ok(/ctx note|FAIL/.test(PUB.renderPreflight(pfNoted, PUB.previewChecks(covered))) && /preflight result: FAIL/.test(PUB.renderPreflight(pfNoted, PUB.previewChecks(covered))), "the note is printed and the result reads FAIL");
  ok(PUB.preflight(ctxClean, fakePlan, []).ok, "an empty note list changes nothing");
}

/* ------------------------------------------------------------------ G */
step("G: idempotence - planning against the post-apply state yields zero rows");
{
  const after = PUB.applyToLive(FX.live, plan);
  eq(after.length, FX.live.length + 3, "three inserted rows");
  const a05 = after.find(r => r.day === "2026-10-05");
  eq([a05.version, a05.updated_by, a05.backup_id], [2, TAG, "s5"], "version incremented, tag, holder");
  const a12 = after.find(r => r.day === "2026-10-12");
  eq([a12.version, a12.updated_by], [1, TAG]);
  const again = PUB.planPublish(FX.preview, after);
  ok(again.ok, "re-plan ok");
  eq(again.rows, [], "zero rows on re-plan");
  eq(again.changes, [], "zero changes on re-plan");
  eq(again.refused.length, 3, "the refused slots are still refused (nothing was written for them)");
  // verifyApplied: the tool's post-apply check against re-read rows
  const v = PUB.verifyApplied(plan, after);
  ok(v.ok && v.problems.length === 0, "verifyApplied passes on the simulated state: " + JSON.stringify(v.problems));
  const tampered = clone(after); tampered.find(r => r.day === "2026-10-12").backup_id = "s2";
  const v2 = PUB.verifyApplied(plan, tampered);
  ok(!v2.ok && v2.problems.some(p => /2026-10-12/.test(p)), "a holder that differs from the plan is a verification problem");
  const stale = clone(after); stale.find(r => r.day === "2026-10-05").version = 1;
  ok(!PUB.verifyApplied(plan, stale).ok, "a version that did not move is a verification problem");
  // verifyUntouched: the rows OUTSIDE the plan read byte-identical and the total moved by exactly the inserts
  const u = PUB.verifyUntouched(FX.live, after, plan);
  ok(u.ok && u.problems.length === 0, "the simulated apply touches nothing outside the plan: " + JSON.stringify(u.problems));
  const foreign = clone(after); foreign.find(r => r.day === "2026-10-08").backup_id = "s4";   // a refused (skipped) day edited by someone else
  const u2 = PUB.verifyUntouched(FX.live, foreign, plan);
  ok(!u2.ok && u2.problems.some(p => /2026-10-08/.test(p) && /outside the plan/.test(p)), "a foreign edit to a non-planned day is reported: " + JSON.stringify(u2.problems));
  const extra = clone(after); extra.push({ day: "2026-12-25", primary_id: "s1", backup_id: "s2", primary_locked: false, backup_locked: false, source: "manual", external_cover: null, note: null, version: 1, updated_by: "s1" });
  const u3 = PUB.verifyUntouched(FX.live, extra, plan);
  ok(!u3.ok && u3.problems.some(p => /total/.test(p) && /expected 13/.test(p)), "a row that appeared outside the plan shows in the total: " + JSON.stringify(u3.problems));
  const gone = clone(after).filter(r => r.day !== "2026-10-06");
  ok(!PUB.verifyUntouched(FX.live, gone, plan).ok, "a vanished non-planned row is a problem");
  // parseCliRows: the final select's row is found from the END of the CLI output, whatever chatter precedes it
  eq(PUB.parseCliRows('[{"a":1}]'), [{ a: 1 }], "a bare array");
  eq(PUB.parseCliRows('noise\n{"rows":[{"snapshot_id":"x"}]}\n'), [{ snapshot_id: "x" }], "{rows}");
  eq(PUB.parseCliRows('[INFO] linked project\nWARN [x] something\n[{"snapshot_id":"y","audit_id":"z"}]'), [{ snapshot_id: "y", audit_id: "z" }], "brackets in earlier chatter do not break the parse");
  eq(PUB.parseCliRows('{"level":"info"} preamble\n{"snapshot_id":"q"}'), [{ snapshot_id: "q" }], "a bare object after an earlier object");
  eq(PUB.parseCliRows("no json here"), null, "no JSON -> null");
  eq(PUB.parseCliRows(""), null, "empty -> null");
  // tallies of the final rows per surgeon per month
  const tl = PUB.tallies(again.final, FX.roster, plan.ranges);
  eq(tl["2026-10"].s3, { primary: 2, backup: 4 }, "Acton in the final rows: P 10/5 10/6 (10/8 refused stays Burchett); B 10/15 10/16 10/18 + 10/17 (refused day keeps its live Acton backup)");
  eq(tl["2026-10"].s1, { primary: 1, backup: 1 }, "Khan: P 10/12; B 10/10");
}

/* ------------------------------------------------------------------ H */
step("H: the real preview file - shape, no overlap, preview checks");
{
  // B10 (9/23): the 9/23 preview left docs/ with the other history files (private folder, docs/HISTORY.md); the copy
  // under test/fixtures/ (the ER-panel source slug renamed to office-er-call-panels-<date>, otherwise identical) is this
  // step's input - a regression fixture, not a publish record (docs/PUBLISH-2026-09-23.md is).
  const real = JSON.parse(fs.readFileSync(path.join(REPO, "test", "fixtures", "publish-preview-2026-09-23.json"), "utf8"));
  const d = PUB.buildDesired(real);
  eq(d.conflicts, [], "no milestone/backfill overlap");
  ok(d.ranges.length >= 1 && d.days.length > 0 && d.ranges.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r.start)), "ranges and days parse");
  const pc = PUB.previewChecks(real);
  ok(Array.isArray(pc.problems) && Array.isArray(pc.lockViolations), "previewChecks runs on the real file");
  // the numeric facts belong to ONE generation of the file (the 9/23 milestone preview); a regenerated preview
  // (the 3 / 6 / 9 / 12-month presets after the milestone) must not turn this suite red
  if (real.generatedAt === "2026-09-23T05:28:27.631Z") {
    eq(d.ranges.map(r => r.start + ".." + r.end), ["2026-10-07..2026-11-01", "2026-11-02..2027-01-03"]);
    eq(d.days.length, 26 + 63);
    ok(pc.ok, "real preview diagnostics pass: " + JSON.stringify(pc.problems));
    eq(pc.milestoneOpen, [], "milestone leaves nothing open");
    eq(pc.backfillOpen.map(o => o.day + " " + o.role), ["2026-10-15 primary"], "the backfill leaves 10/15 primary open");
    eq(pc.lockViolations.length, 1 + 8, "known locked facts: Acton 11/18 + the October import locks the preview already reported");
  } else console.log("  (real preview generatedAt " + real.generatedAt + " - the 9/23 data pins are skipped)");
  // the render helpers do not throw on a real plan against an EMPTY live set (every day an insert)
  const p = PUB.planPublish(real, []);
  ok(p.ok, "plan over an empty live set: " + JSON.stringify(p.aborts));
  ok(/inserts? /.test(PUB.renderPlan(p, nameOf)) || /insert/.test(PUB.renderPlan(p, nameOf)), "renderPlan text");
  ok(/# Publish/.test(PUB.renderReport({ plan: p, preview: real, roster: FX.roster, mode: "dry-run", previewFile: "x.json", preflight: null, previewChecks: pc })), "renderReport markdown");
}

/* ------------------------------------------------------------------ T4 */
step("T4 (audit 9/23): the report never lands on a tracked publish record by default");
{
  const rel = (p) => path.relative(REPO, p).replace(/\\/g, "/");
  const record = path.join(REPO, "docs", "PUBLISH-2026-09-23.md");
  ok(fs.existsSync(record), "the 9/23 publish record is tracked (the file a refused --apply used to overwrite)");
  const dry = PUB.parseArgs([]);
  ok(!rel(dry.report).startsWith("docs/") && dry.reportExplicit === false, "dry-run: the report defaults outside docs/: " + dry.report);
  const ap = PUB.parseArgs(["--apply", "--workdir", "C:/x/supabase"]);
  ok(/^docs\/PUBLISH-\d{4}-\d{2}-\d{2}-\d{4}(-\d+)?\.md$/.test(rel(ap.report)), "apply: the report defaults to a dated docs/PUBLISH-<date>-<hhmm>.md: " + rel(ap.report));
  ok(rel(ap.report) !== "docs/PUBLISH-2026-09-23.md" && !fs.existsSync(ap.report), "...a NEW file, never the 9/23 record");
  eq(ap.reportExplicit, false); ok(!rel(ap.scratchReport).startsWith("docs/"), "...and its scratch destination is outside docs/");
  eq(rel(PUB.defaultApplyReport(new Date("2026-09-23T14:32:05Z"))), "docs/PUBLISH-2026-09-23-1432.md", "the default name is UTC date + hhmm");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-t4-"));
  fs.writeFileSync(path.join(tmp, "PUBLISH-2026-09-23-1432.md"), "taken", "utf8");
  eq(path.basename(PUB.defaultApplyReport(new Date("2026-09-23T14:32:05Z"), tmp)), "PUBLISH-2026-09-23-1432-2.md", "an existing file of that name is never reused");
  // where each outcome writes: only a SENT batch reaches docs/ by default; an explicit --report always wins
  const argsDefault = { report: ap.report, scratchReport: ap.scratchReport, reportExplicit: false };
  eq(PUB.reportDestination(argsDefault, "sent"), ap.report, "sent -> the dated docs/ report");
  ["dry-run", "refused", "nothing"].forEach((o) => eq(PUB.reportDestination(argsDefault, o), ap.scratchReport, o + " -> the scratch path, docs/ untouched"));
  const argsExplicit = { report: "C:/mine/r.md", scratchReport: ap.scratchReport, reportExplicit: true };
  ["sent", "dry-run", "refused", "nothing"].forEach((o) => eq(PUB.reportDestination(argsExplicit, o), "C:/mine/r.md", o + " with --report -> the named file"));
  // the source: every writeReport call names its outcome, the refused/nothing paths never say "sent", and the
  // --workdir check now precedes the gates check
  const src = fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8");
  const calls = src.match(/writeReport\((null|apply), "(dry-run|refused|nothing|sent)"\)/g) || [];
  eq(calls.length, (src.match(/writeReport\(/g) || []).length, "every writeReport call passes an outcome: " + JSON.stringify(calls));
  ok(calls.length >= 5, "the five call sites (dry-run, refused, nothing, re-read failure, verified) are all present");
  ok(/REFUSING TO APPLY[^\n]*writeReport\(null, "refused"\)/.test(src) && /nothing to apply[^\n]*writeReport\(null, "nothing"\)/.test(src), "the refused and nothing-to-apply paths carry their outcome");
  ok(src.indexOf("--apply needs --workdir") < src.indexOf("REFUSING TO APPLY"), "the --workdir check precedes the gates check");
  ok(!/DEFAULT_REPORT/.test(src), "no DEFAULT_REPORT constant pointing at a historical record remains");
}

/* ------------------------------------------------------------------ P43 */
// Prompt 43 (Faraz 12/3): the day cover (day_cover_id / _start / _end, revision ad). The tool never sets, moves or removes
// one - the three columns are in no statement it writes. On a live day that has one, a preview that moves the day's PRIMARY
// (the database would answer by removing the cover, without a word here) or names the cover as the BACKUP is refused and
// listed, the day skipped; a backup change beside the standing primary is written and the cover stands.
step("P43: a live day with a day cover - the primary is never moved, the cover is never written as the backup, a backup change keeps it");
{
  const H = require(path.join(REPO, "helpers.js"));
  const lrow = (day, p, pl, b, bl, source, cover, cs, ce) => Object.assign({ day, primary_id: p, backup_id: b, primary_locked: pl, backup_locked: bl, source, external_cover: null, note: null, version: 3, updated_by: "s1" },
    cover === undefined ? {} : { day_cover_id: cover, day_cover_start: cover ? cs || "07:00:00" : null, day_cover_end: cover ? ce || "17:00:00" : null });
  const live = [
    lrow("2026-12-07", "s5", false, "s4", false, "generated", "s3"),                           // the preview moves its primary -> refused
    lrow("2026-12-08", "s5", false, null, false, "generated", "s3"),                           // the preview fills its open backup -> written, the cover stands
    lrow("2026-12-09", "s5", false, "s4", false, "generated", "s6", "08:00:00", "16:00:00"),   // the preview names the cover as its backup -> refused
    lrow("2026-12-10", "s5", false, "s1", false, "generated", "s3"),                           // the preview agrees -> unchanged
    lrow("2026-12-11", "s5", false, "s4", false, "generated", null),                           // a migrated row without a cover: a plain change
    lrow("2026-12-12", "s5", false, "s4", false, "generated")                                  // a row of a database without the columns: a plain change
  ];
  const A = (p, b) => ({ primary: p, backup: b, primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null });
  const preview = { start: "2026-12-07", end: "2026-12-12", seed: 1, bestOf: 1, generatedAt: "x", diagnostics: { hardViolations: [], uncovered: [], lockViolations: [] },
    schedule: { "2026-12-07": A("s2", "s4"), "2026-12-08": A("s5", "s2"), "2026-12-09": A("s5", "s6"), "2026-12-10": A("s5", "s1"), "2026-12-11": A("s2", "s4"), "2026-12-12": A("s2", "s4") } };
  const p = PUB.planPublish(preview, live);
  ok(p.ok, "the plan is not aborted: " + JSON.stringify(p.aborts));
  eq(p.rows.map((r) => r.day + " " + r.action), ["2026-12-08 update", "2026-12-11 update", "2026-12-12 update"], "written: the backup fill on the covered day and the two days without a cover");
  eq(p.refused.map((r) => [r.day, r.role, r.from, r.to, r.reason]), [
    ["2026-12-07", "primary", "s5", "s2", "the day has a day cover (s3 7a-5p) arranged with its primary - the tool never moves the primary of a covered day (change it in the app's day editor)"],
    ["2026-12-09", "backup", "s4", "s6", "the preview names the day's cover (s6 8a-4p) as its backup - the tool never makes a swap (the scheduler sets one in the app's day editor)"]
  ], "refused and listed, each with its reason in words");
  eq(p.skipped, ["2026-12-10"], "the day the preview agrees with is unchanged");
  eq(p.byMonth["2026-12"], { insert: 0, update: 3, skip: 1, refused: 2, noInsert: 0, changes: 3 }, "December's counts");
  // the written covered day: the eight keys a row always had - no cover column - and the cover stands in the final map
  const r8 = p.rows.find((r) => r.day === "2026-12-08");
  eq(Object.keys(r8.row), ["day", "primary_id", "backup_id", "primary_locked", "backup_locked", "source", "external_cover", "note"], "the row of a covered day names no day_cover column");
  eq([r8.row.primary_id, r8.row.backup_id, r8.changes], ["s5", "s2", [{ day: "2026-12-08", role: "backup", from: null, to: "s2" }]], "12/8: the primary stands, the backup is filled");
  eq([p.final["2026-12-08"].dayCover, p.final["2026-12-08"].dayCoverStart, p.final["2026-12-08"].dayCoverEnd, p.final["2026-12-08"].backup], ["s3", "07:00", "17:00", "s2"], "plan.final carries the standing cover beside the new backup - what the row on file will read");
  eq([H.dayCoverOf(p.final["2026-12-07"]), H.dayCoverOf(p.final["2026-12-09"]), p.final["2026-12-07"].primary, p.final["2026-12-09"].backup], [{ id: "s3", start: "07:00", end: "17:00" }, { id: "s6", start: "08:00", end: "16:00" }, "s5", "s4"], "a refused day keeps its live row in the final map - primary, backup and cover");
  eq([H.dayCoverOf(p.final["2026-12-11"]), H.dayCoverOf(p.final["2026-12-12"]), p.final["2026-12-11"].primary, p.final["2026-12-12"].primary], [null, null, "s2", "s2"], "the days without a cover change hands as before");
  // the SQL: no statement names the cover's columns - the snapshot aside, which copies whole rows
  const sql43 = PUB.publishSql(p, preview, { previewFile: "p43-fixture", authDate: "2026-12-04" });
  ok(typeof sql43 === "string" && !/day_cover|dayCover/.test(sql43), "publishSql names no day_cover column anywhere");
  eq((sql43.match(/update public\.schedule_days set/g) || []).length, 3, "three UPDATEs");
  ok(/where day = '2026-12-08' and version = 3;/.test(sql43) && !/where day = '2026-12-07'/.test(sql43) && !/where day = '2026-12-09'/.test(sql43), "the refused days are in no statement");
  // --force-app-edited does not lift it; neither does the source of the live row
  const forced = PUB.planPublish(preview, live, { forceAppEdited: true });
  eq(forced.refused.map((r) => r.day + " " + r.role), ["2026-12-07 primary", "2026-12-09 backup"], "forced: the two covered days stay refused");
  ["import", "generated", "east-derived", "manual", "trade"].forEach((src) => {
    const lv = clone(live); lv[0].source = src;
    eq(PUB.planPublish(preview, lv, { forceAppEdited: true }).refused.filter((r) => r.day === "2026-12-07").map((r) => /day cover \(s3 7a-5p\)/.test(r.reason)), [true], "source '" + src + "': the covered day's primary is not moved, and the reason is the cover");
  });
  // the primary left OPEN by the preview on a covered day is a move too
  const pvOpen = clone(preview); pvOpen.schedule["2026-12-07"] = A(null, "s4");
  eq(PUB.planPublish(pvOpen, live).refused.filter((r) => r.day === "2026-12-07").map((r) => [r.role, r.to, /never moves the primary of a covered day/.test(r.reason)]), [["primary", null, true]], "primary -> OPEN on a covered day: refused");
  // a day refused for its cover writes NOTHING of the day - not its other role either
  const pvBoth = clone(preview); pvBoth.schedule["2026-12-07"] = A("s2", "s1");
  const pBoth = PUB.planPublish(pvBoth, live);
  ok(!pBoth.rows.some((r) => r.day === "2026-12-07") && pBoth.final["2026-12-07"].backup === "s4", "the whole day is skipped: the backup change beside the refused primary is not written");
  // a LOCKED primary that differs still aborts as always - the cover does not turn an abort into a refusal
  const lvLock = clone(live); lvLock[0].primary_locked = true;
  const pLock = PUB.planPublish(preview, lvLock);
  ok(!pLock.ok && pLock.aborts.some((a) => /2026-12-07 primary: locked role differs/.test(a)), "a locked primary that differs aborts: " + JSON.stringify(pLock.aborts));
  // a cover that cannot stand on the live row (it names the day's PRIMARY - the database's CHECK would not hold such a row) is no cover
  // pin moved deliberately 12/4 (Prompt 44, revision ae): the day's backup as its cover is the swap now - a cover that stands (below)
  const lvBad = clone(live); lvBad[0].day_cover_id = lvBad[0].primary_id;
  ok(PUB.planPublish(preview, lvBad).rows.some((r) => r.day === "2026-12-07"), "a live cover that is the day's own primary reads as no cover (helpers.dayCoverOf): the day is planned like any other");
  const lvSwap = clone(live); lvSwap[0].day_cover_id = lvSwap[0].backup_id;
  eq(PUB.planPublish(preview, lvSwap).refused.filter((r) => r.day === "2026-12-07").map((r) => r.role), ["primary"], "Prompt 44: a live SWAP (the cover is the day's backup) is a cover that stands - the day's primary is not moved");
  // after the apply: the covered day's row still carries its cover, the plan verifies, and a cover lost outside the plan is reported
  const after = PUB.applyToLive(live, p);
  const a8 = after.find((r) => r.day === "2026-12-08");
  eq([a8.backup_id, a8.day_cover_id, a8.day_cover_start, a8.day_cover_end, a8.version], ["s2", "s3", "07:00:00", "17:00:00", 4], "applied: the backup moved, the three cover columns are as they were");
  ok(PUB.verifyApplied(p, after).ok && PUB.verifyUntouched(live, after, p).ok, "the simulated apply verifies: " + JSON.stringify(PUB.verifyApplied(p, after).problems.concat(PUB.verifyUntouched(live, after, p).problems)));
  const lost = clone(after); Object.assign(lost.find((r) => r.day === "2026-12-07"), { day_cover_id: null, day_cover_start: null, day_cover_end: null });
  ok(PUB.verifyUntouched(live, lost, p).problems.some((x) => /2026-12-07: changed outside the plan/.test(x)), "a cover that vanished from a day outside the plan is reported: " + JSON.stringify(PUB.verifyUntouched(live, lost, p).problems));
  eq(PUB.planPublish(preview, after).rows, [], "re-planning against the post-apply rows writes nothing");
  // review 12/4: a cover that left a PLANNED covered day in the write is reported too (the planned body is eight keys - the cover is read from plan.final)
  const lost8 = clone(after); Object.assign(lost8.find((r) => r.day === "2026-12-08"), { day_cover_id: null, day_cover_start: null, day_cover_end: null });
  eq(PUB.verifyApplied(p, lost8).problems, ["2026-12-08: day cover is none, planned s3 07:00-17:00"], "a planned covered day that lost its cover in the write is reported by verifyApplied;");
  const grown = clone(after); Object.assign(grown.find((r) => r.day === "2026-12-11"), { day_cover_id: "s3", day_cover_start: "07:00:00", day_cover_end: "17:00:00" });
  eq(PUB.verifyApplied(p, grown).problems, ["2026-12-11: day cover is s3 07:00-17:00, planned none"], "...and so is a cover that appeared on a planned day that had none;");
  // review 12/4: the tallies count a covered day half for its primary and half for its cover, as the app's Totals does
  const tl43 = PUB.tallies(p.final, FX.roster, [{ start: "2026-12-07", end: "2026-12-12" }])["2026-12"];
  eq([tl43.s5, tl43.s3, tl43.s6, tl43.s2, tl43.s4, tl43.s1], [{ primary: 2, backup: 0 }, { primary: 1.5, backup: 0 }, { primary: 0.5, backup: 0 }, { primary: 2, backup: 1 }, { primary: 0, backup: 4 }, { primary: 0, backup: 1 }], "tallies: Fierce's four covered days are 2.0, Acton's three covers 1.5, Sarkar's one 0.5; whole days and backups as before;");
  eq(["s1", "s2", "s3", "s4", "s5", "s6"].reduce((n, id) => n + tl43[id].primary, 0), 6, "...and the six days still add up to six primary days");
  // the October fixture (no cover anywhere) plans and prints exactly as before: no cover key in any row, no cover word in the SQL
  ok(plan.rows.every((r) => Object.keys(r.row).length === 8) && Object.keys(plan.final).every((d) => !("dayCover" in plan.final[d])) && !/day_cover|dayCover|day cover/.test(sql), "the cover-less fixture: eight-key rows, no cover in the final map, no cover in the SQL");
  const src = fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8");
  ok(!/day_cover_(id|start|end)\s*=/.test(src) && !/insert into public\.schedule_days \([^)]*day_cover/.test(src), "the tool's source writes no day_cover column in any statement");
}

/* ------------------------------------------------------------------ P41 */
// Prompt 41 (11/30): one rules context for both tools (scripts/live-ctx.js), the signed-in file, the authorisation,
// the open slots left for pick-ups and the plan conversion. Synthetic rows only - no network (the East roster GET is stubbed).
const LC = require(path.join(REPO, "scripts", "live-ctx.js"));
const G = require(path.join(REPO, "generator.js"));
const { spawnSync } = require("child_process");
async function p41() {
  {
    const page = fs.readFileSync(path.join(REPO, "index-source.html"), "utf8");
    eq(page.split("Saves for everyone. Review notifications next.").length - 1, 2, "U10: both preview actions explain the save");
    const dialog = page.slice(page.indexOf('data-testid="publish-dialog"'), page.indexOf('data-testid="publish-send"') + 500);
    for (const text of ["Skip office notice", "Send office and group update", "pendingOpenShiftsNoticeRef.current", "s.day <= lastPublishedDay", "No open shifts", "Skipping or closing", "active office contact"]) {
      eq(dialog.includes(text), true, "U10: " + text);
    }
    const body = dialog.indexOf('className="publish-review"'), footer = dialog.indexOf('className="publish-actions"');
    eq(body > 0 && body < dialog.indexOf('data-dialog-start') && footer > dialog.indexOf('id="publish-open-notice"') && footer < dialog.indexOf('data-testid="publish-skip"'), true, "C9: one review pane before the actions");
    eq(dialog.includes("maxHeight:260") || dialog.includes('overflowY:"auto"'), false, "C9: no inline nested diff scroller");
    eq(dialog.indexOf('data-testid="publish-over-soft"') < dialog.indexOf("describePublishDiff("), true, "C9: soft warnings precede the full list");
    for (const rule of ['.publish-review { overflow-y: auto;', '.publish-actions button { min-height: 44px;', '.publish-review input { font-size: 16px;', 'aria-label="Review changes"', 'close={closePublishDialog} busy={officeNotifBusy}']) {
      eq(page.includes(rule), true, "C9: " + rule);
    }
    const fit = page.slice(page.indexOf("function fitPublishReview("), page.indexOf("\n}", page.indexOf("function fitPublishReview(")) + 2);
    if (fit) {
      const handlers = {}, visualViewport = { height: 660, scale: 1, offsetTop: 0,
        addEventListener(k,f) { handlers[k] = f; }, removeEventListener(k) { delete handlers[k]; } };
      const panel = { style: {}, dataset: {} };
      const clean = require("vm").runInNewContext(fit + "\nfitPublishReview", { window: { visualViewport } })(panel);
      eq(panel.style.height, "660px", "C9: available viewport");
      visualViewport.height = 234; visualViewport.offsetTop = 83; handlers.resize();
      eq([panel.style.height,panel.style.top,panel.dataset.short], ["234px","83px","1"], "C9: a keyboard leaves the footer in flow");
      visualViewport.scale = 2; handlers.scroll();
      eq(panel.style.height, "", "C9: pinch zoom stays native");
      clean(); eq(Object.keys(handlers), [], "C9: both listeners removed");
    } else eq(!!fit, true, "C9: viewport helper");
  }
  // A4: two devices, with a second change before Send and a third during delivery.
  {
    const page = fs.readFileSync(path.join(REPO, "index-source.html"), "utf8").replace(/\r\n/g, "\n");
    const code = page.slice(page.indexOf("  const publishedAsSchedule = "), page.indexOf("  const triggerDigestTest = "));
    const d = "2027-02-12", other = "2027-02-13", later = "2027-02-14";
    const map = { [d]: { primary: "s1" } }, posts = [], notes = [];
    let mark = null, confirms = 0;
    const ctx = {
      ...require(path.join(REPO, "helpers.js")), schedule: map, scheduleRef: { current: map }, lastPublished: null,
      tradeRequests: [], tradeIsGiveProposal: () => false, rulesCtx: null, nameOf: x => x,
      officeContacts: [{ active: true }], EDGE_FN_BASE: "offline", publishRef: {}, publishReviewRef: {},
      useRef: current => ({ current }), confirm: () => { confirms++; return true; },
      parse: d => new Date(d + "T12:00:00"), MO: Array(12).fill("Feb"),
      setPublishChanges: v => { ctx.publishChanges = v; }, setPublishOverSoft() {}, setPublishLabel: v => { ctx.publishLabel = v; },
      setShowPublishDialog() {}, setOfficeNotifBusy() {}, setLastPublished: v => { mark = v; },
      logAudit() {}, addNotification() {}, sendEmailNotif: async () => ({ ok: true, sent: 1, failed: 0 }),
      announceOpenShiftsAfterPublish: async () => null, showToast: (m, t) => notes.push([m, t]),
      authFetch: async (_, opts) => {
        posts.push(JSON.parse(opts.body));
        ctx.schedule = ctx.scheduleRef.current = { ...ctx.schedule, [later]: { primary: "s3" } };
        return { ok: true, json: async () => ({ sent: 1, failed: 0 }) };
      },
    };
    const app = require("vm").runInNewContext(code + "\n({ openPublishDialog, triggerPublishNotify, publishedAsSchedule })", ctx);
    app.openPublishDialog();
    eq(ctx.publishChanges.length, 1, "one reviewed day");
    ctx.schedule = ctx.scheduleRef.current = { ...map, [other]: { primary: "s2" } };
    await app.triggerPublishNotify();
    eq(posts.length, 0, "A4: changed schedule needs review again");
    eq(ctx.publishChanges.length, 2, "new day listed");
    ctx.lastPublished = { at: "another run", days: { [d]: { primary: "s1" } } };
    await app.triggerPublishNotify();
    eq(confirms, 0, "a moved baseline also stops before confirmation");
    eq(ctx.publishChanges.length, 1, "only the unannounced day remains");
    await app.triggerPublishNotify();
    eq(posts.length, 1, "one reviewed publish");
    eq(posts[0].changes.map(c => c.day), [other], "only reviewed items in the office request");
    eq(Object.keys(mark.days), [d, other], "only reviewed days in the watermark");
    eq(ctx.diffScheduleDays(app.publishedAsSchedule(mark), ctx.schedule).map(c => c.day), [later], "the next publish retains the in-flight edit");
  }
  // A19: exercise the page with recording functions only. An HTTP success can
  // still mean nobody got mail, some failed, or the counts were unreadable.
  {
    const page = fs.readFileSync(path.join(REPO, "index-source.html"), "utf8").replace(/\r\n/g, "\n");
    const code = page.slice(page.indexOf("  const closePublishDialog = "), page.indexOf("  const triggerDigestTest = "));
    for (const [body, expected] of [
      [{ sent: 0, failed: 1 }, /0 sent.*1 failed/], [{ sent: 2, failed: 1 }, /2 sent.*1 failed/],
      [{ sent: 0, message: "No active office contacts" }, /no active office contacts/i],
      [{ sent: 0, failed: 0 }, /0 sent/], [{}, /unconfirmed/i], [null, /unconfirmed/i],
      [{ sent: 1, failed: 0 }, null],
    ]) {
      const calls = [], notes = [], ref = { current: true };
      const ctx = {
        officeContacts: [{ active: true }], publishChanges: [{ day: "2027-02-15" }], publishLabel: "Feb", confirm: () => true,
        publishSendingRef: { current: false }, pendingOpenShiftsNoticeRef: ref, setOfficeNotifBusy() {}, setShowPublishDialog() {},
        nameOf: id => id, formatDayChange: () => "change", publishedAsSchedule: () => ({}), lastPublished: null,
        schedule: {}, officePublishChange: v => v, describePublishDiff: () => [], EDGE_FN_BASE: "offline",
        authFetch: async () => ({ ok: true, status: 200, json: async () => body }), snapshotForPublish: () => ({}),
        setLastPublished: () => calls.push("mark"), logAudit() {}, schedulePublishedMsg: () => "",
        addNotification: async () => calls.push("feed"), sendEmailNotif: async () => { calls.push("mail"); return { ok: true, sent: 1, failed: 0 }; },
        announceOpenShiftsAfterPublish: async () => { calls.push("slots"); return null; },
        showToast: (s, tone) => notes.push([s, tone]),
      };
      ctx.scheduleRef = { current: ctx.schedule };
      ctx.publishReviewRef = { current: { changes: ctx.publishChanges, days: {}, was: {}, baseline: "null" } };
      const app = require("vm").runInNewContext(code + "\n({ triggerPublishNotify, closePublishDialog })", ctx);
      await app.triggerPublishNotify();
      app.closePublishDialog();
      eq(calls.join(","), expected ? "" : "mark,feed,mail,slots", "A19 office result gates the watermark and group, including a later close");
      eq(notes.length, 1, "one outcome");
      eq(notes[0][1], expected ? "error" : "success", "delivery tone");
      if (expected) ok(expected.test(notes[0][0]), "counts or reason in " + notes[0][0]);
      eq(ctx.publishSendingRef.current, false, "publish released");
    }
  }
  // A19 + A23 (office-notifications v10, deployed 12/16): the page sends its review's reference (publication_ref - the hex
  // SHA-256 of the last publication record, the label and the office list; the same for every Send of one review; null without
  // Web Crypto) as the body's last key, and reads v10's answer - complete, omitted, idempotent, replayed, snapshot_updated.
  {
    const page = fs.readFileSync(path.join(REPO, "index-source.html"), "utf8").replace(/\r\n/g, "\n");
    const code = page.slice(page.indexOf("  const closePublishDialog = "), page.indexOf("  const triggerDigestTest = "));
    const nodeCrypto = require("crypto");
    const run = async (answers, opts) => {
      const calls = [], notes = [], posts = [], o = opts || {};
      let n = 0;
      const ctx = {
        officeContacts: [{ active: true }], publishChanges: [{ day: "2027-02-15" }], publishLabel: o.label || "Feb", confirm: () => true,
        publishSendingRef: { current: false }, pendingOpenShiftsNoticeRef: { current: true }, setOfficeNotifBusy() {}, setShowPublishDialog() {},
        nameOf: id => id, formatDayChange: () => "change", publishedAsSchedule: () => ({}), lastPublished: null,
        schedule: {}, officePublishChange: v => v, describePublishDiff: () => [], EDGE_FN_BASE: "offline",
        authFetch: async (_, req) => { posts.push(JSON.parse(req.body)); const body = answers[Math.min(n++, answers.length - 1)]; return { ok: true, status: 200, json: async () => body }; },
        snapshotForPublish: () => ({}), setLastPublished: () => calls.push("mark"), logAudit() {}, schedulePublishedMsg: () => "",
        addNotification: async () => calls.push("feed"), sendEmailNotif: async () => { calls.push("mail"); return { ok: true, sent: 1, failed: 0 }; },
        announceOpenShiftsAfterPublish: async () => { calls.push("slots"); return null; },
        showToast: (s, tone) => notes.push([s, tone]),
      };
      if (o.crypto) { ctx.crypto = nodeCrypto.webcrypto; ctx.TextEncoder = require("util").TextEncoder; }
      ctx.scheduleRef = { current: ctx.schedule };
      ctx.publishReviewRef = { current: { changes: ctx.publishChanges, days: {}, was: {}, baseline: "null" } };
      const app = require("vm").runInNewContext(code + "\n({ triggerPublishNotify })", ctx);
      for (let i = 0; i < (o.sends || 1); i++) await app.triggerPublishNotify();
      return { calls, notes, posts };
    };
    const want = nodeCrypto.createHash("sha256").update("null\nFeb\n" + JSON.stringify([{ day: "2027-02-15" }])).digest("hex");
    const okBody = { sent: 1, failed: 0, complete: true, idempotent: true, replayed: 0, omitted: 0, outstanding: 0, snapshot_updated: true };
    {
      const r = await run([okBody], { crypto: true });
      eq(Object.keys(r.posts[0]), ["mode", "period_label", "changes", "change_lines", "groups", "publication_ref"], "v10 page: publication_ref is the body's last key");
      eq(r.posts[0].publication_ref, want, "v10 page: the reference is the SHA-256 of the last publication record, the label and the office list");
      ok(/^[0-9a-f]{64}$/.test(r.posts[0].publication_ref), "v10 page: 64 hex - the function's form");
      eq(r.calls.join(","), "mark,feed,mail,slots", "v10 page: a complete answer publishes");
      eq(r.notes, [["Published. Sent 1 office email(s).", "success"]], "v10 page: the plain Published toast");
    }
    {
      const r = await run([okBody], {});
      eq(Object.keys(r.posts[0]).pop(), "publication_ref", "v10 page without Web Crypto: the key is still sent");
      eq(r.posts[0].publication_ref, null, "v10 page without Web Crypto: null - the function sends as before");
    }
    {
      const r = await run([okBody], { crypto: true, label: "Mar" });
      ok(r.posts[0].publication_ref !== want && /^[0-9a-f]{64}$/.test(r.posts[0].publication_ref), "v10 page: another label is another reference");
    }
    {
      // a partial failure, then Send again on the same review: the same reference both times; the second answer replays
      const partial = { sent: 5, failed: 1, complete: false, idempotent: true, replayed: 0, omitted: 0, outstanding: 1, snapshot_updated: false };
      const second = { sent: 6, failed: 0, complete: true, idempotent: true, replayed: 5, omitted: 0, outstanding: 0, snapshot_updated: true };
      const r = await run([partial, second], { crypto: true, sends: 2 });
      eq(r.posts.length, 2, "v10 page: two Sends");
      eq(r.posts[1].publication_ref, r.posts[0].publication_ref, "v10 page: one review, one reference - Send again replays what a contact already accepted");
      eq(r.notes[0], ["Office email: 5 sent, 1 failed. Publish record unchanged. No group notice sent. Send again reaches only those who did not get it.", "error"], "v10 page: an incomplete Send says Send again reaches only those who missed it");
      eq(r.notes[1], ["Published. Sent 6 office email(s). 5 of them had it from an earlier Send.", "success"], "v10 page: the replays are named");
      eq(r.calls.join(","), "mark,feed,mail,slots", "v10 page: the watermark and the group notice wait for the complete Send");
    }
    for (const [body, tone, text] of [
      [{ sent: 5, failed: 1, complete: false, idempotent: true, omitted: 1, outstanding: 1 }, "error", "Office email: 5 sent, 1 failed (1 without an address). Publish record unchanged. No group notice sent. Add the missing address in Settings, then Send again - it reaches only those who did not get it."],
      [{ sent: 6, failed: 0, complete: false, idempotent: true }, "error", "Office email: 6 sent, 0 failed. Publish record unchanged. No group notice sent. Send again reaches only those who did not get it."],
      [{ sent: 2, failed: 1, complete: false, idempotent: false }, "error", "Office email: 2 sent, 1 failed. Publish record unchanged. No group notice sent. Check delivery before resending."],
      [{ mode: "publish", message: "No active office contacts", sent: 0, omitted: 0, complete: false, outstanding: 0, snapshot_updated: false }, "error", "Office email: no active office contacts, 0 sent. Publish record unchanged. No group notice sent. Check delivery before resending."],
      [{ sent: 1, failed: 0, complete: true, idempotent: true, replayed: 0, snapshot_updated: false }, "success", "Published. Sent 1 office email(s). The next weekly digest lists these changes again."],
    ]) {
      const r = await run([body], { crypto: true });
      eq(r.notes, [[text, tone]], "v10 page: " + JSON.stringify(body).slice(0, 90));
      eq(r.calls.join(","), tone === "success" ? "mark,feed,mail,slots" : "", "v10 page: the watermark and the group notice only on a complete Send - " + JSON.stringify(body).slice(0, 60));
    }
  }
  const blob = { roster: seed.roster, surgeonRules: SA.seedToSurgeonRules(seed), groupRules: seed.groupRules, holidays: seed.holidays };
  const feedWeek = (monday, vacations) => ({ week_monday: monday, data: { vacations: vacations || [], dayCall: {}, nights: {}, off: {}, isBackup: false, isFierceBackup: false, holidayCoverage: {} } });
  const DAY = "2027-03-08"; // a Monday: Khan's weekday, no Tue/Thu rule
  const liveOf = (feedRows) => ({ blob, dayRows: [], timeOffRows: SA.seedToTimeOffRows(seed), availabilityRows: SA.seedToAvailabilityRows(seed), feedRows, forecastRows: [], overrideRows: [] });
  const stubRoster = async () => [{ id: "e6", name: "FAK" }];
  const row = (p, b, extra) => Object.assign({ primary: p, backup: b, primaryLocked: false, backupLocked: false, source: "generated", externalCover: null, note: null }, extra || {});
  const planOf = (days, final, live) => ({ ok: true, days, final, live: live || {}, openSlots: [], aborts: [] });
  // 11/30 review (CLAUDE.md: a test that could reach a CLI injects or blocks it): every tool this file spawns runs with a
  // preload that makes any network read or child process THROW, in an empty temp folder - a regression that runs past the
  // refusal under test fails loudly here and reaches neither the live rows nor the supabase CLI. Proved to bite first.
  const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41-stub-"));
  const STUB = path.join(stubDir, "no-network-no-cli.js");
  fs.writeFileSync(STUB, [
    "globalThis.fetch = async () => { throw new Error('TEST-STUB: no network in this test'); };",
    "const cp = require('child_process');",
    "['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'].forEach((k) => { cp[k] = () => { throw new Error('TEST-STUB: no child process in this test'); }; });"
  ].join("\n"), "utf8");
  const runTool = (script, args) => spawnSync(process.execPath, ["-r", STUB, path.join(REPO, "scripts", script)].concat(args), { encoding: "utf8", timeout: 20000, cwd: stubDir, env: Object.assign({}, process.env, { SILVIS_SUPABASE_WORKDIR: "" }) });
  {
    const probe = spawnSync(process.execPath, ["-r", STUB, "-e", "fetch('http://127.0.0.1:9').then(() => process.exit(0), (e) => { console.log(e.message); try { require('child_process').spawnSync('node'); } catch (x) { console.log(x.message); } process.exit(3); })"], { encoding: "utf8", timeout: 20000, cwd: stubDir });
    ok(probe.status === 3 && /TEST-STUB: no network/.test(probe.stdout) && /TEST-STUB: no child process/.test(probe.stdout), "the preload stub bites (fetch and child processes throw) before any tool is spawned: " + probe.status + " " + probe.stdout);
  }

  step("P41-A: the context keys are the app's ctxInputs keys; both tools use the one copy");
  {
    const app = fs.readFileSync(path.join(REPO, "index-source.html"), "utf8");
    const a = app.indexOf("const ctxInputs = useMemo(() => {"), b = app.indexOf("const rulesCtxState = useMemo(");
    ok(a > 0 && b > a, "the app's ctxInputs block is found");
    const block = app.slice(a, b);
    const ret = block.slice(block.lastIndexOf("return {") + "return {".length, block.indexOf("};", block.lastIndexOf("return {")));
    const appKeys = ret.split(",").map((x) => x.split(":")[0].trim()).filter((k) => /^[A-Za-z]+$/.test(k));
    ok(appKeys.length >= 16 && appKeys.includes("eastVacationRanges") && appKeys.includes("eastVacationReviews") && appKeys.includes("offers"), "the app's keys parse: " + appKeys.join(","));
    const displayOnly = ["eastMeta", "eastDerivedWarnings"]; // the app's own comments: buildContext never reads them
    const si = { file: "x.json", sha256: "0".repeat(64), readAt: null, offers: [], periods: [], eastVacationReviews: [], counts: { offers: 0, periods: 0, eastVacationReviews: 0 } };
    const built = await LC.buildCtxInputs(liveOf([feedWeek(DAY)]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: stubRoster, signedIn: si, today: "2026-11-30" });
    const missing = appKeys.filter((k) => displayOnly.indexOf(k) < 0 && !(k in built.input));
    eq(missing, [], "every key the app hands buildContext is in the tools' input (signed-in given)");
    const rulesOnly = await LC.buildCtxInputs(liveOf([feedWeek(DAY)]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: stubRoster });
    ok(!("offers" in rulesOnly.input) && !("periods" in rulesOnly.input) && !("eastVacationReviews" in rulesOnly.input), "without the signed-in file the input says rules only (no empty lists that would read as 'nothing painted')");
    const pub = fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8"), gen = fs.readFileSync(path.join(REPO, "scripts", "preview-generate.js"), "utf8");
    [["publish-preview.js", pub], ["preview-generate.js", gen]].forEach(([name, src]) => {
      ok(/require\(path\.join\((ROOT|REPO), "scripts", "live-ctx\.js"\)\)/.test(src) && /LC\.buildCtxInputs\(/.test(src), name + " builds its context through live-ctx.js");
      ok(!/eastBusyDays\[s\.id\]\s*=/.test(src) && !/deriveKhanBusyDays\(/.test(src) && !/eastVacations\(feedRows/.test(src), name + " carries no second copy of the context build");
    });
  }

  step("P41-B: the preflight reads the East vacation ranges (the copy it replaced did not) and the reviews");
  {
    const final = { [DAY]: row("s1", "s2") };
    const live = liveOf([feedWeek(DAY, [{ code: "FAK", start: DAY, end: "2027-03-10" }])]);
    const b1 = await LC.buildCtxInputs(live, { schedule: final, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: stubRoster, today: "2026-11-30" });
    eq([b1.notes, b1.eastVacationRanges.s1], [[], [{ start: DAY, end: "2027-03-10" }]], "the East vacation range is read by roster code");
    const pf1 = PUB.preflight(R.buildContext(b1.input), planOf([DAY], final));
    ok(!pf1.ok && pf1.hardRemaining.some((h) => h.day === DAY && h.role === "primary" && h.id === "s1" && h.reasons.some((r) => /^time-off:/.test(r))), "the preflight blocks Khan's primary on his East vacation day: " + JSON.stringify(pf1.hardRemaining));
    const oldInput = Object.assign({}, b1.input); delete oldInput.eastVacationRanges;
    ok(PUB.preflight(R.buildContext(oldInput), planOf([DAY], final)).ok, "control: the input the old copy built (no East vacation ranges) passed the same slot");
    const si = { file: "x.json", sha256: "1".repeat(64), readAt: null, offers: [], periods: [], eastVacationReviews: [{ person_id: "s1", start: DAY, end: "2027-03-10", decision: "home" }], counts: { offers: 0, periods: 0, eastVacationReviews: 1 } };
    const b2 = await LC.buildCtxInputs(live, { schedule: final, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: stubRoster, signedIn: si, today: "2026-11-30" });
    ok(PUB.preflight(R.buildContext(b2.input), planOf([DAY], final)).ok, "a range reviewed home (the signed-in file) passes again");
    // the publish script's OWN wrapper - the context its main() hands the preflight (the Davenport GET stubbed)
    const wrapped = await PUB.buildLiveContext(live, final, { start: DAY, end: DAY }, {}, { fetchEastRoster: stubRoster });
    ok(wrapped.notes.length === 0 && wrapped.eastVacationRanges && wrapped.eastVacationRanges.s1, "buildLiveContext reads the East vacation ranges: " + JSON.stringify(wrapped.eastVacationRanges));
    ok(!PUB.preflight(wrapped.ctx, planOf([DAY], final), wrapped.notes).ok, "the publish script's own context blocks Khan on his East vacation day (the copy it replaced passed it)");
    const wrappedSi = await PUB.buildLiveContext(live, final, { start: DAY, end: DAY }, {}, { fetchEastRoster: stubRoster, signedIn: si });
    ok(PUB.preflight(wrappedSi.ctx, planOf([DAY], final), wrappedSi.notes).ok, "...and with --signed-in (the range reviewed home) it passes");
    // 11/30 review: on a week WITHOUT his East vacation (else that blocks the slot whatever the note says), so the note alone fails it
    const bx = await LC.buildCtxInputs(liveOf([feedWeek(DAY)]), { schedule: final, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: async () => { throw new Error("offline"); } });
    ok(bx.notes.some((n) => /East roster resolve failed for FAK/.test(n)) && bx.eastFeedCoverage === null, "an unresolved East id is a note (fatal for the preflight) and claims no coverage: " + JSON.stringify(bx.notes));
    const pfBx = PUB.preflight(R.buildContext(bx.input), planOf([DAY], final), bx.notes);
    ok(!pfBx.ok && pfBx.hardRemaining.length === 0 && pfBx.ctxNotes.length === bx.notes.length, "...and the preflight fails on the note alone (no hard reason): " + JSON.stringify(pfBx.hardRemaining));
    ok(PUB.preflight(R.buildContext(bx.input), planOf([DAY], final), []).ok, "control: the same context without the note passes the slot");
    // the app's id resolve (11/30 review): the forecast row's id only for the ONE code that needs one; the roster's last
    // duplicate wins and an entry without an id is skipped; no feed rows -> no roster read
    const callWeek = (id) => ({ week_monday: DAY, data: Object.assign({}, feedWeek(DAY).data, { dayCall: id }) }); // his service week Mon - Sat
    const busyOf = (b) => Array.from(b.input.eastBusyDays.s1 || []);
    let rosterReads = 0;
    const dupRoster = async () => { rosterReads++; return [{ id: "e1", name: "FAK" }, { id: "", name: "FAK" }, { id: "e6", name: "FAK" }]; };
    const bLast = await LC.buildCtxInputs(liveOf([callWeek("e6")]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: dupRoster });
    ok(bLast.notes.length === 0 && rosterReads === 1 && busyOf(bLast).includes(DAY), "the roster is read once; its LAST duplicate gives the id (the app's map) and an entry without an id is skipped: " + JSON.stringify([bLast.notes, rosterReads, busyOf(bLast)]));
    const bFirst = await LC.buildCtxInputs(liveOf([callWeek("e1")]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: dupRoster });
    ok(!busyOf(bFirst).includes(DAY), "...the first duplicate does not (the old reading took it)");
    rosterReads = 0;
    const fcRow = { week_monday: "2027-06-07", data: { fakId: "e9", code: "FAK" } };
    const bFc = await LC.buildCtxInputs(Object.assign(liveOf([callWeek("e9")]), { forecastRows: [fcRow] }), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: dupRoster });
    ok(bFc.notes.length === 0 && rosterReads === 0 && busyOf(bFc).includes(DAY), "a forecast row built for the one code that needs an id answers it - no roster read: " + JSON.stringify([bFc.notes, rosterReads]));
    const bNoFeed = await LC.buildCtxInputs(liveOf([]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: dupRoster });
    eq([bNoFeed.notes, rosterReads], [[], 0], "no feed rows: no busy days to read, no roster read (the app's own guard)");
    // 11/30 review: every derived week reaches buildContext as the app passes them - the weeks before deriveFrom too
    // (buildContext reads them into his East days and his East-primary cap count, and applies deriveFrom itself)
    const bD = await LC.buildCtxInputs(liveOf([]), { schedule: {}, rangeStart: DAY, rangeEnd: DAY, fetchEastRoster: stubRoster });
    ok(bD.eastDerived.some((w) => w.surgeonId === "s5" && w.weekMonday === "2026-10-12") && bD.eastDerived.some((w) => w.surgeonId === "s5" && w.weekMonday === "2026-11-09"), "the derived weeks include Fierce's stated week before his deriveFrom (10/12), as the app's ctxInputs passes it: " + JSON.stringify(bD.eastDerived.map((w) => w.weekMonday)));
  }

  step("P41-C: the signed-in file fails closed");
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41-"));
    const put = (name, obj, raw) => { const f = path.join(tmp, name); fs.writeFileSync(f, raw !== undefined ? raw : JSON.stringify(obj), "utf8"); return f; };
    const good = { read_at: "2026-11-30T06:15:33Z", call_offers: [{ person_id: "s2", day: "2027-01-04", role_pref: "either", note: "x" }], call_periods: [{ id: "p", label: "Jan 2027 - Apr 2027", start_day: "2027-01-04", end_day: "2027-04-04", offers_close_at: "2026-11-23", publish_by: "2026-12-07", status: "closed", rules_only_ids: ["s5"], offer_modes: {} }], east_vacation_reviews: [{ person_id: "s1", start: "2027-03-04", end: "2027-03-22", decision: "away" }] };
    const r = LC.readSignedIn(put("good.json", good));
    eq([r.counts, r.offers[0], r.periods[0].end_day, r.eastVacationReviews[0].decision], [{ offers: 1, periods: 1, eastVacationReviews: 1 }, { person_id: "s2", day: "2027-01-04", role_pref: "either" }, "2027-04-04", "away"], "a good file reads; an offer keeps person / day / role only (its note is dropped)");
    ok(/^[0-9a-f]{64}$/.test(r.sha256) && !/s2|2027-01-04|either/.test(LC.signedInSummary(r)), "the summary names the hash and the counts, never a row: " + LC.signedInSummary(r));
    ok(LC.readSignedIn(put("bom.json", null, String.fromCharCode(0xFEFF) + JSON.stringify(good))).counts.offers === 1, "a leading BOM is dropped (the runtime decode)");
    const refused = (name, mut, re) => {
      const o = clone(good); mut(o);
      let msg = null; try { LC.readSignedIn(put(name, o)); } catch (e) { msg = e.message; }
      ok(msg && re.test(msg), name + " is refused: " + msg);
    };
    refused("no-offers.json", (o) => { delete o.call_offers; }, /call_offers' must be a list/);
    refused("periods-object.json", (o) => { o.call_periods = {}; }, /call_periods' must be a list/);
    refused("bad-role.json", (o) => { o.call_offers[0].role_pref = "any"; }, /role_pref is not/);
    refused("bad-day.json", (o) => { o.call_offers[0].day = "2027-02-30"; }, /no real day/);
    refused("bad-status.json", (o) => { o.call_periods[0].status = "open"; }, /status is not/);
    refused("bad-decision.json", (o) => { o.east_vacation_reviews[0].decision = "maybe"; }, /decision is not/);
    refused("backwards-range.json", (o) => { o.east_vacation_reviews[0].end = "2027-03-01"; }, /not a date range/);
    refused("extra-key.json", (o) => { o.user_profiles = []; }, /unknown key 'user_profiles'/);
    // 11/30 review: read_at reaches the SQL body (the audit row) - only a timestamp gets through, and it must be there
    refused("no-read-at.json", (o) => { delete o.read_at; }, /read_at must be the read's timestamp/);
    refused("read-at-dollar.json", (o) => { o.read_at = "2026-11-30 06:15:33$pub$; drop table x; --"; }, /read_at must be the read's timestamp/);
    refused("read-at-day.json", (o) => { o.read_at = "2026-11-30"; }, /read_at must be the read's timestamp/);
    const pgStamp = LC.readSignedIn(put("pg-stamp.json", Object.assign(clone(good), { read_at: "2026-11-29T23:41:26.08235+00:00" })));
    eq(pgStamp.readAt, "2026-11-29T23:41:26.08235+00:00", "the SQL editor's now() as json prints it reads");
    ok(Math.abs(LC.signedInAgeHours(pgStamp, Date.parse("2026-11-30T23:41:26.08235Z")) - 24) < 1e-6 && LC.signedInAgeHours(null) === null, "signedInAgeHours: hours since read_at (the tools warn past 24)");
    const notJson = put("not-json.json", null, '{"call_offers": [{"person_id": "s4", "note": secret-note}]');
    let msg = null; try { LC.readSignedIn(notJson); } catch (e) { msg = e.message; }
    ok(msg && /is not JSON/.test(msg) && !/secret|s4|person_id/.test(msg.split(notJson).join("")), "text that is not JSON is refused, and the message quotes none of it: " + msg);
  }

  step("P41-D: every publish names its own authorisation");
  {
    eq([PUB.tagFor("2026-11-29"), PUB.authNoteFor("2026-11-29")], ["publish-preview (Faraz, 2026-11-29)", "published from the command line on Faraz's authorisation of 2026-11-29"], "the tag and the note name the date");
    ok(/dry run - not authorised/.test(PUB.tagFor(null)) && /--apply needs --authorised/.test(PUB.authNoteFor(null)), "a dry run without a date says so in its tag and note");
    const T2 = PUB.tagFor("2026-11-29");
    const sql2 = PUB.publishSql(plan, FX.preview, { previewFile: "x.json", tag: T2, authNote: PUB.authNoteFor("2026-11-29"), authDate: "2026-11-29" });
    ok(sql2.indexOf("'" + T2 + "'") > 0 && sql2.indexOf(TAG) < 0 && sql2.indexOf("2026-09-23 overnight") < 0 && sql2.indexOf("2026-09-22 evening") < 0, "the SQL carries the run's tag and note, never the 9/23 ones");
    eq((sql2.match(/'publish-preview \(Faraz, 2026-11-29\)'/g) || []).length, (PUB.publishSql(plan, FX.preview, {}).match(/'publish-preview \(Faraz, 2026-09-23 overnight\)'/g) || []).length, "...in every place the default tag stood (updated_by, created_by, actor_name, the verify select)");
    const det = PUB.auditDetail(plan, FX.preview, { authNote: PUB.authNoteFor("2026-11-29"), authDate: "2026-11-29", allowOpen: [{ day: "2026-10-13", role: "primary" }], signedIn: { sha256: "a".repeat(64), readAt: "r", counts: { offers: 3, periods: 2, eastVacationReviews: 1 }, offers: [{ person_id: "s9" }] } });
    eq([det.authorised, det.allowedOpen, det.signedIn], ["2026-11-29", ["2026-10-13 primary"], { sha256: "a".repeat(64), readAt: "r", counts: { offers: 3, periods: 2, eastVacationReviews: 1 } }], "the audit detail names the date, the open slots and the signed-in file's hash / counts - never a row");
    ok(/authorisation of 2026-11-29/.test(det.note) && /authorisation of 2026-11-29/.test(det.summary), "the audit note and summary name this authorisation");
    const after2 = PUB.applyToLive(FX.live, plan, T2);
    ok(PUB.verifyApplied(plan, after2, T2).ok, "verify reads the run's own tag");
    ok(!PUB.verifyApplied(plan, after2).ok, "...and a row stamped with another tag is a problem");
    eq(PUB.validateArgs({ mode: "apply", authorised: null, allowOpen: null }, "2026-11-30").length, 1, "--apply without --authorised is refused");
    ok(/lies after today/.test(PUB.validateArgs({ mode: "apply", authorised: "2026-12-01", allowOpen: null }, "2026-11-30").join(" ")), "a date after today is refused");
    ok(/real YYYY-MM-DD/.test(PUB.validateArgs({ mode: "dry-run", authorised: "2026-11-31", allowOpen: null }, "2026-11-30").join(" ")), "a date that does not exist is refused");
    eq(PUB.validateArgs({ mode: "apply", authorised: "2026-11-29", allowOpen: "2026-10-13:primary" }, "2026-11-30"), [], "a past date and a good list pass");
    eq(PUB.validateArgs({ mode: "dry-run", authorised: null, allowOpen: null }, "2026-11-30"), [], "a dry run needs no date");
    // 11/30 review: an impossible month is a message, never a RangeError
    const imp = PUB.validateArgs({ mode: "dry-run", authorised: "2026-13-01", allowOpen: "2027-13-01:primary" }, "2026-11-30").join(" | ");
    ok(/--authorised wants a real YYYY-MM-DD/.test(imp) && /'2027-13-01:primary' is not YYYY-MM-DD/.test(imp), "an impossible month in --authorised / --allow-open is refused with its message: " + imp);
    // 11/30 review: a dry run without --authorised writes SQL that raises first - pasted into the SQL editor it publishes nothing
    const sqlDry = PUB.publishSql(plan, FX.preview, {});
    const iBody = sqlDry.indexOf("\nbegin\n");
    ok(iBody > 0 && sqlDry.slice(iBody + 7).startsWith("  raise exception 'PUBLISH_DRY_RUN") && sqlDry.indexOf("PUBLISH_DRY_RUN") < sqlDry.indexOf("insert into public.call_schedule_snapshots"), "an unauthorised dry run's DO block raises before its first statement");
    ok(!/PUBLISH_DRY_RUN/.test(sql2), "...a batch with --authorised carries no such raise (it is the batch --apply sends)");
    // the 11/30 re-review: a batch written while a gate FAILED raises first too (PUBLISH_REFUSED) - a dry run with --authorised
    // that would refuse, or a refused --apply, leaves no batch on disk that publishes when pasted
    const sqlRef = PUB.publishSql(plan, FX.preview, { tag: T2, authDate: "2026-11-29", gatesOk: false });
    const iBodyR = sqlRef.indexOf("\nbegin\n");
    ok(iBodyR > 0 && sqlRef.slice(iBodyR + 7).startsWith("  raise exception 'PUBLISH_REFUSED") && !/PUBLISH_DRY_RUN/.test(sqlRef), "a batch written while a gate failed raises first (PUBLISH_REFUSED)");
    ok(!/PUBLISH_REFUSED|PUBLISH_DRY_RUN/.test(PUB.publishSql(plan, FX.preview, { tag: T2, authDate: "2026-11-29", gatesOk: true })), "...authorised with every gate passed, it is the batch --apply sends");
    const pubSrcD = fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8");
    const iGates = pubSrcD.indexOf("const gatesOk = plan.ok && pc.ok && !!pf && pf.ok;"), iSqlW = pubSrcD.indexOf("const sql = publishSql(plan, preview, { previewFile, tag, authNote, authDate, allowOpen, signedIn, gatesOk });");
    ok(iGates > 0 && iSqlW > iGates && pubSrcD.split("const gatesOk = ").length === 2, "main() knows the gates before it writes the SQL, and passes them");
    const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41-workdir-")); // empty: no linked project, nothing to reach
    const r1 = runTool("publish-preview.js", ["--apply", "--workdir", workdir, "--preview", path.join(__dirname, "fixtures", "publish-synthetic-2026-10.json")]);
    ok(r1.status === 1 && /--apply needs --authorised/.test(r1.stderr) && !/live rows:/.test(r1.stdout) && !/TEST-STUB/.test(r1.stdout + r1.stderr), "the CLI refuses --apply without --authorised before reading anything: " + r1.status + " " + r1.stderr.slice(0, 160));
    const r2 = runTool("publish-preview.js", ["--authorised"]);
    ok(r2.status === 1 && /--authorised needs a value/.test(r2.stderr), "a flag missing its value is refused: " + r2.stderr.slice(0, 120));
  }

  step("P41-E: --allow-open must equal the milestone's open slots exactly");
  {
    const both = [{ day: "2026-10-13", role: "primary" }, { day: "2026-10-13", role: "backup" }];
    const pcOk = PUB.previewChecks(FX.preview, { allowOpen: both });
    ok(pcOk.ok && pcOk.allowedOpen.length === 2, "the fixture's two open slots, listed exactly: ok - " + JSON.stringify(pcOk.problems));
    ok(/--allow-open 2026-10-13 primary, 2026-10-13 backup/.test(PUB.renderPreflight(null, pcOk)), "the preflight text names them");
    const pcFew = PUB.previewChecks(FX.preview, { allowOpen: [both[0]] });
    ok(!pcFew.ok && /does not list: 2026-10-13:backup/.test(pcFew.problems.join(" ")), "one open slot not listed fails, naming it: " + JSON.stringify(pcFew.problems));
    const pcMore = PUB.previewChecks(FX.preview, { allowOpen: both.concat([{ day: "2026-10-14", role: "primary" }]) });
    ok(!pcMore.ok && /does not leave open: 2026-10-14:primary/.test(pcMore.problems.join(" ")), "a listed slot that is not open fails, naming it: " + JSON.stringify(pcMore.problems));
    const covered = clone(FX.preview); covered.diagnostics.uncovered = [];
    ok(!PUB.previewChecks(covered, { allowOpen: both }).ok, "a list when nothing is open fails (the list must match)");
    ok(PUB.previewChecks(covered).ok && !PUB.previewChecks(FX.preview).ok, "without the option nothing changed: no open slot passes, an open one fails");
    eq(PUB.parseAllowOpen("2027-01-10:primary, 2027-03-18:primary").list, [{ day: "2027-01-10", role: "primary" }, { day: "2027-03-18", role: "primary" }], "the list parses (spaces allowed)");
    ok(PUB.parseAllowOpen("2027-01-10:primary,2027-01-10:primary").errors.some((e) => /listed twice/.test(e)), "a slot listed twice is refused");
    ok(PUB.parseAllowOpen("2027-01-10:either").errors.length === 1 && PUB.parseAllowOpen("").errors.some((e) => /empty/.test(e)), "a role that is not primary / backup, and an empty list, are refused");
    // 11/30 review: the open slots of what gets WRITTEN must equal --allow-open too. A day planPublish refuses (an app edit
    // that landed after the preview) is skipped whole, so its open backup stays open although the preview filled it.
    const M1 = "2027-03-09", M2 = "2027-03-10";
    const pvE = { start: M1, end: M2, seed: 1, bestOf: 1, generatedAt: "2026-11-30T12:00:00Z", schedule: { [M1]: row("s2", "s3"), [M2]: row("s4", "s6") }, diagnostics: { hardViolations: [], uncovered: [] } };
    const liveE = [{ day: M1, primary_id: "s5", backup_id: null, primary_locked: false, backup_locked: false, source: "manual", external_cover: null, note: null, version: 2, updated_by: "s1" }];
    const plE = PUB.planPublish(pvE, liveE);
    ok(plE.ok && plE.refused.some((r) => r.day === M1) && plE.openSlots.some((o) => o.day === M1 && o.role === "backup"), "the app-edited day is refused and its backup stays open in the final state: " + JSON.stringify([plE.refused.map((r) => r.day + " " + r.role), plE.openSlots]));
    ok(PUB.previewChecks(pvE).ok, "...while the preview itself leaves nothing open (check (a) passes)");
    const ctxE = R.buildContext(SA.seedToContextInput(seed, { eastDerived: [], eastFeedCoverage: null, eastBusyDays: {}, schedule: plE.final, today: "2026-11-30" }));
    const pfE = PUB.preflight(ctxE, plE, []);
    ok(!pfE.ok && pfE.openNotAllowed.includes(M1 + ":backup"), "the preflight fails on the open slot no --allow-open lists: " + JSON.stringify(pfE.openNotAllowed));
    ok(/left open, not listed: 2027-03-09:backup/.test(PUB.renderPreflight(pfE, PUB.previewChecks(pvE))), "...and says which");
    const pfE2 = PUB.preflight(ctxE, plE, [], { allowOpen: [{ day: M1, role: "backup" }, { day: M2, role: "primary" }] });
    eq([pfE2.openNotAllowed, pfE2.allowedNotOpen], [[], [M2 + ":primary"]], "an --allow-open slot that is not open as written is named too");
  }

  step("P41-F: the plan conversion - held rows, sources, the real rules, the release, fill-open-only");
  {
    const D = ["2027-03-29", "2027-03-30", "2027-03-31"]; // Mon - Wed of a derived primary week for Fierce
    const plan41 = { range: [D[0], D[2]], schedule: {
      [D[0]]: { primary: "s5", backup: "s3", primaryLocked: true },
      [D[1]]: { primary: "s5", backup: "s1", primaryLocked: true, backupLocked: true },
      [D[2]]: { primary: "s5", backup: "s2" }
    } };
    const ph = LC.planHeld(plan41, {}, D[0], D[2]);
    eq(ph.problems, [], "a complete plan over an unpublished range holds");
    eq([ph.held[D[1]].primary, ph.held[D[1]].backupLocked, ph.held[D[2]].primaryLocked, ph.held[D[0]].source], ["s5", true, false, null], "held rows keep holders and lock flags; no source yet");
    const probs = (p, live) => LC.planHeld(p, live || {}, D[0], D[2]).problems.join(" | ");
    ok(/no entry for 2027-03-31/.test(probs({ range: plan41.range, schedule: { [D[0]]: plan41.schedule[D[0]], [D[1]]: plan41.schedule[D[1]] } })), "a missing day is a problem");
    ok(/outside/.test(probs({ range: plan41.range, schedule: Object.assign({ "2027-04-01": { primary: "s2", backup: "s3" } }, plan41.schedule) })), "a day outside the range is a problem");
    ok(/unknown key 'note'/.test(probs({ range: plan41.range, schedule: Object.assign({}, plan41.schedule, { [D[2]]: { primary: "s5", backup: "s2", note: "x" } }) })), "an unknown key is a problem (a note would land in an anon-readable column)");
    ok(/lock on an open slot/.test(probs({ range: plan41.range, schedule: Object.assign({}, plan41.schedule, { [D[2]]: { primary: null, backup: "s2", primaryLocked: true } }) })), "a lock on an open slot is a problem");
    ok(/already exists/.test(probs(plan41, { [D[1]]: row("s5", "s1") })), "a live row inside the range is a problem (the conversion publishes into an unpublished range only)");
    ok(/is not 2027-03-29\.\.2027-03-31/.test(probs({ range: ["2027-03-28", D[2]], schedule: plan41.schedule })), "a plan range that differs is a problem");
    // the rules context: Fierce's derived primary week (the seed's rules), the held plan as the schedule
    const held = ph.held;
    const derived = [{ surgeonId: "s5", weekMonday: D[0], silvisRole: "primary", source: "list" }];
    const mkP = (schedule) => R.buildContext(SA.seedToContextInput(seed, { eastDerived: derived, eastFeedCoverage: { from: "2027-03-29", to: "2027-04-04" }, eastBusyDays: {}, schedule, rangeStart: D[0], rangeEnd: D[2], today: "2026-11-30" }));
    const ctx0 = mkP(Object.assign({}, held));
    ok(ctx0.derivedByDay && ctx0.derivedByDay[D[0]] && ctx0.derivedByDay[D[0]].primary === "s5", "the rules read the derived week");
    const counts = LC.assignPlanSources(ctx0, held, D[0], D[2]);
    eq([held[D[0]].source, held[D[1]].source, held[D[2]].source], ["east-derived", "manual", "generated"], "sources: the derived surgeon's own lock -> east-derived; a hand lock (Khan's backup) -> manual; no lock -> generated");
    eq(counts, { manual: 1, "east-derived": 1, generated: 1, own: 0 }, "the counts");
    const own = LC.planHeld({ range: plan41.range, schedule: Object.assign({}, plan41.schedule, { [D[2]]: { primary: "s5", backup: "s2", source: "import" } }) }, {}, D[0], D[2]).held;
    LC.assignPlanSources(ctx0, own, D[0], D[2]);
    eq(own[D[2]].source, "import", "a plan entry's own valid source is kept");
    // the real rules over the held plan: plant an UNLOCKED Acton primary on a Tuesday (hard-never-weekday, no notice)
    const TUE = "2027-03-30";
    const planB = { range: [TUE, TUE], schedule: { [TUE]: { primary: "s3", backup: "s2" } } };
    const heldB = LC.planHeld(planB, {}, TUE, TUE).held;
    const ctxB = R.buildContext(SA.seedToContextInput(seed, { eastDerived: [], eastFeedCoverage: { from: TUE, to: TUE }, eastBusyDays: {}, schedule: Object.assign({}, heldB), rangeStart: TUE, rangeEnd: TUE, today: "2026-11-30" }));
    LC.assignPlanSources(ctxB, heldB, TUE, TUE);
    const rej = LC.rejectedSlots(ctxB, heldB, {}, TUE, TUE);
    ok(rej.length === 1 && rej[0].day === TUE && rej[0].role === "primary" && rej[0].id === "s3" && rej[0].hard.some((h) => /hard-never-weekday/.test(h)), "the rejected slot is found with its hard reasons: " + JSON.stringify(rej));
    const lockedB = clone(heldB); lockedB[TUE].primaryLocked = true;
    eq(LC.rejectedSlots(R.buildContext(SA.seedToContextInput(seed, { eastDerived: [], eastFeedCoverage: { from: TUE, to: TUE }, eastBusyDays: {}, schedule: lockedB, rangeStart: TUE, rangeEnd: TUE, today: "2026-11-30" })), lockedB, {}, TUE, TUE), [], "a LOCKED holder is a fact (a lock violation), never a rejected slot");
    const alts = LC.alternativesFor(ctxB, heldB, TUE, "primary", "s3");
    ok(alts.length >= 4 && alts.every((a, i) => i === 0 || !(a.ok && !alts[i - 1].ok)) && !alts.some((a) => a.id === "s3"), "alternatives: everyone but the rejected holder, eligible first: " + JSON.stringify(alts.map((a) => a.id + (a.ok ? "+" : "-"))));
    const rel = LC.releaseSlots(heldB, rej);
    eq([rel.length, heldB[TUE].primary, heldB[TUE].backup, heldB[TUE].source], [1, null, "s2", "generated"], "the release opens exactly that slot");
    // fill-open-only over the held plan keeps every held slot byte for byte and only fills what is open
    const ctxG = mkP(Object.assign({}, held));
    const g = G.generate(ctxG, D[0], D[2], { seed: 1, bestOf: 2, respectLocks: true, fillOpenOnly: true });
    ok(D.every((d) => ["primary", "backup"].every((r) => g.schedule[d][r] === held[d][r] && !!g.schedule[d][r + "Locked"] === !!held[d][r + "Locked"]) && D.every((d) => g.schedule[d].source === held[d].source)), "fill-open-only returns the plan unchanged - holders, lock flags and sources: " + JSON.stringify(D.map((d) => g.schedule[d])));
    eq(g.diagnostics.mode, "fill-open-only", "the run's mode");
    // ...and fills only what is open (11/30 review: the plan above holds every slot, so "only open" was never exercised)
    const heldO = clone(held); heldO[D[2]].backup = null;
    const gO = G.generate(mkP(Object.assign({}, heldO)), D[0], D[2], { seed: 1, bestOf: 2, respectLocks: true, fillOpenOnly: true });
    ok(D.every((d) => ["primary", "backup"].every((r) => (d === D[2] && r === "backup") || (gO.schedule[d][r] === heldO[d][r] && !!gO.schedule[d][r + "Locked"] === !!heldO[d][r + "Locked"]))), "with one slot open, every held slot is kept byte for byte: " + JSON.stringify(D.map((d) => gO.schedule[d])));
    ok(!!gO.schedule[D[2]].backup || (gO.diagnostics.uncovered || []).some((u) => u.day === D[2] && u.role === "backup"), "...and the open slot is filled, or reported open: " + JSON.stringify([gO.schedule[D[2]], gO.diagnostics.uncovered]));
  }

  step("P41-G: the preview script's plan path - the hash first (either case), convertPlan, no backfill, private files");
  {
    const gen = fs.readFileSync(path.join(REPO, "scripts", "preview-generate.js"), "utf8");
    const iSha = gen.indexOf("sha !== a.planSha256"), iParse = gen.indexOf("plan = JSON.parse(planText)");
    ok(iSha > 0 && iParse > iSha, "the plan's sha256 is compared before the plan is parsed");
    ok(/LC\.convertPlan\(input, FROM_PLAN\.plan, liveMap, START, END, \{ releaseRejected: ARGS\.releaseRejected, keepPlanLocks: ARGS\.keepPlanLocks/.test(gen), "a plan run is scripts/live-ctx.js convertPlan (P41-H), given both flags");
    ok(/if \(!cv\.ok\) \{[^\n]*throw new Error/.test(gen) && gen.indexOf("if (!cv.ok)") < gen.indexOf("fs.writeFileSync(OUT"), "a stopped conversion throws before anything is written");
    eq(gen.split("G.generate(ctx, START, END").length - 1, 1, "the script's own milestone generate is the rules-only one (the plan's run is convertPlan's)");
    ok(/--from-plan and --backfill do not go together/.test(gen) && /--from-plan needs --plan-sha256/.test(gen), "--from-plan needs its hash and refuses --backfill");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41g-"));
    const pf = path.join(tmp, "plan.json"); fs.writeFileSync(pf, JSON.stringify({ range: ["2027-03-29", "2027-03-31"], schedule: {} }), "utf8");
    const r1 = runTool("preview-generate.js", ["--from-plan", pf]);
    ok(r1.status === 1 && /--from-plan needs --plan-sha256/.test(r1.stderr), "no hash -> refused before any read: " + r1.stderr.slice(0, 120));
    const r2 = runTool("preview-generate.js", ["--from-plan", pf, "--plan-sha256", "0".repeat(64)]);
    ok(r2.status === 1 && /the plan's sha256 is [0-9a-f]{64}, not the --plan-sha256 given/.test(r2.stderr), "a wrong hash -> refused before any read: " + r2.stderr.slice(0, 160));
    const r3 = runTool("preview-generate.js", ["--release-rejected"]);
    ok(r3.status === 1 && /need --from-plan/.test(r3.stderr), "--release-rejected alone is refused");
    const r3k = runTool("preview-generate.js", ["--keep-plan-locks"]);
    ok(r3k.status === 1 && /need --from-plan/.test(r3k.stderr), "--keep-plan-locks alone is refused");
    // 11/30 review: PowerShell's Get-FileHash prints the hash in capitals and PS 5.1 saves a byte-order mark - both pass
    const bomPlan = path.join(tmp, "bom-plan.json");
    fs.writeFileSync(bomPlan, String.fromCharCode(0xFEFF) + JSON.stringify({ range: ["2027-03-29", "2027-03-31"], schedule: {} }), "utf8");
    const bomSha = require("crypto").createHash("sha256").update(fs.readFileSync(bomPlan)).digest("hex");
    const r8 = runTool("preview-generate.js", ["--from-plan", bomPlan, "--plan-sha256", bomSha.toUpperCase(), "--out", path.join(tmp, "bom.md")]);
    ok(r8.status === 1 && /TEST-STUB: no network/.test(r8.stdout + r8.stderr) && !/sha256 is|is not JSON|has no range/.test(r8.stderr), "a plan with a byte-order mark and its hash in capitals get past the checks to the first read (stubbed): " + r8.stderr.slice(0, 200));
    // 11/30 review: the private files never into a checkout - refused before anything is read
    const r4 = runTool("preview-generate.js", ["--from-plan", path.join(__dirname, "fixtures", "publish-synthetic-2026-10.json"), "--plan-sha256", "0".repeat(64)]);
    ok(r4.status === 1 && /--from-plan .* lies inside the git checkout/.test(r4.stderr) && !/sha256 is/.test(r4.stderr), "a plan inside the repo is refused before it is read: " + r4.stderr.slice(0, 200));
    const r5 = runTool("preview-generate.js", ["--signed-in", path.join(REPO, "docs", "silvis-seed.json")]);
    ok(r5.status === 1 && /--signed-in .* lies inside the git checkout/.test(r5.stderr), "a signed-in file inside the repo is refused: " + r5.stderr.slice(0, 200));
    const siFile = path.join(tmp, "si.json"); fs.writeFileSync(siFile, "{}", "utf8");
    const inRepoOut = path.join(REPO, "docs", "PREVIEW-p41-test-never-written.md");
    const r6 = runTool("preview-generate.js", ["--signed-in", siFile, "--out", inRepoOut]);
    ok(r6.status === 1 && /--out .* lies inside the git checkout/.test(r6.stderr) && !fs.existsSync(inRepoOut), "with --signed-in an --out inside the repo is refused, nothing written: " + r6.stderr.slice(0, 200));
    const r6p = runTool("preview-generate.js", ["--from-plan", pf, "--plan-sha256", require("crypto").createHash("sha256").update(fs.readFileSync(pf)).digest("hex"), "--out", inRepoOut]);
    ok(r6p.status === 1 && /--out .* lies inside the git checkout/.test(r6p.stderr) && !fs.existsSync(inRepoOut), "...and with --from-plan");
    const r7 = runTool("preview-generate.js", ["--out", path.join(tmp, "plain.md")]);
    ok(r7.status === 1 && /TEST-STUB: no network/.test(r7.stdout + r7.stderr), "control: a plain run gets past its arguments to the first read (stubbed)");
  }

  step("P41-H: convertPlan - the plan conversion end to end on a small synthetic world");
  {
    const dayList = (a, b) => { const out = []; for (let d = a; d <= b; d = new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10)) out.push(d); return out; };
    const W = ["a", "b", "c", "d", "e"];
    const wRoster = W.map((id) => ({ id, name: id.toUpperCase(), code: id.toUpperCase().repeat(3), active: true }));
    const wRules = (extra) => Object.assign({ a: {}, b: {}, c: {}, d: {}, e: {} }, extra || {});
    const wInput = (rules, extra) => Object.assign({ roster: wRoster, surgeonRules: rules, groupRules: { defaultMonthlyCap: { preferred: 7 } }, holidays: {}, timeOffRows: [], availabilityRows: [], schedule: {}, eastBusyDays: {}, eastForecast: {}, eastOverrides: {}, eastDerived: [], eastFeedCoverage: null, eastVacationRanges: {}, today: "2026-11-30" }, extra || {});
    // a rotation: primary and backup cycle through a..e, two apart (nobody in both roles, nobody two days running)
    const rotation = (a, b, over) => { const s = {}; dayList(a, b).forEach((d, i) => { s[d] = { primary: W[i % 5], backup: W[(i + 2) % 5] }; }); return { range: [a, b], schedule: Object.assign(s, over || {}) }; };
    const GO = { seed: 3, bestOf: 4 };
    const conv = (rules, plan, opts, extra) => LC.convertPlan(wInput(rules, extra), plan, {}, plan.range[0], plan.range[1], Object.assign({}, GO, opts || {}));
    // 1. a clean plan: kept byte for byte by a fill-open-only run (a spy on generate), nothing moved
    let seenOpts = null;
    const spy = (ctx, s, e, o) => { seenOpts = o; return G.generate(ctx, s, e, o); };
    const p1 = rotation("2027-03-01", "2027-03-07");
    const c1 = conv(wRules(), p1, { generate: spy });
    ok(c1.ok && c1.stage === "done" && seenOpts && seenOpts.fillOpenOnly === true && seenOpts.respectLocks === true, "a clean plan converts; generate ran { fillOpenOnly: true, respectLocks: true }: " + JSON.stringify([c1.stage, c1.problems, seenOpts]));
    ok(dayList("2027-03-01", "2027-03-07").every((d) => c1.out[d].primary === p1.schedule[d].primary && c1.out[d].backup === p1.schedule[d].backup && c1.out[d].source === "generated"), "...the output is the plan, every day 'generated'");
    eq([c1.fromPlan.moved, c1.fromPlan.sourceChanges, c1.fromPlan.rejected, c1.fromPlan.released], [[], [], [], []], "...nothing moved, rejected or released");
    // 2. the result is judged again: a run that changes a held slot stops at 'output' (nothing is written then)
    const meddle = (ctx, s, e, o) => { const r = G.generate(ctx, s, e, o); r.schedule["2027-03-03"] = Object.assign({}, r.schedule["2027-03-03"], { backup: "a" }); return r; };
    const c2 = conv(wRules(), p1, { generate: meddle });
    ok(!c2.ok && c2.stage === "output" && c2.problems.some((p) => /^2027-03-03 backup: the plan's e came out as a - a held slot must be kept byte for byte/.test(p)), "a run that changes a held slot stops at 'output': " + JSON.stringify(c2.problems));
    const c9 = LC.convertPlan(wInput(wRules()), p1, { "2027-03-03": { primary: "a", backup: "b" } }, "2027-03-01", "2027-03-07", GO);
    ok(!c9.ok && c9.stage === "plan" && /already exists/.test(c9.problems.join(" ")), "a live row inside the range stops at 'plan'");
    // 3. a hard cap: B (cap 2) holds 3 of the plan's primaries. Judged with the others held, all 3 are rejected; ONE is
    //    released - the latest - and the other two stay (the old release-all opened all three)
    const p3 = rotation("2027-03-01", "2027-03-15"); // B primary 3/2, 3/7, 3/12
    const cap = wRules({ b: { monthlyCap: { primary: 2 } } });
    const c3n = conv(cap, p3);
    ok(!c3n.ok && c3n.stage === "rejected" && c3n.fromPlan.rejected.length === 3 && c3n.fromPlan.rejected.every((x) => x.id === "b" && x.hard.some((h) => /^monthly-cap/.test(h))), "without --release-rejected: stops at 'rejected', all three listed: " + JSON.stringify(c3n.fromPlan.rejected.map((x) => x.day + " " + x.hard.join(","))));
    ok(c3n.fromPlan.rejected.every((x) => Array.isArray(x.nearest) && x.nearest.length > 0 && !x.nearest.some((n2) => n2.id === "b")), "...each with its nearest alternatives (never the rejected holder)");
    const c3 = conv(cap, p3, { releaseRejected: true });
    ok(c3.ok, "with it: ok - " + JSON.stringify(c3.problems));
    eq(c3.fromPlan.released.map((x) => [x.step, x.day, x.role, x.from, x.leftRejected]), [[1, "2027-03-12", "primary", "b", 0]], "ONE release - the latest of the three - and none rejected after it");
    ok(c3.out["2027-03-02"].primary === "b" && c3.out["2027-03-07"].primary === "b" && c3.out["2027-03-12"].primary !== "b", "B keeps 3/2 and 3/7; 3/12 is refilled by someone else (or left open)");
    ok(c3.fromPlan.moved.length === 1 && c3.fromPlan.moved[0].day === "2027-03-12" && c3.fromPlan.moved[0].from === "b" && c3.fromPlan.moved[0].why === "released", "moved names the released slot, measured against the plan as written: " + JSON.stringify(c3.fromPlan.moved));
    // 4. a run limit: C (2 primaries running at most) holds 4 in a row - the release that leaves none rejected, the later of the two
    const p4 = rotation("2027-03-08", "2027-03-14", { "2027-03-09": { primary: "c", backup: "a" }, "2027-03-10": { primary: "c", backup: "b" }, "2027-03-11": { primary: "c", backup: "d" }, "2027-03-12": { primary: "c", backup: "e" } });
    const c4 = conv(wRules({ c: { maxConsecutiveDays: 2 } }), p4, { releaseRejected: true });
    eq([c4.ok, c4.fromPlan.rejected.length, c4.fromPlan.released.map((x) => x.day + " " + x.role + " " + x.leftRejected)], [true, 4, ["2027-03-11 primary 0"]], "4 in a row against a limit of 2: all 4 rejected, ONE released (3/10 and 3/11 each leave none; the later)");
    // 5. the rules' "already held" reading is the LIVE rows: D (never Tue within 56 days' notice) on Tue 1/5 is a NEW
    //    placement - nothing is on file - so it is rejected; read with the plan itself as held it would pass
    const notice = wRules({ d: { hardNeverWeekdays: ["Tue"], hardNeverWeekdaysNoticeDays: 56 } });
    const p5 = rotation("2027-01-04", "2027-01-06", { "2027-01-05": { primary: "d", backup: "a" } });
    const c5 = conv(notice, p5);
    ok(!c5.ok && c5.stage === "rejected" && c5.fromPlan.rejected.length === 1 && c5.fromPlan.rejected[0].hard.includes("hard-never-weekday:Tue"), "a new Tue inside the notice is rejected: " + JSON.stringify(c5.fromPlan.rejected));
    const ctxHeld = R.buildContext(wInput(notice, { schedule: Object.assign({}, LC.planHeld(p5, {}, "2027-01-04", "2027-01-06").held) }));
    ok(R.eligibility(ctxHeld, "2027-01-05", "primary", "d").ok, "control: with the plan itself read as held the same slot passes (soft) - the reading the conversion must not take");
    // 6. the plan's LOCKS are judged: the same Tue locked carries a conflict. Undeclared stops (even with the flag); declared
    //    stops without --keep-plan-locks; declared + the flag converts and lists it
    const p6 = rotation("2027-01-04", "2027-01-06", { "2027-01-05": { primary: "d", backup: "a", primaryLocked: true } });
    const c6a = conv(notice, p6, { keepPlanLocks: true });
    ok(!c6a.ok && c6a.stage === "locks" && /does not declare/.test(c6a.problems.join(" ")) && c6a.fromPlan.lockConflicts[0].undeclared.includes("hard-never-weekday:Tue"), "an undeclared lock conflict stops even with --keep-plan-locks: " + JSON.stringify(c6a.problems));
    const declare = (reasons) => Object.assign({}, p6, { lockViolationsKept: [{ day: "2027-01-05", role: "primary", id: "d", reasons }] });
    const c6b = conv(notice, declare(["hard-never-weekday:Tue"]));
    ok(!c6b.ok && c6b.stage === "locks" && /--keep-plan-locks/.test(c6b.problems.join(" ")), "declared, without the flag: stops and names the flag");
    const c6c = conv(notice, declare(["hard-never-weekday:Tue"]), { keepPlanLocks: true });
    ok(c6c.ok && c6c.fromPlan.lockConflicts.length === 1 && c6c.fromPlan.lockConflicts[0].undeclared.length === 0 && c6c.out["2027-01-05"].primary === "d" && c6c.out["2027-01-05"].primaryLocked === true, "declared + --keep-plan-locks: converts, the lock kept and listed: " + JSON.stringify(c6c.problems));
    eq(c6c.fromPlan.sources, { manual: 1, "east-derived": 0, generated: 2, own: 0 }, "the hand lock's day is 'manual'");
    const c6d = conv(notice, declare(["hard-never-weekday:Tue", "max-consecutive:9"]), { keepPlanLocks: true });
    eq([c6d.ok, c6d.fromPlan.declaredUnused], [true, [{ day: "2027-01-05", role: "primary", id: "d", reasons: ["max-consecutive:9"] }]], "a declared reason the rules no longer find is reported, not fatal");
    const badDecl = (lv, re) => { const c = conv(notice, Object.assign({}, p6, { lockViolationsKept: lv }), { keepPlanLocks: true }); ok(!c.ok && c.stage === "plan" && re.test(c.problems.join(" ")), "lockViolationsKept " + JSON.stringify(lv) + " is a plan problem: " + JSON.stringify(c.problems)); };
    badDecl({}, /is not a list/);
    badDecl([{ day: "2027-01-05", role: "primary", id: "d", reasons: [] }], /is not \{ day/);
    badDecl([{ day: "2027-01-04", role: "primary", id: "a", reasons: ["x"] }], /does not hold locked/);
    // 7. a derived primary week for E: an open plan slot on it is seeded locked by the run - moved names the holder AND the
    //    new lock; a day with both slots open changes source; an unlocked E slot in his derived role is listed
    const derived = { eastDerived: [{ surgeonId: "e", weekMonday: "2027-03-15", silvisRole: "primary", source: "list" }] };
    const p7 = rotation("2027-03-15", "2027-03-18", { "2027-03-15": { primary: "e", backup: "a", primaryLocked: true }, "2027-03-16": { primary: null, backup: "b" }, "2027-03-17": { primary: "e", backup: "c" }, "2027-03-18": { primary: null, backup: null } });
    const c7 = conv(wRules({ e: { eastFeed: { enabled: true, deriveFrom: "2026-11-01" } } }), p7, {}, derived);
    ok(c7.ok, "ok: " + JSON.stringify(c7.problems));
    eq(c7.fromPlan.moved.filter((m) => m.role === "primary"), [
      { day: "2027-03-16", role: "primary", from: null, to: "e", lockedFrom: false, lockedTo: true, why: "derived" },
      { day: "2027-03-18", role: "primary", from: null, to: "e", lockedFrom: false, lockedTo: true, why: "derived" }
    ], "the open derived slots: OPEN -> E and unlocked -> LOCKED, both named");
    ok(c7.fromPlan.moved.some((m) => m.day === "2027-03-18" && m.role === "backup" && m.from === null && !!m.to && m.why === "filled"), "the open backup beside it is filled: " + JSON.stringify(c7.fromPlan.moved));
    eq(c7.fromPlan.sourceChanges, [{ day: "2027-03-18", from: "generated", to: "east-derived" }], "the day the run built whole changes source (the day with a held backup keeps its own)");
    eq([c7.fromPlan.seededLocks.map((x) => x.day + " " + x.role + " " + x.id), c7.fromPlan.derivedUnlocked, c7.fromPlan.sources], [["2027-03-16 primary e", "2027-03-18 primary e"], [{ day: "2027-03-17", role: "primary", id: "e" }], { manual: 0, "east-derived": 1, generated: 3, own: 0 }], "the seeded locks, the unlocked derived slot and the sources");
    // 8. the plan's own soft terms and over-7 days are reported: A holds 8 March primaries (the group's soft limit 7)
    const aDays = ["2027-03-01", "2027-03-05", "2027-03-09", "2027-03-13", "2027-03-17", "2027-03-21", "2027-03-25", "2027-03-29"];
    const p8 = { range: ["2027-03-01", "2027-03-31"], schedule: {} };
    const others = ["b", "c", "d", "e"]; let k8 = 0;
    dayList("2027-03-01", "2027-03-31").forEach((d) => { const prim = aDays.includes(d) ? "a" : others[k8++ % 4]; let bk = others[(k8 + 1) % 4]; if (bk === prim) bk = others[(k8 + 2) % 4]; p8.schedule[d] = { primary: prim, backup: bk }; });
    const c8 = conv(wRules(), p8);
    ok(c8.ok, "ok: " + JSON.stringify(c8.problems));
    eq(c8.fromPlan.overSoftLimit.map((x) => [x.day, x.id, x.count]), [["2027-03-29", "a", 8]], "over the soft limit, read against the LIVE rows: A's 8th primary");
    eq(c8.fromPlan.overSoftLimitRun, [], "...the run's own list, read against its input (which holds the plan), names none - why the live reading");
    eq(c8.result.diagnostics.overSoftLimit, c8.fromPlan.overSoftLimit, "...and the live reading is what the preview's diagnostics carry (the publish's audit row reads it)");
    ok(c8.fromPlan.softTerms.some((t) => t.id === "a" && /^over-preferred-cap/.test(t.reason) && t.plan === true), "the plan's own soft terms are collected: " + JSON.stringify(c8.fromPlan.softTerms.slice(0, 3)));
    eq(c8.result.diagnostics.softPenalties.filter((t) => t.plan === true).length, c8.fromPlan.softTerms.length, "...and appended to the run's softPenalties, marked plan: true");
    ok(/taper/.test(c8.fromPlan.softTermsReading), "...and say they are raw (the generator's taper is not applied to them)");
    // 9. (the 11/30 re-review) the locks are judged on the RESULT. (a) A cap: B (cap 2) holds two LOCKED primaries and an
    //    unlocked third - as written the locks read over the cap, the release takes the unlocked one, and on the result the
    //    locks are clean: no flag, no declaration needed (it stopped at 'locks' before); the as-written reading is kept
    const pCap = rotation("2027-03-01", "2027-03-15", { "2027-03-02": { primary: "b", backup: "d", primaryLocked: true }, "2027-03-07": { primary: "b", backup: "d", primaryLocked: true } });
    const cCap = conv(cap, pCap, { releaseRejected: true });
    ok(cCap.ok && cCap.fromPlan.lockConflicts.length === 0 && cCap.fromPlan.lockConflictsAsWritten.length === 2 && cCap.fromPlan.released.map((x) => x.day).join() === "2027-03-12", "a cap: the two locks read over it as written, the release takes the unlocked third, the result's locks are clean - no flag needed: " + JSON.stringify([cCap.stage, cCap.problems, cCap.fromPlan.lockConflictsAsWritten.map((x) => x.day + " " + x.reasons.join(",")), cCap.fromPlan.released.map((x) => x.day)]));
    // (b) a conflict that appears only once a slot is released: C (no lone weekend day, never a Sunday) holds Sat 3/6 LOCKED
    //     and Sun 3/7 unlocked - the Sunday is released and the Saturday lock is alone. Declared, it still needs
    //     --keep-plan-locks (before, the early reading saw no conflict and it was published without the flag)
    const lone = wRules({ c: { noLoneWeekendDay: true, hardNeverWeekdays: ["Sun"] } });
    const pLone = { range: ["2027-03-01", "2027-03-07"], schedule: { "2027-03-01": { primary: "a", backup: "b" }, "2027-03-02": { primary: "b", backup: "d" }, "2027-03-03": { primary: "d", backup: "e" }, "2027-03-04": { primary: "e", backup: "a" }, "2027-03-05": { primary: "a", backup: "b" }, "2027-03-06": { primary: "c", backup: "d", primaryLocked: true }, "2027-03-07": { primary: "c", backup: "e" } },
      lockViolationsKept: [{ day: "2027-03-06", role: "primary", id: "c", reasons: ["lone-weekend-day:Sat"] }] };
    const cLone = conv(lone, pLone, { releaseRejected: true });
    ok(!cLone.ok && cLone.stage === "locks" && /--keep-plan-locks/.test(cLone.problems.join(" ")) && cLone.fromPlan.lockConflicts.some((x) => x.day === "2027-03-06" && x.reasons.includes("lone-weekend-day:Sat")) && cLone.fromPlan.released.some((x) => x.day === "2027-03-07"), "a conflict that appears once the Sunday is released stops the run without --keep-plan-locks: " + JSON.stringify([cLone.stage, cLone.problems, cLone.fromPlan.lockConflicts, cLone.fromPlan.lockConflictsAsWritten]));
    const cLoneK = conv(lone, pLone, { releaseRejected: true, keepPlanLocks: true });
    ok(cLoneK.ok && cLoneK.fromPlan.declaredUnused.length === 0 && cLoneK.fromPlan.lockConflicts.length === 1, "...with it the run converts and the declaration is used: " + JSON.stringify([cLoneK.stage, cLoneK.problems, cLoneK.fromPlan.declaredUnused]));

    step("P41-J: the publish gate and a --from-plan preview - its locks pass only as far as the conversion kept them");
    const toPreview = (c, plan) => ({ start: plan.range[0], end: plan.range[1], seed: 3, bestOf: 4, generatedAt: "2026-11-30T12:00:00Z", schedule: c.result.schedule, diagnostics: c.result.diagnostics, fromPlan: c.fromPlan });
    const gateOf = (rules, c, plan, extra) => { const pv = toPreview(c, plan); const pl = PUB.planPublish(pv, []); const ctxP = R.buildContext(wInput(rules, Object.assign({ schedule: pl.final }, extra || {}))); return { pv, pl, pf: PUB.preflight(ctxP, pl, [], { keptLocks: PUB.keptLocksOf(pv.fromPlan) }) }; };
    // (i) a clean plan lock passes; a vacation entered AFTER the conversion fails it (it passed as a "locked fact" before)
    const p11 = rotation("2027-03-01", "2027-03-07");
    p11.schedule["2027-03-03"] = Object.assign({}, p11.schedule["2027-03-03"], { primaryLocked: true });
    const c11 = conv(wRules(), p11);
    ok(c11.ok && c11.fromPlan.lockConflicts.length === 0, "the plan converts clean, its lock included: " + JSON.stringify(c11.problems));
    const g11 = gateOf(wRules(), c11, p11);
    ok(g11.pl.ok && g11.pf.ok, "the preflight passes it: " + JSON.stringify([g11.pl.aborts, g11.pf.hardRemaining, g11.pf.unkeptLocks]));
    const lockHolder = p11.schedule["2027-03-03"].primary;
    const g11v = gateOf(wRules(), c11, p11, { timeOffRows: [{ person_id: lockHolder, start_date: "2027-03-03", end_date: "2027-03-03", kind: "vacation" }] });
    ok(!g11v.pf.ok && g11v.pf.unkeptLocks.some((x) => x.day === "2027-03-03" && x.reasons.some((r) => /^time-off:/.test(r))) && !g11v.pf.lockedFacts.some((x) => x.day === "2027-03-03"), "a vacation entered after the conversion on the plan's lock FAILS the preflight - not a 'locked fact': " + JSON.stringify([g11v.pf.unkeptLocks, g11v.pf.lockedFacts]));
    ok(/PLAN LOCK NOT KEPT: 2027-03-03 primary/.test(PUB.renderPreflight(g11v.pf, PUB.previewChecks(g11v.pv))) && /preflight result: FAIL/.test(PUB.renderPreflight(g11v.pf, PUB.previewChecks(g11v.pv))), "...and the preflight text says so");
    // (ii) a conflict the conversion kept (declared + --keep-plan-locks) passes as a locked fact
    const g6 = gateOf(notice, c6c, declare(["hard-never-weekday:Tue"]));
    ok(g6.pf.ok && g6.pf.lockedFacts.some((x) => x.day === "2027-01-05" && x.conflicts.includes("hard-never-weekday:Tue")) && !g6.pf.unkeptLocks.length, "a conflict the conversion kept passes as a locked fact: " + JSON.stringify([g6.pf.hardRemaining, g6.pf.unkeptLocks]));
    // (iii) keptLocksOf: the plan's kept locks and the run's seeded ones; no fromPlan -> null (locks on file stay facts)
    const kl = PUB.keptLocksOf({ lockConflicts: [{ day: "2027-01-05", role: "primary", id: "d", reasons: ["x"] }], seededLocks: [{ day: "2027-03-16", role: "primary", id: "e", reasons: [] }] });
    eq([kl.size, Array.from(kl.get("2027-01-05|primary|d")), Array.from(kl.get("2027-03-16|primary|e"))], [2, ["x"], []], "keptLocksOf: the kept conflicts and the seeded locks");
    eq(PUB.keptLocksOf(undefined), null, "...and null for a preview not built from a plan");
    ok(fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8").includes("pf = preflight(ctxInfo.ctx, plan, ctxInfo.notes, { allowOpen, keptLocks: keptLocksOf(preview.fromPlan) });"), "main() hands the preflight the kept locks of a --from-plan preview");
  }

  step("P41-I: private files - the signed-in rows, a plan and what is built from them stay out of every git checkout");
  {
    const tree = LC.gitTreeOf(REPO);
    ok(tree && fs.existsSync(path.join(tree, ".git")), "the repo is a checkout: " + tree);
    eq(LC.gitTreeOf(path.join(REPO, "docs", "not-written-yet", "x.md")), tree, "a path not written yet, inside it, is inside it");
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41i-"));
    eq(LC.gitTreeOf(path.join(outside, "x.json")), null, "the temp folder is outside every checkout");
    const si = { file: path.join(outside, "si.json"), sha256: "a".repeat(64), readAt: "2026-11-30T06:00:00Z", counts: {} };
    const pvSigned = { signedIn: { sha256: "a".repeat(64) } }, pvPlain = {}, pvPlan = { signedIn: null, fromPlan: { sha256: "b".repeat(64) } };
    const argsOut = { signedIn: si.file, preview: path.join(outside, "p.json"), report: path.join(outside, "r.md"), out: path.join(outside, "s.sql") };
    eq(PUB.privateFileProblems(argsOut, pvSigned, si), [], "the preview's own signed-in file, every file outside: no problem");
    ok(/is not the file the preview was built with/.test(PUB.privateFileProblems(argsOut, { signedIn: { sha256: "c".repeat(64) } }, si).join(" ")), "another signed-in file is refused");
    ok(/give the same file with --signed-in/.test(PUB.privateFileProblems(Object.assign({}, argsOut, { signedIn: null }), pvSigned, null).join(" ")), "a preview built with the signed-in rows needs them");
    ok(/built without the signed-in rows/.test(PUB.privateFileProblems(argsOut, pvPlain, si).join(" ")), "a preview built without them refuses them");
    const inRepoReport = Object.assign({}, argsOut, { report: path.join(REPO, "docs", "PUBLISH-2027-01-04.md") });
    ok(/--report .* lies inside the git checkout .*explicit --report/.test(PUB.privateFileProblems(inRepoReport, pvSigned, si).join(" ")), "with the signed-in rows a --report inside the repo (the --apply default) is refused, and the message says to give one");
    ok(/--report .* lies inside the git checkout/.test(PUB.privateFileProblems(Object.assign({}, inRepoReport, { signedIn: null }), pvPlan, null).join(" ")), "...and with a plan's preview");
    eq(PUB.privateFileProblems(Object.assign({}, inRepoReport, { signedIn: null }), pvPlain, null), [], "a plain preview (no signed-in rows, no plan) keeps the docs/ record default");
    ok(/--signed-in .* lies inside/.test(PUB.privateFileProblems(Object.assign({}, argsOut, { signedIn: path.join(REPO, "x.json") }), pvSigned, si).join(" ")), "a signed-in file inside the repo is refused");
    ok(/--preview .* lies inside/.test(PUB.privateFileProblems(Object.assign({}, argsOut, { signedIn: null, preview: path.join(REPO, "docs", "PREVIEW-x.json") }), pvPlan, null).join(" ")), "a private preview inside the repo is refused");
    // the 11/30 re-review: a junction INSIDE a checkout pointing at a private folder is inside the checkout (git walks it as a
    // folder of it): the path as written is read first, then its real target
    const fakeTree = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41j-tree-"));
    fs.mkdirSync(path.join(fakeTree, ".git"));
    const privDir = fs.mkdtempSync(path.join(os.tmpdir(), "silvis-p41j-priv-"));
    let linked = false;
    try { fs.symlinkSync(privDir, path.join(fakeTree, "priv"), "junction"); linked = true; } catch (e) { console.log("     (a junction cannot be made here: " + e.message + " - not exercised)"); }
    if (linked) {
      eq(LC.gitTreeOf(path.join(fakeTree, "priv", "p.md")), fakeTree, "a junction inside a checkout pointing outside it is inside the checkout");
      eq(LC.gitTreeOf(path.join(privDir, "p.md")), null, "...the private folder itself is not");
    }
    const pubSrc = fs.readFileSync(path.join(REPO, "scripts", "publish-preview.js"), "utf8");
    const iPriv = pubSrc.indexOf("privateFileProblems(args, preview, signedIn)"), iRead = pubSrc.indexOf("const live = await fetchLive(cfg);");
    ok(iPriv > 0 && iRead > iPriv, "main() checks the private files before its first database read");
  }
}

p41().then(() => { console.log("ok " + n + " assertions (" + (Date.now() - t0) + " ms)"); }, (e) => { console.error(e && e.stack || e); process.exit(1); });
