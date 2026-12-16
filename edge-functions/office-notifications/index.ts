// ===================================================================
// Silvis Call Schedule - Office Notifications Edge Function
// ===================================================================
// Retargeted from the Davenport (DSG) office-notifications v10 on 2026-09-22.
//
// Recipients are the ACTIVE rows of office_contacts (the office contact first). The
// table is authenticated-read for the app and read here with the service
// role. There is no `departments` column at Silvis, so every active contact
// receives every notice (Davenport's SURGEON_DEPTS / department filtering is
// gone). Responses and logs carry COUNTS and contact ids, never addresses.
//
// Modes (POST JSON):
//
//   { mode: "publish", period_label: "Nov 2 - Jan 3", changes?: [{ day, role, from, to }], publication_ref?: "<hash>" }
//     Manual trigger from the app after a publish. Broadcasts a "new schedule
//     published" email to every active contact, rendering the change list the
//     CLIENT computed (the function never invents schedule facts; roster ids
//     in from/to are resolved to names, unresolvable ids are never rendered).
//     Then - only when every active contact accepted it (v10) - moves the
//     digest baseline for the items that e-mail showed and nothing else, so
//     the next digest still reports every change the office was not told
//     about (v9 rewrote the whole baseline, even after a failed send).
//     Scheduler JWT only. The app's body also carries change_lines and groups
//     (read nowhere here; officeBody takes them, the publish keys being the
//     app's) and, from v10, publication_ref: null or the app's hash of the
//     reviewed list; each e-mail then carries the Idempotency-Key
//     "silvis-publish-<ref>-<contact id>-<16 hex of the e-mail>", so Send
//     again after a partial failure reaches only those who did not get it
//     (an e-mail that reads differently since is a new one).
//
//   { mode: "digest" }
//     Weekly cron (or the app's "run digest now" button). Diffs the CURRENT
//     schedule_days window against the stored baseline (day + role) and the
//     current vacations (time_off) against the baseline's; if anything
//     changed, emails the change list to every active contact and stores the
//     new baseline. Self-healing like Davenport: no usable baseline -> first
//     run rebaselines silently; a baseline without the time_off stamp
//     suppresses the vacation diff for one run and heals itself.
//
//   { mode: "digest", dryRun: true }
//     Composes the full digest and returns it (counts + one rendered sample)
//     WITHOUT sending and WITHOUT touching the baseline. dryRun must be a
//     boolean and is only valid with mode=digest - anything else is a 400,
//     never a silent live run.
//     Item D (2026-09-24): every digest (live and dryRun) also composes a short
//     "<Name> at Davenport this week" section - the next EAST_DIGEST_DAYS days
//     of Davenport call for every roster surgeon whose East feature reads busy
//     days (today Khan), from the Silvis east_feed cache + east_vacation_reviews
//     (the same words as the combined calendar's events: "Davenport service
//     week" / "night" / "weekend" / "holiday" / "day call", "away (Davenport
//     vacation)"); nothing when there is nothing. The footer carries the
//     combined-feed link (calendar-sync?surgeon=<CODE>&east=1). The response
//     (dryRun included, with or without schedule changes) carries `east`:
//     { people: [{ name, code, lines }], lines: N, html, errors: [] } so the
//     section can be proven live without a send. The send trigger is
//     UNCHANGED: a digest still goes out only when the schedule / vacation diff
//     is non-empty; the East section rides along. A failed East read renders
//     one "could not be read" line and is listed in east.errors - never a
//     silent "no Davenport call".
//
//   { mode: "rebaseline" }
//     Rewrites the baseline from the current sources and sends NOTHING. Safe
//     to invoke any time; the response doubles as a smoke test of the reads.
//
//   { mode: "test" }
//     Sends ONE short test email to the calling scheduler's own account
//     address (from the verified session) - never to office contacts.
//
// Baseline row: office_notification_state (id = 'digest_snapshot'). The table
// is defined in sql/schema.sql (applied to the live project 2026-09-22; the
// SQL is repeated in edge-functions/README.md section 2 for reference). It
// has no RLS policies (service role only); the client never reads it. Since
// v10 a digest or a publish writes it with a compare-and-swap on updated_at
// (one row back, or nothing written - never a silent 0-row PATCH), the first
// run inserts it, and only rebaseline still UPSERTs over it on purpose.
// Baseline shape: { v: 2, days: { "YYYY-MM-DD": { p, b, x } }, vacations:
// { person_id: [[start, end], ...] }, vacSource: "time_off", window: { from,
// to }, captured_at }   (p = primary_id, b = backup_id, x = external_cover;
// since v9 a day with a day cover also carries d = "<id>|<HH:MM>|<HH:MM>")
//
// AUTH (tightened vs Davenport, which accepted any caller behind the gateway):
//   - x-cron-secret equal to CRON_SECRET  -> modes digest, rebaseline (pg_cron)
//   - a VERIFIED user JWT (GoTrue) whose user_profiles.role is admin or
//     scheduler                          -> every mode
//   Anything else is 401 BEFORE any work. Fail closed: no CRON_SECRET set
//   means the cron path is shut. The gateway verify_jwt stays OFF; this check
//   is the boundary. The secret compare is constant time since Prompt 16 B5
//   (2026-09-23; the @cronSecret block).
//
// Dropped from Davenport: schedule_weeks / week+slot diff (dayCall, nights,
// wknd), APP roster + APP time-off exclusion, kind=nocall skip (time_off has
// no kind column - vacations only), department routing, baselineOverride,
// hardcoded project URL / anon-key fallback / sender address.
//
// Secrets (by NAME): RESEND_API_KEY, NOTIFICATION_FROM_EMAIL (required - no
// hardcoded fallback sender), CRON_SECRET; SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are injected by Supabase.
//
// TOKEN RACE RETRY (2026-10-26; v7 - deployed 2026-10-27 03:30:15 UTC by Faraz; edge-functions/README.md
// section 3 "2026-10-26 - the PGRST303 retry"): rest() sends the same call again after 1 s, then 3 s, when
// PostgREST answers 401 PGRST303 ("JWT issued at future" - the platform's token race) - the @restRetry block
// above rest(); every other answer as before.
//
// THE BODY FAILS CLOSED (2026-11-28; v8 - deployed 2026-11-28 17:54:16 UTC by Faraz; edge-functions/README.md section 3
// "2026-11-28 - the body fails closed"): the body is read as TEXT (officeBody, above the handler - the rule of
// east-feed-refresh's refreshBody and daily-reminder's reminderBody). A request is a JSON object with a string mode and
// that mode's keys only; anything else is a 400 before any read of the schedule, the baseline or the contacts and before
// any send. v7 read a body it could not parse as {} - a curl.exe -d body from Windows PowerShell 5.1 arrives without its
// inner quotes - and {} (or a mode that is not a string) as mode digest: the LIVE digest e-mail to every office contact.
// The weekly cron's {"mode":"digest"} and the app's publish and digest bodies pass.
//
// THE DAY COVER (Prompt 43, the second ship - Faraz 2026-12-03; v9 - deployed 2026-12-05 15:21:27 UTC by Faraz; edge-functions/README.md
// section 3 "2026-12-04 - the day cover in the calendars, the reminder and the digest"): the digest reports a day cover set,
// changed (who or when) or removed since the last notice, on a line of its own between the day's Primary and Backup lines -
// "Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)" - and a cover set again, the same, beside a new primary
// (the database clears a cover with its primary), so the office reads who keeps the night. A SWAP (Prompt 44, revision ae - the
// cover is also the day's backup; the two trade places for the day part) is named on that line - "Philip 7a-5p (Fierce keeps
// 5p-7a; Fierce backs up 7a-5p, Philip the rest)" - and a swap that begins or ends with a change of backup prints the line too
// (beside the Backup line); the baseline needs nothing new: a swap is a cover whose id is the day's b. The current schedule's read
// names the three cover columns (schedule_days.day_cover_id / day_cover_start / day_cover_end, revision ad), each row read
// through the plain-JS '@dayCover' block (byte-identical in calendar-sync and daily-reminder; pinned to helpers.js
// dayCoverOf by test/edge-functions.test.js),
// and the baseline keeps a covered day's cover as d ("s3|07:00|17:00") beside p, b and x. A day without a cover is stored and
// compared exactly as in v8, and a baseline v8 wrote stays usable: its days read as "no cover", so the first v9 digest
// reports the covers that stand then (from today on) and nothing else differs - even a cover a publish notice sent before the
// deploy announced. The baseline a publish or a rebaseline writes carries the covers too, so a cover a later publish notice
// lists is not reported again. The publish mode's own list is
// unchanged - the app sends a cover change as an item this function already prints (helpers.js officePublishChange). The
// read names the three columns, so this version needs revision ad in the database (applied 2026-12-04): without them the
// read is a 400 and the run answers 502 with the baseline untouched - never a digest that silently leaves the covers out.
//
// WHAT THE OFFICE WAS TOLD (Astra's A23 + A19, the 12/15 review - Faraz's go 2026-12-16; v10 on base v9 - prepared, NOT deployed;
// edge-functions/README.md section 3 "2026-12-16 - what the office was told"): the baseline moves only for what the office was
// told. v9 rewrote the WHOLE baseline after a publish - and after a send that failed - so a vacation entered, or a backup changed,
// since the last digest and not in the publish's list never reached the office; a digest no contact received moved it too.
//   - A publish moves it only when every active contact accepted the e-mail (complete), and then only for the primary / backup
//     items of its own list that the e-mail showed and that read exactly as the baseline and the current schedule do
//     (officeProjectPublish, the plain-JS @officeProjection block). Everything else stays for the next digest: the vacations, the
//     other days, a day with a day cover on either side (the app sends a cover as prose, never parsed), an external cover.
//   - A digest moves it only when every contact with an address accepted the e-mail (a quiet week still rolls it forward).
//   - Every such write is a compare-and-swap on the row's updated_at, the revision the run read (stateAdvance): a publish and a
//     digest that cross never write over each other - the one that loses leaves its changes for the next digest. Only a first
//     run inserts the row (stateInsert), and rebaseline still overwrites it on purpose.
//   - The answer says complete, sent (replays included), replayed, failed, omitted (an active contact with a blank address) and
//     outstanding. In a publish answer failed counts the omitted too - the app's own check (sent > 0 and failed 0) then holds
//     the publish record and the group notice whichever page sends it; a digest answer counts them apart.
//
// Deploy: supabase functions deploy office-notifications --project-ref bzhsroegtagqhutbnsrp --no-verify-jwt

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("NOTIFICATION_FROM_EMAIL") || "";

