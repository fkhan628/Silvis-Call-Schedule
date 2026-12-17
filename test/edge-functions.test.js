// Silvis - edge-function source pins + the send-notification gate table (audit 2026-09-23, RLS-1).
// Plain Node asserts, no framework, no network, no Deno: reads edge-functions/ and README.md.
//
// Why: send-notification is the app's per-user mail path. Before this fix ANY verified
// session (a viewer, any surgeon) could POST any category with arbitrary text and no
// targetIds and the function broadcast it to every linked surgeon from the group sender;
// office-notifications has a role gate, send-notification had none. The fix is a pure
// policy block in send-notification/index.ts between the markers
// '// @sendGate-start' / '// @sendGate-end' (plain JavaScript, no type annotations) that
// this file extracts, evaluates with new Function and runs against a table of callers:
//   - admin / scheduler: every category, targeted or broadcast;
//   - surgeon: only the categories the app sends on his own behalf, always targeted
//     (index-source.html sendEmailNotif call sites, 2026-09-23):
//       trade_proposed / accepted / declined / applied -> the two parties, caller among them
//       shift_claimed  -> the claimer (caller) + scheduler-linked ids only
//       vacation_logged-> scheduler-linked ids only (the client filters the vacationer out,
//                         so the caller is NOT required to be in the list)
//       test           -> exactly [caller]
//       anything else, or targetIds absent (a broadcast) -> refused
//   - viewer, no user_profiles row, unknown role, or an unlinked surgeon -> refused.
// Source pins keep the gate where it must sit (after the GoTrue check, the role read before
// the body, the party gate after targetIds is normalised and before recipients resolve),
// answered as 403 with the role only in the log, and keep the README's verification steps.
//   node test/edge-functions.test.js
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const snSrc = read("edge-functions/send-notification/index.ts");
const readme = read("edge-functions/README.md");
// 2026-10-26 (the PGRST303 retry - README section 3, "2026-10-26 - the PGRST303 retry"): the five sources, raw bytes. Prepared
// 10/26 (each had been byte-identical to its deployed version until then - the three deployed-hash pins below recorded that and
// point here since); pin kept deliberately 10/27 (the deploy's record step): these ARE the deployed versions - calendar-sync v8,
// east-feed-refresh v2, office-notifications v7, send-notification v13, daily-reminder v11, deployed 2026-10-27 03:30:11-03:30:19
// UTC by Faraz (deploy-rest-retry.sh: the staged files these hashes, the re-downloads equal to them CRLF-normalised; the workdir's
// re-downloaded copies byte-identical - cmp, checked after the run). Their headers keep
// the as-deployed "prepared, NOT deployed" wording; that wording flips, with these pins, at the next source change.
const RETRY_DEPLOYED_SHA256 = {
  "calendar-sync": "c11c4ff3d8ebe19f5d8ffd6c7dda563bb38c80f81cf3dac225fabef1f20f41a3",
  "daily-reminder": "ad3dbc5a5baed3ca953ae742445bb25501686b24dbc9b28b32b787d20edcfe15",
  "east-feed-refresh": "0cd0d9b7198e2c7e06ad29260d502a4ce253bb75cb18799111abb6eab0ea6114",
  "office-notifications": "fb37ea31885c654673d6d63ea623b7bee67a332ecb6ee07468416569b277c243",
  "send-notification": "03ba467016d57ae29cbdb6a3c408d16bb97cffdd85f2d98593e7dc75e0631a21",
};
const sha256Of = (rel) => require("crypto").createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
// 2026-11-11 (Prompt 34, the East week lists - README section 3, "2026-11-11 - the East week lists"): east-feed-refresh's source
// changed, so it is no longer the deployed v2 (RETRY_DEPLOYED_SHA256 above stays the record of v2's bytes - the README quotes it,
// and the deploy script's backup must equal it). Its header's retry wording flipped to deployed, as the flip rule says, and the
// new paragraph reads "v3 on base v2 - prepared, NOT deployed". It was the PREPARED v3, raw bytes: the file deploy-east-lists.sh
// stages (its NEW hash) - a source change moves this pin and that script's hash together. Pin kept deliberately 11/30 (the
// deploy's record step; it was EAST_LISTS_PREPARED_SHA256 until then): this IS the deployed v3 - east-feed-refresh v2 -> v3,
// deployed 2026-11-30 18:43:25 UTC by Claude Code on Faraz's go (the script's steps run by hand: the staged file this hash, the
// re-download equal to it). The header keeps the as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin,
// at the next source change.
const EAST_LISTS_DEPLOYED_SHA256 = "0291ed8628defb4abc666b8093cdbf0705a6c3ef0011a9eba655eeedcbda461c";
// 2026-11-27 (Prompt 38, the close summary as text - README section 3, "2026-11-27 - the close summary as text"): daily-reminder's
// source changed, so it is no longer the deployed v11 (RETRY_DEPLOYED_SHA256 above stays the record of v11's bytes - the README
// quotes it, and the deploy script's backup must equal it). Its header's retry wording flipped to deployed, as the flip rule says,
// and the new paragraph reads "v12 on base v11 - prepared, NOT deployed". It was the PREPARED v12, raw bytes: the file the deploy
// script staged (its NEW hash). Review 2 (11/28): v12 also reads its body failing closed (reminderBody) and prints a finite number
// in the close line as text - the pin moved with that source (2d95d090... was the first v12). Pin kept deliberately 11/28 (the
// deploy's record step; it was CLOSE_TEXT_PREPARED_SHA256 until then): this IS the deployed v12 - daily-reminder v11 -> v12,
// deployed 2026-11-28 15:41:28 UTC by Faraz (deploy-close-summary.sh: the staged file this hash, the re-download equal to it
// CRLF-normalised; the workdir's re-downloaded copy hashed by Claude Code afterwards - the same). The header keeps the
// as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin, at the next source change.
const CLOSE_TEXT_DEPLOYED_SHA256 = "44039dc61c49a10deb8b0418c50ccc8da292a04e655130e4bf9a8aa29f780239";
// 2026-11-28 (the body fails closed - README section 3, "2026-11-28 - the body fails closed"): office-notifications' source
// changed, so it is no longer the deployed v7 (RETRY_DEPLOYED_SHA256 above stays the record of v7's bytes - the README quotes it,
// and the deploy script's backup must equal it). Its header's retry wording flipped to deployed, as the flip rule says, and the
// new paragraph reads "v8 on base v7 - prepared, NOT deployed". It was the PREPARED v8, raw bytes: the file deploy-office-body.sh
// staged (its NEW hash). Pin kept deliberately 11/28 (the deploy's record step; it was OFFICE_BODY_PREPARED_SHA256 until then):
// this IS the deployed v8 - office-notifications v7 -> v8, deployed 2026-11-28 17:54:16 UTC by Faraz (deploy-office-body.sh: the
// staged file this hash, the re-download equal to it CRLF-normalised; the workdir's re-downloaded copy hashed by Claude Code
// afterwards - the same). The header keeps the as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin, at
// the next source change.
const OFFICE_BODY_DEPLOYED_SHA256 = "91a209cd55f5adba017abddac7f84b4175be4fd67d5c4203733695508daa3da2";
// 2026-12-04 (Prompt 43, the second ship - the day cover in the calendars, the reminder and the digest; README section 3,
// "2026-12-04 - the day cover in the calendars, the reminder and the digest"): three sources changed, so none of them is its
// deployed version any more - calendar-sync (RETRY_DEPLOYED_SHA256 above stays the record of the deployed v8's bytes),
// daily-reminder (CLOSE_TEXT_DEPLOYED_SHA256 stays the record of the deployed v12's) and office-notifications
// (OFFICE_BODY_DEPLOYED_SHA256 stays the record of the deployed v8's); the README quotes each, and the deploy script's backup
// must equal it. Each header's last "prepared, NOT deployed" wording flipped to deployed, as the flip rule says, and each has
// a new paragraph, THE DAY COVER - calendar-sync "v9 on base v8", daily-reminder "v13 on base v12", office-notifications "v9
// on base v8" - prepared, NOT deployed. These are the PREPARED files, raw bytes: the files deploy-day-cover-functions-r2.sh
// stages (its NEW hashes) - a source change moves a pin here and that script's hash together.
// pins moved deliberately 12/4 evening (built again on top of Prompt 44, with the swap): the three files changed, and so did the
// kit - deploy-day-cover-functions-r2.sh pins the same bytes. c44df28's (the 12/4 kit's) are SHIP2_REVIEWED_SHA256 below.
// Pin kept deliberately 12/5 (the deploy's record step; it was DAY_COVER_PREPARED_SHA256 until then): these ARE the deployed
// versions - calendar-sync v8 -> v9 (15:21:25 UTC), office-notifications v8 -> v9 (15:21:27 UTC) and daily-reminder v12 -> v13
// (15:21:30 UTC), deployed 2026-12-05 by Faraz (deploy-day-cover-functions-r2.sh: the staged files these hashes, the re-downloads
// equal to them CRLF-normalised; the workdir's re-downloaded copies hashed by Claude Code afterwards - the same). The headers keep
// the as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin, at the next source change.
const DAY_COVER_DEPLOYED_SHA256 = {
  "calendar-sync": "ddca8fb4fc9c257166efc4b23e3ea077d1499e2ea474a39550c4a79ab0fd89be",
  "daily-reminder": "125cbd9be65c352a9a057338417e062f71dfb0d75c03310f048c4c31b51d6749",
  "office-notifications": "186bcd29e359a652341685040612b9bfc1cfa9402ae81b10b57ec02ce42e8e04",
};
// 2026-12-07 (gap 6 of the 2027 project - the offers mode asks only those whose call dates meet the period; README section 3,
// "2026-12-07 - the offers mode asks only those whose call dates meet the period"): daily-reminder changed again, so it is no
// longer the deployed v13 (DAY_COVER_DEPLOYED_SHA256 above stays the record of v13's bytes - the deploy's backup must equal it).
// Its header's THE DAY COVER paragraph flipped to deployed, as the flip rule says, and THE PERIOD'S OWN POOL is the new pending
// paragraph - v14 on base v13, prepared, NOT deployed. It was the PREPARED file, raw bytes. Pin kept deliberately 12/8 (the
// deploy's record step; it was GAP6_PREPARED_SHA256 until then): this IS the deployed v14 - daily-reminder v13 -> v14, deployed
// 2026-12-09 03:18:42 UTC by Faraz (deploy-gap6-reminder.sh's steps as PowerShell commands: the source from GitHub at d6e4d9f
// this hash, the re-download equal to it; read again by Claude Code (SIL) through the Supabase connector afterwards - the same).
// The header keeps the as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin, at the next source change.
const GAP6_DEPLOYED_SHA256 = { "daily-reminder": "fa6a08e86182227d5fccb6ee67ae4a30549eaa6cf70ab14859deb34631d71ae0" };
// 2026-12-16 (Astra's A9, the gap weeks - README section 3, "2026-12-16 - the gap weeks"; Faraz's go 12/16, the merge on his
// "Merge" at 10:24 CT): east-feed-refresh's source changed, so it is no longer the deployed v3 (EAST_LISTS_DEPLOYED_SHA256 above stays the
// record of v3's bytes - the README quotes it, and a deploy's backup must equal it). Its header's THE EAST WEEK LISTS paragraph
// flipped to deployed, as the flip rule says, and THE GAP WEEKS is the new pending paragraph - v4 on base v3, prepared, NOT
// deployed. It was the PREPARED v4, raw bytes: the file the deploy stages (its NEW hash) - a source change moves this pin and the
// README record's hash together. Pin kept deliberately 12/16 (the deploy's record step; it was GAP_WEEKS_PREPARED_SHA256 until
// then): this IS the deployed v4 - east-feed-refresh v3 -> v4, deployed 2026-12-16 16:58:42 UTC by Claude Code (SIL) through the
// Supabase connector on Faraz's go (live as the platform's version 6) - except ONE character, which the live copy stores as itself:
// line 1018's escape of the byte-order mark (GAP_WEEKS_LIVE_SHA256 below; README section 3's observed paragraph says why; Faraz
// kept it, 12/16 11:09 CT). The header keeps the as-deployed "prepared, NOT deployed" wording; that wording flips, with this pin, at
// the next source change.
const GAP_WEEKS_DEPLOYED_SHA256 = "f5bf63d986c62eeb533e4583d761bc1eeb67da1882e1cf2f8e5269d90e29ff2d";
// 2026-12-16 (the deploy's record step): the live copy's own bytes, read back through the Supabase connector (versions 4 and 6
// alike) - this file with refreshBody's six-character escape of the byte-order mark stored as the character itself (a Claude
// session's tool path turns a typed non-ASCII escape into its character, so no connector upload carried the six characters). The
// "A9 deploy (12/16)" check below derives it from the source; a CLI deploy would carry GAP_WEEKS_DEPLOYED_SHA256's bytes.
const GAP_WEEKS_LIVE_SHA256 = "b215dd4fedf169464cd7de2a01c2b267cca9679d641f74404e562829afb4b4dc";
// 2026-12-16 (Astra's A23 + A19, what the office was told - README section 3, "2026-12-16 - what the office was told"; Faraz's go
// 12/16): office-notifications' source changed, so it is no longer the deployed v9 (DAY_COVER_DEPLOYED_SHA256 above stays the
// record of v9's bytes - a deploy's backup must equal it). Its header's THE DAY COVER paragraph flipped to deployed, as the flip
// rule says, and WHAT THE OFFICE WAS TOLD is the new pending paragraph - v10 on base v9, prepared, NOT deployed. It was the
// PREPARED v10, raw bytes: the file the deploy stages - a source change moves this pin and the README record's hash together.
// Pin kept deliberately 12/16 (the deploy's record step; it was OFFICE_TOLD_PREPARED_SHA256 until then): this IS the deployed v10 -
// office-notifications v9 -> v10, deployed 2026-12-16 18:29:50 UTC by Claude Code (SIL) through the Supabase connector on Faraz's
// go (live as the platform's version 10) - except TWO characters, which the live copy stores as themselves: the escapes of the en
// dash (the @eastCalendar block's EAST_DASH) and of the byte-order mark (officeBody) - OFFICE_TOLD_LIVE_SHA256 below; README
// section 3's observed paragraph says why. The header keeps the as-deployed "prepared, NOT deployed" wording; that wording flips,
// with this pin, at the next source change.
const OFFICE_TOLD_DEPLOYED_SHA256 = "db3cfc3376cd47b877c6d2f19f00bc7e7280bcd5bb6bad1251c236fe9e09e7c9";
// 2026-12-16 (the deploy's record step): the live copy's own bytes, read back through the Supabase connector (version 10) - this
// file with its two non-ASCII six-character escapes stored as the characters themselves (a Claude session's tool path turns a typed
// non-ASCII escape into its character). The "v10 deploy (12/16)" check below derives it from the source; a CLI deploy would carry
// OFFICE_TOLD_DEPLOYED_SHA256's bytes.
const OFFICE_TOLD_LIVE_SHA256 = "fddc0c99819c375310e2bb355b98de57e2ea62381b0fa66147d243205f2f2083";
// 2026-12-16 (Astra's G3, the clock changes - README section 3, "2026-12-16 - the clock changes"; Faraz's go 12/16):
// daily-reminder's source changed, so it is no longer the deployed v14 (GAP6_DEPLOYED_SHA256 above stays the record of v14's
// bytes - a deploy's backup must equal it). Its header's THE PERIOD'S OWN POOL paragraph flipped to deployed, as the flip rule
// says, and THE CLOCK CHANGES is the new pending paragraph - v15 on base v14, prepared, NOT deployed. It was the PREPARED v15,
// raw bytes: the file the deploy stages - a source change moves this pin and the README record's hash together.
// Pin kept deliberately 12/16 (the deploy's record step; it was DST_PREPARED_SHA256 until then): this IS the deployed v15 -
// daily-reminder v14 -> v15, deployed 2026-12-16 19:51:06 UTC by Claude Code (SIL) through the Supabase connector on Faraz's go
// (live as the platform's version 15) - except ONE character, which the live copy stores as itself: the escape of the byte-order
// mark (reminderBody) - DST_LIVE_SHA256 below; README section 3's observed paragraph says why. The header keeps the as-deployed
// "prepared, NOT deployed" wording; that wording flips, with this pin, at the next source change.
const DST_DEPLOYED_SHA256 = "27e9c5fecbb67e153e584410ecfde84d7a97fb35461b9daf07e902a84859ab1e";
// 2026-12-16 (the deploy's record step): the live copy's own bytes, read back through the Supabase connector (version 15) - this
// file with its one non-ASCII six-character escape stored as the character itself (a Claude session's tool path turns a typed
// non-ASCII escape into its character). The "v15 deploy (12/16)" check below derives it from the source; a CLI deploy would carry
// DST_DEPLOYED_SHA256's bytes.
const DST_LIVE_SHA256 = "080a5e340e9b955e023272bc72e28ea0813c8ad53797695d0e9113a8cb7e042c";

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.message || e)); }
};

/* ---- the gate block: extracted, evaluated, run ---- */
const START = "// @sendGate-start", END = "// @sendGate-end";
function gateBlock() {
  // the markers are matched at the start of a line: the file header may quote them in prose
  const i = snSrc.search(/^\/\/ @sendGate-start[ \t]*$/m), j = snSrc.search(/^\/\/ @sendGate-end[ \t]*$/m);
  assert.ok(i >= 0, "send-notification/index.ts carries the marker " + START + " on a line of its own");
  assert.ok(j > i, "send-notification/index.ts carries the marker " + END + " on a line of its own, after the start marker");
  return snSrc.slice(i + START.length, j);
}
let senderRole = null, sendGate = null;
check("send-notification/index.ts: the block between '// @sendGate-start' and '// @sendGate-end' is plain JavaScript and defines senderRole(caller) + sendGate(caller, type, targetIds, schedulerIds)", () => {
  const block = gateBlock();
  assert.ok(!/:\s*(string|number|boolean|unknown|any|null)\b[^=]*[,)=]/.test(block.replace(/\/\/[^\n]*/g, "")), "no TypeScript type annotations inside the block (it must evaluate as JavaScript)");
  const api = new Function(block + "\nreturn { senderRole, sendGate };")();
  assert.strictEqual(typeof api.senderRole, "function", "senderRole is a function");
  assert.strictEqual(typeof api.sendGate, "function", "sendGate is a function");
  senderRole = api.senderRole; sendGate = api.sendGate;
});

const SCHED = ["s1"];                       // person ids linked to an admin/scheduler account
const admin = { role: "admin", personId: "s1" };
const sched = { role: "scheduler", personId: "s1" };
const surgeon = { role: "surgeon", personId: "s3" };
const unlinked = { role: "surgeon", personId: null };
const viewer = { role: "viewer", personId: null };
const coordinator = { role: "coordinator", personId: null };   // Prompt 16 A7: the office account - treated like a viewer here
const norow = { role: null, personId: null };
const allow = (who, type, ids) => assert.strictEqual(sendGate(who, type, ids, SCHED), null, JSON.stringify({ who, type, ids }) + " must be allowed");
const deny = (who, type, ids, why) => {
  const r = sendGate(who, type, ids, SCHED);
  assert.strictEqual(typeof r, "string", JSON.stringify({ who, type, ids }) + " must be refused (" + why + ")");
  assert.ok(r.length > 0, "refusal is a sentence");
  return r;
};
const CATS = ["schedule_published", "manual_edit", "trade_proposed", "trade_accepted", "trade_declined", "trade_applied", "vacation_logged", "shift_reminder", "open_shifts", "shift_claimed", "offers_reminder", "offers_closed", "test"];

check("senderRole: viewer, a missing profile row, an unknown role and an unlinked surgeon are refused; admin, scheduler and a linked surgeon pass", () => {
  if (!senderRole) throw new Error("gate block did not load");
  assert.strictEqual(typeof senderRole(viewer), "string", "viewer refused");
  assert.strictEqual(typeof senderRole(norow), "string", "no profile row refused");
  assert.strictEqual(typeof senderRole(null), "string", "null caller refused");
  assert.strictEqual(typeof senderRole({ role: "owner", personId: "s1" }), "string", "unknown role refused");
  assert.strictEqual(typeof senderRole(unlinked), "string", "unlinked surgeon refused (nothing to send on his own behalf)");
  assert.strictEqual(senderRole(admin), null, "admin passes");
  assert.strictEqual(senderRole(sched), null, "scheduler passes");
  assert.strictEqual(senderRole({ role: "scheduler", personId: null }), null, "an unlinked scheduler account still passes on role alone (office-notifications' posture)");
  assert.strictEqual(senderRole(surgeon), null, "linked surgeon passes the role check (the category gate decides the rest)");
});

check("sendGate: admin and scheduler may send every category, targeted or broadcast", () => {
  if (!sendGate) throw new Error("gate block did not load");
  CATS.forEach((t) => { allow(admin, t, null); allow(sched, t, null); allow(sched, t, ["s2", "s3", "s4"]); allow(admin, t, ["s5"]); });
});

check("sendGate: a viewer / no row / unlinked surgeon is refused for every category even with targetIds", () => {
  if (!sendGate) throw new Error("gate block did not load");
  CATS.forEach((t) => { deny(viewer, t, ["s1"], "viewer"); deny(norow, t, ["s1"], "no row"); deny(unlinked, t, ["s1"], "unlinked"); deny(viewer, t, null, "viewer broadcast"); });
});

check("P16 A7: a coordinator is refused like a viewer - senderRole names the role, sendGate 403 on every category (targeted, broadcast, vacation_logged to the scheduler included); the source and the README say so", () => {
  if (!sendGate || !senderRole) throw new Error("gate block did not load");
  const r = senderRole(coordinator);
  assert.strictEqual(typeof r, "string", "coordinator refused by the role check");
  assert.ok(/role coordinator may not send notifications/.test(r), "the refusal names the role: " + r);
  CATS.forEach((t) => { deny(coordinator, t, ["s1"], "coordinator targeted"); deny(coordinator, t, null, "coordinator broadcast"); });
  deny(coordinator, "vacation_logged", SCHED, "coordinator vacation_logged to the scheduler");
  assert.ok(/coordinator \(Prompt 16 A7/.test(snSrc), "send-notification/index.ts names the coordinator role beside viewer in the senderRole comment");
  const gateRow = readme.split("\n").find((l) => /^\| send-notification \| OFF \|/.test(l)) || "";
  assert.ok(/coordinator/.test(gateRow), "README gate row names the coordinator refusal: " + gateRow.slice(0, 120));
});

check("sendGate: a surgeon never broadcasts - targetIds absent is refused for every category", () => {
  if (!sendGate) throw new Error("gate block did not load");
  CATS.forEach((t) => deny(surgeon, t, null, "surgeon broadcast"));
});

check("sendGate: a surgeon may not send the scheduler's categories (schedule_published, manual_edit, open_shifts, shift_reminder, offers_reminder, offers_closed) or an unknown one, even targeted at himself", () => {
  if (!sendGate) throw new Error("gate block did not load");
  ["schedule_published", "manual_edit", "open_shifts", "shift_reminder", "offers_reminder", "offers_closed", "made_up"].forEach((t) => { deny(surgeon, t, ["s3"], t); deny(surgeon, t, ["s1"], t); });
  // Prompt 14 part 4 x the gate: the offers categories name their senders (the Periods Remind button under a
  // scheduler session; the daily offers cron never passes through this gate) - the refusal says so
  ["offers_reminder", "offers_closed"].forEach((t) => assert.ok(/scheduler \(Periods -> Remind\) or the daily offers cron only/.test(deny(surgeon, t, ["s3"], t)), t + " refusal names the two senders"));
  [admin, sched].forEach((who) => ["offers_reminder", "offers_closed"].forEach((t) => { allow(who, t, ["s5"]); allow(who, t, null); }));
});

check("sendGate: trade_* from a surgeon -> at most two ids and the caller among them (the app sends [from, to])", () => {
  if (!sendGate) throw new Error("gate block did not load");
  ["trade_proposed", "trade_accepted", "trade_declined", "trade_applied"].forEach((t) => {
    allow(surgeon, t, ["s3", "s2"]);
    allow(surgeon, t, ["s2", "s3"]);
    allow(surgeon, t, ["s3"]);
    deny(surgeon, t, ["s2", "s4"], "caller not a party");
    deny(surgeon, t, ["s3", "s2", "s4"], "three ids");
    deny(surgeon, t, ["s3", "s3", "s2", "s4"], "four ids");
  });
});

check("sendGate: shift_claimed from a surgeon -> must include the caller (the claimer) and otherwise only scheduler-linked ids (the app sends uniq(schedulerIds + claimer))", () => {
  if (!sendGate) throw new Error("gate block did not load");
  allow(surgeon, "shift_claimed", ["s1", "s3"]);
  allow(surgeon, "shift_claimed", ["s3", "s1"]);
  allow(surgeon, "shift_claimed", ["s3"]);
  deny(surgeon, "shift_claimed", ["s1"], "claimer missing");
  deny(surgeon, "shift_claimed", ["s1", "s3", "s2"], "another surgeon among the targets");
  deny(surgeon, "shift_claimed", ["s3", "s2"], "another surgeon among the targets");
});

check("sendGate: vacation_logged from a surgeon -> every id scheduler-linked; the caller is NOT required (index-source.html filters the vacationer out of the targets)", () => {
  if (!sendGate) throw new Error("gate block did not load");
  allow(surgeon, "vacation_logged", ["s1"]);
  assert.strictEqual(sendGate(surgeon, "vacation_logged", ["s1", "s6"], ["s1", "s6"]), null, "two scheduler-linked ids are fine");
  deny(surgeon, "vacation_logged", ["s1", "s2"], "a non-scheduler among the targets");
  deny(surgeon, "vacation_logged", ["s3"], "the caller alone is not a scheduler");
  deny(surgeon, "vacation_logged", ["s2"], "another surgeon");
});

check("sendGate: test from a surgeon -> exactly [caller]", () => {
  if (!sendGate) throw new Error("gate block did not load");
  allow(surgeon, "test", ["s3"]);
  deny(surgeon, "test", ["s1"], "someone else");
  deny(surgeon, "test", ["s3", "s1"], "two ids");
  deny(surgeon, "test", ["s2"], "another surgeon");
});

check("sendGate: ids are compared as strings and the scheduler list may be empty (fail closed: nobody is scheduler-linked)", () => {
  if (!sendGate) throw new Error("gate block did not load");
  assert.strictEqual(sendGate({ role: "surgeon", personId: 3 }, "test", [3], []), null, "numeric ids compare as strings");
  assert.strictEqual(typeof sendGate(surgeon, "vacation_logged", ["s1"], []), "string", "an empty scheduler list refuses vacation_logged (fail closed)");
  assert.strictEqual(typeof sendGate(surgeon, "shift_claimed", ["s3", "s1"], []), "string", "an empty scheduler list refuses shift_claimed with a second id");
  assert.strictEqual(sendGate(surgeon, "shift_claimed", ["s3"], []), null, "the claimer alone still passes");
});

/* ---- source pins: where the gate sits in the handler ---- */
check("send-notification/index.ts handler order: GoTrue check -> user id parsed -> user_profiles role/person_id read (service role) -> senderRole 403 BEFORE the body is parsed; sendGate 403 after targetIds is normalised and BEFORE resolveRecipients", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const gotrue = h.indexOf("/auth/v1/user");
  const uid = h.indexOf("user.id") >= 0 ? h.indexOf("user.id") : h.indexOf("user?.id");
  const prof = h.indexOf("user_profiles?select=role,person_id&id=eq.");
  const early = h.indexOf("senderRole(");
  const body = h.indexOf("req.json()");
  const legacy = h.indexOf("body.recipients !== undefined");
  const norm = h.indexOf("targetIds = body.targetIds.map(");
  const gate = h.indexOf("sendGate(");
  const resolve = h.indexOf("resolveRecipients(cat, targetIds, roster.names)");   // three arguments since Prompt 16 B5 (the roster is read once, before the cap)
  assert.ok(gotrue > 0 && uid > gotrue, "the GoTrue response's id is read after the check");
  assert.ok(prof > uid, "the profile is read by the verified user id");
  assert.ok(/encodeURIComponent\(/.test(h.slice(prof, prof + 120)), "the id is URL-encoded in the PostgREST filter");
  assert.ok(early > prof && early < body, "senderRole runs after the profile read and before req.json()");
  assert.ok(legacy > body, "the legacy-recipients 400 is kept after the body parse");
  assert.ok(norm > legacy && gate > norm && gate < resolve, "sendGate runs after targetIds is normalised and before resolveRecipients");
  const emptyShort = h.indexOf("empty targetIds - nothing sent");
  assert.ok(emptyShort > 0 && emptyShort < gate, "the empty-targetIds short circuit (200, sent 0 - defense in depth) stays ahead of the gate: an empty list mails nobody for every caller");
  assert.ok(/json\(403, \{ error: /.test(h.slice(early, early + 400)), "senderRole refusal answers 403");
  assert.ok(/json\(403, \{ error: /.test(h.slice(gate, gate + 400)), "sendGate refusal answers 403");
  assert.ok(/schedulerIds = [^;]*role=in\.\(admin,scheduler\)&person_id=not\.is\.null/.test(h) || /role=in\.\(admin,scheduler\)&person_id=not\.is\.null/.test(snSrc), "scheduler-linked ids come from user_profiles role in (admin, scheduler) with a person_id, read with the service role");
});

check("send-notification/index.ts: the two 403 log lines carry the role and the reason only - no person id, no user id, no address", () => {
  const lines = snSrc.split("\n").filter((l) => /rejected \(403\)/.test(l));
  assert.ok(lines.length >= 2, "two 'rejected (403)' log lines (role check, category gate); found " + lines.length);
  lines.forEach((l) => {
    assert.ok(/role=\$\{/.test(l), "the log line names the role: " + l.trim());
    assert.ok(!/personId|person_id|uid|user\.id|email/.test(l), "the log line carries no person id / user id / address: " + l.trim());
  });
});

check("send-notification/index.ts: the existing contract is kept - 401 for an unverified session, 400 for the legacy recipients payload, 400 for an unknown type, 400 for a missing data.message, skipped_no_email accounting", () => {
  assert.ok(/json\(401, \{ error: "authentication required" \}\)/.test(snSrc), "401 without a bearer token");
  assert.ok(/REJECTED legacy payload with caller-supplied recipients/.test(snSrc) && /legacy payload no longer accepted/.test(snSrc), "legacy 400");
  assert.ok(/unknown notification type/.test(snSrc), "unknown type 400");
  assert.ok(/data\.message \(the composed text\) is required/.test(snSrc), "missing message 400");
  assert.ok(/status: "skipped_no_email"/.test(snSrc), "no-address accounting");
  assert.ok(!/dryRun/.test(snSrc), "send-notification has no dryRun contract (daily-reminder's is untouched) - a send is a send");
});

check("edge-functions/README.md: the gate table names the role/party gate; section 5 lists the safe 403 checks (viewer JWT, surgeon broadcast, surgeon test at someone else); section 6 names the surgeon's own test as the live proof", () => {
  const gateRow = readme.split("\n").find((l) => /^\| send-notification \| OFF \|/.test(l)) || "";
  assert.ok(/user_profiles\.role/.test(gateRow) && /viewer/.test(gateRow), "the verify_jwt table row for send-notification names user_profiles.role and the viewer refusal: " + gateRow);
  const s5 = readme.slice(readme.indexOf("### send-notification"), readme.indexOf("### daily-reminder"));
  assert.ok(/\$VIEWER_JWT/.test(s5) && /403/.test(s5), "section 5 has the viewer-JWT -> 403 check");
  assert.ok(/\$SURGEON_JWT/.test(s5), "section 5 has the surgeon-JWT checks");
  assert.ok(/"type":"schedule_published"[^\n]*\$SURGEON_JWT|\$SURGEON_JWT[^\n]*"type":"schedule_published"/.test(s5), "section 5: surgeon JWT broadcast of schedule_published -> 403");
  assert.ok(/"type":"test","targetIds":\["s1"\]/.test(s5) || /"type":"test","targetIds":\["<another id>"\]/.test(s5), "section 5: surgeon JWT test at someone else -> 403");
  const s6 = readme.slice(readme.indexOf("## 6."), readme.indexOf("## 7."));
  assert.ok(/surgeon/.test(s6) && /\btest\b/.test(s6) && /own/.test(s6), "section 6 names the surgeon's own `test` send as the live (one-mail) proof");
});

/* =====================================================================
   Prompt 16 B5 (review 2026-09-23 section 3, security minors) - three fixes, each
   with a TypeScript-mirror unit test (the plain-JS block between '// @<tag>-mirror-start'
   and '// @<tag>-mirror-end', extracted and evaluated with new Function like
   test/offers-timeline.test.js does for the offer timeline) plus source pins:
     1. the x-cron-secret compare in daily-reminder / office-notifications is constant time
        (SHA-256 both sides, XOR-fold the bytes) and fails closed on a missing secret;
     2. the log-redaction regex in all three mail functions was the literal 'S+@S+' (no
        backslash) so a Resend error body naming the address logged it - now /\S+@\S+/g;
     3. send-notification: the mail-config 500s sit BELOW the auth / role gate, targetIds is
        capped at roster size + 1, and a trade_* send needs data.trade_id whose
        shift_trade_requests row names exactly the targetIds as its two parties.
   ===================================================================== */
const drSrc = read("edge-functions/daily-reminder/index.ts");
const onSrc = read("edge-functions/office-notifications/index.ts");
const appSrc = read("index-source.html");
const MAIL_FNS = { "send-notification": snSrc, "daily-reminder": drSrc, "office-notifications": onSrc };
// Prompt 31 Part A (A2, 10/16): the daily server refresh of the East feed is the third cron function - its @cronSecret block
// is byte-identical to the other two. Read defensively, so each check below fails on its own while the file is missing.
const ER_PATH = path.join(ROOT, "edge-functions", "east-feed-refresh", "index.ts");
const erSrc = fs.existsSync(ER_PATH) ? read("edge-functions/east-feed-refresh/index.ts") : "";
const CRON_FNS = { "daily-reminder": drSrc, "office-notifications": onSrc, "east-feed-refresh": erSrc };
const ASYNC = [];
const acheck = (name, fn) => ASYNC.push([name, fn]);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const blockOf = (src, name, tag) => {
  const start = "// @" + tag + "-mirror-start", end = "// @" + tag + "-mirror-end";
  const i = src.search(new RegExp("^" + esc(start) + "[ \\t]*$", "m")), j = src.search(new RegExp("^" + esc(end) + "[ \\t]*$", "m"));
  assert.ok(i >= 0, name + " carries the marker " + start + " on a line of its own");
  assert.ok(j > i, name + " carries the marker " + end + " on a line of its own, after the start marker");
  return src.slice(i + start.length, j);
};
const plainJs = (block, what) => {
  const stripped = block.replace(/\/\/[^\n]*/g, "").replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  assert.ok(!/:\s*(string|number|boolean|any|unknown|void|Record<|Array<|Uint8Array|Promise<)\b/.test(stripped), what + ": no TypeScript type annotations inside the mirror block");
  assert.ok(!/\bas\s+(any|string|number|const|Error)\b/.test(block), what + ": no 'as' casts inside the mirror block");
};
const identical = (blocks, tag) => blocks.slice(1).forEach(([n, b]) => assert.strictEqual(b, blocks[0][1], n + " @" + tag + " block is byte-identical to " + blocks[0][0] + " (one copy per function, no drift)"));

/* ---- (2) log redaction ---- */
// A provider error body of the shape Resend answers with (the address is made up; this file never leaves the repo).
const RESEND_403 = '{"statusCode":403,"name":"validation_error","message":"You can only send testing emails to your own email address (quill.marlow@example.org). To send emails to other recipients, verify a domain."}';
let redact = null;
check("B5 (2): all three mail functions carry an identical plain-JS '@logRedact' mirror block defining redactAddresses(text)", () => {
  const blocks = Object.entries(MAIL_FNS).map(([n, s]) => [n, blockOf(s, n, "logRedact")]);
  blocks.forEach(([n, b]) => plainJs(b, n));
  identical(blocks, "logRedact");
  const api = new Function(blocks[0][1] + "\nreturn { redactAddresses };")();
  assert.strictEqual(typeof api.redactAddresses, "function", "redactAddresses is a function");
  redact = api.redactAddresses;
});
check("B5 (2): redactAddresses - a Resend error body naming the address logs '<redacted>' (no '@', no local part, no domain survive); text without an address passes through; two addresses -> two tokens; null / undefined -> ''", () => {
  if (!redact) throw new Error("redaction block did not load");
  const out = redact(RESEND_403);
  assert.ok(out.indexOf("<redacted>") >= 0, "the token is present: " + out);
  assert.ok(out.indexOf("@") < 0, "no '@' survives: " + out);
  assert.ok(out.indexOf("quill.marlow") < 0 && out.indexOf("example.org") < 0, "neither half of the address survives: " + out);
  assert.strictEqual(redact("HTTP 429 rate limited"), "HTTP 429 rate limited", "no address -> unchanged");
  assert.strictEqual(redact("to a@b.c and d@e.f"), "to <redacted> and <redacted>", "every address, not only the first (the g flag)");
  assert.strictEqual(redact(null), ""); assert.strictEqual(redact(undefined), "");
  // why this test exists: the literal 'S+@S+' (a run of capital S) matched nothing in that body
  assert.strictEqual(RESEND_403.replace(/S+@S+/g, "<redacted>"), RESEND_403, "the old regex left the body untouched");
});
// Review 2026-09-23 (B5 finding): the provider-error line truncates the body to 160 chars. Redaction must run on the
// WHOLE body first - a cut that lands inside an address (before or right after the '@') leaves a bare local part that
// /\S+@\S+/ cannot match. Fixture: the address starts at index 147, so the 160-char cut falls inside its local part.
const STRADDLE_403 = '{"statusCode":403,"name":"validation_error","message":"You can only send testing emails to the address you verified with the provider, which is (quill.marlow.long.local.part@example.org). Verify a domain to send further."}';
check("B5 (2): redaction survives the 160-char log truncation - redact(body).slice(0, 160) keeps no local-part fragment, no '@' and no domain when the address straddles the cut; a cut at every length never leaks; the old slice-then-redact order provably leaked the local part", () => {
  if (!redact) throw new Error("redaction block did not load");
  const local = "quill.marlow.long.local.part@";
  const at = STRADDLE_403.indexOf(local);
  assert.ok(at > 120 && at < 160 && at + local.length > 160, "the fixture's address straddles index 160 (starts at " + at + ")");
  const logged = redact(STRADDLE_403).slice(0, 160);
  assert.ok(logged.indexOf("quill") < 0 && logged.indexOf("marlow") < 0 && logged.indexOf("local.part") < 0, "no local-part fragment survives: " + logged);
  assert.ok(logged.indexOf("@") < 0 && logged.indexOf("example.org") < 0, "no '@' / domain survives: " + logged);
  for (let n = 1; n <= STRADDLE_403.length; n++) {
    const l = redact(STRADDLE_403).slice(0, n);
    assert.ok(l.indexOf("quill") < 0 && l.indexOf("@") < 0 && l.indexOf("example.org") < 0, "a cut at " + n + " leaks: " + l);
  }
  // why this test exists: slicing FIRST left the local part in the log line
  const leaked = redact(STRADDLE_403.slice(0, 160));
  assert.ok(leaked.indexOf("quill.marlow") >= 0 && leaked.indexOf("<redacted>") < 0, "the old slice-then-redact order leaked the local part: " + leaked);
});
check("B5 (2) source pins: no mail function keeps the backslash-less literal 'S+@S+'; sendEmail's provider-error line is redactAddresses(body).slice(0, 160) (redact the whole body, THEN truncate; no slice-then-redact call remains) and its catch line goes through redactAddresses(", () => {
  Object.entries(MAIL_FNS).forEach(([n, s]) => {
    assert.ok(!/[^\\]S\+@S\+/.test(s), n + ": the literal S+@S+ is gone");
    const se = s.slice(s.indexOf("async function sendEmail("));
    assert.ok(se.length > 100, n + ": sendEmail found");
    const fn = se.slice(0, se.indexOf("\n}\n") + 3);
    assert.ok(/provider HTTP \$\{res\.status\} \$\{redactAddresses\(body\)\.slice\(0, 160\)\}/.test(fn), n + ": the provider-error log line redacts the whole body and truncates afterwards");
    assert.ok(!/redactAddresses\(body\.slice\(/.test(fn), n + ": no slice-then-redact call remains");
    assert.ok(/console\.error\(`\[email\] \$\{logKey\}: \$\{redactAddresses\(/.test(fn), n + ": the catch log line is redacted");
  });
});

/* ---- (1) constant-time cron-secret compare ---- */
let cronMatch = null, ctEq = null, sha = null;
check("B5 (1): both cron functions carry an identical plain-JS '@cronSecret' mirror block: sha256Bytes over crypto.subtle.digest('SHA-256'), bytesEqualConstantTime (an |= XOR fold, no return / break inside the loop) and cronSecretMatches(given, expected)", () => {
  const blocks = Object.entries(CRON_FNS).map(([n, s]) => [n, blockOf(s, n, "cronSecret")]);
  blocks.forEach(([n, b]) => plainJs(b, n));
  identical(blocks, "cronSecret");
  const b = blocks[0][1];
  assert.ok(/crypto\.subtle\.digest\("SHA-256"/.test(b), "SHA-256 through crypto.subtle.digest");
  const cmp = b.slice(b.indexOf("function bytesEqualConstantTime("));
  assert.ok(cmp.length > 50, "bytesEqualConstantTime defined");
  const body = cmp.slice(0, cmp.indexOf("\n}"));
  const loop = body.slice(body.indexOf("for ("));
  assert.ok(loop.length > 10, "the compare has a loop");
  assert.ok(/\|=/.test(loop), "the loop XOR-folds with |=");
  assert.ok(!/\b(return|break)\b/.test(loop.slice(0, loop.lastIndexOf("return"))), "no return / break inside the loop (no early exit)");
  const api = new Function(b + "\nreturn { cronSecretMatches, bytesEqualConstantTime, sha256Bytes };")();
  ["cronSecretMatches", "bytesEqualConstantTime", "sha256Bytes"].forEach((k) => assert.strictEqual(typeof api[k], "function", k + " is a function"));
  cronMatch = api.cronSecretMatches; ctEq = api.bytesEqualConstantTime; sha = api.sha256Bytes;
});
const SECRET = "a-32-character-secret-for-tests!";
acheck("B5 (1): cronSecretMatches - the configured value -> true; a wrong value, a prefix, a superset, a one-character header, an empty header, a missing header (null / undefined) -> false", async () => {
  if (!cronMatch) throw new Error("cron-secret block did not load");
  assert.strictEqual(await cronMatch(SECRET, SECRET), true, "equal");
  assert.strictEqual(await cronMatch("b-32-character-secret-for-tests!", SECRET), false, "one character off");
  assert.strictEqual(await cronMatch(SECRET.slice(0, 31), SECRET), false, "a prefix");
  assert.strictEqual(await cronMatch(SECRET + "x", SECRET), false, "a superset");
  assert.strictEqual(await cronMatch("a", SECRET), false, "a short header");
  assert.strictEqual(await cronMatch("", SECRET), false, "an empty header");
  assert.strictEqual(await cronMatch(null, SECRET), false, "no header (req.headers.get -> null)");
  assert.strictEqual(await cronMatch(undefined, SECRET), false, "undefined header");
  assert.strictEqual(await cronMatch(123, SECRET), false, "a non-string header");
});
acheck("B5 (1): cronSecretMatches fails closed - an empty / missing configured secret refuses everything, even an empty or identical header", async () => {
  if (!cronMatch) throw new Error("cron-secret block did not load");
  assert.strictEqual(await cronMatch("", ""), false, "both empty");
  assert.strictEqual(await cronMatch("x", ""), false, "secret unset");
  assert.strictEqual(await cronMatch(null, null), false, "both null");
  assert.strictEqual(await cronMatch(undefined, undefined), false, "both undefined");
  assert.strictEqual(await cronMatch(SECRET, 42), false, "a non-string secret");
});
acheck("B5 (1): sha256Bytes yields 32 deterministic bytes (the known digest of 'abc'); bytesEqualConstantTime is true only for equal bytes of equal length", async () => {
  if (!sha || !ctEq) throw new Error("cron-secret block did not load");
  const d = await sha("abc");
  assert.ok(d instanceof Uint8Array && d.length === 32, "32 bytes");
  assert.strictEqual(Array.from(d).map((x) => x.toString(16).padStart(2, "0")).join(""), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "SHA-256('abc')");
  assert.deepStrictEqual(Array.from(await sha("abc")), Array.from(d), "deterministic");
  assert.strictEqual(ctEq(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.strictEqual(ctEq(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.strictEqual(ctEq(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2])), false, "a shorter array is not a prefix match");
  assert.strictEqual(ctEq(new Uint8Array([]), new Uint8Array([])), true, "two empty arrays are equal (cronSecretMatches never gets here: it refuses empties first)");
});
check("B5 (1) source pins: daily-reminder gate is await cronSecretMatches(req.headers.get(\"x-cron-secret\"), CRON_SECRET) ahead of the try (config checks, body); office-notifications authorize() judges the header with await cronSecretMatches(hdr, CRON_SECRET); no === / !== against CRON_SECRET remains in either", () => {
  const h = drSrc.slice(drSrc.indexOf("serve(async (req) =>"));
  const gate = h.indexOf('await cronSecretMatches(req.headers.get("x-cron-secret"), CRON_SECRET)');
  assert.ok(gate > 0, "daily-reminder uses the constant-time compare in its handler");
  assert.ok(gate < h.indexOf("try {"), "the gate sits before the try block (before the config checks and the body)");
  assert.ok(/json\(401, \{ error: "unauthorized" \}\)/.test(h.slice(gate, gate + 300)), "a refusal is still 401 unauthorized");
  const a = onSrc.slice(onSrc.indexOf("async function authorize("));
  assert.ok(/await cronSecretMatches\(hdr, CRON_SECRET\)/.test(a.slice(0, 700)), "office-notifications authorize uses the compare on the presented header");
  Object.entries(CRON_FNS).forEach(([n, s]) => assert.ok(!/[!=]==\s*CRON_SECRET\b|\bCRON_SECRET\s*[!=]==/.test(s), n + ": no string equality on CRON_SECRET"));
});

/* ---- (3) send-notification: trade_id + party check, the cap, config checks below the gate ---- */
let isTradeType = null, tradeIdOf = null, targetCap = null, tradePartyCheck = null;
check("B5 (3): the sendGate block also defines isTradeType(type), tradeIdOf(data), targetCap(rosterCount) and tradePartyCheck(trade, targetIds)", () => {
  const api = new Function(gateBlock() + "\nreturn { isTradeType, tradeIdOf, targetCap, tradePartyCheck };")();
  ["isTradeType", "tradeIdOf", "targetCap", "tradePartyCheck"].forEach((k) => assert.strictEqual(typeof api[k], "function", k + " is a function"));
  isTradeType = api.isTradeType; tradeIdOf = api.tradeIdOf; targetCap = api.targetCap; tradePartyCheck = api.tradePartyCheck;
});
const UUID = "00000000-0000-4000-8000-0000000000b5"; // a fixture id (the privacy scan reads any other uuid as a session id)
check("B5 (3): isTradeType - the four trade_* categories only", () => {
  if (!isTradeType) throw new Error("gate block did not load");
  ["trade_proposed", "trade_accepted", "trade_declined", "trade_applied"].forEach((t) => assert.strictEqual(isTradeType(t), true, t));
  ["shift_claimed", "vacation_logged", "test", "schedule_published", "trade", "", null, undefined].forEach((t) => assert.strictEqual(isTradeType(t), false, String(t)));
});
check("B5 (3): tradeIdOf - a uuid string (trimmed, either case) -> the id; missing / empty / non-uuid / non-string / no data -> null", () => {
  if (!tradeIdOf) throw new Error("gate block did not load");
  assert.strictEqual(tradeIdOf({ trade_id: UUID }), UUID);
  assert.strictEqual(tradeIdOf({ trade_id: "  " + UUID.toUpperCase() + " " }), UUID.toUpperCase());
  [{}, { trade_id: "" }, { trade_id: "abc" }, { trade_id: 12 }, { trade_id: null }, { trade_id: UUID + "'" }, { trade_ids: [UUID] }, null, undefined, "x"].forEach((d) => assert.strictEqual(tradeIdOf(d), null, JSON.stringify(d)));
});
check("B5 (3): targetCap - roster size + 1 (6 -> 7, 8 -> 9, 1 -> 2); an unknown roster (0 / null / NaN / negative) falls back to the group's six + 1 = 7", () => {
  if (!targetCap) throw new Error("gate block did not load");
  assert.strictEqual(targetCap(6), 7); assert.strictEqual(targetCap(8), 9); assert.strictEqual(targetCap(1), 2); assert.strictEqual(targetCap("6"), 7);
  [0, null, undefined, NaN, -3, "junk"].forEach((n) => assert.strictEqual(targetCap(n), 7, String(n)));
});
check("B5 (3): tradePartyCheck - the row's two parties == targetIds as a set (order / duplicates / number-vs-string ignored) passes; a third id, one party only, a different party, a broadcast (null), an empty list, a missing row or a row without both parties -> a refusal sentence", () => {
  if (!tradePartyCheck) throw new Error("gate block did not load");
  const row = { from_surgeon_id: "s3", to_surgeon_id: "s2" };
  assert.strictEqual(tradePartyCheck(row, ["s3", "s2"]), null);
  assert.strictEqual(tradePartyCheck(row, ["s2", "s3"]), null, "order");
  assert.strictEqual(tradePartyCheck(row, ["s2", "s3", "s2"]), null, "a duplicate of a party");
  assert.strictEqual(tradePartyCheck({ from_surgeon_id: 3, to_surgeon_id: 2 }, ["3", "2"]), null, "numbers compare as strings");
  const refused = (trade, ids, why) => { const r = tradePartyCheck(trade, ids); assert.strictEqual(typeof r, "string", why); assert.ok(r.length > 0, why + " is a sentence"); };
  refused(row, ["s3", "s2", "s4"], "a third id");
  refused(row, ["s3"], "one party only");
  refused(row, ["s3", "s4"], "a different party");
  refused(row, ["s1", "s4"], "neither party");
  refused(row, null, "a broadcast");
  refused(row, [], "an empty list");
  refused(null, ["s3", "s2"], "no row (unknown trade_id)");
  refused({ from_surgeon_id: "s3" }, ["s3", "s2"], "a row without a to party");
  refused({ from_surgeon_id: "s3", to_surgeon_id: null }, ["s3"], "a null party");
});
/* ---- Prompt 19 S3 (Faraz 9/24): an accepted give's trade_applied mail also goes to the scheduler(s) ----
   The client sends the give's trade_applied to [from, to, ...schedulerIds]. The gate keeps every B5 refusal and widens
   exactly one: on trade_applied (only) scheduler-linked ids may ride BESIDE the two parties - the parties stay required,
   nobody else is allowed; the other trade_* categories stay "exactly the two parties". Prepared as v7, NOT deployed. */
let tradeExtraIds = null;
check("Prompt 19 S3: the sendGate block defines tradeExtraIds(type, schedulerIds) - trade_applied -> the scheduler-linked ids (as strings); every other type, the other trade_* included, -> [] (a missing list -> [])", () => {
  const api = new Function(gateBlock() + "\nreturn { tradeExtraIds: typeof tradeExtraIds === 'function' ? tradeExtraIds : null };")();
  assert.strictEqual(typeof api.tradeExtraIds, "function", "tradeExtraIds is a function in the @sendGate block");
  tradeExtraIds = api.tradeExtraIds;
  assert.deepStrictEqual(tradeExtraIds("trade_applied", ["s1", 6]), ["s1", "6"]);
  assert.deepStrictEqual(tradeExtraIds("trade_applied", null), []);
  ["trade_proposed", "trade_accepted", "trade_declined", "shift_claimed", "vacation_logged", "test", ""].forEach((t) => assert.deepStrictEqual(tradeExtraIds(t, ["s1"]), [], t));
});
check("Prompt 19 S3: tradePartyCheck(trade, targetIds, extraIds) - with extraIds (trade_applied's scheduler ids) the two parties are REQUIRED and the extra ids ALLOWED, nobody else; without extraIds the check is exactly B5's (a scheduler id beside the parties is refused)", () => {
  if (!tradePartyCheck) throw new Error("gate block did not load");
  const row = { from_surgeon_id: "s3", to_surgeon_id: "s2" };
  const refused = (trade, ids, extra, why) => { const r = tradePartyCheck(trade, ids, extra); assert.strictEqual(typeof r, "string", why + " must be refused"); assert.ok(r.length > 0, why + " is a sentence"); return r; };
  assert.strictEqual(tradePartyCheck(row, ["s3", "s2", "s1"], ["s1"]), null, "the parties + the scheduler");
  assert.strictEqual(tradePartyCheck(row, ["s1", "s2", "s3"], ["s1"]), null, "order");
  assert.strictEqual(tradePartyCheck(row, ["s3", "s2", "s1", "s6"], ["s1", "s6"]), null, "two scheduler-linked ids");
  assert.strictEqual(tradePartyCheck(row, ["s3", "s2"], ["s1"]), null, "the scheduler is allowed, not required (a failed lookup mails the parties)");
  assert.strictEqual(tradePartyCheck({ from_surgeon_id: "s1", to_surgeon_id: "s2" }, ["s1", "s2"], ["s1"]), null, "a scheduler who is a party counts once");
  assert.ok(/both of the trade's parties|two parties/.test(refused(row, ["s2", "s1"], ["s1"], "a party missing (the giver)")));
  refused(row, ["s3", "s1"], ["s1"], "a party missing (the receiver)");
  refused(row, ["s3", "s2", "s4"], ["s1"], "a non-scheduler third id");
  refused(row, ["s3", "s2", "s1", "s4"], ["s1"], "a non-scheduler fourth id");
  refused(row, ["s3", "s2", "s1"], [], "a scheduler id with no extra list (every other trade_* category)");
  refused(row, ["s3", "s2", "s1"], undefined, "a scheduler id without the third argument (B5's call shape)");
  refused(row, null, ["s1"], "a broadcast");
  refused(row, [], ["s1"], "an empty list");
  refused(null, ["s3", "s2", "s1"], ["s1"], "no row (unknown trade_id)");
  refused({ from_surgeon_id: "s3", to_surgeon_id: null }, ["s3", "s1"], ["s1"], "a row without both parties");
});
check("Prompt 19 S3 review: tradePartyCheck's fourth argument senderId - a surgeon sender (non-null senderId) must be one of the row's two parties even when scheduler ids may ride along (a surgeon-role account linked to a scheduler id cannot mail about someone else's trade); null (admin / scheduler caller) skips it; tradeNamesOthers(trade, targetIds) - true only when targetIds names an id outside the row's two parties", () => {
  const api = new Function(gateBlock() + "\nreturn { tradeNamesOthers: typeof tradeNamesOthers === 'function' ? tradeNamesOthers : null };")();
  if (!tradePartyCheck) throw new Error("gate block did not load");
  const row = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  const r1 = tradePartyCheck(row, ["s1", "s2", "s3"], ["s1"], "s1");
  assert.strictEqual(typeof r1, "string", "a surgeon sender who is not a party is refused (s1 linked to a scheduler account, trade s2 -> s3)");
  assert.ok(/sender must be a party/.test(r1), r1);
  assert.strictEqual(typeof tradePartyCheck(row, ["s2", "s3"], [], "s4"), "string", "a non-party sender, v6 shape");
  assert.strictEqual(tradePartyCheck(row, ["s1", "s2", "s3"], ["s1"], "s2"), null, "the giver");
  assert.strictEqual(tradePartyCheck(row, ["s1", "s2", "s3"], ["s1"], "s3"), null, "the receiver");
  assert.strictEqual(tradePartyCheck(row, ["s1", "s2", "s3"], ["s1"], null), null, "an admin / scheduler caller (no sender check)");
  assert.strictEqual(tradePartyCheck(row, ["s2", "s3"]), null, "B5's two-argument call shape is unchanged");
  assert.strictEqual(typeof api.tradeNamesOthers, "function", "tradeNamesOthers is a function in the @sendGate block");
  assert.strictEqual(api.tradeNamesOthers(row, ["s3", "s2"]), false, "exactly the parties");
  assert.strictEqual(api.tradeNamesOthers(row, ["s3", "s3"]), false, "a subset of the parties");
  assert.strictEqual(api.tradeNamesOthers(row, ["s3", "s2", "s1"]), true, "a third id");
  assert.strictEqual(api.tradeNamesOthers(row, null), false, "a broadcast (refused elsewhere)");
  assert.strictEqual(api.tradeNamesOthers(null, ["s1"]), false, "no row (refused elsewhere)");
});
check("Prompt 19 S3: sendGate - a surgeon's trade_applied may ALSO carry scheduler-linked ids (himself required, at most the two parties besides the schedulers; an empty scheduler list fails closed); trade_proposed / trade_accepted / trade_declined keep 'the two parties only'", () => {
  if (!sendGate) throw new Error("gate block did not load");
  allow(surgeon, "trade_applied", ["s3", "s2", "s1"]);
  allow(surgeon, "trade_applied", ["s1", "s2", "s3"]);
  allow(surgeon, "trade_applied", ["s2", "s3"]);
  assert.strictEqual(sendGate(surgeon, "trade_applied", ["s3", "s2", "s1", "s6"], ["s1", "s6"]), null, "two scheduler-linked ids beside the parties");
  deny(surgeon, "trade_applied", ["s3", "s2", "s4"], "a non-scheduler third id");
  deny(surgeon, "trade_applied", ["s2", "s1"], "the caller is not among the targets");
  deny(surgeon, "trade_applied", ["s3", "s2", "s1", "s4"], "a non-scheduler beside the scheduler");
  assert.strictEqual(typeof sendGate(surgeon, "trade_applied", ["s3", "s2", "s1"], []), "string", "an empty scheduler list refuses the third id (fail closed)");
  ["trade_proposed", "trade_accepted", "trade_declined"].forEach((t) => deny(surgeon, t, ["s3", "s2", "s1"], t + " to a scheduler beside the parties"));
});
check("Prompt 19 S3 source pins - send-notification: after the trade row is read, extraIds = tradeExtraIds(type, ...) ONLY when trade_applied names an id beyond the two parties (a v6-shaped send never depends on the extra lookup); a privileged caller reads the scheduler ids there; tradePartyCheck(trade, targetIds, extraIds, senderId) with the surgeon sender's person id (null when privileged); the surgeon path keeps the list read before sendGate; the header documents v7", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const party = h.indexOf("tradePartyCheck(");
  assert.ok(party > 0, "tradePartyCheck is called in the handler");
  const ex = h.indexOf('const extraIds = type === "trade_applied" && tradeNamesOthers(trade, targetIds) ? tradeExtraIds(type, privileged ? await loadSchedulerIds() : schedulerIds) : [];');
  assert.ok(ex > 0, "the extra ids are read only for a trade_applied that names someone beyond the parties (a scheduler / admin caller reads them there; a surgeon's list was read before sendGate)");
  assert.ok(ex > h.indexOf("shift_trade_requests?select=from_surgeon_id,to_surgeon_id") && ex < party, "after the trade row is read, before the party check");
  assert.ok(h.includes("const partyDenied = tradePartyCheck(trade, targetIds, extraIds, privileged ? null : caller.personId);"), "tradePartyCheck gets the extra ids and the surgeon sender");
  assert.ok(!h.includes('type === "trade_applied" && privileged ? await loadSchedulerIds()'), "no unconditional privileged lookup");
  assert.ok(/const schedulerIds = privileged \? \[\] : await loadSchedulerIds\(\);/.test(h), "the surgeon path is unchanged");
  assert.ok(/Prompt 19 S3/.test(snSrc) && /\bv7\b/.test(snSrc), "the file header names the Prompt 19 S3 change (v7)");
  assert.ok(/trade_applied[^\n]*scheduler/.test(snSrc.slice(0, snSrc.indexOf("import "))), "the payload contract names trade_applied's scheduler ids");
});
check("Prompt 19 S3: edge-functions/README.md - section 3 carries the DEPLOYED send-notification v6 -> v7 row (deploy BEFORE the Prompt 19 client push) with the proofs to observe; section 5 lists the trade_applied + scheduler check; the gate row names it", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  assert.ok(/Prompt 19/.test(s3), "section 3 names Prompt 19");
  assert.ok(/send-notification[^\n]*v6 -> v7 \(deployed 2026-09-25 05:36/.test(s3), "section 3: send-notification v6 -> v7 (deployed 2026-09-25 05:36 UTC)");
  assert.ok(/BEFORE the Prompt 19 client push/.test(s3), "section 3 states the order (v7 first - under v6 the give's applied mail is refused whole)");
  const row = s3.split("\n").find((l) => /v6 -> v7 \(deployed/.test(l)) || "";
  assert.ok(/403/.test(row) && /scheduler/.test(row) && /trade_applied/.test(row), "the pending row names the proofs (a scheduler beside the parties passes; a third surgeon still 403): " + row.slice(0, 160));
  const s5 = readme.slice(readme.indexOf("### send-notification"), readme.indexOf("### daily-reminder"));
  assert.ok(/Prompt 19/.test(s5) && /trade_applied/.test(s5) && /scheduler/.test(s5), "section 5 lists the trade_applied + scheduler case");
  const gateRow = readme.split("\n").find((l) => /^\| send-notification \| OFF \|/.test(l)) || "";
  assert.ok(/trade_applied[^|]*scheduler/.test(gateRow), "the gate row names trade_applied's scheduler ids: " + gateRow.slice(0, 120));
});
check("B5 (3) handler order: SUPABASE_URL / service-key check -> GoTrue -> role read -> senderRole 403 -> ONLY THEN the RESEND_API_KEY / NOTIFICATION_FROM_EMAIL 500s (an unauthenticated caller learns nothing about configuration) -> body -> targetIds normalised -> roster read -> cap 400 -> sendGate 403 -> trade_*: tradeIdOf 400 -> shift_trade_requests read by encoded id (service role, the two party columns) -> tradePartyCheck 403 -> resolveRecipients(cat, targetIds, roster.names)", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const sb = h.indexOf("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  const gotrue = h.indexOf("/auth/v1/user");
  const early = h.indexOf("senderRole(");
  const resend = h.indexOf('"RESEND_API_KEY not configured"');
  const from = h.indexOf('"NOTIFICATION_FROM_EMAIL not configured"');
  const body = h.indexOf("req.json()");
  const norm = h.indexOf("targetIds = body.targetIds.map(");
  const roster = h.indexOf("await loadRoster()");
  const cap = h.indexOf("targetCap(");
  const gate = h.indexOf("sendGate(");
  const tid = h.indexOf("tradeIdOf(data)");
  const tread = h.indexOf("shift_trade_requests?select=from_surgeon_id,to_surgeon_id&id=eq.${encodeURIComponent(tradeId)}");
  const party = h.indexOf("tradePartyCheck(");
  const resolve = h.indexOf("resolveRecipients(cat, targetIds, roster.names)");
  assert.ok(sb > 0 && sb < gotrue, "the injected-key check stays first (the GoTrue call needs it)");
  assert.ok(early > gotrue, "senderRole after GoTrue");
  assert.ok(resend > early && from > resend && resend < body, "the two mail-config 500s sit after the role gate and before the body is read");
  assert.strictEqual((h.match(/not configured"/g) || []).length, 2, "exactly two mail-config checks in the handler");
  assert.ok(norm > body && roster > norm && cap > roster && cap < gate, "roster read, then the cap, after normalisation and before the party gate");
  assert.ok(/json\(400, \{ error: /.test(h.slice(cap, cap + 400)), "over the cap answers 400");
  assert.ok(gate > cap && tid > gate && tread > tid && party > tread && resolve > party, "sendGate -> tradeIdOf -> row read -> tradePartyCheck -> resolveRecipients");
  assert.ok(/isTradeType\(type\)/.test(h.slice(gate, tid)), "the trade checks are gated on isTradeType(type)");
  assert.ok(/json\(400, \{ error: /.test(h.slice(tid, tid + 400)), "a missing / malformed trade_id answers 400");
  assert.ok(/json\(403, \{ error: `not allowed: /.test(h.slice(party, party + 400)), "a party mismatch answers 403 like the other gate refusals");
  assert.ok(/async function loadRoster\(\)[\s\S]{0,400}call_schedule_data\?select=data&id=eq\.main/.test(snSrc), "loadRoster reads the blob once (names + count)");
  assert.ok(!/resolveRecipients\(cat, targetIds\)/.test(h), "the old two-argument resolveRecipients call is gone (the roster is read once, before the cap)");
  assert.ok(!/loadRosterNames\(/.test(snSrc), "loadRosterNames is replaced by loadRoster");
});
check("B5 (3): the new refusal log lines carry the role, the type and counts only - no person id, no user id, no trade id, no address", () => {
  const lines = snSrc.split("\n").filter((l) => /rejected \((400|403)\)/.test(l));
  assert.ok(lines.length >= 5, "five refusal log lines (role, cap, gate, trade_id, party); found " + lines.length);
  lines.forEach((l) => {
    assert.ok(/role=\$\{/.test(l), "the log line names the role: " + l.trim());
    assert.ok(!/personId|person_id|uid|user\.id|email|tradeId|trade_id\}/.test(l), "the log line carries no person id / user id / trade id / address: " + l.trim());
  });
});
/* ---- Prompt 19 S4 (Faraz 9/24): a give's e-mail is headed as a give - through the existing trade_* categories ----
   The client marks a give's mail with data.kind 'give' (proposed, declined, applied); send-notification's frame heading
   (and the default subject) then reads "Day Offered" / "Give Accepted" / "Give Declined" / "Give Applied". No new
   category, no gate change: the plain-JS block between '// @giveFrame-start' and '// @giveFrame-end' is extracted and run. */
check("Prompt 19 S4: send-notification's '@giveFrame' block defines frameTitle(type, baseTitle, data) - data.kind 'give' on trade_proposed / accepted / declined / applied -> 'Day Offered' / 'Give Accepted' / 'Give Declined' / 'Give Applied'; a trade (no kind, kind 'trade'), another category with kind give, or no data -> the category's own title", () => {
  const i = snSrc.search(/^\/\/ @giveFrame-start[ \t]*$/m), j = snSrc.search(/^\/\/ @giveFrame-end[ \t]*$/m);
  assert.ok(i >= 0 && j > i, "send-notification/index.ts carries '// @giveFrame-start' / '// @giveFrame-end' on lines of their own");
  const block = snSrc.slice(i + "// @giveFrame-start".length, j);
  plainJs(block, "send-notification @giveFrame");
  const frameTitle = new Function(block + "\nreturn frameTitle;")();
  assert.strictEqual(typeof frameTitle, "function", "frameTitle is a function");
  assert.strictEqual(frameTitle("trade_proposed", "Shift Trade Proposed", { kind: "give" }), "Day Offered");
  assert.strictEqual(frameTitle("trade_accepted", "Shift Trade Accepted", { kind: "give" }), "Give Accepted");
  assert.strictEqual(frameTitle("trade_declined", "Shift Trade Declined", { kind: "give" }), "Give Declined");
  assert.strictEqual(frameTitle("trade_applied", "Shift Trade Applied", { kind: "give" }), "Give Applied");
  assert.strictEqual(frameTitle("trade_applied", "Shift Trade Applied", {}), "Shift Trade Applied", "a trade (no kind)");
  assert.strictEqual(frameTitle("trade_applied", "Shift Trade Applied", { kind: "trade" }), "Shift Trade Applied", "kind trade");
  assert.strictEqual(frameTitle("trade_applied", "Shift Trade Applied", { kind: "GIVE" }), "Shift Trade Applied", "only the exact value");
  assert.strictEqual(frameTitle("shift_claimed", "Shift Taken", { kind: "give" }), "Shift Taken", "another category keeps its title");
  assert.strictEqual(frameTitle("trade_applied", "Shift Trade Applied", null), "Shift Trade Applied", "no data");
  assert.strictEqual(frameTitle("constructor", "X", { kind: "give" }), "X", "no prototype key is a give category");
});
check("Prompt 19 S4 source pins - send-notification: buildEmail heads the frame with frameTitle(type, cat.title, data) (the h2 and the default subject); the gate never reads data.kind; the header names the S4 change (v7, deployed 2026-09-25 05:36 UTC - P20 R1: the header says so and names the Followers change as the pending v8); README section 3's v7 row names the give headings", () => {
  const b = snSrc.slice(snSrc.indexOf("function buildEmail("), snSrc.indexOf("return { subject, html };", snSrc.indexOf("function buildEmail(")));
  assert.ok(b.includes("const title = frameTitle(type, cat.title, data);"), "the heading comes from frameTitle");
  assert.ok(b.includes(": `${title} - ${APP_NAME}`;"), "the default subject uses it");
  assert.ok(b.includes('<h2 style="margin:0;font-size:18px;">${escHtml(title)}</h2>'), "the frame's h2 uses it");
  assert.ok(!b.includes("escHtml(cat.title)"), "no heading from cat.title left");
  const gate = snSrc.slice(snSrc.search(/^\/\/ @sendGate-start[ \t]*$/m), snSrc.search(/^\/\/ @sendGate-end[ \t]*$/m));
  assert.ok(!/kind/.test(gate), "the gate never reads kind (the heading is cosmetic)");
  const head = snSrc.slice(0, snSrc.indexOf("import "));
  assert.ok(/Prompt 19 S4/.test(head) && /data\.kind/.test(head) && /Give Applied/.test(head), "the header documents the give headings");
  // P20 R1 (review): v7 is live (README section 3's record), so the header no longer calls it pending; this source is the pending v8
  assert.ok(!/NOT deployed yet/.test(head) && !/pending v7/.test(head), "the header must not call Prompt 19's v7 pending (deployed 2026-09-25 05:36 UTC)");
  assert.ok(/GIVE A DAY \(Prompt 19 S3, 2026-09-24; v7, deployed 2026-09-25 05:36 UTC;/.test(head), "the GIVE A DAY paragraph records v7 as deployed 2026-09-25 05:36 UTC");
  // pin moved deliberately (Prompt 30): README section 3 said the v8 wording flips, with its pin, at the next source change -
  // Prompt 30 is that change, so the FOLLOWERS paragraph now records v8 as deployed and the PHONE PUSH paragraph is the pending v10
  assert.ok(/FOLLOWERS \(Prompt 20 F3, Faraz 9\/24; revision o; v8 on base v7 - deployed 2026-09-27 00:46 UTC; README section 3\)/.test(head), "the FOLLOWERS paragraph records v8 (on base v7) as deployed 2026-09-27 00:46 UTC");
  // pin moved deliberately 10/26 (the PGRST303 retry, the next source change): README section 3 ("Deploy record - Prompt 30") said
  // the PHONE PUSH wording flips, with its pin, at the next source change - so the paragraph now records v12 as deployed (2026-10-03
  // 16:37:59 UTC; the re-download was ab7a6a70...) and the TOKEN RACE RETRY paragraph is the pending v13 on base v12
  assert.ok(/PHONE PUSH \(Prompt 30, Faraz 10\/2 "Davenport's look, Silvis's own push"; deployed 2026-10-03 16:37:59 UTC as v12; README section 3\)/.test(head), "the PHONE PUSH paragraph records v12 as deployed 2026-10-03 16:37:59 UTC");
  // pin kept deliberately 10/27 (the deploy's record step): v13 is deployed (2026-10-27 03:30:17 UTC), so the TOKEN RACE RETRY paragraph
  // keeps its as-deployed wording until the next source change
  assert.ok(/TOKEN RACE RETRY \(2026-10-26; v13 on base v12 - prepared, NOT deployed; README section 3 "2026-10-26 - the PGRST303 retry"\)/.test(head), "the TOKEN RACE RETRY paragraph keeps its as-deployed wording (v13 on base v12 - prepared, NOT deployed; v13 deployed 2026-10-27 03:30:17 UTC) until the next source change");
  {
    // the record step (10/3): README section 3 carries the deploy record and the flip rule; the source is byte-identical to what was deployed
    const s3p = readme.slice(readme.indexOf("### Deploy record - Prompt 30 (phone push)"), readme.indexOf("### Deploy record - Prompt 26"));
    assert.ok(/DEPLOYED 2026-10-03 16:37:59 UTC by Faraz \(v11 -> v12\)/.test(s3p) && /The source's own header still reads `v10 on base v9 - prepared, NOT deployed`/.test(s3p) && /that wording flips,\nwith its pin, at the next source change/.test(s3p), "README section 3's Prompt 30 record: DEPLOYED v11 -> v12, the header kept as deployed until the next source change");
    // pin moved deliberately 10/26: was the deployed v12's ab7a6a70dd6d2556af967a57040df64827c3acbf710d13784023d3ed847847fa (the 10/3
    // re-download) - this source became the prepared v13, the PGRST303 retry; pin kept deliberately 10/27 (the deploy's record step):
    // it IS the deployed v13 (2026-10-27 03:30:17 UTC; RETRY_DEPLOYED_SHA256, at the top of this file)
    assert.strictEqual(sha256Of("edge-functions/send-notification/index.ts"), RETRY_DEPLOYED_SHA256["send-notification"], "edge-functions/send-notification/index.ts must stay byte-identical to the deployed v13 (the PGRST303 retry, deployed 2026-10-27 03:30:17 UTC - the staged file and the re-download) until the next deploy - a source change needs a new deploy and record, and this pin moves with it");
  }
  const pc = (head.split("\n").find((l) => l.includes("POST { type: string, data: {")) || "");
  assert.ok(pc.includes("kind?: 'give'"), "the Payload contract line names the optional data.kind: " + pc.trim());
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const row = s3.split("\n").find((l) => /v6 -> v7 \(deployed/.test(l)) || "";
  assert.ok(/data\.kind/.test(row) && /Give Applied/.test(row) && /Day Offered/.test(row), "the pending v7 row names the S4 give headings: " + row.slice(0, 160));
});
check("B5 (3): index-source.html - every trade_* sendEmailNotif call passes data.trade_id (the shift_trade_requests row id) so the v6 function accepts it; there is no trade_accepted mail call", () => {
  const calls = appSrc.split("\n").filter((l) => /sendEmailNotif\("trade_/.test(l));
  // Prompt 19 S3: a fifth call - the applied give's mail (notifyGiveApplied: the parties + the scheduler ids, v7)
  assert.strictEqual(calls.length, 5, "five trade_* mail calls (proposed, applied, applied-as-a-unit, the applied give, declined); found " + calls.length);
  calls.forEach((l) => assert.ok(/trade_id:\s*(first|t)\.id\b/.test(l), "the call carries trade_id: <row>.id -> " + l.trim().slice(0, 140)));
  assert.strictEqual(calls.filter((l) => /"trade_proposed"/.test(l)).length, 1);
  assert.strictEqual(calls.filter((l) => /"trade_applied"/.test(l)).length, 3);
  assert.strictEqual(calls.filter((l) => /"trade_declined"/.test(l)).length, 1);
  assert.ok(!/sendEmailNotif\("trade_accepted"/.test(appSrc), "no trade_accepted mail call (the app posts the in-app note only)");
});
check("B5: edge-functions/README.md - section 5 lists the new refusals with their codes (trade_* without data.trade_id -> 400, a trade_id whose parties are not the targetIds -> 403, targetIds over the cap -> 400, a wrong / missing x-cron-secret -> 401 unchanged) and section 3 carries the pending deploy-record line (send-notification v6 pending, daily-reminder v5 pending, office-notifications pending)", () => {
  const s5 = readme.slice(readme.indexOf("### send-notification"), readme.indexOf("### daily-reminder"));
  assert.ok(/trade_id/.test(s5) && /400/.test(s5), "section 5: trade_* without data.trade_id -> 400");
  assert.ok(/parties/.test(s5) && /403/.test(s5), "section 5: a party mismatch -> 403");
  assert.ok(/cap/.test(s5) && /roster size \+ 1/.test(s5), "section 5: the cap (roster size + 1) -> 400");
  assert.ok(/configuration/.test(s5), "section 5 says an unauthenticated caller sees 401 before any configuration check");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  assert.ok(/send-notification[^\n]*v6 \(deployed 2026-09-24 03:21/.test(s3), "section 3: send-notification v6 deployed 2026-09-24 03:21 UTC");
  assert.ok(/daily-reminder[^\n]*v5 \(deployed 2026-09-24 03:20/.test(s3), "section 3: daily-reminder v5 deployed 2026-09-24 03:20 UTC");
  assert.ok(/office-notifications[^\n]*v3 \(deployed 2026-09-24 03:20/.test(s3), "section 3: office-notifications v3 deployed 2026-09-24 03:20 UTC");
  assert.ok(/Prompt 16/.test(s3) && /constant-time|timing-safe/.test(s3), "section 3 names the B5 change");
  const dr = readme.slice(readme.indexOf("### daily-reminder"), readme.indexOf("## 6."));
  assert.ok(/wrong secret|wrong x-cron-secret|wrong value/i.test(dr) && /401/.test(dr), "section 5 daily-reminder: a wrong secret -> 401 (the same 401 as no secret)");
});

/* =====================================================================
   Item D (2026-09-24) - Khan's combined calendar (calendar-sync ?surgeon=<CODE>&east=1) and the office
   digest's "<Name> at Davenport this week" section. Two plain-JS mirror blocks, extracted and evaluated
   like the B5 ones: '@eastCalendar' (identical in calendar-sync AND office-notifications; its
   eastBusyDays is pinned against east-feed.js deriveKhanBusyDays - the app's own derivation) and
   '@icsCore' (calendar-sync only: the whole event / .ics shaping, so a real feed is built here from
   fixture rows - two Silvis days + two east_feed days - with no network and no Deno).
   ===================================================================== */
const csSrc = read("edge-functions/calendar-sync/index.ts");
const ef = require("../east-feed.js");
const EAST_FNS = { "calendar-sync": csSrc, "office-notifications": onSrc };
const DAV_FAK = "s6"; // the DAVENPORT id in these fixtures (FAK is s6 there; the functions resolve it by code)
let eastApi = null;
check("Item D: calendar-sync and office-notifications carry an identical plain-JS '@eastCalendar' mirror block defining eastBusyDays, eastEntries, eastDigestLines, eastFeedPerson, eastVacationRanges, eastAwayRanges and the reason labels", () => {
  const blocks = Object.entries(EAST_FNS).map(([n, s]) => [n, blockOf(s, n, "eastCalendar")]);
  blocks.forEach(([n, b]) => plainJs(b, n));
  identical(blocks, "eastCalendar");
  const api = new Function(blocks[0][1] + "\nreturn { eastBusyDays, eastEntries, eastDigestLines, eastFeedPerson, eastVacationRanges, eastAwayRanges, eastMergeRanges, EAST_REASON_LABEL, EAST_REASON_ORDER };")();
  ["eastBusyDays", "eastEntries", "eastDigestLines", "eastFeedPerson", "eastVacationRanges", "eastAwayRanges", "eastMergeRanges"].forEach((k) => assert.strictEqual(typeof api[k], "function", k + " is a function"));
  assert.deepStrictEqual(api.EAST_REASON_LABEL, { "holiday": "Davenport holiday", "override": "Davenport day call", "service-week": "Davenport service week", "night": "Davenport night", "weekend": "Davenport weekend" }, "the five reason labels (override -> 'Davenport day call': the day-call slot a dayCallOverrides entry hands him for one day)");
  assert.deepStrictEqual(api.EAST_REASON_ORDER, ["holiday", "override", "service-week", "night", "weekend"], "title / UID precedence");
  eastApi = api;
});
// The east-feed.test.js fixture family: an old row with an override TO FAK, a FAK service week with a Wednesday
// override to someone else, Thu night + weekend (Fri + Sun), a Thanksgiving holiday unit, an isBackup week with a
// FAK night, an isFierceBackup week, holiday-24h-held-by-others weeks (override and night on the held days), Labor
// Day inside a FAK service week, a forecast row and a malformed row.
const EAST_WEEKS = [
  { weekMonday: "2026-10-26", data: { dayCall: "s2", nights: { mon: "s1", tue: "s3", wed: "s4", thu: "s5", wknd: "s7" }, off: "s6", dayCallOverrides: { "2026-10-28": "s6" } } },
  { weekMonday: "2026-11-02", data: { dayCall: "s6", nights: { mon: "s1", tue: "s2", wed: "s3", thu: "s4", wknd: "s5" }, off: "s7", isBackup: false, isFierceBackup: false, holidayCoverage: null, dayCallOverrides: { "2026-11-04": "s2" } } },
  { weekMonday: "2026-11-09", data: { dayCall: "s2", nights: { mon: "s1", tue: "s3", wed: "s4", thu: "s6", wknd: "s6" }, off: "s7", isBackup: false, isFierceBackup: false, holidayCoverage: null } },
  { weekMonday: "2026-11-23", data: { dayCall: "s1", nights: { mon: "s2", tue: "s3", wed: "s4", thu: "s5", wknd: "s7" }, off: "s6", holidayCoverage: { "2026-11-26": { surgeonId: "s6", role: "holiday_24h", name: "Thanksgiving", type: "major" }, "2026-11-27": { surgeonId: "s1", role: "holiday_24h" } } } },
  { weekMonday: "2026-12-14", data: { dayCall: "s3", nights: { mon: "s6", tue: "s1", wed: "s2", thu: "s4", wknd: "s5" }, off: "s7", isBackup: true, isFierceBackup: false, holidayCoverage: null } },
  { weekMonday: "2026-12-21", data: { dayCall: "s3", nights: { mon: "s1", tue: "s6", wed: "s2", thu: "s4", wknd: "s5" }, off: "s7", isBackup: false, isFierceBackup: true, holidayCoverage: null } },
  { weekMonday: "2026-12-28", data: { dayCall: "s6", nights: { mon: "s1", tue: "s2", wed: "s3", thu: "s6", wknd: "s6" }, off: "s7", holidayCoverage: { "2026-12-31": { surgeonId: "s5", role: "holiday_24h" }, "2027-01-01": { surgeonId: "s6", role: "holiday_24h" }, "2027-01-02": { surgeonId: "s5", role: "holiday_24h" } }, dayCallOverrides: { "2026-12-31": "s6" } } },
  { weekMonday: "2026-09-07", data: { dayCall: "s6", nights: { mon: "s3", tue: "s5", wed: "s7", thu: "s1", wknd: "s4" }, holidayCoverage: { "2026-09-07": { surgeonId: "s3", role: "holiday_24h" } } } },
  { weekMonday: "2026-12-07", data: { isForecast: true, runs: 100, fakBusyProbabilityByDay: { "2026-12-08": 0.9 } } },
  { weekMonday: "bad", data: { dayCall: "s6" } },
  null,
];
check("Item D mirror identity: eastBusyDays(weeks, id) returns the SAME busy set and the SAME per-day reasons as east-feed.js deriveKhanBusyDays over the fixture family (override / service-week / night / weekend / holiday / backup-week, holiday-24h precedence, forecast and malformed rows skipped); east_feed-shaped rows (week_monday) derive the same", () => {
  if (!eastApi) throw new Error("east block did not load");
  const mine = eastApi.eastBusyDays(EAST_WEEKS, DAV_FAK);
  const theirs = ef.deriveKhanBusyDays(EAST_WEEKS, DAV_FAK);
  assert.deepStrictEqual([...mine.busy].sort(), [...theirs.busy].sort(), "busy dates");
  assert.deepStrictEqual(mine.reasons, theirs.reasons, "reasons per date");
  assert.ok(mine.busy.size >= 12, "the fixture exercises a real spread (" + mine.busy.size + " busy days)");
  assert.deepStrictEqual(mine.reasons["2026-12-14"], ["night", "backup-week"], "an East backup week's shift is derived (and flagged) like the app does");
  assert.deepStrictEqual(mine.reasons["2026-12-31"], undefined, "an override to FAK on a day another surgeon holds as a 24h holiday derives nothing (holiday precedence)");
  const feedShaped = EAST_WEEKS.filter(Boolean).map((w) => ({ week_monday: w.weekMonday, data: w.data }));
  assert.deepStrictEqual(eastApi.eastBusyDays(feedShaped, DAV_FAK).reasons, theirs.reasons, "east_feed rows ({ week_monday, data }) derive the same");
  assert.strictEqual(eastApi.eastBusyDays(EAST_WEEKS, null).busy.size, 0, "no id -> nothing (the caller treats it as unresolved, never as free)");
});
check("Item D: eastFeedPerson is the app's eastVacationPerson predicate - enabled + a busy-day role + a code + not external; Fierce's derived-weeks feature and an outside surgeon are outside it", () => {
  if (!eastApi) throw new Error("east block did not load");
  const p = eastApi.eastFeedPerson;
  assert.strictEqual(p({ id: "s1", code: "FAK" }, { enabled: true, eastBlocksPrimary: true, eastBlocksBackup: false }), true, "Khan");
  assert.strictEqual(p({ id: "s5", code: "NF" }, { enabled: true }), false, "Fierce (derived weeks, no busy-day role)");
  assert.strictEqual(p({ id: "s2", code: "MAB" }, undefined), false, "no East feature");
  assert.strictEqual(p({ id: "x1", code: "LOC", type: "external" }, { enabled: true, eastBlocksPrimary: true }), false, "an outside surgeon");
  assert.strictEqual(p({ id: "s1", code: "" }, { enabled: true, eastBlocksPrimary: true }), false, "no code");
  assert.ok(/function eastVacationPerson\(s, ef\) \{\s*return !!\(s && ef && ef\.enabled && \(ef\.eastBlocksPrimary \|\| ef\.eastBlocksBackup\) && s\.code && s\.type !== "external"\);/.test(appSrc), "index-source.html's eastVacationPerson still reads the same way (the two predicates must not drift)");
});
// ICS fixture: two Silvis days for s1 (primary 10/5, backup 10/6 - CDT, 07:00 Central = 12:00Z) and one cached
// Davenport week with two FAK days (Tue 10/13 night, Thu 10/15 a day-call override TO him). Synthetic 2030 ranges for the
// away case (the same convention as the east_vacation_reviews probe).
const SILVIS_ROWS = [
  { day: "2026-10-05", primary_id: "s1", backup_id: "s2", external_cover: null, note: null },
  { day: "2026-10-06", primary_id: "s3", backup_id: "s1", external_cover: null, note: null },
];
const ICS_ROSTER = { byId: { s1: { id: "s1", name: "Khan", code: "FAK" }, s2: { id: "s2", name: "Burchett", code: "MAB" }, s3: { id: "s3", name: "Acton", code: "BDA" } } };
const ICS_WEEK = [{ weekMonday: "2026-10-12", data: { dayCall: "s2", nights: { mon: "s1", tue: "s6", wed: "s3", thu: "s4", wknd: "s5" }, off: "s7", dayCallOverrides: { "2026-10-15": "s6" } } }];
let icsApi = null;
check("Item D: calendar-sync carries a plain-JS '@icsCore' mirror block defining buildEvents (all-day runs, the default since 9/25), buildTimedEvents (?timed=1, the old per-day format), eastIcsEvents (merged Davenport runs), eastIcsDayEvents (?timed=1), generateICS, icsDate, esc and fold (the whole event / .ics shaping)", () => {
  const b = blockOf(csSrc, "calendar-sync", "icsCore");
  plainJs(b, "calendar-sync icsCore");
  const api = new Function(b + "\nreturn { buildEvents, buildTimedEvents, eastIcsEvents, eastIcsDayEvents, generateICS, icsDate, esc, fold, addDays, UID_DOMAIN };")();
  ["buildEvents", "buildTimedEvents", "eastIcsEvents", "eastIcsDayEvents", "generateICS", "icsDate", "esc", "fold", "addDays"].forEach((k) => assert.strictEqual(typeof api[k], "function", k + " is a function"));
  assert.strictEqual(api.UID_DOMAIN, "silvis-call");
  assert.strictEqual(api.icsDate(2026, 10, 5, 7, 0), "20261005T120000Z", "07:00 CDT -> 12:00Z (the DST-aware conversion is intact)");
  assert.strictEqual(api.icsDate(2026, 12, 5, 7, 0), "20261205T130000Z", "07:00 CST -> 13:00Z");
  icsApi = api;
});
const unfold = (ics) => ics.replace(/\r\n[ \t]/g, "");
// Faraz 9/25: the day's internal note (e.g. "seed: office-er-call-panels-..." or "open (9/22)") never reaches a subscriber's
// calendar - the event description is exactly the time line + Primary / Backup lines (all-day, the default) or the
// Primary / Backup / Shift lines (?timed=1), whatever the row's note says.
check("calendar-sync: an event description carries the times + Primary / Backup only (all-day default) or Primary / Backup / Shift (?timed=1) - never the day's internal note", () => {
  if (!icsApi) throw new Error("icsCore did not load");
  const rows = [{ day: "2026-10-05", primary_id: "s1", backup_id: "s2", external_cover: null, note: "seed: office-er-call-panels-2026-09-16" },
                { day: "2026-10-24", primary_id: null, backup_id: "s1", external_cover: null, note: "open (9/22)" }];
  const evs = icsApi.buildEvents(rows, ICS_ROSTER, "s1");
  assert.strictEqual(evs.length, 2, "two events for s1");
  evs.forEach((ev) => {
    assert.ok(!/Note:|seed:|office-er|open \(9\/22\)/.test(ev.desc), "no note in the description: " + JSON.stringify(ev.desc));
    assert.ok(/^07:00 \w{3} \u2192 07:00 \w{3} \(Central\)\nPrimary: [^\n]+\nBackup: [^\n]+$/.test(ev.desc), "exactly the time line + Primary + Backup: " + JSON.stringify(ev.desc));
  });
  const timed = icsApi.buildTimedEvents(rows, ICS_ROSTER, "s1");
  timed.forEach((ev) => {
    assert.ok(!/Note:|seed:|office-er|open \(9\/22\)/.test(ev.desc), "no note in the timed description: " + JSON.stringify(ev.desc));
    assert.deepStrictEqual(ev.desc.split("\n").map((l) => l.split(":")[0]), ["Primary", "Backup", "Shift"], "exactly the three lines: " + JSON.stringify(ev.desc));
  });
  const ics = unfold(icsApi.generateICS(evs.concat(timed), "Silvis - Khan"));
  assert.ok(!/office-er|open \(9\/22\)|Note\\:|Note:/.test(ics), "the feed carries no note text");
  assert.ok(!/external_cover,note|,note&/.test(csSrc), "calendar-sync no longer reads schedule_days.note");
});
check("Item D ics: two Silvis days + two east_feed days -> four VEVENTs: the Silvis pair ALL-DAY by default (a role change splits: 'Silvis Primary' 10/5, 'Silvis Backup' 10/6) and timed 07:00 Central under ?timed=1, UIDs silvis-<day>-<role>@silvis-call either way, the Davenport pair ALL-DAY (DTSTART;VALUE=DATE the day, DTEND;VALUE=DATE the next day) titled 'Khan <en dash> Davenport night' / 'Khan <en dash> Davenport day call' with UIDs east-FAK-<day>-<reason>@silvis-call; a second build yields the same UIDs; a LOWER-precedence reason added later keeps the UID, a higher one (a holiday assigned onto the day) renames it", () => {
  if (!icsApi || !eastApi) throw new Error("blocks did not load");
  const build = (weeks) => {
    const silvis = icsApi.buildEvents(SILVIS_ROWS, ICS_ROSTER, "s1");
    const entries = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews: [], from: "2026-10-01", to: "2026-12-31" });
    const east = icsApi.eastIcsEvents(entries, "FAK");
    return { silvis, east, ics: icsApi.generateICS(silvis.concat(east), "Silvis + Davenport - Khan") };
  };
  const one = build(ICS_WEEK);
  assert.strictEqual(one.silvis.length, 2, "two Silvis events for s1 (his primary day and his backup day)");
  assert.strictEqual(one.east.length, 2, "two Davenport events");
  const ics = unfold(one.ics);
  assert.ok(/^BEGIN:VCALENDAR\r\n/.test(one.ics), "starts with BEGIN:VCALENDAR");
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 4, "four VEVENTs");
  assert.ok(ics.indexOf("UID:silvis-2026-10-05-primary@silvis-call\r\nDTSTAMP:") >= 0 && ics.indexOf("\r\nDTSTART;VALUE=DATE:20261005\r\nDTEND;VALUE=DATE:20261006\r\nSUMMARY:Silvis Primary\r\n") >= 0, "the Silvis primary day is an all-day event on its start date");
  assert.ok(ics.indexOf("UID:silvis-2026-10-06-backup@silvis-call") >= 0 && ics.indexOf("\r\nDTSTART;VALUE=DATE:20261006\r\nDTEND;VALUE=DATE:20261007\r\nSUMMARY:Silvis Backup\r\n") >= 0, "the Silvis backup day (the role change splits the run)");
  const timedIcs = unfold(icsApi.generateICS(icsApi.buildTimedEvents(SILVIS_ROWS, ICS_ROSTER, "s1"), "Silvis - Khan"));
  assert.ok(timedIcs.indexOf("UID:silvis-2026-10-05-primary@silvis-call\r\nDTSTAMP:") >= 0 && timedIcs.indexOf("\r\nDTSTART:20261005T120000Z\r\nDTEND:20261006T120000Z\r\nSUMMARY:Silvis Primary Call\r\n") >= 0, "?timed=1: the Silvis primary day is a timed event, 07:00 to 07:00 Central");
  assert.ok(timedIcs.indexOf("UID:silvis-2026-10-06-backup@silvis-call") >= 0 && timedIcs.indexOf("SUMMARY:Silvis Backup Call\r\n") >= 0, "?timed=1: the Silvis backup day");
  assert.ok(ics.indexOf("UID:east-FAK-2026-10-13-night@silvis-call") >= 0, "the night's UID");
  assert.ok(ics.indexOf("\r\nDTSTART;VALUE=DATE:20261013\r\nDTEND;VALUE=DATE:20261014\r\nSUMMARY:Khan \u2013 Davenport night\r\n") >= 0, "the night is an all-day event ending the next day, titled with an en dash");
  assert.ok(ics.indexOf("UID:east-FAK-2026-10-15-override@silvis-call") >= 0 && ics.indexOf("\r\nDTSTART;VALUE=DATE:20261015\r\nDTEND;VALUE=DATE:20261016\r\nSUMMARY:Khan \u2013 Davenport day call\r\n") >= 0, "the override is 'Davenport day call'");
  assert.ok(/DESCRIPTION:Davenport \(East\) call: Davenport night\\nSource: /.test(ics), "the description names the reason (newline escaped per RFC 5545)");
  assert.ok(ics.indexOf("X-WR-CALNAME:Silvis + Davenport - Khan") >= 0, "the calendar name");
  assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(ics.replace(/@silvis-call/g, "")), "no e-mail address anywhere in the feed (UIDs are not addresses)");
  const two = build(ICS_WEEK);
  assert.deepStrictEqual(two.east.map((e) => e.uid), one.east.map((e) => e.uid), "stable East UIDs across builds");
  assert.deepStrictEqual(two.silvis.map((e) => e.uid), one.silvis.map((e) => e.uid), "stable Silvis UIDs across builds");
  const later = build([{ weekMonday: "2026-10-12", data: { ...ICS_WEEK[0].data, nights: { ...ICS_WEEK[0].data.nights, thu: "s6" } } }]);
  assert.deepStrictEqual(later.east.map((e) => e.uid), one.east.map((e) => e.uid), "a Thursday night added later on the override day keeps the UID (override precedes night) - the event updates in place");
  assert.ok(/Davenport day call, Davenport night/.test(later.east[1].desc), "the second reason lands in the description");
  const higher = build([{ weekMonday: "2026-10-12", data: { ...ICS_WEEK[0].data, holidayCoverage: { "2026-10-15": { surgeonId: "s6" } } } }]);
  assert.deepStrictEqual(higher.east.map((e) => e.uid), ["east-FAK-2026-10-13-night@silvis-call", "east-FAK-2026-10-15-holiday@silvis-call"], "a HIGHER-precedence reason added later (a holiday onto the override day) renames the UID - a subscription handles that as delete + add (documented in the block header)");
  assert.strictEqual(higher.east[1].summary, "Khan " + String.fromCharCode(0x2013) + " Davenport holiday", "and the title follows the precedence");
  const windowed = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks: ICS_WEEK, reviews: [], from: "2026-10-14", to: "2026-10-31" });
  assert.deepStrictEqual(windowed.busy.map((e) => e.day), ["2026-10-15"], "the feed window clips the East days");
  assert.strictEqual(eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: null, weeks: ICS_WEEK, reviews: [] }).busy.length, 0, "an unresolved id derives nothing (the handler answers 502 instead of a feed)");
});
/* ---- All-day runs (Faraz 2026-09-25: "the calendar looks busy, and 07:00 -> 07:00 shifts draw across two days") ----
   The default feed: one ALL-DAY event per run of consecutive days (DTSTART;VALUE=DATE the first day, DTEND;VALUE=DATE the
   day after the last - RFC 5545 exclusive end), the exact 07:00 -> 07:00 times in the description. ?timed=1 keeps the old
   per-day timed format byte-for-byte. */
const RUN_ROSTER = { byId: { s1: { id: "s1", name: "Khan", code: "FAK" }, s2: { id: "s2", name: "Burchett", code: "MAB" }, s3: { id: "s3", name: "Acton", code: "BDA" }, s4: { id: "s4", name: "Philip", code: "AFP" } } };
const row = (day, p, b, ext) => ({ day, primary_id: p || null, backup_id: b || null, external_cover: ext || null });
const BLOCK_ROWS = [row("2026-10-09", "s2", "s3"), row("2026-10-10", "s2", "s3"), row("2026-10-11", "s2", "s4")]; // Fri-Sun, Burchett's weekend block
check("all-day: a Fri-Sun block -> ONE 3-day event (DTSTART;VALUE=DATE Fri, DTEND;VALUE=DATE Mon), 'Silvis Primary', UID silvis-<start>-primary@silvis-call, the times '07:00 Fri \u2192 07:00 Mon (Central)' and the other role's holders per day in the description; a run that grows or shrinks at its END keeps its UID, a new START day is a new UID", () => {
  if (!icsApi) throw new Error("icsCore did not load");
  const evs = icsApi.buildEvents(BLOCK_ROWS, RUN_ROSTER, "s2");
  assert.deepStrictEqual(evs, [{ uid: "silvis-2026-10-09-primary@silvis-call", allDay: true, start: "20261009", end: "20261012", summary: "Silvis Primary", desc: "07:00 Fri \u2192 07:00 Mon (Central)\nPrimary: Burchett\nBackup: 10/9-10/10 Acton, 10/11 Philip" }]);
  const ics = unfold(icsApi.generateICS(evs, "Silvis Call - Burchett"));
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 1, "one VEVENT for the whole weekend");
  assert.ok(ics.indexOf("UID:silvis-2026-10-09-primary@silvis-call\r\nDTSTAMP:") >= 0 && ics.indexOf("\r\nDTSTART;VALUE=DATE:20261009\r\nDTEND;VALUE=DATE:20261012\r\nSUMMARY:Silvis Primary\r\nDESCRIPTION:07:00 Fri \u2192 07:00 Mon (Central)\\nPrimary: Burchett\\nBackup: 10/9-10/10 Acton\\, 10/11 Philip\r\n") >= 0, "the all-day lines, the arrow as UTF-8 and the comma escaped: " + ics);
  assert.deepStrictEqual(icsApi.buildEvents(BLOCK_ROWS, RUN_ROSTER, "s3").map((e) => [e.uid, e.start, e.end, e.summary, e.desc]), [["silvis-2026-10-09-backup@silvis-call", "20261009", "20261011", "Silvis Backup", "07:00 Fri \u2192 07:00 Sun (Central)\nPrimary: Burchett\nBackup: Acton"]], "Acton's two backup days are one 2-day bar");
  assert.deepStrictEqual(icsApi.buildEvents(BLOCK_ROWS, RUN_ROSTER, "s4").map((e) => [e.uid, e.start, e.end, e.desc]), [["silvis-2026-10-11-backup@silvis-call", "20261011", "20261012", "07:00 Sun \u2192 07:00 Mon (Central)\nPrimary: Burchett\nBackup: Philip"]], "a single day is a one-day bar with both holders");
  const grown = icsApi.buildEvents(BLOCK_ROWS.concat([row("2026-10-12", "s2", "s4")]), RUN_ROSTER, "s2");
  assert.deepStrictEqual(grown.map((e) => [e.uid, e.start, e.end, e.desc]), [["silvis-2026-10-09-primary@silvis-call", "20261009", "20261013", "07:00 Fri \u2192 07:00 Tue (Central)\nPrimary: Burchett\nBackup: 10/9-10/10 Acton, 10/11-10/12 Philip"]], "grows at its end: same UID, the event updates in place");
  const shrunk = icsApi.buildEvents(BLOCK_ROWS.slice(0, 2), RUN_ROSTER, "s2");
  assert.deepStrictEqual(shrunk.map((e) => [e.uid, e.end]), [["silvis-2026-10-09-primary@silvis-call", "20261011"]], "shrinks at its end: same UID");
  const earlier = icsApi.buildEvents([row("2026-10-08", "s2", "s3")].concat(BLOCK_ROWS), RUN_ROSTER, "s2");
  assert.deepStrictEqual(earlier.map((e) => [e.uid, e.start, e.end]), [["silvis-2026-10-08-primary@silvis-call", "20261008", "20261012"]], "a new start day is a new UID (the old one disappears from the feed - a subscription deletes it and adds the new one)");
});
check("all-day: a role change mid-run splits (primary 10/5-10/6, backup 10/7, primary 10/8), and so does a day off (10/9 someone else) - four bars for Khan, primary before backup on a shared start day", () => {
  if (!icsApi) throw new Error("icsCore did not load");
  const rows = [row("2026-10-05", "s1", "s2"), row("2026-10-06", "s1", "s3"), row("2026-10-07", "s2", "s1"), row("2026-10-08", "s1", "s2"), row("2026-10-09", "s2", "s3"), row("2026-10-10", "s1", "s2")];
  const evs = icsApi.buildEvents(rows, RUN_ROSTER, "s1");
  assert.deepStrictEqual(evs.map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["silvis-2026-10-05-primary@silvis-call", "20261005", "20261007", "Silvis Primary"],
    ["silvis-2026-10-07-backup@silvis-call", "20261007", "20261008", "Silvis Backup"],
    ["silvis-2026-10-08-primary@silvis-call", "20261008", "20261009", "Silvis Primary"],
    ["silvis-2026-10-10-primary@silvis-call", "20261010", "20261011", "Silvis Primary"],
  ]);
  assert.strictEqual(evs[0].desc, "07:00 Mon \u2192 07:00 Wed (Central)\nPrimary: Khan\nBackup: 10/5 Burchett, 10/6 Acton", "the other role's holder is listed per day when it changes");
  assert.strictEqual(evs[1].desc, "07:00 Wed \u2192 07:00 Thu (Central)\nPrimary: Burchett\nBackup: Khan");
  const gap = icsApi.buildEvents([row("2026-10-05", "s1", "s2"), row("2026-10-07", "s1", "s2")], RUN_ROSTER, "s1");
  assert.deepStrictEqual(gap.map((e) => e.uid), ["silvis-2026-10-05-primary@silvis-call", "silvis-2026-10-07-primary@silvis-call"], "a missing day (no row) splits too");
});
check("all-day group feed: ONE event per run of consecutive days with the SAME primary AND the SAME backup, titled 'P <name> \u00b7 B <name>' (OPEN / '<name> (external cover)'), UID silvis-<start>-group@silvis-call; a day with neither assignment produces no event and breaks the run", () => {
  if (!icsApi) throw new Error("icsCore did not load");
  const rows = [row("2026-10-09", "s2", "s3"), row("2026-10-10", "s2", "s3"), row("2026-10-11", "s2", "s4"), row("2026-10-12", "s2", "s4"),
    row("2026-10-13", null, null), row("2026-10-14", null, "s1", "Lee"), row("2026-10-15", null, "s1", "Lee"), row("2026-10-16", "s1", null),
    row("2026-10-17", "s1", null), row("2026-10-18", "s3", "s1"), row("2026-10-19", null, null, "Lee"), row("2026-10-20", "s3", "s1")];
  const evs = icsApi.buildEvents(rows, RUN_ROSTER, null);
  assert.deepStrictEqual(evs.map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["silvis-2026-10-09-group@silvis-call", "20261009", "20261011", "P Burchett \u00b7 B Acton"],
    ["silvis-2026-10-11-group@silvis-call", "20261011", "20261013", "P Burchett \u00b7 B Philip"],
    ["silvis-2026-10-14-group@silvis-call", "20261014", "20261016", "P Lee (external cover) \u00b7 B Khan"],
    ["silvis-2026-10-16-group@silvis-call", "20261016", "20261018", "P Khan \u00b7 B OPEN"],
    ["silvis-2026-10-18-group@silvis-call", "20261018", "20261019", "P Acton \u00b7 B Khan"],
    ["silvis-2026-10-20-group@silvis-call", "20261020", "20261021", "P Acton \u00b7 B Khan"],
  ], "same primary with a different backup splits (10/11); the empty 10/13 and the cover-only 10/19 make no event and split identical pairs (10/18 | 10/20)");
  assert.strictEqual(evs[0].desc, "07:00 Fri \u2192 07:00 Sun (Central)\nPrimary: Burchett\nBackup: Acton");
  const ics = unfold(icsApi.generateICS(evs, "Silvis Call - All"));
  assert.ok(ics.indexOf("\r\nDTSTART;VALUE=DATE:20261009\r\nDTEND;VALUE=DATE:20261011\r\nSUMMARY:P Burchett \u00b7 B Acton\r\n") >= 0, "the group bar, the middle dot as UTF-8");
  assert.strictEqual(new Set(evs.map((e) => e.uid)).size, evs.length, "unique UIDs (runs partition the days)");
});
check("all-day Davenport: consecutive busy days with the SAME reason merge into one bar - a service week Mon-Sat is ONE event 'Khan \u2013 Davenport service week' (UID east-FAK-<first day>-service-week@silvis-call, DTEND the Sunday), the extra reasons listed per day in the description; the Sunday weekend is its own bar; away ranges stay one event per range", () => {
  if (!icsApi || !eastApi) throw new Error("blocks did not load");
  const weeks = [{ weekMonday: "2026-10-12", data: { dayCall: "s6", nights: { mon: "s1", tue: "s6", wed: "s3", thu: "s4", wknd: "s6" }, off: "s7", vacations: [{ code: "FAK", start: "2026-10-26", end: "2026-10-28" }] } }];
  const entries = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews: [{ person_id: "s1", start: "2026-10-26", end: "2026-10-28", decision: "away" }], from: "2026-10-01", to: "2026-12-31" });
  assert.strictEqual(entries.busy.length, 7, "seven busy days in the fixture (Mon-Sat service week + the Sunday weekend)");
  const ev = icsApi.eastIcsEvents(entries, "FAK");
  assert.deepStrictEqual(ev.map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["east-FAK-2026-10-12-service-week@silvis-call", "20261012", "20261018", "Khan \u2013 Davenport service week"],
    ["east-FAK-2026-10-18-weekend@silvis-call", "20261018", "20261019", "Khan \u2013 Davenport weekend"],
    ["east-FAK-away-2026-10-26-2026-10-28@silvis-call", "20261026", "20261029", "Khan \u2013 away (Davenport vacation)"],
  ]);
  assert.ok(ev.every((e) => e.allDay === true));
  assert.strictEqual(ev[0].desc, "Davenport (East) call:\n10/12 Davenport service week\n10/13 Davenport service week, Davenport night\n10/14-10/15 Davenport service week\n10/16 Davenport service week, Davenport weekend\n10/17 Davenport service week\nSource: the Davenport schedule as cached in the Silvis East feed");
  assert.strictEqual(ev[1].desc, "Davenport (East) call: Davenport weekend\nSource: the Davenport schedule as cached in the Silvis East feed", "a run whose days share one detail keeps today's one-line description");
  assert.deepStrictEqual(icsApi.eastIcsDayEvents(entries, "FAK").filter((e) => /service-week|weekend/.test(e.uid)).map((e) => e.uid.slice(9, 19)), ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"], "?timed=1 keeps one all-day event per busy day (today's format)");
  const ics = unfold(icsApi.generateICS(ev, "Silvis + Davenport - Khan"));
  assert.ok(ics.indexOf("\r\nDTSTART;VALUE=DATE:20261012\r\nDTEND;VALUE=DATE:20261018\r\nSUMMARY:Khan \u2013 Davenport service week\r\n") >= 0, "one bar Mon-Sat");
});
// Captured from calendar-sync v4 (a1aee16, BEFORE the all-day change) with DTSTAMP normalised to "X": buildEvents +
// eastIcsEvents + generateICS on TIMED_ROWS (both clock changes, an escaped external cover, an OPEN backup, a note)
// and ICS_WEEK. ?timed=1 must reproduce it byte-for-byte.
const TIMED_ROWS = [
  { day: "2026-10-30", primary_id: "s2", backup_id: "s3", external_cover: null },
  { day: "2026-10-31", primary_id: "s1", backup_id: "s2", external_cover: null },
  { day: "2026-11-01", primary_id: "s1", backup_id: "s2", external_cover: null, note: "Bring, the; pager" },
  { day: "2026-11-03", primary_id: null, backup_id: "s1", external_cover: "Lee, locum; a" + String.fromCharCode(92) + "b" },
  { day: "2026-11-04", primary_id: "s1", backup_id: null, external_cover: null },
  { day: "2027-03-13", primary_id: "s1", backup_id: "s3", external_cover: null },
];
const TIMED_V4_KHAN_EAST = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Silvis Call Schedule//EN",
  "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH",
  "X-WR-CALNAME:Silvis + Davenport - Khan",
  "X-WR-TIMEZONE:America/Chicago",
  "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  "X-PUBLISHED-TTL:PT1H",
  "BEGIN:VEVENT",
  "UID:silvis-2026-10-31-primary@silvis-call",
  "DTSTAMP:X",
  "DTSTART:20261031T120000Z",
  "DTEND:20261101T130000Z",
  "SUMMARY:Silvis Primary Call",
  "DESCRIPTION:Primary: Khan\\nBackup: Burchett\\nShift: 07:00 to 07:00 next day",
  "  (Central)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:silvis-2026-11-01-primary@silvis-call",
  "DTSTAMP:X",
  "DTSTART:20261101T130000Z",
  "DTEND:20261102T130000Z",
  "SUMMARY:Silvis Primary Call",
  "DESCRIPTION:Primary: Khan\\nBackup: Burchett\\nShift: 07:00 to 07:00 next day",
  "  (Central)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:silvis-2026-11-03-backup@silvis-call",
  "DTSTAMP:X",
  "DTSTART:20261103T130000Z",
  "DTEND:20261104T130000Z",
  "SUMMARY:Silvis Backup Call",
  "DESCRIPTION:Primary: Lee\\, locum\\; a\\\\b (external cover)\\nBackup: Khan\\nShi",
  " ft: 07:00 to 07:00 next day (Central)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:silvis-2026-11-04-primary@silvis-call",
  "DTSTAMP:X",
  "DTSTART:20261104T130000Z",
  "DTEND:20261105T130000Z",
  "SUMMARY:Silvis Primary Call",
  "DESCRIPTION:Primary: Khan\\nBackup: OPEN\\nShift: 07:00 to 07:00 next day (Ce",
  " ntral)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:silvis-2027-03-13-primary@silvis-call",
  "DTSTAMP:X",
  "DTSTART:20270313T130000Z",
  "DTEND:20270314T120000Z",
  "SUMMARY:Silvis Primary Call",
  "DESCRIPTION:Primary: Khan\\nBackup: Acton\\nShift: 07:00 to 07:00 next day (C",
  " entral)",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:east-FAK-2026-10-13-night@silvis-call",
  "DTSTAMP:X",
  "DTSTART;VALUE=DATE:20261013",
  "DTEND;VALUE=DATE:20261014",
  "SUMMARY:Khan \u2013 Davenport night",
  "DESCRIPTION:Davenport (East) call: Davenport night\\nSource: the Davenport s",
  " chedule as cached in the Silvis East feed",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:east-FAK-2026-10-15-override@silvis-call",
  "DTSTAMP:X",
  "DTSTART;VALUE=DATE:20261015",
  "DTEND;VALUE=DATE:20261016",
  "SUMMARY:Khan \u2013 Davenport day call",
  "DESCRIPTION:Davenport (East) call: Davenport day call\\nSource: the Davenpor",
  " t schedule as cached in the Silvis East feed",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");
// The v4 group feed on TIMED_ROWS (101 lines, 2823 bytes) - pinned by its SHA-256.
const TIMED_V4_GROUP_SHA256 = "b3713dfd0a2832c0360fef53791b0543547f3f9f9fc2bed0c952466e08e65179";
check("?timed=1 reproduces the pre-9/25 (v4) output byte-for-byte: buildTimedEvents + eastIcsDayEvents + generateICS on a fixture across both clock changes equal the captured v4 text (DTSTAMP normalised) - the per-surgeon + Davenport feed line for line, the group feed by SHA-256", () => {
  if (!icsApi || !eastApi) throw new Error("blocks did not load");
  const norm = (t) => t.replace(/DTSTAMP:\d{8}T\d{6}Z/g, "DTSTAMP:X");
  const entries = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks: ICS_WEEK, reviews: [], from: "2026-10-01", to: "2027-12-31" });
  const khan = norm(icsApi.generateICS(icsApi.buildTimedEvents(TIMED_ROWS, ICS_ROSTER, "s1").concat(icsApi.eastIcsDayEvents(entries, "FAK")), "Silvis + Davenport - Khan"));
  const a = khan.split("\r\n"), b = TIMED_V4_KHAN_EAST.split("\r\n");
  const i = a.findIndex((l, k) => l !== b[k]);
  assert.strictEqual(khan, TIMED_V4_KHAN_EAST, "first difference at line " + i + ": " + JSON.stringify(a[i]) + " vs v4 " + JSON.stringify(b[i]));
  const group = norm(icsApi.generateICS(icsApi.buildTimedEvents(TIMED_ROWS, ICS_ROSTER, null), "Silvis Call - All"));
  assert.strictEqual(Buffer.byteLength(group, "utf8"), 2823, "the v4 group text is 2823 bytes");
  assert.strictEqual(require("crypto").createHash("sha256").update(group, "utf8").digest("hex"), TIMED_V4_GROUP_SHA256, "the group feed differs from v4");
});
check("calendar-sync handler: ?timed=1 (1 / true / yes) picks buildTimedEvents + eastIcsDayEvents over EXACTLY the old window; the default builds all-day runs from rows read RUN_LOOKBACK_DAYS earlier and drops the runs that end before the window (a run straddling today-60 keeps its start day, so its UID does not move daily); X-WR-CALNAME, 200 / 404 / 405 unchanged", () => {
  const h = csSrc.slice(csSrc.indexOf("Deno.serve(async (req) =>"));
  assert.ok(/const timedParam = \(url\.searchParams\.get\("timed"\) \|\| ""\)\.trim\(\)\.toLowerCase\(\);/.test(h) && /const timed = timedParam === "1" \|\| timedParam === "true" \|\| timedParam === "yes";/.test(h), "the timed param is read like east");
  assert.ok(/const RUN_LOOKBACK_DAYS = 14;/.test(csSrc) && /const readFrom = addDays\(from, -RUN_LOOKBACK_DAYS\);/.test(h) && /day=gte\.\$\{readFrom\}&day=lte\.\$\{to\}/.test(h), "rows are read from the lookback");
  assert.ok(/timed\s*\? buildTimedEvents\(rows\.filter\(\(r\) => String\(r\.day\)\.slice\(0, 10\) >= from\), roster, onlyId\)\s*: endsOnOrAfter\(buildEvents\(rows, roster, onlyId\), from\)/.test(h), "the Silvis events by mode");
  assert.ok(/timed\s*\? eastIcsDayEvents\(eastEntries\(\{[^}]*from, to \}\), code\)\s*: endsOnOrAfter\(eastIcsEvents\(eastEntries\(\{[^}]*from: readFrom, to \}\), code\), from\)/.test(h), "the Davenport events by mode");
  assert.ok(/let title = "Silvis Call - All";/.test(h) && /title = `Silvis Call - \$\{who\.name\}`;/.test(h), "X-WR-CALNAME unchanged");
  if (!icsApi) throw new Error("icsCore did not load");
  const b = blockOf(csSrc, "calendar-sync", "icsCore");
  const endsOnOrAfter = new Function(b + "\nreturn endsOnOrAfter;")();
  const evs = icsApi.buildEvents([row("2026-10-09", "s2", "s3"), row("2026-10-10", "s2", "s3"), row("2026-10-13", "s1", "s3")], RUN_ROSTER, null);
  assert.deepStrictEqual(endsOnOrAfter(evs, "2026-10-10").map((e) => e.uid), ["silvis-2026-10-09-group@silvis-call", "silvis-2026-10-13-group@silvis-call"], "a run that reaches the window's first day is kept whole (its start and UID unchanged)");
  assert.deepStrictEqual(endsOnOrAfter(evs, "2026-10-11").map((e) => e.uid), ["silvis-2026-10-13-group@silvis-call"], "a run that ended before the window is dropped");
});
check("all-day docs: the calendar-sync header documents the all-day default, the run UIDs (silvis-<start>-<role> / silvis-<start>-group, a new start day = a new UID) and ?timed=1; edge-functions/README.md section 3 carries the deployed calendar-sync v4 -> v5 row and section 5 the all-day + ?timed=1 checks; docs/SILVIS-BUILD-GUIDE.md says the feed is all-day by default, ?timed=1 keeps the old format and the app's download is all-day only", () => {
  const head = csSrc.slice(0, csSrc.indexOf("const SUPABASE_URL"));
  assert.ok(/VALUE=DATE/.test(head) && /silvis-<start>-<role>@silvis-call/.test(head) && /silvis-<start>-group@silvis-call/.test(head) && /timed=1/.test(head), "the header names the format, the UIDs and ?timed=1");
  assert.ok(/new UID/.test(head) && /updates? (it )?in place/.test(head), "the header says what a start-day change does (a new UID) and that an end change updates in place");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  assert.ok(/\| 2026-09-25 13:20:14 \| `calendar-sync` \| v4 -> \*\*v5 \(deployed 2026-09-25 13:20:14 UTC\)\*\*/.test(s3) && !/\| PENDING \| `calendar-sync`/.test(s3), "section 3: the calendar-sync v4 -> v5 row carries its deploy (2026-09-25 13:20:14 UTC), no PENDING row left");
  const s5 = readme.slice(readme.indexOf("### calendar-sync"), readme.indexOf("### office-notifications"));
  assert.ok(/timed=1/.test(s5) && /DTSTART;VALUE=DATE/.test(s5) && /P <name> \. B <name>|P Burchett/.test(s5), "section 5: the all-day default and the ?timed=1 check");
  const guide = read("docs/SILVIS-BUILD-GUIDE.md");
  assert.ok(/timed=1/.test(guide) && /all-day/i.test(guide) && /download[^\n]*all-day only|all-day only[^\n]*download/i.test(guide), "the build guide: all-day default, ?timed=1, the download all-day only");
  const tools = read("index-source.html").split("Calendar files (.ics)")[1] || "";
  assert.ok(/earlier file[^<]*delete those events first/i.test(tools.slice(0, tools.indexOf("</p>"))), "the Calendar files note tells someone who imported an earlier per-day file to delete those events first (an import never removes events; review 9/25)");
});
check("Item D ics: an East vacation range reviewed as away -> one all-day event 'Khan <en dash> away (Davenport vacation)' over the whole range (DTEND the day after), UID east-FAK-away-<start>-<end>@silvis-call; a 'home' review, an unreviewed range, another person's review or a review whose range is no longer in the feed -> no event", () => {
  if (!icsApi || !eastApi) throw new Error("blocks did not load");
  const weeks = [{ weekMonday: "2030-05-06", data: { dayCall: "s2", nights: {}, vacations: [{ code: "FAK", start: "2030-05-13", end: "2030-05-15" }, { code: "FAK", start: "2030-05-20", end: "2030-05-22" }, { code: "FAK", start: "2030-06-03", end: "2030-06-04" }, { code: "MAB", start: "2030-05-13", end: "2030-05-15" }] } }];
  const reviews = [
    { person_id: "s1", start: "2030-05-13", end: "2030-05-15", decision: "away" },
    { person_id: "s1", start: "2030-05-20", end: "2030-05-22", decision: "home" },
    { person_id: "s2", start: "2030-05-13", end: "2030-05-15", decision: "away" },
    { person_id: "s1", start: "2030-07-01", end: "2030-07-03", decision: "away" },   // no longer in the feed
  ];
  const entries = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews, from: "2030-05-01", to: "2030-12-31" });
  assert.deepStrictEqual(entries.away.map((a) => [a.start, a.end, a.endExclusive, a.title]), [["2030-05-13", "2030-05-15", "2030-05-16", "Khan \u2013 away (Davenport vacation)"]], "exactly the away range");
  const ev = icsApi.eastIcsEvents(entries, "FAK");
  assert.strictEqual(ev.length, 1);
  assert.strictEqual(ev[0].uid, "east-FAK-away-2030-05-13-2030-05-15@silvis-call");
  const ics = unfold(icsApi.generateICS(ev, "t"));
  assert.ok(ics.indexOf("\r\nDTSTART;VALUE=DATE:20300513\r\nDTEND;VALUE=DATE:20300516\r\nSUMMARY:Khan \u2013 away (Davenport vacation)\r\n") >= 0, "all-day over the whole range");
  assert.deepStrictEqual(eastApi.eastVacationRanges(weeks, "fak"), [{ start: "2030-05-13", end: "2030-05-15" }, { start: "2030-05-20", end: "2030-05-22" }, { start: "2030-06-03", end: "2030-06-04" }], "the code is matched case-insensitively and the ranges merged like east-feed.js eastVacations");
  assert.deepStrictEqual(eastApi.eastVacationRanges(weeks, "FAK"), ef.eastVacations(weeks.map((w) => ({ week_monday: w.weekMonday, data: w.data })), "FAK"), "mirror identity with east-feed.js eastVacations");
  const outside = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews, from: "2030-05-16", to: "2030-12-31" });
  assert.strictEqual(outside.away.length, 0, "a range that ends before the window is left out");
});
check("Item D digest: eastDigestLines collapses consecutive same-reason days into one line and speaks the events' words - 'Mon Oct 12 <en dash> Sat Oct 17: Davenport service week', 'Tue Oct 13: Davenport night', 'Wed Nov 25 <en dash> Sun Nov 29: away (Davenport vacation)'; nothing when there is nothing", () => {
  if (!eastApi) throw new Error("east block did not load");
  const weeks = [
    { weekMonday: "2026-10-12", data: { dayCall: "s6", nights: { mon: "s1", tue: "s2", wed: "s3", thu: "s4", wknd: "s5" } } },
    { weekMonday: "2026-10-19", data: { dayCall: "s2", nights: { mon: "s1", tue: "s6", wed: "s3", thu: "s4", wknd: "s6" } } },
    { weekMonday: "2026-11-23", data: { dayCall: "s2", nights: {}, vacations: [{ code: "FAK", start: "2026-11-25", end: "2026-11-29" }] } },
  ];
  const reviews = [{ person_id: "s1", start: "2026-11-25", end: "2026-11-29", decision: "away" }];
  const e = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews, from: "2026-10-12", to: "2026-11-30" });
  assert.deepStrictEqual(eastApi.eastDigestLines(e), [
    "Mon Oct 12 \u2013 Sat Oct 17: Davenport service week",
    "Tue Oct 20: Davenport night",
    "Fri Oct 23: Davenport weekend",
    "Sun Oct 25: Davenport weekend",
    "Wed Nov 25 \u2013 Sun Nov 29: away (Davenport vacation)",
  ]);
  const quiet = eastApi.eastEntries({ lastName: "Khan", code: "FAK", rosterId: "s1", eastId: DAV_FAK, weeks, reviews, from: "2026-12-01", to: "2026-12-14" });
  assert.deepStrictEqual(eastApi.eastDigestLines(quiet), [], "a fortnight with nothing -> no lines (the digest renders no section)");
  assert.deepStrictEqual(eastApi.eastDigestLines({ busy: [], away: [] }), []);
});
check("Item D source pins - calendar-sync: east=1 is read beside surgeon; the East branch runs only for ONE resolved surgeon that passes eastFeedPerson(<entry>, surgeonRules[id].eastFeed) (else the feed is exactly today's); it reads east_feed + east_vacation_reviews (decision away, by the ROSTER id, service role required) + resolveEastId (east_forecast data->>code first, then the Davenport roster by code, never a literal id); an unresolved id is a thrown 502, not a feed; the unauthenticated 200 + BEGIN:VCALENDAR contract and the 404 / 405 stay", () => {
  const h = csSrc.slice(csSrc.indexOf("Deno.serve(async (req) =>"));
  assert.ok(/url\.searchParams\.get\("east"\)/.test(h), "the east param is read");
  assert.ok(/eastWanted && who && onlyId && eastFeedPerson\(who, \(roster\.surgeonRules\[onlyId\] \|\| \{\}\)\.eastFeed\)/.test(h), "the branch is gated on one resolved surgeon + the predicate over surgeonRules[id].eastFeed");
  assert.ok(/SUPABASE_SERVICE_ROLE_KEY/.test(h.slice(h.indexOf("eastWanted && who"))), "the service role is required for the reviews read");
  assert.ok(/if [(]!Deno[.]env[.]get[(]"SUPABASE_SERVICE_ROLE_KEY"[)][)] [{][^}]*return json[(]500, [{] error: "east=1 needs the service role/.test(h), "a missing service role is a direct 500 (a misconfiguration, like the top-of-handler check), not a 502 through the catch");
  const csResolve = csSrc.slice(csSrc.indexOf("async function resolveEastId("), csSrc.indexOf("// @icsCore-mirror-start"));
  assert.ok(/fetch[(]`[$][{]EAST_PROJECT_URL[}][/]rest[/]v1[/]call_schedule_data[?]id=eq[.]main&select=data`, [{][^]*?signal: AbortSignal[.]timeout[(]8000[)]/.test(csResolve), "the cross-project Davenport roster GET carries an 8 s timeout (a hung Davenport is a 502, never a stalled feed)");
  assert.ok(/east_feed\?select=week_monday,data&order=week_monday\.asc/.test(h), "east_feed read");
  assert.ok(/east_vacation_reviews\?select=person_id,start,end,decision&person_id=eq\.\$\{encodeURIComponent\(onlyId\)\}&decision=eq\.away/.test(h), "reviews read by the roster id, away only");
  assert.ok(/if \(!eastId\) throw new HttpError\(502,/.test(h), "an unresolved East id throws 502 (the catch answers JSON, never a feed)");
  assert.ok(/events = events\.concat\(eastEvents\)/.test(h) && /title = `Silvis \+ Davenport - \$\{who\.name\}`/.test(h), "the East events are appended and the calendar renamed");
  const r = csSrc.slice(csSrc.indexOf("async function resolveEastId("), csSrc.indexOf("// @icsCore-mirror-start"));
  assert.ok(/east_forecast\?select=data&data->>code=eq\./.test(r), "resolveEastId reads the east_forecast row by data.code first");
  assert.ok(/EAST_PROJECT_URL\}\/rest\/v1\/call_schedule_data\?id=eq\.main&select=data/.test(r) && /s\.name\.toUpperCase\(\) === want/.test(r), "then the Davenport roster blob by code");
  assert.ok(!/["']s6["']/.test(csSrc.replace(/\/\/[^\n]*/g, "")), "no literal Davenport id in the function");
  assert.ok(/return json\(404, \{ error: `surgeon "\$\{surgeonParam\}" not found/.test(h), "404 kept");
  assert.ok(/json\(405, \{ error: "method not allowed - this feed is GET only" \}/.test(csSrc), "405 kept");
  assert.ok(/"Content-Type": "text\/calendar; charset=utf-8"/.test(h) && /status: 200/.test(h), "200 text/calendar kept");
  assert.ok(/answer EXACTLY like today's feed/.test(csSrc) && /502 JSON and NOT a feed/.test(csSrc), "the header documents the two choices (east=1 without a single East surgeon is ignored; an unresolvable id is a 502, not a feed)");
  assert.ok(!/\bmethod: "(POST|PATCH|PUT|DELETE)"/.test(csSrc), "calendar-sync still performs no write");
});
check("Item D source pins - office-notifications: the digest composes buildEastSection(roster, today) on every digest path (dryRun included) and answers `east` { people, lines, html, errors }; the dryRun sample and the live mail carry the section + the combined-feed footer (calendar-sync?surgeon=<CODE>&east=1); the send trigger is still the diff; a failed East read is one 'could not be read' line, never a thrown digest; the East branch performs no write", () => {
  const h = onSrc.slice(onSrc.indexOf("serve(async (req) =>"));
  const dg = h.slice(h.indexOf('if (mode === "digest") {'), h.indexOf('if (mode === "publish") {'));
  assert.ok(/const east = await buildEastSection\(roster, today\);/.test(dg), "composed once at the top of the digest branch");
  assert.ok((dg.match(/east: eastOut/g) || []).length >= 5, "every digest response carries east (found " + (dg.match(/east: eastOut/g) || []).length + ")");
  assert.ok(/renderDigestEmail\("\(contact name\)", changesHtml, east\.html, east\.footerHtml\)/.test(dg), "the dryRun sample renders the section + footer");
  assert.ok(/sample_east_section: renderDigestEmail\("\(contact name\)", "", east\.html, east\.footerHtml\)\.html/.test(dg), "a quiet-week dryRun still returns the rendered section");
  assert.ok(/renderDigestEmail\(c\.name, changesHtml, east\.html, east\.footerHtml\)/.test(dg), "the live mail carries the section + footer");
  // pin moved deliberately 12/16 (v10, what the office was told): loadContacts answers { contacts, omitted } (it read "const contacts =
  // await loadContacts()"); kept intent: the contacts are read only after the quiet-week return - no mail without a diff
  assert.ok(/if \(!diff\.anyChange\) \{/.test(dg) && dg.indexOf("if (!diff.anyChange) {") < dg.indexOf("const { contacts, omitted } = await loadContacts()") && dg.indexOf("await loadContacts()") === dg.indexOf("const { contacts, omitted } = await loadContacts()") + "const { contacts, omitted } = ".length, "the send trigger is still the diff (no mail on a quiet week)");
  const b = onSrc.slice(onSrc.indexOf("async function buildEastSection("), onSrc.indexOf("// Mail client"));
  assert.ok(/at Davenport this week<\/p>/.test(b), "the section heading '<Name> at Davenport this week'");
  assert.ok(/eastDigestLines\(eastEntries\(\{ lastName: p\.name, code, rosterId: String\(p\.id\), eastId, weeks, reviews/.test(b), "lines from the shared block (the events' words)");
  assert.ok(/could not be read this week/.test(b) && /out\.errors\.push/.test(b), "a failed read renders one line and is listed in errors");
  assert.ok(/if \(!lines\.length && !failed\) continue;/.test(b) && /if \(blocks\.length\) out\.html = /.test(b), "nothing when there is nothing");
  assert.ok(/calendar-sync\?surgeon=\$\{encodeURIComponent\(String\(code\)\.toUpperCase\(\)\)\}&east=1/.test(onSrc), "the combined-feed URL");
  assert.ok(/paste it into Outlook as an internet calendar; it updates itself/.test(b), "the footer wording");
  assert.ok(/east_vacation_reviews\?select=person_id,start,end,decision&person_id=eq\.\$\{encodeURIComponent\(String\(p\.id\)\)\}&decision=eq\.away/.test(b), "reviews by the roster id, away only, service role");
  // the resolver, start to its closing brace (the earlier end marker "// Item D: the" precedes the function, which made the slice empty)
  const onResolveStart = onSrc.indexOf("async function resolveEastId(");
  const onResolve = onSrc.slice(onResolveStart, onSrc.indexOf(String.fromCharCode(10) + "}" + String.fromCharCode(10), onResolveStart) + 3);
  assert.ok(/AbortSignal/.test(onResolve) && /return hit && hit[.]id/.test(onResolve), "the resolver slice is the whole function, not empty");
  assert.ok(!/\bmethod: "(POST|PATCH|PUT|DELETE)"/.test(b + onResolve), "the East branch performs no write");
  assert.ok(/const EAST_DIGEST_DAYS = 14;/.test(onSrc), "a 14-day window");
  assert.ok(/fetch[(]`[$][{]EAST_PROJECT_URL[}][/]rest[/]v1[/]call_schedule_data[?]id=eq[.]main&select=data`, [{][^]*?signal: AbortSignal[.]timeout[(]8000[)]/.test(onResolve), "the cron digest's Davenport roster GET carries an 8 s timeout (a hung Davenport degrades to the 'could not be read' line, never a stalled digest)");
  assert.ok(/footerHtml: string = ""\): string \{/.test(onSrc) && /\$\{footerHtml\}/.test(onSrc), "shell() takes the footer");
  assert.ok(!/["']s6["']/.test(onSrc.replace(/\/\/[^\n]*/g, "")), "no literal Davenport id in the function");
});
check("Item D: index-source.html Settings (scheduler) shows the combined link for every eastVacationPerson with a Copy button and the office note (en dash / em dash as JS escapes, ASCII source); edge-functions/README.md section 5 lists the east=1 checks and section 3 carries the pending Item D deploy rows (calendar-sync v2 -> v3, office-notifications v3 -> v4); docs/SILVIS-BUILD-GUIDE.md names the combined feed", () => {
  const settings = appSrc.slice(appSrc.indexOf("Live calendar sync"), appSrc.indexOf("{/* calendar-sync card end */}"));
  assert.ok(/surgeons\.filter\(s => eastVacationPerson\(s, surgeonRules && surgeonRules\[s\.id\] && surgeonRules\[s\.id\]\.eastFeed\)\)\.map\(/.test(settings), "one combined row per East person, by the app's own predicate");
  assert.ok(/calendar-sync\?surgeon=\$\{s\.code\}&east=1/.test(settings), "the combined URL");
  assert.ok(/data-testid="combined-sync-url"/.test(settings) && /data-testid="copy-combined-sync-url"/.test(settings) && /data-testid="combined-sync-note"/.test(settings), "the box, the Copy button and the note carry test ids");
  assert.ok(settings.indexOf('{"for office staff at either site \\u2014 paste it into Outlook as an internet calendar; it updates itself"}') >= 0, "the note, with the em dash as a JS escape");
  assert.ok(/\{"\\u2013"\}/.test(settings), "the en dash as a JS escape");
  assert.ok(/minHeight:36/.test(settings), "the Copy button is a phone tap target");
  assert.ok(!/[^\x00-\x7F]/.test(appSrc), "index-source.html stays ASCII");
  assert.ok(settings.indexOf("{isScheduler && <>") >= 0 && settings.indexOf("{isScheduler && <>") < settings.indexOf("combined-sync-url"), "scheduler only");
  const s5 = readme.slice(readme.indexOf("### calendar-sync"), readme.indexOf("### office-notifications"));
  assert.ok(/surgeon=FAK&east=1/.test(s5) && /VALUE=DATE/.test(s5) && /Davenport/.test(s5), "section 5: the east=1 check (all-day Davenport events)");
  assert.ok(/surgeon=NF&east=1|east=1"[^\n]*same as|exactly like/.test(s5), "section 5: east=1 outside the predicate answers like today");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  assert.ok(/Item D/.test(s3) && /calendar-sync[^\n]*v2 -> v3/.test(s3) && /office-notifications[^\n]*v3 -> v4/.test(s3) && /calendar-sync[^\n]*v3 \(deployed 2026-09-24 07:52/.test(s3) && /office-notifications[^\n]*v4 \(deployed 2026-09-24 07:52/.test(s3) && !/v3 \(pending\)|v4 \(pending\)/.test(s3), "section 3: the Item D rows record the deploys (v3 / v4, 2026-09-24 07:52 UTC)");
  const s5on = readme.slice(readme.indexOf("### office-notifications"), readme.indexOf("### send-notification"));
  assert.ok(/"east"/.test(s5on) || /east:/.test(s5on), "section 5: the digest dryRun answers `east`");
  const guide = read("docs/SILVIS-BUILD-GUIDE.md");
  assert.ok(/east=1/.test(guide) && /combined/.test(guide), "the build guide names the combined feed");
});

/* =====================================================================
   Prompt 20 F3 (Faraz 9/24) - FOLLOWERS in the two per-user mail functions. A viewer / coordinator account
   (user_profiles.follows, revision o) receives what each followed surgeon receives, read-only, driven by its OWN
   notification_preferences row (keyed by profile_id). One plain-JS '@followers' mirror block, byte-identical in
   send-notification and daily-reminder, extracted and run here:
     followerFollows(p)            - the follows list (== helpers.js followsOf)
     followerIndex(profiles, prefs) - the follower accounts with their own prefs row
     followerUniverse(...)         - send-notification: whose followers a send reaches - the trade row's two parties, the
                                     claimer, the targetIds, or null (a broadcast: every follower); never a scheduler copy
     followerRecipients(...)       - send-notification: followers of that universe, for trade_* / shift_claimed /
                                     open_shifts / schedule_published only, on the follower's own flag; added AFTER every gate
     followerReminderPlan(...)     - daily-reminder: one entry per follower x followed surgeon on call tomorrow, at the
                                     follower's own hour, on his own shift_reminders_email
     followerReminderLine(...)     - "Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Fri 10/9), backup Khan"
   ===================================================================== */
let FOL = null;
check("P20 F3: send-notification and daily-reminder carry an identical plain-JS '@followers' mirror block defining followerFollows, followerTag, followerIndex, followerUniverse, followerRecipients, followerReminderPlan, followerReminderLine and FOLLOWER_SEND_TYPES", () => {
  const blocks = [["send-notification", blockOf(snSrc, "send-notification", "followers")], ["daily-reminder", blockOf(drSrc, "daily-reminder", "followers")]];
  blocks.forEach(([n, b]) => plainJs(b, n));
  identical(blocks, "followers");
  const api = new Function(blocks[0][1] + "\nreturn { followerFollows, followerTag, followerIndex, followerUniverse, followerRecipients, followerReminderPlan, followerReminderLine, FOLLOWER_SEND_TYPES };")();
  for (const k of Object.keys(api)) assert.ok(api[k], "the block defines " + k);
  FOL = api;
});
const H20 = require(path.join(ROOT, "helpers.js"));
const FPROFILES = [
  { id: "f1aaaaaa-np", role: "viewer", person_id: null, email: "np@example.org", display_name: "Follower (harness)", follows: ["s2"] },
  { id: "f2bbbbbb-app", role: "coordinator", person_id: null, email: "app@example.org", display_name: null, follows: ["s5", "s2"] },
  { id: "f3cccccc-plain", role: "viewer", person_id: null, email: "plain@example.org", display_name: null, follows: [] },
  { id: "f4dddddd-surgeon", role: "surgeon", person_id: "s3", email: "s3@example.org", display_name: null, follows: ["s2"] },
  { id: "f5eeeeee-noaddr", role: "viewer", person_id: null, email: "  ", display_name: null, follows: ["s2"] },
  { id: "f6ffffff-nocol", role: "viewer", person_id: null, email: "old@example.org", display_name: null },
  // review F3: a viewer / coordinator LINKED to a roster entry is never a follower, whatever follows says (Setup's
  // followsPatch checks the role only, and linking an account keeps its follows)
  { id: "f7a1b2c3-linkedv", role: "viewer", person_id: "s3", email: "lv@example.org", display_name: null, follows: ["s2"] },
  { id: "f8d4e5f6-linkedc", role: "coordinator", person_id: "s4", email: "lc@example.org", display_name: null, follows: ["s2", "s5"] },
];
const FPREFS = [
  { person_id: "s2", profile_id: null, trade_updates_email: false, schedule_updates_email: false, shift_reminders_email: false, reminder_hour_central: 6 },
  { person_id: null, profile_id: "f2bbbbbb-app", trade_updates_email: false, schedule_updates_email: true, shift_reminders_email: true, reminder_hour_central: 20 },
];
check("P20 F3: followerFollows is helpers.js followsOf (same answers over the fixture family); followerIndex keeps a viewer / coordinator with no roster link and a non-empty follows list, with its OWN prefs row by profile_id (a surgeon's person_id row never stands in); a row without the column (before revision o) is nobody; followerTag is the id's first 8 characters", () => {
  if (!FOL) throw new Error("followers block did not load");
  const family = [{ follows: ["s2", "s5"] }, { follows: ["s2", "s2", "", 7, null, "s5"] }, { follows: "s2" }, { follows: null }, {}, null, undefined, { follows: [] }];
  family.forEach((p) => assert.deepStrictEqual(FOL.followerFollows(p), H20.followsOf(p), "mirror identity for " + JSON.stringify(p)));
  const idx = FOL.followerIndex(FPROFILES, FPREFS);
  assert.deepStrictEqual(idx.map((f) => f.tag), ["f1aaaaaa", "f2bbbbbb", "f5eeeeee"], "the viewer, the coordinator and the viewer without an address - not the plain viewer, the surgeon or the row without the column");
  assert.deepStrictEqual(idx[1].follows, ["s5", "s2"]);
  assert.strictEqual(idx[0].prefs, null, "no prefs row of his own -> null (every flag on, the default hour)");
  assert.strictEqual(idx[1].prefs.reminder_hour_central, 20, "the coordinator's own row, by profile_id");
  assert.strictEqual(idx[2].email, null, "a blank address is none");
  assert.strictEqual(idx[0].name, "Follower (harness)");
  assert.deepStrictEqual(FOL.followerIndex(null, null), [], "no rows -> nobody (never throws)");
  assert.strictEqual(FOL.followerTag("f1aaaaaa-np"), "f1aaaaaa");
  const linked = ["f7a1b2c3", "f8d4e5f6"];
  assert.ok(!idx.some((f) => linked.indexOf(f.tag) >= 0), "a viewer / coordinator linked to a roster entry is never a follower");
  const tr = FOL.followerRecipients(idx, "trade_applied", ["s2", "s5"], "trade_updates_email");
  assert.ok(![...tr.list, ...tr.skipped].some((f) => linked.indexOf(f.tag || f.follower) >= 0), "... so no send lists him");
  const pl = FOL.followerReminderPlan(idx, [{ person_id: "s2", role: "primary", otherLabel: "Khan" }, { person_id: "s5", role: "backup", otherLabel: "Burchett" }], 17, 17);
  assert.ok(!pl.some((e) => linked.indexOf(e.follower) >= 0), "... and no reminder names him");
});
check("P20 F3: followerRecipients - trade_* (a give rides trade_* with data.kind 'give'), shift_claimed, open_shifts and schedule_published add each follower of an id in the universe ONCE (via = the followed ids in it), on the follower's OWN flag; a null universe (a broadcast) is every follower with all his follows; manual_edit, vacation_logged, test and the offers types add nobody; an empty universe adds nobody", () => {
  if (!FOL) throw new Error("followers block did not load");
  const idx = FOL.followerIndex(FPROFILES, FPREFS);
  assert.deepStrictEqual(FOL.FOLLOWER_SEND_TYPES, ["trade_proposed", "trade_accepted", "trade_declined", "trade_applied", "shift_claimed", "open_shifts", "schedule_published"]);
  // review F3: the publish mail is a broadcast over LINKED persons, so a follower (person_id null) was never in it - he
  // gets it now, as every follower does, whether or not the followed surgeon's account is linked
  const pub = FOL.followerRecipients(idx, "schedule_published", null, "schedule_updates_email");
  assert.deepStrictEqual(pub.list.map((f) => [f.tag, f.via]), [["f1aaaaaa", ["s2"]], ["f2bbbbbb", ["s5", "s2"]], ["f5eeeeee", ["s2"]]], "a broadcast (null universe): every follower once, via all his follows");
  const ob = FOL.followerRecipients(idx, "open_shifts", null, "schedule_updates_email");
  assert.deepStrictEqual(ob.list.map((f) => f.tag), ["f1aaaaaa", "f2bbbbbb", "f5eeeeee"], "the open-shifts broadcast likewise (the in-app feed shows it to every follower)");
  const pubOff = FOL.followerRecipients(FOL.followerIndex(FPROFILES, [{ person_id: null, profile_id: "f1aaaaaa-np", schedule_updates_email: false }]), "schedule_published", null, "schedule_updates_email");
  assert.deepStrictEqual(pubOff.skipped, [{ follower: "f1aaaaaa", via: ["s2"], status: "skipped_pref_off" }], "his own schedule flag off -> no publish mail");
  const t = FOL.followerRecipients(idx, "trade_proposed", ["s2", "s3"], "trade_updates_email");
  assert.deepStrictEqual(t.list.map((f) => [f.tag, f.via]), [["f1aaaaaa", ["s2"]], ["f5eeeeee", ["s2"]]], "the s2 followers; the coordinator's own trade flag is off");
  assert.deepStrictEqual(t.skipped, [{ follower: "f2bbbbbb", via: ["s2"], status: "skipped_pref_off" }], "the opted-out follower is reported, never mailed");
  const c = FOL.followerRecipients(idx, "shift_claimed", ["s5", "s1"], "schedule_updates_email");
  assert.deepStrictEqual(c.list.map((f) => [f.tag, f.via]), [["f2bbbbbb", ["s5"]]], "a claim by s5 reaches his follower on her schedule flag");
  const o = FOL.followerRecipients(idx, "open_shifts", ["s1", "s2", "s3", "s4", "s5", "s6"], "schedule_updates_email");
  assert.deepStrictEqual(o.list.map((f) => [f.tag, f.via]), [["f1aaaaaa", ["s2"]], ["f2bbbbbb", ["s5", "s2"]], ["f5eeeeee", ["s2"]]], "a broadcast universe: every follower once, even one following two surgeons in it");
  ["manual_edit", "vacation_logged", "test", "offers_reminder", "offers_closed", "shift_reminder"].forEach((ty) => {
    assert.deepStrictEqual(FOL.followerRecipients(idx, ty, ["s2", "s5"], "schedule_updates_email"), { list: [], skipped: [] }, ty + " adds no follower");
    assert.deepStrictEqual(FOL.followerRecipients(idx, ty, null, "schedule_updates_email"), { list: [], skipped: [] }, ty + " adds no follower, even as a broadcast");
  });
  assert.deepStrictEqual(FOL.followerRecipients(idx, "trade_applied", [], "trade_updates_email"), { list: [], skipped: [] }, "empty universe");
  assert.deepStrictEqual(FOL.followerRecipients(idx, "trade_applied", ["s4"], "trade_updates_email"), { list: [], skipped: [] }, "nobody follows s4");
});
check("P20 F3 (review): followerUniverse - whose followers a send reaches: a trade_* reaches the trade row's two parties (never a scheduler-linked copy in targetIds, e.g. Prompt 19's trade_applied), shift_claimed the claimer only (the caller; a scheduler caller may name data.surgeon_id), open_shifts / schedule_published the targetIds or, as a broadcast, null (every follower); any other type, a trade without its row, a targeted list without the party -> []", () => {
  if (!FOL) throw new Error("followers block did not load");
  const U = FOL.followerUniverse;
  const surgeon = (pid) => ({ role: "surgeon", personId: pid }), sched = { role: "admin", personId: "s1" };
  const trade = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  assert.deepStrictEqual(U("trade_applied", ["s2", "s3", "s1"], sched, {}, trade), ["s2", "s3"], "the scheduler copy (s1) is not a party - his followers are not mailed about another surgeon's trade");
  assert.deepStrictEqual(U("trade_proposed", ["s2", "s3"], surgeon("s2"), { kind: "give" }, trade), ["s2", "s3"], "a give rides trade_*: the two parties");
  assert.deepStrictEqual(U("trade_declined", ["s2", "s3"], surgeon("s2"), {}, null), [], "no trade row -> nobody (the gate refuses it before this anyway)");
  assert.deepStrictEqual(U("trade_declined", null, sched, {}, trade), [], "a trade is never a broadcast");
  assert.deepStrictEqual(U("shift_claimed", ["s3", "s1"], surgeon("s3"), { surgeon_id: "s3" }, null), ["s3"], "the claimer - not the scheduler-linked copy");
  assert.deepStrictEqual(U("shift_claimed", ["s3", "s1"], surgeon("s3"), { surgeon_id: "s1" }, null), ["s3"], "a surgeon caller cannot point the claim at someone else");
  assert.deepStrictEqual(U("shift_claimed", ["s4", "s1"], sched, { surgeon_id: "s4" }, null), ["s4"], "a scheduler caller: data.surgeon_id when it is in targetIds");
  assert.deepStrictEqual(U("shift_claimed", ["s1"], sched, { surgeon_id: "s4" }, null), [], "... and nobody when it is not");
  assert.deepStrictEqual(U("open_shifts", ["s2", "s5"], sched, {}, null), ["s2", "s5"], "targeted open shifts: the targetIds");
  assert.strictEqual(U("open_shifts", null, sched, {}, null), null, "the open-shifts broadcast: every follower");
  assert.strictEqual(U("schedule_published", null, sched, {}, null), null, "the publish broadcast: every follower");
  ["manual_edit", "vacation_logged", "test", "offers_reminder"].forEach((ty) => assert.deepStrictEqual(U(ty, null, sched, {}, null), [], ty + " -> nobody"));
});
check("P20 F3: followerReminderPlan + followerReminderLine - one entry per follower x followed surgeon on call tomorrow, at the follower's OWN hour (else the function default), on his OWN shift_reminders_email; nothing when the followed surgeon is off; the line reads 'Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Fri 10/9), backup Khan' / '... is on backup call ..., primary <Name>'", () => {
  if (!FOL) throw new Error("followers block did not load");
  const idx = FOL.followerIndex(FPROFILES, FPREFS);
  const onCall = [{ person_id: "s2", role: "primary", otherLabel: "Khan" }, { person_id: "s5", role: "backup", otherLabel: "Burchett" }];
  const at17 = FOL.followerReminderPlan(idx, onCall, 17, 17);
  assert.deepStrictEqual(at17.map((e) => [e.follower, e.surgeon, e.role, e.status, e.user_hour]), [
    ["f1aaaaaa", "s2", "primary", "due", 17],
    ["f2bbbbbb", "s5", "backup", "skipped_wrong_hour", 20],
    ["f2bbbbbb", "s2", "primary", "skipped_wrong_hour", 20],
    ["f5eeeeee", "s2", "primary", "skipped_no_email", 17],
  ], "17:00: the default-hour follower is due; the coordinator waits for her own 20:00; the address-less follower is reported");
  const at20 = FOL.followerReminderPlan(idx, onCall, 20, 17);
  assert.deepStrictEqual(at20.filter((e) => e.status === "due").map((e) => [e.follower, e.surgeon]), [["f2bbbbbb", "s5"], ["f2bbbbbb", "s2"]], "20:00: one e-mail per followed surgeon on call");
  assert.ok(at17.every((e) => e.otherLabel === (e.surgeon === "s2" ? "Khan" : "Burchett")), "the other role's holder rides along");
  const off = FOL.followerIndex(FPROFILES, [{ person_id: null, profile_id: "f1aaaaaa-np", shift_reminders_email: false }]);
  assert.strictEqual(FOL.followerReminderPlan(off, onCall, 17, 17)[0].status, "skipped_off", "his own switch off -> nothing");
  assert.deepStrictEqual(FOL.followerReminderPlan(idx, [{ person_id: "s4", role: "primary", otherLabel: "Khan" }], 17, 17), [], "the followed surgeons are off tomorrow -> nothing");
  assert.deepStrictEqual(FOL.followerReminderPlan(idx, [], 17, 17), [], "nobody on call -> nothing");
  assert.strictEqual(FOL.followerReminderLine("Burchett", "primary", "2026-10-09", "Khan"), "Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Fri 10/9), backup Khan");
  assert.strictEqual(FOL.followerReminderLine("Fierce", "backup", "2026-10-10", "Burchett"), "Reminder: Dr. Fierce is on backup call at Silvis tomorrow (Sat 10/10), primary Burchett");
  assert.strictEqual(FOL.followerReminderLine("Fierce", "backup", "2026-12-31", "OPEN"), "Reminder: Dr. Fierce is on backup call at Silvis tomorrow (Thu 12/31), primary OPEN");
});
check("P20 F3 source pins - send-notification: followers are added AFTER the gates and the surgeons' loop (targetIds, the cap, sendGate and tradePartyCheck never see them); the follower read is user_profiles?select=*&role=in.(viewer,coordinator) (select=* - naming follows would 400 before revision o) beside the prefs rows resolveRecipients already read; a failed follower read is logged and answered as followers_error, never a 502 after the surgeons were mailed; the response lists followers_sent / followers_failed / followers_skipped_pref_off (tags, never addresses) and followers_added only to an admin / scheduler caller; the follower read runs only for the FOLLOWER_SEND_TYPES; the follower universe is followerUniverse (the trade row's parties / the claimer, never a scheduler copy)", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const iLoop = h.indexOf("for (const r of list) {"), iFol = h.indexOf("followerRecipients(");
  assert.ok(iLoop > 0 && iFol > iLoop, "followers come after the surgeons' loop");
  for (const w of ["sendGate(caller, type, targetIds, schedulerIds)", "tradePartyCheck(trade, targetIds, extraIds, privileged ? null : caller.personId)", "targetIds.length > cap", "resolveRecipients(cat, targetIds, roster.names)"]) assert.ok(h.indexOf(w) > 0 && h.indexOf(w) < iFol, w + " runs before any follower is added");
  assert.ok(/const fUniverse = followerUniverse\(type, targetIds, caller, data, tradeRow\);/.test(h), "review F3: the follower universe is the notice's own parties");
  assert.ok(/tradeRow = trade;/.test(h) && h.indexOf("tradeRow = trade;") > h.indexOf("tradePartyCheck(trade, targetIds, extraIds, privileged ? null : caller.personId)"), "the trade row is kept only after the party check passed");
  assert.ok(/followerRecipients\(followers, type, fUniverse, cat\.pref\)/.test(h), "the follower's own flag for the category (trade_updates_email / schedule_updates_email)");
  const iGuard = h.indexOf("if (FOLLOWER_SEND_TYPES.indexOf(type) >= 0) {"), iRead = h.indexOf('rest("user_profiles?select=*&role=in.(viewer,coordinator)")');
  assert.ok(iGuard > iLoop && iRead > iGuard && iFol > iRead, "review F3: the follower read runs inside the FOLLOWER_SEND_TYPES guard (no read, no followers_error on other sends)");
  assert.ok(iRead > 0, "the follower accounts, select=*");
  assert.ok(!/rest[(]["`][^"`]*follows/.test(snSrc), "no read names the follows column");
  // pin moved deliberately (Prompt 30): the destructuring adds `audience` (the push side's people); the prefs rows are still handed back
  assert.ok(/const \{ list, skippedPrefOff, prefRows, audience \} = await resolveRecipients\(/.test(h), "resolveRecipients hands back the prefs rows it read (and, since Prompt 30, the audience)");
  const fb = h.slice(iFol - 1200, h.indexOf("return json(200, {", iFol));
  assert.ok(/try \{[^]*followerIndex\(fProfiles, prefRows\)[^]*\} catch \(e\) \{[^]*followersError = /.test(fb), "the follower part is isolated in its own try / catch");
  assert.ok(/console\.error\(`\[send-notification\] followers: /.test(fb), "a follower failure is logged");
  assert.ok(/buildEmail\(type, cat, data, f\.name \|\| "", f\.via\.map\(\(id\) => roster\.names\[id\] \|\| id\)\)/.test(fb), "the follower frame names the followed surgeon(s)");
  assert.ok(/sendEmail\(f\.email, subject, html, `type=\$\{type\} follower=\$\{f\.tag\}`\)/.test(fb), "the log key is the follower tag, never the address");
  const ret = h.slice(h.indexOf("return json(200, {", iFol));
  assert.ok(/followers_sent: followersSent, followers_failed: followersFailed, followers_skipped_pref_off: followersPrefOff/.test(ret) && /followers_error: followersError/.test(ret), "the response lists the follower counts");
  assert.ok(/\.\.\.\(privileged \? \{ followers_added: followersAdded \} : \{\}\)/.test(ret), "review F3: the per-follower list (id8 + followed ids) goes to an admin / scheduler caller only - a surgeon gets the counts");
  assert.ok(!/followers_added: followersAdded, followers_sent/.test(ret), "... never unconditionally");
  assert.ok(/sent, failed, skipped_no_email: skippedNoEmail, skipped_pref_off: skippedPrefOff, results/.test(ret), "the surgeons' accounting is unchanged (the client's toast reads sent / failed)");
  assert.ok(/function buildEmail\(type: string, cat: Category, data: any, recipientName: string, followed: string\[\] = \[\]\)/.test(snSrc), "buildEmail takes the followed names");
  assert.ok(snSrc.includes('${recipientName ? `Hi ${escHtml(recipientName)},` : "Hi,"}'), "review F3: a follower without a display name reads 'Hi,'");
  // review F3: the follower frame is worded truthfully - the notice was SENT to the surgeon (he may have opted out); P20 R2:
  // a follower now has his own switches (Settings > Notification settings, saved by profile_id), so the footer points there
  assert.ok(/this is the notice sent to \$\{escHtml\(followed\.map\(\(n\) => "Dr\. " \+ n\)\.join\(" and "\)\)\}/.test(snSrc), "'the notice sent to Dr. X'");
  assert.ok(!/notice \$\{escHtml\(followed\.join\(" and "\)\)\} received/.test(snSrc), "never 'the notice X received'");
  assert.ok(/followed\.length\s*\?\s*`You receive this because you follow [^`]*; to change what you receive or stop these e-mails, use Notification settings under Settings in the app\.`\s*:\s*`[^`]*under Settings in the app/.test(snSrc), "P20 R2: the follower's footer points at his own switches (Notification settings under Settings in the app); the surgeons' footer keeps 'Settings in the app'");
  assert.ok(!/You receive this because you follow [^`]*ask the scheduler/.test(snSrc), "P20 R2: the follower's footer no longer says to ask the scheduler");
  assert.ok(!/never reaches a third person/.test(snSrc) && !/can never be addressed to a third person or broadcast\./.test(snSrc), "review F3: no comment still says trade mail never reaches a third person");
});
check("P20 F3 source pins - daily-reminder (reminder mode): after the surgeons' loop it reads the follower accounts (select=*) + every prefs row, plans followerReminderPlan(followers, onCall, now.hour, DEFAULT_REMINDER_HOUR), composes buildFollowerReminder with followerReminderLine, sends only when not dryRun, and answers `followers` { accounts, planned, sent, failed, skipped_wrong_hour, skipped_off, skipped_no_email, results, sample } - counts, tags and a sample line, never an address; a failed follower read is `followers.error`, the surgeons' reminders stand", () => {
  const h = drSrc.slice(drSrc.indexOf("serve(async (req) =>"));
  const iLoop = h.indexOf("for (const o of onCall) {"), iPlan = h.indexOf("followerReminderPlan(");
  assert.ok(iLoop > 0 && iPlan > iLoop, "followers after the surgeons' loop");
  // pin moved deliberately 12/16 (v15, G3 - the clock changes): the plan takes the followers with their hours as this tick serves
  // them, the tick's hour and the default as served (it read followerReminderPlan(followers, onCall, now.hour,
  // DEFAULT_REMINDER_HOUR)); kept intent: the follower's own hour, else the function default - on any tick but a clock change's,
  // the same values exactly (the "G3" checks below run it)
  assert.ok(h.includes("const plan = followerReminderPlan(servedFollowers, onCall, tickHour, reminderServedHour(DEFAULT_REMINDER_HOUR, dueHours, tickHour));") && h.includes("const p = f && f.prefs ? reminderServedPrefs(f.prefs, dueHours, tickHour) : null;"), "the follower's own hour, else the function default");
  assert.ok(h.includes('rest("user_profiles?select=*&role=in.(viewer,coordinator)")') && h.includes('rest("notification_preferences?select=*")'), "the follower accounts + every prefs row (a follower's row is keyed by profile_id)");
  // pin moved deliberately (revision z, 10/20): the reminder's phone push reads push_subscriptions by profile_id (the device
  // table's own column since revision w - send-notification's glue, copied byte for byte); the rule stays for the e-mail
  // side's tables, where a revision-o column would 400 a read
  assert.ok(!/rest[(]["`](user_profiles|notification_preferences)[^"`]*(follows|profile_id)/.test(drSrc), "no user_profiles / notification_preferences read names a revision-o column (a 400 before the apply)");
  assert.ok(Array.from(drSrc.matchAll(/rest[(]["`]([a-z_]+)[^"`]*profile_id/g)).every((m) => m[1] === "push_subscriptions"), "only the device reads name profile_id");
  const fb = h.slice(iPlan - 1200, h.indexOf("return json(200, {", iPlan));
  assert.ok(/followerReminderLine\(nameOf\(e\.surgeon\), e\.role, tomorrow, e\.otherLabel\)/.test(fb), "the third-party line");
  assert.ok(/if \(dryRun\) \{[^]*dry_run_composed/.test(fb), "dryRun composes and sends nothing");
  assert.ok(/sendEmail\(e\.email, subject, html, `follower=\$\{e\.follower\} surgeon=\$\{e\.surgeon\} role=\$\{e\.role\}`\)/.test(fb), "the log key is the tag + the followed id");
  assert.ok(/\} catch \(e\) \{[^]*console\.error\(`\[daily-reminder\] followers: /.test(fb), "a follower failure is logged, not thrown");
  const ret = h.slice(h.indexOf("return json(200, {", iPlan));
  assert.ok(/followers: followersOut/.test(ret.slice(0, 600)), "the reminder response carries followers");
  assert.ok(/accounts: followers\.length, planned: plan\.length/.test(fb) && /sample: /.test(fb), "counts + a sample");
  assert.ok(/function buildFollowerReminder\(/.test(drSrc), "the follower's frame");
  const fr = drSrc.slice(drSrc.indexOf("function buildFollowerReminder("), drSrc.indexOf("return { subject, html };", drSrc.indexOf("function buildFollowerReminder(")));
  // pin moved deliberately 12/4 (Prompt 43, the second ship - the day cover): the line is the subject of a day WITHOUT a cover,
  // now the second arm of a choice; a day with one reads reminderSubjectRole (a follower of the cover: "is the Silvis DAY COVER")
  // pin moved deliberately 12/4 evening (the swap, Prompt 44): reminderSubjectRole takes the swap too - a follower of a swap day's cover
  // reads "is the Silvis DAY COVER and BACKUP" (it read reminderSubjectRole(opts.role) before)
  assert.ok(fr.includes("    : `Call reminder - tomorrow (${opts.dayLabel}) Dr. ${opts.surgeonName} is Silvis ${opts.role.toUpperCase()}`;") && fr.includes("  const subject = opts.split\n    ? `Call reminder - tomorrow (${opts.dayLabel}) Dr. ${opts.surgeonName} is ${reminderSubjectRole(opts.role, !!opts.swap)}`\n"), "review F3: the follower subject");
  assert.ok(fr.includes("${opts.split ? `${escHtml(opts.line)}.` : `${escHtml(opts.line)} (07:00 to 07:00 next day).`}"), "a day without a cover keeps the 07:00 to 07:00 words after the line; a covered day's line carries every hour itself");
  assert.ok(fr.includes('${opts.name ? `Hi <strong>${escHtml(opts.name)}</strong>,` : "Hi,"}'), "review F3: the greeting falls back to 'Hi,'");
  assert.ok(/you receive this because you follow Dr\. \$\{escHtml\(opts\.surgeonName\)\}; to change the reminder hour or stop these reminders, use Notification settings under Settings in the app\./.test(fr), "P20 R2: the follower footer points at his own reminder switch and hour (Notification settings under Settings in the app)");
  assert.ok(!/ask the scheduler/.test(fr), "P20 R2: the follower frame no longer says to ask the scheduler (he has the switches)");
});
check("P20 F3: edge-functions/README.md - section 3 carries the Prompt 20 F3 deploy rows (send-notification v8 and daily-reminder v6, deployed 2026-09-27 by the 24-hour gate) with the proofs to observe; section 5 shows the daily-reminder dryRun `followers` object and the send-notification followers_* keys; the gate table says a follower never sends", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### Deploy record - Prompt 20 F3");
  assert.ok(i > 0, "the Prompt 20 F3 deploy record");
  const rec = s3.slice(i, s3.indexOf("\n### ", i + 10) > 0 ? s3.indexOf("\n### ", i + 10) : undefined);
  assert.ok(/\| `send-notification` \|[^\n]*v7 -> v8 \(deployed 2026-09-27 00:46:04 UTC/.test(rec) && /\| `daily-reminder` \|[^\n]*v5 -> v6 \(deployed 2026-09-27 00:46:09 UTC/.test(rec) && !/\(pending\)/.test(rec), "one deployed row per function (the gate's record), no pending row left");
  assert.ok(/revision o/.test(rec) && /followers_added/.test(rec) && /"followers"/.test(rec), "the proofs: revision o first, followers_added, the dryRun followers object");
  const dr = readme.slice(readme.indexOf("### daily-reminder"), readme.indexOf("## 6."));
  assert.ok(/"followers":\{"accounts":/.test(dr), "section 5: the dryRun followers object");
  const sn = readme.slice(readme.indexOf("### send-notification"), readme.indexOf("### daily-reminder"));
  assert.ok(/followers_added/.test(sn), "section 5: send-notification's followers_* keys");
  const gateRow = readme.split("\n").find((l) => /^\| send-notification \| OFF \|/.test(l)) || "";
  assert.ok(/follower/.test(gateRow), "the gate row: a follower (viewer / coordinator) only receives");
  // review F3
  assert.ok(/PRECONDITION[^\n]*follower[^\n]*(switch|prefs)/i.test(rec), "section 3: the deploy precondition - a follower can change or stop his mail (switches, or the scheduler's path to his profile_id row) before these go live");
  assert.ok(/schedule_published/.test(rec) && /schedule_published/.test(sn), "section 3 + 5: the publish mail reaches followers");
  assert.ok(/scheduler copy|scheduler-linked cop/.test(rec), "section 3: a follower of a scheduler-linked surgeon is not mailed the scheduler copies");
  const s6 = readme.slice(readme.indexOf("## 6."));
  assert.ok(/schedule_published/.test(s6.slice(0, s6.indexOf("\n## ", 5) > 0 ? s6.indexOf("\n## ", 5) : undefined)) || /Prompt 20 F3[^\n]*schedule_published/.test(readme), "section 6: the live note names the publish mail");
});

/* =====================================================================
   Prompt 20 F4 - the two end-to-end proofs through the '@followers' mirror block (with the '@sendGate' block for the
   send side). ONE follower account (a viewer, no roster link, follows s2 and s5 - the harness never names the real
   ones) and nobody else:
     daily-reminder dryRun  - the reminder-mode follower branch replayed over a week of schedule_days rows: tomorrow's
                              onCall is built the way the handler builds it (pinned below), then followerReminderPlan +
                              followerReminderLine; dryRun composes and sends nothing -> one reminder per followed surgeon
                              on call tomorrow, none on a day neither is on call, never an address in the answer
     send-notification      - sendGate -> tradePartyCheck -> followerUniverse -> followerRecipients for a trade: the
                              follower of s2 is added for a trade s2 is a party to (a give too), never for one he is not
   ===================================================================== */
const F4_FOLLOWER = { id: "f4a0b1c2-follower", role: "viewer", person_id: null, email: "follower@example.org", display_name: "Follower (harness)", follows: ["s2", "s5"] };
const F4_NAMES = { s1: "Khan", s2: "Burchett", s3: "Acton", s4: "Philip", s5: "Fierce", s6: "Sarkar" };
// the handler's own reminder-mode lines (daily-reminder/index.ts, serve -> reminder mode), replayed; the source pins in
// the check below keep the replay honest
// 12/4 (Prompt 43, the second ship): the day in words and who is on call are the handler's own plain-JS blocks now ('@dayCover'
// + '@reminderWords': reminderDay, reminderOnCall) - evaluated here, not replayed - and a covered day's line is
// reminderFollowerSplitLine's. RW loads them once (null if the source lost a block: the check below fails on its own).
const RW_API = "reminderDay, reminderOnCall, reminderSubjectRole, reminderSplitParts, reminderFollowerSplitLine, reminderSplitLine, rwWhen, dcOfRow, dcHours, dcKeeps, dcClock, dcMinutes, dcHourLabel";
const RW = (() => {
  try {
    const a = drSrc.search(/^\/\/ @reminderWords-start[ \t]*$/m), b = drSrc.search(/^\/\/ @reminderWords-end[ \t]*$/m);
    if (a < 0 || b < a) return null;
    return new Function(blockOf(drSrc, "daily-reminder", "dayCover") + "\n" + drSrc.slice(a, b) + "\nreturn { " + RW_API + " };")();
  } catch (e) { return null; }
})();
function f4DryRunFollowers(day, profiles, prefRows, hour, tomorrow) {
  const DEFAULT_REMINDER_HOUR = 17;
  const nameOf = (id) => (id ? (F4_NAMES[id] || id) : "OPEN");
  const dayWords = RW.reminderDay(day, nameOf);
  const onCall = RW.reminderOnCall(day, dayWords);
  if (onCall.length === 0) return { on_call: 0, followers: undefined };   // the handler answers before the follower branch
  const followers = FOL.followerIndex(profiles, prefRows);
  const plan = FOL.followerReminderPlan(followers, onCall, hour, DEFAULT_REMINDER_HOUR);
  const results = [], lines = [];
  let wrongHour = 0, off = 0, noEmail = 0;
  let sample = null;
  const dayLabel = tomorrow;   // the handler's fmtDay(tomorrow); only the shape of the sample matters here
  for (const e of plan) {
    const line = dayWords.cover ? RW.reminderFollowerSplitLine(nameOf(e.surgeon), e.role, tomorrow, dayWords) : FOL.followerReminderLine(nameOf(e.surgeon), e.role, tomorrow, e.otherLabel);
    const subject = dayWords.cover ? `Call reminder - tomorrow (${dayLabel}) Dr. ${nameOf(e.surgeon)} is ${RW.reminderSubjectRole(e.role, !!(dayWords.cover && dayWords.cover.swap))}` : `Call reminder - tomorrow (${dayLabel}) Dr. ${nameOf(e.surgeon)} is Silvis ${e.role.toUpperCase()}`;   // buildFollowerReminder's subject (pinned in the F3 check) - with the swap the handler passes (12/4 evening, Prompt 44)
    if (!sample) sample = { subject, line };
    if (e.status === "skipped_wrong_hour") { wrongHour++; results.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status, user_hour: e.user_hour }); continue; }
    if (e.status === "skipped_off") { off++; results.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status }); continue; }
    if (e.status === "skipped_no_email") { noEmail++; results.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status }); continue; }
    lines.push(line);
    results.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: "dry_run_composed" });   // dryRun: composed, never sent
  }
  return { on_call: onCall.length, followers: { accounts: followers.length, planned: plan.length, sent: 0, failed: 0, skipped_wrong_hour: wrongHour, skipped_off: off, skipped_no_email: noEmail, results, sample }, lines };
}
check("P20 F4: daily-reminder dryRun fixture - ONE follower (viewer, follows s2 + s5) over a week of schedule_days rows: one reminder per followed surgeon on call tomorrow (both on the same day -> two, each worded for its surgeon), exactly one when only one is on, NONE on a day neither is on call (and none when nobody is), none at another hour or with his own switch off; dryRun sends nothing and the answer carries tags and counts, never an address", () => {
  if (!FOL) throw new Error("followers block did not load");
  if (!RW) throw new Error("the @dayCover / @reminderWords blocks did not load");
  const h = drSrc.slice(drSrc.indexOf("serve(async (req) =>"));
  // the replay's onCall / labels / early return / dryRun branch are the handler's own lines
  // pins moved deliberately 12/4 (Prompt 43, the second ship - the day cover): the handler takes the day in words and the
  // on-call list from reminderDay / reminderOnCall (the plain-JS '@reminderWords' block, which the replay now RUNS), and the
  // block's own lines - the primary first, then the day cover, then the backup; the two labels as before - are pinned there
  [
    "const dayWords = reminderDay(day, nameOf);",
    'const onCall: { person_id: string; role: "primary" | "backup" | "cover"; otherLabel: string }[] = reminderOnCall(day, dayWords) as any;',
    "if (onCall.length === 0) {",
    'const nameOf = (id: string | null): string => (id ? (names[id] || id) : "OPEN");',
    "const line = dayWords.cover ? reminderFollowerSplitLine(nameOf(e.surgeon), e.role, tomorrow, dayWords) : followerReminderLine(nameOf(e.surgeon), e.role, tomorrow, e.otherLabel);",
    'if (dryRun) { fResults.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: "dry_run_composed" }); continue; }',
  ].forEach((l) => assert.ok(h.includes(l), "the handler still reads: " + l));
  {
    const a = drSrc.search(/^\/\/ @reminderWords-start[ \t]*$/m), b = drSrc.search(/^\/\/ @reminderWords-end[ \t]*$/m), words = drSrc.slice(a, b);
    [
      'primary: r.primary_id ? nameOf(r.primary_id) : (r.external_cover ? r.external_cover + " (external cover)" : "OPEN"),',
      "backup: nameOf(r.backup_id || null),",
      'if (r.primary_id) out.push({ person_id: String(r.primary_id), role: "primary", otherLabel: day.backup });',
      'if (day.cover) out.push({ person_id: String(day.cover.id), role: "cover", otherLabel: day.primary });',
      // pin moved deliberately 12/4 evening (the swap, Prompt 44): on a swap day the backup is the cover, reminded once as the cover
      // (it read "if (r.backup_id) out.push(..." before)
      'if (r.backup_id && !swap) out.push({ person_id: String(r.backup_id), role: "backup", otherLabel: day.primary });',
    ].forEach((l) => assert.ok(words.includes(l), "the '@reminderWords' block still reads: " + l));
    // review B (12/4): the two holders first, in v12's order - their e-mails go out first and second on a covered day too
    assert.ok(words.indexOf('role: "primary"') < words.indexOf('role: "backup"') && words.indexOf('role: "backup"') < words.indexOf('role: "cover"'), "primary, then the backup, then the day cover");
  }
  // review F4: the follower's own hour / switch / address gates are the handler's lines too, each ahead of dryRun and
  // of the real send - so a handler that mails an opted-out follower (or mails him every hour) fails here
  assert.ok(drSrc.includes("const DEFAULT_REMINDER_HOUR = 17;"), "the handler's default reminder hour is still 17 (the replay's)");
  const fLoop = h.slice(h.indexOf("const plan = followerReminderPlan("), h.indexOf("followersOut = {"));
  assert.ok(fLoop.length > 0 && fLoop.indexOf("for (const e of plan) {") > 0, "the follower loop is found");
  const iDry = fLoop.indexOf("if (dryRun) { fResults.push(");
  const iSend = fLoop.indexOf("await sendEmail(e.email, ");
  assert.ok(iDry > 0 && iSend > iDry, "the follower loop: dryRun answers before the real send");
  [
    "if (!sample) sample = { subject, line };",
    'if (e.status === "skipped_wrong_hour") { fWrongHour++; fResults.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status, user_hour: e.user_hour }); continue; }',
    'if (e.status === "skipped_off") { fOff++; fResults.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status }); continue; }',
    'if (e.status === "skipped_no_email") { fNoEmail++; fResults.push({ follower: e.follower, surgeon: e.surgeon, role: e.role, status: e.status }); continue; }',
  ].forEach((l) => {
    const i = fLoop.indexOf(l);
    assert.ok(i > 0, "the follower loop still reads: " + l);
    assert.ok(i < iDry && i < iSend, "before the dryRun branch and the real send: " + l);
  });
  assert.ok(h.indexOf("if (onCall.length === 0) {") < h.indexOf("followerReminderPlan("), "an empty day answers before the follower branch (no follower reminder)");
  const profiles = [F4_FOLLOWER];
  const WEEK = [
    { day: "2026-10-08", primary_id: "s2", backup_id: "s5", external_cover: null },   // both followed surgeons
    { day: "2026-10-09", primary_id: "s2", backup_id: "s3", external_cover: null },   // s2 only
    { day: "2026-10-10", primary_id: "s3", backup_id: "s4", external_cover: null },   // neither - an off day for him
    { day: "2026-10-11", primary_id: null, backup_id: "s5", external_cover: "Dr. Outside" },   // s5 behind an outside primary
    { day: "2026-10-12", primary_id: null, backup_id: null, external_cover: null },   // nobody
  ];
  const got = {};
  WEEK.forEach((row) => { got[row.day] = f4DryRunFollowers(row, profiles, [], 17, row.day); });
  const composed = (d) => (got[d].followers ? got[d].followers.results.filter((r) => r.status === "dry_run_composed").map((r) => r.surgeon + " " + r.role) : []);
  assert.deepStrictEqual(composed("2026-10-08"), ["s2 primary", "s5 backup"], "both followed surgeons on -> one reminder each");
  assert.deepStrictEqual(got["2026-10-08"].lines, [
    "Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Thu 10/8), backup Fierce",
    "Reminder: Dr. Fierce is on backup call at Silvis tomorrow (Thu 10/8), primary Burchett",
  ]);
  assert.deepStrictEqual(composed("2026-10-09"), ["s2 primary"], "only s2 on -> one reminder (the s3 backup is nobody he follows)");
  assert.deepStrictEqual(got["2026-10-09"].lines, ["Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Fri 10/9), backup Acton"]);
  assert.deepStrictEqual(got["2026-10-10"].followers, { accounts: 1, planned: 0, sent: 0, failed: 0, skipped_wrong_hour: 0, skipped_off: 0, skipped_no_email: 0, results: [], sample: null }, "an off day for both followed surgeons -> no reminder (the account is counted, nothing planned)");
  assert.deepStrictEqual(got["2026-10-10"].lines, []);
  assert.deepStrictEqual(got["2026-10-11"].lines, ["Reminder: Dr. Fierce is on backup call at Silvis tomorrow (Sun 10/11), primary Dr. Outside (external cover)"], "s5 behind an outside primary -> one reminder, the outside cover named");
  assert.deepStrictEqual(got["2026-10-12"], { on_call: 0, followers: undefined }, "nobody on call -> the handler answers before any follower is read");
  const total = WEEK.reduce((n, row) => n + composed(row.day).length, 0);
  assert.strictEqual(total, 4, "the week: 2 + 1 + 0 + 1 + 0 reminders - one per followed surgeon-day, never one per day or per account");
  assert.ok(Object.values(got).every((g) => !g.followers || g.followers.sent === 0), "dryRun sends nothing");
  assert.deepStrictEqual(got["2026-10-08"].followers.sample, { subject: "Call reminder - tomorrow (2026-10-08) Dr. Burchett is Silvis PRIMARY", line: got["2026-10-08"].lines[0] }, "the answer's sample = the first planned reminder's subject + line (the handler's shape)");
  const wire = JSON.stringify(Object.values(got).map((g) => g.followers || null));
  assert.ok(!/@/.test(wire) && wire.indexOf(F4_FOLLOWER.id) < 0 && /"f4a0b1c2"/.test(wire), "the answer names the follower by his id8 tag only - no address, no full id: " + wire.slice(0, 160));
  // his own hour / his own switch (his prefs row is keyed by profile_id); the followed surgeon's prefs never decide
  const at18 = f4DryRunFollowers(WEEK[0], profiles, [], 18, WEEK[0].day);
  assert.deepStrictEqual(at18.followers.results.map((r) => r.status), ["skipped_wrong_hour", "skipped_wrong_hour"], "18:00 is not his hour (the default 17) -> nothing composed");
  const own20 = [{ person_id: null, profile_id: F4_FOLLOWER.id, shift_reminders_email: true, reminder_hour_central: 20 }];
  assert.strictEqual(f4DryRunFollowers(WEEK[1], profiles, own20, 20, WEEK[1].day).lines.length, 1, "his own 20:00 -> the s2 reminder at 20:00");
  const offRow = [{ person_id: null, profile_id: F4_FOLLOWER.id, shift_reminders_email: false }];
  assert.deepStrictEqual(f4DryRunFollowers(WEEK[0], profiles, offRow, 17, WEEK[0].day).followers.results.map((r) => r.status), ["skipped_off", "skipped_off"], "his own switch off -> no reminder");
  const s2Row = [{ person_id: "s2", profile_id: null, shift_reminders_email: false, reminder_hour_central: 6 }];
  assert.strictEqual(f4DryRunFollowers(WEEK[1], profiles, s2Row, 17, WEEK[1].day).lines.length, 1, "the followed surgeon's own prefs (off, 06:00) never decide the follower's reminder");
});
check("P20 F4: send-notification - ONE follower of s2 (and s5) is added for a trade s2 is a party to (proposed by s2, accepted by s3, applied by the scheduler, a Prompt 19 give riding trade_* with data.kind 'give') and NOT for a trade between s3 and s4; every send first passes the real sendGate + tradePartyCheck (targetIds never carry him); the follower himself never sends", () => {
  if (!FOL) throw new Error("followers block did not load");
  if (!sendGate || !tradePartyCheck) throw new Error("gate block did not load");
  const followers = FOL.followerIndex([F4_FOLLOWER], []);
  assert.strictEqual(followers.length, 1, "the one follower account");
  const send = (caller, type, targetIds, data, trade) => {
    const gate = sendGate(caller, type, targetIds, SCHED);
    assert.strictEqual(gate, null, type + " by " + JSON.stringify(caller) + " passes the gate: " + gate);
    assert.strictEqual(tradePartyCheck(trade, targetIds), null, type + ": targetIds are the row's two parties");
    const universe = FOL.followerUniverse(type, targetIds, caller, data, trade);
    return FOL.followerRecipients(followers, type, universe, "trade_updates_email");
  };
  const s2s3 = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  const s3s4 = { from_surgeon_id: "s3", to_surgeon_id: "s4" };
  const s2 = { role: "surgeon", personId: "s2" }, s3 = { role: "surgeon", personId: "s3" };
  const added = (r) => r.list.map((f) => f.tag + " via " + f.via.join("+"));
  assert.deepStrictEqual(added(send(s2, "trade_proposed", ["s2", "s3"], { trade_id: UUID }, s2s3)), ["f4a0b1c2 via s2"], "s2 proposes to s3 -> the follower of s2 is added, via s2 only");
  assert.deepStrictEqual(added(send(s3, "trade_accepted", ["s3", "s2"], { trade_id: UUID }, s2s3)), ["f4a0b1c2 via s2"], "s3 accepts s2's trade -> still added (s2 is a party)");
  assert.deepStrictEqual(added(send(sched, "trade_applied", ["s2", "s3"], { trade_id: UUID }, s2s3)), ["f4a0b1c2 via s2"], "the scheduler applies it -> added");
  assert.deepStrictEqual(added(send(s2, "trade_proposed", ["s2", "s3"], { trade_id: UUID, kind: "give" }, s2s3)), ["f4a0b1c2 via s2"], "a give (data.kind 'give' on trade_*) -> added the same way");
  assert.deepStrictEqual(send(s3, "trade_proposed", ["s3", "s4"], { trade_id: UUID }, s3s4), { list: [], skipped: [] }, "s3 <-> s4 -> the follower of s2 / s5 is not added (not even as a skipped entry)");
  assert.deepStrictEqual(send(sched, "trade_applied", ["s3", "s4"], { trade_id: UUID }, s3s4), { list: [], skipped: [] }, "... nor when the scheduler applies it");
  const optedOut = FOL.followerIndex([F4_FOLLOWER], [{ person_id: null, profile_id: F4_FOLLOWER.id, trade_updates_email: false }]);
  const r1 = FOL.followerRecipients(optedOut, "trade_proposed", FOL.followerUniverse("trade_proposed", ["s2", "s3"], s2, {}, s2s3), "trade_updates_email");
  assert.deepStrictEqual(r1, { list: [], skipped: [{ follower: "f4a0b1c2", via: ["s2"], status: "skipped_pref_off" }] }, "his own trade flag off -> reported, never mailed");
  assert.ok(/role viewer may not send notifications/.test(sendGate({ role: "viewer", personId: null }, "trade_proposed", ["s2", "s3"], SCHED) || ""), "and the follower himself never sends (viewer -> refused)");
});

/* =====================================================================
   Prompt 20 R1 (rebase onto Prompt 19, 9/25) - send-notification's merged trade path: Prompt 19's v7 party gate
   (trade_applied may carry scheduler-linked ids: tradeNamesOthers -> tradeExtraIds -> tradePartyCheck's third and fourth
   arguments) AND Followers F3 (followers of the row's two parties added after every gate) in ONE handler. r1TradeSend
   replays the handler's lines in the handler's order through the real '@sendGate' and '@followers' blocks; the source
   pins below keep the replay honest (a merge that kept only one side's lines fails here).
   ===================================================================== */
const R1_SCHED_FOLLOWER = { id: "f5b0c1d2-follower", role: "coordinator", person_id: null, email: "follower2@example.org", display_name: null, follows: ["s1"] };
function r1Gate() {
  return new Function(gateBlock() + "\nreturn { sendGate, tradePartyCheck, tradeExtraIds: typeof tradeExtraIds === 'function' ? tradeExtraIds : null, tradeNamesOthers: typeof tradeNamesOthers === 'function' ? tradeNamesOthers : null };")();
}
// status 403 = the handler answers before any mail; 200 = the follower list the handler would mail
function r1TradeSend(G, caller, type, targetIds, data, trade, schedulerIdsLive, followers) {
  const privileged = caller.role === "admin" || caller.role === "scheduler";
  const schedulerIds = privileged ? [] : schedulerIdsLive;
  const gateDenied = G.sendGate(caller, type, targetIds, schedulerIds);
  if (gateDenied) return { status: 403, error: gateDenied };
  let tradeRow = null;
  if (type.indexOf("trade_") === 0) {
    const extraIds = type === "trade_applied" && G.tradeNamesOthers(trade, targetIds) ? G.tradeExtraIds(type, privileged ? schedulerIdsLive : schedulerIds) : [];
    const partyDenied = G.tradePartyCheck(trade, targetIds, extraIds, privileged ? null : caller.personId);
    if (partyDenied) return { status: 403, error: partyDenied };
    tradeRow = trade;
  }
  const fUniverse = FOL.followerUniverse(type, targetIds, caller, data, tradeRow);
  const r = FOL.followerRecipients(followers, type, fUniverse, "trade_updates_email");
  return { status: 200, followers: r.list.map((f) => f.tag + " via " + f.via.join("+")), skipped: r.skipped };
}
check("P20 R1: send-notification's merged trade path - the handler still runs Prompt 19's party gate (sendGate -> tradeNamesOthers / tradeExtraIds -> tradePartyCheck(trade, targetIds, extraIds, sender)) and only THEN keeps the trade row for followerUniverse; the follower step reads that row, after the surgeons' loop", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const order = [
    "const schedulerIds = privileged ? [] : await loadSchedulerIds();",
    "const gateDenied = sendGate(caller, type, targetIds, schedulerIds);",
    "let tradeRow: any = null;",
    'const extraIds = type === "trade_applied" && tradeNamesOthers(trade, targetIds) ? tradeExtraIds(type, privileged ? await loadSchedulerIds() : schedulerIds) : [];',
    "const partyDenied = tradePartyCheck(trade, targetIds, extraIds, privileged ? null : caller.personId);",
    "tradeRow = trade;",
    "for (const r of list) {",
    "const fUniverse = followerUniverse(type, targetIds, caller, data, tradeRow);",
    "followerRecipients(followers, type, fUniverse, cat.pref)",
  ];
  let at = -1;
  order.forEach((l) => { const i = h.indexOf(l); assert.ok(i > 0, "the handler reads: " + l); assert.ok(i > at, "in order: " + l); at = i; });
  assert.strictEqual(h.split("tradePartyCheck(").length - 1, 1, "one party check in the handler (no second, narrower copy)");
  assert.ok(!/targetIds\s*=\s*[^;]*follower/i.test(h) && !/targetIds\.push\(/.test(h), "no follower is ever written into targetIds");
});
check("P20 R1 (a): a give's trade_applied to [from, to, scheduler] from a party (or the scheduler) passes the v7 gate AND adds the follower of from / to - via the party only - while the follower of the scheduler's roster id is not added (the scheduler copy is never a party)", () => {
  if (!FOL) throw new Error("followers block did not load");
  const G = r1Gate();
  assert.strictEqual(typeof G.tradeExtraIds, "function", "the merged gate block keeps tradeExtraIds (Prompt 19 S3)");
  assert.strictEqual(typeof G.tradeNamesOthers, "function", "the merged gate block keeps tradeNamesOthers (Prompt 19 S3)");
  const followers = FOL.followerIndex([F4_FOLLOWER, R1_SCHED_FOLLOWER], []);
  assert.strictEqual(followers.length, 2, "two follower accounts (one of s2 / s5, one of s1)");
  const give = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  const data = { trade_id: UUID, kind: "give", message: "probe" };
  const s2 = { role: "surgeon", personId: "s2" }, s3 = { role: "surgeon", personId: "s3" };
  [[s3, "the receiver (accepts and applies)"], [s2, "the giver"], [sched, "the scheduler"], [admin, "an admin"]].forEach(([who, label]) => {
    const r = r1TradeSend(G, who, "trade_applied", ["s2", "s3", "s1"], data, give, SCHED, followers);
    assert.strictEqual(r.status, 200, label + ": [from, to, scheduler] passes - " + r.error);
    assert.deepStrictEqual(r.followers, ["f4a0b1c2 via s2"], label + ": the follower of the giver is added via s2 only; the follower of s1 (the scheduler copy) is not");
  });
  const toS5 = r1TradeSend(G, s2, "trade_applied", ["s2", "s5", "s1"], data, { from_surgeon_id: "s2", to_surgeon_id: "s5" }, SCHED, followers);
  assert.deepStrictEqual(toS5.followers, ["f4a0b1c2 via s2+s5"], "a give between two surgeons he follows -> ONE e-mail, via both");
  const toS4 = r1TradeSend(G, s3, "trade_applied", ["s3", "s4", "s1"], data, { from_surgeon_id: "s3", to_surgeon_id: "s4" }, SCHED, followers);
  assert.strictEqual(toS4.status, 200, "a give between s3 and s4 still mails [from, to, scheduler]");
  assert.deepStrictEqual(toS4.followers, [], "... and adds no follower (neither party is followed; s1's follower is not reached through the copy)");
  const third = r1TradeSend(G, { role: "surgeon", personId: "s4" }, "trade_applied", ["s2", "s3", "s1"], data, give, SCHED, followers);
  assert.strictEqual(third.status, 403, "a third surgeon sending the give's trade_applied is still refused");
  const thirdAsTarget = r1TradeSend(G, sched, "trade_applied", ["s2", "s3", "s4"], data, give, SCHED, followers);
  assert.strictEqual(thirdAsTarget.status, 403, "a non-scheduler third id beside the parties is still refused (even from the scheduler)");
});
check("P20 R1 (b): a follower id placed in targetIds never satisfies the party check - not in place of a party, not beside the two parties (trade_applied's extra slot takes scheduler-linked ids only), not from the scheduler; and a follower caller is refused before any trade row is read", () => {
  if (!FOL) throw new Error("followers block did not load");
  const G = r1Gate();
  const followers = FOL.followerIndex([F4_FOLLOWER], []);
  const row = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  const fid = F4_FOLLOWER.id;
  assert.strictEqual(typeof G.tradeExtraIds, "function", "the merged gate block keeps tradeExtraIds (Prompt 19 S3)");
  const s2 = { role: "surgeon", personId: "s2" };
  ["trade_proposed", "trade_accepted", "trade_declined", "trade_applied"].forEach((t) => {
    [[s2, "the giver"], [sched, "the scheduler"]].forEach(([who, label]) => {
      [["s2", fid], [fid, "s3"], ["s2", "s3", fid], ["s2", "s3", "s1", fid]].forEach((ids) => {
        const r = r1TradeSend(G, who, t, ids, { trade_id: UUID }, row, SCHED, followers);
        assert.strictEqual(r.status, 403, t + " by " + label + " to " + JSON.stringify(ids) + " must be refused (the follower is not a party)");
      });
    });
    assert.strictEqual(typeof G.tradePartyCheck(row, ["s2", fid], G.tradeExtraIds(t, SCHED), null), "string", t + ": the follower in the receiver's place is not a party");
    assert.strictEqual(typeof G.tradePartyCheck(row, ["s2", "s3", fid], G.tradeExtraIds(t, SCHED), null), "string", t + ": beside the parties he is not an extra id");
    const asCaller = r1TradeSend(G, { role: "viewer", personId: null }, t, ["s2", "s3"], { trade_id: UUID }, row, SCHED, followers);
    assert.strictEqual(asCaller.status, 403, t + ": a follower (viewer) caller is refused by sendGate");
    const asCoord = r1TradeSend(G, { role: "coordinator", personId: null }, t, ["s2", "s3"], { trade_id: UUID }, row, SCHED, followers);
    assert.strictEqual(asCoord.status, 403, t + ": a follower (coordinator) caller is refused by sendGate");
  });
  // with the follower outside targetIds the same send passes and he is ADDED - as a recipient, not a party
  const ok2 = r1TradeSend(G, s2, "trade_proposed", ["s2", "s3"], { trade_id: UUID }, row, SCHED, followers);
  assert.strictEqual(ok2.status, 200);
  assert.deepStrictEqual(ok2.followers, ["f4a0b1c2 via s2"]);
});
check("P20 R1 (c): the scheduler extra ids ride ONLY on trade_applied - tradeExtraIds is [] for every other category, and trade_proposed / trade_accepted / trade_declined to [from, to, scheduler] stay refused for a party and for the scheduler (no follower added: the send is refused before the follower step)", () => {
  if (!FOL) throw new Error("followers block did not load");
  const G = r1Gate();
  assert.strictEqual(typeof G.tradeExtraIds, "function", "the merged gate block keeps tradeExtraIds (Prompt 19 S3)");
  const followers = FOL.followerIndex([F4_FOLLOWER, R1_SCHED_FOLLOWER], []);
  const row = { from_surgeon_id: "s2", to_surgeon_id: "s3" };
  const types = Array.from(new Set((snSrc.match(/^\s{2}([a-z_]+):\s+\{ pref:/gm) || []).map((l) => l.trim().split(":")[0])));
  assert.ok(types.length >= 12 && types.includes("trade_applied") && types.includes("schedule_published"), "the CATEGORIES keys are read from the source: " + types.join(","));
  types.forEach((t) => { if (t !== "trade_applied") assert.deepStrictEqual(G.tradeExtraIds(t, SCHED), [], t + ": no extra ids"); });
  assert.deepStrictEqual(G.tradeExtraIds("trade_applied", SCHED), ["s1"], "trade_applied: the scheduler-linked ids");
  const s2 = { role: "surgeon", personId: "s2" }, s3 = { role: "surgeon", personId: "s3" };
  ["trade_proposed", "trade_accepted", "trade_declined"].forEach((t) => {
    [[s2, "the giver"], [s3, "the receiver"], [sched, "the scheduler"], [admin, "an admin"]].forEach(([who, label]) => {
      const r = r1TradeSend(G, who, t, ["s2", "s3", "s1"], { trade_id: UUID, kind: "give" }, row, SCHED, followers);
      assert.strictEqual(r.status, 403, t + " by " + label + " to [from, to, scheduler] must be refused");
      assert.strictEqual(r.followers, undefined, t + " by " + label + ": refused before any follower is added");
      const plain = r1TradeSend(G, who, t, ["s2", "s3"], { trade_id: UUID, kind: "give" }, row, SCHED, followers);
      assert.strictEqual(plain.status, 200, t + " by " + label + " to exactly the two parties passes - " + plain.error);
      assert.deepStrictEqual(plain.followers, ["f4a0b1c2 via s2"], t + " by " + label + ": the follower of s2 is added, s1's is not");
    });
  });
});

check("P20 R1: edge-functions/README.md section 3 - the Prompt 19 v7 record stays as deployed (2026-09-25 05:36:23 UTC, v6 -> v7) and the Followers record is v8 on base v7 (daily-reminder v5 -> v6), DEPLOYED 2026-09-27 00:46 UTC by the 24-hour gate (401s, cmp-identical re-downloads), with Faraz's 9/25 decisions (publish mail yes, the self-insert pin kept, follows cleared on a role change) and the one rollout", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i19 = s3.indexOf("### Deploy record - Prompt 19 S3"), i20 = s3.indexOf("### Deploy record - Prompt 20 F3");
  assert.ok(i19 > 0 && i20 > i19, "both records, Prompt 19 first");
  const rec19 = s3.slice(i19, i20), rec20 = s3.slice(i20, s3.indexOf("\n### ", i20 + 10));
  assert.ok(/\| 2026-09-25 05:36:23 \| `send-notification` \| v6 -> v7 \(deployed 2026-09-25 05:36:23 UTC/.test(rec19), "the v7 deploy row, as recorded");
  assert.ok(/\| 2026-09-27 00:46:04 \| `send-notification` \| v7 -> v8 \(deployed 2026-09-27 00:46:04 UTC; live v7 backed up first; the re-download `cmp`-identical to [^\n|]*; observed 00:46 UTC: an unauthenticated POST -> 401\) \|/.test(rec20), "send-notification: v7 -> v8, deployed 2026-09-27 00:46:04 UTC (backup first, cmp-identical re-download, 401)");
  assert.ok(!/current \(v6/.test(rec20), "no v6 base left");
  assert.ok(/\| 2026-09-27 00:46:09 \| `daily-reminder` \| v5 -> v6 \(deployed 2026-09-27 00:46:09 UTC; live v5 backed up first; the re-download `cmp`-identical to [^\n|]*; observed 00:46 UTC: an unauthenticated POST -> 401\) \|/.test(rec20), "daily-reminder: v5 -> v6, deployed 2026-09-27 00:46:09 UTC (backup first, cmp-identical re-download, 401)");
  assert.ok(!/PENDING, nothing deployed/.test(rec20) && /deployed 2026-09-27 00:46 UTC by the orchestrator/.test(rec20), "the record's heading says it is deployed");
  assert.ok(/followers_added` names only followers of `<from>` \/ `<to>`/.test(rec20), "the v8 proof keeps the give's trade_applied path");
  const dec = rec20.slice(rec20.indexOf("Decisions (Faraz 9/25)"));
  assert.ok(rec20.indexOf("Decisions (Faraz 9/25)") > 0, "the decisions paragraph");
  assert.ok(/publish e-mail/.test(dec) && /`user_profiles_self_insert` `follows = '\[\]'`/.test(dec) && /keeps clearing `follows`/.test(dec) && /ONE rollout/.test(dec), "publish mail, the pin, the role-change clear, one rollout");
  const gateRow = readme.split("\n").find((l) => /^\| send-notification \| OFF \|/.test(l)) || "";
  assert.ok(/Prompt 19 S3 \(v7, deployed 2026-09-25 05:36 UTC\)/.test(gateRow) && /A follower \(Prompt 20 F3, v8, deployed 2026-09-27 00:46 UTC/.test(gateRow), "the gate row carries both, v7 and the follower sentence's v8 deployed");
  assert.ok(!/decision needed/i.test(readme), "no 'decision needed' left");
});

/* =====================================================================
   Prompt 26 (Faraz 9/30) - the heads-up before a freeze: vacations in, painting optional. WORDING, AUDIENCE AND LABELS
   ONLY - the offer statuses (otmStatus / SQL offer_status()) and the timeline maths are unchanged. daily-reminder mode
   "offers" carries the pure pieces in ONE plain-JS block between '// @offersMail-start' and '// @offersMail-end'
   (extracted, evaluated with new Function and run here, the Prompt 13 technique), next to the '@offerTimeline-mirror'
   block it reads its roll call from:
     - the words: surgeon (first / middle / last call) and coordinator texts, exactly as Faraz worded them;
     - the audience: EVERY pool surgeon whatever his offer status (submitted, rules_only, not_started), the coordinators
       on the FIRST (largest-offset) reminder only; a switch off -> skipped_pref_off; no address -> skipped_no_email;
     - the close summary: painted days / added vacations / following their rules - nobody "never answered";
     - never an address in a response row (keys are roster ids and "coordinator-<id8>").
   p26DryRunRemind replays runOffers' reminder branch (dryRun) through both blocks; the source pins in the checks keep
   the replay honest (each replayed line is the runner's own).
   ===================================================================== */
const OFM_START = "// @offersMail-start", OFM_END = "// @offersMail-end";
function offersMailBlock() {
  const i = drSrc.search(/^\/\/ @offersMail-start[ \t]*$/m), j = drSrc.search(/^\/\/ @offersMail-end[ \t]*$/m);
  assert.ok(i >= 0, "daily-reminder carries the marker " + OFM_START + " on a line of its own");
  assert.ok(j > i, "daily-reminder carries the marker " + OFM_END + " on a line of its own, after the start marker");
  return drSrc.slice(i + OFM_START.length, j);
}
let OFM = null, OTM = null;
const P26_NAMES = { s1: "Khan", s2: "Burchett", s3: "Acton", s4: "Philip", s5: "Fierce", s6: "Sarkar" };
const P26_ROSTER = Object.keys(P26_NAMES).map((id) => ({ id, name: P26_NAMES[id], active: true }));
const P26_PERIOD = { id: "p26-period", label: "Jan 2027 - Jun 2027", start_day: "2027-01-04", end_day: "2027-06-30", offers_close_at: "2026-11-23", publish_by: "2026-12-07", status: "upcoming", rules_only_ids: ["s3"] };
const P26_SEED_RULES = JSON.parse(read("docs/silvis-seed.json")).groupRules.offerPeriods;
// s2 painted three days inside the period (submitted), s3 is rules-only, everyone else has entered nothing (not_started);
// s1's one offered day is OUTSIDE the period (so he is not_started there)
const P26_OFFERS = [
  { person_id: "s2", day: "2027-01-08", role_pref: "primary" }, { person_id: "s2", day: "2027-02-12", role_pref: "any" }, { person_id: "s2", day: "2027-03-19", role_pref: "backup" },
  { person_id: "s1", day: "2026-12-30", role_pref: "primary" },
];
// linked accounts (made-up addresses; this file never leaves the repo): s6 is linked without an address
const P26_LINKED = [
  { person_id: "s1", email: "harness.one@example.org" }, { person_id: "s2", email: "harness.two@example.org" }, { person_id: "s3", email: "harness.three@example.org" },
  { person_id: "s4", email: "harness.four@example.org" }, { person_id: "s5", email: "harness.five@example.org" }, { person_id: "s6", email: null },
];
const P26_PREFS = [{ person_id: "s4", profile_id: null, schedule_updates_email: false }];   // s4 turned schedule updates off
// the office: two coordinators with an address (one turned schedule updates off on his OWN row, by profile_id), one
// without; a viewer and a surgeon-role row are never coordinators; a coordinator row naming a roster id is skipped
const P26_COORDS = [
  { id: "c0a1b2c3-coordinator-harness", person_id: null, role: "coordinator", email: "office.one@example.org", display_name: "Office (harness)" },
  { id: "c7d8e9f0-coordinator-off", person_id: null, role: "coordinator", email: "office.two@example.org", display_name: null },
  { id: "ca11ab1e-coordinator-noaddr", person_id: null, role: "coordinator", email: "  ", display_name: null },
  { id: "d1e2f3a4-viewer", person_id: null, role: "viewer", email: "viewer.one@example.org", display_name: null },
  { id: "e5f6a7b8-linked", person_id: "s1", role: "coordinator", email: "linked.one@example.org", display_name: null },
];
const P26_COORD_PREFS = [
  { person_id: null, profile_id: "c7d8e9f0-coordinator-off", schedule_updates_email: false },
  { person_id: "s1", profile_id: null, schedule_updates_email: false },   // a surgeon's row never stands in for a coordinator
];
// runOffers' reminder branch, replayed in dryRun (the lines are the runner's own - pinned in the source check below)
function p26DryRunRemind(period, today, rules, roster, offers, linked, prefRows, cProfiles, cPrefRows) {
  const poolIds = OTM.otmPoolIds(roster, period);   // gap 6 (v14): the period's own pool, as runOffers reads it
  const plan = OTM.otmCronPlan(period, today, rules);
  if (!plan || plan.action !== "remind") return { plan, entry: null, composed: [] };
  const t = OTM.otmTimeline(period, rules);
  const remindDays = t.remind_on.map((d) => OTM.otmDaysBetween(d, t.offers_close_at)).sort((a, b) => b - a);
  const prefsById = {};
  for (const p of prefRows) if (p && p.person_id) prefsById[String(p.person_id)] = p;
  const emailById = {};
  for (const row of linked) {
    const pid = String(row.person_id);
    const email = typeof row.email === "string" && row.email.trim() ? row.email.trim() : null;
    if (!(pid in emailById) || (!emailById[pid] && email)) emailById[pid] = email;
  }
  const optedOut = (pid) => !!(pid && prefsById[pid] && prefsById[pid].schedule_updates_email === false);
  const coordinators = OFM.offersCoordinators(cProfiles, cPrefRows);
  const roll = OTM.otmRollcall(period, offers, poolIds);
  const recipients = [], composed = [];
  const entry = { period: period.label, id: period.id, action: plan.action, reason: plan.reason, days_to_close: plan.days_to_close, offers_close_at: plan.offers_close_at, rollcall: roll, recipients };
  const kind = OFM.offersReminderKind(plan.days_to_close, remindDays);
  entry.reminder = kind;
  const headsUp = OFM.offersHeadsUpPlan(poolIds, emailById, (pid) => optedOut(pid), coordinators, kind);
  for (const e of headsUp) {
    if (e.status === "skipped_pref_off") { recipients.push({ person_id: e.key, status: "skipped_pref_off" }); continue; }
    if (e.status === "skipped_no_email") { recipients.push({ person_id: e.key, status: "skipped_no_email" }); continue; }
    const words = OFM.offersHeadsUpText(e.audience, kind, { label: period.label, offers_close_at: t.offers_close_at, days_to_close: plan.days_to_close });
    if (!words) continue;
    composed.push({ key: e.key, audience: e.audience, subject: words.subject, text: words.text });
    recipients.push({ person_id: e.key, status: "dry_run_composed" });   // dryRun: composed, never sent
  }
  return { plan, kind, roll, entry, composed, remindDays };
}
const P26_FORBIDDEN = /missing|never answered|not[ _]started|rules[ _]only|go by my rules|freeze on|offers? (reminder|closed)/i;
const P26_BODY = "Before Mon 11/23, enter your vacations for Jan 2027 - Jun 2027 in the app. If there are days you'd like to work, or can't, paint them too. Otherwise there is nothing to do - the schedule follows your rules.";
const P26_SUBJECT = "Silvis call - the Jan 2027 - Jun 2027 schedule is built from your rules on Mon 11/23";

check("P26: daily-reminder carries ONE plain-JS '@offersMail' block (beside the unchanged '@offerTimeline-mirror' block) defining offersReminderKind, offersCoordinators, offersHeadsUpPlan, offersHeadsUpText, offersVacationRanges, offersCloseSummary, offersClosedText and ofmDayLabel; it evaluates on its own", () => {
  const block = offersMailBlock();
  plainJs(block, "daily-reminder @offersMail");
  assert.strictEqual((drSrc.match(/^\/\/ @offersMail-start[ \t]*$/gm) || []).length, 1, "one block");
  OFM = new Function(block + "\nreturn { offersReminderKind, offersCoordinators, offersHeadsUpPlan, offersHeadsUpText, offersVacationRanges, offersCloseSummary, offersClosedText, offersClosedLine, ofmDayLabel };")(); // + Prompt 38's offersClosedLine
  Object.keys(OFM).forEach((k) => assert.strictEqual(typeof OFM[k], "function", k + " is a function"));
  OTM = new Function(blockOf(drSrc, "daily-reminder", "offerTimeline") + "\nreturn { otmPoolIds, otmCronPlan, otmTimeline, otmRollcall, otmDaysBetween };")();
  assert.ok(drSrc.indexOf("// @offersMail-start") > drSrc.indexOf("// @offerTimeline-mirror-end"), "the words block sits after the mirror block (the mirror is untouched)");
  assert.strictEqual(OFM.ofmDayLabel("2026-11-23"), "Mon 11/23");
  assert.strictEqual(OFM.ofmDayLabel("2027-06-30"), "Wed 6/30");
  assert.deepStrictEqual(P26_SEED_RULES.remindDaysBeforeClose, [14, 3], "the seed's reminders are [14, 3] (the live rule since 9/30)");
});

check("P26 words: the surgeon heads-up - subject 'Silvis call - the <period> schedule is built from your rules on <freeze>' and Faraz's three sentences (vacations, optional painting, nothing else to do); a middle reminder (a 3-offset list) reads the same; ASCII only; none of the retired words", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const p = { label: "Jan 2027 - Jun 2027", offers_close_at: "2026-11-23", days_to_close: 14 };
  const first = OFM.offersHeadsUpText("surgeon", "first", p);
  assert.deepStrictEqual(first, { subject: P26_SUBJECT, text: P26_BODY });
  assert.deepStrictEqual(OFM.offersHeadsUpText("surgeon", "middle", p), first, "a middle reminder is the full text again");
  [first.subject, first.text].forEach((s) => {
    assert.ok(!/[^\x00-\x7F]/.test(s), "ASCII only: " + s);
    assert.ok(!P26_FORBIDDEN.test(s), "no retired word: " + s);
  });
});

check("P26 words: the LAST CALL says the same in ONE line with the days left - subject 'Silvis call - 3 days left: the <period> schedule is built from your rules on <freeze>', one sentence; '1 day left' in the singular", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const last = OFM.offersHeadsUpText("surgeon", "last", { label: "Jan 2027 - Jun 2027", offers_close_at: "2026-11-23", days_to_close: 3 });
  assert.strictEqual(last.subject, "Silvis call - 3 days left: the Jan 2027 - Jun 2027 schedule is built from your rules on Mon 11/23");
  assert.strictEqual(last.text, "3 days left: enter your vacations for Jan 2027 - Jun 2027 in the app before Mon 11/23 (and paint any days you'd like to work, or can't) - otherwise the schedule follows your rules.");
  assert.ok(!/\n/.test(last.text) && (last.text.match(/[.!?](\s|$)/g) || []).length === 1 && /\.$/.test(last.text), "one line, one sentence");
  assert.ok(/vacations/.test(last.text) && /paint/.test(last.text) && /follows your rules/.test(last.text), "the same three points");
  const one = OFM.offersHeadsUpText("surgeon", "last", { label: "Jan 2027 - Jun 2027", offers_close_at: "2026-11-23", days_to_close: 1 });
  assert.ok(one.subject.indexOf("Silvis call - 1 day left: ") === 0 && one.text.indexOf("1 day left: ") === 0, "singular: " + one.subject);
  assert.ok(!P26_FORBIDDEN.test(last.subject + " " + last.text), "no retired word");
});

check("P26 words: the coordinator version (first reminder only) - the surgeons enter their vacations, the office enters one under Time off when asked, painting is optional, the schedule follows each surgeon's rules; null on any later reminder", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const p = { label: "Jan 2027 - Jun 2027", offers_close_at: "2026-11-23", days_to_close: 14 };
  assert.deepStrictEqual(OFM.offersHeadsUpText("coordinator", "first", p), {
    subject: "Silvis call - the Jan 2027 - Jun 2027 schedule is built from the surgeons' rules on Mon 11/23",
    text: "Before Mon 11/23, the surgeons enter their vacations for Jan 2027 - Jun 2027 in the app; when one asks you, enter it for them under Time off. Painting days is optional - the schedule follows each surgeon's rules.",
  });
  assert.strictEqual(OFM.offersHeadsUpText("coordinator", "middle", p), null, "no coordinator copy on a middle reminder");
  assert.strictEqual(OFM.offersHeadsUpText("coordinator", "last", p), null, "no coordinator copy on the last call");
});

check("P26 offersReminderKind: the largest offset is 'first', the smallest of 2+ is 'last', anything between 'middle'; a single offset has no last call; a 0 offset (the close day - the close wins) and duplicates do not count; tied to the real timeline: the seed's [14, 3] on Jan - Jun 2027 -> 11/9 first, 11/20 last", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const K = OFM.offersReminderKind;
  assert.deepStrictEqual([K(14, [14, 3]), K(3, [14, 3])], ["first", "last"]);
  assert.deepStrictEqual([K(42, [42, 14, 3]), K(14, [42, 14, 3]), K(3, [42, 14, 3])], ["first", "middle", "last"]);
  assert.strictEqual(K(14, [14]), "first", "a single offset: the one reminder is the first (the coordinators get it) - no last call");
  assert.strictEqual(K(14, [14, 14]), "first", "duplicates are one offset - no last call");
  assert.deepStrictEqual([K(14, [14, 3, 0]), K(3, [14, 3, 0])], ["first", "last"], "a 0-day offset never fires (close day), so 3 is the last call");
  assert.deepStrictEqual([K(7, [7, 0])], ["first"], "[7, 0]: 7 is the only reminder that fires - no last call");
  const t = OTM.otmTimeline(P26_PERIOD, P26_SEED_RULES);
  const remindDays = t.remind_on.map((d) => OTM.otmDaysBetween(d, t.offers_close_at)).sort((a, b) => b - a);
  assert.deepStrictEqual(remindDays, [14, 3]);
  const on = (d) => { const pl = OTM.otmCronPlan(P26_PERIOD, d, P26_SEED_RULES); return pl.action === "remind" ? K(pl.days_to_close, remindDays) : pl.action; };
  assert.deepStrictEqual([on("2026-11-09"), on("2026-11-20"), on("2026-11-23"), on("2026-10-12")], ["first", "last", "close", "none"]);
});

check("P26 audience (first reminder, 11/9): EVERY pool surgeon is mailed whatever his offer status - s2 submitted, s3 rules_only, s1 / s5 not_started all 'dry_run_composed' with the surgeon text; s4 (switch off) skipped_pref_off; s6 (no address) skipped_no_email; the coordinators ride along - one composed with the coordinator text, the one whose OWN row is off skipped_pref_off, the one without an address skipped_no_email; a viewer and a linked row are never coordinators", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const r = p26DryRunRemind(P26_PERIOD, "2026-11-09", P26_SEED_RULES, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.strictEqual(r.kind, "first");
  const status = {}; r.roll.forEach((x) => { status[x.id] = x.status; });
  assert.deepStrictEqual(status, { s1: "not_started", s2: "submitted", s3: "rules_only", s4: "not_started", s5: "not_started", s6: "not_started" }, "the offer statuses are what they were (otmStatus unchanged)");
  assert.deepStrictEqual(r.entry.recipients, [
    { person_id: "s1", status: "dry_run_composed" }, { person_id: "s2", status: "dry_run_composed" }, { person_id: "s3", status: "dry_run_composed" },
    { person_id: "s4", status: "skipped_pref_off" }, { person_id: "s5", status: "dry_run_composed" }, { person_id: "s6", status: "skipped_no_email" },
    { person_id: "coordinator-c0a1b2c3", status: "dry_run_composed" }, { person_id: "coordinator-c7d8e9f0", status: "skipped_pref_off" }, { person_id: "coordinator-ca11ab1e", status: "skipped_no_email" },
  ]);
  ["submitted", "rules_only", "not_started"].forEach((st) => {
    const ids = r.roll.filter((x) => x.status === st).map((x) => x.id);
    assert.ok(ids.some((id) => r.composed.some((c) => c.key === id)), "a " + st + " surgeon is mailed");
  });
  r.composed.filter((c) => c.audience === "surgeon").forEach((c) => assert.deepStrictEqual([c.subject, c.text], [P26_SUBJECT, P26_BODY], c.key + " gets the surgeon heads-up"));
  const office = r.composed.filter((c) => c.audience === "coordinator");
  assert.strictEqual(office.length, 1, "one coordinator copy composed");
  assert.ok(/the surgeons enter their vacations/.test(office[0].text) && /under Time off/.test(office[0].text), "the coordinator text");
  assert.strictEqual(r.entry.reminder, "first");
});

check("P26 audience (last call 11/20, and a middle reminder): the same pool surgeons whatever their status, the one-line text; NO coordinator - the office gets the first reminder only; with a single offset [14] the 11/9 reminder carries the coordinators and 11/20 sends nothing", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const last = p26DryRunRemind(P26_PERIOD, "2026-11-20", P26_SEED_RULES, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.strictEqual(last.kind, "last");
  assert.deepStrictEqual(last.entry.recipients.map((x) => x.person_id + " " + x.status), ["s1 dry_run_composed", "s2 dry_run_composed", "s3 dry_run_composed", "s4 skipped_pref_off", "s5 dry_run_composed", "s6 skipped_no_email"], "surgeons only, every status");
  last.composed.forEach((c) => assert.strictEqual(c.subject, "Silvis call - 3 days left: the Jan 2027 - Jun 2027 schedule is built from your rules on Mon 11/23", c.key));
  const R3 = Object.assign({}, P26_SEED_RULES, { remindDaysBeforeClose: [42, 14, 3] });
  const first3 = p26DryRunRemind(P26_PERIOD, "2026-10-12", R3, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  const mid = p26DryRunRemind(P26_PERIOD, "2026-11-09", R3, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.deepStrictEqual([first3.kind, mid.kind], ["first", "middle"]);
  assert.ok(first3.entry.recipients.some((x) => /^coordinator-/.test(x.person_id)) && !mid.entry.recipients.some((x) => /^coordinator-/.test(x.person_id)), "[42, 14, 3]: the coordinators on 10/12 (the largest) only");
  mid.composed.forEach((c) => assert.deepStrictEqual([c.subject, c.text], [P26_SUBJECT, P26_BODY], "a middle reminder is the full surgeon text"));
  const R1 = Object.assign({}, P26_SEED_RULES, { remindDaysBeforeClose: [14] });
  const only = p26DryRunRemind(P26_PERIOD, "2026-11-09", R1, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.ok(only.kind === "first" && only.entry.recipients.some((x) => x.person_id === "coordinator-c0a1b2c3" && x.status === "dry_run_composed"), "a single offset: the coordinators ride that one reminder");
  only.composed.filter((c) => c.audience === "surgeon").forEach((c) => assert.strictEqual(c.subject, P26_SUBJECT, "a single offset has no last call - the full text"));
  assert.strictEqual(p26DryRunRemind(P26_PERIOD, "2026-11-20", R1, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS).entry, null, "[14]: nothing on 11/20");
});

check("gap 6 (v14, 12/7): the offers mode reads each period's OWN pool - a surgeon whose call dates leave the whole period (Dr. Fierce, activeTo 2026-12-31, for a 2027 period) gets no heads-up and is not on its roll call; one whose last day falls inside it keeps both; runOffers computes poolIds inside its period loop from otmPoolIds(blob.roster, period), never once for every period; a roster without call dates is the v13 picture", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const ended = P26_ROSTER.map((r) => (r.id === "s5" ? Object.assign({}, r, { activeTo: "2026-12-31" }) : r.id === "s3" ? Object.assign({}, r, { activeTo: "2027-01-04" }) : r));
  const r = p26DryRunRemind(P26_PERIOD, "2026-11-09", P26_SEED_RULES, ended, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.deepStrictEqual(r.roll.map((x) => x.id), ["s1", "s2", "s3", "s4", "s6"], "s5 is not on the 2027 period's roll call; s3 (last day 1/4, its first day) is");
  assert.ok(!r.entry.recipients.some((x) => x.person_id === "s5") && r.entry.recipients.some((x) => x.person_id === "s3"), "s5 gets no heads-up for it; s3 does");
  const plain = p26DryRunRemind(P26_PERIOD, "2026-11-09", P26_SEED_RULES, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS);
  assert.deepStrictEqual(plain.roll.map((x) => x.id), ["s1", "s2", "s3", "s4", "s5", "s6"], "a roster without call dates: the whole pool, as in v13");
  const i = drSrc.indexOf("async function runOffers("), j = drSrc.indexOf("\n// ------", i);
  const run = drSrc.slice(i, j);
  const loopAt = run.indexOf("  for (const { period, plan } of due) {\n    const t = otmTimeline(period, blob.rules);\n");
  const poolAt = run.indexOf("    const poolIds: string[] = otmPoolIds(blob.roster, period);\n");
  assert.ok(loopAt > 0 && poolAt > loopAt && poolAt < run.indexOf("const roll = otmRollcall(period, Array.isArray(offers) ? offers : [], poolIds);"), "the pool is the period's, computed at the top of its loop, before the roll call");
  assert.strictEqual(run.split("otmPoolIds(").length - 1, 1, "runOffers computes the pool once per period - no pool for every period");
  assert.strictEqual(drSrc.split("otmPoolIds(blob.roster)").length - 1, 0, "no call without the period is left");
});

check("P26 offersCoordinators / offersHeadsUpPlan edge cases: a coordinator's prefs row is the one keyed by HIS profile_id (a missing row -> on); a surgeon's person_id row never decides for him; a duplicate pool id is mailed once; a pool id with no linked account is skipped_no_email; an empty office adds nobody", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const c = OFM.offersCoordinators(P26_COORDS, P26_COORD_PREFS);
  assert.deepStrictEqual(c.map((x) => [x.key, x.opted_out, !!x.email, x.name]), [["coordinator-c0a1b2c3", false, true, "Office (harness)"], ["coordinator-c7d8e9f0", true, true, null], ["coordinator-ca11ab1e", false, false, null]]);
  assert.deepStrictEqual(OFM.offersCoordinators(null, null), []);
  const plan = OFM.offersHeadsUpPlan(["s1", "s1", "s7"], { s1: "harness.one@example.org" }, () => false, [], "first");
  assert.deepStrictEqual(plan.map((e) => [e.key, e.audience, e.status]), [["s1", "surgeon", "due"], ["s7", "surgeon", "skipped_no_email"]]);
  assert.deepStrictEqual(OFM.offersHeadsUpPlan(["s1"], { s1: "harness.one@example.org" }, (pid) => pid === "s1", c, "last").map((e) => e.status), ["skipped_pref_off"], "the surgeon's own switch; no coordinator on the last call");
});

check("P26 runOffers source pins: the reminder branch is the replay's - remindDays from the timeline, offersReminderKind, offersHeadsUpPlan over the WHOLE pool with optedOut (no status filter), the skip lines before the dryRun branch and the dryRun branch before the real send, rows keyed by e.key; the coordinators read once (role coordinator, unlinked; prefs select=*) only when a reminder is due, a failed read answered as coordinators_error (addresses redacted) without costing the surgeons their mail", () => {
  const i = drSrc.indexOf("async function runOffers("), j = drSrc.indexOf("\n// ------", i);
  const r = drSrc.slice(i, j);
  [
    // review 9/30: the replay's own bookkeeping lines are pinned on the runner too (a mutation of the runner's prefsById /
    // emailById lines - e.g. dropping a surgeon's opt-out - used to pass both suites unnoticed)
    'rest("notification_preferences?select=person_id,schedule_updates_email"),',
    "const prefsById: Record<string, any> = {};",
    "for (const p of (Array.isArray(prefRows) ? prefRows : [])) if (p?.person_id) prefsById[String(p.person_id)] = p;",
    "const emailById: Record<string, string | null> = {};",
    "for (const row of (Array.isArray(profiles) ? profiles : [])) {",
    "const email = typeof row.email === \"string\" && row.email.trim() ? row.email.trim() : null;",
    "if (!(pid in emailById) || (!emailById[pid] && email)) emailById[pid] = email;",
    "if (!words) continue;",
    "const remindDays: number[] = t.remind_on.map((d: string) => otmDaysBetween(d, t.offers_close_at)).sort((a: number, b: number) => b - a);",
    "const optedOut = (pid: string | null) => !!(pid && prefsById[pid] && prefsById[pid].schedule_updates_email === false);",
    "const kind = offersReminderKind(plan.days_to_close, remindDays);",
    "entry.reminder = kind;",
    "if (kind === \"first\" && coordError) entry.coordinators_error = coordError;",
    "const headsUp = offersHeadsUpPlan(poolIds, emailById, (pid: string) => optedOut(pid), coordinators, kind);",
    "coordinators = offersCoordinators(cProfiles, cPrefRows);",
    'rest("user_profiles?select=id,person_id,email,display_name,role&role=eq.coordinator&person_id=is.null")',
    'rest("notification_preferences?select=*")',
    'if (due.some((x) => x.plan.action === "remind")) {',
    "coordError = redactAddresses(e instanceof Error ? e.message : String(e));",
  ].forEach((l) => assert.ok(r.includes(l), "runOffers still reads: " + l));
  const loop = r.slice(r.indexOf("for (const e of headsUp) {"), r.indexOf("continue;\n    }", r.indexOf("for (const e of headsUp) {")));
  const iSkipPref = loop.indexOf('if (e.status === "skipped_pref_off") { prefOff++; recipients.push({ person_id: e.key, status: "skipped_pref_off" }); continue; }');
  const iSkipMail = loop.indexOf('if (e.status === "skipped_no_email") { noEmail++; recipients.push({ person_id: e.key, status: "skipped_no_email" }); continue; }');
  const iWords = loop.indexOf("const words = offersHeadsUpText(e.audience, kind, { label: period.label, offers_close_at: t.offers_close_at, days_to_close: plan.days_to_close });");
  const iDry = loop.indexOf('if (dryRun) { recipients.push({ person_id: e.key, status: "dry_run_composed" }); continue; }');
  const iSend = loop.indexOf("const r = await sendEmail(e.email, subject, html, `mode=offers reminder period=${period.id} to=${e.key}`);");
  assert.ok(iSkipPref > 0 && iSkipMail > iSkipPref && iWords > iSkipMail && iDry > iWords && iSend > iDry, "skip -> words -> dryRun -> send, in that order: " + [iSkipPref, iSkipMail, iWords, iDry, iSend].join(","));
  assert.ok(!/status === "not_started"/.test(r), "no not_started filter anywhere in the runner");
  // every response row the reminder pushes is keyed by e.key (a roster id or coordinator-<id8>) - never the address
  (loop.match(/recipients\.push\(\{[^}]*\}\)/g) || []).forEach((p) => assert.ok(/person_id: e\.key/.test(p) && !/\bemail\b/.test(p), "keyed by e.key, no address: " + p));
  assert.ok(r.indexOf("coordinators_error") > 0 && !/coordinators_error = [^;]*\.email/.test(r), "the coordinator error carries no address");
});

check("P26 close summary: offersVacationRanges clips the pool's time_off rows to the period and merges overlapping / touching ranges (outside rows, a non-pool id and junk ignored); offersCloseSummary lists painted days (submitted, with the count), added vacations (one surgeon may be in both) and everyone else as following their rules", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const vacRows = [
    { person_id: "s1", start_date: "2026-12-28", end_date: "2027-01-08" },   // straddles the start -> 1/4-1/8
    { person_id: "s1", start_date: "2027-01-09", end_date: "2027-01-12" },   // touches it -> merged 1/4-1/12
    { person_id: "s5", start_date: "2027-03-03", end_date: "2027-03-10" },
    { person_id: "s5", start_date: "2027-03-01", end_date: "2027-03-05" },   // overlaps (out of order) -> 3/1-3/10
    { person_id: "s5", start_date: "2027-06-29", end_date: "2027-07-03" },   // straddles the end -> 6/29-6/30
    { person_id: "s6", start_date: "2027-02-14", end_date: "2027-02-14" },   // one day -> 2/14
    { person_id: "s4", start_date: "2027-07-05", end_date: "2027-07-09" },   // after the period
    { person_id: "s9", start_date: "2027-02-01", end_date: "2027-02-05" },   // not in the pool
    { person_id: "s3", start_date: "junk", end_date: "2027-02-05" }, null,
  ];
  const pool = OTM.otmPoolIds(P26_ROSTER);
  const vac = OFM.offersVacationRanges(vacRows, P26_PERIOD.start_day, P26_PERIOD.end_day, pool);
  assert.deepStrictEqual(vac, {
    s1: [{ start: "2027-01-04", end: "2027-01-12" }],
    s5: [{ start: "2027-03-01", end: "2027-03-10" }, { start: "2027-06-29", end: "2027-06-30" }],
    s6: [{ start: "2027-02-14", end: "2027-02-14" }],
  });
  const offers = P26_OFFERS.concat([{ person_id: "s1", day: "2027-04-02", role_pref: "any" }, { person_id: "s1", day: "2027-04-09", role_pref: "any" }]);
  const roll = OTM.otmRollcall(P26_PERIOD, offers, pool);
  const s = OFM.offersCloseSummary(roll, vac);
  assert.deepStrictEqual(s, {
    painted: [{ id: "s1", offered: 2 }, { id: "s2", offered: 3 }],
    vacations: [{ id: "s1", ranges: ["1/4-1/12"] }, { id: "s5", ranges: ["3/1-3/10", "6/29-6/30"] }, { id: "s6", ranges: ["2/14"] }],
    following: ["s3", "s4"],
  }, "s1 painted AND added a vacation; s3 (rules-only) and s4 (nothing entered) follow their rules");
  assert.deepStrictEqual(OFM.offersCloseSummary(OTM.otmRollcall(P26_PERIOD, [], pool), {}).following, pool, "nothing entered by anyone -> everyone follows their rules");
  assert.deepStrictEqual(OFM.offersVacationRanges(vacRows, "2027-06-30", "2027-01-04", pool), {}, "a period without usable bounds -> nothing");
});

check("P26 close summary words: subject 'Silvis call - <period> frozen <freeze>: N painted days, M added vacations, K following their rules'; sections 'Painted days' (name - N days), 'Added vacations' (name - M/D-M/D ranges), 'Following their rules' (names); nobody is 'missing', 'never answered' or 'not started'", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const s = { painted: [{ id: "s1", offered: 2 }, { id: "s2", offered: 1 }], vacations: [{ id: "s1", ranges: ["1/4-1/12"] }, { id: "s5", ranges: ["3/1-3/10", "6/29-6/30"] }, { id: "s6", ranges: ["2/14"] }], following: ["s3", "s4"] };
  const w = OFM.offersClosedText(P26_PERIOD, s, (id) => P26_NAMES[id] || id);
  // pin moved deliberately 9/30 (review of Prompt 26): the counts are SURGEONS - the subject says so (it read "1 painted days")
  assert.strictEqual(w.subject, "Silvis call - Jan 2027 - Jun 2027 frozen Mon 11/23: 2 surgeons painted days, 3 added vacations, 2 following their rules");
  assert.strictEqual(w.lead, "Jan 2027 - Jun 2027 (Mon 1/4 to Wed 6/30) froze on Mon 11/23");
  assert.deepStrictEqual(w.sections, [
    { heading: "Painted days", items: ["Khan - 2 days", "Burchett - 1 day"] },
    { heading: "Added vacations", items: ["Khan - 1/4-1/12", "Fierce - 3/1-3/10, 6/29-6/30", "Sarkar - 2/14"] },
    { heading: "Following their rules", items: ["Acton", "Philip"] },
  ]);
  const all = [w.subject, w.lead, w.tail].concat(w.sections.map((x) => x.heading + " " + x.items.join(" "))).join(" | ");
  assert.ok(!P26_FORBIDDEN.test(all), "no retired word in the roll call: " + all);
  assert.ok(/Nothing was generated or published/.test(w.tail), "the close still says nothing was generated or published");
  const empty = OFM.offersClosedText(P26_PERIOD, { painted: [], vacations: [], following: ["s1", "s2"] }, (id) => P26_NAMES[id]);
  assert.strictEqual(empty.subject, "Silvis call - Jan 2027 - Jun 2027 frozen Mon 11/23: 0 surgeons painted days, 0 added vacations, 2 following their rules");
});

// Prompt 38 (Faraz 11/27): v11 wrote the close's roll call into the period.close audit row as an OBJECT summary; the app's
// Activity log rendered it as a React child (minified error #31) and Settings crashed for the scheduler from the 11/23 close.
check("Prompt 38: offersClosedLine(words) - the period.close row's summary is the close e-mail's own words as ONE line of TEXT: offersClosedText's lead, then each section's heading and items ('-' for an empty section, the e-mail's mark); junk in, a string out (never an object's words, never String() of a jsonb value)", () => {
  if (!OFM) throw new Error("@offersMail block did not load");
  const s = { painted: [{ id: "s1", offered: 2 }, { id: "s2", offered: 1 }], vacations: [{ id: "s1", ranges: ["1/4-1/12"] }, { id: "s5", ranges: ["3/1-3/10", "6/29-6/30"] }, { id: "s6", ranges: ["2/14"] }], following: ["s3", "s4"] };
  const w = OFM.offersClosedText(P26_PERIOD, s, (id) => P26_NAMES[id] || id);
  assert.strictEqual(OFM.offersClosedLine(w), "Jan 2027 - Jun 2027 (Mon 1/4 to Wed 6/30) froze on Mon 11/23. Painted days: Khan - 2 days; Burchett - 1 day. Added vacations: Khan - 1/4-1/12; Fierce - 3/1-3/10, 6/29-6/30; Sarkar - 2/14. Following their rules: Acton; Philip.");
  const empty = OFM.offersClosedText(P26_PERIOD, { painted: [], vacations: [], following: ["s1", "s2"] }, (id) => P26_NAMES[id]);
  assert.strictEqual(OFM.offersClosedLine(empty), "Jan 2027 - Jun 2027 (Mon 1/4 to Wed 6/30) froze on Mon 11/23. Painted days: -. Added vacations: -. Following their rules: Khan; Burchett.", "an empty section reads '-'");
  const BAD = () => JSON.parse('{"toString":"x"}'); // String() of it throws
  [null, undefined, 5, "x", [], {}, { lead: BAD(), sections: BAD() }, { lead: "L", sections: [null, { heading: BAD(), items: [BAD(), 7, "ok"] }, { heading: "H", items: "nope" }] }].forEach((v, i) => {
    let line;
    assert.doesNotThrow(() => { line = OFM.offersClosedLine(v); }, "input " + i + " must not throw");
    assert.ok(typeof line === "string" && !line.includes("[object Object]"), "input " + i + " -> text: " + line);
  });
  assert.strictEqual(OFM.offersClosedLine({ lead: "L", sections: [null, { heading: BAD(), items: [BAD(), 7, "ok"] }, { heading: "H", items: "nope" }] }), "L. : -. : 7; ok. H: -.", "text and finite numbers are printed (a roster name that is a number reads as the e-mail prints it - review 2, 11/28); an object never");
  assert.strictEqual(OFM.offersClosedLine({ lead: 12, sections: [{ heading: 3, items: [NaN, Infinity, true, null, [], 0, "a"] }] }), "12. 3: 0; a.", "NaN / Infinity / booleans / null / arrays are left out; 0 is a number");
  assert.strictEqual(OFM.offersClosedLine(null), "Offers closed.", "no words -> a plain line, never empty");
});

check("P26 runOffers close source pins: time_off is read (service role, the period's range, select person_id,start_date,end_date) BEFORE the compare-and-swap, never written; the summary is offersCloseSummary(roll, offersVacationRanges(...)) rendered by buildOffersClosed from offersClosedText; entry.rollcall_summary and the audit detail's rollcall_summary carry roster ids only, entry.summary / the detail's summary is the close e-mail's words as TEXT (Prompt 38); buildOffersClosed has no 'Never answered' / 'Submitted' / 'Go by my rules' section left", () => {
  const i = drSrc.indexOf("async function runOffers("), j = drSrc.indexOf("\n// ------", i);
  const r = drSrc.slice(i, j);
  const iVac = r.indexOf("const vacRows = await rest(`time_off?select=person_id,start_date,end_date&start_date=lte.${t.end_day}&end_date=gte.${t.start_day}&order=start_date.asc`);");
  assert.ok(iVac > 0 && iVac < r.indexOf('method: "PATCH"'), "the time_off read sits before the CAS");
  assert.ok(iVac > r.indexOf('if (plan.action === "remind") {'), "and only on the close path (after the reminder branch's continue)");
  assert.ok(r.includes("const summary = offersCloseSummary(roll, offersVacationRanges(Array.isArray(vacRows) ? vacRows : [], t.start_day, t.end_day, poolIds));"), "summary = painted / vacations / following");
  // pins moved deliberately 11/27 (Prompt 38): the ids ride under rollcall_summary; the summary is TEXT - an object summary in
  // the audit row crashed the app's Activity log (React #31) on the 11/23 close
  assert.ok(r.includes("entry.rollcall_summary = { painted: summary.painted.map((r: any) => r.id), added_vacations: summary.vacations.map((r: any) => r.id), following_rules: summary.following };"), "entry.rollcall_summary = roster ids only");
  assert.ok(r.includes("entry.summary = offersClosedLine(closedWords);") && r.indexOf("entry.summary = offersClosedLine(closedWords);") > r.indexOf("const closedWords = offersClosedText("), "entry.summary = the close e-mail's words in one line, built after the words");
  assert.ok(!/entry\.summary = \{/.test(r) && r.split("entry.summary =").length - 1 === 1, "ONE entry.summary assignment, never an object");
  assert.ok(/detail: \{ period_id: period\.id, label: period\.label, offers_close_at: plan\.offers_close_at, today, rollcall: roll, summary: entry\.summary, rollcall_summary: entry\.rollcall_summary \}/.test(r), "the audit detail: the text summary, and the ids under rollcall_summary");
  assert.ok(r.includes("const closedWords = offersClosedText({ label: period.label, start_day: t.start_day, end_day: t.end_day, offers_close_at: t.offers_close_at }, summary, nameOf);") && r.includes("buildOffersClosed(s.pid ? nameOf(s.pid) : \"scheduler\", closedWords, "), "the close mail is offersClosedText's words");
  const bc = drSrc.slice(drSrc.indexOf("function buildOffersClosed("), drSrc.indexOf("async function runOffers("));
  assert.ok(/words\.sections\.map\(/.test(bc) && /escHtml\(s\.heading\)/.test(bc) && /escHtml\(t\)/.test(bc), "buildOffersClosed renders the sections, escaped");
  assert.ok(!/Never answered|Submitted|Go by my rules|never answered/.test(bc), "no retired section");
});

check("P26 frames: daily-reminder's OFFERS_REMINDER_FRAME / OFFERS_CLOSED_FRAME = send-notification's offers_reminder / offers_closed categories (title, colour, CTA) - 'Schedule Heads-up' / 'Open the app' and 'Period Frozen' / 'Open Periods'; the reminder footer names the effective offsets from the data and says it goes to every pool surgeon; the coordinator footer says first reminder only", () => {
  const frame = (name) => {
    const m = new RegExp("const " + name + " = \\{ title: \"([^\"]+)\", color: \"([^\"]+)\", cta: \"([^\"]+)\" \\};").exec(drSrc);
    assert.ok(m, "daily-reminder defines " + name);
    return { title: m[1], color: m[2], cta: m[3] };
  };
  const cat = (key) => {
    const m = new RegExp(key + ":\\s*\\{ pref: \"schedule_updates_email\", title: \"([^\"]+)\",\\s*color: \"([^\"]+)\", cta: \"([^\"]+)\" \\}").exec(snSrc);
    assert.ok(m, "send-notification defines " + key);
    return { title: m[1], color: m[2], cta: m[3] };
  };
  assert.deepStrictEqual(frame("OFFERS_REMINDER_FRAME"), cat("offers_reminder"));
  assert.deepStrictEqual(frame("OFFERS_CLOSED_FRAME"), cat("offers_closed"));
  assert.deepStrictEqual(cat("offers_reminder"), { title: "Schedule Heads-up", color: "#13294B", cta: "Open the app" });
  assert.deepStrictEqual(cat("offers_closed"), { title: "Period Frozen", color: "#C2410C", cta: "Open Periods" });
  const br = drSrc.slice(drSrc.indexOf("function buildOffersReminder("), drSrc.indexOf("function buildOffersClosed("));
  assert.ok(/p\.remind_days\.join\(" and "\)/.test(br) && /before a period's freeze to every pool surgeon/.test(br), "the surgeon footer: the offsets from the data, every pool surgeon");
  assert.ok(/office coordinators with the first reminder/.test(br), "the coordinator footer: first reminder only");
  assert.ok(/offersFrame\(f\.title, f\.color, name, escHtml\(words\.text\), f\.cta, footer\)/.test(br), "the words are escaped into the frame");
  assert.ok(/\$\{name \? `Hi <strong>\$\{escHtml\(name\)\}<\/strong>,` : "Hi,"\}/.test(drSrc), "a coordinator without a display name reads 'Hi,'");
});

check("P26: no address in any offers response - the replayed dryRun entries (first, last, coordinators) carry roster ids, coordinator-<id8> tags and statuses only (no '@', no full account id); edge-functions/README.md section 3 carries the pending Prompt 26 record, sections 5 / 6 say every pool surgeon (+ the coordinators on the first reminder)", () => {
  if (!OFM || !OTM) throw new Error("blocks did not load");
  const wire = JSON.stringify(["2026-11-09", "2026-11-20"].map((d) => p26DryRunRemind(P26_PERIOD, d, P26_SEED_RULES, P26_ROSTER, P26_OFFERS, P26_LINKED, P26_PREFS, P26_COORDS, P26_COORD_PREFS).entry));
  assert.ok(!/@/.test(wire), "no address: " + wire.slice(0, 200));
  P26_COORDS.forEach((c) => assert.ok(wire.indexOf(c.id) < 0, "no full account id: " + c.id));
  assert.ok(/"coordinator-c0a1b2c3"/.test(wire), "the coordinator tag");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const rec = s3.slice(s3.indexOf("### Deploy record - Prompt 26"), s3.indexOf("\n### ", s3.indexOf("### Deploy record - Prompt 26") + 10));
  // pin moved deliberately 10/1: the record is DEPLOYED (2026-10-01 04:11 UTC, daily-reminder v7 / send-notification v9)
  assert.ok(s3.indexOf("### Deploy record - Prompt 26") > 0 && !/PENDING, nothing deployed/.test(rec) && /deployed 2026-10-01 04:11 UTC by the orchestrator/.test(rec) && /v7 ACTIVE 2026-10-01 04:11:46 UTC/.test(rec) && /v9 ACTIVE 04:11:58 UTC/.test(rec), "the deployed Prompt 26 record");
  assert.ok(/`daily-reminder` \| v6 -> v7/.test(rec) && /`send-notification` \| v8 -> v9/.test(rec), "both functions, from the live versions");
  assert.ok(rec.indexOf("Before <freeze>, enter your vacations for <period> in the app. If there are days you'd like to work, or can't, paint them too. Otherwise there is nothing to do - the schedule follows your rules.") > 0, "the record quotes the body");
  const dr = readme.slice(readme.indexOf("### daily-reminder"), readme.indexOf("## 7."));
  assert.ok(!/to every not_started|the not_started pool members/.test(dr) && /every\s+pool surgeon/.test(dr) && /coordinators/.test(dr), "sections 5 / 6: every pool surgeon (+ coordinators), not the not_started members");
});
check("P26 (merge of the two halves): the cron's FIRST heads-up = helpers.offerHeadsUpWords (the Periods 'Remind' button's subject and body) word for word, and the freeze day reads the same on both sides", () => {
  if (!OFM) throw new Error("the @offersMail block did not load");
  for (const p of [P26_PERIOD, { label: "Nov 2027 - Apr 2028", offers_close_at: "2027-09-20" }, { label: "Jul 2027 - Dec 2027", offers_close_at: "2027-05-20" }]) {
    const cron = OFM.offersHeadsUpText("surgeon", "first", { label: p.label, offers_close_at: p.offers_close_at, days_to_close: 14 });
    const app = H20.offerHeadsUpWords({ label: p.label, closeAt: p.offers_close_at });
    assert.deepStrictEqual([cron.subject, cron.text], [app.subject, app.body], "the same first heads-up for " + p.label);
    assert.strictEqual(OFM.ofmDayLabel(p.offers_close_at), H20.offerFreezeDay(p.offers_close_at), "the same freeze day for " + p.offers_close_at);
  }
});
check("P26 (review 9/30): the freeze roll call's vacations read the same in the cron's close summary (offersVacationRanges) and the app's Periods box / Close now (helpers.offerFreezeRollcall) - clipped to the period, merged where they overlap or touch", () => {
  if (!OFM) throw new Error("the @offersMail block did not load");
  const ids = ["s1", "s2", "s3", "s4"];
  const rows = [
    { person_id: "s1", start_date: "2026-12-28", end_date: "2027-01-08" }, { person_id: "s1", start_date: "2027-01-09", end_date: "2027-01-12" },   // straddles the start; touching
    { person_id: "s2", start_date: "2027-03-01", end_date: "2027-03-10" }, { person_id: "s2", start_date: "2027-03-05", end_date: "2027-03-12" },   // overlapping
    { person_id: "s2", start_date: "2027-06-29", end_date: "2027-07-04" },                                                                          // straddles the end
    { person_id: "s3", start_date: "2027-02-14", end_date: "2027-02-14" },                                                                          // one day
    { person_id: "s4", start_date: "2027-07-01", end_date: "2027-07-09" },                                                                          // outside
  ];
  const cron = OFM.offersVacationRanges(rows, P26_PERIOD.start_day, P26_PERIOD.end_day, ids);
  const app = H20.offerFreezeRollcall(P26_PERIOD, [], rows, ids);
  ids.forEach((id) => assert.deepStrictEqual((app.find((r) => r.id === id) || {}).vacations || [], cron[id] || [], "the same ranges for " + id));
  assert.deepStrictEqual(cron.s1, [{ start: "2027-01-04", end: "2027-01-12" }], "fixture: clipped and merged");
});

/* =====================================================================
   Prompt 30 (Faraz 10/2: "Davenport's look, Silvis's own push") - PHONE PUSH in send-notification. Web Push with VAPID,
   no third-party service. Two plain-JS blocks in send-notification/index.ts, lifted here with new Function:
     '@webPush'  - RFC 8291 message encryption in ONE RFC 8188 aes128gcm record + an RFC 8292 VAPID ES256 token
                   (checked against the RFC 8291 Appendix A vector, a round trip decrypted by an independent receiver
                   written below, and a VAPID token verified with the public key);
     '@pushPlan' - the switch per category, the payload (tab / tag / words), whom (the audience and the followers BEFORE
                   any e-mail flag), the bounded send loop, the response object.
   Then the REAL handler: index.ts with its types stripped by Node's own stripTypeScriptTypes (no Deno on this PC), run
   against a fake fetch that plays GoTrue, PostgREST, Resend and the push services. It proves the channels are
   independent (e-mail off + push on still pushes, and the reverse), the e-mail part of every answer equals the
   pre-Prompt-30 logic re-stated here, 404 / 410 delete the row, the counts, the two routes (GET ?vapid=public,
   POST ?push=test to the caller's own devices without reading a body), and that no endpoint, key or address reaches a
   response or a log line. Fake endpoints keep their token under 24 characters (privacy A6f); every key is generated here.
   ===================================================================== */
const P30_SUBTLE = globalThis.crypto.subtle;
const p30B64u = (bytes) => Buffer.from(bytes).toString("base64url");
const p30Unb64u = (text) => new Uint8Array(Buffer.from(String(text), "base64url"));
const p30Cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; parts.forEach((p) => { out.set(p, at); at += p.length; }); return out; };
const p30Utf8 = (s) => new Uint8Array(Buffer.from(s, "utf8"));
const P30_NUL = new Uint8Array([0]);
// an id that is no literal uuid in this file (privacy A6b reads a bare uuid as a session id): <8 hex>-0000-4000-8000-000000000000
const p30Id = (head) => head + "-0000-4000-" + "8000-" + "0".repeat(12);
const P30_TRADE_ID = p30Id("abcdef12");
const P30_CONTRACT_TABS = ["calendar", "openshifts", "myschedule", "timeoff", "settings", "setup"];
const P30_SW_TAG = /^silvis-[a-z0-9-]{1,60}$/;   // sw.js's tag rule (push-design 3.1)
const p30Fcm = (token) => "https://fcm.googleapis.com/fcm/send/" + token;
function p30Block(tag) {
  const i = snSrc.search(new RegExp("^// @" + tag + "-start[ \\t]*$", "m")), j = snSrc.search(new RegExp("^// @" + tag + "-end[ \\t]*$", "m"));
  assert.ok(i >= 0 && j > i, "send-notification/index.ts carries '// @" + tag + "-start' / '// @" + tag + "-end' on lines of their own");
  assert.strictEqual(snSrc.split("\n").filter((l) => l.trim() === "// @" + tag + "-start").length, 1, "the @" + tag + " block exists once");
  return snSrc.slice(i + ("// @" + tag + "-start").length, j);
}
const P30_WP_API = "{ WP_RS, WP_TTL, wpB64uEncode, wpB64uDecode, wpConcat, wpHkdf, wpEncrypt, wpVapidKey, wpVapidJwt, wpRequest }";
const P30_PP_API = "{ PUSH_TABS, PUSH_PREF_OF, PUSH_ENDPOINT_RE, PUSH_TTL_SECONDS, PUSH_MAX_BODY, PUSH_CONCURRENCY, PUSH_TIMEOUT_MS, PUSH_TITLE, PUSH_TEST_BODY, PUSH_NOT_CONFIGURED, PUSH_NOT_SET_UP, pushPrefOf, pushEnabled, pushEndpointAllowed, pushVapidConfigOk, pushBodyOf, pushTagOf, pushTabOf, pushDayOf, pushPayload, pushTargets, pushOutcome, redactEndpoints, pushDeliver, pushSummary, pushEmpty }";
let WP = null, PP = null;
check("P30: send-notification carries the plain-JS '@webPush' and '@pushPlan' blocks once each, on lines of their own, free of type annotations and of Deno / Node globals (no 'Deno.', 'require(', 'process.'); '@webPush' evaluates ALONE (WebCrypto + TextEncoder / atob / btoa only) and '@pushPlan' with only the '@logRedact' block beside it", () => {
  const wp = p30Block("webPush"), pp = p30Block("pushPlan");
  [[wp, "@webPush"], [pp, "@pushPlan"]].forEach(([b, n]) => {
    plainJs(b, "send-notification " + n);
    assert.ok(!/\bDeno\./.test(b) && !/\brequire\(/.test(b) && !/\bprocess\./.test(b), n + ": no Deno. / require( / process.");
  });
  assert.ok(!/\bfetch\(/.test(wp) && !/\bfetch\(/.test(pp), "neither block fetches - the handler does the I/O");
  WP = new Function(wp + "\nreturn " + P30_WP_API + ";")();
  PP = new Function(blockOf(snSrc, "send-notification", "logRedact") + pp + "\nreturn " + P30_PP_API + ";")();
  Object.keys(WP).concat(Object.keys(PP)).forEach((k) => assert.ok((WP[k] !== undefined) || (PP[k] !== undefined), "defines " + k));
  assert.deepStrictEqual(PP.PUSH_TABS, P30_CONTRACT_TABS, "PUSH_TABS is the contract's whitelist literal (helpers.js and sw.js carry the same - test/push.test.js)");
  assert.strictEqual(PP.PUSH_CONCURRENCY, 6); assert.strictEqual(PP.PUSH_TIMEOUT_MS, 8000); assert.strictEqual(PP.PUSH_MAX_BODY, 180);
  assert.strictEqual(PP.PUSH_TTL_SECONDS, 259200); assert.strictEqual(WP.WP_TTL, String(PP.PUSH_TTL_SECONDS), "the TTL header is the plan's 3 days");
  assert.strictEqual(WP.WP_RS, 4096);
  assert.ok(!/_email/.test(pp), "the push plan never names an e-mail flag");
});
// RFC 8291 Appendix A - PUBLISHED TEST DATA from the RFC (its two private keys are the RFC's example keys, not secrets)
const RFC8291 = {
  plaintext: "When I grow up, I want to be a watermelon",
  as_public: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  as_private: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  ua_public: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  ua_private: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth_secret: "BTBZMqHH6r4Tts7J_aSIgg",
  ecdh_secret: "kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs",
  ikm: "S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg",
  cek: "oIhVW04MRdy2XN9CiKLxTg",
  nonce: "4h_95klXJ5E_qnoN",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
acheck("P30 RFC 8291 Appendix A: wpEncrypt with the vector's sender key and salt reproduces the published body byte for byte; IKM / CEK / NONCE through wpHkdf equal the vector's; the ECDH secret WebCrypto derives from the vector's keys is the vector's", async () => {
  if (!WP) throw new Error("the @webPush block did not load");
  const body = await WP.wpEncrypt(p30Utf8(RFC8291.plaintext), RFC8291.ua_public, RFC8291.auth_secret, { asPublicB64u: RFC8291.as_public, asPrivateB64u: RFC8291.as_private, saltB64u: RFC8291.salt });
  assert.strictEqual(WP.wpB64uEncode(body), RFC8291.body, "the aes128gcm body");
  const ua = p30Unb64u(RFC8291.ua_public), as = p30Unb64u(RFC8291.as_public);
  const uaPriv = await P30_SUBTLE.importKey("jwk", { kty: "EC", crv: "P-256", x: p30B64u(ua.slice(1, 33)), y: p30B64u(ua.slice(33, 65)), d: RFC8291.ua_private }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const asPubKey = await P30_SUBTLE.importKey("raw", as, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await P30_SUBTLE.deriveBits({ name: "ECDH", public: asPubKey }, uaPriv, 256));
  assert.strictEqual(p30B64u(ecdh), RFC8291.ecdh_secret, "the ECDH secret (receiver side)");
  const ikm = await WP.wpHkdf(p30Unb64u(RFC8291.auth_secret), ecdh, p30Cat(p30Utf8("WebPush: info"), P30_NUL, ua, as), 32);
  assert.strictEqual(p30B64u(ikm), RFC8291.ikm, "IKM = HKDF(auth, ecdh, 'WebPush: info' 0x00 | ua_public | as_public, 32)");
  const salt = p30Unb64u(RFC8291.salt);
  assert.strictEqual(p30B64u(await WP.wpHkdf(salt, ikm, p30Cat(p30Utf8("Content-Encoding: aes128gcm"), P30_NUL), 16)), RFC8291.cek, "CEK");
  assert.strictEqual(p30B64u(await WP.wpHkdf(salt, ikm, p30Cat(p30Utf8("Content-Encoding: nonce"), P30_NUL), 12)), RFC8291.nonce, "NONCE");
  assert.deepStrictEqual(Array.from(WP.wpB64uDecode(RFC8291.salt + "==")), Array.from(salt), "padding is optional on decode");
  ["ab+c", "ab/c", "a b", "ab=c"].forEach((t) => assert.throws(() => WP.wpB64uDecode(t), /base64url/, "refuses " + t));
});
// an independent receiver (RFC 8291 section 3.4 / RFC 8188): WebCrypto's own HKDF, not the block's
async function p30Hkdf(salt, ikm, info, len) {
  const k = await P30_SUBTLE.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await P30_SUBTLE.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
async function p30Decrypt(bodyBytes, dev) {
  const b = new Uint8Array(bodyBytes);
  const salt = b.slice(0, 16), rs = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(16, false), idlen = b[20];
  const asPub = b.slice(21, 21 + idlen), sealed = b.slice(21 + idlen);
  const asKey = await P30_SUBTLE.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await P30_SUBTLE.deriveBits({ name: "ECDH", public: asKey }, dev.priv, 256));
  const ikm = await p30Hkdf(dev.authBytes, ecdh, p30Cat(p30Utf8("WebPush: info"), P30_NUL, dev.pubRaw, asPub), 32);
  const cek = await p30Hkdf(salt, ikm, p30Cat(p30Utf8("Content-Encoding: aes128gcm"), P30_NUL), 16);
  const nonce = await p30Hkdf(salt, ikm, p30Cat(p30Utf8("Content-Encoding: nonce"), P30_NUL), 12);
  const key = await P30_SUBTLE.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await P30_SUBTLE.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, sealed));
  return { salt, rs, idlen, asPub, plain, sealedLength: sealed.length };
}
async function p30Device(token) {
  const pair = await P30_SUBTLE.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pubRaw = new Uint8Array(await P30_SUBTLE.exportKey("raw", pair.publicKey));
  const authBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return { endpoint: p30Fcm(token), p256dh: p30B64u(pubRaw), auth: p30B64u(authBytes), priv: pair.privateKey, pubRaw, authBytes };
}
async function p30Vapid() {
  const pair = await P30_SUBTLE.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pubRaw = new Uint8Array(await P30_SUBTLE.exportKey("raw", pair.publicKey));
  const jwk = await P30_SUBTLE.exportKey("jwk", pair.privateKey);
  return { pubRaw, publicB64u: p30B64u(pubRaw), privateB64u: jwk.d };
}
async function p30Jwt(jwt, pubRaw) {
  const [h, c, s] = String(jwt).split(".");
  const key = await P30_SUBTLE.importKey("raw", pubRaw, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const sig = p30Unb64u(s);
  const ok = await P30_SUBTLE.verify({ name: "ECDSA", hash: "SHA-256" }, key, sig, p30Utf8(h + "." + c));
  return { header: JSON.parse(Buffer.from(h, "base64url").toString("utf8")), claims: JSON.parse(Buffer.from(c, "base64url").toString("utf8")), ok, sigLength: sig.length };
}
acheck("P30 round trip: a test-generated subscription (P-256 key + 16-byte auth) decrypts, with an independent receiver, to the plaintext followed by the 0x02 last-record delimiter; header rs 4096 / idlen 65 / a fresh sender key and salt per message; a 3993-byte payload fits (the whole body exactly 4096 bytes - RFC 8291 section 4, review 10/3), 3994 does not; a malformed key or auth secret throws", async () => {
  if (!WP) throw new Error("the @webPush block did not load");
  const dev = await p30Device("rt-1");
  const text = JSON.stringify({ v: 1, title: "Silvis Call", body: "round trip", tag: "silvis-test", tab: "settings" });
  const one = await p30Decrypt(await WP.wpEncrypt(p30Utf8(text), dev.p256dh, dev.auth), dev);
  assert.strictEqual(one.rs, 4096); assert.strictEqual(one.idlen, 65); assert.strictEqual(one.asPub[0], 4, "as_public is an uncompressed point");
  assert.strictEqual(one.plain[one.plain.length - 1], 2, "the record ends with the 0x02 delimiter");
  assert.strictEqual(Buffer.from(one.plain.slice(0, -1)).toString("utf8"), text, "the plaintext");
  const two = await p30Decrypt(await WP.wpEncrypt(p30Utf8(text), dev.p256dh, dev.auth), dev);
  assert.notStrictEqual(p30B64u(two.salt), p30B64u(one.salt), "a fresh salt per message");
  assert.notStrictEqual(p30B64u(two.asPub), p30B64u(one.asPub), "a fresh sender key per message");
  const bigBody = await WP.wpEncrypt(new Uint8Array(3993).fill(65), dev.p256dh, dev.auth);
  const big = await p30Decrypt(bigBody, dev);
  assert.strictEqual(new Uint8Array(bigBody).length, 4096, "3993 bytes: the 86-byte header + the record (plaintext, the delimiter, the 16-byte tag) = exactly the 4096-byte body every push service accepts");
  assert.strictEqual(big.sealedLength, 4010, "3993 + 1 + 16 = a 4010-byte record (inside rs 4096)");
  await assert.rejects(WP.wpEncrypt(new Uint8Array(3994), dev.p256dh, dev.auth), /one record/, "3994 bytes do not fit (the body would be 4097)");
  await assert.rejects(WP.wpEncrypt(new Uint8Array(4079), dev.p256dh, dev.auth), /one record/, "the old 4079-byte bound (a 4182-byte body) is refused");
  await assert.rejects(WP.wpEncrypt(p30Utf8("x"), dev.p256dh.slice(0, 40), dev.auth), /uncompressed P-256/, "a short key");
  await assert.rejects(WP.wpEncrypt(p30Utf8("x"), dev.p256dh, dev.auth.slice(0, 10)), /16 bytes/, "a short auth secret");
});
acheck("P30 VAPID (RFC 8292): a test-generated pair imports (a malformed or mismatched pair throws); wpRequest's token is {\"typ\":\"JWT\",\"alg\":\"ES256\"} with aud = the endpoint's ORIGIN, sub = the subject, now < exp <= now + 24 h, a raw 64-byte ES256 signature that verifies with the public key; the headers are exactly Authorization 'vapid t=<jwt>, k=<public key>', Content-Encoding aes128gcm, Content-Type application/octet-stream, TTL 259200, Urgency high; one token per push-service origin per send", async () => {
  if (!WP) throw new Error("the @webPush block did not load");
  const v = await p30Vapid(), other = await p30Vapid();
  const key = await WP.wpVapidKey(v.publicB64u, v.privateB64u);
  assert.strictEqual(key.publicB64u, v.publicB64u);
  await assert.rejects(WP.wpVapidKey(v.publicB64u, other.privateB64u), /does not match/, "a mismatched pair");
  await assert.rejects(WP.wpVapidKey(v.publicB64u.slice(0, 60), v.privateB64u), /malformed/, "a short public key");
  await assert.rejects(WP.wpVapidKey(v.publicB64u, v.privateB64u + "AAAAA"), /malformed/, "a long private key (36 bytes)");
  await assert.rejects(WP.wpVapidKey(v.publicB64u, v.privateB64u + "AA"), /base64url/, "a private key of impossible length (45 characters)");
  const subject = "https://fkhan628.github.io/Silvis-Call-Schedule/";
  const now = 1790000000;
  const cache = new Map();
  const dev1 = await p30Device("vp-1"), dev2 = await p30Device("vp-2");
  const apple = Object.assign({}, await p30Device("vp-3"), { endpoint: "https://web.push.apple.com/vp-3" });
  const r1 = await WP.wpRequest(dev1, "{}", key, subject, now, cache), r2 = await WP.wpRequest(dev2, "{}", key, subject, now, cache), r3 = await WP.wpRequest(apple, "{}", key, subject, now, cache);
  assert.strictEqual(r1.url, dev1.endpoint); assert.strictEqual(r1.init.method, "POST");
  assert.deepStrictEqual(Object.keys(r1.init.headers).sort(), ["Authorization", "Content-Encoding", "Content-Type", "TTL", "Urgency"]);
  assert.strictEqual(r1.init.headers["Content-Encoding"], "aes128gcm"); assert.strictEqual(r1.init.headers["Content-Type"], "application/octet-stream");
  assert.strictEqual(r1.init.headers.TTL, "259200"); assert.strictEqual(r1.init.headers.Urgency, "high");
  const m = /^vapid t=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/.exec(r1.init.headers.Authorization);
  assert.ok(m, "Authorization reads 'vapid t=<jwt>, k=<key>': " + r1.init.headers.Authorization.slice(0, 40));
  assert.strictEqual(m[2], v.publicB64u, "k = the public key");
  const j = await p30Jwt(m[1], v.pubRaw);
  assert.ok(j.ok, "the ES256 signature verifies with the public key");
  assert.strictEqual(j.sigLength, 64, "raw r || s");
  assert.deepStrictEqual(j.header, { typ: "JWT", alg: "ES256" });
  assert.deepStrictEqual(Object.keys(j.claims).sort(), ["aud", "exp", "sub"]);
  assert.strictEqual(j.claims.aud, "https://fcm.googleapis.com", "aud = the endpoint's origin, never the full endpoint");
  assert.strictEqual(j.claims.sub, subject);
  assert.ok(j.claims.exp > now && j.claims.exp <= now + 86400, "now < exp <= now + 24 h: " + (j.claims.exp - now));
  assert.strictEqual(/^vapid t=([^,]+),/.exec(r2.init.headers.Authorization)[1], m[1], "the second device on the same push service reuses the token");
  const j3 = await p30Jwt(/^vapid t=([^,]+),/.exec(r3.init.headers.Authorization)[1], v.pubRaw);
  assert.strictEqual(j3.claims.aud, "https://web.push.apple.com", "another push service gets its own token");
  const plain = await p30Decrypt(r1.init.body, dev1);
  assert.strictEqual(Buffer.from(plain.plain.slice(0, -1)).toString("utf8"), "{}", "the request body decrypts for the device");
});
check("P30 channels are independent (pushTargets): e-mail off + push on -> pushed; push off + e-mail on -> skipped_pref_off (devices never read) while the e-mail list still holds him; a missing row or key -> on; a follower's OWN row decides for him (never the followed surgeon's); one target per account (first wins); the e-mail flags are never read", () => {
  if (!PP) throw new Error("the @pushPlan block did not load");
  const A = (pid, prefs, ids) => ({ person_id: pid, name: pid, prefs, profileIds: ids });
  const audience = [
    A("s2", { trade_updates_email: false, trade_updates_push: true }, ["u2"]),     // e-mail off, push on
    A("s3", { trade_updates_email: true, trade_updates_push: false }, ["u3"]),     // push off, e-mail on
    A("s4", null, ["u4", "u4b"]),                                                   // no row
    A("s5", { schedule_updates_push: false }, []),                                  // another category's flag, no account
    A("s6", { trade_updates_email: false }, ["u6"]),                                // only the e-mail key, false
  ];
  const fol = [
    { id: "f1-account", tag: "f1accoun", via: ["s3"], prefs: null, followedNames: ["Acton"] },                         // follows the opted-out s3: his own (missing) row decides
    { id: "f2-account", tag: "f2accoun", via: ["s2"], prefs: { trade_updates_push: false, trade_updates_email: true }, followedNames: ["Burchett"] },
    { id: "u2", tag: "u2", via: ["s2"], prefs: null },                                                                   // an account already reached
  ];
  const r = PP.pushTargets(audience, fol, "trade_updates_push");
  assert.deepStrictEqual(r.targets.map((t) => [t.key, t.kind, t.profileIds]), [["s2", "person", ["u2"]], ["s4", "person", ["u4", "u4b"]], ["s5", "person", []], ["s6", "person", ["u6"]], ["f1accoun", "follower", ["f1-account"]]]);
  assert.deepStrictEqual(r.skipped, [{ key: "s3", kind: "person", status: "skipped_pref_off" }, { key: "f2accoun", kind: "follower", via: ["s2"], status: "skipped_pref_off" }]);
  assert.deepStrictEqual(r.targets.find((t) => t.kind === "follower").followedNames, ["Acton"]);
  assert.strictEqual(PP.pushEnabled("trade_updates_push", null), true, "no row -> on");
  assert.strictEqual(PP.pushEnabled("trade_updates_push", { trade_updates_email: false }), true, "an e-mail flag never turns push off");
  assert.strictEqual(PP.pushEnabled("trade_updates_push", { trade_updates_push: null }), true, "null -> on");
  assert.strictEqual(PP.pushEnabled("trade_updates_push", { trade_updates_push: false }), false, "only an explicit false");
  assert.strictEqual(PP.pushEnabled(null, { anything: false }), true, "the test route has no switch");
  // the e-mail side for the same people: s3 (push off) is still on the e-mail list, s2 (e-mail off) is not
  const emailOn = (p) => !(p.prefs && p.prefs.trade_updates_email === false);
  assert.deepStrictEqual(audience.filter(emailOn).map((p) => p.person_id), ["s3", "s4", "s5"]);
  assert.deepStrictEqual(PP.pushTargets([], [], "schedule_updates_push"), { targets: [], skipped: [] });
});
acheck("P30 pushDeliver with a fake send: 201 -> okIds; 404 and 410 -> goneIds (removed); 500 / 403 / a throw / no answer within the timeout -> failedRows with fail_count + 1; an endpoint off the known push services is never sent; never more than 6 in flight; statuses sent / gone / failed / skipped_no_device with the invariant; the summary and every log line carry no endpoint, no key, no https:// and no address", async () => {
  if (!PP) throw new Error("the @pushPlan block did not load");
  const K = "B" + "q".repeat(86), A = "w".repeat(22);
  const sub = (id, token, st, fail) => ({ id, profile_id: "p", endpoint: token.indexOf("https://") === 0 ? token : p30Fcm(token), p256dh: K, auth: A, fail_count: fail || 0, st });
  const subs = {
    pa: [sub("a1000000-x", "ok-1", 201), sub("a2000000-x", "gone-1", 410)],
    pb: [sub("b1000000-x", "gone-2", 404), sub("b2000000-x", "gone-3", 410)],
    pc: [sub("c1000000-x", "err-500", 500, 2), sub("c2000000-x", "err-403", 403), sub("c3000000-x", "err-throw", "throw")],
    pd: [sub("d1000000-x", "err-hang", "hang")],
    pe: [sub("e1000000-x", "https://evil.example/push/x", 201)],
    pf: Array.from({ length: 20 }, (_, i) => sub("f" + i + "000000-x", "many-" + i, 201)),
  };
  const targets = [
    { key: "s1", kind: "person", profileIds: ["pa"] }, { key: "s2", kind: "person", profileIds: ["pb"] }, { key: "s3", kind: "person", profileIds: ["pc"] },
    { key: "s4", kind: "person", profileIds: ["pd"] }, { key: "s5", kind: "person", profileIds: ["pe"] }, { key: "s6", kind: "person", profileIds: [] },
    { key: "f1aaaaaa", kind: "follower", profileIds: ["pf"], via: ["s2"] },
  ];
  let inFlight = 0, maxInFlight = 0;
  const sentTo = [], logs = [];
  const send = async (s, text) => {
    sentTo.push(s.endpoint);
    assert.strictEqual(JSON.parse(text).v, 1, "the payload text reaches send");
    // the hanging device never answers: pushDeliver gives up on it at timeoutMs and frees the slot (the handler's fetch is
    // aborted at the same 8 s), so it is not counted as in flight here
    if (s.st === "hang") return await new Promise(() => {});
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await new Promise((r) => setTimeout(r, 3));
      if (s.st === "throw") throw new Error("error sending request for url (" + s.endpoint + ")");
      return { status: s.st, body: s.st >= 300 ? "push service refused " + s.endpoint + " key " + s.p256dh + " " + s.auth + " for quill.marlow@example.org" : "" };
    } finally { inFlight--; }
  };
  const d = await PP.pushDeliver(targets, subs, (t) => ({ v: 1, title: "Silvis Call", body: "for " + t.key, tag: "silvis-test", tab: "settings" }), send, { timeoutMs: 40, log: (l) => logs.push(l) });
  assert.deepStrictEqual(d.recipients.map((r) => [r.key, r.status]), [["s1", "sent"], ["s2", "gone"], ["s3", "failed"], ["s4", "failed"], ["s5", "failed"], ["s6", "skipped_no_device"], ["f1aaaaaa", "sent"]]);
  assert.deepStrictEqual(d.recipients[6].via, ["s2"], "a follower keeps his via");
  assert.deepStrictEqual(d.okIds.slice().sort(), ["a1000000-x"].concat(subs.pf.map((s) => s.id)).sort());
  assert.deepStrictEqual(d.goneIds.slice().sort(), ["a2000000-x", "b1000000-x", "b2000000-x"], "404 and 410 are removed - 500 is not");
  assert.deepStrictEqual(d.failedRows.slice().sort((x, y) => (x.id < y.id ? -1 : 1)), [{ id: "c1000000-x", fail_count: 3 }, { id: "c2000000-x", fail_count: 1 }, { id: "c3000000-x", fail_count: 1 }, { id: "d1000000-x", fail_count: 1 }, { id: "e1000000-x", fail_count: 1 }]);
  assert.deepStrictEqual(d.devices, { sent: 21, failed: 5, removed: 3 });
  assert.ok(sentTo.indexOf("https://evil.example/push/x") < 0, "the endpoint off the known push services was never sent to");
  assert.ok(maxInFlight <= 6 && maxInFlight >= 5, "at most 6 in flight (saw " + maxInFlight + ")");
  const pub = PP.pushSummary(d, [{ key: "s7", kind: "person", status: "skipped_pref_off" }], false);
  assert.deepStrictEqual(pub, { sent: 2, failed: 4, removed: 3, skipped_no_device: 1, skipped_pref_off: 1, devices: { sent: 21, failed: 5, removed: 3 }, error: null }, "counts only for a non-scheduler caller (a target whose devices were all gone counts as failed)");
  assert.strictEqual(pub.sent + pub.failed + pub.skipped_no_device + pub.skipped_pref_off, targets.length + 1, "sent + failed + no_device + pref_off = the targets");
  const priv = PP.pushSummary(d, [{ key: "s7", kind: "person", status: "skipped_pref_off" }, { key: "f2bbbbbb", kind: "follower", via: ["s3"], status: "skipped_pref_off" }], true);
  assert.deepStrictEqual(priv.results, [{ person_id: "s1", status: "sent" }, { person_id: "s2", status: "gone" }, { person_id: "s3", status: "failed" }, { person_id: "s4", status: "failed" }, { person_id: "s5", status: "failed" }, { person_id: "s6", status: "skipped_no_device" }, { person_id: "s7", status: "skipped_pref_off" }]);
  assert.deepStrictEqual(priv.followers, [{ follower: "f1aaaaaa", via: ["s2"], status: "sent" }, { follower: "f2bbbbbb", via: ["s3"], status: "skipped_pref_off" }]);
  assert.strictEqual(logs.length, 8, "one log line per device not sent (3 gone + 5 failed)");
  assert.ok(logs.some((l) => /^\[push\] s3 device=c1000000 status=500 /.test(l)), "the line names the target, the row id's first 8 and the status: " + logs.join(" | "));
  assert.ok(logs.some((l) => /^\[push\] s4 device=d1000000 status=0 no answer within 40 ms/.test(l)), "the timeout");
  const wire = JSON.stringify(priv) + "\n" + logs.join("\n");
  ["fcm.googleapis.com", "evil.example", "https://", K, A, "@", "quill"].forEach((bad) => assert.ok(wire.indexOf(bad) < 0, "no '" + bad.slice(0, 20) + "' in the summary or the logs: " + wire.slice(0, 300)));
  assert.deepStrictEqual(PP.pushEmpty("x"), { sent: 0, failed: 0, removed: 0, skipped_no_device: 0, skipped_pref_off: 0, devices: { sent: 0, failed: 0, removed: 0 }, error: "x" });
  assert.strictEqual(PP.pushOutcome(200), "sent"); assert.strictEqual(PP.pushOutcome(299), "sent"); assert.strictEqual(PP.pushOutcome(404), "gone"); assert.strictEqual(PP.pushOutcome(410), "gone");
  [0, 400, 401, 403, 413, 429, 500, 503, "x", undefined].forEach((s) => assert.strictEqual(PP.pushOutcome(s), "failed", String(s)));
  // review 10/3: a redirect is a refusal, never followed - pushSender's fetch says redirect: "manual", and a 3xx (or the opaque 0) is failed
  [301, 302, 303, 307, 308].forEach((s) => assert.strictEqual(PP.pushOutcome(s), "failed", "a " + s + " redirect"));
  const senderAt = snSrc.indexOf("function pushSender(");
  const sender = snSrc.slice(senderAt, snSrc.indexOf("\n}\n", senderAt));
  assert.ok(senderAt > 0 && sender.includes('const res = await fetch(r.url, { ...r.init, redirect: "manual", signal: AbortSignal.timeout(PUSH_TIMEOUT_MS) });'), "pushSender's push-service fetch never follows a redirect (redirect: \"manual\"): " + sender.slice(0, 400));
  assert.strictEqual(snSrc.split("await fetch(r.url").length - 1, 1, "one push-service fetch site");
  assert.strictEqual(PP.redactEndpoints("x https://fcm.googleapis.com/fcm/send/abc) y http://a.b/c"), "x <url>) y <url>");
});
check("P30 payload: keys exactly v / title / body / tag / tab (+ params with a day), never a url; tab from the whitelist (a trade opens timeoff, a follower's myschedule; a manual edit / a claim the calendar ON the day); body = the first non-empty line, whitespace collapsed, at most 180 characters ending '...', an address redacted, empty -> the frame title; a follower's title names whom he follows; a trade's tag is stable across proposed / accepted / declined / applied; every tag fits sw.js's rule; the test notice; at most 3072 bytes", () => {
  if (!PP) throw new Error("the @pushPlan block did not load");
  const person = { kind: "person" };
  const p = PP.pushPayload("trade_proposed", { message: "  Fierce proposes a trade -   you take Sat 10/10 primary\nsecond line", trade_id: P30_TRADE_ID }, person, "Shift Trade Proposed");
  assert.deepStrictEqual(Object.keys(p), ["v", "title", "body", "tag", "tab"]);
  assert.deepStrictEqual(p, { v: 1, title: "Silvis Call", body: "Fierce proposes a trade - you take Sat 10/10 primary", tag: "silvis-trade-abcdef12", tab: "timeoff" });
  ["trade_accepted", "trade_declined", "trade_applied"].forEach((t) => assert.strictEqual(PP.pushPayload(t, { message: "x", trade_id: P30_TRADE_ID.toUpperCase() }, person).tag, "silvis-trade-abcdef12", t + " replaces the same notice"));
  assert.strictEqual(PP.pushPayload("trade_applied", { message: "x" }, person).tag, "silvis-trade", "no trade id -> the generic trade tag");
  const fol = PP.pushPayload("trade_applied", { message: "Acton takes Sat 10/10", trade_id: P30_TRADE_ID }, { kind: "follower", followedNames: ["Burchett", "Fierce"] }, "Shift Trade Applied");
  assert.strictEqual(fol.title, "Silvis Call (following Dr. Burchett and Dr. Fierce)");
  assert.strictEqual(fol.tab, "myschedule", "a follower's trade opens his Following view");
  assert.strictEqual(PP.pushPayload("schedule_published", { message: "m" }, { kind: "follower", followedNames: ["Abcdefghijklmnopqrstuvwxyz", "Bcdefghijklmnopqrstuvwxyz", "Cdefghijklmnop"] }).title, "Silvis Call (following 3 surgeons)", "a title over 80 characters is shortened (sw.js shows titles of 1-80)");
  const long = PP.pushPayload("open_shifts", { message: "word ".repeat(80) }, person, "Open Shifts");
  assert.strictEqual(Array.from(long.body).length, 180); assert.ok(/\.\.\.$/.test(long.body), "cut with ...");
  assert.strictEqual(PP.pushPayload("open_shifts", { message: "x".repeat(180) }, person).body, "x".repeat(180), "exactly 180 is not cut");
  assert.strictEqual(PP.pushPayload("vacation_logged", { message: "\n\n  Logged: write to quill.marlow@example.org  today \n" }, person).body, "Logged: write to <redacted> today");
  assert.strictEqual(PP.pushPayload("open_shifts", { message: "  \n " }, person, "Open Shifts").body, "Open Shifts", "nothing to say -> the frame title");
  const edit = PP.pushPayload("manual_edit", { message: "Thu 10/15: primary Burchett", day: "2026-10-15" }, person, "Schedule Changed");
  assert.deepStrictEqual(edit, { v: 1, title: "Silvis Call", body: "Thu 10/15: primary Burchett", tag: "silvis-edit-20261015", tab: "calendar", params: { day: "2026-10-15" } });
  assert.deepStrictEqual(PP.pushPayload("manual_edit", { message: "m", day: "2026-02-30" }, person), { v: 1, title: "Silvis Call", body: "m", tag: "silvis-edit", tab: "calendar" }, "a day that does not exist is dropped");
  const claim = PP.pushPayload("shift_claimed", { message: "Acton took Thu 10/15 primary", day: "2026-10-15", role: "primary" }, person);
  assert.strictEqual(claim.tag, "silvis-claimed-20261015-primary"); assert.deepStrictEqual(claim.params, { day: "2026-10-15" });
  assert.strictEqual(PP.pushPayload("vacation_logged", { message: "m" }, person, "", 1790000000000).tag, "silvis-vacation-" + (1790000000000).toString(36), "vacations never replace each other");
  assert.deepStrictEqual(PP.pushPayload("test", { message: "ignored", url: "https://evil.example" }, { kind: "self" }), { v: 1, title: "Silvis Call", body: "Test - phone notifications reach this device.", tag: "silvis-test", tab: "settings" });
  const TAB = { schedule_published: "calendar", manual_edit: "calendar", vacation_logged: "timeoff", open_shifts: "openshifts", shift_claimed: "calendar", offers_reminder: "timeoff", offers_closed: "setup", trade_proposed: "timeoff", trade_accepted: "timeoff", trade_declined: "timeoff", trade_applied: "timeoff" };
  assert.deepStrictEqual(Object.keys(PP.PUSH_PREF_OF).sort(), Object.keys(TAB).sort(), "the eleven categories that push");
  Object.keys(TAB).forEach((t) => {
    assert.strictEqual(PP.pushPrefOf(t), t.indexOf("trade_") === 0 ? "trade_updates_push" : "schedule_updates_push", t + " switch");
    const big = PP.pushPayload(t, { message: String.fromCharCode(233).repeat(400) + "\nx", day: "2026-10-15", role: "backup", trade_id: P30_TRADE_ID, url: "https://evil.example", subject: "s" }, { kind: "follower", followedNames: ["Burchett"] }, "Frame");
    assert.strictEqual(PP.pushTabOf(t, false), TAB[t], t + " tab");
    assert.ok(P30_CONTRACT_TABS.indexOf(big.tab) >= 0, t + ": the tab is whitelisted");
    assert.ok(P30_SW_TAG.test(big.tag), t + ": tag " + big.tag + " fits sw.js's rule");
    assert.ok(!("url" in big) && !/https?:/.test(JSON.stringify(big)), t + ": never a url");
    assert.ok(Buffer.byteLength(JSON.stringify(big)) <= 3072, t + ": at most 3072 bytes");
  });
  ["test", "shift_reminder", "made_up", "constructor", "__proto__", "", null].forEach((t) => assert.strictEqual(PP.pushPrefOf(t), null, String(t) + " never pushes"));
  // the endpoint rule = the database's push_subscriptions_endpoint_shape (push-design 1.1)
  const good = ["https://fcm.googleapis.com/fcm/send/abc", "https://android.googleapis.com/gcm/send/abc", "https://web.push.apple.com/QAB", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=AbC%3D"];
  const bad = ["http://fcm.googleapis.com/fcm/send/x", "https://evil.example/push/x", "https://fcm.googleapis.com.evil.example/x", "https://evilfcm.googleapis.com.example/x", "https://fcm.googleapis.com", "https://fcm.googleapis.com/a b", "https://FCM.googleapis.com/x", "https://fcm.googleapis.com/" + "x".repeat(2030), null, 42];
  good.forEach((e) => assert.strictEqual(PP.pushEndpointAllowed(e), true, e));
  bad.forEach((e) => assert.strictEqual(PP.pushEndpointAllowed(e), false, String(e).slice(0, 60)));
  const DB_RE = new RegExp("^https://([a-z0-9-]+\\.)*(fcm\\.googleapis\\.com|android\\.googleapis\\.com|push\\.apple\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)/[!-~]*$");
  good.concat(bad.filter((e) => typeof e === "string")).forEach((e) => assert.strictEqual(PP.PUSH_ENDPOINT_RE.test(e), DB_RE.test(e), "the JS rule answers like the contract's database rule for " + e.slice(0, 60)));
  const mig = path.join(ROOT, "sql", "migrations", "2026-10-03-push-notifications.sql");
  if (fs.existsSync(mig)) {   // once the DB lane's migration is merged: its CHECK pattern must agree too
    const m = /endpoint ~ '([^']+)'/.exec(fs.readFileSync(mig, "utf8"));
    assert.ok(m, "the migration's endpoint check is found");
    const sqlRe = new RegExp(m[1]);
    good.concat(bad.filter((e) => typeof e === "string")).forEach((e) => assert.strictEqual(PP.PUSH_ENDPOINT_RE.test(e), sqlRe.test(e), "the edge rule answers like the migration's for " + e.slice(0, 60)));
  }
  assert.strictEqual(PP.pushVapidConfigOk("B" + "a".repeat(86), "b".repeat(43), "https://fkhan628.github.io/Silvis-Call-Schedule/"), true);
  [["A" + "a".repeat(86), "b".repeat(43), "https://x"], ["B" + "a".repeat(85), "b".repeat(43), "https://x"], ["B" + "a".repeat(86), "b".repeat(42), "https://x"], ["B" + "a".repeat(86), "b".repeat(43), "http://x"], ["B" + "a".repeat(86), "b".repeat(43), ""], ["", "", ""]].forEach((c) => assert.strictEqual(PP.pushVapidConfigOk(c[0], c[1], c[2]), false, JSON.stringify(c).slice(0, 40)));
});
check("P30 source pins - send-notification: the push fan-out sits AFTER the follower block, before the final answer, in its own try, reads `audience` + `fAll` (never `list`, never an *_email key) and answers `push`; the follower step adds followerRecipients(followers, type, fUniverse, null) beside the unchanged e-mail call; resolveRecipients records the audience before the e-mail flag; the GET route answers only the public key and never names VAPID_PRIVATE_KEY; ?push=test sits after the GoTrue check and before the role read, reads no body and no targetIds, and filters on profile_id=eq. of the verified id; no console line interpolates an endpoint; CORS allows GET; the deploy line carries --no-verify-jwt --use-api", () => {
  const h = snSrc.slice(snSrc.indexOf("serve(async (req) =>"));
  const iFolCatch = h.indexOf("console.error(`[send-notification] followers: ${followersError}`);");
  const iPushStart = h.indexOf("let pushOut: any = null;");
  const iPlan = h.indexOf("const plan = pushTargets(audience, fAll, pushPref);");
  const iRet = h.lastIndexOf("return json(200, {");
  assert.ok(iFolCatch > 0 && iPushStart > iFolCatch && iPlan > iPushStart && iRet > iPlan, "the fan-out comes after the follower block and before the final answer");
  const fan = h.slice(iPushStart, iRet);
  assert.ok(/if \(pushPref\) \{\s*try \{[\s\S]*\} catch \(e\) \{[\s\S]*pushOut = pushEmpty\(why\);/.test(fan), "inside its own try / catch, a failure answered as push.error");
  assert.ok(!/\blist\b/.test(fan), "the fan-out never reads `list` (the e-mail recipients)");
  assert.ok(!/_email\b/.test(fan), "the fan-out never names an e-mail flag");
  assert.ok(/pushPrefOf\(type\)/.test(fan), "the category's push switch");
  assert.ok(/push: pushOut,\s*\}\);/.test(h.slice(iRet, iRet + 600)), "the answer carries push");
  const fb = h.slice(h.indexOf("if (FOLLOWER_SEND_TYPES.indexOf(type) >= 0) {"), iFolCatch);
  const iMail = fb.indexOf("followerRecipients(followers, type, fUniverse, cat.pref)"), iNull = fb.indexOf("followerRecipients(followers, type, fUniverse, null)");
  assert.ok(iMail > 0 && iNull > iMail, "the e-mail call stays; the push call (prefKey null - nobody skipped) follows it");
  // review 10/3: the push side's follower list is built AFTER the follower e-mail loop, in its OWN try - a fault there costs
  // the push its followers (fAll = []), never the follower e-mails (which would otherwise be skipped and read followers_error)
  const iLoopMail = fb.indexOf("const res = await sendEmail(f.email, subject, html, `type=${type} follower=${f.tag}`);");
  assert.ok(iLoopMail > 0 && iNull > iLoopMail, "fAll is built after the follower e-mail loop");
  assert.ok(/\n        try \{\n          fAll = followerRecipients\(followers, type, fUniverse, null\)\.list\.map\([\s\S]*?\n        \} catch \(e\) \{\n          fAll = \[\];\n          console\.error\(`\[send-notification\] push followers: /.test(fb), "fAll in its own try; a fault leaves fAll = [] and logs (addresses redacted)");
  assert.ok(/fAll = followerRecipients\(followers, type, fUniverse, null\)\.list\.map\(/.test(fb), "fAll is the followers before any e-mail flag");
  assert.ok(/prefs: \(followers\.find\(\(x: any\) => x\.id === f\.id\) \|\| \{\}\)\.prefs \|\| null/.test(fb), "each follower carries HIS OWN prefs row (followerIndex, by profile_id)");
  const rr = snSrc.slice(snSrc.indexOf("async function resolveRecipients("), snSrc.indexOf("// Handler"));
  assert.ok(rr.includes('rest("user_profiles?select=id,person_id,email&person_id=not.is.null")'), "pin moved deliberately (Prompt 30): the profiles read adds the account id");
  const loop = rr.slice(rr.indexOf("for (const pid of new Set(universe)) {"));
  assert.ok(loop.indexOf("audience.push(") > 0 && loop.indexOf("audience.push(") < loop.indexOf("if (!emailEnabled(cat, prefs))"), "the audience is recorded BEFORE the e-mail flag is read");
  const iGet = h.indexOf('if (req.method === "GET" && new URL(req.url).searchParams.get("vapid") === "public") {');
  const i405 = h.indexOf('if (req.method !== "POST") return json(405, { error: "method not allowed" });');
  assert.ok(iGet > 0 && i405 > iGet, "the public-key GET is answered before the 405 (pin moved deliberately: the 405 line follows it)");
  const get = h.slice(iGet, i405);
  assert.ok(get.includes("JSON.stringify({ publicKey: pair.publicB64u })"), "one key: publicKey");
  assert.ok(!/VAPID_PRIVATE_KEY|VAPID_SUBJECT|privateB64u|\.key\b/.test(get), "the GET branch never names the private key or the subject");
  assert.ok(/"Cache-Control": "no-store"/.test(get) && /json\(503, \{ error: PUSH_NOT_SET_UP \}\)/.test(get), "no-store; 503 when the secrets are missing");
  const iUid = h.indexOf('if (!userId) return json(401,');
  const iTest = h.indexOf('if (new URL(req.url).searchParams.get("push") === "test") {');
  const iRole = h.indexOf("user_profiles?select=role,person_id&id=eq.");
  assert.ok(iUid > h.indexOf("/auth/v1/user") && iTest > iUid && iRole > iTest, "?push=test sits after the GoTrue check and before the role read");
  const tst = h.slice(iTest, h.indexOf("// -- Role gate", iTest));
  assert.ok(tst.includes("push_subscriptions?select=id,profile_id,endpoint,p256dh,auth,fail_count&profile_id=eq.${encodeURIComponent(userId)}"), "the caller's own devices by the verified id");
  assert.ok(!/targetIds|req\.json|\bbody\b|resolveRecipients|audience/.test(tst), "the test route reads no body, no targetIds, nobody else");
  assert.ok(/pushPayload\("test", \{\}, \{ kind: "self" \}/.test(tst), "the self notice");
  snSrc.split("\n").filter((l) => /console\.(log|warn|error|info)\(/.test(l)).forEach((l) => assert.ok(!/\$\{[^}]*(endpoint|p256dh|\.auth\b|payloadText)/.test(l) && !/\+\s*[\w.]*(endpoint|p256dh)/.test(l), "no console line interpolates an endpoint / key / payload: " + l.trim().slice(0, 120)));
  const pp = p30Block("pushPlan");
  assert.ok(/log\("\[push\] " \+ job\.t\.key \+ " device=" \+ id\.slice\(0, 8\) \+ " status=" \+ status \+ " " \+ redactEndpoints\(redactAddresses\(answer\)\)\.slice\(0, 80\)\);/.test(pp), "the per-device log line: the key, 8 characters of the row id, the status, the redacted answer");
  assert.ok(/"Access-Control-Allow-Methods": "GET, POST, OPTIONS"/.test(snSrc), "pin moved deliberately (Prompt 30): CORS allows GET");
  const head = snSrc.slice(0, snSrc.indexOf("import "));
  assert.ok(/^\/\/ Deploy: supabase functions deploy send-notification --workdir <linked dir> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api$/m.test(head), "the deploy line");
  assert.ok(/VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT/.test(head) && /GET  \?vapid=public/.test(head) && /POST \?push=test/.test(head), "the header names the three secrets and the two routes");
  assert.ok(/^const VAPID_PRIVATE_KEY = Deno\.env\.get\("VAPID_PRIVATE_KEY"\) \|\| "";$/m.test(snSrc), "the private key is read from the environment only");
  ["schedule_updates_email", "trade_updates_email"].forEach((k) => assert.ok(new RegExp('pref: "' + k + '"').test(snSrc), "CATEGORIES keeps the e-mail switches (" + k + ")"));
});

/* ---- the real handler, types stripped, against a fake fetch ---- */
const P30_URL = "https://fake-project.supabase.test";
let P30_JS = null;
function p30HandlerJs() {
  if (P30_JS) return P30_JS;
  const { stripTypeScriptTypes } = require("node:module");
  assert.strictEqual(typeof stripTypeScriptTypes, "function", "Node's stripTypeScriptTypes (Node >= 22.13 / 23.2) runs the TypeScript handler here - no Deno on this machine");
  const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
  assert.ok(imp.test(snSrc), "the one import is the std serve");
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { const t = typeof rest[0] === "string" ? rest[0] : rest[0] && rest[0].type; if (t === "ExperimentalWarning") return; return orig.call(process, w, ...rest); };
  try { P30_JS = stripTypeScriptTypes(snSrc.replace(imp, "")); } finally { process.emitWarning = orig; }
  return P30_JS;
}
function p30Handler(env, w) {
  let handler = null;
  const logs = w.logs;
  const say = (...a) => logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  const Deno = { env: { get: (k) => (Object.prototype.hasOwnProperty.call(env, k) ? env[k] : undefined) } };
  new Function("Deno", "serve", "fetch", "console", p30HandlerJs())(Deno, (h) => { handler = h; }, p30Fetch(w), { log: say, warn: say, error: say, info: say });
  assert.strictEqual(typeof handler, "function", "the handler registered with serve");
  return handler;
}
function p30World(over) {
  const w = Object.assign({
    roster: [["s1", "Khan"], ["s2", "Burchett"], ["s3", "Acton"], ["s4", "Philip"], ["s5", "Fierce"], ["s6", "Sarkar"]].map(([id, name]) => ({ id, name, code: name.slice(0, 3).toUpperCase() })),
    users: { "tok-admin": p30Id("a1a1a1a1"), "tok-s2": p30Id("a2a2a2a2"), "tok-s3": p30Id("a3a3a3a3"), "tok-viewer": p30Id("b1b1b1b1"), "tok-f1": p30Id("f1aaaaaa") },
    profiles: [
      { id: p30Id("a1a1a1a1"), role: "admin", person_id: "s1", email: "s1@example.org", display_name: null, follows: [] },
      { id: p30Id("a2a2a2a2"), role: "surgeon", person_id: "s2", email: "s2@example.org", display_name: null, follows: [] },
      { id: p30Id("a3a3a3a3"), role: "surgeon", person_id: "s3", email: "s3@example.org", display_name: null, follows: [] },
      { id: p30Id("a4a4a4a4"), role: "surgeon", person_id: "s4", email: "s4@example.org", display_name: null, follows: [] },
      { id: p30Id("a5a5a5a5"), role: "surgeon", person_id: "s4", email: null, display_name: null, follows: [] },   // a second account for s4
      { id: p30Id("a6a6a6a6"), role: "surgeon", person_id: "s6", email: "s6@example.org", display_name: null, follows: [] },
      { id: p30Id("b1b1b1b1"), role: "viewer", person_id: null, email: "viewer@example.org", display_name: null, follows: [] },
      { id: p30Id("f1aaaaaa"), role: "viewer", person_id: null, email: "f1@example.org", display_name: "Follower one", follows: ["s2"] },
      { id: p30Id("f2bbbbbb"), role: "coordinator", person_id: null, email: "f2@example.org", display_name: null, follows: ["s3"] },
    ],
    prefs: [
      { person_id: "s2", profile_id: null, schedule_updates_email: false, trade_updates_email: true, trade_updates_push: false },
      { person_id: "s3", profile_id: null, schedule_updates_email: true, schedule_updates_push: false, trade_updates_email: false },
      { person_id: null, profile_id: p30Id("f2bbbbbb"), schedule_updates_email: true, schedule_updates_push: false },
    ],
    trades: {}, subs: [], pushStatus: {}, mailStatus: 200, subsRead: 200,
  }, over || {});
  w.calls = []; w.mails = []; w.pushes = []; w.patches = []; w.deletes = []; w.subReads = []; w.logs = []; w.jsonReads = 0;
  return w;
}
function p30Fetch(w) {
  return async (url, init) => {
    const o = init || {};
    const u = new URL(String(url));
    const method = String(o.method || "GET").toUpperCase();
    const hdr = (k) => { const h = o.headers || {}; if (typeof h.get === "function") return h.get(k); const key = Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase()); return key ? h[key] : null; };
    w.calls.push(method + " " + u.origin + u.pathname + decodeURIComponent(u.search));
    const ok = (x, status) => new Response(JSON.stringify(x), { status: status || 200, headers: { "Content-Type": "application/json" } });
    const idsOf = (f) => (/^in\.\((.*)\)$/.test(f || "") ? f.slice(4, -1).split(",") : /^eq\./.test(f || "") ? [f.slice(3)] : null);
    if (u.origin === P30_URL && u.pathname === "/auth/v1/user") {
      const uid = w.users[String(hdr("Authorization") || "").replace(/^Bearer\s+/i, "")];
      return uid ? ok({ id: uid }) : ok({ msg: "invalid JWT" }, 401);
    }
    if (u.origin === P30_URL && u.pathname.indexOf("/rest/v1/") === 0) {
      const table = u.pathname.slice(9), q = u.searchParams, sel = q.get("select");
      if (table === "user_profiles" && method === "GET") {
        if (q.get("id")) return ok(w.profiles.filter((p) => p.id === q.get("id").slice(3)).map((p) => ({ role: p.role, person_id: p.person_id })));
        if (sel === "person_id,role") return ok(w.profiles.filter((p) => (p.role === "admin" || p.role === "scheduler") && p.person_id).map((p) => ({ person_id: p.person_id, role: p.role })));
        if (sel === "id,person_id,email" && q.get("person_id") === "not.is.null") return ok(w.profiles.filter((p) => p.person_id).map((p) => ({ id: p.id, person_id: p.person_id, email: p.email })));
        if (sel === "*" && q.get("role") === "in.(viewer,coordinator)") return ok(w.profiles.filter((p) => p.role === "viewer" || p.role === "coordinator"));
      }
      if (table === "call_schedule_data" && method === "GET") return ok([{ data: { roster: w.roster } }]);
      if (table === "notification_preferences" && method === "GET" && sel === "*") return ok(w.prefs);
      if (table === "shift_trade_requests" && method === "GET") { const t = w.trades[q.get("id").slice(3)]; return ok(t ? [t] : []); }
      if (table === "push_subscriptions") {
        if (method === "GET") {
          if (w.subsRead !== 200) return new Response('{"code":"42P01","message":"relation public.push_subscriptions does not exist"}', { status: w.subsRead });
          const ids = idsOf(q.get("profile_id"));
          assert.ok(ids, "a device read always filters by account: " + u.search);
          w.subReads.push(ids);
          return ok(w.subs.filter((s) => ids.indexOf(s.profile_id) >= 0).map((s) => ({ id: s.id, profile_id: s.profile_id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, fail_count: s.fail_count })));
        }
        const ids = idsOf(q.get("id"));
        assert.ok(ids && hdr("Prefer") === "return=minimal", "bookkeeping by row id, return=minimal");
        if (method === "PATCH") { const b = JSON.parse(o.body); w.patches.push({ ids, body: b }); w.subs.forEach((s) => { if (ids.indexOf(s.id) >= 0) Object.assign(s, b); }); return new Response(null, { status: 204 }); }
        if (method === "DELETE") { w.deletes.push(ids); w.subs = w.subs.filter((s) => ids.indexOf(s.id) < 0); return new Response(null, { status: 204 }); }
      }
      throw new Error("the fake PostgREST does not serve " + method + " " + table + u.search);
    }
    if (u.href === "https://api.resend.com/emails") { const b = JSON.parse(o.body); w.mails.push({ to: b.to[0], subject: b.subject }); return ok({ id: "mail" }, w.mailStatus); }
    if (/^https:\/\/fcm\.googleapis\.com\/fcm\/send\//.test(u.href)) {
      w.pushes.push({ endpoint: u.href, method, headers: o.headers, body: new Uint8Array(o.body) });
      const st = w.pushStatus[u.href] == null ? 201 : w.pushStatus[u.href];
      if (st === "throw") throw new Error("error sending request for url (" + u.href + ")");
      return new Response(st >= 300 ? "the push service refuses " + u.href : "", { status: st });
    }
    throw new Error("unexpected fetch " + method + " " + u.href);
  };
}
async function p30Call(handler, w, opts) {
  const headers = new Headers();
  if (opts.token) headers.set("authorization", "Bearer " + opts.token);
  const req = { method: opts.method || "POST", url: P30_URL + "/functions/v1/send-notification" + (opts.query || ""), headers, json: async () => { w.jsonReads++; return opts.body; } };
  const res = await handler(req);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  return { status: res.status, headers: res.headers, text, body };
}
async function p30Env(over) {
  const v = await p30Vapid();
  return { v, env: Object.assign({ SUPABASE_URL: P30_URL, SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-tests", RESEND_API_KEY: "resend-key-for-tests", NOTIFICATION_FROM_EMAIL: "Silvis Test <sender@example.org>",
    VAPID_PUBLIC_KEY: v.publicB64u, VAPID_PRIVATE_KEY: v.privateB64u, VAPID_SUBJECT: "https://fkhan628.github.io/Silvis-Call-Schedule/" }, over || {}) };
}
// devices: [[account id head, token, status?, fail_count?]] -> push_subscriptions rows + the device keys by endpoint
async function p30Devices(w, list) {
  const keys = {};
  let n = 0;
  for (const [head, token, st, fail] of list) {
    const dev = await p30Device(token);
    n++;
    keys[dev.endpoint] = dev;
    w.subs.push({ id: p30Id("d000000" + n.toString(16)), profile_id: p30Id(head), endpoint: dev.endpoint, p256dh: dev.p256dh, auth: dev.auth, fail_count: fail || 0 });
    if (st != null) w.pushStatus[dev.endpoint] = st;
  }
  return keys;
}
const P30_EMAIL_PREF = { schedule_published: "schedule_updates_email", manual_edit: "schedule_updates_email", trade_proposed: "trade_updates_email", trade_accepted: "trade_updates_email",
  trade_declined: "trade_updates_email", trade_applied: "trade_updates_email", vacation_logged: "schedule_updates_email", shift_reminder: "shift_reminders_email", open_shifts: "schedule_updates_email",
  shift_claimed: "schedule_updates_email", offers_reminder: "schedule_updates_email", offers_closed: "schedule_updates_email", test: null };
// the pre-Prompt-30 e-mail side, RE-STATED: resolveRecipients' e-mail filter (person_id rows; a missing row / flag = on),
// the first non-empty address per person, the surgeons' loop, and the follower step on the category's e-mail flag
function p30OldEmail(w, type, targetIds, caller, data, trade, privileged) {
  const pref = P30_EMAIL_PREF[type];
  const prefsById = {};
  w.prefs.forEach((p) => { if (p && p.person_id) prefsById[p.person_id] = p; });
  const emailById = {};
  w.profiles.filter((p) => p.person_id).forEach((row) => { const pid = String(row.person_id); const email = typeof row.email === "string" && row.email.trim() ? row.email.trim() : null; if (!(pid in emailById) || (!emailById[pid] && email)) emailById[pid] = email; });
  const universe = targetIds ? targetIds.map(String) : Object.keys(emailById);
  const mailOk = w.mailStatus >= 200 && w.mailStatus < 300;
  const part = { sent: 0, failed: 0, skipped_no_email: 0, skipped_pref_off: 0, results: [], followers_sent: 0, followers_failed: 0, followers_skipped_pref_off: 0, followers_error: null };
  const to = [], added = [];
  for (const pid of new Set(universe)) {
    const prefs = prefsById[pid] || null;
    if (pref && prefs && prefs[pref] === false) { part.skipped_pref_off++; continue; }
    const email = emailById[pid] == null ? null : emailById[pid];
    if (!email) { part.skipped_no_email++; part.results.push({ person_id: pid, status: "skipped_no_email" }); continue; }
    to.push(email);
    if (mailOk) { part.sent++; part.results.push({ person_id: pid, status: "sent" }); } else { part.failed++; part.results.push({ person_id: pid, status: "failed_" + w.mailStatus }); }
  }
  if (FOL.FOLLOWER_SEND_TYPES.indexOf(type) >= 0) {
    const followers = FOL.followerIndex(w.profiles.filter((p) => p.role === "viewer" || p.role === "coordinator"), w.prefs);
    const r = FOL.followerRecipients(followers, type, FOL.followerUniverse(type, targetIds, caller, data, trade), pref);
    part.followers_skipped_pref_off = r.skipped.length;
    r.skipped.forEach((s) => added.push(s));
    r.list.forEach((f) => {
      if (!f.email) { added.push({ follower: f.tag, via: f.via, status: "skipped_no_email" }); return; }
      to.push(f.email);
      if (mailOk) { part.followers_sent++; added.push({ follower: f.tag, via: f.via, status: "sent" }); } else { part.followers_failed++; added.push({ follower: f.tag, via: f.via, status: "failed_" + w.mailStatus }); }
    });
  }
  if (privileged) part.followers_added = added;
  return { part, to };
}
const p30EmailPart = (b) => { const c = Object.assign({}, b); delete c.push; return c; };
function p30NoSecrets(w, res, keys) {
  const wire = res.text + "\n" + w.logs.join("\n");
  assert.ok(wire.indexOf("fcm.googleapis.com") < 0 && wire.indexOf("/fcm/send/") < 0, "no endpoint in the answer or the logs: " + wire.slice(0, 400));
  Object.values(keys || {}).forEach((d) => { assert.ok(wire.indexOf(d.p256dh) < 0 && wire.indexOf(d.auth) < 0, "no device key in the answer or the logs"); });
  assert.ok(!/"title"|"tag":"silvis-/.test(wire), "no payload text in the answer or the logs");
  const pushPart = JSON.stringify(res.body && res.body.push) + "\n" + w.logs.filter((l) => /^\[push\]/.test(l)).join("\n");
  assert.ok(pushPart.indexOf("@") < 0, "no address in the push answer or a [push] log line");
}
acheck("P30 handler: GET ?vapid=public -> 200 with exactly { publicKey } (the configured public key), Cache-Control no-store, CORS *; no auth and no database call; secrets missing, malformed or mismatched -> 503; any other GET -> 405; OPTIONS lists GET", async () => {
  const { v, env } = await p30Env();
  const w = p30World();
  const h = p30Handler(env, w);
  const r = await p30Call(h, w, { method: "GET", query: "?vapid=public" });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body, { publicKey: v.publicB64u }, "exactly one key");
  assert.strictEqual(r.headers.get("cache-control"), "no-store"); assert.strictEqual(r.headers.get("access-control-allow-origin"), "*");
  assert.ok(r.text.indexOf(v.privateB64u) < 0 && r.text.indexOf("Silvis-Call-Schedule") < 0, "never the private key or the subject");
  assert.deepStrictEqual(w.calls, [], "no auth check, no database read");
  assert.strictEqual((await p30Call(h, w, { method: "GET" })).status, 405, "a plain GET stays 405");
  assert.strictEqual((await p30Call(h, w, { method: "GET", query: "?vapid=private" })).status, 405);
  assert.strictEqual((await p30Call(h, w, { method: "PUT", query: "?vapid=public" })).status, 405);
  const opt = await p30Call(h, w, { method: "OPTIONS" });
  assert.ok(/GET/.test(opt.headers.get("access-control-allow-methods")), "CORS allows GET");
  const other = await p30Vapid();
  for (const [label, over] of [["no private key", { VAPID_PRIVATE_KEY: "" }], ["no public key", { VAPID_PUBLIC_KEY: undefined }], ["no subject", { VAPID_SUBJECT: "" }], ["a mismatched pair", { VAPID_PRIVATE_KEY: other.privateB64u }], ["a malformed key", { VAPID_PUBLIC_KEY: "B" + "!".repeat(86) }]]) {
    const w2 = p30World();
    const r2 = await p30Call(p30Handler(Object.assign({}, env, over), w2), w2, { method: "GET", query: "?vapid=public" });
    assert.strictEqual(r2.status, 503, label + " -> 503");
    assert.deepStrictEqual(r2.body, { error: "phone notifications are not set up on the server yet" }, label);
    assert.ok(w2.logs.join("\n").indexOf(other.privateB64u) < 0 && w2.logs.join("\n").indexOf(env.VAPID_PRIVATE_KEY || "zz") < 0, label + ": no key in the logs");
  }
});
acheck("P30 handler: POST ?push=test pushes to the VERIFIED caller's own devices only, for any role (a viewer here), before the role read and without reading a body (targetIds in it change nothing); the counts; a 410 device is deleted; no device -> skipped_no_device; no session / a bad token -> 401; VAPID secrets missing -> 503", async () => {
  const { v, env } = await p30Env();
  const w = p30World();
  const keys = await p30Devices(w, [["b1b1b1b1", "test-v1"], ["b1b1b1b1", "test-v2", 410], ["a1a1a1a1", "test-s1"]]);
  const h = p30Handler(env, w);
  const r = await p30Call(h, w, { query: "?push=test", token: "tok-viewer", body: { type: "schedule_published", targetIds: ["s1"], data: { message: "aimed at s1" } } });
  assert.strictEqual(r.status, 200, r.text);
  assert.deepStrictEqual(r.body, { push: { sent: 1, failed: 0, removed: 1, skipped_no_device: 0, skipped_pref_off: 0, devices: { sent: 1, failed: 0, removed: 1 }, error: null } });
  assert.strictEqual(w.jsonReads, 0, "the body is never read");
  assert.deepStrictEqual(w.pushes.map((p) => p.endpoint).sort(), [p30Fcm("test-v1"), p30Fcm("test-v2")], "only the caller's devices - never s1's");
  assert.ok(!w.calls.some((c) => /select=role,person_id/.test(c)), "no role read: any verified session may test");
  assert.ok(w.calls.some((c) => c.indexOf("push_subscriptions?select=id,profile_id,endpoint,p256dh,auth,fail_count&profile_id=eq." + p30Id("b1b1b1b1")) >= 0), "the devices are read by the verified id");
  assert.strictEqual(w.mails.length, 0, "no e-mail");
  const payload = JSON.parse(Buffer.from((await p30Decrypt(w.pushes.find((p) => p.endpoint === p30Fcm("test-v1")).body, keys[p30Fcm("test-v1")])).plain.slice(0, -1)).toString("utf8"));
  assert.deepStrictEqual(payload, { v: 1, title: "Silvis Call", body: "Test - phone notifications reach this device.", tag: "silvis-test", tab: "settings" });
  const auth = w.pushes[0].headers.Authorization;
  assert.ok((await p30Jwt(/^vapid t=([^,]+), k=/.exec(auth)[1], v.pubRaw)).ok, "a valid VAPID token");
  assert.deepStrictEqual(w.deletes, [[p30Id("d0000002")]], "the 410 device's row is deleted");
  assert.ok(w.patches.some((p) => p.ids[0] === p30Id("d0000001") && p.body.fail_count === 0 && typeof p.body.last_ok_at === "string"), "the sent row's last_ok_at");
  p30NoSecrets(w, r, keys);
  const none = await p30Call(h, w, { query: "?push=test", token: "tok-f1" });
  assert.deepStrictEqual(none.body.push, { sent: 0, failed: 0, removed: 0, skipped_no_device: 1, skipped_pref_off: 0, devices: { sent: 0, failed: 0, removed: 0 }, error: null }, "a follower with no device: skipped_no_device");
  assert.strictEqual((await p30Call(h, w, { query: "?push=test" })).status, 401, "no session");
  assert.strictEqual((await p30Call(h, w, { query: "?push=test", token: "tok-nobody" })).status, 401, "a token GoTrue refuses");
  const w3 = p30World();
  const r3 = await p30Call(p30Handler(Object.assign({}, env, { VAPID_PRIVATE_KEY: "" }), w3), w3, { query: "?push=test", token: "tok-viewer" });
  assert.strictEqual(r3.status, 503); assert.deepStrictEqual(r3.body, { error: "phone notifications are not set up on the server yet" });
});
acheck("P30 handler: a scheduler's schedule_published broadcast - e-mail off + push on is PUSHED (s2), push off + e-mail on is MAILED but not pushed (s3), no row is both (s4, two accounts), no account / no device is skipped_no_device (s5, s6); a follower on his OWN push switch (f1 pushed with 'following Dr. Burchett', f2 off); 201 sent, 404 / 410 deleted, 500 fail_count + 1; the decrypted payloads; the per-recipient lists to the scheduler; the e-mail part equals the pre-Prompt-30 logic; no endpoint / key / address in the answer or the logs", async () => {
  const { v, env } = await p30Env();
  const w = p30World();
  const keys = await p30Devices(w, [["a1a1a1a1", "pub-s1-a"], ["a1a1a1a1", "pub-s1-b", 410], ["a2a2a2a2", "pub-s2"], ["a3a3a3a3", "pub-s3"], ["a4a4a4a4", "pub-s4", 500, 2], ["a5a5a5a5", "pub-s4b", 404], ["f1aaaaaa", "pub-f1"], ["f2bbbbbb", "pub-f2"]]);
  const h = p30Handler(env, w);
  const msg = "The schedule for Nov 2026 - Jan 2027 is published.\nYour shifts: ...";
  const r = await p30Call(h, w, { token: "tok-admin", body: { type: "schedule_published", data: { message: msg, subject: "Schedule published" } } });
  assert.strictEqual(r.status, 200, r.text);
  const old = p30OldEmail(w, "schedule_published", null, { role: "admin", personId: "s1" }, { message: msg }, null, true);
  assert.deepStrictEqual(p30EmailPart(r.body), old.part, "the e-mail part is the pre-Prompt-30 answer");
  assert.deepStrictEqual(w.mails.map((m) => m.to), old.to, "the same e-mails to the same addresses");
  assert.ok(old.to.indexOf("s2@example.org") < 0 && old.to.indexOf("s3@example.org") >= 0, "fixture: s2's e-mail is off, s3's on");
  assert.deepStrictEqual(r.body.push, {
    sent: 3, failed: 1, removed: 2, skipped_no_device: 1, skipped_pref_off: 2, devices: { sent: 3, failed: 1, removed: 2 }, error: null,
    results: [{ person_id: "s1", status: "sent" }, { person_id: "s2", status: "sent" }, { person_id: "s4", status: "failed" }, { person_id: "s6", status: "skipped_no_device" }, { person_id: "s3", status: "skipped_pref_off" }],
    followers: [{ follower: "f1aaaaaa", via: ["s2"], status: "sent" }, { follower: "f2bbbbbb", via: ["s3"], status: "skipped_pref_off" }],
  });
  assert.strictEqual(r.body.push.sent + r.body.push.failed + r.body.push.skipped_no_device + r.body.push.skipped_pref_off, 7, "the invariant over the 7 targets (s1 s2 s3 s4 s6 - s5 has no account, so a broadcast never names him - plus f1 and f2)");
  assert.deepStrictEqual(w.pushes.map((p) => p.endpoint).sort(), ["pub-f1", "pub-s1-a", "pub-s1-b", "pub-s2", "pub-s4", "pub-s4b"].map(p30Fcm).sort(), "never s3's or f2's device (their push switch is off)");
  assert.deepStrictEqual(w.subReads.length, 1, "one device read for the whole send");
  assert.ok(w.subReads[0].indexOf(p30Id("a3a3a3a3")) < 0 && w.subReads[0].indexOf(p30Id("f2bbbbbb")) < 0, "an opted-out account's devices are not even read");
  assert.deepStrictEqual(w.deletes.map((d) => d.slice().sort()), [[p30Id("d0000002"), p30Id("d0000006")].sort()], "the 410 and 404 rows are deleted - never the 500 row");
  assert.ok(w.patches.some((p) => p.ids.length === 1 && p.ids[0] === p30Id("d0000005") && p.body.fail_count === 3 && typeof p.body.last_error_at === "string"), "the 500 row: fail_count 2 -> 3, last_error_at");
  assert.ok(w.patches.some((p) => p.ids.slice().sort().join() === [p30Id("d0000001"), p30Id("d0000003"), p30Id("d0000007")].sort().join() && p.body.fail_count === 0), "the sent rows: last_ok_at, fail_count 0");
  for (const p of w.pushes) {
    const dev = keys[p.endpoint];
    const dec = await p30Decrypt(p.body, dev);
    const payload = JSON.parse(Buffer.from(dec.plain.slice(0, -1)).toString("utf8"));
    const follower = p.endpoint === p30Fcm("pub-f1");
    assert.deepStrictEqual(payload, { v: 1, title: follower ? "Silvis Call (following Dr. Burchett)" : "Silvis Call", body: "The schedule for Nov 2026 - Jan 2027 is published.", tag: "silvis-published", tab: "calendar" }, "the payload for " + p.endpoint.slice(-8));
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(p.headers.Authorization);
    const j = await p30Jwt(m[1], v.pubRaw);
    assert.ok(j.ok && m[2] === v.publicB64u && j.claims.aud === "https://fcm.googleapis.com", "VAPID token and key");
    assert.strictEqual(p.headers.TTL, "259200"); assert.strictEqual(p.headers.Urgency, "high"); assert.strictEqual(p.headers["Content-Encoding"], "aes128gcm");
  }
  p30NoSecrets(w, r, keys);
  assert.ok(w.logs.some((l) => /^\[push\] type=schedule_published targets=7 sent=3 failed=1 removed=2 no_device=1 pref_off=2$/.test(l)), "the summary log line: " + w.logs.filter((l) => /^\[push\]/.test(l)).join(" | "));
  assert.ok(w.logs.some((l) => /^\[push\] s4 device=d0000005 status=500 the push service refuses <url>$/.test(l)), "the failed device's line: the target, 8 characters of the row id, the status, the answer with the URL redacted");
});
acheck("P30 handler: a surgeon's trade_proposed (s2 -> s3) - s3 (trade e-mail OFF, push on) is pushed and not mailed, s2 (trade push OFF) is mailed and not pushed; the follower of s2 is pushed his Following view with his title; tags silvis-trade-<8>; a surgeon caller gets the push COUNTS only (no per-recipient lists)", async () => {
  const { env } = await p30Env();
  const w = p30World({ trades: { [P30_TRADE_ID]: { from_surgeon_id: "s2", to_surgeon_id: "s3" } } });
  const keys = await p30Devices(w, [["a2a2a2a2", "tr-s2"], ["a3a3a3a3", "tr-s3"], ["f1aaaaaa", "tr-f1"], ["f2bbbbbb", "tr-f2"]]);
  const h = p30Handler(env, w);
  const data = { message: "Burchett proposes a trade - you take Sat 10/10 primary, Burchett takes Sun 10/18 primary", subject: "Shift trade proposed", trade_id: P30_TRADE_ID };
  const r = await p30Call(h, w, { token: "tok-s2", body: { type: "trade_proposed", data, targetIds: ["s2", "s3"] } });
  assert.strictEqual(r.status, 200, r.text);
  const old = p30OldEmail(w, "trade_proposed", ["s2", "s3"], { role: "surgeon", personId: "s2" }, data, w.trades[P30_TRADE_ID], false);
  assert.deepStrictEqual(p30EmailPart(r.body), old.part, "the e-mail part is the pre-Prompt-30 answer");
  // f1 follows s2 (no prefs row: every switch on); f2 follows s3 (his own row turns only schedule_updates_push off - the trade switches stay on)
  assert.deepStrictEqual(w.mails.map((m) => m.to), ["s2@example.org", "f1@example.org", "f2@example.org"], "s2 is mailed (his trade e-mail is on), s3 is not (off); both followers are mailed");
  assert.deepStrictEqual(r.body.push, { sent: 3, failed: 0, removed: 0, skipped_no_device: 0, skipped_pref_off: 1, devices: { sent: 3, failed: 0, removed: 0 }, error: null }, "counts only for a surgeon caller (s2 skipped_pref_off; s3, f1, f2 sent)");
  assert.deepStrictEqual(w.pushes.map((p) => p.endpoint).sort(), [p30Fcm("tr-f1"), p30Fcm("tr-f2"), p30Fcm("tr-s3")], "s3 (e-mail off, push on) and the two followers - never s2 (his trade push is off, his e-mail on)");
  const byEp = {};
  for (const p of w.pushes) byEp[p.endpoint] = JSON.parse(Buffer.from((await p30Decrypt(p.body, keys[p.endpoint])).plain.slice(0, -1)).toString("utf8"));
  assert.deepStrictEqual(byEp[p30Fcm("tr-s3")], { v: 1, title: "Silvis Call", body: data.message, tag: "silvis-trade-abcdef12", tab: "timeoff" });
  assert.deepStrictEqual(byEp[p30Fcm("tr-f1")], { v: 1, title: "Silvis Call (following Dr. Burchett)", body: data.message, tag: "silvis-trade-abcdef12", tab: "myschedule" });
  assert.deepStrictEqual(byEp[p30Fcm("tr-f2")], { v: 1, title: "Silvis Call (following Dr. Acton)", body: data.message, tag: "silvis-trade-abcdef12", tab: "myschedule" });
  p30NoSecrets(w, r, keys);
});
acheck("P30 equality table: for every input (prefs on / off / missing, every e-mail flag off with push on, followers / none, persons without an account or an address, a failing mailer, push not configured, the device table missing) the e-mail part of the answer and the e-mails sent are exactly the pre-Prompt-30 logic's; push failures are answered in push.error; test / shift_reminder answer push: null and read no device; an empty targetIds answers without a push key", async () => {
  const { env } = await p30Env();
  const allEmailOff = [
    { person_id: "s1", profile_id: null, schedule_updates_email: false, trade_updates_email: false }, { person_id: "s2", profile_id: null, schedule_updates_email: false, trade_updates_email: false },
    { person_id: "s3", profile_id: null, schedule_updates_email: false }, { person_id: "s4", profile_id: null, schedule_updates_email: false }, { person_id: "s6", profile_id: null, schedule_updates_email: false },
    { person_id: null, profile_id: p30Id("f1aaaaaa"), schedule_updates_email: false }, { person_id: null, profile_id: p30Id("f2bbbbbb"), schedule_updates_email: false },
  ];
  const noFollowers = (w) => { w.profiles = w.profiles.filter((p) => !(p.follows && p.follows.length)); };
  const S3_SURGEON = { role: "surgeon", personId: "s3" }, ADMIN = { role: "admin", personId: "s1" }, S2_SURGEON = { role: "surgeon", personId: "s2" };
  const rows = [
    ["broadcast publish, base prefs", {}, "tok-admin", ADMIN, { type: "schedule_published", data: { message: "Published.\nmore" } }],
    ["broadcast publish, no prefs rows", { prefs: [] }, "tok-admin", ADMIN, { type: "schedule_published", data: { message: "Published." } }],
    ["open shifts, every e-mail flag off (push on)", { prefs: allEmailOff }, "tok-admin", ADMIN, { type: "open_shifts", data: { message: "Open: Thu 10/15 primary" } }],
    ["targeted manual edit with a person without an account", {}, "tok-admin", ADMIN, { type: "manual_edit", data: { message: "Thu 10/15 changed", day: "2026-10-15" }, targetIds: ["s2", "s5", "s4"] }],
    ["vacation logged by a surgeon to the scheduler", {}, "tok-s3", S3_SURGEON, { type: "vacation_logged", data: { message: "Acton: vacation 11/2-11/6" }, targetIds: ["s1"] }],
    ["shift claimed", {}, "tok-s3", S3_SURGEON, { type: "shift_claimed", data: { message: "Acton took Thu 10/15 primary", day: "2026-10-15", role: "primary", surgeon_id: "s3" }, targetIds: ["s3", "s1"] }],
    ["trade declined (a give)", { trades: { [P30_TRADE_ID]: { from_surgeon_id: "s2", to_surgeon_id: "s3" } } }, "tok-s2", S2_SURGEON, { type: "trade_declined", data: { message: "Declined", trade_id: P30_TRADE_ID, kind: "give" }, targetIds: ["s3", "s2"] }],
    ["a failing mailer", { mailStatus: 500 }, "tok-admin", ADMIN, { type: "schedule_published", data: { message: "Published." } }],
    ["no followers at all", { prep: noFollowers }, "tok-admin", ADMIN, { type: "open_shifts", data: { message: "Open" } }],
    ["push not configured", { env: { VAPID_PRIVATE_KEY: "" } }, "tok-admin", ADMIN, { type: "schedule_published", data: { message: "Published." } }],
    ["the device table missing", { subsRead: 404 }, "tok-admin", ADMIN, { type: "open_shifts", data: { message: "Open" } }],
  ];
  for (const [label, over, token, caller, body] of rows) {
    const w = p30World(Object.assign({}, over, { env: undefined, prep: undefined }));
    if (over.prep) over.prep(w);
    const keys = await p30Devices(w, [["a1a1a1a1", "eq-s1"], ["a2a2a2a2", "eq-s2"], ["a3a3a3a3", "eq-s3", 404], ["a4a4a4a4", "eq-s4", 500], ["f1aaaaaa", "eq-f1"], ["f2bbbbbb", "eq-f2"]]);
    const h = p30Handler(Object.assign({}, env, over.env || {}), w);
    const r = await p30Call(h, w, { token, body });
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 200));
    const privileged = caller.role === "admin" || caller.role === "scheduler";
    const old = p30OldEmail(w, body.type, body.targetIds || null, caller, body.data, (w.trades || {})[P30_TRADE_ID] || null, privileged);
    assert.deepStrictEqual(p30EmailPart(r.body), old.part, label + ": the e-mail part");
    assert.deepStrictEqual(w.mails.map((m) => m.to), old.to, label + ": the e-mails sent");
    const p = r.body.push;
    assert.ok(p && typeof p === "object", label + ": a push object");
    if (over.env) assert.strictEqual(p.error, "push not configured", label);
    else if (over.subsRead) assert.ok(/^push_subscriptions unavailable: HTTP 404/.test(p.error), label + ": " + p.error);
    else {
      assert.strictEqual(p.error, null, label + ": " + p.error);
      const followers = FOL.followerIndex(w.profiles.filter((x) => x.role === "viewer" || x.role === "coordinator"), w.prefs);
      const fAll = FOL.followerRecipients(followers, body.type, FOL.followerUniverse(body.type, body.targetIds || null, caller, body.data, (w.trades || {})[P30_TRADE_ID] || null), null).list;
      const persons = body.targetIds ? new Set(body.targetIds).size : new Set(w.profiles.filter((x) => x.person_id).map((x) => x.person_id)).size;
      assert.strictEqual(p.sent + p.failed + p.skipped_no_device + p.skipped_pref_off, persons + fAll.length, label + ": sent + failed + no_device + pref_off = the targets");
    }
    if (body.type === "open_shifts" && over.prefs === allEmailOff) {
      assert.strictEqual(w.mails.length, 0, label + ": nobody mailed");
      assert.ok(p.sent >= 3, label + ": still pushed (s1, s2, f1...): " + JSON.stringify(p));
    }
    p30NoSecrets(w, r, keys);
  }
  // categories without a switch, and the empty short circuit
  for (const [type, token, body] of [["test", "tok-s3", { type: "test", targetIds: ["s3"] }], ["shift_reminder", "tok-admin", { type: "shift_reminder", data: { message: "Reminder" }, targetIds: ["s3"] }]]) {
    const w = p30World();
    await p30Devices(w, [["a3a3a3a3", "nr-s3"]]);
    const r = await p30Call(p30Handler(env, w), w, { token, body });
    assert.strictEqual(r.status, 200, type + ": " + r.text.slice(0, 200));
    assert.strictEqual(r.body.push, null, type + " answers push: null");
    assert.ok(!w.calls.some((c) => /push_subscriptions/.test(c)) && w.pushes.length === 0, type + " reads no device and pushes nothing");
  }
  const w0 = p30World();
  const r0 = await p30Call(p30Handler(env, w0), w0, { token: "tok-admin", body: { type: "schedule_published", data: { message: "m" }, targetIds: [] } });
  assert.deepStrictEqual(r0.body, { sent: 0, failed: 0, skipped_no_email: 0, skipped_pref_off: 0, results: [] }, "the empty short circuit is unchanged (no push key)");
});

/* =====================================================================
   Prompt 31 Part A (A2, 10/16) - the daily server refresh of the East feed: edge-functions/east-feed-refresh/index.ts
   (report 10/13 section 4, its critic A1 / A7 / A9 / A12, PART A DECISIONS 10/14 items 4, 5, 14, 15 and 16).
   1. the '@cronSecret' block is byte-identical to the other two cron functions (CRON_FNS above), and the gate is the
      handler's first statement - ahead of the method, the body and every read;
   2. the plain-JS '@eastRefresh' mirror block is east-feed.js rewritten with UTC date arithmetic (Deno cannot load the
      classic script). Critic A9: not byte identity (the arithmetic differs on purpose) but BEHAVIOUR - every ported
      function against east-feed.js over generated fixtures in child processes under six time zones, the mirror's own
      output identical in all six, and a mutant (getUTCDay -> getDay) the zones west of UTC must catch;
   3. the server-only pieces (the codes = the app's predicate, the A7 silent-empty guard, the warning days) on fixtures;
   4. the real handler, types stripped (Node's stripTypeScriptTypes, as the P30 harness does), against a fake Silvis and
      a fake Davenport: the gate, dryRun, the in-app order of the writes, rows equal to what the in-app refresh writes
      (re-stated with east-feed.js from the app's own lines, pinned), every failure path, never a delete of a week;
   5. edge-functions/README.md: deployed 2026-10-20 (v1 - section 3's record, the plan kept as prepared), the deploy order, the
      cron line with timeout_milliseconds 60000 (the job made 2026-10-20, jobid 8), the dryRun proof and the rollback.
   ===================================================================== */
const cp = require("child_process");
const ER_API = ["EAST_AHEAD_DAYS", "EAST_VACATIONS_HORIZON_DAYS", "efPad2", "efFmt", "efParse", "efAddD", "efIsDateStr", "efMonday",
  "eastRefreshWindows", "eastExtraWeeks", "efIsForecastRow", "efValidRange", "eastMergeRanges", "vacationsFromTimeOff",
  "attachVacationsToWeeks", "keepCachedVacations", "planVacationCache", "eastVacations", "toEastFeedRows", "coverageOf",
  "eastResolveFakId", "eastFetchWeeks", "eastFeedPerson", "eastVacationCodes", "eastVacationReadGuard", "eastGuardText",
  "eastMainPlan", "eastExtraPlan", "eastCacheAfter", "eastRangeRows", "eastNewRanges", "eastShortDays", "eastTrailingRoles",
  "eastHeldSpan", "eastHeldDays", "centralYmd", "eastRefreshResult", "eastRefreshSummary",
  // Prompt 34 (11/11): the East week lists - east-feed.js's, function for function
  "efIsMonday", "eastListsFromBlob", "eastCachedLists", "eastListsGuard", "eastListsGuardText", "eastListsPlan", "eastAttachLists"];
// A9 (12/16, v4 prepared): the weeks Davenport skipped between two published ones - east-feed.js's, beside coverageOf (spliced
// in there, so the list's last seven stay Prompt 34's, which the README check reads as ER_API.slice(-7))
ER_API.splice(ER_API.indexOf("coverageOf") + 1, 0, "coverageGaps");
let ER = null;
check("A2: east-feed-refresh carries a plain-JS '@eastRefresh' mirror block defining the ported east-feed.js pieces (UTC), the codes, the A7 guard, the plans, the warning days, centralYmd and the summary", () => {
  assert.ok(erSrc.length > 0, "edge-functions/east-feed-refresh/index.ts exists");
  const b = blockOf(erSrc, "east-feed-refresh", "eastRefresh");
  plainJs(b, "east-feed-refresh eastRefresh");
  const api = new Function(b + "\nreturn { " + ER_API.join(", ") + " };")();
  ER_API.forEach((k) => assert.ok(api[k] !== undefined, k + " is defined"));
  assert.strictEqual(api.EAST_AHEAD_DAYS, ef.EAST_AHEAD_DAYS, "EAST_AHEAD_DAYS = east-feed.js's");
  assert.strictEqual(api.EAST_VACATIONS_HORIZON_DAYS, ef.EAST_VACATIONS_HORIZON_DAYS, "EAST_VACATIONS_HORIZON_DAYS = east-feed.js's");
  assert.ok(!/getDay\(\)|getDate\(\)|getMonth\(\)|getFullYear\(\)|new Date\(\s*[a-z]/.test(b.replace(/\/\/[^\n]*/g, "")), "UTC arithmetic only inside the block (no local getDay / getDate / getMonth / getFullYear, no new Date(y, m, d))");
  ER = api;
});
// The child-process battery (critic A9). Serialized with Function.prototype.toString and run with node -e under each TZ.
async function erParityChild() {
  const fs = require("fs"), path = require("path"), crypto = require("crypto");
  const ROOT = process.argv[1], MUTANT = process.argv[2] === "mutant";
  const J = (x) => JSON.stringify(x);
  try {
    const ef = require(path.join(ROOT, "east-feed.js"));
    const src = fs.readFileSync(path.join(ROOT, "edge-functions", "east-feed-refresh", "index.ts"), "utf8").replace(/\r\n/g, "\n");
    const S = "\n// @eastRefresh-mirror-start\n", E = "\n// @eastRefresh-mirror-end\n";
    const i = src.indexOf(S), j = src.indexOf(E);
    if (i < 0 || j < i) { process.stdout.write(J({ error: "no @eastRefresh block" })); return; }
    let block = src.slice(i + S.length, j);
    if (MUTANT) block = block.split("getUTCDay()").join("getDay()");
    const M = new Function(block + "\nreturn { " + ER_API.join(", ") + " };")();
    let seed = 3101;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const int = (n) => Math.floor(rnd() * n);
    const pick = (a) => a[int(a.length)];
    const ymd = (k) => new Date(Date.UTC(2025, 11, 1 + k)).toISOString().slice(0, 10);   // 2025-12-01 is a Monday
    const mon = (w) => ymd(7 * w);
    const idx = (s) => Math.round((Date.parse(s + "T00:00:00Z") - Date.UTC(2025, 11, 1)) / 86400000);
    const clone = (x) => (x === undefined ? undefined : JSON.parse(J(x)));
    const mm = [], outs = [];
    let n = 0;
    const note = (label, ja, jb) => { n++; if (ja !== jb) mm.push(label + ": mirror " + String(ja).slice(0, 180) + " | east-feed.js " + String(jb).slice(0, 180)); outs.push(label.split(" ")[0] + ":" + ja); };
    const same = (fn, args) => {
      const a1 = clone(args), a2 = clone(args), before = J(args);
      let ja, jb;
      try { ja = J(M[fn].apply(null, a1)); } catch (e) { ja = "throws"; }
      try { jb = J(ef[fn].apply(null, a2)); } catch (e) { jb = "throws"; }
      note(fn + " " + before.slice(0, 140), ja, jb);
      if (J(a1) !== before) mm.push(fn + " (mirror) mutated its input: " + before.slice(0, 120));
    };
    // 1. the windows (every day 2025-10-02 .. 2031-03-15), efMonday, the date steps
    for (let k = -60; k <= 1930; k++) { const d = ymd(k); same("eastRefreshWindows", [d]); same("efMonday", [d]); }
    [null, "", "2026-02-30", "2026-13-01", "20261013", "2026-10-13T00:00", 20261013, {}, "2028-02-29", "2027-02-29", "0099-01-01", "2026-00-10"].forEach((v) => same("eastRefreshWindows", [v]));
    for (let k = 0; k < 1930; k += 37) [-400, -28, -1, 0, 1, 6, 7, 210, 365, 1095].forEach((dn) => { const d = ymd(k); note("efAddD " + d + " " + dn, M.efFmt(M.efAddD(M.efParse(d), dn)), ef.efFmt(ef.efAddD(ef.efParse(d), dn))); });
    // 2. ranges: valid, inverted, malformed, adjacent (touching -> one range), overlapping, a gap of one day, month / year / leap edges
    const rr = () => {
      const t = int(24);
      if (t === 0) return null;
      if (t === 1) return { start: "2026-2-3", end: "2026-02-05" };
      if (t === 2) return { start: ymd(int(1200)) };
      if (t === 3) return "x";
      if (t === 4) { const s = int(1200), len = 1 + int(9); return { start: ymd(s + len), end: ymd(s) }; }
      if (t === 5) return pick([{ start: "2028-02-27", end: "2028-02-29" }, { start: "2028-03-01", end: "2028-03-04" }, { start: "2026-12-30", end: "2027-01-02" }, { start: "2026-10-31", end: "2026-11-01" }]);
      const s = int(1200);
      return { start: ymd(s), end: ymd(s + int(t < 10 ? 3 : 25)) };
    };
    const ranges = (max) => {
      const out = [], k = int(max + 1);
      for (let q = 0; q < k; q++) {
        const r = rr(); out.push(r);
        if (r && typeof r === "object" && r.start && r.end && r.start <= r.end && rnd() < 0.35) { const e = idx(r.end); out.push({ start: ymd(e + pick([1, 1, 2, 0])), end: ymd(e + 1 + int(8)) }); }
      }
      return out;
    };
    for (let t = 0; t < 500; t++) same("eastMergeRanges", [ranges(6)]);
    same("eastMergeRanges", [null]); same("eastMergeRanges", [[]]);
    // 3. Davenport time_off rows -> per-code ranges
    const toRow = () => {
      if (rnd() < 0.05) return null;
      const r = rr(), s = r && r.start ? r.start : ymd(int(1200)), e = r && r.end ? r.end : s;
      return { person_id: pick(["s6", "s6", "s2", "s9", null]), kind: pick(["vacation", "vacation", "vacation", "nocall", undefined]), start_date: s + pick(["", "", "T00:00:00"]), end_date: e + pick(["", "", "T00:00:00+00:00"]) };
    };
    for (let t = 0; t < 300; t++) { const rows = []; const k = int(8); for (let q = 0; q < k; q++) rows.push(toRow()); same("vacationsFromTimeOff", [rows, pick([{ FAK: "s6" }, { FAK: "s6", mab: "s2" }, { FAK: "s6", XYZ: null }, {}, null, { fak: "s6", FAK: "s2" }])]); }
    // 4. weeks: the per-week split, the ride-on host, the failure path, the write plan, the read path, the cache rows, coverage
    const vacList = () => { const out = [], k = int(4); for (let q = 0; q < k; q++) { const r = rr(); out.push(r && typeof r === "object" && r.start ? { code: pick(["FAK", "fak", "MAB", ""]), start: r.start, end: r.end } : r); } return out; };
    const weekData = () => { const d = { dayCall: pick(["s6", "s2", "s3"]) }; if (rnd() < 0.55) d.vacations = vacList(); if (rnd() < 0.05) d.isForecast = true; return d; };
    const weeks = (key) => {
      const out = [], k = int(12), base = int(170) - 20;
      for (let q = 0; q < k; q++) { const r = { data: weekData() }; r[key] = mon(base + q + (rnd() < 0.2 ? int(6) : 0)); if (key === "week_monday" && rnd() < 0.6) r.fetched_at = "2026-10-0" + (1 + int(9)) + "T12:00:00+00:00"; out.push(r); }
      if (rnd() < 0.1) out.push(null);
      if (rnd() < 0.1) { const r = { data: {} }; r[key] = "bad"; out.push(r); }
      if (rnd() < 0.05) out.push({ data: { vacations: vacList() } });
      return out;
    };
    const vbc = () => pick([null, { FAK: ranges(4) }, { FAK: ranges(3), MAB: ranges(2) }, { fak: ranges(2) }, { FAK: [] }, "x"]);
    for (let t = 0; t < 400; t++) {
      const ws = weeks("weekMonday"), cached = weeks("week_monday");
      same("attachVacationsToWeeks", [ws, vbc()]);
      same("keepCachedVacations", [ws, cached]);
      same("planVacationCache", [cached, ws, vbc(), pick([undefined, {}, { from: ymd(int(1200)) }, { from: "bad" }])]);
      same("eastVacations", [pick([ws, cached]), pick(["FAK", "fak", "MAB", "", null, "ZZZ"])]);
      same("toEastFeedRows", [ws]);
      same("coverageOf", [pick([ws, cached])]);
      same("coverageGaps", [ef.coverageOf(ws)]); // A9 (12/16): the weeks skipped between two published ones (ws skips and repeats Mondays)
      ws.forEach((w) => same("efIsForecastRow", [w]));
    }
    // A9 (12/16): coverageGaps' edges - no coverage, an older coverage without the set, a first day that is not a Monday,
    // a last entry that is not a date, a set out of order, one week, a coverage longer than the 520-week cap
    [null, undefined, {}, { from: "2026-02-02", to: "2026-02-22" }, { from: "2026-02-03", to: "2026-02-23", mondays: ["2026-02-03", "2026-02-17"] },
      { from: "2026-02-02", to: "2026-02-22", mondays: ["2026-02-02", "bad"] }, { from: "2026-02-02", to: "2026-02-22", mondays: ["2026-02-16", "2026-02-02"] },
      { from: "2026-02-02", to: "2026-02-08", mondays: ["2026-02-02"] }, { from: "bad", mondays: ["2026-02-02", "2026-02-16"] },
      { from: "2016-01-04", to: "2036-01-06", mondays: ["2016-01-04", "2036-01-01"] }].forEach((c) => same("coverageGaps", [c]));
    // 5. the extra leg's selection (past weeks, ahead only while contiguous, duplicates, forecast / malformed rows, bad windows)
    for (let t = 0; t < 400; t++) {
      const win = ef.eastRefreshWindows(ymd(int(1500)));
      const m0 = idx(win.main.from) / 7, m1 = idx(win.main.to) / 7, x0 = idx(win.extra.from) / 7, x1 = idx(win.extra.to) / 7;
      const mainW = [], extraW = [];
      const ms = m0 + int(4), me = ms + int(m1 - ms + 3);
      for (let w = ms; w <= me; w++) if (rnd() < 0.95) mainW.push({ weekMonday: mon(w), data: { dayCall: "s6" } });
      if (rnd() < 0.1) mainW.push({ weekMonday: mon(ms), data: { isForecast: true } });
      let w = x0 - int(5);
      while (w <= x1 + 5 && extraW.length < 400) { if (rnd() < 0.85) extraW.push({ weekMonday: mon(w), data: { dayCall: "s2" } }); w += rnd() < 0.9 ? 1 : 1 + int(4); }
      if (rnd() < 0.2 && extraW.length) extraW.push(clone(extraW[int(extraW.length)]));
      if (rnd() < 0.1) extraW.push(null, { weekMonday: "bad", data: {} }, { weekMonday: mon(x0 + 3), data: { isForecast: true } });
      same("eastExtraWeeks", [mainW, extraW, pick([win, win, win, win, null, {}, { main: win.main }])]);
    }
    // 6. a roster code -> its Davenport id
    [[{ id: "s6", name: "FAK" }, { id: "s2", name: "mab" }], [{ id: "s9" }, null, { id: "s3", name: 5 }, { id: "s6", name: "Fak" }], [], null]
      .forEach((ro) => ["FAK", "fak", "MAB", "", null, "XYZ"].forEach((c) => same("eastResolveFakId", [ro, c])));
    // 6b. Prompt 34 (11/11): the East week lists - a Monday test on every day, the parse (valid Mondays, junk, missing /
    //     non-array keys), the cached copy (newest readAt, forecast rows, malformed copies), the guard (missing, empty,
    //     lost weeks, published weeks, the flags, today), its words, the plan (trusted / kept, the window's floor), the attach
    for (let k = -60; k <= 1930; k++) same("efIsMonday", [ymd(k)]);
    [null, "", "2026-02-30", "2026-13-01", 20261013, {}, "2026-1-5", "0099-01-05", "2028-02-29"].forEach((v) => same("efIsMonday", [v]));
    const mondayish = () => { const t = int(12); if (t === 0) return ymd(int(1500)); if (t === 1) return pick([null, 42, "junk", "2026-02-30", { a: 1 }, "x".repeat(60), ["2026-01-05"]]); return mon(int(260)); };
    const listOf = (max) => { const out = [], k = int(max + 1); for (let q = 0; q < k; q++) out.push(mondayish()); return out; };
    const blobOf = () => {
      const b = { surgeons: [] }, t = int(10);
      if (t !== 0) b.backupMondays = pick([listOf(8), listOf(8), listOf(8), [], null, "2026-01-05", { a: 1 }]);
      if (t !== 1) b.fierceBackup = pick([listOf(8), listOf(8), listOf(8), [], null, 7]);
      return pick([b, b, b, b, b, null, "x"]);
    };
    const copyOf = () => pick([undefined, undefined, null, "x", { eastPrimary: listOf(5), eastBackup: listOf(5), readAt: "2026-1" + int(3) + "-0" + (1 + int(9)) + "T10:30:0" + int(10) + ".000Z", dropped: int(3) },
      { eastPrimary: listOf(3), eastBackup: "x", readAt: "2026-11-01T00:00:00.000Z" }, { eastPrimary: [], eastBackup: [] }, { eastPrimary: listOf(2), eastBackup: listOf(2), readAt: "" }]);
    const listWeeks = (key) => {
      const out = [], k = int(14), base = int(200);
      for (let q = 0; q < k; q++) {
        const d = { dayCall: "s2" };
        if (rnd() < 0.25) d.isBackup = true;
        if (rnd() < 0.25) d.isFierceBackup = pick([true, true, false]);
        if (rnd() < 0.05) d.isForecast = true;
        const c = copyOf(); if (c !== undefined) d.eastLists = c;
        const r = { data: d }; r[key] = mon(base + q + (rnd() < 0.15 ? int(5) : 0));
        if (key === "week_monday") r.fetched_at = "2026-11-0" + (1 + int(9)) + "T10:30:00+00:00";
        out.push(r);
      }
      if (rnd() < 0.1) out.push(null);
      if (rnd() < 0.05) { const r = { data: {} }; r[key] = "bad"; out.push(r); }
      return out;
    };
    for (let t = 0; t < 600; t++) {
      const blob = blobOf();
      same("eastListsFromBlob", [blob]);
      const read = ef.eastListsFromBlob(clone(blob));
      const cachedRows = listWeeks("week_monday"), fetched = listWeeks("weekMonday"), today = ymd(int(1500)), from = pick([mon(int(260)), mon(int(260)), null, "bad"]);
      same("eastCachedLists", [pick([cachedRows, fetched, null])]);
      const cachedCopy = ef.eastCachedLists(cachedRows);
      // a read that holds most of what the cache holds, so the lost-week / healthy branches are reached, not only the key problems
      const near = cachedCopy ? { eastPrimary: cachedCopy.eastPrimary.filter(() => rnd() < 0.8).concat(rnd() < 0.3 ? [mon(int(260))] : []).sort(), eastBackup: cachedCopy.eastBackup.filter(() => rnd() < 0.8).sort(), problems: [], dropped: [] } : read;
      const reads = [read, near, near, null, "x", { eastPrimary: [], eastBackup: [], problems: [], dropped: [] }, { eastPrimary: null, eastBackup: [], problems: [], dropped: [] }];
      const known = pick([fetched.concat(cachedRows), cachedRows, fetched, null]);
      const todays = [today, today, null, "bad", "2026-02-30"];
      const rd = pick(reads), td = pick(todays), cc = pick([cachedCopy, cachedCopy, null]);
      same("eastListsGuard", [rd, cc, known, td]);
      let g = null; try { g = ef.eastListsGuard(clone(rd), clone(cc), clone(known), td); } catch (e) { g = null; }
      ((g && g.problems) || []).concat([null, { list: "backupMondays", why: "missing" }, { list: "fierceBackup", why: "not-array" }, { list: "x", why: "lost-week" }]).forEach((p) => same("eastListsGuardText", [p]));
      same("eastListsPlan", [pick([{ weeks: fetched, fetchedAt: "2026-11-23T10:30:08.000Z", lists: pick([read, near, near, undefined, null]) }, null, {}]), cachedRows, td, from]);
      same("eastAttachLists", [fetched, pick([cachedCopy, { eastPrimary: listOf(3).filter((x) => typeof x === "string"), eastBackup: listOf(3).filter((x) => typeof x === "string"), readAt: "2026-11-23T10:30:08.000Z", dropped: 1 }, null, "x", { eastPrimary: [] }])]);
    }
    // 7. the three Davenport reads: the same requests in the same order and the same result (fetchedAt aside), failures alike
    const RAW = ef.EAST_PROJECT.url + "/rest/v1/";
    const respond = (sc, p) => {
      const parts = p.split("?"), table = parts[0], q = new URLSearchParams(parts[1] || "");
      if (table === "schedule_weeks") {
        if (sc.weeksStatus !== 200) return { status: sc.weeksStatus, body: "boom" };
        const lim = q.getAll("week_monday");
        return { status: 200, body: sc.weeks.filter((r) => r.week_monday >= lim[0].slice(4) && r.week_monday <= lim[1].slice(4)) };
      }
      if (table === "call_schedule_data") {
        const surgeons = [{ id: "s6", name: "FAK" }, { id: "s2", name: "MAB" }, { id: "s3", name: "bda" }];
        // Prompt 34: the same blob carries the two week lists (sc.lists: both, one, junk, a non-array, or none) - the
        // result's `lists` must come out the same from both readers, whatever the roster variant
        if (sc.roster === "missing") return { status: 200, body: [] };
        if (sc.roster === "string") return { status: 200, body: [{ data: J(Object.assign({ surgeons }, sc.lists || {})) }] };
        if (sc.roster === "badjson") return { status: 200, body: [{ data: "{bad" }] };
        if (sc.roster === "none") return { status: 200, body: [{ data: Object.assign({}, sc.lists || {}) }] };
        if (sc.roster === "fail") return { status: 503, body: "down" };
        return { status: 200, body: [{ data: Object.assign({ surgeons }, sc.lists || {}) }] };
      }
      if (table === "time_off") {
        if (sc.timeOffStatus === "nonarray") return { status: 200, body: { x: 1 } };
        if (sc.timeOffStatus !== 200) return { status: sc.timeOffStatus, body: "nope" };
        return { status: 200, body: sc.timeOff };
      }
      return { status: 404, body: "no table" };
    };
    for (let t = 0; t < 120; t++) {
      const base = int(150) - 10, len = int(40);
      const sc = {
        weeks: Array.from({ length: 30 }, (_, q) => ({ week_monday: mon(base - 5 + q * (rnd() < 0.9 ? 1 : 2)), data: rnd() < 0.2 ? J({ dayCall: "s6" }) : { dayCall: pick(["s6", "s2"]) } })),
        roster: pick(["ok", "ok", "ok", "string", "missing", "badjson", "none", "fail"]),
        weeksStatus: pick([200, 200, 200, 200, 200, 500]),
        timeOffStatus: pick([200, 200, 200, 200, 500, "nonarray"]),
        timeOff: Array.from({ length: int(6) }, () => toRow()).filter(Boolean),
        lists: pick([undefined, { backupMondays: listOf(8), fierceBackup: listOf(8) }, { backupMondays: listOf(8), fierceBackup: listOf(8) }, { backupMondays: listOf(5) }, { backupMondays: "2026-01-05", fierceBackup: [] }, { backupMondays: null, fierceBackup: { a: 1 } }]),
      };
      const from = pick([mon(base), mon(base), "2026-1-5"]), to = mon(base + len);
      const opts = pick([undefined, {}, { vacationCodes: ["FAK"] }, { codes: ["FAK"], vacationCodes: ["fak", "XYZ"] }, { codes: ["mab"] },
        { vacationCodes: ["FAK"], vacationsTo: pick([null, "bad", ymd(idx(to) + 5), ymd(idx(to) + 6), ymd(idx(to) + 400)]) }]);
      const efCalls = [], mCalls = [];
      const realFetch = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        const p = String(url).slice(RAW.length);
        efCalls.push(((init && init.method) || "GET") + " " + p);
        const r = respond(sc, p), text = typeof r.body === "string" ? r.body : J(r.body);
        return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => text, json: async () => JSON.parse(text) };
      };
      let a, b;
      try { a = await ef.fetchEastWeeks(from, to, clone(opts)); } catch (e) { a = "throws"; } finally { globalThis.fetch = realFetch; }
      const getJson = async (p) => { mCalls.push("GET " + p); const r = respond(sc, p); if (r.status < 200 || r.status >= 300) throw new Error("HTTP " + r.status); if (!Array.isArray(r.body)) throw new Error("non-array"); return clone(r.body); };
      try { b = await M.eastFetchWeeks(from, to, clone(opts), getJson); } catch (e) { b = "throws"; }
      const strip = (x) => { if (!x || typeof x !== "object") return x; const c = clone(x); delete c.fetchedAt; if (c.vacationsError) c.vacationsError = "error"; return c; };
      note("fetch " + from + ".." + to + " " + J(opts), J(strip(b)), J(strip(a)));
      note("requests " + from + ".." + to, J(mCalls), J(efCalls));
      if (b && typeof b === "object" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(b.fetchedAt)) mm.push("eastFetchWeeks: fetchedAt is not an ISO stamp: " + b.fetchedAt);
    }
    // 8. Central today (helpers.js todayCentral reads toLocaleDateString en-CA, America/Chicago) - both DST days, year ends
    const inst = [];
    for (let h = 0; h < 96; h++) inst.push(Date.UTC(2026, 2, 7, h), Date.UTC(2026, 9, 31, h), Date.UTC(2026, 11, 31, h), Date.UTC(2027, 2, 13, h));
    for (let t = 0; t < 400; t++) inst.push(Date.UTC(2025, 0, 1) + int(6 * 365) * 86400000 + int(86400) * 1000);
    inst.forEach((ms) => note("centralYmd " + new Date(ms).toISOString(), J(M.centralYmd(new Date(ms))), J(new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Chicago" }))));
    const off = [new Date(2026, 0, 15).getTimezoneOffset(), new Date(2026, 6, 15).getTimezoneOffset()];
    process.stdout.write(J({ off, n, count: mm.length, mismatches: mm.slice(0, 8), digest: crypto.createHash("sha256").update(outs.join("\n")).digest("hex") }));
  } catch (e) { process.stdout.write(J({ error: String(e && e.stack || e).slice(0, 600) })); }
}
const ER_CHILD = "const ER_API = " + JSON.stringify(ER_API) + ";\n(" + erParityChild.toString() + ")();";
const ER_ZONES = [["UTC", [0, 0]], ["America/Chicago", [360, 300]], ["Asia/Tokyo", [-540, -540]], ["Pacific/Kiritimati", [-840, -840]], ["Pacific/Pago_Pago", [660, 660]], ["Australia/Lord_Howe", [-660, -630]]];
const erInZone = (tz, mutant) => {
  const r = cp.spawnSync(process.execPath, ["-e", ER_CHILD, ROOT].concat(mutant ? ["mutant"] : []), { env: Object.assign({}, process.env, { TZ: tz }), encoding: "utf8", maxBuffer: 1 << 24, timeout: 300000 });
  assert.strictEqual(r.status, 0, "the " + tz + " child ran: " + String(r.stderr || "").slice(0, 400));
  const out = JSON.parse(r.stdout);
  assert.ok(!out.error, tz + ": " + out.error);
  return out;
};
check("A2 (critic A9): behaviour equality - the @eastRefresh mirror equals east-feed.js (eastRefreshWindows / efMonday / the date steps every day 2025-10-02..2031-03-15, eastMergeRanges, vacationsFromTimeOff, attachVacationsToWeeks, keepCachedVacations, planVacationCache, eastVacations, toEastFeedRows, coverageOf, efIsForecastRow, eastExtraWeeks, eastResolveFakId, fetchEastWeeks' three reads request for request) and centralYmd equals todayCentral's reading, in child processes under UTC, America/Chicago, Asia/Tokyo, Pacific/Kiritimati (+14), Pacific/Pago_Pago (-11) and Australia/Lord_Howe (+10:30 / +11); the mirror's own output is identical in all six", () => {
  const digests = [];
  ER_ZONES.forEach(([tz, off]) => {
    const out = erInZone(tz, false);
    assert.deepStrictEqual(out.off, off, "the child really runs in " + tz + " (its January / July offsets)");
    assert.ok(out.n > 10000, tz + ": the battery is real (" + out.n + " comparisons)");
    assert.deepStrictEqual(out.mismatches, [], tz + ": " + out.count + " mismatch(es)");
    digests.push([tz, out.digest]);
  });
  digests.forEach(([tz, d]) => assert.strictEqual(d, digests[0][1], "the mirror's output under " + tz + " equals its output under " + digests[0][0] + " (UTC arithmetic: no zone dependence)"));
});
check("A2 (critic A9): the time-zone variants have teeth - a mutant mirror with a local getDay() in efMonday is caught under America/Chicago and Pacific/Pago_Pago (west of UTC) and passes under UTC (where local = UTC), so the zones, not luck, carry the proof", () => {
  assert.ok(/d\.getUTCDay\(\)/.test(blockOf(erSrc, "east-feed-refresh", "eastRefresh")), "efMonday reads getUTCDay() (the mutation target)");
  ["America/Chicago", "Pacific/Pago_Pago"].forEach((tz) => assert.ok(erInZone(tz, true).count > 0, "the mutant is caught under " + tz));
  assert.strictEqual(erInZone("UTC", true).count, 0, "under UTC the mutant is indistinguishable (local = UTC)");
});
// The app's own predicate and expression, evaluated as written in index-source.html.
const appEastVacationPerson = (() => { const m = /function eastVacationPerson\(s, ef\) \{\n[^\n]*\n\}/.exec(appSrc); return m ? new Function(m[0] + "\nreturn eastVacationPerson;")() : null; })();
const APP_CODES_LINES = "      const vacationCodes = surgeons.filter(s => {\n        const ef = surgeonRules && surgeonRules[s.id] && surgeonRules[s.id].eastFeed;\n        return eastVacationPerson(s, ef);\n      }).map(s => String(s.code).toUpperCase());";
check("A2: eastFeedPerson / eastVacationCodes = the in-app refresh's vacationCodes (the app's eastVacationPerson over its roster, in roster order, upper-cased) and @eastCalendar's eastFeedPerson, over a roster family (Khan, Fierce's derived-weeks feature, an outside surgeon, no code, an inactive East person, lower-case codes)", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  assert.ok(appEastVacationPerson, "index-source.html's eastVacationPerson is found");
  assert.ok(appSrc.includes(APP_CODES_LINES), "the in-app refresh still computes vacationCodes with exactly these lines");
  const appCodes = new Function("surgeons", "surgeonRules", "eastVacationPerson", APP_CODES_LINES + "\nreturn vacationCodes;");
  const rosters = [
    [{ id: "s1", code: "FAK" }, { id: "s2", code: "MAB" }, { id: "s5", code: "NF" }],
    [{ id: "s1", code: "fak", active: false }, { id: "x1", code: "LOC", type: "external" }, { id: "s3", code: "" }, { id: "s4", code: "afp" }],
    [],
  ];
  const rules = [
    { s1: { eastFeed: { enabled: true, eastBlocksPrimary: true, eastBlocksBackup: false } }, s5: { eastFeed: { enabled: true } } },
    { s1: { eastFeed: { enabled: true, eastBlocksPrimary: true } }, x1: { eastFeed: { enabled: true, eastBlocksPrimary: true } }, s3: { eastFeed: { enabled: true, eastBlocksBackup: true } }, s4: { eastFeed: { enabled: true, eastBlocksBackup: true } } },
    {}, null,
  ];
  rosters.forEach((ro) => rules.forEach((sr) => {
    assert.deepStrictEqual(ER.eastVacationCodes(ro, sr), appCodes(ro, sr, appEastVacationPerson), "codes for " + JSON.stringify([ro, sr]).slice(0, 160));
    ro.forEach((s) => {
      const efx = sr && sr[s.id] && sr[s.id].eastFeed;
      assert.strictEqual(ER.eastFeedPerson(s, efx), appEastVacationPerson(s, efx), "predicate for " + JSON.stringify(s));
      if (eastApi) assert.strictEqual(ER.eastFeedPerson(s, efx), eastApi.eastFeedPerson(s, efx), "= @eastCalendar's eastFeedPerson for " + JSON.stringify(s));
    });
  }));
  assert.deepStrictEqual(ER.eastVacationCodes(rosters[1], rules[1]), ["FAK", "AFP"], "an inactive East person is still read (the in-app refresh reads him too); the outside surgeon and the empty code are not");
});
const RULES_SRC = read("rules.js");
check("A2: eastTrailingRoles = rules.js buildContext's reading (groupRules.dayBeforeRules.trailingEdgeRoles, default [\"primary\"])", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  // (11/11, the re-check of Prompt 34's fixes: a value that is no list reads as the default on BOTH sides - rules.js reads
  // it once, in buildContext, and the planner in helpers.js the same way)
  assert.ok(RULES_SRC.includes("  var dayBefore = groupRules.dayBeforeRules || {};") && RULES_SRC.includes("    trailingEdgeRoles: Array.isArray(dayBefore.trailingEdgeRoles) ? dayBefore.trailingEdgeRoles : [\"primary\"],"), "rules.js still reads the trailing-edge roles this way");
  assert.ok(read("helpers.js").includes("  var trailing = groupRules.dayBeforeRules && Array.isArray(groupRules.dayBeforeRules.trailingEdgeRoles) ? groupRules.dayBeforeRules.trailingEdgeRoles : [\"primary\"];"), "...and so does the planner (helpers.js)");
  ["backup", "primary", 7, true, { primary: true }, null].forEach((bad) => assert.deepStrictEqual(ER.eastTrailingRoles({ dayBeforeRules: { trailingEdgeRoles: bad } }), ["primary"], "a value that is no list (" + JSON.stringify(bad) + ") reads as the default"));
  assert.deepStrictEqual(ER.eastTrailingRoles(null), ["primary"]);
  assert.deepStrictEqual(ER.eastTrailingRoles(undefined), ["primary"]);
  assert.deepStrictEqual(ER.eastTrailingRoles({}), ["primary"]);
  assert.deepStrictEqual(ER.eastTrailingRoles({ dayBeforeRules: {} }), ["primary"]);
  assert.deepStrictEqual(ER.eastTrailingRoles({ dayBeforeRules: { trailingEdgeRoles: ["primary", "backup"] } }), ["primary", "backup"]);
  assert.deepStrictEqual(ER.eastTrailingRoles({ dayBeforeRules: { trailingEdgeRoles: [] } }), [], "an empty list is the scheduler's choice (no trailing edge)");
});
check("A2 (critic A7): eastVacationReadGuard - the vacation leg is trusted only when the time_off read worked, every code resolved, and no code answered 0 ranges while the cache holds ranges of it inside the read's window [from, vacationsTo]; a cached range outside that window, an empty cache or a non-empty answer passes; no codes -> nothing to guard", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  const cache = [
    { week_monday: "2026-08-03", data: { vacations: [{ code: "FAK", start: "2026-08-03", end: "2026-08-07" }] } },
    { week_monday: "2026-10-26", data: { vacations: [{ code: "FAK", start: "2026-10-26", end: "2026-10-29" }, { code: "MAB", start: "2026-10-27", end: "2026-10-28" }] } },
    { week_monday: "2026-11-02", data: { isForecast: true, vacations: [{ code: "XYZ", start: "2026-11-03", end: "2026-11-04" }] } },
  ];
  const feed = (over) => Object.assign({ weeks: [], vacations: { FAK: [{ start: "2026-10-26", end: "2026-10-30" }] }, vacationsError: null, vacationsTo: "2028-04-17", vacationCodesUnresolved: [] }, over);
  const g = (f, codes, from) => ER.eastVacationReadGuard(f, cache, codes, from || "2026-09-14");
  assert.deepStrictEqual(g(feed(), ["FAK"]), { ok: true, problems: [] }, "a normal read");
  const empty = g(feed({ vacations: { FAK: [] } }), ["FAK"]);
  assert.strictEqual(empty.ok, false, "0 ranges while the cache holds 2026-10-26..29 in the window -> not trusted");
  assert.deepStrictEqual(empty.problems, [{ code: "FAK", why: "empty-while-cached", cached: 1 }]);
  assert.strictEqual(g(feed({ vacations: { FAK: [] } }), ["FAK"], "2026-11-02").ok, true, "the cached range ends before the read's window -> a real 'no vacations' (passes)");
  assert.strictEqual(g(feed({ vacations: { FAK: [] }, vacationsTo: "2026-10-25" }), ["FAK"]).ok, true, "the cached range starts after the read's horizon -> passes");
  assert.strictEqual(ER.eastVacationReadGuard(feed({ vacations: { FAK: [] } }), [], ["FAK"], "2026-09-14").ok, true, "an empty cache -> passes");
  assert.deepStrictEqual(g(feed({ vacations: null, vacationsError: "east-feed: GET time_off failed: HTTP 500" }), ["FAK"]).problems, [{ code: null, why: "read-failed", detail: "east-feed: GET time_off failed: HTTP 500" }], "a failed read");
  assert.deepStrictEqual(g(feed({ vacations: null, vacationCodesUnresolved: ["FAK"] }), ["fak"]).problems, [{ code: "FAK", why: "unresolved" }], "an unresolved code (the codes compared upper-cased)");
  assert.deepStrictEqual(g(feed({ vacations: { FAK: [] } }), ["FAK", "MAB"]).problems.map((p) => p.code + ":" + p.why), ["FAK:empty-while-cached", "MAB:missing"], "per code: FAK empty while cached, MAB asked but no list came back");
  assert.deepStrictEqual(g(feed({ vacations: { FAK: [{ start: "2026-10-26", end: "2026-10-30" }], MAB: [] } }), ["FAK", "MAB"]).problems, [{ code: "MAB", why: "empty-while-cached", cached: 1 }], "the other code's empty answer trips on its own cached range");
  assert.deepStrictEqual(g(feed({ vacations: { XYZ: [] } }), ["XYZ"]), { ok: true, problems: [] }, "a forecast row's entries are not cache (eastVacations skips them)");
  assert.deepStrictEqual(g(feed({ vacations: null }), []), { ok: true, problems: [] }, "no codes -> nothing asked, nothing to guard");
  empty.problems.concat([{ code: null, why: "read-failed", detail: "HTTP 500" }, { code: "FAK", why: "unresolved" }, { code: "MAB", why: "missing" }]).forEach((p) => {
    const t = ER.eastGuardText(p);
    assert.ok(typeof t === "string" && t.length > 20 && t.length <= 200, "a guard text for " + p.why + " (<= 200 characters): " + t);
    assert.ok(/kept/.test(t) && /no review (is )?reset/.test(t), "it says the cache is kept and no review is reset: " + t);
    if (p.code) assert.ok(t.indexOf(p.code) >= 0, "it names the code: " + t);
  });
});
// Prompt 31 Part A review (10/18): the guard's window EDGES - the same fixtures as test/east-feed.test.js's, against the server's
// copy. A cached range that straddles from (09-14: a vacation over the main window's Monday, held by the week before the window
// too) or vacationsTo, or touches an edge with its last / first day, keeps the cache; one ending the day before from or starting the
// day after vacationsTo does not count. Every fixture above kept its cached ranges wholly inside or wholly outside the window, so
// the mutants r.start >= from, r.end <= to, r.end > from and r.start < to - applied to BOTH copies (the equality check below
// compares the two copies, so a mutant in both passes it) - survived every suite.
check("A2 review (10/18, critic A7): eastVacationReadGuard at the window's edges - a cached range straddling from or vacationsTo, or ending ON from / starting ON vacationsTo, keeps the cache (empty-while-cached, cached 1); one ending the day before from or starting the day after vacationsTo is trusted; a range over the whole window, or straddling from with no vacationsTo, keeps it", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  const FROM = "2026-09-14", TO = "2028-04-17";
  const feed = (over) => Object.assign({ weeks: [], vacations: { FAK: [] }, vacationsError: null, vacationsTo: TO, vacationCodesUnresolved: [] }, over);
  const held = (mondays, start, end) => mondays.map((m) => ({ week_monday: m, data: { vacations: [{ code: "FAK", start, end }] } }));
  const g = (cache, over) => ER.eastVacationReadGuard(feed(over), cache, ["FAK"], FROM);
  const KEPT = { ok: false, problems: [{ code: "FAK", why: "empty-while-cached", cached: 1 }] }, TRUSTED = { ok: true, problems: [] };
  assert.deepStrictEqual(g(held(["2026-09-07", "2026-09-14"], "2026-09-10", "2026-09-16")), KEPT, "FAK 09-10..09-16 straddles from 09-14 (held by 09-07 and 09-14), Davenport answers [] -> not trusted");
  assert.deepStrictEqual(g(held(["2026-09-07"], "2026-09-10", "2026-09-16")), KEPT, "held by the week before the window alone -> not trusted (ranges count, not weeks)");
  assert.deepStrictEqual(g(held(["2026-09-07", "2026-09-14"], "2026-09-10", "2026-09-14")), KEPT, "its last day IS from -> not trusted");
  assert.deepStrictEqual(g(held(["2026-09-07"], "2026-09-08", "2026-09-13")), TRUSTED, "it ends the day before from -> trusted (the read could not see it)");
  assert.deepStrictEqual(g(held(["2027-04-05"], "2028-04-15", "2028-04-20")), KEPT, "it straddles vacationsTo -> not trusted");
  assert.deepStrictEqual(g(held(["2027-04-05"], "2028-04-17", "2028-04-20")), KEPT, "its first day IS vacationsTo -> not trusted");
  assert.deepStrictEqual(g(held(["2027-04-05"], "2028-04-18", "2028-04-20")), TRUSTED, "it starts the day after vacationsTo -> trusted (past the read's horizon)");
  assert.deepStrictEqual(g(held(["2026-09-07", "2026-09-14"], "2026-09-01", "2028-05-01")), KEPT, "it spans the whole window -> not trusted");
  assert.deepStrictEqual(g(held(["2026-09-07", "2026-09-14"], "2026-09-10", "2026-09-16"), { vacationsTo: null }), KEPT, "no vacationsTo: the range straddling from still counts");
});
// Prompt 31 Part A (A3, 10/16): the in-app refresh runs the same silent-empty guard - east-feed.js eastVacationReadGuard /
// eastGuardText, the client's copy - so the two refreshes trust (and word) a Davenport read alike: behaviour equality on the
// fixtures above and on 3000 generated cases (codes, caches with forecast rows and junk, empty / failed / unresolved reads,
// windows); string comparisons only, so no time-zone variant is needed.
check("A3 (critic A7): the @eastRefresh guard equals east-feed.js eastVacationReadGuard / eastGuardText (the in-app refresh's) on fixtures and 3000 generated reads", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  assert.strictEqual(typeof ef.eastVacationReadGuard, "function", "east-feed.js exports eastVacationReadGuard");
  assert.strictEqual(typeof ef.eastGuardText, "function", "east-feed.js exports eastGuardText");
  let seed = 3131;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const day = () => "2026-" + String(1 + Math.floor(rnd() * 12)).padStart(2, "0") + "-" + String(1 + Math.floor(rnd() * 28)).padStart(2, "0");
  const range = () => { const a = day(), b = day(); return a <= b ? { start: a, end: b } : { start: b, end: a }; };
  const CODES = ["FAK", "MAB", "fak", "NF", ""];
  let compared = 0;
  for (let i = 0; i < 3000; i++) {
    const cache = Array.from({ length: Math.floor(rnd() * 4) }, () => ({ week_monday: day(), data: Object.assign(rnd() < 0.15 ? { isForecast: true } : {}, { vacations: rnd() < 0.1 ? "junk" : Array.from({ length: Math.floor(rnd() * 3) }, () => Object.assign({ code: pick(CODES) }, range())) }) }));
    const codes = Array.from({ length: Math.floor(rnd() * 3) }, () => pick(CODES));
    const vac = rnd() < 0.2 ? null : {};
    if (vac) codes.forEach(c => { if (c && rnd() < 0.8) vac[c.toUpperCase()] = rnd() < 0.5 ? [] : [range()]; });
    const feed = rnd() < 0.05 ? null : { weeks: [], vacations: vac, vacationsError: rnd() < 0.1 ? "east-feed: GET time_off failed: HTTP " + pick([401, 500, 503]) : null, vacationsTo: rnd() < 0.2 ? null : day(), vacationCodesUnresolved: rnd() < 0.15 ? [pick(CODES)] : [] };
    const from = rnd() < 0.1 ? null : day();
    const a = ER.eastVacationReadGuard(feed, cache, codes, from), b = ef.eastVacationReadGuard(feed, cache, codes, from);
    assert.deepStrictEqual(a, b, "case " + i + ": " + JSON.stringify({ feed, cache, codes, from }));
    a.problems.forEach(p => assert.strictEqual(ER.eastGuardText(p), ef.eastGuardText(p), "the guard text of " + JSON.stringify(p)));
    compared++;
  }
  [null, undefined, { why: "read-failed" }, { code: "FAK", why: "other", cached: 2 }].forEach(p => assert.strictEqual(ER.eastGuardText(p), ef.eastGuardText(p), "the guard text of " + JSON.stringify(p)));
  assert.strictEqual(compared, 3000);
});
check("A2 (report section 3, critic A12): the warning days - eastNewRanges keeps the derived rows that are not exactly a range the cache held before (and end today or later); eastShortDays keeps the days silvis_vacation_short_days lists inside a new range with that person off through a derived row only; eastHeldDays lists the published days he holds inside a new range plus a trailing-edge-role day before it; dates only, sorted, from today", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  const roster = [{ id: "s1", code: "FAK" }, { id: "s2", code: "MAB" }];
  const before = [{ week_monday: "2026-10-26", data: { vacations: [{ code: "FAK", start: "2026-10-26", end: "2026-10-29" }, { code: "FAK", start: "2026-12-21", end: "2026-12-31" }] } }];
  const derived = [{ person_id: "s1", start_date: "2026-10-26", end_date: "2026-10-30" }, { person_id: "s1", start_date: "2026-12-21", end_date: "2026-12-31" }, { person_id: "s1", start_date: "2026-09-01", end_date: "2026-09-04" }, { person_id: "s9", start_date: "2026-11-02", end_date: "2026-11-03" }];
  const nr = ER.eastNewRanges(derived, before, roster, "2026-10-16");
  assert.deepStrictEqual(nr, [{ person_id: "s1", start: "2026-10-26", end: "2026-10-30" }, { person_id: "s9", start: "2026-11-02", end: "2026-11-03" }], "the changed range and a person the roster cannot map (no 'before' for him); the unchanged range and the past one are not new");
  const short = [{ day: "2026-10-27", derived_only_ids: ["s1"] }, { day: "2026-10-28", derived_only_ids: [] }, { day: "2026-10-29", derived_only_ids: ["s2"] }, { day: "2026-11-20", derived_only_ids: ["s1"] }, { day: "2026-12-22", derived_only_ids: ["s1"] }];
  assert.deepStrictEqual(ER.eastShortDays(short, nr.slice(0, 1)), ["2026-10-27"], "only a day inside the new range with him off through the derived row alone");
  const sched = [{ day: "2026-10-25", primary_id: "s1", backup_id: "s3" }, { day: "2026-10-28", primary_id: "s2", backup_id: "s1" }, { day: "2026-10-29", primary_id: "s2", backup_id: "s3" }, { day: "2026-12-22", primary_id: "s1", backup_id: "s2" }];
  assert.deepStrictEqual(ER.eastHeldDays(nr.slice(0, 1), sched, ["primary"], "2026-10-16"), ["2026-10-25", "2026-10-28"], "his backup day inside the range and his primary the day before");
  assert.deepStrictEqual(ER.eastHeldDays(nr.slice(0, 1), [{ day: "2026-10-25", primary_id: "s2", backup_id: "s1" }], ["primary"], "2026-10-16"), [], "a BACKUP the day before is no trailing edge by default");
  assert.deepStrictEqual(ER.eastHeldDays(nr.slice(0, 1), [{ day: "2026-10-25", primary_id: "s2", backup_id: "s1" }], ["primary", "backup"], "2026-10-16"), ["2026-10-25"], "... unless the scheduler's trailing-edge roles include backup");
  assert.deepStrictEqual(ER.eastHeldDays(nr.slice(0, 1), sched, ["primary"], "2026-10-26"), ["2026-10-28"], "days before today are not listed");
  assert.deepStrictEqual(ER.eastHeldSpan(nr.slice(0, 1)), { from: "2026-10-25", to: "2026-10-30" }, "the schedule read covers the day before the first start through the last end");
  assert.strictEqual(ER.eastHeldSpan([]), null);
});
check("A2: eastCacheAfter = the cache after a merge-duplicates upsert on week_monday (the planned rows replace their weeks, new weeks join, sorted); eastRangeRows reads the merged ranges per East person (the dryRun's planned picture)", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  const after = ER.eastCacheAfter([{ week_monday: "2026-10-26", data: { a: 1 }, fetched_at: "x" }, { week_monday: "2026-10-12", data: { b: 1 }, fetched_at: "y" }], [{ week_monday: "2026-10-26", data: { a: 2 }, fetched_at: "z" }, { week_monday: "2026-11-02", data: { c: 1 }, fetched_at: "z" }]);
  assert.deepStrictEqual(after.map((r) => r.week_monday + ":" + JSON.stringify(r.data) + ":" + r.fetched_at), ["2026-10-12:{\"b\":1}:y", "2026-10-26:{\"a\":2}:z", "2026-11-02:{\"c\":1}:z"]);
  const rows = ER.eastRangeRows([{ week_monday: "2026-10-26", data: { vacations: [{ code: "FAK", start: "2026-10-26", end: "2026-10-29" }, { code: "fak", start: "2026-10-30", end: "2026-10-30" }] } }], [{ id: "s1", code: "FAK" }, { id: "s2", code: "MAB" }], { s1: { eastFeed: { enabled: true, eastBlocksPrimary: true } } });
  assert.deepStrictEqual(rows, [{ person_id: "s1", start_date: "2026-10-26", end_date: "2026-10-30" }], "merged (touching ranges are one), East people only");
});

/* ---- the real handler, types stripped, against a fake Silvis + a fake Davenport ---- */
const ER_URL = "https://fake-project.supabase.test";
const ER_DAV = ef.EAST_PROJECT.url;
const ER_KEY = "service-role-key-for-tests";
const ER_NOW = "2026-10-16T10:30:00.000Z";   // the cron's minute: 05:30 CDT
const erClone = (x) => JSON.parse(JSON.stringify(x));
const erMon = (k) => ef.efFmt(ef.efAddD(ef.efParse("2025-12-29"), 7 * k));   // Davenport's first week + k weeks
let ER_JS = null;
function erHandlerJs() {
  if (ER_JS) return ER_JS;
  const { stripTypeScriptTypes } = require("node:module");
  assert.strictEqual(typeof stripTypeScriptTypes, "function", "Node's stripTypeScriptTypes runs the TypeScript handler here");
  const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
  assert.ok(imp.test(erSrc), "the one import is the std serve");
  assert.strictEqual((erSrc.match(/^import /mg) || []).length, 1, "no other import");
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { const t = typeof rest[0] === "string" ? rest[0] : rest[0] && rest[0].type; if (t === "ExperimentalWarning") return; return orig.call(process, w, ...rest); };
  try { ER_JS = stripTypeScriptTypes(erSrc.replace(imp, "")); } finally { process.emitWarning = orig; }
  return ER_JS;
}
function erFakeDate(iso) {
  const FIXED = Date.parse(iso), RealDate = Date;
  return class FakeDate extends RealDate { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
}
function erHandler(env, w, nowIso, patch) {
  let handler = null;
  const say = (...a) => w.logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  const Deno = { env: { get: (k) => (Object.prototype.hasOwnProperty.call(env, k) ? env[k] : undefined) } };
  const js = patch ? patch(erHandlerJs()) : erHandlerJs();
  new Function("Deno", "serve", "fetch", "console", "Date", js)(Deno, (h) => { handler = h; }, erFetch(w), { log: say, warn: say, error: say, info: say }, erFakeDate(nowIso));
  assert.strictEqual(typeof handler, "function", "the handler registered with serve");
  return handler;
}
const ER_DAV_WEEKS = Array.from({ length: 46 }, (_, k) => ({ week_monday: erMon(k), data: { dayCall: ["s2", "s6", "s3", "s4"][k % 4], nights: { mon: "s6", tue: "s2", wed: "s3", thu: "s4", wknd: "s5" }, off: "s7", isBackup: k === 40, isFierceBackup: false, holidayCoverage: null } }));
const erCachedVac = (m) => (m === "2026-08-03" ? [{ code: "FAK", start: "2026-08-03", end: "2026-08-07" }] : m === "2026-10-26" ? [{ code: "FAK", start: "2026-10-26", end: "2026-10-29" }] : m === "2026-11-09" ? [{ code: "FAK", start: "2026-12-21", end: "2026-12-31" }] : []);
function erWorld(over) {
  const w = Object.assign({
    blob: {
      roster: [["s1", "Khan", "FAK"], ["s2", "Burchett", "MAB"], ["s3", "Acton", "BDA"], ["s4", "Philip", "AFP"], ["s5", "Fierce", "NF"], ["s6", "Sarkar", "SRK"]].map(([id, name, code]) => ({ id, name, code, active: true })),
      surgeonRules: { s1: { eastFeed: { enabled: true, eastBlocksPrimary: true, eastBlocksBackup: false } }, s5: { eastFeed: { enabled: true } } },
      groupRules: { vacations: { minSurgeonsAround: 2 } },
    },
    // the cache: Mondays 2026-06-01 .. 2026-11-09, an older payload (dayCall s3), FAK's ranges as an earlier refresh left them
    cache: Array.from({ length: 24 }, (_, i) => { const m = erMon(22 + i); return { week_monday: m, data: Object.assign({}, ER_DAV_WEEKS[22 + i].data, { dayCall: "s3", vacations: erCachedVac(m) }), fetched_at: "2026-10-10T12:00:00+00:00" }; }),
    forecast: ["2026-11-02", "2026-11-16", "2026-12-07"].map((m) => ({ week_monday: m, data: { isForecast: true, runs: 100 } })),
    reviews: [{ person_id: "s1", start: "2026-10-26", end: "2026-10-29", decision: "away" }, { person_id: "s1", start: "2026-08-03", end: "2026-08-07", decision: "home" }, { person_id: "s1", start: "2026-12-21", end: "2026-12-31", decision: "home" }],
    schedule: [{ day: "2026-10-25", primary_id: "s1", backup_id: "s3" }, { day: "2026-10-28", primary_id: "s2", backup_id: "s1" }, { day: "2026-10-29", primary_id: "s2", backup_id: "s3" }, { day: "2026-12-22", primary_id: "s1", backup_id: "s2" }],
    shortDays: [{ day: "2026-10-27", around: 1, active: 6, minimum: 2, off_ids: ["s1", "s2", "s3", "s4"], derived_only_ids: ["s1"] }, { day: "2026-10-28", around: 1, active: 6, minimum: 2, off_ids: ["s1", "s2", "s3", "s4"], derived_only_ids: [] }, { day: "2026-11-20", around: 1, active: 6, minimum: 2, off_ids: ["s1", "s2", "s3", "s4"], derived_only_ids: ["s1"] }],
    davWeeks: ER_DAV_WEEKS,
    davRoster: [{ id: "s2", name: "MAB" }, { id: "s3", name: "BDA" }, { id: "s4", name: "AFP" }, { id: "s5", name: "NF" }, { id: "s6", name: "FAK" }, { id: "s7", name: "XYZ" }],
    davTimeOff: [
      { person_id: "s6", kind: "vacation", start_date: "2026-10-26", end_date: "2026-10-30" },   // changed (the cache has ..10-29)
      { person_id: "s6", kind: "vacation", start_date: "2026-12-21", end_date: "2026-12-31" },   // rides on the last published week
      { person_id: "s6", kind: "vacation", start_date: "2026-08-03", end_date: "2026-08-07" },   // ends before the main window
      { person_id: "s6", kind: "nocall", start_date: "2026-11-03", end_date: "2026-11-03" },
      { person_id: "s2", kind: "vacation", start_date: "2026-10-26", end_date: "2026-10-30" },   // not asked
      { person_id: "s6", kind: "vacation", start_date: "2028-06-05", end_date: "2028-06-09" },   // past the read's horizon
    ],
    // Prompt 34: the two week lists in Davenport's blob, unsorted - 2026-10-05 is the one published week carrying isBackup
    // (ER_DAV_WEEKS k = 40); 11/30, 1/4 and 12/14 lie past the published weeks (through 2026-11-09). null = the blob has neither key.
    davLists: { backupMondays: ["2026-11-30", "2026-10-05", "2027-01-04"], fierceBackup: ["2026-12-14"] },
    fail: {},
  }, over || {});
  ["blob", "cache", "forecast", "reviews", "schedule", "shortDays", "davWeeks", "davRoster", "davTimeOff", "davLists"].forEach((k) => { w[k] = erClone(w[k]); });
  w.calls = []; w.logs = []; w.upserts = []; w.audit = []; w.rpc = []; w.feedDeletes = []; w.jsonReads = 0; w.davWeeksReads = 0;
  return w;
}
// the A1 SQL contract, re-stated in JS over the fake tables: the East people, their merged ranges with the exact-match state
function erPeople(w) {
  const sr = w.blob.surgeonRules || {};
  return (w.blob.roster || []).filter((s) => {
    const e = s && sr[s.id] && sr[s.id].eastFeed;
    return s && s.id && s.active !== false && s.type !== "external" && s.code && e && e.enabled === true && (e.eastBlocksPrimary === true || e.eastBlocksBackup === true);
  }).map((s) => ({ id: s.id, code: String(s.code).toUpperCase() }));
}
function erRanges(w) {
  const out = [];
  erPeople(w).forEach((p) => ef.eastVacations(w.cache, p.code).forEach((r) => {
    const rv = w.reviews.find((x) => x.person_id === p.id && x.start === r.start && x.end === r.end);
    out.push({ person_id: p.id, start: r.start, end: r.end, state: rv ? rv.decision : "unreviewed" });
  }));
  return out;
}
function erReset(w, pFrom) {
  const cur = erRanges(w), out = [];
  erPeople(w).forEach((p) => w.reviews.filter((x) => x.person_id === p.id && x.end >= pFrom).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)).forEach((x) => {
    if (cur.some((c) => c.person_id === p.id && c.start === x.start && c.end === x.end)) return;
    const reason = cur.some((c) => c.person_id === p.id && c.start <= x.end && c.end >= x.start) ? "changed" : "removed";
    w.reviews = w.reviews.filter((y) => y !== x);
    out.push({ person_id: x.person_id, start_date: x.start, end_date: x.end, decision: x.decision, reason });
  }));
  return out;
}
function erFetch(w) {
  return async (url, init) => {
    const o = init || {}, u = new URL(String(url)), method = String(o.method || "GET").toUpperCase();
    const hdr = (k) => { const h = o.headers || {}; const key = Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase()); return key ? h[key] : null; };
    const where = u.origin === ER_DAV ? "dav:" : u.origin === ER_URL ? "" : u.origin + " ";
    w.calls.push({ at: method + " " + where + u.pathname.replace(/^\/rest\/v1\//, ""), origin: u.origin, search: decodeURIComponent(u.search), body: o.body === undefined ? undefined : String(o.body), prefer: hdr("Prefer"), apikey: hdr("apikey"), auth: hdr("Authorization"), signal: o.signal });
    const out = (x, status) => new Response(x === null ? null : JSON.stringify(x), { status: status || 200, headers: { "Content-Type": "application/json" } });
    const f = w.fail;
    if (u.origin === ER_DAV && u.pathname.indexOf("/rest/v1/") === 0) {
      if (method !== "GET") throw new Error("a write to Davenport: " + method + " " + u.pathname);
      const table = u.pathname.slice(9), q = u.searchParams;
      if (table === "schedule_weeks") {
        w.davWeeksReads++;
        if (f["dav:weeks"] || f["dav:weeks#" + w.davWeeksReads]) return out({ message: "boom" }, f["dav:weeks"] || f["dav:weeks#" + w.davWeeksReads]);
        const lim = q.getAll("week_monday").map((x) => x.slice(4));
        return out(erClone(w.davWeeks.filter((r) => r.week_monday >= lim[0] && r.week_monday <= lim[1])));
      }
      if (table === "call_schedule_data") { if (f["dav:roster"]) return out({ message: "boom" }, f["dav:roster"]); return out([{ data: Object.assign({ surgeons: erClone(w.davRoster) }, w.davLists ? erClone(w.davLists) : {}) }]); }
      if (table === "time_off") {
        if (f["dav:time_off"] === "empty") return out([]);
        if (f["dav:time_off"]) return out({ message: "boom" }, f["dav:time_off"]);
        assert.strictEqual(q.get("kind"), "eq.vacation", "the time_off read asks for vacations only");
        const ids = q.get("person_id").slice(4, -1).split(","), gte = q.get("end_date").slice(4), lte = q.get("start_date").slice(4);
        return out(erClone(w.davTimeOff.filter((r) => r.kind === "vacation" && ids.indexOf(r.person_id) >= 0 && r.end_date >= gte && r.start_date <= lte)));
      }
      throw new Error("the fake Davenport does not serve " + table);
    }
    if (u.origin === ER_URL && u.pathname.indexOf("/rest/v1/") === 0) {
      const table = u.pathname.slice(9), q = u.searchParams, body = o.body ? JSON.parse(o.body) : null;
      const within = (lim, m) => m >= lim[0] && m <= lim[1];
      if (table === "call_schedule_data" && method === "GET") { if (f.blob) return out({ message: "boom" }, f.blob); return out([{ data: erClone(w.blob) }]); }
      if (table === "east_feed" && method === "GET") { if (f.cache) return out({ message: "boom" }, f.cache); if (f.reload && w.calls.filter((c) => c.at === "GET east_feed").length > 1) return out({ message: "boom" }, f.reload); return out(erClone(w.cache).sort((a, b) => (a.week_monday < b.week_monday ? -1 : 1))); }
      if (table === "east_feed" && method === "POST") {
        w.upserts.push(erClone(body));
        if (f["upsert#" + w.upserts.length]) return out({ message: "boom" }, f["upsert#" + w.upserts.length]);
        assert.ok(/resolution=merge-duplicates/.test(o.headers.Prefer || ""), "the cache write is a merge-duplicates upsert");
        body.forEach((r) => { const i = w.cache.findIndex((x) => x.week_monday === r.week_monday); if (i >= 0) w.cache[i] = erClone(r); else w.cache.push(erClone(r)); });
        return new Response(null, { status: 201 });
      }
      if (table === "east_feed") { w.feedDeletes.push(method + " " + u.search); return out([]); }
      if (table === "east_forecast" && method === "DELETE") {
        if (f.prune) return out({ message: "boom" }, f.prune);
        // A9 (12/16, v4 prepared): the prune names the published Mondays - PostgREST's in.(a,b,...) filter, exact matches; the
        // gte. / lte. pair (v3's every Monday from the first to the last) is still served, as PostgREST would
        const wm = q.getAll("week_monday");
        const inList = wm.length === 1 && /^in\.\(.*\)$/.test(wm[0]) ? wm[0].slice(4, -1).split(",") : null;
        assert.ok(inList || (wm.length === 2 && /^gte\./.test(wm[0]) && /^lte\./.test(wm[1])), "the prune's filter is in.(...) or gte. + lte.: " + wm.join(" & "));
        const lim = inList ? null : wm.map((x) => x.slice(4));
        const hit = (m) => (inList ? inList.indexOf(m) >= 0 : within(lim, m));
        const gone = w.forecast.filter((r) => hit(r.week_monday));
        w.forecast = w.forecast.filter((r) => !hit(r.week_monday));
        return out(erClone(gone));
      }
      if (table === "rpc/east_vacation_reset_stale" && method === "POST") {
        w.rpc.push(["reset", body]);
        if (f.reset) return out({ code: "PGRST202", message: "Could not find the function public.east_vacation_reset_stale(p_from) in the schema cache" }, f.reset);
        return out(erReset(w, body.p_from));
      }
      if (table === "rpc/silvis_derived_vacations" && method === "POST") { w.rpc.push(["derived", body]); if (f.derived) return out({ message: "boom" }, f.derived); return out(erRanges(w).filter((r) => r.state !== "home").map((r) => ({ person_id: r.person_id, start_date: r.start, end_date: r.end }))); }
      if (table === "rpc/silvis_vacation_short_days" && method === "POST") { w.rpc.push(["short", body]); return out(erClone(w.shortDays)); }
      if (table === "schedule_days" && method === "GET") { const lim = q.getAll("day").map((x) => x.slice(4)); return out(erClone(w.schedule.filter((r) => within(lim, r.day)))); }
      if (table === "audit_log" && method === "POST") { w.audit.push(body); if (f.audit) return out({ message: "boom" }, f.audit); return new Response(null, { status: 201 }); }
      throw new Error("the fake PostgREST does not serve " + method + " " + table + u.search);
    }
    throw new Error("unexpected fetch " + method + " " + u.href);
  };
}
async function erCall(w, opts) {
  const o = opts || {};
  const env = Object.assign({ SUPABASE_URL: ER_URL, SUPABASE_SERVICE_ROLE_KEY: ER_KEY, CRON_SECRET: SECRET }, o.env || {});
  const h = erHandler(env, w, o.now || ER_NOW, o.patch);
  const headers = new Headers();
  if (o.secret !== null) headers.set("x-cron-secret", o.secret === undefined ? SECRET : o.secret);
  // the body as the wire carries it: o.raw (exact text - a mangled or non-object body) or JSON of o.body ({} by default,
  // the cron's); text() and json() behave like Deno's Request (json() rejects on text that does not parse) and count reads
  const raw = o.raw !== undefined ? o.raw : JSON.stringify(o.body === undefined ? {} : o.body);
  const req = { method: o.method || "POST", url: ER_URL + "/functions/v1/east-feed-refresh", headers, text: async () => { w.jsonReads++; return raw; }, json: async () => { w.jsonReads++; return JSON.parse(raw); } };
  const res = await h(req);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  return { status: res.status, text, body };
}
// What the IN-APP refresh writes for the same world, re-stated with east-feed.js from the app's own lines (pinned below).
async function erClientExpect(w0) {
  const w = erWorld(erClone({ blob: w0.blob, cache: w0.cache, forecast: w0.forecast, reviews: w0.reviews, schedule: w0.schedule, shortDays: w0.shortDays, davWeeks: w0.davWeeks, davRoster: w0.davRoster, davTimeOff: w0.davTimeOff, davLists: w0.davLists, fail: w0.fail }));
  const win = ef.eastRefreshWindows("2026-10-16");
  const codes = new Function("surgeons", "surgeonRules", "eastVacationPerson", APP_CODES_LINES + "\nreturn vacationCodes;")(w.blob.roster, w.blob.surgeonRules, appEastVacationPerson);
  const RealDate = global.Date, realFetch = globalThis.fetch;
  global.Date = erFakeDate(ER_NOW); globalThis.fetch = erFetch(w);
  try {
    // pin moved deliberately 10/14: Prompt 31 Part A A3 review (10/16) - the in-app refresh reads the cache FIRST
    // (loadEastTables(true), before Davenport - this function's order) and plans over that read (cacheBefore), never its
    // state's copy; a failed read stops it (data-layer [P31A3] runs that lifted)
    const cacheBefore = erClone(w.cache);
    const feed = await ef.fetchEastWeeks(win.main.from, win.main.to, { vacationCodes: codes });
    // pin moved deliberately 10/14: Prompt 31 Part A A3 - the in-app refresh runs the same A7 guard now (east-feed.js
    // eastVacationReadGuard) before its plan; the re-statement follows the app's lines (pinned below)
    const vacGuard = ef.eastVacationReadGuard(feed, cacheBefore, codes, win.main.from);
    const vacTrusted = vacGuard.ok && !!feed.vacations;
    const plan = vacTrusted ? ef.planVacationCache(cacheBefore, feed.weeks, feed.vacations, { from: win.main.from }) : { weeks: ef.keepCachedVacations(feed.weeks, cacheBefore), rewritten: [], carriers: 0 };
    // pin moved deliberately 11/11: Prompt 34 - the in-app refresh plans the East week lists over the same cache (east-feed.js
    // eastListsPlan, the Central today, the window's first Monday) and attaches them to the weeks it writes; the
    // re-statement follows the app's lines (pinned below)
    const listsPlan = ef.eastListsPlan(feed, cacheBefore, "2026-10-16", win.main.from);
    const weekRows = ef.toEastFeedRows(ef.eastAttachLists(plan.weeks, listsPlan.lists)).map((r) => ({ ...r, fetched_at: feed.fetchedAt }));
    const rewrittenRows = plan.rewritten.map((x) => ({ week_monday: x.weekMonday, data: x.data, fetched_at: x.fetchedAt || feed.fetchedAt }));
    const mainRows = weekRows.concat(rewrittenRows);
    const cacheRows = erClone(w.cache);
    mainRows.forEach((r) => { const i = cacheRows.findIndex((x) => x.week_monday === r.week_monday); if (i >= 0) cacheRows[i] = erClone(r); else cacheRows.push(erClone(r)); });
    const more = await ef.fetchEastWeeks(win.extra.from, win.extra.to, {});
    const sel = ef.eastExtraWeeks(feed.weeks, more.weeks, win);
    // pin moved deliberately 11/11 (review A): the extra leg's weeks carry the lists too - the app's line (pinned below)
    const extraRows = ef.toEastFeedRows(ef.eastAttachLists(ef.keepCachedVacations(sel.weeks, cacheRows), listsPlan.lists)).map((r) => ({ ...r, fetched_at: more.fetchedAt }));
    return { win, codes, feed, plan, listsPlan, mainRows, coverage: ef.coverageOf(feed.weeks), extraRows, sel, davCalls: w.calls.map((c) => c.at + c.search) };
  } finally { global.Date = RealDate; globalThis.fetch = realFetch; }
}
const erAt = (w) => w.calls.map((c) => c.at);
const erCommon = (w, r, label) => {
  w.calls.forEach((c) => {
    if (c.origin === ER_DAV) {
      assert.ok(/^GET /.test(c.at), label + ": Davenport is read only: " + c.at);
      assert.strictEqual(c.apikey, ef.EAST_PROJECT.anonKey, label + ": Davenport with its public anon key (the same as east-feed.js)");
      assert.strictEqual(c.auth, "Bearer " + ef.EAST_PROJECT.anonKey, label + ": Davenport Authorization");
      assert.ok(c.signal instanceof AbortSignal, label + ": every Davenport read carries a timeout signal: " + c.at);
    } else {
      assert.strictEqual(c.origin, ER_URL, label + ": no other host: " + c.at);
      assert.ok(c.apikey === ER_KEY && c.auth === "Bearer " + ER_KEY, label + ": Silvis with the service role: " + c.at);
      assert.ok(c.signal instanceof AbortSignal, label + ": every Silvis call carries a timeout signal: " + c.at);
    }
  });
  assert.deepStrictEqual(w.feedDeletes, [], label + ": never a delete of a cached week");
  const all = r.text + JSON.stringify(w.audit) + w.logs.join("\n");
  assert.ok(all.indexOf(SECRET) < 0 && all.indexOf(ER_KEY) < 0, label + ": no secret in the answer, the audit row or the log");
};
const ER_LIVE_ORDER = ["GET call_schedule_data", "GET east_feed", "GET dav:schedule_weeks", "GET dav:call_schedule_data", "GET dav:time_off",
  "POST east_feed", "DELETE east_forecast", "GET east_feed", "POST rpc/east_vacation_reset_stale",
  "GET dav:schedule_weeks", "GET dav:call_schedule_data", "POST east_feed",
  "POST rpc/silvis_derived_vacations", "POST rpc/silvis_vacation_short_days", "GET schedule_days", "POST audit_log"];
acheck("A2 handler: the x-cron-secret gate comes FIRST and fails closed - no header, a wrong one, an empty one, an unset CRON_SECRET (even with an empty header) and an OPTIONS preflight all answer 401 with nothing fetched and the body unread; past the gate a GET is 405, a non-boolean dryRun 400 and a missing service configuration 500, each with nothing fetched", async () => {
  for (const [label, opts] of [["no header", { secret: null }], ["a wrong header", { secret: "b-32-character-secret-for-tests!" }], ["an empty header", { secret: "" }],
    ["CRON_SECRET unset, an empty header", { secret: "", env: { CRON_SECRET: "" } }], ["CRON_SECRET unset, a header", { env: { CRON_SECRET: undefined } }], ["an OPTIONS preflight", { secret: null, method: "OPTIONS" }]]) {
    const w = erWorld();
    const r = await erCall(w, opts);
    assert.strictEqual(r.status, 401, label);
    assert.deepStrictEqual(r.body, { error: "unauthorized" }, label + ": nothing else is said");
    assert.strictEqual(w.calls.length + w.jsonReads, 0, label + ": nothing fetched, the body not read");
  }
  for (const [label, opts, status] of [["GET", { method: "GET" }, 405], ["dryRun a string", { body: { dryRun: "yes" } }, 400], ["dryRun 1", { body: { dryRun: 1 } }, 400], ["no SUPABASE_URL", { env: { SUPABASE_URL: "" } }, 500], ["no service key", { env: { SUPABASE_SERVICE_ROLE_KEY: "" } }, 500]]) {
    const w = erWorld();
    const r = await erCall(w, opts);
    assert.strictEqual(r.status, status, label + ": " + r.text.slice(0, 200));
    assert.strictEqual(w.calls.length, 0, label + ": nothing fetched");
  }
});
acheck("A2 handler (A2 review, 10/16): the body fails CLOSED - text that does not parse (what Windows PowerShell 5.1 hands curl.exe for -d '{\"dryRun\":true}' and -d '{\"dryRun\":\"yes\"}', observed: {dryRun:true} / {dryRun:yes}), an empty body, an array, null, a string, a number, a boolean, an unknown key (a typo of dryRun) and a dryRun that is not a boolean are each a 400 with the body read once, nothing fetched, nothing written - never a live run; {} runs live, and the README's piped dry run (observed on PS 5.1: a byte-order mark, the JSON, CRLF) is a dry run", async () => {
  for (const [label, raw] of [
    ["PS 5.1's {dryRun:true}", "{dryRun:true}"], ["PS 5.1's {dryRun:yes}", "{dryRun:yes}"], ["PS 5.1's {mode:digest,dryRun:true}", "{mode:digest,dryRun:true}"],
    ["truncated JSON", "{\"dryRun\":tr"], ["an empty body", ""], ["white space only", " \r\n"], ["a byte-order mark only", "\uFEFF"],
    ["an array", "[]"], ["an array holding the object", "[{\"dryRun\":true}]"], ["null", "null"], ["a string", "\"x\""], ["a number", "1"], ["true", "true"],
    ["a typo of dryRun", "{\"dryrun\":true}"], ["dryRun and an unknown key", "{\"dryRun\":true,\"mode\":\"x\"}"], ["an unknown key alone", "{\"mode\":\"digest\"}"],
    ["dryRun null", "{\"dryRun\":null}"], ["dryRun \"true\"", "{\"dryRun\":\"true\"}"],
  ]) {
    const w = erWorld();
    const r = await erCall(w, { raw });
    assert.strictEqual(r.status, 400, label + ": " + r.text.slice(0, 200));
    assert.ok(r.body && typeof r.body.error === "string" && /nothing was read or written$/.test(r.body.error) && r.body.error.length <= 200, label + ": " + r.text.slice(0, 200));
    assert.strictEqual(w.jsonReads, 1, label + ": the body is read once");
    assert.deepStrictEqual([w.calls.length, w.upserts.length, w.audit.length, w.rpc.length], [0, 0, 0, 0], label + ": nothing fetched, nothing written");
    assert.ok(r.text.indexOf(SECRET) < 0 && r.text.indexOf(ER_KEY) < 0, label + ": no secret in the answer");
  }
  const w = erWorld();
  const r = await erCall(w, { raw: "\uFEFF{\"dryRun\":true}\r\n" });
  assert.strictEqual(r.status, 200, "the piped dry run: " + r.text.slice(0, 200));
  assert.strictEqual(r.body.dryRun, true, "it is a dry run");
  assert.deepStrictEqual([w.upserts.length, w.audit.length, w.rpc.length], [0, 0, 0], "the piped dry run writes nothing");
  const w2 = erWorld();
  const r2 = await erCall(w2, { raw: " {\"dryRun\":false}\r\n" });
  assert.deepStrictEqual([r2.status, r2.body.dryRun, w2.audit.length], [200, false, 1], "dryRun false (white space around it) is the live run");
  const w3 = erWorld();
  const r3 = await erCall(w3, { raw: "{}" });
  assert.deepStrictEqual([r3.status, r3.body.dryRun, w3.upserts.length, w3.audit.length], [200, false, 2, 1], "{} (the cron's body) is the live run");
});
// Review A2 finding 2: an older cached week whose list planVacationCache rewrote (the main upsert carries it) is
// re-fetched by the extra leg, which must keep the list of the RE-READ cache (the cleared one), never the stale one.
const ER_REWRITE_OLD = "2026-09-01T08:00:00+00:00";
async function erRewriteScenario(patch) {
  const w = erWorld();
  const span = [{ code: "FAK", start: "2026-09-10", end: "2026-09-16" }];
  w.cache.forEach((x) => {
    if (x.week_monday === "2026-09-07" || x.week_monday === "2026-09-14") x.data.vacations = erClone(span);
    if (x.week_monday === "2026-09-07") x.fetched_at = ER_REWRITE_OLD;
  });
  w.reviews.push({ person_id: "s1", start: "2026-09-10", end: "2026-09-16", decision: "away" });
  w.davTimeOff.push({ person_id: "s6", kind: "vacation", start_date: "2026-09-14", end_date: "2026-09-16" });
  const exp = await erClientExpect(w);
  assert.deepStrictEqual(exp.plan.rewritten.map((x) => x.weekMonday), ["2026-09-07"], "fixture: the in-app plan rewrites the older week 09-07");
  const r = await erCall(w, { patch });
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(erAt(w), ER_LIVE_ORDER, "the order");
  erCommon(w, r, "rewritten");
  assert.strictEqual(r.body.ok, true, JSON.stringify(r.body.errors));
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the main upsert = the in-app refresh's rows, the rewritten older week included");
  const old = w.upserts[0].find((x) => x.week_monday === "2026-09-07");
  assert.ok(old, "the rewritten older week 09-07 is in the main upsert");
  assert.deepStrictEqual(old.data.vacations, [], "its list is cleared (Davenport now says 09-14..09-16)");
  assert.strictEqual(old.fetched_at, ER_REWRITE_OLD, "it keeps its own fetched_at (the week itself was not fetched)");
  assert.strictEqual(r.body.vacations.rewrittenWeeks, 1, "the answer counts it");
  assert.deepStrictEqual(r.body.reviewResets.filter((x) => x.start === "2026-09-10"), [{ person_id: "s1", start: "2026-09-10", end: "2026-09-16", reason: "changed", decision: "away" }], "the old review is reset");
  assert.deepStrictEqual(w.upserts[1], exp.extraRows, "the extra upsert = the in-app extra leg over the RE-READ cache");
  assert.deepStrictEqual(w.upserts[1].find((x) => x.week_monday === "2026-09-07").data.vacations, [], "the extra leg re-fetches 09-07 and keeps the cleared list");
  assert.deepStrictEqual(w.cache.find((x) => x.week_monday === "2026-09-07").data.vacations, [], "the final cache's 09-07 list is cleared - the stale list is not written back");
  assert.deepStrictEqual(ef.eastVacations(w.cache, "FAK").filter((x) => x.end >= "2026-09-01" && x.start <= "2026-09-30"), [{ start: "2026-09-14", end: "2026-09-16" }], "the merged range is exactly Davenport's (no stale 09-10..09-16 coming back unreviewed)");
  assert.ok(!w.reviews.some((x) => x.start === "2026-09-10"), "the old review stays deleted");
}
acheck("A2 handler (A2 review, 10/16): Davenport shortens a range that spans the week before the main window (the cache holds FAK 09-10..09-16 on 09-07 and 09-14, Davenport now says 09-14..09-16) - the main upsert carries the rewritten older week 09-07 (cleared, its own fetched_at), the reset deletes the old review, and the extra leg re-fetches 09-07 over the RE-READ cache, so the final cache holds exactly 09-14..09-16; the three mutants the review found surviving (the extra leg over the stale cache, the rewritten rows dropped, the rewritten row's fetched_at replaced) each fail it", async () => {
  await erRewriteScenario(null);
  const swap = (from, to) => (js) => {
    const k = js.indexOf(from);
    assert.ok(k > 0 && js.indexOf(from, k + 1) < 0, "the mutant's patch point exists once: " + from);
    return js.slice(0, k) + to + js.slice(k + from.length);
  };
  for (const [label, patch] of [
    ["L1: the extra leg over the cache read BEFORE the upsert", swap("const x = eastExtraPlan(feed, more, win, cacheRows);", "const x = eastExtraPlan(feed, more, win, cacheBefore);")],
    ["L2: the rewritten rows dropped from the main upsert", swap("rows: weekRows.concat(rewrittenRows)", "rows: weekRows")],
    ["M1: the rewritten row's fetched_at replaced by the run's", swap("fetched_at: w.fetchedAt || feed.fetchedAt", "fetched_at: feed.fetchedAt")],
  ]) {
    await assert.rejects(erRewriteScenario(patch), assert.AssertionError, label + " survives the scenario");
  }
});
acheck("A2 handler: a live run reads and writes in the in-app order (Silvis blob + cache, Davenport weeks / roster / time_off, the east_feed upsert, the forecast prune, the cache re-read, the ONE reset RPC with p_from = the main window's Monday, the extra leg's Davenport read + upsert, the warning reads, the audit row); the two upserts EQUAL what the in-app refresh writes for the same world (east-feed.js over the app's own lines), the Davenport requests are fetchEastWeeks' own, request for request", async () => {
  const w = erWorld(), exp = await erClientExpect(w);
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(erAt(w), ER_LIVE_ORDER, "the order");
  erCommon(w, r, "live");
  assert.deepStrictEqual(w.calls.filter((c) => c.origin === ER_DAV).map((c) => c.at + c.search), exp.davCalls, "the Davenport requests = fetchEastWeeks' (main with the codes, then the extra window without)");
  assert.deepStrictEqual(exp.codes, ["FAK"], "fixture: Khan is the East vacation person (Fierce's derived-weeks feature is not)");
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the main upsert = the in-app refresh's rows (the weeks fetched with their vacations + the rewritten older rows)");
  assert.deepStrictEqual(w.upserts[1], exp.extraRows, "the extra upsert = the in-app extra leg's rows (12 months back, each keeping its cached list)");
  assert.strictEqual(w.upserts[0].length, 9, "fixture: the nine published weeks 2026-09-14 .. 2026-11-09");
  assert.strictEqual(w.upserts[1].length, 37, "fixture: the 37 published weeks 2025-12-29 .. 2026-09-07");
  assert.deepStrictEqual(w.upserts[0].find((x) => x.week_monday === "2026-10-26").data.vacations, [{ code: "FAK", start: "2026-10-26", end: "2026-10-30" }], "the changed range is cached");
  assert.deepStrictEqual(w.upserts[0].find((x) => x.week_monday === "2026-11-09").data.vacations, [{ code: "FAK", start: "2026-12-21", end: "2026-12-31" }], "the range past the published weeks rides on the last one");
  assert.deepStrictEqual(w.upserts[1].find((x) => x.week_monday === "2026-08-03").data.vacations, [{ code: "FAK", start: "2026-08-03", end: "2026-08-07" }], "an older week keeps its cached list");
  assert.ok(w.upserts[1].filter((x) => x.week_monday < "2026-06-01").every((x) => x.data.vacations === undefined), "a week new to the cache gets no vacations key");
  assert.ok(w.upserts[0].every((x) => x.fetched_at === ER_NOW), "fetched_at = the run's clock");
  const del = w.calls.find((c) => c.at === "DELETE east_forecast");
  // pin moved deliberately 12/16 (A9, the gap weeks - v4 prepared): the prune names the published Mondays of the weeks fetched (it
  // read ?week_monday=gte.2026-09-14&week_monday=lte.2026-11-15 - every Monday from the first to the last); kept intent: the
  // prune is the published coverage of the weeks fetched - nine weeks with no gap, so the same rows go
  assert.strictEqual(del.search, "?week_monday=in.(2026-09-14,2026-09-21,2026-09-28,2026-10-05,2026-10-12,2026-10-19,2026-10-26,2026-11-02,2026-11-09)", "the prune is the published weeks fetched, by their own Mondays");
  assert.strictEqual(del.prefer, "return=representation", "the deleted rows come back to be counted");
  assert.deepStrictEqual(w.forecast.map((x) => x.week_monday), ["2026-11-16", "2026-12-07"], "the forecast outside the coverage stays");
  assert.deepStrictEqual(w.rpc.find((x) => x[0] === "reset")[1], { p_from: "2026-09-14" }, "the reset floor = the main window's Monday (the in-app refresh's fromMon)");
  assert.deepStrictEqual(w.reviews.map((x) => x.start + ".." + x.end + ":" + x.decision), ["2026-08-03..2026-08-07:home", "2026-12-21..2026-12-31:home"], "the stale 'away' review of the changed range is reset; the one before the floor and the exact one stay");
  assert.deepStrictEqual(w.rpc.find((x) => x[0] === "short")[1], { p_from: "2026-10-16", p_to: null }, "the short days from today on");
  assert.strictEqual(w.calls.find((c) => c.at === "GET schedule_days").search, "?select=day,primary_id,backup_id&day=gte.2026-10-25&day=lte.2026-10-30&order=day.asc", "the published days around the new range");
  const b = r.body;
  assert.strictEqual(b.ok, true, "ok: " + JSON.stringify(b.errors));
  assert.strictEqual(b.error, null);
  assert.strictEqual(b.dryRun, false);
  assert.deepStrictEqual([b.today, b.from, b.to, b.weeks, b.forecastRowsDeleted], ["2026-10-16", "2026-09-14", "2027-04-12", 9, 1]);
  assert.deepStrictEqual(b.reviewResets, [{ person_id: "s1", start: "2026-10-26", end: "2026-10-29", reason: "changed", decision: "away" }]);
  assert.deepStrictEqual([b.extra.from, b.extra.to, b.extra.weeks, b.extra.past, b.extra.ahead, b.extra.skipped, b.extra.error], ["2025-10-13", "2029-10-15", 37, 37, 0, 0, null]);
  assert.deepStrictEqual(b.newRanges, [{ person_id: "s1", start: "2026-10-26", end: "2026-10-30" }]);
  assert.deepStrictEqual(b.shortDays, ["2026-10-27"]);
  assert.deepStrictEqual(b.heldDays, ["2026-10-25", "2026-10-28"]);
  assert.deepStrictEqual(b.vacations, { codes: ["FAK"], ranges: 2, to: exp.feed.vacationsTo, rewrittenWeeks: 0, unresolved: [], error: null, trusted: true, guard: [] });
  assert.strictEqual(b.audit, "inserted");
  assert.strictEqual(w.audit.length, 1, "ONE audit row");
  const a = w.audit[0];
  assert.deepStrictEqual([a.actor_id, a.actor_name, a.action], ["cron", "east-feed-refresh (cron)", "east.refresh"], "the cron's audit row");
  assert.ok(typeof a.detail.summary === "string" && /^Server refresh of the East feed \(cron\): 9 published week\(s\) between 2026-09-14 and 2027-04-12/.test(a.detail.summary), a.detail.summary);
  assert.ok(!("dryRun" in a.detail) && !("audit" in a.detail), "the detail carries the result, not the run's own flags");
  // pin moved deliberately 12/16 (A9, the gap weeks - v4 prepared): the detail names the skipped weeks too (missingMondays; it read
  // the list without it); kept intent: the audit row carries the result
  ["source", "ok", "error", "errors", "today", "from", "to", "weeks", "coverage", "missingMondays", "forecastRowsDeleted", "forecastDeleteError", "vacations", "reviewResets", "extra", "newRanges", "shortDays", "heldDays", "fetchedAt"].forEach((k) => assert.ok(k in a.detail, "the audit detail carries " + k));
  assert.deepStrictEqual([a.detail.missingMondays, b.missingMondays], [[], []], "A9: the fixture's nine weeks skip none");
  assert.deepStrictEqual(a.detail.coverage, exp.coverage, "A9: the coverage recorded = the in-app refresh's coverageOf (bounds and Mondays)");
  assert.strictEqual(a.detail.source, "cron");
  assert.strictEqual(a.detail.ok, true);
  assert.strictEqual(a.detail.fetchedAt, ER_NOW);
  assert.ok(JSON.stringify(a.detail).length < 8000, "a small row");
});
acheck("A2 handler: dryRun reads everything (Silvis, Davenport's main and extra windows), plans, and writes NOTHING - no upsert, no prune, no reset, no warning reads, no audit row; it answers what a live run would write (the same row counts) and the planned new ranges", async () => {
  const w = erWorld(), exp = await erClientExpect(w);
  const r = await erCall(w, { body: { dryRun: true } });
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(erAt(w), ["GET call_schedule_data", "GET east_feed", "GET dav:schedule_weeks", "GET dav:call_schedule_data", "GET dav:time_off", "GET dav:schedule_weeks", "GET dav:call_schedule_data"], "reads only");
  erCommon(w, r, "dryRun");
  assert.deepStrictEqual([w.upserts.length, w.audit.length, w.rpc.length], [0, 0, 0], "nothing written, no RPC");
  assert.ok(/^\{"dryRun":true,/.test(r.text), "the answer starts with \"dryRun\":true (the post-deploy proof reads the first 400 characters)");
  // pin moved deliberately 12/16 (A9, the gap weeks - v4 prepared): the prune a live run would make names the published
  // Mondays (coverageOf's set) beside the bounds (it read prune: { from, to }); kept intent: the dry run says exactly what a live
  // run would delete, and deletes nothing
  assert.deepStrictEqual(r.body.would, { upsert: exp.mainRows.length, weekRows: 9, rewrittenRows: 0, prune: { from: "2026-09-14", to: "2026-11-15", mondays: ["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"] }, reset: { p_from: "2026-09-14" }, extra: exp.extraRows.length });
  assert.deepStrictEqual(r.body.would.prune, exp.coverage, "the planned prune = the in-app refresh's coverageOf over the same weeks");
  assert.deepStrictEqual(r.body.missingMondays, [], "A9: the fixture's nine weeks skip none");
  assert.deepStrictEqual(r.body.newRanges, [{ person_id: "s1", start: "2026-10-26", end: "2026-10-30" }], "the planned new range (review state not applied in a dry run)");
  assert.strictEqual(r.body.ok, true);
  assert.ok(/^Server refresh of the East feed, DRY RUN \(nothing written\)/.test(r.body.summary), r.body.summary);
  assert.strictEqual(r.body.audit, undefined, "no audit row in a dry run");
  // Prompt 34: a dry run reads the lists too and says what the weeks would carry
  assert.deepStrictEqual(r.body.lists, { trusted: true, eastPrimary: 3, eastBackup: 1, readAt: ER_NOW, written: true, dropped: [], guard: [] }, "P34 dryRun: the lists leg is planned and named, nothing written");
  assert.ok(/East week lists read: 3 East-primary \+ 1 East-backup week\(s\)/.test(r.body.summary), r.body.summary);
});

/* ---- A9 (Astra's 12/15 review; Faraz's go 12/16): the gap weeks - v4 prepared, NOT deployed ----
   Davenport may publish a week, skip the next and publish the one after. v3 pruned every Monday from the first published
   week to the last, so the skipped week's forecast went with them - while the rules read that week as published (the
   bounds) and ignored its forecast anyway. v4 names the published Mondays (coverageOf's set): the skipped week keeps its
   forecast, the rules read it as unpublished, and the run names it (missingMondays, a note in the summary - never an
   error). The in-app refresh prunes the same rows: its own lines are evaluated below. */
const A9_TITLE = "### 2026-12-16 - the gap weeks (east-feed-refresh v4; Astra's A9)"; // README section 3's record (checked below)
const OFFICE_TOLD_TITLE = "### 2026-12-16 - what the office was told (office-notifications v10; Astra's A23 + A19)"; // README section 3's record
const DST_TITLE = "### 2026-12-16 - the clock changes (daily-reminder v15; Astra's G3)"; // README section 3's record of daily-reminder v15
const erGapWorld = () => erWorld({
  davWeeks: ER_DAV_WEEKS.filter((r) => r.week_monday !== "2026-11-02"),
  cache: erWorld().cache.filter((r) => r.week_monday !== "2026-11-02"),
});
const APP_PRUNE_LINES = "      const prunedMondays = publishedCoverage ? publishedCoverage.mondays.filter(m => efMonday(m) === m) : [];\n      const coverageGapMondays = coverageGaps(publishedCoverage);";
acheck("A9 handler (v4 prepared): Davenport skipped 2026-11-02 between two published weeks - a live run deletes the forecast of the eight published weeks by their own Mondays and KEEPS the skipped week's (v3's prune - every Monday from the first to the last - deletes it: the mutant below); the run names the week (missingMondays in the answer and the audit row, a note in the summary), ok true - never an error; a dry run plans the same Mondays and deletes nothing; the in-app refresh's own lines prune the same Mondays and name the same gap", async () => {
  assert.ok(appSrc.includes(APP_PRUNE_LINES), "the in-app refresh computes its prune and its gap with exactly these lines");
  const appPrune = new Function("publishedCoverage", "efMonday", "coverageGaps", APP_PRUNE_LINES + "\nreturn { prunedMondays, coverageGapMondays };");
  const PUB = ["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-09"];
  const w = erGapWorld(), exp = await erClientExpect(w);
  assert.deepStrictEqual(exp.coverage, { from: "2026-09-14", to: "2026-11-15", mondays: PUB }, "fixture: the in-app coverageOf - the bounds and the eight published Mondays");
  assert.deepStrictEqual(appPrune(exp.coverage, ef.efMonday, ef.coverageGaps), { prunedMondays: PUB, coverageGapMondays: ["2026-11-02"] }, "the in-app refresh prunes the eight and names the gap");
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(erAt(w), ER_LIVE_ORDER, "the same order: only the prune's filter changed");
  erCommon(w, r, "gap live");
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the main upsert = the in-app refresh's rows");
  assert.deepStrictEqual(w.upserts[1], exp.extraRows, "the extra upsert = the in-app extra leg's rows");
  const del = w.calls.find((c) => c.at === "DELETE east_forecast");
  assert.strictEqual(del.search, "?week_monday=in.(" + PUB.join(",") + ")", "the prune names the eight published Mondays, not 2026-11-02");
  assert.deepStrictEqual(w.forecast.map((x) => x.week_monday), ["2026-11-02", "2026-11-16", "2026-12-07"], "the skipped week's forecast stays (and the two outside the bounds)");
  const b = r.body;
  assert.strictEqual(b.ok, true, "ok - a gap is a note, never an error: " + JSON.stringify(b.errors));
  assert.deepStrictEqual([b.error, b.errors, b.weeks, b.forecastRowsDeleted], [null, [], 8, 0]);
  assert.deepStrictEqual(b.missingMondays, ["2026-11-02"], "the answer names the skipped week");
  assert.deepStrictEqual(b.coverage, exp.coverage, "the coverage = the in-app refresh's (the bounds and the Mondays)");
  assert.ok(b.summary.includes(": 8 published week(s) between 2026-09-14 and 2027-04-12; 0 forecast row(s) of the 8 published week(s) deleted; 1 week(s) between them not published (2026-11-02) - their forecast kept; "), b.summary);
  assert.strictEqual(w.audit.length, 1, "ONE audit row");
  assert.deepStrictEqual(w.audit[0].detail.missingMondays, ["2026-11-02"], "the audit row names the skipped week");
  assert.strictEqual(w.audit[0].detail.summary, b.summary, "the audit row's summary is the answer's");
  // the dry run: the same plan, nothing written
  const w2 = erGapWorld();
  const d = await erCall(w2, { body: { dryRun: true } });
  assert.strictEqual(d.status, 200, d.text.slice(0, 300));
  assert.deepStrictEqual([w2.upserts.length, w2.audit.length, w2.rpc.length, w2.calls.filter((c) => c.at === "DELETE east_forecast").length], [0, 0, 0, 0], "a dry run writes nothing");
  assert.deepStrictEqual(d.body.would.prune, exp.coverage, "the dry run's prune names the same Mondays");
  assert.deepStrictEqual(d.body.missingMondays, ["2026-11-02"], "and the same gap");
  assert.ok(d.body.summary.includes("forecast rows of the 8 published week(s) to be deleted; 1 week(s) between them not published (2026-11-02) - their forecast kept"), d.body.summary);
  assert.deepStrictEqual(w2.forecast.map((x) => x.week_monday), ["2026-11-02", "2026-11-16", "2026-12-07"], "the forecast untouched");
  // the mutant: v3's prune over the same world deletes the skipped week's forecast - the checks above have teeth
  const w3 = erGapWorld();
  const v4At = "rest(`east_forecast?week_monday=in.(${prunedMondays.join(\",\")})`";
  const v3Prune = (js) => { const k = js.indexOf(v4At); assert.ok(k > 0 && js.indexOf(v4At, k + 1) < 0, "the mutant's patch point exists once"); return js.slice(0, k) + "rest(`east_forecast?week_monday=gte.${main.coverage.from}&week_monday=lte.${main.coverage.to}`" + js.slice(k + v4At.length); };
  const m3 = await erCall(w3, { patch: v3Prune });
  assert.strictEqual(m3.status, 200, m3.text.slice(0, 300));
  assert.deepStrictEqual(w3.forecast.map((x) => x.week_monday), ["2026-11-16", "2026-12-07"], "v3's prune deletes the skipped week's forecast - the mutant fails the forecast check above");
  assert.strictEqual(m3.body.forecastRowsDeleted, 1, "the mutant's count differs too");
});

/* ---- Prompt 34 (Faraz 11/11): the East week lists in the server refresh ----
   The roster blob the run already reads holds backupMondays (Fierce East PRIMARY -> Silvis backup) and fierceBackup (Fierce
   East BACKUP -> Silvis primary). The run caches them in the main-window weeks' payload (data.eastLists) behind the lists
   guard; the rows equal the in-app refresh's (erClientExpect runs the app's own lines). */
const ER_LISTS_COPY = { eastPrimary: ["2026-10-05", "2026-11-30", "2027-01-04"], eastBackup: ["2026-12-14"], readAt: ER_NOW, dropped: 0 };
const ER_LISTS_OLD = { eastPrimary: ["2026-10-05", "2026-11-30", "2027-01-04"], eastBackup: ["2026-12-14"], readAt: "2026-10-15T10:30:07.000Z", dropped: 0 };
// the default cache with the lists an earlier refresh left on its main-window weeks (2026-09-07 on)
const erCacheWithLists = (copy) => erWorld().cache.map((r) => (r.week_monday >= "2026-09-07" ? Object.assign({}, r, { data: Object.assign({}, r.data, { eastLists: erClone(copy) }) }) : r));
acheck("P34 handler: a live run takes the two lists from the roster blob it reads anyway (no request added: the Davenport calls are unchanged), keeps valid Mondays from the main window's Monday on, sorted, and writes them into EVERY week it writes (data.eastLists, the run's time) - the main upsert's and, since the 11/11 review, the extra leg's; the rows equal the in-app refresh's; the answer, the audit detail and the summary name the lists leg", async () => {
  const w = erWorld(), exp = await erClientExpect(w);
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(erAt(w), ER_LIVE_ORDER, "the order is the old one: no request was added for the lists");
  assert.strictEqual(w.calls.filter((c) => c.at === "GET dav:call_schedule_data").length, 2, "the roster blob is read once per leg, as before");
  assert.ok(w.calls.filter((c) => c.at === "GET dav:call_schedule_data").every((c) => c.search === "?id=eq.main&select=data"), "the same blob read");
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the main upsert = the in-app refresh's rows, lists included");
  assert.strictEqual(exp.listsPlan.trusted, true, "fixture: the in-app plan trusts the read");
  assert.ok(w.upserts[0].length === 9 && w.upserts[0].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(ER_LISTS_COPY)), "every main-window week carries the lists: " + JSON.stringify(w.upserts[0][0].data.eastLists));
  // pin moved deliberately 11/11 (review A): the weeks outside the main window carry the SAME copy (they carried none) -
  // a week that slides out of the main window is rewritten by this leg, and the copy must not leave the cache with it
  assert.deepStrictEqual(w.upserts[1], exp.extraRows, "the extra upsert = the in-app refresh's rows");
  assert.ok(w.upserts[1].length > 0 && w.upserts[1].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(ER_LISTS_COPY)), "every week outside the main window carries the same copy: " + JSON.stringify(w.upserts[1][0] && w.upserts[1][0].data.eastLists));
  assert.ok(w.cache.every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(ER_LISTS_COPY)), "after the run every cached week the refresh can reach holds one copy");
  assert.deepStrictEqual(r.body.lists, { trusted: true, eastPrimary: 3, eastBackup: 1, readAt: ER_NOW, written: true, dropped: [], guard: [] });
  assert.strictEqual(r.body.ok, true, JSON.stringify(r.body.errors));
  const a = w.audit[0];
  assert.deepStrictEqual(a.detail.lists, r.body.lists, "the audit detail carries the lists leg");
  assert.ok(/East week lists read: 3 East-primary \+ 1 East-backup week\(s\)/.test(a.detail.summary), a.detail.summary);
  // what the client derives from the cache this run left: the published isBackup week, then the three listed weeks
  const derived = ef.deriveFierceWeeks(w.cache.map((x) => ({ weekMonday: x.week_monday, data: x.data })), { deriveFrom: "2026-09-28" });
  assert.deepStrictEqual(derived.map((x) => x.weekMonday + ":" + x.silvisRole + ":" + x.source), ["2026-10-05:backup:feed", "2026-11-30:backup:list", "2026-12-14:primary:list", "2027-01-04:backup:list"], "the app derives the listed weeks from the cache alone");
});
acheck("P34 handler (the read guard): the cache holds the lists; the blob comes back without a key, with a key that is no list, with both lists empty, or with a list that lost an upcoming week AND a published one - the weeks written keep the CACHED lists with the time of the last good read (never 'no Fierce weeks'), the run is ok:false and says kept; the vacation leg, the reset and the extra leg go on as before; the rows still equal the in-app refresh's", async () => {
  const bads = [
    [{ fierceBackup: ["2026-12-14"] }, "missing", /backupMondays list did not come back/],
    [{ backupMondays: ["2026-10-05", "2026-11-30", "2027-01-04"], fierceBackup: "2026-12-14" }, "not-array", /fierceBackup is not a list/],
    [{ backupMondays: [], fierceBackup: [] }, "empty-while-cached", /backupMondays came back empty/],
    [{ backupMondays: ["2026-11-30"], fierceBackup: ["2026-12-14"] }, "lost-week", /backupMondays lost 2027-01-04; it also lacks the published 2026-10-05/],
    [null, "missing", /did not come back/],
  ];
  for (const [davLists, why, text] of bads) {
    const w = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), davLists }), exp = await erClientExpect(w);
    const r = await erCall(w, {});
    const label = "bad lists " + JSON.stringify(davLists);
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 300));
    erCommon(w, r, label);
    assert.deepStrictEqual(erAt(w), ER_LIVE_ORDER, label + ": the run goes on - the weeks, the prune, the reset, the extra leg, the warning, the audit row");
    assert.deepStrictEqual(w.upserts[0], exp.mainRows, label + ": the main upsert = the in-app refresh's rows");
    assert.ok(w.upserts[0].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(ER_LISTS_OLD)), label + ": every week written keeps the cached lists and their readAt: " + JSON.stringify(w.upserts[0][0].data.eastLists));
    assert.strictEqual(r.body.ok, false, label + ": not ok");
    assert.ok(r.body.lists.trusted === false && r.body.lists.guard.some((p) => p.why === why) && r.body.lists.readAt === ER_LISTS_OLD.readAt && r.body.lists.eastPrimary === 3, label + ": " + JSON.stringify(r.body.lists));
    assert.ok(r.body.errors.some((e) => text.test(e) && /the cached lists are kept/.test(e) && e.length <= 200), label + ": the error names it and says kept: " + JSON.stringify(r.body.errors));
    assert.strictEqual(r.body.vacations.trusted, true, label + ": the vacation leg is judged on its own");
    assert.strictEqual(w.rpc.filter((x) => x[0] === "reset").length, 1, label + ": the review reset still runs (the lists do not gate it)");
    assert.ok(/East week lists NOT trusted - cached lists kept/.test(r.body.summary) && /NOT OK/.test(r.body.summary), label + ": " + r.body.summary);
    assert.strictEqual(w.audit.length === 1 && w.audit[0].detail.ok, false, label + ": the audit row says ok:false");
    // the client still derives the cached weeks
    const derived = ef.deriveFierceWeeks(w.cache.map((x) => ({ weekMonday: x.week_monday, data: x.data })), { deriveFrom: "2026-09-28" });
    assert.deepStrictEqual(derived.map((x) => x.weekMonday), ["2026-10-05", "2026-11-30", "2026-12-14", "2027-01-04"], label + ": the derived weeks are unchanged");
  }
  // nothing cached and an untrusted read: no key is written (unknown stays unknown) and the run says none cached
  const w0 = erWorld({ davLists: null }), exp0 = await erClientExpect(w0), r0 = await erCall(w0, {});
  assert.deepStrictEqual(w0.upserts[0], exp0.mainRows, "no cache: the rows = the in-app refresh's");
  assert.ok(w0.upserts[0].every((x) => x.data.eastLists === undefined), "no cache and no trusted read: no key written");
  assert.ok(r0.body.ok === false && r0.body.lists.trusted === false && r0.body.lists.readAt === null && r0.body.lists.written === false && /cached lists kept \(none cached\)/.test(r0.body.summary), JSON.stringify(r0.body.lists) + " " + r0.body.summary);
});
acheck("P34 handler: a list that lost an upcoming week but still holds every week Davenport published with that flag is a real edit - taken (ok true); a week added is taken; an entry that is no Monday is dropped, named in the answer and the audit row (never in the cache, which keeps a count), and does not fail the run", async () => {
  const w = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), davLists: { backupMondays: ["2026-10-05", "2026-11-30", "2027-02-22"], fierceBackup: ["2026-12-14", "2026-12-15", 7] } }), exp = await erClientExpect(w);
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the rows = the in-app refresh's");
  const copy = { eastPrimary: ["2026-10-05", "2026-11-30", "2027-02-22"], eastBackup: ["2026-12-14"], readAt: ER_NOW, dropped: 2 };
  assert.ok(w.upserts[0].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(copy)), "1/4 left the list and 2/22 joined it; 10/5, published with isBackup, is still there: taken - " + JSON.stringify(w.upserts[0][0].data.eastLists));
  assert.strictEqual(r.body.ok, true, JSON.stringify(r.body.errors));
  assert.deepStrictEqual(r.body.lists, { trusted: true, eastPrimary: 3, eastBackup: 1, readAt: ER_NOW, written: true, dropped: [{ list: "fierceBackup", value: "2026-12-15" }, { list: "fierceBackup", value: "7" }], guard: [] });
  assert.ok(/East week lists read: 3 East-primary \+ 1 East-backup week\(s\), 2 entries dropped/.test(r.body.summary), r.body.summary);
  assert.ok(JSON.stringify(w.cache).indexOf("2026-12-15") < 0, "the dropped entry's text never reaches the cache");
  assert.deepStrictEqual(w.audit[0].detail.lists.dropped, r.body.lists.dropped, "the audit row names the dropped entries");
  // review C (11/11): the answer and the audit row name at most 20 dropped entries; the cache keeps the full count
  const junk = Array.from({ length: 25 }, (_, i) => "junk-" + i);
  const wj = erWorld({ davLists: { backupMondays: ["2026-10-05", "2026-11-30", "2027-01-04"].concat(junk), fierceBackup: ["2026-12-14"] } });
  const rj = await erCall(wj, {});
  assert.deepStrictEqual([rj.body.ok, rj.body.lists.dropped.length, rj.body.lists.dropped[19], wj.audit[0].detail.lists.dropped.length, wj.upserts[0][0].data.eastLists.dropped], [true, 20, { list: "backupMondays", value: "junk-19" }, 20, 25], "25 dropped entries: 20 named, the cache counts 25");
  assert.ok(/, 20 or more entries dropped/.test(rj.body.summary), "the summary cannot know the count past the 20 it names - it says so: " + rj.body.summary);
});
acheck("P34 handler: Davenport returns no published week at all (neither leg) - no week is written, so the cached lists stay where they are (the answer and the summary say not cached); the blob read failing stops the run as before (502, nothing written)", async () => {
  const w = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), davWeeks: [] }), exp = await erClientExpect(w);
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.strictEqual(r.body.weeks, 0, "no published week came back");
  assert.deepStrictEqual(w.upserts[0] || [], exp.mainRows, "what is written (older cached weeks whose vacation list moved) = the in-app refresh's rows");
  assert.ok((w.upserts[0] || []).every((x) => !x.data.eastLists || x.data.eastLists.readAt === ER_LISTS_OLD.readAt), "a cached week rewritten for its vacations keeps the copy it had - this run's read is written nowhere");
  assert.ok(r.body.lists.trusted === true && r.body.lists.written === false, "the lists were read but no week row holds them this run: " + JSON.stringify(r.body.lists));
  assert.ok(/East week lists read: 3 East-primary \+ 1 East-backup week\(s\) - NOT cached \(no published week row to hold them\)/.test(r.body.summary), "review A (11/11): the summary says the read was not cached: " + r.body.summary);
  assert.deepStrictEqual(ef.eastCachedLists(w.cache), ER_LISTS_OLD, "the cache still holds the earlier copy");
  const w2 = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), fail: { "dav:roster": 503 } });
  const r2 = await erCall(w2, {});
  assert.strictEqual(r2.status, 502, "a failed blob read stops the run");
  assert.deepStrictEqual([w2.upserts.length, ef.eastCachedLists(w2.cache)], [0, ER_LISTS_OLD], "nothing written; the cached lists stand");
  // the re-check (11/11): the MAIN upsert refused - the run stops (502, "nothing was written") and must not say written
  const w3 = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), fail: { "upsert#1": 500 } });
  const r3 = await erCall(w3, {});
  assert.strictEqual(r3.status, 502, "a refused main upsert stops the run: " + r3.text.slice(0, 200));
  assert.ok(r3.body && r3.body.lists && r3.body.lists.trusted === true && r3.body.lists.written === false, "...and its answer does not claim the lists were written: " + JSON.stringify(r3.body && r3.body.lists));
  assert.deepStrictEqual(ef.eastCachedLists(w3.cache), ER_LISTS_OLD, "...the cache keeps the earlier copy");
  // ...and the other way round (found by a mutant that never set written after the main upsert and still passed): the main
  // upsert went through and the EXTRA one is refused - the main-window weeks hold this run's lists, so written is true
  const w4 = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), fail: { "upsert#2": 500 } });
  const r4 = await erCall(w4, {});
  assert.ok(r4.status === 200 && r4.body.ok === false && r4.body.extra.weeks === 0 && /outside the window were NOT cached/.test(r4.body.error), "fixture: the extra upsert was refused: " + r4.text.slice(0, 300));
  assert.ok(r4.body.lists.trusted === true && r4.body.lists.written === true, "the main-window weeks hold the lists - written: " + JSON.stringify(r4.body.lists));
  assert.deepStrictEqual(ef.eastCachedLists(w4.cache), ER_LISTS_COPY, "...and the cache holds this run's copy");
  assert.ok(!/NOT cached \(no published week row/.test(r4.body.summary), "...the summary does not say the lists were not cached: " + r4.body.summary);
  // a DRY run says what would be, from the main leg alone when the extra leg plans nothing (the reviewer of round 3:
  // every dry-run case also had extra-leg rows, so the main leg's own expression was pinned by nothing but the byte pin):
  // no week at all -> false; main-window weeks while the extra read fails -> true; nothing is written either way
  const w5 = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), davWeeks: [] });
  const r5 = await erCall(w5, { body: { dryRun: true } });
  assert.ok(r5.status === 200 && r5.body.dryRun === true && r5.body.lists.trusted === true && r5.body.lists.written === false, "a dry run with no week to hold the lists: written false - " + r5.text.slice(0, 300));
  const w6 = erWorld({ cache: erCacheWithLists(ER_LISTS_OLD), fail: { "dav:weeks#2": 500 } });
  const r6 = await erCall(w6, { body: { dryRun: true } });
  assert.ok(r6.status === 200 && r6.body.dryRun === true && r6.body.extra.error && r6.body.lists.trusted === true && r6.body.lists.written === true, "a dry run whose extra read fails: the main-window weeks would hold the lists - written true: " + r6.text.slice(0, 300));
  assert.deepStrictEqual([w5.upserts.length, w6.upserts.length, w5.audit.length, w6.audit.length], [0, 0, 0, 0], "a dry run writes nothing");
});
acheck("P34 handler (review A, 11/11): Davenport's newest published week has slid out of the main window - the main read is empty and the extra leg re-reads the very weeks that carry the lists. The copy stays in the cache: the extra leg's weeks carry it too (a trusted read: this run's lists, written true; an untrusted one: the cached copy as it was) - the answer never says 'read' or 'kept' about lists the run has just stripped; a dry run plans the same", async () => {
  // Davenport's weeks end 2026-08-31, before the main window (2026-09-07 on). The cache ends there too; its weeks 2026-08-03 ..
  // 08-31 carry the copy an earlier refresh left (they were its main-window weeks then)
  const davWeeks = ER_DAV_WEEKS.filter((x) => x.week_monday <= "2026-08-31");
  const cache = () => erWorld().cache.filter((x) => x.week_monday <= "2026-08-31").map((x) => (x.week_monday >= "2026-08-03" ? Object.assign({}, x, { data: Object.assign({}, x.data, { eastLists: erClone(ER_LISTS_OLD) }) }) : x));
  const listed = (w) => ef.deriveFierceWeeks(w.cache.map((x) => ({ weekMonday: x.week_monday, data: x.data })), { deriveFrom: "2026-09-28" }).map((x) => x.weekMonday + ":" + x.silvisRole + ":" + x.source);
  const LISTED = ["2026-10-05:backup:list", "2026-11-30:backup:list", "2026-12-14:primary:list", "2027-01-04:backup:list"];
  // a trusted read
  const w = erWorld({ cache: cache(), davWeeks }), exp = await erClientExpect(w);
  assert.deepStrictEqual(listed(w), LISTED, "fixture: before the run the four listed weeks derive from the cached copy");
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  erCommon(w, r, "zero main weeks");
  assert.strictEqual(r.body.weeks, 0, "fixture: the main read is empty");
  assert.ok(exp.extraRows.length > 5 && ["2026-08-03", "2026-08-31"].every((m) => exp.extraRows.some((x) => x.week_monday === m)), "fixture: the extra leg rewrites the weeks that carried the copy");
  assert.deepStrictEqual(w.upserts[w.upserts.length - 1], exp.extraRows, "the extra upsert = the in-app refresh's rows");
  assert.ok(w.upserts[w.upserts.length - 1].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(ER_LISTS_COPY)), "every week of the extra leg carries this run's lists");
  assert.deepStrictEqual(ef.eastCachedLists(w.cache), ER_LISTS_COPY, "the cache holds the lists after the run (it held none before the fix)");
  assert.deepStrictEqual(listed(w), LISTED, "the listed weeks still derive");
  assert.deepStrictEqual(r.body.lists, { trusted: true, eastPrimary: 3, eastBackup: 1, readAt: ER_NOW, written: true, dropped: [], guard: [] }, "written: the extra leg's weeks hold them");
  assert.ok(/East week lists read: 3 East-primary \+ 1 East-backup week\(s\)/.test(r.body.summary) && !/NOT cached/.test(r.body.summary), r.body.summary);
  assert.deepStrictEqual(w.audit[0].detail.lists, r.body.lists, "the audit detail says the same");
  // an untrusted read (a key missing): the cached copy is KEPT - on the weeks the extra leg rewrites too
  const wb = erWorld({ cache: cache(), davWeeks, davLists: { fierceBackup: ["2026-12-14"] } }), expb = await erClientExpect(wb);
  const rb = await erCall(wb, {});
  assert.strictEqual(rb.status, 200, rb.text.slice(0, 300));
  assert.deepStrictEqual(wb.upserts[wb.upserts.length - 1], expb.extraRows, "untrusted: the extra upsert = the in-app refresh's rows");
  assert.deepStrictEqual(ef.eastCachedLists(wb.cache), ER_LISTS_OLD, "untrusted: the cache still holds the copy of the last good read, its own readAt");
  assert.deepStrictEqual(listed(wb), LISTED, "untrusted: the listed weeks still derive - 'the cached lists are kept' is true");
  assert.ok(rb.body.ok === false && rb.body.lists.trusted === false && rb.body.lists.readAt === ER_LISTS_OLD.readAt && rb.body.lists.written === true && rb.body.errors.some((e) => /the cached lists are kept/.test(e)), JSON.stringify(rb.body.lists) + " " + JSON.stringify(rb.body.errors));
  // the extra UPSERT refused (the re-check, 11/11): nothing this run wrote holds the lists - written stays false
  const nUp = w.upserts.length;
  const wu = erWorld({ cache: cache(), davWeeks, fail: { ["upsert#" + nUp]: 500 } });
  const ru = await erCall(wu, {});
  assert.ok(ru.status === 200 && ru.body.lists.trusted === true && ru.body.lists.written === false && ru.body.ok === false && /NOT cached \(no published week row to hold them\)/.test(ru.body.summary), "a refused extra upsert: read but not written - " + JSON.stringify(ru.body.lists) + " " + ru.body.summary);
  assert.deepStrictEqual(ef.eastCachedLists(wu.cache), ER_LISTS_OLD, "a refused extra upsert: the earlier copy stands");
  // the extra leg failing leaves the cache as it was (the copies stand where they were)
  const wc = erWorld({ cache: cache(), davWeeks, fail: { "dav:weeks#2": 503 } });
  const rc = await erCall(wc, {});
  assert.ok(rc.status === 200 && rc.body.lists.written === false && rc.body.ok === false, "a failed extra leg: nothing holds this run's lists - " + JSON.stringify(rc.body.lists));
  assert.deepStrictEqual(ef.eastCachedLists(wc.cache), ER_LISTS_OLD, "a failed extra leg: the earlier copy stands");
  // a dry run plans the same and writes nothing
  const wd = erWorld({ cache: cache(), davWeeks });
  const rd = await erCall(wd, { body: { dryRun: true } });
  assert.ok(rd.status === 200 && rd.body.lists.trusted === true && rd.body.lists.written === true && wd.upserts.length === 0, "dry run: the lists would be written with the extra leg's weeks; nothing is - " + JSON.stringify(rd.body.lists));
});
acheck("P34 handler (review C, 11/11) - the run's own floor and today reach the lists plan: a Monday before the main window's first Monday is not cached and that first Monday is (the floor is win.main.from, >=); a cached Monday of a PAST week that left the list is no loss (today is the run's Central date); an empty list over a cache with no copy is not taken while a published week carries its flag", async () => {
  // (1) the floor
  const win = ef.eastRefreshWindows("2026-10-16"), FLOOR = win.main.from, BEFORE = erMon(30);
  assert.ok(BEFORE < FLOOR && FLOOR < "2026-10-05" && ef.efIsMonday(BEFORE) && ef.efIsMonday(FLOOR), "fixture: " + BEFORE + " lies before the main window's first Monday " + FLOOR);
  const w = erWorld({ davLists: { backupMondays: ["2026-11-30", BEFORE, "2026-10-05", "2027-01-04"], fierceBackup: ["2026-12-14", FLOOR] } });
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  const copy = { eastPrimary: ["2026-10-05", "2026-11-30", "2027-01-04"], eastBackup: [FLOOR, "2026-12-14"], readAt: ER_NOW, dropped: 0 };
  assert.ok(w.upserts[0].length > 0 && w.upserts[0].every((x) => JSON.stringify(x.data.eastLists) === JSON.stringify(copy)), "the copy starts AT the main window's first Monday: " + JSON.stringify(w.upserts[0][0].data.eastLists));
  assert.deepStrictEqual([r.body.lists.eastPrimary, r.body.lists.eastBackup, r.body.ok], [3, 2, true], JSON.stringify(r.body.lists));
  // (2) today: the cached copy names 2026-09-28 - a week Davenport never published, already past on 10/16 - and the list
  // no longer has it (nor the published, flagged 10/05). A past week is no loss, so the read is taken; were today not the
  // run's date, 9/28 would count as lost and the list, lacking the published 10/05, would be refused
  const past = "2026-09-28", noPast = (rows) => rows.filter((x) => x.week_monday !== past);
  const cachePast = noPast(erCacheWithLists({ eastPrimary: [past, "2026-11-30"], eastBackup: ["2026-12-14"], readAt: "2026-10-15T10:30:07.000Z", dropped: 0 }));
  const w2 = erWorld({ cache: cachePast, davWeeks: noPast(ER_DAV_WEEKS), davLists: { backupMondays: ["2026-11-30"], fierceBackup: ["2026-12-14"] } });
  const r2 = await erCall(w2, {});
  assert.ok(r2.status === 200 && r2.body.lists.trusted === true && r2.body.ok === true, "a past week that left the list is no loss - the read is taken: " + JSON.stringify(r2.body.lists) + " " + JSON.stringify(r2.body.errors));
  assert.deepStrictEqual(ef.eastCachedLists(w2.cache), { eastPrimary: ["2026-11-30"], eastBackup: ["2026-12-14"], readAt: ER_NOW, dropped: 0 }, "...and cached");
  // (3) a cache with no copy and an EMPTY backupMondays while the published 10/05 carries isBackup: not taken, no key written
  const w3 = erWorld({ davLists: { backupMondays: [], fierceBackup: ["2026-12-14"] } }), exp3 = await erClientExpect(w3);
  const r3 = await erCall(w3, {});
  assert.deepStrictEqual(w3.upserts[0], exp3.mainRows, "cold cache, an empty list: the rows = the in-app refresh's");
  assert.ok(w3.cache.every((x) => x.data.eastLists === undefined), "nothing is cached - unknown stays unknown, never two lists with one of them wiped");
  assert.ok(r3.body.ok === false && r3.body.lists.trusted === false && r3.body.lists.readAt === null && r3.body.lists.guard.length === 1 && r3.body.lists.guard[0].why === "empty-while-published" && r3.body.errors.some((e) => /backupMondays came back empty although 1 published week\(s\) carry its flag \(2026-10-05\)/.test(e)), JSON.stringify(r3.body.lists) + " " + JSON.stringify(r3.body.errors));
  assert.ok(/East week lists NOT trusted - cached lists kept \(none cached\)/.test(r3.body.summary), r3.body.summary);
});
acheck("P34 handler (the re-check, 11/11): the verdict follows the cache's AGE as well as the read - after a gap longer than the vouching window (84 h) a list that lost an upcoming week is KEPT although it still names every published week carrying its flag, when that week lies outside the main window and its cached row is six days old (nothing this run read vouches for the list); the run's extra leg re-reads that week, so the NEXT run takes the very same read. With the row re-read a day ago the first run takes it", async () => {
  // Davenport: the ONE isBackup week is 2026-08-03 - before the main window (2026-09-07 on). backupMondays still names it
  // but no longer the cached, unpublished 2026-11-30 (a real edit there: the mark was taken off)
  const davWeeks = ER_DAV_WEEKS.map((x) => Object.assign({}, x, { data: Object.assign({}, x.data, { isBackup: x.week_monday === "2026-08-03" }) }));
  const davLists = { backupMondays: ["2027-01-04", "2026-08-03"], fierceBackup: ["2026-12-14"] };
  const OLD = { eastPrimary: ["2026-11-30", "2027-01-04"], eastBackup: ["2026-12-14"], readAt: "2026-10-10T12:00:07.000Z", dropped: 0 };
  const NEW = { eastPrimary: ["2027-01-04"], eastBackup: ["2026-12-14"], readAt: ER_NOW, dropped: 0 };
  // the cache as the refresh of 10/10 12:00 left it (every row stamped then - 142.5 h before this run): the flag on 8/3
  const cacheAt = (iso) => erCacheWithLists(OLD).map((x) => Object.assign({}, x, { fetched_at: iso, data: Object.assign({}, x.data, { isBackup: x.week_monday === "2026-08-03" }) }));
  const w = erWorld({ cache: cacheAt("2026-10-10T12:00:00+00:00"), davWeeks, davLists });
  const r1 = await erCall(w, {});
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 300));
  assert.deepStrictEqual([r1.body.lists.trusted, r1.body.lists.guard], [false, [{ list: "backupMondays", why: "lost-week", weeks: ["2026-11-30"], unmatched: [], published: 0 }]], "run 1: kept - no week this run can vouch for carries the flag: " + JSON.stringify(r1.body.lists));
  assert.ok(r1.body.ok === false && r1.body.errors.some((e) => e === "Davenport's backupMondays lost 2026-11-30; no published week to check it against - the cached lists are kept"), "run 1 is not ok and says which week: " + JSON.stringify(r1.body.errors));
  assert.deepStrictEqual(ef.eastCachedLists(w.cache), OLD, "run 1: the cached lists stand as they were, their own readAt");
  const aug = w.cache.find((x) => x.week_monday === "2026-08-03");
  assert.ok(aug.data.isBackup === true && Date.parse(aug.fetched_at) === Date.parse(ER_NOW), "run 1's extra leg re-read the flagged week (stamped by this run): " + aug.fetched_at);
  const r2 = await erCall(w, {});
  assert.strictEqual(r2.status, 200, r2.text.slice(0, 300));
  assert.deepStrictEqual([r2.body.lists.trusted, r2.body.lists.guard, r2.body.lists.written], [true, [], true], "run 2: the same read is taken - the flagged week was re-read by run 1: " + JSON.stringify(r2.body.lists));
  assert.ok(!r2.body.errors.some((e) => /backupMondays|fierceBackup/.test(e)), "run 2 names no list problem: " + JSON.stringify(r2.body.errors));
  assert.deepStrictEqual(ef.eastCachedLists(w.cache), NEW, "run 2: the cache holds the edited list (11/30 gone)");
  // the same world with the cache one day old: taken at once
  const wf = erWorld({ cache: cacheAt("2026-10-15T10:30:07+00:00"), davWeeks, davLists });
  const rf = await erCall(wf, {});
  assert.deepStrictEqual([rf.status, rf.body.lists.trusted, rf.body.lists.guard], [200, true, []], "a cache re-read yesterday: the read is taken on the first run");
  assert.deepStrictEqual(ef.eastCachedLists(wf.cache), NEW, "...and cached");
});
check("P34 guard = the in-app refresh's: the @eastRefresh eastListsGuard / eastListsGuardText / eastListsPlan equal east-feed.js's on the named cases (a missing key, a non-array, an empty list, a lost week with and without the published weeks still listed, a published week, a forecast row, the first read) - the generated battery above runs them under six time zones", () => {
  if (!ER) throw new Error("the @eastRefresh block did not load");
  const row = (m, data) => ({ week_monday: m, data: data || {} });
  const pub = [row("2026-11-09", { isBackup: true }), row("2026-12-07", { isFierceBackup: true }), row("2027-01-04", { isBackup: true }), row("2027-02-01", { isFierceBackup: true }), row("2027-02-15")];
  const cached = { eastPrimary: ["2027-02-22", "2027-04-19"], eastBackup: ["2027-03-29", "2027-05-24"], readAt: "2026-11-12T10:30:08.000Z", dropped: 0 };
  const full = { eastPrimary: ["2026-11-09", "2027-01-04", "2027-02-22", "2027-04-19"], eastBackup: ["2026-12-07", "2027-02-01", "2027-03-29", "2027-05-24"], problems: [], dropped: [] };
  const reads = [full, null, Object.assign({}, full, { eastPrimary: null, problems: [{ list: "backupMondays", why: "missing" }] }), Object.assign({}, full, { eastBackup: null, problems: [{ list: "fierceBackup", why: "not-array" }] }),
    Object.assign({}, full, { eastPrimary: [] }), Object.assign({}, full, { eastPrimary: [], eastBackup: [] }), Object.assign({}, full, { eastPrimary: ["2026-11-09", "2027-01-04", "2027-02-22"] }),
    Object.assign({}, full, { eastPrimary: ["2026-11-09", "2027-02-22"] }), Object.assign({}, full, { eastBackup: ["2027-02-01", "2027-03-29"] })];
  // review A (11/11): the vouched rows - worlds whose rows carry a fetched_at (re-read yesterday, three weeks ago, one a
  // year ago whose Monday has left the list, one that is no time), judged with and without the refresh's own time
  const stamped = (rows, iso) => rows.map((r) => Object.assign({}, r, { fetched_at: iso }));
  const staleFlag = Object.assign(row("2025-10-06", { isBackup: true }), { fetched_at: "2025-11-20T10:30:00+00:00" });
  const worlds = [pub, pub.concat([row("2027-02-22", { isBackup: false })]), pub.concat([row("2027-02-22", { isForecast: true, isBackup: true })]), pub.map((r) => row(r.week_monday, Object.assign({}, r.data, { isBackup: false }))), [], null,
    stamped(pub, "2026-11-22T10:30:09+00:00"), stamped(pub, "2026-11-01T10:30:00+00:00"), pub.concat([staleFlag]), stamped(pub, "2026-11-22T10:30:09+00:00").concat([staleFlag]), stamped(pub, "soon"), pub.map((r) => Object.assign({ fetchedAt: "2026-11-01T10:30:00.000Z" }, r)),
    // the re-check (11/11): the window's own edges against the plan's time 2026-11-23T10:30:08Z (84 h back = 11-19T22:30:08Z) -
    // exactly on it, one millisecond past it, two days and four days back (inside / outside), a day ahead, no time at all - and a
    // stale row that PUBLISHES a week a read has lost (it is no loss whoever publishes it). A mirror whose window, comparison or
    // reading of an odd stamp drifts from east-feed.js gives another verdict on one of these.
    stamped(pub, "2026-11-19T22:30:08.000Z"), stamped(pub, "2026-11-19T22:30:07.999Z"), stamped(pub, "2026-11-21T10:30:08.000Z"), stamped(pub, "2026-11-19T10:30:08.000Z"),
    stamped(pub, "2026-11-24T10:30:08.000Z"), stamped(pub, null), pub.concat([Object.assign(row("2027-04-19", {}), { fetched_at: "2025-01-01T00:00:00+00:00" })])];
  const NOWS = [undefined, "2026-11-23T10:30:08.000Z", "2027-03-01T10:30:08.000Z", "no time"];
  let n = 0, kept = 0, byNow = 0, floorKept = 0;
  reads.forEach((rd) => worlds.forEach((w) => [cached, null].forEach((c) => ["2026-11-23", "2027-03-01", null].forEach((today) => {
    NOWS.forEach((now) => {
      const a = ER.eastListsGuard(erClone(rd), erClone(c), erClone(w), today, now), b = ef.eastListsGuard(erClone(rd), erClone(c), erClone(w), today, now);
      assert.deepStrictEqual(a, b, "guard " + JSON.stringify([rd && rd.eastPrimary, c && 1, w && w.length, today, now]));
      a.problems.forEach((p) => { assert.strictEqual(ER.eastListsGuardText(p), ef.eastListsGuardText(p), "words for " + p.why); assert.ok(ER.eastListsGuardText(p).length <= 200 && /kept/.test(ER.eastListsGuardText(p)), "the words say kept, <= 200 characters"); });
      n++; if (!a.ok) kept++;
      if (now !== undefined && a.ok !== ER.eastListsGuard(erClone(rd), erClone(c), erClone(w), today).ok) byNow++;
    });
    // the plan: the cache rows as the database returns them (the copy on each, a fetched_at where the world has one)
    const feed = { weeks: (w || []).filter((r) => r.fetched_at === undefined && r.fetchedAt === undefined).map((r) => ({ weekMonday: r.week_monday, data: r.data })), fetchedAt: "2026-11-23T10:30:08.000Z", lists: rd };
    const cacheRows = (w || pub).map((r) => Object.assign({}, r, { data: c ? Object.assign({}, r.data, { eastLists: c }) : r.data }));
    // review C (11/11): the floor at a listed Monday too (2026-11-09 is on the list: >= keeps it, > would drop it), and none
    ["2026-10-26", "2026-11-09", null].forEach((from) => {
      const pa = ER.eastListsPlan(erClone(feed), erClone(cacheRows), today, from), pb = ef.eastListsPlan(erClone(feed), erClone(cacheRows), today, from);
      assert.deepStrictEqual(pa, pb, "plan " + JSON.stringify([rd && rd.eastPrimary, c && 1, w && w.length, today, from]));
      if (pa.trusted && from === "2026-11-09" && rd.eastPrimary.indexOf("2026-11-09") >= 0) { assert.strictEqual(pa.lists.eastPrimary[0], "2026-11-09", "the floor's own Monday is kept"); floorKept++; }
    });
  }))));
  assert.ok(floorKept > 20, "the floor's own Monday was on the list in " + floorKept + " trusted plans");
  assert.ok(n === reads.length * worlds.length * 2 * 3 * NOWS.length && n === 4104 && kept > 600 && kept < n, "the cases reach both verdicts (" + kept + " kept of " + n + ")");
  // the edges, said out loud on BOTH sides (a slip made on both sides alike is no parity failure)
  const lossy = Object.assign({}, full, { eastPrimary: ["2026-11-09", "2027-01-04", "2027-02-22"] }), N1 = "2026-11-23T10:30:08.000Z";
  const verdict = (side, stamp) => side.eastListsGuard(erClone(lossy), erClone(cached), stamped(pub, stamp), "2026-11-23", N1).ok;
  [ER, ef].forEach((side) => assert.deepStrictEqual([verdict(side, "2026-11-19T22:30:08.000Z"), verdict(side, "2026-11-19T22:30:07.999Z"), verdict(side, "2026-11-20T10:30:00.000Z"), verdict(side, "2026-11-19T10:30:08.000Z"), verdict(side, "2026-11-24T10:30:08.000Z"), verdict(side, null)],
    [true, false, true, false, true, false], "the vouching window on " + (side === ER ? "the mirror" : "east-feed.js") + ": 84 h inclusive, three days back inside, four outside, a stamp ahead counts, none does not"));
  assert.ok(byNow > 10, "the refresh's time changes the verdict in some cases (" + byNow + ") - the vouched-rows rule is exercised on both sides");
  assert.strictEqual(ER.eastListsGuardText(null), ef.eastListsGuardText(null));
  // review C (11/11): two copies carrying one readAt - both sides take the first row's (a mirror-only > / >= slip is seen)
  const sameAt = [row("2027-01-04", { eastLists: { eastPrimary: ["2027-02-22"], eastBackup: [], readAt: "2026-11-12T10:30:08.000Z" } }), row("2027-01-11", { eastLists: { eastPrimary: ["2027-04-19"], eastBackup: [], readAt: "2026-11-12T10:30:08.000Z" } })];
  assert.deepStrictEqual([ER.eastCachedLists(erClone(sameAt)), ER.eastCachedLists(erClone(sameAt)).eastPrimary], [ef.eastCachedLists(erClone(sameAt)), ["2027-02-22"]], "the cached copy: one readAt on two rows - the first row's, on both sides");
});
check("P34 edge-functions/README.md: the east-feed-refresh row names v3 deployed 2026-11-30 18:43:25 UTC; section 3's '2026-11-11 - the East week lists' (Status DEPLOYED; the observed paragraphs - the hand-run deploy, the dry-run proof and the first refresh) says why, the change (the lists from the blob already read - no request added; the seven mirrored functions; data.eastLists on the main upsert; the lists block in the answer and the audit row; the guard that keeps both cached lists), the order (the client first, the deploy the same day - v2 drops the key each morning until then), the deploy script and what it checks (the live copy = the deployed v2's bytes), the dry-run proof (the secret from Vault, never typed) and the rollback; section 5's sample and section 7's rollback name it; ASCII", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### 2026-11-11 - the East week lists (east-feed-refresh v3; Prompt 34)");
  assert.ok(i > s3.indexOf("### 2026-10-26 - the PGRST303 retry") && s3.indexOf("### 2026-10-26 - the PGRST303 retry") > 0, "the subsection follows the retry's");
  // bounded deliberately 11/27 (Prompt 38): section 3 has a later subsection now (the close summary as text) - this record ends at
  // the next ### heading, so that subsection's own Status line (DEPLOYED once its record step lands) is not read as this one's
  const j3 = s3.indexOf("\n### ", i + 10);
  const rec = s3.slice(i, j3 < 0 ? undefined : j3), flat = rec.replace(/\s+/g, " ");
  // pins moved deliberately 11/30 (the deploy's record step): Status DEPLOYED, the two observed paragraphs, the row's and section
  // 7's v3
  assert.ok(flat.includes("*Status: DEPLOYED 2026-11-30 18:43:25 UTC by Claude Code on Faraz's go (the steps of `deploy-east-lists.sh` run by hand, log `deploy-east-lists-manual-20261130T184321Z.log`, DEPLOYED AND VERIFIED): `east-feed-refresh` v2 -> v3.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-11-30 18:43:25 UTC, v2 -> v3");
  {
    const obAt = flat.indexOf("**Observed** (deploy, 2026-11-30");
    const prAt = flat.indexOf("**Observed** (the dry-run proof and the first refresh, 2026-11-30");
    const planEnd = flat.indexOf("Then, in the app: Setup > East feed");
    assert.ok(planEnd > 0 && obAt > planEnd && prAt > obAt && flat.indexOf("Rollback: section 7") > prAt, "the two observed paragraphs, after the plan and before the rollback line");
    const ob = flat.slice(obAt, prAt), pr = flat.slice(prAt);
    ["`deploy-east-lists-20261130T182930Z.log`, 18:29:30Z): nothing deployed, the live copy the deployed v2 byte for byte (`" + RETRY_DEPLOYED_SHA256["east-feed-refresh"].slice(0, 12) + "...`, CRLF-normalised)", "`backup-east-lists-20261130T182930Z`",
      "asks for DEPLOY at the terminal, which Claude Code cannot type at, so its steps were run by hand in its order", "started 18:43:21Z", "Step 0: the repo file the pinned hash (`" + EAST_LISTS_DEPLOYED_SHA256.slice(0, 12) + "...`)",
      "Step 1: `east-feed-refresh` ACTIVE, `verify_jwt` false, v2.", "Step 2: the clock 18:43 UTC (outside 10:20 - 10:35).", "answered `Deployed Functions.`",
      "Step 5: ACTIVE, one version up, `verify_jwt` false - v3 (`functions list` read again by Claude Code through the Supabase API afterwards: updated 2026-11-30 18:43:25 UTC;",
      "Step 6: the re-download the staged file (`" + EAST_LISTS_DEPLOYED_SHA256.slice(0, 12) + "...`).", "Step 7: the unauthenticated POST 401",
      "The source's own header still reads `v3 on base v2 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v3",
      "that wording flips, with its pin, at the next source change."].forEach((s) => assert.ok(ob.includes(s), "observed (deploy): " + s));
    // review (11/30): in a dry run `written` means "would be written" - the record says so beside the value
    ["`net._http_response` id 1819, `200`, `timed_out` false, `error_msg` null", "`ok` true, `errors` `[]`", "`\"trusted\": true`, `\"eastPrimary\": 8`, `\"eastBackup\": 6`, `\"written\": true` (in a dry run: would be written), an empty `guard` and nothing dropped - the proof passed.",
      "the daily job's own body, `'{}'::jsonb` (section 4)", "id 1820, `200`, `ok` true", "all 60 `east_feed` rows carry `data.eastLists`",
      "Not observed yet: v3's first scheduled run (the job `silvis-east-feed-daily`, 2026-12-01 10:30 UTC)."].forEach((s) => assert.ok(pr.includes(s), "observed (the proof): " + s));
    const ny = [...flat.matchAll(/not observed yet/gi)].map((m) => m.index);
    assert.ok(ny.length === 1 && ny[0] > prAt, "'not observed yet' only in the proof paragraph's closing sentence, in any case: " + ny.join(", "));
  }
  ["`backupMondays` (Fierce East primary -> Silvis backup all week)", "`fierceBackup` (Fierce East backup -> Silvis primary all week)", "no request is added",
    "`efIsMonday`, `eastListsFromBlob`, `eastCachedLists`, `eastListsGuard`, `eastListsGuardText`, `eastListsPlan` and `eastAttachLists`",
    "`data.eastLists = { eastPrimary, eastBackup, readAt, dropped }`", "`lists { trusted, eastPrimary, eastBackup, readAt, written, dropped, guard }`",
    "keeps BOTH cached lists as they are", "Never \"no Fierce weeks\"", "No new secret, table, RPC or cron change", "The order: the client first",
    "v2's 10:30 UTC upsert rewrites the main-window payloads WITHOUT the key", "`deploy-east-lists.sh`", "asks for DEPLOY in capital letters",
    "the secret is read from Vault, never typed", "Rollback: section 7"].forEach((s) => assert.ok(flat.includes(s), "the record says: " + s));
  assert.ok(flat.includes("`" + RETRY_DEPLOYED_SHA256["east-feed-refresh"].slice(0, 12) + "...`"), "the record names the deployed v2's hash - the live copy the script's backup must equal");
  assert.ok(rec.includes("select net.http_post(\n  url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh',") && rec.includes("  body := '{\"dryRun\":true}'::jsonb,\n  timeout_milliseconds := 60000);") && rec.includes("content::jsonb->'lists' as lists"), "the dry-run proof: the Prompt 31 statement, read back with the lists in view");
  assert.ok(rec.includes("coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')") && !/eyJ|sb_secret_/.test(rec), "the secret comes from Vault; no key or secret value in the record");
  ER_API.slice(-7).forEach((k) => assert.ok(flat.includes("`" + k + "`"), "the record names " + k));
  const efRow = readme.split("\n").find((l) => l.startsWith("| `east-feed-refresh` |")) || "";
  // pin moved deliberately 12/16 (A9's deploy record step): v4 follows v3 in the row (it read "... a first refresh at 18:44 UTC)
  // | never |"); kept intent: the row names v3 deployed, and no NOT deployed is left in it
  assert.ok(efRow.includes("v3 (the East week lists - Prompt 34, section 3's \"2026-11-11 - the East week lists\") deployed 2026-11-30 18:43:25 UTC (its dry-run proof `200`, `ok` `true`; both lists cached by a first refresh at 18:44 UTC); v4 (") && !/NOT deployed/.test(efRow), "the row names v3 deployed 2026-11-30 18:43:25 UTC, then v4 - no NOT deployed left");
  const s5 = readme.slice(readme.indexOf("### east-feed-refresh (Prompt 31 Part A"), readme.indexOf("## 6."));
  assert.ok(s5.includes("\"lists\":{\"trusted\":true,\"eastPrimary\":N,\"eastBackup\":N"), "section 5's dry-run sample names the lists block");
  // review (11/30): section 5's sample comment names v3 deployed - the README is outside the docs sweep below, so it is pinned here
  assert.ok(s5.includes("#   v3 (the East week lists, deployed 2026-11-30 18:43:25 UTC - section 3's \"2026-11-11 - the East week lists\") adds, before \"would\":") && !/v3 \(the East week lists, prepared/.test(s5), "section 5's sample: v3 deployed, never 'prepared'");
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(s7.includes("The East week lists (section 3, \"2026-11-11 - the East week lists\"; `east-feed-refresh` v3)") && s7.includes("backup-east-lists-<UTC stamp>") && s7.includes("The backup is the deployed v2 (the retry stays)"), "section 7: the rollback of the lists deploy");
  assert.ok(s7.includes("Since 2026-11-30 18:43:25 UTC the live `east-feed-refresh` is v3 (section 3's record): that deploy's backup is the workdir's") && s7.includes("`backup-east-lists-20261130T182930Z` folder (the deployed v2, `" + RETRY_DEPLOYED_SHA256["east-feed-refresh"].slice(0, 12) + "...` - the dry run's download;") && s7.includes("(its `east-feed-refresh` backup is v1) would take v3's change away too."), "section 7: the deployed v3's own backup folder, and the retry rollback that would take v3 away (11/30 record step)");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII");
});
// Prompt 38 (review, 11/27): the v12 records are pinned the way the v3 ones above are - the README cannot drift from
// RETRY_DEPLOYED_SHA256 / CLOSE_TEXT_DEPLOYED_SHA256, the script or the record step's flip without a failure - pins moved
// deliberately 11/28 (the deploy's record step): Status DEPLOYED, the observed paragraph, the row's and section 7's v12
check("Prompt 38 edge-functions/README.md: the daily-reminder row names v11 and v12 deployed (v12 2026-11-28 15:41:28 UTC); section 3's '2026-11-27 - the close summary as text' (Status DEPLOYED, the observed paragraph from the log) says why, the change (offersClosedLine, the text summary, detail.rollcall_summary), the order (the client first), the deploy script and what it checks (the live copy = the deployed v11's bytes; not from :50 to :05; DEPLOY; --no-verify-jwt --use-api), the proof (the dry run's OWN pg_net row, the secret from Vault, never typed; never a curl.exe -d body from PowerShell 5.1) and the rollback; section 5's sample and warning and section 7's rollback name it; ASCII", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### 2026-11-27 - the close summary as text (daily-reminder v12; Prompt 38)");
  assert.ok(i > 0 && i > s3.indexOf("### 2026-11-11 - the East week lists"), "the subsection follows the East lists'");
  const j = s3.indexOf("\n### ", i + 10);
  const rec = s3.slice(i, j < 0 ? undefined : j), flat = rec.replace(/\s+/g, " ");
  // the record step (11/28): DEPLOYED, the versions, the observed paragraph from the log
  assert.ok(flat.includes("*Status: DEPLOYED 2026-11-28 15:41:28 UTC by Faraz (`deploy-close-summary.sh`, log `deploy-close-summary-20261128T154103Z.log`, DEPLOYED AND VERIFIED): `daily-reminder` v11 -> v12.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-11-28 15:41:28 UTC, v11 -> v12");
  assert.ok(flat.includes("merged as main `7f65a7b`, `e16a305` and `9fbdacb` (the client live as 2026.11.28a, build `f4de34e`)"), "the Status line names the merge and the live client");
  const obAt = flat.indexOf("**Observed** (deploy, 2026-11-28");
  assert.ok(obAt > 0, "the observed paragraph");
  const ob = flat.slice(obAt);
  ["started 15:41:03Z from the main clone at `f4de34e`", "the repo file the pinned hash (`" + CLOSE_TEXT_DEPLOYED_SHA256.slice(0, 12) + "...`)", "`daily-reminder` ACTIVE, `verify_jwt` false, v11",
    "`backup-close-summary-20261128T154103Z` folder, the deployed v11 byte for byte (`" + RETRY_DEPLOYED_SHA256["daily-reminder"].slice(0, 12) + "...`", "the clock 15:41 UTC, 15:41 after DEPLOY was typed",
    "ACTIVE, one version up, `verify_jwt` false - v12 (`functions list` read again by Claude Code through the Supabase API afterwards: updated 15:41:28 UTC",
    "Claude Code hashed the workdir's re-downloaded copy afterwards: `" + CLOSE_TEXT_DEPLOYED_SHA256.slice(0, 12) + "...`, the repo file's", "the unauthenticated POST 401 (`function_edge_logs`: 15:41:33Z, version 12)"].forEach((s) => assert.ok(ob.includes(s), "observed: " + s));
  // the first scheduled run on v12 (16:00 UTC, read-only): the cron's {} body passes reminderBody - and what is still not observed
  assert.ok(ob.includes("`daily-reminder` v12's hourly run at 16:00 UTC answered 200 (`net._http_response` id 1759: `dry_run` false, `sent` 0, `failed` 0, `skipped_wrong_hour` 2; `function_edge_logs` POST 200 on version 12 in 3388 ms, pg_net's call) - the cron's `{}` body passes `reminderBody`."), "observed: v12's first hourly run, 200 on version 12");
  // pins moved deliberately 11/28 evening (Prompt 39, the proof's record step): the offers dry-run proof is observed (Cowork ran
  // the statements on Faraz's authorization) - the deploy paragraph hands what was read since to the proof's paragraph, which holds
  // its values and ends with what is still not observed; "not observed yet" stands only there
  {
    const iRun = ob.indexOf("v12's hourly run at 16:00 UTC answered 200");
    const iProof = ob.indexOf("**Observed** (the offers dry-run proof, 2026-11-28 - the statements above, each run once by Cowork on Faraz's authorization, everything else read-only; the values pasted back and recorded by Claude Code)");
    assert.ok(iRun > 0 && ob.includes("passes `reminderBody`. The offers dry-run proof and the other runs were not observed at the deploy - the next paragraph has what was read since.") && iProof > iRun, "the deploy paragraph hands over to the proof's paragraph, which follows the first run");
    const pr = ob.slice(iProof);
    ["first `functions list` - `daily-reminder` ACTIVE, version 12, `verify_jwt` false, updated 2026-11-28 15:41:28 UTC - and no period upcoming (Cowork's read-only read of `call_periods` the same evening: the one period after today, \"Jan 2027 - Jun 2027\", closed on 11/23).",
      "The first read-back found the dry run's own answer: `net._http_response` id 1768, `200`, `timed_out` false, `error_msg` null, created 2026-11-28 22:48:31.80426+00, `periods` 0 (none upcoming), nothing composed or sent - the proof passed."].forEach((s) => assert.ok(pr.includes(s), "the proof: " + s));
    const nA = pr.indexOf("Not observed yet:");
    assert.ok(nA > pr.indexOf("the proof passed."), "the proof's paragraph ends with what is still not observed");
    ["v12's first `offers` run (`silvis-offers-daily`, 13:00 UTC - 2026-11-29's is the first on v12; 11/28's ran on v11, before the deploy)", "first `open-shifts` run (Monday 2026-11-30 12:00 UTC)", "the first close's text summary (the next period's close)"].forEach((s) => assert.ok(pr.slice(nA).includes(s), "not observed yet: " + s));
    assert.ok(!/proof/.test(pr.slice(nA)), "the proof is no longer among the not-observed");
    const ny = [...flat.matchAll(/not observed yet/gi)].map((m) => m.index);
    assert.ok(ny.length === 1 && ny[0] === flat.indexOf("Not observed yet: v12's first `offers` run"), "'not observed yet' only in the proof paragraph's closing sentence, in any case: " + ny.join(", "));
  }
  assert.ok(ob.includes("The source's own header still reads `v12 on base v11 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose: the repo copy stays byte-identical to the deployed v12") && ob.includes("that wording flips, with its pin, at the next source change"), "the flip rule");
  ["`offersClosedLine(words)`", "`detail.rollcall_summary`", "The order: the client first", "`deploy-close-summary.sh`", "`--no-verify-jwt --use-api`", "DEPLOY in capital letters", "not from :50 to :05", "`" + RETRY_DEPLOYED_SHA256["daily-reminder"].slice(0, 12) + "...`", "The 11/23 row stays as it is"].forEach((s) => assert.ok(flat.includes(s), "the record names " + s));
  assert.ok(flat.includes("body := '{\"mode\":\"offers\",\"dryRun\":true}'::jsonb") && flat.includes("vault.decrypted_secrets where name = 'silvis_cron_secret'") && flat.includes("like '{\"mode\":\"offers\",\"dry_run\":true,%'"), "the proof: the offers dry run through pg_net, the secret from Vault, read back by the dry run's OWN row");
  assert.ok(!/like '\{"mode":"offers"%'/.test(rec), "never the old read-back that also matches the live 13:00 run's answer");
  assert.ok(flat.includes("never a `curl.exe -d` body from PowerShell 5.1"), "the PowerShell 5.1 warning");
  const row = readme.split("\n").find((l) => l.startsWith("| `daily-reminder` |")) || "";
  assert.ok(row.includes("v11 (the PGRST303 retry, section 3's \"2026-10-26 - the PGRST303 retry\") deployed 2026-10-27 03:30:19 UTC") && row.includes("v12 (the close summary as text - Prompt 38, section 3's \"2026-11-27 - the close summary as text\") deployed 2026-11-28 15:41:28 UTC") && !/NOT deployed/.test(row), "the slug row: v11 and v12 deployed (v12 2026-11-28 15:41:28 UTC) - no NOT deployed left");
  const s5 = readme.slice(readme.indexOf("### daily-reminder\n```powershell"), readme.indexOf("### east-feed-refresh (Prompt 31 Part A"));
  assert.ok(s5.includes("\"rollcall_summary\":{\"painted\":[\"s?\"],\"added_vacations\":[\"s?\"],\"following_rules\":[\"s?\"]}") && s5.includes("!! WINDOWS POWERSHELL 5.1"), "section 5: the sample's rollcall_summary and the PowerShell warning at the block's top");
  assert.ok(!s5.includes("(or the curl above)") && !s5.includes("(or the\ncurl above)"), "no 'or the curl above' left without the warning");
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(s7.includes("The close summary as text (section 3, \"2026-11-27 - the close summary as text\"; `daily-reminder` v12)") && s7.includes("backup-close-summary-<UTC stamp>\\daily-reminder\\index.ts") && s7.includes("The backup is the deployed v11 (the retry stays)"), "section 7: the rollback of the v12 deploy");
  assert.ok(s7.includes("Since 2026-11-28 15:41:28 UTC the live `daily-reminder` is v12 (section 3's record): that deploy's backup is the workdir's") && s7.includes("`backup-close-summary-20261128T154103Z` folder (the deployed v11, `" + RETRY_DEPLOYED_SHA256["daily-reminder"].slice(0, 12) + "...`)") && s7.includes("(`deploy-close-summary-20261128T154103Z.log`) holds its two rollback lines"), "section 7: the deployed v12's own backup folder and log (11/28 record step)");
  assert.ok(s5.includes("v11 (live until the v12 deploy, 2026-11-28 15:41:28 UTC) read a body it could not parse as {}") && !s5.includes("v11 (live until the v12 deploy) reads"), "section 5's warning: v11 in the past since the deploy");
  {
    const s5i = readme.slice(readme.indexOf("## 5. Verification"), readme.indexOf("## 6. Invocations"));
    // pin moved deliberately 11/28 (the body fails closed): the sentence names office-notifications v7 live until the v8 deploy
    // and v8 answering 400; pin moved deliberately 11/28 (v8's record step): v7 in the past, v12 and v8 both live
    assert.ok(s5i.includes("secret must never get one: office-notifications v7 (live until the v8 deploy,\n2026-11-28 17:54:16 UTC) read a broken body as `{}` - a LIVE send, as daily-reminder\nv11 did; daily-reminder v12 and office-notifications v8 (both live since 2026-11-28)\nanswer it 400 - so their lines past the gate use `Invoke-RestMethod") && !s5i.includes("daily-reminder v11 and office-notifications read a broken") && !s5i.includes("office-notifications reads a broken body as `{}`") && !s5i.includes("(live until the v8 deploy -\nsection 3) reads"), "section 5's intro: office-notifications v7 read a broken body as {} until the v8 deploy (2026-11-28 17:54:16 UTC), as daily-reminder v11 did; v12 and v8 answer it 400");
  }
  // review 2 (11/28): section 5 sends no JSON body past a gate as curl.exe -d '<json>' - Windows PowerShell 5.1 strips its inner
  // quotes, and office-notifications (like daily-reminder v11, live until 2026-11-28 15:41:28 UTC) reads the broken body as {}
  // (a LIVE send); those lines use Invoke-RestMethod / Invoke-WebRequest (or east-feed-refresh's stdin)
  const s5all = readme.slice(readme.indexOf("## 5. Verification"), readme.indexOf("## 6. Invocations"));
  // office-notifications reads a broken body as {} (a LIVE send), as daily-reminder v11 did (v12 answers it 400): no curl.exe -d
  // line reaches either past a gate - the cron secret or a JWT (fix-check of review 2); send-notification refuses a broken body
  // (400) and keeps its lines
  const risky = s5all.split("\n").filter((l) => /^curl\.exe /.test(l) && /\$URL\/(daily-reminder|office-notifications)\b/.test(l) && / -d \x27/.test(l) && (l.includes("-H \"x-cron-secret: $SECRET\"") || l.includes("Authorization: Bearer")));
  assert.deepStrictEqual(risky, [], "section 5: no curl.exe -d body past a gate to daily-reminder / office-notifications: " + risky.join(" | ").slice(0, 300));
  assert.ok(s5all.includes("send-notification answers a broken body 400 (\"JSON body required\") and sends nothing") && s5all.includes("The functions behind the CRON"), "the intro scopes the rule to the cron-gated functions and says what send-notification does");
  ["'{\"dryRun\":true}'", "'{\"mode\":\"open-shifts\",\"dryRun\":true}'", "'{\"mode\":\"offers\",\"dryRun\":true}'", "'{\"mode\":\"digest\",\"dryRun\":true}'", "'{\"mode\":\"rebaseline\"}'"].forEach((b) => assert.ok(s5all.split("\n").some((l) => l.startsWith("Invoke-RestMethod -Method Post -Uri \"$URL/") && l.includes("-Headers @{ \"x-cron-secret\" = $SECRET } -ContentType \"application/json\" -Body " + b)), "section 5: " + b + " goes through Invoke-RestMethod"));
  ["'{\"mode\":\"nope\"}'", "'{\"mode\":\"publish\"}'"].forEach((b) => assert.ok(s5all.split("\n").some((l) => l.startsWith("try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri \"$URL/") && l.includes("-Body " + b + ").StatusCode } catch { [int]$_.Exception.Response.StatusCode }")), "section 5: " + b + " reads only the status, through Invoke-WebRequest"));
  assert.ok(s5all.split("!! WINDOWS POWERSHELL 5.1").length - 1 === 2 && s5all.includes("v12 answers it 400 (it fails closed - section 3)"), "the warning at the top of both blocks (daily-reminder and office-notifications)");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII");
});
// Prompt 38 record (11/28): the record step's fact-check found a sentence the step had missed (the build guide's offers-mode
// paragraph still said "from v12 - Prompt 38, prepared"), so CLAUDE.md and every tracked doc are swept: no mention of
// daily-reminder v12 / the close summary as text / rollcall_summary / deploy-close-summary.sh there still says prepared or not
// deployed. Windowed around each mention - P31A5's sweep by block (data-layer) would read CLAUDE.md's milestone bullet as one
// block, and that bullet also held east-feed-refresh's prepared v3 (deployed since 11/30 - the sweep after this one). The
// README's record has its own pins (the check above).
check("Prompt 38 record (11/28): CLAUDE.md and the tracked docs name daily-reminder v12 deployed 2026-11-28 (CLAUDE.md's two lines, the build guide's Text-only bullet and offers-mode paragraph, SCHEMA-REVIEW's audit_log row), and no mention of v12 / the close summary as text / rollcall_summary / deploy-close-summary.sh there still says prepared, NOT deployed or waits for its deploy", () => {
  const docs = ["CLAUDE.md"].concat(fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => "docs/" + f));
  assert.ok(docs.includes("docs/SILVIS-BUILD-GUIDE.md") && docs.includes("docs/SCHEMA-REVIEW.md") && docs.includes("docs/SILVIS-CALL-RULES.md"), "the sweep reads CLAUDE.md and the docs: " + docs.join(", "));
  const flatOf = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\s+/g, " ");
  const NAMES = /daily-reminder`? v12|v12 - Prompt 38|v12 \(the close|close summary as text|rollcall_summary|deploy-close-summary/g;
  const OLD = /prepared, NOT deployed|NOT deployed|not deployed|is prepared|waits for it|Prompt 38, prepared|Faraz's own step after it is/;
  const hits = [];
  let seen = 0;
  docs.forEach((rel) => {
    const t = flatOf(rel);
    for (const m of t.matchAll(NAMES)) {
      seen++;
      const w = t.slice(Math.max(0, m.index - 220), m.index + 260);
      if (OLD.test(w)) hits.push(rel + ": ..." + w.slice(0, 220) + "...");
    }
  });
  assert.ok(seen >= 6, "the sweep met the v12 mentions (" + seen + ")");
  assert.deepStrictEqual(hits, [], "no mention of daily-reminder v12 in CLAUDE.md or the docs still says it is prepared / not deployed");
  const cm = flatOf("CLAUDE.md"), guide = flatOf("docs/SILVIS-BUILD-GUIDE.md"), sr = flatOf("docs/SCHEMA-REVIEW.md");
  assert.ok(cm.includes("instead of running the live hourly reminder) is deployed - 2026-11-28 15:41:28 UTC, Faraz's `deploy-close-summary.sh`") && cm.includes("`daily-reminder` v12 was deployed after it (2026-11-28 15:41:28 UTC, Faraz's `deploy-close-summary.sh`;"), "CLAUDE.md: v12 deployed 2026-11-28 15:41:28 UTC, in both lines");
  assert.ok(guide.includes("- deployed 2026-11-28 15:41:28 UTC by Faraz (`deploy-close-summary.sh`; `edge-functions/README.md`") && guide.includes("(and, from v12 - Prompt 38, deployed 2026-11-28 - the close's one line of e-mail words"), "the build guide: v12 deployed, in both places");
  assert.ok(sr.includes("in v12 (deployed 2026-11-28 15:41:28 UTC - `edge-functions/README.md` section 3) as text"), "SCHEMA-REVIEW's audit_log row: v12 deployed");
});
// Prompt 34 record (11/30): the v3 deploy's record step sweeps CLAUDE.md and every tracked doc the way the Prompt 38 record does -
// no mention of east-feed-refresh v3 / the East week lists / deploy-east-lists.sh there still says prepared, NOT deployed or waits
// for its deploy (CLAUDE.md's Prompt 34 line, the build guide's section 26 status line and 26.6 heading, and the rules doc's item 29
// said so until this step). Windowed around each mention, as above. The README's record has its own pins (the P34 check).
check("Prompt 34 record (11/30): CLAUDE.md and the tracked docs name east-feed-refresh v3 deployed 2026-11-30 18:43:25 UTC (CLAUDE.md's Prompt 34 line, the build guide's section 26 status line, 26.6 heading and deployed paragraph, the rules doc's item 29), and no mention of v3 / the East week lists / deploy-east-lists.sh there still says prepared, NOT deployed or waits for its deploy", () => {
  const docs = ["CLAUDE.md"].concat(fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => "docs/" + f));
  assert.ok(docs.includes("docs/SILVIS-BUILD-GUIDE.md") && docs.includes("docs/SILVIS-CALL-RULES.md"), "the sweep reads CLAUDE.md and the docs: " + docs.join(", "));
  const flatOf = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\s+/g, " ");
  // review (11/30): "the server function v3" is a name too, and "until ... v3 is deployed" is old words (two passages kept them)
  const NAMES = /east-feed-refresh`? v3|v3 \(the East week lists|the East week lists|deploy-east-lists|function's v3|function v3/g;
  const OLD = /prepared, NOT deployed|NOT deployed|not deployed|is prepared|waits for (it|its deploy|Faraz's deploy)|prepared; the deploy is|Faraz's own Prompt 34 step|[Uu]ntil (the server function |`?east-feed-refresh`? )?v3 is deployed/;
  const hits = [];
  let seen = 0;
  docs.forEach((rel) => {
    const t = flatOf(rel);
    for (const m of t.matchAll(NAMES)) {
      seen++;
      const w = t.slice(Math.max(0, m.index - 220), m.index + 260);
      if (OLD.test(w)) hits.push(rel + ": ..." + w.slice(0, 220) + "...");
    }
  });
  assert.ok(seen >= 5, "the sweep met the v3 mentions (" + seen + ")");
  assert.deepStrictEqual(hits, [], "no mention of east-feed-refresh v3 in CLAUDE.md or the docs still says it is prepared / not deployed");
  const cm = flatOf("CLAUDE.md"), guide = flatOf("docs/SILVIS-BUILD-GUIDE.md"), rules = flatOf("docs/SILVIS-CALL-RULES.md");
  assert.ok(cm.includes("Prompt 34's server step: `east-feed-refresh` v3 deployed 2026-11-30 18:43:25 UTC"), "CLAUDE.md: v3 deployed 2026-11-30 18:43:25 UTC");
  assert.ok(guide.includes("### 26.6 The server function - `east-feed-refresh` v3 (deployed 2026-11-30)") && guide.includes("`east-feed-refresh` v3 was deployed 2026-11-30 18:43:25 UTC") && guide.includes("**Deployed 2026-11-30 18:43:25 UTC** (v2 -> v3;"), "the build guide: section 26's status line, 26.6's heading and its deployed paragraph");
  assert.ok(rules.includes("`east-feed-refresh` v3 was deployed 2026-11-30 18:43:25 UTC, and its first refresh at 18:44 UTC cached both lists"), "the rules doc's item 29 (i): v3 deployed");
  assert.ok(rules.includes("until the server function v3 was deployed (2026-11-30), meant the names") && guide.includes("until `east-feed-refresh` v3 was deployed (2026-11-30, 26.6) the daily 10:30 UTC run rewrote the cache without them"), "the held initials' passages (rules doc section 3 Fierce, guide 26.8) say what the daily run did BEFORE the deploy, in the past tense");
});
acheck("A2 handler (critic A7): Davenport answers NO vacation for FAK while the cache holds his ranges in the window (an RLS-blocked read looks the same) - the cache keeps every list (the in-app plan would have cleared them), no review is reset, the weeks and the extra leg still refresh, ok:false names FAK; a cached range only BEFORE the window is a real 'none' (trusted, the reset runs)", async () => {
  const w = erWorld({ fail: { "dav:time_off": "empty" } }), exp = await erClientExpect(w);
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  erCommon(w, r, "A7");
  assert.ok(!w.rpc.some((x) => x[0] === "reset"), "no reset RPC");
  assert.strictEqual(w.reviews.length, 3, "every review stays");
  const cachedLists = {};
  erWorld().cache.forEach((x) => { cachedLists[x.week_monday] = x.data.vacations; });
  w.upserts[0].forEach((x) => assert.deepStrictEqual(x.data.vacations, cachedLists[x.week_monday], "week " + x.week_monday + " keeps its cached list"));
  // pin moved deliberately 10/14: Prompt 31 Part A A3 - the in-app refresh runs the same guard now, so its plan over the same
  // answer keeps the cached list too (it cleared it before A3 - why the guard exists); the two refreshes agree row for row
  assert.deepStrictEqual(exp.mainRows.find((x) => x.week_monday === "2026-10-26").data.vacations, cachedLists["2026-10-26"], "the in-app plan over the same answer keeps it too (the same guard)");
  assert.ok(cachedLists["2026-10-26"].length > 0, "a cached list that a trusted empty answer would have cleared");
  assert.deepStrictEqual(w.upserts[0], exp.mainRows, "the main upsert = what the in-app refresh writes for the same world");
  assert.strictEqual(w.upserts.length, 2, "the extra leg still runs");
  assert.strictEqual(r.body.ok, false);
  assert.ok(/FAK/.test(r.body.error) && /kept/.test(r.body.error), r.body.error);
  assert.deepStrictEqual(r.body.vacations.guard, [{ code: "FAK", why: "empty-while-cached", cached: 2 }]);
  assert.strictEqual(r.body.vacations.trusted, false);
  assert.ok(/not trusted/.test(r.body.reviewResetSkipped), r.body.reviewResetSkipped);
  assert.strictEqual(w.audit[0].detail.ok, false, "the audit row says so");
  // only a range before the window: a real 'no vacations' - trusted, the reset runs
  const w2 = erWorld({ fail: { "dav:time_off": "empty" } });
  w2.cache.forEach((x) => { if (x.week_monday !== "2026-08-03") x.data.vacations = []; });
  w2.reviews = w2.reviews.filter((x) => x.start === "2026-08-03");
  const r2 = await erCall(w2, {});
  assert.strictEqual(r2.body.ok, true, JSON.stringify(r2.body.errors));
  assert.ok(w2.rpc.some((x) => x[0] === "reset"), "the reset runs");
});
// Prompt 31 Part A review (10/18): the A7 guard at the window's EDGES, through the real handler. erRewriteScenario's range (FAK
// 09-10..09-16, held by 09-07 - the week before the main window - and 09-14) straddles the main window's Monday 09-14; a range past
// the published weeks rides on the last one (11-09) and can straddle vacationsTo. With every other cached list empty and Davenport
// answering NO vacation (an RLS-blocked read looks the same), the read must not be trusted: no reset RPC, the review stays, every
// week keeps its list - the main upsert's weeks and the extra leg's older one - and the run says ok:false. The two-sided mutants of
// the guard's window (r.start >= from / r.end <= to in both copies) trusted it: the plan cleared the lists and the reset deleted the
// review as 'removed' - critic A7's failure on the edge where it most often matters.
acheck("A2 handler review (10/18, critic A7): a cached range STRADDLING an edge of the read's window keeps the cache when Davenport answers no vacation - FAK 09-10..09-16 (held by 09-07, before the main window, and 09-14) over the main window's Monday, and a range straddling vacationsTo (held by the last published week): no reset RPC, the review stays, every week keeps its list (09-14 / 11-09 in the main upsert, 09-07 through the extra leg), ok:false with empty-while-cached; the in-app refresh writes the same rows", async () => {
  const TO = (await erClientExpect(erWorld())).feed.vacationsTo;
  assert.ok(/^\d{4}-\d\d-\d\d$/.test(TO || ""), "fixture: the read's vacationsTo: " + TO);
  const day = (d, k) => ef.efFmt(ef.efAddD(ef.efParse(d), k));
  for (const [label, mondays, start, end] of [["from (2026-09-14)", ["2026-09-07", "2026-09-14"], "2026-09-10", "2026-09-16"], ["vacationsTo (" + TO + ")", ["2026-11-09"], day(TO, -2), day(TO, 3)]]) {
    const span = [{ code: "FAK", start, end }];
    const w = erWorld({ fail: { "dav:time_off": "empty" } });
    w.cache.forEach((x) => { x.data.vacations = mondays.indexOf(x.week_monday) >= 0 ? erClone(span) : []; });
    w.reviews = [{ person_id: "s1", start, end, decision: "away" }];
    const exp = await erClientExpect(w);
    const r = await erCall(w, {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 300));
    erCommon(w, r, label);
    assert.ok(!w.rpc.some((x) => x[0] === "reset"), label + ": no reset RPC");
    assert.deepStrictEqual(w.reviews, [{ person_id: "s1", start, end, decision: "away" }], label + ": the review stays");
    assert.deepStrictEqual([r.body.ok, r.body.vacations.trusted, r.body.vacations.guard], [false, false, [{ code: "FAK", why: "empty-while-cached", cached: 1 }]], label + ": not trusted, and named");
    assert.deepStrictEqual(w.upserts[0], exp.mainRows, label + ": the main upsert = the in-app refresh's rows (the same guard)");
    assert.deepStrictEqual(exp.plan.rewritten, [], label + ": no older week rewritten");
    mondays.forEach((m) => {
      const inMain = w.upserts[0].find((x) => x.week_monday === m), inExtra = (w.upserts[1] || []).find((x) => x.week_monday === m);
      assert.ok(!!inMain !== !!inExtra, label + ": " + m + " is in exactly one upsert");
      assert.deepStrictEqual((inMain || inExtra || { data: {} }).data.vacations, span, label + ": " + m + " keeps its list (" + (inMain ? "the main upsert" : "the extra leg") + ")");
      assert.deepStrictEqual(w.cache.find((x) => x.week_monday === m).data.vacations, span, label + ": the final cache's " + m + " list");
    });
    assert.deepStrictEqual(ef.eastVacations(w.cache, "FAK"), [{ start, end }], label + ": the range is still cached (it stays a vacation)");
  }
});
acheck("A2 handler: Davenport's time_off read fails (HTTP 500) or the code is not in the Davenport roster - the in-app failure path (each fetched week keeps its cached list - the same rows the in-app refresh writes), no reset, ok:false naming it; the weeks and the extra leg still refresh", async () => {
  for (const [label, over, re] of [["time_off 500", { fail: { "dav:time_off": 500 } }, /time_off read FAILED/], ["FAK unresolved", { davRoster: [{ id: "s2", name: "MAB" }] }, /FAK is not in the Davenport roster/]]) {
    const w = erWorld(over), exp = await erClientExpect(w);
    const r = await erCall(w, {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 300));
    erCommon(w, r, label);
    assert.deepStrictEqual(w.upserts[0], exp.mainRows, label + ": the in-app failure path's rows");
    assert.ok(!w.rpc.some((x) => x[0] === "reset"), label + ": no reset");
    assert.strictEqual(w.upserts.length, 2, label + ": the extra leg runs");
    assert.strictEqual(r.body.ok, false, label);
    assert.ok(re.test(r.body.error), label + ": " + r.body.error);
  }
});
acheck("A2 handler: a failed read the plan needs (Davenport's weeks or roster, the Silvis blob or cache) or a failed cache write answers 502 with NOTHING written to the cache - no prune, no reset - and the audit row ok:false with the error (<= 200 characters); a failed audit write is in the answer and the log, never silent", async () => {
  for (const [label, over, order, re] of [
    ["Davenport weeks 500", { fail: { "dav:weeks": 500 } }, ["GET call_schedule_data", "GET east_feed", "GET dav:schedule_weeks", "POST audit_log"], /Davenport read failed[^\n]*HTTP 500/],
    ["Davenport roster 503", { fail: { "dav:roster": 503 } }, ["GET call_schedule_data", "GET east_feed", "GET dav:schedule_weeks", "GET dav:call_schedule_data", "POST audit_log"], /Davenport read failed[^\n]*HTTP 503/],
    ["the Silvis blob 500", { fail: { blob: 500 } }, ["GET call_schedule_data", "POST audit_log"], /Silvis read failed/],
    ["the cache read 500", { fail: { cache: 500 } }, ["GET call_schedule_data", "GET east_feed", "POST audit_log"], /Silvis read failed/],
    ["the upsert 500", { fail: { "upsert#1": 500 } }, ["GET call_schedule_data", "GET east_feed", "GET dav:schedule_weeks", "GET dav:call_schedule_data", "GET dav:time_off", "POST east_feed", "POST audit_log"], /couldn't cache them/],
  ]) {
    const w = erWorld(over), cache0 = erClone(w.cache);
    const r = await erCall(w, {});
    assert.strictEqual(r.status, 502, label + ": " + r.text.slice(0, 300));
    assert.deepStrictEqual(erAt(w), order, label + ": the order");
    erCommon(w, r, label);
    assert.deepStrictEqual(w.cache, cache0, label + ": the cache is unchanged");
    assert.strictEqual(r.body.ok, false);
    assert.ok(re.test(r.body.error) && r.body.error.length <= 200, label + ": " + r.body.error);
    assert.strictEqual(w.audit.length, 1, label + ": the audit row");
    assert.deepStrictEqual([w.audit[0].actor_id, w.audit[0].detail.ok, w.audit[0].detail.error], ["cron", false, r.body.error], label + ": the audit row carries ok:false and the error");
    assert.ok(/FAILED/.test(w.audit[0].detail.summary), label + ": " + w.audit[0].detail.summary);
  }
  const w = erWorld({ fail: { "dav:weeks": 500, audit: 500 } });
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 502);
  assert.ok(/^failed: /.test(r.body.audit), "the answer names the failed audit write: " + r.body.audit);
  assert.ok(w.logs.some((l) => /audit_log insert failed/.test(l)), "and the log");
});
acheck("A2 handler: the failure that stops a run leads errors and error even after a guard problem was recorded (A7 trip, then the upsert fails -> 502, error = the upsert's); an UNEXPECTED exception inside the run answers 500 and still writes its ok:false audit row (FAILED, 'unexpected error'); a dry run that stops writes no audit row", async () => {
  const w = erWorld({ fail: { "dav:time_off": "empty", "upsert#1": 500 } });
  const r = await erCall(w, {});
  assert.strictEqual(r.status, 502, r.text.slice(0, 300));
  assert.ok(/^fetched 9 week\(s\) but couldn't cache them/.test(r.body.error), "the stop leads: " + r.body.error);
  assert.ok(/FAK/.test(r.body.errors[1]), "the guard problem follows: " + r.body.errors[1]);
  assert.strictEqual(w.audit.length, 1);
  const boom = (js) => { const at = "const main = eastMainPlan(feed, cacheBefore, codes, win, today);"; assert.ok(js.indexOf(at) > 0, "the patch point exists"); return js.replace(at, "if (feed) throw new TypeError(\"boom-test\");\n" + at); };
  const w2 = erWorld();
  const r2 = await erCall(w2, { patch: boom });
  assert.strictEqual(r2.status, 500, r2.text.slice(0, 300));
  assert.ok(/^unexpected error - the run stopped here: boom-test/.test(r2.body.error), r2.body.error);
  assert.strictEqual(w2.upserts.length, 0, "nothing written after the throw");
  assert.strictEqual(w2.audit.length, 1, "the audit row");
  assert.deepStrictEqual([w2.audit[0].detail.ok, w2.audit[0].detail.failed], [false, true]);
  assert.ok(/FAILED/.test(w2.audit[0].detail.summary), w2.audit[0].detail.summary);
  erCommon(w2, r2, "unexpected");
  const w3 = erWorld();
  const r3 = await erCall(w3, { patch: boom, body: { dryRun: true } });
  assert.strictEqual(r3.status, 500);
  assert.strictEqual(w3.audit.length, 0, "a dry run never writes the audit row");
  assert.strictEqual(r3.body.dryRun, true);
});
acheck("A2 handler: the later steps fail on their own and the run goes on - the forecast prune (the count unknown or failed), the cache re-read (no reset, no extra leg, no warning), the reset RPC (the database apply missing: 404), the extra leg's Davenport read, the warning reads; each is named in errors and the run answers 200 ok:false with its audit row", async () => {
  const cases = [
    ["the prune 500", { fail: { prune: 500 } }, (w, b) => { assert.ok(b.forecastDeleteError && /forecast prune FAILED/.test(b.error)); assert.strictEqual(w.forecast.length, 3); assert.ok(w.rpc.some((x) => x[0] === "reset")); }],
    ["the re-read 500", { fail: { reload: 500 } }, (w, b) => { assert.ok(/re-read failed/.test(b.error)); assert.ok(!w.rpc.length, "no RPC at all"); assert.strictEqual(w.upserts.length, 1, "no extra upsert"); assert.strictEqual(b.extra.error, "the cache did not reload - skipped"); }],
    ["the reset RPC 404", { fail: { reset: 404 } }, (w, b) => { assert.ok(/review reset FAILED[^\n]*east_vacation_reset_stale/.test(b.error), b.error); assert.ok(b.reviewResetError); assert.strictEqual(w.upserts.length, 2, "the extra leg still runs"); assert.strictEqual(w.reviews.length, 3); }],
    ["the extra read 500", { fail: { "dav:weeks#2": 500 } }, (w, b) => { assert.ok(/outside the window were NOT cached/.test(b.error)); assert.ok(b.extra.error); assert.strictEqual(w.upserts.length, 1); }],
    ["the extra upsert 500", { fail: { "upsert#2": 500 } }, (w, b) => { assert.ok(/outside the window were NOT cached/.test(b.error)); assert.strictEqual(b.extra.weeks, 0); }],
    ["the derived read 500", { fail: { derived: 500 } }, (w, b) => { assert.ok(/vacation-minimum \/ held-day check failed/.test(b.error)); assert.ok(b.warningsError); assert.deepStrictEqual([b.shortDays, b.heldDays], [[], []]); }],
  ];
  for (const [label, over, more] of cases) {
    const w = erWorld(over);
    const r = await erCall(w, {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 300));
    erCommon(w, r, label);
    assert.strictEqual(r.body.ok, false, label);
    assert.ok(r.body.errors.length >= 1 && r.body.errors.every((e) => e.length <= 200), label + ": " + JSON.stringify(r.body.errors));
    assert.ok(r.body.error.length <= 200, label);
    more(w, r.body);
    assert.strictEqual(w.audit.length, 1, label + ": the audit row");
    assert.strictEqual(w.audit[0].detail.ok, false, label);
    assert.ok(/NOT OK/.test(w.audit[0].detail.summary), label + ": " + w.audit[0].detail.summary);
  }
});
acheck("A2 handler: 'today' is the Central date - at 04:30 UTC (23:30 CDT the day before) the run reads the same windows as at 10:30 UTC the day before; no East vacation code at all still refreshes the weeks (nothing to guard, no reset)", async () => {
  const w = erWorld();
  const r = await erCall(w, { now: "2026-10-17T04:30:00.000Z", body: { dryRun: true } });
  assert.deepStrictEqual([r.body.today, r.body.from, r.body.to], ["2026-10-16", "2026-09-14", "2027-04-12"]);
  const w2 = erWorld();
  w2.blob.surgeonRules = {};
  const r2 = await erCall(w2, {});
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.body.ok, true, JSON.stringify(r2.body.errors));
  assert.ok(!w2.calls.some((c) => c.at === "GET dav:time_off"), "no time_off read without a code");
  assert.ok(!w2.rpc.some((x) => x[0] === "reset"), "no reset");
  assert.strictEqual(r2.body.reviewResetSkipped, "no East vacation codes");
  assert.strictEqual(w2.upserts[0].length, 9, "the weeks refresh");
});
check("A2 source pins: the handler's FIRST statement is the gate (CRON_SECRET from the environment, await cronSecretMatches(req.headers.get(\"x-cron-secret\"), CRON_SECRET), 401 unauthorized) - ahead of the method check, the body and the try; no CORS answer; Davenport reads with AbortSignal.timeout(DAVENPORT_TIMEOUT_MS = 8000), GET only; the service-role calls touch exactly east_feed (GET, merge-duplicates POST), east_forecast (DELETE), the three revision x RPCs, schedule_days / call_schedule_data (GET) and audit_log; nothing reads a contact, mails, pushes or writes time_off; no DELETE of east_feed anywhere; NOT deployed in the header", () => {
  assert.ok(erSrc.length > 0, "the file exists");
  const h = erSrc.slice(erSrc.indexOf("serve(async (req) =>"));
  assert.ok(h.length > 100, "the handler");
  const first = h.slice(h.indexOf("{") + 1).trimStart();
  assert.ok(/^\/\/[^\n]*\n\s*(\/\/[^\n]*\n\s*)*const CRON_SECRET = Deno\.env\.get\("CRON_SECRET"\) \|\| "";\n\s*if \(!\(await cronSecretMatches\(req\.headers\.get\("x-cron-secret"\), CRON_SECRET\)\)\) \{/.test(first) || /^const CRON_SECRET = Deno\.env\.get\("CRON_SECRET"\) \|\| "";\n\s*if \(!\(await cronSecretMatches\(req\.headers\.get\("x-cron-secret"\), CRON_SECRET\)\)\) \{/.test(first), "the gate is the handler's first statement: " + first.slice(0, 200));
  const gate = h.indexOf("cronSecretMatches(");
  // pin moved deliberately 10/14: Prompt 31 Part A A2 review - the body is read as text (req.text) and fails closed
  // in refreshBody; req.json() with a fallback read a mangled body as {} and ran live
  ["req.method", "req.text()", "try {"].forEach((s) => assert.ok(h.indexOf(s) > gate, s + " comes after the gate"));
  const hCode = h.replace(/\/\/[^\n]*/g, "");
  assert.ok(!/req\.json/.test(erSrc.replace(/\/\/[^\n]*/g, "")) && /const body = refreshBody\(await req\.text\(\)\.catch\(\(\) => null\)\);\n\s*if \(body\.error\) return json\(400, \{ error: body\.error \}\);\n\s*return await runRefresh\(body\.dryRun\);/.test(hCode), "the body: refreshBody over req.text(), its error a 400 before runRefresh; no req.json anywhere in the code");
  assert.ok(/json\(401, \{ error: "unauthorized" \}\)/.test(h.slice(gate, gate + 300)), "the refusal is 401 unauthorized");
  assert.ok(!/OPTIONS|Access-Control-Allow/.test(erSrc), "no CORS: a browser never calls this function");
  assert.ok(/^const DAVENPORT_TIMEOUT_MS = 8000;/m.test(erSrc) && /signal: AbortSignal\.timeout\(DAVENPORT_TIMEOUT_MS\)/.test(erSrc), "every Davenport read is capped at 8 s");
  const code = erSrc.replace(/\/\/[^\n]*/g, "");
  const restPaths = Array.from(code.matchAll(/\brest\(\s*[`"]([a-z_\/]+)/g)).map((m) => m[1]);
  const allowed = ["call_schedule_data", "east_feed", "east_forecast", "rpc/east_vacation_reset_stale", "rpc/silvis_derived_vacations", "rpc/silvis_vacation_short_days", "schedule_days", "audit_log"];
  assert.ok(restPaths.length >= 8, "the service-role calls are found: " + restPaths.join(", "));
  restPaths.forEach((p) => assert.ok(allowed.indexOf(p) >= 0, "a service-role call to " + p));
  assert.ok(!/user_profiles|notification|resend|push_subscriptions|office_contacts|email/i.test(code), "no contact read, no mail, no push");
  assert.ok(!/east_feed[^\n]*"DELETE"|"DELETE"[^\n]*east_feed/.test(code), "no DELETE of east_feed");
  assert.strictEqual((code.match(/method: "DELETE"/g) || []).length, 1, "the one DELETE is the forecast prune");
  // pin moved deliberately 10/26 (the PGRST303 retry, the next source change): README section 3 ("Deploy record - Prompt 31 Part A")
  // said the NOT DEPLOYED wording flips, with its pin, at the next source change - so the header now records v1 as deployed
  // (2026-10-20 01:42:59 UTC; the upload and the re-download were ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0) and
  // names the pending v2 on base v1; this source is that v2 (RETRY_DEPLOYED_SHA256, at the top of this file) - pin kept deliberately
  // 10/27 (the deploy's record step): v2 is deployed (2026-10-27 03:30:13 UTC), so the header keeps its as-deployed wording
  // pin moved deliberately 11/11 (Prompt 34, the East week lists - the next source change): the flip rule ran - the header now
  // records v2 as deployed (2026-10-27 03:30:13 UTC; its bytes are RETRY_DEPLOYED_SHA256's, kept as the record) and names the
  // pending v3 on base v2; this source is that prepared v3 (EAST_LISTS_PREPARED_SHA256, at the top of this file) - pin kept
  // deliberately 11/30 (the deploy's record step): v3 is deployed (2026-11-30 18:43:25 UTC), so the header keeps its as-deployed
  // wording and the pin is EAST_LISTS_DEPLOYED_SHA256
  // pin moved deliberately 12/16 (A9, the gap weeks - the next source change): the flip rule ran - the header now records v3 as
  // deployed (2026-11-30 18:43:25 UTC by Claude Code on Faraz's go; its bytes are EAST_LISTS_DEPLOYED_SHA256's, kept as the
  // record) and names the pending v4 on base v3; this source is that prepared v4 (GAP_WEEKS_PREPARED_SHA256, at the top of this
  // file) (it read: the header keeps v3's "v3 on base v2 - prepared, NOT deployed" and the source is EAST_LISTS_DEPLOYED_SHA256);
  // kept intent: one pending change in the header, named with its README record, and the source pinned byte for byte - pin kept
  // deliberately 12/16 (the deploy's record step): v4 is deployed (2026-12-16 16:58:42 UTC), so the header keeps its as-deployed
  // wording and the pin is GAP_WEEKS_DEPLOYED_SHA256
  {
    const top = erSrc.split("\n").slice(0, 40).join("\n");
    assert.ok(!/NOT DEPLOYED/.test(top) && /^\/\/ Deployed 2026-10-20 01:42:59 UTC by Faraz \(v1\)\. /m.test(top), "the header records v1 as deployed 2026-10-20 01:42:59 UTC");
    assert.ok(/^\/\/ TOKEN RACE RETRY \(2026-10-26; v2 - deployed 2026-10-27 03:30:13 UTC by Faraz; edge-functions\/README\.md$/m.test(top) && !/v2 on base v1 - prepared/.test(top), "the header records the retry (v2) as deployed 2026-10-27 03:30:13 UTC - the wording flipped at the 11/11 source change");
    assert.ok(/^\/\/ THE EAST WEEK LISTS \(Prompt 34, Faraz 2026-11-11; v3 - deployed 2026-11-30 18:43:25 UTC by Claude Code on Faraz's go; edge-functions\/README\.md$/m.test(top) && /^\/\/ section 3 "2026-11-11 - the East week lists"\)/m.test(top) && !/v3 on base v2 - prepared/.test(top), "the header records the East week lists (v3) as deployed 2026-11-30 18:43:25 UTC - the wording flipped at this source change - and names its README record");
    assert.ok(/^\/\/ THE GAP WEEKS \(Astra's A9, the 12\/15 review - Faraz's go 2026-12-16; v4 on base v3 - prepared, NOT deployed;$/m.test(top) && /^\/\/ edge-functions\/README\.md section 3 "2026-12-16 - the gap weeks"\): /m.test(top), "the header names the pending v4 on base v3 (the gap weeks) and its README record");
    assert.strictEqual(top.split("prepared, NOT deployed").length - 1, 1, "exactly one pending change in the header");
  }
  assert.notStrictEqual(sha256Of("edge-functions/east-feed-refresh/index.ts"), RETRY_DEPLOYED_SHA256["east-feed-refresh"], "the source is no longer the deployed v2 (it carries the East week lists)");
  assert.notStrictEqual(sha256Of("edge-functions/east-feed-refresh/index.ts"), EAST_LISTS_DEPLOYED_SHA256, "the source is no longer the deployed v3 (it carries the gap weeks)");
  assert.strictEqual(sha256Of("edge-functions/east-feed-refresh/index.ts"), GAP_WEEKS_DEPLOYED_SHA256, "edge-functions/east-feed-refresh/index.ts must stay byte-identical to the DEPLOYED v4 (the gap weeks - deployed 2026-12-16 16:58:42 UTC; the live copy is these bytes with one escape stored as its character - GAP_WEEKS_LIVE_SHA256) - a source change moves this pin and the README record's hash together");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(erSrc), "the source is ASCII");
});
check("A2 pins on the in-app refresh this function mirrors (index-source.html refreshEastFeed) - the lines the re-statement above runs: the main read with the codes, the plan (planVacationCache or keepCachedVacations), the two row maps, the merge-duplicates upsert, coverageOf + the forecast prune, the reload, the reset floor fromMon, the extra leg (fetchEastWeeks over eastWin.extra, eastExtraWeeks, keepCachedVacations over the reloaded cache) - and their order", () => {
  const i = appSrc.indexOf("  const refreshEastFeed = async () => {"), j = appSrc.indexOf("\n  };\n", i);
  assert.ok(i > 0 && j > i, "refreshEastFeed");
  const f = appSrc.slice(i, j);
  const lines = [
    "const eastWin = eastRefreshWindows(todayCentral());",
    "try { feed = await fetchEastWeeks(fromMon, toMon, { vacationCodes }); }",
    // pin moved deliberately 10/14: Prompt 31 Part A A3 - the in-app refresh runs the A7 guard (east-feed.js
    // eastVacationReadGuard, behaviour-equal to this function's) and plans only a trusted vacation read
    // pin moved deliberately 10/14: Prompt 31 Part A A3 review (10/16) - both over cacheBefore, the cache read before
    // Davenport (this function's order), never the state's eastFeedRows
    "const vacGuard = eastVacationReadGuard(feed, cacheBefore, vacationCodes, fromMon);",
    "const plan = vacTrusted ? planVacationCache(cacheBefore, feed.weeks, feed.vacations, { from: fromMon }) : { weeks: keepCachedVacations(feed.weeks, cacheBefore), rewritten: [], carriers: 0 };",
    // pin moved deliberately 11/11: Prompt 34 - the East week lists are planned over the same cacheBefore (east-feed.js
    // eastListsPlan with the Central today and the window's first Monday - behaviour-equal to this function's) and
    // attached to the weeks written, before toEastFeedRows
    "const listsPlan = eastListsPlan(feed, cacheBefore, todayCentral(), fromMon);",
    "const weekRows = toEastFeedRows(eastAttachLists(plan.weeks, listsPlan.lists)).map(r => ({ ...r, fetched_at: feed.fetchedAt }));",
    "const rewrittenRows = plan.rewritten.map(w => ({ week_monday: w.weekMonday, data: w.data, fetched_at: w.fetchedAt || feed.fetchedAt }));",
    "Prefer: \"resolution=merge-duplicates,return=minimal\" }, body: JSON.stringify(rows) });",
    "const publishedCoverage = coverageOf(feed.weeks);",
    // pin moved deliberately 12/16 (A9, the gap weeks): the in-app prune names the published Mondays of the weeks fetched, as v4
    // does (it read east_forecast?week_monday=gte.${publishedCoverage.from}&week_monday=lte.${publishedCoverage.to} - every Monday
    // from the first to the last); kept intent: the two refreshes prune the same rows, after the upsert and before the reload
    "const prunedMondays = publishedCoverage ? publishedCoverage.mondays.filter(m => efMonday(m) === m) : [];",
    "east_forecast?week_monday=in.(${prunedMondays.join(\",\")})`, { method: \"DELETE\", headers: { ...dbAuthHeaders(), Prefer: \"return=representation\" } });",
    "const reloaded = await loadEastTables();",
    "const more = await fetchEastWeeks(eastWin.extra.from, eastWin.extra.to, {});",
    "const sel = eastExtraWeeks(feed.weeks, more.weeks, eastWin);",
    // pin moved deliberately 11/11 (review A): the extra leg attaches the lists too - a run whose main read is empty would
    // otherwise rewrite every week that carried them without the key
    "const extraRows = toEastFeedRows(eastAttachLists(keepCachedVacations(sel.weeks, cacheRows), listsPlan.lists)).map(r => ({ ...r, fetched_at: more.fetchedAt }));",
  ];
  let at = -1;
  lines.forEach((l) => { const k = f.indexOf(l); assert.ok(k > at, "in order: " + l); at = k; });
  assert.ok(f.indexOf(APP_CODES_LINES.trim()) > 0 && f.indexOf(APP_CODES_LINES.trim()) < f.indexOf(lines[1]), "the codes come before the read");
  // A3 review (10/16): the cache is read after the codes and before Davenport (this function reads east_feed before its
  // Davenport reads too); a failed read returns before any fetch or write; the state's eastFeedRows is never read here
  const cacheAt = f.indexOf("const cacheRead = await loadEastTables(true);"), stopAt = f.indexOf("if (!cacheBefore) {");
  assert.ok(cacheAt > f.indexOf(APP_CODES_LINES.trim()) && cacheAt < f.indexOf(lines[1]) && stopAt > cacheAt && stopAt < f.indexOf(lines[1]), "the cache read and its stop sit between the codes and the Davenport read");
  const stop = f.slice(stopAt, f.indexOf("\n      }\n", stopAt));
  assert.ok(/\n\s*return;$/.test(stop) && !/fetch\(|fetchEastWeeks|runEastReviewResets|derivedVacDb/.test(stop), "the stop writes nothing but its audit row and returns");
  assert.ok(!/\beastFeedRows\b/.test(f.replace(/\/\/[^\n]*/g, "")), "refreshEastFeed never reads the state's eastFeedRows");
  // pin moved deliberately 10/14: Prompt 31 Part A A3 - the in-app reset runs through ONE call, runEastReviewResets (defined
  // right after refreshEastFeed): the database's east_vacation_reset_stale(fromMon) - this function's own RPC and p_from -
  // with the 9/23 loop (st.review.end >= fromMon) only while the RPC is missing; only on a trusted read
  const rr = appSrc.slice(appSrc.indexOf("  const runEastReviewResets = async ({ trusted, cacheRows, vacationCodes, fromMon, feed }) => {"), appSrc.indexOf("  const saveEastOverride = async"));
  assert.ok(rr.length > 200 && rr.includes("const rpc = await derivedVacDb.resetStale(fromMon);") && rr.includes("st.review.end >= fromMon") && rr.includes("if (!trusted) return"), "the in-app reset floor is fromMon (= the main window's Monday, the server's p_from), the RPC first, a trusted read only");
  const resetAt = f.indexOf("const rr = await runEastReviewResets({ trusted: vacTrusted, cacheRows, vacationCodes, fromMon, feed });");
  assert.ok(resetAt > f.indexOf("const reloaded = await loadEastTables();") && resetAt < f.indexOf("const more = await fetchEastWeeks(eastWin.extra.from, eastWin.extra.to, {});") && f.indexOf("const reloaded = await loadEastTables();") > 0, "the reset sits after the reload and before the extra leg");
});
// A4 (Cowork's 10/16 4:40 AM review of the deploy record): Faraz's east-feed-refresh lines are concrete - every supabase line carries the
// Silvis-linked workdir ON THE LINE (a CLI line without --workdir walks up from the current folder to the Davenport-linked one; a $wd set
// in another window is empty here and would shift the flags), the deploy reads --no-verify-jwt --use-api (the new laptop may have no
// Docker), the file comes from the worktree. The concrete path goes through $env:USERPROFILE: the public repo carries no drive path under
// a user profile (test/privacy.test.js A6b); the private apply-scripts README gives the same lines with the literal paths.
const EFR_WD = "\"$env:USERPROFILE\\projects\\supa-silvis\"";
const EFR_SRC = "\"$env:USERPROFILE\\projects\\silvis-p31a\\edge-functions\\east-feed-refresh\\index.ts\"";
const EFR_DST = "\"$env:USERPROFILE\\projects\\supa-silvis\\supabase\\functions\\east-feed-refresh\\index.ts\"";
const EFR_LIST = "supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir " + EFR_WD;
const EFR_DEPLOY = "supabase functions deploy east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir " + EFR_WD + " --no-verify-jwt --use-api";
// A4 review (10/18): the post-deploy check - the uploaded copy is removed, the deployed source downloaded back into the same path
// (--use-api: unbundled on the server, no Docker), and the same hash line read again. A download that wrote nothing (or wrote somewhere
// else) then fails the hash line on a missing file instead of re-hashing the uploaded copy - never a silent pass.
const EFR_HASH = "(Get-FileHash " + EFR_DST + " -Algorithm SHA256).Hash.ToLower()";
const EFR_REMOVE = "Remove-Item " + EFR_DST;
const EFR_DOWNLOAD = "supabase functions download east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir " + EFR_WD + " --use-api";
check("A2 edge-functions/README.md: the east-feed-refresh row (v1 deployed 2026-10-20), section 3's record (DEPLOYED 2026-10-20 01:42:59 UTC, the observed steps 3-5, then step 6 - the first scheduled run, 2026-10-20 10:30 UTC; the plan kept as prepared: the order - database apply first, the client, the deploy with --no-verify-jwt, the 401, the dryRun proof through pg_net, then the cron), section 4's cron statement exactly as the report gives it with timeout_milliseconds 60000 (outside the four-job block, made 2026-10-20 - jobid 8, its first run observed), section 5's safe checks, the rollback (unschedule first); ASCII; the four live jobs unchanged", () => {
  // pin moved deliberately 10/20: the deploy's record step - the row says v1 deployed 2026-10-20 01:42:59 UTC and the job active (jobid 8)
  // pin moved deliberately 10/20 (the first-run record step): the row says the first scheduled run (2026-10-20 10:30 UTC) and its audit row's ok
  const efRow = (readme.match(/^\| `east-feed-refresh` \| `edge-functions\/east-feed-refresh\/index\.ts` \|[^\n]*\| never \|$/m) || [""])[0];
  // pin moved deliberately 11/11 (Prompt 34): the row also names the pending v3 (the East week lists) as PREPARED, NOT deployed -
  // what must never read "NOT deployed" is the part about v1 and v2, before it
  const efRowLive = efRow.split("; v3 (the East week lists")[0];
  assert.ok(efRow.includes("Prompt 31 Part A, v1 deployed 2026-10-20 01:42:59 UTC") && /jobid 8/.test(efRow) && !/NOT deployed|no cron job/.test(efRowLive) && efRowLive.length < efRow.length, "the table row: " + efRow.slice(0, 200));
  assert.ok(efRow.includes("(jobid 8; its first scheduled run 2026-10-20 10:30 UTC, its audit row `ok` `true`)") && !/not observed/i.test(efRow), "the table row: the first scheduled run, its audit row ok true - never 'not observed yet': " + efRow.slice(0, 200));
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### Deploy record - Prompt 31 Part A (east-feed-refresh");
  assert.ok(i > 0, "section 3's record");
  const rec0 = s3.slice(i, s3.indexOf("\n### ", i + 10));
  // pin moved deliberately 10/20: the deploy's record step - DEPLOYED 2026-10-20 01:42:59 UTC by Faraz (v1); the observed paragraph
  // first, then the plan kept as prepared (Prompt 30's layout) - the plan's pins below read the plan alone
  assert.ok(/^### Deploy record - Prompt 31 Part A \(east-feed-refresh, the daily East feed refresh\) - DEPLOYED 2026-10-20 01:42:59 UTC by Faraz \(v1\)$/m.test(rec0) && !/PREPARED, NOT deployed/.test(rec0), "the heading says DEPLOYED 2026-10-20 01:42:59 UTC by Faraz (v1)");
  const asp = rec0.indexOf("*As prepared (10/16-10/19; kept as the plan");
  assert.ok(asp > 0, "the plan is kept, marked as prepared");
  const obs = rec0.slice(0, asp), rec = rec0.slice(asp), obsFlat = obs.replace(/\s+/g, " ");
  [
    "`calendar-sync` v7 (2026-09-25 13:20:14), `office-notifications` v6 (2026-09-24 07:52:16), `send-notification` v12 (2026-10-03 16:37:59), `daily-reminder` v9 (2026-10-01 04:11:46)",
    "`east-feed-refresh` **v1 ACTIVE (2026-10-20 01:42:59)**", "main `477936d`", "`ff717c93077ac711379238d9d3bd73fa7acfb156b5b2b177f683081a7b3ac3f0`", "-> `401`",
    "`RESULT: 535 passed, 0 failed`", "section 20 64 / 0", "`13a4a982d76345948731a339a4e024b10a76ad2d197e31e034f82185526b0180`",
    "`status_code` 200", "`{\"dryRun\":true,\"ok\":true,\"error\":null,\"errors\":[],\"failed\":false,\"source\":\"cron\",", "the content's first 400 characters", "was not pasted and is not recorded here",
    "8 `silvis-east-feed-daily` `30 10 * * *`", "Step 6 - NOT observed yet", "2026-10-20 10:30 UTC",
    "a plain `bash scripts/verify-rls.sh` grades 20i on every run (`SILVIS_EAST_REFRESH_DEPLOYED` is gone)",
    "The source's own header still reads `NOT DEPLOYED`", "that wording flips, with its pin, at the next source change",
  ].forEach((s) => assert.ok(obsFlat.includes(s), "the observed paragraph says: " + s));
  // the first-run record step (10/20): step 6 observed - its own paragraph after the deploy's paragraphs (which stay as written, dated:
  // "Step 6 - NOT observed yet" above is the deploy-night picture), before the plan; what it does not show is said, never claimed
  const d6 = obs.indexOf("Step 6 - NOT observed yet"), rs6 = obs.indexOf("Since the deploy's record step a plain `bash scripts/verify-rls.sh` grades 20i on every run");
  const o6 = obs.indexOf("**Observed - step 6, the first scheduled run (2026-10-20 10:30 UTC, 05:30 CDT; read the same morning):**");
  assert.ok(d6 > 0 && rs6 > d6 && o6 > rs6, "step 6's observed paragraph follows the deploy's paragraph and the record step's (d6 " + d6 + ", rs6 " + rs6 + ", o6 " + o6 + ")");
  const o6Flat = obs.slice(o6).replace(/\s+/g, " ");
  [
    "Faraz, in the SQL editor, step 6's read with its columns named, `select created_at, detail->>'ok' as ok, detail->>'summary' as summary from audit_log where action = 'east.refresh' and actor_id = 'cron' order by created_at desc limit 3;`",
    "-> one row: `created_at` 2026-10-20 10:30:08.262041+00, `ok` `true`, `summary` ",
    "\"Server refresh of the East feed (cron): 22 published week(s) between 2026-09-21 and 2027-04-19; 0 forecast row(s) inside the published coverage deleted; 9 East vacation range(s) for FAK through 2028-04-24; 38 more published week(s) cached (2025-10-20..2029-10-15)\"",
    "the only `east.refresh` row with `actor_id` `cron`, so the dryRun of 01:55:53Z wrote none (as designed)",
    "Then Claude Code, read-only: an anonymous REST read of `east_feed`", "60 rows, first week 2025-12-29, last 2027-02-15, the 22 published weeks of the main window (2026-09-21 .. 2027-02-15) with `fetched_at` 2026-10-20 10:30:06.524Z and the other 38 (2025-12-29 .. 2026-09-14) with 10:30:07.546Z - the summary's 22 + 38",
    "a latest `fetched_at` of 2026-10-15 03:07:29Z",
    "Not observed: whether a review was reset (the summary names none;", "the run's `errors` list (the read took `ok` and the summary only;",
  ].forEach((s) => assert.ok(o6Flat.includes(s), "step 6's observed paragraph says: " + s));
  assert.ok(!/review\(s\) reset|one write|every `fetched_at`|Setup > East feed (showed|read|shows)/.test(o6Flat), "step 6's paragraph claims no review reset, no single write of every row and no Setup reading: " + o6Flat.slice(0, 200));
  [
    "   20i unauthenticated POST east-feed-refresh: HTTP 401  body: {\"error\":\"unauthorized\"}",
    "PASS  east-feed-refresh refuses an unauthenticated POST (401 {\"error\":\"unauthorized\"} - its own x-cron-secret gate, nothing read)",
    "   20i POST east-feed-refresh with a wrong x-cron-secret: HTTP 401  body: {\"error\":\"unauthorized\"}",
    "PASS  east-feed-refresh refuses a wrong x-cron-secret (401 {\"error\":\"unauthorized\"} - the gate compares the secret, nothing read)",
  ].forEach((l) => assert.ok(obs.split("\n").indexOf(l) >= 0, "20i's line verbatim, on a line of its own: " + l));
  assert.ok(!/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(obs) && !/[A-Za-z]:\\+Users\\/i.test(obs), "no function id (a uuid) and no machine path in the observed paragraph");
  // pin moved deliberately 10/14: Prompt 31 Part A A4 - Cowork's 10/16 4:40 AM review: the deploy line carries the workdir on the line
  // and reads --no-verify-jwt --use-api (was: --workdir $wd ... --no-verify-jwt)
  assert.ok(rec.indexOf(EFR_DEPLOY) > 0, "the deploy command");
  assert.ok(/apply-east-vacations\.sh/.test(rec) && /east_vacation_reset_stale/.test(rec) && /silvis_vacation_short_days/.test(rec), "the database apply comes first (the function calls its functions)");
  const order = ["apply-east-vacations.sh", "supabase functions deploy east-feed-refresh", "401", "'{\"dryRun\":true}'::jsonb", "silvis-east-feed-daily"].map((s) => rec.indexOf(s));
  order.forEach((k, n) => assert.ok(k > 0 && (n === 0 || k > order[n - 1]), "the order: apply, deploy, 401, dryRun proof, cron (step " + n + ")"));
  assert.ok(rec.indexOf("select status_code, left(content::text, 400) from net._http_response order by created desc limit 1;") > 0 && /"dryRun":true/.test(rec), "the dryRun proof and what to expect");
  // pin moved deliberately 10/14: Prompt 31 Part A A4 - Cowork's 10/16 4:40 AM review: concrete paths, never placeholders (was:
  // <cli-workdir> / <your clone>): the PowerShell block is exactly list, New-Item, Copy-Item from the worktree, the sha256 of the copy,
  // deploy, list, the 401 - every supabase line with the workdir on the line, no $wd, no <placeholder>, and still no machine path
  // pin moved deliberately 10/14: Prompt 31 Part A A4 review - the verifier's 10/18 finding: A4 had dropped the post-deploy byte-compare
  // (a new slug has nothing to BACK UP, but still something to VERIFY); the block now ends deploy, list, Remove-Item of the uploaded copy,
  // the download with --use-api, the same hash line, the 401 (was: deploy, list, the 401)
  const psAt = rec.indexOf("```powershell\n") + 14, ps = rec.slice(psAt, psAt + rec.slice(psAt).search(/\n[ \t]*```/));   // the fence is indented
  assert.deepStrictEqual(ps.split("\n").map((l) => l.trim()), [
    EFR_LIST,
    "New-Item -ItemType Directory -Force \"$env:USERPROFILE\\projects\\supa-silvis\\supabase\\functions\\east-feed-refresh\" | Out-Null",
    "Copy-Item " + EFR_SRC + " " + EFR_DST + " -Force",
    EFR_HASH,
    EFR_DEPLOY,
    EFR_LIST,
    EFR_REMOVE,
    EFR_DOWNLOAD,
    EFR_HASH,
    "curl.exe -s -o NUL -w \"%{http_code}\" -X POST \"https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh\"",
  ], "the deploy block, line for line");
  assert.ok(!/<[A-Za-z][A-Za-z -]*>|\$wd\b/.test(ps) && !/[A-Za-z]:\\+Users\\/i.test(rec), "no placeholder, no $wd, no machine path");
  assert.ok(/SHA256SUMS/.test(rec) && /--use-api/.test(rec.replace(EFR_DEPLOY, "").replace(EFR_DOWNLOAD, "")), "the record says what the hash must equal and why --use-api");
  // A4 review (10/18): what the two hashes prove, in the record's own words - the first the source that was UPLOADED (it reads the workdir
  // copy before the deploy), the second the source the project SERVES (the uploaded copy is removed first, so it can only read what the
  // download wrote); both must be the same SHA256SUMS line; a missing file or another hash after the deploy: stop, never deploy again
  const flat = rec.replace(/\s+/g, " ");
  // the first-run record step (10/20): step 6's note keeps the deploy's record-step sentence (dated) and adds its Done after it
  const st6 = flat.slice(flat.indexOf("6. The next morning"));
  assert.ok(st6.includes("NOT observed yet: the record step came first (2026-10-20, before the 10:30 UTC run)") && st6.indexOf("Done: the first scheduled run, 2026-10-20 10:30 UTC - Faraz's read: one row (10:30:08Z), `true` and \"Server refresh of the East feed (cron): 22 published week(s) ...\" (observed above).") > st6.indexOf("gets its own line in this record when Faraz pastes it."), "step 6: the record step's note, then its Done");
  // no stale 'not observed yet' left in the record: the three left are the deploy's dated paragraph (twice) and step 6's dated note
  const nyAt = [], st6At = asp + rec.indexOf("6. The next morning");
  rec0.replace(/not observed yet/gi, (m, at) => { nyAt.push(at); return m; });
  assert.ok(nyAt.length === 3 && nyAt.every((at) => at < o6 || at > st6At), "'not observed yet' only in the deploy's dated paragraph and step 6's dated note: " + nyAt.join(", "));
  assert.ok(flat.indexOf("The first hash proves the source that was uploaded, the second the source the project serves") > 0 && !/proves the source that was deployed/.test(flat), "the first hash proves the upload, the second what is served");
  assert.ok(/The `Remove-Item` takes the uploaded copy away, so the second hash can only read what the download wrote/.test(flat), "why the Remove-Item");
  assert.ok(/The second hash: that same `SHA256SUMS\.txt` line again/.test(flat) && /a missing file or another hash: the function is deployed - stop, do not deploy again/.test(flat), "the second hash must be the same line; what to do when it is not");
  assert.ok(flat.indexOf("nothing to back up before the deploy") > 0 && flat.indexOf("A new slug: nothing to back up, and the hash line proves") < 0, "a new slug has nothing to back up - but the deploy is still verified");
  const s4 = readme.slice(readme.indexOf("## 4."), readme.indexOf("## 5."));
  const CRON = "select cron.schedule('silvis-east-feed-daily', '30 10 * * *', $$\n  select net.http_post(\n    url := 'https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/east-feed-refresh',\n    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',\n      coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')),\n    body := '{}'::jsonb,\n    timeout_milliseconds := 60000);\n$$);";
  assert.ok(s4.indexOf(CRON) > 0, "section 4 carries the report's cron statement");
  assert.ok(s4.indexOf(CRON) > s4.indexOf("expect four rows after this whole block"), "outside the four-job block");
  // pin moved deliberately 10/20: the deploy's record step - the job exists (made 2026-10-20 by Faraz, jobid 8; cron.job read five rows)
  // pin moved deliberately 10/20 (the first-run record step): its first run, 2026-10-20 10:30 UTC, observed - the bullet and the paragraph
  const s4Flat = s4.replace(/\s+/g, " ");
  assert.ok(!/NOT scheduled yet/.test(s4) && /Created 2026-10-20 by Faraz in the SQL editor/.test(s4) && /jobid 8/.test(s4) && /five rows/.test(s4) && !/not observed yet/i.test(s4), "section 4: the fifth job made 2026-10-20 (jobid 8), never 'not observed yet'");
  assert.ok(s4Flat.includes("the fifth, `silvis-east-feed-daily`, scheduled since 2026-10-20 - its first run, 2026-10-20 10:30 UTC, observed (section 3's step 6); it never mails)") && s4Flat.includes("Its first run, 2026-10-20 10:30 UTC, left one `east.refresh` audit row (10:30:08Z, `ok` `true` - section 3's step 6)."), "section 4: the jobs bullet and the fifth job's paragraph say its first run, 2026-10-20 10:30 UTC, observed");
  const s5 = readme.slice(readme.indexOf("### east-feed-refresh"), readme.indexOf("## 6."));
  assert.ok(readme.indexOf("### east-feed-refresh") > readme.indexOf("### daily-reminder"), "section 5's east-feed-refresh checks follow daily-reminder's");
  assert.ok(/401/.test(s5) && /\{"dryRun":true\}/.test(s5) && /405/.test(s5) && /400/.test(s5), "section 5: 401, the dryRun, 405, 400");
  // A2 review (10/16): Windows PowerShell 5.1 strips the inner quotes of a -d '{...}' argument (observed: {dryRun:true}),
  // so every JSON body in section 5's east-feed-refresh block goes through stdin; no command line passes JSON with -d
  const s5cmds = s5.slice(s5.indexOf("```powershell"), s5.indexOf("```", s5.indexOf("```powershell") + 5)).split("\n").filter((l) => /^\s*[^#\s]/.test(l) && /curl\.exe/.test(l));
  assert.ok(s5cmds.length >= 5, "section 5's east-feed-refresh commands: " + s5cmds.length);
  s5cmds.forEach((l) => assert.ok(!/\s-d\s|--data(-raw|-ascii|-urlencode)?\s/.test(l), "no -d / --data argument (PowerShell 5.1 mangles the JSON): " + l));
  assert.ok(s5cmds.some((l) => l.indexOf("'{\"dryRun\":true}' | curl.exe -s -X POST \"$URL/east-feed-refresh\" -H \"x-cron-secret: $SECRET\" -H \"Content-Type: application/json\" --data-binary \"@-\"") === 0), "the dry run pipes its body through stdin");
  assert.ok(s5cmds.some((l) => l.indexOf("'{\"dryRun\":\"yes\"}' | curl.exe") === 0 && /--data-binary "@-" \| Select-Object -First 1$/.test(l)), "the 400 check pipes its body too");
  assert.ok(/a body other than \{\} or \{"dryRun":<boolean>\} -> 400/.test(s5) && /Windows PowerShell 5\.1 strips/.test(s5), "section 5 says why, and what is a 400");
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(s7.indexOf("select cron.unschedule('silvis-east-feed-daily');") > 0 && s7.indexOf("supabase functions delete east-feed-refresh --project-ref bzhsroegtagqhutbnsrp") > s7.indexOf("select cron.unschedule('silvis-east-feed-daily');"), "the rollback: unschedule first, then the function");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(readme), "the README stays ASCII");
});
// Prompt 31 Part A review (10/18): the report's case 20i (verify-rls.sh, the deployed function's gate) was never built, and the deploy
// record checked the 401 once, by hand - a later redeploy with a broken gate would leave every verify-rls run green. 20i was built then
// (behind SILVIS_EAST_REFRESH_DEPLOYED=1 until the deploy's record step of 10/20, which dropped the flag - as Prompt 30's did with 19i;
// test/schema.test.js grades it on every run since): the record ran it right after the deploy, before the dryRun proof; this check
// reads the plan kept as prepared.
check("A2 review (10/18): section 3's record runs verify-rls 20i right after the deploy (SILVIS_EAST_REFRESH_DEPLOYED=1 bash scripts/verify-rls.sh - the function's own 401 {\"error\":\"unauthorized\"} for an unauthenticated POST and a wrong x-cron-secret), before the dryRun proof; the record step drops the flag (20i on every plain run, as 19i); section 5 names 20i beside its first two checks", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### Deploy record - Prompt 31 Part A (east-feed-refresh");
  const rec0 = i < 0 ? "" : s3.slice(i, s3.indexOf("\n### ", i + 10));
  // pin moved deliberately 10/20: the deploy's record step - these pins read the plan kept as prepared
  const rec = rec0.indexOf("*As prepared") < 0 ? "" : rec0.slice(rec0.indexOf("*As prepared"));
  const flat = rec.replace(/\s+/g, " ");
  const RUN = "`SILVIS_EAST_REFRESH_DEPLOYED=1 bash scripts/verify-rls.sh`";
  const at = flat.indexOf(RUN);
  assert.ok(at > 0 && at > flat.indexOf("supabase functions deploy east-feed-refresh") && at > flat.indexOf("Then `401` - the gate, nothing read.") && at < flat.indexOf("'{\"dryRun\":true}'::jsonb"), "the 20i run follows the deploy and its 401, before the dryRun proof");
  const near = flat.slice(at, at + 700);
  assert.ok(/\b20i\b/.test(near) && near.includes("`{\"error\":\"unauthorized\"}`") && /wrong `x-cron-secret`/.test(near) && /Git Bash/.test(near) && /gateway/.test(near), "it says what 20i grades (an unauthenticated POST and a wrong x-cron-secret, each the function's own 401 body - a 401 with another body is the gateway's) and where it runs (Git Bash): " + near.slice(0, 300));
  const s6 = flat.slice(flat.indexOf("6. The next morning"));
  assert.ok(/drops `SILVIS_EAST_REFRESH_DEPLOYED`/.test(s6) && /grades 20i on every plain run/.test(s6) && /19i/.test(s6), "step 6's record step drops the flag - every plain verify-rls run grades 20i from then on, as 19i");
  const s5 = readme.slice(readme.indexOf("### east-feed-refresh"), readme.indexOf("## 6.")).replace(/\s+/g, " ");
  // pin moved deliberately 10/20: the deploy's record step dropped SILVIS_EAST_REFRESH_DEPLOYED - section 5's heading says deployed and 20i is
  // graded on every plain run
  assert.ok(/`scripts\/verify-rls\.sh` 20i, graded on every plain run since the deploy's record step/.test(s5) && !s5.includes("`SILVIS_EAST_REFRESH_DEPLOYED=1`") && /^### east-feed-refresh \(Prompt 31 Part A - v1, deployed 2026-10-20 01:42:59 UTC\)$/m.test(readme) && !/these hold once it is/.test(readme), "section 5: v1 deployed, its first two checks verify-rls.sh's 20i on every plain run (no flag)");
});
check("A4 (Cowork 10/16 4:40 AM): the function header's deploy line is section 3's (the workdir on the line, --no-verify-jwt --use-api); section 3's four-function block lists with --workdir $wd like its deploy lines; section 7's delete of east-feed-refresh carries the workdir; no machine path", () => {
  const head = erSrc.slice(0, erSrc.indexOf("import { serve }"));
  assert.ok(head.split("\n").map((l) => l.replace(/\r$/, "")).indexOf("//   " + EFR_DEPLOY) > 0, "the header's deploy line");
  assert.ok(!/supabase functions deploy east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt$/m.test(head) && !/[A-Za-z]:\\+Users\\/i.test(head), "the old bare line is gone; no machine path");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("### Deploy record"));
  const block = s3.slice(s3.indexOf("```powershell\n"), s3.indexOf("\n```", s3.indexOf("```powershell\n")));
  const sb = block.split("\n").filter((l) => /^supabase /.test(l));
  assert.ok(sb.length === 5 && sb.every((l) => / --workdir \$wd /.test(l + " ")), "every line of the four-function block carries --workdir $wd: " + sb.join(" | "));
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(s7.indexOf("supabase functions delete east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir " + EFR_WD) > 0, "section 7's delete carries the workdir");
  // A4 review (10/18): section 3's general after-deploy rule downloads with --use-api (the CLI's other path unbundles in a local Docker
  // container, and the new laptop has none) and says to remove the uploaded copy first (the download writes over the same path)
  const rule = s3.slice(s3.indexOf("After deploying, follow the Davenport convention")).replace(/\s+/g, " ");
  assert.ok(rule.indexOf("`supabase functions download <slug> --workdir $wd --project-ref bzhsroegtagqhutbnsrp --use-api`") > 0, "the general rule's download line carries --use-api: " + rule.slice(0, 200));
  assert.ok(/--use-api` unbundles on the server[^.]*Docker/.test(rule) && /remove the uploaded copy first/.test(rule), "the rule says why --use-api and why the uploaded copy goes first");
});

/* =====================================================================
   Revision z (Faraz 10/20 - the push follow-ups report, D8-D16): the day-before reminder as phone push, in daily-reminder.
     1. the copies: send-notification's '@webPush' and '@pushPlan' blocks, its device glue (the VAPID pair through
        pushBookkeeping), the VAPID constants and the UUID_SHAPE line are in daily-reminder BYTE FOR BYTE (as @logRedact /
        @followers / @cronSecret); send-notification itself is unchanged (its v12 hash pin above);
     2. the plain-JS '@reminderPush' block, lifted beside @logRedact + @followers + @pushPlan and run: whom (the person at
        his hour, the followers of that surgeon at theirs - whatever either's e-mail switch or address), the one switch
        shift_reminders_push, the words, the tag and the tab, the merged answer and the dryRun plan;
     3. the REAL handler, types stripped (as the P30 harness does), on a fixed clock against a fake Silvis, Resend and push
        service: the e-mail part of the answer and the e-mails sent equal the pre-z logic re-stated here, for every input;
        the pushes (decrypted); 404 / 410 deleted, 500 fail_count + 1; dryRun sends and writes nothing and reads no endpoint;
        no VAPID secrets / no device table -> push.error; no endpoint, key, payload text or address in the answer or a log;
     4. source pins (where the fan-out sits, the header, the deploy line, the modes that never push) and the README's
        PREPARED record (the deploy lines, the order, the rollback).
   ===================================================================== */
const zBlock = (src, name, tag) => {
  const re = (s) => new RegExp("^// @" + tag + "-" + s + "[ \\t]*$", "m");
  const i = src.search(re("start")), j = src.search(re("end"));
  assert.ok(i >= 0 && j > i, name + " carries '// @" + tag + "-start' / '// @" + tag + "-end' on lines of their own");
  assert.strictEqual(src.split("\n").filter((l) => l.trim() === "// @" + tag + "-start").length, 1, name + ": the @" + tag + " block exists once");
  return src.slice(i, j);
};
const Z_GLUE_START = "// The VAPID pair, imported once per isolate";
const zSnGlue = () => { const i = snSrc.indexOf(Z_GLUE_START), b = snSrc.indexOf("async function pushBookkeeping(", i); assert.ok(i > 0 && b > i, "send-notification's device glue"); return snSrc.slice(i, snSrc.indexOf("\n}\n", b) + 3); };
const zDrGlue = () => { const a = "// @pushGlue-copy-start\n", i = drSrc.indexOf(a), j = drSrc.indexOf("// @pushGlue-copy-end\n"); assert.ok(i > 0 && j > i, "daily-reminder's '@pushGlue-copy' markers"); return drSrc.slice(i + a.length, j); };
check("revision z (1): daily-reminder carries send-notification's '@webPush' and '@pushPlan' blocks, its device glue (vapidKeyPair, pushLogSafe, readPushSubscriptions, pushSender, pushBookkeeping), the VAPID constants and the UUID_SHAPE line BYTE FOR BYTE - one copy each, no drift (send-notification itself stays the deployed v12: the hash pin above)", () => {
  ["webPush", "pushPlan"].forEach((tag) => assert.strictEqual(zBlock(drSrc, "daily-reminder", tag), zBlock(snSrc, "send-notification", tag), "daily-reminder's @" + tag + " block is byte-identical to send-notification's (one copy per function, no drift)"));
  const glue = zSnGlue();
  assert.strictEqual(zDrGlue(), glue, "the device glue is byte-identical to send-notification's");
  ["function vapidKeyPair(", "function pushLogSafe(", "async function readPushSubscriptions(", "function pushSender(", "async function pushBookkeeping("].forEach((f) => {
    assert.ok(glue.includes(f), "the glue holds " + f);
    assert.strictEqual(drSrc.split(f).length - 1, 1, "daily-reminder defines " + f + " once");
  });
  const lines = snSrc.split("\n").filter((l) => /^const (VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|VAPID_SUBJECT|UUID_SHAPE) = /.test(l) || l.startsWith("// Prompt 30 phone push: the VAPID pair"));
  assert.strictEqual(lines.length, 5, "send-notification's VAPID comment, three constants and UUID_SHAPE");
  const drLines = drSrc.split("\n");
  lines.forEach((l) => assert.strictEqual(drLines.filter((x) => x === l).length, 1, "daily-reminder carries the line once, byte for byte: " + l.slice(0, 80)));
  assert.ok(drSrc.indexOf('const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "";') < drSrc.indexOf("// @webPush-start"), "the constants sit with the other environment reads, above the blocks");
});
let RP = null;
check("revision z (2): the plain-JS '@reminderPush' block (no type annotation, no I/O, no e-mail flag) evaluates beside @logRedact + @followers + @pushPlan and defines REMINDER_PUSH_PREF (shift_reminders_push), REMINDER_PUSH_TAB (myschedule), reminderPushWhen / Line / Tag / Plan / Payload / Merge / DryRun / Refresh", () => {
  const b = zBlock(drSrc, "daily-reminder", "reminderPush");
  plainJs(b, "daily-reminder @reminderPush");
  const code = b.replace(/\/\/[^\n]*/g, "");
  assert.ok(!/\bfetch\(|\bDeno\.|\brest\(|\bconsole\./.test(code), "no I/O inside the block - the handler does it");
  assert.ok(!/_email/.test(code), "the reminder's push never names an e-mail flag (D12)");
  RP = new Function(blockOf(drSrc, "daily-reminder", "logRedact") + blockOf(drSrc, "daily-reminder", "followers") + zBlock(drSrc, "daily-reminder", "pushPlan") + b +
    "\nreturn { REMINDER_PUSH_PREF, REMINDER_PUSH_TAB, REMINDER_PUSH_FRAME, reminderPushWhen, reminderPushLine, reminderPushTag, reminderPushPlan, reminderPushPayload, reminderPushMerge, reminderPushDryRun, reminderPushRefresh, followerIndex, followerReminderPlan, pushDeliver, pushSummary, PUSH_TABS };")();
  assert.strictEqual(RP.REMINDER_PUSH_PREF, "shift_reminders_push");
  assert.ok(P30_CONTRACT_TABS.indexOf(RP.REMINDER_PUSH_TAB) >= 0 && RP.REMINDER_PUSH_TAB === "myschedule", "the tap opens My schedule (a contract tab)");
});
// one fixture for the pure checks and the handler: tomorrow Wed 10/21, Burchett (s2) primary, Khan (s1) backup
const Z_DAY = "2026-10-21";
const Z_NAMES = { s1: "Khan", s2: "Burchett", s3: "Acton", s4: "Philip", s5: "Fierce", s6: "Sarkar" };
const Z_ON = [{ person_id: "s2", role: "primary", otherLabel: "Khan" }, { person_id: "s1", role: "backup", otherLabel: "Burchett" }];
const Z_F = { f1: p30Id("f1aaaaaa"), f2: p30Id("f2bbbbbb"), f3: p30Id("f3cccccc"), f4: p30Id("f4dddddd") };
const Z_A = { a1: p30Id("a1a1a1a1"), a2: p30Id("a2a2a2a2"), a5: p30Id("a5a5a5a5") };
const Z_PROFILES = () => [
  { id: Z_A.a1, role: "admin", person_id: "s1", email: "s1@example.org", display_name: null, follows: [] },
  { id: Z_A.a2, role: "surgeon", person_id: "s2", email: "s2@example.org", display_name: null, follows: [] },
  { id: Z_A.a5, role: "surgeon", person_id: "s2", email: null, display_name: null, follows: [] },                          // a second account for s2
  { id: Z_F.f1, role: "viewer", person_id: null, email: "f1@example.org", display_name: "Follower one", follows: ["s2"] },
  { id: Z_F.f2, role: "coordinator", person_id: null, email: null, display_name: null, follows: ["s2", "s1"] },           // both surgeons, no address
  { id: Z_F.f3, role: "viewer", person_id: null, email: "f3@example.org", display_name: null, follows: ["s1"] },
  { id: Z_F.f4, role: "viewer", person_id: null, email: "f4@example.org", display_name: null, follows: ["s2"] },
];
const Z_PREFS = () => [
  { person_id: "s2", profile_id: null, shift_reminders_email: false },                                    // e-mail off, no push key: pushed
  { person_id: "s1", profile_id: null, shift_reminders_push: false },                                     // push off, e-mail on: mailed
  { person_id: null, profile_id: Z_F.f2, shift_reminders_email: false, reminder_hour_central: 17 },       // a follower: e-mail off, push on
  { person_id: null, profile_id: Z_F.f3, reminder_hour_central: 20 },                                     // a follower at 20:00
  { person_id: null, profile_id: Z_F.f4, shift_reminders_push: false },                                   // a follower: push off, e-mail on
];
const zPlanFixture = (hour) => {
  const followers = RP.followerIndex(Z_PROFILES().filter((p) => p.role === "viewer" || p.role === "coordinator"), Z_PREFS());
  const prefsById = {}; Z_PREFS().forEach((p) => { if (p.person_id) prefsById[p.person_id] = p; });
  const accounts = { s2: [Z_A.a2, Z_A.a5], s1: [Z_A.a1] };
  const h = hour === undefined ? 17 : hour;
  return RP.reminderPushPlan(Z_ON, Z_DAY, Z_NAMES, prefsById, accounts, followers, RP.followerReminderPlan(followers, Z_ON, h, 17), h, 17);
};
const zTk = (e) => e.targets.map((t) => t.kind + ":" + t.key), zSk = (e) => e.skipped.map((s) => s.kind + ":" + s.key);
check("revision z (2): reminderPushPlan - one entry per role on call tomorrow; the person only at HIS hour (else 17), a follower of that surgeon only at HIS OWN hour, whatever either's e-mail switch or address (D12 / D13); shift_reminders_push alone decides (an explicit false is skipped_pref_off, a missing row or key is on - D10); a follower of both surgeons gets one notice per role; a person without an account is a target with no device; the words (D14) and one tag per day and role", () => {
  if (!RP) throw new Error("the @reminderPush block did not load");
  const plan = zPlanFixture();
  assert.deepStrictEqual(plan.map((e) => [e.role, e.surgeon, e.tag]), [["primary", "s2", "silvis-reminder-20261021-primary"], ["backup", "s1", "silvis-reminder-20261021-backup"]]);
  assert.strictEqual(plan[0].line, "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 - backup Khan.");
  assert.strictEqual(plan[1].line, "Tomorrow (Wed 10/21) you are on Silvis backup call, 07:00 to 07:00 - primary Burchett.");
  assert.strictEqual(plan[0].followerLine, "Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Wed 10/21), backup Khan", "a follower reads the e-mail's followerReminderLine");
  assert.strictEqual(plan[1].followerLine, "Reminder: Dr. Khan is on backup call at Silvis tomorrow (Wed 10/21), primary Burchett");
  // primary: s2 (e-mail off, push key absent) on BOTH his accounts; f1; f2 (no address, e-mail off - still pushed); f4 push off
  assert.deepStrictEqual(zTk(plan[0]), ["person:s2", "follower:f1aaaaaa", "follower:f2bbbbbb"]);
  assert.deepStrictEqual(plan[0].targets[0].profileIds, [Z_A.a2, Z_A.a5]);
  assert.deepStrictEqual(zSk(plan[0]), ["follower:f4dddddd"]);
  plan[0].targets.filter((t) => t.kind === "follower").forEach((t) => { assert.deepStrictEqual(t.followedNames, ["Burchett"]); assert.deepStrictEqual(t.via, ["s2"]); });
  // backup: s1 push off (his e-mail on) -> skipped_pref_off; f2 again (he follows both: his second notice); f3's hour is 20:00
  assert.deepStrictEqual(zTk(plan[1]), ["follower:f2bbbbbb"]);
  assert.deepStrictEqual(zSk(plan[1]), ["person:s1"]);
  assert.deepStrictEqual(plan[1].targets[0].followedNames, ["Khan"]);
  // 20:00: only f3 (his own hour); the persons (default 17) are not reminded now - and nobody is "skipped" for the hour
  const at20 = zPlanFixture(20);
  assert.deepStrictEqual(at20.map(zTk), [[], ["follower:f3cccccc"]]);
  assert.deepStrictEqual(at20.map(zSk), [[], []]);
  assert.deepStrictEqual(zPlanFixture(18).map(zTk), [[], []], "18:00 is nobody's hour");
  // a person's own hour; the followed surgeon's prefs never decide for his follower (and the reverse)
  const own6 = RP.reminderPushPlan(Z_ON, Z_DAY, Z_NAMES, { s2: { person_id: "s2", reminder_hour_central: 6, shift_reminders_push: true } }, { s2: [Z_A.a2] }, [], [], 6, 17);
  assert.deepStrictEqual(own6.map(zTk), [["person:s2"], []]);
  const fOnly = RP.followerIndex([Z_PROFILES()[3]], []);
  const sOff = RP.reminderPushPlan(Z_ON, Z_DAY, Z_NAMES, { s2: { person_id: "s2", shift_reminders_push: false } }, { s2: [Z_A.a2] }, fOnly, RP.followerReminderPlan(fOnly, Z_ON, 17, 17), 17, 17);
  assert.deepStrictEqual([zTk(sOff[0]), zSk(sOff[0])], [["follower:f1aaaaaa"], ["person:s2"]], "s2's switch off does not stop his follower");
  // no account: a target with no device to read (skipped_no_device once delivered); an outside primary is no entry
  const noAcc = RP.reminderPushPlan([{ person_id: "s3", role: "primary", otherLabel: "OPEN" }], Z_DAY, Z_NAMES, {}, {}, [], [], 17, 17);
  assert.deepStrictEqual(noAcc[0].targets, [{ key: "s3", kind: "person", profileIds: [] }]);
  assert.strictEqual(noAcc[0].line, "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 - backup OPEN.");
  assert.deepStrictEqual(RP.reminderPushPlan([{ person_id: null, role: "primary" }, { person_id: "s4", role: "night" }], Z_DAY, Z_NAMES, {}, {}, [], [], 17, 17), [], "no person / an unknown role: no entry");
  assert.ok(["primary", "backup"].every((r) => P30_SW_TAG.test(RP.reminderPushTag(Z_DAY, r))), "both tags fit sw.js's rule");
  assert.strictEqual(RP.reminderPushWhen("2026-12-31"), "Thu 12/31");
});
check("revision z (2): reminderPushPayload - exactly { v, title, body, tag, tab }: 'Silvis Call' + the person's line, or 'Silvis Call (following Dr. X)' + the follower line; the reminder's tag and tab myschedule; no day, never a url; sw.js would show it (the tag rule, a contract tab, at most 180 characters)", () => {
  if (!RP) throw new Error("the @reminderPush block did not load");
  const plan = zPlanFixture();
  const p = RP.reminderPushPayload(plan[0], plan[0].targets[0]);
  assert.deepStrictEqual(p, { v: 1, title: "Silvis Call", body: "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 - backup Khan.", tag: "silvis-reminder-20261021-primary", tab: "myschedule" });
  const f = RP.reminderPushPayload(plan[1], plan[1].targets[0]);
  assert.deepStrictEqual(f, { v: 1, title: "Silvis Call (following Dr. Khan)", body: "Reminder: Dr. Khan is on backup call at Silvis tomorrow (Wed 10/21), primary Burchett", tag: "silvis-reminder-20261021-backup", tab: "myschedule" });
  [p, f].forEach((x) => { assert.ok(P30_SW_TAG.test(x.tag) && P30_CONTRACT_TABS.indexOf(x.tab) >= 0 && Array.from(x.body).length <= 180 && !("url" in x) && !("params" in x), JSON.stringify(x)); });
  const long = RP.reminderPushPayload(Object.assign({}, plan[0], { line: "x ".repeat(200) }), plan[0].targets[0]);
  assert.ok(Array.from(long.body).length <= 180 && /\.\.\.$/.test(long.body), "a long line is cut as every push body is");
});
acheck("revision z (2): delivery over the plan with a fake send, then reminderPushMerge - the counts summed over the roles (sent + failed + skipped_no_device + skipped_pref_off = every role's targets), removed = 404 / 410, the lists with their role, the notification tags; reminderPushDryRun - composed / skipped_no_device by device count, skipped_pref_off, devices_found; no endpoint in either", async () => {
  if (!RP) throw new Error("the @reminderPush block did not load");
  const plan = zPlanFixture();
  const subs = {
    [Z_A.a2]: [{ id: p30Id("d0000001"), profile_id: Z_A.a2, endpoint: p30Fcm("m-a2"), fail_count: 0 }],
    [Z_A.a5]: [{ id: p30Id("d0000002"), profile_id: Z_A.a5, endpoint: p30Fcm("m-a5"), fail_count: 0 }],
    [Z_F.f1]: [{ id: p30Id("d0000003"), profile_id: Z_F.f1, endpoint: p30Fcm("m-f1"), fail_count: 2 }],
    [Z_F.f2]: [{ id: p30Id("d0000004"), profile_id: Z_F.f2, endpoint: p30Fcm("m-f2"), fail_count: 0 }],
  };
  const status = { [p30Fcm("m-a5")]: 410, [p30Fcm("m-f1")]: 500 };
  const sent = [], logs = [];
  const parts = [];
  for (const e of plan) {
    const d = await RP.pushDeliver(e.targets, subs, (t) => RP.reminderPushPayload(e, t), async (s, text) => { sent.push([s.endpoint, JSON.parse(text).tag]); return { status: status[s.endpoint] || 201 }; }, { log: (l) => logs.push(l) });
    parts.push({ entry: e, summary: RP.pushSummary(d, e.skipped, true) });
  }
  const m = RP.reminderPushMerge(parts);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(m)), {
    sent: 3, failed: 1, removed: 1, skipped_no_device: 0, skipped_pref_off: 2, devices: { sent: 3, failed: 1, removed: 1 }, error: null,
    results: [{ person_id: "s2", role: "primary", status: "sent" }, { person_id: "s1", role: "backup", status: "skipped_pref_off" }],
    followers: [{ follower: "f1aaaaaa", via: ["s2"], role: "primary", status: "failed" }, { follower: "f2bbbbbb", via: ["s2"], role: "primary", status: "sent" },
      { follower: "f4dddddd", via: ["s2"], role: "primary", status: "skipped_pref_off" }, { follower: "f2bbbbbb", via: ["s1"], role: "backup", status: "sent" }],
    tags: ["silvis-reminder-20261021-primary", "silvis-reminder-20261021-backup"],
  });
  assert.strictEqual(m.sent + m.failed + m.skipped_no_device + m.skipped_pref_off, 6, "the invariant over both roles' targets (4 + 2 skipped)");
  assert.deepStrictEqual(sent.map((x) => x[0].slice(-4) + " " + x[1].replace(/^silvis-reminder-20261021-/, "")).sort(), ["m-a2 primary", "m-a5 primary", "m-f1 primary", "m-f2 backup", "m-f2 primary"].sort(), "f2's device gets both notices, each with its own tag");
  const dry = RP.reminderPushDryRun(plan, { [Z_A.a2]: 1, [Z_A.a5]: 1, [Z_F.f2]: 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(dry)), {
    dry_run: true, composed: 3, skipped_no_device: 1, skipped_pref_off: 2, devices_found: 4, error: null,
    results: [{ person_id: "s2", role: "primary", status: "dry_run_composed" }, { person_id: "s1", role: "backup", status: "skipped_pref_off" }],
    followers: [{ follower: "f1aaaaaa", via: ["s2"], role: "primary", status: "skipped_no_device" }, { follower: "f2bbbbbb", via: ["s2"], role: "primary", status: "dry_run_composed" },
      { follower: "f4dddddd", via: ["s2"], role: "primary", status: "skipped_pref_off" }, { follower: "f2bbbbbb", via: ["s1"], role: "backup", status: "dry_run_composed" }],
    tags: ["silvis-reminder-20261021-primary", "silvis-reminder-20261021-backup"],
  });
  const wire = JSON.stringify(m) + JSON.stringify(dry) + logs.join("\n");
  assert.ok(!/fcm\.googleapis|https?:|@|"title"|"body"/.test(wire), "no endpoint, URL, address or words in the answers or the log lines: " + wire.slice(0, 300));
});

// review 10/20: one device in both roles (a follower of both of tomorrow's surgeons) - the next role reads the rows as the role before
// left them: a 404 / 410 row dropped, a sent row at fail_count 0, a failed row at the count just written; untouched rows as read; the
// input map is not changed
acheck("revision z (2): reminderPushRefresh - after one role's delivery, the rows the next role reads: gone rows dropped, sent rows fail_count 0, failed rows the count just written, the rest as read (a new map, the input untouched); then a second delivery over the refreshed rows never sends to a gone row and counts a failure on from the first", async () => {
  if (!RP) throw new Error("the @reminderPush block did not load");
  const id = (n) => p30Id("c000000" + n);
  const subs = {
    [Z_F.f2]: [{ id: id(1), profile_id: Z_F.f2, endpoint: p30Fcm("r-gone"), fail_count: 2 }, { id: id(2), profile_id: Z_F.f2, endpoint: p30Fcm("r-fail"), fail_count: 2 }],
    [Z_A.a2]: [{ id: id(3), profile_id: Z_A.a2, endpoint: p30Fcm("r-ok"), fail_count: 5 }, { id: id(4), profile_id: Z_A.a2, endpoint: p30Fcm("r-idle"), fail_count: 7 }],
  };
  const before = JSON.stringify(subs);
  const out = RP.reminderPushRefresh(subs, { okIds: [id(3)], goneIds: [id(1)], failedRows: [{ id: id(2), fail_count: 3 }] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(out)), {
    [Z_F.f2]: [{ id: id(2), profile_id: Z_F.f2, endpoint: p30Fcm("r-fail"), fail_count: 3 }],
    [Z_A.a2]: [{ id: id(3), profile_id: Z_A.a2, endpoint: p30Fcm("r-ok"), fail_count: 0 }, { id: id(4), profile_id: Z_A.a2, endpoint: p30Fcm("r-idle"), fail_count: 7 }],
  });
  assert.strictEqual(JSON.stringify(subs), before, "the input map is not changed");
  assert.deepStrictEqual(RP.reminderPushRefresh(subs, null), subs, "nothing delivered: the rows as read");
  assert.deepStrictEqual(RP.reminderPushRefresh(null, { goneIds: [id(1)] }), {}, "no rows: an empty map");
  // the two roles over ONE device list, as the handler runs them
  const t = [{ key: "f2bbbbbb", kind: "follower", profileIds: [Z_F.f2], via: ["s2"], followedNames: ["Burchett"] }];
  const status = { [p30Fcm("r-gone")]: 410, [p30Fcm("r-fail")]: 500 };
  const sentTo = [];
  const send = async (s) => { sentTo.push(s.endpoint.slice(-6)); return { status: status[s.endpoint] || 201 }; };
  let rows = { [Z_F.f2]: subs[Z_F.f2] };
  const d1 = await RP.pushDeliver(t, rows, () => ({ v: 1 }), send, { log: () => {} });
  rows = RP.reminderPushRefresh(rows, d1);
  const d2 = await RP.pushDeliver(t, rows, () => ({ v: 1 }), send, { log: () => {} });
  assert.deepStrictEqual(sentTo.sort(), ["r-fail", "r-fail", "r-gone"], "the gone device is sent to once, the failing one twice");
  assert.deepStrictEqual([d1.goneIds, d2.goneIds], [[id(1)], []], "the gone row is removed once");
  assert.deepStrictEqual([d1.failedRows, d2.failedRows], [[{ id: id(2), fail_count: 3 }], [{ id: id(2), fail_count: 4 }]], "the second failure counts on from the first (2 -> 3 -> 4)");
});

/* ---- the real daily-reminder handler, types stripped, on a fixed clock ---- */
const Z_URL = "https://fake-project.supabase.test";
const Z_SECRET = "a-32-character-cron-secret-tests";
let Z_JS = null;
function zHandlerJs() {
  if (Z_JS) return Z_JS;
  const { stripTypeScriptTypes } = require("node:module");
  const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
  assert.ok(imp.test(drSrc), "daily-reminder's one import is the std serve");
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { const t = typeof rest[0] === "string" ? rest[0] : rest[0] && rest[0].type; if (t === "ExperimentalWarning") return; return orig.call(process, w, ...rest); };
  try { Z_JS = stripTypeScriptTypes(drSrc.replace(imp, "")); } finally { process.emitWarning = orig; }
  return Z_JS;
}
// nowIso fixes the clock the handler reads (new Date() / Date.now()); the Central hour and tomorrow follow from it
function zHandler(env, w, nowIso) {
  let handler = null;
  const say = (...a) => w.logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  const Deno = { env: { get: (k) => (Object.prototype.hasOwnProperty.call(env, k) ? env[k] : undefined) } };
  const FIXED = Date.parse(nowIso);
  class ZDate extends Date { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } }
  new Function("Deno", "serve", "fetch", "console", "Date", zHandlerJs())(Deno, (h) => { handler = h; }, zFetch(w), { log: say, warn: say, error: say, info: say }, ZDate);
  assert.strictEqual(typeof handler, "function", "the handler registered with serve");
  return handler;
}
function zWorld(over) {
  const w = Object.assign({
    roster: Object.entries(Z_NAMES).map(([id, name]) => ({ id, name, code: name.slice(0, 3).toUpperCase() })),
    day: { day: Z_DAY, primary_id: "s2", backup_id: "s1", external_cover: null, note: "harness note" },
    profiles: Z_PROFILES(), prefs: Z_PREFS(), subs: [], pushStatus: {}, mailStatus: 200, subsRead: 200,
  }, over || {});
  w.calls = []; w.mails = []; w.pushes = []; w.patches = []; w.deletes = []; w.subSelects = []; w.logs = [];
  w.periodPatches = []; w.auditPosts = []; // Prompt 38: the offers world's writes
  return w;
}
function zFetch(w) {
  return async (url, init) => {
    const o = init || {};
    const u = new URL(String(url));
    const method = String(o.method || "GET").toUpperCase();
    const hdr = (k) => { const h = o.headers || {}; if (typeof h.get === "function") return h.get(k); const key = Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase()); return key ? h[key] : null; };
    w.calls.push(method + " " + u.origin + u.pathname + decodeURIComponent(u.search));
    const ok = (x, status) => new Response(JSON.stringify(x), { status: status || 200, headers: { "Content-Type": "application/json" } });
    const ids = (f) => (/^in\.\((.*)\)$/.test(f || "") ? f.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, "")) : /^eq\./.test(f || "") ? [f.slice(3)] : null);
    const pick = (row, sel) => Object.fromEntries(String(sel).split(",").map((c) => [c, row[c] === undefined ? null : row[c]]));
    if (u.origin === Z_URL && u.pathname.indexOf("/rest/v1/") === 0) {
      assert.strictEqual(hdr("Authorization"), "Bearer service-role-key-for-tests", "every read and write uses the service role");
      const table = u.pathname.slice(9), q = u.searchParams, sel = q.get("select");
      if (method === "GET") {
        // Prompt 38: the offers mode's reads - answered only in an offers world (w.periods set), so the hourly tests are untouched
        if (w.periods && table === "call_periods" && q.get("status") === "eq.upcoming") return ok(w.periods.filter((p) => p.status === "upcoming").map((p) => ({ ...p })));
        if (w.periods && table === "call_offers") return ok(w.offerRows || []);
        if (w.periods && table === "time_off") return ok(w.timeOff || []);
        if (w.periods && table === "user_profiles" && q.get("person_id") === "not.is.null") return ok(w.profiles.filter((p) => p.person_id).map((p) => pick(p, sel)));
        if (w.periods && table === "user_profiles" && q.get("role") === "in.(scheduler,admin)") return ok(w.profiles.filter((p) => p.role === "scheduler" || p.role === "admin").map((p) => pick(p, sel)));
        if (w.periods && table === "notification_preferences" && sel === "person_id,schedule_updates_email") return ok(w.prefs.filter((p) => p.person_id).map((p) => pick(p, sel)));
        // Prompt 43 ship 2 (12/4), both only in a world that asks: noCoverColumns = a database without revision ad - a read
        // that names a day_cover column is PostgREST's 400 (42703); pickDay = the row as PostgREST serves it, the SELECTED
        // columns only (so a read that does not name the cover columns sees no cover). Every older world is served as before.
        if (table === "schedule_days" && w.noCoverColumns && /day_cover_/.test(sel || "")) return new Response('{"code":"42703","details":null,"hint":null,"message":"column schedule_days.day_cover_id does not exist"}', { status: 400 });
        if (table === "schedule_days" && w.pickDay) return ok(w.day && q.get("day") === "eq." + w.day.day ? [pick(w.day, sel)] : []);
        if (table === "schedule_days") return ok(w.day && q.get("day") === "eq." + w.day.day ? [w.day] : []);
        if (table === "call_schedule_data") return ok([{ data: { roster: w.roster } }]);
        if (table === "notification_preferences" && sel === "*") { const l = ids(q.get("person_id")); return ok(l ? w.prefs.filter((p) => p.person_id && l.indexOf(p.person_id) >= 0) : w.prefs); }
        if (table === "user_profiles" && q.get("person_id")) { const l = ids(q.get("person_id")); return ok(w.profiles.filter((p) => p.person_id && l.indexOf(p.person_id) >= 0).map((p) => pick(p, sel))); }
        if (table === "user_profiles" && sel === "*" && q.get("role") === "in.(viewer,coordinator)") return ok(w.profiles.filter((p) => p.role === "viewer" || p.role === "coordinator"));
        if (table === "push_subscriptions") {
          if (w.subsRead !== 200) return new Response('{"code":"42P01","message":"relation public.push_subscriptions does not exist"}', { status: w.subsRead });
          const l = ids(q.get("profile_id"));
          assert.ok(l && /^in\./.test(q.get("profile_id")), "a device read always filters by account: " + u.search);
          w.subSelects.push(sel);
          return ok(w.subs.filter((s) => l.indexOf(s.profile_id) >= 0).map((s) => pick(s, sel)));
        }
      } else if (w.periods && table === "call_periods" && method === "PATCH") {
        // Prompt 38: the close's compare-and-swap (id + status=eq.upcoming, return=representation) - the rows it moved
        const b = JSON.parse(o.body);
        w.periodPatches.push({ query: decodeURIComponent(u.search), prefer: hdr("Prefer"), body: b });
        const id = (q.get("id") || "").replace(/^eq\./, "");
        const hit = w.periods.filter((p) => p.id === id && "eq." + p.status === q.get("status"));
        hit.forEach((p) => Object.assign(p, b));
        return ok(hit.map((p) => ({ ...p })));
      } else if (w.periods && table === "audit_log" && method === "POST") {
        w.auditPosts.push({ prefer: hdr("Prefer"), row: JSON.parse(o.body) });
        return new Response(null, { status: 201 });
      } else if (table === "push_subscriptions") {
        const l = ids(q.get("id"));
        assert.ok(l && hdr("Prefer") === "return=minimal", "bookkeeping by row id, return=minimal");
        if (method === "PATCH") { const b = JSON.parse(o.body); w.patches.push({ ids: l, body: b }); w.subs.forEach((s) => { if (l.indexOf(s.id) >= 0) Object.assign(s, b); }); return new Response(null, { status: 204 }); }
        if (method === "DELETE") { w.deletes.push(l); w.subs = w.subs.filter((s) => l.indexOf(s.id) < 0); return new Response(null, { status: 204 }); }
      }
      throw new Error("the fake PostgREST does not serve " + method + " " + table + u.search);
    }
    if (u.href === "https://api.resend.com/emails") { const b = JSON.parse(o.body); w.mails.push({ to: b.to[0], subject: b.subject }); if (Array.isArray(w.htmls)) w.htmls.push({ to: b.to[0], html: b.html }); return ok({ id: "mail" }, w.mailStatus); }
    if (/^https:\/\/fcm\.googleapis\.com\/fcm\/send\//.test(u.href)) {
      w.pushes.push({ endpoint: u.href, method, headers: o.headers, body: new Uint8Array(o.body), redirect: o.redirect });
      // a status, or (review 10/20) a list answered one request at a time - 201 once it runs out
      const sv = w.pushStatus[u.href];
      const st = Array.isArray(sv) ? (sv.length ? sv.shift() : 201) : (sv == null ? 201 : sv);
      return new Response(st >= 300 ? "the push service refuses " + u.href : "", { status: st });
    }
    throw new Error("unexpected fetch " + method + " " + u.href);
  };
}
async function zEnv(over) {
  const v = await p30Vapid();
  return { v, env: Object.assign({ SUPABASE_URL: Z_URL, SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-tests", RESEND_API_KEY: "resend-key-for-tests", NOTIFICATION_FROM_EMAIL: "Silvis Test <sender@example.org>", CRON_SECRET: Z_SECRET,
    VAPID_PUBLIC_KEY: v.publicB64u, VAPID_PRIVATE_KEY: v.privateB64u, VAPID_SUBJECT: "https://fkhan628.github.io/Silvis-Call-Schedule/" }, over || {}) };
}
// body: an object (sent as its JSON, what pg_net sends) or a STRING sent as it is (Prompt 38 review 2: the raw text the function
// reads since it fails closed - a mangled PowerShell body, a byte-order mark). json() stays for a reader of the older shape.
async function zCall(handler, body, secret) {
  const headers = new Headers({ "content-type": "application/json" });
  if (secret !== null) headers.set("x-cron-secret", secret === undefined ? Z_SECRET : secret);
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  // the runtime's Request.text() is a UTF-8 decode, which drops ONE leading byte-order mark (fix-check of review 2): so does this
  const decoded = new TextDecoder().decode(new TextEncoder().encode(raw));
  const res = await handler({ method: "POST", url: Z_URL + "/functions/v1/daily-reminder", headers, text: async () => decoded, json: async () => JSON.parse(decoded) });
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  return { status: res.status, text, body: parsed };
}
// devices: [[account id, token, status?, fail_count?]] -> push_subscriptions rows + the device keys by endpoint
async function zDevices(w, list) {
  const keys = {};
  let n = 0;
  for (const [pid, token, st, fail] of list) {
    const dev = await p30Device(token);
    n++;
    keys[dev.endpoint] = dev;
    w.subs.push({ id: p30Id("e000000" + n.toString(16)), profile_id: pid, endpoint: dev.endpoint, p256dh: dev.p256dh, auth: dev.auth, fail_count: fail || 0 });
    if (st != null) w.pushStatus[dev.endpoint] = st;
  }
  return keys;
}
// the pre-z reminder mode's e-mail side, RE-STATED (the handler's lines before revision z): the persons' loop on their own
// hour / shift_reminders_email / address, then the followers through the @followers block (FOL)
function zOldEmail(w, hour, dryRun) {
  const DEFAULT = 17, tomorrow = w.day.day, names = {};
  w.roster.forEach((r) => { names[r.id] = r.name; });
  const nameOf = (id) => (id ? (names[id] || id) : "OPEN");
  const d = w.day;
  const primaryLabel = d.primary_id ? nameOf(d.primary_id) : (d.external_cover ? d.external_cover + " (external cover)" : "OPEN");
  const backupLabel = nameOf(d.backup_id);
  const onCall = [];
  if (d.primary_id) onCall.push({ person_id: String(d.primary_id), role: "primary", otherLabel: backupLabel });
  if (d.backup_id) onCall.push({ person_id: String(d.backup_id), role: "backup", otherLabel: primaryLabel });
  const prefsById = {}, emailById = {};
  w.prefs.forEach((p) => { if (p.person_id && onCall.some((o) => o.person_id === p.person_id)) prefsById[p.person_id] = p; });
  w.profiles.filter((p) => p.person_id && onCall.some((o) => o.person_id === p.person_id)).forEach((row) => { const pid = String(row.person_id); const email = typeof row.email === "string" && row.email.trim() ? row.email.trim() : null; if (!(pid in emailById) || (!emailById[pid] && email)) emailById[pid] = email; });
  const mailOk = w.mailStatus >= 200 && w.mailStatus < 300;
  const part = { date_tomorrow: tomorrow, current_hour: hour, dry_run: dryRun, on_call: onCall.length, sent: 0, failed: 0, skipped_wrong_hour: 0, skipped_off: 0, skipped_no_email: 0, results: [] };
  const to = [];
  for (const o of onCall) {
    const pref = prefsById[o.person_id] || {};
    const userHour = typeof pref.reminder_hour_central === "number" ? pref.reminder_hour_central : DEFAULT;
    if (userHour !== hour) { part.skipped_wrong_hour++; part.results.push({ person_id: o.person_id, role: o.role, status: "skipped_wrong_hour", user_hour: userHour }); continue; }
    if (pref.shift_reminders_email === false) { part.skipped_off++; part.results.push({ person_id: o.person_id, role: o.role, status: "skipped_off" }); continue; }
    const email = emailById[o.person_id] || null;
    if (!email) { part.skipped_no_email++; part.results.push({ person_id: o.person_id, role: o.role, status: "skipped_no_email" }); continue; }
    if (dryRun) { part.results.push({ person_id: o.person_id, role: o.role, status: "dry_run_composed" }); continue; }
    to.push(email);
    if (mailOk) { part.sent++; part.results.push({ person_id: o.person_id, role: o.role, status: "sent" }); } else { part.failed++; part.results.push({ person_id: o.person_id, role: o.role, status: "failed_" + w.mailStatus }); }
  }
  const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, mo, dd] = tomorrow.split("-").map(Number);
  const dayLabel = WD[new Date(Date.UTC(y, mo - 1, dd)).getUTCDay()] + ", " + MO[mo - 1] + " " + dd;
  const followers = FOL.followerIndex(w.profiles.filter((p) => p.role === "viewer" || p.role === "coordinator"), w.prefs);
  const plan = FOL.followerReminderPlan(followers, onCall, hour, DEFAULT);
  const f = { accounts: followers.length, planned: plan.length, sent: 0, failed: 0, skipped_wrong_hour: 0, skipped_off: 0, skipped_no_email: 0, results: [], sample: null };
  for (const e of plan) {
    const line = FOL.followerReminderLine(nameOf(e.surgeon), e.role, tomorrow, e.otherLabel);
    const subject = "Call reminder - tomorrow (" + dayLabel + ") Dr. " + nameOf(e.surgeon) + " is Silvis " + e.role.toUpperCase();
    if (!f.sample) f.sample = { subject, line };
    const r = { follower: e.follower, surgeon: e.surgeon, role: e.role };
    if (e.status === "skipped_wrong_hour") { f.skipped_wrong_hour++; f.results.push(Object.assign(r, { status: e.status, user_hour: e.user_hour })); continue; }
    if (e.status === "skipped_off") { f.skipped_off++; f.results.push(Object.assign(r, { status: e.status })); continue; }
    if (e.status === "skipped_no_email") { f.skipped_no_email++; f.results.push(Object.assign(r, { status: e.status })); continue; }
    if (dryRun) { f.results.push(Object.assign(r, { status: "dry_run_composed" })); continue; }
    to.push(e.email);
    if (mailOk) { f.sent++; f.results.push(Object.assign(r, { status: "sent" })); } else { f.failed++; f.results.push(Object.assign(r, { status: "failed_" + w.mailStatus })); }
  }
  part.followers = f;
  return { part, to };
}
const zEmailPart = (b) => { const c = Object.assign({}, b); delete c.push; return c; };
const Z_AT17 = "2026-10-20T22:00:00Z";   // Tue 10/20 17:00 CDT - the default reminder hour; tomorrow = Wed 10/21
const zDecoded = async (w, keys, token) => Promise.all(w.pushes.filter((p) => p.endpoint === p30Fcm(token)).map(async (p) => JSON.parse(Buffer.from((await p30Decrypt(p.body, keys[p.endpoint])).plain.slice(0, -1)).toString("utf8"))));
// Prompt 38 (Faraz 11/27): v11's offers close POSTed its period.close row with an OBJECT detail.summary, which the app's Activity
// log rendered as a React child (#31). The close path run for real - the handler, types stripped, on the freeze day's clock,
// against the fake PostgREST's offers world (call_periods, call_offers, time_off, the recipients, the CAS, the audit POST).
acheck("Prompt 38: the REAL daily-reminder handler, mode offers on the freeze day - the dry run answers the close entry's summary as TEXT (offersClosedLine over offersClosedText's words) and the three id lists under rollcall_summary, writing and sending nothing; the live run makes ONE compare-and-swap PATCH and ONE audit_log POST whose detail.summary is that same string and detail.rollcall_summary the lists - never an object summary; the app's auditEntryText prints that row's summary as it is", async () => {
  const { env } = await zEnv();
  const NOW = "2026-11-23T13:00:05Z"; // 07:00 Central on the freeze day: the 13:00 UTC offers run
  const P = () => ({ id: "p38-period-id", label: "Jan 2027 - Apr 2027", start_day: "2027-01-04", end_day: "2027-04-04", offers_close_at: "2026-11-23", publish_by: "2026-12-07", status: "upcoming", rules_only_ids: ["s5"] });
  const OFFERS = [{ person_id: "s2", day: "2027-01-05", role_pref: "either" }, { person_id: "s3", day: "2027-02-01", role_pref: "primary" }, { person_id: "s3", day: "2027-02-02", role_pref: "backup" }];
  const TOFF = [{ person_id: "s3", start_date: "2027-02-10", end_date: "2027-02-12" }];
  const mk = () => zWorld({ periods: [P()], offerRows: OFFERS.map((r) => ({ ...r })), timeOff: TOFF.map((r) => ({ ...r })) });
  const LISTS = { painted: ["s2", "s3"], added_vacations: ["s3"], following_rules: ["s1", "s4", "s5", "s6"] };
  // the dry run
  const w1 = mk();
  const r1 = await zCall(zHandler(env, w1, NOW), { mode: "offers", dryRun: true });
  assert.strictEqual(r1.status, 200, r1.text);
  const e1 = (r1.body && Array.isArray(r1.body.results) ? r1.body.results : []).find((x) => x && x.id === "p38-period-id");
  assert.ok(e1 && e1.action === "close", "the period closes today: " + r1.text.slice(0, 400));
  assert.strictEqual(typeof e1.summary, "string", "the close entry's summary is TEXT: " + JSON.stringify(e1.summary));
  assert.deepStrictEqual(e1.rollcall_summary, LISTS, "the three id lists ride under rollcall_summary");
  assert.strictEqual(e1.summary, "Jan 2027 - Apr 2027 (Mon 1/4 to Sun 4/4) froze on Mon 11/23. Painted days: Burchett - 1 day; Acton - 2 days. Added vacations: Acton - 2/10-2/12. Following their rules: Khan; Philip; Fierce; Sarkar.", "the close e-mail's words in one line, whole (review 2, 11/28)");
  // review 2 (11/28): the README's pg_net proof reads the dry run's OWN answer - like '{"mode":"offers","dry_run":true,%' - so the
  // answer must start with exactly those keys in that order (a key added in front would make the proof read "no row")
  const OFFERS_DRY_LIKE = "{\"mode\":\"offers\",\"dry_run\":true,%";
  assert.ok(zLike(OFFERS_DRY_LIKE, r1.text), "the dry run's answer matches the README's pg_net pattern: " + r1.text.slice(0, 80));
  assert.ok(readme.includes("like '" + OFFERS_DRY_LIKE + "'"), "the README's proof uses this same pattern");
  assert.deepStrictEqual([w1.periodPatches.length, w1.auditPosts.length, w1.mails.length], [0, 0, 0], "a dry run writes and sends nothing");
  // the live run
  const w2 = mk();
  const r2 = await zCall(zHandler(env, w2, NOW), { mode: "offers" });
  assert.strictEqual(r2.status, 200, r2.text);
  assert.ok(!zLike(OFFERS_DRY_LIKE, r2.text) && r2.text.startsWith("{\"mode\":\"offers\",\"dry_run\":false,"), "the live run's answer never matches the dry-run pattern: " + r2.text.slice(0, 80));
  assert.strictEqual(w2.periodPatches.length, 1, "ONE compare-and-swap PATCH: " + JSON.stringify(w2.periodPatches));
  assert.ok(/id=eq\.p38-period-id/.test(w2.periodPatches[0].query) && /status=eq\.upcoming/.test(w2.periodPatches[0].query) && w2.periodPatches[0].body.status === "closed", "the CAS on id + status upcoming -> closed");
  assert.strictEqual(w2.auditPosts.length, 1, "ONE audit_log row");
  const a = w2.auditPosts[0].row;
  assert.deepStrictEqual([a.actor_id, a.actor_name, a.action], ["cron", "daily-reminder (offers)", "period.close"]);
  assert.strictEqual(typeof a.detail.summary, "string", "detail.summary is TEXT - v11 POSTed an object here (React #31 in the app)");
  assert.strictEqual(a.detail.summary, e1.summary, "the same words as the dry run's answer");
  assert.deepStrictEqual(a.detail.rollcall_summary, LISTS, "the lists under detail.rollcall_summary");
  assert.ok(Array.isArray(a.detail.rollcall) && a.detail.label === "Jan 2027 - Apr 2027" && a.detail.period_id === "p38-period-id", "the rest of the detail as before");
  assert.ok(w2.mails.length >= 1 && w2.mails.every((m) => /^Silvis call - Jan 2027 - Apr 2027 frozen Mon 11\/23: /.test(m.subject)), "the close mail goes out as before: " + JSON.stringify(w2.mails));
  // the app reads that row's summary as it is
  const HP = require(path.join(ROOT, "helpers.js"));
  assert.deepStrictEqual(HP.auditEntryText({ action: a.action, actor_id: a.actor_id, detail: a.detail }, [], (id) => Z_NAMES[id] || id), { summary: a.detail.summary, action: "period.close", give: false }, "the Activity log prints v12's row as it is");
});
acheck("Prompt 38 review 2: the REAL daily-reminder handler fails closed on its body - text that does not parse (a curl.exe -d body from Windows PowerShell 5.1 arrives as {mode:offers,dryRun:true}), an empty body, null, an array, a scalar, an unknown key (a typo: dryrun) answers 400 before ANY read or send (v11 ran the LIVE hourly reminder on such a body); one byte-order mark and CRLF around the JSON (PowerShell's pipe) are accepted; the crons' bodies in jsonb's text form pass", async () => {
  const { env } = await zEnv();
  const BOM = String.fromCharCode(0xfeff);
  const bad = ["{mode:offers,dryRun:true}", "{dryRun:true}", "", " ", "null", "[]", "\"x\"", "5", "true", "{\"dryrun\":true}", "{\"mode\":\"offers\",\"dryRun\":true,\"x\":1}"]; // (no double byte-order mark here: the runtime's Request.text() already decodes one away - UTF-8 decode - and the function strips one more, so two pass in production; review 2)
  for (const b of bad) {
    const w = zWorld();
    const r = await zCall(zHandler(env, w, Z_AT17), b);
    assert.strictEqual(r.status, 400, JSON.stringify(b) + " -> " + r.status + " " + r.text.slice(0, 200));
    assert.ok(r.body && /^the body must be a JSON object with mode and dryRun only \(.+\); nothing was read or sent$/.test(r.body.error), JSON.stringify(b) + ": " + r.text);
    assert.deepStrictEqual([w.calls.length, w.mails.length], [0, 0], JSON.stringify(b) + ": nothing read, nothing sent - " + JSON.stringify(w.calls).slice(0, 200));
  }
  // the reasons name what was wrong
  const why = async (b) => (await zCall(zHandler(env, zWorld(), Z_AT17), b)).body.error;
  assert.ok(/\(it is not JSON\)/.test(await why("{mode:offers,dryRun:true}")) && /\(got null\)/.test(await why("null")) && /\(got an array\)/.test(await why("[]")) && /\(unknown key \"dryrun\"\)/.test(await why("{\"dryrun\":true}")), "the 400 says why");
  // a DOUBLE byte-order mark: the runtime's decode drops one, the function the other - accepted, as deployed v12 accepts it
  const wb = zWorld();
  const rb = await zCall(zHandler(env, wb, Z_AT17), BOM + BOM + "{\"dryRun\":true}");
  assert.ok(rb.status === 200 && rb.body && rb.body.dry_run === true && wb.mails.length === 0, "a double BOM: the dry run ran: " + rb.text.slice(0, 160));
  // PowerShell's pipe: one byte-order mark and CRLF around a good body - accepted (the dry run runs and sends nothing)
  const w1 = zWorld();
  const r1 = await zCall(zHandler(env, w1, Z_AT17), BOM + "{\"dryRun\":true}\r\n");
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 200));
  assert.ok(r1.body && r1.body.dry_run === true && w1.mails.length === 0, "the dry run ran: " + r1.text.slice(0, 200));
  // jsonb's text form (what pg_net sends: a space after the colon) passes; the offers dry run with no period answers periods 0
  const w2 = zWorld({ periods: [], offerRows: [], timeOff: [] });
  const r2 = await zCall(zHandler(env, w2, "2026-11-23T13:00:05Z"), "{\"mode\": \"offers\", \"dryRun\": true}");
  assert.strictEqual(r2.status, 200, r2.text.slice(0, 200));
  assert.ok(r2.body && r2.body.mode === "offers" && r2.body.dry_run === true && r2.body.periods === 0, r2.text.slice(0, 200));
  // a wrong secret is still the 401 first, whatever the body
  assert.strictEqual((await zCall(zHandler(env, zWorld(), Z_AT17), "{mode:offers}", "wrong")).status, 401);
});
acheck("revision z (3) handler: a live hourly run at 17:00 Central - the e-mail part of the answer and the e-mails sent equal the pre-z logic; the pushes: s2 (e-mail off, push on) on both his accounts, s1 (push off, e-mail on) not pushed, f1 / f2 at their hour (f2: no address, e-mail off - pushed, one notice per surgeon he follows), f3 (20:00) and f4 (push off) not; 201 sent, 410 deleted, 500 fail_count + 1; the decrypted payloads; a valid VAPID token; redirect manual; the answer's push lists; no endpoint / key / address / words out", async () => {
  if (!FOL) throw new Error("followers block did not load");
  const { v, env } = await zEnv();
  const w = zWorld();
  const keys = await zDevices(w, [[Z_A.a1, "z-s1"], [Z_A.a2, "z-s2"], [Z_A.a5, "z-s2b", 410], [Z_F.f1, "z-f1", 500, 2], [Z_F.f2, "z-f2"], [Z_F.f3, "z-f3"], [Z_F.f4, "z-f4"]]);
  const r = await zCall(zHandler(env, w, Z_AT17), {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  const old = zOldEmail(w, 17, false);
  assert.deepStrictEqual(zEmailPart(r.body), old.part, "the e-mail part is the pre-z answer");
  assert.deepStrictEqual(w.mails.map((m) => m.to), old.to, "the same e-mails to the same addresses");
  assert.deepStrictEqual(old.to, ["s1@example.org", "f1@example.org", "f4@example.org"], "fixture: s1, f1 and f4 are mailed; s2 and f2 have the e-mail off");
  assert.deepStrictEqual(r.body.push, {
    sent: 3, failed: 1, removed: 1, skipped_no_device: 0, skipped_pref_off: 2, devices: { sent: 3, failed: 1, removed: 1 }, error: null,
    results: [{ person_id: "s2", role: "primary", status: "sent" }, { person_id: "s1", role: "backup", status: "skipped_pref_off" }],
    followers: [{ follower: "f1aaaaaa", via: ["s2"], role: "primary", status: "failed" }, { follower: "f2bbbbbb", via: ["s2"], role: "primary", status: "sent" },
      { follower: "f4dddddd", via: ["s2"], role: "primary", status: "skipped_pref_off" }, { follower: "f2bbbbbb", via: ["s1"], role: "backup", status: "sent" }],
    tags: ["silvis-reminder-20261021-primary", "silvis-reminder-20261021-backup"],
  });
  assert.deepStrictEqual(w.pushes.map((p) => p.endpoint).sort(), ["z-f1", "z-f2", "z-f2", "z-s2", "z-s2b"].map(p30Fcm).sort(), "never s1's, f3's or f4's device; f2's device twice (two notices)");
  assert.ok(w.pushes.every((p) => p.redirect === "manual"), "a 3xx is never followed");
  assert.deepStrictEqual(w.subSelects, ["id,profile_id,endpoint,p256dh,auth,fail_count"], "one device read, send-notification's columns");
  assert.deepStrictEqual(await zDecoded(w, keys, "z-s2"), [{ v: 1, title: "Silvis Call", body: "Tomorrow (Wed 10/21) you are on Silvis primary call, 07:00 to 07:00 - backup Khan.", tag: "silvis-reminder-20261021-primary", tab: "myschedule" }]);
  const f2 = (await zDecoded(w, keys, "z-f2")).sort((a, b) => (a.tag < b.tag ? -1 : 1));
  assert.deepStrictEqual(f2, [
    { v: 1, title: "Silvis Call (following Dr. Khan)", body: "Reminder: Dr. Khan is on backup call at Silvis tomorrow (Wed 10/21), primary Burchett", tag: "silvis-reminder-20261021-backup", tab: "myschedule" },
    { v: 1, title: "Silvis Call (following Dr. Burchett)", body: "Reminder: Dr. Burchett is on primary call at Silvis tomorrow (Wed 10/21), backup Khan", tag: "silvis-reminder-20261021-primary", tab: "myschedule" },
  ]);
  const jwt = /^vapid t=([^,]+), k=/.exec(w.pushes[0].headers.Authorization)[1];
  const tok = await p30Jwt(jwt, v.pubRaw);
  assert.ok(tok.ok && tok.claims.sub === env.VAPID_SUBJECT && tok.claims.exp === Math.floor(Date.parse(Z_AT17) / 1000) + 43200, "a valid VAPID token on the fixed clock");
  const row = (token) => w.subs.find((s) => s.endpoint === p30Fcm(token));
  assert.ok(!row("z-s2b"), "the 410 device's row is deleted");
  assert.strictEqual(row("z-f1").fail_count, 3, "the 500 device: fail_count + 1, never deleted");
  assert.ok(typeof row("z-s2").last_ok_at === "string" && row("z-s2").fail_count === 0, "the sent row's last_ok_at");
  p30NoSecrets(w, r, keys);
  assert.ok(!/Tomorrow \(|Reminder: Dr\./.test(JSON.stringify(r.body.push) + w.logs.join("\n")), "the words never reach the answer's push part or a log line");
  assert.ok(w.logs.some((l) => /^\[daily-reminder\] push: tags=silvis-reminder-20261021-primary,silvis-reminder-20261021-backup sent=3 failed=1 removed=1 no_device=0 pref_off=2$/.test(l)), "the push log line: " + w.logs.filter((l) => /push:/.test(l)).join(" | "));
  // review 10/20: a live hourly answer never matches README step 4's dryRun read-back (the old '{"date_tomorrow"%' did)
  assert.ok(!zLike(ZR_DRY_LIKE, r.text) && zLike("{\"date_tomorrow\"%", r.text), "the live answer is not the dryRun read-back's row: " + r.text.slice(0, 80));
});
// review 10/20: a follower of both of tomorrow's surgeons (f2: s2 primary, s1 backup) with ONE device, the handler's one device read
// serving both roles
acheck("revision z (3) handler: one device in both roles (a follower of both surgeons) - a 404 / 410 device is sent to once and removed once (the second role finds no device), a device failing in both roles ends at fail_count + 2, sent then failed ends at 1 - the second role reads the rows as the first left them", async () => {
  const { env } = await zEnv();
  const cases = [
    ["410", 410, (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 1, "410: one request to the gone device, never a second");
      assert.strictEqual(w.deletes.length, 1, "410: one DELETE");
      assert.ok(r.body.push.removed === 1 && r.body.push.devices.removed === 1, "410: removed 1 (not 2): " + JSON.stringify(r.body.push));
      assert.deepStrictEqual(r.body.push.followers.filter((f) => f.follower === "f2bbbbbb"), [{ follower: "f2bbbbbb", via: ["s2"], role: "primary", status: "gone" }, { follower: "f2bbbbbb", via: ["s1"], role: "backup", status: "skipped_no_device" }], "410: the backup role finds no device");
      assert.ok(!w.subs.some((s) => s.endpoint === ep), "410: the row is gone");
    }],
    ["500 twice", [500, 500], (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 2, "500 twice: one request per role");
      assert.deepStrictEqual(w.patches.map((p) => p.body.fail_count), [3, 4], "500 twice: fail_count 2 -> 3 -> 4 (not 3 twice)");
      assert.strictEqual(w.subs.find((s) => s.endpoint === ep).fail_count, 4, "500 twice: the row ends at 4");
    }],
    ["201 then 500", [201, 500], (w, r, ep) => {
      assert.deepStrictEqual(w.patches.map((p) => p.body.fail_count), [0, 1], "201 then 500: sent (0), then the failure counts on from it (1, not 3)");
      assert.strictEqual(w.subs.find((s) => s.endpoint === ep).fail_count, 1, "201 then 500: the row ends at 1");
    }],
  ];
  for (const [label, st, judge] of cases) {
    const w = zWorld();
    await zDevices(w, [[Z_F.f2, "both-f2", st, 2]]);
    const r = await zCall(zHandler(env, w, Z_AT17), {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 200));
    judge(w, r, p30Fcm("both-f2"));
  }
});
acheck("revision z (3) handler: dryRun at 17:00 - nothing sent (no e-mail, no push), nothing written (no PATCH / DELETE), the device read names no endpoint (select=id,profile_id), the plan with its device counts; the e-mail part equals the pre-z dryRun; at a non-matching hour the dryRun still imports the VAPID pair (error null) and plans nobody", async () => {
  const { env } = await zEnv();
  const w = zWorld();
  await zDevices(w, [[Z_A.a1, "d-s1"], [Z_A.a2, "d-s2"], [Z_A.a5, "d-s2b"], [Z_F.f2, "d-f2"]]);
  const r = await zCall(zHandler(env, w, Z_AT17), { dryRun: true });
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual(zEmailPart(r.body), zOldEmail(w, 17, true).part, "the e-mail part is the pre-z dryRun");
  assert.deepStrictEqual([w.mails.length, w.pushes.length, w.patches.length, w.deletes.length], [0, 0, 0, 0], "nothing sent, nothing written");
  assert.deepStrictEqual(w.subSelects, ["id,profile_id"], "the dryRun's device count reads no endpoint and no key");
  assert.deepStrictEqual(r.body.push, {
    dry_run: true, composed: 3, skipped_no_device: 1, skipped_pref_off: 2, devices_found: 4, error: null,
    results: [{ person_id: "s2", role: "primary", status: "dry_run_composed" }, { person_id: "s1", role: "backup", status: "skipped_pref_off" }],
    followers: [{ follower: "f1aaaaaa", via: ["s2"], role: "primary", status: "skipped_no_device" }, { follower: "f2bbbbbb", via: ["s2"], role: "primary", status: "dry_run_composed" },
      { follower: "f4dddddd", via: ["s2"], role: "primary", status: "skipped_pref_off" }, { follower: "f2bbbbbb", via: ["s1"], role: "backup", status: "dry_run_composed" }],
    tags: ["silvis-reminder-20261021-primary", "silvis-reminder-20261021-backup"],
  });
  const w2 = zWorld();
  const r2 = await zCall(zHandler(env, w2, "2026-10-20T15:00:00Z"), { dryRun: true });   // 10:00 CDT - nobody's hour
  assert.deepStrictEqual(r2.body.push, { dry_run: true, composed: 0, skipped_no_device: 0, skipped_pref_off: 0, devices_found: 0, error: null, results: [], followers: [], tags: ["silvis-reminder-20261021-primary", "silvis-reminder-20261021-backup"] });
  assert.deepStrictEqual(w2.subSelects, [], "nobody to count: no device read");
  const w3 = zWorld();
  const r3 = await zCall(zHandler(Object.assign({}, env, { VAPID_PRIVATE_KEY: "" }), w3, "2026-10-20T15:00:00Z"), { dryRun: true });
  assert.strictEqual(r3.body.push.error, "push not configured", "the dryRun says push is not configured at any hour");
  assert.strictEqual(r3.body.push.dry_run, true);
  // review 10/20: README step 4's read-back pattern matches each real dryRun answer (planned, nobody's hour, not configured)
  [r, r2, r3].forEach((x, i) => assert.ok(zLike(ZR_DRY_LIKE, x.text), "README's dryRun read-back matches the real dryRun answer " + i + ": " + x.text.slice(0, 80)));
});
acheck("revision z (3) handler: the channels and failures are independent - for every input (no VAPID secrets, the device table missing, a failing mailer, another hour, nobody's push on, a person without an account) the e-mail part and the e-mails sent equal the pre-z logic; push.error says why push did not run ('push not configured' / 'push_subscriptions unavailable: HTTP 404 ...'); an hour with nobody to push reads no device and imports no key; a person without an account is skipped_no_device; no row / nobody on call answers as before (no push key)", async () => {
  const { env } = await zEnv();
  const allPushOff = Z_PREFS().map((p) => Object.assign({}, p, { shift_reminders_push: false })).concat([{ person_id: null, profile_id: Z_F.f1, shift_reminders_push: false }]);
  const rows = [
    ["no VAPID secrets", { env: { VAPID_PRIVATE_KEY: "" } }, Z_AT17, (p) => assert.deepStrictEqual(p, { sent: 0, failed: 0, removed: 0, skipped_no_device: 0, skipped_pref_off: 0, devices: { sent: 0, failed: 0, removed: 0 }, error: "push not configured" })],
    ["the device table missing", { subsRead: 404 }, Z_AT17, (p) => assert.ok(/^push_subscriptions unavailable: HTTP 404/.test(p.error) && p.sent === 0, JSON.stringify(p))],
    ["a failing mailer", { mailStatus: 500 }, Z_AT17, (p) => assert.ok(p.sent === 4 && p.failed === 0 && p.error === null, "push unaffected by the mailer: " + JSON.stringify(p))],
    ["18:00 - nobody's hour", {}, "2026-10-20T23:00:00Z", (p, w) => { assert.ok(p.sent === 0 && p.results.length === 0 && p.followers.length === 0 && p.error === null, JSON.stringify(p)); assert.deepStrictEqual(w.subSelects, [], "no device read"); }],
    ["20:00 - f3's own hour", {}, "2026-10-21T01:00:00Z", (p) => assert.deepStrictEqual(p.followers, [{ follower: "f3cccccc", via: ["s1"], role: "backup", status: "sent" }])],
    ["every push switch off", { prefs: allPushOff }, Z_AT17, (p, w) => { assert.ok(p.sent === 0 && p.skipped_pref_off === 6, JSON.stringify(p)); assert.deepStrictEqual(w.subSelects, [], "nobody to push: no device read"); }],
    ["a primary without an account", { day: { day: Z_DAY, primary_id: "s3", backup_id: "s1", external_cover: null, note: null } }, Z_AT17, (p) => assert.deepStrictEqual(p.results, [{ person_id: "s3", role: "primary", status: "skipped_no_device" }, { person_id: "s1", role: "backup", status: "skipped_pref_off" }])],
  ];
  for (const [label, over, at, judge] of rows) {
    const w = zWorld(Object.assign({}, over, { env: undefined }));
    const keys = await zDevices(w, [[Z_A.a1, "i-s1"], [Z_A.a2, "i-s2"], [Z_F.f1, "i-f1"], [Z_F.f2, "i-f2"], [Z_F.f3, "i-f3"], [Z_F.f4, "i-f4"]]);
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", hour12: false }).format(new Date(at))) % 24;
    const r = await zCall(zHandler(Object.assign({}, env, over.env || {}), w, at), {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 200));
    const old = zOldEmail(w, hour, false);
    assert.deepStrictEqual(zEmailPart(r.body), old.part, label + ": the e-mail part");
    assert.deepStrictEqual(w.mails.map((m) => m.to), old.to, label + ": the e-mails sent");
    judge(r.body.push, w);
    if (over.env) assert.strictEqual(w.subSelects.length + w.pushes.length, 0, label + ": no device read, nothing pushed");
    p30NoSecrets(w, r, keys);
  }
  // no row for tomorrow / nobody on call: the early answers are unchanged - no push key, nothing read
  for (const day of [null, { day: Z_DAY, primary_id: null, backup_id: null, external_cover: "Outside", note: null }]) {
    const w = zWorld({ day });
    const r = await zCall(zHandler(env, w, Z_AT17), {});
    assert.ok(r.status === 200 && r.body && !("push" in r.body) && r.body.sent === 0, JSON.stringify(r.body));
    assert.ok(!w.calls.some((c) => /push_subscriptions/.test(c)), "nothing read");
    // review 10/20: on such a day even the dryRun's answer has no dry_run key - README step 4's read-back returns no row (its bracket)
    const rd = await zCall(zHandler(env, zWorld({ day }), Z_AT17), { dryRun: true });
    assert.ok(rd.status === 200 && !("push" in rd.body) && !zLike(ZR_DRY_LIKE, rd.text), "no row / nobody on call: the dryRun answer never matches the read-back: " + rd.text.slice(0, 80));
  }
  // the gate is unchanged: no secret / a wrong one -> 401 before any read
  const w4 = zWorld();
  const h4 = zHandler(env, w4, Z_AT17);
  assert.strictEqual((await zCall(h4, {}, null)).status, 401);
  assert.strictEqual((await zCall(h4, { dryRun: true }, "wrong")).status, 401);
  assert.deepStrictEqual(w4.calls, [], "nothing read on a 401");
});
check("revision z (4) source pins - daily-reminder: the push fan-out sits AFTER the follower block and before the final answer, in its own try (a failure answered as push.error), reads no e-mail flag, no address and none of the e-mail answer; the push side's followers are kept after the follower e-mail loop; the profiles read adds the account id; the dryRun reads devices with select=id,profile_id only; the modes open-shifts / offers never push; no console line interpolates an endpoint; the header says prepared, NOT deployed, names the VAPID secrets and the deploy line (--workdir, --no-verify-jwt, --use-api)", () => {
  const h = drSrc.slice(drSrc.indexOf("serve(async (req) =>"));
  const iLoop = h.indexOf("const r = await sendEmail(e.email, subject, html, `follower=${e.follower} surgeon=${e.surgeon} role=${e.role}`);");
  const iKeep = h.indexOf("pushFollowers = followers; pushFollowerPlan = plan;");
  const iFolCatch = h.indexOf("console.error(`[daily-reminder] followers: ${why}`);");
  const iPush = h.indexOf("let pushOut: any;");
  const iRet = h.lastIndexOf("return json(200, {");
  assert.ok(iLoop > 0 && iKeep > iLoop && iFolCatch > iKeep, "the push side's followers are kept after the follower e-mail loop, inside the follower try");
  assert.ok(iPush > iFolCatch && iRet > iPush, "the fan-out comes after the follower block and before the final answer");
  const fan = h.slice(iPush, iRet), fanCode = fan.replace(/\/\/[^\n]*/g, "");
  assert.ok(/\n    try \{\n[\s\S]*\n    \} catch \(e\) \{\n[\s\S]*pushOut = \{ \.\.\.pushEmpty\(why\), /.test(fan), "its own try / catch, a failure answered as push.error");
  assert.ok(!/_email\b|emailById|\bresults\b|followersOut/.test(fanCode), "the fan-out reads no e-mail flag, no address and nothing of the e-mail answer");
  // pin moved deliberately 12/4 (Prompt 43, the second ship): the plan also takes the day in words (dayWords - reminderDay's
  // answer), from which a covered day's third entry and lines come; the hour rule and the default are unchanged
  // pin moved deliberately 12/16 (v15, G3 - the clock changes): the plan reads the person's hour as this tick serves it
  // (servedPrefsById), the tick's hour and the default as served (it read prefsById, now.hour and DEFAULT_REMINDER_HOUR); kept
  // intent: the same hour rule and default as the e-mail
  assert.ok(fanCode.includes("reminderPushPlan(onCall, tomorrow, names, servedPrefsById, accountsById, pushFollowers, pushFollowerPlan, tickHour, reminderServedHour(DEFAULT_REMINDER_HOUR, dueHours, tickHour), dayWords)") && fanCode.includes("for (const pid of Object.keys(prefsById)) servedPrefsById[pid] = reminderServedPrefs(prefsById[pid], dueHours, tickHour);"), "the plan: the same hour rule and default as the e-mail (D11)");
  assert.ok(fanCode.includes("await countPushDevices(") && fanCode.includes("await readPushSubscriptions(") && fanCode.indexOf("else if (dryRun)") < fanCode.indexOf("await readPushSubscriptions("), "dryRun counts, a live run reads the devices");
  assert.ok(/push: pushOut,\s*\}\);/.test(h.slice(iRet, iRet + 500)), "the answer carries push");
  assert.ok(h.includes("rest(`user_profiles?select=id,person_id,email&person_id=${inList}`)"), "the profiles read adds the account id");
  assert.ok(/rest\(`push_subscriptions\?select=id,profile_id&profile_id=in\.\(\$\{ids\.join\(","\)\}\)`\)/.test(drSrc), "the dryRun count's columns");
  ["async function runOpenShifts(", "async function runOffers("].forEach((fn) => {
    const at = drSrc.indexOf(fn), body = drSrc.slice(at, drSrc.indexOf("\n}\n", at));
    assert.ok(at > 0 && !/pushDeliver|readPushSubscriptions|countPushDevices|vapidKeyPair|reminderPush|push_subscriptions/.test(body), fn + " never pushes (D8)");
  });
  drSrc.split("\n").filter((l) => /console\.(log|warn|error|info)\(/.test(l)).forEach((l) => assert.ok(!/\$\{[^}]*(endpoint|p256dh|\.auth\b|payloadText|\.line\b|followerLine)/.test(l) && !/\+\s*[\w.]*(endpoint|p256dh)/.test(l), "no console line interpolates an endpoint / key / the words: " + l.trim().slice(0, 120)));
  const head = drSrc.slice(0, drSrc.indexOf("import "));
  // pin moved deliberately 10/26 (the PGRST303 retry, the next source change): README section 3 ("Deploy record - push reminders
  // (revision z)") said the NOT DEPLOYED wording flips, with its pin, at the next source change - so the PHONE PUSH item now records
  // v10 as deployed (2026-10-22 23:18:10 UTC; the upload and the re-download were
  // e7a345dab1b6ec2e68db2ed370c439a61a79484cec0078947bc582d2de22e82b) and the TOKEN RACE RETRY paragraph is the pending v11 on base v10 -
  // pin kept deliberately 10/27 (the deploy's record step): v11 is deployed (2026-10-27 03:30:19 UTC), the header kept as deployed
  assert.ok(/PHONE PUSH \(revision z, Faraz 10\/20[^)]*; v10 on base v9 - deployed 2026-10-22 23:18:10 UTC; README\n\/\/\s+section 3 "Deploy record - push reminders \(revision z\)"\)/.test(head), "the PHONE PUSH item records v10 as deployed 2026-10-22 23:18:10 UTC, the record named");
  // pins moved deliberately 11/27 (Prompt 38, the next source change): the TOKEN RACE RETRY paragraph records v11 as deployed
  // (2026-10-27 03:30:19 UTC), as the flip rule said; THE CLOSE SUMMARY AS TEXT paragraph is the pending v12 on base v11 - pin
  // kept deliberately 11/28 (the deploy's record step): v12 is deployed (2026-11-28 15:41:28 UTC), the header kept as deployed;
  // the source is the deployed v12 (CLOSE_TEXT_DEPLOYED_SHA256) - RETRY_DEPLOYED_SHA256 keeps v11's bytes as the record
  assert.ok(/^\/\/ TOKEN RACE RETRY \(2026-10-26; v11 - deployed 2026-10-27 03:30:19 UTC by Faraz; edge-functions\/README\.md$/m.test(head), "the retry paragraph records v11 as deployed 2026-10-27 03:30:19 UTC (the flip at this source change)");
  // pins moved deliberately 12/4 (Prompt 43, the second ship - the day cover, the next source change): THE CLOSE SUMMARY AS TEXT
  // paragraph records v12 as deployed (2026-11-28 15:41:28 UTC), as the flip rule said; THE DAY COVER paragraph is the pending v13
  // on base v12; the source is the PREPARED v13 (DAY_COVER_PREPARED_SHA256) - CLOSE_TEXT_DEPLOYED_SHA256 keeps v12's bytes as the record;
  // pin kept deliberately 12/5 (the deploy's record step): that v13 is deployed (2026-12-05 15:21:30 UTC) - DAY_COVER_DEPLOYED_SHA256
  assert.ok(/^\/\/ THE CLOSE SUMMARY AS TEXT \(Prompt 38, Faraz 2026-11-27; v12 - deployed 2026-11-28 15:41:28 UTC by Faraz; edge-functions\/README\.md$/m.test(head) && !/v12 on base v11 - prepared/.test(head), "the close summary's paragraph records v12 as deployed 2026-11-28 15:41:28 UTC (the flip at this source change)");
  // pins moved deliberately 12/7 (gap 6, the next source change): THE DAY COVER paragraph records v13 as deployed (2026-12-05
  // 15:21:30 UTC), as the flip rule said; THE PERIOD'S OWN POOL is the pending v14 on base v13; the source is the PREPARED v14
  // (GAP6_PREPARED_SHA256) - DAY_COVER_DEPLOYED_SHA256 keeps v13's bytes as the record; pin kept deliberately 12/8 (the deploy's
  // record step): the source IS the deployed v14 now (GAP6_DEPLOYED_SHA256), and the header keeps its as-deployed wording
  assert.ok(/^\/\/ THE DAY COVER \(Prompt 43, the second ship - Faraz 2026-12-03; v13 - deployed 2026-12-05 15:21:30 UTC by Faraz; edge-functions\/README\.md$/m.test(head) && /^\/\/ section 3 "2026-12-04 - the day cover in the calendars, the reminder and the digest"\)/m.test(head) && !/v13 on base v12 - prepared/.test(head), "the day cover's paragraph records v13 as deployed 2026-12-05 15:21:30 UTC (the flip at this source change)");
  // pins moved deliberately 12/16 (v15, G3 - the clock changes, the next source change): THE PERIOD'S OWN POOL paragraph records
  // v14 as deployed (2026-12-09 03:18:42 UTC by Faraz), as the flip rule said; THE CLOCK CHANGES is the pending v15 on base v14;
  // the source is the PREPARED v15 (DST_PREPARED_SHA256) - GAP6_DEPLOYED_SHA256 keeps v14's bytes as the record (it read: v14's
  // paragraph pending, the source GAP6_DEPLOYED_SHA256's); kept intent: one pending change, named with its README record, the
  // source pinned byte for byte - pin kept deliberately 12/16 (the deploy's record step): v15 is deployed (2026-12-16 19:51:06
  // UTC), so the header keeps its as-deployed wording and the pin is DST_DEPLOYED_SHA256
  assert.ok(/^\/\/ THE PERIOD'S OWN POOL \(gap 6 of the 2027 project - Faraz 2026-12-07; v14 - deployed 2026-12-09 03:18:42 UTC by Faraz; edge-functions\/README\.md$/m.test(head) && /^\/\/ section 3 "2026-12-07 - the offers mode asks only those whose call dates meet the period"\): /m.test(head) && !/v14 on base v13 - prepared/.test(head), "the period's own pool records v14 as deployed 2026-12-09 03:18:42 UTC (the flip at this source change)");
  assert.ok(/^\/\/ THE CLOCK CHANGES \(Astra's G3, the 12\/15 review - Faraz's go 2026-12-16; v15 on base v14 - prepared, NOT deployed;$/m.test(head) && /^\/\/ edge-functions\/README\.md section 3 "2026-12-16 - the clock changes"\): /m.test(head), "the new paragraph: v15 on base v14 - prepared, NOT deployed, and its README record");
  assert.strictEqual(head.split("prepared, NOT deployed").length - 1, 1, "exactly one pending change in the header");
  assert.notStrictEqual(sha256Of("edge-functions/daily-reminder/index.ts"), CLOSE_TEXT_DEPLOYED_SHA256, "the source is no longer the deployed v12 (it carries the day cover)");
  assert.notStrictEqual(sha256Of("edge-functions/daily-reminder/index.ts"), DAY_COVER_DEPLOYED_SHA256["daily-reminder"], "the source is no longer the deployed v13 (it carries the period's own pool)");
  assert.notStrictEqual(sha256Of("edge-functions/daily-reminder/index.ts"), GAP6_DEPLOYED_SHA256["daily-reminder"], "the source is no longer the deployed v14 (it carries the clock changes)");
  assert.strictEqual(sha256Of("edge-functions/daily-reminder/index.ts"), DST_DEPLOYED_SHA256, "edge-functions/daily-reminder/index.ts is the DEPLOYED v15 (G3, the clock changes - deployed 2026-12-16 19:51:06 UTC; the live copy is these bytes with one escape stored as its character - DST_LIVE_SHA256) - a source change moves this pin and the README record's hash together");
  assert.ok(!/OneSignal push \(send-push/.test(head) && /shift_reminders_push/.test(head) && /VAPID_PUBLIC_KEY,\n\/\/ VAPID_PRIVATE_KEY, VAPID_SUBJECT/.test(head), "the header no longer says push was dropped; it names the switch and the three secrets");
  assert.ok(/^\/\/ Deploy: supabase functions deploy daily-reminder --workdir <linked dir> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api$/m.test(head), "the deploy line");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(drSrc), "the source is ASCII");
});
// the record's deploy block, as prepared and as run on 10/22 (Faraz's PowerShell, one line at a time; the workdir on every supabase line)
const ZR_WD = EFR_WD;
const ZR_DST = "\"$env:USERPROFILE\\projects\\supa-silvis\\supabase\\functions\\daily-reminder\\index.ts\"";
const ZR_BAK_DIR = "\"$env:USERPROFILE\\projects\\supa-silvis\\backup-daily-reminder-v9\"";
const ZR_BAK = "\"$env:USERPROFILE\\projects\\supa-silvis\\backup-daily-reminder-v9\\index.ts\"";
const ZR_SRC = "\"$env:USERPROFILE\\projects\\Silvis-Call-Schedule\\edge-functions\\daily-reminder\\index.ts\"";
const ZR_LIST = "supabase functions list --project-ref bzhsroegtagqhutbnsrp --workdir " + ZR_WD;
const ZR_DOWNLOAD = "supabase functions download daily-reminder --project-ref bzhsroegtagqhutbnsrp --workdir " + ZR_WD + " --use-api";
const ZR_DEPLOY = "supabase functions deploy daily-reminder --project-ref bzhsroegtagqhutbnsrp --workdir " + ZR_WD + " --no-verify-jwt --use-api";
const ZR_HASH = (f) => "(Get-FileHash " + f + " -Algorithm SHA256).Hash.ToLower()";
// the dryRun read-back's LIKE pattern (README step 4: the dryRun's own answer - its first three keys, "dry_run":true) and SQL LIKE
// emulated (% any run, _ any one character; the pattern carries no escape) - the handler checks run it against the real answers
const ZR_DRY_LIKE = "{\"date_tomorrow\":\"%\",\"current_hour\":%,\"dry_run\":true,%";
const zLike = (pat, text) => new RegExp("^" + pat.split("").map((c) => (c === "%" ? "[\\s\\S]*" : c === "_" ? "[\\s\\S]" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("") + "$").test(String(text));
check("revision z (4): edge-functions/README.md - section 3's 'Deploy record - push reminders (revision z)' is DEPLOYED 2026-10-22 23:18:10 UTC by Faraz (v9 -> v10; the observed paragraph - the backup's hash, both hashes of the source, the list after, the 401, the dryRun's push - the first live push not observed yet), sits first among the records, and keeps the plan as prepared: the order (the SQL apply, the client, this deploy LAST, the dryRun), the deploy block line for line (list; back up the live v9 by download + hash; copy the merged source + hash; deploy --no-verify-jwt --use-api; list; remove the uploaded copy; download + hash; the 401), the dryRun through pg_net and the rollback (the backup FIRST, then the SQL); section 1 names daily-reminder beside send-notification for the VAPID secrets; section 5 shows the dryRun's push object; section 7 the rollback; ASCII, no placeholder, no machine path", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### Deploy record - push reminders (revision z)");
  assert.ok(i > 0 && i === s3.indexOf("### Deploy record"), "the record, first among section 3's records");
  const rec0 = s3.slice(i, s3.indexOf("\n### ", i + 10));
  // pin moved deliberately 10/22: the deploy's record step - DEPLOYED 2026-10-22 23:18:10 UTC by Faraz (v9 -> v10); the observed paragraph
  // first, then the plan kept as prepared (the Part A and Prompt 30 layout) - the plan's pins below read the plan alone
  assert.ok(/^### Deploy record - push reminders \(revision z\) - DEPLOYED 2026-10-22 23:18:10 UTC by Faraz \(v9 -> v10\)$/m.test(rec0) && !/PREPARED, NOT deployed/.test(rec0), "the heading says DEPLOYED 2026-10-22 23:18:10 UTC by Faraz (v9 -> v10)");
  const asp = rec0.indexOf("*As prepared (2026-10-20 - Claude Code, from the push follow-ups report's decisions D8-D17;");
  assert.ok(asp > 0, "the plan is kept, marked as prepared");
  const obs = rec0.slice(0, asp), rec = rec0.slice(asp), obsFlat = obs.replace(/\s+/g, " ");
  [
    "**Observed (Faraz, 2026-10-22 - the evening, Central time;", "Supabase CLI 2.120.0; pasted back)", "steps 3 and 4 done, the first live push NOT observed yet.**",
    "the first `functions list` (before) was not pasted",
    "`030a1366e7d31feb6665034687c2bc3c4e142c136b936841a998342cf85df1b6` - the expected v9 hash", "so the backup holds the live v9",
    "`e7a345dab1b6ec2e68db2ed370c439a61a79484cec0078947bc582d2de22e82b` - the repo file's", "its own output was not pasted",
    "`daily-reminder` **v10 ACTIVE (2026-10-22 23:18:10)**",
    "`calendar-sync` v7 (2026-09-25 13:20:14), `office-notifications` v6 (2026-09-24 07:52:16), `send-notification` v12 (2026-10-03 16:37:59) and `east-feed-refresh` v1 (2026-10-20 01:42:59), all ACTIVE",
    "The re-download's hash read `e7a345da...` again", "that it followed the second `Remove-Item` and the download is the order of step 3's block below, not shown in the paste",
    "The POST without a secret -> `401`", "`status_code` 200, created 2026-10-23 00:18:57.97322+00 (19:18 CDT on 10/22 - not a reminder hour, so nobody composed)",
    "NOT observed yet: the first live reminder push", "(17:00 Central by default - so most likely 2026-10-23)", "nobody on call on 10/23 (nor a follower of theirs) has reminder hour 19", "if it did, the source the project serves is byte-identical to the repo file",
    "The source's own header still reads `v10 on base v9 - prepared, NOT deployed`", "that wording flips, with its pin, at the next source change",
  ].forEach((s) => assert.ok(obsFlat.includes(s), "the observed paragraph says: " + s));
  // the dryRun's push as the read printed it, verbatim on a line of its own - and its keys in jsonb's own order (shorter keys first,
  // then bytewise), derived from reminderPushDryRun's object, so the paste agrees with the deployed source
  const PUSH_OBS = "{\"tags\": [\"silvis-reminder-20261023-primary\", \"silvis-reminder-20261023-backup\"], \"error\": null, \"dry_run\": true, \"results\": [], \"composed\": 0, \"followers\": [], \"devices_found\": 0, \"skipped_pref_off\": 0, \"skipped_no_device\": 0}";
  assert.ok(obs.split("\n").indexOf(PUSH_OBS) >= 0, "the dryRun's push, verbatim on a line of its own");
  {
    const lit = (drSrc.match(/function reminderPushDryRun\([^)]*\) \{[\s\S]*?const out = \{ ([^}]*) \};/) || [])[1] || "";
    const keys = lit.split(",").map((p) => p.trim().split(":")[0].trim()).filter(Boolean);
    assert.deepStrictEqual(Object.keys(JSON.parse(PUSH_OBS)), keys.slice().sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)), "the observed push lists reminderPushDryRun's keys in jsonb's order");
  }
  assert.ok(!/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(obs) && !/[A-Za-z]:\\+Users\\/i.test(obs) && !/\$env:USERPROFILE/.test(obs), "no function id (a uuid) and no machine path in the observed paragraph");
  const psAt = rec.indexOf("```powershell\n") + 14, ps = rec.slice(psAt, psAt + rec.slice(psAt).search(/\n[ \t]*```/));
  assert.deepStrictEqual(ps.split("\n").map((l) => l.trim()), [
    ZR_LIST,
    "New-Item -ItemType Directory -Force " + ZR_BAK_DIR + " | Out-Null",
    "Remove-Item " + ZR_DST + " -ErrorAction SilentlyContinue",
    ZR_DOWNLOAD,
    "Copy-Item " + ZR_DST + " " + ZR_BAK + " -Force",
    ZR_HASH(ZR_BAK),
    "Copy-Item " + ZR_SRC + " " + ZR_DST + " -Force",
    ZR_HASH(ZR_DST),
    ZR_DEPLOY,
    ZR_LIST,
    "Remove-Item " + ZR_DST,
    ZR_DOWNLOAD,
    ZR_HASH(ZR_DST),
    "curl.exe -s -o NUL -w \"%{http_code}\" -X POST \"https://bzhsroegtagqhutbnsrp.supabase.co/functions/v1/daily-reminder\"",
  ], "the deploy block, line for line");
  assert.ok(!/<[A-Za-z][A-Za-z -]*>|\$wd\b/.test(ps) && !/[A-Za-z]:\\+Users\\/i.test(rec), "no placeholder, no $wd, no machine path");
  const flat = rec.replace(/\s+/g, " ");
  assert.ok(flat.includes("030a1366e7d31feb6665034687c2bc3c4e142c136b936841a998342cf85df1b6"), "the backup's expected hash (the v9 code, unchanged in the repo since 325b1e1)");
  const order = ["apply-push-followups.sh", "the client", ZR_DEPLOY, "'{\"dryRun\":true}'::jsonb"].map((s) => rec.indexOf(s));
  order.forEach((k, n) => assert.ok(k > 0 && (n === 0 || k > order[n - 1]), "the order: the apply, the client, the deploy LAST, the dryRun (step " + n + ")"));
  assert.ok(/D16/.test(rec) && /within the hour|first push within the hour/.test(flat), "why the deploy is last (D16: the hourly job pushes within the hour)");
  // pin moved deliberately (review 10/20): the read-back singles out the dryRun's OWN answer (its first three keys, "dry_run":true) - the
  // old '{"date_tomorrow"%' matched every live hourly answer too, so a :00 run inside the wait stood in for it; the handler checks below
  // run this exact pattern against the real answers
  assert.ok(flat.includes("select status_code, created, content::jsonb -> 'push' as push from net._http_response where content::text like '" + ZR_DRY_LIKE + "' order by created desc limit 1;"), "the dryRun read-back reads the push part of the dryRun's own row only");
  assert.ok(flat.includes("the hourly job's live answers (`\"dry_run\":false`) never match") && flat.includes("`select status_code, created, left(content::text, 200) from net._http_response order by created desc limit 3;`"), "the bracket says why the filter is the dryRun's own and how to read a no-row / nobody-on-call answer");
  assert.ok(flat.includes("words `docs/ONBOARDING.md`'s phone lines live"), "step 5's record step words ONBOARDING's phone lines live (the day-before reminder on the phone)");
  // pins moved deliberately 10/22 (revision z's record step): the database half is applied and recorded (step 1 Done); the client shipped
  // first (step 2 - 2026.10.20b, falling back until the apply)
  // pin moved deliberately 10/22 (the deploy's record step): the plan's intro says prepared and kept as the plan - steps 3 and 4 Done
  // (v10 at 23:18:10 UTC; the dryRun 200), step 5 Done with the first live push NOT observed yet; was "nothing is deployed or set"
  assert.ok(flat.includes("*As prepared (2026-10-20 - Claude Code, from the push follow-ups report's decisions D8-D17; Faraz's go \"finish the backlog\"; kept as the plan, each step with its Done or NOT observed note):*") && !flat.includes("nothing is deployed or set") && !flat.includes("Nothing is deployed, applied or set"), "the plan's intro: kept as prepared, each step with its Done or NOT observed note");
  assert.ok(flat.includes("Done: 2026-10-22 - v10 at 23:18:10 UTC, the backup `030a1366...`, the upload and the re-download both `e7a345da...` (the repo file's; the re-download's order as listed here, not shown in the paste), `401`") && flat.includes("Done: 2026-10-23 00:18:57Z (19:18 CDT on 10/22) - `200`, `push` with the two tags of 10/23 and `error` null") && flat.includes("the first live push NOT observed yet (above)."), "steps 3, 4 and 5 carry their Done notes (the first live push NOT observed yet)");
  assert.ok(flat.includes("Done: applied 2026-10-22 04:33:15Z (log `apply-push-followups-20261022T043032Z.log`, `APPLIED AND VERIFIED`, after a `--dry-run` at 04:27Z that applied nothing) and recorded (`docs/SCHEMA-REVIEW.md` \"2026-10-20 - phone push follow-ups (revision z)\") - the function and the column exist since, every existing prefs row reads on (2 of 2), probe AFTER 46 / 46, leftover 0, the Prompt 30 probe's 51 cases the same before and after."), "step 1: Done - applied 2026-10-22 04:33:15Z, the log by its file name, recorded");
  assert.ok(flat.includes("2. The client - shipped first: live since 2026.10.20b (built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date), about 25 hours before the apply, and it fell back until the apply") && readme.replace(/\s+/g, " ").includes("as run, the client shipped first (2026.10.20b, built 2026-10-21 03:29:56Z - 10/20 in Central time, the version's date; falling back until the apply), the apply followed at 2026-10-22 04:33:15Z,") && !/2\. Then the client, on Faraz's go/.test(rec), "step 2: the client shipped first (2026.10.20b) and fell back until the apply - never 'Then the client, on Faraz's go'");
  // the dryRun read-back prints content::jsonb -> 'push': jsonb orders an object's keys by length, then bytewise - so the README states
  // the keys the way that read prints them, derived here from reminderPushDryRun's own object; one tag per role on call tomorrow
  {
    const lit = (drSrc.match(/function reminderPushDryRun\([^)]*\) \{[\s\S]*?const out = \{ ([^}]*) \};/) || [])[1] || "";
    const keys = lit.split(",").map((p) => p.trim().split(":")[0].trim()).filter(Boolean);
    assert.deepStrictEqual(keys.slice().sort(), ["composed", "devices_found", "dry_run", "error", "followers", "results", "skipped_no_device", "skipped_pref_off", "tags"], "the dryRun push object's keys (reminderPushDryRun)");
    const jsonbOrder = keys.slice().sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
    assert.deepStrictEqual(jsonbOrder.slice(0, 3), ["tags", "error", "dry_run"], "jsonb prints tags, error, dry_run first");
    assert.ok(flat.includes("[`200` and `push` `{\"tags\": [\"silvis-reminder-<yyyymmdd>-primary\", \"silvis-reminder-<yyyymmdd>-backup\"], \"error\": null, \"dry_run\": true, ...}` - jsonb's own key order (shorter keys first, so `tags` and `error` print before `dry_run`), one tag per role on call tomorrow (`<yyyymmdd>` = the answer's `date_tomorrow` without its dashes; primary first; a day with one role filled has that role's tag alone)") && flat.includes("`\"error\": \"push not configured\"` (and no `tags`)") && !flat.includes("{\"dry_run\": true, ..., \"error\": null, ...}` with the two tags"), "step 4's bracket states the push object as the jsonb read prints it - tags, error, dry_run - one tag per role, and no tags when push is not configured");
    // pin moved deliberately 12/4 (Prompt 43, the second ship): the on-call list is reminderOnCall's (the '@reminderWords' block) -
    // the primary first, then the day cover when tomorrow has one, then the backup; one tag each
    // pin moved deliberately 12/4 evening (the swap, Prompt 44): the backup's entry is skipped on a swap day - he is the cover's entry
    // (it read "if (r.backup_id) out.push(..." before)
    assert.ok(drSrc.includes("if (r.primary_id) out.push({ person_id: String(r.primary_id), role: \"primary\"") && drSrc.includes("if (r.backup_id && !swap) out.push({ person_id: String(r.backup_id), role: \"backup\"") && drSrc.includes("out.tags.push(e.tag);") && drSrc.includes("pushOut = { ...pushEmpty(PUSH_NOT_CONFIGURED), ...(dryRun ? { dry_run: true } : {}) };"), "one entry per role on call, primary first, one tag each; push not configured carries pushEmpty's keys (no tags)");
  }
  assert.ok(/Rollback/.test(rec) && flat.indexOf("redeploy the backed-up v9 FIRST") > 0 && flat.indexOf("redeploy the backed-up v9 FIRST") < flat.indexOf("then the SQL rollback"), "the rollback: the backup first, then the SQL (a missing key reads as on)");
  assert.ok(/tell the group/i.test(flat) && /D10/.test(rec), "D10's consequence: tell the group before the deploy");
  const s1 = readme.slice(readme.indexOf("## 1."), readme.indexOf("## 2."));
  ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"].forEach((k) => { const row = s1.split("\n").find((l) => l.startsWith("| `" + k + "` |")) || ""; assert.ok(/send-notification[^|]*daily-reminder/.test(row), k + "'s row names daily-reminder too: " + row.slice(0, 120)); });
  const dr = readme.slice(readme.indexOf("### daily-reminder"), readme.indexOf("### east-feed-refresh"));
  assert.ok(dr.includes("\"push\":{\"dry_run\":true,\"composed\":") && /revision z/.test(dr), "section 5: the dryRun's push object");
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(/daily-reminder/.test(s7) && /revision z/.test(s7) && s7.indexOf("backup-daily-reminder-v9") > 0, "section 7: the rollback of revision z's deploy");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(readme), "the README stays ASCII");
});

/* =====================================================================
   2026-10-26 - the platform's token race (fix/rest-retry). The five functions' SUPABASE_SERVICE_ROLE_KEY is an sb_secret_ key,
   which the gateway turns into a short-lived JWT on every call; on 10/26 about one call in a hundred came back 401 PGRST303
   "JWT issued at future" while its twin, sent the same instant with the same key, passed (edge_logs) - the 11:00 UTC weekly digest
   (502, nothing sent, the baseline kept) and three hourly reminder runs failed on it. Each function's rest() now sends through the
   plain-JS '@restRetry' mirror block: a 401 whose body names PGRST303 goes again after 1 s, then 3 s (PostgREST refuses such a call
   before it runs anything, so a write is as safe to resend as a read); every other answer comes back at once, as before, and rest()
   still throws on every non-2xx. Here: the five copies byte-identical, the block run on its own, then each function's real rest()
   (types stripped) run end to end against a fake fetch, and the pins that no PostgREST call of this project bypasses rest().
   ===================================================================== */
const RETRY_FNS = { "calendar-sync": csSrc, "daily-reminder": drSrc, "east-feed-refresh": erSrc, "office-notifications": onSrc, "send-notification": snSrc };
const PGRST303_BODY = '{"code":"PGRST303","details":null,"hint":null,"message":"JWT issued at future"}';
const PGRST301_BODY = '{"code":"PGRST301","details":null,"hint":null,"message":"No suitable key or wrong key type"}';
let RETRY_BLOCK = null;
check("10/26 retry: all five functions carry an identical plain-JS '@restRetry' mirror block - REST_RETRY_DELAYS_MS [1000, 3000], restSleep, restFetchWithRetry - above their rest()", () => {
  const blocks = Object.entries(RETRY_FNS).map(([n, s]) => [n, blockOf(s, n, "restRetry")]);
  blocks.forEach(([n, b]) => plainJs(b, n));
  identical(blocks, "restRetry");
  const api = new Function(blocks[0][1] + "\nreturn { REST_RETRY_DELAYS_MS, restSleep, restFetchWithRetry };")();
  assert.deepStrictEqual(api.REST_RETRY_DELAYS_MS, [1000, 3000], "two retries: 1 s, then 3 s (at most 4 s added, only on PGRST303)");
  assert.strictEqual(typeof api.restFetchWithRetry, "function");
  assert.strictEqual(typeof api.restSleep, "function");
  Object.entries(RETRY_FNS).forEach(([n, s]) => {
    assert.ok(s.indexOf("// @restRetry-mirror-end") < s.indexOf("\nasync function rest("), n + ": the block sits above rest()");
  });
  RETRY_BLOCK = blocks[0][1];
});
// a fake send: answers the queued responses in order (an Error entry rejects), counts its calls
const retryRig = (queue) => {
  const rig = { calls: 0, waits: [], warns: [] };
  rig.send = async () => { const r = queue[rig.calls++]; if (r instanceof Error) throw r; if (!r) throw new Error("the fake send ran dry"); return r; };
  rig.wait = async (ms) => { rig.waits.push(ms); };
  return rig;
};
const loadRetry = (warns) => new Function("console", RETRY_BLOCK + "\nreturn restFetchWithRetry;")({ warn: (m) => warns.push(String(m)), log: () => {}, error: () => {} });
const resp = (status, body, headers) => new Response(body, { status, statusText: status === 401 ? "Unauthorized" : "", headers: headers || { "content-type": "application/json; charset=utf-8" } });
acheck("10/26 retry (the block on its own): 200 -> returned as is, one call, no wait; 401 PGRST303 then 200 -> two calls, one 1 s wait, the 200 returned, one '[rest] <label>' warn line (no key, no address); three PGRST303 -> three calls, waits 1 s and 3 s, the last 401 returned UNREAD (its body still names PGRST303); two PGRST303 then a 201 -> the 201", async () => {
  if (!RETRY_BLOCK) throw new Error("the retry block did not load");
  let rig = retryRig([resp(200, "[]")]); let warns = []; let r = await loadRetry(warns)(rig.send, "schedule_days", rig.wait);
  assert.strictEqual(r.status, 200); assert.strictEqual(rig.calls, 1); assert.deepStrictEqual(rig.waits, []); assert.deepStrictEqual(warns, []);
  assert.strictEqual(r.bodyUsed, false, "a 2xx comes back unread");
  const ok2 = resp(200, '[{"id":"main"}]');
  rig = retryRig([resp(401, PGRST303_BODY), ok2]); warns = []; r = await loadRetry(warns)(rig.send, "call_schedule_data", rig.wait);
  assert.strictEqual(r, ok2, "the second answer itself"); assert.strictEqual(rig.calls, 2); assert.deepStrictEqual(rig.waits, [1000]);
  assert.deepStrictEqual(warns, ["[rest] call_schedule_data: HTTP 401 PGRST303 (attempt 1 of 3) - again in 1000 ms"]);
  rig = retryRig([resp(401, PGRST303_BODY), resp(401, PGRST303_BODY), resp(401, PGRST303_BODY)]); warns = []; r = await loadRetry(warns)(rig.send, "schedule_days", rig.wait);
  assert.strictEqual(r.status, 401); assert.strictEqual(rig.calls, 3, "three calls, never a fourth"); assert.deepStrictEqual(rig.waits, [1000, 3000]);
  assert.strictEqual(r.bodyUsed, false, "the last 401 comes back unread");
  assert.ok((await r.text()).indexOf("JWT issued at future") >= 0, "its body still names the reason (rest()'s error line quotes it)");
  assert.deepStrictEqual(warns, ["[rest] schedule_days: HTTP 401 PGRST303 (attempt 1 of 3) - again in 1000 ms", "[rest] schedule_days: HTTP 401 PGRST303 (attempt 2 of 3) - again in 3000 ms"]);
  const created = resp(201, "");
  rig = retryRig([resp(401, PGRST303_BODY), resp(401, PGRST303_BODY), created]); r = await loadRetry([])(rig.send, "notifications", rig.wait);
  assert.strictEqual(r, created); assert.strictEqual(rig.calls, 3); assert.deepStrictEqual(rig.waits, [1000, 3000]);
});
acheck("10/26 retry (the block on its own): never resent - another 401 (PGRST301, an empty body) comes back as an unread copy with its status, status text, headers and body; a 403 / 404 / 409 / 500 / 503 comes back as the same object, unread; a network error rejects at once; a network error on the resend rejects too (one wait, no third try)", async () => {
  if (!RETRY_BLOCK) throw new Error("the retry block did not load");
  let rig = retryRig([resp(401, PGRST301_BODY)]); let warns = []; let r = await loadRetry(warns)(rig.send, "schedule_days", rig.wait);
  assert.strictEqual(rig.calls, 1); assert.deepStrictEqual(rig.waits, []); assert.deepStrictEqual(warns, []);
  assert.strictEqual(r.status, 401); assert.strictEqual(r.statusText, "Unauthorized"); assert.strictEqual(r.ok, false); assert.strictEqual(r.bodyUsed, false);
  assert.strictEqual(r.headers.get("content-type"), "application/json; charset=utf-8");
  assert.strictEqual(await r.text(), PGRST301_BODY, "the body intact");
  rig = retryRig([resp(401, "")]); r = await loadRetry([])(rig.send, "x", rig.wait);
  assert.strictEqual(rig.calls, 1); assert.strictEqual(r.status, 401); assert.strictEqual(await r.text(), "");
  for (const st of [403, 404, 409, 500, 503]) {
    const orig = resp(st, PGRST303_BODY);
    rig = retryRig([orig]); r = await loadRetry([])(rig.send, "x", rig.wait);
    assert.strictEqual(r, orig, st + ": the same object"); assert.strictEqual(rig.calls, 1, st + ": one call"); assert.deepStrictEqual(rig.waits, []);
    assert.strictEqual(orig.bodyUsed, false, st + ": unread - a PGRST303 body under another status is not retried");
  }
  const boom = new TypeError("error sending request: connection reset");
  rig = retryRig([boom]);
  await assert.rejects(loadRetry([])(rig.send, "x", rig.wait), (e) => e === boom);
  assert.strictEqual(rig.calls, 1); assert.deepStrictEqual(rig.waits, []);
  rig = retryRig([resp(401, PGRST303_BODY), boom]);
  await assert.rejects(loadRetry([])(rig.send, "x", rig.wait), (e) => e === boom);
  assert.strictEqual(rig.calls, 2); assert.deepStrictEqual(rig.waits, [1000]);
});
acheck("10/26 retry: restSleep waits through setTimeout for the given ms (a fake setTimeout records 1000)", async () => {
  if (!RETRY_BLOCK) throw new Error("the retry block did not load");
  const seen = [];
  const sleep = new Function("setTimeout", RETRY_BLOCK + "\nreturn restSleep;")((fn, ms) => { seen.push(ms); fn(); });
  await sleep(1000);
  assert.deepStrictEqual(seen, [1000]);
});
// Each function's own rest(), its TypeScript stripped (two known spots, each asserted), run with the block, a fake fetch and a fake
// setTimeout that records the waits. Proves the wrap in every copy: the call is rebuilt on each attempt (same URL, method, body,
// headers with the key; a fresh timeout signal in east-feed-refresh), the retry is invisible on success, and a non-2xx still throws.
const restJsOf = (src, n) => {
  const a = src.indexOf("\nasync function rest(path: string, init: RequestInit = {}): Promise<any> {\n");
  assert.ok(a >= 0 && src.indexOf("\nasync function rest(", a + 1) < 0, n + ": one rest(), with the known signature");
  const b = src.indexOf("\n}\n", a);
  let js = src.slice(a + 1, b + 2);
  const sig = "async function rest(path: string, init: RequestInit = {}): Promise<any> {", hdr = "...((init.headers as Record<string, string>) || {}),";
  assert.strictEqual(js.split(sig).length - 1, 1, n + ": the signature to strip");
  assert.strictEqual(js.split(hdr).length - 1, 1, n + ": the headers cast to strip");
  js = js.replace(sig, "async function rest(path, init = {}) {").replace(hdr, "...((init.headers) || {}),");
  assert.ok(js.includes("const res = await restFetchWithRetry(() => fetch(`${SUPABASE_URL}/rest/v1/${path}`, {"), n + ": rest() sends its fetch through restFetchWithRetry, a closure that builds the call anew on each attempt");
  assert.ok(js.includes("}), path.split(\"?\")[0], restSleep);"), n + ": labelled with the table (no query string), waiting through restSleep");
  assert.ok(/\n  if \(!res\.ok\) \{\n    const text = await res\.text\(\)\.catch\(\(\) => ""\);\n    throw new HttpError\(res\.status, /.test(js), n + ": a non-2xx still throws (never a silent empty result)");
  return js;
};
class FakeHttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const restRig = (n, queue) => {
  const rig = { calls: [], waits: [], warns: [] };
  const fetchFake = async (url, init) => { rig.calls.push({ url, init }); const r = queue[rig.calls.length - 1]; if (!r) throw new Error("the fake fetch ran dry"); return r; };
  const con = { warn: (m) => rig.warns.push(String(m)), log: () => {}, error: () => {} };
  rig.rest = new Function("fetch", "setTimeout", "console", "HttpError", "SUPABASE_URL", "SERVICE_ROLE_KEY", "DB_KEY", "SILVIS_TIMEOUT_MS",
    RETRY_BLOCK + "\n" + restJsOf(RETRY_FNS[n], n) + "\nreturn rest;")(fetchFake, (fn, ms) => { rig.waits.push(ms); fn(); }, con, FakeHttpError,
    "https://fake-project.example.test", "sb_secret_FAKEKEY", "sb_secret_FAKEKEY", 10000);
  return rig;
};
acheck("10/26 retry, each function's real rest(): a GET that meets one PGRST303 returns the parsed rows (two identical calls, one 1 s wait, the key on both); three PGRST303 throw HttpError 401 naming PGRST303 (three calls, 1 s + 3 s); a PATCH that meets one PGRST303 is resent with the same method, body and headers and returns null on 204; PGRST301 and a 500 throw at once (one call)", async () => {
  if (!RETRY_BLOCK) throw new Error("the retry block did not load");
  for (const n of Object.keys(RETRY_FNS)) {
    let rig = restRig(n, [resp(401, PGRST303_BODY), resp(200, '[{"id":"main","data":{}}]')]);
    const rows = await rig.rest("call_schedule_data?id=eq.main&select=data");
    assert.deepStrictEqual(rows, [{ id: "main", data: {} }], n + ": the rows of the second answer");
    assert.strictEqual(rig.calls.length, 2, n + ": two calls"); assert.deepStrictEqual(rig.waits, [1000], n + ": one 1 s wait");
    rig.calls.forEach((c) => {
      assert.strictEqual(c.url, "https://fake-project.example.test/rest/v1/call_schedule_data?id=eq.main&select=data", n + ": the same URL each time");
      assert.strictEqual(c.init.headers.apikey, "sb_secret_FAKEKEY", n + ": the key on each attempt"); assert.strictEqual(c.init.headers.Authorization, "Bearer sb_secret_FAKEKEY", n + ": and as the bearer");
    });
    assert.notStrictEqual(rig.calls[0].init, rig.calls[1].init, n + ": the call is built anew for the resend");
    if (n === "east-feed-refresh") assert.ok(rig.calls[0].init.signal && rig.calls[1].init.signal && rig.calls[0].init.signal !== rig.calls[1].init.signal, n + ": a fresh timeout signal on each attempt");
    assert.deepStrictEqual(rig.warns, ["[rest] call_schedule_data: HTTP 401 PGRST303 (attempt 1 of 3) - again in 1000 ms"], n + ": one warn line, the table only");
    rig = restRig(n, [resp(401, PGRST303_BODY), resp(401, PGRST303_BODY), resp(401, PGRST303_BODY)]);
    await assert.rejects(rig.rest("schedule_days?select=day"), (e) => e instanceof FakeHttpError && e.status === 401 && /HTTP 401/.test(e.message) && /PGRST303/.test(e.message) && /JWT issued at future/.test(e.message), n + ": three PGRST303 -> HttpError 401 naming the reason");
    assert.strictEqual(rig.calls.length, 3, n + ": three calls"); assert.deepStrictEqual(rig.waits, [1000, 3000], n + ": 1 s, then 3 s");
    rig = restRig(n, [resp(401, PGRST303_BODY), resp(204, null)]);
    const body = JSON.stringify({ last_digest_at: "2026-10-26T11:00:00.000Z" });
    const out = await rig.rest("office_notification_state?id=eq.digest_snapshot", { method: "PATCH", body, headers: { Prefer: "return=minimal" } });
    assert.strictEqual(out, null, n + ": 204 -> null");
    assert.strictEqual(rig.calls.length, 2, n + ": the write resent once");
    rig.calls.forEach((c) => {
      assert.strictEqual(c.init.method, "PATCH", n + ": PATCH each time"); assert.strictEqual(c.init.body, body, n + ": the same body each time");
      assert.strictEqual(c.init.headers.Prefer, "return=minimal", n + ": the caller's headers kept"); assert.strictEqual(c.init.headers["Content-Type"], "application/json", n + ": the JSON content type kept");
    });
    for (const [st, b] of [[401, PGRST301_BODY], [500, '{"message":"boom"}']]) {
      rig = restRig(n, [resp(st, b)]);
      await assert.rejects(rig.rest("time_off?select=*"), (e) => e instanceof FakeHttpError && e.status === st && e.message.indexOf(b.slice(0, 40)) >= 0, n + ": " + st + " throws with its body");
      assert.strictEqual(rig.calls.length, 1, n + ": " + st + " - one call"); assert.deepStrictEqual(rig.waits, [], n + ": " + st + " - no wait");
    }
  }
});
check("10/26 retry: no PostgREST call of this project bypasses rest() - each function names `${SUPABASE_URL}/rest/v1/` exactly once (inside rest()); the other project's reads (EAST_PROJECT_URL, a public anon key) and the GoTrue / Resend / push calls are not PostgREST calls of this project and stay as they were", () => {
  Object.entries(RETRY_FNS).forEach(([n, s]) => {
    assert.strictEqual(s.split("${SUPABASE_URL}/rest/v1/").length - 1, 1, n + ": one `${SUPABASE_URL}/rest/v1/` - rest()'s");
    const a = s.indexOf("\nasync function rest("), b = s.indexOf("\n}\n", a);
    const at = s.indexOf("${SUPABASE_URL}/rest/v1/");
    assert.ok(at > a && at < b, n + ": and it is inside rest()");
    assert.strictEqual(s.split("restFetchWithRetry(").length - 1, 2, n + ": restFetchWithRetry defined once, called once (by rest())");
  });
});
check("10/26 retry (pins kept deliberately 10/27; flipped for east-feed-refresh 11/11, daily-reminder 11/27, office-notifications 11/28 and calendar-sync 12/4): the one untouched function (send-notification v13 on v12 - deployed 2026-10-27 03:30 UTC) keeps the as-deployed 'prepared, NOT deployed' wording and is the deployed file RETRY_DEPLOYED_SHA256 pins (raw bytes); calendar-sync, east-feed-refresh, daily-reminder and office-notifications (FLIPPED) record the retry as deployed and are their next version (NEXT: east-feed-refresh's deployed v4; calendar-sync's prepared v9, daily-reminder's prepared v13 and office-notifications' prepared v9 - the day cover)", () => {
  const V = { "calendar-sync": [8, 7], "daily-reminder": [11, 10], "east-feed-refresh": [2, 1], "office-notifications": [7, 6], "send-notification": [13, 12] };
  // pin moved deliberately 11/11 (Prompt 34): east-feed-refresh met its next source change (the East week lists, v3 prepared), so
  // ITS header flipped to the deployed wording and its source was the prepared v3; the other four were untouched - still their
  // deployed bytes, still the as-deployed wording; pin kept deliberately 11/30 (the deploy's record step): that v3 is deployed
  // (2026-11-30 18:43:25 UTC) - EAST_LISTS_DEPLOYED_SHA256
  // pin moved deliberately 11/27 (Prompt 38): daily-reminder met its next source change too (the close summary as text, v12
  // prepared) - its header flipped the same way and its source was the prepared v12; pin kept deliberately 11/28 (the deploy's
  // record step): that v12 is deployed (2026-11-28 15:41:28 UTC) - CLOSE_TEXT_DEPLOYED_SHA256
  // pin moved deliberately 11/28 (the body fails closed): office-notifications met its next source change too (v8 prepared) - its
  // header flipped the same way (v7 deployed 2026-10-27 03:30:15 UTC, the deploy's third) and its source was the prepared v8; pin
  // kept deliberately 11/28 (the deploy's record step): that v8 is deployed (2026-11-28 17:54:16 UTC) - OFFICE_BODY_DEPLOYED_SHA256
  // pins moved deliberately 12/4 (Prompt 43, the second ship - the day cover): calendar-sync met its next source change (v9
  // prepared), so ITS header flipped the same way (v8 deployed 2026-10-27 03:30:11 UTC, the deploy's first) and its source is the
  // prepared v9; daily-reminder and office-notifications changed again - each is its prepared day-cover version now (v13, v9),
  // while CLOSE_TEXT_DEPLOYED_SHA256 / OFFICE_BODY_DEPLOYED_SHA256 keep the deployed v12 / v8 as the record. send-notification is
  // the one function still untouched since the retry; pin kept deliberately 12/5 (the deploy's record step): the three day-cover
  // versions are deployed (2026-12-05: calendar-sync v9 15:21:25, office-notifications v9 15:21:27, daily-reminder v13 15:21:30 UTC)
  // - DAY_COVER_DEPLOYED_SHA256
  const FLIPPED = { "calendar-sync": "TOKEN RACE RETRY (2026-10-26; v8 - deployed 2026-10-27 03:30:11 UTC by Faraz;", "east-feed-refresh": "TOKEN RACE RETRY (2026-10-26; v2 - deployed 2026-10-27 03:30:13 UTC by Faraz;", "daily-reminder": "TOKEN RACE RETRY (2026-10-26; v11 - deployed 2026-10-27 03:30:19 UTC by Faraz;", "office-notifications": "TOKEN RACE RETRY (2026-10-26; v7 - deployed 2026-10-27 03:30:15 UTC by Faraz;" };
  // pin moved deliberately 12/16 (A9, the gap weeks): east-feed-refresh changed again - its next version is the prepared v4
  // (GAP_WEEKS_PREPARED_SHA256; it read EAST_LISTS_DEPLOYED_SHA256, the deployed v3 - kept as the record); kept intent: each
  // flipped function is byte for byte its newest version, deployed or prepared; pin kept deliberately 12/16 (the deploy's record
  // step): that v4 is deployed (2026-12-16 16:58:42 UTC) - GAP_WEEKS_DEPLOYED_SHA256
  // pin moved deliberately 12/16 (office-notifications v10, what the office was told): its next version is the prepared v10
  // (OFFICE_TOLD_PREPARED_SHA256; it read DAY_COVER_DEPLOYED_SHA256's, the deployed v9 - kept as the record); pin kept deliberately
  // 12/16 (the deploy's record step): that v10 is deployed (2026-12-16 18:29:50 UTC) - OFFICE_TOLD_DEPLOYED_SHA256
  // pin moved deliberately 12/16 (daily-reminder v15, G3 - the clock changes): its next version is the prepared v15
  // (DST_PREPARED_SHA256; it read GAP6_DEPLOYED_SHA256's, the deployed v14 - kept as the record); pin kept deliberately 12/16 (the
  // deploy's record step): that v15 is deployed (2026-12-16 19:51:06 UTC) - DST_DEPLOYED_SHA256
  const NEXT = { "calendar-sync": DAY_COVER_DEPLOYED_SHA256["calendar-sync"], "east-feed-refresh": GAP_WEEKS_DEPLOYED_SHA256, "daily-reminder": DST_DEPLOYED_SHA256, "office-notifications": OFFICE_TOLD_DEPLOYED_SHA256 }; // pin moved deliberately 12/7 (gap 6): daily-reminder's next version is the prepared v14; pin kept deliberately 12/8 (the deploy's record step): v14 is deployed - GAP6_DEPLOYED_SHA256
  Object.entries(RETRY_FNS).forEach(([n, s]) => {
    const head = s.slice(0, s.indexOf("\nimport "));
    const [v, base] = V[n];
    const pending = "TOKEN RACE RETRY (2026-10-26; v" + v + " on base v" + base + " - prepared, NOT deployed;";
    assert.ok(/PGRST303/.test(head) && /1 s, then 3 s/.test(head.replace(/\n\/\/\s*/g, " ")), n + ": the header says what the retry does");
    if (FLIPPED[n]) {
      assert.strictEqual(head.split(FLIPPED[n]).length - 1, 1, n + ": the header records the retry (v" + v + ") as deployed - once");
      assert.strictEqual(head.split(pending).length - 1, 0, n + ": the as-deployed 'prepared, NOT deployed' wording for the retry is gone (the flip)");
      assert.strictEqual(sha256Of("edge-functions/" + n + "/index.ts"), NEXT[n], n + ": the source is its next version (east-feed-refresh v4, the gap weeks - deployed 2026-12-16 16:58:42 UTC (v3, the East week lists, deployed 2026-11-30 18:43:25 UTC); calendar-sync v9, the day cover - deployed 2026-12-05; office-notifications v10, what the office was told - deployed 2026-12-16 18:29:50 UTC (v9, the day cover, deployed 2026-12-05); daily-reminder v15, the clock changes - deployed 2026-12-16 19:51:06 UTC (v14, the period's own pool, deployed 2026-12-09 03:18:42 UTC)) - RETRY_DEPLOYED_SHA256 keeps the retry's deployed bytes as the record");
      return;
    }
    assert.strictEqual(head.split(pending).length - 1, 1, n + ": the header names v" + v + " on base v" + base + ", prepared, NOT deployed - once");
    assert.strictEqual(sha256Of("edge-functions/" + n + "/index.ts"), RETRY_DEPLOYED_SHA256[n], n + ": the source is the deployed v" + v + " (2026-10-27 03:30 UTC - the staged file and the re-download) - it must stay byte-identical until the next deploy; a source change flips the header wording and moves this pin with a new deploy and record");
  });
});
check("10/26 retry: the README carries the deploy record - section 3's '2026-10-26 - the PGRST303 retry' (Status DEPLOYED 2026-10-27 03:30:11-03:30:19 UTC by Faraz, the five versions; the observed paragraph - the log's hashes, the lists before and after, the live checks, the flip rule; then the first day on the new code - the 10:30 East refresh, the 13:00 offers run, the first resends, the pg_net timeout seen - and what is still not observed), the east-feed-refresh row's v2 and its first run, section 4's 5 s, and section 7's rollback (the five backups)", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const iR = s3.indexOf("### 2026-10-26 - the PGRST303 retry"), jR = s3.indexOf("\n### ", iR + 10);
  const rec = s3.slice(iR, jR < 0 ? undefined : jR);
  assert.ok(iR > 0, "section 3 has the subsection");
  const flat = rec.replace(/\s+/g, " ");
  ["calendar-sync", "daily-reminder", "east-feed-refresh", "office-notifications", "send-notification"].forEach((f) => assert.ok(flat.indexOf(f) > 0, "the record names " + f));
  assert.ok(flat.includes("JWT issued at future") && flat.includes("PGRST303") && flat.includes("deploy-rest-retry.sh"), "the record names the error and the deploy script");
  // the record step (10/27): DEPLOYED, the versions, the observed paragraph from the log
  assert.ok(flat.includes("*Status: DEPLOYED 2026-10-27 03:30:11-03:30:19 UTC by Faraz (`deploy-rest-retry.sh`, log `deploy-rest-retry-20261027T032936Z.log`, DEPLOYED AND VERIFIED): `calendar-sync` v7 -> v8, `east-feed-refresh` v1 -> v2, `office-notifications` v6 -> v7, `send-notification` v12 -> v13, `daily-reminder` v10 -> v11.") && !/Status: NOT deployed/.test(flat), "the Status line says DEPLOYED with the five versions");
  const ob = flat.slice(flat.indexOf("**Observed** (deploy, 2026-10-27"));
  assert.ok(flat.indexOf("**Observed** (deploy, 2026-10-27") > 0, "the observed paragraph");
  Object.entries(RETRY_DEPLOYED_SHA256).forEach(([n, h]) => assert.ok(ob.indexOf("`" + n + "` `" + h.slice(0, 12) + "...`") > 0, "the observed paragraph quotes " + n + "'s staged hash " + h.slice(0, 12)));
  assert.ok(ob.includes("each main `57dd93d`'s file (`f88f9289...`, `ff717c93...`, `9b806cef...`, `ab7a6a70...`, `e7a345da...`)") && ob.includes("and each re-download the staged file"), "the backups in the deploy order, each 57dd93d's; each re-download the staged file");
  {
    // the deploy paragraph: the 04:00 run and calendar-sync's step 7 GET; what it did not see is in the first day's paragraphs
    const iD = ob.indexOf("**Observed** (the first day on the new code, 2026-10-27");
    assert.ok(iD > 0, "the first day's observed paragraph follows the deploy's");
    const seen = ob.slice(0, iD), day = ob.slice(iD);
    assert.ok(seen.includes("`daily-reminder` v11's hourly run at 04:00 UTC") && seen.includes("`net._http_response` id 905") && seen.includes("no `[rest]` line, nothing resent") && seen.includes("`calendar-sync` v8's live reading is step 7's GET"), "observed: the 04:00 run (id 905, no resend) and calendar-sync's step 7 GET");
    assert.ok(seen.includes("the script compares CRLF-normalised hashes") && seen.includes("byte-identical to the repo files - `cmp`"), "the re-download compare says how it was checked");
    assert.ok(seen.includes("The other scheduled runs and a resend in the wild were not observed at the deploy - the next paragraphs have what was read since.") && !seen.includes("Not observed yet"), "the deploy paragraph names nothing as still not observed - the first day's paragraphs do");
    // the first day (10/27, read-only): the 10:30 East refresh, the 13:00 offers run, the three resends, every call 200
    [
      "read-only by Claude Code at 16:17-17:30 UTC",
      "`east-feed-refresh` v2's first scheduled run (`silvis-east-feed-daily`, 2026-10-27 10:30 UTC) answered 200 (`net._http_response` id 912: `ok` true, `errors` [], `source` `cron`",
      "`east.refresh` audit row from `cron` (10:30:05Z, `ok` true) - no `[rest]` line.",
      "`daily-reminder` v11's first `offers` run (`silvis-offers-daily`, 2026-10-27 13:00 UTC) answered 200 (`net._http_response` id 916: `mode` `offers`",
      "reminders due 2026-11-09 and 2026-11-20 - `sent` 0) - no `[rest]` line.",
      "The first resends in the wild: three, all in `daily-reminder` v11's hourly runs - 09:00 UTC (`call_schedule_data`), 10:00 UTC (`schedule_days`) and 11:00 UTC (`call_schedule_data`)",
      "one resend was enough each time - no `attempt 2 of 3` line and no `failed:` line in any function's log",
      "`daily-reminder` v10 answered 502 three times in 26 calls - 03:00, 04:00 and 10:00 UTC",
      "Every function invocation from 03:31 to 16:40 UTC answered 200 - the three refused reads were inside runs that answered 200",
      "`calendar-sync` v8 65;",
    ].forEach((s) => assert.ok(day.includes(s), "the first day: " + s));
    // the pg_net timeout, seen on a run with no resend: the 5 s default, the four jobs that keep it, the 14:00 run timed out with its work done
    [
      "The pg_net timeout, seen (on a run with no resend): pg_net's default timeout is 5 s (`Timeout of 5000 ms reached`), and four of the five jobs keep it (`silvis-daily-reminder-hourly`, `silvis-offers-daily`, `silvis-office-digest-weekly` and `silvis-open-shifts-weekly` - only `silvis-east-feed-daily` sets `timeout_milliseconds`, 60000)",
      "id 917's `error_msg` reads 5001 ms in all, DNS 198, TCP/SSL handshake 58, request/response 4745",
      "`net._http_response` (id 917) as `timed_out` with no content, while the function finished its run (its `done`, followers and push lines) and answered 200",
      "The 10:00 UTC run took 7002 ms (its resend's wait was 1 s of that) - past the 5 s, so its pg_net answer most likely timed out too (not read: its `net._http_response` row had expired before it was read - `pg_net.ttl` is 6 hours)",
      "a long run's outcome is read from the function logs, not from `net._http_response`",
    ].forEach((s) => assert.ok(day.includes(s), "the timeout reading: " + s));
    // what is still not observed - and the readings taken on the first day are not in it
    const nA = day.indexOf("Not observed yet: `daily-reminder` v11's first `open-shifts` run"), nB = day.indexOf("`attempt 2 of 3` line).", nA);
    assert.ok(nA > 0 && nB > nA, "the not-observed sentence");
    const not = day.slice(nA, nB);
    ["first `open-shifts` run (`silvis-open-shifts-weekly`, Monday 2026-11-02 12:00 UTC)", "`office-notifications` v7's first scheduled digest (Monday 2026-11-02 11:00 UTC)", "`send-notification` v13's first real send", "a resend refused again"].forEach((s) => assert.ok(not.includes(s), "not observed yet: " + s));
    // keyed on the readings taken on 10/27, so a later reading of the same functions (e.g. the first offers run that sends) can still be listed
    ["`east-feed-refresh` v2's first scheduled run", "first `offers` run (`silvis-offers-daily`, 2026-10-27", "2026-10-27 10:30 UTC", "2026-10-27 13:00 UTC", "resend in the wild"].forEach((s) => assert.ok(!not.includes(s), "no longer in the not-observed sentence: " + s));
    assert.ok(!flat.includes("Not observed yet: a resend in the wild") && !flat.includes("Not observed yet: `east-feed-refresh`"), "the deploy's not-observed lines are gone");
    const ny = [];
    flat.replace(/not observed yet/gi, (m, k) => { ny.push(k); return m; });
    assert.ok(ny.length === 1 && ny[0] === flat.indexOf("Not observed yet: `daily-reminder` v11's first `open-shifts` run"), "'not observed yet' only in the closing sentence, in any case: " + ny.join(", "));
  }
  assert.ok(ob.includes("(v7, v1, v6, v12, v10)") && ob.includes("(v8, v2, v7, v13, v11") && ob.includes("`calendar-sync` GET 200 `BEGIN:VCALENDAR`, the four gated POSTs 401"), "the lists before and after, the live checks");
  assert.ok(ob.includes("The source's own headers still read `prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose") && ob.includes("that wording flips, with its pins, at the next source change"), "the flip rule");
  const efRow = readme.split("\n").find((l) => l.startsWith("| `east-feed-refresh` |")) || "";
  assert.ok(efRow.includes("v2 (the PGRST303 retry, section 3's \"2026-10-26 - the PGRST303 retry\") deployed 2026-10-27 03:30:13 UTC"), "the east-feed-refresh row names v2");
  const s7 = readme.slice(readme.indexOf("## 7."));
  assert.ok(s7.indexOf("deploy-rest-retry.sh") > 0 && /PGRST303/.test(s7), "section 7: the rollback of the retry deploy");
  assert.ok(/v11 - v10 plus the PGRST303 retry/.test(s7.replace(/\s+/g, " ")), "section 7: revision z's rollback says it now takes the retry away too");
  assert.ok(efRow.includes("deployed 2026-10-27 03:30:13 UTC (its first scheduled run 2026-10-27 10:30 UTC, its audit row `ok` `true`)"), "the east-feed-refresh row names v2's first scheduled run");
  const flatAll = readme.replace(/\s+/g, " ");
  assert.ok(flatAll.includes("`timeout_milliseconds` is set because pg_net's default is 5 s (`Timeout of 5000 ms reached` - seen 2026-10-27, section 3's \"2026-10-26 - the PGRST303 retry\")") && !flatAll.includes("pg_net's default is a few seconds"), "section 4 names pg_net's default timeout as seen: 5 s");
  const gateRow = readme.split("\n").find((l) => l.startsWith("| east-feed-refresh | OFF")) || "";
  assert.ok(gateRow.includes("v2 (the PGRST303 retry - the gate unchanged) since 2026-10-27 03:30:13 UTC"), "the gate table's east-feed-refresh row names v2");
  assert.ok(s7.replace(/\s+/g, " ").includes("(the `@restRetry` block and `rest()` sending through it, as in `d318cd9`)"), "section 7: keeping the retry means the block and rest() through it");
  assert.ok(!flat.includes("`attempt 3 of 3` lines show") && flat.includes("never as an `attempt 3 of 3` line"), "no 'attempt 3 of 3' line is promised (the block warns only before a wait)");
});

/* ---- 2026-11-28 (the body fails closed - README section 3, "2026-11-28 - the body fails closed"; office-notifications v8 on
   base v7): the REAL office-notifications handler, types stripped, against a fake Silvis project (PostgREST + GoTrue) and a fake
   Resend. v7 read its body with req.json() and a {} fallback, and a missing or non-string mode as digest, so a body it could not
   parse (a curl.exe -d body from Windows PowerShell 5.1 arrives without its inner quotes), an empty body, [], {}, {"mode":1} or a
   typo of dryRun ran the LIVE digest - a mail to every active office contact and the baseline rewritten (run below against v7's
   reading: ON_V7_LINES put back over v8's, which leaves v7's code line for line plus the unused officeBody). v8 reads the text
   through officeBody: a JSON object with a string mode and that mode's keys only - every other body a 400 before any read or
   send. ---- */
const ON_URL = "https://fake-office.supabase.test";
const ON_KEY = "service-role-key-for-tests";
const ON_NOW = "2026-11-30T11:00:05Z";   // Monday 05:00 CST - the weekly digest's minute (silvis-office-digest-weekly, 0 11 * * 1)
const ON_V7_LINES = "    const body = await req.json().catch(() => ({}));\n    const mode: string = typeof body?.mode === \"string\" ? body.mode : \"digest\";\n";
const ON_V8_LINES = /    \/\/ the body as text, failing closed \(officeBody\)[^\n]*\n[^\n]*\n    const parsed = officeBody\(await req\.text\(\)\.catch\(\(\) => null\)\);\n    if \(parsed\.error\) return json\(400, \{ error: parsed\.error \}\);\n    const body = parsed\.body;\n    const mode: string = body\.mode;\n/;
const ON_GATE_READS = ["GET /auth/v1/user", "GET user_profiles"];
const onJsCache = {};
function onHandlerJs(which) {
  if (onJsCache[which]) return onJsCache[which];
  const { stripTypeScriptTypes } = require("node:module");
  const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
  assert.ok(imp.test(onSrc) && (onSrc.match(/^import /mg) || []).length === 1, "office-notifications: the one import is the std serve");
  let src = onSrc.replace(imp, "");
  if (which === "v7") {
    assert.ok(ON_V8_LINES.test(src), "v8's body lines stand where v7's did (v7's reading puts its own back over them)");
    src = src.replace(ON_V8_LINES, ON_V7_LINES);
  }
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { const t = typeof rest[0] === "string" ? rest[0] : rest[0] && rest[0].type; if (t === "ExperimentalWarning") return; return orig.call(process, w, ...rest); };
  try { onJsCache[which] = stripTypeScriptTypes(src); } finally { process.emitWarning = orig; }
  return onJsCache[which];
}
// today (Central) is Mon 2026-11-30; Tue 12/1's primary moved from Khan to Burchett since the last digest - one change to report
function onWorld(over) {
  const w = Object.assign({
    roster: [["s1", "Khan", "FAK"], ["s2", "Burchett", "MAB"], ["s3", "Acton", "BDA"], ["s4", "Philip", "AFP"], ["s5", "Fierce", "NF"], ["s6", "Sarkar", "SRK"]].map(([id, name, code]) => ({ id, name, code, active: true })),
    days: [{ day: "2026-12-01", primary_id: "s2", backup_id: "s3", external_cover: null }, { day: "2026-12-02", primary_id: "s4", backup_id: "s1", external_cover: null }],
    timeOff: [{ person_id: "s3", start_date: "2026-12-20", end_date: "2026-12-27" }],
    baseline: { v: 2, days: { "2026-12-01": { p: "s1", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null } }, vacations: { s3: [["2026-12-20", "2026-12-27"]] }, vacSource: "time_off", window: { from: "2026-11-23", to: "2027-12-28" }, captured_at: "2026-11-23T11:00:04.000Z" },
    contacts: [{ id: "c1", name: "Office One", email: "office1@example.org" }, { id: "c2", name: "Office Two", email: "office2@example.org" }],
    // a bearer token -> its GoTrue user and that user's user_profiles role
    users: { "jwt-scheduler": { id: "u-sched", email: "scheduler@example.org", role: "scheduler" }, "jwt-viewer": { id: "u-view", email: "viewer@example.org", role: "viewer" } },
  }, over || {});
  w.calls = []; w.mails = []; w.states = []; w.logs = []; w.bodyReads = 0;
  // v10: the row's revision (as PostgREST serves a timestamptz), every provider attempt, the provider's idempotency store, the
  // compare-and-swap filters sent
  if (!w.baselineAt) w.baselineAt = "2026-11-23T11:00:05.123456+00:00";
  w.sends = []; w.idem = {}; w.patches = [];
  return w;
}
function onFetch(w) {
  return async (url, init) => {
    const o = init || {}, u = new URL(String(url)), method = String(o.method || "GET").toUpperCase();
    const hdr = (k) => { const h = o.headers || {}; const key = Object.keys(h).find((x) => x.toLowerCase() === k.toLowerCase()); return key ? h[key] : null; };
    w.calls.push(method + " " + (u.origin === ON_URL ? "" : u.origin + " ") + u.pathname.replace(/^\/rest\/v1\//, ""));
    const out = (x, status) => new Response(x === null ? null : JSON.stringify(x), { status: status || 200, headers: { "Content-Type": "application/json" } });
    if (u.href === ON_URL + "/auth/v1/user") {
      const usr = w.users[String(hdr("Authorization") || "").replace(/^Bearer\s+/i, "")];
      return usr ? out({ id: usr.id, email: usr.email }) : out({ code: 401, msg: "invalid JWT" }, 401);
    }
    // v10 (12/16, what the office was told): the provider's Idempotency-Key (a key it holds answers its first acceptance again,
    // marked idempotent-replayed, and sends nothing; the same key with another body is its 409; a refused attempt is not held)
    // and refusals (w.refuse: address -> status). w.mails holds what was really sent; w.sends every attempt.
    if (u.href === "https://api.resend.com/emails") {
      const b = JSON.parse(o.body), key = hdr("Idempotency-Key"), send = { to: b.to[0], key, status: 200, replayed: false };
      w.sends.push(send);
      if (key && w.idem[key]) {
        if (w.idem[key].body !== o.body) { send.status = 409; return out({ name: "invalid_idempotent_request" }, 409); }
        send.replayed = true;
        return new Response(JSON.stringify({ id: w.idem[key].id }), { status: 200, headers: { "Content-Type": "application/json", "idempotent-replayed": "true" } });
      }
      if (w.refuse && w.refuse[b.to[0]]) { send.status = w.refuse[b.to[0]]; return out({ name: "refused" }, w.refuse[b.to[0]]); }
      w.mails.push({ to: b.to[0], subject: b.subject }); if (Array.isArray(w.htmls)) w.htmls.push({ to: b.to[0], html: b.html });
      if (key) w.idem[key] = { body: o.body, id: "mail-" + w.mails.length };
      return out({ id: "mail-" + w.mails.length });
    }
    if (u.origin === ON_URL && u.pathname.indexOf("/rest/v1/") === 0) {
      assert.ok(hdr("apikey") === ON_KEY && hdr("Authorization") === "Bearer " + ON_KEY, "every PostgREST call with the service role: " + u.pathname);
      const table = u.pathname.slice(9), q = u.searchParams;
      if (method === "GET" && table === "user_profiles") { const id = String(q.get("id") || "").replace(/^eq\./, ""); const usr = Object.values(w.users).find((x) => x.id === id); return out(usr ? [{ role: usr.role }] : []); }
      if (method === "GET" && table === "call_schedule_data") return out([{ data: { roster: w.roster, surgeonRules: {} } }]);
      // Prompt 43 ship 2 (12/4), both only in a world that asks: noCoverColumns = a database without revision ad (a read naming
      // a day_cover column is PostgREST's 400, 42703); pickDays = the rows as PostgREST serves them, the SELECTED columns only
      if (method === "GET" && table === "schedule_days" && w.noCoverColumns && /day_cover_/.test(q.get("select") || "")) return new Response('{"code":"42703","details":null,"hint":null,"message":"column schedule_days.day_cover_id does not exist"}', { status: 400 });
      if (method === "GET" && table === "schedule_days" && w.pickDays) return out(w.days.map((r) => Object.fromEntries(String(q.get("select")).split(",").map((c) => [c, r[c] === undefined ? null : r[c]]))));
      if (method === "GET" && table === "schedule_days") return out(w.days);
      if (method === "GET" && table === "time_off") return out(w.timeOff);
      // v10: the row's updated_at (w.baselineAt, with microseconds as the database serves it) rides in the read; a PATCH is the
      // compare-and-swap - its updated_at filter must be the text served (else no row back); a POST is rebaseline's upsert
      // (on_conflict=id) or the first run's insert (a row already there: PostgREST's 409). Every write lands in w.states in v9's
      // order ({ id, updated_at, ...fields }) and becomes the row.
      // w.rowAppears: no row when the run reads, one by the time it writes (another run created it meanwhile)
      if (method === "GET" && table === "office_notification_state") return out(w.baseline && !w.rowAppears ? [{ snapshot: w.baseline, last_digest_at: "2026-11-23T11:00:05Z", updated_at: w.baselineAt }] : []);
      if (method === "PATCH" && table === "office_notification_state") {
        assert.ok(q.get("id") === "eq.digest_snapshot" && q.get("select") === "id" && hdr("Prefer") === "return=representation", "the compare-and-swap names the row, asks for it back: " + u.search);
        const b = JSON.parse(o.body);
        w.patches.push(String(q.get("updated_at") || ""));
        if (!w.baseline || w.casMoved || q.get("updated_at") !== "eq." + w.baselineAt) return out([]);
        assert.ok(Date.parse(b.updated_at) > Date.parse(w.baselineAt), "the new stamp is later than the revision");
        w.states.push(Object.assign({ id: "digest_snapshot", updated_at: b.updated_at }, b));
        w.baseline = b.snapshot; w.baselineAt = b.updated_at;
        return out([{ id: "digest_snapshot" }]);
      }
      if (method === "POST" && table === "office_notification_state") {
        const b = JSON.parse(o.body), upsert = q.get("on_conflict") === "id";
        if (!upsert && w.baseline) return new Response('{"code":"23505","details":null,"hint":null,"message":"duplicate key value violates unique constraint"}', { status: 409 });
        w.states.push(b); w.baseline = b.snapshot; w.baselineAt = b.updated_at;
        return new Response(null, { status: 201 });
      }
      if (method === "GET" && table === "office_contacts") return out(w.contacts);
    }
    throw new Error("the fake does not serve " + method + " " + u.href);
  };
}
// raw: a string goes on the wire as it is (a mangled PowerShell body, a byte-order mark), anything else as its JSON. opts: jwt (a
// session token instead of the cron secret), secret (null = no header), env, v7 (v7's reading), method, now
async function onCall(w, raw, opts) {
  const o = opts || {};
  const env = Object.assign({ SUPABASE_URL: ON_URL, SUPABASE_SERVICE_ROLE_KEY: ON_KEY, RESEND_API_KEY: "resend-key-for-tests", NOTIFICATION_FROM_EMAIL: "Silvis Test <sender@example.org>", CRON_SECRET: SECRET }, o.env || {});
  let handler = null;
  const say = (...a) => w.logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  const Deno = { env: { get: (k) => (Object.prototype.hasOwnProperty.call(env, k) ? env[k] : undefined) } };
  new Function("Deno", "serve", "fetch", "console", "Date", onHandlerJs(o.v7 ? "v7" : "v8"))(Deno, (h) => { handler = h; }, onFetch(w), { log: say, warn: say, error: say, info: say }, erFakeDate(o.now || ON_NOW));
  assert.strictEqual(typeof handler, "function", "the handler registered with serve");
  const headers = new Headers({ "content-type": "application/json" });
  if (o.jwt) headers.set("authorization", "Bearer " + o.jwt);
  else if (o.secret !== null) headers.set("x-cron-secret", o.secret === undefined ? SECRET : o.secret);
  // the runtime's Request.text() is a UTF-8 decode, which drops ONE leading byte-order mark: so does this (json() is v7's reader)
  const decoded = new TextDecoder().decode(new TextEncoder().encode(typeof raw === "string" ? raw : JSON.stringify(raw)));
  const req = { method: o.method || "POST", url: ON_URL + "/functions/v1/office-notifications", headers, text: async () => { w.bodyReads++; return decoded; }, json: async () => { w.bodyReads++; return JSON.parse(decoded); } };
  const res = await handler(req);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  return { status: res.status, text, body };
}
// v10 (12/16, what the office was told): the keys v10's answers add - taken out where a check holds v10 to an older version's
// answer byte for byte (an answer without them comes back unchanged)
const ON_V10_KEYS = ["complete", "idempotent", "projected", "replayed", "omitted", "outstanding"];
function onV10Text(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { return text; }
  if (!o || typeof o !== "object" || Array.isArray(o)) return text;
  ON_V10_KEYS.forEach((k) => { delete o[k]; });
  return JSON.stringify(o);
}
const onNothing = (w, label, reads) => assert.deepStrictEqual([w.calls, w.mails.length, w.states.length], [reads || [], 0, 0], label + ": nothing read past the gate, nothing sent, no baseline write - " + JSON.stringify(w.calls).slice(0, 200));
// jsonb's text form, what pg_net sends: keys shorter first, then in byte order; ": " and ", " between
const onJsonbText = (v) => (v && typeof v === "object" && !Array.isArray(v)) ? "{" + Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map((k) => JSON.stringify(k) + ": " + onJsonbText(v[k])).join(", ") + "}" : Array.isArray(v) ? "[" + v.map(onJsonbText).join(", ") + "]" : JSON.stringify(v);
// the app's publish POST (index-source.html triggerPublishNotify): the TOP-LEVEL keys of its body literal, in order. A scan that
// skips strings and anything inside brackets, so a key added on any line - inline beside another included - is seen (review
// 11/28: a first-key-per-line read missed `groups: x, source: "app"`); a quoted, computed or spread key, or a comment where a key
// stands, fails the check instead of hiding a key
function onAppPublishKeys() {
  const at = appSrc.indexOf("const res = await authFetch(`${EDGE_FN_BASE}/office-notifications`, {");
  const open = "body: JSON.stringify({", b0 = appSrc.indexOf(open, at);
  assert.ok(at > 0 && b0 > at && b0 - at < 200, "index-source.html: the publish POST and its body literal");
  const src = appSrc.slice(b0 + open.length), keys = [];
  let depth = 0, expectKey = true, closed = false;
  for (let i = 0; i < src.length && !closed; i++) {
    const c = src[i];
    if (/\s/.test(c)) continue;
    if (depth === 0 && c === "}") { closed = true; continue; }
    if (depth === 0 && expectKey) {
      const m = /^[A-Za-z_$][\w$]*(?=\s*[:,}])/.exec(src.slice(i));
      assert.ok(m, "a top-level key of the publish body is a plain name (no quoted, computed or spread key, no comment): " + JSON.stringify(src.slice(i, i + 40)));
      keys.push(m[0]); i += m[0].length - 1; expectKey = false; continue;
    }
    if (c === "\"" || c === "'" || c === "`") { for (i++; i < src.length && src[i] !== c; i++) if (src[i] === "\\") i++; continue; }
    if (c === "(" || c === "[" || c === "{") { depth++; continue; }
    if (c === ")" || c === "]" || c === "}") { depth--; continue; }
    if (depth === 0 && c === ",") expectKey = true;
  }
  assert.ok(closed && depth === 0, "the publish body literal closes");
  return keys;
}
// README section 4: the weekly digest job's body
function onCronBody() {
  const s4 = readme.slice(readme.indexOf("## 4. pg_cron schedules"), readme.indexOf("## 5. Verification"));
  const i = s4.indexOf("'silvis-office-digest-weekly',"), blk = s4.slice(i, s4.indexOf("$$\n);", i));
  assert.ok(i > 0 && blk.includes("/functions/v1/office-notifications',"), "section 4: the weekly digest job posts to office-notifications");
  const m = blk.match(/body\s+:= '([^']*)'::jsonb/);
  assert.ok(m, "section 4: the job's body");
  return m[1];
}
// README section 3: the v8 record
function onRecord() {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### 2026-11-28 - the body fails closed (office-notifications v8)"), j = s3.indexOf("\n### ", i + 10);
  assert.ok(i > 0, "section 3 has the record");
  return s3.slice(i, j < 0 ? undefined : j);
}
check("11/28 (the body fails closed): office-notifications v8 reads its body through officeBody over req.text() - defined once, called once, between the gate and the mode checks, its error a 400; no req.json in the code; one leading byte-order mark stripped through the six-character ASCII escape (the file stays ASCII); the keys are mode and dryRun, and for publish also exactly the app's (index-source.html's publish body literal)", () => {
  const code = onSrc.replace(/\/\/[^\n]*/g, "");
  assert.ok(!/req\.json/.test(code), "no req.json anywhere in the code (comments stripped)");
  assert.strictEqual(code.split("officeBody(").length - 1, 2, "officeBody defined once and called once");
  const h = onSrc.slice(onSrc.indexOf("serve(async (req) =>"));
  assert.ok(ON_V8_LINES.test(h), "the handler: the body read as text through officeBody, its error a 400, then the mode from the body");
  const iAuth = h.indexOf("const caller = await authorize(req);"), iBody = h.indexOf("officeBody(await req.text()"), iDry = h.indexOf("\"dryRun\" in body"), iWork = h.indexOf("const today = centralYmd();");
  assert.ok(iAuth > 0 && iBody > iAuth && iDry > iBody && iWork > iDry, "the gate, then the body, then the mode checks, then the work");
  const a = onSrc.indexOf("function officeBody("), fb = onSrc.slice(a, onSrc.indexOf("\n}\n", a) + 2);
  assert.ok(a > 0 && fb.includes("JSON.parse(text.replace(/^" + String.fromCharCode(92) + "uFEFF/, \"\"))"), "one leading byte-order mark stripped (the ASCII escape)");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(onSrc), "the file is ASCII (a raw U+FEFF must never stand in for the escape)");
  const list = (name) => { const m = onSrc.match(new RegExp("^const " + name + " = (\\[[^\\]\\n]*\\]);$", "m")); assert.ok(m, name + " is one array literal"); return JSON.parse(m[1]); };
  const appKeys = onAppPublishKeys();
  // pin moved deliberately 12/16 (the page after v10's deploy): the app's body ends with publication_ref - its review's reference,
  // which v10 turns into each e-mail's Idempotency-Key (it read the five keys before it); kept intent: the page sends exactly these
  assert.deepStrictEqual(appKeys, ["mode", "period_label", "changes", "change_lines", "groups", "publication_ref"], "the app's publish body carries these keys");
  assert.deepStrictEqual(list("OFFICE_BODY_KEYS"), ["mode", "dryRun"], "digest / rebaseline / test: mode and dryRun");
  // pin moved deliberately 12/16 (v10, what the office was told): the publish keys end with publication_ref - the key the page
  // that ships after v10's deploy sends (until then the app's body carries none, and the function takes it or not); it read
  // exactly mode, dryRun and the app's keys. Kept intent: no key past the app's but the one v10 adds for it
  const v10Keys = appKeys.indexOf("publication_ref") < 0 ? ["publication_ref"] : [];
  assert.deepStrictEqual(list("OFFICE_PUBLISH_KEYS"), ["mode", "dryRun"].concat(appKeys.filter((k) => k !== "mode")).concat(v10Keys), "publish: mode, dryRun and the app's keys, then publication_ref (v10) - exactly");
  assert.ok(fb.includes("const keys = body.mode === \"publish\" ? OFFICE_PUBLISH_KEYS : OFFICE_BODY_KEYS;"), "the publish keys for mode publish only");
  assert.ok(appSrc.includes("const res = await authFetch(`${EDGE_FN_BASE}/office-notifications`, { method: \"POST\", body: JSON.stringify({ mode: \"digest\" }) });"), "index-source.html: the digest button's body is { mode: \"digest\" }");
  assert.strictEqual(appSrc.split("${EDGE_FN_BASE}/office-notifications`").length - 1, 2, "the app calls office-notifications from those two places only");
});
acheck("11/28 (the body fails closed): the REAL office-notifications handler (v8) answers 400 before any read or send for every body that is not a JSON object with a string mode and that mode's keys only - text that does not parse (Windows PowerShell 5.1's {mode:digest,dryRun:true}), an empty body, null, an array, a scalar, no mode ({} - v7's live digest), a mode that is not a string, a key its mode does not take (a typo: dryrun; a publish key on a digest; __proto__); on the cron path nothing is fetched, on a scheduler session only the gate's two reads; no mail, no baseline write; each 400 says why. The gate still comes first (401, the body unread); v7's reading ran the LIVE digest on six of these bodies", async () => {
  const BOM = String.fromCharCode(0xfeff);
  const BAD = [
    ["PS 5.1's {mode:digest,dryRun:true}", "{mode:digest,dryRun:true}", "it is not JSON"],
    ["PS 5.1's {mode:digest}", "{mode:digest}", "it is not JSON"],
    ["PS 5.1's {mode:rebaseline}", "{mode:rebaseline}", "it is not JSON"],
    ["truncated JSON", "{\"mode\":\"dig", "it is not JSON"],
    ["an empty body", "", "it is not JSON"],
    ["white space only", " \r\n", "it is not JSON"],
    ["a byte-order mark only", BOM, "it is not JSON"],
    ["null", "null", "got null"],
    ["an array", "[]", "got an array"],
    ["an array holding a good body", "[{\"mode\":\"digest\",\"dryRun\":true}]", "got an array"],
    ["a string", "\"digest\"", "got string"],
    ["a number", "1", "got number"],
    ["true", "true", "got boolean"],
    ["{} (v7: the live digest)", "{}", "no mode"],
    ["dryRun without a mode", "{\"dryRun\":true}", "no mode"],
    ["mode null", "{\"mode\":null,\"dryRun\":true}", "mode is null"],
    ["mode a number", "{\"mode\":1}", "mode is number"],
    ["mode true", "{\"mode\":true}", "mode is boolean"],
    ["mode an array", "{\"mode\":[\"digest\"],\"dryRun\":true}", "mode is an array"],
    ["mode an object", "{\"mode\":{\"digest\":true}}", "mode is object"],
    ["a typo of dryRun", "{\"mode\":\"digest\",\"dryrun\":true}", "unknown key \"dryrun\" for mode \"digest\""],
    ["dry_run", "{\"mode\":\"digest\",\"dry_run\":true}", "unknown key \"dry_run\" for mode \"digest\""],
    ["a key beside a good dry run (the README's proof)", "{\"mode\":\"digest\",\"dryRun\":true,\"proof\":\"v8\"}", "unknown key \"proof\" for mode \"digest\""],
    ["a publish key on a digest", "{\"mode\":\"digest\",\"changes\":[]}", "unknown key \"changes\" for mode \"digest\""],
    ["a publish key on rebaseline", "{\"mode\":\"rebaseline\",\"period_label\":\"Dec\"}", "unknown key \"period_label\" for mode \"rebaseline\""],
    ["a publish key on test", "{\"mode\":\"test\",\"groups\":[]}", "unknown key \"groups\" for mode \"test\""],
    ["a typo of a publish key", "{\"mode\":\"publish\",\"period_lable\":\"Dec\"}", "unknown key \"period_lable\" for mode \"publish\""],
    ["__proto__ as a key", "{\"mode\":\"digest\",\"__proto__\":{\"dryRun\":true}}", "unknown key \"__proto__\" for mode \"digest\""],
  ];
  for (const [label, raw, why] of BAD) {
    for (const via of ["cron", "session"]) {
      const w = onWorld(), tag = label + " (" + via + ")";
      const r = await onCall(w, raw, via === "session" ? { jwt: "jwt-scheduler" } : {});
      assert.strictEqual(r.status, 400, tag + ": " + r.status + " " + r.text.slice(0, 200));
      assert.deepStrictEqual(r.body, { error: "the body must be a JSON object with a mode and that mode's keys only (" + why + "); nothing was sent or written" }, tag);
      assert.strictEqual(w.bodyReads, 1, tag + ": the body read once");
      onNothing(w, tag, via === "session" ? ON_GATE_READS : []);
    }
  }
  // the gate stays first: without the secret or a scheduler session the answer is the 401, the body unread, whatever it holds
  for (const [label, opts, reads] of [["no header", { secret: null }, []], ["a wrong secret", { secret: "b-32-character-secret-for-tests!" }, []], ["an empty secret header", { secret: "" }, []],
    ["CRON_SECRET unset", { env: { CRON_SECRET: "" } }, []], ["a viewer session", { jwt: "jwt-viewer" }, ON_GATE_READS], ["a token GoTrue refuses", { jwt: "jwt-nobody" }, ["GET /auth/v1/user"]]]) {
    for (const raw of ["{mode:digest,dryRun:true}", "{}", "{\"mode\":\"digest\"}"]) {
      const w = onWorld(), tag = label + " + " + raw;
      const r = await onCall(w, raw, opts);
      assert.deepStrictEqual([r.status, r.body], [401, { error: "unauthorized" }], tag);
      assert.strictEqual(w.bodyReads, 0, tag + ": the body never read");
      onNothing(w, tag, reads);
    }
  }
  // v7's reading (its two body lines put back): six of the bodies above ran the LIVE digest - a mail per active contact, the
  // baseline rewritten - which is what v8 stops
  for (const raw of ["{mode:digest,dryRun:true}", "", "[]", "{}", "{\"mode\":1}", "{\"mode\":\"digest\",\"dryrun\":true}"]) {
    const w = onWorld(), tag = "v7 + " + JSON.stringify(raw);
    const r = await onCall(w, raw, { v7: true });
    assert.ok(r.status === 200 && r.body && r.body.mode === "digest" && r.body.sent === 2 && !("dryRun" in r.body), tag + ": the live digest - " + r.text.slice(0, 160));
    assert.deepStrictEqual([w.mails.length, w.states.length], [2, 1], tag + ": two mails, the baseline rewritten");
  }
});
acheck("11/28 (the body fails closed): every real caller's body passes the REAL v8 handler - the weekly cron's {\"mode\":\"digest\"} (README section 4) in jsonb's text form (the live digest: one mail per active contact, the baseline rewritten once), the app's \"Test the weekly digest now\" ({ mode: \"digest\" }) and its publish (exactly the keys index-source.html sends), the README's dry run (as typed; through PowerShell's pipe with a byte-order mark and CRLF; with a double byte-order mark; in jsonb's text form), rebaseline and test; the checks after the body answer as in v7 (dryRun not a boolean 400, dryRun outside digest 400, publish / test / an unknown mode on the cron path 403, an unknown mode on a session 400), each with nothing read past the gate", async () => {
  const BOM = String.fromCharCode(0xfeff);
  // the weekly cron: section 4's body, which pg_net sends as jsonb's text form (a space after the colon)
  const cron = onCronBody();
  assert.strictEqual(cron, "{\"mode\":\"digest\"}", "README section 4: the weekly job sends mode digest");
  assert.strictEqual(onJsonbText(JSON.parse(cron)), "{\"mode\": \"digest\"}", "its jsonb text form");
  let w = onWorld();
  let r = await onCall(w, onJsonbText(JSON.parse(cron)));
  assert.ok(r.status === 200 && r.body.mode === "digest" && r.body.total_day_changes === 1 && r.body.sent === 2 && r.body.failed === 0 && r.body.snapshot_updated === true, "the cron's live digest: " + r.text.slice(0, 300));
  assert.deepStrictEqual(w.mails, [{ to: "office1@example.org", subject: "Silvis Call Schedule - Weekly Update" }, { to: "office2@example.org", subject: "Silvis Call Schedule - Weekly Update" }], "one mail per active contact");
  assert.strictEqual(w.states.length, 1, "the baseline rewritten once");
  // the app's Settings > "Test the weekly digest now": { mode: "digest" } on the scheduler's session - a live digest, as in v7
  w = onWorld();
  r = await onCall(w, { mode: "digest" }, { jwt: "jwt-scheduler" });
  assert.ok(r.status === 200 && r.body.sent === 2 && w.mails.length === 2 && w.states.length === 1, "the button's live digest: " + r.text.slice(0, 200));
  assert.deepStrictEqual(w.calls.slice(0, 2), ON_GATE_READS, "the gate's two reads first");
  // the app's publish (Publish dialog > Send): a body with exactly the keys of its literal in index-source.html
  // pin moved deliberately 12/16 (the page after v10's deploy): the body carries the app's publication_ref - a 64-hex SHA-256, as
  // the page computes it (it carried the five keys before it); kept intent: exactly the app's keys, in its order
  const pub = { mode: "publish", period_label: "Dec 1 - Dec 2", changes: [{ day: "2026-12-01", role: "primary", from: "s1", to: "s2", from_name: "Khan", to_name: "Burchett", text: "12/1 P Khan -> Burchett" }], change_lines: ["12/1 P Khan -> Burchett"], groups: [{ label: "December 2026", lines: ["12/1 P Khan -> Burchett"] }], publication_ref: "3f1c0a9e5b7d2c4e6f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6" };
  assert.deepStrictEqual(Object.keys(pub), onAppPublishKeys(), "the body below carries exactly the app's keys, in its order");
  w = onWorld();
  r = await onCall(w, pub, { jwt: "jwt-scheduler" });
  assert.ok(r.status === 200 && r.body.mode === "publish" && r.body.changes_rendered === 1 && r.body.changes_dropped === 0 && r.body.sent === 2, "the publish: " + r.text.slice(0, 200));
  assert.deepStrictEqual(w.mails.map((m) => m.subject), ["New Silvis Call Schedule Published - Dec 1 - Dec 2", "New Silvis Call Schedule Published - Dec 1 - Dec 2"], "one publish notice per active contact");
  assert.strictEqual(w.states.length, 1, "the baseline rewritten after the publish");
  // the README's dry run: as typed (Invoke-RestMethod passes it as written), through PowerShell's pipe (a byte-order mark, CRLF),
  // with a double byte-order mark (the runtime's decode drops one, officeBody the other) and in jsonb's text form (pg_net)
  for (const [label, raw] of [["as typed", "{\"mode\":\"digest\",\"dryRun\":true}"], ["a byte-order mark and CRLF", BOM + "{\"mode\":\"digest\",\"dryRun\":true}\r\n"], ["a double byte-order mark", BOM + BOM + "{\"mode\":\"digest\",\"dryRun\":true}"], ["jsonb's text form", "{\"mode\": \"digest\", \"dryRun\": true}"]]) {
    w = onWorld();
    r = await onCall(w, raw);
    assert.ok(r.status === 200 && r.text.startsWith("{\"mode\":\"digest\",\"dryRun\":true,") && r.body.would_send === 2 && r.body.sent === 0, label + ": the dry run - " + r.text.slice(0, 160));
    assert.deepStrictEqual([w.mails.length, w.states.length], [0, 0], label + ": a dry run sends and writes nothing");
  }
  // rebaseline (the cron secret): the baseline written, nothing sent; test (a session): one mail, to the caller only
  w = onWorld();
  r = await onCall(w, { mode: "rebaseline" });
  assert.ok(r.status === 200 && r.body.mode === "rebaseline" && r.body.snapshot_updated === true && r.body.sent === 0 && w.mails.length === 0 && w.states.length === 1, "rebaseline: " + r.text.slice(0, 160));
  w = onWorld();
  r = await onCall(w, { mode: "test" }, { jwt: "jwt-scheduler" });
  assert.ok(r.status === 200 && r.body.mode === "test" && r.body.sent === 1, "test: " + r.text.slice(0, 160));
  assert.deepStrictEqual(w.mails, [{ to: "scheduler@example.org", subject: "Silvis Call Schedule - office notifications test" }], "test: one mail, to the calling scheduler");
  assert.deepStrictEqual(w.calls, ON_GATE_READS.concat(["POST https://api.resend.com /emails"]), "test: the gate's two reads, then the one mail");
  // the checks after the body are v7's, unchanged - each answered with nothing read past the gate
  for (const [label, raw, opts, status, error] of [
    ["dryRun a string", { mode: "digest", dryRun: "yes" }, {}, 400, "dryRun must be a boolean; nothing was sent or written"],
    ["dryRun null", { mode: "digest", dryRun: null }, {}, 400, "dryRun must be a boolean; nothing was sent or written"],
    ["dryRun with rebaseline", { mode: "rebaseline", dryRun: true }, {}, 400, "dryRun is only supported for mode=digest (got mode=rebaseline); nothing was sent or written"],
    ["dryRun with publish (dryRun is a publish key, so this stays v7's own 400)", { mode: "publish", dryRun: true }, { jwt: "jwt-scheduler" }, 400, "dryRun is only supported for mode=digest (got mode=publish); nothing was sent or written"],
    ["publish on the cron path", { mode: "publish" }, {}, 403, "mode=publish requires a scheduler session, not the cron secret"],
    ["test on the cron path", { mode: "test" }, {}, 403, "mode=test requires a scheduler session, not the cron secret"],
    ["an unknown mode on the cron path", { mode: "nope" }, {}, 403, "mode=nope requires a scheduler session, not the cron secret"],
    ["an unknown mode on a session", { mode: "nope" }, { jwt: "jwt-scheduler" }, 400, "Unknown mode: nope"],
  ]) {
    const w2 = onWorld();
    const r2 = await onCall(w2, raw, opts);
    assert.deepStrictEqual([r2.status, r2.body], [status, { error }], label);
    onNothing(w2, label, opts.jwt ? ON_GATE_READS : []);
  }
});
acheck("11/28 (the body fails closed): the README's pg_net proof binds - its first body (a key its mode does not take beside a good dry run) is refused by v8 (400, the first read-back's pattern) while v7's reading answers it as a plain dry run (nothing sent, nothing written - safe whichever version answers); its second body is the dry run on both (the second pattern); neither pattern matches a live digest's answer; section 5's v8 line sends that same first body", async () => {
  const rec = onRecord();
  const bodies = [...rec.matchAll(/body := '([^']*)'::jsonb/g)].map((m) => m[1]);
  assert.deepStrictEqual(bodies, ["{\"mode\":\"digest\",\"dryRun\":true,\"proof\":\"v8\"}", "{\"mode\":\"digest\",\"dryRun\":true}"], "the proof's two bodies");
  const likes = [...rec.matchAll(/content::text like '([^']*)'/g)].map((m) => m[1]);
  assert.deepStrictEqual(likes, ["{\"error\":\"the body must be a JSON object with a mode%", "{\"mode\":\"digest\",\"dryRun\":true,%"], "the two read-back patterns");
  const [first, second] = bodies.map((b) => onJsonbText(JSON.parse(b)));
  let w = onWorld(), r = await onCall(w, first);
  assert.ok(r.status === 400 && zLike(likes[0], r.text) && !zLike(likes[1], r.text) && r.body.error.endsWith("(unknown key \"proof\" for mode \"digest\"); nothing was sent or written"), "v8 refuses the first body: " + r.text.slice(0, 200));
  onNothing(w, "v8 + the first body");
  w = onWorld(); r = await onCall(w, first, { v7: true });
  assert.ok(r.status === 200 && zLike(likes[1], r.text) && !zLike(likes[0], r.text), "v7 answers the first body as a plain dry run: " + r.text.slice(0, 160));
  assert.deepStrictEqual([w.mails.length, w.states.length], [0, 0], "v7 + the first body: nothing sent, nothing written");
  for (const v7 of [false, true]) {
    w = onWorld(); r = await onCall(w, second, { v7 });
    assert.ok(r.status === 200 && zLike(likes[1], r.text) && !zLike(likes[0], r.text) && w.mails.length === 0 && w.states.length === 0, (v7 ? "v7" : "v8") + ": the second body is the dry run - " + r.text.slice(0, 160));
  }
  for (const world of [onWorld(), onWorld({ baseline: null })]) {
    r = await onCall(world, onJsonbText(JSON.parse(onCronBody())));
    assert.ok(r.status === 200 && !zLike(likes[0], r.text) && !zLike(likes[1], r.text), "a live digest's answer matches neither pattern: " + r.text.slice(0, 120));
  }
  {
    // with no change since the last notice the live digest answers "No changes" - no pattern either
    const quiet = onWorld({ days: [{ day: "2026-12-01", primary_id: "s1", backup_id: "s3", external_cover: null }, { day: "2026-12-02", primary_id: "s4", backup_id: "s1", external_cover: null }] });
    r = await onCall(quiet, onJsonbText(JSON.parse(onCronBody())));
    assert.ok(r.status === 200 && r.body.message === "No changes since last digest" && !zLike(likes[0], r.text) && !zLike(likes[1], r.text) && quiet.mails.length === 0, "a quiet live digest: " + r.text.slice(0, 120));
  }
  const s5 = readme.slice(readme.indexOf("### office-notifications\n```powershell"), readme.indexOf("### send-notification"));
  assert.ok(s5.split("\n").some((l) => l.startsWith("try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri \"$URL/office-notifications\" -Headers @{ \"x-cron-secret\" = $SECRET } -ContentType \"application/json\" -Body '" + bodies[0] + "').StatusCode }") && l.endsWith("# 400 (v7: 200)")), "section 5's v8 line sends the proof's first body and expects 400 (v7: 200)");
});
check("11/28 (the body fails closed): edge-functions/README.md - section 3's '2026-11-28 - the body fails closed (office-notifications v8)' (after the v12 record) is DEPLOYED 2026-11-28 17:54:16 UTC by Faraz (v7 -> v8; the observed paragraph - the job's body read back first, the dry run, every step of the real run, the re-download's hash, what is not observed yet) and keeps the plan as prepared: why (v7's req.json with a {} fallback, the bodies that ran the live digest), the change (officeBody, the keys per mode, the 400's words, the gate first), the callers, the order (daily-reminder v12 deployed, not Monday 10:50-12:05 UTC), the deploy script and what it checks (the deployed v7's bytes, DEPLOY, --no-verify-jwt --use-api), the proof (pg_net, the Vault secret) and the rollback; the slug row names v7 and v8 deployed; section 5's office warning puts v7 in the past; section 7 the rollback and the deploy's own backup; ASCII", () => {
  const rec = onRecord(), flat = rec.replace(/\s+/g, " ");
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  assert.ok(s3.indexOf("### 2026-11-28 - the body fails closed (office-notifications v8)") > s3.indexOf("### 2026-11-27 - the close summary as text"), "the record follows the v12 record");
  // pin moved deliberately 11/28 (v8's record step): PREPARED -> DEPLOYED, and the observed paragraph from the log
  assert.ok(flat.includes("*Status: DEPLOYED 2026-11-28 17:54:16 UTC by Faraz (`deploy-office-body.sh`, log `deploy-office-body-20261128T175401Z.log`, DEPLOYED AND VERIFIED): `office-notifications` v7 -> v8.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED with the version step");
  const iOb = flat.indexOf("**Observed** (deploy, 2026-11-28 - the log and the PASTE THIS BACK block Faraz pasted back, read again by Claude Code)");
  assert.ok(iOb > 0 && iOb < flat.indexOf("Rollback: section 7 (the backup the script took is the deployed v7"), "the observed paragraph, before the rollback line");
  const ob = flat.slice(iOb);
  [
    "first the weekly job's body, read-only (Cowork, 2026-11-28 17:38Z - the statement of \"Before the deploy\" verbatim): one row, `silvis-office-digest-weekly`, `0 11 * * 1`, `active` true, `body_is_mode_digest` true.",
    "The dry run (`deploy-office-body-20261128T175141Z.log`, 17:51:41Z): nothing deployed, the live copy the deployed v7.",
    "The real run started 17:54:01Z from the main clone at `99d1b59`.",
    "Step 0: the repo file the pinned hash (`" + OFFICE_BODY_DEPLOYED_SHA256.slice(0, 12) + "...`)",
    "Step 1: `office-notifications` ACTIVE, `verify_jwt` false, v7.",
    "Step 2: the backup in the workdir's `backup-office-body-20261128T175401Z` folder, the deployed v7 byte for byte (`" + RETRY_DEPLOYED_SHA256["office-notifications"].slice(0, 12) + "...`, CRLF-normalised).",
    "Step 4: the clock Sat 17:54 UTC, Sat 17:54 after DEPLOY was typed.", "Step 5: the deploy answered `Deployed Functions.`",
    "Step 6: ACTIVE, one version up, `verify_jwt` false - v8 (`functions list` read from the log by Claude Code afterwards: updated 2026-11-28 17:54:16 UTC; `calendar-sync` v8, `daily-reminder` v12, `east-feed-refresh` v2 and `send-notification` v13 unchanged)",
    "Claude Code hashed the workdir's re-downloaded copy afterwards: `" + OFFICE_BODY_DEPLOYED_SHA256.slice(0, 12) + "...`, the repo file's byte for byte). Step 7: the unauthenticated POST 401.",
    "The source's own header still reads `v8 on base v7 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    // pin moved deliberately 11/28 evening (Prompt 39, the proof's record step): the pg_net proof is observed - the deploy
    // paragraph hands what was read since to the proof's paragraph below
    "its pin, at the next source change. The pg_net proof and v8's first live run were not observed at the deploy - the next paragraph has what was read since.",
  ].forEach((s) => assert.ok(ob.includes(s), "observed: " + s));
  // Prompt 39 (11/28 evening): the pg_net proof's paragraph - Cowork ran the statements on Faraz's authorization; the values, then
  // what is still not observed; "not observed yet" stands only in its closing sentence
  {
    const iProof = ob.indexOf("**Observed** (the pg_net proof, 2026-11-28 - the statements above, each run once by Cowork on Faraz's authorization, everything else read-only; the values pasted back and recorded by Claude Code)");
    assert.ok(iProof > ob.indexOf("Step 7: the unauthenticated POST 401.") && iProof < ob.indexOf("Rollback: section 7 (the backup the script took is the deployed v7"), "the proof's paragraph follows the deploy's and comes before the rollback line");
    const pr = ob.slice(iProof);
    [
      "first `functions list` - `office-notifications` ACTIVE, version 8, `verify_jwt` false, updated 2026-11-28 17:54:16 UTC.",
      "The first read-back of each body found its answer.",
      "The first body (the key `proof`): `net._http_response` id 1766, `400`, `timed_out` false, `error_msg` null, created 2026-11-28 22:34:06.910894+00, content byte for byte the expected error:",
      "The plain dry run: id 1767, `200`, `timed_out` false, `error_msg` null, created 2026-11-28 22:34:13.755147+00, content starting",
      "- a quiet week, nothing sent and nothing written - and then the digest's East section (its lines stay out of this public record). v8 answered both bodies (v7 would have answered the first as a second dry run): the proof passed.",
    ].forEach((s) => assert.ok(pr.includes(s), "the proof: " + s));
    const nA = pr.indexOf("Not observed yet:");
    assert.ok(nA > pr.indexOf("the proof passed.") && pr.slice(nA).startsWith("Not observed yet: v8's first live run, the Monday digest of 2026-11-30 11:00 UTC (read `function_edge_logs`, as above)."), "the proof's paragraph ends with the first live Monday digest, still not observed");
    assert.ok(!/proof/.test(pr.slice(nA)), "the proof is no longer among the not-observed");
    const ny = [...flat.matchAll(/not observed yet/gi)].map((m) => m.index);
    assert.ok(ny.length === 1 && ny[0] === flat.indexOf("Not observed yet: v8's first live run"), "'not observed yet' only in the proof paragraph's closing sentence, in any case: " + ny.join(", "));
    // the repo is public: the digest's East lines never reach the record - nothing of the dry run past its "sent":0. The words are
    // the handler's own (review 11/28 evening): every EAST_REASON_LABEL value, EAST_AWAY_LABEL, its fallback "Davenport call", the
    // section's heading and the East object's keys
    {
      const lab = onSrc.slice(onSrc.indexOf("const EAST_REASON_LABEL = {"), onSrc.indexOf("};", onSrc.indexOf("const EAST_REASON_LABEL = {")));
      const labels = [...lab.matchAll(/: "([^"]+)",/g)].map((m) => m[1]);
      const away = (onSrc.match(/const EAST_AWAY_LABEL = "([^"]+)";/) || [])[1];
      assert.ok(labels.length === 5 && away && onSrc.includes("|| \"Davenport call\"") && onSrc.includes("at Davenport this week</p>"), "the handler's East labels read: " + JSON.stringify(labels) + " / " + away);
      const words = labels.concat([away, "Davenport call", "at Davenport this week", "\"east\":", "\"people\":", "\"lines\":", "\"code\":", "sample_east_section"]);
      const leaked = words.filter((w) => pr.includes(w));
      assert.deepStrictEqual(leaked, [], "no East line of the digest in the proof's paragraph");
    }
  }
  // pin moved deliberately 12/4 (Prompt 43, the second ship - the day cover, the next source change): the header records v8 as
  // deployed, as the flip rule said, and THE DAY COVER paragraph is the pending v9 on base v8; the source is the PREPARED v9
  // (DAY_COVER_PREPARED_SHA256) - OFFICE_BODY_DEPLOYED_SHA256 keeps the deployed v8's bytes as the record. The README's observed
  // paragraph above keeps its own sentence about the header as it was written on 11/28 (a record of that day); pin kept
  // deliberately 12/5 (the deploy's record step): that v9 is deployed (2026-12-05 15:21:27 UTC) - DAY_COVER_DEPLOYED_SHA256
  // pin moved deliberately 12/16 (v10, what the office was told - the next source change): the flip rule ran - the header records
  // v9 as deployed (2026-12-05 15:21:27 UTC by Faraz; its bytes are DAY_COVER_DEPLOYED_SHA256's, kept as the record) and names the
  // pending v10 on base v9; the source is that prepared v10 (OFFICE_TOLD_PREPARED_SHA256) (it read: THE DAY COVER paragraph
  // pending, the source DAY_COVER_DEPLOYED_SHA256's); kept intent: one pending change, named with its README record, the source
  // pinned byte for byte - pin kept deliberately 12/16 (the deploy's record step): v10 is deployed (2026-12-16 18:29:50 UTC), so the
  // header keeps its as-deployed wording and the pin is OFFICE_TOLD_DEPLOYED_SHA256
  {
    const head = onSrc.slice(0, onSrc.indexOf("\nimport "));
    assert.ok(head.includes("THE BODY FAILS CLOSED (2026-11-28; v8 - deployed 2026-11-28 17:54:16 UTC by Faraz;") && !head.includes("v8 on base v7 - prepared"), "the source header records v8 as deployed 2026-11-28 17:54:16 UTC (the flip at this source change)");
    assert.ok(/^\/\/ THE DAY COVER \(Prompt 43, the second ship - Faraz 2026-12-03; v9 - deployed 2026-12-05 15:21:27 UTC by Faraz; edge-functions\/README\.md$/m.test(head) && /^\/\/ section 3 "2026-12-04 - the day cover in the calendars, the reminder and the digest"\)/m.test(head) && !head.includes("v9 on base v8 - prepared"), "the header records v9 (the day cover) as deployed 2026-12-05 15:21:27 UTC - the flip at this source change");
    assert.ok(/^\/\/ WHAT THE OFFICE WAS TOLD \(Astra's A23 \+ A19, the 12\/15 review - Faraz's go 2026-12-16; v10 on base v9 - prepared, NOT deployed;$/m.test(head) && /^\/\/ edge-functions\/README\.md section 3 "2026-12-16 - what the office was told"\): /m.test(head), "the new paragraph: v10 on base v9 - prepared, NOT deployed, and its README record");
    assert.strictEqual(head.split("prepared, NOT deployed").length - 1, 1, "exactly one pending change in the header");
    assert.notStrictEqual(sha256Of("edge-functions/office-notifications/index.ts"), OFFICE_BODY_DEPLOYED_SHA256, "the source is no longer the deployed v8 (it carries the day cover)");
    assert.notStrictEqual(sha256Of("edge-functions/office-notifications/index.ts"), DAY_COVER_DEPLOYED_SHA256["office-notifications"], "the source is no longer the deployed v9 (it carries what the office was told)");
    assert.strictEqual(sha256Of("edge-functions/office-notifications/index.ts"), OFFICE_TOLD_DEPLOYED_SHA256, "edge-functions/office-notifications/index.ts is the DEPLOYED v10 (what the office was told - deployed 2026-12-16 18:29:50 UTC; the live copy is these bytes with two escapes stored as their characters - OFFICE_TOLD_LIVE_SHA256) - a source change moves this pin and the README record's hash together");
  }
  [
    "v7 reads its body with `req.json()` and a `{}` fallback, and a missing or non-string `mode` as `digest`",
    "`{mode:digest,dryRun:true}`", "`{}`, `{\"mode\":1}` and a typo of `dryRun`",
    "(`officeBody`, the rule of east-feed-refresh's `refreshBody` and daily-reminder's `reminderBody`)",
    "`mode` and `dryRun` for `digest`, `rebaseline` and `test`; for `publish` also the app's four, `period_label`, `changes`, `change_lines` and `groups`",
    "answers 400 `{\"error\":\"the body must be a JSON object with a mode and that mode's keys only (<why>); nothing was sent or written\"}`",
    "the gate stays ahead of the body",
    "`silvis-office-digest-weekly` (section 4: `'{\"mode\":\"digest\"}'::jsonb`; pg_net sends jsonb's text form, `{\"mode\": \"digest\"}`)",
    "`daily-reminder` v12 is deployed (2026-11-28 15:41:28 UTC, the record above)", "not on a Monday from 10:50 to 12:05 UTC",
    "`deploy-office-body.sh`", "`--no-verify-jwt --use-api`", "DEPLOY in capital letters",
    "`" + RETRY_DEPLOYED_SHA256["office-notifications"].slice(0, 12) + "...`",
    "vault.decrypted_secrets where name = 'silvis_cron_secret'", "never a `curl.exe -d` body from PowerShell 5.1",
    "Rollback: section 7 (the backup the script took is the deployed v7",
    // review 11/28: an unknown mode is a 403 on the cron path; the live job's body is read back before the deploy; the first
    // live run is read from the function logs (the job keeps pg_net's 5 s timeout, a digest takes about 6 s)
    "the cron secret takes `digest` and `rebaseline` only (403 - an unknown mode on the cron path included), an unknown mode on a scheduler session is a 400",
    "Before the deploy (Faraz, the SQL editor, read-only - review of 11/28): v8 refuses a body v7 took as a digest",
    "from cron.job where jobname = 'silvis-office-digest-weekly';", "do not deploy - paste it back.]",
    "Read it in the function logs - `function_edge_logs`: the POST 200 on version 8", "not in `net._http_response`: the job keeps pg_net's 5 s default timeout", "may read `timed_out` with no status",
  ].forEach((s) => assert.ok(flat.includes(s), "the record names " + s));
  assert.ok(!flat.includes("(403), an unknown mode is a 400") && !flat.includes("its `net._http_response` row answers 200 and the function log reads"), "the review's two wordings are gone");
  assert.ok(rec.indexOf("Before the deploy (Faraz, the SQL editor, read-only") < rec.indexOf("The deploy: `deploy-office-body.sh`"), "the job's read-back comes before the deploy");
  const pre = rec.match(/\)\[1\]\)::jsonb = '([^']*)'::jsonb as body_is_mode_digest\nfrom cron\.job where jobname = 'silvis-office-digest-weekly';/);
  assert.ok(pre && rec.includes("((regexp_match(command, 'body" + String.fromCharCode(92) + "s*:=" + String.fromCharCode(92) + "s*''([^'']*)''::jsonb'))[1])::jsonb"), "the read-back extracts the job's jsonb body from cron.job.command");
  assert.deepStrictEqual(JSON.parse(pre[1]), JSON.parse(onCronBody()), "the read-back expects exactly section 4's body");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII");
  const row = readme.split("\n").find((l) => l.startsWith("| `office-notifications` |")) || "";
  // pin moved deliberately 11/28 (v8's record step): the row, section 5's warning and section 7 say deployed
  assert.ok(row.includes("v7 (the PGRST303 retry, section 3's \"2026-10-26 - the PGRST303 retry\") deployed 2026-10-27 03:30:15 UTC") && row.includes("v8 (the body fails closed, section 3's \"2026-11-28 - the body fails closed\") deployed 2026-11-28 17:54:16 UTC") && !row.includes("PREPARED"), "the slug row: v7 deployed, v8 deployed 2026-11-28 17:54:16 UTC");
  const s5 = readme.slice(readme.indexOf("### office-notifications\n```powershell"), readme.indexOf("### send-notification")), s5f = s5.replace(/\n# !! /g, " ");
  assert.ok(s5f.includes("inner quotes stripped ({mode:digest,dryRun:true}). v7 (live until the v8 deploy, 2026-11-28 17:54:16 UTC) read a body it could not parse as {} - mode digest, LIVE: a real digest e-mail to the office contacts; v8 answers it 400 (it fails closed - section 3, \"2026-11-28 - the body fails closed\").") && !s5.includes("v7 (live until the v8 deploy) reads") && !s5.includes("and office-notifications reads a body it cannot parse as {}"), "section 5's office warning: v7 in the past since the deploy, v8 answers 400");
  const s7 = readme.slice(readme.indexOf("## 7.")), s7f = s7.replace(/\s+/g, " ");
  assert.ok(s7f.includes("The body fails closed (section 3, \"2026-11-28 - the body fails closed\"; `office-notifications` v8): `deploy-office-body.sh`") && s7.includes("backup-office-body-<UTC stamp>\\office-notifications\\index.ts") && s7f.includes("The backup is the deployed v7 (the retry stays)"), "section 7: the rollback of the v8 deploy");
  assert.ok(s7f.includes("Since 2026-11-28 17:54:16 UTC the live `office-notifications` is v8 (section 3's record): that deploy's backup is the workdir's `backup-office-body-20261128T175401Z` folder (the deployed v7, `" + RETRY_DEPLOYED_SHA256["office-notifications"].slice(0, 12) + "...`), and the script's log (`deploy-office-body-20261128T175401Z.log`) holds its two rollback lines."), "section 7: the deployed v8's own backup folder and log");
});
// v8's record step (11/28): CLAUDE.md and the tracked docs say office-notifications v8 is deployed - windowed around each mention,
// as the Prompt 38 record's sweep is - and no mention there still reads prepared / not deployed / waiting for the deploy
check("11/28 (v8's record step): CLAUDE.md and the tracked docs name office-notifications v8 deployed 2026-11-28 17:54:16 UTC (CLAUDE.md's two lines), and no mention of v8 / deploy-office-body.sh / the body fails closed there still says prepared, NOT deployed or waits for the deploy", () => {
  const docs = ["CLAUDE.md"].concat(fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => "docs/" + f));
  const flatOf = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\s+/g, " ");
  const NAMES = /office-notifications`? v8|deploy-office-body|the body fails closed/g;
  const OLD = /prepared, NOT deployed|NOT deployed|not deployed|is prepared|waits for it|it goes live with|until then v7 is live/;
  const hits = [];
  let seen = 0;
  docs.forEach((rel) => {
    const t = flatOf(rel);
    for (const m of t.matchAll(NAMES)) {
      seen++;
      const w = t.slice(Math.max(0, m.index - 220), m.index + 260);
      if (OLD.test(w)) hits.push(rel + ": ..." + w.slice(0, 220) + "...");
    }
  });
  assert.ok(seen >= 4, "the sweep met the v8 mentions (" + seen + ")");
  assert.deepStrictEqual(hits, [], "no mention of office-notifications v8 in CLAUDE.md or the docs still says it is prepared / not deployed");
  const cm = flatOf("CLAUDE.md");
  assert.ok(cm.includes("and on a typo of `dryRun`) and is deployed - 2026-11-28 17:54:16 UTC, Faraz's `deploy-office-body.sh`, after the read-only check of the weekly job's body") && cm.includes("daily-reminder's - deployed 2026-11-28 17:54:16 UTC (Faraz's `deploy-office-body.sh`, after the weekly job's body read back as `{\"mode\":\"digest\"}`;"), "CLAUDE.md: v8 deployed 2026-11-28 17:54:16 UTC, in both lines");
});
// Prompt 39 (11/28 evening, the proofs' record step): Cowork ran both proofs on Faraz's authorization - CLAUDE.md's two "Faraz's own
// step left" lines are done, each with what it showed, and neither proof is named as a step left anywhere in CLAUDE.md
check("Prompt 39 record (11/28 evening): CLAUDE.md marks Faraz's two own steps done - daily-reminder v12's offers dry-run proof (22:48 UTC, 200, periods 0) and office-notifications v8's pg_net proof (22:34 UTC, the proof body 400, the plain dry run 200) - and no step left names either proof", () => {
  const cm = fs.readFileSync(path.join(ROOT, "CLAUDE.md"), "utf8").replace(/\s+/g, " ");
  assert.ok(cm.includes("Faraz's own step, its offers dry-run proof (the two statements of that section): done - 2026-11-28 22:48 UTC, run by Cowork on his authorization: 200, `periods` 0, nothing sent (README §3, its observed paragraph)."), "CLAUDE.md: v12's proof done");
  assert.ok(cm.includes("Faraz's own step, its pg_net proof (the statements of that section): done - 2026-11-28 22:34 UTC, run by Cowork on his authorization: the proof body 400 with the expected error, the plain dry run 200, nothing sent (README §3, its observed paragraph)."), "CLAUDE.md: v8's proof done");
  assert.ok(!/own step left: its (offers dry-run|pg_net) proof/.test(cm), "no 'own step left' names either proof");
});
// Prompt 39 record: the content the README records for v12's offers dry-run proof is what the deployed v12 answers that body with no
// period upcoming - the real handler at the read-back's minute, the one period on file after today closed (the live state then) -
// and the proof's own read-back pattern matches it: the record cannot hold an answer the deployed code would not give
acheck("Prompt 39 record: v12's offers dry-run proof - the content the README records (section 3, the v12 record's proof paragraph) is the REAL daily-reminder handler's answer, byte for byte, to the proof's body (jsonb's text form) at 2026-11-28 22:48:31Z with the Jan 2027 period closed (none upcoming); nothing written or sent; the read-back's pattern matches it", async () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### 2026-11-27 - the close summary as text (daily-reminder v12; Prompt 38)"), j = s3.indexOf("\n### ", i + 10);
  const rec = s3.slice(i, j < 0 ? undefined : j);
  const m = rec.match(/\sthe proof passed\. Its content, as read back:\n`(\{"mode":"offers","dry_run":true,[^`\n]*\})`\.\n/);
  assert.ok(i > 0 && m, "the proof's paragraph records the content on a line of its own");
  const bodies = [...rec.matchAll(/body := '([^']*)'::jsonb/g)].map((x) => x[1]);
  assert.deepStrictEqual(bodies.map((b) => JSON.parse(b)), [{ mode: "offers", dryRun: true }], "the proof's one body");
  const { env } = await zEnv();
  const w = zWorld({ periods: [{ id: "p39-jan", label: "Jan 2027 - Jun 2027", start_day: "2027-01-04", end_day: "2027-06-30", offers_close_at: "2026-11-23", publish_by: "2026-12-07", status: "closed", rules_only_ids: ["s5"] }], offerRows: [], timeOff: [] });
  const r = await zCall(zHandler(env, w, "2026-11-28T22:48:31Z"), onJsonbText(JSON.parse(bodies[0])));
  assert.strictEqual(r.status, 200, r.text);
  assert.strictEqual(r.text, m[1], "the recorded content is v12's own answer, byte for byte");
  assert.ok(zLike("{\"mode\":\"offers\",\"dry_run\":true,%", m[1]) && rec.includes("like '{\"mode\":\"offers\",\"dry_run\":true,%'"), "the proof's read-back pattern matches the recorded content");
  assert.deepStrictEqual([w.periodPatches.length, w.auditPosts.length, w.mails.length], [0, 0, 0], "nothing written, nothing sent");
});
// Prompt 39 record: v8's pg_net proof - the 400 the README records is v8's own answer to the proof's first body, byte for byte, and
// the dry run's recorded opening is how v8's dry run starts on a quiet week; each matches its own read-back pattern, not the other's
acheck("Prompt 39 record: v8's pg_net proof - the first body's 400 content the README records (section 3, the v8 record's proof paragraph) is the REAL office-notifications v8 handler's answer byte for byte (nothing read past the gate, nothing sent); the plain dry run's recorded opening is how v8's dry run answers a quiet week (nothing sent, nothing written); each matches its own read-back pattern and not the other's", async () => {
  const rec = onRecord();
  const bodies = [...rec.matchAll(/body := '([^']*)'::jsonb/g)].map((x) => x[1]);
  const likes = [...rec.matchAll(/content::text like '([^']*)'/g)].map((x) => x[1]);
  const e400 = rec.match(/content byte for byte the expected error:\n`(\{"error":[^`\n]*\})`\.\n/);
  const dry = rec.match(/created 2026-11-28 22:34:13\.755147\+00, content starting\n`(\{"mode":"digest","dryRun":true,[^`\n]*,)` - a quiet week/);
  assert.ok(e400 && dry && bodies.length === 2 && likes.length === 2, "the proof's paragraph records the 400 content and the dry run's opening, each on a line of its own");
  const [first, second] = bodies.map((b) => onJsonbText(JSON.parse(b)));
  const AT = "2026-11-28T22:34:13Z"; // the plain dry run's created minute (the review re-ran it at this clock: the same answer)
  const w1 = onWorld(), r1 = await onCall(w1, first, { now: AT });
  assert.ok(r1.status === 400 && r1.text === e400[1], "the recorded 400 content is v8's own answer to the first body: " + r1.text);
  onNothing(w1, "the proof's first body");
  // a quiet week: the schedule and the vacations as the baseline holds them (no change since the last notice)
  const w2 = onWorld({ days: [{ day: "2026-12-01", primary_id: "s1", backup_id: "s3", external_cover: null }, { day: "2026-12-02", primary_id: "s4", backup_id: "s1", external_cover: null }] });
  const r2 = await onCall(w2, second, { now: AT });
  const cut = r2.text.indexOf("\"sent\":0,");
  assert.ok(r2.status === 200 && cut > 0 && dry[1] === r2.text.slice(0, cut + 9) && w2.mails.length === 0 && w2.states.length === 0, "the recorded opening is v8's quiet-week dry run up to and including its sent:0 - nothing past it, nothing left out: " + r2.text.slice(0, 160));
  assert.ok(zLike(likes[0], e400[1]) && !zLike(likes[1], e400[1]) && zLike(likes[1], dry[1]) && !zLike(likes[0], dry[1]), "each recorded answer matches its own read-back pattern, not the other's");
});

/* P43-SHIP2-SECTION-BEGIN */
/* =====================================================================
   Prompt 43, the second ship (Faraz 12/3; prepared 12/4) - the day cover in the calendars, the reminder and the digest.
   Ship 1 (live as 2026.12.04a; revision ad applied 2026-12-04) put the cover in the app. Until this ship the three functions
   that read schedule_days with explicit columns - calendar-sync (v8), daily-reminder (v12) and office-notifications (v8) -
   read a covered day as the primary's whole day. Prepared here, NOT deployed:
     calendar-sync v9         the cover's own events, the group's "P x - D y 7a-5p - B z" title, a "Day cover: ..." line in
                              every description of a run with a covered day (the all-day default and ?timed=1)
     daily-reminder v13       the cover is reminded like the two holders; every reminder of a covered day says who has which
                              hours (the e-mail, a follower's line, the phone notice)
     office-notifications v9  the digest reports a cover set / changed / removed on a line of its own; the baseline keeps it
   One reading of a row for all three: the plain-JS '@dayCover' mirror block, pinned here to helpers.js dayCoverOf. A day
   WITHOUT a cover is read, written and worded as before in all three: the older checks above still pass on their fixtures
   (rows without the three columns), and the checks here add rows that carry them as nulls and compare.
   ===================================================================== */
const DCV_ARROW = String.fromCharCode(0x2192), DCV_DOT = String.fromCharCode(0xb7);
const DCV_FNS = { "calendar-sync": csSrc, "daily-reminder": drSrc, "office-notifications": onSrc };
const dcvAt = (src, marker) => src.search(new RegExp("^" + esc(marker) + "[ \\t]*$", "m"));
let DCV = null;
check("P43 ship 2 (1): calendar-sync, daily-reminder and office-notifications carry ONE identical plain-JS '@dayCover' mirror block (no type annotation, no I/O) defining dcClock, dcMinutes, dcHourLabel, dcOfRow, dcHours and dcKeeps; calendar-sync's copy sits inside its '@icsCore' block (the feed's tests evaluate that block alone); send-notification and east-feed-refresh carry none", () => {
  const blocks = Object.entries(DCV_FNS).map(([n, s]) => [n, blockOf(s, n, "dayCover")]);
  blocks.forEach(([n, b]) => plainJs(b, n + " @dayCover"));
  identical(blocks, "dayCover");
  Object.entries(DCV_FNS).forEach(([n, s]) => assert.strictEqual(s.split("\n").filter((l) => l.trim() === "// @dayCover-mirror-start").length, 1, n + ": the block exists once"));
  const code = blocks[0][1].replace(/\/\/[^\n]*/g, "");
  assert.ok(!/\bfetch\(|\bDeno\.|\brest\(|\bconsole\./.test(code), "no I/O inside the block");
  const iCore = dcvAt(csSrc, "// @icsCore-mirror-start"), jCore = dcvAt(csSrc, "// @icsCore-mirror-end"), iDc = dcvAt(csSrc, "// @dayCover-mirror-start"), jDc = dcvAt(csSrc, "// @dayCover-mirror-end");
  assert.ok(iCore > 0 && iDc > iCore && jDc > iDc && jCore > jDc, "calendar-sync: '@dayCover' sits inside '@icsCore'");
  [["send-notification", snSrc], ["east-feed-refresh", erSrc]].forEach(([n, s]) => assert.ok(!/@dayCover|day_cover_/.test(s), n + " reads no day cover (it is not in this ship)"));
  DCV = new Function(blocks[0][1] + "\nreturn { dcClock, dcMinutes, dcHourLabel, dcOfRow, dcHours, dcKeeps, DC_DEFAULT_START, DC_DEFAULT_END, DC_SHIFT_START_MIN };")();
  ["dcClock", "dcMinutes", "dcHourLabel", "dcOfRow", "dcHours", "dcKeeps"].forEach((k) => assert.strictEqual(typeof DCV[k], "function", k + " is a function"));
});
check("P43 ship 2 (1): the block reads a row as the app does - over a table of rows (a cover that stands; the database's HH:MM:SS; hours that are not a day part; one time that cannot be read; the cover as the day's backup (since Prompt 44 a swap that stands), as its primary, beside an open day, beside an outside cover; no cover; null / empty / non-string values) dcOfRow(row) deep-equals helpers.js dayCoverOf(dayRowToAssignment(row)); dcHours equals dayCoverHoursLabel and dcKeeps dayCoverPrimaryHours for every pair of times, dcHourLabel equals appHourLabel for every minute; the defaults are the app's", () => {
  if (!DCV) throw new Error("the @dayCover block did not load");
  const R = (p, b, x, id, s, e) => ({ day: "2026-12-07", primary_id: p, backup_id: b, external_cover: x, day_cover_id: id, day_cover_start: s, day_cover_end: e });
  const rows = [
    R("s5", "s4", null, "s3", "07:00:00", "17:00:00"), R("s5", "s4", null, "s3", "07:00", "17:00"), R("s5", "s4", null, "s6", "08:00:00", "16:00:00"), R("s5", null, null, "s3", "09:30:00", "23:59:00"),
    R("s5", "s4", null, "s3", "05:00:00", "12:00:00"), R("s5", "s4", null, "s3", "17:00:00", "07:00:00"), R("s5", "s4", null, "s3", "12:00:00", "12:00:00"),
    R("s5", "s4", null, "s3", "garbage", "18:00:00"), R("s5", "s4", null, "s3", "09:00:00", null), R("s5", "s4", null, "s3", null, null), R("s5", "s4", null, "s3", "24:00:00", "25:00:00"), R("s5", "s4", null, "s3", " 08:00 ", "16:00:00.000"),
    R("s5", "s4", null, "s4", "07:00:00", "17:00:00"), R("s5", "s4", null, "s5", "07:00:00", "17:00:00"), R(null, "s4", null, "s3", "07:00:00", "17:00:00"), R(null, "s4", "Atwell", "s3", "07:00:00", "17:00:00"),
    R("s5", "s4", null, null, null, null), R("s5", "s4", null, "", "07:00:00", "17:00:00"), R("s5", "s4", null, 7, "07:00:00", "17:00:00"), R("s5", "s4", "Atwell", "s3", "07:00:00", "17:00:00"),
    { day: "2026-12-07", primary_id: "s5", backup_id: "s4", external_cover: null },
  ];
  let stand = 0;
  rows.forEach((r) => { const want = H20.dayCoverOf(H20.dayRowToAssignment(r)); assert.deepStrictEqual(DCV.dcOfRow(r), want, JSON.stringify(r)); if (want) stand++; });
  assert.ok(stand >= 10 && stand <= rows.length - 6, "the table holds covers that stand and covers that do not (" + stand + " of " + rows.length + ")");
  assert.deepStrictEqual(DCV.dcOfRow(rows[0]), { id: "s3", start: "07:00", end: "17:00" }, "the plain case, in words");
  assert.deepStrictEqual(DCV.dcOfRow(rows[7]), { id: "s3", start: "07:00", end: "18:00" }, "one unreadable time is the default's, the other stands (the app's dayRowToAssignment)");
  assert.deepStrictEqual(DCV.dcOfRow(rows[4]), { id: "s3", start: "07:00", end: "17:00" }, "two times that are not a day part read as the default's");
  [null, undefined, "x", 5, []].forEach((v) => assert.strictEqual(DCV.dcOfRow(v), H20.dayCoverOf(H20.dayRowToAssignment(v)), "not a row: " + JSON.stringify(v)));
  const times = ["07:00", "07:00:00", "08:00", "09:30", "12:00", "15:30", "17:00", "17:00:00", "23:59", "00:00", "05:00", "24:00", "garbage", null, "", " 08:00 ", 7];
  let n = 0;
  times.forEach((s) => times.forEach((e) => {
    assert.strictEqual(DCV.dcHours(s, e), H20.dayCoverHoursLabel(s, e), "hours " + JSON.stringify([s, e]));
    assert.strictEqual(DCV.dcKeeps(s, e), H20.dayCoverPrimaryHours(s, e), "keeps " + JSON.stringify([s, e]));
    n++;
  }));
  assert.ok(n === times.length * times.length && DCV.dcHours("07:00", "17:00") === "7a-5p" && DCV.dcKeeps("07:00", "17:00") === "5p-7a" && DCV.dcKeeps("08:00:00", "16:00:00") === "7a-8a and 4p-7a" && DCV.dcHours("09:30", "15:30") === "9:30a-3:30p", "the labels in words");
  for (let m = 0; m < 1440; m++) assert.strictEqual(DCV.dcHourLabel(m), H20.appHourLabel(m), "minute " + m);
  [-60, 1440, 1500, "x", null, 420.9].forEach((m) => assert.strictEqual(DCV.dcHourLabel(m), H20.appHourLabel(m), "an odd minute value: " + JSON.stringify(m)));
  assert.deepStrictEqual({ start: DCV.DC_DEFAULT_START, end: DCV.DC_DEFAULT_END }, H20.dayCoverDefaults({}), "the default hours are the app's");
  assert.strictEqual(DCV.DC_SHIFT_START_MIN, 420, "the shift starts at 07:00");
});

/* ---- calendar-sync v9 ---- */
const DCV_ROSTER_LIST = [["s1", "Khan", "FAK"], ["s2", "Burchett", "MAB"], ["s3", "Acton", "BDA"], ["s4", "Philip", "AFP"], ["s5", "Fierce", "NF"], ["s6", "Sarkar", "SRK"]].map(([id, name, code]) => ({ id, name, code }));
const DCV_ROSTER = { byId: Object.fromEntries(DCV_ROSTER_LIST.map((r) => [r.id, r])) };
// a schedule_days row as PostgREST serves it since revision ad: the three cover columns always there, null without a cover
const dcvRow = (day, p, b, c, s, e, x) => ({ day, primary_id: p || null, backup_id: b || null, external_cover: x || null, day_cover_id: c || null, day_cover_start: c ? (s || "07:00:00") : null, day_cover_end: c ? (e || "17:00:00") : null });
// Fierce primary Mon 12/7 - Sun 12/13 (Philip backup, Khan on 12/10); Acton covers Mon-Wed 7a-5p, Sarkar Fri 8a-4p
const DCV_WEEK = [dcvRow("2026-12-07", "s5", "s4", "s3"), dcvRow("2026-12-08", "s5", "s4", "s3"), dcvRow("2026-12-09", "s5", "s4", "s3"), dcvRow("2026-12-10", "s5", "s1"), dcvRow("2026-12-11", "s5", "s4", "s6", "08:00:00", "16:00:00"), dcvRow("2026-12-12", "s5", "s4"), dcvRow("2026-12-13", "s5", "s4")];
const dcvBrief = (evs) => evs.map((e) => [e.uid, e.start, e.end, e.summary]);
let CSX = null;
check("P43 ship 2 (2) calendar-sync, the all-day default: the COVER's own feed is a run of the days he covers with the same hours - 'Silvis Day cover 7a-5p', UID silvis-<start>-cover@silvis-call, its first line the day part ('07:00 -> 17:00 each day, Mon -> Wed (Central)'; one day '08:00 -> 16:00 Fri (Central)'); the group's run is the same primary, backup AND cover, titled 'P Fierce - D Acton 7a-5p - B Philip'; the primary's run keeps its title and its description names the split day by day; the backup's too; a day without a cover is written as in v8", () => {
  CSX = new Function(blockOf(csSrc, "calendar-sync", "icsCore") + "\nreturn { buildEvents, buildTimedEvents, generateICS, coverTimesLine, icsDate };")();
  const ev = (who) => CSX.buildEvents(DCV_WEEK, DCV_ROSTER, who);
  assert.deepStrictEqual(ev("s3"), [{ uid: "silvis-2026-12-07-cover@silvis-call", allDay: true, start: "20261207", end: "20261210", summary: "Silvis Day cover 7a-5p",
    desc: "07:00 " + DCV_ARROW + " 17:00 each day, Mon " + DCV_ARROW + " Wed (Central)\nPrimary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip" }], "Acton: one bar Mon-Wed");
  assert.deepStrictEqual(ev("s6"), [{ uid: "silvis-2026-12-11-cover@silvis-call", allDay: true, start: "20261211", end: "20261212", summary: "Silvis Day cover 8a-4p",
    desc: "08:00 " + DCV_ARROW + " 16:00 Fri (Central)\nPrimary: Fierce\nDay cover: Sarkar 8a-4p (Fierce keeps 7a-8a and 4p-7a)\nBackup: Philip" }], "Sarkar: Friday 8a-4p");
  assert.deepStrictEqual(dcvBrief(ev(null)), [
    ["silvis-2026-12-07-group@silvis-call", "20261207", "20261210", "P Fierce " + DCV_DOT + " D Acton 7a-5p " + DCV_DOT + " B Philip"],
    ["silvis-2026-12-10-group@silvis-call", "20261210", "20261211", "P Fierce " + DCV_DOT + " B Khan"],
    ["silvis-2026-12-11-group@silvis-call", "20261211", "20261212", "P Fierce " + DCV_DOT + " D Sarkar 8a-4p " + DCV_DOT + " B Philip"],
    ["silvis-2026-12-12-group@silvis-call", "20261212", "20261214", "P Fierce " + DCV_DOT + " B Philip"],
  ], "the group: the cover (who and when) is part of the run and of the title");
  assert.strictEqual(ev(null)[0].desc, "07:00 Mon " + DCV_ARROW + " 07:00 Thu (Central)\nPrimary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip");
  assert.strictEqual(ev(null)[1].desc, "07:00 Thu " + DCV_ARROW + " 07:00 Fri (Central)\nPrimary: Fierce\nBackup: Khan", "12/10, nobody covering: v8's three lines");
  const fierce = ev("s5");
  assert.deepStrictEqual(dcvBrief(fierce), [["silvis-2026-12-07-primary@silvis-call", "20261207", "20261214", "Silvis Primary"]], "the primary's week is ONE run, titled as always");
  assert.strictEqual(fierce[0].desc, "07:00 Mon 12/7 " + DCV_ARROW + " 07:00 Mon 12/14 (Central)\nPrimary: Fierce\nDay cover: 12/7-12/9 Acton 7a-5p (Fierce keeps 5p-7a), 12/10 none, 12/11 Sarkar 8a-4p (Fierce keeps 7a-8a and 4p-7a), 12/12-12/13 none\nBackup: 12/7-12/9 Philip, 12/10 Khan, 12/11-12/13 Philip");
  assert.deepStrictEqual(ev("s4").map((e) => [e.summary, e.start, e.end, e.desc.split("\n")[2]]), [["Silvis Backup", "20261207", "20261210", "Day cover: Acton 7a-5p (Fierce keeps 5p-7a)"], ["Silvis Backup", "20261211", "20261214", "Day cover: 12/11 Sarkar 8a-4p (Fierce keeps 7a-8a and 4p-7a), 12/12-12/13 none"]], "the backup reads who has the day part");
  assert.deepStrictEqual(ev("s1").map((e) => e.desc), ["07:00 Thu " + DCV_ARROW + " 07:00 Fri (Central)\nPrimary: Fierce\nBackup: Khan"], "Khan's 12/10 backup day: v8's words");
  assert.deepStrictEqual(ev("s2"), [], "Burchett holds nothing that week");
  // hours: the same on consecutive days merge, other hours start a new run (the title carries them); 7+ days name their dates
  const hrs = [dcvRow("2026-12-07", "s5", "s4", "s3"), dcvRow("2026-12-08", "s5", "s4", "s3"), dcvRow("2026-12-09", "s5", "s4", "s3", "07:00:00", "15:30:00")];
  assert.deepStrictEqual(dcvBrief(CSX.buildEvents(hrs, DCV_ROSTER, "s3")), [["silvis-2026-12-07-cover@silvis-call", "20261207", "20261209", "Silvis Day cover 7a-5p"], ["silvis-2026-12-09-cover@silvis-call", "20261209", "20261210", "Silvis Day cover 7a-3:30p"]]);
  assert.deepStrictEqual(dcvBrief(CSX.buildEvents(hrs, DCV_ROSTER, null)).map((x) => x[3]), ["P Fierce " + DCV_DOT + " D Acton 7a-5p " + DCV_DOT + " B Philip", "P Fierce " + DCV_DOT + " D Acton 7a-3:30p " + DCV_DOT + " B Philip"]);
  const all7 = DCV_WEEK.map((r) => dcvRow(r.day, "s5", "s4", "s3"));
  assert.strictEqual(CSX.buildEvents(all7, DCV_ROSTER, "s3")[0].desc.split("\n")[0], "07:00 " + DCV_ARROW + " 17:00 each day, Mon 12/7 " + DCV_ARROW + " Sun 12/13 (Central)", "seven days: dated, first day to LAST day");
  assert.strictEqual(CSX.coverTimesLine("2026-12-07", "2026-12-12", "07:00", "17:00"), "07:00 " + DCV_ARROW + " 17:00 each day, Mon " + DCV_ARROW + " Sat (Central)", "six days: weekdays only");
  // the app's own builder agrees, event for event (test/exports.test.js compares the files; this compares the answers)
  const sched = Object.fromEntries(DCV_WEEK.map((r) => [r.day, H20.dayRowToAssignment(r)]));
  [null, "s1", "s2", "s3", "s4", "s5", "s6"].forEach((id) => assert.deepStrictEqual(ev(id).map((e) => [e.uid, e.start, e.end, e.summary, e.desc]), H20.buildICSEvents(sched, id, DCV_ROSTER_LIST, {}).map((e) => [e.uid, e.start, e.end, e.summary, e.desc]), "the feed and helpers.js buildICSEvents agree for " + (id || "the group")));
});
check("P43 ship 2 (2) calendar-sync, ?timed=1: on a covered day the cover gets a timed event for his hours between the primary's and the backup's - 'Silvis Day cover Call[ - <Name>]', UID silvis-<day>-cover@silvis-call, 'Shift: 07:00 to 17:00 (Central)', its two stamps on the day's own date (CST and CDT, minutes kept) - and all three descriptions carry the Day cover line after Primary; the primary's event keeps 07:00 -> 07:00; a day without a cover is v8's two events", () => {
  if (!CSX) throw new Error("icsCore did not load");
  const t = CSX.buildTimedEvents([DCV_WEEK[0], DCV_WEEK[3]], DCV_ROSTER, null);
  assert.deepStrictEqual(t, [
    { uid: "silvis-2026-12-07-primary@silvis-call", allDay: false, start: "20261207T130000Z", end: "20261208T130000Z", summary: "Silvis Primary Call - Fierce", desc: "Primary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip\nShift: 07:00 to 07:00 next day (Central)" },
    { uid: "silvis-2026-12-07-cover@silvis-call", allDay: false, start: "20261207T130000Z", end: "20261207T230000Z", summary: "Silvis Day cover Call - Acton", desc: "Primary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip\nShift: 07:00 to 17:00 (Central)" },
    { uid: "silvis-2026-12-07-backup@silvis-call", allDay: false, start: "20261207T130000Z", end: "20261208T130000Z", summary: "Silvis Backup Call - Philip", desc: "Primary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip\nShift: 07:00 to 07:00 next day (Central)" },
    { uid: "silvis-2026-12-10-primary@silvis-call", allDay: false, start: "20261210T130000Z", end: "20261211T130000Z", summary: "Silvis Primary Call - Fierce", desc: "Primary: Fierce\nBackup: Khan\nShift: 07:00 to 07:00 next day (Central)" },
    { uid: "silvis-2026-12-10-backup@silvis-call", allDay: false, start: "20261210T130000Z", end: "20261211T130000Z", summary: "Silvis Backup Call - Khan", desc: "Primary: Fierce\nBackup: Khan\nShift: 07:00 to 07:00 next day (Central)" },
  ]);
  assert.deepStrictEqual(CSX.buildTimedEvents(DCV_WEEK, DCV_ROSTER, "s3").map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["silvis-2026-12-07-cover@silvis-call", "20261207T130000Z", "20261207T230000Z", "Silvis Day cover Call"],
    ["silvis-2026-12-08-cover@silvis-call", "20261208T130000Z", "20261208T230000Z", "Silvis Day cover Call"],
    ["silvis-2026-12-09-cover@silvis-call", "20261209T130000Z", "20261209T230000Z", "Silvis Day cover Call"],
  ], "the cover's own feed: his three days, no name in the title");
  assert.deepStrictEqual(CSX.buildTimedEvents(DCV_WEEK, DCV_ROSTER, "s6").map((e) => [e.uid, e.start, e.end, e.desc.split("\n")[3]]), [["silvis-2026-12-11-cover@silvis-call", "20261211T140000Z", "20261211T220000Z", "Shift: 08:00 to 16:00 (Central)"]], "8a-4p CST is 14:00Z to 22:00Z");
  const july = CSX.buildTimedEvents([dcvRow("2026-07-15", "s5", "s4", "s3", "08:30:00", "15:30:00")], DCV_ROSTER, "s3");
  assert.deepStrictEqual(july.map((e) => [e.start, e.end]), [["20260715T133000Z", "20260715T203000Z"]], "daylight time: 08:30 CDT is 13:30Z, 15:30 CDT 20:30Z - the minutes kept");
  // the two clock changes: both stamps of a cover lie after the 02:00 switch on the day's own date
  assert.deepStrictEqual(CSX.buildTimedEvents([dcvRow("2026-11-01", "s5", "s4", "s3")], DCV_ROSTER, "s3").map((e) => [e.start, e.end]), [["20261101T130000Z", "20261101T230000Z"]], "the fall-back Sunday: 07:00 and 17:00 are both CST");
  assert.deepStrictEqual(CSX.buildTimedEvents([dcvRow("2027-03-14", "s5", "s4", "s3")], DCV_ROSTER, "s3").map((e) => [e.start, e.end]), [["20270314T120000Z", "20270314T220000Z"]], "the spring-forward Sunday: both CDT");
  const ics = CSX.generateICS(CSX.buildTimedEvents([DCV_WEEK[0]], DCV_ROSTER, "s3"), "Silvis Call - Acton").replace(/\r\n[ \t]/g, "");
  assert.ok(ics.includes("UID:silvis-2026-12-07-cover@silvis-call\r\n") && ics.includes("\r\nDTSTART:20261207T130000Z\r\nDTEND:20261207T230000Z\r\nSUMMARY:Silvis Day cover Call\r\n"), "the cover's VEVENT: " + ics);
});
check("P43 ship 2 (2) calendar-sync: a row WITHOUT a cover gives the events it always gave - the older fixtures with the three columns added as nulls, and rows whose cover cannot stand (the primary himself, beside an open day or an outside cover), build exactly what the same rows build without the columns, for the group and for every surgeon, in both formats", () => {
  if (!CSX) throw new Error("icsCore did not load");
  const bare = (r) => ({ day: r.day, primary_id: r.primary_id, backup_id: r.backup_id, external_cover: r.external_cover });
  const nulls = (r) => Object.assign({}, bare(r), { day_cover_id: null, day_cover_start: null, day_cover_end: null });
  const groupRows = [row("2026-10-09", "s2", "s3"), row("2026-10-10", "s2", "s3"), row("2026-10-11", "s2", "s4"), row("2026-10-13", null, null), row("2026-10-14", null, "s1", "Lee"), row("2026-10-16", "s1", null), row("2026-10-19", null, null, "Lee")];
  // pin moved deliberately 12/4 evening (the swap, Prompt 44): the day's own backup as its cover is a SWAP that stands (the swap checks
  // below) - out of this list, which held it first (dcvRow("2026-12-07", "s5", "s4", "s4"))
  // review A (12/4 evening): a cover named as the backup that still cannot stand - beside an open day, beside an outside cover
  const cannot = [dcvRow("2026-12-08", "s5", "s4", "s5"), dcvRow("2026-12-09", null, "s4", "s3"), dcvRow("2026-12-10", null, "s4", "s3", null, null, "Atwell"), dcvRow("2026-12-11", null, "s4", "s4"), dcvRow("2026-12-12", null, "s4", "s4", null, null, "Atwell")];
  let n = 0;
  [["BLOCK_ROWS", BLOCK_ROWS, nulls], ["SILVIS_ROWS", SILVIS_ROWS, nulls], ["the group fixture", groupRows, nulls], ["covers that cannot stand", cannot, (r) => r], ["the covered week, covers taken out", DCV_WEEK, nulls]].forEach(([name, rows, withCols]) => {
    [null, "s1", "s2", "s3", "s4", "s5"].forEach((id) => {
      assert.deepStrictEqual(CSX.buildEvents(rows.map(withCols), DCV_ROSTER, id), CSX.buildEvents(rows.map(bare), DCV_ROSTER, id), name + ", all-day, " + (id || "group"));
      assert.deepStrictEqual(CSX.buildTimedEvents(rows.map(withCols), DCV_ROSTER, id), CSX.buildTimedEvents(rows.map(bare), DCV_ROSTER, id), name + ", timed, " + (id || "group"));
      n++;
    });
  });
  assert.strictEqual(n, 30);
  const text = JSON.stringify(CSX.buildEvents(cannot, DCV_ROSTER, null).concat(CSX.buildTimedEvents(cannot, DCV_ROSTER, null)));
  assert.ok(!/Day cover|-cover@| D Acton/.test(text), "a cover that cannot stand leaves no word and no event");
  // and v8's own captured output still stands: the ?timed=1 group feed of the 9/25 fixture (TIMED_V4_GROUP_SHA256, checked above)
});
// the REAL calendar-sync handler, types stripped, against a fake PostgREST: the read's select and the feed end to end
const CS_URL = "https://fake-calendar.supabase.test";
let CS_JS = null;
function csHandlerJs() {
  if (CS_JS) return CS_JS;
  const { stripTypeScriptTypes } = require("node:module");
  assert.strictEqual((csSrc.match(/^import /mg) || []).length, 0, "calendar-sync has no import (Deno.serve)");
  const orig = process.emitWarning;
  process.emitWarning = function (w, ...rest) { const t = typeof rest[0] === "string" ? rest[0] : rest[0] && rest[0].type; if (t === "ExperimentalWarning") return; return orig.call(process, w, ...rest); };
  try { CS_JS = stripTypeScriptTypes(csSrc); } finally { process.emitWarning = orig; }
  return CS_JS;
}
const CS_SELECT = "day,primary_id,backup_id,external_cover,day_cover_id,day_cover_start,day_cover_end";
async function csGet(w, query, nowIso) {
  let handler = null;
  const logs = [];
  const say = (...a) => logs.push(a.join(" "));
  const env = { SUPABASE_URL: CS_URL, SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-tests" };
  const Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  const fetchFake = async (url) => {
    const u = new URL(String(url));
    w.calls.push(u.pathname.replace(/^\/rest\/v1\//, "") + decodeURIComponent(u.search));
    const out = (x, status) => new Response(JSON.stringify(x), { status: status || 200, headers: { "Content-Type": "application/json" } });
    if (u.origin === CS_URL && u.pathname === "/rest/v1/call_schedule_data") return out([{ data: { roster: DCV_ROSTER_LIST, surgeonRules: {} } }]);
    if (u.origin === CS_URL && u.pathname === "/rest/v1/schedule_days") {
      const sel = u.searchParams.get("select") || "";
      if (w.noCoverColumns && /day_cover_/.test(sel)) return out({ code: "42703", details: null, hint: null, message: "column schedule_days.day_cover_id does not exist" }, 400);
      return out(w.days.map((r) => Object.fromEntries(sel.split(",").map((c) => [c, r[c] === undefined ? null : r[c]]))));
    }
    throw new Error("the fake does not serve " + u.href);
  };
  new Function("Deno", "fetch", "console", "Date", csHandlerJs())(Deno, fetchFake, { log: say, warn: say, error: say, info: say }, erFakeDate(nowIso || "2026-12-04T18:00:00Z"));
  assert.strictEqual(typeof handler, "function", "the handler registered with Deno.serve");
  const res = await handler({ method: "GET", url: CS_URL + "/functions/v1/calendar-sync" + (query || ""), headers: new Headers() });
  return { status: res.status, type: res.headers.get("Content-Type"), text: await res.text(), logs };
}
acheck("P43 ship 2 (2) the REAL calendar-sync handler: its ONE schedule read names the three cover columns (select=" + CS_SELECT + "), and the feed it serves from rows picked by that select carries the cover - the cover's own feed 'Silvis Day cover 7a-5p', the group's title with the D part (the middle dot as UTF-8), ?timed=1 the cover's timed event; a database WITHOUT the columns (the read a 400) is a 502 with no calendar - a subscription keeps its last good copy, never a feed that silently drops the covers", async () => {
  const mk = (over) => Object.assign({ days: DCV_WEEK.map((r) => Object.assign({}, r)), calls: [] }, over || {});
  const w1 = mk(), r1 = await csGet(w1, "?surgeon=BDA");
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 200));
  assert.ok(/^text\/calendar/.test(r1.type) && r1.text.startsWith("BEGIN:VCALENDAR\r\n"), "a calendar");
  const reads = w1.calls.filter((c) => c.startsWith("schedule_days"));
  assert.strictEqual(reads.length, 1, "one schedule read: " + JSON.stringify(w1.calls));
  assert.ok(reads[0].startsWith("schedule_days?select=" + CS_SELECT + "&day=gte."), "the read names the three cover columns: " + reads[0]);
  const u1 = r1.text.replace(/\r\n[ \t]/g, "");
  assert.ok(u1.includes("UID:silvis-2026-12-07-cover@silvis-call\r\n") && u1.includes("\r\nDTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261210\r\nSUMMARY:Silvis Day cover 7a-5p\r\n"), "Acton's cover run: " + u1.slice(0, 600));
  assert.strictEqual((u1.match(/BEGIN:VEVENT/g) || []).length, 1, "his one event");
  const rg = await csGet(mk(), "");
  assert.ok(rg.status === 200 && rg.text.replace(/\r\n[ \t]/g, "").includes("SUMMARY:P Fierce " + DCV_DOT + " D Acton 7a-5p " + DCV_DOT + " B Philip\r\n"), "the group feed names the cover in the title");
  const rt = await csGet(mk(), "?surgeon=BDA&timed=1");
  assert.ok(rt.status === 200 && rt.text.replace(/\r\n[ \t]/g, "").includes("\r\nDTSTART:20261207T130000Z\r\nDTEND:20261207T230000Z\r\nSUMMARY:Silvis Day cover Call\r\n"), "?timed=1: the cover's timed event");
  // a week nobody covers: the feed of the same rows with null columns - no cover word at all
  const rb = await csGet(mk({ days: DCV_WEEK.map((r) => Object.assign({}, r, { day_cover_id: null, day_cover_start: null, day_cover_end: null })) }), "");
  assert.ok(rb.status === 200 && !/Day cover| D Acton|-cover@/.test(rb.text.replace(/\r\n[ \t]/g, "")), "no cover in the rows: no cover in the feed");
  // revision ad not applied (or rolled back): the read is a 400 - a 502, never a feed without the covers
  const w4 = mk({ noCoverColumns: true }), r4 = await csGet(w4, "?surgeon=NF");
  assert.strictEqual(r4.status, 502, r4.text.slice(0, 200));
  assert.ok(/^application\/json/.test(r4.type) && !/BEGIN:VCALENDAR/.test(r4.text) && /schedule_days read failed: HTTP 400/.test(r4.text) && /"upstream_status":400/.test(r4.text), "a JSON error naming the read: " + r4.text.slice(0, 240));
  assert.strictEqual(w4.calls.filter((c) => c.startsWith("schedule_days")).length, 1, "the refused read is not sent again without the columns");
});
check("P43 ship 2 (2) calendar-sync source pins: the handler's read is the one line with the seven columns; DayRow carries the three; the header records v8 as deployed (the flip) and names v9 on base v8 - prepared, NOT deployed - with the README record; the feed still reads no note and writes nothing; the file is ASCII", () => {
  assert.strictEqual(csSrc.split("schedule_days?select=").length - 1, 1, "one schedule read");
  assert.ok(csSrc.includes("`schedule_days?select=" + CS_SELECT + "&day=gte.${readFrom}&day=lte.${to}&order=day.asc`,"), "the read's columns");
  assert.ok(/interface DayRow \{[^}]*day_cover_id: string \| null;[^}]*day_cover_start: string \| null;[^}]*day_cover_end: string \| null;[^}]*\}/.test(csSrc), "DayRow names the three columns");
  const head = csSrc.slice(0, csSrc.indexOf("\nconst SUPABASE_URL"));
  assert.ok(/^\/\/ TOKEN RACE RETRY \(2026-10-26; v8 - deployed 2026-10-27 03:30:11 UTC by Faraz; edge-functions\/README\.md$/m.test(head) && !/v8 on base v7 - prepared/.test(head), "the retry paragraph records v8 as deployed 2026-10-27 03:30:11 UTC (the flip at this source change)");
  assert.ok(/^\/\/ THE DAY COVER \(Prompt 43, the second ship - Faraz 2026-12-03; v9 on base v8 - prepared, NOT deployed; edge-functions\/README\.md$/m.test(head) && /^\/\/ section 3 "2026-12-04 - the day cover in the calendars, the reminder and the digest"\)/m.test(head), "the new paragraph: v9 on base v8 - prepared, NOT deployed");
  assert.strictEqual(head.split("prepared, NOT deployed").length - 1, 1, "exactly one pending change in the header");
  assert.notStrictEqual(sha256Of("edge-functions/calendar-sync/index.ts"), RETRY_DEPLOYED_SHA256["calendar-sync"], "the source is no longer the deployed v8 (it carries the day cover)");
  // pin kept deliberately 12/5 (the deploy's record step): the prepared v9 is the deployed v9 (2026-12-05 15:21:25 UTC) -
  // DAY_COVER_DEPLOYED_SHA256 (it was DAY_COVER_PREPARED_SHA256; the message read "... is the PREPARED v9 - the file
  // deploy-day-cover-functions-r2.sh stages")
  assert.strictEqual(sha256Of("edge-functions/calendar-sync/index.ts"), DAY_COVER_DEPLOYED_SHA256["calendar-sync"], "edge-functions/calendar-sync/index.ts is the deployed v9 (2026-12-05) - the file deploy-day-cover-functions-r2.sh staged");
  assert.ok(!/external_cover,note|,note&/.test(csSrc) && !/method:\s*"(POST|PATCH|DELETE|PUT)"/.test(csSrc), "still no note read and no write");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(csSrc), "the source is ASCII");
});

/* ---- daily-reminder v13 ---- */
const DCV_NAMES = { s1: "Khan", s2: "Burchett", s3: "Acton", s4: "Philip", s5: "Fierce", s6: "Sarkar" };
const dcvName = (id) => (id ? (DCV_NAMES[id] || id) : "OPEN");
const DCV_MON = "2026-12-07";
const DCV_DAY_ROW = { day: DCV_MON, primary_id: "s5", backup_id: "s4", external_cover: null, note: null, day_cover_id: "s3", day_cover_start: "07:00:00", day_cover_end: "17:00:00" };
const DCV_FRI_ROW = { day: "2026-12-11", primary_id: "s5", backup_id: "s4", external_cover: null, note: null, day_cover_id: "s6", day_cover_start: "08:00:00", day_cover_end: "16:00:00" };
const DCV_BARE_ROW = { day: "2026-12-10", primary_id: "s5", backup_id: "s1", external_cover: null, note: null, day_cover_id: null, day_cover_start: null, day_cover_end: null };
let RP2 = null;
check("P43 ship 2 (3) daily-reminder: the plain-JS '@reminderWords' block (no type annotation, no I/O, no e-mail flag, no address) evaluates beside '@dayCover' and defines reminderDay, reminderOnCall, reminderSubjectRole, reminderSplitParts, reminderFollowerSplitLine and reminderSplitLine; reminderDay puts tomorrow in words (the two labels as v12's, the cover from dcOfRow) and reminderOnCall lists who is reminded - the primary and the backup first, in v12's order, then the day cover; a day without a cover is v12's two entries", () => {
  if (!RW) throw new Error("the @dayCover / @reminderWords blocks did not load");
  const b = zBlock(drSrc, "daily-reminder", "reminderWords");
  plainJs(b, "daily-reminder @reminderWords");
  const code = b.replace(/\/\/[^\n]*/g, "");
  assert.ok(!/\bfetch\(|\bDeno\.|\brest\(|\bconsole\./.test(code), "no I/O inside the block - the handler does it");
  assert.ok(!/_email|_push|reminder_hour/.test(code), "the words never read a switch or an hour");
  assert.ok(dcvAt(drSrc, "// @dayCover-mirror-end") < dcvAt(drSrc, "// @reminderWords-start") && dcvAt(drSrc, "// @reminderWords-end") < dcvAt(drSrc, "// @reminderPush-start"), "'@dayCover', then '@reminderWords', then '@reminderPush'");
  const day = RW.reminderDay(DCV_DAY_ROW, dcvName);
  assert.deepStrictEqual(day, { primary: "Fierce", backup: "Philip", cover: { id: "s3", name: "Acton", hours: "7a-5p", keeps: "5p-7a" } });
  assert.deepStrictEqual(RW.reminderOnCall(DCV_DAY_ROW, day), [{ person_id: "s5", role: "primary", otherLabel: "Philip" }, { person_id: "s4", role: "backup", otherLabel: "Fierce" }, { person_id: "s3", role: "cover", otherLabel: "Fierce" }], "primary, backup, then the cover");
  assert.deepStrictEqual(RW.reminderDay(DCV_FRI_ROW, dcvName).cover, { id: "s6", name: "Sarkar", hours: "8a-4p", keeps: "7a-8a and 4p-7a" });
  // a day without a cover: v12's labels and v12's two entries, whatever shape the row has
  const bare = RW.reminderDay(DCV_BARE_ROW, dcvName);
  assert.deepStrictEqual(bare, { primary: "Fierce", backup: "Khan", cover: null });
  assert.deepStrictEqual(RW.reminderOnCall(DCV_BARE_ROW, bare), [{ person_id: "s5", role: "primary", otherLabel: "Khan" }, { person_id: "s1", role: "backup", otherLabel: "Fierce" }]);
  const old = { day: "2026-10-11", primary_id: null, backup_id: "s5", external_cover: "Dr. Outside" };
  assert.deepStrictEqual(RW.reminderDay(old, dcvName), { primary: "Dr. Outside (external cover)", backup: "Fierce", cover: null }, "an outside primary: v12's label; a row without the columns: no cover");
  assert.deepStrictEqual(RW.reminderOnCall(old, RW.reminderDay(old, dcvName)), [{ person_id: "s5", role: "backup", otherLabel: "Dr. Outside (external cover)" }]);
  assert.deepStrictEqual(RW.reminderOnCall({ primary_id: null, backup_id: null }, RW.reminderDay({ primary_id: null, backup_id: null }, dcvName)), [], "nobody on call: nobody reminded");
  // a cover that cannot stand is nobody's reminder (dcOfRow): an open day
  const asBackup = Object.assign({}, DCV_DAY_ROW, { day_cover_id: "s4" }), openDay = Object.assign({}, DCV_DAY_ROW, { primary_id: null });
  // pin moved deliberately 12/4 evening (the swap, Prompt 44): the day's own backup as its cover is a SWAP - the cover stands, marked
  // swap, and the backup is reminded ONCE, as the cover (it read ["primary", "backup"] - no cover - before)
  const swapDay = RW.reminderDay(asBackup, dcvName);
  assert.deepStrictEqual(swapDay.cover, { id: "s4", name: "Philip", hours: "7a-5p", keeps: "5p-7a", swap: true }, "a swap day's cover carries swap: true");
  assert.ok(!("swap" in day.cover), "a cover that is no swap carries no swap key (the answer keeps its shape)");
  assert.deepStrictEqual(RW.reminderOnCall(asBackup, swapDay), [{ person_id: "s5", role: "primary", otherLabel: "Philip" }, { person_id: "s4", role: "cover", otherLabel: "Fierce" }], "a swap day: the primary, then the cover once - no backup entry");
  assert.deepStrictEqual(RW.reminderOnCall(openDay, RW.reminderDay(openDay, dcvName)).map((o) => o.role), ["backup"]);
  assert.deepStrictEqual([RW.reminderSubjectRole("primary"), RW.reminderSubjectRole("backup"), RW.reminderSubjectRole("cover")], ["Silvis PRIMARY", "Silvis BACKUP", "the Silvis DAY COVER"]);
  assert.deepStrictEqual([RW.reminderSubjectRole("primary", true), RW.reminderSubjectRole("cover", true), RW.reminderSubjectRole("cover", false)], ["Silvis PRIMARY", "the Silvis DAY COVER and BACKUP", "the Silvis DAY COVER"], "the swap reaches the cover's subject only");
  assert.strictEqual(RW.rwWhen("2026-12-07"), "Mon 12/7");
});
check("P43 ship 2 (3) daily-reminder: the words of a covered day - each of the three reads who has which hours, in the e-mail's sentence (reminderSplitParts: the role bold in the accent colour, the names bold), a follower's line (reminderFollowerSplitLine) and the phone line (reminderSplitLine, at most 180 characters); a cover that starts after the handoff gives the primary both ends ('7a-8a and 4p-7a')", () => {
  if (!RW) throw new Error("the @dayCover / @reminderWords blocks did not load");
  const day = RW.reminderDay(DCV_DAY_ROW, dcvName), fri = RW.reminderDay(DCV_FRI_ROW, dcvName);
  const say = (parts) => parts.map((p) => p[0]).join("");
  assert.strictEqual(say(RW.reminderSplitParts("primary", day)), "Tomorrow you are on Silvis PRIMARY call, 5p-7a; the day cover is Acton (7a-5p) and the backup is Philip.");
  assert.strictEqual(say(RW.reminderSplitParts("cover", day)), "Tomorrow you are the Silvis DAY COVER, 7a-5p; the primary is Fierce (5p-7a) and the backup is Philip.");
  assert.strictEqual(say(RW.reminderSplitParts("backup", day)), "Tomorrow you are on Silvis BACKUP call (07:00 to 07:00 next day); the primary is Fierce (5p-7a) and the day cover is Acton (7a-5p).");
  assert.strictEqual(say(RW.reminderSplitParts("primary", fri)), "Tomorrow you are on Silvis PRIMARY call, 7a-8a and 4p-7a; the day cover is Sarkar (8a-4p) and the backup is Philip.");
  ["primary", "cover", "backup"].forEach((role) => {
    const parts = RW.reminderSplitParts(role, day);
    assert.deepStrictEqual(parts.filter((p) => p[1] === 2).map((p) => p[0]), [role === "cover" ? "Silvis DAY COVER" : "Silvis " + role.toUpperCase() + " call"], role + ": the role is the one accent part");
    assert.strictEqual(parts.filter((p) => p[1] === 1).length, 2, role + ": the two other names are bold");
    assert.ok(parts.every((p) => typeof p[0] === "string" && [0, 1, 2].indexOf(p[1]) >= 0), role + ": text + weight");
  });
  assert.strictEqual(RW.reminderFollowerSplitLine("Fierce", "primary", DCV_MON, day), "Reminder: Dr. Fierce is on primary call at Silvis tomorrow (Mon 12/7), 5p-7a - day cover Acton (7a-5p), backup Philip");
  assert.strictEqual(RW.reminderFollowerSplitLine("Acton", "cover", DCV_MON, day), "Reminder: Dr. Acton is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p - primary Fierce (5p-7a), backup Philip");
  assert.strictEqual(RW.reminderFollowerSplitLine("Philip", "backup", DCV_MON, day), "Reminder: Dr. Philip is on backup call at Silvis tomorrow (Mon 12/7), 07:00 to 07:00 - primary Fierce (5p-7a), day cover Acton (7a-5p)");
  assert.strictEqual(RW.reminderSplitLine("primary", DCV_MON, day), "Tomorrow (Mon 12/7) you are on Silvis primary call, 5p-7a - day cover Acton (7a-5p), backup Philip.");
  assert.strictEqual(RW.reminderSplitLine("cover", DCV_MON, day), "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p - primary Fierce (5p-7a), backup Philip.");
  assert.strictEqual(RW.reminderSplitLine("backup", DCV_MON, day), "Tomorrow (Mon 12/7) you are on Silvis backup call, 07:00 to 07:00 - primary Fierce (5p-7a), day cover Acton (7a-5p).");
  ["primary", "cover", "backup"].forEach((role) => [day, fri].forEach((d) => assert.ok(Array.from(RW.reminderSplitLine(role, "2026-12-11", d)).length <= 180 && Array.from(RW.reminderFollowerSplitLine("Burchett", role, "2026-12-11", d)).length <= 180, role + ": the phone lines fit the 180-character body")));
  // nobody is "he" or "she" in any of them
  const all = ["primary", "cover", "backup"].map((r) => say(RW.reminderSplitParts(r, day)) + " " + RW.reminderFollowerSplitLine("X", r, DCV_MON, day) + " " + RW.reminderSplitLine(r, DCV_MON, day)).join(" ");
  assert.ok(!/\b(he|she|his|her|him)\b/i.test(all), "no pronoun in the reminder's words");
});
check("P43 ship 2 (3) daily-reminder: reminderPushPlan with the day in words - a covered day is THREE entries (primary, backup, cover), each with its own tag (silvis-reminder-<yyyymmdd>-cover fits sw.js's rule) and the split day's lines; the cover is pushed at HIS hour on HIS shift_reminders_push, his followers at theirs; a day without a cover - or a call without the day - plans exactly what v12 planned, and a 'cover' entry without a cover in the day is no entry", () => {
  RP2 = new Function(blockOf(drSrc, "daily-reminder", "logRedact") + blockOf(drSrc, "daily-reminder", "followers") + blockOf(drSrc, "daily-reminder", "dayCover") + zBlock(drSrc, "daily-reminder", "reminderWords") + zBlock(drSrc, "daily-reminder", "pushPlan") + zBlock(drSrc, "daily-reminder", "reminderPush") +
    "\nreturn { reminderPushPlan, reminderPushPayload, reminderPushTag, reminderDay, reminderOnCall, followerIndex, followerReminderPlan };")();
  const day = RP2.reminderDay(DCV_DAY_ROW, dcvName), on = RP2.reminderOnCall(DCV_DAY_ROW, day);
  const A = { a3: p30Id("a3a3a3a3"), a5: p30Id("a5a5a5a5"), a4: p30Id("a4a4a4a4") }, F = { fa: p30Id("faaaaaaa"), fb: p30Id("fbbbbbbb") };
  const profiles = [{ id: F.fa, role: "viewer", person_id: null, email: "fa@example.org", display_name: null, follows: ["s3"] }, { id: F.fb, role: "coordinator", person_id: null, email: "fb@example.org", display_name: null, follows: ["s5", "s3"] }];
  const followers = RP2.followerIndex(profiles, [{ person_id: null, profile_id: F.fb, reminder_hour_central: 20 }]);
  const plan = (hour, prefs) => RP2.reminderPushPlan(on, DCV_MON, DCV_NAMES, prefs || {}, { s3: [A.a3], s5: [A.a5], s4: [A.a4] }, followers, RP2.followerReminderPlan(followers, on, hour, 17), hour, 17, day);
  const p17 = plan(17);
  assert.deepStrictEqual(p17.map((e) => [e.role, e.surgeon, e.tag]), [["primary", "s5", "silvis-reminder-20261207-primary"], ["backup", "s4", "silvis-reminder-20261207-backup"], ["cover", "s3", "silvis-reminder-20261207-cover"]]);
  assert.ok(p17.every((e) => P30_SW_TAG.test(e.tag)) && new Set(p17.map((e) => e.tag)).size === 3, "three tags, each fits sw.js's rule");
  assert.deepStrictEqual(p17.map((e) => e.line), ["primary", "backup", "cover"].map((r) => RW.reminderSplitLine(r, DCV_MON, day)), "the split day's phone lines");
  assert.deepStrictEqual(p17.map((e) => e.followerLine), [["Fierce", "primary"], ["Philip", "backup"], ["Acton", "cover"]].map(([n, r]) => RW.reminderFollowerSplitLine(n, r, DCV_MON, day)), "the split day's follower lines");
  assert.deepStrictEqual(p17.map(zTk), [["person:s5"], ["person:s4"], ["person:s3", "follower:faaaaaaa"]], "17:00: the three persons, and the cover's follower at his (default) hour - fb's hour is 20");
  assert.deepStrictEqual(plan(20).map(zTk), [["follower:fbbbbbbb"], [], ["follower:fbbbbbbb"]], "20:00: fb follows the primary AND the cover - one notice per role");
  const off = plan(17, { s3: { person_id: "s3", shift_reminders_push: false } });
  assert.deepStrictEqual([zTk(off[2]), zSk(off[2])], [["follower:faaaaaaa"], ["person:s3"]], "the cover's own switch off: he is skipped, his follower is not");
  assert.deepStrictEqual(plan(9, { s3: { person_id: "s3", reminder_hour_central: 9 } }).map(zTk), [[], [], ["person:s3"]], "the cover's own hour");
  const pay = RP2.reminderPushPayload(p17[2], p17[2].targets[0]), fpay = RP2.reminderPushPayload(p17[2], p17[2].targets[1]);
  assert.deepStrictEqual(pay, { v: 1, title: "Silvis Call", body: "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p - primary Fierce (5p-7a), backup Philip.", tag: "silvis-reminder-20261207-cover", tab: "myschedule" });
  assert.deepStrictEqual(fpay, { v: 1, title: "Silvis Call (following Dr. Acton)", body: "Reminder: Dr. Acton is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p - primary Fierce (5p-7a), backup Philip", tag: "silvis-reminder-20261207-cover", tab: "myschedule" });
  // a day without a cover: with the day in words, with a cover-less day, and without the tenth argument - the same plan
  const bare = RP2.reminderDay(DCV_BARE_ROW, dcvName), onB = RP2.reminderOnCall(DCV_BARE_ROW, bare);
  const nine = RP2.reminderPushPlan(onB, "2026-12-10", DCV_NAMES, {}, { s5: [A.a5] }, [], [], 17, 17);
  assert.deepStrictEqual(RP2.reminderPushPlan(onB, "2026-12-10", DCV_NAMES, {}, { s5: [A.a5] }, [], [], 17, 17, bare), nine, "a cover-less day in words changes nothing");
  assert.deepStrictEqual(nine.map((e) => [e.role, e.tag, e.line]), [["primary", "silvis-reminder-20261210-primary", "Tomorrow (Thu 12/10) you are on Silvis primary call, 07:00 to 07:00 - backup Khan."], ["backup", "silvis-reminder-20261210-backup", "Tomorrow (Thu 12/10) you are on Silvis backup call, 07:00 to 07:00 - primary Fierce."]], "v12's two entries, tags and words");
  if (RP) assert.deepStrictEqual(RP.reminderPushPlan(Z_ON, Z_DAY, Z_NAMES, {}, {}, [], [], 17, 17), RP2.reminderPushPlan(Z_ON, Z_DAY, Z_NAMES, {}, {}, [], [], 17, 17, { primary: "Burchett", backup: "Khan", cover: null }), "the older fixture: the same plan with and without the day");
  assert.deepStrictEqual(RP2.reminderPushPlan([{ person_id: "s3", role: "cover", otherLabel: "Fierce" }], DCV_MON, DCV_NAMES, {}, {}, [], [], 17, 17), [], "a cover entry with no day: no entry");
  assert.deepStrictEqual(RP2.reminderPushPlan([{ person_id: "s3", role: "cover", otherLabel: "Fierce" }], DCV_MON, DCV_NAMES, {}, {}, [], [], 17, 17, bare), [], "a cover entry beside a cover-less day: no entry");
  assert.deepStrictEqual([RP2.reminderPushTag(DCV_MON, "primary"), RP2.reminderPushTag(DCV_MON, "cover"), RP2.reminderPushTag(DCV_MON, "backup"), RP2.reminderPushTag(DCV_MON, "night")], ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-cover", "silvis-reminder-20261207-backup", "silvis-reminder-20261207-primary"]);
});
// Sun 12/6 17:00 CST (the default reminder hour) - tomorrow is Mon 12/7, Fierce primary, Acton the day cover 7a-5p, Philip backup
const DCV_AT17 = "2026-12-06T23:00:00Z";
const DCV_Z = { a5: p30Id("c5c5c5c5"), a3: p30Id("c3c3c3c3"), a4: p30Id("c4c4c4c4"), fa: p30Id("faf0f0f0"), fb: p30Id("fbf0f0f0") };
const dcvZWorld = (over) => zWorld(Object.assign({
  day: Object.assign({}, DCV_DAY_ROW),
  profiles: [
    { id: DCV_Z.a5, role: "surgeon", person_id: "s5", email: "s5@example.org", display_name: null, follows: [] },
    { id: DCV_Z.a3, role: "surgeon", person_id: "s3", email: "s3@example.org", display_name: null, follows: [] },
    { id: DCV_Z.a4, role: "surgeon", person_id: "s4", email: "s4@example.org", display_name: null, follows: [] },
    { id: DCV_Z.fa, role: "viewer", person_id: null, email: "fa@example.org", display_name: "Follower A", follows: ["s3"] },
    { id: DCV_Z.fb, role: "coordinator", person_id: null, email: "fb@example.org", display_name: null, follows: ["s5", "s3"] },
  ],
  prefs: [], pickDay: true, htmls: [],
}, over || {}));
const dcvText = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
acheck("P43 ship 2 (3) the REAL daily-reminder handler at 17:00 Central on the eve of a covered day: its one schedule read names the three cover columns, THREE people are reminded - the primary and the backup first, in v12's order, then the day cover - each e-mail saying who has which hours (the cover's subject 'you are the Silvis DAY COVER'), a follower of the cover reads the cover's line (no '07:00 to 07:00' tail), the phones get three tags and the cover's device his own words; the answer names role 'cover'; no address, no words in the answer's push part or a log", async () => {
  const { env } = await zEnv();
  const w = dcvZWorld();
  const keys = await zDevices(w, [[DCV_Z.a3, "c-s3"], [DCV_Z.fa, "c-fa"]]);
  const r = await zCall(zHandler(env, w, DCV_AT17), {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.ok(w.calls.some((c) => c === "GET " + Z_URL + "/rest/v1/schedule_days?select=day,primary_id,backup_id,external_cover,note,day_cover_id,day_cover_start,day_cover_end&day=eq." + DCV_MON), "the read names the three cover columns: " + w.calls.filter((c) => /schedule_days/.test(c)).join(" | "));
  assert.deepStrictEqual([r.body.date_tomorrow, r.body.on_call, r.body.sent, r.body.failed], [DCV_MON, 3, 3, 0]);
  assert.deepStrictEqual(r.body.results, [{ person_id: "s5", role: "primary", status: "sent" }, { person_id: "s4", role: "backup", status: "sent" }, { person_id: "s3", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(w.mails, [
    { to: "s5@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) you are Silvis PRIMARY" },
    { to: "s4@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) you are Silvis BACKUP" },
    { to: "s3@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) you are the Silvis DAY COVER" },
    { to: "fa@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Acton is the Silvis DAY COVER" },
    { to: "fb@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Fierce is Silvis PRIMARY" },
    { to: "fb@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Acton is the Silvis DAY COVER" },
  ], "the two holders' e-mails first and second, as in v12; the cover's third; then the followers'");
  const body = w.htmls.map((m) => dcvText(m.html));
  assert.ok(body[0].includes("Hi Fierce , Tomorrow you are on Silvis PRIMARY call , 5p-7a; the day cover is Acton (7a-5p) and the backup is Philip ."), "the primary's e-mail: " + body[0].slice(0, 300));
  assert.ok(body[2].includes("Hi Acton , Tomorrow you are the Silvis DAY COVER , 7a-5p; the primary is Fierce (5p-7a) and the backup is Philip ."), "the cover's e-mail: " + body[2].slice(0, 300));
  assert.ok(body[1].includes("Hi Philip , Tomorrow you are on Silvis BACKUP call (07:00 to 07:00 next day); the primary is Fierce (5p-7a) and the day cover is Acton (7a-5p)."), "the backup's e-mail: " + body[1].slice(0, 300));
  assert.ok(w.htmls[2].html.includes("<strong style=\"color:#1a6fa8;\">Silvis DAY COVER</strong>") && w.htmls[2].html.includes("<strong>Fierce</strong>") && w.htmls[2].html.includes("<strong>Philip</strong>"), "the role in the accent colour, the names bold");
  assert.ok(body[3].includes("Hi Follower A , Reminder: Dr. Acton is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p - primary Fierce (5p-7a), backup Philip.") && !/07:00 to 07:00 next day/.test(body[3]), "a follower of the cover: the line, and no 07:00 to 07:00 tail: " + body[3].slice(0, 300));
  assert.ok(body[4].includes("Reminder: Dr. Fierce is on primary call at Silvis tomorrow (Mon 12/7), 5p-7a - day cover Acton (7a-5p), backup Philip."), "a follower of the primary: " + body[4].slice(0, 300));
  assert.ok(w.htmls.every((m) => !/\b(he|she|his|her|him) keeps\b|, who keeps/.test(m.html)), "no pronoun for anybody");
  assert.deepStrictEqual(r.body.followers.results, [{ follower: "faf0f0f0", surgeon: "s3", role: "cover", status: "sent" }, { follower: "fbf0f0f0", surgeon: "s5", role: "primary", status: "sent" }, { follower: "fbf0f0f0", surgeon: "s3", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(r.body.followers.sample, { subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Acton is the Silvis DAY COVER", line: "Reminder: Dr. Acton is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p - primary Fierce (5p-7a), backup Philip" });
  assert.deepStrictEqual(r.body.push.tags, ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-backup", "silvis-reminder-20261207-cover"]);
  assert.deepStrictEqual(r.body.push.results, [{ person_id: "s5", role: "primary", status: "skipped_no_device" }, { person_id: "s4", role: "backup", status: "skipped_no_device" }, { person_id: "s3", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(await zDecoded(w, keys, "c-s3"), [{ v: 1, title: "Silvis Call", body: "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p - primary Fierce (5p-7a), backup Philip.", tag: "silvis-reminder-20261207-cover", tab: "myschedule" }], "the cover's phone");
  assert.deepStrictEqual(await zDecoded(w, keys, "c-fa"), [{ v: 1, title: "Silvis Call (following Dr. Acton)", body: "Reminder: Dr. Acton is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p - primary Fierce (5p-7a), backup Philip", tag: "silvis-reminder-20261207-cover", tab: "myschedule" }], "his follower's phone");
  p30NoSecrets(w, r, keys);
  assert.ok(!/Tomorrow \(|Reminder: Dr\.|day cover,/.test(JSON.stringify(r.body.push) + w.logs.join("\n")), "the words never reach the answer's push part or a log line");
  assert.ok(w.logs.some((l) => l === "[daily-reminder] tomorrow on-call: s5=primary, s4=backup, s3=cover"), "the on-call log line: " + w.logs.filter((l) => /on-call/.test(l)).join(" | "));
  assert.ok(!/@example\.org/.test(r.text), "no address in the answer");
});
acheck("P43 ship 2 (3) the REAL daily-reminder handler: the dry run of a covered day composes all three and sends nothing (results role 'cover', the push plan's three tags); a name is escaped in the e-mail; a database WITHOUT the cover columns (the read a 400) answers 502 and reminds nobody - never a reminder that silently leaves the cover out; and a day without a cover is reminded exactly as a row without the three columns is (the same answer, the same mails, word for word)", async () => {
  const { env } = await zEnv();
  // the dry run
  const w1 = dcvZWorld();
  await zDevices(w1, [[DCV_Z.a3, "d-s3"]]);
  const r1 = await zCall(zHandler(env, w1, DCV_AT17), { dryRun: true });
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 300));
  assert.deepStrictEqual(r1.body.results, [{ person_id: "s5", role: "primary", status: "dry_run_composed" }, { person_id: "s4", role: "backup", status: "dry_run_composed" }, { person_id: "s3", role: "cover", status: "dry_run_composed" }]);
  assert.deepStrictEqual([r1.body.push.dry_run, r1.body.push.tags, r1.body.push.composed], [true, ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-backup", "silvis-reminder-20261207-cover"], 1]);
  assert.deepStrictEqual([w1.mails.length, w1.pushes.length, w1.patches.length, w1.deletes.length], [0, 0, 0, 0], "nothing sent, nothing written");
  assert.ok(zLike(ZR_DRY_LIKE, r1.text), "the dry run's answer still matches the README's read-back pattern: " + r1.text.slice(0, 80));
  // a name is data: escaped in the cover's e-mail and in the primary's (which names him)
  const w2 = dcvZWorld({ roster: Object.entries(Object.assign({}, DCV_NAMES, { s3: "A<b>&Co" })).map(([id, name]) => ({ id, name, code: "X" })) });
  const r2 = await zCall(zHandler(env, w2, DCV_AT17), {});
  assert.strictEqual(r2.status, 200, r2.text.slice(0, 300));
  assert.ok(w2.htmls[0].html.includes("the day cover is <strong>A&lt;b&gt;&amp;Co</strong> (7a-5p)") && w2.htmls[2].html.includes("Hi <strong>A&lt;b&gt;&amp;Co</strong>") && w2.htmls.every((m) => !m.html.includes("A<b>&Co")), "escaped in the e-mails");
  // revision ad not applied (or rolled back): the read is a 400 - a 502, nobody reminded
  const w3 = dcvZWorld({ noCoverColumns: true });
  const r3 = await zCall(zHandler(env, w3, DCV_AT17), {});
  assert.strictEqual(r3.status, 502, r3.text.slice(0, 300));
  assert.ok(/schedule_days GET failed: HTTP 400/.test(r3.body.error) && r3.body.upstream_status === 400, "the answer names the refused read: " + r3.text.slice(0, 240));
  assert.deepStrictEqual([w3.mails.length, w3.pushes.length], [0, 0], "nobody reminded");
  assert.strictEqual(w3.calls.filter((c) => /schedule_days/.test(c)).length, 1, "the refused read is not sent again without the columns");
  // a day without a cover: the row with null columns (picked by the select) and the same row without the columns - the same run
  const bareDay = { day: DCV_MON, primary_id: "s5", backup_id: "s4", external_cover: null, note: "harness note" };
  const wA = dcvZWorld({ day: Object.assign({}, bareDay, { day_cover_id: null, day_cover_start: null, day_cover_end: null }) });
  const wB = dcvZWorld({ day: Object.assign({}, bareDay), pickDay: false });
  const rA = await zCall(zHandler(env, wA, DCV_AT17), {}), rB = await zCall(zHandler(env, wB, DCV_AT17), {});
  assert.strictEqual(rA.status, 200, rA.text.slice(0, 300));
  assert.strictEqual(rA.text, rB.text, "the same answer");
  assert.deepStrictEqual(wA.mails, wB.mails, "the same mails");
  assert.deepStrictEqual(wA.htmls, wB.htmls, "word for word");
  assert.deepStrictEqual(wA.mails.map((m) => m.subject), ["Call reminder - tomorrow (Monday, Dec 7) you are Silvis PRIMARY", "Call reminder - tomorrow (Monday, Dec 7) you are Silvis BACKUP", "Call reminder - tomorrow (Monday, Dec 7) Dr. Fierce is Silvis PRIMARY"], "v12's three mails: the two holders and fb, who follows the primary");
  assert.ok(dcvText(wA.htmls[0].html).includes("Tomorrow you are on Silvis PRIMARY call (07:00 to 07:00 next day); the backup is Philip .") && dcvText(wA.htmls[2].html).includes("Reminder: Dr. Fierce is on primary call at Silvis tomorrow (Mon 12/7), backup Philip (07:00 to 07:00 next day)."), "v12's words");
  assert.deepStrictEqual(rA.body.push.tags, ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-backup"], "v12's two tags");
});
// review B (12/4): the cover's own settings row - his hour and his e-mail switch - read for him and nobody else
acheck("P43 ship 2 (3) the REAL daily-reminder handler: the cover's OWN settings are his - with his e-mail at 20:00 and switched off, at 17:00 his e-mail is skipped_wrong_hour (the holders' and the followers' go at theirs) and his phone waits; at 20:00 his e-mail is skipped_off while his phone is pushed (push on), and the holders are skipped_wrong_hour; a cover with no account is skipped_no_email and skipped_no_device", async () => {
  const { env } = await zEnv();
  const AT20 = "2026-12-07T02:00:00Z";   // Sun 12/6 20:00 CST
  const mk = () => dcvZWorld({ prefs: [{ person_id: "s3", reminder_hour_central: 20, shift_reminders_email: false }] });
  const w1 = mk();
  await zDevices(w1, [[DCV_Z.a3, "own-s3"]]);
  const r1 = await zCall(zHandler(env, w1, DCV_AT17), {});
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 300));
  assert.deepStrictEqual(r1.body.results, [{ person_id: "s5", role: "primary", status: "sent" }, { person_id: "s4", role: "backup", status: "sent" }, { person_id: "s3", role: "cover", status: "skipped_wrong_hour", user_hour: 20 }], "17:00: his own hour");
  assert.deepStrictEqual(w1.mails.map((m) => m.to), ["s5@example.org", "s4@example.org", "fa@example.org", "fb@example.org", "fb@example.org"], "17:00: the holders' e-mails and the followers' (their own hour) - never the cover's");
  assert.strictEqual(w1.pushes.length, 0, "17:00: his phone waits for his hour");
  const w2 = mk();
  const k2 = await zDevices(w2, [[DCV_Z.a3, "own-s3"]]);
  const r2 = await zCall(zHandler(env, w2, AT20), {});
  assert.strictEqual(r2.status, 200, r2.text.slice(0, 300));
  assert.deepStrictEqual(r2.body.results, [{ person_id: "s5", role: "primary", status: "skipped_wrong_hour", user_hour: 17 }, { person_id: "s4", role: "backup", status: "skipped_wrong_hour", user_hour: 17 }, { person_id: "s3", role: "cover", status: "skipped_off" }], "20:00: his e-mail is off");
  assert.deepStrictEqual(w2.mails, [], "20:00: no e-mail at all");
  assert.deepStrictEqual(await zDecoded(w2, k2, "own-s3"), [{ v: 1, title: "Silvis Call", body: "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p - primary Fierce (5p-7a), backup Philip.", tag: "silvis-reminder-20261207-cover", tab: "myschedule" }], "20:00: his phone, at his hour, his push switch on");
  const w3 = dcvZWorld();
  w3.profiles = w3.profiles.filter((p) => p.person_id !== "s3");
  const r3 = await zCall(zHandler(env, w3, DCV_AT17), {});
  assert.strictEqual(r3.status, 200, r3.text.slice(0, 300));
  assert.deepStrictEqual([r3.body.results[2], r3.body.push.results.find((x) => x.role === "cover")], [{ person_id: "s3", role: "cover", status: "skipped_no_email" }, { person_id: "s3", role: "cover", status: "skipped_no_device" }], "no account: no address, no device");
  assert.deepStrictEqual(w3.mails.slice(0, 2).map((m) => m.to), ["s5@example.org", "s4@example.org"], "the holders are reminded as before");
});
// review B (12/4): one device in two or three roles of a covered day - each later role reads the device rows as the one before
// left them (reminderPushRefresh after every role, the cover's included)
acheck("P43 ship 2 (3) the REAL daily-reminder handler: one device in two or three roles of a covered day - a follower of the backup and the cover, and one of all three: a 410 device is sent to once and removed once (the later roles find no device); a device failing in every role counts on from the row the role before wrote (3 -> 4 -> 5; 2 -> 3 -> 4 -> 5)", async () => {
  const { env } = await zEnv();
  const fc = { id: p30Id("fcf0f0f0"), role: "viewer", person_id: null, email: "fc@example.org", display_name: null, follows: ["s4", "s3"] };
  const fd = { id: p30Id("fdf0f0f0"), role: "viewer", person_id: null, email: "fd@example.org", display_name: null, follows: ["s5", "s4", "s3"] };
  const cases = [
    ["two-410", fc, 410, 0, (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 1, "one request to the gone device, never a second");
      assert.strictEqual(w.deletes.length, 1, "one DELETE");
      assert.strictEqual(r.body.push.removed, 1, "removed 1 (not 2)");
      assert.deepStrictEqual(r.body.push.followers.filter((f) => f.follower === "fcf0f0f0"), [{ follower: "fcf0f0f0", via: ["s4"], role: "backup", status: "gone" }, { follower: "fcf0f0f0", via: ["s3"], role: "cover", status: "skipped_no_device" }], "the cover's role finds no device");
    }],
    ["two-500", fc, [500, 500], 3, (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 2, "one request per role");
      assert.deepStrictEqual(w.patches.map((p) => p.body.fail_count), [4, 5], "3 -> 4 -> 5 (not 4 twice)");
    }],
    ["three-410", fd, 410, 0, (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 1, "one request");
      assert.strictEqual(w.deletes.length, 1, "one DELETE");
      assert.deepStrictEqual(r.body.push.followers.filter((f) => f.follower === "fdf0f0f0").map((f) => [f.role, f.status]), [["primary", "gone"], ["backup", "skipped_no_device"], ["cover", "skipped_no_device"]], "the later roles find no device");
    }],
    ["three-500", fd, [500, 500, 500], 2, (w, r, ep) => {
      assert.strictEqual(w.pushes.filter((p) => p.endpoint === ep).length, 3, "one request per role");
      assert.deepStrictEqual(w.patches.map((p) => p.body.fail_count), [3, 4, 5], "2 -> 3 -> 4 -> 5");
    }],
  ];
  for (const [label, f, st, fail, judge] of cases) {
    const w = dcvZWorld();
    w.profiles.push(Object.assign({}, f));
    await zDevices(w, [[f.id, "tri-" + label, st, fail]]);
    const r = await zCall(zHandler(env, w, DCV_AT17), {});
    assert.strictEqual(r.status, 200, label + ": " + r.text.slice(0, 200));
    judge(w, r, p30Fcm("tri-" + label));
  }
});
check("P43 ship 2 (3) daily-reminder source pins: the reminder's read is the one line with the eight columns; the modes open-shifts and offers read no cover; buildReminder keeps v12's sentence, byte for byte, as the arm of a day without a cover; '@followers', '@webPush', '@pushPlan' and the device glue are still send-notification's (send-notification itself is untouched: the deployed v13)", () => {
  assert.ok(drSrc.includes("rest(`schedule_days?select=day,primary_id,backup_id,external_cover,note,day_cover_id,day_cover_start,day_cover_end&day=eq.${tomorrow}`),"), "the reminder's read");
  assert.strictEqual(drSrc.split("day_cover_id,day_cover_start,day_cover_end").length - 1, 1, "one read names the cover columns");
  ["async function runOpenShifts(", "async function runOffers("].forEach((fn) => { const at = drSrc.indexOf(fn), body = drSrc.slice(at, drSrc.indexOf("\n}\n", at)); assert.ok(at > 0 && !/day_cover|dcOfRow|reminderDay/.test(body), fn + " reads no cover"); });
  const br = drSrc.slice(drSrc.indexOf("function buildReminder("), drSrc.indexOf("// Prompt 20 F3: the day-before reminder worded for a FOLLOWER"));
  assert.ok(br.includes("    : `Tomorrow you are on <strong style=\"color:#1a6fa8;\">Silvis ${ROLE} call</strong> (07:00 to 07:00 next day);\n          the ${otherRole} is <strong>${escHtml(opts.otherLabel)}</strong>.`;"), "v12's sentence, kept whole for a day without a cover");
  // pin moved deliberately 12/4 evening (the swap, Prompt 44): reminderSubjectRole takes the swap too (it read reminderSubjectRole(opts.role))
  assert.ok(br.includes("    : `Call reminder - tomorrow (${opts.dayLabel}) you are Silvis ${ROLE}`;") && br.includes("    ? `Call reminder - tomorrow (${opts.dayLabel}) you are ${reminderSubjectRole(opts.role, !!opts.day.cover.swap)}`"), "v12's subject for a day without a cover; the split day's from reminderSubjectRole");
  assert.ok(br.includes("          Hi <strong>${escHtml(opts.name)}</strong>,<br><br>\n          ${sentence}\n        </p>"), "the sentence stands where v12's did");
  assert.ok(br.includes("reminderSplitParts(opts.role, opts.day).map((p: any) => p[1] === 2 ? `<strong style=\"color:#1a6fa8;\">${escHtml(p[0])}</strong>` : p[1] === 1 ? `<strong>${escHtml(p[0])}</strong>` : escHtml(p[0])).join(\"\")"), "every part of the split sentence is escaped");
  ["followers", "logRedact", "restRetry"].forEach((tag) => assert.strictEqual(blockOf(drSrc, "daily-reminder", tag), blockOf(snSrc, "send-notification", tag), "@" + tag + " is still send-notification's, byte for byte"));
  ["webPush", "pushPlan"].forEach((tag) => assert.strictEqual(zBlock(drSrc, "daily-reminder", tag), zBlock(snSrc, "send-notification", tag), "@" + tag + " is still send-notification's, byte for byte"));
  assert.strictEqual(sha256Of("edge-functions/send-notification/index.ts"), RETRY_DEPLOYED_SHA256["send-notification"], "send-notification is untouched: the deployed v13");
  // pin moved deliberately 12/16 (A9, the gap weeks): east-feed-refresh changed for its own reason - the prepared v4, which the
  // day cover does not touch (it read EAST_LISTS_DEPLOYED_SHA256, "untouched: the deployed v3"); kept intent: the second ship
  // changed no other function - east-feed-refresh is pinned byte for byte to its own newest version; pin kept deliberately 12/16
  // (the deploy's record step): that v4 is deployed - GAP_WEEKS_DEPLOYED_SHA256
  assert.strictEqual(sha256Of("edge-functions/east-feed-refresh/index.ts"), GAP_WEEKS_DEPLOYED_SHA256, "east-feed-refresh is its own deployed v4 (the gap weeks), untouched by the day cover");
  assert.ok(!/day_cover|dayCover/.test(erSrc), "east-feed-refresh reads no cover");
});

/* ---- office-notifications v9 ---- */
const dcvOnDays = (covers) => [
  { day: "2026-12-01", primary_id: "s2", backup_id: "s3", external_cover: null, day_cover_id: null, day_cover_start: null, day_cover_end: null },
  { day: "2026-12-02", primary_id: "s4", backup_id: "s1", external_cover: null, day_cover_id: null, day_cover_start: null, day_cover_end: null },
].concat(covers);
const dcvOnBase = (days) => ({ v: 2, days: Object.assign({ "2026-12-01": { p: "s2", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null } }, days), vacations: { s3: [["2026-12-20", "2026-12-27"]] }, vacSource: "time_off", window: { from: "2026-11-23", to: "2027-12-28" }, captured_at: "2026-11-23T11:00:04.000Z" });
const dcvCov = (day, c, s, e, p, b) => ({ day, primary_id: p || "s5", backup_id: b === undefined ? "s4" : b, external_cover: null, day_cover_id: c, day_cover_start: c ? (s || "07:00:00") : null, day_cover_end: c ? (e || "17:00:00") : null });
const DCV_LI = (from, to) => "<li>Day cover: <span style=\"color:#a05010;\">" + from + "</span> &rarr; <span style=\"color:#1a8040;\">" + to + "</span></li>";
acheck("P43 ship 2 (4) the REAL office-notifications handler: the digest reports a day cover set since the last notice on a line of its own - 'Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)' - against a baseline v8 wrote (no cover in it: still a usable baseline, never a silent first run); the dry run composes it and writes nothing; the live digest mails it and writes a baseline whose covered days carry d ('s3|07:00|17:00') while every other day is { p, b, x } exactly as v8 wrote it; the next digest over that baseline has nothing to report", async () => {
  const covers = [dcvCov("2026-12-07", "s3"), dcvCov("2026-12-08", "s3"), dcvCov("2026-12-11", "s6", "08:00:00", "16:00:00")];
  const base = dcvOnBase({ "2026-12-07": { p: "s5", b: "s4", x: null }, "2026-12-08": { p: "s5", b: "s4", x: null }, "2026-12-11": { p: "s5", b: "s4", x: null } });
  const mk = (over) => onWorld(Object.assign({ days: dcvOnDays(covers), baseline: JSON.parse(JSON.stringify(base)), pickDays: true, htmls: [] }, over || {}));
  const w1 = mk(), r1 = await onCall(w1, { mode: "digest", dryRun: true });
  assert.strictEqual(r1.status, 200, r1.text.slice(0, 300));
  assert.ok(r1.body.dryRun === true && r1.body.would_send === 2 && r1.body.total_day_changes === 3 && !r1.body.first_run, "a usable baseline, three changes: " + r1.text.slice(0, 200));
  assert.deepStrictEqual(r1.body.affected_surgeons, ["Acton", "Fierce", "Sarkar"], "the covers and the primary whose hours changed");
  const html = r1.body.sample.html;
  assert.ok(html.includes("<strong>Mon Dec 7</strong><ul style=\"margin:2px 0 0;padding-left:16px;\">" + DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)") + "</ul>"), "Monday's line: " + html.slice(html.indexOf("Mon Dec 7") - 20, html.indexOf("Mon Dec 7") + 400));
  assert.ok(html.includes("<strong>Fri Dec 11</strong><ul style=\"margin:2px 0 0;padding-left:16px;\">" + DCV_LI("no day cover", "Sarkar 8a-4p (Fierce keeps 7a-8a and 4p-7a)") + "</ul>"), "Friday's line");
  assert.deepStrictEqual([w1.mails.length, w1.states.length], [0, 0], "a dry run sends and writes nothing");
  const w2 = mk(), r2 = await onCall(w2, { mode: "digest" });
  assert.strictEqual(r2.status, 200, r2.text.slice(0, 300));
  assert.deepStrictEqual([r2.body.sent, r2.body.failed, r2.body.snapshot_updated, w2.mails.length, w2.states.length], [2, 0, true, 2, 1]);
  assert.ok(w2.htmls.every((m) => m.html.includes(DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)"))), "the mail carries the line");
  const snap = w2.states[0].snapshot;
  assert.strictEqual(snap.v, 2, "the baseline's version is still 2");
  assert.deepStrictEqual(snap.days, {
    "2026-12-01": { p: "s2", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null },
    "2026-12-07": { p: "s5", b: "s4", x: null, d: "s3|07:00|17:00" }, "2026-12-08": { p: "s5", b: "s4", x: null, d: "s3|07:00|17:00" }, "2026-12-11": { p: "s5", b: "s4", x: null, d: "s6|08:00|16:00" },
  }, "d only on a covered day; every other day exactly { p, b, x }");
  assert.ok(Object.values(snap.days).filter((d) => !d.d).every((d) => JSON.stringify(Object.keys(d)) === "[\"p\",\"b\",\"x\"]"), "a day without a cover carries no d key at all");
  const w3 = mk({ baseline: snap }), r3 = await onCall(w3, { mode: "digest" });
  assert.ok(r3.status === 200 && r3.body.message === "No changes since last digest" && r3.body.sent === 0 && w3.mails.length === 0, "the same covers over the new baseline: nothing to report - " + r3.text.slice(0, 160));
});
acheck("P43 ship 2 (4) the REAL office-notifications handler: a cover CHANGED (the hours, or who), REMOVED, and removed with the day's primary (the database clears a cover when the primary changes - the lines stand Primary, Day cover, Backup, the old side naming the old primary); a cover whose id is not in the roster is excluded and counted, never printed; the day's own backup as its cover is a swap that stands (12/4 evening, Prompt 44 - its line names who backs up when); rebaseline and publish write the covers into the baseline, and the publish mail prints the app's own cover item as it is", async () => {
  const run = async (days, baseDays, body, opts) => { const w = onWorld({ days: dcvOnDays(days), baseline: dcvOnBase(baseDays), pickDays: true, htmls: [] }); const r = await onCall(w, body || { mode: "digest", dryRun: true }, opts); return { w, r, html: r.body && r.body.sample ? r.body.sample.html : "" }; };
  const B = (d, p, b) => ({ p: p || "s5", b: b === undefined ? "s4" : b, x: null, d });
  const hours = await run([dcvCov("2026-12-07", "s3", "08:00:00", "16:00:00")], { "2026-12-07": B("s3|07:00|17:00") });
  assert.ok(hours.html.includes(DCV_LI("Acton 7a-5p (Fierce keeps 5p-7a)", "Acton 8a-4p (Fierce keeps 7a-8a and 4p-7a)")) && hours.r.body.total_day_changes === 1, "the hours changed: " + hours.r.text.slice(0, 200));
  const who = await run([dcvCov("2026-12-07", "s6")], { "2026-12-07": B("s3|07:00|17:00") });
  assert.ok(who.html.includes(DCV_LI("Acton 7a-5p (Fierce keeps 5p-7a)", "Sarkar 7a-5p (Fierce keeps 5p-7a)")), "another surgeon covers");
  assert.deepStrictEqual(who.r.body.affected_surgeons, ["Acton", "Sarkar", "Fierce"]);
  const gone = await run([dcvCov("2026-12-07", null)], { "2026-12-07": B("s3|07:00|17:00") });
  assert.ok(gone.html.includes(DCV_LI("Acton 7a-5p (Fierce keeps 5p-7a)", "no day cover")), "the cover removed");
  const moved = await run([dcvCov("2026-12-07", null, null, null, "s2", "s1")], { "2026-12-07": B("s3|07:00|17:00") });
  const li = (role, from, to) => "<li>" + role + ": <span style=\"color:#a05010;\">" + from + "</span> &rarr; <span style=\"color:#1a8040;\">" + to + "</span></li>";
  assert.ok(moved.html.includes(li("Primary", "Fierce", "Burchett") + DCV_LI("Acton 7a-5p (Fierce keeps 5p-7a)", "no day cover") + li("Backup", "Philip", "Khan")), "the primary changed and the cover went with it: Primary, Day cover, Backup - " + moved.html.slice(moved.html.indexOf("Mon Dec 7"), moved.html.indexOf("Mon Dec 7") + 600));
  assert.strictEqual(moved.r.body.total_day_changes, 3);
  const same = await run([dcvCov("2026-12-07", "s3")], { "2026-12-07": B("s3|07:00|17:00") });
  assert.ok(same.r.body.message === "No changes since last digest", "the same cover: no change");
  // review C (12/4): the same cover set again beside a NEW primary (the database clears a cover with its primary, so this took a
  // second write): its line says who keeps the night now - Primary, then Day cover, then nothing for the unchanged backup
  const reset = await run([dcvCov("2026-12-07", "s3", null, null, "s2")], { "2026-12-07": B("s3|07:00|17:00") });
  assert.ok(reset.html.includes(li("Primary", "Fierce", "Burchett") + DCV_LI("Acton 7a-5p (Fierce keeps 5p-7a)", "Acton 7a-5p (Burchett keeps 5p-7a)") + "</ul>") && reset.r.body.total_day_changes === 2, "the cover set again beside a new primary: " + reset.html.slice(reset.html.indexOf("Mon Dec 7"), reset.html.indexOf("Mon Dec 7") + 600));
  assert.deepStrictEqual(reset.r.body.affected_surgeons, ["Fierce", "Burchett", "Acton"], "both primaries and the cover");
  // review C (12/4): a cover change dropped because the primary who keeps the rest beside it is off the roster says so in its
  // log line - "keeps" names that primary on each side that has a cover (null on a side without one)
  const offP = await run([dcvCov("2026-12-08", "s3", null, null, "s9")], { "2026-12-08": B(undefined) });
  assert.ok(offP.r.body.excluded.day_changes_dropped === 2 && !/s9|Acton/.test(offP.html), "the primary's change and the cover's both dropped: " + offP.r.text.slice(0, 200));
  assert.ok(offP.w.logs.includes("[digest] EXCLUDED dayCover change on 2026-12-08 with id outside the roster (old=null new=s3 keeps old=null new=s9)"), "the log names the off-roster primary who keeps the rest: " + offP.w.logs.filter((l) => /EXCLUDED/.test(l)).join(" | "));
  // an id outside the roster: excluded and counted - never a raw id in the office's inbox
  const odd = await run([dcvCov("2026-12-07", "s99"), dcvCov("2026-12-08", "s3")], { "2026-12-07": B(undefined), "2026-12-08": B(undefined) });
  assert.ok(odd.r.body.total_day_changes === 1 && odd.r.body.excluded.day_changes_dropped === 1 && !/s99/.test(odd.html) && odd.html.includes(DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)")), "the stray cover is dropped, the good one printed: " + odd.r.text.slice(0, 240));
  // a baseline value that is not the cover's shape is read as no cover, never guessed at
  const junk = await run([dcvCov("2026-12-07", "s3")], { "2026-12-07": B("s3 seven to five") });
  assert.ok(junk.html.includes(DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)")), "a malformed d reads as no cover");
  // pin moved deliberately 12/4 evening (the swap, Prompt 44): the day's own backup as its cover is a SWAP that stands - reported on the
  // Day cover line with who backs up when, the backup unchanged (it read "No changes since last digest" - no cover - before)
  const asSwap = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B(undefined) });
  assert.ok(asSwap.html.includes(DCV_LI("no day cover", "Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)")) && asSwap.r.body.total_day_changes === 1, "the day's backup as its cover is a swap: " + asSwap.r.text.slice(0, 240));
  // rebaseline (the cron path) writes the covers
  const rb = await run([dcvCov("2026-12-07", "s3")], { "2026-12-07": B(undefined) }, { mode: "rebaseline" });
  assert.ok(rb.r.status === 200 && rb.w.mails.length === 0 && rb.w.states.length === 1 && rb.w.states[0].snapshot.days["2026-12-07"].d === "s3|07:00|17:00", "rebaseline keeps the cover: " + rb.r.text.slice(0, 160));
  // publish (a scheduler session): the app's own cover item printed as it stands, and the baseline it writes carries the cover -
  // so the next digest does not report it again
  const nameOf = (id) => DCV_NAMES[id] || id;
  const before = H20.dayRowToAssignment({ day: "2026-12-07", primary_id: "s5", backup_id: "s4" }), after = H20.dayRowToAssignment(dcvCov("2026-12-07", "s3"));
  const diff = H20.diffScheduleDays({ "2026-12-07": before }, { "2026-12-07": after });
  assert.deepStrictEqual(diff.map((c) => c.role), ["dayCover"], "the app's diff: one day cover change");
  const item = H20.officePublishChange(diff[0], nameOf, before, after);
  const pub = await run([dcvCov("2026-12-07", "s3")], { "2026-12-07": B(undefined) }, { mode: "publish", period_label: "Dec 7 - Dec 13", changes: [item], change_lines: [H20.formatDayChange(diff[0], nameOf)], groups: H20.describePublishDiff(diff, nameOf) }, { jwt: "jwt-scheduler" });
  assert.strictEqual(pub.r.status, 200, pub.r.text.slice(0, 300));
  assert.deepStrictEqual([pub.r.body.changes_rendered, pub.r.body.changes_dropped, pub.r.body.sent, pub.w.states.length], [1, 0, 2, 1]);
  assert.ok(pub.w.htmls[0].html.includes(li("Primary", "no day cover", "Acton 7a-5p (day cover), then Fierce")), "the publish mail prints the app's item: " + pub.w.htmls[0].html.slice(pub.w.htmls[0].html.indexOf("Changes in this publish"), pub.w.htmls[0].html.indexOf("Changes in this publish") + 500));
  // pin moved deliberately 12/16 (office-notifications v10, what the office was told): a complete publish moves the baseline only
  // for what its e-mail showed in a form read back exactly - the app sends a day cover as prose (a primary item of display
  // strings), never parsed, so the covered day stays as the baseline had it and the next digest reports the cover once more: the
  // office reads it twice, never not at all (it read: the baseline the publish writes carries the cover, and the digest after it
  // reports nothing). Kept intent: the publish mail prints the app's item, and once a digest has told the office, nothing again
  assert.deepStrictEqual([pub.r.body.complete, pub.r.body.snapshot_updated, pub.r.body.projected], [true, true, { advanced: 0, skipped: 1 }], "a complete publish moves the baseline - the covered day skipped: " + pub.r.text.slice(0, 200));
  assert.ok(pub.w.states[0].snapshot.days["2026-12-07"] && pub.w.states[0].snapshot.days["2026-12-07"].d === undefined, "the covered day stays as the baseline had it");
  const after2 = onWorld({ days: dcvOnDays([dcvCov("2026-12-07", "s3")]), baseline: pub.w.states[0].snapshot, pickDays: true, htmls: [] });
  const again = await onCall(after2, { mode: "digest" });
  assert.ok(again.status === 200 && again.body.total_day_changes === 1 && after2.mails.length === 2 && /Day cover: /.test(after2.htmls.map((m) => m.html).join("")) && after2.states.length === 1, "the digest after that publish reports the cover once more: " + again.text.slice(0, 200));
  const after3 = onWorld({ days: dcvOnDays([dcvCov("2026-12-07", "s3")]), baseline: after2.states[0].snapshot, pickDays: true });
  assert.strictEqual((await onCall(after3, { mode: "digest", dryRun: true })).body.message, "No changes since last digest", "and after that digest, nothing more");
});
acheck("P43 ship 2 (4) the REAL office-notifications handler: its schedule read names the three cover columns (rows picked by the select carry the cover into the digest); a database WITHOUT them (the read a 400) answers 502 - nothing sent and the baseline untouched, never a digest that silently leaves the covers out; a schedule without a cover is diffed and stored exactly as before", async () => {
  const days = dcvOnDays([dcvCov("2026-12-07", "s3")]), base = dcvOnBase({ "2026-12-07": { p: "s5", b: "s4", x: null } });
  const w0 = onWorld({ days, baseline: JSON.parse(JSON.stringify(base)), noCoverColumns: true });
  const r0 = await onCall(w0, { mode: "digest" });
  assert.strictEqual(r0.status, 502, r0.text.slice(0, 300));
  assert.ok(/schedule_days read failed|schedule_days GET failed|HTTP 400/.test(r0.body.error) && r0.body.upstream_status === 400, "the answer names the refused read: " + r0.text.slice(0, 240));
  assert.deepStrictEqual([w0.mails.length, w0.states.length], [0, 0], "nothing sent, the baseline untouched");
  assert.strictEqual(w0.calls.filter((c) => c === "GET schedule_days").length, 1, "the refused read is not sent again without the columns");
  assert.ok(onSrc.includes("rest(`schedule_days?select=day,primary_id,backup_id,external_cover,day_cover_id,day_cover_start,day_cover_end&day=gte.${from}&day=lte.${to}&order=day.asc`),") && onSrc.split("day_cover_id,day_cover_start,day_cover_end").length - 1 === 1, "the one read with the seven columns");
  // rows WITHOUT the columns (the fake's older shape) are no covers: nothing to report against the same baseline
  const w1 = onWorld({ days: days.map((r) => ({ day: r.day, primary_id: r.primary_id, backup_id: r.backup_id, external_cover: r.external_cover })), baseline: JSON.parse(JSON.stringify(base)) });
  assert.strictEqual((await onCall(w1, { mode: "digest", dryRun: true })).body.message, "No changes since last digest");
  // the older world (Tue 12/1 Khan -> Burchett) with the three columns as nulls: the digest and the baseline v8's
  const w2 = onWorld({ days: onWorld().days.map((r) => Object.assign({}, r, { day_cover_id: null, day_cover_start: null, day_cover_end: null })), pickDays: true, htmls: [] });
  const w3 = onWorld({ htmls: [] });
  const r2 = await onCall(w2, { mode: "digest" }), r3 = await onCall(w3, { mode: "digest" });
  assert.strictEqual(r2.text, r3.text, "the same answer with and without the null columns");
  assert.deepStrictEqual(w2.htmls, w3.htmls, "the same mails");
  const strip = (s) => Object.assign({}, s, { captured_at: "x" });
  assert.deepStrictEqual(strip(w2.states[0].snapshot), strip(w3.states[0].snapshot), "the same baseline");
  assert.deepStrictEqual(w2.states[0].snapshot.days, { "2026-12-01": { p: "s2", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null } }, "v8's day shape, to the key");
  assert.ok(!/Day cover|day cover/.test(w2.htmls[0].html), "no cover word in a digest without one");
  assert.ok(/return \{ v: 2, days, vacations, vacSource: "time_off", window: \{ from, to \}, captured_at: new Date\(\)\.toISOString\(\) \};/.test(onSrc), "buildCurrent still writes v: 2");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(onSrc), "the source is ASCII");
});

/* ---- the record: README section 3 (PREPARED, NOT deployed), its rows, sections 5 and 7, and the docs ---- */
const DCV_SEC = String.fromCharCode(0xa7);
const DCV_TITLE = "2026-12-04 - the day cover in the calendars, the reminder and the digest";
function dcvRecord() {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("### " + DCV_TITLE + " (calendar-sync v9, daily-reminder v13, office-notifications v9; Prompt 43, the second ship)"), j = s3.indexOf("\n### ", i + 10);
  assert.ok(i > 0, "section 3 has the record");
  return { s3, rec: s3.slice(i, j < 0 ? undefined : j) };
}
check("P43 ship 2 (5): edge-functions/README.md - section 3's '" + DCV_TITLE + "' is followed only by gap 6's record (12/7) and reads DEPLOYED 2026-12-05 15:21:30 UTC by Faraz (the three version steps, the script; the observed paragraphs - the deploy, the proof and the first hourly runs): why; the change per function (the shared '@dayCover' reading; the cover's events and the Day cover line; the third reminder and its words; the digest's line, the baseline's d and its version 2); a day without a cover unchanged; what the first runs do; the order (revision ad first, applied; not from :50 to :05; the client's calendar file either side); the deploy script and what it checks (the three deployed versions' bytes, the columns read first, DEPLOY, --no-verify-jwt --use-api, the live checks); the proof (pg_net, the Vault secret, both dry runs' own answers) and the rollback, both ways; ASCII, no machine path", () => {
  const { s3, rec } = dcvRecord(), flat = rec.replace(/\s+/g, " ");
  // pin moved deliberately 12/7 (gap 6): the prepared v14's record follows this one (it read "and is the last of section 3"); kept
  // intent: the record follows the v8 record, and only the records listed after it come after it
  const GAP6_TITLE = "### 2026-12-07 - the offers mode asks only those whose call dates meet the period (daily-reminder v14; gap 6 of the 2027 project)";
  // pin moved deliberately 12/16 (A9, the gap weeks): the prepared v4's record follows gap 6's (it read "gap 6's record alone
  // follows it (the last of section 3)"); kept intent: the record follows the v8 record, and only the records listed after it
  // come after it, in their order
  // pin moved deliberately 12/16 (office-notifications v10, what the office was told): its record follows A9's (it read "A9's the
  // last of section 3"); kept intent: the record follows the v8 record, and only the records listed after it come after it
  assert.ok(s3.indexOf("### " + DCV_TITLE) > s3.indexOf("### 2026-11-28 - the body fails closed (office-notifications v8)") && s3.indexOf("\n" + GAP6_TITLE) > s3.indexOf("\n### " + DCV_TITLE) && s3.indexOf("\n" + A9_TITLE) > s3.indexOf("\n" + GAP6_TITLE) && s3.indexOf("\n" + OFFICE_TOLD_TITLE) > s3.indexOf("\n" + A9_TITLE) && s3.indexOf("\n" + DST_TITLE) > s3.indexOf("\n" + OFFICE_TOLD_TITLE) && s3.lastIndexOf("\n### ") === s3.indexOf("\n" + DST_TITLE) && s3.slice(s3.indexOf("\n### " + DCV_TITLE) + 1).split("\n### ").length === 5, "the record follows the v8 record, and gap 6's record, A9's, v10's and then G3's alone follow it (G3's the last of section 3)");
  // pin moved deliberately 12/4 evening (built again on top of Prompt 44): the status names the second branch (it read "...his go to
  // start it 12/4) - NOT deployed." before)
  // pin moved deliberately 12/5 (the deploy's record step): PREPARED -> DEPLOYED, and the observed paragraph from the log; it read
  // "*Status: PREPARED 2026-12-04 by Claude Code on branch `p43-ship2` (Faraz 12/3, Prompt 43 part D; his go to start it 12/4), and
  // built again that evening on top of Prompt 44 - the swap - on branch `p43-ship2-swap` (his go) - NOT deployed. `calendar-sync`
  // v8 -> v9, `daily-reminder` v12 -> v13 and `office-notifications` v8 -> v9 go out together with Faraz's
  // `deploy-day-cover-functions-r2.sh` (...); the paragraphs below are the plan as prepared.*" and required no DEPLOYED status and
  // no observed paragraph
  // pin moved deliberately 12/5 (the proof's record step): the status names both observed paragraphs; it read "... the paragraphs below
  // are the plan as prepared, then the observed paragraph (the deploy).*"
  assert.ok(flat.includes("*Status: DEPLOYED 2026-12-05 15:21:30 UTC by Faraz (`deploy-day-cover-functions-r2.sh`, log `deploy-day-cover-functions-20261205T152037Z.log`, DEPLOYED AND VERIFIED): `calendar-sync` v8 -> v9, `office-notifications` v8 -> v9 and `daily-reminder` v12 -> v13.") && flat.includes("the paragraphs below are the plan as prepared, then the observed paragraphs (the deploy; the proof and the first hourly runs).*") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-12-05 15:21:30 UTC by Faraz");
  const iDcOb = flat.indexOf("**Observed** (deploy, 2026-12-05 - the logs, the PASTE THIS BACK block Faraz pasted back and Claude Code's own first try, read again by Claude Code).");
  assert.ok(iDcOb > 0 && iDcOb < flat.indexOf("Rollback: section 7 (the three backups the script took are the deployed v8, v12 and v8)."), "the observed paragraph, before the rollback line");
  const dcOb = flat.slice(iDcOb);
  [
    "Claude Code first tried the deploy on Faraz's go in chat (14:15:03Z, log `deploy-day-cover-functions-20261205T141503Z.log`): its `--dry-run` stopped at step 1 - `functions list` failed with nothing on its error stream (the log holds that stream; the script keeps the CLI's standard output, which it did not print); Claude Code then found no CLI token in that session's environment and no login file under its `~/.supabase`, and read no further. Nothing was read from the project or deployed by that try.",
    "Faraz then ran the script on branch main at `c061691`: the dry run (`deploy-day-cover-functions-20261205T151901Z.log`, 15:19:01Z) - nothing deployed, the three live copies the deployed versions. The real run started 15:20:37Z.",
    "Step 0: the three repo files the pinned hashes (`" + DAY_COVER_DEPLOYED_SHA256["calendar-sync"].slice(0, 12) + "...`, `" + DAY_COVER_DEPLOYED_SHA256["office-notifications"].slice(0, 12) + "...`, `" + DAY_COVER_DEPLOYED_SHA256["daily-reminder"].slice(0, 12) + "...`)",
    "Step 1: the three ACTIVE, `verify_jwt` false - `calendar-sync` v8, `office-notifications` v8, `daily-reminder` v12 (updated 2026-10-27 03:30:11, 2026-11-28 17:54:16 and 2026-11-28 15:41:28 UTC: the versions of the records).",
    "Step 3: the backups in the workdir's `backup-day-cover-functions-20261205T152037Z` folder, the deployed versions byte for byte (`" + RETRY_DEPLOYED_SHA256["calendar-sync"].slice(0, 12) + "...`, `" + OFFICE_BODY_DEPLOYED_SHA256.slice(0, 12) + "...`, `" + CLOSE_TEXT_DEPLOYED_SHA256.slice(0, 12) + "...`, CRLF-normalised).",
    "Step 5: the clock 15:20 UTC, 15:21 after DEPLOY was typed (by Faraz). Step 6: each deploy answered `Deployed Functions.`",
    "`calendar-sync` v9 (updated 15:21:25 UTC), `office-notifications` v9 (15:21:27 UTC), `daily-reminder` v13 (15:21:30 UTC), each re-downloaded copy the staged file.",
    "Step 8: the unauthenticated GET of `calendar-sync` 200 with `BEGIN:VCALENDAR`, the unauthenticated POSTs to `office-notifications` and `daily-reminder` 401.",
    "`functions list` through the Supabase API (the three as in step 7; `east-feed-refresh` v3 and `send-notification` v13 unchanged); the workdir's re-downloaded copies hashed - the repo files' bytes;",
    "the group feed's Mon 12/7 - Tue 12/8 bar reads \"P Fierce - D Philip 7a-5p - B Philip\" (middle dots in the feed) with \"Backup: Philip (Fierce backs up 7a-5p)\" (the week's two swaps) and Thu 12/10 \"P Fierce - D Philip 7a-5p - B Khan\";",
    "The sources' own headers still read `v9 on base v8 - prepared, NOT deployed` and `v13 on base v12 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    // pin moved deliberately 12/5 (the proof's record step): the deploy's paragraph points at the next one; it read "Not observed yet:
    // the two dry-run proofs above (Faraz's, the SQL editor), v13's first hourly run (16:00 UTC), the first reminder of a covered day
    // (the evening of Sun 12/6), the first digest on v9 (Mon 12/7 11:00 UTC)."
    "The two dry-run proofs above and the first runs were not observed at the deploy - the next paragraph has what was read since.",
  ].forEach((s) => assert.ok(dcOb.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  // pin added 12/5 (the proof's record step): the observed paragraph of the two dry-run proofs and v13's first hourly runs follows the
  // deploy's, before the rollback line; it records what another session's PASTE THIS BACK block and the edge logs show, and who ran
  // what as those show it (his ask quoted; the prompt names the tool, the block does not)
  const iPrOb = flat.indexOf("**Observed** (the proof and the first hourly runs, 2026-12-05 - another session's PASTE THIS BACK block, which Faraz pasted back, and the edge logs, read again by Claude Code).");
  const iRb = flat.indexOf("Rollback: section 7 (the three backups the script took are the deployed v8, v12 and v8).");
  assert.ok(iPrOb > iDcOb && iPrOb < iRb && flat.split("**Observed** (").length === 3, "the proof's observed paragraph: after the deploy's, before the rollback line, the second and last of the record");
  const prOb = flat.slice(iPrOb, iRb).trim();
  // pinned whole 12/5 (the record's second review): every fact of it - the block's step-0 reads and its clock, the two answers, the
  // edge logs' times and lines, who ran what as the sources show it (it read: a list of fourteen of its sentences)
  assert.strictEqual(prOb, "**Observed** (the proof and the first hourly runs, 2026-12-05 - another session's PASTE THIS BACK block, which Faraz pasted back, and the edge logs, read again by Claude Code). The two dry runs above ran once each in a separate session, from a prompt Claude Code wrote at Faraz's ask (\"Send me the prompt for Claude code to do this sql\"), which he sent to that session: the prompt calls itself his go for exactly its statements - these two, the `min_version` raise (`docs/SCHEMA-REVIEW.md` \"2026-12-04 - the day cover swap (revision ae)\", its observed paragraph on the minimum version) and read-only reads - and tells that session to use the Supabase connector's `execute_sql`, the SQL editor being Faraz's own for any step that is refused (the block does not say which tool ran them). Their answers were read by request id: the two reads above with `id` added, `where id = <the id>` in place of their patterns and their `order by created desc limit 1`. Read first (that session's clock 19:25:15Z): tomorrow's row, 12/6 - `s3` primary, `s2` backup, no cover; the covers from today on - Mon 12/7 and Tue 12/8 still swaps (primary `s5`, backup and cover `s4` 07:00-17:00) and Thu 12/10 a cover (`s4` 07:00-17:00, backup `s1`); and the digest state's `last_digest_at`, 2026-11-30 11:00:08Z (a publish notice stamps `last_publish_at` instead, which was not read). The posts went out after 19:25:45Z by that clock: `daily-reminder` with `{\"dryRun\":true}`, request 1952, and `office-notifications` with `{\"mode\":\"digest\",\"dryRun\":true}`, request 1953. The reminder's answer: `200`, created 19:25:58.547838Z (`created` is pg_net's row stamp; it reads earlier than the POST times below), `date_tomorrow` 2026-12-06, `on_call` 2, `results` the primary and the backup `skipped_wrong_hour`, `tags` `silvis-reminder-20261206-primary` and `silvis-reminder-20261206-backup` - v12's shape, as above for the eve of a day without a cover, so it does not show the cover. The digest's: `200`, created 19:26:02.02398Z, `total_day_changes` 23, `has_day_cover_line` true - a Day cover line, which only v9 writes: the proof of v9 passed. Neither sent anything: the reminder's own lines say `sent=0` for the two holders, for their followers and for the phone push (`dry_run composed=0 devices=0`), and the digest's answer carried `sample`, which only its dry-run branch returns, before any send or baseline write. The edge logs, read by Claude Code through the connector (read-only): pg_net's POST 200 to `daily-reminder` on version 13 at 19:25:59.941Z, among its lines `central=2026-12-05 Saturday 13:00 tomorrow=2026-12-06 dryRun=true`, `tomorrow on-call: s3=primary, s2=backup` and `done: sent=0 failed=0 wrong_hour=2 off=0 no_email=0 (hour=13)`; and to `office-notifications` on version 9 at 19:26:03.580Z, among its lines `mode=digest dryRun=true via=cron` and `day_changes=23 vacation_changes=0` - the only POSTs to the two from 19:20 to 19:35 UTC. v13's first hourly run, the cron's, at 16:00 UTC: POST 200 on version 13 at 16:00:07Z, among its lines `central=2026-12-05 Saturday 10:00 tomorrow=2026-12-06 dryRun=false`, one `PGRST303` answer to its `schedule_days` read, retried after 1000 ms (attempt 1 of 3), then `tomorrow on-call: s3=primary, s2=backup` and `done: sent=0 failed=0 wrong_hour=2 off=0 no_email=0 (hour=10)`; the runs at 17:00, 18:00 and 19:00 UTC POST 200 on version 13 too. Not observed yet: the first reminder of a covered day (the evening of Sun 12/6, the eve of the swap day Mon 12/7 - the primary and the cover reminded), the first live weekly digest on v9 (Mon 12/7 11:00 UTC).", "the proof's observed paragraph, whole");
  assert.ok(!flat.includes("Not observed yet: the two dry-run proofs above") && !/\bthrough the Supabase connector's `execute_sql`/.test(prOb), "the deploy's paragraph no longer lists the proofs as not observed; the proof's paragraph no longer says the dry runs ran through the connector's execute_sql (the first draft's words - the block does not name the tool)");
  [
    "the app live as 2026.12.04a, the three columns `schedule_days.day_cover_id` / `day_cover_start` / `day_cover_end` applied the same day as revision ad",
    "each still reads a covered day as the primary's whole day",
    "the plain-JS `@dayCover` block (byte-identical in the three; inside `@icsCore` in `calendar-sync`)",
    "`dcOfRow(row)` is `helpers.js` `dayCoverOf(dayRowToAssignment(row))`, `dcHours` is `dayCoverHoursLabel` (\"7a-5p\"), `dcKeeps` is `dayCoverPrimaryHours` (\"5p-7a\")",
    // pin moved deliberately 12/4 evening (the swap, Prompt 44): a cover may be the day's backup (it read "...never the day's primary or
    // its backup; anything else reads as no cover." before)
    "A cover stands only beside a roster primary and is never the day's primary; anything else reads as no cover. Since Prompt 44 (revision ae) a cover may be the day's backup - the swap - and `dcIsSwap(row)` is `dayCoverIsSwap`.",
    "A SWAP day (Prompt 44, revision ae; `docs/SILVIS-CALL-RULES.md` section 8 items 34 and 35 (k)-(m)) - the day's cover is also its backup, and the two trade places for the day part",
    "every description's Backup line says who backs up the day part, \"Backup: Philip (Fierce backs up 7a-5p)\" (the app's week rows' words); the group title names the backup of record (\"P Fierce - D Philip 7a-5p - B Philip\").",
    "`daily-reminder`: TWO people are reminded - the primary, then the cover ONCE, as the cover (the backup's entry is his: `on_call` 2, the tags `-primary` and `-cover`)",
    "\"Tomorrow you are the Silvis DAY COVER, 7a-5p, and the BACKUP 5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p.\" (subject \"... you are the Silvis DAY COVER and BACKUP\")",
    "\"Tomorrow you are on Silvis PRIMARY call, 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you up 5p-7a.\"",
    "`office-notifications`: the Day cover line names the swap - \"Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)\", the app's own words - and a swap that begins or ends with a change of backup prints that line too, beside its Backup line",
    // pin moved deliberately 12/4 evening (revision ae applied - record step 82cb9de): it read "Until revision ae is applied the
    // database refuses a cover that is the backup, so no swap reaches the three."; moved again 12/5 (the calendar file on main): it
    // read "... stand: until these three are deployed, the calendars, the reminder and the digest read those days as plain primary
    // and backup days (v8, v12 and v8 read no cover)."; moved again 12/5 (the deploy's record step): it read "... stand: until these three
    // are deployed, the subscribed calendars, the reminder and the digest read those days as plain primary and backup days (v8, v12
    // and v8 read no cover; the app's calendar file reads them since 2026.12.04c)."
    "Revision ae was applied 2026-12-05 01:15:58Z and the week's two swaps (Mon 12/7, Tue 12/8) stand: since these three were deployed (2026-12-05 15:21 UTC) the subscribed calendars, the reminder and the digest read them as swaps, as the app's calendar file has since 2026.12.04c.",
    "on the eve of a swap day 2 and two, `-primary` and `-cover` - the cover is the backup, reminded once",
    "- `calendar-sync` (v8 -> v9). The cover's own feed gets an all-day event per run of days he covers with the same hours: \"Silvis Day cover 7a-5p\", UID `silvis-<start>-cover@silvis-call`",
    "its title names him: \"P Fierce - D Acton 7a-5p - B Philip\" (middle dots in the feed)",
    "\"Day cover: Acton 7a-5p (Fierce keeps 5p-7a)\" - the primary's own run (its title stays \"Silvis Primary\") and the backup's included",
    "`?timed=1`: the cover gets a timed event for his hours (\"Silvis Day cover Call\", UID `silvis-<day>-cover@silvis-call`, \"Shift: 07:00 to 17:00 (Central)\")",
    "the primary's timed event keeps 07:00 -> 07:00",
    "(`test/exports.test.js` compares the two, VEVENT for VEVENT)",
    "- `daily-reminder` (v12 -> v13), the hourly reminder only. On the eve of a covered day three people are reminded - the primary and the backup first, in v12's order, then the day cover (role `cover` in the answer; phone tag `silvis-reminder-<yyyymmdd>-cover`): the e-mails go one after another without a pause, so the two holders' go out before the cover's, as they do today, and if the e-mail service refuses a burst the cover's is the first of the three at risk (the followers' come after it; `docs/SILVIS-CALL-RULES.md` section 8 item 35 (e)).",
    "a follower of two of the day's three gets one reminder for each, as a follower of the primary and the backup does today",
    "at his own reminder hour, on his own `shift_reminders_email` / `shift_reminders_push`, his followers with him",
    "\"Tomorrow you are on Silvis PRIMARY call, 5p-7a; the day cover is Acton (7a-5p) and the backup is Philip.\"",
    "\"Tomorrow you are the Silvis DAY COVER, 7a-5p; the primary is Fierce (5p-7a) and the backup is Philip.\"",
    "The modes `open-shifts` and `offers` read no cover.",
    "- `office-notifications` (v8 -> v9), the digest. A cover set, changed (who or when) or removed since the last notice is a line of its own between the day's Primary and Backup lines: \"Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)\"; so is a cover set again, the same, beside a new primary (the database clears a cover with its primary), so the office reads who keeps the night.",
    "(a publish notice sent before the deploy wrote v8's baseline: the first digest lists its covers once more)",
    "keeps a covered day's cover as `d` (\"s3|07:00|17:00\") beside `p`, `b` and `x`, and stays version 2: a baseline v8 wrote is a usable baseline",
    "The publish mode's own list is unchanged: the app already sends a cover change as an item this function prints (`helpers.js` `officePublishChange`).",
    "A schedule without a cover - every day before 2026-12-04 - is read, written and worded by all three exactly as before",
    "Once covers stand, a day without one is still reminded and reported as before; in the calendars a run without a covered day is written as before, and a run that holds one is drawn anew (below).",
    "No new secret, table, RPC or cron change; the crons' bodies are unchanged. `send-notification` (v13) and `east-feed-refresh` (v3) are not touched.",
    "the first digest lists every cover that stands then, from today on, as \"no day cover -> ...\"",
    "every description of a run that holds a covered day gains its Day cover line (\"none\" on the run's other days)",
    "even a cover a publish notice sent before the deploy already announced",
    "The order: revision ad first - applied 2026-12-04 14:34:24Z",
    "without them every read is a 400 and each function answers 502 (a calendar keeps its last good copy, the reminder reminds nobody, the digest sends nothing and keeps its baseline, and the app's publish notice and a rebaseline - which read the schedule first too - send and write nothing)",
    "not from :50 to :05 of any hour",
    "The push to `main` comes first - it carries the app's own calendar file (a new app version), and the script runs from `main`",
    "The deploy: `deploy-day-cover-functions-r2.sh` in the private apply-scripts folder (machine paths keep it out of this repo), run from a clean `main` that carries this change",
    "reads the three cover columns once through the REST API with the public key (HTTP 200 - revision ad is there; 400 - stop)",
    "`calendar-sync` v8 `" + RETRY_DEPLOYED_SHA256["calendar-sync"].slice(0, 12) + "...`", "`daily-reminder` v12 `" + CLOSE_TEXT_DEPLOYED_SHA256.slice(0, 12) + "...`", "`office-notifications` v8 `" + OFFICE_BODY_DEPLOYED_SHA256.slice(0, 12) + "...`",
    // pin moved deliberately 12/5 (the deploy's record step): it read "(`test/edge-functions.test.js` pins the same bytes,
    // `DAY_COVER_PREPARED_SHA256`)"
    "(`test/edge-functions.test.js` pins the same bytes, `DAY_COVER_DEPLOYED_SHA256` - `DAY_COVER_PREPARED_SHA256` until the deploy)",
    "asks for DEPLOY in capital letters at the terminal",
    "deploys the three one at a time - `calendar-sync`, `office-notifications`, `daily-reminder`, each `--no-verify-jwt --use-api`",
    "an unauthenticated GET of `calendar-sync` answers 200 with `BEGIN:VCALENDAR` and an unauthenticated POST to each of the other two answers 401",
    "vault.decrypted_secrets where name = 'silvis_cron_secret'", "never a `curl.exe -d` body from PowerShell 5.1",
    "Rollback: section 7 (the three backups the script took are the deployed v8, v12 and v8)",
    "a rollback of revision ad itself (its columns dropped) needs these three rolled back FIRST - v9 / v13 / v9 name the columns in their reads",
    "and a baseline v8 writes while it is back (a digest, a publish notice, a rebaseline) has none, so after a later deploy of v9 the first digest lists the standing covers once more",
    "with the day's backup `on_call` is 3 and there are three tags; with the backup slot open, 2 and two",
    "only that proves v9: with other changes pending and no unreported cover, `day_changes` counts them and `has_day_cover_line` is false, which v8 answers too",
    "| Select-String \"SUMMARY:P .* D \"` prints the group feed's title of every run that names a cover",
    "the feed folds a long line at 75 bytes, so a search for \"Day cover\" can print half a line or miss it",
  ].forEach((s) => assert.ok(flat.includes(s), "the record says: " + s.slice(0, 110)));
  // the proof's two bodies and their read-backs: each pattern matches its own dry run and never a live run of the same function
  const sql = rec.slice(rec.indexOf("```sql\n") + 7, rec.indexOf("\n```", rec.indexOf("```sql\n")));
  assert.deepStrictEqual(Array.from(sql.matchAll(/body := '([^']*)'::jsonb/g)).map((m) => m[1]), ["{\"dryRun\":true}", "{\"mode\":\"digest\",\"dryRun\":true}"], "the two dry-run bodies, the reminder's then the digest's");
  assert.deepStrictEqual(Array.from(sql.matchAll(/functions\/v1\/([a-z-]+)',/g)).map((m) => m[1]), ["daily-reminder", "office-notifications"], "posted to the two gated functions");
  const likes = Array.from(sql.matchAll(/content::text like '([^']*)'/g)).map((m) => m[1]);
  assert.deepStrictEqual(likes, [ZR_DRY_LIKE, "{\"mode\":\"digest\",\"dryRun\":true,%"], "the read-backs' patterns: the reminder's dry run (the README's own pattern since revision z) and the digest's");
  assert.ok(sql.includes("content::jsonb->'push'->'tags' as tags") && sql.includes("(content::jsonb->'sample'->>'html') like '%<li>Day cover: %' as has_day_cover_line"), "the read-backs show the tags and whether the digest's sample carries a Day cover line - a boolean, never the digest's text");
  assert.ok(!/east|Davenport/i.test(sql), "the proof prints nothing of the digest's East section");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII");
  assert.ok(!/[A-Za-z]:\\+Users\\/i.test(rec) && !/[A-Za-z]:\/+Users\//i.test(rec), "no machine path in the record");
  assert.ok(!/@[A-Za-z0-9.-]+\.[a-z]{2,}/.test(rec.replace(/@silvis-call/g, "")), "no address in the record");
});
acheck("P43 ship 2 (5): the proof's read-back patterns meet the REAL handlers' answers - the reminder's dry run on the eve of a covered day (on_call 3, a 'cover' result, the third tag) matches the README's pattern and a live run does not; the digest's dry run with a cover to report matches its pattern, its sample holds the '<li>Day cover: ' the read-back looks for, and a live digest does not match", async () => {
  const { rec } = dcvRecord();
  const sql = rec.slice(rec.indexOf("```sql\n") + 7, rec.indexOf("\n```", rec.indexOf("```sql\n")));
  const likes = Array.from(sql.matchAll(/content::text like '([^']*)'/g)).map((m) => m[1]);
  const { env } = await zEnv();
  const wd = dcvZWorld(), rd = await zCall(zHandler(env, wd, DCV_AT17), "{\"dryRun\": true}");
  assert.ok(rd.status === 200 && zLike(likes[0], rd.text) && !zLike(likes[1], rd.text), "the reminder's dry run matches its pattern only: " + rd.text.slice(0, 90));
  assert.deepStrictEqual([rd.body.on_call, rd.body.results.map((x) => x.role), rd.body.push.tags.length], [3, ["primary", "backup", "cover"], 3], "what the read-back shows on the eve of a covered day");
  const wl = dcvZWorld(), rl = await zCall(zHandler(env, wl, DCV_AT17), "{}");
  assert.ok(rl.status === 200 && !zLike(likes[0], rl.text), "a live hourly run never matches the dry run's pattern");
  const days = dcvOnDays([dcvCov("2026-12-07", "s3")]), base = dcvOnBase({ "2026-12-07": { p: "s5", b: "s4", x: null } });
  const wo = onWorld({ days, baseline: JSON.parse(JSON.stringify(base)), pickDays: true }), ro = await onCall(wo, "{\"mode\": \"digest\", \"dryRun\": true}");
  assert.ok(ro.status === 200 && zLike(likes[1], ro.text) && !zLike(likes[0], ro.text), "the digest's dry run matches its pattern only: " + ro.text.slice(0, 90));
  assert.ok(ro.body.total_day_changes === 1 && zLike("%<li>Day cover: %", ro.body.sample.html), "day_changes 1 and has_day_cover_line true");
  const wq = onWorld({ days, baseline: JSON.parse(JSON.stringify(base)), pickDays: true }), rq = await onCall(wq, "{\"mode\": \"digest\"}");
  assert.ok(rq.status === 200 && !zLike(likes[1], rq.text) && wq.mails.length === 2, "a live digest never matches the dry run's pattern");
});
check("P43 ship 2 (5): edge-functions/README.md - the three slug rows name the versions deployed 2026-12-05 beside the earlier ones (calendar-sync v8 and v9; office-notifications v8 and v9; daily-reminder v12 and v13), each pointing at the record; section 5 shows what the three answer since their deploy (the group feed's Day cover lines and the title's D part, the reminder's third entry and tag, the digest's line); section 7 has the rollback of the three and the order against a rollback of revision ad", () => {
  const rowOf = (slug) => readme.split("\n").find((l) => l.startsWith("| `" + slug + "` |")) || "";
  // pin moved deliberately 12/5 (the deploy's record step): each row read "... prepared 2026-12-04, waiting for its deploy"
  const ptr = (hms) => "section 3's \"" + DCV_TITLE + "\") deployed 2026-12-05 " + hms + " UTC";
  assert.ok(rowOf("calendar-sync").includes("v8 (the PGRST303 retry) deployed 2026-10-27 03:30:11 UTC; v9 (the day cover: the cover's own events and the Day cover line - " + ptr("15:21:25")), "the calendar-sync row");
  assert.ok(rowOf("office-notifications").includes("deployed 2026-11-28 17:54:16 UTC; v9 (the day cover: the digest's Day cover lines - " + ptr("15:21:27")), "the office-notifications row");
  assert.ok(rowOf("daily-reminder").includes("deployed 2026-11-28 15:41:28 UTC; v13 (the day cover: the cover is reminded, every reminder of a covered day names the hours - " + ptr("15:21:30")), "the daily-reminder row");
  ["send-notification", "east-feed-refresh"].forEach((s) => assert.ok(!/day cover/i.test(rowOf(s)), "the " + s + " row names no day cover (not in this ship)"));
  const s5 = readme.slice(readme.indexOf("## 5. Verification"), readme.indexOf("## 6."));
  const cal = s5.slice(s5.indexOf("### calendar-sync (unauthenticated GET)"), s5.indexOf("### office-notifications"));
  // pins moved deliberately 12/5 (the deploy's record step): the three samples' headings below read "...\"; once deployed):" before
  assert.ok(cal.includes("# v9 (the day cover - section 3, \"" + DCV_TITLE + "\"; deployed 2026-12-05):") && !cal.includes("| Select-String \"Day cover\"") && cal.includes("| Select-String \"SUMMARY:P .* D \"") && cal.includes("Search the titles: a description line is folded at 75 bytes") && cal.includes("| Select-String \"SUMMARY:Silvis Day cover\""), "section 5, calendar-sync: the two v9 lines - the titles, never a search of the folded descriptions");
  const off = s5.slice(s5.indexOf("### office-notifications"), s5.indexOf("### send-notification"));
  assert.ok(off.includes("#   v9 (the day cover - section 3, \"" + DCV_TITLE + "\"; deployed 2026-12-05): a") && off.includes("<li>Day cover: ...no day cover... &rarr; ...Acton 7a-5p (Fierce keeps 5p-7a)...</li>") && off.includes("the first v9 digest lists every cover that stands then"), "section 5, office-notifications: the digest's Day cover line");
  const rem = s5.slice(s5.indexOf("### daily-reminder"));
  assert.ok(rem.includes("#   v13 (the day cover - section 3, \"" + DCV_TITLE + "\"; deployed 2026-12-05): on") && rem.includes("{\"person_id\":\"s?\",\"role\":\"cover\",...} after the primary's and the backup's entries") && rem.includes("\"on_call\" counts the cover (3 with the day's backup, 2 with the backup slot open)") && rem.includes("\"silvis-reminder-<yyyymmdd>-cover\"") && rem.includes("on the eve of a day without a cover the answer is v12's, to the letter"), "section 5, daily-reminder: the third entry and tag");
  const s7 = readme.slice(readme.indexOf("## 7.")), s7f = s7.replace(/\s+/g, " ");
  // pin moved deliberately 12/5 (the deploy's record step): the first one read "... `office-notifications` v9 - prepared, to be
  // deployed together): `deploy-day-cover-functions-r2.sh` downloads the three live functions before it deploys anything"
  assert.ok(s7f.includes("The day cover in the calendars, the reminder and the digest (section 3, \"" + DCV_TITLE + "\"; `calendar-sync` v9, `daily-reminder` v13, `office-notifications` v9 - deployed together 2026-12-05 15:21 UTC by Faraz; this deploy's backups are the workdir's `backup-day-cover-functions-20261205T152037Z` folder, its log `deploy-day-cover-functions-20261205T152037Z.log`): `deploy-day-cover-functions-r2.sh` downloads the three live functions before it deploys anything") && s7.includes("backup-day-cover-functions-<UTC stamp>\\<slug>\\index.ts") && s7f.includes("The backups are the deployed `calendar-sync` v8, `daily-reminder` v12 and `office-notifications` v8"), "section 7: the rollback of the three");
  assert.ok(s7f.includes("a rollback of revision ad (the header of `sql/migrations/2026-12-03-day-cover.sql` - its three columns dropped) is done only AFTER these three are rolled back") && s7f.includes("without the columns every calendar request, every hourly reminder and every digest answers 502, and so do the app's publish notice and a rebaseline"), "section 7: these three go back BEFORE revision ad ever would");
  assert.ok(s7f.includes("a digest baseline v9 wrote carries `d` keys, which v8 does not read, and one v8 writes while it is back has none - after a later deploy of v9 the first digest lists the standing covers once more"), "section 7: the covers listed once more after a rollback and a later deploy");
});
// pin added 12/8 (the deploy's record step for gap 6): the record reads DEPLOYED with its observed paragraph, the functions table
// names v14 and section 7 has its rollback. What the paragraph quotes is SIL's own reads (the connector, pg_net), not Faraz's window.
check("gap 6 record (12/8): edge-functions/README.md - section 3's gap 6 record, the last of section 3, reads DEPLOYED 2026-12-09 03:18:42 UTC by Faraz (the script's steps as PowerShell commands) with one observed paragraph before its rollback line (v13 until the deploy; the five PowerShell steps and their hashes; the connector's read - v14, ACTIVE, verify_jwt false, the source GAP6_DEPLOYED_SHA256; the three pg_net answers; the flip rule); the daily-reminder row names v14 as deployed; section 7 has its rollback (the v13 backup - DAY_COVER_DEPLOYED_SHA256 - and main 53d425a's bytes)", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const t = "### 2026-12-07 - the offers mode asks only those whose call dates meet the period (daily-reminder v14; gap 6 of the 2027 project)";
  const i = s3.indexOf("\n" + t);
  // pin moved deliberately 12/16 (A9, the gap weeks): the prepared east-feed-refresh v4's record follows this one, and this
  // record ends at it (it read "the record is the last of section 3", and the slice ran to the end of section 3); kept intent:
  // this record is read alone, and only A9's follows it
  const j6 = s3.indexOf("\n### ", i + 10);
  // pin moved deliberately 12/16 (office-notifications v10): A9's record is followed by v10's (it read "A9's ... the last of
  // section 3"); kept intent: this record is read alone, and A9's comes next
  // pin moved deliberately 12/16 (daily-reminder v15, G3): G3's record follows v10's (it read "... then v10's (the last of
  // section 3)"); kept intent: this record is read alone, and A9's comes next
  assert.ok(i > 0 && j6 === s3.indexOf("\n" + A9_TITLE) && s3.lastIndexOf("\n### ") === s3.indexOf("\n" + DST_TITLE) && s3.indexOf("\n" + DST_TITLE) > s3.indexOf("\n" + OFFICE_TOLD_TITLE), "the record is followed by A9's, then v10's, then G3's (the last of section 3)");
  const flat = s3.slice(i, j6).replace(/\s+/g, " ");
  const h = (x) => "`" + x.slice(0, 12) + "...`";
  assert.ok(flat.includes("*Status: DEPLOYED 2026-12-09 03:18:42 UTC by Faraz (the steps of `deploy-gap6-reminder.sh` as PowerShell commands, run by hand in one window): `daily-reminder` v13 -> v14.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-12-09 03:18:42 UTC by Faraz");
  assert.ok(flat.includes("SIL's, DAV's (12/8 07:15 CT) and SEC's (07:22 CT), each at the source's sha256 " + h(GAP6_DEPLOYED_SHA256["daily-reminder"]) + " - and Faraz's own \"Yes\" (12/8 07:08 CT)") && flat.includes("The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*"), "the status names the three AGREEs at the hash and Faraz's go");
  assert.ok(flat.includes("its sha256 is the one `GAP6_DEPLOYED_SHA256` pins in `test/edge-functions.test.js` (`GAP6_PREPARED_SHA256` until the deploy)."), "the plan's step 2 names the pin by its name now");
  const iOb = flat.indexOf("**Observed** (deploy, 2026-12-08 CT - Faraz in Claude Code's (SIL's) chat, and SIL's own reads afterwards).");
  const iRb = flat.indexOf("Rollback: deploy the v13 backup from step 1 (the same flags), download it back, hash it - section 7 says where this deploy's backup is.");
  assert.ok(iOb > 0 && iRb > iOb && flat.split("**Observed** (").length === 2, "one observed paragraph, before the rollback line");
  const ob = flat.slice(iOb, iRb);
  [
    "The live function was v13 until the deploy: version 13, ACTIVE, `verify_jwt` false",
    "(its source " + h(DAY_COVER_DEPLOYED_SHA256["daily-reminder"]) + " at 16:55 and 19:30)",
    "(2) the source from `raw.githubusercontent.com` at `d6e4d9f` into `deploy`, its `Get-FileHash` equal to " + h(GAP6_DEPLOYED_SHA256["daily-reminder"]),
    "(3) `supabase functions download daily-reminder --use-api` into `backup`, its `Get-FileHash` equal to v13's " + h(DAY_COVER_DEPLOYED_SHA256["daily-reminder"]),
    "(4) `supabase functions deploy daily-reminder --no-verify-jwt --use-api` from `deploy`",
    "Nobody else saw his window, so the proof is what was read since.",
    "`daily-reminder` version 14, ACTIVE, `verify_jwt` false, updated 2026-12-09 03:18:42 UTC; its `index.ts` 164,123 bytes, no CR, sha256 " + h(GAP6_DEPLOYED_SHA256["daily-reminder"]) + " - main's file, `GAP6_DEPLOYED_SHA256`",
    "without the secret (request 2043) 401 `{\"error\":\"unauthorized\"}`",
    "`{\"mode\":\"offers\",\"dryRun\":true}` (request 2044) 200 - `dry_run` true, `periods` 0, `reminded` 0, `closed` 0, `sent` 0, `failed` 0 - as v13 answered that morning (request 2028, 13:14Z)",
    "`{\"dryRun\":true}` (request 2045) 200 - `dry_run` true, `sent` 0, `failed` 0",
    "The source's own header still reads `v14 on base v13 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    "that wording flips, with its pin, at the next source change.",
    "Not observed yet: the first live offers run over a period that starts after 2026-12-31 (none is on file).",
  ].forEach((s) => assert.ok(ob.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  const row = readme.split("\n").find((l) => l.startsWith("| `daily-reminder` |")) || "";
  // pin moved deliberately 12/16 (v15's deploy record step): v15 follows v14 in the row (it read: v14's entry ended the row, " |");
  // kept intent: the row names v14 as deployed, after v13
  assert.ok(row.includes("deployed 2026-12-05 15:21:30 UTC; v14 (the period's own pool: a surgeon whose call dates leave a whole period is not asked, reminded or rolled for it - section 3's \"2026-12-07 - the offers mode asks only those whose call dates meet the period\") deployed 2026-12-09 03:18:42 UTC; v15 (the clock changes"), "the daily-reminder row names v14 as deployed, after v13 (v15 after it)");
  const s7 = readme.slice(readme.indexOf("## 7.")).replace(/\s+/g, " ");
  assert.ok(s7.includes("The period's own pool (section 3, \"2026-12-07 - the offers mode asks only those whose call dates meet the period\"; `daily-reminder` v14 - deployed 2026-12-09 03:18:42 UTC by Faraz): the backup is the live v13 his step (3) downloaded") && s7.includes("(" + h(DAY_COVER_DEPLOYED_SHA256["daily-reminder"]) + ", `DAY_COVER_DEPLOYED_SHA256`); v13 is also main `53d425a`'s `edge-functions/daily-reminder/index.ts` (the same bytes).") && s7.includes("--project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it."), "section 7: v14's rollback - the v13 backup, main 53d425a's bytes, the same flags");
});
// pin added 12/16 (A9, the gap weeks - prepared, NOT deployed): the record of the prepared v4 is the last of section 3 and reads
// PREPARED with the plan - why, the change, the client beside it, the order, the deploy steps against the two hashes (the live
// v3's in full - EAST_LISTS_DEPLOYED_SHA256 - and the prepared v4's pin by its name), the dry-run proof, the rollback; the
// functions table still lists deployed versions only (v4 joins its row at the deploy's record step).
// pin moved deliberately 12/16 (the deploy's record step): the record reads DEPLOYED with one observed paragraph before its rollback
// line (the backup, the three uploads, the one character the live copy stores as itself, the 401, the dry run), the plan's step 2
// names GAP_WEEKS_DEPLOYED_SHA256, the functions table's row names v4, section 7 has its rollback and section 5's sample names v4
// deployed (it read: PREPARED - NOT deployed, this deploy waiting for its own go; no v4 in the row; section 5's v4 prepared); kept
// intent: the record and the table say what is live, beside the plan as it was prepared
check("A9 record (12/16): edge-functions/README.md - section 3's '2026-12-16 - the gap weeks' record, the last of section 3, reads DEPLOYED 2026-12-16 16:58:42 UTC by Claude Code (SIL) through the Supabase connector on Faraz's go (\"Yes\", 10:44 CT), live as the platform's version 6 with ONE character stored as itself (Faraz kept it, 11:09 CT); the plan as prepared (why, the change, the client, the order, the six deploy steps - v3's hash in full, GAP_WEEKS_DEPLOYED_SHA256 by name, the 401, the dry-run read-back) and one observed paragraph before its rollback line (the backup, the three uploads, why no upload carries the escape, the bytes, the 401, the dry run 2246, nothing written, the flip rule); ASCII; the east-feed-refresh row names v4; section 7 has its rollback; section 5's sample names v4 deployed", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("\n" + A9_TITLE);
  // pin moved deliberately 12/16 (office-notifications v10): v10's record follows this one and the record ends at it (it read
  // "the record is the last of section 3", the slice running to the end of section 3); kept intent: this record, read alone
  const j9 = s3.indexOf("\n### ", i + 10);
  // pin moved deliberately 12/16 (daily-reminder v15, G3): v10's record is followed by G3's (it read "the record is followed only
  // by v10's (the last of section 3)"); kept intent: this record, read alone, then v10's
  assert.ok(i > 0 && j9 === s3.indexOf("\n" + OFFICE_TOLD_TITLE) && s3.lastIndexOf("\n### ") === s3.indexOf("\n" + DST_TITLE) && s3.indexOf("\n" + DST_TITLE) > j9, "the record is followed by v10's, then G3's (the last of section 3)");
  const rec = s3.slice(i, j9), flat = rec.replace(/\s+/g, " ");
  const h = (x) => "`" + x.slice(0, 12) + "...`";
  const ESC = "\\" + "uFEFF"; // the six characters, built from parts (a typed escape would come out as the character)
  assert.ok(flat.includes("*Status: DEPLOYED 2026-12-16 16:58:42 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat (\"Yes\", 10:44 CT - his answer to \"Want me to deploy the new daily East refresh (east-feed-refresh v4) now and run those checks?\"): `east-feed-refresh` v3 -> v4, live as the platform's version 6.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-12-16 16:58:42 UTC on Faraz's go - version 6");
  ["Its live copy is this file with ONE character stored as itself - line 1018's escape of the byte-order mark (the observed paragraph says why); the same behaviour, and Faraz kept it as it is (11:09 CT, \"Yes\").",
    "Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/a9-gap-weeks` - Astra's A9 in the 12/15 review, on Faraz's go of 12/16 (09:03 CT, \"Okay for all of those\"", "first planned for January, after the holiday freeze of 12/22 - 1/3",
    "Faraz moved it up the same morning (\"Can we do a9 now?\", 10:22 CT; \"Merge\", 10:24 CT): the client went to main on that go (main `4cd6a2e`, live as 2026.12.16g).",
    "The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*",
    "so the rules read a skipped week as published", "both refreshes deleted the skipped week's forecast rows",
    "`coverageOf` in the `@eastRefresh` mirror returns the published Mondays beside the bounds (`mondays`: sorted, once each) and `coverageGaps`",
    "`east_forecast?week_monday=in.(...)`", "in place of `week_monday=gte.<from>&week_monday=lte.<to>`", "`missingMondays`",
    "A gap is a note, never an error: `ok` stays `true`.", "no new secret, table, RPC or cron change",
    "`rdInPublishedCoverage`; `eastPublishedOn`", "`forecastOutsideCoverage` keeps a skipped week's forecast (`coverageHasDay`)", "`planHolidays`",
    "A coverage without the set (an older caller) keeps the bounds' reading.", "The order: either is safe.",
    "1. Back up the live v3: download it and hash it - `" + EAST_LISTS_DEPLOYED_SHA256 + "` (`EAST_LISTS_DEPLOYED_SHA256` in `test/edge-functions.test.js`). Any other hash: stop.",
    "its sha256 is the one `GAP_WEEKS_DEPLOYED_SHA256` pins in `test/edge-functions.test.js` (`GAP_WEEKS_PREPARED_SHA256` until the deploy).", "3. Download it back and hash it: the same bytes (CRLF-normalised).",
    "4. An unauthenticated POST: 401 `{\"error\":\"unauthorized\"}`.", "outside 10:20 - 10:35 UTC, the daily run",
    "6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change."].forEach((s) => assert.ok(flat.includes(s), "the record says: " + s.slice(0, 120)));
  const iOb = flat.indexOf("**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next).");
  const iRb = flat.indexOf("Rollback: deploy the v3 backup from step 1 (the same flags), download it back, hash it - section 7 says where this deploy's backup is.");
  assert.ok(iOb > 0 && iRb > iOb && flat.split("**Observed** (").length === 2, "one observed paragraph, before the rollback line");
  const ob = flat.slice(iOb, iRb);
  [
    "`east-feed-refresh` version 3, ACTIVE, `verify_jwt` false, updated 2026-11-30 18:43:25 UTC; its `index.ts` 69,409 bytes, sha256 " + h(EAST_LISTS_DEPLOYED_SHA256) + " - main `4bb1a85`'s file, `EAST_LISTS_DEPLOYED_SHA256` - kept as the rollback copy.",
    "Step 2: main's file uploaded three times (`deploy_edge_function`, `verify_jwt` false).",
    "Version 4 (16:50:45 UTC) and version 6 (16:58:42 UTC) read back 71,775 bytes, sha256 " + h(GAP_WEEKS_LIVE_SHA256) + ": line 1018's six-character escape `" + ESC + "` - the byte-order mark `refreshBody` strips from a body - arrived as the character itself.",
    "Version 5 (about 16:54:47 UTC), SIL's over-correction, read `/^\\" + ESC + "/` there - a backslash, then `uFEFF`: a body that starts with a byte-order mark would have been refused 400 (fail closed) instead of read; it was live about four minutes and nothing called it.",
    "so the connector receives the character however it is escaped.",
    "Step 3: the live copy is this file byte for byte once that one character is written back as the escape (" + h(GAP_WEEKS_DEPLOYED_SHA256) + ", `GAP_WEEKS_DEPLOYED_SHA256` - checked by script); the same regex, the same behaviour.",
    "Its own sha256 is `GAP_WEEKS_LIVE_SHA256` (" + h(GAP_WEEKS_LIVE_SHA256) + "), which `test/edge-functions.test.js` derives from this file.",
    "Step 4: an unauthenticated POST (curl, the body `{\"dryRun\":true}`) - 401 `{\"error\":\"unauthorized\"}`.",
    "`net._http_response` id 2246, `200`, `timed_out` false, created 17:04:33Z - `dryRun` true, `ok` true, `errors` `[]`, `missingMondays` `[]`, `would.prune` the coverage 2026-11-16 .. 2027-02-21 with its 14 Mondays (2026-11-16 .. 2027-02-15)",
    "Nothing was written: no `east.refresh` audit row since 16:00Z (the last, 10:30:06Z, is the daily run's), `east_feed`'s newest fetch still 10:30:06Z, `east_forecast` still 14 rows.",
    "Faraz kept version 6 as it is (11:09 CT).",
    "The source's own header still reads `v4 on base v3 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    "that wording flips, with its pin, at the next source change.",
    "A deploy from the CLI carries the file as written; through the connector from a Claude session the escape comes out as the character again, the v3 backup's line too.",
    // pin moved deliberately 12/17 (the first scheduled run, observed): it read "Not observed yet: the first scheduled run of v4,
    // 2026-12-17 10:30 UTC."; kept intent: the paragraph ends with what is known of the first scheduled run
    "The first scheduled run of v4, 2026-12-17 10:30 UTC, observed the same morning (SIL, read-only): its `east.refresh` audit row from `cron` at 10:30:07Z, `ok` true, `error` null - 14 weeks, no missing Monday, no forecast row deleted, coverage 2026-11-16 to 2027-02-21; `east_feed`'s newest fetch 10:30:06Z.",
  ].forEach((s) => assert.ok(ob.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  assert.ok(!/not observed yet/i.test(ob), "nothing of v4's deploy is left unobserved");
  assert.ok(flat.slice(iRb).includes("With v3 back, the next 10:30 UTC run deletes a skipped week's forecast again; the client keeps reading the set - nothing else to undo."), "the rollback line keeps what v3 back means");
  assert.ok(rec.includes("  content::jsonb->'missingMondays' as missing, content::jsonb->'would'->'prune' as prune\nfrom net._http_response where content::text like '{\"dryRun\":true%' order by created desc limit 1;") && !/eyJ|sb_secret_/.test(rec), "the dry-run read-back names the gap; no key or secret value in the record");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII - its escapes as written, no byte-order-mark character in it");
  const efRow = readme.split("\n").find((l) => l.startsWith("| `east-feed-refresh` |")) || "";
  assert.ok(efRow.includes("; v4 (the gap weeks - Astra's A9, section 3's \"2026-12-16 - the gap weeks\") deployed 2026-12-16 16:58:42 UTC through the Supabase connector, live as the platform's version 6 (its dry-run proof `200`, `ok` `true`; the live copy stores line 1018's byte-order-mark escape as the character itself - the same behaviour) | never |") && !/NOT deployed/.test(efRow), "the east-feed-refresh row names v4 as deployed, after v3");
  const s7 = readme.slice(readme.indexOf("## 7.")).replace(/\s+/g, " ");
  assert.ok(s7.includes("The gap weeks (section 3, \"2026-12-16 - the gap weeks\"; `east-feed-refresh` v4 - deployed 2026-12-16 16:58:42 UTC by Claude Code (SIL) through the Supabase connector, live as the platform's version 6): the backup is the live v3 that step 1 read back (" + h(EAST_LISTS_DEPLOYED_SHA256) + ", `EAST_LISTS_DEPLOYED_SHA256`) - main `4bb1a85`'s `edge-functions/east-feed-refresh/index.ts`, the same bytes.") && s7.includes("`supabase functions deploy east-feed-refresh --workdir <a workdir holding it> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it.") && s7.includes("one character off the backup, the same behaviour."), "section 7: v4's rollback - the v3 backup, main 4bb1a85's bytes, the same flags, the connector's one character");
  const s5 = readme.slice(readme.indexOf("### east-feed-refresh (Prompt 31 Part A"), readme.indexOf("## 6."));
  assert.ok(s5.includes("#   v4 (the gap weeks, deployed 2026-12-16 16:58:42 UTC - section 3's \"2026-12-16 - the gap weeks\") names the published Mondays:") && !/v4 \(the gap weeks - prepared/.test(s5), "section 5's sample: v4 deployed, never 'prepared'");
});
// pin added 12/16 (A9's deploy record step): the live copy (the platform's version 6, read back through the Supabase connector) is
// this source with refreshBody's six-character escape of the byte-order mark stored as the character itself - derived here from the
// source, so the README's live hash cannot drift from it. The escape and the character strip the same: one leading mark, nothing else.
check("A9 deploy (12/16): the live east-feed-refresh is this source with ONE character stored as itself - refreshBody's escape of the byte-order mark; written back as the escape it is GAP_WEEKS_DEPLOYED_SHA256's bytes; with the character, GAP_WEEKS_LIVE_SHA256 (71,775 bytes); both regexes strip the same", () => {
  const ESC = "\\" + "uFEFF", BOM = String.fromCharCode(0xfeff); // built from parts: a typed escape would come out as the character
  const src = fs.readFileSync(path.join(ROOT, "edge-functions/east-feed-refresh/index.ts"), "utf8");
  const sha = (s) => require("crypto").createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
  assert.strictEqual(sha(src), GAP_WEEKS_DEPLOYED_SHA256, "the source is the deployed v4's file");
  assert.strictEqual(src.split(ESC).length - 1, 1, "the source holds the escape once");
  assert.ok(src.includes("  try { body = JSON.parse(text.replace(/^" + ESC + "/, \"\")); } catch (_e) { return no(\"it is not JSON\"); }"), "... in refreshBody's line");
  assert.ok(!src.includes(BOM), "the source holds no byte-order-mark character");
  const live = src.replace(ESC, BOM);
  assert.strictEqual(sha(live), GAP_WEEKS_LIVE_SHA256, "with the escape stored as its character it is the live copy");
  assert.strictEqual(Buffer.byteLength(live, "utf8"), 71775, "71,775 bytes, as read back");
  assert.strictEqual(Buffer.byteLength(src, "utf8") - Buffer.byteLength(live, "utf8"), 3, "three bytes fewer: six ASCII characters became one three-byte character");
  const reEsc = new RegExp("^" + ESC), reChar = new RegExp("^" + BOM);
  [BOM + "{}", "{}", BOM + BOM + "{}", " " + BOM + "{}", BOM].forEach((t) => assert.strictEqual(t.replace(reEsc, ""), t.replace(reChar, ""), "the escape and the character strip the same: " + JSON.stringify(t)));
  assert.strictEqual((BOM + "{}").replace(reChar, ""), "{}", "one leading mark is stripped");
  assert.strictEqual((BOM + BOM + "{}").replace(reChar, ""), BOM + "{}", "only one");
});
// CLAUDE.md, the build guide and the rules doc say the second ship is OUT - its calendar file on main since 12/5 (2026.12.04c), its
// three functions deployed 2026-12-05 - windowed around each mention, as the record steps' sweeps are: no mention there may say
// its functions are not deployed (NOT below). (Flipped deliberately 12/5, the deploy's record step, as this comment said it would
// be: until then the docs said the functions were not deployed and the sweep refused a deployed / live / shipped marker - OUT;
// before the main push this comment read "... say the second ship is BUILT and not live".)
check("P43 ship 2 (5): CLAUDE.md, the build guide (28.5, 28.7) and the rules doc (section 8 item 35, thirteen readings to confirm) name the second ship as built 12/4, built again that evening with the swap, its calendar file on main (2026.12.04c) and its three functions deployed 2026-12-05 - the three versions, the swap, the shared reading, the script, Faraz's own step; the build guide states what the daily East refresh reads and what the Davenport app's copy holds; and no mention of the second ship's versions or its script in CLAUDE.md or the docs says its functions are not deployed", () => {
  const flatOf = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\s+/g, " ");
  const cm = flatOf("CLAUDE.md"), guide = flatOf("docs/SILVIS-BUILD-GUIDE.md"), rules = flatOf("docs/SILVIS-CALL-RULES.md");
  // pins moved deliberately 12/4 evening (built again on top of Prompt 44, with the swap): the status names both branches and the swap
  // has its sentence; the readings are item 35 (they read "built 12/4 on branch `p43-ship2` - nothing of it pushed or deployed."
  // and "item 34" before - Prompt 44 took item 34)
  assert.ok(cm.includes("On a swap day (Prompt 44 - the cover is also the backup) the calendars' Backup line says who backs up the day part, the cover is reminded once for both parts, and the digest's Day cover line names the swap."), "CLAUDE.md's swap sentence");
  // pins moved deliberately 12/5 (the second ship on main - 74f92d7, live as 2026.12.04c): they read "... (Faraz's go) - nothing
  // of it on main or deployed." and "Faraz's own steps: the go for main (the calendar file - a new app version) and ..."; moved
  // again 12/5 (the deploy's record step): they read "... live as 2026.12.04c), the three functions not deployed." and "Faraz's own
  // step: `deploy-day-cover-functions-r2.sh` for the three functions (the 12/4 kit without `-r2` is superseded), then its proof (..."
  // moved again 12/5 (the proof's record step): it read "...; his own step left: its proof (`edge-functions/README.md` \u00a73, \"...\"; build
  // guide \u00a728.7). Readings to confirm: \u00a78 item 35."
  assert.ok(cm.includes("Prompt 43's second ship (the day cover in the calendars, the reminder and the digest; Faraz's go 12/4): built 12/4 on branch `p43-ship2` (pushed 12/4 evening, CI green) and built again that evening on top of Prompt 44, with the swap, on branch `p43-ship2-swap` (Faraz's go); on main since 2026-12-05 04:51:29Z (`74f92d7`, Faraz's go; the build `9e0751d`, live as 2026.12.04c), the three functions deployed 2026-12-05 15:21 UTC (Faraz's `deploy-day-cover-functions-r2.sh`).") && cm.includes("`calendar-sync` v9 (the cover's own \"Silvis Day cover 7a-5p\" events, the group title's D part, a \"Day cover: ...\" line in each description), `daily-reminder` v13 (the cover is reminded like a holder - his own hour, his own switches, his followers - and every reminder of a covered day says who has which hours) and `office-notifications` v9 (the digest's Day cover lines; the baseline keeps the cover and stays version 2)") && cm.includes("Faraz ran `deploy-day-cover-functions-r2.sh` on 2026-12-05 (DEPLOYED AND VERIFIED, 15:21 UTC; the 12/4 kit without `-r2` is superseded); its two dry-run proofs ran the same day, 19:25-19:26 UTC, in a separate session, from a prompt Claude Code wrote at his ask, which he sent there: both 200, the digest's with a Day cover line - only v9 writes one (`edge-functions/README.md` " + DCV_SEC + "3, \"" + DCV_TITLE + "\"; build guide " + DCV_SEC + "28.7). To observe: the first reminder of a covered day (Sun 12/6 evening) and the first live weekly digest on v9 (Mon 12/7 11:00 UTC). Readings to confirm: " + DCV_SEC + "8 item 35."), "CLAUDE.md's second-ship lines");
  assert.ok(cm.includes("until then they read a covered day as the primary's whole day"), "CLAUDE.md still says what the calendars, the reminder and the digest read until then");
  const g7 = guide.slice(guide.indexOf("### 28.7 The second ship: the calendars, the reminder and the digest (12/4)"));
  // pin moved deliberately 12/5 (the calendar file on main - 74f92d7, live as 2026.12.04c): it read "... (his go). None of it is out
  // yet: the calendar file goes out with a push to `main`, the three functions with Faraz's `deploy-day-cover-functions-r2.sh` - ...";
  // moved again 12/5 (the deploy's record step): it read "... live as 2026.12.04c). The three functions go out with Faraz's
  // `deploy-day-cover-functions-r2.sh` - `edge-functions/README.md` section 3, ..., has the plan, the order, the proof and the rollback.*"
  assert.ok(g7.length > 500 && g7.includes("*Status: built 2026-12-04 on branch `p43-ship2` (Faraz's go to start it that day), and built again that evening on top of Prompt 44 (section 29 - the swap) on branch `p43-ship2-swap` (his go). The calendar file is out: on `main` since 2026-12-05 04:51:29Z (`74f92d7`, his go; the build `9e0751d`, live as 2026.12.04c), and the three functions since 2026-12-05 15:21 UTC (Faraz's `deploy-day-cover-functions-r2.sh`: `calendar-sync` v9, `office-notifications` v9, `daily-reminder` v13) - `edge-functions/README.md` section 3, \"" + DCV_TITLE + "\", has the plan, the order, the proof, the rollback and what was observed.*"), "the build guide's 28.7 and its status");
  // pin moved deliberately 12/4 evening (revision ae applied - record step 82cb9de): its last string read "Until revision ae is
  // applied the database refuses a swap, so none reaches them"; moved again 12/5 (the calendar file on main, 2026.12.04c): it read
  // "... stand: until these versions are deployed, the calendars, the reminder and the digest read those days as plain primary and backup days."
  // moved again 12/5 (the deploy's record step): it read "... stand: until the three functions are deployed, the subscribed calendars,
  // the reminder and the digest read those days as plain primary and backup days (the app's calendar file reads them since 2026.12.04c)."
  ["**One reading of a row, shared.**", "`@dayCover` (`dcOfRow`, `dcHours`, `dcKeeps`)", "**The calendars** (`helpers.buildICSEvents` and `calendar-sync`'s `@icsCore`, changed together", "\"Silvis Day cover 7a-5p\" (UID `silvis-<start>-cover@silvis-call`)", "**The reminder** (`daily-reminder`, the hourly mode).", "there is no separate switch", "so `send-notification` is not redeployed", "**The digest** (`office-notifications`).", "stays version 2", "A cover set again, the same, beside a new primary (the database clears a cover with its primary) has its line too, so the office reads who keeps the night.", "even one a publish notice sent before the deploy announced", "**A schedule without a cover is untouched** in all four", "a run that holds one is drawn anew (its group bar splits at the covered day, its descriptions gain the Day cover line)", "A follower of two of the day's three gets one reminder for each", "**Not changed, and why.**", "**Rolling back.**", "the database part is rolled back only after them - they name its columns", "**A swap day** (section 29 - the cover is also the day's backup, and the two trade places for the day part; built 12/4 evening on top of Prompt 44).", "(`dcIsSwap` is `dayCoverIsSwap`)", "\"Backup: Philip (Fierce backs up 7a-5p)\", the week rows' words; the group title names the backup of record.", "The reminder reminds two people: the primary, then the cover ONCE, as the cover", "\"Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)\", `dayCoverSwapText`'s words", "Revision ae is applied (2026-12-05 01:15:58Z) and the week's two swaps (Mon 12/7, Tue 12/8) stand: the calendars, the reminder and the digest read them as swaps - the app's calendar file since 2026.12.04c, the three functions since their deploy (2026-12-05)."].forEach((s) => assert.ok(g7.includes(s), "28.7 says: " + s));
  assert.ok(guide.includes("It READS `schedule_days` in one place: when a refresh meets a new or changed East vacation range it counts the published days the person holds inside it - primary and backup - for the warning in its audit row (and the day before the range when he holds a trailing-edge role there - the primary by default). A day he only COVERS is not in that count (the app's own warning lists it - `eastVacationConflicts`, 28.3)."), "28.5: what the daily East refresh reads, and what it does not count");
  assert.ok(g7.includes("The Davenport app's copy of the Silvis schedule holds the primary and the backup only (28.5): the day the East-code surgeon covers at Silvis is not in it, so Davenport's own generator and its \"My call\" card do not see him busy that day - its rule against a Davenport call over his Silvis primary day (`silvisBusy`, hard) does not stop one over his cover hours, since a day he only covers is neither a primary nor a backup day there. A change in the Davenport app, not here."), "28.7: what the Davenport app's copy holds");
  // what the East refresh statement rests on: its one schedule read and its held-day test, as the source has them
  assert.ok(erSrc.includes("rest(`schedule_days?select=day,primary_id,backup_id&day=gte.${span.from}&day=lte.${span.to}&order=day.asc`)") && erSrc.split("schedule_days?select=").length - 1 === 1 && erSrc.includes("if (r && (r.primary_id === n.person_id || r.backup_id === n.person_id)) out[d] = true;"), "east-feed-refresh: one schedule read (primary and backup), the held-day test on those two");
  assert.ok(erSrc.includes("const roles = trailingRoles && typeof trailingRoles.indexOf === \"function\" ? trailingRoles : [\"primary\"];") && erSrc.includes("if (rb && ((roles.indexOf(\"primary\") >= 0 && rb.primary_id === n.person_id) || (roles.indexOf(\"backup\") >= 0 && rb.backup_id === n.person_id))) out[before] = true;"), "east-feed-refresh: the day before the range for a trailing-edge role (the primary by default) - as 28.5 says");
  // pins moved deliberately 12/4 evening (built again on top of Prompt 44, which took item 34): the second ship's readings are item 35,
  // after the swap's item 34 - thirteen, (k)-(m) the swap's (they read item 34, (a)-(j), ten, "built 12/4; live ..." before)
  const i35 = rules.indexOf(" 35. **The day cover in the calendars, the reminder and the digest (Faraz 12/3, Prompt 43 part D - the second ship)");
  assert.ok(i35 > rules.indexOf(" 34. **The day cover swap and the cover's pay (Faraz 12/4, Prompt 44)") && rules.indexOf(" 34. **The day cover swap and the cover's pay (Faraz 12/4, Prompt 44)") > rules.indexOf(" 33. **The day cover (Faraz 12/3, Prompt 43)"), "the rules doc's item 35 follows item 34 (the swap), which follows item 33");
  // pin moved deliberately 12/7 (SIL gap 4): item 36 (roster call dates) follows item 35, so item 35 ends where item 36 begins (it ran to
  // the end of the document before)
  const i36 = rules.indexOf(" 36. **Roster call dates kept by every writer (Faraz 12/7", i35); // rules is read flat here (" 35. **" above)
  const item35 = i36 > 0 ? rules.slice(i35, i36) : rules.slice(i35);
  assert.strictEqual(Array.from(item35.matchAll(/ \(([a-z])\) \*\*/g)).map((m) => m[1]).join(""), "abcdefghijklm", "item 35's readings are lettered (a)-(m), in order");
  assert.strictEqual(Array.from(item35.matchAll(/\*\*confirm\*\*/g)).length, 13, "thirteen readings to confirm");
  ["(k) **A swap day in the calendars** (item 34 - the cover is also the backup):", "\"Backup: Philip (Fierce backs up 7a-5p)\" (the week rows' words)", "(l) **A swap day's reminders:** two people, not three - the primary, then the cover ONCE, as the cover:", "(subject \"... you are the Silvis DAY COVER and BACKUP\", one phone notice, his followers one each)", "(m) **A swap in the digest:** the Day cover line names it - \"Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)\", the app's own words", "and a swap day as the primary's whole day and the backup's whole day (item 34 h)"].forEach((s) => assert.ok(item35.includes(s), "item 35 says: " + s));
  // pins moved deliberately 12/5 (the calendar file on main - 74f92d7, 2026.12.04c): they read "...; live with its push and
  // its deploy; readings taken, confirm.**" and "**Not live until** the calendar file goes out with a push to main and Faraz runs the
  // functions' deploy script."; "on the tests' made-up week, not the live one" added (the 12/4 confirmation review); moved again 12/5 (the
  // deploy's record step): they read "... the three functions with Faraz's deploy; readings taken, confirm.**" and "**Live in part:** the
  // calendar file since main 74f92d7 on 12/4 evening (2026.12.04c); the three functions once Faraz runs their deploy script."
  ["built 12/4, built again 12/4 evening on top of item 34 (the swap); the calendar file on main since 12/4 evening (74f92d7, 2026.12.04c), the three functions deployed 12/5; readings taken, confirm.**", "**Live:** the calendar file since main 74f92d7 on 12/4 evening (2026.12.04c), the three functions since Faraz's deploy on 12/5 (calendar-sync v9, office-notifications v9, daily-reminder v13).", "on the tests' made-up week, not the live one: \"Day cover: 12/7-12/9 Acton 7a-5p (Fierce keeps 5p-7a), 12/10 none\".", "(a) **The cover's calendar event is an all-day bar with the hours in its title,**", "(b) **The group calendar names the cover in the title**", "(c) **The primary's own event keeps its title**", "(d) **The backup reads the cover too,**", "(e) **The cover is reminded like a holder:**", "there is no separate switch for cover reminders", "(f) **The reminder's words**", "(g) **The digest**", "(h) **Two wordings reach the office:**", "(i) **In the timed form the primary's event stays 07:00 to 07:00**", "(j) **Left as they are:**"].forEach((s) => assert.ok(item35.includes(s), "item 35 says: " + s));
  // The sweep's history (each step moved deliberately): until the main push (12/5 04:51Z) it refused a deployed / live / shipped
  // marker near any mention ("no doc says the second ship is out"). At the main push its comment, the check's title and its message
  // said it guards the three FUNCTIONS (they read "the second ship is out" / "and not live", "Faraz's two steps" and "says deployed,
  // live or shipped" / "it is deployed or live"), while its pattern, OUT, stayed as it was: "DEPLOYED", "deployed 2026-12...", "is /
  // are / went live", "live since", "shipped 12/5" to "shipped 12/19". At the deploy's record step (12/5) it flipped, as the header
  // said it would: NOT below refuses, near any mention of the ship, the wordings the docs used while the functions were not deployed
  // and a few more. NOT is a narrow backstop - it reads only a window around each mention (160 characters before, 200 after) and a
  // short list of wordings: on c061691's CLAUDE.md and docs it found 5 of the 15 passages the record step changed there. The record
  // is carried by the explicit pins - the ones above and DCV_RECORD_DOC_PINS below, each sentence the record step changed in its new
  // words: every one of the step's doc changes, reverted alone, fails this suite, NOT switched off or not (checked 12/5).
  const docs = ["CLAUDE.md"].concat(fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => "docs/" + f));
  const NAMES = /calendar-sync`? v9|daily-reminder`? v13|office-notifications`? v9|deploy-day-cover-functions|second ship/g;
  const NOT = /waiting for its deploy|\bnot (?:yet )?deployed|still to be deployed|until Faraz's deploy|(?:waits?|awaits?) (?:for )?Faraz's deploy|with Faraz's deploy|once Faraz runs|until the three functions are deployed|until these (?:three|versions) are deployed|only once `?calendar-sync`? v9 is deployed|\*\*Live in part/i;
  const hits = [];
  let seen = 0;
  docs.forEach((rel) => {
    const t = flatOf(rel);
    for (const m of t.matchAll(NAMES)) {
      seen++;
      const w = t.slice(Math.max(0, m.index - 160), m.index + 200);
      if (NOT.test(w)) hits.push(rel + ": ..." + w.slice(0, 200) + "...");
    }
  });
  assert.ok(seen >= 8, "the sweep met the second ship's mentions (" + seen + ")");
  assert.deepStrictEqual(hits, [], "no mention of the second ship in CLAUDE.md or the docs says its three functions are not deployed (NOT) - they were deployed 2026-12-05");
  // the record step's doc sentences, each in its new words (12/5)
  const onb = flatOf("docs/ONBOARDING.md");
  const DCV_RECORD_DOC_PINS = [
    [cm, "until then they read a covered day as the primary's whole day; the calendar file reads it since 2026.12.04c, the other three since 2026-12-05)."],
    [cm, "Revision ae is applied and the week's two swaps (12/7, 12/8) stand: the subscribed calendars, the reminder and the digest read them as swaps since the three functions' deploy (2026-12-05), the app's calendar file since 2026.12.04c."],
    [onb, "The calendar file shows the cover since 2026.12.04c (12/4 evening), and the subscribed calendars, the morning reminder and the weekly office digest since 12/5."],
    [guide, "compares them; the live feed is v9 since 2026-12-05, so it matches on a run that holds a covered day too)"],
    [guide, "where it stands: the calendar file reads the cover since its push (12/4 evening, 2026.12.04c), the subscribed calendars, the reminder and the digest since Faraz's deploy (2026-12-05 15:21 UTC) - the sentence above is the state before them."],
    [guide, "does since 12/4 evening (2026.12.04c), the other three since Faraz's deploy (2026-12-05)."],
    [rules, "(the calendar file reads it since 12/4 evening - 2026.12.04c, item 35; the other three since 12/5). **confirm** (k)"],
    [rules, "(h) **The second ship of 12/3 (now out - item 35):**"],
    [rules, "**The second ship (item 35):** the calendar file names the cover since 2026.12.04c (12/4 evening), the subscribed feeds, the morning reminder and the weekly office digest since 2026-12-05 (Faraz's deploy)."],
    [rules, "name the swap); the calendar file reads it since 12/4 evening (2026.12.04c), the other three since 12/5. **confirm** (i)"],
  ];
  DCV_RECORD_DOC_PINS.forEach(([doc, s]) => assert.ok(doc.includes(s), "the record step's sentence: " + s.slice(0, 100)));
  assert.ok(!onb.includes("**Not yet:** the subscribed calendars") && !rules.includes("(h) **Not yet - the second ship of 12/3:**") && !rules.includes("**Not yet - a second ship:**"), "no 'Not yet' left for the second ship");
});

/* ---- a schedule without a cover, against the versions deployed until 2026-12-05 ----
   (Moved deliberately 12/5, the deploy's record step: this heading and the check's title read "... the DEPLOYED versions" -
   calendar-sync v8, daily-reminder v12 and office-notifications v8 were the deployed versions until calendar-sync v9,
   office-notifications v9 and daily-reminder v13 were deployed 2026-12-05; the hashes stay the record of their output.)
   Every hash below was captured on 2026-12-04 by this very check - the same worlds, the same fakes, the same clocks - run on
   the DEPLOYED sources (calendar-sync v8, daily-reminder v12, office-notifications v8: main bfbba01's files):
     P43_CAPTURE=<a folder holding them as <slug>/index.ts> node test/edge-functions.test.js
   prints the list instead of comparing, and refuses a file that is not the deployed version by its sha256. The prepared versions
   must give the same bytes for a schedule that holds no cover: every answer, every e-mail (address, subject, HTML), every phone
   notice (decrypted), the device bookkeeping, every log line, every baseline written and every calendar served. Left out, because
   it differs on purpose: the schedule read's own select (it names the three cover columns - checked above); the rows are served
   as PostgREST serves them, the selected columns only. A hash is the first 16 hex digits of the sha256 of the run's JSON. */
const DCV_UNCHANGED = {
  reminder: {
    "live at 17:00": "2356d86f8bb6503e",
    "dry at 17:00": "3c69219128be09be",
    "live at 20:00": "359a8755088df065",
    "dry at 20:00": "c55c5a2cb8a49ad1",
    "an outside primary": "ababd48131eb91bd",
    "no backup, a note": "7b3d3e3e262c4a27",
    "an open day": "85612d1de79d6f58",
    "no row": "7d5c86b71803f966",
    "live at 17:00 with phones": "a0342ce5d067cc7a",
    "dry at 17:00 with phones": "be773d1212e0ca0e",
    "live at 20:00 with phones": "0ec3438ad0c70fa3",
  },
  digest: {
    "a change, live": "4c194a15cde777bc",
    "a change, dry": "5caa2d3156b1b0c2",
    "a quiet week, live": "193c2bbd509acb48",
    "a quiet week, dry": "0fcd5bc61cad756b",
    "the rebaseline": "15045f154670c72b",
    "a first run, live": "47747e00117ad1f0",
    "a first run, dry": "d0db99e2a917dd81",
    // captured again 12/16 from bfbba01's files (P43_CAPTURE): since v10 "a publish" hashes its answer and e-mails only - it read
    // 96e3a54fba45cd64, the baseline written and the log lines in the hash too; the other 27 came back unchanged
    "a publish": "86f49662bfaf0340",
    "an outside primary, an open slot, a vacation; live": "fc7cda6a0cf1ae17",
    "an outside primary, an open slot, a vacation; dry": "2637afab8dfe2eeb",
  },
  calendar: {
    "the group": "0274dcb48ff0a1c1",
    "?surgeon=NF": "30b1322413052ae3",
    "?surgeon=AFP": "193ca508b1aa1a70",
    "?surgeon=FAK": "faf15c8507fe28aa",
    "?surgeon=FAK&timed=1": "7cf9dd1c3ee29d6c",
    "?timed=1": "c79a1aa0ae40526b",
    "?surgeon=ZZZ": "71833b03af0ac0d7",
  },
};
acheck("P43 ship 2 (6) a schedule WITHOUT a cover is answered, mailed, pushed, logged, stored and served byte for byte as the versions deployed until 2026-12-05 do it (calendar-sync v8, daily-reminder v12, office-notifications v8 - each hash captured from those sources by this same check, P43_CAPTURE): the hourly reminder live and dry, at its hour and at another, with phones and without, behind an outside primary, without a backup, on an open day and with no row; the digest with a change live and dry, on a quiet week live and dry, the rebaseline, a first run live and dry, a publish, and a week with an outside primary, an open slot and a vacation; the calendar for the group, three surgeons, the timed form and an unknown code", async () => {
  const crypto = require("crypto");
  const h16 = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
  const CAP = process.env.P43_CAPTURE || "";
  const saved = { z: Z_JS, on: onJsCache.v8, cs: CS_JS };
  const got = { reminder: {}, digest: {}, calendar: {} };
  try {
    if (CAP) {
      const { stripTypeScriptTypes } = require("node:module");
      const want = { "calendar-sync": RETRY_DEPLOYED_SHA256["calendar-sync"], "daily-reminder": CLOSE_TEXT_DEPLOYED_SHA256, "office-notifications": OFFICE_BODY_DEPLOYED_SHA256 };
      const src = {};
      for (const slug of Object.keys(want)) {
        const buf = fs.readFileSync(path.join(CAP, slug, "index.ts"));
        assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), want[slug], "P43_CAPTURE: " + slug + "/index.ts is not the deployed version");
        src[slug] = buf.toString("utf8");
      }
      const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
      Z_JS = stripTypeScriptTypes(src["daily-reminder"].replace(imp, ""));
      onJsCache.v8 = stripTypeScriptTypes(src["office-notifications"].replace(imp, ""));
      CS_JS = stripTypeScriptTypes(src["calendar-sync"]);
    }
    // the reminder. Tomorrow is Wed 10/21 (Z_DAY): Burchett primary, Khan backup in the plain world
    {
      const { env } = await zEnv();
      const AT20 = "2026-10-21T01:00:00Z";   // Tue 10/20 20:00 CDT - f3's hour
      const PHONES = [[Z_A.a1, "u-s1"], [Z_A.a2, "u-s2"], [Z_A.a5, "u-s2b", 410], [Z_F.f1, "u-f1", 500, 2], [Z_F.f2, "u-f2"], [Z_F.f3, "u-f3"], [Z_F.f4, "u-f4"]];
      const runs = [
        ["live at 17:00", {}, Z_AT17, {}, null],
        ["dry at 17:00", {}, Z_AT17, { dryRun: true }, null],
        ["live at 20:00", {}, AT20, {}, null],
        ["dry at 20:00", {}, AT20, { dryRun: true }, null],
        ["an outside primary", { day: { day: Z_DAY, primary_id: null, backup_id: "s1", external_cover: "Dr. Outside", note: null } }, Z_AT17, {}, null],
        ["no backup, a note", { day: { day: Z_DAY, primary_id: "s2", backup_id: null, external_cover: null, note: "a <note> & more" } }, Z_AT17, {}, null],
        ["an open day", { day: { day: Z_DAY, primary_id: null, backup_id: null, external_cover: null, note: null } }, Z_AT17, {}, null],
        ["no row", { day: null }, Z_AT17, {}, null],
        ["live at 17:00 with phones", {}, Z_AT17, {}, PHONES],
        ["dry at 17:00 with phones", {}, Z_AT17, { dryRun: true }, PHONES],
        ["live at 20:00 with phones", {}, AT20, {}, PHONES],
      ];
      for (const [label, over, at, body, phones] of runs) {
        const w = zWorld(Object.assign({ htmls: [], pickDay: true }, over));
        const keys = phones ? await zDevices(w, phones) : {};
        const r = await zCall(zHandler(env, w, at), body);
        const notices = [];
        for (const p of w.pushes) notices.push({ to: p.endpoint, notice: JSON.parse(Buffer.from((await p30Decrypt(p.body, keys[p.endpoint])).plain.slice(0, -1)).toString("utf8")) });
        notices.sort((a, b) => (a.to + a.notice.tag < b.to + b.notice.tag ? -1 : 1));
        const devices = w.subs.map((s) => { const c = Object.assign({}, s); delete c.p256dh; delete c.auth; return c; });
        // the sends run side by side, so the ORDER of the bookkeeping writes (and of the ids inside one) and of the push log
        // lines follows the clock: each list is sorted here - what is written and logged is compared, not which send came back
        // first
        const byText = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
        const patches = w.patches.map((p) => ({ ids: p.ids.slice().sort(), body: p.body })).sort(byText), deletes = w.deletes.map((l) => l.slice().sort()).sort(byText);
        if (label === "live at 17:00") assert.ok(r.status === 200 && w.mails.length >= 2 && w.htmls.length === w.mails.length, "the plain world mails: " + r.text.slice(0, 160));
        if (label === "live at 17:00 with phones") assert.ok(notices.length === 5 && w.deletes.length === 1, "the phones' world pushes: " + notices.length + " notices, " + w.deletes.length + " delete");
        if (label.indexOf("dry") === 0) assert.ok(w.mails.length === 0 && w.pushes.length === 0, "a dry run sends nothing");
        got.reminder[label] = h16({ status: r.status, text: r.text, mails: w.mails, htmls: w.htmls, notices, patches, deletes, devices, logs: w.logs.slice().sort() });
      }
    }
    // the digest. Today (Central) is Mon 11/30; the plain world has one change since the last digest (12/1's primary)
    {
      const quiet = [{ day: "2026-12-01", primary_id: "s1", backup_id: "s3", external_cover: null }, { day: "2026-12-02", primary_id: "s4", backup_id: "s1", external_cover: null }];
      // 12/1 an outside primary; 12/2 both the primary and the backup changed (the order of a day's lines); 12/5 a day the
      // baseline does not hold
      const mixed = { days: [{ day: "2026-12-01", primary_id: null, backup_id: "s3", external_cover: "Atwell" }, { day: "2026-12-02", primary_id: "s6", backup_id: null, external_cover: null }, { day: "2026-12-05", primary_id: "s6", backup_id: "s2", external_cover: null }],
        timeOff: [{ person_id: "s3", start_date: "2026-12-20", end_date: "2026-12-27" }, { person_id: "s1", start_date: "2026-12-10", end_date: "2026-12-12" }] };
      const changes = [{ day: "2026-12-01", role: "primary", from: "s1", to: "s2" }, { day: "2026-12-02", role: "backup", from: "s1", to: null }, { day: "2026-12-03", role: "primary", from: "OPEN", to: "Dr. Outside (external cover)" }];
      const lines = ["12/1 P Khan -> Burchett", "12/2 B Khan -> OPEN", "12/3 P OPEN -> Dr. Outside (external cover)"];
      const runs = [
        ["a change, live", {}, { mode: "digest" }, {}],
        ["a change, dry", {}, { mode: "digest", dryRun: true }, {}],
        ["a quiet week, live", { days: quiet }, { mode: "digest" }, {}],
        ["a quiet week, dry", { days: quiet }, { mode: "digest", dryRun: true }, {}],
        ["the rebaseline", {}, { mode: "rebaseline" }, {}],
        ["a first run, live", { baseline: null }, { mode: "digest" }, {}],
        ["a first run, dry", { baseline: null }, { mode: "digest", dryRun: true }, {}],
        ["a publish", {}, { mode: "publish", period_label: "Dec 1 - Dec 3", changes, change_lines: lines, groups: [{ key: "2026-12", label: "December 2026", lines }] }, { jwt: "jwt-scheduler" }],
        ["an outside primary, an open slot, a vacation; live", mixed, { mode: "digest" }, {}],
        ["an outside primary, an open slot, a vacation; dry", mixed, { mode: "digest", dryRun: true }, {}],
      ];
      for (const [label, over, body, opts] of runs) {
        const w = onWorld(Object.assign({ htmls: [], pickDays: true }, over));
        const r = await onCall(w, body, opts);
        if (label === "a change, live") assert.ok(r.status === 200 && w.mails.length === 2 && w.states.length === 1, "the plain world mails both contacts and writes the baseline: " + r.text.slice(0, 160));
        if (label === "a publish") assert.ok(r.status === 200 && w.mails.length === 2 && r.body.changes_rendered === 3, "the publish mails: " + r.text.slice(0, 160));
        if (label.indexOf(", dry") > 0) assert.ok(w.mails.length === 0 && w.states.length === 0, "a dry run sends and writes nothing");
        // pin moved deliberately 12/16 (office-notifications v10, what the office was told): the keys v10's answers add
        // (ON_V10_KEYS) are taken out before the hash - v8's answers have none, so its hashes stand. A publish now moves the
        // baseline only for what its e-mail showed and logs its contacts' blank addresses and its ref, so "a publish" holds its
        // answer and its e-mails to v8's, and its baseline and log lines are held by the v10 checks (it hashed both too; its hash
        // captured again from bfbba01's files with P43_CAPTURE, every other hash unchanged). Kept intent: no cover, no difference
        // but the ones v10 makes on purpose
        const text = onV10Text(r.text);
        got.digest[label] = h16(label === "a publish" ? { status: r.status, text, mails: w.mails, htmls: w.htmls } : { status: r.status, text, mails: w.mails, htmls: w.htmls, states: w.states, logs: w.logs });
      }
    }
    // the calendar. The clock is fixed, so DTSTAMP is too
    {
      const days = [row("2026-12-01", "s2", "s3"), row("2026-12-02", "s2", "s3"), row("2026-12-03", "s2", "s4"), row("2026-12-04", null, null), row("2026-12-05", null, "s1", "Lee"), row("2026-12-06", "s1", null),
        row("2026-12-07", "s5", "s4"), row("2026-12-08", "s5", "s4"), row("2026-12-09", "s5", "s4"), row("2026-12-10", "s5", "s1"), row("2026-12-11", "s5", "s4"), row("2026-12-12", "s5", "s4"), row("2026-12-13", "s5", "s4"), row("2026-12-14", "s5", "s4")];
      let all = "";
      for (const q of ["", "?surgeon=NF", "?surgeon=AFP", "?surgeon=FAK", "?surgeon=FAK&timed=1", "?timed=1", "?surgeon=ZZZ"]) {
        const r = await csGet({ days: days.map((d) => Object.assign({}, d)), calls: [] }, q, "2026-12-04T18:00:00Z");
        if (q === "") assert.ok(r.status === 200 && /BEGIN:VEVENT/.test(r.text), "the group calendar is served");
        if (q === "?surgeon=ZZZ") assert.strictEqual(r.status, 404, "an unknown code");
        all += r.text;
        got.calendar[q || "the group"] = h16({ status: r.status, type: r.type, text: r.text, logs: r.logs });
      }
      assert.ok(!/Day cover|-cover@/.test(all), "no cover in the rows, no cover word in a calendar");
    }
  } finally { Z_JS = saved.z; onJsCache.v8 = saved.on; CS_JS = saved.cs; }
  if (CAP) { console.log("P43_CAPTURE " + JSON.stringify(got)); return; }
  assert.deepStrictEqual(got, DCV_UNCHANGED, "a schedule without a cover: a prepared version's output differs from its deployed version's (each hash captured from the deployed source)");
});
// the docs say what check (6) holds, and how many schedules it runs - the number is the check's own
check("P43 ship 2 (6) the docs: edge-functions/README.md section 3 (the record) and the build guide's 28.7 say that a schedule without a cover is held to hashes of the deployed versions' output, byte for byte, by check (6), on its 28 schedules", () => {
  const n = Object.values(DCV_UNCHANGED).reduce((k, g) => k + Object.keys(g).length, 0);
  assert.strictEqual(n, 28, "check (6) runs 28 schedules without a cover - the docs say 28");
  const flat = (s) => s.replace(/\s+/g, " ");
  const guide = flat(fs.readFileSync(path.join(ROOT, "docs/SILVIS-BUILD-GUIDE.md"), "utf8"));
  const g7 = guide.slice(guide.indexOf("### 28.7 The second ship: the calendars, the reminder and the digest (12/4)"));
  assert.ok(g7.includes("One more (\"P43 ship 2 (6)\") holds the prepared versions, on " + n + " schedules without a cover, to hashes of what the deployed versions (main `bfbba01`'s files) give on the same schedules: the same answers, e-mails, phone notices, log lines, baselines and calendars, byte for byte."), "28.7 names the check");
  const rd = flat(readme);
  const at = rd.indexOf("### " + DCV_TITLE);
  assert.ok(at > 0, "the README's section 3 record");
  assert.ok(rd.slice(at).includes("`test/edge-functions.test.js` holds this to the byte: its check \"P43 ship 2 (6)\" holds the prepared versions, on " + n + " schedules without a cover, to hashes of what the deployed versions (main `bfbba01`'s files) give on the same schedules - every answer, e-mail, phone notice, log line, baseline and calendar (`P43_CAPTURE=<a folder with those three files>` captures the hashes again)."), "the README record names the check");
});
/* P43-SHIP2-SECTION-END */
/* P43-SWAP-SECTION-BEGIN */
/* =====================================================================
   Prompt 43's second ship, built again on top of Prompt 44 (Faraz, 12/4 evening: teach it the swap before main). The swap -
   revision ae: a day's cover may also be its backup, and the two trade places for the day part (the primary backs the cover up
   in the cover's hours, the cover backs the primary up the rest of the shift). helpers.js dayCoverOf reads such a cover since
   Prompt 44, and the shared '@dayCover' block now reads it the same way (dcOfRow) and says it is a swap (dcIsSwap, pinned to
   dayCoverIsSwap). The three functions say who backs up when: every calendar Backup line, ONE reminder for the cover who is
   also the backup, the digest's Day cover line. Check "P43 swap (6)" holds a covered week that is NO swap to hashes of what
   c44df28 - the version reviewed on 12/4 - gives on it: the swap changed nothing else.
   ===================================================================== */
const DCS_ROW = (day, p, b, c, s, e) => ({ day, primary_id: p, backup_id: b, external_cover: null, note: null, day_cover_id: c, day_cover_start: c ? (s || "07:00:00") : null, day_cover_end: c ? (e || "17:00:00") : null });
const DCS_SWAP = DCS_ROW("2026-12-07", "s5", "s4", "s4");   // Fierce primary, Philip the day cover AND the backup
const DCS_KHAN = DCS_ROW("2026-12-10", "s5", "s1", "s1", "08:00:00", "16:00:00");   // a swap with other hours
const DCS_WEEK = [DCS_SWAP, DCS_ROW("2026-12-08", "s5", "s4", "s4"), DCS_ROW("2026-12-09", "s5", "s4", "s3"), DCS_KHAN];
let DCS = null;
check("P43 swap (1): the '@dayCover' block's dcIsSwap answers what helpers.js dayCoverIsSwap(dayRowToAssignment(row)) answers, and dcOfRow what dayCoverOf answers - over swaps (the plain one, other hours, hours that read as the default's, a cover with no times) and rows that are none (a cover beside another backup or beside none, the primary himself, an open day, an outside cover, no cover, a row without the columns); the three copies stay one block", () => {
  const blocks = Object.entries(DCV_FNS).map(([n, s]) => [n, blockOf(s, n, "dayCover")]);
  identical(blocks, "dayCover");
  DCS = new Function(blocks[0][1] + "\nreturn { dcOfRow, dcIsSwap };")();
  assert.strictEqual(typeof DCS.dcIsSwap, "function", "the block defines dcIsSwap");
  assert.strictEqual(typeof H20.dayCoverIsSwap, "function", "helpers.js exports dayCoverIsSwap (Prompt 44)");
  const rows = [
    DCS_SWAP, DCS_KHAN, DCS_ROW("2026-12-07", "s5", "s4", "s4", "05:00:00", "04:00:00"), DCS_ROW("2026-12-07", "s5", "s4", "s4", "garbage", "17:00:00"),
    { day: "2026-12-07", primary_id: "s5", backup_id: "s4", day_cover_id: "s4" },
    DCS_ROW("2026-12-07", "s5", "s4", "s3"), DCS_ROW("2026-12-07", "s5", null, "s3"), DCS_ROW("2026-12-07", "s5", "s4", "s5"), DCS_ROW("2026-12-07", null, "s4", "s4"),
    Object.assign(DCS_ROW("2026-12-07", null, "s4", "s4"), { external_cover: "Atwell" }), DCS_ROW("2026-12-07", "s5", "s4", null), { day: "2026-12-07", primary_id: "s5", backup_id: "s4", external_cover: null },
  ];
  let swaps = 0;
  rows.forEach((r) => {
    const a = H20.dayRowToAssignment(r);
    assert.deepStrictEqual(DCS.dcOfRow(r), H20.dayCoverOf(a), "dcOfRow " + JSON.stringify(r));
    assert.strictEqual(DCS.dcIsSwap(r), H20.dayCoverIsSwap(a), "dcIsSwap " + JSON.stringify(r));
    if (DCS.dcIsSwap(r)) swaps++;
  });
  assert.strictEqual(swaps, 5, "the table's first five rows are swaps, the other seven are not");
  assert.deepStrictEqual(DCS.dcOfRow(DCS_SWAP), { id: "s4", start: "07:00", end: "17:00" }, "the swap's cover stands");
  assert.ok(DCS.dcIsSwap(DCS_SWAP) && !DCS.dcIsSwap(DCS_ROW("2026-12-07", "s5", "s4", "s3")) && !DCS.dcIsSwap(null) && !DCS.dcIsSwap({}) && !DCS.dcIsSwap("x"), "in words");
});
check("P43 swap (2) calendar-sync: on a swap day every event keeps its title and times - the group's run is the same primary, backup and cover and names the backup of record; the swap's cover keeps both of his runs, the day cover's and the backup's; every Backup line says who backs up the day part, 'Philip (Fierce backs up 7a-5p)' (the app's week rows' words; with other hours 'Khan (Fierce backs up 8a-4p)'); a covered day that is no swap keeps its Backup line; ?timed=1 the same words with the times unchanged, the swap's cover's own timed feed both events; a covered day with an OPEN backup reads OPEN and no swap words; the app's download writes the same events, and the words are the week rows' own", () => {
  if (!CSX) throw new Error("icsCore did not load");
  const D = DCV_DOT, A = DCV_ARROW;
  const brief = (evs) => evs.map((e) => [e.uid, e.start, e.end, e.summary]);
  const group = CSX.buildEvents(DCS_WEEK, DCV_ROSTER, null);
  assert.deepStrictEqual(brief(group), [
    ["silvis-2026-12-07-group@silvis-call", "20261207", "20261209", "P Fierce " + D + " D Philip 7a-5p " + D + " B Philip"],
    ["silvis-2026-12-09-group@silvis-call", "20261209", "20261210", "P Fierce " + D + " D Acton 7a-5p " + D + " B Philip"],
    ["silvis-2026-12-10-group@silvis-call", "20261210", "20261211", "P Fierce " + D + " D Khan 8a-4p " + D + " B Khan"],
  ], "the group: a run per primary, backup and cover; the title names the backup of record");
  assert.strictEqual(group[0].desc, "07:00 Mon " + A + " 07:00 Wed (Central)\nPrimary: Fierce\nDay cover: Philip 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip (Fierce backs up 7a-5p)", "the swap's run");
  assert.strictEqual(group[1].desc, "07:00 Wed " + A + " 07:00 Thu (Central)\nPrimary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip", "a covered day that is no swap: its Backup line as before");
  assert.strictEqual(group[2].desc, "07:00 Thu " + A + " 07:00 Fri (Central)\nPrimary: Fierce\nDay cover: Khan 8a-4p (Fierce keeps 7a-8a and 4p-7a)\nBackup: Khan (Fierce backs up 8a-4p)", "a swap with other hours");
  const philip = CSX.buildEvents(DCS_WEEK, DCV_ROSTER, "s4");
  assert.deepStrictEqual(brief(philip), [["silvis-2026-12-07-cover@silvis-call", "20261207", "20261209", "Silvis Day cover 7a-5p"], ["silvis-2026-12-07-backup@silvis-call", "20261207", "20261210", "Silvis Backup"]], "the swap's cover keeps both runs, the day cover's and the backup's - his backup run goes on into a day that is no swap");
  assert.strictEqual(philip[0].desc, "07:00 " + A + " 17:00 each day, Mon " + A + " Tue (Central)\nPrimary: Fierce\nDay cover: Philip 7a-5p (Fierce keeps 5p-7a)\nBackup: Philip (Fierce backs up 7a-5p)");
  assert.strictEqual(philip[1].desc, "07:00 Mon " + A + " 07:00 Thu (Central)\nPrimary: Fierce\nDay cover: 12/7-12/8 Philip 7a-5p (Fierce keeps 5p-7a), 12/9 Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: 12/7-12/8 Philip (Fierce backs up 7a-5p), 12/9 Philip");
  const fierce = CSX.buildEvents(DCS_WEEK, DCV_ROSTER, "s5");
  assert.deepStrictEqual(brief(fierce), [["silvis-2026-12-07-primary@silvis-call", "20261207", "20261211", "Silvis Primary"]], "the primary's run keeps its title");
  assert.ok(fierce[0].desc.endsWith("\nBackup: 12/7-12/8 Philip (Fierce backs up 7a-5p), 12/9 Philip, 12/10 Khan (Fierce backs up 8a-4p)"), "the primary reads the days he backs up the day part: " + fierce[0].desc);
  assert.deepStrictEqual(brief(CSX.buildEvents(DCS_WEEK, DCV_ROSTER, "s1")), [["silvis-2026-12-10-cover@silvis-call", "20261210", "20261211", "Silvis Day cover 8a-4p"], ["silvis-2026-12-10-backup@silvis-call", "20261210", "20261211", "Silvis Backup"]]);
  // ?timed=1: the same words; every event keeps its times - the backup's 07:00 to 07:00 beside the cover's hours
  const timed = CSX.buildTimedEvents([DCS_SWAP, DCS_KHAN], DCV_ROSTER, null);
  assert.deepStrictEqual(timed.map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["silvis-2026-12-07-primary@silvis-call", "20261207T130000Z", "20261208T130000Z", "Silvis Primary Call - Fierce"],
    ["silvis-2026-12-07-cover@silvis-call", "20261207T130000Z", "20261207T230000Z", "Silvis Day cover Call - Philip"],
    ["silvis-2026-12-07-backup@silvis-call", "20261207T130000Z", "20261208T130000Z", "Silvis Backup Call - Philip"],
    ["silvis-2026-12-10-primary@silvis-call", "20261210T130000Z", "20261211T130000Z", "Silvis Primary Call - Fierce"],
    ["silvis-2026-12-10-cover@silvis-call", "20261210T140000Z", "20261210T220000Z", "Silvis Day cover Call - Khan"],
    ["silvis-2026-12-10-backup@silvis-call", "20261210T130000Z", "20261211T130000Z", "Silvis Backup Call - Khan"],
  ]);
  timed.forEach((e) => assert.ok(e.desc.split("\n").includes(e.uid.indexOf("2026-12-07") > 0 ? "Backup: Philip (Fierce backs up 7a-5p)" : "Backup: Khan (Fierce backs up 8a-4p)"), e.uid + ": " + e.desc));
  assert.ok(CSX.buildTimedEvents(DCV_WEEK.slice(0, 1), DCV_ROSTER, null).every((e) => e.desc.split("\n").includes("Backup: Philip")), "a covered day that is no swap: the timed Backup line as before");
  // the app's download writes the same (test/exports.test.js compares whole files over more weeks, the swap week among them)
  const viaRows = Object.fromEntries(DCS_WEEK.map((r) => [r.day, H20.dayRowToAssignment(r)]));
  for (const id of [null, "s1", "s3", "s4", "s5"]) assert.deepStrictEqual(H20.buildICSEvents(viaRows, id, DCV_ROSTER_LIST, {}).map((e) => [e.uid, e.start, e.end, e.summary, e.desc]), CSX.buildEvents(DCS_WEEK, DCV_ROSTER, id).map((e) => [e.uid, e.start, e.end, e.summary, e.desc]), "the download: " + (id || "group"));
  // review A (12/4 evening): the swap's cover's own ?timed=1 feed keeps both of his events, overlapping - the day cover's hours
  // and the backup's 07:00 to 07:00 (rules doc item 35 (k))
  assert.deepStrictEqual(CSX.buildTimedEvents([DCS_SWAP], DCV_ROSTER, "s4").map((e) => [e.uid, e.start, e.end, e.summary]), [
    ["silvis-2026-12-07-cover@silvis-call", "20261207T130000Z", "20261207T230000Z", "Silvis Day cover Call"],
    ["silvis-2026-12-07-backup@silvis-call", "20261207T130000Z", "20261208T130000Z", "Silvis Backup Call"],
  ], "the swap's cover, ?timed=1: both events");
  // review A: a covered day whose backup slot is OPEN is no swap - its title and its Backup line read OPEN, with no swap words, in
  // the feed (both forms) and in the download
  const open = [DCS_ROW("2026-12-14", "s5", null, "s3")];
  const openG = CSX.buildEvents(open, DCV_ROSTER, null);
  assert.deepStrictEqual(openG.map((e) => [e.summary, e.desc]), [["P Fierce " + D + " D Acton 7a-5p " + D + " B OPEN", "07:00 Mon " + A + " 07:00 Tue (Central)\nPrimary: Fierce\nDay cover: Acton 7a-5p (Fierce keeps 5p-7a)\nBackup: OPEN"]], "a cover beside an open backup");
  assert.deepStrictEqual(H20.buildICSEvents(Object.fromEntries(open.map((r) => [r.day, H20.dayRowToAssignment(r)])), null, DCV_ROSTER_LIST, {}).map((e) => [e.summary, e.desc]), openG.map((e) => [e.summary, e.desc]), "the download: the same");
  assert.ok(CSX.buildTimedEvents(open, DCV_ROSTER, null).every((e) => e.desc.split("\n").includes("Backup: OPEN")), "the timed form: Backup: OPEN");
  // the swap words are the app's own: the week rows of the same week (helpers.js buildWeekRows) carry the same "(Fierce backs up
  // 7a-5p)" beside the backup
  const bTexts = H20.buildWeekRows(viaRows, DCV_ROSTER_LIST, "2026-12-07", "2026-12-13", { today: "2026-12-01" }).flatMap((w) => w.backup.map((e) => e.text));
  assert.ok(bTexts.includes("12/7-12/8 Philip (Fierce backs up 7a-5p)") && bTexts.includes("12/9 Philip") && bTexts.includes("12/10 Khan (Fierce backs up 8a-4p)"), "the week rows: " + JSON.stringify(bTexts));
});
// review A (12/4 evening): a swap whose cover - the backup too - is off the roster adds no lookup of its id: each form logs it
// exactly as often as on the same day without the cover (the timed form looks a backup up twice a day - for the description
// and for the backup's own event - as it did long before the swap), and the feed prints the raw id with the swap words
acheck("P43 swap (2) the REAL calendar-sync handler: a swap whose cover - the backup too - is off the roster adds no lookup: each form logs the id as often as the same days without the cover (all-day once a day, ?timed=1 twice, as before the swap), and prints the raw id with the swap words", async () => {
  const LINE = "[calendar-sync] id \"s9\" not in roster - rendered as-is";
  const swapDays = [DCS_ROW("2026-12-07", "s5", "s9", "s9"), DCS_ROW("2026-12-08", "s5", "s9", "s9")];
  const plainDays = swapDays.map((r) => Object.assign({}, r, { day_cover_id: null, day_cover_start: null, day_cover_end: null }));
  for (const [q, perDay] of [["", 1], ["?timed=1", 2]]) {
    const sw = await csGet({ days: swapDays.map((d) => Object.assign({}, d)), calls: [] }, q, "2026-12-04T18:00:00Z");
    const pl = await csGet({ days: plainDays.map((d) => Object.assign({}, d)), calls: [] }, q, "2026-12-04T18:00:00Z");
    assert.ok(sw.status === 200 && pl.status === 200, sw.text.slice(0, 200));
    const count = (r) => r.logs.filter((l) => l === LINE).length;
    assert.ok(count(sw) === count(pl) && count(sw) === 2 * perDay, (q || "all-day") + ": the swap " + count(sw) + ", the same days without the cover " + count(pl) + " - " + JSON.stringify(sw.logs));
    assert.ok(/Backup: s9 \(Fierce backs up 7a-5p\)/.test(sw.text.replace(/\r\n[ \t]/g, "")), (q || "all-day") + ": the raw id with the swap words");
  }
});
check("P43 swap (3) daily-reminder words: on a swap day reminderOnCall lists TWO - the primary, then the cover once (no backup entry: he is the backup); each sentence says who backs up when - the cover 'the Silvis DAY COVER, 7a-5p, and the BACKUP 5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p.', the primary '..., 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you up 5p-7a.' - a follower and a phone in one shorter line that names what the primary keeps once (every form within a notice's 180 characters, for every roster pair and cover hours with minutes), the cover's subject 'the Silvis DAY COVER and BACKUP'; other hours read their own; the push plan has two entries, tagged -primary and -cover; a covered day that is no swap keeps its words", () => {
  if (!RW) throw new Error("the @dayCover / @reminderWords blocks did not load");
  if (!RP2) throw new Error("the reminder's push block did not load");
  const day = RW.reminderDay(DCS_SWAP, dcvName);
  assert.deepStrictEqual(day, { primary: "Fierce", backup: "Philip", cover: { id: "s4", name: "Philip", hours: "7a-5p", keeps: "5p-7a", swap: true } });
  assert.deepStrictEqual(RW.reminderOnCall(DCS_SWAP, day), [{ person_id: "s5", role: "primary", otherLabel: "Philip" }, { person_id: "s4", role: "cover", otherLabel: "Fierce" }], "two entries: the primary, then the cover");
  const join = (parts) => parts.map((p) => p[0]).join("");
  const heavy = (parts) => parts.filter((p) => p[1] > 0).map((p) => p[0] + "/" + p[1]);
  const cov = RW.reminderSplitParts("cover", day), pri = RW.reminderSplitParts("primary", day);
  assert.strictEqual(join(cov), "Tomorrow you are the Silvis DAY COVER, 7a-5p, and the BACKUP 5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p.");
  assert.deepStrictEqual(heavy(cov), ["Silvis DAY COVER/2", "BACKUP/2", "Fierce/1"], "both of his roles in the accent colour, the primary's name bold");
  assert.strictEqual(join(pri), "Tomorrow you are on Silvis PRIMARY call, 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you up 5p-7a.");
  assert.deepStrictEqual(heavy(pri), ["Silvis PRIMARY call/2", "Philip/1"]);
  assert.strictEqual(RW.reminderFollowerSplitLine("Philip", "cover", "2026-12-07", day), "Reminder: Dr. Philip is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p, and the backup 5p-7a - primary Fierce, who backs up 7a-5p");
  assert.strictEqual(RW.reminderFollowerSplitLine("Fierce", "primary", "2026-12-07", day), "Reminder: Dr. Fierce is on primary call at Silvis tomorrow (Mon 12/7), 5p-7a, and backs up day cover Philip, 7a-5p - Philip backs up the rest");
  assert.strictEqual(RW.reminderSplitLine("cover", "2026-12-07", day), "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p, and the backup 5p-7a - primary Fierce backs you up 7a-5p.");
  assert.strictEqual(RW.reminderSplitLine("primary", "2026-12-07", day), "Tomorrow (Mon 12/7) you are on Silvis primary call, 5p-7a, and back up day cover Philip, 7a-5p - Philip backs you up the rest.");
  assert.deepStrictEqual([RW.reminderSubjectRole("cover", true), RW.reminderSubjectRole("primary", true)], ["the Silvis DAY COVER and BACKUP", "Silvis PRIMARY"]);
  [cov, pri].forEach((p) => assert.ok(!/\b(he|she|his|her|him)\b/.test(join(p)), "no pronoun: " + join(p)));
  // other hours: the cover's own, and what the primary keeps
  const k = RW.reminderDay(DCS_KHAN, dcvName);
  assert.strictEqual(join(RW.reminderSplitParts("cover", k)), "Tomorrow you are the Silvis DAY COVER, 8a-4p, and the BACKUP 7a-8a and 4p-7a; the primary is Fierce (7a-8a and 4p-7a) and backs you up 8a-4p.");
  // review B (12/4 evening): every one-line form fits the notice's 180-character first line - over every ordered pair of the
  // roster and cover hours with minutes (what the primary keeps said once: said twice beside the rest, the lines ran to 203)
  const TIMES = [["07:00:00", "17:00:00"], ["07:30:00", "17:30:00"], ["08:30:00", "16:30:00"], ["07:15:00", "17:45:00"], ["09:30:00", "21:30:00"], ["12:30:00", "13:15:00"], ["10:30:00", "23:45:00"], ["10:00:00", "23:00:00"]];
  let longest = 0, swept = 0;
  Object.keys(DCV_NAMES).forEach((p) => Object.keys(DCV_NAMES).forEach((cv) => {
    if (p === cv) return;
    TIMES.forEach(([s, e]) => {
      const r = DCS_ROW("2026-12-30", p, cv, cv, s, e), w = RW.reminderDay(r, dcvName);
      assert.ok(w.cover && w.cover.swap, "a swap: " + JSON.stringify(r));
      [RW.reminderSplitLine("cover", r.day, w), RW.reminderSplitLine("primary", r.day, w), RW.reminderFollowerSplitLine(dcvName(cv), "cover", r.day, w), RW.reminderFollowerSplitLine(dcvName(p), "primary", r.day, w)].forEach((l) => { swept++; longest = Math.max(longest, l.length); assert.ok(l.length <= 180, l.length + " characters: " + l); });
    });
  }));
  assert.ok(swept === 30 * TIMES.length * 4 && longest > 140, "the sweep met " + swept + " lines, the longest " + longest + " characters");
  // a covered day that is no swap keeps its words (check (3) pins them all)
  assert.strictEqual(join(RW.reminderSplitParts("cover", RW.reminderDay(DCV_DAY_ROW, dcvName))), "Tomorrow you are the Silvis DAY COVER, 7a-5p; the primary is Fierce (5p-7a) and the backup is Philip.");
  // the push plan: two entries, two tags, each person's own line
  const plan = RP2.reminderPushPlan(RW.reminderOnCall(DCS_SWAP, day), "2026-12-07", DCV_NAMES, {}, {}, [], [], 17, 17, day);
  assert.deepStrictEqual(plan.map((e) => [e.role, e.surgeon, e.tag, e.line]), [["primary", "s5", "silvis-reminder-20261207-primary", RW.reminderSplitLine("primary", "2026-12-07", day)], ["cover", "s4", "silvis-reminder-20261207-cover", RW.reminderSplitLine("cover", "2026-12-07", day)]]);
});
const DCS_PROFILES = [
  { id: DCV_Z.a5, role: "surgeon", person_id: "s5", email: "s5@example.org", display_name: null, follows: [] },
  { id: DCV_Z.a3, role: "surgeon", person_id: "s3", email: "s3@example.org", display_name: null, follows: [] },
  { id: DCV_Z.a4, role: "surgeon", person_id: "s4", email: "s4@example.org", display_name: null, follows: [] },
  { id: DCV_Z.fa, role: "viewer", person_id: null, email: "fa@example.org", display_name: "Follower A", follows: ["s4"] },
  { id: DCV_Z.fb, role: "coordinator", person_id: null, email: "fb@example.org", display_name: null, follows: ["s5", "s4"] },
];
acheck("P43 swap (3) the REAL daily-reminder handler at 17:00 Central on the eve of a swap day: TWO are reminded (on_call 2) - the primary, then the cover once, as the cover, whose subject reads 'the Silvis DAY COVER and BACKUP'; each e-mail says who backs up when; a follower of the cover gets one reminder, the cover's line and subject; the phones two tags, the cover's device his own words; the dry run composes the same two; the on-call log line names two", async () => {
  const { env } = await zEnv();
  const w = dcvZWorld({ day: Object.assign({}, DCS_SWAP), profiles: DCS_PROFILES });
  const keys = await zDevices(w, [[DCV_Z.a4, "s-s4"], [DCV_Z.fa, "s-fa"]]);
  const r = await zCall(zHandler(env, w, DCV_AT17), {});
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  assert.deepStrictEqual([r.body.date_tomorrow, r.body.on_call, r.body.sent, r.body.failed], [DCV_MON, 2, 2, 0]);
  assert.deepStrictEqual(r.body.results, [{ person_id: "s5", role: "primary", status: "sent" }, { person_id: "s4", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(w.mails, [
    { to: "s5@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) you are Silvis PRIMARY" },
    { to: "s4@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) you are the Silvis DAY COVER and BACKUP" },
    { to: "fa@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Philip is the Silvis DAY COVER and BACKUP" },
    { to: "fb@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Fierce is Silvis PRIMARY" },
    { to: "fb@example.org", subject: "Call reminder - tomorrow (Monday, Dec 7) Dr. Philip is the Silvis DAY COVER and BACKUP" },
  ], "the primary's e-mail, then the cover's - one for him - then the followers', one per followed surgeon");
  const body = w.htmls.map((m) => dcvText(m.html));
  assert.ok(body[0].includes("Hi Fierce , Tomorrow you are on Silvis PRIMARY call , 5p-7a, and back up the day cover 7a-5p; the day cover is Philip (7a-5p) and backs you up 5p-7a."), "the primary's e-mail: " + body[0].slice(0, 300));
  assert.ok(body[1].includes("Hi Philip , Tomorrow you are the Silvis DAY COVER , 7a-5p, and the BACKUP 5p-7a; the primary is Fierce (5p-7a) and backs you up 7a-5p."), "the cover's e-mail: " + body[1].slice(0, 300));
  assert.ok(w.htmls[1].html.includes("<strong style=\"color:#1a6fa8;\">Silvis DAY COVER</strong>") && w.htmls[1].html.includes("<strong style=\"color:#1a6fa8;\">BACKUP</strong>"), "both of his roles in the accent colour");
  assert.ok(body[2].includes("Hi Follower A , Reminder: Dr. Philip is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p, and the backup 5p-7a - primary Fierce, who backs up 7a-5p.") && !/07:00 to 07:00 next day/.test(body[2]), "a follower of the cover: " + body[2].slice(0, 300));
  assert.ok(body[3].includes("Reminder: Dr. Fierce is on primary call at Silvis tomorrow (Mon 12/7), 5p-7a, and backs up day cover Philip, 7a-5p - Philip backs up the rest."), "a follower of the primary: " + body[3].slice(0, 300));
  assert.deepStrictEqual(r.body.followers.results, [{ follower: "faf0f0f0", surgeon: "s4", role: "cover", status: "sent" }, { follower: "fbf0f0f0", surgeon: "s5", role: "primary", status: "sent" }, { follower: "fbf0f0f0", surgeon: "s4", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(r.body.push.tags, ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-cover"]);
  assert.deepStrictEqual(r.body.push.results, [{ person_id: "s5", role: "primary", status: "skipped_no_device" }, { person_id: "s4", role: "cover", status: "sent" }]);
  assert.deepStrictEqual(await zDecoded(w, keys, "s-s4"), [{ v: 1, title: "Silvis Call", body: "Tomorrow (Mon 12/7) you are the Silvis day cover, 7a-5p, and the backup 5p-7a - primary Fierce backs you up 7a-5p.", tag: "silvis-reminder-20261207-cover", tab: "myschedule" }], "the cover's phone: one notice");
  assert.deepStrictEqual(await zDecoded(w, keys, "s-fa"), [{ v: 1, title: "Silvis Call (following Dr. Philip)", body: "Reminder: Dr. Philip is the day cover at Silvis tomorrow (Mon 12/7), 7a-5p, and the backup 5p-7a - primary Fierce, who backs up 7a-5p", tag: "silvis-reminder-20261207-cover", tab: "myschedule" }], "his follower's phone: one notice");
  p30NoSecrets(w, r, keys);
  assert.ok(w.logs.some((l) => l === "[daily-reminder] tomorrow on-call: s5=primary, s4=cover"), "the on-call log line: " + w.logs.filter((l) => /on-call/.test(l)).join(" | "));
  assert.ok(!/@example\.org/.test(r.text), "no address in the answer");
  // the dry run: the same two composed, nothing sent
  const w2 = dcvZWorld({ day: Object.assign({}, DCS_SWAP), profiles: DCS_PROFILES });
  const r2 = await zCall(zHandler(env, w2, DCV_AT17), { dryRun: true });
  assert.ok(r2.status === 200 && r2.body.on_call === 2 && w2.mails.length === 0 && w2.pushes.length === 0, "the dry run sends nothing: " + r2.text.slice(0, 200));
  assert.deepStrictEqual(r2.body.results, [{ person_id: "s5", role: "primary", status: "dry_run_composed" }, { person_id: "s4", role: "cover", status: "dry_run_composed" }]);
  assert.deepStrictEqual(r2.body.push.tags, ["silvis-reminder-20261207-primary", "silvis-reminder-20261207-cover"]);
});
acheck("P43 swap (4) the REAL office-notifications handler: a swap is named on its Day cover line in the app's own words - 'Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)' - when it is set at once (the cover set on the backup on file), begun by a change of backup (beside its Backup line), ended by a change of backup (the cover stays) and when its hours change; an unchanged swap is no change; the baseline stores d as before (a swap is a cover whose id is the day's b); the affected surgeons; a swap removed with a change of primary, set beside a change of backup, off the roster (dropped and logged); the words are helpers.js dayCoverSwapText's", async () => {
  const run = async (days, baseDays, body) => { const w = onWorld({ days: dcvOnDays(days), baseline: dcvOnBase(baseDays), pickDays: true, htmls: [] }); const r = await onCall(w, body || { mode: "digest", dryRun: true }); return { w, r, html: r.body && r.body.sample ? r.body.sample.html : "" }; };
  const B = (d, p, b) => ({ p: p || "s5", b: b === undefined ? "s4" : b, x: null, d });
  const li = (role, from, to) => "<li>" + role + ": <span style=\"color:#a05010;\">" + from + "</span> &rarr; <span style=\"color:#1a8040;\">" + to + "</span></li>";
  const SW = "Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)", PLAIN = "Philip 7a-5p (Fierce keeps 5p-7a)";
  const set = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B(undefined) });
  assert.ok(set.html.includes(DCV_LI("no day cover", SW)) && !set.html.includes("<li>Backup:") && set.r.body.total_day_changes === 1, "set at once on the backup on file: " + set.r.text.slice(0, 240));
  assert.deepStrictEqual(set.r.body.affected_surgeons, ["Philip", "Fierce"], "the cover and the primary who backs up his part");
  const begun = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B("s4|07:00|17:00", "s5", "s1") });
  assert.ok(begun.html.includes(DCV_LI(PLAIN, SW) + li("Backup", "Khan", "Philip")) && begun.r.body.total_day_changes === 2, "begun by a change of backup - the Day cover line, then the Backup line: " + begun.html.slice(begun.html.indexOf("Mon Dec 7"), begun.html.indexOf("Mon Dec 7") + 600));
  const ended = await run([dcvCov("2026-12-07", "s4", null, null, "s5", "s1")], { "2026-12-07": B("s4|07:00|17:00") });
  assert.ok(ended.html.includes(DCV_LI(SW, PLAIN) + li("Backup", "Philip", "Khan")) && ended.r.body.total_day_changes === 2, "ended by a change of backup, the cover kept: " + ended.html.slice(ended.html.indexOf("Mon Dec 7"), ended.html.indexOf("Mon Dec 7") + 600));
  const hrs = await run([dcvCov("2026-12-07", "s4", "08:00:00", "16:00:00")], { "2026-12-07": B("s4|07:00|17:00") });
  assert.ok(hrs.html.includes(DCV_LI(SW, "Philip 8a-4p (Fierce keeps 7a-8a and 4p-7a; Fierce backs up 8a-4p, Philip the rest)")) && hrs.r.body.total_day_changes === 1, "its hours changed: " + hrs.r.text.slice(0, 240));
  const same = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B("s4|07:00|17:00") });
  assert.strictEqual(same.r.body.message, "No changes since last digest", "an unchanged swap is no change");
  const live = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B(undefined) }, { mode: "digest" });
  assert.ok(live.r.status === 200 && live.w.mails.length === 2 && live.w.states.length === 1, "the live digest mails and writes its baseline: " + live.r.text.slice(0, 200));
  assert.deepStrictEqual(live.w.states[0].snapshot.days["2026-12-07"], { p: "s5", b: "s4", x: null, d: "s4|07:00|17:00" }, "the baseline: d as before - the swap is the cover whose id is the day's b");
  // a covered day that is no swap reads its line as before (check (4) pins the rest)
  const plain = await run([dcvCov("2026-12-07", "s3")], { "2026-12-07": B(undefined) });
  assert.ok(plain.html.includes(DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)")) && !/backs up/.test(plain.html), "no swap: no swap words");
  // review C (12/4 evening): who is affected; a swap removed with a change of primary, set at once beside a change of backup, off
  // the roster; and the words are the app's own (helpers.js dayCoverSwapText)
  assert.deepStrictEqual([begun.r.body.affected_surgeons, ended.r.body.affected_surgeons, hrs.r.body.affected_surgeons], [["Philip", "Fierce", "Khan"], ["Philip", "Fierce", "Khan"], ["Philip", "Fierce"]], "begun, ended, its hours changed");
  const withP = await run([dcvCov("2026-12-07", null, null, null, "s2", "s4")], { "2026-12-07": B("s4|07:00|17:00") });
  assert.ok(withP.html.includes(li("Primary", "Fierce", "Burchett") + DCV_LI(SW, "no day cover") + "</ul>") && withP.r.body.total_day_changes === 2, "removed with a change of primary - Primary and Day cover lines, no Backup line (the backup stays): " + withP.html.slice(withP.html.indexOf("Mon Dec 7"), withP.html.indexOf("Mon Dec 7") + 600));
  const withB = await run([dcvCov("2026-12-07", "s4")], { "2026-12-07": B(undefined, "s5", "s1") });
  assert.ok(withB.html.includes(DCV_LI("no day cover", SW) + li("Backup", "Khan", "Philip")) && withB.r.body.total_day_changes === 2, "set at once beside a change of backup: " + withB.html.slice(withB.html.indexOf("Mon Dec 7"), withB.html.indexOf("Mon Dec 7") + 600));
  const off = await run([dcvCov("2026-12-07", "s99", null, null, "s5", "s99"), dcvCov("2026-12-08", "s3")], { "2026-12-07": B(undefined, "s5", "s99"), "2026-12-08": B(undefined) });
  assert.ok(off.r.body.total_day_changes === 1 && off.r.body.excluded.day_changes_dropped === 1 && !/s99/.test(off.html) && off.html.includes(DCV_LI("no day cover", "Acton 7a-5p (Fierce keeps 5p-7a)")), "a swap off the roster is dropped and counted, never printed: " + off.r.text.slice(0, 240));
  assert.ok(off.w.logs.includes("[digest] EXCLUDED dayCover change on 2026-12-07 with id outside the roster (old=null new=s99 keeps old=null new=s5)"), "its log line: " + off.w.logs.filter((l) => /EXCLUDED/.test(l)).join(" | "));
  const appWords = H20.dayCoverSwapText({ primary: "s5", backup: "s4", dayCover: "s4", dayCoverStart: "07:00", dayCoverEnd: "17:00" }, dcvName);
  assert.ok(appWords === "Fierce backs up 7a-5p, Philip the rest" && set.html.includes("; " + appWords + ")"), "the digest prints the app's own words: " + appWords);
});
// Check (6) of the swap: a covered week that is NO swap is answered, mailed, pushed, logged, stored and served byte for byte as
// c44df28 - the second ship as reviewed on 12/4, before the swap - does it. Each hash is captured from c44df28's three files by
// this same check with P43S_CAPTURE=<a folder holding them as <slug>/index.ts> (their sha256 is checked first).
const SHIP2_REVIEWED_SHA256 = {
  "calendar-sync": "bb8dfff9c7eb8ff000b4ef26174f87185cde373225dd491f661667039d17af79",
  "daily-reminder": "f937709771e3942c89e05277242f6b46e0ca86300622cca9dd80e3a372c65bf8",
  "office-notifications": "7f5051cd18a771eb9af02eb13e356e0139dea9547de1843d59148a1c555beae1",
};
const DCS_SAME = {
  reminder: {
    "covered, live at 17:00 with phones": "78142b2c79595548",
    "covered, dry at 17:00": "d1c98f84e786a52a",
    "covered at other hours, no backup": "9eb875ea1f11a706",
    "covered, at 20:00": "a3c534f72334494d",
  },
  digest: {
    "covers set, dry": "a76ed5a2c649cb85",
    "covers set, live": "0f956bad891e7681",
    "a cover changed and one removed with its primary": "2f7d3e364860db85",
    "the rebaseline": "4398f15103b81558",
  },
  calendar: {
    "the group": "63d4521919b66f3e",
    "?surgeon=BDA": "0611f967eb4b6ca6",
    "?surgeon=AFP": "d5cdfd6f94c68871",
    "?surgeon=NF": "8644b648b2b883f4",
    "?surgeon=SRK": "dd64c25d4c201d18",
    "?surgeon=FAK": "2adc54b4590e7fa1",
    "?timed=1": "ae44bfe93116393a",
    "?surgeon=BDA&timed=1": "1884ea6938149458",
  },
};
acheck("P43 swap (6) a covered week that is NO swap is answered, mailed, pushed, logged, stored and served byte for byte as c44df28 - the second ship reviewed on 12/4, before the swap - does it (each hash captured from c44df28's three files by this same check, P43S_CAPTURE): the reminder live and dry, at other hours without a backup, at another hour; the digest of covers set (dry and live), of a cover changed and one removed with its primary, the rebaseline; the calendar for the group, the covers (one of them a one-day cover), the backup, the primary, a surgeon with a plain backup day and the timed forms", async () => {
  const crypto = require("crypto");
  const h16 = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
  const CAP = process.env.P43S_CAPTURE || "";
  const saved = { z: Z_JS, on: onJsCache.v8, cs: CS_JS };
  const got = { reminder: {}, digest: {}, calendar: {} };
  try {
    if (CAP) {
      const { stripTypeScriptTypes } = require("node:module");
      const src = {};
      for (const slug of Object.keys(SHIP2_REVIEWED_SHA256)) {
        const buf = fs.readFileSync(path.join(CAP, slug, "index.ts"));
        assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), SHIP2_REVIEWED_SHA256[slug], "P43S_CAPTURE: " + slug + "/index.ts is not c44df28's");
        src[slug] = buf.toString("utf8");
      }
      const imp = /^import \{ serve \} from "https:\/\/deno\.land\/std@[0-9.]+\/http\/server\.ts";$/m;
      Z_JS = stripTypeScriptTypes(src["daily-reminder"].replace(imp, ""));
      onJsCache.v8 = stripTypeScriptTypes(src["office-notifications"].replace(imp, ""));
      CS_JS = stripTypeScriptTypes(src["calendar-sync"]);
    }
    // the reminder - tomorrow is Mon 12/7: Fierce primary, Acton the day cover 7a-5p, Philip backup
    {
      const { env } = await zEnv();
      const PHONES = [[DCV_Z.a3, "q-s3"], [DCV_Z.a4, "q-s4"], [DCV_Z.fa, "q-fa"], [DCV_Z.fb, "q-fb"]];
      const runs = [
        ["covered, live at 17:00 with phones", {}, DCV_AT17, {}, PHONES],
        ["covered, dry at 17:00", {}, DCV_AT17, { dryRun: true }, null],
        ["covered at other hours, no backup", { day: Object.assign({}, DCV_FRI_ROW, { day: DCV_MON, backup_id: null }) }, DCV_AT17, {}, null],
        ["covered, at 20:00", {}, "2026-12-07T02:00:00Z", {}, null],
      ];
      for (const [label, over, at, body, phones] of runs) {
        const w = dcvZWorld(over);
        const keys = phones ? await zDevices(w, phones) : {};
        const r = await zCall(zHandler(env, w, at), body);
        const notices = [];
        for (const p of w.pushes) notices.push({ to: p.endpoint, notice: JSON.parse(Buffer.from((await p30Decrypt(p.body, keys[p.endpoint])).plain.slice(0, -1)).toString("utf8")) });
        notices.sort((a, b) => (a.to + a.notice.tag < b.to + b.notice.tag ? -1 : 1));
        const devices = w.subs.map((s) => { const c = Object.assign({}, s); delete c.p256dh; delete c.auth; return c; });
        const byText = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
        const patches = w.patches.map((p) => ({ ids: p.ids.slice().sort(), body: p.body })).sort(byText), deletes = w.deletes.map((l) => l.slice().sort()).sort(byText);
        if (label === "covered, live at 17:00 with phones") assert.ok(r.status === 200 && r.body.on_call === 3 && w.mails.length >= 3 && notices.length >= 3, "the covered world reminds three and pushes: " + r.text.slice(0, 160));
        got.reminder[label] = h16({ status: r.status, text: r.text, mails: w.mails, htmls: w.htmls, notices, patches, deletes, devices, logs: w.logs.slice().sort() });
      }
    }
    // the digest - today (Central) is Mon 11/30; covers set against a baseline v8 wrote, a cover changed and one removed
    {
      const covers = [dcvCov("2026-12-07", "s3"), dcvCov("2026-12-08", "s3"), dcvCov("2026-12-11", "s6", "08:00:00", "16:00:00")];
      const base0 = dcvOnBase({ "2026-12-07": { p: "s5", b: "s4", x: null }, "2026-12-08": { p: "s5", b: "s4", x: null }, "2026-12-11": { p: "s5", b: "s4", x: null } });
      const base1 = dcvOnBase({ "2026-12-07": { p: "s5", b: "s4", x: null, d: "s3|07:00|17:00" }, "2026-12-08": { p: "s5", b: "s4", x: null, d: "s3|07:00|17:00" } });
      const runs = [
        ["covers set, dry", covers, base0, { mode: "digest", dryRun: true }],
        ["covers set, live", covers, base0, { mode: "digest" }],
        ["a cover changed and one removed with its primary", [dcvCov("2026-12-07", "s6"), dcvCov("2026-12-08", null, null, null, "s2", "s1")], base1, { mode: "digest" }],
        ["the rebaseline", covers, base0, { mode: "rebaseline" }],
      ];
      for (const [label, days, base, body] of runs) {
        const w = onWorld({ days: dcvOnDays(days.map((d) => Object.assign({}, d))), baseline: JSON.parse(JSON.stringify(base)), pickDays: true, htmls: [] });
        const r = await onCall(w, body);
        if (label === "covers set, live") assert.ok(r.status === 200 && w.mails.length === 2 && w.states.length === 1 && /Day cover: /.test(w.htmls.map((m) => m.html).join("")), "the covers are mailed: " + r.text.slice(0, 160));
        // pin moved deliberately 12/16 (office-notifications v10, what the office was told): the keys v10's answers add
        // (ON_V10_KEYS) are taken out before the hash - c44df28's answers have none (it hashed r.text as it came); kept intent:
        // every other byte of the answer, every e-mail, baseline and log line as c44df28 gives them
        got.digest[label] = h16({ status: r.status, text: onV10Text(r.text), mails: w.mails, htmls: w.htmls, states: w.states, logs: w.logs });
      }
    }
    // the calendar - the covered week of check (2); the clock is fixed, so DTSTAMP is too
    {
      let all = "";
      for (const q of ["", "?surgeon=BDA", "?surgeon=AFP", "?surgeon=NF", "?surgeon=SRK", "?surgeon=FAK", "?timed=1", "?surgeon=BDA&timed=1"]) {
        const r = await csGet({ days: DCV_WEEK.map((d) => Object.assign({}, d)), calls: [] }, q, "2026-12-04T18:00:00Z");
        assert.ok(r.status === 200 && /BEGIN:VEVENT/.test(r.text), "served: " + (q || "the group"));
        all += r.text;
        got.calendar[q || "the group"] = h16({ status: r.status, type: r.type, text: r.text, logs: r.logs });
      }
      assert.ok(/Day cover/.test(all) && !/backs up/.test(all), "the covered week carries covers and no swap words");
    }
  } finally { Z_JS = saved.z; onJsCache.v8 = saved.on; CS_JS = saved.cs; }
  if (CAP) { console.log("P43S_CAPTURE " + JSON.stringify(got)); return; }
  assert.deepStrictEqual(got, DCS_SAME, "a covered week that is no swap: the version on this branch differs from c44df28's (each hash captured from c44df28's source)");
});
// the docs say what check (6) of the swap holds, and on how many schedules - the number is the check's own
check("P43 swap (6) the docs: edge-functions/README.md section 3 (the record) and the build guide's 28.7 say that a covered week that is no swap is held to hashes of c44df28's output, byte for byte, by check \"P43 swap (6)\", on its 16 schedules", () => {
  const n = Object.values(DCS_SAME).reduce((k, g) => k + Object.keys(g).length, 0);
  assert.strictEqual(n, 16, "check (6) of the swap runs 16 schedules - the docs say 16");
  assert.ok(!/__HASH__/.test(JSON.stringify(DCS_SAME)), "every hash is filled");
  const flat = (s) => s.replace(/\s+/g, " ");
  const guide = flat(fs.readFileSync(path.join(ROOT, "docs/SILVIS-BUILD-GUIDE.md"), "utf8"));
  const g7 = guide.slice(guide.indexOf("### 28.7 The second ship: the calendars, the reminder and the digest (12/4)"), guide.indexOf("## 29. The day cover swap and the cover's pay (Faraz 12/4; Prompt 44)"));
  assert.ok(g7.includes("A covered day that is no swap is untouched by it: \"P43 swap (6)\" holds a covered week that is no swap, on " + n + " schedules, to hashes of what the version reviewed on 12/4 (`c44df28`) gives, byte for byte."), "28.7 names the check");
  const rd = flat(readme);
  const at = rd.indexOf("### " + DCV_TITLE);
  assert.ok(at > 0 && rd.slice(at).includes("`test/edge-functions.test.js`'s check \"P43 swap (6)\" holds a covered week that is no swap, on " + n + " schedules, to hashes of what the version reviewed on 12/4 (`c44df28`, before the swap) gives - every answer, e-mail, phone notice, log line, baseline and calendar (`P43S_CAPTURE=<a folder with its three files>` captures them again)."), "the README record names the check");
});
/* P43-SWAP-SECTION-END */

/* ---- 2026-12-16 (office-notifications v10 on base v9, what the office was told - README section 3, "2026-12-16 - what the
   office was told"; Astra's A23 + A19, the 12/15 review; Faraz's go 12/16): the baseline moves only for what the office was told,
   by a compare-and-swap on updated_at; a publish with the app's publication_ref sends each e-mail with the provider's
   Idempotency-Key. The projection block run alone, then the REAL handler (types stripped) against the on harness's fakes. ---- */
const V10_REF = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
function onProjectionBlock() {
  const a = onSrc.indexOf("\n// @officeProjection-start\n"), b = onSrc.indexOf("\n// @officeProjection-end\n");
  assert.ok(a > 0 && b > a && onSrc.split("@officeProjection-start").length === 2 && onSrc.split("@officeProjection-end").length === 2, "office-notifications: one @officeProjection block");
  return onSrc.slice(a, b);
}
check("v10 (12/16): the @officeProjection block is plain JavaScript (no type annotation, no I/O) and moves only what a complete publish showed - one item per role that reads as the baseline's holder and the current one; a covered day, an external cover, two items for one role, a holder off the roster, an item the schedule moved past, a day outside the window or past the e-mail's shown days stay; the window, captured_at, the vacations and every other day are the baseline's, and the baseline passed in is untouched", () => {
  const blk = onProjectionBlock();
  assert.ok(!/fetch\(|rest\(|Deno\.|await |console\./.test(blk), "no I/O");
  assert.ok(!/function officeProjectPublish\([^)]*:/.test(blk) && !/\)\s*:\s*[A-Za-z{]/.test(blk.replace(/\/\/[^\n]*/g, "")), "no type annotation");
  const P = new Function(blk + "\nreturn officeProjectPublish;")();
  const ids = new Set(["s1", "s2", "s3", "s4", "s5", "s6"]);
  const base = { v: 2, days: { "2026-12-01": { p: "s1", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null }, "2026-12-03": { p: "s5", b: "s4", x: null, d: "s3|07:00|17:00" }, "2026-12-04": { p: null, b: "s2", x: "Dr. Outside" }, "2026-12-09": { p: "s2", b: "s6", x: null } }, vacations: { s3: [["2026-12-20", "2026-12-27"]] }, vacSource: "time_off", window: { from: "2026-11-23", to: "2027-12-28" }, captured_at: "2026-11-23T11:00:04.000Z" };
  const frozen = JSON.stringify(base);
  const current = { v: 2, days: { "2026-12-01": { p: "s2", b: "s4", x: null }, "2026-12-02": { p: "s6", b: "s1", x: null }, "2026-12-03": { p: "s6", b: "s4", x: null }, "2026-12-04": { p: "s3", b: "s2", x: null }, "2026-12-05": { p: "s1", b: "s2", x: null }, "2026-12-09": { p: "s2", b: "s5", x: null } }, vacations: { s3: [["2026-12-20", "2026-12-27"]], s1: [["2026-12-10", "2026-12-12"]] }, vacSource: "time_off", window: { from: "2026-11-30", to: "2028-01-04" }, captured_at: "2026-11-30T11:00:05.000Z" };
  const changes = [
    { day: "2026-12-01", role: "primary", from: "s1", to: "s2" },             // told: moves (12/1's backup s3 -> s4 is not in the list: stays)
    { day: "2026-12-02", role: "primary", from: "s4", to: "s3" },             // the schedule moved on to s6 since the review: stays
    { day: "2026-12-03", role: "primary", from: "s5", to: "s6" },             // the baseline's day carries a cover: the day stays
    { day: "2026-12-04", role: "primary", from: "Dr. Outside", to: "s3" },   // an external cover: stays
    { day: "2026-12-05", role: "primary", from: "OPEN", to: "s1" },           // a day the baseline lacks: moves from open
    { day: "2026-12-05", role: "backup", from: null, to: "s2" },              // moves
    { day: "2026-12-09", role: "backup", from: "s6", to: "s5" },              // two items for one role: stays
    { day: "2026-12-09", role: "backup", from: "s6", to: "s5" },
    { day: "2026-11-20", role: "primary", from: "s1", to: "s2" },             // before the window
    { day: "2026-12-11", role: "dayCover", from: "x", to: "y" },              // a role the e-mail does not print: not a day it showed
    { day: "12/12", role: "primary", from: "s1", to: "s2" },                  // not a date
  ];
  const out = P(base, current, changes, ids, 2000, 300);
  assert.strictEqual(JSON.stringify(base), frozen, "the baseline passed in is untouched");
  assert.deepStrictEqual(out.advanced, [{ day: "2026-12-01", role: "primary" }, { day: "2026-12-05", role: "primary" }, { day: "2026-12-05", role: "backup" }], "what moved");
  assert.deepStrictEqual(out.skipped.map((s) => [s.day, s.role, s.why]), [["2026-11-20", null, "outside-window"], ["2026-12-02", "primary", "stale"], ["2026-12-03", null, "day-cover"], ["2026-12-04", "primary", "external-cover"], ["2026-12-09", "backup", "ambiguous"]], "what stayed, and why");
  assert.deepStrictEqual(out.snapshot.days["2026-12-01"], { p: "s2", b: "s3", x: null }, "12/1: the told primary moved; the backup the list did not name stayed");
  assert.deepStrictEqual(out.snapshot.days["2026-12-05"], { p: "s1", b: "s2", x: null }, "12/5: a day the baseline lacked takes both told roles");
  ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-09"].forEach((d) => assert.deepStrictEqual(out.snapshot.days[d], base.days[d], d + ": as the baseline had it"));
  assert.ok(out.snapshot.vacations === base.vacations && out.snapshot.window === base.window && out.snapshot.captured_at === base.captured_at && out.snapshot.vacSource === "time_off" && out.snapshot.v === 2, "the vacations, the window and captured_at are the baseline's");
  // the e-mail's own limits: the first maxDays days it showed, of the first maxChanges items
  const many = [0, 1, 2, 3, 4].map((i) => ({ day: "2026-12-" + (11 + i), role: "primary", from: null, to: "s1" }));
  const curMany = { days: {}, window: { from: "2026-12-01", to: "2027-12-01" } };
  many.forEach((c) => { curMany.days[c.day] = { p: "s1", b: null, x: null }; });
  assert.deepStrictEqual(P({ days: {} }, curMany, many, ids, 4, 3).advanced.map((a) => a.day), ["2026-12-11", "2026-12-12", "2026-12-13"], "only the days the e-mail showed: the first 3 days of the first 4 items");
  assert.deepStrictEqual(P({ days: { "2026-12-01": { p: "s9", b: null, x: null } } }, { days: { "2026-12-01": { p: "s2", b: null, x: null } }, window: current.window }, [{ day: "2026-12-01", role: "primary", from: "s9", to: "s2" }], ids, 2000, 300).skipped.map((s) => s.why), ["outside-roster"], "a holder off the roster stays");
  assert.deepStrictEqual(P(base, current, null, ids, 2000, 300).advanced, [], "no list: nothing moves");
});
// the plain world (onWorld): today Mon 11/30; 12/1's primary moved Khan -> Burchett since the last digest. v10's worlds add an
// unannounced change - 12/2's backup Khan -> Sarkar - and an unannounced vacation (Khan 12/10 - 12/12)
const v10World = (over) => onWorld(Object.assign({
  days: [{ day: "2026-12-01", primary_id: "s2", backup_id: "s3", external_cover: null }, { day: "2026-12-02", primary_id: "s4", backup_id: "s6", external_cover: null }],
  timeOff: [{ person_id: "s3", start_date: "2026-12-20", end_date: "2026-12-27" }, { person_id: "s1", start_date: "2026-12-10", end_date: "2026-12-12" }],
}, over || {}));
const v10Publish = (ref) => Object.assign({ mode: "publish", period_label: "Dec 1 - Dec 1", changes: [{ day: "2026-12-01", role: "primary", from: "s1", to: "s2" }], change_lines: ["12/1 P Khan -> Burchett"], groups: [] }, ref === undefined ? {} : { publication_ref: ref });
acheck("v10 (12/16): a COMPLETE publish (every active contact accepted it) moves the baseline for the item its e-mail showed and nothing else - by a compare-and-swap on the updated_at it read, as PostgREST served it; each e-mail carries the Idempotency-Key silvis-publish-<ref>-<contact id>; the next digest still reports the unannounced backup change and the unannounced vacation, and not the told primary", async () => {
  const w = v10World();
  const r = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.strictEqual(r.status, 200, r.text.slice(0, 300));
  const b = r.body;
  assert.deepStrictEqual([b.complete, b.idempotent, b.sent, b.replayed, b.failed, b.omitted, b.outstanding, b.snapshot_updated, b.projected], [true, true, 2, 0, 0, 0, 0, true, { advanced: 1, skipped: 0 }], "the answer: " + r.text.slice(0, 300));
  const keyRe = (c) => new RegExp("^silvis-publish-" + V10_REF + "-" + c + "-[0-9a-f]{16}$");
  assert.ok(w.sends.length === 2 && keyRe("c1").test(w.sends[0].key) && keyRe("c2").test(w.sends[1].key) && w.sends[0].key.length <= 256, "one key per contact, naming the e-mail: " + w.sends.map((s) => s.key).join(", "));
  const crypto = require("crypto");
  const html1 = (await (async () => { const w0 = v10World({ htmls: [] }); await onCall(w0, v10Publish(V10_REF), { jwt: "jwt-scheduler" }); return w0.htmls[0].html; })());
  assert.strictEqual(w.sends[0].key.slice(-16), crypto.createHash("sha256").update("office1@example.org\n" + "New Silvis Call Schedule Published - Dec 1 - Dec 1" + "\n" + html1).digest("hex").slice(0, 16), "the last part: 16 hex of the SHA-256 of the address, the subject and the HTML");
  assert.deepStrictEqual(w.patches, ["eq.2026-11-23T11:00:05.123456+00:00"], "one compare-and-swap, from the revision read (microseconds and all)");
  assert.strictEqual(w.states.length, 1, "one baseline write");
  const s = w.states[0];
  assert.ok(s.last_publish_at && s.snapshot.captured_at === "2026-11-23T11:00:04.000Z" && s.snapshot.window.from === "2026-11-23", "the baseline's own window and captured_at stand");
  assert.deepStrictEqual(s.snapshot.days, { "2026-12-01": { p: "s2", b: "s3", x: null }, "2026-12-02": { p: "s4", b: "s1", x: null } }, "12/1's primary moved; 12/2's backup (not told) stayed");
  assert.deepStrictEqual(s.snapshot.vacations, { s3: [["2026-12-20", "2026-12-27"]] }, "the unannounced vacation is not in the baseline");
  const d = await onCall(w, { mode: "digest", dryRun: true });
  assert.ok(d.status === 200 && d.body.total_day_changes === 1 && d.body.total_vacation_changes === 1 && /Sarkar/.test(d.body.sample.html) && !/Burchett/.test(d.body.sample.html.slice(d.body.sample.html.indexOf("<ul"))), "the next digest: the backup change and the vacation, not the told primary - " + d.text.slice(0, 300));
});
acheck("v10 (12/16): a publish one contact REFUSED is incomplete - the answer says so (complete false, sent 1, failed 1, outstanding 1) and nothing is written; Send again with the same publication_ref: the contact who had it gets no second copy (the provider replays it), the other gets it, and the now complete publish moves the baseline; a third Send replays both and moves nothing more", async () => {
  const w = v10World({ refuse: { "office2@example.org": 429 } });
  const r1 = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([r1.status, r1.body.complete, r1.body.sent, r1.body.replayed, r1.body.failed, r1.body.omitted, r1.body.outstanding, r1.body.snapshot_updated, r1.body.projected], [200, false, 1, 0, 1, 0, 1, false, null], "the first Send: " + r1.text.slice(0, 300));
  assert.deepStrictEqual(r1.body.results, [{ contact_id: "c1", status: "sent" }, { contact_id: "c2", status: "failed_429" }], "who got it");
  assert.ok(w.states.length === 0 && w.patches.length === 0 && w.mails.length === 1, "nothing written; one e-mail sent");
  assert.ok(!(r1.body.sent > 0 && r1.body.failed === 0), "a page before v10 reads it as not delivered (its check: sent > 0 and failed 0)");
  delete w.refuse;
  const r2 = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([r2.body.complete, r2.body.sent, r2.body.replayed, r2.body.failed, r2.body.outstanding, r2.body.snapshot_updated, r2.body.projected], [true, 2, 1, 0, 0, true, { advanced: 1, skipped: 0 }], "Send again: " + r2.text.slice(0, 300));
  assert.deepStrictEqual(r2.body.results, [{ contact_id: "c1", status: "replayed" }, { contact_id: "c2", status: "sent" }], "c1 replayed, c2 sent");
  assert.deepStrictEqual(w.mails.map((m) => m.to), ["office1@example.org", "office2@example.org"], "each contact got it once");
  assert.strictEqual(w.states.length, 1, "the baseline moved once");
  const r3 = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([r3.body.complete, r3.body.replayed, r3.body.projected], [true, 2, { advanced: 0, skipped: 1 }], "a third Send: both replayed; the told primary already moved (stale now)");
  assert.strictEqual(w.mails.length, 2, "still one e-mail each");
  // a contact renamed since: its e-mail reads differently, so its key differs - a new e-mail, never the provider's 409
  w.contacts = [{ id: "c1", name: "Office One Renamed", email: "office1@example.org" }, w.contacts[1]];
  const r4 = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([r4.body.complete, r4.body.replayed, r4.body.failed, w.mails.length, w.sends.filter((s) => s.status === 409).length], [true, 1, 0, 3, 0], "a renamed contact gets the e-mail as it now reads; the other is replayed: " + r4.text.slice(0, 200));
});
acheck("v10 (12/16): publication_ref - null or absent sends without an Idempotency-Key (idempotent false), as v9 sent; a ref that is not 16-128 letters, digits, - or _ (too short, a number, a space, a slash) is a 400 before any read past the gate, any send or any write", async () => {
  for (const ref of [null, undefined]) {
    const w = v10World();
    const r = await onCall(w, v10Publish(ref), { jwt: "jwt-scheduler" });
    assert.ok(r.status === 200 && r.body.complete === true && r.body.idempotent === false && w.sends.every((s) => s.key === null), "ref " + ref + ": no key - " + r.text.slice(0, 200));
  }
  for (const ref of ["short", 12345678901234567890, "0123456789abcdef 0123456789abcdef", "0123456789abcdef/0123456789abcdef", "x".repeat(129)]) {
    const w = v10World();
    const r = await onCall(w, v10Publish(ref), { jwt: "jwt-scheduler" });
    assert.ok(r.status === 400 && /publication_ref must be null or 16-128/.test(r.body.error), "ref " + JSON.stringify(ref).slice(0, 40) + ": 400 - " + r.text.slice(0, 200));
    onNothing(w, "ref " + JSON.stringify(ref).slice(0, 40), ON_GATE_READS);
  }
});
acheck("v10 (12/16): an active contact with a blank address - a publish is incomplete (failed counts it, omitted says it) and writes nothing; a digest still moves the baseline when every contact WITH an address accepted it (omitted 1); a digest one contact refused leaves the baseline as it was (complete false) - the next digest reports the changes again", async () => {
  const contacts = [{ id: "c1", name: "Office One", email: "office1@example.org" }, { id: "c2", name: "Office Two", email: "office2@example.org" }, { id: "c3", name: "Office Blank", email: "   " }];
  const w1 = v10World({ contacts });
  const p = await onCall(w1, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([p.body.complete, p.body.sent, p.body.failed, p.body.omitted, p.body.outstanding, p.body.snapshot_updated, w1.states.length], [false, 2, 1, 1, 1, false, 0], "the publish: " + p.text.slice(0, 300));
  const w2 = v10World({ contacts });
  const g = await onCall(w2, { mode: "digest" });
  assert.deepStrictEqual([g.status, g.body.complete, g.body.sent, g.body.failed, g.body.omitted, g.body.snapshot_updated, w2.states.length], [200, true, 2, 0, 1, true, 1], "the digest: " + g.text.slice(0, 300));
  const w3 = v10World({ refuse: { "office1@example.org": 500 } });
  const g3 = await onCall(w3, { mode: "digest" });
  assert.deepStrictEqual([g3.body.complete, g3.body.sent, g3.body.failed, g3.body.snapshot_updated, w3.states.length, w3.patches.length], [false, 1, 1, false, 0, 0], "a refused digest: " + g3.text.slice(0, 300));
  const again = await onCall(w3, { mode: "digest", dryRun: true });
  assert.strictEqual(again.body.total_day_changes, 2, "the next digest reports the changes again");
});
acheck("v10 (12/16): the compare-and-swap - a row that moved since the run read it (a digest and a publish that crossed) is never written over: the publish answers complete with snapshot_updated false and nothing is written, and so does a digest; the first run (no row) INSERTS the current schedule - a publish's and a digest's - and rebaseline still upserts", async () => {
  const w = v10World({ casMoved: true });
  const r = await onCall(w, v10Publish(V10_REF), { jwt: "jwt-scheduler" });
  assert.deepStrictEqual([r.body.complete, r.body.snapshot_updated, w.states.length, w.patches.length], [true, false, 0, 1], "the publish: " + r.text.slice(0, 200));
  const w2 = v10World({ casMoved: true });
  const g = await onCall(w2, { mode: "digest" });
  assert.deepStrictEqual([g.body.complete, g.body.snapshot_updated, w2.states.length], [true, false, 0], "the digest: " + g.text.slice(0, 200));
  for (const body of [v10Publish(V10_REF), { mode: "digest" }]) {
    const w3 = v10World({ baseline: null });
    const r3 = await onCall(w3, body, body.mode === "publish" ? { jwt: "jwt-scheduler" } : {});
    assert.ok(r3.status === 200 && r3.body.snapshot_updated === true && w3.states.length === 1 && w3.states[0].id === "digest_snapshot" && w3.patches.length === 0, body.mode + ": the first run inserts - " + r3.text.slice(0, 200));
    assert.deepStrictEqual(Object.keys(w3.states[0].snapshot.days).sort(), ["2026-12-01", "2026-12-02"], body.mode + ": the current schedule");
  }
  const w4 = v10World();
  const rb = await onCall(w4, { mode: "rebaseline" });
  assert.ok(rb.status === 200 && w4.states.length === 1 && w4.patches.length === 0, "rebaseline upserts as before");
  // a row another run created between this run's read and its write: the first run's insert loses (PostgREST's 409), and the
  // row stands - an upsert would have written over it
  for (const body of [v10Publish(V10_REF), { mode: "digest" }]) {
    const w5 = v10World({ rowAppears: true });
    const r5 = await onCall(w5, body, body.mode === "publish" ? { jwt: "jwt-scheduler" } : {});
    assert.ok(r5.body.snapshot_updated === false && w5.states.length === 0, body.mode + ": a row that appeared meanwhile is not written over - " + r5.text.slice(0, 200));
  }
});
// pin added 12/16 (v10, prepared): the record of the prepared v10 is the last of section 3 and reads PREPARED with the plan - why,
// the change, the page after it, the order, the deploy steps against v9's hash in full and the prepared pin by its name, the
// connector's two characters, the 401, the dry run, the rollback; the office row still lists deployed versions only.
// pin moved deliberately 12/16 (the deploy's record step): the record reads DEPLOYED with one observed paragraph before its rollback
// line (the backup, the one upload, the two characters the live copy stores as themselves, the 401, the dry run, nothing written),
// the plan's step 2 names OFFICE_TOLD_DEPLOYED_SHA256, the functions table's row names v10 and section 7 has its rollback (it read:
// PREPARED - NOT deployed; no v10 in the row); kept intent: the record and the table say what is live, beside the plan as prepared
check("v10 record (12/16): edge-functions/README.md - section 3's '2026-12-16 - what the office was told' record, the last of section 3, reads DEPLOYED 2026-12-16 18:29:50 UTC by Claude Code (SIL) through the Supabase connector on Faraz's go (11:51 CT and his answers), live as the platform's version 10 with TWO characters stored as themselves; the plan as prepared (why, the change, the page after the deploy, the order, the six deploy steps - v9's hash in full, OFFICE_TOLD_DEPLOYED_SHA256 by name, the connector's two characters, the 401, the dry run) and one observed paragraph before its rollback line (the backup, the upload, the bytes, the 401, the dry run 2248, nothing written, the flip rule); ASCII; the office-notifications row names v10; section 7 has its rollback", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("\n" + OFFICE_TOLD_TITLE);
  // pin moved deliberately 12/16 (daily-reminder v15, G3): G3's record follows this one and the record ends at it (it read "the
  // record is the last of section 3", the slice running to the end of section 3); kept intent: this record, read alone
  const jT = s3.indexOf("\n### ", i + 10);
  assert.ok(i > 0 && jT === s3.indexOf("\n" + DST_TITLE) && s3.lastIndexOf("\n### ") === jT, "the record is followed only by G3's (the last of section 3)");
  const rec = s3.slice(i, jT), flat = rec.replace(/\s+/g, " ");
  const h = (x) => "`" + x.slice(0, 12) + "...`";
  assert.ok(flat.includes("*Status: DEPLOYED 2026-12-16 18:29:50 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat (11:51 CT - see below): `office-notifications` v9 -> v10, live as the platform's version 10.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-12-16 18:29:50 UTC on Faraz's go - version 10");
  [
    "Its live copy is this file with TWO characters stored as themselves - the escapes of the en dash in the `@eastCalendar` block and of the byte-order mark in `officeBody` (the observed paragraph says why); the same strings, the same behaviour.",
    "Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/a23-a19-office` (PR #60, main `2f3cb8f`) - Astra's A23 and A19 in the 12/15 review,",
    "The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*",
    "on Faraz's go of 12/16 (11:51 CT, \"Just put things live. Let's get this thing rolled out. Don't wait for Dec 22\";",
    "v9 rewrote the WHOLE digest baseline after every publish - and after a publish whose e-mails failed",
    "A publish moves the baseline only when every active contact accepted its e-mail (`complete`)",
    "(`officeProjectPublish`, the plain-JS `@officeProjection` block)", "The office may read a cover twice (the publish e-mail, then the digest); it never misses one.",
    "A digest moves the baseline only when every contact with an address accepted its e-mail; a quiet week still rolls it forward.",
    "a compare-and-swap on the row's `updated_at`, the revision the run read (`stateAdvance`)", "Only a first run inserts the row (`stateInsert`); `rebaseline` still overwrites it on purpose.",
    "`Idempotency-Key` `silvis-publish-<ref>-<contact id>-<e-mail>` (the last part 16 hex of the SHA-256 of its address, subject and HTML)", "In a publish answer `failed` counts the omitted too",
    "a page that sends `publication_ref` to v9 is refused 400, unknown key", "The order: this deploy first, then the page.",
    "1. Back up the live v9: read it back and hash it - `" + DAY_COVER_DEPLOYED_SHA256["office-notifications"] + "` (`DAY_COVER_DEPLOYED_SHA256[\"office-notifications\"]` in `test/edge-functions.test.js`). Any other hash: stop.",
    "its sha256 is the one `OFFICE_TOLD_DEPLOYED_SHA256` pins in `test/edge-functions.test.js` (`OFFICE_TOLD_PREPARED_SHA256` until the deploy).",
    "the en dash of the `@eastCalendar` block and the byte-order mark of `officeBody` - arrive as the characters themselves",
    "4. An unauthenticated POST: 401 `{\"error\":\"unauthorized\"}`.", "the second statement of section 3's \"2026-11-28 - the body fails closed\"",
    "6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.",
  ].forEach((s) => assert.ok(flat.includes(s), "the record says: " + s.slice(0, 120)));
  const iOb = flat.indexOf("**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next; the coordination folder read first - nothing new - and a DEPLOYING note left at 12:22 CT, DEPLOYED at 12:31 CT).");
  const iRb = flat.indexOf("Rollback: deploy the v9 backup from step 1 (`verify_jwt` false), read it back, hash it - section 7 says where this deploy's backup is.");
  assert.ok(iOb > 0 && iRb > iOb && flat.split("**Observed** (").length === 2, "one observed paragraph, before the rollback line");
  const ob = flat.slice(iOb, iRb);
  [
    "Step 1: the live function read back - `office-notifications` version 9, ACTIVE, `verify_jwt` false; its `index.ts` 76,942 bytes, sha256 " + h(DAY_COVER_DEPLOYED_SHA256["office-notifications"]) + " - main `1fd50f7`'s file, `DAY_COVER_DEPLOYED_SHA256[\"office-notifications\"]` - kept as the rollback copy.",
    "Step 2: main `2f3cb8f`'s file uploaded once (`deploy_edge_function`, `verify_jwt` false): version 10, 18:29:50 UTC.",
    "Step 3: it read back 91,228 bytes, sha256 " + h(OFFICE_TOLD_LIVE_SHA256) + ": the file's two six-character escapes - the en dash `EAST_DASH` holds and the byte-order mark `officeBody` strips from a body - arrived as the characters themselves, as predicted",
    "Written back as the escapes it is this file byte for byte (" + h(OFFICE_TOLD_DEPLOYED_SHA256) + ", `OFFICE_TOLD_DEPLOYED_SHA256` - checked by script); the same strings, the same regex, the same behaviour.",
    "Its own sha256 is `OFFICE_TOLD_LIVE_SHA256` (" + h(OFFICE_TOLD_LIVE_SHA256) + "), which `test/edge-functions.test.js` derives from this file.",
    "Step 4: an unauthenticated POST (curl, the body `{\"mode\":\"digest\",\"dryRun\":true}`) - 401 `{\"error\":\"unauthorized\"}`.",
    "(the cron secret read from Vault inside the database, never typed)",
    "`net._http_response` id 2248, `200`, `timed_out` false, created 18:30:43Z - `{\"mode\":\"digest\",\"dryRun\":true,\"message\":\"No changes since last digest\"...`, `would_send` 0, `sent` 0,",
    "Nothing was written: the baseline row's `updated_at` read 2026-12-14 11:00:05.877Z (the 12/14 weekly digest's) before and after.",
    "The source's own header still reads `v10 on base v9 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    "that wording flips, with its pin, at the next source change.",
    "A deploy from the CLI carries the file as written; through the connector from a Claude session the two escapes come out as the characters again, the v9 backup's too.",
    "Not observed yet: the first weekly digest on v10 (Mon 2026-12-21 11:00 UTC) and the first publish on v10.",
  ].forEach((s) => assert.ok(ob.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  assert.ok(flat.slice(iRb).includes("With v9 back, a publish rewrites the whole baseline again (the gap this closes), and a page that already sends `publication_ref` is refused 400 (unknown key) - roll the page back first."), "the rollback line keeps what v9 back means");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec) && !/eyJ|sb_secret_/.test(rec), "ASCII - its escapes named in words, no character of either kind in it; no key or secret value in the record");
  const row = readme.split("\n").find((l) => l.startsWith("| `office-notifications` |")) || "";
  assert.ok(row.includes("; v10 (what the office was told - Astra's A23 + A19, section 3's \"2026-12-16 - what the office was told\") deployed 2026-12-16 18:29:50 UTC through the Supabase connector, live as the platform's version 10 (its digest dry run `200`, nothing sent or written; the live copy stores the en dash and byte-order-mark escapes as the characters themselves - the same behaviour) | yes - `publish`, live `digest`, `test` |") && !/NOT deployed/.test(row), "the office-notifications row names v10 as deployed, after v9");
  const s7 = readme.slice(readme.indexOf("## 7.")).replace(/\s+/g, " ");
  assert.ok(s7.includes("What the office was told (section 3, \"2026-12-16 - what the office was told\"; `office-notifications` v10 - deployed 2026-12-16 18:29:50 UTC by Claude Code (SIL) through the Supabase connector, live as the platform's version 10): the backup is the live v9 that step 1 read back (" + h(DAY_COVER_DEPLOYED_SHA256["office-notifications"]) + ", `DAY_COVER_DEPLOYED_SHA256[\"office-notifications\"]`) - main `1fd50f7`'s `edge-functions/office-notifications/index.ts`, the same bytes.")
    && s7.includes("If the page already sends `publication_ref`, roll the page back first (v9 refuses the key, 400).")
    && s7.includes("`supabase functions deploy office-notifications --workdir <a workdir holding it> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it.")
    && s7.includes("two characters off the backup, the same behaviour."), "section 7: v10's rollback - the page first, the v9 backup, main 1fd50f7's bytes, the same flags, the connector's two characters");
});
// pin added 12/16 (v10's deploy record step): the live copy (the platform's version 10, read back through the Supabase connector)
// is this source with its two non-ASCII six-character escapes - the en dash EAST_DASH holds and the byte-order mark officeBody
// strips - stored as the characters themselves; derived here from the source, so the README's live hash cannot drift from it. The
// escape and the character are the same string, and strip the same.
check("v10 deploy (12/16): the live office-notifications is this source with TWO characters stored as themselves - EAST_DASH's en dash and officeBody's byte-order mark; written back as the escapes it is OFFICE_TOLD_DEPLOYED_SHA256's bytes; with the characters, OFFICE_TOLD_LIVE_SHA256 (91,228 bytes); the same strings, the same strip", () => {
  const BS = "\\"; // one backslash: the escapes below are built from parts (a typed escape would come out as the character)
  const ESC_DASH = BS + "u2013", ESC_BOM = BS + "uFEFF";
  const DASH = String.fromCharCode(0x2013), BOM = String.fromCharCode(0xfeff);
  const src = fs.readFileSync(path.join(ROOT, "edge-functions/office-notifications/index.ts"), "utf8");
  const sha = (s) => require("crypto").createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
  assert.strictEqual(sha(src), OFFICE_TOLD_DEPLOYED_SHA256, "the source is the deployed v10's file");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(src), "the source is ASCII - no character of either kind in it");
  assert.strictEqual(src.split(ESC_DASH).length - 1, 1, "the source holds the en dash escape once");
  assert.ok(src.includes("const EAST_DASH = \"" + ESC_DASH + "\";"), "... in the @eastCalendar block's EAST_DASH");
  assert.strictEqual(src.split(ESC_BOM).length - 1, 1, "the source holds the byte-order-mark escape once");
  assert.ok(src.includes("  try { body = JSON.parse(text.replace(/^" + ESC_BOM + "/, \"\")); } catch (_e) { return no(\"it is not JSON\"); }"), "... in officeBody's line");
  const nonAscii = (src.match(new RegExp(BS + BS + "u[0-9A-Fa-f]{4}", "g")) || []).filter((m) => parseInt(m.slice(2), 16) >= 0x80);
  assert.deepStrictEqual(nonAscii, [ESC_DASH, ESC_BOM], "those two are the source's only non-ASCII escapes, in this order");
  const live = src.replace(ESC_DASH, DASH).replace(ESC_BOM, BOM);
  assert.strictEqual(sha(live), OFFICE_TOLD_LIVE_SHA256, "with the two escapes stored as their characters it is the live copy");
  assert.strictEqual(Buffer.byteLength(live, "utf8"), 91228, "91,228 bytes, as read back");
  assert.strictEqual(Buffer.byteLength(src, "utf8") - Buffer.byteLength(live, "utf8"), 6, "six bytes fewer: twice, six ASCII characters became one three-byte character");
  assert.strictEqual(JSON.parse("\"" + ESC_DASH + "\""), DASH, "EAST_DASH: the escape and the character are the same string");
  const reEsc = new RegExp("^" + ESC_BOM), reChar = new RegExp("^" + BOM);
  [BOM + "{}", "{}", BOM + BOM + "{}", " " + BOM + "{}", BOM].forEach((t) => assert.strictEqual(t.replace(reEsc, ""), t.replace(reChar, ""), "the escape and the character strip the same: " + JSON.stringify(t)));
  assert.strictEqual((BOM + "{\"mode\":\"digest\"}").replace(reChar, ""), "{\"mode\":\"digest\"}", "one leading mark is stripped");
});

/* ---- 2026-12-16 (daily-reminder v15 on base v14, the clock changes - README section 3, "2026-12-16 - the clock changes";
   Astra's G3, the 12/15 review; Faraz's go 12/16): the hourly job runs on UTC hours, so on the spring-forward day 2:00 Central
   never comes and on the fall-back day 1:00 comes twice. Each tick serves the hours of its Central date after the previous
   tick's, up to its own (the @reminderClock block): every reminder hour of every Central date once. ---- */
function drClock() {
  const s = drSrc.indexOf("// @reminderClock-start"), e = drSrc.indexOf("// @reminderClock-end");
  assert.ok(s > 0 && e > s && drSrc.split("// @reminderClock-start").length === 2, "daily-reminder: the @reminderClock block, once");
  return new Function(drSrc.slice(s, e) + "\nreturn { reminderDueHours, reminderTickHour, reminderServedHour, reminderServedPrefs };")();
}
// centralNow, RE-STATED (the function's own Intl reading: America/Chicago, the date and the 0-23 hour)
const dstCentral = (ms) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date(ms));
  const get = (t) => (parts.find((p) => p.type === t) || {}).value || "";
  const hour = parseInt(get("hour") || "0", 10) % 24;
  return { ymd: get("year") + "-" + get("month") + "-" + get("day"), hour };
};
// every UTC hour tick (minute 0, as pg_cron fires the job) whose Central date is ymd
const dstTicks = (ymd) => { const t0 = Date.parse(ymd + "T00:00:00Z"), out = []; for (let i = 0; i < 36; i++) { const ms = t0 + i * 3600000; if (dstCentral(ms).ymd === ymd) out.push(ms); } return out; };
check("G3 (12/16) the @reminderClock block: on every Central date - the two clock changes of 2027 and the days around them, and an ordinary day - every hour 0-23 is served by exactly one tick; the spring-forward day's 3:00 tick serves 2 and 3 (2:00 never comes), the fall-back day's second 1:00 tick serves none (its tick hour -1 matches no one); every other tick serves its own hour alone, at its own hour; a served hour reads as the tick's hour, a row is copied only when its hour moves and never written to", () => {
  const C = drClock();
  for (const ymd of ["2027-03-13", "2027-03-14", "2027-03-15", "2027-11-06", "2027-11-07", "2027-11-08", "2026-12-16"]) {
    const served = {}, odd = [];
    dstTicks(ymd).forEach((ms) => {
      const now = dstCentral(ms), due = C.reminderDueHours(now, dstCentral(ms - 3600000)), tick = C.reminderTickHour(now, due);
      due.forEach((h) => { served[h] = (served[h] || 0) + 1; });
      if (!(due.length === 1 && due[0] === now.hour && tick === now.hour)) odd.push(new Date(ms).toISOString().slice(11, 16) + "Z " + JSON.stringify(due) + " tick " + tick);
    });
    for (let h = 0; h < 24; h++) assert.strictEqual(served[h], 1, ymd + ": hour " + h + " is served exactly once (" + JSON.stringify(served) + ")");
    const want = ymd === "2027-03-14" ? ["08:00Z [2,3] tick 3"] : ymd === "2027-11-07" ? ["07:00Z [] tick -1"] : [];
    assert.deepStrictEqual(odd, want, ymd + ": the ticks that serve something other than their own hour alone");
  }
  assert.deepStrictEqual(C.reminderDueHours({ ymd: "2027-03-14", hour: 1 }, { ymd: "2027-03-13", hour: 23 }), [0, 1], "a tick that opens a Central date serves every hour of it up to its own (here 0 and 1 - in Central every date opens at 0:00, so it is 0 alone)");
  const due = [2, 3], p = { person_id: "s2", reminder_hour_central: 2, shift_reminders_email: true }, q = { reminder_hour_central: 7 };
  assert.deepStrictEqual([C.reminderServedHour(2, due, 3), C.reminderServedHour(3, due, 3), C.reminderServedHour(17, due, 3), C.reminderServedHour(null, due, 3), C.reminderServedHour(1, [], -1)], [3, 3, 17, null, 1], "a served hour reads as the tick's hour; any other, or none, as it is");
  const p2 = C.reminderServedPrefs(p, due, 3);
  assert.ok(p2 !== p && p2.reminder_hour_central === 3 && p2.shift_reminders_email === true && p2.person_id === "s2" && p.reminder_hour_central === 2, "a row whose hour moves is copied, every other field kept; the row read is untouched");
  assert.ok(C.reminderServedPrefs(q, due, 3) === q && C.reminderServedPrefs(q, [7], 7) === q && C.reminderServedPrefs(null, due, 3) === null && C.reminderServedPrefs({}, due, 3).reminder_hour_central === undefined, "a row whose hour does not move is the same object; no row and no hour stay as they are");
});
// the REAL handler, one run per tick across a whole Central date, the world kept between runs (the mails and pushes add up)
async function dstDay(ymd, hour) {
  const { env } = await zEnv();
  const tomorrow = new Date(Date.parse(ymd + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  const w = zWorld({
    day: { day: tomorrow, primary_id: "s2", backup_id: "s1", external_cover: null, note: null },
    profiles: [
      { id: Z_A.a1, role: "admin", person_id: "s1", email: "s1@example.org", display_name: null, follows: [] },
      { id: Z_A.a2, role: "surgeon", person_id: "s2", email: "s2@example.org", display_name: null, follows: [] },
      { id: Z_F.f1, role: "viewer", person_id: null, email: "f1@example.org", display_name: "Follower one", follows: ["s2"] },
    ],
    prefs: [
      { person_id: "s2", profile_id: null, reminder_hour_central: hour },
      { person_id: "s1", profile_id: null, reminder_hour_central: 18 },
      { person_id: null, profile_id: Z_F.f1, reminder_hour_central: hour },
    ],
  });
  await zDevices(w, [[Z_A.a2, "g3-s2"]]);
  const at = { s2: [], s1: [], f1: [], push: [] }, answers = [];
  for (const ms of dstTicks(ymd)) {
    const before = { s2: w.mails.filter((m) => m.to === "s2@example.org").length, s1: w.mails.filter((m) => m.to === "s1@example.org").length, f1: w.mails.filter((m) => m.to === "f1@example.org").length, push: w.pushes.length };
    const r = await zCall(zHandler(env, w, new Date(ms).toISOString()), {});
    assert.strictEqual(r.status, 200, ymd + " " + new Date(ms).toISOString() + ": " + r.text.slice(0, 200));
    const stamp = new Date(ms).toISOString().slice(11, 16) + "Z";
    if (w.mails.filter((m) => m.to === "s2@example.org").length > before.s2) at.s2.push(stamp);
    if (w.mails.filter((m) => m.to === "s1@example.org").length > before.s1) at.s1.push(stamp);
    if (w.mails.filter((m) => m.to === "f1@example.org").length > before.f1) at.f1.push(stamp);
    if (w.pushes.length > before.push) at.push.push(stamp);
    answers.push({ stamp, served: r.body && r.body.served_hours, keys: r.body ? Object.keys(r.body) : [] });
  }
  return { w, at, answers };
}
acheck("G3 (12/16) the REAL daily-reminder handler, run at every hourly tick of a whole Central date: a 2 AM reminder on the spring-forward day (2027-03-14) goes out ONCE, at the 3:00 tick (v14: never) - the person's e-mail, his follower's and his phone push alike; a 1 AM reminder on the fall-back day (2027-11-07) goes out ONCE, at the first 1:00 (v14: twice); the same hours on an ordinary day and an evening hour on all three go out once at their own tick; served_hours rides only in the answer of a clock-change tick", async () => {
  const spring = await dstDay("2027-03-14", 2);
  assert.deepStrictEqual(spring.at, { s2: ["08:00Z"], s1: ["23:00Z"], f1: ["08:00Z"], push: ["08:00Z"] }, "spring forward: the 2 AM person, follower and push at the 3:00 CDT tick (08:00Z), once; the 6 PM person at 18:00 CDT, once");
  assert.deepStrictEqual(spring.answers.filter((a) => a.served !== undefined).map((a) => [a.stamp, a.served]), [["08:00Z", [2, 3]]], "served_hours only in the 3:00 tick's answer");
  assert.ok(spring.answers.every((a) => a.served !== undefined || a.keys.indexOf("served_hours") < 0), "every other answer has no served_hours key");
  const fall = await dstDay("2027-11-07", 1);
  assert.deepStrictEqual(fall.at, { s2: ["06:00Z"], s1: ["00:00Z"], f1: ["06:00Z"], push: ["06:00Z"] }, "fall back: the 1 AM person, follower and push at the first 1:00 (CDT, 06:00Z), once - not again at 1:00 CST (07:00Z); the 6 PM person once");
  assert.deepStrictEqual(fall.answers.filter((a) => a.served !== undefined).map((a) => [a.stamp, a.served]), [["07:00Z", []]], "served_hours [] only in the second 1:00 tick's answer");
  const plain = await dstDay("2027-03-13", 2);
  assert.deepStrictEqual(plain.at, { s2: ["08:00Z"], s1: ["00:00Z"], f1: ["08:00Z"], push: ["08:00Z"] }, "an ordinary day: 2:00 CST is 08:00Z, 18:00 CST is 00:00Z - each once, at its own tick");
  assert.ok(plain.answers.every((a) => a.served === undefined), "no clock change, no served_hours");
});
// pin added 12/16 (v15, prepared): the record of the prepared v15 is the last of section 3 and reads PREPARED with the plan - why,
// the change, what it leaves out, the deploy steps against v14's hash in full and the prepared pin by its name, the connector's one
// character, the 401, the dry run, the rollback; the daily-reminder row still lists deployed versions only.
// pin moved deliberately 12/16 (the deploy's record step): the record reads DEPLOYED with one observed paragraph before its rollback
// line (the backup, the one upload, the one character the live copy stores as itself, the 401, the dry run, the first scheduled
// tick), the plan's step 2 names DST_DEPLOYED_SHA256, the functions table's row names v15 and section 7 has its rollback (it read:
// PREPARED - NOT deployed; no v15 in the row); kept intent: the record and the table say what is live, beside the plan as prepared
check("G3 record (12/16): edge-functions/README.md - section 3's '2026-12-16 - the clock changes' record, the last of section 3, reads DEPLOYED 2026-12-16 19:51:06 UTC by Claude Code (SIL) through the Supabase connector on Faraz's go (11:51 CT and his answers), live as the platform's version 15 with ONE character stored as itself; the plan as prepared (why, the change, what it leaves out, the six deploy steps - v14's hash in full, DST_DEPLOYED_SHA256 by name, the connector's one character, the 401, the dry run by its id) and one observed paragraph before its rollback line (the backup, the upload, the bytes, the 401, the dry run 2250, the first scheduled tick, the flip rule); ASCII; the daily-reminder row names v15; section 7 has its rollback", () => {
  const s3 = readme.slice(readme.indexOf("## 3."), readme.indexOf("## 4."));
  const i = s3.indexOf("\n" + DST_TITLE);
  assert.ok(i > 0 && s3.lastIndexOf("\n### ") === i, "the record is the last of section 3");
  const rec = s3.slice(i), flat = rec.replace(/\s+/g, " ");
  const h = (x) => "`" + x.slice(0, 12) + "...`";
  assert.ok(flat.includes("*Status: DEPLOYED 2026-12-16 19:51:06 UTC by Claude Code (SIL) through the Supabase connector, on Faraz's go in chat (11:51 CT - see below): `daily-reminder` v14 -> v15, live as the platform's version 15.") && !/Status: PREPARED/.test(flat), "Status: DEPLOYED 2026-12-16 19:51:06 UTC on Faraz's go - version 15");
  [
    "Its live copy is this file with ONE character stored as itself - the escape of the byte-order mark in `reminderBody` (the observed paragraph says why); the same regex, the same behaviour.",
    "Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/g3-dst-reminders` (PR #62, main `327c1c9`) - Astra's G3 in the 12/15 review, on Faraz's go of 12/16 (11:51 CT, \"Just put things live. Let's get this thing rolled out. Don't wait for Dec 22\";",
    "The paragraphs below are the plan as prepared, then the observed paragraph (the deploy).*",
    "the hourly job (`silvis-daily-reminder-hourly`, section 4) runs on UTC hours",
    "so a 2 AM reminder was never sent;", "so a 1 AM reminder was sent twice - the person's e-mail, each follower's and the phone push alike",
    "Today nobody has either hour (the two stored hours are 7 and 8; everyone else takes the default, 17), and the next clock change is 2027-03-14.",
    "(`reminderDueHours`, the plain-JS `@reminderClock` block)", "on the spring-forward day the 3:00 tick serves 2 and 3; on the fall-back day the second 1:00 tick serves none",
    "So every hour of every Central date is served once.", "The `@followers` block (send-notification's mirror) and the `@reminderPush` block are unchanged.",
    "A clock-change tick's answer adds `served_hours` (`[2,3]`, or `[]`) and its log a `clock change` line; every other tick is answered, mailed, pushed and logged byte for byte as in v14.",
    "Not in this change: a tick the job misses is not made up - nothing records what was sent.",
    "1. Back up the live v14: read it back and hash it - `" + GAP6_DEPLOYED_SHA256["daily-reminder"] + "` (`GAP6_DEPLOYED_SHA256[\"daily-reminder\"]` in `test/edge-functions.test.js`). Any other hash: stop.",
    "its sha256 is the one `DST_DEPLOYED_SHA256` pins in `test/edge-functions.test.js` (`DST_PREPARED_SHA256` until the deploy).",
    "the byte-order mark of `reminderBody` - arrives as the character itself",
    "4. An unauthenticated POST: 401 `{\"error\":\"unauthorized\"}`.",
    "body := '{\"dryRun\":true}'::jsonb,", "from net._http_response where id = <the id>;", "[`200`, `dry_run` `true`, `sent` `0`, and no `served_hours` - an ordinary hour.]",
    "6. The record: this section reads DEPLOYED with the time; the header's paragraph flips at the next source change.",
  ].forEach((s) => assert.ok(flat.includes(s), "the record says: " + s.slice(0, 120)));
  const iOb = flat.indexOf("**Observed** (deploy, 2026-12-16 CT - SIL, through the Supabase connector and pg_net; each step read back before the next; the coordination folder read first - nothing new - and a DEPLOYING note left at 13:39 CT, DEPLOYED at 13:52 CT).");
  const iRb = flat.indexOf("Rollback: deploy the v14 backup from step 1 (`verify_jwt` false), read it back, hash it - section 7 says where this deploy's backup is.");
  assert.ok(iOb > 0 && iRb > iOb && flat.split("**Observed** (").length === 2, "one observed paragraph, before the rollback line");
  const ob = flat.slice(iOb, iRb);
  [
    "Step 1: the live function read back at 19:38Z - `daily-reminder` version 14, ACTIVE, `verify_jwt` false; its `index.ts` 164,123 bytes, sha256 " + h(GAP6_DEPLOYED_SHA256["daily-reminder"]) + " - main `1fd50f7`'s file, `GAP6_DEPLOYED_SHA256[\"daily-reminder\"]` - kept as the rollback copy.",
    "Step 2: main `327c1c9`'s file uploaded once (`deploy_edge_function`, `verify_jwt` false): version 15, 19:51:06 UTC.",
    "Step 3: it read back 168,552 bytes, sha256 " + h(DST_LIVE_SHA256) + ": the file's one six-character escape - the byte-order mark `reminderBody` strips from a body - arrived as the character itself, as predicted",
    "Written back as the escape it is this file byte for byte (" + h(DST_DEPLOYED_SHA256) + ", `DST_DEPLOYED_SHA256` - checked by script); the same regex, the same behaviour.",
    "Its own sha256 is `DST_LIVE_SHA256` (" + h(DST_LIVE_SHA256) + "), which `test/edge-functions.test.js` derives from this file.",
    "Step 4: an unauthenticated POST (curl, the body `{}`) - 401 `{\"error\":\"unauthorized\"}`.",
    "(the cron secret read from Vault inside the database, never typed)",
    "`net._http_response` id 2250, `200`, created 19:51:36Z - `date_tomorrow` 2026-12-17, `current_hour` 13, `dry_run` true, `sent` 0, no `served_hours`;",
    "Nothing was sent.",
    "The first scheduled tick on v15, 20:00 UTC (14:00 CT - nobody's hour), read back the same way: `net._http_response` id 2251, `200`, `timed_out` false - `current_hour` 14, `dry_run` false, `sent` 0, `failed` 0, no `served_hours`, the push no error.",
    "The source's own header still reads `v15 on base v14 - prepared, NOT deployed` (pinned in `test/edge-functions.test.js`) on purpose",
    "that wording flips, with its pin, at the next source change.",
    "A deploy from the CLI carries the file as written; through the connector from a Claude session the escape comes out as the character again, the v14 backup's too.",
    // pin moved deliberately 12/17 (the first tick at a reminder hour, observed): it read "Not observed yet: the first tick on v15 at
    // a reminder hour (17:00 CT, the default - 2026-12-16 23:00 UTC) and the first clock-change tick (...)"; kept intent: the
    // paragraph ends with what is still not observed - the first clock-change tick
    "The first tick at a reminder hour, 23:00 UTC (17:00 CT, the default), read back the same way: `net._http_response` id 2254, `200`, `timed_out` false - `current_hour` 17, `dry_run` false, `sent` 2, `failed` 0, no `served_hours`; the follower's reminder 1 sent, 0 failed; the push no error (no device to send to).",
    "Not observed yet: the first clock-change tick (2027-03-14 08:00 UTC, the 3:00 tick serving 2 and 3).",
  ].forEach((s) => assert.ok(ob.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  assert.ok(flat.slice(iRb).includes("With v14 back, a 2 AM reminder on the spring-forward day is not sent and a 1 AM reminder on the fall-back day is sent twice. No data and no database change is involved."), "the rollback line keeps what v14 back means");
  assert.ok(rec.includes("coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'silvis_cron_secret' limit 1), 'unset')") && !/eyJ|sb_secret_/.test(rec), "the secret comes from Vault; no key or secret value in the record");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(rec), "the record is ASCII - its escape named in words, no such character in it");
  const row = readme.split("\n").find((l) => l.startsWith("| `daily-reminder` |")) || "";
  assert.ok(row.includes("; v15 (the clock changes: every reminder hour of every Central date served once - Astra's G3, section 3's \"2026-12-16 - the clock changes\") deployed 2026-12-16 19:51:06 UTC through the Supabase connector, live as the platform's version 15 (its hourly dry run `200`, nothing sent; the live copy stores the byte-order-mark escape as the character itself - the same behaviour) |") && !/NOT deployed/.test(row), "the daily-reminder row names v15 as deployed, after v14");
  const s7 = readme.slice(readme.indexOf("## 7.")).replace(/\s+/g, " ");
  assert.ok(s7.includes("The clock changes (section 3, \"2026-12-16 - the clock changes\"; `daily-reminder` v15 - deployed 2026-12-16 19:51:06 UTC by Claude Code (SIL) through the Supabase connector, live as the platform's version 15): the backup is the live v14 that step 1 read back (" + h(GAP6_DEPLOYED_SHA256["daily-reminder"]) + ", `GAP6_DEPLOYED_SHA256[\"daily-reminder\"]`) - main `1fd50f7`'s `edge-functions/daily-reminder/index.ts`, the same bytes.")
    && s7.includes("not from :55 to :05 of an hour (the hourly run) - `supabase functions deploy daily-reminder --workdir <a workdir holding it> --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt --use-api` - then download it back and hash it.")
    && s7.includes("one character off the backup, the same behaviour. With v14 back, a 2 AM reminder on the spring-forward day (2027-03-14) is not sent and a 1 AM reminder on the fall-back day (2027-11-07) is sent twice"), "section 7: v15's rollback - the v14 backup, main 1fd50f7's bytes, the same flags, the hour to avoid, the connector's one character");
});
// pin added 12/16 (v15's deploy record step): the live copy (the platform's version 15, read back through the Supabase connector)
// is this source with its one non-ASCII six-character escape - the byte-order mark reminderBody strips - stored as the character
// itself; derived here from the source, so the README's live hash cannot drift from it. The escape and the character strip the same.
check("v15 deploy (12/16): the live daily-reminder is this source with ONE character stored as itself - reminderBody's byte-order mark; written back as the escape it is DST_DEPLOYED_SHA256's bytes; with the character, DST_LIVE_SHA256 (168,552 bytes); the same strip", () => {
  const BS = "\\"; // one backslash: the escape below is built from parts (a typed escape would come out as the character)
  const ESC_BOM = BS + "uFEFF";
  const BOM = String.fromCharCode(0xfeff);
  const src = fs.readFileSync(path.join(ROOT, "edge-functions/daily-reminder/index.ts"), "utf8");
  const sha = (s) => require("crypto").createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
  assert.strictEqual(sha(src), DST_DEPLOYED_SHA256, "the source is the deployed v15's file");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(src), "the source is ASCII - no such character in it");
  assert.strictEqual(src.split(ESC_BOM).length - 1, 1, "the source holds the byte-order-mark escape once");
  assert.ok(src.includes("  try { body = JSON.parse(text.replace(/^" + ESC_BOM + "/, \"\")); } catch (_e) { return no(\"it is not JSON\"); }"), "... in reminderBody's line");
  const nonAscii = (src.match(new RegExp(BS + BS + "u[0-9A-Fa-f]{4}", "g")) || []).filter((m) => parseInt(m.slice(2), 16) >= 0x80);
  assert.deepStrictEqual(nonAscii, [ESC_BOM], "that is the source's only non-ASCII escape");
  const live = src.replace(ESC_BOM, BOM);
  assert.strictEqual(sha(live), DST_LIVE_SHA256, "with the escape stored as its character it is the live copy");
  assert.strictEqual(Buffer.byteLength(live, "utf8"), 168552, "168,552 bytes, as read back");
  assert.strictEqual(Buffer.byteLength(src, "utf8") - Buffer.byteLength(live, "utf8"), 3, "three bytes fewer: six ASCII characters became one three-byte character");
  const reEsc = new RegExp("^" + ESC_BOM), reChar = new RegExp("^" + BOM);
  [BOM + "{}", "{}", BOM + BOM + "{}", " " + BOM + "{}", BOM].forEach((t) => assert.strictEqual(t.replace(reEsc, ""), t.replace(reChar, ""), "the escape and the character strip the same: " + JSON.stringify(t)));
  assert.strictEqual((BOM + "{\"dryRun\":true}").replace(reChar, ""), "{\"dryRun\":true}", "one leading mark is stripped");
});

/* ---- 2026-12-16 (Astra's G4, the watch on the daily East refresh - README section 4, "G4 - the sixth job"; Faraz's go 12/16
   and his answer "Me, in-app alert"): a pg_cron job at 10:45 UTC writes ONE east_refresh_alert row when the 10:30 UTC refresh
   left no audit row or did not read ok; the page shows it to the scheduler alone. ---- */
function g4Job() {
  const s4 = readme.slice(readme.indexOf("## 4. pg_cron schedules"), readme.indexOf("## 5. Verification"));
  const i = s4.indexOf("select cron.schedule('silvis-east-feed-watch', '45 10 * * *', $$"), j = s4.indexOf("\n$$);", i);
  assert.ok(i > 0 && j > i && s4.split("silvis-east-feed-watch', '45 10 * * *'").length === 2, "section 4: the watch job's statement, once");
  return { s4, job: s4.slice(i, j + 5) };
}
check("G4 (12/16) the watch job (README section 4): silvis-east-feed-watch at 10:45 UTC daily, created 2026-12-16 as jobid 9 (status CREATED, one observed paragraph, its body's md5 as read back) - SQL alone (no function, no secret, no net.http_post); it reads the newest east.refresh audit row of actor cron since 10:25 UTC today and writes ONE east_refresh_alert row (data { slot, outcome } - missed when there is none, degraded when it does not read ok true, its summary cut to 300) unless that slot already has one; the statement names no address, key or secret; the page's scheduler-only list holds that type", () => {
  const { s4, job } = g4Job();
  const flat = job.replace(/\s+/g, " ");
  assert.ok(!/net\.http_post|vault|decrypted_secret|functions\/v1|x-cron-secret|eyJ|sb_secret_|@/.test(job), "SQL alone: no call out, no secret, no address");
  [
    "insert into public.notifications (type, title, message, data) select 'east_refresh_alert',",
    "case when r.created_at is null then 'East refresh did not run' else 'East refresh had a problem' end,",
    "|| left(coalesce(r.detail ->> 'summary', 'no summary'), 300) ||",
    "jsonb_build_object('slot', to_char(s.slot at time zone 'UTC', 'YYYY-MM-DD'), 'outcome', case when r.created_at is null then 'missed' else 'degraded' end)",
    "from (select date_trunc('day', now(), 'UTC') + interval '10 hours 30 minutes' as slot) s",
    "where a.action = 'east.refresh' and a.actor_id = 'cron' and a.created_at >= s.slot - interval '5 minutes' order by a.created_at desc limit 1) r on true",
    "where (r.created_at is null or coalesce(r.detail ->> 'ok', '') <> 'true')",
    "and not exists (select 1 from public.notifications n where n.type = 'east_refresh_alert' and n.data ->> 'slot' = to_char(s.slot at time zone 'UTC', 'YYYY-MM-DD'));",
  ].forEach((s) => assert.ok(flat.includes(s), "the job: " + s.slice(0, 100)));
  assert.strictEqual(job.split("$$").length - 1, 2, "one dollar-quoted command, nothing nested in it");
  // the job's 10:30 is the refresh's own schedule, and its actor is the one the function writes
  assert.ok(s4.includes("select cron.schedule('silvis-east-feed-daily', '30 10 * * *', $$"), "the refresh runs at 10:30 UTC");
  assert.ok(erSrc.includes("body: JSON.stringify({ actor_id: \"cron\", actor_name: \"east-feed-refresh (cron)\", action: \"east.refresh\", detail }),"), "the function's audit row: actor cron, action east.refresh, detail (with ok and summary)");
  assert.ok(/r\.ok = r\.errors\.length === 0;/.test(erSrc) && /r\.summary = eastRefreshSummary\(r\);/.test(erSrc), "the row's ok and summary are the run's");
  assert.deepStrictEqual(H20.NOTIF_SCHEDULER_TYPES, ["east_refresh_alert"], "the page keeps that type to the scheduler");
  const flatS4 = s4.replace(/\s+/g, " ");
  // pin moved deliberately 12/16 (G4's record step - the job created as jobid 9): the status reads CREATED and one observed
  // paragraph follows the rollback (it read: PREPARED - NOT created); kept intent: the section says whether the job exists, beside
  // its rollback
  assert.ok(flatS4.includes("*Status: CREATED 2026-12-16 at about 20:15 UTC by Claude Code (SIL) through the Supabase connector's `execute_sql`, on Faraz's go in chat (11:51 CT and his answer): jobid 9, active, user `postgres` - its command is the statement below byte for byte (the observed paragraph). Prepared 2026-12-16 by Claude Code (SIL) on branch `claude/g4-east-watch` (PR #65, main `5209f88`); the page that keeps the alert to the scheduler went live first, as 2026.12.16i.*") && !/PREPARED - NOT created/.test(flatS4) && flatS4.includes("Rollback: `select cron.unschedule('silvis-east-feed-watch');`"), "the job's status (created, jobid 9) and its rollback");
  const iOb = flatS4.indexOf("**Observed** (2026-12-16 CT - SIL, through the Supabase connector; the coordination folder read first - nothing new - and a DONE note left at 14:15 CT).");
  assert.ok(iOb > flatS4.indexOf("Rollback: `select cron.unschedule('silvis-east-feed-watch');`") && flatS4.split("**Observed** (").length === 2, "one observed paragraph, after the rollback");
  const ob = flatS4.slice(iOb);
  [
    "the page that keeps the alert to the scheduler read back live as 2026.12.16i",
    "(`title` and `type` NOT NULL; `id`, `created_at` and `data` defaulted) and no trigger - an alert row sends no e-mail and no push;",
    "every job runs as `postgres`, which owns `notifications` and `audit_log` (row-level security on, not forced).",
    "The statement above, run once: `cron.schedule` answered jobid 9.",
    "Read back at 20:15:02Z: six jobs (jobids 1, 2, 3, 5, 8 and 9), all active; jobid 9 `silvis-east-feed-watch`, `45 10 * * *`, user `postgres`, database `postgres`, its command 1,461 characters, md5 `9093f6528d35...` - the statement's body (from after its opening `$$` to before its closing one) as this section prints it, checked by script.",
    "Its `select` alone, the same minute: no row (today's 10:30 UTC refresh left one `east.refresh` row of actor `cron` reading `ok` true), and no `east_refresh_alert` row exists.",
    // pin moved deliberately 12/17 (the first run, observed): it read "Still ahead: its first run, 2026-12-17 10:45 UTC."; kept
    // intent: the paragraph says what is known of the job's first run (never "not observed yet": A2's section 4 pin keeps it out)
    "Its first run, 2026-12-17 10:45 UTC, observed the same morning (read-only): `cron.job_run_details` run 2391, `succeeded`, `INSERT 0 0`, 10:45:00.19Z to 10:45:00.28Z - the 10:30 refresh had left its `east.refresh` row of actor `cron` reading `ok` true, and no `east_refresh_alert` row exists.",
  ].forEach((s) => assert.ok(ob.includes(s), "the observed paragraph says: " + s.slice(0, 100)));
  // the md5 the observed paragraph names is the statement's body as printed - derived here, so the record cannot drift from it
  const body = job.slice(job.indexOf("$$") + 2, job.lastIndexOf("$$"));
  assert.strictEqual(require("crypto").createHash("md5").update(Buffer.from(body, "utf8")).digest("hex"), "9093f6528d3556fc2f59f2f532e53b2f", "the job's body as printed is the command read back (md5 9093f6528d35..., 1,461 characters)");
  assert.strictEqual(body.length, 1461, "1,461 characters");
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(job), "the statement is ASCII");
});
check("G4 (12/16) the page: an east_refresh_alert row is read by the scheduler alone - not by an account that otherwise reads every row (no roster link - the office coordinator), a surgeon, a viewer or a follower; every other row is read as before; a tap on it opens Setup (the East feed's card)", () => {
  const n = (id, type, data) => ({ id, type, title: "t", message: "m", data: data || {}, created_at: "2026-12-17T10:45:00.000Z" });
  const feed = [n("a1", "east_refresh_alert", { slot: "2026-12-17", outcome: "missed" }), n("p1", "schedule_published"), n("o1", "open_shifts"), n("v1", "vacation_logged", { surgeon_id: "s2" }), n("x1", "trade_proposed", { from_surgeon_id: "s1", to_surgeon_id: "s3" })];
  const ids = (who) => H20.notifVisibleTo(feed, who).map((r) => r.id);
  assert.deepStrictEqual(ids({ isScheduler: true, mySurgeon: "s1" }), ["a1", "p1", "o1", "v1", "x1"], "the scheduler reads everything, the alert included");
  assert.deepStrictEqual(ids({ isScheduler: true }), ["a1", "p1", "o1", "v1", "x1"], "a scheduler account with no roster link too");
  assert.deepStrictEqual(ids({ mySurgeon: "" }), ["p1", "o1", "v1", "x1"], "no roster link (the office coordinator): everything else, not the alert");
  assert.deepStrictEqual(ids({ mySurgeon: "s2" }), ["p1", "o1", "v1"], "a surgeon: as before, not the alert");
  assert.deepStrictEqual(ids({ isViewer: true }), ["p1", "o1"], "a viewer: as before");
  assert.deepStrictEqual(ids({ isViewer: true, follows: ["s3"] }), ["p1", "o1", "x1"], "a follower: as before");
  const tabMap = appSrc.split("\n").find((l) => /const tabMap = \{/.test(l)) || "";
  assert.ok(/,east_refresh_alert:"setup"\}/.test(tabMap), "the alert's tap opens Setup");
});

(async () => {
  for (const [name, fn] of ASYNC) {
    try { await fn(); passed++; console.log("ok   " + name); }
    catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.message || e)); }
  }
  console.log("edge-functions.test.js: " + passed + " passed, " + failed + " failed");
  if (failed) process.exit(1);
})();
