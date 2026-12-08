#!/usr/bin/env node
// Silvis - Fierce 2027 (Faraz 12/7): a read-only snapshot of the anon-readable sources the measuring tools read.
//
//   node scripts/fierce-2027/snapshot-anon.js --out <file outside every git checkout>
//
// GETs, with the PUBLIC anon key from config.js (the public app's own reads), the seven anon-readable sources:
// call_schedule_data 'main' (the blob), schedule_days, time_off, availability, east_feed, east_forecast and east_overrides,
// and writes them as ONE JSON file { readAt, blob, dayRows, timeOffRows, availabilityRows, feedRows, forecastRows,
// overrideRows }. It never writes to the database: GET only, the anon key only.
// The file is a copy of live rows, so it is written OUTSIDE the repo: an --out inside this checkout, or inside any other git
// checkout (DAV 2103 (b)), is refused (a snapshot is never committed - it would go stale, and the tools re-read the live rows
// anyway). An empty read proves nothing (DAV 2103 (a)): no 'main' blob row, or no schedule_days row (the schedule is
// published months ahead), fails the snapshot and writes nothing. The signed-in rows (call_offers,
// call_periods, east_vacation_reviews) are not anon-readable and are not read here: see scripts/fierce-2027/README.md.
// No email address or phone number is read, printed or written here.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");

function usage() {
  console.log("usage: node scripts/fierce-2027/snapshot-anon.js --out <file outside every git checkout>");
  console.log("  Read-only GETs of the seven anon-readable sources with the public anon key (config.js); one JSON file.");
}
function parseArgs(argv) {
  const a = { out: null };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "-h" || t === "--help") return { help: true };
    else if (t === "--out") a.out = argv[++i];
    else return { error: "unknown argument: " + t };
  }
  if (!a.out) return { error: "--out <file> is required" };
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
// DAV 2103 (a): an empty read proves nothing - a 200 + [] where rows must exist fails the snapshot (nothing is written).
function checkSnap(snap) {
  if (!snap || !Array.isArray(snap.blob) || !snap.blob.length) throw new Error("call_schedule_data 'main' read no row - an empty read proves nothing; nothing written");
  if (!Array.isArray(snap.dayRows) || !snap.dayRows.length) throw new Error("schedule_days read no row - an empty read proves nothing (the schedule is published months ahead); nothing written");
  return snap;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return 0; }
  if (args.error) { console.error(args.error); usage(); return 1; }
  if (insideCheckout(args.out)) { console.error("refused: --out " + args.out + " lies inside a git checkout - a snapshot of live rows is written outside every repo"); return 1; }
  const cfg = fs.readFileSync(path.join(ROOT, "config.js"), "utf8");
  const URL = (cfg.match(/const SUPABASE_URL = "([^"]+)"/) || [])[1];
  const KEY = (cfg.match(/const SUPABASE_ANON_KEY = "([^"]+)"/) || [])[1];
  if (!URL || !KEY) { console.error("config.js: SUPABASE_URL / SUPABASE_ANON_KEY not found"); return 1; }
  async function rest(q) {
    const out = [];
    for (let off = 0; ; off += 1000) {
      const res = await fetch(URL + "/rest/v1/" + q, { headers: { apikey: KEY, Authorization: "Bearer " + KEY, Range: off + "-" + (off + 999), "Range-Unit": "items" } });
      if (!res.ok && res.status !== 206) throw new Error(q.split("?")[0] + " -> HTTP " + res.status);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error(q.split("?")[0] + " -> not a list");
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
  const q = {
    blob: "call_schedule_data?id=eq.main&select=data,updated_at",
    dayRows: "schedule_days?select=*&order=day.asc",
    timeOffRows: "time_off?select=*&order=start_date.asc,id.asc",
    availabilityRows: "availability?select=*&order=start_date.asc,id.asc",
    feedRows: "east_feed?select=week_monday,data,fetched_at&order=week_monday.asc",
    forecastRows: "east_forecast?select=week_monday,data,generated_at&order=week_monday.asc",
    overrideRows: "east_overrides?select=*",
  };
  const snap = { readAt: new Date().toISOString() };
  for (const k of Object.keys(q)) snap[k] = await rest(q[k]);
  checkSnap(snap);
  fs.writeFileSync(args.out, JSON.stringify(snap));
  console.log(Object.keys(q).map((k) => k + " " + snap[k].length).join(", ") + " - read at " + snap.readAt + " -> " + args.out);
  return 0;
}

if (require.main === module) main().then((c) => { process.exitCode = c; }).catch((e) => { console.error("FAIL " + (e && e.message || e)); process.exitCode = 1; });
module.exports = { parseArgs, insideCheckout, checkSnap };