const PUBLIC_URL = "https://fkhan628.github.io/Silvis-Call-Schedule/?public=1";
const APP_NAME = "Silvis Call Schedule";
const STATE_ID = "digest_snapshot";
const WINDOW_DAYS = 400;          // digest compares today .. today + WINDOW_DAYS (Central)
const MAX_RENDERED_DAYS = 300;    // change-list cap per email; the rest is summarised
const MAX_CLIENT_CHANGES = 2000;  // publish-mode change list cap
const EAST_DIGEST_DAYS = 14;      // Item D: the "at Davenport this week" section covers today .. today + 13 (Central)

// The Davenport (DSG) project, read-only, for ONE read: its roster blob, to
// resolve a roster CODE to a Davenport id when no east_forecast row of this
// project carries it (Item D; the same fallback as calendar-sync). The anon
// key is PUBLIC BY DESIGN (it ships in the Davenport PWA and in this repo's
// east-feed.js); GET only, never a write.
const EAST_PROJECT_URL = "https://xqongyahdnkozqunpwmu.supabase.co";
const EAST_PROJECT_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhxb25neWFoZG5rb3pxdW5wd211Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3Nzg2NDksImV4cCI6MjA5MTM1NDY0OX0.a2p_twcuDAfI_ju-oGzut_NCPNzKjBEbkhVsMGXYyww";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ---------------------------------------------------------------------------
// Shared inline helpers (same set in all four Silvis functions; no shared module)
// ---------------------------------------------------------------------------
const pad = (n: number) => String(n).padStart(2, "0");

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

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
  }), path.split("?")[0], restSleep);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new HttpError(res.status, `${path.split("?")[0]} ${init.method || "GET"} failed: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function centralYmd(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseYmd(s: string): [number, number, number] {
  const [y, m, d] = s.split("-").map(Number);
  return [y, m, d];
}

function addDays(s: string, days: number): string {
  const [y, m, d] = parseYmd(s);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

// "2026-11-02" -> "Mon Nov 2"
function fmtDay(ymd: string): string {
  if (!YMD_RE.test(ymd)) return ymd;
  const [y, m, d] = parseYmd(ymd);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${WEEKDAYS[dt.getUTCDay()]} ${MONTHS[m - 1]} ${d}`;
}

// "2026-06-10","2026-06-14" -> "Jun 10-14"; "2026-06-28","2026-07-02" -> "Jun 28 - Jul 2"
function fmtDateRange(start: string, end: string): string {
  if (!start) return end || "";
  if (!end || start === end) { const [, m, d] = parseYmd(start); return `${MONTHS[m - 1]} ${d}`; }
  const [sy, sm, sd] = parseYmd(start);
  const [ey, em, ed] = parseYmd(end);
  if (sy === ey && sm === em) return `${MONTHS[sm - 1]} ${sd}-${ed}`;
  return `${MONTHS[sm - 1]} ${sd} - ${MONTHS[em - 1]} ${ed}`;
}

interface RosterEntry { id: string; name: string; code: string; type?: string }
// eastPeople (Item D): the roster entries whose East feature reads busy days
// (eastFeedPerson over data.surgeonRules) - names, ids and codes only.
interface Roster { ids: Set<string>; nameById: Record<string, string>; eastPeople: RosterEntry[] }

async function loadRoster(): Promise<Roster> {
  const rows = await rest("call_schedule_data?select=data&id=eq.main");
  const raw = rows?.[0]?.data;
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  const list: RosterEntry[] = Array.isArray(data?.roster) ? data.roster : [];
  const nameById: Record<string, string> = {};
  for (const r of list) if (r?.id) nameById[String(r.id)] = r.name || String(r.id);
  const surgeonRules = (data?.surgeonRules && typeof data.surgeonRules === "object") ? data.surgeonRules : {};
  const eastPeople = list.filter((r) => r?.id && eastFeedPerson(r, surgeonRules[String(r.id)] && surgeonRules[String(r.id)].eastFeed));
  return { ids: new Set(Object.keys(nameById)), nameById, eastPeople };
}

function escHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ---------------------------------------------------------------------------
// Log redaction (Prompt 16 B5, review 2026-09-23 section 3). Plain JavaScript
// between the markers: test/edge-functions.test.js extracts this block from all
// three mail functions, checks the copies are identical, evaluates it with
// new Function and runs a provider error body through it. Until 9/23 the
// pattern had lost its two backslashes (it matched a run of capital S, an @
// and another run of capital S - nothing real), so a Resend error naming the
// address reached the function log verbatim.
// ---------------------------------------------------------------------------
// @logRedact-mirror-start
function redactAddresses(text) {
  return String(text == null ? "" : text).replace(/\S+@\S+/g, "<redacted>");
}
// @logRedact-mirror-end

// ---------------------------------------------------------------------------
// x-cron-secret compare (Prompt 16 B5, review 2026-09-23 section 3). Plain
// JavaScript between the markers: test/edge-functions.test.js extracts this
// block from both cron functions, checks the copies are identical, evaluates
// it with new Function and runs it. Constant time: both sides are SHA-256
// hashed (crypto.subtle.digest), so the compare always walks the same 32
// bytes whatever the two lengths, and the bytes are XOR-folded with no early
// exit - a near miss costs the same as a miss. Fail closed: an unset / empty
// CRON_SECRET and a missing / empty header refuse before anything is hashed.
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
// The day cover (Prompt 43, the second ship - 12/4): how a schedule_days row's three cover columns are read. Plain
// JavaScript between the markers, byte-identical in calendar-sync (inside its '@icsCore'), daily-reminder and
// office-notifications (here): test/edge-functions.test.js extracts the three copies, checks they match, evaluates the
// block and pins it to the app's own reading - dcOfRow(row) answers what helpers.js dayCoverOf(dayRowToAssignment(row))
// answers, dcIsSwap what dayCoverIsSwap does, dcHours what dayCoverHoursLabel does, dcKeeps what dayCoverPrimaryHours
// does. A cover stands only beside a ROSTER primary and is never the day's primary - anything else reads as no cover;
// since Prompt 44 it may be the day's backup, the swap (dcIsSwap); a time that cannot be
// read is the default's, and two times that are not a day part (07:00 or later, ending after it starts) read as the
// default 07:00 - 17:00. The database's own checks (revision ad) refuse every such row, so this is a backstop.
// ---------------------------------------------------------------------------
// @dayCover-mirror-start
const DC_DEFAULT_START = "07:00";
const DC_DEFAULT_END = "17:00";
const DC_SHIFT_START_MIN = 420;
// "07:00" and the database's "07:00:00" -> "07:00"; anything else -> null
function dcClock(v) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(typeof v === "string" ? v.trim() : "");
  return m ? m[1] + ":" + m[2] : null;
}
function dcMinutes(v) {
  const c = dcClock(v);
  return c ? Number(c.slice(0, 2)) * 60 + Number(c.slice(3)) : null;
}
// 420 -> "7a", 1020 -> "5p", 810 -> "1:30p", 0 -> "12a"
function dcHourLabel(min) {
  const m = ((Math.floor(Number(min) || 0) % 1440) + 1440) % 1440, h = Math.floor(m / 60), mm = m % 60;
  return (h % 12 === 0 ? 12 : h % 12) + (mm ? ":" + String(mm).padStart(2, "0") : "") + (h < 12 ? "a" : "p");
}
// row: { primary_id, backup_id, day_cover_id, day_cover_start, day_cover_end } -> { id, start, end } ("HH:MM") or null
function dcOfRow(row) {
  if (!row || typeof row !== "object") return null;
  const id = typeof row.day_cover_id === "string" && row.day_cover_id ? row.day_cover_id : null;
  if (!id || typeof row.primary_id !== "string" || !row.primary_id || id === row.primary_id) return null;
  const s = dcClock(row.day_cover_start) || DC_DEFAULT_START, e = dcClock(row.day_cover_end) || DC_DEFAULT_END;
  const ok = dcMinutes(s) >= DC_SHIFT_START_MIN && dcMinutes(e) > dcMinutes(s);
  return { id: id, start: ok ? s : DC_DEFAULT_START, end: ok ? e : DC_DEFAULT_END };
}
// the swap (Prompt 44): the day's cover is also its backup - the two trade places for the day part (inside the cover's
// hours the primary backs the cover up, the rest of the shift the cover backs the primary up)
function dcIsSwap(row) {
  const c = dcOfRow(row);
  return !!c && row.backup_id === c.id;
}
// "7a-5p" (a plain hyphen); "" when either time cannot be read
function dcHours(start, end) {
  const s = dcMinutes(start), e = dcMinutes(end);
  return s === null || e === null ? "" : dcHourLabel(s) + "-" + dcHourLabel(e);
}
// what the primary keeps of the 07:00 -> 07:00 shift: "5p-7a"; "7a-9a and 5p-7a" when the cover starts after the handoff
function dcKeeps(start, end) {
  const s = dcMinutes(start), e = dcMinutes(end);
  if (s === null || e === null || s < DC_SHIFT_START_MIN || e <= s) return "";
  const night = dcHourLabel(e) + "-" + dcHourLabel(DC_SHIFT_START_MIN);
  return s > DC_SHIFT_START_MIN ? dcHourLabel(DC_SHIFT_START_MIN) + "-" + dcHourLabel(s) + " and " + night : night;
}
// @dayCover-mirror-end

