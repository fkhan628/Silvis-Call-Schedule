// ===================================================================
// Silvis Call Schedule - East feed refresh (server side, daily) - Edge Function
// ===================================================================
// Prompt 31 Part A item 6 (Faraz 10/9: "Keep the East data fresh without anyone opening the app"; decisions 10/14).
// Deployed 2026-10-20 01:42:59 UTC by Faraz (v1). It calls three functions of the revision x database apply
// (sql/migrations/2026-10-14-east-vacations.sql), so it went after that apply, in the order of edge-functions/README.md
// section 3 ("Deploy record - Prompt 31 Part A"), and its pg_cron job (section 4, 'silvis-east-feed-daily', 10:30 UTC)
// after the dryRun proof there.
//
// TOKEN RACE RETRY (2026-10-26; v2 - deployed 2026-10-27 03:30:13 UTC by Faraz; edge-functions/README.md
// section 3 "2026-10-26 - the PGRST303 retry"): rest() sends the same call again after 1 s, then 3 s, when
// PostgREST answers 401 PGRST303 ("JWT issued at future" - the platform's token race) - the @restRetry block
// above rest(); every other answer as before.
//
// THE EAST WEEK LISTS (Prompt 34, Faraz 2026-11-11; v3 - deployed 2026-11-30 18:43:25 UTC by Claude Code on Faraz's go; edge-functions/README.md
// section 3 "2026-11-11 - the East week lists"): the roster blob step 3 already reads holds two lists of Mondays -
// backupMondays (Fierce East PRIMARY -> Silvis backup all week) and fierceBackup (Fierce East BACKUP -> Silvis primary) -
// the lists behind the published weeks' isBackup / isFierceBackup flags. They are Fierce's weeks for the weeks the other
// project has NOT published. This run takes them from that same read (no request is added, GET only), keeps valid Mondays,
// and writes them into the payload of every week it writes - the main-window weeks of step 5's ONE upsert and the extra
// leg's weeks (data.eastLists, beside data.vacations; the 11/11 review: a week that slid out of the main window is
// rewritten by the extra leg, and a run whose main read is empty must not strip the copy) - behind the lists guard
// (eastListsGuard, the in-app refresh's): a missing key, a non-array, a list that lost an upcoming unpublished week
// without still holding every week the other project published with that flag, or an empty list while a published week
// carries its flag (a cache with no copy included), keeps BOTH cached lists as they are and records ok:false. Never "no
// Fierce weeks". The published weeks that vouch for a list are the ones this run fetched or a refresh re-read within
// 84 h. Nothing else of that blob is cached; a dropped entry is named in the audit row only. Until v3 runs, v2's upsert rewrites those payloads
// WITHOUT the key (the client then derives from published + stated weeks and says the lists are missing).
//
// THE GAP WEEKS (Astra's A9, the 12/15 review - Faraz's go 2026-12-16; v4 on base v3 - prepared, NOT deployed;
// edge-functions/README.md section 3 "2026-12-16 - the gap weeks"): step 5's forecast prune names the published
// Mondays of the weeks fetched (coverageOf's set, calendar Mondays only) instead of every Monday from the first to the
// last, so a week Davenport skipped between two published ones keeps its forecast - the rules read such a week as
// unpublished now (rules.js rdInPublishedCoverage, east-feed.js coverageOf / coverageHasDay; the in-app refresh prunes the
// same way). The run names those weeks (missingMondays in the answer and the audit row, a note in the summary) - never an
// error: the cache was refreshed. The same reads, the same writes in the same order; only the prune's filter changes.
//
// One run is the in-app Setup > East feed > "Refresh from Davenport" (index-source.html refreshEastFeed), unattended,
// with the same windows, the same plan and the writes in the same order:
//   0. The x-cron-secret gate comes FIRST - before the method, the body or any read (constant-time compare: the
//      @cronSecret block, byte-identical to daily-reminder's and office-notifications'). Fail closed: an unset
//      CRON_SECRET or a missing / wrong header is 401 and nothing is read. No CORS: a browser never calls this
//      function, so a preflight is refused like any other call without the secret.
//   1. Central today (America/Chicago) -> eastRefreshWindows (east-feed.js, mirrored below in UTC): the MAIN window,
//      Monday of (today - 28) .. that Monday + 210 days, read with the vacations; the weeks-only EXTRA window, 12 months
//      back .. Monday of (today + 1095) (Prompt 31 item 7 - one window in both refreshes, Part B's design D7).
//   2. Silvis reads (service role): the blob (roster + surgeonRules -> the East vacation codes, the app's
//      eastVacationPerson) and every east_feed row (the cache).
//   3. Davenport reads with its PUBLIC anon key (GET only, 8 s each, never a write): the main window's published weeks,
//      its roster blob and the vacation rows of the codes - fetchEastWeeks' three reads, query for query.
//   4. The silent-empty guard (critic A7). The vacation leg is trusted only when the time_off read worked, every code
//      resolved, and no code answered 0 ranges while the cache holds ranges of it inside the read's window: a blocked
//      read answers 200 + [], and one unattended run would otherwise clear the cached ranges, after which the reset
//      below would delete every review as 'removed'. Untrusted: each fetched week keeps its cached list
//      (keepCachedVacations, the in-app failure path), no review is reset, and the run records ok:false.
//   5. Writes (service role), in the in-app order: the east_feed upsert (merge-duplicates on week_monday: the weeks
//      fetched + the older cached rows whose list planVacationCache rewrote); the east_forecast prune of the
//      published weeks fetched (their own Mondays - v4); the cache re-read; the ONE review reset, the SQL function
//      east_vacation_reset_stale(p_from = the main window's Monday) the in-app refresh calls too - only on a trusted
//      vacation leg and a re-read cache; the EXTRA leg (the weeks outside the main window: 12 months back, ahead only
//      while contiguous - eastExtraWeeks - each keeping its cached list); ONE east.refresh audit_log row, actor_id
//      'cron', actor_name 'east-feed-refresh (cron)', with ok and error (the scheduler reads it in Setup).
//   6. Item 2's warning (report section 3, critic A12). When the refresh made a new or changed away / unreviewed range
//      (silvis_derived_vacations, compared exactly with the ranges the cache held before), the audit detail names -
//      dates only - the days from today on which that range leaves fewer than the minimum around
//      (silvis_vacation_short_days: the ONE SQL definition, never a copy of the guard's counting) and the published
//      days the person holds inside it, plus a trailing-edge-role day before it. Never a block, a drop or a lock.
//   Never: a delete of a cached week (east_feed rows are only upserted), a write to the other project, a mail or a
//   push, a contact read, a write to time_off.
//
// Body: {} (the cron) or { "dryRun": true } - a boolean only; anything else is a 400 and nothing is read. The body fails
// CLOSED (refreshBody, A2 review 10/16): text that does not parse, an array, null, a primitive or an unknown key is a
// 400, never read as {} - a dry run mangled on its way (Windows PowerShell 5.1 strips the inner quotes of curl.exe
// -d '{"dryRun":true}') must never run live. dryRun reads everything (steps 1-4 and the extra leg's read), plans, and
// writes NOTHING (no east_feed row, no prune, no reset, no audit row); the answer says what a live run would write - the
// post-deploy proof.
//
// Answers: 401 (the gate), 405 (not POST), 400 (a body other than {} or { "dryRun": <boolean> }), 500 (SUPABASE_URL /
// the service key missing); 502 when a read the plan needs failed (the Silvis blob or cache, the weeks or the roster blob of the other project) or
// the east_feed upsert failed - nothing was written to the cache, and a live run's audit row says ok:false with the
// error; otherwise 200 with ok true / false (false: the time_off read, the guard, the prune, the re-read, the reset, the
// extra leg or the warning reads failed or were skipped for safety - each one named in errors, each <= 200 characters).
// The answer starts with "dryRun" (the proof reads its first 400 characters through pg_net).
//
// Audit detail (the in-app east.refresh row's keys plus the server's): { summary, source 'cron', ok, error, errors,
// failed, today, from, to, weeks, coverage { from, to, mondays }, missingMondays [Monday] (v4), forecastRowsDeleted,
// forecastDeleteError, vacations { codes, ranges, to,
// rewrittenWeeks, unresolved, error, trusted, guard }, reviewResets [{ person_id, start, end, reason, decision }],
// reviewResetError, reviewResetSkipped, extra { from, to, weeks, past, ahead, skipped, error }, newRanges
// [{ person_id, start, end }], shortDays [day], heldDays [day], warningsError, fetchedAt, lists { trusted, eastPrimary,
// eastBackup, readAt, written, dropped [{ list, value }], guard } } (lists: Prompt 34 - the counts are Mondays on file).
//
// Secrets (by NAME): CRON_SECRET (exists - the live pg_cron jobs use it); SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
// injected by Supabase. No new secret.
//
// Deploy (Faraz, by hand - a git push never deploys a function), Windows PowerShell, after the copy of this file into the
// Silvis-linked workdir and its sha256 check - the whole order is edge-functions/README.md section 3, "Deploy record -
// Prompt 31 Part A" (the workdir on the line: a supabase line without it walks up to the Davenport-linked folder):
//   supabase functions deploy east-feed-refresh --project-ref bzhsroegtagqhutbnsrp --workdir "$env:USERPROFILE\projects\supa-silvis" --no-verify-jwt --use-api

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

