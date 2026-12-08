#!/usr/bin/env node
// Silvis - Fierce 2027 (Faraz 12/7; SEC 1954 path step 7, SIL's part): the exact list of the slots a surgeon holds
// from a day on - S1's release list - from a snapshot of the live rows. Read-only.
//
//   node scripts/fierce-2027/s1-release-list.js --snap <anon.json> --id <roster id> --from YYYY-MM-DD [--json <file>]
//
// Prints every slot the surgeon holds on or after --from (primary, backup, day cover), each with the row's guard values
// (version, updated_at, both lock flags, source), the counts by role and by month, and two fingerprints: the md5 of every
// row BEFORE --from (they must not move) and the md5 of the slot list itself (what SEC's guarded statement checks). The
// list is re-read from a fresh snapshot right before the statement is written: the guard values change with any edit.
// --json writes the same as data: refused inside any git checkout (DAV 2103 (b)) and over the snapshot it read. It never
// writes to the database.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..", "..");

function usage() {
  console.log("usage: node scripts/fierce-2027/s1-release-list.js --snap <anon.json> --id <roster id> --from YYYY-MM-DD [--json <file>]");
  console.log("  The slots one surgeon holds from a day on, with each row's guard values and two fingerprints. Read-only.");
}
function parseArgs(argv) {
  const a = { snap: null, id: null, from: null, json: null };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "-h" || t === "--help") return { help: true };
    else if (t === "--snap") a.snap = argv[++i];
    else if (t === "--id") a.id = argv[++i];
    else if (t === "--from") a.from = argv[++i];
    else if (t === "--json") a.json = argv[++i];
    else return { error: "unknown argument: " + t };
  }
  if (!a.snap || !a.id || !/^\d{4}-\d{2}-\d{2}$/.test(a.from || "")) return { error: "--snap, --id and --from YYYY-MM-DD are required" };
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
const md5 = (v) => crypto.createHash("md5").update(JSON.stringify(v)).digest("hex");
// releaseList(dayRows, id, from) -> { slots, byRole, byMonth, beforeRows, beforeMd5, listMd5 } (pure)
function releaseList(dayRows, id, from) {
  const rows = (Array.isArray(dayRows) ? dayRows : []).slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const slots = [];
  rows.forEach((r) => {
    if (r.day < from) return;
    const roles = [];
    if (r.primary_id === id) roles.push("primary");
    if (r.backup_id === id) roles.push("backup");
    if (r.day_cover_id === id) roles.push("day_cover");
    roles.forEach((role) => slots.push({ day: r.day, role, primary_locked: !!r.primary_locked, backup_locked: !!r.backup_locked, source: r.source, version: r.version, updated_at: r.updated_at, external_cover: r.external_cover || null, day_cover_id: r.day_cover_id || null }));
  });
  const before = rows.filter((r) => r.day < from);
  const byRole = {}, byMonth = {};
  slots.forEach((s) => { byRole[s.role] = (byRole[s.role] || 0) + 1; const m = s.day.slice(0, 7); byMonth[m] = byMonth[m] || { primary: 0, backup: 0, day_cover: 0 }; byMonth[m][s.role]++; });
  return { slots, byRole, byMonth, beforeRows: before.length, beforeMd5: md5(before), listMd5: md5(slots) };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return 0; }
  if (args.error) { console.error(args.error); usage(); return 1; }
  if (args.json && insideCheckout(args.json)) { console.error("refused: --json " + args.json + " lies inside a git checkout - written outside every repo"); return 1; }
  if (args.json && path.resolve(args.json) === path.resolve(args.snap)) { console.error("refused: --json " + args.json + " is the snapshot itself - it would be written over"); return 1; }
  const snap = JSON.parse(fs.readFileSync(args.snap, "utf8"));
  const L = releaseList(snap.dayRows, args.id, args.from);
  console.log(`snapshot read at ${snap.readAt}; ${snap.dayRows.length} schedule_days rows; ${args.id}'s slots on or after ${args.from}: ${L.slots.length}`);
  console.log("by role: " + JSON.stringify(L.byRole));
  Object.keys(L.byMonth).sort().forEach((m) => console.log(`  ${m}: P ${L.byMonth[m].primary}, B ${L.byMonth[m].backup}${L.byMonth[m].day_cover ? ", cover " + L.byMonth[m].day_cover : ""}`));
  console.log("day        role      lockP lockB source        v  updated_at");
  L.slots.forEach((s) => console.log(`${s.day} ${s.role.padEnd(9)} ${String(s.primary_locked).padEnd(5)} ${String(s.backup_locked).padEnd(5)} ${String(s.source).padEnd(13)} ${String(s.version).padStart(2)} ${s.updated_at}`));
  console.log(`fingerprint: rows before ${args.from}: ${L.beforeRows} rows, md5 ${L.beforeMd5}`);
  console.log(`fingerprint: the slot list: md5 ${L.listMd5}`);
  if (args.json) fs.writeFileSync(args.json, JSON.stringify(Object.assign({ readAt: snap.readAt, id: args.id, from: args.from }, L), null, 1));
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { parseArgs, insideCheckout, releaseList };