// ---------------------------------------------------------------------------
// East (Davenport) calendar derivation - Item D, 2026-09-24. Plain JavaScript
// between the markers: test/edge-functions.test.js extracts this block from
// calendar-sync AND office-notifications, checks the two copies are
// byte-identical, evaluates it with new Function and pins eastBusyDays against
// east-feed.js deriveKhanBusyDays over the same fixture weeks (the app's own
// derivation; guide section 7). Inputs are the Silvis caches only: east_feed
// rows ({ week_monday | weekMonday, data }: raw Davenport schedule_weeks
// payloads, ids are DAVENPORT ids) and east_vacation_reviews rows. Dates only,
// names only - no contact data reaches an event or a digest line.
// Wording (the event titles and the digest lines share it):
//   service-week -> "Davenport service week"   night -> "Davenport night"
//   weekend      -> "Davenport weekend"        holiday -> "Davenport holiday"
//   override     -> "Davenport day call": a dayCallOverrides entry hands the
//                   day-call (Svc) slot to him for ONE day. The app has no
//                   Davenport-side legend term for it (its "East call
//                   (override)" line is the Silvis east_overrides busy:true
//                   flag - a different thing), so the event names the slot
//                   the override reassigns.
//   away         -> "away (Davenport vacation)" for an East vacation range the
//                   scheduler / the person reviewed as away.
// One all-day event per busy day: when a day carries several reasons the first
// in EAST_REASON_ORDER names it and its UID (a LOWER-precedence reason added
// later never moves the event; a higher one - e.g. a holiday assigned onto a
// service-week day - renames the UID, which a subscription handles as delete +
// add); the others go in the description. A shift inside an East backup
// week (isBackup) is still a Davenport shift and is shown - the calendar says
// where he is, so eastFeed.eastBackupCountsAsBusy (a Silvis eligibility
// switch) is not consulted here.
// ---------------------------------------------------------------------------
// @eastCalendar-mirror-start
const EAST_REASON_ORDER = ["holiday", "override", "service-week", "night", "weekend"];
const EAST_REASON_LABEL = {
  "holiday": "Davenport holiday",
  "override": "Davenport day call",
  "service-week": "Davenport service week",
  "night": "Davenport night",
  "weekend": "Davenport weekend",
};
const EAST_AWAY_LABEL = "away (Davenport vacation)";
const EAST_DASH = "\u2013";
function eastPad2(n) { return (n < 10 ? "0" : "") + n; }
function eastIsDateStr(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function eastAddDays(s, n) {
  const p = String(s).split("-").map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + "-" + eastPad2(d.getUTCMonth() + 1) + "-" + eastPad2(d.getUTCDate());
}
function eastDayOffsets(mondayStr) { const out = []; for (let i = 0; i < 7; i++) out.push(eastAddDays(mondayStr, i)); return out; }
function eastIsForecastRow(w) { return !!(w && w.data && w.data.isForecast === true); }
function eastMondayOf(w) { return w ? (w.weekMonday || w.week_monday) : null; }
// "2026-11-02" -> "Mon Nov 2" (UTC arithmetic on a date string; no zone involved)
function eastFmtDay(ymd) {
  if (!eastIsDateStr(ymd)) return String(ymd);
  const p = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dt.getUTCDay()] + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p[1] - 1] + " " + p[2];
}
// The app's predicate for "a surgeon with an East code" (index-source.html
// eastVacationPerson): the East feature is on and reads busy days for at least
// one role, the roster entry has a code and is not an outside surgeon. Fierce's
// feature (derived weeks, no busy-day role) is outside it on purpose.
function eastFeedPerson(s, ef) {
  return !!(s && ef && ef.enabled && (ef.eastBlocksPrimary || ef.eastBlocksBackup) && s.code && s.type !== "external");
}
// Mirror of east-feed.js deriveKhanBusyDays(weeks, eastId) with its default
// options: -> { busy: Set<date>, reasons: { date: [reason, ...] } }.
// Rules: dayCall === eastId -> Mon..Sat 'service-week', honouring dayCallOverrides
// (an override TO him -> 'override'; to someone else -> no service-week reason
// on that date); nights.mon..thu -> 'night'; nights.wknd -> Fri + Sun 'weekend'
// (Saturday day is the service week's); holidayCoverage[d].surgeonId === eastId
// -> 'holiday'. A holiday 24h held by SOMEONE ELSE clears every other reason on
// that date. 'backup-week' is appended to every busy day of an isBackup week.
// Forecast rows (data.isForecast) and malformed rows derive nothing.
function eastBusyDays(weeks, eastId) {
  const busy = new Set();
  const reasons = {};
  const add = (date, why) => { (reasons[date] = reasons[date] || []).push(why); busy.add(date); };
  if (!eastId) return { busy, reasons };
  (weeks || []).forEach((w) => {
    const monday = eastMondayOf(w);
    if (!w || !eastIsDateStr(monday) || eastIsForecastRow(w)) return;
    const d = w.data || {};
    const days = eastDayOffsets(monday); // 0=Mon .. 6=Sun
    const nights = d.nights || {};
    const ov = d.dayCallOverrides || {};
    const hc = d.holidayCoverage || {};
    const heldByOther = (date) => { const c = hc[date]; return !!(c && c.surgeonId && c.surgeonId !== eastId); };
    const weekBusy = {};
    const push = (date, why) => {
      if (why !== "holiday" && heldByOther(date)) return;
      (weekBusy[date] = weekBusy[date] || []).push(why);
    };
    for (let i = 0; i <= 5; i++) {
      const ds = days[i];
      const overridden = Object.prototype.hasOwnProperty.call(ov, ds) && ov[ds] != null && ov[ds] !== "";
      if (overridden) {
        if (ov[ds] === eastId) push(ds, "override");
      } else if (d.dayCall === eastId) {
        push(ds, "service-week");
      }
    }
    [["mon", 0], ["tue", 1], ["wed", 2], ["thu", 3]].forEach((pair) => { if (nights[pair[0]] === eastId) push(days[pair[1]], "night"); });
    if (nights.wknd === eastId) { push(days[4], "weekend"); push(days[6], "weekend"); }
    Object.keys(hc).forEach((ds) => {
      if (hc[ds] && hc[ds].surgeonId === eastId && days.indexOf(ds) >= 0) push(ds, "holiday");
    });
    const isBackupWeek = d.isBackup === true;
    Object.keys(weekBusy).forEach((ds) => {
      if (isBackupWeek) weekBusy[ds].push("backup-week");
      weekBusy[ds].forEach((r) => add(ds, r));
    });
  });
  return { busy, reasons };
}
// Mirror of east-feed.js eastMergeRanges: sorted, overlapping AND adjacent
// ranges merged, malformed / inverted ones dropped.
function eastMergeRanges(ranges) {
  const rs = (ranges || []).filter((r) => r && eastIsDateStr(r.start) && eastIsDateStr(r.end) && r.start <= r.end)
    .map((r) => ({ start: r.start, end: r.end }))
    .sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : 0);
  const out = [];
  rs.forEach((r) => {
    const last = out[out.length - 1];
    if (last && r.start <= eastAddDays(last.end, 1)) { if (r.end > last.end) last.end = r.end; }
    else out.push({ start: r.start, end: r.end });
  });
  return out;
}
// Mirror of east-feed.js eastVacations(rows, code): the person's Davenport
// vacation ranges from the east_feed payloads (data.vacations: [{ code, start,
// end }]), merged across every cached week. Forecast rows contribute nothing.
function eastVacationRanges(rows, code) {
  const want = String(code || "").toUpperCase();
  if (!want) return [];
  const all = [];
  (rows || []).forEach((r) => {
    if (!r || !r.data || eastIsForecastRow(r) || !Array.isArray(r.data.vacations)) return;
    r.data.vacations.forEach((v) => { if (v && String(v.code || "").toUpperCase() === want) all.push({ start: v.start, end: v.end }); });
  });
  return eastMergeRanges(all);
}
// The ranges reviewed as away: an east_vacation_reviews row of this roster id
// with decision 'away' whose start and end equal a merged feed range (the
// review key; rules.js matches start and end exactly - a review of a range
// Davenport has since changed names nothing).
function eastAwayRanges(ranges, reviews, rosterId) {
  const out = [];
  (ranges || []).forEach((r) => {
    const hit = (reviews || []).some((v) => v && String(v.person_id) === String(rosterId) && v.decision === "away"
      && String(v.start || "").slice(0, 10) === r.start && String(v.end || "").slice(0, 10) === r.end);
    if (hit) out.push({ start: r.start, end: r.end });
  });
  return out;
}
// eastEntries({ lastName, code, rosterId, eastId, weeks, reviews, from, to })
//   -> { busy: [{ kind:'busy', day, end, reason, reasons, backupWeek, title, detail }],
//        away: [{ kind:'away', start, end, endExclusive, title }] }
// busy: one entry per Davenport busy day inside [from, to] (inclusive; a
// missing bound is open); end = the next day (an all-day DTEND is exclusive).
// away: every away range that overlaps the window, whole (not clipped).
function eastEntries(o) {
  const name = String((o && o.lastName) || "").trim() || String((o && o.code) || "");
  const from = o && eastIsDateStr(o.from) ? o.from : null;
  const to = o && eastIsDateStr(o.to) ? o.to : null;
  const inWindow = (d) => (!from || d >= from) && (!to || d <= to);
  const derived = eastBusyDays(o && o.weeks, o && o.eastId);
  const busy = Object.keys(derived.reasons).sort().filter(inWindow).map((day) => {
    const list = derived.reasons[day];
    const ordered = EAST_REASON_ORDER.filter((r) => list.indexOf(r) >= 0);
    const reason = ordered[0] || list[0];
    const backupWeek = list.indexOf("backup-week") >= 0;
    const label = EAST_REASON_LABEL[reason] || "Davenport call";
    return {
      kind: "busy", day, end: eastAddDays(day, 1), reason, reasons: ordered, backupWeek,
      title: name + " " + EAST_DASH + " " + label,
      detail: ordered.map((r) => EAST_REASON_LABEL[r] || r).join(", ") + (backupWeek ? " (East backup week)" : ""),
    };
  });
  const ranges = eastVacationRanges(o && o.weeks, o && o.code);
  const away = eastAwayRanges(ranges, o && o.reviews, o && o.rosterId)
    .filter((r) => (!to || r.start <= to) && (!from || r.end >= from))
    .map((r) => ({ kind: "away", start: r.start, end: r.end, endExclusive: eastAddDays(r.end, 1), title: name + " " + EAST_DASH + " " + EAST_AWAY_LABEL }));
  return { busy, away };
}
// eastDigestLines(entries) -> ["Mon Oct 12 - Sat Oct 17: Davenport service week", ...]
// Consecutive busy days with the same reason collapse into one line; away
// ranges follow in date order. The words are the event titles' (after the
// name). Empty when there is nothing - the digest then renders no section.
function eastDigestLines(entries) {
  const runs = [];
  ((entries && entries.busy) || []).forEach((e) => {
    const last = runs[runs.length - 1];
    if (last && last.reason === e.reason && eastAddDays(last.end, 1) === e.day) last.end = e.day;
    else runs.push({ start: e.day, end: e.day, reason: e.reason, label: EAST_REASON_LABEL[e.reason] || "Davenport call" });
  });
  const items = runs.map((r) => ({ start: r.start, text: (r.start === r.end ? eastFmtDay(r.start) : eastFmtDay(r.start) + " " + EAST_DASH + " " + eastFmtDay(r.end)) + ": " + r.label }))
    .concat(((entries && entries.away) || []).map((a) => ({ start: a.start, text: (a.start === a.end ? eastFmtDay(a.start) : eastFmtDay(a.start) + " " + EAST_DASH + " " + eastFmtDay(a.end)) + ": " + EAST_AWAY_LABEL })));
  return items.sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0).map((i) => i.text);
}
// @eastCalendar-mirror-end