// The other (Davenport) project, read-only: the URL and the anon key copied from east-feed.js EAST_PROJECT (the same
// constants calendar-sync and office-notifications carry). The anon key is PUBLIC BY DESIGN - it ships in that
// project's PWA. GET only, never a write.
const EAST_PROJECT_URL = "https://xqongyahdnkozqunpwmu.supabase.co";
const EAST_PROJECT_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhxb25neWFoZG5rb3pxdW5wd211Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Nzg2NDksImV4cCI6MjA5MTM1NDY0OX0.a2p_twcuDAfI_ju-oGzut_NCPNzKjBEbkhVsMGXYyww";

// Each read of the other project is capped (a hung endpoint must fail the run, never stall it until the wall clock);
// the pg_cron job gives the whole run 60 s (timeout_milliseconds), five reads of 8 s fit inside it.
const DAVENPORT_TIMEOUT_MS = 8000;
const SILVIS_TIMEOUT_MS = 10000;

// ---------------------------------------------------------------------------
// Inline helpers (no shared module between the Silvis functions)
// ---------------------------------------------------------------------------
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const cut = (s: unknown): string => String(s == null ? "" : s).slice(0, 200);

// ---------------------------------------------------------------------------
// The platform's token race (2026-10-26). Plain JavaScript between the
// markers: test/edge-functions.test.js extracts this block from all five
// functions, checks the copies are byte-identical, evaluates it with new
// Function and runs it. SUPABASE_SERVICE_ROLE_KEY is an sb_secret_ key here,
// which the gateway turns into a short-lived JWT on every call; on 10/26 about
// one call in a hundred came back 401 PGRST303 "JWT issued at future" while
// its twin, sent the same instant with the same key, passed - the weekly
// digest and three reminder runs failed on it. PostgREST refuses such a call
// before it runs anything, so the same call (a read or a write alike) goes
// again after 1 s, then 3 s. Anything else - another 401, any other status, a
// network error - comes back at once, as before (rest() still throws on every
// non-2xx, the last PGRST303 included).
// ---------------------------------------------------------------------------
// @restRetry-mirror-start
const REST_RETRY_DELAYS_MS = [1000, 3000];
function restSleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}
async function restFetchWithRetry(send, label, wait) {
  for (let attempt = 0; ; attempt++) {
    const res = await send();
    if (res.ok || res.status !== 401 || attempt >= REST_RETRY_DELAYS_MS.length) return res;
    const text = await res.text().catch(function () { return ""; });
    // its body is read: another 401 goes back as an unread copy (the caller's error line quotes it)
    if (String(text).indexOf("PGRST303") < 0) return new Response(text, { status: res.status, statusText: res.statusText, headers: res.headers });
    console.warn("[rest] " + label + ": HTTP 401 PGRST303 (attempt " + (attempt + 1) + " of " + (REST_RETRY_DELAYS_MS.length + 1) + ") - again in " + REST_RETRY_DELAYS_MS[attempt] + " ms");
    await wait(REST_RETRY_DELAYS_MS[attempt]);
  }
}
// @restRetry-mirror-end