// Resolve a roster CODE to the surgeon's DAVENPORT id (FAK is s6 there; never
// hard-code it) - the same two-step read as calendar-sync: an east_forecast
// row of this project (data.code + data.fakId), else the Davenport roster
// blob, read-only with its public anon key. null when neither knows the code;
// a transport / HTTP failure throws.
async function resolveEastId(code: string): Promise<string | null> {
  const want = String(code || "").toUpperCase();
  if (!want) return null;
  const fc = await rest(`east_forecast?select=data&data->>code=eq.${encodeURIComponent(want)}&order=week_monday.desc&limit=1`);
  const d = Array.isArray(fc) && fc[0] ? fc[0].data : null;
  if (d && d.isForecast === true && d.fakId) return String(d.fakId);
  // 8 s cap: a hung Davenport endpoint must degrade (a thrown error, handled by
  // the caller), never stall the run until the function's wall clock expires.
  const res = await fetch(`${EAST_PROJECT_URL}/rest/v1/call_schedule_data?id=eq.main&select=data`, {
    headers: { apikey: EAST_PROJECT_ANON_KEY, Authorization: `Bearer ${EAST_PROJECT_ANON_KEY}`, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(res.status, `Davenport roster read failed: HTTP ${res.status} (East id for ${want} unresolved)`);
  const rows = await res.json().catch(() => null);
  let blob = Array.isArray(rows) && rows[0] ? rows[0].data : null;
  if (typeof blob === "string") { try { blob = JSON.parse(blob); } catch (_e) { blob = null; } }
  const hit = (blob && Array.isArray(blob.surgeons) ? blob.surgeons : []).find((s: any) => s && typeof s.name === "string" && s.name.toUpperCase() === want);
  return hit && hit.id ? String(hit.id) : null;
}

// Item D: the "<Name> at Davenport this week" section for every East person -
// today .. today + EAST_DIGEST_DAYS - 1 from east_feed + east_vacation_reviews
// (service role: the reviews are authenticated-read). Per person: the lines
// (eastDigestLines - the events' words), or ONE "could not be read" line when
// the id / the caches could not be read (error text in `errors`, never in the
// mail). html is "" when nobody has anything (no section at all).
interface EastSection { html: string; lines: number; people: { name: string; code: string; lines: string[] }[]; errors: string[]; footerHtml: string }

function combinedFeedUrl(code: string): string {
  return `${SUPABASE_URL}/functions/v1/calendar-sync?surgeon=${encodeURIComponent(String(code).toUpperCase())}&east=1`;
}

async function buildEastSection(roster: Roster, today: string): Promise<EastSection> {
  const out: EastSection = { html: "", lines: 0, people: [], errors: [], footerHtml: "" };
  if (!roster.eastPeople.length) return out;
  const from = today, to = addDays(today, EAST_DIGEST_DAYS - 1);
  let weeks: any[] | null = null;
  try {
    const feedRows = await rest("east_feed?select=week_monday,data&order=week_monday.asc");
    weeks = (Array.isArray(feedRows) ? feedRows : []).map((r: any) => ({ weekMonday: String(r.week_monday).slice(0, 10), data: typeof r.data === "string" ? JSON.parse(r.data) : (r.data || {}) }));
  } catch (e) {
    out.errors.push(`east_feed: ${(e as Error).message}`);
  }
  const blocks: string[] = [];
  for (const p of roster.eastPeople) {
    const name = escHtml(p.name || p.id);
    const code = String(p.code).toUpperCase();
    let lines: string[] = [];
    let failed = false;
    if (weeks) {
      try {
        const [eastId, reviews] = await Promise.all([
          resolveEastId(code),
          rest(`east_vacation_reviews?select=person_id,start,end,decision&person_id=eq.${encodeURIComponent(String(p.id))}&decision=eq.away`),
        ]);
        if (!eastId) throw new Error(`East id for ${code} unresolved (no east_forecast row names it and the Davenport roster has no ${code})`);
        lines = eastDigestLines(eastEntries({ lastName: p.name, code, rosterId: String(p.id), eastId, weeks, reviews: Array.isArray(reviews) ? reviews : [], from, to }));
      } catch (e) {
        failed = true;
        out.errors.push(`${code}: ${(e as Error).message}`);
      }
    } else failed = true;
    out.people.push({ name: p.name, code, lines });
    out.lines += lines.length;
    if (!lines.length && !failed) continue;
    let html = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#2c3e50;">${name} at Davenport this week</p>`;
    html += `<ul style="margin:0 0 4px;padding-left:18px;font-size:13px;color:#3a4a58;line-height:1.6;">`;
    if (failed) html += `<li style="color:#a05010;">${name}'s Davenport days could not be read this week - check the East feed in the app</li>`;
    for (const l of lines) html += `<li>${escHtml(l)}</li>`;
    html += `</ul><p style="margin:0 0 8px;font-size:11px;color:#7a8a98;">Next ${EAST_DIGEST_DAYS} days, from the Davenport schedule as cached in the app.</p>`;
    blocks.push(html);
  }
  if (blocks.length) out.html = `<div style="margin-top:14px;padding:12px 14px;background:#f4f6f8;border-radius:8px;border-left:3px solid #7a5a90;">${blocks.join("")}</div>`;
  out.footerHtml = roster.eastPeople.map((p) => {
    const u = combinedFeedUrl(p.code);
    return `<p style="margin:8px 0 0;font-size:12px;color:#7a8a98;line-height:1.5;">${escHtml(p.name || p.id)}'s combined calendar (Silvis + Davenport): <a href="${u}" style="color:#1a6fa8;word-break:break-all;">${u}</a> - paste it into Outlook as an internet calendar; it updates itself.</p>`;
  }).join("");
  return out;
}

// Mail client. Logs counts/keys only - never the address. idemKey (v10, a publish with the app's publication_ref): the
// provider's Idempotency-Key - a repeat within 24 hours returns the first accepted answer, marked idempotent-replayed, and sends
// nothing; a refused attempt is not stored, so its retry sends. The same key with a different body is the provider's 409.
async function sendEmail(to: string, subject: string, html: string, logKey: string, idemKey: string | null = null): Promise<{ ok: boolean; status: number; replayed: boolean }> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` };
    if (idemKey) headers["Idempotency-Key"] = idemKey;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify({ from: FROM_EMAIL, to: [to], subject, html }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[email] ${logKey}: provider HTTP ${res.status} ${redactAddresses(body).slice(0, 160)}`);
    }
    return { ok: res.ok, status: res.status, replayed: res.ok && res.headers.get("idempotent-replayed") === "true" };
  } catch (e) {
    console.error(`[email] ${logKey}: ${redactAddresses((e as Error).message)}`);
    return { ok: false, status: 0, replayed: false };
  }
}

// ---------------------------------------------------------------------------
// Auth: cron secret OR verified scheduler/admin session
// ---------------------------------------------------------------------------
type Caller = { via: "cron" } | { via: "user"; userId: string; email: string | null };

async function authorize(req: Request): Promise<Caller | null> {
  const CRON_SECRET = Deno.env.get("CRON_SECRET") || "";
  const hdr = req.headers.get("x-cron-secret");
  if (hdr !== null) {
    // A caller that presents the cron header is judged on it alone (constant-time compare, Prompt 16 B5).
    return (await cronSecretMatches(hdr, CRON_SECRET)) ? { via: "cron" } : null;
  }
  const authz = req.headers.get("authorization") || "";
  const token = authz.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return null;
  const user = await userRes.json().catch(() => null);
  if (!user?.id) return null;
  const prof = await rest(`user_profiles?select=role&id=eq.${encodeURIComponent(user.id)}`);
  const role = Array.isArray(prof) && prof[0] ? prof[0].role : null;
  if (role !== "admin" && role !== "scheduler") {
    console.warn(`[office-notifications] rejected: user role=${role || "none"} (scheduler/admin required)`);
    return null;
  }
  return { via: "user", userId: String(user.id), email: typeof user.email === "string" ? user.email : null };
}

// ---------------------------------------------------------------------------
// Baseline / current state
// ---------------------------------------------------------------------------
// d (v9, the day cover): "s3|07:00|17:00" - who covers the day part and when (dcOfRow's answer as one comparable value).
// The key is there ONLY on a day with a cover: a day without one is { p, b, x } exactly as v8 wrote it, and a baseline v8
// wrote reads as "no cover anywhere" - so the first digest after the deploy lists the covers that stand then. The version
// stays 2 (no code reads it); a baseline either version wrote is read by the other.
interface DaySnap { p: string | null; b: string | null; x: string | null; d?: string | null }
interface Snapshot {
  v: number;
  days: Record<string, DaySnap>;
  vacations: Record<string, [string, string][]>;
  vacSource: "time_off";
  window: { from: string; to: string };
  captured_at: string;
}

async function buildCurrent(today: string): Promise<Snapshot> {
  const from = today;
  const to = addDays(today, WINDOW_DAYS);
  // v9: the three day-cover columns ride in the same read (revision ad). A database without them answers 400, which
  // rest() throws - a 502 from the handler, never a digest (or a baseline) that silently leaves the covers out.
  const [dayRows, toRows] = await Promise.all([
    rest(`schedule_days?select=day,primary_id,backup_id,external_cover,day_cover_id,day_cover_start,day_cover_end&day=gte.${from}&day=lte.${to}&order=day.asc`),
    rest(`time_off?select=person_id,start_date,end_date&end_date=gte.${from}&order=start_date.asc`),
  ]);
  const days: Record<string, DaySnap> = {};
  for (const r of (Array.isArray(dayRows) ? dayRows : [])) {
    const day = String(r.day).slice(0, 10);
    days[day] = { p: r.primary_id || null, b: r.backup_id || null, x: r.external_cover || null };
    const c = dcOfRow(r);
    if (c) days[day].d = c.id + "|" + c.start + "|" + c.end;
  }
  const vacations: Record<string, [string, string][]> = {};
  for (const r of (Array.isArray(toRows) ? toRows : [])) {
    if (!r?.person_id) continue;
    (vacations[r.person_id] = vacations[r.person_id] || []).push([String(r.start_date).slice(0, 10), String(r.end_date).slice(0, 10)]);
  }
  return { v: 2, days, vacations, vacSource: "time_off", window: { from, to }, captured_at: new Date().toISOString() };
}

// v10: the row's updated_at rides along - the revision a digest or a publish advances from (stateAdvance).
async function readBaseline(): Promise<{ snapshot: any; last_digest_at: string | null; updated_at: string } | null> {
  try {
    const rows = await rest(`office_notification_state?select=snapshot,last_digest_at,updated_at&id=eq.${STATE_ID}`);
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) {
      throw new HttpError(404, "office_notification_state table is missing - apply the SQL in edge-functions/README.md before running the digest");
    }
    throw e;
  }
}

// v10 (A23): a digest or a publish moves the baseline with a compare-and-swap on the row's updated_at - the revision its own
// read saw. One row comes back, or nothing was written (the row moved since: a digest and a publish that crossed - or it is
// gone); the loser's changes then stay for the next digest. The new stamp is later than the revision, so a second writer from
// the same revision cannot match it. PostgREST compares the timestamptz with the text it served.
async function stateAdvance(revision: string, fields: Record<string, unknown>): Promise<boolean> {
  if (typeof revision !== "string" || !revision) return false;
  const was = Date.parse(revision);
  const stamp = new Date(Number.isFinite(was) ? Math.max(Date.now(), was + 1) : Date.now()).toISOString();
  try {
    const rows = await rest(`office_notification_state?id=eq.${STATE_ID}&updated_at=eq.${encodeURIComponent(revision)}&select=id`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ ...fields, updated_at: stamp }),
    });
    const ok = Array.isArray(rows) && rows.length === 1 && !!rows[0] && rows[0].id === STATE_ID;
    if (!ok) console.warn(`[office-notifications] baseline NOT advanced: the row moved since this run read it (or it is gone) - its changes stay for the next digest`);
    return ok;
  } catch (e) {
    console.error(`[office-notifications] baseline write FAILED: ${(e as Error).message}`);
    return false;
  }
}

// v10: the first run only (no row yet) - an INSERT, never an upsert: a row another run created meanwhile is a conflict, and
// nothing is written.
async function stateInsert(fields: Record<string, unknown>): Promise<boolean> {
  try {
    await rest(`office_notification_state`, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ id: STATE_ID, updated_at: new Date().toISOString(), ...fields }),
    });
    return true;
  } catch (e) {
    console.error(`[office-notifications] baseline insert FAILED: ${(e as Error).message}`);
    return false;
  }
}