// Service-role PostgREST call. A non-2xx throws - never a silent empty result.
async function rest(path: string, init: RequestInit = {}): Promise<any> {
  const res = await restFetchWithRetry(() => fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) || {}),
    },
    signal: AbortSignal.timeout(SILVIS_TIMEOUT_MS),
  }), path.split("?")[0], restSleep);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new HttpError(res.status, `${path.split("?")[0]} ${init.method || "GET"} failed: HTTP ${res.status} ${text.slice(0, 160)}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// GET {other project}/rest/v1/{pathAndQuery} - east-feed.js eastGetJson with a timeout: a non-2xx or a non-array body
// throws (a failed read never means "no East call").
async function davGetJson(pathAndQuery: string): Promise<any[]> {
  const res = await fetch(`${EAST_PROJECT_URL}/rest/v1/${pathAndQuery}`, {
    method: "GET",
    headers: { apikey: EAST_PROJECT_ANON_KEY, Authorization: `Bearer ${EAST_PROJECT_ANON_KEY}`, Accept: "application/json" },
    signal: AbortSignal.timeout(DAVENPORT_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new HttpError(res.status, `Davenport GET ${pathAndQuery.split("?")[0]} failed: HTTP ${res.status} ${body.slice(0, 120)}`);
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new HttpError(502, `Davenport GET ${pathAndQuery.split("?")[0]} returned a non-array body`);
  return rows;
}

// ---------------------------------------------------------------------------
// x-cron-secret compare (Prompt 16 B5). Plain JavaScript between the markers: test/edge-functions.test.js extracts this
// block from every cron function, checks the copies are identical, evaluates it with new Function and runs it.
// Constant time: both sides are SHA-256 hashed, the 32 bytes XOR-folded with no early exit. Fail closed: an unset /
// empty CRON_SECRET and a missing / empty header refuse before anything is hashed.
// ---------------------------------------------------------------------------
// @cronSecret-mirror-start
async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return new Uint8Array(digest);
}
function bytesEqualConstantTime(a, b) {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (i < a.length ? a[i] : 0) ^ (i < b.length ? b[i] : 0);
  return diff === 0;
}
async function cronSecretMatches(given, expected) {
  if (typeof expected !== "string" || expected.length === 0) return false;   // nothing configured: nobody gets in
  if (typeof given !== "string" || given.length === 0) return false;         // no header / an empty header
  const [g, e] = await Promise.all([sha256Bytes(given), sha256Bytes(expected)]);
  return bytesEqualConstantTime(g, e);
}
// @cronSecret-mirror-end

// ---------------------------------------------------------------------------
// The East feed refresh's pure pieces - plain JavaScript between the markers (Deno cannot load the app's classic
// east-feed.js). The first part is east-feed.js itself, function for function, with ONE difference on purpose: the
// date arithmetic is UTC (efParse / efFmt / efAddD / efMonday, the last day of a month) where east-feed.js uses the
// device's local time - both read and write plain YYYY-MM-DD strings, so the answers are the same in every zone.
// test/edge-functions.test.js pins that by BEHAVIOUR (critic A9), not by bytes: every ported function against
// east-feed.js over generated fixtures in child processes under six time zones (fetchEastWeeks request for request),
// and a local-time mutant that the zones west of UTC catch. Change east-feed.js and this block together.
// The second part is the server's own: the codes (the app's eastVacationPerson), the A7 guard, the two write plans,
// the warning days, Central today and the summary - each unit-tested there, the handler run against a fake Silvis
// and a fake Davenport.
// ---------------------------------------------------------------------------
// @eastRefresh-mirror-start
const EAST_AHEAD_DAYS = 1095;
const EAST_VACATIONS_HORIZON_DAYS = 365;
function efPad2(n) { return (n < 10 ? "0" : "") + n; }
function efFmt(d) { return d.getUTCFullYear() + "-" + efPad2(d.getUTCMonth() + 1) + "-" + efPad2(d.getUTCDate()); }
function efParse(s) { const p = String(s).split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
function efAddD(d, n) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n)); }
function efIsDateStr(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function efMonday(s) { const d = efParse(s); return efFmt(efAddD(d, -((d.getUTCDay() + 6) % 7))); }
// efIsMonday(s): a real 'YYYY-MM-DD' date that is a Monday - east-feed.js's, in UTC.
function efIsMonday(s) { return efIsDateStr(s) && efFmt(efParse(s)) === s && efParse(s).getUTCDay() === 1; }

// eastRefreshWindows(today) -> { main:{ from, to }, extra:{ from, to } } | null - east-feed.js's, in UTC.
function eastRefreshWindows(today) {
  if (!efIsDateStr(today) || efFmt(efParse(today)) !== today) return null;
  const mainFrom = efMonday(efFmt(efAddD(efParse(today), -28)));
  const mainTo = efFmt(efAddD(efParse(mainFrom), 210));
  const y = Number(today.slice(0, 4)) - 1, m = Number(today.slice(5, 7)), d = Number(today.slice(8, 10));
  const back = y + "-" + efPad2(m) + "-" + efPad2(Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate()));
  return { main: { from: mainFrom, to: mainTo }, extra: { from: efMonday(back), to: efMonday(efFmt(efAddD(efParse(today), EAST_AHEAD_DAYS))) } };
}

// eastExtraWeeks(mainWeeks, extraWeeks, win) -> { weeks, past, ahead, skipped } - east-feed.js's (the extra leg's
// selection: the 12 months back, and ahead only while contiguous with the main read's last week).
function eastExtraWeeks(mainWeeks, extraWeeks, win) {
  const none = { weeks: [], past: 0, ahead: 0, skipped: 0 };
  if (!win || !win.main || !win.extra || !efIsDateStr(win.main.from) || !efIsDateStr(win.main.to) || !efIsDateStr(win.extra.from) || !efIsDateStr(win.extra.to)) return none;
  const ok = (w) => !!(w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w));
  const mainSet = new Set((mainWeeks || []).filter(ok).map(w => w.weekMonday));
  const lastMain = [...mainSet].sort().pop() || null;
  const seen = new Set(), past = [], later = [];
  (extraWeeks || []).forEach(w => {
    if (!ok(w) || mainSet.has(w.weekMonday) || seen.has(w.weekMonday)) return;
    seen.add(w.weekMonday);
    const m = w.weekMonday;
    if (m < win.extra.from || m > win.extra.to) return;
    if (m < win.main.from) past.push(w);
    else if (m > win.main.to) later.push(w);
  });
  const byMonday = (a, b) => a.weekMonday < b.weekMonday ? -1 : a.weekMonday > b.weekMonday ? 1 : 0;
  past.sort(byMonday); later.sort(byMonday);
  const ahead = [];
  if (lastMain) {
    let want = efFmt(efAddD(efParse(lastMain), 7));
    for (const w of later) { if (w.weekMonday !== want) break; ahead.push(w); want = efFmt(efAddD(efParse(want), 7)); }
  }
  return { weeks: past.concat(ahead), past: past.length, ahead: ahead.length, skipped: later.length - ahead.length };
}

function efIsForecastRow(w) { return !!(w && w.data && w.data.isForecast === true); }
function efValidRange(r) { return !!(r && efIsDateStr(r.start) && efIsDateStr(r.end) && r.start <= r.end); }

// eastMergeRanges(ranges) -> [{ start, end }] sorted; overlapping AND touching (end + 1 day == next start) ranges merged.
function eastMergeRanges(ranges) {
  const rs = (ranges || []).filter(efValidRange).map(r => ({ start: r.start, end: r.end }))
    .sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : 0);
  const out = [];
  rs.forEach(r => {
    const last = out[out.length - 1];
    if (last && r.start <= efFmt(efAddD(efParse(last.end), 1))) { if (r.end > last.end) last.end = r.end; }
    else out.push({ start: r.start, end: r.end });
  });
  return out;
}

// vacationsFromTimeOff(rows, idByCode) -> { CODE: [{ start, end }] } - kind 'vacation' rows of the resolved ids, merged.
function vacationsFromTimeOff(rows, idByCode) {
  const out = {}, codeOfId = {};
  Object.keys(idByCode || {}).forEach(c => {
    const code = String(c).toUpperCase();
    if (!idByCode[c]) return;
    codeOfId[idByCode[c]] = code;
    out[code] = [];
  });
  (rows || []).forEach(r => {
    if (!r || r.kind !== "vacation") return;
    const code = codeOfId[r.person_id];
    if (!code) return;
    out[code].push({ start: String(r.start_date || "").slice(0, 10), end: String(r.end_date || "").slice(0, 10) });
  });
  Object.keys(out).forEach(c => { out[c] = eastMergeRanges(out[c]); });
  return out;
}

// attachVacationsToWeeks(weeks, vacationsByCode) -> new weeks array (data.vacations per published week; a range that
// touches no cached week rides on the latest cached week before it, or the first).
function attachVacationsToWeeks(weeks, vacationsByCode) {
  const ws = weeks || [];
  if (!vacationsByCode || typeof vacationsByCode !== "object") return ws.slice();
  const carriers = ws.filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w)).map(w => w.weekMonday).sort();
  const per = {};
  carriers.forEach(m => { per[m] = []; });
  if (carriers.length) {
    Object.keys(vacationsByCode).forEach(c => {
      const code = String(c).toUpperCase();
      eastMergeRanges(vacationsByCode[c]).forEach(r => {
        const touched = carriers.filter(m => r.start <= efFmt(efAddD(efParse(m), 6)) && r.end >= m);
        if (touched.length) { touched.forEach(m => per[m].push({ code, start: r.start, end: r.end })); return; }
        let host = null;
        carriers.forEach(m => { if (m <= r.start) host = m; });
        per[host || carriers[0]].push({ code, start: r.start, end: r.end });
      });
    });
  }
  const order = (a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
  return ws.map(w => {
    if (!w || !efIsDateStr(w.weekMonday) || efIsForecastRow(w)) return w;
    const list = (per[w.weekMonday] || []).slice().sort(order).map(e => ({ code: e.code, start: e.start, end: e.end }));
    return Object.assign({}, w, { data: Object.assign({}, w.data || {}, { vacations: list }) });
  });
}

// keepCachedVacations(weeks, prevRows) -> new weeks array (the failure path: a fetched week without a vacations key
// inherits its cached row's list; a fetched list, even an empty one, is never overwritten).
function keepCachedVacations(weeks, prevRows) {
  const prev = {};
  (prevRows || []).forEach(r => {
    const m = r && (r.week_monday || r.weekMonday);
    if (efIsDateStr(m) && r.data && Array.isArray(r.data.vacations)) prev[m] = r.data.vacations;
  });
  return (weeks || []).map(w => {
    if (!w || !efIsDateStr(w.weekMonday) || (w.data && w.data.vacations !== undefined) || !prev[w.weekMonday]) return w;
    return Object.assign({}, w, { data: Object.assign({}, w.data || {}, { vacations: prev[w.weekMonday].map(v => Object.assign({}, v)) }) });
  });
}

// planVacationCache(cachedRows, fetchedWeeks, vacationsByCode, opts) -> { weeks, rewritten, carriers } - the write
// plan over the WHOLE cache (review E1 finding 1, 9/23), east-feed.js's.
function planVacationCache(cachedRows, fetchedWeeks, vacationsByCode, opts) {
  const o = opts || {};
  const fresh = (fetchedWeeks || []).slice();
  if (!vacationsByCode || typeof vacationsByCode !== "object") return { weeks: fresh, rewritten: [], carriers: 0 };
  const freshBy = {};
  fresh.forEach(w => { if (w && efIsDateStr(w.weekMonday)) freshBy[w.weekMonday] = true; });
  const cached = [];
  (cachedRows || []).forEach(r => {
    const m = r && (r.week_monday || r.weekMonday);
    if (!efIsDateStr(m) || efIsForecastRow(r) || freshBy[m]) return;
    cached.push({ weekMonday: m, data: r.data || {}, fetchedAt: r.fetched_at || r.fetchedAt || null });
  });
  const attached = attachVacationsToWeeks(fresh.concat(cached), vacationsByCode);
  const carriers = attached.filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w)).length;
  const order = (a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
  const norm = list => (Array.isArray(list) ? list : []).filter(v => v && efIsDateStr(v.start) && efIsDateStr(v.end))
    .map(v => ({ code: String(v.code || "").toUpperCase(), start: v.start, end: v.end })).sort(order);
  const weeks = attached.slice(0, fresh.length);
  const rewritten = [];
  attached.slice(fresh.length).forEach((w, i) => {
    const prev = norm(cached[i].data.vacations);
    const unseen = efIsDateStr(o.from) ? prev.filter(v => v.end < o.from) : [];
    const next = norm(unseen.concat(w.data.vacations || []));
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    rewritten.push({ weekMonday: w.weekMonday, data: Object.assign({}, w.data, { vacations: next }), fetchedAt: cached[i].fetchedAt });
  });
  return { weeks, rewritten, carriers };
}

// eastVacations(rows, code) -> [{ start, end }] merged across every cached week for one code (case-insensitive).
function eastVacations(rows, code) {
  const want = String(code || "").toUpperCase();
  if (!want) return [];
  const all = [];
  (rows || []).forEach(r => {
    if (!r || !r.data || efIsForecastRow(r) || !Array.isArray(r.data.vacations)) return;
    r.data.vacations.forEach(v => { if (v && String(v.code || "").toUpperCase() === want) all.push({ start: v.start, end: v.end }); });
  });
  return eastMergeRanges(all);
}

// toEastFeedRows(weeks) -> [{ week_monday, data }] (forecast rows dropped). coverageOf(weeks) -> { from, to, mondays } |
// null - mondays: the published Mondays, sorted, once each (A9, v4: a week is published only when its own Monday is there;
// from..to are the bounds). coverageGaps(coverage) -> the Mondays between the first and the last published one that are not.
function toEastFeedRows(weeks) {
  return (weeks || [])
    .filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w))
    .map(w => ({ week_monday: w.weekMonday, data: w.data || {} }));
}
function coverageOf(weeks) {
  const ms = (weeks || []).filter(w => w && efIsDateStr(w.weekMonday) && !efIsForecastRow(w)).map(w => w.weekMonday).sort();
  if (!ms.length) return null;
  return { from: ms[0], to: efFmt(efAddD(efParse(ms[ms.length - 1]), 6)), mondays: ms.filter((m, i) => i === 0 || m !== ms[i - 1]) };
}
function coverageGaps(coverage) {
  if (!coverage || !Array.isArray(coverage.mondays) || !efIsDateStr(coverage.from)) return [];
  const set = new Set(coverage.mondays), out = [], last = coverage.mondays[coverage.mondays.length - 1];
  if (!efIsDateStr(last) || efMonday(coverage.from) !== coverage.from) return [];
  for (let d = coverage.from, k = 0; d < last && k < 520; d = efFmt(efAddD(efParse(d), 7)), k++) if (!set.has(d)) out.push(d);
  return out;
}

// eastResolveFakId(roster, code) -> the Davenport id of a roster CODE (by code, never a hard-coded id), or null.
function eastResolveFakId(roster, code) {
  const want = String(code || "").toUpperCase();
  if (!want) return null;
  const hit = (roster || []).find(s => s && typeof s.name === "string" && s.name.toUpperCase() === want);
  return hit ? hit.id : null;
}

// ---- the East week lists (Prompt 34, Faraz 11/11) - east-feed.js's, function for function ----
// The roster blob holds two lists of Mondays: backupMondays (-> isBackup: Fierce East PRIMARY -> Silvis backup; eastPrimary
// here) and fierceBackup (-> isFierceBackup: Fierce East BACKUP -> Silvis primary; eastBackup here).

// eastListsFromBlob(blob) -> { eastPrimary | null, eastBackup | null, problems: [{ list, why }], dropped: [{ list, value }] }
// - valid Mondays only, each once, sorted; a key that is absent / null is 'missing', one that is no array 'not-array' (its
// list null - unknown, never empty); a dropped entry is named with at most 24 characters of text.
function eastListsFromBlob(blob) {
  const b = blob && typeof blob === "object" ? blob : {};
  const out = { eastPrimary: null, eastBackup: null, problems: [], dropped: [] };
  [["eastPrimary", "backupMondays"], ["eastBackup", "fierceBackup"]].forEach(pair => {
    const raw = b[pair[1]];
    if (raw === undefined || raw === null) { out.problems.push({ list: pair[1], why: "missing" }); return; }
    if (!Array.isArray(raw)) { out.problems.push({ list: pair[1], why: "not-array" }); return; }
    const seen = {}, keep = [];
    raw.forEach(v => {
      if (efIsMonday(v)) { if (!seen[v]) { seen[v] = true; keep.push(v); } return; }
      let text;
      try { text = typeof v === "string" ? v : JSON.stringify(v); } catch (e) { text = undefined; }
      out.dropped.push({ list: pair[1], value: String(text === undefined ? v : text).slice(0, 24) });
    });
    out[pair[0]] = keep.sort();
  });
  return out;
}

// eastCachedLists(rows) -> { eastPrimary, eastBackup, readAt, dropped } | null - the data.eastLists with the newest readAt
// among the published rows (a forecast row's copy and a malformed one never count); null = the cache holds no lists.
function eastCachedLists(rows) {
  let best = null;
  (rows || []).forEach(r => {
    if (!r || !r.data || efIsForecastRow(r)) return;
    const c = r.data.eastLists;
    if (!c || typeof c !== "object" || !Array.isArray(c.eastPrimary) || !Array.isArray(c.eastBackup) || typeof c.readAt !== "string" || !c.readAt) return;
    if (!best || c.readAt > best.readAt) best = c;
  });
  if (!best) return null;
  return { eastPrimary: best.eastPrimary.filter(efIsMonday).sort(), eastBackup: best.eastBackup.filter(efIsMonday).sort(), readAt: best.readAt, dropped: typeof best.dropped === "number" ? best.dropped : 0 };
}

// eastListsGuard(read, cached, weeks, today, now) -> { ok, problems } - NOT trusted (both cached lists are kept): a key that
// did not come back as an array ('missing' / 'not-array'); a list with no valid Monday ('empty-while-cached') or without a
// cached Monday of this week or later that the other project has not published ('lost-week') - unless that list still holds
// every week published with its flag, and there is at least one; a list with no valid Monday while a published week carries
// its flag ('empty-while-published' - whatever the cache holds, a cache with no copy included: an empty list is taken only
// when nothing speaks against it). A lost week that IS published is no loss; with no cache nothing can be lost, and a first
// read that names weeks is taken. weeks: the weeks just fetched, then the cached rows (a Monday once, the first; forecast rows never).
// VOUCHED (the 11/11 review): the published weeks that test counts are the ones this run can vouch for - a week just fetched
// (no fetched_at) or a cached row some refresh re-read within EAST_LISTS_VOUCH_HOURS before `now` (the run's time; absent =
// every row counts). A cached row nobody re-reads any more keeps whatever flag it had: it neither blocks nor vouches.
const EAST_LISTS_VOUCH_HOURS = 84;   // this function re-reads both windows daily: two missed runs are tolerated (72 h sat exactly on the third run)
function eastListsGuard(read, cached, weeks, today, now) {
  const LISTS = [["eastPrimary", "backupMondays", "isBackup"], ["eastBackup", "fierceBackup", "isFierceBackup"]];
  if (!read || typeof read !== "object") return { ok: false, problems: LISTS.map(L => ({ list: L[1], why: "missing" })) };
  const problems = (Array.isArray(read.problems) ? read.problems : []).filter(p => p && p.list && p.why).map(p => ({ list: p.list, why: p.why }));
  LISTS.forEach(L => { if (!Array.isArray(read[L[0]]) && !problems.some(p => p.list === L[1])) problems.push({ list: L[1], why: "missing" }); });
  if (problems.length) return { ok: false, problems };
  const thisMonday = efIsDateStr(today) && efFmt(efParse(today)) === today ? efMonday(today) : null;
  const nowMs = typeof now === "string" ? Date.parse(now) : NaN;
  const pub = {}, vouched = {};
  (weeks || []).forEach(w => {
    const m = w && (w.weekMonday || w.week_monday);
    if (!efIsDateStr(m) || efIsForecastRow(w) || pub[m]) return;
    pub[m] = w.data || {};
    const f = w.fetched_at !== undefined ? w.fetched_at : w.fetchedAt;
    vouched[m] = isNaN(nowMs) || f === undefined || (typeof f === "string" && nowMs - Date.parse(f) <= EAST_LISTS_VOUCH_HOURS * 3600000);
  });
  LISTS.forEach(L => {
    const fresh = read[L[0]], had = cached && Array.isArray(cached[L[0]]) ? cached[L[0]] : [];
    const lost = had.filter(m => efIsDateStr(m) && (!thisMonday || m >= thisMonday) && fresh.indexOf(m) < 0 && !pub[m]).sort();
    const flagged = Object.keys(pub).filter(m => vouched[m] && pub[m][L[2]] === true).sort();
    const unmatched = flagged.filter(m => fresh.indexOf(m) < 0);
    if (!lost.length) {
      // nothing cached is lost - but an EMPTY list is not taken while a vouched published week carries its flag
      if (!fresh.length && flagged.length) problems.push({ list: L[1], why: "empty-while-published", weeks: [], unmatched: unmatched, published: flagged.length });
      return;
    }
    if (flagged.length && !unmatched.length) return;   // clearly healthy: the list still holds every week published with its flag
    problems.push({ list: L[1], why: fresh.length ? "lost-week" : "empty-while-cached", weeks: lost, unmatched: unmatched, published: flagged.length });
  });
  return { ok: problems.length === 0, problems };
}
function eastListsGuardText(p) {
  const tail = " - the cached lists are kept";
  if (!p) return "the East week lists were not trusted" + tail;
  const some = (list) => (list || []).slice(0, 3).join(", ") + ((list || []).length > 3 ? " (+" + ((list || []).length - 3) + ")" : "");
  if (p.why === "missing") return ("Davenport's " + p.list + " list did not come back" + tail + " (never read as no weeks)").slice(0, 200);
  if (p.why === "not-array") return ("Davenport's " + p.list + " is not a list" + tail + " (never read as no weeks)").slice(0, 200);
  if (p.why === "empty-while-published") return ("Davenport's " + p.list + " came back empty although " + p.published + " published week(s) carry its flag (" + some(p.unmatched) + ")" + tail).slice(0, 200);
  const why = (p.unmatched || []).length ? "it also lacks the published " + some(p.unmatched) : "no published week to check it against";
  return ("Davenport's " + p.list + (p.why === "empty-while-cached" ? " came back empty; the cache holds " : " lost ") + some(p.weeks) + "; " + why + tail).slice(0, 200);
}

// eastListsPlan(feed, cachedRows, today, from) -> { trusted, lists, guard, dropped } - trusted: the fresh lists from `from`
// (the window's first Monday) on, readAt = this run's time, dropped = the count; else the newest cached copy as it is (its
// own readAt), or null when the cache holds none (then no key is written). The guard's `now` is feed.fetchedAt.
function eastListsPlan(feed, cachedRows, today, from) {
  const f = feed || {};
  const read = f.lists && typeof f.lists === "object" ? f.lists : null;
  const cached = eastCachedLists(cachedRows);
  const guard = eastListsGuard(read, cached, (f.weeks || []).concat(cachedRows || []), today, f.fetchedAt);
  const dropped = read && Array.isArray(read.dropped) ? read.dropped.slice() : [];
  if (!guard.ok) return { trusted: false, lists: cached, guard: guard.problems, dropped };
  const keep = (list) => list.filter(m => !efIsDateStr(from) || m >= from);
  return { trusted: true, lists: { eastPrimary: keep(read.eastPrimary), eastBackup: keep(read.eastBackup), readAt: f.fetchedAt || null, dropped: dropped.length }, guard: [], dropped };
}

// eastAttachLists(weeks, lists) -> new weeks array: every published week carries its own copy in data.eastLists; lists
// null -> the rows as they are, no key. Forecast rows never carry one.
function eastAttachLists(weeks, lists) {
  const ws = weeks || [];
  if (!lists || typeof lists !== "object" || !Array.isArray(lists.eastPrimary) || !Array.isArray(lists.eastBackup)) return ws.slice();
  return ws.map(w => {
    if (!w || !efIsDateStr(w.weekMonday) || efIsForecastRow(w)) return w;
    const copy = { eastPrimary: lists.eastPrimary.slice(), eastBackup: lists.eastBackup.slice(), readAt: lists.readAt || null, dropped: typeof lists.dropped === "number" ? lists.dropped : 0 };
    return Object.assign({}, w, { data: Object.assign({}, w.data || {}, { eastLists: copy }) });
  });
}

// eastFetchWeeks(fromMonday, toMonday, opts, getJson) - east-feed.js fetchEastWeeks with the GET injected (the handler
// passes davGetJson): the weeks, the roster blob, then the vacation rows of the codes - the same three requests. The
// result's lists (Prompt 34) come from the roster blob it reads anyway.
function eastFetchWeeks(fromMonday, toMonday, opts, getJson) {
  return (async () => {
    if (!efIsDateStr(fromMonday) || !efIsDateStr(toMonday)) throw new Error("east-feed: fetchEastWeeks needs YYYY-MM-DD Mondays");
    const o = Object.assign({ codes: [], vacationCodes: [], vacationsTo: null }, opts || {});
    const q = "schedule_weeks?select=week_monday,data&week_monday=gte." + fromMonday + "&week_monday=lte." + toMonday + "&order=week_monday.asc";
    const rows = await getJson(q);
    const blobRows = await getJson("call_schedule_data?id=eq.main&select=data");
    if (!blobRows.length || !blobRows[0] || !blobRows[0].data) throw new Error("east-feed: Davenport call_schedule_data main row missing (roster unavailable)");
    let blob = blobRows[0].data;
    if (typeof blob === "string") { try { blob = JSON.parse(blob); } catch (e) { throw new Error("east-feed: Davenport blob is not JSON"); } }
    const roster = Array.isArray(blob.surgeons) ? blob.surgeons.map(s => ({ id: s.id, name: s.name })) : [];
    const upper = (list) => (Array.isArray(list) ? list : []).map(c => String(c || "").toUpperCase()).filter(Boolean);
    const wantCodes = upper(o.codes), codes = upper(o.vacationCodes);
    const idsByCode = {}, codesUnresolved = [];
    wantCodes.concat(codes).forEach(c => {
      if (idsByCode[c] || codesUnresolved.indexOf(c) >= 0) return;
      const id = eastResolveFakId(roster, c);
      if (id) idsByCode[c] = id; else codesUnresolved.push(c);
    });
    const firstCode = wantCodes[0] || codes[0] || null;
    const fakId = firstCode ? (idsByCode[firstCode] || null) : null;
    const weeks = rows
      .filter(r => r && efIsDateStr(r.week_monday))
      .map(r => ({ weekMonday: r.week_monday, data: (typeof r.data === "string" ? JSON.parse(r.data) : r.data) || {} }))
      .sort((a, b) => a.weekMonday < b.weekMonday ? -1 : a.weekMonday > b.weekMonday ? 1 : 0);
    const vacationIdsByCode = {}, vacationCodesUnresolved = [];
    codes.forEach(c => { if (idsByCode[c]) vacationIdsByCode[c] = idsByCode[c]; else if (vacationCodesUnresolved.indexOf(c) < 0) vacationCodesUnresolved.push(c); });
    const ids = Object.keys(vacationIdsByCode).map(c => vacationIdsByCode[c]);
    let vacations = null, vacationsError = null;
    const windowEnd = efFmt(efAddD(efParse(toMonday), 6));
    const vacationsTo = (efIsDateStr(o.vacationsTo) && o.vacationsTo >= windowEnd) ? o.vacationsTo : efFmt(efAddD(efParse(windowEnd), EAST_VACATIONS_HORIZON_DAYS));
    if (ids.length) {
      const tq = "time_off?select=person_id,kind,start_date,end_date&kind=eq.vacation&person_id=in.(" + ids.join(",") + ")&end_date=gte." + fromMonday + "&start_date=lte." + vacationsTo + "&order=start_date.asc";
      try { vacations = vacationsFromTimeOff(await getJson(tq), vacationIdsByCode); }
      catch (e) { vacationsError = (e && e.message) ? e.message : String(e); }
    }
    return { weeks, roster, fakId, idsByCode, codesUnresolved, fetchedAt: new Date().toISOString(), vacations, vacationsError, vacationsTo, vacationIdsByCode, vacationCodesUnresolved, lists: eastListsFromBlob(blob) };
  })();
}

// ---- the server's own pieces ----

// eastFeedPerson(s, ef): the app's eastVacationPerson - the East feature is on and blocks a role, the roster entry has
// a code and is not an outside surgeon. eastVacationCodes(roster, surgeonRules): the in-app refresh's vacationCodes
// (every roster entry, in roster order, the code upper-cased).
function eastFeedPerson(s, ef) {
  return !!(s && ef && ef.enabled && (ef.eastBlocksPrimary || ef.eastBlocksBackup) && s.code && s.type !== "external");
}
function eastVacationCodes(roster, surgeonRules) {
  return (Array.isArray(roster) ? roster : []).filter(s => {
    const ef = surgeonRules && s && surgeonRules[s.id] && surgeonRules[s.id].eastFeed;
    return eastFeedPerson(s, ef);
  }).map(s => String(s.code).toUpperCase());
}

// eastVacationReadGuard(feed, cachedRows, codes, from) -> { ok, problems } - critic A7. The vacation leg of a run is
// trusted only when: the time_off read did not fail ('read-failed'); every code resolved in the other roster
// ('unresolved'); a list came back for every code ('missing'); and no code answered 0 ranges while the cache holds
// ranges of it inside the read's window [from, feed.vacationsTo] ('empty-while-cached' - a blocked read answers
// 200 + []). A cached range outside that window does not count (the read could not see it). No codes -> ok.
function eastVacationReadGuard(feed, cachedRows, codes, from) {
  const problems = [];
  const asked = [];
  (codes || []).forEach(c => { const u = String(c || "").toUpperCase(); if (u && asked.indexOf(u) < 0) asked.push(u); });
  if (!asked.length) return { ok: true, problems };
  const f = feed || {};
  if (f.vacationsError) return { ok: false, problems: [{ code: null, why: "read-failed", detail: String(f.vacationsError).slice(0, 120) }] };
  const unresolved = (f.vacationCodesUnresolved || []).map(c => String(c || "").toUpperCase());
  asked.forEach(code => {
    if (unresolved.indexOf(code) >= 0) { problems.push({ code, why: "unresolved" }); return; }
    const list = f.vacations && Object.prototype.hasOwnProperty.call(f.vacations, code) ? f.vacations[code] : null;
    if (!Array.isArray(list)) { problems.push({ code, why: "missing" }); return; }
    if (list.length) return;
    const to = efIsDateStr(f.vacationsTo) ? f.vacationsTo : null;
    const cached = eastVacations(cachedRows, code).filter(r => (!efIsDateStr(from) || r.end >= from) && (!to || r.start <= to)).length;
    if (cached) problems.push({ code, why: "empty-while-cached", cached });
  });
  return { ok: problems.length === 0, problems };
}
function eastGuardText(p) {
  const tail = " - the cached East vacations are kept and no review is reset";
  if (!p) return "the East vacation read is not trusted" + tail;
  if (p.why === "read-failed") return ("East time_off read FAILED" + tail + ": " + (p.detail || "")).slice(0, 200);
  if (p.why === "unresolved") return (p.code + " is not in the Davenport roster" + tail).slice(0, 200);
  if (p.why === "missing") return ("no vacation list came back for " + p.code + tail).slice(0, 200);
  return ("Davenport answered no vacation for " + p.code + " while the cache holds " + p.cached + " range(s) in the read's window" + tail + " (a blocked read answers the same way)").slice(0, 200);
}

// eastMainPlan(feed, cachedRows, codes, win, today) - the in-app refresh's main write plan, behind the guard: trusted ->
// planVacationCache over the whole cache, else the failure path (keepCachedVacations). rows = the weeks fetched (the
// run's fetchedAt) + the rewritten older rows (their own fetchedAt) - one merge-duplicates upsert. Prompt 34: the weeks
// fetched also carry the East week lists (eastListsPlan behind its own guard over the same cache; today = the Central
// date) - the trusted read, or the cached copy kept as it is.
function eastMainPlan(feed, cachedRows, codes, win, today) {
  const guard = eastVacationReadGuard(feed, cachedRows, codes, win.main.from);
  const trusted = guard.ok && !!feed.vacations;
  const plan = trusted ? planVacationCache(cachedRows, feed.weeks, feed.vacations, { from: win.main.from })
    : { weeks: keepCachedVacations(feed.weeks, cachedRows), rewritten: [], carriers: 0 };
  const lists = eastListsPlan(feed, cachedRows, today, win.main.from);
  const weekRows = toEastFeedRows(eastAttachLists(plan.weeks, lists.lists)).map(r => Object.assign({}, r, { fetched_at: feed.fetchedAt }));
  const rewrittenRows = plan.rewritten.map(w => ({ week_monday: w.weekMonday, data: w.data, fetched_at: w.fetchedAt || feed.fetchedAt }));
  const ranges = feed.vacations ? Object.keys(feed.vacations).reduce((acc, c) => acc + feed.vacations[c].length, 0) : null;
  return { guard, trusted, carriers: plan.carriers, weekRows, rewrittenRows, rows: weekRows.concat(rewrittenRows), coverage: coverageOf(feed.weeks), ranges, lists };
}

// eastExtraPlan(feed, more, win, cacheRows, lists) - the in-app extra leg: the weeks eastExtraWeeks keeps, each keeping the
// vacation list its cached row carries (cacheRows = the cache as re-read after the main upsert), the extra read's
// fetchedAt. The 11/11 review: these weeks carry the main plan's East week lists too (lists - the trusted read or the
// cached copy kept; null = none) - a week that has slid out of the main window is rewritten HERE, and a run whose main
// read is empty would otherwise strip the copy from every week that held it.
function eastExtraPlan(feed, more, win, cacheRows, lists) {
  const sel = eastExtraWeeks(feed.weeks, more.weeks, win);
  const rows = toEastFeedRows(eastAttachLists(keepCachedVacations(sel.weeks, cacheRows), lists)).map(r => Object.assign({}, r, { fetched_at: more.fetchedAt }));
  return { rows, past: sel.past, ahead: sel.ahead, skipped: sel.skipped };
}

// eastCacheAfter(cachedRows, upsertRows) -> the cache after a merge-duplicates upsert on week_monday, sorted.
function eastCacheAfter(cachedRows, upsertRows) {
  const by = {};
  (cachedRows || []).forEach(r => { const m = r && (r.week_monday || r.weekMonday); if (efIsDateStr(m)) by[m] = { week_monday: m, data: r.data || {}, fetched_at: r.fetched_at || r.fetchedAt || null }; });
  (upsertRows || []).forEach(r => { if (r && efIsDateStr(r.week_monday)) by[r.week_monday] = { week_monday: r.week_monday, data: r.data || {}, fetched_at: r.fetched_at || null }; });
  return Object.keys(by).sort().map(m => by[m]);
}

// eastRangeRows(cacheRows, roster, surgeonRules) -> [{ person_id, start_date, end_date }]: every merged range of every
// East person (no review state) - the dry run's planned picture, shaped like silvis_derived_vacations' rows.
function eastRangeRows(cacheRows, roster, surgeonRules) {
  const out = [];
  (Array.isArray(roster) ? roster : []).forEach(s => {
    const ef = surgeonRules && s && surgeonRules[s.id] && surgeonRules[s.id].eastFeed;
    if (!eastFeedPerson(s, ef)) return;
    eastVacations(cacheRows, s.code).forEach(r => out.push({ person_id: String(s.id), start_date: r.start, end_date: r.end }));
  });
  return out;
}

// eastNewRanges(derivedRows, beforeRows, roster, today) -> [{ person_id, start, end }]: the derived rows (away /
// unreviewed) that are not exactly a merged range the cache held for that person's code BEFORE the run, ending today
// or later; sorted by start, then person.
function eastNewRanges(derivedRows, beforeRows, roster, today) {
  const codeOf = {};
  (Array.isArray(roster) ? roster : []).forEach(s => { if (s && s.id && s.code) codeOf[String(s.id)] = String(s.code).toUpperCase(); });
  const out = [], seen = {};
  (derivedRows || []).forEach(r => {
    const pid = r && r.person_id ? String(r.person_id) : "";
    const s = String((r && r.start_date) || "").slice(0, 10), e = String((r && r.end_date) || "").slice(0, 10);
    if (!pid || !efIsDateStr(s) || !efIsDateStr(e) || s > e || (efIsDateStr(today) && e < today)) return;
    const before = codeOf[pid] ? eastVacations(beforeRows, codeOf[pid]) : [];
    if (before.some(b => b.start === s && b.end === e)) return;
    const k = pid + "|" + s + "|" + e;
    if (seen[k]) return;
    seen[k] = true;
    out.push({ person_id: pid, start: s, end: e });
  });
  return out.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.person_id < b.person_id ? -1 : a.person_id > b.person_id ? 1 : 0);
}

// eastShortDays(shortRows, newRanges) -> [day]: the days silvis_vacation_short_days lists that lie inside a new range
// whose person is off that day through a derived row only (the East range is what puts the day under the minimum).
function eastShortDays(shortRows, newRanges) {
  const out = {};
  (shortRows || []).forEach(r => {
    const d = String((r && r.day) || "").slice(0, 10);
    const ids = Array.isArray(r && r.derived_only_ids) ? r.derived_only_ids.map(String) : [];
    if (!efIsDateStr(d)) return;
    if ((newRanges || []).some(n => n && d >= n.start && d <= n.end && ids.indexOf(n.person_id) >= 0)) out[d] = true;
  });
  return Object.keys(out).sort();
}

// eastTrailingRoles(groupRules): the roles whose day before a vacation is its trailing edge - rules.js buildContext's
// reading (groupRules.dayBeforeRules.trailingEdgeRoles, default ["primary"]; since 11/11 a value that is no list reads
// as the default too - before, a string was searched as text; anything else without an indexOf already read as the
// default through eastHeldDays' own guard).
function eastTrailingRoles(groupRules) {
  const dayBefore = (groupRules && groupRules.dayBeforeRules) || {};
  return Array.isArray(dayBefore.trailingEdgeRoles) ? dayBefore.trailingEdgeRoles : ["primary"];
}
// eastHeldSpan(newRanges) -> { from, to } | null: the published days to read (the day before the first start .. the
// last end).
function eastHeldSpan(newRanges) {
  const ok = (newRanges || []).filter(n => n && efIsDateStr(n.start) && efIsDateStr(n.end) && n.start <= n.end);
  if (!ok.length) return null;
  const from = ok.map(n => n.start).sort()[0], to = ok.map(n => n.end).sort().pop();
  return { from: efFmt(efAddD(efParse(from), -1)), to };
}
// eastHeldDays(newRanges, scheduleRows, trailingRoles, today) -> [day]: the published days the person holds (primary or
// backup) inside a new range, plus the day before it when he holds a trailing-edge role then; from today on.
function eastHeldDays(newRanges, scheduleRows, trailingRoles, today) {
  const roles = trailingRoles && typeof trailingRoles.indexOf === "function" ? trailingRoles : ["primary"];
  const byDay = {};
  (scheduleRows || []).forEach(r => { const d = String((r && r.day) || "").slice(0, 10); if (efIsDateStr(d)) byDay[d] = r; });
  const out = {};
  (newRanges || []).forEach(n => {
    if (!n || !efIsDateStr(n.start) || !efIsDateStr(n.end) || n.start > n.end) return;
    for (let d = n.start; d <= n.end; d = efFmt(efAddD(efParse(d), 1))) {
      const r = byDay[d];
      if (r && (r.primary_id === n.person_id || r.backup_id === n.person_id)) out[d] = true;
    }
    const before = efFmt(efAddD(efParse(n.start), -1)), rb = byDay[before];
    if (rb && ((roles.indexOf("primary") >= 0 && rb.primary_id === n.person_id) || (roles.indexOf("backup") >= 0 && rb.backup_id === n.person_id))) out[before] = true;
  });
  return Object.keys(out).filter(d => !efIsDateStr(today) || d >= today).sort();
}

// centralYmd(date) -> 'YYYY-MM-DD' in America/Chicago (helpers.js todayCentral's reading, DST-aware).
function centralYmd(date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (t) => { const p = parts.find(x => x.type === t); return p ? p.value : ""; };
  return get("year") + "-" + get("month") + "-" + get("day");
}

// eastRefreshResult(today, win, dryRun) -> the run's answer (and, without dryRun / audit, its audit detail) before
// anything is read. dryRun is the first key: the post-deploy proof reads the answer's first 400 characters.
function eastRefreshResult(today, win, dryRun) {
  return {
    dryRun: !!dryRun, ok: false, error: null, errors: [], failed: false, source: "cron", today,
    from: win ? win.main.from : null, to: win ? win.main.to : null,
    weeks: null, coverage: null, missingMondays: [], forecastRowsDeleted: null, forecastDeleteError: null,
    vacations: { codes: [], ranges: null, to: null, rewrittenWeeks: 0, unresolved: [], error: null, trusted: false, guard: [] },
    reviewResets: [], reviewResetError: null, reviewResetSkipped: null,
    extra: { from: win ? win.extra.from : null, to: win ? win.extra.to : null, weeks: 0, past: 0, ahead: 0, skipped: 0, error: null },
    newRanges: [], shortDays: [], heldDays: [], warningsError: null, fetchedAt: null,
    lists: { trusted: false, eastPrimary: null, eastBackup: null, readAt: null, written: false, dropped: [], guard: [] },
  };
}
// eastRefreshSummary(r) -> the audit row's one-line summary (the scheduler reads it in Setup).
function eastRefreshSummary(r) {
  const head = r.dryRun ? "Server refresh of the East feed, DRY RUN (nothing written)" : "Server refresh of the East feed (cron)";
  if (r.failed) return (head + " FAILED - nothing was written to the cache: " + (r.error || "unknown error")).slice(0, 400);
  const bits = [(r.weeks == null ? 0 : r.weeks) + " published week(s) between " + r.from + " and " + r.to];
  const pruned = r.coverage && Array.isArray(r.coverage.mondays) ? r.coverage.mondays.filter(m => efMonday(m) === m).length : 0;
  bits.push((!pruned ? "forecast prune skipped (no published weeks)"
    : r.dryRun ? "forecast rows of the " + pruned + " published week(s) to be deleted"
    : r.forecastRowsDeleted !== null ? r.forecastRowsDeleted + " forecast row(s) of the " + pruned + " published week(s) deleted"
    : r.forecastDeleteError ? "forecast prune FAILED" : "forecast prune not run")
    + ((r.missingMondays || []).length ? "; " + r.missingMondays.length + " week(s) between them not published (" + r.missingMondays.join(", ") + ") - their forecast kept" : ""));
  const v = r.vacations || {};
  bits.push(!(v.codes || []).length ? "no East vacation codes"
    : v.trusted ? (v.ranges == null ? 0 : v.ranges) + " East vacation range(s) for " + v.codes.join(", ") + " through " + v.to
    : "East vacations NOT trusted - cached ones kept");
  if (r.reviewResets.length || r.reviewResetError) bits.push(r.reviewResets.length + " East vacation review(s) reset" + (r.reviewResetError ? ", the reset FAILED" : ""));
  const x = r.extra || {};
  bits.push(x.error ? "Davenport weeks outside the window NOT cached" : x.weeks + " more published week(s) cached (" + x.from + ".." + x.to + (x.skipped ? "; " + x.skipped + " after a gap skipped" : "") + ")");
  if (r.newRanges.length) bits.push(r.newRanges.length + " new or changed East vacation range(s): " + r.shortDays.length + " day(s) under the vacation minimum, " + r.heldDays.length + " published day(s) held");
  const l = r.lists || {};
  bits.push(l.trusted ? "East week lists read: " + l.eastPrimary + " East-primary + " + l.eastBackup + " East-backup week(s)" + (l.written ? "" : " - NOT cached (no published week row to hold them)") + ((l.dropped || []).length ? ", " + (l.dropped.length >= 20 ? "20 or more entries" : l.dropped.length + " entr" + (l.dropped.length === 1 ? "y" : "ies")) + " dropped" : "")
    : "East week lists NOT trusted - cached lists kept" + (l.readAt ? "" : " (none cached)"));
  return (head + ": " + bits.join("; ") + (r.ok ? "" : "; NOT OK: " + (r.error || "see errors"))).slice(0, 600);
}
// @eastRefresh-mirror-end

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------
async function readBlob(): Promise<any> {
  const rows = await rest("call_schedule_data?select=data&id=eq.main");
  let data = Array.isArray(rows) && rows[0] ? rows[0].data : null;
  if (typeof data === "string") data = JSON.parse(data);
  if (!data || !Array.isArray(data.roster) || !data.roster.length) throw new HttpError(502, "the blob (call_schedule_data main) has no roster");
  return data;
}

async function readCache(): Promise<any[]> {
  const rows = await rest("east_feed?select=week_monday,data,fetched_at&order=week_monday.asc");
  if (!Array.isArray(rows)) throw new HttpError(502, "the east_feed read returned a non-array body");
  return rows;
}

async function upsertFeed(rows: any[]): Promise<void> {
  await rest("east_feed", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
}

async function writeAudit(r: any): Promise<string> {
  const detail: Record<string, unknown> = { summary: r.summary };
  for (const k of Object.keys(r)) if (k !== "dryRun" && k !== "audit" && k !== "summary") detail[k] = r[k];
  try {
    await rest("audit_log", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ actor_id: "cron", actor_name: "east-feed-refresh (cron)", action: "east.refresh", detail }),
    });
    return "inserted";
  } catch (e) {
    console.error(`[east-feed-refresh] audit_log insert failed: ${errText(e)}`);
    return "failed: " + cut(errText(e));
  }
}

function finish(r: any): void {
  r.ok = r.errors.length === 0;
  r.error = r.errors.length ? cut(r.errors.join("; ")) : null;
  r.summary = eastRefreshSummary(r);
}

// A step the run cannot go past (a read the plan needs, the cache write): nothing more is written; the answer is 502.
class StopRun extends Error {
  status: number;
  constructor(message: string, status = 502) { super(message); this.status = status; }
}

// The run: the steps fill r; ONE place finishes it, writes the audit row (live runs only) and answers - so no step can
// fail after the audit row is written, and a run that stops (StopRun, or anything unexpected) still leaves its row.
async function runRefresh(dryRun: boolean): Promise<Response> {
  const today = centralYmd(new Date());
  const win = eastRefreshWindows(today);
  const r: any = eastRefreshResult(today, win, dryRun);
  console.log(`[east-feed-refresh] central=${today} main=${r.from}..${r.to} extra=${r.extra.from}..${r.extra.to} dryRun=${dryRun}`);
  let status = 200;
  try {
    if (!win) throw new StopRun("no refresh window for " + today);
    await refreshSteps(r, win, today, dryRun);
  } catch (e) {
    // the failure leads errors (and so error); the summary says FAILED
    status = e instanceof StopRun ? e.status : 500;
    r.errors.unshift(cut(e instanceof StopRun ? e.message : "unexpected error - the run stopped here: " + errText(e)));
    r.failed = true;
  }
  finish(r);
  if (!dryRun) r.audit = await writeAudit(r);
  const line = `[east-feed-refresh] ${r.summary}${dryRun ? "" : " audit=" + r.audit}`;
  if (status === 200) console.log(line); else console.error(line);
  return json(status, r);
}

async function refreshSteps(r: any, win: any, today: string, dryRun: boolean): Promise<void> {
  // 2. Silvis reads: the blob (the codes) and the cache
  let blob: any, cacheBefore: any[];
  try { blob = await readBlob(); cacheBefore = await readCache(); }
  catch (e) { throw new StopRun("Silvis read failed - nothing written: " + errText(e)); }
  const roster = blob.roster, surgeonRules = blob.surgeonRules || {};
  const codes = eastVacationCodes(roster, surgeonRules);

  // 3. the other project: the main window with the vacation codes
  let feed: any;
  try { feed = await eastFetchWeeks(win.main.from, win.main.to, { vacationCodes: codes }, davGetJson); }
  catch (e) { throw new StopRun("Davenport read failed - the cached weeks are kept (a failed read never means no East call): " + errText(e)); }
  r.fetchedAt = feed.fetchedAt;

  // 4. the plan behind the A7 guard
  const main = eastMainPlan(feed, cacheBefore, codes, win, today);
  r.weeks = main.weekRows.length;
  r.coverage = main.coverage;
  r.missingMondays = coverageGaps(main.coverage); // A9 (v4): a note of the run, never an error - the rules read those weeks as unpublished
  r.vacations = {
    codes, ranges: main.ranges, to: feed.vacationsTo || null, rewrittenWeeks: main.rewrittenRows.length,
    unresolved: feed.vacationCodesUnresolved || [], error: feed.vacationsError ? cut(feed.vacationsError) : null,
    trusted: main.trusted, guard: main.guard.problems,
  };
  main.guard.problems.forEach((p: any) => r.errors.push(eastGuardText(p)));
  if (!main.trusted) r.reviewResetSkipped = codes.length ? "the vacation leg is not trusted (see errors)" : "no East vacation codes";
  // Prompt 34: the lists leg - what the weeks written carry (the trusted read, or the cached copy kept as it is), named
  // either way; an untrusted read is an error of the run (after the vacation guard's, as in the in-app refresh). written:
  // some week this run HAS written holds them - a main-window week (set after step 5a's upsert went through; a dry run
  // says what would be) or (the 11/11 review) a week of the extra leg below
  r.lists = {
    trusted: main.lists.trusted, eastPrimary: main.lists.lists ? main.lists.lists.eastPrimary.length : null, eastBackup: main.lists.lists ? main.lists.lists.eastBackup.length : null,
    readAt: main.lists.lists ? main.lists.lists.readAt : null, written: dryRun && main.weekRows.length > 0 && !!main.lists.lists, dropped: main.lists.dropped.slice(0, 20), guard: main.lists.guard,
  };
  main.lists.guard.forEach((p: any) => r.errors.push(eastListsGuardText(p)));

  if (dryRun) {
    // reads only: the extra leg's read and its plan over the cache as the main upsert would leave it
    const planned = eastCacheAfter(cacheBefore, main.rows);
    let extraRows = 0;
    try {
      const more = await eastFetchWeeks(win.extra.from, win.extra.to, {}, davGetJson);
      const x = eastExtraPlan(feed, more, win, planned, main.lists.lists);
      extraRows = x.rows.length;
      r.extra.weeks = x.rows.length; r.extra.past = x.past; r.extra.ahead = x.ahead; r.extra.skipped = x.skipped;
      if (x.rows.length && main.lists.lists) r.lists.written = true;
    } catch (e) {
      r.extra.error = cut(errText(e));
      r.errors.push(cut("the Davenport weeks outside the window could NOT be read: " + errText(e)));
    }
    r.newRanges = eastNewRanges(eastRangeRows(planned, roster, surgeonRules), cacheBefore, roster, today);
    r.would = { upsert: main.rows.length, weekRows: main.weekRows.length, rewrittenRows: main.rewrittenRows.length, prune: main.coverage, reset: main.trusted ? { p_from: win.main.from } : null, extra: extraRows };
    return;
  }

  // 5a. the cache write (one merge-duplicates upsert)
  if (main.rows.length) {
    try { await upsertFeed(main.rows); }
    catch (e) { throw new StopRun(`fetched ${main.weekRows.length} week(s) but couldn't cache them - the cache is unchanged: ` + errText(e)); }
    if (main.weekRows.length > 0 && main.lists.lists) r.lists.written = true;
  }
  // 5b. published rows win: the forecast rows of the published weeks fetched - their own Mondays (A9, v4: a week Davenport
  // skipped between two published ones keeps its forecast; only a successful upsert above reaches this delete)
  const prunedMondays = main.coverage ? main.coverage.mondays.filter((m: any) => efMonday(m) === m) : [];
  if (prunedMondays.length) {
    try {
      const gone = await rest(`east_forecast?week_monday=in.(${prunedMondays.join(",")})`, { method: "DELETE", headers: { Prefer: "return=representation" } });
      if (Array.isArray(gone)) r.forecastRowsDeleted = gone.length;
      else { r.forecastDeleteError = "delete succeeded but no representation returned (count unknown)"; r.errors.push("forecast prune: " + r.forecastDeleteError); }
    } catch (e) {
      r.forecastDeleteError = cut(errText(e));
      r.errors.push(cut("forecast prune FAILED: " + errText(e)));
    }
  }
  // 5c. the cache as it is now
  let cacheRows: any[] | null = null;
  try { cacheRows = await readCache(); }
  catch (e) { r.errors.push(cut("the cache re-read failed - no review reset, no extra leg, no warning: " + errText(e))); }
  // 5d. the ONE review reset (the SQL function both refreshes call), on a trusted vacation leg and a re-read cache only
  if (main.trusted && !cacheRows) r.reviewResetSkipped = "the cache did not reload";
  else if (main.trusted) {
    try {
      const rows = await rest("rpc/east_vacation_reset_stale", { method: "POST", body: JSON.stringify({ p_from: win.main.from }) });
      r.reviewResets = (Array.isArray(rows) ? rows : []).map((x: any) => ({
        person_id: x.person_id, start: String(x.start_date).slice(0, 10), end: String(x.end_date).slice(0, 10), reason: x.reason, decision: x.decision,
      }));
    } catch (e) {
      r.reviewResetError = cut(errText(e));
      r.errors.push(cut("review reset FAILED: " + errText(e)));
    }
  }
  if (!cacheRows) { r.extra.error = "the cache did not reload - skipped"; return; }
  // 5e. the extra leg: the weeks outside the main window, each keeping its cached vacation list and carrying the lists
  // leg's copy (the trusted read, or the cached copy kept - never stripped from a week that held it)
  try {
    const more = await eastFetchWeeks(win.extra.from, win.extra.to, {}, davGetJson);
    const x = eastExtraPlan(feed, more, win, cacheRows, main.lists.lists);
    r.extra.skipped = x.skipped;
    if (x.rows.length) {
      await upsertFeed(x.rows);
      r.extra.weeks = x.rows.length; r.extra.past = x.past; r.extra.ahead = x.ahead;
      if (main.lists.lists) r.lists.written = true;
    }
  } catch (e) {
    r.extra.error = cut(errText(e));
    r.errors.push(cut("the Davenport weeks outside the window were NOT cached: " + errText(e)));
  }
  // 6. item 2's warning: a new or changed away / unreviewed range -> the days under the minimum (the ONE SQL
  // definition) and the published days held inside it - dates only
  try {
    const derived = await rest("rpc/silvis_derived_vacations", { method: "POST", body: "{}" });
    r.newRanges = eastNewRanges(Array.isArray(derived) ? derived : [], cacheBefore, roster, today);
    if (r.newRanges.length) {
      const short = await rest("rpc/silvis_vacation_short_days", { method: "POST", body: JSON.stringify({ p_from: today, p_to: null }) });
      r.shortDays = eastShortDays(Array.isArray(short) ? short : [], r.newRanges);
      const span = eastHeldSpan(r.newRanges);
      const sched = span ? await rest(`schedule_days?select=day,primary_id,backup_id&day=gte.${span.from}&day=lte.${span.to}&order=day.asc`) : [];
      r.heldDays = eastHeldDays(r.newRanges, Array.isArray(sched) ? sched : [], eastTrailingRoles(blob.groupRules), today);
    }
  } catch (e) {
    r.shortDays = []; r.heldDays = [];
    r.warningsError = cut(errText(e));
    r.errors.push(cut("the vacation-minimum / held-day check failed: " + errText(e)));
  }
}