// v10: the hex SHA-256 of a text (the Idempotency-Key's last part names the e-mail it was sent with).
async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(digest).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Rebaseline only (a deliberate reset): an UPSERT, so a missing row can never become a silent 0-row PATCH.
async function writeState(fields: Record<string, unknown>): Promise<boolean> {
  try {
    await rest(`office_notification_state?on_conflict=id`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ id: STATE_ID, updated_at: new Date().toISOString(), ...fields }),
    });
    return true;
  } catch (e) {
    console.error(`[office-notifications] baseline write FAILED: ${(e as Error).message}`);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Diff: current vs baseline, keyed by day + role
// ---------------------------------------------------------------------------
// "dayCover" (v9): the day's cover was set, changed (who or when) or removed since the baseline. oldId / newId are the
// two covers; cover carries each side's hours ("7a-5p"), what that side's primary keeps ("5p-7a") and who he is.
type Role = "primary" | "dayCover" | "backup";
// swap: true on a SWAP side only (Prompt 44 - the cover is also that side's backup)
interface CoverSide { hours: string; keeps: string; primaryId: string | null; swap?: boolean }
interface DayChange { day: string; role: Role; oldId: string | null; newId: string | null; oldExt: string | null; newExt: string | null; cover?: { old: CoverSide | null; now: CoverSide | null } }
interface VacationChange { personId: string; type: "added" | "removed"; range: [string, string] }

// A snapshot day's cover (DaySnap.d, "s3|07:00|17:00") read back: { id, start, end } - or null for a day without one, a
// baseline written before v9, or a value that is not that shape (never guessed at).
function snapCover(d: unknown): { id: string; start: string; end: string } | null {
  if (typeof d !== "string") return null;
  const m = /^([^|]+)\|(\d{2}:\d{2})\|(\d{2}:\d{2})$/.exec(d);
  return m && dcHours(m[2], m[3]) ? { id: m[1], start: m[2], end: m[3] } : null;
}

function diffSnapshots(current: Snapshot, baseline: any, roster: Roster) {
  const { from, to } = current.window;
  const dayChanges: DayChange[] = [];
  const vacationChanges: VacationChange[] = [];
  const affected = new Set<string>();
  const unresolvable = new Set<string>();
  let dayChangesDropped = 0;

  // Positive roster filter (Davenport ROSTER RULE): a slot id that does not
  // resolve in the roster is corrupt/stale data - excluded and error-logged,
  // never rendered as a raw database id in somebody's inbox.
  // v9: a day cover change also names the primary who keeps the rest of the shift on each side that has a cover - his
  // id is held to the same rule (and he is among the affected: his hours changed).
  const ok = (id: string | null) => !id || roster.ids.has(id);
  const push = (c: DayChange) => {
    const kept = [c.cover && c.cover.old ? c.cover.old.primaryId : null, c.cover && c.cover.now ? c.cover.now.primaryId : null];
    if (ok(c.oldId) && ok(c.newId) && ok(kept[0]) && ok(kept[1])) {
      if (c.oldId) affected.add(c.oldId);
      if (c.newId) affected.add(c.newId);
      for (const id of kept) if (id) affected.add(id);
      dayChanges.push(c);
    } else {
      dayChangesDropped++;
      console.error(`[digest] EXCLUDED ${c.role} change on ${c.day} with id outside the roster (old=${c.oldId} new=${c.newId}${c.role === "dayCover" ? ` keeps old=${kept[0]} new=${kept[1]}` : ""})`);
    }
  };

  const baseDays: Record<string, DaySnap> = (baseline?.days && typeof baseline.days === "object") ? baseline.days : {};
  const allDays = new Set([...Object.keys(current.days), ...Object.keys(baseDays)]);
  const EMPTY: DaySnap = { p: null, b: null, x: null };
  // the swap (Prompt 44): the side's cover is also its backup - the two trade places for the day part
  const swapOf = (cv: { id: string } | null, snap: DaySnap): boolean => !!cv && (snap.b || null) === cv.id;
  const side = (cv: { id: string; start: string; end: string } | null, snap: DaySnap): CoverSide | null =>
    cv ? Object.assign({ hours: dcHours(cv.start, cv.end), keeps: dcKeeps(cv.start, cv.end), primaryId: snap.p || null }, swapOf(cv, snap) ? { swap: true } : {}) : null;
  for (const day of Array.from(allDays).sort()) {
    if (day < from || day > to) continue; // rolled out of (or not yet in) the window
    const c = current.days[day] || EMPTY;
    const s = baseDays[day] || EMPTY;
    if ((c.p || null) !== (s.p || null) || (c.x || null) !== (s.x || null)) {
      push({ day, role: "primary", oldId: s.p || null, newId: c.p || null, oldExt: s.x || null, newExt: c.x || null });
    }
    // v9: the day cover, between the primary and the backup (the app's order - P, D, B). Compared on who AND when - and, on
    // a day with a cover on either side, on the primary who keeps the rest: a cover set again, the same, beside a new primary
    // (the database clears a cover with its primary) prints its line too, so the office reads who keeps the night now. And on
    // the swap (Prompt 44): a swap that begins or ends - a cover set as the backup, or a backup changed to or from the cover -
    // prints the line too, so the office reads who backs up the day part.
    const cc = snapCover(c.d), sc = snapCover(s.d);
    if ((cc ? cc.id + "|" + cc.start + "|" + cc.end + "|" + (c.p || "") + (swapOf(cc, c) ? "|swap" : "") : "") !== (sc ? sc.id + "|" + sc.start + "|" + sc.end + "|" + (s.p || "") + (swapOf(sc, s) ? "|swap" : "") : "")) {
      push({ day, role: "dayCover", oldId: sc ? sc.id : null, newId: cc ? cc.id : null, oldExt: null, newExt: null, cover: { old: side(sc, s), now: side(cc, c) } });
    }
    if ((c.b || null) !== (s.b || null)) {
      push({ day, role: "backup", oldId: s.b || null, newId: c.b || null, oldExt: null, newExt: null });
    }
  }

  // Vacations: Record<person_id, [start, end][]>, compared as sets of ranges
  // that end on/after the window start (a vacation that has passed since the
  // baseline is not a "removal").
  const norm = (v: any): string[] => (Array.isArray(v) ? v : [])
    .filter((r: any) => Array.isArray(r) && String(r[1] || "") >= from)
    .map((r: any) => JSON.stringify([String(r[0] || ""), String(r[1] || "")]));
  const baseV = (baseline?.vacations && typeof baseline.vacations === "object") ? baseline.vacations : {};
  for (const pid of new Set([...Object.keys(current.vacations), ...Object.keys(baseV)])) {
    const cur = norm(current.vacations[pid]);
    const old = norm(baseV[pid]);
    const cSet = new Set(cur), oSet = new Set(old);
    const changes: VacationChange[] = [];
    for (const r of cur) if (!oSet.has(r)) changes.push({ personId: pid, type: "added", range: JSON.parse(r) });
    for (const r of old) if (!cSet.has(r)) changes.push({ personId: pid, type: "removed", range: JSON.parse(r) });
    if (changes.length === 0) continue;
    if (!roster.ids.has(pid)) {
      unresolvable.add(pid);
      console.error(`[digest] EXCLUDED unresolvable person_id "${pid}" in vacation section (${changes.length} suppressed)`);
      continue;
    }
    vacationChanges.push(...changes);
    affected.add(pid);
  }

  return {
    dayChanges, vacationChanges,
    affectedIds: Array.from(affected),
    anyChange: affected.size > 0 || dayChanges.length > 0,
    excluded: { unresolvable_ids: Array.from(unresolvable), day_changes_dropped: dayChangesDropped },
  };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
function makeLabeler(roster: Roster) {
  // Backstop: ids are positively filtered before rendering; if one still gets
  // here, render a placeholder and log - NEVER the raw id.
  return (id: string | null, ext: string | null): string => {
    if (id) {
      const n = roster.nameById[id];
      if (n) return escHtml(n);
      console.error(`[render] unresolvable id "${id}" reached the renderer - placeholder used`);
      return "-";
    }
    if (ext) return `${escHtml(ext)} (external cover)`;
    return "OPEN";
  };
}

function renderDayChangesHtml(changes: DayChange[], roster: Roster): string {
  if (changes.length === 0) return "";
  const label = makeLabeler(roster);
  const byDay: Record<string, DayChange[]> = {};
  for (const c of changes) (byDay[c.day] = byDay[c.day] || []).push(c);
  const days = Object.keys(byDay).sort();
  const shown = days.slice(0, MAX_RENDERED_DAYS);
  let html = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#2c3e50;">Call schedule changes</p>`;
  html += `<ul style="margin:0 0 10px;padding-left:18px;font-size:13px;color:#3a4a58;line-height:1.6;">`;
  // v9: a day's lines stand primary, day cover, backup. A day cover line says who covers, when, and what the primary
  // keeps on each side - "Day cover: no day cover -> Acton 7a-5p (Fierce keeps 5p-7a)" - the calendars' own words.
  const rank = (r: Role) => (r === "primary" ? 0 : r === "dayCover" ? 1 : 2);
  // a SWAP side (Prompt 44) adds who backs up when, the app's words (helpers.js dayCoverSwapText):
  // "Philip 7a-5p (Fierce keeps 5p-7a; Fierce backs up 7a-5p, Philip the rest)"
  const coverSide = (id: string | null, s: CoverSide | null | undefined): string =>
    id && s ? `${label(id, null)} ${escHtml(s.hours)} (${label(s.primaryId, null)} keeps ${escHtml(s.keeps)}${s.swap ? `; ${label(s.primaryId, null)} backs up ${escHtml(s.hours)}, ${label(id, null)} the rest` : ""})` : "no day cover";
  for (const day of shown) {
    const items = byDay[day].sort((a, b) => rank(a.role) - rank(b.role));
    html += `<li style="margin-bottom:4px;"><strong>${fmtDay(day)}</strong><ul style="margin:2px 0 0;padding-left:16px;">`;
    for (const c of items) {
      if (c.role === "dayCover") {
        html += `<li>Day cover: <span style="color:#a05010;">${coverSide(c.oldId, c.cover && c.cover.old)}</span> &rarr; <span style="color:#1a8040;">${coverSide(c.newId, c.cover && c.cover.now)}</span></li>`;
        continue;
      }
      html += `<li>${c.role === "primary" ? "Primary" : "Backup"}: <span style="color:#a05010;">${label(c.oldId, c.oldExt)}</span> &rarr; <span style="color:#1a8040;">${label(c.newId, c.newExt)}</span></li>`;
    }
    html += `</ul></li>`;
  }
  if (days.length > shown.length) {
    html += `<li style="margin-top:6px;color:#7a8a98;">... and ${days.length - shown.length} more day(s) changed - see the full schedule link below.</li>`;
  }
  html += `</ul>`;
  return html;
}

function renderVacationChangesHtml(changes: VacationChange[], roster: Roster): string {
  if (changes.length === 0) return "";
  const label = makeLabeler(roster);
  const byPerson: Record<string, VacationChange[]> = {};
  for (const v of changes) (byPerson[v.personId] = byPerson[v.personId] || []).push(v);
  const people = Object.keys(byPerson).sort((a, b) => (roster.nameById[a] || a).localeCompare(roster.nameById[b] || b));
  let html = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#2c3e50;">Vacation updates</p>`;
  html += `<ul style="margin:0;padding-left:18px;font-size:13px;color:#3a4a58;line-height:1.6;">`;
  for (const pid of people) {
    const items = byPerson[pid].sort((a, b) => a.range[0].localeCompare(b.range[0]));
    html += `<li style="margin-bottom:4px;"><strong>${label(pid, null)}</strong><ul style="margin:2px 0 0;padding-left:16px;">`;
    for (const v of items) {
      const color = v.type === "added" ? "#1a8040" : "#a05010";
      html += `<li><span style="color:${color};">${v.type}</span>: ${fmtDateRange(v.range[0], v.range[1])}</li>`;
    }
    html += `</ul></li>`;
  }
  html += `</ul>`;
  return html;
}

function wrapChanges(inner: string): string {
  if (!inner) return "";
  return `<div style="margin-top:14px;padding:12px 14px;background:#f4f6f8;border-radius:8px;border-left:3px solid #2488c8;">${inner}</div>`;
}

// Publish mode: the client's own change list [{ day, role, from, to }].
// from/to may be roster ids (resolved to names), null/"" (OPEN) or a display
// string such as an external cover name. An id-shaped string that does not
// resolve is never rendered.
function renderClientChangesHtml(list: any[], roster: Roster): { html: string; rendered: number; dropped: number } {
  const label = makeLabeler(roster);
  const idShaped = /^s\d{1,3}$/i;
  const resolve = (v: unknown): string => {
    if (v === null || v === undefined) return "OPEN";
    const s = String(v).trim();
    if (!s || s.toUpperCase() === "OPEN") return "OPEN";
    if (roster.nameById[s]) return label(s, null);
    if (idShaped.test(s)) { console.error(`[publish] unresolvable id "${s}" in client change list - placeholder used`); return "-"; }
    return escHtml(s);
  };
  const byDay: Record<string, { role: string; from: string; to: string }[]> = {};
  let dropped = 0, rendered = 0;
  for (const c of list.slice(0, MAX_CLIENT_CHANGES)) {
    const day = String(c?.day || "");
    const role = String(c?.role || "");
    if (!YMD_RE.test(day) || (role !== "primary" && role !== "backup")) { dropped++; continue; }
    (byDay[day] = byDay[day] || []).push({ role, from: resolve(c.from), to: resolve(c.to) });
    rendered++;
  }
  const days = Object.keys(byDay).sort();
  if (days.length === 0) return { html: "", rendered, dropped };
  const shown = days.slice(0, MAX_RENDERED_DAYS);
  let html = `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#2c3e50;">Changes in this publish</p>`;
  html += `<ul style="margin:0;padding-left:18px;font-size:13px;color:#3a4a58;line-height:1.6;">`;
  for (const day of shown) {
    const items = byDay[day].sort((a, b) => (a.role === "primary" ? 0 : 1) - (b.role === "primary" ? 0 : 1));
    html += `<li style="margin-bottom:4px;"><strong>${fmtDay(day)}</strong><ul style="margin:2px 0 0;padding-left:16px;">`;
    for (const c of items) {
      html += `<li>${c.role === "primary" ? "Primary" : "Backup"}: <span style="color:#a05010;">${c.from}</span> &rarr; <span style="color:#1a8040;">${c.to}</span></li>`;
    }
    html += `</ul></li>`;
  }
  if (days.length > shown.length) {
    html += `<li style="margin-top:6px;color:#7a8a98;">... and ${days.length - shown.length} more day(s) - see the full schedule link below.</li>`;
  }
  html += `</ul>`;
  return { html: wrapChanges(html), rendered, dropped };
}

// v10 (A23): what a COMPLETE publish told the office, applied to the digest baseline. Plain JavaScript between the markers:
// test/edge-functions.test.js extracts this block, evaluates it and runs it, and runs the handler that calls it.
// officeProjectPublish(base, current, changes, rosterIds, maxChanges, maxDays) -> { snapshot, advanced: [{ day, role }],
// skipped: [{ day, role, why }] }. The days the e-mail showed are those renderClientChangesHtml printed: the first maxDays days
// (sorted) of the first maxChanges items whose day is a date and whose role is primary or backup. On such a day inside the
// current window, a role with EXACTLY ONE item whose from and to read as the baseline's holder and the current holder (null,
// "" and "OPEN" are open; both in the roster) takes the current holder - the office was told. Nothing else moves: a day with a
// day cover on either side (the app sends a cover as prose, never parsed here), an external cover on the primary, two items
// for one role, an item that no longer reads as the baseline and the schedule do (the schedule moved after the review) - each
// stays for the next digest, which reports it. The window, captured_at, the vacations and every other day are the baseline's.
// @officeProjection-start
function officeProjectPublish(base, current, changes, rosterIds, maxChanges, maxDays) {
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  const EMPTY = { p: null, b: null, x: null };
  const baseDays = base && base.days && typeof base.days === "object" ? base.days : {};
  const curDays = current && current.days && typeof current.days === "object" ? current.days : {};
  const win = (current && current.window) || {};
  const days = Object.assign({}, baseDays);
  const advanced = [], skipped = [];
  const open = (v) => v === null || v === undefined || (typeof v === "string" && (v.trim() === "" || v.trim().toUpperCase() === "OPEN"));
  const holder = (v) => (open(v) ? null : v);
  const known = (id) => id === null || (typeof id === "string" && rosterIds.has(id));
  const items = (Array.isArray(changes) ? changes : []).slice(0, maxChanges)
    .filter((c) => c && typeof c.day === "string" && YMD.test(c.day) && (c.role === "primary" || c.role === "backup"));
  const shown = Array.from(new Set(items.map((c) => c.day))).sort().slice(0, maxDays);
  for (const day of shown) {
    if (!(typeof win.from === "string" && typeof win.to === "string" && day >= win.from && day <= win.to)) { skipped.push({ day, role: null, why: "outside-window" }); continue; }
    const a = baseDays[day] || EMPTY, b = curDays[day] || EMPTY;
    if (a.d || b.d) { skipped.push({ day, role: null, why: "day-cover" }); continue; }
    const next = { p: a.p || null, b: a.b || null };
    for (const role of ["primary", "backup"]) {
      const mine = items.filter((c) => c.day === day && c.role === role);
      if (mine.length === 0) continue;
      if (mine.length > 1) { skipped.push({ day, role, why: "ambiguous" }); continue; }
      const k = role === "primary" ? "p" : "b";
      const old = a[k] || null, now = b[k] || null;
      if (role === "primary" && (a.x || b.x)) { skipped.push({ day, role, why: "external-cover" }); continue; }
      if (!known(old) || !known(now)) { skipped.push({ day, role, why: "outside-roster" }); continue; }
      if (holder(mine[0].from) !== old || holder(mine[0].to) !== now) { skipped.push({ day, role, why: "stale" }); continue; }
      next[k] = now;
      advanced.push({ day, role });
    }
    if (next.p !== (a.p || null) || next.b !== (a.b || null)) days[day] = Object.assign({}, a, { p: next.p, b: next.b });
  }
  return { snapshot: Object.assign({}, base, { days }), advanced, skipped };
}
// @officeProjection-end

// footerHtml (Item D): extra lines under the "copy this link" paragraph - the digest's combined-feed link(s).
function shell(headline: string, sub: string, name: string, intro: string, changesHtml: string, cta: string, footerHtml: string = ""): string {
  return `
    <div style="font-family:'Outfit',Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;">
      <div style="background:linear-gradient(135deg,#1a6fa8,#2488c8);color:#fff;padding:14px 20px;border-radius:10px 10px 0 0;">
        <h2 style="margin:0;font-size:18px;">${escHtml(headline)}</h2>
        ${sub ? `<p style="margin:6px 0 0;font-size:13px;opacity:0.9;">${escHtml(sub)}</p>` : ""}
      </div>
      <div style="background:#fff;border:1px solid #e0e4ea;border-top:none;padding:20px;border-radius:0 0 10px 10px;">
        <p style="font-size:15px;color:#2c3e50;line-height:1.6;margin:0 0 12px;">
          Hi <strong>${escHtml(name)}</strong>,<br><br>
          ${intro}
        </p>
        ${changesHtml}
        <a href="${PUBLIC_URL}" style="display:inline-block;margin-top:16px;background:linear-gradient(135deg,#1a6fa8,#2488c8);color:#fff;padding:10px 24px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
          ${escHtml(cta)}
        </a>
        <p style="margin:10px 0 0;font-size:12px;color:#7a8a98;line-height:1.5;">
          Or copy this link: <a href="${PUBLIC_URL}" style="color:#1a6fa8;word-break:break-all;">${PUBLIC_URL}</a>
        </p>
        ${footerHtml}
        <div style="margin-top:20px;padding-top:14px;border-top:1px solid #e0e4ea;font-size:11px;color:#8a94a0;">
          You are receiving this because you are on the Silvis Surgical Care office distribution list. Reply to this email to be removed.
        </div>
      </div>
    </div>`;
}

// eastHtml / footerHtml (Item D): the "<Name> at Davenport this week" section under the change list, and the
// combined-feed link(s) in the footer - both "" when the roster has no East person.
function renderDigestEmail(name: string, changesHtml: string, eastHtml: string = "", footerHtml: string = ""): { subject: string; html: string } {
  return {
    subject: `${APP_NAME} - Weekly Update`,
    html: shell(APP_NAME, "Weekly update", name, "The Silvis trauma / acute-care call schedule was updated this week. The changes since the last notice:", changesHtml + eastHtml, "View Current Schedule", footerHtml),
  };
}

function renderPublishEmail(name: string, periodLabel: string, changesHtml: string): { subject: string; html: string } {
  const period = periodLabel ? ` - ${periodLabel}` : "";
  const intro = `A new Silvis call schedule period has been published${periodLabel ? ` for <strong>${escHtml(periodLabel)}</strong>` : ""}. Click below to view or print.`;
  return {
    subject: `New ${APP_NAME} Published${period}`,
    html: shell("New Schedule Period Published", periodLabel, name, intro, changesHtml, "View Schedule"),
  };
}

function renderTestEmail(name: string): { subject: string; html: string } {
  return {
    subject: `${APP_NAME} - office notifications test`,
    html: shell("Test Email", "Office notifications", name, "Office notification email from the Silvis Call Schedule is working. No office contact received this message.", "", "Open Schedule"),
  };
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
interface Contact { id: string; name: string; email: string }

// omitted (v10): the active contacts with a blank address - skipped as before, and now counted, so an answer can say it.
async function loadContacts(): Promise<{ contacts: Contact[]; omitted: number }> {
  const rows = await rest("office_contacts?select=id,name,email&active=eq.true&order=created_at.asc");
  const seen = new Set<string>();
  const out: Contact[] = [];
  let omitted = 0;
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const email = typeof r.email === "string" ? r.email.trim() : "";
    if (!email) { omitted++; console.warn(`[office-notifications] contact ${r.id} has no email - skipped`); continue; }
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: String(r.id), name: r.name || "there", email });
  }
  return { contacts: out, omitted };
}

// keyOf (v10, a publish with the app's publication_ref): each contact's Idempotency-Key, from the contact and the e-mail composed
// for it. sent counts every accepted e-mail, a provider replay included (that contact had it already); replayed counts the replays
// apart.
async function broadcast(contacts: Contact[], compose: (c: Contact) => { subject: string; html: string }, logTag: string, keyOf: ((c: Contact, mail: { subject: string; html: string }) => Promise<string>) | null = null) {
  const results: { contact_id: string; status: string }[] = [];
  let sent = 0, failed = 0, replayed = 0;
  for (const c of contacts) {
    const { subject, html } = compose(c);
    const r = await sendEmail(c.email, subject, html, `${logTag} contact=${c.id}`, keyOf ? await keyOf(c, { subject, html }) : null);
    if (r.ok) { sent++; if (r.replayed) replayed++; results.push({ contact_id: c.id, status: r.replayed ? "replayed" : "sent" }); }
    else { failed++; results.push({ contact_id: c.id, status: `failed_${r.status}` }); }
  }
  return { sent, failed, replayed, results };
}

// The request body, read as TEXT and failing closed (2026-11-28, v8 - east-feed-refresh's refreshBody and daily-reminder's
// reminderBody, the same rule). A request is a JSON object with a string mode and the keys of that mode only: mode and dryRun
// for digest, rebaseline and test (the weekly cron's {"mode":"digest"}, the app's "Test the weekly digest now", the README's
// lines), and for publish also the app's four - period_label, changes, change_lines and groups (index-source.html
// triggerPublishNotify sends all four; the publish mode reads period_label and changes). dryRun stays a publish key so that
// {"mode":"publish","dryRun":true} keeps v7's own 400 below. Anything else - text that does not parse (Windows PowerShell 5.1
// strips the inner quotes of curl.exe -d '{"mode":"digest","dryRun":true}', so the function receives
// {mode:digest,dryRun:true}), an empty body, null, an array, a string, a number, a boolean, no mode ({} included), a mode that
// is not a string, a key its mode does not take (a typo of dryRun) - is answered 400 before any read of the schedule, the
// baseline or the contacts and before any send: v7 read a parse failure as {} and {} as mode digest - the LIVE digest e-mail.
// One leading byte-order mark and white space around the JSON are accepted (PowerShell's pipe adds both). The mode and dryRun
// values are judged after this, as before.
const OFFICE_BODY_KEYS = ["mode", "dryRun"];
const OFFICE_PUBLISH_KEYS = ["mode", "dryRun", "period_label", "changes", "change_lines", "groups", "publication_ref"];
// v10: publication_ref - null, or the app's hash of the reviewed list (the Idempotency-Key's middle part)
const PUBLICATION_REF_RE = /^[A-Za-z0-9_-]{16,128}$/;
function officeBody(text: unknown): { body: any; error: string | null } {
  const no = (why: string) => ({ body: null, error: "the body must be a JSON object with a mode and that mode's keys only (" + why + "); nothing was sent or written" });
  if (typeof text !== "string") return no("it could not be read");
  let body: any;
  try { body = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (_e) { return no("it is not JSON"); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return no("got " + (body === null ? "null" : Array.isArray(body) ? "an array" : typeof body));
  if (typeof body.mode !== "string") return no(!("mode" in body) ? "no mode" : "mode is " + (body.mode === null ? "null" : Array.isArray(body.mode) ? "an array" : typeof body.mode));
  const keys = body.mode === "publish" ? OFFICE_PUBLISH_KEYS : OFFICE_BODY_KEYS;
  const other = Object.keys(body).filter((k) => keys.indexOf(k) < 0);
  if (other.length) return no("unknown key " + JSON.stringify(other[0]).slice(0, 40) + " for mode " + JSON.stringify(body.mode).slice(0, 24));
  return { body, error: null };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method not allowed" });

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json(500, { error: "function misconfigured: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing" });

    const caller = await authorize(req);
    if (!caller) {
      console.warn("[office-notifications] rejected: no valid x-cron-secret or scheduler session");
      return json(401, { error: "unauthorized" });
    }

    // the body as text, failing closed (officeBody): never req.json() with a {} fallback - a body that does not parse, or one
    // without a string mode, must be a 400, not the live digest
    const parsed = officeBody(await req.text().catch(() => null));
    if (parsed.error) return json(400, { error: parsed.error });
    const body = parsed.body;
    const mode: string = body.mode;
    if (body && "dryRun" in body && typeof body.dryRun !== "boolean") {
      return json(400, { error: `dryRun must be a boolean; nothing was sent or written` });
    }
    const dryRun: boolean = body?.dryRun === true;
    if (dryRun && mode !== "digest") {
      return json(400, { error: `dryRun is only supported for mode=digest (got mode=${mode}); nothing was sent or written` });
    }
    const pubRef = mode === "publish" && typeof body.publication_ref === "string" ? body.publication_ref : null;
    if (mode === "publish" && "publication_ref" in body && body.publication_ref !== null && !(pubRef && PUBLICATION_REF_RE.test(pubRef))) {
      return json(400, { error: `publication_ref must be null or 16-128 letters, digits, - or _; nothing was sent or written` });
    }
    if (caller.via === "cron" && mode !== "digest" && mode !== "rebaseline") {
      return json(403, { error: `mode=${mode} requires a scheduler session, not the cron secret` });
    }
    if (!["publish", "digest", "rebaseline", "test"].includes(mode)) {
      return json(400, { error: `Unknown mode: ${mode}` });
    }
    const needsMail = mode !== "rebaseline" && !dryRun;
    if (needsMail && !RESEND_API_KEY) return json(500, { error: "RESEND_API_KEY not configured" });
    if (needsMail && !FROM_EMAIL) return json(500, { error: "NOTIFICATION_FROM_EMAIL not configured" });

    console.log(`[office-notifications] mode=${mode} dryRun=${dryRun} via=${caller.via}`);

    // --- TEST: one email to the calling scheduler only ---
    if (mode === "test") {
      if (caller.via !== "user" || !caller.email) return json(400, { error: "test mode needs a signed-in scheduler with an account email" });
      const { subject, html } = renderTestEmail("scheduler");
      const r = await sendEmail(caller.email, subject, html, "test caller");
      return json(r.ok ? 200 : 502, { mode, sent: r.ok ? 1 : 0, failed: r.ok ? 0 : 1, provider_status: r.status });
    }

    const today = centralYmd();
    const [roster, current] = await Promise.all([loadRoster(), buildCurrent(today)]);
    const summary = {
      days: Object.keys(current.days).length,
      vacation_person_keys: Object.keys(current.vacations).length,
      window: current.window,
    };
    if (roster.ids.size === 0) {
      return json(409, { error: "roster is empty (call_schedule_data.data.roster) - refusing to compose office mail without names" });
    }

    // --- REBASELINE: write the baseline, send nothing ---
    if (mode === "rebaseline") {
      const ok = await writeState({ snapshot: current, last_digest_at: new Date().toISOString() });
      return json(ok ? 200 : 502, { mode, snapshot_updated: ok, ...summary, sent: 0 });
    }

    // --- DIGEST ---
    if (mode === "digest") {
      const state = await readBaseline();
      // Item D: the Davenport section is composed on EVERY digest path (dryRun
      // included, with or without a diff) so the response can prove it; a
      // failed read is one line in the mail + east.errors, never a thrown digest.
      const east = await buildEastSection(roster, today);
      const eastOut = { people: east.people, lines: east.lines, html: east.html, errors: east.errors };
      console.log(`[digest] east: people=${east.people.length} lines=${east.lines} errors=${east.errors.length}`);
      let baseline = state?.snapshot;
      const usable = baseline && typeof baseline === "object" && baseline.days && typeof baseline.days === "object";
      if (!usable) {
        console.warn("[digest] no usable baseline - first run: rebaseline without mail");
        if (dryRun) return json(200, { mode, dryRun: true, message: "no usable baseline; a live run would rebaseline without mail", would_send: 0, sent: 0, east: eastOut, ...summary });
        // v10: no row - the first run inserts it; a row nothing can read - replaced, from the revision this run read
        const fields = { snapshot: current, last_digest_at: new Date().toISOString() };
        const ok = state ? await stateAdvance(state.updated_at, fields) : await stateInsert(fields);
        return json(ok ? 200 : 502, { mode, first_run: true, rebaselined: ok, snapshot_updated: ok, sent: 0, east: eastOut, ...summary });
      }
      const vacValid = baseline.vacSource === "time_off";
      if (!vacValid) {
        console.warn("[digest] baseline vacations not time_off-sourced - suppressing vacation diff this run and healing");
        baseline = { ...baseline, vacations: current.vacations };
      }

      const diff = diffSnapshots(current, baseline, roster);
      const affectedNames = diff.affectedIds.map((id) => roster.nameById[id]).filter(Boolean);
      console.log(`[digest] day_changes=${diff.dayChanges.length} vacation_changes=${diff.vacationChanges.length} affected=${diff.affectedIds.join(",") || "(none)"} dropped=${diff.excluded.day_changes_dropped} unresolvable=${diff.excluded.unresolvable_ids.length}`);

      if (!diff.anyChange) {
        // The send trigger is the diff alone (unchanged by Item D): the sample below shows what the East section
        // WOULD read so it can be proven on a quiet week too.
        if (dryRun) return json(200, { mode, dryRun: true, message: "No changes since last digest", would_send: 0, sent: 0, east: eastOut, sample_east_section: renderDigestEmail("(contact name)", "", east.html, east.footerHtml).html, excluded: diff.excluded, ...summary });
        // Quiet week: still write the current snapshot (rolls the window
        // forward and heals an unstamped baseline) - v10: from the revision this run read.
        const ok = await stateAdvance(state.updated_at, { snapshot: current, last_digest_at: new Date().toISOString() });
        return json(200, { mode, message: "No changes since last digest", sent: 0, rebaselined: !vacValid, snapshot_updated: ok, east: eastOut, excluded: diff.excluded, ...summary });
      }

      const { contacts, omitted } = await loadContacts();
      console.log(`[digest] ${contacts.length} active contact(s)`);
      const changesHtml = wrapChanges(renderDayChangesHtml(diff.dayChanges, roster) + renderVacationChangesHtml(diff.vacationChanges, roster));
      const counts = {
        affected_surgeons: affectedNames,
        total_day_changes: diff.dayChanges.length,
        total_vacation_changes: diff.vacationChanges.length,
        excluded: diff.excluded,
        east: eastOut,
      };

      if (dryRun) {
        const sample = renderDigestEmail("(contact name)", changesHtml, east.html, east.footerHtml);
        return json(200, { mode, dryRun: true, would_send: contacts.length, sent: 0, sample, ...counts, ...summary });
      }
      if (contacts.length === 0) {
        // Nothing to send; leave the baseline so the changes are reported once a contact exists.
        return json(200, { mode, message: "No active office contacts - baseline left unchanged", sent: 0, ...counts, ...summary });
      }

      const out = await broadcast(contacts, (c) => renderDigestEmail(c.name, changesHtml, east.html, east.footerHtml), "digest");
      // v10 (A19): the baseline moves only when every contact with an address accepted the e-mail, from the revision this run
      // read. Otherwise - or when the row moved meanwhile - the next digest reports these changes again (those who got this one
      // read them twice; nobody misses them). A contact with a blank address cannot be retried into receiving it: counted
      // (omitted), never a reason to hold the baseline.
      const complete = out.failed === 0 && out.sent === contacts.length;
      const ok = complete ? await stateAdvance(state.updated_at, { snapshot: current, last_digest_at: new Date().toISOString() }) : false;
      if (!complete) console.warn(`[digest] ${out.failed} of ${contacts.length} e-mail(s) refused - baseline left as it was: the next digest reports these changes again`);
      return json(200, { mode, ...counts, rebaselined: !vacValid, snapshot_updated: ok, complete, sent: out.sent, failed: out.failed, omitted, results: out.results, ...summary });
    }

    // --- PUBLISH ---
    if (mode === "publish") {
      const periodLabel = typeof body?.period_label === "string" ? body.period_label.trim().slice(0, 120) : "";
      const clientChanges = Array.isArray(body?.changes) ? body.changes : [];
      const rendered = renderClientChangesHtml(clientChanges, roster);
      // v10: the baseline as it stood BEFORE the send - the revision this publish moves it from
      const prior = await readBaseline();
      const { contacts, omitted } = await loadContacts();
      console.log(`[publish] ${contacts.length} active contact(s) (${omitted} without an address), period_label="${periodLabel}", changes=${rendered.rendered} (dropped ${rendered.dropped}), ref=${pubRef ? "yes" : "none"}`);
      if (contacts.length === 0) {
        // v9's answer, plus v10's counts; failed only when an active contact has a blank address (a page before v10 then reads
        // counts, and without one its "No active office contacts" message as before)
        return json(200, { mode, message: "No active office contacts", sent: 0, ...(omitted ? { failed: omitted } : {}), omitted, complete: false, outstanding: omitted, snapshot_updated: false, changes_rendered: rendered.rendered, changes_dropped: rendered.dropped });
      }
      // the key names the publication, the contact and what this e-mail says (a short hash of its address, subject and HTML): one
      // review's Send again replays what a contact already accepted, and an e-mail that reads differently (a name changed since)
      // is a new e-mail, never the provider's 409 for a key reused with another body
      const out = await broadcast(contacts, (c) => renderPublishEmail(c.name, periodLabel, rendered.html), "publish",
        pubRef ? async (c, mail) => `silvis-publish-${pubRef}-${c.id}-${(await sha256Hex(c.email + "\n" + mail.subject + "\n" + mail.html)).slice(0, 16)}` : null);
      // v10 (A19 + A23): complete = every active contact accepted it (a replay is an earlier acceptance). Only then does the
      // baseline move - and only for what this e-mail showed (officeProjectPublish), from the revision read before the send. No
      // row yet: the first write inserts the current schedule, as v9 did; a row nothing can read is replaced (the digest's own
      // healing). Incomplete: nothing is written - the next digest reports every change to every contact.
      const complete = omitted === 0 && out.failed === 0 && out.sent === contacts.length;
      let ok = false, projection: any = null;
      if (complete) {
        const at = new Date().toISOString();
        const base = prior ? prior.snapshot : null;
        if (!prior) ok = await stateInsert({ snapshot: current, last_publish_at: at });
        else if (!(base && typeof base === "object" && base.days && typeof base.days === "object")) ok = await stateAdvance(prior.updated_at, { snapshot: current, last_publish_at: at });
        else {
          projection = officeProjectPublish(base, current, clientChanges, roster.ids, MAX_CLIENT_CHANGES, MAX_RENDERED_DAYS);
          ok = await stateAdvance(prior.updated_at, { snapshot: projection.snapshot, last_publish_at: at });
        }
      } else {
        console.warn(`[publish] incomplete (${out.failed} refused, ${omitted} without an address) - baseline left as it was`);
      }
      return json(200, {
        mode, period_label: periodLabel,
        changes_rendered: rendered.rendered, changes_dropped: rendered.dropped,
        complete, idempotent: !!pubRef,
        snapshot_updated: ok, projected: projection ? { advanced: projection.advanced.length, skipped: projection.skipped.length } : null,
        sent: out.sent, replayed: out.replayed, failed: out.failed + omitted, omitted, outstanding: contacts.length - out.sent + omitted,
        results: out.results, ...summary,
      });
    }

    return json(400, { error: `Unknown mode: ${mode}` });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[office-notifications] error: ${message}`);
    return json(e instanceof HttpError ? 502 : 500, { error: message, upstream_status: e instanceof HttpError ? e.status : undefined });
  }
});