// refreshBody(text) -> { dryRun } or { error }: the request body, failing CLOSED (A2 review, 10/16). Only a JSON object
// with no key but dryRun (a boolean) is a request: {} (the cron's body) or { "dryRun": true | false }. Anything else -
// text that does not parse (Windows PowerShell 5.1 strips the inner quotes of curl.exe -d '{"dryRun":true}', so the
// function receives {dryRun:true}), an empty body, an array, null, a string, a number, a boolean, an unknown key (a typo
// of dryRun) - is an error, answered 400 before any read: a dry run that arrived mangled must never run live (a parse
// failure read as {} would have). One leading byte-order mark and white space around the JSON are accepted (PowerShell's
// pipe adds both - edge-functions/README.md section 5 sends the body through stdin).
function refreshBody(text: unknown): { dryRun: boolean; error: string | null } {
  const no = (why: string) => ({ dryRun: false, error: "the body must be {} or {\"dryRun\":true} (" + why + "); nothing was read or written" });
  if (typeof text !== "string") return no("it could not be read");
  let body: any;
  try { body = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (_e) { return no("it is not JSON"); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return no("got " + (body === null ? "null" : Array.isArray(body) ? "an array" : typeof body));
  const other = Object.keys(body).filter(k => k !== "dryRun");
  if (other.length) return no("unknown key " + JSON.stringify(other[0]).slice(0, 40));
  if ("dryRun" in body && typeof body.dryRun !== "boolean") return { dryRun: false, error: "dryRun must be a boolean; nothing was read or written" };
  return { dryRun: body.dryRun === true, error: null };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
serve(async (req) => {
  // Cron-only gate, evaluated BEFORE anything else (the method, the body, every read). Fail closed: no secret
  // configured means nobody gets in. Constant-time compare (the @cronSecret block).
  const CRON_SECRET = Deno.env.get("CRON_SECRET") || "";
  if (!(await cronSecretMatches(req.headers.get("x-cron-secret"), CRON_SECRET))) {
    console.warn("[east-feed-refresh] rejected: missing/invalid x-cron-secret");
    return json(401, { error: "unauthorized" });
  }
  if (req.method !== "POST") return json(405, { error: "POST only" });
  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json(500, { error: "function misconfigured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing" });
    // the body as text, failing closed (refreshBody): never req.json() with a fallback - a body that does not parse
    // must be a 400, not a live run
    const body = refreshBody(await req.text().catch(() => null));
    if (body.error) return json(400, { error: body.error });
    return await runRefresh(body.dryRun);
  } catch (e) {
    const message = errText(e);
    console.error(`[east-feed-refresh] error: ${message}`);
    return json(500, { error: cut(message) });
  }
});
